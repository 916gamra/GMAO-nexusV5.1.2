import React from 'react';
import {
  BookOpen,
  Calendar,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Wrench,
  X,
} from 'lucide-react';
import { RecordFilterCriteria, RecordStatus } from '../domain/types';
import { SelectOption } from './OneUISelect';
import { TranslationDictionary } from '../i18n/translations';

interface MonthChipItem {
  value: string;
  label: string;
  count: number;
}

interface JournalFiltersCardProps {
  filterCriteria: RecordFilterCriteria;
  onChangeFilters: React.Dispatch<React.SetStateAction<RecordFilterCriteria>>;
  onResetFilters: () => void;
  onOpenMobileFilters: () => void;
  totalRecordsCount: number;
  filteredCount: number;
  correctiveCount: number;
  preventiveCount: number;
  noteCount: number;
  activeAdvancedFilterCount: number;
  availableMonths: ReadonlyArray<MonthChipItem>;
  t?: (key: keyof TranslationDictionary) => string;
  machinesCount?: number;
  machineFilterOptions?: ReadonlyArray<SelectOption>;
  familyFilterOptions?: ReadonlyArray<SelectOption>;
  statusFilterOptions?: ReadonlyArray<SelectOption<'ALL' | RecordStatus>>;
  monthFilterOptions?: ReadonlyArray<SelectOption>;
}

export const JournalFiltersCard: React.FC<JournalFiltersCardProps> = ({
  filterCriteria,
  onChangeFilters,
  onResetFilters,
  onOpenMobileFilters,
  totalRecordsCount,
  filteredCount,
  correctiveCount,
  preventiveCount,
  noteCount,
  activeAdvancedFilterCount,
  availableMonths,
  t,
}) => {
  const activeMonth = filterCriteria.month || 'ALL';
  const hasAnyActiveFilter =
    filterCriteria.machineId !== 'ALL' ||
    filterCriteria.family !== 'ALL' ||
    filterCriteria.type !== 'ALL' ||
    filterCriteria.status !== 'ALL' ||
    activeMonth !== 'ALL' ||
    filterCriteria.searchQuery.trim() !== '';

  return (
    <div className="sticky top-[62px] z-20 rounded-[22px] p-2 bg-white/88 backdrop-blur-2xl backdrop-saturate-180 border border-white/95 ring-1 ring-slate-900/[0.08] shadow-[0_12px_26px_-10px_rgba(15,23,42,0.14)] space-y-2 will-change-transform">
      {/* Row 1: Compact Search + Filters Button + Reset */}
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filterCriteria.searchQuery}
            onChange={(e) =>
              onChangeFilters((prev) => ({
                ...prev,
                searchQuery: e.target.value,
              }))
            }
            placeholder="Code (ELV-06), panne, calibre..."
            aria-label="Rechercher dans les archives"
            className="w-full min-h-[40px] rounded-full border border-slate-200 bg-white/85 pl-9 pr-8 py-1.5 text-xs text-slate-900 placeholder:text-slate-500 focus:border-[#0284C7] focus:outline-none"
          />
          {filterCriteria.searchQuery && (
            <button
              type="button"
              onClick={() =>
                onChangeFilters((prev) => ({ ...prev, searchQuery: '' }))
              }
              aria-label="Effacer la recherche"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenMobileFilters}
          aria-label="Ouvrir les filtres avancés"
          className={`min-h-[40px] px-3 rounded-full border text-xs font-bold inline-flex items-center gap-1 shrink-0 active:scale-[0.97] transition-all cursor-pointer ${
            activeAdvancedFilterCount > 0
              ? 'bg-[#0369A1] border-[#0369A1] text-white'
              : 'bg-white border-slate-200 text-slate-800'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>
            {t ? t('archivesFiltersBtn') : 'Filtres'}
            {activeAdvancedFilterCount > 0 ? ` (${activeAdvancedFilterCount})` : ''}
          </span>
        </button>

        {hasAnyActiveFilter && (
          <button
            type="button"
            onClick={onResetFilters}
            aria-label="Réinitialiser les filtres"
            title="Réinitialiser"
            className="min-h-[40px] min-w-[40px] rounded-full bg-rose-50 border border-rose-200 text-[#BE123C] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Row 2: Sticky Horizontal Scrollable Month Chips */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        role="group"
        aria-label="Filtrer par mois"
      >
        <Calendar className="w-3.5 h-3.5 text-[#0369A1] shrink-0 ml-1" />
        <button
          type="button"
          onClick={() => onChangeFilters((prev) => ({ ...prev, month: 'ALL' }))}
          className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            activeMonth === 'ALL'
              ? 'bg-[#0369A1] text-white'
              : 'bg-[#F8FAFC] border border-slate-200 text-slate-700'
          }`}
        >
          {t ? t('archivesAllMonths') : 'Tous'} ({totalRecordsCount})
        </button>

        {availableMonths.map((m) => {
          const isSelected = activeMonth === m.value;
          return (
            <button
              key={m.value}
              type="button"
              onClick={() =>
                onChangeFilters((prev) => ({
                  ...prev,
                  month: prev.month === m.value ? 'ALL' : m.value,
                }))
              }
              className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-[#0369A1] text-white'
                  : 'bg-[#F8FAFC] border border-slate-200 text-slate-700'
              }`}
            >
              {m.label} ({m.count})
            </button>
          );
        })}
      </div>

      {/* Row 3: Compact Type Filter Chips + Live Count */}
      <div
        className="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar"
        role="group"
        aria-label="Filtrer par type"
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeFilters((prev) => ({ ...prev, type: 'ALL' }))}
            className={`min-h-[30px] px-2.5 rounded-full text-[10.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
              filterCriteria.type === 'ALL'
                ? 'bg-[#0F172A] text-white'
                : 'bg-[#F8FAFC] border border-slate-200 text-slate-700'
            }`}
          >
            Tout
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeFilters((prev) => ({
                ...prev,
                type: prev.type === 'corrective' ? 'ALL' : 'corrective',
              }))
            }
            className={`min-h-[30px] px-2.5 rounded-full text-[10.5px] font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer ${
              filterCriteria.type === 'corrective'
                ? 'bg-[#BE123C] text-white'
                : 'bg-[#F8FAFC] border border-slate-200 text-[#BE123C]'
            }`}
          >
            <Wrench className="w-3 h-3" />
            <span>Cur. ({correctiveCount})</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeFilters((prev) => ({
                ...prev,
                type: prev.type === 'preventive' ? 'ALL' : 'preventive',
              }))
            }
            className={`min-h-[30px] px-2.5 rounded-full text-[10.5px] font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer ${
              filterCriteria.type === 'preventive'
                ? 'bg-[#047857] text-white'
                : 'bg-[#F8FAFC] border border-slate-200 text-[#047857]'
            }`}
          >
            <ShieldCheck className="w-3 h-3" />
            <span>PM ({preventiveCount})</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeFilters((prev) => ({
                ...prev,
                type: prev.type === 'note' ? 'ALL' : 'note',
              }))
            }
            className={`min-h-[30px] px-2.5 rounded-full text-[10.5px] font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer ${
              filterCriteria.type === 'note'
                ? 'bg-[#B45309] text-white'
                : 'bg-[#F8FAFC] border border-slate-200 text-[#B45309]'
            }`}
          >
            <BookOpen className="w-3 h-3" />
            <span>Note ({noteCount})</span>
          </button>
        </div>

        <span className="font-mono text-[10.5px] font-extrabold text-slate-500 shrink-0 pr-1 tabular-nums">
          {filteredCount}
        </span>
      </div>
    </div>
  );
};
