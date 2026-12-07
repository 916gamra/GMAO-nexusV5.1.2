import React from 'react';
import { ChevronDown, ChevronUp, Plus, Sliders, Trash2 } from 'lucide-react';
import { CustomField } from '../domain/types';
import { QUICK_CUSTOM_PRESETS } from '../domain/recordMeta';

interface EditorCustomFieldsSectionProps {
  customFields: CustomField[];
  isOpen: boolean;
  onToggle: () => void;
  onAddField: (presetLabel?: string, presetValue?: string) => void;
  onUpdateField: (id: string, field: keyof Omit<CustomField, 'id'>, value: string) => void;
  onRemoveField: (id: string) => void;
}

export const EditorCustomFieldsSection: React.FC<EditorCustomFieldsSectionProps> = ({
  customFields,
  isOpen,
  onToggle,
  onAddField,
  onUpdateField,
  onRemoveField,
}) => {
  return (
    <div className="bg-white border border-slate-900/[0.06] rounded-[24px] p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 mb-3">
        <button
          type="button"
          onClick={onToggle}
          className="flex items-center gap-2 text-left text-xs font-bold text-[#0369A1] uppercase tracking-wider cursor-pointer"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Champs Techniques Libres (Tensions, Pressions, Fusibles, Références)</span>
          <span className="font-mono text-xs text-slate-500">({customFields.length})</span>
          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => onAddField()}
          className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-sky-50 border border-sky-200 text-[#0369A1] text-xs font-bold hover:bg-sky-100 active:scale-[0.97] inline-flex items-center gap-1.5 transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Ajouter champ libre</span>
        </button>
      </div>

      {isOpen && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">
              Ajouts rapides :
            </span>
            {QUICK_CUSTOM_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => onAddField(preset.label, '')}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[11px] font-semibold transition-colors cursor-pointer"
              >
                + {preset.label}
              </button>
            ))}
          </div>

          {customFields.length === 0 ? (
            <p className="text-xs text-slate-500 py-1">
              Ajoutez autant de mesures ou références que nécessaire (ex: Tension à vide: 49.6V,
              Fusibles: 2x 30A DC + 1x 15A AC).
            </p>
          ) : (
            <div className="space-y-2">
              {customFields.map((cf, index) => (
                <div
                  key={cf.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-[#F8FAFC] border border-slate-200 rounded-xl p-2.5"
                >
                  <div className="sm:col-span-5">
                    <input
                      type="text"
                      value={cf.label}
                      onChange={(e) => onUpdateField(cf.id, 'label', e.target.value)}
                      placeholder="Paramètre (ex: Tension à vide, Fusibles...)"
                      aria-label={`Nom du champ libre ${index + 1}`}
                      className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-[#0284C7] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-6">
                    <input
                      type="text"
                      value={cf.value}
                      onChange={(e) => onUpdateField(cf.id, 'value', e.target.value)}
                      placeholder="Valeur / Mesure (ex: 49.6V, 2x 30A DC + 1x 15A AC...)"
                      aria-label={`Valeur du champ libre ${index + 1}`}
                      className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono text-slate-900 tabular-nums focus:border-[#0284C7] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => onRemoveField(cf.id)}
                      aria-label={`Supprimer le champ libre ${index + 1}`}
                      className="min-h-[40px] min-w-[40px] rounded-lg text-rose-700 hover:bg-rose-100 inline-flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
