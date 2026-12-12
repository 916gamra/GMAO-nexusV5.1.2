import React, { useEffect, useMemo } from 'react';
import { CheckCircle2, Edit3, Lock, Printer, Share2, ShieldAlert, X } from 'lucide-react';
import { EngineeringRecord, Machine, SparePartCatalogueItem } from '../domain/types';
import {
  formatDateFR,
  formatDateTimeFR,
  formatMinutesToDuration,
} from '../domain/ledgerLogic';
import {
  computeBerAssessment,
  computeRecordEn13306Breakdown,
  EN13306_HOLD_REASONS,
  SUB_ORDER_STATUS_META,
  WORKSHOP_OPERATION_LABELS,
} from '../domain/en13306HoldLogic';
import {
  ISO_FAILURE_CAUSES,
  ISO_FAILURE_MODES,
  ISO_MAINTENANCE_ACTIONS,
  MACHINE_SUBSYSTEMS,
} from '../domain/isoCatalog';
import { DEFAULT_TECHNICIAN, RECORD_TYPE_META } from '../domain/recordMeta';
import { generateInterventionReportPdfFile } from '../utils/documentEngine';
import { shareFilesOrTextNative } from '../platform/nativeBridge';

interface A4ReportSheetProps {
  record: EngineeringRecord;
  machine: Machine | undefined;
  spareParts?: ReadonlyArray<SparePartCatalogueItem>;
  companyName?: string;
  isModalOpen: boolean;
  onCloseModal: () => void;
  onEditRecord: (record: EngineeringRecord) => void;
  onApproveRecord?: (recordId: string) => void;
}

