/**
 * @file PreventiveAutoSchedulerPanel.tsx
 * @module presentation/pages/preventive/components/PreventiveAutoSchedulerPanel
 * @description
 * Interactive Constraint-Based Maintenance Auto-Scheduler panel inside PreventiveView.
 * Runs deterministic Mulberry32 Simulated Annealing enforcing technician skill codes,
 * shift capacity, PDR kit readiness, and shutdown windows.
 */

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Play,
  Users,
} from 'lucide-react';
import {
  optimizeMaintenanceScheduleFromStore,
  type GmaoRawRecord,
} from '../../../../application/services/apm/ApmIntelligenceAdapter';

export interface PreventiveAutoSchedulerPanelProps {
  tasks: readonly GmaoRawRecord[];
  correctiveInterventions: readonly GmaoRawRecord[];
  technicians: readonly GmaoRawRecord[];
  stockItems: readonly GmaoRawRecord[];
  onApplyAssignment?: ((workOrderId: string, technicianName: string) => void) | null;
}

const DEFER_REASON_LABELS: Record<
  'KIT_NOT_READY' | 'NO_SHUTDOWN_WINDOW' | 'CAPACITY_OR_SKILL_LIMIT',
  string
> = {
  KIT_NOT_READY: 'Kit PDR indisponible',
  NO_SHUTDOWN_WINDOW: 'Fenêtre d’arrêt insuffisante',
  CAPACITY_OR_SKILL_LIMIT: 'Capacité / Compétence saturée',
};

