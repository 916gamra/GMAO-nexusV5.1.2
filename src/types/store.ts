/**
 * TypeScript Type Definitions for GMAO Zustand Global Store
 * Enforces strict typing for domain slices, actions, and derived calculations.
 */

import type {
  IStockItem,
  IMachine,
  IMachineFamily,
  IMachineTemplate,
  IBlueprint,
  IGeneralSystemType,
  IMouvement,
  ISortieDemand,
  ISortieDemandItem,
  IZone,
  IOperation,
  ITechnician,
  IUserRecord,
  IType,
  IPartGroup,
  IPartType,
  IPartDesignation,
  ICompGroup,
  ICompFamily,
  ICompTemplate,
  IEntrepotComponent,
  IWarehouseItem,
  ValidationWorkflowStatus,
  PdrGroup,
  IsoActivityCode,
  En13306StrategyType,
  PreventiveMachineCondition,
} from './domain';
import type {
  PreventiveExecutionRecord,
  PreventiveExecutionSpareItem,
  PreventiveRequiredPdrItem,
} from './preventive';
import type { PmChecklistItem } from './preventiveChecklist';
import type { IMeterReading, MeterReadingSource, MeterUnit } from './meter';
import type { IReplenishmentOrder, ReplenishmentOrderStatus } from './replenishment';
import type { IAuditEvent } from './audit';
import type {
  AppendWorkOrderStreamInput,
  AppendWorkOrderStreamResult,
  WorkOrderStreamEntry,
} from './workOrderStream';
import type { PoReceiptUnblockResult } from '../domain/stock/poReceiptUnblockService';
import type { IWorkshopOrder, WorkshopOrderStatus, WorkshopOrderType } from '../domain/corrective/workshopOrderService';
import type {
  INeedRequest,
  NeedRequestStatus,
  NeedApproChannel,
  CreateNeedRequestInput,
} from '../domain/corrective/needRequestService';
import type {
  ILotoPermit,
  LotoStatus,
  LotoConsignPayload,
  LotoDeconsignPayload,
} from '../domain/corrective/lotoService';
import type {
  Iso14224CodeCategory,
  Iso14224CustomCodesStore,
  Iso14224SubsystemCode,
  CreateCustomIsoCodeInput,
  CreateCustomIsoCodeResult,
} from '../domain/corrective/iso14224FailureCatalog';
import type {
  IAssetSwapHistoryEntry,
  AtomicSwapOutgoingStatus,
} from './domain';
import type {
  AtelierNotePriority,
  IAtelierNote,
  IMachineDocument,
  IPlantLayout2DConfig,
  IShiftHandoverRecord,
  MachineDocumentCategory,
  ShiftSlot,
} from './operationalExcellence';
import type {
  ContractType,
  HabilitationCategory,
  IRegulatoryControl,
  IRegulatoryReserve,
  ISupplierContract,
  ITechnicianHabilitation,
  RegulatoryControlResult,
  RegulatoryControlType,
  RegulatoryReserveSeverity,
  SupplierCategory,
} from './complianceGovernance';

export interface AtomicComponentSwapInput {
  machineId: string;
  outgoingItemId: string;
  incomingItemId: string;
  outgoingNextStatus: AtomicSwapOutgoingStatus;
  functionalTag?: string;
  subsystemCode?: Iso14224SubsystemCode;
  reason?: string;
  actor?: string;
  actorId?: string;
  actorRole?: string;
  isSoloExpert?: boolean;
  dateIso?: string;
  fournisseurExterne?: string;
  natureTravail?: string;
}

export interface AtomicComponentSwapResult {
  ok: boolean;
  error?: string;
  functionalTag?: string;
  subsystemCode?: Iso14224SubsystemCode;
  installCounter?: number;
  outgoingItemId?: string;
  incomingItemId?: string;
  sortieCreatedCode?: string;
  inheritedPmTasksCount?: number;
}

export type StateUpdater<T> = T | ((prev: T) => T);

export interface MachineElement {
  id: string;
  id_element?: string;
  id_machine_registered?: string;
  element_type?: 'COMPONENT' | 'PART' | 'PDR' | string;
  ref_element?: string;
  ref?: string;
  code_element?: string;
  designation?: string;
  nom_element?: string;
  nature?: string;
  qte_montee?: number;
  unite?: string;
  criticalite?: string;
  duree_vie_estimee_heures?: number;
  heures_actuelles?: number;
  compteur_installation?: number;
  date_installation?: string;
  technicien?: string;
  statut?: string;
  emplacement_machine?: string;
  parent_component_key?: string;
  subsystem_code?: Iso14224SubsystemCode;
  functional_tag?: string;
  swap_history?: IAssetSwapHistoryEntry[];
  remarques?: string;
  _source?: string;
  [key: string]: unknown;
}

export interface PreventiveTaskItem {
  id: string | number;
  code?: string;
  code_tache?: string;
  machine_id?: string;
  id_machine?: string;
  id_machine_registered?: string;
  machine_nom?: string;
  id_zone?: string;
  zone?: string;
  composant?: string;
  id_composant?: string;
  nom_composant?: string;
  id_part?: string;
  nom_part?: string;
  pdr_ref?: string;
  pdr_requises?: PreventiveRequiredPdrItem[];
  titre?: string;
  description?: string;
  action_code?: string;
  periodicite?: string;
  frequence?: string;
  statut?: string;
  priorite?: string;
  responsable?: string;
  is_active?: boolean;
  date_echeance?: string;
  prochaine_echeance?: string;
  derniere_execution?: string;
  dernier_releve?: number;
  compteur_actuel?: number;
  compteur_seuil_intervalle?: number;
  compteur_prochain_declenchement?: number;
  compteur_unite?: MeterUnit | string;
  type_declencheur?: 'CALENDRIER' | 'COMPTEUR' | 'HYBRIDE' | string;
  // EN 13306 / ISO 14224 Preventive Task Card Standards & CompTemplate Inheritance (Wave 2 — optional)
  iso_activity_code?: IsoActivityCode;
  strategy_type?: En13306StrategyType;
  machine_condition?: PreventiveMachineCondition;
  acceptance_criteria?: string;
  checklist_items?: PmChecklistItem[];
  inherited_from_comp_template_id?: string;
  inherited_template_task_id?: string;
  inherited_component_id?: string;
  inheritance_key?: string;
  is_customized_override?: boolean;
  updated_at?: string;
  [key: string]: unknown;
}

