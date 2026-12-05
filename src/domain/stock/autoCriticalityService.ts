import {
  CorrectiveCalculationService,
  isMachineStoppageFlag,
} from '../corrective/services/CorrectiveCalculationService';
import { normalizeDateToYMD } from '../../utils/datePeriodUtils';
import type { IStockItem } from '../../types/domain';
import type { CorrectiveInterventionItem } from '../../types/store';

export type AutoCriticalityTriggerReason = 'STOPPAGE_COUNT' | 'CUMULATIVE_DOWNTIME';

export interface AutoCriticalityProposal {
  stockItemId: string | number;
  ref: string;
  designation: string;
  currentCriticality: 'B' | 'C';
  proposedCriticality: 'A';
  stoppageCount: number;
  totalDowntimeMinutes: number;
  totalDowntimeHours: number;
  affectedMachines: string[];
  interventionIds: string[];
  triggerReasons: AutoCriticalityTriggerReason[];
  justification: string;
  latestIncidentDate?: string;
}

export interface AutoCriticalityOptions {
  /** Rolling lookback window in calendar days (default 365 = 12 months; <= 0 scans all history) */
  windowDays?: number;
  /** Minimum critical machine stoppages required to propose Class A (default 2) */
  minStoppages?: number;
  /** Minimum cumulative machine downtime in minutes required to propose Class A (default 240 = 4h) */
  minDowntimeMinutes?: number;
  /** Anchor reference date for deterministic calculation (default now) */
  referenceDate?: Date;
}

const UNAPPROVED_VALIDATION_STATUSES = new Set([
  'PENDING_VALIDATION',
  'NEEDS_CLARIFICATION',
  'REJECTED',
]);

function isOfficialForCriticality(item: Partial<CorrectiveInterventionItem> | null | undefined): boolean {
  if (!item || typeof item !== 'object') return false;
  const valStatus = String(item.validation_status || '').trim().toUpperCase();
  const wfStatus = String(item.statut || item.etat || '').trim().toUpperCase();
  if (UNAPPROVED_VALIDATION_STATUSES.has(valStatus)) return false;
  if (
    wfStatus === 'EN_ATTENTE_VALIDATION' ||
    wfStatus === 'ANNULE' ||
    wfStatus === 'CANCELLED' ||
    wfStatus === 'REJECTED'
  ) {
    return false;
  }
  return true;
}

function isArchivedStockItem(item: Partial<IStockItem> | null | undefined): boolean {
  if (!item || typeof item !== 'object') return false;
  const rec = item as Record<string, unknown>;
  const statusUpper = String(rec.statut || rec.status || '').trim().toUpperCase();
  return (
    rec.is_active === false ||
    rec.actif === false ||
    rec.archived === true ||
    statusUpper === 'ARCHIVE' ||
    statusUpper === 'ARCHIVEE' ||
    statusUpper === 'ARCHIVED'
  );
}

function normalizeCurrentCriticality(raw: unknown): 'A' | 'B' | 'C' {
  const clean = String(raw || 'B').trim().toUpperCase();
  if (clean === 'A' || clean === 'HAUTE' || clean === 'CRITIQUE' || clean === 'VITAL') {
    return 'A';
  }
  if (clean === 'C' || clean === 'BASSE' || clean === 'FAIBLE' || clean === 'STANDARD') {
    return 'C';
  }
  return 'B';
}

function extractReferencedPartKeys(item: Partial<CorrectiveInterventionItem>): string[] {
  const keys = new Set<string>();
  const pushKey = (raw: unknown) => {
    const clean = String(raw || '').trim().toUpperCase();
    if (clean) keys.add(clean);
  };

  const rec = item as Record<string, unknown>;
  pushKey(rec.pdr_ref);
  pushKey(rec.pdr);

  const piecesArrays = [rec.pieces_utilisees, rec.pdr_utilisees];
  for (const arr of piecesArrays) {
    if (!Array.isArray(arr)) continue;
    for (const piece of arr) {
      if (!piece || typeof piece !== 'object') continue;
      const p = piece as Record<string, unknown>;
      pushKey(p.ref ?? p.reference ?? p.code ?? p.pdr_ref);
    }
  }

  return Array.from(keys);
}

