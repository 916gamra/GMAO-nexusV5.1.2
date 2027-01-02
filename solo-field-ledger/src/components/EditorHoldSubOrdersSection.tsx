import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Hammer,
  PackageSearch,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  CriticalityClass,
  HoldReasonCode,
  InterventionSubOrder,
  Machine,
  RecordStatus,
  SparePartCatalogueItem,
  SubOrderStatus,
  WorkshopOperationType,
} from '../domain/types';
import { createUniqueId, formatMinutesToDuration } from '../domain/ledgerLogic';
import {
  computeBerAssessment,
  computeRecordEn13306Breakdown,
  EN13306_HOLD_REASONS,
  generateSubOrderCode,
  SUB_ORDER_STATUS_META,
  validateSubOrderTransition,
  WORKSHOP_OPERATION_LABELS,
} from '../domain/en13306HoldLogic';
import { OneUISelect, SelectOption } from './OneUISelect';

interface EditorHoldSubOrdersSectionProps {
  subOrders: InterventionSubOrder[];
  onChangeSubOrders: (next: InterventionSubOrder[]) => void;
  machine?: Machine;
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  date: string;
  downtime: string;
  interventionDuration: string;
  status: RecordStatus;
  onSyncTotalDowntime: (formattedTotal: string) => void;
  onChangeRecordStatus: (nextStatus: RecordStatus) => void;
  isOpen: boolean;
  onToggle: () => void;
}

const SUB_ORDER_STATUS_OPTIONS: SelectOption<SubOrderStatus>[] = (
  Object.keys(SUB_ORDER_STATUS_META) as SubOrderStatus[]
).map((key) => ({
  value: key,
  badge: key,
  label: SUB_ORDER_STATUS_META[key].label,
}));

const WORKSHOP_OP_OPTIONS: SelectOption<WorkshopOperationType>[] = (
  Object.keys(WORKSHOP_OPERATION_LABELS) as WorkshopOperationType[]
).map((key) => ({
  value: key,
  badge: key.slice(0, 4),
  label: WORKSHOP_OPERATION_LABELS[key],
}));

const PRIORITY_OPTIONS: SelectOption<CriticalityClass>[] = [
  { value: 'A', badge: 'A', label: 'Classe A — Critique (Urgent)' },
  { value: 'B', badge: 'B', label: 'Classe B — Standard' },
  { value: 'C', badge: 'C', label: 'Classe C — Secondaire' },
];

