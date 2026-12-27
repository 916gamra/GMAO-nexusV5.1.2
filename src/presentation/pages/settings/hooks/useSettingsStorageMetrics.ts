import { useEffect, useMemo, useState } from 'react';
import { storageService } from '../../../../utils/storageService';
import { indexedDBService } from '../../../../infrastructure/database/IndexedDBService';
import { STORAGE_KEYS } from '../../../../infrastructure/persistence/storageKeys';
import { Logger } from '../../../../core/logger/LoggerService';
import type { LinkedFileHandleLike } from '../SettingsView';

export interface UseSettingsStorageMetricsParams {
  rawStock: unknown[];
  mouvements: unknown[];
  machines: unknown[];
  families: unknown[];
  templates: unknown[];
  zones: unknown[];
  technicians: unknown[];
  operations: unknown[];
  types: unknown[];
  preventiveTasks: unknown[];
  correctiveInterventions: unknown[];
  linkedFileHandle?: LinkedFileHandleLike | null;
  showToast?: (message: string, type?: string) => void;
}

export function useSettingsStorageMetrics({
  rawStock,
  mouvements,
  machines,
  families,
  templates,
  zones,
  technicians,
  operations,
  types,
  preventiveTasks,
  correctiveInterventions,
  linkedFileHandle,
  showToast,
}: UseSettingsStorageMetricsParams) {
  const localStorageSizeKB = useMemo(() => {
    let total = 0;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const ls = window.localStorage;
        for (const x in ls) {
          if (Object.prototype.hasOwnProperty.call(ls, x)) {
            total += (String(ls[x] || '').length + x.length) * 2;
          }
        }
      }
    } catch {
      // Ignore blocked Web Storage in sandboxed iframes
    }
    return (total / 1024).toFixed(1);
  }, [rawStock, mouvements, machines, families, templates, zones, technicians, operations, types]);

  const [allocatedCacheCeilingMB, setAllocatedCacheCeilingMB] = useState(() => {
    const canonical = storageService.getItem(STORAGE_KEYS.STORAGE_CEILING_MB);
    if (canonical) return Number(canonical) || 1024;
    const legacy = storageService.getItem(STORAGE_KEYS.CACHE_CEILING_MB);
    if (legacy) {
      const migrated = Number(legacy) || 1024;
      storageService.setItem(STORAGE_KEYS.STORAGE_CEILING_MB, migrated);
      storageService.removeItem(STORAGE_KEYS.CACHE_CEILING_MB);
      return migrated;
    }
    return 1024;
  });

  const [idbQuotaInfo, setIdbQuotaInfo] = useState({
    usageBytes: 0,
    usageMB: '0.00',
    usageKB: '0.0',
    allocatedCeilingMB: 1024,
    browserQuotaGB: '1.0',
    percentage: '0.00',
    isPersisted: false,
  });

  useEffect(() => {
    let mounted = true;
    void indexedDBService
      .getStorageQuotaInfo(allocatedCacheCeilingMB)
      .then((info) => {
        if (mounted && info) {
          setIdbQuotaInfo(info);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [rawStock, mouvements, machines, preventiveTasks, correctiveInterventions, allocatedCacheCeilingMB]);

  const handleCeilingChange = (newCeilingMB: number | string) => {
    const val = Number(newCeilingMB) || 1024;
    setAllocatedCacheCeilingMB(val);
    storageService.setItem(STORAGE_KEYS.STORAGE_CEILING_MB, val);
    storageService.removeItem(STORAGE_KEYS.CACHE_CEILING_MB);
    void indexedDBService.requestPersistentStorage();
    showToast?.(
      `Capacité Cache Navigateur (IndexedDB L2) configurée sur ${val >= 1024 ? `${val / 1024} GB` : `${val} MB`}`,
      'success'
    );
  };

  const totalUsedMB = useMemo(() => {
    const l1MB = parseFloat(localStorageSizeKB) / 1024;
    const l2MB = parseFloat(idbQuotaInfo.usageMB) || 0;
    return Math.max(l1MB, l2MB).toFixed(2);
  }, [localStorageSizeKB, idbQuotaInfo.usageMB]);

  const storagePercentage = useMemo(() => {
    const usedMB = parseFloat(totalUsedMB) || 0;
    return Math.min(100, (usedMB / allocatedCacheCeilingMB) * 100).toFixed(2);
  }, [totalUsedMB, allocatedCacheCeilingMB]);

  const [fileDetails, setFileDetails] = useState({ size: '—', lastModified: 'Non lié' });
  useEffect(() => {
    async function fetchFileDetails() {
      if (linkedFileHandle) {
        try {
          const file = await linkedFileHandle.getFile();
          const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
          const date = new Date(file.lastModified);
          const formattedDate =
            date.toLocaleDateString('fr-FR') +
            ' ' +
            date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
          setFileDetails({ size: `${sizeMB} Mo`, lastModified: formattedDate });
        } catch (e) {
          Logger.error('Failed to get linked file details:', e, 'useSettingsStorageMetrics');
        }
      } else {
        setFileDetails({ size: '—', lastModified: 'Non lié' });
      }
    }
    void fetchFileDetails();
  }, [linkedFileHandle]);

  return {
    localStorageSizeKB,
    allocatedCacheCeilingMB,
    idbQuotaInfo,
    handleCeilingChange,
    totalUsedMB,
    storagePercentage,
    fileDetails,
  };
}
