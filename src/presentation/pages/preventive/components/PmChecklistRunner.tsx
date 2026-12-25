import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, ListChecks, MinusCircle, XCircle } from 'lucide-react';
import type {
  PmChecklistItem,
  PmChecklistItemStatus,
  PmChecklistResponse,
} from '../../../../types/preventiveChecklist';
import {
  evaluatePmChecklistExecution,
  isNumericOutOfRange,
} from '../../../../domain/preventive/preventiveChecklistService';

export interface PmChecklistRunnerProps {
  items: PmChecklistItem[];
  responses: PmChecklistResponse[];
  onChange: (
    nextResponses: PmChecklistResponse[],
    evaluation: ReturnType<typeof evaluatePmChecklistExecution>
  ) => void;
  taskCode?: string;
  machineCode?: string;
  composant?: string;
}

export default function PmChecklistRunner({
  items,
  responses,
  onChange,
  taskCode,
  machineCode,
  composant,
}: PmChecklistRunnerProps) {
  const evaluation = useMemo(
    () => evaluatePmChecklistExecution(items, responses, { taskCode, machineCode, composant }),
    [items, responses, taskCode, machineCode, composant]
  );

  if (!Array.isArray(items) || items.length === 0) return null;

  const responseMap = new Map<string, PmChecklistResponse>();
  for (const r of responses || []) {
    if (r?.itemId) responseMap.set(r.itemId, r);
  }

  const updateResponse = (item: PmChecklistItem, patch: Partial<PmChecklistResponse>) => {
    const nextList = items.map((it) => {
      const existing = responseMap.get(it.id) || {
        itemId: it.id,
        label: it.label,
        type: it.type,
        status: 'OK' as PmChecklistItemStatus,
        numericValue: null,
        textValue: '',
        unit: it.unit,
        minValue: it.minValue,
        maxValue: it.maxValue,
        outOfRange: false,
        note: '',
      };
      if (it.id !== item.id) return existing;

      const merged: PmChecklistResponse = { ...existing, ...patch };
      if (it.type === 'NUMERIC_RANGE' && merged.status !== 'NA') {
        const out = isNumericOutOfRange(merged.numericValue, it.minValue, it.maxValue);
        merged.outOfRange = out;
        if (merged.numericValue !== null && merged.numericValue !== undefined) {
          merged.status = out ? 'NOK' : 'OK';
        }
      }
      return merged;
    });

    const nextEval = evaluatePmChecklistExecution(items, nextList, {
      taskCode,
      machineCode,
      composant,
    });
    onChange(nextList, nextEval);
  };

  const progressPct =
    evaluation.summary.total > 0
      ? Math.round((evaluation.summary.completed / evaluation.summary.total) * 100)
      : 0;

  return (
    <div
      data-testid="pm-checklist-runner"
      className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700/80 space-y-3 text-xs"
    >
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <div className="nexus-icon-box w-7 h-7 rounded-xl flex items-center justify-center">
            <ListChecks className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <div className="font-black text-slate-900 dark:text-slate-100 uppercase tracking-wide text-[11px]">
              Gamme de Contrôle ({evaluation.summary.completed}/{evaluation.summary.total})
            </div>
            <div className="flex items-center gap-2 text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                OK: {evaluation.summary.ok}
              </span>
              <span className="text-rose-700 dark:text-rose-400 font-bold">
                NOK: {evaluation.summary.nok}
              </span>
              <span>N/A: {evaluation.summary.na}</span>
            </div>
          </div>
        </div>

        <div className="w-28">
          <div className="flex justify-between text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 mb-0.5 tabular-nums">
            <span>Avancement</span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all ${
                evaluation.summary.nok > 0 ? 'bg-rose-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
        {items.map((item, idx) => {
          const resp = responseMap.get(item.id);
          const status: PmChecklistItemStatus = resp?.status || 'OK';
          const outOfRange =
            item.type === 'NUMERIC_RANGE' &&
            status !== 'NA' &&
            isNumericOutOfRange(resp?.numericValue, item.minValue, item.maxValue);
          const effectiveStatus: PmChecklistItemStatus = outOfRange ? 'NOK' : status;

          const boundsLabel =
            item.type === 'NUMERIC_RANGE'
              ? [
                  item.minValue !== undefined && item.minValue !== null ? `min ${item.minValue}` : '',
                  item.maxValue !== undefined && item.maxValue !== null ? `max ${item.maxValue}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
              : '';

          return (
            <div
              key={item.id}
              data-testid={`pm-checklist-row-${item.id}`}
              className={`p-2.5 rounded-xl border transition-colors space-y-2 ${
                effectiveStatus === 'NOK'
                  ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800'
                  : effectiveStatus === 'NA'
                  ? 'bg-slate-100/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700'
                  : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    <span className="font-mono text-slate-400 mr-1.5">#{idx + 1}</span>
                    {item.label}
                  </div>
                  {boundsLabel && (
                    <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      Tolérance : {boundsLabel} {item.unit || ''}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateResponse(item, { status: 'OK' })}
                    className={`px-2 py-1 rounded-lg text-[10.5px] font-black inline-flex items-center gap-1 cursor-pointer border ${
                      effectiveStatus === 'OK'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>OK</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateResponse(item, { status: 'NOK' })}
                    className={`px-2 py-1 rounded-lg text-[10.5px] font-black inline-flex items-center gap-1 cursor-pointer border ${
                      effectiveStatus === 'NOK'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <XCircle className="w-3 h-3" />
                    <span>NOK</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateResponse(item, { status: 'NA', outOfRange: false })}
                    className={`px-2 py-1 rounded-lg text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer border ${
                      effectiveStatus === 'NA'
                        ? 'bg-slate-600 text-white border-slate-600'
                        : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <MinusCircle className="w-3 h-3" />
                    <span>N/A</span>
                  </button>
                </div>
              </div>

              {item.type === 'NUMERIC_RANGE' && effectiveStatus !== 'NA' && (
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="number"
                    step="any"
                    aria-label={`Mesure ${item.label}`}
                    value={resp?.numericValue ?? ''}
                    onChange={(e) =>
                      updateResponse(item, {
                        numericValue: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    placeholder="Valeur mesurée..."
                    className={`w-36 px-2.5 py-1.5 rounded-lg border font-mono font-bold tabular-nums text-xs ${
                      outOfRange
                        ? 'bg-white dark:bg-slate-950 border-rose-400 text-rose-700 dark:text-rose-300'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                    }`}
                  />
                  {item.unit && (
                    <span className="font-mono font-bold text-slate-500 dark:text-slate-400">
                      {item.unit}
                    </span>
                  )}
                  {outOfRange && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200 font-black text-[10px]">
                      <AlertTriangle className="w-3 h-3" />
                      HORS TOLÉRANCE → Auto-DI ({item.priorityOnFail || 'HAUTE'})
                    </span>
                  )}
                </div>
              )}

              {item.type === 'TEXT' && effectiveStatus !== 'NA' && (
                <input
                  type="text"
                  value={resp?.textValue || ''}
                  onChange={(e) => updateResponse(item, { textValue: e.target.value })}
                  placeholder="Constat / relevé qualitatif..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                />
              )}

              {effectiveStatus === 'NOK' && (
                <input
                  type="text"
                  value={resp?.note || ''}
                  onChange={(e) => updateResponse(item, { note: e.target.value })}
                  placeholder="Préciser l'anomalie constatée pour la DI corrective..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-rose-300 dark:border-rose-800 text-xs font-medium text-rose-900 dark:text-rose-100"
                />
              )}
            </div>
          );
        })}
      </div>

      {evaluation.shouldAutoTriggerDi && (
        <div
          data-testid="pm-checklist-autodi-banner"
          className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-100 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <div className="font-black text-[11px] uppercase">
              Déclenchement Auto-DI Activé · Priorité {evaluation.recommendedDiPriority}
            </div>
            <p className="text-[11px] text-rose-800 dark:text-rose-200 break-words">
              {evaluation.failureSummary}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
