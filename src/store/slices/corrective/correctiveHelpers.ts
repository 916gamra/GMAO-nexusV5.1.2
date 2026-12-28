import {
  CorrectiveCalculationService,
  isMachineStoppageFlag,
} from '../../../domain/corrective/services/CorrectiveCalculationService';
import { StockCalculationService } from '../../../domain/pdr/services/StockCalculationService';
import {
  computeLinkedInternalWorkshopCost,
  type IWorkshopOrder,
} from '../../../domain/corrective/workshopOrderService';
import type {
  CorrectiveInterventionItem,
  CorrectivePdrConsumedItem,
  GmaoStoreState,
} from '../../../types/store';
import type { IMouvement } from '../../../types/domain';
import {
  resolveActiveSessionRole,
  isPartAlreadyDeductedByStoreBon,
} from '../storeBootstrapSlice';

export type StoreSet = (
  partial: Partial<GmaoStoreState> | ((state: GmaoStoreState) => Partial<GmaoStoreState>)
) => void;
export type StoreGet = () => GmaoStoreState;

export type CorrectiveSliceKeys = Pick<
  GmaoStoreState,
  | 'correctiveInterventions'
  | 'setCorrectiveInterventions'
  | 'correctiveActionsByPanne'
  | 'setCorrectiveActionsByPanne'
  | 'correctivePanneCategories'
  | 'setCorrectivePanneCategories'
  | 'correctiveTravauxAFaire'
  | 'setCorrectiveTravauxAFaire'
  | 'correctiveIntervenants'
  | 'setCorrectiveIntervenants'
  | 'iso14224CustomCodes'
  | 'setIso14224CustomCodes'
  | 'handleAddIso14224CustomCode'
  | 'handleDeleteIso14224CustomCode'
  | 'activeLiveInterventionId'
  | 'setActiveLiveInterventionId'
  | 'handleGetCorrectiveActionsForPanne'
  | 'handleAddCorrectiveActionForPanne'
  | 'handleUpdateCorrectiveActionForPanne'
  | 'handleDeleteCorrectiveActionForPanne'
  | 'handleAddPanne'
  | 'handleUpdatePanne'
  | 'handleDeletePanne'
  | 'handleAddTravail'
  | 'handleUpdateTravail'
  | 'handleDeleteTravail'
  | 'handleResetCorrectiveActions'
  | 'handleForceSyncCorrectiveSeed'
  | 'handleAddDemandeIntervention'
  | 'handleConvertToBt'
  | 'handleStartLiveIntervention'
  | 'handleSubmitInterventionForValidation'
  | 'handleReviewInterventionValidation'
  | 'handleClotureIntervention'
  | 'handleUpdateCorrectiveIntervention'
  | 'handleDeleteCorrectiveIntervention'
  | 'handleBulkImportCorrective'
  | 'handleResetCorrectiveToSeed'
  | 'workshopOrders'
  | 'setWorkshopOrders'
  | 'handleCreateWorkshopOrder'
  | 'handleTransitionWorkshopOrderStatus'
  | 'needRequests'
  | 'setNeedRequests'
  | 'handleCreateNeedRequest'
  | 'handleReviewNeedRequest'
  | 'handleTransitionNeedRequestStatus'
  | 'handleFastTrackNeedRequest'
  | 'handleConsignInterventionLoto'
  | 'handleDeconsignInterventionLoto'
  | 'handleSaveInterventionReport'
  | 'handleAppendWorkOrderStreamEntry'
  | 'handleEscalateCorrectiveSla'
  | 'correctiveKpis'
  | 'correctiveParetoAnomalies'
  | 'correctiveParetoMachines'
  | 'correctiveParetoTypes'
  | 'correctivePreventiveRecommendations'
>;

export function matchesIntervention(bt: CorrectiveInterventionItem, id: string | number): boolean {
  const key = String(id ?? '').trim().toUpperCase();
  if (!key) return false;
  return (
    String(bt?.id ?? '').trim().toUpperCase() === key ||
    String(bt?.num_bt ?? '').trim().toUpperCase() === key
  );
}

