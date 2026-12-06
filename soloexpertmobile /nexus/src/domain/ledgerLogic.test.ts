import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackupPayload,
  buildEngineeringRecord,
  buildMachineRecord,
  computeDashboardStats,
  computeMachineDossierSummary,
  createAuditLogEntry,
  createRevisionDraftFromApprovedRecord,
  createUniqueId,
  extractMonthKey,
  filterAndSortRecords,
  formatDateFR,
  formatDateTimeFR,
  formatMinutesToDuration,
  formatMonthYearFR,
  generateReportReference,
  getAvailableMonthsFromRecords,
  groupRecordsByMonth,
  isValidIsoDate,
  mergeLedgerData,
  normalizeMachineCode,
  parseAndValidateBackupJson,
  parseDurationToMinutes,
  validateMachineInput,
  validateRecordInput,
} from './ledgerLogic';
import {
  decryptBackupPayloadJson,
  encryptBackupPayloadJson,
  isEncryptedBackupJson,
  MIN_PASSPHRASE_LENGTH,
} from '../utils/backupCrypto';
import {
  extractMachineCodeFromQr,
  HAPTIC_PATTERNS,
  parseMachineQrPayload,
  THEME_BAR_COLORS,
  triggerHaptic,
} from '../utils/nativeHardware';
import {
  ActiveTab,
  CATALOG_SHEET_TABS,
  NAVIGATION_MODULES,
  getActiveBottomNavSlot,
  getModuleDescriptor,
  isCatalogSheetTab,
} from './navigationLogic';
import {
  QUICK_ACTION_DEFINITIONS,
  getQuickActionsByTier,
  getWizardThemeByRecordType,
} from './quickActionLogic';
import {
  adjustSparePartStockQty,
  ASSEMBLY_TEMPLATES,
  buildCanonicalShortDescription,
  buildCustomMachinePmPlan,
  computeFleetReliabilityMetrics,
  computeParetoFailureAnalytics,
  ensureMachineBomAndPmInitialized,
  generateIecFunctionalTag,
  generateNextSparePartSku,
  INITIAL_SPARE_PARTS_CATALOGUE,
  instantiateAssemblyTemplateOnMachine,
  ISO_FAILURE_CAUSES,
  ISO_FAILURE_MODES,
  ISO_MAINTENANCE_ACTIONS,
  upsertSparePartInCatalogue,
} from './isoCatalog';
import { DEFAULT_TECHNICIAN } from './recordMeta';
import {
  advanceBootState,
  BOOT_STAGE_SEQUENCE,
  createInitialBootState,
  formatBootStageDetail,
  shouldReleaseSplash,
} from './bootPipeline';
import {
  addDaysToIsoDate,
  applyOneTapPmCompletion,
  buildMonthlyCalendarMatrix,
  collectFleetPmSchedule,
  evaluatePmPlanDueStatus,
} from './preventiveCalendarLogic';
import {
  addFailureCauseToCatalog,
  addFailureModeToCatalog,
  addMaintenanceActionToCatalog,
  addPreventiveProcedureToCatalog,
  getDefaultCorrectiveCatalogState,
} from './correctiveCatalogLogic';
import { TRANSLATIONS, translate } from '../i18n/translations';
import { SEED_MACHINES, SEED_RECORDS } from './seedData';
import {
  classifyHealthBand,
  computeFleetCognitionSummary,
  computeMachineHealthIndex,
  detectBadActors,
  detectPmStockConflicts,
  recallHistoricalDiagnostics,
} from './industrialCognition';
import {
  computeBoundedStaggerDelay,
  computeLazyWindowState,
} from './lazyListLogic';
import {
  buildFleetNotifications,
  countUnreadNotifications,
  filterNotificationsByTab,
} from './notificationEngine';
import {
  computeBerAssessment,
  computeFleetEn13306Summary,
  computeRecordEn13306Breakdown,
  generateSubOrderCode,
  validateSubOrderTransition,
} from './en13306HoldLogic';
import { InterventionSubOrder } from './types';
import {
  convertIndustrialUnit,
  solveHydraulics,
  solveOhmLaw,
  solveThreePhaseMotor,
  solveTransmission,
} from './engineeringCalculators';
import {
  buildPlantZone,
  computeWorkHoursSummary,
  countMachinesInZone,
  DEFAULT_LOCAL_SYNC_CONFIG,
  DEFAULT_TECHNICIAN_PROFILE,
  filterTechKnowledgeNotes,
  formatTechnicianSignature,
  SEED_TECH_NOTES,
  SEED_WORK_LOGS,
  SEED_ZONES,
  validateZoneInput,
} from './profileAndZonesLogic';
import {
  buildPeerSyncPacket,
  isPrivateLanHost,
  normalizeSyncChannelCode,
  parseAndValidatePeerSyncPacket,
  validatePeerSyncPacketObject,
} from './peerSyncProtocol';

test('formatDateFR formats ISO dates to DD/MM/YYYY accurately', () => {
  assert.equal(formatDateFR('2026-11-11'), '11/11/2026');
  assert.equal(formatDateFR('2026-03-05'), '05/03/2026');
  assert.equal(formatDateFR(''), '—');
});

test('isValidIsoDate rejects impossible calendar dates and accepts valid leap days', () => {
  assert.equal(isValidIsoDate('2026-02-31'), false);
  assert.equal(isValidIsoDate('2026-13-01'), false);
  assert.equal(isValidIsoDate('2026-00-10'), false);
  assert.equal(isValidIsoDate('2025-02-29'), false);
  assert.equal(isValidIsoDate('2024-02-29'), true);
  assert.equal(isValidIsoDate('2026-11-29'), true);
});

test('normalizeMachineCode trims, uppercases, and replaces spaces with hyphens', () => {
  assert.equal(normalizeMachineCode('  elv 06 '), 'ELV-06');
  assert.equal(normalizeMachineCode('prm-11'), 'PRM-11');
});

test('createUniqueId generates distinct IDs even in synchronous bursts', () => {
  const ids = new Set<string>();
  for (let i = 0; i < 200; i++) {
    ids.add(createUniqueId('r'));
  }
  assert.equal(ids.size, 200);
});

test('generateReportReference avoids collisions after deletions by scanning max existing sequence', () => {
  const existingRefs = ['GMAO-RPT-2026-001', 'GMAO-RPT-2026-004', 'GMAO-PRV-2026-009'];
  assert.equal(
    generateReportReference('corrective', '2026-11-29', existingRefs),
    'GMAO-RPT-2026-005'
  );
  assert.equal(
    generateReportReference('preventive', '2026-11-29', existingRefs),
    'GMAO-PRV-2026-010'
  );
  assert.equal(
    generateReportReference('note', '2026-11-29', existingRefs),
    'GMAO-NOTE-2026-001'
  );
});

test('validateMachineInput enforces required fields and unique machine codes', () => {
  const dupResult = validateMachineInput(
    { code: 'elv-06', name: 'Autre chariot', family: 'Chariot Élévateur' },
    SEED_MACHINES
  );
  assert.equal(dupResult.valid, false);

  const sameIdResult = validateMachineInput(
    { id: 'm_elv06', code: 'ELV-06', name: 'Chariot élévateur 48V modifié', family: 'Chariot Élévateur' },
    SEED_MACHINES
  );
  assert.equal(sameIdResult.valid, true);

  const newValidResult = validateMachineInput(
    { code: 'LAS-02', name: 'Laser Fibre 6kW', family: 'Laser Fibre' },
    SEED_MACHINES
  );
  assert.equal(newValidResult.valid, true);
  if (newValidResult.valid) {
    assert.equal(newValidResult.normalizedCode, 'LAS-02');
  }
});

test('validateRecordInput checks machineId, referential integrity, calendar date, and title', () => {
  assert.equal(
    validateRecordInput({
      machineId: '',
      date: '2026-11-11',
      title: 'Test',
      type: 'corrective',
      status: 'Opérationnel',
    }).valid,
    false
  );

  // Rejects impossible date
  assert.equal(
    validateRecordInput(
      {
        machineId: 'm_elv06',
        date: '2026-02-31',
        title: 'Test date invalide',
        type: 'corrective',
        status: 'Opérationnel',
      },
      SEED_MACHINES
    ).valid,
    false
  );

  // Rejects unknown machine when machines registry is supplied
  assert.equal(
    validateRecordInput(
      {
        machineId: 'm_deleted',
        date: '2026-11-11',
        title: 'Machine absente',
        type: 'corrective',
        status: 'Opérationnel',
      },
      SEED_MACHINES
    ).valid,
    false
  );

  assert.equal(
    validateRecordInput(
      {
        machineId: 'm_elv06',
        date: '2026-11-11',
        title: 'Court-circuit chargeur 48V',
        type: 'corrective',
        status: 'Opérationnel',
      },
      SEED_MACHINES
    ).valid,
    true
  );
});

test('buildEngineeringRecord trims strings, clears RCA on non-corrective notes, and applies default technician', () => {
  const builtNote = buildEngineeringRecord(
    {
      refNumber: '  ',
      machineId: ' m_elv06 ',
      type: 'note',
      date: '2026-11-29',
      title: '  Astuce câblage E-Stop  ',
      status: 'Référence Technique',
      technician: '   ',
      summary: '  Principe de sécurité  ',
      rca: [{ id: '1', comp: 'Relais', constat: 'Collé', impact: 'Arrêt' }],
      actions: '  Vérifier tension bobine  ',
      recommendations: '  Norme EN ISO 16092  ',
      customFields: [
        { id: 'c1', label: ' Tension ', value: ' 24V DC ' },
        { id: 'c2', label: '   ', value: '   ' },
      ],
    },
    SEED_RECORDS,
    '2026-11-29T10:00:00.000Z'
  );

  assert.equal(builtNote.title, 'Astuce câblage E-Stop');
  assert.equal(builtNote.technician, DEFAULT_TECHNICIAN);
  assert.equal(builtNote.rca.length, 0);
  assert.equal(builtNote.customFields.length, 1);
  assert.equal(builtNote.customFields[0].value, '24V DC');
  assert.match(builtNote.refNumber, /^GMAO-NOTE-2026-\d{3}$/);
});

test('buildMachineRecord & computeMachineDossierSummary normalize and aggregate machine metrics', () => {
  const m = buildMachineRecord({
    normalizedCode: 'CMP-01',
    name: ' Compresseur Vis 37kW ',
    family: ' Compresseur ',
    zone: ' Local utilités ',
  });
  assert.equal(m.code, 'CMP-01');
  assert.equal(m.zone, 'Local utilités');

  const dossier = computeMachineDossierSummary('m_elv06', SEED_RECORDS);
  assert.equal(dossier.machineRecords.length > 0, true);
  assert.equal(
    dossier.correctiveCount + dossier.preventiveCount + dossier.noteCount,
    dossier.machineRecords.length
  );
  assert.ok(dossier.lastDate);
});

