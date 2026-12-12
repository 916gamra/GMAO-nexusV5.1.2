import React, { useState, useMemo } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Info,
  Repeat,
  Ghost,
  ClipboardCheck,
  Layers,
  TrendingUp,
  TrendingDown,
  Minus,
  ChevronDown,
  ChevronUp,
  Activity,
  Clock,
  CheckCircle2,
  Eye,
} from 'lucide-react';
import type {
  AntiGamingKpiReport,
  CrossValidationAlert,
  PmEffectivenessVerdict,
  TrendDirection,
} from '../../../domain/reliability/antiGamingKpiEngine';

export interface AntiGamingKpiCockpitProps {
  report: AntiGamingKpiReport;
  mode: 'FACTORY' | 'MACHINE';
  rollingMonths?: 6 | 12;
  onChangeRollingMonths?: (months: 6 | 12) => void;
  showFinance?: boolean;
  currencySymbol?: string;
  compact?: boolean;
}

function getIntegrityTheme(band: AntiGamingKpiReport['integrityBand']) {
  if (band === 'FIABLE') {
    return {
      label: 'KPI FIABLES',
      ringStroke: '#10b981',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      icon: ShieldCheck,
      accentBar: 'from-emerald-500 via-teal-500 to-sky-500',
    };
  }
  if (band === 'VIGILANCE') {
    return {
      label: 'VIGILANCE',
      ringStroke: '#f59e0b',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      icon: AlertTriangle,
      accentBar: 'from-amber-500 via-orange-500 to-amber-600',
    };
  }
  return {
    label: 'BIAIS DÉTECTÉ',
    ringStroke: '#f43f5e',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    icon: ShieldAlert,
    accentBar: 'from-rose-500 via-red-500 to-amber-500',
  };
}

