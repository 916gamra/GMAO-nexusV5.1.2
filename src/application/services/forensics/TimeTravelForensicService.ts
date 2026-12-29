/**
 * @file TimeTravelForensicService.ts
 * @module application/services/forensics/TimeTravelForensicService
 * @description
 * Pure forensic time-travel engine bridging institutional GMAO audit events
 * with DeltaWalSnapshotStore (FNV-1a per-entry checksums + Point-in-Time Recovery)
 * and OpfsWorkerStorageBridge (NXWL 41-byte binary envelope + gzip + SHA-256).
 *
 * Strictly read-only with respect to live SSOT collections and Zero Silent Seed compliant.
 */

import {
  DeltaWalSnapshotStore,
  type PersistedWalBundle,
  type WalDeltaEntry,
} from '../../../infrastructure/storage/DeltaWalSnapshotStore';
import {
  InMemoryBinaryBackend,
  OpfsBinaryBackend,
  OpfsWorkerStorageBridge,
  type BinaryStorageBackend,
  type EncryptedOrCompressedEnvelopeMeta,
} from '../../../infrastructure/storage/OpfsWorkerStorageBridge';

export interface ForensicAuditInput {
  readonly id?: string;
  readonly ts?: string;
  readonly timestamp?: string;
  readonly actorId?: string;
  readonly userId?: string;
  readonly actorName?: string;
  readonly actorRole?: string;
  readonly actionType?: string;
  readonly action?: string;
  readonly entityType?: string;
  readonly entity?: string;
  readonly entityId?: string;
  readonly before?: unknown;
  readonly after?: unknown;
  readonly meta?: Readonly<Record<string, unknown>>;
}

export interface ForensicEntityState {
  readonly id: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly lastActionType: string;
  readonly lastActorName: string;
  readonly lastActorRole: string;
  readonly lastTimestampIso: string;
  readonly summary: string;
  readonly snapshot: Readonly<Record<string, unknown>> | null;
  readonly sourceAuditId: string;
}

export interface ForensicTimelineItem {
  readonly seq: number;
  readonly timestampMs: number;
  readonly timestampIso: string;
  readonly op: 'UPSERT' | 'DELETE';
  readonly key: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly actionType: string;
  readonly actorName: string;
  readonly actorRole: string;
  readonly summary: string;
  readonly crc32Hex: string;
  readonly before: Readonly<Record<string, unknown>> | null;
  readonly after: Readonly<Record<string, unknown>> | null;
  readonly sourceAuditId: string;
}

export interface ForensicFieldDiff {
  readonly field: string;
  readonly kind: 'ADDED' | 'MODIFIED' | 'REMOVED' | 'UNCHANGED';
  readonly beforeValue: string;
  readonly afterValue: string;
}

export interface ForensicWalContext {
  readonly store: DeltaWalSnapshotStore<ForensicEntityState>;
  readonly timeline: readonly ForensicTimelineItem[];
  readonly entityTypes: readonly string[];
  readonly baseSeq: number;
  readonly headSeq: number;
  readonly verifiedChecksums: number;
  readonly sourceLabel: string;
}

export interface SequenceInspectionResult {
  readonly targetSeq: number;
  readonly reconstructedEntities: readonly ForensicEntityState[];
  readonly selectedEntry: ForensicTimelineItem | null;
  readonly diffRows: readonly ForensicFieldDiff[];
  readonly changedFieldCount: number;
}

export type ForensicStorageBackendKind = 'OPFS' | 'MEMORY';

export interface SealedNxwlVerificationReport {
  readonly meta: EncryptedOrCompressedEnvelopeMeta;
  readonly activeBackend: ForensicStorageBackendKind;
  readonly roundTripVerified: boolean;
  readonly hydratedEntityCount: number;
  readonly hydratedSeq: number;
  readonly envelopeBytes: Uint8Array<ArrayBuffer>;
}

export interface ZeroTrustTamperProofReport {
  readonly executedAtMs: number;
  readonly nxwlTamperCaught: boolean;
  readonly nxwlErrorCode: string;
  readonly walTamperCaught: boolean;
  readonly walErrorCode: string;
  readonly usedIsolatedProbeForEmptyWal: boolean;
  readonly allProofsPassed: boolean;
}

