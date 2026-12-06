import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  FilePlus2,
  Flame,
  FolderOpen,
  Gauge,
  PackageX,
  PauseCircle,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import {
  EngineeringRecord,
  Machine,
  MachinePmPlanItem,
  SparePartCatalogueItem,
} from '../domain/types';
import { computeDashboardStats, formatDateFR } from '../domain/ledgerLogic';
import {
  computeFleetEn13306Summary,
  EN13306_HOLD_REASONS,
  SUB_ORDER_STATUS_META,
} from '../domain/en13306HoldLogic';
import { collectFleetPmSchedule } from '../domain/preventiveCalendarLogic';
import {
  computeFleetCognitionSummary,
  HEALTH_BAND_META,
  ShiftPriorityTarget,
} from '../domain/industrialCognition';
import { RECORD_STATUS_TEXT_CLASSES, RECORD_TYPE_META } from '../domain/recordMeta';
import { TranslationDictionary } from '../i18n/translations';

interface DashboardViewProps {
  machines: ReadonlyArray<Machine>;
  records: ReadonlyArray<EngineeringRecord>;
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  machineMap: ReadonlyMap<string, Machine>;
  t: (key: keyof TranslationDictionary) => string;
  onCompletePmOneTap: (machineId: string, pmPlanId: string, dateIso: string) => void;
  onExecutePmPlan: (machine: Machine, pmPlan: MachinePmPlanItem) => void;
  onOpenPreventiveCalendar: () => void;
  onOpenSparesCatalog: () => void;
  onOpenStatsView: () => void;
  onOpenArchiveMonth: (monthKey: string) => void;
  onOpenMachineDossier: (machineId: string) => void;
  onNewRecordForMachine: (machineId: string | null) => void;
  onOpenPrintModal: (record: EngineeringRecord) => void;
  onEditRecord: (record: EngineeringRecord) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  machines,
  records,
  spareParts,
  machineMap,
  t,
  onCompletePmOneTap,
  onExecutePmPlan,
  onOpenPreventiveCalendar,
  onOpenSparesCatalog,
  onOpenStatsView,
  onOpenArchiveMonth,
  onOpenMachineDossier,
  onNewRecordForMachine,
  onOpenPrintModal,
  onEditRecord,
}) => {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const stats = useMemo(
    () => computeDashboardStats(machines, records),
    [machines, records]
  );

  const pmSchedule = useMemo(
    () => collectFleetPmSchedule(machines, todayIso),
    [machines, todayIso]
  );

  const en13306Fleet = useMemo(
    () => computeFleetEn13306Summary(records, machineMap),
    [records, machineMap]
  );

  const cognition = useMemo(
    () => computeFleetCognitionSummary(machines, records, spareParts, todayIso),
    [machines, records, spareParts, todayIso]
  );

  const recordMap = useMemo(() => {
    const map = new Map<string, EngineeringRecord>();
    for (const r of records) map.set(r.id, r);
    return map;
  }, [records]);

  const handlePriorityAction = (target: ShiftPriorityTarget) => {
    if (target.kind === 'preventive') {
      onOpenPreventiveCalendar();
    } else if (target.kind === 'spares') {
      onOpenSparesCatalog();
    } else if (target.kind === 'machine') {
      onOpenMachineDossier(target.machineId);
    } else if (target.kind === 'record') {
      const rec = recordMap.get(target.recordId);
      if (rec) onEditRecord(rec);
    }
  };

  const urgentPmItems = useMemo(
    () =>
      pmSchedule.items
        .filter(
          (item) =>
            !item.completedToday &&
            (item.status === 'OVERDUE' ||
              item.status === 'DUE_TODAY' ||
              item.status === 'DUE_SOON' ||
              (item.meterUsagePercent !== null && item.meterUsagePercent >= 85))
        )
        .slice(0, 6),
    [pmSchedule.items]
  );

  const watchMachines = useMemo(
    () =>
      stats.machineActivity.filter(
        (m) =>
          m.latestStatus !== 'Opérationnel' ||
          pmSchedule.items.some(
            (p) =>
              p.machine.id === m.machine.id &&
              (p.status === 'OVERDUE' || p.status === 'DUE_TODAY')
          )
      ),
    [stats.machineActivity, pmSchedule.items]
  );

  const duePmCount = pmSchedule.overdueCount + pmSchedule.dueTodayCount;

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-3.5">
      {/* Sticky Field Action Strip (Always accessible on phone) */}
      <div className="sticky top-[62px] z-20 rounded-[22px] p-2 bg-white/88 backdrop-blur-2xl backdrop-saturate-180 border border-white/95 ring-1 ring-slate-900/[0.08] shadow-[0_12px_26px_-10px_rgba(15,23,42,0.14)] space-y-2">
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => scrollToSection('cockpit-pm-section')}
            className={`min-h-[48px] rounded-2xl px-2 py-1.5 text-left transition-all active:scale-[0.97] cursor-pointer border ${
              duePmCount > 0
                ? 'bg-rose-50 border-rose-200/90 text-[#BE123C]'
                : 'bg-emerald-50 border-emerald-200/80 text-[#047857]'
            }`}
          >
            <div className="font-mono text-base font-extrabold leading-none tabular-nums">
              {duePmCount}
            </div>
            <div className="text-[10px] font-bold truncate mt-1">
              {t('cockpitOverduePm')}
            </div>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('cockpit-holds-section')}
            className={`min-h-[48px] rounded-2xl px-2 py-1.5 text-left transition-all active:scale-[0.97] cursor-pointer border ${
              en13306Fleet.openHoldsCount > 0
                ? 'bg-amber-50 border-amber-200/90 text-[#B45309]'
                : 'bg-[#F8FAFC] border-slate-200/80 text-slate-700'
            }`}
          >
            <div className="font-mono text-base font-extrabold leading-none tabular-nums">
              {en13306Fleet.openHoldsCount}
            </div>
            <div className="text-[10px] font-bold truncate mt-1">
              {t('cockpitOpenHolds')}
            </div>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('cockpit-watch-section')}
            className={`min-h-[48px] rounded-2xl px-2 py-1.5 text-left transition-all active:scale-[0.97] cursor-pointer border ${
              watchMachines.length > 0
                ? 'bg-[#E0F2FE] border-sky-200 text-[#0369A1]'
                : 'bg-[#F8FAFC] border-slate-200/80 text-slate-700'
            }`}
          >
            <div className="font-mono text-base font-extrabold leading-none tabular-nums">
              {watchMachines.length}
            </div>
            <div className="text-[10px] font-bold truncate mt-1">
              {t('cockpitWatchMachines')}
            </div>
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenStatsView}
          className="w-full min-h-[34px] px-3 rounded-full bg-[#F8FAFC] hover:bg-[#E0F2FE]/60 border border-slate-200/80 text-[11px] font-bold text-[#0369A1] flex items-center justify-between cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5 truncate">
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('cockpitOpenStats')}</span>
          </span>
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      </div>

      {/* SECTION 0: PULSE INDUSTRIEL & RELÈVE (Deterministic Industrial Cognition Engine) */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-xs space-y-2.5"
      >
        {/* Header: Fleet Health Index + Band */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-2xl bg-[#E0F2FE] text-[#0369A1] inline-flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-xs font-extrabold text-slate-900 leading-tight truncate">
                Pulse Industriel &amp; Relève
              </h2>
              <p className="text-[10.5px] text-slate-500 truncate">
                Santé parc · Conflits stock 14j · Bad Actors
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`font-mono text-xs font-extrabold px-2.5 py-1 rounded-full border tabular-nums ${
                HEALTH_BAND_META[cognition.fleetBand].badgeClass
              }`}
            >
              {cognition.fleetHealthScore}/100
            </span>
          </div>
        </div>

        {/* Fleet Health Progress Bar */}
        <div className="space-y-1">
          <div className="w-full h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                HEALTH_BAND_META[cognition.fleetBand].barClass
              }`}
              style={{ width: `${cognition.fleetHealthScore}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
            <span>
              Parc : {HEALTH_BAND_META[cognition.fleetBand].label}
            </span>
            {cognition.lowestHealthMachine && (
              <button
                type="button"
                onClick={() =>
                  onOpenMachineDossier(cognition.lowestHealthMachine!.machineId)
                }
                className="font-bold text-[#0369A1] hover:underline cursor-pointer"
              >
                Min : {cognition.lowestHealthMachine.machineCode} (
                {cognition.lowestHealthMachine.score}/100)
              </button>
            )}
          </div>
        </div>

        {/* Single Top Priority Card for this Shift */}
        <div
          className={`rounded-2xl p-3 border space-y-2 ${
            cognition.topPriority.severity === 'critical'
              ? 'bg-rose-50/70 border-rose-200/90'
              : cognition.topPriority.severity === 'warning'
              ? 'bg-amber-50/70 border-amber-200/90'
              : 'bg-emerald-50/70 border-emerald-200/80'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`font-mono text-[9.5px] font-extrabold px-2 py-0.5 rounded-full ${
                cognition.topPriority.severity === 'critical'
                  ? 'bg-[#BE123C] text-white'
                  : cognition.topPriority.severity === 'warning'
                  ? 'bg-[#B45309] text-white'
                  : 'bg-[#047857] text-white'
              }`}
            >
              {cognition.topPriority.badge}
            </span>
            {cognition.logisticDelayMinutes > 0 && (
              <span className="font-mono text-[10px] font-bold text-slate-600 tabular-nums">
                MLD : {cognition.logisticDelayFormatted} ({cognition.logisticDelaySharePercent}%)
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-slate-900 leading-snug">
                {cognition.topPriority.title}
              </p>
              <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
                {cognition.topPriority.detail}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handlePriorityAction(cognition.topPriority.target)}
              className="min-h-[38px] px-3 rounded-full bg-[#0369A1] text-white text-[11px] font-extrabold shrink-0 active:scale-[0.97] transition-all cursor-pointer"
            >
              {cognition.topPriority.actionLabel}
            </button>
          </div>
        </div>

        {/* Compact Proactive Chips: 14-Day PM-to-Stock Conflicts & Chronic Bad Actors (deduplicated vs Top Priority) */}
        {(() => {
          const secondaryConflicts = cognition.pmStockConflicts
            .filter(
              (c) =>
                !(
                  cognition.topPriority.badge === 'CONFLIT PM ↔ STOCK' &&
                  cognition.topPriority.title.includes(c.sku) &&
                  cognition.topPriority.title.includes(c.machineCode)
                )
            )
            .slice(0, 2);

          const secondaryBadActors = cognition.badActors
            .filter(
              (a) =>
                !(
                  cognition.topPriority.badge === 'BAD ACTOR ISO 14224' &&
                  cognition.topPriority.title.includes(a.bomNodeTag)
                )
            )
            .slice(0, 1);

          if (secondaryConflicts.length === 0 && secondaryBadActors.length === 0) {
            return null;
          }

          return (
            <div className="space-y-1.5">
              {secondaryConflicts.map((conflict) => (
                <button
                  key={conflict.id}
                  type="button"
                  onClick={onOpenSparesCatalog}
                  className={`w-full rounded-2xl px-3 py-2 border text-left flex items-center justify-between gap-2 active:scale-[0.99] transition-all cursor-pointer ${
                    conflict.severity === 'RUPTURE'
                      ? 'bg-rose-50/60 border-rose-200/80'
                      : 'bg-amber-50/60 border-amber-200/80'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <PackageX
                      className={`w-4 h-4 shrink-0 ${
                        conflict.severity === 'RUPTURE'
                          ? 'text-[#BE123C]'
                          : 'text-[#B45309]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold text-slate-900 truncate">
                        PM {conflict.pmTaskCode} ({conflict.machineCode}) · SKU {conflict.sku}
                      </div>
                      <div className="text-[10px] text-slate-600 truncate">
                        {conflict.severity === 'RUPTURE' ? 'Rupture' : 'Stock bas'} ({conflict.stockQty} en stock / besoin {conflict.requiredQty}) ·{' '}
                        {conflict.daysUntilDue <= 0
                          ? 'Échéance atteinte'
                          : `dans ${conflict.daysUntilDue} j`}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </button>
              ))}

              {secondaryBadActors.map((actor) => (
                <button
                  key={actor.id}
                  type="button"
                  onClick={() => onOpenMachineDossier(actor.machineId)}
                  className="w-full rounded-2xl px-3 py-2 border bg-[#F8FAFC] border-slate-200/90 text-left flex items-center justify-between gap-2 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Flame className="w-4 h-4 text-[#B45309] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold text-slate-900 truncate">
                        Bad Actor · {actor.machineCode} ({actor.bomNodeTag})
                      </div>
                      <div className="text-[10px] text-slate-600 truncate">
                        {actor.summary}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </button>
              ))}
            </div>
          );
        })()}
      </motion.section>

      {/* SECTION 1: Today's & Overdue Preventive Tasks with 1-Tap Verification */}
      <motion.section
        id="cockpit-pm-section"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="scroll-mt-[190px] bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-xs space-y-2.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-[#047857] shrink-0" />
              <h2 className="text-sm font-extrabold text-slate-900 leading-tight">
                {t('cockpitSectionPm')}
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {t('cockpitSectionPmSub')}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenPreventiveCalendar}
            className="min-h-[36px] px-2.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#047857] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <span>{t('pmTabCalendar')}</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        {urgentPmItems.length === 0 ? (
          <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200/70 p-3 text-xs font-semibold text-[#047857] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{t('cockpitAllClearPm')}</span>
          </div>
        ) : (
          <div className="space-y-2">
            {urgentPmItems.map((item) => {
              const isOverdue = item.status === 'OVERDUE';
              const isToday = item.status === 'DUE_TODAY';

              return (
                <div
                  key={`${item.machine.id}-${item.pmPlan.id}`}
                  className={`rounded-2xl p-3 border space-y-2 ${
                    isOverdue
                      ? 'bg-rose-50/55 border-rose-200/90'
                      : isToday
                      ? 'bg-amber-50/55 border-amber-200/90'
                      : 'bg-[#F8FAFC] border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#0369A1] text-white shrink-0">
                        {item.machine.code}
                      </span>
                      <span className="font-mono text-[10.5px] font-bold text-slate-600 truncate">
                        {item.pmPlan.bomNodeTag}
                      </span>
                    </div>

                    <span
                      className={`font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 ${
                        isOverdue
                          ? 'bg-[#BE123C] text-white'
                          : isToday
                          ? 'bg-[#B45309] text-white'
                          : 'bg-[#E0F2FE] text-[#0369A1]'
                      }`}
                    >
                      {isOverdue
                        ? item.isMeterBased
                          ? 'COMPTEUR DÉPASSÉ'
                          : `RETARD ${Math.abs(item.daysUntilDue)}j`
                        : isToday
                        ? 'AUJOURD’HUI'
                        : `J-${Math.max(1, item.daysUntilDue)}`}
                    </span>
                  </div>

                  <p className="text-xs font-extrabold text-slate-900 leading-snug">
                    {item.pmPlan.title}
                  </p>

                  {item.isMeterBased && item.meterUsagePercent !== null && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10.5px] font-mono">
                        <span className="inline-flex items-center gap-1 text-slate-600 font-semibold">
                          <Gauge className="w-3 h-3 text-[#0369A1]" />
                          {item.currentMeter}h / {item.nextDueMeter}h
                        </span>
                        <span
                          className={`font-extrabold ${
                            item.meterUsagePercent >= 100
                              ? 'text-[#BE123C]'
                              : 'text-[#B45309]'
                          }`}
                        >
                          {item.meterUsagePercent}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            item.meterUsagePercent >= 100
                              ? 'bg-[#BE123C]'
                              : 'bg-[#B45309]'
                          }`}
                          style={{ width: `${Math.min(100, item.meterUsagePercent)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        onCompletePmOneTap(item.machine.id, item.pmPlan.id, todayIso)
                      }
                      className="flex-1 min-h-[44px] px-3 rounded-full bg-[#047857] hover:bg-emerald-700 active:scale-[0.97] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{t('cockpitMarkDone')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onExecutePmPlan(item.machine, item.pmPlan)}
                      className="min-h-[44px] px-3.5 rounded-full bg-white border border-slate-300 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1 active:scale-[0.97] transition-all cursor-pointer"
                    >
                      <FilePlus2 className="w-3.5 h-3.5 text-[#0369A1]" />
                      <span>{t('cockpitOpenWizard')}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </motion.section>

      {/* SECTION 2: Suspended Corrective Jobs & External Subcontracting (EN 13306) */}
      <motion.section
        id="cockpit-holds-section"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.05 }}
        className="scroll-mt-[190px] bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-xs space-y-2.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <PauseCircle className="w-4 h-4 text-[#B45309] shrink-0" />
              <h2 className="text-sm font-extrabold text-slate-900 leading-tight">
                {t('cockpitSectionHolds')}
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {t('cockpitSectionHoldsSub')}
            </p>
          </div>
          <span className="font-mono text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[#B45309] shrink-0">
            {en13306Fleet.openHoldsCount}
          </span>
        </div>

        {en13306Fleet.activeHolds.length === 0 ? (
          <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3 text-xs text-slate-600 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#047857] shrink-0" />
            <span>{t('cockpitAllClearHolds')}</span>
          </div>
        ) : (
          <div className="space-y-2">
            {en13306Fleet.activeHolds.slice(0, 5).map((item) => {
              const statusMeta = SUB_ORDER_STATUS_META[item.subOrder.status];
              const reasonMeta = EN13306_HOLD_REASONS[item.subOrder.holdReasonCode];
              const parentRecord = recordMap.get(item.recordId);

              return (
                <div
                  key={`${item.recordId}-${item.subOrder.id}`}
                  className="rounded-2xl bg-[#F8FAFC] border border-slate-200/90 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-mono font-extrabold text-[#0F172A]">
                        {item.subOrder.code}
                      </span>
                      <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1]">
                        {item.machineCode}
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.shortLabel}
                    </span>
                  </div>

                  <p className="text-xs font-extrabold text-slate-900 leading-snug">
                    {item.subOrder.title}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="text-[10.5px] text-slate-500 min-w-0 truncate">
                      <Clock className="w-3 h-3 inline mr-1" />
                      {reasonMeta.responsibilityOwner}
                      {item.subOrder.vendorName ? ` · ${item.subOrder.vendorName}` : ''}
                    </div>
                    {parentRecord && (
                      <button
                        type="button"
                        onClick={() => onEditRecord(parentRecord)}
                        className="min-h-[40px] px-3.5 rounded-full bg-[#0369A1] text-white text-[11px] font-extrabold shrink-0 active:scale-[0.97] transition-all cursor-pointer"
                      >
                        {t('cockpitUpdateQc')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </motion.section>

      {/* SECTION 3: Machines Requiring Attention */}
      <motion.section
        id="cockpit-watch-section"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.1 }}
        className="scroll-mt-[190px] bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-xs space-y-2.5"
      >
        <div>
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-[#0369A1] shrink-0" />
            <h2 className="text-sm font-extrabold text-slate-900 leading-tight">
              {t('cockpitSectionMachines')}
            </h2>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {t('cockpitSectionMachinesSub')}
          </p>
        </div>

        <div className="space-y-2">
          {(watchMachines.length > 0
            ? watchMachines
            : stats.machineActivity.slice(0, 3)
          ).map((item) => {
            const statusTextClass =
              RECORD_STATUS_TEXT_CLASSES[item.latestStatus] ||
              RECORD_STATUS_TEXT_CLASSES['Opérationnel'];
            const health = cognition.healthByMachineId.get(item.machine.id);
            const healthMeta = health ? HEALTH_BAND_META[health.band] : null;

            return (
              <div
                key={item.machine.id}
                className="rounded-2xl p-3 bg-[#F8FAFC] border border-slate-900/[0.06] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded-md bg-[#E0F2FE] text-[#0369A1] shrink-0">
                      {item.machine.code}
                    </span>
                    <span className="text-xs font-extrabold text-slate-900 truncate">
                      {item.machine.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {health && healthMeta && (
                      <span
                        className={`font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-full border tabular-nums ${healthMeta.badgeClass}`}
                      >
                        {health.score}/100
                      </span>
                    )}
                    <span className={`text-[10.5px] font-bold ${statusTextClass}`}>
                      {item.latestStatus}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-500">
                  <span className="truncate">
                    {health?.reasons[0]?.label || item.machine.zone || item.machine.family}
                  </span>
                  {typeof item.machine.operatingHours === 'number' && (
                    <span className="font-mono font-bold text-slate-700 shrink-0">
                      {item.machine.operatingHours} h
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenMachineDossier(item.machine.id)}
                    className="flex-1 min-h-[42px] px-3 rounded-full bg-white border border-slate-300 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#0369A1]" />
                    <span>{t('machinesQuickDossier')} ({item.totalRecords})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNewRecordForMachine(item.machine.id)}
                    className="flex-1 min-h-[42px] px-3 rounded-full bg-[#0369A1] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>{t('machinesQuickReport')}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </motion.section>

      {/* SECTION 4: Latest 3 Reports Quick Access */}
      <section className="bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
            Dernières Fiches Terrain
          </h2>
          <button
            type="button"
            onClick={() => onOpenArchiveMonth('ALL')}
            className="text-[11px] font-bold text-[#0369A1] inline-flex items-center gap-0.5 cursor-pointer"
          >
            <span>{t('navArchives')} ({stats.totalRecords})</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        <div className="space-y-2">
          {stats.recentRecords.slice(0, 3).map((rec) => {
            const machine = machineMap.get(rec.machineId);
            const typeMeta = RECORD_TYPE_META[rec.type];
            return (
              <div
                key={rec.id}
                className="rounded-2xl p-2.5 bg-[#F8FAFC] border border-slate-900/[0.06] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[10.5px]">
                    <span className="font-mono font-extrabold text-[#0369A1]">
                      {machine?.code || 'N/A'}
                    </span>
                    <span className={`font-bold ${typeMeta.colorClass}`}>
                      {typeMeta.shortLabel}
                    </span>
                    <span className="font-mono text-slate-400">
                      {formatDateFR(rec.date)}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-900 truncate mt-0.5">
                    {rec.title}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenPrintModal(rec)}
                    aria-label={`Imprimer ${rec.refNumber}`}
                    className="min-h-[38px] min-w-[38px] rounded-full bg-[#0369A1] text-white inline-flex items-center justify-center cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditRecord(rec)}
                    className="min-h-[38px] px-2.5 rounded-full bg-white border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                  >
                    Ouvrir
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
