import {
  EngineeringRecord,
  Machine,
  MachinePmPlanItem,
} from './types';
import { generateReportReference } from './ledgerLogic';
import { DEFAULT_TECHNICIAN } from './recordMeta';

export type PmDueStatus = 'OVERDUE' | 'DUE_TODAY' | 'DUE_SOON' | 'SCHEDULED';

export interface EvaluatedPmScheduleItem {
  machine: Machine;
  pmPlan: MachinePmPlanItem;
  status: PmDueStatus;
  dueDateIso: string; // YYYY-MM-DD (exact for DAYS, projected for HOURS/CYCLES)
  daysUntilDue: number;
  isMeterBased: boolean;
  currentMeter: number;
  nextDueMeter: number | null;
  meterRemaining: number | null;
  meterUsagePercent: number | null;
  completedToday: boolean;
}

export interface CalendarDayCell {
  dateIso: string;
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  items: EvaluatedPmScheduleItem[];
  overdueCount: number;
  dueCount: number;
  completedCount: number;
  meterProjectedCount: number;
}

export interface FleetPmScheduleSummary {
  items: EvaluatedPmScheduleItem[];
  overdueCount: number;
  dueTodayCount: number;
  dueSoonCount: number;
  meterAlertCount: number;
}

export function addDaysToIsoDate(isoDate: string, daysToAdd: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  dt.setUTCDate(dt.getUTCDate() + Math.round(daysToAdd));
  return dt.toISOString().slice(0, 10);
}

export function diffDaysBetweenIso(fromIso: string, toIso: string): number {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromIso);
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toIso);
  if (!m1 || !m2) return 0;
  const d1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const d2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
}

/**
 * Computes deterministic EN 13306 scheduling status for both Time-Based (DAYS)
 * and Meter-Based (HOURS / CYCLES) preventive plans.
 * Never fabricates arbitrary dates: meter-based tasks project a calendar date
 * explicitly from (remainingMeter / dailyOperatingHours).
 */
export function evaluatePmPlanDueStatus(
  machine: Machine,
  pmPlan: MachinePmPlanItem,
  referenceDateIso: string
): EvaluatedPmScheduleItem {
  const isMeterBased = pmPlan.frequencyUnit === 'HOURS' || pmPlan.frequencyUnit === 'CYCLES';
  const currentMeter = Math.max(0, machine.operatingHours ?? 0);
  const dailyRate = Math.max(1, machine.dailyOperatingHours ?? 8);
  const completedToday = pmPlan.lastExecutedDate === referenceDateIso;

  if (isMeterBased) {
    const lastMeter = Math.max(0, pmPlan.lastExecutedMeter ?? 0);
    const interval = Math.max(1, pmPlan.frequencyValue);
    const nextDueMeter = lastMeter + interval;
    const elapsedMeter = Math.max(0, currentMeter - lastMeter);
    const meterRemaining = nextDueMeter - currentMeter;
    const meterUsagePercent = Math.min(150, Math.round((elapsedMeter / interval) * 100));

    const projectedDays =
      meterRemaining <= 0 ? 0 : Math.ceil(meterRemaining / dailyRate);
    const dueDateIso =
      pmPlan.nextDueDate && meterRemaining > 0
        ? pmPlan.nextDueDate
        : addDaysToIsoDate(referenceDateIso, projectedDays);
    const daysUntilDue = diffDaysBetweenIso(referenceDateIso, dueDateIso);

    let status: PmDueStatus = 'SCHEDULED';
    if (!completedToday) {
      if (meterRemaining <= 0) {
        status = 'OVERDUE';
      } else if (meterUsagePercent >= 95 || daysUntilDue === 0) {
        status = 'DUE_TODAY';
      } else if (meterUsagePercent >= 85 || daysUntilDue <= 5) {
        status = 'DUE_SOON';
      }
    }

    return {
      machine,
      pmPlan,
      status,
      dueDateIso,
      daysUntilDue,
      isMeterBased: true,
      currentMeter,
      nextDueMeter,
      meterRemaining,
      meterUsagePercent,
      completedToday,
    };
  }

  // Time-Based (Calendar DAYS)
  let dueDateIso = pmPlan.nextDueDate;
  if (!dueDateIso) {
    if (pmPlan.lastExecutedDate) {
      dueDateIso = addDaysToIsoDate(pmPlan.lastExecutedDate, pmPlan.frequencyValue);
    } else {
      // Deterministic initial anchor spread across current week/month based on taskCode hash
      let hash = 0;
      for (let i = 0; i < pmPlan.taskCode.length; i++) {
        hash = (hash * 31 + pmPlan.taskCode.charCodeAt(i)) % 21;
      }
      const offsetDays = hash % 14;
      dueDateIso = addDaysToIsoDate(referenceDateIso, offsetDays);
    }
  }

  const daysUntilDue = diffDaysBetweenIso(referenceDateIso, dueDateIso);
  let status: PmDueStatus = 'SCHEDULED';
  if (!completedToday) {
    if (daysUntilDue < 0) status = 'OVERDUE';
    else if (daysUntilDue === 0) status = 'DUE_TODAY';
    else if (daysUntilDue <= 3) status = 'DUE_SOON';
  }

  return {
    machine,
    pmPlan,
    status,
    dueDateIso,
    daysUntilDue,
    isMeterBased: false,
    currentMeter,
    nextDueMeter: null,
    meterRemaining: null,
    meterUsagePercent: null,
    completedToday,
  };
}

