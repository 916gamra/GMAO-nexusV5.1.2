import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, Cpu, Package, Wrench, Zap, CornerDownLeft, X } from 'lucide-react';
import {
  SuccinctBitsetTrigramIndex,
  type TrigramSearchHit,
} from '../../../core/search/SuccinctBitsetTrigramIndex';
import type {
  SearchEntityCategory,
  UnifiedSearchableItem,
} from '../../../application/services/or/ClosedLoopOrAdapter';
import { useModalDialogA11y } from '../../hooks/useModalDialogA11y';
import { useTranslation } from '../../../i18n/I18nContext';

export interface CommandPaletteCtrlKProps {
  readonly items: readonly UnifiedSearchableItem[];
  readonly onSelectItem: (item: UnifiedSearchableItem) => void;
  readonly compactTrigger?: boolean;
}

interface CommandPaletteLabels {
  readonly trigger: string;
  readonly triggerAria: string;
  readonly placeholder: string;
  readonly empty: (q: string, n: number) => string;
  readonly emptyStore: string;
  readonly hint: string;
  readonly keys: string;
  readonly machine: string;
  readonly stock: string;
  readonly wo: string;
  readonly closeAria: string;
}

function getCommandPaletteLabels(language: string): CommandPaletteLabels {
  if (language === 'ar') {
    return {
      trigger: 'بحث فوري...',
      triggerAria: 'فتح البحث الفوري في الأصول والمخزون (Ctrl+K)',
      placeholder: 'ابحث برمز IEC 81346، قطعة غيار (مثل: roulman 6205)، أو أمر عمل...',
      empty: (q: string, n: number) => `لا توجد نتائج مطابقة لـ «${q}» (${n} سجل مفهرس).`,
      emptyStore: 'الفهرس المحلي فارغ حالياً (0 سجل). أضف آلات أو قطع غيار للبدء.',
      hint: 'فهرس Bitset Trigram محلي (يدعم الأخطاء الإملائية AR/FR)',
      keys: '↑↓ للتنقل • Enter للفتح • Esc للإغلاق',
      machine: 'أصل IEC',
      stock: 'مخزون PDR',
      wo: 'أمر عمل',
      closeAria: 'إغلاق البحث',
    };
  }
  if (language === 'en') {
    return {
      trigger: 'Quick search...',
      triggerAria: 'Open instant asset and stock search (Ctrl+K)',
      placeholder: 'Search IEC 81346 code, spare part (e.g. roulman 6205), or work order...',
      empty: (q: string, n: number) => `No match for "${q}" (${n} indexed records).`,
      emptyStore: 'Local index is empty (0 records). Register machines or stock to search.',
      hint: 'Local Bitset Trigram index (typo-tolerant AR/FR)',
      keys: '↑↓ navigate • Enter open • Esc close',
      machine: 'IEC Asset',
      stock: 'PDR Stock',
      wo: 'Work Order',
      closeAria: 'Close search',
    };
  }
  return {
    trigger: 'Recherche...',
    triggerAria: 'Ouvrir la recherche instantanée actifs, stock et BT (Ctrl+K)',
    placeholder: 'Code IEC 81346, pièce PDR (ex: roulman 6205), ou n° BT/DI...',
    empty: (q: string, n: number) => `Aucun résultat pour « ${q} » (${n} enregistrements indexés).`,
    emptyStore: 'Index local vide (0 enregistrement). Ajoutez des machines ou articles PDR.',
    hint: 'Index Bitset Trigram local (tolérant aux fautes FR/AR)',
    keys: '↑↓ naviguer • Entrée ouvrir • Échap fermer',
    machine: 'Actif IEC',
    stock: 'Stock PDR',
    wo: 'BT / DI',
    closeAria: 'Fermer la recherche',
  };
}

