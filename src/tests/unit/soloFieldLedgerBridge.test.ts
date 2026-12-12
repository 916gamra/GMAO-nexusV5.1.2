import { describe, it, expect, beforeEach } from 'vitest';
import {
  SOLO_BRIDGE_STORAGE_KEY,
  SOLO_BRIDGE_RETURN_STORAGE_KEY,
  buildSoloBridgePayloadFromNexus,
  publishSoloBridgeSnapshotFromNexus,
  isFieldLedgerReturnPayload,
  readFieldLedgerReturnPayloadFromStorage,
  hasIngestedFieldLedgerEnvelope,
  markFieldLedgerEnvelopeIngested,
  reconcileFieldLedgerReturnIntoNexus,
  type FieldLedgerReturnPayloadV1,
} from '../../core/workspace/soloFieldLedgerBridge';
import type { IMachine, IMouvement, IStockItem, IZone } from '../../types/domain';
import type { CorrectiveInterventionItem } from '../../types/store';
import type { PreventiveExecutionRecord } from '../../types/preventive';

describe('Solo Expert <-> Field Ledger Bridge (GMAO_NEXUS_SOLO_BRIDGE_V1)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('builds a valid GMAO_NEXUS_SOLO_BRIDGE_V1 payload excluding archived machines and preserving stock, ISO 14224 & interventions', () => {
    const payload = buildSoloBridgePayloadFromNexus({
      exportedAt: '2026-12-06T12:00:00.000Z',
      source: 'NEXUS_DESKTOP',
      currentUser: {
        id: 'admin-1',
        name: 'Youssef Gamra',
        role: 'ADMIN',
        titleFr: 'Ingénieur Maintenance Solo',
        personnelId: 'EXP-01',
      },
      zones: [
        { id: 'Z1', code: 'ATELIER-A', libelle: 'Atelier Production A', description: 'Zone presses' },
      ],
      machines: [
        {
          id_machine_registered: 'PRESS-01',
          designation: 'Presse Hydraulique 250T',
          famille: 'Presses',
          id_zone_default: 'ATELIER-A',
          compteur_actuel: 1420,
          regime_travail: '2x8',
          status: 'En service',
        },
        {
          id_machine_registered: 'OLD-99',
          designation: 'Ancienne Machine Archivée',
          status: 'ARCHIVEE',
          archived: true,
        },
      ],
      stockItems: [
        {
          ref: 'ROUL-6205',
          designation: 'Roulement SKF 6205-2RS',
          stockInitial: 4,
          stockActuel: 6,
          seuil: 2,
          criticite: 'A',
          domaine_technique: 'MECANIQUE',
          emplacement: 'A1-B2',
        },
      ],
      correctiveInterventions: [
        {
          id: 'BT-2026-001',
          num_bt: 'BT-2026-001',
          code_machine: 'PRESS-01',
          date: '2026-12-05',
          anomalie: 'Fuite distributeur hydraulique',
          action_realisee: 'Remplacement joint torique VITON',
          statut: 'EN_COURS',
          intervenant: 'Youssef Gamra',
          subsystem_code: 'SYS-UTIL',
          failure_mode_code: 'ELP',
          failure_cause_code: 'WEA',
          maintenance_action_code: 'REP',
        },
      ],
      preventiveTasks: [
        {
          id: 'PM-101',
          code: 'PM-101',
          id_machine_registered: 'PRESS-01',
          titre: 'Contrôle pression & filtration',
          prochaine_echeance: '2026-12-10',
          statut: 'Planifié',
        },
      ],
    });

    expect(payload.schema).toBe('GMAO_NEXUS_SOLO_BRIDGE_V1');
    expect(payload.operator?.fullName).toBe('Youssef Gamra');
    expect(payload.zones).toHaveLength(1);
    expect(payload.machines).toHaveLength(1);
    expect(payload.machines?.[0]).toMatchObject({
      code: 'PRESS-01',
      name: 'Presse Hydraulique 250T',
      zoneName: 'Atelier Production A',
      operatingHours: 1420,
      dailyOperatingHours: 16,
    });
    expect(payload.spareParts).toHaveLength(1);
    expect(payload.spareParts?.[0]).toMatchObject({
      sku: 'ROUL-6205',
      stockQty: 6,
      reorderPoint: 2,
      criticality: 'A',
    });
    expect(payload.records).toHaveLength(2);
    expect(payload.records?.[0]).toMatchObject({
      subsystemCode: 'SYS-UTIL',
      failureModeCode: 'ELP',
      failureCauseCode: 'WEA',
      maintenanceActionCode: 'REP',
    });
  });

  it('publishes bridge snapshot to localStorage under canonical key', () => {
    const published = publishSoloBridgeSnapshotFromNexus({
      source: 'NEXUS_MOBILE',
      machines: [
        {
          id_machine_registered: 'COMP-02',
          designation: 'Compresseur Atlas',
        },
      ],
    });

    const raw = localStorage.getItem(SOLO_BRIDGE_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.schema).toBe('GMAO_NEXUS_SOLO_BRIDGE_V1');
    expect(parsed.machines[0].code).toBe('COMP-02');
    expect(published.source).toBe('NEXUS_MOBILE');
  });
});

