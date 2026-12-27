import React, { useState, useMemo, useEffect } from 'react';
import AnimatedPage from '../../components/common/AnimatedPage';
import PageHeaderIcon from '../../components/common/PageHeaderIcon';
import Action3DButton from '../../components/common/Action3DButton';
import { AutoBackupService } from '../../../core/backup/AutoBackupService';
import {
  Settings as SettingsIcon,
  Download,
  Database,
  FileSpreadsheet,
} from 'lucide-react';

import { storageService } from '../../../utils/storageService';
import { indexedDBService } from '../../../infrastructure/database/IndexedDBService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { Logger } from '../../../core/logger/LoggerService';
import { useAuth } from '../../../context/AuthContext';
import { AuthorizationService, type AuthActor } from '../../../core/security/AuthorizationService';
import { useGmaoStore } from '../../../store/useGmaoStore';
import { confirmAction } from '../../../utils/confirmAction';
import { useTranslation } from '../../../i18n/I18nContext';
import type {
  IStockItem,
  IMouvement,
  IMachine,
  IMachineFamily,
  IMachineTemplate,
  IZone,
  ITechnician,
  IOperation,
  StockType,
  IWarehouseItem,
} from '../../../types/domain';
import type {
  PreventiveTaskItem,
  CorrectiveInterventionItem,
  MachineElement,
  SortieExterneItem,
  StateUpdater,
} from '../../../types/store';
import BackupManagerModal from '../../components/backup/BackupManagerModal';
import PerformanceDashboardPanel from '../../components/settings/PerformanceDashboardPanel';
import AppearanceLayoutSelector from '../../components/settings/AppearanceLayoutSelector';

import SettingsNavTabs from './components/SettingsNavTabs';
import SettingsOverviewTab from './components/SettingsOverviewTab';
import SettingsMvtLogicTab from './components/SettingsMvtLogicTab';
import SettingsInjectionTab from './components/SettingsInjectionTab';
import SettingsDirectoryTab from './components/SettingsDirectoryTab';
import SettingsMatchingTab from './components/SettingsMatchingTab';
import SettingsJsonEditorTab from './components/SettingsJsonEditorTab';
import SettingsBackupAuditTab from './components/SettingsBackupAuditTab';
import SettingsAdminTab from './components/SettingsAdminTab';
import SettingsCurrencyTab from './components/SettingsCurrencyTab';
import { SettingsPageHeader } from './components/settingsUi';
import {
  AuditZoneModal,
  AuditUserModal,
  AuditArticleModal,
  AuditRelinkModal,
  BulkRelinkModal,
  type AuditZoneRecord,
  type AuditTechnicianRecord,
  type AuditOperationRecord,
  type AuditStockRecord,
  type AuditMachineRecord,
} from './components/AuditModals';
import type { DiscoveredAuditItem } from './components/settingsAuditDiscovery';
import { useSettingsAuditMatching } from './hooks/useSettingsAuditMatching';
import { useSettingsDataLifecycle } from './hooks/useSettingsDataLifecycle';

/** Policy invariant: direct raw JSON overwrites are permanently disabled in Settings. */
export const RAW_JSON_OVERWRITE_POLICY = 'RAW_JSON_OVERWRITE_BLOCKED' as const;

export interface LinkedFileHandleLike {
  getFile: () => Promise<{ size: number; lastModified: number }>;
}

export interface SettingsAccountSummary {
  id: string;
  code?: string;
  username?: string;
  name?: string;
  libelle?: string;
  role: string;
  titleFr?: string;
  avatar?: string;
  badgeColor?: string;
  description?: string;
  personnelId?: string | null;
  personnelName?: string | null;
  id_zone?: string | null;
  specialite?: string | null;
  isActive?: boolean;
}

interface SettingsAuthContextShape {
  user?: (AuthActor & { id?: string; username?: string; name?: string }) | null;
  getAvailableAccounts?: (includeInactive?: boolean) => SettingsAccountSummary[];
  updateUserPassword?: (username: string, newPass: string, masterPin?: string) => Promise<unknown>;
  resetAllAccountsToDefaults?: (masterPin?: string) => Promise<boolean>;
  switchSessionToUser?: (username: string, masterPin?: string) => Promise<unknown>;
  isVaultExists?: boolean;
  isVaultUnlocked?: boolean;
  setupMasterPin?: (pin: string) => Promise<boolean>;
}

export type { DiscoveredAuditItem };