export const A4ReportDocumentContent: React.FC<{
  record: EngineeringRecord;
  machine: Machine | undefined;
  spareParts?: ReadonlyArray<SparePartCatalogueItem>;
}> = ({ record, machine, spareParts = [] }) => {
  const mCode = machine?.code || 'N/A';
  const mName = machine?.name || 'Équipement non spécifié';
  const mFamily = machine?.family || 'N/A';
  const mZone = machine?.zone || 'Atelier Production';
  const mSerial = machine?.serialNumber || 'Non renseigné';
  const mManufacturer = machine?.manufacturer || 'Constructeur OEM';
  const mPower = machine?.powerRating || 'Standard Industriel';
  const headerInfo = RECORD_TYPE_META[record.type] || RECORD_TYPE_META.corrective;
  const rev = record.revision || 1;

  const sparePartsMap = useMemo(() => {
    const map = new Map<string, SparePartCatalogueItem>();
    for (const sp of spareParts) {
      map.set(sp.sku, sp);
    }
    return map;
  }, [spareParts]);

  const consumedSpareParts = useMemo(() => {
    if (!record.rca || record.rca.length === 0) return [];
    const aggregated = new Map<
      string,
      {
        sku: string;
        qty: number;
        bomTags: Set<string>;
        part?: SparePartCatalogueItem;
      }
    >();

    for (const row of record.rca) {
      if (!row.sparePartSku) continue;
      const sku = row.sparePartSku.trim();
      if (!sku) continue;
      const qty = Math.max(1, row.sparePartQty || 1);
      const existing = aggregated.get(sku);
      if (existing) {
        existing.qty += qty;
        if (row.bomNodeTag) existing.bomTags.add(row.bomNodeTag);
      } else {
        const tags = new Set<string>();
        if (row.bomNodeTag) tags.add(row.bomNodeTag);
        aggregated.set(sku, {
          sku,
          qty,
          bomTags: tags,
          part: sparePartsMap.get(sku),
        });
      }
    }
    return Array.from(aggregated.values());
  }, [record.rca, sparePartsMap]);

  const en13306 = useMemo(() => computeRecordEn13306Breakdown(record), [record]);
  const hasSubOrders = Boolean(record.subOrders && record.subOrders.length > 0);
  const showEn13306Section = en13306.hasControlledHold || hasSubOrders;
  const hasRca = Boolean(record.rca && record.rca.length > 0);
  const hasConsumedSpares = consumedSpareParts.length > 0;
  const hasCustomFields = Boolean(record.customFields && record.customFields.length > 0);

  let sectionCounter = 1;
  const secId = sectionCounter++;
  const secSummary = sectionCounter++;
  const secEn13306 = showEn13306Section ? sectionCounter++ : null;
  const secRca = hasRca ? sectionCounter++ : null;
  const secSpares = hasConsumedSpares ? sectionCounter++ : null;
  const secActions = sectionCounter++;
  const secParams = hasCustomFields ? sectionCounter++ : null;
  const secReco = sectionCounter++;
  const secSigs = sectionCounter++;

  const summaryHeading =
    record.type === 'corrective'
      ? 'Résumé Exécutif & Contexte de Défaillance (Executive Summary)'
      : record.type === 'preventive'
      ? 'Périmètre & Objectif de la Maintenance Préventive (EN 13306)'
      : 'Description du Mécanisme & Principe de Fonctionnement';

  const actionsHeading =
    record.type === 'corrective'
      ? 'Actions Correctives, Préventives & Remise en Conformité Réalisées'
      : record.type === 'preventive'
      ? 'Points d’Inspection, Mesures, Réglages & Consommables Remplacés'
      : 'Astuce Ingénieur, Procédure Détaillée & Pièges Techniques à Éviter';

  const recoHeading =
    record.type === 'corrective'
      ? 'Recommandations Techniques & Prévention de Récurrence (Boucle Auto-PM)'
      : record.type === 'preventive'
      ? 'Observations de Fiabilité & Prochaine Échéance'
      : 'Points Clés à Retenir & Références Techniques';

  return (
    <div className="a4-paper-sheet bg-white text-[#0F172A] p-4 sm:p-10 print:p-0 text-[12px] leading-relaxed">
      {/* En-tête formel A4 normé ISO 14224 / IEC 81346 */}
      <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 border-b-2 border-[#0F172A] pb-4 mb-5">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[9.5px] font-extrabold tracking-wider uppercase px-2 py-0.5 rounded-xs bg-[#0F172A] text-white">
              ISO 14224 · IEC 81346 · EN 13306 · eCl@ss
            </span>
            <span className="text-[10px] font-bold tracking-wider uppercase text-[#0369A1]">
              Département Ingénierie, Maintenance &amp; Fiabilité
            </span>
          </div>
          <h1 className="text-base sm:text-xl font-extrabold text-[#0F172A] tracking-tight leading-snug">
            {headerInfo.reportTitle}
          </h1>
          <p className="text-xs text-[#475569] font-medium">{headerInfo.reportSubtitle}</p>
        </div>

        {/* Cartouche Documentaire Normalisé (Document Control Box) */}
        <div className="sm:text-right shrink-0 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xs px-3 py-2 text-[11px] space-y-0.5 w-full sm:w-auto sm:min-w-[235px]">
          <div className="flex items-center justify-between sm:justify-end gap-2">
            <span className="font-bold text-[#475569]">Réf. Doc :</span>
            <span className="font-mono font-extrabold text-[#0F172A] tabular-nums">
              {record.refNumber || 'GMAO-RPT-2026'} · Rév. {String(rev).padStart(2, '0')}
            </span>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-2">
            <span className="font-bold text-[#475569]">Tag Machine :</span>
            <span className="font-mono font-extrabold text-[#0369A1] tabular-nums">{mCode}</span>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-2">
            <span className="font-bold text-[#475569]">Date :</span>
            <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
              {formatDateFR(record.date)}
            </span>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-2 pt-0.5 border-t border-[#E2E8F0]">
            <span className="font-bold text-[#475569]">Statut :</span>
            <span className="font-extrabold text-[#0F172A]">
              {record.status}{' '}
              {record.isApproved ? (
                <span className="font-mono text-[10px] text-[#047857]">[VERROUILLÉ LOTO]</span>
              ) : (
                <span className="font-mono text-[10px] text-[#B45309]">[ÉDITABLE]</span>
              )}
            </span>
          </div>
        </div>
      </header>

      {/* Section 1 : Identification Complète Équipement & Plaque Signalétique */}
      <div className="mb-5">
        <h2 className="text-xs font-bold uppercase tracking-wider bg-[#0F172A] text-white px-3 py-1.5 rounded-xs mb-2">
          {secId}. Fiche d’Identification de l’Équipement, Plaque Signalétique &amp; Intervention
        </h2>
        <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[520px] sm:min-w-0 border-collapse text-xs">
          <tbody>
            <tr>
              <th scope="row" className="text-left border border-[#CBD5E1] bg-[#F1F5F9] font-bold text-[#0F172A] px-3 py-1.5 w-[20%]">
                Équipement / Machine
              </th>
              <td className="border border-[#CBD5E1] px-3 py-1.5 w-[35%] font-bold text-[#0F172A]">
                {mName}
              </td>
              <th scope="row" className="text-left border border-[#CBD5E1] bg-[#F1F5F9] font-bold text-[#0F172A] px-3 py-1.5 w-[20%]">
                Code Fonctionnel
              </th>
              <td className="border border-[#CBD5E1] px-3 py-1.5 w-[25%]">
                <span className="font-mono font-extrabold text-[#0369A1] bg-[#E0F2FE] border border-sky-200 px-1.5 py-0.5 rounded-xs tabular-nums">
                  {mCode}
                </span>
              </td>
            </tr>
            <tr>
              <th scope="row" className="text-left border border-[#CBD5E1] bg-[#F1F5F9] font-bold text-[#0F172A] px-3 py-1.5">
                Famille &amp; Zone
              </th>
              <td className="border border-[#CBD5E1] px-3 py-1.5 text-[#1E293B]">
                {mFamily} · <span className="text-[#475569]">{mZone}</span>
              </td>
              <th scope="row" className="text-left border border-[#CBD5E1] bg-[#F1F5F9] font-bold text-[#0F172A] px-3 py-1.5">
                Constructeur / N° Série
              </th>
              <td className="border border-[#CBD5E1] px-3 py-1.5 font-mono text-[11px] text-[#1E293B] tabular-nums">
                {mManufacturer} · S/N: {mSerial}
              </td>
            </tr>
            <tr>
              <th scope="row" className="text-left border border-[#CBD5E1] bg-[#F1F5F9] font-bold text-[#0F172A] px-3 py-1.5">
                Calibre / Puissance
              </th>
              <td className="border border-[#CBD5E1] px-3 py-1.5 font-mono text-[11px] text-[#1E293B]">
                {mPower}
              </td>
              <th scope="row" className="text-left border border-[#CBD5E1] bg-[#F1F5F9] font-bold text-[#0F172A] px-3 py-1.5">
                Immobilisation / Travail
              </th>
              <td className="border border-[#CBD5E1] px-3 py-1.5 font-mono text-[11px] tabular-nums">
                <strong>Arrêt:</strong> {record.downtime || '0h 00min'} ·{' '}
                <strong>Net:</strong> {record.interventionDuration || 'Standard'}
              </td>
            </tr>
            <tr>
              <th scope="row" className="text-left border border-[#CBD5E1] bg-[#F1F5F9] font-bold text-[#0F172A] px-3 py-1.5">
                Intervenant Principal
              </th>
              <td className="border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#0F172A]">
                {record.technician || DEFAULT_TECHNICIAN}
              </td>
              <th scope="row" className="text-left border border-[#CBD5E1] bg-[#F1F5F9] font-bold text-[#0F172A] px-3 py-1.5">
                Nature / Catégorie
              </th>
              <td className="border border-[#CBD5E1] px-3 py-1.5 font-bold text-[#0F172A]">
                {headerInfo.label} ({record.type.toUpperCase()})
              </td>
            </tr>
            <tr>
              <th scope="row" className="text-left border border-[#CBD5E1] bg-[#F1F5F9] font-bold text-[#0F172A] px-3 py-1.5">
                Objet Technique
              </th>
              <td className="border border-[#CBD5E1] px-3 py-1.5 font-extrabold text-[#0F172A]" colSpan={3}>
                {record.title}
              </td>
            </tr>
          </tbody>
        </table>
        </div>
      </div>

      {/* Section 2 : Résumé Exécutif */}
      <div className="mb-5">
        <h2 className="text-xs font-bold uppercase tracking-wider bg-[#0F172A] text-white px-3 py-1.5 rounded-xs mb-2">
          {secSummary}. {summaryHeading}
        </h2>
        <div className="border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 rounded-xs text-[#1E293B] whitespace-pre-line text-justify">
          {record.summary || 'Aucune synthèse renseignée.'}
        </div>
      </div>

      {/* Section EN 13306 / ISO 55000 : Décomposition Temps & Traçabilité Sous-Ordres (si présente) */}
      {showEn13306Section && secEn13306 !== null && (
        <div className="mb-5 print-page-break-avoid space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider bg-[#0F172A] text-white px-3 py-1.5 rounded-xs">
            {secEn13306}. Décomposition des Temps (EN 13306 / IEC 60050-192) &amp; Sous-Ordres (ISO 55000)
          </h2>

          {/* Visual Stacked Bar */}
          <div className="border border-[#CBD5E1] bg-[#F8FAFC] p-3 rounded-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-[#0F172A]">
                Isolement du Temps Actif Technicien (MTTR) vs Délais Logistiques / Ateliers
              </span>
              <span className="font-mono font-extrabold text-[#0F172A] tabular-nums">
                MDT Total : {formatMinutesToDuration(en13306.totalDowntimeMinutes)}
              </span>
            </div>

            <div className="w-full h-2.5 rounded-xs bg-[#E2E8F0] overflow-hidden flex">
              {en13306.activeMaintenanceMinutes > 0 && (
                <div
                  className="h-full bg-[#0369A1]"
                  style={{ width: `${Math.max(4, en13306.activeSharePercent)}%` }}
                />
              )}
              {en13306.logisticDelayMinutes > 0 && (
                <div
                  className="h-full bg-[#D97706]"
                  style={{ width: `${Math.max(4, en13306.logisticSharePercent)}%` }}
                />
              )}
              {en13306.internalWorkshopDelayMinutes > 0 && (
                <div
                  className="h-full bg-[#7C3AED]"
                  style={{ width: `${Math.max(4, en13306.workshopSharePercent)}%` }}
                />
              )}
              {en13306.externalSubcontractDelayMinutes > 0 && (
                <div
                  className="h-full bg-[#BE123C]"
                  style={{ width: `${Math.max(4, en13306.externalSharePercent)}%` }}
                />
              )}
            </div>

            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full min-w-[520px] sm:min-w-0 border-collapse text-[11px]">
                <thead>
                  <tr className="bg-[#F1F5F9] text-[#0F172A]">
                    <th className="border border-[#CBD5E1] px-2.5 py-1.5 text-left font-bold">
                      Catégorie Temps (EN 13306)
                    </th>
                    <th className="border border-[#CBD5E1] px-2.5 py-1.5 text-left font-bold">
                      Entité Responsable
                    </th>
                    <th className="border border-[#CBD5E1] px-2.5 py-1.5 text-right font-bold">
                      Durée Comptabilisée
                    </th>
                    <th className="border border-[#CBD5E1] px-2.5 py-1.5 text-right font-bold">
                      Part du MDT
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-white">
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 font-bold text-[#0369A1]">
                      Temps Actif de Maintenance (MTTR)
                    </td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-[#1E293B]">
                      Équipe Maintenance / Technicien
                    </td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-right font-mono font-extrabold text-[#0369A1] tabular-nums">
                      {formatMinutesToDuration(en13306.activeMaintenanceMinutes)}
                    </td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-right font-mono font-bold tabular-nums">
                      {en13306.activeSharePercent}%
                    </td>
                  </tr>
                  <tr className="bg-[#F8FAFC]">
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 font-bold text-[#B45309]">
                      Délai Logistique (MLD · HOLD-PDR)
                    </td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-[#1E293B]">
                      Magasin Pièces &amp; Achats (PR / BES)
                    </td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-right font-mono font-bold tabular-nums">
                      {formatMinutesToDuration(en13306.logisticDelayMinutes)}
                    </td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-right font-mono tabular-nums">
                      {en13306.logisticSharePercent}%
                    </td>
                  </tr>
                  <tr className="bg-white">
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 font-bold text-[#7C3AED]">
                      Délai Atelier Interne (HOLD-INT-WS)
                    </td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-[#1E293B]">
                      Atelier Mécanique / Usinage / Soudure (BR)
                    </td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-right font-mono font-bold tabular-nums">
                      {formatMinutesToDuration(en13306.internalWorkshopDelayMinutes)}
                    </td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-right font-mono tabular-nums">
                      {en13306.workshopSharePercent}%
                    </td>
                  </tr>
                  <tr className="bg-[#F8FAFC]">
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 font-bold text-[#BE123C]">
                      Délai Sous-traitance Externe (HOLD-EXT-SUB)
                    </td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-[#1E293B]">
                      Prestataire Externe / Bobinage (SORT-EXT)
                    </td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-right font-mono font-bold tabular-nums">
                      {formatMinutesToDuration(en13306.externalSubcontractDelayMinutes)}
                    </td>
                    <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-right font-mono tabular-nums">
                      {en13306.externalSharePercent}%
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Sub-Orders & Gate Pass Traceability Table */}
          {hasSubOrders && record.subOrders && (
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full min-w-[540px] sm:min-w-0 border-collapse text-[11px]">
                <thead>
                  <tr className="bg-[#1E293B] text-white">
                    <th className="border border-[#1E293B] px-2.5 py-1.5 text-left font-bold w-[18%]">
                      Sous-Ordre &amp; Code
                    </th>
                    <th className="border border-[#1E293B] px-2.5 py-1.5 text-left font-bold w-[36%]">
                      Objet / N° Série / Prestataire / Spécifications
                    </th>
                    <th className="border border-[#1E293B] px-2.5 py-1.5 text-left font-bold w-[14%]">
                      Délai / Dates
                    </th>
                    <th className="border border-[#1E293B] px-2.5 py-1.5 text-left font-bold w-[20%]">
                      Statut &amp; Contrôle QC
                    </th>
                    <th className="border border-[#1E293B] px-2.5 py-1.5 text-right font-bold w-[12%]">
                      Coût / BER
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {record.subOrders.map((so, idx) => {
                    const reasonMeta = EN13306_HOLD_REASONS[so.holdReasonCode];
                    const statusMeta = SUB_ORDER_STATUS_META[so.status];
                    const ber = computeBerAssessment(so.costAmount, so.replacementValue);
                    return (
                      <tr key={so.id || idx} className={idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}>
                        <td className="border border-[#CBD5E1] px-2.5 py-2 align-top space-y-0.5">
                          <div className="font-mono font-extrabold text-[#0F172A] tabular-nums">
                            {so.code}
                          </div>
                          <div className="font-mono text-[9.5px] font-bold text-[#0369A1]">
                            {so.holdReasonCode}
                          </div>
                          <div className="text-[10px] text-[#475569]">
                            {reasonMeta.responsibilityOwner}
                          </div>
                        </td>
                        <td className="border border-[#CBD5E1] px-2.5 py-2 align-top space-y-0.5 text-[#1E293B]">
                          <div className="font-bold text-[#0F172A]">{so.title}</div>
                          {so.sparePartSku && (
                            <div className="font-mono text-[10px] text-[#0369A1]">
                              SKU: {so.sparePartSku} · Qté ×{so.quantity || 1}
                              {so.priorityClass ? ` · Crit. ${so.priorityClass}` : ''}
                            </div>
                          )}
                          {so.workshopOperation && (
                            <div className="text-[10px] text-[#475569]">
                              {WORKSHOP_OPERATION_LABELS[so.workshopOperation]} (
                              {so.isFabrication ? 'Fabrication' : 'Réparation'})
                              {so.dimensionsOrSpec ? ` — ${so.dimensionsOrSpec}` : ''}
                            </div>
                          )}
                          {(so.assetSerialNumber || so.vendorName) && (
                            <div className="font-mono text-[10px] text-[#475569]">
                              {so.assetSerialNumber ? `S/N: ${so.assetSerialNumber}` : ''}
                              {so.assetSerialNumber && so.vendorName ? ' · ' : ''}
                              {so.vendorName ? `Prestataire: ${so.vendorName}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="border border-[#CBD5E1] px-2.5 py-2 align-top font-mono text-[10.5px] tabular-nums">
                          <div className="font-bold text-[#0F172A]">
                            {so.delayDuration || '0h 00m'}
                          </div>
                          {so.gatePassDate && (
                            <div className="text-[9.5px] text-[#475569]">
                              Sortie: {formatDateFR(so.gatePassDate)}
                            </div>
                          )}
                          {so.returnDate && (
                            <div className="text-[9.5px] text-[#047857]">
                              Retour: {formatDateFR(so.returnDate)}
                            </div>
                          )}
                        </td>
                        <td className="border border-[#CBD5E1] px-2.5 py-2 align-top space-y-0.5">
                          <div className="font-bold text-[#0F172A]">{statusMeta.shortLabel}</div>
                          {so.holdReasonCode === 'HOLD-EXT-SUB' && (
                            <div
                              className={`font-mono text-[9.5px] font-bold ${
                                so.qcPassed ? 'text-[#047857]' : 'text-[#B45309]'
                              }`}
                            >
                              {so.qcPassed ? '✓ QC Réception Validé' : '⏳ QC Réception En Attente'}
                            </div>
                          )}
                          {so.qcInspectionNotes && (
                            <div className="text-[10px] text-[#475569]">{so.qcInspectionNotes}</div>
                          )}
                        </td>
                        <td className="border border-[#CBD5E1] px-2.5 py-2 align-top text-right font-mono tabular-nums">
                          {typeof so.costAmount === 'number' ? (
                            <>
                              <div className="font-bold text-[#0F172A]">{so.costAmount}</div>
                              {ber && (
                                <div
                                  className={`text-[9.5px] font-extrabold ${
                                    ber.isBeyondEconomicalRepair
                                      ? 'text-[#BE123C]'
                                      : 'text-[#047857]'
                                  }`}
                                >
                                  BER {ber.ratioPercent}%
                                </div>
                              )}
                            </>
                          ) : (
                            <span className="text-[#94A3B8]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Section 3 : Matrice RCA ISO 14224 & IEC 81346 (si présente) */}
      {hasRca && secRca !== null && (
        <div className="mb-5">
          <h2 className="text-xs font-bold uppercase tracking-wider bg-[#0F172A] text-white px-3 py-1.5 rounded-xs mb-2">
            {secRca}. Matrice de Diagnostic ISO 14224 &amp; Analyse des Causes Racines (RCA — 4 Questions)
          </h2>
          <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[520px] sm:min-w-0 border-collapse text-xs">
            <thead>
              <tr className="bg-[#1E293B] text-white">
                <th className="border border-[#1E293B] px-2.5 py-2 text-left font-bold w-[28%]">
                  1. Où ? Organe &amp; Tag IEC 81346
                </th>
                <th className="border border-[#1E293B] px-2.5 py-2 text-left font-bold w-[36%]">
                  2. Pourquoi ? Cause Racine &amp; Constat Terrain
                </th>
                <th className="border border-[#1E293B] px-2.5 py-2 text-left font-bold w-[36%]">
                  3. Comment &amp; Quoi ? Mode, Impact &amp; Action ISO
                </th>
              </tr>
            </thead>
            <tbody>
              {record.rca.map((row, idx) => {
                const subSysMeta = row.subSystem ? MACHINE_SUBSYSTEMS[row.subSystem] : undefined;
                const modeMeta = row.failureModeCode
                  ? ISO_FAILURE_MODES.find((m) => m.code === row.failureModeCode)
                  : undefined;
                const causeMeta = row.failureCauseCode
                  ? ISO_FAILURE_CAUSES.find((c) => c.code === row.failureCauseCode)
                  : undefined;
                const actMeta = row.maintenanceActionCode
                  ? ISO_MAINTENANCE_ACTIONS.find((a) => a.code === row.maintenanceActionCode)
                  : undefined;

                return (
                  <tr key={row.id || idx} className={idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}>
                    <td className="border border-[#CBD5E1] px-2.5 py-2 font-bold text-[#0F172A] align-top space-y-1">
                      <div>{row.comp || '—'}</div>
                      <div className="flex flex-wrap gap-1 font-mono text-[9.5px] font-bold">
                        {row.bomNodeTag && (
                          <span className="px-1.5 py-0.5 rounded-xs bg-[#E0F2FE] text-[#0369A1] border border-sky-200">
                            IEC: {row.bomNodeTag}
                          </span>
                        )}
                        {subSysMeta && (
                          <span className="px-1.5 py-0.5 rounded-xs bg-slate-100 text-slate-700 border border-slate-300">
                            {subSysMeta.shortCode}
                          </span>
                        )}
                        {row.sparePartSku && (
                          <span className="px-1.5 py-0.5 rounded-xs bg-slate-100 text-slate-800 border border-slate-300">
                            SKU: {row.sparePartSku}
                            {row.sparePartQty ? ` ×${row.sparePartQty}` : ''}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="border border-[#CBD5E1] px-2.5 py-2 text-[#1E293B] align-top space-y-1">
                      {row.failureCauseCode && (
                        <div className="font-mono text-[10px] font-bold text-[#B45309] bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-xs inline-block">
                          Cause [{row.failureCauseCode}] : {causeMeta?.label || row.failureCauseCode}
                        </div>
                      )}
                      <div className="whitespace-pre-line">{row.constat || '—'}</div>
                    </td>

                    <td className="border border-[#CBD5E1] px-2.5 py-2 text-[#1E293B] align-top space-y-1">
                      <div className="flex flex-wrap gap-1 font-mono text-[9.5px] font-bold">
                        {row.failureModeCode && (
                          <span className="px-1.5 py-0.5 rounded-xs bg-rose-50 text-[#BE123C] border border-rose-200">
                            Mode [{row.failureModeCode}] : {modeMeta?.label.split('(')[0].trim() || row.failureModeCode}
                          </span>
                        )}
                        {row.maintenanceActionCode && (
                          <span className="px-1.5 py-0.5 rounded-xs bg-emerald-50 text-[#047857] border border-emerald-200">
                            Act [{row.maintenanceActionCode}] : {actMeta?.label.split('/')[0].trim() || row.maintenanceActionCode}
                          </span>
                        )}
                      </div>
                      <div className="whitespace-pre-line">{row.impact || '—'}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* Section 4 (optionnelle) : Nomenclature des Pièces de Rechange Consommées (eCl@ss / ISO 8000) */}
      {hasConsumedSpares && secSpares !== null && (
        <div className="mb-5 print-page-break-avoid">
          <h2 className="text-xs font-bold uppercase tracking-wider bg-[#0F172A] text-white px-3 py-1.5 rounded-xs mb-2">
            {secSpares}. Nomenclature des Pièces de Rechange Consommées (Standard eCl@ss / ISO 8000)
          </h2>
          <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[520px] sm:min-w-0 border-collapse text-xs">
            <thead>
              <tr className="bg-[#F1F5F9] text-[#0F172A]">
                <th className="border border-[#CBD5E1] px-2.5 py-1.5 text-left font-bold w-[16%]">
                  Code SKU
                </th>
                <th className="border border-[#CBD5E1] px-2.5 py-1.5 text-left font-bold w-[46%]">
                  Désignation Canonique (GROUPE, TYPE, SPECS, OEM)
                </th>
                <th className="border border-[#CBD5E1] px-2.5 py-1.5 text-left font-bold w-[24%]">
                  Emplacement &amp; Tag BOM
                </th>
                <th className="border border-[#CBD5E1] px-2.5 py-1.5 text-center font-bold w-[14%]">
                  Qté Sortie
                </th>
              </tr>
            </thead>
            <tbody>
              {consumedSpareParts.map((item, idx) => (
                <tr key={item.sku} className={idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}>
                  <td className="border border-[#CBD5E1] px-2.5 py-1.5 font-mono font-extrabold text-[#0369A1] tabular-nums">
                    {item.sku}
                  </td>
                  <td className="border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-[#0F172A]">
                    {item.part
                      ? item.part.shortDescription
                      : `PIÈCE CODIFIÉE SKU ${item.sku} (RATTACHÉE RCA)`}
                  </td>
                  <td className="border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-[10.5px] text-[#475569]">
                    <div>{item.part?.warehouseBin || 'Magasin Central'}</div>
                    {item.bomTags.size > 0 && (
                      <div className="text-[#0369A1] font-bold">
                        {Array.from(item.bomTags).join(', ')}
                      </div>
                    )}
                  </td>
                  <td className="border border-[#CBD5E1] px-2.5 py-1.5 text-center font-mono font-extrabold text-[#047857] tabular-nums">
                    ×{item.qty}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* Section Actions / Procédure */}
      <div className="mb-5">
        <h2 className="text-xs font-bold uppercase tracking-wider bg-[#0F172A] text-white px-3 py-1.5 rounded-xs mb-2">
          {secActions}. {actionsHeading}
        </h2>
        <div className="border border-[#CBD5E1] bg-white p-3.5 rounded-xs text-[#0F172A] whitespace-pre-line">
          {record.actions || 'Aucun détail renseigné.'}
        </div>
      </div>

      {/* Section Paramètres & Relevés Métrologiques */}
      {hasCustomFields && secParams !== null && (
        <div className="mb-5 print-page-break-avoid">
          <h2 className="text-xs font-bold uppercase tracking-wider bg-[#0F172A] text-white px-3 py-1.5 rounded-xs mb-2">
            {secParams}. Relevés Métrologiques, Paramètres &amp; Références Techniques
          </h2>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#F1F5F9] text-[#0F172A]">
                <th className="border border-[#CBD5E1] px-3 py-1.5 text-left font-bold w-[42%]">
                  Paramètre / Point de Mesure Physique
                </th>
                <th className="border border-[#CBD5E1] px-3 py-1.5 text-left font-bold w-[58%]">
                  Valeur Relevée / Calibre / Tolérance ISO
                </th>
              </tr>
            </thead>
            <tbody>
              {record.customFields.map((cf, idx) => (
                <tr key={cf.id || idx} className={idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}>
                  <td className="border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#1E293B]">
                    {cf.label}
                  </td>
                  <td className="border border-[#CBD5E1] px-3 py-1.5 font-mono font-semibold text-[#0F172A] tabular-nums">
                    {cf.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Section Recommandations & Sécurité LOTO */}
      <div className="mb-6 print-page-break-avoid">
        <h2 className="text-xs font-bold uppercase tracking-wider bg-[#0F172A] text-white px-3 py-1.5 rounded-xs mb-2">
          {secReco}. {recoHeading}
        </h2>
        <div className="border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 rounded-xs text-[#0F172A] whitespace-pre-line">
          {record.recommendations || 'Aucune recommandation complémentaire.'}
        </div>

        {record.safetyNote && (
          <div className="mt-2.5 border border-amber-300 bg-amber-50/70 px-3.5 py-2.5 rounded-xs text-xs text-amber-950 space-y-1">
            <div>
              <span className="font-bold uppercase tracking-wide text-[#B45309]">
                Consignation &amp; Sécurité (LOTO / HSE) :{' '}
              </span>
              <span className="font-semibold">{record.safetyNote}</span>
            </div>
            <div className="text-[10px] text-amber-800">
              Conformité HSE : Ce rapport atteste les opérations documentées mais ne se substitue pas
              à la procédure physique de consignation par cadenas LOTO nominatif et vérification
              d’absence de tension (VAT).
            </div>
          </div>
        )}
      </div>

      {/* Section 3 Blocs de Signatures Standardisés */}
      <div className="print-page-break-avoid mt-6">
        <h2 className="text-xs font-bold uppercase tracking-wider bg-[#0F172A] text-white px-3 py-1.5 rounded-xs mb-2">
          {secSigs}. Validation Technique, Approbation Ingénierie &amp; Levée LOTO
        </h2>
        <div className="grid grid-cols-3 gap-3">
          <div className="border border-[#CBD5E1] rounded-xs p-3 bg-white flex flex-col justify-between min-h-[96px]">
            <div>
              <div className="text-[11px] font-bold uppercase text-[#0F172A] border-b border-[#E2E8F0] pb-1 mb-1.5">
                1. Ingénieur / Intervenant
              </div>
              <div className="text-[11px] text-[#475569]">
                Intervenant :{' '}
                <strong className="text-[#0F172A]">
                  {record.technician || DEFAULT_TECHNICIAN}
                </strong>
              </div>
              <div className="text-[10.5px] text-[#475569] font-mono tabular-nums mt-0.5">
                Saisie : {formatDateTimeFR(record.updatedAt || record.date)}
              </div>
            </div>
            <div className="border-t border-dashed border-[#94A3B8] pt-1 mt-5 text-[10px] text-[#64748B] text-center">
              Nom &amp; Signature Intervenant
            </div>
          </div>

          <div className="border border-[#CBD5E1] rounded-xs p-3 bg-white flex flex-col justify-between min-h-[96px]">
            <div>
              <div className="text-[11px] font-bold uppercase text-[#0F172A] border-b border-[#E2E8F0] pb-1 mb-1.5">
                2. Approbation Maintenance
              </div>
              <div className="text-[11px] text-[#475569]">
                {record.isApproved ? (
                  <>
                    Approuvé :{' '}
                    <strong className="text-[#047857]">
                      {record.approvedBy || record.technician || DEFAULT_TECHNICIAN}
                    </strong>
                  </>
                ) : (
                  'Visa : ______________________'
                )}
              </div>
              <div className="text-[10.5px] text-[#475569] font-mono tabular-nums mt-0.5">
                {record.isApproved
                  ? `Verrouillé : ${formatDateTimeFR(record.approvedAt)}`
                  : 'Date : ____/____/2026'}
              </div>
            </div>
            <div className="border-t border-dashed border-[#94A3B8] pt-1 mt-5 text-[10px] text-[#64748B] text-center">
              {record.isApproved ? 'Sceau Numérique LOTO Actif' : 'Visa & Cachet Ingénierie'}
            </div>
          </div>

          <div className="border border-[#CBD5E1] rounded-xs p-3 bg-white flex flex-col justify-between min-h-[96px]">
            <div>
              <div className="text-[11px] font-bold uppercase text-[#0F172A] border-b border-[#E2E8F0] pb-1 mb-1.5">
                3. Réception Production / HSE
              </div>
              <div className="text-[11px] text-[#475569]">Réception : _________________</div>
              <div className="text-[10.5px] text-[#475569] font-mono mt-0.5">
                Remise en service : ____:____
              </div>
            </div>
            <div className="border-t border-dashed border-[#94A3B8] pt-1 mt-5 text-[10px] text-[#64748B] text-center">
              Réception Équipement &amp; Levée LOTO
            </div>
          </div>
        </div>
      </div>

      {/* Pied de page A4 */}
      <footer className="mt-6 pt-2.5 border-t border-[#CBD5E1] flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#64748B]">
        <span>
          Document Technique Officiel — GMAO Field Ledger (ISO 14224 / IEC 81346) • Équipement :{' '}
          <strong className="font-mono text-[#0F172A]">{mCode}</strong> ({mFamily})
        </span>
        <span className="font-mono tabular-nums">
          Format Standardisé A4 • {record.refNumber} (Rév. {String(rev).padStart(2, '0')})
        </span>
      </footer>
    </div>
  );
};

export const A4ReportSheet: React.FC<A4ReportSheetProps> = ({
  record,
  machine,
  spareParts = [],
  companyName = 'CIOB Industrie',
  isModalOpen,
  onCloseModal,
  onEditRecord,
  onApproveRecord,
}) => {
  useEffect(() => {
    if (!isModalOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseModal();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isModalOpen, onCloseModal]);

  const handleTriggerPrint = () => {
    const prevTitle = document.title;
    const cleanRef = (record.refNumber || 'GMAO-RPT').replace(/[^A-Z0-9_-]/gi, '_');
    const cleanCode = (machine?.code || 'EQUIP').replace(/[^A-Z0-9_-]/gi, '_');
    document.title = `${cleanRef}_${cleanCode}_${record.date}`;
    window.print();
    window.setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  const handleNativeSharePdf = async () => {
    const pdfFile = generateInterventionReportPdfFile(
      record,
      machine,
      spareParts,
      companyName
    );
    await shareFilesOrTextNative({
      title: `Rapport GMAO ${record.refNumber} — ${machine?.code || ''}`,
      text: `Rapport d'intervention GMAO ${record.refNumber} (${machine?.code || 'N/A'}) : ${record.title}`,
      files: [pdfFile],
    });
  };

  return (
    <>
      {/* Dedicated Print-Only Container (Always present for @media print when a record is active) */}
      <div className="hidden print:block print-only-sheet">
        <A4ReportDocumentContent record={record} machine={machine} spareParts={spareParts} />
      </div>

      {/* Interactive A4 Preview Modal (Hidden during @media print) */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs overflow-y-auto no-print p-3 sm:p-6 flex flex-col items-center"
          role="dialog"
          aria-modal="true"
          aria-label={`Aperçu Rapport A4 — ${record.title}`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onCloseModal();
          }}
        >
          {/* Floating A4 Action Toolbar */}
          <div className="w-full max-w-[210mm] shrink-0 bg-[#0F172A] text-white rounded-xl px-3.5 sm:px-4 py-2.5 sm:py-3 mb-3 flex flex-wrap items-center justify-between gap-2.5 shadow-lg sticky top-2 z-10">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#0369A1] text-white tabular-nums whitespace-nowrap shrink-0">
                {machine?.code || 'N/A'}
              </span>
              <span className="text-xs sm:text-sm font-semibold truncate">
                {record.refNumber} — Feuille A4 ({formatDateFR(record.date)})
              </span>
              {record.isApproved ? (
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-900/70 border border-emerald-500/40 text-emerald-300 font-mono text-[10px] font-bold">
                  <Lock className="w-3 h-3" />
                  <span>Verrouillé LOTO</span>
                </span>
              ) : (
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-900/60 border border-amber-500/40 text-amber-300 font-mono text-[10px] font-bold">
                  <ShieldAlert className="w-3 h-3" />
                  <span>Brouillon ouvert</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
              {!record.isApproved && onApproveRecord && record.id && (
                <button
                  type="button"
                  onClick={() => onApproveRecord(record.id)}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-[#047857] hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Approuver LOTO</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleNativeSharePdf}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Partager PDF (Android)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onCloseModal();
                  onEditRecord(record);
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{record.isApproved ? 'Révision' : 'Modifier'}</span>
              </button>
              <button
                type="button"
                onClick={handleTriggerPrint}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimer A4</span>
              </button>
              <button
                type="button"
                onClick={onCloseModal}
                aria-label="Fermer l'aperçu A4"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* A4 Sheet Representation */}
          <div className="w-full max-w-[210mm] shrink-0 bg-white rounded-lg shadow-2xl border border-slate-300 mb-8 overflow-hidden">
            <A4ReportDocumentContent record={record} machine={machine} spareParts={spareParts} />
          </div>
        </div>
      )}
    </>
  );
};