export interface IPreventiveActionCatalogItem {
  id: string | number;
  code: string;
  ref?: string;
  libelle: string;
  description?: string;
  couleur?: string;
  icone?: string;
  duree_standard?: number | string;
  outils?: string[] | string;
  // EN 13306 defaults (Wave 2 — optional)
  iso_activity_code?: IsoActivityCode;
  strategy_type?: En13306StrategyType;
  machine_condition?: PreventiveMachineCondition;
  acceptance_criteria?: string;
  created_at?: string;
  [key: string]: unknown;
}

export interface CompTemplateMasterUpdateResult {
  ok: boolean;
  error?: string;
  templateId: string;
  affectedMachinesCount: number;
  matchedComponentsCount: number;
  createdCount: number;
  skippedExistingCount: number;
  protectedCustomizedCount: number;
  createdTaskIds: string[];
}

export interface CompTemplateMountInheritanceResult {
  ok: boolean;
  error?: string;
  componentId: string;
  templateId: string;
  machineCode: string;
  createdCount: number;
  skippedExistingCount: number;
  protectedCustomizedCount: number;
  createdTaskIds: string[];
}

export interface IPreventiveGuideCatalogItem {
  id: string | number;
  code: string;
  ref?: string;
  composant_nom: string;
  famille?: string;
  actions_liees?: string[];
  pieces_rechange?: Array<Record<string, unknown>>;
  fiches_actions?: Record<string, unknown> | Array<Record<string, unknown>>;
  consignes_securite?: string[] | string;
  criticite?: string;
  created_at?: string;
  [key: string]: unknown;
}

export interface IPreventivePlanCatalogItem {
  id?: string | number;
  id_plan?: string;
  code?: string;
  code_plan?: string;
  ref?: string;
  titre?: string;
  id_machine?: string;
  nom_machine?: string;
  machine_designation?: string;
  id_zone?: string;
  id_technicien?: string;
  technicien_responsable?: string;
  date_creation?: string;
  is_groupee?: boolean;
  semaine_cible?: string;
  description?: string;
  nb_taches?: number;
  created_at?: string;
  [key: string]: unknown;
}

export interface SortieExterneItem {
  id: string | number;
  code?: string;
  id_corrective?: string;
  id_machine_registered?: string;
  machine_designation?: string;
  designation_organe?: string;
  nature_travail?: string;
  type_probleme?: string;
  fournisseur_externe?: string;
  cout_bobinage?: number;
  cout_atelier?: number;
  statut?: string;
  etat?: string;
  date_sortie?: string;
  date_retour_prevue?: string;
  date_retour_reelle?: string;
  date_remontage?: string;
  technicien_sortie?: string;
  technicien_retour?: string;
  remarques?: string;
  [key: string]: unknown;
}

export interface SortieMountedPayload {
  date_montage?: string;
  id_machine_cible?: string;
  id_machine?: string;
  note?: string;
  technicien_montage?: string;
  [key: string]: unknown;
}

export interface CorrectivePdrConsumedItem {
  ref: string;
  designation?: string;
  quantite: number;
  unit?: string;
  prix_unitaire?: number;
  num_bon_saisi_par_tech?: string;
  [key: string]: unknown;
}

export interface CorrectiveTechnicalReportExtraRcaRow {
  id: string;
  component: string;
  observation: string;
  impact: string;
}

export interface ICorrectiveTechnicalReport {
  fields: Record<string, string>;
  extraRcaRows: CorrectiveTechnicalReportExtraRcaRow[];
  updatedAt: string;
  savedById?: string;
  savedByName?: string;
}

