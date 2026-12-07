import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  computePopoverPosition,
  filterSelectOptions,
  PopoverRect,
  SelectOption,
} from './oneUiSelectUtils';
import { OneUISelectMenu } from './OneUISelectMenu';

export type { SelectOption };

interface OneUISelectProps<T extends string = string> {
  id?: string;
  value: T;
  options: ReadonlyArray<SelectOption<T>>;
  onChange: (value: T) => void;
  ariaLabel: string;
  sheetTitle?: string;
  placeholder?: string;
  variant?: 'glass' | 'field' | 'soft';
  size?: 'sm' | 'md' | 'lg';
  searchable?: boolean;
  searchPlaceholder?: string;
  minMenuWidth?: number;
  className?: string;
}

export function OneUISelect<T extends string = string>({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  sheetTitle,
  placeholder = 'Sélectionner...',
  variant = 'field',
  size = 'md',
  searchable,
  searchPlaceholder = 'Filtrer la liste...',
  minMenuWidth = 230,
  className = '',
}: OneUISelectProps<T>) {
  const reactId = useId();
  const listboxId = `oneui-listbox-${reactId}`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [popoverRect, setPopoverRect] = useState<PopoverRect | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const showSearch = searchable ?? options.length >= 7;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || options[0],
    [options, value]
  );

  const filteredOptions = useMemo(
    () => filterSelectOptions(options, searchQuery),
    [options, searchQuery]
  );

  const updateGeometry = useCallback(() => {
    if (typeof window === 'undefined') return;
    const mobile = window.matchMedia('(max-width: 767px)').matches;
    setIsMobileViewport(mobile);

    if (!mobile && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setPopoverRect(
        computePopoverPosition(
          {
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
            width: rect.width,
          },
          {
            width: window.innerWidth,
            height: window.innerHeight,
          },
          340,
          minMenuWidth
        )
      );
    }
  }, [minMenuWidth]);

  const closeMenu = useCallback((restoreFocus = false) => {
    setIsOpen(false);
    setSearchQuery('');
    if (restoreFocus) {
      window.requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  const openMenu = useCallback(() => {
    updateGeometry();
    const activeIdx = Math.max(
      0,
      options.findIndex((opt) => opt.value === value)
    );
    setHighlightedIndex(activeIdx);
    setSearchQuery('');
    setIsOpen(true);
  }, [options, updateGeometry, value]);

  useEffect(() => {
    if (!isOpen) return;

    const handleResize = () => updateGeometry();
    const handleScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updateGeometry();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu(true);
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [isOpen, closeMenu, updateGeometry]);

  useEffect(() => {
    if (isOpen && showSearch && !isMobileViewport) {
      const timer = window.setTimeout(() => searchInputRef.current?.focus(), 20);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen, showSearch, isMobileViewport]);

  const handleSelectOption = (nextValue: T) => {
    onChange(nextValue);
    closeMenu(true);
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!isOpen) {
        openMenu();
      } else if (filteredOptions[highlightedIndex]) {
        handleSelectOption(filteredOptions[highlightedIndex].value);
      }
    }
  };

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (filteredOptions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHighlightedIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setHighlightedIndex(filteredOptions.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredOptions[highlightedIndex];
      if (target) handleSelectOption(target.value);
    }
  };

  const sizeClasses =
    size === 'sm'
      ? 'min-h-[40px] px-3.5 py-1.5 text-xs'
      : size === 'lg'
      ? 'min-h-[46px] px-3.5 py-2 text-sm'
      : 'min-h-[44px] px-3.5 py-2 text-xs sm:text-sm';

  const variantClasses =
    variant === 'glass'
      ? `rounded-full border border-white/80 ring-1 ring-slate-900/[0.07] bg-white/55 hover:bg-white/80 text-slate-800 shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] ${
          isOpen ? 'bg-white/90 border-[#0284C7] ring-2 ring-[#0284C7]/20' : ''
        }`
      : variant === 'soft'
      ? `rounded-2xl border border-slate-200 bg-[#F2F4F7] hover:bg-slate-200/60 text-slate-900 ${
          isOpen ? 'bg-white border-[#0284C7] ring-2 ring-[#0284C7]/20' : ''
        }`
      : `rounded-xl border border-slate-300 bg-white hover:border-slate-400 text-slate-900 ${
          isOpen ? 'border-[#0284C7] ring-2 ring-[#0284C7]/20' : ''
        }`;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-label={ariaLabel}
        onClick={() => (isOpen ? closeMenu(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        className={`w-full flex items-center justify-between gap-2 text-left font-semibold transition-all focus:outline-none cursor-pointer ${sizeClasses} ${variantClasses} ${className}`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {selectedOption?.dotColor && (
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: selectedOption.dotColor }}
            />
          )}
          {selectedOption?.badge && (
            <span className="font-mono text-[11px] font-extrabold text-[#0369A1] bg-[#E0F2FE]/80 px-1.5 py-0.5 rounded-md shrink-0 tabular-nums">
              {selectedOption.badge}
            </span>
          )}
          <span className="truncate">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[#0369A1]' : ''
          }`}
        />
      </button>

      {isOpen && (
        <OneUISelectMenu
          listboxId={listboxId}
          ariaLabel={ariaLabel}
          sheetTitle={sheetTitle}
          value={value}
          filteredOptions={filteredOptions}
          highlightedIndex={highlightedIndex}
          isMobileViewport={isMobileViewport}
          popoverRect={popoverRect}
          showSearch={showSearch}
          searchQuery={searchQuery}
          searchPlaceholder={searchPlaceholder}
          menuRef={menuRef}
          searchInputRef={searchInputRef}
          onSearchChange={(q) => {
            setSearchQuery(q);
            setHighlightedIndex(0);
          }}
          onHighlight={setHighlightedIndex}
          onSelect={handleSelectOption}
          onClose={() => closeMenu(true)}
          onListKeyDown={handleListKeyDown}
        />
      )}
    </>
  );
}

