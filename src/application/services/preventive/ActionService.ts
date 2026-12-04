import { storageService } from '../../../utils/storageService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { loadCollection } from '../../../infrastructure/persistence/migrateStorage';
import type { IPreventiveActionCatalogItem } from '../../../types/store';
import {
  normalizeEn13306StrategyType,
  normalizeIsoActivityCode,
} from './ComponentTemplateInheritanceService';

export const STORAGE_KEY_ACTIONS = STORAGE_KEYS.PREVENTIVE_ACTIONS;

export interface ActionCatalogStorageAdapter {
  getActions: () => IPreventiveActionCatalogItem[];
  saveActions: (actions: IPreventiveActionCatalogItem[]) => void;
}

/**
 * Persistence service managing standardized Preventive Action catalog entries
 * (code, label, maintenance type, default frequency, and duration).
 */
export class ActionService {
  static getActions(): IPreventiveActionCatalogItem[] {
    return loadCollection<IPreventiveActionCatalogItem[]>(STORAGE_KEY_ACTIONS, {
      allowDemoFallback: false,
      demoSeed: [],
    });
  }

  static saveActions(actions: IPreventiveActionCatalogItem[]): void {
    try {
      storageService.setItem(STORAGE_KEY_ACTIONS, actions);
    } catch {
      // storage error handling
    }
  }

  static addAction(
    actionData: Partial<IPreventiveActionCatalogItem>,
    adapter: ActionCatalogStorageAdapter = ActionService
  ): IPreventiveActionCatalogItem[] {
    const current = [...adapter.getActions()];
    const code = String(actionData.code || 'X').trim().toUpperCase();
    const libelle = String(actionData.libelle || 'Action').trim();
    const shortLib = libelle.replace(/[^a-zA-Z0-9]/g, '').slice(0, 5).toUpperCase();
    const seq = String(current.length + 1).padStart(3, '0');

    const {
      strategy_type: rawStrategy,
      iso_activity_code: rawIsoActivity,
      ...restActionData
    } = actionData;
    const normalizedStrategy = normalizeEn13306StrategyType(rawStrategy);
    const normalizedIsoActivity = normalizeIsoActivityCode(rawIsoActivity);

    const newAction: IPreventiveActionCatalogItem = {
      ...restActionData,
      id: actionData.id ?? `ACT-${code}-${shortLib}-${seq}`,
      action_id: `ACT-${code}-${shortLib}-${seq}`,
      code,
      libelle,
      description: actionData.description || '',
      type_maintenance: actionData.type_maintenance || 'Préventif',
      frequence_defaut: actionData.frequence_defaut || '1M',
      color: actionData.color || '#3b82f6',
      symbole: actionData.symbole || code,
      duree_estimee_min: Number(actionData.duree_estimee_min) || 30,
      ...(normalizedIsoActivity ? { iso_activity_code: normalizedIsoActivity } : {}),
      ...(normalizedStrategy ? { strategy_type: normalizedStrategy } : {}),
      ...(actionData.machine_condition ? { machine_condition: actionData.machine_condition } : {}),
      ...(actionData.acceptance_criteria ? { acceptance_criteria: actionData.acceptance_criteria } : {}),
      active: true,
      created_at: new Date().toISOString(),
    };

    current.push(newAction);
    adapter.saveActions(current);
    return current;
  }

  static updateAction(
    action_id: string | number,
    updatedFields: Partial<IPreventiveActionCatalogItem>,
    adapter: ActionCatalogStorageAdapter = ActionService
  ): IPreventiveActionCatalogItem[] {
    const current = [...adapter.getActions()];
    const idx = current.findIndex((a) => (a.action_id || a.id) === action_id);
    if (idx !== -1) {
      const hasStrategyUpdate = Object.prototype.hasOwnProperty.call(
        updatedFields || {},
        'strategy_type'
      );
      const hasIsoActivityUpdate = Object.prototype.hasOwnProperty.call(
        updatedFields || {},
        'iso_activity_code'
      );
      const {
        strategy_type: rawStrategy,
        iso_activity_code: rawIsoActivity,
        ...restUpdates
      } = updatedFields || {};
      const nextItem: IPreventiveActionCatalogItem = {
        ...current[idx],
        ...restUpdates,
        updated_at: new Date().toISOString(),
      };
      if (hasStrategyUpdate) {
        const normalizedStrategy = normalizeEn13306StrategyType(rawStrategy);
        if (normalizedStrategy) {
          nextItem.strategy_type = normalizedStrategy;
        } else {
          delete nextItem.strategy_type;
        }
      }
      if (hasIsoActivityUpdate) {
        const normalizedIsoActivity = normalizeIsoActivityCode(rawIsoActivity);
        if (normalizedIsoActivity) {
          nextItem.iso_activity_code = normalizedIsoActivity;
        } else {
          delete nextItem.iso_activity_code;
        }
      }
      current[idx] = nextItem;
      adapter.saveActions(current);
    }
    return current;
  }

  static deleteAction(
    action_id: string | number,
    adapter: ActionCatalogStorageAdapter = ActionService
  ): IPreventiveActionCatalogItem[] {
    const current = adapter.getActions();
    const filtered = current.filter((a) => (a.action_id || a.id) !== action_id);
    adapter.saveActions(filtered);
    return filtered;
  }
}

export default ActionService;