test('filterAndSortRecords searches across machine code, RCA rows, custom fields, and entry types', () => {
  const byFuse = filterAndSortRecords(SEED_RECORDS, SEED_MACHINES, {
    machineId: 'ALL',
    family: 'ALL',
    type: 'ALL',
    status: 'ALL',
    searchQuery: '30A DC',
  });
  assert.equal(byFuse.length, 1);
  assert.equal(byFuse[0].machineId, 'm_elv06');

  const byRca = filterAndSortRecords(SEED_RECORDS, SEED_MACHINES, {
    machineId: 'ALL',
    family: 'ALL',
    type: 'ALL',
    status: 'ALL',
    searchQuery: 'piquage sauvage 380V',
  });
  assert.equal(byRca.length, 1);
  assert.equal(byRca[0].machineId, 'm_prm11');

  const notesOnly = filterAndSortRecords(SEED_RECORDS, SEED_MACHINES, {
    machineId: 'ALL',
    family: 'ALL',
    type: 'note',
    status: 'ALL',
    searchQuery: 'Auto-Retraction',
  });
  assert.equal(notesOnly.length, 1);
  assert.equal(notesOnly[0].machineId, 'm_poi04');
});

test('parseAndValidateBackupJson imports v1/v2 backups, strips malformed nested array items, and deduplicates IDs', () => {
  const mixedJson = JSON.stringify({
    version: '1.0',
    exportedAt: '2026-11-11T00:00:00.000Z',
    machines: [
      { id: 'm_elv06', code: 'ELV-06', name: 'Chariot élévateur électrique 48V', family: 'Chariot Élévateur' },
      { id: 'm_elv06', code: 'ELV-06', name: 'Chariot élévateur électrique 48V v2', family: 'Chariot Élévateur' },
    ],
    records: [
      {
        id: 'r_init_elv06',
        machineId: 'm_elv06',
        type: 'corrective',
        date: '2026-02-31',
        title: 'Court-circuit chargeur 48V',
        status: 'Opérationnel',
        summary: 'Résumé test',
        rca: [null, 'corrupt', { comp: 'Câbles', constat: 'Isolant cisaillé', impact: 'Court-circuit' }],
        actions: 'Actions test',
        reco: 'Recommandation v1',
        customFields: [null, { label: 'Fusibles', value: '2x 30A DC' }],
      },
    ],
  });

  const parsed = parseAndValidateBackupJson(mixedJson);
  assert.equal(parsed.valid, true);
  if (parsed.valid) {
    assert.equal(parsed.machines.length, 1);
    assert.equal(parsed.machines[0].name, 'Chariot élévateur électrique 48V v2');
    assert.equal(parsed.records.length, 1);
    assert.equal(parsed.records[0].recommendations, 'Recommandation v1');
    assert.equal(parsed.records[0].rca.length, 1);
    assert.equal(parsed.records[0].rca[0].comp, 'Câbles');
    assert.equal(parsed.records[0].customFields.length, 1);
    assert.equal(parsed.records[0].customFields[0].value, '2x 30A DC');
    // Invalid 2026-02-31 date fell back to a valid ISO date
    assert.equal(isValidIsoDate(parsed.records[0].date), true);
  }
});

test('mergeLedgerData merges machines and records using Last-Write-Wins (updatedAt)', () => {
  const importedMachine = buildMachineRecord({
    id: 'm_new',
    normalizedCode: 'NEW-01',
    name: 'Nouvelle Presse',
    family: 'Presse Hydraulique',
  });
  const merged = mergeLedgerData(SEED_MACHINES, SEED_RECORDS, [importedMachine], []);
  assert.equal(merged.machines.length, SEED_MACHINES.length + 1);
  assert.equal(merged.records.length, SEED_RECORDS.length);

  // Test Last-Write-Wins: older imported record must NOT overwrite newer local record
  const localRec = {
    ...SEED_RECORDS[0],
    title: 'Version Locale Plus Récente',
    updatedAt: '2026-11-29T18:00:00.000Z',
  };
  const olderImportedRec = {
    ...SEED_RECORDS[0],
    title: 'Version Importée Obsolète',
    updatedAt: '2026-11-10T08:00:00.000Z',
  };
  const lwwKeepLocal = mergeLedgerData(SEED_MACHINES, [localRec], [], [olderImportedRec]);
  assert.equal(lwwKeepLocal.records[0].title, 'Version Locale Plus Récente');

  // Newer imported record MUST win over older local record
  const newerImportedRec = {
    ...SEED_RECORDS[0],
    title: 'Version Importée Plus Récente',
    updatedAt: '2026-11-30T09:00:00.000Z',
  };
  const lwwTakeImported = mergeLedgerData(SEED_MACHINES, [localRec], [], [newerImportedRec]);
  assert.equal(lwwTakeImported.records[0].title, 'Version Importée Plus Récente');
});

test('createRevisionDraftFromApprovedRecord increments revision number and unlocks approval', () => {
  const approved = {
    ...SEED_RECORDS[0],
    revision: 1,
    isApproved: true,
    approvedAt: '2026-11-11T15:00:00.000Z',
    approvedBy: 'Youssef — Ingénieur Maintenance',
  };

  const rev2 = createRevisionDraftFromApprovedRecord(approved);
  assert.equal(rev2.revision, 2);
  assert.equal(rev2.isApproved, false);
  assert.equal(rev2.approvedAt, undefined);
  assert.equal(rev2.approvedBy, undefined);
});

test('createAuditLogEntry & formatDateTimeFR produce well-formed audit records', () => {
  const entry = createAuditLogEntry({
    action: 'RECORD_APPROVED',
    targetCode: 'GMAO-RPT-2026-001',
    summary: 'Approbation et verrouillage',
    actor: 'Youssef — Ingénieur Maintenance',
    nowIso: '2026-11-29T14:30:00.000Z',
  });
  assert.equal(entry.action, 'RECORD_APPROVED');
  assert.equal(entry.targetCode, 'GMAO-RPT-2026-001');
  assert.match(formatDateTimeFR(entry.timestamp), /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
});

test('encryptBackupPayloadJson and decryptBackupPayloadJson round-trip AES-256-GCM encrypted backups', async () => {
  const payload = buildBackupPayload(SEED_MACHINES, SEED_RECORDS, []);
  const plainJson = JSON.stringify(payload);
  assert.equal(isEncryptedBackupJson(plainJson), false);

  const encryptedEnvelope = await encryptBackupPayloadJson(plainJson, 'MotDePasseUsine2026!');
  const encryptedJson = JSON.stringify(encryptedEnvelope);
  assert.equal(isEncryptedBackupJson(encryptedJson), true);

  const decryptedJson = await decryptBackupPayloadJson(encryptedJson, 'MotDePasseUsine2026!');
  const parsed = parseAndValidateBackupJson(decryptedJson);
  assert.equal(parsed.valid, true);
  if (parsed.valid) {
    assert.equal(parsed.machines.length, SEED_MACHINES.length);
    assert.equal(parsed.records.length, SEED_RECORDS.length);
  }

  // Wrong password must reject
  await assert.rejects(
    () => decryptBackupPayloadJson(encryptedJson, 'MauvaisMotDePasse'),
    /mot de passe incorrect/i
  );
});

test('extractMonthKey, formatMonthYearFR, and getAvailableMonthsFromRecords format and list archive months', () => {
  assert.equal(extractMonthKey('2026-11-11'), '2026-11');
  assert.equal(extractMonthKey('2026-10-22'), '2026-10');
  assert.equal(formatMonthYearFR('2026-11'), 'Novembre 2026');
  assert.equal(formatMonthYearFR('2026-10'), 'Octobre 2026');

  const months = getAvailableMonthsFromRecords(SEED_RECORDS);
  assert.equal(months.length, 2);
  assert.equal(months[0].value, '2026-11');
  assert.equal(months[0].label, 'Novembre 2026');
  assert.equal(months[0].count, 4);
  assert.equal(months[1].value, '2026-10');
  assert.equal(months[1].label, 'Octobre 2026');
  assert.equal(months[1].count, 1);
});

test('groupRecordsByMonth and filterAndSortRecords by month partition records accurately', () => {
  const groups = groupRecordsByMonth(SEED_RECORDS);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].monthKey, '2026-11');
  assert.equal(groups[0].records.length, 4);
  assert.equal(groups[1].monthKey, '2026-10');
  assert.equal(groups[1].records.length, 1);

  const octOnly = filterAndSortRecords(SEED_RECORDS, SEED_MACHINES, {
    machineId: 'ALL',
    family: 'ALL',
    type: 'ALL',
    status: 'ALL',
    month: '2026-10',
    searchQuery: '',
  });
  assert.equal(octOnly.length, 1);
  assert.equal(octOnly[0].id, 'r_poi04_oct_prev');
});

test('parseDurationToMinutes, formatMinutesToDuration, and computeDashboardStats aggregate GMAO KPIs', () => {
  assert.equal(parseDurationToMinutes('2h 15min'), 135);
  assert.equal(parseDurationToMinutes('3h 00min'), 180);
  assert.equal(parseDurationToMinutes('0h (Machine à l’arrêt)'), 0);
  assert.equal(parseDurationToMinutes('45min'), 45);
  assert.equal(formatMinutesToDuration(135 + 180 + 90 + 60), '7h 45m');

  const stats = computeDashboardStats(SEED_MACHINES, SEED_RECORDS);
  assert.equal(stats.totalRecords, 5);
  assert.equal(stats.totalMachines, 3);
  assert.equal(stats.correctiveCount, 2);
  assert.equal(stats.preventiveCount, 2);
  assert.equal(stats.noteCount, 1);
  assert.equal(stats.approvedCount, 3);
  assert.equal(stats.preventiveRatioPercent, 50);
  assert.equal(stats.totalDowntimeFormatted, '7h 45m');
  assert.equal(stats.totalWorkDurationFormatted, '8h 15m');
  assert.equal(stats.monthlyBreakdown.length, 2);
});

test('buildCanonicalShortDescription & generateNextSparePartSku follow eCl@ss / ISO 8000 Noun-Modifier rules', () => {
  const shortDesc = buildCanonicalShortDescription(
    'Courroie',
    'Trapézoidale',
    'Profil A - 13x8mm - L:940mm (A37)',
    'Gates / DIN 2215'
  );
  assert.equal(
    shortDesc,
    'COURROIE, TRAPÉZOIDALE, PROFIL A - 13X8MM - L:940MM (A37), GATES / DIN 2215'
  );

  // Existing catalogue has 10-02-0014 for COURROIE, so next must be 10-02-0015
  const nextBeltSku = generateNextSparePartSku('10', 'COURROIE', INITIAL_SPARE_PARTS_CATALOGUE);
  assert.equal(nextBeltSku, '10-02-0015');

  // Existing catalogue has 20-04-0001 and 20-04-0002 for FUSIBLE, so next must be 20-04-0003
  const nextFuseSku = generateNextSparePartSku('20', 'Fusible', INITIAL_SPARE_PARTS_CATALOGUE);
  assert.equal(nextFuseSku, '20-04-0003');
});

