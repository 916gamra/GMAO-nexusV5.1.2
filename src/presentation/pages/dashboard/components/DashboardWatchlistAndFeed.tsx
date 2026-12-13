import { memo } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Plus,
  ShoppingCart,
  Wrench,
  XCircle,
} from 'lucide-react';
import Action3DButton from '../../../components/common/Action3DButton';
import SortieEntreeIcon from '../../../components/common/SortieEntreeIcon';
import TableSkeletonRows from '../../../components/common/TableSkeletonRows';
import type {
  DashboardFieldActivityItem,
  DashboardFieldPriorities,
  DashboardWorkspaceProjection,
} from '../../../../core/domain/DashboardEngine';

type AnyRecord = Record<string, any>;
const EMPTY_FIELD_ACTIVITIES: DashboardFieldActivityItem[] = [];

export interface DashboardWatchlistAndFeedProps {
  t: (key: string) => string;
  workspaceProjection?: DashboardWorkspaceProjection;
  fieldPriorities?: DashboardFieldPriorities;
  recentFieldActivities?: DashboardFieldActivityItem[];
  alertAndRuptureItems: AnyRecord[];
  isWatchlistReady: boolean;
  mouvements: AnyRecord[];
  stockItems: AnyRecord[];
  /** Optional O(1) stock lookup map (normalized lowercase ref -> article) */
  stockByRefMap?: Map<string, AnyRecord>;
  isReadOnlyUser: boolean;
  canCreateMovement: boolean;
  canAccessStockTab: boolean;
  canAccessSortieTab: boolean;
  canAccessPreventiveTab?: boolean;
  canAccessCorrectiveTab?: boolean;
  onNavigateToStock?: () => void;
  onNavigateToSortie?: () => void;
  onNavigateToPreventive?: () => void;
  onNavigateToCorrective?: (tab?: string) => void;
  onOpenOrderForArticle: (article: AnyRecord) => void;
  onQuickSortie?: (article: AnyRecord) => void;
}

