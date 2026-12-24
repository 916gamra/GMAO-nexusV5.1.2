import { SortieExterneService } from '../../application/services/SortieExterneService';
import { isUnapprovedFieldClaim } from '../../application/services/MonthlyReportCalculationService';
import { AvailabilityCalculationService } from '../../domain/services/AvailabilityCalculationService';
import { getMachineLifecycleState, isArchivedMachine } from '../../utils/activeMachines';
import {
  resolveWorkspacePeopleVisibility,
  type WorkspaceProfile,
} from '../workspace/workspaceProfile';

type AnyRecord = Record<string, any>;

export interface DashboardExternalRepairItem {
  id: string;
  code_bon: string;
  ref: string;
  designation: string;
  quantite: number;
  date_retour_prevue: string;
  prestataire_externe: string;
  id_machine_registered: string;
  etat: string;
  categorie_flux?: string;
  source: 'SORTIE_EXTERNE' | 'MOUVEMENT_LEGACY';
}

export interface ReconciledExternalRepairsResult {
  allExternalRepairs: DashboardExternalRepairItem[];
  pendingExternalRepairs: DashboardExternalRepairItem[];
  overdueRepairs: DashboardExternalRepairItem[];
}

export interface ExecutiveMaintenanceSummary {
  pmTotalCount: number;
  pmDoneCount: number;
  pmOverdueCount: number;
  /** Null when no active PM tasks exist (avoids misleading 100% or 0% on empty factory). */
  pmComplianceRate: number | null;
  openDiCount: number;
  pendingValidationBtCount: number;
  plannedBtCount: number;
  liveBtCount: number;
  activeCorrectiveTotal: number;
  closedBtCount: number;
  mttrMinutes: number | null;
  mttrDisplay: string;
}

export interface DashboardMachineHealthSummary {
  enService: number;
  enMaintenance: number;
  arret: number;
  total: number;
  /** Null when total === 0 (avoids misleading 0% vs 100% contradiction on empty factory). */
  availabilityRate: number | null;
  topMachines: Array<{
    id: string;
    designation: string;
    zone: string;
    count: number;
  }>;
}

export interface DashboardActivityMix {
  counts: {
    CORRECTIVE: number;
    PREVENTIVE: number;
    AMELIORATIVE: number;
    USAGE: number;
    REAPPRO: number;
    AUTRE: number;
  };
  totalActions: number;
  hasActivity: boolean;
  totalSortieQty: number;
  totalEntreeQty: number;
}

export interface DashboardWorkspaceProjection {
  isSoloExpert: boolean;
  isSoloDirect: boolean;
  showStockWidgets: boolean;
  showPurchaseOrders: boolean;
  showTeamManagementNav: boolean;
  showFieldRosterNav: boolean;
  showFinanceNav: boolean;
  showBlueprintsNav: boolean;
  /** Full Maker-Checker validation queue + radar (always shown in TEAM_FULL; in SOLO_DIRECT only as compact reconciliation alert when pending > 0). */
  showFullValidationGovernance: boolean;
  showSoloReconciliationBanner: boolean;
  showExcelFormulasButton: boolean;
  /** Compact mode hides unconfigured local LAN banner in SOLO_EXPERT unless sync is configured or has conflict. */
  hideUnconfiguredLanStrip: boolean;
}

export function resolveValidationStatusUpper(record: AnyRecord | null | undefined): string {
  if (!record) return '';
  return String(record.validation_status || record.validationStatus || '')
    .trim()
    .toUpperCase();
}

export function computeStockComplianceRate(stockKPIs?: {
  totalArticles?: number;
  ok?: number;
} | null): number | null {
  const total = Number(stockKPIs?.totalArticles) || 0;
  if (total <= 0) return null;
  const ok = Math.max(0, Number(stockKPIs?.ok) || 0);
  return Math.min(100, Math.round((ok / total) * 100));
}

export function formatRateDisplay(rate: number | null): string {
  return rate === null ? '—' : `${rate}%`;
}

/**
 * Reconciles External Repairs / Subcontracting (Bobinage / Atelier) using canonical
 * `sortiesExterne` (`STORAGE_KEYS.SORTIE_EXTERNE`) as primary SSOT, with deduplicated
 * fallback for legacy standalone external-repair rows in `mouvements`.
 *
 * Guarantees:
 * - Returned/mounted/closed dossiers in `sortiesExterne` are NEVER resurrected as pending
 *   by stale mirrored rows in `mouvements`.
 * - External sorties created directly from `InterventionLive` (stored only in `sortiesExterne`)
 *   are immediately visible on the Dashboard.
 */