export default function PreventiveAutoSchedulerPanel({
  tasks,
  correctiveInterventions,
  technicians,
  stockItems,
}: PreventiveAutoSchedulerPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [shiftMinutes, setShiftMinutes] = useState(420);
  const [shutdownMinutes, setShutdownMinutes] = useState(240);
  const [seedNonce, setSeedNonce] = useState(20260513);

  const report = useMemo(
    () =>
      optimizeMaintenanceScheduleFromStore(
        tasks,
        correctiveInterventions,
        technicians,
        stockItems,
        {
          shiftMinutesPerTech: shiftMinutes,
          shutdownWindows: [
            { windowId: 'ARRET-SAM-AM', durationMinutes: shutdownMinutes },
            { windowId: 'ARRET-DIM-AM', durationMinutes: shutdownMinutes },
          ],
          iterations: 320,
          seed: seedNonce,
        }
      ),
    [tasks, correctiveInterventions, technicians, stockItems, shiftMinutes, shutdownMinutes, seedNonce]
  );

  return (
    <section
      data-testid="preventive-auto-scheduler-panel"
      aria-label="Optimiseur Auto-Planning par contraintes"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden"
    >
      <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
            <Cpu className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                Optimiseur Auto-Planning (Compétences, Kits PDR &amp; Arrêts)
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {report.enrichedAssignments.length}/{report.totalCandidateCount} planifiées · {report.riskCoveragePercent}% risque RPN couvert
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Recuit simulé déterministe équilibrant la charge technicien tout en bloquant les OT sans kit PDR ou fenêtre d&apos;arrêt.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="toggle-auto-scheduler-btn"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
          >
            <span>{expanded ? 'Masquer l’optimiseur' : 'Ouvrir l’optimiseur'}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-slate-100 dark:border-slate-800 p-4 md:p-5 space-y-5">
          {/* Controls bar */}
          <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <label
                  htmlFor="sched-shift-mins"
                  className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Capacité / technicien (min)
                </label>
                <input
                  id="sched-shift-mins"
                  type="number"
                  min={60}
                  max={960}
                  step={30}
                  value={shiftMinutes}
                  onChange={(e) => setShiftMinutes(Math.max(60, Number(e.target.value) || 420))}
                  className="w-32 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="sched-shutdown-mins"
                  className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Fenêtre d&apos;arrêt ligne (min × 2)
                </label>
                <input
                  id="sched-shutdown-mins"
                  type="number"
                  min={0}
                  max={720}
                  step={30}
                  value={shutdownMinutes}
                  onChange={(e) => setShutdownMinutes(Math.max(0, Number(e.target.value) || 0))}
                  className="w-32 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <button
              type="button"
              data-testid="run-auto-scheduler-btn"
              onClick={() => setSeedNonce((s) => s + 17)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-700 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Recalculer l&apos;ordonnancement</span>
            </button>
          </div>

          {report.totalCandidateCount === 0 ? (
            <div className="p-6 text-center rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-xs text-slate-600 dark:text-slate-400">
              Aucune tâche préventive ou BT ouvert à ordonnancer pour le moment. Créez des tâches ou chargez des données pour lancer l&apos;optimisation sous contraintes.
            </div>
          ) : (
            <>
              {/* KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Risque RPN couvert</div>
                  <div className="text-xl font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {report.result.totalRiskMitigated.toLocaleString()} pts ({report.riskCoveragePercent}%)
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Interventions affectées</div>
                  <div className="text-xl font-black font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {report.enrichedAssignments.length} / {report.totalCandidateCount}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Reportées (contraintes)</div>
                  <div className="text-xl font-black font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
                    {report.enrichedDeferred.length}
                  </div>
                </div>
              </div>

              {/* Technician Utilization Bars */}
              {report.technicianShifts.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <Users className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Taux d&apos;occupation par technicien ({report.technicianShifts.length} actif(s))</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {report.technicianShifts.map((tech) => {
                      const pct = report.result.utilizationByTech[tech.technicianId] ?? 0;
                      return (
                        <div
                          key={tech.technicianId}
                          className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                              {tech.name}
                            </span>
                            <span className="font-mono tabular-nums font-bold text-sky-700 dark:text-sky-400">
                              {pct.toFixed(1)}%
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                pct > 90
                                  ? 'bg-rose-500'
                                  : pct > 70
                                    ? 'bg-amber-500'
                                    : 'bg-sky-600'
                              }`}
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            {[...tech.skills].join(' · ')}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Assignments & Deferred Tables */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <div className="xl:col-span-7 overflow-x-auto">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-2">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Affectations optimisées ({report.enrichedAssignments.length})</span>
                  </div>
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th scope="col" className="py-1.5 pr-2 text-left font-bold">OT / Machine</th>
                        <th scope="col" className="py-1.5 px-2 text-left font-bold">Technicien</th>
                        <th scope="col" className="py-1.5 px-2 text-left font-bold">Métier</th>
                        <th scope="col" className="py-1.5 px-2 text-right font-bold">Durée</th>
                        <th scope="col" className="py-1.5 pl-2 text-right font-bold">RPN</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {report.enrichedAssignments.slice(0, 12).map((row) => (
                        <tr key={row.workOrderId}>
                          <td className="py-1.5 pr-2">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[220px]">
                              {row.label}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {row.machineCode} · {row.source}
                              {row.shutdownWindowId ? ` · ${row.shutdownWindowId}` : ''}
                            </div>
                          </td>
                          <td className="py-1.5 px-2 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {row.technicianName}
                          </td>
                          <td className="py-1.5 px-2 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {row.requiredSkill}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {row.durationMinutes} min
                          </td>
                          <td className="py-1.5 pl-2 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                            {row.rpnScore}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="xl:col-span-5 overflow-x-auto">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400 mb-2">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Tâches reportées ({report.enrichedDeferred.length})</span>
                  </div>
                  {report.enrichedDeferred.length === 0 ? (
                    <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
                      Toutes les tâches candidates ont été affectées sans dépassement de capacité.
                    </div>
                  ) : (
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th scope="col" className="py-1.5 pr-2 text-left font-bold">OT / Machine</th>
                          <th scope="col" className="py-1.5 pl-2 text-left font-bold">Motif bloquant</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {report.enrichedDeferred.slice(0, 10).map((row) => (
                          <tr key={row.workOrderId}>
                            <td className="py-1.5 pr-2">
                              <div className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[180px]">
                                {row.label}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                {row.machineCode} · {row.requiredSkill} · {row.durationMinutes} min
                              </div>
                            </td>
                            <td className="py-1.5 pl-2 text-amber-700 dark:text-amber-400 font-semibold">
                              {DEFER_REASON_LABELS[row.reason]}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
