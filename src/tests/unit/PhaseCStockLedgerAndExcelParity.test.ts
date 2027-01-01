import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGmaoStore } from '../../store/useGmaoStore';
import { StockCalculationService } from '../../domain/pdr/services/StockCalculationService';
import { ExcelFormulaEngine } from '../../core/domain/services/ExcelFormulaEngine';
import { reactiveCalculationEngine } from '../../services/reactiveCalculationEngine';
import { excelEngineService } from '../../services/excelEngineService';
import {
  allocateStockSortieFifoFefo,
  buildItemLotsAndBins,
  computeDynamicCump,
} from '../../domain/stock/stockLotValuationService';
import { computeStockMrpForecast } from '../../domain/stock/stockMrpForecastService';
import { computeReservedStockMap } from '../../core/security/validationReconciliation';
import { TaskEntity } from '../../domain/maintenance/entities/TaskEntity';
import { useAppComplexHandlers } from '../../hooks/useAppComplexHandlers';
import { validateProjectedStockInvariant } from '../../server/stockInvariantGuard';
import { stockIndexStore } from '../../application/StockIndexStore';
import { movementRepository } from '../../application/MovementRepository';
import { AuthService } from '../../core/security/AuthService';
import type { IMouvement, IStockItem } from '../../types/domain';

let currentUserSpy: ReturnType<typeof vi.spyOn> | null = null;

function seedSession(role: string, id = 'USR-ADMIN', name = 'Admin Test') {
  currentUserSpy?.mockRestore();
  currentUserSpy = vi.spyOn(AuthService.prototype, 'getCurrentUser').mockReturnValue({
    id,
    name,
    nom: name,
    email: `${id.toLowerCase()}@nexus.local`,
    role,
  } as any);
}

function resetStore() {
  useGmaoStore.setState({
    rawStock: [],
    mouvements: [],
    sortieDemands: [],
    replenishmentOrders: [],
    needRequests: [],
    correctiveInterventions: [],
    preventiveTasks: [],
    preventiveExecutions: [],
    auditEvents: [],
    machines: [],
    technicians: [],
  });
  movementRepository.bulkReplace([], new Map());
}

function createComplexHandlers() {
  const s = useGmaoStore.getState();
  // useAppComplexHandlers is a pure handler factory with zero React hooks inside
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useAppComplexHandlers({
    zones: s.zones,
    setZones: s.setZones,
    operations: s.operations,
    setOperations: s.setOperations,
    technicians: s.technicians,
    setTechnicians: s.setTechnicians,
    machines: s.machines,
    _machines: s.machines,
    setMachines: s.setMachines,
    mouvements: s.mouvements,
    setMouvements: s.setMouvements,
    rawStock: s.rawStock,
    setRawStock: s.setRawStock,
    designations: s.designations,
    setDesignations: s.setDesignations,
    setFamilies: s.setFamilies,
    setTemplates: s.setTemplates,
    setCompGroups: s.setCompGroups,
    setCompFamilies: s.setCompFamilies,
    setCompTemplates: s.setCompTemplates,
    setPartGroups: s.setPartGroups,
    setPartTypes: s.setPartTypes,
    setPartDesignations: s.setPartDesignations,
    setWarehouseItems: s.setWarehouseItems,
    setBlueprints: s.setBlueprints,
    setSortiesExterne: s.setSortiesExterne,
    setSortieDemands: s.setSortieDemands,
    setPreventiveTasks: s.setPreventiveTasks,
    setPreventiveExecutions: s.setPreventiveExecutions,
    setCorrectiveInterventions: s.setCorrectiveInterventions,
    appendAuditEvent: s.appendAuditEvent,
    showToast: vi.fn(),
  } as any);
}

