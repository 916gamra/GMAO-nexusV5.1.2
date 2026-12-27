import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import { randomBytesHex } from '../../core/security/nativeCrypto.ts';
import { normalizeServerRole } from '../../core/security/serverRbacPolicy.ts';
import {
  buildCspHeaderValue,
  renderHtmlWithCspNonce,
} from '../middleware/securityHeaders.ts';
import { getPrimaryLanIpv4, listLanIpv4Interfaces } from '../network/mdnsAdvertiser.ts';
import type {
  GmaoApiRequest,
  GmaoDbState,
  HostRuntimeConfig,
  HostRuntimeConfigUpdateInput,
  MdnsAdvertiserStatus,
  MdnsConfigUpdateInput,
  ServerSecurityEnvStatus,
  SqliteBackupResult,
  SqliteStorageInfo,
  SseTicketEntry,
} from '../types.ts';

/**
 * Mounts health diagnostics, LAN network discovery, lightweight revision polling,
 * SQLite database diagnostics/backups, ticketed SSE broadcast stream, and production static SPA serving.
 */
export function createSystemRoutesController(deps: {
  app: express.Application;
  dbState: GmaoDbState;
  port: number;
  sseTickets: Map<string, SseTicketEntry>;
  sseTicketTtlMs: number;
  pruneSecurityCaches: (nowMs: number) => void;
  authenticateApi: express.RequestHandler;
  storageDescriptor?: string;
  getStorageInfo?: () => SqliteStorageInfo;
  createHotBackup?: (actor?: string) => Promise<SqliteBackupResult>;
  getMdnsStatus?: () => MdnsAdvertiserStatus;
  updateMdnsConfig?: (
    input: MdnsConfigUpdateInput,
    actor: string
  ) => Promise<MdnsAdvertiserStatus>;
  getHostConfig?: () => HostRuntimeConfig;
  updateHostConfig?: (
    input: HostRuntimeConfigUpdateInput,
    actor: string
  ) => Promise<HostRuntimeConfig>;
  getSecurityEnvStatus?: () => ServerSecurityEnvStatus;
}) {
  const {
    app,
    dbState,
    port,
    sseTickets,
    sseTicketTtlMs,
    pruneSecurityCaches,
    authenticateApi,
    storageDescriptor,
    getStorageInfo,
    createHotBackup,
    getMdnsStatus,
    updateMdnsConfig,
    getHostConfig,
    updateHostConfig,
    getSecurityEnvStatus,
  } = deps;

  const sseClients = new Set<express.Response>();

  const broadcastSseEvent = (eventPayload: Record<string, unknown>) => {
    const frame = `data: ${JSON.stringify(eventPayload)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(frame);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  const healthHandler: express.RequestHandler = (_req, res) => {
    const info = getStorageInfo?.();
    res.json({
      status: 'healthy',
      service: 'GMAO Enterprise Backend API',
      timestamp: new Date().toISOString(),
      version: dbState.version,
      storage: storageDescriptor || 'SQLite Single-File ACID Engine (WAL)',
      storageEngine: info?.engine || 'sqlite',
      journalMode: info?.journalMode || 'WAL',
    });
  };

  const dbInfoHandler: express.RequestHandler = (req, res) => {
    const gmaoReq = req as GmaoApiRequest;
    const role = normalizeServerRole(gmaoReq.resolvedServerActor?.effectiveRole);
    if (!gmaoReq.resolvedServerActor?.sessionVerified || (role !== 'ADMIN' && role !== 'RESPONSABLE_MAINTENANCE')) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        message: 'Verified ADMIN or RESPONSABLE_MAINTENANCE session required to inspect database info.',
      });
    }
    if (!getStorageInfo) {
      return res.status(404).json({
        success: false,
        message: 'Database diagnostics unavailable.',
      });
    }
    return res.json({
      success: true,
      data: getStorageInfo(),
    });
  };

  const dbBackupHandler: express.RequestHandler = async (req, res) => {
    const gmaoReq = req as GmaoApiRequest;
    const role = normalizeServerRole(gmaoReq.resolvedServerActor?.effectiveRole);
    if (!gmaoReq.resolvedServerActor?.sessionVerified || (role !== 'ADMIN' && role !== 'RESPONSABLE_MAINTENANCE')) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        message: 'Verified ADMIN or RESPONSABLE_MAINTENANCE session required to create database backups.',
      });
    }
    if (!createHotBackup) {
      return res.status(400).json({
        success: false,
        code: 'BACKUP_UNSUPPORTED_ENGINE',
        message: 'Online SQLite VACUUM INTO backup is only available when the SQLite engine is active.',
      });
    }
    const actorName = String(gmaoReq.resolvedServerActor?.actorName || role).trim();
    const actorId = String(gmaoReq.resolvedServerActor?.actorId || '').trim();
    const actor = (actorId ? `${actorName} (${actorId})` : actorName).slice(0, 120);
    try {
      const backup = await createHotBackup(actor);
      return res.status(201).json({
        success: true,
        data: backup,
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        code: 'BACKUP_FAILED',
        message: err instanceof Error ? err.message : 'Failed to create SQLite hot backup',
      });
    }
  };

  const networkInfoHandler: express.RequestHandler = (_req, res) => {
    try {
      const interfaces = listLanIpv4Interfaces();
      const primaryIp = getPrimaryLanIpv4(interfaces);
      const hostPort = Number(port) || 3000;
      const baseHostUrl = `http://${primaryIp}:${hostPort}`;
      const mdnsStatus: MdnsAdvertiserStatus | undefined = getMdnsStatus
        ? getMdnsStatus()
        : undefined;
      const hostConfig: HostRuntimeConfig | undefined = getHostConfig
        ? getHostConfig()
        : undefined;

      return res.json({
        success: true,
        hostname: os.hostname(),
        port: hostPort,
        primaryIp,
        interfaces,
        urls: {
          desktop: baseHostUrl,
          mobile: `${baseHostUrl}/#mobile`,
          soloMobile: `${baseHostUrl}/solo-mobile/`,
        },
        ...(mdnsStatus ? { mdns: mdnsStatus } : {}),
        ...(hostConfig ? { hostConfig } : {}),
        version: dbState.version,
        updatedAt: dbState.updatedAt,
        connectedClients: sseClients.size,
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: err instanceof Error ? err.message : 'Failed to inspect network interfaces',
      });
    }
  };

  const requireVerifiedAdmin = (req: express.Request, res: express.Response): string | null => {
    const gmaoReq = req as GmaoApiRequest;
    const role = normalizeServerRole(gmaoReq.resolvedServerActor?.effectiveRole);
    if (!gmaoReq.resolvedServerActor?.sessionVerified || role !== 'ADMIN') {
      res.status(403).json({
        success: false,
        code: 'ADMIN_REQUIRED',
        message: 'Verified ADMIN session required.',
      });
      return null;
    }
    const actorName = String(gmaoReq.resolvedServerActor?.actorName || 'admin').trim();
    const actorId = String(gmaoReq.resolvedServerActor?.actorId || '').trim();
    return (actorId ? `${actorName} (${actorId})` : actorName).slice(0, 120);
  };

  const updateMdnsHandler: express.RequestHandler = async (req, res) => {
    const actor = requireVerifiedAdmin(req, res);
    if (!actor) return;
    if (!updateMdnsConfig) {
      return res.status(501).json({
        success: false,
        code: 'MDNS_RECONFIGURE_UNAVAILABLE',
        message: 'Live mDNS reconfiguration is not available.',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    if (typeof body.enabled !== 'boolean') {
      return res.status(400).json({
        success: false,
        code: 'INVALID_MDNS_CONFIG',
        message: 'Field "enabled" must be a boolean.',
      });
    }
    if (body.hostname !== undefined && typeof body.hostname !== 'string') {
      return res.status(400).json({
        success: false,
        code: 'INVALID_MDNS_HOSTNAME',
        message: 'Field "hostname" must be a string.',
      });
    }

    try {
      const updated = await updateMdnsConfig(
        {
          enabled: body.enabled,
          ...(typeof body.hostname === 'string' ? { hostname: body.hostname } : {}),
        },
        actor
      );
      return res.json({
        success: true,
        data: updated,
      });
    } catch {
      return res.status(500).json({
        success: false,
        code: 'MDNS_UPDATE_FAILED',
        message: 'Failed to update mDNS configuration.',
      });
    }
  };

  const updateHostConfigHandler: express.RequestHandler = async (req, res) => {
    const actor = requireVerifiedAdmin(req, res);
    if (!actor) return;
    if (!updateHostConfig) {
      return res.status(501).json({
        success: false,
        code: 'HOST_CONFIG_UNAVAILABLE',
        message: 'Live host configuration update is not available.',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const hasBackupRetention = body.backupRetention !== undefined;
    const hasRequireSyncPin = body.requireSyncPin !== undefined;
    const hasAutoBackupEnabled = body.autoBackupEnabled !== undefined;
    const hasAutoBackupIntervalMinutes = body.autoBackupIntervalMinutes !== undefined;
    if (
      !hasBackupRetention &&
      !hasRequireSyncPin &&
      !hasAutoBackupEnabled &&
      !hasAutoBackupIntervalMinutes
    ) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_HOST_CONFIG',
        message:
          'At least one field ("backupRetention", "requireSyncPin", "autoBackupEnabled", or "autoBackupIntervalMinutes") is required.',
      });
    }

    const currentLimits = getHostConfig?.();
    const minRetention = currentLimits?.minBackupRetention ?? 1;
    const maxRetention = currentLimits?.maxBackupRetention ?? 100;
    const minInterval = currentLimits?.minAutoBackupIntervalMinutes ?? 15;
    const maxInterval = currentLimits?.maxAutoBackupIntervalMinutes ?? 10080;

    if (
      hasBackupRetention &&
      (typeof body.backupRetention !== 'number' ||
        !Number.isInteger(body.backupRetention) ||
        body.backupRetention < minRetention ||
        body.backupRetention > maxRetention)
    ) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_BACKUP_RETENTION',
        message: `Field "backupRetention" must be an integer between ${minRetention} and ${maxRetention}.`,
      });
    }

    if (hasRequireSyncPin && typeof body.requireSyncPin !== 'boolean') {
      return res.status(400).json({
        success: false,
        code: 'INVALID_REQUIRE_SYNC_PIN',
        message: 'Field "requireSyncPin" must be a boolean.',
      });
    }

    if (hasAutoBackupEnabled && typeof body.autoBackupEnabled !== 'boolean') {
      return res.status(400).json({
        success: false,
        code: 'INVALID_AUTO_BACKUP_ENABLED',
        message: 'Field "autoBackupEnabled" must be a boolean.',
      });
    }

    if (
      hasAutoBackupIntervalMinutes &&
      (typeof body.autoBackupIntervalMinutes !== 'number' ||
        !Number.isInteger(body.autoBackupIntervalMinutes) ||
        body.autoBackupIntervalMinutes < minInterval ||
        body.autoBackupIntervalMinutes > maxInterval)
    ) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_AUTO_BACKUP_INTERVAL',
        message: `Field "autoBackupIntervalMinutes" must be an integer between ${minInterval} and ${maxInterval}.`,
      });
    }

    try {
      const updated = await updateHostConfig(
        {
          ...(hasBackupRetention ? { backupRetention: body.backupRetention as number } : {}),
          ...(hasRequireSyncPin ? { requireSyncPin: body.requireSyncPin as boolean } : {}),
          ...(hasAutoBackupEnabled
            ? { autoBackupEnabled: body.autoBackupEnabled as boolean }
            : {}),
          ...(hasAutoBackupIntervalMinutes
            ? { autoBackupIntervalMinutes: body.autoBackupIntervalMinutes as number }
            : {}),
        },
        actor
      );
      return res.json({
        success: true,
        data: updated,
      });
    } catch {
      return res.status(500).json({
        success: false,
        code: 'HOST_CONFIG_UPDATE_FAILED',
        message: 'Failed to update host runtime configuration.',
      });
    }
  };

  const securityEnvStatusHandler: express.RequestHandler = (req, res) => {
    const actor = requireVerifiedAdmin(req, res);
    if (!actor) return;
    if (!getSecurityEnvStatus) {
      return res.status(404).json({
        success: false,
        message: 'Security environment diagnostics unavailable.',
      });
    }
    return res.json({
      success: true,
      data: getSecurityEnvStatus(),
    });
  };

  const revisionHandler: express.RequestHandler = (_req, res) => {
    res.setHeader('ETag', `W/"v${dbState.version}"`);
    return res.json({
      success: true,
      version: dbState.version,
      updatedAt: dbState.updatedAt,
    });
  };

  const issueSseTicketHandler: express.RequestHandler = (req, res) => {
    const gmaoReq = req as GmaoApiRequest;
    const now = Date.now();
    if (sseTickets.size >= 1000) {
      pruneSecurityCaches(now);
      if (sseTickets.size >= 1000) {
        const oldestKey = sseTickets.keys().next().value;
        if (oldestKey) sseTickets.delete(oldestKey);
      }
    }
    const ticket = randomBytesHex(24);
    const resolvedActor = gmaoReq.resolvedServerActor;
    sseTickets.set(ticket, {
      sub: String(resolvedActor?.actorId || 'bootstrap'),
      role: String(resolvedActor?.effectiveRole || 'VIEWER'),
      ip: String(req.socket?.remoteAddress || req.ip || 'unknown'),
      exp: now + sseTicketTtlMs,
    });
    return res.json({
      success: true,
      ticket,
      expiresIn: Math.floor(sseTicketTtlMs / 1000),
    });
  };

  const sseStreamHandler: express.RequestHandler = (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(
      `data: ${JSON.stringify({
        type: 'CONNECTED',
        version: dbState.version,
        updatedAt: dbState.updatedAt,
      })}\n\n`
    );

    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  };

  const mountRoutes = () => {
    app.get('/api/health', healthHandler);
    app.get('/api/gmao/health', healthHandler);
    app.get('/api/network/info', authenticateApi, networkInfoHandler);
    app.put('/api/network/mdns', authenticateApi, updateMdnsHandler);
    app.put('/api/network/host-config', authenticateApi, updateHostConfigHandler);
    app.get('/api/security/env-status', authenticateApi, securityEnvStatusHandler);
    app.get('/api/gmao/revision', revisionHandler);
    app.get('/api/gmao/db/info', dbInfoHandler);
    app.post('/api/gmao/db/backup', dbBackupHandler);
    app.post('/api/gmao/events/ticket', issueSseTicketHandler);
    app.get('/api/gmao/events', sseStreamHandler);
  };

  const mountProductionStaticWithCspNonce = (distDirectory: string) => {
    const resolvedDist = path.resolve(distDirectory);
    if (!fs.existsSync(resolvedDist)) return;

    // Neutralize any previously registered VitePWA /sw.js so only /service-worker.js operates in production
    app.get(['/sw.js', '/registerSW.js'], (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.send(
        `self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('workbox-precache')).map((k) => caches.delete(k)));
      await self.registration.unregister();
    } catch {}
  })());
  self.clients.claim();
});`
      );
    });

    app.use(expressStaticMiddleware(resolvedDist));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        return next();
      }
      const indexFile = path.join(resolvedDist, 'index.html');
      if (!fs.existsSync(indexFile)) {
        return res.status(404).send('Not Found');
      }
      try {
        const rawHtml = fs.readFileSync(indexFile, 'utf-8');
        const nonce = String(res.locals?.cspNonce || randomBytesHex(16));
        res.setHeader(
          'Content-Security-Policy',
          buildCspHeaderValue({ isProduction: true, nonce, isHtml: true })
        );
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(renderHtmlWithCspNonce(rawHtml, nonce));
      } catch (err) {
        return next(err);
      }
    });
  };

  const closeAllSseClients = () => {
    for (const client of sseClients) {
      try {
        client.end();
      } catch {
        // ignore close error
      }
    }
    sseClients.clear();
  };

  return {
    mountRoutes,
    broadcastSseEvent,
    mountProductionStaticWithCspNonce,
    closeAllSseClients,
  };
}

function expressStaticMiddleware(resolvedDist: string): express.RequestHandler {
  return express.static(resolvedDist, { index: false });
}
