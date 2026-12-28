import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import { indexedDBService } from '../../infrastructure/database/IndexedDBService';
import type {
  IRegulatoryControl,
  ISupplierContract,
  ITechnicianHabilitation,
} from '../../types/complianceGovernance';

function persistAndSync<T>(key: string, data: T): T {
  storageService.setItem(key, data);
  indexedDBService.setItem(key, data).catch(() => {});
  const isEmptyFactoryClear =
    storageService.getItem(STORAGE_KEYS.START_MODE) === 'empty' &&
    Array.isArray(data) &&
    data.length === 0;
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

export const ComplianceGovernanceRepo = {
  getRegulatoryControls(): IRegulatoryControl[] {
    const raw = storageService.getItem(STORAGE_KEYS.REGULATORY_CONTROLS);
    return Array.isArray(raw) ? (raw as IRegulatoryControl[]) : [];
  },

  saveRegulatoryControls(controls: IRegulatoryControl[] = []): IRegulatoryControl[] {
    const clean = Array.isArray(controls) ? controls : [];
    return persistAndSync(STORAGE_KEYS.REGULATORY_CONTROLS, clean);
  },

  getSupplierContracts(): ISupplierContract[] {
    const raw = storageService.getItem(STORAGE_KEYS.SUPPLIER_CONTRACTS);
    return Array.isArray(raw) ? (raw as ISupplierContract[]) : [];
  },

  saveSupplierContracts(contracts: ISupplierContract[] = []): ISupplierContract[] {
    const clean = Array.isArray(contracts) ? contracts : [];
    return persistAndSync(STORAGE_KEYS.SUPPLIER_CONTRACTS, clean);
  },

  getTechnicianHabilitations(): ITechnicianHabilitation[] {
    const raw = storageService.getItem(STORAGE_KEYS.TECHNICIAN_HABILITATIONS);
    return Array.isArray(raw) ? (raw as ITechnicianHabilitation[]) : [];
  },

  saveTechnicianHabilitations(
    habilitations: ITechnicianHabilitation[] = []
  ): ITechnicianHabilitation[] {
    const clean = Array.isArray(habilitations) ? habilitations : [];
    return persistAndSync(STORAGE_KEYS.TECHNICIAN_HABILITATIONS, clean);
  },
};
