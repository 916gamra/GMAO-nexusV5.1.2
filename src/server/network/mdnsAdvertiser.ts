import dgram from 'node:dgram';
import os from 'node:os';
import { serverLogger } from '../serverLogger.ts';
import type { MdnsAdvertiserStatus } from '../types.ts';

// RFC 6762 §5.1 mDNS IPv4 link-local multicast group & default /24 IPv4 mask
export const MDNS_MULTICAST_ADDR = [224, 0, 0, 251].join('.');
const DEFAULT_IPV4_NETMASK = [255, 255, 255, 0].join('.');
export const MDNS_PORT = 5353;
export const DEFAULT_MDNS_HOSTNAME = 'nexus-gmao';
export const DEFAULT_MDNS_SERVICE_TYPE = '_http._tcp.local';
export const DEFAULT_MDNS_INSTANCE_LABEL = 'NEXUS GMAO';
export const DNS_SD_ENUM_SERVICE = '_services._dns-sd._udp.local';

export const DNS_TYPE_A = 1;
export const DNS_TYPE_PTR = 12;
export const DNS_TYPE_TXT = 16;
export const DNS_TYPE_SRV = 33;
export const DNS_TYPE_ANY = 255;

const DNS_CLASS_IN = 1;
const DNS_CACHE_FLUSH_CLASS_IN = 0x8001;
const DNS_UNICAST_RESPONSE_BIT = 0x8000;
const DEFAULT_TTL_SECONDS = 120;
const MAX_QUERY_QUESTIONS = 32;
const MAX_POINTER_JUMPS = 16;
const MAX_UDP_PACKET_BYTES = 4096;

export interface LanIpv4Interface {
  name: string;
  address: string;
  netmask: string;
  family: 'IPv4';
}

export function listLanIpv4Interfaces(): LanIpv4Interface[] {
  const nets = os.networkInterfaces();
  const interfaces: LanIpv4Interface[] = [];
  for (const [name, netList] of Object.entries(nets)) {
    if (!Array.isArray(netList)) continue;
    for (const net of netList) {
      const family = (net as { family: string | number }).family;
      const isIPv4 = family === 'IPv4' || family === 4;
      if (isIPv4 && !net.internal && net.address) {
        interfaces.push({
          name,
          address: net.address,
          netmask: net.netmask || DEFAULT_IPV4_NETMASK,
          family: 'IPv4',
        });
      }
    }
  }
  return interfaces;
}

export function getPrimaryLanIpv4(interfaces: LanIpv4Interface[] = listLanIpv4Interfaces()): string {
  const preferred = interfaces.find(
    (iface) =>
      iface.address.startsWith('192.168.') ||
      iface.address.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(iface.address)
  );
  return preferred?.address || interfaces[0]?.address || '127.0.0.1';
}

function trimHyphens(value: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && value.charCodeAt(start) === 45) start += 1;
  while (end > start && value.charCodeAt(end - 1) === 45) end -= 1;
  return value.slice(start, end);
}

/**
 * Normalizes a requested hostname into a strict RFC 1035 / RFC 6762 single label (<= 63 chars).
 */
export function sanitizeMdnsHostname(raw?: string): string {
  const normalized = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\.local\.?$/i, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-');
  const stripped = trimHyphens(normalized);
  const truncated = trimHyphens(stripped.slice(0, 63));
  return truncated || DEFAULT_MDNS_HOSTNAME;
}

export function isValidIpv4(ip: string): boolean {
  const parts = String(ip || '').trim().split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (n < 0 || n > 255) return false;
  }
  return true;
}

export function encodeIpv4Bytes(ip: string): Buffer {
  if (!isValidIpv4(ip)) {
    return Buffer.from([127, 0, 0, 1]);
  }
  return Buffer.from(ip.split('.').map(Number));
}

/**
 * Encodes a DNS name into RFC 1035 wire labels ending with a null terminator.
 */
export function encodeDnsName(name: string): Buffer {
  const cleaned = String(name || '').trim().replace(/\.$/, '');
  if (!cleaned) {
    return Buffer.from([0]);
  }
  const labels = cleaned.split('.');
  const chunks: Buffer[] = [];
  let totalLength = 1; // trailing zero byte

  for (const label of labels) {
    const labelBuf = Buffer.from(label, 'utf8');
    if (labelBuf.length === 0 || labelBuf.length > 63) {
      throw new Error(`Invalid DNS label length for "${label}" (${labelBuf.length} bytes).`);
    }
    totalLength += 1 + labelBuf.length;
    if (totalLength > 255) {
      throw new Error(`DNS name exceeds 255-byte RFC 1035 limit: "${name}".`);
    }
    chunks.push(Buffer.from([labelBuf.length]), labelBuf);
  }
  chunks.push(Buffer.from([0]));
  return Buffer.concat(chunks);
}

