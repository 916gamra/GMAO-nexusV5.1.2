// @vitest-environment node
/**
 * Security Closure Verification Tests (SEC-VERIFY-CLOSURES)
 *
 * Proves, with automated assertions, that every verified vulnerability from the
 * security review has been closed:
 *
 *  1. Server `verifyAccountCredentials` rejects bare unsalted SHA-256 and enforces
 *     PBKDF2 iteration bounds [1,000, 1,000,000], flagging sub-standard hashes for rehash.
 *  2. `hashPasswordPBKDF2` produces canonical `pbkdf2:v1:` envelopes at 600,000 iterations.
 *  3. Client `SecurityService.comparePassword` rejects bare SHA-256 and PBKDF2 bounds violations.
 *  4. `aes256GcmEncryptRaw` / `aes256GcmDecryptRaw` reject non-32-byte keys.
 *  5. `resolveActiveActorContext` defaults to least-privilege `SYSTEM_OFFLINE` (not ADMIN).
 *  6. `checkAndBindRoomPin` enforces a 4-char minimum PIN and fails closed on un-PIN'd rooms.
 *  7. `sanitizeIncomingAccountFields` strips ALL credential secrets on write (injection gap).
 *  8. `sanitizeObject` preserves identifier keys/values (industrial-ID round-trip) while
 *     still escaping display-oriented strings (XSS).
 *  9. `SYSTEM_OFFLINE` is a canonical, normalizable role.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  verifyAccountCredentials,
  hashPasswordPBKDF2,
  sanitizeIncomingAccountFields,
} from '../serverSession';
import { SecurityService } from '../SecurityService';
import {
  aes256GcmEncryptRaw,
  aes256GcmDecryptRaw,
  pbkdf2Sha256Hex,
  randomBytesHex,
  PBKDF2_STANDARD_ITERATIONS,
} from '../nativeCrypto';
import { resolveActiveActorContext } from '../../../store/slices/storeBootstrapSlice';
import { sanitizeObject, sanitizeString } from '../../../utils/sanitize';
import { checkAndBindRoomPin, type SyncRoomState } from '../../../../solo-field-ledger/syncServerCore';
import { normalizeRole, ROLES } from '../Roles';

function makePbkdf2Hash(plainPassword: string, iterations = PBKDF2_STANDARD_ITERATIONS): string {
  const saltHex = randomBytesHex(16);
  const hashHex = pbkdf2Sha256Hex(plainPassword, saltHex, iterations, 32);
  return `pbkdf2:v1:${saltHex}:${iterations}:${hashHex}`;
}

function makeLegacySha256(plainPassword: string): string {
  // Bare unsalted SHA-256 (64 hex chars) — the legacy format that must be rejected.
  const { createHash } = require('crypto');
  return createHash('sha256').update(plainPassword).digest('hex');
}

function makeRoom(): SyncRoomState {
  return {
    roomCode: 'ROOM-1',
    pinSalt: null,
    pinHashHex: null,
    seqCounter: 0,
    peers: new Map(),
    history: [],
    packetIds: new Set(),
    updatedAtMs: Date.now(),
  };
}

describe('SEC-VERIFY: Server credential verification (weak-hash removal + PBKDF2 bounds)', () => {
  it('rejects bare unsalted 64-hex SHA-256 digests (no longer authenticates)', () => {
    const legacyHash = makeLegacySha256('correct horse battery staple');
    expect(legacyHash).toMatch(/^[0-9a-f]{64}$/);
    const result = verifyAccountCredentials({ passwordHash: legacyHash }, 'correct horse battery staple');
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('INVALID_CREDENTIALS');
  });

  it('accepts a modern PBKDF2 hash at the standard 600,000 iterations and reports no rehash', () => {
    const hash = makePbkdf2Hash('s3cret-pass');
    const result = verifyAccountCredentials({ passwordHash: hash }, 's3cret-pass');
    expect(result.valid).toBe(true);
    expect(result.needsRehash).toBe(false);
  });

  it('flags sub-standard PBKDF2 hashes (< 600,000) for transparent rehash', () => {
    const weakHash = makePbkdf2Hash('s3cret-pass', 1000);
    const result = verifyAccountCredentials({ passwordHash: weakHash }, 's3cret-pass');
    expect(result.valid).toBe(true);
    expect(result.needsRehash).toBe(true);
  });

  it('rejects PBKDF2 hashes with iterations below the 1,000 floor', () => {
    // iterations = 1 is the degenerate case that must be refused.
    const saltHex = randomBytesHex(16);
    const hashHex = pbkdf2Sha256Hex('s3cret-pass', saltHex, 1, 32);
    const hash = `pbkdf2:v1:${saltHex}:1:${hashHex}`;
    const result = verifyAccountCredentials({ passwordHash: hash }, 's3cret-pass');
    expect(result.valid).toBe(false);
  });

  it('rejects PBKDF2 hashes with iterations above the 1,000,000 ceiling', () => {
    const saltHex = randomBytesHex(16);
    const hashHex = pbkdf2Sha256Hex('s3cret-pass', saltHex, 1000001, 32);
    const hash = `pbkdf2:v1:${saltHex}:1000001:${hashHex}`;
    const result = verifyAccountCredentials({ passwordHash: hash }, 's3cret-pass');
    expect(result.valid).toBe(false);
  });

  it('still rejects prohibited default passwords and init-seed markers', () => {
    const hash = makePbkdf2Hash('admin');
    const defaultResult = verifyAccountCredentials({ passwordHash: hash }, 'admin');
    expect(defaultResult.valid).toBe(false);
    expect(defaultResult.reason).toBe('PROHIBITED_DEFAULT_PASSWORD_IN_PROD');

    const seedResult = verifyAccountCredentials({ passwordHash: '_init_seed:deadbeef' }, 'whatever');
    expect(seedResult.valid).toBe(false);
    expect(seedResult.reason).toBe('NO_CREDENTIAL_HASH');
  });

  it('hashPasswordPBKDF2 produces a canonical envelope at 600,000 iterations', () => {
    const hash = hashPasswordPBKDF2('brand-new-pass');
    const parts = hash.split(':');
    expect(parts).toHaveLength(5);
    expect(parts[0]).toBe('pbkdf2');
    expect(parts[1]).toBe('v1');
    expect(parts[3]).toBe(String(PBKDF2_STANDARD_ITERATIONS));
    // The produced hash must verify against the same password.
    const verify = verifyAccountCredentials({ passwordHash: hash }, 'brand-new-pass');
    expect(verify.valid).toBe(true);
    expect(verify.needsRehash).toBe(false);
  });
});

describe('SEC-VERIFY: Client comparePassword (weak-hash removal + PBKDF2 bounds)', () => {
  it('rejects bare unsalted 64-hex SHA-256 digests', async () => {
    const legacyHash = makeLegacySha256('client-pass');
    expect(legacyHash).toMatch(/^[0-9a-f]{64}$/);
    const ok = await SecurityService.comparePassword('client-pass', legacyHash);
    expect(ok).toBe(false);
  });

  it('accepts a modern PBKDF2 hash at 600,000 iterations', async () => {
    const hash = makePbkdf2Hash('client-pass');
    const ok = await SecurityService.comparePassword('client-pass', hash);
    expect(ok).toBe(true);
  });

  it('rejects PBKDF2 hashes below the 1,000 iteration floor', async () => {
    const saltHex = randomBytesHex(16);
    const hashHex = pbkdf2Sha256Hex('client-pass', saltHex, 500, 32);
    const hash = `pbkdf2:v1:${saltHex}:500:${hashHex}`;
    const ok = await SecurityService.comparePassword('client-pass', hash);
    expect(ok).toBe(false);
  });

  it('rejects PBKDF2 hashes above the 1,000,000 iteration ceiling', async () => {
    const saltHex = randomBytesHex(16);
    const hashHex = pbkdf2Sha256Hex('client-pass', saltHex, 2000000, 32);
    const hash = `pbkdf2:v1:${saltHex}:2000000:${hashHex}`;
    const ok = await SecurityService.comparePassword('client-pass', hash);
    expect(ok).toBe(false);
  });

  it('rejects bcrypt ($2) hashes (unsupported, fail-closed)', async () => {
    const ok = await SecurityService.comparePassword('anything', '$2a$10$abcdefghijklmnopqrstuv');
    expect(ok).toBe(false);
  });
});

describe('SEC-VERIFY: AES-256-GCM strict key-length enforcement', () => {
  const goodKey = new Uint8Array(32).fill(0x42);
  const goodIv = new Uint8Array(12).fill(0x01);
  const enc = new TextEncoder();

  it('encrypt/decrypt round-trips correctly with a valid 32-byte key', () => {
    const plaintext = enc.encode('hello GMAO secure vault');
    const cipher = aes256GcmEncryptRaw(goodKey, goodIv, plaintext);
    const recovered = aes256GcmDecryptRaw(goodKey, goodIv, cipher);
    expect(Array.from(recovered)).toEqual(Array.from(plaintext));
  });

  it('aes256GcmEncryptRaw throws on a non-32-byte key (too short)', () => {
    const shortKey = new Uint8Array(16);
    expect(() => aes256GcmEncryptRaw(shortKey, goodIv, enc.encode('x'))).toThrow(/32-byte/);
  });

  it('aes256GcmEncryptRaw throws on a non-32-byte key (too long)', () => {
    const longKey = new Uint8Array(64);
    expect(() => aes256GcmEncryptRaw(longKey, goodIv, enc.encode('x'))).toThrow(/32-byte/);
  });

  it('aes256GcmDecryptRaw throws on a non-32-byte key', () => {
    const shortKey = new Uint8Array(16);
    const cipher = aes256GcmEncryptRaw(goodKey, goodIv, enc.encode('secret'));
    expect(() => aes256GcmDecryptRaw(shortKey, goodIv, cipher)).toThrow(/32-byte/);
  });

  it('still enforces the 12-byte IV requirement', () => {
    const badIv = new Uint8Array(8);
    expect(() => aes256GcmEncryptRaw(goodKey, badIv, enc.encode('x'))).toThrow(/12-byte/);
  });
});

describe('SEC-VERIFY: resolveActiveActorContext defaults to SYSTEM_OFFLINE (not ADMIN)', () => {
  beforeEach(() => {
    // Ensure no session is present so the fallback path is exercised.
    try {
      SecurityService.removeSecure?.('gmao_session_v2');
    } catch {
      /* noop */
    }
    try {
      localStorage?.removeItem?.('gmao_session_v2');
      sessionStorage?.removeItem?.('gmao_session_v2');
    } catch {
      /* noop */
    }
  });

  it('returns a SYSTEM_OFFLINE actor with least-privilege role when no session exists', () => {
    const ctx = resolveActiveActorContext();
    expect(ctx.actorRole).toBe('SYSTEM_OFFLINE');
    expect(ctx.actorId).toBe('SYSTEM_OFFLINE');
    // Crucially: must NOT default to the privileged ADMIN role.
    expect(ctx.actorRole).not.toBe('ADMIN');
  });
});

