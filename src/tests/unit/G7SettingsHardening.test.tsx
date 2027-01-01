import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StreamingBulkImportCard from '../../presentation/pages/settings/components/StreamingBulkImportCard';
import SettingsInjectionTab from '../../presentation/pages/settings/components/SettingsInjectionTab';
import SettingsAdminTab from '../../presentation/pages/settings/components/SettingsAdminTab';
import SettingsBackupAuditTab from '../../presentation/pages/settings/components/SettingsBackupAuditTab';
import SettingsDirectoryTab from '../../presentation/pages/settings/components/SettingsDirectoryTab';
import SettingsOverviewTab from '../../presentation/pages/settings/components/SettingsOverviewTab';
import SettingsView from '../../presentation/pages/settings/SettingsView';
import TimeTravelInspectorModal from '../../presentation/components/trust/TimeTravelInspectorModal';
import BackupManagerModal from '../../presentation/components/backup/BackupManagerModal';
import SyncButtons from '../../presentation/components/common/SyncButtons';
import { useSettingsInjectionHandlers } from '../../presentation/pages/settings/hooks/useSettingsInjectionHandlers';
import { useSettingsDataLifecycle } from '../../presentation/pages/settings/hooks/useSettingsDataLifecycle';
import {
  countDeduplicatedAuditEvents,
  mergeAndDeduplicateAuditEvents,
} from '../../presentation/pages/settings/utils/settingsAuditHelpers';
import { networkConfigService } from '../../services/networkConfigService';
import { serverSyncService } from '../../services/serverSyncService';
import { storageService } from '../../utils/storageService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { errorTracker } from '../../services/ErrorTrackingService';
import { analytics } from '../../services/AnalyticsService';
import { backupService } from '../../utils/BackupService';
import { useGmaoStore } from '../../store/useGmaoStore';
import * as confirmActionModule from '../../utils/confirmAction';
import type { IAuditEvent } from '../../types/audit';

const mockAuthState: {
  user: any;
  currentUser: any;
  licenseRecord: any;
  isLicenseActive: boolean;
  getAvailableAccounts: () => any[];
  isVaultExists: boolean;
  isVaultUnlocked: boolean;
} = {
  user: null,
  currentUser: null,
  licenseRecord: {
    licenseKeyId: 'LIC-G7-TEST',
    organizationLabel: 'Usine G7',
    installSalt: 'G7_TEST_SALT_MASKED',
    activatedAt: '2026-01-01T00:00:00.000Z',
    lastAuthAt: '2026-01-02T00:00:00.000Z',
  },
  isLicenseActive: true,
  getAvailableAccounts: () => [],
  isVaultExists: true,
  isVaultUnlocked: true,
};

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../../i18n/I18nContext', () => ({
  useTranslation: () => ({
    language: 'fr',
    t: (k: string) => k,
  }),
  useI18n: () => ({
    language: 'fr',
    t: (k: string) => k,
  }),
}));

const ADMIN_ACTOR = { id: 'u-admin', username: 'admin', name: 'Admin GMAO', role: 'ADMIN' };
const TECH_ACTOR = { id: 'u-tech', username: 'tech01', name: 'Tech Atelier', role: 'TECHNICIEN' };
const RESP_ACTOR = {
  id: 'u-resp',
  username: 'resp01',
  name: 'Resp Maintenance',
  role: 'RESPONSABLE_MAINTENANCE',
};