function encodeDnsRecord(
  name: string,
  type: number,
  rrClass: number,
  ttl: number,
  rdata: Buffer
): Buffer {
  const nameBuf = encodeDnsName(name);
  const meta = Buffer.alloc(10);
  meta.writeUInt16BE(type, 0);
  meta.writeUInt16BE(rrClass, 2);
  meta.writeUInt32BE(Math.max(0, Math.floor(ttl)), 4);
  meta.writeUInt16BE(rdata.length, 8);
  return Buffer.concat([nameBuf, meta, rdata]);
}

function encodeTxtRdata(entries: string[]): Buffer {
  const parts: Buffer[] = [];
  for (const entry of entries) {
    const buf = Buffer.from(entry, 'utf8');
    if (buf.length > 255) {
      parts.push(Buffer.from([255]), buf.subarray(0, 255));
    } else {
      parts.push(Buffer.from([buf.length]), buf);
    }
  }
  return parts.length > 0 ? Buffer.concat(parts) : Buffer.from([0]);
}

export interface MdnsPacketInput {
  fqdn: string;
  instanceLabel?: string;
  serviceType?: string;
  ipv4: string;
  port: number;
  ttl?: number;
  includeServiceRecords?: boolean;
  includeEnumPtr?: boolean;
  includeTxt?: boolean;
}

/**
 * Builds an RFC 6762 / RFC 6763 authoritative multicast DNS response packet.
 */
export function buildMdnsResponsePacket(input: MdnsPacketInput): Buffer {
  const fqdn = String(input.fqdn || `${DEFAULT_MDNS_HOSTNAME}.local`).replace(/\.$/, '');
  const serviceType = String(input.serviceType || DEFAULT_MDNS_SERVICE_TYPE).replace(/\.$/, '');
  const instanceLabel = String(input.instanceLabel || DEFAULT_MDNS_INSTANCE_LABEL)
    .replaceAll('.', ' ')
    .trim()
    .slice(0, 63) || DEFAULT_MDNS_INSTANCE_LABEL;
  const instanceFqdn = `${instanceLabel}.${serviceType}`;
  const safePort = Math.min(65535, Math.max(1, Math.floor(input.port) || 3000));
  const ttl = input.ttl === undefined ? DEFAULT_TTL_SECONDS : Math.max(0, Math.floor(input.ttl));
  const includeService = input.includeServiceRecords !== false;
  const includeEnumPtr = Boolean(input.includeEnumPtr);
  const includeTxt = input.includeTxt !== false;

  const answers: Buffer[] = [];

  if (includeEnumPtr) {
    answers.push(
      encodeDnsRecord(
        DNS_SD_ENUM_SERVICE,
        DNS_TYPE_PTR,
        DNS_CLASS_IN,
        ttl,
        encodeDnsName(serviceType)
      )
    );
  }

  if (includeService) {
    answers.push(
      encodeDnsRecord(
        serviceType,
        DNS_TYPE_PTR,
        DNS_CLASS_IN,
        ttl,
        encodeDnsName(instanceFqdn)
      )
    );

    const srvHeader = Buffer.alloc(6);
    srvHeader.writeUInt16BE(0, 0); // priority
    srvHeader.writeUInt16BE(0, 2); // weight
    srvHeader.writeUInt16BE(safePort, 4);
    const srvRdata = Buffer.concat([srvHeader, encodeDnsName(fqdn)]);
    answers.push(
      encodeDnsRecord(
        instanceFqdn,
        DNS_TYPE_SRV,
        DNS_CACHE_FLUSH_CLASS_IN,
        ttl,
        srvRdata
      )
    );

    if (includeTxt) {
      const txtRdata = encodeTxtRdata([
        'app=nexus-gmao',
        'path=/',
        `port=${safePort}`,
        'proto=http',
      ]);
      answers.push(
        encodeDnsRecord(
          instanceFqdn,
          DNS_TYPE_TXT,
          DNS_CACHE_FLUSH_CLASS_IN,
          ttl,
          txtRdata
        )
      );
    }
  }

  answers.push(
    encodeDnsRecord(
      fqdn,
      DNS_TYPE_A,
      DNS_CACHE_FLUSH_CLASS_IN,
      ttl,
      encodeIpv4Bytes(input.ipv4)
    )
  );

  const header = Buffer.alloc(12);
  header.writeUInt16BE(0, 0); // RFC 6762 multicast response ID must be 0
  header.writeUInt16BE(0x8400, 2); // QR=1, AA=1
  header.writeUInt16BE(0, 4); // QDCOUNT
  header.writeUInt16BE(answers.length, 6); // ANCOUNT
  header.writeUInt16BE(0, 8); // NSCOUNT
  header.writeUInt16BE(0, 10); // ARCOUNT

  return Buffer.concat([header, ...answers]);
}

