import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useModalDialogA11y } from '../../../hooks/useModalDialogA11y';
import {
  X,
  Plus,
  Trash2,
  CalendarClock,
  Package,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Sparkles,
  Power,
  Play,
  Edit2,
} from 'lucide-react';
import type {
  En13306StrategyType,
  ICompTemplate,
  ICompTemplatePdrSlot,
  ICompTemplatePmTask,
  IsoActivityCode,
  PreventiveMachineCondition,
} from '../../../../types/domain';
import type { CompTemplateMasterUpdateResult } from '../../../../types/store';
import {
  EN13306_STRATEGY_META,
  ISO_ACTIVITY_CATALOG,
  ISO_ACTIVITY_LIST,
  MACHINE_CONDITION_META,
  NAMEPLATE_PLACEHOLDER_CHIPS,
  canPropagateCompTemplatePm,
  interpolateAcceptanceCriteria,
  normalizeEn13306StrategyType,
  normalizeIsoActivityCode,
  previewMasterUpdatePropagation,
  resolveCompTemplateId,
  resolveTemplateNameplateSummary,
} from '../../../../application/services/preventive/ComponentTemplateInheritanceService';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { useAuth } from '../../../../context/AuthContext';

export interface CompTemplatePmPlanModalProps {
  template: ICompTemplate | null;
  onClose: () => void;
  onSaveTemplate: (updated: ICompTemplate) => void;
  canEditTemplate: boolean;
}

const FREQUENCE_OPTIONS = [
  'Quotidien',
  'Hebdo',
  'Bimensuel',
  'Mensuel',
  'Bimestriel',
  'Trimestriel',
  'Semestriel',
  'Annuel',
];

interface TaskDraftState {
  id: string | null;
  titre: string;
  iso_activity_code: IsoActivityCode;
  strategy_type: En13306StrategyType;
  machine_condition: PreventiveMachineCondition;
  frequence: string;
  compteur_seuil_intervalle: string;
  duree_estimee: string;
  acceptance_criteria_template: string;
  pdr_ref: string;
  pdr_qte: string;
}

const EMPTY_TASK_DRAFT: TaskDraftState = {
  id: null,
  titre: '',
  iso_activity_code: 'MON',
  strategy_type: 'CBM',
  machine_condition: 'RUNNING',
  frequence: 'Mensuel',
  compteur_seuil_intervalle: '',
  duree_estimee: '20 min',
  acceptance_criteria_template: '',
  pdr_ref: '',
  pdr_qte: '1',
};

