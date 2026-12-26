import { DataGateway } from '../../../application/DataGateway';
import {
  canManageIso14224CustomCodes,
  normalizeIso14224Code,
  normalizeIso14224CustomCodes,
  validateAndCreateCustomIsoCode,
  type Iso14224CodeCategory,
  type Iso14224CustomCodesStore,
} from '../../../domain/corrective/iso14224FailureCatalog';
import type { IWorkshopOrder } from '../../../domain/corrective/workshopOrderService';
import type { INeedRequest } from '../../../domain/corrective/needRequestService';
import { storageService } from '../../../utils/storageService';
import { Logger } from '../../../core/logger/LoggerService';
import type {
  CorrectiveIntervenantEntry,
  CorrectiveInterventionItem,
  StateUpdater,
} from '../../../types/store';
import {
  ACTIVE_LIVE_KEY,
  resolveUpdate,
  trackRemovedEntityIds,
  resolveActiveActorContext,
} from '../storeBootstrapSlice';
import {
  canManageCorrectiveValidationSession,
  normalizeSessionRole,
  type CorrectiveSliceKeys,
  type StoreGet,
  type StoreSet,
} from './correctiveHelpers';

export type CorrectiveCatalogActionKeys = Pick<
  CorrectiveSliceKeys,
  | 'setCorrectiveInterventions'
  | 'setCorrectiveActionsByPanne'
  | 'setCorrectivePanneCategories'
  | 'setCorrectiveTravauxAFaire'
  | 'setCorrectiveIntervenants'
  | 'setIso14224CustomCodes'
  | 'handleAddIso14224CustomCode'
  | 'handleDeleteIso14224CustomCode'
  | 'setActiveLiveInterventionId'
  | 'setWorkshopOrders'
  | 'setNeedRequests'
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
>;