export interface ParsedDnsQuestion {
  name: string;
  qtype: number;
  qclass: number;
  unicastResponse: boolean;
}

function readDnsNameSafe(buf: Buffer, startOffset: number): { name: string; nextOffset: number } | null {
  const labels: string[] = [];
  let offset = startOffset;
  let nextOffset = -1;
  let jumps = 0;

  while (offset < buf.length) {
    const len = buf[offset];
    if (len === undefined) return null;

    if (len === 0) {
      if (nextOffset === -1) nextOffset = offset + 1;
      return { name: labels.join('.').toLowerCase(), nextOffset };
    }

    // Compression pointer (top two bits set: 11xxxxxx)
    if ((len & 0xc0) === 0xc0) {
      if (offset + 1 >= buf.length) return null;
      jumps += 1;
      if (jumps > MAX_POINTER_JUMPS) return null;
      const pointer = ((len & 0x3f) << 8) | (buf[offset + 1] ?? 0);
      if (pointer >= buf.length) return null;
      if (nextOffset === -1) nextOffset = offset + 2;
      offset = pointer;
      continue;
    }

    // Reserved label type
    if ((len & 0xc0) !== 0) return null;

    const labelEnd = offset + 1 + len;
    if (labelEnd > buf.length) return null;
    labels.push(buf.subarray(offset + 1, labelEnd).toString('utf8'));
    offset = labelEnd;
  }

  return null;
}

/**
 * Safely parses RFC 1035 / RFC 6762 DNS query questions from an untrusted UDP buffer.
 * Returns an empty array for responses, malformed frames, or oversized packets.
 */
export function parseDnsQueryQuestions(buf: Buffer): ParsedDnsQuestion[] {
  if (!Buffer.isBuffer(buf) || buf.length < 12 || buf.length > MAX_UDP_PACKET_BYTES) {
    return [];
  }
  const flags = buf.readUInt16BE(2);
  const isResponse = (flags & 0x8000) !== 0;
  if (isResponse) return [];

  const qdCount = Math.min(buf.readUInt16BE(4), MAX_QUERY_QUESTIONS);
  let offset = 12;
  const questions: ParsedDnsQuestion[] = [];

  for (let i = 0; i < qdCount; i += 1) {
    const parsedName = readDnsNameSafe(buf, offset);
    if (!parsedName || parsedName.nextOffset + 4 > buf.length) {
      break;
    }
    const qtype = buf.readUInt16BE(parsedName.nextOffset);
    const rawClass = buf.readUInt16BE(parsedName.nextOffset + 2);
    questions.push({
      name: parsedName.name,
      qtype,
      qclass: rawClass & 0x7fff,
      unicastResponse: (rawClass & DNS_UNICAST_RESPONSE_BIT) !== 0,
    });
    offset = parsedName.nextOffset + 4;
  }

  return questions;
}

export interface MdnsSocketLike {
  on: (event: string, listener: (...args: any[]) => void) => unknown;
  bind: (port: number, callback?: () => void) => void;
  addMembership: (multicastAddress: string, multicastInterface?: string) => void;
  setMulticastTTL?: (ttl: number) => void;
  setMulticastLoopback?: (flag: boolean) => void;
  send: (
    msg: Buffer,
    port: number,
    address: string,
    callback?: (err: Error | null) => void
  ) => void;
  close: (callback?: () => void) => void;
}

export interface MdnsAdvertiserOptions {
  enabled: boolean;
  hostname?: string;
  instanceLabel?: string;
  serviceType?: string;
  port: number;
  getPrimaryIp?: () => string;
  createSocket?: () => MdnsSocketLike;
}

export interface MdnsAdvertiser {
  start: () => Promise<MdnsAdvertiserStatus>;
  stop: () => Promise<void>;
  reconfigure: (next: { enabled: boolean; hostname?: string }) => Promise<MdnsAdvertiserStatus>;
  getStatus: () => MdnsAdvertiserStatus;
}

/**
 * Zero-dependency optional RFC 6762 / RFC 6763 mDNS responder for factory Wi-Fi LAN discovery.
 *
 * Opt-in only (`GMAO_ENABLE_MDNS=true`). Many industrial VLANs block UDP 5353 multicast,
 * so QR Code and manual IP entry remain the guaranteed primary fallback at all times.
 * Bind/multicast errors fail soft and never crash the HTTP LAN server.
 */
