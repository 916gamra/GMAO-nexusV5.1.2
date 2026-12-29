/**
 * Server-Issued HMAC-SHA256 Session Tokens & Credential Proof Helpers (SEC-LAN-P1)
 *
 * Zero-dependency cryptographic session issuance, verification, revocation, and
 * server-side credential verification using `nativeCrypto.ts` primitives.
 * Works identically across Node.js (`server.ts`) and browser/Vitest environments.
 */

import {
  bytesToBase64,
  base64ToBytes,
  constantTimeEqual,
  hmacSha256Hex,
  pbkdf2Sha256Hex,
  PBKDF2_MIN_ITERATIONS,
  PBKDF2_MAX_ITERATIONS,
  PBKDF2_STANDARD_ITERATIONS,
  randomBytesHex,
} from './nativeCrypto.ts';

export { constantTimeEqual };

export const SERVER_SESSION_STORAGE_KEY = 'gmao_server_session_v1';
export const DEFAULT_SERVER_SESSION_TTL_SECONDS = 10 * 60 * 60; // 10 hours
export const SENSITIVE_ROLES_SET = new Set<string>(['ADMIN', 'RESPONSABLE_MAINTENANCE']);
export const DEFAULT_MAX_SESSIONS_SENSITIVE = 1;
export const DEFAULT_MAX_SESSIONS_STANDARD = 3;

export function getMaxConcurrentSessionsForRole(role: string): number {
  const normalized = String(role || 'VIEWER').trim().toUpperCase();
  return SENSITIVE_ROLES_SET.has(normalized)
    ? DEFAULT_MAX_SESSIONS_SENSITIVE
    : DEFAULT_MAX_SESSIONS_STANDARD;
}

export const PROHIBITED_DEFAULT_PASSWORDS = new Set<string>([
  'admin',
  'magasinier',
  'viewer',
  'tech',
  '1234',
]);

const WEAK_SESSION_SECRETS = new Set<string>([
  '',
  'empty',
  'change-me',
  'changeme',
  'secret',
  'gmao',
  '1234',
  '123456',
  'admin',
  'password',
  'default',
  'token',
  'gmao_secret',
]);

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

export interface ServerSessionPayload {
  sub: string;
  role: string;
  name: string;
  sid: string;
  iat: number;
  exp: number;
}

export type ServerSessionVerifyReason =
  | 'MISSING'
  | 'MALFORMED'
  | 'INVALID_SIGNATURE'
  | 'EXPIRED'
  | 'REVOKED';

export interface ServerSessionVerifyResult {
  valid: boolean;
  reason?: ServerSessionVerifyReason;
  payload?: ServerSessionPayload;
}



function toBase64Url(input: string): string {
  const bytes = utf8Encoder.encode(input);
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(b64Url: string): string {
  const normalized = b64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  return utf8Decoder.decode(base64ToBytes(padded));
}

export function isWeakOrEmptySessionSecret(secret: unknown): boolean {
  if (typeof secret !== 'string') return true;
  const clean = secret.trim();
  if (clean.length < 16) return true;
  return WEAK_SESSION_SECRETS.has(clean.toLowerCase());
}

/**
 * Safely decodes the unverified payload of a `GMAO1.` token on the client solely
 * to inspect `exp`/`iat` for proactive refresh scheduling (never used for trust decisions).
 */
export function parseServerSessionPayloadUnsafe(token: string): ServerSessionPayload | null {
  try {
    const clean = typeof token === 'string' ? token.trim() : '';
    const parts = clean.split('.');
    if (parts.length !== 3 || parts[0] !== 'GMAO1' || !parts[1]) return null;
    const parsed = JSON.parse(fromBase64Url(parts[1]));
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.iat !== 'number'
    ) {
      return null;
    }
    return parsed as ServerSessionPayload;
  } catch {
    return null;
  }
}

/**
 * Resolves the server HMAC signing key with zero hardcoded fallback secrets:
 *  1. Explicit `GMAO_SESSION_SECRET` (if >= 16 chars and not weak).
 *  2. In `isProduction === true`, silent derivation / ephemeral keys are disabled:
 *     returns `MISSING_PRODUCTION_SECRET` so session issuance fails closed.
 *  3. In development: HMAC derivation from strong `GMAO_API_TOKEN`, then per-process CSPRNG key.
 */
