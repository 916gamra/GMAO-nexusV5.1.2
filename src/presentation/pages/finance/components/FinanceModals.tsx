import { useId, useRef } from 'react';
import { Calculator, Sliders, X } from 'lucide-react';
import type { BudgetPeriodMode, FiscalBudgetConfig } from '../../../../domain/finance/entities/FinancialBudget';
import { useModalDialogA11y } from '../../../hooks/useModalDialogA11y';

export interface FinanceFormulaItem {
  title: string;
  formula: string;
  description: string;
}

export interface FinanceBudgetEditModalProps {
  open: boolean;
  canManage: boolean;
  editBudgetDraft: FiscalBudgetConfig;
  setEditBudgetDraft: (next: FiscalBudgetConfig) => void;
  symbol?: string;
  baseCurrencyCode?: string;
  onClose: () => void;
  onSave: (updated: FiscalBudgetConfig) => void;
}

export function FinanceBudgetEditModal({
  open,
  canManage,
  editBudgetDraft,
  setEditBudgetDraft,
  baseCurrencyCode = 'MAD',
  onClose,
  onSave,
}: FinanceBudgetEditModalProps) {
  const isVisible = open && canManage;
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const idPrefix = useId();

  useModalDialogA11y({
    open: isVisible,
    onClose,
    dialogRef,
  });

  if (!isVisible) return null;
  const canonicalBase = (baseCurrencyCode || 'MAD').toUpperCase();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/70 p-4 backdrop-blur-xs">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Fermer la fenêtre"
        data-testid="modal-backdrop-dismiss"
        onClick={onClose}
        className="fixed inset-0 -z-10 bg-transparent border-0 p-0 m-0 cursor-default"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 max-h-[90vh] flex flex-col focus:outline-none"
      >
        <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="nexus-icon-box w-10 h-10 rounded-xl flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
              <Sliders className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id={titleId} className="text-base font-black text-slate-900 dark:text-slate-100">
                Configurer les Plafonds &amp; le Suivi Budgétaire ({editBudgetDraft.fiscalYear})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Tous les plafonds et taux sont saisis en devise de base ({canonicalBase}) · Répartition mensuelle (1/12) ou trimestrielle (1/4) automatique.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la configuration budgétaire"
            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${idPrefix}-period`} className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Mode de Pilotage Périodique (P2-1)
            </label>
            <select
              id={`${idPrefix}-period`}
              value={editBudgetDraft.periodMode || 'ANNUAL'}
              onChange={(e) =>
                setEditBudgetDraft({
                  ...editBudgetDraft,
                  periodMode: e.target.value as BudgetPeriodMode,
                })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
            >
              <option value="ANNUAL">Annuel (Synthèse Exercice)</option>
              <option value="MONTHLY">Mensuel (12 Mois — 1/12 du plafond)</option>
              <option value="QUARTERLY">Trimestriel (4 Trimestres T1–T4)</option>
            </select>
          </div>

          <div>
            <label htmlFor={`${idPrefix}-burn`} className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Seuil d&apos;Alerte Consommation Burn (%) (P2-2)
            </label>
            <input
              id={`${idPrefix}-burn`}
              type="number"
              min="50"
              max="100"
              value={editBudgetDraft.burnWarningPercent ?? 90}
              onChange={(e) =>
                setEditBudgetDraft({
                  ...editBudgetDraft,
                  burnWarningPercent: Math.max(50, Math.min(100, Number(e.target.value) || 90)),
                })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor={`${idPrefix}-prev`} className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Budget Maintenance Préventive ({canonicalBase})
            </label>
            <input
              id={`${idPrefix}-prev`}
              type="number"
              min="0"
              value={editBudgetDraft.allocatedPreventive}
              onChange={(e) =>
                setEditBudgetDraft({
                  ...editBudgetDraft,
                  allocatedPreventive: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor={`${idPrefix}-corr`} className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Budget Correctif &amp; Pannes ({canonicalBase})
            </label>
            <input
              id={`${idPrefix}-corr`}
              type="number"
              min="0"
              value={editBudgetDraft.allocatedCorrective}
              onChange={(e) =>
                setEditBudgetDraft({
                  ...editBudgetDraft,
                  allocatedCorrective: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor={`${idPrefix}-ext`} className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Budget Sous-traitance &amp; Bobinage ({canonicalBase})
            </label>
            <input
              id={`${idPrefix}-ext`}
              type="number"
              min="0"
              value={editBudgetDraft.allocatedExternal}
              onChange={(e) =>
                setEditBudgetDraft({
                  ...editBudgetDraft,
                  allocatedExternal: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor={`${idPrefix}-pdr`} className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Budget Achats &amp; Stock PDR ({canonicalBase})
            </label>
            <input
              id={`${idPrefix}-pdr`}
              type="number"
              min="0"
              value={editBudgetDraft.allocatedSparesStock}
              onChange={(e) =>
                setEditBudgetDraft({
                  ...editBudgetDraft,
                  allocatedSparesStock: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor={`${idPrefix}-tech-rate`} className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Taux Horaire Technicien ({canonicalBase}/h)
            </label>
            <input
              id={`${idPrefix}-tech-rate`}
              type="number"
              min="0"
              value={editBudgetDraft.technicianHourlyRate}
              onChange={(e) =>
                setEditBudgetDraft({
                  ...editBudgetDraft,
                  technicianHourlyRate: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor={`${idPrefix}-downtime-rate`} className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Coût Horaire Arrêt Usine ({canonicalBase}/h)
            </label>
            <input
              id={`${idPrefix}-downtime-rate`}
              type="number"
              min="0"
              value={editBudgetDraft.productionDowntimeCostPerHour}
              onChange={(e) =>
                setEditBudgetDraft({
                  ...editBudgetDraft,
                  productionDowntimeCostPerHour: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
            />
          </div>
        </div>

        <div className="bg-slate-50 dark:bg-slate-950/60 px-6 py-4 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="button"
            data-testid="finance-budget-save-btn"
            onClick={() => {
              if (!canManage) return;
              onSave({
                ...editBudgetDraft,
                updatedAt: new Date().toISOString(),
              });
              onClose();
            }}
            className="rounded-xl bg-emerald-700 px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-800 transition cursor-pointer"
          >
            Enregistrer Allocations
          </button>
        </div>
      </div>
    </div>
  );
}

export interface FinanceFormulasModalProps {
  open: boolean;
  onClose: () => void;
  formulas: FinanceFormulaItem[];
}

export function FinanceFormulasModal({ open, onClose, formulas }: FinanceFormulasModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useModalDialogA11y({
    open,
    onClose,
    dialogRef,
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/70 backdrop-blur-xs animate-in fade-in duration-150">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Fermer la fenêtre"
        data-testid="modal-backdrop-dismiss"
        onClick={onClose}
        className="fixed inset-0 -z-10 bg-transparent border-0 p-0 m-0 cursor-default"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-w-2xl w-full p-5 space-y-4 animate-in zoom-in-95 duration-150 focus:outline-none"
      >
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
              <Calculator className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id={titleId} className="text-base font-black text-slate-900 dark:text-slate-100 tracking-tight">
                Formules &amp; Règles — Pilotage Coûts &amp; Budgets
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                TCO, VNC, taux BER de vétusté, valorisation PMP et calcul de burn rate budgétaire
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les formules financières"
            className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5 max-h-[65vh] overflow-y-auto pr-1">
          {formulas.map((f) => (
            <div
              key={f.title}
              className="bg-slate-50/80 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-700/80 space-y-1.5"
            >
              <div className="text-xs font-black text-slate-800 dark:text-slate-100">{f.title}</div>
              <div className="font-mono tabular-nums text-xs text-emerald-900 dark:text-emerald-300 font-bold bg-white dark:bg-slate-950 p-2 rounded-lg border border-emerald-100 dark:border-emerald-900/60">
                {f.formula}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">{f.description}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