export function normalizePdrItems(items: unknown): CorrectivePdrConsumedItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((p: any) => {
      const ref = String(p?.ref || p?.reference || p?.code || '').trim();
      const qty = Number(p?.quantite ?? p?.qty ?? 0);
      const prixUnitaire = Number(p?.prix_unitaire ?? p?.unitPrice ?? p?.prix ?? 0);
      return {
        ...p,
        ref,
        designation: String(p?.designation || p?.nom || ref || 'PDR').trim(),
        quantite: Number.isFinite(qty) && qty > 0 ? qty : 0,
        ...(p?.unite || p?.unit ? { unite: p.unite || p.unit } : {}),
        ...(Number.isFinite(prixUnitaire) && prixUnitaire >= 0 ? { prix_unitaire: prixUnitaire } : {}),
      };
    })
    .filter((p) => Boolean(p.ref && p.quantite > 0));
}

export function areSamePdrLists(
  a: CorrectivePdrConsumedItem[] = [],
  b: CorrectivePdrConsumedItem[] = []
): boolean {
  if (a.length !== b.length) return false;
  const sortKey = (list: CorrectivePdrConsumedItem[]) =>
    list
      .map((x) => `${String(x.ref).trim().toUpperCase()}:${Number(x.quantite) || 0}`)
      .sort((x, y) => x.localeCompare(y))
      .join('|');
  return sortKey(a) === sortKey(b);
}

export const NON_DESTRUCTIVE_ROLES = new Set([
  'TECHNICIEN',
  'TECHNICIAN',
  'OPERATEUR',
  'OPERATOR',
  'RESPONSABLE_MAGASIN',
  'MAGASINIER',
  'STOREKEEPER',
  'VIEWER',
  'OBSERVATEUR',
]);

export const READ_ONLY_ROLES = new Set(['VIEWER', 'OBSERVATEUR']);

export const CORRECTIVE_VALIDATION_MANAGER_ROLES = new Set([
  'ADMIN',
  'RESPONSABLE',
  'RESPONSABLE_MAINTENANCE',
]);

export const CORRECTIVE_EXECUTE_ROLES = new Set([
  'ADMIN',
  'RESPONSABLE',
  'RESPONSABLE_MAINTENANCE',
  'TECHNICIEN',
  'TECHNICIAN',
  'OPERATEUR',
  'OPERATOR',
]);

export const WORKSHOP_CREATE_ROLES = new Set([
  'ADMIN',
  'RESPONSABLE',
  'RESPONSABLE_MAINTENANCE',
  'TECHNICIEN',
  'TECHNICIAN',
]);

export const NEED_CREATE_ROLES = new Set([
  'ADMIN',
  'RESPONSABLE',
  'RESPONSABLE_MAINTENANCE',
  'RESPONSABLE_MAGASIN',
  'MAGASINIER',
  'STOREKEEPER',
  'TECHNICIEN',
  'TECHNICIAN',
]);

export function normalizeSessionRole(explicitRole?: unknown): string {
  return String(explicitRole || resolveActiveSessionRole() || '')
    .trim()
    .toUpperCase();
}

export function canManageCorrectiveValidationSession(explicitRole?: unknown): boolean {
  const role = normalizeSessionRole(explicitRole);
  if (!role) return true; // Headless unit test without active browser session
  return CORRECTIVE_VALIDATION_MANAGER_ROLES.has(role);
}

export function canCreateCorrectiveRequestSession(explicitRole?: unknown): boolean {
  const role = normalizeSessionRole(explicitRole);
  if (!role) return true;
  if (READ_ONLY_ROLES.has(role)) return false;
  if (role === 'RESPONSABLE_MAGASIN' || role === 'MAGASINIER' || role === 'STOREKEEPER') {
    return false;
  }
  return CORRECTIVE_EXECUTE_ROLES.has(role);
}