export function createCorrectiveCatalogActions(
  set: StoreSet,
  get: StoreGet
): CorrectiveCatalogActionKeys {
  return {
    setCorrectiveInterventions: (updater: StateUpdater<CorrectiveInterventionItem[]>) => {
      const prev = get().correctiveInterventions || [];
      const next = resolveUpdate(updater, prev);
      trackRemovedEntityIds('correctiveInterventions', prev, next);
      DataGateway.saveCorrectiveInterventions(next, { machines: get().machines, strict: false });
      set({ correctiveInterventions: next });
    },

    setCorrectiveActionsByPanne: (updater: StateUpdater<Record<string, string[]>>) => {
      const prev = get().correctiveActionsByPanne || {};
      const next = resolveUpdate(updater, prev);
      DataGateway.saveCorrectiveActionsByPanne(next);
      set({ correctiveActionsByPanne: next });
    },

    setCorrectivePanneCategories: (updater: StateUpdater<Record<string, string[]>>) => {
      const prev = get().correctivePanneCategories || {};
      const next = resolveUpdate(updater, prev);
      DataGateway.saveCorrectivePanneCategories(next);
      set({ correctivePanneCategories: next });
    },

    setCorrectiveTravauxAFaire: (updater: StateUpdater<string[]>) => {
      const prev = get().correctiveTravauxAFaire || [];
      const next = resolveUpdate(updater, prev);
      DataGateway.saveCorrectiveTravaux(next);
      set({ correctiveTravauxAFaire: next });
    },

    setCorrectiveIntervenants: (updater: StateUpdater<CorrectiveIntervenantEntry[]>) => {
      const prev = get().correctiveIntervenants || [];
      const next = resolveUpdate(updater, prev);
      DataGateway.saveCorrectiveIntervenants(next);
      set({ correctiveIntervenants: next });
    },

    setIso14224CustomCodes: (updater: StateUpdater<Iso14224CustomCodesStore>) => {
      const prev = normalizeIso14224CustomCodes(get().iso14224CustomCodes);
      const next = normalizeIso14224CustomCodes(resolveUpdate(updater, prev));
      DataGateway.saveIso14224CustomCodes(next);
      set({ iso14224CustomCodes: next });
    },

    handleAddIso14224CustomCode: (input) => {
      const actor = resolveActiveActorContext();
      const effectiveRole = normalizeSessionRole(input?.actorRole);
      const result = validateAndCreateCustomIsoCode(
        {
          ...input,
          actorRole: effectiveRole,
          actorName: input?.actorName || actor.actorName,
        },
        get().iso14224CustomCodes
      );
      if (!result.ok || !('entry' in result)) {
        Logger.warn(
          `[CorrectiveSlice] Rejected ISO 14224 custom code: ${'error' in result ? result.error : 'Unknown error'}`
        );
        return result;
      }
      get().setIso14224CustomCodes(result.nextStore);
      get().appendAuditEvent?.({
        actorId: actor.actorId,
        actorName: input?.actorName || actor.actorName,
        actorRole: effectiveRole || actor.actorRole,
        actionType: 'ISO14224_CUSTOM_CODE_ADDED',
        entityType: 'ISO14224_CATALOG',
        entityId: `${input.category.toUpperCase()}:${result.entry.code}`,
        before: null,
        after: {
          category: input.category,
          code: result.entry.code,
          label: result.entry.label,
        },
      });
      return result;
    },

    handleDeleteIso14224CustomCode: (
      category: Iso14224CodeCategory,
      code: string,
      actorRole?: string
    ) => {
      const effectiveRole = normalizeSessionRole(actorRole);
      if (!canManageIso14224CustomCodes(effectiveRole)) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleDeleteIso14224CustomCode');
        return false;
      }
      const cleanCode = normalizeIso14224Code(code);
      if (!cleanCode) return false;
      const current = normalizeIso14224CustomCodes(get().iso14224CustomCodes);
      const bucketKey: keyof Iso14224CustomCodesStore =
        category === 'mode' ? 'modes' : category === 'cause' ? 'causes' : 'actions';
      const existing = current[bucketKey].find((item) => item.code === cleanCode);
      if (!existing) return false;

      const nextStore: Iso14224CustomCodesStore = {
        ...current,
        [bucketKey]: current[bucketKey].filter((item) => item.code !== cleanCode),
      };
      get().setIso14224CustomCodes(nextStore);
      const actor = resolveActiveActorContext();
      get().appendAuditEvent?.({
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: effectiveRole || actor.actorRole,
        actionType: 'ISO14224_CUSTOM_CODE_DELETED',
        entityType: 'ISO14224_CATALOG',
        entityId: `${category.toUpperCase()}:${cleanCode}`,
        before: { category, code: existing.code, label: existing.label },
        after: null,
      });
      return true;
    },

    setActiveLiveInterventionId: (id: string | number | null) => {
      storageService.setItem(ACTIVE_LIVE_KEY, id);
      set({ activeLiveInterventionId: id });
    },

    setWorkshopOrders: (updater: StateUpdater<IWorkshopOrder[]>) => {
      const prev = get().workshopOrders || [];
      const next = resolveUpdate(updater, prev);
      trackRemovedEntityIds('workshopOrders', prev, next);
      DataGateway.saveWorkshopOrders(next);
      set({ workshopOrders: next });
    },

    setNeedRequests: (updater: StateUpdater<INeedRequest[]>) => {
      const prev = get().needRequests || [];
      const next = resolveUpdate(updater, prev);
      trackRemovedEntityIds('needRequests', prev, next);
      DataGateway.saveNeedRequests(next);
      set({ needRequests: next });
    },

    handleGetCorrectiveActionsForPanne: (anomalie: string) => {
      const dict = get().correctiveActionsByPanne || {};
      if (!anomalie) return [];
      if (Array.isArray(dict[anomalie])) return dict[anomalie];
      const upper = String(anomalie).trim().toUpperCase();
      const matchedKey = Object.keys(dict).find((k) => k.trim().toUpperCase() === upper);
      return matchedKey && Array.isArray(dict[matchedKey]) ? dict[matchedKey] : [];
    },

    handleAddCorrectiveActionForPanne: (panneKey: string, actionText: string) => {
      if (!canManageCorrectiveValidationSession()) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleAddCorrectiveActionForPanne');
        return;
      }
      const cleanKey = String(panneKey || '').trim();
      const cleanText = String(actionText || '').trim();
      if (!cleanKey || !cleanText) return;
      get().setCorrectiveActionsByPanne((prev) => {
        const current = Array.isArray(prev[cleanKey]) ? prev[cleanKey] : [];
        if (current.includes(cleanText)) return prev;
        return { ...prev, [cleanKey]: [...current, cleanText] };
      });
    },

    handleUpdateCorrectiveActionForPanne: (
      panneKey: string,
      actionIndex: number,
      newActionText: string
    ) => {
      if (!canManageCorrectiveValidationSession()) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleUpdateCorrectiveActionForPanne');
        return;
      }
      const cleanText = String(newActionText || '').trim();
      if (!cleanText) return;
      get().setCorrectiveActionsByPanne((prev) => {
        const current = Array.isArray(prev[panneKey]) ? [...prev[panneKey]] : [];
        if (actionIndex < 0 || actionIndex >= current.length) return prev;
        current[actionIndex] = cleanText;
        return { ...prev, [panneKey]: current };
      });
    },

    handleDeleteCorrectiveActionForPanne: (panneKey: string, actionIndex: number) => {
      if (!canManageCorrectiveValidationSession()) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleDeleteCorrectiveActionForPanne');
        return;
      }
      get().setCorrectiveActionsByPanne((prev) => {
        const current = Array.isArray(prev[panneKey]) ? [...prev[panneKey]] : [];
        if (actionIndex < 0 || actionIndex >= current.length) return prev;
        current.splice(actionIndex, 1);
        return { ...prev, [panneKey]: current };
      });
    },

    handleAddPanne: (category: string, panneCode: string) => {
      if (!canManageCorrectiveValidationSession()) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleAddPanne');
        return;
      }
      const cleanCat = String(category || 'M').trim();
      const cleanCode = String(panneCode || '').trim();
      if (!cleanCode) return;
      get().setCorrectivePanneCategories((prev) => {
        const list = Array.isArray(prev[cleanCat]) ? prev[cleanCat] : [];
        if (list.includes(cleanCode)) return prev;
        return { ...prev, [cleanCat]: [...list, cleanCode] };
      });
    },

    handleUpdatePanne: (category: string, oldCode: string, newCode: string) => {
      if (!canManageCorrectiveValidationSession()) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleUpdatePanne');
        return;
      }
      const cleanNew = String(newCode || '').trim();
      if (!cleanNew) return;
      get().setCorrectivePanneCategories((prev) => {
        const list = Array.isArray(prev[category]) ? prev[category] : [];
        return {
          ...prev,
          [category]: list.map((c) => (c === oldCode ? cleanNew : c)),
        };
      });
    },

    handleDeletePanne: (category: string, panneCode: string) => {
      if (!canManageCorrectiveValidationSession()) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleDeletePanne');
        return;
      }
      get().setCorrectivePanneCategories((prev) => {
        const list = Array.isArray(prev[category]) ? prev[category] : [];
        return {
          ...prev,
          [category]: list.filter((c) => c !== panneCode),
        };
      });
    },

    handleAddTravail: (travailText: string) => {
      if (!canManageCorrectiveValidationSession()) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleAddTravail');
        return;
      }
      const clean = String(travailText || '').trim();
      if (!clean) return;
      get().setCorrectiveTravauxAFaire((prev) =>
        (prev || []).includes(clean) ? prev : [...(prev || []), clean]
      );
    },

    handleUpdateTravail: (oldText: string, newText: string) => {
      if (!canManageCorrectiveValidationSession()) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleUpdateTravail');
        return;
      }
      const cleanNew = String(newText || '').trim();
      if (!cleanNew) return;
      get().setCorrectiveTravauxAFaire((prev) =>
        (prev || []).map((t) => (t === oldText ? cleanNew : t))
      );
    },

    handleDeleteTravail: (travailText: string) => {
      if (!canManageCorrectiveValidationSession()) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleDeleteTravail');
        return;
      }
      get().setCorrectiveTravauxAFaire((prev) =>
        (prev || []).filter((t) => t !== travailText)
      );
    },

    handleResetCorrectiveActions: async () => {
      if (!canManageCorrectiveValidationSession()) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleResetCorrectiveActions');
        return;
      }
      DataGateway.syncCmCatalogBaseline({
        setCorrectiveActionsByPanne: (val) => get().setCorrectiveActionsByPanne(val),
        setCorrectivePanneCategories: (val) => get().setCorrectivePanneCategories(val),
        setCorrectiveTravauxAFaire: (val) => get().setCorrectiveTravauxAFaire(val),
      });
    },

    handleForceSyncCorrectiveSeed: async () => {
      if (!canManageCorrectiveValidationSession()) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleForceSyncCorrectiveSeed');
        return {
          interventionsCount: (get().correctiveInterventions || []).length,
          pannesCount: 0,
          categoriesCount: Object.keys(get().correctivePanneCategories || {}).length,
          travauxCount: (get().correctiveTravauxAFaire || []).length,
          actionsCount: Object.keys(get().correctiveActionsByPanne || {}).length,
          intervenantsCount: (get().correctiveIntervenants || []).length,
        };
      }
      const synced = DataGateway.syncCmCatalogBaseline({
        setCorrectiveActionsByPanne: (val) => get().setCorrectiveActionsByPanne(val),
        setCorrectivePanneCategories: (val) => get().setCorrectivePanneCategories(val),
        setCorrectiveTravauxAFaire: (val) => get().setCorrectiveTravauxAFaire(val),
      });
      return {
        interventionsCount: synced.interventionsCount,
        pannesCount: synced.pannesCount,
        categoriesCount: synced.categoriesCount,
        travauxCount: synced.travauxCount,
        actionsCount: synced.actionsCount,
        intervenantsCount: (get().correctiveIntervenants || []).length,
      };
    },
  };
}
