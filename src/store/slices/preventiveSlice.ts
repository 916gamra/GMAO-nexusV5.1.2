import { DataGateway } from '../../application/DataGateway';
import { ActionService } from '../../application/services/preventive/ActionService';
import { GuideService } from '../../application/services/preventive/GuideService';
import { PlanService } from '../../application/services/preventive/PlanService';
import { TaskService } from '../../application/services/preventive/TaskService';
import { ExecutionService } from '../../application/services/preventive/ExecutionService';
import { MeterService } from '../../application/services/meter/MeterService';
import SortieExterneService from '../../application/services/SortieExterneService';
import { StockCalculationService } from '../../core/domain/services/StockCalculationService';
import { applyReplacementMovementToLedger } from '../../core/domain/Blueprint';
import {
  computeNextDueDateForMode,
  resolvePreventiveLaborRate,
} from '../../domain/preventive/preventiveScheduleEngine';
import { evaluatePmChecklistExecution } from '../../domain/preventive/preventiveChecklistService';
import {
  canPropagateCompTemplatePm,
  instantiatePmTasksFromCompTemplate,
  isWarehouseComponentMountedOnMachine,
  normalizeEn13306StrategyType,
  normalizeIsoActivityCode,
  previewMasterUpdatePropagation,
  resolveCompTemplateId,
} from '../../application/services/preventive/ComponentTemplateInheritanceService';
import { storageService } from '../../utils/storageService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { safeId } from '../../utils/safeId';
import { Logger } from '../../core/logger/LoggerService';
import { AuthService } from '../../core/security/AuthService';
import { AuthorizationService } from '../../core/security/AuthorizationService';
import { isArchivedMachine } from '../../utils/activeMachines';
import {
  canApplyHseOverride,
  evaluateHseComplianceForExecutor,
  resolveDualAttribution,
} from '../../core/governance/dualAttributionService';
import type {
  GmaoStoreState,
  IPreventiveActionCatalogItem,
  IPreventiveGuideCatalogItem,
  IPreventivePlanCatalogItem,
  MeterReadingRecordPayload,
  PreventiveTaskItem,
  SortieExterneItem,
  SortieMountedPayload,
  StateUpdater,
  ValidationReviewDecisionPayload,
} from '../../types/store';
import type { IMouvement } from '../../types/domain';
import type { IMeterReading } from '../../types/meter';
import type { PreventiveExecutionRecord, PreventiveExecutionSpareItem } from '../../types/preventive';
import {
  resolveUpdate,
  trackRemovedEntityIds,
  syncCorrectiveInterventionsWithSortieRecord,
  getInitialPreventive,
  getInitialSorties,
  resolveActiveActorContext,
  resolveActiveSessionRole,
  resolveAuthoritativeActorRole,
  isMachineArchivedState,
  isMakerCheckerSelfApproval,
  isPartAlreadyDeductedByStoreBon,
} from './storeBootstrapSlice';
import { resolveDirectExecutionModeForActor } from '../../core/workspace/workspaceProfile';

const PREVENTIVE_MANAGER_ROLES = new Set(['ADMIN', 'RESPONSABLE', 'RESPONSABLE_MAINTENANCE']);
const PREVENTIVE_EXECUTOR_ROLES = new Set([
  'ADMIN',
  'RESPONSABLE',
  'RESPONSABLE_MAINTENANCE',
  'TECHNICIEN',
]);

function resolvePreventiveRole(explicitRole?: unknown): string {
  return resolveAuthoritativeActorRole(explicitRole);
}

function isMachineArchivedByCode(machines: any[], machineRef: unknown): boolean {
  const key = String(machineRef || '').trim().toUpperCase();
  if (!key || !Array.isArray(machines)) return false;
  const match = machines.find((m) => {
    const ids = [m?.id_machine_registered, m?.id, m?.code_machine, m?.code]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);
    return ids.includes(key);
  });
  return Boolean(match && isMachineArchivedState(match));
}

function canManagePreventiveSession(explicitRole?: unknown): boolean {
  const role = resolvePreventiveRole(explicitRole);
  if (!role) return true; // Headless unit test without active browser session
  return PREVENTIVE_MANAGER_ROLES.has(role);
}

function canExecutePreventiveSession(explicitRole?: unknown): boolean {
  const role = resolvePreventiveRole(explicitRole);
  if (!role) return true;
  return PREVENTIVE_EXECUTOR_ROLES.has(role);
}

function isFieldOnlyRole(explicitRole?: unknown): boolean {
  const role = resolvePreventiveRole(explicitRole);
  return role === 'TECHNICIEN' || role === 'OPERATEUR';
}

function resolveSpareUnitPrice(rawSpare: any, stockMatch: any): number {
  const candidates = [
    rawSpare?.unitPrice,
    rawSpare?.prix_unitaire,
    rawSpare?.prixUnitaire,
    rawSpare?.prix,
    rawSpare?.prix_achat_ht,
    stockMatch?.prix_unitaire,
    stockMatch?.prixUnitaire,
    stockMatch?.prix,
    stockMatch?.prix_achat_ht,
  ];
  for (const c of candidates) {
    const num = Number(c);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return 0;
}

function normalizePreventiveSparesList(
  items: unknown,
  stockMap: Map<string, any>
): PreventiveExecutionSpareItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((s: any) => {
      const ref = String(s?.ref || s?.reference || s?.code || '').trim();
      const qty = Number(s?.qty ?? s?.quantite ?? 0);
      const stockMatch = stockMap.get(ref.toUpperCase());
      const unitPrice = resolveSpareUnitPrice(s, stockMatch);
      return {
        ref,
        designation: String(s?.designation || stockMatch?.designation || ref || 'PDR').trim(),
        qty: Number.isFinite(qty) && qty > 0 ? qty : 0,
        unit: String(s?.unit || s?.unite || stockMatch?.unite || 'pcs'),
        unitPrice,
      };
    })
    .filter((s) => Boolean(s.ref && s.qty > 0));
}