test('instantiateAssemblyTemplateOnMachine generates IEC 81346 Functional Tag and interpolates inherited EN 13306 PM tasks', () => {
  const testMachine = buildMachineRecord({
    id: 'm_test',
    normalizedCode: 'CNC-09',
    name: 'Centre Usinage 5 Axes',
    family: 'Fraiseuse CNC',
  });

  const { newNode, inheritedPmPlans } = instantiateAssemblyTemplateOnMachine(
    testMachine,
    'TPL-MTR-3PH',
    {
      customName: 'Moteur Broche Principale 15kW',
      customSpecs: {
        Puissance: '15 kW',
        'Courant In': '28.5 A',
      },
    }
  );

  assert.equal(newNode.tag, 'CNC09-PWR-M01');
  assert.equal(newNode.subSystem, 'SYS-PWR');
  assert.equal(newNode.criticality, 'A');
  assert.equal(newNode.nameplateSpecs['Courant In'], '28.5 A');
  assert.equal(inheritedPmPlans.length, 3);
  assert.equal(inheritedPmPlans[0].taskCode, 'PM-CNC09-PWR-M01-MON-01');
  assert.equal(inheritedPmPlans[0].isoActivity, 'MON');
  assert.equal(inheritedPmPlans[0].strategy, 'CBM');
  // Verify dynamic {{Courant In}} interpolation in acceptance criteria
  assert.equal(inheritedPmPlans[0].acceptanceCriteria.includes('28.5 A'), true);

  // Mounting a second motor on the same machine increments IEC 81346 tag to CNC09-PWR-M02
  const nextTag = generateIecFunctionalTag('CNC-09', 'SYS-PWR', 'M', [newNode]);
  assert.equal(nextTag, 'CNC09-PWR-M02');
});

test('ensureMachineBomAndPmInitialized performs Bottom-Up Reverse-Engineering and escalates Criticality to Class A', () => {
  const rawElv = SEED_MACHINES.find((m) => m.code === 'ELV-06')!;
  const customCmRecord = buildEngineeringRecord(
    {
      refNumber: 'GMAO-RPT-2026-099',
      machineId: rawElv.id,
      type: 'corrective',
      date: '2026-11-28',
      title: 'Rupture flexible haute pression tablier latéral',
      status: 'Opérationnel',
      downtime: '3h 30min', // 210 mins >= 120 mins threshold -> Auto-escalate to Class A!
      interventionDuration: '1h 45min',
      technician: DEFAULT_TECHNICIAN,
      summary: 'Fuite hydraulique tablier',
      rca: [
        {
          id: 'rca_rev_1',
          subSystem: 'SYS-PWR',
          comp: 'Flexible Hydraulique Tablier TDL',
          failureModeCode: 'ELP',
          failureCauseCode: 'WEA',
          maintenanceActionCode: 'RPL',
          sparePartSku: '30-02-0001',
          sparePartQty: 1,
          constat: 'Flexible percé par frottement',
          impact: 'Perte pression circuit auxiliaire',
        },
      ],
      actions: 'Remplacement flexible',
      recommendations: 'Ajouter gaine spirale anti-abrasion',
      customFields: [],
    },
    SEED_RECORDS
  );

  const enrichedElv = ensureMachineBomAndPmInitialized(rawElv, [
    ...SEED_RECORDS,
    customCmRecord,
  ]);

  assert.equal((enrichedElv.bomNodes || []).length, 3);
  const reverseNode = enrichedElv.bomNodes!.find(
    (n) => n.name === 'Flexible Hydraulique Tablier TDL'
  );
  assert.ok(reverseNode);
  assert.equal(reverseNode.source, 'REVERSE_CM');
  assert.equal(reverseNode.criticality, 'A');
  assert.equal(reverseNode.cumulativeDowntimeMinutes, 210);
  assert.equal(reverseNode.linkedSparePartSkus.includes('30-02-0001'), true);
});

test('computeFleetReliabilityMetrics calculates honest ISO 14224 MTTR, MTBF (null when <2 failures), and Auto-PM Feedback', () => {
  const reliability = computeFleetReliabilityMetrics(SEED_MACHINES, SEED_RECORDS);
  assert.ok(reliability.totalCriticalANodes >= 4);
  assert.equal(reliability.fleetMttrFormatted, '2h 00m');
  // Each seed machine has <= 1 corrective record, so MTBF must be null (never fabricated 30d)
  assert.equal(reliability.fleetMtbfDays, null);

  const elvMetric = reliability.machineMetrics.find((m) => m.machineCode === 'ELV-06');
  assert.ok(elvMetric);
  assert.equal(elvMetric.correctiveCount, 1);
  assert.equal(elvMetric.mtbfDays, null);
  assert.ok(elvMetric.autoPmRecommendation?.includes('ELV06-PWR-CHR01'));

  // With 2 corrective records 10 days apart on ELV-06, MTBF must equal exactly 10 days
  const secondElvFailure = buildEngineeringRecord(
    {
      refNumber: 'GMAO-RPT-2026-088',
      machineId: 'm_elv06',
      type: 'corrective',
      date: '2026-11-21', // 10 days after 2026-11-11
      title: 'Défaut ventilation chargeur 48V',
      status: 'Opérationnel',
      downtime: '1h 00min',
      interventionDuration: '45min',
      technician: DEFAULT_TECHNICIAN,
      summary: 'Ventilateur chargeur grippé',
      rca: [
        {
          id: 'rca_mtbf_1',
          subSystem: 'SYS-PWR',
          bomNodeTag: 'ELV06-PWR-CHR01',
          comp: 'Chargeur 48V',
          failureModeCode: 'OHE',
          failureCauseCode: 'CON',
          maintenanceActionCode: 'CLN',
          constat: 'Grille obstruée',
          impact: 'Mise en sécurité thermique',
        },
      ],
      actions: 'Nettoyage ventilateur et contrôle débit',
      recommendations: 'Soufflage mensuel',
      customFields: [],
    },
    SEED_RECORDS
  );
  const reliabilityMulti = computeFleetReliabilityMetrics(SEED_MACHINES, [
    ...SEED_RECORDS,
    secondElvFailure,
  ]);
  const elvMulti = reliabilityMulti.machineMetrics.find((m) => m.machineCode === 'ELV-06');
  assert.ok(elvMulti);
  assert.equal(elvMulti.mtbfDays, 10);
  assert.equal(reliabilityMulti.fleetMtbfDays, 10);
});

test('buildCustomMachinePmPlan and adjustSparePartStockQty manage preventive catalog and spare part stock safely', () => {
  const enrichedElv = ensureMachineBomAndPmInitialized(SEED_MACHINES[0], SEED_RECORDS);
  const customPm = buildCustomMachinePmPlan({
    machine: enrichedElv,
    bomNodeTag: 'ELV06-PWR-CHR01',
    isoActivity: 'MON',
    strategy: 'CBM',
    title: 'Thermographie infrarouge connecteur Anderson SB175 en fin de charge',
    frequencyValue: 15,
    frequencyUnit: 'DAYS',
    machineCondition: 'SHUTDOWN',
    acceptanceCriteria: 'Température cosses < 45°C · Écart inter-pôles < 3°C',
    linkedSparePartSku: '20-04-0001',
  });

  assert.equal(customPm.taskCode, 'PM-ELV06-PWR-CHR01-MON-05');
  assert.equal(customPm.isoActivity, 'MON');
  assert.equal(customPm.strategy, 'CBM');
  assert.equal(customPm.frequencyValue, 15);

  const updatedParts = adjustSparePartStockQty(INITIAL_SPARE_PARTS_CATALOGUE, '20-04-0001', -2);
  const fuse = updatedParts.find((p) => p.sku === '20-04-0001')!;
  assert.equal(fuse.stockQty, 4);

  // Cannot drop below zero
  const clampedParts = adjustSparePartStockQty(updatedParts, '20-04-0001', -99);
  assert.equal(clampedParts.find((p) => p.sku === '20-04-0001')!.stockQty, 0);
});

test('ISO 14224 & eCl@ss referential integrity: zero broken foreign keys across modes, causes, actions, templates, and default SKUs', () => {
  const causeCodes = new Set(ISO_FAILURE_CAUSES.map((c) => c.code));
  const actionCodes = new Set(ISO_MAINTENANCE_ACTIONS.map((a) => a.code));
  const modeCodes = new Set(ISO_FAILURE_MODES.map((m) => m.code));
  const spareSkus = new Set(INITIAL_SPARE_PARTS_CATALOGUE.map((p) => p.sku));

  for (const mode of ISO_FAILURE_MODES) {
    for (const causeCode of mode.suggestedCauseCodes) {
      assert.equal(
        causeCodes.has(causeCode),
        true,
        `Failure mode ${mode.code} references unknown cause ${causeCode}`
      );
    }
  }

  for (const cause of ISO_FAILURE_CAUSES) {
    for (const actionCode of cause.suggestedActionCodes) {
      assert.equal(
        actionCodes.has(actionCode),
        true,
        `Failure cause ${cause.code} references unknown action ${actionCode}`
      );
    }
  }

  for (const tpl of ASSEMBLY_TEMPLATES) {
    for (const modeCode of tpl.allowedFailureModeCodes) {
      assert.equal(
        modeCodes.has(modeCode),
        true,
        `Template ${tpl.id} references unknown failure mode ${modeCode}`
      );
    }
    for (const sku of tpl.defaultSparePartSkus) {
      assert.equal(
        spareSkus.has(sku),
        true,
        `Template ${tpl.id} references missing default spare part SKU ${sku}`
      );
    }
  }
});

test('ensureMachineBomAndPmInitialized never double-counts downtime across multi-RCA rows of the same corrective incident', () => {
  const rawElv = SEED_MACHINES.find((m) => m.code === 'ELV-06')!;
  const enrichedElv = ensureMachineBomAndPmInitialized(rawElv, SEED_RECORDS);
  const chargerNode = (enrichedElv.bomNodes || []).find((n) => n.tag === 'ELV06-PWR-CHR01');
  assert.ok(chargerNode);
  // Seed record r_init_elv06 has 3 RCA rows all mapped to ELV06-PWR-CHR01 with downtime "2h 15min" (135m).
  // Must count as 1 incident and 135 minutes, NOT 3 incidents / 405 minutes.
  assert.equal(chargerNode.failureCount, 1);
  assert.equal(chargerNode.cumulativeDowntimeMinutes, 135);
});

test('upsertSparePartInCatalogue enforces zero-duplicate eCl@ss SKUs and merges linkedMachineTags', () => {
  const initialCount = INITIAL_SPARE_PARTS_CATALOGUE.length;
  const dupResult = upsertSparePartInCatalogue(INITIAL_SPARE_PARTS_CATALOGUE, {
    domainPrefix: '20',
    groupNoun: '  fusible ',
    typeModifier: 'DC Forme U',
    designationSpecs: '30A - 80V DC (Sortie Redresseur)',
    oemStandard: 'DIN 43560 / CHARGEUR 48V',
    criticality: 'A',
    stockQty: 2,
    reorderPoint: 4,
    linkedMachineTag: 'ELV09-PWR-CHR01',
  });

  assert.equal(dupResult.wasExisting, true);
  assert.equal(dupResult.parts.length, initialCount);
  assert.equal(dupResult.item.sku, '20-04-0001');
  assert.equal(dupResult.item.linkedMachineTags.includes('ELV09-PWR-CHR01'), true);
  assert.equal(dupResult.item.linkedMachineTags.includes('ELV06-PWR-CHR01'), true);

  const freshResult = upsertSparePartInCatalogue(dupResult.parts, {
    domainPrefix: '10',
    groupNoun: 'Roulement',
    typeModifier: 'À Billes',
    designationSpecs: '6308-2RS · 40x90x23mm',
    oemStandard: 'SKF Explorer',
    criticality: 'A',
    stockQty: 3,
    reorderPoint: 2,
    linkedMachineTag: 'PRM-11',
  });
  assert.equal(freshResult.wasExisting, false);
  assert.equal(freshResult.parts.length, initialCount + 1);
  assert.equal(freshResult.item.sku, '10-01-0002');
});