export const EditorHoldSubOrdersSection: React.FC<EditorHoldSubOrdersSectionProps> = ({
  subOrders,
  onChangeSubOrders,
  machine,
  spareParts,
  date,
  downtime,
  interventionDuration,
  status,
  onSyncTotalDowntime,
  onChangeRecordStatus,
  isOpen,
  onToggle,
}) => {
  const [guardErrors, setGuardErrors] = useState<Record<string, string>>({});

  const breakdown = useMemo(
    () =>
      computeRecordEn13306Breakdown({
        downtime,
        interventionDuration,
        subOrders,
      }),
    [downtime, interventionDuration, subOrders]
  );

  const sparePartOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: '— Pièce hors catalogue / Saisie libre —' },
      ...spareParts.map((sp) => ({
        value: sp.sku,
        badge: sp.sku,
        label: `${sp.groupNoun} · ${sp.typeModifier} (${sp.designationSpecs})`,
        subtitle: `${sp.warehouseBin} · Stock: ${sp.stockQty} · Crit. ${sp.criticality}`,
      })),
    ],
    [spareParts]
  );

  const defaultMachineCriticality: CriticalityClass = useMemo(() => {
    const nodes = machine?.bomNodes || [];
    if (nodes.some((n) => n.criticality === 'A')) return 'A';
    if (nodes.some((n) => n.criticality === 'B')) return 'B';
    return 'C';
  }, [machine]);

  const handleAddSubOrder = (reasonCode: HoldReasonCode) => {
    const code = generateSubOrderCode(reasonCode, date, subOrders);
    const meta = EN13306_HOLD_REASONS[reasonCode];

    const newItem: InterventionSubOrder = {
      id: createUniqueId('so'),
      code,
      holdReasonCode: reasonCode,
      status: 'OPEN',
      title:
        reasonCode === 'HOLD-PDR'
          ? 'Demande d’achat pièce en rupture de stock'
          : reasonCode === 'HOLD-INT-WS'
          ? 'Usinage / Réparation en atelier interne'
          : 'Sortie externe pour bobinage / révision prestataire',
      delayDuration: '',
      priorityClass: defaultMachineCriticality,
      quantity: reasonCode === 'HOLD-PDR' ? 1 : undefined,
      workshopOperation: reasonCode === 'HOLD-INT-WS' ? 'TOURNAGE' : undefined,
      isFabrication: reasonCode === 'HOLD-INT-WS' ? false : undefined,
      gatePassDate: reasonCode === 'HOLD-EXT-SUB' ? date : undefined,
      qcPassed: reasonCode === 'HOLD-EXT-SUB' ? false : undefined,
    };

    onChangeSubOrders([...subOrders, newItem]);

    // Auto-suggest record status when still on default 'Opérationnel'
    if (status === 'Opérationnel') {
      onChangeRecordStatus(meta.recommendedRecordStatus);
    }
  };

  const handlePatchSubOrder = (
    id: string,
    patch: Partial<Omit<InterventionSubOrder, 'id'>>
  ) => {
    setGuardErrors((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    onChangeSubOrders(
      subOrders.map((so) => (so.id === id ? { ...so, ...patch } : so))
    );
  };

  const handleStatusChange = (so: InterventionSubOrder, nextStatus: SubOrderStatus) => {
    const check = validateSubOrderTransition(so, nextStatus);
    if ('error' in check) {
      setGuardErrors((prev) => ({ ...prev, [so.id]: check.error }));
      return;
    }
    setGuardErrors((prev) => {
      const next = { ...prev };
      delete next[so.id];
      return next;
    });
    onChangeSubOrders(
      subOrders.map((item) =>
        item.id === so.id ? { ...item, status: nextStatus } : item
      )
    );
  };

  const handleRemoveSubOrder = (id: string) => {
    setGuardErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    onChangeSubOrders(subOrders.filter((so) => so.id !== id));
  };

  const computedTotalFormatted = formatMinutesToDuration(
    breakdown.activeMaintenanceMinutes + breakdown.totalDelayMinutes
  );

  const openSubOrdersCount = subOrders.filter((so) => so.status !== 'CLOSED_OK').length;

  return (
    <section className="bg-white border border-slate-900/[0.06] rounded-[24px] p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      {/* Collapsible Header */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="w-full min-h-[44px] flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-amber-50 text-[#B45309] border border-amber-200">
              EN 13306 · ISO 55000
            </span>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
              Attentes Documentées &amp; Sous-Ordres (PR / BR / SORT-EXT)
            </h3>
            {subOrders.length > 0 && (
              <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[#0369A1] text-white tabular-nums">
                {subOrders.length}
                {openSubOrdersCount > 0 ? ` · ${openSubOrdersCount} ouvert(s)` : ' · Clôturé'}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Protège le MTTR technicien en isolant les délais Magasin (MLD), Atelier Interne (BR) et
            Sous-traitance Externe (Bobinage / SORT-EXT).
          </p>
        </div>
        <span className="w-9 h-9 rounded-full bg-[#F2F4F7] text-slate-600 flex items-center justify-center shrink-0">
          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {isOpen && (
        <div className="mt-4 pt-4 border-t border-slate-100 space-y-4">
          {/* Live EN 13306 Time Decomposition Panel */}
          <div className="rounded-2xl border border-slate-200/90 bg-[#F8FAFC] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                <Clock className="w-4 h-4 text-[#0369A1] shrink-0" />
                <span>Décomposition Temps EN 13306 (Protection MTTR)</span>
              </div>
              {breakdown.totalDelayMinutes > 0 && (
                <button
                  type="button"
                  onClick={() => onSyncTotalDowntime(computedTotalFormatted)}
                  className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#0369A1] hover:bg-[#0284C7] active:scale-[0.98] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  <span>Synchroniser Arrêt Total ({computedTotalFormatted})</span>
                </button>
              )}
            </div>

            {/* Stacked Proportional Visual Bar */}
            <div
              className="w-full h-3 rounded-full bg-slate-200/80 overflow-hidden flex"
              aria-label="Répartition visuelle EN 13306"
            >
              {breakdown.totalDowntimeMinutes > 0 ? (
                <>
                  {breakdown.activeMaintenanceMinutes > 0 && (
                    <div
                      className="h-full bg-[#0369A1]"
                      style={{
                        width: `${Math.max(4, breakdown.activeSharePercent)}%`,
                      }}
                      title={`MTTR Actif : ${formatMinutesToDuration(breakdown.activeMaintenanceMinutes)}`}
                    />
                  )}
                  {breakdown.logisticDelayMinutes > 0 && (
                    <div
                      className="h-full bg-[#D97706]"
                      style={{
                        width: `${Math.max(4, breakdown.logisticSharePercent)}%`,
                      }}
                      title={`MLD Logistique : ${formatMinutesToDuration(breakdown.logisticDelayMinutes)}`}
                    />
                  )}
                  {breakdown.internalWorkshopDelayMinutes > 0 && (
                    <div
                      className="h-full bg-[#7C3AED]"
                      style={{
                        width: `${Math.max(4, breakdown.workshopSharePercent)}%`,
                      }}
                      title={`Atelier Interne : ${formatMinutesToDuration(breakdown.internalWorkshopDelayMinutes)}`}
                    />
                  )}
                  {breakdown.externalSubcontractDelayMinutes > 0 && (
                    <div
                      className="h-full bg-[#BE123C]"
                      style={{
                        width: `${Math.max(4, breakdown.externalSharePercent)}%`,
                      }}
                      title={`Externe / Bobinage : ${formatMinutesToDuration(breakdown.externalSubcontractDelayMinutes)}`}
                    />
                  )}
                </>
              ) : (
                <div className="w-full h-full bg-slate-200/70" />
              )}
            </div>

            {/* 4-Bucket EN 13306 Numeric Breakdown Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-xl bg-white border border-sky-200/80 p-2.5">
                <div className="text-[10px] font-bold uppercase text-[#0369A1]">
                  MTTR Actif (Tech.)
                </div>
                <div className="font-mono text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {formatMinutesToDuration(breakdown.activeMaintenanceMinutes)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {breakdown.activeSharePercent}% · Maintenance
                </div>
              </div>

              <div className="rounded-xl bg-white border border-amber-200/80 p-2.5">
                <div className="text-[10px] font-bold uppercase text-[#B45309]">
                  MLD Logistique (PR)
                </div>
                <div className="font-mono text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {formatMinutesToDuration(breakdown.logisticDelayMinutes)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {breakdown.logisticSharePercent}% · Magasin/Achats
                </div>
              </div>

              <div className="rounded-xl bg-white border border-violet-200/80 p-2.5">
                <div className="text-[10px] font-bold uppercase text-[#7C3AED]">
                  Atelier Interne (BR)
                </div>
                <div className="font-mono text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {formatMinutesToDuration(breakdown.internalWorkshopDelayMinutes)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {breakdown.workshopSharePercent}% · Usinage/Soudure
                </div>
              </div>

              <div className="rounded-xl bg-white border border-rose-200/80 p-2.5">
                <div className="text-[10px] font-bold uppercase text-[#BE123C]">
                  Externe (SORT-EXT)
                </div>
                <div className="font-mono text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {formatMinutesToDuration(breakdown.externalSubcontractDelayMinutes)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {breakdown.externalSharePercent}% · Prestataire
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 text-[11px] text-slate-600">
              <span>
                Arrêt Total Équipement (MDT) :{' '}
                <strong className="font-mono text-slate-900 tabular-nums">
                  {formatMinutesToDuration(breakdown.totalDowntimeMinutes)}
                </strong>
              </span>
              <span className="font-semibold text-[#047857]">
                Règle d’or : les attentes n’alourdissent jamais le MTTR technicien.
              </span>
            </div>
          </div>

          {/* 3 Quick-Add Workflow Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleAddSubOrder('HOLD-PDR')}
              className="min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-200/90 text-[#B45309] text-xs font-extrabold flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
            >
              <PackageSearch className="w-4 h-4 shrink-0" />
              <span>+ Rupture Stock / Achat (PR)</span>
            </button>

            <button
              type="button"
              onClick={() => handleAddSubOrder('HOLD-INT-WS')}
              className="min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-violet-50 hover:bg-violet-100 border border-violet-200/90 text-[#7C3AED] text-xs font-extrabold flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
            >
              <Hammer className="w-4 h-4 shrink-0" />
              <span>+ Atelier Interne (BR)</span>
            </button>

            <button
              type="button"
              onClick={() => handleAddSubOrder('HOLD-EXT-SUB')}
              className="min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200/90 text-[#BE123C] text-xs font-extrabold flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
            >
              <Building2 className="w-4 h-4 shrink-0" />
              <span>+ Externe / Bobinage (SORT-EXT)</span>
            </button>
          </div>

          {/* Sub-Orders List */}
          {subOrders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-[#F8FAFC] p-4 text-center text-xs text-slate-500">
              Aucun sous-ordre d’attente documenté. Si l’intervention est suspendue pour manque de
              pièce, usinage en atelier interne ou bobinage externe, ajoutez le document ci-dessus.
            </div>
          ) : (
            <div className="space-y-3">
              {subOrders.map((so) => {
                const reasonMeta = EN13306_HOLD_REASONS[so.holdReasonCode];
                const statusMeta = SUB_ORDER_STATUS_META[so.status];
                const ber =
                  so.holdReasonCode === 'HOLD-EXT-SUB'
                    ? computeBerAssessment(so.costAmount, so.replacementValue)
                    : null;
                const guardError = guardErrors[so.id];

                return (
                  <div
                    key={so.id}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 space-y-3 shadow-2xs"
                  >
                    {/* Card Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-[#0F172A] text-white tabular-nums">
                          {so.code}
                        </span>
                        <span className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                          {so.holdReasonCode}
                        </span>
                        <span
                          className={`text-[10.5px] font-bold px-2 py-0.5 rounded-md border ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.shortLabel}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveSubOrder(so.id)}
                        aria-label={`Supprimer sous-ordre ${so.code}`}
                        className="min-h-[44px] min-w-[44px] rounded-xl bg-rose-50 hover:bg-rose-100 text-[#BE123C] inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="text-[11px] text-slate-500">
                      <strong className="text-slate-700">{reasonMeta.standardRef}</strong> ·
                      Responsable : <strong>{reasonMeta.responsibilityOwner}</strong>
                    </div>

                    {/* Guarded FSM Transition Error Alert */}
                    {guardError && (
                      <div
                        role="alert"
                        className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-[#BE123C] flex items-start gap-2"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{guardError}</span>
                      </div>
                    )}

                    {/* Common Row: Title, Delay Duration, Status FSM, Priority */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Désignation / Objet du Sous-Ordre
                        </label>
                        <input
                          type="text"
                          value={so.title}
                          onChange={(e) => handlePatchSubOrder(so.id, { title: e.target.value })}
                          placeholder="Ex: Rebobinage stator moteur 15kW ou Fabrication axe inox"
                          className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#0369A1] focus:bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Délai d’Attente Documenté (Exclu du MTTR)
                        </label>
                        <input
                          type="text"
                          value={so.delayDuration}
                          onChange={(e) =>
                            handlePatchSubOrder(so.id, { delayDuration: e.target.value })
                          }
                          placeholder="Ex: 65h 00min ou 4h 00min"
                          className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0369A1] focus:bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Cycle de Vie Sous-Ordre (FSM Contrôlé)
                        </label>
                        <OneUISelect
                          value={so.status}
                          onChange={(nextSt) => handleStatusChange(so, nextSt as SubOrderStatus)}
                          options={SUB_ORDER_STATUS_OPTIONS}
                          sheetTitle={`Statut ${so.code}`}
                          ariaLabel={`Statut du sous-ordre ${so.code}`}
                        />
                      </div>
                    </div>

                    {/* Conditional Fields — Path 1: HOLD-PDR (Stockout / Purchase Requisition) */}
                    {so.holdReasonCode === 'HOLD-PDR' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Pièce Catalogue eCl@ss Liée (Optionnel)
                          </label>
                          <OneUISelect
                            value={so.sparePartSku || ''}
                            onChange={(sku) => {
                              const found = spareParts.find((sp) => sp.sku === sku);
                              handlePatchSubOrder(so.id, {
                                sparePartSku: sku || undefined,
                                title: found
                                  ? `Achat pièce rupture stock : ${found.shortDescription}`
                                  : so.title,
                              });
                            }}
                            options={sparePartOptions}
                            sheetTitle="Pièce en rupture (PR)"
                            ariaLabel={`Pièce catalogue pour ${so.code}`}
                            searchable
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Quantité Demandée
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={so.quantity ?? 1}
                            onChange={(e) =>
                              handlePatchSubOrder(so.id, {
                                quantity: Math.max(1, parseInt(e.target.value, 10) || 1),
                              })
                            }
                            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0369A1] focus:bg-white"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Priorité Achats (Criticité ABC Machine)
                          </label>
                          <OneUISelect
                            value={so.priorityClass || defaultMachineCriticality}
                            onChange={(prio) =>
                              handlePatchSubOrder(so.id, {
                                priorityClass: prio as CriticalityClass,
                              })
                            }
                            options={PRIORITY_OPTIONS}
                            sheetTitle="Priorité Achats ABC"
                            ariaLabel={`Priorité achats pour ${so.code}`}
                          />
                        </div>
                      </div>
                    )}

                    {/* Conditional Fields — Path 2: HOLD-INT-WS (Internal Workshop BR) */}
                    {so.holdReasonCode === 'HOLD-INT-WS' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Type d’Opération Atelier Interne
                          </label>
                          <OneUISelect
                            value={so.workshopOperation || 'TOURNAGE'}
                            onChange={(op) =>
                              handlePatchSubOrder(so.id, {
                                workshopOperation: op as WorkshopOperationType,
                              })
                            }
                            options={WORKSHOP_OP_OPTIONS}
                            sheetTitle="Opération Atelier"
                            ariaLabel={`Type d'opération atelier pour ${so.code}`}
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Nature du Travail (BR)
                          </label>
                          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F2F4F7] rounded-xl">
                            <button
                              type="button"
                              onClick={() => handlePatchSubOrder(so.id, { isFabrication: false })}
                              className={`min-h-[38px] rounded-lg text-xs font-bold cursor-pointer transition-all ${
                                !so.isFabrication
                                  ? 'bg-white text-[#7C3AED] shadow-2xs'
                                  : 'text-slate-600'
                              }`}
                            >
                              Réparation
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePatchSubOrder(so.id, { isFabrication: true })}
                              className={`min-h-[38px] rounded-lg text-xs font-bold cursor-pointer transition-all ${
                                so.isFabrication
                                  ? 'bg-white text-[#7C3AED] shadow-2xs'
                                  : 'text-slate-600'
                              }`}
                            >
                              Fabrication
                            </button>
                          </div>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Cotes / Matière / Tolérances ou Réf. Plan
                          </label>
                          <input
                            type="text"
                            value={so.dimensionsOrSpec || ''}
                            onChange={(e) =>
                              handlePatchSubOrder(so.id, { dimensionsOrSpec: e.target.value })
                            }
                            placeholder="Ex: Arbre Ø45 h6, Acier 42CrMo4, clavette 14×9 — Plan A-204"
                            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#0369A1] focus:bg-white"
                          />
                        </div>
                      </div>
                    )}

                    {/* Conditional Fields — Path 3: HOLD-EXT-SUB (External Repair / Bobinage ISO 55000) */}
                    {so.holdReasonCode === 'HOLD-EXT-SUB' && (
                      <div className="space-y-3 pt-2 border-t border-slate-100">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              N° Série / ID Organe Sorti (ISO 55000)
                            </label>
                            <input
                              type="text"
                              value={so.assetSerialNumber || ''}
                              onChange={(e) =>
                                handlePatchSubOrder(so.id, { assetSerialNumber: e.target.value })
                              }
                              placeholder="Ex: MOT-SEW-15KW-SN88421"
                              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0369A1] focus:bg-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Prestataire / Atelier Externe (Bobinage)
                            </label>
                            <input
                              type="text"
                              value={so.vendorName || ''}
                              onChange={(e) =>
                                handlePatchSubOrder(so.id, { vendorName: e.target.value })
                              }
                              placeholder="Ex: Electro-Bobinage Industriel Atlas"
                              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#0369A1] focus:bg-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Date Bon de Sortie (Gate Pass)
                            </label>
                            <input
                              type="date"
                              value={so.gatePassDate || ''}
                              onChange={(e) =>
                                handlePatchSubOrder(so.id, { gatePassDate: e.target.value })
                              }
                              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#0369A1] focus:bg-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Date Retour Usine (Optionnel)
                            </label>
                            <input
                              type="date"
                              value={so.returnDate || ''}
                              onChange={(e) =>
                                handlePatchSubOrder(so.id, { returnDate: e.target.value })
                              }
                              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#0369A1] focus:bg-white"
                            />
                          </div>
                        </div>

                        {/* ISO 55000 Technical Reception QC Gate */}
                        <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3 space-y-2">
                          <label className="flex items-center gap-2.5 min-h-[44px] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(so.qcPassed)}
                              onChange={(e) =>
                                handlePatchSubOrder(so.id, { qcPassed: e.target.checked })
                              }
                              className="w-5 h-5 rounded border-indigo-300 text-[#047857] focus:ring-[#0369A1] cursor-pointer"
                            />
                            <div className="min-w-0">
                              <span className="text-xs font-extrabold text-slate-900 inline-flex items-center gap-1">
                                <ShieldCheck className="w-3.5 h-3.5 text-[#047857] shrink-0" />
                                <span>
                                  Contrôle Qualité Réception Validé (Obligatoire pour Clôture ISO
                                  55000)
                                </span>
                              </span>
                              <span className="block text-[10.5px] text-slate-600">
                                Essai à vide, contrôle d’isolement (Mégohmmètre &gt; 100 MΩ), sens
                                de rotation et vibrations conformes.
                              </span>
                            </div>
                          </label>

                          <input
                            type="text"
                            value={so.qcInspectionNotes || ''}
                            onChange={(e) =>
                              handlePatchSubOrder(so.id, { qcInspectionNotes: e.target.value })
                            }
                            placeholder="Relevés QC réception : Ex: Isolement 500V = 450 MΩ, I vide = 8.2A équilibré, Roulements 6309-2Z neufs"
                            className="w-full min-h-[44px] rounded-xl border border-indigo-200/90 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-[#0369A1]"
                          />
                        </div>

                        {/* ISO 55000 BER (Beyond Economical Repair) Cost Check */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Coût Réparation Externe (Optionnel)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={so.costAmount ?? ''}
                              onChange={(e) =>
                                handlePatchSubOrder(so.id, {
                                  costAmount:
                                    e.target.value === '' ? undefined : Number(e.target.value),
                                })
                              }
                              placeholder="Ex: 4500"
                              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0369A1] focus:bg-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Valeur Organe Neuf (Calcul BER ≥ 60%)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={so.replacementValue ?? ''}
                              onChange={(e) =>
                                handlePatchSubOrder(so.id, {
                                  replacementValue:
                                    e.target.value === '' ? undefined : Number(e.target.value),
                                })
                              }
                              placeholder="Ex: 12000"
                              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0369A1] focus:bg-white"
                            />
                          </div>
                        </div>

                        {ber && (
                          <div
                            className={`rounded-xl px-3 py-2 text-xs font-bold flex items-center gap-2 border ${
                              ber.isBeyondEconomicalRepair
                                ? 'bg-amber-50 border-amber-300 text-[#B45309]'
                                : 'bg-emerald-50 border-emerald-200 text-[#047857]'
                            }`}
                          >
                            {ber.isBeyondEconomicalRepair ? (
                              <AlertTriangle className="w-4 h-4 shrink-0" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                            )}
                            <span>{ber.recommendation}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