export interface SettingsViewProps {
  rawStock?: IStockItem[];
  setRawStock?: (val: StateUpdater<IStockItem[]>) => void;
  mouvements?: IMouvement[];
  setMouvements?: (val: StateUpdater<IMouvement[]>) => void;
  machines?: IMachine[];
  setMachines?: (val: StateUpdater<IMachine[]>) => void;
  families?: IMachineFamily[];
  setFamilies?: (val: StateUpdater<IMachineFamily[]>) => void;
  templates?: IMachineTemplate[];
  setTemplates?: (val: StateUpdater<IMachineTemplate[]>) => void;
  zones?: IZone[];
  setZones?: (val: StateUpdater<IZone[]>) => void;
  technicians?: ITechnician[];
  setTechnicians?: (val: StateUpdater<ITechnician[]>) => void;
  operations?: IOperation[];
  setOperations?: (val: StateUpdater<IOperation[]>) => void;
  types?: Array<StockType | string>;
  setTypes?: (val: StateUpdater<StockType[]>) => void;
  warehouseItems?: IWarehouseItem[];
  sortiesExterne?: SortieExterneItem[];
  preventiveTasks?: PreventiveTaskItem[];
  setPreventiveTasks?: (val: StateUpdater<PreventiveTaskItem[]>) => void;
  correctiveInterventions?: CorrectiveInterventionItem[];
  setCorrectiveInterventions?: (val: StateUpdater<CorrectiveInterventionItem[]>) => void;
  machineElementsLedger?: MachineElement[];
  setMachineElementsLedger?: (val: StateUpdater<MachineElement[]>) => void;
  onResetCorrective?: () => void;
  onBulkImportCorrective?: (items: CorrectiveInterventionItem[]) => void;
  onLoadDemoData?: () => void;
  onClearAllForRealFactory?: () => void;
  onLoadDemoSection?: (section: string) => void;
  onClearDemoSection?: (section: string) => void;
  onExportExcel?: () => void;
  onDownloadBlankTemplate?: () => void;
  showToast?: (message: string, type?: string) => void;
  linkedFileHandle?: LinkedFileHandleLike | null;
  linkedFileName?: string | null;
  onDirectLink?: () => void;
  initialTab?: string;
  onNavigateToTab?: (tab: string) => void;
  [key: string]: unknown;
}

function getErrorMessage(err: unknown, fallback = 'Erreur inattendue'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.trim()) return err;
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return fallback;
}

const EMPTY_ARRAY: never[] = [];

