import React from 'react';
import { createPortal } from 'react-dom';
import { Check, Search, X } from 'lucide-react';
import { PopoverRect, SelectOption } from './oneUiSelectUtils';

interface OneUISelectMenuProps<T extends string> {
  listboxId: string;
  ariaLabel: string;
  sheetTitle?: string;
  value: T;
  filteredOptions: ReadonlyArray<SelectOption<T>>;
  highlightedIndex: number;
  isMobileViewport: boolean;
  popoverRect: PopoverRect | null;
  showSearch: boolean;
  searchQuery: string;
  searchPlaceholder: string;
  menuRef: React.RefObject<HTMLDivElement | null>;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onSearchChange: (value: string) => void;
  onHighlight: (index: number) => void;
  onSelect: (value: T) => void;
  onClose: () => void;
  onListKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
}

function getOptionRowClass(isSelected: boolean, isHighlighted: boolean): string {
  if (isSelected) return 'bg-[#E0F2FE]/90 text-[#0369A1] font-bold';
  if (isHighlighted) return 'bg-slate-900/[0.05] text-slate-900 font-medium';
  return 'text-slate-800 hover:bg-slate-900/[0.04] font-medium';
}

export function OneUISelectMenu<T extends string>({
  listboxId,
  ariaLabel,
  sheetTitle,
  value,
  filteredOptions,
  highlightedIndex,
  isMobileViewport,
  popoverRect,
  showSearch,
  searchQuery,
  searchPlaceholder,
  menuRef,
  searchInputRef,
  onSearchChange,
  onHighlight,
  onSelect,
  onClose,
  onListKeyDown,
}: Readonly<OneUISelectMenuProps<T>>) {
  if (typeof document === 'undefined') return null;

  const optionsList = (
    <div
      id={listboxId}
      role="listbox"
      tabIndex={-1}
      aria-label={ariaLabel}
      onKeyDown={onListKeyDown}
      className="overflow-y-auto overscroll-contain p-1.5 space-y-1 max-h-[54dvh] md:max-h-[268px]"
    >
      {filteredOptions.length === 0 ? (
        <div className="px-3 py-5 text-center text-xs text-slate-500">
          Aucun résultat pour « {searchQuery} »
        </div>
      ) : (
        filteredOptions.map((opt, idx) => {
          const isSelected = opt.value === value;
          const isHighlighted = idx === highlightedIndex;
          return (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={isSelected}
              onMouseEnter={() => onHighlight(idx)}
              onClick={() => onSelect(opt.value)}
              className={`w-full min-h-[44px] md:min-h-[40px] px-3 py-2 rounded-2xl text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${getOptionRowClass(isSelected, isHighlighted)}`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {opt.dotColor && (
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: opt.dotColor }}
                  />
                )}
                {opt.badge && (
                  <span
                    className={`font-mono text-[11px] font-extrabold px-2 py-0.5 rounded-lg shrink-0 tabular-nums ${
                      isSelected
                        ? 'bg-white text-[#0369A1] shadow-2xs'
                        : 'bg-[#F2F4F7] text-[#0369A1]'
                    }`}
                  >
                    {opt.badge}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="text-xs sm:text-[13px] leading-snug truncate">{opt.label}</div>
                  {opt.subtitle && (
                    <div className="text-[11px] text-slate-500 truncate">{opt.subtitle}</div>
                  )}
                </div>
              </div>

              {isSelected && <Check className="w-4 h-4 text-[#0369A1] shrink-0" />}
            </button>
          );
        })
      )}
    </div>
  );

  return createPortal(
    isMobileViewport ? (
      <div
        className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/40 backdrop-blur-xs no-print"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          ref={menuRef}
          role="dialog"
          aria-modal="true"
          aria-label={sheetTitle || ariaLabel}
          className="oneui-sheet-up w-full rounded-t-[28px] bg-white/92 backdrop-blur-2xl backdrop-saturate-150 border-t border-white/90 shadow-[0_-16px_48px_-12px_rgba(15,23,42,0.22)] px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+16px)] space-y-3"
        >
          <div className="w-10 h-1 bg-slate-300/90 rounded-full mx-auto" />
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="text-sm font-extrabold text-slate-900 truncate">
              {sheetTitle || ariaLabel}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le sélecteur"
              className="min-h-[38px] min-w-[38px] rounded-full bg-[#F2F4F7] text-slate-600 inline-flex items-center justify-center active:scale-[0.96] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {showSearch && (
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full min-h-[42px] rounded-full border border-slate-200 bg-white/80 pl-10 pr-9 py-2 text-xs text-slate-900 focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Effacer le filtre"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {optionsList}
        </div>
      </div>
    ) : (
      popoverRect && (
        <div
          ref={menuRef}
          className="oneui-popover-in fixed z-[70] rounded-[22px] bg-white/88 backdrop-blur-2xl backdrop-saturate-150 border border-white/90 ring-1 ring-slate-900/[0.08] shadow-[0_20px_48px_-12px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] overflow-hidden no-print"
          style={{
            top: `${popoverRect.top}px`,
            left: `${popoverRect.left}px`,
            width: `${popoverRect.width}px`,
            maxHeight: `${popoverRect.maxHeight}px`,
          }}
        >
          {showSearch && (
            <div className="p-2 border-b border-slate-900/[0.06] bg-white/50">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  onKeyDown={onListKeyDown}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="w-full min-h-[36px] rounded-full border border-slate-200/90 bg-white/85 pl-8 pr-7 py-1 text-xs text-slate-900 focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/20"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    aria-label="Effacer le filtre"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {optionsList}
        </div>
      )
    ),
    document.body
  );
}
