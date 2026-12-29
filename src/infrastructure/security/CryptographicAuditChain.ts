/**
 * @file CryptographicAuditChain.ts
 * @module infrastructure/security/CryptographicAuditChain
 * @description
 * Tamper-evident SHA-256 hash chain using deterministic recursive canonical JSON
 * serialization and standard Web Crypto API (`crypto.subtle.digest`).
 * Detects payload mutation, sequence gaps, genesis mismatch, and broken previous-hash links.
 */

export interface AuditEventInput<TPayload extends Record<string, unknown>> {
  readonly eventId: string;
  readonly actorId: string;
  readonly actionType: string;
  readonly entityRef: string;
  readonly timestampIso: string;
  readonly payload: TPayload;
}

export interface SealedAuditBlock<TPayload extends Record<string, unknown> = Record<string, unknown>>
  extends AuditEventInput<TPayload> {
  readonly sequenceIndex: number;
  readonly previousHash: string;
  readonly blockHash: string;
}

export interface ChainVerificationReport {
  readonly isIntact: boolean;
  readonly totalBlocksChecked: number;
  readonly tamperedSequenceIndex: number | null;
  readonly tamperedEventId: string | null;
  readonly failureReason:
    | 'NONE'
    | 'GENESIS_MISMATCH'
    | 'BROKEN_PREV_LINK'
    | 'PAYLOAD_MUTATED'
    | 'SEQUENCE_GAP';
  readonly headMerkleTip: string;
}

export class CryptographicAuditChain {
  public static readonly GENESIS_HASH =
    '0000000000000000000000000000000000000000000000000000000000000000';

  /** Constant-time ASCII string comparison to avoid timing side channels during digest checks. */
  private static constantTimeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= (a.codePointAt(i) ?? 0) ^ (b.codePointAt(i) ?? 0);
    }
    return diff === 0;
  }

  /** Recursively sorts object keys so digest computation is invariant to key insertion order. */
  public static canonicalize(value: unknown): string {
    if (value === null || typeof value !== 'object') {
      return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
      return `[${value.map((item) => this.canonicalize(item)).join(',')}]`;
    }
    const record = value as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort((a, b) => a.localeCompare(b, 'en'));
    const entries = sortedKeys
      .filter((k) => record[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${this.canonicalize(record[k])}`);
    return `{${entries.join(',')}}`;
  }

  public static async sha256Hex(message: string): Promise<string> {
    const encoded = new TextEncoder().encode(message);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    const bytes = new Uint8Array(digest);
    let hex = '';
    for (const b of bytes) {
      hex += b.toString(16).padStart(2, '0');
    }
    return hex;
  }

  private static async computeBlockHash<T extends Record<string, unknown>>(
    sequenceIndex: number,
    previousHash: string,
    input: AuditEventInput<T>
  ): Promise<string> {
    const preimage = this.canonicalize({
      sequenceIndex,
      previousHash,
      eventId: input.eventId,
      actorId: input.actorId,
      actionType: input.actionType,
      entityRef: input.entityRef,
      timestampIso: input.timestampIso,
      payload: input.payload,
    });
    return this.sha256Hex(preimage);
  }

  /** Seals a new audit event and appends it cryptographically to the tail of the chain. */
  public static async appendBlock<T extends Record<string, unknown>>(
    currentChain: readonly SealedAuditBlock[],
    newEvent: AuditEventInput<T>
  ): Promise<SealedAuditBlock<T>> {
    const lastBlock = currentChain.at(-1);
    const sequenceIndex = lastBlock ? lastBlock.sequenceIndex + 1 : 0;
    const previousHash = lastBlock ? lastBlock.blockHash : this.GENESIS_HASH;
    const blockHash = await this.computeBlockHash(sequenceIndex, previousHash, newEvent);

    return {
      ...newEvent,
      sequenceIndex,
      previousHash,
      blockHash,
    };
  }

  /** Performs a full forensic verification across every block in the chain. */
  public static async verifyChain(
    chain: readonly SealedAuditBlock[]
  ): Promise<ChainVerificationReport> {
    if (chain.length === 0) {
      return {
        isIntact: true,
        totalBlocksChecked: 0,
        tamperedSequenceIndex: null,
        tamperedEventId: null,
        failureReason: 'NONE',
        headMerkleTip: this.GENESIS_HASH,
      };
    }

    let expectedPrevHash = this.GENESIS_HASH;

    for (let i = 0; i < chain.length; i++) {
      const block = chain[i];
      if (!block) continue;

      if (block.sequenceIndex !== i) {
        return {
          isIntact: false,
          totalBlocksChecked: i,
          tamperedSequenceIndex: block.sequenceIndex,
          tamperedEventId: block.eventId,
          failureReason: 'SEQUENCE_GAP',
          headMerkleTip: expectedPrevHash,
        };
      }

      if (i === 0 && !this.constantTimeEqual(block.previousHash, this.GENESIS_HASH)) {
        return {
          isIntact: false,
          totalBlocksChecked: 0,
          tamperedSequenceIndex: 0,
          tamperedEventId: block.eventId,
          failureReason: 'GENESIS_MISMATCH',
          headMerkleTip: this.GENESIS_HASH,
        };
      }

      if (!this.constantTimeEqual(block.previousHash, expectedPrevHash)) {
        return {
          isIntact: false,
          totalBlocksChecked: i,
          tamperedSequenceIndex: i,
          tamperedEventId: block.eventId,
          failureReason: 'BROKEN_PREV_LINK',
          headMerkleTip: expectedPrevHash,
        };
      }

      const recomputed = await this.computeBlockHash(i, expectedPrevHash, block);
      if (!this.constantTimeEqual(recomputed, block.blockHash)) {
        return {
          isIntact: false,
          totalBlocksChecked: i,
          tamperedSequenceIndex: i,
          tamperedEventId: block.eventId,
          failureReason: 'PAYLOAD_MUTATED',
          headMerkleTip: expectedPrevHash,
        };
      }

      expectedPrevHash = block.blockHash;
    }

    return {
      isIntact: true,
      totalBlocksChecked: chain.length,
      tamperedSequenceIndex: null,
      tamperedEventId: null,
      failureReason: 'NONE',
      headMerkleTip: expectedPrevHash,
    };
  }
}