test('computeParetoFailureAnalytics ranks ISO 14224 failure modes and causes with cumulative 80/20 percentages', () => {
  const pareto = computeParetoFailureAnalytics(SEED_RECORDS);
  assert.equal(pareto.totalTaggedRcaRows, 6);
  assert.ok(pareto.failureModes.length >= 2);
  assert.ok(pareto.failureCauses.length >= 2);
  assert.equal(pareto.failureModes[pareto.failureModes.length - 1].cumulativePercent, 100);
  assert.equal(pareto.failureCauses[pareto.failureCauses.length - 1].cumulativePercent, 100);
  // Verify descending sort by count then downtime
  for (let i = 1; i < pareto.failureModes.length; i++) {
    assert.ok(pareto.failureModes[i - 1].count >= pareto.failureModes[i].count);
  }
});

test('Backup v2.2 round-trip and mergeLedgerData preserve BOM trees, PM plans, ISO 14224 RCA codes, machine metadata, and spareParts', () => {
  const enrichedMachines = SEED_MACHINES.map((m) => ({
    ...ensureMachineBomAndPmInitialized(m, SEED_RECORDS),
    serialNumber: `SN-${m.code}-2026`,
    manufacturer: 'Atlas Industrielle',
    powerRating: '15 kW / 400V',
  }));

  const payload = buildBackupPayload(
    enrichedMachines,
    SEED_RECORDS,
    [],
    INITIAL_SPARE_PARTS_CATALOGUE
  );
  assert.equal(payload.schemaVersion, '2.2');
  assert.equal(payload.spareParts?.length, INITIAL_SPARE_PARTS_CATALOGUE.length);

  const parsed = parseAndValidateBackupJson(JSON.stringify(payload));
  assert.equal(parsed.valid, true);
  if (parsed.valid) {
    const elv = parsed.machines.find((m) => m.code === 'ELV-06')!;
    assert.equal(elv.serialNumber, 'SN-ELV-06-2026');
    assert.equal(elv.manufacturer, 'Atlas Industrielle');
    assert.equal(elv.powerRating, '15 kW / 400V');
    assert.ok((elv.bomNodes || []).length >= 2);
    assert.ok((elv.pmPlans || []).length >= 2);

    const origElvRec = SEED_RECORDS.find((r) => r.id === 'r_init_elv06')!;
    const elvRec = parsed.records.find((r) => r.id === 'r_init_elv06')!;
    assert.equal(elvRec.rca[0].subSystem, origElvRec.rca[0].subSystem);
    assert.equal(elvRec.rca[0].bomNodeTag, origElvRec.rca[0].bomNodeTag);
    assert.equal(elvRec.rca[0].failureModeCode, origElvRec.rca[0].failureModeCode);
    assert.equal(elvRec.rca[0].failureCauseCode, origElvRec.rca[0].failureCauseCode);
    assert.equal(elvRec.rca[0].maintenanceActionCode, origElvRec.rca[0].maintenanceActionCode);
    assert.equal(elvRec.rca[1].sparePartSku, origElvRec.rca[1].sparePartSku);
    assert.equal(elvRec.rca[1].sparePartQty, origElvRec.rca[1].sparePartQty);

    assert.equal(parsed.spareParts.length, INITIAL_SPARE_PARTS_CATALOGUE.length);

    // Merge spare parts: must union linkedMachineTags without losing existing stock
    const incomingPart = {
      ...INITIAL_SPARE_PARTS_CATALOGUE[0],
      linkedMachineTags: ['NEW-99'],
    };
    const merged = mergeLedgerData(
      enrichedMachines,
      SEED_RECORDS,
      [],
      [],
      INITIAL_SPARE_PARTS_CATALOGUE,
      [incomingPart]
    );
    const mergedSku = merged.spareParts.find((p) => p.sku === incomingPart.sku)!;
    assert.equal(mergedSku.linkedMachineTags.includes('NEW-99'), true);
    assert.equal(
      mergedSku.linkedMachineTags.includes(INITIAL_SPARE_PARTS_CATALOGUE[0].linkedMachineTags[0]),
      true
    );
  }
});

test('backupCrypto enforces passphrase policy and blocks PBKDF2 DoS & malformed IV/salt envelopes', async () => {
  const sample = JSON.stringify({ test: true });

  // Reject short passphrases (< MIN_PASSPHRASE_LENGTH)
  assert.equal(MIN_PASSPHRASE_LENGTH, 8);
  await assert.rejects(
    () => encryptBackupPayloadJson(sample, '1234567'),
    /au moins 8 caractères/i
  );

  const validEnvelope = await encryptBackupPayloadJson(sample, 'UsineSecurisee#2026');

  // PoC 1: Reject excessive PBKDF2 iterations (CPU exhaustion DoS attack)
  const dosEnvelope = JSON.stringify({ ...validEnvelope, iterations: 999_999_999 });
  await assert.rejects(
    () => decryptBackupPayloadJson(dosEnvelope, 'UsineSecurisee#2026'),
    /itérations PBKDF2/i
  );

  // PoC 2: Reject dangerously weak PBKDF2 iterations (downgrade attack)
  const weakEnvelope = JSON.stringify({ ...validEnvelope, iterations: 1000 });
  await assert.rejects(
    () => decryptBackupPayloadJson(weakEnvelope, 'UsineSecurisee#2026'),
    /itérations PBKDF2/i
  );

  // PoC 3: Reject malformed IV byte length (AES-GCM requires exactly 12 bytes)
  const badIvEnvelope = JSON.stringify({ ...validEnvelope, ivBase64: 'AAAA' });
  await assert.rejects(
    () => decryptBackupPayloadJson(badIvEnvelope, 'UsineSecurisee#2026'),
    /IV 12 o/i
  );
});

test('filterAndSortRecords indexes ISO 14224 codes, IEC 81346 functional tags, and eCl@ss SKUs', () => {
  const byIsoCode = filterAndSortRecords(SEED_RECORDS, SEED_MACHINES, {
    machineId: 'ALL',
    family: 'ALL',
    type: 'ALL',
    status: 'ALL',
    searchQuery: 'SHC',
  });
  assert.equal(byIsoCode.length, 1);
  assert.equal(byIsoCode[0].id, 'r_init_elv06');

  const byIecTag = filterAndSortRecords(SEED_RECORDS, SEED_MACHINES, {
    machineId: 'ALL',
    family: 'ALL',
    type: 'ALL',
    status: 'ALL',
    searchQuery: 'ELV06-PWR-CHR01',
  });
  assert.equal(byIecTag.length, 1);
  assert.equal(byIecTag[0].id, 'r_init_elv06');

  const bySku = filterAndSortRecords(SEED_RECORDS, SEED_MACHINES, {
    machineId: 'ALL',
    family: 'ALL',
    type: 'ALL',
    status: 'ALL',
    searchQuery: '20-04-0001',
  });
  assert.equal(bySku.length, 1);
  assert.equal(bySku[0].id, 'r_init_elv06');
});

test('computeLazyWindowState & computeBoundedStaggerDelay enforce ListView.builder O(batch) windowing up to 100k+ items', () => {
  // Empty list
  const emptyState = computeLazyWindowState({
    totalItems: 0,
    currentLimit: 20,
    batchSize: 20,
  });
  assert.equal(emptyState.visibleCount, 0);
  assert.equal(emptyState.remainingCount, 0);
  assert.equal(emptyState.hasMore, false);
  assert.equal(emptyState.progressPercent, 100);

  // Small list (< batchSize)
  const smallState = computeLazyWindowState({
    totalItems: 7,
    currentLimit: 20,
    batchSize: 20,
  });
  assert.equal(smallState.visibleCount, 7);
  assert.equal(smallState.remainingCount, 0);
  assert.equal(smallState.hasMore, false);
  assert.equal(smallState.nextBatchCount, 0);

  // Massive industrial catalog (100,000 items)
  const massiveState = computeLazyWindowState({
    totalItems: 100_000,
    currentLimit: 20,
    batchSize: 20,
  });
  assert.equal(massiveState.visibleCount, 20);
  assert.equal(massiveState.remainingCount, 99_980);
  assert.equal(massiveState.hasMore, true);
  assert.equal(massiveState.nextBatchCount, 20);

  // Near-end boundary (45 items, currentLimit 40, batchSize 20)
  const nearEnd = computeLazyWindowState({
    totalItems: 45,
    currentLimit: 40,
    batchSize: 20,
  });
  assert.equal(nearEnd.visibleCount, 40);
  assert.equal(nearEnd.remainingCount, 5);
  assert.equal(nearEnd.hasMore, true);
  assert.equal(nearEnd.nextBatchCount, 5);

  // Bounded stagger delay never exceeds maxDelaySeconds even at index 5,000
  assert.equal(computeBoundedStaggerDelay(0, 20, 0.03, 0.18), 0);
  assert.equal(computeBoundedStaggerDelay(2, 20, 0.03, 0.18), 0.06);
  assert.equal(computeBoundedStaggerDelay(19, 20, 0.03, 0.18), 0.18);
  assert.equal(computeBoundedStaggerDelay(5000, 20, 0.03, 0.18), 0);
  assert.equal(computeBoundedStaggerDelay(5015, 20, 0.03, 0.18), 0.18);
});

test('navigationLogic maps every ActiveTab to the new 5-slot BottomNav, 4-Catalog Sheet, and isolated System Top Bar', () => {
  const allTabs: ActiveTab[] = [
    'dashboard',
    'preventive',
    'journal',
    'machines',
    'components',
    'spares',
    'corrective_catalog',
    'toolbox',
    'profile',
    'stats',
    'backup',
  ];

  // Clean 4-Catalog Bottom Sheet contains strictly components, spares, preventive, corrective_catalog
  assert.deepEqual(CATALOG_SHEET_TABS, [
    'components',
    'spares',
    'preventive',
    'corrective_catalog',
  ]);
  for (const catTab of CATALOG_SHEET_TABS) {
    const found = NAVIGATION_MODULES.find((m) => m.id === catTab);
    assert.ok(found, `Missing Bottom Sheet module for ${catTab}`);
    assert.equal(found.group, 'catalog');
  }

  // Secondary catalog & utility screens in the Bottom Sheet highlight the catalogs slot; preventive has its own dedicated BottomNav slot
  assert.equal(isCatalogSheetTab('components'), true);
  assert.equal(isCatalogSheetTab('spares'), true);
  assert.equal(isCatalogSheetTab('corrective_catalog'), true);
  assert.equal(isCatalogSheetTab('toolbox'), true);
  assert.equal(isCatalogSheetTab('profile'), true);
  assert.equal(isCatalogSheetTab('backup'), true);
  assert.equal(getActiveBottomNavSlot('components'), 'catalogs');
  assert.equal(getActiveBottomNavSlot('spares'), 'catalogs');
  assert.equal(getActiveBottomNavSlot('corrective_catalog'), 'catalogs');
  assert.equal(getActiveBottomNavSlot('toolbox'), 'catalogs');
  assert.equal(getActiveBottomNavSlot('profile'), 'catalogs');
  assert.equal(getActiveBottomNavSlot('backup'), 'catalogs');
  assert.equal(getActiveBottomNavSlot('preventive'), 'preventive');

  // Core tabs map 1:1 to bottom slots
  assert.equal(getActiveBottomNavSlot('dashboard'), 'dashboard');
  assert.equal(getActiveBottomNavSlot('journal'), 'journal');
  assert.equal(getActiveBottomNavSlot('machines'), 'machines');

  // System pages (toolbox, profile, stats, backup) belong strictly to system group, while stats remains the isolated Top Bar view
  assert.equal(isCatalogSheetTab('stats'), false);
  assert.equal(getModuleDescriptor('toolbox').group, 'system');
  assert.equal(getModuleDescriptor('profile').group, 'system');
  assert.equal(getModuleDescriptor('stats').group, 'system');
  assert.equal(getModuleDescriptor('backup').group, 'system');

  for (const tab of allTabs) {
    const meta = getModuleDescriptor(tab);
    assert.ok(meta.label.length > 0);
    assert.ok(meta.standardBadge.length > 0);
  }
});

