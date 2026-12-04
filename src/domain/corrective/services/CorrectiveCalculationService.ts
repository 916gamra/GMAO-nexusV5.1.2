import { normalizeDateToYMD } from '../../../utils/datePeriodUtils';
import {
  getMergedIso14224Catalog,
  normalizeIso14224Code,
  type Iso14224CustomCodesStore,
} from '../iso14224FailureCatalog';

const UNAPPROVED_STATUSES = new Set([
  'PENDING_VALIDATION',
  'NEEDS_CLARIFICATION',
  'REJECTED',
]);

function isOfficialIntervention(item: any): boolean {
  if (!item) return false;
  const valStatus = String(item.validation_status || '').trim().toUpperCase();
  const wfStatus = String(item.statut || item.etat || '').trim().toUpperCase();
  if (UNAPPROVED_STATUSES.has(valStatus)) return false;
  if (wfStatus === 'EN_ATTENTE_VALIDATION' || wfStatus === 'ANNULE' || wfStatus === 'REJECTED') {
    return false;
  }
  return true;
}

export function isMachineStoppageFlag(item: any): boolean {
  if (!item) return false;
  if (item.arret_machine === true || item.is_stoppage === true) return true;
  const str = String(item.arret_machine ?? '').trim().toUpperCase();
  return str === 'OUI' || str === 'TRUE' || str === '1' || str === 'YES';
}

/**
 * Factory shift windows in minutes from local midnight (00:00):
 * - Working days: Monday (1) through Saturday (6); Sunday (0) is non-working.
 * - Morning shift: 08:00 (480) -> 13:15 (795) = 315 min
 * - Lunch break:   13:15 -> 14:00 (45 min automatically excluded)
 * - Afternoon:     14:00 (840) -> 17:00 (1020) = 180 min
 * Total standard shift = 495 min/day (8h 15m).
 */
export const FACTORY_SHIFT_WINDOWS: ReadonlyArray<readonly [number, number]> = [
  [8 * 60, 13 * 60 + 15],
  [14 * 60, 17 * 60],
];

export const FACTORY_SHIFT_MINUTES_PER_DAY = 495; // 8.25h
export const FACTORY_SHIFT_HOURS_PER_DAY = 8.25;

const MAX_SHIFT_SCAN_DAYS = 366;

function parseLocalDateTimeParts(
  dateStr: string,
  timeStr: string
): { year: number; month: number; day: number; hour: number; minute: number } | null {
  const ymd = normalizeDateToYMD(dateStr);
  if (!ymd) return null;
  const [yStr, mStr, dStr] = ymd.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;

  const cleanTime = String(timeStr || '').trim();
  const timeMatch = cleanTime.match(/^(\d{1,2}):(\d{2})/);
  const hour = timeMatch ? Math.min(23, Math.max(0, Number(timeMatch[1]))) : 8;
  const minute = timeMatch ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;

  const check = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    Number.isNaN(check.getTime()) ||
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    return null;
  }

  return { year, month, day, hour, minute };
}

export interface WorkingTimeResult {
  minutes: number;
  formatted: string;
  dureeMinutes: number;
  dureeHeures: string;
  isOvertime?: boolean;
}

export class CorrectiveCalculationService {
  static minutesToTimeString(minutes: number): string {
    const safeMinutes = Math.max(0, Math.round(Number(minutes) || 0));
    const hrs = Math.floor(safeMinutes / 60);
    const mins = safeMinutes % 60;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }

  static formatDurationHuman(minutes: number): string {
    const safe = Math.max(0, Math.round(Number(minutes) || 0));
    const hrs = Math.floor(safe / 60);
    const mins = safe % 60;
    return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  }

  static timeStringToMinutes(timeStr: unknown): number {
    if (typeof timeStr === 'number' && Number.isFinite(timeStr)) {
      return Math.max(0, Math.round(timeStr));
    }
    if (!timeStr) return 0;
    const str = String(timeStr).trim();
    if (!str) return 0;

    if (str.includes(':')) {
      const parts = str.split(':');
      const h = Number(parts[0]) || 0;
      const m = Number(parts[1]) || 0;
      return Math.max(0, h * 60 + m);
    }

    const hmMatch = str.match(/(\d+)\s*h(?:our|eure)?s?\s*(\d+)?/i);
    if (hmMatch) {
      const h = Number(hmMatch[1]) || 0;
      const m = Number(hmMatch[2]) || 0;
      return Math.max(0, h * 60 + m);
    }

    const minMatch = str.match(/^(\d+(?:\.\d+)?)\s*m(?:in)?/i);
    if (minMatch) {
      return Math.max(0, Math.round(Number(minMatch[1]) || 0));
    }

    const num = Number(str);
    return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
  }

