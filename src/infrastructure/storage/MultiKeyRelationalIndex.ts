export class MultiKeyRelationalIndex<TRecord extends { readonly id: string }> {
  private readonly primaryMap = new Map<string, TRecord>();
  private readonly facetExtractors: Readonly<Record<string, (rec: TRecord) => string>>;
  // Map<facetName, Map<facetValue, Set<recordId>>>
  private readonly invertedBuckets = new Map<string, Map<string, Set<string>>>();

  public constructor(facetExtractors: Readonly<Record<string, (rec: TRecord) => string>>) {
    this.facetExtractors = facetExtractors;
    for (const facet of Object.keys(facetExtractors)) {
      this.invertedBuckets.set(facet, new Map());
    }
  }

  public upsert(record: TRecord): void {
    // إذا كان السجل موجوداً مسبقاً نزيل روابطه القديمة قبل فهرسة القيم الجديدة
    if (this.primaryMap.has(record.id)) {
      this.remove(record.id);
    }

    this.primaryMap.set(record.id, record);
    for (const [facetName, extractor] of Object.entries(this.facetExtractors)) {
      const facetValue = extractor(record);
      let valueMap = this.invertedBuckets.get(facetName);
      if (!valueMap) {
        valueMap = new Map();
        this.invertedBuckets.set(facetName, valueMap);
      }
      let idSet = valueMap.get(facetValue);
      if (!idSet) {
        idSet = new Set();
        valueMap.set(facetValue, idSet);
      }
      idSet.add(record.id);
    }
  }

  public remove(recordId: string): boolean {
    const existing = this.primaryMap.get(recordId);
    if (!existing) return false;

    for (const [facetName, extractor] of Object.entries(this.facetExtractors)) {
      const oldVal = extractor(existing);
      const idSet = this.invertedBuckets.get(facetName)?.get(oldVal);
      if (idSet) {
        idSet.delete(recordId);
        if (idSet.size === 0) {
          this.invertedBuckets.get(facetName)?.delete(oldVal);
        }
      }
    }
    this.primaryMap.delete(recordId);
    return true;
  }

  private static matchesRemainingSets(
    candidateId: string,
    candidateSets: readonly Set<string>[]
  ): boolean {
    for (let i = 1; i < candidateSets.length; i++) {
      if (!candidateSets[i]?.has(candidateId)) {
        return false;
      }
    }
    return true;
  }

  /**
   * استعلام مركّب فوري O(min(|S_1|, |S_2|, ...)):
   * يرتب الفلاتر تصاعدياً حسب عدد عناصر كل مجموعة ليقطع البحث فوراً عند أصغر مجموعة!
   */
  public queryWhere(criteria: Readonly<Record<string, string>>): readonly TRecord[] {
    const entries = Object.entries(criteria);
    if (entries.length === 0) {
      return [...this.primaryMap.values()];
    }

    const candidateSets: Set<string>[] = [];
    for (const [facetName, expectedVal] of entries) {
      const matchedSet = this.invertedBuckets.get(facetName)?.get(expectedVal);
      if (!matchedSet || matchedSet.size === 0) {
        return []; // قطع فوري (Short-Circuit): أحد الشروط فارغ فلا داعي لفحص البقية!
      }
      candidateSets.push(matchedSet);
    }

    // الترتيب حسب أصغر مجموعة (Selectivity Optimization)
    candidateSets.sort((a, b) => a.size - b.size);
    const smallestSet = candidateSets[0];
    if (!smallestSet) return [];

    const results: TRecord[] = [];
    for (const candidateId of smallestSet) {
      if (!MultiKeyRelationalIndex.matchesRemainingSets(candidateId, candidateSets)) {
        continue;
      }
      const rec = this.primaryMap.get(candidateId);
      if (rec) results.push(rec);
    }

    return results;
  }
}