export type NxwlArchiveParseResult =
  | {
      readonly ok: true;
      readonly context: ForensicWalContext;
      readonly byteLength: number;
    }
  | {
      readonly ok: false;
      readonly errorCode: string;
    };

export const FORENSIC_WAL_STORAGE_KEY = 'nexus_forensic_audit_wal_v1';

const DELETE_ACTION_PATTERN = /(DELETED|PURGED|REMOVED|WIPED|CLEARED)/i;

function toPlainObject(raw: unknown): Readonly<Record<string, unknown>> | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Readonly<Record<string, unknown>>;
  }
  return { value: raw };
}

function safeString(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw.trim();
  }
  if (typeof raw === 'number' || typeof raw === 'boolean') {
    return String(raw);
  }
  return fallback;
}

function parseTimestampMs(rawIso: string | undefined, fallbackIndex: number): number {
  if (rawIso) {
    const parsed = Date.parse(rawIso);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallbackIndex * 1000;
}

function formatDiffValue(val: unknown): string {
  if (val === undefined) return '∅';
  if (val === null) return 'null';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return '[objet]';
  }
}

export function computeSnapshotFieldDiff(
  before: Readonly<Record<string, unknown>> | null,
  after: Readonly<Record<string, unknown>> | null
): readonly ForensicFieldDiff[] {
  const keys = new Set<string>();
  if (before) {
    for (const k of Object.keys(before)) keys.add(k);
  }
  if (after) {
    for (const k of Object.keys(after)) keys.add(k);
  }

  const rows: ForensicFieldDiff[] = [];
  const sortedKeys = [...keys].sort((a, b) => a.localeCompare(b));

  for (const field of sortedKeys) {
    const hasBefore = before !== null && Object.hasOwn(before, field);
    const hasAfter = after !== null && Object.hasOwn(after, field);
    const beforeStr = hasBefore ? formatDiffValue(before[field]) : '∅';
    const afterStr = hasAfter ? formatDiffValue(after[field]) : '∅';

    let kind: ForensicFieldDiff['kind'];
    if (!hasBefore && hasAfter) {
      kind = 'ADDED';
    } else if (hasBefore && !hasAfter) {
      kind = 'REMOVED';
    } else if (beforeStr !== afterStr) {
      kind = 'MODIFIED';
    } else {
      kind = 'UNCHANGED';
    }

    rows.push({ field, kind, beforeValue: beforeStr, afterValue: afterStr });
  }

  const kindRank: Record<ForensicFieldDiff['kind'], number> = {
    MODIFIED: 0,
    ADDED: 1,
    REMOVED: 2,
    UNCHANGED: 3,
  };

  return rows.sort((a, b) => {
    const diffRank = kindRank[a.kind] - kindRank[b.kind];
    return diffRank !== 0 ? diffRank : a.field.localeCompare(b.field);
  });
}