const STATUS_SORT_WEIGHT: Record<PmDueStatus, number> = {
  OVERDUE: 0,
  DUE_TODAY: 1,
  DUE_SOON: 2,
  SCHEDULED: 3,
};

export function collectFleetPmSchedule(
  machines: ReadonlyArray<Machine>,
  referenceDateIso: string
): FleetPmScheduleSummary {
  const items: EvaluatedPmScheduleItem[] = [];
  let overdueCount = 0;
  let dueTodayCount = 0;
  let dueSoonCount = 0;
  let meterAlertCount = 0;

  for (const machine of machines) {
    for (const pmPlan of machine.pmPlans || []) {
      const evaluated = evaluatePmPlanDueStatus(machine, pmPlan, referenceDateIso);
      items.push(evaluated);
      if (evaluated.status === 'OVERDUE') overdueCount++;
      else if (evaluated.status === 'DUE_TODAY') dueTodayCount++;
      else if (evaluated.status === 'DUE_SOON') dueSoonCount++;
      if (
        evaluated.isMeterBased &&
        evaluated.meterUsagePercent !== null &&
        evaluated.meterUsagePercent >= 85
      ) {
        meterAlertCount++;
      }
    }
  }

  items.sort((a, b) => {
    const wDiff = STATUS_SORT_WEIGHT[a.status] - STATUS_SORT_WEIGHT[b.status];
    if (wDiff !== 0) return wDiff;
    return a.dueDateIso.localeCompare(b.dueDateIso);
  });

  return {
    items,
    overdueCount,
    dueTodayCount,
    dueSoonCount,
    meterAlertCount,
  };
}

/**
 * Builds a Samsung-Calendar-style 42-day (6 rows x 7 cols, Monday-first) month grid
 * populated with scheduled and completed preventive tasks for every machine.
 */
export function buildMonthlyCalendarMatrix(
  year: number,
  monthIndex: number, // 0..11
  scheduleItems: ReadonlyArray<EvaluatedPmScheduleItem>,
  todayIso: string
): CalendarDayCell[] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  const jsDay = firstOfMonth.getUTCDay(); // 0=Sun..6=Sat
  const mondayOffset = (jsDay + 6) % 7; // 0=Mon..6=Sun

  const startDate = new Date(Date.UTC(year, monthIndex, 1 - mondayOffset));
  const itemsByDate = new Map<string, EvaluatedPmScheduleItem[]>();

  for (const item of scheduleItems) {
    const bucket = itemsByDate.get(item.dueDateIso) || [];
    bucket.push(item);
    itemsByDate.set(item.dueDateIso, bucket);

    // Also reflect completed badge on the actual execution day if different from nextDueDate
    if (item.pmPlan.lastExecutedDate && item.pmPlan.lastExecutedDate !== item.dueDateIso) {
      const execBucket = itemsByDate.get(item.pmPlan.lastExecutedDate) || [];
      execBucket.push({ ...item, completedToday: true, status: 'SCHEDULED' });
      itemsByDate.set(item.pmPlan.lastExecutedDate, execBucket);
    }
  }

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const current = new Date(startDate.getTime());
    current.setUTCDate(startDate.getUTCDate() + i);
    const dateIso = current.toISOString().slice(0, 10);
    const cellItems = itemsByDate.get(dateIso) || [];

    let overdueCount = 0;
    let dueCount = 0;
    let completedCount = 0;
    let meterProjectedCount = 0;

    for (const ci of cellItems) {
      if (ci.completedToday || ci.pmPlan.lastExecutedDate === dateIso) {
        completedCount++;
      } else if (ci.status === 'OVERDUE') {
        overdueCount++;
      } else {
        dueCount++;
      }
      if (ci.isMeterBased) meterProjectedCount++;
    }

    cells.push({
      dateIso,
      dayNumber: current.getUTCDate(),
      isCurrentMonth: current.getUTCMonth() === monthIndex,
      isToday: dateIso === todayIso,
      items: cellItems,
      overdueCount,
      dueCount,
      completedCount,
      meterProjectedCount,
    });
  }

  return cells;
}

/**
 * 1-Tap Preventive Verification:
 * Advances nextDueDate (for DAYS) OR resets lastExecutedMeter to current machine operatingHours (for HOURS/CYCLES),
 * and produces a real preventive EngineeringRecord for full GMAO audit traceability.
 */