export function reconcileExternalRepairs({
  sortiesExterne = [],
  mouvements = [],
  todayStr,
}: {
  sortiesExterne?: AnyRecord[];
  mouvements?: AnyRecord[];
  todayStr: string;
}): ReconciledExternalRepairsResult {
  const knownKeys = new Set<string>();
  const allExternalRepairs: DashboardExternalRepairItem[] = [];
  const pendingExternalRepairs: DashboardExternalRepairItem[] = [];

  (Array.isArray(sortiesExterne) ? sortiesExterne : []).forEach((se, idx) => {
    if (!se || typeof se !== 'object') return;
    const codeBon = String(se.code || se.ref || `SORT-EXT-${idx + 1}`).trim();
    const refVal = String(se.ref_moteur || se.code_moteur_reel || se.ref || '—').trim();
    if (codeBon) knownKeys.add(codeBon.toUpperCase());
    if (se.ref) knownKeys.add(String(se.ref).trim().toUpperCase());
    if (se.id) knownKeys.add(String(se.id).trim().toUpperCase());

    const normalized: DashboardExternalRepairItem = {
      id: String(se.id || codeBon || `se-${idx}`),
      code_bon: codeBon,
      ref: refVal,
      designation: String(
        se.designation_moteur || se.designation || se.code_moteur_reel || 'Pièce en réparation'
      ).trim(),
      quantite: Number(se.quantite) > 0 ? Number(se.quantite) : 1,
      date_retour_prevue: String(
        se.date_retour_prevue || se.date_arrivee_prevue || se.date_retour || ''
      ).trim(),
      prestataire_externe: String(
        se.fournisseur_externe || se.prestataire_externe || se.fournisseur || ''
      ).trim(),
      id_machine_registered: String(se.id_machine || se.id_machine_registered || '').trim(),
      etat: String(se.etat || 'EN_COURS').trim(),
      categorie_flux: se.categorie_flux ? String(se.categorie_flux) : undefined,
      source: 'SORTIE_EXTERNE',
    };

    allExternalRepairs.push(normalized);
    if (SortieExterneService.isWorkshopOrderOpen(se.etat)) {
      pendingExternalRepairs.push(normalized);
    }
  });

  // Legacy fallback: standalone external repair entries stored only in `mouvements`
  (Array.isArray(mouvements) ? mouvements : []).forEach((m, idx) => {
    if (!m || typeof m !== 'object' || isUnapprovedFieldClaim(m)) return;
    const isExtMovement =
      m.type === 'Sortie Externe' ||
      m.is_bon_sortie === true ||
      (Array.isArray(m.tags) &&
        (m.tags.includes('#BON_SORTIE') || m.tags.includes('#SORTIE_EXTERNE'))) ||
      m.action_id === 'REPARATION_EXTERNE' ||
      Boolean(m.prestataire_externe);

    if (!isExtMovement) return;

    const codeBon = String(m.code_bon || '').trim();
    if (codeBon && knownKeys.has(codeBon.toUpperCase())) return;
    if (m.id && knownKeys.has(String(m.id).trim().toUpperCase())) return;

    const tags = Array.isArray(m.tags) ? m.tags : [];
    const isReturnedLegacy =
      tags.includes('#RETOUR_RECU') ||
      tags.includes('#RECEPTION_VALIDE') ||
      !SortieExterneService.isWorkshopOrderOpen(m.etat || m.statut);

    const normalized: DashboardExternalRepairItem = {
      id: String(m.id || codeBon || `mvt-ext-${idx}`),
      code_bon: codeBon || 'BS-EXT',
      ref: String(m.ref || '—').trim(),
      designation: String(m.designation || 'Pièce en réparation').trim(),
      quantite: Number(m.quantite) > 0 ? Number(m.quantite) : 1,
      date_retour_prevue: String(m.date_retour_prevue || '').trim(),
      prestataire_externe: String(m.prestataire_externe || m.fournisseur || '').trim(),
      id_machine_registered: String(m.id_machine_registered || '').trim(),
      etat: isReturnedLegacy ? 'RETOURNE' : 'EN_COURS',
      source: 'MOUVEMENT_LEGACY',
    };

    allExternalRepairs.push(normalized);
    if (!isReturnedLegacy) {
      pendingExternalRepairs.push(normalized);
    }
  });

  const overdueRepairs = pendingExternalRepairs.filter(
    (item) => Boolean(item.date_retour_prevue) && item.date_retour_prevue < todayStr
  );

  return {
    allExternalRepairs,
    pendingExternalRepairs,
    overdueRepairs,
  };
}

