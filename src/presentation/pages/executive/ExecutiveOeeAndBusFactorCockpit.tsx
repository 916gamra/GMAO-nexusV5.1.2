import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Factory,
  Gauge,
  GraduationCap,
  Layers,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import {
  ExecutiveOeeAndBusFactorAdapter,
  ILUO_LEVEL_META,
  STANDARD_INDUSTRIAL_SKILLS,
  type IluoPolyvalenceMatrixState,
  type IOeeShiftLogRecord,
} from '../../../application/services/executive/ExecutiveOeeAndBusFactorAdapter';
import type { IluoProficiencyLevel } from '../../../domain/hr/PolyvalenceBusFactorEngine';
import type { GmaoStoreState } from '../../../types/store';
import type { ITechnicianHabilitation } from '../../../types/complianceGovernance';
import type { IMachine, ITechnician } from '../../../types/domain';
import type { PreventiveExecutionRecord } from '../../../types/preventive';
import GmaoKpiCard, { GmaoKpiGrid } from '../../components/common/GmaoKpiCard';

export interface ExecutiveOeeAndBusFactorCockpitProps {
  readonly selectedMonth: string;
  readonly machines: readonly IMachine[];
  readonly correctiveInterventions: readonly Record<string, unknown>[];
  readonly preventiveExecutions: readonly PreventiveExecutionRecord[];
  readonly technicians: readonly ITechnician[];
  readonly technicianHabilitations: readonly ITechnicianHabilitation[];
  readonly canEdit: boolean;
  readonly showFinance: boolean;
  readonly showTeamUi: boolean;
  readonly currencySymbol: string;
  readonly formatCurrency: (val: number, opts?: { decimals?: number }) => string;
  readonly onAppendAuditEvent?: (
    event: Parameters<GmaoStoreState['appendAuditEvent']>[0]
  ) => unknown;
  readonly showToast?: (msg: string, type?: string) => void;
}

const ILUO_BADGE_CLASSES: Readonly<Record<IluoProficiencyLevel, string>> = {
  0: 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700',
  1: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  2: 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  3: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700',
  4: 'bg-indigo-600 dark:bg-indigo-500 text-white border-indigo-700 dark:border-indigo-400',
};

const CRITICALITY_BADGE_CLASSES: Readonly<Record<'A' | 'B' | 'C', string>> = {
  A: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  B: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  C: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
};

function nextIluoLevel(current: IluoProficiencyLevel): IluoProficiencyLevel {
  if (current >= 4) return 0;
  return (current + 1) as IluoProficiencyLevel;
}

function nextCriticality(current: 'A' | 'B' | 'C'): 'A' | 'B' | 'C' {
  if (current === 'A') return 'B';
  if (current === 'B') return 'C';
  return 'A';
}