export interface CorrectiveInterventionItem {
  id?: string;
  num_bt?: string;
  code_machine?: string;
  id_machine?: string;
  id_machine_registered?: string;
  machine?: string;
  nom_machine?: string;
  zone?: string;
  id_zone?: string;
  id_composant?: string;
  id_part?: string;
  demandeur?: string;
  intervenant?: string;
  technicien_matricule?: string;
  anomalie?: string;
  panne?: string;
  type_panne?: string;
  priorite?: string;
  travail_a_faire?: string;
  action_realisee?: string;
  // ISO 14224 4-Axis Failure Coding (Wave 1 — strictly optional for legacy compatibility)
  subsystem_code?: Iso14224SubsystemCode;
  failure_mode_code?: string;
  failure_cause_code?: string;
  maintenance_action_code?: string;
  intervention_nature?: 'REPLACE' | 'ATELIER' | 'REPAIR' | 'CLEAN' | 'ADJUST' | 'INSPECT' | 'OTHER' | string;
  stock_effect?: string;
  statut?: string;
  status?: string;
  action_fermee?: 'OUI' | 'NON' | string;
  arret_machine?: 'OUI' | 'NON' | boolean | string;
  temps_arret?: string | number;
  temps_arret_minutes?: number;
  date?: string;
  demande_date?: string;
  date_demande?: string;
  demande_heure?: string;
  heure_demande?: string;
  date_debut?: string;
  heure_debut?: string;
  date_fin?: string;
  heure_fin?: string;
  date_fin_proposee?: string;
  heure_fin_proposee?: string;
  date_cloture?: string;
  temps_intervention?: string;
  temps_intervention_calc?: string;
  temps_intervention_propose?: string;
  temps_intervention_mins?: number;
  pdr_ref?: string;
  pdr_designation?: string;
  pdr_quantite?: number;
  pdr_utilisees?: CorrectivePdrConsumedItem[];
  pdr_proposees?: CorrectivePdrConsumedItem[];
  pieces_utilisees?: CorrectivePdrConsumedItem[];
  pieces_proposees?: CorrectivePdrConsumedItem[];
  pieces_claimed?: CorrectivePdrConsumedItem[];
  num_bon_saisi_par_tech?: string;
  marque?: string;
  etat_piece?: string;
  rapport_redige?: string;
  id_sortie_atelier?: string;
  code_sortie_atelier?: string;
  id_bon_atelier?: string;
  code_bon_atelier?: string;
  cout_pdr?: number;
  cout_atelier?: number;
  taux_horaire?: number;
  cout_main_oeuvre?: number;
  cout_arret_horaire?: number;
  cout_arret_production?: number;
  cout_total?: number;
  cout_total_tco?: number;
  cause_racine?: string;
  technical_report?: ICorrectiveTechnicalReport | null;
  nature_travail_atelier?: string;
  prestataire_atelier?: string;
  validation_status?: ValidationWorkflowStatus | string;
  previous_validation_status?: ValidationWorkflowStatus | string;
  previous_validation_note?: string;
  resubmitted_count?: number;
  submitted_by_id?: string;
  submitted_by_name?: string;
  submitted_at?: string;
  validated_by_id?: string;
  validated_by_name?: string;
  validated_at?: string;
  validation_note?: string;
  /** Phase 3 — Dual Attribution & HSE Override Governance (backward-compatible optional fields) */
  recorded_by_id?: string;
  recorded_by_name?: string;
  recorded_by_role?: string;
  executed_by_id?: string;
  executed_by_name?: string;
  co_executors?: Array<{ id: string; name: string; minutes?: number; sharePct?: number }>;
  entry_channel?: 'DIRECT_SELF' | 'COORDINATOR_PROXY' | 'MOBILE_FIELD' | 'IMPORT' | string;
  hse_override?: boolean;
  hse_override_reason?: string;
  hse_warning_codes?: string[];
  validated_with_edits?: boolean;
  stock_deducted?: boolean;
  emitted_movement_ids?: string[];
  requires_loto?: boolean;
  loto_status?: LotoStatus;
  loto?: ILotoPermit;
  /** Wave 1 — Interactive Work Order Stream (Chatter + WebP photo metadata, zero raw base64) */
  work_order_stream?: WorkOrderStreamEntry[];
  pdr_unblocked_at?: string;
  pdr_unblocked_by_po?: string;
  /** Matrice RCM (1..5) & traçabilité de surcharge manuelle de priorité */
  safety_impact?: number;
  production_impact?: number;
  failure_probability?: number;
  rcm_priority_override?: boolean;
  rcm_override_reason?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
}

export type CorrectiveIntervenantEntry =
  | string
  | {
      id?: string;
      nom: string;
      role?: string;
      specialite?: string;
      [key: string]: unknown;
    };

export interface CorrectiveKpiComputedSummary {
  totalInterventions: number;
  cloturesCount: number;
  enCoursCount: number;
  totalDowntimeMinutes: number;
  mttrMinutes: string;
  tauxResolution: number;
}

export interface CorrectiveParetoItem {
  name: string;
  count: number;
  percentage: number;
  cumulativePercentage: number;
}

export interface CorrectivePreventiveRecommendationItem {
  machine: string;
  code_machine: string;
  count: number;
  repetitionCount: number;
  anomalie: string;
  zone: string;
  suggestedIntervalDays: number;
  recommendedAction: string;
  recommendation: string;
}

export interface ValidationReviewDecisionPayload {
  decision?: 'APPROVED' | 'REJECTED' | 'NEEDS_CLARIFICATION' | string;
  code_bon_magasin?: string;
  mergeWithMovementId?: string | null;
  approvedItems?: ISortieDemandItem[];
  sparesUsed?: PreventiveExecutionSpareItem[];
  sparesProposed?: PreventiveExecutionSpareItem[];
  approvedSpares?: PreventiveExecutionSpareItem[];
  validation_note?: string;
  notes?: string;
  validated_by_id?: string;
  validated_by_name?: string;
  date_fin?: string;
  heure_fin?: string;
  temps_intervention?: string;
  temps_intervention_mins?: number;
  action_realisee?: string;
  intervention_nature?: string;
  skipStockDeduction?: boolean;
  [key: string]: unknown;
}

export interface MeterReadingRecordPayload {
  machineId: string;
  valeur: number;
  unite?: MeterUnit;
  date_releve?: string;
  releve_par?: string;
  source?: MeterReadingSource;
  commentaire?: string;
  allowMeterReset?: boolean;
  energy_reading_kwh?: number;
  energy_unit?: 'kWh' | 'L' | 'Nm3';
}

export interface BatchInventoryEntry {
  ref: string;
  countedQty: number;
}

export interface BatchInventoryAdjustmentDetail {
  ref: string;
  designation: string;
  before: number;
  counted: number;
  ecart: number;
  unitPrice: number;
  ecartValue: number;
  code_bon: string;
}

export interface BatchInventoryResult {
  success: boolean;
  reason?: string;
  adjustedCount: number;
  netEcartUnits: number;
  netEcartValueMad: number;
  adjustments: BatchInventoryAdjustmentDetail[];
  emittedMovements: IMouvement[];
}

export interface GmaoStoreState {
  // ==========================================
  // 1. Stock Slice
  // ==========================================
  pdrGroups: PdrGroup[];
  types: IType[];
  rawStock: IStockItem[];
  designations: IPartDesignation[];
  setPdrGroups: (groups: StateUpdater<PdrGroup[]>) => void;
  setTypes: (types: StateUpdater<IType[]>) => void;
  setRawStock: (rawStock: StateUpdater<IStockItem[]>) => void;
  setDesignations: (designations: StateUpdater<IPartDesignation[]>) => void;