/**
 * Computes executive maintenance reliability metrics (PM compliance, separated DI / Pending Validation /
 * Planned BT / Live BT / Closed BT, and MTTR) with strict empty-state honesty (`null` instead of fake 100%).
 */
export function computeExecutiveMaintenanceSummary({
  machines = [],
  preventiveTasks = [],
  correctiveInterventions = [],
  correctiveKpis = null,
  todayStr,
}: {
  machines?: AnyRecord[];
  preventiveTasks?: AnyRecord[];
  correctiveInterventions?: AnyRecord[];
  correctiveKpis?: { mttrMinutes?: number } | null;
  todayStr?: string;
}): ExecutiveMaintenanceSummary {
  const safeToday = todayStr || new Date().toISOString().split('T')[0];
  const hasRegisteredMachines = (machines || []).length > 0;
  const archivedMachineCodeSet = new Set<string>();
  (machines || []).forEach((m) => {
    if (!m || !isArchivedMachine(m)) return;
    [m.id_machine_registered, m.id_machine, m.code, m.id]
      .map((c) => String(c || '').trim().toUpperCase())
      .filter(Boolean)
      .forEach((c) => archivedMachineCodeSet.add(c));
  });

  const activeTasks = (Array.isArray(preventiveTasks) ? preventiveTasks : []).filter((task) => {
    if (!task) return false;
    if (task.active === false || task.is_active === false) return false;
    const st = String(task.statut || task.status || '').trim().toUpperCase();
    if (st === 'ARCHIVE' || st === 'ARCHIVEE' || st === 'INACTIF' || st === 'ANNULE') return false;
    if (hasRegisteredMachines) {
      const mCode = String(task.code_machine || task.id_machine || task.machine_id || '')
        .trim()
        .toUpperCase();
      if (mCode && archivedMachineCodeSet.has(mCode)) return false;
    }
    return true;
  });

  const pmTotalCount = activeTasks.length;
  const pmDoneCount = activeTasks.filter((task) => {
    const etat = String(task?.etat || '').trim().toUpperCase();
    const statut = String(task?.statut || '').trim().toUpperCase();
    const valStatus = resolveValidationStatusUpper(task);
    if (valStatus === 'PENDING_VALIDATION' || valStatus === 'NEEDS_CLARIFICATION' || valStatus === 'REJECTED') {
      return false;
    }
    return etat === 'FAIT' || statut === 'FAIT';
  }).length;

  const pmOverdueCount = activeTasks.filter((task) => {
    const etat = String(task?.etat || '').trim().toUpperCase();
    const statut = String(task?.statut || '').trim().toUpperCase();
    if (etat === 'FAIT' || statut === 'FAIT') return false;
    if (etat === 'EN RETARD' || statut === 'EN_RETARD') return true;
    const nextDate = String(task?.date_prochaine || task?.prochaine_echeance || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(nextDate) && nextDate < safeToday) {
      const valStatus = resolveValidationStatusUpper(task);
      return valStatus !== 'PENDING_VALIDATION';
    }
    return false;
  }).length;

  const pmComplianceRate =
    pmTotalCount > 0 ? Math.round((pmDoneCount / pmTotalCount) * 100) : null;

  const interventions = (Array.isArray(correctiveInterventions) ? correctiveInterventions : []).filter(
    (i) => {
      if (!i) return false;
      const valStatus = resolveValidationStatusUpper(i);
      const st = String(i?.statut || '').trim().toUpperCase();
      if (valStatus === 'REJECTED' || st === 'ANNULE' || st === 'REJECTED') return false;
      return true;
    }
  );

  // Strictly separate open DI requests from closed technician BTs awaiting supervisor validation
  const openDiCount = interventions.filter((i) => {
    const st = String(i?.statut || '').trim().toUpperCase();
    return st === 'DEMANDE' || st === 'DEMANDE_CREEE';
  }).length;

  const pendingValidationBtCount = interventions.filter((i) => {
    const st = String(i?.statut || '').trim().toUpperCase();
    const valStatus = resolveValidationStatusUpper(i);
    return st === 'EN_ATTENTE_VALIDATION' || valStatus === 'PENDING_VALIDATION';
  }).length;

  const plannedBtCount = interventions.filter((i) => {
    const st = String(i?.statut || '').trim().toUpperCase();
    return st === 'BT_PLANIFIE' || st === 'EN_ATTENTE_PDR';
  }).length;

  const liveBtCount = interventions.filter(
    (i) => String(i?.statut || '').trim().toUpperCase() === 'EN_COURS'
  ).length;

  const closedList = interventions.filter(
    (i) => String(i?.statut || '').trim().toUpperCase() === 'CLOTURE' && !isUnapprovedFieldClaim(i)
  );
  const closedBtCount = closedList.length;

  let mttrMinutes: number | null = null;
  if (
    correctiveKpis &&
    typeof correctiveKpis.mttrMinutes === 'number' &&
    correctiveKpis.mttrMinutes > 0
  ) {
    mttrMinutes = Math.round(correctiveKpis.mttrMinutes);
  } else if (closedList.length > 0) {
    const durations = closedList
      .map(
        (i) =>
          Number(i?.duree_nette_min) ||
          Number(i?.duree_intervention_min) ||
          Number(i?.temps_arret_min) ||
          (Number(i?.duree_heures) > 0 ? Number(i.duree_heures) * 60 : 0) ||
          AvailabilityCalculationService.getInterventionDurationMinutes(i)
      )
      .filter((v) => v > 0);
    if (durations.length > 0) {
      mttrMinutes = Math.round(durations.reduce((acc, v) => acc + v, 0) / durations.length);
    }
  }

  const mttrDisplay =
    mttrMinutes !== null
      ? mttrMinutes >= 60
        ? `${(mttrMinutes / 60).toFixed(1)} h`
        : `${mttrMinutes} min`
      : '—';

  return {
    pmTotalCount,
    pmDoneCount,
    pmOverdueCount,
    pmComplianceRate,
    openDiCount,
    pendingValidationBtCount,
    plannedBtCount,
    liveBtCount,
    activeCorrectiveTotal: openDiCount + plannedBtCount + liveBtCount,
    closedBtCount,
    mttrMinutes,
    mttrDisplay,
  };
}