  /**
   * Computes real factory working minutes between `(dDebut, hDebut)` and `(dFin, hFin)`:
   * - Intersects `[start, end]` with Mon-Sat shift windows `[08:00-13:15]` and `[14:00-17:00]`.
   * - Automatically excludes the 45-minute lunch break (`13:15-14:00`), overnight non-shift hours,
   *   and Sundays (`day === 0`).
   * - Never fabricates a default 60-minute duration on 0-minute or invalid ranges.
   * - If an emergency intervention starts and finishes entirely on the same calendar day outside
   *   normal shift hours (e.g., Sunday or night overtime <= 8h), records actual elapsed minutes
   *   with `isOvertime: true` so real emergency overtime work is not erased to 0.
   */
  static calculateWorkingTime(
    dDebut: string,
    hDebut: string,
    dFin: string,
    hFin: string
  ): WorkingTimeResult {
    const zeroResult: WorkingTimeResult = {
      minutes: 0,
      formatted: '0m',
      dureeMinutes: 0,
      dureeHeures: '0.0',
      isOvertime: false,
    };

    try {
      const startParts = parseLocalDateTimeParts(dDebut, hDebut || '08:00');
      const endParts = parseLocalDateTimeParts(dFin, hFin || '17:00');
      if (!startParts || !endParts) {
        return zeroResult;
      }

      const startMs = new Date(
        startParts.year,
        startParts.month - 1,
        startParts.day,
        startParts.hour,
        startParts.minute,
        0,
        0
      ).getTime();
      const endMs = new Date(
        endParts.year,
        endParts.month - 1,
        endParts.day,
        endParts.hour,
        endParts.minute,
        0,
        0
      ).getTime();

      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        return zeroResult;
      }

      const startDayCursor = new Date(startParts.year, startParts.month - 1, startParts.day, 0, 0, 0, 0);
      const endDayMidnight = new Date(endParts.year, endParts.month - 1, endParts.day, 0, 0, 0, 0);

      let workingMinutes = 0;
      let scannedDays = 0;
      const cursor = new Date(startDayCursor.getTime());

      while (cursor.getTime() <= endDayMidnight.getTime() && scannedDays < MAX_SHIFT_SCAN_DAYS) {
        scannedDays++;
        const dayOfWeek = cursor.getDay(); // 0 = Sunday (non-working)
        if (dayOfWeek !== 0) {
          const y = cursor.getFullYear();
          const m = cursor.getMonth();
          const d = cursor.getDate();

          for (const [winStartMin, winEndMin] of FACTORY_SHIFT_WINDOWS) {
            const winStartMs = new Date(
              y,
              m,
              d,
              Math.floor(winStartMin / 60),
              winStartMin % 60,
              0,
              0
            ).getTime();
            const winEndMs = new Date(
              y,
              m,
              d,
              Math.floor(winEndMin / 60),
              winEndMin % 60,
              0,
              0
            ).getTime();

            const overlapStart = Math.max(startMs, winStartMs);
            const overlapEnd = Math.min(endMs, winEndMs);
            if (overlapEnd > overlapStart) {
              workingMinutes += Math.round((overlapEnd - overlapStart) / 60000);
            }
          }
        }
        cursor.setDate(cursor.getDate() + 1);
      }

      const sameCalendarDay =
        startParts.year === endParts.year &&
        startParts.month === endParts.month &&
        startParts.day === endParts.day;
      const rawElapsedMins = Math.round((endMs - startMs) / 60000);

      let isOvertime = false;
      if (workingMinutes === 0 && sameCalendarDay && rawElapsedMins > 0 && rawElapsedMins <= 480) {
        // Same-day emergency overtime intervention (e.g., Sunday or post-17:00 shift)
        workingMinutes = rawElapsedMins;
        isOvertime = true;
      }

      const safeMinutes = Math.max(0, workingMinutes);
      return {
        minutes: safeMinutes,
        formatted: this.formatDurationHuman(safeMinutes),
        dureeMinutes: safeMinutes,
        dureeHeures: (safeMinutes / 60).toFixed(1),
        isOvertime,
      };
    } catch {
      return zeroResult;
    }
  }

  /**
   * Resolves explicit machine stoppage downtime in minutes.
   * Returns 0 whenever `arret_machine` is false and no explicit stoppage duration was entered.
   */
  static resolveDowntimeMinutes(item: any): number {
    if (!item) return 0;
    const explicitArretMins =
      Number(item.temps_arret_minutes) ||
      this.timeStringToMinutes(item.temps_arret || item.duree_arret);
    if (explicitArretMins > 0) {
      return explicitArretMins;
    }
    if (!isMachineStoppageFlag(item)) {
      return 0;
    }
    // Machine was stopped but technician did not enter a separate stoppage duration -> fallback to repair duration
    return (
      Number(item.temps_intervention_mins) ||
      Number(item.temps_minutes) ||
      Number(item.dureeMinutes) ||
      this.timeStringToMinutes(item.temps_intervention_calc || item.temps_intervention) ||
      0
    );
  }

  static computeKpis(interventions: any[] = []) {
    const list = (interventions || []).filter(isOfficialIntervention);
    const total = list.length;
    const closedItems = list.filter((i) => i.statut === 'CLOTURE');
    const clotures = closedItems.length;
    const enCours = list.filter((i) => i.statut === 'EN_COURS').length;

    let totalDowntimeMinutes = 0;
    let totalRepairMinutes = 0;
    let closedWithDurationCount = 0;

    for (const i of list) {
      totalDowntimeMinutes += this.resolveDowntimeMinutes(i);

      if (i.statut === 'CLOTURE') {
        const repairMins =
          Number(i.temps_intervention_mins) ||
          Number(i.temps_minutes) ||
          Number(i.dureeMinutes) ||
          this.timeStringToMinutes(i.temps_intervention_calc || i.temps_intervention) ||
          Number(i.temps_arret_minutes) ||
          this.timeStringToMinutes(i.temps_arret) ||
          0;
        if (repairMins > 0) {
          totalRepairMinutes += repairMins;
          closedWithDurationCount++;
        }
      }
    }

    const mttr =
      closedWithDurationCount > 0 ? (totalRepairMinutes / closedWithDurationCount).toFixed(1) : '0';

    return {
      totalInterventions: total,
      cloturesCount: clotures,
      enCoursCount: enCours,
      totalDowntimeMinutes,
      totalRepairMinutes,
      mttrMinutes: mttr,
      tauxResolution: total > 0 ? Math.round((clotures / total) * 100) : 100,
    };
  }

  static computePareto(interventions: any[] = [], field: string) {
    const counts: Record<string, number> = {};
    for (const item of (interventions || []).filter(isOfficialIntervention)) {
      const val = item[field] || item.panne || item.machine || 'AUTRE';
      counts[val] = (counts[val] || 0) + 1;
    }
    const sorted = Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    const total = sorted.reduce((sum, item) => sum + item.count, 0);
    let cumulative = 0;
    return sorted.map((item) => {
      cumulative += item.count;
      return {
        ...item,
        percentage: total > 0 ? Math.round((item.count / total) * 100) : 0,
        cumulativePercentage: total > 0 ? Math.round((cumulative / total) * 100) : 0,
      };
    });
  }

  /**
   * Wave 4.1 — Item-Level Mathematical `MTBF ➔ PM` Engine:
   * Groups official interventions chronologically by `(code_machine, targetRef/organe/anomalie, failure_mode_code?)`
   * within a rolling window (default 90 days for backward compatibility; UI can pass 365 days).
   *
   * When >= 2 strictly positive chronological intervals (`Δt > 0`) exist:
   * - `empiricalMtbfDays = Math.round(mean(Δt_days))`
   * - `recommendedIntervalDays = Math.max(7, Math.round(empiricalMtbfDays * 0.8))` (0.8 industrial safety factor)
   * - Snapped to the nearest standard GMAO cadence (`1S / 2S / 1M / 2M / 3M / 6M`).
   * - Also computes meter-based `empiricalMtbfHours` / `recommendedIntervalHours` when >= 2 positive counter deltas exist.
   *
   * When dates are absent or insufficient (`< 2` valid positive intervals), degrades safely to
   * `COUNT_FALLBACK` while preserving 100% backward compatibility for existing consumers and tests.
   */
  static detectPreventiveRecommendations(
    interventions: any[] = [],
    options: { windowDays?: number; minRecurrences?: number; referenceDate?: Date } = {}
  ): PreventiveRecommendationItem[] {
    const windowDays = options.windowDays ?? 90;
    const minRecurrences = Math.max(2, options.minRecurrences ?? 3);
    const refDate = options.referenceDate || new Date();
    const refUtcNoonMs = Date.UTC(
      refDate.getUTCFullYear(),
      refDate.getUTCMonth(),
      refDate.getUTCDate(),
      12,
      0,
      0
    );
    const cutoffMs = windowDays > 0 ? refUtcNoonMs - windowDays * 86_400_000 : -Infinity;

    type TargetKind = 'PDR' | 'COMPONENT' | 'PART' | 'ANOMALIE';
    interface Bucket {
      machine: string;
      targetKey: string;
      targetRef: string;
      targetLabel: string;
      targetKind: TargetKind;
      failureModeCode?: string;
      zone: string;
      typePanneCounts: Record<string, number>;
      anomalies: Record<string, number>;
      dates: string[];
      meterValues: number[];
      interventionIds: string[];
      count: number;
    }

    const buckets = new Map<string, Bucket>();

    for (const item of (interventions || []).filter(isOfficialIntervention)) {
      const mId = String(item.code_machine || item.id_machine_registered || item.machine || '').trim();
      if (!mId) continue;

      const ymd = normalizeDateToYMD(
        item.date_debut ||
          item.date_demande ||
          item.demande_date ||
          item.date_cloture ||
          item.date_fin ||
          item.date ||
          item.created_at
      );

      if (windowDays > 0 && ymd) {
        const itemMs = ymdToUtcNoonMs(ymd);
        if (Number.isFinite(itemMs) && itemMs < cutoffMs) {
          continue;
        }
      }

      // Resolve item-level target priority: PDR ref -> Component -> Part -> Anomalie
      const firstPiece =
        Array.isArray(item.pieces_utilisees) && item.pieces_utilisees.length > 0
          ? item.pieces_utilisees[0]
          : Array.isArray(item.pdr_utilisees) && item.pdr_utilisees.length > 0
          ? item.pdr_utilisees[0]
          : null;
      const pdrRef = String(item.pdr_ref || item.pdr || firstPiece?.ref || firstPiece?.reference || '').trim();
      const pdrLabel = String(item.pdr_designation || firstPiece?.designation || pdrRef).trim();
      const compId = String(item.id_composant || '').trim();
      const compName = String(item.nom_composant || compId).trim();
      const partId = String(item.id_part || '').trim();
      const partName = String(item.nom_part || partId).trim();
      const anom = String(item.anomalie || item.panne || 'inspection_generale').trim() || 'inspection_generale';

      let targetKind: TargetKind = 'ANOMALIE';
      let targetRef = anom;
      let targetLabel = anom.replace(/_/g, ' ');
      let targetKey = `ANOM:${anom.toUpperCase()}`;

      if (pdrRef) {
        targetKind = 'PDR';
        targetRef = pdrRef;
        targetLabel = pdrLabel && pdrLabel.toUpperCase() !== pdrRef.toUpperCase() ? `${pdrLabel} (${pdrRef})` : pdrRef;
        targetKey = `PDR:${pdrRef.toUpperCase()}`;
      } else if (compId || compName) {
        targetKind = 'COMPONENT';
        targetRef = compId || compName;
        targetLabel = compName || compId;
        targetKey = `COMP:${(compId || compName).toUpperCase()}`;
      } else if (partId || partName) {
        targetKind = 'PART';
        targetRef = partId || partName;
        targetLabel = partName || partId;
        targetKey = `PART:${(partId || partName).toUpperCase()}`;
      }

      const failureModeCode = normalizeIso14224Code(item.failure_mode_code) || undefined;
      const bucketKey = `${mId.toUpperCase()}::${targetKey}::${failureModeCode || ''}`;

      let bucket = buckets.get(bucketKey);
      if (!bucket) {
        bucket = {
          machine: mId,
          targetKey,
          targetRef,
          targetLabel,
          targetKind,
          ...(failureModeCode ? { failureModeCode } : {}),
          zone: String(item.zone || 'Atelier').trim() || 'Atelier',
          typePanneCounts: {},
          anomalies: {},
          dates: [],
          meterValues: [],
          interventionIds: [],
          count: 0,
        };
        buckets.set(bucketKey, bucket);
      }

      bucket.count += 1;
      const tp = String(item.type_panne || '').trim().toUpperCase();
      if (tp) bucket.typePanneCounts[tp] = (bucket.typePanneCounts[tp] || 0) + 1;
      bucket.anomalies[anom] = (bucket.anomalies[anom] || 0) + 1;
      if (ymd) bucket.dates.push(ymd);

      const rawMeter = Number(
        item.compteur_machine ?? item.compteur_panne ?? item.meter_value ?? item.compteur_actuel
      );
      if (Number.isFinite(rawMeter) && rawMeter > 0) {
        bucket.meterValues.push(rawMeter);
      }
      const intId = String(item.num_bt || item.id || '').trim();
      if (intId) bucket.interventionIds.push(intId);
    }

    return Array.from(buckets.values())
      .filter((b) => b.count >= minRecurrences)
      .map((data): PreventiveRecommendationItem => {
        const topAnomalie =
          Object.entries(data.anomalies).sort((a, b) => b[1] - a[1])[0]?.[0] ||
          'inspection_generale';
        const topTypePanne =
          Object.entries(data.typePanneCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
        const cleanLabel = topAnomalie.replace(/_/g, ' ');

        const mtbfCalendar = computeEmpiricalMtbfDays(data.dates);
        const mtbfMeter = computeEmpiricalMtbfHours(data.meterValues);

        const fallbackIntervalDays = data.count >= 5 ? 7 : 30;
        const calculationMode: 'EMPIRICAL_MTBF' | 'COUNT_FALLBACK' = mtbfCalendar
          ? 'EMPIRICAL_MTBF'
          : 'COUNT_FALLBACK';

        const recommendedIntervalDays = mtbfCalendar
          ? mtbfCalendar.recommendedIntervalDays
          : fallbackIntervalDays;
        const standardFreq = mtbfCalendar
          ? mtbfCalendar.standardFrequency
          : mapIntervalDaysToStandardFrequency(fallbackIntervalDays);

        const typeLabel =
          topTypePanne === 'E'
            ? 'contrôle électrique / serrage borniers'
            : topTypePanne === 'H'
            ? 'contrôle circuit hydraulique / étanchéité & pression'
            : topTypePanne === 'P'
            ? 'contrôle réseau pneumatique / FRL & électrovannes'
            : 'inspection mécanique ciblée / alignement & usure';

        const displayTarget = data.targetKind === 'ANOMALIE' ? cleanLabel : data.targetLabel;
        const modeTag = data.failureModeCode ? ` [${data.failureModeCode}]` : '';
        const meterSuffix = mtbfMeter
          ? ` · Compteur : ${mtbfMeter.recommendedIntervalHours}h (0.8 × ${mtbfMeter.empiricalMtbfHours}h)`
          : '';

        const mtbfFormula = mtbfCalendar
          ? `${displayTarget}${modeTag} — MTBF observé : ${mtbfCalendar.empiricalMtbfDays} j (${data.count} pannes) ➔ Proposition PM : tous les ${recommendedIntervalDays} j (0.8 × MTBF · ${standardFreq.code})${meterSuffix}`
          : `${displayTarget}${modeTag} — ${data.count} pannes récentes (dates insuffisantes pour MTBF) ➔ Proposition PM : tous les ${recommendedIntervalDays} j (${standardFreq.code})${meterSuffix}`;

        const actionTargetSuffix =
          data.targetKind === 'ANOMALIE'
            ? cleanLabel
            : `${displayTarget} — ${cleanLabel}`;

        const recommendedAction = `Planifier un ${typeLabel} (${actionTargetSuffix}) tous les ${recommendedIntervalDays} jours (${standardFreq.code} · ${standardFreq.label}) sur ${data.machine}.`;
        const recommendation = mtbfCalendar
          ? `Créer une inspection préventive (${standardFreq.label}) sur ${data.machine} : ${mtbfFormula}.`
          : `Créer une inspection préventive ciblée sur ${data.machine} suite à ${data.count} pannes récentes (${cleanLabel}) sur les ${windowDays} derniers jours.`;

        return {
          machine: data.machine,
          code_machine: data.machine,
          count: data.count,
          repetitionCount: data.count,
          anomalie: topAnomalie,
          zone: data.zone,
          targetLabel: displayTarget,
          targetRef: data.targetRef,
          targetKind: data.targetKind,
          ...(data.failureModeCode ? { failureModeCode: data.failureModeCode } : {}),
          empiricalMtbfDays: mtbfCalendar ? mtbfCalendar.empiricalMtbfDays : null,
          empiricalMtbfHours: mtbfMeter ? mtbfMeter.empiricalMtbfHours : null,
          validIntervalsCount: mtbfCalendar ? mtbfCalendar.validIntervalsCount : 0,
          recommendedIntervalDays,
          recommendedIntervalHours: mtbfMeter ? mtbfMeter.recommendedIntervalHours : null,
          recommendedFrequencyCode: standardFreq.code,
          recommendedFrequencyLabel: standardFreq.label,
          recommendedPlanFrequency: standardFreq.planFrequency,
          suggestedIntervalDays: recommendedIntervalDays,
          mtbfFormula,
          calculationMode,
          interventionIds: data.interventionIds,
          recommendedAction,
          recommendation,
        };
      })
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        if (a.recommendedIntervalDays !== b.recommendedIntervalDays) {
          return a.recommendedIntervalDays - b.recommendedIntervalDays;
        }
        return a.code_machine.localeCompare(b.code_machine);
      });
  }

  /**
   * Computes deterministic industrial TCO (Total Cost of Ownership) breakdown for a corrective intervention:
   * - `coutPdr`: Spare parts cost (explicit `cout_pdr`, `pieces_utilisees` × stock unit price, or single `pdr_ref`).
   * - `coutAtelier`: Workshop fabrication / external subcontracting cost (`cout_atelier`).
   * - `coutMainOeuvre`: Internal labor cost = `(repairMinutes / 60) × tauxHoraire`.
   * - `coutDirectMaintenance`: `coutPdr + coutAtelier + coutMainOeuvre` (Direct maintenance budget impact).
   * - `coutArretProduction`: Production loss cost = `(downtimeMinutes / 60) × coutArretHoraire` (0 when machine not stopped or rate not configured).
   * - `coutTotalTco`: `coutDirectMaintenance + coutArretProduction` (Full industrial TCO).
   */
  static computeInterventionCostBreakdown(
    item: any,
    context: InterventionCostContext = {}
  ): InterventionCostBreakdown {
    const defaultLaborRate =
      context.defaultLaborRate !== undefined && Number.isFinite(Number(context.defaultLaborRate))
        ? Math.max(0, Number(context.defaultLaborRate))
        : DEFAULT_LABOR_HOURLY_RATE;

    if (!item || typeof item !== 'object') {
      return {
        coutPdr: 0,
        coutAtelier: 0,
        tauxHoraire: defaultLaborRate,
        repairMinutes: 0,
        repairHours: 0,
        coutMainOeuvre: 0,
        coutDirectMaintenance: 0,
        coutArretHoraire: 0,
        downtimeMinutes: 0,
        downtimeHours: 0,
        coutArretProduction: 0,
        coutTotalTco: 0,
      };
    }

    const stockMap = context.stockMap;
    const resolveStockItem = (rawRef: unknown) => {
      const key = String(rawRef || '').trim().toUpperCase();
      if (!key || !stockMap) return undefined;
      return stockMap.get(key);
    };

    // 1. PDR cost
    let coutPdr = 0;
    const explicitPdr = Number(item.cout_pdr ?? item.pdr_cost);
    if (Number.isFinite(explicitPdr) && explicitPdr > 0) {
      coutPdr = explicitPdr;
    } else {
      const pieces = Array.isArray(item.pieces_utilisees) && item.pieces_utilisees.length > 0
        ? item.pieces_utilisees
        : Array.isArray(item.pdr_utilisees) && item.pdr_utilisees.length > 0
        ? item.pdr_utilisees
        : [];
      if (pieces.length > 0) {
        for (const piece of pieces) {
          const stockItem = resolveStockItem(piece?.ref || piece?.reference || piece?.code);
          const unitPrice =
            Number(piece?.prix_unitaire) ||
            Number(piece?.prix) ||
            Number(stockItem?.prixUnitaire) ||
            Number(stockItem?.prix_unitaire) ||
            Number(stockItem?.prix_achat_ht) ||
            Number(stockItem?.prix) ||
            0;
          const qty = Math.max(0, Number(piece?.quantite ?? piece?.qty ?? 0) || 0);
          coutPdr += unitPrice * qty;
        }
      } else {
        const pdrKey = String(item.pdr_ref || item.pdr || '').trim();
        if (pdrKey) {
          const stockItem = resolveStockItem(pdrKey);
          const unitPrice =
            Number(item.pdr_prix) ||
            Number(stockItem?.prixUnitaire) ||
            Number(stockItem?.prix_unitaire) ||
            Number(stockItem?.prix_achat_ht) ||
            Number(stockItem?.prix) ||
            0;
          const qty = Math.max(0, Number(item.pdr_quantite ?? item.quantite ?? 1) || 0);
          coutPdr = unitPrice * qty;
        }
      }
    }

    // 2. Workshop / subcontracting cost
    const coutAtelier = Math.max(0, Number(item.cout_atelier) || 0);

    // 3. Repair duration & internal labor cost
    const repairMinutes = Math.max(
      0,
      Number(item.temps_intervention_mins) ||
        Number(item.temps_minutes) ||
        Number(item.dureeMinutes) ||
        this.timeStringToMinutes(item.temps_intervention_calc || item.temps_intervention) ||
        0
    );
    const repairHours = repairMinutes / 60;

    const resolvedTech =
      context.technician ??
      (context.technicianMap
        ? context.technicianMap.get(String(item.technicien_matricule || '').trim().toUpperCase()) ||
          context.technicianMap.get(String(item.intervenant || '').trim().toUpperCase())
        : undefined);

    const rawLaborRate =
      item.taux_horaire !== undefined && item.taux_horaire !== null && item.taux_horaire !== ''
        ? Number(item.taux_horaire)
        : resolvedTech?.taux_horaire !== undefined && resolvedTech?.taux_horaire !== null
        ? Number(resolvedTech.taux_horaire)
        : defaultLaborRate;
    const tauxHoraire = Number.isFinite(rawLaborRate) && rawLaborRate >= 0 ? rawLaborRate : defaultLaborRate;

    const explicitLabor = Number(item.cout_main_oeuvre);
    const coutMainOeuvre =
      item.cout_main_oeuvre !== undefined &&
      item.cout_main_oeuvre !== null &&
      Number.isFinite(explicitLabor) &&
      explicitLabor >= 0
        ? explicitLabor
        : repairHours * tauxHoraire;

    // 4. Production downtime loss cost (never fabricated if machine hourly loss rate is not set)
    const downtimeMinutes = this.resolveDowntimeMinutes(item);
    const downtimeHours = downtimeMinutes / 60;

    const resolvedMachine =
      context.machine ??
      (context.machineMap
        ? context.machineMap.get(
            String(item.code_machine || item.id_machine_registered || item.id_machine || '')
              .trim()
              .toUpperCase()
          )
        : undefined);

    const rawDowntimeRate =
      item.cout_arret_horaire !== undefined &&
      item.cout_arret_horaire !== null &&
      item.cout_arret_horaire !== ''
        ? Number(item.cout_arret_horaire)
        : resolvedMachine?.cout_arret_horaire !== undefined &&
          resolvedMachine?.cout_arret_horaire !== null
        ? Number(resolvedMachine.cout_arret_horaire)
        : 0;
    const coutArretHoraire = Number.isFinite(rawDowntimeRate) && rawDowntimeRate > 0 ? rawDowntimeRate : 0;

    const explicitDowntimeLoss = Number(item.cout_arret_production);
    const coutArretProduction =
      item.cout_arret_production !== undefined &&
      item.cout_arret_production !== null &&
      Number.isFinite(explicitDowntimeLoss) &&
      explicitDowntimeLoss >= 0
        ? explicitDowntimeLoss
        : downtimeHours * coutArretHoraire;

    const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;
    const rPdr = round2(coutPdr);
    const rAtelier = round2(coutAtelier);
    const rLabor = round2(coutMainOeuvre);
    const rDirect = round2(rPdr + rAtelier + rLabor);
    const rDowntimeLoss = round2(coutArretProduction);
    const rTotalTco = round2(rDirect + rDowntimeLoss);

    return {
      coutPdr: rPdr,
      coutAtelier: rAtelier,
      tauxHoraire: round2(tauxHoraire),
      repairMinutes,
      repairHours: round2(repairHours),
      coutMainOeuvre: rLabor,
      coutDirectMaintenance: rDirect,
      coutArretHoraire: round2(coutArretHoraire),
      downtimeMinutes,
      downtimeHours: round2(downtimeHours),
      coutArretProduction: rDowntimeLoss,
      coutTotalTco: rTotalTco,
    };
  }

  /**
   * 3D Industrial Pareto Engine: ranks buckets (`anomalie`, `code_machine`, `type_panne`, etc.)
   * by Frequency (`COUNT`), Machine Stoppage (`DOWNTIME` minutes), or Total Cost (`COST` TCO).
   * Preserves all 3 metrics on every row for cross-dimensional decision-making.
   */
  static compute3DPareto(
    interventions: any[] = [],
    groupField: 'anomalie' | 'code_machine' | string,
    dimension: ParetoDimension = 'COUNT',
    context: InterventionCostContext & { limit?: number } = {}
  ): Pareto3DItem[] {
    const valid = (interventions || []).filter(isOfficialIntervention);
    if (valid.length === 0) return [];

    const buckets = new Map<
      string,
      {
        name: string;
        count: number;
        downtimeMinutes: number;
        repairMinutes: number;
        coutPdr: number;
        coutAtelier: number;
        coutMainOeuvre: number;
        directCost: number;
        downtimeCost: number;
        totalCost: number;
      }
    >();

    for (const item of valid) {
      const rawKey =
        groupField === 'code_machine'
          ? item.code_machine || item.id_machine_registered || item.machine || 'Non spécifié'
          : groupField === 'anomalie'
          ? item.anomalie || item.panne || 'Non spécifié'
          : item[groupField] || 'AUTRE';
      const key = String(rawKey).trim() || 'Non spécifié';

      const cost = this.computeInterventionCostBreakdown(item, context);
      const prev = buckets.get(key);
      if (prev) {
        prev.count += 1;
        prev.downtimeMinutes += cost.downtimeMinutes;
        prev.repairMinutes += cost.repairMinutes;
        prev.coutPdr += cost.coutPdr;
        prev.coutAtelier += cost.coutAtelier;
        prev.coutMainOeuvre += cost.coutMainOeuvre;
        prev.directCost += cost.coutDirectMaintenance;
        prev.downtimeCost += cost.coutArretProduction;
        prev.totalCost += cost.coutTotalTco;
      } else {
        buckets.set(key, {
          name: key,
          count: 1,
          downtimeMinutes: cost.downtimeMinutes,
          repairMinutes: cost.repairMinutes,
          coutPdr: cost.coutPdr,
          coutAtelier: cost.coutAtelier,
          coutMainOeuvre: cost.coutMainOeuvre,
          directCost: cost.coutDirectMaintenance,
          downtimeCost: cost.coutArretProduction,
          totalCost: cost.coutTotalTco,
        });
      }
    }

    const extractMetric = (b: {
      count: number;
      downtimeMinutes: number;
      totalCost: number;
    }): number => {
      if (dimension === 'DOWNTIME') return b.downtimeMinutes;
      if (dimension === 'COST') return b.totalCost;
      return b.count;
    };

    const sorted = Array.from(buckets.values()).sort((a, b) => {
      const diff = extractMetric(b) - extractMetric(a);
      if (diff !== 0) return diff;
      if (b.count !== a.count) return b.count - a.count;
      return a.name.localeCompare(b.name);
    });

    const grandTotalMetric = sorted.reduce((sum, b) => sum + extractMetric(b), 0);
    const limit = context.limit ?? 10;
    const round1 = (v: number) => Math.round((Number(v) || 0) * 10) / 10;
    const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

    let runningMetric = 0;
    return sorted.slice(0, limit).map((b) => {
      const metricValue = round2(extractMetric(b));
      const priorCumPct = grandTotalMetric > 0 ? (runningMetric / grandTotalMetric) * 100 : 0;
      runningMetric += extractMetric(b);
      const percentage = grandTotalMetric > 0 ? (extractMetric(b) / grandTotalMetric) * 100 : 0;
      const cumulativePercentage =
        grandTotalMetric > 0 ? (runningMetric / grandTotalMetric) * 100 : 0;

      return {
        name: b.name,
        count: b.count,
        downtimeMinutes: Math.round(b.downtimeMinutes),
        repairMinutes: Math.round(b.repairMinutes),
        coutPdr: round2(b.coutPdr),
        coutAtelier: round2(b.coutAtelier),
        coutMainOeuvre: round2(b.coutMainOeuvre),
        directCost: round2(b.directCost),
        downtimeCost: round2(b.downtimeCost),
        totalCost: round2(b.totalCost),
        metricValue,
        percentage: round1(percentage),
        cumulativePercentage: round1(cumulativePercentage),
        // Standard ABC / 80-20 zone A: belongs to vital few if it contributes before hitting 80% threshold
        isPareto80: metricValue > 0 && priorCumPct < 80,
      };
    });
  }

  /**
   * Computes the ISO 14224 Root Cause Pareto strictly on official interventions.
   * Uncoded legacy records (missing `failure_cause_code`) are counted separately in `uncodedCount`
   * so they never dilute or distort the coded cause percentages.
   */
  static computeIso14224RootCausePareto(
    interventions: any[] = [],
    options: {
      customCodes?: Iso14224CustomCodesStore | null;
      limit?: number;
      metric?: 'COUNT' | 'DOWNTIME';
    } = {}
  ): Iso14224RootCauseParetoResult {
    const official = (interventions || []).filter((item) => isOfficialIntervention(item));
    const totalOfficialCount = official.length;
    const { causes } = getMergedIso14224Catalog(options.customCodes);
    const labelByCode = new Map<string, string>(causes.map((c) => [c.code, c.label]));

    const buckets = new Map<
      string,
      { code: string; label: string; count: number; downtimeMinutes: number }
    >();

    let codedCount = 0;
    let uncodedCount = 0;
    let totalCodedDowntimeMinutes = 0;

    for (const item of official) {
      const code = normalizeIso14224Code(item?.failure_cause_code);
      if (!code) {
        uncodedCount += 1;
        continue;
      }
      codedCount += 1;
      const downtimeMins = CorrectiveCalculationService.resolveDowntimeMinutes(item);
      totalCodedDowntimeMinutes += downtimeMins;

      const label = labelByCode.get(code) || String(item?.cause_racine || code).trim() || code;
      const existing = buckets.get(code);
      if (existing) {
        existing.count += 1;
        existing.downtimeMinutes += downtimeMins;
      } else {
        buckets.set(code, {
          code,
          label,
          count: 1,
          downtimeMinutes: downtimeMins,
        });
      }
    }

    const metric = options.metric || 'COUNT';
    const extractMetric = (b: { count: number; downtimeMinutes: number }) =>
      metric === 'DOWNTIME' ? b.downtimeMinutes : b.count;

    const sorted = Array.from(buckets.values()).sort((a, b) => {
      const diff = extractMetric(b) - extractMetric(a);
      if (diff !== 0) return diff;
      if (b.count !== a.count) return b.count - a.count;
      if (b.downtimeMinutes !== a.downtimeMinutes) return b.downtimeMinutes - a.downtimeMinutes;
      return a.code.localeCompare(b.code);
    });

    const grandTotalMetric = sorted.reduce((sum, b) => sum + extractMetric(b), 0);
    const limit = options.limit ?? 12;
    const round1 = (v: number) => Math.round((Number(v) || 0) * 10) / 10;

    let runningMetric = 0;
    const items: Iso14224RootCauseParetoItem[] = sorted.slice(0, limit).map((b) => {
      const metricVal = extractMetric(b);
      const priorCumPct = grandTotalMetric > 0 ? (runningMetric / grandTotalMetric) * 100 : 0;
      runningMetric += metricVal;
      const percentage = grandTotalMetric > 0 ? (metricVal / grandTotalMetric) * 100 : 0;
      const cumulativePercentage =
        grandTotalMetric > 0 ? (runningMetric / grandTotalMetric) * 100 : 0;
      const roundedDowntime = Math.round(b.downtimeMinutes);

      return {
        code: b.code,
        label: b.label,
        count: b.count,
        downtimeMinutes: roundedDowntime,
        downtimeHours: round1(roundedDowntime / 60),
        percentage: round1(percentage),
        cumulativePercentage: round1(cumulativePercentage),
        isPareto80: metricVal > 0 && priorCumPct < 80,
      };
    });

    const coveragePct =
      totalOfficialCount > 0 ? round1((codedCount / totalOfficialCount) * 100) : 0;

    return {
      items,
      codedCount,
      uncodedCount,
      totalOfficialCount,
      coveragePct,
      totalCodedDowntimeMinutes: Math.round(totalCodedDowntimeMinutes),
    };
  }
}