function getPmVerdictBadge(verdict: PmEffectivenessVerdict) {
  switch (verdict) {
    case 'EFFECTIVE':
      return { label: 'PM Efficace', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
    case 'PAPER_PM_SUSPECTED':
      return { label: 'PM Papier Suspect', cls: 'bg-rose-50 text-rose-800 border-rose-200' };
    case 'UNDER_PLANNED':
      return { label: 'Sous-Planifié', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    default:
      return { label: 'Données Insuff.', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
}

function getBacklogStatusBadge(
  band: AntiGamingKpiReport['backlog']['statusBand'],
  totalBacklogHours: number
) {
  if (totalBacklogHours <= 0) {
    return { label: 'Aucun encours', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
  switch (band) {
    case 'OPTIMAL':
      return { label: 'Optimal (2–4 sem)', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
    case 'LOW_UNDERFLOW':
      return { label: 'Sous-charge (<2 sem)', cls: 'bg-sky-50 text-sky-800 border-sky-200' };
    case 'HIGH_LOAD':
      return { label: 'Tension (4–6 sem)', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'OVERLOADED':
      return { label: 'Surcharge (>6 sem)', cls: 'bg-rose-50 text-rose-800 border-rose-200' };
  }
}

function TrendPill({
  label,
  direction,
}: {
  label: string;
  direction: TrendDirection;
}) {
  if (direction === 'IMPROVING') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
        <TrendingUp className="w-3 h-3 shrink-0" />
        <span>{label}: En progrès</span>
      </span>
    );
  }
  if (direction === 'DEGRADING') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
        <TrendingDown className="w-3 h-3 shrink-0" />
        <span>{label}: En dérive</span>
      </span>
    );
  }
  if (direction === 'STABLE') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
        <Minus className="w-3 h-3 shrink-0" />
        <span>{label}: Stable</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-slate-50 text-slate-500 border border-slate-200">
      <Minus className="w-3 h-3 shrink-0" />
      <span>{label}: —</span>
    </span>
  );
}

function AlertRow({ alert }: { alert: CrossValidationAlert }) {
  const style =
    alert.severity === 'CRITICAL'
      ? {
          wrap: 'bg-rose-50/80 border-rose-200',
          badge: 'bg-rose-100 text-rose-800 border-rose-300',
          icon: ShieldAlert,
          iconColor: 'text-rose-600',
          label: 'CRITIQUE',
        }
      : alert.severity === 'WARNING'
        ? {
            wrap: 'bg-amber-50/80 border-amber-200',
            badge: 'bg-amber-100 text-amber-800 border-amber-300',
            icon: AlertTriangle,
            iconColor: 'text-amber-600',
            label: 'ALERTE',
          }
        : {
            wrap: 'bg-sky-50/70 border-sky-200',
            badge: 'bg-sky-100 text-sky-800 border-sky-300',
            icon: Info,
            iconColor: 'text-sky-600',
            label: 'INFO MÉTHODE',
          };

  const Icon = style.icon;

  return (
    <div className={`rounded-xl border p-3.5 transition-colors ${style.wrap}`}>
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className={`w-4 h-4 shrink-0 ${style.iconColor}`} />
          <span className="text-xs font-black text-slate-900 leading-snug">{alert.titleFr}</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-white/90 text-slate-700 border border-slate-200">
            {alert.primaryKpi} ↔ {alert.counterMetric}
          </span>
          <span className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${style.badge}`}>
            {style.label}
            {alert.penaltyPoints > 0 ? ` (−${alert.penaltyPoints} pts)` : ''}
          </span>
        </div>
      </div>
      <p className="mt-1.5 text-[11.5px] text-slate-700 leading-relaxed font-medium">
        {alert.evidenceFr}
      </p>
      <div className="mt-2 pt-2 border-t border-slate-200/70 flex items-start gap-1.5 text-[11px] text-slate-600">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
        <span>
          <strong className="text-slate-800">Action recommandée :</strong> {alert.recommendationFr}
        </span>
      </div>
    </div>
  );
}

export default function AntiGamingKpiCockpit({
  report,
  mode,
  rollingMonths,
  onChangeRollingMonths,
  showFinance = true,
  currencySymbol = 'DH',
  compact = false,
}: AntiGamingKpiCockpitProps) {
  const points = report.rollingTrend.points;
  const [selectedIdx, setSelectedIdx] = useState<number>(() => Math.max(0, points.length - 1));
  const [showForensics, setShowForensics] = useState<boolean>(false);
  const [forensicTab, setForensicTab] = useState<'REWORK' | 'GHOST'>(() =>
    report.rework.incidents.length > 0 ? 'REWORK' : 'GHOST'
  );

  const safeSelectedIdx = Math.min(Math.max(0, selectedIdx), Math.max(0, points.length - 1));
  const activePoint = points[safeSelectedIdx] ?? null;

  const theme = getIntegrityTheme(report.integrityBand);
  const IntegrityIcon = theme.icon;
  const pmVerdict = getPmVerdictBadge(report.pmIntegrity.verdict);
  const backlogBadge = getBacklogStatusBadge(
    report.backlog.statusBand,
    report.backlog.totalBacklogHours
  );

  const warningAndCriticalAlerts = useMemo(
    () => report.alerts.filter((a) => a.severity === 'CRITICAL' || a.severity === 'WARNING'),
    [report.alerts]
  );
  const infoAlerts = useMemo(
    () => report.alerts.filter((a) => a.severity === 'INFO'),
    [report.alerts]
  );

  // SVG Radial Score Ring Geometry
  const ringRadius = 18;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - Math.max(0, Math.min(100, report.integrityScore)) / 100);

  // SVG Rolling Trend Chart Geometry
  const chartW = 720;
  const chartH = compact ? 168 : 204;
  const padL = 36;
  const padR = 38;
  const padT = 18;
  const padB = 30;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const maxCount = useMemo(() => {
    const m = points.reduce(
      (acc, p) => Math.max(acc, p.correctiveCount, p.preventiveCount),
      0
    );
    return Math.max(4, m);
  }, [points]);

  const minAvail = useMemo(() => {
    if (points.length === 0) return 0;
    const minVal = points.reduce((acc, p) => Math.min(acc, p.availabilityPct), 100);
    return minVal >= 85 ? 80 : minVal >= 60 ? 50 : 0;
  }, [points]);

  const availPolylinePoints = useMemo(() => {
    if (points.length === 0) return '';
    const slotW = innerW / Math.max(1, points.length);
    return points
      .map((p, idx) => {
        const cx = padL + idx * slotW + slotW / 2;
        const clamped = Math.max(minAvail, Math.min(100, p.availabilityPct));
        const norm = (clamped - minAvail) / Math.max(1, 100 - minAvail);
        const cy = padT + innerH - norm * innerH;
        return `${cx.toFixed(1)},${cy.toFixed(1)}`;
      })
      .join(' ');
  }, [points, innerW, innerH, minAvail]);

  const hasForensicData =
    report.rework.incidents.length > 0 || report.ghostFailures.events.length > 0;
  const activeRollingWindow = rollingMonths ?? (report.rollingTrend.windowMonths === 12 ? 12 : 6);
  const hasBacklogLoad = report.backlog.totalBacklogHours > 0;
  const readySharePct = hasBacklogLoad
    ? Math.max(0, Math.min(100, 100 - report.backlog.waitingSharePct))
    : 0;
  const waitingShareBarPct = hasBacklogLoad
    ? Math.max(0, Math.min(100, report.backlog.waitingSharePct))
    : 0;

  return (
    <section
      data-testid={mode === 'MACHINE' ? 'machine-anti-gaming-cockpit' : 'factory-anti-gaming-cockpit'}
      className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_8px_28px_-6px_rgba(0,0,0,0.07)] overflow-hidden"
    >
      {/* Top Integrity Gradient Accent */}
      <div className={`h-1.5 w-full bg-gradient-to-r ${theme.accentBar}`} />

      {/* Header Strip */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          {/* Circular Radial Score Gauge */}
          <div className="relative w-11 h-11 shrink-0 flex items-center justify-center">
            <svg className="w-11 h-11 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
              <circle
                cx="22"
                cy="22"
                r={ringRadius}
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
                className="text-slate-200"
              />
              <circle
                cx="22"
                cy="22"
                r={ringRadius}
                fill="none"
                stroke={theme.ringStroke}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
              />
            </svg>
            <span className="absolute text-[11px] font-black font-mono text-slate-900">
              {report.integrityScore}
            </span>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-900">
                {mode === 'MACHINE'
                  ? `Audit Anti-Gaming & Fiabilité — ${report.machineCode || 'Machine'}`
                  : "Cockpit d'Intégrité KPI & Anti-Gaming (EN 13306 · ISO 14224)"}
              </h3>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black border ${theme.badgeClass}`}
              >
                <IntegrityIcon className="w-3 h-3 shrink-0" />
                <span>{theme.label}</span>
              </span>
              {warningAndCriticalAlerts.length > 0 && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-rose-50 text-rose-700 border border-rose-200">
                  {warningAndCriticalAlerts.length} contradiction(s)
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 font-medium mt-0.5">
              Validation croisée anti-biais : aucun KPI n&apos;est lu isolément (MTTR↔FTFR, MTBF↔PDR Fantômes, Taux PM↔Rendement, Backlog↔Semaines &amp; MLD).
            </p>
          </div>
        </div>

        {/* Rolling Window Switcher (6M / 12M) */}
        <div className="flex items-center gap-2 shrink-0">
          {onChangeRollingMonths && (
            <div className="inline-flex items-center rounded-xl bg-white border border-slate-200 p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => {
                  onChangeRollingMonths(6);
                  setSelectedIdx(5);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  activeRollingWindow === 6
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                6 Mois
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeRollingMonths(12);
                  setSelectedIdx(11);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  activeRollingWindow === 12
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                12 Mois
              </button>
            </div>
          )}
          <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-mono font-bold text-slate-600">
            <Clock className="w-3 h-3 text-slate-400" />
            Réf. {report.referenceDateYmd}
          </span>
        </div>
      </div>

      <div className={compact ? 'p-4 space-y-4' : 'p-4 sm:p-5 space-y-5'}>
        {/* 1. Four Paired Counter-Metric Cards */}
        <div
          className={`grid gap-3.5 ${
            compact
              ? 'grid-cols-1 sm:grid-cols-2'
              : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
          }`}
        >
          {/* Card 1: FTFR & Rework vs MTTR */}
          <div className="rounded-2xl border border-slate-200/90 bg-slate-50/40 p-3.5 flex flex-col justify-between gap-2.5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                  FTFR / Rework ({report.rework.windowDays}j)
                </span>
                <Repeat className="w-4 h-4 text-indigo-600 shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span
                  className={`text-2xl font-black font-mono tracking-tight ${
                    report.rework.firstTimeFixRatePct === null
                      ? 'text-slate-400'
                      : report.rework.firstTimeFixRatePct >= 85
                        ? 'text-emerald-600'
                        : report.rework.firstTimeFixRatePct >= 75
                          ? 'text-amber-600'
                          : 'text-rose-600'
                  }`}
                >
                  {report.rework.firstTimeFixRatePct !== null
                    ? `${report.rework.firstTimeFixRatePct}%`
                    : '—'}
                </span>
                <span className="text-[10.5px] font-bold text-slate-500">1er coup réussi</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-600">
                <strong className="font-mono text-slate-900">{report.rework.reworkCount}</strong>{' '}
                récidive(s) sur{' '}
                <strong className="font-mono text-slate-900">
                  {report.rework.evaluatedClosuresCount}
                </strong>{' '}
                clôtures
                {report.rework.reworkRatePct !== null ? ` (${report.rework.reworkRatePct}%)` : ''}.
              </p>
            </div>
            <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-[10.5px]">
              <span className="text-slate-500 font-medium">Contre-KPI de MTTR :</span>
              <span className="font-mono font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                {report.primarySnapshot.mttrHours.toFixed(1)}h
              </span>
            </div>
          </div>

          {/* Card 2: Ghost Failures vs MTBF */}
          <div className="rounded-2xl border border-slate-200/90 bg-slate-50/40 p-3.5 flex flex-col justify-between gap-2.5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                  Pannes Fantômes (PDR)
                </span>
                <Ghost className="w-4 h-4 text-rose-600 shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span
                  className={`text-2xl font-black font-mono tracking-tight ${
                    report.ghostFailures.ghostFailureCount === 0
                      ? 'text-emerald-600'
                      : (report.ghostFailures.ghostRatePct ?? 0) >= 20
                        ? 'text-rose-600'
                        : 'text-amber-600'
                  }`}
                >
                  {report.ghostFailures.ghostFailureCount}
                </span>
                <span className="text-[10.5px] font-bold text-slate-500">
                  sortie(s) hors BT/PM
                  {report.ghostFailures.ghostRatePct !== null
                    ? ` (${report.ghostFailures.ghostRatePct}%)`
                    : ''}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-600">
                Sur{' '}
                <strong className="font-mono text-slate-900">
                  {report.ghostFailures.evaluatedMachineSortiesCount}
                </strong>{' '}
                sortie(s) machine (±{report.ghostFailures.matchWindowDays}j).
                {showFinance && report.ghostFailures.ghostEstimatedCost > 0 && (
                  <span className="block font-mono font-bold text-rose-700 mt-0.5">
                    Coût non tracé : {report.ghostFailures.ghostEstimatedCost.toLocaleString('fr-FR')}{' '}
                    {currencySymbol}
                  </span>
                )}
              </p>
            </div>
            <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-[10.5px]">
              <span className="text-slate-500 font-medium">Contre-KPI de MTBF :</span>
              <span className="font-mono font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                {report.primarySnapshot.mtbfHours !== null
                  ? `${report.primarySnapshot.mtbfHours}h`
                  : '∞'}
              </span>
            </div>
          </div>

          {/* Card 3: PM Yield vs Preventive Rate */}
          <div className="rounded-2xl border border-slate-200/90 bg-slate-50/40 p-3.5 flex flex-col justify-between gap-2.5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                  Rendement Préventif
                </span>
                <ClipboardCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span
                  className={`text-2xl font-black font-mono tracking-tight ${
                    report.pmIntegrity.pmYieldPct === null
                      ? 'text-slate-400'
                      : report.pmIntegrity.verdict === 'PAPER_PM_SUSPECTED'
                        ? 'text-rose-600'
                        : 'text-emerald-600'
                  }`}
                >
                  {report.pmIntegrity.pmYieldPct !== null
                    ? `${report.pmIntegrity.pmYieldPct}%`
                    : '—'}
                </span>
                <span className="text-[10.5px] font-bold text-slate-500">détection anomalies</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-600">
                <strong className="font-mono text-slate-900">
                  {report.pmIntegrity.pmAnomaliesDetectedCount}
                </strong>{' '}
                anomalie(s) sur{' '}
                <strong className="font-mono text-slate-900">
                  {report.pmIntegrity.pmExecutionsCount}
                </strong>{' '}
                PM · Ratio PM :{' '}
                <strong className="font-mono text-slate-900">
                  {report.pmIntegrity.pmToCmRatioPct !== null
                    ? `${report.pmIntegrity.pmToCmRatioPct}%`
                    : '—'}
                </strong>
              </p>
            </div>
            <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-[10.5px]">
              <span className="text-slate-500 font-medium">Verdict qualité :</span>
              <span className={`px-1.5 py-0.5 rounded font-bold border text-[10px] ${pmVerdict.cls}`}>
                {pmVerdict.label}
              </span>
            </div>
          </div>

          {/* Card 4: True Backlog Weeks + EN 13306 Ready/Waiting + Aging */}
          <div className="rounded-2xl border border-slate-200/90 bg-slate-50/40 p-3.5 flex flex-col justify-between gap-2.5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                  Backlog Réel (EN 13306)
                </span>
                <Layers className="w-4 h-4 text-sky-600 shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span
                  className={`text-2xl font-black font-mono tracking-tight ${
                    report.backlog.statusBand === 'OPTIMAL'
                      ? 'text-emerald-600'
                      : report.backlog.statusBand === 'LOW_UNDERFLOW'
                        ? 'text-sky-600'
                        : report.backlog.statusBand === 'HIGH_LOAD'
                          ? 'text-amber-600'
                          : 'text-rose-600'
                  }`}
                >
                  {report.backlog.totalBacklogWeeks}
                </span>
                <span className="text-[10.5px] font-bold text-slate-500">
                  sem. ({report.backlog.totalBacklogHours}h)
                </span>
              </div>

              {/* Ready vs Waiting (MLD) Split Bar */}
              <div className="mt-2">
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-600 mb-1">
                  <span>
                    Prêt: <strong>{report.backlog.readyBacklogWeeks}s</strong> ({report.backlog.readyCount})
                  </span>
                  <span>
                    MLD Attente: <strong>{report.backlog.waitingSharePct}%</strong> ({report.backlog.waitingCount})
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden flex">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${readySharePct}%` }}
                    title={`Ready Backlog: ${report.backlog.readyBacklogHours}h`}
                  />
                  <div
                    className="h-full bg-amber-500 transition-all"
                    style={{ width: `${waitingShareBarPct}%` }}
                    title={`Waiting MLD Backlog: ${report.backlog.waitingBacklogHours}h`}
                  />
                </div>
              </div>

              {/* Aging Buckets */}
              <div className="mt-2 flex items-center gap-1 flex-wrap text-[9.5px] font-mono">
                <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                  0-14j: <strong>{report.backlog.aging.age0to14d}</strong>
                </span>
                <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                  15-30j: <strong>{report.backlog.aging.age15to30d}</strong>
                </span>
                <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">
                  31-60j: <strong>{report.backlog.aging.age31to60d}</strong>
                </span>
                <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800">
                  &gt;60j: <strong>{report.backlog.aging.ageOver60d}</strong>
                </span>
              </div>
            </div>
            <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-[10.5px]">
              <span className="text-slate-500 font-medium">
                Cap. {report.backlog.weeklyCapacityHours}h/s :
              </span>
              <span className={`px-1.5 py-0.5 rounded font-bold border text-[10px] ${backlogBadge.cls}`}>
                {backlogBadge.label}
              </span>
            </div>
          </div>
        </div>

        {/* 2. Cross-Validation Contradiction Alerts */}
        <div className="space-y-2.5">
          {warningAndCriticalAlerts.length === 0 ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <span className="text-xs font-black text-emerald-950 block">
                    Aucune contradiction anti-gaming critique détectée
                  </span>
                  <span className="text-[11px] text-emerald-800">
                    Les couples MTTR↔FTFR, MTBF↔Sorties PDR, Préventif↔Rendement et Backlog↔MLD sont cohérents sur la période analysée.
                  </span>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] font-mono font-black text-emerald-700">
                Score {report.integrityScore}/100
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              {warningAndCriticalAlerts.map((al) => (
                <AlertRow key={al.code} alert={al} />
              ))}
            </div>
          )}

          {infoAlerts.map((al) => (
            <AlertRow key={al.code} alert={al} />
          ))}
        </div>

        {/* 3. Multi-Month Rolling Reliability Trend Chart */}
        {points.length > 0 && (
          <div className="rounded-2xl border border-slate-200/90 bg-slate-50/40 p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="text-xs font-black uppercase tracking-wider text-slate-900">
                  Trajectoire Glissante ({report.rollingTrend.windowMonths} Mois) — Pannes vs Préventif &amp; Disponibilité
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <TrendPill label="MTBF" direction={report.rollingTrend.mtbfTrend} />
                <TrendPill label="MTTR" direction={report.rollingTrend.mttrTrend} />
                <TrendPill label="Dispo" direction={report.rollingTrend.availabilityTrend} />
                <TrendPill label="Pannes" direction={report.rollingTrend.correctiveTrend} />
              </div>
            </div>

            {/* Chart Legend */}
            <div className="flex items-center gap-4 text-[10.5px] font-semibold text-slate-600 flex-wrap">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" />
                Correctif (BT)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                Préventif (PM)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-blue-600 inline-block" />
                Disponibilité (%)
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-400">
                Cliquez sur un mois pour inspecter son détail exact
              </span>
            </div>

            {/* Responsive Inline SVG Chart */}
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full min-w-[480px] h-auto select-none"
                role="img"
                aria-label="Graphique tendance glissante fiabilité maintenance"
              >
                {/* Horizontal Gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                  const y = padT + innerH * (1 - frac);
                  const countTick = Math.round(maxCount * frac);
                  const availTick = Math.round(minAvail + (100 - minAvail) * frac);
                  return (
                    <g key={frac}>
                      <line
                        x1={padL}
                        x2={chartW - padR}
                        y1={y}
                        y2={y}
                        stroke="currentColor"
                        strokeDasharray={frac === 0 ? undefined : '3 3'}
                        className="text-slate-200"
                        strokeWidth="1"
                      />
                      <text
                        x={padL - 6}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-slate-400 text-[9px] font-mono"
                      >
                        {countTick}
                      </text>
                      <text
                        x={chartW - padR + 6}
                        y={y + 3}
                        textAnchor="start"
                        className="fill-blue-500 text-[9px] font-mono"
                      >
                        {availTick}%
                      </text>
                    </g>
                  );
                })}

                {/* Bars per Month */}
                {points.map((p, idx) => {
                  const slotW = innerW / Math.max(1, points.length);
                  const barW = Math.min(18, Math.max(8, slotW * 0.24));
                  const cx = padL + idx * slotW + slotW / 2;
                  const cmH = (p.correctiveCount / maxCount) * innerH;
                  const pmH = (p.preventiveCount / maxCount) * innerH;
                  const isSelected = idx === safeSelectedIdx;

                  return (
                    <g
                      key={p.month}
                      onClick={() => setSelectedIdx(idx)}
                      onMouseEnter={() => setSelectedIdx(idx)}
                      className="cursor-pointer"
                    >
                      {/* Active Month Highlight Column */}
                      <rect
                        x={padL + idx * slotW + 2}
                        y={padT}
                        width={Math.max(8, slotW - 4)}
                        height={innerH}
                        rx="6"
                        className={isSelected ? 'fill-blue-500/10' : 'fill-transparent hover:fill-slate-200/30'}
                      />
                      {/* CM Bar */}
                      <rect
                        x={cx - barW - 1.5}
                        y={padT + innerH - cmH}
                        width={barW}
                        height={Math.max(cmH, p.correctiveCount > 0 ? 3 : 0)}
                        rx="3"
                        fill="#f43f5e"
                        opacity={isSelected ? 1 : 0.78}
                      />
                      {/* PM Bar */}
                      <rect
                        x={cx + 1.5}
                        y={padT + innerH - pmH}
                        width={barW}
                        height={Math.max(pmH, p.preventiveCount > 0 ? 3 : 0)}
                        rx="3"
                        fill="#10b981"
                        opacity={isSelected ? 1 : 0.78}
                      />
                      {/* Month Label */}
                      <text
                        x={cx}
                        y={chartH - 10}
                        textAnchor="middle"
                        className={`text-[9.5px] font-mono ${
                          isSelected
                            ? 'fill-blue-600 dark:fill-sky-300 font-black'
                            : 'fill-slate-500 dark:fill-slate-400 font-semibold'
                        }`}
                      >
                        {p.label}
                      </text>
                      {/* Small indicator dot if month had rework or ghost failure */}
                      {(p.reworkCount > 0 || p.ghostFailureCount > 0) && (
                        <circle
                          cx={cx}
                          cy={padT + 5}
                          r="3"
                          fill="#f59e0b"
                        >
                          <title>
                            {`Anomalies intégrité: ${p.reworkCount} rework, ${p.ghostFailureCount} sortie(s) fantôme(s)`}
                          </title>
                        </circle>
                      )}
                    </g>
                  );
                })}

                {/* Availability Polyline */}
                {availPolylinePoints && (
                  <polyline
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={availPolylinePoints}
                    className="pointer-events-none"
                  />
                )}

                {/* Availability Data Nodes */}
                {points.map((p, idx) => {
                  const slotW = innerW / Math.max(1, points.length);
                  const cx = padL + idx * slotW + slotW / 2;
                  const clamped = Math.max(minAvail, Math.min(100, p.availabilityPct));
                  const norm = (clamped - minAvail) / Math.max(1, 100 - minAvail);
                  const cy = padT + innerH - norm * innerH;
                  const isSelected = idx === safeSelectedIdx;
                  return (
                    <circle
                      key={`node-${p.month}`}
                      cx={cx}
                      cy={cy}
                      r={isSelected ? 4.5 : 3}
                      fill={isSelected ? '#2563eb' : '#ffffff'}
                      stroke="#2563eb"
                      strokeWidth="2"
                      className="pointer-events-none"
                    />
                  );
                })}
              </svg>
            </div>

            {/* Interactive Selected Month Telemetry Strip */}
            {activePoint && (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-2 border-t border-slate-200/80 text-center">
                <div className="p-2 rounded-xl bg-white border border-slate-200/90">
                  <span className="text-[9.5px] font-bold uppercase text-slate-400 block">Mois</span>
                  <span className="text-xs font-black font-mono text-slate-900">
                    {activePoint.label}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-white border border-slate-200/90">
                  <span className="text-[9.5px] font-bold uppercase text-slate-400 block">Dispo.</span>
                  <span className="text-xs font-black font-mono text-blue-700">
                    {activePoint.availabilityPct}%
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-white border border-slate-200/90">
                  <span className="text-[9.5px] font-bold uppercase text-slate-400 block">MTBF</span>
                  <span className="text-xs font-black font-mono text-slate-900">
                    {activePoint.mtbfHours !== null ? `${activePoint.mtbfHours}h` : '∞'}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-white border border-slate-200/90">
                  <span className="text-[9.5px] font-bold uppercase text-slate-400 block">MTTR</span>
                  <span className="text-xs font-black font-mono text-amber-700">
                    {activePoint.mttrHours !== null ? `${activePoint.mttrHours}h` : '—'}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-white border border-slate-200/90">
                  <span className="text-[9.5px] font-bold uppercase text-slate-400 block">BT / PM</span>
                  <span className="text-xs font-black font-mono text-slate-900">
                    <span className="text-rose-600">{activePoint.correctiveCount}</span>
                    {' / '}
                    <span className="text-emerald-600">{activePoint.preventiveCount}</span>
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-white border border-slate-200/90">
                  <span className="text-[9.5px] font-bold uppercase text-slate-400 block">Arrêt</span>
                  <span className="text-xs font-black font-mono text-rose-700">
                    {activePoint.downtimeHours}h
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-white border border-slate-200/90">
                  <span className="text-[9.5px] font-bold uppercase text-slate-400 block">
                    {showFinance ? 'Coût / Biais' : 'Rework / Ghost'}
                  </span>
                  <span className="text-xs font-black font-mono text-slate-900">
                    {showFinance && activePoint.maintenanceCost > 0
                      ? `${activePoint.maintenanceCost.toLocaleString('fr-FR')} ${currencySymbol}`
                      : `${activePoint.reworkCount}R · ${activePoint.ghostFailureCount}G`}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 4. Expandable Forensic Drill-Down (Rework & Ghost PDR Sorties) */}
        {hasForensicData && (
          <div className="rounded-2xl border border-slate-200/90 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowForensics((prev) => !prev)}
              className="w-full px-4 py-2.5 bg-slate-50/80 hover:bg-slate-100/80 flex items-center justify-between gap-2 text-left transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-slate-600 shrink-0" />
                <span className="text-xs font-black uppercase tracking-wider text-slate-800">
                  Preuves Forensiques Détaillées
                </span>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {report.rework.incidents.length} Rework
                </span>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-rose-50 text-rose-700 border border-rose-200">
                  {report.ghostFailures.events.length} Sortie(s) Fantôme(s)
                </span>
              </div>
              {showForensics ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {showForensics && (
              <div className="p-3.5 bg-white border-t border-slate-200/80 space-y-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setForensicTab('REWORK')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                      forensicTab === 'REWORK'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Récidives / Rework ({report.rework.incidents.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setForensicTab('GHOST')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                      forensicTab === 'GHOST'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Sorties PDR Fantômes ({report.ghostFailures.events.length})
                  </button>
                </div>

                {forensicTab === 'REWORK' ? (
                  report.rework.incidents.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 text-center">
                      Aucune récidive détectée sous {report.rework.windowDays} jours.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase text-slate-500">
                            <th className="py-2 px-2.5">Machine</th>
                            <th className="py-2 px-2.5">Organe / Contexte</th>
                            <th className="py-2 px-2.5">BT Initial</th>
                            <th className="py-2 px-2.5">BT Récidive</th>
                            <th className="py-2 px-2.5 text-right">Écart</th>
                            <th className="py-2 px-2.5">Défaut</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {report.rework.incidents.slice(0, 12).map((inc, i) => (
                            <tr key={`${inc.repeatBtRef}-${i}`} className="hover:bg-slate-50/70">
                              <td className="py-2 px-2.5 font-mono font-bold text-slate-900">
                                {inc.machineCode}
                              </td>
                              <td className="py-2 px-2.5 font-mono text-[11px] text-slate-600">
                                {inc.organKey}
                              </td>
                              <td className="py-2 px-2.5 font-mono text-[11px] text-slate-700">
                                {inc.previousBtRef} ({inc.previousDate})
                              </td>
                              <td className="py-2 px-2.5 font-mono text-[11px] font-bold text-rose-700">
                                {inc.repeatBtRef} ({inc.repeatDate})
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono font-black text-amber-700">
                                {inc.daysBetween}j
                              </td>
                              <td className="py-2 px-2.5 text-slate-600 truncate max-w-[200px]">
                                {inc.failureLabel}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : report.ghostFailures.events.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    Aucune sortie PDR machine orpheline détectée.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase text-slate-500">
                          <th className="py-2 px-2.5">Date</th>
                          <th className="py-2 px-2.5">Code Bon</th>
                          <th className="py-2 px-2.5">Machine</th>
                          <th className="py-2 px-2.5">Article PDR</th>
                          <th className="py-2 px-2.5 text-right">Qté</th>
                          <th className="py-2 px-2.5">Technicien</th>
                          {showFinance && <th className="py-2 px-2.5 text-right">Coût Est.</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.ghostFailures.events.slice(0, 12).map((ev) => (
                          <tr key={ev.movementId} className="hover:bg-slate-50/70">
                            <td className="py-2 px-2.5 font-mono text-[11px] text-slate-600">
                              {ev.date}
                            </td>
                            <td className="py-2 px-2.5 font-mono text-[11px] font-bold text-rose-700">
                              {ev.codeBon}
                            </td>
                            <td className="py-2 px-2.5 font-mono font-bold text-slate-900">
                              {ev.machineCode}
                            </td>
                            <td className="py-2 px-2.5 text-slate-700">
                              <span className="font-mono font-bold">{ev.ref}</span>
                              {ev.designation ? ` — ${ev.designation}` : ''}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono font-bold text-slate-900">
                              {ev.quantite}
                            </td>
                            <td className="py-2 px-2.5 text-slate-600">{ev.technicien}</td>
                            {showFinance && (
                              <td className="py-2 px-2.5 text-right font-mono font-bold text-rose-700">
                                {ev.estimatedCost.toLocaleString('fr-FR')} {currencySymbol}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
