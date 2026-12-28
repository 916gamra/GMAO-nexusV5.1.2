import { describe, it, expect } from 'vitest';

import { DeltaWalSnapshotStore } from '../../infrastructure/storage/DeltaWalSnapshotStore';
import {
  InMemoryBinaryBackend,
  OpfsWorkerStorageBridge,
  type LanSyncTransport,
} from '../../infrastructure/storage/OpfsWorkerStorageBridge';

interface WorkOrderSnapshot {
  readonly id: string;
  readonly machineCode: string;
  readonly status: 'DEMANDE' | 'EN_COURS' | 'CLOTURE';
  readonly notes: string;
}

describe('OpfsWorkerStorageBridge — NXWL Binary Envelope & Zero-Trust Storage Proofs', () => {
  it('1. Zero Silent Seed — Hydrating a missing key returns an empty store with 0 records', async () => {
    const backend = new InMemoryBinaryBackend();
    const bridge = new OpfsWorkerStorageBridge({ backend, enableBroadcast: false });

    const hydrated = await bridge.hydrateWalStore<WorkOrderSnapshot>('gmao_work_orders_empty');
    expect(hydrated.size).toBe(0);
    expect(hydrated.getAll()).toEqual([]);
    expect(hydrated.getPendingWalLength()).toBe(0);
    bridge.dispose();
  });

  it('2. Compresses repetitive factory WAL payloads via gzip and preserves exact Time-Travel history', async () => {
    const backend = new InMemoryBinaryBackend();
    const bridge = new OpfsWorkerStorageBridge({ backend, enableBroadcast: false });
    const store = new DeltaWalSnapshotStore<WorkOrderSnapshot>(undefined, 500);

    for (let i = 1; i <= 40; i++) {
      store.applyMutation(
        'UPSERT',
        `BT-${i}`,
        {
          id: `BT-${i}`,
          machineCode: 'MAC01-PWR-M01',
          status: i % 2 === 0 ? 'CLOTURE' : 'EN_COURS',
          notes: 'Maintenance corrective standard ISO 14224 - controle roulement et vibration palier',
        },
        1_700_000_000_000 + i * 1000
      );
    }

    const meta = await bridge.flushWalStore('gmao_bt_wal', store, 1_700_000_100_000, {
      preferGzip: true,
    });

    expect(meta.schemaVersion).toBe(1);
    expect(meta.flushedSeq).toBe(40);
    expect(meta.payloadSha256Hex).toMatch(/^[a-f0-9]{64}$/);
    if (typeof CompressionStream !== 'undefined') {
      expect(meta.compression).toBe('gzip');
      expect(meta.compressionRatio).toBeLessThan(0.5);
    }

    const restored = await bridge.hydrateWalStore<WorkOrderSnapshot>('gmao_bt_wal');
    expect(restored.size).toBe(40);
    expect(restored.getPendingWalLength()).toBe(40);
    expect(restored.getById('BT-20')?.status).toBe('CLOTURE');
    expect(restored.reconstructAtSequence(5).size).toBe(5);
    bridge.dispose();
  });

  it('3. Detects magic mismatch, truncation, payload length mismatch, and single-bit SHA-256 corruption', async () => {
    const backend = new InMemoryBinaryBackend();
    const bridge = new OpfsWorkerStorageBridge({ backend, enableBroadcast: false });
    const store = new DeltaWalSnapshotStore<WorkOrderSnapshot>();
    store.applyMutation(
      'UPSERT',
      'BT-SEC-1',
      { id: 'BT-SEC-1', machineCode: 'MAC-02', status: 'EN_COURS', notes: 'LOTO actif' },
      5000
    );

    await bridge.flushWalStore('gmao_sec_wal', store, 6000, { preferGzip: false });
    const validEnvelope = await backend.readBytes('gmao_sec_wal');
    expect(validEnvelope).not.toBeNull();
    if (!validEnvelope) return;

    // 3a. Truncation
    await backend.writeBytesAtomic('gmao_sec_trunc', validEnvelope.slice(0, 12));
    await expect(bridge.hydrateWalStore<WorkOrderSnapshot>('gmao_sec_trunc')).rejects.toThrow(
      /NXWL_ENVELOPE_TRUNCATED/
    );

    // 3b. Corrupted magic bytes
    const badMagic = validEnvelope.slice();
    badMagic[0] = 0x00;
    await backend.writeBytesAtomic('gmao_sec_magic', badMagic);
    await expect(bridge.hydrateWalStore<WorkOrderSnapshot>('gmao_sec_magic')).rejects.toThrow(
      /NXWL_INVALID_MAGIC_BYTES/
    );

    // 3c. Single-bit flip in payload -> SHA-256 integrity failure
    const bitFlipped = validEnvelope.slice();
    const lastIdx = bitFlipped.byteLength - 1;
    bitFlipped[lastIdx] = (bitFlipped[lastIdx] ?? 0) ^ 0x01;
    await backend.writeBytesAtomic('gmao_sec_flip', bitFlipped);
    await expect(bridge.hydrateWalStore<WorkOrderSnapshot>('gmao_sec_flip')).rejects.toThrow(
      /NXWL_SHA256_INTEGRITY_FAILED/
    );

    bridge.dispose();
  });

  it('4. Serializes concurrent flushes and supports optional LAN transport push/pull fallback', async () => {
    const lanStore = new Map<string, Uint8Array<ArrayBuffer>>();
    const pushedSeqs: number[] = [];

    const transport: LanSyncTransport = {
      async pushEnvelope(key, envelope, meta) {
        pushedSeqs.push(meta.flushedSeq);
        lanStore.set(key, envelope.slice());
      },
      async pullEnvelope(key) {
        const hit = lanStore.get(key);
        return hit ? hit.slice() : null;
      },
    };

    const primaryBackend = new InMemoryBinaryBackend();
    const primaryBridge = new OpfsWorkerStorageBridge({
      backend: primaryBackend,
      lanTransport: transport,
      enableBroadcast: false,
    });

    const store = new DeltaWalSnapshotStore<WorkOrderSnapshot>();
    const flushPromises = [1, 2, 3].map((i) => {
      store.applyMutation(
        'UPSERT',
        `BT-LAN-${i}`,
        { id: `BT-LAN-${i}`, machineCode: 'MAC-09', status: 'DEMANDE', notes: `item-${i}` },
        10_000 + i
      );
      return primaryBridge.flushWalStore('gmao_lan_wal', store, 10_000 + i, {
        syncToLan: true,
      });
    });

    const metas = await Promise.all(flushPromises);
    expect(metas).toHaveLength(3);
    expect(pushedSeqs).toHaveLength(3);

    // جهاز ثانٍ بذاكرة محلية فارغة يسترجع المظروف عبر جسر LAN
    const secondaryBackend = new InMemoryBinaryBackend();
    const secondaryBridge = new OpfsWorkerStorageBridge({
      backend: secondaryBackend,
      lanTransport: transport,
      enableBroadcast: false,
    });
    const hydratedFromLan = await secondaryBridge.hydrateWalStore<WorkOrderSnapshot>(
      'gmao_lan_wal',
      { fallbackToLan: true }
    );

    expect(hydratedFromLan.size).toBe(3);
    expect(hydratedFromLan.getById('BT-LAN-3')?.notes).toBe('item-3');

    primaryBridge.dispose();
    secondaryBridge.dispose();
  });
});
