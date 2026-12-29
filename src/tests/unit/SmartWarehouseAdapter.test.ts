import { describe, it, expect } from 'vitest';
import { SmartWarehouseAdapter } from '../../application/services/warehouse/SmartWarehouseAdapter';
import type { IMouvement, IStockItem, IWarehouseItem } from '../../types/domain';

describe('SmartWarehouseAdapter (Application Facade)', () => {
  const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);

  it('returns clean empty summaries for zero-record factory baseline', () => {
    const slotting = SmartWarehouseAdapter.buildSmartSlottingPlan({
      stockItems: [],
      warehouseItems: [],
      mouvements: [],
      nowEpochMs: NOW,
    });
    expect(slotting.totalSkus).toBe(0);
    expect(slotting.rows).toHaveLength(0);
    expect(slotting.goldenZonePickSharePct).toBe(0);
    expect(slotting.heavyErgonomicAlertsCount).toBe(0);

    const standby = SmartWarehouseAdapter.auditStandbyRotatingAssetsCatalog({
      warehouseItems: [],
      nowEpochMs: NOW,
    });
    expect(standby.assets).toHaveLength(0);
    expect(standby.directivesCount).toBe(0);

    const fefo = SmartWarehouseAdapter.extractFefoTrackedCatalog({
      stockItems: [],
      mouvements: [],
      nowEpochMs: NOW,
    });
    expect(fefo).toHaveLength(0);
  });

  it('aggregates 12-month Sorties into ABC-XYZ slotting and enforces >= 15kg heavy floor safety rule', () => {
    const stockItems: IStockItem[] = [
      {
        id: 'S-1',
        ref: 'ROUL-6205',
        designation: 'Roulement SKF 6205-2RS',
        stockInitial: 20,
        stockActuel: 18,
        seuil: 5,
        prixUnitaire: 450,
        poids_kg: 0.4,
        emplacement: 'Z-OR-PORTE-N2',
      },
      {
        id: 'S-2',
        ref: 'REDUC-HEAVY',
        designation: 'Bloc Réducteur Fonte 28kg',
        stockInitial: 4,
        stockActuel: 3,
        seuil: 1,
        prixUnitaire: 3200,
        poids_kg: 28.5,
        emplacement: 'ARCH-HAUT-04',
      },
    ];

    // Regular monthly picks across 12 months of 2026 for ROUL-6205 -> low CV (X) + high annual value (A)
    const mouvements: IMouvement[] = Array.from({ length: 12 }, (_, idx) => ({
      id: `M-${idx + 1}`,
      code_bon: `BS-${idx + 1}`,
      date: `2026-${String(idx + 1).padStart(2, '0')}-10`,
      ref: 'ROUL-6205',
      quantite: 10,
      type: 'Sortie Interne',
    }));
    mouvements.push({
      id: 'M-HEAVY',
      code_bon: 'BS-H1',
      date: '2026-11-12',
      ref: 'REDUC-HEAVY',
      quantite: 1,
      type: 'Sortie',
    });

    const plan = SmartWarehouseAdapter.buildSmartSlottingPlan({
      stockItems,
      warehouseItems: [],
      mouvements,
      nowEpochMs: NOW,
    });

    expect(plan.totalSkus).toBe(2);
    expect(plan.total12mPicks).toBe(121);
    expect(plan.heavyItemsCount).toBe(1);
    expect(plan.heavyErgonomicAlertsCount).toBe(1);

    const roul = plan.rows.find((r) => r.skuId === 'ROUL-6205')!;
    expect(roul.matrixCode).toBe('AX');
    expect(roul.recommendedZone).toBe('GOLDEN_WAIST_NEAR_DOOR');
    expect(roul.alignmentStatus).toBe('ALIGNED');

    const heavy = plan.rows.find((r) => r.skuId === 'REDUC-HEAVY')!;
    expect(heavy.recommendedZone).toBe('FLOOR_HEAVY_PALLET');
    expect(heavy.alignmentStatus).toBe('CONFLICT');
    expect(heavy.suggestedBinCode).toBe('SOL-PAL-01');
  });

  it('audits standby rotating motors/pumps, ignores mounted machines, and builds preservation patches', () => {
    const dayMs = 86_400_000;
    const warehouseItems: IWarehouseItem[] = [
      {
        id_warehouse_item: 'MOT-STBY-01',
        nature: 'COMPONENT',
        designation: 'Moteur Triphasé 37kW Réserve',
        status: 'En stock (Disponible)',
        rattachement_type: 'ENTREPOT',
        emplacement: 'MAG-B2',
        last_shaft_rotation_at: new Date(NOW - 110 * dayMs).toISOString(),
        last_megger_test_at: new Date(NOW - 210 * dayMs).toISOString(),
      },
      {
        id_warehouse_item: 'MOT-MOUNTED-02',
        nature: 'COMPONENT',
        designation: 'Moteur Ligne Extrusion En Service',
        status: 'En service',
        rattachement_type: 'MACHINE',
        id_machine_registered: 'M-01',
      },
    ];

    const audit = SmartWarehouseAdapter.auditStandbyRotatingAssetsCatalog({
      warehouseItems,
      nowEpochMs: NOW,
    });

    expect(audit.assets).toHaveLength(1);
    expect(audit.directivesCount).toBe(1);
    expect(audit.overdueRotationCount).toBe(1);
    expect(audit.overdueMeggerCount).toBe(1);
    expect(audit.assets[0].directive?.requiresShaftTurn125Deg).toBe(true);
    expect(audit.assets[0].directive?.requiresMeggerTest).toBe(true);

    const patchedRot = SmartWarehouseAdapter.buildPreservationPatch({
      existingItem: warehouseItems[0],
      actionType: 'SHAFT_ROTATION_450',
      nowEpochMs: NOW,
    });
    expect(patchedRot.last_shaft_rotation_at).toBe(new Date(NOW).toISOString());
    expect(patchedRot.last_shaft_rotation_turns).toBe(1.25);

    const patchedMeg = SmartWarehouseAdapter.buildPreservationPatch({
      existingItem: patchedRot,
      actionType: 'MEGGER_INSULATION_TEST',
      meggerMohm: 620,
      nowEpochMs: NOW,
    });
    expect(patchedMeg.last_megger_test_at).toBe(new Date(NOW).toISOString());
    expect(patchedMeg.last_megger_mohm).toBe(620);

    const reAudit = SmartWarehouseAdapter.auditStandbyRotatingAssetsCatalog({
      warehouseItems: [patchedMeg],
      nowEpochMs: NOW,
    });
    expect(reAudit.directivesCount).toBe(0);
    expect(reAudit.compliantCount).toBe(1);
  });

  it('extracts FEFO lots from movements, quarantines expired batches, and detects shortage cleanly', () => {
    const stockItems: IStockItem[] = [
      {
        id: 'S-GLUE',
        ref: 'COL-LOCTITE',
        designation: 'Colle Anaérobie Loctite 243',
        stockInitial: 0,
        stockActuel: 15,
      },
    ];

    const mouvements: IMouvement[] = [
      {
        id: 'IN-1',
        code_bon: 'BE-01',
        date: '2026-01-10',
        ref: 'COL-LOCTITE',
        quantite: 5,
        type: 'Entrée Fournisseur',
        lot_number: 'LOT-OLD-EXP',
        date_peremption: '2026-06-01',
      },
      {
        id: 'IN-2',
        code_bon: 'BE-02',
        date: '2026-08-10',
        ref: 'COL-LOCTITE',
        quantite: 4,
        type: 'Entrée Fournisseur',
        lot_number: 'LOT-SOON',
        date_peremption: '2027-02-01',
      },
      {
        id: 'IN-3',
        code_bon: 'BE-03',
        date: '2026-10-10',
        ref: 'COL-LOCTITE',
        quantite: 6,
        type: 'Entrée Fournisseur',
        lot_number: 'LOT-FRESH',
        date_peremption: '2027-11-01',
      },
    ];

    const catalog = SmartWarehouseAdapter.extractFefoTrackedCatalog({
      stockItems,
      mouvements,
      nowEpochMs: NOW,
    });

    expect(catalog).toHaveLength(1);
    expect(catalog[0].expiredBatchIds).toEqual(['LOT-OLD-EXP']);
    expect(catalog[0].validBatchCount).toBe(2);

    const fefoOk = SmartWarehouseAdapter.evaluateFefoAllocation({
      summary: catalog[0],
      requestedQty: 7,
      nowEpochMs: NOW,
    });
    expect(fefoOk?.fulfilled).toBe(true);
    expect(fefoOk?.quarantinedExpiredBatchIds).toEqual(['LOT-OLD-EXP']);
    expect(fefoOk?.allocations.map((a) => `${a.batchId}:${a.allocatedQty}`)).toEqual([
      'LOT-SOON:4',
      'LOT-FRESH:3',
    ]);

    const fefoShort = SmartWarehouseAdapter.evaluateFefoAllocation({
      summary: catalog[0],
      requestedQty: 12,
      nowEpochMs: NOW,
    });
    expect(fefoShort?.fulfilled).toBe(false);
    expect(fefoShort?.shortageQty).toBe(2);
  });
});