describe('Bidirectional Return Bridge (GMAO_FIELD_LEDGER_RETURN_V1 -> Nexus SSOT)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const baseZones: IZone[] = [
    { id: 'Z1', code: 'ATELIER-A', libelle: 'Atelier Production A' },
  ];

  const baseMachines: IMachine[] = [
    {
      id: 'M1',
      id_machine_registered: 'PRESS-01',
      designation: 'Presse Hydraulique 250T',
      compteur_actuel: 1420,
      status: 'En service',
    },
    {
      id: 'M2',
      id_machine_registered: 'OLD-99',
      designation: 'Presse Archivée',
      compteur_actuel: 500,
      status: 'ARCHIVEE',
      archived: true,
    },
  ];

  const baseStock: IStockItem[] = [
    {
      ref: 'ROUL-6205',
      designation: 'Roulement SKF 6205-2RS',
      stockInitial: 10,
      prixUnitaire: 120,
    },
  ];

  const baseCorrective: CorrectiveInterventionItem[] = [
    {
      id: 'BT-2026-001',
      num_bt: 'BT-2026-001',
      code_machine: 'PRESS-01',
      date: '2026-12-05',
      anomalie: 'Fuite distributeur',
      action_realisee: 'Diagnostic initial',
      statut: 'EN_COURS',
      action_fermee: 'NON',
    },
  ];

  const baseMovements: IMouvement[] = [];
  const basePreventiveExecs: PreventiveExecutionRecord[] = [];

  const sampleReturnPayload: FieldLedgerReturnPayloadV1 = {
    schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
    envelopeId: 'fl_ret_test_001',
    exportedAt: '2026-12-07T10:30:00.000Z',
    source: 'FIELD_LEDGER',
    operator: {
      fullName: 'Youssef Gamra',
      employeeId: 'EXP-01',
      role: 'Solo Expert',
    },
    zones: [
      { id: 'Z1', code: 'ATELIER-A', name: 'Atelier Production A' },
      { id: 'Z2', code: 'UTIL-01', name: 'Utilités Air Comprimé', description: 'Compresseurs' },
    ],
    machines: [
      { id: 'M1', code: 'PRESS-01', name: 'Presse Hydraulique 250T', operatingHours: 1485 },
      { id: 'M2', code: 'OLD-99', name: 'Presse Archivée', operatingHours: 9999 },
    ],
    records: [
      // Updates existing BT-2026-001 to CLOTURE + ISO 14224
      {
        id: 'BT-2026-001',
        refNumber: 'BT-2026-001',
        machineId: 'M1',
        machineCode: 'PRESS-01',
        type: 'corrective',
        date: '2026-12-07',
        title: 'Fuite distributeur',
        status: 'Opérationnel',
        actions: 'Remplacement complet joint VITON et purge circuit',
        subsystemCode: 'HYD',
        failureModeCode: 'ELP',
        failureCauseCode: 'WEA',
        maintenanceActionCode: 'REP',
        downtime: '1.5h',
      },
      // New corrective BT created in Field Ledger
      {
        id: 'rec_field_901',
        refNumber: 'FL-2026-901',
        machineId: 'M1',
        machineCode: 'PRESS-01',
        type: 'corrective',
        date: '2026-12-07',
        title: 'Vibration palier moteur',
        status: 'En attente pièce',
        actions: 'Commande roulement 6205-2RS',
        subsystemCode: 'MEC',
        failureModeCode: 'VIB',
      },
      // Corrective record targeting archived machine -> must be ignored
      {
        id: 'rec_archived_01',
        machineId: 'M2',
        machineCode: 'OLD-99',
        type: 'corrective',
        date: '2026-12-07',
        title: 'Tentative sur machine archivée',
        status: 'Opérationnel',
      },
      // Echoed Nexus PM task template (`PM-*`) -> must NOT create a phantom PM execution
      {
        id: 'PM-PM-101',
        refNumber: 'PM-101',
        machineId: 'M1',
        machineCode: 'PRESS-01',
        type: 'preventive',
        date: '2026-12-10',
        title: 'Contrôle pression & filtration',
        status: 'Opérationnel',
      },
      // Genuine Field Ledger 1-tap PM execution -> must create immutable PreventiveExecutionRecord
      {
        id: 'rec_pm_done_77',
        refNumber: 'PM-TERRAIN-77',
        machineId: 'M1',
        machineCode: 'PRESS-01',
        type: 'preventive',
        date: '2026-12-07',
        title: 'Graissage glissières hebdomadaire',
        status: 'Opérationnel',
        actions: 'Graissage NLGI-2 effectué',
      },
    ],
    stockMovements: [
      {
        id: 'mov_fl_01',
        sku: 'ROUL-6205',
        kind: 'SORTIE',
        delta: -2,
        actor: 'Youssef Gamra',
        reason: 'Remplacement palier moteur PRESS-01',
        recordRef: 'FL-2026-901',
        machineCode: 'PRESS-01',
        timestamp: '2026-12-07T09:45:00.000Z',
      },
      {
        id: 'mov_fl_02',
        sku: 'ROUL-6205',
        kind: 'ENTREE',
        delta: 1,
        actor: 'Youssef Gamra',
        reason: 'Retour pièce inutilisée',
        timestamp: '2026-12-07T10:15:00.000Z',
      },
      // Unknown SKU -> must be safely skipped
      {
        id: 'mov_unknown_sku',
        sku: 'GHOST-999',
        kind: 'SORTIE',
        delta: -5,
        actor: 'Youssef Gamra',
        reason: 'SKU inexistant dans Nexus',
        timestamp: '2026-12-07T10:20:00.000Z',
      },
    ],
  };

  it('reconciles zones, monotonic meters, corrective BTs (with ISO 14224), PM executions, and canonical stock movements without mutating rawStock', () => {
    const rawStockBefore = JSON.stringify(baseStock);
    const res = reconcileFieldLedgerReturnIntoNexus(sampleReturnPayload, {
      zones: baseZones,
      machines: baseMachines,
      rawStock: baseStock,
      mouvements: baseMovements,
      correctiveInterventions: baseCorrective,
      preventiveExecutions: basePreventiveExecs,
    });

    // Stock Math Invariant: rawStock is untouched
    expect(JSON.stringify(baseStock)).toBe(rawStockBefore);

    expect(res.summary).toEqual({
      zonesAdded: 1,
      metersUpdated: 1,
      correctiveAdded: 1,
      correctiveUpdated: 1,
      preventiveAdded: 1,
      movementsAdded: 2,
      totalApplied: 7,
    });

    // Zones
    expect(res.nextZones).toHaveLength(2);
    expect(res.nextZones[1]).toMatchObject({ code: 'UTIL-01', libelle: 'Utilités Air Comprimé' });

    // Monotonic meter on active machine only; archived machine untouched
    const activePress = res.nextMachines.find((m) => m.id_machine_registered === 'PRESS-01');
    const archivedPress = res.nextMachines.find((m) => m.id_machine_registered === 'OLD-99');
    expect(activePress?.compteur_actuel).toBe(1485);
    expect(archivedPress?.compteur_actuel).toBe(500);
    expect(archivedPress?.archived).toBe(true);

    // Corrective interventions: updated BT-2026-001 + added FL-BT-rec_field_901, archived ignored
    expect(res.nextCorrectiveInterventions).toHaveLength(2);
    const updatedBt = res.nextCorrectiveInterventions.find((bt) => bt.id === 'BT-2026-001');
    expect(updatedBt).toMatchObject({
      statut: 'CLOTURE',
      action_fermee: 'OUI',
      subsystem_code: 'SYS-UTIL',
      failure_mode_code: 'ELP',
      failure_cause_code: 'WEA',
      maintenance_action_code: 'REP',
    });
    const addedBt = res.nextCorrectiveInterventions.find((bt) => bt.id === 'FL-BT-rec_field_901');
    expect(addedBt).toMatchObject({
      num_bt: 'FL-2026-901',
      statut: 'EN_ATTENTE_PDR',
      action_fermee: 'NON',
      subsystem_code: 'SYS-MECH',
      failure_mode_code: 'VIB',
      external_ref: 'FL:rec_field_901',
    });

    // Preventive executions: echoed PM-PM-101 skipped, genuine Field Ledger execution recorded
    expect(res.nextPreventiveExecutions).toHaveLength(1);
    expect(res.nextPreventiveExecutions[0]).toMatchObject({
      id: 'FL-PM-rec_pm_done_77',
      machineCode: 'PRESS-01',
      periodMonth: '2026-12',
      status: 'DONE',
      validation_status: 'APPROVED',
    });

    // Stock movements: canonical Sortie + Entrée emitted, unknown SKU skipped
    expect(res.nextMouvements).toHaveLength(2);
    const sortie = res.nextMouvements.find((m) => m.id === 'FL-MOV-mov_fl_01');
    const entree = res.nextMouvements.find((m) => m.id === 'FL-MOV-mov_fl_02');
    expect(sortie).toMatchObject({
      code_bon: 'FL-mov_fl_01',
      ref: 'ROUL-6205',
      type: 'Sortie',
      quantite: 2,
      id_machine_registered: 'PRESS-01',
      cout_total: 240,
    });
    expect(entree).toMatchObject({
      code_bon: 'FL-mov_fl_02',
      ref: 'ROUL-6205',
      type: 'Entrée',
      quantite: 1,
      cout_total: 120,
    });
  });

  it('is strictly idempotent across repeated replays and rejects lower meter regressions', () => {
    const first = reconcileFieldLedgerReturnIntoNexus(sampleReturnPayload, {
      zones: baseZones,
      machines: baseMachines,
      rawStock: baseStock,
      mouvements: baseMovements,
      correctiveInterventions: baseCorrective,
      preventiveExecutions: basePreventiveExecs,
    });

    // Replay exact same payload against updated state -> zero changes
    const second = reconcileFieldLedgerReturnIntoNexus(sampleReturnPayload, {
      zones: first.nextZones,
      machines: first.nextMachines,
      rawStock: baseStock,
      mouvements: first.nextMouvements,
      correctiveInterventions: first.nextCorrectiveInterventions,
      preventiveExecutions: first.nextPreventiveExecutions,
    });
    expect(second.summary.totalApplied).toBe(0);
    expect(second.nextMouvements).toHaveLength(first.nextMouvements.length);
    expect(second.nextCorrectiveInterventions).toHaveLength(first.nextCorrectiveInterventions.length);
    expect(second.nextPreventiveExecutions).toHaveLength(first.nextPreventiveExecutions.length);

    // Lower meter reading (1200 < 1485) must NOT regress PRESS-01 meter, nor reopen closed BT
    const stalePayload: FieldLedgerReturnPayloadV1 = {
      ...sampleReturnPayload,
      envelopeId: 'fl_ret_stale_002',
      machines: [{ id: 'M1', code: 'PRESS-01', name: 'Presse Hydraulique 250T', operatingHours: 1200 }],
      records: [
        {
          id: 'BT-2026-001',
          refNumber: 'BT-2026-001',
          machineId: 'M1',
          machineCode: 'PRESS-01',
          type: 'corrective',
          date: '2026-12-07',
          title: 'Fuite distributeur',
          status: 'Sous surveillance',
        },
      ],
      stockMovements: [],
    };
    const third = reconcileFieldLedgerReturnIntoNexus(stalePayload, {
      zones: first.nextZones,
      machines: first.nextMachines,
      rawStock: baseStock,
      mouvements: first.nextMouvements,
      correctiveInterventions: first.nextCorrectiveInterventions,
      preventiveExecutions: first.nextPreventiveExecutions,
    });
    expect(third.summary.totalApplied).toBe(0);
    expect(third.nextMachines.find((m) => m.id_machine_registered === 'PRESS-01')?.compteur_actuel).toBe(1485);
    expect(third.nextCorrectiveInterventions.find((bt) => bt.id === 'BT-2026-001')?.statut).toBe('CLOTURE');
  });

  it('validates return envelopes, storage round-trip, and ingested envelope dedup tracking', () => {
    expect(isFieldLedgerReturnPayload(null)).toBe(false);
    expect(isFieldLedgerReturnPayload({ schema: 'GMAO_NEXUS_SOLO_BRIDGE_V1' })).toBe(false);
    expect(isFieldLedgerReturnPayload(sampleReturnPayload)).toBe(true);

    localStorage.setItem(SOLO_BRIDGE_RETURN_STORAGE_KEY, JSON.stringify(sampleReturnPayload));
    const read = readFieldLedgerReturnPayloadFromStorage();
    expect(read?.envelopeId).toBe('fl_ret_test_001');

    expect(hasIngestedFieldLedgerEnvelope('fl_ret_test_001')).toBe(false);
    markFieldLedgerEnvelopeIngested('fl_ret_test_001');
    expect(hasIngestedFieldLedgerEnvelope('fl_ret_test_001')).toBe(true);
  });
});

