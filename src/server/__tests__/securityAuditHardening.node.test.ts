import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import {
  aes256GcmDecrypt,
  aes256GcmDecryptAsync,
  aes256GcmDecryptRaw,
  aes256GcmEncrypt,
  aes256GcmEncryptAsync,
  aes256GcmEncryptRaw,
  bytesToHex,
  hexToBytes,
  hmacSha256Hex,
  pbkdf2Sha256Bytes,
  pbkdf2Sha256Hex,
  sha256Hex,
} from '../../core/security/nativeCrypto.ts';
import {
  hashPasswordPBKDF2,
  isValidStoredPasswordHash,
  MAX_PBKDF2_ITERATIONS,
  MIN_PBKDF2_ITERATIONS,
  sanitizeIncomingAccountFields,
  sanitizeIncomingStateCredentials,
  verifyAccountCredentials,
} from '../../core/security/serverSession.ts';
import { SecurityService } from '../../core/security/SecurityService.tsx';
import { ROLES, normalizeRole } from '../../core/security/Roles.ts';
import { AuthorizationService } from '../../core/security/AuthorizationService.tsx';
import { sanitizeObject } from '../../utils/sanitize.tsx';
import {
  attachSoloSyncRoutes,
  resetSyncServerStateForTests,
  setSyncPinRequiredOverride,
} from '../../../solo-field-ledger/syncServerCore.ts';

function nodeAes256GcmEncrypt(
  key32: Uint8Array,
  iv12: Uint8Array,
  plaintext: Uint8Array,
  aad: Uint8Array = new Uint8Array(0)
): Uint8Array {
  const cipher = crypto.createCipheriv('aes-256-gcm', key32, iv12);
  if (aad.length > 0) cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return new Uint8Array(Buffer.concat([encrypted, tag]));
}

function nodeAes256GcmDecrypt(
  key32: Uint8Array,
  iv12: Uint8Array,
  cipherAndTag: Uint8Array,
  aad: Uint8Array = new Uint8Array(0)
): Uint8Array {
  const cipherLen = cipherAndTag.length - 16;
  const decipher = crypto.createDecipheriv('aes-256-gcm', key32, iv12);
  if (aad.length > 0) decipher.setAAD(aad);
  decipher.setAuthTag(cipherAndTag.subarray(cipherLen));
  return new Uint8Array(
    Buffer.concat([decipher.update(cipherAndTag.subarray(0, cipherLen)), decipher.final()])
  );
}

test('NIST FIPS 180-4 SHA-256 & RFC 4231 HMAC-SHA256 & PBKDF2-HMAC-SHA256 bit-exact conformance', () => {
  // Official NIST FIPS 180-4 SHA-256 vectors
  assert.equal(
    sha256Hex(''),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  );
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
  assert.equal(
    sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'
  );

  // Official RFC 4231 HMAC-SHA256 Test Case 1 & 2
  const rfc4231Key1 = hexToBytes('0b'.repeat(20));
  assert.equal(
    hmacSha256Hex('Hi There', rfc4231Key1),
    'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7'
  );
  assert.equal(
    hmacSha256Hex('what do ya want for nothing?', 'Jefe'),
    '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843'
  );

  // PBKDF2-HMAC-SHA256 cross-check against Node.js OpenSSL engine (both hex-decoded salt & raw UTF-8 salt)
  const saltHex = '0123456789abcdef0123456789abcdef';
  const expectedPbkdf2Hex = crypto
    .pbkdf2Sync('Password_Vector_2026!', Buffer.from(saltHex, 'hex'), 4096, 32, 'sha256')
    .toString('hex');
  assert.equal(pbkdf2Sha256Hex('Password_Vector_2026!', saltHex, 4096, 32), expectedPbkdf2Hex);

  // Official RFC 7914 / PBKDF2-HMAC-SHA256 vector: P="password", S="salt", c=4096, dkLen=32
  const expectedRfcVector = crypto.pbkdf2Sync('password', 'salt', 4096, 32, 'sha256').toString('hex');
  assert.equal(
    expectedRfcVector,
    'c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a'
  );
  assert.equal(
    bytesToHex(pbkdf2Sha256Bytes('password', 'salt', 4096, 32)),
    expectedRfcVector
  );
});