export function createMdnsAdvertiser(options: MdnsAdvertiserOptions): MdnsAdvertiser {
  let enabled = Boolean(options.enabled);
  let hostname = sanitizeMdnsHostname(options.hostname);
  const serviceType = String(options.serviceType || DEFAULT_MDNS_SERVICE_TYPE)
    .trim()
    .toLowerCase()
    .replace(/\.$/, '');
  const instanceLabel = String(options.instanceLabel || DEFAULT_MDNS_INSTANCE_LABEL).trim();
  const instanceFqdn = `${instanceLabel}.${serviceType}`.toLowerCase();
  let fqdn = `${hostname}.local`;
  const resolveIp = () => {
    const candidate = options.getPrimaryIp ? options.getPrimaryIp() : getPrimaryLanIpv4();
    return isValidIpv4(candidate) ? candidate : '127.0.0.1';
  };
  const socketFactory =
    options.createSocket || (() => dgram.createSocket({ type: 'udp4', reuseAddr: true }) as unknown as MdnsSocketLike);

  let socket: MdnsSocketLike | null = null;
  let active = false;
  let opQueue: Promise<unknown> = Promise.resolve();
  let reason: string | undefined = enabled
    ? 'Not started yet.'
    : 'Disabled (enable in Settings → Réseau LAN or set GMAO_ENABLE_MDNS=true).';

  const getStatus = (): MdnsAdvertiserStatus => ({
    enabled,
    active,
    hostname,
    fqdn,
    serviceType,
    primaryIp: resolveIp(),
    port: Math.min(65535, Math.max(1, Math.floor(options.port) || 3000)),
    fallbackMode: 'qr-and-manual-ip',
    ...(reason ? { reason } : {}),
  });

  const formatErrMsg = (err: unknown): string => {
    if (err instanceof Error) return err.message;
    if (typeof err === 'string') return err;
    return 'unknown error';
  };

  const safeSend = (targetSocket: MdnsSocketLike, packet: Buffer, port: number, addr: string) => {
    try {
      targetSocket.send(packet, port, addr, (err) => {
        if (err) {
          serverLogger.warn(`[mDNS] UDP send skipped (${addr}:${port}): ${err.message}`);
        }
      });
    } catch (err) {
      serverLogger.warn(`[mDNS] UDP send error: ${formatErrMsg(err)}`);
    }
  };

  const handleIncomingPacket = (msg: Buffer, rinfo?: { address?: string; port?: number }) => {
    if (!socket || !active) return;
    const questions = parseDnsQueryQuestions(msg);
    if (questions.length === 0) return;

    let matchHostA = false;
    let matchServicePtr = false;
    let matchEnumPtr = false;
    let unicastTarget: { address: string; port: number } | null = null;

    for (const q of questions) {
      const qName = q.name.replace(/\.$/, '');
      const isAny = q.qtype === DNS_TYPE_ANY;
      if (qName === fqdn && (q.qtype === DNS_TYPE_A || isAny)) {
        matchHostA = true;
      } else if (qName === serviceType && (q.qtype === DNS_TYPE_PTR || isAny)) {
        matchServicePtr = true;
      } else if (
        qName === instanceFqdn &&
        (q.qtype === DNS_TYPE_SRV || q.qtype === DNS_TYPE_TXT || isAny)
      ) {
        matchServicePtr = true;
      } else if (qName === DNS_SD_ENUM_SERVICE && (q.qtype === DNS_TYPE_PTR || isAny)) {
        matchEnumPtr = true;
      }

      if (q.unicastResponse && rinfo?.address && rinfo?.port) {
        unicastTarget = { address: rinfo.address, port: rinfo.port };
      }
    }

    if (!matchHostA && !matchServicePtr && !matchEnumPtr) return;

    const packet = buildMdnsResponsePacket({
      fqdn,
      instanceLabel,
      serviceType,
      ipv4: resolveIp(),
      port: options.port,
      ttl: DEFAULT_TTL_SECONDS,
      includeServiceRecords: matchServicePtr,
      includeEnumPtr: matchEnumPtr,
      includeTxt: true,
    });

    if (unicastTarget) {
      safeSend(socket, packet, unicastTarget.port, unicastTarget.address);
    } else {
      safeSend(socket, packet, MDNS_PORT, MDNS_MULTICAST_ADDR);
    }
  };

  const startInner = async (): Promise<MdnsAdvertiserStatus> => {
    if (!enabled) {
      return getStatus();
    }
    if (active && socket) {
      return getStatus();
    }

    let candidate: MdnsSocketLike;
    try {
      candidate = socketFactory();
    } catch (err) {
      reason = `Unable to create UDP socket for mDNS: ${formatErrMsg(err)}`;
      serverLogger.warn(`[mDNS] ${reason}`);
      return getStatus();
    }

    return new Promise<MdnsAdvertiserStatus>((resolve) => {
      let settled = false;
      const failSoft = (err: unknown) => {
        if (settled) return;
        settled = true;
        active = false;
        socket = null;
        reason = `mDNS UDP ${MDNS_PORT} unavailable (${formatErrMsg(err)}). Use QR Code or manual IP.`;
        serverLogger.warn(`[mDNS] ${reason}`);
        try {
          candidate.close();
        } catch {
          // ignore close error on failed socket
        }
        resolve(getStatus());
      };

      candidate.on('error', (err: Error) => {
        if (!settled) {
          failSoft(err);
        } else {
          serverLogger.warn(`[mDNS] Runtime socket error: ${err.message}`);
        }
      });

      candidate.on('message', (msg: Buffer, rinfo: { address?: string; port?: number }) => {
        handleIncomingPacket(msg, rinfo);
      });

      try {
        candidate.bind(MDNS_PORT, () => {
          try {
            const primaryIp = resolveIp();
            if (isValidIpv4(primaryIp) && primaryIp !== '127.0.0.1') {
              try {
                candidate.addMembership(MDNS_MULTICAST_ADDR, primaryIp);
              } catch {
                candidate.addMembership(MDNS_MULTICAST_ADDR);
              }
            } else {
              candidate.addMembership(MDNS_MULTICAST_ADDR);
            }
            candidate.setMulticastTTL?.(255);
            candidate.setMulticastLoopback?.(true);

            socket = candidate;
            active = true;
            reason = undefined;
            settled = true;

            const announcePacket = buildMdnsResponsePacket({
              fqdn,
              instanceLabel,
              serviceType,
              ipv4: primaryIp,
              port: options.port,
              ttl: DEFAULT_TTL_SECONDS,
              includeServiceRecords: true,
              includeEnumPtr: true,
              includeTxt: true,
            });
            safeSend(candidate, announcePacket, MDNS_PORT, MDNS_MULTICAST_ADDR);
            serverLogger.info(
              `[mDNS] Advertising http://${fqdn}:${options.port} (${primaryIp}) on UDP ${MDNS_PORT}.`
            );
            resolve(getStatus());
          } catch (err) {
            failSoft(err);
          }
        });
      } catch (err) {
        failSoft(err);
      }
    });
  };

  const stopInner = async (): Promise<void> => {
    const activeSocket = socket;
    const wasActive = active;
    socket = null;
    active = false;
    if (!activeSocket) return;

    if (wasActive) {
      const goodbye = buildMdnsResponsePacket({
        fqdn,
        instanceLabel,
        serviceType,
        ipv4: resolveIp(),
        port: options.port,
        ttl: 0,
        includeServiceRecords: true,
        includeEnumPtr: false,
        includeTxt: true,
      });
      safeSend(activeSocket, goodbye, MDNS_PORT, MDNS_MULTICAST_ADDR);
    }

    await new Promise<void>((resolve) => {
      try {
        activeSocket.close(() => resolve());
      } catch {
        resolve();
      }
    });
    reason = enabled
      ? 'Stopped.'
      : 'Disabled (enable in Settings → Réseau LAN or set GMAO_ENABLE_MDNS=true).';
  };

  const enqueue = <T>(fn: () => Promise<T>): Promise<T> => {
    const task = opQueue.then(fn, fn);
    opQueue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  };

  const start = () => enqueue(startInner);
  const stop = () => enqueue(stopInner);

  const reconfigure = (next: { enabled: boolean; hostname?: string }): Promise<MdnsAdvertiserStatus> =>
    enqueue(async () => {
      const nextEnabled = Boolean(next.enabled);
      const nextHostname =
        next.hostname !== undefined ? sanitizeMdnsHostname(next.hostname) : hostname;
      const changed = nextEnabled !== enabled || nextHostname !== hostname;

      if (active || socket) {
        if (!changed && nextEnabled) {
          return getStatus();
        }
        await stopInner();
      }

      enabled = nextEnabled;
      hostname = nextHostname;
      fqdn = `${hostname}.local`;

      if (!enabled) {
        reason = 'Disabled (enable in Settings → Réseau LAN or set GMAO_ENABLE_MDNS=true).';
        return getStatus();
      }

      return startInner();
    });

  return {
    start,
    stop,
    reconfigure,
    getStatus,
  };
}
