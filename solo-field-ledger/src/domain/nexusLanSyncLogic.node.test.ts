import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBackoffDelayMs,
  createOutboxEntry,
  isCoordinatorRole,
  isSessionExpired,
  normalizeNexusHostUrl,
  requeueAuthBlockedEntries,
  resolveHostUrlSource,
  selectNextFlushableEntry,
  shouldInvalidateSessionOnAuthError,
  summarizeOutboxCounts,
  transitionOutboxEntryOnResult,
  type NexusLanSession,
} from './nexusLanSyncLogic';
import type { FieldLedgerReturnPayloadV1 } from './soloNexusBridge';

function makePayload(envelopeId: string): FieldLedgerReturnPayloadV1 {
  return {
    schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
    envelopeId,
    exportedAt: '2026-12-26T10:00:00.000Z',
    source: 'FIELD_LEDGER',
    operator: {
      fullName: 'Karim Field',
      employeeId: 'TECH-01',
      role: 'TECHNICIEN',
    },
    zones: [],
    machines: [],
    records: [],
    stockMovements: [],
  };
}

test('normalizeNexusHostUrl accepts http/https origins and strips paths/query/hash', () => {
  const lan = normalizeNexusHostUrl('http://192.168.1.42:3000/solo-mobile/?tab=backup#sync');
  assert.equal(lan.ok, true);
  assert.equal(lan.origin, 'http://192.168.1.42:3000');

  const tls = normalizeNexusHostUrl('https://gmao.atelier.local/api/v1');
  assert.equal(tls.ok, true);
  assert.equal(tls.origin, 'https://gmao.atelier.local');

  const fallback = normalizeNexusHostUrl('   ', 'http://localhost:3000/solo-mobile/');
  assert.equal(fallback.ok, true);
  assert.equal(fallback.origin, 'http://localhost:3000');
});

test('normalizeNexusHostUrl rejects unsafe schemes, embedded credentials, and malformed inputs', () => {
  for (const bad of [
    'javascript:alert(1)',
    'data:text/html,<h1>x</h1>',
    'file:///etc/passwd',
    'ftp://192.168.1.50',
    'http://user:pass@192.168.1.50:3000',
    'not-a-valid-url',
    '',
  ]) {
    const res = normalizeNexusHostUrl(bad);
    assert.equal(res.ok, false, `Expected rejection for ${bad}`);
    assert.equal(res.origin, '');
    assert.ok(res.error && res.error.length > 0);
  }
});

test('computeBackoffDelayMs grows exponentially with bounded jitter and cap', () => {
  const firstMin = computeBackoffDelayMs(0, 0);
  const firstMid = computeBackoffDelayMs(0, 0.5);
  const firstMax = computeBackoffDelayMs(0, 1);
  assert.equal(firstMin, 1600);
  assert.equal(firstMid, 2000);
  assert.equal(firstMax, 2400);

  const attempt3 = computeBackoffDelayMs(3, 0.5);
  assert.equal(attempt3, 16000);

  const capped = computeBackoffDelayMs(12, 1);
  assert.equal(capped, 60000);
});

test('outbox transitions cover acked, duplicate replay, 401/403 auth, 409 conflict, 400 invalid, and network backoff', () => {
  const base = createOutboxEntry(makePayload('env-001'), '2026-12-26T10:00:00.000Z');
  const nowMs = Date.parse('2026-12-26T10:01:00.000Z');

  // 1. Network error -> stays pending with backoff in the future
  const retried = transitionOutboxEntryOnResult(
    base,
    { kind: 'network_error', message: 'Offline' },
    nowMs,
    0.5
  );
  assert.equal(retried.status, 'pending');
  assert.equal(retried.attempts, 1);
  assert.equal(Date.parse(retried.nextRetryAtIso), nowMs + 2000);

  // 2. Auth expired (403) -> auth_required (pauses retries until login)
  const authBlocked = transitionOutboxEntryOnResult(
    retried,
    {
      kind: 'auth_required',
      httpStatus: 403,
      code: 'SERVER_SESSION_REQUIRED',
      message: 'Session required',
    },
    nowMs + 5000
  );
  assert.equal(authBlocked.status, 'auth_required');
  assert.equal(authBlocked.lastHttpStatus, 403);

  // 3. Requeue after login -> back to pending
  const [requeued] = requeueAuthBlockedEntries([authBlocked], '2026-12-26T10:02:00.000Z');
  assert.equal(requeued.status, 'pending');

  // 4. Stock negative conflict (409) -> conflict (never auto-retried) with structured stockViolations (G6-M1)
  const conflict = transitionOutboxEntryOnResult(
    requeued,
    {
      kind: 'conflict',
      httpStatus: 409,
      code: 'STOCK_NEGATIVE_PREVENTED',
      message: 'Stock insuffisant pour PDR-01',
      violations: [
        { ref: 'PDR-01', projectedStock: -2, available: 1 },
        { ref: '   ', projectedStock: -1, available: 0 },
      ],
    },
    nowMs + 10000
  );
  assert.equal(conflict.status, 'conflict');
  assert.equal(conflict.lastHttpStatus, 409);
  assert.deepEqual(conflict.stockViolations, [
    { ref: 'PDR-01', projectedStock: -2, available: 1 },
  ]);

  // 5. Invalid schema (400) -> failed
  const failed = transitionOutboxEntryOnResult(
    base,
    { kind: 'invalid', httpStatus: 400, message: 'Bad schema' },
    nowMs
  );
  assert.equal(failed.status, 'failed');

  // 6. Acked (including idempotent duplicate replay) clears stale stockViolations
  const acked = transitionOutboxEntryOnResult(
    conflict,
    {
      kind: 'acked',
      httpStatus: 200,
      envelopeId: 'env-001',
      alreadyIngested: true,
      governanceMode: 'MAKER_CHECKER_PENDING',
      version: 9,
    },
    nowMs + 15000
  );
  assert.equal(acked.status, 'acked');
  assert.equal(acked.alreadyIngested, true);
  assert.equal(acked.serverVersion, 9);
  assert.equal(acked.lastError, undefined);
  assert.equal(acked.stockViolations, undefined);
});

