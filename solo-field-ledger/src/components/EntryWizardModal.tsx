import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Lock,
  Printer,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  CriticalityClass,
  CustomField,
  EngineeringRecord,
  InterventionSubOrder,
  LotoVerification,
  Machine,
  RcaRow,
  RECORD_STATUS_OPTIONS,
  RecordStatus,
  RecordType,
  SparePartCatalogueItem,
  SparePartDomainPrefix,
} from '../domain/types';
import {
  buildEngineeringRecord,
  createRevisionDraftFromApprovedRecord,
  createUniqueId,
  formatDateFR,
  formatDateTimeFR,
  generateReportReference,
  validateRecordInput,
} from '../domain/ledgerLogic';
import {
  createDefaultLotoVerification,
  evaluateLotoGate,
  isLotoRequiredForRecord,
} from '../domain/lotoGate';
import {
  DEFAULT_TECHNICIAN,
  EDITOR_SECTION_LABELS,
  RECORD_STATUS_COLORS,
} from '../domain/recordMeta';
import { CorrectiveCatalogState } from '../domain/correctiveCatalogLogic';
import { getWizardThemeByRecordType } from '../domain/quickActionLogic';
import {
  HistoricalDiagnosticMatch,
  recallHistoricalDiagnostics,
} from '../domain/industrialCognition';
import { TranslationDictionary } from '../i18n/translations';
import { SelectOption } from './OneUISelect';
import { EditorMetaSection } from './EditorMetaSection';
import { EditorRcaSection } from './EditorRcaSection';
import { EditorHoldSubOrdersSection } from './EditorHoldSubOrdersSection';
import { EditorActionsSection } from './EditorActionsSection';
import { EditorCustomFieldsSection } from './EditorCustomFieldsSection';
import { A4ReportDocumentContent } from './A4ReportSheet';

const DRAFT_STORAGE_KEY = 'gmao_editor_autosave_draft_v2';

interface SavedDraftEnvelope {
  savedAt: string;
  type: RecordType;
  machineId: string;
  date: string;
  refNumber: string;
  title: string;
  status: RecordStatus;
  downtime: string;
  interventionDuration: string;
  technician: string;
  summary: string;
  rca: RcaRow[];
  actions: string;
  recommendations: string;
  safetyNote: string;
  customFields: CustomField[];
  subOrders?: InterventionSubOrder[];
  lotoVerification?: LotoVerification;
}

interface EntryWizardModalProps {
  isOpen: boolean;
  machines: Machine[];
  existingRecords: ReadonlyArray<EngineeringRecord>;
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  correctiveCatalog: CorrectiveCatalogState;
  initialRecord?: EngineeringRecord | null;
  initialRecordType?: RecordType;
  preselectedMachineId?: string | null;
  defaultTechnicianSignature?: string;
  t: (key: keyof TranslationDictionary) => string;
  onSaveRecord: (record: EngineeringRecord, openPrintPreview?: boolean) => void;
  onAddSparePart: (draft: {
    domainPrefix: SparePartDomainPrefix;
    groupNoun: string;
    typeModifier: string;
    designationSpecs: string;
    oemStandard?: string;
    criticality?: CriticalityClass;
    linkedMachineTag?: string;
  }) => SparePartCatalogueItem;
  onClose: () => void;
  onNavigateToMachines: () => void;
}

type WizardStepId = 'meta' | 'rca' | 'holds' | 'work' | 'preview';

