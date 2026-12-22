import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Cpu,
  Gauge,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  ISO14224_SUBSYSTEMS,
  normalizeIso14224Subsystem,
  type Iso14224SubsystemCode,
} from '../../../../domain/corrective/iso14224FailureCatalog';
import {
  generateFunctionalTag,
  inferElementTagPrefix,
  inferSubsystemCodeFromElement,
  isWarehouseItemAvailableForSwapIn,
  resolveWarehouseItemKey,
} from '../../../../application/services/warehouse/AssetSwapService';
import { resolveInstallationCounter } from '../../../../core/domain';
import type {
  AtomicSwapOutgoingStatus,
  IMachine,
  IMeterReading,
  IWarehouseItem,
} from '../../../../types/domain';
import type { BlueprintLedgerElement } from '../../../../core/domain/Blueprint';
import type { AtomicComponentSwapInput, AtomicComponentSwapResult } from '../../../../types/store';
import { useModalDialogA11y } from '../../../hooks/useModalDialogA11y';

const EMPTY_ARRAY: never[] = [];

export interface AssetSwapModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeMachine: IMachine | null;
  outgoingElement: BlueprintLedgerElement | null;
  warehouseItems: IWarehouseItem[];
  allMachineElements: BlueprintLedgerElement[];
  meterReadings?: IMeterReading[];
  actorName: string;
  actorId?: string;
  actorRole: string;
  isSoloExpert?: boolean;
  onConfirmSwap: (input: AtomicComponentSwapInput) => AtomicComponentSwapResult;
  showToast?: (message: string, type?: string) => void;
}

