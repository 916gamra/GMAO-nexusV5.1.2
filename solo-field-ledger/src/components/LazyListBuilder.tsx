import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Layers } from 'lucide-react';
import { computeLazyWindowState } from '../domain/lazyListLogic';

export interface LazyListBuilderProps<T> {
  items: ReadonlyArray<T>;
  getItemKey: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => React.ReactNode;
  initialBatchSize?: number;
  batchIncrement?: number;
  itemLabelSingular?: string;
  itemLabelPlural?: string;
  className?: string;
  itemWrapperClassName?: string;
  /**
   * Optional filter/reset dependency signature. Whenever items.length or resetKey changes,
   * the window resets cleanly to initialBatchSize.
   */
  resetKey?: string;
}

/**
 * React equivalent of Flutter's `ListView.builder`:
 * - Builds only the visible window (`0..effectiveLimit`) in memory & DOM.
 * - Uses an `IntersectionObserver` sentinel with `rootMargin: '320px 0px'` to lazily mount
 *   the next batch right before the user reaches the bottom.
 * - Applies CSS `content-visibility: auto` on each item wrapper so off-screen items skip
 *   browser layout & paint work.
 */
export function LazyListBuilder<T>({
  items,
  getItemKey,
  renderItem,
  initialBatchSize = 20,
  batchIncrement = 20,
  itemLabelSingular = 'élément',
  itemLabelPlural = 'éléments',
  className = 'space-y-3',
  itemWrapperClassName = 'lazy-list-item',
  resetKey = '',
}: LazyListBuilderProps<T>): React.ReactElement {
  const [limit, setLimit] = useState<number>(initialBatchSize);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLimit(initialBatchSize);
  }, [items.length, initialBatchSize, resetKey]);

  const windowState = useMemo(
    () =>
      computeLazyWindowState({
        totalItems: items.length,
        currentLimit: limit,
        batchSize: batchIncrement,
      }),
    [items.length, limit, batchIncrement]
  );

  const visibleItems = useMemo(
    () => items.slice(0, windowState.effectiveLimit),
    [items, windowState.effectiveLimit]
  );

  useEffect(() => {
    if (!windowState.hasMore) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setLimit((prev) => Math.min(items.length, prev + batchIncrement));
          }
        }
      },
      {
        root: null,
        rootMargin: '320px 0px',
        threshold: 0.01,
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [windowState.hasMore, items.length, batchIncrement]);

  const unitLabel = items.length > 1 ? itemLabelPlural : itemLabelSingular;

  return (
    <div className={className}>
      {visibleItems.map((item, idx) => (
        <div key={getItemKey(item, idx)} className={itemWrapperClassName}>
          {renderItem(item, idx)}
        </div>
      ))}

      {/* Auto-Load Intersection Sentinel (ListView.builder look-ahead buffer) */}
      {windowState.hasMore && (
        <div ref={sentinelRef} aria-hidden="true" className="h-1 w-full" />
      )}

      {/* Show status footer when list exceeds a single compact view (> 12 items) or has more batches */}
      {(items.length > 12 || windowState.hasMore) && (
        <div className="rounded-[22px] p-3.5 bg-white/80 border border-slate-900/[0.06] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-600 font-medium">
            <Layers className="w-4 h-4 text-[#0369A1] shrink-0" />
            <span>
              Rendu Lazy Builder :{' '}
              <strong className="font-mono font-bold text-slate-900 tabular-nums">
                {windowState.visibleCount}
              </strong>{' '}
              sur{' '}
              <strong className="font-mono font-bold text-slate-900 tabular-nums">
                {items.length}
              </strong>{' '}
              {unitLabel} ({windowState.progressPercent}%)
            </span>
          </div>

          {windowState.hasMore && (
            <button
              type="button"
              onClick={() =>
                setLimit((prev) => Math.min(items.length, prev + batchIncrement))
              }
              className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#0369A1] hover:bg-[#0284C7] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Charger la suite (+{windowState.nextBatchCount})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