export function resolveServerSessionSecret(params: {
  explicitSecret?: string;
  apiToken?: string;
  fallbackInstanceSecret?: string;
  isProduction?: boolean;
} = {}): {
  secret: string;
  source:
    | 'ENV_SESSION_SECRET'
    | 'DERIVED_FROM_API_TOKEN'
    | 'EPHEMERAL_INSTANCE'
    | 'MISSING_PRODUCTION_SECRET';
  missingInProduction?: boolean;
} {
  const explicit = typeof params.explicitSecret === 'string' ? params.explicitSecret.trim() : '';
  if (!isWeakOrEmptySessionSecret(explicit)) {
    return { secret: explicit, source: 'ENV_SESSION_SECRET' };
  }

  if (params.isProduction) {
    return {
      secret: '',
      source: 'MISSING_PRODUCTION_SECRET',
      missingInProduction: true,
    };
  }

  const apiToken = typeof params.apiToken === 'string' ? params.apiToken.trim() : '';
  if (apiToken.length >= 8 && !WEAK_SESSION_SECRETS.has(apiToken.toLowerCase())) {
    return {
      secret: hmacSha256Hex('gmao-lan-server-session-key-v1', apiToken),
      source: 'DERIVED_FROM_API_TOKEN',
    };
  }

  const fallback =
    typeof params.fallbackInstanceSecret === 'string' && params.fallbackInstanceSecret.trim().length >= 16
      ? params.fallbackInstanceSecret.trim()
      : randomBytesHex(32);

  return {
    secret: fallback,
    source: 'EPHEMERAL_INSTANCE',
  };
}

/**
 * Signs a server-issued session token (`GMAO1.<payloadB64Url>.<hmacSha256Hex>`).
 */
export function signServerSession(
  input: {
    sub: string;
    role: string;
    name?: string;
    ttlSeconds?: number;
    sid?: string;
  },
  secret: string,
  nowSec = Math.floor(Date.now() / 1000)
): { token: string; payload: ServerSessionPayload } {
  const cleanSub = String(input.sub || '').trim();
  if (!cleanSub) {
    throw new Error('Cannot sign server session without subject (sub).');
  }
  if (!secret || secret.length < 16) {
    throw new Error('Server session signing secret must be at least 16 characters.');
  }

  const ttl =
    typeof input.ttlSeconds === 'number' && Number.isFinite(input.ttlSeconds) && input.ttlSeconds > 0
      ? Math.floor(input.ttlSeconds)
      : DEFAULT_SERVER_SESSION_TTL_SECONDS;

  const payload: ServerSessionPayload = {
    sub: cleanSub,
    role: String(input.role || 'VIEWER').trim().toUpperCase(),
    name: String(input.name || cleanSub).trim().slice(0, 120),
    sid: String(input.sid || randomBytesHex(16)),
    iat: Math.floor(nowSec),
    exp: Math.floor(nowSec) + ttl,
  };

  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signingInput = `GMAO1.${encodedPayload}`;
  const signatureHex = hmacSha256Hex(signingInput, secret);
  return {
    token: `${signingInput}.${signatureHex}`,
    payload,
  };
}

/**
 * Verifies a server-issued session token's HMAC signature, expiration, and revocation status.
 */
