import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { APP_VERSION, APP_RELEASE_TAG } from '../../config/appVersion';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { DataGateway } from '../../application/DataGateway';
import { useGmaoStore } from '../../store/useGmaoStore';
import { AuthService } from '../../core/security/AuthService';
import { ROLES } from '../../core/security/Roles';
import { validateLicenseKeyPolicy } from '../../core/security/LicenseGateService';
import { evaluateServerApiTokenGuard } from '../../core/security/serverRbacPolicy';
import { StockCalculationService } from '../../domain/pdr/services/StockCalculationService';
import { collectZoneDeleteDependencies } from '../../domain/referentiel/zoneDeleteDependencies';
import { buildStorageAuthoritySummary } from '../../application/services/settings/storageAuthorityStatus';
import {
  WORKSPACE_PRESET_DEFINITIONS,
  canLaunchSoloFieldLedger,
} from '../../core/workspace/workspaceProfile';
import { resolveMobileQrNavigationAction } from '../../core/shell/mobileQrNavigation';
import {
  computeExecutiveMaintenanceSummary,
  computeMachineHealthSummary,
  computeDashboardActivityMix,
  computeStockComplianceRate,
} from '../../core/domain/DashboardEngine';
import InterventionReportModal, {
  buildInitialReportFields,
} from '../../presentation/pages/corrective/components/InterventionReportModal';
import { AutoBackupService } from '../../core/backup/AutoBackupService';
import { BackupService } from '../../utils/BackupService';
import { useSettingsDataLifecycle } from '../../presentation/pages/settings/hooks/useSettingsDataLifecycle';
import { useAppEntityActions } from '../../hooks/useAppEntityActions';

const LICENSE_KEY = 'NX-G10REL-2027-9090';
const ADMIN_PASS = 'Admin_G10_Release_2027!';
const TECH_PASS = 'Tech_G10_Release_2027!';

function renderHookNoJsx<T>(useFn: () => T): { current: () => T; unmount: () => void } {
  let latest!: T;
  function Harness() {
    latest = useFn();
    return null;
  }
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  React.act(() => {
    root.render(React.createElement(Harness));
  });
  return {
    current: () => latest,
    unmount: () => {
      React.act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function collectProductionTsFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name === 'node_modules' ||
        entry.name === 'dist' ||
        entry.name === '__tests__' ||
        entry.name === 'tests'
      ) {
        continue;
      }
      collectProductionTsFiles(full, acc);
    } else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !/\.(test|spec)\.(ts|tsx)$/.test(entry.name)
    ) {
      acc.push(full);
    }
  }
  return acc;
}

