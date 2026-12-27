import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseShellHashParam,
  resolveShellPolicy,
} from '../../core/shell/shellPolicy';
import {
  countDeduplicatedAuditEvents,
  mergeAndDeduplicateAuditEvents,
} from '../../presentation/pages/settings/utils/settingsAuditHelpers';

test('parseShellHashParam parses #mobile and #desktop and ignores unrelated hashes', () => {
  assert.equal(parseShellHashParam('#mobile'), 'mobile');
  assert.equal(parseShellHashParam('#DESKTOP'), 'desktop');
  assert.equal(parseShellHashParam('#settings'), null);
  assert.equal(parseShellHashParam(''), null);
});

test('resolveShellPolicy respects #mobile hash on a 1440px desktop viewport', () => {
  const result = resolveShellPolicy({
    search: '',
    hash: '#mobile',
    storage: null,
    env: { innerWidth: 1440, pointerCoarse: false, maxTouchPoints: 0 },
  });
  assert.equal(result.mode, 'mobile');
  assert.equal(result.resolved, 'mobile');
  assert.equal(result.source, 'query');
});

test('resolveShellPolicy gives ?shell=desktop higher precedence than #mobile hash', () => {
  const result = resolveShellPolicy({
    search: '?shell=desktop',
    hash: '#mobile',
    storage: null,
    env: { innerWidth: 390, pointerCoarse: true, maxTouchPoints: 5 },
  });
  assert.equal(result.mode, 'desktop');
  assert.equal(result.resolved, 'desktop');
});

test('mergeAndDeduplicateAuditEvents and countDeduplicatedAuditEvents eliminate double-counting on shared IDs', () => {
  const storeEvents = [
    {
      id: 'EVT-100',
      ts: '2026-12-26T10:00:00.000Z',
      actorId: 'ADMIN-01',
      actorName: 'Admin',
      actorRole: 'ADMIN',
      actionType: 'STOCK_ADJUSTED',
      entityType: 'STOCK',
      entityId: 'PDR-01',
      before: { qty: 10 },
      after: { qty: 12 },
    },
    {
      id: 'EVT-101',
      ts: '2026-12-26T11:00:00.000Z',
      actorId: 'ADMIN-01',
      actorName: 'Admin',
      actorRole: 'ADMIN',
      actionType: 'BACKUP_RESTORED',
      entityType: 'BACKUP_RESTORE',
      entityId: 'BKP-1',
      before: null,
      after: null,
    },
  ];
  const legacyLogs = [
    {
      id: 'EVT-100', // duplicate of store event
      ts: '2026-12-26T10:00:00.000Z',
      userId: 'ADMIN-01',
      action: 'STOCK_ADJUSTED',
      entity: 'STOCK',
      entityId: 'PDR-01',
    },
    {
      id: 'LEG-200',
      timestamp: '2026-12-26T09:00:00.000Z',
      userId: 'TECH-01',
      action: 'LEGACY_EDIT',
      entity: 'MACHINE',
      entityId: 'M-01',
    },
  ];

  assert.equal(countDeduplicatedAuditEvents(storeEvents, legacyLogs), 3);

  const allMerged = mergeAndDeduplicateAuditEvents(storeEvents, legacyLogs, 'ALL');
  assert.equal(allMerged.length, 3);
  assert.equal(allMerged[0]?.id, 'EVT-101');
  assert.equal(allMerged[1]?.id, 'EVT-100');
  assert.equal(allMerged[2]?.id, 'LEG-200');

  const filteredMachine = mergeAndDeduplicateAuditEvents(storeEvents, legacyLogs, 'MACHINE');
  assert.equal(filteredMachine.length, 1);
  assert.equal(filteredMachine[0]?.id, 'LEG-200');
});
