// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import StorageAuthorityClarityCard from '../../presentation/pages/settings/components/StorageAuthorityClarityCard';
import { networkConfigService } from '../../services/networkConfigService';
import { serverSyncService } from '../../services/serverSyncService';
import { syncQueueService } from '../../services/syncQueueService';
import { useGmaoStore } from '../../store/useGmaoStore';
import type { FolderSyncStatusSnapshot } from '../../application/folderStore';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function makeFolderSnap(overrides: Partial<FolderSyncStatusSnapshot> = {}): FolderSyncStatusSnapshot {
  return {
    storageMode: 'BROWSER_STORAGE',
    connectionState: 'DISCONNECTED',
    activeAdapterLabel: '',
    dirtyFiles: [],
    lastSyncAt: null,
    lastError: null,
    autoSaveEnabled: false,
    pendingWriteCount: 0,
    ...overrides,
  } as FolderSyncStatusSnapshot;
}

async function flushAsync() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

describe('StorageAuthorityClarityCard UI', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    useGmaoStore.setState({ auditEvents: [] });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  const byTestId = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  it('renders all 4 storage contract layers with Host SQLite active when LAN server is online and routes buttons', async () => {
    vi.spyOn(networkConfigService, 'getNodeMode').mockReturnValue('HOST');
    vi.spyOn(networkConfigService, 'fetchHostNetworkInfo').mockResolvedValue({
      online: true,
      hostname: 'nexus-host',
      port: 3000,
      primaryIp: '192.168.1.25',
      interfaces: [],
      urls: { desktop: 'http://192.168.1.25:3000', mobile: 'http://192.168.1.25:3000/mobile' },
      version: 19,
      updatedAt: '2026-12-29T10:00:00.000Z',
      connectedClients: 2,
    });
    vi.spyOn(serverSyncService, 'getOperationalSyncStatus').mockReturnValue({
      lastSyncAt: '2026-12-29T10:00:00.000Z',
      lastServerVersion: 19,
      localModifiedAt: null,
      lastSyncStatus: 'SUCCESS',
      lastSyncError: null,
      lastSyncAttemptAt: '2026-12-29T10:00:00.000Z',
      hasUnresolvedConflict: false,
      unresolvedConflict: null,
    });
    vi.spyOn(syncQueueService, 'getQueue').mockResolvedValue([]);

    const onOpenDirectoryTab = vi.fn();
    const onOpenBackupManager = vi.fn();
    const onOpenIntegrityTab = vi.fn();

    act(() => {
      root.render(
        <StorageAuthorityClarityCard
          folderSnap={makeFolderSnap()}
          browserEngine="indexeddb-primary"
          browserFailedKeysCount={0}
          browserPersisted={true}
          linkedFileName={null}
          onOpenDirectoryTab={onOpenDirectoryTab}
          onOpenBackupManager={onOpenBackupManager}
          onOpenIntegrityTab={onOpenIntegrityTab}
        />
      );
    });
    await flushAsync();

    expect(byTestId('overview-storage-hub-summary')).not.toBeNull();
    expect(byTestId('storage-authority-active-writer')?.textContent).toContain(
      'Base Équipe SQLite (Serveur LAN)'
    );
    expect(byTestId('storage-authority-row-host_sqlite')?.textContent).toContain('v19');
    expect(byTestId('storage-authority-row-host_sqlite')?.textContent).toContain('58 tables');
    expect(byTestId('storage-authority-row-browser_datagateway')?.textContent).toContain('IndexedDB');
    expect(byTestId('storage-authority-row-disk_folder_excel')?.textContent).toContain('Miroir uniquement');
    expect(byTestId('storage-authority-row-temporal_audit')?.textContent).toContain('Lecture seule stricte');

    act(() => {
      byTestId('storage-authority-open-lan-btn')?.click();
      byTestId('storage-authority-open-backups-btn')?.click();
      byTestId('storage-authority-open-integrity-btn')?.click();
    });

    expect(onOpenDirectoryTab).toHaveBeenCalledTimes(1);
    expect(onOpenBackupManager).toHaveBeenCalledTimes(1);
    expect(onOpenIntegrityTab).toHaveBeenCalledTimes(1);
  });

  it('switches cleanly to Browser DataGateway as active writer when LAN server is offline and surfaces conflict warnings', async () => {
    vi.spyOn(networkConfigService, 'getNodeMode').mockReturnValue('LAN_CLIENT');
    vi.spyOn(networkConfigService, 'fetchHostNetworkInfo').mockResolvedValue(null);
    vi.spyOn(serverSyncService, 'getOperationalSyncStatus').mockReturnValue({
      lastSyncAt: null,
      lastServerVersion: 0,
      localModifiedAt: '2026-12-29T10:05:00.000Z',
      lastSyncStatus: 'CONFLICT',
      lastSyncError: '409',
      lastSyncAttemptAt: '2026-12-29T10:05:00.000Z',
      hasUnresolvedConflict: true,
      unresolvedConflict: { hasConflict: true } as any,
    });
    vi.spyOn(syncQueueService, 'getQueue').mockResolvedValue([{} as any, {} as any]);

    act(() => {
      root.render(
        <StorageAuthorityClarityCard
          folderSnap={makeFolderSnap({
            connectionState: 'CONNECTED',
            activeAdapterLabel: 'GMAO_Data_Usine',
            dirtyFiles: ['stock.json'],
          })}
          browserEngine="indexeddb-primary"
          browserFailedKeysCount={0}
          browserPersisted={false}
          linkedFileName={null}
        />
      );
    });
    await flushAsync();

    expect(byTestId('storage-authority-active-writer')?.textContent).toContain(
      'Base Locale Navigateur (IndexedDB)'
    );
    expect(byTestId('storage-authority-warning')?.textContent).toContain('Conflit de révision');
    expect(byTestId('storage-authority-row-browser_datagateway')?.textContent).toContain('2 en attente LAN');
    expect(byTestId('storage-authority-row-disk_folder_excel')?.textContent).toContain('GMAO_Data_Usine');
    expect(byTestId('storage-authority-device-local-note')?.textContent).toContain('cycle_count_sessions');
    expect(byTestId('storage-authority-device-local-note')?.textContent).toContain('sla_policy_config');
  });

  it('G0-08 & G0-05: renders distinct memory-degraded warning state (never collapsed into localstorage-fallback) and supports compact Backup/Audit variant', async () => {
    vi.spyOn(networkConfigService, 'getNodeMode').mockReturnValue('HOST');
    vi.spyOn(networkConfigService, 'fetchHostNetworkInfo').mockResolvedValue(null);
    vi.spyOn(serverSyncService, 'getOperationalSyncStatus').mockReturnValue({
      lastSyncAt: null,
      lastServerVersion: 0,
      localModifiedAt: null,
      lastSyncStatus: 'IDLE',
      lastSyncError: null,
      lastSyncAttemptAt: null,
      hasUnresolvedConflict: false,
      unresolvedConflict: null,
    });
    vi.spyOn(syncQueueService, 'getQueue').mockResolvedValue([]);

    const onOpenOverviewTab = vi.fn();

    act(() => {
      root.render(
        <StorageAuthorityClarityCard
          variant="compact"
          folderSnap={makeFolderSnap({
            storageMode: 'LOCAL_FOLDER_MIRROR',
            writePolicy: 'mirror-only',
          })}
          browserEngine="memory-degraded"
          browserFailedKeysCount={2}
          browserPersisted={false}
          linkedFileName={null}
          onOpenOverviewTab={onOpenOverviewTab}
        />
      );
    });
    await flushAsync();

    expect(byTestId('backup-storage-authority-compact')).not.toBeNull();
    expect(byTestId('storage-authority-compact-grid')).not.toBeNull();
    expect(byTestId('storage-authority-active-writer')?.textContent).toContain(
      'Mémoire Navigateur Dégradée (Volatil — Non persisté)'
    );
    expect(byTestId('storage-authority-active-writer')?.textContent).not.toContain('Fallback localStorage');
    expect(byTestId('storage-authority-warning')?.textContent).toContain('Mode mémoire dégradée');
    expect(byTestId('storage-authority-row-browser_datagateway')?.textContent).toContain(
      'Mémoire dégradée (RAM — volatil)'
    );
    expect(byTestId('storage-authority-row-disk_folder_excel')?.textContent).toContain(
      'sans auto-chargement au boot'
    );
    expect(byTestId('storage-authority-device-local-note')?.textContent).toContain('cycle_count_sessions');

    act(() => {
      byTestId('storage-authority-open-overview-btn')?.click();
    });
    expect(onOpenOverviewTab).toHaveBeenCalledTimes(1);
  });
});