export const DEFAULT_LABOR_HOURLY_RATE = 35;

export type ParetoDimension = 'COUNT' | 'DOWNTIME' | 'COST';

export interface InterventionCostContext {
  stockMap?: Map<string, any>;
  machineMap?: Map<string, any>;
  technicianMap?: Map<string, any>;
  machine?: any;
  technician?: any;
  defaultLaborRate?: number;
}

export interface InterventionCostBreakdown {
  coutPdr: number;
  coutAtelier: number;
  tauxHoraire: number;
  repairMinutes: number;
  repairHours: number;
  coutMainOeuvre: number;
  coutDirectMaintenance: number;
  coutArretHoraire: number;
  downtimeMinutes: number;
  downtimeHours: number;
  coutArretProduction: number;
  coutTotalTco: number;
}

export interface Pareto3DItem {
  name: string;
  count: number;
  downtimeMinutes: number;
  repairMinutes: number;
  coutPdr: number;
  coutAtelier: number;
  coutMainOeuvre: number;
  directCost: number;
  downtimeCost: number;
  totalCost: number;
  metricValue: number;
  percentage: number;
  cumulativePercentage: number;
  isPareto80: boolean;
}

export interface Iso14224RootCauseParetoItem {
  code: string;
  label: string;
  count: number;
  downtimeMinutes: number;
  downtimeHours: number;
  percentage: number;
  cumulativePercentage: number;
  isPareto80: boolean;
}

