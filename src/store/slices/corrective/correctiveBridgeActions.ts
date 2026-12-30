import { StockCalculationService } from '../../../domain/pdr/services/StockCalculationService';
import {
  createWorkshopOrderRecord,
  validateWorkshopOrderTransition,
  type IWorkshopOrder,
  type WorkshopOrderStatus,
} from '../../../domain/corrective/workshopOrderService';
import {
  createNeedRequestRecord,
  validateNeedRequestTransition,
  validateNeedRequestFastTrack,
  getEffectivePolicyTags,
  type INeedRequest,
  type NeedRequestStatus,
  type CreateNeedRequestInput,
  type NeedMaterialClass,
} from '../../../domain/corrective/needRequestService';
import { Logger } from '../../../core/logger/LoggerService';
import {
  resolveAuthoritativeActorRole,
  resolveActiveActorContext,
} from '../storeBootstrapSlice';
import {
  canCreateNeedRequestSession,
  canCreateWorkshopOrderSession,
  canManageCorrectiveValidationSession,
  isMachineArchivedInStore,
  matchesIntervention,
  normalizeSessionRole,
  type CorrectiveSliceKeys,
  type StoreGet,
} from './correctiveHelpers';

export type CorrectiveBridgeActionKeys = Pick<
  CorrectiveSliceKeys,
  | 'handleCreateWorkshopOrder'
  | 'handleTransitionWorkshopOrderStatus'
  | 'handleCreateNeedRequest'
  | 'handleReviewNeedRequest'
  | 'handleTransitionNeedRequestStatus'
  | 'handleFastTrackNeedRequest'
>;

