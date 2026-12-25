import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  History,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useModalDialogA11y } from '../../../hooks/useModalDialogA11y';
import { useCurrency } from '../../../../utils/currencyService';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { useAuth } from '../../../../context/AuthContext';
import type { IMouvement, IStockItem } from '../../../../types/domain';
import {
  CYCLE_COUNT_SCOPE_LABELS,
  evaluateCycleCountSession,
  generateCycleCountSession,
  loadCycleCountSessions,
  saveCycleCountSessions,
  type CycleCountScope,
  type CycleCountSession,
} from '../../../../domain/stock/cycleCountService';

export interface StockCycleCountModalProps {
  isOpen: boolean;
  onClose: () => void;
  stockItems: IStockItem[];
  mouvements: IMouvement[];
  emplacements: string[];
  showToast?: ((message: string, type?: 'success' | 'error' | 'warning' | 'info') => void) | null;
}

export default function StockCycleCountModal({
  isOpen,
  onClose,
  stockItems,
  mouvements,
  emplacements,
  showToast,
}: StockCycleCountModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const { symbol } = useCurrency();
  const { user } = useAuth();
  const handleBatchPhysicalInventory = useGmaoStore((s) => s.handleBatchPhysicalInventory);
  const appendAuditEvent = useGmaoStore((s) => s.appendAuditEvent);

  const [activeTab, setActiveTab] = useState<'CAMPAIGN' | 'HISTORY'>('CAMPAIGN');
  const [scope, setScope] = useState<CycleCountScope>('CLASS_A_CRITICAL');
  const [selectedEmplacement, setSelectedEmplacement] = useState<string>('');
  const [tolerancePct, setTolerancePct] = useState<number>(2);
  const [reason, setReason] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [history, setHistory] = useState<CycleCountSession[]>(() => loadCycleCountSessions());

  const actorName = String(user?.nom || user?.name || user?.username || 'Magasinier').trim();

  const [session, setSession] = useState<CycleCountSession>(() =>
    generateCycleCountSession({
      stockItems,
      mouvements,
      scope: 'CLASS_A_CRITICAL',
      tolerancePct: 2,
      actorName,
    })
  );

  useModalDialogA11y({
    open: isOpen,
    onClose,
    dialogRef,
  });

  const evaluation = useMemo(() => evaluateCycleCountSession(session), [session]);

  if (!isOpen) return null;

  const handleGenerate = (nextScope = scope, nextEmpl = selectedEmplacement, nextTol = tolerancePct) => {
    setErrorMsg('');
    const fresh = generateCycleCountSession({
      stockItems,
      mouvements,
      scope: nextScope,
      emplacement: nextScope === 'EMPLACEMENT' ? nextEmpl : undefined,
      tolerancePct: nextTol,
      actorName,
    });
    setSession(fresh);
  };

  const handleCountChange = (ref: string, rawVal: string) => {
    const parsed = rawVal.trim() === '' ? null : Number(rawVal);
    setSession((prev) => ({
      ...prev,
      lines: prev.lines.map((line) =>
        line.ref === ref
          ? {
              ...line,
              countedQty:
                parsed !== null && Number.isFinite(parsed) && parsed >= 0 ? parsed : null,
            }
          : line
      ),
    }));
  };

  const handleConfirmAllTheoretical = () => {
    setSession((prev) => ({
      ...prev,
      lines: prev.lines.map((line) => ({
        ...line,
        countedQty: line.countedQty !== null ? line.countedQty : line.theoreticalQty,
      })),
    }));
  };

  const handleReconcile = () => {
    setErrorMsg('');
    if (evaluation.countedLines === 0) {
      setErrorMsg('Saisissez au moins une quantité comptée avant de valider la campagne.');
      return;
    }
    const cleanReason =
      reason.trim() ||
      `Inventaire tournant ${CYCLE_COUNT_SCOPE_LABELS[session.scope]} (${session.id})`;
    if (evaluation.discrepancyLines > 0 && reason.trim().length < 3) {
      setErrorMsg('Un motif de rapprochement (min. 3 caractères) est obligatoire en cas d’écart.');
      return;
    }

    let adjustedCount = 0;
    if (evaluation.batchEntries.length > 0) {
      const res = handleBatchPhysicalInventory({
        entries: evaluation.batchEntries,
        reason: cleanReason,
        actorRole: user?.role,
        actorId: user?.id ? String(user.id) : undefined,
        actorName,
      });
      if (!res.success) {
        setErrorMsg(res.reason || 'Rapprochement refusé par la gouvernance stock.');
        return;
      }
      adjustedCount = res.adjustedCount;
    }

    const reconciledAt = new Date().toISOString();
    const reconciledSession: CycleCountSession = {
      ...session,
      status: 'RECONCILED',
      reconciledAt,
      reason: cleanReason,
      summary: {
        totalLines: evaluation.totalLines,
        countedLines: evaluation.countedLines,
        matchedLines: evaluation.matchedLines,
        discrepancyLines: evaluation.discrepancyLines,
        outOfToleranceLines: evaluation.outOfToleranceLines,
        accuracyPct: evaluation.accuracyPct,
        netVarianceUnits: evaluation.netVarianceUnits,
        netVarianceValueMad: evaluation.netVarianceValueMad,
        grossAbsVarianceValueMad: evaluation.grossAbsVarianceValueMad,
        adjustedCount,
      },
    };

    const nextHistory = saveCycleCountSessions([reconciledSession, ...history]);
    setHistory(nextHistory);

    appendAuditEvent({
      actionType: 'CYCLE_COUNT_RECONCILED',
      entityType: 'CYCLE_COUNT_SESSION',
      entityId: reconciledSession.id,
      before: null,
      after: {
        scope: reconciledSession.scope,
        tolerancePct: reconciledSession.tolerancePct,
        countedLines: evaluation.countedLines,
        adjustedCount,
        accuracyPct: evaluation.accuracyPct,
        outOfToleranceLines: evaluation.outOfToleranceLines,
        netVarianceUnits: evaluation.netVarianceUnits,
        netVarianceValueMad: evaluation.netVarianceValueMad,
        reason: cleanReason,
      },
      meta: {
        summary: `Inventaire tournant ${reconciledSession.id} clôturé — IRA ${evaluation.accuracyPct}% (${adjustedCount} ajustement(s))`,
      },
    });

    showToast?.(
      `Campagne ${reconciledSession.id} rapprochée : IRA ${evaluation.accuracyPct}% · ${adjustedCount} ajustement(s) émis.`,
      'success'
    );
    setReason('');
    setActiveTab('HISTORY');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Inventaire Tournant ABC & Rapprochement IRA"
        tabIndex={-1}
        data-testid="stock-cycle-count-modal"
        className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-5xl w-full p-5 sm:p-6 space-y-4 my-6 focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="nexus-icon-box w-10 h-10 rounded-2xl flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-slate-100">
                Inventaire Tournant ABC &amp; Audit Fiabilité Stock (IRA)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Comptage ciblé sans arrêt d&apos;usine · Ajustements tracés via mouvements{' '}
                <code className="font-mono font-bold">INVENTAIRE</code>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('CAMPAIGN')}
            className={`px-3 py-1.5 rounded-xl font-black inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'CAMPAIGN'
                ? 'bg-cyan-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Campagne Active ({session.lines.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('HISTORY')}
            className={`px-3 py-1.5 rounded-xl font-black inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'HISTORY'
                ? 'bg-cyan-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Historique IRA ({history.length})</span>
          </button>
        </div>

        {activeTab === 'CAMPAIGN' ? (
          <div className="space-y-4">
            {/* Campaign Parameters */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-2xl border border-slate-200/80 dark:border-slate-700 text-xs items-end">
              <div className="sm:col-span-5">
                <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase text-[10.5px] mb-1">
                  Périmètre de comptage (ABC / Zone)
                </label>
                <select
                  value={scope}
                  onChange={(e) => {
                    const next = e.target.value as CycleCountScope;
                    setScope(next);
                    handleGenerate(next, selectedEmplacement, tolerancePct);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-100"
                >
                  {(Object.keys(CYCLE_COUNT_SCOPE_LABELS) as CycleCountScope[]).map((k) => (
                    <option key={k} value={k}>
                      {CYCLE_COUNT_SCOPE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              {scope === 'EMPLACEMENT' && (
                <div className="sm:col-span-3">
                  <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase text-[10.5px] mb-1">
                    Emplacement
                  </label>
                  <select
                    value={selectedEmplacement}
                    onChange={(e) => {
                      setSelectedEmplacement(e.target.value);
                      handleGenerate('EMPLACEMENT', e.target.value, tolerancePct);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-100"
                  >
                    <option value="">Tous emplacements</option>
                    {emplacements.map((emp) => (
                      <option key={emp} value={emp}>
                        {emp}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={scope === 'EMPLACEMENT' ? 'sm:col-span-2' : 'sm:col-span-3'}>
                <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase text-[10.5px] mb-1">
                  Tolérance écart (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={tolerancePct}
                  onChange={(e) => {
                    const nextTol = Math.max(0, Number(e.target.value) || 0);
                    setTolerancePct(nextTol);
                    setSession((prev) => ({ ...prev, tolerancePct: nextTol }));
                  }}
                  className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className={scope === 'EMPLACEMENT' ? 'sm:col-span-2' : 'sm:col-span-4'}>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleGenerate()}
                    className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Régénérer</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmAllTheoretical}
                    title="Pré-remplir les lignes non saisies avec le stock théorique"
                    className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800 font-bold text-emerald-800 dark:text-emerald-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>= Théo</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Live IRA Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                  Avancement
                </div>
                <div className="text-lg font-black text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-0.5">
                  {evaluation.countedLines} / {evaluation.totalLines}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                  Fiabilité Stock (IRA)
                </div>
                <div
                  data-testid="cycle-count-ira-value"
                  className={`text-lg font-black font-mono tabular-nums mt-0.5 ${
                    evaluation.accuracyPct >= 95
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : evaluation.accuracyPct >= 85
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {evaluation.accuracyPct}%
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                  Hors Tolérance (&gt;{session.tolerancePct}%)
                </div>
                <div
                  className={`text-lg font-black font-mono tabular-nums mt-0.5 ${
                    evaluation.outOfToleranceLines > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {evaluation.outOfToleranceLines}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                  Écart Net Financier
                </div>
                <div
                  className={`text-lg font-black font-mono tabular-nums mt-0.5 ${
                    evaluation.netVarianceValueMad < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : evaluation.netVarianceValueMad > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {evaluation.netVarianceValueMad > 0 ? '+' : ''}
                  {evaluation.netVarianceValueMad.toLocaleString('fr-FR')} {symbol}
                </div>
              </div>
            </div>

            {/* Count Table */}
            <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
              <div className="max-h-72 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black uppercase text-[10.5px] sticky top-0">
                    <tr>
                      <th className="text-left px-3 py-2">Réf.</th>
                      <th className="text-left px-3 py-2">Désignation</th>
                      <th className="text-left px-3 py-2">Empl.</th>
                      <th className="text-right px-3 py-2">Théorique</th>
                      <th className="text-right px-3 py-2 w-28">Compté</th>
                      <th className="text-right px-3 py-2">Écart</th>
                      <th className="text-center px-3 py-2">Audit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {session.lines.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-4 py-8 text-center text-slate-400 italic"
                        >
                          Aucun article actif ne correspond à ce périmètre.
                        </td>
                      </tr>
                    ) : (
                      session.lines.map((line) => {
                        const ev = evaluation.lineEvaluations[line.ref.toUpperCase()];
                        return (
                          <tr
                            key={line.ref}
                            className={
                              ev?.isOutOfTolerance
                                ? 'bg-rose-50/60 dark:bg-rose-950/20'
                                : ev?.isCounted && ev.isMatched
                                ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
                                : 'bg-white dark:bg-slate-900'
                            }
                          >
                            <td className="px-3 py-2 font-mono font-black text-slate-800 dark:text-slate-100">
                              {line.ref}
                            </td>
                            <td className="px-3 py-2 text-slate-700 dark:text-slate-200 max-w-xs truncate">
                              {line.designation}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-500 dark:text-slate-400">
                              {line.emplacement}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-slate-800 dark:text-slate-100">
                              {line.theoreticalQty}
                            </td>
                            <td className="px-3 py-1.5 text-right">
                              <input
                                type="number"
                                min={0}
                                step="any"
                                aria-label={`Quantité comptée ${line.ref}`}
                                value={line.countedQty === null ? '' : line.countedQty}
                                onChange={(e) => handleCountChange(line.ref, e.target.value)}
                                placeholder={String(line.theoreticalQty)}
                                className="w-24 px-2 py-1 text-right rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-black tabular-nums text-slate-900 dark:text-slate-100"
                              />
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                                !ev?.isCounted
                                  ? 'text-slate-400'
                                  : ev.varianceUnits === 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : ev.varianceUnits < 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-sky-600 dark:text-sky-400'
                              }`}
                            >
                              {!ev?.isCounted
                                ? '—'
                                : `${ev.varianceUnits > 0 ? '+' : ''}${ev.varianceUnits} (${
                                    ev.varianceValueMad > 0 ? '+' : ''
                                  }${ev.varianceValueMad} ${symbol})`}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {!ev?.isCounted ? (
                                <span className="text-[10px] text-slate-400 font-bold">À compter</span>
                              ) : ev.isMatched ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-black text-[10px]">
                                  <CheckCircle2 className="w-3 h-3" /> OK
                                </span>
                              ) : ev.isOutOfTolerance ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 font-black text-[10px]">
                                  <AlertTriangle className="w-3 h-3" /> {ev.variancePct}%
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold text-[10px]">
                                  Toléré ({ev.variancePct}%)
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Footer / Reconciliation Action */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  evaluation.discrepancyLines > 0
                    ? 'Motif obligatoire des écarts (ex: Casse magasin, sortie non saisie)...'
                    : 'Commentaire de campagne (optionnel)...'
                }
                className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-100"
              />
              <div className="flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Fermer
                </button>
                <button
                  type="button"
                  onClick={handleReconcile}
                  disabled={evaluation.countedLines === 0}
                  data-testid="cycle-count-reconcile-btn"
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 disabled:opacity-40 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    Valider &amp; Rapprocher ({evaluation.batchEntries.length} ajustement
                    {evaluation.batchEntries.length > 1 ? 's' : ''})
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Tab 2: Reconciled History */
          <div className="space-y-2.5 max-h-96 overflow-y-auto">
            {history.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 italic">
                Aucune campagne d&apos;inventaire tournant clôturée pour le moment.
              </div>
            ) : (
              history.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between flex-wrap gap-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-black text-slate-900 dark:text-slate-100">
                        {item.id}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-cyan-100 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-200 font-bold text-[10.5px]">
                        {CYCLE_COUNT_SCOPE_LABELS[item.scope] || item.scope}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {String(item.reconciledAt || item.createdAt).slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      Par <strong>{item.actorName}</strong> — {item.reason || 'Audit périodique'}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                    <div className="text-right">
                      <div className="text-[10px] text-slate-500 uppercase">IRA</div>
                      <div className="font-black text-emerald-600 dark:text-emerald-400">
                        {item.summary?.accuracyPct ?? 100}%
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-500 uppercase">Ajustés</div>
                      <div className="font-black text-slate-800 dark:text-slate-100">
                        {item.summary?.adjustedCount ?? 0} / {item.summary?.countedLines ?? item.lines.length}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-500 uppercase">Écart Net</div>
                      <div
                        className={`font-black ${
                          (item.summary?.netVarianceValueMad || 0) < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {(item.summary?.netVarianceValueMad || 0) > 0 ? '+' : ''}
                        {(item.summary?.netVarianceValueMad || 0).toLocaleString('fr-FR')} {symbol}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