describe('SEC-VERIFY: sync-room PIN minimum length (4 chars) + fail-closed', () => {
  it('rejects a PIN shorter than 4 characters when binding a new room PIN', () => {
    const room = makeRoom();
    const ok = checkAndBindRoomPin(room, '123'); // 3 chars
    expect(ok).toBe(false);
    expect(room.pinHashHex).toBeNull();
  });

  it('rejects a 1-2 character PIN', () => {
    const room = makeRoom();
    expect(checkAndBindRoomPin(room, '1')).toBe(false);
    expect(room.pinHashHex).toBeNull();
  });

  it('binds a valid 4-character PIN on the first peer', () => {
    const room = makeRoom();
    const ok = checkAndBindRoomPin(room, '1234');
    expect(ok).toBe(true);
    expect(room.pinHashHex).not.toBeNull();
    expect(room.pinSalt).not.toBeNull();
  });

  it("fails closed when no PIN is bound and none is provided (un-PIN'd room)", () => {
    const room = makeRoom();
    const ok = checkAndBindRoomPin(room, '');
    expect(ok).toBe(false);
    expect(room.pinHashHex).toBeNull();
  });

  it('fails closed when no PIN is bound and none is provided (undefined)', () => {
    const room = makeRoom();
    expect(checkAndBindRoomPin(room, undefined)).toBe(false);
  });

  it('rejects a wrong PIN against a bound room', () => {
    const room = makeRoom();
    checkAndBindRoomPin(room, '1234');
    const ok = checkAndBindRoomPin(room, '9999');
    expect(ok).toBe(false);
  });

  it('accepts the correct PIN against a bound room', () => {
    const room = makeRoom();
    checkAndBindRoomPin(room, '1234');
    const ok = checkAndBindRoomPin(room, '1234');
    expect(ok).toBe(true);
  });

  it('rejects a too-short PIN even against a bound room', () => {
    const room = makeRoom();
    checkAndBindRoomPin(room, '1234');
    expect(checkAndBindRoomPin(room, '12')).toBe(false);
  });
});

