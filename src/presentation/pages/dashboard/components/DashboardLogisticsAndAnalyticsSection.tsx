import Action3DButton from '../../../components/common/Action3DButton';
import SortieEntreeIcon from '../../../components/common/SortieEntreeIcon';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Factory,
  Inbox,
  Package,
  Plus,
  ShoppingCart,
  Trash2,
  TrendingDown,
  Truck,
  Wrench,
  Zap,
} from 'lucide-react';

import type { DashboardWorkspaceProjection } from '../../../../core/domain/DashboardEngine';

export interface DashboardLogisticsAndAnalyticsSectionProps {
  t: (key: string) => string;
  workspaceProjection?: DashboardWorkspaceProjection;
  isOperatorRole: boolean;
  isReadOnlyUser: boolean;
  canCreateMovement: boolean;
  canEditMovement: boolean;
  canDeleteMovement: boolean;
  canAccessSortieTab: boolean;
  canAccessStockTab: boolean;
  canAccessMachinesTab: boolean;
  allOrders: any[];
  pendingOrders: any[];
  completedOrders: any[];
  displayedOrders: any[];
  orderFilterTab: string;
  setOrderFilterTab: (tab: string) => void;
  stockItems: any[];
  handleOpenNewOrder: () => void;
  handleValidateReception: (cmd: any) => void;
  onDeleteMouvement?: (id: any) => void;
  pendingExternalRepairs: any[];
  overdueRepairs: any[];
  todayStr: string;
  onNavigateToSortie?: () => void;
  onNavigateToStock?: () => void;
  onNavigateToMachines?: () => void;
  mouvements: any[];
  actionStats: {
    counts: Record<string, number>;
    totalActions: number;
    hasActivity?: boolean;
    totalSortieQty: number;
    totalEntreeQty: number;
  };
  topConsumedArticles: Array<{
    ref: string;
    designation: string;
    qty: number;
    stockActuel: number;
    alerte: string;
  }>;
  machineHealth: {
    enService: number;
    enMaintenance: number;
    arret: number;
    total: number;
    topMachines: Array<{
      id: string;
      designation: string;
      zone: string;
      count: number;
    }>;
  };
}

