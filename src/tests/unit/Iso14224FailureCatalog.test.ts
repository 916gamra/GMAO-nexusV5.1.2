import { describe, it, expect, beforeEach } from 'vitest';
import {
  EMPTY_ISO14224_CUSTOM_CODES,
  ISO14224_ACTIONS,
  ISO14224_CAUSES,
  ISO14224_MODES,
  ISO14224_SUBSYSTEMS,
  canManageIso14224CustomCodes,
  getFilteredFailureModes,
  getMergedIso14224Catalog,
  getSuggestedActionsForCause,
  getSuggestedCausesForMode,
  resolveComponentFmeaProfile,
  resolveIso14224Labels,
  validateAndCreateCustomIsoCode,
} from '../../domain/corrective/iso14224FailureCatalog';
import { CorrectiveCalculationService } from '../../domain/corrective/services/CorrectiveCalculationService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import { DataGateway } from '../../application/DataGateway';
import { useGmaoStore } from '../../store/useGmaoStore';
import { ALLOWED_ENTITIES, OBJECT_ENTITY_SET } from '../../server/types';
import {
  ADMIN_ONLY_ENTITIES,
  canRoleMutateEntity,
} from '../../core/security/serverRbacPolicy';
import { serverSyncService } from '../../services/serverSyncService';