function normalizeAndSortAuditInputs(events: readonly ForensicAuditInput[]): Array<{
  readonly index: number;
  readonly id: string;
  readonly timestampMs: number;
  readonly timestampIso: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly actionType: string;
  readonly actorName: string;
  readonly actorRole: string;
  readonly summary: string;
  readonly before: Readonly<Record<string, unknown>> | null;
  readonly after: Readonly<Record<string, unknown>> | null;
}> {
  const seenIds = new Set<string>();
  const normalized: Array<{
    readonly index: number;
    readonly id: string;
    readonly timestampMs: number;
    readonly timestampIso: string;
    readonly entityType: string;
    readonly entityId: string;
    readonly actionType: string;
    readonly actorName: string;
    readonly actorRole: string;
    readonly summary: string;
    readonly before: Readonly<Record<string, unknown>> | null;
    readonly after: Readonly<Record<string, unknown>> | null;
  }> = [];

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (!ev) continue;
    const rawTs = typeof ev.ts === 'string' ? ev.ts : typeof ev.timestamp === 'string' ? ev.timestamp : undefined;
    const tsMs = parseTimestampMs(rawTs, i + 1);
    const tsIso = rawTs && Number.isFinite(Date.parse(rawTs)) ? rawTs : new Date(tsMs).toISOString();
    const entityType = safeString(ev.entityType ?? ev.entity, 'SYSTEM').toUpperCase();
    const entityId = safeString(ev.entityId, `EVT-${i + 1}`);
    const actionType = safeString(ev.actionType ?? ev.action, 'STATE_MUTATION');
    const dedupeKey = ev.id && ev.id.trim().length > 0 ? ev.id.trim() : `${tsIso}|${entityType}|${entityId}|${actionType}|${i}`;

    if (seenIds.has(dedupeKey)) continue;
    seenIds.add(dedupeKey);

    const summary =
      ev.meta && typeof ev.meta.summary === 'string' && ev.meta.summary.trim().length > 0
        ? ev.meta.summary.trim()
        : `${actionType} · ${entityType}:${entityId}`;

    normalized.push({
      index: i,
      id: dedupeKey,
      timestampMs: tsMs,
      timestampIso: tsIso,
      entityType,
      entityId,
      actionType,
      actorName: safeString(ev.actorName ?? ev.actorId ?? ev.userId, 'Système'),
      actorRole: safeString(ev.actorRole, 'SYSTEM'),
      summary,
      before: toPlainObject(ev.before),
      after: toPlainObject(ev.after),
    });
  }

  return normalized.sort((a, b) => {
    if (a.timestampMs !== b.timestampMs) return a.timestampMs - b.timestampMs;
    return a.index - b.index;
  });
}

/**
 * Constructs a verified, FNV-1a-checksummed DeltaWalSnapshotStore from real audit events.
 * Zero Silent Seed: 0 input events produces an empty store with currentSeq === 0.
 */
export function buildForensicWalFromAuditEvents(
  events: readonly ForensicAuditInput[],
  sourceLabel = 'Journal d’Audit SSOT (Live)'
): ForensicWalContext {
  const ordered = normalizeAndSortAuditInputs(events);
  const threshold = Math.max(10_000, ordered.length + 100);
  const store = new DeltaWalSnapshotStore<ForensicEntityState>(undefined, threshold);
  const timeline: ForensicTimelineItem[] = [];
  const entityTypeSet = new Set<string>();

  for (const item of ordered) {
    const key = `${item.entityType}:${item.entityId}`;
    entityTypeSet.add(item.entityType);

    const isDelete = item.after === null && DELETE_ACTION_PATTERN.test(item.actionType);
    const op: 'UPSERT' | 'DELETE' = isDelete ? 'DELETE' : 'UPSERT';
    const effectiveSnapshot = item.after ?? item.before ?? { action: item.actionType };

    const payload: ForensicEntityState | null =
      op === 'DELETE'
        ? null
        : {
            id: key,
            entityType: item.entityType,
            entityId: item.entityId,
            lastActionType: item.actionType,
            lastActorName: item.actorName,
            lastActorRole: item.actorRole,
            lastTimestampIso: item.timestampIso,
            summary: item.summary,
            snapshot: effectiveSnapshot,
            sourceAuditId: item.id,
          };

    const walEntry = store.applyMutation(op, key, payload, item.timestampMs);

    timeline.push({
      seq: walEntry.seq,
      timestampMs: walEntry.timestampMs,
      timestampIso: item.timestampIso,
      op: walEntry.op,
      key,
      entityType: item.entityType,
      entityId: item.entityId,
      actionType: item.actionType,
      actorName: item.actorName,
      actorRole: item.actorRole,
      summary: item.summary,
      crc32Hex: walEntry.crc32Hex,
      before: item.before,
      after: item.after,
      sourceAuditId: item.id,
    });
  }

  // Verify every WAL entry via strict FNV-1a bundle round-trip
  const verifiedStore = DeltaWalSnapshotStore.fromBundle<ForensicEntityState>(store.exportBundle());
  const bundle = verifiedStore.exportBundle();

  return {
    store: verifiedStore,
    timeline,
    entityTypes: [...entityTypeSet].sort((a, b) => a.localeCompare(b)),
    baseSeq: bundle.checkpoint.baseSeq,
    headSeq: verifiedStore.currentSeq,
    verifiedChecksums: bundle.walLog.length,
    sourceLabel,
  };
}

