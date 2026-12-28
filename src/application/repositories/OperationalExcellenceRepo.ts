import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import { indexedDBService } from '../../infrastructure/database/IndexedDBService';
import type {
  IAtelierNote,
  IMachineDocument,
  IPlantLayout2DConfig,
  IShiftHandoverRecord,
} from '../../types/operationalExcellence';

const DEFAULT_PLANT_LAYOUT: IPlantLayout2DConfig = { positions: {} };

function isEmptyPayload(data: unknown): boolean {
  if (Array.isArray(data)) return data.length === 0;
  if (data && typeof data === 'object') {
    const rec = data as { positions?: Record<string, unknown> };
    if (rec.positions && typeof rec.positions === 'object') {
      return Object.keys(rec.positions).length === 0;
    }
    return Object.keys(data).length === 0;
  }
  return !data;
}

function persistAndSync<T>(key: string, _entityName: string, data: T): T {
  storageService.setItem(key, data);
  indexedDBService.setItem(key, data).catch(() => {});
  const isEmptyFactoryClear =
    storageService.getItem(STORAGE_KEYS.START_MODE) === 'empty' && isEmptyPayload(data);
  if (!isEmptyFactoryClear) {
    void import('../../services/serverSyncService')
      .then(({ serverSyncService }) => {
        serverSyncService.scheduleAutoPush();
      })
      .catch(() => {
        // Ignore in headless tests without LAN server
      });
  }
  return data;
}

export const OperationalExcellenceRepo = {
  getAtelierNotes(): IAtelierNote[] {
    const raw = storageService.getItem(STORAGE_KEYS.ATELIER_NOTES);
    return Array.isArray(raw) ? (raw as IAtelierNote[]) : [];
  },

  saveAtelierNotes(notes: IAtelierNote[] = []): IAtelierNote[] {
    const clean = Array.isArray(notes) ? notes : [];
    return persistAndSync(STORAGE_KEYS.ATELIER_NOTES, 'atelierNotes', clean);
  },

  getShiftHandovers(): IShiftHandoverRecord[] {
    const raw = storageService.getItem(STORAGE_KEYS.SHIFT_HANDOVERS);
    return Array.isArray(raw) ? (raw as IShiftHandoverRecord[]) : [];
  },

  saveShiftHandovers(records: IShiftHandoverRecord[] = []): IShiftHandoverRecord[] {
    const clean = Array.isArray(records) ? records : [];
    return persistAndSync(STORAGE_KEYS.SHIFT_HANDOVERS, 'shiftHandovers', clean);
  },

  getPlantLayout2D(): IPlantLayout2DConfig {
    const raw = storageService.getItem(STORAGE_KEYS.PLANT_LAYOUT_2D);
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const obj = raw as IPlantLayout2DConfig;
      return {
        positions: obj.positions && typeof obj.positions === 'object' ? obj.positions : {},
        ...(obj.updatedAt ? { updatedAt: obj.updatedAt } : {}),
        ...(obj.updatedBy ? { updatedBy: obj.updatedBy } : {}),
      };
    }
    return { ...DEFAULT_PLANT_LAYOUT, positions: {} };
  },

  savePlantLayout2D(config: IPlantLayout2DConfig = DEFAULT_PLANT_LAYOUT): IPlantLayout2DConfig {
    const clean: IPlantLayout2DConfig = {
      positions: config && config.positions && typeof config.positions === 'object' ? config.positions : {},
      updatedAt: config?.updatedAt || new Date().toISOString(),
      ...(config?.updatedBy ? { updatedBy: config.updatedBy } : {}),
    };
    return persistAndSync(STORAGE_KEYS.PLANT_LAYOUT_2D, 'plantLayout2D', clean);
  },

  getMachineDocuments(): IMachineDocument[] {
    const raw = storageService.getItem(STORAGE_KEYS.MACHINE_DOCUMENTS);
    return Array.isArray(raw) ? (raw as IMachineDocument[]) : [];
  },

  saveMachineDocuments(docs: IMachineDocument[] = []): IMachineDocument[] {
    const clean = Array.isArray(docs) ? docs : [];
    return persistAndSync(STORAGE_KEYS.MACHINE_DOCUMENTS, 'machineDocuments', clean);
  },
};