export const DashboardWatchlistAndFeed = memo(function DashboardWatchlistAndFeed({
  t,
  workspaceProjection,
  fieldPriorities,
  recentFieldActivities = EMPTY_FIELD_ACTIVITIES,
  alertAndRuptureItems,
  isWatchlistReady,
  mouvements,
  stockItems,
  stockByRefMap,
  isReadOnlyUser,
  canCreateMovement,
  canAccessStockTab,
  canAccessSortieTab,
  canAccessPreventiveTab = false,
  canAccessCorrectiveTab = false,
  onNavigateToStock,
  onNavigateToSortie,
  onNavigateToPreventive,
  onNavigateToCorrective,
  onOpenOrderForArticle,
  onQuickSortie,
}: DashboardWatchlistAndFeedProps) {
  const showSoloFieldPriorities = Boolean(
    workspaceProjection && !workspaceProjection.showStockWidgets
  );

  if (showSoloFieldPriorities) {
    const urgentPm = fieldPriorities?.urgentPreventiveTasks ?? [];
    const activeWos = fieldPriorities?.activeCorrectiveWOs ?? [];
    const totalUrgent = fieldPriorities?.totalUrgentCount ?? 0;

    return (
      <div
        data-testid="dashboard-solo-priorities"
        className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch"
      >
        {/* Left: Priorités Terrain du Jour (Preventive + Corrective) */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 gap-2 flex-wrap">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
                  <Calendar className="w-4 h-4 text-slate-600" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 tracking-tight">
                    {t('dashboard.solo.prioritiesTitle')} ({totalUrgent})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {t('dashboard.solo.prioritiesSubtitle')}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {canAccessPreventiveTab && onNavigateToPreventive && (
                  <button
                    type="button"
                    onClick={onNavigateToPreventive}
                    className="text-xs font-bold text-accent-main hover-accent-link inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>{t('dashboard.quickNav.preventiveTitle')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Sub-column 1: Urgent Preventive */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-500" />
                    <span>{t('dashboard.solo.pmUrgentCol')}</span>
                  </span>
                  <span className="font-mono px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800">
                    {urgentPm.length}
                  </span>
                </div>

                {urgentPm.length > 0 ? (
                  <div className="space-y-2">
                    {urgentPm.map((pm) => (
                      <div
                        key={`solo-pm-${pm.id}`}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs transition ${
                          pm.isOverdue
                            ? 'bg-rose-50/50 border-rose-200/90 hover:border-rose-300'
                            : 'bg-slate-50/80 border-slate-200/80 hover-accent-border'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-bold text-[11px] text-slate-900 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                              {pm.machineCode}
                            </span>
                            <span
                              className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full border ${
                                pm.isOverdue
                                  ? 'bg-rose-100 text-rose-800 border-rose-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {pm.isOverdue ? t('dashboard.solo.overdueTag') : t('dashboard.solo.plannedTag')}
                            </span>
                          </div>
                          <div className="font-semibold text-slate-800 truncate">{pm.label}</div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            {pm.dueDate || '—'}{pm.frequence ? ` · ${pm.frequence}` : ''}
                          </div>
                        </div>

                        {canAccessPreventiveTab && onNavigateToPreventive && (
                          <button
                            type="button"
                            onClick={onNavigateToPreventive}
                            className="px-2.5 py-1.5 rounded-lg btn-primary-accent text-[11px] font-bold shadow-2xs transition shrink-0 cursor-pointer"
                          >
                            {t('dashboard.solo.executeBtn')}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-5 rounded-xl bg-slate-50/70 border border-slate-200/80 text-center text-xs text-slate-500 flex flex-col items-center gap-1.5">
                    <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                    <span>{t('dashboard.solo.allClearPm')}</span>
                  </div>
                )}
              </div>

              {/* Sub-column 2: Active Corrective */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 text-slate-500" />
                    <span>{t('dashboard.solo.cmActiveCol')}</span>
                  </span>
                  <span className="font-mono px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800">
                    {activeWos.length}
                  </span>
                </div>

                {activeWos.length > 0 ? (
                  <div className="space-y-2">
                    {activeWos.map((wo) => (
                      <div
                        key={`solo-wo-${wo.id}`}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs transition ${
                          wo.isLive
                            ? 'bg-emerald-50/50 border-emerald-200/90 hover:border-emerald-300'
                            : 'bg-slate-50/80 border-slate-200/80 hover-accent-border'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-bold text-[11px] text-slate-900 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                              {wo.machineCode}
                            </span>
                            <span
                              className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full border ${
                                wo.isLive
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                  : wo.isOpenDi
                                  ? 'bg-rose-100 text-rose-800 border-rose-200'
                                  : 'bg-amber-100 text-amber-800 border-amber-200'
                              }`}
                            >
                              {wo.isLive ? 'LIVE' : wo.isOpenDi ? 'DI' : wo.statut}
                            </span>
                          </div>
                          <div className="font-semibold text-slate-800 truncate">{wo.title}</div>
                          {wo.numBt && (
                            <div className="text-[10px] text-slate-500 font-mono">{wo.numBt}</div>
                          )}
                        </div>

                        {canAccessCorrectiveTab && onNavigateToCorrective && (
                          <button
                            type="button"
                            onClick={() =>
                              onNavigateToCorrective(
                                wo.isLive
                                  ? 'corrective_live'
                                  : wo.isOpenDi
                                  ? 'corrective_di'
                                  : 'corrective_bt'
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg btn-primary-accent text-[11px] font-bold shadow-2xs transition shrink-0 cursor-pointer"
                          >
                            {t('dashboard.solo.openBtBtn')}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-5 rounded-xl bg-slate-50/70 border border-slate-200/80 text-center text-xs text-slate-500 flex flex-col items-center gap-1.5">
                    <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                    <span>{t('dashboard.solo.allClearCm')}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Unified Recent Field Activity */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
                  <Activity className="w-4 h-4 text-slate-700" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 tracking-tight">
                    {t('dashboard.solo.recentFieldTitle')}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {t('dashboard.solo.recentFieldSubtitle')}
                  </p>
                </div>
              </div>
              {!isReadOnlyUser && canAccessSortieTab && onNavigateToSortie && (
                <button
                  type="button"
                  onClick={onNavigateToSortie}
                  className="text-xs font-bold text-accent-main hover-accent-link inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('dashboard.watchlist.issueBtn')}</span>
                </button>
              )}
            </div>

            {recentFieldActivities.length > 0 ? (
              <div className="space-y-2">
                {recentFieldActivities.map((item) => {
                  const badgeClass =
                    item.kind === 'PREVENTIVE'
                      ? 'bg-slate-100 text-slate-700 border-slate-200'
                      : item.kind === 'CORRECTIVE'
                      ? item.isPositive
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                        : 'bg-amber-100 text-amber-900 border-amber-200'
                      : item.isPositive
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                      : 'bg-rose-100 text-rose-800 border-rose-200';

                  return (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 flex items-center justify-between gap-2 text-xs hover:border-slate-300 transition"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-900 text-[11px]">
                            {item.code}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">{item.date}</span>
                        </div>
                        <div className="text-[11px] text-slate-700 truncate font-medium">
                          {item.title}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono truncate">
                          {item.meta}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full font-mono border shrink-0 ${badgeClass}`}
                      >
                        {item.badgeText}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-slate-400 text-center py-8 bg-slate-50/60 rounded-xl border border-slate-100">
                {t('dashboard.solo.noRecentField')}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const hiddenCriticalCount = Math.max(0, alertAndRuptureItems.length - 8);
  const showWatchlistSkeleton = !isWatchlistReady && alertAndRuptureItems.length === 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
      {/* Watchlist Ruptures & Alertes */}
      <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between space-y-4">
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                  alertAndRuptureItems.length > 0
                    ? 'bg-rose-50 border-rose-200/80'
                    : 'bg-slate-100 border-slate-200/80'
                }`}
              >
                <AlertTriangle
                  className={`w-4 h-4 ${
                    alertAndRuptureItems.length > 0 ? 'text-rose-600' : 'text-slate-600'
                  }`}
                />
              </div>
              <div className="min-w-0">
                <h3 className="font-extrabold text-sm text-slate-900 tracking-tight truncate">
                  {t('dashboard.watchlist.title')} (<span className="font-mono tabular-nums">{alertAndRuptureItems.length}</span>)
                </h3>
                <p className="text-[11px] text-slate-500 truncate">
                  {t('dashboard.watchlist.subtitle')}
                </p>
              </div>
            </div>

            {canAccessStockTab && onNavigateToStock && (
              <button
                type="button"
                onClick={onNavigateToStock}
                className="text-xs font-bold text-accent-main hover-accent-link inline-flex items-center gap-1 cursor-pointer shrink-0 rounded-lg px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <span>{t('dashboard.watchlist.viewAllStock')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="overflow-x-auto border border-slate-200/80 rounded-xl shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 text-[10.5px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th scope="col" className="py-2.5 px-3.5">{t('dashboard.watchlist.colRef')}</th>
                  <th scope="col" className="py-2.5 px-3.5">{t('dashboard.watchlist.colDesignation')}</th>
                  <th scope="col" className="py-2.5 px-2 text-right">{t('dashboard.watchlist.colCurrentStock')}</th>
                  <th scope="col" className="py-2.5 px-2 text-right">{t('dashboard.watchlist.colThreshold')}</th>
                  <th scope="col" className="py-2.5 px-3 text-center">{t('dashboard.watchlist.colState')}</th>
                  <th scope="col" className="py-2.5 px-3">{t('dashboard.watchlist.colLocation')}</th>
                  <th scope="col" className="py-2.5 px-3 text-center">{t('dashboard.watchlist.colQuickActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {showWatchlistSkeleton ? (
                  <TableSkeletonRows cols={7} rows={6} />
                ) : alertAndRuptureItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-1.5">
                        <CheckCircle2 className="w-8 h-8 text-emerald-500" />
                        <span className="font-semibold text-slate-700">{t('dashboard.watchlist.emptyTitle')}</span>
                        <span className="text-xs text-slate-500">{t('dashboard.watchlist.emptySubtitle')}</span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  alertAndRuptureItems.slice(0, 8).map((item, idx) => (
                    <tr key={`alert-item-${item.id ?? ''}-${item.ref ?? ''}-${idx}`} className="hover:bg-slate-50/80 transition">
                      <td className="py-2.5 px-3.5 font-mono font-bold text-slate-900">{item.ref}</td>
                      <td className="py-2.5 px-3.5 font-medium text-slate-800">{item.designation}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-black text-rose-600">
                        {item.stockActuel}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-500">{item.seuil}</td>
                      <td className="py-2.5 px-3 text-center">
                        {item.alerte === 'RUPTURE' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 shadow-2xs">
                            <XCircle className="w-3 h-3" />
                            <span>{t('dashboard.watchlist.ruptureBadge')}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200 shadow-2xs">
                            <AlertTriangle className="w-3 h-3" />
                            <span>{t('dashboard.watchlist.alertBadge')}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">{item.emplacement}</td>
                      <td className="py-2.5 px-3 text-center">
                        {canCreateMovement || (!isReadOnlyUser && canAccessSortieTab && onQuickSortie) ? (
                          <div className="flex items-center justify-center gap-1.5">
                            {canCreateMovement && (
                              <Action3DButton
                                icon={ShoppingCart}
                                showAddBadge={true}
                                variant="circle"
                                color="neutral"
                                title={t('dashboard.watchlist.orderRestockTitle')}
                                ariaLabel={`${t('dashboard.watchlist.orderRestockTitle')} ${item.ref}`}
                                onClick={() => onOpenOrderForArticle(item)}
                              />
                            )}
                            {!isReadOnlyUser && canAccessSortieTab && onQuickSortie && (
                              <button
                                type="button"
                                onClick={() => onQuickSortie(item)}
                                className="px-2.5 py-1 rounded-lg btn-subtle-accent text-[11px] font-bold shadow-2xs transition cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                                title={t('dashboard.watchlist.quickIssueTitle')}
                              >
                                {t('dashboard.watchlist.issueBtn')}
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10px] font-mono text-slate-400">{t('dashboard.watchlist.readOnlyLabel')}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {hiddenCriticalCount > 0 && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs">
              <span className="font-mono tabular-nums font-bold text-amber-900">
                {t('dashboard.watchlist.moreCriticalItems').replace('{{count}}', String(hiddenCriticalCount))}
              </span>
              {canAccessStockTab && onNavigateToStock && (
                <button
                  type="button"
                  onClick={onNavigateToStock}
                  className="font-bold text-amber-900 hover:underline inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50 rounded px-1"
                >
                  <span>{t('dashboard.watchlist.viewAllStock')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Live Flux Feed */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between space-y-4">
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
                <SortieEntreeIcon className="w-4 h-4 text-slate-700" strokeWidth={2.25} />
              </div>
              <div className="min-w-0">
                <h3 className="font-extrabold text-sm text-slate-900 tracking-tight truncate">{t('dashboard.watchlist.recentMovementsTitle')}</h3>
                <p className="text-[11px] text-slate-500 truncate">{t('dashboard.watchlist.recentMovementsSubtitle')}</p>
              </div>
            </div>
            {!isReadOnlyUser && canAccessSortieTab && onNavigateToSortie && (
              <button
                type="button"
                onClick={onNavigateToSortie}
                className="text-xs font-bold text-accent-main hover-accent-link inline-flex items-center gap-1 cursor-pointer shrink-0 rounded-lg px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('dashboard.watchlist.issueBtn')}</span>
              </button>
            )}
          </div>

          {mouvements.length > 0 ? (
            <div className="space-y-2">
              {mouvements.slice(0, 6).map((m, idx) => {
                const refKey = String(m.ref || '').trim().toLowerCase();
                const art =
                  (stockByRefMap ? stockByRefMap.get(refKey) : undefined) ??
                  stockItems.find((s) => String(s.ref || '').trim().toLowerCase() === refKey);
                const isSortie = String(m.type || '').toLowerCase().includes('sort');

                return (
                  <div
                    key={`feed-mvt-${m.id ?? ''}-${m.code_bon ?? ''}-${idx}`}
                    className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 flex items-center justify-between gap-3 text-xs hover-accent-border transition"
                  >
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.2 rounded-full font-mono ${
                            isSortie
                              ? 'bg-rose-100 text-rose-800 border border-rose-200'
                              : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          }`}
                        >
                          {m.type}
                        </span>
                        <span className="font-mono font-bold text-slate-900 truncate">{m.ref}</span>
                      </div>
                      <div className="text-[11px] text-slate-600 truncate font-medium">
                        {art ? art.designation : m.designation || 'Article'}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono truncate">
                        {m.code_bon || 'Bon'} • {m.date} • {m.technicien || 'Tech'}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums font-black text-sm shrink-0">
                      {isSortie ? (
                        <span className="text-rose-600">-{m.quantite}</span>
                      ) : (
                        <span className="text-emerald-600">+{m.quantite}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-slate-400 text-center py-8 bg-slate-50/60 rounded-xl border border-slate-100">
              {t('dashboard.watchlist.noRecentMovements')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