test('selectNextFlushableEntry picks oldest due pending envelope in FIFO order and skips blocked states', () => {
  const e1 = {
    ...createOutboxEntry(makePayload('env-old-backoff'), '2026-12-26T09:00:00.000Z'),
    nextRetryAtIso: '2026-12-26T10:05:00.000Z',
  };
  const e2 = createOutboxEntry(makePayload('env-due-first'), '2026-12-26T09:10:00.000Z');
  const e3 = createOutboxEntry(makePayload('env-due-second'), '2026-12-26T09:20:00.000Z');
  const e4 = {
    ...createOutboxEntry(makePayload('env-conflict'), '2026-12-26T08:00:00.000Z'),
    status: 'conflict' as const,
  };

  const nowMs = Date.parse('2026-12-26T10:00:00.000Z');
  const next = selectNextFlushableEntry([e3, e4, e1, e2], nowMs, false);
  assert.equal(next?.envelopeId, 'env-due-first');

  const forced = selectNextFlushableEntry([e3, e4, e1, e2], nowMs, true);
  assert.equal(forced?.envelopeId, 'env-old-backoff');

  const counts = summarizeOutboxCounts([e1, e2, e3, e4]);
  assert.equal(counts.total, 4);
  assert.equal(counts.pending, 3);
  assert.equal(counts.conflict, 1);
  assert.equal(counts.actionableCount, 4);
});

test('isSessionExpired and isCoordinatorRole enforce session lifetime and RBAC labels', () => {
  const nowMs = Date.parse('2026-12-26T12:00:00.000Z');
  const active: NexusLanSession = {
    token: 'GMAO1.test.sig',
    expiresAtIso: '2026-12-26T13:00:00.000Z',
    expiresInSec: 3600,
    mustChangePassword: false,
    actor: { sub: 'TECH-01', role: 'TECHNICIEN', name: 'Karim' },
  };
  assert.equal(isSessionExpired(active, nowMs), false);
  assert.equal(isSessionExpired(active, Date.parse('2026-12-26T12:59:50.000Z')), true);
  assert.equal(isSessionExpired(null, nowMs), true);

  assert.equal(isCoordinatorRole('ADMIN'), true);
  assert.equal(isCoordinatorRole('RESPONSABLE_MAINTENANCE'), true);
  assert.equal(isCoordinatorRole('TECHNICIEN'), false);
  assert.equal(isCoordinatorRole('VIEWER'), false);
});

test('resolveHostUrlSource distinguishes saved custom URL, same-origin auto, and unconfigured state', () => {
  assert.equal(
    resolveHostUrlSource('http://192.168.1.40:3000', 'http://192.168.1.40:3000'),
    'origin_auto'
  );
  assert.equal(
    resolveHostUrlSource('http://192.168.1.99:3000/solo-mobile/', 'http://192.168.1.40:3000'),
    'saved'
  );
  assert.equal(resolveHostUrlSource('', 'http://192.168.1.40:3000'), 'unconfigured');
  assert.equal(resolveHostUrlSource('ftp://bad.host', 'http://192.168.1.40:3000'), 'unconfigured');
});

test('shouldInvalidateSessionOnAuthError separates 401/session expiry from pure 403 role or PIN denials', () => {
  assert.equal(shouldInvalidateSessionOnAuthError(401), true);
  assert.equal(shouldInvalidateSessionOnAuthError(401, 'SESSION_EXPIRED'), true);
  assert.equal(shouldInvalidateSessionOnAuthError(403, 'SERVER_SESSION_REQUIRED'), true);
  assert.equal(shouldInvalidateSessionOnAuthError(403, 'SERVER_SESSION_INVALID'), true);
  assert.equal(shouldInvalidateSessionOnAuthError(403, 'FORBIDDEN'), false);
  assert.equal(shouldInvalidateSessionOnAuthError(403, 'SYNC_PIN_REQUIRED'), false);
  assert.equal(shouldInvalidateSessionOnAuthError(403), false);
  assert.equal(shouldInvalidateSessionOnAuthError(409, 'STOCK_NEGATIVE_PREVENTED'), false);
});