  // ==========================================
  // 2. Machines & Topology Slice
  // ==========================================
  families: IMachineFamily[];
  templates: IMachineTemplate[];
  blueprints: IBlueprint[];
  machines: IMachine[];
  generalSystemTypes: IGeneralSystemType[];
  zones: IZone[];
  machineElementsLedger: MachineElement[];
  setFamilies: (families: StateUpdater<IMachineFamily[]>) => void;
  setTemplates: (templates: StateUpdater<IMachineTemplate[]>) => void;
  setBlueprints: (blueprints: StateUpdater<IBlueprint[]>) => void;
  setMachines: (machines: StateUpdater<IMachine[]>) => void;
  setGeneralSystemTypes: (types: StateUpdater<IGeneralSystemType[]>) => void;
  handleAddGeneralSystemType: (payload: { name: string; code?: string; id?: string }) => IGeneralSystemType | null;
  handleUpdateGeneralSystemType: (
    id: string,
    payload: { code: string; name: string }
  ) => { ok: boolean; error?: string; updated?: IGeneralSystemType };
  handleDeleteGeneralSystemType: (
    id: string
  ) => { ok: boolean; error?: string; linkedCount?: number };
  handleToggleGeneralSystemType: (id: string, isActive?: boolean) => void;
  setZones: (zones: StateUpdater<IZone[]>) => void;
  setMachineElementsLedger: (ledger: StateUpdater<MachineElement[]>) => void;
  addMachineElement: (element: Partial<MachineElement>) => void;
  updateMachineElement: (id: string, updates: Partial<MachineElement>) => void;
  upsertMachineElementsBatch: (
    elements: Partial<MachineElement>[],
    options?: { sourceLabel?: string }
  ) => { addedCount: number; updatedCount: number; skippedSystemCount: number };
  updateMachineElementsBatch: (
    updatesList: Array<{ id: string; updates: Partial<MachineElement> }>,
    options?: { sourceLabel?: string }
  ) => { updatedCount: number };
  deleteMachineElement: (id: string) => void;
  duplicateBOMToTwins: (sourceMachineId: string, targetMachineIds: string[]) => number;
  handleExecuteAtomicComponentSwap: (
    input: AtomicComponentSwapInput
  ) => AtomicComponentSwapResult;
  isValidMachineFamilies: (arr: IMachineFamily[]) => boolean;
  isValidMachineTemplates: (arr: IMachineTemplate[]) => boolean;

  // ==========================================
  // 3. Warehouse / Entrepôt Slice
  // ==========================================
  warehouseItems: IWarehouseItem[];
  entrepotComponents: IEntrepotComponent[];
  compGroups: ICompGroup[];
  compFamilies: ICompFamily[];
  compTemplates: ICompTemplate[];
  partGroups: IPartGroup[];
  partTypes: IPartType[];
  partDesignations: IPartDesignation[];
  setWarehouseItems: (items: StateUpdater<IWarehouseItem[]>) => void;
  setEntrepotComponents: (comps: StateUpdater<IEntrepotComponent[]>) => void;
  setCompGroups: (groups: StateUpdater<ICompGroup[]>) => void;
  setCompFamilies: (families: StateUpdater<ICompFamily[]>) => void;
  setCompTemplates: (templates: StateUpdater<ICompTemplate[]>) => void;
  setPartGroups: (groups: StateUpdater<IPartGroup[]>) => void;
  setPartTypes: (types: StateUpdater<IPartType[]>) => void;
  setPartDesignations: (designations: StateUpdater<IPartDesignation[]>) => void;

  // ==========================================
  // 4. Personnel & Users Slice
  // ==========================================
  users: IUserRecord[];
  technicians: ITechnician[];
  operations: IOperation[];
  setUsers: (users: StateUpdater<IUserRecord[]>) => void;
  setTechnicians: (techs: StateUpdater<ITechnician[]>) => void;
  setOperations: (ops: StateUpdater<IOperation[]>) => void;

  // ==========================================
  // 5. Movements Slice & V3/V4 Sortie Demands
  // ==========================================
  mouvements: IMouvement[];
  setMouvements: (movements: StateUpdater<IMouvement[]>) => void;
  sortieDemands: ISortieDemand[];
  setSortieDemands: (demands: StateUpdater<ISortieDemand[]>) => void;
  handleSubmitSortieDemand: (demandPayload: Partial<ISortieDemand> & Record<string, unknown>) => ISortieDemand | null;
  handleReviewSortieDemandValidation: (
    demandId: string,
    decisionData?: ValidationReviewDecisionPayload,
    onAddMouvement?: ((mvt: IMouvement) => void) | null
  ) => ISortieDemand | null;
  handleBatchPhysicalInventory: (payload: {
    entries: BatchInventoryEntry[];
    reason: string;
    actorRole?: string;
    actorId?: string;
    actorName?: string;
  }) => BatchInventoryResult;
  handleApplyMrpReorderPoints: (payload: {
    updates: Array<{ ref: string; nextSeuilMin: number }>;
    reason?: string;
    actorRole?: string;
    actorId?: string;
    actorName?: string;
  }) => {
    success: boolean;
    updatedCount: number;
    reason?: string;
  };

  // ==========================================
  // 5b. Replenishment & Purchase Orders Slice (المحور 4)
  // ==========================================
  replenishmentOrders: IReplenishmentOrder[];
  setReplenishmentOrders: (orders: StateUpdater<IReplenishmentOrder[]>) => void;
  handleCreateReplenishmentOrder: (orderData: Partial<IReplenishmentOrder>) => Promise<IReplenishmentOrder>;
  handleUpdateReplenishmentOrderStatus: (
    orderId: string,
    status: ReplenishmentOrderStatus,
    metadata?: Record<string, unknown>
  ) => Promise<void>;
  handleReceiveReplenishmentOrder: (
    orderId: string,
    receivedItems: {
      ref: string;
      quantite_recue: number;
      prix_unitaire_reel?: number;
      lot_number?: string;
      date_peremption?: string;
      emplacement_reception?: string;
    }[],
    numBonReception?: string,
    recepteur?: string,
    actorRole?: string
  ) => Promise<PoReceiptUnblockResult | void>;