/**
 * Computes operational fleet health & top solicited machines from real Corrective WOs,
 * Preventive Executions, and non-duplicate store movements (excluding archived machines).
 */
export function computeMachineHealthSummary({
  machines = [],
  mouvements = [],
  correctiveInterventions = [],
  preventiveExecutions = [],
}: {
  machines?: AnyRecord[];
  mouvements?: AnyRecord[];
  correctiveInterventions?: AnyRecord[];
  preventiveExecutions?: AnyRecord[];
}): DashboardMachineHealthSummary {
  let enService = 0;
  let enMaintenance = 0;
  let arret = 0;

  const operationalMachines = (machines || []).filter((m) => m && !isArchivedMachine(m));
  operationalMachines.forEach((m) => {
    const status = String(m.status || m.statut || '').toLowerCase();
    const lifecycle = getMachineLifecycleState(m);
    if (status.includes('maint') || status.includes('panne')) {
      enMaintenance += 1;
    } else if (lifecycle === 'STOPPED' || status.includes('arr') || status.includes('hors')) {
      arret += 1;
    } else {
      enService += 1;
    }
  });

  const hasRegisteredMachines = (machines || []).length > 0;
  const archivedMachineCodeSet = new Set<string>();
  (machines || []).forEach((m) => {
    if (!m || !isArchivedMachine(m)) return;
    [m.id_machine_registered, m.id_machine, m.code, m.id]
      .map((c) => String(c || '').trim().toUpperCase())
      .filter(Boolean)
      .forEach((c) => archivedMachineCodeSet.add(c));
  });

  const mchInterventions: Record<string, number> = {};
  const countedRefCodes = new Set<string>();

  (correctiveInterventions || []).forEach((ci) => {
    if (!ci || isUnapprovedFieldClaim(ci)) return;
    const stUpper = String(ci?.statut || '').trim().toUpperCase();
    const valUpper = resolveValidationStatusUpper(ci);
    if (stUpper === 'ANNULE' || stUpper === 'REJECTED' || valUpper === 'REJECTED') return;
    const code = String(ci?.code_machine || ci?.id_machine || ci?.id_machine_registered || '').trim();
    if (!code) return;
    if (hasRegisteredMachines && archivedMachineCodeSet.has(code.toUpperCase())) return;
    mchInterventions[code] = (mchInterventions[code] || 0) + 1;
    if (ci?.id) countedRefCodes.add(String(ci.id).trim().toUpperCase());
    if (ci?.num_bt) countedRefCodes.add(String(ci.num_bt).trim().toUpperCase());
  });

  (preventiveExecutions || []).forEach((ex) => {
    if (!ex || isUnapprovedFieldClaim(ex)) return;
    const valUpper = resolveValidationStatusUpper(ex);
    if (valUpper === 'REJECTED') return;
    const code = String(ex?.id_machine || ex?.code_machine || ex?.machine_id || '').trim();
    if (!code) return;
    if (hasRegisteredMachines && archivedMachineCodeSet.has(code.toUpperCase())) return;
    mchInterventions[code] = (mchInterventions[code] || 0) + 1;
    if (ex?.id) countedRefCodes.add(String(ex.id).trim().toUpperCase());
  });

  (mouvements || []).forEach((m) => {
    if (!m || isUnapprovedFieldClaim(m)) return;
    const type = String(m?.type || '').toLowerCase();
    if (type === 'commande') return;
    if (m?.id_machine_registered) {
      const id = String(m.id_machine_registered).trim();
      if (!id) return;
      if (hasRegisteredMachines && archivedMachineCodeSet.has(id.toUpperCase())) return;
      const bon = String(m.code_bon || '').trim().toUpperCase();
      if (!bon || !countedRefCodes.has(bon)) {
        mchInterventions[id] = (mchInterventions[id] || 0) + 1;
      }
    }
  });

  const operationalMachineByCode = new Map<string, AnyRecord>();
  operationalMachines.forEach((m) => {
    [m.id_machine_registered, m.id_machine, m.code, m.id].forEach((candidate) => {
      const key = String(candidate || '').trim().toUpperCase();
      if (key && !operationalMachineByCode.has(key)) {
        operationalMachineByCode.set(key, m);
      }
    });
  });

  const topMachines = Object.entries(mchInterventions)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id, count]) => {
      const mch = operationalMachineByCode.get(id.toUpperCase());
      return {
        id,
        designation: mch?.designation || mch?.nom || id,
        zone: mch?.id_zone_default || mch?.zone || 'Atelier',
        count,
      };
    });

  const total = operationalMachines.length;
  const availabilityRate = total > 0 ? Math.round((enService / total) * 100) : null;

  return {
    enService,
    enMaintenance,
    arret,
    total,
    availabilityRate,
    topMachines,
  };
}