export function DashboardLogisticsAndAnalyticsSection({
  t,
  workspaceProjection,
  isOperatorRole,
  isReadOnlyUser,
  canCreateMovement,
  canEditMovement,
  canDeleteMovement,
  canAccessSortieTab,
  canAccessStockTab,
  canAccessMachinesTab,
  allOrders,
  pendingOrders,
  completedOrders,
  displayedOrders,
  orderFilterTab,
  setOrderFilterTab,
  stockItems,
  handleOpenNewOrder,
  handleValidateReception,
  onDeleteMouvement,
  pendingExternalRepairs,
  overdueRepairs,
  todayStr,
  onNavigateToSortie,
  onNavigateToStock,
  onNavigateToMachines,
  mouvements: _mouvements,
  actionStats,
  topConsumedArticles,
  machineHealth,
}: DashboardLogisticsAndAnalyticsSectionProps) {
  const showPurchaseOrders = workspaceProjection?.showPurchaseOrders ?? true;
  const showStockWidgets = workspaceProjection?.showStockWidgets ?? true;
  const pct = (value: number) =>
    actionStats.totalActions > 0 ? Math.round((value / actionStats.totalActions) * 100) : 0;
  const analyticsRows = [
    {
      key: 'CORRECTIVE',
      dotClass: 'bg-rose-500',
      labelClass: 'text-rose-700 dark:text-rose-400',
      barClass: 'bg-rose-500',
      label: t('dashboard.analytics.correctiveLabel'),
      count: actionStats.counts.CORRECTIVE,
      visible: true,
    },
    {
      key: 'PREVENTIVE',
      dotClass: 'bg-blue-500',
      labelClass: 'text-blue-700 dark:text-blue-400',
      barClass: 'bg-blue-500',
      label: t('dashboard.analytics.preventiveLabel'),
      count: actionStats.counts.PREVENTIVE,
      visible: true,
    },
    {
      key: 'USAGE',
      dotClass: 'bg-purple-500',
      labelClass: 'text-purple-700 dark:text-purple-400',
      barClass: 'bg-purple-500',
      label: t('dashboard.analytics.usageLabel'),
      count: actionStats.counts.USAGE,
      visible: true,
    },
    {
      key: 'AMELIORATIVE',
      dotClass: 'bg-amber-500',
      labelClass: 'text-amber-700 dark:text-amber-400',
      barClass: 'bg-amber-500',
      label: t('dashboard.analytics.ameliorativeLabel'),
      count: actionStats.counts.AMELIORATIVE,
      visible: true,
    },
    {
      key: 'REAPPRO',
      dotClass: 'bg-emerald-500',
      labelClass: 'text-emerald-700 dark:text-emerald-400',
      barClass: 'bg-emerald-500',
      label: t('dashboard.analytics.reapproLabel'),
      count: actionStats.counts.REAPPRO,
      visible: showStockWidgets,
    },
  ];

  return (
    <>
      {/* 5. Side-by-Side Logistics Hub: Commandes & Réappro (Left) + Réparations Externes (Right) — Hidden for OPERATEUR (DB-11) */}
      {!isOperatorRole && (
        <div
          className={`grid grid-cols-1 ${
            showPurchaseOrders ? 'lg:grid-cols-2' : 'lg:grid-cols-1'
          } gap-5 items-stretch`}
        >
          {/* Left Column: Suivi des Commandes & Réapprovisionnements */}
          {showPurchaseOrders && (
          <div className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xs p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="border-b border-slate-100 dark:border-slate-800 pb-3.5 space-y-3">
                <div className="flex items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/70 flex items-center justify-center shrink-0">
                      <ShoppingCart className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 tracking-tight">
                          {t('dashboard.logistics.ordersTitle')}
                        </h2>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums font-extrabold bg-amber-100/90 dark:bg-amber-950/70 text-amber-950 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/70">
                          {pendingOrders.length} {t('dashboard.logistics.pendingBadge')}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {canEditMovement ? (
                          <>
                            {t('dashboard.logistics.clickToValidatePrefix')}{' '}
                            <b className="text-emerald-700 dark:text-emerald-400">&quot;{t('dashboard.logistics.validateReceiptBtn')}&quot;</b>
                          </>
                        ) : (
                          t('dashboard.logistics.ordersReadOnlyHint')
                        )}
                      </p>
                    </div>
                  </div>

                  {canCreateMovement && (
                    <Action3DButton
                      icon={ShoppingCart}
                      showAddBadge={true}
                      variant="circle"
                      color="amber"
                      title={t('dashboard.logistics.createPurchaseOrderBtn')}
                      ariaLabel={t('dashboard.logistics.createPurchaseOrderBtn')}
                      onClick={handleOpenNewOrder}
                    />
                  )}
                </div>

                {/* Filter Tabs Bar */}
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div
                    role="tablist"
                    aria-label={t('dashboard.logistics.ordersTitle')}
                    className="inline-flex p-0.5 bg-slate-100/90 dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700 text-[11px] font-medium"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={orderFilterTab === 'ALL'}
                      onClick={() => setOrderFilterTab('ALL')}
                      className={`px-2.5 py-1 rounded-lg transition cursor-pointer font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${
                        orderFilterTab === 'ALL'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-bold shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {t('dashboard.logistics.tabAll')} ({allOrders.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={orderFilterTab === 'PENDING'}
                      onClick={() => setOrderFilterTab('PENDING')}
                      className={`px-2.5 py-1 rounded-lg transition cursor-pointer font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${
                        orderFilterTab === 'PENDING'
                          ? 'bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-300 font-bold shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {t('dashboard.logistics.tabPending')} ({pendingOrders.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={orderFilterTab === 'RECEIVED'}
                      onClick={() => setOrderFilterTab('RECEIVED')}
                      className={`px-2.5 py-1 rounded-lg transition cursor-pointer font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${
                        orderFilterTab === 'RECEIVED'
                          ? 'bg-white dark:bg-slate-900 text-emerald-900 dark:text-emerald-300 font-bold shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {t('dashboard.logistics.tabReceived')} ({completedOrders.length})
                    </button>
                  </div>

                  <div className="text-[10.5px] text-slate-400 dark:text-slate-500 font-mono tabular-nums">
                    {displayedOrders.length} {t('dashboard.logistics.ordersCountUnit')}
                  </div>
                </div>
              </div>

              {/* Order Cards Grid */}
              {displayedOrders.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
                  {displayedOrders.map((cmd, idx) => {
                    const art = stockItems.find(
                      (s) => String(s.ref).toLowerCase() === String(cmd.ref).toLowerCase()
                    );
                    const isReceived =
                      Array.isArray(cmd.tags) && cmd.tags.includes('#RECEPTION_VALIDE');

                    return (
                      <div
                        key={`dash-cmd-${cmd.id ?? ''}-${cmd.ref ?? ''}-${idx}`}
                        className={`p-3.5 rounded-xl border transition-all relative flex flex-col justify-between space-y-2.5 ${
                          isReceived
                            ? 'bg-emerald-50/30 dark:bg-emerald-950/20 border-emerald-200/90 dark:border-emerald-800/60'
                            : 'bg-slate-50/60 dark:bg-slate-800/60 border-slate-200/90 dark:border-slate-700/80 hover:border-amber-300 dark:hover:border-amber-700'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1 flex-wrap min-w-0">
                              <span className="font-mono font-extrabold text-[11px] text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                                {cmd.ref}
                              </span>
                              <span className="text-[10px] font-bold text-amber-950 dark:text-amber-200 bg-amber-100/90 dark:bg-amber-950/70 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800/70 font-mono">
                                {cmd.code_bon || 'CMD'}
                              </span>
                            </div>

                            {isReceived ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/70 shrink-0">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                <span>{t('dashboard.logistics.receivedBadge')}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-950 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/70 shrink-0">
                                <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                                <span>{t('dashboard.logistics.waitingBadge')}</span>
                              </span>
                            )}
                          </div>

                          <div>
                            <div className="font-bold text-xs text-slate-900 dark:text-slate-100 line-clamp-1">
                              {art ? art.designation : cmd.designation || 'Article commandé'}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex items-center justify-between gap-2">
                              <span>
                                Qté : <b className="text-slate-900 dark:text-slate-100 font-black">{cmd.quantite} pcs</b>
                              </span>
                              <span>{cmd.date}</span>
                            </div>
                          </div>

                          {(cmd.technicien || cmd.fournisseur || cmd.id_zone) && (
                            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-[10.5px] text-slate-600 dark:text-slate-300 font-mono space-y-0.5">
                              {cmd.fournisseur && (
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <span className="text-slate-400 dark:text-slate-500 shrink-0">Fourn.:</span>
                                  <b className="text-slate-800 dark:text-slate-200 truncate">{cmd.fournisseur}</b>
                                </div>
                              )}
                              {cmd.technicien && (
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <span className="text-slate-400 dark:text-slate-500 shrink-0">Dem.:</span>
                                  <b className="text-slate-800 dark:text-slate-200 truncate">{cmd.technicien}</b>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/70 flex items-center gap-1.5">
                          {!isReceived ? (
                            canEditMovement ? (
                              <button
                                type="button"
                                onClick={() => handleValidateReception(cmd)}
                                className="flex-1 py-1.5 btn-primary-accent font-bold text-[11px] rounded-lg shadow-2xs transition flex items-center justify-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>{t('dashboard.logistics.validateReceiptBtn')}</span>
                              </button>
                            ) : (
                              <div className="flex-1 py-1.5 text-center text-amber-900 dark:text-amber-200 font-bold text-[11px] bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/70 rounded-lg">
                                {t('dashboard.logistics.awaitingReceipt')}
                              </div>
                            )
                          ) : (
                            <div className="flex-1 py-1.5 text-center text-emerald-900 dark:text-emerald-200 font-bold text-[11px] bg-emerald-100/70 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 rounded-lg">
                              {t('dashboard.logistics.entryRecorded')}
                            </div>
                          )}

                          {canDeleteMovement && onDeleteMouvement && (
                            <button
                              type="button"
                              onClick={() => onDeleteMouvement(cmd.id)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-600 dark:hover:text-rose-400 text-slate-400 dark:text-slate-500 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
                              title={t('dashboard.logistics.deleteOrderTitle')}
                              aria-label={`${t('dashboard.logistics.deleteOrderTitle')} ${cmd.code_bon || cmd.ref || ''}`.trim()}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 rounded-xl p-6 text-center space-y-2 min-h-[190px] flex flex-col items-center justify-center">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 mx-auto flex items-center justify-center">
                    <ShoppingCart className="w-4 h-4" />
                  </div>
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">{t('dashboard.logistics.noOrdersTitle')}</h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    {t('dashboard.logistics.noOrdersSubtitle')}
                  </p>
                  {canCreateMovement && (
                    <button
                      type="button"
                      onClick={handleOpenNewOrder}
                      className="mt-1 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl shadow-2xs transition inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t('dashboard.logistics.createPurchaseOrderBtn')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
          )}

          {/* Right Column: Matériels en Réparation Externe (Bons de Sortie) */}
          <div className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xs p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-start sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-950/60 border border-purple-200/80 dark:border-purple-800/70 flex items-center justify-center shrink-0">
                    <Truck className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 tracking-tight">
                        {t('dashboard.logistics.externalRepairsTitle')}
                      </h2>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums font-extrabold bg-purple-100/90 dark:bg-purple-950/70 text-purple-950 dark:text-purple-200 border border-purple-200/80 dark:border-purple-800/70">
                        {pendingExternalRepairs.length} {t('dashboard.tech.inProgress')}
                      </span>
                      {overdueRepairs.length > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums font-extrabold bg-rose-100 dark:bg-rose-950/70 text-rose-900 dark:text-rose-200 border border-rose-300 dark:border-rose-800/70 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                          <span>{overdueRepairs.length} {t('dashboard.tech.overdue')}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {t('dashboard.logistics.externalRepairsSubtitle')}
                    </p>
                  </div>
                </div>

                {!isReadOnlyUser && canAccessSortieTab && onNavigateToSortie && (
                  <Action3DButton
                    icon={Truck}
                    showAddBadge={true}
                    variant="circle"
                    color="purple"
                    title={t('dashboard.logistics.newOutboundSlipTitle')}
                    ariaLabel={t('dashboard.logistics.newOutboundSlipTitle')}
                    onClick={onNavigateToSortie}
                  />
                )}
              </div>

              {/* List of External Repairs */}
              {pendingExternalRepairs.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
                  {pendingExternalRepairs.map((rep, idx) => {
                    const isLate = rep.date_retour_prevue && rep.date_retour_prevue < todayStr;
                    return (
                      <div
                        key={`dash-rep-${rep.id ?? ''}-${idx}`}
                        className={`p-3.5 rounded-xl border transition-all relative flex flex-col justify-between space-y-2.5 ${
                          isLate
                            ? 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-300/90 dark:border-rose-800/70'
                            : 'bg-slate-50/60 dark:bg-slate-800/60 border-slate-200/90 dark:border-slate-700/80 hover:border-purple-300 dark:hover:border-purple-700'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1 flex-wrap min-w-0">
                              <span className="font-mono font-extrabold text-[11px] text-purple-950 dark:text-purple-200 bg-purple-100/90 dark:bg-purple-950/70 px-2 py-0.5 rounded border border-purple-200 dark:border-purple-800/70">
                                {rep.code_bon || 'BS-EXT'}
                              </span>
                              <span className="text-[10px] font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 font-mono">
                                {rep.ref}
                              </span>
                            </div>
                            {isLate ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-900 dark:text-rose-200 border border-rose-300 dark:border-rose-800/70 shrink-0">
                                <AlertTriangle className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                                <span>{t('dashboard.logistics.overdueBadge')}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 dark:bg-purple-950/70 text-purple-900 dark:text-purple-200 border border-purple-200/80 dark:border-purple-800/70 shrink-0">
                                <Clock className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                                <span>{t('dashboard.logistics.externalBadge')}</span>
                              </span>
                            )}
                          </div>

                          <div>
                            <div className="font-bold text-xs text-slate-900 dark:text-slate-100 line-clamp-1">
                              {rep.designation || 'Pièce en réparation'}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex items-center justify-between gap-2">
                              <span>Qté : <b className="text-slate-900 dark:text-slate-100 font-black">{rep.quantite} pcs</b></span>
                              <span className={isLate ? 'text-rose-700 dark:text-rose-400 font-bold font-mono' : 'text-purple-950 dark:text-purple-300 font-semibold'}>
                                {t('dashboard.logistics.returnLabel')} : {rep.date_retour_prevue || t('dashboard.logistics.notSet')}
                              </span>
                            </div>
                          </div>

                          {(rep.prestataire_externe || rep.id_machine_registered) && (
                            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-[10.5px] text-slate-600 dark:text-slate-300 font-mono space-y-0.5">
                              {rep.prestataire_externe && (
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <span className="text-slate-400 dark:text-slate-500 shrink-0">Prest.:</span>
                                  <b className="text-purple-950 dark:text-purple-200 truncate">{rep.prestataire_externe}</b>
                                </div>
                              )}
                              {rep.id_machine_registered && (
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <span className="text-slate-400 dark:text-slate-500 shrink-0">Machine:</span>
                                  <b className="text-slate-800 dark:text-slate-200 truncate">{rep.id_machine_registered}</b>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {!isReadOnlyUser && canAccessSortieTab && onNavigateToSortie && (
                          <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/70">
                            <button
                              type="button"
                              onClick={onNavigateToSortie}
                              className="w-full py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-[11px] rounded-lg shadow-2xs transition flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60"
                            >
                              <Inbox className="w-3.5 h-3.5" />
                              <span>{t('dashboard.logistics.receiveReturnBtn')}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 rounded-xl p-6 text-center space-y-2 min-h-[190px] flex flex-col items-center justify-center">
                  <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500" />
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200">{t('dashboard.logistics.noExternalRepairsTitle')}</div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    {t('dashboard.logistics.noExternalRepairsSubtitle')}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 6. GMAO Flux Intelligence & Action Distribution */}
      <div
        className={`grid grid-cols-1 ${
          showStockWidgets ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
        } gap-5 items-stretch`}
      >
        {/* Actions & Interventions Breakdown */}
        <div className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/70 flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="min-w-0">
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 tracking-tight truncate">
                  {t('dashboard.analytics.breakdownTitle')}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {t('dashboard.analytics.breakdownSubtitle')}
                </p>
              </div>
            </div>
            <span className="text-xs font-mono tabular-nums font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 rounded-full border border-slate-200/60 dark:border-slate-700 shrink-0">
              {actionStats.totalActions} {t('dashboard.analytics.actionsUnit')}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            {analyticsRows
              .filter((row) => row.visible)
              .map((row) => {
                const ratio = pct(row.count);
                return (
                  <div key={row.key} className="space-y-1">
                    <div className="flex items-center justify-between font-medium gap-2">
                      <span className={`${row.labelClass} font-bold flex items-center gap-1.5 min-w-0 truncate`}>
                        <span className={`w-2 h-2 rounded-full shrink-0 ${row.dotClass}`} aria-hidden="true" />
                        <span className="truncate">{row.label}</span>
                      </span>
                      <span className="font-mono tabular-nums font-bold text-slate-800 dark:text-slate-200 shrink-0">
                        {row.count} ({ratio}%)
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                      <div
                        className={`${row.barClass} h-full w-full rounded-full origin-left transition-transform duration-500`}
                        style={{ transform: `scaleX(${Math.min(100, Math.max(0, ratio)) / 100})` }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
        </div>

        {/* Top 5 Most Consumed Articles (Stock module only) */}
        {showStockWidgets && (
          <div className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/70 flex items-center justify-center shrink-0">
                  <TrendingDown className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 tracking-tight truncate">
                    {t('dashboard.analytics.topConsumedTitle')}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {t('dashboard.analytics.topConsumedSubtitle')}
                  </p>
                </div>
              </div>
              {canAccessStockTab && onNavigateToStock && (
                <button
                  type="button"
                  onClick={onNavigateToStock}
                  className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 flex items-center gap-0.5 cursor-pointer shrink-0 rounded-lg px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
                >
                  <span>{t('dashboard.analytics.stockLink')}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="space-y-2">
              {topConsumedArticles.length > 0 ? (
                topConsumedArticles.map((art, idx) => {
                  const rankStyles = [
                    'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/70 font-extrabold shadow-2xs',
                    'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-600 font-bold',
                    'bg-orange-100 dark:bg-orange-950/70 text-orange-900 dark:text-orange-200 border border-orange-200 dark:border-orange-800/70 font-bold',
                    'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-medium',
                    'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-medium',
                  ];

                  return (
                    <div
                      key={`top-art-${art.ref ?? ''}-${idx}`}
                      className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 flex items-center justify-between gap-3 text-xs transition-colors"
                    >
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`w-5 h-5 rounded-full text-[10px] flex items-center justify-center font-mono tabular-nums shrink-0 ${rankStyles[idx] || rankStyles[4]}`}>
                            {idx + 1}
                          </span>
                          <span className="font-mono font-bold text-slate-900 dark:text-slate-100 truncate">{art.ref}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {art.designation}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono tabular-nums font-black text-rose-600 dark:text-rose-400 text-sm">
                          -{art.qty} {t('dashboard.kpis.piecesUnit')}
                        </div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono tabular-nums">
                          {t('dashboard.analytics.remainingShort')} : {art.stockActuel}
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-xs text-slate-400 dark:text-slate-500 text-center py-6">
                  {t('dashboard.analytics.noIssuesYet')}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Top Demanding Machines */}
        <div className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-950/60 border border-purple-200/80 dark:border-purple-800/70 flex items-center justify-center shrink-0">
                <Factory className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              </div>
              <div className="min-w-0">
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 tracking-tight truncate">
                  {t('dashboard.analytics.topMachinesTitle')}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {t('dashboard.analytics.topMachinesSubtitle')}
                </p>
              </div>
            </div>
            {canAccessMachinesTab && onNavigateToMachines && (
              <button
                type="button"
                onClick={onNavigateToMachines}
                className="text-xs font-bold text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-purple-300 flex items-center gap-0.5 cursor-pointer shrink-0 rounded-lg px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50"
              >
                <span>{t('dashboard.analytics.fleetLink')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="space-y-2">
            {machineHealth.topMachines.length > 0 ? (
              machineHealth.topMachines.map((mch, idx) => (
                <div
                  key={`top-mch-${mch.id ?? ''}-${idx}`}
                  className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 flex items-center justify-between gap-3 text-xs transition-colors"
                >
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] shadow-2xs shrink-0">
                        {mch.id}
                      </span>
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">
                        {mch.designation}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-slate-400 dark:text-slate-500 font-mono truncate">
                      {t('dashboard.analytics.zoneLabel')} : {mch.zone}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="px-2.5 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/70 text-purple-900 dark:text-purple-200 font-mono tabular-nums font-bold text-xs border border-purple-200/80 dark:border-purple-800/70 shadow-2xs">
                      {mch.count} {t('dashboard.analytics.interventionsUnit')}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-xs text-slate-400 dark:text-slate-500 text-center py-6">
                {t('dashboard.analytics.noMachinesYet')}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export function DashboardTechQuickAccessHub({
  canAccessPreventiveTab,
  onNavigateToPreventive,
  canAccessCorrectiveTab,
  onNavigateToCorrective,
  canAccessStockTab,
  onNavigateToStock,
  canAccessSortieTab,
  onNavigateToSortie,
  canAccessMachinesTab,
  onNavigateToMachines,
  canAccessGuideTab,
  onNavigateToGuide,
}: {
  canAccessPreventiveTab: boolean;
  onNavigateToPreventive?: () => void;
  canAccessCorrectiveTab: boolean;
  onNavigateToCorrective?: (tab: string) => void;
  canAccessStockTab: boolean;
  onNavigateToStock?: () => void;
  canAccessSortieTab: boolean;
  onNavigateToSortie?: () => void;
  canAccessMachinesTab: boolean;
  onNavigateToMachines?: () => void;
  canAccessGuideTab: boolean;
  onNavigateToGuide?: () => void;
}) {
  const tileClass =
    'p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 text-left shadow-2xs hover:shadow-xs hover:-translate-y-0.5 transition-all duration-200 space-y-1.5 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50';

  return (
    <div className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-2xs space-y-3">
      <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2 tracking-tight">
        <Zap className="w-4 h-4 text-amber-500" />
        <span>Accès Rapide aux Modules GMAO</span>
      </h3>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {canAccessPreventiveTab && onNavigateToPreventive && (
          <button
            type="button"
            onClick={onNavigateToPreventive}
            className={`${tileClass} hover:bg-indigo-50/80 dark:hover:bg-indigo-950/40 hover:border-indigo-300 dark:hover:border-indigo-700`}
          >
            <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-400 flex items-center justify-center group-hover:scale-105 transition-transform">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors">Maintenance Préventive</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Mes tâches & planning</div>
          </button>
        )}

        {canAccessCorrectiveTab && onNavigateToCorrective && (
          <button
            type="button"
            onClick={() => onNavigateToCorrective('corrective')}
            className={`${tileClass} hover:bg-amber-50/80 dark:hover:bg-amber-950/40 hover:border-amber-300 dark:hover:border-amber-700`}
          >
            <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 flex items-center justify-center group-hover:scale-105 transition-transform">
              <Wrench className="w-5 h-5" />
            </div>
            <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">Maintenance Corrective</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">DI, BT & Chrono Live</div>
          </button>
        )}

        {canAccessStockTab && (
          <button
            type="button"
            onClick={onNavigateToStock}
            className={`${tileClass} hover:bg-blue-50/80 dark:hover:bg-blue-950/40 hover:border-blue-300 dark:hover:border-blue-700`}
          >
            <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-400 flex items-center justify-center group-hover:scale-105 transition-transform">
              <Package className="w-5 h-5" />
            </div>
            <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-300 transition-colors">Magasin Stock</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Consulter les PDR</div>
          </button>
        )}

        {canAccessSortieTab && (
          <button
            type="button"
            onClick={onNavigateToSortie}
            className={`${tileClass} hover:bg-emerald-50/80 dark:hover:bg-emerald-950/40 hover:border-emerald-300 dark:hover:border-emerald-700`}
          >
            <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 flex items-center justify-center group-hover:scale-105 transition-transform">
              <SortieEntreeIcon className="w-5 h-5" />
            </div>
            <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors">Sorties & Entrées</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Enregistrer un bon</div>
          </button>
        )}

        {canAccessMachinesTab && (
          <button
            type="button"
            onClick={onNavigateToMachines}
            className={`${tileClass} hover:bg-purple-50/80 dark:hover:bg-purple-950/40 hover:border-purple-300 dark:hover:border-purple-700`}
          >
            <div className="w-9 h-9 rounded-xl bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-400 flex items-center justify-center group-hover:scale-105 transition-transform">
              <Factory className="w-5 h-5" />
            </div>
            <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-purple-700 dark:group-hover:text-purple-300 transition-colors">Parc Machines</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Arborescence actifs</div>
          </button>
        )}

        {canAccessGuideTab && onNavigateToGuide && (
          <button
            type="button"
            onClick={onNavigateToGuide}
            className={`${tileClass} hover:bg-teal-50/80 dark:hover:bg-teal-950/40 hover:border-teal-300 dark:hover:border-teal-700`}
          >
            <div className="w-9 h-9 rounded-xl bg-teal-100 dark:bg-teal-950/70 text-teal-700 dark:text-teal-400 flex items-center justify-center group-hover:scale-105 transition-transform">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="font-bold text-xs text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-300 transition-colors">Guide Terrain</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Manuel & Procédures</div>
          </button>
        )}
      </div>
    </div>
  );
}