test('EN 13306 / IEC 60050-192 strict time separation protects technician MTTR from MLD and External Bobinage delays', () => {
  // Exact real-world scenario: 72h total machine downtime = 3h technician hands-on + 65h external motor rewinding + 4h spare part procurement
  const externalBobinage: InterventionSubOrder = {
    id: 'so_bob_1',
    code: 'SORT-EXT-2026-001',
    holdReasonCode: 'HOLD-EXT-SUB',
    status: 'IN_PROGRESS',
    title: 'Rebobinage stator moteur principal 15kW',
    delayDuration: '65h 00min',
    assetSerialNumber: 'MOT-SEW-15KW-SN88421',
    vendorName: 'Electro-Bobinage Atlas',
    gatePassDate: '2026-11-22',
    qcPassed: false,
    costAmount: 4500,
    replacementValue: 12000,
  };

  const logisticPdr: InterventionSubOrder = {
    id: 'so_pdr_1',
    code: 'PR-2026-001',
    holdReasonCode: 'HOLD-PDR',
    status: 'OPEN',
    title: 'Achat roulements 6309-2Z en rupture magasin',
    delayDuration: '4h 00min',
    sparePartSku: '10-01-0001',
    quantity: 2,
    priorityClass: 'A',
  };

  const recordWithHolds = buildEngineeringRecord(
    {
      refNumber: 'GMAO-RPT-2026-777',
      machineId: 'm_elv06',
      type: 'corrective',
      date: '2026-11-22',
      title: 'Grillage bobinage moteur levage ELV-06 (Attente Bobinage Externe)',
      status: 'Réparation externe',
      downtime: '72h 00min',
      interventionDuration: '3h 00min',
      technician: DEFAULT_TECHNICIAN,
      summary: 'Dépose moteur 1h30 + repose et essais 1h30. Attente prestataire bobinage 65h + attente roulements 4h.',
      rca: [],
      actions: 'Consignation LOTO, dépose moteur, émission SORT-EXT-2026-001.',
      recommendations: 'Surveiller isolement stator au mégohmmètre tous les 6 mois.',
      customFields: [],
      subOrders: [externalBobinage, logisticPdr],
    },
    SEED_RECORDS
  );

  // 1. Exact EN 13306 breakdown
  const bd = computeRecordEn13306Breakdown(recordWithHolds);
  assert.equal(bd.activeMaintenanceMinutes, 180); // Exactly 3h MTTR
  assert.equal(bd.externalSubcontractDelayMinutes, 65 * 60); // 65h
  assert.equal(bd.logisticDelayMinutes, 4 * 60); // 4h
  assert.equal(bd.internalWorkshopDelayMinutes, 0);
  assert.equal(bd.totalDelayMinutes, 69 * 60);
  assert.equal(bd.totalDowntimeMinutes, 72 * 60);
  assert.equal(bd.hasControlledHold, true);

  // 2. Fleet MTTR uses activeMaintenanceMinutes (3h), NEVER 72h!
  const singleMachineFleet = computeFleetReliabilityMetrics(
    [SEED_MACHINES[0]],
    [recordWithHolds]
  );
  assert.equal(singleMachineFleet.fleetMttrFormatted, '3h 00m');

  // 3. Fallback rule when technician didn't fill interventionDuration: subtract documented delays from downtime
  const fallbackBd = computeRecordEn13306Breakdown({
    downtime: '72h 00min',
    interventionDuration: '',
    subOrders: [externalBobinage, logisticPdr],
  });
  assert.equal(fallbackBd.activeMaintenanceMinutes, 180);
});

test('EN 13306 Sub-Order FSM enforces ISO 55000 QC reception gate, code sequencing, BER >= 60%, search & backup round-trip', () => {
  const existing: InterventionSubOrder[] = [
    {
      id: 'so_1',
      code: 'SORT-EXT-2026-001',
      holdReasonCode: 'HOLD-EXT-SUB',
      status: 'OPEN',
      title: 'Bobinage moteur pompe',
      delayDuration: '48h 00min',
      assetSerialNumber: 'SN-PUMP-991',
      vendorName: 'Atelier Electro-Nord',
      qcPassed: false,
    },
  ];

  // Sequential code generation by hold type
  assert.equal(generateSubOrderCode('HOLD-EXT-SUB', '2026-11-25', existing), 'SORT-EXT-2026-002');
  assert.equal(generateSubOrderCode('HOLD-PDR', '2026-11-25', existing), 'PR-2026-001');
  assert.equal(generateSubOrderCode('HOLD-INT-WS', '2026-11-25', existing), 'BR-2026-001');

  // Guarded FSM: cannot jump directly from OPEN to CLOSED_OK
  const illegalJump = validateSubOrderTransition(existing[0], 'CLOSED_OK');
  assert.equal(illegalJump.valid, false);

  // Guarded FSM: ISO 55000 blocks closing HOLD-EXT-SUB from QC_PENDING if qcPassed is false
  const qcPendingNoCheck: InterventionSubOrder = { ...existing[0], status: 'QC_PENDING', qcPassed: false };
  const blockedQc = validateSubOrderTransition(qcPendingNoCheck, 'CLOSED_OK');
  assert.equal(blockedQc.valid, false);
  if (!blockedQc.valid) {
    assert.ok(blockedQc.error.includes('ISO 55000'));
  }

  // Once qcPassed is true, transition QC_PENDING -> CLOSED_OK succeeds
  const qcPendingPassed: InterventionSubOrder = { ...qcPendingNoCheck, qcPassed: true };
  assert.equal(validateSubOrderTransition(qcPendingPassed, 'CLOSED_OK').valid, true);

  // BER (Beyond Economical Repair) calculation
  const berWarn = computeBerAssessment(7500, 10000);
  assert.ok(berWarn);
  assert.equal(berWarn.ratioPercent, 75);
  assert.equal(berWarn.isBeyondEconomicalRepair, true);

  const berOk = computeBerAssessment(3500, 10000);
  assert.ok(berOk);
  assert.equal(berOk.ratioPercent, 35);
  assert.equal(berOk.isBeyondEconomicalRepair, false);

  // Fleet summary, dashboard waiting status, search indexing, and JSON backup round-trip
  const recWithHold = buildEngineeringRecord(
    {
      refNumber: 'GMAO-RPT-2026-888',
      machineId: 'm_elv06',
      type: 'corrective',
      date: '2026-11-25',
      title: 'Révision moteur pompe hydraulique',
      status: 'Réparation externe',
      downtime: '50h 00min',
      interventionDuration: '2h 00min',
      technician: DEFAULT_TECHNICIAN,
      summary: 'Sortie externe vers Atelier Electro-Nord.',
      rca: [],
      actions: 'Dépose et bon de sortie SORT-EXT-2026-001.',
      recommendations: 'Vérifier lignage au remontage.',
      customFields: [],
      subOrders: existing,
    },
    SEED_RECORDS
  );

  const machineMap = new Map(SEED_MACHINES.map((m) => [m.id, m]));
  const fleetSummary = computeFleetEn13306Summary([recWithHold], machineMap);
  assert.equal(fleetSummary.openHoldsCount, 1);
  assert.equal(fleetSummary.externalAssetsOutCount, 1);
  assert.equal(fleetSummary.totalActiveFormatted, '2h 00m');
  assert.equal(fleetSummary.totalExternalSubcontractFormatted, '48h 00m');

  // Dashboard counts 'Réparation externe' under waitingPartsCount (not operational)
  const dash = computeDashboardStats([SEED_MACHINES[0]], [recWithHold]);
  assert.equal(dash.waitingPartsCount, 1);
  assert.equal(dash.operationalMachinesCount, 0);

  // Search indexes subOrder code, serial number, and vendor name
  const searchFound = filterAndSortRecords([recWithHold], SEED_MACHINES, {
    machineId: 'ALL',
    family: 'ALL',
    type: 'ALL',
    status: 'ALL',
    month: 'ALL',
    searchQuery: 'SN-PUMP-991',
  });
  assert.equal(searchFound.length, 1);

  // Backup JSON export + import preserves subOrders intact
  const payload = buildBackupPayload(SEED_MACHINES, [recWithHold], [], INITIAL_SPARE_PARTS_CATALOGUE);
  const parsed = parseAndValidateBackupJson(JSON.stringify(payload));
  assert.equal(parsed.valid, true);
  if (parsed.valid) {
    assert.equal(parsed.records[0].subOrders?.length, 1);
    assert.equal(parsed.records[0].subOrders?.[0].code, 'SORT-EXT-2026-001');
    assert.equal(parsed.records[0].subOrders?.[0].assetSerialNumber, 'SN-PUMP-991');
  }
});

test('preventiveCalendarLogic evaluates time-based & meter-based PMs, builds 42-day Samsung Calendar matrix, and executes 1-tap completion', () => {
  const baseMachine = buildMachineRecord({
    normalizedCode: 'CMP-04',
    name: 'Compresseur Vis 30kW',
    family: 'Compresseur',
    zone: 'Utilités',
  });
  baseMachine.operatingHours = 1480;
  baseMachine.dailyOperatingHours = 10;
  const pmTimeOverdue = {
    id: 'pm_time_overdue',
    machineId: baseMachine.id,
    taskCode: 'PM-CMP04-01',
    bomNodeTag: 'CMP04-PWR-01',
    isoActivity: 'INS' as const,
    strategy: 'SYSTEMATIC' as const,
    title: 'Purge condensats & contrôle courroies',
    frequencyValue: 14,
    frequencyUnit: 'DAYS' as const,
    machineCondition: 'SHUTDOWN' as const,
    acceptanceCriteria: '0 fuite air',
    nextDueDate: '2026-11-18',
  };
  const pmMeterDue = {
    id: 'pm_meter_due',
    machineId: baseMachine.id,
    taskCode: 'PM-CMP04-02',
    bomNodeTag: 'CMP04-HYD-01',
    isoActivity: 'RPL' as const,
    strategy: 'SYSTEMATIC' as const,
    title: 'Remplacement séparateur huile 500h',
    frequencyValue: 500,
    frequencyUnit: 'HOURS' as const,
    machineCondition: 'SHUTDOWN' as const,
    acceptanceCriteria: 'Delta P < 0.8 bar',
    lastExecutedMeter: 1000,
  };
  baseMachine.pmPlans = [pmTimeOverdue, pmMeterDue];

  // Time-based overdue check
  const timeEval = evaluatePmPlanDueStatus(
    baseMachine,
    pmTimeOverdue,
    '2026-11-20'
  );
  assert.equal(timeEval.status, 'OVERDUE');
  assert.equal(timeEval.daysUntilDue, -2);

  // Meter-based check: 480 / 500 = 96% -> DUE_TODAY, 20h left / 10h/day = 2 days projected
  const meterEval = evaluatePmPlanDueStatus(
    baseMachine,
    pmMeterDue,
    '2026-11-20'
  );
  assert.equal(meterEval.isMeterBased, true);
  assert.equal(meterEval.meterUsagePercent, 96);
  assert.equal(meterEval.meterRemaining, 20);
  assert.equal(meterEval.status, 'DUE_TODAY');
  assert.equal(meterEval.dueDateIso, addDaysToIsoDate('2026-11-20', 2));

  // Fleet schedule & 42-day Monday-first calendar matrix
  const fleet = collectFleetPmSchedule([baseMachine], '2026-11-20');
  assert.equal(fleet.overdueCount, 1);
  assert.equal(fleet.dueTodayCount, 1);
  assert.equal(fleet.meterAlertCount, 1);

  const matrix = buildMonthlyCalendarMatrix(2026, 10, fleet.items, '2026-11-20'); // Nov 2026
  assert.equal(matrix.length, 42);
  const nov18 = matrix.find((c) => c.dateIso === '2026-11-18');
  assert.ok(nov18);
  assert.equal(nov18.overdueCount, 1);

  // 1-Tap PM completion advances nextDueDate / resets meter & generates real preventive record
  const completion = applyOneTapPmCompletion(
    baseMachine,
    pmMeterDue,
    '2026-11-20',
    SEED_RECORDS
  );
  assert.equal(completion.updatedPlan.lastExecutedDate, '2026-11-20');
  assert.equal(completion.updatedPlan.lastExecutedMeter, 1480);
  assert.equal(completion.generatedRecord.type, 'preventive');
  assert.equal(completion.generatedRecord.machineId, baseMachine.id);
  assert.ok(completion.generatedRecord.title.includes('PM-CMP04-02'));
});