export function verifyServerSession(
  token: string,
  secret: string,
  options: {
    nowSec?: number;
    revokedSessionIds?: Map<string, number> | Set<string>;
  } = {}
): ServerSessionVerifyResult {
  const cleanToken = typeof token === 'string' ? token.trim() : '';
  if (!cleanToken) {
    return { valid: false, reason: 'MISSING' };
  }

  const parts = cleanToken.split('.');
  if (parts.length !== 3 || parts[0] !== 'GMAO1' || !parts[1] || !parts[2]) {
    return { valid: false, reason: 'MALFORMED' };
  }

  const [, encodedPayload, providedSigHex] = parts;
  if (!/^[0-9a-f]{64}$/i.test(providedSigHex)) {
    return { valid: false, reason: 'MALFORMED' };
  }

  const expectedSigHex = hmacSha256Hex(`GMAO1.${encodedPayload}`, secret);
  if (!constantTimeEqual(providedSigHex.toLowerCase(), expectedSigHex.toLowerCase())) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  let parsed: any;
  try {
    parsed = JSON.parse(fromBase64Url(encodedPayload));
  } catch {
    return { valid: false, reason: 'MALFORMED' };
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    typeof parsed.sub !== 'string' ||
    !parsed.sub.trim() ||
    typeof parsed.role !== 'string' ||
    typeof parsed.sid !== 'string' ||
    !parsed.sid.trim() ||
    typeof parsed.iat !== 'number' ||
    typeof parsed.exp !== 'number'
  ) {
    return { valid: false, reason: 'MALFORMED' };
  }

  const nowSec = typeof options.nowSec === 'number' ? options.nowSec : Math.floor(Date.now() / 1000);
  if (nowSec >= parsed.exp) {
    return { valid: false, reason: 'EXPIRED', payload: parsed as ServerSessionPayload };
  }

  if (options.revokedSessionIds && options.revokedSessionIds.has(parsed.sid)) {
    return { valid: false, reason: 'REVOKED', payload: parsed as ServerSessionPayload };
  }

  return {
    valid: true,
    payload: {
      sub: parsed.sub.trim(),
      role: parsed.role.trim().toUpperCase(),
      name: String(parsed.name || parsed.sub).trim(),
      sid: parsed.sid.trim(),
      iat: parsed.iat,
      exp: parsed.exp,
    },
  };
}

/**
 * Extracts a server session token from `Authorization: Bearer <token>` or `X-GMAO-SESSION`.
 */
export function extractServerSessionToken(headers: Record<string, unknown> | undefined): string {
  if (!headers || typeof headers !== 'object') return '';

  let authHeader = '';
  let sessionHeader = '';
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    const raw = Array.isArray(value) ? value[0] : value;
    const str = typeof raw === 'string' ? raw.trim() : raw != null ? String(raw).trim() : '';
    if (lower === 'authorization') authHeader = str;
    if (lower === 'x-gmao-session') sessionHeader = str;
  }

  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader);
    if (match && match[1]) {
      return match[1].trim();
    }
  }
  return sessionHeader;
}

/**
 * Server-side PBKDF2-SHA256 password hashing producing the canonical
 * `pbkdf2:v1:<saltHex>:<iterations>:<hashHex>` envelope. Uses a cryptographically
 * random 16-byte salt and the standard 600,000-iteration count by default.
 */
export function hashPasswordPBKDF2(
  plainPassword: string,
  iterations = PBKDF2_STANDARD_ITERATIONS
): string {
  const cleanPass = String(plainPassword || '');
  if (!cleanPass) {
    throw new Error('hashPasswordPBKDF2: password is required.');
  }
  const clampedIter = Math.min(Math.max(iterations, PBKDF2_MIN_ITERATIONS), PBKDF2_MAX_ITERATIONS);
  const saltHex = randomBytesHex(16);
  const hashHex = pbkdf2Sha256Hex(cleanPass, saltHex, clampedIter, 32);
  return `pbkdf2:v1:${saltHex}:${clampedIter}:${hashHex}`;
}

/**
 * Verifies plain password credentials against a stored account record (`passwordHash`).
 * Supports:
 *  - `pbkdf2:v1:<saltHex>:<iterations>:<hashHex>`
 * Bare unsalted SHA-256 digests (legacy 64-hex) are REJECTED outright — they are
 * trivially crackable and must never authenticate a login. Init-seed markers and
 * prohibited default passwords are also rejected in every environment.
 *
 * When a valid `pbkdf2:v1:` hash is stored with fewer than `PBKDF2_STANDARD_ITERATIONS`
 * (600,000) rounds, the result carries `needsRehash: true` so the caller can transparently
 * upgrade the stored hash to the modern iteration count on a successful login.
 */
