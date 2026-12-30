import { DataGateway } from '../../../application/DataGateway';
import { WorkOrderStateMachine } from '../../../domain/corrective/services/WorkOrderStateMachine';
import {
  isWorkshopOrderActive,
  getLinkedWorkshopOrdersForIntervention,
} from '../../../domain/corrective/workshopOrderService';
import { hasBlockingNeedRequestForIntervention } from '../../../domain/corrective/needRequestService';
import { canStartWorkWithLoto } from '../../../domain/corrective/lotoService';
import { storageService } from '../../../utils/storageService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { loadBaselineCorrectiveData } from '../../../utils/baselineCorrective';
import { resolveDualAttribution } from '../../../core/governance/dualAttributionService';
import { safeId } from '../../../utils/safeId';
import type { CorrectiveInterventionItem } from '../../../types/store';
import { Logger } from '../../../core/logger/LoggerService';
import {
  resolveActiveSessionRole,
  resolveActiveActorContext,
} from '../storeBootstrapSlice';
import {
  NON_DESTRUCTIVE_ROLES,
  canCreateCorrectiveRequestSession,
  canExecuteCorrectiveSession,
  canManageCorrectiveValidationSession,
  computeNextBtNumber,
  isMachineArchivedInStore,
  matchesIntervention,
  normalizePriorite,
  normalizeSessionRole,
  normalizeTypePanne,
  type CorrectiveSliceKeys,
  type StoreGet,
} from './correctiveHelpers';

export type CorrectiveIntakeActionKeys = Pick<
  CorrectiveSliceKeys,
  | 'handleAddDemandeIntervention'
  | 'handleConvertToBt'
  | 'handleStartLiveIntervention'
  | 'handleUpdateCorrectiveIntervention'
  | 'handleDeleteCorrectiveIntervention'
  | 'handleBulkImportCorrective'
  | 'handleResetCorrectiveToSeed'
>;