/**
 * Executes true Point-in-Time Recovery at targetSeq using DeltaWalSnapshotStore.reconstructAtSequence.
 */
export function inspectSequenceState(
  context: ForensicWalContext,
  targetSeq: number
): SequenceInspectionResult {
  const clampedSeq = Math.max(context.baseSeq, Math.min(context.headSeq, Math.floor(targetSeq)));
  const reconstructedMap = context.store.reconstructAtSequence(clampedSeq);
  const reconstructedEntities = [...reconstructedMap.values()].sort((a, b) =>
    a.id.localeCompare(b.id)
  );

  const selectedEntry = context.timeline.find((entry) => entry.seq === clampedSeq) ?? null;
  const diffRows = selectedEntry
    ? computeSnapshotFieldDiff(selectedEntry.before, selectedEntry.after)
    : [];
  const changedFieldCount = diffRows.filter((row) => row.kind !== 'UNCHANGED').length;

  return {
    targetSeq: clampedSeq,
    reconstructedEntities,
    selectedEntry,
    diffRows,
    changedFieldCount,
  };
}

/**
 * Resilient BinaryStorageBackend: prefers real browser OPFS and falls back cleanly
 * to InMemoryBinaryBackend if OPFS is unavailable or restricted by iframe security policy.
 */
class ResilientForensicBinaryBackend implements BinaryStorageBackend {
  private readonly memoryFallback = new InMemoryBinaryBackend();
  private readonly opfsBackend: OpfsBinaryBackend | null;
  private activeKind: ForensicStorageBackendKind;

  public constructor(preferOpfs = true) {
    const hasOpfs =
      preferOpfs &&
      typeof navigator !== 'undefined' &&
      typeof navigator.storage?.getDirectory === 'function';
    this.opfsBackend = hasOpfs ? new OpfsBinaryBackend('nexus_gmao_forensic_wal') : null;
    this.activeKind = hasOpfs ? 'OPFS' : 'MEMORY';
  }

  public getActiveKind(): ForensicStorageBackendKind {
    return this.activeKind;
  }

  public async readBytes(storageKey: string): Promise<Uint8Array<ArrayBuffer> | null> {
    if (this.opfsBackend && this.activeKind === 'OPFS') {
      try {
        return await this.opfsBackend.readBytes(storageKey);
      } catch {
        this.activeKind = 'MEMORY';
      }
    }
    return this.memoryFallback.readBytes(storageKey);
  }

  public async writeBytesAtomic(storageKey: string, data: Uint8Array<ArrayBuffer>): Promise<void> {
    if (this.opfsBackend && this.activeKind === 'OPFS') {
      try {
        await this.opfsBackend.writeBytesAtomic(storageKey, data);
        return;
      } catch {
        this.activeKind = 'MEMORY';
      }
    }
    await this.memoryFallback.writeBytesAtomic(storageKey, data);
  }

  public async deleteKey(storageKey: string): Promise<void> {
    if (this.opfsBackend && this.activeKind === 'OPFS') {
      try {
        await this.opfsBackend.deleteKey(storageKey);
      } catch {
        this.activeKind = 'MEMORY';
      }
    }
    await this.memoryFallback.deleteKey(storageKey);
  }
}

/**
 * Seals the WAL store into a binary NXWL envelope (41-byte header + gzip + SHA-256),
 * persists it via OpfsWorkerStorageBridge, and immediately re-hydrates & verifies round-trip integrity.
 */
