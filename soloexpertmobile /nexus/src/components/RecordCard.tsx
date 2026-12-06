import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  FolderOpen,
  Lock,
  Printer,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import { EngineeringRecord, Machine, RecordType } from '../domain/types';
import { formatDateFR, formatMinutesToDuration } from '../domain/ledgerLogic';
import {
  computeBerAssessment,
  computeRecordEn13306Breakdown,
  EN13306_HOLD_REASONS,
  SUB_ORDER_STATUS_META,
} from '../domain/en13306HoldLogic';
import { RECORD_STATUS_TEXT_CLASSES, RECORD_TYPE_META } from '../domain/recordMeta';

interface RecordCardProps {
  record: EngineeringRecord;
  machine: Machine | undefined;
  index?: number;
  onOpenPrintModal: (record: EngineeringRecord) => void;
  onEditRecord: (record: EngineeringRecord) => void;
  onDuplicateRecord: (record: EngineeringRecord) => void;
  onDeleteRecord: (record: EngineeringRecord) => void;
  onOpenMachineDossier?: (machineId: string) => void;
  onApproveRecord?: (recordId: string) => void;
}

const TYPE_ICONS: Record<RecordType, React.ComponentType<{ className?: string }>> = {
  corrective: Wrench,
  preventive: ShieldCheck,
  note: BookOpen,
};