export function createCorrectiveBridgeActions(get: StoreGet): CorrectiveBridgeActionKeys {
  return {
    handleCreateWorkshopOrder: (payload) => {
      try {
        if (!canCreateWorkshopOrderSession((payload as any)?.actorRole)) {
          Logger.warn('[CorrectiveSlice] RBAC blocked handleCreateWorkshopOrder');
          return null;
        }
        const targetMachine = String(payload?.id_machine || '').trim();
        if (targetMachine && isMachineArchivedInStore(get().machines || [], targetMachine)) {
          Logger.warn(
            `[CorrectiveSlice] Refused workshop order on archived machine: ${targetMachine}`
          );
          return null;
        }
        const requestedBtKey = String(payload?.id_bt || payload?.id_di || '').trim().toUpperCase();
        if (requestedBtKey) {
          const linkedBt = (get().correctiveInterventions || []).find((bt) =>
            matchesIntervention(bt, requestedBtKey)
          );
          if (linkedBt && (linkedBt.statut === 'CLOTURE' || linkedBt.statut === 'ANNULE')) {
            Logger.warn(
              `[CorrectiveSlice] Refused workshop order linked to terminal BT (${linkedBt.statut})`
            );
            return null;
          }
        }
        const existingOrders = get().workshopOrders || [];
        const created = createWorkshopOrderRecord(payload, existingOrders);
        get().setWorkshopOrders([created, ...existingOrders]);

        const targetBtKey = String(created.id_bt || created.id_di || '').trim().toUpperCase();
        if (targetBtKey) {
          const nowIso = new Date().toISOString();
          get().setCorrectiveInterventions((prev) =>
            (prev || []).map((bt) => {
              if (!matchesIntervention(bt, targetBtKey)) return bt;
              if (bt.statut === 'CLOTURE' || bt.statut === 'ANNULE') return bt;
              return {
                ...bt,
                statut: 'EN_ATTENTE_PDR',
                action_fermee: 'NON',
                id_bon_atelier: created.id,
                code_bon_atelier: created.code_bon,
                statut_bon_atelier: created.statut,
                updated_at: nowIso,
              };
            })
          );
        }

        const actor = resolveActiveActorContext();
        get().appendAuditEvent?.({
          actorId: actor.actorId,
          actorName: actor.actorName,
          actorRole: normalizeSessionRole((payload as any)?.actorRole) || actor.actorRole,
          actionType: 'WORKSHOP_ORDER_CREATED',
          entityType: 'WORKSHOP_ORDER',
          entityId: String(created.id),
          before: null,
          after: {
            code_bon: created.code_bon,
            id_machine: created.id_machine,
            id_bt: created.id_bt || null,
            statut: created.statut,
          },
        });
        return created;
      } catch {
        return null;
      }
    },

    handleTransitionWorkshopOrderStatus: (
      orderId: string,
      nextStatus: WorkshopOrderStatus,
      observation?: string,
      costDetails?: { heures_atelier?: number; cout_atelier?: number }
    ) => {
      if (!canManageCorrectiveValidationSession()) {
        return {
          valid: false,
          reason:
            "Sécurité RBAC : seul un Administrateur ou Responsable Maintenance peut piloter le statut d'un Bon d'Atelier.",
        };
      }
      const orders = get().workshopOrders || [];
      const target = orders.find(
        (o) => String(o.id) === String(orderId) || String(o.code_bon) === String(orderId)
      );
      if (!target) {
        return { valid: false, reason: "Bon d'atelier introuvable." };
      }

      const check = validateWorkshopOrderTransition(target.statut, nextStatus);
      if (!check.valid) {
        return { valid: false, reason: check.reason };
      }

      const nowIso = new Date().toISOString();
      const updatedOrder: IWorkshopOrder = {
        ...target,
        statut: check.normalizedTarget || nextStatus,
        date_statut: nowIso,
        ...(observation !== undefined ? { observation } : {}),
        ...(costDetails?.heures_atelier !== undefined &&
        Number.isFinite(Number(costDetails.heures_atelier))
          ? { heures_atelier: Math.max(0, Number(costDetails.heures_atelier)) }
          : {}),
        ...(costDetails?.cout_atelier !== undefined &&
        Number.isFinite(Number(costDetails.cout_atelier))
          ? { cout_atelier: Math.max(0, Number(costDetails.cout_atelier)) }
          : {}),
      };

      const nextOrders = orders.map((o) =>
        String(o.id) === String(target.id) ? updatedOrder : o
      );
      get().setWorkshopOrders(nextOrders);

      // Sync parent corrective BT status metadata (without auto-closing BT)
      const parentKey = String(target.id_bt || target.id_di || '').trim().toUpperCase();
      if (parentKey) {
        get().setCorrectiveInterventions((prev) =>
          (prev || []).map((bt) =>
            matchesIntervention(bt, parentKey)
              ? {
                  ...bt,
                  statut_bon_atelier: updatedOrder.statut,
                  code_bon_atelier: updatedOrder.code_bon,
                  updated_at: nowIso,
                }
              : bt
          )
        );
      }

      // Sync linked NeedRequests to RECU_STRUCTURE when WorkshopOrder reaches RECEPTIONNE_MONTAGE
      if (updatedOrder.statut === 'RECEPTIONNE_MONTAGE') {
        const currentNeeds = get().needRequests || [];
        let needsChanged = false;
        const nextNeeds = currentNeeds.map((req) => {
          if (
            String(req.id_workshop_order || '').trim() === String(updatedOrder.id) &&
            req.statut === 'APPROVISIONNEMENT'
          ) {
            needsChanged = true;
            return {
              ...req,
              statut: 'RECU_STRUCTURE' as NeedRequestStatus,
              date_statut: nowIso,
              timestamps: {
                ...(req.timestamps || {}),
                RECU_STRUCTURE: nowIso,
              },
            };
          }
          return req;
        });
        if (needsChanged) {
          get().setNeedRequests(nextNeeds);
        }
      }

      const actor = resolveActiveActorContext();
      get().appendAuditEvent?.({
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: normalizeSessionRole() || actor.actorRole,
        actionType: 'WORKSHOP_ORDER_STATUS_CHANGED',
        entityType: 'WORKSHOP_ORDER',
        entityId: String(updatedOrder.id),
        before: { statut: target.statut },
        after: {
          statut: updatedOrder.statut,
          heures_atelier: updatedOrder.heures_atelier,
          cout_atelier: updatedOrder.cout_atelier,
        },
      });

      return { valid: true, order: updatedOrder };
    },

    handleCreateNeedRequest: (payload: CreateNeedRequestInput) => {
      try {
        if (!canCreateNeedRequestSession((payload as any)?.actorRole)) {
          Logger.warn('[CorrectiveSlice] RBAC blocked handleCreateNeedRequest');
          return null;
        }
        const targetMachine = String(payload?.id_machine || '').trim();
        if (targetMachine && isMachineArchivedInStore(get().machines || [], targetMachine)) {
          Logger.warn(
            `[CorrectiveSlice] Refused need request on archived machine: ${targetMachine}`
          );
          return null;
        }
        const requestedBtKey = String(payload?.id_bt || payload?.id_di || '').trim().toUpperCase();
        if (requestedBtKey) {
          const linkedBt = (get().correctiveInterventions || []).find((bt) =>
            matchesIntervention(bt, requestedBtKey)
          );
          if (linkedBt && (linkedBt.statut === 'CLOTURE' || linkedBt.statut === 'ANNULE')) {
            Logger.warn(
              `[CorrectiveSlice] Refused need request linked to terminal BT (${linkedBt.statut})`
            );
            return null;
          }
        }
        const existing = get().needRequests || [];
        const materialClass = String(payload.material_class || 'PDR')
          .trim()
          .toUpperCase() as NeedMaterialClass;

        let resolvedTags = payload.policy_tags_snapshot;
        if (!Array.isArray(resolvedTags) || resolvedTags.length === 0) {
          let matchedEntity: any = null;
          if (materialClass === 'PART') {
            const key = String(payload.id_part || payload.nom_part || '').trim().toUpperCase();
            if (key) {
              matchedEntity = (get().partDesignations || []).find(
                (p: any) =>
                  String(p?.id || '').trim().toUpperCase() === key ||
                  String(p?.ref || '').trim().toUpperCase() === key ||
                  String(p?.code || '').trim().toUpperCase() === key
              );
            }
          } else if (materialClass === 'COMPONENT') {
            const key = String(payload.id_composant || payload.nom_composant || '')
              .trim()
              .toUpperCase();
            if (key) {
              matchedEntity =
                (get().warehouseItems || []).find(
                  (w: any) =>
                    String(w?.id_warehouse_item || w?.id || '').trim().toUpperCase() === key ||
                    String(w?.code || w?.ref || '').trim().toUpperCase() === key
                ) ||
                (get().compTemplates || []).find(
                  (c: any) => String(c?.id || c?.code || '').trim().toUpperCase() === key
                );
            }
          } else if (materialClass === 'PDR') {
            const key = String(payload.id_ref_pdr || payload.designation_pdr || '')
              .trim()
              .toUpperCase();
            if (key) {
              matchedEntity = (get().rawStock || []).find(
                (s: any) =>
                  String(s?.id || '').trim().toUpperCase() === key ||
                  String(s?.ref || '').trim().toUpperCase() === key ||
                  String(s?.code || '').trim().toUpperCase() === key
              );
            }
          }
          resolvedTags = getEffectivePolicyTags(matchedEntity, materialClass);
        }

        const created = createNeedRequestRecord(
          { ...payload, policy_tags_snapshot: resolvedTags },
          existing
        );
        get().setNeedRequests([created, ...existing]);

        const parentKey = String(created.id_bt || created.id_di || '').trim().toUpperCase();
        if (parentKey) {
          const nowIso = new Date().toISOString();
          get().setCorrectiveInterventions((prev) =>
            (prev || []).map((bt) => {
              if (!matchesIntervention(bt, parentKey)) return bt;
              if (bt.statut === 'CLOTURE' || bt.statut === 'ANNULE') return bt;
              return {
                ...bt,
                statut: 'EN_ATTENTE_PDR',
                action_fermee: 'NON',
                updated_at: nowIso,
              };
            })
          );
        }

        const actor = resolveActiveActorContext();
        get().appendAuditEvent?.({
          actorId: actor.actorId,
          actorName: actor.actorName,
          actorRole: normalizeSessionRole((payload as any)?.actorRole) || actor.actorRole,
          actionType: 'NEED_REQUEST_CREATED',
          entityType: 'NEED_REQUEST',
          entityId: String(created.id),
          before: null,
          after: {
            code_demande: created.code_demande,
            id_machine: created.id_machine,
            material_class: created.material_class,
            statut: created.statut,
          },
        });

        return created;
      } catch {
        return null;
      }
    },

    handleReviewNeedRequest: (needId: string, decisionPayload) => {
      const currentNeeds = get().needRequests || [];
      const target = currentNeeds.find((r) => String(r.id) === String(needId));
      if (!target) {
        return { valid: false, reason: 'Demande de besoin introuvable.' };
      }

      const targetStatus = decisionPayload.decision as NeedRequestStatus;
      const actor = resolveActiveActorContext();
      const role = resolveAuthoritativeActorRole(
        decisionPayload.actorRole,
        actor.actorRole === 'SYSTEM_OFFLINE' ? '' : actor.actorRole
      );

      const check = validateNeedRequestTransition(target.statut, targetStatus, {
        actorRole: role,
        canal_appro: decisionPayload.canal_appro ?? null,
        existingCanalAppro: target.canal_appro ?? null,
        material_class: target.material_class,
        notes_superviseur: decisionPayload.notes_superviseur,
        motif_rejet: decisionPayload.motif_rejet,
      });
      if (!check.valid) {
        return { valid: false, reason: check.reason };
      }

      const nowIso = new Date().toISOString();
      let createdWorkshopOrder: IWorkshopOrder | null = null;

      if (targetStatus === 'APPROVISIONNEMENT' && decisionPayload.canal_appro === 'ATELIER') {
        createdWorkshopOrder = get().handleCreateWorkshopOrder({
          type_demande: decisionPayload.workshopOrderType || 'REALISATION',
          id_machine: target.id_machine,
          id_bt: target.id_bt || null,
          id_di: target.id_di || null,
          id_part: target.id_part || null,
          id_composant: target.id_composant || null,
          quantite: target.quantite,
          description_travaux: target.description_besoin,
          observation: decisionPayload.notes_superviseur || '',
          emetteur_user_id: decisionPayload.actorId || actor.actorId,
          emetteur_name: decisionPayload.actorName || actor.actorName,
          ...(role ? { actorRole: role } : {}),
        } as any);
        if (!createdWorkshopOrder) {
          return {
            valid: false,
            reason:
              "Création du Bon d'Atelier Mécanique échouée (machine archivée, BT clôturé ou droits insuffisants) : transition vers APPROVISIONNEMENT (ATELIER) annulée.",
          };
        }
      }

      const updatedNeed: INeedRequest = {
        ...target,
        statut: targetStatus,
        canal_appro:
          targetStatus === 'APPROVISIONNEMENT'
            ? decisionPayload.canal_appro ?? target.canal_appro ?? null
            : target.canal_appro ?? null,
        ...(decisionPayload.notes_superviseur !== undefined
          ? { notes_superviseur: decisionPayload.notes_superviseur }
          : {}),
        ...(decisionPayload.motif_rejet !== undefined
          ? { motif_rejet: decisionPayload.motif_rejet }
          : {}),
        ...(decisionPayload.id_sortie_demand !== undefined
          ? { id_sortie_demand: decisionPayload.id_sortie_demand }
          : {}),
        ...(createdWorkshopOrder
          ? {
              id_workshop_order: createdWorkshopOrder.id,
              code_workshop_order: createdWorkshopOrder.code_bon,
            }
          : {}),
        date_statut: nowIso,
        timestamps: {
          ...(target.timestamps || {}),
          [targetStatus]: nowIso,
        },
      };

      get().setNeedRequests(
        currentNeeds.map((r) => (String(r.id) === String(needId) ? updatedNeed : r))
      );

      get().appendAuditEvent?.({
        actorId: decisionPayload.actorId || actor.actorId,
        actorName: decisionPayload.actorName || actor.actorName,
        actorRole: role || actor.actorRole,
        actionType: 'NEED_REQUEST_REVIEWED',
        entityType: 'NEED_REQUEST',
        entityId: String(updatedNeed.id),
        before: { statut: target.statut, canal_appro: target.canal_appro || null },
        after: {
          statut: updatedNeed.statut,
          canal_appro: updatedNeed.canal_appro || null,
          id_workshop_order: updatedNeed.id_workshop_order || null,
        },
      });

      return {
        valid: true,
        needRequest: updatedNeed,
        workshopOrder: createdWorkshopOrder,
      };
    },

    handleTransitionNeedRequestStatus: (
      needId: string,
      nextStatus: NeedRequestStatus,
      context = {}
    ) => {
      const currentNeeds = get().needRequests || [];
      const target = currentNeeds.find((r) => String(r.id) === String(needId));
      if (!target) {
        return { valid: false, reason: 'Demande de besoin introuvable.' };
      }

      const linkedWo = target.id_workshop_order
        ? (get().workshopOrders || []).find(
            (o) => String(o.id) === String(target.id_workshop_order)
          ) || null
        : null;

      const resolvedRole = normalizeSessionRole(context.actorRole);

      const check = validateNeedRequestTransition(target.statut, nextStatus, {
        actorRole: resolvedRole,
        isTechnician: context.isTechnician,
        existingCanalAppro: target.canal_appro ?? null,
        linkedWorkshopOrder: linkedWo,
        material_class: target.material_class,
        notes_superviseur: context.notes_superviseur ?? target.notes_superviseur,
        motif_rejet: context.motif_rejet,
        observation_pose_essai: context.observation_pose_essai,
      });
      if (!check.valid) {
        return { valid: false, reason: check.reason };
      }

      const nowIso = new Date().toISOString();
      const updatedNeed: INeedRequest = {
        ...target,
        statut: nextStatus,
        ...(context.observation_pose_essai !== undefined
          ? { observation_pose_essai: context.observation_pose_essai }
          : {}),
        ...(context.notes_superviseur !== undefined
          ? { notes_superviseur: context.notes_superviseur }
          : {}),
        ...(context.motif_rejet !== undefined ? { motif_rejet: context.motif_rejet } : {}),
        date_statut: nowIso,
        timestamps: {
          ...(target.timestamps || {}),
          [nextStatus]: nowIso,
        },
      };

      get().setNeedRequests(
        currentNeeds.map((r) => (String(r.id) === String(needId) ? updatedNeed : r))
      );

      const actor = resolveActiveActorContext();
      get().appendAuditEvent?.({
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: resolvedRole || actor.actorRole,
        actionType: 'NEED_REQUEST_STATUS_CHANGED',
        entityType: 'NEED_REQUEST',
        entityId: String(updatedNeed.id),
        before: { statut: target.statut },
        after: { statut: updatedNeed.statut },
      });

      return { valid: true, needRequest: updatedNeed };
    },

    handleFastTrackNeedRequest: (needId: string, options = {}) => {
      const currentNeeds = get().needRequests || [];
      const target = currentNeeds.find((r) => String(r.id) === String(needId));
      if (!target) {
        return { valid: false, reason: 'Demande de besoin introuvable.' };
      }

      const actor = resolveActiveActorContext();
      const effectiveRole = resolveAuthoritativeActorRole(options?.actorRole, actor.actorRole);

      const linkedWo = target.id_workshop_order
        ? (get().workshopOrders || []).find(
            (o) => String(o.id) === String(target.id_workshop_order)
          ) || null
        : null;

      // Read-only live stock check when a catalog PDR reference is specified (zero stock mutation)
      let availableStock: number | null = null;
      const refKey = String(target.id_ref_pdr || '').trim().toUpperCase();
      if (refKey) {
        const stockMatch = (get().rawStock || []).find((s: any) => {
          const keys = [s?.ref, s?.reference, s?.code_article, s?.code]
            .map((v) => String(v || '').trim().toUpperCase())
            .filter(Boolean);
          return keys.includes(refKey);
        });
        if (stockMatch) {
          availableStock = StockCalculationService.calculateStockActuel(
            stockMatch,
            get().mouvements || []
          );
        }
      }

      const check = validateNeedRequestFastTrack(target, {
        actorRole: effectiveRole,
        isTechnician: options?.isTechnician,
        availableStock,
        linkedWorkshopOrder: linkedWo,
        closeFieldImmediately: Boolean(options?.closeFieldImmediately),
      });
      if (!check.valid || !check.targetStatus) {
        return { valid: false, reason: check.reason };
      }

      const nowIso = new Date().toISOString();
      const targetStatus = check.targetStatus;
      const nextTimestamps: Partial<Record<NeedRequestStatus, string>> = {
        ...(target.timestamps || {}),
        REVUE_SUPERVISEUR: target.timestamps?.REVUE_SUPERVISEUR || nowIso,
        APPROVISIONNEMENT: target.timestamps?.APPROVISIONNEMENT || nowIso,
        RECU_STRUCTURE: target.timestamps?.RECU_STRUCTURE || nowIso,
        REMIS_TECHNICIEN: target.timestamps?.REMIS_TECHNICIEN || nowIso,
        ...(targetStatus === 'CLOTURE_FIELD'
          ? {
              POSE_ESSAI: target.timestamps?.POSE_ESSAI || nowIso,
              CLOTURE_FIELD: nowIso,
            }
          : {}),
      };

      const noteText =
        options?.notes_superviseur !== undefined
          ? String(options.notes_superviseur).trim()
          : target.notes_superviseur || 'Remise Express Stock (Mode Usine Flexible)';

      const updatedNeed: INeedRequest = {
        ...target,
        statut: targetStatus,
        canal_appro: 'STOCK',
        fast_track: true,
        notes_superviseur: noteText,
        date_statut: nowIso,
        timestamps: nextTimestamps,
      };

      get().setNeedRequests(
        currentNeeds.map((r) => (String(r.id) === String(needId) ? updatedNeed : r))
      );

      get().appendAuditEvent?.({
        actorId: String(options?.actorId || actor.actorId || 'ADMIN'),
        actorName: String(options?.actorName || actor.actorName || 'Administrateur'),
        actorRole: effectiveRole || actor.actorRole,
        actionType: 'NEED_REQUEST_FAST_TRACK',
        entityType: 'NEED_REQUEST',
        entityId: String(target.code_demande || target.id),
        before: {
          statut: target.statut,
          canal_appro: target.canal_appro || null,
          fast_track: Boolean(target.fast_track),
        },
        after: {
          statut: updatedNeed.statut,
          canal_appro: 'STOCK',
          fast_track: true,
          id_ref_pdr: target.id_ref_pdr || null,
          quantite: target.quantite,
          available_stock_snapshot: availableStock,
        },
      });

      return { valid: true, needRequest: updatedNeed };
    },
  };
}