export default function SettingsView({
  rawStock = EMPTY_ARRAY,
  setRawStock,
  mouvements = EMPTY_ARRAY,
  setMouvements,
  machines = EMPTY_ARRAY,
  setMachines,
  families = EMPTY_ARRAY,
  setFamilies: _setFamilies,
  templates = EMPTY_ARRAY,
  setTemplates: _setTemplates,
  zones = EMPTY_ARRAY,
  setZones,
  technicians = EMPTY_ARRAY,
  setTechnicians,
  operations = EMPTY_ARRAY,
  setOperations,
  types = EMPTY_ARRAY,
  setTypes: _setTypes,
  warehouseItems = EMPTY_ARRAY,
  sortiesExterne = EMPTY_ARRAY,
  preventiveTasks = EMPTY_ARRAY,
  setPreventiveTasks,
  correctiveInterventions = EMPTY_ARRAY,
  setCorrectiveInterventions,
  machineElementsLedger = EMPTY_ARRAY,
  setMachineElementsLedger,
  onResetCorrective: _onResetCorrective,
  onBulkImportCorrective: _onBulkImportCorrective,
  onLoadDemoData,
  onClearAllForRealFactory,
  onLoadDemoSection,
  onClearDemoSection,
  onExportExcel,
  onDownloadBlankTemplate,
  showToast,
  linkedFileHandle,
  linkedFileName,
  onDirectLink,
  initialTab,
  onNavigateToTab,
}: SettingsViewProps) {
  const { language } = useTranslation();
  const langKey = (language === 'ar' || language === 'en' ? language : 'fr') as 'fr' | 'ar' | 'en';

  const headerCopy = {
    fr: {
      title: 'Configuration & Paramètres',
      desc: 'Supervision du stockage local, diffusion LAN / QR, injection de maquettes, appairage automatique et liaison dossier réseau.',
    },
    ar: {
      title: 'الإعدادات وتكوين النظام',
      desc: 'إشراف التخزين المحلي، البث عبر الشبكة المحلية ورموز QR، حقن البيانات، المطابقة المرجعية التلقائية وربط مجلد الشبكة.',
    },
    en: {
      title: 'System Configuration & Settings',
      desc: 'Local storage supervision, LAN / QR broadcasting, dataset injection, automatic referential matching, and network folder linking.',
    },
  }[langKey];

  const [activeTab, setActiveTab] = useState(() => {
    const pendingTarget = storageService.getItem(STORAGE_KEYS.SETTINGS_TARGET_TAB);
    if (typeof pendingTarget === 'string' && pendingTarget.trim()) {
      storageService.removeItem(STORAGE_KEYS.SETTINGS_TARGET_TAB);
      return pendingTarget;
    }
    return initialTab || 'overview';
  });

  useEffect(() => {
    const pendingTarget = storageService.getItem(STORAGE_KEYS.SETTINGS_TARGET_TAB);
    if (typeof pendingTarget === 'string' && pendingTarget.trim()) {
      storageService.removeItem(STORAGE_KEYS.SETTINGS_TARGET_TAB);
      setActiveTab(pendingTarget);
    } else if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Local storage size computation (L1 Rapide + L2 IndexedDB High-Capacity)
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

  // Shared working directory path & startup preferences
  const [sharedFolderPath, setSharedFolderPath] = useState(() => {
    return (storageService.getItem(STORAGE_KEYS.SHARED_FOLDER_PATH) as string) || 'Z:\\Partage\\CIOB_GMAO';
  });

  const [autoWriteExcel, setAutoWriteExcel] = useState(() => {
    const raw = storageService.getItem(STORAGE_KEYS.AUTO_WRITE_EXCEL);
    return raw !== false && raw !== 'false';
  });

  const [pollingInterval, setPollingInterval] = useState(() => {
    return (storageService.getItem(STORAGE_KEYS.POLLING_INTERVAL) as string) || '10s';
  });

  const [isDemoMode, setIsDemoMode] = useState(() => {
    const demoFlag = storageService.getItem(STORAGE_KEYS.DEMO_MODE);
    const startMode = storageService.getItem(STORAGE_KEYS.START_MODE);
    return (demoFlag === true || demoFlag === 'true') && startMode !== 'empty';
  });

  // Admin & Security Config States (Zero-Knowledge Vault)
  const authContext = (useAuth() || {}) as SettingsAuthContextShape;
  const {
    user: currentUser,
    getAvailableAccounts,
    updateUserPassword,
    resetAllAccountsToDefaults,
    switchSessionToUser,
    isVaultExists,
    isVaultUnlocked,
    setupMasterPin,
  } = authContext;

  // Internal RBAC capability flags (ST-1 & ST-AUTH-NULL: fail-closed when currentUser is null)
  const canManageSettings =
    Boolean(currentUser) && AuthorizationService.hasPermission(currentUser, 'settings.manage');
  const canManageUsers =
    Boolean(currentUser) && AuthorizationService.hasPermission(currentUser, 'users.manage');
  const canBackupSettings =
    Boolean(currentUser) && AuthorizationService.hasPermission(currentUser, 'settings.backup');
  const canViewSettings =
    Boolean(currentUser) && AuthorizationService.hasPermission(currentUser, 'settings.view');

  const allowedTabIds = useMemo(() => {
    const ids: string[] = [];
    if (canViewSettings || canBackupSettings) {
      ids.push('overview', 'mvt-logic');
    }
    if (canManageSettings) {
      ids.push('injection');
    }
    if (canViewSettings || canBackupSettings) {
      ids.push('directory', 'matching');
    }
    if (canManageSettings) {
      ids.push('json-editor');
    }
    if (canViewSettings || canBackupSettings) {
      ids.push('backup-audit');
    }
    if (canManageSettings && canManageUsers) {
      ids.push('admin');
    }
    if (canViewSettings) {
      ids.push('performance');
    }
    ids.push('appearance');
    if (canViewSettings || canManageSettings) {
      ids.push('currency');
    }
    return ids;
  }, [canManageSettings, canManageUsers, canBackupSettings, canViewSettings]);

  useEffect(() => {
    if (allowedTabIds.length > 0 && !allowedTabIds.includes(activeTab)) {
      setActiveTab(allowedTabIds[0]);
    }
  }, [allowedTabIds, activeTab]);

  const [accountsList, setAccountsList] = useState<SettingsAccountSummary[]>(() => {
    return getAvailableAccounts ? getAvailableAccounts(true) : [];
  });
  const [masterPinSetup, setMasterPinSetup] = useState('');
  const [currentMasterPin, setCurrentMasterPin] = useState('');
  const [tempPin, setTempPin] = useState('');

  useEffect(() => {
    if (getAvailableAccounts) {
      setAccountsList(getAvailableAccounts(true));
    }
  }, [getAvailableAccounts, isVaultUnlocked, technicians]);

  const handleResetAllAccounts = async (providedPin?: string) => {
    if (!canManageSettings || !canManageUsers) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return;
    }
    const pin = typeof providedPin === 'string' ? providedPin.trim() : '';
    if (!pin) {
      showToast?.('Master PIN requis pour autoriser la réinitialisation du coffre-fort.', 'error');
      return;
    }
    try {
      if (resetAllAccountsToDefaults) {
        await resetAllAccountsToDefaults(pin);
        setAccountsList(getAvailableAccounts ? getAvailableAccounts(true) : []);
        showToast?.('Le coffre-fort a été réinitialisé. Définissez votre nouveau Master PIN.', 'info');
      }
    } catch (err: unknown) {
      showToast?.(getErrorMessage(err, 'Échec de la réinitialisation.'), 'error');
      throw err;
    }
  };

  // Modular Lifecycle Hook (Backups, Audit, Integrity, Telemetry, Perf, Read-Only JSON Inspector)
  const lifecycle = useSettingsDataLifecycle({
    activeTab,
    canManageSettings,
    canBackupSettings,
    rawStock,
    setRawStock,
    mouvements,
    machines,
    families,
    templates,
    zones,
    technicians,
    operations,
    types,
    warehouseItems,
    sortiesExterne,
    preventiveTasks,
    setPreventiveTasks,
    correctiveInterventions,
    setCorrectiveInterventions,
    machineElementsLedger,
    setMachineElementsLedger,
    accountsList,
    showToast,
  });

  // Modular Audit & Referential Matching Hook
  const auditMatching = useSettingsAuditMatching({
    canManageSettings,
    rawStock,
    setRawStock,
    mouvements,
    setMouvements,
    machines,
    setMachines,
    families,
    templates,
    zones,
    technicians,
    setTechnicians,
    operations,
    setOperations,
    types,
    preventiveTasks,
    setPreventiveTasks,
    correctiveInterventions,
    setCorrectiveInterventions,
    preventiveOrphans: lifecycle.preventiveOrphans,
    correctiveOrphans: lifecycle.correctiveOrphans,
    showToast,
  });

  // Linked Excel file metadata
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
          Logger.error('Failed to get linked file details:', e, 'SettingsView');
        }
      } else {
        setFileDetails({ size: '—', lastModified: 'Non lié' });
      }
    }
    void fetchFileDetails();
  }, [linkedFileHandle]);

  const handleSaveSettings = () => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return;
    }
    storageService.setItem(STORAGE_KEYS.SHARED_FOLDER_PATH, sharedFolderPath);
    storageService.setItem(STORAGE_KEYS.AUTO_WRITE_EXCEL, String(autoWriteExcel));
    storageService.setItem(STORAGE_KEYS.POLLING_INTERVAL, pollingInterval);
    storageService.setItem(STORAGE_KEYS.START_MODE, isDemoMode ? 'demo' : 'empty');
    storageService.setItem(STORAGE_KEYS.DEMO_MODE, isDemoMode);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('gmao:sync_settings_updated', {
          detail: { sharedFolderPath, autoWriteExcel, pollingInterval },
        })
      );
    }
    showToast?.('Paramètres système et synchronisation réseau mis à jour !', 'success');
  };

  // DATA INJECTION HUB HANDLERS
  const handleResetToZero = async (): Promise<boolean> => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis pour réinitialiser l’usine.', 'error');
      return false;
    }
    if (
      await confirmAction({
        title: 'Réinitialisation Mode Usine Réelle',
        message: 'Êtes-vous sûr de vouloir TOUT effacer ? Cette action videra toutes les tables locales de stockage (Mode Usine Réelle).',
        variant: 'danger',
      })
    ) {
      if (typeof onClearAllForRealFactory === 'function') {
        onClearAllForRealFactory();
      } else {
        await useGmaoStore.getState().handleClearAllForRealFactory();
      }
      setIsDemoMode(false);
      storageService.setItem(STORAGE_KEYS.DEMO_MODE, false);
      storageService.setItem(STORAGE_KEYS.START_MODE, 'empty');
      showToast?.('Base de données vidée (Mode Usine Réelle actif) !', 'info');
      return true;
    }
    return false;
  };

  const handleInjectGroup = async (group: string): Promise<boolean> => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return false;
    }
    const labels: Record<string, string> = {
      stock: 'Groupes PDR, Types, Stock & Désignations',
      parc: 'Parc Machines, Familles, Modèles & Plans',
      entrepot: 'Entrepôt, Organes & Pièces Détachées',
      zones: 'Zones & Équipes Techniques',
      mouvements: 'Mouvements & Sorties Externes',
      preventive: 'Planning & Référentiel Préventif',
      corrective: 'Interventions Correctives & Catalogue Pannes',
    };
    const label = labels[group] || group;
    const confirmed = await confirmAction({
      title: `Injecter les données Démo (${label})`,
      message: `Cette action va injecter les données de démonstration dans la section « ${label} » et peut écraser des enregistrements existants. Confirmer ?`,
      confirmText: 'Injecter',
      variant: 'warning',
    });
    if (!confirmed) return false;
    if (typeof onLoadDemoSection === 'function') {
      onLoadDemoSection(group);
    } else {
      useGmaoStore.getState().handleLoadDemoSection(group);
    }
    showToast?.(`Données Démo injectées avec succès pour : ${label}.`, 'success');
    return true;
  };

  const handleClearGroup = async (group: string): Promise<boolean> => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return false;
    }
    if (!group || group === 'all') {
      return handleResetToZero();
    }
    const confirmed = await confirmAction({
      title: `Vider la section « ${group} »`,
      message: `Êtes-vous sûr de vouloir supprimer définitivement tous les enregistrements de la section « ${group} » ?`,
      confirmText: 'Vider la section',
      variant: 'danger',
    });
    if (!confirmed) return false;
    if (typeof onClearDemoSection === 'function') {
      onClearDemoSection(group);
    } else {
      useGmaoStore.getState().handleClearDemoSection(group);
    }
    showToast?.(`La section "${group}" a été vidée avec succès.`, 'info');
    return true;
  };

  const handleInjectAll = async (): Promise<boolean> => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return false;
    }
    const confirmed = await confirmAction({
      title: 'Injecter le jeu de données Démo complet',
      message: "Attention : cette action va charger les données de démonstration dans toute l'usine (Parc, Stock, Mouvements, Préventif, Correctif). Confirmer ?",
      confirmText: 'Injecter toute la démo',
      variant: 'warning',
    });
    if (!confirmed) return false;
    if (typeof onLoadDemoData === 'function') {
      onLoadDemoData();
    } else {
      useGmaoStore.getState().handleLoadDemoData();
    }
    setIsDemoMode(true);
    storageService.setItem(STORAGE_KEYS.DEMO_MODE, true);
    storageService.setItem(STORAGE_KEYS.START_MODE, 'demo');
    showToast?.("Injection globale de toute l'usine (Données Démo SSOT) terminée avec succès.", 'success');
    return true;
  };

  const handleToggleDemoMode = async (nextActive: boolean, targetSection = 'all') => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return;
    }
    if (targetSection === 'all') {
      if (nextActive) {
        await handleInjectAll();
      } else {
        await handleResetToZero();
      }
    } else if (nextActive) {
      await handleInjectGroup(targetSection);
    } else {
      await handleClearGroup(targetSection);
    }
  };

  return (
    <>
      <AnimatedPage className="space-y-5 pb-10 settings-excel-ui" data-json-policy={RAW_JSON_OVERWRITE_POLICY}>
        {/* Executive Header Card */}
        <div className="bg-white dark:bg-slate-900 px-5 py-4 md:px-6 md:py-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out flex flex-col md:flex-row md:items-center justify-between gap-4 relative overflow-hidden group/header">
          <div className="absolute -top-12 -right-12 w-48 h-48 bg-sky-600/5 dark:bg-sky-400/5 rounded-full blur-2xl pointer-events-none group-hover/header:bg-sky-600/10 transition-colors duration-500" />
          <div className="min-w-0 flex-1 flex items-start sm:items-center gap-3.5 relative">
            <PageHeaderIcon icon={SettingsIcon} colorClass="text-accent-main" />
            <div className="min-w-0">
              <h1 className="text-lg md:text-xl font-black text-slate-900 dark:text-slate-100 tracking-tight truncate">
                {headerCopy.title}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl leading-snug">
                {headerCopy.desc}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0 relative">
            {(canBackupSettings || canManageSettings) && (
              <>
                <Action3DButton
                  variant="circle"
                  color="sky"
                  icon={Download}
                  onClick={() => {
                    const ok = AutoBackupService.exportFullBackupJSON();
                    showToast?.(
                      ok ? 'Snapshot JSON opérationnel téléchargé.' : "Erreur lors de l'export Snapshot.",
                      ok ? 'success' : 'error'
                    );
                  }}
                  title="Exporter Snapshot JSON complet"
                  ariaLabel="Exporter Snapshot JSON complet"
                  className="shadow-[0_8px_20px_-4px_rgba(15,23,42,0.14),0_3px_8px_-2px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]"
                />
                <Action3DButton
                  variant="circle"
                  color="slate"
                  icon={Database}
                  onClick={() => lifecycle.setShowBackupManagerModal(true)}
                  title="Gestionnaire des sauvegardes et restauration"
                  ariaLabel="Gestionnaire des sauvegardes et restauration"
                  className="shadow-[0_8px_20px_-4px_rgba(15,23,42,0.14),0_3px_8px_-2px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]"
                />
              </>
            )}
            {onExportExcel && (canViewSettings || canBackupSettings || canManageSettings) && (
              <Action3DButton
                variant="circle"
                color="emerald"
                icon={FileSpreadsheet}
                onClick={onExportExcel}
                title="Exporter Classeur Miroir Excel (.xlsx)"
                ariaLabel="Exporter Classeur Miroir Excel"
                className="shadow-[0_8px_20px_-4px_rgba(16,185,129,0.22),0_3px_8px_-2px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]"
              />
            )}
          </div>
        </div>

        {/* Modular Navigation Tabs */}
        <SettingsNavTabs
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          discoveredItemsCount={auditMatching.discoveredItems.length}
          allowedTabIds={allowedTabIds}
        />

        {/* Modular Tab Panels */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.08),0_4px_12px_-2px_rgba(15,23,42,0.04)] p-5 sm:p-7 w-full max-w-full overflow-hidden">
          <SettingsPageHeader tabId={activeTab} />
          <div key={activeTab}>
              {activeTab === 'overview' && allowedTabIds.includes('overview') && (
                <SettingsOverviewTab
                  storageUsage={{ kb: localStorageSizeKB }}
                  localStorageSizeKB={localStorageSizeKB}
                  totalUsedMB={totalUsedMB}
                  allocatedCacheCeilingMB={allocatedCacheCeilingMB}
                  idbQuotaInfo={idbQuotaInfo}
                  handleCeilingChange={handleCeilingChange}
                  storagePercentage={storagePercentage}
                  rawStock={rawStock}
                  rawStockCount={rawStock.length}
                  machines={machines}
                  machinesCount={machines.length}
                  mouvements={mouvements}
                  mouvementsCount={mouvements.length}
                  zones={zones}
                  zonesCount={zones.length}
                  technicians={technicians}
                  techniciansCount={technicians.length}
                  operations={operations}
                  warehouseItems={warehouseItems}
                  sortiesExterne={sortiesExterne}
                  preventiveTasks={preventiveTasks}
                  preventiveCount={preventiveTasks.length}
                  correctiveInterventions={correctiveInterventions}
                  linkedFileName={linkedFileName}
                  fileDetails={fileDetails}
                  linkedFileHandle={linkedFileHandle}
                  onDownloadBlankTemplate={onDownloadBlankTemplate}
                  onExportExcel={onExportExcel}
                  onOpenBackupManager={() => lifecycle.setShowBackupManagerModal(true)}
                  onOpenIntegrityTab={() => {
                    setActiveTab('backup-audit');
                    lifecycle.setAuditSubTab('integrity');
                    lifecycle.runIntegrityCheck();
                  }}
                  showToast={showToast}
                />
              )}

              {activeTab === 'mvt-logic' && allowedTabIds.includes('mvt-logic') && (
                <SettingsMvtLogicTab />
              )}

              {activeTab === 'injection' && allowedTabIds.includes('injection') && (
                <SettingsInjectionTab
                  handleInjectAll={handleInjectAll}
                  initialStock={rawStock}
                  handleInjectGroup={handleInjectGroup}
                  handleClearGroup={handleClearGroup}
                  initialMachines={machines}
                  initialZones={zones}
                  initialTechnicians={technicians}
                  initialMouvements={mouvements}
                  initialCorrectiveInterventions={correctiveInterventions}
                  warehouseCount={warehouseItems.length}
                  preventiveCount={preventiveTasks.length}
                  isDemoMode={isDemoMode}
                  setIsDemoMode={setIsDemoMode}
                  onToggleDemoMode={handleToggleDemoMode}
                  onDownloadBlankTemplate={onDownloadBlankTemplate}
                  showToast={showToast}
                  handleSaveSettings={handleSaveSettings}
                  handleResetToZero={handleResetToZero}
                  currentUser={currentUser}
                  onNavigateToUsers={
                    onNavigateToTab ? () => onNavigateToTab('utilisateurs') : undefined
                  }
                />
              )}

              {activeTab === 'directory' && allowedTabIds.includes('directory') && (
                <SettingsDirectoryTab
                  sharedFolderPath={sharedFolderPath}
                  setSharedFolderPath={setSharedFolderPath}
                  onDirectLink={onDirectLink}
                  autoWriteExcel={autoWriteExcel}
                  setAutoWriteExcel={setAutoWriteExcel}
                  pollingInterval={pollingInterval}
                  setPollingInterval={setPollingInterval}
                  linkedFileHandle={linkedFileHandle}
                  linkedFileName={linkedFileName}
                  handleSaveSettings={handleSaveSettings}
                  showToast={showToast}
                />
              )}

              {activeTab === 'matching' && allowedTabIds.includes('matching') && (
                <SettingsMatchingTab
                  auditTarget={auditMatching.auditTarget}
                  setAuditTarget={auditMatching.setAuditTarget}
                  discoveredItems={auditMatching.discoveredItems}
                  handleRegisterDiscovered={auditMatching.handleRegisterDiscovered}
                  getAuditLabel={auditMatching.getAuditLabel}
                  auditDisplayedItems={auditMatching.auditDisplayedItems}
                  auditStartIndex={auditMatching.auditStartIndex}
                  getNextUserId={auditMatching.getNextUserId}
                  setRelinkData={auditMatching.setRelinkData}
                  setShowRelinkModal={auditMatching.setShowRelinkModal}
                  setMachines={setMachines}
                  families={families}
                  templates={templates}
                  zones={zones}
                  technicians={technicians}
                  showToast={showToast}
                  setAuditArticleForm={auditMatching.setAuditArticleForm}
                  types={types}
                  setShowAuditArticleModal={auditMatching.setShowAuditArticleModal}
                  setAuditZoneForm={auditMatching.setAuditZoneForm}
                  setShowAuditZoneModal={auditMatching.setShowAuditZoneModal}
                  setAuditUserForm={auditMatching.setAuditUserForm}
                  setShowAuditUserModal={auditMatching.setShowAuditUserModal}
                  auditPageSize={auditMatching.auditPageSize}
                  setAuditPageSize={auditMatching.setAuditPageSize}
                  setAuditCurrentPage={auditMatching.setAuditCurrentPage}
                  auditTotalItems={auditMatching.auditTotalItems}
                  rawAuditDisplayedData={auditMatching.rawAuditDisplayedData}
                  auditTotalPages={auditMatching.auditTotalPages}
                  auditCurrentPage={auditMatching.auditCurrentPage}
                  canManageSettings={canManageSettings}
                />
              )}

              {activeTab === 'json-editor' && allowedTabIds.includes('json-editor') && (
                <SettingsJsonEditorTab
                  jsonTarget={lifecycle.jsonTarget}
                  setJsonTarget={lifecycle.setJsonTarget}
                  handleDownloadJSON={lifecycle.handleDownloadJSON}
                  jsonError={lifecycle.jsonError}
                  jsonText={lifecycle.jsonText}
                />
              )}

              {activeTab === 'backup-audit' && allowedTabIds.includes('backup-audit') && (
                <SettingsBackupAuditTab
                  auditSubTab={lifecycle.auditSubTab}
                  setAuditSubTab={lifecycle.setAuditSubTab}
                  accessLogs={lifecycle.accessLogs}
                  auditLogs={lifecycle.auditLogs}
                  backupsList={lifecycle.backupsList}
                  errorReports={lifecycle.errorReports}
                  analyticsEvents={lifecycle.analyticsEvents}
                  loadAccessLogs={lifecycle.loadAccessLogs}
                  handleClearAccessLogs={lifecycle.handleClearAccessLogs}
                  loadAuditLogs={lifecycle.loadAuditLogs}
                  loadingAudit={lifecycle.loadingAudit}
                  loadBackups={lifecycle.loadBackups}
                  setShowBackupManagerModal={lifecycle.setShowBackupManagerModal}
                  handleExportBackup={lifecycle.handleExportBackup}
                  handleRestoreBackup={lifecycle.handleRestoreBackup}
                  runIntegrityCheck={lifecycle.runIntegrityCheck}
                  checkingIntegrity={lifecycle.checkingIntegrity}
                  handleRepairData={lifecycle.handleRepairData}
                  integrityReport={lifecycle.integrityReport}
                  rawStock={rawStock}
                  mouvements={mouvements}
                  currentChecksum={lifecycle.currentChecksum}
                  preventiveOrphans={lifecycle.preventiveOrphans}
                  correctiveOrphans={lifecycle.correctiveOrphans}
                  systemGeneralBomLeaks={lifecycle.systemGeneralBomLeaks}
                  handlePurgePreventiveOrphans={lifecycle.handlePurgePreventiveOrphans}
                  handlePurgeCorrectiveOrphans={lifecycle.handlePurgeCorrectiveOrphans}
                  handlePurgeSystemGeneralBomLeaks={lifecycle.handlePurgeSystemGeneralBomLeaks}
                  handleBulkRelink={auditMatching.handleBulkRelink}
                  refreshPerformanceMetrics={lifecycle.refreshPerformanceMetrics}
                  runPerformanceBenchmark={lifecycle.runPerformanceBenchmark}
                  perfStats={lifecycle.perfStats}
                  syncQueueState={lifecycle.syncQueueState}
                  refreshTelemetry={lifecycle.refreshTelemetry}
                  handleExportErrorReports={lifecycle.handleExportErrorReports}
                  handleClearErrorReports={lifecycle.handleClearErrorReports}
                  handleClearAnalytics={lifecycle.handleClearAnalytics}
                  onOpenPerformanceTab={() => setActiveTab('performance')}
                  showToast={showToast}
                />
              )}

              {activeTab === 'admin' && allowedTabIds.includes('admin') && (
                <SettingsAdminTab
                  currentUser={currentUser}
                  isVaultUnlocked={isVaultUnlocked}
                  isVaultExists={isVaultExists}
                  masterPinSetup={masterPinSetup}
                  setMasterPinSetup={setMasterPinSetup}
                  setupMasterPin={setupMasterPin}
                  showToast={showToast}
                  getAvailableAccounts={getAvailableAccounts}
                  setAccountsList={setAccountsList}
                  currentMasterPin={currentMasterPin}
                  setCurrentMasterPin={setCurrentMasterPin}
                  tempPin={tempPin}
                  setTempPin={setTempPin}
                  handleResetAllAccounts={handleResetAllAccounts}
                  accountsList={accountsList}
                  updateUserPassword={updateUserPassword}
                  switchSessionToUser={switchSessionToUser}
                  technicians={technicians}
                  onNavigateToUsers={
                    onNavigateToTab ? () => onNavigateToTab('utilisateurs') : undefined
                  }
                />
              )}

              {activeTab === 'performance' && allowedTabIds.includes('performance') && (
                <PerformanceDashboardPanel
                  rawStock={rawStock}
                  mouvements={mouvements}
                  showToast={showToast}
                />
              )}

              {activeTab === 'appearance' && <AppearanceLayoutSelector showToast={showToast} />}

              {activeTab === 'currency' && allowedTabIds.includes('currency') && (
                <SettingsCurrencyTab showToast={showToast} />
              )}
          </div>
        </div>
      </AnimatedPage>

      {/* Modular Audit & Relink Modals (Mounted outside AnimatedPage to preserve fixed positioning) */}
      <AuditZoneModal
        isOpen={auditMatching.showAuditZoneModal}
        onClose={() => auditMatching.setShowAuditZoneModal(false)}
        auditZoneForm={auditMatching.auditZoneForm}
        setAuditZoneForm={auditMatching.setAuditZoneForm}
        getNextZoneId={auditMatching.getNextZoneId}
        setZones={(setZones || (() => {})) as unknown as React.Dispatch<React.SetStateAction<AuditZoneRecord[]>>}
        showToast={showToast}
      />

      <AuditUserModal
        isOpen={auditMatching.showAuditUserModal}
        onClose={() => auditMatching.setShowAuditUserModal(false)}
        auditUserForm={auditMatching.auditUserForm}
        setAuditUserForm={auditMatching.setAuditUserForm}
        getNextUserId={auditMatching.getNextUserId}
        zones={zones as unknown as AuditZoneRecord[]}
        setTechnicians={(setTechnicians || (() => {})) as unknown as React.Dispatch<React.SetStateAction<AuditTechnicianRecord[]>>}
        setOperations={(setOperations || (() => {})) as unknown as React.Dispatch<React.SetStateAction<AuditOperationRecord[]>>}
        showToast={showToast}
      />

      <AuditArticleModal
        isOpen={auditMatching.showAuditArticleModal}
        onClose={() => auditMatching.setShowAuditArticleModal(false)}
        auditArticleForm={auditMatching.auditArticleForm}
        setAuditArticleForm={auditMatching.setAuditArticleForm}
        types={types}
        setRawStock={setRawStock as unknown as React.Dispatch<React.SetStateAction<AuditStockRecord[]>>}
        rawStock={rawStock as unknown as AuditStockRecord[]}
        mouvements={mouvements as unknown as Array<Record<string, unknown>>}
        storageService={storageService as unknown as { saveArticles: (articles: AuditStockRecord[]) => void }}
        showToast={showToast}
      />

      <AuditRelinkModal
        isOpen={auditMatching.showRelinkModal}
        onClose={() => auditMatching.setShowRelinkModal(false)}
        relinkData={auditMatching.relinkData}
        setRelinkData={auditMatching.setRelinkData}
        machines={machines as unknown as AuditMachineRecord[]}
        rawStock={rawStock as unknown as AuditStockRecord[]}
        zones={zones as unknown as AuditZoneRecord[]}
        technicians={technicians as unknown as AuditTechnicianRecord[]}
        operations={operations as unknown as AuditOperationRecord[]}
        handleExecuteRelink={auditMatching.handleExecuteRelink}
      />

      <BulkRelinkModal
        modalState={auditMatching.bulkRelinkModal}
        setModalState={auditMatching.setBulkRelinkModal}
        machines={machines}
        onConfirm={auditMatching.handleConfirmBulkRelink}
      />

      {lifecycle.showBackupManagerModal && (
        <BackupManagerModal
          isOpen={lifecycle.showBackupManagerModal}
          onClose={() => lifecycle.setShowBackupManagerModal(false)}
          onDataRestored={() => {
            if (showToast) showToast('Données restaurées avec succès !', 'success');
            lifecycle.loadBackups();
            setTimeout(() => {
              window.location.reload();
            }, 700);
          }}
        />
      )}
    </>
  );
}