export const RecordCard: React.FC<RecordCardProps> = ({
  record,
  machine,
  index = 0,
  onOpenPrintModal,
  onEditRecord,
  onDuplicateRecord,
  onDeleteRecord,
  onOpenMachineDossier,
  onApproveRecord,
}) => {
  const [expanded, setExpanded] = useState(false);

  const meta = RECORD_TYPE_META[record.type] || RECORD_TYPE_META.corrective;
  const TypeIcon = TYPE_ICONS[record.type] || Wrench;
  const statusColorClass =
    RECORD_STATUS_TEXT_CLASSES[record.status] || 'text-[#0369A1]';

  const hasRca = record.rca && record.rca.length > 0;
  const hasCustomFields = record.customFields && record.customFields.length > 0;
  const hasSubOrders = Boolean(record.subOrders && record.subOrders.length > 0);
  const en13306 = hasSubOrders ? computeRecordEn13306Breakdown(record) : null;
  const rev = record.revision || 1;
  const staggerDelay = Math.min(index * 0.05, 0.35);

  return (
    <motion.article
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -3 }}
      transition={{
        duration: 0.36,
        delay: staggerDelay,
        ease: [0.22, 1, 0.36, 1],
      }}
      className="bg-white border border-slate-900/[0.06] rounded-[24px] p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:shadow-[0_12px_28px_-8px_rgba(15,23,42,0.12)] hover:border-slate-900/12"
    >
      {/* Unboxed Kicker Metadata Line (Zero-Pill Discipline) */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-slate-500 mb-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {onOpenMachineDossier && machine ? (
            <button
              type="button"
              onClick={() => onOpenMachineDossier(machine.id)}
              className="font-mono font-extrabold text-[#0369A1] hover:underline cursor-pointer tabular-nums"
              title={`Ouvrir le dossier machine ${machine.code}`}
            >
              {machine.code}
            </button>
          ) : (
            <span className="font-mono font-extrabold text-[#0369A1] tabular-nums">
              {machine?.code || 'N/A'}
            </span>
          )}
          <span aria-hidden="true">·</span>
          <span className={`font-bold inline-flex items-center gap-1 ${meta.colorClass}`}>
            <TypeIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{meta.label}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono font-semibold text-slate-700 tabular-nums">
            {formatDateFR(record.date)}
          </span>
          {record.isApproved && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className="inline-flex items-center gap-1 font-bold text-[#047857]"
                title="Rapport approuvé en lecture seule"
              >
                <Lock className="w-3 h-3" />
                <span>Approuvé</span>
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className={`font-bold ${statusColorClass}`}>{record.status}</span>
          {record.downtime && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-500 tabular-nums">
                Arrêt: {record.downtime}
              </span>
            </>
          )}
          {record.interventionDuration && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-500 tabular-nums">
                Travail: {record.interventionDuration}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Primary Title & Equipment Designation */}
      <h3 className="text-[15px] sm:text-base font-bold text-slate-900 leading-snug">
        {record.title}
      </h3>
      <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
        <span className="font-medium text-slate-700">
          {machine?.name || 'Équipement supprimé'}
        </span>
        {machine?.family && (
          <>
            <span aria-hidden="true">/</span>
            <span>{machine.family}</span>
          </>
        )}
        <span aria-hidden="true">·</span>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
          {record.refNumber} {rev > 1 ? `(Rév. ${rev})` : ''}
        </span>
      </div>

      {/* Executive Summary */}
      {record.summary && (
        <p className="mt-2.5 text-[13px] text-slate-700 leading-relaxed whitespace-pre-line">
          {record.summary}
        </p>
      )}

      {/* Compact EN 13306 Controlled Hold / Sub-Orders Strip */}
      {hasSubOrders && record.subOrders && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
          {record.subOrders.map((so) => {
            const stMeta = SUB_ORDER_STATUS_META[so.status];
            return (
              <span
                key={so.id}
                className={`inline-flex items-center gap-1 font-mono font-bold px-2 py-0.5 rounded-lg border ${stMeta.badgeClass}`}
              >
                <span>{so.code}</span>
                <span>·</span>
                <span>{stMeta.shortLabel}</span>
                {so.delayDuration ? <span>({so.delayDuration})</span> : null}
              </span>
            );
          })}
        </div>
      )}

      {/* Compact Custom Fields Preview Strip */}
      {hasCustomFields && (
        <div className="mt-3 pt-2.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
          {record.customFields.map((cf, i) => (
            <div
              key={cf.id || i}
              className="rounded-2xl bg-[#F2F4F7]/75 px-3 py-2 flex flex-col justify-between gap-0.5"
            >
              <span className="text-[11px] font-medium text-slate-500 leading-snug">
                {cf.label}
              </span>
              <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums break-words">
                {cf.value}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Expandable Deep Engineering View (Mobile RCA Cards + Desktop Table + Actions) */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="details-drawer"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-4 pt-3.5 border-t border-slate-200/80 space-y-3.5 text-xs">
              {hasSubOrders && record.subOrders && en13306 && (
                <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">
                      Ventilation EN 13306 &amp; Sous-Ordres ({record.subOrders.length})
                    </h4>
                    <span className="font-mono text-[10.5px] font-bold text-[#0369A1] tabular-nums">
                      MTTR Actif : {formatMinutesToDuration(en13306.activeMaintenanceMinutes)} ·
                      Attentes : {formatMinutesToDuration(en13306.totalDelayMinutes)}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {record.subOrders.map((so) => {
                      const reasonMeta = EN13306_HOLD_REASONS[so.holdReasonCode];
                      const statusMeta = SUB_ORDER_STATUS_META[so.status];
                      const ber = computeBerAssessment(so.costAmount, so.replacementValue);
                      return (
                        <div
                          key={so.id}
                          className="rounded-xl bg-white border border-slate-200/90 p-2.5 space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-extrabold text-slate-900">
                                {so.code}
                              </span>
                              <span className="font-mono text-[10px] font-bold text-[#0369A1]">
                                {so.holdReasonCode}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${statusMeta.badgeClass}`}
                              >
                                {statusMeta.shortLabel}
                              </span>
                            </div>
                            {so.delayDuration && (
                              <span className="font-mono text-[11px] font-bold text-slate-700 tabular-nums">
                                Délai : {so.delayDuration}
                              </span>
                            )}
                          </div>
                          <div className="font-bold text-slate-900">{so.title}</div>
                          <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{reasonMeta.responsibilityOwner}</span>
                            {so.assetSerialNumber && (
                              <span className="font-mono">· S/N: {so.assetSerialNumber}</span>
                            )}
                            {so.vendorName && <span>· {so.vendorName}</span>}
                            {so.holdReasonCode === 'HOLD-EXT-SUB' && (
                              <span
                                className={`font-bold ${
                                  so.qcPassed ? 'text-[#047857]' : 'text-[#B45309]'
                                }`}
                              >
                                · {so.qcPassed ? 'QC Validé' : 'QC Requis'}
                              </span>
                            )}
                            {ber && (
                              <span
                                className={`font-mono font-bold ${
                                  ber.isBeyondEconomicalRepair
                                    ? 'text-[#BE123C]'
                                    : 'text-[#047857]'
                                }`}
                              >
                                · BER {ber.ratioPercent}%
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {hasRca && (
                <div>
                  <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] mb-2">
                    Diagnostic &amp; Analyse des Causes Racines (Matrice ISO 14224)
                  </h4>

                  {/* Mobile Stacked RCA Cards (< 640px) — Zero horizontal overflow on 360px phones */}
                  <div className="sm:hidden space-y-2">
                    {record.rca.map((row, idx) => (
                      <motion.div
                        key={row.id || idx}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.28,
                          delay: idx * 0.05,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-1.5">
                          <span className="font-bold text-slate-900">{row.comp || 'Organe'}</span>
                          <span className="font-mono text-[10px] font-bold text-[#BE123C]">
                            RCA #{idx + 1}
                          </span>
                        </div>
                        {(row.bomNodeTag ||
                          row.failureModeCode ||
                          row.failureCauseCode ||
                          row.maintenanceActionCode ||
                          row.sparePartSku) && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {row.bomNodeTag && (
                              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1]">
                                {row.bomNodeTag}
                              </span>
                            )}
                            {row.failureModeCode && (
                              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-[#BE123C]">
                                Mode: {row.failureModeCode}
                              </span>
                            )}
                            {row.failureCauseCode && (
                              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-[#B45309]">
                                Cause: {row.failureCauseCode}
                              </span>
                            )}
                            {row.maintenanceActionCode && (
                              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-[#047857]">
                                Action: {row.maintenanceActionCode}
                              </span>
                            )}
                            {row.sparePartSku && (
                              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-800">
                                SKU: {row.sparePartSku}
                                {row.sparePartQty ? ` ×${row.sparePartQty}` : ''}
                              </span>
                            )}
                          </div>
                        )}
                        <div>
                          <span className="block text-[10px] font-bold uppercase text-slate-500">
                            Constat sur site (Pourquoi)
                          </span>
                          <p className="text-slate-800 whitespace-pre-line">
                            {row.constat || '—'}
                          </p>
                        </div>
                        <div>
                          <span className="block text-[10px] font-bold uppercase text-slate-500">
                            Impact électrique / mécanique (Comment)
                          </span>
                          <p className="text-slate-800 whitespace-pre-line">{row.impact || '—'}</p>
                        </div>
                      </motion.div>
                    ))}
                  </div>

                  {/* Tablet & Desktop Table (>= 640px) */}
                  <div className="hidden sm:block overflow-x-auto border border-slate-200 rounded-2xl">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F2F4F7] text-slate-800 border-b border-slate-200">
                          <th className="px-3 py-2 text-left font-bold w-[28%]">
                            Organe &amp; Tag IEC 81346
                          </th>
                          <th className="px-3 py-2 text-left font-bold w-[36%]">
                            Constat sur Site &amp; Cause ISO 14224
                          </th>
                          <th className="px-3 py-2 text-left font-bold w-[36%]">
                            Impact, Mode &amp; Pièce SKU eCl@ss
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {record.rca.map((row, idx) => (
                          <tr key={row.id || idx} className="bg-white">
                            <td className="px-3 py-2 font-bold text-slate-900 align-top space-y-1">
                              <div>{row.comp}</div>
                              {row.bomNodeTag && (
                                <div className="inline-block font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1]">
                                  {row.bomNodeTag}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-slate-700 align-top whitespace-pre-line space-y-1">
                              <div>{row.constat}</div>
                              {row.failureCauseCode && (
                                <div className="inline-block font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-[#B45309]">
                                  Cause ISO: {row.failureCauseCode}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-slate-700 align-top whitespace-pre-line space-y-1">
                              <div>{row.impact}</div>
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                {row.failureModeCode && (
                                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-[#BE123C]">
                                    Mode: {row.failureModeCode}
                                  </span>
                                )}
                                {row.maintenanceActionCode && (
                                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-[#047857]">
                                    Action: {row.maintenanceActionCode}
                                  </span>
                                )}
                                {row.sparePartSku && (
                                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-slate-800">
                                    SKU {row.sparePartSku}
                                    {row.sparePartQty ? ` ×${row.sparePartQty}` : ''}
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {record.actions && (
                <div>
                  <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] mb-1">
                    {record.type === 'note'
                      ? 'Astuce Ingénieur & Procédure Détaillée'
                      : 'Actions Réalisées & Détails Techniques'}
                  </h4>
                  <div className="bg-[#F2F4F7]/70 rounded-2xl p-3.5 text-slate-800 whitespace-pre-line leading-relaxed">
                    {record.actions}
                  </div>
                </div>
              )}

              {record.recommendations && (
                <div>
                  <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px] mb-1">
                    Recommandations &amp; Prévention de Récurrence
                  </h4>
                  <div className="bg-[#F2F4F7]/70 rounded-2xl p-3.5 text-slate-800 whitespace-pre-line leading-relaxed">
                    {record.recommendations}
                  </div>
                </div>
              )}

              {record.safetyNote && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-amber-950 space-y-1">
                  <div>
                    <strong className="text-[#B45309]">Sécurité / Consignation LOTO : </strong>
                    <span>{record.safetyNote}</span>
                  </div>
                  <div className="text-[10.5px] text-amber-800/90">
                    Note d’audit technique — Ne remplace pas la consignation physique officielle par
                    cadenas LOTO et vérification VAT.
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* One UI Action Bar (Min 44px touch targets, smooth press feedback) */}
      <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenPrintModal(record)}
            aria-label={`PDF / Imprimer A4 — ${record.refNumber}`}
            className="min-h-[44px] px-4 py-2 rounded-full bg-[#0369A1] hover:bg-[#0284C7] active:scale-[0.97] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF A4</span>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-label={`Détails & RCA — ${record.refNumber}`}
            className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#F2F4F7] hover:bg-slate-200/70 active:scale-[0.97] text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
          >
            {expanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Masquer</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Détails {hasRca ? `(${record.rca.length})` : ''}</span>
              </>
            )}
          </button>

          {onOpenMachineDossier && machine && (
            <button
              type="button"
              onClick={() => onOpenMachineDossier(machine.id)}
              className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#F2F4F7] hover:bg-slate-200/70 active:scale-[0.97] text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#0369A1]" />
              <span>{machine.code}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          {!record.isApproved && onApproveRecord && (
            <button
              type="button"
              onClick={() => onApproveRecord(record.id)}
              aria-label={`Approuver ${record.title}`}
              title="Approuver et verrouiller ce rapport"
              className="min-h-[44px] px-3 py-2 rounded-full bg-emerald-50 hover:bg-emerald-100 active:scale-[0.97] text-[#047857] text-xs font-bold inline-flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Approuver</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onEditRecord(record)}
            aria-label={`Éditer ${record.title}`}
            className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#F2F4F7] hover:bg-slate-200/70 active:scale-[0.97] text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {record.isApproved ? `Rév. ${rev + 1}` : 'Éditer'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onDuplicateRecord(record)}
            aria-label={`Dupliquer ${record.title}`}
            title="Dupliquer cette entrée"
            className="min-h-[44px] min-w-[44px] rounded-full bg-[#F2F4F7] hover:bg-slate-200/70 active:scale-[0.97] text-slate-700 inline-flex items-center justify-center transition-all cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onDeleteRecord(record)}
            aria-label={`Supprimer ${record.title}`}
            title="Supprimer cette entrée"
            className="min-h-[44px] min-w-[44px] rounded-full bg-rose-50 hover:bg-rose-100 active:scale-[0.97] text-[#BE123C] inline-flex items-center justify-center transition-all cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </motion.article>
  );
};