describe('SEC-VERIFY: credential-write sanitization (injection gap closed)', () => {
  it('strips passwordHash, pin, pinHash, resetToken, securityAnswer, secret, apiKey on write', () => {
    const incoming = {
      id: 'u1',
      username: 'alice',
      passwordHash: 'pbkdf2:v1:deadbeef:600000:cafebabe',
      defaultPass: 'hunter2',
      pin: '1234',
      pinHash: 'abcd1234',
      resetToken: 'tok-xyz',
      securityAnswer: 'blue',
      secret: 'shhh',
      apiKey: 'key-1',
      role: 'TECHNICIEN',
    };
    const sanitized = sanitizeIncomingAccountFields('users', incoming) as Record<string, unknown>;
    expect(sanitized).not.toHaveProperty('passwordHash');
    expect(sanitized).not.toHaveProperty('defaultPass');
    expect(sanitized).not.toHaveProperty('pin');
    expect(sanitized).not.toHaveProperty('pinHash');
    expect(sanitized).not.toHaveProperty('resetToken');
    expect(sanitized).not.toHaveProperty('securityAnswer');
    expect(sanitized).not.toHaveProperty('secret');
    expect(sanitized).not.toHaveProperty('apiKey');
    // Non-credential fields are preserved.
    expect(sanitized.id).toBe('u1');
    expect(sanitized.username).toBe('alice');
    expect(sanitized.role).toBe('TECHNICIEN');
  });

  it('sanitizes arrays of account records', () => {
    const incoming = [
      { id: 'u1', passwordHash: 'pbkdf2:v1:x:600000:y', pin: '1' },
      { id: 'u2', passwordHash: 'pbkdf2:v1:x:600000:y' },
    ];
    const sanitized = sanitizeIncomingAccountFields('technicians', incoming) as Array<Record<string, unknown>>;
    expect(sanitized[0]).not.toHaveProperty('passwordHash');
    expect(sanitized[0]).not.toHaveProperty('pin');
    expect(sanitized[1]).not.toHaveProperty('passwordHash');
    expect(sanitized[0].id).toBe('u1');
    expect(sanitized[1].id).toBe('u2');
  });

  it('does not touch non-account entities', () => {
    const payload = { ref: 'R1', passwordHash: 'should-not-be-stripped' };
    const sanitized = sanitizeIncomingAccountFields('machines', payload);
    expect(sanitized).toBe(payload);
  });

  it('permits passwordHash only during authorized bootstrap (initial user creation)', () => {
    const bootstrapItem = {
      id: 'USR-ADMIN-1',
      nom: 'Admin Principal',
      role: 'ADMIN',
      passwordHash: 'pbkdf2:v1:abc:600000:validhash',
    };
    const sanitized = sanitizeIncomingAccountFields('users', bootstrapItem, {
      allowPasswordHash: true,
    }) as Record<string, unknown>;
    expect(sanitized.passwordHash).toBe('pbkdf2:v1:abc:600000:validhash');
    expect(sanitized.id).toBe('USR-ADMIN-1');
  });

  it('still rejects init-seed passwordHash even during bootstrap', () => {
    const seedItem = {
      id: 'USR-X',
      passwordHash: 'pbkdf2:v1:abc:600000:_init_seed_marker',
    };
    const sanitized = sanitizeIncomingAccountFields('users', seedItem, {
      allowPasswordHash: true,
    }) as Record<string, unknown>;
    expect(sanitized.passwordHash).toBeUndefined();
  });

  it('still strips other secrets even during bootstrap', () => {
    const item = {
      id: 'USR-Y',
      passwordHash: 'pbkdf2:v1:abc:600000:validhash',
      pin: '1234',
      apiKey: 'key-1',
    };
    const sanitized = sanitizeIncomingAccountFields('users', item, {
      allowPasswordHash: true,
    }) as Record<string, unknown>;
    expect(sanitized.passwordHash).toBe('pbkdf2:v1:abc:600000:validhash');
    expect(sanitized.pin).toBeUndefined();
    expect(sanitized.apiKey).toBeUndefined();
  });
});

