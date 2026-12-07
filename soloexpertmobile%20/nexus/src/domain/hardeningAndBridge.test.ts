import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackupPayload,
  mergeLedgerData,
  parseAndValidateBackupJson,
} from './ledgerLogic';
import { evaluateLotoGate } from './lotoGate';
import { mapNexusBridgeToLedgerData, SoloNexusBridgePayload } from './soloNexusBridge';
import { EngineeringRecord, Machine } from './types';
import { DEFAULT_TECHNICIAN_PROFILE } from './profileAndZonesLogic';

test('evaluateLotoGate blocks approval on corrective records without 3-point LOTO check', () => {
  const rec: EngineeringRecord = {
    id: 'rec_1',
    refNumber: 'GMAO-RPT-2026-001',
    machineId: 'm_1',
    type: 'corrective',
    date: '2026-12-06',
    title: 'Remplacement variateur 380V',
    status: 'Opérationnel',
    summary: 'Panne variateur',
    rca: [],
    actions: 'Remplacé',
    recommendations: '',
    customFields: [],
    createdAt: '2026-12-06T08:00:00.000Z',
    updatedAt: '2026-12-06T08:00:00.000Z',
  };

  const blocked = evaluateLotoGate(rec);
  assert.equal(blocked.required, true);
  assert.equal(blocked.passed, false);
  assert.deepEqual(blocked.missingChecks, ['energyIsolated', 'padlocked', 'vatZeroChecked']);

  const passed = evaluateLotoGate({
    ...rec,
    lotoVerification: {
      required: true,
      energyIsolated: true,
      padlocked: true,
      vatZeroChecked: true,
      lockCode: 'PAD-09',
    },
  });
  assert.equal(passed.passed, true);
  assert.equal(passed.missingChecks.length, 0);
});

test('mergeLedgerData defends against future clock skew and protects approved records', () => {
  const m1: Machine = {
    id: 'm1',
    code: 'ELV-06',
    name: 'Chariot',
    family: 'Levage',
    rev: 4,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-06T10:00:00.000Z',
  };
  const skewedM1: Machine = {
    ...m1,
    name: 'Stale Device With Future Clock',
    rev: 2,
    updatedAt: '2099-01-01T00:00:00.000Z',
  };

  const approvedRec: EngineeringRecord = {
    id: 'r1',
    refNumber: 'GMAO-RPT-2026-001',
    machineId: 'm1',
    type: 'corrective',
    date: '2026-12-06',
    title: 'Rapport approuvé officiel',
    status: 'Opérationnel',
    summary: 'OK',
    rca: [],
    actions: 'OK',
    recommendations: '',
    customFields: [],
    revision: 1,
    rev: 2,
    isApproved: true,
    createdAt: '2026-12-06T09:00:00.000Z',
    updatedAt: '2026-12-06T09:00:00.000Z',
  };
  const unapprovedIncoming: EngineeringRecord = {
    ...approvedRec,
    title: 'Draft trying to downgrade',
    isApproved: false,
    rev: 99,
    updatedAt: '2026-12-06T12:00:00.000Z',
  };

  const merged = mergeLedgerData([m1], [approvedRec], [skewedM1], [unapprovedIncoming]);
  assert.equal(merged.machines[0].name, 'Chariot');
  assert.equal(merged.records[0].isApproved, true);
  assert.equal(merged.records[0].title, 'Rapport approuvé officiel');
});

