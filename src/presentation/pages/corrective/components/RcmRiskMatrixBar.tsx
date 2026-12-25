import React, { useMemo, useState } from 'react';
import { ShieldAlert, ArrowDownWideNarrow, SlidersHorizontal, Check, X } from 'lucide-react';
import {
  buildRcmPriorityOverrideAuditPayload,
  evaluateCorrectiveRcmRisk,
  rankCorrectiveQueueByRcmRisk,
  RCM_SCALE_LABELS,
  type RcmScaleRating,
} from '../../../../domain/corrective/services/RcmRiskService';
import type { IMachine } from '../../../../types/domain';
import type { CorrectiveInterventionItem } from '../../../../types/store';

interface RcmRiskMatrixBarProps {
  interventions: CorrectiveInterventionItem[];
  machines: IMachine[];
  isSortedByRcm: boolean;
  onToggleRcmSort: () => void;
  canOverridePriority: boolean;
  actor: { id: string; name: string; role: string };
  onUpdateIntervention?: (id: string, updates: Record<string, unknown>) => void;
  onAppendAuditEvent?: (event: Record<string, unknown>) => void;
  showToast?: ((message: string, type?: 'success' | 'warning' | 'error' | 'info') => void) | null;
}

export const RcmRiskMatrixBar: React.FC<RcmRiskMatrixBarProps> = ({
  interventions = [],
  machines = [],
  isSortedByRcm,
  onToggleRcmSort,
  canOverridePriority,
  actor,
  onUpdateIntervention,
  onAppendAuditEvent,
  showToast = null,
}) => {
  const [editingBtId, setEditingBtId] = useState<string | null>(null);
  const [safetyVal, setSafetyVal] = useState<RcmScaleRating>(3);
  const [prodVal, setProdVal] = useState<RcmScaleRating>(3);
  const [probVal, setProbVal] = useState<RcmScaleRating>(3);
  const [overridePriorite, setOverridePriorite] = useState<string>('HAUTE');
  const [overrideReason, setOverrideReason] = useState<string>('');

  const rankedOpen = useMemo(() => {
    const openOnly = (interventions || []).filter(
      (b) =>
        String(b?.statut || '').toUpperCase() !== 'CLOTURE' &&
        String(b?.action_fermee || '').toUpperCase() !== 'OUI'
    );
    return rankCorrectiveQueueByRcmRisk(openOnly, machines);
  }, [interventions, machines]);

  const criticalItems = useMemo(
    () => rankedOpen.filter((r) => r.assessment.isCriticalRpn),
    [rankedOpen]
  );

  const openEditor = (entry: (typeof rankedOpen)[number]) => {
    setEditingBtId(String(entry.item.id || ''));
    setSafetyVal(entry.assessment.safetyImpact);
    setProdVal(entry.assessment.productionImpact);
    setProbVal(entry.assessment.failureProbability);
    setOverridePriorite(String(entry.item.priorite || entry.assessment.recommendedPriorite));
    setOverrideReason('');
  };

  const handleSaveOverride = (entry: (typeof rankedOpen)[number]) => {
    if (!canOverridePriority || !entry.item.id) return;
    const nextAssessment = evaluateCorrectiveRcmRisk({
      ...entry.item,
      safety_impact: safetyVal,
      production_impact: prodVal,
      failure_probability: probVal,
    });
    const cleanReason = overrideReason.trim() || 'Ajustement matrice RCM superviseur';

    onUpdateIntervention?.(String(entry.item.id), {
      safety_impact: safetyVal,
      production_impact: prodVal,
      failure_probability: probVal,
      priorite: overridePriorite,
      rcm_priority_override: true,
      rcm_override_reason: cleanReason,
    });

    onAppendAuditEvent?.(
      buildRcmPriorityOverrideAuditPayload({
        interventionId: String(entry.item.id),
        numBt: entry.item.num_bt,
        machineCode: entry.item.code_machine,
        previousPriorite: entry.item.priorite,
        nextPriorite: overridePriorite,
        previousAssessment: entry.assessment,
        nextAssessment,
        reason: cleanReason,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
      })
    );

    showToast?.(
      `Matrice RCM mise à jour sur ${entry.item.num_bt || entry.item.id} (RPN ${nextAssessment.dynamicPriorityScore}) — journalisé en audit.`,
      'success'
    );
    setEditingBtId(null);
  };

  const editingEntry = editingBtId
    ? rankedOpen.find((r) => String(r.item.id || '') === editingBtId) ?? null
    : null;

  return (
    <div
      data-testid="rcm-risk-matrix-bar"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-xs space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4.5 h-4.5 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-black text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
              <span>Matrice de Criticité Dynamique RCM (RPN = (Sécurité×2 + Production) × Probabilité)</span>
              {criticalItems.length > 0 ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-black bg-rose-100 text-rose-800 border border-rose-300">
                  {criticalItems.length} CRITICAL RPN
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  0 CRITICAL RPN
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Priorisation automatique pondérant ×2 la sécurité énergétique &amp; mécanique ({rankedOpen.length} BT ouverts évalués)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleRcmSort}
          className={`h-8 px-3 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 cursor-pointer transition ${
            isSortedByRcm
              ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
          }`}
        >
          <ArrowDownWideNarrow className="w-3.5 h-3.5" />
          <span>{isSortedByRcm ? 'Tri RPN RCM Actif ↓' : 'Trier par RPN RCM ↓'}</span>
        </button>
      </div>

      {rankedOpen.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {rankedOpen.slice(0, 5).map((entry) => (
            <div
              key={String(entry.item.id || entry.item.num_bt)}
              className={`px-2.5 py-1.5 rounded-xl border text-[11px] flex items-center gap-2 shrink-0 ${
                entry.assessment.isCriticalRpn
                  ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <span className="font-mono font-black">
                {entry.item.num_bt || entry.item.code_machine}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-md font-mono font-black text-[10px] ${
                  entry.assessment.isCriticalRpn
                    ? 'bg-rose-600 text-white'
                    : entry.assessment.band === 'HIGH_RPN'
                    ? 'bg-amber-500 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100'
                }`}
                title={entry.assessment.formulaSummary}
              >
                {entry.assessment.isCriticalRpn ? 'CRITICAL RPN' : 'RPN'} {entry.assessment.dynamicPriorityScore}
              </span>
              {canOverridePriority && (
                <button
                  type="button"
                  onClick={() => openEditor(entry)}
                  title="Coter RCM / Surcharger priorité (audité)"
                  className="p-1 rounded-md hover:bg-white/70 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {editingEntry && canOverridePriority && (
        <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold text-slate-900 dark:text-slate-100">
            <span>
              Cotation RCM &amp; Surcharge Priorité — {editingEntry.item.num_bt || editingEntry.item.id} ({editingEntry.item.code_machine})
            </span>
            <button
              type="button"
              onClick={() => setEditingBtId(null)}
              className="p-1 rounded-lg hover:bg-slate-200/70 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-[11px]">
            <label className="space-y-1">
              <span className="font-bold text-slate-600 dark:text-slate-300">Sécurité (×2)</span>
              <select
                value={safetyVal}
                onChange={(e) => setSafetyVal(Number(e.target.value) as RcmScaleRating)}
                className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                {([1, 2, 3, 4, 5] as RcmScaleRating[]).map((n) => (
                  <option key={n} value={n}>{RCM_SCALE_LABELS[n]}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-600 dark:text-slate-300">Production (×1)</span>
              <select
                value={prodVal}
                onChange={(e) => setProdVal(Number(e.target.value) as RcmScaleRating)}
                className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                {([1, 2, 3, 4, 5] as RcmScaleRating[]).map((n) => (
                  <option key={n} value={n}>{RCM_SCALE_LABELS[n]}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-600 dark:text-slate-300">Probabilité</span>
              <select
                value={probVal}
                onChange={(e) => setProbVal(Number(e.target.value) as RcmScaleRating)}
                className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                {([1, 2, 3, 4, 5] as RcmScaleRating[]).map((n) => (
                  <option key={n} value={n}>{RCM_SCALE_LABELS[n]}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-600 dark:text-slate-300">Priorité BT</span>
              <select
                value={overridePriorite}
                onChange={(e) => setOverridePriorite(e.target.value)}
                className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="HAUTE">HAUTE</option>
                <option value="MOYENNE">MOYENNE</option>
                <option value="BASSE">BASSE</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Motif de surcharge / cotation RCM (enregistré dans AUDIT_EVENTS)..."
              className="flex-1 min-w-[200px] h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
            <span className="text-xs font-mono font-black text-rose-700 dark:text-rose-300">
              RPN = {(safetyVal * 2 + prodVal) * probVal}
            </span>
            <button
              type="button"
              onClick={() => handleSaveOverride(editingEntry)}
              className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Valider &amp; Auditer</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default RcmRiskMatrixBar;