describe('Phase C — Stock Ledger, Maker-Checker, PO Lifecycle & 3-Way Excel Parity', () => {
  beforeEach(() => {
    localStorage.clear();
    seedSession('ADMIN', 'USR-ADMIN', 'Superviseur Magasin');
    resetStore();
  });

  afterEach(() => {
    currentUserSpy?.mockRestore();
    currentUserSpy = null;
    resetStore();
  });

  it('C-01: editing or deleting one line of a multi-line Bon never corrupts or deletes sibling lines', async () => {
    const initialMvts: IMouvement[] = [
      {
        id: 'MVT-L1',
        code_bon: 'Bon-005',
        ref: 'PDR-A',
        quantite: 2,
        type: 'Sortie Interne',
        date: '2026-06-10',
        technicien: 'Ali',
      },
      {
        id: 'MVT-L2',
        code_bon: 'Bon-005',
        ref: 'PDR-B',
        quantite: 4,
        type: 'Sortie Interne',
        date: '2026-06-10',
        technicien: 'Ali',
      },
      {
        id: 'MVT-L3',
        code_bon: 'Bon-005',
        ref: 'PDR-C',
        quantite: 7,
        type: 'Sortie Interne',
        date: '2026-06-10',
        technicien: 'Ali',
      },
    ];

    useGmaoStore.setState({
      rawStock: [
        { id: 'S-A', ref: 'PDR-A', designation: 'Joint A', stockInitial: 20, seuil: 3 } as IStockItem,
        { id: 'S-B', ref: 'PDR-B', designation: 'Joint B', stockInitial: 20, seuil: 3 } as IStockItem,
        { id: 'S-C', ref: 'PDR-C', designation: 'Joint C', stockInitial: 20, seuil: 3 } as IStockItem,
      ],
      mouvements: initialMvts,
    });
    movementRepository.bulkReplace(
      initialMvts as any[],
      new Map([
        ['PDR-A', 20],
        ['PDR-B', 20],
        ['PDR-C', 20],
      ])
    );

    // Edit ONLY MVT-L1 while passing the shared code_bon 'Bon-005'
    await createComplexHandlers().handleUpdateMouvement('MVT-L1', {
      code_bon: 'Bon-005',
      ref: 'PDR-A',
      quantite: 5,
    });

    const afterEdit = useGmaoStore.getState().mouvements;
    expect(afterEdit).toHaveLength(3);
    expect(afterEdit.find((m) => m.id === 'MVT-L1')).toMatchObject({ ref: 'PDR-A', quantite: 5 });
    expect(afterEdit.find((m) => m.id === 'MVT-L2')).toMatchObject({ ref: 'PDR-B', quantite: 4 });
    expect(afterEdit.find((m) => m.id === 'MVT-L3')).toMatchObject({ ref: 'PDR-C', quantite: 7 });

    // Delete ONLY MVT-L2; MVT-L1 and MVT-L3 must survive intact
    await createComplexHandlers().handleDeleteMouvement('MVT-L2');

    const afterDelete = useGmaoStore.getState().mouvements;
    expect(afterDelete).toHaveLength(2);
    expect(afterDelete.map((m) => m.id).sort()).toEqual(['MVT-L1', 'MVT-L3']);
    expect(afterDelete.find((m) => m.id === 'MVT-L3')).toMatchObject({ ref: 'PDR-C', quantite: 7 });
  });

  it('C-02: proves 4-way mathematical parity across StockCalculationService, reactiveCalculationEngine, ExcelFormulaEngine, and ExcelJS workbook', async () => {
    const rawStock: IStockItem[] = [
      { id: 'S1', ref: 'ROUL-6205', designation: 'Roulement 6205', stockInitial: 10, seuil: 5 } as IStockItem,
      { id: 'S2', ref: 'COUR-B42', designation: 'Courroie B42', stockInitial: 6, seuil: 4 } as IStockItem,
      { id: 'S3', ref: 'JOINT-80', designation: 'Joint Spy 80', stockInitial: 3, seuil: 2 } as IStockItem,
      {
        id: 'S4',
        ref: 'CAPTEUR-SPEC',
        designation: 'Capteur Achat Unique',
        stockInitial: 1,
        seuil: 2,
        isAchatUnique: true,
      } as IStockItem,
    ];

    const mouvements: IMouvement[] = [
      { id: 'M1', code_bon: 'BE-01', ref: 'ROUL-6205', type: 'Entrée Externe', quantite: 8, date: '2026-06-01' },
      { id: 'M2', code_bon: 'BE-02', ref: 'ROUL-6205', type: 'Retour Atelier', quantite: 2, date: '2026-06-02' },
      { id: 'M3', code_bon: 'BS-03', ref: 'ROUL-6205', type: 'Sortie Interne', quantite: 4, date: '2026-06-03' },
      { id: 'M4', code_bon: 'BS-04', ref: 'ROUL-6205', type: 'Bon de Sortie', quantite: 3, date: '2026-06-04' },
      // ROUL-6205 => 10 + 10 - 7 = 13 (>5 => OK)
      { id: 'M5', code_bon: 'BR-05', ref: 'COUR-B42', type: 'Réception', quantite: 1, date: '2026-06-01' },
      { id: 'M6', code_bon: 'BS-06', ref: 'COUR-B42', type: 'OUT', quantite: 4, date: '2026-06-02' },
      // COUR-B42 => 6 + 1 - 4 = 3 (<=4 => ALERTE)
      { id: 'M7', code_bon: 'BS-07', ref: 'JOINT-80', type: 'Sortie Externe', quantite: 3, date: '2026-06-02' },
      // JOINT-80 => 3 + 0 - 3 = 0 (<=0 => RUPTURE)
      { id: 'M8', code_bon: 'BS-08', ref: 'CAPTEUR-SPEC', type: 'Sortie Interne', quantite: 1, date: '2026-06-03' },
      // CAPTEUR-SPEC => 1 + 0 - 1 = 0, but isAchatUnique => OK
    ];

    // Hydrate incremental index so reactiveCalculationEngine uses live index path
    movementRepository.bulkReplace(
      mouvements as any[],
      new Map(rawStock.map((s) => [s.ref, Number(s.stockInitial)]))
    );
    expect(stockIndexStore.isHydrated()).toBe(true);

    const domainAll = StockCalculationService.calculateAllStocks(rawStock, mouvements);
    const reactiveAll = reactiveCalculationEngine.recalculateStockReactive(rawStock, mouvements);

    // Also build Excel workbook passing ONLY rawStock (forcing live fallback totals) + mouvements
    const wb = await excelEngineService.buildGmaoWorkbook({
      rawStock,
      mouvements,
    });
    const wsStock = wb.getWorksheet('Stock_Actuel')!;
    const wsMvts = wb.getWorksheet('Mouvements')!;
    const wsSynth = wb.getWorksheet('Synthèse_GMAO')!;

    // Verify Mouvements!D contains strictly canonical Excel types so Excel SUMIFS evaluates identically
    const exportedMvtTypes: string[] = [];
    for (let r = 2; r <= mouvements.length + 1; r++) {
      exportedMvtTypes.push(String(wsMvts.getRow(r).getCell('type').value));
    }
    expect(exportedMvtTypes).toEqual([
      'Entrée',
      'Entrée',
      'Sortie',
      'Sortie',
      'Entrée',
      'Sortie',
      'Sortie',
      'Sortie',
    ]);

    // Verify Synthèse_GMAO counts both ALERTE and RUPTURE
    const alertFormula = (wsSynth.getCell('C6').value as any)?.formula;
    expect(alertFormula).toContain('COUNTIF(Stock_Actuel!J2:J5000, "ALERTE")');
    expect(alertFormula).toContain('COUNTIF(Stock_Actuel!J2:J5000, "RUPTURE")');

    // Assert exact 4-way parity for every single SKU
    rawStock.forEach((article, idx) => {
      const domainItem = domainAll[idx];
      const reactiveItem = reactiveAll[idx];
      const formulaItem = ExcelFormulaEngine.calculateStockActuel(
        {
          ref: article.ref,
          stockInitial: Number(article.stockInitial),
          seuil: Number(article.seuil),
          isAchatUnique: Boolean(article.isAchatUnique),
        },
        mouvements
      );

      const xlRow = wsStock.getRow(idx + 2);
      const xlEntrees = (xlRow.getCell('entrees').value as any)?.result;
      const xlSorties = (xlRow.getCell('sorties').value as any)?.result;
      const xlActuel = (xlRow.getCell('stockActuel').value as any)?.result;
      const xlAlerte = (xlRow.getCell('alerte').value as any)?.result;

      expect(reactiveItem.entrees).toBe(domainItem.entrees);
      expect(reactiveItem.sorties).toBe(domainItem.sorties);
      expect(reactiveItem.stockActuel).toBe(domainItem.stockActuel);
      expect(reactiveItem.alerte).toBe(domainItem.alerte);

      expect(formulaItem.entrees).toBe(domainItem.entrees);
      expect(formulaItem.sorties).toBe(domainItem.sorties);
      expect(formulaItem.stockActuel).toBe(domainItem.stockActuel);
      expect(formulaItem.alerte).toBe(domainItem.alerte);

      expect(xlEntrees).toBe(domainItem.entrees);
      expect(xlSorties).toBe(domainItem.sorties);
      expect(xlActuel).toBe(domainItem.stockActuel);
      expect(xlAlerte).toBe(domainItem.alerte);
    });

    // Spot-check expected values
    expect(domainAll.map((d) => [d.ref, d.stockActuel, d.alerte])).toEqual([
      ['ROUL-6205', 13, 'OK'],
      ['COUR-B42', 3, 'ALERTE'],
      ['JOINT-80', 0, 'RUPTURE'],
      ['CAPTEUR-SPEC', 0, 'OK'],
    ]);
  });

  it('C-03: MRP ROP application updates seuil + seuil_min and immediately reflects in stockItems() alerts while counting Bon de Sortie velocity', () => {
    const rawStock: IStockItem[] = [
      {
        id: 'ST-MRP-1',
        ref: 'FILTRE-10',
        designation: 'Filtre 10µm',
        stockInitial: 20,
        seuil: 2,
        seuil_min: 2,
        stock_min: 2,
        prix_unitaire: 150,
      } as unknown as IStockItem,
    ];
    const mouvements: IMouvement[] = [
      { id: 'M-1', code_bon: 'BS-101', ref: 'FILTRE-10', type: 'Bon de Sortie', quantite: 6, date: '2026-06-05' },
      { id: 'M-2', code_bon: 'BS-102', ref: 'FILTRE-10', type: 'OUT', quantite: 4, date: '2026-06-10' },
      { id: 'M-ADJ', code_bon: 'INV-103', ref: 'FILTRE-10', type: 'Ajustement Inventaire', quantite: 50, date: '2026-06-11' },
    ];

    // Verify MRP forecast includes 'Bon de Sortie' + 'OUT' (6 + 4 = 10) and excludes 'Ajustement Inventaire'
    const forecast = computeStockMrpForecast({
      stockItems: rawStock,
      mouvements,
      lookbackDays: 30,
      defaultLeadTimeDays: 14,
      referenceDateYmd: '2026-06-15',
    });
    expect(forecast.items[0].totalConsumedQty).toBe(10);

    // Put in store: stockActuel = 20 - 10 = 10; with seuil = 2 => OK
    useGmaoStore.getState().setRawStock(rawStock);
    useGmaoStore.getState().setMouvements(mouvements);

    const beforeStock = useGmaoStore.getState().stockItems();
    expect(beforeStock[0].stockActuel).toBe(10);
    expect(beforeStock[0].alerte).toBe('OK');

    // Apply MRP ROP of 12 -> must update seuil, seuil_min, stock_min AND flip live alerte to ALERTE
    const res = useGmaoStore.getState().handleApplyMrpReorderPoints({
      updates: [{ ref: 'FILTRE-10', nextSeuilMin: 12 }],
      actorRole: 'ADMIN',
    });
    expect(res.success).toBe(true);
    expect(res.updatedCount).toBe(1);

    const updatedRaw = useGmaoStore.getState().rawStock[0] as any;
    expect(updatedRaw.seuil).toBe(12);
    expect(updatedRaw.seuil_min).toBe(12);
    expect(updatedRaw.stock_min).toBe(12);
    expect(updatedRaw.stockInitial).toBe(20);

    const afterStock = useGmaoStore.getState().stockItems();
    expect(afterStock[0].stockActuel).toBe(10);
    expect(afterStock[0].seuil).toBe(12);
    expect(afterStock[0].alerte).toBe('ALERTE');
  });

  it('C-04: CUMP and FEFO lot picking handle canonical movement aliases and quarantine expired lots', () => {
    const item = {
      id: 'L-1',
      ref: 'GRAISSE-HT',
      designation: 'Graisse Haute Temp',
      stockInitial: 10,
      prixUnitaire: 100,
      emplacement: 'MAG-A1',
    } as IStockItem;

    const mouvements: IMouvement[] = [
      {
        id: 'M-E1',
        code_bon: 'BR-201',
        ref: 'GRAISSE-HT',
        type: 'Réception',
        quantite: 10,
        prix_unitaire: 200,
        lot_number: 'LOT-EXPIRED',
        date: '2026-01-10',
        date_peremption: '2026-05-01',
        emplacement_reception: 'MAG-B2',
      },
      {
        id: 'M-E2',
        code_bon: 'BE-202',
        ref: 'GRAISSE-HT',
        type: 'Retour Atelier',
        quantite: 5,
        prix_unitaire: 150,
        lot_number: 'LOT-FRESH',
        date: '2026-05-20',
        date_peremption: '2026-12-31',
        emplacement_reception: 'MAG-B3',
      },
      {
        id: 'M-S1',
        code_bon: 'BS-203',
        ref: 'GRAISSE-HT',
        type: 'Bon de Sortie',
        quantite: 10,
        date: '2026-05-25',
      },
    ];

    // CUMP:
    // Init: 10 @ 100
    // +10 @ 200 => 20 @ 150
    // +5 @ 150 => 25 @ 150
    // -10 => 15 @ 150
    const cump = computeDynamicCump(item, mouvements);
    expect(cump.cump).toBe(150);
    expect(cump.historySteps).toHaveLength(2);

    // FIFO deductions consumed the initial 10u lot; remaining are LOT-EXPIRED (10u, expired on 2026-06-15) and LOT-FRESH (5u)
    const lotState = buildItemLotsAndBins(item, mouvements, '2026-06-15');
    expect(lotState.expiredQty).toBe(10);

    // FEFO picking for 6u must quarantine LOT-EXPIRED and allocate 5u from LOT-FRESH with 1u shortage
    const pick = allocateStockSortieFifoFefo(lotState.lots, 6, 'FEFO', '2026-06-15');
    expect(pick.excludedExpiredQty).toBe(10);
    expect(pick.allocatedQty).toBe(5);
    expect(pick.shortageQty).toBe(1);
    expect(pick.picks[0].lotNumber).toBe('LOT-FRESH');
  });

  it('C-05: PO reception guards against zero-qty receipts and sequentially allocates duplicate-ref lines without double-receipt', async () => {
    useGmaoStore.getState().setRawStock([
      {
        id: 'S-PO',
        ref: 'VALVE-DN50',
        designation: 'Vanne DN50',
        stockInitial: 10,
        seuil: 4,
        prixUnitaire: 100,
      } as IStockItem,
    ]);

    const po = await useGmaoStore.getState().handleCreateReplenishmentOrder({
      fournisseur: 'HydraPro',
      items: [
        {
          ref: 'VALVE-DN50',
          designation: 'Vanne DN50 (Ligne 1)',
          stock_actuel_moment: 10,
          seuil_alerte: 4,
          quantite_demandee: 5,
          quantite_recue: 0,
          prix_unitaire_estime: 120,
        },
        {
          ref: 'VALVE-DN50',
          designation: 'Vanne DN50 (Ligne 2)',
          stock_actuel_moment: 10,
          seuil_alerte: 4,
          quantite_demandee: 5,
          quantite_recue: 0,
          prix_unitaire_estime: 120,
        },
      ],
    });
    await useGmaoStore.getState().handleUpdateReplenishmentOrderStatus(po.id, 'COMMANDE');

    // 1. Zero-qty & unknown-ref reception must be a complete no-op
    const auditBefore = useGmaoStore.getState().auditEvents.length;
    await useGmaoStore.getState().handleReceiveReplenishmentOrder(
      po.id,
      [
        { ref: 'VALVE-DN50', quantite_recue: 0 },
        { ref: 'UNKNOWN-REF', quantite_recue: 10 },
      ],
      'BR-EMPTY'
    );
    expect(useGmaoStore.getState().replenishmentOrders[0].statut).toBe('COMMANDE');
    expect(useGmaoStore.getState().mouvements).toHaveLength(0);
    expect(useGmaoStore.getState().auditEvents.length).toBe(auditBefore);

    // 2. Partial receipt of 7 units across duplicate-ref lines (5 + 5) must allocate 5 to line 1 and 2 to line 2 (total 7, NOT 10!)
    await useGmaoStore.getState().handleReceiveReplenishmentOrder(
      po.id,
      [{ ref: 'VALVE-DN50', quantite_recue: 7, prix_unitaire_reel: 170 }],
      'BR-PART-1'
    );
    const poPartial = useGmaoStore.getState().replenishmentOrders[0];
    expect(poPartial.statut).toBe('RECEPTION_PARTIELLE');
    expect(poPartial.items[0].quantite_recue).toBe(5);
    expect(poPartial.items[1].quantite_recue).toBe(2);
    expect(useGmaoStore.getState().stockItems()[0].stockActuel).toBe(17);

    // 3. Final receipt of remaining 3 units completes PO -> RECU_CONFORME and stockActuel = 20
    await useGmaoStore.getState().handleReceiveReplenishmentOrder(
      po.id,
      [{ ref: 'VALVE-DN50', quantite_recue: 3, prix_unitaire_reel: 170 }],
      'BR-FINAL-2'
    );
    const poFinal = useGmaoStore.getState().replenishmentOrders[0];
    expect(poFinal.statut).toBe('RECU_CONFORME');
    expect(poFinal.items[0].quantite_recue).toBe(5);
    expect(poFinal.items[1].quantite_recue).toBe(5);
    expect(useGmaoStore.getState().stockItems()[0].stockActuel).toBe(20);
    expect(useGmaoStore.getState().rawStock[0].stockInitial).toBe(10); // Stock Math Invariant untouched
  });

  it('C-06: TaskEntity preserves lot/audit metadata and Maker-Checker approval with handleAddMouvement deducts stock once without clobbering links', async () => {
    // 1. TaskEntity must retain all extended domain fields
    const entity = new TaskEntity({
      id: 'MVT-META-1',
      code_bon: 'BR-LOT-01',
      ref: 'PDR-META',
      quantite: 5,
      type: 'Entrée',
      prix_unitaire: 245.5,
      lot_number: 'LOT-2026-A',
      date_peremption: '2027-06-30',
      designation: 'Capteur Inductif',
      source_record_type: 'SORTIE_DEMAND',
      source_record_id: 'SD-99',
      validation_status: 'APPROVED',
    });
    expect(entity.prix_unitaire).toBe(245.5);
    expect(entity.lot_number).toBe('LOT-2026-A');
    expect(entity.date_peremption).toBe('2027-06-30');
    expect(entity.designation).toBe('Capteur Inductif');
    expect(entity.source_record_type).toBe('SORTIE_DEMAND');
    expect(entity.source_record_id).toBe('SD-99');
    expect(entity.validation_status).toBe('APPROVED');

    // 2. Full Maker-Checker flow with live handleAddMouvement wired as onAddMouvement
    useGmaoStore.getState().setRawStock([
      {
        id: 'S-MC',
        ref: 'PDR-MC',
        designation: 'Relais 24V',
        stockInitial: 10,
        seuil: 2,
      } as IStockItem,
    ]);

    // Technician submits sortie demand
    seedSession('TECHNICIEN', 'TECH-01', 'Karim Tech');
    const demand = useGmaoStore.getState().handleSubmitSortieDemand({
      technicien: 'Karim Tech',
      submitted_by_id: 'TECH-01',
      submitted_by_name: 'Karim Tech',
      actorRole: 'TECHNICIEN',
      machine_code: 'M-01',
      items: [{ ref: 'PDR-MC', designation: 'Relais 24V', quantite: 3 }],
    } as any);
    expect(demand).not.toBeNull();
    expect(demand!.validation_status).toBe('PENDING_VALIDATION');

    // While pending: stockActuel stays 10, reservedQty is 3
    expect(useGmaoStore.getState().stockItems()[0].stockActuel).toBe(10);
    const reserved = computeReservedStockMap({
      sortieDemands: useGmaoStore.getState().sortieDemands as any,
    });
    expect(reserved.get('PDR-MC')?.reservedQty).toBe(3);

    // SoD: same actor cannot self-approve
    seedSession('RESPONSABLE_MAINTENANCE', 'TECH-01', 'Karim Tech');
    const selfAttempt = useGmaoStore.getState().handleReviewSortieDemandValidation(demand!.id, {
      decision: 'APPROVED',
      validated_by_id: 'TECH-01',
      validated_by_name: 'Karim Tech',
      actorRole: 'RESPONSABLE_MAINTENANCE',
    });
    expect(selfAttempt).toBeNull();
    expect(useGmaoStore.getState().stockItems()[0].stockActuel).toBe(10);

    // Distinct supervisor approves WITH live handleAddMouvement callback
    seedSession('ADMIN', 'SUP-02', 'Nadia Superviseur');
    const handlers = createComplexHandlers();
    let pendingAdd: Promise<any> | null = null;
    const approved = useGmaoStore.getState().handleReviewSortieDemandValidation(
      demand!.id,
      {
        decision: 'APPROVED',
        validated_by_id: 'SUP-02',
        validated_by_name: 'Nadia Superviseur',
        actorRole: 'ADMIN',
      },
      (mv) => {
        pendingAdd = handlers.handleAddMouvement(mv);
      }
    );
    expect(approved).not.toBeNull();
    if (pendingAdd) {
      await pendingAdd;
    }

    // Exactly 1 movement, stock deducted once (10 - 3 = 7), metadata intact, zero duplicate MOVEMENT_CREATED audit
    const mvts = useGmaoStore.getState().mouvements;
    expect(mvts).toHaveLength(1);
    expect(Number(mvts[0].quantite)).toBe(3);
    expect((mvts[0] as any).source_demand_id).toBe(demand!.id);
    expect(mvts[0].action_id).toBe('SORTIE_DEMAND');
    expect(mvts[0].designation).toBe('Relais 24V');
    expect(useGmaoStore.getState().stockItems()[0].stockActuel).toBe(7);

    const createdAudits = useGmaoStore
      .getState()
      .auditEvents.filter((e) => e.actionType === 'MOVEMENT_CREATED');
    expect(createdAudits).toHaveLength(0);
  });

  it('Server Stock Invariant Guard: rejects over-withdrawal and allows valid withdrawal', () => {
    const rawStock = [{ ref: 'PDR-GUARD', stockInitial: 5 }];
    const existing = [{ id: 'M1', ref: 'PDR-GUARD', type: 'Entrée', quantite: 2 }]; // Live = 7

    const validCheck = validateProjectedStockInvariant({
      previousRawStock: rawStock,
      previousMouvements: existing,
      nextRawStock: rawStock,
      nextMouvements: [
        ...existing,
        { id: 'M2', ref: 'PDR-GUARD', type: 'Sortie Interne', quantite: 7 },
      ],
    });
    expect(validCheck.valid).toBe(true);

    const overWithdrawal = validateProjectedStockInvariant({
      previousRawStock: rawStock,
      previousMouvements: existing,
      nextRawStock: rawStock,
      nextMouvements: [
        ...existing,
        { id: 'M3', ref: 'PDR-GUARD', type: 'Sortie Interne', quantite: 9 },
      ],
    });
    expect(overWithdrawal.valid).toBe(false);
    expect(overWithdrawal.violations[0]).toMatchObject({
      ref: 'PDR-GUARD',
      availableBefore: 7,
      projectedBalance: -2,
      deficit: 2,
    });
  });
});
