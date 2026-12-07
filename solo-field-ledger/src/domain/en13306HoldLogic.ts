import {
  CriticalityClass,
  EngineeringRecord,
  HoldReasonCode,
  InterventionSubOrder,
  Machine,
  RecordStatus,
  SubOrderStatus,
  WorkshopOperationType,
} from './types';
import { formatMinutesToDuration, parseDurationToMinutes } from './ledgerLogic';

export interface HoldReasonMeta {
  code: HoldReasonCode;
  docPrefix: 'PR' | 'BR' | 'SORT-EXT';
  label: string;
  shortLabel: string;
  standardRef: string;
  responsibilityOwner: string;
  recommendedRecordStatus: RecordStatus;
  delayBucket: 'logistic' | 'internal_workshop' | 'external_subcontract';
  description: string;
}

export const EN13306_HOLD_REASONS: Record<HoldReasonCode, HoldReasonMeta> = {
  'HOLD-PDR': {
    code: 'HOLD-PDR',
    docPrefix: 'PR',
    label: 'Rupture Stock / Achat Pièce (HOLD-PDR)',
    shortLabel: 'Attente Pièce (PR)',
    standardRef: 'EN 13306 · MLD',
    responsibilityOwner: 'Magasin & Achats',
    recommendedRecordStatus: 'En attente pièce',
    delayBucket: 'logistic',
    description:
      'Pièce ou composant absent du magasin. Génère une demande d’achat (PR/BES) et suspend le compteur MTTR au profit du délai logistique (MLD).',
  },
  'HOLD-INT-WS': {
    code: 'HOLD-INT-WS',
    docPrefix: 'BR',
    label: 'Atelier Interne : Usinage / Soudure (HOLD-INT-WS)',
    shortLabel: 'Atelier Interne (BR)',
    standardRef: 'EN 13306 · Atelier',
    responsibilityOwner: 'Atelier Mécanique Interne',
    recommendedRecordStatus: 'Attente atelier interne',
    delayBucket: 'internal_workshop',
    description:
      'Envoi vers atelier interne (tournage, fraisage, soudure, fabrication). Ouvre un ordre enfant BR (Bon de Réparation / Fabrication).',
  },
  'HOLD-EXT-SUB': {
    code: 'HOLD-EXT-SUB',
    docPrefix: 'SORT-EXT',
    label: 'Sous-traitance Externe / Bobinage (HOLD-EXT-SUB)',
    shortLabel: 'Externe / Bobinage',
    standardRef: 'ISO 55000 · Gate Pass',
    responsibilityOwner: 'Prestataire Externe',
    recommendedRecordStatus: 'Réparation externe',
    delayBucket: 'external_subcontract',
    description:
      'Sortie d’un organe vers un prestataire (bobinage moteur, révision pompe). Émet un Bon de Sortie Externe (SORT-EXT) avec N° série et contrôle réception QC.',
  },
};

export const SUB_ORDER_STATUS_META: Record<
  SubOrderStatus,
  { label: string; shortLabel: string; badgeClass: string; isTerminal: boolean }
> = {
  OPEN: {
    label: 'Ouvert / Émis',
    shortLabel: 'Ouvert',
    badgeClass: 'bg-sky-50 text-[#0369A1] border-sky-200',
    isTerminal: false,
  },
  IN_PROGRESS: {
    label: 'En cours / En réparation externe',
    shortLabel: 'En cours',
    badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200',
    isTerminal: false,
  },
  QC_PENDING: {
    label: 'Réceptionné — Contrôle Qualité requis',
    shortLabel: 'Contrôle QC',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    isTerminal: false,
  },
  CLOSED_OK: {
    label: 'Clôturé Conforme (QC Validé)',
    shortLabel: 'Clôturé OK',
    badgeClass: 'bg-emerald-50 text-[#047857] border-emerald-200',
    isTerminal: true,
  },
  REJECTED: {
    label: 'Non Conforme / Rejeté',
    shortLabel: 'Non Conforme',
    badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200',
    isTerminal: true,
  },
};

