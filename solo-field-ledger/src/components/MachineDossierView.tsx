import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Eye,
  FileText,
  Layers,
  Package,
  Play,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CriticalityClass,
  EngineeringRecord,
  Machine,
  MachineDocCategory,
  MachineDocumentMeta,
  MachinePmPlanItem,
  MachineSubSystemCode,
  SparePartCatalogueItem,
} from '../domain/types';
import { computeMachineDossierSummary } from '../domain/ledgerLogic';
import {
  ASSEMBLY_TEMPLATES,
  computeFleetReliabilityMetrics,
  ISO_PM_ACTIVITY_META,
  MACHINE_SUBSYSTEMS,
} from '../domain/isoCatalog';
import { collectFleetPmSchedule } from '../domain/preventiveCalendarLogic';
import {
  computeMachineHealthIndex,
  HEALTH_BAND_META,
} from '../domain/industrialCognition';
import { loadMachineDocumentRecordById } from '../storage/db';
import { shareFilesOrTextNative } from '../platform/nativeBridge';
import { OneUISelect, SelectOption } from './OneUISelect';
import { RecordCard } from './RecordCard';
import { PdfViewerModal } from './PdfViewerModal';

interface MachineDossierViewProps {
  machine: Machine | undefined;
  records: ReadonlyArray<EngineeringRecord>;
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  documentsMeta?: ReadonlyArray<MachineDocumentMeta>;
  onBack: () => void;
  onNewRecordForMachine: (machineId: string) => void;
  onExecutePmPlan?: (machine: Machine, pmPlan: MachinePmPlanItem) => void;
  onInstallTemplate: (
    machineId: string,
    templateId: string,
    options?: {
      customName?: string;
      subSystem?: MachineSubSystemCode;
      customSpecs?: Record<string, string>;
      criticality?: CriticalityClass;
    }
  ) => Promise<string | null>;
  onUploadPdfDocument?: (params: {
    machineId: string;
    file: File;
    category: MachineDocCategory;
    customTitle?: string;
  }) => Promise<MachineDocumentMeta>;
  onDeletePdfDocument?: (docId: string) => Promise<void>;
  onOpenPrintModal: (record: EngineeringRecord) => void;
  onEditRecord: (record: EngineeringRecord) => void;
  onDuplicateRecord: (record: EngineeringRecord) => void;
  onDeleteRecord: (record: EngineeringRecord) => void;
  onApproveRecord?: (recordId: string) => void;
  onNotify?: (msg: string) => void;
}

type DossierSubTab = 'bom' | 'pm' | 'history' | 'docs';

const DOC_CATEGORY_LABELS: Record<MachineDocCategory, string> = {
  SCHEMA_ELEC: 'Schéma Électrique',
  SCHEMA_ELECTRIQUE: 'Schéma Électrique',
  SCHEMA_HYD: 'Schéma Hydraulique / Pneumatique',
  SCHEMA_HYDRAULIQUE: 'Schéma Hydraulique / Pneumatique',
  MANUEL_OEM: 'Manuel Constructeur OEM',
  PROCEDURE_LOTO: 'Procédure LOTO / Sécurité',
  CONSIGNE_SEC: 'Notice Sécurité / LOTO',
  NOTICE_SECURITE: 'Notice Sécurité / LOTO',
  FICHE_TECH: 'Fiche Technique',
  CATALOGUE_PDR: 'Catalogue Pièces Détachées',
  AUTRE: 'Autre Document Technique',
};

const CRITICALITY_BADGES: Record<CriticalityClass, { label: string; className: string }> = {
  A: {
    label: 'Classe A · Cœur Battant (Critique)',
    className: 'bg-rose-100 text-[#BE123C] border-rose-200',
  },
  B: {
    label: 'Classe B · Essentiel',
    className: 'bg-amber-100 text-[#B45309] border-amber-200',
  },
  C: {
    label: 'Classe C · Secondaire',
    className: 'bg-slate-100 text-slate-700 border-slate-300',
  },
};