export const CommandPaletteCtrlK: React.FC<Readonly<CommandPaletteCtrlKProps>> = ({
  items,
  onSelectItem,
  compactTrigger = false,
}) => {
  const { language } = useTranslation();
  const isAr = language === 'ar';

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [lastSearch, setLastSearch] = useState<{
    readonly query: string;
    readonly indexRef: SuccinctBitsetTrigramIndex<UnifiedSearchableItem> | null;
    readonly hits: readonly TrigramSearchHit<UnifiedSearchableItem>[];
    readonly elapsedMs: number;
  }>({ query: '', indexRef: null, hits: [], elapsedMs: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useModalDialogA11y({ open: isOpen, onClose: () => setIsOpen(false), dialogRef });

  const labels = useMemo(() => getCommandPaletteLabels(language), [language]);

  const bitsetIndex = useMemo(() => {
    const idx = new SuccinctBitsetTrigramIndex<UnifiedSearchableItem>();
    for (const item of items) {
      const compositeText = `${item.code} ${item.title} ${item.subtitle} ${item.keywords ?? ''}`;
      idx.addDocument(item.id, compositeText, item);
    }
    idx.build();
    return idx;
  }, [items]);

  const { hits, elapsedMs } = useMemo((): {
    readonly hits: readonly TrigramSearchHit<UnifiedSearchableItem>[];
    readonly elapsedMs: number;
  } => {
    const trimmed = query.trim();
    if (!trimmed) {
      return {
        hits: items.slice(0, 8).map((item) => ({ docId: item.id, score: 1, meta: item })),
        elapsedMs: 0,
      };
    }
    if (lastSearch.query === trimmed && lastSearch.indexRef === bitsetIndex) {
      return { hits: lastSearch.hits, elapsedMs: lastSearch.elapsedMs };
    }
    return { hits: bitsetIndex.search(trimmed, 12, 0.18), elapsedMs: lastSearch.elapsedMs };
  }, [bitsetIndex, items, lastSearch, query]);

  const handleQueryChange = (nextQuery: string): void => {
    setQuery(nextQuery);
    setSelectedIndex(0);
    const trimmed = nextQuery.trim();
    if (!trimmed) {
      setLastSearch({ query: '', indexRef: bitsetIndex, hits: [], elapsedMs: 0 });
      return;
    }
    const t0 = performance.now();
    const results = bitsetIndex.search(trimmed, 12, 0.18);
    const t1 = performance.now();
    setLastSearch({
      query: trimmed,
      indexRef: bitsetIndex,
      hits: results,
      elapsedMs: Number((t1 - t0).toFixed(3)),
    });
  };

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
        setSelectedIndex(0);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  useEffect(() => {
    if (isOpen) {
      const raf = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    }
    setQuery('');
    return undefined;
  }, [isOpen]);

  const handleKeyNavigation = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (hits.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % hits.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + hits.length) % hits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = hits[selectedIndex];
      if (chosen) {
        onSelectItem(chosen.meta);
        setIsOpen(false);
      }
    }
  };

  const renderCategoryBadge = (cat: SearchEntityCategory): React.ReactNode => {
    switch (cat) {
      case 'MACHINE':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#3c8ce0] border border-blue-200/70 dark:bg-blue-950/50 dark:border-blue-500/30 dark:text-blue-300 shrink-0">
            <Cpu className="h-3 w-3" aria-hidden="true" /> {labels.machine}
          </span>
        );
      case 'STOCK_PDR':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200/70 dark:bg-emerald-950/50 dark:border-emerald-500/30 dark:text-emerald-300 shrink-0">
            <Package className="h-3 w-3" aria-hidden="true" /> {labels.stock}
          </span>
        );
      case 'WORK_ORDER':
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 border border-amber-200/70 dark:bg-amber-950/50 dark:border-amber-500/30 dark:text-amber-300 shrink-0">
            <Wrench className="h-3 w-3" aria-hidden="true" /> {labels.wo}
          </span>
        );
    }
  };

  return (
    <>
      <button
        type="button"
        data-testid="command-palette-trigger"
        onClick={() => setIsOpen(true)}
        aria-label={labels.triggerAria}
        title={labels.triggerAria}
        className={`h-8 flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 ${
          compactTrigger ? 'px-2 xl:px-2.5' : 'px-2.5'
        } text-xs font-semibold text-slate-600 dark:text-slate-300 shadow-[0_2px_6px_rgba(0,0,0,0.04)] transition hover:border-[#3c8ce0] hover:text-[#3c8ce0] cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-[#3c8ce0] focus-visible:outline-hidden`}
      >
        <Search className="h-3.5 w-3.5 text-[#3c8ce0] shrink-0" aria-hidden="true" />
        {!compactTrigger && (
          <span className="hidden 2xl:inline max-w-[100px] truncate">{labels.trigger}</span>
        )}
        <kbd
          className={`${
            compactTrigger ? 'hidden xl:inline-block' : 'hidden md:inline-block'
          } rounded bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-500 dark:text-slate-300`}
        >
          Ctrl+K
        </kbd>
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-start justify-center px-4 pt-16 sm:pt-20">
          <button
            type="button"
            tabIndex={-1}
            aria-label={labels.closeAria}
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs cursor-default"
          />
          <dialog
            ref={dialogRef}
            open
            aria-modal="true"
            aria-label={labels.triggerAria}
            dir={isAr ? 'rtl' : 'ltr'}
            data-testid="command-palette-dialog"
            className="relative z-10 m-0 p-0 text-inherit w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <Search className="h-5 w-5 shrink-0 text-[#3c8ce0]" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                data-testid="command-palette-input"
                value={query}
                onChange={(e) => handleQueryChange(e.target.value)}
                onKeyDown={handleKeyNavigation}
                placeholder={labels.placeholder}
                className="w-full bg-transparent text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
              />
              {query.trim() && (
                <span
                  data-testid="command-palette-latency"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-600 tabular-nums dark:bg-slate-800 dark:text-slate-300"
                >
                  <Zap className="h-3 w-3 text-[#3c8ce0]" aria-hidden="true" />
                  {elapsedMs} ms
                </span>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label={labels.closeAria}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-96 overflow-y-auto p-2">
              {items.length === 0 && (
                <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  {labels.emptyStore}
                </div>
              )}
              {items.length > 0 && hits.length === 0 && (
                <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  {labels.empty(query, items.length)}
                </div>
              )}
              {items.length > 0 && hits.length > 0 && (
                <ul className="space-y-1" role="listbox">
                  {hits.map((hit, idx) => {
                    const active = idx === selectedIndex;
                    return (
                      <li key={hit.docId} role="option" aria-selected={active}>
                        <button
                          type="button"
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={() => {
                            onSelectItem(hit.meta);
                            setIsOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-start transition cursor-pointer ${
                            active
                              ? 'bg-[#3c8ce0]/10 ring-1 ring-[#3c8ce0]'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              {renderCategoryBadge(hit.meta.category)}
                              <code className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
                                {hit.meta.code}
                              </code>
                              <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                                {hit.meta.title}
                              </span>
                            </div>
                            <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {hit.meta.subtitle}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {query.trim() && (
                              <span className="font-mono text-[11px] font-bold text-slate-400 tabular-nums">
                                {Math.round(hit.score * 100)}%
                              </span>
                            )}
                            <CornerDownLeft
                              className={`h-3.5 w-3.5 transition ${
                                active ? 'text-[#3c8ce0]' : 'text-slate-300 dark:text-slate-600'
                              }`}
                              aria-hidden="true"
                            />
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/80 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-400">
              <span>{labels.hint} · {items.length}</span>
              <span className="font-mono">{labels.keys}</span>
            </div>
          </dialog>
        </div>,
          document.body
        )}
    </>
  );
};
