import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FolderOpen,
  Lock,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { EngineeringRecord, Machine } from '../domain/types';
import {
  computeDashboardStats,
  formatDateFR,
  formatMinutesToDuration,
} from '../domain/ledgerLogic';
import {
  computeFleetReliabilityMetrics,
  computeParetoFailureAnalytics,
} from '../domain/isoCatalog';
import {
  computeFleetEn13306Summary,
  EN13306_HOLD_REASONS,
  SUB_ORDER_STATUS_META,
} from '../domain/en13306HoldLogic';
import { RECORD_STATUS_TEXT_CLASSES } from '../domain/recordMeta';
import { TranslationDictionary } from '../i18n/translations';

interface StatsViewProps {
  machines: ReadonlyArray<Machine>;
  records: ReadonlyArray<EngineeringRecord>;
  machineMap: ReadonlyMap<string, Machine>;
  t: (key: keyof TranslationDictionary) => string;
  onOpenArchiveMonth: (monthKey: string) => void;
  onOpenArchiveByType: (type: 'ALL' | 'corrective' | 'preventive' | 'note') => void;
  onOpenMachineDossier: (machineId: string) => void;
  onEditRecord: (record: EngineeringRecord) => void;
}

export const StatsView: React.FC<StatsViewProps> = ({
  machines,
  records,
  machineMap,
  onOpenArchiveMonth,
  onOpenArchiveByType,
  onOpenMachineDossier,
  onEditRecord,
}) => {
  const stats = useMemo(
    () => computeDashboardStats(machines, records),
    [machines, records]
  );

  const reliability = useMemo(
    () => computeFleetReliabilityMetrics(machines, records),
    [machines, records]
  );

  const pareto = useMemo(() => computeParetoFailureAnalytics(records), [records]);

  const en13306Fleet = useMemo(
    () => computeFleetEn13306Summary(records, machineMap),
    [records, machineMap]
  );

  const recordMap = useMemo(() => {
    const map = new Map<string, EngineeringRecord>();
    for (const r of records) {
      map.set(r.id, r);
    }
    return map;
  }, [records]);

  const maxMonthlyTotal = useMemo(
    () => Math.max(1, ...stats.monthlyBreakdown.map((m) => m.total)),
    [stats.monthlyBreakdown]
  );

  return (
    <div className="space-y-3.5">
      {/* Row 1: 2x2 Industrial KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          onClick={() => onOpenArchiveMonth('ALL')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenArchiveMonth('ALL');
            }
          }}
          className="bg-white/95 border border-slate-900/[0.06] rounded-[22px] p-3 shadow-xs flex flex-col justify-between gap-2 cursor-pointer"
        >
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Archives
              </p>
              <div className="flex items-baseline gap-1 mt-0.5">
                <h2 className="text-xl font-extrabold font-mono text-slate-900 tabular-nums">
                  {stats.totalRecords}
                </h2>
                <span className="text-[10.5px] font-semibold text-slate-500">fiches</span>
              </div>
            </div>
            <div className="w-8 h-8 rounded-xl bg-[#E0F2FE] text-[#0369A1] flex items-center justify-center shrink-0">
              <Archive className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-center justify-between pt-1.5 border-t border-slate-900/[0.05] text-[10.5px]">
            <span className="inline-flex items-center gap-1 font-bold text-emerald-700 truncate">
              <Lock className="w-3 h-3 shrink-0" />
              <span>{stats.approvedCount} LOTO</span>
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#0369A1] shrink-0" />
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.04 }}
          className="bg-white/95 border border-slate-900/[0.06] rounded-[22px] p-3 shadow-xs flex flex-col justify-between gap-2"
        >
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Disponibilité
              </p>
              <div className="flex items-baseline gap-1 mt-0.5">
                <h2 className="text-xl font-extrabold font-mono text-slate-900 tabular-nums">
                  {stats.operationalMachinesCount}/{stats.totalMachines}
                </h2>
                <span className="text-[10.5px] font-semibold text-emerald-700">OK</span>
              </div>
            </div>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-center justify-between pt-1.5 border-t border-slate-900/[0.05] text-[10.5px]">
            {stats.surveillanceCount > 0 ? (
              <span className="inline-flex items-center gap-1 font-bold text-[#B45309] truncate">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>{stats.surveillanceCount} surv.</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                <span>Nominal</span>
              </span>
            )}
            <span className="font-mono text-slate-500 tabular-nums">
              {stats.waitingPartsCount} att.
            </span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.08 }}
          className="bg-white/95 border border-slate-900/[0.06] rounded-[22px] p-3 shadow-xs flex flex-col justify-between gap-2"
        >
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Arrêt Cumulé
              </p>
              <h2 className="text-lg font-extrabold font-mono text-slate-900 tabular-nums mt-0.5 truncate">
                {stats.totalDowntimeFormatted}
              </h2>
            </div>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-[#BE123C] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-center justify-between pt-1.5 border-t border-slate-900/[0.05] text-[10.5px]">
            <span className="text-slate-500">Travail :</span>
            <span className="font-mono font-extrabold text-[#0369A1] tabular-nums">
              {stats.totalWorkDurationFormatted}
            </span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.12 }}
          className="bg-white/95 border border-slate-900/[0.06] rounded-[22px] p-3 shadow-xs flex flex-col justify-between gap-2"
        >
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Ratio PM
              </p>
              <h2 className="text-xl font-extrabold font-mono text-slate-900 tabular-nums mt-0.5">
                {stats.preventiveRatioPercent}%
              </h2>
            </div>
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-[#B45309] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-slate-900/[0.05] text-[10px] font-bold">
            <button
              type="button"
              onClick={() => onOpenArchiveByType('corrective')}
              className="text-[#BE123C] cursor-pointer"
            >
              {stats.correctiveCount} Cur.
            </button>
            <span className="text-slate-300">·</span>
            <button
              type="button"
              onClick={() => onOpenArchiveByType('preventive')}
              className="text-[#047857] cursor-pointer"
            >
              {stats.preventiveCount} PM
            </button>
            <span className="text-slate-300">·</span>
            <button
              type="button"
              onClick={() => onOpenArchiveByType('note')}
              className="text-[#B45309] cursor-pointer"
            >
              {stats.noteCount} Note
            </button>
          </div>
        </motion.div>
      </div>

      {/* ISO 14224 Reliability & EN 13306 Active MTTR vs Logistic/Workshop Delays */}
      <section className="bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-xs space-y-3">
        <div className="space-y-1.5 border-b border-slate-100 pb-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded bg-[#0F172A] text-white">
              ISO 14224 · EN 13306
            </span>
            <span className="font-mono text-[10.5px] font-bold text-[#B45309]">
              {reliability.totalCriticalANodes} Organes Cl. A
            </span>
          </div>
          <h2 className="text-sm font-extrabold text-slate-900">
            Fiabilité Parc &amp; Ventilation des Responsabilités
          </h2>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
            <span className="px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[#BE123C] font-extrabold">
              MTTR : {reliability.fleetMttrFormatted}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#E0F2FE] border border-sky-200 text-[#0369A1] font-extrabold">
              MTBF :{' '}
              {reliability.fleetMtbfDays !== null
                ? `${reliability.fleetMtbfDays} j`
                : 'N/A'}
            </span>
          </div>
        </div>

        {/* EN 13306 2x2 Breakdown */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-[#F8FAFC] border border-sky-200/70 px-2.5 py-2">
            <div className="text-[9.5px] font-bold uppercase text-[#0369A1]">
              MTTR Actif (Tech.)
            </div>
            <div className="font-mono text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
              {en13306Fleet.totalActiveFormatted}
            </div>
            <div className="text-[10px] text-slate-500">
              {en13306Fleet.activeSharePercent}% · Maintenance
            </div>
          </div>

          <div className="rounded-xl bg-[#F8FAFC] border border-amber-200/70 px-2.5 py-2">
            <div className="text-[9.5px] font-bold uppercase text-[#B45309]">
              Logistique (MLD/PR)
            </div>
            <div className="font-mono text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
              {en13306Fleet.totalLogisticFormatted}
            </div>
            <div className="text-[10px] text-slate-500">Magasin &amp; Achats</div>
          </div>

          <div className="rounded-xl bg-[#F8FAFC] border border-violet-200/70 px-2.5 py-2">
            <div className="text-[9.5px] font-bold uppercase text-[#7C3AED]">
              Atelier Interne (BR)
            </div>
            <div className="font-mono text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
              {en13306Fleet.totalInternalWorkshopFormatted}
            </div>
            <div className="text-[10px] text-slate-500">Usinage / Soudure</div>
          </div>

          <div className="rounded-xl bg-[#F8FAFC] border border-rose-200/70 px-2.5 py-2">
            <div className="text-[9.5px] font-bold uppercase text-[#BE123C]">
              Externe (SORT-EXT)
            </div>
            <div className="font-mono text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
              {en13306Fleet.totalExternalSubcontractFormatted}
            </div>
            <div className="text-[10px] text-slate-500">Bobinage / Prest.</div>
          </div>
        </div>

        {/* Active Holds Summary */}
        {en13306Fleet.activeHolds.length > 0 && (
          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-600">
              Sous-ordres ouverts ({en13306Fleet.openHoldsCount})
            </div>
            {en13306Fleet.activeHolds.slice(0, 4).map((item) => {
              const statusMeta = SUB_ORDER_STATUS_META[item.subOrder.status];
              const reasonMeta = EN13306_HOLD_REASONS[item.subOrder.holdReasonCode];
              const parentRecord = recordMap.get(item.recordId);

              return (
                <div
                  key={`${item.recordId}-${item.subOrder.id}`}
                  className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1 text-[10.5px]">
                      <span className="font-mono font-extrabold text-[#0F172A]">
                        {item.subOrder.code}
                      </span>
                      <span className="font-mono font-bold text-[#0369A1]">
                        {item.machineCode}
                      </span>
                      <span
                        className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.shortLabel}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-900 truncate mt-0.5">
                      {item.subOrder.title}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">
                      {reasonMeta.responsibilityOwner}
                    </p>
                  </div>
                  {parentRecord && (
                    <button
                      type="button"
                      onClick={() => onEditRecord(parentRecord)}
                      className="min-h-[38px] px-3 rounded-full bg-[#E0F2FE] text-[#0369A1] text-[11px] font-extrabold shrink-0 cursor-pointer"
                    >
                      QC
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Pareto 80/20 Failure Modes & Causes */}
      {(pareto.failureModes.length > 0 || pareto.failureCauses.length > 0) && (
        <section className="bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
              <BarChart3 className="w-4 h-4 text-[#BE123C]" />
              <span>Pareto 80/20 — Modes &amp; Causes ISO 14224</span>
            </div>
            <span className="font-mono text-[10px] font-bold text-slate-500">
              {pareto.totalTaggedRcaRows} occ.
            </span>
          </div>

          <div className="space-y-2">
            <div className="text-[10.5px] font-extrabold uppercase text-[#BE123C]">
              Modes de Défaillance
            </div>
            {pareto.failureModes.slice(0, 4).map((item) => (
              <div key={item.code} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono font-extrabold px-1.5 py-0.5 rounded bg-rose-100 text-[#BE123C] shrink-0">
                      {item.code}
                    </span>
                    <span className="font-semibold text-slate-800 truncate">
                      {item.label}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-700 shrink-0 tabular-nums text-[10.5px]">
                    {item.count}× · {item.sharePercent}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#BE123C]"
                    style={{ width: `${Math.max(8, item.sharePercent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="text-[10.5px] font-extrabold uppercase text-[#B45309]">
              Causes Racines
            </div>
            {pareto.failureCauses.slice(0, 4).map((item) => (
              <div key={item.code} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono font-extrabold px-1.5 py-0.5 rounded bg-amber-100 text-[#B45309] shrink-0">
                      {item.code}
                    </span>
                    <span className="font-semibold text-slate-800 truncate">
                      {item.label}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-700 shrink-0 tabular-nums text-[10.5px]">
                    {item.count}× · {formatMinutesToDuration(item.downtimeMinutes)}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#B45309]"
                    style={{ width: `${Math.max(8, item.sharePercent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Auto-PM Machine Reliability Cards */}
      <section className="bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-xs space-y-2.5">
        <div className="text-xs font-extrabold text-slate-900">
          MTTR / MTBF &amp; Auto-PM par Machine
        </div>
        {reliability.machineMetrics.map((m) => (
          <div
            key={m.machineId}
            className="rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-3 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onOpenMachineDossier(m.machineId)}
                className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#0369A1] text-white cursor-pointer"
              >
                {m.machineCode}
              </button>
              <span className="font-mono text-[10.5px] font-bold text-slate-700 tabular-nums">
                MTTR {m.mttrFormatted} · MTBF {m.mtbfDays !== null ? `${m.mtbfDays}j` : 'N/A'}
              </span>
            </div>
            <div className="text-xs font-extrabold text-slate-900 truncate">
              {m.machineName}
            </div>
            {m.autoPmRecommendation ? (
              <p className="text-[11px] text-[#B45309] bg-amber-50 border border-amber-200/80 rounded-xl p-2 leading-snug font-medium">
                ⚡ {m.autoPmRecommendation}
              </p>
            ) : (
              <p className="text-[11px] text-[#047857] bg-emerald-50/80 border border-emerald-200/70 rounded-xl p-2 leading-snug font-medium">
                ✓ Gammes préventives EN 13306 nominales.
              </p>
            )}
          </div>
        ))}
      </section>

      {/* Monthly Archives Breakdown */}
      <section className="bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[#0369A1]" />
            <h2 className="text-xs font-extrabold text-slate-900">
              Volume Mensuel d’Interventions
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenArchiveMonth('ALL')}
            className="text-[11px] font-bold text-[#0369A1] cursor-pointer"
          >
            Tout ({stats.totalRecords})
          </button>
        </div>

        <div className="space-y-2">
          {stats.monthlyBreakdown.map((m) => {
            const barWidthPercent = Math.max(12, Math.round((m.total / maxMonthlyTotal) * 100));
            return (
              <button
                key={m.monthKey}
                type="button"
                onClick={() => onOpenArchiveMonth(m.monthKey)}
                className="w-full text-left rounded-2xl p-2.5 bg-[#F8FAFC] border border-slate-900/[0.06] cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-extrabold text-slate-900">{m.label}</span>
                  <span className="font-mono text-[11px] font-extrabold text-slate-800 tabular-nums">
                    {m.total} fiche(s)
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-200/70 overflow-hidden mb-1.5">
                  <div
                    className="h-full rounded-full bg-[#0369A1]"
                    style={{ width: `${barWidthPercent}%` }}
                  />
                </div>
                <div className="flex items-center gap-2.5 text-[10.5px]">
                  {m.corrective > 0 && (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#BE123C]">
                      <Wrench className="w-3 h-3" />
                      {m.corrective} cur.
                    </span>
                  )}
                  {m.preventive > 0 && (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#047857]">
                      <ShieldCheck className="w-3 h-3" />
                      {m.preventive} PM
                    </span>
                  )}
                  {m.note > 0 && (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#B45309]">
                      <BookOpen className="w-3 h-3" />
                      {m.note} note
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Fleet Health Summary */}
      <section className="bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-xs space-y-2">
        <h2 className="text-xs font-extrabold text-slate-900">
          Sollicitation du Parc Machines
        </h2>
        {stats.machineActivity.map((item) => {
          const statusTextClass =
            RECORD_STATUS_TEXT_CLASSES[item.latestStatus] ||
            RECORD_STATUS_TEXT_CLASSES['Opérationnel'];

          return (
            <div
              key={item.machine.id}
              className="rounded-2xl p-2.5 bg-[#F8FAFC] border border-slate-900/[0.06] flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] font-extrabold text-[#0369A1]">
                    {item.machine.code}
                  </span>
                  <span className={`text-[10.5px] font-bold truncate ${statusTextClass}`}>
                    · {item.latestStatus}
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-900 truncate">
                  {item.machine.name}
                </div>
                <div className="text-[10px] text-slate-500 font-mono">
                  {item.totalRecords} fiches
                  {item.lastDate ? ` · ${formatDateFR(item.lastDate)}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenMachineDossier(item.machine.id)}
                className="min-h-[38px] px-3 rounded-full bg-white border border-slate-200 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#0369A1]" />
                <span>BOM</span>
              </button>
            </div>
          );
        })}
      </section>
    </div>
  );
};
