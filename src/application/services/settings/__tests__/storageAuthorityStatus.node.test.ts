import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStorageAuthoritySummary,
  DEFAULT_HOST_SQLITE_ENTITY_COUNT,
  type StorageAuthorityInput,
} from '../storageAuthorityStatus.ts';

function makeBaseInput(overrides: Partial<StorageAuthorityInput> = {}): StorageAuthorityInput {
  return {
    hostOnline: true,
    hostVersion: 42,
    hostConnectedClients: 3,
    hostPrimaryIp: '192.168.1.50',
    nodeMode: 'HOST',
    lastSyncAt: '2026-12-29T09:15:00.000Z',
    lastSyncStatus: 'SUCCESS',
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
    auditEventsCount: 14,
    ...overrides,
  };
}

test('LAN connected mode designates Host SQLite (58 tables) as sole primary writer', () => {
  const summary = buildStorageAuthoritySummary(makeBaseInput());

  assert.equal(summary.activeWriterLabel, 'Base Équipe SQLite (Serveur LAN)');
  assert.equal(summary.activeWriterTone, 'active');
  assert.equal(summary.hasAttentionWarning, false);
  assert.equal(summary.attentionMessage, null);
  assert.equal(summary.layers.length, 4);

  const primaryWriters = summary.layers.filter((layer) => layer.isPrimaryWriter);
  assert.equal(primaryWriters.length, 1);
  assert.equal(primaryWriters[0].id, 'host_sqlite');
  assert.ok(primaryWriters[0].roleLabel.includes(`${DEFAULT_HOST_SQLITE_ENTITY_COUNT} tables`));
  assert.ok(primaryWriters[0].detailLabel.includes('v42'));
  assert.ok(primaryWriters[0].detailLabel.includes('3 poste(s)'));

  const auditLayer = summary.layers.find((layer) => layer.id === 'temporal_audit');
  assert.ok(auditLayer);
  assert.equal(auditLayer.writePolicy, 'Lecture seule stricte');
  assert.equal(auditLayer.isPrimaryWriter, false);
  assert.equal(auditLayer.tone, 'readonly');
  assert.ok(auditLayer.statusLabel.includes('14 événement(s)'));
});

test('Offline / Solo mode designates Browser DataGateway IndexedDB as active local writer', () => {
  const summary = buildStorageAuthoritySummary(
    makeBaseInput({
      hostOnline: false,
      hostVersion: null,
      hostConnectedClients: 0,
      hostPrimaryIp: null,
      pendingSyncQueueCount: 2,
      browserPersisted: false,
    })
  );

  assert.equal(summary.activeWriterLabel, 'Base Locale Navigateur (IndexedDB)');
  assert.equal(summary.activeWriterTone, 'ready');
  assert.equal(summary.hasAttentionWarning, false);

  const primaryWriters = summary.layers.filter((layer) => layer.isPrimaryWriter);
  assert.equal(primaryWriters.length, 1);
  assert.equal(primaryWriters[0].id, 'browser_datagateway');
  assert.equal(primaryWriters[0].writePolicy, 'Écriture active (local)');
  assert.ok(primaryWriters[0].detailLabel.includes('2 en attente LAN'));
});

test('Conflict or browser write failure raises attention warning without inventing dual writers', () => {
  const conflictSummary = buildStorageAuthoritySummary(
    makeBaseInput({
      hasUnresolvedConflict: true,
      lastSyncStatus: 'CONFLICT',
    })
  );

  assert.equal(conflictSummary.hasAttentionWarning, true);
  assert.equal(conflictSummary.activeWriterTone, 'warning');
  assert.ok(conflictSummary.attentionMessage?.includes('Conflit de révision'));
  assert.equal(conflictSummary.layers.filter((l) => l.isPrimaryWriter).length, 1);

  const failedStorageSummary = buildStorageAuthoritySummary(
    makeBaseInput({
      hostOnline: false,
      browserFailedKeysCount: 2,
    })
  );

  assert.equal(failedStorageSummary.hasAttentionWarning, true);
  assert.equal(failedStorageSummary.activeWriterTone, 'warning');
  assert.ok(failedStorageSummary.attentionMessage?.includes('2 clé(s)'));
  const browserLayer = failedStorageSummary.layers.find((l) => l.id === 'browser_datagateway');
  assert.equal(browserLayer?.tone, 'warning');
});

test('Connected GMAO_Data disk folder and linked Excel remain strictly non-SSOT mirrors', () => {
  const folderSummary = buildStorageAuthoritySummary(
    makeBaseInput({
      folderConnected: true,
      folderLabel: 'GMAO_Data_Usine',
      folderDirtyFilesCount: 1,
      folderLastSyncAt: '2026-12-29T09:10:00.000Z',
    })
  );

  const diskLayer = folderSummary.layers.find((l) => l.id === 'disk_folder_excel');
  assert.ok(diskLayer);
  assert.equal(diskLayer.isPrimaryWriter, false);
  assert.equal(
    diskLayer.writePolicy,
    'Miroir uniquement (non-SSOT · sans auto-chargement au boot)'
  );
  assert.ok(diskLayer.roleLabel.includes('LOCAL_FOLDER_MIRROR'));
  assert.equal(diskLayer.tone, 'warning');
  assert.ok(diskLayer.statusLabel.includes('1 fichier(s) à écrire'));
  assert.ok(diskLayer.detailLabel.includes('GMAO_Data_Usine'));

  const excelOnlySummary = buildStorageAuthoritySummary(
    makeBaseInput({
      folderConnected: false,
      linkedExcelFileName: 'Stock_PDR_Usine.xlsx',
    })
  );
  const excelLayer = excelOnlySummary.layers.find((l) => l.id === 'disk_folder_excel');
  assert.equal(excelLayer?.statusLabel, 'Classeur Excel lié');
  assert.equal(excelLayer?.detailLabel, 'Stock_PDR_Usine.xlsx');
  assert.equal(excelLayer?.isPrimaryWriter, false);
});

test('G0-08 & G0-06: memory-degraded renders distinct warning state (not localstorage-fallback) and exposes device-local policy keys', () => {
  const degradedSummary = buildStorageAuthoritySummary(
    makeBaseInput({
      hostOnline: false,
      browserEngine: 'memory-degraded',
      browserPersisted: false,
      browserFailedKeysCount: 0,
    })
  );

  assert.equal(
    degradedSummary.activeWriterLabel,
    'Mémoire Navigateur Dégradée (Volatil — Non persisté)'
  );
  assert.equal(degradedSummary.activeWriterTone, 'warning');
  assert.equal(degradedSummary.hasAttentionWarning, true);
  assert.ok(degradedSummary.attentionMessage?.includes('Mode mémoire dégradée'));
  assert.deepEqual(degradedSummary.deviceLocalOnlyKeys, [
    'cycle_count_sessions',
    'sla_policy_config',
  ]);

  const browserLayer = degradedSummary.layers.find((l) => l.id === 'browser_datagateway');
  assert.equal(browserLayer?.tone, 'warning');
  assert.ok(browserLayer?.detailLabel.includes('Mémoire dégradée (RAM — volatil)'));
  assert.ok(browserLayer?.detailLabel.includes('Non persisté'));
});