function validatePreventiveStockSufficiency(
  spares: PreventiveExecutionSpareItem[],
  stockMap: Map<string, any>,
  currentMovements: IMouvement[],
  numBonSaisi: unknown,
  skipAllDeduction: boolean
): { valid: boolean; reason?: string } {
  if (skipAllDeduction || spares.length === 0) return { valid: true };
  const requestedByRef = new Map<string, { ref: string; qty: number }>();

  for (const sp of spares) {
    const refKey = String(sp.ref || '').trim().toUpperCase();
    if (!refKey || sp.qty <= 0) continue;
    if (isPartAlreadyDeductedByStoreBon(currentMovements, numBonSaisi, sp.ref)) continue;
    const prev = requestedByRef.get(refKey);
    if (prev) {
      prev.qty += sp.qty;
    } else {
      requestedByRef.set(refKey, { ref: sp.ref, qty: sp.qty });
    }
  }

  for (const [refKey, req] of requestedByRef.entries()) {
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

type StoreSet = (
  partial: Partial<GmaoStoreState> | ((state: GmaoStoreState) => Partial<GmaoStoreState>)
) => void;
type StoreGet = () => GmaoStoreState;

export type PreventiveSliceKeys = Pick<
  GmaoStoreState,
  | 'preventiveTasks'
  | 'preventiveActions'
  | 'preventiveGuides'
  | 'preventivePlans'
  | 'preventiveExecutions'
  | 'meterReadings'
  | 'setPreventiveTasks'
  | 'setPreventiveActions'
  | 'setPreventiveGuides'
  | 'setPreventivePlans'
  | 'setPreventiveExecutions'
  | 'setMeterReadings'
  | 'handleRecordMeterReading'
  | 'handleBatchRecordMeterReadings'
  | 'handleUpdateTask'
  | 'handleDeleteTask'
  | 'handleUpdateTaskCounter'
  | 'handleMarkTaskDone'
  | 'handleReviewPreventiveExecutionValidation'
  | 'handleDeletePreventiveExecution'
  | 'handleCreatePlanWithTasks'
  | 'handlePropagateCompTemplatePmTasks'
  | 'handleInheritPmTasksForMountedComponent'
  | 'handleAddAction'
  | 'handleUpdateAction'
  | 'handleDeleteAction'
  | 'handleAddGuide'
  | 'handleUpdateGuide'
  | 'handleDeleteGuide'
  | 'handleResetPreventiveToBaseline'
  | 'handleClearPreventiveForRealFactory'
  | 'sortiesExterne'
  | 'setSortiesExterne'
  | 'handleAddSortieExterne'
  | 'handleUpdateSortieExterne'
  | 'handleDeleteSortieExterne'
  | 'handleMarkSortieReturned'
  | 'handleMarkSortieMounted'
  | 'handleClearSortiesForRealFactory'
  | 'handleResetSortiesToBaseline'
>;

export function createPreventiveSlice(set: StoreSet, get: StoreGet): PreventiveSliceKeys {
  const initialPreventive = getInitialPreventive();
  const initialSorties = getInitialSorties();

  return {
    preventiveTasks: initialPreventive.tasks as PreventiveTaskItem[],
    preventiveActions: initialPreventive.actions as IPreventiveActionCatalogItem[],
    preventiveGuides: initialPreventive.guides as IPreventiveGuideCatalogItem[],
    preventivePlans: initialPreventive.plans as IPreventivePlanCatalogItem[],
    preventiveExecutions: initialPreventive.executions as PreventiveExecutionRecord[],
    meterReadings: initialPreventive.meterReadings as IMeterReading[],

    setPreventiveTasks: (updater: StateUpdater<PreventiveTaskItem[]>) => {
      const prev = get().preventiveTasks || [];
      const next = resolveUpdate(updater, prev);
      trackRemovedEntityIds('preventiveTasks', prev, next);
      DataGateway.savePreventiveTasks(next, { machines: get().machines, strict: false });
      set({ preventiveTasks: next });
    },

    setPreventiveActions: (updater: StateUpdater<IPreventiveActionCatalogItem[]>) => {
      const prev = get().preventiveActions || [];
      const next = resolveUpdate(updater, prev);
      trackRemovedEntityIds('preventiveActions', prev, next);
      DataGateway.savePreventiveActions(next);
      set({ preventiveActions: next });
    },

    setPreventiveGuides: (updater: StateUpdater<IPreventiveGuideCatalogItem[]>) => {
      const prev = get().preventiveGuides || [];
      const next = resolveUpdate(updater, prev);
      trackRemovedEntityIds('preventiveGuides', prev, next);
      DataGateway.savePreventiveGuides(next);
      set({ preventiveGuides: next });
    },

    setPreventivePlans: (updater: StateUpdater<IPreventivePlanCatalogItem[]>) => {
      const prev = get().preventivePlans || [];
      const next = resolveUpdate(updater, prev);
      trackRemovedEntityIds('preventivePlans', prev, next);
      DataGateway.savePreventivePlans(next);
      set({ preventivePlans: next });
    },

    setPreventiveExecutions: (updater: StateUpdater<PreventiveExecutionRecord[]>) => {
      const prev = get().preventiveExecutions || [];
      const next = resolveUpdate(updater, prev);
      trackRemovedEntityIds('preventiveExecutions', prev, next);
      DataGateway.savePreventiveExecutions(next);
      set({ preventiveExecutions: next });
    },

    setMeterReadings: (updater: StateUpdater<IMeterReading[]>) => {
      const prev = get().meterReadings || [];
      const next = resolveUpdate(updater, prev);
      trackRemovedEntityIds('meterReadings', prev, next);
      DataGateway.saveMeterReadings(next);
      set({ meterReadings: next });
    },

    handleRecordMeterReading: (payload: MeterReadingRecordPayload) => {
      if (!payload || !payload.machineId) return null;
      if (!canExecutePreventiveSession()) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleRecordMeterReading');
        return null;
      }
      if (isMachineArchivedByCode(get().machines || [], payload.machineId)) {
        Logger.warn(
          `[PreventiveSlice] Refused meter reading on archived machine: ${payload.machineId}`
        );
        return null;
      }
      const result = MeterService.recordReading(
        payload,
        get().meterReadings || [],
        get().machines || [],
        get().preventiveTasks || []
      );
      MeterService.saveReadings(result.updatedReadings);
      set({ meterReadings: result.updatedReadings });
      get().setMachines(result.updatedMachines);
      get().setPreventiveTasks(result.updatedTasks);

      if (result.newReading.isMeterReset) {
        const actor = resolveActiveActorContext();
        get().appendAuditEvent({
          actorId: actor.actorId,
          actorName: actor.actorName,
          actorRole: actor.actorRole,
          actionType: 'METER_RESET_RECORDED',
          entityType: 'METER_READING',
          entityId: result.newReading.id,
          before: { valeur: result.newReading.valeur_precedente, machineId: result.newReading.machineId },
          after: {
            valeur: result.newReading.valeur,
            unite: result.newReading.unite,
            commentaire: result.newReading.commentaire,
          },
        });
      }
      return result.newReading;
    },

    handleBatchRecordMeterReadings: (readingsPayload: MeterReadingRecordPayload[]) => {
      if (!Array.isArray(readingsPayload) || readingsPayload.length === 0) return [];
      if (!canExecutePreventiveSession()) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleBatchRecordMeterReadings');
        return [];
      }
      const recorded: IMeterReading[] = [];
      let currReadings = get().meterReadings || [];
      let currMachines = get().machines || [];
      let currTasks = get().preventiveTasks || [];

      for (const payload of readingsPayload) {
        if (!payload || !payload.machineId) continue;
        if (isMachineArchivedByCode(currMachines, payload.machineId)) {
          Logger.warn(
            `[PreventiveSlice] Skipped batch meter reading on archived machine: ${payload.machineId}`
          );
          continue;
        }
        const result = MeterService.recordReading(payload, currReadings, currMachines, currTasks);
        currReadings = result.updatedReadings;
        currMachines = result.updatedMachines;
        currTasks = result.updatedTasks;
        recorded.push(result.newReading);
      }

      if (recorded.length > 0) {
        MeterService.saveReadings(currReadings);
        set({ meterReadings: currReadings });
        get().setMachines(currMachines);
        get().setPreventiveTasks(currTasks);
      }
      return recorded;
    },

    handleUpdateTask: (id, updates) => {
      if (!canManagePreventiveSession()) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleUpdateTask');
        return;
      }
      const patchedMachineId = (updates as any)?.id_machine ?? (updates as any)?.machine;
      if (patchedMachineId && isMachineArchivedByCode(get().machines || [], patchedMachineId)) {
        Logger.warn(
          `[PreventiveSlice] Refused retargeting PM task onto archived machine: ${patchedMachineId}`
        );
        return;
      }
      const prevTask = (get().preventiveTasks || []).find((t) => String(t.id) === String(id));
      const specOverrideKeys = [
        'titre',
        'composant',
        'consigne',
        'action_code',
        'iso_activity_code',
        'strategy_type',
        'machine_condition',
        'acceptance_criteria',
        'frequence',
        'compteur_seuil_intervalle',
        'duree_estimee',
        'pdr_ref',
        'pdr_requises',
      ];
      const touchesInheritedSpec =
        Boolean(prevTask?.inherited_from_comp_template_id) &&
        specOverrideKeys.some((key) => Object.prototype.hasOwnProperty.call(updates || {}, key));

      const hasStrategyUpdate = Object.prototype.hasOwnProperty.call(
        updates || {},
        'strategy_type'
      );
      const hasIsoActivityUpdate = Object.prototype.hasOwnProperty.call(
        updates || {},
        'iso_activity_code'
      );
      const {
        strategy_type: rawStrategy,
        iso_activity_code: rawIsoActivity,
        ...restUpdates
      } = updates || {};
      const normalizedStrategy = hasStrategyUpdate
        ? normalizeEn13306StrategyType(rawStrategy)
        : undefined;
      const normalizedIsoActivity = hasIsoActivityUpdate
        ? normalizeIsoActivityCode(rawIsoActivity)
        : undefined;

      get().setPreventiveTasks((prev) =>
        (prev || []).map((t) => {
          if (String(t.id) !== String(id)) return t;
          const nextTask: PreventiveTaskItem = {
            ...t,
            ...restUpdates,
            ...(touchesInheritedSpec ? { is_customized_override: true } : {}),
            updated_at: new Date().toISOString(),
          };
          if (hasStrategyUpdate) {
            if (normalizedStrategy) {
              nextTask.strategy_type = normalizedStrategy;
            } else {
              delete nextTask.strategy_type;
            }
          }
          if (hasIsoActivityUpdate) {
            if (normalizedIsoActivity) {
              nextTask.iso_activity_code = normalizedIsoActivity;
            } else {
              delete nextTask.iso_activity_code;
            }
          }
          return nextTask;
        })
      );
      if (prevTask) {
        const actor = resolveActiveActorContext();
        get().appendAuditEvent({
          actorId: actor.actorId,
          actorName: actor.actorName,
          actorRole: actor.actorRole,
          actionType: 'PREVENTIVE_TASK_UPDATED',
          entityType: 'PREVENTIVE_TASK',
          entityId: String(id),
          before: { etat: prevTask.etat, frequence: prevTask.frequence, prochaine_echeance: prevTask.prochaine_echeance },
          after: updates as Record<string, unknown>,
        });
      }
    },

    handleDeleteTask: (id) => {
      if (!canManagePreventiveSession()) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleDeleteTask');
        return;
      }
      const prevTask = (get().preventiveTasks || []).find((t) => String(t.id) === String(id));
      get().setPreventiveTasks((prev) =>
        (prev || []).filter((t) => String(t.id) !== String(id))
      );
      if (prevTask) {
        const actor = resolveActiveActorContext();
        get().appendAuditEvent({
          actorId: actor.actorId,
          actorName: actor.actorName,
          actorRole: actor.actorRole,
          actionType: 'PREVENTIVE_TASK_DELETED',
          entityType: 'PREVENTIVE_TASK',
          entityId: String(id),
          before: {
            code: prevTask.code,
            id_machine: prevTask.id_machine,
            composant: prevTask.composant,
          },
          after: null,
        });
      }
    },

    handleUpdateTaskCounter: (id, newCounterValue) => {
      if (!canExecutePreventiveSession()) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleUpdateTaskCounter');
        return;
      }
      const currentTasks = get().preventiveTasks || [];
      const numericVal = Number(newCounterValue || 0);
      const target = currentTasks.find((t) => String(t.id) === String(id));
      const targetMachine = String(target?.id_machine || '').trim().toUpperCase();

      // Route through MeterService SSOT so machines, meterReadings, and preventiveTasks stay synchronized
      if (targetMachine) {
        const actor = resolveActiveActorContext();
        get().handleRecordMeterReading({
          machineId: targetMachine,
          valeur: numericVal,
          unite: (target?.compteur_unite as any) || 'Heures',
          releve_par: actor.actorName,
          source: 'MANUEL',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const updated = currentTasks.map((t) => {
        if (String(t.id) !== String(id)) return t;
        const isCounter =
          t.type_declencheur === 'COMPTEUR' ||
          t.type_declencheur === 'HYBRIDE' ||
          Number(t.compteur_seuil_intervalle || 0) > 0;
        const evalRes = MeterService.evaluateTaskTrigger(t, numericVal);
        let etat = t.etat;
        const isAwaitingReview =
          t.etat === 'En attente validation' ||
          t.etat === 'À clarifier' ||
          t.validation_status === 'PENDING_VALIDATION' ||
          t.validation_status === 'NEEDS_CLARIFICATION';
        if (isCounter && !isAwaitingReview) {
          if (evalRes.isOverdue) etat = 'En retard';
          else if (evalRes.isWarning && (t.etat === 'Fait' || t.etat === 'En retard')) etat = 'À faire';
          else if (etat === 'En retard' && !evalRes.isOverdue) etat = 'À faire';
        }
        return {
          ...t,
          dernier_releve: numericVal,
          compteur_actuel: numericVal,
          etat,
          updated_at: nowIso,
        };
      });

      get().setPreventiveTasks(updated);
    },

    handleMarkTaskDone: (id, validationData: Record<string, any> = {}) => {
      if (!canExecutePreventiveSession(validationData?.actorRole)) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleMarkTaskDone');
        return undefined;
      }

      const currentTasks = get().preventiveTasks || [];
      const targetTaskBefore = currentTasks.find((t) => String(t.id) === String(id));
      if (!targetTaskBefore) {
        Logger.warn(`[PreventiveSlice] Refused handleMarkTaskDone: task not found (${id})`);
        return undefined;
      }
      if (isMachineArchivedByCode(get().machines || [], targetTaskBefore.id_machine)) {
        Logger.warn(
          `[PreventiveSlice] Refused handleMarkTaskDone on archived machine: ${targetTaskBefore.id_machine}`
        );
        return undefined;
      }
      const actor = resolveActiveActorContext();

      // Server/Store-enforced Maker-Checker: Technicians / Operators CANNOT self-approve
      const forcePendingValidation =
        isFieldOnlyRole(validationData?.actorRole) ||
        validationData?.submitForValidation === true ||
        String(validationData?.validation_status || '').trim().toUpperCase() === 'PENDING_VALIDATION';

      const stockMap = new Map<string, any>();
      for (const s of get().rawStock || []) {
        const refKey = String(s?.ref || '').trim().toUpperCase();
        if (refKey) stockMap.set(refKey, s);
      }

      const rawSparesInput = Array.isArray(validationData?.sparesProposed)
        ? validationData.sparesProposed
        : Array.isArray(validationData?.usedPDR)
        ? validationData.usedPDR
        : Array.isArray(validationData?.sparesUsed)
        ? validationData.sparesUsed
        : Array.isArray(validationData?.pieces_utilisees)
        ? validationData.pieces_utilisees
        : Array.isArray(validationData?.pieces_proposees)
        ? validationData.pieces_proposees
        : [];
      const normalizedSpares = normalizePreventiveSparesList(rawSparesInput, stockMap);

      const skipDeduction = Boolean(validationData?.skipStockDeduction);
      const currentMovements = get().mouvements || [];
      const bonSaisi = String(
        validationData?.num_bon_saisi_par_tech ||
          validationData?.num_bon_sortie ||
          validationData?.code_bon_magasin ||
          validationData?.code_bon ||
          ''
      ).trim();

      // Pre-validate stock sufficiency BEFORE mutating any state on direct approval
      if (!forcePendingValidation && normalizedSpares.length > 0) {
        const stockCheck = validatePreventiveStockSufficiency(
          normalizedSpares,
          stockMap,
          currentMovements,
          bonSaisi,
          skipDeduction
        );
        if (!stockCheck.valid) {
          Logger.warn(`[PreventiveSlice] Blocked handleMarkTaskDone: ${stockCheck.reason}`);
          return undefined;
        }
      }

      const hasActiveSession = Boolean(resolveActiveSessionRole());
      const resolvedExecRoleForAttr =
        resolveAuthoritativeActorRole(validationData?.actorRole, actor.actorRole);
      const requestedExecutorName = String(
        validationData?.executed_by_name ||
          validationData?.technicien ||
          validationData?.technicien_realisateur ||
          validationData?.executorName ||
          validationData?.submitted_by_name ||
          targetTaskBefore?.responsable ||
          actor.actorName
      ).trim();

      const attribution = resolveDualAttribution({
        actor: {
          id: validationData?.actorId || actor.actorId,
          name: validationData?.actorName || actor.actorName,
          role: resolvedExecRoleForAttr,
        },
        hasActiveSession,
        requestedExecutorId: validationData?.executed_by_id || validationData?.id_technician,
        requestedExecutorName,
        requestedChannel: validationData?.entry_channel,
        coExecutors: validationData?.co_executors,
        technicians: get().technicians || [],
      });
      if (!attribution.allowed) {
        Logger.warn(
          `[PreventiveSlice] Proxy attribution blocked handleMarkTaskDone: ${attribution.reason}`
        );
        return undefined;
      }

      const executorName = String(
        attribution.fields.executed_by_name || requestedExecutorName || actor.actorName
      ).trim();

      const hseEval = evaluateHseComplianceForExecutor({
        technician: attribution.resolvedTechnician || null,
        technicianId: attribution.fields.executed_by_id,
        technicianName: executorName,
        registryHabilitations: get().technicianHabilitations || [],
        interventionOrTask: {
          consigne: String(targetTaskBefore?.consigne || ''),
          description: String(targetTaskBefore?.type_intervention || targetTaskBefore?.description || ''),
          requires_loto: Boolean((targetTaskBefore as any)?.requires_loto || validationData?.requires_loto),
          required_habilitations: (targetTaskBefore as any)?.required_habilitations || validationData?.required_habilitations,
        },
      });
      const hseWarningCodes = [...hseEval.expiredCodes, ...hseEval.missingCodes];
      const wantsHseOverride = validationData?.hse_override === true;
      const hseOverrideAllowed = wantsHseOverride && canApplyHseOverride(resolvedExecRoleForAttr);
      if (wantsHseOverride && !hseOverrideAllowed) {
        Logger.warn('[PreventiveSlice] Blocked unauthorized HSE habilitation override attempt');
        return undefined;
      }
      const hseOverrideReason = hseOverrideAllowed
        ? String(validationData?.hse_override_reason || 'Dérogation HSE saisie par coordinateur').trim()
        : undefined;

      const resolvedLaborRate = resolvePreventiveLaborRate(
        get().technicians || [],
        attribution.fields.executed_by_id || validationData?.id_technician || executorName,
        validationData?.taux_horaire ?? validationData?.laborRate
      );

      // Wave 2 Pillar 2A: Structured PM Checklist evaluation & deterministic Auto-DI trigger
      const taskChecklistItems = Array.isArray(targetTaskBefore?.checklist_items)
        ? targetTaskBefore.checklist_items
        : [];
      const submittedChecklistRaw = Array.isArray(validationData?.checklist_results)
        ? validationData.checklist_results
        : null;
      const checklistEval =
        taskChecklistItems.length > 0 || (submittedChecklistRaw && submittedChecklistRaw.length > 0)
          ? evaluatePmChecklistExecution(taskChecklistItems, submittedChecklistRaw, {
              taskCode: String(targetTaskBefore?.code || id),
              machineCode: String(targetTaskBefore?.id_machine || ''),
              composant: String(targetTaskBefore?.composant || ''),
            })
          : null;

      const checklistTriggeredAutoDi = Boolean(checklistEval?.shouldAutoTriggerDi);
      const effectiveCreateFollowUpDi =
        Boolean(validationData?.createFollowUpDi || validationData?.request_followup_di) ||
        checklistTriggeredAutoDi;
      const customFollowUpText = String(
        validationData?.followUpDiAnomalie || validationData?.followUpDiDescription || ''
      ).trim();
      const effectiveFollowUpAnomalie =
        checklistTriggeredAutoDi &&
        (!customFollowUpText ||
          customFollowUpText.length < 15 ||
          !customFollowUpText.includes('[AUTO-DI CHECKLIST]'))
          ? customFollowUpText &&
            customFollowUpText !== String(validationData?.observations || '').trim()
            ? `${checklistEval!.failureSummary} — ${customFollowUpText}`
            : checklistEval!.failureSummary
          : customFollowUpText;
      const effectiveFollowUpPriorite = String(
        validationData?.followUpDiPriorite ||
          (checklistTriggeredAutoDi ? checklistEval!.recommendedDiPriority : 'HAUTE')
      ).trim();

      const enrichedValidationData: Record<string, any> = {
        ...validationData,
        ...attribution.fields,
        technicien: executorName,
        taux_horaire: resolvedLaborRate,
        laborRate: resolvedLaborRate,
        sparesUsed: normalizedSpares,
        sparesProposed: normalizedSpares,
        usedPDR: normalizedSpares,
        skipStockDeduction: skipDeduction,
        ...(checklistEval
          ? {
              checklist_results: checklistEval.normalizedResponses,
              checklist_summary: checklistEval.summary,
              ...(checklistEval.hasFailures ? { hasAnomaly: true } : {}),
            }
          : {}),
        ...(effectiveCreateFollowUpDi
          ? {
              createFollowUpDi: true,
              followUpDiAnomalie: effectiveFollowUpAnomalie,
              followUpDiPriorite: effectiveFollowUpPriorite,
            }
          : {}),
        ...(hseWarningCodes.length > 0 ? { hse_warning_codes: hseWarningCodes } : {}),
        ...(hseOverrideAllowed
          ? {
              hse_override: true,
              hse_override_reason: hseOverrideReason,
            }
          : {
              hse_override: undefined,
              hse_override_reason: undefined,
            }),
        ...(forcePendingValidation
          ? {
              submitForValidation: true,
              validation_status: 'PENDING_VALIDATION',
              submitted_by_id: String(
                hasActiveSession
                  ? attribution.fields.recorded_by_id || actor.actorId
                  : validationData?.submitted_by_id || actor.actorId
              ),
              submitted_by_name: String(
                hasActiveSession
                  ? attribution.fields.recorded_by_name || actor.actorName
                  : validationData?.submitted_by_name || executorName || actor.actorName
              ),
            }
          : {
              submitForValidation: false,
              validation_status: 'APPROVED',
              validated_by_id: String(validationData?.validated_by_id || actor.actorId),
              validated_by_name: String(validationData?.validated_by_name || actor.actorName),
            }),
      };

      // Keep TaskService storage aligned with Zustand store before executing markTaskAsDone
      TaskService.saveTasks(currentTasks);
      ExecutionService.saveExecutions(get().preventiveExecutions || []);

      const updatedTasks = TaskService.markTaskAsDone(id, enrichedValidationData);
      let updatedExecutions = ExecutionService.getExecutions();

      let latestExec =
        updatedExecutions.find((e) => String(e.taskId) === String(id)) || updatedExecutions[0] || null;

      if (latestExec && latestExec.validation_status === 'APPROVED') {
        const spares = Array.isArray(latestExec.sparesUsed) ? latestExec.sparesUsed : [];
        let emittedIds: string[] = Array.isArray(latestExec.emitted_movement_ids)
          ? [...latestExec.emitted_movement_ids]
          : [];

        if (!skipDeduction && spares.length > 0 && emittedIds.length === 0) {
          const bonCode = String(
            bonSaisi || latestExec.num_bon_saisi_par_tech || `BS-PRV-${latestExec.taskId}`
          ).trim();
          const newMovements: IMouvement[] = spares
            .filter(
              (sp) =>
                sp &&
                sp.ref &&
                Number(sp.qty) > 0 &&
                !isPartAlreadyDeductedByStoreBon(currentMovements, bonSaisi || bonCode, sp.ref)
            )
            .map((sp) => {
              const mvtId = safeId('MVT');
              emittedIds.push(mvtId);
              return {
                id: mvtId,
                code_bon: bonCode,
                ...(bonSaisi ? { num_bon_saisi_par_tech: bonSaisi } : {}),
                source_preventive_execution_id: latestExec!.id,
                ...(latestExec!.taskId ? { source_preventive_task_id: latestExec!.taskId } : {}),
                ...(latestExec!.recorded_by_id ? { recorded_by_id: latestExec!.recorded_by_id } : {}),
                ...(latestExec!.recorded_by_name ? { recorded_by_name: latestExec!.recorded_by_name } : {}),
                ...(latestExec!.recorded_by_role ? { recorded_by_role: latestExec!.recorded_by_role } : {}),
                ...(latestExec!.executed_by_id ? { executed_by_id: latestExec!.executed_by_id } : {}),
                ...(latestExec!.executed_by_name ? { executed_by_name: latestExec!.executed_by_name } : {}),
                ...(latestExec!.entry_channel ? { entry_channel: latestExec!.entry_channel } : {}),
                type: 'Sortie Interne',
                ref: sp.ref,
                designation: sp.designation || sp.ref,
                quantite: Number(sp.qty),
                date: latestExec!.executedAt || new Date().toISOString().slice(0, 10),
                technicien: latestExec!.executed_by_name || latestExec!.executorName,
                id_machine_registered: latestExec!.machineCode,
                id_zone: latestExec!.zone,
                action_id: 'PREVENTIVE',
                prix_unitaire: Number(sp.unitPrice || 0),
              };
            });

          if (newMovements.length > 0) {
            get().setMouvements((prev) => [...newMovements, ...(prev || [])]);
          }
        }

        // N4 Closed-Loop: Reset wear counter in machineElementsLedger for approved preventive spares on target machine
        const targetPmMachine = String(
          latestExec.machineCode || targetTaskBefore?.id_machine || ''
        ).trim();
        if (targetPmMachine && spares.length > 0 && typeof get().setMachineElementsLedger === 'function') {
          const targetMachObj = (get().machines || []).find(
            (m: any) =>
              String(m?.id_machine_registered || m?.code_machine || m?.id || '')
                .trim()
                .toUpperCase() === targetPmMachine.toUpperCase()
          );
          const execCounter = Number(
            validationData?.compteur_releve ??
              validationData?.dernier_releve ??
              (targetMachObj as any)?.compteur_actuel ??
              (targetMachObj as any)?.compteur ??
              0
          );
          let currLedger = get().machineElementsLedger || [];
          let ledgerChanged = false;
          const installDate = String(latestExec.executedAt || new Date().toISOString().slice(0, 10));
          const techName = String(latestExec.executorName || actor.actorName).trim();
          for (const sp of spares) {
            if (!sp?.ref || !(Number(sp.qty) > 0)) continue;
            const { updatedElement, updatedLedger } = applyReplacementMovementToLedger(currLedger, {
              id_machine_registered: targetPmMachine,
              ref: sp.ref,
              date: installDate,
              technicien: techName,
              ...(execCounter > 0 ? { compteur_installation: execCounter } : {}),
            });
            if (updatedElement) {
              currLedger = updatedLedger as any;
              ledgerChanged = true;
            }
          }
          if (ledgerChanged) {
            get().setMachineElementsLedger(currLedger as any);
          }
        }

        // Honor createFollowUpDi (manual or structured checklist failure) on direct Admin/Supervisor completion!
        let generatedDiId = latestExec.generated_di_id ? String(latestExec.generated_di_id) : undefined;
        if (effectiveCreateFollowUpDi && !generatedDiId) {
          const targetTaskAfter = updatedTasks.find((t: any) => String(t.id) === String(id));
          const diDescription = String(
            effectiveFollowUpAnomalie ||
              latestExec.notes ||
              `Anomalie détectée lors du préventif ${targetTaskAfter?.code || latestExec.taskId}`
          ).trim();
          const createdDi = get().handleAddDemandeIntervention({
            code_machine: String(latestExec.machineCode || targetTaskAfter?.id_machine || '').trim(),
            id_zone: latestExec.zone || targetTaskAfter?.id_zone || '',
            zone: latestExec.zone || targetTaskAfter?.id_zone || '',
            anomalie: diDescription,
            priorite: effectiveFollowUpPriorite || 'HAUTE',
            source: 'AUTO_DI_PREVENTIF',
            source_preventive_execution_id: latestExec.id,
            source_preventive_task_id: latestExec.taskId,
            intervenant: latestExec.executorName || actor.actorName,
          });
          if (createdDi?.id) {
            generatedDiId = String(createdDi.id);
            if (checklistTriggeredAutoDi && checklistEval) {
              get().appendAuditEvent({
                actorId: latestExec.recorded_by_id || actor.actorId,
                actorName: latestExec.recorded_by_name || actor.actorName,
                actorRole: latestExec.recorded_by_role || String(resolvedExecRoleForAttr || actor.actorRole),
                actionType: 'PREVENTIVE_CHECKLIST_FAILED_AUTO_DI',
                entityType: 'PREVENTIVE_EXECUTION',
                entityId: latestExec.id,
                before: null,
                after: {
                  taskId: latestExec.taskId,
                  machineCode: latestExec.machineCode,
                  generatedDiId,
                  priority: effectiveFollowUpPriorite,
                  checklistSummary: checklistEval.summary,
                  failedCheckpoints: checklistEval.failedItems.map((fi) => ({
                    itemId: fi.itemId,
                    label: fi.label,
                    numericValue: fi.numericValue,
                    outOfRange: fi.outOfRange,
                    note: fi.note,
                  })),
                },
                meta: {
                  summary: `Auto-DI ${generatedDiId} déclenchée par checklist préventive (${checklistEval.summary.nok} NOK sur ${latestExec.machineCode})`,
                },
              });
            }
          }
        }

        latestExec = {
          ...latestExec,
          stock_deducted: !skipDeduction && emittedIds.length > 0,
          skip_stock_deduction: skipDeduction,
          emitted_movement_ids: emittedIds,
          ...(generatedDiId ? { generated_di_id: generatedDiId } : {}),
        };
        updatedExecutions = updatedExecutions.map((e) =>
          String(e.id) === String(latestExec!.id) ? latestExec! : e
        );
        ExecutionService.saveExecutions(updatedExecutions);
      }

      get().setPreventiveTasks(updatedTasks);
      get().setPreventiveExecutions(updatedExecutions);

      // Update machine counter & record MeterReading ONLY on APPROVED execution (NEVER on PENDING_VALIDATION!)
      const releveNum = Number(
        validationData?.compteur_releve ?? validationData?.dernier_releve ?? 0
      );
      if (latestExec && latestExec.validation_status === 'APPROVED' && releveNum > 0) {
        const targetTask = updatedTasks.find((t: any) => String(t.id) === String(id));
        const targetMachineKey = String(
          targetTask?.id_machine || latestExec?.machineCode || ''
        )
          .trim()
          .toUpperCase();
        if (targetMachineKey) {
          try {
            const meterRes = MeterService.recordReading(
              {
                machineId: targetMachineKey,
                valeur: releveNum,
                unite: (targetTask?.compteur_unite as any) || 'Heures',
                date_releve: latestExec.executedAt || new Date().toISOString().slice(0, 10),
                releve_par: latestExec.executorName || actor.actorName,
                source: 'PREVENTIVE_EXECUTION',
                commentaire: `Exécution préventive ${targetTask?.code || id}`,
              },
              get().meterReadings || [],
              get().machines || [],
              [] // Avoid overwriting freshly-advanced task thresholds
            );
            MeterService.saveReadings(meterRes.updatedReadings);
            set({ meterReadings: meterRes.updatedReadings });
            get().setMachines(meterRes.updatedMachines);
          } catch (meterErr) {
            Logger.warn('[PreventiveSlice] Skipped non-monotonic meter sync on task execution:', meterErr);
          }
        }
      }

      if (latestExec && latestExec.validation_status === 'APPROVED') {
        const resolvedExecRole =
          validationData?.actorRole !== undefined ? validationData.actorRole : actor.actorRole;
        const execDirectMode = resolveDirectExecutionModeForActor(resolvedExecRole);
        get().appendAuditEvent({
          actorId: String(validationData?.validated_by_id || actor.actorId),
          actorName: String(validationData?.validated_by_name || actor.actorName),
          actorRole: String(resolvedExecRole || actor.actorRole || ''),
          actionType: 'PREVENTIVE_EXECUTION_APPROVED',
          entityType: 'PREVENTIVE_EXECUTION',
          entityId: latestExec.id,
          before: { taskId: String(id), etat: targetTaskBefore?.etat },
          after: {
            validation_status: 'APPROVED',
            totalCost: latestExec.totalCost,
            stock_deducted: latestExec.stock_deducted,
            emitted_movement_ids: latestExec.emitted_movement_ids || [],
            ...(latestExec.generated_di_id ? { generated_di_id: latestExec.generated_di_id } : {}),
            ...(execDirectMode ? { executionMode: execDirectMode } : {}),
            ...(latestExec.recorded_by_name ? { recorded_by_name: latestExec.recorded_by_name } : {}),
            ...(latestExec.executed_by_name ? { executed_by_name: latestExec.executed_by_name } : {}),
            ...(latestExec.entry_channel ? { entry_channel: latestExec.entry_channel } : {}),
          },
        });
        if (execDirectMode === 'COORDINATOR_DIRECT') {
          get().appendAuditEvent({
            actorId: String(validationData?.validated_by_id || actor.actorId),
            actorName: String(validationData?.validated_by_name || actor.actorName),
            actorRole: String(resolvedExecRole || actor.actorRole || ''),
            actionType: 'COORDINATOR_DIRECT_EXECUTION',
            entityType: 'PREVENTIVE_EXECUTION',
            entityId: latestExec.id,
            before: { taskId: String(id), etat: targetTaskBefore?.etat },
            after: {
              executionMode: 'COORDINATOR_DIRECT',
              sourceAction: 'PREVENTIVE_EXECUTION_APPROVED',
              validation_status: 'APPROVED',
              emitted_movement_ids: latestExec.emitted_movement_ids || [],
              recorded_by_name: latestExec.recorded_by_name,
              executed_by_name: latestExec.executed_by_name,
              entry_channel: latestExec.entry_channel,
            },
          });
        }
      }

      if (latestExec && hseOverrideAllowed && !hseEval.compliant) {
        get().appendAuditEvent({
          actorId: attribution.fields.recorded_by_id || actor.actorId,
          actorName: attribution.fields.recorded_by_name || actor.actorName,
          actorRole: String(resolvedExecRoleForAttr || actor.actorRole || ''),
          actionType: 'HSE_HABILITATION_OVERRIDE',
          entityType: 'PREVENTIVE_EXECUTION',
          entityId: latestExec.id,
          before: { compliant: false, requiredCodes: hseEval.requiredCodes },
          after: {
            hse_override: true,
            hse_override_reason: hseOverrideReason,
            expiredCodes: hseEval.expiredCodes,
            missingCodes: hseEval.missingCodes,
            recorded_by_name: latestExec.recorded_by_name,
            executed_by_name: latestExec.executed_by_name,
            entry_channel: latestExec.entry_channel,
          },
          meta: {
            summary: `Dérogation HSE Préventif (${hseWarningCodes.join(', ')}) — Saisi par ${latestExec.recorded_by_name} • Exécuté par ${latestExec.executed_by_name}`,
          },
        });
      }

      return latestExec || undefined;
    },

    handleReviewPreventiveExecutionValidation: (
      executionId: string,
      decisionData: ValidationReviewDecisionPayload = {},
      onAddMouvement = null
    ) => {
      if (!canManagePreventiveSession(decisionData?.actorRole)) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleReviewPreventiveExecutionValidation');
        return null;
      }

      const currentExecs = get().preventiveExecutions || [];
      const existing = currentExecs.find((e) => String(e.id) === String(executionId));
      if (!existing) return null;
      if (
        String(existing.validation_status || '').toUpperCase() === 'APPROVED' ||
        existing.stock_deducted === true
      ) {
        return null;
      }

      const nowIso = new Date().toISOString();
      const actor = resolveActiveActorContext();
      const hasActiveSession = Boolean(resolveActiveSessionRole());
      const explicitValidatorId = decisionData?.validated_by_id || decisionData?.reviewer_id;
      const decision = String(decisionData?.decision || 'APPROVED').trim().toUpperCase();
      if (decision !== 'APPROVED' && decision !== 'REJECTED' && decision !== 'NEEDS_CLARIFICATION') {
        Logger.warn(`[PreventiveSlice] Rejected unrecognized validation decision: ${decision}`);
        return null;
      }
      const validatorId = String(explicitValidatorId || actor.actorId).trim();
      const validatorName = String(
        decisionData?.validated_by_name ||
          decisionData?.reviewer_name ||
          decisionData?.reviewerName ||
          actor.actorName
      ).trim();
      const validationNote = String(decisionData?.validation_note || decisionData?.notes || '').trim();

      if (decision === 'NEEDS_CLARIFICATION' || decision === 'REJECTED') {
        const nextStatus = decision === 'REJECTED' ? 'REJECTED' : 'NEEDS_CLARIFICATION';
        const updatedExec: PreventiveExecutionRecord = {
          ...existing,
          validation_status: nextStatus,
          validated_by_id: validatorId,
          validated_by_name: validatorName,
          validated_at: nowIso,
          validation_note: validationNote,
          stock_deducted: false,
        };

        get().setPreventiveExecutions((prev) =>
          (prev || []).map((e) => (String(e.id) === String(executionId) ? updatedExec : e))
        );

        get().setPreventiveTasks((prev) =>
          (prev || []).map((t) => {
            if (String(t.id) !== String(existing.taskId)) return t;
            return {
              ...t,
              etat: nextStatus === 'NEEDS_CLARIFICATION' ? 'À clarifier' : 'Rejeté',
              validation_status: nextStatus,
              validation_note: validationNote,
              pending_compteur_releve: undefined,
              updated_at: nowIso,
            };
          })
        );

        get().appendAuditEvent({
          actorId: validatorId,
          actorName: validatorName,
          actorRole: actor.actorRole,
          actionType: nextStatus === 'REJECTED' ? 'VALIDATION_REJECTED' : 'VALIDATION_NEEDS_CLARIFICATION',
          entityType: 'PREVENTIVE_EXECUTION',
          entityId: existing.id,
          before: { validation_status: existing.validation_status },
          after: { validation_status: nextStatus, validation_note: validationNote },
        });
        return updatedExec;
      }

      // Enforce Segregation of Duties (SoD): submitter cannot approve their own preventive execution
      const resolvedValidatorRole =
        decisionData?.actorRole !== undefined ? decisionData.actorRole : actor.actorRole;
      if (
        isMakerCheckerSelfApproval({
          submitterId: existing.submitted_by_id,
          submitterName: existing.submitted_by_name || existing.executorName,
          validatorId,
          validatorName,
          hasExplicitValidatorId: Boolean(explicitValidatorId),
          hasActiveSession,
          actorRole: resolvedValidatorRole,
        })
      ) {
        Logger.warn('[PreventiveSlice] SoD blocked self-approval on preventive execution', {
          executionId: String(executionId),
          validatorId,
        });
        return null;
      }

      // APPROVED branch
      const stockMap = new Map<string, any>();
      for (const s of get().rawStock || []) {
        const refKey = String(s?.ref || '').trim().toUpperCase();
        if (refKey) stockMap.set(refKey, s);
      }

      const rawApproved = Array.isArray(decisionData?.approvedSpares)
        ? decisionData.approvedSpares
        : Array.isArray(decisionData?.sparesUsed)
        ? decisionData.sparesUsed
        : existing.sparesProposed || [];

      const sparesUsed = normalizePreventiveSparesList(rawApproved, stockMap);
      const claimedSpares = normalizePreventiveSparesList(existing.sparesProposed || [], stockMap);
      const sparesKey = (list: Array<{ ref: string; qty: number }>) =>
        list
          .map((s) => `${String(s.ref || '').trim().toUpperCase()}:${Number(s.qty || 0)}`)
          .sort((a, b) => String(a).localeCompare(String(b)))
          .join('|');
      const editedByAdmin =
        (Array.isArray(decisionData?.approvedSpares) || Array.isArray(decisionData?.sparesUsed)) &&
        sparesKey(claimedSpares) !== sparesKey(sparesUsed);
      const skipDeduction = Boolean(decisionData?.skipStockDeduction || existing.skip_stock_deduction);
      const currentMovements = get().mouvements || [];
      const explicitStoreBon = String(
        decisionData?.code_bon_magasin || existing.num_bon_saisi_par_tech || ''
      ).trim();
      const bonCode = explicitStoreBon || `BS-PRV-${existing.id || existing.taskId}`;

      const stockCheck = validatePreventiveStockSufficiency(
        sparesUsed,
        stockMap,
        currentMovements,
        explicitStoreBon,
        skipDeduction
      );
      if (!stockCheck.valid) {
        Logger.warn(`[PreventiveSlice] Blocked review approval: ${stockCheck.reason}`);
        return null;
      }

      const sparesCost = Number(
        sparesUsed.reduce((sum, s) => sum + s.qty * (s.unitPrice || 0), 0).toFixed(2)
      );
      const resolvedLaborRate = resolvePreventiveLaborRate(
        get().technicians || [],
        existing.executed_by_id || existing.executed_by_name || existing.executorName,
        existing.laborRate
      );
      const laborCost = ((Number(existing.durationMinutes) || 15) / 60) * resolvedLaborRate;
      const totalCost = Number((sparesCost + laborCost).toFixed(2));

      const emittedIds: string[] = [];
      const newMovements: IMouvement[] = skipDeduction
        ? []
        : sparesUsed
            .filter(
              (sp) =>
                !isPartAlreadyDeductedByStoreBon(
                  currentMovements,
                  explicitStoreBon,
                  sp.ref,
                  existing.id
                )
            )
            .map((sp) => {
              const mvtId = safeId('MVT');
              emittedIds.push(mvtId);
              return {
                id: mvtId,
                code_bon: bonCode,
                num_bon_saisi_par_tech: existing.num_bon_saisi_par_tech,
                source_preventive_execution_id: existing.id,
                type: 'Sortie Interne',
                ref: sp.ref,
                designation: sp.designation,
                quantite: sp.qty,
                date: existing.executedAt || nowIso.slice(0, 10),
                technicien: existing.executorName,
                id_machine_registered: existing.machineCode,
                id_zone: existing.zone,
                action_id: 'PREVENTIVE',
                prix_unitaire: sp.unitPrice,
              };
            });

      if (newMovements.length > 0) {
        get().setMouvements((prev) => [...newMovements, ...(prev || [])]);
        if (typeof onAddMouvement === 'function') {
          for (const mv of newMovements) {
            onAddMouvement(mv);
          }
        }
      }

      // N4 Closed-Loop: Reset wear counter in machineElementsLedger for approved preventive spares on target machine
      const targetApprovedPmMachine = String(existing.machineCode || '').trim();
      if (targetApprovedPmMachine && sparesUsed.length > 0 && typeof get().setMachineElementsLedger === 'function') {
        const targetMachObj = (get().machines || []).find(
          (m: any) =>
            String(m?.id_machine_registered || m?.code_machine || m?.id || '')
              .trim()
              .toUpperCase() === targetApprovedPmMachine.toUpperCase()
        );
        const execCounter = Number(
          decisionData?.compteur_releve ??
            existing.compteur_releve ??
            (targetMachObj as any)?.compteur_actuel ??
            (targetMachObj as any)?.compteur ??
            0
        );
        let currLedger = get().machineElementsLedger || [];
        let ledgerChanged = false;
        const installDate = String(existing.executedAt || nowIso.slice(0, 10));
        const techName = String(existing.executorName || validatorName).trim();
        for (const sp of sparesUsed) {
          if (!sp?.ref || !(Number(sp.qty) > 0)) continue;
          const { updatedElement, updatedLedger } = applyReplacementMovementToLedger(currLedger, {
            id_machine_registered: targetApprovedPmMachine,
            ref: sp.ref,
            date: installDate,
            technicien: techName,
            ...(execCounter > 0 ? { compteur_installation: execCounter } : {}),
          });
          if (updatedElement) {
            currLedger = updatedLedger as any;
            ledgerChanged = true;
          }
        }
        if (ledgerChanged) {
          get().setMachineElementsLedger(currLedger as any);
        }
      }

      const targetTask = (get().preventiveTasks || []).find(
        (t) => String(t.id) === String(existing.taskId)
      );

      let generatedDiId = existing.generated_di_id ? String(existing.generated_di_id) : undefined;
      const hadChecklistFailures = Number(existing.checklist_summary?.nok || 0) > 0;
      const shouldCreateFollowUpDiOnApproval =
        (decisionData?.createFollowUpDi === true ||
          (hadChecklistFailures && decisionData?.createFollowUpDi !== false)) &&
        !generatedDiId;

      if (shouldCreateFollowUpDiOnApproval) {
        const diDescription = String(
          decisionData?.followUpDiAnomalie ||
            decisionData?.followUpDiDescription ||
            existing.followUpDiAnomalie ||
            existing.notes ||
            `Anomalie détectée lors du préventif ${targetTask?.code || existing.taskId}`
        ).trim();
        const diPriority = String(
          decisionData?.followUpDiPriorite || existing.followUpDiPriorite || 'HAUTE'
        ).trim();
        const createdDi = get().handleAddDemandeIntervention({
          code_machine: String(existing.machineCode || targetTask?.id_machine || '').trim(),
          id_zone: existing.zone || targetTask?.id_zone || '',
          zone: existing.zone || targetTask?.id_zone || '',
          anomalie: diDescription,
          priorite: diPriority,
          source: 'AUTO_DI_PREVENTIF',
          source_preventive_execution_id: existing.id,
          source_preventive_task_id: existing.taskId,
          intervenant: existing.executorName || validatorName,
        });
        if (createdDi?.id) {
          generatedDiId = String(createdDi.id);
          if (hadChecklistFailures) {
            get().appendAuditEvent({
              actorId: validatorId,
              actorName: validatorName,
              actorRole: String(resolvedValidatorRole || actor.actorRole),
              actionType: 'PREVENTIVE_CHECKLIST_FAILED_AUTO_DI',
              entityType: 'PREVENTIVE_EXECUTION',
              entityId: existing.id,
              before: null,
              after: {
                taskId: existing.taskId,
                machineCode: existing.machineCode,
                generatedDiId,
                priority: diPriority,
                checklistSummary: existing.checklist_summary,
              },
              meta: {
                summary: `Auto-DI ${generatedDiId} validée sur checklist préventive (${existing.checklist_summary?.nok || 0} NOK sur ${existing.machineCode})`,
              },
            });
          }
        }
      }

      const approvedMeterReading = Number(
        decisionData?.compteur_releve ??
          existing.compteur_releve ??
          targetTask?.pending_compteur_releve ??
          0
      );

      const updatedExec: PreventiveExecutionRecord = {
        ...existing,
        laborRate: resolvedLaborRate,
        laborCost: Number(laborCost.toFixed(2)),
        sparesUsed,
        sparesCost,
        totalCost,
        ...(approvedMeterReading > 0 ? { compteur_releve: approvedMeterReading } : {}),
        validation_status: 'APPROVED',
        validated_by_id: validatorId,
        validated_by_name: validatorName,
        validated_at: nowIso,
        validation_note: validationNote,
        validated_with_edits: editedByAdmin,
        stock_deducted: !skipDeduction && emittedIds.length > 0,
        skip_stock_deduction: skipDeduction,
        emitted_movement_ids: emittedIds,
        ...(generatedDiId ? { generated_di_id: generatedDiId } : {}),
      };

      get().setPreventiveExecutions((prev) =>
        (prev || []).map((e) => (String(e.id) === String(executionId) ? updatedExec : e))
      );

      const targetMachineCode = String(
        existing.machineCode || targetTask?.id_machine || ''
      )
        .trim()
        .toUpperCase();

      get().setPreventiveTasks((prev) =>
        (prev || []).map((t) => {
          const isTarget = String(t.id) === String(existing.taskId);
          const isSiblingSameMachine =
            !isTarget &&
            Boolean(targetMachineCode) &&
            String(t.id_machine || '').trim().toUpperCase() === targetMachineCode;

          if (isSiblingSameMachine && approvedMeterReading > 0) {
            const isSiblingCounter =
              t.type_declencheur === 'COMPTEUR' ||
              t.type_declencheur === 'HYBRIDE' ||
              Number(t.compteur_seuil_intervalle || 0) > 0;
            const siblingAwaitingReview =
              t.etat === 'En attente validation' ||
              t.etat === 'À clarifier' ||
              t.validation_status === 'PENDING_VALIDATION' ||
              t.validation_status === 'NEEDS_CLARIFICATION';
            if (isSiblingCounter) {
              const evalRes = MeterService.evaluateTaskTrigger(t, approvedMeterReading);
              let siblingEtat = t.etat;
              if (!siblingAwaitingReview) {
                if (evalRes.isOverdue) siblingEtat = 'En retard';
                else if (evalRes.isWarning && (t.etat === 'Fait' || t.etat === 'En retard')) {
                  siblingEtat = 'À faire';
                } else if (t.etat === 'En retard' && !evalRes.isOverdue) {
                  siblingEtat = 'À faire';
                }
              }
              return {
                ...t,
                dernier_releve: approvedMeterReading,
                compteur_actuel: approvedMeterReading,
                etat: siblingEtat,
                compteur_statut_declenchement: evalRes.status,
                compteur_restant: evalRes.remainingValue,
                updated_at: nowIso,
              };
            }
            return {
              ...t,
              dernier_releve: approvedMeterReading,
              compteur_actuel: approvedMeterReading,
              updated_at: nowIso,
            };
          }
          if (!isTarget) return t;

          const prevCost = Number(t.cout_cumule || 0);
          const dateRealisation = existing.executedAt || nowIso.slice(0, 10);
          const previousDue = String(
            t.prochaine_echeance || t.nextDueDate || t.date_echeance || ''
          );
          const nextDue = computeNextDueDateForMode(
            dateRealisation,
            t.frequence,
            String(t.mode_calcul_recurrence || ''),
            previousDue
          );

          const isCounterTask =
            t.type_declencheur === 'COMPTEUR' ||
            t.type_declencheur === 'HYBRIDE' ||
            Number(t.compteur_seuil_intervalle || 0) > 0;
          const effectiveReading =
            approvedMeterReading > 0
              ? approvedMeterReading
              : isCounterTask
              ? Math.max(0, Number(t.compteur_actuel ?? t.dernier_releve ?? 0))
              : 0;
          const meterAdvancement =
            isCounterTask && effectiveReading > 0
              ? {
                  dernier_releve: effectiveReading,
                  ...MeterService.advanceTaskThresholdOnExecution(t, effectiveReading),
                }
              : approvedMeterReading > 0
              ? {
                  dernier_releve: approvedMeterReading,
                  compteur_actuel: approvedMeterReading,
                }
              : {};

          return {
            ...t,
            etat: 'Fait',
            validation_status: 'APPROVED',
            last_pending_execution_id: '',
            pending_compteur_releve: undefined,
            validated_by_id: validatorId,
            validated_by_name: validatorName,
            validated_at: nowIso,
            validation_note: validationNote,
            derniere_realisation: dateRealisation,
            lastExecutedAt: dateRealisation,
            ...(previousDue ? { echeance_precedente: previousDue } : {}),
            prochaine_echeance: nextDue,
            cout_cumule: Number((prevCost + totalCost).toFixed(2)),
            ...meterAdvancement,
            updated_at: nowIso,
          };
        })
      );

      // Sync machine counter & append MeterReading upon approval
      if (approvedMeterReading > 0 && targetMachineCode) {
        try {
          const meterRes = MeterService.recordReading(
            {
              machineId: targetMachineCode,
              valeur: approvedMeterReading,
              unite: (targetTask?.compteur_unite as any) || 'Heures',
              date_releve: existing.executedAt || nowIso.slice(0, 10),
              releve_par: existing.executorName || validatorName,
              source: 'PREVENTIVE_EXECUTION',
              commentaire: `Validation préventive ${targetTask?.code || existing.taskId}`,
            },
            get().meterReadings || [],
            get().machines || [],
            []
          );
          MeterService.saveReadings(meterRes.updatedReadings);
          set({ meterReadings: meterRes.updatedReadings });
          get().setMachines(meterRes.updatedMachines);
        } catch (meterErr) {
          Logger.warn('[PreventiveSlice] Skipped non-monotonic meter sync on approval:', meterErr);
        }
      }

      const reviewDirectExecMode = resolveDirectExecutionModeForActor(resolvedValidatorRole);
      get().appendAuditEvent({
        actorId: validatorId,
        actorName: validatorName,
        actorRole: String(resolvedValidatorRole || actor.actorRole || ''),
        actionType: 'VALIDATION_APPROVED',
        entityType: 'PREVENTIVE_EXECUTION',
        entityId: existing.id,
        before: {
          validation_status: existing.validation_status,
          ...(editedByAdmin
            ? {
                sparesProposed: claimedSpares.map((s) => ({ ref: s.ref, qty: s.qty })),
              }
            : {}),
        },
        after: {
          validation_status: 'APPROVED',
          validated_with_edits: editedByAdmin,
          ...(editedByAdmin
            ? {
                sparesUsed: sparesUsed.map((s) => ({ ref: s.ref, qty: s.qty })),
              }
            : {}),
          sparesCost,
          totalCost,
          emitted_movement_ids: emittedIds,
          ...(approvedMeterReading > 0 ? { compteur_releve: approvedMeterReading } : {}),
          ...(generatedDiId ? { generated_di_id: generatedDiId } : {}),
          ...(reviewDirectExecMode ? { executionMode: reviewDirectExecMode } : {}),
        },
      });
      if (reviewDirectExecMode === 'COORDINATOR_DIRECT') {
        get().appendAuditEvent({
          actorId: validatorId,
          actorName: validatorName,
          actorRole: String(resolvedValidatorRole || actor.actorRole || ''),
          actionType: 'COORDINATOR_DIRECT_EXECUTION',
          entityType: 'PREVENTIVE_EXECUTION',
          entityId: existing.id,
          before: { validation_status: existing.validation_status },
          after: {
            executionMode: 'COORDINATOR_DIRECT',
            sourceAction: 'VALIDATION_APPROVED',
            validation_status: 'APPROVED',
            emitted_movement_ids: emittedIds,
          },
        });
      }

      return updatedExec;
    },

    handleDeletePreventiveExecution: (id: string) => {
      if (!canManagePreventiveSession()) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleDeletePreventiveExecution');
        return;
      }
      const currentExecs = get().preventiveExecutions || [];
      const targetExec = currentExecs.find((e) => String(e.id) === String(id));
      if (!targetExec) return;

      const remainingExecs = currentExecs.filter((e) => String(e.id) !== String(id));
      get().setPreventiveExecutions(remainingExecs);

      // Rollback any emitted stock movements linked to this execution so stock math stays exact
      const emittedSet = new Set(
        (targetExec.emitted_movement_ids || []).map((mId) => String(mId).trim()).filter(Boolean)
      );
      const currentMouvements = get().mouvements || [];
      const filteredMouvements = currentMouvements.filter((m) => {
        if (!m) return false;
        if (emittedSet.has(String(m.id || '').trim())) return false;
        if (String(m.source_preventive_execution_id || '').trim() === String(targetExec.id)) {
          return false;
        }
        return true;
      });
      if (filteredMouvements.length !== currentMouvements.length) {
        get().setMouvements(filteredMouvements);
      }

      // Recompute cumulative cost, last execution date, and status for the linked task from remaining executions
      if (targetExec.taskId) {
        const targetTaskIdStr = String(targetExec.taskId);
        const linkedRemaining = remainingExecs.filter(
          (ex) => String(ex.taskId || '') === targetTaskIdStr
        );
        const remainingApproved = linkedRemaining.filter((ex) => {
          const vStatus = String(ex.validation_status || 'APPROVED').toUpperCase();
          return (
            (vStatus === 'APPROVED' || vStatus === 'NONE' || vStatus === '') &&
            ex.status !== 'SKIPPED'
          );
        });
        const remainingPending = linkedRemaining.find(
          (ex) => String(ex.validation_status || '').toUpperCase() === 'PENDING_VALIDATION'
        );
        const remainingClarification = linkedRemaining.find(
          (ex) => String(ex.validation_status || '').toUpperCase() === 'NEEDS_CLARIFICATION'
        );
        const latestApproved = [...remainingApproved].sort((a, b) =>
          String(b.executedAt || '').localeCompare(String(a.executedAt || ''))
        )[0];

        const recomputedCost = Number(
          remainingApproved
            .reduce((sum, ex) => sum + (Number(ex.totalCost) || 0), 0)
            .toFixed(2)
        );
        get().setPreventiveTasks((prev) =>
          (prev || []).map((t) => {
            if (String(t.id) !== targetTaskIdStr) return t;
            const nextDerniereRealisation = latestApproved?.executedAt
              ? String(latestApproved.executedAt).slice(0, 10)
              : '';
            let nextEtat = t.etat;
            if (remainingPending) {
              nextEtat = 'En attente validation';
            } else if (remainingClarification) {
              nextEtat = 'À clarifier';
            } else if (!latestApproved) {
              nextEtat = 'À faire';
            } else if (t.etat === 'En attente validation' || t.etat === 'À clarifier') {
              nextEtat = 'Fait';
            }
            return {
              ...t,
              cout_cumule: recomputedCost,
              derniere_realisation: nextDerniereRealisation,
              lastExecutedAt: nextDerniereRealisation,
              etat: nextEtat,
              updated_at: new Date().toISOString(),
            };
          })
        );
      }

      const actor = resolveActiveActorContext();
      get().appendAuditEvent({
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: actor.actorRole,
        actionType: 'PREVENTIVE_EXECUTION_DELETED',
        entityType: 'PREVENTIVE_EXECUTION',
        entityId: targetExec.id,
        before: {
          taskId: targetExec.taskId,
          totalCost: targetExec.totalCost,
          emitted_movement_ids: targetExec.emitted_movement_ids || [],
        },
        after: {
          rolledBackMovementsCount: currentMouvements.length - filteredMouvements.length,
        },
      });
    },

    handleCreatePlanWithTasks: (planData, taskItems) => {
      if (!canManagePreventiveSession()) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleCreatePlanWithTasks');
        return { plan: {} as IPreventivePlanCatalogItem, tasks: [] };
      }
      const planMachineId = String(planData?.id_machine || '').trim();
      if (planMachineId && isMachineArchivedByCode(get().machines || [], planMachineId)) {
        Logger.warn(
          `[PreventiveSlice] Refused preventive plan creation on archived machine: ${planMachineId}`
        );
        return { plan: {} as IPreventivePlanCatalogItem, tasks: [] };
      }
      PlanService.savePlans(get().preventivePlans || []);
      TaskService.saveTasks(get().preventiveTasks || []);
      const res = PlanService.createPlanWithTasks(planData, taskItems);
      get().setPreventivePlans(PlanService.getPlans());
      get().setPreventiveTasks(TaskService.getTasks());

      const actor = resolveActiveActorContext();
      get().appendAuditEvent({
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: actor.actorRole,
        actionType: 'PREVENTIVE_PLAN_CREATED',
        entityType: 'PREVENTIVE_PLAN',
        entityId: String(res?.plan?.id || 'PLAN'),
        before: null,
        after: {
          id_machine: res?.plan?.id_machine,
          tasksCount: res?.tasks?.length || 0,
        },
      });
      return res;
    },

    handlePropagateCompTemplatePmTasks: (templateId, options = {}) => {
      const normalizedTargetId = String(templateId || '').trim();
      const hasExplicitRole = Object.prototype.hasOwnProperty.call(options || {}, 'actorRole');
      const resolvedRole = resolveAuthoritativeActorRole(options?.actorRole);

      if (hasExplicitRole ? !canPropagateCompTemplatePm(resolvedRole) : Boolean(resolvedRole) && !canPropagateCompTemplatePm(resolvedRole)) {
        Logger.warn('[PreventiveSlice] RBAC blocked handlePropagateCompTemplatePmTasks', {
          templateId: normalizedTargetId,
          resolvedRole,
        });
        return {
          ok: false,
          error: 'Accès refusé : seuls ADMIN et RESPONSABLE_MAINTENANCE peuvent propager un plan PM standard.',
          templateId: normalizedTargetId,
          affectedMachinesCount: 0,
          matchedComponentsCount: 0,
          createdCount: 0,
          skippedExistingCount: 0,
          protectedCustomizedCount: 0,
          createdTaskIds: [],
        };
      }

      const templates = get().compTemplates || [];
      const template = templates.find(
        (tpl) => resolveCompTemplateId(tpl).toUpperCase() === normalizedTargetId.toUpperCase()
      );
      if (!template) {
        return {
          ok: false,
          error: `Modèle de composant introuvable : ${normalizedTargetId}`,
          templateId: normalizedTargetId,
          affectedMachinesCount: 0,
          matchedComponentsCount: 0,
          createdCount: 0,
          skippedExistingCount: 0,
          protectedCustomizedCount: 0,
          createdTaskIds: [],
        };
      }

      const existingTasks = get().preventiveTasks || [];
      const preview = previewMasterUpdatePropagation(
        template,
        get().machines || [],
        get().warehouseItems || [],
        existingTasks
      );

      const createdTaskIds = preview.tasksToCreate.map((t) => String(t.id));
      if (preview.tasksToCreate.length > 0) {
        get().setPreventiveTasks([...existingTasks, ...preview.tasksToCreate]);
      }

      const actor = resolveActiveActorContext();
      get().appendAuditEvent({
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: resolvedRole || actor.actorRole,
        actionType: 'COMP_TEMPLATE_PM_MASTER_UPDATE',
        entityType: 'COMP_TEMPLATE',
        entityId: preview.templateId,
        before: {
          existingPreventiveTasksCount: existingTasks.length,
          templateTasksCount: preview.templateTasksCount,
        },
        after: {
          affectedMachinesCount: preview.affectedMachinesCount,
          matchedComponentsCount: preview.matchedComponentsCount,
          createdCount: preview.tasksToCreate.length,
          skippedExistingCount: preview.skippedExistingCount,
          protectedCustomizedCount: preview.protectedCustomizedCount,
          createdTaskIds,
        },
        meta: {
          summary: `Master Update PM (${preview.templateId}) : +${preview.tasksToCreate.length} tâche(s) sur ${preview.affectedMachinesCount} machine(s), ${preview.protectedCustomizedCount} personnalisée(s) protégée(s).`,
        },
      });

      return {
        ok: true,
        templateId: preview.templateId,
        affectedMachinesCount: preview.affectedMachinesCount,
        matchedComponentsCount: preview.matchedComponentsCount,
        createdCount: preview.tasksToCreate.length,
        skippedExistingCount: preview.skippedExistingCount,
        protectedCustomizedCount: preview.protectedCustomizedCount,
        createdTaskIds,
      };
    },

    handleInheritPmTasksForMountedComponent: (warehouseItem, options = {}) => {
      const compId = String(
        warehouseItem?.id_item ||
          warehouseItem?.id ||
          (warehouseItem as Record<string, unknown>)?.id_warehouse_item ||
          (warehouseItem as Record<string, unknown>)?.code ||
          ''
      ).trim();
      const tplId = String(
        warehouseItem?.id_template ||
          warehouseItem?.id_templates ||
          (warehouseItem as Record<string, unknown>)?.id_comp_template ||
          ''
      ).trim();
      const targetMachRaw = String(
        warehouseItem?.machineId ||
          warehouseItem?.id_machine ||
          warehouseItem?.id_machine_actuelle ||
          (warehouseItem as Record<string, unknown>)?.id_machine_registered ||
          ''
      ).trim();

      const itemCat = String(warehouseItem?.item_category || 'COMPONENT')
        .trim()
        .toUpperCase();
      if (itemCat !== 'COMPONENT' || !compId || !tplId || !targetMachRaw) {
        return {
          ok: false,
          error: 'Élément non éligible à l’héritage PM de modèle de composant.',
          componentId: compId,
          templateId: tplId,
          machineCode: targetMachRaw,
          createdCount: 0,
          skippedExistingCount: 0,
          protectedCustomizedCount: 0,
          createdTaskIds: [],
        };
      }

      const machines = get().machines || [];
      const targetMachine = machines.find((m) => {
        const mKey = String(m?.id_machine_registered || m?.id || m?.code || '')
          .trim()
          .toUpperCase();
        return mKey && mKey === targetMachRaw.toUpperCase();
      });

      if (
        !targetMachine ||
        !isWarehouseComponentMountedOnMachine(warehouseItem as any, targetMachine)
      ) {
        return {
          ok: false,
          error: 'Le composant n’est pas monté sur une machine active enregistrée.',
          componentId: compId,
          templateId: tplId,
          machineCode: targetMachRaw,
          createdCount: 0,
          skippedExistingCount: 0,
          protectedCustomizedCount: 0,
          createdTaskIds: [],
        };
      }

      const templates = get().compTemplates || [];
      const template = templates.find(
        (tpl) => resolveCompTemplateId(tpl).toUpperCase() === tplId.toUpperCase()
      );
      if (
        !template ||
        !Array.isArray(template.default_pm_tasks) ||
        template.default_pm_tasks.length === 0
      ) {
        return {
          ok: true,
          componentId: compId,
          templateId: tplId,
          machineCode: String(
            targetMachine.id_machine_registered || targetMachine.id || targetMachRaw
          ).trim(),
          createdCount: 0,
          skippedExistingCount: 0,
          protectedCustomizedCount: 0,
          createdTaskIds: [],
        };
      }

      const resolvedMachineCode = String(
        targetMachine.id_machine_registered ||
          targetMachine.code_machine ||
          targetMachine.id ||
          targetMachRaw
      ).trim();

      const existingTasks = get().preventiveTasks || [];
      const instResult = instantiatePmTasksFromCompTemplate(
        template,
        targetMachine,
        warehouseItem as any,
        existingTasks
      );
      const createdTaskIds = instResult.tasksToCreate.map((t) => String(t.id));

      if (instResult.tasksToCreate.length > 0) {
        get().setPreventiveTasks([...existingTasks, ...instResult.tasksToCreate]);

        const actor = resolveActiveActorContext();
        const resolvedRole = String(options?.actorRole || actor.actorRole || 'ADMIN')
          .trim()
          .toUpperCase();
        get().appendAuditEvent({
          actorId: actor.actorId,
          actorName: actor.actorName,
          actorRole: resolvedRole,
          actionType: 'COMP_TEMPLATE_PM_MOUNT_INHERITED',
          entityType: 'WAREHOUSE_ITEM',
          entityId: compId,
          before: {
            existingPreventiveTasksCount: existingTasks.length,
          },
          after: {
            componentId: compId,
            templateId: resolveCompTemplateId(template),
            machineId: resolvedMachineCode,
            machineCode: resolvedMachineCode,
            createdCount: instResult.tasksToCreate.length,
            skippedExistingCount: instResult.skippedExistingCount,
            protectedCustomizedCount: instResult.protectedCustomizedCount,
            createdTaskIds,
          },
          meta: {
            summary: `Héritage PM au montage (${compId} ➔ ${resolvedMachineCode}) depuis ${resolveCompTemplateId(template)} : +${instResult.tasksToCreate.length} tâche(s) EN 13306 générée(s).`,
          },
        });
      }

      return {
        ok: true,
        componentId: compId,
        templateId: resolveCompTemplateId(template),
        machineCode: resolvedMachineCode,
        createdCount: instResult.tasksToCreate.length,
        skippedExistingCount: instResult.skippedExistingCount,
        protectedCustomizedCount: instResult.protectedCustomizedCount,
        createdTaskIds,
      };
    },

    handleAddAction: (actionData) => {
      if (!canManagePreventiveSession()) return get().preventiveActions || [];
      ActionService.saveActions(get().preventiveActions || []);
      const next = ActionService.addAction(actionData);
      get().setPreventiveActions(next);
      return next;
    },

    handleUpdateAction: (id, actionData) => {
      if (!canManagePreventiveSession()) return get().preventiveActions || [];
      ActionService.saveActions(get().preventiveActions || []);
      const next = ActionService.updateAction(id, actionData);
      get().setPreventiveActions(next);
      return next;
    },

    handleDeleteAction: (id) => {
      if (!canManagePreventiveSession()) return get().preventiveActions || [];
      ActionService.saveActions(get().preventiveActions || []);
      const next = ActionService.deleteAction(id);
      get().setPreventiveActions(next);
      return next;
    },

    handleAddGuide: (guideData) => {
      if (!canManagePreventiveSession()) return get().preventiveGuides || [];
      GuideService.saveGuides(get().preventiveGuides || []);
      const next = GuideService.addGuide(guideData);
      get().setPreventiveGuides(next);
      return next;
    },

    handleUpdateGuide: (id, guideData) => {
      if (!canManagePreventiveSession()) return get().preventiveGuides || [];
      GuideService.saveGuides(get().preventiveGuides || []);
      const next = GuideService.updateGuide(id, guideData);
      get().setPreventiveGuides(next);
      return next;
    },

    handleDeleteGuide: (id) => {
      if (!canManagePreventiveSession()) return get().preventiveGuides || [];
      GuideService.saveGuides(get().preventiveGuides || []);
      const next = GuideService.deleteGuide(id);
      get().setPreventiveGuides(next);
      return next;
    },

    handleResetPreventiveToBaseline: async () => {
      if (!canManagePreventiveSession()) {
        return { cancelled: true, restoredCount: 0, orphanCountAfter: 0 };
      }
      const isDemoMode =
        storageService.getItem(STORAGE_KEYS.DEMO_MODE, false) === true &&
        storageService.getItem(STORAGE_KEYS.START_MODE, 'empty') !== 'empty';
      if (!isDemoMode) {
        return { cancelled: true, restoredCount: 0, orphanCountAfter: 0 };
      }
      await DataGateway.loadDemoSection('preventive', {
        setPreventiveActions: get().setPreventiveActions,
        setPreventiveGuides: get().setPreventiveGuides,
        setPreventivePlans: get().setPreventivePlans,
        setPreventiveTasks: get().setPreventiveTasks,
        setPreventiveExecutions: get().setPreventiveExecutions,
        setMeterReadings: get().setMeterReadings,
      });
      const restoredTasks = get().preventiveTasks || [];
      return { cancelled: false, restoredCount: restoredTasks.length, orphanCountAfter: 0 };
    },

    handleClearPreventiveForRealFactory: async () => {
      const role = resolvePreventiveRole();
      if (role && role !== 'ADMIN' && role !== 'ADMINISTRATEUR') {
        Logger.warn('[PreventiveSlice] RBAC blocked handleClearPreventiveForRealFactory (ADMIN required)', {
          role,
        });
        return { cancelled: true, clearedCount: 0 };
      }
      const prevCount = (get().preventiveTasks || []).length;
      const prevExecCount = (get().preventiveExecutions || []).length;
      get().setPreventiveTasks([]);
      get().setPreventivePlans([]);
      get().setPreventiveExecutions([]);
      get().setMeterReadings([]);
      storageService.setItem(STORAGE_KEYS.CBM_MANUAL_RULES, []);

      const actor = resolveActiveActorContext();
      get().appendAuditEvent({
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: actor.actorRole,
        actionType: 'PREVENTIVE_FACTORY_CLEARED',
        entityType: 'PREVENTIVE_TASK',
        entityId: 'ALL',
        before: { tasksCount: prevCount, executionsCount: prevExecCount },
        after: { tasksCount: 0, executionsCount: 0, cbmRulesCount: 0 },
      });
      return { cancelled: false, clearedCount: prevCount };
    },

    sortiesExterne: initialSorties.sorties as SortieExterneItem[],

    setSortiesExterne: (updater: StateUpdater<SortieExterneItem[]>) => {
      const prev = get().sortiesExterne || [];
      const next = resolveUpdate(updater, prev);
      trackRemovedEntityIds('sortiesExterne', prev, next);
      DataGateway.saveSortiesExterne(next);
      set({ sortiesExterne: next });
    },

    handleAddSortieExterne: (sortieData) => {
      const currentUser = new AuthService().getCurrentUser();
      if (
        currentUser &&
        !AuthorizationService.hasPermission(currentUser, 'workshop.create') &&
        !AuthorizationService.hasPermission(currentUser, 'warehouse.manage')
      ) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleAddSortieExterne', { role: currentUser.role });
        return null as unknown as SortieExterneItem;
      }
      const current = get().sortiesExterne || [];
      const created = SortieExterneService.addSortie(sortieData, current);
      const nextList = [created, ...current];
      get().setSortiesExterne(nextList);

      const syncedWarehouse = SortieExterneService.syncWarehouseItemsWithSortie(
        get().warehouseItems || [],
        created
      );
      if (syncedWarehouse !== get().warehouseItems) {
        get().setWarehouseItems(syncedWarehouse);
      }

      const { changed, nextInterventions } = syncCorrectiveInterventionsWithSortieRecord(
        get().correctiveInterventions || [],
        created,
        nextList
      );
      if (changed) {
        get().setCorrectiveInterventions(nextInterventions);
      }

      return created as SortieExterneItem;
    },

    handleUpdateSortieExterne: (id, sortieData) => {
      const currentUser = new AuthService().getCurrentUser();
      if (
        currentUser &&
        !AuthorizationService.hasPermission(currentUser, 'workshop.manage') &&
        !AuthorizationService.hasPermission(currentUser, 'warehouse.manage')
      ) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleUpdateSortieExterne', { role: currentUser.role });
        return null;
      }
      const current = get().sortiesExterne || [];
      const updated = SortieExterneService.updateSortie(id, sortieData, current);
      if (!updated) return null;

      const nextList = current.map((s) => (String(s.id) === String(id) ? updated : s));
      get().setSortiesExterne(nextList);

      const syncedWarehouse = SortieExterneService.syncWarehouseItemsWithSortie(
        get().warehouseItems || [],
        updated
      );
      if (syncedWarehouse !== get().warehouseItems) {
        get().setWarehouseItems(syncedWarehouse);
      }

      const { changed, nextInterventions } = syncCorrectiveInterventionsWithSortieRecord(
        get().correctiveInterventions || [],
        updated,
        nextList
      );
      if (changed) {
        get().setCorrectiveInterventions(nextInterventions);
      }

      return updated as SortieExterneItem;
    },

    handleDeleteSortieExterne: (id) => {
      const currentUser = new AuthService().getCurrentUser();
      if (
        currentUser &&
        !AuthorizationService.hasPermission(currentUser, 'stock.delete') &&
        !AuthorizationService.hasPermission(currentUser, 'settings.manage')
      ) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleDeleteSortieExterne', { role: currentUser.role });
        return;
      }
      const existing = (get().sortiesExterne || []).find((s) => String(s.id) === String(id));
      get().setSortiesExterne((prev) =>
        (prev || []).filter((s) => String(s.id) !== String(id))
      );
      if (existing) {
        get().appendAuditEvent?.({
          actionType: 'SORTIE_EXTERNE_DELETED',
          entityType: 'SORTIE_EXTERNE',
          entityId: String(existing.code || existing.id || id),
          before: existing as unknown as Record<string, unknown>,
          after: null,
        });
      }
    },

    handleMarkSortieReturned: (id, returnData) => {
      const currentUser = new AuthService().getCurrentUser();
      if (
        currentUser &&
        !AuthorizationService.hasPermission(currentUser, 'workshop.create') &&
        !AuthorizationService.hasPermission(currentUser, 'warehouse.manage')
      ) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleMarkSortieReturned', { role: currentUser.role });
        return null;
      }
      const current = get().sortiesExterne || [];
      const updated = SortieExterneService.markAsReturned(id, returnData, current);
      if (!updated) return null;

      const nextList = current.map((s) => (String(s.id) === String(id) ? updated : s));
      get().setSortiesExterne(nextList);

      const syncedWarehouse = SortieExterneService.syncWarehouseItemsWithSortie(
        get().warehouseItems || [],
        updated
      );
      if (syncedWarehouse !== get().warehouseItems) {
        get().setWarehouseItems(syncedWarehouse);
      }

      const { changed, nextInterventions } = syncCorrectiveInterventionsWithSortieRecord(
        get().correctiveInterventions || [],
        updated,
        nextList
      );
      if (changed) {
        get().setCorrectiveInterventions(nextInterventions);
      }

      return updated as SortieExterneItem;
    },

    handleMarkSortieMounted: (id, mountData: SortieMountedPayload) => {
      const currentUser = new AuthService().getCurrentUser();
      if (
        currentUser &&
        !AuthorizationService.hasPermission(currentUser, 'workshop.manage') &&
        !AuthorizationService.hasPermission(currentUser, 'warehouse.manage')
      ) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleMarkSortieMounted', { role: currentUser.role });
        return null;
      }
      const current = get().sortiesExterne || [];
      const existing = current.find((s) => String(s.id) === String(id));
      if (!existing) return null;

      const resolvedTargetMachineNorm = String(
        mountData?.id_machine_cible ||
          (mountData as Record<string, unknown>)?.id_machine ||
          existing.id_machine ||
          ''
      )
        .trim()
        .toUpperCase();
      if (resolvedTargetMachineNorm) {
        const targetMachineRecord = (get().machines || []).find((m) => {
          const code = String(m?.id_machine_registered || m?.id || '').trim().toUpperCase();
          return code === resolvedTargetMachineNorm;
        });
        if (targetMachineRecord && isArchivedMachine(targetMachineRecord)) {
          Logger.warn(
            `[PreventiveSlice] Blocked handleMarkSortieMounted on archived machine ${resolvedTargetMachineNorm}`
          );
          return null;
        }
      }

      const updated = SortieExterneService.markAsMounted(id, mountData, current);
      if (!updated) return null;

      const nextList = current.map((s) => (String(s.id) === String(id) ? updated : s));
      get().setSortiesExterne(nextList);

      const syncedWarehouse = SortieExterneService.syncWarehouseItemsWithSortie(
        get().warehouseItems || [],
        updated
      );
      if (syncedWarehouse !== get().warehouseItems) {
        get().setWarehouseItems(syncedWarehouse);
        const mountedCompId = String(
          updated.code_moteur_reel ||
            (updated as Record<string, unknown>).id_composant ||
            updated.ref_moteur ||
            ''
        )
          .trim()
          .toUpperCase();
        if (mountedCompId) {
          const mountedWhItem = syncedWarehouse.find((w) => {
            const wKey = String(w?.id_warehouse_item || w?.id_item || w?.id || '')
              .trim()
              .toUpperCase();
            return wKey === mountedCompId;
          });
          if (mountedWhItem) {
            get().handleInheritPmTasksForMountedComponent(mountedWhItem as any);
          }
        }
      }

      // Sync Machine BOM Ledger (reset hours, installation date, operational status) when remounting a repaired component
      const targetMachine = String(updated.id_machine || '').trim();
      const targetRef = String(
        updated.code_moteur_reel ||
          (updated as Record<string, unknown>).id_composant ||
          (updated as Record<string, unknown>).id_part ||
          updated.ref_moteur ||
          ''
      ).trim();
      if (targetMachine && targetRef) {
        const currentLedger = get().machineElementsLedger || [];
        const { updatedElement, updatedLedger } = applyReplacementMovementToLedger(currentLedger, {
          id_machine_registered: targetMachine,
          ref: targetRef,
          date: String(updated.date_montage || new Date().toISOString().slice(0, 10)),
          technicien: String(updated.technicien_montage || ''),
        });
        if (updatedElement && typeof get().setMachineElementsLedger === 'function') {
          get().setMachineElementsLedger(updatedLedger);
        }
      }

      const { changed, nextInterventions } = syncCorrectiveInterventionsWithSortieRecord(
        get().correctiveInterventions || [],
        updated,
        nextList
      );
      if (changed) {
        get().setCorrectiveInterventions(nextInterventions);
      }

      get().appendAuditEvent?.({
        actionType: 'SORTIE_EXTERNE_MOUNTED',
        entityType: 'SORTIE_EXTERNE',
        entityId: String(updated.code || updated.id || id),
        before: { etat: existing.etat, id_machine: existing.id_machine },
        after: {
          etat: updated.etat,
          id_machine: updated.id_machine,
          date_montage: updated.date_montage,
          technicien_montage: updated.technicien_montage,
        },
      });

      return updated as SortieExterneItem;
    },

    handleClearSortiesForRealFactory: async () => {
      const currentUser = new AuthService().getCurrentUser();
      if (
        currentUser &&
        !AuthorizationService.hasPermission(currentUser, 'settings.manage')
      ) {
        Logger.warn('[PreventiveSlice] RBAC blocked handleClearSortiesForRealFactory', { role: currentUser.role });
        return { cancelled: true, clearedCount: 0 };
      }
      const count = (get().sortiesExterne || []).length;
      get().setSortiesExterne([]);
      return { cancelled: false, clearedCount: count };
    },

    handleResetSortiesToBaseline: () => {
      const role = resolvePreventiveRole();
      if (role && role !== 'ADMIN' && role !== 'ADMINISTRATEUR') {
        Logger.warn('[PreventiveSlice] RBAC blocked handleResetSortiesToBaseline', { role });
        return { cancelled: true, count: 0 };
      }
      const startMode = String(storageService.getItem(STORAGE_KEYS.START_MODE, 'empty') || '').toLowerCase();
      if (startMode !== 'demo') {
        Logger.warn('[PreventiveSlice] Refused handleResetSortiesToBaseline outside demo mode');
        return { cancelled: true, count: 0 };
      }
      const baseline = SortieExterneService.resetToBaseline();
      get().setSortiesExterne(baseline);
      return { cancelled: false, count: baseline.length };
    },
  };
}
