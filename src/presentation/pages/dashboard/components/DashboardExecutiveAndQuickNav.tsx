import type { ReactNode } from 'react';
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

export function DashboardExecutiveAndQuickNav({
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
  const resolvedAvailabilityRate =
    machineHealth.availabilityRate !== undefined
      ? machineHealth.availabilityRate
      : machineHealth.total > 0
      ? Math.round((machineHealth.enService / machineHealth.total) * 100)
      : null;
  const pulseCardBase =
    'w-full text-left bg-white dark:bg-slate-900/95 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-3 transition';
  const quickTileBase =
    'p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 text-left shadow-2xs hover:shadow-xs hover:-translate-y-0.5 transition-all duration-200 space-y-1.5 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50';
  const hubStepBase =
    'p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/70 hover:bg-amber-50/50 dark:hover:bg-amber-950/30 border border-slate-200/90 dark:border-slate-700/80 hover:border-amber-300 dark:hover:border-amber-700/80 text-left transition-all group cursor-pointer shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50';

  const renderPulseCard = ({
    interactive,
    onClick,
    hoverBorderClass,
    ringClass,
    children,
  }: {
    interactive: boolean;
    onClick?: () => void;
    hoverBorderClass: string;
    ringClass: string;
    children: ReactNode;
  }) =>
    interactive ? (
      <button
        type="button"
        onClick={onClick}
        className={`${pulseCardBase} ${hoverBorderClass} cursor-pointer hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 ${ringClass}`}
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
            hoverBorderClass: 'hover:border-indigo-300 dark:hover:border-indigo-700',
            ringClass: 'focus-visible:ring-indigo-500/50',
            children: (
              <>
                <div className="space-y-1 min-w-0">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                    {t('dashboard.execPulse.preventiveCompliance')}
                  </div>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-xl font-black font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                      {formatRateDisplay(executiveMaintenanceSummary.pmComplianceRate)}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      ({executiveMaintenanceSummary.pmDoneCount}/{executiveMaintenanceSummary.pmTotalCount} {t('dashboard.execPulse.doneShort')})
                    </span>
                  </div>
                  <div className="text-[10.5px] font-mono tabular-nums text-rose-700 dark:text-rose-400 font-bold">
                    {executiveMaintenanceSummary.pmOverdueCount} {t('dashboard.execPulse.overdueShort')}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/70 flex items-center justify-center text-indigo-700 dark:text-indigo-400 shrink-0">
                  <Calendar className="w-5 h-5" />
                </div>
              </>
            ),
          })}

          {renderPulseCard({
            interactive: Boolean(canAccessCorrectiveTab && onNavigateToCorrective),
            onClick: () => onNavigateToCorrective?.('corrective'),
            hoverBorderClass: 'hover:border-amber-300 dark:hover:border-amber-700',
            ringClass: 'focus-visible:ring-amber-500/50',
            children: (
              <>
                <div className="space-y-1 min-w-0">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                    {t('dashboard.execPulse.activeCorrectiveLoad')}
                  </div>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-xl font-black font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {executiveMaintenanceSummary.activeCorrectiveTotal}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {t('dashboard.execPulse.openDiShort')} : {executiveMaintenanceSummary.openDiCount}
                    </span>
                  </div>
                  <div className="text-[10.5px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-bold">
                    {executiveMaintenanceSummary.liveBtCount} {t('dashboard.execPulse.liveBtShort')}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/70 flex items-center justify-center text-amber-700 dark:text-amber-400 shrink-0">
                  <Wrench className="w-5 h-5" />
                </div>
              </>
            ),
          })}

          {renderPulseCard({
            interactive: Boolean(canAccessCorrectiveAnalyticsTab && onNavigateToCorrective),
            onClick: () => onNavigateToCorrective?.('corrective_analytics'),
            hoverBorderClass: 'hover:border-purple-300 dark:hover:border-purple-700',
            ringClass: 'focus-visible:ring-purple-500/50',
            children: (
              <>
                <div className="space-y-1 min-w-0">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                    {t('dashboard.execPulse.meanRepairTime')}
                  </div>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-xl font-black font-mono tabular-nums text-purple-700 dark:text-purple-400">
                      {executiveMaintenanceSummary.mttrDisplay}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      ({executiveMaintenanceSummary.closedBtCount} {t('dashboard.execPulse.closedInterventions')})
                    </span>
                  </div>
                  <div className="text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400 font-semibold">
                    {t('dashboard.execPulse.availabilityLabel')} : {formatRateDisplay(resolvedAvailabilityRate)}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/60 border border-purple-200/80 dark:border-purple-800/70 flex items-center justify-center text-purple-700 dark:text-purple-400 shrink-0">
                  <Activity className="w-5 h-5" />
                </div>
              </>
            ),
          })}

          {renderPulseCard({
            interactive: Boolean(canAccessSortieTab && onNavigateToSortie),
            onClick: onNavigateToSortie,
            hoverBorderClass: 'hover:border-teal-300 dark:hover:border-teal-700',
            ringClass: 'focus-visible:ring-teal-500/50',
            children: (
              <>
                <div className="space-y-1 min-w-0">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                    {t('dashboard.execPulse.openLogisticsFlows')}
                  </div>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-xl font-black font-mono tabular-nums text-teal-700 dark:text-teal-400">
                      {pendingOrdersCount + pendingExternalRepairsCount}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {pendingOrdersCount} {t('dashboard.execPulse.pendingOrdersShort')}
                    </span>
                  </div>
                  <div className="text-[10.5px] font-mono tabular-nums text-purple-700 dark:text-purple-400 font-bold">
                    {pendingExternalRepairsCount} {t('dashboard.execPulse.externalRepairsShort')}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200/80 dark:border-teal-800/70 flex items-center justify-center text-teal-700 dark:text-teal-400 shrink-0">
                  <Truck className="w-5 h-5" />
                </div>
              </>
            ),
          })}
        </div>
      )}

      {/* 3. Accès Rapide aux Modules GMAO */}
      <div className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2 tracking-tight">
            <Zap className="w-4 h-4 text-accent-main" />
            <span>{t('dashboard.quickNav.title')}</span>
          </h3>
          <span className="text-[10.5px] font-mono font-bold text-accent-main bg-accent-subtle px-2.5 py-0.5 rounded-full border border-accent-subtle">
            {t('dashboard.quickNav.badge')}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
          {canAccessPreventiveTab && onNavigateToPreventive && (
            <button
              type="button"
              onClick={onNavigateToPreventive}
              className={`${quickTileBase} hover:bg-indigo-50/80 dark:hover:bg-indigo-950/40 hover:border-indigo-300 dark:hover:border-indigo-700`}
            >
              <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                <Calendar className="w-5 h-5" />
              </div>
              <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors">{t('dashboard.quickNav.preventiveTitle')}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('dashboard.quickNav.preventiveDesc')}</div>
            </button>
          )}

          {canAccessCorrectiveTab && onNavigateToCorrective && (
            <button
              type="button"
              onClick={() => onNavigateToCorrective('corrective')}
              className={`${quickTileBase} hover:bg-amber-50/80 dark:hover:bg-amber-950/40 hover:border-amber-300 dark:hover:border-amber-700`}
            >
              <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                <Wrench className="w-5 h-5" />
              </div>
              <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">{t('dashboard.quickNav.correctiveTitle')}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('dashboard.quickNav.correctiveDesc')}</div>
            </button>
          )}

          {canAccessNexusTab && onNavigateToNexus && (
            <button
              type="button"
              onClick={onNavigateToNexus}
              className={`${quickTileBase} hover:bg-cyan-50/80 dark:hover:bg-cyan-950/40 hover:border-cyan-300 dark:hover:border-cyan-700`}
            >
              <div className="w-9 h-9 rounded-xl bg-cyan-100 dark:bg-cyan-950/70 text-cyan-700 dark:text-cyan-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                <Network className="w-5 h-5" />
              </div>
              <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-cyan-700 dark:group-hover:text-cyan-300 transition-colors">{t('dashboard.quickNav.nexusTitle')}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('dashboard.quickNav.nexusDesc')}</div>
            </button>
          )}

          {canAccessStockTab && showStockWidgets && (
            <button
              type="button"
              onClick={onNavigateToStock}
              className={`${quickTileBase} hover:bg-blue-50/80 dark:hover:bg-blue-950/40 hover:border-blue-300 dark:hover:border-blue-700`}
            >
              <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                <Package className="w-5 h-5" />
              </div>
              <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-300 transition-colors">{t('dashboard.quickNav.stockTitle')}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('dashboard.quickNav.stockDesc')}</div>
            </button>
          )}

          {canAccessSortieTab && (
            <button
              type="button"
              onClick={onNavigateToSortie}
              className={`${quickTileBase} hover:bg-emerald-50/80 dark:hover:bg-emerald-950/40 hover:border-emerald-300 dark:hover:border-emerald-700`}
            >
              <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                <SortieEntreeIcon className="w-5 h-5" />
              </div>
              <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors">{t('dashboard.quickNav.movementsTitle')}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('dashboard.quickNav.movementsDesc')}</div>
            </button>
          )}

          {canAccessMachinesTab && (
            <button
              type="button"
              onClick={onNavigateToMachines}
              className={`${quickTileBase} hover:bg-purple-50/80 dark:hover:bg-purple-950/40 hover:border-purple-300 dark:hover:border-purple-700`}
            >
              <div className="w-9 h-9 rounded-xl bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                <Factory className="w-5 h-5" />
              </div>
              <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-purple-700 dark:group-hover:text-purple-300 transition-colors">{t('dashboard.quickNav.machinesTitle')}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('dashboard.quickNav.machinesDesc')}</div>
            </button>
          )}

          {canAccessEntrepotTab && (
            <button
              type="button"
              onClick={onNavigateToWarehouse}
              className={`${quickTileBase} hover:bg-teal-50/80 dark:hover:bg-teal-950/40 hover:border-teal-300 dark:hover:border-teal-700`}
            >
              <div className="w-9 h-9 rounded-xl bg-teal-100 dark:bg-teal-950/70 text-teal-700 dark:text-teal-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                <Warehouse className="w-5 h-5" />
              </div>
              <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-300 transition-colors">{t('dashboard.quickNav.warehouseTitle')}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('dashboard.quickNav.warehouseDesc')}</div>
            </button>
          )}

          {canAccessZonesTab && (
            <button
              type="button"
              onClick={onNavigateToZones}
              className={`${quickTileBase} hover:bg-amber-50/80 dark:hover:bg-amber-950/40 hover:border-amber-300 dark:hover:border-amber-700`}
            >
              <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                <Layers className="w-5 h-5" />
              </div>
              <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">{t('dashboard.quickNav.zonesTitle')}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('dashboard.quickNav.zonesDesc')}</div>
            </button>
          )}

          {canAccessUsersTab && showTeamManagementNav && (
            <button
              type="button"
              onClick={onNavigateToUsers}
              className={`${quickTileBase} hover:bg-indigo-50/80 dark:hover:bg-indigo-950/40 hover:border-indigo-300 dark:hover:border-indigo-700`}
            >
              <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                <UserCheck className="w-5 h-5" />
              </div>
              <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors">{t('dashboard.quickNav.usersTitle')}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('dashboard.quickNav.usersDesc')}</div>
            </button>
          )}

          {canAccessSettingsTab && showStockWidgets && (
            <button
              type="button"
              onClick={() => onNavigateToSettings?.()}
              className={`${quickTileBase} hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600`}
            >
              <div className="w-9 h-9 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center group-hover:scale-105 transition-transform">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-slate-950 dark:group-hover:text-white transition-colors">{t('dashboard.quickNav.excelTwinTitle')}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('dashboard.quickNav.excelTwinDesc')}</div>
            </button>
          )}
        </div>
      </div>

      {/* 3.5 Hub Maintenance Corrective Industrielle Nexus */}
      {canAccessCorrectiveTab && (
        <div className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xs p-4 sm:p-5 space-y-3.5 relative overflow-hidden">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200/90 dark:border-amber-800/70 flex items-center justify-center text-amber-700 dark:text-amber-400 shrink-0 shadow-2xs">
                <Wrench className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                    {t('dashboard.correctiveHub.title')}
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/70 tracking-wider font-mono">
                    {t('dashboard.correctiveHub.dedicatedBadge')}
                  </span>
                  <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 font-mono">
                    · {t('dashboard.correctiveHub.subSectionsBadge')}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-3xl leading-relaxed">
                  {t('dashboard.correctiveHub.description')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => onNavigateToCorrective?.('corrective')}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 shadow-2xs transition-all flex items-center gap-2 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>{t('dashboard.correctiveHub.openBtn')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            {canAccessCorrectiveDiTab && (
              <button
                type="button"
                onClick={() => onNavigateToCorrective?.('corrective_di')}
                className={hubStepBase}
              >
                <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase font-mono">{t('dashboard.correctiveHub.step1Title')}</div>
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-300 flex items-center justify-between gap-1.5 mt-1">
                  <span className="truncate">{t('dashboard.correctiveHub.step1Sub')}</span>
                  <span className="text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 shrink-0">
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
                <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase font-mono">{t('dashboard.correctiveHub.step2Title')}</div>
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-300 flex items-center justify-between gap-1.5 mt-1">
                  <span className="truncate">{t('dashboard.correctiveHub.step2Sub')}</span>
                  <span className="text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70 shrink-0">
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
                <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase font-mono">{t('dashboard.correctiveHub.step3Title')}</div>
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-300 flex items-center justify-between gap-1.5 mt-1">
                  <span className="truncate">{t('dashboard.correctiveHub.step3Sub')}</span>
                  <span className="text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 shrink-0">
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
                <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase font-mono">{t('dashboard.correctiveHub.step4Title')}</div>
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-300 flex items-center justify-between gap-1.5 mt-1">
                  <span className="truncate">{t('dashboard.correctiveHub.step4Sub')}</span>
                  <span className="text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shrink-0">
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
                <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase font-mono">{t('dashboard.correctiveHub.step5Title')}</div>
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-300 flex items-center justify-between gap-1.5 mt-1">
                  <span className="truncate">{t('dashboard.correctiveHub.step5Sub')}</span>
                  <span className="text-[11px] font-mono font-bold px-1.5 py-0.2 rounded bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70 shrink-0">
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
}