  // ==========================================
  // 6. Preventive Maintenance Slice
  // ==========================================
  preventiveTasks: PreventiveTaskItem[];
  preventiveActions: IPreventiveActionCatalogItem[];
  preventiveGuides: IPreventiveGuideCatalogItem[];
  preventivePlans: IPreventivePlanCatalogItem[];
  preventiveExecutions: PreventiveExecutionRecord[];
  meterReadings: IMeterReading[];
  setPreventiveTasks: (tasks: StateUpdater<PreventiveTaskItem[]>) => void;
  setPreventiveActions: (actions: StateUpdater<IPreventiveActionCatalogItem[]>) => void;
  setPreventiveGuides: (guides: StateUpdater<IPreventiveGuideCatalogItem[]>) => void;
  setPreventivePlans: (plans: StateUpdater<IPreventivePlanCatalogItem[]>) => void;
  setPreventiveExecutions: (executions: StateUpdater<PreventiveExecutionRecord[]>) => void;
  setMeterReadings: (readings: StateUpdater<IMeterReading[]>) => void;
  handleRecordMeterReading: (payload: MeterReadingRecordPayload) => IMeterReading | null;
  handleBatchRecordMeterReadings: (readingsPayload: MeterReadingRecordPayload[]) => IMeterReading[];
  handleUpdateTask: (id: string | number, updates: Partial<PreventiveTaskItem> & Record<string, unknown>) => void;
  handleDeleteTask: (id: string | number) => void;
  handleUpdateTaskCounter: (id: string | number, newCounterValue: number | string) => void;
  handleMarkTaskDone: (
    id: string | number,
    validationData?: Record<string, unknown>
  ) => PreventiveExecutionRecord | null | void;
  handleReviewPreventiveExecutionValidation: (
    executionId: string,
    decisionData?: ValidationReviewDecisionPayload,
    onAddMouvement?: ((mvt: IMouvement) => void) | null
  ) => PreventiveExecutionRecord | null;
  handleDeletePreventiveExecution: (id: string) => void;
  handleCreatePlanWithTasks: (
    planData: Partial<IPreventivePlanCatalogItem> & Record<string, unknown>,
    taskItems: Array<Partial<PreventiveTaskItem> & Record<string, unknown>>
  ) => { plan: IPreventivePlanCatalogItem; tasks: PreventiveTaskItem[] };
  handlePropagateCompTemplatePmTasks: (
    templateId: string,
    options?: { actorRole?: string }
  ) => CompTemplateMasterUpdateResult;
  handleInheritPmTasksForMountedComponent: (
    warehouseItem: Partial<IWarehouseItem> & Record<string, unknown>,
    options?: { actorRole?: string; actorName?: string; source?: string }
  ) => CompTemplateMountInheritanceResult;
  handleAddAction: (
    actionData: Partial<IPreventiveActionCatalogItem> & Record<string, unknown>
  ) => IPreventiveActionCatalogItem[];
  handleUpdateAction: (
    id: string | number,
    actionData: Partial<IPreventiveActionCatalogItem> & Record<string, unknown>
  ) => IPreventiveActionCatalogItem[];
  handleDeleteAction: (id: string | number) => IPreventiveActionCatalogItem[];
  handleAddGuide: (
    guideData: Partial<IPreventiveGuideCatalogItem> & Record<string, unknown>
  ) => IPreventiveGuideCatalogItem[];
  handleUpdateGuide: (
    id: string | number,
    guideData: Partial<IPreventiveGuideCatalogItem> & Record<string, unknown>
  ) => IPreventiveGuideCatalogItem[];
  handleDeleteGuide: (id: string | number) => IPreventiveGuideCatalogItem[];
  handleResetPreventiveToBaseline: (
    ctx?: Record<string, unknown>
  ) => Promise<{ cancelled: boolean; restoredCount?: number; orphanCountAfter?: number }>;
  handleClearPreventiveForRealFactory: (
    ctx?: Record<string, unknown>
  ) => Promise<{ cancelled: boolean; clearedCount?: number }>;

  // ==========================================
  // 7. Sorties Externe Slice
  // ==========================================
  sortiesExterne: SortieExterneItem[];
  setSortiesExterne: (sorties: StateUpdater<SortieExterneItem[]>) => void;
  handleAddSortieExterne: (sortieData: Partial<SortieExterneItem> & Record<string, unknown>) => SortieExterneItem;
  handleUpdateSortieExterne: (
    id: string | number,
    sortieData: Partial<SortieExterneItem> & Record<string, unknown>
  ) => SortieExterneItem | null;
  handleDeleteSortieExterne: (id: string | number) => void;
  handleMarkSortieReturned: (
    id: string | number,
    returnData?: number | Record<string, unknown>
  ) => SortieExterneItem | null;
  handleMarkSortieMounted: (
    id: string | number,
    mountData: SortieMountedPayload
  ) => SortieExterneItem | null;
  handleClearSortiesForRealFactory: () => Promise<{ cancelled: boolean; clearedCount?: number }>;
  handleResetSortiesToBaseline: () => { cancelled: boolean; count: number };

