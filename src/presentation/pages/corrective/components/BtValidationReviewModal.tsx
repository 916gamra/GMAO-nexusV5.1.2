import React, { useState, useMemo, useRef } from 'react';
import { useModalDialogA11y } from '../../../hooks/useModalDialogA11y';
import {
  ShieldCheck,
  X,
  AlertTriangle,
  CheckCircle,
  Package,
  Trash2,
  Wrench,
  Plus,
  FileText,
} from 'lucide-react';
import { INTERVENTION_NATURE_OPTIONS } from '../../../components/common/ValidationStatusBadge';
import { SortieExterneService } from '../../../../application/services/SortieExterneService';
import { useCurrency } from '../../../../utils/currencyService';
import { useWorkspaceProfile } from '../../../../core/workspace/workspaceProfile';
import { useI18n } from '../../../../i18n/I18nContext';
import { useAuth } from '../../../../context/AuthContext';
import { AuthorizationService } from '../../../../core/security/AuthorizationService';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import InterventionReportModal, { hasTechnicalReport } from './InterventionReportModal';
import {
  Iso14224CodingBar,
  type Iso14224CodingMeta,
  type Iso14224CodingValue,
} from './Iso14224CodingBar';

export interface BtValidationReviewModalProps {
  reviewModalBt: any;
  setReviewModalBt: (bt: any) => void;
  resolveTechNom: (bt: any) => string;
  reviewReconciliation: any;
  reviewNature: string;
  setReviewNature: (val: string) => void;
  reviewActionRealisee: string;
  setReviewActionRealisee: (val: string) => void;
  reviewIsoCodes?: Iso14224CodingValue;
  setReviewIsoCodes?: (next: Iso14224CodingValue, meta?: Iso14224CodingMeta) => void;
  reviewPieces: Array<{ ref: string; designation: string; quantite: number }>;
  setReviewPieces: React.Dispatch<
    React.SetStateAction<Array<{ ref: string; designation: string; quantite: number }>>
  >;
  stockItems: any[];
  reviewSkipStockDeduction: boolean;
  setReviewSkipStockDeduction: (val: boolean) => void;
  sortiesExterne: any[];
  handleMarkSortieReturned: (id: string, cout?: number) => void;
  showToast?: (message: string, type?: string) => void;
  reviewNote: string;
  setReviewNote: (val: string) => void;
  handleReviewDecision: (
    decision: 'APPROVED' | 'NEEDS_CLARIFICATION' | 'REJECTED'
  ) => void;
}

