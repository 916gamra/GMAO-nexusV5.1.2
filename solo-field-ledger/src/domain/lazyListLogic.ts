export interface LazyWindowConfig {
  totalItems: number;
  currentLimit: number;
  batchSize: number;
}

export interface LazyWindowState {
  effectiveLimit: number;
  visibleCount: number;
  remainingCount: number;
  hasMore: boolean;
  nextBatchCount: number;
  progressPercent: number;
}

/**
 * Pure calculation for ListView.builder-style lazy windowing.
 * Guarantees O(visibleCount) DOM nodes regardless of whether totalItems is 50 or 100,000.
 */
export function computeLazyWindowState(config: LazyWindowConfig): LazyWindowState {
  const total = Math.max(0, Math.floor(config.totalItems));
  const batch = Math.max(1, Math.floor(config.batchSize));
  const rawLimit = Math.max(batch, Math.floor(config.currentLimit));

  const effectiveLimit = Math.min(total, rawLimit);
  const visibleCount = effectiveLimit;
  const remainingCount = Math.max(0, total - visibleCount);
  const hasMore = remainingCount > 0;
  const nextBatchCount = hasMore ? Math.min(batch, remainingCount) : 0;
  const progressPercent = total === 0 ? 100 : Math.round((visibleCount / total) * 100);

  return {
    effectiveLimit,
    visibleCount,
    remainingCount,
    hasMore,
    nextBatchCount,
    progressPercent,
  };
}

/**
 * Computes a bounded stagger delay for newly rendered items so long lists
 * never accumulate multi-second animation delays.
 */
export function computeBoundedStaggerDelay(
  itemIndex: number,
  batchSize: number,
  stepSeconds = 0.03,
  maxDelaySeconds = 0.18
): number {
  const safeBatch = Math.max(1, batchSize);
  const localIndex = Math.max(0, itemIndex) % safeBatch;
  const rawDelay = localIndex * stepSeconds;
  return Number(Math.min(rawDelay, maxDelaySeconds).toFixed(3));
}
