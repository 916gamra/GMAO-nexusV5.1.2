import React, { useMemo, useState } from 'react';
import {
  PackageCheck,
  PackageX,
  ShoppingCart,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
  CalendarClock,
} from 'lucide-react';
import {
  buildPmKittingShortagePoDraft,
  evaluatePmKittingLookahead,
} from '../../../../application/services/preventive/PmKittingService';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { useAuth } from '../../../../context/AuthContext';
import { AuthorizationService } from '../../../../core/security/AuthorizationService';
import { useCurrency } from '../../../../utils/currencyService';
import type { IMouvement, IStockItem } from '../../../../types/domain';
import type { IPreventiveGuideCatalogItem, PreventiveTaskItem } from '../../../../types/store';

interface PmJobKittingPanelProps {
  tasks: PreventiveTaskItem[];
  guides?: IPreventiveGuideCatalogItem[];
  stockItems?: IStockItem[];
  mouvements?: IMouvement[];
  showToast?: ((message: string, type?: 'success' | 'warning' | 'error' | 'info') => void) | null;
}

export const PmJobKittingPanel: React.FC<PmJobKittingPanelProps> = ({
  tasks = [],
  guides = [],
  stockItems = [],
  mouvements = [],
  showToast = null,
}) => {
  const { user } = useAuth();
  const { symbol } = useCurrency();
  const canCreatePo =
    Boolean(user) &&
    (AuthorizationService.hasPermission(user, 'stock.manage') ||
      AuthorizationService.hasPermission(user, 'preventive.manage'));

  const correctiveInterventions = useGmaoStore((s) => s.correctiveInterventions) || [];
  const preventiveExecutions = useGmaoStore((s) => s.preventiveExecutions) || [];
  const sortieDemands = useGmaoStore((s) => s.sortieDemands) || [];
  const replenishmentOrders = useGmaoStore((s) => s.replenishmentOrders) || [];
  const handleCreateReplenishmentOrder = useGmaoStore((s) => s.handleCreateReplenishmentOrder);

  const [isExpanded, setIsExpanded] = useState(false);
  const [lookaheadDays, setLookaheadDays] = useState<number>(7);
  const [creatingPo, setCreatingPo] = useState(false);

  const report = useMemo(
    () =>
      evaluatePmKittingLookahead({
        tasks,
        guides,
        rawStock: stockItems,
        mouvements,
        correctiveInterventions,
        preventiveExecutions,
        sortieDemands,
        replenishmentOrders,
        lookaheadDays,
      }),
    [
      tasks,
      guides,
      stockItems,
      mouvements,
      correctiveInterventions,
      preventiveExecutions,
      sortieDemands,
      replenishmentOrders,
      lookaheadDays,
    ]
  );

  const poDraft = useMemo(
    () =>
      buildPmKittingShortagePoDraft(report, {
        createdBy: String(user?.name || user?.nom || 'Kitting PM'),
      }),
    [report, user]
  );

  const handleGenerateShortagePo = async () => {
    if (!canCreatePo || !poDraft) return;
    setCreatingPo(true);
    try {
      const created = await handleCreateReplenishmentOrder(poDraft);
      showToast?.(
        `Brouillon PO ${created.numero_commande} créé (${created.items.length} réf. en carence Kitting PM J+${lookaheadDays}).`,
        'success'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Création PO bloquée (droits insuffisants).';
      showToast?.(msg, 'error');
    } finally {
      setCreatingPo(false);
    }
  };

  return (
    <div
      data-testid="pm-job-kitting-panel"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden"
    >
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900/60">
        <button
          type="button"
          onClick={() => setIsExpanded((v) => !v)}
          className="flex items-center gap-3 text-left cursor-pointer group"
        >
          <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
            <PackageCheck className="w-4.5 h-4.5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <div className="text-xs font-black text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
              <span>Kitting Pièces Préventif (Lookahead J+{lookaheadDays})</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                KIT_READY: {report.kitReadyCount}
              </span>
              {report.kitShortageCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                  CARENCE: {report.kitShortageCount} OT ({report.totalShortageUnits} pcs)
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Réservation virtuelle (Soft-Allocation) sans déduction de rawStock — {report.totalScheduledTasks} OT planifiés d&apos;ici le {report.horizonEndYmd}
            </p>
          </div>
          <span className="text-slate-400 group-hover:text-slate-600 ml-1">
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        <div className="flex items-center gap-2">
          <select
            aria-label="Horizon lookahead Kitting PM"
            value={lookaheadDays}
            onChange={(e) => setLookaheadDays(Number(e.target.value))}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200"
          >
            <option value={7}>Horizon 7 jours</option>
            <option value={14}>Horizon 14 jours</option>
            <option value={30}>Horizon 30 jours</option>
          </select>

          {poDraft && canCreatePo && (
            <button
              type="button"
              disabled={creatingPo}
              onClick={handleGenerateShortagePo}
              className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer transition"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>
                Brouillon PO Carence ({poDraft.items?.length || 0} réf.)
              </span>
            </button>
          )}
        </div>
      </div>

      {isExpanded && (
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
          {report.totalScheduledTasks === 0 ? (
            <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
              <CalendarClock className="w-6 h-6 mx-auto mb-1.5 text-slate-400" />
              Aucune tâche préventive planifiée dans les {lookaheadDays} prochains jours.
            </div>
          ) : (
            <>
              {report.shortageParts.length > 0 && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/20 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-rose-900 dark:text-rose-200">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-rose-600" />
                      Carences PDR détectées ({report.shortageParts.length} références • Valeur estimée : {report.estimatedShortageValue.toLocaleString('fr-FR')} {symbol})
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                    {report.shortageParts.map((part) => (
                      <div
                        key={part.ref}
                        className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/50 text-[11px]"
                      >
                        <div className="font-mono font-black text-slate-900 dark:text-slate-100 truncate">
                          {part.ref} — {part.designation}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-slate-600 dark:text-slate-300 font-mono">
                          <span>Requis: <b>{part.totalRequiredQty}</b></span>
                          <span>Dispo net: <b>{part.availableBeforeKitting}</b></span>
                          <span className="text-rose-700 dark:text-rose-400 font-black">
                            Manque: -{part.shortageQty}
                          </span>
                        </div>
                        <div className="mt-1 text-[10px] text-slate-500 truncate">
                          OT : {part.impactedTaskCodes.join(', ')}
                          {part.openPoQty > 0 ? ` • PO en cours: +${part.openPoQty}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {report.tasks.slice(0, 12).map((t) => (
                  <div
                    key={t.taskId}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black font-mono text-slate-900 dark:text-slate-100 truncate">
                        {t.taskCode} • {t.machineCode}
                      </span>
                      {t.status === 'KIT_READY' ? (
                        <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono font-black bg-emerald-100 text-emerald-800 border border-emerald-300 inline-flex items-center gap-1 shrink-0">
                          <CheckCircle2 className="w-3 h-3" />
                          KIT_READY
                        </span>
                      ) : t.status === 'KIT_SHORTAGE' ? (
                        <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono font-black bg-rose-100 text-rose-800 border border-rose-300 inline-flex items-center gap-1 shrink-0">
                          <PackageX className="w-3 h-3" />
                          KIT_SHORTAGE
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                          SANS PDR
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                      {t.composant} • Échéance {t.dueDateYmd} ({t.daysUntilDue <= 0 ? 'Échu / Aujourd’hui' : `J+${t.daysUntilDue}`})
                    </div>
                    {t.allocations.length > 0 && (
                      <div className="pt-1 border-t border-slate-200/70 dark:border-slate-800 space-y-0.5">
                        {t.allocations.map((a) => (
                          <div
                            key={`${t.taskId}-${a.ref}`}
                            className="flex items-center justify-between text-[10.5px] font-mono"
                          >
                            <span className="truncate text-slate-700 dark:text-slate-300">
                              {a.ref} (×{a.requiredQty})
                            </span>
                            <span
                              className={
                                a.shortageQty > 0
                                  ? 'text-rose-700 font-bold'
                                  : 'text-emerald-700 font-bold'
                              }
                            >
                              {a.shortageQty > 0
                                ? `Alloué ${a.softAllocatedQty} / -${a.shortageQty}`
                                : `Réservé ${a.softAllocatedQty}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default PmJobKittingPanel;
