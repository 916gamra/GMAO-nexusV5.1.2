import React from 'react';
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
} from '../../../../types/domain';
import type {
  PreventiveTaskItem,
  CorrectiveInterventionItem,
  SortieExterneItem,
  StateUpdater,
} from '../../../../types/store';
import type { AuthActor } from '../../../../core/security/AuthorizationService';
import type { LinkedFileHandleLike, SettingsAccountSummary } from '../SettingsView';
import type { useSettingsDataLifecycle } from '../hooks/useSettingsDataLifecycle';
import type { useSettingsAuditMatching } from '../hooks/useSettingsAuditMatching';
import type { useSettingsStorageMetrics } from '../hooks/useSettingsStorageMetrics';
import type { useSettingsInjectionHandlers } from '../hooks/useSettingsInjectionHandlers';
import PerformanceDashboardPanel from '../../../components/settings/PerformanceDashboardPanel';
import AppearanceLayoutSelector from '../../../components/settings/AppearanceLayoutSelector';
import SettingsOverviewTab from './SettingsOverviewTab';
import SettingsMvtLogicTab from './SettingsMvtLogicTab';
import SettingsInjectionTab from './SettingsInjectionTab';
import SettingsDirectoryTab from './SettingsDirectoryTab';
import SettingsMatchingTab from './SettingsMatchingTab';
import SettingsJsonEditorTab from './SettingsJsonEditorTab';
import SettingsBackupAuditTab from './SettingsBackupAuditTab';
import SettingsAdminTab from './SettingsAdminTab';
import SettingsCurrencyTab from './SettingsCurrencyTab';

export interface SettingsTabPanelsProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  allowedTabIds: string[];
  canManageSettings: boolean;
  canBackupSettings: boolean;
  canExportWorkbook?: boolean;
  rawStock: IStockItem[];
  mouvements: IMouvement[];
  machines: IMachine[];
  setMachines?: (val: StateUpdater<IMachine[]>) => void;
  families: IMachineFamily[];
  templates: IMachineTemplate[];
  zones: IZone[];
  technicians: ITechnician[];
  operations: IOperation[];
  types: Array<StockType | string>;
  warehouseItems: IWarehouseItem[];
  sortiesExterne: SortieExterneItem[];
  preventiveTasks: PreventiveTaskItem[];
  correctiveInterventions: CorrectiveInterventionItem[];
  linkedFileHandle?: LinkedFileHandleLike | null;
  linkedFileName?: string | null;
  onDirectLink?: () => void;
  onExportExcel?: () => void;
  onDownloadBlankTemplate?: () => void;
  onNavigateToTab?: (tab: string) => void;
  showToast?: (message: string, type?: string) => void;
  storageMetrics: ReturnType<typeof useSettingsStorageMetrics>;
  injection: ReturnType<typeof useSettingsInjectionHandlers>;
  lifecycle: ReturnType<typeof useSettingsDataLifecycle>;
  auditMatching: ReturnType<typeof useSettingsAuditMatching>;
  currentUser?: (AuthActor & { id?: string; username?: string; name?: string }) | null;
  isVaultUnlocked?: boolean;
  isVaultExists?: boolean;
  getAvailableAccounts?: (includeInactive?: boolean) => SettingsAccountSummary[];
  accountsList: SettingsAccountSummary[];
  setAccountsList: React.Dispatch<React.SetStateAction<SettingsAccountSummary[]>>;
  currentMasterPin: string;
  setCurrentMasterPin: React.Dispatch<React.SetStateAction<string>>;
  tempPin: string;
  setTempPin: React.Dispatch<React.SetStateAction<string>>;
  handleResetAllAccounts: (providedPin?: string) => Promise<void>;
  updateUserPassword?: (username: string, newPass: string, masterPin?: string) => Promise<unknown>;
  switchSessionToUser?: (username: string, masterPin?: string) => Promise<unknown>;
}

