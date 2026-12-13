import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Factory,
  FileSpreadsheet,
  LayoutDashboard,
  Network,
  ShieldCheck,
  ShoppingCart,
  User,
  Warehouse,
  Wrench,
  Zap,
} from 'lucide-react';
import CircuitBrainIcon from '../../../components/common/icons/CircuitBrainIcon';
import PageHeaderIcon from '../../../components/common/PageHeaderIcon';
import FormulasModalButton from '../../../components/common/FormulasModalButton';
import Action3DButton from '../../../components/common/Action3DButton';
import SortieEntreeIcon from '../../../components/common/SortieEntreeIcon';
import type { DashboardWorkspaceProjection } from '../../../../core/domain/DashboardEngine';

export interface DashboardHeaderBannerProps {
  t: (key: string) => string;
  isTechUser: boolean;
  isStoreManager: boolean;
  isOperatorRole: boolean;
  isViewerRole: boolean;
  techBadgeLabel: string;
  workspaceProjection?: DashboardWorkspaceProjection;
  canManageSettings: boolean;
  canCreateMovement: boolean;
  canExportData: boolean;
  canAccessPreventiveTab: boolean;
  canAccessCorrectiveTab: boolean;
  canAccessCorrectiveDiTab: boolean;
  canAccessSortieTab: boolean;
  canAccessNexusTab?: boolean;
  onToggleOnboarding: () => void;
  onOpenFormulas: () => void;
  onOpenNewOrder: () => void;
  onNavigateToPreventive?: () => void;
  onNavigateToCorrective?: (tab?: string) => void;
  onNavigateToNexus?: () => void;
  onNavigateToSortie?: () => void;
  onExportExcel?: () => void;
}