export async function sealAndVerifyNxwlEnvelope(
  store: DeltaWalSnapshotStore<ForensicEntityState>,
  nowMs: number,
  options?: {
    readonly storageKey?: string;
    readonly preferGzip?: boolean;
    readonly backend?: BinaryStorageBackend;
  }
): Promise<SealedNxwlVerificationReport> {
  const storageKey = options?.storageKey ?? FORENSIC_WAL_STORAGE_KEY;
  const resilientBackend = options?.backend ? null : new ResilientForensicBinaryBackend(true);
  const backend = options?.backend ?? resilientBackend!;
  const bridge = new OpfsWorkerStorageBridge({
    backend,
    enableBroadcast: false,
  });

  try {
    const meta = await bridge.flushWalStore(storageKey, store, nowMs, {
      preferGzip: options?.preferGzip ?? true,
    });
    const hydrated = await bridge.hydrateWalStore<ForensicEntityState>(storageKey);
    const storedBytes = await backend.readBytes(storageKey);
    const roundTripVerified =
      storedBytes !== null &&
      hydrated.currentSeq === store.currentSeq &&
      hydrated.size === store.size;

    return {
      meta,
      activeBackend: resilientBackend ? resilientBackend.getActiveKind() : 'MEMORY',
      roundTripVerified,
      hydratedEntityCount: hydrated.size,
      hydratedSeq: hydrated.currentSeq,
      envelopeBytes: storedBytes ?? new Uint8Array(0),
    };
  } finally {
    bridge.dispose();
  }
}

/**
 * Non-destructive Zero-Trust self-test:
 * 1. Flips 1 bit in an isolated NXWL binary envelope copy -> proves SHA-256 rejection.
 * 2. Mutates 1 entry in an isolated WAL bundle copy -> proves FNV-1a CRC32 rejection.
 * Never mutates the live store or persisted storage.
 */