export default function SettingsTabPanels({
  activeTab,
  setActiveTab,
  allowedTabIds,
  canManageSettings,
  canBackupSettings,
  canExportWorkbook,
  rawStock,
  mouvements,
  machines,
  setMachines,
  families,
  templates,
  zones,
  technicians,
  operations,
  types,
  warehouseItems,
  sortiesExterne,
  preventiveTasks,
  correctiveInterventions,
  linkedFileHandle,
  linkedFileName,
  onDirectLink,
  onExportExcel,
  onDownloadBlankTemplate,
  onNavigateToTab,
  showToast,
  storageMetrics,
  injection,
  lifecycle,
  auditMatching,
  currentUser,
  isVaultUnlocked,
  isVaultExists,
  getAvailableAccounts,
  accountsList,
  setAccountsList,
  currentMasterPin,
  setCurrentMasterPin,
  tempPin,
  setTempPin,
  handleResetAllAccounts,
  updateUserPassword,
  switchSessionToUser,
}: SettingsTabPanelsProps) {
  return (
    <div key={activeTab}>
      {activeTab === 'overview' && allowedTabIds.includes('overview') && (
        <SettingsOverviewTab
          storageUsage={{ kb: storageMetrics.localStorageSizeKB }}
          localStorageSizeKB={storageMetrics.localStorageSizeKB}
          totalUsedMB={storageMetrics.totalUsedMB}
          allocatedCacheCeilingMB={storageMetrics.allocatedCacheCeilingMB}
          idbQuotaInfo={storageMetrics.idbQuotaInfo}
          handleCeilingChange={storageMetrics.handleCeilingChange}
          storagePercentage={storageMetrics.storagePercentage}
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
          fileDetails={storageMetrics.fileDetails}
          linkedFileHandle={linkedFileHandle}
          onDownloadBlankTemplate={onDownloadBlankTemplate}
          onExportExcel={onExportExcel}
          onOpenDirectoryTab={
            allowedTabIds.includes('directory') ? () => setActiveTab('directory') : undefined
          }
          onOpenBackupAuditTab={
            allowedTabIds.includes('backup-audit') ? () => setActiveTab('backup-audit') : undefined
          }
          canBackup={canBackupSettings || canManageSettings}
          canManageSettings={canManageSettings}
          canExportWorkbook={canExportWorkbook}
          onOpenBackupManager={
            canBackupSettings || canManageSettings
              ? () => lifecycle.setShowBackupManagerModal(true)
              : undefined
          }
          onOpenIntegrityTab={
            allowedTabIds.includes('backup-audit')
              ? () => {
                  setActiveTab('backup-audit');
                  lifecycle.setAuditSubTab('integrity');
                  lifecycle.runIntegrityCheck();
                }
              : undefined
          }
          showToast={showToast}
        />
      )}

      {activeTab === 'mvt-logic' && allowedTabIds.includes('mvt-logic') && (
        <SettingsMvtLogicTab
          onNavigateToGuide={onNavigateToTab ? () => onNavigateToTab('guide') : undefined}
        />
      )}

      {activeTab === 'injection' && allowedTabIds.includes('injection') && (
        <SettingsInjectionTab
          handleInjectAll={injection.handleInjectAll}
          initialStock={rawStock}
          handleInjectGroup={injection.handleInjectGroup}
          handleClearGroup={injection.handleClearGroup}
          initialMachines={machines}
          initialZones={zones}
          initialTechnicians={technicians}
          initialMouvements={mouvements}
          initialCorrectiveInterventions={correctiveInterventions}
          warehouseCount={warehouseItems.length}
          preventiveCount={preventiveTasks.length}
          isDemoMode={injection.isDemoMode}
          onToggleDemoMode={injection.handleToggleDemoMode}
          onDownloadBlankTemplate={onDownloadBlankTemplate}
          showToast={showToast}
          handleSaveSettings={injection.handleSaveSettings}
          handleResetToZero={injection.handleResetToZero}
          currentUser={currentUser}
          onNavigateToUsers={onNavigateToTab ? () => onNavigateToTab('utilisateurs') : undefined}
        />
      )}

      {activeTab === 'directory' && allowedTabIds.includes('directory') && (
        <SettingsDirectoryTab
          sharedFolderPath={injection.sharedFolderPath}
          setSharedFolderPath={injection.setSharedFolderPath}
          onDirectLink={onDirectLink}
          autoWriteExcel={injection.autoWriteExcel}
          setAutoWriteExcel={injection.setAutoWriteExcel}
          pollingInterval={injection.pollingInterval}
          setPollingInterval={injection.setPollingInterval}
          linkedFileHandle={linkedFileHandle}
          linkedFileName={linkedFileName}
          handleSaveSettings={injection.handleSaveSettings}
          canManageSettings={canManageSettings}
          canBackupSettings={canBackupSettings}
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
          onOpenOverviewTab={
            allowedTabIds.includes('overview') ? () => setActiveTab('overview') : undefined
          }
          onOpenDirectoryTab={
            allowedTabIds.includes('directory') ? () => setActiveTab('directory') : undefined
          }
          linkedFileName={linkedFileName}
          currentUser={currentUser}
          canManageSettings={canManageSettings}
          canBackupSettings={canBackupSettings}
          showToast={showToast}
        />
      )}

      {activeTab === 'admin' && allowedTabIds.includes('admin') && (
        <SettingsAdminTab
          currentUser={currentUser}
          isVaultUnlocked={isVaultUnlocked}
          isVaultExists={isVaultExists}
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
          onNavigateToUsers={onNavigateToTab ? () => onNavigateToTab('utilisateurs') : undefined}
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
  );
}