function resolveIncidentDateYmd(item: Partial<CorrectiveInterventionItem>): string {
  const rec = item as Record<string, unknown>;
  return (
    normalizeDateToYMD(
      String(
        rec.date_debut ||
          rec.date_demande ||
          rec.demande_date ||
          rec.date_cloture ||
          rec.date_fin ||
          rec.date ||
          rec.created_at ||
          ''
      )
    ) || ''
  );
}

function ymdToUtcNoonMs(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return Number.NaN;
  return Date.UTC(y, m - 1, d, 12, 0, 0);
}

/**
 * Pure domain engine (Wave 4.2 — Auto-Criticality Proposals ABC).
 *
 * Analyzes official corrective machine stoppages joined with `rawStock` over a rolling
 * 12-month horizon and proposes upgrading Class B/C parts to Class A when stoppage
 * frequency (`>= 2`) or cumulative downtime (`>= 4h`) breaches the critical threshold.
 *
 * Strictly read-only: never mutates `rawStock`. Explicit human approval + `AUDIT_EVENTS`
 * logging is required to apply any proposal.
 */
export function computeAutoCriticalityProposals(
  interventions: Array<Partial<CorrectiveInterventionItem>> = [],
  stockItems: Array<Partial<IStockItem>> = [],
  options: AutoCriticalityOptions = {}
): AutoCriticalityProposal[] {
  const windowDays = options.windowDays ?? 365;
  const minStoppages = Math.max(1, options.minStoppages ?? 2);
  const minDowntimeMinutes = Math.max(1, options.minDowntimeMinutes ?? 240);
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

  // Index eligible B/C non-archived stock articles by canonical uppercase key
  const stockByKey = new Map<string, IStockItem>();
  for (const rawItem of stockItems || []) {
    if (!rawItem || typeof rawItem !== 'object' || isArchivedStockItem(rawItem)) continue;
    const currentCrit = normalizeCurrentCriticality(rawItem.criticite);
    if (currentCrit === 'A') continue;

    const item = rawItem as IStockItem;
    const refKey = String(item.ref || '').trim().toUpperCase();
    const idDesigKey = String(item.id_designation || '').trim().toUpperCase();
    if (refKey) stockByKey.set(refKey, item);
    if (idDesigKey && !stockByKey.has(idDesigKey)) stockByKey.set(idDesigKey, item);
  }

  if (stockByKey.size === 0) return [];

  const statsByRef = new Map<
    string,
    {
      stockItem: IStockItem;
      currentCriticality: 'B' | 'C';
      stoppageCount: number;
      totalDowntimeMinutes: number;
      machines: Set<string>;
      interventionIds: Set<string>;
      latestIncidentDate: string;
    }
  >();

  for (const intervention of interventions || []) {
    if (!isOfficialForCriticality(intervention)) continue;
    if (!isMachineStoppageFlag(intervention)) continue;

    const ymd = resolveIncidentDateYmd(intervention);
    if (windowDays > 0 && ymd) {
      const incidentMs = ymdToUtcNoonMs(ymd);
      if (Number.isFinite(incidentMs) && incidentMs < cutoffMs) {
        continue;
      }
    }

    const partKeys = extractReferencedPartKeys(intervention);
    if (partKeys.length === 0) continue;

    const downtimeMinutes = CorrectiveCalculationService.resolveDowntimeMinutes(intervention);
    const machineCode = String(
      intervention.code_machine || intervention.id_machine_registered || intervention.machine || ''
    )
      .trim()
      .toUpperCase();
    const interventionId = String(intervention.num_bt || intervention.id || '').trim();

    // Deduplicate stock articles referenced multiple times inside the same BT
    const matchedCanonicalRefs = new Set<string>();
    for (const partKey of partKeys) {
      const matchedStock = stockByKey.get(partKey);
      if (!matchedStock) continue;
      const canonicalRef = String(matchedStock.ref || partKey).trim().toUpperCase();
      if (matchedCanonicalRefs.has(canonicalRef)) continue;
      matchedCanonicalRefs.add(canonicalRef);

      const currentCriticality = normalizeCurrentCriticality(matchedStock.criticite) as 'B' | 'C';
      const existing = statsByRef.get(canonicalRef);
      if (existing) {
        existing.stoppageCount += 1;
        existing.totalDowntimeMinutes += downtimeMinutes;
        if (machineCode) existing.machines.add(machineCode);
        if (interventionId) existing.interventionIds.add(interventionId);
        if (ymd && (!existing.latestIncidentDate || ymd > existing.latestIncidentDate)) {
          existing.latestIncidentDate = ymd;
        }
      } else {
        statsByRef.set(canonicalRef, {
          stockItem: matchedStock,
          currentCriticality,
          stoppageCount: 1,
          totalDowntimeMinutes: downtimeMinutes,
          machines: new Set(machineCode ? [machineCode] : []),
          interventionIds: new Set(interventionId ? [interventionId] : []),
          latestIncidentDate: ymd,
        });
      }
    }
  }

  const proposals: AutoCriticalityProposal[] = [];

  for (const entry of statsByRef.values()) {
    const triggerReasons: AutoCriticalityTriggerReason[] = [];
    if (entry.stoppageCount >= minStoppages) {
      triggerReasons.push('STOPPAGE_COUNT');
    }
    if (entry.totalDowntimeMinutes >= minDowntimeMinutes) {
      triggerReasons.push('CUMULATIVE_DOWNTIME');
    }
    if (triggerReasons.length === 0) continue;

    const totalDowntimeMinutes = Math.round(entry.totalDowntimeMinutes);
    const totalDowntimeHours = Math.round((totalDowntimeMinutes / 60) * 10) / 10;
    const affectedMachines = Array.from(entry.machines).sort((a, b) => a.localeCompare(b));
    const interventionIds = Array.from(entry.interventionIds).sort((a, b) => a.localeCompare(b));
    const horizonText = windowDays > 0 ? `${Math.round(windowDays / 30)} mois` : 'historique complet';
    const machinesText =
      affectedMachines.length > 0 ? ` (${affectedMachines.join(', ')})` : '';

    const justification = `${entry.stoppageCount} arrêt${entry.stoppageCount > 1 ? 's' : ''} machine critique${entry.stoppageCount > 1 ? 's' : ''} · ${totalDowntimeHours}h d'arrêt cumulé sur ${horizonText}${machinesText} — Passage recommandé Classe ${entry.currentCriticality} ➔ Classe A.`;

    proposals.push({
      stockItemId: entry.stockItem.id ?? entry.stockItem.ref,
      ref: String(entry.stockItem.ref || '').trim(),
      designation: String(entry.stockItem.designation || entry.stockItem.ref || '').trim(),
      currentCriticality: entry.currentCriticality,
      proposedCriticality: 'A',
      stoppageCount: entry.stoppageCount,
      totalDowntimeMinutes,
      totalDowntimeHours,
      affectedMachines,
      interventionIds,
      triggerReasons,
      justification,
      ...(entry.latestIncidentDate ? { latestIncidentDate: entry.latestIncidentDate } : {}),
    });
  }

  return proposals.sort((a, b) => {
    if (b.totalDowntimeMinutes !== a.totalDowntimeMinutes) {
      return b.totalDowntimeMinutes - a.totalDowntimeMinutes;
    }
    if (b.stoppageCount !== a.stoppageCount) {
      return b.stoppageCount - a.stoppageCount;
    }
    return a.ref.localeCompare(b.ref);
  });
}

/**
 * Pure helper that builds an immutable criticality-only update payload without touching
 * `stockInitial`, `entrees`, `sorties`, or `stockActuel`.
 */
export function buildCriticalityUpgradePatch(
  stockItem: IStockItem,
  proposal: AutoCriticalityProposal
): {
  updatedItem: IStockItem;
  auditBefore: { ref: string; criticite: string };
  auditAfter: { ref: string; criticite: 'A' };
} {
  const previousCriticality = String(stockItem.criticite || proposal.currentCriticality || 'B')
    .trim()
    .toUpperCase();

  return {
    updatedItem: {
      ...stockItem,
      criticite: 'A',
    },
    auditBefore: {
      ref: stockItem.ref,
      criticite: previousCriticality,
    },
    auditAfter: {
      ref: stockItem.ref,
      criticite: 'A',
    },
  };
}