export function createCorrectiveIntakeActions(get: StoreGet): CorrectiveIntakeActionKeys {
  return {
    handleAddDemandeIntervention: (data) => {
      if (!canCreateCorrectiveRequestSession((data as any)?.actorRole)) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleAddDemandeIntervention');
        return null as any;
      }
      const codeMachine = String(data?.code_machine || data?.id_machine_registered || '').trim();
      if (codeMachine && isMachineArchivedInStore(get().machines || [], codeMachine)) {
        Logger.warn(`[CorrectiveSlice] Refused DI creation on archived machine: ${codeMachine}`);
        return null as any;
      }
      const nowIso = new Date().toISOString();
      const today = nowIso.slice(0, 10);
      const timeNow = nowIso.slice(11, 16);
      const requiresLoto = Boolean(data?.requires_loto);
      const actor = resolveActiveActorContext();
      const hasActiveSession = Boolean(resolveActiveSessionRole());
      const sessionRole = normalizeSessionRole((data as any)?.actorRole);
      const hasExplicitExecutor = Boolean(
        String(data?.executed_by_id || data?.executed_by_name || data?.intervenant || '').trim()
      );
      let diDualFields: Record<string, unknown> = {
        recorded_by_id: actor.actorId,
        recorded_by_name: actor.actorName,
        recorded_by_role: sessionRole || actor.actorRole,
        entry_channel: 'DIRECT_SELF',
      };
      if (hasExplicitExecutor) {
        const attr = resolveDualAttribution({
          actor: {
            id: (data as any)?.actorId || actor.actorId,
            name: (data as any)?.actorName || actor.actorName,
            role: sessionRole || actor.actorRole,
          },
          hasActiveSession,
          requestedExecutorId: data?.executed_by_id || data?.technicien_matricule,
          requestedExecutorName: data?.executed_by_name || data?.intervenant,
          requestedChannel: data?.entry_channel,
          coExecutors: data?.co_executors,
          technicians: get().technicians || [],
        });
        if (!attr.allowed) {
          Logger.warn(
            `[CorrectiveSlice] Proxy attribution blocked handleAddDemandeIntervention: ${attr.reason}`
          );
          return null as any;
        }
        diDualFields = attr.fields as Record<string, unknown>;
      }
      const {
        validation_status: _ignoredValStatus,
        validated_by_id: _ignoredValById,
        validated_by_name: _ignoredValByName,
        validated_at: _ignoredValAt,
        stock_deducted: _ignoredStockDeducted,
        emitted_movement_ids: _ignoredMovIds,
        date_cloture: _ignoredDateCloture,
        ...safeInputData
      } = (data || {}) as Record<string, any>;

      const created: CorrectiveInterventionItem = {
        ...safeInputData,
        ...diDualFields,
        id: String(data?.id || safeId('DI')).trim(),
        code_machine: codeMachine,
        type_panne: normalizeTypePanne(data?.type_panne),
        priorite: normalizePriorite(data?.priorite),
        statut: 'DEMANDE',
        action_fermee: 'NON',
        stock_deducted: false,
        requires_loto: requiresLoto,
        ...(requiresLoto
          ? {
              loto_status: 'ATTENTE_CONSIGNATION' as const,
              loto: {
                required: true,
                status: 'ATTENTE_CONSIGNATION' as const,
                energy_types: [],
              },
            }
          : {}),
        demande_date: data?.demande_date || data?.date_demande || today,
        date_demande: data?.date_demande || data?.demande_date || today,
        demande_heure: data?.demande_heure || data?.heure_demande || timeNow,
        heure_demande: data?.heure_demande || data?.demande_heure || timeNow,
        created_at: nowIso,
        updated_at: nowIso,
      };

      get().setCorrectiveInterventions((prev) => [created, ...(prev || [])]);

      get().appendAuditEvent?.({
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: sessionRole || actor.actorRole,
        actionType: 'CORRECTIVE_DI_CREATED',
        entityType: 'CORRECTIVE_DI',
        entityId: String(created.id),
        before: null,
        after: {
          id: created.id,
          code_machine: created.code_machine,
          type_panne: created.type_panne,
          anomalie: created.anomalie || '',
          priorite: created.priorite,
          requires_loto: requiresLoto,
        },
      });

      return created;
    },

    handleConvertToBt: (id, btDetails: Record<string, any> = {}) => {
      if (!canManageCorrectiveValidationSession(btDetails?.actorRole)) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleConvertToBt');
        return null;
      }
      const current = get().correctiveInterventions || [];
      const existing = current.find((i) => matchesIntervention(i, id));
      if (!existing) return null;

      const targetMachineCode = String(
        btDetails?.code_machine || existing.code_machine || existing.machine || ''
      ).trim();
      if (targetMachineCode && isMachineArchivedInStore(get().machines || [], targetMachineCode)) {
        Logger.warn(
          `[CorrectiveSlice] Refused DI->BT conversion on archived machine: ${targetMachineCode}`
        );
        return null;
      }

      const requiresLoto = Boolean(btDetails?.requires_loto ?? existing.requires_loto);
      const targetStatut = String(
        btDetails?.statut || (requiresLoto ? 'BT_PLANIFIE' : 'EN_COURS')
      ).trim();

      const candidateRecord: CorrectiveInterventionItem = {
        ...existing,
        ...btDetails,
        requires_loto: requiresLoto,
        ...(requiresLoto && !existing.loto?.status && !existing.loto_status
          ? {
              loto_status: 'ATTENTE_CONSIGNATION',
              loto: { required: true, status: 'ATTENTE_CONSIGNATION', energy_types: [] },
            }
          : {}),
      };

      const check = WorkOrderStateMachine.validateTransition(candidateRecord, targetStatut, {
        ...btDetails,
        code_machine: targetMachineCode,
      });
      if (!check.valid) return null;

      const nowIso = new Date().toISOString();
      const today = nowIso.slice(0, 10);
      const timeNow = nowIso.slice(11, 16);
      const actor = resolveActiveActorContext();
      const sessionRole = normalizeSessionRole(btDetails?.actorRole);

      const updated: CorrectiveInterventionItem = {
        ...existing,
        ...btDetails,
        ...(btDetails?.type_panne ? { type_panne: normalizeTypePanne(btDetails.type_panne) } : {}),
        ...(btDetails?.priorite ? { priorite: normalizePriorite(btDetails.priorite) } : {}),
        requires_loto: requiresLoto,
        ...(requiresLoto && !existing.loto?.status && !existing.loto_status
          ? {
              loto_status: 'ATTENTE_CONSIGNATION' as const,
              loto: { required: true, status: 'ATTENTE_CONSIGNATION' as const, energy_types: [] },
            }
          : {}),
        num_bt: String(
          btDetails?.num_bt || existing.num_bt || computeNextBtNumber(current)
        ).trim(),
        statut: targetStatut,
        action_fermee: 'NON',
        date_debut: btDetails?.date_debut || existing.date_debut || today,
        heure_debut: btDetails?.heure_debut || existing.heure_debut || timeNow,
        updated_at: nowIso,
      };

      get().setCorrectiveInterventions((prev) =>
        (prev || []).map((i) => (matchesIntervention(i, id) ? updated : i))
      );

      get().appendAuditEvent?.({
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: sessionRole || actor.actorRole,
        actionType: 'CORRECTIVE_DI_CONVERTED_TO_BT',
        entityType: 'CORRECTIVE_BT',
        entityId: String(updated.id || id),
        before: {
          statut: existing.statut,
          num_bt: existing.num_bt || null,
          intervenant: existing.intervenant || null,
        },
        after: {
          statut: updated.statut,
          num_bt: updated.num_bt,
          code_machine: updated.code_machine,
          intervenant: updated.intervenant || null,
          requires_loto: updated.requires_loto,
        },
      });

      return updated;
    },

    handleStartLiveIntervention: (id) => {
      if (!canExecuteCorrectiveSession()) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleStartLiveIntervention');
        return;
      }
      const current = get().correctiveInterventions || [];
      const existing = current.find((i) => matchesIntervention(i, id));
      if (!existing) return;

      const existingMachineCode = String(
        existing.code_machine || (existing as any).id_machine_registered || ''
      ).trim();
      if (existingMachineCode && isMachineArchivedInStore(get().machines || [], existingMachineCode)) {
        Logger.warn(
          `[CorrectiveSlice] Refused live intervention start on archived machine: ${existingMachineCode}`
        );
        return;
      }

      // Focus the BT in Live View even when LOTO blocks EN_COURS so the operator can open the LOTO permit panel
      get().setActiveLiveInterventionId(existing.id ?? id);

      const lotoCheck = canStartWorkWithLoto(existing);
      if (!lotoCheck.valid) return;

      const fsmCheck = WorkOrderStateMachine.validateTransition(existing, 'EN_COURS');
      if (!fsmCheck.valid) return;

      const nowIso = new Date().toISOString();
      get().setCorrectiveInterventions((prev) =>
        (prev || []).map((i) =>
          matchesIntervention(i, id)
            ? {
                ...i,
                statut: 'EN_COURS',
                date_debut: i.date_debut || nowIso.slice(0, 10),
                heure_debut: i.heure_debut || nowIso.slice(11, 16),
                updated_at: nowIso,
              }
            : i
        )
      );
    },

    handleUpdateCorrectiveIntervention: (id, patch = {}) => {
      if (!canExecuteCorrectiveSession((patch as any)?.actorRole)) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleUpdateCorrectiveIntervention');
        return false;
      }
      const current = get().correctiveInterventions || [];
      const target = current.find((i) => matchesIntervention(i, id));
      if (!target) return false;

      // Terminal work orders (CLOTURE / ANNULE) are immutable via generic patch updates.
      const currentStatus = WorkOrderStateMachine.normalizeStatus(target.statut);
      if (currentStatus === 'CLOTURE' || currentStatus === 'ANNULE') {
        Logger.warn(
          `[CorrectiveSlice] Blocked generic update on terminal work order (${currentStatus})`
        );
        return false;
      }

      // Block retargeting an intervention onto an archived machine.
      const patchedMachineCode = String(
        (patch as any).code_machine ?? (patch as any).id_machine_registered ?? ''
      ).trim();
      if (patchedMachineCode && isMachineArchivedInStore(get().machines || [], patchedMachineCode)) {
        Logger.warn(
          `[CorrectiveSlice] Refused retargeting BT onto archived machine: ${patchedMachineCode}`
        );
        return false;
      }

      // Closure & Maker-Checker approval MUST flow through handleClotureIntervention / handleReviewInterventionValidation.
      if (
        (patch.statut && WorkOrderStateMachine.normalizeStatus(patch.statut) === 'CLOTURE') ||
        String((patch as any).action_fermee || '').trim().toUpperCase() === 'OUI' ||
        String((patch as any).validation_status || '').trim().toUpperCase() === 'APPROVED' ||
        (patch as any).stock_deducted === true
      ) {
        Logger.warn('[CorrectiveSlice] Blocked closure/approval bypass in handleUpdateCorrectiveIntervention');
        return false;
      }

      // LOTO life-safety guard: cannot disable requires_loto while a padlock (CONSIGNE) is active,
      // and cannot directly forge CONSIGNE / DECONSIGNE permit state outside LOTO governance actions.
      const currentLotoStatus = String(target.loto_status || target.loto?.status || '')
        .trim()
        .toUpperCase();
      if (currentLotoStatus === 'CONSIGNE' && (patch as any).requires_loto === false) {
        Logger.warn('[CorrectiveSlice] Blocked disabling requires_loto while LOTO padlock is CONSIGNE');
        return false;
      }
      const patchedLotoStatus = String(
        (patch as any).loto_status || (patch as any).loto?.status || ''
      )
        .trim()
        .toUpperCase();
      if (
        patchedLotoStatus &&
        patchedLotoStatus !== currentLotoStatus &&
        (patchedLotoStatus === 'CONSIGNE' || patchedLotoStatus === 'DECONSIGNE')
      ) {
        Logger.warn(
          '[CorrectiveSlice] Blocked direct LOTO CONSIGNE/DECONSIGNE mutation outside LOTO permit actions'
        );
        return false;
      }

      if (patch.statut && patch.statut !== target.statut) {
        const check = WorkOrderStateMachine.validateTransition(target, patch.statut, patch);
        if (!check.valid) {
          return false;
        }
      }

      const nowIso = new Date().toISOString();
      const normalizedPatch: Record<string, any> = {
        ...patch,
        ...(patch.type_panne ? { type_panne: normalizeTypePanne(patch.type_panne) } : {}),
        ...(patch.priorite ? { priorite: normalizePriorite(patch.priorite) } : {}),
      };

      get().setCorrectiveInterventions((prev) =>
        (prev || []).map((i) =>
          matchesIntervention(i, id) ? { ...i, ...normalizedPatch, updated_at: nowIso } : i
        )
      );
      return true;
    },

    handleDeleteCorrectiveIntervention: (id) => {
      const sessionRole = resolveActiveSessionRole();
      if (sessionRole && NON_DESTRUCTIVE_ROLES.has(sessionRole)) {
        return false;
      }

      const current = get().correctiveInterventions || [];
      const target = current.find((i) => matchesIntervention(i, id));
      if (!target) return false;

      // Referential integrity guard: refuse deleting a BT that still has an active workshop order or open need request
      const linkedWorkshopOrders = getLinkedWorkshopOrdersForIntervention(
        target,
        get().workshopOrders || []
      );
      if (linkedWorkshopOrders.some((o) => isWorkshopOrderActive(o))) {
        Logger.warn('[CorrectiveSlice] Refused BT deletion: active workshop order linked');
        return false;
      }
      if (hasBlockingNeedRequestForIntervention(target, get().needRequests || [])) {
        Logger.warn('[CorrectiveSlice] Refused BT deletion: open need request linked');
        return false;
      }

      const actor = resolveActiveActorContext();
      const targetId = String(target.id || id || '').trim();
      const targetBtCode = String(target.num_bt || '').trim().toUpperCase();
      const targetIdUpper = targetId.toUpperCase();
      const emittedSet = new Set(
        Array.isArray(target.emitted_movement_ids) ? target.emitted_movement_ids.map(String) : []
      );
      const fallbackBonId = targetId ? `BS-BT-${targetId}`.toUpperCase() : '';
      const fallbackBonBt = targetBtCode ? `BS-BT-${targetBtCode}` : '';
      const matchesFallbackBon = (rawBon: unknown): boolean => {
        const bon = String(rawBon || '').trim().toUpperCase();
        if (!bon) return false;
        const matchesBase = (base: string) => {
          if (!base) return false;
          if (bon === base) return true;
          if (!bon.startsWith(`${base}-`)) return false;
          return /^\d+$/.test(bon.slice(base.length + 1));
        };
        return matchesBase(fallbackBonId) || matchesBase(fallbackBonBt);
      };

      get().setCorrectiveInterventions((prev) =>
        (prev || []).filter((i) => !matchesIntervention(i, id))
      );

      if (targetId || targetBtCode || emittedSet.size > 0) {
        get().setMouvements((prev) =>
          (prev || []).filter((m: any) => {
            if (targetId && String(m?.source_bt_id || '') === targetId) return false;
            if (emittedSet.has(String(m?.id || ''))) return false;
            if (matchesFallbackBon(m?.code_bon)) return false;
            return true;
          })
        );
      }

      // Detach terminal workshopOrders / needRequests references so no dangling orphan FK points to deleted BT
      const matchBtKey = (val: unknown) => {
        const k = String(val || '').trim().toUpperCase();
        return Boolean(k && (k === targetIdUpper || (targetBtCode && k === targetBtCode)));
      };
      if (linkedWorkshopOrders.length > 0) {
        get().setWorkshopOrders((prev) =>
          (prev || []).map((o) =>
            matchBtKey(o.id_bt) || matchBtKey(o.id_di)
              ? { ...o, id_bt: null, id_di: null }
              : o
          )
        );
      }
      const currentNeeds = get().needRequests || [];
      if (currentNeeds.some((n) => matchBtKey(n.id_bt) || matchBtKey(n.id_di))) {
        get().setNeedRequests((prev) =>
          (prev || []).map((n) =>
            matchBtKey(n.id_bt) || matchBtKey(n.id_di)
              ? { ...n, id_bt: null, id_di: null }
              : n
          )
        );
      }

      if (String(get().activeLiveInterventionId ?? '') === String(target.id ?? id)) {
        get().setActiveLiveInterventionId(null);
      }

      get().appendAuditEvent?.({
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: sessionRole || actor.actorRole,
        actionType: 'CORRECTIVE_BT_DELETED',
        entityType: 'CORRECTIVE_BT',
        entityId: targetId || String(id),
        before: {
          num_bt: target.num_bt || null,
          code_machine: target.code_machine || null,
          statut: target.statut || null,
          anomalie: target.anomalie || null,
          cout_total: target.cout_total || 0,
        },
        after: null,
      });

      return true;
    },

    handleBulkImportCorrective: (_importedItems: CorrectiveInterventionItem[]) => {
      // Governance rule (AGENTS.md §1.2): Bulk BT/DI import is strictly forbidden.
      // Level 2 Corrective Catalogs (CM_CATALOG) are imported via UnifiedImportPipeline.
      return;
    },

    handleResetCorrectiveToSeed: async () => {
      if (!canManageCorrectiveValidationSession()) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleResetCorrectiveToSeed');
        return {
          cancelled: true,
          restoredCount: 0,
          orphanCountAfter: 0,
        };
      }
      const demoFlag = storageService.getItem(STORAGE_KEYS.DEMO_MODE);
      const startMode = storageService.getItem(STORAGE_KEYS.START_MODE);
      const isExplicitDemoMode =
        (demoFlag === true || demoFlag === 'true') && startMode !== 'empty';
      if (!isExplicitDemoMode) {
        return {
          cancelled: true,
          restoredCount: 0,
          orphanCountAfter: 0,
        };
      }
      DataGateway.loadDemoSection('corrective', {
        setCorrectiveInterventions: (val) => get().setCorrectiveInterventions(val),
        setWorkshopOrders: (val) => get().setWorkshopOrders(val),
        setNeedRequests: (val) => get().setNeedRequests(val),
      });
      const baseline = await loadBaselineCorrectiveData();
      return {
        cancelled: false,
        restoredCount: (baseline.interventions || []).length,
        orphanCountAfter: 0,
      };
    },
  };
}