export default function CompTemplatePmPlanModal({
  template,
  onClose,
  onSaveTemplate,
  canEditTemplate,
}: CompTemplatePmPlanModalProps) {
  const { user } = useAuth();
  const machines = useGmaoStore((s) => s.machines);
  const warehouseItems = useGmaoStore((s) => s.warehouseItems);
  const preventiveTasks = useGmaoStore((s) => s.preventiveTasks);
  const rawStock = useGmaoStore((s) => s.rawStock);
  const handlePropagateCompTemplatePmTasks = useGmaoStore(
    (s) => s.handlePropagateCompTemplatePmTasks
  );

  const canPropagate = canPropagateCompTemplatePm(user?.role);

  const [activeTab, setActiveTab] = useState<'pm' | 'slots'>('pm');
  const [pmTasks, setPmTasks] = useState<ICompTemplatePmTask[]>([]);
  const [pdrSlots, setPdrSlots] = useState<ICompTemplatePdrSlot[]>([]);
  const [isDirty, setIsDirty] = useState(false);

  const [taskDraft, setTaskDraft] = useState<TaskDraftState>(EMPTY_TASK_DRAFT);
  const [slotDraft, setSlotDraft] = useState({
    slot_code: '',
    label: '',
    default_pdr_ref: '',
    qte: '1',
  });

  const [showPropagationPreview, setShowPropagationPreview] = useState(false);
  const [propagationFeedback, setPropagationFeedback] =
    useState<CompTemplateMasterUpdateResult | null>(null);
  const [saveNotice, setSaveNotice] = useState<string>('');

  const templateKey = template ? resolveCompTemplateId(template) : '';

  useEffect(() => {
    if (!templateKey || !template) return;
    setPmTasks(Array.isArray(template.default_pm_tasks) ? [...template.default_pm_tasks] : []);
    setPdrSlots(Array.isArray(template.default_pdr_slots) ? [...template.default_pdr_slots] : []);
    setTaskDraft(EMPTY_TASK_DRAFT);
    setSlotDraft({ slot_code: '', label: '', default_pdr_ref: '', qte: '1' });
    setIsDirty(false);
    setShowPropagationPreview(false);
    setPropagationFeedback(null);
    setSaveNotice('');
  }, [templateKey]);

  const workingTemplate = useMemo<ICompTemplate | null>(() => {
    if (!template) return null;
    return {
      ...template,
      default_pm_tasks: pmTasks,
      default_pdr_slots: pdrSlots,
    };
  }, [template, pmTasks, pdrSlots]);

  const propagationPreview = useMemo(() => {
    if (!workingTemplate) return null;
    return previewMasterUpdatePropagation(
      workingTemplate,
      machines || [],
      warehouseItems || [],
      preventiveTasks || []
    );
  }, [workingTemplate, machines, warehouseItems, preventiveTasks]);

  const liveCriteriaPreview = useMemo(() => {
    if (!workingTemplate || !taskDraft.acceptance_criteria_template.trim()) return '';
    return interpolateAcceptanceCriteria(
      taskDraft.acceptance_criteria_template,
      workingTemplate
    );
  }, [taskDraft.acceptance_criteria_template, workingTemplate]);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalDialogA11y({
    open: Boolean(template),
    onClose,
    dialogRef,
  });

  if (!template || !workingTemplate) return null;

  const templateId = resolveCompTemplateId(template);
  const nameplate = resolveTemplateNameplateSummary(template);

  const persistTemplateChanges = (
    nextTasks: ICompTemplatePmTask[] = pmTasks,
    nextSlots: ICompTemplatePdrSlot[] = pdrSlots
  ) => {
    const updated: ICompTemplate = {
      ...template,
      default_pm_tasks: nextTasks,
      default_pdr_slots: nextSlots,
    };
    onSaveTemplate(updated);
    setIsDirty(false);
    setSaveNotice('Plan PM & Slots PDR enregistrés sur le modèle.');
    setTimeout(() => setSaveNotice(''), 3000);
  };

  const handleAddOrUpdatePmTask = (e: React.FormEvent) => {
    e.preventDefault();
    const titre = taskDraft.titre.trim();
    if (!titre) return;

    const meterNum = Number(taskDraft.compteur_seuil_intervalle);
    const pdrRefClean = taskDraft.pdr_ref.trim();
    const pdrQteNum = Math.max(1, Number(taskDraft.pdr_qte || 1));

    const entry: ICompTemplatePmTask = {
      id: taskDraft.id || `CTPM-${Date.now().toString(36).toUpperCase()}-${pmTasks.length + 1}`,
      titre,
      iso_activity_code: normalizeIsoActivityCode(taskDraft.iso_activity_code) || 'INS',
      strategy_type: normalizeEn13306StrategyType(taskDraft.strategy_type) || 'SYSTEMATIC',
      machine_condition: taskDraft.machine_condition,
      frequence: taskDraft.frequence || 'Mensuel',
      ...(Number.isFinite(meterNum) && meterNum > 0 ? { compteur_seuil_intervalle: meterNum } : {}),
      duree_estimee: taskDraft.duree_estimee.trim() || '20 min',
      ...(taskDraft.acceptance_criteria_template.trim()
        ? { acceptance_criteria_template: taskDraft.acceptance_criteria_template.trim() }
        : {}),
      ...(pdrRefClean ? { default_pdr_refs: [{ ref: pdrRefClean, qte: pdrQteNum }] } : {}),
    };

    const nextTasks = taskDraft.id
      ? pmTasks.map((t) => (t.id === taskDraft.id ? entry : t))
      : [...pmTasks, entry];

    setPmTasks(nextTasks);
    setTaskDraft(EMPTY_TASK_DRAFT);
    setIsDirty(true);
    setPropagationFeedback(null);
  };

  const handleEditPmTask = (task: ICompTemplatePmTask) => {
    const firstPdr = Array.isArray(task.default_pdr_refs) ? task.default_pdr_refs[0] : undefined;
    setTaskDraft({
      id: task.id,
      titre: task.titre,
      iso_activity_code: normalizeIsoActivityCode(task.iso_activity_code) || 'INS',
      strategy_type: normalizeEn13306StrategyType(task.strategy_type) || 'SYSTEMATIC',
      machine_condition: task.machine_condition || 'RUNNING',
      frequence: task.frequence || 'Mensuel',
      compteur_seuil_intervalle:
        task.compteur_seuil_intervalle !== undefined && task.compteur_seuil_intervalle > 0
          ? String(task.compteur_seuil_intervalle)
          : '',
      duree_estimee: task.duree_estimee || '20 min',
      acceptance_criteria_template: task.acceptance_criteria_template || '',
      pdr_ref: firstPdr?.ref || '',
      pdr_qte: firstPdr?.qte ? String(firstPdr.qte) : '1',
    });
  };

  const handleDeletePmTask = (taskId: string) => {
    setPmTasks((prev) => prev.filter((t) => t.id !== taskId));
    if (taskDraft.id === taskId) setTaskDraft(EMPTY_TASK_DRAFT);
    setIsDirty(true);
    setPropagationFeedback(null);
  };

  const handleAddPdrSlot = (e: React.FormEvent) => {
    e.preventDefault();
    const slotCode = slotDraft.slot_code.trim().toUpperCase();
    const label = slotDraft.label.trim();
    if (!slotCode || !label) return;
    if (pdrSlots.some((s) => s.slot_code.toUpperCase() === slotCode)) return;

    const newSlot: ICompTemplatePdrSlot = {
      slot_code: slotCode,
      label,
      ...(slotDraft.default_pdr_ref.trim()
        ? { default_pdr_ref: slotDraft.default_pdr_ref.trim() }
        : {}),
      qte: Math.max(1, Number(slotDraft.qte || 1)),
    };
    setPdrSlots((prev) => [...prev, newSlot]);
    setSlotDraft({ slot_code: '', label: '', default_pdr_ref: '', qte: '1' });
    setIsDirty(true);
  };

  const handleDeletePdrSlot = (slotCode: string) => {
    setPdrSlots((prev) => prev.filter((s) => s.slot_code !== slotCode));
    setIsDirty(true);
  };

  const handleOpenPropagationPreview = () => {
    if (isDirty && canEditTemplate) {
      persistTemplateChanges();
    }
    setPropagationFeedback(null);
    setShowPropagationPreview(true);
  };

  const handleConfirmMasterUpdate = () => {
    if (!canPropagate) return;
    if (isDirty && canEditTemplate) {
      persistTemplateChanges();
    }
    const result = handlePropagateCompTemplatePmTasks(templateId, {
      actorRole: user?.role || undefined,
    });
    setPropagationFeedback(result);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      data-testid="comp-template-pm-modal"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Plan PM Standard & Slots PDR — ${templateId}`}
        tabIndex={-1}
        className="bg-white dark:bg-[#14171f] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-4xl w-full my-6 overflow-hidden flex flex-col max-h-[90vh] focus:outline-none"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50/70 dark:bg-slate-900/50">
          <div className="flex items-start gap-3 min-w-0">
            <div className="nexus-icon-box w-10 h-10 rounded-2xl flex items-center justify-center text-indigo-700 dark:text-indigo-400 shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-black text-slate-900 dark:text-slate-100 truncate">
                  Plan PM Standard &amp; Slots PDR — EN 13306
                </h3>
                <span className="px-2 py-0.5 rounded-md font-mono text-[10.5px] font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60">
                  {templateId}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {template.libelle}
              </p>
              {/* Nameplate Specs Strip */}
              <div className="flex items-center gap-2 flex-wrap mt-2 text-[11px]">
                <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                  Courant : <b>{nameplate.courant || 'N/D'}</b>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                  Tension : <b>{nameplate.tension || 'N/D'}</b>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300">
                  IP : <b>{nameplate.ip || 'N/D'}</b>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300">
                  Fixation : <b>{nameplate.fixation || 'N/D'}</b>
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Fermer"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center cursor-pointer shrink-0"
            title="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs & Master Update Action Bar */}
        <div className="px-6 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#14171f]">
          <div className="inline-flex bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 gap-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pm' && !showPropagationPreview}
              onClick={() => {
                setActiveTab('pm');
                setShowPropagationPreview(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition tabular-nums ${
                activeTab === 'pm' && !showPropagationPreview
                  ? 'bg-white dark:bg-[#1e2433] text-indigo-800 dark:text-indigo-300 shadow-2xs border border-indigo-200/70 dark:border-indigo-800/60'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Plan PM Standard ({pmTasks.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'slots' && !showPropagationPreview}
              onClick={() => {
                setActiveTab('slots');
                setShowPropagationPreview(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition tabular-nums ${
                activeTab === 'slots' && !showPropagationPreview
                  ? 'bg-white dark:bg-[#1e2433] text-teal-800 dark:text-teal-300 shadow-2xs border border-teal-200/70 dark:border-teal-800/60'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Slots PDR Standard ({pdrSlots.length})</span>
            </button>
          </div>

          {canPropagate && (
            <button
              type="button"
              onClick={handleOpenPropagationPreview}
              disabled={pmTasks.length === 0}
              data-testid="btn-open-master-update"
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-black flex items-center gap-1.5 shadow-xs cursor-pointer transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Propager aux machines équipées (Master Update)</span>
            </button>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {saveNotice && (
            <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{saveNotice}</span>
            </div>
          )}

          {/* MASTER UPDATE PREVIEW & EXPLICIT CONFIRM PANEL */}
          {showPropagationPreview && propagationPreview && (
            <div
              className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 space-y-4"
              data-testid="master-update-preview-panel"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-black text-indigo-950 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-indigo-600" />
                    <span>Prévisualisation — Propagation Master Update (Non Destructive)</span>
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Seules les tâches manquantes sont ajoutées aux machines actives équipées de ce modèle. Toute tâche déjà existante ou personnalisée manuellement reste strictement intacte.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPropagationPreview(false)}
                  className="px-2.5 py-1 rounded-lg text-xs font-bold text-slate-600 hover:bg-white border border-slate-200 cursor-pointer"
                >
                  Retour au Plan
                </button>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-white dark:bg-[#1a1e28] p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div className="text-[10.5px] font-bold uppercase text-slate-400">Machines actives</div>
                  <div className="text-lg font-black text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {propagationPreview.affectedMachinesCount}
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {propagationPreview.matchedComponentsCount} composant(s) monté(s)
                  </div>
                </div>
                <div className="bg-white dark:bg-[#1a1e28] p-3 rounded-xl border border-emerald-200 dark:border-emerald-800/60">
                  <div className="text-[10.5px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Nouvelles tâches</div>
                  <div className="text-lg font-black text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                    +{propagationPreview.tasksToCreate.length}
                  </div>
                  <div className="text-[10.5px] text-emerald-700/80 dark:text-emerald-300/80">À injecter au planning</div>
                </div>
                <div className="bg-white dark:bg-[#1a1e28] p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div className="text-[10.5px] font-bold uppercase text-slate-400">Déjà présentes</div>
                  <div className="text-lg font-black text-slate-700 dark:text-slate-200 font-mono tabular-nums">
                    {propagationPreview.skippedExistingCount}
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Ignorées (idempotence)</div>
                </div>
                <div className="bg-white dark:bg-[#1a1e28] p-3 rounded-xl border border-amber-200 dark:border-amber-800/60">
                  <div className="text-[10.5px] font-bold uppercase text-amber-700 dark:text-amber-400">Personnalisées</div>
                  <div className="text-lg font-black text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                    {propagationPreview.protectedCustomizedCount}
                  </div>
                  <div className="text-[10.5px] text-amber-700/80 dark:text-amber-300/80">Protégées contre écrasement</div>
                </div>
              </div>

              {propagationFeedback && (
                <div
                  className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                    propagationFeedback.ok
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-rose-50 border-rose-300 text-rose-900'
                  }`}
                  data-testid="master-update-result-banner"
                >
                  {propagationFeedback.ok ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        Propagation confirmée : +{propagationFeedback.createdCount} tâche(s) créée(s) sur{' '}
                        {propagationFeedback.affectedMachinesCount} machine(s) active(s) ·{' '}
                        {propagationFeedback.protectedCustomizedCount} tâche(s) personnalisée(s) préservée(s) · Journalisé dans AUDIT_EVENTS.
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>{propagationFeedback.error || 'Échec de la propagation.'}</span>
                    </>
                  )}
                </div>
              )}

              {/* Breakdown by Machine / Component */}
              {propagationPreview.machineSummaries.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-4 text-xs text-slate-500 text-center">
                  Aucun composant actif monté sur une machine enregistrée n&apos;utilise actuellement le modèle{' '}
                  <code className="font-mono font-bold text-slate-800">{templateId}</code>.
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {propagationPreview.machineSummaries.map((summary) => (
                    <div
                      key={`${summary.machineCode}-${summary.componentId}`}
                      className="bg-white rounded-xl border border-slate-200 p-3 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="font-bold text-slate-900">
                          <span className="font-mono text-indigo-700">{summary.machineCode}</span>
                          {summary.machineName !== summary.machineCode && ` · ${summary.machineName}`}
                          <span className="text-slate-400 font-normal ml-2">
                            Organe : {summary.componentId} ({summary.componentName})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 font-mono text-[10.5px]">
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                            +{summary.tasksToAdd.length} à créer
                          </span>
                          {summary.skippedExistingCount > 0 && (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                              {summary.skippedExistingCount} existante(s)
                            </span>
                          )}
                          {summary.protectedCustomizedCount > 0 && (
                            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                              {summary.protectedCustomizedCount} protégée(s)
                            </span>
                          )}
                        </div>
                      </div>
                      {summary.tasksToAdd.length > 0 && (
                        <ul className="pl-3 border-l-2 border-indigo-200 space-y-1">
                          {summary.tasksToAdd.map((tk) => (
                            <li key={String(tk.id)} className="flex items-center gap-2 flex-wrap text-[11px] text-slate-700">
                              <span className="font-mono font-bold text-indigo-700">{tk.iso_activity_code}</span>
                              <span className="font-semibold">{tk.titre}</span>
                              {tk.machine_condition && (
                                <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold border ${MACHINE_CONDITION_META[tk.machine_condition].badgeClass}`}>
                                  {MACHINE_CONDITION_META[tk.machine_condition].shortLabel}
                                </span>
                              )}
                              {tk.acceptance_criteria && (
                                <span className="font-mono text-[10.5px] text-emerald-800 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                                  Critère : {tk.acceptance_criteria}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-indigo-200/70">
                <button
                  type="button"
                  onClick={() => setShowPropagationPreview(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-white border border-slate-200 cursor-pointer"
                >
                  Fermer l&apos;aperçu
                </button>
                <button
                  type="button"
                  onClick={handleConfirmMasterUpdate}
                  disabled={propagationPreview.tasksToCreate.length === 0}
                  data-testid="btn-confirm-master-update"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-black shadow-xs cursor-pointer transition"
                >
                  Confirmer la propagation (+{propagationPreview.tasksToCreate.length} tâche
                  {propagationPreview.tasksToCreate.length > 1 ? 's' : ''})
                </button>
              </div>
            </div>
          )}

          {/* TAB 1: STANDARD PM TASKS (EN 13306) */}
          {!showPropagationPreview && activeTab === 'pm' && (
            <div className="space-y-4">
              {pmTasks.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
                  Aucune tâche PM standard n&apos;est encore définie sur ce modèle. Ajoutez ci-dessous des gammes normalisées EN 13306 / ISO 14224.
                </div>
              ) : (
                <div className="space-y-2">
                  {pmTasks.map((task) => {
                    const isoMeta = ISO_ACTIVITY_CATALOG[task.iso_activity_code] || ISO_ACTIVITY_CATALOG.INS;
                    const normStrategy = normalizeEn13306StrategyType(task.strategy_type);
                    const stratMeta = normStrategy ? EN13306_STRATEGY_META[normStrategy] : undefined;
                    const condMeta = MACHINE_CONDITION_META[task.machine_condition] || MACHINE_CONDITION_META.RUNNING;
                    const resolvedCriteria = interpolateAcceptanceCriteria(
                      task.acceptance_criteria_template,
                      workingTemplate
                    );
                    return (
                      <div
                        key={task.id}
                        className="rounded-2xl border border-slate-200 bg-white p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-indigo-200 transition"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-black border ${isoMeta.badgeClass}`}>
                              {isoMeta.code}
                            </span>
                            {stratMeta && (
                              <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${stratMeta.badgeClass}`}>
                                {stratMeta.shortLabel}
                              </span>
                            )}
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${condMeta.badgeClass}`}>
                              {task.machine_condition === 'SHUTDOWN' ? (
                                <Power className="w-2.5 h-2.5" />
                              ) : (
                                <Play className="w-2.5 h-2.5" />
                              )}
                              {condMeta.label}
                            </span>
                            <span className="text-xs font-black text-slate-900">{task.titre}</span>
                          </div>
                          <div className="flex items-center gap-2.5 flex-wrap text-[11px] text-slate-500">
                            <span>Fréquence : <b className="text-slate-700">{task.frequence || 'Mensuel'}</b></span>
                            {Number(task.compteur_seuil_intervalle || 0) > 0 && (
                              <span className="font-mono text-cyan-800 bg-cyan-50 px-1.5 py-0.2 rounded border border-cyan-200">
                                Compteur : +{task.compteur_seuil_intervalle} h
                              </span>
                            )}
                            {task.duree_estimee && <span>Durée : {task.duree_estimee}</span>}
                            {Array.isArray(task.default_pdr_refs) && task.default_pdr_refs.length > 0 && (
                              <span className="font-mono text-indigo-700 bg-indigo-50 px-1.5 py-0.2 rounded border border-indigo-200">
                                PDR : {task.default_pdr_refs.map((p) => `${p.ref} ×${p.qte}`).join(', ')}
                              </span>
                            )}
                          </div>
                          {task.acceptance_criteria_template && (
                            <div className="text-[11px] bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5 flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-slate-600">Critère d&apos;acceptation :</span>
                              <code className="font-mono font-bold text-emerald-800">{resolvedCriteria}</code>
                              {resolvedCriteria !== task.acceptance_criteria_template && (
                                <span className="text-[10px] font-mono text-slate-400">
                                  (modèle : {task.acceptance_criteria_template})
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        {canEditTemplate && (
                          <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                            <button
                              type="button"
                              onClick={() => handleEditPmTask(task)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 border border-slate-200 cursor-pointer"
                              title="Modifier cette tâche standard"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePmTask(task.id)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 cursor-pointer"
                              title="Supprimer cette tâche standard"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add / Edit PM Task Form */}
              {canEditTemplate && (
                <form
                  onSubmit={handleAddOrUpdatePmTask}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-xs"
                  data-testid="comp-template-pm-task-form"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-slate-800 uppercase tracking-wider text-[11px]">
                      {taskDraft.id ? 'Modifier la tâche PM standard' : 'Ajouter une tâche PM standard (EN 13306)'}
                    </span>
                    {taskDraft.id && (
                      <button
                        type="button"
                        onClick={() => setTaskDraft(EMPTY_TASK_DRAFT)}
                        className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Annuler l&apos;édition
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label htmlFor="ctpm-task-title" className="block font-bold text-slate-700 mb-1">
                        Titre de l&apos;opération *
                      </label>
                      <input
                        id="ctpm-task-title"
                        type="text"
                        required
                        value={taskDraft.titre}
                        onChange={(e) => setTaskDraft({ ...taskDraft, titre: e.target.value })}
                        placeholder="Ex: Mesure d'intensité phase par phase & thermographie"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-semibold text-slate-900"
                      />
                    </div>

                    <div>
                      <label htmlFor="ctpm-iso-activity" className="block font-bold text-slate-700 mb-1">
                        Activité ISO 14224 *
                      </label>
                      <select
                        id="ctpm-iso-activity"
                        value={taskDraft.iso_activity_code}
                        onChange={(e) =>
                          setTaskDraft({ ...taskDraft, iso_activity_code: e.target.value as IsoActivityCode })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-800"
                      >
                        {ISO_ACTIVITY_LIST.map((act) => (
                          <option key={act.code} value={act.code}>
                            {act.code} — {act.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="ctpm-strategy-type" className="block font-bold text-slate-700 mb-1">
                        Stratégie EN 13306 *
                      </label>
                      <select
                        id="ctpm-strategy-type"
                        value={taskDraft.strategy_type}
                        onChange={(e) =>
                          setTaskDraft({ ...taskDraft, strategy_type: e.target.value as En13306StrategyType })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-800"
                      >
                        <option value="SYSTEMATIC">SYSTEMATIC — Systématique (Calendrier/Compteur)</option>
                        <option value="CBM">CBM — Conditionnelle (Surveillance / Mesure)</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="ctpm-machine-condition" className="block font-bold text-slate-700 mb-1">
                        Condition machine *
                      </label>
                      <select
                        id="ctpm-machine-condition"
                        value={taskDraft.machine_condition}
                        onChange={(e) =>
                          setTaskDraft({
                            ...taskDraft,
                            machine_condition: e.target.value as PreventiveMachineCondition,
                          })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-800"
                      >
                        <option value="RUNNING">En marche (RUNNING)</option>
                        <option value="SHUTDOWN">Arrêt requis (SHUTDOWN)</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="ctpm-frequence" className="block font-bold text-slate-700 mb-1">
                          Fréquence
                        </label>
                        <select
                          id="ctpm-frequence"
                          value={taskDraft.frequence}
                          onChange={(e) => setTaskDraft({ ...taskDraft, frequence: e.target.value })}
                          className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl font-semibold text-slate-800"
                        >
                          {FREQUENCE_OPTIONS.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="ctpm-meter-interval" className="block font-bold text-slate-700 mb-1">
                          Seuil Compteur (h)
                        </label>
                        <input
                          id="ctpm-meter-interval"
                          type="number"
                          min={0}
                          value={taskDraft.compteur_seuil_intervalle}
                          onChange={(e) =>
                            setTaskDraft({ ...taskDraft, compteur_seuil_intervalle: e.target.value })
                          }
                          placeholder="Optionnel"
                          className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl font-mono text-slate-800"
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-2 space-y-1.5">
                      <label htmlFor="ctpm-acceptance-criteria" className="block font-bold text-slate-700">
                        Critère d&apos;acceptation (variables dynamiques supportées) :
                      </label>
                      <input
                        id="ctpm-acceptance-criteria"
                        type="text"
                        value={taskDraft.acceptance_criteria_template}
                        onChange={(e) =>
                          setTaskDraft({ ...taskDraft, acceptance_criteria_template: e.target.value })
                        }
                        placeholder="Ex: I <= {{courant_nominal_a}} A · T < 70°C · Vib < 2.8 mm/s"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-slate-900"
                      />
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10.5px] font-bold text-slate-400">Insérer variable :</span>
                        {NAMEPLATE_PLACEHOLDER_CHIPS.map((chip) => (
                          <button
                            key={chip.token}
                            type="button"
                            onClick={() =>
                              setTaskDraft((prev) => ({
                                ...prev,
                                acceptance_criteria_template: prev.acceptance_criteria_template
                                  ? `${prev.acceptance_criteria_template} ${chip.token}`
                                  : chip.token,
                              }))
                            }
                            className="px-2 py-0.5 rounded-md bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[10px] font-bold cursor-pointer"
                            title={chip.label}
                          >
                            {chip.token}
                          </button>
                        ))}
                      </div>
                      {liveCriteriaPreview && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>
                            Aperçu résolu : <b className="font-mono">{liveCriteriaPreview}</b>
                          </span>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">PDR standard associée (optionnel)</label>
                      <select
                        value={taskDraft.pdr_ref}
                        onChange={(e) => setTaskDraft({ ...taskDraft, pdr_ref: e.target.value })}
                        className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl font-mono text-slate-800"
                      >
                        <option value="">-- Aucune PDR --</option>
                        {(rawStock || []).slice(0, 150).map((st) => (
                          <option key={st.ref} value={st.ref}>
                            {st.ref} — {st.designation}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Qté PDR</label>
                        <input
                          type="number"
                          min={1}
                          value={taskDraft.pdr_qte}
                          onChange={(e) => setTaskDraft({ ...taskDraft, pdr_qte: e.target.value })}
                          className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Durée estimée</label>
                        <input
                          type="text"
                          value={taskDraft.duree_estimee}
                          onChange={(e) => setTaskDraft({ ...taskDraft, duree_estimee: e.target.value })}
                          placeholder="20 min"
                          className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      data-testid="btn-add-comp-template-pm-task"
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{taskDraft.id ? 'Mettre à jour la tâche' : 'Ajouter au Plan Standard'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 2: STANDARD PDR SLOTS */}
          {!showPropagationPreview && activeTab === 'slots' && (
            <div className="space-y-4">
              {pdrSlots.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
                  Aucun slot PDR standard défini (ex: <code className="font-mono">BRG-FRONT</code>,{' '}
                  <code className="font-mono">BRG-REAR</code>, <code className="font-mono">SEAL-KIT</code>).
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {pdrSlots.map((slot) => (
                    <div
                      key={slot.slot_code}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 font-mono text-[10.5px] font-black">
                            {slot.slot_code}
                          </span>
                          <span className="text-xs font-bold text-slate-900 truncate">{slot.label}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 font-mono">
                          SKU : <b>{slot.default_pdr_ref || 'Non lié'}</b> · Qté : <b>{slot.qte || 1}</b>
                        </div>
                      </div>
                      {canEditTemplate && (
                        <button
                          type="button"
                          onClick={() => handleDeletePdrSlot(slot.slot_code)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                          title="Supprimer ce slot"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {canEditTemplate && (
                <form
                  onSubmit={handleAddPdrSlot}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-xs"
                >
                  <div className="font-black text-slate-800 uppercase tracking-wider text-[11px]">
                    Ajouter un Slot PDR Standard
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Code Slot *</label>
                      <input
                        type="text"
                        required
                        value={slotDraft.slot_code}
                        onChange={(e) => setSlotDraft({ ...slotDraft, slot_code: e.target.value.toUpperCase() })}
                        placeholder="BRG-FRONT"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono font-bold uppercase"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Libellé *</label>
                      <input
                        type="text"
                        required
                        value={slotDraft.label}
                        onChange={(e) => setSlotDraft({ ...slotDraft, label: e.target.value })}
                        placeholder="Roulement Avant"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Réf PDR (Stock)</label>
                      <select
                        value={slotDraft.default_pdr_ref}
                        onChange={(e) => setSlotDraft({ ...slotDraft, default_pdr_ref: e.target.value })}
                        className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl font-mono"
                      >
                        <option value="">-- Optionnel --</option>
                        {(rawStock || []).slice(0, 150).map((st) => (
                          <option key={st.ref} value={st.ref}>
                            {st.ref} — {st.designation}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Quantité</label>
                      <input
                        type="number"
                        min={1}
                        value={slotDraft.qte}
                        onChange={(e) => setSlotDraft({ ...slotDraft, qte: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Ajouter le Slot PDR</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-between gap-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {isDirty ? (
              <span className="font-bold text-amber-700 dark:text-amber-400">
                Modifications non enregistrées sur le modèle {templateId}.
              </span>
            ) : (
              <span>
                {pmTasks.length} tâche(s) PM · {pdrSlots.length} slot(s) PDR configurés.
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              Fermer
            </button>
            {canEditTemplate && (
              <button
                type="button"
                onClick={() => persistTemplateChanges()}
                disabled={!isDirty}
                data-testid="btn-save-comp-template-pm"
                className="px-5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-black dark:hover:bg-white disabled:opacity-40 text-white dark:text-slate-900 text-xs font-black shadow-xs cursor-pointer"
              >
                Enregistrer sur le modèle
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