export default function BtValidationReviewModal({
  reviewModalBt,
  setReviewModalBt,
  resolveTechNom,
  reviewReconciliation,
  reviewNature,
  setReviewNature,
  reviewActionRealisee,
  setReviewActionRealisee,
  reviewIsoCodes,
  setReviewIsoCodes,
  reviewPieces,
  setReviewPieces,
  stockItems,
  reviewSkipStockDeduction,
  setReviewSkipStockDeduction,
  sortiesExterne,
  handleMarkSortieReturned,
  showToast,
  reviewNote,
  setReviewNote,
  handleReviewDecision,
}: BtValidationReviewModalProps) {
  const { t } = useI18n();
  const { symbol } = useCurrency();
  const workspaceProfile = useWorkspaceProfile();
  const showStockInventory = workspaceProfile.moduleVisibility.showStockInventory;
  const auth = useAuth();
  const user = auth?.user ?? auth?.currentUser ?? null;
  const isStandaloneWithoutProvider = !auth || auth.__isFallbackContext === true;
  const canEditTechnicalReport =
    isStandaloneWithoutProvider ||
    (Boolean(user) &&
      !AuthorizationService.isReadOnly(user) &&
      (AuthorizationService.hasPermission(user, 'corrective.execute') ||
        AuthorizationService.hasPermission(user, 'corrective.manage')));
  const machines = useGmaoStore((s) => s.machines || []);
  const correctiveInterventions = useGmaoStore((s) => s.correctiveInterventions || []);
  const handleSaveInterventionReport = useGmaoStore((s) => s.handleSaveInterventionReport);

  const [pdrSearch, setPdrSearch] = useState('');
  const [selectedPdrRef, setSelectedPdrRef] = useState('');
  const [selectedPdrQty, setSelectedPdrQty] = useState<number>(1);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useModalDialogA11y({
    open: Boolean(reviewModalBt),
    onClose: () => setReviewModalBt(null),
    dialogRef,
  });

  const liveReviewBt = useMemo(() => {
    if (!reviewModalBt) return null;
    const targetId = String(reviewModalBt.id ?? reviewModalBt.num_bt ?? '').trim().toUpperCase();
    const storeMatch = correctiveInterventions.find(
      (i: any) =>
        String(i?.id ?? '').trim().toUpperCase() === targetId ||
        String(i?.num_bt ?? '').trim().toUpperCase() === targetId
    );
    const base = storeMatch || reviewModalBt;
    return {
      ...base,
      action_realisee: reviewActionRealisee || base.action_realisee,
      subsystem_code: reviewIsoCodes?.subsystem_code || base.subsystem_code,
      failure_mode_code: reviewIsoCodes?.failure_mode_code || base.failure_mode_code,
      failure_cause_code: reviewIsoCodes?.failure_cause_code || base.failure_cause_code,
      maintenance_action_code:
        reviewIsoCodes?.maintenance_action_code || base.maintenance_action_code,
      pieces_utilisees: reviewPieces.length > 0 ? reviewPieces : base.pieces_utilisees,
    };
  }, [reviewModalBt, correctiveInterventions, reviewActionRealisee, reviewIsoCodes, reviewPieces]);

  const reviewMachine = useMemo(() => {
    const code = String(reviewModalBt?.code_machine || '').trim().toUpperCase();
    if (!code) return null;
    return (
      machines.find(
        (m: any) =>
          String(m?.id_machine_registered || m?.id || m?.code || '')
            .trim()
            .toUpperCase() === code
      ) || null
    );
  }, [machines, reviewModalBt?.code_machine]);

  const reviewHasReport = hasTechnicalReport(liveReviewBt || reviewModalBt);

  const filteredStockOptions = useMemo(() => {
    const q = pdrSearch.trim().toLowerCase();
    const list = (stockItems || []).filter((s: any) => {
      const ref = String(s?.ref || s?.code_article || '').trim();
      if (!ref) return false;
      if (!q) return true;
      const des = String(s?.designation || s?.nom || '').toLowerCase();
      return ref.toLowerCase().includes(q) || des.includes(q);
    });
    return list.slice(0, 80);
  }, [stockItems, pdrSearch]);

  const handleAddMissingPdr = () => {
    const cleanRef = String(selectedPdrRef || '').trim();
    if (!cleanRef) {
      showToast?.('Sélectionnez une pièce de rechange du catalogue à ajouter.', 'warning');
      return;
    }
    const matched = (stockItems || []).find(
      (s: any) =>
        String(s?.ref || s?.code_article || '').trim().toUpperCase() === cleanRef.toUpperCase()
    );
    const canonicalRef = String(matched?.ref || matched?.code_article || cleanRef).trim();
    const designation = String(matched?.designation || matched?.nom || canonicalRef).trim();
    const qtyToAdd = Math.max(1, Math.round(Number(selectedPdrQty) || 1));

    setReviewPieces((prev) => {
      const existingIdx = prev.findIndex(
        (p) => String(p.ref || '').trim().toUpperCase() === canonicalRef.toUpperCase()
      );
      if (existingIdx >= 0) {
        return prev.map((p, i) =>
          i === existingIdx ? { ...p, quantite: Number(p.quantite || 0) + qtyToAdd } : p
        );
      }
      return [...prev, { ref: canonicalRef, designation, quantite: qtyToAdd }];
    });

    setSelectedPdrRef('');
    setSelectedPdrQty(1);
    setPdrSearch('');
  };

  if (!reviewModalBt) return null;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Contrôle et Validation de Clôture BT"
      data-testid="maker-checker-review-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Fermer la fenêtre"
        onClick={() => setReviewModalBt(null)}
        className="fixed inset-0 -z-10 bg-transparent border-0 p-0 m-0 cursor-default"
      />
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="bg-gradient-to-r from-purple-600/10 via-purple-500/5 to-transparent p-5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-purple-600 text-white flex items-center justify-center shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 tracking-tight">
                Contrôle &amp; Validation de Clôture BT (Maker-Checker)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Bon de Travail :{' '}
                <b className="font-mono text-purple-900">
                  {reviewModalBt.num_bt || reviewModalBt.id}
                </b>{' '}
                • Machine :{' '}
                <b className="font-mono text-slate-900">{reviewModalBt.code_machine}</b>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canEditTechnicalReport && Boolean(reviewModalBt?.id) && (
              <button
                type="button"
                data-testid="review-open-technical-report-btn"
                onClick={() => setReportModalOpen(true)}
                className="px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                title={t('corrective.report.open_action', 'Rapport technique')}
              >
                <FileText className="w-3.5 h-3.5 text-blue-700" />
                <span>{t('corrective.report.open_action', 'Rapport technique')}</span>
                <span
                  data-testid="review-technical-report-badge"
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold border ${
                    reviewHasReport
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {reviewHasReport
                    ? t('corrective.report.badge_present', 'Rapport OK')
                    : t('corrective.report.badge_missing', 'Sans rapport')}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setReviewModalBt(null)}
              className="w-8 h-8 rounded-full border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer shadow-2xs"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto text-xs text-slate-700">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Soumis par</span>
              <span className="font-bold text-slate-900 block truncate">
                {reviewModalBt.submitted_by_name || resolveTechNom(reviewModalBt)}
              </span>
              <span className="text-[10.5px] text-slate-500 font-mono">
                {reviewModalBt.submitted_by_id || 'Technicien'}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">
                Temps Ouvré Proposé
              </span>
              <span className="font-mono font-bold text-emerald-700 text-sm block">
                {reviewModalBt.temps_intervention_propose ||
                  reviewModalBt.temps_intervention_calc ||
                  reviewModalBt.temps_intervention ||
                  '00:00'}
              </span>
              <span className="text-[10.5px] text-slate-400 font-mono">
                Fin: {reviewModalBt.heure_fin_proposee || '—'}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200">
              <span className="text-[10px] font-bold text-purple-700 uppercase block">
                N° Bon Saisi Terrain
              </span>
              <span className="font-mono font-bold text-purple-950 text-sm block">
                {reviewModalBt.num_bon_saisi_par_tech || 'Non renseigné'}
              </span>
              <span className="text-[10.5px] text-purple-600">Déclaration technicien</span>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <span className="text-[10px] font-bold text-emerald-700 uppercase block">
                Bon Officiel Généré
              </span>
              <span className="font-mono font-bold text-emerald-950 text-sm block">
                BS-BT-{reviewModalBt.num_bt || reviewModalBt.id}
              </span>
              <span className="text-[10.5px] text-emerald-700">À l’approbation</span>
            </div>
          </div>

          {/* V4 Smart Reconciliation Banner */}
          {reviewReconciliation && (
            <div
              data-testid="v4-reconciliation-panel"
              className={`p-3.5 rounded-2xl border space-y-2 ${
                reviewReconciliation.hasCritical
                  ? 'bg-rose-50/90 border-rose-300 text-rose-950'
                  : reviewReconciliation.hasWarning
                  ? 'bg-amber-50/90 border-amber-300 text-amber-950'
                  : 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5">
                  {reviewReconciliation.hasWarning ? (
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        reviewReconciliation.hasCritical ? 'text-rose-600' : 'text-amber-600'
                      }`}
                    />
                  ) : (
                    <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  Contrôle Automatique de Concordance
                </span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-white/80 border border-current/20">
                  {reviewReconciliation.alerts.length === 0
                    ? '0 anomalie détectée'
                    : `${reviewReconciliation.alerts.length} alerte(s)`}
                </span>
              </div>

              {reviewReconciliation.alerts.length > 0 ? (
                <div className="space-y-1.5">
                  {reviewReconciliation.alerts.map((alert: any, idx: number) => (
                    <div
                      key={`${alert.code}-${idx}`}
                      className={`px-3 py-2 rounded-xl border text-[11px] flex items-start justify-between gap-2 ${
                        alert.severity === 'critical'
                          ? 'bg-white border-rose-200 text-rose-900'
                          : 'bg-white border-amber-200 text-amber-900'
                      }`}
                    >
                      <div>
                        <span className="font-black mr-1.5">{alert.title} :</span>
                        <span className="font-medium">{alert.detail}</span>
                      </div>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[9.5px] font-mono font-black shrink-0 ${
                          alert.severity === 'critical'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {alert.code}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-emerald-800 font-medium">
                  Aucune anomalie de stock, de doublon de bon magasin ou de réservation concurrente détectée.
                </p>
              )}
            </div>
          )}

          {/* Editable Nature d'intervention & Travail Réalisé */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                Nature de l&apos;intervention
              </label>
              <select
                data-testid="bt-review-nature-select"
                value={reviewNature}
                onChange={(e) => setReviewNature(e.target.value)}
                className="w-full py-2.5 px-3 text-xs font-bold rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-purple-400 focus:outline-hidden"
              >
                <option value="">-- Non spécifiée (Autre) --</option>
                {INTERVENTION_NATURE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.shortLabel})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                Travail Réalisé / Rapport Technique (Col K)
              </label>
              <input
                type="text"
                value={reviewActionRealisee}
                onChange={(e) => setReviewActionRealisee(e.target.value)}
                className="w-full py-2.5 px-3.5 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-purple-400 focus:outline-hidden"
              />
            </div>
          </div>

          {/* ISO 14224 4-Axis Failure Coding (Supervisor verification / completion before closure) */}
          {reviewIsoCodes && setReviewIsoCodes && (
            <div className="space-y-2">
              {workspaceProfile.preset === 'TEAM_FULL' &&
                (!reviewIsoCodes.failure_mode_code || !reviewIsoCodes.failure_cause_code) && (
                  <div
                    data-testid="review-iso14224-governance-warning"
                    className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      Gouvernance Équipe Complète (ISO 14224) : renseignez le Mode et la Cause racine pour alimenter le Pareto fiabilité sans BT non codé.
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-mono font-bold text-[10px] shrink-0">
                      Recommandé avant clôture
                    </span>
                  </div>
                )}
              <Iso14224CodingBar
                compact
                testIdPrefix="review-iso14224"
                subtitle={
                  workspaceProfile.preset === 'TEAM_FULL'
                    ? 'Gouvernance Équipe Complète : vérifiez ou complétez les codes ISO 14224 avant clôture officielle'
                    : 'Mode Solo Expert : codification ISO 14224 optionnelle (alimente le Pareto Causes Racines)'
                }
                componentId={reviewModalBt.id_composant}
                componentName={reviewModalBt.nom_composant}
                typePanne={reviewModalBt.type_panne}
                value={reviewIsoCodes}
                onChange={(next, meta) => setReviewIsoCodes(next, meta)}
              />
            </div>
          )}

          {/* Proposed PDR List & Stock Verification */}
          <div className="p-4 rounded-2xl bg-cyan-50/50 border border-cyan-200/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-cyan-950 flex items-center gap-1.5">
                <Package className="w-4 h-4 text-cyan-700" />
                Pièces de Rechange Proposées ({reviewPieces.length})
              </span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-cyan-100 text-cyan-900">
                Déstockage uniquement sur Approbation
              </span>
            </div>

            {reviewPieces.length > 0 ? (
              <div className="space-y-2">
                {reviewPieces.map((piece, idx) => {
                  const stockMatch = (stockItems || []).find(
                    (s: any) =>
                      String(s.ref || s.code_article || '').trim().toUpperCase() ===
                      String(piece.ref || '').trim().toUpperCase()
                  );
                  const dispo = stockMatch
                    ? stockMatch.stockActuel ?? stockMatch.stock_actuel ?? stockMatch.quantite ?? 0
                    : 0;
                  const isShort = Number(piece.quantite || 0) > Number(dispo);

                  return (
                    <div
                      key={`${piece.ref}-${idx}`}
                      className="p-2.5 rounded-xl bg-white border border-cyan-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-bold text-cyan-950 bg-cyan-50 px-2 py-0.5 rounded border border-cyan-300">
                          {piece.ref}
                        </span>
                        <span className="font-semibold text-slate-800 truncate">
                          {piece.designation || stockMatch?.designation || piece.ref}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {showStockInventory && (
                          <span
                            className={`font-mono text-[10.5px] font-bold px-2 py-0.5 rounded border ${
                              isShort
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            Dispo: {dispo}
                          </span>
                        )}
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] font-bold text-slate-500">Qté:</span>
                          <input
                            type="number"
                            min={1}
                            value={piece.quantite}
                            onChange={(e) => {
                              const nextQty = Math.max(1, Number(e.target.value) || 1);
                              setReviewPieces((prev) =>
                                prev.map((p, i) => (i === idx ? { ...p, quantite: nextQty } : p))
                              );
                            }}
                            className="w-16 py-1 px-2 text-xs font-mono font-bold rounded-lg border border-cyan-300 bg-white text-center"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setReviewPieces((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Retirer cette pièce de la validation"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500 italic">
                Aucune pièce de rechange déclarée sur cette intervention (clôture sans mouvement stock).
              </p>
            )}

            {/* Supervisor: Add Missing PDR from Catalog (Maker-Checker Edit) */}
            {(stockItems || []).length > 0 && (
              <div
                data-testid="review-add-pdr-panel"
                className="pt-2.5 border-t border-cyan-200/80 space-y-2"
              >
                <span className="text-[10.5px] font-black uppercase tracking-wider text-cyan-900 block">
                  + Ajouter une pièce manquante (Catalogue Stock)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    data-testid="review-add-pdr-search"
                    value={pdrSearch}
                    onChange={(e) => setPdrSearch(e.target.value)}
                    placeholder="Filtrer réf. ou désignation..."
                    className="sm:col-span-4 py-1.5 px-2.5 text-xs rounded-lg border border-cyan-300 bg-white focus:outline-hidden focus:border-cyan-500"
                  />
                  <select
                    data-testid="review-add-pdr-select"
                    value={selectedPdrRef}
                    onChange={(e) => setSelectedPdrRef(e.target.value)}
                    className="sm:col-span-5 py-1.5 px-2 text-xs font-semibold rounded-lg border border-cyan-300 bg-white focus:outline-hidden focus:border-cyan-500"
                  >
                    <option value="">-- Sélectionner une PDR ({filteredStockOptions.length}) --</option>
                    {filteredStockOptions.map((s: any) => {
                      const ref = String(s.ref || s.code_article || '').trim();
                      const dispo = s.stockActuel ?? s.stock_actuel ?? s.quantite ?? 0;
                      return (
                        <option key={ref} value={ref}>
                          {ref} — {s.designation || s.nom || ref}
                          {showStockInventory ? ` (Dispo: ${dispo})` : ''}
                        </option>
                      );
                    })}
                  </select>
                  <input
                    type="number"
                    min={1}
                    data-testid="review-add-pdr-qty"
                    value={selectedPdrQty}
                    onChange={(e) => setSelectedPdrQty(Math.max(1, Number(e.target.value) || 1))}
                    className="sm:col-span-1 py-1.5 px-2 text-xs font-mono font-bold rounded-lg border border-cyan-300 bg-white text-center"
                    aria-label="Quantité PDR à ajouter"
                  />
                  <button
                    type="button"
                    data-testid="review-add-pdr-btn"
                    onClick={handleAddMissingPdr}
                    disabled={!selectedPdrRef}
                    className="sm:col-span-2 py-1.5 px-2.5 rounded-lg bg-cyan-700 hover:bg-cyan-800 disabled:bg-slate-300 text-white font-bold text-xs flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter</span>
                  </button>
                </div>
              </div>
            )}

            {reviewPieces.length > 0 && (
              <label className="flex items-start gap-2 pt-2 border-t border-cyan-200/80 text-xs text-cyan-950 cursor-pointer select-none">
                <input
                  type="checkbox"
                  data-testid="bt-review-skip-stock-checkbox"
                  checked={reviewSkipStockDeduction}
                  onChange={(e) => setReviewSkipStockDeduction(e.target.checked)}
                  className="mt-0.5 rounded border-cyan-400 text-cyan-700 focus:ring-cyan-500"
                />
                <span>
                  <strong className="font-black">
                    ✅ Bon de sortie déjà déstocké au magasin
                  </strong>{' '}
                  — Imputer le coût PDR sur la machine sans créer de 2e mouvement de stock.
                </span>
              </label>
            )}
          </div>

          {/* CORRECTIVE-ATELIER-P0: Linked Workshop / External Orders in Review Modal */}
          {(() => {
            const linkedOrders = SortieExterneService.getLinkedOrdersForBt(
              reviewModalBt,
              sortiesExterne
            );
            if (linkedOrders.length === 0) return null;
            return (
              <div
                data-testid="review-workshop-orders-panel"
                className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200/90 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-indigo-950 flex items-center gap-1.5">
                    <Wrench className="w-4 h-4 text-indigo-700" />
                    Bon(s) d’Atelier / Externe associé(s) ({linkedOrders.length})
                  </span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900">
                    Coût Atelier inclus à la clôture
                  </span>
                </div>
                <div className="space-y-2">
                  {linkedOrders.map((ord: any) => {
                    const isOpen = SortieExterneService.isWorkshopOrderOpen(ord.etat);
                    return (
                      <div
                        key={ord.id || ord.code}
                        className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                          isOpen
                            ? 'bg-amber-50 border-amber-300 text-amber-950'
                            : 'bg-emerald-50 border-emerald-300 text-emerald-950'
                        }`}
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-black px-2 py-0.5 rounded bg-white border border-current/20">
                            {ord.code}
                          </span>
                          <span className="font-bold">
                            {ord.nature_travail || ord.type_probleme}
                          </span>
                          <span className="text-[11px] opacity-80">
                            • {ord.fournisseur_externe}
                          </span>
                          {workspaceProfile.moduleVisibility.showFinance && (
                            <span className="font-mono font-bold text-[11px] bg-white/80 px-2 py-0.5 rounded">
                              {Number(ord.cout_bobinage || 0).toLocaleString()} {symbol}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                              isOpen
                                ? 'bg-amber-100 text-amber-900 border-amber-300'
                                : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            }`}
                          >
                            {ord.etat}
                          </span>
                          {isOpen && (
                            <button
                              type="button"
                              data-testid={`review-receive-workshop-${ord.code}`}
                              onClick={() => {
                                handleMarkSortieReturned(ord.id, ord.cout_bobinage);
                                showToast?.(
                                  `Bon ${ord.code} réceptionné (Retourné OK). Vous pouvez approuver la clôture du BT.`,
                                  'success'
                                );
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer transition shadow-2xs"
                            >
                              Réceptionner OK
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Validation / Clarification Note */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
              Note du Responsable / Motif de Clarification (Visible par le technicien)
            </label>
            <input
              type="text"
              data-testid="review-validation-note-input"
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder="Ex: Vérifier la quantité du roulement 6205 ou le N° de bon magasin..."
              className="w-full py-2.5 px-3.5 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-purple-400 focus:outline-hidden"
            />
          </div>
        </div>

        {/* Footer Decision Actions */}
        <div className="bg-slate-50 p-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              data-testid="review-clarify-btn"
              onClick={() => handleReviewDecision('NEEDS_CLARIFICATION')}
              className="px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-xs transition cursor-pointer flex-1 sm:flex-initial"
            >
              Demander Clarification
            </button>
            <button
              type="button"
              data-testid="review-reject-btn"
              onClick={() => handleReviewDecision('REJECTED')}
              className="px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 font-bold text-xs transition cursor-pointer flex-1 sm:flex-initial"
            >
              Rejeter
            </button>
          </div>

          <button
            type="button"
            data-testid="review-approve-btn"
            onClick={() => handleReviewDecision('APPROVED')}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition cursor-pointer shadow-md shadow-emerald-600/20 flex items-center justify-center gap-1.5 w-full sm:w-auto"
          >
            <CheckCircle className="w-4 h-4" />
            <span>Approuver &amp; Clôturer (Déduire Stock)</span>
          </button>
        </div>
      </div>

      <InterventionReportModal
        isOpen={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        intervention={liveReviewBt}
        machine={reviewMachine}
        technicianName={resolveTechNom(reviewModalBt)}
        onSaveReport={handleSaveInterventionReport}
        showToast={showToast as any}
      />
    </div>
  );
}