export function DashboardHeaderBanner({
  t,
  isTechUser,
  isStoreManager,
  isOperatorRole,
  isViewerRole,
  techBadgeLabel,
  workspaceProjection,
  canManageSettings,
  canCreateMovement,
  canExportData,
  canAccessPreventiveTab,
  canAccessCorrectiveTab,
  canAccessCorrectiveDiTab,
  canAccessSortieTab,
  canAccessNexusTab = false,
  onToggleOnboarding,
  onOpenFormulas,
  onOpenNewOrder,
  onNavigateToPreventive,
  onNavigateToCorrective,
  onNavigateToNexus,
  onNavigateToSortie,
  onExportExcel,
}: DashboardHeaderBannerProps) {
  const isSoloExpert = Boolean(workspaceProjection?.isSoloExpert);
  const showPurchaseOrders = workspaceProjection ? workspaceProjection.showPurchaseOrders : true;
  const showExcelFormulas = workspaceProjection ? workspaceProjection.showExcelFormulasButton : true;

  return (
    <div className="bg-white dark:bg-slate-900/95 p-5 md:p-6 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative overflow-hidden group/header">
      <div className="absolute -top-12 -right-12 w-48 h-48 bg-blue-500/5 dark:bg-blue-400/10 rounded-full blur-2xl pointer-events-none group-hover/header:bg-blue-500/10 transition-colors duration-500" />

      <div className="min-w-0 flex-1 flex items-start sm:items-center gap-3.5 relative">
        <PageHeaderIcon
          icon={LayoutDashboard}
          colorClass="text-blue-600 dark:text-blue-400"
          fillClass="fill-blue-500/15"
        />

        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl md:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
              {isTechUser
                ? t('dashboard.header.techTitle')
                : isStoreManager
                ? t('dashboard.header.storeTitle')
                : isOperatorRole
                ? t('dashboard.header.operatorTitle')
                : isViewerRole
                ? t('dashboard.header.viewerTitle')
                : t('dashboard.header.adminTitle')}
            </h1>
            {isTechUser ? (
              <span
                data-testid="tech-dashboard-badge"
                className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700/70 flex items-center gap-1.5 shadow-2xs font-mono"
              >
                <User className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>{t('dashboard.header.techBadgePrefix')} · {techBadgeLabel}</span>
              </span>
            ) : isStoreManager ? (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-teal-100/90 dark:bg-teal-950/70 text-teal-900 dark:text-teal-200 border border-teal-300 dark:border-teal-700/70 flex items-center gap-1 shadow-2xs font-mono">
                <Warehouse className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                <span>{t('dashboard.header.storeBadge')}</span>
              </span>
            ) : isOperatorRole ? (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100/90 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/70 flex items-center gap-1 shadow-2xs font-mono">
                <Factory className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                <span>{t('dashboard.header.operatorBadge')}</span>
              </span>
            ) : isViewerRole ? (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 flex items-center gap-1 shadow-2xs font-mono">
                <BookOpen className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
                <span>{t('dashboard.header.viewerBadge')}</span>
              </span>
            ) : isSoloExpert ? (
              <span
                data-testid="dashboard-solo-badge"
                className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-cyan-100/90 dark:bg-cyan-950/70 text-cyan-950 dark:text-cyan-200 border border-cyan-300 dark:border-cyan-700/70 flex items-center gap-1 shadow-2xs font-mono"
              >
                <Zap className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400" />
                <span>{t('dashboard.header.soloBadge')}</span>
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200/80 dark:border-emerald-800/70 flex items-center gap-1 shadow-2xs">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{t('dashboard.header.twinBadge')}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 font-mono pl-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
              <span>{t('dashboard.header.offlineBadge')}</span>
            </span>
            {!isTechUser && canManageSettings && (
              <button
                type="button"
                onClick={onToggleOnboarding}
                data-testid="c4-open-onboarding-btn"
                className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-slate-50 dark:bg-slate-800/90 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 font-mono transition cursor-pointer inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <CircuitBrainIcon className="w-3.5 h-3.5 text-accent-main" strokeWidth={2} />
                <span>{t('dashboard.header.factoryWizardBtn')}</span>
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-3xl leading-relaxed">
            {isTechUser
              ? t('dashboard.header.techSubtitle')
              : isStoreManager
              ? t('dashboard.header.storeSubtitle')
              : isOperatorRole
              ? t('dashboard.header.operatorSubtitle')
              : isViewerRole
              ? t('dashboard.header.viewerSubtitle')
              : isSoloExpert
              ? t('dashboard.header.soloSubtitle')
              : t('dashboard.header.adminSubtitle')}
          </p>
        </div>
      </div>

      {/* Action Buttons — 3D Circular Archetype */}
      <div className="flex items-center gap-2.5 shrink-0 relative self-end md:self-auto">
        {isOperatorRole && canAccessCorrectiveDiTab && onNavigateToCorrective && (
          <button
            type="button"
            onClick={() => onNavigateToCorrective('corrective_di')}
            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-2xs transition flex items-center gap-1.5 cursor-pointer active:scale-95"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{t('dashboard.header.reportBreakdownBtn')}</span>
          </button>
        )}

        {!isTechUser && (
          <>
            {showExcelFormulas && (
              <FormulasModalButton
                onClick={onOpenFormulas}
                title={t('dashboard.header.formulasTitle')}
              />
            )}
            {canCreateMovement && showPurchaseOrders && (
              <Action3DButton
                variant="circle"
                color="amber"
                icon={ShoppingCart}
                showAddBadge={true}
                onClick={onOpenNewOrder}
                title={t('dashboard.header.newOrderTitle')}
                ariaLabel={t('dashboard.header.newOrderAria')}
              />
            )}
            {isSoloExpert && canAccessPreventiveTab && onNavigateToPreventive && (
              <Action3DButton
                variant="circle"
                color="indigo"
                icon={Calendar}
                onClick={onNavigateToPreventive}
                title={t('dashboard.header.myPreventiveTasksTitle')}
                ariaLabel={t('dashboard.header.myPreventiveTasksAria')}
              />
            )}
            {isSoloExpert && canAccessNexusTab && onNavigateToNexus && (
              <Action3DButton
                variant="circle"
                color="blue"
                icon={Network}
                onClick={onNavigateToNexus}
                title={t('dashboard.header.nexusBrainTitle')}
                ariaLabel={t('dashboard.header.nexusBrainAria')}
              />
            )}
          </>
        )}

        {isTechUser && canAccessPreventiveTab && onNavigateToPreventive && (
          <Action3DButton
            variant="circle"
            color="indigo"
            icon={Calendar}
            onClick={onNavigateToPreventive}
            title={t('dashboard.header.myPreventiveTasksTitle')}
            ariaLabel={t('dashboard.header.myPreventiveTasksAria')}
          />
        )}

        {canAccessCorrectiveTab && onNavigateToCorrective && (
          <Action3DButton
            variant="circle"
            color="amber"
            icon={Wrench}
            onClick={() => onNavigateToCorrective('corrective')}
            title={t('dashboard.header.correctiveNexusTitle')}
            ariaLabel={t('dashboard.header.correctiveNexusAria')}
          />
        )}

        {canAccessSortieTab && onNavigateToSortie && (
          <Action3DButton
            variant="circle"
            color="teal"
            icon={SortieEntreeIcon}
            onClick={onNavigateToSortie}
            title={t('dashboard.header.quickMovementTitle')}
            ariaLabel={t('dashboard.header.quickMovementAria')}
          />
        )}

        {!isTechUser && canExportData && onExportExcel && (
          <Action3DButton
            variant="circle"
            color="emerald"
            icon={FileSpreadsheet}
            onClick={onExportExcel}
            title={t('dashboard.header.exportExcelTitle')}
            ariaLabel={t('dashboard.header.exportExcelAria')}
          />
        )}
      </div>
    </div>
  );
}
