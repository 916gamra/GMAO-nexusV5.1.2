import React, { useState, useMemo, useEffect } from 'react';
import { dataIntegrityService } from '../../../../services/dataIntegrityService';
import { filterActiveMachines } from '../../../../utils/activeMachines';
import { isArchivedPersonnel } from '../../../../application/services/ZoneOperationalAnalyticsService';
import { StockCalculationService } from '../../../../domain/pdr/services/StockCalculationService';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import {
  computeDiscoveredAuditItems,
  getNextUserIdFromCatalog,
  getNextZoneIdFromCatalog,
  type DiscoveredAuditItem,
} from '../components/settingsAuditDiscovery';
import type { AuditRelinkDataState } from '../components/AuditModals';
import type {
  IStockItem,
  IMouvement,
  IMachine,
  IMachineFamily,
  IMachineTemplate,
  IZone,
  ITechnician,
  IOperation,
  StockType,
} from '../../../../types/domain';
import type {
  PreventiveTaskItem,
  CorrectiveInterventionItem,
  StateUpdater,
} from '../../../../types/store';

export interface UseSettingsAuditMatchingParams {
  canManageSettings: boolean;
  rawStock: IStockItem[];
  setRawStock?: (val: StateUpdater<IStockItem[]>) => void;
  mouvements: IMouvement[];
  setMouvements?: (val: StateUpdater<IMouvement[]>) => void;
  machines: IMachine[];
  setMachines?: (val: StateUpdater<IMachine[]>) => void;
  families: IMachineFamily[];
  templates: IMachineTemplate[];
  zones: IZone[];
  technicians: ITechnician[];
  setTechnicians?: (val: StateUpdater<ITechnician[]>) => void;
  operations: IOperation[];
  setOperations?: (val: StateUpdater<IOperation[]>) => void;
  types: Array<StockType | string>;
  preventiveTasks: PreventiveTaskItem[];
  setPreventiveTasks?: (val: StateUpdater<PreventiveTaskItem[]>) => void;
  correctiveInterventions: CorrectiveInterventionItem[];
  setCorrectiveInterventions?: (val: StateUpdater<CorrectiveInterventionItem[]>) => void;
  preventiveOrphans: unknown[];
  correctiveOrphans: unknown[];
  showToast?: (message: string, type?: string) => void;
}