test('correctiveCatalogLogic enforces uniqueness and creates custom ISO 14224 modes, causes, actions & EN 13306 procedures', () => {
  let state = getDefaultCorrectiveCatalogState();

  const addedMode = addFailureModeToCatalog(state, {
    code: 'BRK',
    label: 'Rupture mécanique arbre',
    category: 'MECANIQUE',
    defaultCriticality: 'A',
  });
  assert.equal(addedMode.ok, true);
  if (addedMode.ok) state = addedMode.state;

  // Duplicate code rejected
  const dupMode = addFailureModeToCatalog(state, {
    code: 'brk',
    label: 'Doublon',
    category: 'MECANIQUE',
    defaultCriticality: 'B',
  });
  assert.equal(dupMode.ok, false);

  const addedCause = addFailureCauseToCatalog(state, {
    code: 'FAT_M',
    label: 'Fatigue métal cyclique',
    linkedModes: ['BRK'],
  });
  assert.equal(addedCause.ok, true);
  if (addedCause.ok) state = addedCause.state;

  const addedAction = addMaintenanceActionToCatalog(state, {
    code: 'BAL',
    label: 'Équilibrage dynamique rotor',
  });
  assert.equal(addedAction.ok, true);
  if (addedAction.ok) state = addedAction.state;

  const addedProc = addPreventiveProcedureToCatalog(state, {
    assemblyCategory: 'Broche CNC',
    isoActivity: 'MON',
    strategy: 'CBM',
    title: 'Contrôle vibration & faux-rond broche',
    defaultFrequencyValue: 15,
    defaultFrequencyUnit: 'DAYS',
    machineCondition: 'RUNNING',
    acceptanceCriteria: 'Vrms < 1.8 mm/s',
    steps: ['Poser accéléromètre', 'Relever spectre FFT'],
  });
  assert.equal(addedProc.ok, true);
  if (addedProc.ok) {
    assert.equal(addedProc.created.steps.length, 2);
    assert.equal(addedProc.state.preventiveProcedures[0].id, addedProc.created.id);
  }
});

test('FR/AR translations dictionary has 100% key parity and non-empty strings', () => {
  const frKeys = Object.keys(TRANSLATIONS.fr) as Array<keyof typeof TRANSLATIONS.fr>;
  const arKeys = Object.keys(TRANSLATIONS.ar) as Array<keyof typeof TRANSLATIONS.ar>;
  assert.deepEqual(frKeys.sort(), arKeys.sort());
  for (const k of frKeys) {
    assert.ok(translate('fr', k).trim().length > 0, `Empty FR string for ${k}`);
    assert.ok(translate('ar', k).trim().length > 0, `Empty AR string for ${k}`);
  }
});

test('quickActionLogic guarantees unique action IDs, distinct per-action color identities, balanced tiers, and Wizard type themes', () => {
  assert.equal(QUICK_ACTION_DEFINITIONS.length, 8);
  const ids = new Set(QUICK_ACTION_DEFINITIONS.map((d) => d.id));
  const accents = new Set(QUICK_ACTION_DEFINITIONS.map((d) => d.tone.accentHex));
  assert.equal(ids.size, 8);
  assert.equal(accents.size, 8, 'Each quick action must have its own distinct accent color');

  assert.equal(getQuickActionsByTier('primary').length, 2);
  assert.equal(getQuickActionsByTier('catalog').length, 4);
  assert.equal(getQuickActionsByTier('utility').length, 2);

  const corrTheme = getWizardThemeByRecordType('corrective');
  const prevTheme = getWizardThemeByRecordType('preventive');
  const noteTheme = getWizardThemeByRecordType('note');
  assert.notEqual(corrTheme.badgeClass, prevTheme.badgeClass);
  assert.notEqual(prevTheme.badgeClass, noteTheme.badgeClass);
  assert.equal(corrTheme.labelKey, 'qaCorrective');
  assert.equal(prevTheme.labelKey, 'qaPreventive');
  assert.equal(noteTheme.labelKey, 'qaNote');
});

test('nativeHardware parses plain, prefixed, JSON, and deep-link URL QR machine payloads and exposes valid theme bar colors & haptic patterns', () => {
  assert.equal(extractMachineCodeFromQr('ELV-06'), 'ELV-06');
  assert.equal(extractMachineCodeFromQr('  prm-11  '), 'PRM-11');
  assert.equal(extractMachineCodeFromQr('GMAO:POI-04'), 'POI-04');
  assert.equal(extractMachineCodeFromQr('ASSET:ELV-06'), 'ELV-06');
  assert.equal(extractMachineCodeFromQr('{"code":"elv-06"}'), 'ELV-06');
  assert.equal(
    extractMachineCodeFromQr('https://factory.local/?machine=prm-11&tab=machines'),
    'PRM-11'
  );
  assert.equal(extractMachineCodeFromQr('/?code=POI-04'), 'POI-04');
  assert.equal(extractMachineCodeFromQr('   '), null);

  // Full machine fleet resolution
  const matchedPlain = parseMachineQrPayload('elv-06', SEED_MACHINES);
  assert.equal(matchedPlain?.code, 'ELV-06');

  const matchedPrefixed = parseMachineQrPayload('GMAO:PRM-11', SEED_MACHINES);
  assert.equal(matchedPrefixed?.code, 'PRM-11');

  const matchedUrl = parseMachineQrPayload(
    'https://gmao.plant.local/?machine=POI-04',
    SEED_MACHINES
  );
  assert.equal(matchedUrl?.code, 'POI-04');

  const matchedUnknown = parseMachineQrPayload('UNKNOWN-999', SEED_MACHINES);
  assert.equal(matchedUnknown, null);

  // Theme bar hex colors match One UI Light/Dark canvases
  assert.equal(THEME_BAR_COLORS.light, '#F2F4F7');
  assert.equal(THEME_BAR_COLORS.dark, '#09090B');

  // Haptics patterns non-empty and safe no-op in Node environment
  assert.ok(HAPTIC_PATTERNS.light.length > 0);
  assert.ok(HAPTIC_PATTERNS.success.length >= 3);
  assert.equal(triggerHaptic('success'), false);
});

test('notificationEngine synthesizes deterministic PM, eCl@ss stock, EN 13306 hold, reliability & PWA alerts with strict severity sorting and unread tracking', () => {
  const machine = buildMachineRecord({
    normalizedCode: 'CMP-09',
    name: 'Compresseur Principal 45kW',
    family: 'Compresseur',
  });
  machine.operatingHours = 1520;
  machine.dailyOperatingHours = 10;
  machine.pmPlans = [
    {
      id: 'pm_ov_1',
      machineId: machine.id,
      taskCode: 'PM-CMP09-01',
      bomNodeTag: 'CMP09-PWR-01',
      isoActivity: 'INS',
      strategy: 'SYSTEMATIC',
      title: 'Purge et contrôle courroie',
      frequencyValue: 30,
      frequencyUnit: 'DAYS',
      machineCondition: 'SHUTDOWN',
      acceptanceCriteria: 'Tension OK',
      nextDueDate: '2026-11-10',
    },
  ];

  const sparePartsWithRupture = INITIAL_SPARE_PARTS_CATALOGUE.map((p, idx) =>
    idx === 0 ? { ...p, stockQty: 0 } : idx === 1 ? { ...p, stockQty: p.reorderPoint } : p
  );

  const recWithHold = buildEngineeringRecord(
    {
      refNumber: 'GMAO-RPT-2026-990',
      machineId: machine.id,
      type: 'corrective',
      date: '2026-11-18',
      title: 'Attente bobinage moteur CMP-09',
      status: 'Réparation externe',
      downtime: '48h 00min',
      interventionDuration: '2h 00min',
      technician: DEFAULT_TECHNICIAN,
      summary: 'Moteur envoyé chez prestataire.',
      rca: [],
      actions: 'Dépose moteur.',
      recommendations: 'Contrôle isolement.',
      customFields: [],
      subOrders: [
        {
          id: 'so_notif_1',
          code: 'SORT-EXT-2026-009',
          holdReasonCode: 'HOLD-EXT-SUB',
          status: 'QC_PENDING',
          title: 'Rebobinage stator 45kW',
          vendorName: 'Bobinage Atlas',
          qcPassed: false,
        },
      ],
    },
    SEED_RECORDS
  );

  const notifications = buildFleetNotifications({
    machines: [machine],
    records: [recWithHold],
    spareParts: sparePartsWithRupture,
    todayIso: '2026-11-20',
    hasPwaUpdate: true,
    storagePersisted: false,
    isOnline: true,
    systemMessages: [
      {
        id: 'msg_test_1',
        title: 'Rapport sauvegardé',
        body: 'GMAO-RPT-2026-990 enregistré.',
        severity: 'success',
        timestampIso: '2026-11-20T09:00:00Z',
        metaCode: 'GMAO-RPT-2026-990',
      },
    ],
  });

  // Critical items (PM overdue + Stock rupture at 0) MUST appear before warning/info/success
  assert.ok(notifications.length >= 6);
  assert.equal(notifications[0].severity, 'critical');
  assert.equal(notifications.some((n) => n.category === 'pm' && n.severity === 'critical'), true);
  assert.equal(notifications.some((n) => n.category === 'stock' && n.severity === 'critical'), true);
  assert.equal(notifications.some((n) => n.category === 'hold' && n.metaCode === 'SORT-EXT-2026-009'), true);
  assert.equal(notifications.some((n) => n.action?.kind === 'apply_pwa_update'), true);
  assert.equal(notifications.some((n) => n.action?.kind === 'request_persist'), true);
  assert.equal(notifications.some((n) => n.id === 'msg_test_1'), true);

  // Unread & Dismiss filtering
  const emptySet = new Set<string>();
  const initialUnread = countUnreadNotifications(notifications, emptySet, emptySet);
  assert.equal(initialUnread, notifications.length);

  const readSet = new Set<string>([notifications[0].id]);
  assert.equal(countUnreadNotifications(notifications, readSet, emptySet), notifications.length - 1);

  // Dismissing a dismissible system message removes it from visible list & unread count
  const dismissSet = new Set<string>(['msg_test_1']);
  const visibleAll = filterNotificationsByTab(notifications, 'ALL', dismissSet);
  assert.equal(visibleAll.some((n) => n.id === 'msg_test_1'), false);

  // Critical non-dismissible items (PM overdue) remain visible even if mistakenly placed in dismissedIds
  const pmItem = notifications.find((n) => n.category === 'pm')!;
  assert.equal(pmItem.dismissible, false);
  const visibleWithPmDismiss = filterNotificationsByTab(
    notifications,
    'OPERATIONS',
    new Set([pmItem.id])
  );
  assert.equal(visibleWithPmDismiss.some((n) => n.id === pmItem.id), true);
});

