import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFieldLedgerReturnPayload,
  isSoloNexusBridgePayload,
  mapNexusBridgeToLedgerData,
  type SoloNexusBridgePayload,
} from './soloNexusBridge';
import type {
  EngineeringRecord,
  Machine,
  PlantZone,
  StockMovementEntry,
  TechnicianProfile,
} from './types';

const baseProfile: TechnicianProfile = {
  id: 'technician_profile',
  fullName: 'Youssef Gamra',
  employeeId: 'EXP-01',
  role: 'Ingénieur Maintenance Solo',
  department: 'Maintenance',
  companyName: 'GMAO/EAM Nexus',
  assignedZoneCode: 'ATELIER-A',
  shiftLabel: 'Poste Matin (06h-14h)',
  deviceId: 'dev_solo_01',
  deviceAlias: 'Tablette Solo',
  phone: '',
  certifications: ['Habilitation BR/BC'],
  updatedAt: '2026-12-07T08:00:00.000Z',
};

test('isSoloNexusBridgePayload validates forward GMAO_NEXUS_SOLO_BRIDGE_V1 envelopes strictly', () => {
  assert.equal(isSoloNexusBridgePayload(null), false);
  assert.equal(
    isSoloNexusBridgePayload({ schema: 'GMAO_FIELD_LEDGER_RETURN_V1', exportedAt: '2026-12-07T08:00:00.000Z' }),
    false
  );
  assert.equal(
    isSoloNexusBridgePayload({ schema: 'GMAO_NEXUS_SOLO_BRIDGE_V1', exportedAt: '' }),
    false
  );
  assert.equal(
    isSoloNexusBridgePayload({
      schema: 'GMAO_NEXUS_SOLO_BRIDGE_V1',
      exportedAt: '2026-12-07T08:00:00.000Z',
      source: 'NEXUS_DESKTOP',
    }),
    true
  );
});

test('mapNexusBridgeToLedgerData imports forward Nexus snapshot cleanly', () => {
  const forward: SoloNexusBridgePayload = {
    schema: 'GMAO_NEXUS_SOLO_BRIDGE_V1',
    exportedAt: '2026-12-07T08:00:00.000Z',
    source: 'NEXUS_DESKTOP',
    operator: {
      fullName: 'Youssef Gamra',
      employeeId: 'EXP-01',
      role: 'Solo Expert',
    },
    zones: [{ id: 'Z1', code: 'ATELIER-A', name: 'Atelier A' }],
    machines: [
      {
        id: 'M1',
        code: 'PRESS-01',
        name: 'Presse 250T',
        family: 'Presses',
        zoneName: 'Atelier A',
        operatingHours: 1420,
        dailyOperatingHours: 16,
      },
    ],
    spareParts: [
      {
        sku: 'ROUL-6205',
        name: 'Roulement SKF 6205',
        category: 'MECANIQUE',
        stockQty: 6,
        reorderPoint: 2,
        criticality: 'A',
      },
    ],
    records: [
      {
        id: 'BT-001',
        refNumber: 'BT-001',
        machineId: 'M1',
        machineCode: 'PRESS-01',
        type: 'corrective',
        date: '2026-12-07',
        title: 'Fuite vérin',
        status: 'EN_COURS',
      },
    ],
  };

  const mapped = mapNexusBridgeToLedgerData(forward, {
    machines: [],
    records: [],
    spareParts: [],
    zones: [],
    profile: baseProfile,
  });

  assert.equal(mapped.summary.zonesCount, 1);
  assert.equal(mapped.summary.machinesCount, 1);
  assert.equal(mapped.summary.sparePartsCount, 1);
  assert.equal(mapped.summary.recordsCount, 1);
  assert.equal(mapped.machines[0].operatingHours, 1420);
  assert.equal(mapped.records[0].status, 'Sous surveillance');
});

