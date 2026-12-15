import {
  Package,
  Boxes,
  AlertTriangle,
  Factory,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  CheckCircle2,
  Calendar,
  Wrench,
  Truck,
} from 'lucide-react';
import { GmaoKpiCard, GmaoKpiGrid } from '../../../components/common/GmaoKpiCard';
import { useTranslation } from '../../../../i18n/I18nContext';
import {
  computeStockComplianceRate,
  formatRateDisplay,
  type DashboardWorkspaceProjection,
  type ExecutiveMaintenanceSummary,
} from '../../../../core/domain/DashboardEngine';
import { memo, useMemo } from 'react';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { computeDashboardSparklines } from '../../../../domain/dashboard/dashboardSparklineService';

const EMPTY_LIST: any[] = [];
const EMPTY_TYPES: unknown[] = [];
const DEFAULT_STOCK_KPIS = {
  totalArticles: 0,
  totalStockActuel: 0,
  totalEntrees: 0,
  totalSorties: 0,
  ruptures: 0,
  alertes: 0,
  ok: 0,
};
const DEFAULT_MACHINE_HEALTH = {
  total: 0,
  enService: 0,
  enMaintenance: 0,
  arret: 0,
  availabilityRate: null as number | null,
};

const DashboardKPIs = memo(function DashboardKPIs({
  stockKPIs = DEFAULT_STOCK_KPIS,
  types = EMPTY_TYPES,
  machineHealth = DEFAULT_MACHINE_HEALTH,
  workspaceProjection,
  executiveMaintenanceSummary,
  pendingExternalRepairsCount = 0,
  overdueRepairsCount = 0,
  totalSortieQty = 0,
  onNavigateToStock,
  onNavigateToMachines,
  onNavigateToPreventive,
  onNavigateToCorrective,
  onNavigateToSortie,
}: {
  stockKPIs?: {
    totalArticles: number;
    totalStockActuel: number;
    totalEntrees: number;
    totalSorties: number;
    ruptures: number;
    alertes: number;
    ok: number;
  };
  types?: unknown[];
  machineHealth?: {
    total: number;
    enService: number;
    enMaintenance: number;
    arret: number;
    availabilityRate?: number | null;
  };
  workspaceProjection?: DashboardWorkspaceProjection;
  executiveMaintenanceSummary?: ExecutiveMaintenanceSummary;
  pendingExternalRepairsCount?: number;
  overdueRepairsCount?: number;
  totalSortieQty?: number;
  onNavigateToStock?: () => void;
  onNavigateToMachines?: () => void;
  onNavigateToPreventive?: () => void;
  onNavigateToCorrective?: (tab?: string) => void;
  onNavigateToSortie?: () => void;
}) {
  const { t } = useTranslation();
  const mouvements = useGmaoStore((s) => s.mouvements) ?? EMPTY_LIST;
  const correctiveInterventions = useGmaoStore((s) => s.correctiveInterventions) ?? EMPTY_LIST;
  const preventiveExecutions = useGmaoStore((s) => s.preventiveExecutions) ?? EMPTY_LIST;

  const sparklines = useMemo(
    () =>
      computeDashboardSparklines({
        mouvements,
        correctiveInterventions,
        preventiveExecutions,
        monthsCount: 6,
      }),
    [mouvements, correctiveInterventions, preventiveExecutions]
  );

  const normalStockRate = computeStockComplianceRate(stockKPIs);
  const machineAvailability =
    machineHealth.availabilityRate !== undefined
      ? machineHealth.availabilityRate
      : Number(machineHealth.total) > 0
      ? Math.round(((Number(machineHealth.enService) || 0) / Number(machineHealth.total)) * 100)
      : null;

  const totalAlerts = (Number(stockKPIs.ruptures) || 0) + (Number(stockKPIs.alertes) || 0);
  const showSoloMaintenanceKpis = Boolean(
    workspaceProjection && !workspaceProjection.showStockWidgets
  );

  if (showSoloMaintenanceKpis) {
    const pmComplianceRate = executiveMaintenanceSummary?.pmComplianceRate ?? null;
    const pmDoneCount = executiveMaintenanceSummary?.pmDoneCount ?? 0;
    const pmTotalCount = executiveMaintenanceSummary?.pmTotalCount ?? 0;
    const pmOverdueCount = executiveMaintenanceSummary?.pmOverdueCount ?? 0;
    const activeCorrectiveTotal = executiveMaintenanceSummary?.activeCorrectiveTotal ?? 0;
    const openDiCount = executiveMaintenanceSummary?.openDiCount ?? 0;
    const liveBtCount = executiveMaintenanceSummary?.liveBtCount ?? 0;
    const mttrDisplay = executiveMaintenanceSummary?.mttrDisplay ?? '—';

    return (
      <div data-testid="dashboard-solo-kpis">
        <GmaoKpiGrid id="dashboard-kpis-container" columns={4}>
          {/* 1. Active Fleet */}
          <GmaoKpiCard
            id="kpi-card-solo-fleet"
            title={t('dashboard.kpis.activeFleet')}
            value={machineHealth.total}
            unit={t('dashboard.kpis.equipmentUnit')}
            icon={Factory}
            color="emerald"
            valueColored={false}
            badges={
              <>
                <span className="text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/80 font-mono tabular-nums">
                  {machineHealth.enService} {t('dashboard.kpis.inService')}
                </span>
                <span>•</span>
                <span className="text-amber-700 font-bold bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200/80 font-mono tabular-nums">
                  {machineHealth.enMaintenance} {t('dashboard.kpis.inMaint')}
                </span>
              </>
            }
            footerLabel={t('dashboard.kpis.availability')}
            footerValue={
              machineAvailability === null
                ? '—'
                : `${formatRateDisplay(machineAvailability)} ${t('dashboard.kpis.availShort')}`
            }
            onClick={onNavigateToMachines}
          />

          {/* 2. Preventive Maintenance */}
          <GmaoKpiCard
            id="kpi-card-solo-preventive"
            title={t('dashboard.solo.kpiPmTitle')}
            value={formatRateDisplay(pmComplianceRate)}
            unit={t('dashboard.solo.kpiPmUnit')}
            icon={Calendar}
            color={pmOverdueCount > 0 ? 'rose' : 'indigo'}
            valueColored={pmOverdueCount > 0}
            pulseIcon={pmOverdueCount > 0}
            sparkline={sparklines.preventiveCountSeries}
            sparklineLabel={t('dashboard.sparklines.preventiveExecutions')}
            badges={
              <>
                <span className="text-slate-700 font-bold bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200/80 font-mono tabular-nums">
                  {pmDoneCount}/{pmTotalCount} {t('dashboard.execPulse.doneShort')}
                </span>
                <span
                  className={`font-bold px-1.5 py-0.5 rounded border font-mono tabular-nums ${
                    pmOverdueCount > 0
                      ? 'text-rose-800 bg-rose-100 border-rose-200/80'
                      : 'text-emerald-700 bg-emerald-50 border-emerald-200/80'
                  }`}
                >
                  {pmOverdueCount} {t('dashboard.execPulse.overdueShort')}
                </span>
              </>
            }
            footerLabel={t('dashboard.solo.kpiPmFooter')}
            footerValue={
              pmOverdueCount > 0 ? (
                <span className="text-rose-700">{pmOverdueCount} {t('dashboard.execPulse.overdueShort')}</span>
              ) : (
                <span className="text-emerald-700">OK</span>
              )
            }
            progressBarPercent={pmComplianceRate ?? undefined}
            onClick={onNavigateToPreventive}
          />

          {/* 3. Corrective Maintenance */}
          <GmaoKpiCard
            id="kpi-card-solo-corrective"
            title={t('dashboard.solo.kpiCmTitle')}
            value={activeCorrectiveTotal}
            unit={t('dashboard.solo.kpiCmUnit')}
            icon={Wrench}
            color={activeCorrectiveTotal > 0 ? 'amber' : 'emerald'}
            valueColored={true}
            pulseIcon={liveBtCount > 0}
            badges={
              <>
                <span className="text-amber-800 font-bold bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200/80 font-mono tabular-nums">
                  {t('dashboard.execPulse.openDiShort')} : {openDiCount}
                </span>
                <span className="text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/80 font-mono tabular-nums">
                  {liveBtCount} {t('dashboard.execPulse.liveBtShort')}
                </span>
              </>
            }
            footerLabel={t('dashboard.solo.kpiCmFooter')}
            footerValue={mttrDisplay}
            onClick={onNavigateToCorrective ? () => onNavigateToCorrective('corrective') : undefined}
          />

          {/* 4. External Repairs & PDR Flows */}
          <GmaoKpiCard
            id="kpi-card-solo-external"
            title={t('dashboard.solo.kpiExtTitle')}
            value={pendingExternalRepairsCount}
            unit={t('dashboard.solo.kpiExtUnit')}
            icon={Truck}
            color={overdueRepairsCount > 0 ? 'rose' : 'slate'}
            valueColored={overdueRepairsCount > 0}
            pulseIcon={overdueRepairsCount > 0}
            badges={
              <>
                <span
                  className={`font-bold px-1.5 py-0.5 rounded border font-mono tabular-nums ${
                    overdueRepairsCount > 0
                      ? 'text-rose-800 bg-rose-100 border-rose-200/80'
                      : 'text-slate-700 bg-slate-100 border-slate-200/80'
                  }`}
                >
                  {overdueRepairsCount} {t('dashboard.tech.overdue')}
                </span>
                <span className="text-slate-700 font-bold bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200/80 font-mono tabular-nums">
                  {totalSortieQty} {t('dashboard.kpis.piecesUnit')}
                </span>
              </>
            }
            footerLabel={t('dashboard.solo.kpiExtFooter')}
            footerValue={`${totalSortieQty} ${t('dashboard.kpis.piecesUnit')}`}
            onClick={onNavigateToSortie}
          />
        </GmaoKpiGrid>
      </div>
    );
  }

  return (
    <GmaoKpiGrid id="dashboard-kpis-container" columns={4}>
      {/* 1. Total Catalog Articles (Official Stock Cyan Icon) */}
      <GmaoKpiCard
        id="kpi-card-total-articles"
        title={t('dashboard.kpis.catalogArticles')}
        value={stockKPIs.totalArticles}
        unit={t('dashboard.kpis.refsUnit')}
        icon={Package}
        color="cyan"
        valueColored={false}
        badgePrefix={`${types.length} ${t('dashboard.kpis.categoriesCount')}`}
        badgeText={`${stockKPIs.ok} ${t('dashboard.kpis.normalItems')}`}
        footerLabel={t('dashboard.kpis.stockHealth')}
        footerValue={
          normalStockRate === null
            ? '—'
            : `${formatRateDisplay(normalStockRate)} ${t('dashboard.kpis.compliant')}`
        }
        onClick={onNavigateToStock}
      />

      {/* 2. Physical Stock Balance (Neutral Structural + Semantic Flow Deltas) */}
      <GmaoKpiCard
        id="kpi-card-stock-balance"
        title={t('dashboard.kpis.physicalStockUnits')}
        value={stockKPIs.totalStockActuel}
        unit={t('dashboard.kpis.piecesUnit')}
        icon={Boxes}
        color="slate"
        valueColored={false}
        sparkline={sparklines.sortiesCountSeries}
        sparklineLabel={t('dashboard.sparklines.monthlyIssues')}
        badges={
          <>
            <span className="text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/80 font-mono tabular-nums flex items-center gap-0.5">
              <TrendingUp className="w-3 h-3" />+{stockKPIs.totalEntrees}
            </span>
            <span className="text-rose-700 font-bold bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200/80 font-mono tabular-nums flex items-center gap-0.5">
              <TrendingDown className="w-3 h-3" />-{stockKPIs.totalSorties}
            </span>
          </>
        }
        footerLabel={t('dashboard.kpis.cumulativeFlows')}
        footerValue={`${t('dashboard.kpis.net')} : ${(Number(stockKPIs.totalEntrees) || 0) - (Number(stockKPIs.totalSorties) || 0)}`}
        onClick={onNavigateToStock}
      />

      {/* 3. Critical Alerts & Ruptures (Strictly Semantic Status) */}
      <GmaoKpiCard
        id="kpi-card-critical-alerts"
        title={t('dashboard.kpis.criticalThresholds')}
        value={totalAlerts}
        unit={t('dashboard.kpis.articlesUnit')}
        icon={totalAlerts > 0 ? AlertTriangle : CheckCircle2}
        color={totalAlerts > 0 ? 'rose' : 'emerald'}
        valueColored={true}
        pulseIcon={totalAlerts > 0}
        badges={
          <>
            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[10px] font-mono tabular-nums border border-rose-200/80">
              {stockKPIs.ruptures} {t('dashboard.kpis.ruptures')}
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px] font-mono tabular-nums border border-amber-200/80">
              {stockKPIs.alertes} {t('dashboard.kpis.alerts')}
            </span>
          </>
        }
        footerLabel={t('dashboard.kpis.restock')}
        footerValue={
          <span className="flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
            <span>{t('dashboard.kpis.handleAlerts')}</span>
            <ArrowUpRight className="w-3 h-3" />
          </span>
        }
        onClick={onNavigateToStock}
      />

      {/* 4. Machines & Asset Fleet (Official Parc Machines Emerald Icon + Calm Value) */}
      <GmaoKpiCard
        id="kpi-card-machines-fleet"
        title={t('dashboard.kpis.activeFleet')}
        value={machineHealth.total}
        unit={t('dashboard.kpis.equipmentUnit')}
        icon={Factory}
        color="emerald"
        valueColored={false}
        sparkline={sparklines.preventiveShareSeries}
        sparklineLabel={t('dashboard.sparklines.preventiveShare')}
        badges={
          <>
            <span className="text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/80 font-mono tabular-nums">
              {machineHealth.enService} {t('dashboard.kpis.inService')}
            </span>
            <span>•</span>
            <span className="text-amber-700 font-bold bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200/80 font-mono tabular-nums">
              {machineHealth.enMaintenance} {t('dashboard.kpis.inMaint')}
            </span>
          </>
        }
        footerLabel={t('dashboard.kpis.availability')}
        footerValue={
          machineAvailability === null
            ? '—'
            : `${formatRateDisplay(machineAvailability)} ${t('dashboard.kpis.availShort')}`
        }
        onClick={onNavigateToMachines}
      />
    </GmaoKpiGrid>
  );
});

export default DashboardKPIs;