export const EntryWizardModal: React.FC<EntryWizardModalProps> = ({
  isOpen,
  machines,
  existingRecords,
  spareParts,
  correctiveCatalog,
  initialRecord,
  initialRecordType = 'corrective',
  preselectedMachineId,
  defaultTechnicianSignature = DEFAULT_TECHNICIAN,
  t,
  onSaveRecord,
  onAddSparePart,
  onClose,
  onNavigateToMachines,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);

  const [activeBaseRecord, setActiveBaseRecord] = useState<EngineeringRecord | null>(
    initialRecord || null
  );
  const [stepIndex, setStepIndex] = useState(0);

  const [type, setType] = useState<RecordType>(
    initialRecord?.type || initialRecordType
  );
  const [machineId, setMachineId] = useState<string>(
    initialRecord?.machineId || preselectedMachineId || (machines[0]?.id ?? '')
  );
  const [date, setDate] = useState<string>(initialRecord?.date || todayIso);
  const [refNumber, setRefNumber] = useState<string>(
    initialRecord?.refNumber ||
      generateReportReference(
        initialRecord?.type || initialRecordType,
        initialRecord?.date || todayIso,
        existingRecords
      )
  );
  const [title, setTitle] = useState<string>(initialRecord?.title || '');
  const [status, setStatus] = useState<RecordStatus>(initialRecord?.status || 'Opérationnel');
  const [downtime, setDowntime] = useState<string>(initialRecord?.downtime || '');
  const [interventionDuration, setInterventionDuration] = useState<string>(
    initialRecord?.interventionDuration || ''
  );
  const [technician, setTechnician] = useState<string>(
    initialRecord?.technician || defaultTechnicianSignature || DEFAULT_TECHNICIAN
  );
  const [summary, setSummary] = useState<string>(initialRecord?.summary || '');
  const [rca, setRca] = useState<RcaRow[]>(
    initialRecord?.rca && initialRecord.rca.length > 0
      ? initialRecord.rca
      : [{ id: createUniqueId('rca'), comp: '', constat: '', impact: '' }]
  );
  const [actions, setActions] = useState<string>(initialRecord?.actions || '');
  const [recommendations, setRecommendations] = useState<string>(
    initialRecord?.recommendations || ''
  );
  const [safetyNote, setSafetyNote] = useState<string>(initialRecord?.safetyNote || '');
  const [customFields, setCustomFields] = useState<CustomField[]>(
    initialRecord?.customFields && initialRecord.customFields.length > 0
      ? initialRecord.customFields
      : []
  );
  const [subOrders, setSubOrders] = useState<InterventionSubOrder[]>(
    initialRecord?.subOrders && initialRecord.subOrders.length > 0
      ? initialRecord.subOrders
      : []
  );
  const [revision, setRevision] = useState<number>(initialRecord?.revision || 1);
  const [isApproved, setIsApproved] = useState<boolean>(Boolean(initialRecord?.isApproved));
  const [lotoVerification, setLotoVerification] = useState<LotoVerification>(
    initialRecord?.lotoVerification ||
      createDefaultLotoVerification(Boolean(initialRecord?.isApproved))
  );

  const [recoveredDraft, setRecoveredDraft] = useState<SavedDraftEnvelope | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const skipAutosaveRef = useRef(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Build adaptive steps based on entry category (corrective: 5 steps, preventive: 4 steps, note: 3 steps)
  const steps = useMemo<Array<{ id: WizardStepId; label: string }>>(() => {
    const list: Array<{ id: WizardStepId; label: string }> = [
      { id: 'meta', label: t('wizardStep1') },
    ];
    if (type === 'corrective') {
      list.push({ id: 'rca', label: t('wizardStep2') });
    }
    if (type === 'corrective' || type === 'preventive') {
      list.push({ id: 'holds', label: t('wizardStep3') });
    }
    list.push({ id: 'work', label: t('wizardStep4') });
    list.push({ id: 'preview', label: t('wizardStep5') });
    return list;
  }, [type, t]);

  const safeStepIndex = Math.min(stepIndex, steps.length - 1);
  const currentStep = steps[safeStepIndex];

  // Re-initialize state whenever Wizard opens or initialRecord changes
  useEffect(() => {
    if (!isOpen) return;
    skipAutosaveRef.current = false;
    setStepIndex(0);
    setValidationError(null);
    setActiveBaseRecord(initialRecord || null);

    if (initialRecord) {
      setType(initialRecord.type);
      setMachineId(initialRecord.machineId || machines[0]?.id || '');
      setDate(initialRecord.date || todayIso);
      setRefNumber(initialRecord.refNumber);
      setTitle(initialRecord.title);
      setStatus(initialRecord.status);
      setDowntime(initialRecord.downtime || '');
      setInterventionDuration(initialRecord.interventionDuration || '');
      setTechnician(initialRecord.technician || defaultTechnicianSignature || DEFAULT_TECHNICIAN);
      setSummary(initialRecord.summary);
      setRca(
        initialRecord.rca && initialRecord.rca.length > 0
          ? initialRecord.rca
          : [{ id: createUniqueId('rca'), comp: '', constat: '', impact: '' }]
      );
      setActions(initialRecord.actions);
      setRecommendations(initialRecord.recommendations);
      setSafetyNote(initialRecord.safetyNote || '');
      setCustomFields(initialRecord.customFields || []);
      setSubOrders(initialRecord.subOrders || []);
      setRevision(initialRecord.revision || 1);
      setIsApproved(Boolean(initialRecord.isApproved));
      setLotoVerification(
        initialRecord.lotoVerification ||
          createDefaultLotoVerification(Boolean(initialRecord.isApproved))
      );
      setRecoveredDraft(null);
    } else {
      const startType = initialRecordType || 'corrective';
      setType(startType);
      setMachineId(preselectedMachineId || machines[0]?.id || '');
      setDate(todayIso);
      setRefNumber(generateReportReference(startType, todayIso, existingRecords));
      setTitle('');
      setStatus(startType === 'note' ? 'Référence Technique' : 'Opérationnel');
      setDowntime('');
      setInterventionDuration('');
      setTechnician(defaultTechnicianSignature || DEFAULT_TECHNICIAN);
      setSummary('');
      setRca([{ id: createUniqueId('rca'), comp: '', constat: '', impact: '' }]);
      setActions('');
      setRecommendations('');
      setSafetyNote('');
      setCustomFields([]);
      setSubOrders([]);
      setRevision(1);
      setIsApproved(false);
      setLotoVerification(createDefaultLotoVerification(false));

      try {
        const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as SavedDraftEnvelope;
          if (
            parsed &&
            (parsed.title?.trim() ||
              parsed.summary?.trim() ||
              parsed.actions?.trim() ||
              (parsed.subOrders && parsed.subOrders.length > 0))
          ) {
            setRecoveredDraft(parsed);
          }
        }
      } catch {
        // ignore malformed draft
      }
    }
  }, [isOpen, initialRecord, initialRecordType, preselectedMachineId, machines, todayIso]);

  // Body scroll lock & Esc to close
  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  // Autosave active draft to localStorage
  useEffect(() => {
    if (!isOpen || activeBaseRecord || skipAutosaveRef.current) return;
    const hasContent = Boolean(
      title.trim() ||
        summary.trim() ||
        actions.trim() ||
        safetyNote.trim() ||
        subOrders.length > 0
    );
    if (!hasContent) return;

    const timer = window.setTimeout(() => {
      try {
        const payload: SavedDraftEnvelope = {
          savedAt: new Date().toISOString(),
          type,
          machineId,
          date,
          refNumber,
          title,
          status,
          downtime,
          interventionDuration,
          technician,
          summary,
          rca,
          actions,
          recommendations,
          safetyNote,
          customFields,
          subOrders,
          lotoVerification,
        };
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // ignore
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [
    isOpen,
    activeBaseRecord,
    type,
    machineId,
    date,
    refNumber,
    title,
    status,
    downtime,
    interventionDuration,
    technician,
    summary,
    rca,
    actions,
    recommendations,
    safetyNote,
    customFields,
    subOrders,
    lotoVerification,
  ]);

  const machineSelectOptions = useMemo<SelectOption[]>(
    () =>
      machines.map((m) => ({
        value: m.id,
        badge: m.code,
        label: m.name,
        subtitle: m.family,
      })),
    [machines]
  );

  const statusSelectOptions = useMemo<SelectOption<RecordStatus>[]>(
    () =>
      RECORD_STATUS_OPTIONS.map((st) => ({
        value: st,
        label: st,
        dotColor: RECORD_STATUS_COLORS[st],
      })),
    []
  );

  const selectedMachine = useMemo(
    () => machines.find((m) => m.id === machineId),
    [machines, machineId]
  );

  const lotoRequired = useMemo(
    () => isLotoRequiredForRecord({ type, safetyNote }),
    [type, safetyNote]
  );

  const lotoGateEvaluation = useMemo(
    () =>
      evaluateLotoGate({
        type,
        safetyNote,
        lotoVerification,
      }),
    [type, safetyNote, lotoVerification]
  );

  const liveDraftRecord = useMemo<EngineeringRecord>(
    () =>
      buildEngineeringRecord(
        {
          id: activeBaseRecord?.id || 'preview_draft',
          refNumber,
          machineId,
          type,
          date,
          title: title || 'Aperçu du Rapport Technique',
          status,
          downtime,
          interventionDuration,
          technician,
          summary,
          rca,
          actions,
          recommendations,
          safetyNote,
          customFields,
          subOrders,
          revision,
          isApproved,
          lotoVerification,
          approvedAt: activeBaseRecord?.approvedAt,
          approvedBy: activeBaseRecord?.approvedBy,
          createdAt: activeBaseRecord?.createdAt,
        },
        existingRecords
      ),
    [
      activeBaseRecord,
      refNumber,
      machineId,
      type,
      date,
      title,
      status,
      downtime,
      interventionDuration,
      technician,
      summary,
      rca,
      actions,
      recommendations,
      safetyNote,
      customFields,
      subOrders,
      revision,
      isApproved,
      lotoVerification,
      existingRecords,
    ]
  );

  if (!isOpen) return null;

  const handleTypeChange = (newType: RecordType) => {
    setType(newType);
    if (!activeBaseRecord) {
      setRefNumber(generateReportReference(newType, date, existingRecords));
      if (newType === 'note' && status === 'Opérationnel') {
        setStatus('Référence Technique');
      } else if (newType !== 'note' && status === 'Référence Technique') {
        setStatus('Opérationnel');
      }
    }
  };

  const handleApplyPlaybook = (pbId: string) => {
    const pb = correctiveCatalog.playbooks.find((p) => p.id === pbId);
    if (!pb) return;
    const mCode = selectedMachine?.code || 'MACHINE';
    if (!title.trim()) {
      setTitle(`${pb.title} (${mCode})`);
    }
    setRca((prev) => {
      const first = prev[0] || { id: createUniqueId('rca'), comp: '', constat: '', impact: '' };
      return [
        {
          ...first,
          failureModeCode: pb.failureModeCode,
          failureCauseCode: pb.failureCauseCode,
          maintenanceActionCode: pb.maintenanceActionCode,
        },
        ...prev.slice(1),
      ];
    });
    setActions(pb.standardSteps.map((s) => `• ${s}`).join('\n'));
    if (!safetyNote.trim()) {
      setSafetyNote(pb.safetyLotoNote);
    }
  };

  const handleRestoreDraft = () => {
    if (!recoveredDraft) return;
    setType(recoveredDraft.type || 'corrective');
    if (
      recoveredDraft.machineId &&
      machines.some((m) => m.id === recoveredDraft.machineId)
    ) {
      setMachineId(recoveredDraft.machineId);
    }
    setDate(recoveredDraft.date || todayIso);
    setRefNumber(
      recoveredDraft.refNumber ||
        generateReportReference(recoveredDraft.type || 'corrective', todayIso, existingRecords)
    );
    setTitle(recoveredDraft.title || '');
    setStatus(recoveredDraft.status || 'Opérationnel');
    setDowntime(recoveredDraft.downtime || '');
    setInterventionDuration(recoveredDraft.interventionDuration || '');
    setTechnician(recoveredDraft.technician || DEFAULT_TECHNICIAN);
    setSummary(recoveredDraft.summary || '');
    setRca(
      Array.isArray(recoveredDraft.rca) && recoveredDraft.rca.length > 0
        ? recoveredDraft.rca
        : [{ id: createUniqueId('rca'), comp: '', constat: '', impact: '' }]
    );
    setActions(recoveredDraft.actions || '');
    setRecommendations(recoveredDraft.recommendations || '');
    setSafetyNote(recoveredDraft.safetyNote || '');
    setCustomFields(Array.isArray(recoveredDraft.customFields) ? recoveredDraft.customFields : []);
    setSubOrders(Array.isArray(recoveredDraft.subOrders) ? recoveredDraft.subOrders : []);
    if (recoveredDraft.lotoVerification) {
      setLotoVerification(recoveredDraft.lotoVerification);
    }
    setRecoveredDraft(null);
  };

  const handleDiscardDraft = () => {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
    setRecoveredDraft(null);
  };

  const handleGoToStep = (nextIdx: number) => {
    setValidationError(null);
    if (nextIdx > 0) {
      const check = validateRecordInput({ machineId, date, title, type, status }, machines);
      if ('error' in check) {
        setValidationError(check.error);
        setStepIndex(0);
        return;
      }
    }
    setStepIndex(Math.max(0, Math.min(nextIdx, steps.length - 1)));
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSynthesizeFromRca = () => {
    const mCode = selectedMachine?.code || 'ÉQUIPEMENT';
    const validRca = rca.filter(
      (r) =>
        r.comp.trim() ||
        r.bomNodeTag ||
        r.failureModeCode ||
        r.failureCauseCode ||
        r.maintenanceActionCode
    );
    if (validRca.length === 0) {
      setValidationError('Renseignez au moins une ligne RCA ISO 14224 pour la synthèse auto.');
      return;
    }
    const bullets = validRca.map((row, idx) => {
      const mode = correctiveCatalog.failureModes.find((m) => m.code === row.failureModeCode);
      const act = correctiveCatalog.maintenanceActions.find(
        (a) => a.code === row.maintenanceActionCode
      );
      return `• [${row.bomNodeTag || mCode}] ${act?.label || 'Remise en conformité'} sur ${
        row.comp || `Organe #${idx + 1}`
      } (${mode?.code || 'RCA'}).`;
    });
    setActions((prev) => (prev.trim() ? prev : bullets.join('\n')));
    if (!summary.trim()) {
      setSummary(
        `Intervention corrective sur ${selectedMachine?.name || mCode} (${mCode}) — ${validRca
          .map((r) => r.comp || r.bomNodeTag || 'Organe')
          .join(', ')}.`
      );
    }
    setValidationError(null);
  };

  const submitRecord = (openPrintPreview: boolean) => {
    setValidationError(null);
    const check = validateRecordInput({ machineId, date, title, type, status }, machines);
    if ('error' in check) {
      setValidationError(check.error);
      setStepIndex(0);
      return;
    }

    if (isApproved && !lotoGateEvaluation.allowed) {
      setValidationError(
        lotoGateEvaluation.reason ||
          'Consignation LOTO incomplète : cochez les 3 points LOTO avant d’approuver le rapport.'
      );
      const workIdx = steps.findIndex((s) => s.id === 'work');
      if (workIdx >= 0) setStepIndex(workIdx);
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    skipAutosaveRef.current = true;
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }

    const recordObj = buildEngineeringRecord(
      {
        id: activeBaseRecord?.id || undefined,
        refNumber,
        machineId,
        type,
        date,
        title,
        status,
        downtime,
        interventionDuration,
        technician,
        summary,
        rca,
        actions,
        recommendations,
        safetyNote,
        customFields,
        subOrders,
        revision,
        isApproved,
        lotoVerification,
        approvedAt: activeBaseRecord?.approvedAt,
        approvedBy: activeBaseRecord?.approvedBy,
        createdAt: activeBaseRecord?.createdAt,
      },
      existingRecords
    );

    onSaveRecord(recordObj, openPrintPreview);
    onClose();
  };

  const labels = EDITOR_SECTION_LABELS[type];
  const wizardTheme = getWizardThemeByRecordType(type);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Assistant d'enregistrement d'intervention"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="oneui-sheet-up w-full max-w-[430px] h-[92dvh] rounded-t-[28px] bg-[#F2F4F7] shadow-2xl border-t border-slate-900/[0.08] flex flex-col overflow-hidden">
        {/* Top Bottom-Sheet Grab Handle + Header + Type-Colored Stepper */}
        <div className="bg-white border-b border-slate-200/80 px-4 pt-2.5 pb-3.5 shrink-0 space-y-3">
          <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto" />

          <div className="flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-md ${wizardTheme.badgeClass}`}
                >
                  {safeStepIndex + 1}/{steps.length}
                </span>
                <span className="font-mono text-[10.5px] font-bold text-slate-500 truncate">
                  {refNumber}
                </span>
              </div>
              <h2 className="text-[15px] font-extrabold text-slate-900 truncate mt-1 leading-tight">
                {activeBaseRecord
                  ? `Modifier · ${activeBaseRecord.refNumber} (Rév. ${revision})`
                  : t(wizardTheme.labelKey)}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t('wizardCancel')}
              className="min-h-[42px] min-w-[42px] rounded-full bg-[#F2F4F7] hover:bg-slate-200/80 text-slate-700 inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Clickable Horizontal Stepper Pills */}
          {!activeBaseRecord?.isApproved && machines.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {steps.map((st, idx) => {
                const active = idx === safeStepIndex;
                const done = idx < safeStepIndex;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => handleGoToStep(idx)}
                    className={`min-h-[34px] px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                      active
                        ? wizardTheme.activeStepClass
                        : done
                        ? 'bg-emerald-50 text-[#047857] border border-emerald-200'
                        : 'bg-[#F2F4F7] text-slate-600'
                    }`}
                  >
                    {done ? '✓ ' : ''}
                    {`${idx + 1}. ${st.label.replace(/^\d+\.\s*/, '')}`}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Body Content — Generous 16px breathing space */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto px-4 py-4 space-y-4"
        >
          {machines.length === 0 ? (
            <div className="bg-white rounded-[24px] p-6 text-center space-y-3 border border-slate-200/80">
              <Wrench className="w-8 h-8 text-[#0369A1] mx-auto" />
              <h3 className="text-sm font-extrabold text-slate-900">
                Aucune machine enregistrée
              </h3>
              <p className="text-xs text-slate-600">
                Ajoutez d’abord un équipement dans le Parc Machines.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateToMachines();
                }}
                className="min-h-[44px] px-5 py-2 rounded-full bg-[#0369A1] text-white text-xs font-bold cursor-pointer"
              >
                Aller aux Machines
              </button>
            </div>
          ) : activeBaseRecord?.isApproved ? (
            <div className="bg-white border border-emerald-200 rounded-[24px] p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-[#047857] flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10.5px] font-bold uppercase text-[#047857]">
                    Verrouillé LOTO · Rév. {activeBaseRecord.revision || 1}
                  </span>
                  <h3 className="text-sm font-extrabold text-slate-900 mt-0.5">
                    {activeBaseRecord.title}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Approuvé le {formatDateTimeFR(activeBaseRecord.approvedAt)}. Créez une nouvelle
                    révision pour modifier avec traçabilité.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const revDraft = createRevisionDraftFromApprovedRecord(activeBaseRecord);
                  setActiveBaseRecord(revDraft);
                  setRevision(revDraft.revision || 2);
                  setIsApproved(false);
                }}
                className="w-full min-h-[46px] rounded-full bg-[#0369A1] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>Créer Révision (Rév. {(activeBaseRecord.revision || 1) + 1})</span>
              </button>
            </div>
          ) : (
            <>
              {recoveredDraft && !activeBaseRecord && (
                <div className="rounded-2xl border border-sky-200 bg-sky-50 p-3 space-y-2">
                  <div className="text-xs font-bold text-slate-900">
                    Brouillon récupéré ({formatDateTimeFR(recoveredDraft.savedAt)})
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRestoreDraft}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-[#0369A1] text-white text-xs font-bold cursor-pointer"
                    >
                      Restaurer
                    </button>
                    <button
                      type="button"
                      onClick={handleDiscardDraft}
                      className="min-h-[40px] px-3 py-1.5 rounded-full bg-white border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
                    >
                      Ignorer
                    </button>
                  </div>
                </div>
              )}

              {validationError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-[#BE123C] flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{validationError}</span>
                </div>
              )}

              {/* STEP 1: Category, Machine, Title, Timing & Playbook Quick-Fill */}
              {currentStep.id === 'meta' && (
                <div className="space-y-3.5">
                  {/* Distinct Type Selector Card */}
                  <div className="bg-white rounded-[22px] p-2 border border-slate-900/[0.06] shadow-2xs">
                    <div
                      className="grid grid-cols-3 gap-1.5"
                      role="group"
                      aria-label="Catégorie d'entrée"
                    >
                      <button
                        type="button"
                        onClick={() => handleTypeChange('corrective')}
                        className={`min-h-[50px] px-2 py-2 rounded-2xl text-[11px] font-extrabold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                          type === 'corrective'
                            ? 'bg-rose-50 text-[#BE123C] ring-1 ring-rose-300 shadow-2xs'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Wrench className="w-4 h-4" />
                        <span>Correctif</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTypeChange('preventive')}
                        className={`min-h-[50px] px-2 py-2 rounded-2xl text-[11px] font-extrabold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                          type === 'preventive'
                            ? 'bg-emerald-50 text-[#047857] ring-1 ring-emerald-300 shadow-2xs'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>Préventif</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTypeChange('note')}
                        className={`min-h-[50px] px-2 py-2 rounded-2xl text-[11px] font-extrabold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                          type === 'note'
                            ? 'bg-amber-50 text-[#B45309] ring-1 ring-amber-300 shadow-2xs'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <BookOpen className="w-4 h-4" />
                        <span>Note</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick Corrective Playbook Chips */}
                  {type === 'corrective' && correctiveCatalog.playbooks.length > 0 && (
                    <div className="space-y-1.5 px-0.5">
                      <div className="text-[10.5px] font-extrabold uppercase tracking-wide text-slate-500">
                        Fiches Réflexes (Catalogue Correctif)
                      </div>
                      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                        {correctiveCatalog.playbooks.map((pb) => (
                          <button
                            key={pb.id}
                            type="button"
                            onClick={() => handleApplyPlaybook(pb.id)}
                            className="min-h-[36px] px-3 py-1 rounded-full bg-white border border-rose-200 text-[#BE123C] text-[11px] font-bold whitespace-nowrap shrink-0 shadow-2xs cursor-pointer"
                          >
                            ⚡ {pb.code} · {pb.title.slice(0, 24)}…
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Flat, Airy Identification Card (no redundant accordion chevron) */}
                  <div className="bg-white rounded-[24px] p-4 border border-slate-900/[0.06] shadow-2xs">
                    <EditorMetaSection
                      isOpen={true}
                      hideHeader={true}
                      onToggle={() => {}}
                      machineId={machineId}
                      onChangeMachineId={setMachineId}
                      machineOptions={machineSelectOptions}
                      machinesCount={machines.length}
                      date={date}
                      onChangeDate={setDate}
                      refNumber={refNumber}
                      onChangeRefNumber={setRefNumber}
                      title={title}
                      onChangeTitle={setTitle}
                      status={status}
                      onChangeStatus={setStatus}
                      statusOptions={statusSelectOptions}
                      downtime={downtime}
                      onChangeDowntime={setDowntime}
                      interventionDuration={interventionDuration}
                      onChangeInterventionDuration={setInterventionDuration}
                      technician={technician}
                      onChangeTechnician={setTechnician}
                      summary={summary}
                      onChangeSummary={setSummary}
                      summaryLabel={labels.summaryLabel}
                      summaryPlaceholder={labels.summaryPlaceholder}
                      revision={revision}
                    />
                  </div>
                </div>
              )}

              {/* STEP 2: ISO 14224 RCA Matrix */}
              {currentStep.id === 'rca' && (
                <div className="space-y-2.5">
                  {/* PILLAR 2 — Contextual Diagnostic Memory ("Mémoire Terrain") */}
                  {(() => {
                    const activeRow = rca[0];
                    const historicalMatches = recallHistoricalDiagnostics({
                      machineId,
                      machines,
                      records: existingRecords,
                      spareParts,
                      bomNodeTag: activeRow?.bomNodeTag,
                      failureModeCode: activeRow?.failureModeCode,
                      componentQuery: activeRow?.comp || '',
                      titleQuery: title,
                      excludeRecordId: activeBaseRecord?.id || undefined,
                      limit: 2,
                    });

                    if (historicalMatches.length === 0) return null;

                    const applyMatch = (match: HistoricalDiagnosticMatch) => {
                      setRca((prev) => {
                        const baseRow = prev[0] || {
                          id: createUniqueId('rca'),
                          comp: '',
                          constat: '',
                          impact: '',
                        };
                        const updatedFirst: RcaRow = {
                          ...baseRow,
                          bomNodeTag: match.bomNodeTag || baseRow.bomNodeTag,
                          failureModeCode: match.failureModeCode || baseRow.failureModeCode,
                          failureCauseCode: match.failureCauseCode || baseRow.failureCauseCode,
                          maintenanceActionCode:
                            match.maintenanceActionCode || baseRow.maintenanceActionCode,
                          constat: baseRow.constat.trim()
                            ? baseRow.constat
                            : match.constat,
                          sparePartSku:
                            baseRow.sparePartSku || match.spareStockChecks[0]?.sku,
                        };
                        return [updatedFirst, ...prev.slice(1)];
                      });
                      if (!actions.trim() && match.actions.trim()) {
                        setActions(match.actions);
                      }
                      if (!recommendations.trim() && match.recommendations.trim()) {
                        setRecommendations(match.recommendations);
                      }
                    };

                    return (
                      <div className="rounded-[22px] p-3 bg-sky-50/80 border border-sky-200/90 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <BookOpen className="w-4 h-4 text-[#0369A1] shrink-0" />
                            <span className="text-[11px] font-extrabold text-[#0369A1] uppercase tracking-wider truncate">
                              Mémoire Terrain · {historicalMatches.length} cas similaire
                              {historicalMatches.length > 1 ? 's' : ''}
                            </span>
                          </div>
                          <span className="font-mono text-[10px] font-bold text-slate-500 shrink-0">
                            ISO 14224
                          </span>
                        </div>

                        <div className="space-y-2">
                          {historicalMatches.map((match) => (
                            <div
                              key={match.recordId}
                              className="rounded-2xl p-2.5 bg-white border border-sky-200/70 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="font-mono font-extrabold text-[#0369A1] shrink-0">
                                    {match.machineCode}
                                  </span>
                                  <span className="font-mono text-slate-500 truncate">
                                    {match.refNumber} · {formatDateFR(match.date)}
                                  </span>
                                </div>
                                <span className="font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-[#E0F2FE] text-[#0369A1] shrink-0">
                                  {match.matchScore}%
                                </span>
                              </div>

                              <p className="text-xs font-extrabold text-slate-900 leading-snug">
                                {match.title}
                              </p>

                              <p className="text-[11px] text-slate-600 line-clamp-2 leading-snug">
                                {match.constat}
                              </p>

                              {match.spareStockChecks.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {match.spareStockChecks.map((sp) => (
                                    <span
                                      key={sp.sku}
                                      className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                        sp.inStock
                                          ? 'bg-emerald-50 text-[#047857] border-emerald-200'
                                          : 'bg-rose-50 text-[#BE123C] border-rose-200'
                                      }`}
                                    >
                                      SKU {sp.sku} ·{' '}
                                      {sp.inStock
                                        ? `En stock (${sp.stockQty})`
                                        : 'Rupture (0)'}
                                    </span>
                                  ))}
                                </div>
                              )}

                              <div className="flex items-center justify-between gap-2 pt-1">
                                <span className="text-[10px] text-slate-500 truncate">
                                  {match.matchReasons.slice(0, 2).join(' · ')}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => applyMatch(match)}
                                  className="min-h-[34px] px-3 rounded-full bg-[#0369A1] text-white text-[11px] font-extrabold shrink-0 active:scale-[0.97] cursor-pointer"
                                >
                                  Appliquer cause &amp; travaux
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={handleSynthesizeFromRca}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl bg-amber-50 border border-amber-300 text-[#B45309] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Pré-remplir Travaux &amp; Résumé depuis RCA</span>
                  </button>
                  <EditorRcaSection
                    rca={rca}
                    machine={selectedMachine}
                    spareParts={spareParts}
                    isOpen={true}
                    onToggle={() => {}}
                    onAddRow={() => {
                      const defaultNode = selectedMachine?.bomNodes?.[0];
                      setRca((prev) => [
                        ...prev,
                        {
                          id: createUniqueId('rca'),
                          subSystem: defaultNode?.subSystem || 'SYS-PWR',
                          bomNodeTag: defaultNode?.tag,
                          comp: '',
                          constat: '',
                          impact: '',
                        },
                      ]);
                    }}
                    onPatchRow={(id, patch) =>
                      setRca((prev) =>
                        prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
                      )
                    }
                    onRemoveRow={(id) => setRca((prev) => prev.filter((row) => row.id !== id))}
                    onAddSparePart={onAddSparePart}
                  />
                </div>
              )}

              {/* STEP 3: EN 13306 Controlled Holds & Sub-Orders */}
              {currentStep.id === 'holds' && (
                <EditorHoldSubOrdersSection
                  subOrders={subOrders}
                  onChangeSubOrders={setSubOrders}
                  machine={selectedMachine}
                  spareParts={spareParts}
                  date={date}
                  downtime={downtime}
                  interventionDuration={interventionDuration}
                  status={status}
                  onSyncTotalDowntime={setDowntime}
                  onChangeRecordStatus={setStatus}
                  isOpen={true}
                  onToggle={() => {}}
                />
              )}

              {/* STEP 4: Actions, LOTO, Recommendations & Measurements */}
              {currentStep.id === 'work' && (
                <div className="space-y-3">
                  <EditorActionsSection
                    type={type}
                    isOpen={true}
                    onToggle={() => {}}
                    actions={actions}
                    onChangeActions={setActions}
                    recommendations={recommendations}
                    onChangeRecommendations={setRecommendations}
                    safetyNote={safetyNote}
                    onChangeSafetyNote={setSafetyNote}
                    isApproved={isApproved}
                    onChangeIsApproved={setIsApproved}
                    lotoRequired={lotoRequired}
                    lotoVerification={lotoVerification}
                    onChangeLotoVerification={setLotoVerification}
                    lotoBlockingReason={
                      !lotoGateEvaluation.allowed ? lotoGateEvaluation.reason : null
                    }
                    actionsLabel={labels.actionsLabel}
                    actionsPlaceholder={labels.actionsPlaceholder}
                    recoLabel={labels.recoLabel}
                    recoPlaceholder={labels.recoPlaceholder}
                  />
                  <EditorCustomFieldsSection
                    customFields={customFields}
                    isOpen={true}
                    onToggle={() => {}}
                    onAddField={(presetLabel = '', presetValue = '') =>
                      setCustomFields((prev) => [
                        ...prev,
                        { id: createUniqueId('cf'), label: presetLabel, value: presetValue },
                      ])
                    }
                    onUpdateField={(id, field, val) =>
                      setCustomFields((prev) =>
                        prev.map((cf) => (cf.id === id ? { ...cf, [field]: val } : cf))
                      )
                    }
                    onRemoveField={(id) =>
                      setCustomFields((prev) => prev.filter((cf) => cf.id !== id))
                    }
                  />
                </div>
              )}

              {/* STEP 5: Live A4 Preview & Final Verification */}
              {currentStep.id === 'preview' && (
                <div className="space-y-3">
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-bold text-[#047857] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Aperçu officiel A4 prêt — Vérifiez puis enregistrez.</span>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden">
                    <A4ReportDocumentContent
                      record={liveDraftRecord}
                      machine={selectedMachine}
                      spareParts={spareParts}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky Wizard Footer Navigation Bar */}
        {machines.length > 0 && !activeBaseRecord?.isApproved && (
          <div className="bg-white border-t border-slate-200/80 px-4 py-3.5 pb-[calc(env(safe-area-inset-bottom,0px)+14px)] shrink-0 flex items-center justify-between gap-2.5">
            {safeStepIndex > 0 ? (
              <button
                type="button"
                onClick={() => handleGoToStep(safeStepIndex - 1)}
                className="min-h-[44px] px-4 py-2 rounded-full bg-[#F2F4F7] text-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>{t('wizardPrev')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setTitle('');
                  setSummary('');
                  setActions('');
                  setSubOrders([]);
                  handleDiscardDraft();
                }}
                aria-label="Réinitialiser"
                className="min-h-[44px] min-w-[44px] rounded-full bg-[#F2F4F7] text-slate-600 inline-flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}

            <div className="flex items-center gap-2">
              {safeStepIndex < steps.length - 1 ? (
                <>
                  <button
                    type="button"
                    onClick={() => submitRecord(false)}
                    className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#F2F4F7] hover:bg-slate-200/80 text-slate-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{t('wizardSave')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGoToStep(safeStepIndex + 1)}
                    className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-extrabold inline-flex items-center gap-1 shadow-xs cursor-pointer ${wizardTheme.primaryButtonClass}`}
                  >
                    <span>{t('wizardNext')}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => submitRecord(false)}
                    className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${wizardTheme.primaryButtonClass}`}
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{t('wizardSave')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => submitRecord(true)}
                    className="min-h-[44px] px-4 py-2 rounded-full bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>PDF A4</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