/**
 * Computes real maintenance activity distribution across Corrective WOs, Preventive Executions,
 * and non-duplicate store movements (so interventions without spare parts are properly represented).
 */
export function computeDashboardActivityMix({
  correctiveInterventions = [],
  preventiveExecutions = [],
  mouvements = [],
  includeStockFlows = true,
}: {
  correctiveInterventions?: AnyRecord[];
  preventiveExecutions?: AnyRecord[];
  mouvements?: AnyRecord[];
  includeStockFlows?: boolean;
}): DashboardActivityMix {
  const counts = {
    CORRECTIVE: 0,
    PREVENTIVE: 0,
    AMELIORATIVE: 0,
    USAGE: 0,
    REAPPRO: 0,
    AUTRE: 0,
  };

  let totalSortieQty = 0;
  let totalEntreeQty = 0;

  const countedInterventionTokens = new Set<string>();

  (correctiveInterventions || []).forEach((ci) => {
    if (!ci || isUnapprovedFieldClaim(ci)) return;
    const st = String(ci?.statut || '').trim().toUpperCase();
    const val = resolveValidationStatusUpper(ci);
    if (st === 'ANNULE' || st === 'REJECTED' || val === 'REJECTED') return;
    const nature = String(ci?.type_intervention || ci?.categorie || '').trim().toUpperCase();
    if (nature.includes('AMELIOR')) {
      counts.AMELIORATIVE += 1;
    } else {
      counts.CORRECTIVE += 1;
    }
    if (ci.id) countedInterventionTokens.add(String(ci.id).trim().toUpperCase());
    if (ci.num_bt) countedInterventionTokens.add(String(ci.num_bt).trim().toUpperCase());
  });

  (preventiveExecutions || []).forEach((ex) => {
    if (!ex || isUnapprovedFieldClaim(ex)) return;
    const val = resolveValidationStatusUpper(ex);
    if (val === 'REJECTED') return;
    counts.PREVENTIVE += 1;
    if (ex.id) countedInterventionTokens.add(String(ex.id).trim().toUpperCase());
  });

  (mouvements || []).forEach((m) => {
    if (!m || isUnapprovedFieldClaim(m)) return;
    const act = String(m.action_id || m.type_intervention || '').trim().toUpperCase();
    const type = String(m.type || '').toLowerCase();
    const q = Number(m.quantite || 0);

    const isPendingOrder =
      (type === 'commande' || act === 'COMMANDE') &&
      (!Array.isArray(m.tags) || !m.tags.includes('#RECEPTION_VALIDE'));
    if (isPendingOrder) return;

    const isExternalLoan =
      type === 'sortie externe' ||
      m.is_bon_sortie === true ||
      (Array.isArray(m.tags) &&
        (m.tags.includes('#BON_SORTIE') || m.tags.includes('#SORTIE_EXTERNE')));

    if (type.includes('sort') && !isExternalLoan) {
      totalSortieQty += q;
    } else if (type.includes('entr')) {
      totalEntreeQty += q;
    }

    const linkedToken = String(m.code_bon || m.id_bt || m.bt_id || '').trim().toUpperCase();
    const alreadyCountedViaIntervention =
      Boolean(linkedToken) && countedInterventionTokens.has(linkedToken);

    if (act === 'CORRECTIVE') {
      if (!alreadyCountedViaIntervention) counts.CORRECTIVE += 1;
    } else if (act === 'PREVENTIVE') {
      if (!alreadyCountedViaIntervention) counts.PREVENTIVE += 1;
    } else if (act === 'AMELIORATIVE') {
      if (!alreadyCountedViaIntervention) counts.AMELIORATIVE += 1;
    } else if (act === 'USAGE') {
      counts.USAGE += 1;
    } else if (act === 'REAPPRO' || type.includes('entr')) {
      if (includeStockFlows) counts.REAPPRO += 1;
    } else if (includeStockFlows && !isExternalLoan) {
      counts.AUTRE += 1;
    }
  });

  const totalActions =
    counts.CORRECTIVE +
    counts.PREVENTIVE +
    counts.AMELIORATIVE +
    counts.USAGE +
    counts.REAPPRO +
    counts.AUTRE;

  return {
    counts,
    totalActions,
    hasActivity: totalActions > 0,
    totalSortieQty,
    totalEntreeQty,
  };
}