describe('SEC-VERIFY: sanitizeObject preserves industrial IDs, escapes display text', () => {
  it('preserves identifier keys and identifier-like values verbatim (round-trip safe)', () => {
    const industrialId = 'MOT-ELEC/01';
    const payload = {
      ref: industrialId,
      id: 'ID-SORT-EXT-001',
      code: 'CTRL/PLC-07',
      designation: 'Moteur <script>alert(1)</script>',
    };
    const sanitized = sanitizeObject(payload) as Record<string, unknown>;
    // Identifiers preserved exactly (no HTML-escaping corruption).
    expect(sanitized.ref).toBe(industrialId);
    expect(sanitized.id).toBe('ID-SORT-EXT-001');
    expect(sanitized.code).toBe('CTRL/PLC-07');
    // Display text is still escaped (XSS protection retained).
    expect(sanitized.designation).not.toContain('<script>');
    expect(sanitized.designation).toContain('&lt;script&gt;');
  });

  it('does not escape object keys', () => {
    const payload = { 'weird"key': 'value' };
    const sanitized = sanitizeObject(payload) as Record<string, unknown>;
    expect(Object.keys(sanitized)[0]).toBe('weird"key');
  });

  it('sanitizeString still escapes dangerous HTML for display contexts', () => {
    const dirty = '<img src=x onerror=alert(1)>';
    const safe = sanitizeString(dirty);
    expect(safe).not.toContain('<img');
    expect(safe).toContain('&lt;img');
  });

  it('preserves identifier values nested in arrays', () => {
    const payload = [{ ref: 'A/B', designation: '<b>bold</b>' }];
    const sanitized = sanitizeObject(payload) as Array<Record<string, unknown>>;
    expect(sanitized[0].ref).toBe('A/B');
    expect(sanitized[0].designation).toContain('&lt;b&gt;');
  });
});

describe('SEC-VERIFY: SYSTEM_OFFLINE is a canonical, normalizable role', () => {
  it('normalizes SYSTEM_OFFLINE to the canonical SYSTEM_OFFLINE role', () => {
    expect(normalizeRole('SYSTEM_OFFLINE')).toBe(ROLES.SYSTEM_OFFLINE);
  });

  it('normalizes accented/aliased offline variants', () => {
    expect(normalizeRole('SYSTÈME_HORS_LIGNE')).toBe(ROLES.SYSTEM_OFFLINE);
    expect(normalizeRole('SYSTEME_HORS_LIGNE')).toBe(ROLES.SYSTEM_OFFLINE);
  });

  it('does not normalize SYSTEM_OFFLINE to ADMIN', () => {
    expect(normalizeRole('SYSTEM_OFFLINE')).not.toBe(ROLES.ADMIN);
  });
});
