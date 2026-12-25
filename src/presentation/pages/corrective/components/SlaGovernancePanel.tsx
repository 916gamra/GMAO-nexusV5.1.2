import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  PauseCircle,
  Settings2,
  ShieldAlert,
  TrendingDown,
} from 'lucide-react';
import type { IMachine } from '../../../../types/domain';
import type { CorrectiveInterventionItem } from '../../../../types/store';
import {
  DEFAULT_SLA_POLICY_CONFIG,
  evaluateCorrectiveSlaPortfolio,
  formatSlaDurationShort,
  loadSlaPolicyConfig,
  saveSlaPolicyConfig,
  type ISlaPolicyConfig,
  type WorkOrderSlaEvaluation,
} from '../../../../domain/corrective/slaGovernanceService';
import { useCurrency } from '../../../../utils/currencyService';

export interface SlaGovernancePanelProps {
  interventions: CorrectiveInterventionItem[];
  machines: IMachine[];
  canManageSla: boolean;
  onEscalateSla: (woId: string, reason?: string) => void;
  onOpenStream?: (woId: string) => void;
  onPolicySaved?: (policy: ISlaPolicyConfig) => void;
}

export function SlaStatusBadge({ evaluation }: { evaluation?: WorkOrderSlaEvaluation | null }) {
  if (!evaluation) return null;
  if (evaluation.slaStatus === 'BREACHED') {
    return (
      <span
        data-testid={`sla-badge-${evaluation.woId}`}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300 dark:bg-rose-500/20 dark:text-rose-200 dark:border-rose-500/40 tabular-nums"
        title={`SLA dépassé (cible ${evaluation.targetHours}h · écoulé ${evaluation.elapsedHours}h)`}
      >
        <ShieldAlert className="w-3 h-3" />
        SLA -{formatSlaDurationShort(evaluation.remainingMinutes)}
      </span>
    );
  }
  if (evaluation.slaStatus === 'AT_RISK') {
    return (
      <span
        data-testid={`sla-badge-${evaluation.woId}`}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-500/40 tabular-nums"
        title={`Risque SLA (${evaluation.progressPct}% consommé)`}
      >
        <AlertTriangle className="w-3 h-3" />
        SLA {formatSlaDurationShort(evaluation.remainingMinutes)}
      </span>
    );
  }
  if (evaluation.slaStatus === 'PAUSED_PDR') {
    return (
      <span
        data-testid={`sla-badge-${evaluation.woId}`}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-100 text-sky-800 border border-sky-300 dark:bg-sky-500/20 dark:text-sky-200 dark:border-sky-500/40"
        title="Compteur SLA en pause pendant l'attente pièce de rechange (EN_ATTENTE_PDR)"
      >
        <PauseCircle className="w-3 h-3" />
        SLA Pause PDR
      </span>
    );
  }
  if (evaluation.slaStatus === 'ON_TRACK') {
    return (
      <span
        data-testid={`sla-badge-${evaluation.woId}`}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 tabular-nums"
        title={`Dans les délais SLA (reste ${formatSlaDurationShort(evaluation.remainingMinutes)})`}
      >
        <Clock className="w-3 h-3" />
        +{formatSlaDurationShort(evaluation.remainingMinutes)}
      </span>
    );
  }
  return null;
}