describe('G10 Final Release & Plant Commissioning Gate', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  // ---------------------------------------------------------------------------
  // A) Release Integrity, Secrets Hygiene & Production Guards
  // ---------------------------------------------------------------------------
  describe('A) Release integrity & production security guards', () => {
    it('keeps version strings aligned across package.json, solo-field-ledger, appVersion.ts, and metadata.json', () => {
      const rootDir = process.cwd();
      const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
      const soloPkg = JSON.parse(
        fs.readFileSync(path.join(rootDir, 'solo-field-ledger/package.json'), 'utf8')
      );
      const metadata = JSON.parse(fs.readFileSync(path.join(rootDir, 'metadata.json'), 'utf8'));

      expect(rootPkg.version).toBe(APP_VERSION);
      expect(soloPkg.version).toBe(APP_VERSION);
      expect(metadata.name).toBe(APP_RELEASE_TAG);
      expect(APP_RELEASE_TAG).toContain(APP_VERSION);

      // G10-L1: ensure no dead script points to deleted npmscan-check.mjs
      expect(rootPkg.scripts?.['security:supply-chain']).toBeUndefined();
    });

    it('contains zero real secrets in .env.example and rejects weak tokens & weak license keys in production', () => {
      const envExample = fs.readFileSync(path.join(process.cwd(), '.env.example'), 'utf8');
      expect(envExample).toContain('GMAO_API_TOKEN');
      expect(envExample).toContain('GMAO_SESSION_SECRET');
      expect(envExample).not.toMatch(/BEGIN PRIVATE KEY|AIza[0-9A-Za-z_-]{20}|sk-[A-Za-z0-9]{20}/);

      // Production server API token guard must refuse weak/empty tokens fail-closed
      const weakGuard = evaluateServerApiTokenGuard({
        method: 'POST',
        providedToken: '1234',
        expectedToken: '1234',
        isProduction: true,
      });
      expect(weakGuard.allowed).toBe(false);
      expect(weakGuard.statusCode).toBe(401);

      const missingGuard = evaluateServerApiTokenGuard({
        method: 'POST',
        providedToken: '',
        expectedToken: '',
        isProduction: true,
      });
      expect(missingGuard.allowed).toBe(false);
      expect(missingGuard.statusCode).toBe(401);

      const strongToken = 'NexusFactoryProdToken_2027_Xy9zQ1mN';
      const strongGuard = evaluateServerApiTokenGuard({
        method: 'POST',
        providedToken: strongToken,
        expectedToken: strongToken,
        isProduction: true,
      });
      expect(strongGuard.allowed).toBe(true);

      // Commercial license key policy must reject weak defaults & stored cryptographic hashes
      expect(() => validateLicenseKeyPolicy('123456')).toThrow();
      expect(() => validateLicenseKeyPolicy('admin')).toThrow();
      expect(() => validateLicenseKeyPolicy('000000')).toThrow();
      expect(() => validateLicenseKeyPolicy('pbkdf2:v1:210000:abcd:ef01')).toThrow();
      expect(() => validateLicenseKeyPolicy('a'.repeat(64))).toThrow();
      expect(validateLicenseKeyPolicy(LICENSE_KEY)).toBe(LICENSE_KEY);
    });
  });

  // ---------------------------------------------------------------------------
  // B) Empty Factory -> First Real Data & SSOT Clarity
  // ---------------------------------------------------------------------------
  describe('B) Empty factory -> first real data & SSOT authority truth', () => {
    it('clears to 0 core records and supports first real factory setup without demo seed', async () => {
      await DataGateway.clearAllForRealFactory();

      expect(localStorage.getItem(STORAGE_KEYS.START_MODE)).toBe('empty');
      expect(localStorage.getItem(STORAGE_KEYS.DEMO_MODE)).toBe('false');
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.ZONES) || '[]')).toHaveLength(0);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.MACHINES) || '[]')).toHaveLength(0);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.RAW_STOCK) || '[]')).toHaveLength(0);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.MOUVEMENTS) || '[]')).toHaveLength(0);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.TECHNICIANS) || '[]')).toHaveLength(0);

      // Create first real factory entities (Zone + Active Machine + Stock + Technician)
      const store = useGmaoStore.getState();
      store.setZones([{ id: 'Z-ATELIER-1', id_zone: 'Z-ATELIER-1', nom: 'Atelier Production 1' } as any]);
      store.setMachines([
        {
          id: 'MCH-01',
          id_machine_registered: 'MCH-01',
          code: 'MCH-01',
          designation: 'Presse Hydraulique 100T',
          id_zone_default: 'Z-ATELIER-1',
          status: 'ACTIVE',
        } as any,
      ]);
      store.setRawStock([
        {
          id: 'STK-01',
          ref: 'RLT-6205-2RS',
          designation: 'Roulement SKF 6205-2RS',
          stockInitial: 10,
          seuilAlerte: 3,
          prixUnitaire: 120,
        } as any,
      ]);
      store.setTechnicians([
        {
          id: 'TECH-REAL-1',
          id_technician: 'TECH-REAL-1',
          code: 'T-001',
          nom: 'Karim Mansouri',
          specialite: 'Mécanique',
          is_active: true,
        } as any,
      ]);

      const nextStore = useGmaoStore.getState();
      expect(nextStore.zones).toHaveLength(1);
      expect(nextStore.machines).toHaveLength(1);
      expect(nextStore.rawStock).toHaveLength(1);
      expect(nextStore.technicians).toHaveLength(1);
      expect(localStorage.getItem(STORAGE_KEYS.DEMO_MODE)).toBe('false');

      const calculated = StockCalculationService.calculateAllStocks(nextStore.rawStock, [
        { id: 'MV-1', ref: 'RLT-6205-2RS', type: 'ENTREE', quantite: 5 } as any,
        { id: 'MV-2', ref: 'RLT-6205-2RS', type: 'SORTIE', quantite: 3 } as any,
      ]);
      expect(calculated[0].stockActuel).toBe(12);
    });

    it('reports truthful active write authority in StorageAuthorityClarityCard summary', () => {
      const offlineSummary = buildStorageAuthoritySummary({
        hostOnline: false,
        hostVersion: null,
        hostConnectedClients: 0,
        hostPrimaryIp: null,
        nodeMode: 'LAN_CLIENT',
        lastSyncAt: null,
        lastSyncStatus: 'IDLE',
        hasUnresolvedConflict: false,
        browserEngine: 'indexeddb-primary',
        browserPersisted: true,
        browserFailedKeysCount: 0,
        pendingSyncQueueCount: 0,
        folderConnected: false,
        folderLabel: null,
        folderDirtyFilesCount: 0,
        folderLastSyncAt: null,
        linkedExcelFileName: null,
        auditEventsCount: 0,
      });
      expect(
        offlineSummary.layers.filter((l) => l.isPrimaryWriter).map((l) => l.id)
      ).toEqual(['browser_datagateway']);

      const lanSummary = buildStorageAuthoritySummary({
        hostOnline: true,
        hostVersion: 42,
        hostConnectedClients: 2,
        hostPrimaryIp: '192.168.1.50',
        nodeMode: 'HOST',
        lastSyncAt: '2027-01-02T10:00:00.000Z',
        lastSyncStatus: 'SUCCESS',
        hasUnresolvedConflict: false,
        browserEngine: 'indexeddb-primary',
        browserPersisted: true,
        browserFailedKeysCount: 0,
        pendingSyncQueueCount: 0,
        folderConnected: true,
        folderLabel: 'GMAO_Data',
        folderDirtyFilesCount: 0,
        folderLastSyncAt: '2027-01-02T10:00:00.000Z',
        linkedExcelFileName: null,
        auditEventsCount: 5,
      });
      expect(
        lanSummary.layers.filter((l) => l.isPrimaryWriter).map((l) => l.id)
      ).toEqual(['host_sqlite']);
    });
  });

  // ---------------------------------------------------------------------------
  // C) Maker-Checker Single-Deduction Contract
  // ---------------------------------------------------------------------------
  describe('C) Maker-Checker stock deduction invariant', () => {
    it('does not deduct on PENDING or REJECTED, deducts once on APPROVED, and blocks re-approval', async () => {
      await DataGateway.clearAllForRealFactory();
      const store = useGmaoStore.getState();

      store.setRawStock([
        {
          id: 'STK-MC-1',
          ref: 'FLT-HYD-10',
          designation: 'Filtre Hydraulique 10µm',
          stockInitial: 20,
          seuil: 5,
        } as any,
      ]);
      store.setMouvements([]);
      store.setSortieDemands([]);

      const computeCurrentQty = () => {
        const st = useGmaoStore.getState();
        const calc = StockCalculationService.calculateAllStocks(st.rawStock, st.mouvements);
        return calc.find((item) => item.ref === 'FLT-HYD-10')?.stockActuel ?? -1;
      };

      // 1. Submit two PENDING demands -> zero deduction
      const pendingReject = useGmaoStore.getState().handleSubmitSortieDemand({
        submitted_by_id: 'TECH-01',
        submitted_by_name: 'Karim',
        technicien: 'Karim',
        id_machine_registered: 'MCH-01',
        items: [{ ref: 'FLT-HYD-10', designation: 'Filtre Hydraulique 10µm', quantite: 3 }],
      } as any);
      const pendingApprove = useGmaoStore.getState().handleSubmitSortieDemand({
        submitted_by_id: 'TECH-01',
        submitted_by_name: 'Karim',
        technicien: 'Karim',
        id_machine_registered: 'MCH-01',
        items: [{ ref: 'FLT-HYD-10', designation: 'Filtre Hydraulique 10µm', quantite: 4 }],
      } as any);
      expect(pendingReject?.validation_status).toBe('PENDING_VALIDATION');
      expect(pendingApprove?.validation_status).toBe('PENDING_VALIDATION');
      expect(computeCurrentQty()).toBe(20);

      // 2. REJECT -> zero deduction
      const rejectRes = useGmaoStore.getState().handleReviewSortieDemandValidation(
        pendingReject!.id,
        {
          decision: 'REJECTED',
          actorRole: ROLES.ADMIN,
          validated_by_id: 'ADM-1',
          validated_by_name: 'Chef Maintenance',
          validation_note: 'Doublon de demande',
        }
      );
      expect(rejectRes?.validation_status).toBe('REJECTED');
      expect(rejectRes?.stock_effect).toBe('NONE');
      expect(computeCurrentQty()).toBe(20);

      // 3. APPROVE -> deducts exactly once (20 - 4 = 16)
      const approveRes = useGmaoStore.getState().handleReviewSortieDemandValidation(
        pendingApprove!.id,
        {
          decision: 'APPROVED',
          actorRole: ROLES.ADMIN,
          validated_by_id: 'ADM-1',
          validated_by_name: 'Chef Maintenance',
          validation_note: 'Validé magasin',
        }
      );
      expect(approveRes?.validation_status).toBe('APPROVED');
      expect(approveRes?.stock_deducted).toBe(true);
      expect(computeCurrentQty()).toBe(16);

      // 4. Re-approve already deducted demand -> must NOT deduct a second time
      const reApproveRes = useGmaoStore.getState().handleReviewSortieDemandValidation(
        pendingApprove!.id,
        {
          decision: 'APPROVED',
          actorRole: ROLES.ADMIN,
          validated_by_id: 'ADM-1',
          validated_by_name: 'Chef Maintenance',
          validation_note: 'Tentative double validation',
        }
      );
      expect(reApproveRes).toBeNull();
      expect(computeCurrentQty()).toBe(16);
    });
  });

  // ---------------------------------------------------------------------------
  // D) Identity, Hard Delete Portal Deactivation & Legacy Zone Dependencies
  // ---------------------------------------------------------------------------
  describe('D) Identity & referential integrity seams', () => {
    it('deactivates linked portal auth accounts on hard-delete of personnel (G9-H1) and includes ACTOR_ARCHIVED code in API middleware', async () => {
      const auth = new AuthService();
      await auth.activateLicenseAndAdmin({
        licenseKey: LICENSE_KEY,
        adminPassword: ADMIN_PASS,
      });
      await auth.upsertPersonnelAuthAccount({
        personnelId: 'TECH-HARD-1',
        nom: 'Tech G10',
        username: 'tech_g10',
        role: ROLES.TECHNICIEN,
        plainPassword: TECH_PASS,
        isActive: true,
      });
      await auth.login('admin', ADMIN_PASS, LICENSE_KEY);

      const showToast = vi.fn();
      const setTechnicians = vi.fn();
      const harness = renderHookNoJsx(() =>
        useAppEntityActions({
          gmaoState: {
            zones: [],
            setZones: vi.fn(),
            operations: [],
            setOperations: vi.fn(),
            technicians: [
              { id_technician: 'TECH-HARD-1', code: 'T-G10', nom: 'Tech G10', is_active: true },
            ],
            setTechnicians,
            machines: [],
            setMachines: vi.fn(),
            mouvements: [],
            setMouvements: vi.fn(),
            types: [],
            setTypes: vi.fn(),
            rawStock: [],
            setRawStock: vi.fn(),
            designations: [],
            setDesignations: vi.fn(),
            families: [],
            setFamilies: vi.fn(),
            templates: [],
            setTemplates: vi.fn(),
            blueprints: [],
            setBlueprints: vi.fn(),
            warehouseItems: [],
            setWarehouseItems: vi.fn(),
            compGroups: [],
            setCompGroups: vi.fn(),
            compFamilies: [],
            setCompFamilies: vi.fn(),
            compTemplates: [],
            setCompTemplates: vi.fn(),
            partFamilies: [],
            setPartFamilies: vi.fn(),
            partTemplates: [],
            setPartTemplates: vi.fn(),
            preventiveTasks: [],
            setPreventiveTasks: vi.fn(),
            preventiveExecutions: [],
            setPreventiveExecutions: vi.fn(),
            correctiveInterventions: [],
            setCorrectiveInterventions: vi.fn(),
            sortiesExterne: [],
            setSortiesExterne: vi.fn(),
            sortieDemands: [],
            setSortieDemands: vi.fn(),
            machineElementsLedger: [],
            setMachineElementsLedger: vi.fn(),
            appendAuditEvent: vi.fn(),
          },
          showToast,
          isDemoMode: false,
        } as any)
      );

      try {
        const outcome = harness.current().handleDeleteTechnician('TECH-HARD-1');
        expect(outcome).toBe('DELETED');

        const techAccount = auth.getStoredUsersList().find((a) => a.username === 'tech_g10');
        expect(techAccount?.isActive).toBe(false);

        await expect(auth.login('tech_g10', TECH_PASS, LICENSE_KEY)).rejects.toThrow(
          /désactivé|archivé/i
        );
      } finally {
        harness.unmount();
      }

      // Verify G9-M1: authenticateApi emits code: 'ACTOR_ARCHIVED' on archived actor 403 branches
      const authApiSrc = fs.readFileSync(
        path.join(process.cwd(), 'src/server/middleware/authenticateApi.ts'),
        'utf8'
      );
      const archivedCodeMatches = authApiSrc.match(/code:\s*'ACTOR_ARCHIVED'/g) || [];
      expect(archivedCodeMatches.length).toBeGreaterThanOrEqual(2);
    });

    it('detects legacy machine.zone references in collectZoneDeleteDependencies (G9-H2)', () => {
      const deps = collectZoneDeleteDependencies('Z-LEGACY', {
        zones: [{ id_zone: 'Z-LEGACY', code_zone: 'Z-LEGACY' }],
        machines: [
          {
            id_machine_registered: 'MCH-LEG-1',
            zone: 'Z-LEGACY',
          },
        ],
        technicians: [],
      });
      expect(deps.isBlocked).toBe(true);
      expect(deps.counts.machines).toBe(1);
    });
  });

  // ---------------------------------------------------------------------------
  // E) Shells & Solo Launch Policy
  // ---------------------------------------------------------------------------
  describe('E) Shells & solo launch security boundaries', () => {
    it('restricts /solo-mobile/ launch to ADMIN + SOLO_EXPERT only and fails closed on unauthenticated mobile QR actions', () => {
      const solo = WORKSPACE_PRESET_DEFINITIONS.SOLO_EXPERT.defaultProfile;
      const team = WORKSPACE_PRESET_DEFINITIONS.TEAM_FULL.defaultProfile;

      expect(canLaunchSoloFieldLedger(ROLES.ADMIN, solo)).toBe(true);
      expect(canLaunchSoloFieldLedger(ROLES.ADMIN, team)).toBe(false);
      expect(canLaunchSoloFieldLedger(ROLES.RESPONSABLE_MAINTENANCE, solo)).toBe(false);
      expect(canLaunchSoloFieldLedger(ROLES.TECHNICIEN, solo)).toBe(false);
      expect(canLaunchSoloFieldLedger(null, solo)).toBe(false);

      expect(resolveMobileQrNavigationAction(null, 'preventive')).toEqual({
        allowed: false,
        action: 'DENY',
        requiredTab: 'preventive',
      });
      expect(resolveMobileQrNavigationAction(null, 'quick_sortie')).toEqual({
        allowed: false,
        action: 'DENY',
        requiredTab: 'sortie',
      });
    });
  });

  // ---------------------------------------------------------------------------
  // F) Dashboard KPIs Truthfulness & InterventionReportModal Empty Safety
  // ---------------------------------------------------------------------------
  describe('F) Dashboard KPIs truth & InterventionReportModal empty open safety', () => {
    it('returns pure empty metrics (0 / null / em-dash) with zero hardcoded demo counts when store is empty', () => {
      const execSummary = computeExecutiveMaintenanceSummary({
        machines: [],
        preventiveTasks: [],
        correctiveInterventions: [],
        correctiveKpis: null,
      });
      expect(execSummary.pmTotalCount).toBe(0);
      expect(execSummary.pmDoneCount).toBe(0);
      expect(execSummary.pmOverdueCount).toBe(0);
      expect(execSummary.pmComplianceRate).toBeNull();
      expect(execSummary.openDiCount).toBe(0);
      expect(execSummary.pendingValidationBtCount).toBe(0);
      expect(execSummary.plannedBtCount).toBe(0);
      expect(execSummary.liveBtCount).toBe(0);
      expect(execSummary.activeCorrectiveTotal).toBe(0);
      expect(execSummary.closedBtCount).toBe(0);
      expect(execSummary.mttrMinutes).toBeNull();
      expect(execSummary.mttrDisplay).toBe('—');

      const machineHealth = computeMachineHealthSummary({
        machines: [],
        mouvements: [],
        correctiveInterventions: [],
        preventiveExecutions: [],
      });
      expect(machineHealth.total).toBe(0);
      expect(machineHealth.enService).toBe(0);
      expect(machineHealth.enMaintenance).toBe(0);
      expect(machineHealth.arret).toBe(0);
      expect(machineHealth.availabilityRate).toBeNull();
      expect(machineHealth.topMachines).toEqual([]);

      const activityMix = computeDashboardActivityMix({
        correctiveInterventions: [],
        preventiveExecutions: [],
        mouvements: [],
      });
      expect(activityMix.totalActions).toBe(0);
      expect(activityMix.hasActivity).toBe(false);
      expect(activityMix.totalSortieQty).toBe(0);
      expect(activityMix.totalEntreeQty).toBe(0);

      expect(computeStockComplianceRate({ totalArticles: 0, ok: 0 })).toBeNull();
    });

    it('opens InterventionReportModal cleanly with null intervention & null machine without throwing', () => {
      const blankFields = buildInitialReportFields(null, null);
      expect(blankFields.code_machine).toBe('');
      expect(blankFields.ref_bt).toBe('');
      expect(blankFields.defect_nature).toBe('');

      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      try {
        expect(() => {
          React.act(() => {
            root.render(
              React.createElement(InterventionReportModal, {
                isOpen: true,
                onClose: vi.fn(),
                intervention: null,
                machine: null,
              })
            );
          });
        }).not.toThrow();
        expect(document.body.textContent || '').toContain('Rapport');
      } finally {
        React.act(() => {
          root.unmount();
        });
        container.remove();
      }
    });
  });

  // ---------------------------------------------------------------------------
  // G) Backup Export / Restore Smoke & Permission Guard (G10-H1 Regression)
  // ---------------------------------------------------------------------------
  describe('G) Backup export/restore smoke & permission guard', () => {
    it('restores legacy backup_* snapshots into canonical STORAGE_KEYS cleanly without dropping articles/movements (G10-H1)', async () => {
      await DataGateway.clearAllForRealFactory();
      const legacyBackupKey = 'backup_g10_legacy_smoke';
      localStorage.setItem(
        legacyBackupKey,
        JSON.stringify({
          id: legacyBackupKey,
          timestamp: '2027-01-02T09:00:00.000Z',
          reason: 'Sauvegarde test G10',
          data: {
            articles: [
              { id: 'STK-B1', ref: 'COUR-A42', designation: 'Courroie A42', stockInitial: 7 },
            ],
            movements: [
              { id: 'MVT-B1', ref: 'COUR-A42', type: 'ENTREE', quantite: 2, date: '2027-01-02' },
            ],
            machines: [
              { id: 'MCH-B1', code: 'MCH-B1', designation: 'Compresseur 1', status: 'ACTIVE' },
            ],
          },
        })
      );

      const restored = await BackupService.restoreBackup(legacyBackupKey);
      expect(restored).toBe(true);
      expect(useGmaoStore.getState().rawStock.some((s: any) => s.ref === 'COUR-A42')).toBe(true);
      expect(useGmaoStore.getState().mouvements.some((m: any) => m.id === 'MVT-B1')).toBe(true);
      expect(useGmaoStore.getState().machines.some((m: any) => m.code === 'MCH-B1')).toBe(true);

      const snapshotPayload = AutoBackupService.buildOperationalSnapshotPayload('full');
      expect(snapshotPayload.version).toBe(APP_VERSION);
      expect(JSON.stringify(snapshotPayload)).not.toContain('passwordHash');
    });

    it('blocks backup restore, backup export, and JSON download when actor lacks Settings/Backup permissions', async () => {
      const showToast = vi.fn();
      const restoreSpy = vi.spyOn(BackupService, 'restoreBackup').mockResolvedValue(true);
      const exportSpy = vi.spyOn(BackupService, 'exportBackup').mockReturnValue({} as any);

      const harness = renderHookNoJsx(() =>
        useSettingsDataLifecycle({
          activeTab: 'overview',
          rawStock: [],
          mouvements: [],
          machines: [],
          families: [],
          templates: [],
          zones: [],
          technicians: [],
          operations: [],
          types: [],
          warehouseItems: [],
          preventiveTasks: [],
          correctiveInterventions: [],
          machineElementsLedger: [],
          sortiesExterne: [],
          accountsList: [],
          canManageSettings: false,
          canBackupSettings: false,
          showToast,
        })
      );

      try {
        await harness.current().handleRestoreBackup('snap-denied');
        await harness.current().handleExportBackup('snap-denied');
        harness.current().handleDownloadJSON();

        expect(restoreSpy).not.toHaveBeenCalled();
        expect(exportSpy).not.toHaveBeenCalled();
        expect(showToast).toHaveBeenCalledTimes(3);
      } finally {
        harness.unmount();
      }
    });
  });

  // ---------------------------------------------------------------------------
  // H) Sonar typescript:S2871 Comparator Guard
  // ---------------------------------------------------------------------------
  describe('H) Sonar S2871 explicit comparator guard', () => {
    it('contains zero bare .sort() calls across production src/, server.ts, and solo-field-ledger/src/', () => {
      const rootDir = process.cwd();
      const files = [
        ...collectProductionTsFiles(path.join(rootDir, 'src')),
        ...collectProductionTsFiles(path.join(rootDir, 'solo-field-ledger/src')),
        path.join(rootDir, 'server.ts'),
      ].filter((f) => fs.existsSync(f));

      const offenders: string[] = [];
      for (const file of files) {
        const content = fs.readFileSync(file, 'utf8');
        const lines = content.split('\n');
        lines.forEach((line, idx) => {
          if (/\.sort\(\s*\)/.test(line)) {
            offenders.push(`${path.relative(rootDir, file)}:${idx + 1}: ${line.trim()}`);
          }
        });
      }
      expect(offenders).toEqual([]);
    });
  });
});
