import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LS_LOCAL_SYNC_KEY,
  LS_MACHINES_KEY,
  LS_ZONES_KEY,
  MAX_SINGLE_MIRROR_KEY_BYTES,
  parseValidatedStorageJson,
  prepareValidatedMirrorEntries,
} from './localStorageMirrorGuard';

test('prepareValidatedMirrorEntries accepts valid Field Ledger payload and strips accidental auth fields from sync config', () => {
  const result = prepareValidatedMirrorEntries({
    machines: [{ id: 'm1', code: 'M-01', name: 'Presse 1' }],
    records: [{ id: 'r1', machineId: 'm1', title: 'Controle vibration' }],
    auditLogs: [{ id: 'a1', summary: 'Init OK' }],
    spareParts: [{ sku: '20-04-0001' }],
    zones: [{ id: 'z1', code: 'Z-A' }],
    localSyncConfig: {
      id: 'local_sync_config',
      mode: 'OFFLINE_ONLY',
      token: 'SHOULD_BE_STRIPPED',
      password: 'SECRET',
    },
  });

  assert.equal(result.ok, true);
  assert.ok(result.entries.length >= 6);
  const syncEntry = result.entries.find((e) => e.key === LS_LOCAL_SYNC_KEY);
  assert.ok(syncEntry);
  assert.equal(syncEntry.serialized.includes('SHOULD_BE_STRIPPED'), false);
  assert.equal(syncEntry.serialized.includes('SECRET'), false);
});

test('prepareValidatedMirrorEntries rejects malformed schemas, non-arrays, and prototype-polluting keys', () => {
  const badSchema = prepareValidatedMirrorEntries({
    machines: 'not-an-array',
    records: [],
    auditLogs: [],
    spareParts: [],
  });
  assert.equal(badSchema.ok, false);
  assert.equal(badSchema.reason, 'INVALID_SCHEMA');

  const badItem = prepareValidatedMirrorEntries({
    machines: [{ id: '', code: 'M-01', name: 'Bad' }],
    records: [],
    auditLogs: [],
    spareParts: [],
  });
  assert.equal(badItem.ok, false);
  assert.equal(badItem.reason, 'INVALID_SCHEMA');

  const polluted = JSON.parse(
    '{"machines":[{"id":"m1","code":"M1","name":"Press","__proto__":{"isAdmin":true}}],"records":[],"auditLogs":[],"spareParts":[]}'
  );
  const protoResult = prepareValidatedMirrorEntries(polluted);
  assert.equal(protoResult.ok, false);
  assert.equal(protoResult.reason, 'INVALID_SCHEMA');
});

test('prepareValidatedMirrorEntries rejects payloads exceeding mirror byte limit', () => {
  const hugeTitle = 'X'.repeat(MAX_SINGLE_MIRROR_KEY_BYTES + 100);
  const result = prepareValidatedMirrorEntries({
    machines: [{ id: 'm1', code: 'M-01', name: 'Press' }],
    records: [{ id: 'r1', machineId: 'm1', title: hugeTitle }],
    auditLogs: [],
    spareParts: [],
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'OVER_SIZE_LIMIT');
});

test('parseValidatedStorageJson enforces allowlist, root type, size cap, and blocks prototype pollution', () => {
  assert.equal(parseValidatedStorageJson('unknown_untrusted_key', '[]', 'array'), null);
  assert.equal(parseValidatedStorageJson(LS_ZONES_KEY, '{"not":"an-array"}', 'array'), null);
  assert.equal(parseValidatedStorageJson(LS_LOCAL_SYNC_KEY, '["not","object"]', 'object'), null);
  assert.equal(
    parseValidatedStorageJson(
      LS_MACHINES_KEY,
      '[{"id":"m1","__proto__":{"polluted":true}}]',
      'array'
    ),
    null
  );
  assert.equal(
    parseValidatedStorageJson(
      LS_MACHINES_KEY,
      '[' + '"a",'.repeat(Math.ceil(MAX_SINGLE_MIRROR_KEY_BYTES / 3)) + ']',
      'array'
    ),
    null
  );

  const valid = parseValidatedStorageJson<Array<{ id: string }>>(
    LS_MACHINES_KEY,
    '[{"id":"m1","code":"M1","name":"Press"}]',
    'array'
  );
  assert.equal(Array.isArray(valid), true);
  assert.equal(valid?.[0]?.id, 'm1');
});