test('industrialCognition Pillar 1: computeMachineHealthIndex yields transparent weighted scores and penalty factors', () => {
  const healthyMachine = buildMachineRecord({
    normalizedCode: 'NOM-01',
    name: 'Presse Nominale',
    family: 'Presse Mécanique',
    zone: 'Atelier A',
  });
  const healthyScore = computeMachineHealthIndex(healthyMachine, [], [], '2026-11-20');
  assert.equal(healthyScore.score, 100);
  assert.equal(healthyScore.band, 'OPTIMAL');
  assert.equal(healthyScore.reasons.length, 0);

  const degradedMachine = buildMachineRecord({
    normalizedCode: 'DEG-02',
    name: 'Chariot Dégradé',
    family: 'Chariot Élévateur',
    zone: 'Logistique',
  });
  degradedMachine.pmPlans = [
    {
      id: 'pm_deg_1',
      machineId: degradedMachine.id,
      taskCode: 'PM-DEG-01',
      bomNodeTag: 'DEG02-PWR-01',
      isoActivity: 'INS',
      strategy: 'SYSTEMATIC',
      title: 'Inspection puissance',
      frequencyValue: 15,
      frequencyUnit: 'DAYS',
      machineCondition: 'SHUTDOWN',
      acceptanceCriteria: 'OK',
      nextDueDate: '2026-11-10',
    },
  ];
  degradedMachine.bomNodes = [
    {
      id: 'bn_deg_1',
      tag: 'DEG02-PWR-01',
      machineId: degradedMachine.id,
      subSystem: 'SYS-PWR',
      name: 'Variateur Traction',
      category: 'Variateur',
      criticality: 'A',
      nameplateSpecs: {},
      subUnits: [],
      linkedSparePartSkus: [],
      failureCount: 3,
      cumulativeDowntimeMinutes: 240,
      source: 'TEMPLATE',
    },
  ];

  const badRecord = buildEngineeringRecord(
    {
      refNumber: 'GMAO-RPT-2026-501',
      machineId: degradedMachine.id,
      type: 'corrective',
      date: '2026-11-18',
      title: 'Panne variateur traction',
      status: 'En attente pièce',
      downtime: '12h 00min',
      interventionDuration: '2h 00min',
      technician: DEFAULT_TECHNICIAN,
      summary: 'Attente variateur.',
      rca: [],
      actions: 'Consignation.',
      recommendations: 'Surveiller.',
      customFields: [],
      subOrders: [
        {
          id: 'so_deg_1',
          code: 'PR-2026-099',
          holdReasonCode: 'HOLD-PDR',
          status: 'OPEN',
          title: 'Achat variateur',
        },
      ],
    },
    SEED_RECORDS
  );

  const pmSched = collectFleetPmSchedule([degradedMachine], '2026-11-20');
  const degradedReport = computeMachineHealthIndex(
    degradedMachine,
    [badRecord],
    pmSched.items,
    '2026-11-20'
  );

  // 100 - 20 (status) - 12 (1 overdue PM) - 8 (1 open hold) - 8 (1 recent CM) - 10 (Class A chronic) = 42
  assert.equal(degradedReport.score, 42);
  assert.equal(degradedReport.band, 'DEGRADED');
  assert.equal(degradedReport.reasons.length, 5);
  assert.equal(classifyHealthBand(35), 'CRITICAL');
  assert.equal(classifyHealthBand(75), 'WATCH');
});

test('industrialCognition Pillar 2: recallHistoricalDiagnostics ranks same machine/BOM/mode matches and verifies LIVE warehouse SKU stock', () => {
  const targetMachine = SEED_MACHINES[0]; // ELV-06
  const historicalRec = SEED_RECORDS.find((r) => r.machineId === targetMachine.id);
  assert.ok(historicalRec);

  const matches = recallHistoricalDiagnostics({
    machineId: targetMachine.id,
    machines: SEED_MACHINES,
    records: SEED_RECORDS,
    spareParts: INITIAL_SPARE_PARTS_CATALOGUE,
    bomNodeTag: historicalRec.rca[0]?.bomNodeTag,
    failureModeCode: historicalRec.rca[0]?.failureModeCode,
    titleQuery: historicalRec.title,
  });

  assert.ok(matches.length >= 1);
  assert.equal(matches[0].recordId, historicalRec.id);
  assert.ok(matches[0].matchScore >= 60);

  // Excluding current editing record must prevent self-match
  const excluded = recallHistoricalDiagnostics({
    machineId: targetMachine.id,
    machines: SEED_MACHINES,
    records: SEED_RECORDS,
    spareParts: INITIAL_SPARE_PARTS_CATALOGUE,
    bomNodeTag: historicalRec.rca[0]?.bomNodeTag,
    failureModeCode: historicalRec.rca[0]?.failureModeCode,
    excludeRecordId: historicalRec.id,
  });
  assert.equal(
    excluded.some((m) => m.recordId === historicalRec.id),
    false
  );
});

test('industrialCognition Pillar 3 & 4: detectPmStockConflicts, detectBadActors (accelerating MTBF), and computeFleetCognitionSummary', () => {
  const skuOut = INITIAL_SPARE_PARTS_CATALOGUE[0];
  const zeroStockCatalogue = INITIAL_SPARE_PARTS_CATALOGUE.map((sp, idx) =>
    idx === 0 ? { ...sp, stockQty: 0 } : sp
  );

  const machine = buildMachineRecord({
    normalizedCode: 'PRS-99',
    name: 'Presse Hydraulique 250T',
    family: 'Presse Hydraulique',
    zone: 'Emboutissage',
  });
  machine.bomNodes = [
    {
      id: 'bn_prs_1',
      tag: 'PRS99-HYD-P01',
      machineId: machine.id,
      subSystem: 'SYS-PWR',
      name: 'Pompe Hydraulique Principale',
      category: 'Pompe Hydraulique',
      criticality: 'A',
      nameplateSpecs: {},
      subUnits: [],
      linkedSparePartSkus: [skuOut.sku],
      failureCount: 3,
      cumulativeDowntimeMinutes: 420,
      source: 'TEMPLATE',
    },
  ];
  machine.pmPlans = [
    {
      id: 'pm_prs_1',
      machineId: machine.id,
      taskCode: 'PM-PRS99-01',
      bomNodeTag: 'PRS99-HYD-P01',
      isoActivity: 'RPL',
      strategy: 'SYSTEMATIC',
      title: 'Remplacement cartouche hydraulique',
      frequencyValue: 30,
      frequencyUnit: 'DAYS',
      machineCondition: 'SHUTDOWN',
      acceptanceCriteria: 'Pression 180 bar',
      nextDueDate: '2026-11-25', // 5 days from 2026-11-20 -> inside 14-day lookahead!
      linkedSparePartSku: skuOut.sku,
    },
  ];

  // 3 breakdowns with accelerating intervals: 40 days -> 12 days!
  const recs = ['2026-09-25', '2026-11-04', '2026-11-16'].map((dt, idx) =>
    buildEngineeringRecord(
      {
        refNumber: `GMAO-RPT-2026-60${idx}`,
        machineId: machine.id,
        type: 'corrective',
        date: dt,
        title: `Chute pression pompe #${idx + 1}`,
        status: 'Sous surveillance',
        downtime: '2h 30min',
        interventionDuration: '2h 00min',
        technician: DEFAULT_TECHNICIAN,
        summary: 'Cavitation pompe.',
        rca: [
          {
            id: `rca_ba_${idx}`,
            bomNodeTag: 'PRS99-HYD-P01',
            comp: 'Pompe Hydraulique',
            constat: 'Usure joint',
            impact: 'Arrêt presse',
            failureModeCode: 'ELK',
          },
        ],
        actions: 'Remplacement joint.',
        recommendations: 'Contrôle huile.',
        customFields: [],
      },
      SEED_RECORDS
    )
  );

  // Pillar 3: 14-day PM-to-Stock Rupture detected
  const conflicts = detectPmStockConflicts(
    [machine],
    zeroStockCatalogue,
    '2026-11-20',
    14
  );
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].severity, 'RUPTURE');
  assert.equal(conflicts[0].sku, skuOut.sku);
  assert.equal(conflicts[0].daysUntilDue, 5);

  // Pillar 4A: Accelerating Bad Actor detected with tightened CBM interval
  const badActors = detectBadActors([machine], recs);
  assert.equal(badActors.length, 1);
  assert.equal(badActors[0].bomNodeTag, 'PRS99-HYD-P01');
  assert.equal(badActors[0].isAccelerating, true);
  assert.equal(badActors[0].recommendedStrategy, 'CBM');
  assert.ok(badActors[0].mtbfDays !== null && badActors[0].mtbfDays <= 30);

  // Pillar 4B: Morning Shift Pulse escalates PM-to-Stock Rupture as Top Priority #1
  const pulse = computeFleetCognitionSummary(
    [machine],
    recs,
    zeroStockCatalogue,
    '2026-11-20'
  );
  assert.equal(pulse.topPriority.severity, 'critical');
  assert.equal(pulse.topPriority.badge, 'CONFLIT PM ↔ STOCK');
  assert.equal(pulse.topPriority.target.kind, 'spares');

  // NotificationEngine also surfaces the proactive PM-to-Stock conflict
  const notifs = buildFleetNotifications({
    machines: [machine],
    records: recs,
    spareParts: zeroStockCatalogue,
    todayIso: '2026-11-20',
  });
  assert.equal(
    notifs.some((n) => n.id.startsWith('pm_stock_') && n.severity === 'critical'),
    true
  );
});