export interface FieldPriorityPreventiveItem {
  id: string;
  machineCode: string;
  label: string;
  frequence: string;
  dueDate: string;
  isOverdue: boolean;
  statusLabel: string;
}

export interface FieldPriorityCorrectiveItem {
  id: string;
  machineCode: string;
  numBt: string;
  title: string;
  statut: string;
  isLive: boolean;
  isOpenDi: boolean;
}

export interface DashboardFieldPriorities {
  urgentPreventiveTasks: FieldPriorityPreventiveItem[];
  activeCorrectiveWOs: FieldPriorityCorrectiveItem[];
  overduePreventiveCount: number;
  totalUrgentCount: number;
}

export interface DashboardFieldActivityItem {
  id: string;
  kind: 'PREVENTIVE' | 'CORRECTIVE' | 'MOVEMENT';
  code: string;
  title: string;
  meta: string;
  date: string;
  badgeText: string;
  isPositive?: boolean;
}

/**
 * Computes actionable shopfloor priorities (overdue & upcoming PM tasks + active Corrective WOs)
 * so SOLO_EXPERT sees a live operational workboard instead of hidden stock alerts.
 */
export function computeFieldPriorities({
  machines = [],
  preventiveTasks = [],
  correctiveInterventions = [],
  todayStr,
}: {
  machines?: AnyRecord[];
  preventiveTasks?: AnyRecord[];
  correctiveInterventions?: AnyRecord[];
  todayStr?: string;
}): DashboardFieldPriorities {
  const safeToday = todayStr || new Date().toISOString().split('T')[0];
  const archivedCodes = new Set<string>();
  (machines || []).forEach((m) => {
    if (!m || !isArchivedMachine(m)) return;
    [m.id_machine_registered, m.id_machine, m.code, m.id]
      .map((c) => String(c || '').trim().toUpperCase())
      .filter(Boolean)
      .forEach((c) => archivedCodes.add(c));
  });

  const pmCandidates: FieldPriorityPreventiveItem[] = [];
  (Array.isArray(preventiveTasks) ? preventiveTasks : []).forEach((task, idx) => {
    if (!task || task.active === false || task.is_active === false) return;
    const st = String(task.statut || task.status || '').trim().toUpperCase();
    const etat = String(task.etat || '').trim().toUpperCase();
    if (st === 'ARCHIVE' || st === 'ARCHIVEE' || st === 'INACTIF' || st === 'ANNULE') return;
    if (etat === 'FAIT' || st === 'FAIT') return;
    const mCode = String(task.code_machine || task.id_machine || task.machine_id || '').trim();
    if (mCode && archivedCodes.has(mCode.toUpperCase())) return;

    const dueDate = String(task.date_prochaine || task.prochaine_echeance || '').trim();
    const isOverdue =
      etat === 'EN RETARD' ||
      st === 'EN_RETARD' ||
      (/^\d{4}-\d{2}-\d{2}$/.test(dueDate) && dueDate < safeToday);

    pmCandidates.push({
      id: String(task.id || `pm-${idx}`),
      machineCode: mCode || 'MACHINE',
      label: String(task.composant || task.action_libelle || task.tache || 'Contrôle préventif').trim(),
      frequence: String(task.frequence || '').trim(),
      dueDate,
      isOverdue,
      statusLabel: String(task.etat || (isOverdue ? 'En retard' : 'Planifié')).trim(),
    });
  });

  pmCandidates.sort((a, b) => {
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    return a.dueDate ? -1 : b.dueDate ? 1 : 0;
  });

  const woCandidates: FieldPriorityCorrectiveItem[] = [];
  (Array.isArray(correctiveInterventions) ? correctiveInterventions : []).forEach((ci, idx) => {
    if (!ci) return;
    const st = String(ci.statut || '').trim().toUpperCase();
    const val = resolveValidationStatusUpper(ci);
    if (st === 'CLOTURE' || st === 'ANNULE' || st === 'REJECTED' || val === 'REJECTED') return;
    if (st === 'EN_ATTENTE_VALIDATION') return;
    const mCode = String(ci.code_machine || ci.id_machine || ci.id_machine_registered || '').trim();
    if (mCode && archivedCodes.has(mCode.toUpperCase())) return;

    woCandidates.push({
      id: String(ci.id || `wo-${idx}`),
      machineCode: mCode || 'MACHINE',
      numBt: String(ci.num_bt || ci.code_bt || ci.id || '').trim(),
      title: String(ci.anomalie || ci.travail_a_faire || ci.description || 'Intervention corrective').trim(),
      statut: st || 'DEMANDE',
      isLive: st === 'EN_COURS',
      isOpenDi: st === 'DEMANDE' || st === 'DEMANDE_CREEE',
    });
  });

  woCandidates.sort((a, b) => {
    const rank = (item: FieldPriorityCorrectiveItem) =>
      item.isLive ? 0 : item.isOpenDi ? 1 : 2;
    return rank(a) - rank(b);
  });

  const overduePreventiveCount = pmCandidates.filter((p) => p.isOverdue).length;

  return {
    urgentPreventiveTasks: pmCandidates.slice(0, 6),
    activeCorrectiveWOs: woCandidates.slice(0, 6),
    overduePreventiveCount,
    totalUrgentCount: pmCandidates.length + woCandidates.length,
  };
}