export default function SlaGovernancePanel({
  interventions,
  machines,
  canManageSla,
  onEscalateSla,
  onOpenStream,
  onPolicySaved,
}: SlaGovernancePanelProps) {
  const { formatCurrency } = useCurrency();
  const [policy, setPolicy] = useState<ISlaPolicyConfig>(() => loadSlaPolicyConfig());
  const [expanded, setExpanded] = useState<boolean>(false);
  const [editingPolicy, setEditingPolicy] = useState<boolean>(false);
  const [draftPolicy, setDraftPolicy] = useState<ISlaPolicyConfig>(policy);

  const summary = useMemo(
    () =>
      evaluateCorrectiveSlaPortfolio({
        interventions,
        machines,
        policy,
      }),
    [interventions, machines, policy]
  );

  const handleSavePolicy = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveSlaPolicyConfig(draftPolicy);
    setPolicy(saved);
    setDraftPolicy(saved);
    setEditingPolicy(false);
    onPolicySaved?.(saved);
  };

  const handleResetDefaults = () => {
    const saved = saveSlaPolicyConfig(DEFAULT_SLA_POLICY_CONFIG);
    setPolicy(saved);
    setDraftPolicy(saved);
    onPolicySaved?.(saved);
  };

  const hasAlerts = summary.breachedCount > 0 || summary.atRiskCount > 0;

  return (
    <section
      data-testid="sla-governance-panel"
      aria-label="Gouvernance SLA et Escalade Corrective"
      className={`rounded-2xl border transition-colors ${
        summary.breachedCount > 0
          ? 'border-rose-200 bg-rose-50/70 dark:border-rose-500/35 dark:bg-rose-950/25'
          : summary.atRiskCount > 0
            ? 'border-amber-200 bg-amber-50/70 dark:border-amber-500/35 dark:bg-amber-950/20'
            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70'
      }`}
    >
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
            <ShieldAlert
              className={`w-4.5 h-4.5 ${
                summary.breachedCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : summary.atRiskCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
              }`}
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Watchdog SLA & Escalade Corrective
              </h3>
              <span
                data-testid="sla-compliance-rate"
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                  summary.complianceRatePct >= 90
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                    : summary.complianceRatePct >= 75
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                      : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200'
                }`}
              >
                Respect SLA : {summary.complianceRatePct}%
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-300">
                <ShieldAlert className="w-3.5 h-3.5" />
                {summary.breachedCount} dépassé(s)
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5" />
                {summary.atRiskCount} à risque
              </span>
              <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300">
                <PauseCircle className="w-3.5 h-3.5" />
                {summary.pausedPdrCount} pause PDR
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {summary.onTrackCount} conformes
              </span>
              {summary.totalProductionLossExposure > 0 && (
                <span className="inline-flex items-center gap-1 font-bold text-rose-700 dark:text-rose-300">
                  <TrendingDown className="w-3.5 h-3.5" />
                  Exposition perte prod : {formatCurrency(summary.totalProductionLossExposure)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canManageSla && (
            <button
              type="button"
              data-testid="sla-policy-toggle-btn"
              onClick={() => {
                setDraftPolicy(policy);
                setEditingPolicy((prev) => !prev);
                if (!expanded) setExpanded(true);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Seuils SLA
            </button>
          )}
          <button
            type="button"
            data-testid="sla-expand-queue-btn"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              hasAlerts
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {expanded ? 'Masquer file SLA' : `File Escalade (${summary.escalationQueue.length})`}
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-slate-200/80 dark:border-slate-800 px-4 py-3 space-y-3">
          {editingPolicy && canManageSla && (
            <form
              onSubmit={handleSavePolicy}
              data-testid="sla-policy-form"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Politique SLA Corrective (Heures de Résolution)
                </h4>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Réinitialiser défaut
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label
                    htmlFor="sla-haute-res"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Priorité HAUTE (h)
                  </label>
                  <input
                    id="sla-haute-res"
                    type="number"
                    min={0.5}
                    max={720}
                    step={0.5}
                    value={draftPolicy.targets.HAUTE.resolutionHours}
                    onChange={(e) =>
                      setDraftPolicy((p) => ({
                        ...p,
                        targets: {
                          ...p.targets,
                          HAUTE: { ...p.targets.HAUTE, resolutionHours: Number(e.target.value) },
                        },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sla-moyenne-res"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Priorité MOYENNE (h)
                  </label>
                  <input
                    id="sla-moyenne-res"
                    type="number"
                    min={1}
                    max={720}
                    step={1}
                    value={draftPolicy.targets.MOYENNE.resolutionHours}
                    onChange={(e) =>
                      setDraftPolicy((p) => ({
                        ...p,
                        targets: {
                          ...p.targets,
                          MOYENNE: { ...p.targets.MOYENNE, resolutionHours: Number(e.target.value) },
                        },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sla-basse-res"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Priorité BASSE (h)
                  </label>
                  <input
                    id="sla-basse-res"
                    type="number"
                    min={1}
                    max={720}
                    step={1}
                    value={draftPolicy.targets.BASSE.resolutionHours}
                    onChange={(e) =>
                      setDraftPolicy((p) => ({
                        ...p,
                        targets: {
                          ...p.targets,
                          BASSE: { ...p.targets.BASSE, resolutionHours: Number(e.target.value) },
                        },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sla-crit-mult"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Coeff. Machine Critique A
                  </label>
                  <input
                    id="sla-crit-mult"
                    type="number"
                    min={0.4}
                    max={1}
                    step={0.05}
                    value={draftPolicy.criticalAssetMultiplier}
                    onChange={(e) =>
                      setDraftPolicy((p) => ({
                        ...p,
                        criticalAssetMultiplier: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftPolicy.pauseDuringPdrWait}
                    onChange={(e) =>
                      setDraftPolicy((p) => ({ ...p, pauseDuringPdrWait: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-blue-600"
                  />
                  Mettre le SLA en pause lorsque le BT est en attente pièce (EN_ATTENTE_PDR)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingPolicy(false)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    data-testid="sla-policy-save-btn"
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-600 text-white hover:bg-blue-700"
                  >
                    Enregistrer politique SLA
                  </button>
                </div>
              </div>
            </form>
          )}

          {summary.escalationQueue.length === 0 ? (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-950/20 px-3 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Aucun bon de travail ouvert en dépassement ou risque SLA.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3">BT / Machine</th>
                    <th className="py-2 pr-3">Anomalie</th>
                    <th className="py-2 pr-3">Statut SLA</th>
                    <th className="py-2 pr-3">Cible / Écoulé</th>
                    <th className="py-2 pr-3">Perte Prod Est.</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {summary.escalationQueue.slice(0, 12).map((ev) => (
                    <tr key={ev.woId} className="hover:bg-white/60 dark:hover:bg-slate-800/40">
                      <td className="py-2 pr-3">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {ev.numBt}
                          {ev.isCriticalAsset && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                              CRIT A
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {ev.machineCode} · {ev.intervenant}
                        </div>
                      </td>
                      <td className="py-2 pr-3 max-w-xs truncate text-slate-700 dark:text-slate-300">
                        {ev.anomalie}
                      </td>
                      <td className="py-2 pr-3">
                        <SlaStatusBadge evaluation={ev} />
                        {ev.isEscalated && (
                          <span className="ml-1.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                            Escaladé ×{ev.escalationCount}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 tabular-nums text-slate-700 dark:text-slate-300">
                        {ev.targetHours}h / <span className="font-bold">{ev.elapsedHours}h</span>
                      </td>
                      <td className="py-2 pr-3 tabular-nums font-semibold text-rose-700 dark:text-rose-300">
                        {ev.productionLossExposure > 0
                          ? formatCurrency(ev.productionLossExposure)
                          : '—'}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap space-x-1.5">
                        {onOpenStream && (
                          <button
                            type="button"
                            onClick={() => onOpenStream(ev.woId)}
                            className="px-2 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            Journal
                          </button>
                        )}
                        {canManageSla && (
                          <button
                            type="button"
                            data-testid={`sla-escalate-btn-${ev.woId}`}
                            onClick={() =>
                              onEscalateSla(
                                ev.woId,
                                `Escalade SLA (${ev.slaStatus}, écoulé ${ev.elapsedHours}h / cible ${ev.targetHours}h)`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-600 text-white hover:bg-rose-700 transition-colors"
                          >
                            <ArrowUpCircle className="w-3.5 h-3.5" />
                            Escalader
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