test('bootPipeline FSM enforces monotonic progress, real telemetry formatting, and safe splash release', () => {
  const s0 = createInitialBootState();
  assert.equal(s0.stage, 'BOOT_INIT');
  assert.equal(s0.isComplete, false);
  assert.equal(s0.percent, 10);

  const s1 = advanceBootState(s0, 'STORAGE_OPEN', {
    elapsedMs: 12,
    backend: 'IndexedDB',
    storagePersisted: true,
  });
  assert.equal(s1.stage, 'STORAGE_OPEN');
  assert.equal(s1.percent, 32);
  assert.match(formatBootStageDetail('STORAGE_OPEN', s1), /IndexedDB.*Persistance protégée/);

  const s2 = advanceBootState(s1, 'DATA_HYDRATED', {
    elapsedMs: 28,
    metrics: { machineCount: 4, recordCount: 9, sparePartCount: 12, auditCount: 6 },
  });
  assert.equal(s2.percent, 62);
  assert.equal(
    formatBootStageDetail('DATA_HYDRATED', s2),
    '4 machines · 9 fiches · 12 SKUs'
  );

  // Attempting an out-of-order regression must never lower stage or percent
  const regressedAttempt = advanceBootState(s2, 'STORAGE_OPEN', { elapsedMs: 10 });
  assert.equal(regressedAttempt.stage, 'DATA_HYDRATED');
  assert.equal(regressedAttempt.percent, 62);
  assert.equal(regressedAttempt.totalElapsedMs, 28);

  const s3 = advanceBootState(s2, 'COGNITION_SYNC', {
    elapsedMs: 41,
    metrics: { bomNodeCount: 18, pmPlanCount: 11, fleetHealthScore: 82 },
  });
  assert.equal(
    formatBootStageDetail('COGNITION_SYNC', s3),
    '18 organes BOM · 11 gammes PM · Santé Parc 82/100'
  );

  const s4 = advanceBootState(s3, 'PWA_READY', {
    elapsedMs: 55,
    swReady: true,
  });
  assert.equal(s4.isComplete, true);
  assert.equal(s4.percent, 100);
  assert.equal(s4.completedStages.length, BOOT_STAGE_SEQUENCE.length);
  assert.match(formatBootStageDetail('PWA_READY', s4), /Mode Hors-Ligne actif \(55 ms\)/);

  // Splash release guard: waits for minDwellMs + all stages shown, unless maxSafetyMs triggers
  assert.equal(
    shouldReleaseSplash({
      isBootComplete: true,
      elapsedMs: 900,
      minDwellMs: 2250,
      maxSafetyMs: 4600,
      visualStageIndex: 4,
      totalStages: 5,
    }),
    false
  );
  assert.equal(
    shouldReleaseSplash({
      isBootComplete: true,
      elapsedMs: 2300,
      minDwellMs: 2250,
      maxSafetyMs: 4600,
      visualStageIndex: 4,
      totalStages: 5,
    }),
    true
  );
  assert.equal(
    shouldReleaseSplash({
      isBootComplete: false,
      elapsedMs: 4700,
      minDwellMs: 2250,
      maxSafetyMs: 4600,
      visualStageIndex: 1,
      totalStages: 5,
    }),
    true
  );
});

test('applyOneTapPmCompletion logs linked spare part SKU in rca when isoActivity is RPL', () => {
  const machine = ensureMachineBomAndPmInitialized(SEED_MACHINES[0], SEED_RECORDS);
  const rplPlan = buildCustomMachinePmPlan({
    machine,
    bomNodeTag: `${machine.code}-HYD-F01`,
    isoActivity: 'RPL',
    strategy: 'SYSTEMATIC',
    title: 'Remplacement filtre retour 10µm',
    frequencyValue: 90,
    frequencyUnit: 'DAYS',
    machineCondition: 'SHUTDOWN',
    acceptanceCriteria: 'Pression différentielle < 1.2 bar',
    linkedSparePartSku: '30-01-0001',
  });

  const { generatedRecord } = applyOneTapPmCompletion(
    machine,
    rplPlan,
    '2026-11-20',
    SEED_RECORDS
  );
  assert.equal(generatedRecord.rca.length, 1);
  assert.equal(generatedRecord.rca[0].sparePartSku, '30-01-0001');
  assert.equal(generatedRecord.rca[0].sparePartQty, 1);
  assert.equal(generatedRecord.rca[0].maintenanceActionCode, 'RPL');
  assert.match(generatedRecord.summary, /SKU 30-01-0001/);
});


test('engineeringCalculators: solveOhmLaw, solveThreePhaseMotor, solveHydraulics, solveTransmission, and convertIndustrialUnit enforce SI dimensional accuracy', () => {
  // 1. Ohm's Law: U=24V, I=3A -> R=8Ω, P=72W
  const ohmUI = solveOhmLaw({ U: 24, I: 3 });
  assert.equal(ohmUI.ok, true);
  if (ohmUI.ok) {
    assert.equal(ohmUI.result.R, 8);
    assert.equal(ohmUI.result.P, 72);
  }

  // Reject fewer than 2 positive parameters
  const ohmFail = solveOhmLaw({ U: 24 });
  assert.equal(ohmFail.ok, false);

  // 2. 3-Phase Motor: 15 kW at 400V, cosPhi=0.85, efficiency=90%
  const motor = solveThreePhaseMotor({
    mode: 'POWER_TO_CURRENT',
    voltageV: 400,
    powerKw: 15,
    cosPhi: 0.85,
    efficiencyPercent: 90,
  });
  assert.equal(motor.ok, true);
  if (motor.ok) {
    assert.ok(motor.result.currentA > 28 && motor.result.currentA < 29);
    assert.equal(motor.result.recommendedCableMm2, '6 mm² Cu');
  }

  // 3. Hydraulics: 180 bar, D=100mm, d=56mm, Q=40 L/min
  const hyd = solveHydraulics({
    pressureBar: 180,
    boreDiameterMm: 100,
    rodDiameterMm: 56,
    flowRateLpm: 40,
  });
  assert.equal(hyd.ok, true);
  if (hyd.ok) {
    assert.ok(hyd.result.pushForceKn > 141 && hyd.result.pushForceKn < 142);
    assert.ok(hyd.result.pullForceKn > 96 && hyd.result.pullForceKn < 98);
    assert.equal(hyd.result.hydraulicPowerKw, 12);
  }

  // Reject rod diameter >= bore diameter
  const hydInvalid = solveHydraulics({
    pressureBar: 180,
    boreDiameterMm: 80,
    rodDiameterMm: 85,
    flowRateLpm: 30,
  });
  assert.equal(hydInvalid.ok, false);

  // 4. Belt / Pulley Transmission: N1=1450 rpm, D1=120mm, D2=300mm, P=7.5kW -> ratio=2.5, N2=580 rpm
  const trans = solveTransmission({
    driverRpm: 1450,
    driverDiameterMm: 120,
    drivenDiameterMm: 300,
    powerKw: 7.5,
  });
  assert.equal(trans.ok, true);
  if (trans.ok) {
    assert.equal(trans.result.ratio, 2.5);
    assert.equal(trans.result.drivenRpm, 580);
  }

  // 5. Industrial unit conversion
  const convBar = convertIndustrialUnit(10, 'BAR_TO_PSI');
  assert.ok(convBar.outputValue > 145 && convBar.outputValue < 145.1);
});

test('profileAndZonesLogic & peerSyncProtocol validate PlantZones, work hours & overtime summary, RFC1918 LAN hosts, and peer packets', () => {
  // Signature formatting
  const sig = formatTechnicianSignature(DEFAULT_TECHNICIAN_PROFILE);
  assert.match(sig, /Youssef/);
  assert.match(sig, /TECH-204/);

  // Zone validation & duplicate rejection
  const validZone = validateZoneInput(
    {
      code: 'z-usin-05',
      name: 'Atelier Usinage CNC',
      building: 'Bâtiment C',
      floorOrBay: 'Travée 2',
      riskLevel: 'STANDARD',
      responsible: 'M. Karim',
    },
    SEED_ZONES
  );
  assert.equal(validZone.valid, true);
  if (validZone.valid) {
    const built = buildPlantZone(validZone.normalizedCode, {
      code: validZone.normalizedCode,
      name: 'Atelier Usinage CNC',
      building: 'Bâtiment C',
      floorOrBay: 'Travée 2',
      riskLevel: 'STANDARD',
      responsible: 'M. Karim',
    });
    assert.equal(built.code, 'Z-USIN-05');
  }

  // Count machines in seed zone
  const countHyd = countMachinesInZone(SEED_ZONES[1], SEED_MACHINES);
  assert.ok(countHyd >= 1);

  // Work hours & overtime summary
  const summary = computeWorkHoursSummary(
    SEED_WORK_LOGS,
    SEED_RECORDS,
    DEFAULT_TECHNICIAN_PROFILE,
    '2026-11'
  );
  assert.equal(summary.totalDaysWorked, SEED_WORK_LOGS.length);
  assert.ok(summary.totalRegularHours >= 30);
  assert.ok(summary.totalOvertimeHours >= 5);
  assert.ok(summary.gmaoInterventionHours > 0);

  // Filter field knowledge notes
  const lotoNotes = filterTechKnowledgeNotes(SEED_TECH_NOTES, 'SECURITE_LOTO', 'LOTO');
  assert.ok(lotoNotes.length >= 1);

  // RFC1918 private LAN host validation
  assert.equal(isPrivateLanHost('192.168.1.50'), true);
  assert.equal(isPrivateLanHost('10.0.4.12'), true);
  assert.equal(isPrivateLanHost('172.20.1.9'), true);
  assert.equal(isPrivateLanHost('gmao-master.local'), true);
  assert.equal(isPrivateLanHost('8.8.8.8'), false);
  assert.equal(isPrivateLanHost('https://evil.example.com'), false);
  assert.equal(isPrivateLanHost(undefined), false);
  assert.equal(isPrivateLanHost(''), false);

  // Peer Sync Packet v1 build & parse round-trip
  const packet = buildPeerSyncPacket({
    profile: DEFAULT_TECHNICIAN_PROFILE,
    kind: 'TECH_ALERT',
    title: 'Alerte Echauffement Redresseur ELV-06',
    message: 'Vérifier pont de diodes et ventilateur 24V.',
    urgency: 'CRITICAL',
    zoneCode: 'Z-LOG-01',
    machines: [SEED_MACHINES[0]],
    records: [SEED_RECORDS[0]],
    techNotes: [SEED_TECH_NOTES[0]],
  });
  const parsed = parseAndValidatePeerSyncPacket(JSON.stringify(packet));
  assert.equal(parsed.valid, true);
  if (parsed.valid) {
    assert.equal(parsed.packet.schema, 'GMAO_LAN_PEER_V1');
    assert.equal(parsed.packet.urgency, 'CRITICAL');
    assert.equal(parsed.packet.machines?.length, 1);
  }

  // Zero fake peer colleagues in default sync config
  assert.equal(DEFAULT_LOCAL_SYNC_CONFIG.trustedPeers.length, 0);
  assert.equal(DEFAULT_LOCAL_SYNC_CONFIG.syncChannelCode, 'CIOB-ATELIER-01');
  assert.equal(DEFAULT_LOCAL_SYNC_CONFIG.autoMergeIncomingPackets, true);

  // Sync channel normalization & packet object validation
  assert.equal(normalizeSyncChannelCode('  atelier zone b! '), 'ATELIER-ZONE-B');
  assert.equal(normalizeSyncChannelCode('ab'), 'CIOB-ATELIER-01');
  assert.equal(validatePeerSyncPacketObject(packet).valid, true);
  assert.equal(validatePeerSyncPacketObject({ schema: 'EVIL' }).valid, false);

  // Invalid motor / transmission calculator inputs yield explicit error messages
  const invalidMotor = solveThreePhaseMotor({
    mode: 'KW_TO_A',
    voltageV: 0,
    powerKw: 11,
    efficiencyPercent: 90,
  });
  assert.equal(invalidMotor.ok, false);
  const invalidTrans = solveTransmission({
    driverRpm: 0,
    driverDiameterMm: 100,
    drivenDiameterMm: 200,
  });
  assert.equal(invalidTrans.ok, false);
});
