import { describe, expect, it } from 'vitest';
import {
  buildForensicWalFromAuditEvents,
  computeSnapshotFieldDiff,
  inspectNxwlBinaryArchive,
  inspectSequenceState,
  runZeroTrustTamperProof,
  sealAndVerifyNxwlEnvelope,
  type ForensicAuditInput,
} from '../../application/services/forensics/TimeTravelForensicService';
import { InMemoryBinaryBackend } from '../../infrastructure/storage/OpfsWorkerStorageBridge';

const SAMPLE_EVENTS: readonly ForensicAuditInput[] = [
  {
    id: 'evt-3',
    ts: '2026-12-28T10:30:00.000Z',
    actorName: 'A. Mansouri',
    actorRole: 'ADMIN',
    actionType: 'STOCK_PRICE_CHANGED',
    entityType: 'STOCK_ITEM',
    entityId: 'RLT-6205',
    before: { stockInitial: 10, prixUnitaire: 120 },
    after: { stockInitial: 10, prixUnitaire: 145 },
    meta: { summary: 'Révision tarif fournisseur +25 MAD' },
  },
  {
    id: 'evt-1',
    ts: '2026-12-28T08:00:00.000Z',
    actorName: 'A. Mansouri',
    actorRole: 'ADMIN',
    actionType: 'STOCK_INITIAL_CHANGED',
    entityType: 'STOCK_ITEM',
    entityId: 'RLT-6205',
    before: null,
    after: { stockInitial: 10, prixUnitaire: 120 },
    meta: { summary: 'Initialisation article RLT-6205' },
  },
  {
    id: 'evt-2',
    ts: '2026-12-28T09:15:00.000Z',
    actorName: 'K. Bennani',
    actorRole: 'MANAGER',
    actionType: 'MACHINE_ARCHIVED',
    entityType: 'MACHINE',
    entityId: 'M-COMP-04',
    before: { status: 'ACTIVE', zone: 'Z-UTIL' },
    after: { status: 'ARCHIVEE', zone: 'Z-UTIL' },
    meta: { summary: 'Mise hors service compresseur M-COMP-04' },
  },
];