export interface Iso14224RootCauseParetoResult {
  items: Iso14224RootCauseParetoItem[];
  codedCount: number;
  uncodedCount: number;
  totalOfficialCount: number;
  coveragePct: number;
  totalCodedDowntimeMinutes: number;
}

export type StandardPmFrequencyCode = '1S' | '2S' | '1M' | '2M' | '3M' | '6M';

export interface StandardPmFrequencySpec {
  code: StandardPmFrequencyCode;
  label: string;
  planFrequency: string;
  nominalDays: number;
}

export interface EmpiricalMtbfResult {
  empiricalMtbfDays: number;
  validIntervalsCount: number;
  recommendedIntervalDays: number;
  standardFrequency: StandardPmFrequencySpec;
}

export interface PreventiveRecommendationItem {
  machine: string;
  code_machine: string;
  count: number;
  repetitionCount: number;
  anomalie: string;
  zone: string;
  targetLabel: string;
  targetRef: string;
  targetKind: 'PDR' | 'COMPONENT' | 'PART' | 'ANOMALIE';
  failureModeCode?: string;
  empiricalMtbfDays: number | null;
  empiricalMtbfHours: number | null;
  validIntervalsCount: number;
  recommendedIntervalDays: number;
  recommendedIntervalHours: number | null;
  recommendedFrequencyCode: StandardPmFrequencyCode;
  recommendedFrequencyLabel: string;
  recommendedPlanFrequency: string;
  suggestedIntervalDays: number;
  mtbfFormula: string;
  calculationMode: 'EMPIRICAL_MTBF' | 'COUNT_FALLBACK';
  interventionIds: string[];
  recommendedAction: string;
  recommendation: string;
}