test('NIST SP 800-38D AES-256-GCM vectors, Node OpenSSL interoperability, tamper rejection & key-size guards', async () => {
  // Official NIST SP 800-38D Test Case 13 (AES-256-GCM, empty PT, empty AAD)
  const k13 = hexToBytes('00'.repeat(32));
  const iv13 = hexToBytes('00'.repeat(12));
  const out13 = aes256GcmEncryptRaw(k13, iv13, new Uint8Array(0));
  assert.equal(bytesToHex(out13), '530f8afbc74536b9a963b4f1c4cb738b');
  assert.deepEqual(out13, nodeAes256GcmEncrypt(k13, iv13, new Uint8Array(0)));

  // Official NIST SP 800-38D Test Case 14 (AES-256-GCM, 16-byte zero PT, empty AAD)
  const pt14 = hexToBytes('00'.repeat(16));
  const out14 = aes256GcmEncryptRaw(k13, iv13, pt14);
  assert.equal(
    bytesToHex(out14),
    'cea7403d4d606b6e074ec5d3baf39d18d0d1c8a799996bf0265b98b5d48ab919'
  );
  assert.deepEqual(out14, nodeAes256GcmEncrypt(k13, iv13, pt14));

  // Official NIST SP 800-38D Test Case 16 (AES-256-GCM, 60-byte multi-block PT + 20-byte AAD)
  const k16 = hexToBytes('feffe9928665731c6d6a8f9467308308feffe9928665731c6d6a8f9467308308');
  const iv16 = hexToBytes('cafebabefacedbaddecaf888');
  const pt16 = hexToBytes(
    'd9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a72' +
      '1c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b39'
  );
  const aad16 = hexToBytes('feedfacedeadbeeffeedfacedeadbeefabaddad2');
  const out16 = aes256GcmEncryptRaw(k16, iv16, pt16, aad16);
  const expectedCt16 =
    '522dc1f099567d07f47f37a32a84427d643a8cdcbfe5c0c97598a2bd2555d1aa' +
    '8cb08e48590dbb3da7b08b1056828838c5f61e6393ba7a0abcc9f662';
  const expectedTag16 = '76fc6ece0f4e1768cddf8853bb2d551b';
  assert.equal(bytesToHex(out16), expectedCt16 + expectedTag16);
  assert.deepEqual(out16, nodeAes256GcmEncrypt(k16, iv16, pt16, aad16));

  // Cross-decrypt Node ciphertext with nativeCrypto & vice versa
  assert.deepEqual(aes256GcmDecryptRaw(k16, iv16, nodeAes256GcmEncrypt(k16, iv16, pt16, aad16), aad16), pt16);
  assert.deepEqual(nodeAes256GcmDecrypt(k16, iv16, out16, aad16), pt16);

  // 1-bit tamper in ciphertext, auth tag, or AAD MUST fail authentication before returning plaintext
  const tamperedCipher = new Uint8Array(out16);
  tamperedCipher[0] ^= 0x01;
  assert.throws(() => aes256GcmDecryptRaw(k16, iv16, tamperedCipher, aad16), /authentication failed/i);

  const tamperedTag = new Uint8Array(out16);
  tamperedTag[tamperedTag.length - 1] ^= 0x80;
  assert.throws(() => aes256GcmDecryptRaw(k16, iv16, tamperedTag, aad16), /authentication failed/i);

  const tamperedAad = new Uint8Array(aad16);
  tamperedAad[0] ^= 0x01;
  assert.throws(() => aes256GcmDecryptRaw(k16, iv16, out16, tamperedAad), /authentication failed/i);

  // Invalid key/IV length guards (make illegal states unrepresentable)
  assert.throws(() => aes256GcmEncryptRaw(new Uint8Array(16), iv16, pt16), /32-byte/);
  assert.throws(() => aes256GcmDecryptRaw(new Uint8Array(16), iv16, out16), /32-byte/);
  assert.throws(() => aes256GcmEncryptRaw(k16, new Uint8Array(8), pt16), /12-byte/);

  // Cross-interoperability between pure-JS AG1 envelope and Web Crypto subtle async AG1 envelope
  const passphrase = 'Nexus-Industrial-Vault-Pass-2026!';
  const secretPayload = JSON.stringify({ workOrder: 'BT-2026-099', loto: true });
  const asyncEncrypted = await aes256GcmEncryptAsync(secretPayload, passphrase);
  assert.ok(asyncEncrypted.startsWith('AG1:'));
  assert.equal(aes256GcmDecrypt(asyncEncrypted, passphrase), secretPayload);

  const syncEncrypted = aes256GcmEncrypt(secretPayload, passphrase);
  assert.equal(await aes256GcmDecryptAsync(syncEncrypted, passphrase), secretPayload);
});