function formatRatioPct(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

function renderOeeMetricBar(
  label: string,
  ratio: number,
  barColorClass: string,
  subtitle: string
) {
  const pct = Math.max(0, Math.min(100, ratio * 100));
  return (
    <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </span>
        <span className="text-base font-black font-mono tabular-nums text-slate-900 dark:text-white">
          {pct.toFixed(1)}%
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">{subtitle}</div>
    </div>
  );
}

export function ExecutiveOeeAndBusFactorCockpit({
  selectedMonth,
  machines,
  correctiveInterventions,
  preventiveExecutions,
  technicians,
  technicianHabilitations,
  canEdit,
  showFinance,
  showTeamUi,
  currencySymbol,
  formatCurrency,
  onAppendAuditEvent,
  showToast,
}: Readonly<ExecutiveOeeAndBusFactorCockpitProps>) {
  const [machineScope, setMachineScope] = useState<string>('ALL');
  const [shiftLogs, setShiftLogs] = useState<IOeeShiftLogRecord[]>(() =>
    ExecutiveOeeAndBusFactorAdapter.loadOeeShiftLogs()
  );
  const [selectedLogId, setSelectedLogId] = useState<string>('');
  const [iluoMatrix, setIluoMatrix] = useState<IluoPolyvalenceMatrixState>(() =>
    ExecutiveOeeAndBusFactorAdapter.loadIluoMatrixState()
  );
  const [riskOnlyMachines, setRiskOnlyMachines] = useState<boolean>(false);
  const [showAllMachines, setShowAllMachines] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const reloadFromStorage = () => {
      setShiftLogs(ExecutiveOeeAndBusFactorAdapter.loadOeeShiftLogs());
      setIluoMatrix(ExecutiveOeeAndBusFactorAdapter.loadIluoMatrixState());
    };
    window.addEventListener('gmao:oee-iluo-updated', reloadFromStorage);
    return () => window.removeEventListener('gmao:oee-iluo-updated', reloadFromStorage);
  }, []);

  const availabilityTelemetry = useMemo(
    () =>
      ExecutiveOeeAndBusFactorAdapter.extractMonthlyAvailabilityTelemetry({
        selectedMonth,
        machineScope,
        machines,
        correctiveInterventions,
        preventiveExecutions,
      }),
    [selectedMonth, machineScope, machines, correctiveInterventions, preventiveExecutions]
  );

  const [formState, setFormState] = useState({
    shiftLabel: `Synthèse ${selectedMonth}`,
    plannedProductionMinutes: 480,
    unplannedBreakdownMinutes: 0,
    setupAndChangeoverMinutes: 0,
    minorStopsMinutes: 0,
    idealCycleTimeMinutesPerUnit: 0.5,
    totalProducedUnits: 800,
    startupRejectUnits: 0,
    inProcessDefectUnits: 0,
    grossMarginPerGoodUnitMad: 15,
  });

  useEffect(() => {
    setFormState((prev) => ({
      ...prev,
      shiftLabel:
        machineScope === 'ALL'
          ? `Synthèse Usine ${selectedMonth}`
          : `Poste ${machineScope} (${selectedMonth})`,
      plannedProductionMinutes:
        availabilityTelemetry.defaultPlannedMinutes > 0
          ? availabilityTelemetry.defaultPlannedMinutes
          : 480,
      unplannedBreakdownMinutes: availabilityTelemetry.breakdownMinutesFromBt,
      setupAndChangeoverMinutes: availabilityTelemetry.preventiveStopMinutesFromPm,
    }));
  }, [
    selectedMonth,
    machineScope,
    availabilityTelemetry.defaultPlannedMinutes,
    availabilityTelemetry.breakdownMinutesFromBt,
    availabilityTelemetry.preventiveStopMinutesFromPm,
  ]);

  const scopedShiftLogs = useMemo(
    () =>
      shiftLogs.filter(
        (log) =>
          log.month === selectedMonth &&
          (machineScope === 'ALL' || log.machineScope === machineScope || log.machineScope === 'ALL')
      ),
    [shiftLogs, selectedMonth, machineScope]
  );

  const activeShiftLog = useMemo(() => {
    if (scopedShiftLogs.length === 0) return null;
    return scopedShiftLogs.find((l) => l.id === selectedLogId) ?? scopedShiftLogs[0];
  }, [scopedShiftLogs, selectedLogId]);

  const polyvalenceSummary = useMemo(
    () =>
      ExecutiveOeeAndBusFactorAdapter.buildPlantPolyvalenceAnalysis({
        technicians,
        machines,
        habilitations: technicianHabilitations,
        matrixState: iluoMatrix,
      }),
    [technicians, machines, technicianHabilitations, iluoMatrix]
  );

  const visibleMachineCards = useMemo(() => {
    if (!riskOnlyMachines) return polyvalenceSummary.machineCards;
    return polyvalenceSummary.machineCards.filter((card) => card.report.isAtHumanRisk);
  }, [polyvalenceSummary.machineCards, riskOnlyMachines]);

  const techNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const tech of polyvalenceSummary.technicians) {
      map.set(tech.technicianId, tech.technicianName);
    }
    return map;
  }, [polyvalenceSummary.technicians]);

  const handleSaveOeeLog = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!canEdit) return;
      if (formState.plannedProductionMinutes <= 0 || formState.idealCycleTimeMinutesPerUnit <= 0) {
        showToast?.('Le temps planifié et le temps de cycle idéal doivent être positifs.', 'warning');
        return;
      }
      const { record, logs } = ExecutiveOeeAndBusFactorAdapter.saveOeeShiftLog({
        month: selectedMonth,
        machineScope,
        ...formState,
      });
      setShiftLogs(logs);
      setSelectedLogId(record.id);
      onAppendAuditEvent?.({
        actionType: 'EXECUTIVE_OEE_RECORDED',
        entityType: 'OEE_SHIFT_LOG',
        entityId: record.id,
        before: null,
        after: {
          month: selectedMonth,
          machineScope,
          oeeRatio: record.report.oeeRatio,
          totalFinancialLossMad: record.report.financialWaterfallMad.totalFinancialLossMad,
        },
        meta: {
          summary: `Relevé OEE enregistré (${record.shiftLabel}) : TRS ${(record.report.oeeRatio * 100).toFixed(1)}%`,
        },
      });
      showToast?.(
        `Relevé OEE enregistré (${(record.report.oeeRatio * 100).toFixed(1)}% TRS).`,
        'success'
      );
    },
    [canEdit, formState, selectedMonth, machineScope, onAppendAuditEvent, showToast]
  );

  const handleDeleteOeeLog = useCallback(
    (id: string) => {
      if (!canEdit) return;
      const next = ExecutiveOeeAndBusFactorAdapter.deleteOeeShiftLog(id);
      setShiftLogs(next);
      showToast?.('Relevé OEE supprimé.', 'info');
    },
    [canEdit, showToast]
  );

  const handleCycleTechSkill = useCallback(
    (technicianId: string, skillCode: string, currentLevel: IluoProficiencyLevel) => {
      if (!canEdit) return;
      const nextLevel = nextIluoLevel(currentLevel);
      setIluoMatrix((prev) => {
        const nextState: IluoPolyvalenceMatrixState = {
          ...prev,
          levelsByTech: {
            ...prev.levelsByTech,
            [technicianId]: {
              ...(prev.levelsByTech[technicianId] || {}),
              [skillCode]: nextLevel,
            },
          },
        };
        ExecutiveOeeAndBusFactorAdapter.saveIluoMatrixState(nextState);
        return nextState;
      });
      onAppendAuditEvent?.({
        actionType: 'ILUO_SKILL_UPDATED',
        entityType: 'TECHNICIAN',
        entityId: technicianId,
        before: { skillCode, level: currentLevel },
        after: { skillCode, level: nextLevel },
      });
    },
    [canEdit, onAppendAuditEvent]
  );

  const handleToggleMachineCriticality = useCallback(
    (machineId: string, current: 'A' | 'B' | 'C') => {
      if (!canEdit) return;
      const nextCrit = nextCriticality(current);
      setIluoMatrix((prev) => {
        const nextState: IluoPolyvalenceMatrixState = {
          ...prev,
          criticalityByMachine: {
            ...prev.criticalityByMachine,
            [machineId]: nextCrit,
          },
        };
        ExecutiveOeeAndBusFactorAdapter.saveIluoMatrixState(nextState);
        return nextState;
      });
    },
    [canEdit]
  );

  const handleToggleMachineSkill = useCallback(
    (machineId: string, skillCode: string, currentSkills: readonly string[]) => {
      if (!canEdit) return;
      const exists = currentSkills.includes(skillCode);
      if (exists && currentSkills.length <= 1) {
        showToast?.('Au moins une compétence requise doit rester sélectionnée.', 'warning');
        return;
      }
      const nextSkills = exists
        ? currentSkills.filter((s) => s !== skillCode)
        : [...currentSkills, skillCode];

      setIluoMatrix((prev) => {
        const nextState: IluoPolyvalenceMatrixState = {
          ...prev,
          requiredSkillsByMachine: {
            ...prev.requiredSkillsByMachine,
            [machineId]: nextSkills,
          },
        };
        ExecutiveOeeAndBusFactorAdapter.saveIluoMatrixState(nextState);
        return nextState;
      });
    },
    [canEdit, showToast]
  );

  const waterfallRows = useMemo(() => {
    if (!activeShiftLog) return [];
    const r = activeShiftLog.report;
    const totalMad = Math.max(1, r.financialWaterfallMad.totalFinancialLossMad);
    return [
      {
        code: 'L1',
        label: 'Pannes imprévues (BT)',
        minutes: `${r.timeLossesMinutes.breakdowns} min`,
        mad: r.financialWaterfallMad.loss1BreakdownsMad,
        pct: (r.financialWaterfallMad.loss1BreakdownsMad / totalMad) * 100,
        barColor: 'bg-rose-500',
      },
      {
        code: 'L2',
        label: 'Réglages / SMED & PM',
        minutes: `${r.timeLossesMinutes.setupChangeover} min`,
        mad: r.financialWaterfallMad.loss2SetupChangeoverMad,
        pct: (r.financialWaterfallMad.loss2SetupChangeoverMad / totalMad) * 100,
        barColor: 'bg-amber-500',
      },
      {
        code: 'L3',
        label: 'Micro-arrêts (< 5 min)',
        minutes: `${r.timeLossesMinutes.minorStops} min`,
        mad: r.financialWaterfallMad.loss3MinorStopsMad,
        pct: (r.financialWaterfallMad.loss3MinorStopsMad / totalMad) * 100,
        barColor: 'bg-orange-400',
      },
      {
        code: 'L4',
        label: 'Ralentissements cadence',
        minutes: `${r.timeLossesMinutes.reducedSpeed} min`,
        mad: r.financialWaterfallMad.loss4ReducedSpeedMad,
        pct: (r.financialWaterfallMad.loss4ReducedSpeedMad / totalMad) * 100,
        barColor: 'bg-sky-500',
      },
      {
        code: 'L5',
        label: 'Rebuts démarrage',
        minutes: `${activeShiftLog.startupRejectUnits} u`,
        mad: r.financialWaterfallMad.loss5StartupRejectsMad,
        pct: (r.financialWaterfallMad.loss5StartupRejectsMad / totalMad) * 100,
        barColor: 'bg-indigo-500',
      },
      {
        code: 'L6',
        label: 'Défauts en cours prod.',
        minutes: `${activeShiftLog.inProcessDefectUnits} u`,
        mad: r.financialWaterfallMad.loss6ProcessDefectsMad,
        pct: (r.financialWaterfallMad.loss6ProcessDefectsMad / totalMad) * 100,
        barColor: 'bg-purple-500',
      },
    ];
  }, [activeShiftLog]);

  return (
    <div className="space-y-5" data-testid="executive-oee-bus-cockpit">
      {/* 1. 4-KPI Strip matching GmaoKpiGrid standard */}
      <GmaoKpiGrid columns={4}>
        <GmaoKpiCard
          id="exec-kpi-availability"
          title="Disponibilité Mesurée (BT/PM)"
          value={
            availabilityTelemetry.activeProductionMachinesCount > 0
              ? formatRatioPct(availabilityTelemetry.measuredAvailabilityRatio)
              : '—'
          }
          unit={availabilityTelemetry.activeProductionMachinesCount > 0 ? 'réel' : ''}
          icon={Gauge}
          color="blue"
          badgeText={`${availabilityTelemetry.breakdownCountFromBt} BT (${availabilityTelemetry.breakdownMinutesFromBt}m) · ${availabilityTelemetry.preventiveCountFromPm} PM`}
          footerLabel="Parc Production actif :"
          footerValue={`${availabilityTelemetry.activeProductionMachinesCount} machine(s)`}
        />

        <GmaoKpiCard
          id="exec-kpi-oee-recorded"
          title="TRS / OEE Enregistré (A×P×Q)"
          value={activeShiftLog ? formatRatioPct(activeShiftLog.report.oeeRatio) : '—'}
          unit={activeShiftLog ? 'TRS' : ''}
          icon={Factory}
          color="cyan"
          progressBarPercent={
            activeShiftLog ? Math.round(activeShiftLog.report.oeeRatio * 100) : undefined
          }
          badgeText={
            activeShiftLog
              ? `A ${Math.round(activeShiftLog.report.availabilityRatio * 100)}% · P ${Math.round(activeShiftLog.report.performanceRatio * 100)}% · Q ${Math.round(activeShiftLog.report.qualityRatio * 100)}%`
              : 'Saisir relevé cadence'
          }
          footerLabel="Relevés mois :"
          footerValue={`${scopedShiftLogs.length} enregistré(s)`}
        />

        <GmaoKpiCard
          id="exec-kpi-six-losses"
          title={showFinance ? 'Cascade 6 Grandes Pertes' : 'Temps Utile vs Pertes'}
          value={
            activeShiftLog
              ? showFinance
                ? formatCurrency(activeShiftLog.report.financialWaterfallMad.totalFinancialLossMad, {
                    decimals: 0,
                  })
                : `${activeShiftLog.report.valuableOperatingMinutes}`
              : `${availabilityTelemetry.breakdownMinutesFromBt + availabilityTelemetry.preventiveStopMinutesFromPm}`
          }
          unit={activeShiftLog && !showFinance ? 'min utiles' : !activeShiftLog ? 'min arrêt' : ''}
          icon={Layers}
          color={
            availabilityTelemetry.breakdownMinutesFromBt > 0 || Boolean(activeShiftLog)
              ? 'amber'
              : 'emerald'
          }
          badgeText={
            activeShiftLog
              ? `Utile : ${activeShiftLog.report.valuableOperatingMinutes} min`
              : 'Basé sur BT & PM validés'
          }
          footerLabel="Moteur :"
          footerValue="OeeSixBigLossesEngine"
        />

        <GmaoKpiCard
          id="exec-kpi-bus-factor"
          title="Bus Factor Usine (ILUO)"
          value={polyvalenceSummary.plantMinimumBusFactor}
          unit="tech. min"
          icon={Users}
          color={polyvalenceSummary.atRiskMachinesCount > 0 ? 'rose' : 'emerald'}
          isActive={riskOnlyMachines}
          onClick={() => setRiskOnlyMachines((prev) => !prev)}
          badgeText={`${polyvalenceSummary.zeroCoverageAlertsCount} Zéro Couv. · ${polyvalenceSummary.spofAlertsCount} SPOF`}
          footerLabel="Binômes Mentor → Apprenant :"
          footerValue={`${polyvalenceSummary.readyToPairCount} prêts`}
        />
      </GmaoKpiGrid>

      {/* 2. OEE Six Big Losses Section */}
      <section
        data-testid="oee-six-big-losses-panel"
        className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_8px_24px_-6px_rgba(0,0,0,0.06)] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
              <Gauge className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-slate-900 dark:text-white tracking-tight">
                Moteur OEE & Cascade des 6 Grandes Pertes ({selectedMonth})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pertes Dispo (BT + PM) extraites du registre officiel · Conservation exacte A × P × Q = Temps Utile / Temps Planifié
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Périmètre machine OEE"
              value={machineScope}
              onChange={(e) => setMachineScope(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <option value="ALL">
                Toutes Machines Production ({availabilityTelemetry.activeProductionMachinesCount})
              </option>
              {availabilityTelemetry.machineOptions.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.code} — {m.designation}
                </option>
              ))}
            </select>
          </div>
        </div>

        {availabilityTelemetry.activeProductionMachinesCount === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Factory className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Aucune machine de production active enregistrée
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Ajoutez vos équipements de production dans le Parc Machines (ou injectez les données démo) pour mesurer la disponibilité BT/PM et enregistrer vos relevés OEE.
            </p>
          </div>
        ) : (
          <div className="p-5 grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Left 7 cols: Active OEE Breakdown & Waterfall */}
            <div className="xl:col-span-7 space-y-4">
              {activeShiftLog ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-black text-slate-900 dark:text-white">
                        {activeShiftLog.shiftLabel}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                        {activeShiftLog.machineScope}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {activeShiftLog.totalProducedUnits} u produites · {activeShiftLog.report.valuableOperatingMinutes} / {activeShiftLog.plannedProductionMinutes} min utiles
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {renderOeeMetricBar(
                      'Disponibilité (A)',
                      activeShiftLog.report.availabilityRatio,
                      'bg-blue-500',
                      `BT ${activeShiftLog.report.timeLossesMinutes.breakdowns}m · SMED ${activeShiftLog.report.timeLossesMinutes.setupChangeover}m`
                    )}
                    {renderOeeMetricBar(
                      'Performance (P)',
                      activeShiftLog.report.performanceRatio,
                      'bg-cyan-500',
                      `Micro ${activeShiftLog.report.timeLossesMinutes.minorStops}m · Vit. ${activeShiftLog.report.timeLossesMinutes.reducedSpeed}m`
                    )}
                    {renderOeeMetricBar(
                      'Qualité (Q)',
                      activeShiftLog.report.qualityRatio,
                      'bg-emerald-500',
                      `Rebuts : ${activeShiftLog.startupRejectUnits + activeShiftLog.inProcessDefectUnits} u`
                    )}
                    {renderOeeMetricBar(
                      'OEE / TRS Global',
                      activeShiftLog.report.oeeRatio,
                      'bg-indigo-600',
                      'A × P × Q exact'
                    )}
                  </div>

                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <span>Cascade des 6 Grandes Pertes</span>
                      {showFinance && (
                        <span className="font-mono text-rose-600 dark:text-rose-400">
                          Total : {formatCurrency(activeShiftLog.report.financialWaterfallMad.totalFinancialLossMad)}
                        </span>
                      )}
                    </div>

                    <div className="space-y-2">
                      {waterfallRows.map((row) => (
                        <div
                          key={row.code}
                          className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 font-mono text-[10px] font-black text-slate-700 dark:text-slate-200">
                                {row.code}
                              </span>
                              <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                {row.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {row.minutes}
                              </span>
                              {showFinance && (
                                <span className="font-bold text-slate-900 dark:text-white min-w-[76px] text-right">
                                  {formatCurrency(row.mad, { decimals: 0 })}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-700 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${row.barColor}`}
                              style={{ width: `${Math.max(2, Math.min(100, row.pct))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="p-6 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30 space-y-3">
                  <div className="flex items-center gap-2.5">
                    <Gauge className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div>
                      <h3 className="text-xs font-black text-slate-900 dark:text-white">
                        Disponibilité terrain prête · Cadences & Qualité à saisir
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Les arrêts BT ({availabilityTelemetry.breakdownMinutesFromBt} min) et PM ({availabilityTelemetry.preventiveStopMinutesFromPm} min) de {selectedMonth} sont pré-chargés. Saisissez les cadences et rebuts du poste à droite pour générer la cascade OEE complète.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {scopedShiftLogs.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Historique des relevés OEE ({scopedShiftLogs.length})
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {scopedShiftLogs.map((log) => {
                      const isSelected = activeShiftLog?.id === log.id;
                      return (
                        <div
                          key={log.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs transition ${
                            isSelected
                              ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-800 dark:text-blue-200 font-bold'
                              : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedLogId(log.id)}
                            className="font-mono tabular-nums cursor-pointer"
                          >
                            {log.shiftLabel} ({formatRatioPct(log.report.oeeRatio)})
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleDeleteOeeLog(log.id)}
                              aria-label={`Supprimer le relevé ${log.shiftLabel}`}
                              className="p-0.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Right 5 cols: Real Shift Telemetry Entry Form */}
            <form
              onSubmit={handleSaveOeeLog}
              className="xl:col-span-5 p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/80 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  Saisie Relevé OEE & Pertes
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setFormState((prev) => ({
                      ...prev,
                      unplannedBreakdownMinutes: availabilityTelemetry.breakdownMinutesFromBt,
                      setupAndChangeoverMinutes: availabilityTelemetry.preventiveStopMinutesFromPm,
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 cursor-pointer"
                  title="Ré-injecter les arrêts BT et PM approuvés du mois"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Sync BT/PM</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className="sm:col-span-2 space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                    Libellé du poste / période
                  </span>
                  <input
                    type="text"
                    value={formState.shiftLabel}
                    onChange={(e) => setFormState((p) => ({ ...p, shiftLabel: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                    Temps planifié (min)
                  </span>
                  <input
                    type="number"
                    min="1"
                    value={formState.plannedProductionMinutes}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        plannedProductionMinutes: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono tabular-nums text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                    L1 · Pannes BT (min)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={formState.unplannedBreakdownMinutes}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        unplannedBreakdownMinutes: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono tabular-nums text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                    L2 · SMED / PM (min)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={formState.setupAndChangeoverMinutes}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        setupAndChangeoverMinutes: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono tabular-nums text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                    L3 · Micro-arrêts (min)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={formState.minorStopsMinutes}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        minorStopsMinutes: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono tabular-nums text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                    Cycle idéal (min / pièce)
                  </span>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={formState.idealCycleTimeMinutesPerUnit}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        idealCycleTimeMinutesPerUnit: Math.max(0.01, Number(e.target.value) || 0.01),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono tabular-nums text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                    Total unités produites
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={formState.totalProducedUnits}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        totalProducedUnits: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono tabular-nums text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                    L5 · Rebuts démarrage
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={formState.startupRejectUnits}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        startupRejectUnits: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono tabular-nums text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                    L6 · Défauts en prod.
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={formState.inProcessDefectUnits}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        inProcessDefectUnits: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono tabular-nums text-xs"
                  />
                </label>

                {showFinance && (
                  <label className="sm:col-span-2 space-y-1">
                    <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                      Marge unitaire ({currencySymbol} / pièce bonne)
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={formState.grossMarginPerGoodUnitMad}
                      onChange={(e) =>
                        setFormState((p) => ({
                          ...p,
                          grossMarginPerGoodUnitMad: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono tabular-nums text-xs"
                    />
                  </label>
                )}
              </div>

              {canEdit && (
                <button
                  type="submit"
                  data-testid="btn-save-oee-log"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-accent-main hover:bg-accent-hover text-white text-xs font-black transition cursor-pointer shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Calculer & Enregistrer Relevé OEE</span>
                </button>
              )}
            </form>
          </div>
        )}
      </section>

      {/* 3. ILUO Polyvalence Matrix & Bus Factor Risk Engine */}
      <section
        data-testid="polyvalence-bus-factor-panel"
        className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_8px_24px_-6px_rgba(0,0,0,0.06)] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-slate-900 dark:text-white tracking-tight">
                Matrice de Polyvalence ILUO & Analyse Bus Factor
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cliquez sur une cellule ILUO pour ajuster le niveau · Autonome U (≥ 3) · Criticité A/B exige Bus Factor ≥ 2
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono font-bold">
            {([1, 2, 3, 4] as const).map((lvl) => (
              <span
                key={lvl}
                className={`px-2 py-0.5 rounded-md border ${ILUO_BADGE_CLASSES[lvl]}`}
                title={ILUO_LEVEL_META[lvl].label}
              >
                {ILUO_LEVEL_META[lvl].letter} = {lvl}
              </span>
            ))}
          </div>
        </div>

        {!showTeamUi ? (
          <div className="p-6 text-center space-y-1.5">
            <ShieldCheck className="w-7 h-7 text-indigo-500 mx-auto" />
            <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Mode Solo Expert actif
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
              La matrice multi-équipes Bus Factor & parrainage croisé est réservée au mode Équipe Complète (`TEAM_FULL`).
            </p>
          </div>
        ) : polyvalenceSummary.technicians.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Aucun technicien actif enregistré
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Ajoutez vos techniciens dans Utilisateurs & Équipes pour évaluer la matrice de compétences ILUO et calculer le Bus Factor machine.
            </p>
          </div>
        ) : (
          <div className="p-5 space-y-5">
            {/* 3A. Interactive ILUO Grid */}
            <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10.5px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-3">Technicien & Zone</th>
                    <th className="py-2.5 px-3 text-center">HSE Valides</th>
                    {polyvalenceSummary.skillCatalog.map((skill) => (
                      <th
                        key={skill.code}
                        className="py-2.5 px-2 text-center"
                        title={skill.label}
                      >
                        <div>{skill.code}</div>
                        <div className="text-[9px] font-normal text-slate-400 normal-case">
                          {skill.shortLabel}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {polyvalenceSummary.technicians.map((tech) => (
                    <tr
                      key={tech.technicianId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {tech.technicianName}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono">{tech.technicianId}</span> · {tech.zone}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200">
                          <Award className="w-3 h-3 text-indigo-500" />
                          {tech.validHabilitationsCount}
                        </span>
                      </td>
                      {polyvalenceSummary.skillCatalog.map((skill) => {
                        const lvl = (tech.levelsBySkillCode[skill.code] ?? 0) as IluoProficiencyLevel;
                        const meta = ILUO_LEVEL_META[lvl];
                        return (
                          <td key={skill.code} className="py-2 px-2 text-center">
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() =>
                                handleCycleTechSkill(tech.technicianId, skill.code, lvl)
                              }
                              aria-label={`${tech.technicianName} ${skill.code} niveau ${meta.label}`}
                              title={`${meta.label} — cliquez pour passer au niveau suivant`}
                              className={`w-10 h-8 rounded-lg border font-mono text-xs font-black transition inline-flex items-center justify-center ${ILUO_BADGE_CLASSES[lvl]} ${
                                canEdit ? 'cursor-pointer hover:scale-105' : 'cursor-default'
                              }`}
                            >
                              {meta.letter}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 3B. Machine Bus Factor & Mentor-Trainee Pairings */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Risques Bus Factor par Équipement & Binômes de Tutorat ({visibleMachineCards.length})
                </span>
                <button
                  type="button"
                  onClick={() => setRiskOnlyMachines((prev) => !prev)}
                  className={`px-3 py-1 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                    riskOnlyMachines
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {riskOnlyMachines ? 'À risque uniquement (actif)' : 'Filtrer machines à risque'}
                </button>
              </div>

              {visibleMachineCards.length === 0 ? (
                <div className="p-6 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 text-center text-xs text-emerald-800 dark:text-emerald-300 font-semibold">
                  {polyvalenceSummary.machineCards.length === 0
                    ? 'Aucune machine active enregistrée pour analyser le Bus Factor.'
                    : 'Toutes les machines actives atteignent le Bus Factor requis.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                  {(showAllMachines ? visibleMachineCards : visibleMachineCards.slice(0, 12)).map((card) => {
                    const bf = card.report.minimumBusFactor;
                    const bfBadgeClass =
                      bf === 0
                        ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                        : card.report.isAtHumanRisk
                          ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                          : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';

                    return (
                      <div
                        key={card.machineId}
                        className="p-3.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-black text-xs text-slate-900 dark:text-white">
                                {card.machineId}
                              </span>
                              <button
                                type="button"
                                disabled={!canEdit}
                                onClick={() =>
                                  handleToggleMachineCriticality(card.machineId, card.criticality)
                                }
                                title="Criticité machine (cliquez pour basculer A / B / C)"
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${CRITICALITY_BADGE_CLASSES[card.criticality]} ${
                                  canEdit ? 'cursor-pointer' : 'cursor-default'
                                }`}
                              >
                                Crit. {card.criticality}
                              </button>
                              <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                {card.zone}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                              {card.machineName}
                            </p>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-mono font-bold shrink-0 ${bfBadgeClass}`}
                          >
                            {card.report.isAtHumanRisk ? (
                              <ShieldAlert className="w-3 h-3" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            <span>BF = {bf}</span>
                          </span>
                        </div>

                        {/* Required skill chips */}
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 mr-1">
                            Requis :
                          </span>
                          {STANDARD_INDUSTRIAL_SKILLS.map((sk) => {
                            const active = card.requiredSkillCodes.includes(sk.code);
                            return (
                              <button
                                key={sk.code}
                                type="button"
                                disabled={!canEdit}
                                onClick={() =>
                                  handleToggleMachineSkill(
                                    card.machineId,
                                    sk.code,
                                    card.requiredSkillCodes
                                  )
                                }
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border transition ${
                                  active
                                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-700'
                                    : 'bg-transparent text-slate-400 dark:text-slate-500 border-slate-200/70 dark:border-slate-700/70 opacity-60 hover:opacity-100'
                                } ${canEdit ? 'cursor-pointer' : 'cursor-default'}`}
                              >
                                {sk.code}
                              </button>
                            );
                          })}
                        </div>

                        {/* Cross-training recommendations */}
                        {card.report.trainingRecommendations.length > 0 && (
                          <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                            {card.report.trainingRecommendations.map((rec) => {
                              const mentorName = rec.mentorTechnicianId
                                ? techNameMap.get(rec.mentorTechnicianId) ?? rec.mentorTechnicianId
                                : null;
                              const traineeName = rec.traineeTechnicianId
                                ? techNameMap.get(rec.traineeTechnicianId) ?? rec.traineeTechnicianId
                                : null;

                              return (
                                <div
                                  key={rec.skillCode}
                                  className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <AlertTriangle
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        rec.severity === 'ZERO_COVERAGE_EMERGENCY'
                                          ? 'text-rose-600 dark:text-rose-400'
                                          : 'text-amber-600 dark:text-amber-400'
                                      }`}
                                    />
                                    <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                                      {rec.skillCode}
                                    </span>
                                    <span className="text-slate-500 dark:text-slate-400">
                                      ({rec.severity === 'ZERO_COVERAGE_EMERGENCY' ? '0 autonome' : 'SPOF 1 tech.'})
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1 text-[10.5px] font-semibold">
                                    {mentorName && traineeName ? (
                                      <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300">
                                        <span>Mentor : {mentorName}</span>
                                        <ArrowRight className="w-3 h-3" />
                                        <span>{traineeName}</span>
                                      </span>
                                    ) : traineeName ? (
                                      <span className="text-rose-600 dark:text-rose-400">
                                        Formation externe requise ({traineeName})
                                      </span>
                                    ) : (
                                      <span className="text-rose-600 dark:text-rose-400">
                                        Aucun candidat disponible
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {visibleMachineCards.length > 12 && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAllMachines((prev) => !prev)}
                    className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition"
                  >
                    {showAllMachines
                      ? 'Réduire à 12 équipements'
                      : `Afficher tous les équipements (${visibleMachineCards.length})`}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