export function AssetSwapModal({
  isOpen,
  onClose,
  activeMachine,
  outgoingElement,
  warehouseItems,
  allMachineElements,
  meterReadings = EMPTY_ARRAY,
  actorName,
  actorId,
  actorRole,
  isSoloExpert = false,
  onConfirmSwap,
  showToast,
}: AssetSwapModalProps) {
  const formIdPrefix = useId();
  const titleId = `${formIdPrefix}-swap-title`;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const fieldId = (name: string) => `${formIdPrefix}-${name}`;

  useModalDialogA11y({
    open: Boolean(isOpen && activeMachine && outgoingElement),
    onClose,
    dialogRef,
  });
  const outgoingWarehouseItem = useMemo(() => {
    if (!outgoingElement) return null;
    const targetId = String(
      outgoingElement._warehouseItemId || outgoingElement.ref_element || ''
    )
      .trim()
      .toUpperCase();
    return (
      (warehouseItems || []).find((w) => {
        const keys = [w.id_warehouse_item, w.id, w.code, w.ref]
          .map((v) => String(v || '').trim().toUpperCase())
          .filter(Boolean);
        return keys.includes(targetId);
      }) || null
    );
  }, [outgoingElement, warehouseItems]);

  const availableSpareComponents = useMemo(() => {
    const outKey = resolveWarehouseItemKey(outgoingWarehouseItem).toUpperCase();
    return (warehouseItems || []).filter((w) => {
      const k = resolveWarehouseItemKey(w).toUpperCase();
      if (!k || k === outKey) return false;
      return isWarehouseItemAvailableForSwapIn(w);
    });
  }, [warehouseItems, outgoingWarehouseItem]);

  const existingTags = useMemo(() => {
    const tags: string[] = [];
    for (const w of warehouseItems || []) {
      if (w?.functional_tag) tags.push(String(w.functional_tag));
    }
    for (const el of allMachineElements || []) {
      if (el?.functional_tag) tags.push(String(el.functional_tag));
    }
    return tags;
  }, [warehouseItems, allMachineElements]);

  const [incomingItemId, setIncomingItemId] = useState('');
  const [subsystemCode, setSubsystemCode] = useState<Iso14224SubsystemCode>('SYS-PWR');
  const [functionalTag, setFunctionalTag] = useState('');
  const [outgoingNextStatus, setOutgoingNextStatus] =
    useState<AtomicSwapOutgoingStatus>('EN_BOBINAGE');
  const [reason, setReason] = useState('');
  const [fournisseurExterne, setFournisseurExterne] = useState('Atelier Bobinage Externe');
  const [dateIso, setDateIso] = useState(() => new Date().toISOString().split('T')[0]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !activeMachine || !outgoingElement) return;
    const initialSubsys =
      normalizeIso14224Subsystem(
        outgoingWarehouseItem?.subsystem_code || outgoingElement.subsystem_code
      ) || inferSubsystemCodeFromElement(outgoingWarehouseItem || outgoingElement);
    const existingTag = String(
      outgoingWarehouseItem?.functional_tag || outgoingElement.functional_tag || ''
    ).trim();
    const initialTag =
      existingTag ||
      generateFunctionalTag(
        activeMachine.id_machine_registered,
        initialSubsys,
        inferElementTagPrefix(outgoingWarehouseItem || outgoingElement),
        existingTags
      );

    setSubsystemCode(initialSubsys);
    setFunctionalTag(initialTag);
    setOutgoingNextStatus('EN_BOBINAGE');
    setReason('');
    setFournisseurExterne('Atelier Bobinage Externe');
    setDateIso(new Date().toISOString().split('T')[0]);
    setErrorMsg(null);

    // Prefer a spare sharing the same CompTemplate if available
    const outTpl = String(
      outgoingWarehouseItem?.id_template || outgoingWarehouseItem?.id_templates || ''
    )
      .trim()
      .toUpperCase();
    const matchingTplSpare = outTpl
      ? availableSpareComponents.find((c) => {
          const cTpl = String(c.id_template || c.id_templates || '').trim().toUpperCase();
          return cTpl === outTpl;
        })
      : null;
    const defaultSpare = matchingTplSpare || availableSpareComponents[0] || null;
    setIncomingItemId(defaultSpare ? resolveWarehouseItemKey(defaultSpare) : '');
  }, [isOpen, activeMachine, outgoingElement, outgoingWarehouseItem, availableSpareComponents, existingTags]);

  const installCounterPreview = useMemo(() => {
    if (!activeMachine) return undefined;
    return resolveInstallationCounter(activeMachine, meterReadings, dateIso);
  }, [activeMachine, meterReadings, dateIso]);

  if (!isOpen || !activeMachine || !outgoingElement) return null;

  const outgoingKey = resolveWarehouseItemKey(outgoingWarehouseItem) || outgoingElement.ref_element || '';
  const priorBobinageCount = Array.isArray(outgoingWarehouseItem?.historique_bobinage)
    ? outgoingWarehouseItem.historique_bobinage.length
    : 0;
  const priorSwapCount = Array.isArray(outgoingWarehouseItem?.swap_history)
    ? outgoingWarehouseItem.swap_history.length
    : 0;

  const handleAutoGenerateTag = () => {
    const nextTag = generateFunctionalTag(
      activeMachine.id_machine_registered,
      subsystemCode,
      inferElementTagPrefix(outgoingWarehouseItem || outgoingElement),
      existingTags
    );
    setFunctionalTag(nextTag);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!incomingItemId) {
      setErrorMsg('Veuillez sélectionner un composant de rechange disponible en réserve.');
      return;
    }

    const res = onConfirmSwap({
      machineId: activeMachine.id_machine_registered,
      outgoingItemId: outgoingKey,
      incomingItemId,
      outgoingNextStatus,
      functionalTag: functionalTag.trim() || undefined,
      subsystemCode,
      reason: reason.trim() || undefined,
      actor: actorName,
      actorId,
      actorRole,
      isSoloExpert,
      dateIso,
      fournisseurExterne:
        outgoingNextStatus === 'EN_BOBINAGE' ? fournisseurExterne.trim() : undefined,
    });

    if (!res.ok) {
      setErrorMsg(res.error || 'Permutation atomique refusée.');
      return;
    }

    const extraSortie = res.sortieCreatedCode ? ` · Dossier ${res.sortieCreatedCode} ouvert` : '';
    const extraPm =
      res.inheritedPmTasksCount && res.inheritedPmTasksCount > 0
        ? ` · +${res.inheritedPmTasksCount} tâche(s) PM héritée(s)`
        : '';

    showToast?.(
      `Permutation atomique réussie sur ${res.functionalTag} : ${outgoingKey} → ${incomingItemId}${extraSortie}${extraPm}.`,
      'success'
    );
    onClose();
  };

  return (
    <div
      data-testid="asset-swap-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs overflow-y-auto"
    >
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
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 shadow-2xl max-w-2xl w-full p-6 space-y-5 my-8 max-h-[92vh] overflow-y-auto focus:outline-hidden"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="nexus-icon-box w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
              <ArrowLeftRight className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h3 id={titleId} className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Permutation Atomique d&apos;Organe (IEC 81346)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Machine <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{activeMachine.id_machine_registered}</span> · Échange 1-pour-1 sur poste fonctionnel fixe
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Fermer"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Invariant Notice */}
        <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-start gap-2 tabular-nums">
          <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <b>Transaction Atomique Garantie :</b> le composant sortant conserve 100% de son historique (bobinages : {priorBobinageCount}, permutations : {priorSwapCount}), le composant entrant hérite du tag fonctionnel avec compteur ancré ({installCounterPreview !== undefined ? `${installCounterPreview} h` : 'calendaire'}), et <b>aucun stock consommable PDR n&apos;est modifié</b>.
          </div>
        </div>

        {errorMsg && (
          <div
            data-testid="asset-swap-error"
            className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-800 dark:text-rose-300 font-semibold flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Outgoing component summary */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Composant Sortant (Déposé)
              </span>
              <span className="font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/15 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-500/30">
                {outgoingKey}
              </span>
            </div>
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {outgoingWarehouseItem?.designation || outgoingElement.designation}
            </div>
          </div>

          {/* IEC 81346 Sub-system + Functional Tag */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor={fieldId('subsystem')} className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Sous-Système IEC 81346
              </label>
              <select
                id={fieldId('subsystem')}
                data-testid="swap-subsystem-select"
                value={subsystemCode}
                onChange={(e) => setSubsystemCode(e.target.value as Iso14224SubsystemCode)}
                className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-blue-500 font-mono text-xs"
              >
                {ISO14224_SUBSYSTEMS.map((sub) => (
                  <option key={sub.code} value={sub.code}>
                    {sub.code} — {sub.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={fieldId('functional-tag')} className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Tag Fonctionnel (Emplacement Fixe)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id={fieldId('functional-tag')}
                  data-testid="swap-functional-tag-input"
                  type="text"
                  value={functionalTag}
                  onChange={(e) => setFunctionalTag(e.target.value.toUpperCase())}
                  placeholder="EX: MAC01-PWR-M01"
                  className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-blue-500 font-mono font-bold text-xs"
                />
                <button
                  type="button"
                  onClick={handleAutoGenerateTag}
                  title="Générer automatiquement un tag IEC 81346 unique"
                  className="px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] inline-flex items-center gap-1 shrink-0 transition cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Auto</span>
                </button>
              </div>
            </div>
          </div>

          {/* Incoming spare component picker */}
          <div>
            <label htmlFor={fieldId('incoming')} className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              Composant de Rechange Entrant (Réserve Disponible uniquement)
            </label>
            {availableSpareComponents.length === 0 ? (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  Aucun composant sérialisé (<code>COMPONENT</code>) n&apos;est actuellement disponible en réserve dans l&apos;Entrepôt. Enregistrez un moteur/organe de réserve avant la permutation.
                </span>
              </div>
            ) : (
              <select
                id={fieldId('incoming')}
                data-testid="swap-incoming-select"
                value={incomingItemId}
                onChange={(e) => setIncomingItemId(e.target.value)}
                className="w-full p-2.5 rounded-lg border border-blue-200 dark:border-blue-500/40 bg-blue-50/30 dark:bg-blue-500/10 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-blue-500 font-mono text-xs"
              >
                {availableSpareComponents.map((spare) => {
                  const key = resolveWarehouseItemKey(spare);
                  const statusLbl = String(spare.status || spare.statut || 'En réserve');
                  const tpl = String(spare.id_template || spare.id_templates || '');
                  return (
                    <option key={key} value={key}>
                      {key} — {spare.designation} [{statusLbl}]{tpl ? ` · ${tpl}` : ''}
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          {/* Destination status of outgoing component + Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor={fieldId('outgoing-status')} className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Destination du Composant Sortant
              </label>
              <select
                id={fieldId('outgoing-status')}
                data-testid="swap-outgoing-status-select"
                value={outgoingNextStatus}
                onChange={(e) =>
                  setOutgoingNextStatus(e.target.value as AtomicSwapOutgoingStatus)
                }
                className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-blue-500 text-xs font-semibold"
              >
                <option value="EN_BOBINAGE">
                  En bobinage / Révision externe (Ouvre dossier SortieExterne)
                </option>
                <option value="EN_RESERVE">Retour en réserve magasin (Disponible)</option>
                <option value="REFORME">Réformé / Hors Service (Rebut)</option>
              </select>
            </div>

            <div>
              <label htmlFor={fieldId('date')} className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Date de Permutation &amp; Ancrage Compteur
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={fieldId('date')}
                  type="date"
                  value={dateIso}
                  onChange={(e) => setDateIso(e.target.value)}
                  className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-blue-500 font-mono text-xs"
                />
                {installCounterPreview !== undefined && (
                  <span className="inline-flex items-center gap-1 px-2 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono font-bold text-[11px] tabular-nums shrink-0">
                    <Gauge className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    {installCounterPreview}h
                  </span>
                )}
              </div>
            </div>
          </div>

          {outgoingNextStatus === 'EN_BOBINAGE' && (
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-2">
              <label htmlFor={fieldId('provider')} className="text-[11px] font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                <span>Création automatique du dossier Sortie Externe / Bobinage</span>
              </label>
              <input
                id={fieldId('provider')}
                type="text"
                value={fournisseurExterne}
                onChange={(e) => setFournisseurExterne(e.target.value)}
                placeholder="Prestataire / Atelier de bobinage externe"
                className="w-full p-2 rounded-lg border border-amber-200 dark:border-amber-500/40 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-amber-500 text-xs"
              />
            </div>
          )}

          <div>
            <label htmlFor={fieldId('reason')} className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              Motif technique de la permutation (Traçabilité Audit)
            </label>
            <input
              id={fieldId('reason')}
              data-testid="swap-reason-input"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex: Échauffement stator détecté par thermographie — échange préventif"
              className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-blue-500 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl font-semibold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
            >
              Annuler
            </button>
            <button
              data-testid="confirm-asset-swap-btn"
              type="submit"
              disabled={availableSpareComponents.length === 0 || !incomingItemId}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 text-white shadow-xs transition active:scale-95 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Confirmer la Permutation Atomique</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
