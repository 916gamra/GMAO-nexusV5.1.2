import { useMemo } from 'react';
import { CalendarClock, Sparkles } from 'lucide-react';
import { computeOpportunisticShutdownPlan } from '../../../../application/services/or/ClosedLoopOrAdapter';
import type { PreventiveTaskItem } from '../../../../types/store';
import { useCurrency } from '../../../../utils/currencyService';
import { useTranslation } from '../../../../i18n/I18nContext';

export interface OpportunisticShutdownBannerProps {
  readonly machineCode: string;
  readonly preventiveTasks: readonly PreventiveTaskItem[];
  readonly expectedRepairMinutes?: number;
  readonly lineDowntimeCostPerHourMad?: number;
}

interface BannerCopy {
  readonly heading: string;
  readonly sub: string;
  readonly savingLabel: string;
}

function getBannerCopy(language: string, taskCount: number, minutesAllocated: number): BannerCopy {
  if (language === 'ar') {
    return {
      heading: 'فرصة صيانة انتهازية (Knapsack 0/1)',
      sub: `يمكن دمج ${taskCount} مهام وقائية خلال هذا التوقف (${minutesAllocated} د)`,
      savingLabel: 'صافي الوفر المتوقع',
    };
  }
  if (language === 'en') {
    return {
      heading: 'Opportunistic PM Window (0/1 Knapsack)',
      sub: `Bundle ${taskCount} upcoming PM task(s) in this stop (${minutesAllocated} min)`,
      savingLabel: 'Est. Net Savings',
    };
  }
  return {
    heading: 'Opportunité PM Groupée (Sac à dos 0/1)',
    sub: `Grouper ${taskCount} tâche(s) PM pendant cet arrêt (${minutesAllocated} min)`,
    savingLabel: 'Économie nette est.',
  };
}

export function OpportunisticShutdownBanner({
  machineCode,
  preventiveTasks,
  expectedRepairMinutes = 120,
  lineDowntimeCostPerHourMad = 4500,
}: Readonly<OpportunisticShutdownBannerProps>) {
  const { formatCurrency } = useCurrency();
  const { language } = useTranslation();
  const isAr = language === 'ar';

  const plan = useMemo(
    () =>
      computeOpportunisticShutdownPlan({
        machineCode,
        preventiveTasks,
        breakdownExpectedRepairMinutes: expectedRepairMinutes,
        spareParallelTechnicianMinutes: expectedRepairMinutes,
        lineDowntimeCostPerHourMad,
      }),
    [machineCode, preventiveTasks, expectedRepairMinutes, lineDowntimeCostPerHourMad]
  );

  if (plan.recommendedTasks.length === 0) {
    return null;
  }

  const { heading, sub, savingLabel } = getBannerCopy(
    language,
    plan.recommendedTasks.length,
    plan.totalMinutesAllocated
  );

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="opportunistic-shutdown-banner"
      className="rounded-2xl border border-emerald-200 dark:border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/25 p-3 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="nexus-icon-box w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-emerald-600 dark:text-emerald-400">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
              {heading}
            </div>
            <div className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
              {sub}
            </div>
          </div>
        </div>
        <div className="text-end shrink-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            {savingLabel}
          </div>
          <div className="text-sm font-black font-mono text-emerald-800 dark:text-emerald-200 tabular-nums">
            +{formatCurrency(plan.totalNetSavingsMad)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {plan.recommendedTasks.map((task) => (
          <span
            key={task.pmTaskId}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 px-2 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100"
          >
            <CalendarClock className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{task.taskTitle || task.pmTaskId}</span>
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
              {task.durationMinutes}m · +{formatCurrency(task.netEconomicSavingsMad)}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
