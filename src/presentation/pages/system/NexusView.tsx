import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import AnimatedPage from '../../components/common/AnimatedPage';
import {
  GitBranch, Wrench, Boxes, Plus, Trash2, Edit2, Copy, AlertTriangle, CheckCircle2,
  Search, FileSpreadsheet, Zap, MapPin, Cpu, ShieldAlert, Sparkles, Package,
  RefreshCw, History, ExternalLink, Layers, UserCheck, Upload, Download, CalendarPlus, GitCompare,
  Table2, FolderTree, ArrowLeftRight, Tag,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { confirmAction } from '../../../utils/confirmAction';
import { filterActiveMachines, filterProductionMachines, isSystemGeneralMachine } from '../../../utils/activeMachines';
import {
  buildConsumablePdrInventory,
  buildUnifiedMachineNexusElements,
  buildLedgerEntriesFromBlueprint,
  matchesExactOrBoundaryToken,
  calculateElementWearHours,
  resolveInstallationCounter,
  discoverUnregisteredMachinePdrs,
  countWorkshopMountedElements,
  resolveNexusWorkspaceProjection,
  resolveDefaultMachineTechnician,
  countCriticalUncoveredElements,
  collectMachinePreventiveRefs,
  computeFleetHealthRadar,
  buildBlueprintPromotionPatch,
  buildNexusHierarchyTree,
  buildNexusSubsystemTree,
} from '../../../core/domain';
import { useAuth } from '../../../context/AuthContext';
import { useTranslation } from '../../../i18n/I18nContext';
import { useWorkspaceProfile } from '../../../core/workspace/workspaceProfile';
import { AuthorizationService } from '../../../core/security/AuthorizationService';
import { isTechnicianRole } from '../../../core/security/technicianScope';
import {
  NexusModals,
  downloadNexusTemplateExcel,
  exportNexusBomExcel,
  type NexusElementFormData,
} from './components/NexusModals';
import { AssetSwapModal } from './components/AssetSwapModal';
import { NexusFleetRadar } from './components/NexusFleetRadar';
import { NexusTreeView } from './components/NexusTreeView';
import { DataGateway } from '../../../application/DataGateway';
import { storageService } from '../../../utils/storageService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { useGmaoStore } from '../../../store/useGmaoStore';
import { canExecuteAtomicComponentSwap } from '../../../application/services/warehouse/AssetSwapService';
import {
  normalizeIso14224Subsystem,
  type Iso14224SubsystemCode,
} from '../../../domain/corrective/iso14224FailureCatalog';
import type {
  IBlueprint, ICompTemplate, IMachine, IMachineFamily, IMachineTemplate,
  IMouvement, IPartDesignation, IPartType, IStockItem, ITechnician, IWarehouseItem, IZone,
} from '../../../types/domain';
import type { IMeterReading } from '../../../types/meter';
import type {
  AtomicComponentSwapInput,
  AtomicComponentSwapResult,
  CorrectiveInterventionItem,
  MachineElement,
  PreventiveTaskItem,
} from '../../../types/store';

export { calculateElementWearHours };

export interface NexusViewProps {
  machines?: IMachine[];
  zones?: IZone[];
  families?: IMachineFamily[];
  _templates?: IMachineTemplate[];
  blueprints?: IBlueprint[];
  technicians?: ITechnician[];
  stockItems?: IStockItem[];
  warehouseItems?: IWarehouseItem[];
  partTypes?: IPartType[];
  partDesignations?: IPartDesignation[];
  compTemplates?: ICompTemplate[];
  mouvements?: IMouvement[];
  machineElementsLedger?: MachineElement[];
  preventiveTasks?: PreventiveTaskItem[];
  preventiveExecutions?: any[];
  correctiveInterventions?: CorrectiveInterventionItem[];
  meterReadings?: IMeterReading[];
  onAddMachineElement?: (el: Partial<MachineElement>) => void;
  onUpdateMachineElement?: (id: string, el: Partial<MachineElement>) => void;
  onUpsertMachineElementsBatch?: (
    elements: Partial<MachineElement>[],
    options?: { sourceLabel?: string }
  ) => { addedCount: number; updatedCount: number; skippedSystemCount: number };
  onUpdateMachineElementsBatch?: (
    updatesList: Array<{ id: string; updates: Partial<MachineElement> }>,
    options?: { sourceLabel?: string }
  ) => { updatedCount: number };
  onDeleteMachineElement?: (id: string) => void;
  onDuplicateBOMToTwins?: (sourceMachineId: string, targetMachineIds: string[]) => number | void;
  onExecuteAtomicComponentSwap?: (input: AtomicComponentSwapInput) => AtomicComponentSwapResult;
  onUpdateWarehouseItem?: (idOrCode: string | number, updatedItem: IWarehouseItem) => void;
  onUpdateBlueprint?: (idOrObj: any, updated?: any) => void;
  onNavigateToQuickSortie?: (preset?: Record<string, unknown>) => void;
  setQuickSortiePreset?: (preset: Record<string, unknown> | null) => void;
  onCreateCorrectiveFromNexus?: (machine: any, item?: any) => any;
  onCreatePreventiveFromNexus?: (machine: any, item?: any) => any;
  onNavigateToMachine?: (machId: string) => void;
  onNavigateToPreventiveForMachine?: (machId: string) => void;
  onNavigateToCorrectiveForMachine?: (machId: string) => void;
  onNavigate?: (tab: string) => void;
  showToast?: (message: string, type?: string) => void;
}

const EMPTY_ARRAY: never[] = [];

/**
 * NexusView — Registre Central des Éléments & BOM Machines (As-Built SSOT)
 * Architecture Single Source of Truth (SSOT) pour la nomenclature réelle des machines de production.
 */
export default function NexusView({
  machines = EMPTY_ARRAY,
  zones = EMPTY_ARRAY,
  families = EMPTY_ARRAY,
  _templates = EMPTY_ARRAY,
  blueprints = EMPTY_ARRAY,
  technicians = EMPTY_ARRAY,
  stockItems = EMPTY_ARRAY,
  warehouseItems = EMPTY_ARRAY,
  partTypes = EMPTY_ARRAY,
  partDesignations = EMPTY_ARRAY,
  compTemplates = EMPTY_ARRAY,
  mouvements = EMPTY_ARRAY,
  machineElementsLedger = EMPTY_ARRAY,
  preventiveTasks = EMPTY_ARRAY,
  preventiveExecutions = EMPTY_ARRAY,
  correctiveInterventions = EMPTY_ARRAY,
  meterReadings = EMPTY_ARRAY,
  onAddMachineElement,
  onUpdateMachineElement,
  onUpsertMachineElementsBatch,
  onUpdateMachineElementsBatch,
  onDeleteMachineElement,
  onDuplicateBOMToTwins,
  onExecuteAtomicComponentSwap,
  onUpdateWarehouseItem,
  onUpdateBlueprint,
  onNavigateToQuickSortie,
  setQuickSortiePreset,
  onCreateCorrectiveFromNexus,
  onCreatePreventiveFromNexus,
  onNavigateToMachine,
  onNavigateToPreventiveForMachine,
  onNavigateToCorrectiveForMachine,
  onNavigate = () => {},
  showToast,
}: NexusViewProps) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const workspaceProfile = useWorkspaceProfile();
  const workspace = useMemo(
    () => resolveNexusWorkspaceProjection(workspaceProfile),
    [workspaceProfile]
  );
  const isTechUser = isTechnicianRole(user);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // NEX-1: Explicit RBAC permission guards (Boolean(user) && hasPermission)
  const canManageNexus =
    Boolean(user) &&
    !isTechUser &&
    AuthorizationService.hasPermission(user, 'machine.edit');

  const canSwapComponent =
    Boolean(user) &&
    !isTechUser &&
    canExecuteAtomicComponentSwap(user, workspace.isSoloExpert);

  const storeExecuteAtomicComponentSwap = useGmaoStore(
    (s) => s.handleExecuteAtomicComponentSwap
  );
  const executeAtomicSwap = onExecuteAtomicComponentSwap || storeExecuteAtomicComponentSwap;

  const canReplaceViaSortie =
    Boolean(user) &&
    (AuthorizationService.hasPermission(user, 'movement.create') ||
      AuthorizationService.hasPermission(user, 'preventive.execute') ||
      AuthorizationService.hasPermission(user, 'corrective.execute'));

  const canTriggerCorrective =
    Boolean(user) &&
    typeof onCreateCorrectiveFromNexus === 'function' &&
    AuthorizationService.hasPermission(user, 'corrective.execute');

  const canManagePreventive =
    Boolean(user) &&
    !isTechUser &&
    typeof onCreatePreventiveFromNexus === 'function' &&
    AuthorizationService.hasPermission(user, 'preventive.manage');

  // NEX-2: Strict Production Active Machines SSOT (never fall back to archived or SYSTEM_GENERAL machines)
  const activeMachines = useMemo(() => {
    return filterProductionMachines(machines);
  }, [machines]);

  const systemGeneralCount = useMemo(() => {
    return filterActiveMachines(machines).filter((m) => isSystemGeneralMachine(m)).length;
  }, [machines]);

  const [selectedMachineId, setSelectedMachineId] = useState(() => {
    return activeMachines[0]?.id_machine_registered || '';
  });

  // Keep selectedMachineId synchronized if machines list changes
  useEffect(() => {
    if (!activeMachines.length) {
      if (selectedMachineId !== '') setSelectedMachineId('');
      return;
    }
    const exists = activeMachines.some((m) => m.id_machine_registered === selectedMachineId);
    if (!exists) {
      setSelectedMachineId(activeMachines[0].id_machine_registered);
    }
  }, [activeMachines, selectedMachineId]);

  const [machineSearch, setMachineSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL'); // 'ALL' | 'PDR' | 'COMPONENT' | 'PART' | 'CRITICAL' | 'CRITICAL_NO_PM' | 'ALERT'
  const [viewMode, setViewMode] = useState<'TABLE' | 'TREE'>('TABLE');
  const [groupBySubsystem, setGroupBySubsystem] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isGapModalOpen, setIsGapModalOpen] = useState(false);
  const [editingElement, setEditingElement] = useState<any>(null);
  const [swapTargetElement, setSwapTargetElement] = useState<any>(null);

  // NEX-3: Active technicians only
  const activeTechnicians = useMemo(
    () =>
      (technicians || []).filter(
        (t) =>
          t?.is_active !== false &&
          t?.actif !== false &&
          String(t?.statut || '').toUpperCase() !== 'ARCHIVE'
      ),
    [technicians]
  );

  // NEX-3: ADR-09 Consumable PDR inventory only
  const consumablePdrItems = useMemo(
    () => buildConsumablePdrInventory(stockItems),
    [stockItems]
  );

  const pdrStockMap = useMemo(() => {
    const map = new Map();
    for (const item of consumablePdrItems) {
      const key = String(item.ref || item.reference || '').trim().toUpperCase();
      if (key) map.set(key, item);
    }
    return map;
  }, [consumablePdrItems]);

  // Machine active sélectionnée
  const activeMachine = useMemo(() => {
    if (!activeMachines.length) return null;
    return (
      activeMachines.find((m) => m.id_machine_registered === selectedMachineId) ||
      activeMachines[0] ||
      null
    );
  }, [selectedMachineId, activeMachines]);

  const defaultMachineTechnician = useMemo<string>(
    () =>
      resolveDefaultMachineTechnician({
        activeMachine,
        activeTechnicians,
        user,
        isSoloExpert: workspace.isSoloExpert,
      }),
    [activeMachine, activeTechnicians, user, workspace.isSoloExpert]
  );

  // Formulaire d'ajout / modification d'un élément
  const [formData, setFormData] = useState<NexusElementFormData>({
    element_type: 'PDR',
    ref_element: '',
    designation: '',
    qte_montee: 1,
    unite: 'U',
    criticalite: 'CRITIQUE',
    duree_vie_estimee_heures: 5000,
    heures_actuelles: 0,
    date_installation: new Date().toISOString().split('T')[0],
    emplacement_machine: '',
    parent_component_key: '',
    subsystem_code: '',
    functional_tag: '',
    technicien: '',
    statut: 'OPERATIONNEL',
    remarques: '',
  });

  // Blueprint associé à la machine active (par id_blueprint ou id_templates)
  const activeBlueprint = useMemo(() => {
    if (!activeMachine || !Array.isArray(blueprints)) return null;
    const bpId = String(activeMachine.id_blueprint || '').trim();
    const tplId = String(activeMachine.id_templates || '').trim();
    if (bpId) {
      const byBp = blueprints.find((b) => b && String(b.id_blueprint || b.id || '').trim() === bpId);
      if (byBp) return byBp;
    }
    if (tplId) {
      return blueprints.find((b) => b && String(b.id_templates || '').trim() === tplId) || null;
    }
    return null;
  }, [activeMachine, blueprints]);

  // Zone et famille de la machine active
  const activeZone = useMemo(() => {
    if (!activeMachine) return null;
    const zTarget = activeMachine.id_zone_default || activeMachine.id_zone;
    return zones.find((z) => z.id_zone === zTarget || z.code_zone === zTarget);
  }, [activeMachine, zones]);

  const activeFamily = useMemo(() => {
    if (!activeMachine) return null;
    return families.find((f) => f.id_family === activeMachine.id_family);
  }, [activeMachine, families]);

  // Liste filtrée des machines pour le sélecteur
  const filteredMachinesList = useMemo(() => {
    if (!machineSearch.trim()) return activeMachines;
    const q = machineSearch.toLowerCase();
    return activeMachines.filter(
      (m) =>
        (m.id_machine_registered && m.id_machine_registered.toLowerCase().includes(q)) ||
        (m.designation && m.designation.toLowerCase().includes(q)) ||
        (m.id_zone_default && m.id_zone_default.toLowerCase().includes(q))
    );
  }, [activeMachines, machineSearch]);

  // N2: Unified As-Built view combining explicit BOM Ledger entries + mounted Entrepôt items (MONTE / En service)
  const currentMachineElements = useMemo(() => {
    if (!activeMachine) return [];
    return buildUnifiedMachineNexusElements(
      activeMachine.id_machine_registered,
      machineElementsLedger,
      warehouseItems
    );
  }, [activeMachine, machineElementsLedger, warehouseItems]);

  // Organes & Composants montés sur la machine active (pour liaison hiérarchique Parent -> PDR)
  const machineOrganes = useMemo(() => {
    return currentMachineElements.filter(
      (el) => el.element_type === 'COMPONENT' || el.element_type === 'PART'
    );
  }, [currentMachineElements]);

  // NEX-6 & Phase B.2: Index des tâches préventives via helper SSOT partagé (NexusEngine)
  const { activeMachinePreventiveRefs, activeMachinePreventiveCount } = useMemo(() => {
    if (!activeMachine) {
      return { activeMachinePreventiveRefs: new Set<string>(), activeMachinePreventiveCount: 0 };
    }
    const { refs, taskCount } = collectMachinePreventiveRefs(
      activeMachine.id_machine_registered,
      currentMachineElements,
      preventiveTasks
    );
    return { activeMachinePreventiveRefs: refs, activeMachinePreventiveCount: taskCount };
  }, [activeMachine, preventiveTasks, currentMachineElements]);

  const { activeMachineOpenCorrectiveRefs, activeMachineOpenCorrectiveCount } = useMemo(() => {
    const refs = new Set<string>();
    let openCount = 0;
    if (!activeMachine || !Array.isArray(correctiveInterventions)) {
      return { activeMachineOpenCorrectiveRefs: refs, activeMachineOpenCorrectiveCount: 0 };
    }
    const machNorm = String(activeMachine.id_machine_registered || '').trim().toUpperCase();
    for (const ci of correctiveInterventions) {
      if (!ci) continue;
      const st = String(ci.statut || ci.status || '').toUpperCase();
      if (st.includes('CLOTUR') || st.includes('FERM') || st.includes('RESOLU')) continue;
      const ciMach = String(
        ci.code_machine || ci.id_machine || ci.id_machine_registered || ci.machine || ''
      )
        .trim()
        .toUpperCase();
      if (ciMach !== machNorm) continue;

      openCount++;
      if (ci.id_composant) refs.add(String(ci.id_composant).trim().toUpperCase());
      if (ci.id_part) refs.add(String(ci.id_part).trim().toUpperCase());
      if ((ci as any).pdr_ref) refs.add(String((ci as any).pdr_ref).trim().toUpperCase());

      const structuredSpareArrays = [
        ci.pieces_utilisees,
        ci.pieces_proposees,
        (ci as any).pieces_prevues,
        ci.pdr_utilisees,
        (ci as any).pdr_consommees,
        (ci as any).pdr_requises,
      ];
      for (const arr of structuredSpareArrays) {
        if (Array.isArray(arr)) {
          arr.forEach((p: any) => {
            const pRef = String(p?.ref || p?.reference || p?.id_pdr || p?.code || '')
              .trim()
              .toUpperCase();
            if (pRef) refs.add(pRef);
          });
        }
      }

      const anomText = `${ci.anomalie || ''} ${ci.travail_a_faire || ''}`.trim();
      currentMachineElements.forEach((el) => {
        const r = String(el.ref_element || '').trim().toUpperCase();
        if (!r) return;
        const tplComp = String(el._compTemplateId || '').trim().toUpperCase();
        const tplPart = String(el._partDesignationId || '').trim().toUpperCase();
        if (
          (tplComp && refs.has(tplComp)) ||
          (tplPart && refs.has(tplPart)) ||
          (anomText && matchesExactOrBoundaryToken(anomText, r))
        ) {
          refs.add(r);
        }
      });
    }
    return { activeMachineOpenCorrectiveRefs: refs, activeMachineOpenCorrectiveCount: openCount };
  }, [activeMachine, correctiveInterventions, currentMachineElements]);

  // NEX-4 & Phase B.1: Calcul intelligent des heures d'usure piloté par Compteur Machine / Relevés puis Estimation Calendaire Dynamique
  const computeEffectiveWearHours = useCallback(
    (item: any) => calculateElementWearHours(item, activeMachine, meterReadings),
    [activeMachine, meterReadings]
  );

  // NEX-4: Statut de stock PDR en direct pour chaque élément monté
  const getPdrLiveStockStatus = useCallback(
    (item: any) => {
      if (item.element_type !== 'PDR') {
        return {
          isPdr: false,
          available: null,
          status: 'ORGANE',
          label:
            item._source === 'ENTREPOT'
              ? t('nexus.table.stockEntrepot')
              : t('nexus.table.stockOrgane'),
        };
      }
      const refNorm = String(item.ref_element || '').trim().toUpperCase();
      const stockMatch = pdrStockMap.get(refNorm);
      if (!stockMatch) {
        return {
          isPdr: true,
          available: 0,
          status: 'UNLISTED',
          label: t('nexus.table.stockUnlisted'),
        };
      }
      const qty = Number(stockMatch.stockActuel ?? 0);
      const min = Number(stockMatch.seuil ?? 2);
      if (qty <= 0) {
        return { isPdr: true, available: 0, status: 'OUT', label: t('nexus.table.stockOut') };
      }
      if (qty <= min) {
        return {
          isPdr: true,
          available: qty,
          status: 'LOW',
          label: t('nexus.table.stockLow', { qty }),
        };
      }
      return {
        isPdr: true,
        available: qty,
        status: 'OK',
        label: t('nexus.table.stockOk', { qty }),
      };
    },
    [pdrStockMap, t]
  );

  // Filtrage selon le type et la recherche
  const displayedElements = useMemo(() => {
    return currentMachineElements.filter((item) => {
      if (typeFilter === 'PDR' && item.element_type !== 'PDR') return false;
      if (typeFilter === 'COMPONENT' && item.element_type !== 'COMPONENT') return false;
      if (typeFilter === 'PART' && item.element_type !== 'PART') return false;
      if (typeFilter === 'CRITICAL' && item.criticalite !== 'CRITIQUE') return false;
      if (typeFilter === 'CRITICAL_NO_PM') {
        const refUpper = String(item.ref_element || '').trim().toUpperCase();
        if (item.criticalite !== 'CRITIQUE' || activeMachinePreventiveRefs.has(refUpper)) {
          return false;
        }
      }
      if (typeFilter === 'ALERT') {
        const { hours } = computeEffectiveWearHours(item);
        const maxH = Number(item.duree_vie_estimee_heures) || 5000;
        const ratio = Math.round((hours / maxH) * 100);
        if (item.statut !== 'A_REMPLACER' && ratio < 85) return false;
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchRef = (item.ref_element || '').toLowerCase().includes(q);
        const matchDesig = (item.designation || '').toLowerCase().includes(q);
        const matchLoc = (item.emplacement_machine || '').toLowerCase().includes(q);
        const matchParent = (item.parent_component_key || '').toLowerCase().includes(q);
        const matchTag = (item.functional_tag || '').toLowerCase().includes(q);
        const matchSubsys = (item.subsystem_code || '').toLowerCase().includes(q);
        if (!matchRef && !matchDesig && !matchLoc && !matchParent && !matchTag && !matchSubsys) {
          return false;
        }
      }

      return true;
    });
  }, [
    currentMachineElements,
    typeFilter,
    searchTerm,
    computeEffectiveWearHours,
    activeMachinePreventiveRefs,
  ]);

  // NEX-2: Machines jumelles (Twins) actives partageant un id_templates non vide
  const twinMachines = useMemo(() => {
    if (!activeMachine) return [];
    const tpl = String(activeMachine.id_templates || '').trim();
    const fam = String(activeMachine.id_family || '').trim();
    if (!tpl) return [];
    return activeMachines.filter(
      (m) =>
        m.id_machine_registered !== activeMachine.id_machine_registered &&
        String(m.id_templates || '').trim() === tpl &&
        (!fam || String(m.id_family || '').trim() === fam)
    );
  }, [activeMachine, activeMachines]);

  // NEX-5, NEX-6 & Phase B.3: Analyse complète d'écarts As-Built vs Blueprint (supporte la correspondance par _compTemplateId / _partDesignationId pour les organes sérialisés de l'Entrepôt)
  const blueprintConformity = useMemo(() => {
    if (!activeMachine || !activeBlueprint) return null;
    const { addedEntries, skippedCount, blueprintId } = buildLedgerEntriesFromBlueprint(
      activeMachine,
      activeBlueprint,
      currentMachineElements,
      consumablePdrItems
    );

    // Extraire l'ensemble de toutes les références théoriques du Blueprint
    const { addedEntries: allTheoreticalEntries } = buildLedgerEntriesFromBlueprint(
      activeMachine,
      activeBlueprint,
      [],
      consumablePdrItems
    );

    const theoreticalRefsSet = new Set(
      allTheoreticalEntries.map((e) => String(e.ref_element || '').trim().toUpperCase())
    );

    const doesElementMatchTheoreticalBlueprint = (el: any) => {
      const candidateKeys = [
        el?.ref_element,
        el?._compTemplateId,
        el?._partDesignationId,
        el?.id_composant,
        el?.id_part,
      ];
      return candidateKeys.some((k) => {
        const upper = String(k || '').trim().toUpperCase();
        return Boolean(upper && theoreticalRefsSet.has(upper));
      });
    };

    const matchedEntries = currentMachineElements.filter((el) =>
      doesElementMatchTheoreticalBlueprint(el)
    );

    const extraEntries = currentMachineElements.filter(
      (el) => !doesElementMatchTheoreticalBlueprint(el)
    );

    const totalTheoretical = addedEntries.length + skippedCount;
    if (totalTheoretical === 0) return null;
    const mountedCount = skippedCount;
    const missingCount = addedEntries.length;
    const conformityRate = Math.round((mountedCount / totalTheoretical) * 100);
    return {
      blueprintId,
      totalTheoretical,
      mountedCount,
      missingCount,
      conformityRate,
      missingEntries: addedEntries,
      matchedEntries,
      extraEntries,
    };
  }, [activeMachine, activeBlueprint, currentMachineElements, consumablePdrItems]);

  // NEX-5 (Hardened): Découverte multi-sources (Sorties, Correctif, Préventif) filtrée Maker-Checker avec compteur d'installation
  const unregisteredMovementPdrs = useMemo(
    () =>
      discoverUnregisteredMachinePdrs({
        activeMachine,
        currentMachineElements,
        mouvements,
        correctiveInterventions,
        preventiveExecutions,
        pdrStockMap,
        defaultTechnician: defaultMachineTechnician,
        meterReadings,
      }),
    [
      activeMachine,
      currentMachineElements,
      mouvements,
      correctiveInterventions,
      preventiveExecutions,
      pdrStockMap,
      defaultMachineTechnician,
      meterReadings,
    ]
  );

  // Step 3: Radar transversal de santé et de lacunes sur l'ensemble du parc de production
  const fleetHealthRadar = useMemo(
    () =>
      computeFleetHealthRadar({
        activeMachines,
        machineElementsLedger,
        warehouseItems,
        preventiveTasks,
        mouvements,
        correctiveInterventions,
        preventiveExecutions,
        meterReadings,
        pdrStockMap,
        showStockInventory: workspace.showStockInventory,
      }),
    [
      activeMachines,
      machineElementsLedger,
      warehouseItems,
      preventiveTasks,
      mouvements,
      correctiveInterventions,
      preventiveExecutions,
      meterReadings,
      pdrStockMap,
      workspace.showStockInventory,
    ]
  );

  // Step 3: Arbre hiérarchique déterministe Organe Parent -> PDR
  const hierarchyTree = useMemo(
    () => buildNexusHierarchyTree(displayedElements, currentMachineElements),
    [displayedElements, currentMachineElements]
  );

  // Wave 3 (IEC 81346): Groupement optionnel par Sous-Systèmes (SYS-CTRL / SYS-PWR / SYS-MECH / SYS-UTIL)
  const subsystemTree = useMemo(
    () => buildNexusSubsystemTree(displayedElements, currentMachineElements),
    [displayedElements, currentMachineElements]
  );

  const existingFunctionalTags = useMemo(() => {
    const tags: string[] = [];
    for (const w of warehouseItems || []) {
      if (w?.functional_tag) tags.push(String(w.functional_tag));
    }
    for (const el of machineElementsLedger || []) {
      if (el?.functional_tag) tags.push(String(el.functional_tag));
    }
    return tags;
  }, [warehouseItems, machineElementsLedger]);

  // KPI globaux et pour la machine active
  const kpis = useMemo(() => {
    const totalMounted = currentMachineElements.length;
    const criticalCount = currentMachineElements.filter((e) => e.criticalite === 'CRITIQUE').length;
    const alertCount = currentMachineElements.filter((e) => {
      const { hours } = computeEffectiveWearHours(e);
      const maxH = Number(e.duree_vie_estimee_heures) || 5000;
      return e.statut === 'A_REMPLACER' || Math.round((hours / maxH) * 100) >= 85;
    }).length;
    const outOfStockPdrCount = currentMachineElements.filter((e) => {
      const st = getPdrLiveStockStatus(e);
      return st.isPdr && st.status === 'OUT';
    }).length;
    const criticalWithoutPmCount = countCriticalUncoveredElements(
      currentMachineElements,
      activeMachinePreventiveRefs
    );
    const totalWorkshopElements = countWorkshopMountedElements(
      activeMachines,
      machineElementsLedger,
      warehouseItems
    );

    return {
      totalMounted,
      criticalCount,
      alertCount,
      outOfStockPdrCount,
      criticalWithoutPmCount,
      totalWorkshopElements,
    };
  }, [
    currentMachineElements,
    activeMachines,
    machineElementsLedger,
    warehouseItems,
    computeEffectiveWearHours,
    getPdrLiveStockStatus,
    activeMachinePreventiveRefs,
  ]);

  // NEX-3: Suggestions automatiques respectant strictement la frontière ADR-09
  const referenceOptions = useMemo(() => {
    if (formData.element_type === 'PDR') {
      return consumablePdrItems.map((s) => ({
        ref: String(s.ref || s.reference || ''),
        designation: String(s.designation || ''),
        stock: Number(s.stockActuel ?? 0) || 0,
      }));
    }
    if (formData.element_type === 'COMPONENT') {
      const whComps = (warehouseItems || [])
        .filter((w) => {
          const nat = String(w?.nature || w?.category || w?.type || 'COMPONENT').toUpperCase();
          const st = String(w?.status || w?.statut || '').toUpperCase();
          return nat !== 'PART' && nat !== 'ORGANE' && st !== 'ARCHIVEE' && st !== 'ARCHIVE';
        })
        .map((w) => ({
          ref: String(w.id_warehouse_item || w.ref || ''),
          designation: String(w.designation || w.nom_composant || ''),
          stock: Number(w.quantite ?? 1) || 1,
        }))
        .filter((o) => Boolean(o.ref));

      if (whComps.length > 0) return whComps;

      return (compTemplates || [])
        .map((ct) => ({
          ref: String(ct.id_comp_template || ct.id_template || ct.code || ct.id || ''),
          designation: String(ct.designation || ct.libelle || ct.nom || ''),
          stock: 1,
        }))
        .filter((o) => Boolean(o.ref));
    }

    const whParts = (warehouseItems || [])
      .filter((w) => {
        const nat = String(w?.nature || w?.category || w?.type || '').toUpperCase();
        return nat === 'PART' || nat === 'ORGANE' || Boolean(w?.part_type || w?.id_part);
      })
      .map((w) => ({
        ref: String(w.id_warehouse_item || w.ref || ''),
        designation: String(w.designation || w.designation_part || ''),
        stock: 1,
      }))
      .filter((o) => Boolean(o.ref));

    const catalogParts = [...(partTypes || []), ...(partDesignations || [])]
      .map((p) => ({
        ref: String(p.id_part_type || p.id_part_designation || p.code || p.id || ''),
        designation: String(p.designation || p.libelle || p.nom || ''),
        stock: 1,
      }))
      .filter((o) => Boolean(o.ref));

    const seen = new Set<string>();
    return [...whParts, ...catalogParts].filter((o) => {
      if (seen.has(o.ref)) return false;
      seen.add(o.ref);
      return true;
    });
  }, [
    formData.element_type,
    consumablePdrItems,
    warehouseItems,
    compTemplates,
    partTypes,
    partDesignations,
  ]);

  // Ouvrir modal d'ajout
  const handleOpenAddModal = () => {
    if (!canManageNexus || !activeMachine) return;
    setEditingElement(null);
    setFormData({
      element_type: 'PDR',
      ref_element: '',
      designation: '',
      qte_montee: 1,
      unite: 'U',
      criticalite: 'CRITIQUE',
      duree_vie_estimee_heures: 5000,
      heures_actuelles: 0,
      date_installation: new Date().toISOString().split('T')[0],
      emplacement_machine: '',
      parent_component_key: '',
      subsystem_code: '',
      functional_tag: '',
      technicien: defaultMachineTechnician,
      statut: 'OPERATIONNEL',
      remarques: '',
    });
    setIsAddModalOpen(true);
  };

  // Ouvrir modal de modification
  const handleOpenEditModal = (element) => {
    if (!canManageNexus) return;
    setEditingElement(element);
    setFormData({
      element_type: element.element_type || 'PDR',
      ref_element: element.ref_element || '',
      designation: element.designation || '',
      qte_montee: element.qte_montee || 1,
      unite: element.unite || 'U',
      criticalite: element.criticalite || 'CRITIQUE',
      duree_vie_estimee_heures: element.duree_vie_estimee_heures || 5000,
      heures_actuelles: element.heures_actuelles || 0,
      date_installation: element.date_installation || new Date().toISOString().split('T')[0],
      emplacement_machine: element.emplacement_machine || '',
      parent_component_key: element.parent_component_key || '',
      subsystem_code: (normalizeIso14224Subsystem(element.subsystem_code) || '') as
        | Iso14224SubsystemCode
        | '',
      functional_tag: String(element.functional_tag || ''),
      technicien:
        element.technicien && element.technicien !== 'tech'
          ? element.technicien
          : defaultMachineTechnician,
      statut: element.statut || 'OPERATIONNEL',
      remarques: element.remarques || '',
    });
    setIsAddModalOpen(true);
  };

  // Sauvegarder élément (Ajout ou Mise à jour)
  const handleSaveElement = (e) => {
    e.preventDefault();
    if (!canManageNexus || !activeMachine) return;
    const cleanRef = formData.ref_element.trim();
    if (!cleanRef) {
      showToast?.(t('nexus.toasts.invalidRef'), 'error');
      return;
    }

    // Phase C.2: Guard against duplicate (Machine + Ref) mounting on this machine
    const cleanRefUpper = cleanRef.toUpperCase();
    const isDuplicateRef = currentMachineElements.some((el) => {
      const elRefUpper = String(el.ref_element || '').trim().toUpperCase();
      if (elRefUpper !== cleanRefUpper) return false;
      if (editingElement && String(el.id) === String(editingElement.id)) return false;
      return true;
    });
    if (isDuplicateRef) {
      showToast?.(
        t('nexus.toasts.duplicateRef', {
          ref: cleanRef,
          machine: activeMachine.id_machine_registered,
        }),
        'error'
      );
      return;
    }

    const currentCounter = resolveInstallationCounter(activeMachine, meterReadings);
    const editedHours = Math.max(0, Number(formData.heures_actuelles || 0));
    const prevEffectiveHours = editingElement ? computeEffectiveWearHours(editingElement).hours : 0;
    const hoursManuallyEdited = Boolean(
      editingElement && editedHours !== prevEffectiveHours
    );

    const normalizedSubsys = normalizeIso14224Subsystem(formData.subsystem_code);
    const cleanFunctionalTag = String(formData.functional_tag || '').trim().toUpperCase();

    const payload: Record<string, any> = {
      ...formData,
      ref_element: cleanRef,
      unite: formData.unite.trim() || 'U',
      emplacement_machine:
        formData.emplacement_machine || formData.parent_component_key || '',
      subsystem_code: normalizedSubsys || undefined,
      functional_tag: cleanFunctionalTag || undefined,
      heures_actuelles: editedHours,
    };

    if (hoursManuallyEdited) {
      payload.wear_source = 'MANUAL';
      if (currentCounter !== undefined && currentCounter > 0) {
        payload.compteur_installation = Math.max(0, Math.round(currentCounter - editedHours));
      }
    }

    if (editingElement && editingElement._source === 'ENTREPOT') {
      // Phase A: Never create a shadow duplicate record in machineElementsLedger for an ENTREPOT item!
      // Update the underlying mounted warehouseItem directly in warehouseItems SSOT.
      const whId = String(editingElement._warehouseItemId || editingElement.ref_element || '').trim();
      const targetWh = (warehouseItems || []).find(
        (w) =>
          String(w.id_warehouse_item || w.id || w.ref || w.code || '')
            .trim()
            .toUpperCase() === whId.toUpperCase()
      );
      if (targetWh && typeof onUpdateWarehouseItem === 'function') {
        const mappedWhStatus =
          payload.statut === 'A_REMPLACER'
            ? 'À remplacer'
            : payload.statut === 'EN_REVISION'
            ? 'En révision'
            : targetWh.status || 'En service';
        onUpdateWarehouseItem(targetWh.id_warehouse_item || targetWh.id || whId, {
          ...targetWh,
          designation: payload.designation || targetWh.designation,
          criticalite: payload.criticalite,
          duree_vie_estimee_heures: Number(payload.duree_vie_estimee_heures) || 5000,
          heures_actuelles: editedHours,
          ...(payload.compteur_installation !== undefined
            ? { compteur_installation: payload.compteur_installation }
            : {}),
          ...(payload.wear_source ? { wear_source: payload.wear_source } : {}),
          date_installation: payload.date_installation,
          emplacement: payload.emplacement_machine || targetWh.emplacement,
          emplacement_machine: payload.emplacement_machine,
          subsystem_code: normalizedSubsys,
          functional_tag: cleanFunctionalTag || undefined,
          technician: payload.technicien,
          technicien: payload.technicien,
          status: mappedWhStatus,
          remarques: payload.remarques,
        });
        showToast?.(t('nexus.toasts.entrepotSynced', { ref: cleanRef }), 'success');
      } else {
        showToast?.(t('nexus.toasts.entrepotOpenHint', { ref: cleanRef }), 'info');
      }
    } else if (editingElement) {
      onUpdateMachineElement?.(editingElement.id, payload);
      showToast?.(t('nexus.toasts.elementUpdated', { ref: cleanRef }), 'success');
    } else {
      const anchoredCounter =
        currentCounter !== undefined && currentCounter > 0
          ? Math.max(0, Math.round(currentCounter - editedHours))
          : undefined;
      onAddMachineElement?.({
        ...payload,
        id_machine_registered: activeMachine.id_machine_registered,
        ...(anchoredCounter !== undefined ? { compteur_installation: anchoredCounter } : {}),
      });
      showToast?.(
        t('nexus.toasts.elementAdded', {
          ref: cleanRef,
          machine: activeMachine.id_machine_registered,
        }),
        'success'
      );
    }

    setIsAddModalOpen(false);
  };

  // Duplication vers les machines jumelles
  const handleCloneToTwins = () => {
    if (!canManageNexus || !activeMachine) return;
    if (!twinMachines.length) {
      showToast?.(t('nexus.toasts.noTwins'), 'info');
      return;
    }
    const twinIds = twinMachines.map((m) => m.id_machine_registered);
    const clonedCount = onDuplicateBOMToTwins?.(activeMachine.id_machine_registered, twinIds);
    if (clonedCount === 0) {
      showToast?.(
        t('nexus.toasts.clonedUpToDate', { twins: twinIds.join(', ') }),
        'info'
      );
    } else {
      showToast?.(
        t('nexus.toasts.clonedSuccess', {
          count: typeof clonedCount === 'number' ? clonedCount : currentMachineElements.length,
          twinsCount: twinIds.length,
          twins: twinIds.join(', '),
        }),
        'success'
      );
    }
  };

  // N3: Initialiser la nomenclature As-Built de la machine depuis son Blueprint
  const handleInitializeFromBlueprint = () => {
    if (!canManageNexus) return;
    if (!activeMachine) {
      showToast?.(t('nexus.toasts.selectActiveMachine'), 'warning');
      return;
    }
    if (!activeBlueprint) {
      showToast?.(
        t('nexus.toasts.noBlueprintLinked', {
          machine: activeMachine.id_machine_registered,
        }),
        'info'
      );
      return;
    }

    const { addedEntries, skippedCount, blueprintId } = buildLedgerEntriesFromBlueprint(
      activeMachine,
      activeBlueprint,
      currentMachineElements,
      consumablePdrItems
    );

    if (addedEntries.length === 0) {
      showToast?.(
        skippedCount > 0
          ? t('nexus.toasts.blueprintAlreadyComplete', {
              id: blueprintId,
              count: skippedCount,
              machine: activeMachine.id_machine_registered,
            })
          : t('nexus.toasts.blueprintEmpty', { id: blueprintId }),
        'info'
      );
      return;
    }

    const normalizedEntries = addedEntries.map((entry) => ({
      ...entry,
      technicien:
        entry.technicien && entry.technicien !== 'tech'
          ? String(entry.technicien)
          : defaultMachineTechnician,
    }));

    if (typeof onUpsertMachineElementsBatch === 'function') {
      onUpsertMachineElementsBatch(normalizedEntries, {
        sourceLabel: `BLUEPRINT_INIT:${blueprintId}`,
      });
    } else {
      normalizedEntries.forEach((entry) => {
        onAddMachineElement?.(entry);
      });
    }

    showToast?.(
      skippedCount > 0
        ? t('nexus.toasts.blueprintInitializedSkipped', {
            added: addedEntries.length,
            id: blueprintId,
            machine: activeMachine.id_machine_registered,
            skipped: skippedCount,
          })
        : t('nexus.toasts.blueprintInitialized', {
            added: addedEntries.length,
            id: blueprintId,
            machine: activeMachine.id_machine_registered,
          }),
      'success'
    );
  };

  // NEX-6: Monter un élément manquant individuel depuis la fenêtre d'analyse d'écarts Blueprint
  const handleMountSingleMissingEntry = (entry) => {
    if (!canManageNexus || !activeMachine || !entry) return;
    const installCounter =
      entry.compteur_installation !== undefined
        ? entry.compteur_installation
        : resolveInstallationCounter(activeMachine, meterReadings, entry.date_installation);
    onAddMachineElement?.({
      ...entry,
      id_machine_registered: activeMachine.id_machine_registered,
      ...(installCounter !== undefined ? { compteur_installation: installCounter } : {}),
      technicien:
        entry.technicien && entry.technicien !== 'tech'
          ? entry.technicien
          : defaultMachineTechnician,
    });
    showToast?.(
      t('nexus.toasts.missingMounted', {
        ref: entry.ref_element,
        machine: activeMachine.id_machine_registered,
      }),
      'success'
    );
  };

  // NEX-6: Pont Direct Nexus -> DI Corrective
  const handleTriggerCorrectiveFromElement = (item) => {
    if (!canTriggerCorrective || !activeMachine || !item) return;
    onCreateCorrectiveFromNexus?.(activeMachine, item);
    showToast?.(
      t('nexus.toasts.correctiveCreated', {
        ref: item.ref_element,
        machine: activeMachine.id_machine_registered,
      }),
      'success'
    );
  };

  // NEX-6: Pont Direct Nexus -> Routine Préventive
  const handleTriggerPreventiveFromElement = (item, targetMachine = activeMachine) => {
    if (!canManagePreventive || !targetMachine || !item) return;
    const res = onCreatePreventiveFromNexus?.(targetMachine, item);
    if (res?.skipped) {
      showToast?.(
        t('nexus.toasts.preventiveExists', {
          ref: item.ref_element,
          machine: targetMachine.id_machine_registered,
        }),
        'info'
      );
      return;
    }
    showToast?.(
      t('nexus.toasts.preventiveCreated', {
        freq: res?.frequence || 'Mensuel',
        ref: item.ref_element,
        machine: targetMachine.id_machine_registered,
      }),
      'success'
    );
  };

  // Step 3: Réparation directe d'un lien parent orphelin depuis le Radar Usine
  const handleRepairOrphanLinkFromRadar = (machine: IMachine, element: any) => {
    if (!canManageNexus || !machine || !element) return;
    setSelectedMachineId(machine.id_machine_registered);
    handleOpenEditModal(element);
  };

  // Step 3: Promotion Inverse As-Built -> Blueprint (sécurisée 3-Tiers, jamais de n° de série physique)
  const handlePromoteElementsToBlueprint = (elements: any[]) => {
    if (
      !canManageNexus ||
      !workspace.showBlueprints ||
      !activeBlueprint ||
      typeof onUpdateBlueprint !== 'function'
    ) {
      return;
    }
    const bpId = String(activeBlueprint.id_blueprint || activeBlueprint.id || '');
    const res = buildBlueprintPromotionPatch(activeBlueprint, elements);
    if (res.promotedCount === 0) {
      showToast?.(t('nexus.toasts.blueprintPromoteNone', { id: bpId }), 'info');
      return;
    }
    onUpdateBlueprint(bpId, res.updatedBlueprint);
    showToast?.(
      res.skippedSerializedCount > 0
        ? t('nexus.toasts.blueprintPromotedWithSkipped', {
            count: res.promotedCount,
            id: bpId,
            skipped: res.skippedSerializedCount,
          })
        : t('nexus.toasts.blueprintPromoted', {
            count: res.promotedCount,
            id: bpId,
          }),
      'success'
    );
  };

  // NEX-5 (Hardened): Synchroniser les PDR découvertes (Sorties, Correctif, Préventif) avec ancrage compteur
  const handleSyncFromMovements = () => {
    if (!canManageNexus || !activeMachine || unregisteredMovementPdrs.length === 0) return;

    const batchEntries: Partial<MachineElement>[] = unregisteredMovementPdrs.map((pdr, idx) => ({
      id: `BOM-HIST-${activeMachine.id_machine_registered}-${pdr.ref_element.replace(/[^a-zA-Z0-9]/g, '')}-${idx + 1}`,
      id_machine_registered: activeMachine.id_machine_registered,
      element_type: 'PDR',
      ref_element: pdr.ref_element,
      designation: pdr.designation,
      qte_montee: pdr.qte_montee,
      unite: 'U',
      criticalite: 'MAJEURE',
      duree_vie_estimee_heures: 5000,
      heures_actuelles: 0,
      date_installation: pdr.date_installation,
      ...(pdr.compteur_installation !== undefined
        ? { compteur_installation: pdr.compteur_installation }
        : {}),
      emplacement_machine:
        pdr.emplacement_machine ||
        (pdr.source === 'CORRECTIF'
          ? 'Historique Correctif'
          : pdr.source === 'PREVENTIF'
          ? 'Historique Préventif'
          : 'Historique Sorties PDR'),
      technicien: pdr.technicien || defaultMachineTechnician,
      statut: 'OPERATIONNEL',
      remarques: `Synchronisé depuis historique (${pdr.source})`,
    }));

    if (typeof onUpsertMachineElementsBatch === 'function') {
      onUpsertMachineElementsBatch(batchEntries, {
        sourceLabel: `HISTORY_SYNC:${activeMachine.id_machine_registered}`,
      });
    } else {
      batchEntries.forEach((entry) => onAddMachineElement?.(entry));
    }

    showToast?.(
      t('nexus.toasts.historySynced', {
        count: unregisteredMovementPdrs.length,
        machine: activeMachine.id_machine_registered,
      }),
      'success'
    );
  };

  // NEX-4 (Hardened): Synchroniser et persister les heures d'usure sur LEDGER ET sur les organes ENTREPOT montés
  const handleSyncWearHours = () => {
    if (!canManageNexus || !activeMachine) return;
    let alertTriggeredCount = 0;
    let updatedTotal = 0;
    const batchUpdates: Array<{ id: string; updates: Partial<MachineElement> }> = [];
    const entrepotUpdates: Array<{ idOrCode: string | number; updatedItem: IWarehouseItem }> = [];

    currentMachineElements.forEach((item) => {
      const { hours, source } = computeEffectiveWearHours(item);
      const maxH = Number(item.duree_vie_estimee_heures) || 5000;
      const wearRatio = Math.round((hours / maxH) * 100);
      const nextStatut = wearRatio >= 85 ? 'A_REMPLACER' : item.statut;

      if (item._source === 'ENTREPOT') {
        const whId = String(item._warehouseItemId || item.ref_element || '').trim();
        const targetWh = (warehouseItems || []).find(
          (w) =>
            String(w.id_warehouse_item || w.id || w.ref || w.code || '')
              .trim()
              .toUpperCase() === whId.toUpperCase()
        );
        if (!targetWh) return;
        const mappedWhStatus = wearRatio >= 85 ? 'À remplacer' : targetWh.status || 'En service';
        const prevWhHours = Number((targetWh as any).heures_actuelles || 0);
        if (hours !== prevWhHours || mappedWhStatus !== targetWh.status) {
          entrepotUpdates.push({
            idOrCode: targetWh.id_warehouse_item || targetWh.id || whId,
            updatedItem: {
              ...targetWh,
              heures_actuelles: hours,
              status: mappedWhStatus,
              wear_source: source,
            } as IWarehouseItem,
          });
          updatedTotal++;
          if (wearRatio >= 85 && item.statut !== 'A_REMPLACER') {
            alertTriggeredCount++;
          }
        }
        return;
      }

      if (hours !== item.heures_actuelles || nextStatut !== item.statut) {
        batchUpdates.push({
          id: item.id,
          updates: {
            heures_actuelles: hours,
            statut: nextStatut,
            wear_source: source,
          } as Partial<MachineElement>,
        });
        updatedTotal++;
        if (nextStatut === 'A_REMPLACER' && item.statut !== 'A_REMPLACER') {
          alertTriggeredCount++;
        }
      }
    });

    if (updatedTotal === 0) {
      showToast?.(t('nexus.toasts.wearUpToDate'), 'info');
    } else {
      if (batchUpdates.length > 0) {
        if (typeof onUpdateMachineElementsBatch === 'function') {
          onUpdateMachineElementsBatch(batchUpdates, {
            sourceLabel: `WEAR_SYNC:${activeMachine.id_machine_registered}`,
          });
        } else {
          batchUpdates.forEach((u) => onUpdateMachineElement?.(u.id, u.updates));
        }
      }
      if (entrepotUpdates.length > 0 && typeof onUpdateWarehouseItem === 'function') {
        entrepotUpdates.forEach((u) => onUpdateWarehouseItem(u.idOrCode, u.updatedItem));
      }
      showToast?.(
        alertTriggeredCount > 0
          ? t('nexus.toasts.wearUpdatedAlerts', {
              count: updatedTotal,
              alerts: alertTriggeredCount,
            })
          : t('nexus.toasts.wearUpdated', { count: updatedTotal }),
        'success'
      );
    }
  };

  // N4: Remplacer un élément PDR via un mouvement de Sortie Interne pré-rempli
  const handleReplaceElementViaMouvement = (item) => {
    if (!canReplaceViaSortie || !activeMachine || !item) return;

    if (item._source === 'ENTREPOT' || item.element_type === 'COMPONENT' || item.element_type === 'PART') {
      onNavigate?.('entrepot');
      showToast?.(
        t('nexus.toasts.replaceEntrepotRedirect', { ref: item.ref_element }),
        'info'
      );
      return;
    }

    const preset = {
      source: 'STOCK_PDR',
      id_machine_registered: activeMachine.id_machine_registered,
      id_zone: activeMachine.id_zone_default || activeMachine.id_zone || '',
      technicien:
        item.technicien && item.technicien !== 'tech'
          ? item.technicien
          : defaultMachineTechnician,
      ref: item.ref_element,
      designation: item.designation || '',
      quantite: Math.max(1, Number(item.qte_montee) || 1),
      unit: item.unite || 'pcs',
      emplacement: item.emplacement_machine || item.parent_component_key || '',
      ledgerElementId: item.id,
      fromNexusReplacement: true,
    };

    if (typeof onNavigateToQuickSortie === 'function') {
      onNavigateToQuickSortie(preset);
    } else {
      setQuickSortiePreset?.(preset);
      onNavigate?.('sortie');
    }

    showToast?.(
      t('nexus.toasts.quickSortiePrefilled', {
        ref: item.ref_element,
        machine: activeMachine.id_machine_registered,
      }),
      'info'
    );
  };

  // NEX-7: Télécharger le Modèle Excel Vierge (.xlsx) pour l'import de nomenclature BOM
  const handleDownloadTemplateExcel = () =>
    downloadNexusTemplateExcel(activeMachine, defaultMachineTechnician, showToast, t);

  // NEX-7: Importer un fichier Excel BOM (.xlsx / .xls) avec validation stricte (PRODUCTION active), ancrage compteur et diagnostics de lignes ignorées
  const handleImportBOMExcel = (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (!file || !canManageNexus) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result;
        const wb = XLSX.read(buffer, { type: 'array' });
        if (wb.SheetNames.some((n) => n.trim().toUpperCase() === 'README_TYPE_A')) {
          showToast?.(t('nexus.toasts.excelTypeARedirect'), 'error');
          return;
        }
        const sheetName =
          wb.SheetNames.find((n) => n.toUpperCase().includes('BOM') || n.toUpperCase().includes('REGISTRE')) ||
          wb.SheetNames[0];
        if (!sheetName) {
          showToast?.(t('nexus.toasts.excelNoValidSheet'), 'error');
          return;
        }

        const rows: any[] = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' });
        if (!rows.length) {
          showToast?.(t('nexus.toasts.excelEmptyFile'), 'warning');
          return;
        }

        const activeProdMap = new Map<string, any>();
        activeMachines.forEach((m) => {
          const code = String(m.id_machine_registered || '').trim();
          if (code) activeProdMap.set(code.toUpperCase(), m);
        });

        let addedCount = 0;
        let updatedCount = 0;
        let skippedMissingMachine = 0;
        let skippedMissingRef = 0;
        const today = new Date().toISOString().split('T')[0];

        // Phase A: Local deduplication Map across existing ledger AND incoming Excel rows (prevents Stale Closure duplicates)
        const existingIdByPair = new Map<string, string>();
        (machineElementsLedger || []).forEach((el) => {
          const m = String(el?.id_machine_registered || '').trim().toUpperCase();
          const r = String(el?.ref_element || '').trim().toUpperCase();
          if (m && r && el.id) {
            existingIdByPair.set(`${m}::${r}`, String(el.id));
          }
        });

        const deduplicatedPayloadsByPair = new Map<
          string,
          { payload: Partial<MachineElement>; isUpdate: boolean }
        >();

        rows.forEach((row, idx) => {
          const rawMachineId = String(
            row['Machine ID'] ||
              row['id_machine_registered'] ||
              row['Machine'] ||
              row['Code Machine'] ||
              activeMachine?.id_machine_registered ||
              ''
          ).trim();

          const matchedMachine = activeProdMap.get(rawMachineId.toUpperCase());
          const rawRef = String(
            row['Référence Élément'] ||
              row['ref_element'] ||
              row['Référence'] ||
              row['Ref'] ||
              ''
          ).trim();

          if (!matchedMachine) {
            skippedMissingMachine++;
            return;
          }
          if (!rawRef) {
            skippedMissingRef++;
            return;
          }

          const canonicalMachineId = matchedMachine.id_machine_registered;
          const rawType = String(row['Type'] || row['element_type'] || 'PDR')
            .trim()
            .toUpperCase();
          const elementType =
            rawType.includes('COMP')
              ? 'COMPONENT'
              : rawType.includes('PART') || rawType.includes('ORG')
              ? 'PART'
              : 'PDR';

          const rawCrit = String(row['Criticité'] || row['criticalite'] || 'CRITIQUE')
            .trim()
            .toUpperCase();
          const criticalite =
            rawCrit.includes('MIN')
              ? 'MINEURE'
              : rawCrit.includes('MAJ') || rawCrit.includes('MOY')
              ? 'MAJEURE'
              : 'CRITIQUE';

          const rawStatut = String(row['Statut'] || row['statut'] || 'OPERATIONNEL')
            .trim()
            .toUpperCase();
          const statut =
            rawStatut.includes('REMPLAC') || rawStatut.includes('ALERTE')
              ? 'A_REMPLACER'
              : rawStatut.includes('REV')
              ? 'EN_REVISION'
              : 'OPERATIONNEL';

          const parentKeyRaw = String(
            row['Organe Parent'] || row['parent_component_key'] || ''
          ).trim();
          const parentComponentKey = parentKeyRaw === '—' ? '' : parentKeyRaw;

          const emplacementRaw = String(
            row['Emplacement Machine'] || row['emplacement_machine'] || row['Emplacement'] || ''
          ).trim();
          const emplacementMachine =
            emplacementRaw === '—' ? parentComponentKey : emplacementRaw || parentComponentKey;

          const pairKey = `${canonicalMachineId.toUpperCase()}::${rawRef.toUpperCase()}`;
          const existingId = existingIdByPair.get(pairKey);
          const alreadyInBatch = deduplicatedPayloadsByPair.get(pairKey);
          const resolvedId =
            existingId ||
            alreadyInBatch?.payload.id ||
            `BOM-IMP-${canonicalMachineId}-${rawRef.replace(/[^a-zA-Z0-9]/g, '')}-${idx + 1}`;

          const installDate =
            String(row['Date Installation'] || row['date_installation'] || today)
              .trim()
              .slice(0, 10) || today;
          const rawHours = Math.max(
            0,
            Number(
              row['Heures Actuelles'] ||
                row['Heures Usure'] ||
                row['heures_actuelles'] ||
                0
            ) || 0
          );
          const installCounter = resolveInstallationCounter(matchedMachine, meterReadings, installDate);
          const anchoredCounter =
            installCounter !== undefined
              ? Math.max(0, Math.round(installCounter - rawHours))
              : undefined;

          const payload: Partial<MachineElement> = {
            id: resolvedId,
            id_machine_registered: canonicalMachineId,
            element_type: elementType,
            ref_element: rawRef,
            designation:
              String(row['Désignation'] || row['designation'] || rawRef).trim() || rawRef,
            qte_montee: Math.max(
              1,
              Number(row['Qté Montée'] || row['qte_montee'] || row['Quantité'] || 1) || 1
            ),
            unite: String(row['Unité'] || row['unite'] || 'U').trim() || 'U',
            criticalite,
            duree_vie_estimee_heures: Math.max(
              100,
              Number(row['Durée de Vie (H)'] || row['duree_vie_estimee_heures'] || 5000) || 5000
            ),
            heures_actuelles: rawHours,
            ...(anchoredCounter !== undefined ? { compteur_installation: anchoredCounter } : {}),
            date_installation: installDate,
            emplacement_machine: emplacementMachine,
            parent_component_key: parentComponentKey,
            technicien:
              String(row['Technicien'] || row['technicien'] || '').trim() ||
              matchedMachine.technician ||
              defaultMachineTechnician,
            statut,
            remarques: String(row['Remarques'] || row['remarques'] || 'Import Excel BOM').trim(),
          };

          deduplicatedPayloadsByPair.set(pairKey, {
            payload,
            isUpdate: Boolean(existingId || alreadyInBatch),
          });
        });

        const skippedCount = skippedMissingMachine + skippedMissingRef;
        const batchList: Partial<MachineElement>[] = [];
        for (const entry of deduplicatedPayloadsByPair.values()) {
          batchList.push(entry.payload);
          if (entry.isUpdate) {
            updatedCount++;
          } else {
            addedCount++;
          }
        }

        if (batchList.length > 0) {
          if (typeof onUpsertMachineElementsBatch === 'function') {
            onUpsertMachineElementsBatch(batchList, {
              sourceLabel: `EXCEL_IMPORT:${file.name}`,
            });
          } else {
            for (const entry of deduplicatedPayloadsByPair.values()) {
              if (entry.isUpdate && entry.payload.id) {
                onUpdateMachineElement?.(entry.payload.id, entry.payload);
              } else {
                onAddMachineElement?.(entry.payload);
              }
            }
          }

          DataGateway.appendAuditEvent({
            actionType: 'NEXUS_BOM_EXCEL_IMPORT',
            entityType: 'MACHINE',
            entityId: activeMachine?.id_machine_registered || 'MULTI',
            actorId: String(user?.id || user?.username || 'ADMIN'),
            actorName: String(user?.name || user?.username || 'Nexus BOM'),
            actorRole: String(user?.role || 'ADMIN'),
            before: { ledgerCount: machineElementsLedger.length },
            after: { addedCount, updatedCount, skippedCount, skippedMissingMachine, skippedMissingRef },
            meta: { fileName: file.name },
          });
        }

        if (skippedCount > 0) {
          const reasonParts: string[] = [];
          if (skippedMissingMachine > 0) {
            reasonParts.push(t('nexus.toasts.skipMissingMachine', { count: skippedMissingMachine }));
          }
          if (skippedMissingRef > 0) {
            reasonParts.push(t('nexus.toasts.skipMissingRef', { count: skippedMissingRef }));
          }
          showToast?.(
            t('nexus.toasts.excelImportSuccessSkipped', {
              added: addedCount,
              updated: updatedCount,
              skipped: skippedCount,
              reasons: reasonParts.join(', '),
            }),
            addedCount + updatedCount > 0 ? 'success' : 'warning'
          );
        } else {
          showToast?.(
            t('nexus.toasts.excelImportSuccess', {
              added: addedCount,
              updated: updatedCount,
            }),
            addedCount + updatedCount > 0 ? 'success' : 'warning'
          );
        }
      } catch {
        showToast?.(t('nexus.toasts.excelImportError'), 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  // NEX-5: Exporter la nomenclature de la machine et du registre entier en Excel avec colonnes enrichies et autofit
  const handleExportBOMExcel = () =>
    exportNexusBomExcel({
      activeMachine,
      activeZone,
      currentMachineElements,
      machineElementsLedger,
      computeEffectiveWearHours,
      getPdrLiveStockStatus,
      showStockInventory: workspace.showStockInventory,
      showToast,
      t,
    });

  return (
    <>
    <AnimatedPage className="space-y-6 max-w-7xl mx-auto p-1 sm:p-2 text-slate-800 dark:text-slate-100">
      {/* Input caché pour l'import Excel NEX-7 */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        onChange={handleImportBOMExcel}
        className="hidden"
      />

      {/* 1. EN-TÊTE PRINCIPAL (Format Light/Dark UI Excel) */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-700/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="nexus-icon-box w-11 h-11 rounded-xl flex items-center justify-center shrink-0">
            <GitBranch className="w-5 h-5 text-teal-600 dark:text-teal-400" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t('nexus.title')}
              </h2>
              <span className="text-xs text-slate-400 dark:text-slate-500">·</span>
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-500/30">
                {t('nexus.badgeAsBuilt')}
              </span>
              {workspace.isSoloExpert && (
                <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/15 px-2 py-0.5 rounded-md border border-sky-200 dark:border-sky-500/30">
                  {t('nexus.badgeSoloDirect')}
                </span>
              )}
              {systemGeneralCount > 0 && (
                <span
                  className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/15 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-500/30 tabular-nums"
                  title={t('nexus.badgeProductionTooltip')}
                >
                  {t('nexus.badgeProductionMachines', { count: activeMachines.length })}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xl leading-relaxed">
              {t('nexus.subtitle')}
            </p>
          </div>
        </div>

        {/* Boutons d'action globaux */}
        <div className="flex items-center gap-2 flex-wrap xl:justify-end shrink-0">
          {workspace.showBlueprints && canManageNexus && activeMachine && (
            <button
              type="button"
              onClick={handleInitializeFromBlueprint}
              title={
                activeBlueprint
                  ? t('nexus.actions.initBlueprintTooltip', {
                      id: activeBlueprint.id_blueprint || activeBlueprint.id,
                    })
                  : t('nexus.actions.noBlueprintTooltip')
              }
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border shadow-2xs transition active:scale-95 cursor-pointer whitespace-nowrap ${
                activeBlueprint
                  ? 'bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30'
                  : 'bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>{t('nexus.actions.initBlueprint')}</span>
            </button>
          )}

          {canManageNexus && activeMachine && currentMachineElements.length > 0 && (
            <button
              type="button"
              onClick={handleSyncWearHours}
              title={t('nexus.actions.syncWearTooltip')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 shadow-2xs transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              <span>{t('nexus.actions.syncWear')}</span>
            </button>
          )}

          {/* NEX-7: Modèle Excel & Import Excel */}
          {canManageNexus && (
            <>
              <button
                type="button"
                onClick={handleDownloadTemplateExcel}
                title={t('nexus.actions.downloadTemplateTooltip')}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-2xs transition active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                <span>{t('nexus.actions.downloadTemplate')}</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title={t('nexus.actions.importExcelTooltip')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-2xs transition active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>{t('nexus.actions.importExcel')}</span>
              </button>
            </>
          )}

          <button
            type="button"
            data-export-type="type_b"
            onClick={handleExportBOMExcel}
            title={t('nexus.actions.exportExcelTooltip')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-2xs transition active:scale-95 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{t('nexus.actions.exportExcel') || 'Exporter BOM (.xlsx — Type B)'}</span>
          </button>

          {canManageNexus && activeMachine && (
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('nexus.actions.mountElement')}</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. KPI CARDS BANNER */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            {t('nexus.kpi.mountedTitle')}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {kpis.totalMounted}
          </div>
          <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">
            {t('nexus.kpi.machinePrefix', {
              code: activeMachine?.id_machine_registered || t('nexus.kpi.none'),
            })}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            {t('nexus.kpi.criticalTitle')}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {kpis.criticalCount}
          </div>
          <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
            {t('nexus.kpi.criticalSub')}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            {t('nexus.kpi.alertsTitle')}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1">
            {kpis.alertCount}
          </div>
          <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
            {t('nexus.kpi.alertsSub')}
          </div>
        </div>

        {workspace.showStockInventory ? (
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xs">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {t('nexus.kpi.outOfStockTitle')}
            </div>
            <div
              className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                kpis.outOfStockPdrCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {kpis.outOfStockPdrCount}
            </div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
              {t('nexus.kpi.outOfStockSub')}
            </div>
          </div>
        ) : (
          <button
            type="button"
            aria-pressed={typeFilter === 'CRITICAL_NO_PM'}
            onClick={() =>
              setTypeFilter(typeFilter === 'CRITICAL_NO_PM' ? 'ALL' : 'CRITICAL_NO_PM')
            }
            className={`p-4 rounded-xl bg-white dark:bg-slate-900 border text-left shadow-2xs transition cursor-pointer ${
              typeFilter === 'CRITICAL_NO_PM'
                ? 'border-indigo-400 dark:border-indigo-400 ring-2 ring-indigo-100 dark:ring-indigo-500/30'
                : 'border-slate-200 dark:border-slate-700/80 hover:border-indigo-300 dark:hover:border-indigo-500/60'
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {t('nexus.kpi.criticalNoPmTitle')}
            </div>
            <div
              className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                kpis.criticalWithoutPmCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {kpis.criticalWithoutPmCount}
            </div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
              {t('nexus.kpi.criticalNoPmSub')}
            </div>
          </button>
        )}

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xs col-span-2 md:col-span-1">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            {t('nexus.kpi.workshopRegistryTitle')}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {kpis.totalWorkshopElements}
          </div>
          <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
            {t('nexus.kpi.workshopRegistrySub')}
          </div>
        </div>
      </div>

      {/* 2B. RADAR SANTÉ & LACUNES TRANSVERSAL USINE (Step 3) */}
      <NexusFleetRadar
        radar={fleetHealthRadar}
        showStockInventory={workspace.showStockInventory}
        canManageNexus={canManageNexus}
        canManagePreventive={canManagePreventive}
        onSelectMachine={(machId) => setSelectedMachineId(machId)}
        onCreatePreventiveForGap={(mach, el) => handleTriggerPreventiveFromElement(el, mach)}
        onRepairOrphanLink={handleRepairOrphanLinkFromRadar}
      />

      {/* 3. BARRE DE SÉLECTION DE LA MACHINE ET FICHE TECHNIQUE */}
      {!activeMachine ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-3">
          <Cpu className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
            {t('nexus.empty.noMachineTitle')}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {t('nexus.empty.noMachineDesc')}
          </p>
          <button
            type="button"
            onClick={() => onNavigate?.('machines')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{t('nexus.actions.openMachinesPark')}</span>
          </button>
        </div>
      ) : (
        <>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 p-5 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 flex-wrap">
                <Cpu className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  {t('nexus.machineCard.selectedTitle')}
                </h3>
                <div className="flex items-center gap-1.5 ml-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof onNavigateToMachine === 'function') {
                        onNavigateToMachine(activeMachine.id_machine_registered);
                      } else {
                        onNavigate?.('machines');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
                    title={`${t('nexus.machineCard.parkLink')} — ${activeMachine.id_machine_registered}`}
                  >
                    <ExternalLink className="w-2.5 h-2.5" />
                    <span>{t('nexus.machineCard.parkLink')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        storageService.setItem(
                          STORAGE_KEYS.PREVENTIVE_TARGET_MACHINE,
                          activeMachine.id_machine_registered
                        );
                      } catch {
                        // ignore storage errors
                      }
                      if (typeof onNavigateToPreventiveForMachine === 'function') {
                        onNavigateToPreventiveForMachine(activeMachine.id_machine_registered);
                      } else {
                        onNavigate?.('preventive');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 transition cursor-pointer tabular-nums"
                    title={`${t('nexus.machineCard.preventiveLink', { count: activeMachinePreventiveCount })} — ${activeMachine.id_machine_registered}`}
                  >
                    <CalendarPlus className="w-2.5 h-2.5" />
                    <span>
                      {t('nexus.machineCard.preventiveLink', {
                        count: activeMachinePreventiveCount,
                      })}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof onNavigateToCorrectiveForMachine === 'function') {
                        onNavigateToCorrectiveForMachine(activeMachine.id_machine_registered);
                      } else {
                        onNavigate?.('corrective');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 transition cursor-pointer tabular-nums"
                    title={`${t('nexus.machineCard.correctiveLink', { count: activeMachineOpenCorrectiveCount })} — ${activeMachine.id_machine_registered}`}
                  >
                    <Wrench className="w-2.5 h-2.5" />
                    <span>
                      {t('nexus.machineCard.correctiveLink', {
                        count: activeMachineOpenCorrectiveCount,
                      })}
                    </span>
                  </button>
                  {workspace.showBlueprints && activeBlueprint && (
                    <button
                      type="button"
                      onClick={() => onNavigate?.('blueprints')}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 transition cursor-pointer"
                      title={t('nexus.machineCard.blueprintLink', {
                        id: activeBlueprint.id_blueprint || activeBlueprint.id,
                      })}
                    >
                      <Layers className="w-2.5 h-2.5" />
                      <span>
                        {t('nexus.machineCard.blueprintLink', {
                          id: activeBlueprint.id_blueprint || activeBlueprint.id,
                        })}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Recherche rapide dans la liste des machines */}
              <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="relative flex-1 md:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    aria-label={t('nexus.machineCard.searchPlaceholder')}
                    placeholder={t('nexus.machineCard.searchPlaceholder')}
                    value={machineSearch}
                    onChange={(e) => setMachineSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-hidden focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <select
                  aria-label={t('nexus.machineCard.selectedTitle')}
                  value={activeMachine.id_machine_registered}
                  onChange={(e) => setSelectedMachineId(e.target.value)}
                  className="py-1.5 px-3 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-emerald-500"
                >
                  {filteredMachinesList.map((m) => (
                    <option key={m.id_machine_registered} value={m.id_machine_registered}>
                      {m.id_machine_registered} {m.designation ? `— ${m.designation}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Fiche synthétique de la machine */}
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 text-xs">
              <div>
                <span className="text-slate-400 dark:text-slate-500 block text-[10px] uppercase font-bold">
                  {t('nexus.machineCard.idLabel')}
                </span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {activeMachine.id_machine_registered}
                </span>
              </div>
              <div>
                <span className="text-slate-400 dark:text-slate-500 block text-[10px] uppercase font-bold">
                  {t('nexus.machineCard.designationLabel')}
                </span>
                <span className="font-semibold text-slate-800 dark:text-slate-100 truncate block">
                  {activeMachine.designation ||
                    activeMachine.nom ||
                    t('nexus.machineCard.defaultDesignation')}
                </span>
              </div>
              <div>
                <span className="text-slate-400 dark:text-slate-500 block text-[10px] uppercase font-bold">
                  {t('nexus.machineCard.zoneLabel')}
                </span>
                <span className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                  {activeZone?.nom ||
                    activeZone?.code_zone ||
                    activeMachine.id_zone_default ||
                    t('nexus.machineCard.defaultZone')}
                </span>
              </div>
              <div>
                <span className="text-slate-400 dark:text-slate-500 block text-[10px] uppercase font-bold">
                  {t('nexus.machineCard.modelFamilyLabel')}
                </span>
                <span className="font-medium text-slate-700 dark:text-slate-300 truncate block">
                  {activeMachine.id_templates || t('nexus.machineCard.defaultModel')}{' '}
                  {activeFamily
                    ? `(${activeFamily.nom || activeFamily.libelle || activeFamily.name})`
                    : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-400 dark:text-slate-500 block text-[10px] uppercase font-bold">
                  {t('nexus.machineCard.technicianLabel')}
                </span>
                <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 truncate">
                  <UserCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  {defaultMachineTechnician || '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 dark:text-slate-500 block text-[10px] uppercase font-bold">
                  {t('nexus.machineCard.statusLabel')}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {activeMachine.status || t('nexus.machineCard.defaultStatus')}
                </span>
              </div>
            </div>

            {/* NEX-5 & NEX-6: Barre de conformité As-Built vs Blueprint + Bouton Analyse d'Écarts */}
            {workspace.showBlueprints && blueprintConformity && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-indigo-50/60 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-500/30 text-xs">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md font-mono font-bold text-[10px] bg-indigo-600 text-white tabular-nums">
                    {t('nexus.banners.conformityBadge', {
                      rate: blueprintConformity.conformityRate,
                    })}
                  </span>
                  <span className="text-slate-700 dark:text-slate-200 tabular-nums">
                    {t('nexus.banners.conformitySummary', {
                      mounted: blueprintConformity.mountedCount,
                      total: blueprintConformity.totalTheoretical,
                      id: blueprintConformity.blueprintId,
                    })}
                    {blueprintConformity.extraEntries.length > 0 && (
                      <span className="text-indigo-800 dark:text-indigo-300 font-semibold">
                        {' '}
                        {t('nexus.banners.extraCount', {
                          count: blueprintConformity.extraEntries.length,
                        })}
                      </span>
                    )}
                    .
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsGapModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 shadow-2xs transition cursor-pointer"
                  >
                    <GitCompare className="w-3.5 h-3.5" />
                    <span>{t('nexus.actions.analyzeGap')}</span>
                  </button>
                  {canManageNexus && blueprintConformity.missingCount > 0 && (
                    <button
                      type="button"
                      onClick={handleInitializeFromBlueprint}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs transition cursor-pointer tabular-nums"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {t('nexus.actions.mountMissing', {
                          count: blueprintConformity.missingCount,
                        })}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* NEX-5: Découverte intelligente depuis l'historique des Mouvements (Sorties) */}
            {canManageNexus && unregisteredMovementPdrs.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span className="text-amber-950 dark:text-amber-200 tabular-nums">
                    {t('nexus.banners.historyDiscovered', {
                      count: unregisteredMovementPdrs.length,
                      machine: activeMachine.id_machine_registered,
                    })}{' '}
                    (
                    <span className="font-mono">
                      {unregisteredMovementPdrs
                        .slice(0, 3)
                        .map((p) => p.ref_element)
                        .join(', ')}
                      {unregisteredMovementPdrs.length > 3 ? '…' : ''}
                    </span>
                    ).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSyncFromMovements}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-2xs transition cursor-pointer shrink-0 tabular-nums"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {t('nexus.actions.importFromHistory', {
                      count: unregisteredMovementPdrs.length,
                    })}
                  </span>
                </button>
              </div>
            )}

            {/* Alerte machines jumelles (Twin Machines) */}
            {twinMachines.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 text-xs">
                <div className="flex items-center gap-2">
                  <Boxes className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="text-blue-950 dark:text-blue-200 tabular-nums">
                    {t('nexus.banners.twinsDetected', { count: twinMachines.length })} (
                    {twinMachines.map((tw) => tw.id_machine_registered).join(', ')}).
                  </span>
                </div>

                {canManageNexus && (
                  <button
                    type="button"
                    onClick={handleCloneToTwins}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-2xs transition active:scale-95 cursor-pointer shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t('nexus.actions.cloneToTwins')}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 4. TABLEAU DE LA NOMENCLATURE ET DES ÉLÉMENTS MONTÉS */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              {/* Filtres par onglets */}
              <div role="tablist" aria-label={t('nexus.title')} className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
                {[
                  { id: 'ALL', label: t('nexus.filters.all', { count: currentMachineElements.length }) },
                  {
                    id: 'PDR',
                    label: t('nexus.filters.pdr', {
                      count: currentMachineElements.filter((e) => e.element_type === 'PDR').length,
                    }),
                  },
                  {
                    id: 'COMPONENT',
                    label: t('nexus.filters.component', {
                      count: currentMachineElements.filter((e) => e.element_type === 'COMPONENT').length,
                    }),
                  },
                  {
                    id: 'PART',
                    label: t('nexus.filters.part', {
                      count: currentMachineElements.filter((e) => e.element_type === 'PART').length,
                    }),
                  },
                  {
                    id: 'CRITICAL',
                    label: t('nexus.filters.critical', {
                      count: currentMachineElements.filter((e) => e.criticalite === 'CRITIQUE').length,
                    }),
                  },
                  ...(kpis.criticalWithoutPmCount > 0 || typeFilter === 'CRITICAL_NO_PM'
                    ? [
                        {
                          id: 'CRITICAL_NO_PM',
                          label: t('nexus.filters.criticalNoPm', {
                            count: kpis.criticalWithoutPmCount,
                          }),
                        },
                      ]
                    : []),
                  {
                    id: 'ALERT',
                    label: t('nexus.filters.alert', { count: kpis.alertCount }),
                  },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={typeFilter === tab.id}
                    onClick={() => setTypeFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 tabular-nums ${
                      typeFilter === tab.id
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 border border-slate-200/80 dark:border-slate-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Recherche & Bascule Tableau / Arbre Organes */}
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
                  <button
                    type="button"
                    aria-pressed={viewMode === 'TABLE'}
                    onClick={() => setViewMode('TABLE')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                      viewMode === 'TABLE'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>{t('nexus.actions.viewTable')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="nexus-view-tree-btn"
                    aria-pressed={viewMode === 'TREE'}
                    onClick={() => setViewMode('TREE')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                      viewMode === 'TREE'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <FolderTree className="w-3.5 h-3.5" />
                    <span>{t('nexus.actions.viewTree')}</span>
                  </button>
                </div>

                {viewMode === 'TREE' && (
                  <button
                    type="button"
                    data-testid="nexus-group-subsystem-btn"
                    aria-pressed={groupBySubsystem}
                    onClick={() => setGroupBySubsystem((prev) => !prev)}
                    title="Grouper l'arborescence selon les sous-systèmes normalisés IEC 81346"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer shrink-0 ${
                      groupBySubsystem
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>IEC 81346</span>
                  </button>
                )}

                <div className="relative flex-1 sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    aria-label={t('nexus.filters.searchPlaceholder')}
                    placeholder={t('nexus.filters.searchPlaceholder')}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            {/* Grille ou Arbre des éléments */}
            {displayedElements.length === 0 ? (
              <div className="text-center py-12 px-4 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl space-y-3">
                <Boxes className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {t('nexus.empty.noElementsTitle')}
                </div>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 max-w-md mx-auto">
                  {workspace.showBlueprints
                    ? t('nexus.empty.noElementsDesc')
                    : t('nexus.empty.noElementsDescSolo')}
                </p>
                {canManageNexus && (
                  <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                    <button
                      type="button"
                      onClick={handleOpenAddModal}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-2xs transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t('nexus.actions.mountFirstElement')}</span>
                    </button>
                    {workspace.showBlueprints && activeBlueprint && (
                      <button
                        type="button"
                        onClick={handleInitializeFromBlueprint}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 transition cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{t('nexus.actions.initBlueprint')}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : viewMode === 'TREE' ? (
              <NexusTreeView
                tree={hierarchyTree}
                subsystemTree={subsystemTree}
                groupBySubsystem={groupBySubsystem}
                showStockInventory={workspace.showStockInventory}
                canManageNexus={canManageNexus}
                canSwapComponent={canSwapComponent}
                canReplaceViaSortie={canReplaceViaSortie}
                canTriggerCorrective={canTriggerCorrective}
                canManagePreventive={canManagePreventive}
                activeMachinePreventiveRefs={activeMachinePreventiveRefs}
                activeMachineOpenCorrectiveRefs={activeMachineOpenCorrectiveRefs}
                computeEffectiveWearHours={computeEffectiveWearHours}
                getPdrLiveStockStatus={getPdrLiveStockStatus}
                onReplaceViaMouvement={handleReplaceElementViaMouvement}
                onTriggerCorrective={handleTriggerCorrectiveFromElement}
                onTriggerPreventive={(el) => handleTriggerPreventiveFromElement(el)}
                onEditElement={handleOpenEditModal}
                onSwapComponent={(el) => setSwapTargetElement(el)}
              />
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-700/80 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 font-semibold uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3">{t('nexus.table.type')}</th>
                      <th className="py-2.5 px-3">{t('nexus.table.refDesignation')}</th>
                      <th className="py-2.5 px-3">{t('nexus.table.parentLocation')}</th>
                      <th className="py-2.5 px-3 text-center">{t('nexus.table.qtyMounted')}</th>
                      {workspace.showStockInventory && (
                        <th className="py-2.5 px-3">{t('nexus.table.stockAvail')}</th>
                      )}
                      <th className="py-2.5 px-3">{t('nexus.table.criticality')}</th>
                      <th className="py-2.5 px-3">{t('nexus.table.wearRul')}</th>
                      <th className="py-2.5 px-3">{t('nexus.table.statusTracking')}</th>
                      <th className="py-2.5 px-3 text-right">{t('nexus.table.actionsBridges')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {displayedElements.map((item) => {
                      const { hours: effectiveHours, isEstimated, source: wearSource } =
                        computeEffectiveWearHours(item);
                      const maxH = Number(item.duree_vie_estimee_heures) || 5000;
                      const lifeRatio = Math.min(100, Math.round((effectiveHours / maxH) * 100));
                      const isHighWear = lifeRatio >= 85 || item.statut === 'A_REMPLACER';
                      const stockSt = getPdrLiveStockStatus(item);
                      const refUpper = String(item.ref_element || '').trim().toUpperCase();
                      const hasPreventiveRoutine = activeMachinePreventiveRefs.has(refUpper);
                      const hasOpenCorrectiveDi = activeMachineOpenCorrectiveRefs.has(refUpper);

                      return (
                        <tr
                          key={item.id}
                          className={`transition ${
                            isHighWear
                              ? 'bg-rose-50/40 dark:bg-rose-500/10 hover:bg-rose-50/70 dark:hover:bg-rose-500/15'
                              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          {/* Type Badge */}
                          <td className="py-3 px-3 shrink-0">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                                item.element_type === 'PDR'
                                  ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30'
                                  : item.element_type === 'COMPONENT'
                                  ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30'
                                  : 'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30'
                              }`}
                            >
                              {item.element_type}
                            </span>
                          </td>

                          {/* Réf & Désignation */}
                          <td className="py-3 px-3 max-w-xs">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                                {item.ref_element}
                              </span>
                              {item._source === 'ENTREPOT' && (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] font-bold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30"
                                  title={t('nexus.table.actionWarehouse')}
                                >
                                  {t('nexus.table.syncEntrepot')}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {item.designation}
                            </div>
                          </td>

                          {/* Organe Parent & Emplacement / IEC 81346 Tag */}
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300 font-medium">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1 flex-wrap">
                                {item.subsystem_code && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-sky-50 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30">
                                    {item.subsystem_code}
                                  </span>
                                )}
                                {item.functional_tag && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900">
                                    <Tag className="w-2.5 h-2.5" />
                                    {item.functional_tag}
                                  </span>
                                )}
                                {item.parent_component_key && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-50 dark:bg-purple-500/15 text-purple-800 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30">
                                    {t('nexus.table.parentBadge', { key: item.parent_component_key })}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                {item.emplacement_machine || t('nexus.table.unspecifiedLocation')}
                              </div>
                            </div>
                          </td>

                          {/* Quantité */}
                          <td className="py-3 px-3 text-center font-mono font-bold tabular-nums text-slate-800 dark:text-slate-200">
                            {item.qte_montee} {item.unite || 'U'}
                          </td>

                          {/* Dispo Magasin (Live Stock PDR — masqué si showStockInventory === false) */}
                          {workspace.showStockInventory && (
                            <td className="py-3 px-3">
                              {stockSt.isPdr ? (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border tabular-nums ${
                                    stockSt.status === 'OK'
                                      ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                                      : stockSt.status === 'LOW'
                                      ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                                      : stockSt.status === 'OUT'
                                      ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  <Package className="w-3 h-3" />
                                  <span>{stockSt.label}</span>
                                </span>
                              ) : (
                                <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                                  {stockSt.label}
                                </span>
                              )}
                            </td>
                          )}

                          {/* Criticité */}
                          <td className="py-3 px-3">
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                item.criticalite === 'CRITIQUE'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : item.criticalite === 'MAJEURE'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {item.criticalite === 'CRITIQUE' && (
                                <ShieldAlert className="w-3.5 h-3.5" />
                              )}
                              {item.criticalite}
                            </span>
                          </td>

                          {/* Cycle de Vie / RUL Prédictif */}
                          <td className="py-3 px-3 w-44">
                            {(() => {
                              const remainingH = Math.max(0, maxH - effectiveHours);
                              const rulPercent = Math.max(
                                0,
                                Math.min(100, Math.round((remainingH / maxH) * 100))
                              );
                              const wearSourceHint =
                                wearSource === 'METER'
                                  ? ` — ${t('nexus.table.sourceMeter')}`
                                  : isEstimated && item.date_installation
                                  ? ` — ${t('nexus.table.sourceCalendar', {
                                      date: item.date_installation,
                                    })}`
                                  : '';

                              return (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-300 font-semibold">
                                    <span
                                      className={
                                        rulPercent <= 15 ? 'text-rose-600 dark:text-rose-400 font-bold' : ''
                                      }
                                    >
                                      RUL: {remainingH}h
                                    </span>
                                    <span className="text-slate-400 dark:text-slate-500 font-normal">
                                      ({effectiveHours}h{isEstimated ? '~' : ''})
                                    </span>
                                  </div>
                                  <div
                                    className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden"
                                    title={`${effectiveHours}h / ${maxH}h (RUL: ${remainingH}h)${wearSourceHint}`}
                                  >
                                    <div
                                      className={`h-full rounded-full transition-all duration-300 ${
                                        rulPercent <= 15
                                          ? 'bg-rose-500'
                                          : rulPercent <= 40
                                          ? 'bg-amber-500'
                                          : 'bg-emerald-500'
                                      }`}
                                      style={{ width: `${100 - rulPercent}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })()}
                          </td>

                          {/* Statut & Suivi Préventif/Correctif */}
                          <td className="py-3 px-3">
                            <div className="flex flex-col items-start gap-1">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  item.statut === 'A_REMPLACER' || isHighWear
                                    ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30'
                                    : item.statut === 'EN_REVISION'
                                    ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30'
                                    : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                                }`}
                              >
                                {(item.statut === 'A_REMPLACER' || isHighWear) && (
                                  <AlertTriangle className="w-3 h-3" />
                                )}
                                {item.statut === 'OPERATIONNEL' && !isHighWear && (
                                  <CheckCircle2 className="w-3 h-3" />
                                )}
                                {item.statut === 'A_REMPLACER'
                                  ? 'A_REMPLACER'
                                  : isHighWear
                                  ? t('nexus.table.highWearBadge')
                                  : item.statut || 'OPERATIONNEL'}
                              </span>

                              <div className="flex items-center gap-1 flex-wrap">
                                {hasPreventiveRoutine && (
                                  <span
                                    className="px-1.5 py-0.2 rounded text-[9px] font-mono font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                                    title={t('nexus.table.pmActive')}
                                  >
                                    {t('nexus.table.pmActive')}
                                  </span>
                                )}
                                {hasOpenCorrectiveDi && (
                                  <span
                                    className="px-1.5 py-0.2 rounded text-[9px] font-mono font-bold bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30"
                                    title={t('nexus.table.diOpen')}
                                  >
                                    {t('nexus.table.diOpen')}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Actions & Ponts Directs (NEX-6) */}
                          <td className="py-3 px-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {/* N4: Remplacer via Mouvement Rapide (uniquement pour les PDR consommables et rôles autorisés) */}
                              {canReplaceViaSortie &&
                                item._source !== 'ENTREPOT' &&
                                item.element_type === 'PDR' && (
                                  <button
                                    type="button"
                                    onClick={() => handleReplaceElementViaMouvement(item)}
                                    title={t('nexus.table.actionReplace')}
                                    aria-label={`${t('nexus.table.actionReplace')} — ${item.ref_element}`}
                                    className="p-1.5 rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 border border-transparent hover:border-emerald-200 dark:hover:border-emerald-500/30 transition cursor-pointer"
                                  >
                                    <Zap className="w-3.5 h-3.5" />
                                  </button>
                                )}

                              {/* NEX-6: Pont Direct -> Ouvrir DI Corrective */}
                              {canTriggerCorrective && (
                                <button
                                  type="button"
                                  onClick={() => handleTriggerCorrectiveFromElement(item)}
                                  title={t('nexus.table.actionCorrective')}
                                  aria-label={`${t('nexus.table.actionCorrective')} — ${item.ref_element}`}
                                  className="p-1.5 rounded-lg text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/15 border border-transparent hover:border-amber-200 dark:hover:border-amber-500/30 transition cursor-pointer"
                                >
                                  <Wrench className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* NEX-6: Pont Direct -> Planifier Routine Préventive */}
                              {canManagePreventive && !hasPreventiveRoutine && (
                                <button
                                  type="button"
                                  onClick={() => handleTriggerPreventiveFromElement(item)}
                                  title={t('nexus.table.actionPreventive')}
                                  aria-label={`${t('nexus.table.actionPreventive')} — ${item.ref_element}`}
                                  className="p-1.5 rounded-lg text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 border border-transparent hover:border-indigo-200 dark:hover:border-indigo-500/30 transition cursor-pointer"
                                >
                                  <CalendarPlus className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Wave 3: Permutation Atomique (Atomic Asset Swap) sur COMPONENT monté */}
                              {canSwapComponent &&
                                item._source === 'ENTREPOT' &&
                                item.element_type === 'COMPONENT' && (
                                  <button
                                    type="button"
                                    data-testid={`nexus-swap-btn-${item.ref_element}`}
                                    onClick={() => setSwapTargetElement(item)}
                                    title="Permuter cet organe (Atomic Asset Swap IEC 81346)"
                                    aria-label={`Permuter ${item.ref_element}`}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 text-[10px] font-bold transition cursor-pointer"
                                  >
                                    <ArrowLeftRight className="w-3 h-3" />
                                    <span>Swap</span>
                                  </button>
                                )}

                              {/* Édition */}
                              {canManageNexus && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditModal(item)}
                                  title={t('nexus.table.actionEdit')}
                                  aria-label={`${t('nexus.table.actionEdit')} — ${item.ref_element}`}
                                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Suppression (Ledger) ou Navigation Entrepôt (Sync Entrepôt) */}
                              {item._source === 'ENTREPOT' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onNavigate?.('entrepot');
                                    showToast?.(
                                      t('nexus.toasts.warehouseManagedHint', {
                                        ref: item.ref_element,
                                        status: item._warehouseStatus || 'Monté',
                                      }),
                                      'info'
                                    );
                                  }}
                                  title={t('nexus.table.actionWarehouse')}
                                  aria-label={`${t('nexus.table.actionWarehouse')} — ${item.ref_element}`}
                                  className="p-1.5 rounded-lg text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-200 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 transition cursor-pointer"
                                >
                                  <Boxes className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                canManageNexus && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (
                                        await confirmAction({
                                          title: t('nexus.toasts.detachTitle'),
                                          message: t('nexus.toasts.detachConfirm', {
                                            ref: item.ref_element,
                                            machine: activeMachine.id_machine_registered,
                                          }),
                                          variant: 'danger',
                                        })
                                      ) {
                                        onDeleteMachineElement?.(item.id);
                                        showToast?.(
                                          t('nexus.toasts.detached', { ref: item.ref_element }),
                                          'info'
                                        );
                                      }
                                    }}
                                    title={t('nexus.table.actionDetach')}
                                    aria-label={`${t('nexus.table.actionDetach')} — ${item.ref_element}`}
                                    className="p-1.5 rounded-lg text-rose-500 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </AnimatedPage>

    <NexusModals
      isGapModalOpen={isGapModalOpen}
      setIsGapModalOpen={setIsGapModalOpen}
      blueprintConformity={blueprintConformity}
      activeMachine={activeMachine}
      canManageNexus={canManageNexus}
      handleInitializeFromBlueprint={handleInitializeFromBlueprint}
      getPdrLiveStockStatus={getPdrLiveStockStatus}
      handleMountSingleMissingEntry={handleMountSingleMissingEntry}
      handlePromoteElementsToBlueprint={
        workspace.showBlueprints && typeof onUpdateBlueprint === 'function'
          ? handlePromoteElementsToBlueprint
          : undefined
      }
      isAddModalOpen={isAddModalOpen}
      setIsAddModalOpen={setIsAddModalOpen}
      editingElement={editingElement}
      formData={formData}
      setFormData={setFormData}
      handleSaveElement={handleSaveElement}
      referenceOptions={referenceOptions}
      machineOrganes={machineOrganes}
      existingFunctionalTags={existingFunctionalTags}
      defaultMachineTechnician={defaultMachineTechnician}
      activeTechnicians={activeTechnicians}
      showStockInventory={workspace.showStockInventory}
      showBlueprints={workspace.showBlueprints}
      isSoloExpert={workspace.isSoloExpert}
    />

    <AssetSwapModal
      isOpen={Boolean(swapTargetElement)}
      onClose={() => setSwapTargetElement(null)}
      activeMachine={activeMachine}
      outgoingElement={swapTargetElement}
      warehouseItems={warehouseItems}
      allMachineElements={currentMachineElements}
      meterReadings={meterReadings}
      actorName={String(user?.name || user?.nom || user?.username || 'Responsable')}
      actorId={String(user?.id || user?.personnelId || user?.code || 'system')}
      actorRole={String(user?.role || '')}
      isSoloExpert={workspace.isSoloExpert}
      onConfirmSwap={executeAtomicSwap}
      showToast={showToast}
    />
    </>
  );
}