  // ==========================================
  // 8. Corrective Nexus Slice
  // ==========================================
  correctiveInterventions: CorrectiveInterventionItem[];
  setCorrectiveInterventions: (interventions: StateUpdater<CorrectiveInterventionItem[]>) => void;
  correctiveActionsByPanne: Record<string, string[]>;
  setCorrectiveActionsByPanne: (actions: StateUpdater<Record<string, string[]>>) => void;
  correctivePanneCategories: Record<string, string[]>;
  setCorrectivePanneCategories: (categories: StateUpdater<Record<string, string[]>>) => void;
  correctiveTravauxAFaire: string[];
  setCorrectiveTravauxAFaire: (travaux: StateUpdater<string[]>) => void;
  correctiveIntervenants: CorrectiveIntervenantEntry[];
  setCorrectiveIntervenants: (intervenants: StateUpdater<CorrectiveIntervenantEntry[]>) => void;
  iso14224CustomCodes: Iso14224CustomCodesStore;
  setIso14224CustomCodes: (codes: StateUpdater<Iso14224CustomCodesStore>) => void;
  handleAddIso14224CustomCode: (input: CreateCustomIsoCodeInput) => CreateCustomIsoCodeResult;
  handleDeleteIso14224CustomCode: (
    category: Iso14224CodeCategory,
    code: string,
    actorRole?: string
  ) => boolean;
  activeLiveInterventionId: string | number | null;
  setActiveLiveInterventionId: (id: string | number | null) => void;
  handleGetCorrectiveActionsForPanne: (anomalie: string) => string[];
  handleAddCorrectiveActionForPanne: (panneKey: string, actionText: string) => void;
  handleUpdateCorrectiveActionForPanne: (panneKey: string, actionIndex: number, newActionText: string) => void;
  handleDeleteCorrectiveActionForPanne: (panneKey: string, actionIndex: number) => void;
  handleAddPanne: (category: string, panneCode: string) => void;
  handleUpdatePanne: (category: string, oldCode: string, newCode: string) => void;
  handleDeletePanne: (category: string, panneCode: string) => void;
  handleAddTravail: (travailText: string) => void;
  handleUpdateTravail: (oldText: string, newText: string) => void;
  handleDeleteTravail: (travailText: string) => void;
  handleResetCorrectiveActions: () => Promise<void>;
  handleForceSyncCorrectiveSeed: () => Promise<{
    interventionsCount: number;
    pannesCount?: number | unknown;
    categoriesCount?: number;
    travauxCount?: number;
    actionsCount?: number;
    intervenantsCount?: number;
  }>;
  handleAddDemandeIntervention: (
    data: Partial<CorrectiveInterventionItem> & Record<string, unknown>
  ) => CorrectiveInterventionItem;
  handleConvertToBt: (
    id: string | number,
    btDetails?: Record<string, unknown>
  ) => CorrectiveInterventionItem | null;
  handleStartLiveIntervention: (id: string | number) => void;
  handleSubmitInterventionForValidation: (
    id: string | number,
    submissionData?: Partial<CorrectiveInterventionItem> & Record<string, unknown>
  ) => CorrectiveInterventionItem | null;
  handleReviewInterventionValidation: (
    id: string | number,
    decisionData?: ValidationReviewDecisionPayload,
    onAddMouvement?: ((mvt: IMouvement) => void) | null
  ) => CorrectiveInterventionItem | null;
  handleClotureIntervention: (
    id: string | number,
    clotureData?: Partial<CorrectiveInterventionItem> & Record<string, unknown>,
    onAddMouvement?: ((mvt: IMouvement) => void) | null
  ) => CorrectiveInterventionItem | null;
  handleUpdateCorrectiveIntervention: (
    id: string | number,
    patch?: Partial<CorrectiveInterventionItem> & Record<string, unknown>
  ) => boolean;
  handleDeleteCorrectiveIntervention: (id: string | number) => boolean;
  handleBulkImportCorrective: (importedItems: CorrectiveInterventionItem[]) => void;
  handleResetCorrectiveToSeed: (
    ctx?: Record<string, unknown>
  ) => Promise<{ cancelled: boolean; restoredCount?: number; orphanCountAfter?: number }>;
  handleConsignInterventionLoto: (
    id: string | number,
    payload: Partial<LotoConsignPayload> & { actorRole?: string }
  ) => { valid: boolean; reason?: string; intervention?: CorrectiveInterventionItem };
  handleDeconsignInterventionLoto: (
    id: string | number,
    payload?: Partial<LotoDeconsignPayload> & { actorRole?: string }
  ) => { valid: boolean; reason?: string; intervention?: CorrectiveInterventionItem };
  handleSaveInterventionReport: (
    id: string | number,
    report: ICorrectiveTechnicalReport | null,
    context?: { actorRole?: string; actorId?: string; actorName?: string }
  ) => { valid: boolean; reason?: string; intervention?: CorrectiveInterventionItem };
  handleAppendWorkOrderStreamEntry: (
    id: string | number,
    input: AppendWorkOrderStreamInput
  ) => AppendWorkOrderStreamResult;
  handleEscalateCorrectiveSla: (
    id: string | number,
    payload?: {
      reason?: string;
      actorRole?: string;
      actorId?: string;
      actorName?: string;
    }
  ) => {
    valid: boolean;
    reason?: string;
    intervention?: CorrectiveInterventionItem;
  };

  // ==========================================
  // 8b. Mechanical Workshop Orders (COR-ATELIER-P0)
  // ==========================================
  workshopOrders: IWorkshopOrder[];
  setWorkshopOrders: (orders: StateUpdater<IWorkshopOrder[]>) => void;
  handleCreateWorkshopOrder: (
    payload: Partial<IWorkshopOrder> & { id_machine: string; description_travaux: string }
  ) => IWorkshopOrder | null;
  handleTransitionWorkshopOrderStatus: (
    orderId: string,
    nextStatus: WorkshopOrderStatus,
    observation?: string,
    costDetails?: { heures_atelier?: number; cout_atelier?: number }
  ) => { valid: boolean; reason?: string; order?: IWorkshopOrder };

  // ==========================================
  // 8c. Need Requests & Field Handoff (COR-HANDOFF-P0)
  // ==========================================
  needRequests: INeedRequest[];
  setNeedRequests: (requests: StateUpdater<INeedRequest[]>) => void;
  handleCreateNeedRequest: (payload: CreateNeedRequestInput) => INeedRequest | null;
  handleReviewNeedRequest: (
    needId: string,
    decisionPayload: {
      decision:
        | 'APPROVISIONNEMENT'
        | 'REVUE_SUPERVISEUR'
        | 'CLARIFICATION'
        | 'REJETE'
        | 'ANNULE';
      canal_appro?: NeedApproChannel | null;
      notes_superviseur?: string;
      motif_rejet?: string;
      workshopOrderType?: WorkshopOrderType;
      id_sortie_demand?: string | null;
      actorRole?: string;
      actorId?: string;
      actorName?: string;
    }
  ) => {
    valid: boolean;
    reason?: string;
    needRequest?: INeedRequest;
    workshopOrder?: IWorkshopOrder | null;
  };
  handleTransitionNeedRequestStatus: (
    needId: string,
    nextStatus: NeedRequestStatus,
    context?: {
      observation_pose_essai?: string;
      notes_superviseur?: string;
      motif_rejet?: string;
      actorRole?: string;
      isTechnician?: boolean;
      actorId?: string;
      actorName?: string;
    }
  ) => { valid: boolean; reason?: string; needRequest?: INeedRequest };
  handleFastTrackNeedRequest: (
    needId: string,
    options?: {
      notes_superviseur?: string;
      closeFieldImmediately?: boolean;
      actorRole?: string;
      isTechnician?: boolean;
      actorId?: string;
      actorName?: string;
    }
  ) => { valid: boolean; reason?: string; needRequest?: INeedRequest };