export const WORKSHOP_OPERATION_LABELS: Record<WorkshopOperationType, string> = {
  TOURNAGE: 'Tournage',
  FRAISAGE: 'Fraisage',
  SOUDURE: 'Soudure / Rechargement',
  MECANIQUE_GENERALE: 'Mécanique Générale',
  FABRICATION: 'Fabrication Pièce Neuve',
  REPARATION: 'Réparation / Ajustage',
};

/**
 * Explicit Finite-State Machine (FSM) for Sub-Orders (PR / BR / SORT-EXT).
 * Prevents illegal lifecycle jumps (e.g., closing an external motor rewinding without QC inspection).
 */
export const SUB_ORDER_ALLOWED_TRANSITIONS: Record<
  SubOrderStatus,
  ReadonlyArray<SubOrderStatus>
> = {
  OPEN: ['IN_PROGRESS', 'QC_PENDING', 'REJECTED'],
  IN_PROGRESS: ['QC_PENDING', 'CLOSED_OK', 'REJECTED'],
  QC_PENDING: ['CLOSED_OK', 'REJECTED', 'IN_PROGRESS'],
  CLOSED_OK: ['QC_PENDING'], // Allows reopening QC if latent defect appears on startup
  REJECTED: ['OPEN', 'IN_PROGRESS'],
};

export function validateSubOrderTransition(
  subOrder: InterventionSubOrder,
  nextStatus: SubOrderStatus
): { valid: true } | { valid: false; error: string } {
  if (subOrder.status === nextStatus) return { valid: true };
  const allowed = SUB_ORDER_ALLOWED_TRANSITIONS[subOrder.status] || [];
  if (!allowed.includes(nextStatus)) {
    return {
      valid: false,
      error: `Transition interdite : impossible de passer de « ${SUB_ORDER_STATUS_META[subOrder.status].shortLabel} » à « ${SUB_ORDER_STATUS_META[nextStatus].shortLabel} ».`,
    };
  }
  // ISO 55000 Gate Pass Guard: External repair MUST pass technical reception QC before closing OK
  if (
    subOrder.holdReasonCode === 'HOLD-EXT-SUB' &&
    nextStatus === 'CLOSED_OK' &&
    !subOrder.qcPassed
  ) {
    return {
      valid: false,
      error:
        'Norme ISO 55000 : validez d’abord le Contrôle Qualité Réception (essai à vide / isolement) avant de clôturer la réparation externe.',
    };
  }
  return { valid: true };
}