describe('TimeTravelForensicService', () => {
  it('enforces Zero Silent Seed when 0 audit events are supplied', () => {
    const ctx = buildForensicWalFromAuditEvents([]);
    expect(ctx.headSeq).toBe(0);
    expect(ctx.timeline).toHaveLength(0);
    expect(ctx.store.size).toBe(0);

    const inspection = inspectSequenceState(ctx, 0);
    expect(inspection.targetSeq).toBe(0);
    expect(inspection.reconstructedEntities).toHaveLength(0);
    expect(inspection.selectedEntry).toBeNull();
  });

  it('orders events chronologically and reconstructs exact historical states via DeltaWalSnapshotStore', () => {
    const ctx = buildForensicWalFromAuditEvents(SAMPLE_EVENTS);

    expect(ctx.baseSeq).toBe(0);
    expect(ctx.headSeq).toBe(3);
    expect(ctx.verifiedChecksums).toBe(3);
    expect(ctx.timeline.map((t) => t.sourceAuditId)).toEqual(['evt-1', 'evt-2', 'evt-3']);
    expect(ctx.entityTypes).toEqual(['MACHINE', 'STOCK_ITEM']);

    // Point-in-time at seq = 1: only RLT-6205 exists with prixUnitaire = 120
    const atSeq1 = inspectSequenceState(ctx, 1);
    expect(atSeq1.reconstructedEntities).toHaveLength(1);
    expect(atSeq1.reconstructedEntities[0]?.id).toBe('STOCK_ITEM:RLT-6205');
    expect(atSeq1.reconstructedEntities[0]?.snapshot?.prixUnitaire).toBe(120);

    // Point-in-time at seq = 2: both entities exist, RLT-6205 still at 120
    const atSeq2 = inspectSequenceState(ctx, 2);
    expect(atSeq2.reconstructedEntities).toHaveLength(2);
    const machineAt2 = atSeq2.reconstructedEntities.find((e) => e.id === 'MACHINE:M-COMP-04');
    expect(machineAt2?.snapshot?.status).toBe('ARCHIVEE');
    expect(atSeq2.changedFieldCount).toBe(1);
    expect(atSeq2.diffRows[0]).toMatchObject({
      field: 'status',
      kind: 'MODIFIED',
      beforeValue: 'ACTIVE',
      afterValue: 'ARCHIVEE',
    });

    // Point-in-time at seq = 3: RLT-6205 updated to prixUnitaire = 145
    const atSeq3 = inspectSequenceState(ctx, 3);
    const stockAt3 = atSeq3.reconstructedEntities.find((e) => e.id === 'STOCK_ITEM:RLT-6205');
    expect(stockAt3?.snapshot?.prixUnitaire).toBe(145);
    expect(atSeq3.changedFieldCount).toBe(1);
  });

  it('seals WAL into NXWL binary envelope, verifies round-trip hydration, and imports offline .nxwl archive', async () => {
    const ctx = buildForensicWalFromAuditEvents(SAMPLE_EVENTS);
    const backend = new InMemoryBinaryBackend();

    const sealReport = await sealAndVerifyNxwlEnvelope(ctx.store, 1_767_000_000_000, {
      backend,
      storageKey: 'test_forensic_wal',
    });

    expect(sealReport.roundTripVerified).toBe(true);
    expect(sealReport.hydratedSeq).toBe(3);
    expect(sealReport.hydratedEntityCount).toBe(2);
    expect(sealReport.meta.payloadSha256Hex).toMatch(/^[a-f0-9]{64}$/);
    expect(sealReport.envelopeBytes.byteLength).toBe(sealReport.meta.envelopeByteLength);

    // Re-import the exact sealed binary .nxwl bytes offline
    const parsed = await inspectNxwlBinaryArchive(sealReport.envelopeBytes, 'audit_test.nxwl');
    expect(parsed.ok).toBe(true);
    if ('context' in parsed) {
      expect(parsed.context.headSeq).toBe(3);
      expect(parsed.context.timeline).toHaveLength(3);
      expect(parsed.context.sourceLabel).toContain('audit_test.nxwl');
    }

    // Flip 1 bit in archive -> offline archive inspector MUST reject cryptographically
    const corruptedBytes = new Uint8Array(sealReport.envelopeBytes);
    corruptedBytes[corruptedBytes.byteLength - 1] ^= 0x01;
    const corruptedRes = await inspectNxwlBinaryArchive(corruptedBytes, 'tampered.nxwl');
    expect(corruptedRes.ok).toBe(false);
    if ('errorCode' in corruptedRes) {
      expect(corruptedRes.errorCode).toBe('NXWL_SHA256_INTEGRITY_FAILED');
    }
  });

  it('proves deterministic 1-bit NXWL SHA-256 and WAL FNV-1a tamper detection on both populated and empty stores', async () => {
    const populatedCtx = buildForensicWalFromAuditEvents(SAMPLE_EVENTS);
    const populatedProof = await runZeroTrustTamperProof(populatedCtx.store, 1_767_000_000_000);
    expect(populatedProof.allProofsPassed).toBe(true);
    expect(populatedProof.nxwlErrorCode).toBe('NXWL_SHA256_INTEGRITY_FAILED');
    expect(populatedProof.walErrorCode).toBe('WAL_CORRUPTION_DETECTED_AT_SEQ_1');
    expect(populatedProof.usedIsolatedProbeForEmptyWal).toBe(false);

    const emptyCtx = buildForensicWalFromAuditEvents([]);
    const emptyProof = await runZeroTrustTamperProof(emptyCtx.store, 1_767_000_000_000);
    expect(emptyProof.allProofsPassed).toBe(true);
    expect(emptyProof.usedIsolatedProbeForEmptyWal).toBe(true);
    expect(emptyCtx.store.size).toBe(0);
  });

  it('orders changed fields before unchanged fields in snapshot diffs', () => {
    const diffs = computeSnapshotFieldDiff(
      { a: 1, b: 'old', c: true },
      { a: 1, b: 'new', d: 42 }
    );
    expect(diffs.map((d) => `${d.field}:${d.kind}`)).toEqual([
      'b:MODIFIED',
      'd:ADDED',
      'c:REMOVED',
      'a:UNCHANGED',
    ]);
  });
});
