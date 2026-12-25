import React from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, Sparkles, ListChecks } from 'lucide-react';
import type { PmChecklistFailPriority, PmChecklistItem, PmChecklistItemType } from '../../../../types/preventiveChecklist';
import { buildDefaultChecklistFromAcceptanceCriteria } from '../../../../domain/preventive/preventiveChecklistService';

export interface PmChecklistEditorProps {
  items: PmChecklistItem[];
  onChange: (nextItems: PmChecklistItem[]) => void;
  acceptanceCriteria?: string;
}

export default function PmChecklistEditor({
  items,
  onChange,
  acceptanceCriteria = '',
}: PmChecklistEditorProps) {
  const safeItems = Array.isArray(items) ? items : [];

  const handleAdd = () => {
    const nextIdx = safeItems.length + 1;
    onChange([
      ...safeItems,
      {
        id: `CHK-${Date.now().toString(36).toUpperCase()}-${nextIdx}`,
        label: '',
        type: 'PASS_FAIL',
        required: true,
        autoDiOnFail: true,
        priorityOnFail: 'HAUTE',
      },
    ]);
  };

  const handleGenerateFromCriteria = () => {
    const generated = buildDefaultChecklistFromAcceptanceCriteria(acceptanceCriteria);
    if (generated.length === 0) return;
    const existingLabels = new Set(safeItems.map((i) => i.label.trim().toLowerCase()));
    const fresh = generated.filter((g) => !existingLabels.has(g.label.trim().toLowerCase()));
    onChange([...safeItems, ...fresh]);
  };

  const updateItem = (idx: number, patch: Partial<PmChecklistItem>) => {
    onChange(safeItems.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const removeItem = (idx: number) => {
    onChange(safeItems.filter((_, i) => i !== idx));
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= safeItems.length) return;
    const next = [...safeItems];
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    onChange(next);
  };

  return (
    <div
      data-testid="pm-checklist-editor"
      className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/80 space-y-3"
    >
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <div className="nexus-icon-box w-7 h-7 rounded-xl flex items-center justify-center">
            <ListChecks className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
              Gamme de Contrôle Structurée (Checklist PM)
            </div>
            <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
              Tout point NOK ou mesure hors tolérance déclenche une DI corrective automatique.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {String(acceptanceCriteria || '').trim().length > 0 && (
            <button
              type="button"
              onClick={handleGenerateFromCriteria}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[10.5px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-800 cursor-pointer"
              title="Convertir automatiquement les critères d'acceptation EN 13306 en points de contrôle"
            >
              <Sparkles className="w-3 h-3" />
              <span>Générer depuis critères</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleAdd}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[10.5px] font-black bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ajouter un point</span>
          </button>
        </div>
      </div>

      {safeItems.length === 0 ? (
        <div className="text-[11px] text-slate-500 dark:text-slate-400 italic px-2 py-1.5 bg-white/70 dark:bg-slate-800/50 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
          Aucun point de contrôle défini. Ajoutez des vérifications OK/NOK ou des mesures numériques avec tolérances.
        </div>
      ) : (
        <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
          {safeItems.map((item, idx) => (
            <div
              key={item.id || idx}
              className="p-2.5 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2"
            >
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono font-black text-slate-400 w-5 shrink-0 tabular-nums">
                  #{idx + 1}
                </span>
                <input
                  type="text"
                  value={item.label}
                  onChange={(e) => updateItem(idx, { label: e.target.value })}
                  placeholder="Ex: Température palier avant, Pression circuit hydraulique..."
                  className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100"
                />
                <select
                  value={item.type}
                  onChange={(e) => updateItem(idx, { type: e.target.value as PmChecklistItemType })}
                  aria-label="Type de point de contrôle"
                  className="px-2 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold text-slate-700 dark:text-slate-200"
                >
                  <option value="PASS_FAIL">OK / NOK</option>
                  <option value="NUMERIC_RANGE">Mesure [Min-Max]</option>
                  <option value="TEXT">Note / Constat</option>
                </select>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => moveItem(idx, -1)}
                    disabled={idx === 0}
                    aria-label="Monter le point"
                    className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveItem(idx, 1)}
                    disabled={idx === safeItems.length - 1}
                    aria-label="Descendre le point"
                    className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(idx)}
                    aria-label="Supprimer le point"
                    className="p-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center flex-wrap gap-2 pl-7 text-[11px]">
                {item.type === 'NUMERIC_RANGE' && (
                  <>
                    <input
                      type="number"
                      step="any"
                      value={item.minValue ?? ''}
                      onChange={(e) =>
                        updateItem(idx, {
                          minValue: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      placeholder="Min"
                      aria-label="Seuil minimum"
                      className="w-20 px-2 py-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-mono tabular-nums"
                    />
                    <input
                      type="number"
                      step="any"
                      value={item.maxValue ?? ''}
                      onChange={(e) =>
                        updateItem(idx, {
                          maxValue: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      placeholder="Max"
                      aria-label="Seuil maximum"
                      className="w-20 px-2 py-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-mono tabular-nums"
                    />
                    <input
                      type="text"
                      value={item.unit || ''}
                      onChange={(e) => updateItem(idx, { unit: e.target.value })}
                      placeholder="Unité (°C, bar...)"
                      aria-label="Unité de mesure"
                      className="w-24 px-2 py-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-mono"
                    />
                  </>
                )}

                <label className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={item.autoDiOnFail !== false}
                    onChange={(e) => updateItem(idx, { autoDiOnFail: e.target.checked })}
                    className="rounded border-slate-300 text-rose-600"
                  />
                  <span>Auto-DI si NOK</span>
                </label>

                {item.autoDiOnFail !== false && (
                  <select
                    value={item.priorityOnFail || 'HAUTE'}
                    onChange={(e) =>
                      updateItem(idx, { priorityOnFail: e.target.value as PmChecklistFailPriority })
                    }
                    aria-label="Priorité DI en cas d'échec"
                    className="px-2 py-0.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg text-[10.5px] font-bold text-amber-900 dark:text-amber-200"
                  >
                    <option value="NORMALE">DI Normale</option>
                    <option value="HAUTE">DI Haute</option>
                    <option value="URGENTE">DI Urgente</option>
                  </select>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
