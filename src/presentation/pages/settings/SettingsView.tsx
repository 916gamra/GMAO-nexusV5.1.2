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
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { useAuth } from '../../../context/AuthContext';
import { AuthorizationService } from '../../../core/security/AuthorizationService';
import { useTranslation } from '../../../i18n/I18nContext';
import SettingsNavTabs from './components/SettingsNavTabs';
import SettingsTabPanels from './components/SettingsTabPanels';
import SettingsModalsGroup from './components/SettingsModalsGroup';
import { SettingsPageHeader } from './components/settingsUi';
import type { DiscoveredAuditItem } from './components/settingsAuditDiscovery';
import { useSettingsAuditMatching } from './hooks/useSettingsAuditMatching';
import { useSettingsDataLifecycle } from './hooks/useSettingsDataLifecycle';
import { useSettingsStorageMetrics } from './hooks/useSettingsStorageMetrics';
import { useSettingsInjectionHandlers } from './hooks/useSettingsInjectionHandlers';
import type {
  LinkedFileHandleLike,
  SettingsAccountSummary,
  SettingsAuthContextShape,
  SettingsViewProps,
} from './settingsViewTypes';

/** Policy invariant: direct raw JSON overwrites are permanently disabled in Settings. */
export const RAW_JSON_OVERWRITE_POLICY = 'RAW_JSON_OVERWRITE_BLOCKED' as const;

export type {
  DiscoveredAuditItem,
  LinkedFileHandleLike,
  SettingsAccountSummary,
  SettingsViewProps,
};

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
  templates = EMPTY_ARRAY,
  zones = EMPTY_ARRAY,
  setZones,
  technicians = EMPTY_ARRAY,
  setTechnicians,
  operations = EMPTY_ARRAY,
  setOperations,
  types = EMPTY_ARRAY,
  warehouseItems = EMPTY_ARRAY,
  sortiesExterne = EMPTY_ARRAY,
  preventiveTasks = EMPTY_ARRAY,
  setPreventiveTasks,
  correctiveInterventions = EMPTY_ARRAY,
  setCorrectiveInterventions,
  machineElementsLedger = EMPTY_ARRAY,
  setMachineElementsLedger,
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
  const canExportSettingsWorkbook =
    Boolean(currentUser) &&
    (canBackupSettings || canManageSettings) &&
    (AuthorizationService.hasPermission(currentUser, 'report.export') ||
      AuthorizationService.hasPermission(currentUser, 'stock.export'));

  const allowedTabIds = useMemo(() => {
    const ids: string[] = [];
    if (canViewSettings || canBackupSettings) ids.push('overview', 'mvt-logic');
    if (canManageSettings) ids.push('injection');
    if (canViewSettings || canBackupSettings) ids.push('directory', 'matching');
    if (canManageSettings) ids.push('json-editor');
    if (canViewSettings || canBackupSettings) ids.push('backup-audit');
    if (canManageSettings && canManageUsers) ids.push('admin');
    if (canViewSettings) ids.push('performance');
    ids.push('appearance');
    if (canViewSettings || canManageSettings) ids.push('currency');
    return ids;
  }, [canManageSettings, canManageUsers, canBackupSettings, canViewSettings]);

  useEffect(() => {
    if (allowedTabIds.length > 0 && !allowedTabIds.includes(activeTab)) {
      setActiveTab(allowedTabIds[0]);
    }
  }, [allowedTabIds, activeTab]);

  const [accountsList, setAccountsList] = useState<SettingsAccountSummary[]>(() =>
    getAvailableAccounts ? getAvailableAccounts(true) : []
  );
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
        showToast?.(
          'Le coffre-fort a été réinitialisé. Définissez votre nouveau Master PIN.',
          'info'
        );
      }
    } catch (err: unknown) {
      showToast?.(getErrorMessage(err, 'Échec de la réinitialisation.'), 'error');
      throw err;
    }
  };

  // Modular Hooks: Storage Metrics, Injection/Reset/Demo, Data Lifecycle, and Referential Matching
  const storageMetrics = useSettingsStorageMetrics({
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
  });

  const injection = useSettingsInjectionHandlers({
    canManageSettings,
    onLoadDemoData,
    onClearAllForRealFactory,
    onLoadDemoSection,
    onClearDemoSection,
    showToast,
  });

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

  return (
    <>
      <AnimatedPage
        className="space-y-5 pb-10 settings-excel-ui"
        data-json-policy={RAW_JSON_OVERWRITE_POLICY}
      >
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
                      ok
                        ? 'Snapshot JSON opérationnel téléchargé.'
                        : "Erreur lors de l'export Snapshot.",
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
            {onExportExcel && canExportSettingsWorkbook && (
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

        <SettingsNavTabs
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          discoveredItemsCount={auditMatching.discoveredItems.length}
          allowedTabIds={allowedTabIds}
        />

        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.08),0_4px_12px_-2px_rgba(15,23,42,0.04)] p-5 sm:p-7 w-full max-w-full overflow-hidden">
          <SettingsPageHeader tabId={activeTab} />
          <SettingsTabPanels
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            allowedTabIds={allowedTabIds}
            canManageSettings={canManageSettings}
            canBackupSettings={canBackupSettings}
            canExportWorkbook={canExportSettingsWorkbook}
            rawStock={rawStock}
            mouvements={mouvements}
            machines={machines}
            setMachines={setMachines}
            families={families}
            templates={templates}
            zones={zones}
            technicians={technicians}
            operations={operations}
            types={types}
            warehouseItems={warehouseItems}
            sortiesExterne={sortiesExterne}
            preventiveTasks={preventiveTasks}
            correctiveInterventions={correctiveInterventions}
            linkedFileHandle={linkedFileHandle}
            linkedFileName={linkedFileName}
            onDirectLink={onDirectLink}
            onExportExcel={onExportExcel}
            onDownloadBlankTemplate={onDownloadBlankTemplate}
            onNavigateToTab={onNavigateToTab}
            showToast={showToast}
            storageMetrics={storageMetrics}
            injection={injection}
            lifecycle={lifecycle}
            auditMatching={auditMatching}
            currentUser={currentUser}
            isVaultUnlocked={isVaultUnlocked}
            isVaultExists={isVaultExists}
            getAvailableAccounts={getAvailableAccounts}
            accountsList={accountsList}
            setAccountsList={setAccountsList}
            currentMasterPin={currentMasterPin}
            setCurrentMasterPin={setCurrentMasterPin}
            tempPin={tempPin}
            setTempPin={setTempPin}
            handleResetAllAccounts={handleResetAllAccounts}
            updateUserPassword={updateUserPassword}
            switchSessionToUser={switchSessionToUser}
          />
        </div>
      </AnimatedPage>

      <SettingsModalsGroup
        auditMatching={auditMatching}
        lifecycle={lifecycle}
        canManageSettings={canManageSettings}
        canBackupSettings={canBackupSettings}
        rawStock={rawStock}
        setRawStock={setRawStock}
        mouvements={mouvements}
        machines={machines}
        zones={zones}
        setZones={setZones}
        technicians={technicians}
        setTechnicians={setTechnicians}
        operations={operations}
        setOperations={setOperations}
        types={types}
        showToast={showToast}
      />
    </>
  );
}
