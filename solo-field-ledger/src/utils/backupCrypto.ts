import { EncryptedBackupEnvelope } from '../domain/types';

const PBKDF2_ITERATIONS = 120_000;
const MIN_PBKDF2_ITERATIONS = 100_000;
const MAX_PBKDF2_ITERATIONS = 600_000;
export const MIN_PASSPHRASE_LENGTH = 8;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesGcmKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isEncryptedBackupJson(rawJson: string): boolean {
  try {
    const parsed = JSON.parse(rawJson);
    return Boolean(
      parsed &&
        typeof parsed === 'object' &&
        parsed.encrypted === true &&
        typeof parsed.saltBase64 === 'string' &&
        typeof parsed.ivBase64 === 'string' &&
        typeof parsed.ciphertextBase64 === 'string'
    );
  } catch {
    return false;
  }
}

/**
 * Encrypts a serialized JSON backup string using Web Crypto API (PBKDF2-SHA256 + AES-256-GCM).
 */
export async function encryptBackupPayloadJson(
  plainJson: string,
  passphrase: string
): Promise<EncryptedBackupEnvelope> {
  const trimmedPass = passphrase.trim();
  if (trimmedPass.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(
      `Le mot de passe de chiffrement doit comporter au moins ${MIN_PASSPHRASE_LENGTH} caractères.`
    );
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesGcmKey(trimmedPass, salt, PBKDF2_ITERATIONS);

  const encodedPlain = new TextEncoder().encode(plainJson);
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encodedPlain
  );

  return {
    encrypted: true,
    schemaVersion: '2.2',
    app: 'GMAO Field Ledger',
    kdf: 'PBKDF2-SHA256',
    cipher: 'AES-256-GCM',
    iterations: PBKDF2_ITERATIONS,
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(cipherBuffer)),
    exportedAt: new Date().toISOString(),
  };
}

/**
 * Decrypts an EncryptedBackupEnvelope JSON string using Web Crypto API with strict KDF/IV validation.
 */
export async function decryptBackupPayloadJson(
  envelopeJson: string,
  passphrase: string
): Promise<string> {
  const parsed = JSON.parse(envelopeJson) as EncryptedBackupEnvelope;
  if (!parsed || parsed.encrypted !== true) {
    throw new Error('Enveloppe de sauvegarde chiffrée invalide.');
  }

  const rawIterations = parsed.iterations;
  const iterations =
    rawIterations === undefined ? PBKDF2_ITERATIONS : Number(rawIterations);
  if (
    !Number.isInteger(iterations) ||
    iterations < MIN_PBKDF2_ITERATIONS ||
    iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new Error(
      `Paramètre d’itérations PBKDF2 hors limites de sécurité (${MIN_PBKDF2_ITERATIONS}–${MAX_PBKDF2_ITERATIONS}).`
    );
  }

  let salt: Uint8Array;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    salt = base64ToBytes(parsed.saltBase64);
    iv = base64ToBytes(parsed.ivBase64);
    ciphertext = base64ToBytes(parsed.ciphertextBase64);
  } catch {
    throw new Error('Données Base64 corrompues dans l’enveloppe chiffrée.');
  }

  if (salt.byteLength !== 16 || iv.byteLength !== 12 || ciphertext.byteLength === 0) {
    throw new Error('Paramètres cryptographiques (sel 16 o / IV 12 o) invalides.');
  }

  try {
    const key = await deriveAesGcmKey(passphrase.trim(), salt, iterations);
    const plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    return new TextDecoder().decode(plainBuffer);
  } catch {
    throw new Error(
      'Échec du déchiffrement AES-256-GCM : mot de passe incorrect ou fichier altéré.'
    );
  }
}
