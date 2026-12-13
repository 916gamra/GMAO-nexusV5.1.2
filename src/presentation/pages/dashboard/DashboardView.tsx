import AnimatedPage from '../../components/common/AnimatedPage';
import ServerSyncConflictModal from '../../components/common/ServerSyncConflictModal';
import FactoryOnboardingWizard from '../../components/common/FactoryOnboardingWizard';
import DashboardKPIs from './components/DashboardKPIs';
import {
  DashboardPurchaseOrderModal,
  DashboardFormulasModal,
  type OrderActorOption,
  type OrderStockArticleOption,
} from './components/DashboardModals';
import {
  DashboardLogisticsAndAnalyticsSection,
  DashboardTechQuickAccessHub,
} from './components/DashboardLogisticsAndAnalyticsSection';
import { TechnicianDashboardPanel } from './components/TechnicianDashboardPanel';
import { DashboardHeaderBanner } from './components/DashboardHeaderBanner';
import { DashboardTrustAndRadarStrip } from './components/DashboardTrustAndRadarStrip';
import { DashboardExecutiveAndQuickNav } from './components/DashboardExecutiveAndQuickNav';
import { DashboardWatchlistAndFeed } from './components/DashboardWatchlistAndFeed';
import { DashboardSectionErrorBoundary } from './components/DashboardSectionErrorBoundary';
import {
  useDashboardController,
  type DashboardViewProps,
} from './hooks/useDashboardController';