  // Derived Corrective KPIs
  correctiveKpis: () => CorrectiveKpiComputedSummary;
  correctiveParetoAnomalies: () => CorrectiveParetoItem[];
  correctiveParetoMachines: () => CorrectiveParetoItem[];
  correctiveParetoTypes: () => CorrectiveParetoItem[];
  correctivePreventiveRecommendations: () => CorrectivePreventiveRecommendationItem[];

  // ==========================================
  // 9. Derived State Getters (Zero unnecessary re-renders)
  // ==========================================
  stockItems: () => IStockItem[];
  effectiveDesignations: () => IPartDesignation[];

  // ==========================================
  // 10. Global Data Operations
  // ==========================================
  handleLoadDemoData: () => unknown;
  handleClearAllForRealFactory: () => unknown;
  handleLoadDemoSection: (sectionId: string) => unknown;
  handleClearDemoSection: (sectionId: string) => unknown;

  // ==========================================
  // 11. Multi-Tab State Synchronization
  // ==========================================
  applyRemoteStateUpdate: (remoteState: Record<string, unknown>) => void;

  // ==========================================
  // 12. Append-Only Enterprise Audit Ledger (AUDIT-LEDGER-P0)
  // ==========================================
  auditEvents: ReadonlyArray<IAuditEvent>;
  setAuditEvents?: (events: StateUpdater<IAuditEvent[]>) => void;
  appendAuditEvent: (
    payload: Omit<IAuditEvent, 'id' | 'ts' | 'actorId' | 'actorName' | 'actorRole'> &
      Partial<Pick<IAuditEvent, 'id' | 'ts' | 'actorId' | 'actorName' | 'actorRole'>>
  ) => IAuditEvent;

  // ==========================================
  // 13. Operational Excellence Batch 1 (Atelier Notes, Shift Handover, Plan 2D, Machine Docs)
  // ==========================================
  atelierNotes: IAtelierNote[];
  setAtelierNotes: (notes: StateUpdater<IAtelierNote[]>) => void;
  handleAddAtelierNote: (input: {
    title: string;
    description?: string;
    priority: AtelierNotePriority;
    machineCode?: string;
    zoneId?: string;
    assignee?: string;
    dueDate?: string;
  }) => IAtelierNote | null;
  handleUpdateAtelierNote: (
    noteId: string,
    patch: Partial<
      Pick<
        IAtelierNote,
        'title' | 'description' | 'priority' | 'status' | 'machineCode' | 'zoneId' | 'assignee' | 'dueDate' | 'convertedTo'
      >
    >
  ) => IAtelierNote | null;
  handleDeleteAtelierNote: (noteId: string) => boolean;
  handleMarkAtelierNoteConverted: (
    noteId: string,
    type: 'DI' | 'PM',
    refId: string
  ) => IAtelierNote | null;

  shiftHandovers: IShiftHandoverRecord[];
  setShiftHandovers: (records: StateUpdater<IShiftHandoverRecord[]>) => void;
  handleAddShiftHandover: (input: {
    dateYmd: string;
    shift: ShiftSlot;
    incomingSupervisor?: string;
    stoppedMachines?: string[];
    openUrgentNotesCount?: number;
    safetyLotoNotes?: string;
    handoverNotes: string;
  }) => IShiftHandoverRecord | null;
  handleAcknowledgeShiftHandover: (handoverId: string) => IShiftHandoverRecord | null;

  plantLayout2D: IPlantLayout2DConfig;
  setPlantLayout2D: (config: StateUpdater<IPlantLayout2DConfig>) => void;
  handleSaveMachinePlantPosition: (
    machineCode: string,
    xPct: number,
    yPct: number,
    zoneId?: string
  ) => void;
  handleResetPlantLayout2D: () => void;

  machineDocuments: IMachineDocument[];
  setMachineDocuments: (docs: StateUpdater<IMachineDocument[]>) => void;
  handleAddMachineDocument: (input: {
    machineCode: string;
    title?: string;
    category: MachineDocumentCategory;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    dataUrl: string;
    notes?: string;
  }) => { ok: boolean; error?: string; document?: IMachineDocument };
  handleDeleteMachineDocument: (docId: string) => boolean;

  // ==========================================
  // 14. Industrial Compliance & Governance Batch 2
  // ==========================================
  regulatoryControls: IRegulatoryControl[];
  setRegulatoryControls: (controls: StateUpdater<IRegulatoryControl[]>) => void;
  handleAddRegulatoryControl: (input: {
    title: string;
    controlType: RegulatoryControlType;
    machineCode: string;
    machineName?: string;
    zoneId?: string;
    organism: string;
    certificateNumber?: string;
    periodicityMonths: number;
    lastControlDate: string;
    nextDueDate?: string;
    result: RegulatoryControlResult;
    initialReserveDescription?: string;
    initialReserveSeverity?: RegulatoryReserveSeverity;
    cost?: number;
    notes?: string;
  }) => IRegulatoryControl | null;
  handleUpdateRegulatoryControl: (
    controlId: string,
    patch: Partial<
      Pick<
        IRegulatoryControl,
        | 'title'
        | 'controlType'
        | 'organism'
        | 'certificateNumber'
        | 'periodicityMonths'
        | 'lastControlDate'
        | 'nextDueDate'
        | 'result'
        | 'cost'
        | 'notes'
      >
    >
  ) => IRegulatoryControl | null;
  handleDeleteRegulatoryControl: (controlId: string) => boolean;
  handleAddRegulatoryReserve: (
    controlId: string,
    input: { description: string; severity: RegulatoryReserveSeverity; dueDate?: string }
  ) => IRegulatoryReserve | null;
  handleLiftRegulatoryReserve: (
    controlId: string,
    reserveId: string,
    liftNote?: string
  ) => IRegulatoryControl | null;
  handleLinkRegulatoryReserveToDI: (
    controlId: string,
    reserveId: string,
    diRef: string
  ) => IRegulatoryControl | null;