test('PoC #1: rejects bare unsalted SHA-256 and PBKDF2 iteration downgrades on server & client', async () => {
  const strongPass = 'Atelier_Secure_2026!';
  const saltHex = '0123456789abcdef0123456789abcdef';

  // Attack 1A: bare unsalted 64-hex SHA-256 digest
  const bareSha256 = sha256Hex(strongPass);
  assert.equal(verifyAccountCredentials({ id: 'U1', passwordHash: bareSha256 }, strongPass, true).valid, false);
  assert.equal(verifyAccountCredentials({ id: 'U1', passwordHash: bareSha256 }, strongPass, false).valid, false);
  assert.equal(await SecurityService.comparePassword(strongPass, bareSha256), false);

  // Attack 1B: PBKDF2 iteration downgrade to 1 iteration
  const iter1Hash = `pbkdf2:v1:${saltHex}:1:${pbkdf2Sha256Hex(strongPass, saltHex, 1, 32)}`;
  assert.equal(isValidStoredPasswordHash(iter1Hash), false);
  assert.equal(verifyAccountCredentials({ id: 'U1', passwordHash: iter1Hash }, strongPass, false).valid, false);
  assert.equal(await SecurityService.comparePassword(strongPass, iter1Hash), false);

  // Attack 1C: PBKDF2 iteration downgrade below floor (999) and CPU-DoS ceiling (> 1,000,000)
  const iter999Hash = `pbkdf2:v1:${saltHex}:999:${pbkdf2Sha256Hex(strongPass, saltHex, 999, 32)}`;
  const iterDosHash = `pbkdf2:v1:${saltHex}:2000000:${'aa'.repeat(32)}`;
  assert.equal(isValidStoredPasswordHash(iter999Hash), false);
  assert.equal(isValidStoredPasswordHash(iterDosHash), false);
  assert.equal(verifyAccountCredentials({ id: 'U1', passwordHash: iter999Hash }, strongPass, false).valid, false);
  assert.equal(verifyAccountCredentials({ id: 'U1', passwordHash: iterDosHash }, strongPass, false).valid, false);
  assert.equal(await SecurityService.comparePassword(strongPass, iter999Hash), false);
  assert.equal(await SecurityService.comparePassword(strongPass, iterDosHash), false);

  // Valid bounded PBKDF2 succeeds & low-iteration legacy PBKDF2 is flagged for upgrade
  const valid10k = `pbkdf2:v1:${saltHex}:10000:${pbkdf2Sha256Hex(strongPass, saltHex, 10000, 32)}`;
  assert.equal(MIN_PBKDF2_ITERATIONS, 1_000);
  assert.equal(MAX_PBKDF2_ITERATIONS, 1_000_000);
  assert.equal(isValidStoredPasswordHash(valid10k), true);
  const check10k = verifyAccountCredentials({ id: 'U1', passwordHash: valid10k }, strongPass, false);
  assert.equal(check10k.valid, true);
  assert.equal(check10k.needsRehash, true);
  assert.equal(await SecurityService.comparePassword(strongPass, valid10k), true);
  assert.equal(SecurityService.isLegacyHash(valid10k), true);

  const serverHash600k = hashPasswordPBKDF2(strongPass);
  const check600k = verifyAccountCredentials({ id: 'U1', passwordHash: serverHash600k }, strongPass, true);
  assert.equal(check600k.valid, true);
  assert.equal(check600k.needsRehash, false);

  const standard600k = await SecurityService.hashPassword(strongPass);
  assert.equal(await SecurityService.comparePassword(strongPass, standard600k), true);
  assert.equal(SecurityService.isLegacyHash(standard600k), false);
});

test('PoC #2: write-path sanitization strips secret fields, scrubs technicians, and rejects weak hashes', () => {
  const validHash = `pbkdf2:v1:${'ab'.repeat(16)}:600000:${'cd'.repeat(32)}`;
  const bareSha256 = sha256Hex('AnyPass_2026!');
  const iter1Hash = `pbkdf2:v1:${'ab'.repeat(16)}:1:${'cd'.repeat(32)}`;

  const cleanedUsers = sanitizeIncomingAccountFields('users', [
    {
      id: 'USR-1',
      username: 'sup1',
      passwordHash: validHash,
      defaultPass: '1234',
      pin: '9999',
      pinHash: 'deadbeef',
      resetToken: 'tok-leak',
      securityAnswer: 'blue',
      secret: 's3cr3t',
      apiKey: 'ak-1',
      password: 'plaintext-password',
      plainPassword: 'plaintext-password-2',
    },
    { id: 'USR-2', username: 'weak-sha', passwordHash: bareSha256 },
    { id: 'USR-3', username: 'weak-iter1', passwordHash: iter1Hash },
    { id: 'USR-4', username: 'seed', passwordHash: 'pbkdf2:v1:abc:100000:admin_init_seed' },
  ]);

  assert.equal(cleanedUsers[0].passwordHash, validHash);
  for (const forbidden of [
    'defaultPass',
    'pin',
    'pinHash',
    'resetToken',
    'securityAnswer',
    'secret',
    'apiKey',
    'password',
    'plainPassword',
  ]) {
    assert.equal(cleanedUsers[0][forbidden], undefined, `Expected ${forbidden} to be stripped`);
  }
  assert.equal(cleanedUsers[1].passwordHash, null);
  assert.equal(cleanedUsers[2].passwordHash, null);
  assert.equal(cleanedUsers[3].passwordHash, null);

  const cleanedState = sanitizeIncomingStateCredentials({
    technicians: [{ id_technician: 'T-1', nom: 'Ali', passwordHash: validHash, pin: '4321' }],
    authAccounts: [{ id: 'A-1', passwordHash: iter1Hash, apiKey: 'leak' }],
  });
  assert.equal(cleanedState.technicians[0].passwordHash, undefined);
  assert.equal(cleanedState.technicians[0].pin, undefined);
  assert.equal(cleanedState.authAccounts[0].passwordHash, null);
  assert.equal(cleanedState.authAccounts[0].apiKey, undefined);
});

