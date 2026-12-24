import { memo, type ReactNode } from 'react';
import {
  Activity,
  ArrowRight,
  Calendar,
  Factory,
  FileSpreadsheet,
  Layers,
  Network,
  Package,
  Truck,
  UserCheck,
  Warehouse,
  Wrench,
  Zap,
} from 'lucide-react';
import SortieEntreeIcon from '../../../components/common/SortieEntreeIcon';
import {
  formatRateDisplay,
  type DashboardWorkspaceProjection,
} from '../../../../core/domain/DashboardEngine';

export interface DashboardExecutiveAndQuickNavProps {
  t: (key: string) => string;
  workspaceProjection?: DashboardWorkspaceProjection;
  executiveMaintenanceSummary: {
    pmTotalCount: number;
    pmDoneCount: number;
    pmOverdueCount: number;
    pmComplianceRate: number | null;
    openDiCount: number;
    pendingValidationBtCount?: number;
    plannedBtCount: number;
    liveBtCount: number;
    activeCorrectiveTotal: number;
    closedBtCount: number;
    mttrDisplay: string;
  };
  machineHealth: {
    enService: number;
    total: number;
    availabilityRate?: number | null;
  };
  pendingOrdersCount: number;
  pendingExternalRepairsCount: number;
  canAccessPreventiveTab: boolean;
  canAccessCorrectiveTab: boolean;
  canAccessCorrectiveDiTab: boolean;
  canAccessCorrectiveBtTab: boolean;
  canAccessCorrectiveLiveTab: boolean;
  canAccessCorrectiveClotureTab: boolean;
  canAccessCorrectiveAnalyticsTab: boolean;
  canAccessSortieTab: boolean;
  canAccessStockTab: boolean;
  canAccessMachinesTab: boolean;
  canAccessEntrepotTab: boolean;
  canAccessZonesTab: boolean;
  canAccessUsersTab: boolean;
  canAccessSettingsTab: boolean;
  canAccessNexusTab?: boolean;
  onNavigateToPreventive?: () => void;
  onNavigateToCorrective?: (tab?: string) => void;
  onNavigateToNexus?: () => void;
  onNavigateToSortie?: () => void;
  onNavigateToStock?: () => void;
  onNavigateToMachines?: () => void;
  onNavigateToWarehouse?: () => void;
  onNavigateToZones?: () => void;
  onNavigateToUsers?: () => void;
  onNavigateToSettings?: (section?: string) => void;
}

