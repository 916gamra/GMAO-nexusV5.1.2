import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  PackageCheck,
  ShoppingCart,
  Sliders,
  TrendingUp,
  X,
} from 'lucide-react';
import { useModalDialogA11y } from '../../../hooks/useModalDialogA11y';
import { useCurrency } from '../../../../utils/currencyService';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { useAuth } from '../../../../context/AuthContext';
import type { IMouvement, IStockItem } from '../../../../types/domain';
import {
  computeStockMrpForecast,
  type MrpForecastRiskTier,
  type MrpLookbackDays,
} from '../../../../domain/stock/stockMrpForecastService';
import { PoissonCriticalSparesEngine } from '../../../../domain/stock/PoissonCriticalSparesEngine';

export interface StockMrpForecastModalProps {
  isOpen: boolean;
  onClose: () => void;
  stockItems: IStockItem[];
  mouvements: IMouvement[];
  canEditStock: boolean;
  showToast?: ((message: string, type?: 'success' | 'error' | 'warning' | 'info') => void) | null;
}

const RISK_META: Record<
  MrpForecastRiskTier,
  { label: string; badgeClass: string }
> = {
  RUPTURE_IMMINENTE: {
    label: 'Rupture Imminente',
    badgeClass:
      'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-500/20 dark:text-rose-200 dark:border-rose-500/40',
  },
  SOUS_ROP: {
    label: 'Sous Point Commande (ROP)',
    badgeClass:
      'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-500/40',
  },
  SURSTOCK_EXCES: {
    label: 'Surstock (>365j)',
    badgeClass:
      'bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-500/20 dark:text-indigo-200 dark:border-indigo-500/40',
  },
  SAIN: {
    label: 'Couverture Saine',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  },
  SANS_CONSOMMATION: {
    label: 'Sans Sortie',
    badgeClass:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

export default function StockMrpForecastModal({
  isOpen,
  onClose,
  stockItems,
  mouvements,
  canEditStock,
  showToast,
}: StockMrpForecastModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const { formatCurrency } = useCurrency();
  const { user } = useAuth();

  const replenishmentOrders = useGmaoStore((s) => s.replenishmentOrders || []);
  const sortieDemands = useGmaoStore((s) => s.sortieDemands || []);
  const needRequests = useGmaoStore((s) => s.needRequests || []);
  const handleApplyMrpReorderPoints = useGmaoStore((s) => s.handleApplyMrpReorderPoints);
  const handleCreateReplenishmentOrder = useGmaoStore((s) => s.handleCreateReplenishmentOrder);

  const [lookbackDays, setLookbackDays] = useState<MrpLookbackDays>(90);
  const [defaultLeadTimeDays, setDefaultLeadTimeDays] = useState<number>(14);
  const [reviewCycleDays, setReviewCycleDays] = useState<number>(30);
  const [riskFilter, setRiskFilter] = useState<'ALL' | MrpForecastRiskTier>('ALL');
  const [search, setSearch] = useState('');
  const [isSubmittingPo, setIsSubmittingPo] = useState(false);
  const [poissonOpen, setPoissonOpen] = useState(false);
  const [pInstalled, setPInstalled] = useState(4);
  const [pMtbfHours, setPMtbfHours] = useState(8000);
  const [pLeadDays, setPLeadDays] = useState(30);
  const [pUnitPrice, setPUnitPrice] = useState(12000);
  const [pStockoutPenalty, setPStockoutPenalty] = useState(90000);
  const [pTargetFillPct, setPTargetFillPct] = useState(98);

  const poissonPolicy = useMemo(
    () =>
      PoissonCriticalSparesEngine.computeOptimalPolicy(
        {
          skuCode: 'CRIT-SPARE',
          installedPopulationCount: pInstalled,
          singleUnitMtbfHours: pMtbfHours,
          assetDailyOperatingHours: 16,
          replenishmentLeadTimeDays: pLeadDays,
          unitPurchasePriceMad: pUnitPrice,
          annualHoldingCostRate: 0.18,
          stockoutPenaltyPerEventMad: pStockoutPenalty,
          targetServiceFillRate: pTargetFillPct / 100,
        },
        12
      ),
    [pInstalled, pMtbfHours, pLeadDays, pUnitPrice, pStockoutPenalty, pTargetFillPct]
  );

  useModalDialogA11y({ open: isOpen, onClose, dialogRef });

  const report = useMemo(
    () =>
      computeStockMrpForecast({
        stockItems,
        mouvements,
        replenishmentOrders,
        sortieDemands,
        needRequests,
        lookbackDays,
        defaultLeadTimeDays,
        reviewCycleDays,
      }),
    [
      stockItems,
      mouvements,
      replenishmentOrders,
      sortieDemands,
      needRequests,
      lookbackDays,
      defaultLeadTimeDays,
      reviewCycleDays,
    ]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return report.items.filter((item) => {
      if (riskFilter !== 'ALL' && item.riskTier !== riskFilter) return false;
      if (!q) return true;
      return (
        item.ref.toLowerCase().includes(q) ||
        item.designation.toLowerCase().includes(q) ||
        item.fournisseur.toLowerCase().includes(q)
      );
    });
  }, [report.items, riskFilter, search]);

  if (!isOpen) return null;

  const actorName = String(user?.nom || user?.name || user?.username || 'Magasinier').trim();

  const handleApplyAllDynamicRop = () => {
    const updates = report.items
      .filter((it) => it.averageDailyConsumption > 0 && it.dynamicRop !== it.currentSeuilMin)
      .map((it) => ({ ref: it.ref, nextSeuilMin: it.dynamicRop }));

    if (updates.length === 0) {
      showToast?.('Tous les seuils min actifs correspondent déjà au calcul MRP.', 'info');
      return;
    }

    const res = handleApplyMrpReorderPoints({
      updates,
      reason: `Calibrage MRP ${lookbackDays}j (délai ${defaultLeadTimeDays}j, cycle ${reviewCycleDays}j)`,
      actorRole: user?.role,
      actorId: user?.id ? String(user.id) : undefined,
      actorName,
    });
    if (res.success) {
      showToast?.(`Seuils min MRP mis à jour sur ${res.updatedCount} article(s).`, 'success');
    } else {
      showToast?.(res.reason || 'Mise à jour MRP refusée.', 'error');
    }
  };

  const handleGenerateMrpPo = async () => {
    const orderLines = report.items.filter((it) => it.mrpSuggestedOrderQty > 0);
    if (orderLines.length === 0) {
      showToast?.('Aucune ligne à commander selon la projection MRP actuelle.', 'info');
      return;
    }
    setIsSubmittingPo(true);
    try {
      const po = await handleCreateReplenishmentOrder({
        fournisseur: orderLines[0]?.fournisseur || 'Réapprovisionnement MRP Multi-Fournisseurs',
        cree_par: actorName,
        priorite: report.summary.imminentStockoutCount > 0 ? 'HAUTE' : 'MOYENNE',
        notes: `Commande générée par Prévision MRP (${lookbackDays}j · délai ${defaultLeadTimeDays}j · cycle ${reviewCycleDays}j)`,
        items: orderLines.map((it) => ({
          ref: it.ref,
          designation: it.designation,
          quantite_demandee: it.mrpSuggestedOrderQty,
          quantite_recue: 0,
          prix_unitaire_estime: it.unitPrice,
          stock_actuel_moment: it.stockActuel,
          seuil_alerte: it.dynamicRop,
          unite: it.unite,
        })),
        actorRole: user?.role,
      } as any);
      showToast?.(
        `Demande de réapprovisionnement MRP ${po.numero_commande || po.id} créée (${orderLines.length} lignes).`,
        'success'
      );
    } catch (err: any) {
      showToast?.(err?.message || 'Échec création commande MRP.', 'error');
    } finally {
      setIsSubmittingPo(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5"
      role="presentation"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mrp-forecast-modal-title"
        data-testid="stock-mrp-forecast-modal"
        className="w-full max-w-6xl max-h-[90vh] flex flex-col rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="nexus-icon-box w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
            </div>
            <div className="min-w-0">
              <h2
                id="mrp-forecast-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                Prévision MRP, Jours de Couverture & Point de Commande Dynamique (ROP)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Calcul statistique SS = ⌈z·σ·√LT⌉ & ROP = ⌈ADC·LT + SS⌉ basé sur les sorties réelles, réservations et commandes en transit
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre MRP"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Parameters & KPI Summary */}
        <div className="px-5 py-3.5 bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-slate-800/70 p-3">
              <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                Rupture Imminente (≤ Délai)
              </div>
              <div
                data-testid="mrp-imminent-count"
                className="text-xl font-black text-rose-700 dark:text-rose-200 mt-0.5 tabular-nums"
              >
                {report.summary.imminentStockoutCount}
              </div>
            </div>
            <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-white dark:bg-slate-800/70 p-3">
              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                <CalendarClock className="w-3.5 h-3.5" />
                Sous ROP Dynamique
              </div>
              <div
                data-testid="mrp-below-rop-count"
                className="text-xl font-black text-amber-700 dark:text-amber-200 mt-0.5 tabular-nums"
              >
                {report.summary.belowRopCount}
              </div>
            </div>
            <div className="rounded-xl border border-cyan-200 dark:border-cyan-500/30 bg-white dark:bg-slate-800/70 p-3">
              <div className="text-[11px] font-semibold text-cyan-700 dark:text-cyan-300 flex items-center gap-1">
                <ShoppingCart className="w-3.5 h-3.5" />
                Budget Réappro MRP
              </div>
              <div className="text-lg font-black text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                {formatCurrency(report.summary.totalSuggestedOrderValue)}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                {report.summary.recommendedOrdersCount} référence(s) à commander
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-slate-800/70 p-3">
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Seuils Min à Recalibrer
              </div>
              <div className="text-xl font-black text-emerald-700 dark:text-emerald-200 mt-0.5 tabular-nums">
                {report.summary.ropUpdatesRecommendedCount}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="mrp-lookback"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Fenêtre Conso.
                </label>
                <select
                  id="mrp-lookback"
                  value={lookbackDays}
                  onChange={(e) => setLookbackDays(Number(e.target.value) as MrpLookbackDays)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  <option value={30}>30 jours</option>
                  <option value={90}>90 jours (Recommandé)</option>
                  <option value={180}>180 jours</option>
                  <option value={365}>365 jours</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="mrp-lead-time"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Délai Fournisseur défaut (j)
                </label>
                <input
                  id="mrp-lead-time"
                  type="number"
                  min={1}
                  max={180}
                  value={defaultLeadTimeDays}
                  onChange={(e) => setDefaultLeadTimeDays(Math.max(1, Number(e.target.value) || 14))}
                  className="w-24 px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="mrp-review-cycle"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Cycle Réappro (j)
                </label>
                <input
                  id="mrp-review-cycle"
                  type="number"
                  min={1}
                  max={180}
                  value={reviewCycleDays}
                  onChange={(e) => setReviewCycleDays(Math.max(1, Number(e.target.value) || 30))}
                  className="w-24 px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="mrp-risk-filter"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Risque MRP
                </label>
                <select
                  id="mrp-risk-filter"
                  value={riskFilter}
                  onChange={(e) => setRiskFilter(e.target.value as 'ALL' | MrpForecastRiskTier)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  <option value="ALL">Tous ({report.items.length})</option>
                  <option value="RUPTURE_IMMINENTE">
                    Rupture imminente ({report.summary.imminentStockoutCount})
                  </option>
                  <option value="SOUS_ROP">Sous ROP ({report.summary.belowRopCount})</option>
                  <option value="SURSTOCK_EXCES">Surstock &gt;365j ({report.summary.overstockCount})</option>
                  <option value="SAIN">Sain ({report.summary.healthyCount})</option>
                  <option value="SANS_CONSOMMATION">
                    Sans sortie ({report.summary.noConsumptionCount})
                  </option>
                </select>
              </div>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrer réf. / désignation..."
                aria-label="Filtrer les articles MRP"
                className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 w-48"
              />
            </div>

            {canEditStock && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="mrp-apply-rop-btn"
                  disabled={report.summary.ropUpdatesRecommendedCount === 0}
                  onClick={handleApplyAllDynamicRop}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-cyan-300 dark:border-cyan-500/40 bg-cyan-50 dark:bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 hover:bg-cyan-100 dark:hover:bg-cyan-500/25 disabled:opacity-40 transition-colors"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  Appliquer Seuils Min MRP ({report.summary.ropUpdatesRecommendedCount})
                </button>
                <button
                  type="button"
                  data-testid="mrp-create-po-btn"
                  disabled={report.summary.recommendedOrdersCount === 0 || isSubmittingPo}
                  onClick={handleGenerateMrpPo}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 transition-colors shadow-xs"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  Créer Demande Réappro ({report.summary.recommendedOrdersCount})
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-auto px-5 py-3">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              <PackageCheck className="w-8 h-8 mx-auto mb-2 opacity-40" />
              Aucun article ne correspond aux critères MRP sélectionnés.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-white dark:bg-slate-900 z-10 border-b border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 pr-3">Réf. / Désignation</th>
                  <th className="py-2.5 pr-3 text-center">ABC</th>
                  <th className="py-2.5 pr-3 text-right">Dispo Net / Transit</th>
                  <th className="py-2.5 pr-3 text-right">Conso / j (ADC)</th>
                  <th className="py-2.5 pr-3 text-right">Couverture (DoC)</th>
                  <th className="py-2.5 pr-3 text-right">Stock Sécu / ROP</th>
                  <th className="py-2.5 pr-3 text-right">Qté MRP Sugg.</th>
                  <th className="py-2.5 text-right">Risque</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredItems.slice(0, 150).map((it) => {
                  const meta = RISK_META[it.riskTier];
                  return (
                    <tr
                      key={it.ref}
                      data-testid={`mrp-row-${it.ref}`}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 pr-3">
                        <div className="font-bold text-slate-900 dark:text-slate-100">{it.ref}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs truncate">
                          {it.designation}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-center">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-lg text-[11px] font-black ${
                            it.abcClass === 'A'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                              : it.abcClass === 'B'
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {it.abcClass}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {it.netAvailable} {it.unite}
                        </div>
                        {it.incomingPoQty > 0 && (
                          <div className="text-[10px] font-semibold text-cyan-600 dark:text-cyan-400">
                            +{it.incomingPoQty} en transit
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        <div>{it.averageDailyConsumption.toFixed(2)} /j</div>
                        <div className="text-[10px] text-slate-400">
                          {it.totalConsumedQty} sur {it.lookbackDays}j
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {it.daysOfCover !== null ? (
                          <div>
                            <span
                              className={`font-bold ${
                                it.daysOfCover <= it.leadTimeDays
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-800 dark:text-slate-100'
                              }`}
                            >
                              {it.daysOfCover} j
                            </span>
                            <div className="text-[10px] text-slate-400">
                              Rupt. {it.projectedStockoutDate}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">∞</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          ROP {it.dynamicRop}{' '}
                          <span className="text-[10px] font-normal text-slate-400">
                            (act. {it.currentSeuilMin})
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          SS: {it.safetyStock} · LT: {it.leadTimeDays}j
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {it.mrpSuggestedOrderQty > 0 ? (
                          <div>
                            <span className="font-black text-blue-700 dark:text-blue-300">
                              +{it.mrpSuggestedOrderQty} {it.unite}
                            </span>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              {formatCurrency(it.estimatedOrderValue)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {/* Palm / Poisson Slow-Moving Critical Spares Optimizer */}
          <div
            data-testid="poisson-critical-spares-panel"
            className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setPoissonOpen((v) => !v)}
              aria-expanded={poissonOpen}
              className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Calculator className="w-4 h-4 text-[#3c8ce0] shrink-0" aria-hidden="true" />
                <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                  Simulateur Poisson / Palm — Pièces Critiques à Rotation Lente (METRIC)
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 font-mono text-[11px] font-bold text-[#3c8ce0] tabular-nums">
                  S* = {poissonPolicy.economicOptimalBaseStock}
                </span>
                {poissonOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
                )}
              </div>
            </button>

            {poissonOpen && (
              <div className="p-4 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                  <label className="block">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Nb installés</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={pInstalled}
                      onChange={(e) => setPInstalled(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 font-mono font-bold tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">MTBF (h)</span>
                    <input
                      type="number"
                      min={100}
                      step={500}
                      value={pMtbfHours}
                      onChange={(e) => setPMtbfHours(Math.max(100, Number(e.target.value) || 1000))}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 font-mono font-bold tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Délai (j)</span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={pLeadDays}
                      onChange={(e) => setPLeadDays(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 font-mono font-bold tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Prix unitaire</span>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={pUnitPrice}
                      onChange={(e) => setPUnitPrice(Math.max(0, Number(e.target.value) || 0))}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 font-mono font-bold tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Coût rupture</span>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={pStockoutPenalty}
                      onChange={(e) => setPStockoutPenalty(Math.max(0, Number(e.target.value) || 0))}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 font-mono font-bold tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Fill-Rate cible (%)</span>
                    <input
                      type="number"
                      min={50}
                      max={99.9}
                      step={0.5}
                      value={pTargetFillPct}
                      onChange={(e) =>
                        setPTargetFillPct(Math.min(99.9, Math.max(50, Number(e.target.value) || 95)))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 font-mono font-bold tabular-nums"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-500/30 p-2.5">
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Demande délai λ</div>
                    <div className="text-base font-black font-mono text-[#3c8ce0] tabular-nums">
                      {poissonPolicy.expectedLeadTimeDemandLambda}
                    </div>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-500/30 p-2.5">
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Stock optimal éco S*</div>
                    <div className="text-base font-black font-mono text-emerald-700 dark:text-emerald-300 tabular-nums">
                      {poissonPolicy.economicOptimalBaseStock} u
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-2.5">
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Min pour {pTargetFillPct}%</div>
                    <div className="text-base font-black font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                      {poissonPolicy.minStockForTargetFillRate} u
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-2.5">
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Fill-Rate à S*</div>
                    <div className="text-base font-black font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                      {(poissonPolicy.achievedFillRateAtOptimal * 100).toFixed(2)}%
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
