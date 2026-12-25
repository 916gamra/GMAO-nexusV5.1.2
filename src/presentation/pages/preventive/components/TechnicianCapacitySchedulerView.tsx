import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  Users,
  Wrench,
  CalendarCheck2,
} from 'lucide-react';
import type { ITechnician } from '../../../../types/domain';
import type { ITechnicianHabilitation } from '../../../../types/complianceGovernance';
import type { CorrectiveInterventionItem, PreventiveTaskItem } from '../../../../types/store';
import {
  computeWorkforceScheduleMatrix,
  generateRebalanceProposals,
  type ScheduledWorkItem,
  type ScheduleRebalanceProposal,
  type WorkforceScheduleMode,
} from '../../../../domain/workforce/scheduleBalancerService';

export interface TechnicianCapacitySchedulerViewProps {
  technicians: ITechnician[];
  preventiveTasks: PreventiveTaskItem[];
  correctiveInterventions: CorrectiveInterventionItem[];
  registryHabilitations?: ITechnicianHabilitation[];
  defaultWeek?: string;
  canManageSchedule?: boolean;
  onReassignPreventiveTask?: (taskId: string | number, newTechName: string, prevTechName: string) => void;
  onReassignCorrectiveBt?: (btId: string | number, newTechName: string, prevTechName: string) => void;
  showToast?: ((message: string, type?: string) => void) | null;
}

function formatHours(minutes: number): string {
  const hrs = minutes / 60;
  return `${Number.isInteger(hrs) ? hrs : hrs.toFixed(1)}h`;
}

