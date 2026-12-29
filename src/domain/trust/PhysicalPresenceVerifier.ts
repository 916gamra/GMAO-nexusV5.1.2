/**
 * @file PhysicalPresenceVerifier.ts
 * @module domain/trust/PhysicalPresenceVerifier
 * @description
 * Zero-Trust physical presence verification engine against "pencil-whipping"
 * (desk-closed maintenance). Validates HMAC-SHA256 signed machine QR stickers,
 * live camera stream capture, photo hash uniqueness, clock rollback protection,
 * and minimum physically plausible execution duration.
 */

export type PresenceAnomalyFlag =
  | 'INVALID_ASSET_QR_SIGNATURE'
  | 'GALLERY_UPLOAD_REJECTED'
  | 'IMPOSSIBLE_EXECUTION_SPEED'
  | 'CLOCK_ROLLBACK_DETECTED'
  | 'DUPLICATE_EVIDENCE_IMAGE_HASH';

export interface FieldExecutionClaim {
  readonly workOrderId: string;
  readonly expectedAssetTag: string;
  readonly scannedQrToken: string;
  readonly captureSource: 'LIVE_CAMERA_STREAM' | 'FILE_PICKER_GALLERY';
  readonly checkInEpochMs: number;
  readonly checkOutEpochMs: number;
  readonly standardDurationMinutes: number;
  readonly minPhysicalRatio?: number;
  readonly photoSha256Hex: string;
  readonly previouslyUsedPhotoHashes: ReadonlySet<string>;
}

export interface PresenceVerificationVerdict {
  readonly trusted: boolean;
  readonly trustScore: number;
  readonly actualDurationMinutes: number;
  readonly anomalies: readonly PresenceAnomalyFlag[];
  readonly requiresSupervisorReview: boolean;
}

export class PhysicalPresenceVerifier {
  /** Constant-time ASCII string comparison for HMAC QR signature checks. */
  private static constantTimeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= (a.codePointAt(i) ?? 0) ^ (b.codePointAt(i) ?? 0);
    }
    return diff === 0;
  }

  /** Generates a deterministic HMAC-SHA256 signed QR sticker token bound to an asset tag. */
  public static async generateSignedAssetQrPayload(
    assetTag: string,
    factorySecretKey: string
  ): Promise<string> {
    const keyData = new TextEncoder().encode(factorySecretKey);
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      keyData,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sigBuf = await globalThis.crypto.subtle.sign(
      'HMAC',
      cryptoKey,
      new TextEncoder().encode(`NEXUS_QR_V1:${assetTag}`)
    );
    const hex16 = Array.from(new Uint8Array(sigBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 16)
      .toUpperCase();

    return `${assetTag}|${hex16}`;
  }

  public static async verifyExecution(
    claim: FieldExecutionClaim,
    factorySecretKey: string
  ): Promise<PresenceVerificationVerdict> {
    const anomalies: PresenceAnomalyFlag[] = [];
    let score = 100;

    // 1. Cryptographic verification of scanned machine QR sticker
    const expectedToken = await this.generateSignedAssetQrPayload(
      claim.expectedAssetTag,
      factorySecretKey
    );
    if (!this.constantTimeEqual(claim.scannedQrToken, expectedToken)) {
      anomalies.push('INVALID_ASSET_QR_SIGNATURE');
      score -= 60;
    }

    // 2. Reject pre-saved gallery uploads instead of live camera stream
    if (claim.captureSource !== 'LIVE_CAMERA_STREAM') {
      anomalies.push('GALLERY_UPLOAD_REJECTED');
      score -= 35;
    }

    // 3. Reject recycled evidence photos already seen on prior executions
    if (claim.previouslyUsedPhotoHashes.has(claim.photoSha256Hex)) {
      anomalies.push('DUPLICATE_EVIDENCE_IMAGE_HASH');
      score -= 50;
    }

    // 4. Detect device clock rollback or physically impossible completion speed
    const elapsedMs = claim.checkOutEpochMs - claim.checkInEpochMs;
    const actualDurationMinutes = Number((elapsedMs / 60_000).toFixed(2));

    if (elapsedMs < 0) {
      anomalies.push('CLOCK_ROLLBACK_DETECTED');
      score -= 70;
    } else {
      const minRatio = claim.minPhysicalRatio ?? 0.25;
      const minimumPlausibleMinutes = claim.standardDurationMinutes * minRatio;
      if (claim.standardDurationMinutes >= 10 && actualDurationMinutes < minimumPlausibleMinutes) {
        anomalies.push('IMPOSSIBLE_EXECUTION_SPEED');
        score -= 40;
      }
    }

    const clampedScore = Math.max(0, score);
    return {
      trusted: anomalies.length === 0,
      trustScore: clampedScore,
      actualDurationMinutes: Math.max(0, actualDurationMinutes),
      anomalies,
      requiresSupervisorReview: anomalies.length > 0 || clampedScore < 80,
    };
  }
}