  supplierContracts: ISupplierContract[];
  setSupplierContracts: (contracts: StateUpdater<ISupplierContract[]>) => void;
  handleAddSupplierContract: (input: {
    supplierName: string;
    category: SupplierCategory;
    contractType: ContractType;
    contractNumber?: string;
    contactName?: string;
    contactPhone?: string;
    contactEmail?: string;
    startDate: string;
    endDate: string;
    slaResponseHours: number;
    slaResolutionHours: number;
    annualCost?: number;
    coveredMachineCodes?: string[];
    notes?: string;
  }) => ISupplierContract | null;
  handleToggleSupplierContractActive: (contractId: string) => ISupplierContract | null;
  handleDeleteSupplierContract: (contractId: string) => boolean;

  technicianHabilitations: ITechnicianHabilitation[];
  setTechnicianHabilitations: (habs: StateUpdater<ITechnicianHabilitation[]>) => void;
  handleAddTechnicianHabilitation: (input: {
    technicianId: string;
    technicianName?: string;
    category: HabilitationCategory;
    code: string;
    label: string;
    organism?: string;
    issuedDate: string;
    expiryDate: string;
    certificateNumber?: string;
    notes?: string;
  }) => ITechnicianHabilitation | null;
  handleDeleteTechnicianHabilitation: (habilitationId: string) => boolean;

  handleUpdateMachineWarranty: (
    machineCode: string,
    payload: {
      date_fin_garantie?: string | null;
      fournisseur_garantie?: string | null;
      duree_garantie_mois?: number | null;
    }
  ) => boolean;

  [key: string]: unknown;
}

/**
 * Optional store setter subset passed to `DataGateway` lifecycle operations (`initRealStock`,
 * `loadDemoData`, `clearAllForRealFactory`, `loadDemoSection`, `clearDemoSection`).
 * Setters take concrete `T[]` values (never updater functions); by parameter contravariance,
 * both full Zustand `StateUpdater<T[]>` setters and narrow unit-test stubs satisfy this contract.
 */
export interface GmaoStoreSetters {
  setPdrGroups?: (groups: PdrGroup[]) => void;
  setRawStock?: (stock: IStockItem[]) => void;
  setTypes?: (types: IType[]) => void;
  setDesignations?: (designations: IPartDesignation[]) => void;
  setMachines?: (machines: IMachine[]) => void;
  setGeneralSystemTypes?: (types: IGeneralSystemType[]) => void;
  setFamilies?: (families: IMachineFamily[]) => void;
  setTemplates?: (templates: IMachineTemplate[]) => void;
  setBlueprints?: (blueprints: IBlueprint[]) => void;
  setZones?: (zones: IZone[]) => void;
  setMachineElementsLedger?: (ledger: MachineElement[]) => void;
  setWarehouseItems?: (items: IWarehouseItem[]) => void;
  setEntrepotComponents?: (comps: IEntrepotComponent[]) => void;
  setCompGroups?: (groups: ICompGroup[]) => void;
  setCompFamilies?: (families: ICompFamily[]) => void;
  setCompTemplates?: (templates: ICompTemplate[]) => void;
  setPartGroups?: (groups: IPartGroup[]) => void;
  setPartTypes?: (types: IPartType[]) => void;
  setPartDesignations?: (designations: IPartDesignation[]) => void;
  setUsers?: (users: IUserRecord[]) => void;
  setTechnicians?: (techs: ITechnician[]) => void;
  setOperations?: (ops: IOperation[]) => void;
  setMouvements?: (movements: IMouvement[]) => void;
  setSortieDemands?: (demands: ISortieDemand[]) => void;
  setReplenishmentOrders?: (orders: IReplenishmentOrder[]) => void;
  setSortiesExterne?: (sorties: SortieExterneItem[]) => void;
  setPreventiveTasks?: (tasks: PreventiveTaskItem[]) => void;
  setPreventiveActions?: (actions: IPreventiveActionCatalogItem[]) => void;
  setPreventiveGuides?: (guides: IPreventiveGuideCatalogItem[]) => void;
  setPreventivePlans?: (plans: IPreventivePlanCatalogItem[]) => void;
  setPreventiveExecutions?: (executions: PreventiveExecutionRecord[]) => void;
  setMeterReadings?: (readings: IMeterReading[]) => void;
  setAuditEvents?: (events: IAuditEvent[]) => void;
  setCorrectiveInterventions?: (interventions: CorrectiveInterventionItem[]) => void;
  setCorrectiveActionsByPanne?: (actions: Record<string, string[]>) => void;
  setCorrectivePanneCategories?: (categories: Record<string, string[]>) => void;
  setCorrectiveTravauxAFaire?: (travaux: string[]) => void;
  setCorrectiveIntervenants?: (intervenants: CorrectiveIntervenantEntry[]) => void;
  setIso14224CustomCodes?: (codes: Iso14224CustomCodesStore) => void;
  setWorkshopOrders?: (orders: IWorkshopOrder[]) => void;
  setNeedRequests?: (requests: INeedRequest[]) => void;
  setAtelierNotes?: (notes: IAtelierNote[]) => void;
  setShiftHandovers?: (records: IShiftHandoverRecord[]) => void;
  setPlantLayout2D?: (config: IPlantLayout2DConfig) => void;
  setMachineDocuments?: (docs: IMachineDocument[]) => void;
  setRegulatoryControls?: (controls: IRegulatoryControl[]) => void;
  setSupplierContracts?: (contracts: ISupplierContract[]) => void;
  setTechnicianHabilitations?: (habs: ITechnicianHabilitation[]) => void;
  applyRemoteStateUpdate?: (remoteState: Record<string, unknown>) => void;
  [key: string]: unknown;
}