export default function DashboardView(props: DashboardViewProps) {
  const {
    onNavigateToStock,
    onNavigateToMachines,
    onNavigateToWarehouse,
    onNavigateToSortie,
    onNavigateToPreventive,
    onNavigateToCorrective,
    onNavigateToNexus,
    onNavigateToZones,
    onNavigateToUsers,
    onNavigateToSettings,
    onNavigateToGuide,
    onNavigateToValidationCenter,
    onQuickSortie,
    onDeleteMouvement,
    onExportExcel,
    showToast,
  } = props;

  const ctrl = useDashboardController(props);

  return (
    <>
      <AnimatedPage className="space-y-5 font-sans">
      <DashboardHeaderBanner
        t={ctrl.t}
        isTechUser={ctrl.isTechUser}
        isStoreManager={ctrl.isStoreManager}
        isOperatorRole={ctrl.isOperatorRole}
        isViewerRole={ctrl.isViewerRole}
        techBadgeLabel={ctrl.techScope.badgeLabel}
        workspaceProjection={ctrl.workspaceProjection}
        canManageSettings={ctrl.canManageSettings}
        canCreateMovement={ctrl.canCreateMovement}
        canExportData={ctrl.canExportData}
        canAccessPreventiveTab={ctrl.canAccessPreventiveTab}
        canAccessCorrectiveTab={ctrl.canAccessCorrectiveTab}
        canAccessCorrectiveDiTab={ctrl.canAccessCorrectiveDiTab}
        canAccessSortieTab={ctrl.canAccessSortieTab}
        canAccessNexusTab={ctrl.canAccessNexusTab}
        onToggleOnboarding={ctrl.handleToggleOnboarding}
        onOpenFormulas={ctrl.handleOpenFormulas}
        onOpenNewOrder={ctrl.handleOpenNewOrder}
        onNavigateToPreventive={onNavigateToPreventive}
        onNavigateToCorrective={onNavigateToCorrective}
        onNavigateToNexus={onNavigateToNexus}
        onNavigateToSortie={onNavigateToSortie}
        onExportExcel={onExportExcel}
      />

      {ctrl.isTechUser ? (
        <DashboardSectionErrorBoundary sectionName="Espace Technicien">
          <TechnicianDashboardPanel
            techScope={ctrl.techScope}
            correctiveInterventions={ctrl.correctiveInterventions}
            onNavigateToPreventive={onNavigateToPreventive}
            onNavigateToCorrective={onNavigateToCorrective}
            onNavigateToSortie={onNavigateToSortie}
            t={ctrl.t}
          />
        </DashboardSectionErrorBoundary>
      ) : (
        <div className="space-y-5">
          {ctrl.canManageSettings && (
            <FactoryOnboardingWizard
              onNavigateToZones={ctrl.canAccessZonesTab ? onNavigateToZones : undefined}
              onNavigateToMachines={ctrl.canAccessMachinesTab ? onNavigateToMachines : undefined}
              onNavigateToUsers={ctrl.canAccessUsersTab ? onNavigateToUsers : undefined}
              onNavigateToPreventive={ctrl.canAccessPreventiveTab ? onNavigateToPreventive : undefined}
              onNavigateToCorrective={ctrl.canAccessCorrectiveTab ? onNavigateToCorrective : undefined}
              onNavigateToNexus={ctrl.canAccessNexusTab ? onNavigateToNexus : undefined}
              onNavigateToGuide={ctrl.canAccessGuideTab ? onNavigateToGuide : undefined}
              showToast={showToast}
              forceOpen={ctrl.forceShowOnboarding}
              onCloseForceOpen={ctrl.handleCloseOnboarding}
            />
          )}

          <DashboardSectionErrorBoundary sectionName="Gouvernance & Synchronisation">
            <DashboardTrustAndRadarStrip
              t={ctrl.t}
              workspaceProjection={ctrl.workspaceProjection}
              syncTrust={ctrl.syncTrust}
              isSyncBusy={ctrl.isSyncBusy}
              canSyncLan={ctrl.canSyncLan}
              canAccessSettingsTab={ctrl.canAccessSettingsTab}
              canAccessValidationCenterTab={ctrl.canAccessValidationCenterTab}
              canAccessCorrectiveBtTab={ctrl.canAccessCorrectiveBtTab}
              canAccessPreventiveTab={ctrl.canAccessPreventiveTab}
              canAccessSortieTab={ctrl.canAccessSortieTab}
              referentialAudit={ctrl.referentialAudit}
              validationQueues={ctrl.validationQueues}
              validationRadar={ctrl.validationRadar}
              isRadarExpanded={ctrl.isRadarExpanded}
              onToggleRadar={ctrl.handleToggleRadar}
              onOpenConflictModal={ctrl.handleOpenConflictModal}
              onQuickLanMerge={ctrl.handleQuickLanMerge}
              onNavigateToSettings={onNavigateToSettings}
              onNavigateToValidationCenter={onNavigateToValidationCenter}
              onNavigateToCorrective={onNavigateToCorrective}
              onNavigateToPreventive={onNavigateToPreventive}
              onNavigateToSortie={onNavigateToSortie}
            />
          </DashboardSectionErrorBoundary>

          <ServerSyncConflictModal
            isOpen={ctrl.canSyncLan && ctrl.showConflictModal && Boolean(ctrl.syncTrust.unresolvedConflict)}
            conflict={ctrl.syncTrust.unresolvedConflict}
            onSmartMerge={ctrl.handleQuickLanMerge}
            onForcePushLocal={ctrl.handleForcePushConflict}
            onForcePullServer={ctrl.handleForcePullConflict}
            onCancel={ctrl.handleCloseConflictModal}
            isProcessing={ctrl.isSyncBusy}
          />

          <DashboardSectionErrorBoundary sectionName="Indicateurs & Navigation">
            <DashboardKPIs
              stockKPIs={ctrl.stockKPIs}
              types={ctrl.types}
              machineHealth={ctrl.machineHealth}
              workspaceProjection={ctrl.workspaceProjection}
              executiveMaintenanceSummary={ctrl.executiveMaintenanceSummary}
              pendingExternalRepairsCount={ctrl.pendingExternalRepairs.length}
              overdueRepairsCount={ctrl.overdueRepairs.length}
              totalSortieQty={ctrl.actionStats.totalSortieQty}
              onNavigateToStock={ctrl.canAccessStockTab ? onNavigateToStock : undefined}
              onNavigateToMachines={ctrl.canAccessMachinesTab ? onNavigateToMachines : undefined}
              onNavigateToPreventive={ctrl.canAccessPreventiveTab ? onNavigateToPreventive : undefined}
              onNavigateToCorrective={ctrl.canAccessCorrectiveTab ? onNavigateToCorrective : undefined}
              onNavigateToSortie={ctrl.canAccessSortieTab ? onNavigateToSortie : undefined}
            />

            <DashboardExecutiveAndQuickNav
              t={ctrl.t}
              workspaceProjection={ctrl.workspaceProjection}
              executiveMaintenanceSummary={ctrl.executiveMaintenanceSummary}
              machineHealth={ctrl.machineHealth}
              pendingOrdersCount={ctrl.pendingOrders.length}
              pendingExternalRepairsCount={ctrl.pendingExternalRepairs.length}
              canAccessPreventiveTab={ctrl.canAccessPreventiveTab}
              canAccessCorrectiveTab={ctrl.canAccessCorrectiveTab}
              canAccessCorrectiveDiTab={ctrl.canAccessCorrectiveDiTab}
              canAccessCorrectiveBtTab={ctrl.canAccessCorrectiveBtTab}
              canAccessCorrectiveLiveTab={ctrl.canAccessCorrectiveLiveTab}
              canAccessCorrectiveClotureTab={ctrl.canAccessCorrectiveClotureTab}
              canAccessCorrectiveAnalyticsTab={ctrl.canAccessCorrectiveAnalyticsTab}
              canAccessSortieTab={ctrl.canAccessSortieTab}
              canAccessStockTab={ctrl.canAccessStockTab}
              canAccessMachinesTab={ctrl.canAccessMachinesTab}
              canAccessEntrepotTab={ctrl.canAccessEntrepotTab}
              canAccessZonesTab={ctrl.canAccessZonesTab}
              canAccessUsersTab={ctrl.canAccessUsersTab}
              canAccessSettingsTab={ctrl.canAccessSettingsTab}
              canAccessNexusTab={ctrl.canAccessNexusTab}
              onNavigateToPreventive={onNavigateToPreventive}
              onNavigateToCorrective={onNavigateToCorrective}
              onNavigateToNexus={onNavigateToNexus}
              onNavigateToSortie={onNavigateToSortie}
              onNavigateToStock={onNavigateToStock}
              onNavigateToMachines={onNavigateToMachines}
              onNavigateToWarehouse={onNavigateToWarehouse}
              onNavigateToZones={onNavigateToZones}
              onNavigateToUsers={onNavigateToUsers}
              onNavigateToSettings={onNavigateToSettings}
            />
          </DashboardSectionErrorBoundary>

          <DashboardSectionErrorBoundary sectionName="Alertes Stock & Flux">
            <DashboardWatchlistAndFeed
              t={ctrl.t}
              workspaceProjection={ctrl.workspaceProjection}
              fieldPriorities={ctrl.fieldPriorities}
              recentFieldActivities={ctrl.recentFieldActivities}
              alertAndRuptureItems={ctrl.alertAndRuptureItems}
              isWatchlistReady={ctrl.isWatchlistReady}
              mouvements={ctrl.mouvements}
              stockItems={ctrl.stockItems}
              stockByRefMap={ctrl.stockByRefMap}
              isReadOnlyUser={ctrl.isReadOnlyUser}
              canCreateMovement={ctrl.canCreateMovement}
              canAccessStockTab={ctrl.canAccessStockTab}
              canAccessSortieTab={ctrl.canAccessSortieTab}
              canAccessPreventiveTab={ctrl.canAccessPreventiveTab}
              canAccessCorrectiveTab={ctrl.canAccessCorrectiveTab}
              onNavigateToStock={onNavigateToStock}
              onNavigateToSortie={onNavigateToSortie}
              onNavigateToPreventive={onNavigateToPreventive}
              onNavigateToCorrective={onNavigateToCorrective}
              onOpenOrderForArticle={ctrl.handleOpenOrderForArticle}
              onQuickSortie={onQuickSortie}
            />
          </DashboardSectionErrorBoundary>

          <DashboardSectionErrorBoundary sectionName="Logistique & Analytique">
            <DashboardLogisticsAndAnalyticsSection
              t={ctrl.t}
              workspaceProjection={ctrl.workspaceProjection}
              isOperatorRole={ctrl.isOperatorRole}
              isReadOnlyUser={ctrl.isReadOnlyUser}
              canCreateMovement={ctrl.canCreateMovement}
              canEditMovement={ctrl.canEditMovement}
              canDeleteMovement={ctrl.canDeleteMovement}
              canAccessSortieTab={ctrl.canAccessSortieTab}
              canAccessStockTab={ctrl.canAccessStockTab}
              canAccessMachinesTab={ctrl.canAccessMachinesTab}
              allOrders={ctrl.allOrders}
              pendingOrders={ctrl.pendingOrders}
              completedOrders={ctrl.completedOrders}
              displayedOrders={ctrl.displayedOrders}
              orderFilterTab={ctrl.orderFilterTab}
              setOrderFilterTab={ctrl.setOrderFilterTab}
              stockItems={ctrl.stockItems}
              stockByRefMap={ctrl.stockByRefMap}
              handleOpenNewOrder={ctrl.handleOpenNewOrder}
              handleValidateReception={ctrl.handleValidateReception}
              onDeleteMouvement={onDeleteMouvement}
              pendingExternalRepairs={ctrl.pendingExternalRepairs}
              overdueRepairs={ctrl.overdueRepairs}
              todayStr={ctrl.todayStr}
              onNavigateToSortie={onNavigateToSortie}
              onNavigateToStock={onNavigateToStock}
              onNavigateToMachines={onNavigateToMachines}
              mouvements={ctrl.mouvements}
              actionStats={ctrl.actionStats}
              topConsumedArticles={ctrl.topConsumedArticles}
              machineHealth={ctrl.machineHealth}
            />
          </DashboardSectionErrorBoundary>
        </div>
      )}

      {ctrl.isTechUser && (
        <DashboardTechQuickAccessHub
          canAccessPreventiveTab={ctrl.canAccessPreventiveTab}
          onNavigateToPreventive={onNavigateToPreventive}
          canAccessCorrectiveTab={ctrl.canAccessCorrectiveTab}
          onNavigateToCorrective={onNavigateToCorrective}
          canAccessStockTab={ctrl.canAccessStockTab}
          onNavigateToStock={onNavigateToStock}
          canAccessSortieTab={ctrl.canAccessSortieTab}
          onNavigateToSortie={onNavigateToSortie}
          canAccessMachinesTab={ctrl.canAccessMachinesTab}
          onNavigateToMachines={onNavigateToMachines}
          canAccessGuideTab={ctrl.canAccessGuideTab}
          onNavigateToGuide={onNavigateToGuide}
        />
      )}
      </AnimatedPage>

      <DashboardPurchaseOrderModal
        open={ctrl.showOrderModal && ctrl.canCreateMovement && ctrl.workspaceProjection.showPurchaseOrders}
        t={ctrl.t}
        selectedArticleForOrder={ctrl.selectedArticleForOrder}
        initialOrderForm={ctrl.initialOrderForm}
        sessionKey={ctrl.orderFormSessionKey}
        stockItems={ctrl.stockItems as OrderStockArticleOption[]}
        stockByRefMap={ctrl.stockByRefMap as Map<string, OrderStockArticleOption>}
        activeTechnicians={ctrl.activeTechnicians as OrderActorOption[]}
        activeOperationsChefs={ctrl.activeOperationsChefs as OrderActorOption[]}
        onClose={ctrl.handleCloseOrderModal}
        onSubmitOrder={ctrl.handleSubmitOrderForm}
      />

      <DashboardFormulasModal
        open={ctrl.showFormulasModal && ctrl.workspaceProjection.showExcelFormulasButton}
        t={ctrl.t}
        formulaTab={ctrl.formulaTab}
        setFormulaTab={ctrl.setFormulaTab}
        onClose={ctrl.handleCloseFormulas}
      />
    </>
  );
}