describe('G7 — Settings Control Plane Security & Fail-Closed Hardening', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useGmaoStore.setState({ auditEvents: [] });
    mockAuthState.user = null;
    mockAuthState.currentUser = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('G7-C1: StreamingBulkImportCard and SettingsInjectionTab fail closed when currentUser is null or non-privileged (zero ADMIN escalation)', async () => {
    await act(async () => {
      root.render(
        <div>
          <StreamingBulkImportCard currentUser={null} />
          <SettingsInjectionTab currentUser={null} />
        </div>
      );
    });

    const streamCard = container.querySelector('[data-testid="streaming-bulk-import-card"]');
    expect(streamCard?.textContent).toContain('en lecture seule');
    expect(streamCard?.textContent).toContain('ANONYME');
    expect(container.querySelector('[data-testid="streaming-commit-btn"]')).toBeNull();

    const modeSelect = container.querySelector(
      '[data-testid="select-import-mode"]'
    ) as HTMLSelectElement | null;
    const dryRunBtn = container.querySelector(
      '[data-testid="btn-dryrun-ref-parc"]'
    ) as HTMLButtonElement | null;
    const mergeBtn = container.querySelector(
      '[data-testid="btn-merge-ref-parc"]'
    ) as HTMLButtonElement | null;

    expect(modeSelect?.disabled).toBe(true);
    expect(dryRunBtn?.disabled).toBe(true);
    expect(mergeBtn?.disabled).toBe(true);

    // Non-privileged TECHNICIEN must also remain locked out
    await act(async () => {
      root.render(
        <div>
          <StreamingBulkImportCard currentUser={TECH_ACTOR} />
          <SettingsInjectionTab currentUser={TECH_ACTOR} />
        </div>
      );
    });
    expect(
      (container.querySelector('[data-testid="btn-merge-ref-parc"]') as HTMLButtonElement)?.disabled
    ).toBe(true);
    expect(container.querySelector('[data-testid="streaming-commit-btn"]')).toBeNull();
  });

  it('G7-C2: SyncButtons fails closed when currentUser is null (disables Push/Pull and blocks merge)', async () => {
    mockAuthState.user = null;
    mockAuthState.currentUser = null;
    const pushSpy = vi.spyOn(serverSyncService, 'pushToServer').mockResolvedValue({
      success: true,
    } as any);
    const pullSpy = vi.spyOn(serverSyncService, 'pullFromServer').mockResolvedValue({
      success: true,
    } as any);

    await act(async () => {
      root.render(<SyncButtons variant="card" />);
    });

    const buttons = Array.from(container.querySelectorAll('button'));
    const pushBtn = buttons.find((b) => b.textContent?.includes('server_sync.push_button'));
    const pullBtn = buttons.find((b) => b.textContent?.includes('server_sync.pull_button'));

    expect(pushBtn).toBeDefined();
    expect(pullBtn).toBeDefined();
    expect(pushBtn?.disabled).toBe(true);
    expect(pullBtn?.disabled).toBe(true);

    await act(async () => {
      pushBtn?.click();
      pullBtn?.click();
    });
    expect(pushSpy).not.toHaveBeenCalled();
    expect(pullSpy).not.toHaveBeenCalled();
  });

  it('G7-C3: SettingsAdminTab fails closed for null and TECHNICIEN sessions and unlocks for ADMIN', async () => {
    // 1. Null user -> access denied card
    await act(async () => {
      root.render(<SettingsAdminTab currentUser={null} accountsList={[]} />);
    });
    expect(container.querySelector('[data-testid="settings-admin-access-denied"]')).not.toBeNull();
    expect(container.textContent).toContain('NON AUTHENTIFIÉ');
    expect(container.textContent).not.toContain('Reset Vault');

    // 2. TECHNICIEN -> access denied card
    await act(async () => {
      root.render(<SettingsAdminTab currentUser={TECH_ACTOR} accountsList={[]} />);
    });
    expect(container.querySelector('[data-testid="settings-admin-access-denied"]')).not.toBeNull();
    expect(container.textContent).toContain('TECHNICIEN');
    expect(container.textContent).not.toContain('Reset Vault');

    // 3. ADMIN -> renders full Admin controls & preserves HR roster vs auth account count separation
    mockAuthState.user = ADMIN_ACTOR;
    mockAuthState.currentUser = ADMIN_ACTOR;
    await act(async () => {
      root.render(
        <SettingsAdminTab
          currentUser={ADMIN_ACTOR}
          isVaultExists={true}
          isVaultUnlocked={true}
          accountsList={[{ id: 'acc-1', username: 'admin', name: 'Admin', role: 'ADMIN' }]}
          technicians={[
            { id: 'TECH-01', nom: 'Karim' },
            { id: 'TECH-02', nom: 'Nadia' },
          ]}
          currentMasterPin=""
          setCurrentMasterPin={() => {}}
          tempPin=""
          setTempPin={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="settings-admin-access-denied"]')).toBeNull();
    expect(container.textContent).toContain('2 fiche(s) technicien');
    expect(container.textContent).toContain('0 actif');
  });

  it('G7-C4: TimeTravelInspectorModal and SettingsBackupAuditTab TimeTravel trigger are strictly ADMIN-only', async () => {
    // 1. Null actor: button hidden and direct modal open returns null
    await act(async () => {
      root.render(
        <>
          <SettingsBackupAuditTab
            auditSubTab="events"
            setAuditSubTab={vi.fn()}
            setShowBackupManagerModal={vi.fn()}
            handleExportBackup={vi.fn()}
            handleRestoreBackup={vi.fn()}
            currentUser={null}
          />
          <TimeTravelInspectorModal
            open={true}
            onClose={vi.fn()}
            auditEvents={[]}
            currentUser={null}
          />
        </>
      );
    });
    expect(document.body.querySelector('[data-testid="open-time-travel-inspector-btn"]')).toBeNull();
    expect(document.body.querySelector('[data-testid="time-travel-inspector-modal"]')).toBeNull();

    // 2. Non-ADMIN (RESPONSABLE_MAINTENANCE): button still hidden and modal blocked
    await act(async () => {
      root.render(
        <>
          <SettingsBackupAuditTab
            auditSubTab="events"
            setAuditSubTab={vi.fn()}
            setShowBackupManagerModal={vi.fn()}
            handleExportBackup={vi.fn()}
            handleRestoreBackup={vi.fn()}
            currentUser={RESP_ACTOR}
          />
          <TimeTravelInspectorModal
            open={true}
            onClose={vi.fn()}
            auditEvents={[]}
            currentUser={RESP_ACTOR}
          />
        </>
      );
    });
    expect(document.body.querySelector('[data-testid="open-time-travel-inspector-btn"]')).toBeNull();
    expect(document.body.querySelector('[data-testid="time-travel-inspector-modal"]')).toBeNull();

    // 3. ADMIN: button visible and modal opens
    await act(async () => {
      root.render(
        <SettingsBackupAuditTab
          auditSubTab="events"
          setAuditSubTab={vi.fn()}
          setShowBackupManagerModal={vi.fn()}
          handleExportBackup={vi.fn()}
          handleRestoreBackup={vi.fn()}
          currentUser={ADMIN_ACTOR}
        />
      );
    });
    const openBtn = document.body.querySelector(
      '[data-testid="open-time-travel-inspector-btn"]'
    ) as HTMLButtonElement | null;
    expect(openBtn).not.toBeNull();
    await act(async () => {
      openBtn?.click();
    });
    expect(document.body.querySelector('[data-testid="time-travel-inspector-modal"]')).not.toBeNull();
  });

  it('G7-C4 (Lifecycle Hook): blocks JSON download, telemetry clear, and backup export when unauthorized', async () => {
    const clearErrSpy = vi.spyOn(errorTracker, 'clearReports').mockImplementation(() => {});
    const clearAnalyticsSpy = vi.spyOn(analytics, 'clearEvents').mockImplementation(() => {});
    const exportBackupSpy = vi
      .spyOn(backupService, 'exportBackup')
      .mockResolvedValue({} as Awaited<ReturnType<typeof backupService.exportBackup>>);
    const showToast = vi.fn();

    let hookApi: ReturnType<typeof useSettingsDataLifecycle> | null = null;
    function Harness() {
      hookApi = useSettingsDataLifecycle({
        activeTab: 'backup-audit',
        canManageSettings: false,
        canBackupSettings: false,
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
        sortiesExterne: [],
        preventiveTasks: [],
        correctiveInterventions: [],
        machineElementsLedger: [],
        accountsList: [],
        showToast,
      });
      return null;
    }

    await act(async () => {
      root.render(<Harness />);
    });

    hookApi!.handleDownloadJSON();
    hookApi!.handleClearErrorReports();
    hookApi!.handleClearAnalytics();
    await hookApi!.handleExportBackup('bk-1');

    expect(clearErrSpy).not.toHaveBeenCalled();
    expect(clearAnalyticsSpy).not.toHaveBeenCalled();
    expect(exportBackupSpy).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Accès refusé'), 'error');
  });

  it('G7-H1: SettingsOverviewTab hides Snapshot JSON export & Backup Manager when unauthorized (and SettingsView fails closed when currentUser is null)', async () => {
    const openManager = vi.fn();
    await act(async () => {
      root.render(
        <SettingsOverviewTab canBackup={false} onOpenBackupManager={openManager} />
      );
    });
    expect(container.querySelector('[data-testid="overview-export-snapshot-btn"]')).toBeNull();
    expect(container.querySelector('[data-testid="overview-open-backup-manager-btn"]')).toBeNull();

    // Null currentUser on SettingsView: only appearance tab allowed, no Overview/Injection/Admin/JSON
    mockAuthState.user = null;
    mockAuthState.currentUser = null;
    await act(async () => {
      root.render(<SettingsView initialTab="admin" />);
    });
    expect(container.querySelector('[data-testid="overview-export-snapshot-btn"]')).toBeNull();
    expect(container.textContent).not.toContain('Reset Vault');
    expect(container.textContent).not.toContain('Pipeline d\'Ingestion Structurée');
  });

  it('G7-H2: useSettingsInjectionHandlers awaits async clear/load, blocks concurrent calls, and prevents DEMO_MODE/START_MODE desync on rejection', async () => {
    storageService.setItem(STORAGE_KEYS.DEMO_MODE, false);
    storageService.setItem(STORAGE_KEYS.START_MODE, 'empty');
    vi.spyOn(confirmActionModule, 'confirmAction').mockResolvedValue(true);

    let rejectLoad!: (err: Error) => void;
    const onLoadDemoData = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectLoad = reject;
        })
    );
    const showToast = vi.fn();

    let hookApi: ReturnType<typeof useSettingsInjectionHandlers> | null = null;
    function Harness() {
      hookApi = useSettingsInjectionHandlers({
        canManageSettings: true,
        onLoadDemoData,
        showToast,
      });
      return <div data-testid="demo-flag">{String(hookApi.isDemoMode)}</div>;
    }

    await act(async () => {
      root.render(<Harness />);
    });

    // Launch two concurrent calls; second must be dropped by single-flight lock
    let p1!: Promise<boolean>;
    let p2!: Promise<boolean>;
    await act(async () => {
      p1 = hookApi!.handleInjectAll();
      p2 = hookApi!.handleInjectAll();
      expect(await p2).toBe(false);
    });

    // Before resolution, storage MUST NOT be prematurely flipped to demo
    expect(storageService.getItem(STORAGE_KEYS.DEMO_MODE)).toBe(false);
    expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('empty');

    // Reject async load -> state and storage remain strictly unchanged
    await act(async () => {
      rejectLoad(new Error('Disk write aborted'));
      const res = await p1;
      expect(res).toBe(false);
    });

    expect(onLoadDemoData).toHaveBeenCalledTimes(1);
    expect(storageService.getItem(STORAGE_KEYS.DEMO_MODE)).toBe(false);
    expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('empty');
    expect(container.querySelector('[data-testid="demo-flag"]')?.textContent).toBe('false');
    expect(showToast).toHaveBeenCalledWith('Disk write aborted', 'error');
  });

  it('G7-H3: SettingsDirectoryTab fails closed when currentUser is null/non-ADMIN and blocks nodeMode & remoteHostUrl mutation', async () => {
    mockAuthState.user = null;
    mockAuthState.currentUser = null;
    const setModeSpy = vi.spyOn(networkConfigService, 'setNodeMode');
    const setRemoteSpy = vi.spyOn(networkConfigService, 'setRemoteHostUrl');
    vi.spyOn(networkConfigService, 'fetchHostNetworkInfo').mockResolvedValue(null);
    vi.spyOn(networkConfigService, 'fetchSecurityEnvStatus').mockResolvedValue(null);

    await act(async () => {
      root.render(
        <SettingsDirectoryTab
          sharedFolderPath=""
          setSharedFolderPath={vi.fn()}
          autoWriteExcel={true}
          setAutoWriteExcel={vi.fn()}
          pollingInterval="10s"
          setPollingInterval={vi.fn()}
          handleSaveSettings={vi.fn()}
          showToast={vi.fn()}
        />
      );
    });

    const hostBtn = container.querySelector(
      '[data-testid="lan-mode-host-btn"]'
    ) as HTMLButtonElement | null;
    const clientBtn = container.querySelector(
      '[data-testid="lan-mode-client-btn"]'
    ) as HTMLButtonElement | null;

    expect(hostBtn?.disabled).toBe(true);
    expect(clientBtn?.disabled).toBe(true);

    await act(async () => {
      clientBtn?.click();
    });

    expect(setModeSpy).not.toHaveBeenCalled();
    expect(setRemoteSpy).not.toHaveBeenCalled();
  });

  it('G7-H4: audit deduplication removes both intra-store duplicate IDs and cross-legacy duplicates', () => {
    const storeEvents: IAuditEvent[] = [
      {
        id: 'evt-01',
        ts: '2026-12-28T08:00:00.000Z',
        actorId: 'u-1',
        actorName: 'Admin',
        actorRole: 'ADMIN',
        actionType: 'STOCK_PRICE_CHANGED',
        entityType: 'STOCK_ITEM',
        entityId: 'PDR-1',
        before: { prix: 10 },
        after: { prix: 12 },
      },
      {
        id: 'evt-01',
        ts: '2026-12-28T08:00:00.000Z',
        actorId: 'u-1',
        actorName: 'Admin',
        actorRole: 'ADMIN',
        actionType: 'STOCK_PRICE_CHANGED',
        entityType: 'STOCK_ITEM',
        entityId: 'PDR-1',
        before: { prix: 10 },
        after: { prix: 12 },
      },
      {
        id: 'evt-02',
        ts: '2026-12-28T09:00:00.000Z',
        actorId: 'u-1',
        actorName: 'Admin',
        actorRole: 'ADMIN',
        actionType: 'MACHINE_ARCHIVED',
        entityType: 'MACHINE',
        entityId: 'M-01',
        before: { status: 'ACTIVE' },
        after: { status: 'ARCHIVEE' },
      },
    ];

    const legacyLogs = [
      { id: 'evt-01', ts: '2026-12-28T08:00:00.000Z', entityType: 'STOCK_ITEM' },
      { id: 'legacy-03', ts: '2026-12-28T07:00:00.000Z', entityType: 'MACHINE' },
      { id: 'legacy-03', ts: '2026-12-28T07:00:00.000Z', entityType: 'MACHINE' },
    ];

    expect(countDeduplicatedAuditEvents(storeEvents, legacyLogs)).toBe(3);
    const merged = mergeAndDeduplicateAuditEvents(storeEvents, legacyLogs, 'ALL');
    expect(merged).toHaveLength(3);
    expect(merged.map((e) => e.id)).toEqual(['evt-02', 'evt-01', 'legacy-03']);
  });

  it('G7-M2 & G7-M4: SettingsOverviewTab fails closed on STORAGE_CEILING_MB/persist and Export Excel when unauthorized', async () => {
    const showToast = vi.fn();
    const handleExportExcel = vi.fn();
    storageService.setItem(STORAGE_KEYS.STORAGE_CEILING_MB, 50);

    await act(async () => {
      root.render(
        <SettingsOverviewTab
          canManageSettings={false}
          canBackup={false}
          canExportWorkbook={false}
          onExportExcel={handleExportExcel}
          showToast={showToast}
        />
      );
    });

    // G7-M4: Export Excel button must be hidden when canExportWorkbook is false
    expect(container.querySelector('[data-testid="overview-export-excel-btn"]')).toBeNull();

    // G7-M2: Persist and ceiling buttons must be disabled and no-op when unauthorized
    const persistBtn = container.querySelector(
      '[data-testid="overview-request-persist-btn"]'
    ) as HTMLButtonElement | null;
    const ceilingBtn = container.querySelector(
      '[data-testid="overview-ceiling-btn-250"]'
    ) as HTMLButtonElement | null;
    expect(persistBtn?.disabled).toBe(true);
    expect(ceilingBtn?.disabled).toBe(true);

    await act(async () => {
      ceilingBtn?.click();
    });
    expect(storageService.getItem(STORAGE_KEYS.STORAGE_CEILING_MB)).toBe(50);

    // Authorized ADMIN can adjust ceiling & see Export Excel button
    await act(async () => {
      root.render(
        <SettingsOverviewTab
          canManageSettings={true}
          canBackup={true}
          canExportWorkbook={true}
          onExportExcel={handleExportExcel}
          showToast={showToast}
        />
      );
    });
    const exportBtn = container.querySelector(
      '[data-testid="overview-export-excel-btn"]'
    ) as HTMLButtonElement | null;
    const authorizedCeilingBtn = container.querySelector(
      '[data-testid="overview-ceiling-btn-250"]'
    ) as HTMLButtonElement | null;
    expect(exportBtn).not.toBeNull();
    expect(authorizedCeilingBtn?.disabled).toBe(false);

    await act(async () => {
      authorizedCeilingBtn?.click();
      exportBtn?.click();
    });
    expect(storageService.getItem(STORAGE_KEYS.STORAGE_CEILING_MB)).toBe(250);
    expect(handleExportExcel).toHaveBeenCalledTimes(1);
  });

  it('G7-M3: BackupManagerModal subtitle explicitly distinguishes browser snapshots (localStorage / IndexedDB) from Host SQLite VACUUM INTO', async () => {
    vi.spyOn(backupService, 'getBackupsList').mockResolvedValue([]);
    await act(async () => {
      root.render(
        <BackupManagerModal
          isOpen={true}
          onClose={vi.fn()}
          onDataRestored={vi.fn()}
        />
      );
    });

    const subtitle = document.body.querySelector('[data-testid="backup-manager-scope-subtitle"]');
    expect(subtitle).not.toBeNull();
    expect(subtitle?.textContent).toContain('localStorage / IndexedDB');
    expect(subtitle?.textContent).toContain('Host SQLite VACUUM INTO');
  });

  it('Sonar S2871: stockSlice demandItemsKey & preventiveSlice sparesKey remain strictly order-stable across reordered item arrays', () => {
    useGmaoStore.setState({
      rawStock: [
        { ref: 'PDR-Z', designation: 'Joint Z', stockInitial: 20, prix: 10 },
        { ref: 'PDR-A', designation: 'Filtre A', stockInitial: 20, prix: 15 },
      ] as any,
      mouvements: [],
      sortieDemands: [
        {
          id: 'DEM-ORDER-1',
          date: '2026-12-28',
          machine_code: 'M-01',
          requested_by_id: 'TECH-1',
          requested_by_name: 'Karim',
          validation_status: 'PENDING_VALIDATION',
          items: [
            { ref: 'PDR-Z', designation: 'Joint Z', quantite: 2, prix_unitaire: 10 },
            { ref: 'PDR-A', designation: 'Filtre A', quantite: 1, prix_unitaire: 15 },
          ],
        } as any,
      ],
      preventiveTasks: [
        { id: 'PM-ORDER-1', id_machine: 'M-01', tache: 'Contrôle', frequence: 'Mensuel' } as any,
      ],
      preventiveExecutions: [
        {
          id: 'EXEC-ORDER-1',
          taskId: 'PM-ORDER-1',
          taskCode: 'PM-ORDER-1',
          machineCode: 'M-01',
          machineName: 'Presse 1',
          taskDescription: 'Contrôle',
          executedAt: '2026-12-28',
          periodMonth: '2026-12',
          executorName: 'Karim',
          submitted_by_id: 'TECH-1',
          status: 'PENDING_VALIDATION',
          validation_status: 'PENDING_VALIDATION',
          sparesProposed: [
            { ref: 'PDR-Z', designation: 'Joint Z', qty: 2, unitPrice: 10 },
            { ref: 'PDR-A', designation: 'Filtre A', qty: 1, unitPrice: 15 },
          ],
          sparesUsed: [],
        } as any,
      ],
    });

    // Reordered items with identical refs & quantities -> validated_with_edits MUST be false
    const approvedDemand = useGmaoStore.getState().handleReviewSortieDemandValidation('DEM-ORDER-1', {
      decision: 'APPROVED',
      actorRole: 'RESPONSABLE_MAGASIN',
      validated_by_id: 'MAG-1',
      validated_by_name: 'Magasinier',
      approvedItems: [
        { ref: 'PDR-A', designation: 'Filtre A', quantite: 1, prix_unitaire: 15 },
        { ref: 'PDR-Z', designation: 'Joint Z', quantite: 2, prix_unitaire: 10 },
      ],
    });
    expect(approvedDemand).not.toBeNull();
    expect(approvedDemand?.validated_with_edits).toBe(false);

    const approvedExec = useGmaoStore.getState().handleReviewPreventiveExecutionValidation('EXEC-ORDER-1', {
      decision: 'APPROVED',
      actorRole: 'ADMIN',
      validated_by_id: 'ADM-1',
      validated_by_name: 'Admin',
      skipStockDeduction: true,
      sparesUsed: [
        { ref: 'PDR-A', designation: 'Filtre A', qty: 1, unitPrice: 15 },
        { ref: 'PDR-Z', designation: 'Joint Z', qty: 2, unitPrice: 10 },
      ],
    });
    expect(approvedExec).not.toBeNull();
    expect(approvedExec?.validated_with_edits).toBe(false);
  });
});
