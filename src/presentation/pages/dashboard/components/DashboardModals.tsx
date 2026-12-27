import {
  memo,
  useEffect,
  useId,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type RefObject,
  type SetStateAction,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  AlertTriangle,
  Calculator,
  Check,
  Factory,
  Layers,
  Package,
  ShieldCheck,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  UserCheck,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

type TranslateFn = (key: string, params?: Record<string, string | number>) => string;

function translateOrFallback(
  t: TranslateFn | undefined,
  key: string,
  fallback: string,
  params?: Record<string, string | number>
): string {
  if (t) {
    const resolved = t(key, params);
    if (resolved && resolved !== key) return resolved;
  }
  if (!params) return fallback;
  return Object.entries(params).reduce(
    (acc, [paramKey, val]) => acc.replace(new RegExp(`\\{\\{${paramKey}\\}\\}`, 'g'), String(val)),
    fallback
  );
}

/**
 * Shared WCAG 2.1 AA modal accessibility hook:
 * - Closes on Escape key
 * - Moves initial focus inside the dialog on open
 * - Restores focus to the triggering element on close
 */
function useModalDialogA11y(
  open: boolean,
  onClose: () => void,
  initialFocusRef: RefObject<HTMLElement | null>
) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      initialFocusRef.current?.focus();
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [open, initialFocusRef]);
}

export interface DashboardOrderFormState {
  ref: string;
  designation: string;
  quantite: number;
  order_nature: 'STOCK_PERMANENT' | 'ACHAT_UNIQUE' | string;
  fournisseur: string;
  technicien: string;
  id_zone: string;
  id_machine_registered: string;
  commentaire: string;
  code_bon: string;
}

export interface OrderStockArticleOption {
  ref: string;
  designation?: string;
}

export interface OrderActorOption {
  id_technician?: string;
  id_operation?: string;
  nom: string;
  specialite?: string;
}

export interface DashboardPurchaseOrderModalProps {
  open: boolean;
  t?: TranslateFn;
  selectedArticleForOrder: OrderStockArticleOption | null;
  /** Isolated mode (Phase 3): pass initial draft + sessionKey + onSubmitOrder to avoid parent re-renders on every keystroke */
  initialOrderForm?: DashboardOrderFormState;
  sessionKey?: number;
  onSubmitOrder?: (
    draft: DashboardOrderFormState
  ) => { ok: true; error?: undefined } | { ok: false; error: string };
  /** Optional O(1) stock lookup map (normalized lowercase ref -> article) */
  stockByRefMap?: Map<string, OrderStockArticleOption>;
  /** Legacy controlled mode (backward-compatible for unit tests & external callers) */
  orderForm?: DashboardOrderFormState;
  setOrderForm?: Dispatch<SetStateAction<DashboardOrderFormState>>;
  stockItems?: OrderStockArticleOption[];
  activeTechnicians: OrderActorOption[];
  activeOperationsChefs: OrderActorOption[];
  onClose: () => void;
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
}

const EMPTY_ORDER_FORM: DashboardOrderFormState = {
  ref: '',
  designation: '',
  quantite: 1,
  order_nature: 'STOCK_PERMANENT',
  fournisseur: '',
  technicien: '',
  id_zone: '',
  id_machine_registered: '',
  commentaire: '',
  code_bon: '',
};

export const DashboardPurchaseOrderModal = memo(function DashboardPurchaseOrderModal(
  props: DashboardPurchaseOrderModalProps
) {
  if (!props.open) return null;
  return <PurchaseOrderModalContent key={props.sessionKey ?? 0} {...props} />;
});