export function canExecuteCorrectiveSession(explicitRole?: unknown): boolean {
  const role = normalizeSessionRole(explicitRole);
  if (!role) return true;
  if (READ_ONLY_ROLES.has(role)) return false;
  if (role === 'RESPONSABLE_MAGASIN' || role === 'MAGASINIER' || role === 'STOREKEEPER') {
    return false;
  }
  return CORRECTIVE_EXECUTE_ROLES.has(role);
}

export function canCreateWorkshopOrderSession(explicitRole?: unknown): boolean {
  const role = normalizeSessionRole(explicitRole);
  if (!role) return true;
  return WORKSHOP_CREATE_ROLES.has(role);
}

export function canCreateNeedRequestSession(explicitRole?: unknown): boolean {
  const role = normalizeSessionRole(explicitRole);
  if (!role) return true;
  return NEED_CREATE_ROLES.has(role);
}

export function isMachineArchivedInStore(machines: any[], codeMachine: unknown): boolean {
  const target = String(codeMachine || '').trim().toUpperCase();
  if (!target || !Array.isArray(machines) || machines.length === 0) return false;
  const matched = machines.find((m: any) => {
    const k1 = String(m?.id_machine_registered || '').trim().toUpperCase();
    const k2 = String(m?.code_machine || '').trim().toUpperCase();
    const k3 = String(m?.id || '').trim().toUpperCase();
    return (k1 && k1 === target) || (k2 && k2 === target) || (k3 && k3 === target);
  });
  if (!matched) return false;
  if (matched.is_active === false || matched.actif === false) return true;
  const statusNorm = String(matched.status || matched.statut || '').trim().toUpperCase();
  return statusNorm.startsWith('ARCHIV');
}

export function normalizeTypePanne(raw: unknown): string {
  const clean = String(raw || '').trim();
  if (!clean) return 'M';
  const upper = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  if (upper === 'M' || upper.startsWith('MECA')) return 'M';
  if (upper === 'E' || upper.startsWith('ELEC')) return 'E';
  if (upper === 'H' || upper.startsWith('HYDR')) return 'H';
  if (upper === 'P' || upper.startsWith('PNEU')) return 'P';
  if (upper === 'S' || upper.startsWith('SECU')) return 'S';
  if (upper === 'A' || upper.startsWith('AUTO')) return 'A';
  if (upper.startsWith('AUTR') || upper === 'OTHER') return 'AUTRE';
  return clean;
}