export const MachineDossierView: React.FC<MachineDossierViewProps> = ({
  machine,
  records,
  spareParts,
  documentsMeta = [],
  onBack,
  onNewRecordForMachine,
  onExecutePmPlan,
  onInstallTemplate,
  onUploadPdfDocument,
  onDeletePdfDocument,
  onOpenPrintModal,
  onEditRecord,
  onDuplicateRecord,
  onDeleteRecord,
  onApproveRecord,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<DossierSubTab>('bom');
  const [isTemplateDrawerOpen, setIsTemplateDrawerOpen] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    ASSEMBLY_TEMPLATES[0].id
  );
  const [customAssemblyName, setCustomAssemblyName] = useState('');
  const [customCriticality, setCustomCriticality] = useState<CriticalityClass>('A');
  const [customSpecs, setCustomSpecs] = useState<Record<string, string>>({});

  // PDF upload & viewer state
  const [docCategory, setDocCategory] = useState<MachineDocCategory>('SCHEMA_ELEC');
  const [docCustomTitle, setDocCustomTitle] = useState('');
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [activeViewerDoc, setActiveViewerDoc] = useState<MachineDocumentMeta | null>(null);
  const pdfFileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedTemplate = useMemo(
    () =>
      ASSEMBLY_TEMPLATES.find((t) => t.id === selectedTemplateId) || ASSEMBLY_TEMPLATES[0],
    [selectedTemplateId]
  );

  const sparePartsMap = useMemo(() => {
    const map = new Map<string, SparePartCatalogueItem>();
    for (const sp of spareParts) {
      map.set(sp.sku, sp);
    }
    return map;
  }, [spareParts]);

  const templateSelectOptions = useMemo<SelectOption[]>(
    () =>
      ASSEMBLY_TEMPLATES.map((tpl) => ({
        value: tpl.id,
        badge: tpl.defaultSubSystem,
        label: tpl.name,
        subtitle: `${tpl.inheritedPmTasks.length} gamme(s) PM héritée(s)`,
      })),
    []
  );

  const criticalitySelectOptions = useMemo<SelectOption<CriticalityClass>[]>(
    () => [
      { value: 'A', badge: 'A', label: 'Classe A · Cœur Battant (Critique)' },
      { value: 'B', badge: 'B', label: 'Classe B · Essentiel' },
      { value: 'C', badge: 'C', label: 'Classe C · Secondaire' },
    ],
    []
  );

  if (!machine) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <p className="text-sm text-slate-600">Machine introuvable.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-3 min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer"
        >
          Retour au Parc Machines
        </button>
      </div>
    );
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const { machineRecords, correctiveCount, preventiveCount, noteCount } =
    computeMachineDossierSummary(machine.id, records);

  const reliability = computeFleetReliabilityMetrics([machine], records);
  const machineReliability = reliability.machineMetrics[0];

  const pmSchedule = collectFleetPmSchedule([machine], todayIso);
  const healthReport = computeMachineHealthIndex(
    machine,
    records,
    pmSchedule.items,
    todayIso
  );
  const healthMeta = HEALTH_BAND_META[healthReport.band];

  const bomNodes = machine.bomNodes || [];
  const pmPlans = machine.pmPlans || [];
  const machineDocs = documentsMeta.filter((d) => d.machineId === machine.id);

  const handlePdfFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUploadPdfDocument) return;
    setIsUploadingPdf(true);
    try {
      const meta = await onUploadPdfDocument({
        machineId: machine.id,
        file,
        category: docCategory,
        customTitle: docCustomTitle.trim() || undefined,
      });
      setDocCustomTitle('');
      onNotify?.(
        `Document PDF « ${meta.title} » attaché à ${machine.code} (${meta.pageCount || 1} page(s)).`
      );
    } catch {
      onNotify?.('Erreur lors de l’analyse ou de l’enregistrement du PDF.');
    } finally {
      setIsUploadingPdf(false);
      if (pdfFileInputRef.current) pdfFileInputRef.current.value = '';
    }
  };

  const handleShareMachinePdf = async (doc: MachineDocumentMeta) => {
    const rec = await loadMachineDocumentRecordById(doc.id);
    if (!rec?.blob) {
      onNotify?.('Fichier PDF introuvable en cache.');
      return;
    }
    const file = new File([rec.blob], doc.fileName || `${doc.title}.pdf`, {
      type: 'application/pdf',
    });
    await shareFilesOrTextNative({
      title: `[${machine.code}] ${doc.title}`,
      text: `Document technique PDF (${DOC_CATEGORY_LABELS[doc.category]}) pour ${machine.code} — ${machine.name}`,
      files: [file],
    });
    onNotify?.('Partage PDF déclenché.');
  };

  const handleSelectTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = ASSEMBLY_TEMPLATES.find((t) => t.id === tplId);
    if (tpl) {
      setCustomAssemblyName(tpl.name);
      setCustomCriticality(tpl.defaultCriticality);
      const specsInit: Record<string, string> = {};
      for (const f of tpl.attributeFields) {
        specsInit[f.key] = f.defaultValue;
      }
      setCustomSpecs(specsInit);
    }
  };

  const handleMountTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    await onInstallTemplate(machine.id, selectedTemplate.id, {
      customName: customAssemblyName || selectedTemplate.name,
      subSystem: selectedTemplate.defaultSubSystem,
      criticality: customCriticality,
      customSpecs,
    });
    setIsTemplateDrawerOpen(false);
  };

  return (
    <div className="space-y-4">
      {/* Header Card with Machine Identity, MTBF/MTTR Reliability & Sub-Tabs */}
      <div className="bg-white border border-slate-900/[0.06] rounded-[24px] p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 pb-3.5">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[42px] px-4 py-2 rounded-full bg-[#F2F4F7] hover:bg-slate-200/70 active:scale-[0.97] text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Retour au Parc</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                handleSelectTemplate(ASSEMBLY_TEMPLATES[0].id);
                setIsTemplateDrawerOpen((prev) => !prev);
                setSubTab('bom');
              }}
              className="min-h-[42px] px-4 py-2 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[#047857] text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>+ Monter Assemblage (Plug &amp; Play)</span>
            </button>

            <button
              type="button"
              onClick={() => onNewRecordForMachine(machine.id)}
              className="min-h-[42px] px-4 py-2 rounded-full bg-[#0369A1] hover:bg-[#0284C7] active:scale-[0.97] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nouvelle entrée ({machine.code})</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
              <span className="font-mono text-sm font-extrabold text-[#0369A1] tabular-nums">
                {machine.code}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-slate-700">{machine.family}</span>
              {machine.zone && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{machine.zone}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#E0F2FE] text-[#0369A1]">
                Normes IEC 81346 &amp; ISO 14224
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                {machine.name}
              </h2>
              <span
                className={`font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-full border tabular-nums ${healthMeta.badgeClass}`}
              >
                Santé {healthReport.score}/100 · {healthMeta.shortLabel}
              </span>
            </div>

            {healthReport.reasons.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {healthReport.reasons.map((r) => (
                  <span
                    key={r.code}
                    className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-lg border ${
                      r.severity === 'critical'
                        ? 'bg-rose-50 text-[#BE123C] border-rose-200/80'
                        : r.severity === 'warning'
                        ? 'bg-amber-50 text-[#B45309] border-amber-200/80'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    <strong className="font-mono">{r.delta} pts</strong> · {r.label}
                  </span>
                ))}
              </div>
            )}

            {machineReliability?.autoPmRecommendation && (
              <p className="text-xs font-semibold text-[#B45309] mt-2 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-1.5">
                ⚡ Boucle de Rétroaction ISO 14224 : {machineReliability.autoPmRecommendation}
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 bg-[#F8FAFC] border border-slate-200 rounded-2xl p-3 text-center shrink-0">
            <div>
              <div className="font-mono text-sm sm:text-base font-extrabold text-[#0369A1] tabular-nums">
                {bomNodes.length}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">Organes BOM</div>
            </div>
            <div>
              <div className="font-mono text-sm sm:text-base font-extrabold text-[#047857] tabular-nums">
                {pmPlans.length}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">Gammes PM</div>
            </div>
            <div>
              <div className="font-mono text-sm sm:text-base font-extrabold text-[#BE123C] tabular-nums">
                {machineReliability?.mttrFormatted || '0h 00m'}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">MTTR Moyen</div>
            </div>
            <div>
              <div className="font-mono text-sm sm:text-base font-extrabold text-slate-900 tabular-nums">
                {machineReliability && machineReliability.mtbfDays !== null
                  ? `${machineReliability.mtbfDays}j`
                  : 'N/A'}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">MTBF Obs.</div>
            </div>
            <div>
              <div className="font-mono text-sm sm:text-base font-extrabold text-[#BE123C] tabular-nums">
                {correctiveCount}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">Curatives</div>
            </div>
            <div>
              <div className="font-mono text-sm sm:text-base font-extrabold text-slate-800 tabular-nums">
                {preventiveCount + noteCount}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">Prév. &amp; Notes</div>
            </div>
          </div>
        </div>

        {/* 4-Pillar Sub-Navigation Bar */}
        <div
          className="grid grid-cols-2 gap-1.5 p-1.5 bg-[#F2F4F7] rounded-2xl"
          role="tablist"
          aria-label="Sections du dossier technique machine"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'bom'}
            onClick={() => setSubTab('bom')}
            className={`min-h-[42px] px-2.5 py-2 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'bom'
                ? 'bg-white text-[#0369A1] shadow-xs border border-sky-200/80'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>1. BOM IEC ({bomNodes.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'pm'}
            onClick={() => setSubTab('pm')}
            className={`min-h-[42px] px-2.5 py-2 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'pm'
                ? 'bg-white text-[#047857] shadow-xs border border-emerald-200/80'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5 shrink-0" />
            <span>2. Gammes PM ({pmPlans.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'history'}
            onClick={() => setSubTab('history')}
            className={`min-h-[42px] px-2.5 py-2 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'history'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Activity className="w-3.5 h-3.5 shrink-0" />
            <span>3. Historique ({machineRecords.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'docs'}
            onClick={() => setSubTab('docs')}
            className={`min-h-[42px] px-2.5 py-2 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'docs'
                ? 'bg-white text-violet-700 shadow-xs border border-violet-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>4. Docs PDF ({machineDocs.length})</span>
          </button>
        </div>
      </div>

      {/* Plug & Play Assembly Template Drawer */}
      {isTemplateDrawerOpen && (
        <form
          onSubmit={handleMountTemplate}
          className="bg-white border-2 border-emerald-300 rounded-[24px] p-4 sm:p-5 shadow-md space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#047857]">
                Bibliothèque de Modèles Standardisés (Plug &amp; Play + Héritage PM Automatique)
              </span>
              <h3 className="text-base font-extrabold text-slate-900">
                Monter un Assemblage Fonctionnel sur {machine.code}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setIsTemplateDrawerOpen(false)}
              className="min-h-[36px] px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Fermer
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Modèle d’Assemblage Industriel (Template ISO 14224)
              </label>
              <OneUISelect
                id="dossier-mount-template"
                ariaLabel="Modèle d'assemblage industriel"
                sheetTitle="Modèle d’Assemblage ISO 14224"
                value={selectedTemplateId}
                options={templateSelectOptions}
                onChange={handleSelectTemplate}
                size="sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Criticité ABC de l’Assemblage
              </label>
              <OneUISelect<CriticalityClass>
                id="dossier-mount-criticality"
                ariaLabel="Criticité ABC de l'assemblage"
                sheetTitle="Criticité ABC"
                value={customCriticality}
                options={criticalitySelectOptions}
                onChange={setCustomCriticality}
                size="sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#F8FAFC] p-3.5 rounded-2xl border border-slate-200">
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Désignation de l’Assemblage sur {machine.code}
              </label>
              <input
                type="text"
                value={customAssemblyName}
                onChange={(e) => setCustomAssemblyName(e.target.value)}
                placeholder={selectedTemplate.name}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900"
              />
            </div>

            {selectedTemplate.attributeFields.map((field) => (
              <div key={field.key}>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {field.label} (Plaque Signalétique)
                </label>
                <input
                  type="text"
                  value={customSpecs[field.key] ?? field.defaultValue}
                  onChange={(e) =>
                    setCustomSpecs((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  placeholder={field.placeholder}
                  className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-mono text-slate-900"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-600">
              Génère automatiquement le Tag IEC 81346 +{' '}
              <strong className="text-[#047857]">
                {selectedTemplate.inheritedPmTasks.length} gamme(s) préventive(s) EN 13306
              </strong>{' '}
              calibrées selon vos paramètres ci-dessus.
            </div>
            <button
              type="submit"
              className="min-h-[42px] px-5 py-2 rounded-full bg-[#047857] hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Installer &amp; Générer Gammes PM</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 1: IEC 81346 3-System Functional Tree & Incremental BOM */}
      {subTab === 'bom' && (
        <div className="space-y-4">
          {(Object.keys(MACHINE_SUBSYSTEMS) as MachineSubSystemCode[]).map((sysKey) => {
            const sysMeta = MACHINE_SUBSYSTEMS[sysKey];
            const sysNodes = bomNodes.filter((n) => n.subSystem === sysKey);

            return (
              <div
                key={sysKey}
                className="bg-white border border-slate-900/[0.06] rounded-[24px] p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-mono text-xs font-extrabold px-2.5 py-1 rounded-lg border ${sysMeta.badgeClass}`}
                    >
                      {sysMeta.code} ({sysMeta.metaphor})
                    </span>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                      {sysMeta.label}
                    </h3>
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-500">
                    {sysNodes.length} assemblage(s)
                  </span>
                </div>

                {sysNodes.length === 0 ? (
                  <p className="text-xs text-slate-500 py-1">
                    Aucun sous-ensemble documenté dans ce système fonctionnel. Il sera enrichi lors
                    d’une intervention corrective (Rétro-Ingénierie) ou via « + Monter Assemblage ».
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3">
                    {sysNodes.map((node) => {
                      const critMeta = CRITICALITY_BADGES[node.criticality];
                      return (
                        <div
                          key={node.id}
                          className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3.5 sm:p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <span className="font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-md bg-[#0369A1] text-white">
                                  Tag IEC : {node.tag}
                                </span>
                                <span
                                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${critMeta.className}`}
                                >
                                  {critMeta.label}
                                </span>
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">
                                  {node.source === 'REVERSE_CM'
                                    ? '⚡ Découvert par Rétro-Ingénierie CM'
                                    : 'Modèle Standard ISO'}
                                </span>
                              </div>
                              <h4 className="text-sm sm:text-base font-extrabold text-slate-900">
                                {node.name}
                              </h4>
                            </div>

                            <div className="flex items-center gap-2 text-xs font-mono">
                              <span
                                className={`px-2.5 py-1 rounded-lg font-bold ${
                                  node.failureCount > 0
                                    ? 'bg-rose-50 text-[#BE123C] border border-rose-200'
                                    : 'bg-emerald-50 text-[#047857] border border-emerald-200'
                                }`}
                              >
                                {node.failureCount} panne(s) ·{' '}
                                {Math.floor(node.cumulativeDowntimeMinutes / 60)}h
                                {String(node.cumulativeDowntimeMinutes % 60).padStart(2, '0')}m
                                d’arrêt
                              </span>
                            </div>
                          </div>

                          {/* Nameplate Specifications */}
                          {Object.keys(node.nameplateSpecs).length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                              {Object.entries(node.nameplateSpecs).map(([k, v]) => (
                                <div
                                  key={k}
                                  className="rounded-xl bg-white border border-slate-200/80 px-3 py-2"
                                >
                                  <span className="block text-[10px] font-bold uppercase text-slate-500">
                                    {k}
                                  </span>
                                  <span className="font-mono text-xs font-bold text-slate-900">
                                    {v}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Sub-units & Linked eCl@ss Spare Parts */}
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
                            <div>
                              <span className="block text-[11px] font-bold text-slate-600 mb-1">
                                Sous-organes &amp; Composants rattachés ({node.subUnits.length})
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {node.subUnits.map((su) => (
                                  <span
                                    key={su}
                                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-800"
                                  >
                                    {su}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div>
                              <span className="block text-[11px] font-bold text-slate-600 mb-1">
                                Pièces d’Usure &amp; Rechange Magasin eCl@ss (
                                {node.linkedSparePartSkus.length})
                              </span>
                              <div className="space-y-1">
                                {node.linkedSparePartSkus.map((sku) => {
                                  const sp = sparePartsMap.get(sku);
                                  return (
                                    <div
                                      key={sku}
                                      className="rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                                    >
                                      <div className="min-w-0 truncate">
                                        <span className="font-mono font-extrabold text-[#0369A1] mr-1.5">
                                          {sku}
                                        </span>
                                        <span className="font-semibold text-slate-800">
                                          {sp
                                            ? `${sp.groupNoun}, ${sp.typeModifier} (${sp.designationSpecs})`
                                            : 'Pièce référencée'}
                                        </span>
                                      </div>
                                      {sp && (
                                        <span
                                          className={`font-mono text-[11px] font-bold shrink-0 ${
                                            sp.stockQty <= sp.reorderPoint
                                              ? 'text-[#BE123C]'
                                              : 'text-[#047857]'
                                          }`}
                                        >
                                          Stock: {sp.stockQty}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: Inherited EN 13306 / ISO 14224 Preventive Maintenance Plans */}
      {subTab === 'pm' && (
        <div className="bg-white border border-slate-900/[0.06] rounded-[24px] p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                Gammes Préventives Héritées (EN 13306 / ISO 14224) — {machine.code}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Chaque gamme est automatiquement héritée et calibrée depuis les assemblages IEC
                81346 montés sur la machine.
              </p>
            </div>
            <span className="font-mono text-xs font-bold text-[#047857] bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
              {pmPlans.length} gamme(s) active(s)
            </span>
          </div>

          {pmPlans.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              Aucune gamme préventive héritée. Montez un assemblage standard pour générer ses
              gammes.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {pmPlans.map((pm) => {
                const actMeta = ISO_PM_ACTIVITY_META[pm.isoActivity];
                const sp = pm.linkedSparePartSku
                  ? sparePartsMap.get(pm.linkedSparePartSku)
                  : undefined;

                return (
                  <div
                    key={pm.id}
                    className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded bg-[#0F172A] text-white">
                          {pm.taskCode}
                        </span>
                        <span
                          className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded border ${actMeta.badgeClass}`}
                        >
                          {actMeta.label}
                        </span>
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1]">
                          Tag : {pm.bomNodeTag}
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                          {pm.strategy === 'CBM'
                            ? 'Préventif Conditionnel (CBM / Métrologie)'
                            : 'Préventif Systématique'}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                            pm.machineCondition === 'SHUTDOWN'
                              ? 'bg-rose-50 text-[#BE123C]'
                              : 'bg-emerald-50 text-[#047857]'
                          }`}
                        >
                          {pm.machineCondition === 'SHUTDOWN'
                            ? '🔒 Machine à l’arrêt (LOTO)'
                            : '⚡ Machine en marche'}
                        </span>
                      </div>

                      <h4 className="text-sm font-extrabold text-slate-900">{pm.title}</h4>

                      <div className="rounded-xl bg-white border border-slate-200/80 px-3 py-2 text-xs">
                        <span className="font-bold text-[#047857]">
                          Critère d’Acceptation ISO 14224 :{' '}
                        </span>
                        <span className="font-mono text-slate-800">{pm.acceptanceCriteria}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 pt-0.5">
                        <span className="font-mono font-bold text-slate-800">
                          Périodicité : Tous les {pm.frequencyValue}{' '}
                          {pm.frequencyUnit === 'DAYS'
                            ? 'Jours'
                            : pm.frequencyUnit === 'HOURS'
                            ? 'Heures de marche'
                            : 'Cycles'}
                        </span>
                        {sp && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#0369A1] font-bold">
                            <Package className="w-3.5 h-3.5" />
                            <span>
                              Pièce associée : {sp.sku} ({sp.groupNoun} {sp.designationSpecs})
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onExecutePmPlan
                            ? onExecutePmPlan(machine, pm)
                            : onNewRecordForMachine(machine.id)
                        }
                        className="w-full lg:w-auto min-h-[42px] px-4 py-2 rounded-full bg-[#047857] hover:bg-emerald-700 active:scale-[0.97] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition-all cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Exécuter cette Gamme PM</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Complete Engineering Reports History */}
      {subTab === 'history' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-bold text-slate-800">
              Historique Technique Complet — {machine.code}
            </h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {machineRecords.length} entrée(s)
            </span>
          </div>

          {machineRecords.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
              <p className="text-sm font-semibold text-slate-700">
                Aucune intervention ni note technique pour {machine.code}
              </p>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                Créez la première fiche d’intervention, maintenance préventive ou note de mécanisme.
              </p>
              <button
                type="button"
                onClick={() => onNewRecordForMachine(machine.id)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0369A1] text-white text-xs font-bold hover:bg-[#0284C7] transition-colors cursor-pointer"
              >
                + Nouvelle entrée pour cette machine
              </button>
            </div>
          ) : (
            machineRecords.map((rec, idx) => (
              <RecordCard
                key={rec.id}
                record={rec}
                machine={machine}
                index={idx}
                onOpenPrintModal={onOpenPrintModal}
                onEditRecord={onEditRecord}
                onDuplicateRecord={onDuplicateRecord}
                onDeleteRecord={onDeleteRecord}
                onApproveRecord={onApproveRecord}
              />
            ))
          )}
        </div>
      )}

      {/* TAB 4: Machine PDF Documents & Technical Schematics (IndexedDB v4 Binary Blobs) */}
      {subTab === 'docs' && (
        <div className="space-y-3.5">
          <div className="bg-white border border-slate-900/[0.06] rounded-[24px] p-4 shadow-xs space-y-3">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-violet-700">
                Documentation Technique &amp; Schémas Hors-Ligne (IndexedDB v4)
              </span>
              <h3 className="text-sm font-extrabold text-slate-900">
                Joindre un fichier PDF à {machine.code} ({machine.name})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Stocké localement sur le téléphone avec lecteur PDF intégré, extraction de texte et partage Android.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-700">
                    Catégorie du document
                  </span>
                  <select
                    value={docCategory}
                    onChange={(e) => setDocCategory(e.target.value as MachineDocCategory)}
                    className="mt-1 w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 bg-slate-50"
                  >
                    {(Object.keys(DOC_CATEGORY_LABELS) as MachineDocCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {DOC_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-[11px] font-bold text-slate-700">
                    Titre personnalisé (optionnel)
                  </span>
                  <input
                    type="text"
                    value={docCustomTitle}
                    onChange={(e) => setDocCustomTitle(e.target.value)}
                    placeholder="Ex: Schéma Armoire 400V"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 bg-slate-50"
                  />
                </label>
              </div>

              <input
                ref={pdfFileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                onChange={handlePdfFileSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploadingPdf}
                onClick={() => pdfFileInputRef.current?.click()}
                className="w-full py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                {isUploadingPdf
                  ? 'Analyse et indexation du PDF en cours...'
                  : '+ Charger un fichier PDF pour cette machine'}
              </button>
            </div>
          </div>

          {machineDocs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-[24px] p-6 text-center space-y-1.5">
              <FileText className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-xs font-bold text-slate-700">
                Aucun schéma ou manuel PDF attaché à {machine.code}.
              </p>
              <p className="text-[11px] text-slate-500">
                Ajoutez les schémas électriques, hydrauliques ou manuels OEM pour les consulter hors-ligne sur le terrain.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {machineDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="bg-white border border-slate-200 rounded-[22px] p-3.5 shadow-xs space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-violet-100 text-violet-900 text-[10px] font-extrabold">
                          {DOC_CATEGORY_LABELS[doc.category]}
                        </span>
                        <span className="font-mono text-[10px] font-bold text-slate-500">
                          {doc.pageCount || 1} page(s) · {Math.max(1, Math.round(doc.sizeBytes / 1024))} Ko
                        </span>
                      </div>
                      <h4 className="text-sm font-extrabold text-slate-900 mt-1 truncate">
                        {doc.title}
                      </h4>
                      <p className="text-[10px] text-slate-500">
                        Fichier : {doc.fileName} · Ajouté par {doc.uploadedBy}
                      </p>
                    </div>
                  </div>

                  {doc.extractedSnippet && (
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] font-mono text-slate-700 line-clamp-2">
                      {doc.extractedSnippet}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveViewerDoc(doc)}
                      className="flex-1 py-2 px-3 rounded-xl bg-slate-900 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Lire le PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShareMachinePdf(doc)}
                      className="py-2 px-3 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 text-xs font-extrabold flex items-center justify-center gap-1"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Partager
                    </button>
                    {onDeletePdfDocument && (
                      <button
                        type="button"
                        onClick={() => onDeletePdfDocument(doc.id)}
                        className="p-2 rounded-xl bg-rose-50 text-rose-600 border border-rose-200"
                        title="Supprimer ce PDF"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <PdfViewerModal
        docMeta={activeViewerDoc}
        machineCode={machine.code}
        onClose={() => setActiveViewerDoc(null)}
        onNotify={onNotify}
      />
    </div>
  );
};