export function useSettingsAuditMatching({
  canManageSettings,
  rawStock,
  setRawStock,
  mouvements,
  setMouvements,
  machines,
  setMachines,
  families,
  templates,
  zones,
  technicians,
  setTechnicians,
  operations,
  setOperations,
  types,
  preventiveTasks,
  setPreventiveTasks,
  correctiveInterventions,
  setCorrectiveInterventions,
  preventiveOrphans,
  correctiveOrphans,
  showToast,
}: UseSettingsAuditMatchingParams) {
  const [auditTarget, setAuditTarget] = useState('machines');
  const [showAuditUserModal, setShowAuditUserModal] = useState(false);
  const [auditUserForm, setAuditUserForm] = useState({
    type: 'TECHNICIEN',
    nom: '',
    id_zone: '',
    specialite: '',
  });
  const [showAuditZoneModal, setShowAuditZoneModal] = useState(false);
  const [auditZoneForm, setAuditZoneForm] = useState({ libelle: '' });
  const [showAuditArticleModal, setShowAuditArticleModal] = useState(false);
  const [auditArticleForm, setAuditArticleForm] = useState({
    ref: '',
    designation: '',
    type: '',
    emplacement: 'Magasin PDR',
    stockInitial: 0,
    seuil: 5,
  });
  const [showRelinkModal, setShowRelinkModal] = useState(false);
  const [relinkData, setRelinkData] = useState<AuditRelinkDataState>({
    entityType: 'machine',
    oldKey: '',
    targetKey: '',
    occurrencesCount: 0,
  });

  const [bulkRelinkModal, setBulkRelinkModal] = useState<{
    isOpen: boolean;
    entityType: string;
    targetMachineId: string;
  }>({
    isOpen: false,
    entityType: 'preventive',
    targetMachineId: '',
  });

  useEffect(() => {
    if (!bulkRelinkModal.isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBulkRelinkModal((prev) => ({ ...prev, isOpen: false }));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [bulkRelinkModal.isOpen]);

  const getNextUserId = (type: string) => getNextUserIdFromCatalog(type, technicians, operations);
  const getNextZoneId = () => getNextZoneIdFromCatalog(zones);

  const discoveredItems = useMemo<DiscoveredAuditItem[]>(() => {
    return computeDiscoveredAuditItems({
      auditTarget,
      mouvements,
      rawStock,
      machines,
      zones,
      technicians,
      operations,
      correctiveInterventions,
      preventiveTasks,
    });
  }, [
    auditTarget,
    mouvements,
    rawStock,
    machines,
    zones,
    technicians,
    operations,
    correctiveInterventions,
    preventiveTasks,
  ]);

  const [auditCurrentPage, setAuditCurrentPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(25);

  useEffect(() => {
    setAuditCurrentPage(1);
  }, [auditTarget]);

  const auditTotalItems = discoveredItems.length;
  const auditTotalPages = auditPageSize === 0 ? 1 : Math.ceil(auditTotalItems / auditPageSize) || 1;
  const auditEffectivePageSize = auditPageSize === 0 ? auditTotalItems : auditPageSize;
  const auditStartIndex = (auditCurrentPage - 1) * auditEffectivePageSize;

  const rawAuditDisplayedData = useMemo(() => {
    return auditPageSize === 0
      ? discoveredItems
      : discoveredItems.slice(auditStartIndex, auditStartIndex + auditEffectivePageSize);
  }, [discoveredItems, auditPageSize, auditStartIndex, auditEffectivePageSize]);

  const getAuditLabel = () => {
    switch (auditTarget) {
      case 'machines':
        return 'Machines';
      case 'articles':
        return 'Articles PDR';
      case 'zones':
        return 'Zones';
      case 'utilisateurs':
        return 'Utilisateurs';
      case 'correctif':
        return 'Liaisons Correctif';
      case 'preventif':
        return 'Liaisons Préventif';
      default:
        return 'Éléments';
    }
  };

  const handleBulkRelink = (entityType: string) => {
    const orphans = entityType === 'preventive' ? preventiveOrphans : correctiveOrphans;
    if (orphans.length === 0) {
      showToast?.('Aucun élément orphelin à réassigner.', 'info');
      return;
    }
    const activeMachinesList = filterActiveMachines(machines);
    if (activeMachinesList.length === 0) {
      showToast?.('Aucune machine active disponible pour la réassignation.', 'error');
      return;
    }
    const firstId = String(
      activeMachinesList[0]?.id_machine_registered ||
        activeMachinesList[0]?.id ||
        activeMachinesList[0]?.code ||
        ''
    );
    setBulkRelinkModal({
      isOpen: true,
      entityType,
      targetMachineId: firstId,
    });
  };

  const handleConfirmBulkRelink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return;
    }
    const target = bulkRelinkModal.targetMachineId.trim();
    if (!target) return;
    const entityType = bulkRelinkModal.entityType;
    if (entityType === 'preventive') {
      const { updated, changedCount, error } = dataIntegrityService.bulkRelinkOrphans({
        entityType: 'preventive',
        items: preventiveTasks,
        machines,
        newMachineId: target,
      });
      if (error) {
        showToast?.('Erreur: Machine cible invalide ou archivée.', 'error');
        return;
      }
      setPreventiveTasks?.(updated as PreventiveTaskItem[]);
      setBulkRelinkModal({ isOpen: false, entityType: 'preventive', targetMachineId: '' });
      showToast?.(`${changedCount} élément(s) réassigné(s) avec succès à ${target}.`, 'success');
    } else {
      const { updated, changedCount, error } = dataIntegrityService.bulkRelinkOrphans({
        entityType: 'corrective',
        items: correctiveInterventions,
        machines,
        newMachineId: target,
      });
      if (error) {
        showToast?.('Erreur: Machine cible invalide ou archivée.', 'error');
        return;
      }
      setCorrectiveInterventions?.(updated as CorrectiveInterventionItem[]);
      setBulkRelinkModal({ isOpen: false, entityType: 'preventive', targetMachineId: '' });
      showToast?.(`${changedCount} élément(s) réassigné(s) avec succès à ${target}.`, 'success');
    }
  };

  const handleRegisterDiscovered = () => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return;
    }
    if (discoveredItems.length === 0) return;

    if (auditTarget === 'machines') {
      const defaultFamily = families[0]?.id_family || '';
      const defaultTemplate = templates[0]?.id_templates || '';
      const defaultZone = zones[0]?.id_zone || '';
      const defaultTech = technicians[0]?.nom || '';

      const newMachines: IMachine[] = discoveredItems.map((dm: DiscoveredAuditItem) => ({
        id_machine_registered: dm.code,
        designation: `Machine Auto-Détectée ${dm.code}`,
        id_family: defaultFamily,
        id_templates: defaultTemplate,
        id_zone_default: defaultZone,
        technician: defaultTech,
        status: 'En service',
      }));
      setMachines?.((prev: IMachine[]) => [...prev, ...newMachines]);
      showToast?.(`${newMachines.length} machines enregistrées avec succès.`, 'success');
    } else if (auditTarget === 'utilisateurs') {
      let regTech = 0;
      let regChef = 0;
      let regOp = 0;

      const nextTechs: ITechnician[] = [...technicians];
      const nextOps: IOperation[] = [...operations];

      discoveredItems.forEach((item: DiscoveredAuditItem) => {
        const name = item.code;
        const role = item.inferredRole || 'TECHNICIEN';

        if (role === 'TECHNICIEN') {
          const nums = nextTechs
            .map((t: ITechnician) => {
              const m = String(t.id_technician || '').match(/TECH-(\d+)/i);
              return m ? parseInt(m[1], 10) : 0;
            })
            .filter((n: number) => !isNaN(n));
          const max = nums.length > 0 ? Math.max(...nums) : 0;
          const nextId = `TECH-${String(max + 1).padStart(2, '0')}`;

          nextTechs.push({
            id_technician: nextId,
            nom: name,
            specialite: 'GMAO & Maintenance',
            contact: '',
            avatar: '',
          });
          regTech++;
        } else if (role === 'CHEF') {
          const nums = nextOps
            .filter((o: IOperation) => o.type_profil === 'CHEF' || String(o.id_operation).startsWith('CHEF'))
            .map((o: IOperation) => {
              const m = String(o.id_operation || '').match(/CHEF-(\d+)/i);
              return m ? parseInt(m[1], 10) : 0;
            })
            .filter((n: number) => !isNaN(n));
          const max = nums.length > 0 ? Math.max(...nums) : 0;
          const nextId = `CHEF-${String(max + 1).padStart(2, '0')}`;

          nextOps.push({
            id_operation: nextId,
            nom: name,
            id_zone: zones[0]?.id_zone || '',
            type_profil: 'CHEF',
            avatar: '',
          });
          regChef++;
        } else {
          const nums = nextOps
            .filter(
              (o: IOperation) => o.type_profil === 'OPERATEUR' || !String(o.id_operation).startsWith('CHEF')
            )
            .map((o: IOperation) => {
              const m = String(o.id_operation || '').match(/OP-(\d+)/i);
              return m ? parseInt(m[1], 10) : 0;
            })
            .filter((n: number) => !isNaN(n));
          const max = nums.length > 0 ? Math.max(...nums) : 0;
          const nextId = `OP-${String(max + 1).padStart(2, '0')}`;

          nextOps.push({
            id_operation: nextId,
            nom: name,
            id_zone: zones[0]?.id_zone || '',
            type_profil: 'OPERATEUR',
            avatar: '',
          });
          regOp++;
        }
      });

      setTechnicians?.(nextTechs);
      setOperations?.(nextOps);
      showToast?.(
        `${discoveredItems.length} utilisateur(s) enregistrés automatiquement (${regTech} Techs, ${regChef} Chefs, ${regOp} Opérateurs) avec identifiants séquentiels uniques.`,
        'success'
      );
    } else if (auditTarget === 'articles') {
      const firstType = types[0];
      const defaultType =
        typeof firstType === 'string'
          ? firstType
          : firstType?.id_type || firstType?.libelle || 'MECANIQUE';
      const newArticles: IStockItem[] = discoveredItems.map((item: DiscoveredAuditItem) => {
        const baseArticle: IStockItem = {
          ref: item.code,
          designation: `Pièce PDR ${item.code}`,
          type: defaultType,
          stockInitial: 0,
          seuil: 5,
          emplacement: 'Magasin PDR',
        };
        const calc = StockCalculationService.calculateStockByRef(baseArticle, mouvements);
        return {
          ...baseArticle,
          entrees: calc?.entrees ?? 0,
          sorties: calc?.sorties ?? 0,
          stockActuel: calc?.stockActuel ?? 0,
          alerte: calc?.alerte ?? 'RUPTURE',
        };
      });
      if (setRawStock) {
        setRawStock((prev: IStockItem[]) => [...prev, ...newArticles]);
      } else {
        useGmaoStore.getState().setRawStock((prev: IStockItem[]) => [...prev, ...newArticles]);
      }
      showToast?.(`${newArticles.length} article(s) de stock enregistrés et calculés avec succès.`, 'success');
    } else {
      showToast?.(
        'Veuillez enregistrer les éléments manuellement pour attribuer leurs libellés ou utilisez le bouton Rattacher.',
        'info'
      );
    }
  };

  const handleExecuteRelink = () => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return;
    }
    if (!relinkData.oldKey || !relinkData.targetKey) {
      showToast?.('Veuillez sélectionner un élément cible valide.', 'error');
      return;
    }

    const normalizedTarget = String(relinkData.targetKey || '').trim().toUpperCase();
    if (relinkData.entityType === 'machine') {
      const activeMachineMatch = filterActiveMachines(machines).some(
        (m) =>
          String(m?.id_machine_registered || m?.code_machine || m?.id || '')
            .trim()
            .toUpperCase() === normalizedTarget
      );
      if (!activeMachineMatch) {
        showToast?.(
          'Rattachement refusé : la machine cible est archivée ou introuvable dans le parc actif.',
          'error'
        );
        return;
      }
    } else if (relinkData.entityType === 'user') {
      const activeTechMatch = (technicians || []).some(
        (t) =>
          t &&
          !isArchivedPersonnel(t) &&
          [t.nom, t.id_technician, (t as { id?: string }).id].some(
            (token) => String(token || '').trim().toUpperCase() === normalizedTarget
          )
      );
      const activeOpMatch = (operations || []).some(
        (o) =>
          o &&
          !isArchivedPersonnel(o) &&
          [o.nom, o.id_operation, (o as { id?: string }).id].some(
            (token) => String(token || '').trim().toUpperCase() === normalizedTarget
          )
      );
      if (!activeTechMatch && !activeOpMatch) {
        showToast?.(
          'Rattachement refusé : le membre cible est archivé ou introuvable dans le référentiel actif.',
          'error'
        );
        return;
      }
    }

    const result = dataIntegrityService.relinkForeignKey({
      entityType: relinkData.entityType,
      oldKey: relinkData.oldKey,
      newKey: relinkData.targetKey,
      datasets: {
        mouvements,
        correctiveInterventions,
        preventiveTasks,
        machines,
      },
    });

    if (result.success) {
      if (setMouvements && result.nextMouvements) setMouvements(result.nextMouvements as IMouvement[]);
      if (setCorrectiveInterventions && result.nextInterventions)
        setCorrectiveInterventions(result.nextInterventions as CorrectiveInterventionItem[]);
      if (setPreventiveTasks && result.nextPreventiveTasks)
        setPreventiveTasks(result.nextPreventiveTasks as PreventiveTaskItem[]);
      if (setMachines && result.nextMachines) setMachines(result.nextMachines as IMachine[]);

      showToast?.(
        `${result.affectedCount} occurrence(s) rattachée(s) et corrigée(s) vers "${relinkData.targetKey}".`,
        'success'
      );
      setShowRelinkModal(false);
      setRelinkData({ entityType: 'machine', oldKey: '', targetKey: '', occurrencesCount: 0 });
    }
  };

  return {
    auditTarget,
    setAuditTarget,
    discoveredItems,
    auditDisplayedItems: rawAuditDisplayedData,
    rawAuditDisplayedData,
    auditStartIndex,
    auditTotalItems,
    auditTotalPages,
    auditCurrentPage,
    setAuditCurrentPage,
    auditPageSize,
    setAuditPageSize,
    getNextUserId,
    getNextZoneId,
    getAuditLabel,
    showAuditUserModal,
    setShowAuditUserModal,
    auditUserForm,
    setAuditUserForm,
    showAuditZoneModal,
    setShowAuditZoneModal,
    auditZoneForm,
    setAuditZoneForm,
    showAuditArticleModal,
    setShowAuditArticleModal,
    auditArticleForm,
    setAuditArticleForm,
    showRelinkModal,
    setShowRelinkModal,
    relinkData,
    setRelinkData,
    bulkRelinkModal,
    setBulkRelinkModal,
    handleBulkRelink,
    handleConfirmBulkRelink,
    handleRegisterDiscovered,
    handleExecuteRelink,
  };
}