export function generateSubOrderCode(
  holdReasonCode: HoldReasonCode,
  dateIso: string,
  existingSubOrders: ReadonlyArray<InterventionSubOrder>
): string {
  const prefix = EN13306_HOLD_REASONS[holdReasonCode].docPrefix;
  const year = /^\d{4}/.test(dateIso) ? dateIso.slice(0, 4) : String(new Date().getFullYear());
  const fullPrefix = `${prefix}-${year}-`;

  let maxSeq = 0;
  for (const so of existingSubOrders) {
    if (so.code.startsWith(fullPrefix)) {
      const seq = parseInt(so.code.slice(fullPrefix.length), 10);
      if (!Number.isNaN(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `${fullPrefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export interface En13306TimeBreakdown {
  activeMaintenanceMinutes: number; // MTTR (Technician hands-on time only)
  logisticDelayMinutes: number; // MLD (HOLD-PDR)
  internalWorkshopDelayMinutes: number; // TWD-INT (HOLD-INT-WS)
  externalSubcontractDelayMinutes: number; // TWD-EXT (HOLD-EXT-SUB)
  totalDelayMinutes: number; // MLD + TWD-INT + TWD-EXT
  unattributedDowntimeMinutes: number; // Residual downtime if total > active + delays
  totalDowntimeMinutes: number; // Guaranteed invariant: >= active + totalDelay
  activeSharePercent: number;
  logisticSharePercent: number;
  workshopSharePercent: number;
  externalSharePercent: number;
  hasControlledHold: boolean;
}

/**
 * EN 13306 & IEC 60050-192 Strict Time Decomposition:
 * Separates Active Maintenance Time (MTTR — Maintenance Team) from Logistic Delay (MLD — Procurement),
 * Internal Workshop Delay (BR), and External Subcontracting Delay (SORT-EXT).
 * Guarantees that waiting delays NEVER inflate the technician's MTTR.
 */
export function computeRecordEn13306Breakdown(
  record: Pick<EngineeringRecord, 'downtime' | 'interventionDuration' | 'subOrders'>
): En13306TimeBreakdown {
  const declaredDowntime = parseDurationToMinutes(record.downtime);
  const declaredActiveWork = parseDurationToMinutes(record.interventionDuration);

  let logisticDelayMinutes = 0;
  let internalWorkshopDelayMinutes = 0;
  let externalSubcontractDelayMinutes = 0;

  const subOrders = record.subOrders || [];
  for (const so of subOrders) {
    const delayMins = parseDurationToMinutes(so.delayDuration);
    if (delayMins <= 0) continue;
    const bucket = EN13306_HOLD_REASONS[so.holdReasonCode]?.delayBucket;
    if (bucket === 'logistic') {
      logisticDelayMinutes += delayMins;
    } else if (bucket === 'internal_workshop') {
      internalWorkshopDelayMinutes += delayMins;
    } else if (bucket === 'external_subcontract') {
      externalSubcontractDelayMinutes += delayMins;
    }
  }

  const totalDelayMinutes =
    logisticDelayMinutes + internalWorkshopDelayMinutes + externalSubcontractDelayMinutes;

  // Golden Rule (EN 13306):
  // If technician recorded active work duration, use it verbatim.
  // Otherwise, subtract documented hold delays from declared downtime so delays never pollute MTTR.
  const activeMaintenanceMinutes =
    declaredActiveWork > 0
      ? declaredActiveWork
      : Math.max(0, declaredDowntime - totalDelayMinutes);

  const accountedMinutes = activeMaintenanceMinutes + totalDelayMinutes;
  const totalDowntimeMinutes = Math.max(declaredDowntime, accountedMinutes);
  const unattributedDowntimeMinutes = Math.max(0, totalDowntimeMinutes - accountedMinutes);

  const denom = totalDowntimeMinutes > 0 ? totalDowntimeMinutes : 1;
  const activeSharePercent =
    totalDowntimeMinutes > 0 ? Math.round((activeMaintenanceMinutes / denom) * 100) : 0;
  const logisticSharePercent =
    totalDowntimeMinutes > 0 ? Math.round((logisticDelayMinutes / denom) * 100) : 0;
  const workshopSharePercent =
    totalDowntimeMinutes > 0 ? Math.round((internalWorkshopDelayMinutes / denom) * 100) : 0;
  const externalSharePercent =
    totalDowntimeMinutes > 0
      ? Math.round((externalSubcontractDelayMinutes / denom) * 100)
      : 0;

  return {
    activeMaintenanceMinutes,
    logisticDelayMinutes,
    internalWorkshopDelayMinutes,
    externalSubcontractDelayMinutes,
    totalDelayMinutes,
    unattributedDowntimeMinutes,
    totalDowntimeMinutes,
    activeSharePercent,
    logisticSharePercent,
    workshopSharePercent,
    externalSharePercent,
    hasControlledHold: subOrders.length > 0 || totalDelayMinutes > 0,
  };
}

export interface BerAssessment {
  ratioPercent: number;
  isBeyondEconomicalRepair: boolean; // Standard industrial threshold >= 60% of replacement cost
  recommendation: string;
}

/**
 * ISO 55000 Beyond Economical Repair (BER) Assessment for external repairs (e.g., motor rewinding vs new motor).
 */
export function computeBerAssessment(
  costAmount?: number,
  replacementValue?: number
): BerAssessment | null {
  if (
    typeof costAmount !== 'number' ||
    typeof replacementValue !== 'number' ||
    !Number.isFinite(costAmount) ||
    !Number.isFinite(replacementValue) ||
    costAmount <= 0 ||
    replacementValue <= 0
  ) {
    return null;
  }
  const ratioPercent = Math.round((costAmount / replacementValue) * 100);
  const isBeyondEconomicalRepair = ratioPercent >= 60;
  return {
    ratioPercent,
    isBeyondEconomicalRepair,
    recommendation: isBeyondEconomicalRepair
      ? `Alerte BER (${ratioPercent}% ≥ 60%) : coût de réparation proche du neuf — privilégier le remplacement.`
      : `Réparation économiquement rentable (${ratioPercent}% du prix neuf).`,
  };
}

export interface ActiveHoldItemSummary {
  recordId: string;
  recordRef: string;
  recordTitle: string;
  machineId: string;
  machineCode: string;
  subOrder: InterventionSubOrder;
  priorityClass: CriticalityClass;
}

export interface FleetEn13306Summary {
  totalDowntimeMinutes: number;
  totalActiveMinutes: number;
  totalLogisticDelayMinutes: number;
  totalInternalWorkshopMinutes: number;
  totalExternalSubcontractMinutes: number;
  totalDowntimeFormatted: string;
  totalActiveFormatted: string;
  totalLogisticFormatted: string;
  totalInternalWorkshopFormatted: string;
  totalExternalSubcontractFormatted: string;
  activeSharePercent: number;
  delaySharePercent: number;
  openHoldsCount: number;
  externalAssetsOutCount: number;
  activeHolds: ActiveHoldItemSummary[];
}

export function computeFleetEn13306Summary(
  records: ReadonlyArray<EngineeringRecord>,
  machineMap: ReadonlyMap<string, Machine>
): FleetEn13306Summary {
  let totalDowntimeMinutes = 0;
  let totalActiveMinutes = 0;
  let totalLogisticDelayMinutes = 0;
  let totalInternalWorkshopMinutes = 0;
  let totalExternalSubcontractMinutes = 0;
  let externalAssetsOutCount = 0;
  const activeHolds: ActiveHoldItemSummary[] = [];

  for (const rec of records) {
    if (rec.type === 'note') continue;
    const bd = computeRecordEn13306Breakdown(rec);
    totalDowntimeMinutes += bd.totalDowntimeMinutes;
    totalActiveMinutes += bd.activeMaintenanceMinutes;
    totalLogisticDelayMinutes += bd.logisticDelayMinutes;
    totalInternalWorkshopMinutes += bd.internalWorkshopDelayMinutes;
    totalExternalSubcontractMinutes += bd.externalSubcontractDelayMinutes;

    const machine = machineMap.get(rec.machineId);
    const machineHighestCrit: CriticalityClass = (machine?.bomNodes || []).some(
      (n) => n.criticality === 'A'
    )
      ? 'A'
      : 'B';

    for (const so of rec.subOrders || []) {
      const isClosed = so.status === 'CLOSED_OK';
      if (!isClosed) {
        if (
          so.holdReasonCode === 'HOLD-EXT-SUB' &&
          (so.status === 'OPEN' || so.status === 'IN_PROGRESS')
        ) {
          externalAssetsOutCount++;
        }
        activeHolds.push({
          recordId: rec.id,
          recordRef: rec.refNumber,
          recordTitle: rec.title,
          machineId: rec.machineId,
          machineCode: machine?.code || 'N/A',
          subOrder: so,
          priorityClass: so.priorityClass || machineHighestCrit,
        });
      }
    }
  }

  const totalDelay =
    totalLogisticDelayMinutes +
    totalInternalWorkshopMinutes +
    totalExternalSubcontractMinutes;
  const denom = totalDowntimeMinutes > 0 ? totalDowntimeMinutes : 1;

  return {
    totalDowntimeMinutes,
    totalActiveMinutes,
    totalLogisticDelayMinutes,
    totalInternalWorkshopMinutes,
    totalExternalSubcontractMinutes,
    totalDowntimeFormatted: formatMinutesToDuration(totalDowntimeMinutes),
    totalActiveFormatted: formatMinutesToDuration(totalActiveMinutes),
    totalLogisticFormatted: formatMinutesToDuration(totalLogisticDelayMinutes),
    totalInternalWorkshopFormatted: formatMinutesToDuration(totalInternalWorkshopMinutes),
    totalExternalSubcontractFormatted: formatMinutesToDuration(
      totalExternalSubcontractMinutes
    ),
    activeSharePercent:
      totalDowntimeMinutes > 0 ? Math.round((totalActiveMinutes / denom) * 100) : 0,
    delaySharePercent:
      totalDowntimeMinutes > 0 ? Math.round((totalDelay / denom) * 100) : 0,
    openHoldsCount: activeHolds.length,
    externalAssetsOutCount,
    activeHolds,
  };
}