describe('Wave 1 — ISO 14224 4-Axis Failure Coding, FMEA Cascading & Root Cause Pareto', () => {
  beforeEach(async () => {
    await DataGateway.clearAllForRealFactory(useGmaoStore.getState());
  });

  it('1) exposes standard immutable ISO 14224 catalogs (Subsystems, Modes, Causes, Actions)', () => {
    expect(ISO14224_SUBSYSTEMS.map((s) => s.code)).toEqual([
      'SYS-CTRL',
      'SYS-PWR',
      'SYS-MECH',
      'SYS-UTIL',
    ]);
    expect(ISO14224_MODES.some((m) => m.code === 'OVH')).toBe(true);
    expect(ISO14224_MODES.some((m) => m.code === 'LEK')).toBe(true);
    expect(ISO14224_CAUSES.some((c) => c.code === 'LUB')).toBe(true);
    expect(ISO14224_CAUSES.some((c) => c.code === 'WEA')).toBe(true);
    expect(ISO14224_ACTIONS.some((a) => a.code === 'RPL')).toBe(true);
  });

  it('2) filters FMEA failure modes by component type (Motor Electric excludes hydraulic LEK/AIR; Hydraulic Pump prioritizes LEK/ELP)', () => {
    const motorProfile = resolveComponentFmeaProfile({
      componentName: 'Moteur Électrique Principal 15kW',
      typePanne: 'E',
    });
    expect(motorProfile.code).toBe('MOTOR_ELECTRIC');
    expect(motorProfile.defaultSubsystem).toBe('SYS-PWR');

    const motorModes = getFilteredFailureModes(motorProfile.code);
    const motorModeCodes = motorModes.suggested.map((m) => m.code);
    expect(motorModeCodes).toContain('OVH');
    expect(motorModeCodes).toContain('VIB');
    expect(motorModeCodes).toContain('ELI');
    expect(motorModeCodes).not.toContain('LEK');
    expect(motorModeCodes).not.toContain('AIR');

    const pumpProfile = resolveComponentFmeaProfile({
      componentName: 'Pompe Hydraulique Haute Pression',
      typePanne: 'H',
    });
    expect(pumpProfile.code).toBe('HYDRAULIC_PUMP');
    expect(pumpProfile.defaultSubsystem).toBe('SYS-UTIL');

    const pumpModes = getFilteredFailureModes(pumpProfile.code);
    const pumpModeCodes = pumpModes.suggested.map((m) => m.code);
    expect(pumpModeCodes[0]).toBe('LEK');
    expect(pumpModeCodes).toContain('ELP');
    expect(pumpModeCodes).not.toContain('ELI');
  });

  it('3) cascades Mode -> suggested Causes and Cause -> suggested Actions', () => {
    const causesForOvh = getSuggestedCausesForMode('OVH');
    expect(causesForOvh.suggested.map((c) => c.code).slice(0, 3)).toEqual(['LUB', 'OVL', 'ENV']);
    expect(causesForOvh.all.length).toBe(ISO14224_CAUSES.length);

    const actionsForLub = getSuggestedActionsForCause('LUB');
    expect(actionsForLub.suggested.map((a) => a.code).slice(0, 3)).toEqual(['LUB', 'CLN', 'RPL']);
    expect(actionsForLub.all.length).toBe(ISO14224_ACTIONS.length);
  });

  it('4) enforces strict RBAC (ADMIN & RESPONSABLE_MAINTENANCE only) on custom ISO code creation both client-side and server-side', () => {
    expect(canManageIso14224CustomCodes('ADMIN')).toBe(true);
    expect(canManageIso14224CustomCodes('RESPONSABLE_MAINTENANCE')).toBe(true);
    expect(canManageIso14224CustomCodes('TECHNICIEN')).toBe(false);
    expect(canManageIso14224CustomCodes('OPERATEUR')).toBe(false);
    expect(canManageIso14224CustomCodes('RESPONSABLE_MAGASIN')).toBe(false);
    expect(canManageIso14224CustomCodes('VIEWER')).toBe(false);
    expect(canManageIso14224CustomCodes('')).toBe(false);

    // Server RBAC policy alignment
    expect(ALLOWED_ENTITIES).toContain('iso14224CustomCodes');
    expect(OBJECT_ENTITY_SET.has('iso14224CustomCodes')).toBe(true);
    expect(ADMIN_ONLY_ENTITIES.has('iso14224CustomCodes')).toBe(true);
    expect(canRoleMutateEntity('ADMIN', 'iso14224CustomCodes', 'POST').allowed).toBe(true);
    expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'iso14224CustomCodes', 'POST').allowed).toBe(true);
    expect(canRoleMutateEntity('TECHNICIEN', 'iso14224CustomCodes', 'POST').allowed).toBe(false);
    expect(canRoleMutateEntity('OPERATEUR', 'iso14224CustomCodes', 'POST').allowed).toBe(false);
    expect(canRoleMutateEntity('VIEWER', 'iso14224CustomCodes', 'POST').allowed).toBe(false);

    // Rejects technician attempt in store action
    const denied = useGmaoStore.getState().handleAddIso14224CustomCode({
      category: 'mode',
      code: 'CAVIT',
      label: 'Cavitation pompe',
      actorRole: 'TECHNICIEN',
    });
    expect(denied.ok).toBe(false);
    expect(useGmaoStore.getState().iso14224CustomCodes.modes).toHaveLength(0);

    // Rejects invalid code format or duplicate standard code even as ADMIN
    const invalidCode = validateAndCreateCustomIsoCode(
      { category: 'mode', code: '!', label: 'Invalide', actorRole: 'ADMIN' },
      EMPTY_ISO14224_CUSTOM_CODES
    );
    expect(invalidCode.ok).toBe(false);

    const dupCode = validateAndCreateCustomIsoCode(
      { category: 'mode', code: 'OVH', label: 'Doublon surchauffe', actorRole: 'ADMIN' },
      EMPTY_ISO14224_CUSTOM_CODES
    );
    expect(dupCode.ok).toBe(false);
  });

  it('5) persists custom ISO 14224 codes in STORAGE_KEYS.ISO14224_CUSTOM_CODES, emits audit event, syncs payload, and wipes cleanly on clearAllForRealFactory', async () => {
    const added = useGmaoStore.getState().handleAddIso14224CustomCode({
      category: 'cause',
      code: 'CAVIT',
      label: 'Cavitation aspiration pompe',
      actorRole: 'RESPONSABLE_MAINTENANCE',
      actorName: 'Chef Maintenance',
    });
    expect(added.ok).toBe(true);

    // Persisted in canonical storage key
    const persisted = storageService.getItem(STORAGE_KEYS.ISO14224_CUSTOM_CODES) as any;
    expect(persisted?.causes).toHaveLength(1);
    expect(persisted.causes[0].code).toBe('CAVIT');

    // Merged into catalog & label resolution
    const merged = getMergedIso14224Catalog(useGmaoStore.getState().iso14224CustomCodes);
    expect(merged.causes.some((c) => c.code === 'CAVIT' && c.isCustom === true)).toBe(true);
    const labels = resolveIso14224Labels(
      { failure_cause_code: 'CAVIT' },
      useGmaoStore.getState().iso14224CustomCodes
    );
    expect(labels.causeLabel).toBe('Cavitation aspiration pompe');

    // Audit trail logged
    const auditEvents = useGmaoStore.getState().auditEvents || [];
    expect(
      auditEvents.some(
        (e) =>
          e.actionType === 'ISO14224_CUSTOM_CODE_ADDED' && e.entityId === 'CAUSE:CAVIT'
      )
    ).toBe(true);

    // Present in serverSyncService.buildLocalPayload
    const payload = serverSyncService.buildLocalPayload(useGmaoStore.getState());
    expect((payload.iso14224CustomCodes as any)?.causes).toHaveLength(1);

    // Zero residue after clearAllForRealFactory
    await DataGateway.clearAllForRealFactory(useGmaoStore.getState());
    expect(useGmaoStore.getState().iso14224CustomCodes).toEqual({
      modes: [],
      causes: [],
      actions: [],
    });
    const afterWipe = storageService.getItem(STORAGE_KEYS.ISO14224_CUSTOM_CODES) as any;
    expect(afterWipe).toEqual({ modes: [], causes: [], actions: [] });
  });

  it('6) computes ISO 14224 Root Cause Pareto accurately, excludes unapproved/rejected claims, and reports uncoded legacy records without corrupting percentages', () => {
    const interventions = [
      // 3 official LUB (180 min total)
      { id: 'BT-1', statut: 'CLOTURE', failure_cause_code: 'LUB', temps_arret_minutes: 60 },
      { id: 'BT-2', statut: 'CLOTURE', failure_cause_code: 'LUB', temps_arret_minutes: 90 },
      { id: 'BT-3', statut: 'CLOTURE', failure_cause_code: 'LUB', temps_arret_minutes: 30 },
      // 1 official WEA (120 min)
      { id: 'BT-4', statut: 'CLOTURE', failure_cause_code: 'WEA', temps_arret_minutes: 120 },
      // 1 official OVL (30 min)
      { id: 'BT-5', statut: 'CLOTURE', failure_cause_code: 'OVL', temps_arret_minutes: 30 },
      // 2 legacy uncoded official records (must NOT distort percentages of coded records)
      { id: 'BT-OLD-1', statut: 'CLOTURE', anomalie: 'Ancienne panne sans code', temps_arret_minutes: 200 },
      { id: 'BT-OLD-2', statut: 'EN_COURS', anomalie: 'En cours sans code', temps_arret_minutes: 45 },
      // 3 unapproved / rejected / cancelled claims (must be completely excluded)
      {
        id: 'BT-PEND',
        statut: 'EN_ATTENTE_VALIDATION',
        validation_status: 'PENDING_VALIDATION',
        failure_cause_code: 'ELE',
        temps_arret_minutes: 500,
      },
      {
        id: 'BT-REJ',
        statut: 'CLOTURE',
        validation_status: 'REJECTED',
        failure_cause_code: 'OPR',
        temps_arret_minutes: 300,
      },
      {
        id: 'BT-CAN',
        statut: 'ANNULE',
        failure_cause_code: 'ENV',
        temps_arret_minutes: 100,
      },
    ];

    const pareto = CorrectiveCalculationService.computeIso14224RootCausePareto(interventions);

    expect(pareto.totalOfficialCount).toBe(7); // 5 coded + 2 legacy uncoded
    expect(pareto.codedCount).toBe(5);
    expect(pareto.uncodedCount).toBe(2);
    expect(pareto.coveragePct).toBe(71.4); // 5 / 7 * 100
    expect(pareto.items).toHaveLength(3);

    // Denominator is strictly codedCount = 5 (NOT 7)
    expect(pareto.items[0]).toMatchObject({
      code: 'LUB',
      count: 3,
      downtimeMinutes: 180,
      downtimeHours: 3,
      percentage: 60,
      cumulativePercentage: 60,
      isPareto80: true,
    });
    expect(pareto.items[1]).toMatchObject({
      code: 'WEA',
      count: 1,
      downtimeMinutes: 120,
      percentage: 20,
      cumulativePercentage: 80,
      isPareto80: true,
    });
    expect(pareto.items[2]).toMatchObject({
      code: 'OVL',
      count: 1,
      downtimeMinutes: 30,
      percentage: 20,
      cumulativePercentage: 100,
      isPareto80: false,
    });

    // Unapproved causes must never appear
    expect(pareto.items.some((i) => ['ELE', 'OPR', 'ENV'].includes(i.code))).toBe(false);
  });

  it('7) preserves 100% backward compatibility with legacy interventions lacking ISO 14224 fields', () => {
    const legacyList = [
      { id: 'LEG-1', code_machine: 'M-01', statut: 'CLOTURE', anomalie: 'Fuite', temps_arret_minutes: 40 },
      { id: 'LEG-2', code_machine: 'M-02', statut: 'CLOTURE', anomalie: 'Bruit', temps_arret_minutes: 20 },
    ];
    const pareto = CorrectiveCalculationService.computeIso14224RootCausePareto(legacyList);
    expect(pareto.items).toEqual([]);
    expect(pareto.codedCount).toBe(0);
    expect(pareto.uncodedCount).toBe(2);
    expect(pareto.totalOfficialCount).toBe(2);
    expect(pareto.coveragePct).toBe(0);

    // Store DI creation & update work with and without ISO fields
    const diLegacy = useGmaoStore.getState().handleAddDemandeIntervention({
      code_machine: 'M-01',
      type_panne: 'M',
      anomalie: 'Bruit palier',
      actorRole: 'ADMIN',
    });
    expect(diLegacy).toBeTruthy();
    expect(diLegacy.failure_mode_code).toBeUndefined();

    const diCoded = useGmaoStore.getState().handleAddDemandeIntervention({
      code_machine: 'M-01',
      type_panne: 'E',
      anomalie: 'Surchauffe moteur',
      subsystem_code: 'SYS-PWR',
      failure_mode_code: 'OVH',
      failure_cause_code: 'LUB',
      maintenance_action_code: 'LUB',
      actorRole: 'ADMIN',
    });
    expect(diCoded.subsystem_code).toBe('SYS-PWR');
    expect(diCoded.failure_mode_code).toBe('OVH');
    expect(diCoded.failure_cause_code).toBe('LUB');
    expect(diCoded.maintenance_action_code).toBe('LUB');
  });

  it('8) round-trips iso14224CustomCodes in LOCAL_FOLDER_SSOT (config/system_flags.json) and populates Root Cause Pareto in Demo Data', async () => {
    const { serializeLiveStateToFolderFiles, hydrateLiveStateFromFolderFiles } = await import(
      '../../application/folderStore/folderDataSerializer'
    );
    const { getFolderFilesForStorageKey } = await import(
      '../../application/folderStore/folderStructure'
    );

    // 1. Verify STORAGE_KEYS.ISO14224_CUSTOM_CODES maps to config/system_flags.json
    const mappedSpecs = getFolderFilesForStorageKey(STORAGE_KEYS.ISO14224_CUSTOM_CODES);
    expect(mappedSpecs.map((s) => s.path)).toContain('config/system_flags.json');

    // 2. Add a custom ISO code and serialize live state to folder files
    useGmaoStore.getState().handleAddIso14224CustomCode({
      category: 'mode',
      code: 'ARC_EL',
      label: 'Amorçage arc électrique bornier',
      actorRole: 'ADMIN',
      actorName: 'Admin',
    });

    const folderEntries = serializeLiveStateToFolderFiles();
    const fileMap = new Map<string, string>();
    for (const entry of folderEntries) {
      if (!entry.isDirectory && typeof entry.content === 'string') {
        fileMap.set(entry.path, entry.content);
      }
    }

    const systemFlagsRaw = fileMap.get('config/system_flags.json');
    expect(systemFlagsRaw).toBeDefined();
    const parsedFlags = JSON.parse(systemFlagsRaw!);
    expect(parsedFlags.iso14224CustomCodes?.modes).toHaveLength(1);
    expect(parsedFlags.iso14224CustomCodes.modes[0].code).toBe('ARC_EL');

    // 3. Wipe factory state and hydrate back from folder files
    await DataGateway.clearAllForRealFactory(useGmaoStore.getState());
    expect(useGmaoStore.getState().iso14224CustomCodes.modes).toHaveLength(0);

    const report = hydrateLiveStateFromFolderFiles(fileMap);
    expect(report.success).toBe(true);
    expect(useGmaoStore.getState().iso14224CustomCodes.modes).toHaveLength(1);
    expect(useGmaoStore.getState().iso14224CustomCodes.modes[0].code).toBe('ARC_EL');

    // 4. Verify Demo Data loads pre-coded ISO 14224 corrective interventions for immediate Pareto display
    DataGateway.loadDemoData(useGmaoStore.getState());
    const demoInterventions = useGmaoStore.getState().correctiveInterventions;
    const demoPareto =
      CorrectiveCalculationService.computeIso14224RootCausePareto(demoInterventions);
    expect(demoPareto.codedCount).toBeGreaterThanOrEqual(9);
    expect(demoPareto.uncodedCount).toBeGreaterThanOrEqual(1);
    expect(demoPareto.items.length).toBeGreaterThanOrEqual(4);
  });
});