export function verifyAccountCredentials(
  account: any,
  plainPassword: string,
  _isProduction?: boolean
): { valid: boolean; reason?: string; isDefaultSeed?: boolean; needsRehash?: boolean } {
  const cleanPass = String(plainPassword || '').trim();
  if (!account || typeof account !== 'object' || !cleanPass) {
    return { valid: false, reason: 'INVALID_CREDENTIALS' };
  }

  if (PROHIBITED_DEFAULT_PASSWORDS.has(cleanPass.toLowerCase())) {
    return {
      valid: false,
      reason: 'PROHIBITED_DEFAULT_PASSWORD_IN_PROD',
      isDefaultSeed: true,
    };
  }

  const hashStr = String(account.passwordHash || '').trim();
  if (!hashStr || hashStr.includes('_init_seed')) {
    return { valid: false, reason: 'NO_CREDENTIAL_HASH' };
  }

  let isCryptographicMatch = false;
  let needsRehash = false;

  if (hashStr.startsWith('pbkdf2:v1:')) {
    const parts = hashStr.split(':');
    if (parts.length === 5) {
      const [, , saltHex, iterStr, expectedHashHex] = parts;
      const parsedIter = parseInt(iterStr, 10);
      // Enforce a sane iteration floor (1,000) and ceiling (1,000,000) to reject
      // degenerate under-strength PBKDF2 parameters.
      const iterations = Math.min(Math.max(parsedIter || 0, PBKDF2_MIN_ITERATIONS), PBKDF2_MAX_ITERATIONS);
      if (
        /^[0-9a-f]+$/i.test(saltHex) &&
        /^[0-9a-f]+$/i.test(expectedHashHex) &&
        Number.isFinite(parsedIter) &&
        parsedIter >= PBKDF2_MIN_ITERATIONS &&
        parsedIter <= PBKDF2_MAX_ITERATIONS
      ) {
        const derivedHex = pbkdf2Sha256Hex(cleanPass, saltHex, iterations, 32);
        isCryptographicMatch = constantTimeEqual(
          derivedHex.toLowerCase(),
          expectedHashHex.toLowerCase()
        );
        // Flag sub-standard iteration counts for transparent upgrade on success.
        needsRehash = parsedIter < PBKDF2_STANDARD_ITERATIONS;
      }
    }
  }
  // Legacy bare 64-hex SHA-256 digests are intentionally NOT accepted: unsalted
  // hashes are instantly reversible via rainbow tables / GPU cracking.

  if (!isCryptographicMatch) {
    return { valid: false, reason: 'INVALID_CREDENTIALS' };
  }

  return {
    valid: true,
    isDefaultSeed: false,
    needsRehash,
  };
}

const ACCOUNT_SENSITIVE_ENTITIES = new Set<string>(['users', 'technicians', 'authAccounts']);

/**
 * Strips credential secrets (`passwordHash`, `defaultPass`, `pinHash`, `pin`,
 * `resetToken`, `securityAnswer`, `secret`, `apiKey`) before returning
 * account or personnel records over HTTP GET responses.
 */
export function stripSensitiveAccountFields(entityKey: string, data: any): any {
  if (!ACCOUNT_SENSITIVE_ENTITIES.has(entityKey) || !Array.isArray(data)) {
    return data;
  }
  return data.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const {
      passwordHash: _ph,
      defaultPass: _dp,
      pinHash: _pinHash,
      pin: _pin,
      resetToken: _rt,
      securityAnswer: _sa,
      secret: _sec,
      apiKey: _ak,
      ...safe
    } = item;
    return safe;
  });
}