/**
 * Builds a unified recent field activity timeline combining Preventive Executions,
 * Corrective Interventions, and PDR Movements for SOLO_EXPERT.
 */
export function computeRecentFieldActivities({
  preventiveExecutions = [],
  correctiveInterventions = [],
  mouvements = [],
}: {
  preventiveExecutions?: AnyRecord[];
  correctiveInterventions?: AnyRecord[];
  mouvements?: AnyRecord[];
}): DashboardFieldActivityItem[] {
  const items: Array<DashboardFieldActivityItem & { sortKey: string }> = [];

  (Array.isArray(preventiveExecutions) ? preventiveExecutions : []).forEach((ex, idx) => {
    if (!ex || isUnapprovedFieldClaim(ex)) return;
    const date = String(ex.date_execution || ex.date_realisation || ex.timestamp || '').slice(0, 10);
    items.push({
      id: `ex-${ex.id || idx}`,
      kind: 'PREVENTIVE',
      code: String(ex.id_machine || ex.code_machine || 'PM').trim(),
      title: String(ex.composant || ex.action_libelle || 'Exécution préventive').trim(),
      meta: String(ex.technicien || ex.periodMonth || 'Préventif').trim(),
      date: date || '—',
      badgeText: 'PM ✓',
      isPositive: true,
      sortKey: String(ex.timestamp || ex.date_execution || ex.date_realisation || ''),
    });
  });

  (Array.isArray(correctiveInterventions) ? correctiveInterventions : []).forEach((ci, idx) => {
    if (!ci || isUnapprovedFieldClaim(ci)) return;
    const st = String(ci.statut || '').trim().toUpperCase();
    if (st === 'ANNULE' || st === 'REJECTED') return;
    const date = String(ci.date_cloture || ci.date_debut || ci.date_creation || ci.date || '').slice(0, 10);
    items.push({
      id: `ci-${ci.id || idx}`,
      kind: 'CORRECTIVE',
      code: String(ci.code_machine || ci.num_bt || 'BT').trim(),
      title: String(ci.anomalie || ci.travail_a_faire || 'Intervention corrective').trim(),
      meta: String(ci.num_bt || ci.technicien || st).trim(),
      date: date || '—',
      badgeText: st === 'CLOTURE' ? 'BT ✓' : st === 'EN_COURS' ? 'LIVE' : 'BT',
      isPositive: st === 'CLOTURE',
      sortKey: String(ci.updated_at || ci.date_cloture || ci.date_debut || ci.date_creation || ''),
    });
  });

  (Array.isArray(mouvements) ? mouvements : []).slice(0, 12).forEach((m, idx) => {
    if (!m || isUnapprovedFieldClaim(m)) return;
    const type = String(m.type || '').toLowerCase();
    if (type === 'commande') return;
    const isSortie = type.includes('sort');
    items.push({
      id: `mvt-${m.id || idx}`,
      kind: 'MOVEMENT',
      code: String(m.ref || m.code_bon || 'PDR').trim(),
      title: String(m.designation || 'Mouvement PDR').trim(),
      meta: `${m.code_bon || 'Bon'}${m.id_machine_registered ? ` · ${m.id_machine_registered}` : ''}`,
      date: String(m.date || '').slice(0, 10) || '—',
      badgeText: `${isSortie ? '-' : '+'}${Number(m.quantite) || 0}`,
      isPositive: !isSortie,
      sortKey: String(m.timestamp || m.date || ''),
    });
  });

  return items
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey))
    .slice(0, 6)
    .map(({ sortKey: _sortKey, ...rest }) => rest);
}