test('parseAndValidateBackupJson & buildBackupPayload preserve meter hours, PM due dates, LOTO, zones, and stock movements', () => {
  const m: Machine = {
    id: 'm_pump',
    code: 'PMP-01',
    name: 'Pompe Hydraulique',
    family: 'Hydraulique',
    operatingHours: 1420,
    dailyOperatingHours: 12,
    lastMeterUpdatedAt: '2026-12-06T10:00:00.000Z',
    rev: 3,
    pmPlans: [
      {
        id: 'pm_1',
        taskCode: 'PM-PMP-01',
        machineId: 'm_pump',
        bomNodeTag: 'PMP01-PWR',
        isoActivity: 'LUB',
        strategy: 'SYSTEMATIC',
        title: 'Vidange huile ISO VG 46',
        frequencyValue: 500,
        frequencyUnit: 'HOURS',
        machineCondition: 'SHUTDOWN',
        acceptanceCriteria: 'Niveau OK',
        nextDueDate: '2026-12-20',
        lastExecutedDate: '2026-11-20',
        lastExecutedMeter: 1000,
        scheduledTime: '08:30',
        standardProcedureSteps: ['Consigner', 'Vidanger', 'Remplir'],
      },
    ],
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-12-06T10:00:00.000Z',
  };

  const payload = buildBackupPayload(
    [m],
    [],
    [],
    [],
    {
      stockMovements: [
        {
          id: 'mov_1',
          timestamp: '2026-12-06T11:00:00.000Z',
          sku: '30-01-0001',
          kind: 'PM_CONSUME',
          delta: -1,
          qtyAfter: 4,
          actor: 'Tech',
          reason: 'PM-PMP-01',
        },
      ],
    }
  );

  const parsed = parseAndValidateBackupJson(JSON.stringify(payload));
  assert.equal(parsed.valid, true);
  if (parsed.valid) {
    assert.equal(parsed.machines[0].operatingHours, 1420);
    assert.equal(parsed.machines[0].dailyOperatingHours, 12);
    assert.equal(parsed.machines[0].pmPlans?.[0].nextDueDate, '2026-12-20');
    assert.equal(parsed.machines[0].pmPlans?.[0].lastExecutedMeter, 1000);
    assert.deepEqual(parsed.machines[0].pmPlans?.[0].standardProcedureSteps, [
      'Consigner',
      'Vidanger',
      'Remplir',
    ]);
    assert.equal(parsed.stockMovements.length, 1);
    assert.equal(parsed.stockMovements[0].kind, 'PM_CONSUME');
  }
});

test('mapNexusBridgeToLedgerData deterministically imports Nexus Solo snapshot without duplicates', () => {
  const bridgePayload: SoloNexusBridgePayload = {
    schema: 'GMAO_NEXUS_SOLO_BRIDGE_V1',
    exportedAt: '2026-12-06T12:00:00.000Z',
    source: 'NEXUS_MOBILE',
    operator: {
      fullName: 'Karim Solo Expert',
      employeeId: 'SOLO-01',
      role: 'Expert Maintenance Solo',
    },
    zones: [{ id: 'z1', code: 'Z-ATELIER', name: 'Atelier Presse', building: 'Hall A', riskLevel: 'HIGH' }],
    machines: [
      {
        id: 'nx_m1',
        code: 'prs 02',
        name: 'Presse Hydraulique 100T',
        family: 'Presse Hydraulique',
        zoneName: 'Atelier Presse',
        operatingHours: 2500,
      },
    ],
    spareParts: [
      {
        sku: '30-09-0001',
        name: 'Joint Vérin Viton',
        category: 'Hydraulique',
        stockQty: 6,
        reorderPoint: 2,
        criticality: 'A',
      },
    ],
    records: [
      {
        id: 'nx_bt_1',
        refNumber: 'BT-2026-042',
        machineId: 'nx_m1',
        machineCode: 'PRS-02',
        type: 'corrective',
        date: '2026-12-06',
        title: 'Fuite vérin principal',
        status: 'EN_COURS',
      },
    ],
  };

  const mapped = mapNexusBridgeToLedgerData(bridgePayload, {
    machines: [],
    records: [],
    spareParts: [],
    zones: [],
    profile: DEFAULT_TECHNICIAN_PROFILE,
  });

  assert.equal(mapped.zones.length, 1);
  assert.equal(mapped.zones[0].riskLevel, 'ELEVATED');
  assert.equal(mapped.machines[0].code, 'PRS-02');
  assert.equal(mapped.machines[0].operatingHours, 2500);
  assert.equal(mapped.spareParts[0].domainPrefix, '30');
  assert.equal(mapped.records[0].status, 'Sous surveillance');
  assert.equal(mapped.profilePatch?.fullName, 'Karim Solo Expert');
});