export default function TechnicianCapacitySchedulerView({
  technicians,
  preventiveTasks,
  correctiveInterventions,
  registryHabilitations = [],
  defaultWeek = 'ALL',
  canManageSchedule = false,
  onReassignPreventiveTask,
  onReassignCorrectiveBt,
  showToast,
}: TechnicianCapacitySchedulerViewProps) {
  const [mode, setMode] = useState<WorkforceScheduleMode>('WEEK');
  const [targetWeek, setTargetWeek] = useState<string>(defaultWeek || 'ALL');

  const matrix = useMemo(
    () =>
      computeWorkforceScheduleMatrix({
        technicians,
        correctiveInterventions,
        preventiveTasks,
        registryHabilitations,
        mode,
        targetWeek,
      }),
    [technicians, correctiveInterventions, preventiveTasks, registryHabilitations, mode, targetWeek]
  );

  const proposals = useMemo(
    () => generateRebalanceProposals(matrix, registryHabilitations),
    [matrix, registryHabilitations]
  );

  const handleReassignItem = (item: ScheduledWorkItem, newTechName: string) => {
    if (!canManageSchedule || !newTechName.trim()) return;
    if (item.kind === 'PREVENTIVE') {
      onReassignPreventiveTask?.(item.id, newTechName, item.assignedTechnicianName);
    } else {
      onReassignCorrectiveBt?.(item.id, newTechName, item.assignedTechnicianName);
    }
    showToast?.(
      `${item.code} réaffecté(e) à ${newTechName} (${item.kind === 'PREVENTIVE' ? 'Préventif' : 'Correctif'}).`,
      'success'
    );
  };

  const handleApplyProposal = (proposal: ScheduleRebalanceProposal) => {
    handleReassignItem(proposal.item, proposal.toTechnicianName);
  };

  const weekOptions = useMemo(
    () => ['ALL', ...Array.from({ length: 52 }, (_, i) => `S${i + 1}`)],
    []
  );

  return (
    <div data-testid="technician-capacity-scheduler" className="space-y-4">
      {/* Header & Controls */}
      <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="nexus-icon-box w-10 h-10 rounded-2xl flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
              Charge &amp; Capacité Techniciens (Préventif + Correctif)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Équilibrage de charge par poste (8h) ou semaine (40h) avec garde-fou habilitations HSE.
            </p>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700 text-xs">
            <button
              type="button"
              onClick={() => setMode('SHIFT')}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                mode === 'SHIFT'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Poste (8h)
            </button>
            <button
              type="button"
              onClick={() => setMode('WEEK')}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                mode === 'WEEK'
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              Semaine (40h)
            </button>
          </div>

          <select
            value={targetWeek}
            onChange={(e) => setTargetWeek(e.target.value)}
            aria-label="Semaine ISO cible"
            className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            {weekOptions.map((wk) => (
              <option key={wk} value={wk}>
                {wk === 'ALL' ? 'Toutes semaines actives' : `Semaine ${wk}`}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-bold">
            <span>Équipe Active</span>
            <Users className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-black text-slate-900 dark:text-slate-100 tabular-nums">
              {matrix.summary.activeTechniciansCount}
            </span>
            <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums">
              Moy. {matrix.summary.averageUtilizationPct}%
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-bold">
            <span>Surcharges (&gt;100%)</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`text-xl font-black tabular-nums ${
                matrix.summary.overloadedCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {matrix.summary.overloadedCount}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {matrix.summary.highLoadCount} charge élevée
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-bold">
            <span>Conflits HSE</span>
            <ShieldAlert className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`text-xl font-black tabular-nums ${
                matrix.summary.hseConflictsCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {matrix.summary.hseConflictsCount}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              habilitations / LOTO
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-bold">
            <span>Rééquilibrages Proposés</span>
            <Sparkles className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-black text-sky-700 dark:text-sky-400 tabular-nums">
              {proposals.length}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {matrix.summary.unassignedCount} non affecté(s)
            </span>
          </div>
        </div>
      </div>

      {/* Actionable Rebalance Proposals */}
      {proposals.length > 0 && (
        <div
          data-testid="capacity-rebalance-proposals"
          className="bg-sky-50/70 dark:bg-sky-950/30 rounded-2xl border border-sky-200 dark:border-sky-800/70 p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 text-xs font-black text-sky-950 dark:text-sky-100 uppercase tracking-wide">
              <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Recommandations d&apos;Équilibrage Automatique ({proposals.length})</span>
            </div>
            {!canManageSchedule && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                Lecture seule (droits responsable requis pour réaffecter)
              </span>
            )}
          </div>

          <div className="space-y-2">
            {proposals.slice(0, 8).map((prop) => (
              <div
                key={prop.id}
                data-testid={`rebalance-proposal-${prop.item.id}`}
                className="bg-white dark:bg-slate-900/90 rounded-xl border border-sky-200/80 dark:border-slate-700 p-3 flex items-center justify-between flex-wrap gap-3 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                        prop.reasonType === 'HSE_CONFLICT'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200'
                          : prop.reasonType === 'OVERLOAD'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                          : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200'
                      }`}
                    >
                      {prop.reasonLabelFr}
                    </span>
                    <span className="font-mono font-black text-slate-800 dark:text-slate-100">
                      {prop.item.code}
                    </span>
                    <span className="text-slate-600 dark:text-slate-300 truncate">
                      {prop.item.machineCode} · {prop.item.title} ({prop.item.estimatedMinutes} min)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                    <span>{prop.fromTechnicianName}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-sky-500" />
                    <span className="text-emerald-700 dark:text-emerald-400 font-black">
                      {prop.toTechnicianName}
                    </span>
                    <span className="font-mono tabular-nums">
                      (charge projetée : {prop.toProjectedUtilizationPct}%)
                    </span>
                  </div>
                </div>

                {canManageSchedule && (
                  <button
                    type="button"
                    onClick={() => handleApplyProposal(prop)}
                    className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black text-xs cursor-pointer shrink-0"
                  >
                    Appliquer
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Unassigned Work Items */}
      {matrix.unassignedItems.length > 0 && (
        <div className="bg-amber-50/70 dark:bg-amber-950/20 rounded-2xl border border-amber-200 dark:border-amber-800/60 p-4 space-y-2">
          <div className="text-xs font-black uppercase text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>Interventions &amp; Tâches Non Affectées ({matrix.unassignedItems.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {matrix.unassignedItems.map((item) => (
              <div
                key={`${item.kind}-${item.id}`}
                className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200/80 dark:border-slate-700 p-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                    <span className="font-mono text-amber-700 dark:text-amber-400 mr-1.5">
                      {item.code}
                    </span>
                    {item.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {item.machineCode} · {item.estimatedMinutes} min
                  </div>
                </div>
                {canManageSchedule && matrix.cards.length > 0 && (
                  <select
                    defaultValue=""
                    aria-label={`Affecter ${item.code}`}
                    onChange={(e) => {
                      if (e.target.value) handleReassignItem(item, e.target.value);
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-800 dark:text-slate-100"
                  >
                    <option value="">Affecter à...</option>
                    {matrix.cards.map((c) => (
                      <option key={c.technicianId} value={c.technicianName}>
                        {c.technicianName} ({c.utilizationPct}%)
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Technician Capacity Cards Grid */}
      {matrix.cards.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Aucun technicien actif dans le référentiel Personnel. Ajoutez des techniciens actifs dans Paramètres / Personnel pour piloter la capacité.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {matrix.cards.map((card) => {
            const corrPct = Math.min(100, Math.round((card.correctiveMinutes / card.capacityMinutes) * 100));
            const prevPct = Math.min(
              Math.max(0, 100 - corrPct),
              Math.round((card.preventiveMinutes / card.capacityMinutes) * 100)
            );
            const statusTone =
              card.loadStatus === 'OVERLOADED'
                ? 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800'
                : card.loadStatus === 'HIGH_LOAD'
                ? 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800'
                : 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800';

            return (
              <div
                key={card.technicianId}
                data-testid={`tech-capacity-card-${card.technicianId}`}
                className={`bg-white dark:bg-slate-900/90 rounded-2xl border p-4 space-y-3 shadow-2xs ${
                  card.loadStatus === 'OVERLOADED' || card.hseConflictsCount > 0
                    ? 'border-rose-300 dark:border-rose-800/80'
                    : 'border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-black text-slate-900 dark:text-slate-100">
                        {card.technicianName}
                      </h4>
                      <span className="text-[10.5px] font-mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold">
                        {card.zone} · {card.shift}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {card.specialite}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {card.hseConflictsCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-rose-600 text-white inline-flex items-center gap-1">
                        <ShieldAlert className="w-3 h-3" />
                        {card.hseConflictsCount} HSE
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-black border tabular-nums ${statusTone}`}
                    >
                      {card.utilizationPct}%
                    </span>
                  </div>
                </div>

                {/* Stacked Capacity Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    <span>
                      Charge : <strong>{formatHours(card.totalMinutes)}</strong> /{' '}
                      {formatHours(card.capacityMinutes)}
                    </span>
                    <span>Dispo : {formatHours(card.remainingMinutes)}</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                    {corrPct > 0 && (
                      <div
                        className="h-full bg-amber-500"
                        style={{ width: `${corrPct}%` }}
                        title={`Correctif : ${formatHours(card.correctiveMinutes)}`}
                      />
                    )}
                    {prevPct > 0 && (
                      <div
                        className="h-full bg-indigo-500"
                        style={{ width: `${prevPct}%` }}
                        title={`Préventif : ${formatHours(card.preventiveMinutes)}`}
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-[10.5px] text-slate-500 dark:text-slate-400 font-semibold tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      Correctif : {formatHours(card.correctiveMinutes)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-indigo-500" />
                      Préventif : {formatHours(card.preventiveMinutes)}
                    </span>
                  </div>
                </div>

                {/* Assigned Items List */}
                {card.items.length === 0 ? (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1.5 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-xl px-3 py-2">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Disponible — aucune tâche planifiée sur cette période.</span>
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                    {card.items.map((item) => (
                      <div
                        key={`${item.kind}-${item.id}`}
                        className={`p-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                          !item.hseCompliant
                            ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800'
                            : 'bg-slate-50/80 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700/80'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {item.kind === 'CORRECTIVE' ? (
                              <Wrench className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            ) : (
                              <CalendarCheck2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            )}
                            <span className="font-mono font-black text-[11px] text-slate-800 dark:text-slate-100">
                              {item.code}
                            </span>
                            <span className="text-[11px] text-slate-700 dark:text-slate-300 truncate">
                              {item.machineCode} · {item.title}
                            </span>
                          </div>
                          {!item.hseCompliant && item.hseWarningFr && (
                            <div className="text-[10px] font-bold text-rose-700 dark:text-rose-300 mt-0.5">
                              {item.hseWarningFr}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono text-[10.5px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                            {item.estimatedMinutes}m
                          </span>
                          {canManageSchedule && matrix.cards.length > 1 && (
                            <select
                              value={card.technicianName}
                              aria-label={`Réaffecter ${item.code}`}
                              onChange={(e) => {
                                if (e.target.value && e.target.value !== card.technicianName) {
                                  handleReassignItem(item, e.target.value);
                                }
                              }}
                              className="px-1.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-bold text-slate-700 dark:text-slate-200"
                            >
                              {matrix.cards.map((opt) => (
                                <option key={opt.technicianId} value={opt.technicianName}>
                                  {opt.technicianName} ({opt.utilizationPct}%)
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
