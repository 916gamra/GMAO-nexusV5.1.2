import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { RecordFilterCriteria, RecordStatus, RecordType } from '../domain/types';
import { OneUISelect, SelectOption } from './OneUISelect';

interface MobileFilterSheetProps {
  isOpen: boolean;
  onClose: () => void;
  filterCriteria: RecordFilterCriteria;
  onChangeFilters: React.Dispatch<React.SetStateAction<RecordFilterCriteria>>;
  onResetAll: () => void;
  filteredCount: number;
  machinesCount: number;
  machineFilterOptions: ReadonlyArray<SelectOption>;
  familyFilterOptions: ReadonlyArray<SelectOption>;
  typeFilterOptions: ReadonlyArray<SelectOption<'ALL' | RecordType>>;
  statusFilterOptions: ReadonlyArray<SelectOption<'ALL' | RecordStatus>>;
  monthFilterOptions: ReadonlyArray<SelectOption>;
}

export const MobileFilterSheet: React.FC<MobileFilterSheetProps> = ({
  isOpen,
  onClose,
  filterCriteria,
  onChangeFilters,
  onResetAll,
  filteredCount,
  machinesCount,
  machineFilterOptions,
  familyFilterOptions,
  typeFilterOptions,
  statusFilterOptions,
  monthFilterOptions,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs md:hidden no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-filter-sheet-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full rounded-t-[28px] bg-white p-5 pb-safe shadow-2xl space-y-4">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto" />
        <div className="flex items-center justify-between">
          <h3 id="mobile-filter-sheet-title" className="text-base font-bold text-slate-900">
            Filtres des Archives Techniques
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les filtres"
            className="min-h-[40px] min-w-[40px] rounded-full bg-[#F2F4F7] text-slate-600 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="mobile-filter-month"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Période / Mois d’Archive
            </label>
            <OneUISelect
              id="mobile-filter-month"
              ariaLabel="Filtrer par mois d'archive"
              sheetTitle="Période / Mois d’Archive"
              value={filterCriteria.month || 'ALL'}
              options={monthFilterOptions}
              onChange={(val) =>
                onChangeFilters((prev) => ({ ...prev, month: val }))
              }
              variant="soft"
              size="lg"
            />
          </div>

          <div>
            <label
              htmlFor="mobile-filter-machine"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Machine / Équipement
            </label>
            <OneUISelect
              id="mobile-filter-machine"
              ariaLabel="Filtrer par machine"
              sheetTitle="Machine / Équipement"
              value={filterCriteria.machineId}
              options={machineFilterOptions}
              onChange={(val) =>
                onChangeFilters((prev) => ({ ...prev, machineId: val }))
              }
              variant="soft"
              size="lg"
              searchable={machinesCount > 4}
              searchPlaceholder="Chercher un code (ELV-06)..."
            />
          </div>

          <div>
            <label
              htmlFor="mobile-filter-family"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Famille d’équipement
            </label>
            <OneUISelect
              id="mobile-filter-family"
              ariaLabel="Filtrer par famille d’équipement"
              sheetTitle="Famille d’équipement"
              value={filterCriteria.family}
              options={familyFilterOptions}
              onChange={(val) =>
                onChangeFilters((prev) => ({ ...prev, family: val }))
              }
              variant="soft"
              size="lg"
            />
          </div>

          <div>
            <label
              htmlFor="mobile-filter-type"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Catégorie d’entrée
            </label>
            <OneUISelect<'ALL' | RecordType>
              id="mobile-filter-type"
              ariaLabel="Filtrer par catégorie d'entrée"
              sheetTitle="Catégorie d’entrée"
              value={filterCriteria.type}
              options={typeFilterOptions}
              onChange={(val) =>
                onChangeFilters((prev) => ({ ...prev, type: val }))
              }
              variant="soft"
              size="lg"
            />
          </div>

          <div>
            <label
              htmlFor="mobile-filter-status"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Statut Équipement
            </label>
            <OneUISelect<'ALL' | RecordStatus>
              id="mobile-filter-status"
              ariaLabel="Filtrer par statut"
              sheetTitle="Statut Équipement"
              value={filterCriteria.status}
              options={statusFilterOptions}
              onChange={(val) =>
                onChangeFilters((prev) => ({ ...prev, status: val }))
              }
              variant="soft"
              size="lg"
            />
          </div>
        </div>

        <div className="pt-2 pb-4 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              onResetAll();
              onClose();
            }}
            className="min-h-[46px] px-4 py-2.5 rounded-2xl border border-slate-200 bg-[#F2F4F7] text-slate-700 text-xs font-bold cursor-pointer"
          >
            Réinitialiser
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#0369A1] text-white text-sm font-bold cursor-pointer"
          >
            Afficher {filteredCount} résultat(s)
          </button>
        </div>
      </div>
    </div>
  );
};