test('PoC #3: sanitizeObject preserves industrial refs while neutralizing XSS and prototype pollution, and SYSTEM_OFFLINE stays least-privilege', () => {
  const hostile = JSON.parse(
    '{"__proto__":{"polluted":true},"ref":"SKF 6205/2RS","code_pdr":"A&B-01","designation":"Pompe <script>alert(1)</script>"}'
  );
  const clean = sanitizeObject(hostile);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal(clean.ref, 'SKF 6205/2RS');
  assert.equal(clean.code_pdr, 'A&B-01');
  assert.ok(!String(clean.designation).includes('<script>'));

  assert.equal(normalizeRole('SYSTEM_OFFLINE'), ROLES.SYSTEM_OFFLINE);
  assert.equal(normalizeRole('SYSTÈME_HORS_LIGNE'), ROLES.SYSTEM_OFFLINE);
  assert.notEqual(normalizeRole('SYSTEM_OFFLINE'), ROLES.ADMIN);
  assert.equal(AuthorizationService.hasPermission('SYSTEM_OFFLINE', 'stock.delete'), false);
  assert.equal(AuthorizationService.hasPermission('SYSTEM_OFFLINE', 'movement.create'), false);
});

test('PoC #5: syncServerCore rejects weak <4-char PINs in all modes and enforces PIN in production', async () => {
  resetSyncServerStateForTests();
  const app = express();
  app.use(express.json());
  attachSoloSyncRoutes(app, 0);
  const server = http.createServer(app);

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Non-production mode: supplying a short weak PIN ("12") must still be rejected
    setSyncPinRequiredOverride(false);
    const shortPinRes = await fetch(`${baseUrl}/api/sync/room/ATELIER-SEC-1/packet`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sync-pin': '12' },
      body: JSON.stringify({
        schema: 'GMAO_LAN_PEER_V1',
        kind: 'KNOWLEDGE_NOTE',
        packetId: 'PKT-SHORT-PIN',
        title: 'Test',
      }),
    });
    assert.equal(shortPinRes.status, 403);
    const shortPinJson = (await shortPinRes.json()) as { code?: string };
    assert.equal(shortPinJson.code, 'PIN_REQUIRED');

    // Production mode: open room without PIN is rejected; >=4-char PIN binds room; wrong PIN rejected
    setSyncPinRequiredOverride(true);
    const noPinRes = await fetch(`${baseUrl}/api/sync/room/ATELIER-SEC-2/packet`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        schema: 'GMAO_LAN_PEER_V1',
        kind: 'KNOWLEDGE_NOTE',
        packetId: 'PKT-NO-PIN',
        title: 'Test',
      }),
    });
    assert.equal(noPinRes.status, 403);

    const validBindRes = await fetch(`${baseUrl}/api/sync/room/ATELIER-SEC-2/packet`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sync-pin': '7391' },
      body: JSON.stringify({
        schema: 'GMAO_LAN_PEER_V1',
        kind: 'KNOWLEDGE_NOTE',
        packetId: 'PKT-VALID-PIN',
        title: 'Valid',
      }),
    });
    assert.equal(validBindRes.status, 200);

    const wrongPinRes = await fetch(`${baseUrl}/api/sync/room/ATELIER-SEC-2/state`, {
      headers: { 'x-sync-pin': '0000' },
    });
    assert.equal(wrongPinRes.status, 403);
  } finally {
    resetSyncServerStateForTests();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
