import { useAppComplexHandlers } from './useAppComplexHandlers';
import { applyBlueprintPlanToActiveMachines } from '../core/domain/Blueprint';
import { AuthService } from '../core/security/AuthService';
import { AuthorizationService } from '../core/security/AuthorizationService';

/**
 * Custom hook consolidating all GMAO entity handlers (Add, Update, Delete, Adjust).
 * Keeps App.jsx ultra-lean and focused on presentation layout.
 */
export function useAppEntityActions({ gmaoState, showToast, setCurrentTab }) {
  const {
    types,
    setTypes,
    designations,
    setDesignations,
    families,
    setFamilies,
    templates,
    setTemplates,
    blueprints,
    setBlueprints,
    machines,
    setMachines,
    warehouseItems,
    setWarehouseItems,
    zones,
    setZones,
    technicians,
    setTechnicians,
    operations,
    setOperations,
    mouvements,
    setMouvements,
    rawStock,
    setRawStock,
    compGroups,
    setCompGroups,
    compFamilies,
    setCompFamilies,
    compTemplates,
    setCompTemplates,
    partGroups,
    setPartGroups,
    partTypes,
    setPartTypes,
    partDesignations,
    setPartDesignations,
    preventiveTasks,
    meterReadings,
    setMeterReadings,
    correctiveInterventions,
    machineElementsLedger,
    appendAuditEvent,
  } = gmaoState;

  const canPerformPdrAction = (permission: string, actionLabel: string): boolean => {
    const currentUser = new AuthService().getCurrentUser();
    if (currentUser && !AuthorizationService.hasPermission(currentUser, permission as any)) {
      showToast?.(`Accès refusé : autorisation requise pour ${actionLabel}.`, 'error');
      return false;
    }
    return true;
  };

  const handleAddCompGroup = (newGrp) => {
    if (!canPerformPdrAction('warehouse.manage', 'créer un groupe de composants')) return false;
    const codeNorm = String(newGrp?.code || newGrp?.id_groupe || newGrp?.id || '').trim().toUpperCase();
    const idNorm = String(newGrp?.id || newGrp?.id_groupe || codeNorm).trim().toUpperCase();
    const libelleClean = String(newGrp?.libelle || newGrp?.name || '').trim();
    if (!codeNorm || !libelleClean) {
      showToast?.('Veuillez renseigner le code et le libellé du groupe de composants.', 'warning');
      return false;
    }
    const exists = (compGroups || []).some((g) => {
      const gCode = String(g?.code || '').trim().toUpperCase();
      const gId = String(g?.id || g?.id_groupe || g?.id_group || '').trim().toUpperCase();
      return gCode === codeNorm || gId === idNorm;
    });
    if (exists) {
      showToast?.(`Erreur : Le groupe de composants "${codeNorm}" existe déjà.`, 'error');
      return false;
    }
    const normalized = {
      ...newGrp,
      id: idNorm,
      id_groupe: idNorm,
      code: codeNorm,
      libelle: libelleClean,
    };
    setCompGroups((prev) => [...prev, normalized]);
    appendAuditEvent?.({
      actionType: 'COMP_GROUP_CREATED',
      entityType: 'COMP_GROUP',
      entityId: idNorm,
      before: null,
      after: normalized,
    });
    showToast?.(`Groupe "${libelleClean}" ajouté avec succès !`);
    return true;
  };

  const handleAddPartGroup = (newGrp) => {
    if (!canPerformPdrAction('warehouse.manage', 'créer un groupe de parts')) return false;
    const codeNorm = String(newGrp?.code || newGrp?.id_group || newGrp?.id || '').trim().toUpperCase();
    const idNorm = String(newGrp?.id || newGrp?.id_group || newGrp?.id_groupe || codeNorm).trim().toUpperCase();
    const libelleClean = String(newGrp?.libelle || '').trim();
    if (!codeNorm || !libelleClean) {
      showToast?.('Veuillez renseigner le code et le libellé du groupe de parts.', 'warning');
      return false;
    }
    const exists = (partGroups || []).some((g) => {
      const gCode = String(g?.code || '').trim().toUpperCase();
      const gId = String(g?.id || g?.id_group || g?.id_groupe || '').trim().toUpperCase();
      return gCode === codeNorm || gId === idNorm;
    });
    if (exists) {
      showToast?.(`Erreur : Le groupe de parts "${codeNorm}" existe déjà.`, 'error');
      return false;
    }
    const normalized = {
      ...newGrp,
      id: idNorm,
      id_group: idNorm,
      id_groupe: idNorm,
      code: codeNorm,
      libelle: libelleClean,
      is_active: newGrp?.is_active !== false,
    };
    setPartGroups((prev) => [...(prev || []), normalized]);
    appendAuditEvent?.({
      actionType: 'PART_GROUP_CREATED',
      entityType: 'PART_GROUP',
      entityId: idNorm,
      before: null,
      after: normalized,
    });
    showToast?.(`Groupe Part "${libelleClean}" ajouté avec succès !`);
    return true;
  };

  const handleAddCompFamily = (newFam) => {
    if (!canPerformPdrAction('warehouse.manage', 'créer une famille de composants')) return false;
    const idNorm = String(newFam?.id_family || '').trim().toUpperCase();
    const libelleClean = String(newFam?.libelle || '').trim();
    if (!idNorm || !libelleClean) {
      showToast?.('Veuillez renseigner le code et le libellé de la famille de composants.', 'warning');
      return false;
    }
    const exists = (compFamilies || []).some(
      (f) => String(f?.id_family || '').trim().toUpperCase() === idNorm
    );
    if (exists) {
      showToast?.(`Erreur : La famille de composants "${idNorm}" existe déjà.`, 'error');
      return false;
    }
    const normalized = { ...newFam, id_family: idNorm, libelle: libelleClean };
    setCompFamilies((prev) => [...prev, normalized]);
    appendAuditEvent?.({
      actionType: 'COMP_FAMILY_CREATED',
      entityType: 'COMP_FAMILY',
      entityId: idNorm,
      before: null,
      after: normalized,
    });
    showToast?.(`Famille de composants "${idNorm}" ajoutée avec succès !`);
    return true;
  };

  const handleAddCompTemplate = (newTpl) => {
    if (!canPerformPdrAction('warehouse.manage', 'créer un template de composant')) return false;
    const idNorm = String(newTpl?.id_templates || '').trim().toUpperCase();
    const libelleClean = String(newTpl?.libelle || '').trim();
    if (!idNorm || !libelleClean) {
      showToast?.('Veuillez renseigner le code et le libellé du template de composant.', 'warning');
      return false;
    }
    const exists = (compTemplates || []).some(
      (t) => String(t?.id_templates || '').trim().toUpperCase() === idNorm
    );
    if (exists) {
      showToast?.(`Erreur : Le template de composant "${idNorm}" existe déjà.`, 'error');
      return false;
    }
    const normalized = { ...newTpl, id_templates: idNorm, libelle: libelleClean };
    setCompTemplates((prev) => [...prev, normalized]);
    appendAuditEvent?.({
      actionType: 'COMP_TEMPLATE_CREATED',
      entityType: 'COMP_TEMPLATE',
      entityId: idNorm,
      before: null,
      after: normalized,
    });
    showToast?.(`Template de composant "${idNorm}" ajouté avec succès !`);
    return true;
  };

  const handleAddPartType = (newType) => {
    if (!canPerformPdrAction('warehouse.manage', 'créer un type de part')) return false;
    const idNorm = String(newType?.id_type || '').trim().toUpperCase();
    const libelleClean = String(newType?.libelle || '').trim();
    if (!idNorm || !libelleClean) {
      showToast?.('Veuillez renseigner le code et le libellé du type de part.', 'warning');
      return false;
    }
    const exists = (partTypes || []).some(
      (t) => String(t?.id_type || '').trim().toUpperCase() === idNorm
    );
    if (exists) {
      showToast?.(`Erreur : Le type de part "${idNorm}" existe déjà.`, 'error');
      return false;
    }
    const normalized = { ...newType, id_type: idNorm, libelle: libelleClean };
    setPartTypes((prev) => [...prev, normalized]);
    appendAuditEvent?.({
      actionType: 'PART_TYPE_CREATED',
      entityType: 'PART_TYPE',
      entityId: idNorm,
      before: null,
      after: normalized,
    });
    showToast?.(`Type de part "${idNorm}" ajouté avec succès !`);
    return true;
  };

  const handleAddPartDesignation = (newDesig) => {
    if (!canPerformPdrAction('warehouse.manage', 'créer une désignation de part')) return false;
    const refNorm = String(newDesig?.ref || newDesig?.id_part || newDesig?.id || '').trim().toUpperCase();
    const desigClean = String(newDesig?.designation || '').trim();
    if (!refNorm || !desigClean) {
      showToast?.('Veuillez renseigner la référence et la désignation de la part.', 'warning');
      return false;
    }
    const exists = (partDesignations || []).some((d) => {
      const k = String(d?.ref || d?.id_part || d?.id || '').trim().toUpperCase();
      return k === refNorm;
    });
    if (exists) {
      showToast?.(`Erreur : La désignation de part "${refNorm}" existe déjà.`, 'error');
      return false;
    }
    const normalized = {
      ...newDesig,
      id: refNorm,
      id_part: refNorm,
      ref: refNorm,
      designation: desigClean,
    };
    setPartDesignations((prev) => [...prev, normalized]);
    appendAuditEvent?.({
      actionType: 'PART_DESIGNATION_CREATED',
      entityType: 'PART_DESIGNATION',
      entityId: refNorm,
      before: null,
      after: normalized,
    });
    showToast?.(`Désignation "${refNorm}" ajoutée avec succès !`);
    return true;
  };

  const handleAddType = (newType) => {
    if (!canPerformPdrAction('stock.create', 'créer un type PDR')) return false;
    const idNorm = String(newType?.id_type || '').trim().toUpperCase();
    const libelleClean = String(newType?.libelle || '').trim();
    if (!idNorm || !libelleClean) {
      showToast?.('Veuillez renseigner le code et le libellé du type PDR.', 'warning');
      return false;
    }
    const exists = (types || []).some(
      (t) => String(t?.id_type || '').trim().toUpperCase() === idNorm
    );
    if (exists) {
      showToast?.(`Erreur : Le type PDR "${idNorm}" existe déjà.`, 'error');
      return false;
    }
    const normalized = {
      ...newType,
      id_type: idNorm,
      libelle: libelleClean,
    };
    setTypes((prev) => [...prev, normalized]);
    appendAuditEvent?.({
      actionType: 'PDR_TYPE_CREATED',
      entityType: 'PDR_TYPE',
      entityId: idNorm,
      before: null,
      after: normalized,
    });
    showToast?.(`Type PDR "${idNorm}" ajouté avec succès !`, 'success');
    return true;
  };

  const handleAddDesignation = (newDesig) => {
    if (!canPerformPdrAction('stock.create', 'créer une désignation PDR')) return false;
    const refNorm = String(newDesig?.ref || newDesig?.id_designation || '').trim().toUpperCase();
    const desigClean = String(newDesig?.designation || '').trim();
    if (!refNorm || !desigClean) {
      showToast?.('Veuillez renseigner la référence et la désignation de la pièce PDR.', 'warning');
      return false;
    }
    const duplicateInStock = (rawStock || []).some(
      (s) => String(s?.ref || s?.id_designation || '').trim().toUpperCase() === refNorm
    );
    const duplicateInDesigs = (designations || []).some(
      (d) => String(d?.ref || d?.id_designation || '').trim().toUpperCase() === refNorm
    );
    if (duplicateInStock || duplicateInDesigs) {
      showToast?.(`Erreur : La référence PDR "${refNorm}" existe déjà dans le catalogue.`, 'error');
      return false;
    }
    const typeNorm = String(newDesig?.id_type || newDesig?.type || '').trim();
    const newItem = {
      ...newDesig,
      id: newDesig?.id || (crypto.randomUUID ? crypto.randomUUID() : `desig_${Date.now()}`),
      id_designation: refNorm,
      ref: refNorm,
      designation: desigClean,
      type: typeNorm,
      id_type: typeNorm,
      stockInitial: Math.max(0, Number(newDesig?.stockInitial) || 0),
      seuil: Math.max(0, Number(newDesig?.seuil ?? 3) || 0),
      emplacement: String(newDesig?.emplacement || 'A1-R1').trim() || 'A1-R1',
      unite: newDesig?.unite || newDesig?.unite_mesure || 'pcs',
      unite_mesure: newDesig?.unite_mesure || newDesig?.unite || 'pcs',
      is_active: newDesig?.is_active !== false,
    };
    setRawStock((prev) => [newItem, ...prev]);
    setDesignations((prev) => [newItem, ...(prev || [])]);
    appendAuditEvent?.({
      actionType: 'PDR_DESIGNATION_CREATED',
      entityType: 'PDR_DESIGNATION',
      entityId: refNorm,
      before: null,
      after: newItem,
    });
    showToast?.(`Désignation PDR "${refNorm}" ajoutée au catalogue.`, 'success');
    return true;
  };

  const assertAssetPermission = (permissions: string[], actionLabel: string): boolean => {
    const currentUser = new AuthService().getCurrentUser();
    if (
      currentUser &&
      !permissions.some((perm) => AuthorizationService.hasPermission(currentUser, perm as any))
    ) {
      showToast?.(`Accès refusé : autorisation requise pour ${actionLabel}.`, 'error');
      return false;
    }
    return true;
  };

  // Tier 3 (Rule 4): A Blueprint is strictly virtual and NEVER owns physical Zone or Technician fields.
  const stripPhysicalBlueprintFields = (raw: Record<string, any>): Record<string, any> => {
    const {
      id_zone: _omitZone,
      id_zone_default: _omitZoneDef,
      technician: _omitTech,
      technicien: _omitTechnicien,
      technicien_responsable: _omitTechResp,
      ...virtualFields
    } = raw || {};
    return virtualFields;
  };

  const handleAddFamily = (newFam) => {
    if (!assertAssetPermission(['machine.create', 'equipment.create'], 'créer une famille machine')) {
      return false;
    }
    const codeNorm = String(newFam?.id_family || '').trim().toUpperCase();
    const libelleClean = String(newFam?.libelle || '').trim();
    if (!codeNorm || !libelleClean) {
      showToast?.('Veuillez renseigner le code et le libellé de la famille.', 'warning');
      return false;
    }
    const exists = (families || []).some(
      (f) => String(f?.id_family || '').trim().toUpperCase() === codeNorm
    );
    if (exists) {
      showToast?.(`Erreur : La famille "${codeNorm}" existe déjà.`, 'error');
      return false;
    }
    const normalized = { ...newFam, id_family: codeNorm, libelle: libelleClean };
    setFamilies((prev) => [...prev, normalized]);
    appendAuditEvent?.({
      actionType: 'FAMILY_CREATED',
      entityType: 'MACHINE_FAMILY',
      entityId: codeNorm,
      before: null,
      after: normalized,
    });
    return true;
  };

  const handleAddTemplate = (newTpl) => {
    if (!assertAssetPermission(['machine.create', 'equipment.create'], 'créer un modèle template')) {
      return false;
    }
    const codeNorm = String(newTpl?.id_templates || '').trim().toUpperCase();
    const libelleClean = String(newTpl?.libelle || '').trim();
    const familyNorm = String(newTpl?.id_family || '').trim().toUpperCase();
    if (!codeNorm || !libelleClean || !familyNorm) {
      showToast?.('Veuillez renseigner le code, le libellé et la famille du template.', 'warning');
      return false;
    }
    const exists = (templates || []).some(
      (t) => String(t?.id_templates || '').trim().toUpperCase() === codeNorm
    );
    if (exists) {
      showToast?.(`Erreur : Le template "${codeNorm}" existe déjà.`, 'error');
      return false;
    }
    const normalized = {
      ...newTpl,
      id_templates: codeNorm,
      libelle: libelleClean,
      id_family: familyNorm,
    };
    setTemplates((prev) => [...prev, normalized]);
    appendAuditEvent?.({
      actionType: 'TEMPLATE_CREATED',
      entityType: 'MACHINE_TEMPLATE',
      entityId: codeNorm,
      before: null,
      after: normalized,
    });
    return true;
  };

  const handleAddBlueprint = (newBlueprint) => {
    if (!assertAssetPermission(['machine.create', 'equipment.create'], 'créer un blueprint')) {
      return false;
    }
    const codeNorm = String(newBlueprint?.id_blueprint || '').trim().toUpperCase();
    if (!codeNorm) {
      showToast?.('Veuillez renseigner un code Blueprint valide.', 'warning');
      return false;
    }
    const existingList = blueprints || gmaoState.blueprints || [];
    if (existingList.some((b) => String(b?.id_blueprint || '').trim().toUpperCase() === codeNorm)) {
      showToast?.(`Erreur : Le Blueprint "${codeNorm}" existe déjà.`, 'error');
      return false;
    }
    const virtualPayload = stripPhysicalBlueprintFields(newBlueprint);
    const normalized: Record<string, any> = {
      ...virtualPayload,
      id_blueprint: codeNorm,
      preventivePlanItems: Array.isArray(virtualPayload?.preventivePlanItems)
        ? virtualPayload.preventivePlanItems
        : [],
      commonFailures: Array.isArray(virtualPayload?.commonFailures)
        ? virtualPayload.commonFailures
        : [],
    };
    setBlueprints((prev) => [...prev, normalized]);
    appendAuditEvent?.({
      actionType: 'BLUEPRINT_CREATED',
      entityType: 'BLUEPRINT',
      entityId: codeNorm,
      before: null,
      after: {
        id_blueprint: normalized.id_blueprint,
        libelle: normalized.libelle,
        id_family: normalized.id_family,
        id_templates: normalized.id_templates,
      },
    });
    showToast(`Blueprint "${normalized.id_blueprint}" ajouté avec succès !`);
    return true;
  };

  const handleUpdateBlueprint = (idOrObj, updated) => {
    if (!assertAssetPermission(['machine.edit', 'equipment.edit'], 'modifier un blueprint')) {
      return false;
    }
    const isObj = typeof idOrObj === 'object' && idOrObj !== null;
    const targetId = isObj ? idOrObj.id_blueprint : idOrObj;
    const payload = isObj ? idOrObj : updated;
    if (!targetId || !payload) return false;
    const targetNorm = String(targetId).trim().toUpperCase();
    const nextCodeNorm = String(payload.id_blueprint || targetId).trim().toUpperCase();
    if (!nextCodeNorm) {
      showToast?.('Veuillez renseigner un code Blueprint valide.', 'warning');
      return false;
    }
    const existingList = blueprints || gmaoState.blueprints || [];
    if (
      nextCodeNorm !== targetNorm &&
      existingList.some((b) => String(b?.id_blueprint || '').trim().toUpperCase() === nextCodeNorm)
    ) {
      showToast?.(`Renommage refusé : le Blueprint "${nextCodeNorm}" existe déjà.`, 'error');
      return false;
    }
    const oldBp = existingList.find(
      (b) => String(b?.id_blueprint || '').trim().toUpperCase() === targetNorm
    );
    const virtualPayload = stripPhysicalBlueprintFields(payload);

    setBlueprints((prev) =>
      prev.map((b) =>
        String(b?.id_blueprint || '').trim().toUpperCase() === targetNorm
          ? {
              ...stripPhysicalBlueprintFields(b),
              ...virtualPayload,
              id_blueprint: nextCodeNorm,
              preventivePlanItems: Array.isArray(virtualPayload.preventivePlanItems)
                ? virtualPayload.preventivePlanItems
                : Array.isArray(b.preventivePlanItems)
                ? b.preventivePlanItems
                : [],
              commonFailures: Array.isArray(virtualPayload.commonFailures)
                ? virtualPayload.commonFailures
                : Array.isArray(b.commonFailures)
                ? b.commonFailures
                : [],
            }
          : b
      )
    );

    if (nextCodeNorm !== targetNorm) {
      setMachines?.((prev) =>
        (prev || []).map((m) =>
          String(m?.id_blueprint || '').trim().toUpperCase() === targetNorm
            ? { ...m, id_blueprint: nextCodeNorm }
            : m
        )
      );
      gmaoState.setPreventiveTasks?.((prev) =>
        (prev || []).map((t) =>
          String(t?.id_blueprint || '').trim().toUpperCase() === targetNorm
            ? { ...t, id_blueprint: nextCodeNorm }
            : t
        )
      );
    }

    appendAuditEvent?.({
      actionType: 'BLUEPRINT_UPDATED',
      entityType: 'BLUEPRINT',
      entityId: nextCodeNorm,
      before: oldBp ? { id_blueprint: oldBp.id_blueprint, libelle: oldBp.libelle, revision: oldBp.revision, statut: oldBp.statut } : null,
      after: { id_blueprint: nextCodeNorm, libelle: virtualPayload.libelle, revision: virtualPayload.revision, statut: virtualPayload.statut },
    });
    showToast(`Blueprint "${nextCodeNorm}" mis à jour avec succès !`);
    return true;
  };

  const handleDeleteBlueprint = (id) => {
    if (!assertAssetPermission(['machine.delete', 'equipment.delete'], 'supprimer un blueprint')) {
      return false;
    }
    const targetNorm = String(id || '').trim().toUpperCase();
    const linkedMachines = (machines || []).filter(
      (m) => String(m?.id_blueprint || '').trim().toUpperCase() === targetNorm
    );
    const linkedTasks = (preventiveTasks || []).filter(
      (t) => String(t?.id_blueprint || '').trim().toUpperCase() === targetNorm
    );
    if (linkedMachines.length > 0 || linkedTasks.length > 0) {
      showToast(
        `Suppression refusée : Blueprint "${id}" est lié à ${linkedMachines.length} machine(s) et ${linkedTasks.length} tâche(s) préventive(s).`,
        'warning'
      );
      return false;
    }
    const existingList = blueprints || gmaoState.blueprints || [];
    const oldBp = existingList.find(
      (b) => String(b?.id_blueprint || '').trim().toUpperCase() === targetNorm
    );
    setBlueprints((prev) =>
      prev.filter((b) => String(b?.id_blueprint || '').trim().toUpperCase() !== targetNorm)
    );
    appendAuditEvent?.({
      actionType: 'BLUEPRINT_DELETED',
      entityType: 'BLUEPRINT',
      entityId: String(id || '').trim(),
      before: oldBp || { id_blueprint: id },
      after: null,
    });
    showToast(`Blueprint "${id}" supprimé avec succès !`, 'info');
    return true;
  };

  const handleApplyBlueprintPreventivePlan = (blueprint) => {
    if (!assertAssetPermission(['preventive.manage', 'machine.edit'], 'appliquer un plan préventif Blueprint')) {
      return { addedCount: 0, targetMachinesCount: 0 };
    }
    if (!blueprint) return { addedCount: 0, targetMachinesCount: 0 };
    const { addedTasks, updatedTasks, targetMachinesCount } = applyBlueprintPlanToActiveMachines(
      blueprint,
      machines,
      preventiveTasks,
      warehouseItems
    );
    if (targetMachinesCount === 0) {
      showToast(
        `Aucune machine active liée au Blueprint "${blueprint.id_blueprint}".`,
        'warning'
      );
      return { addedCount: 0, targetMachinesCount: 0 };
    }
    if (addedTasks.length === 0) {
      showToast(
        `Toutes les tâches du Blueprint "${blueprint.id_blueprint}" sont déjà appliquées aux ${targetMachinesCount} machine(s) active(s).`,
        'info'
      );
      return { addedCount: 0, targetMachinesCount };
    }
    gmaoState.setPreventiveTasks(updatedTasks);
    showToast(
      `${addedTasks.length} tâche(s) préventive(s) générée(s) pour ${targetMachinesCount} machine(s) active(s) liée(s) au Blueprint "${blueprint.id_blueprint}".`,
      'success'
    );
    return { addedCount: addedTasks.length, targetMachinesCount };
  };

  const handleAddZone = (newZone) => {
    const currentUser = new AuthService().getCurrentUser();
    if (currentUser && !AuthorizationService.hasPermission(currentUser, 'zone.create')) {
      showToast?.('Accès refusé : autorisation requise pour créer une zone.', 'error');
      return false;
    }
    const cleanId = String(newZone?.id_zone || '').trim().toUpperCase();
    const cleanCode = String(newZone?.code_zone || newZone?.code || cleanId).trim().toUpperCase();
    const cleanLibelle = String(newZone?.libelle || '').trim();
    if (!cleanId || !cleanLibelle) {
      showToast?.('Veuillez renseigner identifiant et libellé de la zone.', 'warning');
      return false;
    }
    const duplicate = (zones || []).some((z) => {
      const zId = String(z?.id_zone || '').trim().toUpperCase();
      const zCode = String(z?.code_zone || z?.code || '').trim().toUpperCase();
      return zId === cleanId || (cleanCode && (zCode === cleanCode || zId === cleanCode));
    });
    if (duplicate) {
      showToast?.(`Une zone avec l'identifiant "${cleanId}" ou le code "${cleanCode}" existe déjà.`, 'warning');
      return false;
    }
    const normalizedZone = {
      ...newZone,
      id_zone: cleanId,
      code_zone: cleanCode,
      libelle: cleanLibelle,
    };
    setZones((prev) => [...prev, normalizedZone]);
    appendAuditEvent?.({
      actionType: 'ZONE_CREATED',
      entityType: 'ZONE',
      entityId: cleanId,
      before: null,
      after: normalizedZone,
    });
    return true;
  };

  const complexHandlers = useAppComplexHandlers({
    zones,
    setZones,
    operations,
    setOperations,
    technicians,
    setTechnicians,
    machines,
    setMachines,
    mouvements,
    setMouvements,
    types,
    setTypes,
    rawStock,
    setRawStock,
    designations,
    setDesignations,
    families,
    setFamilies,
    templates,
    setTemplates,
    compGroups,
    setCompGroups,
    compFamilies,
    setCompFamilies,
    compTemplates,
    setCompTemplates,
    partGroups,
    setPartGroups,
    partTypes,
    setPartTypes,
    partDesignations,
    setPartDesignations,
    warehouseItems,
    setWarehouseItems,
    blueprints: blueprints || gmaoState.blueprints || [],
    setBlueprints,
    sortiesExterne: gmaoState.sortiesExterne || [],
    setSortiesExterne: gmaoState.setSortiesExterne,
    sortieDemands: gmaoState.sortieDemands || [],
    setSortieDemands: gmaoState.setSortieDemands,
    replenishmentOrders: gmaoState.replenishmentOrders || [],
    setReplenishmentOrders: gmaoState.setReplenishmentOrders,
    preventiveTasks,
    setPreventiveTasks: gmaoState.setPreventiveTasks,
    preventiveExecutions: gmaoState.preventiveExecutions || [],
    setPreventiveExecutions: gmaoState.setPreventiveExecutions,
    meterReadings: meterReadings || [],
    setMeterReadings,
    machineDocuments: gmaoState.machineDocuments || [],
    setMachineDocuments: gmaoState.setMachineDocuments,
    correctiveInterventions,
    setCorrectiveInterventions: gmaoState.setCorrectiveInterventions,
    machineElementsLedger: machineElementsLedger || [],
    setMachineElementsLedger: gmaoState.setMachineElementsLedger,
    appendAuditEvent,
    showToast,
    setCurrentTab,
  });

  return {
    ...complexHandlers,
    setMachines,
    setZones,
    setTechnicians,
    setOperations,
    setRawStock,
    setMouvements,
    setTypes,
    setFamilies,
    setTemplates,
    setPreventiveTasks: gmaoState.setPreventiveTasks,
    setCorrectiveInterventions: gmaoState.setCorrectiveInterventions,
    handleAddCompGroup,
    handleAddPartGroup,
    handleAddCompFamily,
    handleAddCompTemplate,
    handleAddPartType,
    handleAddPartDesignation,
    handleAddType,
    handleAddDesignation,
    handleAddFamily,
    handleAddTemplate,
    handleAddBlueprint,
    handleUpdateBlueprint,
    handleDeleteBlueprint,
    handleApplyBlueprintPreventivePlan,
    handleAddZone,
  };
}