function PurchaseOrderModalContent({
  open,
  t,
  selectedArticleForOrder,
  initialOrderForm,
  onSubmitOrder,
  stockByRefMap,
  orderForm: controlledOrderForm,
  setOrderForm: controlledSetOrderForm,
  stockItems = [],
  activeTechnicians,
  activeOperationsChefs,
  onClose,
  onSubmit,
}: DashboardPurchaseOrderModalProps) {
  const idPrefix = useId();
  const titleId = `${idPrefix}-po-title`;
  const descId = `${idPrefix}-po-desc`;
  const codeId = `${idPrefix}-po-code`;
  const qtyId = `${idPrefix}-po-qty`;
  const refId = `${idPrefix}-po-ref`;
  const designationId = `${idPrefix}-po-designation`;
  const supplierId = `${idPrefix}-po-supplier`;
  const requesterId = `${idPrefix}-po-requester`;
  const notesId = `${idPrefix}-po-notes`;
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const isControlled = Boolean(controlledOrderForm && controlledSetOrderForm);
  const [localOrderForm, setLocalOrderForm] = useState<DashboardOrderFormState>(
    () => initialOrderForm ?? controlledOrderForm ?? EMPTY_ORDER_FORM
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const orderForm = isControlled && controlledOrderForm ? controlledOrderForm : localOrderForm;
  const setOrderForm: Dispatch<SetStateAction<DashboardOrderFormState>> = (updater) => {
    if (validationError) setValidationError(null);
    if (isControlled && controlledSetOrderForm) {
      controlledSetOrderForm(updater);
    } else {
      setLocalOrderForm(updater);
    }
  };

  useModalDialogA11y(open, onClose, closeBtnRef);

  const tr = (key: string, fallback: string, params?: Record<string, string | number>) =>
    translateOrFallback(t, key, fallback, params);

  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    if (onSubmitOrder) {
      e.preventDefault();
      const result = onSubmitOrder(orderForm);
      if (!result.ok) {
        setValidationError(result.error || 'Données de commande invalides.');
      } else {
        setValidationError(null);
      }
      return;
    }
    onSubmit?.(e);
  };

  const inputBaseClass =
    'w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/40 focus-visible:border-amber-500 transition';

  const modalContent = (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-xs"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="w-full max-w-lg max-h-[90vh] bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col"
      >
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200/70 dark:border-amber-800/70 text-amber-700 dark:text-amber-400 flex items-center justify-center font-bold shrink-0">
              <ShoppingCart className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3
                id={titleId}
                className="font-extrabold text-base text-slate-900 dark:text-slate-100 truncate"
              >
                {selectedArticleForOrder
                  ? tr(
                      'dashboard.modals.order.restockTitle',
                      `Commander Réappro : ${selectedArticleForOrder.ref}`,
                      { ref: selectedArticleForOrder.ref }
                    )
                  : tr('dashboard.modals.order.createTitle', "Créer une Commande d'Achat")}
              </h3>
              <p id={descId} className="text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  'dashboard.modals.order.subtitle',
                  'Enregistre une commande en attente dans le flux de traçabilité'
                )}
              </p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={tr('dashboard.modals.closeAria', 'Fermer la fenêtre')}
            title={tr('dashboard.modals.closeBtn', 'Fermer')}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-6 space-y-4 text-xs overflow-y-auto overscroll-contain flex-1">
          {validationError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 px-3 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{validationError}</span>
            </div>
          )}
          <div
            role="group"
            aria-labelledby={`${idPrefix}-po-nature`}
            className="space-y-1.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80"
          >
            <div id={`${idPrefix}-po-nature`} className="font-bold text-slate-800 dark:text-slate-200 block text-xs">
              {tr('dashboard.modals.order.natureLabel', 'Type & Nature de la Commande *')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={orderForm.order_nature === 'STOCK_PERMANENT'}
                onClick={() =>
                  setOrderForm((prev) => ({ ...prev, order_nature: 'STOCK_PERMANENT' }))
                }
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 ${
                  orderForm.order_nature === 'STOCK_PERMANENT'
                    ? 'bg-blue-50/90 dark:bg-blue-950/50 border-blue-400 dark:border-blue-600 text-blue-900 dark:text-blue-200 ring-2 ring-blue-500/20'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                    <span>{tr('dashboard.modals.order.permanentTitle', 'Pièce Stock Permanente')}</span>
                  </span>
                  {orderForm.order_nature === 'STOCK_PERMANENT' && (
                    <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                  )}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                  {tr(
                    'dashboard.modals.order.permanentDesc',
                    'Consommable suivi avec seuils et alertes RUPTURE'
                  )}
                </span>
              </button>

              <button
                type="button"
                aria-pressed={orderForm.order_nature === 'ACHAT_UNIQUE'}
                onClick={() =>
                  setOrderForm((prev) => ({ ...prev, order_nature: 'ACHAT_UNIQUE' }))
                }
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50 ${
                  orderForm.order_nature === 'ACHAT_UNIQUE'
                    ? 'bg-purple-50/90 dark:bg-purple-950/50 border-purple-400 dark:border-purple-600 text-purple-900 dark:text-purple-200 ring-2 ring-purple-500/20'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" aria-hidden="true" />
                    <span>{tr('dashboard.modals.order.oneOffTitle', 'Achat Unique / Spécifique')}</span>
                  </span>
                  {orderForm.order_nature === 'ACHAT_UNIQUE' && (
                    <Check className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" aria-hidden="true" />
                  )}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                  {tr(
                    'dashboard.modals.order.oneOffDesc',
                    'Non-stockable récurrent (#Achat_Unique, sans fausses alertes)'
                  )}
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor={codeId} className="font-bold text-slate-700 dark:text-slate-300 block">
                {tr('dashboard.modals.order.codeLabel', 'Code / N° de Commande *')}
              </label>
              <input
                id={codeId}
                type="text"
                maxLength={40}
                required
                value={orderForm.code_bon}
                onChange={(e) =>
                  setOrderForm((prev) => ({ ...prev, code_bon: e.target.value }))
                }
                className={`${inputBaseClass} font-mono`}
                placeholder="CMD-2026-001"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={qtyId} className="font-bold text-slate-700 dark:text-slate-300 block">
                {tr('dashboard.modals.order.qtyLabel', 'Quantité Demandée *')}
              </label>
              <input
                id={qtyId}
                type="number"
                min="1"
                max="1000000"
                step="1"
                required
                value={orderForm.quantite}
                onChange={(e) =>
                  setOrderForm((prev) => ({
                    ...prev,
                    quantite: Number(e.target.value) || 0,
                  }))
                }
                className={`${inputBaseClass} font-mono tabular-nums font-bold`}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor={refId} className="font-bold text-slate-700 dark:text-slate-300 block">
              {tr('dashboard.modals.order.refLabel', "Référence de l'Article *")}
            </label>
            <input
              id={refId}
              type="text"
              maxLength={60}
              required
              value={orderForm.ref}
              onChange={(e) => {
                const r = e.target.value;
                const normalized = r.trim().toLowerCase();
                const matched =
                  stockByRefMap?.get(normalized) ??
                  stockItems.find((s) => String(s.ref).toLowerCase() === normalized);
                setOrderForm((prev) => ({
                  ...prev,
                  ref: r,
                  designation: matched?.designation ? matched.designation : prev.designation,
                }));
              }}
              className={`${inputBaseClass} font-mono`}
              placeholder="Ex: ROUL-6204-2RS"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor={designationId} className="font-bold text-slate-700 dark:text-slate-300 block">
              {tr('dashboard.modals.order.designationLabel', 'Désignation / Spécifications')}
            </label>
            <input
              id={designationId}
              type="text"
              value={orderForm.designation}
              onChange={(e) =>
                setOrderForm((prev) => ({ ...prev, designation: e.target.value }))
              }
              className={inputBaseClass}
              placeholder={tr('dashboard.modals.order.designationPlaceholder', 'Description détaillée de la pièce')}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor={supplierId} className="font-bold text-slate-700 dark:text-slate-300 block">
                {tr('dashboard.modals.order.supplierLabel', 'Fournisseur Prévu')}
              </label>
              <input
                id={supplierId}
                type="text"
                value={orderForm.fournisseur}
                onChange={(e) =>
                  setOrderForm((prev) => ({ ...prev, fournisseur: e.target.value }))
                }
                className={inputBaseClass}
                placeholder={tr('dashboard.modals.order.supplierPlaceholder', 'Ex: SKF Maroc, Distributeur')}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={requesterId} className="font-bold text-slate-700 dark:text-slate-300 block">
                {tr('dashboard.modals.order.requesterLabel', 'Demandeur / Responsable')}
              </label>
              <select
                id={requesterId}
                value={orderForm.technicien}
                onChange={(e) =>
                  setOrderForm((prev) => ({ ...prev, technicien: e.target.value }))
                }
                className={inputBaseClass}
              >
                <option value="">
                  {tr('dashboard.modals.order.requesterPlaceholder', 'Sélectionner un responsable...')}
                </option>
                {activeTechnicians.map((tech) => (
                  <option key={tech.id_technician || tech.nom} value={tech.nom}>
                    {tech.nom} ({tech.specialite || 'Tech'})
                  </option>
                ))}
                {activeOperationsChefs.map((chef) => (
                  <option key={chef.id_operation || chef.nom} value={chef.nom}>
                    {chef.nom} (Chef)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor={notesId} className="font-bold text-slate-700 dark:text-slate-300 block">
              {tr('dashboard.modals.order.notesLabel', 'Notes & Justification')}
            </label>
            <textarea
              id={notesId}
              rows={2}
              value={orderForm.commentaire}
              onChange={(e) =>
                setOrderForm((prev) => ({ ...prev, commentaire: e.target.value }))
              }
              className={inputBaseClass}
              placeholder={tr('dashboard.modals.order.notesPlaceholder', 'Justification de la commande...')}
            />
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              {tr('dashboard.modals.cancelBtn', 'Annuler')}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-xs transition flex items-center gap-1.5 cursor-pointer active:scale-98 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>{tr('dashboard.modals.order.confirmBtn', 'Confirmer la Commande')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}

export interface DashboardFormulasModalProps {
  open: boolean;
  t?: TranslateFn;
  formulaTab: 'stock' | 'kpis' | 'autoid';
  setFormulaTab: Dispatch<SetStateAction<'stock' | 'kpis' | 'autoid'>>;
  onClose: () => void;
}

export const DashboardFormulasModal = memo(function DashboardFormulasModal({
  open,
  t,
  formulaTab,
  setFormulaTab,
  onClose,
}: DashboardFormulasModalProps) {
  const idPrefix = useId();
  const titleId = `${idPrefix}-formulas-title`;
  const descId = `${idPrefix}-formulas-desc`;
  const stockTabId = `${idPrefix}-tab-stock`;
  const kpisTabId = `${idPrefix}-tab-kpis`;
  const autoidTabId = `${idPrefix}-tab-autoid`;
  const panelId = `${idPrefix}-formulas-panel`;
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useModalDialogA11y(open, onClose, closeBtnRef);

  if (!open) return null;

  const tr = (key: string, fallback: string) => translateOrFallback(t, key, fallback);

  const activeTabId =
    formulaTab === 'stock' ? stockTabId : formulaTab === 'kpis' ? kpisTabId : autoidTabId;

  const formulaCardBase =
    'bg-slate-50/80 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-700/80 flex flex-col justify-between gap-2 transition';

  const modalContent = (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-slate-950/75 backdrop-blur-xs"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-3xl w-full p-5 space-y-4 max-h-[90vh] flex flex-col"
      >
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/70 flex items-center justify-center text-blue-700 dark:text-blue-400 shrink-0 shadow-2xs">
              <Calculator className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3
                id={titleId}
                className="text-base font-black text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2 flex-wrap"
              >
                <span>
                  {tr(
                    'dashboard.modals.formulas.title',
                    'Formules Excel Miroir — GMAO/EAM Nexus Twin'
                  )}
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 font-bold">
                  Excel Twin
                </span>
              </h3>
              <p id={descId} className="text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  'dashboard.modals.formulas.subtitlePrefix',
                  'Modèle mathématique et formules réelles de calcul issues de'
                )}{' '}
                <code className="font-mono text-slate-700 dark:text-slate-200 font-bold">
                  GMAO_Light_Template_V2_Formules.xlsx
                </code>
              </p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={tr('dashboard.modals.closeAria', 'Fermer la fenêtre')}
            title={tr('dashboard.modals.closeBtn', 'Fermer')}
            className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-slate-100 flex items-center justify-center transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label={tr('dashboard.modals.formulas.title', 'Catégories de formules Excel')}
          className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 p-1 bg-slate-100/90 dark:bg-slate-800/80 rounded-xl shrink-0 border border-slate-200/70 dark:border-slate-700/80"
        >
          <button
            id={stockTabId}
            type="button"
            role="tab"
            aria-selected={formulaTab === 'stock'}
            aria-controls={panelId}
            onClick={() => setFormulaTab('stock')}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 ${
              formulaTab === 'stock'
                ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Package className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{tr('dashboard.modals.formulas.tabStock', '1. Stock & Flux (Mouvements)')}</span>
          </button>

          <button
            id={kpisTabId}
            type="button"
            role="tab"
            aria-selected={formulaTab === 'kpis'}
            aria-controls={panelId}
            onClick={() => setFormulaTab('kpis')}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
              formulaTab === 'kpis'
                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-xs border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{tr('dashboard.modals.formulas.tabKpis', '2. Indicateurs & KPIs (Pilotage)')}</span>
          </button>

          <button
            id={autoidTabId}
            type="button"
            role="tab"
            aria-selected={formulaTab === 'autoid'}
            aria-controls={panelId}
            onClick={() => setFormulaTab('autoid')}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50 ${
              formulaTab === 'autoid'
                ? 'bg-white dark:bg-slate-900 text-purple-700 dark:text-purple-300 shadow-xs border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{tr('dashboard.modals.formulas.tabAutoId', '3. Auto-ID & Séquences')}</span>
          </button>
        </div>

        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={activeTabId}
          className="overflow-y-auto overscroll-contain space-y-3 pr-1 flex-1"
        >
          {formulaTab === 'stock' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className={`${formulaCardBase} hover:border-blue-300 dark:hover:border-blue-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <TrendingUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Total Entrées (Col. F)</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-blue-100/80 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70 shrink-0">
                    Feuille Stock_Actuel!F
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-blue-800 dark:text-blue-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-blue-100 dark:border-blue-900/60 break-all select-all">
                    =SUMIFS(Mouvements!D:D, Mouvements!C:C, [@Ref], Mouvements!E:E, &quot;Entrée&quot;)
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    FR: =SOMME.SI.ENS(Mouvements!D:D; Mouvements!C:C; [@Ref]; Mouvements!E:E; &quot;Entrée&quot;)
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Agrégation conditionnelle multi-critères des réceptions fournisseurs et retours d&apos;atelier pour la référence active.
                </p>
              </div>

              <div className={`${formulaCardBase} hover:border-rose-300 dark:hover:border-rose-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <TrendingDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Total Sorties (Col. G)</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-rose-100/80 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 shrink-0">
                    Feuille Stock_Actuel!G
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-rose-800 dark:text-rose-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-rose-100 dark:border-rose-900/60 break-all select-all">
                    =SUMIFS(Mouvements!D:D, Mouvements!C:C, [@Ref], Mouvements!E:E, &quot;Sortie&quot;)
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    FR: =SOMME.SI.ENS(Mouvements!D:D; Mouvements!C:C; [@Ref]; Mouvements!E:E; &quot;Sortie&quot;)
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Somme automatique de toutes les sorties (interventions curatives, préventives et consommations d&apos;atelier).
                </p>
              </div>

              <div className={`${formulaCardBase} hover:border-emerald-300 dark:hover:border-emerald-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <Package className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Stock Actuel (Col. H)</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 shrink-0">
                    Feuille Stock_Actuel!H
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-emerald-800 dark:text-emerald-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-emerald-100 dark:border-emerald-900/60 break-all select-all">
                    =[@[Stock Initial]] + [@[Entrées]] - [@[Sorties]]
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    Cellules: =E2 + F2 - G2
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Balance en temps réel calculée pour chaque article avec propagation instantanée des flux d&apos;entrées et sorties.
                </p>
              </div>

              <div className={`${formulaCardBase} hover:border-amber-300 dark:hover:border-amber-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Statut d&apos;Alerte (Col. J)</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-100/80 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 shrink-0">
                    Feuille Stock_Actuel!J
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-amber-800 dark:text-amber-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-amber-100 dark:border-amber-900/60 break-all select-all">
                    =IF([@[Stock Actuel]]&lt;=0, &quot;RUPTURE&quot;, IF([@[Stock Actuel]]&lt;=[@[Seuil]], &quot;ALERTE&quot;, &quot;OK&quot;))
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    FR: =SI([@[Stock Actuel]]&lt;=0; &quot;RUPTURE&quot;; SI([@[Stock Actuel]]&lt;=[@[Seuil]]; &quot;ALERTE&quot;; &quot;OK&quot;))
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Déclenchement automatique des seuils critiques et alimentation dynamique de la liste de réapprovisionnement.
                </p>
              </div>
            </div>
          )}

          {formulaTab === 'kpis' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className={`${formulaCardBase} hover:border-blue-300 dark:hover:border-blue-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <Package className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Total Articles au Catalogue</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-blue-100/80 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70 shrink-0">
                    COUNTA
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-blue-800 dark:text-blue-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-blue-100 dark:border-blue-900/60 break-all select-all">
                    =COUNTA(Stock_Actuel!A2:A1000)
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    FR: =NBVAL(Stock_Actuel!A2:A1000)
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Nombre total de références de pièces de rechange enregistrées dans la nomenclature.
                </p>
              </div>

              <div className={`${formulaCardBase} hover:border-emerald-300 dark:hover:border-emerald-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <Layers className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Stock Physique Global (Unités)</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 shrink-0">
                    SUM
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-emerald-800 dark:text-emerald-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-emerald-100 dark:border-emerald-900/60 break-all select-all">
                    =SUM(Stock_Actuel!H2:H1000)
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    FR: =SOMME(Stock_Actuel!H2:H1000)
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Somme cumulative de toutes les unités d&apos;articles présentes physiquement dans le magasin.
                </p>
              </div>

              <div className={`${formulaCardBase} hover:border-rose-300 dark:hover:border-rose-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Articles en Rupture Critique</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-rose-100/80 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 shrink-0">
                    COUNTIF
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-rose-800 dark:text-rose-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-rose-100 dark:border-rose-900/60 break-all select-all">
                    =COUNTIF(Stock_Actuel!J2:J1000, &quot;RUPTURE&quot;)
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    FR: =NB.SI(Stock_Actuel!J2:J1000; &quot;RUPTURE&quot;)
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Nombre d&apos;articles dont le stock actuel est nul ou inférieur à 0 (rupture immédiate).
                </p>
              </div>

              <div className={`${formulaCardBase} hover:border-amber-300 dark:hover:border-amber-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Articles Sous Seuil d&apos;Alerte</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-100/80 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 shrink-0">
                    COUNTIF
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-amber-800 dark:text-amber-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-amber-100 dark:border-amber-900/60 break-all select-all">
                    =COUNTIF(Stock_Actuel!J2:J1000, &quot;ALERTE&quot;)
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    FR: =NB.SI(Stock_Actuel!J2:J1000; &quot;ALERTE&quot;)
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Nombre d&apos;articles dont le stock disponible est inférieur ou égal au seuil de sécurité.
                </p>
              </div>

              <div className={`${formulaCardBase} hover:border-indigo-300 dark:hover:border-indigo-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <Activity className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Volume Total des Mouvements</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-100/80 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/70 shrink-0">
                    COUNTA
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-indigo-800 dark:text-indigo-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-indigo-100 dark:border-indigo-900/60 break-all select-all">
                    =COUNTA(Mouvements!A2:A5000)
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    FR: =NBVAL(Mouvements!A2:A5000)
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Nombre total d&apos;opérations d&apos;entrées et de sorties tracées dans le registre historique.
                </p>
              </div>

              <div className={`${formulaCardBase} hover:border-teal-300 dark:hover:border-teal-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <Factory className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Parc Machines Opérationnel</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-teal-100/80 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800/70 shrink-0">
                    COUNTIF
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-teal-800 dark:text-teal-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-teal-100 dark:border-teal-900/60 break-all select-all">
                    =COUNTIF(Machines_Registered!G:G, &quot;En service&quot;)
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    FR: =NB.SI(Machines_Registered!G:G; &quot;En service&quot;)
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Nombre d&apos;équipements industriels en état de fonctionnement continu.
                </p>
              </div>
            </div>
          )}

          {formulaTab === 'autoid' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className={`${formulaCardBase} hover:border-purple-300 dark:hover:border-purple-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <Zap className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Code Bon de Commande / Sortie</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-purple-100/80 dark:bg-purple-950/70 text-purple-800 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70 shrink-0">
                    Bon-001...
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-purple-800 dark:text-purple-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-purple-100 dark:border-purple-900/60 break-all select-all">
                    =&quot;Bon-&quot; &amp; TEXT(COUNTA(Mouvements!B:B)+1, &quot;000&quot;)
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    FR: =&quot;Bon-&quot; &amp; TEXTE(NBVAL(Mouvements!B:B)+1; &quot;000&quot;)
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Incrémentation automatique du numéro de bon de mouvement avec formatage sur 3 chiffres.
                </p>
              </div>

              <div className={`${formulaCardBase} hover:border-cyan-300 dark:hover:border-cyan-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <UserCheck className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Code Technicien (TECH)</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-cyan-100/80 dark:bg-cyan-950/70 text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800/70 shrink-0">
                    TECH-01...
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-cyan-800 dark:text-cyan-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-cyan-100 dark:border-cyan-900/60 break-all select-all">
                    =&quot;TECH-&quot; &amp; TEXT(COUNTA(Technicians!A:A)+1, &quot;00&quot;)
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    FR: =&quot;TECH-&quot; &amp; TEXTE(NBVAL(Technicians!A:A)+1; &quot;00&quot;)
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Attribution séquentielle des identifiants des techniciens et agents de maintenance.
                </p>
              </div>

              <div className={`${formulaCardBase} hover:border-blue-300 dark:hover:border-blue-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <Zap className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Code Opérateur (OP)</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-blue-100/80 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70 shrink-0">
                    OP-01...
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-blue-800 dark:text-blue-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-blue-100 dark:border-blue-900/60 break-all select-all">
                    =&quot;OP-&quot; &amp; TEXT(COUNTIF(Operations!D:D, &quot;OPERATEUR&quot;)+1, &quot;00&quot;)
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    FR: =&quot;OP-&quot; &amp; TEXTE(NB.SI(Operations!D:D; &quot;OPERATEUR&quot;)+1; &quot;00&quot;)
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Génération automatique des codes d&apos;opérateurs de production sur 2 chiffres.
                </p>
              </div>

              <div className={`${formulaCardBase} hover:border-amber-300 dark:hover:border-amber-700`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">Code Chef d&apos;Équipe (CHEF)</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-100/80 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 shrink-0">
                    CHEF-01...
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-mono text-xs text-amber-800 dark:text-amber-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-amber-100 dark:border-amber-900/60 break-all select-all">
                    =&quot;CHEF-&quot; &amp; TEXT(COUNTIF(Operations!D:D, &quot;CHEF&quot;)+1, &quot;00&quot;)
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 italic pl-1">
                    FR: =&quot;CHEF-&quot; &amp; TEXTE(NB.SI(Operations!D:D; &quot;CHEF&quot;)+1; &quot;00&quot;)
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  Génération automatique des codes de responsables et chefs de postes.
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400 shrink-0">
          <span className="flex items-center gap-1.5 font-mono text-[11px]">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span>
              {tr(
                'dashboard.modals.formulas.footerCompliance',
                '100% Conforme aux spécifications Excel GMAO Template V2'
              )}
            </span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 font-bold text-xs transition cursor-pointer shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            {tr('dashboard.modals.closeBtn', 'Fermer')}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
});
