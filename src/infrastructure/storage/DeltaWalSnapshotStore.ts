export interface WalDeltaEntry<TEntity> {
  readonly seq: number;
  readonly timestampMs: number;
  readonly op: 'UPSERT' | 'DELETE';
  readonly entityId: string;
  readonly payload: TEntity | null;
  readonly crc32Hex: string;
}

export interface WalCheckpoint<TEntity> {
  readonly baseSeq: number;
  readonly createdAtMs: number;
  readonly entities: Readonly<Record<string, TEntity>>;
}

export interface PersistedWalBundle<TEntity> {
  readonly schemaVersion: 1;
  readonly checkpoint: WalCheckpoint<TEntity>;
  readonly walLog: readonly WalDeltaEntry<TEntity>[];
  readonly nextSeq: number;
  readonly autoCompactThreshold: number;
}

export class DeltaWalSnapshotStore<TEntity extends { readonly id: string }> {
  private checkpoint: WalCheckpoint<TEntity>;
  private readonly walLog: WalDeltaEntry<TEntity>[] = [];
  private readonly liveIndex = new Map<string, TEntity>();
  private nextSeq = 1;

  public constructor(
    initialCheckpoint?: WalCheckpoint<TEntity>,
    private readonly autoCompactThreshold = 250
  ) {
    this.checkpoint = initialCheckpoint ?? {
      baseSeq: 0,
      createdAtMs: 0,
      entities: {},
    };
    for (const [id, ent] of Object.entries(this.checkpoint.entities)) {
      this.liveIndex.set(id, ent);
    }
    this.nextSeq = this.checkpoint.baseSeq + 1;
  }

  /** تجزئة FNV-1a سريعة جداً (O(L) بدون تخصيص كائنات) لكشف تلف البتات على القرص */
  public static fastChecksumHex(input: string): string {
    let hash = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.codePointAt(i) ?? 0;
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  private static computeEntryChecksum<T>(entry: Omit<WalDeltaEntry<T>, 'crc32Hex'>): string {
    const rawFrame = `${entry.seq}|${entry.timestampMs}|${entry.op}|${entry.entityId}|${JSON.stringify(entry.payload)}`;
    return DeltaWalSnapshotStore.fastChecksumHex(rawFrame);
  }

  /** إعادة بناء متجر كامل من حزمة محفوظة مع التحقق الصارم من سلامة كل قيد WAL */
  public static fromBundle<T extends { readonly id: string }>(
    bundle: PersistedWalBundle<T>
  ): DeltaWalSnapshotStore<T> {
    if (bundle.schemaVersion !== 1) {
      throw new Error(`UNSUPPORTED_WAL_BUNDLE_VERSION_${String(bundle.schemaVersion)}`);
    }
    const store = new DeltaWalSnapshotStore<T>(bundle.checkpoint, bundle.autoCompactThreshold);
    let maxSeenSeq = bundle.checkpoint.baseSeq;

    for (const entry of bundle.walLog) {
      const expected = DeltaWalSnapshotStore.computeEntryChecksum({
        seq: entry.seq,
        timestampMs: entry.timestampMs,
        op: entry.op,
        entityId: entry.entityId,
        payload: entry.payload,
      });
      if (expected !== entry.crc32Hex) {
        throw new Error(`WAL_CORRUPTION_DETECTED_AT_SEQ_${entry.seq}`);
      }
      store.walLog.push(entry);
      if (entry.op === 'UPSERT' && entry.payload) {
        store.liveIndex.set(entry.entityId, entry.payload);
      } else {
        store.liveIndex.delete(entry.entityId);
      }
      if (entry.seq > maxSeenSeq) {
        maxSeenSeq = entry.seq;
      }
    }

    store.nextSeq = Math.max(bundle.nextSeq, maxSeenSeq + 1);
    return store;
  }

  public exportBundle(): PersistedWalBundle<TEntity> {
    return {
      schemaVersion: 1,
      checkpoint: this.checkpoint,
      walLog: [...this.walLog],
      nextSeq: this.nextSeq,
      autoCompactThreshold: this.autoCompactThreshold,
    };
  }

  /** قراءة فورية O(1) من الذاكرة المخبئية الحية */
  public getById(id: string): TEntity | undefined {
    return this.liveIndex.get(id);
  }

  public getAll(): readonly TEntity[] {
    return [...this.liveIndex.values()];
  }

  public get size(): number {
    return this.liveIndex.size;
  }

  public get currentSeq(): number {
    return this.nextSeq - 1;
  }

  /** كتابة تفاضلية ذرية O(1) مع طي تلقائي عند امتلاء السجل */
  public applyMutation(
    op: 'UPSERT' | 'DELETE',
    entityId: string,
    payload: TEntity | null,
    nowMs: number
  ): WalDeltaEntry<TEntity> {
    if (op === 'UPSERT' && !payload) {
      throw new Error('WAL_UPSERT_REQUIRES_PAYLOAD');
    }

    const seq = this.nextSeq++;
    const entry: WalDeltaEntry<TEntity> = {
      seq,
      timestampMs: nowMs,
      op,
      entityId,
      payload,
      crc32Hex: DeltaWalSnapshotStore.computeEntryChecksum({
        seq,
        timestampMs: nowMs,
        op,
        entityId,
        payload,
      }),
    };

    this.walLog.push(entry);

    if (op === 'UPSERT' && payload) {
      this.liveIndex.set(entityId, payload);
    } else {
      this.liveIndex.delete(entityId);
    }

    if (this.walLog.length >= this.autoCompactThreshold) {
      this.compact(nowMs);
    }

    return entry;
  }

  /** ضغط السجل التفاضلي في لقطة أساسية نظيفة لتحرير الذاكرة وتسريع الإقلاع */
  public compact(nowMs: number): WalCheckpoint<TEntity> {
    const frozenEntities: Record<string, TEntity> = {};
    for (const [id, val] of this.liveIndex.entries()) {
      frozenEntities[id] = val;
    }

    this.checkpoint = {
      baseSeq: this.nextSeq - 1,
      createdAtMs: nowMs,
      entities: frozenEntities,
    };
    this.walLog.length = 0;
    return this.checkpoint;
  }

  /**
   * السفر عبر الزمن (Point-in-Time Recovery):
   * يعيد بناء حالة المصنع بدقة كما كانت عند الرقم التسلسلي targetSeq!
   */
  public reconstructAtSequence(targetSeq: number): ReadonlyMap<string, TEntity> {
    if (targetSeq < this.checkpoint.baseSeq) {
      throw new Error('TARGET_SEQ_PRECEDES_COMPACTED_CHECKPOINT');
    }

    const state = new Map<string, TEntity>(Object.entries(this.checkpoint.entities));
    for (const entry of this.walLog) {
      if (entry.seq > targetSeq) break;

      const expectedCrc = DeltaWalSnapshotStore.computeEntryChecksum({
        seq: entry.seq,
        timestampMs: entry.timestampMs,
        op: entry.op,
        entityId: entry.entityId,
        payload: entry.payload,
      });
      if (expectedCrc !== entry.crc32Hex) {
        throw new Error(`WAL_CORRUPTION_DETECTED_AT_SEQ_${entry.seq}`);
      }

      if (entry.op === 'UPSERT' && entry.payload) {
        state.set(entry.entityId, entry.payload);
      } else {
        state.delete(entry.entityId);
      }
    }
    return state;
  }

  public getPendingWalLength(): number {
    return this.walLog.length;
  }
}
