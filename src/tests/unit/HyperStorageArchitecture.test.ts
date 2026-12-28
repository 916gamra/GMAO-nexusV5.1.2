import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { DeltaWalSnapshotStore } from '../../infrastructure/storage/DeltaWalSnapshotStore';
import { ColumnarTelemetryStore } from '../../infrastructure/storage/ColumnarTelemetryStore';
import { MultiKeyRelationalIndex } from '../../infrastructure/storage/MultiKeyRelationalIndex';

describe('Hyper-Speed Storage & Indexing Architecture Proofs', () => {
  it('1. DeltaWalSnapshotStore — Supports O(1) live reads, Time-Travel replay, FNV-1a corruption detection, and auto-compaction', () => {
    type StockItem = { readonly id: string; readonly qty: number };
    const store = new DeltaWalSnapshotStore<StockItem>(undefined, 10);

    const e1 = store.applyMutation('UPSERT', 'SKU-1', { id: 'SKU-1', qty: 10 }, 1000);
    const e2 = store.applyMutation('UPSERT', 'SKU-1', { id: 'SKU-1', qty: 25 }, 2000);
    store.applyMutation('UPSERT', 'SKU-2', { id: 'SKU-2', qty: 5 }, 3000);
    store.applyMutation('DELETE', 'SKU-1', null, 4000);

    expect(store.getById('SKU-1')).toBeUndefined();
    expect(store.getById('SKU-2')?.qty).toBe(5);

    // السفر عبر الزمن إلى اللحظة e1 ثم e2 قبل الحذف!
    expect(store.reconstructAtSequence(e1.seq).get('SKU-1')?.qty).toBe(10);
    expect(store.reconstructAtSequence(e2.seq).get('SKU-1')?.qty).toBe(25);

    // كشف العبث بسجل WAL عبر تعديل الحمولة دون تحديث بصمة FNV-1a
    const tamperedBundle = store.exportBundle();
    const firstEntry = tamperedBundle.walLog[0];
    if (firstEntry) {
      const corrupted = {
        ...tamperedBundle,
        walLog: [
          { ...firstEntry, payload: { id: 'SKU-1', qty: 9999 } },
          ...tamperedBundle.walLog.slice(1),
        ],
      };
      expect(() => DeltaWalSnapshotStore.fromBundle(corrupted)).toThrow(
        /WAL_CORRUPTION_DETECTED_AT_SEQ_1/
      );
    }

    // الضغط يحرر سجل الـ WAL مع الحفاظ التام على الحالة الحية
    store.compact(5000);
    expect(store.getPendingWalLength()).toBe(0);
    expect(store.getById('SKU-2')?.qty).toBe(5);
  });

  it('2. ColumnarTelemetryStore — Property: TypedArray columnar scan matches naive array filter-reduce 100%', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            machineNumericIdx: fc.integer({ min: 0, max: 8 }),
            closedTimestampSec: fc.integer({ min: 1_000, max: 100_000 }),
            downtimeMinutes: fc.integer({ min: 5, max: 600 }),
            totalCostMad: fc.integer({ min: 50, max: 20_000 }),
            statusFlag: fc.constantFrom(1, 2),
          }),
          { minLength: 1, maxLength: 200 }
        ),
        (rows) => {
          const colStore = new ColumnarTelemetryStore(64);
          for (const r of rows) colStore.append(r);

          const fastRes = colStore.aggregateRange({
            fromSec: 20_000,
            toSec: 80_000,
            machineNumericIdx: 3,
            statusFlag: 1,
          });

          const naiveFiltered = rows.filter(
            (r) =>
              r.closedTimestampSec >= 20_000 &&
              r.closedTimestampSec <= 80_000 &&
              r.machineNumericIdx === 3 &&
              r.statusFlag === 1
          );
          const expectedDown = naiveFiltered.reduce((a, b) => a + b.downtimeMinutes, 0);
          const expectedCost = naiveFiltered.reduce((a, b) => a + b.totalCostMad, 0);

          expect(fastRes.matchedCount).toBe(naiveFiltered.length);
          expect(fastRes.totalDowntimeMinutes).toBeCloseTo(expectedDown, 1);
          expect(fastRes.totalCostMad).toBeCloseTo(expectedCost, 1);
        }
      ),
      { numRuns: 60 }
    );
  });

  it('3. MultiKeyRelationalIndex — Executes multi-facet intersection accurately after updates and removals', () => {
    type WoRec = {
      readonly id: string;
      readonly zone: string;
      readonly status: string;
      readonly loto: 'YES' | 'NO';
    };

    const idx = new MultiKeyRelationalIndex<WoRec>({
      zone: (r) => r.zone,
      status: (r) => r.status,
      loto: (r) => r.loto,
    });

    idx.upsert({ id: 'BT-1', zone: 'INJECTION', status: 'EN_COURS', loto: 'YES' });
    idx.upsert({ id: 'BT-2', zone: 'INJECTION', status: 'EN_COURS', loto: 'NO' });
    idx.upsert({ id: 'BT-3', zone: 'PACKAGING', status: 'EN_COURS', loto: 'YES' });

    expect(
      idx.queryWhere({ zone: 'INJECTION', status: 'EN_COURS', loto: 'YES' }).map((x) => x.id)
    ).toEqual(['BT-1']);

    // تحديث حالة BT-1 إلى CLOTURE يجب أن يزيله فوراً من فهرس EN_COURS دون بقايا شبحية
    idx.upsert({ id: 'BT-1', zone: 'INJECTION', status: 'CLOTURE', loto: 'YES' });
    expect(idx.queryWhere({ zone: 'INJECTION', status: 'EN_COURS', loto: 'YES' })).toHaveLength(0);
    expect(idx.queryWhere({ status: 'CLOTURE' }).map((x) => x.id)).toEqual(['BT-1']);
  });
});