function ymdToUtcNoonMs(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return Number.NaN;
  return Date.UTC(y, m - 1, d, 12, 0, 0);
}

/**
 * Maps a raw recommended interval in days to the nearest standard GMAO preventive cadence.
 */
export function mapIntervalDaysToStandardFrequency(intervalDays: number): StandardPmFrequencySpec {
  const safeDays = Math.max(7, Math.round(Number(intervalDays) || 7));
  if (safeDays <= 10) {
    return { code: '1S', label: 'Hebdomadaire', planFrequency: 'Hebdo', nominalDays: 7 };
  }
  if (safeDays <= 22) {
    return { code: '2S', label: 'Bimensuel', planFrequency: 'Bimensuel', nominalDays: 14 };
  }
  if (safeDays <= 45) {
    return { code: '1M', label: 'Mensuel', planFrequency: 'Mensuel', nominalDays: 30 };
  }
  if (safeDays <= 75) {
    return { code: '2M', label: 'Bimestriel', planFrequency: 'Bimestriel', nominalDays: 60 };
  }
  if (safeDays <= 135) {
    return { code: '3M', label: 'Trimestriel', planFrequency: 'Trimestriel', nominalDays: 90 };
  }
  return { code: '6M', label: 'Semestriel', planFrequency: 'Semestriel', nominalDays: 180 };
}

