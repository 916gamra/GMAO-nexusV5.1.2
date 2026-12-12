import type { IMachine, ITechnician } from '../../types/domain';
import type { CorrectiveInterventionItem, SortieExterneItem } from '../../types/store';
import type {
  HabilitationComputedStatus,
  IRegulatoryControl,
  ISupplierContract,
  ITechnicianHabilitation,
  MachineWarrantyStatus,
  RegulatoryComputedStatus,
  SupplierContractComputedStatus,
} from '../../types/complianceGovernance';
import { filterActiveMachines } from '../../utils/activeMachines';

const MS_PER_DAY = 86_400_000;

/**
 * Parses a YYYY-MM-DD (or ISO prefix) string to UTC midnight epoch ms.
 * Returns null if invalid so callers never propagate NaN.
 */
export function parseYmdToUtcMs(ymd?: string | null): number | null {
  if (!ymd || typeof ymd !== 'string') return null;
  const trimmed = ymd.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const ms = Date.UTC(year, month - 1, day);
  const verify = new Date(ms);
  if (
    verify.getUTCFullYear() !== year ||
    verify.getUTCMonth() !== month - 1 ||
    verify.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

export function formatUtcMsToYmd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function todayYmd(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Exact integer calendar-day difference: `targetYmd - refYmd`.
 * Positive => days remaining; 0 => due today; Negative => days overdue.
 */
export function diffDaysYmd(targetYmd?: string | null, refDateYmd?: string): number | null {
  const targetMs = parseYmdToUtcMs(targetYmd);
  const refMs = parseYmdToUtcMs(refDateYmd || todayYmd());
  if (targetMs === null || refMs === null) return null;
  return Math.round((targetMs - refMs) / MS_PER_DAY);
}

/**
 * Safe calendar month addition clamping end-of-month (e.g. Jan 31 + 1 month -> Feb 28/29).
 */
export function computeNextDueDate(lastDateYmd: string, periodicityMonths: number): string {
  const baseMs = parseYmdToUtcMs(lastDateYmd);
  const months = Math.max(1, Math.round(Number(periodicityMonths) || 12));
  if (baseMs === null) return '';
  const base = new Date(baseMs);
  const year = base.getUTCFullYear();
  const month = base.getUTCMonth();
  const day = base.getUTCDate();
  const targetMonthIndex = month + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const maxDayInMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDayInMonth);
  return formatUtcMsToYmd(Date.UTC(targetYear, normalizedMonth, clampedDay));
}

// ============================================================================
// 1. REGULATORY CONTROLS EVALUATION (VGP / Q18 / ÉTALONNAGE / ATEX)
// ============================================================================

export interface EvaluatedRegulatoryControl {
  control: IRegulatoryControl;
  status: RegulatoryComputedStatus;
  daysRemaining: number | null;
  openReservesCount: number;
  criticalOpenReservesCount: number;
  liftedReservesCount: number;
}

export interface RegulatoryRegistrySummary {
  total: number;
  conformeCount: number;
  aRenouvelerCount: number;
  expireCount: number;
  reserveOuverteCount: number;
  totalOpenReserves: number;
  criticalOpenReserves: number;
  complianceRatePct: number;
  annualBudgetEstimate: number;
  items: EvaluatedRegulatoryControl[];
}

export function evaluateRegulatoryControl(
  control: IRegulatoryControl,
  refDateYmd: string = todayYmd(),
  warningWindowDays = 30
): EvaluatedRegulatoryControl {
  const reserves = Array.isArray(control.reserves) ? control.reserves : [];
  const openReserves = reserves.filter((r) => r.status !== 'LEVEE');
  const criticalOpenReservesCount = openReserves.filter((r) => r.severity === 'CRITIQUE').length;
  const liftedReservesCount = reserves.length - openReserves.length;

  const effectiveDueDate =
    control.nextDueDate || computeNextDueDate(control.lastControlDate, control.periodicityMonths);
  const daysRemaining = diffDaysYmd(effectiveDueDate, refDateYmd);

  let status: RegulatoryComputedStatus = 'CONFORME';
  if (daysRemaining !== null && daysRemaining < 0) {
    status = 'EXPIRE';
  } else if (openReserves.length > 0 || control.result === 'NON_CONFORME') {
    status = 'RESERVE_OUVERTE';
  } else if (daysRemaining !== null && daysRemaining <= warningWindowDays) {
    status = 'A_RENOUVELER';
  } else {
    status = 'CONFORME';
  }

  return {
    control,
    status,
    daysRemaining,
    openReservesCount: openReserves.length,
    criticalOpenReservesCount,
    liftedReservesCount,
  };
}

const REGULATORY_PRIORITY_ORDER: Record<RegulatoryComputedStatus, number> = {
  EXPIRE: 0,
  RESERVE_OUVERTE: 1,
  A_RENOUVELER: 2,
  CONFORME: 3,
};

export function evaluateRegulatoryRegistry(
  controls: IRegulatoryControl[],
  refDateYmd: string = todayYmd(),
  warningWindowDays = 30
): RegulatoryRegistrySummary {
  const list = Array.isArray(controls) ? controls : [];
  const items = list
    .map((c) => evaluateRegulatoryControl(c, refDateYmd, warningWindowDays))
    .sort((a, b) => {
      const pDiff = REGULATORY_PRIORITY_ORDER[a.status] - REGULATORY_PRIORITY_ORDER[b.status];
      if (pDiff !== 0) return pDiff;
      return (a.daysRemaining ?? 99999) - (b.daysRemaining ?? 99999);
    });

  let conformeCount = 0;
  let aRenouvelerCount = 0;
  let expireCount = 0;
  let reserveOuverteCount = 0;
  let totalOpenReserves = 0;
  let criticalOpenReserves = 0;
  let annualBudgetEstimate = 0;

  for (const item of items) {
    if (item.status === 'CONFORME') conformeCount += 1;
    else if (item.status === 'A_RENOUVELER') aRenouvelerCount += 1;
    else if (item.status === 'EXPIRE') expireCount += 1;
    else if (item.status === 'RESERVE_OUVERTE') reserveOuverteCount += 1;

    totalOpenReserves += item.openReservesCount;
    criticalOpenReserves += item.criticalOpenReservesCount;

    const unitCost = Number(item.control.cost) || 0;
    const months = Math.max(1, Number(item.control.periodicityMonths) || 12);
    if (unitCost > 0) {
      annualBudgetEstimate += unitCost * (12 / months);
    }
  }

  // Compliant = CONFORME + A_RENOUVELER (valid certificate with 0 open reserves)
  const validNowCount = conformeCount + aRenouvelerCount;
  const complianceRatePct =
    items.length > 0 ? Math.round((validNowCount / items.length) * 100) : 100;

  return {
    total: items.length,
    conformeCount,
    aRenouvelerCount,
    expireCount,
    reserveOuverteCount,
    totalOpenReserves,
    criticalOpenReserves,
    complianceRatePct,
    annualBudgetEstimate: Math.round(annualBudgetEstimate),
    items,
  };
}

// ============================================================================
// 2. TECHNICIAN HABILITATIONS EVALUATION (ÉLEC / CACES / SST / HAUTEUR / ATEX)
// ============================================================================

export interface EvaluatedHabilitation {
  habilitation: ITechnicianHabilitation;
  status: HabilitationComputedStatus;
  daysRemaining: number | null;
}

export interface HabilitationsRegistrySummary {
  total: number;
  validCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  coveredTechniciansCount: number;
  activeTechniciansCount: number;
  items: EvaluatedHabilitation[];
  byTechnicianId: Record<string, EvaluatedHabilitation[]>;
}

export function evaluateHabilitation(
  habilitation: ITechnicianHabilitation,
  refDateYmd: string = todayYmd(),
  warningWindowDays = 30
): EvaluatedHabilitation {
  const daysRemaining = diffDaysYmd(habilitation.expiryDate, refDateYmd);
  let status: HabilitationComputedStatus = 'VALIDE';
  if (daysRemaining !== null && daysRemaining < 0) {
    status = 'EXPIRE';
  } else if (daysRemaining !== null && daysRemaining <= warningWindowDays) {
    status = 'A_RENOUVELER';
  }
  return {
    habilitation,
    status,
    daysRemaining,
  };
}

const HABILITATION_ORDER: Record<HabilitationComputedStatus, number> = {
  EXPIRE: 0,
  A_RENOUVELER: 1,
  VALIDE: 2,
};

export function evaluateHabilitationsRegistry(
  habilitations: ITechnicianHabilitation[],
  technicians: ITechnician[] = [],
  refDateYmd: string = todayYmd(),
  warningWindowDays = 30
): HabilitationsRegistrySummary {
  const list = Array.isArray(habilitations) ? habilitations : [];
  const items = list
    .map((h) => evaluateHabilitation(h, refDateYmd, warningWindowDays))
    .sort((a, b) => {
      const pDiff = HABILITATION_ORDER[a.status] - HABILITATION_ORDER[b.status];
      if (pDiff !== 0) return pDiff;
      return (a.daysRemaining ?? 99999) - (b.daysRemaining ?? 99999);
    });

  let validCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  const byTechnicianId: Record<string, EvaluatedHabilitation[]> = {};
  const validTechIds = new Set<string>();

  for (const item of items) {
    if (item.status === 'VALIDE') validCount += 1;
    else if (item.status === 'A_RENOUVELER') expiringSoonCount += 1;
    else expiredCount += 1;

    const techId = String(item.habilitation.technicianId || '').trim();
    if (techId) {
      if (!byTechnicianId[techId]) byTechnicianId[techId] = [];
      byTechnicianId[techId].push(item);
      if (item.status !== 'EXPIRE') {
        validTechIds.add(techId);
      }
    }
  }

  const activeTechs = (Array.isArray(technicians) ? technicians : []).filter(
    (t) => t && t.is_active !== false && String(t.statut || '').toUpperCase() !== 'ARCHIVE'
  );

  return {
    total: items.length,
    validCount,
    expiringSoonCount,
    expiredCount,
    coveredTechniciansCount: validTechIds.size,
    activeTechniciansCount: activeTechs.length,
    items,
    byTechnicianId,
  };
}

// ============================================================================
// 3. SUPPLIERS & SLA CONTRACTS EVALUATION
// ============================================================================

export interface EvaluatedSupplierContract {
  contract: ISupplierContract;
  status: SupplierContractComputedStatus;
  daysRemaining: number | null;
  linkedWorkOrdersCount: number;
  linkedSortiesExterneCount: number;
  slaMeasuredCount: number;
  slaRespectedCount: number;
  slaCompliancePct: number | null;
}

export interface SupplierContractsSummary {
  total: number;
  activeCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  inactiveCount: number;
  annualCommitmentTotal: number;
  items: EvaluatedSupplierContract[];
}

function normalizeToken(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function evaluateSupplierContracts(
  contracts: ISupplierContract[],
  interventions: CorrectiveInterventionItem[] = [],
  sortiesExterne: SortieExterneItem[] = [],
  refDateYmd: string = todayYmd(),
  warningWindowDays = 60
): SupplierContractsSummary {
  const list = Array.isArray(contracts) ? contracts : [];
  const intList = Array.isArray(interventions) ? interventions : [];
  const sortiesList = Array.isArray(sortiesExterne) ? sortiesExterne : [];

  const items: EvaluatedSupplierContract[] = list.map((contract) => {
    const daysRemaining = diffDaysYmd(contract.endDate, refDateYmd);
    let status: SupplierContractComputedStatus = 'ACTIF';
    if (contract.isActive === false) {
      status = 'INACTIF';
    } else if (daysRemaining !== null && daysRemaining < 0) {
      status = 'EXPIRE';
    } else if (daysRemaining !== null && daysRemaining <= warningWindowDays) {
      status = 'A_RENOUVELER';
    }

    const supplierNorm = normalizeToken(contract.supplierName);
    const matchingInts = supplierNorm
      ? intList.filter((i) => {
          const prest = normalizeToken(
            String(i.prestataire_atelier || i.fournisseur || i.intervenant || '')
          );
          return prest.length > 0 && (prest.includes(supplierNorm) || supplierNorm.includes(prest));
        })
      : [];

    const matchingSorties = supplierNorm
      ? sortiesList.filter((s) => {
          const furn = normalizeToken(String(s.fournisseur_externe || ''));
          return furn.length > 0 && (furn.includes(supplierNorm) || supplierNorm.includes(furn));
        })
      : [];

    let slaMeasuredCount = 0;
    let slaRespectedCount = 0;
    const targetResHours = Number(contract.slaResolutionHours) || 0;

    if (targetResHours > 0) {
      for (const wo of matchingInts) {
        const mins = Number(wo.temps_arret_minutes ?? wo.temps_intervention_mins);
        if (Number.isFinite(mins) && mins > 0) {
          slaMeasuredCount += 1;
          if (mins / 60 <= targetResHours) slaRespectedCount += 1;
        }
      }
      for (const s of matchingSorties) {
        if (s.date_sortie && s.date_retour_reelle) {
          const d = diffDaysYmd(s.date_retour_reelle, s.date_sortie);
          if (d !== null && d >= 0) {
            slaMeasuredCount += 1;
            if (d * 24 <= targetResHours) slaRespectedCount += 1;
          }
        }
      }
    }

    const slaCompliancePct =
      slaMeasuredCount > 0 ? Math.round((slaRespectedCount / slaMeasuredCount) * 100) : null;

    return {
      contract,
      status,
      daysRemaining,
      linkedWorkOrdersCount: matchingInts.length,
      linkedSortiesExterneCount: matchingSorties.length,
      slaMeasuredCount,
      slaRespectedCount,
      slaCompliancePct,
    };
  });

  const order: Record<SupplierContractComputedStatus, number> = {
    EXPIRE: 0,
    A_RENOUVELER: 1,
    ACTIF: 2,
    INACTIF: 3,
  };
  items.sort((a, b) => {
    const pDiff = order[a.status] - order[b.status];
    if (pDiff !== 0) return pDiff;
    return (a.daysRemaining ?? 99999) - (b.daysRemaining ?? 99999);
  });

  let activeCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  let inactiveCount = 0;
  let annualCommitmentTotal = 0;

  for (const item of items) {
    if (item.status === 'ACTIF') activeCount += 1;
    else if (item.status === 'A_RENOUVELER') expiringSoonCount += 1;
    else if (item.status === 'EXPIRE') expiredCount += 1;
    else inactiveCount += 1;

    if (item.status === 'ACTIF' || item.status === 'A_RENOUVELER') {
      annualCommitmentTotal += Math.max(0, Number(item.contract.annualCost) || 0);
    }
  }

  return {
    total: items.length,
    activeCount,
    expiringSoonCount,
    expiredCount,
    inactiveCount,
    annualCommitmentTotal: Math.round(annualCommitmentTotal),
    items,
  };
}

// ============================================================================
// 4. MACHINE WARRANTY EXPIRATION RADAR
// ============================================================================

export interface EvaluatedMachineWarranty {
  machineCode: string;
  machineName: string;
  zoneId: string;
  commissioningDate: string | null;
  warrantyEndDate: string | null;
  warrantySupplier: string | null;
  warrantyMonths: number | null;
  daysRemaining: number | null;
  status: MachineWarrantyStatus;
}

export interface MachineWarrantyRadarSummary {
  totalActiveMachines: number;
  activeWarrantyCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  untrackedCount: number;
  items: EvaluatedMachineWarranty[];
}

export function evaluateMachineWarranties(
  machines: IMachine[],
  refDateYmd: string = todayYmd(),
  warningWindowDays = 90
): MachineWarrantyRadarSummary {
  const activeMachines = filterActiveMachines(Array.isArray(machines) ? machines : []);

  const items: EvaluatedMachineWarranty[] = activeMachines.map((m) => {
    const machineCode = String(m.id_machine_registered || m.id_machine || m.code || m.id || '').trim();
    const machineName = String(m.designation || m.nom || m.libelle || machineCode).trim();
    const zoneId = String(m.id_zone_default || m.id_zone || m.zone || 'Non affectée').trim();
    const commissioningDate =
      typeof m.date_mise_en_service === 'string' && m.date_mise_en_service.trim()
        ? m.date_mise_en_service.trim().slice(0, 10)
        : typeof m.date_installation === 'string' && m.date_installation.trim()
          ? m.date_installation.trim().slice(0, 10)
          : null;

    const explicitWarrantyEnd =
      typeof m.date_fin_garantie === 'string' && m.date_fin_garantie.trim()
        ? m.date_fin_garantie.trim().slice(0, 10)
        : typeof m.warranty_end_date === 'string' && String(m.warranty_end_date).trim()
          ? String(m.warranty_end_date).trim().slice(0, 10)
          : null;

    const warrantyMonthsRaw = Number(m.duree_garantie_mois);
    const warrantyMonths =
      Number.isFinite(warrantyMonthsRaw) && warrantyMonthsRaw > 0 ? Math.round(warrantyMonthsRaw) : null;

    const warrantyEndDate =
      explicitWarrantyEnd ||
      (commissioningDate && warrantyMonths ? computeNextDueDate(commissioningDate, warrantyMonths) : null);

    const warrantySupplier =
      typeof m.fournisseur_garantie === 'string' && m.fournisseur_garantie.trim()
        ? m.fournisseur_garantie.trim()
        : null;

    const daysRemaining = warrantyEndDate ? diffDaysYmd(warrantyEndDate, refDateYmd) : null;

    let status: MachineWarrantyStatus = 'UNTRACKED';
    if (daysRemaining !== null) {
      if (daysRemaining < 0) status = 'EXPIRED';
      else if (daysRemaining <= warningWindowDays) status = 'EXPIRING_SOON';
      else status = 'ACTIVE';
    }

    return {
      machineCode,
      machineName,
      zoneId,
      commissioningDate,
      warrantyEndDate,
      warrantySupplier,
      warrantyMonths,
      daysRemaining,
      status,
    };
  });

  const order: Record<MachineWarrantyStatus, number> = {
    EXPIRING_SOON: 0,
    ACTIVE: 1,
    EXPIRED: 2,
    UNTRACKED: 3,
  };
  items.sort((a, b) => {
    const pDiff = order[a.status] - order[b.status];
    if (pDiff !== 0) return pDiff;
    return (a.daysRemaining ?? 99999) - (b.daysRemaining ?? 99999);
  });

  let activeWarrantyCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  let untrackedCount = 0;

  for (const item of items) {
    if (item.status === 'ACTIVE') activeWarrantyCount += 1;
    else if (item.status === 'EXPIRING_SOON') expiringSoonCount += 1;
    else if (item.status === 'EXPIRED') expiredCount += 1;
    else untrackedCount += 1;
  }

  return {
    totalActiveMachines: items.length,
    activeWarrantyCount,
    expiringSoonCount,
    expiredCount,
    untrackedCount,
    items,
  };
}