/**
 * Pure modular workspace projection for Dashboard (`TEAM_FULL` vs `SOLO_EXPERT`).
 * Never mutates or deletes stored entities — strictly projects UI modules cleanly.
 */
export function resolveDashboardWorkspaceProjection(
  profile: WorkspaceProfile,
  pendingValidationTotal = 0
): DashboardWorkspaceProjection {
  const isSoloExpert = profile.preset === 'SOLO_EXPERT';
  const isSoloDirect = profile.governanceMode === 'SOLO_DIRECT';
  const showStockWidgets = profile.moduleVisibility.showStockInventory;
  const { showAccountControls, showFieldRoster } = resolveWorkspacePeopleVisibility(profile);

  return {
    isSoloExpert,
    isSoloDirect,
    showStockWidgets,
    showPurchaseOrders: showStockWidgets,
    showTeamManagementNav: showAccountControls,
    showFieldRosterNav: showFieldRoster,
    showFinanceNav: profile.moduleVisibility.showFinance,
    showBlueprintsNav: profile.moduleVisibility.showBlueprintsInPrimaryNav,
    showFullValidationGovernance: !isSoloDirect,
    showSoloReconciliationBanner: isSoloDirect && pendingValidationTotal > 0,
    showExcelFormulasButton: showStockWidgets,
    hideUnconfiguredLanStrip: isSoloExpert,
  };
}