/**
 * Pure chronological empirical calendar MTBF calculator (Wave 4.1).
 * Sorts valid dates ascending, ignores same-day duplicates (`Δt <= 0`), and requires
 * at least 2 strictly positive intervals (`>= 3` distinct failure dates).
 * Applies the 0.8 industrial safety factor with a 7-day minimum floor.
 */
export function computeEmpiricalMtbfDays(
  dates: Array<string | null | undefined>
): EmpiricalMtbfResult | null {
  const timestamps = (dates || [])
    .map((raw) => normalizeDateToYMD(String(raw || '')))
    .filter((ymd): ymd is string => Boolean(ymd))
    .map((ymd) => ymdToUtcNoonMs(ymd))
    .filter((ms) => Number.isFinite(ms))
    .sort((a, b) => a - b);

  if (timestamps.length < 3) return null;

  const positiveDeltasDays: number[] = [];
  for (let i = 1; i < timestamps.length; i++) {
    const deltaDays = Math.round((timestamps[i] - timestamps[i - 1]) / 86_400_000);
    if (deltaDays > 0) {
      positiveDeltasDays.push(deltaDays);
    }
  }

  if (positiveDeltasDays.length < 2) return null;

  const meanDelta =
    positiveDeltasDays.reduce((sum, d) => sum + d, 0) / positiveDeltasDays.length;
  const empiricalMtbfDays = Math.max(1, Math.round(meanDelta));
  const recommendedIntervalDays = Math.max(7, Math.round(empiricalMtbfDays * 0.8));

  return {
    empiricalMtbfDays,
    validIntervalsCount: positiveDeltasDays.length,
    recommendedIntervalDays,
    standardFrequency: mapIntervalDaysToStandardFrequency(recommendedIntervalDays),
  };
}

/**
 * Pure chronological meter-based MTBF calculator (Wave 4.1 optional meter extension).
 * Requires at least 2 strictly positive counter deltas (`Δh > 0`).
 */
export function computeEmpiricalMtbfHours(
  meterReadings: Array<number | string | null | undefined>
): { empiricalMtbfHours: number; recommendedIntervalHours: number; validIntervalsCount: number } | null {
  const sorted = (meterReadings || [])
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);

  if (sorted.length < 3) return null;

  const deltas: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const delta = sorted[i] - sorted[i - 1];
    if (delta > 0) deltas.push(delta);
  }

  if (deltas.length < 2) return null;

  const meanDelta = deltas.reduce((sum, d) => sum + d, 0) / deltas.length;
  const empiricalMtbfHours = Math.max(1, Math.round(meanDelta));
  const recommendedIntervalHours = Math.max(10, Math.round(empiricalMtbfHours * 0.8));

  return {
    empiricalMtbfHours,
    recommendedIntervalHours,
    validIntervalsCount: deltas.length,
  };
}

export default CorrectiveCalculationService;