function sanitizeIncomingAccountItem(item: any, options?: { allowPasswordHash?: boolean }): any {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
  const copy: Record<string, any> = { ...item };
  // Strip credential secrets on incoming account writes to prevent credential-injection
  // (an attacker with entity-write access must never be able to set a pin / resetToken /
  // apiKey / etc. to take over an account). Legitimate password changes flow through the
  // dedicated authenticated `updateUserPassword` path, which persists directly to storage.
  //
  // `passwordHash` is stripped by default. It is only permitted when `allowPasswordHash`
  // is true — i.e. during an authorized bootstrap (initial user creation), where setting
  // an initial password is the legitimate purpose. All other writes reject it.
  const allowPasswordHash = options?.allowPasswordHash === true;
  const {
    passwordHash: _ph,
    defaultPass: _dp,
    pinHash: _pinHash,
    pin: _pin,
    resetToken: _rt,
    securityAnswer: _sa,
    secret: _sec,
    apiKey: _ak,
    ...safe
  } = copy;
  if (allowPasswordHash && typeof copy.passwordHash === 'string' && copy.passwordHash) {
    // Bootstrap creation: keep the passwordHash, but reject init-seed markers outright.
    if (!copy.passwordHash.includes('_init_seed')) {
      safe.passwordHash = copy.passwordHash;
    }
  }
  return safe;
}

/**
 * Strips credential secrets (`defaultPass`, `pinHash`, `pin`, `resetToken`,
 * `securityAnswer`, `secret`, `apiKey`, and `passwordHash` by default) from incoming
 * `users`, `technicians`, or `authAccounts` writes before persistence, preventing
 * credential-injection on the general entity write path.
 *
 * Pass `{ allowPasswordHash: true }` ONLY for authorized bootstrap (initial user
 * creation), where an initial passwordHash is the legitimate payload.
 */
export function sanitizeIncomingAccountFields(
  entityKey: string,
  payload: any,
  options?: { allowPasswordHash?: boolean }
): any {
  if (!ACCOUNT_SENSITIVE_ENTITIES.has(entityKey)) return payload;
  if (Array.isArray(payload)) {
    return payload.map((item) => sanitizeIncomingAccountItem(item, options));
  }
  return sanitizeIncomingAccountItem(payload, options);
}

/**
 * Applies `sanitizeIncomingAccountFields` across account collections in bulk state syncs.
 */
export function sanitizeIncomingStateCredentials(state: Record<string, any>): Record<string, any> {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return state;
  let mutated = false;
  const next: Record<string, any> = { ...state };
  for (const key of ACCOUNT_SENSITIVE_ENTITIES) {
    if (Array.isArray(next[key])) {
      next[key] = sanitizeIncomingAccountFields(key, next[key]);
      mutated = true;
    }
  }
  return mutated ? next : state;
}

/**
 * Produces a shallow transport-safe copy of `dbState` with all credential hashes stripped.
 * Supports both coarse `includeProtectedCollections` and fine-grained per-collection flags
 * (`includeAuthAccounts`, `includeAuditEvents`, `includeUsers`) so `GET /api/gmao/state`
 * enforces exact parity with endpoint-level RBAC rules.
 */
export function sanitizeStateSnapshotForTransport(
  state: Record<string, any>,
  options: {
    includeProtectedCollections?: boolean;
    includeAuthAccounts?: boolean;
    includeAuditEvents?: boolean;
    includeUsers?: boolean;
  } = {}
): Record<string, any> {
  const includeProtected = options.includeProtectedCollections !== false;
  const includeAuthAccounts = options.includeAuthAccounts ?? includeProtected;
  const includeAuditEvents = options.includeAuditEvents ?? includeProtected;
  const includeUsers = options.includeUsers ?? includeProtected;
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(state || {})) {
    if (key === 'authAccounts' && !includeAuthAccounts) {
      out[key] = [];
      continue;
    }
    if (key === 'auditEvents' && !includeAuditEvents) {
      out[key] = [];
      continue;
    }
    if (key === 'users' && !includeUsers) {
      out[key] = [];
      continue;
    }
    out[key] = stripSensitiveAccountFields(key, value);
  }
  return out;
}

export function getClientServerSessionToken(): string {
  try {
    if (typeof sessionStorage === 'undefined') return '';
    return String(sessionStorage.getItem(SERVER_SESSION_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setClientServerSessionToken(token: string): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const clean = String(token || '').trim();
    if (clean) {
      sessionStorage.setItem(SERVER_SESSION_STORAGE_KEY, clean);
    } else {
      sessionStorage.removeItem(SERVER_SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearClientServerSessionToken(): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.removeItem(SERVER_SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
