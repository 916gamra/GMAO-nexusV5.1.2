import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { RecordStatus } from '../domain/types';
import { OneUISelect, SelectOption } from './OneUISelect';

interface EditorMetaSectionProps {
  isOpen: boolean;
  onToggle: () => void;
  hideHeader?: boolean;
  machineId: string;
  onChangeMachineId: (value: string) => void;
  machineOptions: ReadonlyArray<SelectOption>;
  machinesCount: number;
  date: string;
  onChangeDate: (value: string) => void;
  refNumber: string;
  onChangeRefNumber: (value: string) => void;
  title: string;
  onChangeTitle: (value: string) => void;
  status: RecordStatus;
  onChangeStatus: (value: RecordStatus) => void;
  statusOptions: ReadonlyArray<SelectOption<RecordStatus>>;
  downtime: string;
  onChangeDowntime: (value: string) => void;
  interventionDuration: string;
  onChangeInterventionDuration: (value: string) => void;
  technician: string;
  onChangeTechnician: (value: string) => void;
  summary: string;
  onChangeSummary: (value: string) => void;
  summaryLabel: string;
  summaryPlaceholder: string;
  revision: number;
}

export const EditorMetaSection: React.FC<EditorMetaSectionProps> = ({
  isOpen,
  onToggle,
  hideHeader = false,
  machineId,
  onChangeMachineId,
  machineOptions,
  machinesCount,
  date,
  onChangeDate,
  refNumber,
  onChangeRefNumber,
  title,
  onChangeTitle,
  status,
  onChangeStatus,
  statusOptions,
  downtime,
  onChangeDowntime,
  interventionDuration,
  onChangeInterventionDuration,
  technician,
  onChangeTechnician,
  summary,
  onChangeSummary,
  summaryLabel,
  summaryPlaceholder,
  revision,
}) => {
  return (
    <div>
      {!hideHeader && (
        <button
          type="button"
          onClick={onToggle}
          className="w-full min-h-[44px] flex items-center justify-between py-2 text-left text-xs font-bold text-[#0369A1] uppercase tracking-wider cursor-pointer"
        >
          <span>
            01. Identification Équipement &amp; Statut {revision > 1 ? `(Rév. ${revision})` : ''}
          </span>
          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      )}

      {(isOpen || hideHeader) && (
        <div className={`space-y-4 ${hideHeader ? '' : 'pt-2'}`}>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label
                htmlFor="editor-machine-select"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Machine / Équipement *
              </label>
              <OneUISelect
                id="editor-machine-select"
                ariaLabel="Machine ou équipement"
                sheetTitle="Sélectionner l’équipement"
                value={machineId}
                options={machineOptions}
                onChange={onChangeMachineId}
                variant="field"
                size="md"
                searchable={machinesCount > 4}
                searchPlaceholder="Chercher code (ELV-06) ou nom..."
                minMenuWidth={300}
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="editor-date-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Date d’intervention *
              </label>
              <input
                id="editor-date-input"
                type="date"
                value={date}
                onChange={(e) => onChangeDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 tabular-nums focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/20"
                required
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="editor-ref-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Réf. Rapport A4
              </label>
              <input
                id="editor-ref-input"
                type="text"
                value={refNumber}
                onChange={(e) => onChangeRefNumber(e.target.value)}
                placeholder="GMAO-RPT-2026-001"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono font-semibold text-slate-800 tabular-nums focus:border-[#0284C7] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8">
              <label
                htmlFor="editor-title-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Titre / Objet Technique Précis *
              </label>
              <input
                id="editor-title-input"
                type="text"
                value={title}
                onChange={(e) => onChangeTitle(e.target.value)}
                placeholder="Ex: Court-circuit chargeur 48V, fusion fusibles (2x 30A DC + 1x 15A AC)..."
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/20"
                required
              />
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="editor-status-select"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Statut Équipement
              </label>
              <OneUISelect<RecordStatus>
                id="editor-status-select"
                ariaLabel="Statut Équipement"
                sheetTitle="Statut Équipement"
                value={status}
                options={statusOptions}
                onChange={onChangeStatus}
                variant="field"
                size="md"
                minMenuWidth={220}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="editor-downtime-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Durée d’arrêt machine (Downtime)
              </label>
              <input
                id="editor-downtime-input"
                type="text"
                value={downtime}
                onChange={(e) => onChangeDowntime(e.target.value)}
                placeholder="Ex: 2h 15min / Arrêt ligne"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-800 focus:border-[#0284C7] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="editor-intervention-duration-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Durée effective d’intervention
              </label>
              <input
                id="editor-intervention-duration-input"
                type="text"
                value={interventionDuration}
                onChange={(e) => onChangeInterventionDuration(e.target.value)}
                placeholder="Ex: 1h 30min (Travail net)"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-800 focus:border-[#0284C7] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="editor-tech-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Ingénieur / Technicien Intervenant
              </label>
              <input
                id="editor-tech-input"
                type="text"
                value={technician}
                onChange={(e) => onChangeTechnician(e.target.value)}
                placeholder="Ex: Youssef — Ingénieur Maintenance"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#0284C7] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="editor-summary-textarea"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              {summaryLabel}
            </label>
            <textarea
              id="editor-summary-textarea"
              value={summary}
              onChange={(e) => onChangeSummary(e.target.value)}
              rows={4}
              placeholder={summaryPlaceholder}
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 leading-relaxed focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/20"
            />
          </div>
        </div>
      )}
    </div>
  );
};