test('buildFieldLedgerReturnPayload exports corrective/preventive records with ISO 14224 codes and valid stock movements (delta & deltaQty)', () => {
  const zones: PlantZone[] = [
    {
      id: 'Z1',
      code: 'ATELIER-A',
      name: 'Atelier A',
      building: 'Bâtiment 1',
      floorOrBay: 'Allée 1',
      riskLevel: 'STANDARD',
      responsible: 'Youssef Gamra',
      description: '',
      createdAt: '2026-12-07T08:00:00.000Z',
      updatedAt: '2026-12-07T08:00:00.000Z',
    },
  ];
  const machines: Machine[] = [
    {
      id: 'M1',
      code: 'PRESS-01',
      name: 'Presse 250T',
      family: 'Presses',
      zone: 'Atelier A',
      operatingHours: 1510,
      dailyOperatingHours: 16,
      createdAt: '2026-12-07T08:00:00.000Z',
      updatedAt: '2026-12-07T08:00:00.000Z',
    },
  ];
  const records: EngineeringRecord[] = [
    {
      id: 'rec_1',
      refNumber: 'FL-001',
      machineId: 'M1',
      type: 'corrective',
      date: '2026-12-07',
      title: 'Fuite distributeur',
      status: 'Opérationnel',
      technician: 'Youssef Gamra',
      summary: 'Remplacement joint',
      rca: [
        {
          id: 'rca_1',
          comp: 'Distributeur hydraulique',
          constat: 'Fuite externe joint torique',
          impact: 'Perte pression circuit',
          subSystem: 'SYS-MECH',
          failureModeCode: 'ELP',
          failureCauseCode: 'WEA',
          maintenanceActionCode: 'REP',
        },
      ],
      actions: 'Joint VITON remplacé',
      recommendations: 'Vérifier pression',
      customFields: [],
      revision: 1,
      isApproved: true,
      createdAt: '2026-12-07T08:00:00.000Z',
      updatedAt: '2026-12-07T09:00:00.000Z',
    },
    {
      id: 'rec_note',
      refNumber: 'NOTE-01',
      machineId: 'M1',
      type: 'note',
      date: '2026-12-07',
      title: 'Note interne',
      status: 'Référence Technique',
      technician: 'Youssef Gamra',
      summary: 'Memo',
      rca: [],
      actions: '',
      recommendations: '',
      customFields: [],
      revision: 1,
      isApproved: false,
      createdAt: '2026-12-07T08:00:00.000Z',
      updatedAt: '2026-12-07T08:00:00.000Z',
    },
  ];
  const stockMovements: StockMovementEntry[] = [
    {
      id: 'mov_1',
      sku: 'ROUL-6205',
      kind: 'SORTIE_OT',
      deltaQty: -2,
      previousQty: 6,
      nextQty: 4,
      actor: 'Youssef Gamra',
      reason: 'Intervention FL-001',
      machineCode: 'PRESS-01',
      recordRef: 'FL-001',
      timestamp: '2026-12-07T09:05:00.000Z',
    },
    {
      id: 'mov_zero',
      sku: 'ROUL-6205',
      kind: 'AJUSTEMENT',
      delta: 0,
      previousQty: 4,
      nextQty: 4,
      actor: 'Youssef Gamra',
      reason: 'No-op',
      timestamp: '2026-12-07T09:06:00.000Z',
    },
  ];

  const ret = buildFieldLedgerReturnPayload({
    zones,
    machines,
    records,
    stockMovements,
    profile: baseProfile,
    exportedAt: '2026-12-07T09:10:00.000Z',
    envelopeId: 'fl_ret_unit_1',
  });

  assert.equal(ret.schema, 'GMAO_FIELD_LEDGER_RETURN_V1');
  assert.equal(ret.source, 'FIELD_LEDGER');
  assert.equal(ret.envelopeId, 'fl_ret_unit_1');
  assert.equal(ret.records.length, 1);
  assert.equal(ret.records[0].machineCode, 'PRESS-01');
  assert.equal(ret.records[0].subsystemCode, 'SYS-MECH');
  assert.equal(ret.records[0].failureModeCode, 'ELP');
  assert.equal(ret.records[0].failureCauseCode, 'WEA');
  assert.equal(ret.records[0].maintenanceActionCode, 'REP');
  // SORTIE_OT normalized to SORTIE and deltaQty=-2 preserved; zero-delta filtered out
  assert.equal(ret.stockMovements.length, 1);
  assert.equal(ret.stockMovements[0].kind, 'SORTIE');
  assert.equal(ret.stockMovements[0].delta, -2);
});