export function applyOneTapPmCompletion(
  machine: Machine,
  pmPlan: MachinePmPlanItem,
  executionDateIso: string,
  existingRecords: ReadonlyArray<EngineeringRecord>,
  technician: string = DEFAULT_TECHNICIAN
): { updatedPlan: MachinePmPlanItem; generatedRecord: EngineeringRecord } {
  const isMeterBased =
    pmPlan.frequencyUnit === 'HOURS' || pmPlan.frequencyUnit === 'CYCLES';
  const currentMeter = Math.max(0, machine.operatingHours ?? 0);
  const dailyRate = Math.max(1, machine.dailyOperatingHours ?? 8);

  const nextDueDate = isMeterBased
    ? addDaysToIsoDate(
        executionDateIso,
        Math.max(1, Math.ceil(pmPlan.frequencyValue / dailyRate))
      )
    : addDaysToIsoDate(executionDateIso, Math.max(1, pmPlan.frequencyValue));

  const updatedPlan: MachinePmPlanItem = {
    ...pmPlan,
    lastExecutedDate: executionDateIso,
    nextDueDate,
    lastExecutedMeter: isMeterBased ? currentMeter : pmPlan.lastExecutedMeter,
  };

  const nowIso = new Date().toISOString();
  const refNumber = generateReportReference('preventive', executionDateIso, existingRecords);
  const stepsText =
    pmPlan.standardProcedureSteps && pmPlan.standardProcedureSteps.length > 0
      ? pmPlan.standardProcedureSteps.map((s) => `• ${s}`).join('\n')
      : `• Exécution et contrôle conforme de la gamme ${pmPlan.taskCode} sur ${pmPlan.bomNodeTag}.`;

  const consumedRcaRow =
    pmPlan.isoActivity === 'RPL' && pmPlan.linkedSparePartSku
      ? [
          {
            id: `rca_pm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            bomNodeTag: pmPlan.bomNodeTag,
            comp: pmPlan.bomNodeTag,
            constat: `Remplacement préventif programmé (${pmPlan.taskCode})`,
            impact: 'Prévention usure / dérive fonctionnelle',
            maintenanceActionCode: 'RPL' as const,
            sparePartSku: pmPlan.linkedSparePartSku,
            sparePartQty: 1,
          },
        ]
      : [];

  const generatedRecord: EngineeringRecord = {
    id: `rec_pm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    refNumber,
    machineId: machine.id,
    type: 'preventive',
    date: executionDateIso,
    title: `[PM OK · ${pmPlan.taskCode}] ${pmPlan.title}`,
    status: 'Opérationnel',
    downtime: pmPlan.machineCondition === 'SHUTDOWN' ? '0h 30min' : '0h 00min',
    interventionDuration: '0h 30min',
    technician,
    summary: `Validation terrain rapide de la gamme préventive ${pmPlan.taskCode} (${pmPlan.isoActivity} · ${pmPlan.strategy}) sur l’organe IEC 81346 ${pmPlan.bomNodeTag}.${
      isMeterBased ? ` Compteur relevé : ${currentMeter} ${pmPlan.frequencyUnit === 'HOURS' ? 'h' : 'cycles'}.` : ''
    }${
      pmPlan.isoActivity === 'RPL' && pmPlan.linkedSparePartSku
        ? ` Pièce consommée : SKU ${pmPlan.linkedSparePartSku} (×1).`
        : ''
    }`,
    rca: consumedRcaRow,
    actions: `${stepsText}\n• Critère d’acceptation vérifié : ${pmPlan.acceptanceCriteria}`,
    recommendations: isMeterBased
      ? `Prochaine échéance compteur à ${currentMeter + pmPlan.frequencyValue} ${
          pmPlan.frequencyUnit === 'HOURS' ? 'h' : 'cycles'
        } (projection : ${nextDueDate}).`
      : `Prochaine échéance calendaire programmée le ${nextDueDate} (+${pmPlan.frequencyValue} jours).`,
    safetyNote:
      pmPlan.machineCondition === 'SHUTDOWN'
        ? `Intervention réalisée machine consignée à l’arrêt (LOTO) — ${pmPlan.taskCode}.`
        : `Contrôle réalisé en marche selon consigne sécurité — ${pmPlan.taskCode}.`,
    customFields: [
      { id: `cf_pm_tag_${Date.now()}`, label: 'Tag Assemblage IEC 81346', value: pmPlan.bomNodeTag },
      { id: `cf_pm_next_${Date.now()}`, label: 'Prochaine échéance', value: nextDueDate },
      ...(isMeterBased
        ? [
            {
              id: `cf_pm_meter_${Date.now()}`,
              label: 'Compteur à l’exécution',
              value: `${currentMeter} ${pmPlan.frequencyUnit === 'HOURS' ? 'h' : 'cycles'}`,
            },
          ]
        : []),
    ],
    revision: 1,
    isApproved: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return { updatedPlan, generatedRecord };
}
