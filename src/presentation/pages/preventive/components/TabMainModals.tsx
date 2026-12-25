import React, { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { useModalDialogA11y } from '../../../hooks/useModalDialogA11y';
import {
  CheckCircle2,
  X,
  AlertTriangle,
  Package,
  Trash2,
  Gauge,
  Pencil,
  Power,
  Play,
  ShieldCheck,
} from 'lucide-react';
import {
  EN13306_STRATEGY_META,
  ISO_ACTIVITY_CATALOG,
  ISO_ACTIVITY_LIST,
  MACHINE_CONDITION_META,
  normalizeEn13306StrategyType,
} from '../../../../application/services/preventive/ComponentTemplateInheritanceService';
import type {
  RoundStockEntry,
  RoundTaskCorrectivePayload,
  RoundTaskEntry,
  RoundTaskValidationPayload,
  RoundZoneEntry,
} from './SystemGeneralRoundModal';
import { lazyWithRetry } from '../../../../utils/lazyWithRetry';

const PrintWorkOrderModal = lazyWithRetry(
  () => import('./PrintWorkOrderModal'),
  'PrintWorkOrderModal'
);
const SystemGeneralRoundModal = lazyWithRetry(
  () => import('./SystemGeneralRoundModal'),
  'SystemGeneralRoundModal'
);
import { reconcileFieldClaim } from '../../../../core/security/validationReconciliation';
import { hasPreventiveExecutionAnomaly } from '../../../../application/services/MachineHealthPassportService';
import { resolvePreventiveLaborRate } from '../../../../domain/preventive/preventiveScheduleEngine';
import { useCurrency } from '../../../../utils/currencyService';
import { useWorkspaceProfile } from '../../../../core/workspace/workspaceProfile';
import { isArchivedPersonnel } from '../../../../application/services/ZoneOperationalAnalyticsService';
import type {
  IMachine,
  IMouvement,
  ISortieDemand,
  IStockItem,
  ITechnician,
  IWarehouseItem,
} from '../../../../types/domain';
import type { PreventiveExecutionRecord } from '../../../../types/preventive';
import type { PmChecklistItem, PmChecklistResponse } from '../../../../types/preventiveChecklist';
import { normalizePmChecklistItems } from '../../../../domain/preventive/preventiveChecklistService';
import type { CorrectiveInterventionItem } from '../../../../types/store';
import PmChecklistEditor from './PmChecklistEditor';
import PmChecklistRunner from './PmChecklistRunner';

export interface TabMainPdrDraftItem {
  id_article: string;
  designation: string;
  reference: string;
  ref?: string;
  quantite: number;
  qty?: number;
  unite: string;
  prix_unitaire: number;
  source?: string;
}

export interface TabMainInventoryOption extends RoundStockEntry {
  isBomRecommended?: boolean;
  bomSourceLabel?: string;
}

export interface TabMainValidationFormState {
  date_realisation: string;
  technicien: string;
  duree_reelle: string;
  taux_horaire: number;
  observations: string;
  usedPDR: TabMainPdrDraftItem[];
  num_bon_saisi_par_tech: string;
  skipStockDeduction: boolean;
  createFollowUpDi: boolean;
  followUpDiAnomalie: string;
  followUpDiPriorite?: string;
  checklist_results?: PmChecklistResponse[];
  mode_calcul_recurrence: string;
  compteur_releve: string | number;
  id_composant: string;
  nom_composant: string;
  id_part: string;
  nom_part: string;
}

export interface TabMainWarehouseComponentOption extends IWarehouseItem {
  nom_composant?: string;
  nom?: string;
  designation_part?: string;
}

export interface TabMainModalsProps {
  selectedTaskForValidation: RoundTaskEntry | null;
  setSelectedTaskForValidation: (task: RoundTaskEntry | null) => void;
  isTechUser: boolean;
  validationData: TabMainValidationFormState;
  setValidationData: React.Dispatch<React.SetStateAction<TabMainValidationFormState>>;
  handleConfirmValidation: (e: React.FormEvent) => void;
  validationMachineComponents: TabMainWarehouseComponentOption[];
  validationMachineParts: TabMainWarehouseComponentOption[];
  handleRemovePdrFromValidation: (idx: number) => void;
  newPdrItem: TabMainPdrDraftItem;
  setNewPdrItem: React.Dispatch<React.SetStateAction<TabMainPdrDraftItem>>;
  rankedValidationInventory: TabMainInventoryOption[];
  handleAddPdrToValidation: (item: TabMainPdrDraftItem) => void;
  stockItems: IStockItem[];
  storeMouvements: IMouvement[];
  storeCorrectiveInterventions: CorrectiveInterventionItem[];
  executions: PreventiveExecutionRecord[];
  storeSortieDemands: ISortieDemand[];
  selectedTaskForBT: RoundTaskEntry | null;
  setSelectedTaskForBT: (task: RoundTaskEntry | null) => void;
  btData: { description: string; priorite: string };
  setBtData: React.Dispatch<React.SetStateAction<{ description: string; priorite: string }>>;
  handleConfirmCorrective: (e: React.FormEvent) => void;
  selectedTaskForPrint: RoundTaskEntry | null;
  setSelectedTaskForPrint: (task: RoundTaskEntry | null) => void;
  selectedTaskForEdit?: RoundTaskEntry | null;
  setSelectedTaskForEdit?: (task: RoundTaskEntry | null) => void;
  handleConfirmEditTask?: (taskId: string | number, updates: Record<string, any>) => void;
  actions?: Array<{ code: string; libelle?: string }>;
  showSystemGeneralRoundModal: boolean;
  setShowSystemGeneralRoundModal: (v: boolean) => void;
  scopedTasks: RoundTaskEntry[];
  machines: IMachine[];
  zones: RoundZoneEntry[];
  technicians: Array<ITechnician | string>;
  availableInventory: RoundStockEntry[];
  techDisplayName: string;
  onMarkTaskDone?: (taskId: string | number, payload: RoundTaskValidationPayload) => void;
  onCreateCorrective?: (task: RoundTaskEntry, payload: RoundTaskCorrectivePayload) => void;
  showToast?: (message: string, type?: 'success' | 'error' | 'warning' | 'info' | string) => void;
}

export default function TabMainModals({
  selectedTaskForValidation,
  setSelectedTaskForValidation,
  isTechUser,
  validationData,
  setValidationData,
  handleConfirmValidation,
  validationMachineComponents,
  validationMachineParts,
  handleRemovePdrFromValidation,
  newPdrItem,
  setNewPdrItem,
  rankedValidationInventory,
  handleAddPdrToValidation,
  stockItems,
  storeMouvements,
  storeCorrectiveInterventions,
  executions,
  storeSortieDemands,
  selectedTaskForBT,
  setSelectedTaskForBT,
  btData,
  setBtData,
  handleConfirmCorrective,
  selectedTaskForPrint,
  setSelectedTaskForPrint,
  selectedTaskForEdit = null,
  setSelectedTaskForEdit,
  handleConfirmEditTask,
  actions = [],
  showSystemGeneralRoundModal,
  setShowSystemGeneralRoundModal,
  scopedTasks,
  machines,
  zones,
  technicians,
  availableInventory,
  techDisplayName,
  onMarkTaskDone,
  onCreateCorrective,
  showToast,
}: TabMainModalsProps) {
  const { symbol } = useCurrency();
  const workspaceProfile = useWorkspaceProfile();
  const showFinance = workspaceProfile.moduleVisibility.showFinance;

  const validationDialogRef = useRef<HTMLDivElement>(null);
  const btDialogRef = useRef<HTMLDivElement>(null);
  const editDialogRef = useRef<HTMLDivElement>(null);

  useModalDialogA11y({
    open: Boolean(selectedTaskForValidation),
    onClose: () => setSelectedTaskForValidation(null),
    dialogRef: validationDialogRef,
  });

  useModalDialogA11y({
    open: Boolean(selectedTaskForBT),
    onClose: () => setSelectedTaskForBT(null),
    dialogRef: btDialogRef,
  });

  useModalDialogA11y({
    open: Boolean(selectedTaskForEdit && setSelectedTaskForEdit && handleConfirmEditTask),
    onClose: () => setSelectedTaskForEdit?.(null),
    dialogRef: editDialogRef,
  });

  const activeTechnicianNames = useMemo(() => {
    const seen = new Set<string>();
    (technicians || []).forEach((tech: ITechnician | string) => {
      if (typeof tech === 'string') {
        const clean = tech.trim();
        if (clean) seen.add(clean);
        return;
      }
      if (isArchivedPersonnel(tech as any)) return;
      const fullName = tech?.nom
        ? `${tech.nom} ${tech.prenom || ''}`.trim()
        : String(tech?.id_technician || (tech as any)?.name || '').trim();
      if (fullName) seen.add(fullName);
    });
    return Array.from(seen).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [technicians]);

  const [editDraft, setEditDraft] = useState({
    composant: '',
    action_code: 'C',
    frequence: 'Mensuel',
    duree_estimee: '20 min',
    responsable: '',
    id_zone: '',
    pdr_ref: '',
    consigne: '',
    iso_activity_code: '',
    strategy_type: '',
    machine_condition: '',
    acceptance_criteria: '',
    checklist_items: [] as PmChecklistItem[],
  });

  useEffect(() => {
    if (!selectedTaskForEdit) return;
    setEditDraft({
      composant: String(selectedTaskForEdit.composant || ''),
      action_code: String(selectedTaskForEdit.action_code || 'C'),
      frequence: String((selectedTaskForEdit as any).frequence || 'Mensuel'),
      duree_estimee: String((selectedTaskForEdit as any).duree_estimee || '20 min'),
      responsable: String((selectedTaskForEdit as any).responsable || ''),
      id_zone: String((selectedTaskForEdit as any).id_zone || (selectedTaskForEdit as any).zone || ''),
      pdr_ref: String((selectedTaskForEdit as any).pdr_ref || ''),
      consigne: String((selectedTaskForEdit as any).consigne || (selectedTaskForEdit as any).observations || ''),
      iso_activity_code: String((selectedTaskForEdit as any).iso_activity_code || ''),
      strategy_type: normalizeEn13306StrategyType((selectedTaskForEdit as any).strategy_type) || '',
      machine_condition: String((selectedTaskForEdit as any).machine_condition || ''),
      acceptance_criteria: String((selectedTaskForEdit as any).acceptance_criteria || ''),
      checklist_items: normalizePmChecklistItems((selectedTaskForEdit as any).checklist_items),
    });
  }, [selectedTaskForEdit]);

  return (
    <>
      {/* ========================================================================= */}
      {/* MODAL 1: VALIDATION DE TÂCHE AVEC CONSOMMATION PDR & RÉCURRENCE AUTO */}
      {/* ========================================================================= */}
      {selectedTaskForValidation && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div
            ref={validationDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={
              isTechUser
                ? "Déclaration d'exécution préventive"
                : "Validation d'intervention préventive"
            }
            tabIndex={-1}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-2xl w-full p-6 space-y-5 my-8 focus:outline-none"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-200 flex items-center justify-center text-emerald-700">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {isTechUser
                      ? "Déclaration d'Exécution Préventive (Terrain)"
                      : "Validation d'Intervention Préventive"}
                  </h3>
                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    <p className="text-xs text-slate-400">
                      {selectedTaskForValidation.id_machine} • {selectedTaskForValidation.composant} ({selectedTaskForValidation.action_code})
                    </p>
                    {(selectedTaskForValidation.id_composant || selectedTaskForValidation.nom_composant) && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                        Composant: {selectedTaskForValidation.nom_composant || selectedTaskForValidation.id_composant}
                      </span>
                    )}
                    {(selectedTaskForValidation.id_part || selectedTaskForValidation.nom_part) && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-teal-50 text-teal-800 border border-teal-200">
                        Part: {selectedTaskForValidation.nom_part || selectedTaskForValidation.id_part}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSelectedTaskForValidation(null)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(selectedTaskForValidation.validation_status === 'NEEDS_CLARIFICATION' ||
              selectedTaskForValidation.validation_status === 'REJECTED') && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs space-y-1">
                <div className="font-black text-rose-900 uppercase flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  <span>
                    {selectedTaskForValidation.validation_status === 'NEEDS_CLARIFICATION'
                      ? 'Clarification demandée par le responsable'
                      : 'Exécution rejetée par le responsable'}
                  </span>
                </div>
                {Boolean(selectedTaskForValidation.validation_note) && (
                  <p className="text-rose-800 font-medium">
                    Motif : « {String(selectedTaskForValidation.validation_note)} »
                  </p>
                )}
              </div>
            )}

            {/* EN 13306 / ISO 14224 Task Card Standard Banner (Condition Machine & Acceptance Criteria) */}
            {(selectedTaskForValidation.machine_condition ||
              selectedTaskForValidation.acceptance_criteria ||
              selectedTaskForValidation.iso_activity_code ||
              selectedTaskForValidation.strategy_type) && (() => {
              const cond = selectedTaskForValidation.machine_condition as 'RUNNING' | 'SHUTDOWN' | undefined;
              const iso = selectedTaskForValidation.iso_activity_code as keyof typeof ISO_ACTIVITY_CATALOG | undefined;
              const strat = normalizeEn13306StrategyType(selectedTaskForValidation.strategy_type);
              const criteria = String(selectedTaskForValidation.acceptance_criteria || '').trim();
              const isShutdown = cond === 'SHUTDOWN';
              return (
                <div
                  data-testid="execution-modal-en13306-card"
                  className={`p-3.5 rounded-2xl border text-xs space-y-2 ${
                    isShutdown
                      ? 'bg-rose-50/80 border-rose-200'
                      : 'bg-emerald-50/60 border-emerald-200'
                  }`}
                >
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {cond && MACHINE_CONDITION_META[cond] && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-black text-[10.5px] border ${MACHINE_CONDITION_META[cond].badgeClass}`}
                        >
                          {isShutdown ? <Power className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                          {isShutdown
                            ? 'ARRÊT MACHINE REQUIS (SHUTDOWN) — Consignation LOTO recommandée'
                            : 'EXÉCUTION EN MARCHE AUTORISÉE (RUNNING)'}
                        </span>
                      )}
                      {iso && ISO_ACTIVITY_CATALOG[iso] && (
                        <span
                          className={`px-2 py-0.5 rounded-md font-mono font-black text-[10px] border ${ISO_ACTIVITY_CATALOG[iso].badgeClass}`}
                        >
                          ISO 14224 : {iso} ({ISO_ACTIVITY_CATALOG[iso].shortLabel})
                        </span>
                      )}
                      {strat && EN13306_STRATEGY_META[strat] && (
                        <span
                          className={`px-2 py-0.5 rounded-md font-bold text-[10px] border ${EN13306_STRATEGY_META[strat].badgeClass}`}
                        >
                          EN 13306 : {EN13306_STRATEGY_META[strat].shortLabel}
                        </span>
                      )}
                    </div>
                  </div>
                  {criteria && (
                    <div className="bg-white/95 rounded-xl border border-emerald-200/80 px-3 py-2 flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <div className="min-w-0">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">
                          Critère d&apos;acceptation (EN 13306)
                        </span>
                        <span
                          data-testid="execution-modal-acceptance-criteria"
                          className="font-mono font-black text-xs text-emerald-950"
                        >
                          {criteria}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            <form onSubmit={handleConfirmValidation} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Date Réalisation :</label>
                  <input
                    type="date"
                    required
                    value={validationData.date_realisation}
                    onChange={(e) => setValidationData({ ...validationData, date_realisation: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="flex items-center justify-between font-bold text-slate-700 uppercase mb-1">
                    <span>Technicien Réalisateur :</span>
                    {showFinance && (
                      <span className="font-mono text-[10px] text-emerald-700 font-black">
                        Taux MO : {Number(validationData.taux_horaire || 35)} {symbol}/h
                      </span>
                    )}
                  </label>
                  <input
                    type="text"
                    required
                    readOnly={isTechUser}
                    list="validation-modal-tech-list"
                    value={validationData.technicien}
                    onChange={(e) => {
                      if (!isTechUser) {
                        const nextTech = e.target.value;
                        const nextRate = resolvePreventiveLaborRate(technicians, nextTech);
                        setValidationData({
                          ...validationData,
                          technicien: nextTech,
                          taux_horaire: nextRate,
                        });
                      }
                    }}
                    placeholder="Choisir ou saisir le technicien exécutant..."
                    className={`w-full px-3 py-2 border rounded-xl ${
                      isTechUser
                        ? 'bg-purple-50/70 border-purple-200 text-purple-900 font-bold cursor-not-allowed'
                        : 'bg-slate-50 border-slate-200 focus:bg-white focus:ring-2 focus:ring-emerald-500'
                    }`}
                  />
                  {!isTechUser && (
                    <datalist id="validation-modal-tech-list">
                      {activeTechnicianNames.map((fullName) => (
                        <option key={fullName} value={fullName} />
                      ))}
                    </datalist>
                  )}
                </div>
              </div>

              {/* Mode Récurrence & Durée */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Durée Réelle Passée :</label>
                  <input
                    type="text"
                    value={validationData.duree_reelle}
                    onChange={(e) => setValidationData({ ...validationData, duree_reelle: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Calcul de la prochaine échéance :</label>
                  <select
                    value={validationData.mode_calcul_recurrence}
                    onChange={(e) => setValidationData({ ...validationData, mode_calcul_recurrence: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
                  >
                    <option value="FIXE">Calendrier Fixe (Garde la semaine annuelle)</option>
                    <option value="GLISSANT">Glissant (Calculé à partir de la date réelle)</option>
                  </select>
                </div>
              </div>

              {/* Meter Reading Input for COMPTEUR / HYBRIDE tasks */}
              {(selectedTaskForValidation.type_declencheur === 'COMPTEUR' ||
                selectedTaskForValidation.type_declencheur === 'HYBRIDE' ||
                Number(selectedTaskForValidation.compteur_seuil_intervalle || 0) > 0) && (() => {
                const machCode = String(selectedTaskForValidation.id_machine || '').trim().toUpperCase();
                const matchedMach = (machines || []).find(
                  (m: any) =>
                    String(m.id_machine_registered || m.code_machine || m.id || '')
                      .trim()
                      .toUpperCase() === machCode
                );
                const liveMachineMeter = Number(
                  matchedMach?.compteur_heures ??
                    selectedTaskForValidation.compteur_actuel ??
                    selectedTaskForValidation.dernier_releve ??
                    0
                );
                const targetMeter = Number(
                  selectedTaskForValidation.compteur_prochain_declenchement || 0
                );
                const meterUnit = selectedTaskForValidation.compteur_unite || 'Heures';
                const enteredMeter = Number(validationData.compteur_releve || 0);
                const isLowerThanMachine =
                  String(validationData.compteur_releve ?? '').trim() !== '' &&
                  Number.isFinite(enteredMeter) &&
                  enteredMeter < liveMachineMeter;

                return (
                  <div className="p-3 rounded-2xl bg-cyan-50/70 border border-cyan-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between flex-wrap gap-1.5">
                      <label className="font-black text-cyan-950 uppercase flex items-center gap-1.5">
                        <Gauge className="w-4 h-4 text-cyan-700" />
                        <span>Relevé Compteur à l&apos;exécution ({meterUnit}) :</span>
                      </label>
                      <span className="font-mono text-[10.5px] font-bold text-cyan-800">
                        Index actuel : {liveMachineMeter} {meterUnit}
                        {targetMeter > 0 ? ` · Seuil : ${targetMeter} ${meterUnit}` : ''}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        placeholder={`Ex: ${Math.max(liveMachineMeter, targetMeter || liveMachineMeter)}`}
                        value={validationData.compteur_releve ?? ''}
                        onChange={(e) =>
                          setValidationData({
                            ...validationData,
                            compteur_releve: e.target.value,
                          })
                        }
                        className="w-full px-3 py-1.5 bg-white border border-cyan-300 rounded-xl font-mono font-bold text-slate-900 focus:ring-2 focus:ring-cyan-500"
                      />
                      <span className="text-[10.5px] text-cyan-900">
                        {Number(selectedTaskForValidation.compteur_seuil_intervalle || 0) > 0
                          ? `Prochain seuil après validation : ${
                              (Number(validationData.compteur_releve) || liveMachineMeter) +
                              Number(selectedTaskForValidation.compteur_seuil_intervalle)
                            } ${meterUnit}`
                          : 'Synchronise automatiquement le compteur machine.'}
                      </span>
                    </div>
                    {isLowerThanMachine && (
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-xl">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Attention : le relevé saisi ({enteredMeter}) est inférieur au compteur machine actuel ({liveMachineMeter} {meterUnit}).
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* P1: Organe / Composant (Cycle de vie) & Localisation Part Structurelle */}
              {(validationMachineComponents.length > 0 ||
                validationMachineParts.length > 0 ||
                validationData.id_composant ||
                validationData.id_part) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 uppercase mb-1">
                      Organe / Composant rattaché (Carnet de vie) :
                    </label>
                    <select
                      value={validationData.id_composant || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const found = validationMachineComponents.find(
                          (c) => String(c.id_warehouse_item || c.id) === val
                        );
                        setValidationData({
                          ...validationData,
                          id_composant: val,
                          nom_composant: found
                            ? String(found.designation || found.nom_composant || found.nom || val)
                            : '',
                        });
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl font-medium text-slate-800"
                    >
                      <option value="">-- Machine entière / Sans composant spécifique --</option>
                      {validationMachineComponents.map((c) => {
                        const cId = String(c.id_warehouse_item || c.id || '');
                        const cName = String(c.designation || c.nom_composant || c.nom || cId);
                        return (
                          <option key={cId} value={cId}>
                            {cId} · {cName}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 uppercase mb-1">
                      Part / Localisation Structurelle (Sans déstockage) :
                    </label>
                    <select
                      value={validationData.id_part || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const found = validationMachineParts.find(
                          (p) => String(p.id_warehouse_item || p.id) === val
                        );
                        setValidationData({
                          ...validationData,
                          id_part: val,
                          nom_part: found
                            ? String(found.designation_part || found.designation || found.nom || val)
                            : '',
                        });
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl font-medium text-slate-800"
                    >
                      <option value="">-- Aucune localisation structurelle --</option>
                      {validationMachineParts.map((p) => {
                        const pId = String(p.id_warehouse_item || p.id || '');
                        const pName = String(p.designation_part || p.designation || p.nom || pId);
                        return (
                          <option key={pId} value={pId}>
                            {pId} · {pName}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>
              )}

              {/* PDR Consumables Section */}
              <div className="bg-indigo-50/50 border border-indigo-200/70 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5 uppercase">
                    <Package className="w-4 h-4 text-indigo-600" />
                    <span>
                      {isTechUser
                        ? 'Pièces proposées (Déclaration terrain · Sans déstockage immédiat)'
                        : 'Pièces de rechange & consommables utilisés (Stock PDR · Tri BOM)'}
                    </span>
                  </span>
                  <span className="text-[11px] font-mono text-indigo-700 font-bold">
                    {validationData.usedPDR.length} pièce(s)
                  </span>
                </div>

                {/* Used PDR Items list */}
                {validationData.usedPDR.length > 0 && (
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {validationData.usedPDR.map((pdr: TabMainPdrDraftItem, idx: number) => {
                      const matchedInv = rankedValidationInventory.find(
                        (i) =>
                          String(i.reference || i.ref || '').trim().toLowerCase() ===
                          String(pdr.reference || pdr.ref || '').trim().toLowerCase()
                      );
                      const availStock =
                        matchedInv !== undefined ? Number(matchedInv.stockActuel ?? 0) : null;
                      const isShort = availStock !== null && Number(pdr.quantite || 1) > availStock;

                      return (
                        <div
                          key={idx}
                          className={`bg-white p-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                            isShort ? 'border-rose-300 bg-rose-50/40' : 'border-indigo-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-slate-800">{pdr.designation}</span>
                            <span className="text-[11px] text-slate-400 font-mono ml-2">
                              Réf: {pdr.reference} • Qte: {pdr.quantite} {pdr.unite}
                            </span>
                            {isShort && (
                              <span className="ml-2 inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-700">
                                <AlertTriangle className="w-3 h-3" /> Stock dispo: {availStock}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemovePdrFromValidation(idx)}
                            className="text-rose-500 hover:text-rose-700 p-1 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Add Quick PDR from BOM-ranked inventory dropdown with Quantity & Stock Check */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-indigo-100 text-xs">
                  <div className="sm:col-span-6">
                    <select
                      value={newPdrItem.reference}
                      onChange={(e) => {
                        const it = rankedValidationInventory.find(
                          (i) => i.reference === e.target.value || i.ref === e.target.value
                        );
                        if (it) {
                          const refCode = String(it.reference || it.ref || '');
                          setNewPdrItem({
                            id_article: String(it.id_article || `PDR-${refCode}`),
                            designation: it.designation,
                            reference: refCode,
                            quantite: Math.max(1, Number(newPdrItem.quantite || 1)),
                            unite: String(it.unite || 'pcs'),
                            prix_unitaire: Number(it.prix_unitaire || 0),
                            source: it.source,
                          });
                        } else {
                          setNewPdrItem({
                            id_article: '',
                            designation: '',
                            reference: '',
                            quantite: 1,
                            unite: 'Pièce',
                            prix_unitaire: 0,
                          });
                        }
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-slate-800 font-medium"
                    >
                      <option value="">Sélectionner une pièce consommable (Stock PDR Magasin)...</option>
                      {rankedValidationInventory.map((item, idx) => (
                        <option key={idx} value={item.reference || item.ref}>
                          {item.isBomRecommended ? `★ [${item.bomSourceLabel}] ` : `[${item.source || 'STOCK'}] `}
                          {item.reference || item.ref} - {item.designation} (Stock: {item.stockActuel ?? 0})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      min={1}
                      value={newPdrItem.quantite || 1}
                      onChange={(e) =>
                        setNewPdrItem({
                          ...newPdrItem,
                          quantite: Math.max(1, Number(e.target.value || 1)),
                        })
                      }
                      aria-label="Quantité PDR"
                      title="Quantité à consommer"
                      className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-xl font-mono font-bold text-center text-slate-800"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <button
                      type="button"
                      onClick={() => handleAddPdrToValidation(newPdrItem)}
                      disabled={!newPdrItem.reference || !newPdrItem.designation}
                      className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl cursor-pointer"
                    >
                      + Ajouter PDR
                    </button>
                  </div>
                </div>

                {/* Optional N° Bon Magasin for field traceability */}
                <div className="pt-2 border-t border-indigo-100/80 grid grid-cols-1 sm:grid-cols-2 gap-2 items-center text-xs">
                  <label className="font-bold text-indigo-900">
                    N° Bon Magasin (Optionnel · Terrain) :
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: BS-2026-042"
                    value={validationData.num_bon_saisi_par_tech || ''}
                    onChange={(e) => {
                      const nextBon = e.target.value;
                      const rec = reconcileFieldClaim({
                        claimType: 'PREVENTIVE',
                        claimId: String(selectedTaskForValidation?.id || ''),
                        numBonSaisi: nextBon,
                        machineCode: selectedTaskForValidation?.id_machine,
                        proposedSpares: (validationData.usedPDR || []).map((p: TabMainPdrDraftItem) => ({
                          ref: p.reference || p.ref,
                          designation: p.designation,
                          qty: p.quantite || p.qty,
                        })),
                        stockItems,
                        mouvements: storeMouvements,
                        correctiveInterventions: storeCorrectiveInterventions,
                        preventiveExecutions: executions,
                        sortieDemands: storeSortieDemands,
                      });
                      setValidationData({
                        ...validationData,
                        num_bon_saisi_par_tech: nextBon,
                        skipStockDeduction: Boolean(rec?.exactMovementMatch),
                      });
                    }}
                    className="w-full px-2.5 py-1.5 bg-white border border-indigo-200 rounded-xl font-mono text-slate-800"
                  />
                </div>

                {!isTechUser && validationData.usedPDR.length > 0 && (
                  <label className="flex items-start gap-2 pt-2 border-t border-indigo-200/70 text-[11px] text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(validationData.skipStockDeduction)}
                      onChange={(e) =>
                        setValidationData({
                          ...validationData,
                          skipStockDeduction: e.target.checked,
                        })
                      }
                      className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>
                      <strong className="font-bold text-slate-900">
                        ✅ Bon de sortie déjà déstocké au magasin
                      </strong>{' '}
                      — Imputer le coût PDR sur la machine sans créer de 2e mouvement de stock.
                    </span>
                  </label>
                )}
              </div>

              {/* Wave 2 Pillar 2A: Structured PM Checklist Runner */}
              {Array.isArray((selectedTaskForValidation as any).checklist_items) &&
                (selectedTaskForValidation as any).checklist_items.length > 0 && (
                  <PmChecklistRunner
                    items={(selectedTaskForValidation as any).checklist_items}
                    responses={validationData.checklist_results || []}
                    taskCode={String((selectedTaskForValidation as any).code || selectedTaskForValidation.id)}
                    machineCode={String(selectedTaskForValidation.id_machine || '')}
                    composant={String(selectedTaskForValidation.composant || '')}
                    onChange={(nextResponses, evaluation) => {
                      setValidationData((prev) => ({
                        ...prev,
                        checklist_results: nextResponses,
                        ...(evaluation.shouldAutoTriggerDi
                          ? {
                              createFollowUpDi: true,
                              followUpDiAnomalie: evaluation.failureSummary,
                              followUpDiPriorite: evaluation.recommendedDiPriority,
                            }
                          : {}),
                      }));
                    }}
                  />
                )}

              {/* Observations */}
              <div className="text-xs">
                <label className="block font-bold text-slate-700 uppercase mb-1">Compte-rendu &amp; Observations :</label>
                <textarea
                  rows={3}
                  value={validationData.observations}
                  onChange={(e) => {
                    const nextObs = e.target.value;
                    const hasAnom = hasPreventiveExecutionAnomaly({ notes: nextObs });
                    setValidationData({
                      ...validationData,
                      observations: nextObs,
                      ...(hasAnom && !validationData.createFollowUpDi
                        ? { createFollowUpDi: true, followUpDiAnomalie: nextObs }
                        : {}),
                    });
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {!isTechUser ? (
                <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2 text-xs">
                  <label className="flex items-start gap-2 text-amber-950 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(validationData.createFollowUpDi)}
                      onChange={(e) =>
                        setValidationData({
                          ...validationData,
                          createFollowUpDi: e.target.checked,
                          followUpDiAnomalie:
                            validationData.followUpDiAnomalie || validationData.observations || '',
                        })
                      }
                      className="mt-0.5 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                    />
                    <span>
                      <strong className="font-black">
                        Créer une DI corrective de suivi (Auto-DI sur anomalie préventive)
                      </strong>{' '}
                      — Génère automatiquement une Demande d&apos;Intervention liée à{' '}
                      <code className="font-mono font-bold">{selectedTaskForValidation.id_machine}</code>.
                    </span>
                  </label>
                  {validationData.createFollowUpDi && (
                    <input
                      type="text"
                      value={validationData.followUpDiAnomalie || ''}
                      onChange={(e) =>
                        setValidationData({
                          ...validationData,
                          followUpDiAnomalie: e.target.value,
                        })
                      }
                      placeholder="Description de l'anomalie corrective..."
                      className="w-full rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900"
                    />
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2 text-xs">
                  <label className="flex items-start gap-2 text-amber-950 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(validationData.createFollowUpDi)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const currentObs = String(validationData.observations || '');
                        const hasTag = currentObs.toUpperCase().includes('[ANOMALIE');
                        setValidationData({
                          ...validationData,
                          createFollowUpDi: checked,
                          observations:
                            checked && !hasTag
                              ? `[ANOMALIE DÉTECTÉE] ${currentObs}`
                              : currentObs,
                          followUpDiAnomalie:
                            validationData.followUpDiAnomalie || currentObs || '',
                        });
                      }}
                      className="mt-0.5 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                    />
                    <span>
                      <strong className="font-black">
                        Signaler une anomalie pour DI corrective (Revue Responsable)
                      </strong>{' '}
                      — Pré-alerte le responsable pour ouvrir une DI sur{' '}
                      <code className="font-mono font-bold">{selectedTaskForValidation.id_machine}</code> lors de la validation.
                    </span>
                  </label>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedTaskForValidation(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2 text-xs font-black text-white rounded-xl shadow-xs cursor-pointer ${
                    isTechUser
                      ? 'bg-purple-600 hover:bg-purple-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {isTechUser
                    ? 'Soumettre pour Validation Responsable (Sans déstockage)'
                    : 'Confirmer la Réalisation & Auto-Reprogrammer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: DÉCLENCHEMENT BON DE TRAVAIL CORRECTIF SUITE À ANOMALIE */}
      {/* ========================================================================= */}
      {selectedTaskForBT && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div
            ref={btDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Déclencher un bon de travail correctif"
            tabIndex={-1}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full p-6 space-y-5 focus:outline-none"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-200 flex items-center justify-center text-amber-700">
                  <AlertTriangle className="w-5 h-5 text-amber-700" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    Déclencher un Bon de Travail (BT)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Anomalie sur {selectedTaskForBT.id_machine} • {selectedTaskForBT.composant}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTaskForBT(null)}
                aria-label="Fermer"
                className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmCorrective} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Description de l&apos;Anomalie :</label>
                <textarea
                  required
                  rows={4}
                  value={btData.description}
                  onChange={(e) => setBtData({ ...btData, description: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-amber-500 font-medium"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Niveau de Priorité :</label>
                <select
                  value={btData.priorite}
                  onChange={(e) => setBtData({ ...btData, priorite: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
                >
                  <option value="Urgente">Urgente (Arrêt Machine)</option>
                  <option value="Haute">Haute</option>
                  <option value="Normale">Normale</option>
                  <option value="Basse">Basse</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedTaskForBT(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-black bg-amber-600 hover:bg-amber-700 text-white rounded-xl shadow-xs"
                >
                  Créer le BT Correctif
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: IMPRESSION BON D'ORDRE DE TRAVAIL (OT) (Lazy-loaded)             */}
      {/* ========================================================================= */}
      {selectedTaskForPrint && (
        <Suspense fallback={null}>
          <PrintWorkOrderModal
            task={selectedTaskForPrint}
            onClose={() => setSelectedTaskForPrint(null)}
          />
        </Suspense>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: MODE RONDE — INSPECTION GROUPÉE SYSTÈME GÉNÉRAL (Lazy-loaded)    */}
      {/* ========================================================================= */}
      {showSystemGeneralRoundModal && (
        <Suspense fallback={null}>
          <SystemGeneralRoundModal
            isOpen={showSystemGeneralRoundModal}
            onClose={() => setShowSystemGeneralRoundModal(false)}
            tasks={scopedTasks}
            machines={machines}
            zones={zones}
            technicians={technicians}
            stockItems={availableInventory}
            isTechUser={isTechUser}
            defaultTechName={techDisplayName}
            onMarkTaskDone={onMarkTaskDone}
            onCreateCorrective={onCreateCorrective}
            showToast={showToast}
          />
        </Suspense>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: ÉDITION / RÉAFFECTATION D'UNE TÂCHE PRÉVENTIVE */}
      {/* ========================================================================= */}
      {selectedTaskForEdit && setSelectedTaskForEdit && handleConfirmEditTask && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div
            ref={editDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Modifier ou réaffecter la tâche préventive"
            tabIndex={-1}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-xl w-full p-6 space-y-5 my-8 focus:outline-none"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-700">
                  <Pencil className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    Modifier / Réaffecter la Tâche Préventive
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedTaskForEdit.id_machine} • {(selectedTaskForEdit as any).code || selectedTaskForEdit.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTaskForEdit(null)}
                aria-label="Fermer"
                className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editDraft.composant.trim()) return;
                handleConfirmEditTask(selectedTaskForEdit.id, {
                  composant: editDraft.composant.trim(),
                  action_code: editDraft.action_code,
                  frequence: editDraft.frequence,
                  duree_estimee: editDraft.duree_estimee.trim() || '20 min',
                  responsable: editDraft.responsable.trim() || 'Non assigné',
                  id_zone: editDraft.id_zone.trim(),
                  pdr_ref: editDraft.pdr_ref.trim(),
                  consigne: editDraft.consigne.trim(),
                  iso_activity_code: editDraft.iso_activity_code || undefined,
                  strategy_type: normalizeEn13306StrategyType(editDraft.strategy_type),
                  machine_condition: editDraft.machine_condition || undefined,
                  acceptance_criteria: editDraft.acceptance_criteria.trim() || undefined,
                  checklist_items: normalizePmChecklistItems(editDraft.checklist_items),
                });
              }}
              className="space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Organe / Composant :
                  </label>
                  <input
                    type="text"
                    required
                    value={editDraft.composant}
                    onChange={(e) => setEditDraft({ ...editDraft, composant: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-indigo-500 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Technicien Responsable (Actif) :
                  </label>
                  <select
                    value={editDraft.responsable}
                    onChange={(e) => setEditDraft({ ...editDraft, responsable: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-800"
                  >
                    <option value="">Non assigné</option>
                    {editDraft.responsable &&
                      !activeTechnicianNames.includes(editDraft.responsable) && (
                        <option value={editDraft.responsable}>{editDraft.responsable}</option>
                      )}
                    {activeTechnicianNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Action AFNOR :</label>
                  <select
                    value={editDraft.action_code}
                    onChange={(e) => setEditDraft({ ...editDraft, action_code: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
                  >
                    {(actions && actions.length > 0
                      ? actions
                      : [
                          { code: 'C', libelle: 'Contrôle' },
                          { code: 'N', libelle: 'Nettoyage' },
                          { code: 'G', libelle: 'Graissage' },
                          { code: 'V', libelle: 'Vidange' },
                        ]
                    ).map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.code} — {a.libelle || a.code}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Fréquence :</label>
                  <select
                    value={editDraft.frequence}
                    onChange={(e) => setEditDraft({ ...editDraft, frequence: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
                  >
                    <option value="Quotidien">Quotidien</option>
                    <option value="Hebdo">Hebdomadaire (Hebdo)</option>
                    <option value="Bimensuel">Bimensuel</option>
                    <option value="Mensuel">Mensuel</option>
                    <option value="Bimestriel">Bimestriel (2 Mois)</option>
                    <option value="Trimestriel">Trimestriel</option>
                    <option value="Semestriel">Semestriel</option>
                    <option value="Annuel">Annuel</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Durée estimée :</label>
                  <input
                    type="text"
                    value={editDraft.duree_estimee}
                    onChange={(e) => setEditDraft({ ...editDraft, duree_estimee: e.target.value })}
                    placeholder="Ex: 30 min"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Zone :</label>
                  <select
                    value={editDraft.id_zone}
                    onChange={(e) => setEditDraft({ ...editDraft, id_zone: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800"
                  >
                    <option value="">-- Zone actuelle --</option>
                    {editDraft.id_zone &&
                      !(zones || []).some((z) => String(z.id_zone || z.nom_zone || '') === editDraft.id_zone) && (
                        <option value={editDraft.id_zone}>{editDraft.id_zone}</option>
                      )}
                    {(zones || []).map((z, idx) => {
                      const zVal = String(z.id_zone || z.nom_zone || `Z-${idx}`);
                      return (
                        <option key={zVal} value={zVal}>
                          {zVal} {z.nom_zone && z.nom_zone !== zVal ? `— ${z.nom_zone}` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    PDR Requise (Stock Consommable) :
                  </label>
                  <select
                    value={editDraft.pdr_ref}
                    onChange={(e) => setEditDraft({ ...editDraft, pdr_ref: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-800"
                  >
                    <option value="">-- Aucune pièce imposée --</option>
                    {editDraft.pdr_ref &&
                      !(availableInventory || []).some(
                        (p) => String(p.reference || p.ref || '') === editDraft.pdr_ref
                      ) && <option value={editDraft.pdr_ref}>{editDraft.pdr_ref}</option>}
                    {(availableInventory || []).map((item, idx) => {
                      const refCode = String(item.reference || item.ref || '');
                      return (
                        <option key={`${refCode}-${idx}`} value={refCode}>
                          {refCode} — {item.designation}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {/* EN 13306 / ISO 14224 Standard Fields */}
              <div className="p-3.5 rounded-2xl bg-indigo-50/40 border border-indigo-200/70 space-y-3">
                <div className="text-[10.5px] font-black uppercase tracking-wider text-indigo-900">
                  Standard EN 13306 / ISO 14224 (Optionnel)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Activité ISO 14224</label>
                    <select
                      value={editDraft.iso_activity_code}
                      onChange={(e) => setEditDraft({ ...editDraft, iso_activity_code: e.target.value })}
                      className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-800"
                    >
                      <option value="">-- Non défini --</option>
                      {ISO_ACTIVITY_LIST.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} — {a.shortLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Stratégie EN 13306</label>
                    <select
                      value={editDraft.strategy_type}
                      onChange={(e) => setEditDraft({ ...editDraft, strategy_type: e.target.value })}
                      className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-800"
                    >
                      <option value="">-- Non défini --</option>
                      <option value="SYSTEMATIC">SYSTEMATIC (Systématique)</option>
                      <option value="CBM">CBM (Conditionnelle)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Condition Machine</label>
                    <select
                      value={editDraft.machine_condition}
                      onChange={(e) => setEditDraft({ ...editDraft, machine_condition: e.target.value })}
                      className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-800"
                    >
                      <option value="">-- Non défini --</option>
                      <option value="RUNNING">En marche (RUNNING)</option>
                      <option value="SHUTDOWN">Arrêt requis (SHUTDOWN)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Critère d&apos;acceptation (ex: I &lt;= 15 A · T &lt; 70°C) :
                  </label>
                  <input
                    type="text"
                    value={editDraft.acceptance_criteria}
                    onChange={(e) => setEditDraft({ ...editDraft, acceptance_criteria: e.target.value })}
                    placeholder="Ex: I <= 15 A | T < 70°C | Vib < 2.8 mm/s"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-slate-900"
                  />
                </div>
              </div>

              {/* Wave 2 Pillar 2A: Structured PM Checklist Editor */}
              <PmChecklistEditor
                items={editDraft.checklist_items}
                acceptanceCriteria={editDraft.acceptance_criteria}
                onChange={(nextItems) => setEditDraft({ ...editDraft, checklist_items: nextItems })}
              />

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Consignes &amp; Mode Opératoire :
                </label>
                <textarea
                  rows={3}
                  value={editDraft.consigne}
                  onChange={(e) => setEditDraft({ ...editDraft, consigne: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedTaskForEdit(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-black bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs cursor-pointer"
                >
                  Enregistrer les modifications
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