export async function runZeroTrustTamperProof(
  store: DeltaWalSnapshotStore<ForensicEntityState>,
  nowMs: number
): Promise<ZeroTrustTamperProofReport> {
  const rawBytes = new TextEncoder().encode(JSON.stringify(store.exportBundle()));
  const rawView = new Uint8Array(rawBytes.byteLength);
  rawView.set(rawBytes);

  const { envelope } = await OpfsWorkerStorageBridge.packBinaryEnvelope(rawView, true);
  const tamperedEnvelope = new Uint8Array(envelope.byteLength);
  tamperedEnvelope.set(envelope);
  tamperedEnvelope[tamperedEnvelope.byteLength - 1] =
    (tamperedEnvelope[tamperedEnvelope.byteLength - 1] ?? 0) ^ 0x01;

  let nxwlTamperCaught = false;
  let nxwlErrorCode = 'NOT_CAUGHT';
  try {
    await OpfsWorkerStorageBridge.unpackBinaryEnvelope(tamperedEnvelope);
  } catch (err: unknown) {
    nxwlTamperCaught = true;
    nxwlErrorCode = err instanceof Error ? err.message : String(err);
  }

  let probeBundle: PersistedWalBundle<ForensicEntityState> = store.exportBundle();
  let usedIsolatedProbeForEmptyWal = false;

  if (probeBundle.walLog.length === 0) {
    usedIsolatedProbeForEmptyWal = true;
    const probeStore = new DeltaWalSnapshotStore<ForensicEntityState>(undefined, 50);
    probeStore.applyMutation(
      'UPSERT',
      'PROBE:INTEGRITY_CHECK',
      {
        id: 'PROBE:INTEGRITY_CHECK',
        entityType: 'PROBE',
        entityId: 'INTEGRITY_CHECK',
        lastActionType: 'SELF_TEST_PROBE',
        lastActorName: 'Zero-Trust Verifier',
        lastActorRole: 'SYSTEM',
        lastTimestampIso: new Date(nowMs).toISOString(),
        summary: 'Sonde isolée en mémoire (usine vide)',
        snapshot: { check: 'FNV-1a' },
        sourceAuditId: 'probe-1',
      },
      nowMs
    );
    probeBundle = probeStore.exportBundle();
  }

  const firstEntry = probeBundle.walLog[0];
  let walTamperCaught = false;
  let walErrorCode = 'NOT_CAUGHT';

  if (firstEntry) {
    const mutatedFirst: WalDeltaEntry<ForensicEntityState> = {
      ...firstEntry,
      entityId: `${firstEntry.entityId}_TAMPERED`,
    };
    const mutatedBundle: PersistedWalBundle<ForensicEntityState> = {
      ...probeBundle,
      walLog: [mutatedFirst, ...probeBundle.walLog.slice(1)],
    };

    try {
      DeltaWalSnapshotStore.fromBundle<ForensicEntityState>(mutatedBundle);
    } catch (err: unknown) {
      walTamperCaught = true;
      walErrorCode = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    executedAtMs: nowMs,
    nxwlTamperCaught,
    nxwlErrorCode,
    walTamperCaught,
    walErrorCode,
    usedIsolatedProbeForEmptyWal,
    allProofsPassed:
      nxwlTamperCaught &&
      nxwlErrorCode === 'NXWL_SHA256_INTEGRITY_FAILED' &&
      walTamperCaught &&
      walErrorCode.startsWith('WAL_CORRUPTION_DETECTED_AT_SEQ_'),
  };
}

/**
 * Unpacks and cryptographically verifies an external .nxwl binary archive file
 * so auditors can inspect historical WAL archives completely offline.
 */
export async function inspectNxwlBinaryArchive(
  bytes: Uint8Array,
  fileName: string
): Promise<NxwlArchiveParseResult> {
  try {
    const view = new Uint8Array(bytes.byteLength);
    view.set(bytes);
    const rawJsonBytes = await OpfsWorkerStorageBridge.unpackBinaryEnvelope(view);
    const parsed = JSON.parse(
      new TextDecoder().decode(rawJsonBytes)
    ) as PersistedWalBundle<ForensicEntityState>;
    const verifiedStore = DeltaWalSnapshotStore.fromBundle<ForensicEntityState>(parsed);
    const bundle = verifiedStore.exportBundle();

    const entityTypeSet = new Set<string>();
    const timeline: ForensicTimelineItem[] = [];
    const runningSnapshotByKey = new Map<string, Readonly<Record<string, unknown>> | null>();

    for (const [k, ent] of Object.entries(bundle.checkpoint.entities)) {
      entityTypeSet.add(ent.entityType);
      runningSnapshotByKey.set(k, ent.snapshot);
    }

    for (const entry of bundle.walLog) {
      const entityType = entry.payload?.entityType ?? entry.entityId.split(':')[0] ?? 'SYSTEM';
      const entityId = entry.payload?.entityId ?? entry.entityId.split(':').slice(1).join(':') ?? entry.entityId;
      entityTypeSet.add(entityType);

      const beforeSnap = runningSnapshotByKey.get(entry.entityId) ?? null;
      const afterSnap = entry.op === 'DELETE' ? null : (entry.payload?.snapshot ?? null);
      runningSnapshotByKey.set(entry.entityId, afterSnap);

      timeline.push({
        seq: entry.seq,
        timestampMs: entry.timestampMs,
        timestampIso: entry.payload?.lastTimestampIso ?? new Date(entry.timestampMs).toISOString(),
        op: entry.op,
        key: entry.entityId,
        entityType,
        entityId,
        actionType: entry.payload?.lastActionType ?? entry.op,
        actorName: entry.payload?.lastActorName ?? 'Archive',
        actorRole: entry.payload?.lastActorRole ?? 'ARCHIVE',
        summary: entry.payload?.summary ?? `${entry.op} · ${entry.entityId}`,
        crc32Hex: entry.crc32Hex,
        before: beforeSnap,
        after: afterSnap,
        sourceAuditId: entry.payload?.sourceAuditId ?? `seq-${entry.seq}`,
      });
    }

    return {
      ok: true,
      byteLength: bytes.byteLength,
      context: {
        store: verifiedStore,
        timeline,
        entityTypes: [...entityTypeSet].sort((a, b) => a.localeCompare(b)),
        baseSeq: bundle.checkpoint.baseSeq,
        headSeq: verifiedStore.currentSeq,
        verifiedChecksums: bundle.walLog.length,
        sourceLabel: `Archive .nxwl vérifiée (${fileName})`,
      },
    };
  } catch (err: unknown) {
    return {
      ok: false,
      errorCode: err instanceof Error ? err.message : 'NXWL_ARCHIVE_INVALID',
    };
  }
}

/**
 * Removes any persisted forensic WAL file from OPFS during full factory reset.
 */
export async function clearPersistedForensicWal(
  storageKey = FORENSIC_WAL_STORAGE_KEY
): Promise<void> {
  const backend = new ResilientForensicBinaryBackend(true);
  await backend.deleteKey(storageKey);
}