export const DashboardExecutiveAndQuickNav = memo(function DashboardExecutiveAndQuickNav({
  t,
  workspaceProjection,
  executiveMaintenanceSummary,
  machineHealth,
  pendingOrdersCount,
  pendingExternalRepairsCount,
  canAccessPreventiveTab,
  canAccessCorrectiveTab,
  canAccessCorrectiveDiTab,
  canAccessCorrectiveBtTab,
  canAccessCorrectiveLiveTab,
  canAccessCorrectiveClotureTab,
  canAccessCorrectiveAnalyticsTab,
  canAccessSortieTab,
  canAccessStockTab,
  canAccessMachinesTab,
  canAccessEntrepotTab,
  canAccessZonesTab,
  canAccessUsersTab,
  canAccessSettingsTab,
  canAccessNexusTab = false,
  onNavigateToPreventive,
  onNavigateToCorrective,
  onNavigateToNexus,
  onNavigateToSortie,
  onNavigateToStock,
  onNavigateToMachines,
  onNavigateToWarehouse,
  onNavigateToZones,
  onNavigateToUsers,
  onNavigateToSettings,
}: DashboardExecutiveAndQuickNavProps) {
  const showStockWidgets = workspaceProjection?.showStockWidgets ?? true;
  const showTeamManagementNav = workspaceProjection?.showTeamManagementNav ?? true;
  const showFieldRosterNav = workspaceProjection?.showFieldRosterNav ?? true;
  const resolvedAvailabilityRate =
    machineHealth.availabilityRate !== undefined
      ? machineHealth.availabilityRate
      : machineHealth.total > 0
      ? Math.round((machineHealth.enService / machineHealth.total) * 100)
      : null;
  const pulseCardBase =
    'w-full text-left bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-3 transition group';
  const pulseIconBox =
    'w-10 h-10 rounded-xl nexus-icon-box flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform duration-200';
  const quickTileBase =
    'p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 text-left shadow-2xs hover:shadow-xs hover:-translate-y-0.5 hover-accent-surface transition-all duration-200 space-y-1.5 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50';
  const quickIconBox =
    'w-9 h-9 rounded-xl nexus-icon-box flex items-center justify-center group-hover:scale-105 transition-transform duration-200';
  const quickTitleClass =
    'font-bold text-xs text-slate-900 group-hover-accent-text transition-colors';
  const hubStepBase =
    'p-2.5 rounded-xl bg-slate-50/80 hover-accent-surface border border-slate-200/90 text-left transition-all group cursor-pointer shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50';

  const renderPulseCard = ({
    interactive,
    onClick,
    children,
  }: {
    interactive: boolean;
    onClick?: () => void;
    children: ReactNode;
  }) =>
    interactive ? (
      <button
        type="button"
        onClick={onClick}
        className={`${pulseCardBase} hover-accent-border cursor-pointer hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50`}
      >
        {children}
      </button>
    ) : (
      <div className={pulseCardBase}>{children}</div>
    );

  return (
    <>
      {/* 2.5 Executive Maintenance & Reliability Pulse Strip (shown when Stock KPIs occupy top row; in SOLO_EXPERT top KPIs already display these 4 operational axes) */}
      {showStockWidgets && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {renderPulseCard({
            interactive: Boolean(canAccessPreventiveTab && onNavigateToPreventive),
            onClick: onNavigateToPreventive,
            children: (
              <>
                <div className="space-y-1 min-w-0">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 truncate">
                    {t('dashboard.execPulse.preventiveCompliance')}
                  </div>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-xl font-black font-mono tabular-nums text-slate-900 group-hover-accent-text transition-colors">
                      {formatRateDisplay(executiveMaintenanceSummary.pmComplianceRate)}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      ({executiveMaintenanceSummary.pmDoneCount}/{executiveMaintenanceSummary.pmTotalCount} {t('dashboard.execPulse.doneShort')})
                    </span>
                  </div>
                  <div
                    className={`text-[10.5px] font-mono tabular-nums font-bold ${
                      executiveMaintenanceSummary.pmOverdueCount > 0 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {executiveMaintenanceSummary.pmOverdueCount} {t('dashboard.execPulse.overdueShort')}
                  </div>
                </div>
                <div className={`${pulseIconBox} text-indigo-600 dark:text-indigo-400`}>
                  <Calendar className="w-5 h-5" />
                </div>
              </>
            ),
          })}

          {renderPulseCard({
            interactive: Boolean(canAccessCorrectiveTab && onNavigateToCorrective),
            onClick: () => onNavigateToCorrective?.('corrective'),
            children: (
              <>
                <div className="space-y-1 min-w-0">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 truncate">
                    {t('dashboard.execPulse.activeCorrectiveLoad')}
                  </div>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span
                      className={`text-xl font-black font-mono tabular-nums transition-colors ${
                        executiveMaintenanceSummary.activeCorrectiveTotal > 0
                          ? 'text-amber-700'
                          : 'text-slate-900 group-hover-accent-text'
                      }`}
                    >
                      {executiveMaintenanceSummary.activeCorrectiveTotal}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      {t('dashboard.execPulse.openDiShort')} : {executiveMaintenanceSummary.openDiCount}
                    </span>
                  </div>
                  <div
                    className={`text-[10.5px] font-mono tabular-nums font-bold ${
                      executiveMaintenanceSummary.liveBtCount > 0 ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {executiveMaintenanceSummary.liveBtCount} {t('dashboard.execPulse.liveBtShort')}
                  </div>
                </div>
                <div className={`${pulseIconBox} text-amber-600 dark:text-amber-400`}>
                  <Wrench className="w-5 h-5" />
                </div>
              </>
            ),
          })}

          {renderPulseCard({
            interactive: Boolean(canAccessCorrectiveAnalyticsTab && onNavigateToCorrective),
            onClick: () => onNavigateToCorrective?.('corrective_analytics'),
            children: (
              <>
                <div className="space-y-1 min-w-0">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 truncate">
                    {t('dashboard.execPulse.meanRepairTime')}
                  </div>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-xl font-black font-mono tabular-nums text-slate-900 group-hover-accent-text transition-colors">
                      {executiveMaintenanceSummary.mttrDisplay}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      ({executiveMaintenanceSummary.closedBtCount} {t('dashboard.execPulse.closedInterventions')})
                    </span>
                  </div>
                  <div className="text-[10.5px] font-mono tabular-nums text-slate-500 font-semibold">
                    {t('dashboard.execPulse.availabilityLabel')} : {formatRateDisplay(resolvedAvailabilityRate)}
                  </div>
                </div>
                <div className={`${pulseIconBox} text-teal-600 dark:text-teal-400`}>
                  <Activity className="w-5 h-5" />
                </div>
              </>
            ),
          })}

          {renderPulseCard({
            interactive: Boolean(canAccessSortieTab && onNavigateToSortie),
            onClick: onNavigateToSortie,
            children: (
              <>
                <div className="space-y-1 min-w-0">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 truncate">
                    {t('dashboard.execPulse.openLogisticsFlows')}
                  </div>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-xl font-black font-mono tabular-nums text-slate-900 group-hover-accent-text transition-colors">
                      {pendingOrdersCount + pendingExternalRepairsCount}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      {pendingOrdersCount} {t('dashboard.execPulse.pendingOrdersShort')}
                    </span>
                  </div>
                  <div className="text-[10.5px] font-mono tabular-nums text-slate-500 font-semibold">
                    {pendingExternalRepairsCount} {t('dashboard.execPulse.externalRepairsShort')}
                  </div>
                </div>
                <div className={`${pulseIconBox} text-cyan-600 dark:text-cyan-400`}>
                  <Truck className="w-5 h-5" />
                </div>
              </>
            ),
          })}
        </div>
      )}

      {/* 3. Accès Rapide aux Modules GMAO — Calm Neutral Tiles + Authentic Page Icon Colors */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2 tracking-tight">
            <Zap className="w-4 h-4 text-accent-main" />
            <span>{t('dashboard.quickNav.title')}</span>
          </h3>
          <span className="text-[10.5px] font-mono font-bold text-accent-main bg-accent-subtle px-2.5 py-0.5 rounded-full border border-accent-subtle">
            {t('dashboard.quickNav.badge')}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
          {canAccessPreventiveTab && onNavigateToPreventive && (
            <button type="button" onClick={onNavigateToPreventive} className={quickTileBase}>
              <div className={`${quickIconBox} text-indigo-600 dark:text-indigo-400`}>
                <Calendar className="w-5 h-5" />
              </div>
              <div className={quickTitleClass}>{t('dashboard.quickNav.preventiveTitle')}</div>
              <div className="text-[10px] text-slate-500">{t('dashboard.quickNav.preventiveDesc')}</div>
            </button>
          )}

          {canAccessCorrectiveTab && onNavigateToCorrective && (
            <button
              type="button"
              onClick={() => onNavigateToCorrective('corrective')}
              className={quickTileBase}
            >
              <div className={`${quickIconBox} text-amber-600 dark:text-amber-400`}>
                <Wrench className="w-5 h-5" />
              </div>
              <div className={quickTitleClass}>{t('dashboard.quickNav.correctiveTitle')}</div>
              <div className="text-[10px] text-slate-500">{t('dashboard.quickNav.correctiveDesc')}</div>
            </button>
          )}

          {canAccessNexusTab && onNavigateToNexus && (
            <button type="button" onClick={onNavigateToNexus} className={quickTileBase}>
              <div className={`${quickIconBox} text-teal-600 dark:text-teal-400`}>
                <Network className="w-5 h-5" />
              </div>
              <div className={quickTitleClass}>{t('dashboard.quickNav.nexusTitle')}</div>
              <div className="text-[10px] text-slate-500">{t('dashboard.quickNav.nexusDesc')}</div>
            </button>
          )}

          {canAccessStockTab && showStockWidgets && (
            <button type="button" onClick={onNavigateToStock} className={quickTileBase}>
              <div className={`${quickIconBox} text-cyan-600 dark:text-cyan-400`}>
                <Package className="w-5 h-5" />
              </div>
              <div className={quickTitleClass}>{t('dashboard.quickNav.stockTitle')}</div>
              <div className="text-[10px] text-slate-500">{t('dashboard.quickNav.stockDesc')}</div>
            </button>
          )}

          {canAccessSortieTab && (
            <button type="button" onClick={onNavigateToSortie} className={quickTileBase}>
              <div className={quickIconBox}>
                <SortieEntreeIcon className="w-5 h-5" />
              </div>
              <div className={quickTitleClass}>{t('dashboard.quickNav.movementsTitle')}</div>
              <div className="text-[10px] text-slate-500">{t('dashboard.quickNav.movementsDesc')}</div>
            </button>
          )}

          {canAccessMachinesTab && (
            <button type="button" onClick={onNavigateToMachines} className={quickTileBase}>
              <div className={`${quickIconBox} text-emerald-600 dark:text-emerald-400`}>
                <Factory className="w-5 h-5" />
              </div>
              <div className={quickTitleClass}>{t('dashboard.quickNav.machinesTitle')}</div>
              <div className="text-[10px] text-slate-500">{t('dashboard.quickNav.machinesDesc')}</div>
            </button>
          )}

          {canAccessEntrepotTab && (
            <button type="button" onClick={onNavigateToWarehouse} className={quickTileBase}>
              <div className={`${quickIconBox} text-indigo-600 dark:text-indigo-400`}>
                <Warehouse className="w-5 h-5" />
              </div>
              <div className={quickTitleClass}>{t('dashboard.quickNav.warehouseTitle')}</div>
              <div className="text-[10px] text-slate-500">{t('dashboard.quickNav.warehouseDesc')}</div>
            </button>
          )}

          {canAccessZonesTab && (
            <button type="button" onClick={onNavigateToZones} className={quickTileBase}>
              <div className={`${quickIconBox} text-purple-600 dark:text-purple-400`}>
                <Layers className="w-5 h-5" />
              </div>
              <div className={quickTitleClass}>{t('dashboard.quickNav.zonesTitle')}</div>
              <div className="text-[10px] text-slate-500">{t('dashboard.quickNav.zonesDesc')}</div>
            </button>
          )}

          {canAccessUsersTab && (showFieldRosterNav || showTeamManagementNav) && (
            <button type="button" onClick={onNavigateToUsers} className={quickTileBase}>
              <div className={`${quickIconBox} text-purple-600 dark:text-purple-400`}>
                <UserCheck className="w-5 h-5" />
              </div>
              <div className={quickTitleClass}>
                {showTeamManagementNav ? t('dashboard.quickNav.usersTitle') : 'Équipe Terrain'}
              </div>
              <div className="text-[10px] text-slate-500">
                {showTeamManagementNav
                  ? t('dashboard.quickNav.usersDesc')
                  : 'Annuaire techniciens & charge'}
              </div>
            </button>
          )}

          {canAccessSettingsTab && showStockWidgets && (
            <button type="button" onClick={() => onNavigateToSettings?.()} className={quickTileBase}>
              <div className={`${quickIconBox} text-emerald-600 dark:text-emerald-400`}>
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div className={quickTitleClass}>{t('dashboard.quickNav.excelTwinTitle')}</div>
              <div className="text-[10px] text-slate-500">{t('dashboard.quickNav.excelTwinDesc')}</div>
            </button>
          )}
        </div>
      </div>

      {/* 3.5 Hub Maintenance Corrective Industrielle Nexus */}
      {canAccessCorrectiveTab && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 space-y-3.5 relative overflow-hidden">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl nexus-icon-box flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                <Wrench className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight">
                    {t('dashboard.correctiveHub.title')}
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-slate-100 text-slate-700 border border-slate-200/80 tracking-wider font-mono">
                    {t('dashboard.correctiveHub.dedicatedBadge')}
                  </span>
                  <span className="text-[10.5px] font-semibold text-slate-500 font-mono">
                    · {t('dashboard.correctiveHub.subSectionsBadge')}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 max-w-3xl leading-relaxed">
                  {t('dashboard.correctiveHub.description')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => onNavigateToCorrective?.('corrective')}
                className="px-4 py-2 rounded-xl text-xs font-bold btn-primary-accent shadow-2xs transition-all flex items-center gap-2 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>{t('dashboard.correctiveHub.openBtn')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3 border-t border-slate-100">
            {canAccessCorrectiveDiTab && (
              <button
                type="button"
                onClick={() => onNavigateToCorrective?.('corrective_di')}
                className={hubStepBase}
              >
                <div className="text-[10px] font-bold text-slate-400 uppercase font-mono">{t('dashboard.correctiveHub.step1Title')}</div>
                <div className="text-xs font-extrabold text-slate-800 group-hover-accent-text flex items-center justify-between gap-1.5 mt-1 transition-colors">
                  <span className="truncate">{t('dashboard.correctiveHub.step1Sub')}</span>
                  <span
                    className={`text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded border shrink-0 ${
                      executiveMaintenanceSummary.openDiCount > 0
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {executiveMaintenanceSummary.openDiCount}
                  </span>
                </div>
              </button>
            )}

            {canAccessCorrectiveBtTab && (
              <button
                type="button"
                onClick={() => onNavigateToCorrective?.('corrective_bt')}
                className={hubStepBase}
              >
                <div className="text-[10px] font-bold text-slate-400 uppercase font-mono">{t('dashboard.correctiveHub.step2Title')}</div>
                <div className="text-xs font-extrabold text-slate-800 group-hover-accent-text flex items-center justify-between gap-1.5 mt-1 transition-colors">
                  <span className="truncate">{t('dashboard.correctiveHub.step2Sub')}</span>
                  <span className="text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded bg-white text-slate-700 border border-slate-200 shrink-0">
                    {executiveMaintenanceSummary.plannedBtCount}
                  </span>
                </div>
              </button>
            )}

            {canAccessCorrectiveLiveTab && (
              <button
                type="button"
                onClick={() => onNavigateToCorrective?.('corrective_live')}
                className={hubStepBase}
              >
                <div className="text-[10px] font-bold text-slate-400 uppercase font-mono">{t('dashboard.correctiveHub.step3Title')}</div>
                <div className="text-xs font-extrabold text-slate-800 group-hover-accent-text flex items-center justify-between gap-1.5 mt-1 transition-colors">
                  <span className="truncate">{t('dashboard.correctiveHub.step3Sub')}</span>
                  <span
                    className={`text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded border shrink-0 ${
                      executiveMaintenanceSummary.liveBtCount > 0
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {executiveMaintenanceSummary.liveBtCount} {t('dashboard.tech.inProgress')}
                  </span>
                </div>
              </button>
            )}

            {canAccessCorrectiveClotureTab && (
              <button
                type="button"
                onClick={() => onNavigateToCorrective?.('corrective_cloture')}
                className={hubStepBase}
              >
                <div className="text-[10px] font-bold text-slate-400 uppercase font-mono">{t('dashboard.correctiveHub.step4Title')}</div>
                <div className="text-xs font-extrabold text-slate-800 group-hover-accent-text flex items-center justify-between gap-1.5 mt-1 transition-colors">
                  <span className="truncate">{t('dashboard.correctiveHub.step4Sub')}</span>
                  <span className="text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded bg-white text-slate-700 border border-slate-200 shrink-0">
                    {executiveMaintenanceSummary.closedBtCount}
                  </span>
                </div>
              </button>
            )}

            {canAccessCorrectiveAnalyticsTab && (
              <button
                type="button"
                onClick={() => onNavigateToCorrective?.('corrective_analytics')}
                className={hubStepBase}
              >
                <div className="text-[10px] font-bold text-slate-400 uppercase font-mono">{t('dashboard.correctiveHub.step5Title')}</div>
                <div className="text-xs font-extrabold text-slate-800 group-hover-accent-text flex items-center justify-between gap-1.5 mt-1 transition-colors">
                  <span className="truncate">{t('dashboard.correctiveHub.step5Sub')}</span>
                  <span className="text-[11px] font-mono font-bold px-1.5 py-0.2 rounded bg-white text-slate-700 border border-slate-200 shrink-0">
                    MTTR
                  </span>
                </div>
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
});
