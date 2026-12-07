import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  Plus,
} from 'lucide-react';
import { EQUIPMENT_FAMILY_SUGGESTIONS, Machine, PlantZone } from '../domain/types';

interface MachineFormCardProps {
  editingMachine: Machine | null;
  distinctFamilies: ReadonlyArray<string>;
  registeredZones?: ReadonlyArray<PlantZone>;
  isExpandedMobile: boolean;
  embeddedInSheet?: boolean;
  onToggleMobileExpand: () => void;
  code: string;
  name: string;
  family: string;
  zone: string;
  formError: string | null;
  onChangeCode: (value: string) => void;
  onChangeName: (value: string) => void;
  onChangeFamily: (value: string) => void;
  onChangeZone: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onCancelEdit: () => void;
}

export const MachineFormCard: React.FC<MachineFormCardProps> = ({
  editingMachine,
  distinctFamilies,
  registeredZones = [],
  isExpandedMobile,
  embeddedInSheet = false,
  onToggleMobileExpand,
  code,
  name,
  family,
  zone,
  formError,
  onChangeCode,
  onChangeName,
  onChangeFamily,
  onChangeZone,
  onSubmit,
  onCancelEdit,
}) => {
  const [isFamilyDropdownOpen, setIsFamilyDropdownOpen] = useState(false);
  const familyComboboxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isFamilyDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (familyComboboxRef.current && !familyComboboxRef.current.contains(e.target as Node)) {
        setIsFamilyDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFamilyDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isFamilyDropdownOpen]);

  const allFamilySuggestions = useMemo(() => {
    const merged = Array.from(new Set([...EQUIPMENT_FAMILY_SUGGESTIONS, ...distinctFamilies]));
    const q = family.trim().toLowerCase();
    if (!q) return merged;
    const matched = merged.filter((item) => item.toLowerCase().includes(q));
    return matched.length > 0 ? matched : merged;
  }, [distinctFamilies, family]);

  const isEditing = Boolean(editingMachine);
  const isRegistrationExpanded = embeddedInSheet || isExpandedMobile || isEditing;

  return (
    <div
      className={
        embeddedInSheet
          ? 'w-full'
          : 'lg:col-span-5 lg:sticky lg:top-[calc(env(safe-area-inset-top,0px)+122px)] bg-white border border-sky-900/[0.08] rounded-[26px] p-4 sm:p-5 shadow-[0_8px_24px_-10px_rgba(3,105,161,0.12),0_1px_2px_rgba(15,23,42,0.04)]'
      }
    >
      {!embeddedInSheet && (
        <div
          className={`flex items-center justify-between gap-2.5 ${
            isRegistrationExpanded
              ? 'border-b border-slate-100 pb-3.5 mb-4'
              : 'lg:border-b lg:border-slate-100 lg:pb-3.5 lg:mb-4'
          }`}
        >
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-[#E0F2FE] text-[#0369A1] flex items-center justify-center shrink-0">
              {isEditing ? <Edit3 className="w-4 h-4" /> : <Plus className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] sm:text-base font-bold text-slate-900 leading-snug">
                {isEditing ? 'Modifier l’Équipement' : 'Référencer une Machine'}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-snug">
                Code GMAO, désignation et famille
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleMobileExpand}
            aria-expanded={isRegistrationExpanded}
            aria-controls="machine-registration-form"
            className={`lg:hidden min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1 shrink-0 active:scale-[0.97] transition-all cursor-pointer ${
              isRegistrationExpanded
                ? 'bg-[#F2F4F7] text-slate-700 hover:bg-slate-200/70'
                : 'bg-[#0369A1] text-white shadow-xs hover:bg-[#0284C7]'
            }`}
          >
            {isRegistrationExpanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Réduire</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Ajouter</span>
              </>
            )}
          </button>
        </div>
      )}

      <div
        id="machine-registration-form"
        className={isRegistrationExpanded ? 'block' : 'hidden lg:block'}
      >
        {formError && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-[#BE123C] flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor="mach-code-input"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Code Machine (Identifiant GMAO) *
            </label>
            <input
              id="mach-code-input"
              type="text"
              value={code}
              onChange={(e) => onChangeCode(e.target.value.toUpperCase())}
              placeholder="Ex: ELV-06, PRM-11, LAS-01"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-mono font-bold text-slate-900 uppercase focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/20"
              required
            />
          </div>

          <div>
            <label
              htmlFor="mach-name-input"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Désignation Complète *
            </label>
            <input
              id="mach-name-input"
              type="text"
              value={name}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder="Ex: Chariot élévateur électrique 48V"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/20"
              required
            />
          </div>

          <div ref={familyComboboxRef} className="relative">
            <label
              htmlFor="mach-family-input"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Famille / Type d’Équipement *
            </label>
            <div className="relative">
              <input
                id="mach-family-input"
                type="text"
                value={family}
                onFocus={() => setIsFamilyDropdownOpen(true)}
                onChange={(e) => {
                  onChangeFamily(e.target.value);
                  setIsFamilyDropdownOpen(true);
                }}
                placeholder="Sélectionner ou saisir une famille..."
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 py-2 text-sm text-slate-900 focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/20"
                required
              />
              <button
                type="button"
                onClick={() => setIsFamilyDropdownOpen((prev) => !prev)}
                aria-label="Afficher les suggestions de famille"
                aria-expanded={isFamilyDropdownOpen}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] rounded-lg text-slate-500 hover:bg-slate-100 inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-150 ${
                    isFamilyDropdownOpen ? 'rotate-180 text-[#0369A1]' : ''
                  }`}
                />
              </button>
            </div>

            {isFamilyDropdownOpen && (
              <div
                role="listbox"
                aria-label="Suggestions de familles d'équipement"
                className="oneui-popover-in absolute left-0 right-0 mt-1.5 z-30 max-h-52 overflow-y-auto rounded-[20px] bg-white/90 backdrop-blur-2xl backdrop-saturate-150 border border-white/90 ring-1 ring-slate-900/[0.08] shadow-[0_18px_40px_-10px_rgba(15,23,42,0.18)] p-1.5 space-y-0.5"
              >
                {allFamilySuggestions.map((fam) => {
                  const isActive = family === fam;
                  return (
                    <button
                      key={fam}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onClick={() => {
                        onChangeFamily(fam);
                        setIsFamilyDropdownOpen(false);
                      }}
                      className={`w-full min-h-[40px] px-3 py-1.5 rounded-xl text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#E0F2FE] text-[#0369A1]'
                          : 'text-slate-800 hover:bg-slate-900/[0.04]'
                      }`}
                    >
                      <span>{fam}</span>
                      {isActive && <Check className="w-3.5 h-3.5 text-[#0369A1] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5 mt-2">
              {EQUIPMENT_FAMILY_SUGGESTIONS.slice(0, 6).map((fam) => (
                <button
                  key={fam}
                  type="button"
                  onClick={() => {
                    onChangeFamily(fam);
                    setIsFamilyDropdownOpen(false);
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    family === fam
                      ? 'bg-sky-50 border-sky-300 text-[#0369A1]'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {fam}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="mach-zone-input"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Atelier / Ligne / Zone Usine
            </label>
            <input
              id="mach-zone-input"
              type="text"
              value={zone}
              onChange={(e) => onChangeZone(e.target.value)}
              placeholder="Ex: Atelier Tôlerie & Perçage / Z-PROD-01"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0284C7] focus:outline-none"
            />
            {registeredZones.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {registeredZones.map((rz) => {
                  const isSelected =
                    zone.trim().toLowerCase() === rz.name.toLowerCase() ||
                    zone.trim().toUpperCase() === rz.code.toUpperCase();
                  return (
                    <button
                      key={rz.id}
                      type="button"
                      onClick={() => onChangeZone(rz.name)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-sky-100 border-sky-400 text-[#0369A1]'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="font-mono mr-1">{rz.code}</span>· {rz.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-2 flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-full bg-[#0369A1] hover:bg-[#0284C7] active:scale-[0.98] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isEditing ? 'Mettre à jour la Machine' : 'Enregistrer la Machine'}</span>
            </button>
            {isEditing && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="min-h-[46px] px-4 py-2.5 rounded-full bg-[#F2F4F7] hover:bg-slate-200/70 text-slate-700 text-xs font-semibold transition-all cursor-pointer"
              >
                Annuler
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
