/**
 * @module SuccinctBitsetTrigramIndex
 * @description
 * Cache-friendly Uint32Array bitwise trigram inverted index with multilingual
 * Arabic/French normalization and Dice-Sorensen fuzzy ranking.
 */

export interface TrigramSearchHit<TMeta> {
  readonly docId: string;
  readonly score: number; // 0..1
  readonly meta: TMeta;
}

export class SuccinctBitsetTrigramIndex<TMeta> {
  private readonly docIds: string[] = [];
  private readonly docMetas: TMeta[] = [];
  private readonly docTrigramCounts: number[] = [];
  private readonly postings = new Map<string, Uint32Array>();
  private wordCount = 0;
  private sealed = false;
  private readonly stagingTrigrams: Set<string>[] = [];

  /** Normalizes Arabic diacritics/hamzas, French accents, and industrial punctuation. */
  public static normalizeText(raw: string): string {
    return raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f\u064B-\u065F\u0670]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replaceAll('ة', 'ه')
      .replaceAll('ى', 'ي')
      .toLowerCase()
      .replace(/[^a-z0-9\u0621-\u064A]+/g, ' ')
      .trim();
  }

  public static extractTrigrams(text: string): Set<string> {
    const norm = this.normalizeText(text);
    const result = new Set<string>();
    if (!norm) return result;

    const padded = `  ${norm} `;
    for (let i = 0; i <= padded.length - 3; i++) {
      result.add(padded.slice(i, i + 3));
    }
    return result;
  }

  public get size(): number {
    return this.docIds.length;
  }

  public addDocument(docId: string, searchableText: string, meta: TMeta): void {
    if (this.sealed) throw new Error('INDEX_ALREADY_SEALED');
    const trigrams = SuccinctBitsetTrigramIndex.extractTrigrams(searchableText);
    this.docIds.push(docId);
    this.docMetas.push(meta);
    this.docTrigramCounts.push(trigrams.size);
    this.stagingTrigrams.push(trigrams);
  }

  /** Compresses staging postings into contiguous Uint32Array bitsets and releases staging memory. */
  public build(): void {
    if (this.sealed) return;
    const totalDocs = this.docIds.length;
    this.wordCount = Math.ceil(totalDocs / 32);

    for (let docIdx = 0; docIdx < totalDocs; docIdx++) {
      const trigrams = this.stagingTrigrams[docIdx];
      if (!trigrams) continue;
      const wordIdx = docIdx >>> 5;
      const bitMask = 1 << (docIdx & 31);

      for (const tg of trigrams) {
        let bitset = this.postings.get(tg);
        if (!bitset) {
          bitset = new Uint32Array(this.wordCount);
          this.postings.set(tg, bitset);
        }
        bitset[wordIdx] = (bitset[wordIdx] ?? 0) | bitMask;
      }
    }

    this.stagingTrigrams.length = 0;
    this.sealed = true;
  }

  private collectActiveBitsets(trigrams: ReadonlySet<string>): Uint32Array[] {
    const activeBitsets: Uint32Array[] = [];
    for (const tg of trigrams) {
      const bs = this.postings.get(tg);
      if (bs) activeBitsets.push(bs);
    }
    return activeBitsets;
  }

  private buildCandidateUnion(activeBitsets: readonly Uint32Array[]): Uint32Array {
    // Union bitmask lets us skip empty 32-document blocks in one branch check.
    const candidateUnion = new Uint32Array(this.wordCount);
    for (const bs of activeBitsets) {
      for (let w = 0; w < this.wordCount; w++) {
        candidateUnion[w] = (candidateUnion[w] ?? 0) | (bs[w] ?? 0);
      }
    }
    return candidateUnion;
  }

  private collectWordHits(
    wordIndex: number,
    initialMask: number,
    activeBitsets: readonly Uint32Array[],
    qSize: number,
    minScore: number,
    hits: TrigramSearchHit<TMeta>[]
  ): void {
    let mask = initialMask;
    while (mask !== 0) {
      // Isolate lowest set bit; safe for bit 31 in 32-bit two's complement JS ops.
      const lsb = mask & -mask;
      const tz = 31 - Math.clz32(lsb);
      const docIdx = (wordIndex << 5) + tz;
      const bit = 1 << tz;

      let shared = 0;
      for (const bs of activeBitsets) {
        if (((bs[wordIndex] ?? 0) & bit) !== 0) shared++;
      }

      const docTgCount = this.docTrigramCounts[docIdx] ?? 1;
      const score = (2 * shared) / (qSize + docTgCount);
      const id = this.docIds[docIdx];
      const meta = this.docMetas[docIdx];

      if (score >= minScore && id !== undefined && meta !== undefined) {
        hits.push({ docId: id, score: Number(score.toFixed(4)), meta });
      }

      mask ^= bit;
    }
  }

  public search(query: string, limit = 15, minScore = 0.22): readonly TrigramSearchHit<TMeta>[] {
    if (!this.sealed) this.build();
    const qTrigrams = SuccinctBitsetTrigramIndex.extractTrigrams(query);
    const qSize = qTrigrams.size;
    if (qSize === 0 || this.docIds.length === 0) return [];

    const activeBitsets = this.collectActiveBitsets(qTrigrams);
    if (activeBitsets.length === 0) return [];

    const candidateUnion = this.buildCandidateUnion(activeBitsets);
    const hits: TrigramSearchHit<TMeta>[] = [];

    for (let w = 0; w < this.wordCount; w++) {
      const mask = candidateUnion[w] ?? 0;
      if (mask !== 0) {
        this.collectWordHits(w, mask, activeBitsets, qSize, minScore, hits);
      }
    }

    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit);
  }
}