export function normalizePriorite(raw: unknown): 'HAUTE' | 'MOYENNE' | 'BASSE' {
  const upper = String(raw || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  if (
    upper.includes('CRITIQUE') ||
    upper.includes('URGENT') ||
    upper === 'HAUTE' ||
    upper === 'HIGH' ||
    upper === 'P1'
  ) {
    return 'HAUTE';
  }
  if (upper.includes('MINEUR') || upper === 'BASSE' || upper === 'LOW' || upper === 'P3') {
    return 'BASSE';
  }
  return 'MOYENNE';
}

export function computeNextBtNumber(interventions: CorrectiveInterventionItem[]): string {
  const year = new Date().getFullYear();
  const prefix = `BT-${year}-`;
  let maxSeq = 0;
  for (const item of interventions || []) {
    const code = String(item?.num_bt || '').trim().toUpperCase();
    if (!code.startsWith(prefix)) continue;
    const match = code.match(/^BT-\d{4}-(\d+)$/);
    if (match) {
      const seq = Number(match[1]);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function computeDowntimeMinutesForClosure(
  item: Record<string, any>,
  repairMinutes: number
): number {
  const explicitMins = CorrectiveCalculationService.timeStringToMinutes(item?.temps_arret);
  if (explicitMins > 0) return explicitMins;
  if (
    item?.temps_arret_minutes !== undefined &&
    item?.temps_arret_minutes !== null &&
    item?.temps_arret_minutes !== ''
  ) {
    const numeric = Number(item.temps_arret_minutes);
    if (Number.isFinite(numeric) && numeric >= 0) return Math.round(numeric);
  }
  if (isMachineStoppageFlag(item)) {
    return Math.max(0, Math.round(repairMinutes || 0));
  }
  return 0;
}

export function resolveMachineAndTechnicianForBt(
  item: Record<string, any>,
  machines: any[] = [],
  technicians: any[] = []
): { machine?: any; technician?: any } {
  const mKey = String(item?.code_machine || item?.id_machine_registered || item?.id_machine || '')
    .trim()
    .toUpperCase();
  const machine = mKey
    ? (machines || []).find((m) => {
        const keys = [m?.id_machine_registered, m?.id, m?.code, m?.id_machine]
          .map((v) => String(v || '').trim().toUpperCase())
          .filter(Boolean);
        return keys.includes(mKey);
      })
    : undefined;

  const techIdKeys = [item?.executed_by_id, item?.technicien_matricule]
    .map((v) => String(v || '').trim().toUpperCase())
    .filter(Boolean);
  const techNameKeys = [item?.executed_by_name, item?.intervenant, item?.submitted_by_name]
    .map((v) => String(v || '').trim().toUpperCase())
    .filter(Boolean);
  const technician = (technicians || []).find((t) => {
    const idCandidates = [t?.id_technician, t?.id]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);
    const nameCandidates = [t?.nom, t?.name]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);
    if (techIdKeys.some((k) => idCandidates.includes(k))) return true;
    if (techNameKeys.some((k) => nameCandidates.includes(k))) return true;
    return false;
  });

  return { machine, technician };
}

export function validateStockSufficiencyForDeduction(
  pieces: CorrectivePdrConsumedItem[],
  stockMap: Map<string, any>,
  currentMovements: IMouvement[],
  numBonSaisi: unknown,
  skipAllDeduction: boolean,
  sourceBtId?: unknown
): { valid: boolean; reason?: string } {
  if (skipAllDeduction || pieces.length === 0) return { valid: true };
  const pendingQtyByRef = new Map<string, { ref: string; qty: number }>();

  for (const piece of pieces) {
    const refKey = String(piece.ref || '').trim().toUpperCase();
    if (!refKey || piece.quantite <= 0) continue;
    if (isPartAlreadyDeductedByStoreBon(currentMovements, numBonSaisi, piece.ref, sourceBtId)) continue;
    const prev = pendingQtyByRef.get(refKey);
    if (prev) {
      prev.qty += piece.quantite;
    } else {
      pendingQtyByRef.set(refKey, { ref: piece.ref, qty: piece.quantite });
    }
  }

  for (const [refKey, req] of pendingQtyByRef.entries()) {
    const stockMatch = stockMap.get(refKey);
    if (!stockMatch) continue;
    const liveStock = StockCalculationService.calculateStockActuel(stockMatch, currentMovements);
    if (req.qty > liveStock) {
      return {
        valid: false,
        reason: `Stock insuffisant pour ${req.ref} : demandé ${req.qty}, disponible ${liveStock}.`,
      };
    }
  }

  return { valid: true };
}

export function resolveCombinedWorkshopCost(
  existing: CorrectiveInterventionItem,
  linkedSorties: ReadonlyArray<{ cout_bobinage?: unknown; etat?: unknown }>,
  linkedWorkshopOrders: ReadonlyArray<IWorkshopOrder>,
  overrideCoutAtelier?: unknown
): number {
  const internalCost = computeLinkedInternalWorkshopCost(existing, linkedWorkshopOrders);
  const externalCost = (linkedSorties || []).reduce((sum, s) => {
    const val = Number(s?.cout_bobinage ?? 0);
    return Number.isFinite(val) && val > 0 ? sum + val : sum;
  }, 0);
  const derivedTotal = Number((externalCost + internalCost).toFixed(2));
  const explicitCost = Number(overrideCoutAtelier ?? existing.cout_atelier ?? 0) || 0;
  return Number(Math.max(explicitCost, derivedTotal).toFixed(2));
}
