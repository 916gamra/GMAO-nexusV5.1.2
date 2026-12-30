import { startTransition } from 'react';
import { SparePartApplicationService } from '../application/services/SparePartApplicationService';
import { MachineApplicationService } from '../application/services/MachineApplicationService';
import { TaskApplicationService } from '../application/services/TaskApplicationService';
import { Logger } from '../core/logger/LoggerService';
import { movementRepository } from '../application/MovementRepository';
import { dataIntegrityService } from '../services/dataIntegrityService';
import {
  reconcileMakerCheckerOnMovementDelete,
  reconcileMakerCheckerOnMovementUpdate,
} from '../core/security/auditLockReconciliation';
import {
  isArchivedMachine,
  transitionMachineLifecycle,
} from '../utils/activeMachines';
import {
  evaluateParentArchivePolicy,
  wouldCreateHierarchyCycle,
} from '../utils/assetHierarchy';
import { AuthService } from '../core/security/AuthService';
import { AuthorizationService } from '../core/security/AuthorizationService';
import { safeId } from '../utils/safeId';
import { reconcileTechnicianReassignment } from '../application/services/ZoneEquipmentPhaseCService';
import { isArchivedPersonnel } from '../application/services/ZoneOperationalAnalyticsService';
import {
  instantiatePmTasksFromCompTemplate,
  isWarehouseComponentMountedOnMachine,
  resolveCompTemplateId,
} from '../application/services/preventive/ComponentTemplateInheritanceService';
import { StockCalculationService } from '../domain/pdr/services/StockCalculationService';
import { loadWorkspaceProfile } from '../core/workspace/workspaceProfile';

export function useAppComplexHandlers({
  zones, setZones,
  operations, setOperations,
  technicians, setTechnicians,
  machines, _machines, setMachines,
  mouvements, setMouvements,
  types = [], setTypes,
  rawStock, setRawStock,
  designations = [], setDesignations,
  families = [],
  setFamilies,
  templates = [],
  setTemplates,
  compGroups = [],
  setCompGroups,
  compFamilies = [],
  setCompFamilies,
  compTemplates = [],
  setCompTemplates,
  setPartGroups,
  partTypes: _partTypes = [],
  setPartTypes,
  partDesignations = [],
  setPartDesignations,
  warehouseItems = [],
  setWarehouseItems,
  blueprints = [],
  setBlueprints,
  sortiesExterne = [],
  setSortiesExterne,
  sortieDemands = [],
  setSortieDemands,
  replenishmentOrders = [],
  preventiveTasks = [],
  setPreventiveTasks,
  preventiveExecutions = [],
  setPreventiveExecutions,
  meterReadings = [],
  setMeterReadings,
  machineDocuments = [],
  setMachineDocuments,
  correctiveInterventions = [],
  setCorrectiveInterventions,
  machineElementsLedger = [],
  setMachineElementsLedger,
  appendAuditEvent,
  showToast,
  setCurrentTab,
}: Record<string, any>) {
  const activeMachines = machines || _machines || [];

  const assertPdrPermission = (permission: string, actionLabel: string): boolean => {
    const currentUser = new AuthService().getCurrentUser();
    if (currentUser && !AuthorizationService.hasPermission(currentUser, permission as any)) {
      showToast?.(`Accès refusé : autorisation requise pour ${actionLabel}.`, 'error');
      return false;
    }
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

  const validateMachineParentAssignment = (
    machineCodeNorm: string,
    rawParentId: unknown
  ): { ok: boolean; normalizedParentId: string | null } => {
    const nextParentNorm = String(rawParentId ?? '').trim().toUpperCase();
    if (!nextParentNorm) {
      return { ok: true, normalizedParentId: null };
    }
    if (machineCodeNorm && nextParentNorm === machineCodeNorm) {
      showToast?.(
        `Rattachement refusé : la machine "${machineCodeNorm}" ne peut pas être son propre parent.`,
        'error'
      );
      return { ok: false, normalizedParentId: null };
    }
    const parentMachine = (activeMachines || []).find(
      (m) => String(m?.id_machine_registered || m?.id || '').trim().toUpperCase() === nextParentNorm
    );
    if (parentMachine && isArchivedMachine(parentMachine)) {
      showToast?.(
        `Rattachement refusé : l'équipement parent "${nextParentNorm}" est archivé.`,
        'error'
      );
      return { ok: false, normalizedParentId: null };
    }
    if (
      machineCodeNorm &&
      wouldCreateHierarchyCycle(activeMachines || [], machineCodeNorm, nextParentNorm)
    ) {
      showToast?.(
        `Rattachement refusé : le lien "${machineCodeNorm}" → "${nextParentNorm}" créerait une boucle hiérarchique.`,
        'error'
      );
      return { ok: false, normalizedParentId: null };
    }
    return { ok: true, normalizedParentId: nextParentNorm };
  };

  const findPdrReferenceDependencies = (refNorm: string): { hasAny: boolean; reasons: string[] } => {
    if (!refNorm) return { hasAny: false, reasons: [] };
    const reasons: string[] = [];

    const hasMovements = (mouvements || []).some(
      (m: any) => String(m?.ref || m?.code_article || '').trim().toUpperCase() === refNorm
    );
    if (hasMovements) reasons.push('mouvements de stock');

    const hasSortieDemands = (sortieDemands || []).some(
      (sd: any) =>
        String(sd?.ref || '').trim().toUpperCase() === refNorm ||
        (Array.isArray(sd?.items) &&
          sd.items.some((it: any) => String(it?.ref || '').trim().toUpperCase() === refNorm))
    );
    if (hasSortieDemands) reasons.push('demandes de sortie');

    const hasCorrective = (correctiveInterventions || []).some((ci: any) => {
      if (String(ci?.ref_pdr || ci?.ref || '').trim().toUpperCase() === refNorm) return true;
      const parts = [
        ...(Array.isArray(ci?.pieces_consommees) ? ci.pieces_consommees : []),
        ...(Array.isArray(ci?.pieces_utilisees) ? ci.pieces_utilisees : []),
      ];
      if (parts.some((p: any) => String(p?.ref || p?.code || p?.code_pdr || '').trim().toUpperCase() === refNorm)) {
        return true;
      }
      if (Array.isArray(ci?.pdr_refs) && ci.pdr_refs.some((r: any) => String(r || '').trim().toUpperCase() === refNorm)) {
        return true;
      }
      return false;
    });
    if (hasCorrective) reasons.push('interventions correctives');

    const hasPreventiveExecs = (preventiveExecutions || []).some((pe: any) => {
      const parts = [
        ...(Array.isArray(pe?.pieces_consommees) ? pe.pieces_consommees : []),
        ...(Array.isArray(pe?.pieces_utilisees) ? pe.pieces_utilisees : []),
        ...(Array.isArray(pe?.pdr_consommees) ? pe.pdr_consommees : []),
      ];
      return parts.some((p: any) => String(p?.ref || p?.code || p?.code_pdr || '').trim().toUpperCase() === refNorm);
    });
    if (hasPreventiveExecs) reasons.push('exécutions préventives');

    const hasReplenishment = (replenishmentOrders || []).some((po: any) => {
      if (String(po?.ref || po?.code_article || '').trim().toUpperCase() === refNorm) return true;
      if (
        Array.isArray(po?.items) &&
        po.items.some((it: any) => String(it?.ref || it?.code_article || '').trim().toUpperCase() === refNorm)
      ) {
        return true;
      }
      return false;
    });
    if (hasReplenishment) reasons.push('commandes de réapprovisionnement');

    const hasMachineBom = (machineElementsLedger || []).some((el: any) => {
      const candidates = [el?.ref, el?.id_pdr, el?.code_pdr, el?.pdr_ref];
      return candidates.some((c) => String(c || '').trim().toUpperCase() === refNorm);
    });
    if (hasMachineBom) reasons.push('nomenclatures machines (BOM)');

    return { hasAny: reasons.length > 0, reasons };
  };
  const handleUpdateZone = (id, updatedZone) => {
    if (!assertPdrPermission('zone.edit', 'modifier une zone')) return false;
    const targetIdNorm = String(id || '').trim().toUpperCase();
    const oldZone = (zones || []).find(
      (z) =>
        String(z?.id_zone || '').trim().toUpperCase() === targetIdNorm ||
        String(z?.code_zone || z?.code || '').trim().toUpperCase() === targetIdNorm
    );
    const oldZoneId = String(oldZone?.id_zone || id || '').trim();
    const oldZoneIdNorm = oldZoneId.toUpperCase();
    const oldCodeNorm = String(oldZone?.code_zone || oldZone?.code || oldZoneId).trim().toUpperCase();

    const nextZoneId = String(updatedZone?.id_zone || oldZoneId).trim().toUpperCase();
    const nextCodeZone = String(
      updatedZone?.code_zone || updatedZone?.code || oldZone?.code_zone || nextZoneId
    )
      .trim()
      .toUpperCase();
    const nextLibelle = String(updatedZone?.libelle || oldZone?.libelle || '').trim();

    if (!nextZoneId || !nextLibelle) {
      showToast?.("L'identifiant et le libellé de zone sont obligatoires.", 'warning');
      return false;
    }

    const hasCollision = (zones || []).some((z) => {
      const zIdNorm = String(z?.id_zone || '').trim().toUpperCase();
      const zCodeNorm = String(z?.code_zone || z?.code || '').trim().toUpperCase();
      const isSelf = zIdNorm === oldZoneIdNorm || (oldCodeNorm && zCodeNorm === oldCodeNorm);
      if (isSelf) return false;
      return zIdNorm === nextZoneId || (nextCodeZone && zCodeNorm === nextCodeZone);
    });
    if (hasCollision) {
      showToast?.(
        `Impossible de renommer : l'identifiant "${nextZoneId}" ou le code "${nextCodeZone}" existe déjà.`,
        'warning'
      );
      return false;
    }

    const normalizedUpdated = {
      ...oldZone,
      ...updatedZone,
      id_zone: nextZoneId,
      code_zone: nextCodeZone,
      libelle: nextLibelle,
    };

    setZones((prev) =>
      (prev || []).map((z) => {
        const zIdNorm = String(z?.id_zone || '').trim().toUpperCase();
        return zIdNorm === oldZoneIdNorm || z?.id_zone === id ? normalizedUpdated : z;
      })
    );

    const matchesOldZone = (val: unknown) => {
      const v = String(val || '').trim().toUpperCase();
      return Boolean(v && (v === oldZoneIdNorm || (oldCodeNorm && v === oldCodeNorm)));
    };

    if (oldZoneIdNorm && oldZoneIdNorm !== nextZoneId) {
      setTechnicians((prev) =>
        (prev || []).map((t) =>
          matchesOldZone(t?.id_zone) ? { ...t, id_zone: nextZoneId } : t
        )
      );
      setOperations((prev) =>
        (prev || []).map((o) => {
          const hasZoneInArr = Array.isArray(o?.zones) && o.zones.some((zId) => matchesOldZone(zId));
          const zoneTokens = String(o?.id_zone || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          const hasZoneInStr = zoneTokens.some((tok) => matchesOldZone(tok));
          if (!hasZoneInArr && !hasZoneInStr) return o;
          const nextZones = hasZoneInArr
            ? o.zones.map((zId) => (matchesOldZone(zId) ? nextZoneId : zId))
            : o.zones;
          const nextStr = zoneTokens
            .map((tok) => (matchesOldZone(tok) ? nextZoneId : tok))
            .join(', ');
          return {
            ...o,
            id_zone: nextStr || (nextZones ? nextZones.join(', ') : nextZoneId),
            ...(nextZones ? { zones: nextZones } : {}),
          };
        })
      );
      setMachines((prev) =>
        (prev || []).map((m) =>
          matchesOldZone(m?.id_zone_default) || matchesOldZone(m?.id_zone)
            ? {
                ...m,
                ...(matchesOldZone(m?.id_zone_default) ? { id_zone_default: nextZoneId } : {}),
                ...(matchesOldZone(m?.id_zone) ? { id_zone: nextZoneId } : {}),
              }
            : m
        )
      );
      setWarehouseItems?.((prev) =>
        (prev || []).map((w) =>
          matchesOldZone(w?.id_zone) || matchesOldZone(w?.id_zone_default)
            ? {
                ...w,
                ...(matchesOldZone(w?.id_zone) ? { id_zone: nextZoneId } : {}),
                ...(matchesOldZone(w?.id_zone_default) ? { id_zone_default: nextZoneId } : {}),
              }
            : w
        )
      );
      setMouvements((prev) =>
        (prev || []).map((m) =>
          matchesOldZone(m?.id_zone) ? { ...m, id_zone: nextZoneId } : m
        )
      );
      setPreventiveTasks?.((prev) =>
        (prev || []).map((pt) =>
          matchesOldZone(pt?.id_zone) ? { ...pt, id_zone: nextZoneId } : pt
        )
      );
      setPreventiveExecutions?.((prev) =>
        (prev || []).map((ex) =>
          matchesOldZone(ex?.id_zone) ? { ...ex, id_zone: nextZoneId } : ex
        )
      );
      setCorrectiveInterventions?.((prev) =>
        (prev || []).map((ci) =>
          matchesOldZone(ci?.id_zone) || matchesOldZone(ci?.zone)
            ? {
                ...ci,
                ...(matchesOldZone(ci?.id_zone) ? { id_zone: nextZoneId } : {}),
                ...(matchesOldZone(ci?.zone) ? { zone: nextZoneId } : {}),
              }
            : ci
        )
      );
      setSortieDemands?.((prev) =>
        (prev || []).map((sd) =>
          matchesOldZone(sd?.id_zone) ? { ...sd, id_zone: nextZoneId } : sd
        )
      );
      setMachineElementsLedger?.((prev) =>
        (prev || []).map((el) =>
          matchesOldZone(el?.id_zone) ? { ...el, id_zone: nextZoneId } : el
        )
      );
      try {
        new AuthService().cascadeZoneRename(oldZoneIdNorm, nextZoneId);
      } catch {
        // Non-blocking storage sync fallback
      }
    }

    appendAuditEvent?.({
      actionType: 'ZONE_UPDATED',
      entityType: 'ZONE',
      entityId: nextZoneId,
      before: oldZone || { id_zone: id },
      after: normalizedUpdated,
    });
    return true;
  };
  const handleDeleteZone = (id) => {
    if (!assertPdrPermission('zone.delete', 'supprimer une zone')) return false;
    const targetZone = (zones || []).find((z) => z.id_zone === id || z.code_zone === id);
    const resolvedId = String(targetZone?.id_zone || targetZone?.code_zone || id || '').trim();
    const zIdNorm = String(targetZone?.id_zone || id || '').trim().toUpperCase();
    const zCodeNorm = String(targetZone?.code_zone || targetZone?.code || id || '').trim().toUpperCase();
    const matchesZoneToken = (val: unknown) => {
      const v = String(val || '').trim().toUpperCase();
      if (!v || v === 'ALL') return false;
      return Boolean((zIdNorm && v === zIdNorm) || (zCodeNorm && v === zCodeNorm));
    };
    const matchesZone = (val: unknown) => {
      const raw = String(val || '').trim();
      if (!raw) return false;
      return raw.split(',').some((token) => matchesZoneToken(token));
    };
    const machinesCount = activeMachines.filter(
      (m) => matchesZone(m.id_zone_default) || matchesZone(m.id_zone)
    ).length;
    const techsCount = (technicians || []).filter((t) => matchesZone(t.id_zone)).length;
    const opsCount = (operations || []).filter(
      (o) =>
        matchesZone(o.id_zone) ||
        (Array.isArray(o.zones) && o.zones.some((zId) => matchesZone(zId)))
    ).length;
    const warehouseCount = (warehouseItems || []).filter(
      (w: any) => matchesZone(w.id_zone_default) || matchesZone(w.id_zone)
    ).length;
    const correctiveCount = (correctiveInterventions || []).filter(
      (ci: any) => matchesZone(ci?.id_zone) || matchesZone(ci?.zone)
    ).length;
    const preventiveTasksCount = (preventiveTasks || []).filter((pt: any) =>
      matchesZone(pt?.id_zone)
    ).length;
    const preventiveExecsCount = (preventiveExecutions || []).filter((ex: any) =>
      matchesZone(ex?.id_zone)
    ).length;
    const mouvementsCount = (mouvements || []).filter((m: any) => matchesZone(m?.id_zone)).length;
    const sortieDemandsCount = (sortieDemands || []).filter((sd: any) =>
      matchesZone(sd?.id_zone)
    ).length;
    const bomLedgerCount = (machineElementsLedger || []).filter((el: any) =>
      matchesZone(el?.id_zone)
    ).length;

    const depParts: string[] = [];
    if (machinesCount > 0) depParts.push(`${machinesCount} machine(s)`);
    if (techsCount > 0) depParts.push(`${techsCount} technicien(s)`);
    if (opsCount > 0) depParts.push(`${opsCount} opérateur(s)/responsable(s)`);
    if (warehouseCount > 0) depParts.push(`${warehouseCount} article(s) entrepôt`);
    if (correctiveCount > 0) depParts.push(`${correctiveCount} BT correctif(s)`);
    if (preventiveTasksCount > 0) depParts.push(`${preventiveTasksCount} tâche(s) PM`);
    if (preventiveExecsCount > 0) depParts.push(`${preventiveExecsCount} exécution(s) PM`);
    if (mouvementsCount > 0) depParts.push(`${mouvementsCount} mouvement(s)`);
    if (sortieDemandsCount > 0) depParts.push(`${sortieDemandsCount} demande(s) de sortie`);
    if (bomLedgerCount > 0) depParts.push(`${bomLedgerCount} élément(s) BOM`);

    if (depParts.length > 0) {
      showToast?.(
        `Suppression refusée : la zone ${resolvedId} est référencée par ${depParts.join(', ')}. Réaffectez ou détachez ces enregistrements d'abord.`,
        'warning'
      );
      return false;
    }
    setZones((prev) =>
      (prev || []).filter((z) => !matchesZoneToken(z?.id_zone) && !matchesZoneToken(z?.code_zone || z?.code))
    );
    appendAuditEvent?.({
      actionType: 'ZONE_DELETED',
      entityType: 'ZONE',
      entityId: resolvedId,
      before: targetZone || { id_zone: resolvedId },
      after: null,
    });
    showToast?.(`Zone ${resolvedId} supprimée.`, 'info');
    return true;
  };

  const handleUpdateOperation = (id, updatedOp) => {
    if (!assertPdrPermission('users.manage', 'modifier un opérateur ou responsable')) return false;
    const oldOp = (operations || []).find((o) => o.id_operation === id || o.id === id);
    setOperations((prev) =>
      (prev || []).map((o) => (o.id_operation === id || o.id === id ? updatedOp : o))
    );
    if (oldOp && oldOp.nom && updatedOp?.nom && oldOp.nom !== updatedOp.nom) {
      const oldName = oldOp.nom;
      const newName = updatedOp.nom;
      setMouvements((prev) =>
        (prev || []).map((m) =>
          m.operation === oldName || m.demandeur === oldName
            ? {
                ...m,
                ...(m.operation === oldName ? { operation: newName } : {}),
                ...(m.demandeur === oldName ? { demandeur: newName } : {}),
              }
            : m
        )
      );
      setCorrectiveInterventions?.((prev) =>
        (prev || []).map((ci) =>
          ci?.demandeur === oldName ||
          ci?.intervenant === oldName ||
          ci?.submitted_by_name === oldName
            ? {
                ...ci,
                ...(ci?.demandeur === oldName ? { demandeur: newName } : {}),
                ...(ci?.intervenant === oldName ? { intervenant: newName } : {}),
                ...(ci?.submitted_by_name === oldName ? { submitted_by_name: newName } : {}),
              }
            : ci
        )
      );
      setPreventiveTasks?.((prev) =>
        (prev || []).map((pt) =>
          pt?.responsable === oldName ? { ...pt, responsable: newName } : pt
        )
      );
      setPreventiveExecutions?.((prev) =>
        (prev || []).map((ex) =>
          ex?.executorName === oldName || ex?.technicien === oldName
            ? {
                ...ex,
                ...(ex?.executorName === oldName ? { executorName: newName } : {}),
                ...(ex?.technicien === oldName ? { technicien: newName } : {}),
              }
            : ex
        )
      );
      setSortiesExterne?.((prev) =>
        (prev || []).map((se) =>
          se?.technicien_demontage === oldName || se?.technicien_montage === oldName
            ? {
                ...se,
                ...(se?.technicien_demontage === oldName ? { technicien_demontage: newName } : {}),
                ...(se?.technicien_montage === oldName ? { technicien_montage: newName } : {}),
              }
            : se
        )
      );
      setSortieDemands?.((prev) =>
        (prev || []).map((sd) =>
          sd?.demandeur_nom === oldName || sd?.technicien_nom === oldName
            ? {
                ...sd,
                ...(sd?.demandeur_nom === oldName ? { demandeur_nom: newName } : {}),
                ...(sd?.technicien_nom === oldName ? { technicien_nom: newName } : {}),
              }
            : sd
        )
      );
    }
    appendAuditEvent?.({
      actionType: 'OPERATION_UPDATED',
      entityType: 'OPERATION',
      entityId: String(updatedOp?.id_operation || id || '').trim(),
      before: oldOp || { id_operation: id },
      after: updatedOp,
    });
  };
  const handleDeleteOperation = (id): 'ARCHIVED' | 'DELETED' | 'DENIED' => {
    if (!assertPdrPermission('users.manage', 'archiver ou supprimer un opérateur/responsable')) {
      return 'DENIED';
    }
    const targetOp = (operations || []).find((o) => o.id_operation === id || o.id === id);
    const opName = String(targetOp?.nom || targetOp?.name || id || '').trim();
    const opIdNorm = String(id || '').trim().toUpperCase();
    const opNameNorm = opName.toUpperCase();

    const matchesOpRef = (val: unknown) => {
      const v = String(val || '').trim().toUpperCase();
      return Boolean(v && (v === opIdNorm || (opNameNorm && v === opNameNorm)));
    };

    const hasMovements = (mouvements || []).some(
      (m) =>
        matchesOpRef(m?.operation) ||
        matchesOpRef(m?.demandeur) ||
        matchesOpRef(m?.responsable) ||
        matchesOpRef(m?.technicien)
    );
    const hasCorrective = (correctiveInterventions || []).some(
      (ci) =>
        matchesOpRef(ci?.demandeur) ||
        matchesOpRef(ci?.intervenant) ||
        matchesOpRef(ci?.submitted_by_id) ||
        matchesOpRef(ci?.submitted_by_name) ||
        matchesOpRef(ci?.validated_by_id)
    );
    const hasPreventiveTasks = (preventiveTasks || []).some(
      (pt) => matchesOpRef(pt?.responsable) || matchesOpRef(pt?.technicien)
    );
    const hasPreventiveExecs = (preventiveExecutions || []).some(
      (ex) =>
        matchesOpRef(ex?.executorName) ||
        matchesOpRef(ex?.technicien) ||
        matchesOpRef(ex?.id_technicien)
    );
    const hasExternalSorties = (sortiesExterne || []).some(
      (se) =>
        matchesOpRef(se?.technicien_demontage) || matchesOpRef(se?.technicien_montage)
    );
    const hasSortieDemands = (sortieDemands || []).some(
      (sd) =>
        matchesOpRef(sd?.demandeur_id) ||
        matchesOpRef(sd?.demandeur_nom) ||
        matchesOpRef(sd?.technicien_id) ||
        matchesOpRef(sd?.technicien_nom) ||
        matchesOpRef(sd?.validated_by_id)
    );

    if (
      hasMovements ||
      hasCorrective ||
      hasPreventiveTasks ||
      hasPreventiveExecs ||
      hasExternalSorties ||
      hasSortieDemands
    ) {
      const archivedPayload = {
        ...(targetOp || { id_operation: id }),
        is_active: false,
        actif: false,
        statut: 'ARCHIVE',
        date_archivage: new Date().toISOString(),
      };
      setOperations((prev) =>
        prev.map((o) =>
          o.id_operation === id || o.id === id
            ? archivedPayload
            : o
        )
      );
      appendAuditEvent?.({
        actionType: 'OPERATION_ARCHIVED',
        entityType: 'OPERATION',
        entityId: String(id || '').trim(),
        before: targetOp || { id_operation: id },
        after: archivedPayload,
      });
      showToast?.(
        `Membre ${opName} archivé (désactivé) pour préserver l'historique des opérations et interventions.`,
        'info'
      );
      return 'ARCHIVED';
    }

    setOperations((prev) => prev.filter((o) => o.id_operation !== id && o.id !== id));
    appendAuditEvent?.({
      actionType: 'OPERATION_DELETED',
      entityType: 'OPERATION',
      entityId: String(id || '').trim(),
      before: targetOp || { id_operation: id },
      after: null,
    });
    showToast?.(`Membre ${opName} supprimé avec succès.`, 'success');
    return 'DELETED';
  };

  const handleUpdateMachine = (id, updatedMch) => {
    if (!assertAssetPermission(['machine.edit', 'equipment.edit'], 'modifier un équipement')) {
      return false;
    }
    const oldCodeNorm = String(id || '').trim().toUpperCase();
    const newId = String(updatedMch?.id_machine_registered || id || '').trim();
    const newCodeNorm = newId.toUpperCase();
    const newName = updatedMch?.designation || updatedMch?.nom;

    if (!newCodeNorm) {
      showToast?.('Erreur : Le code équipement est obligatoire.', 'warning');
      return false;
    }

    if (oldCodeNorm && newCodeNorm !== oldCodeNorm) {
      const collision = (activeMachines || []).some(
        (m) => String(m?.id_machine_registered || m?.id || '').trim().toUpperCase() === newCodeNorm
      );
      if (collision) {
        showToast?.(
          `Renommage refusé : le code équipement "${newCodeNorm}" existe déjà dans le parc.`,
          'error'
        );
        return false;
      }
    }

    const existingMachine = (activeMachines || []).find(
      (m) => String(m?.id_machine_registered || m?.id || '').trim().toUpperCase() === oldCodeNorm
    );

    const candidateParentRaw =
      updatedMch?.parent_id !== undefined
        ? updatedMch.parent_id
        : updatedMch?.id_parent !== undefined
        ? updatedMch.id_parent
        : existingMachine?.parent_id ?? existingMachine?.id_parent ?? null;
    const parentValidation = validateMachineParentAssignment(oldCodeNorm || newCodeNorm, candidateParentRaw);
    if (!parentValidation.ok) {
      return false;
    }
    if (newCodeNorm !== oldCodeNorm && parentValidation.normalizedParentId === newCodeNorm) {
      showToast?.(
        `Rattachement refusé : la machine "${newCodeNorm}" ne peut pas être son propre parent.`,
        'error'
      );
      return false;
    }

    const sanitizedUpdatedMch = {
      ...updatedMch,
      id_machine_registered: newId,
      ...(updatedMch?.parent_id !== undefined || updatedMch?.id_parent !== undefined
        ? {
            parent_id: parentValidation.normalizedParentId,
            id_parent: parentValidation.normalizedParentId,
          }
        : {}),
    };

    const prevStatusStr = String(existingMachine?.status || existingMachine?.statut || 'En Service').trim();
    const nextStatusStr = String(sanitizedUpdatedMch?.status || sanitizedUpdatedMch?.statut || prevStatusStr).trim();
    const wasArchived = isArchivedMachine(existingMachine);
    const targetArchived = isArchivedMachine({
      ...sanitizedUpdatedMch,
      status: nextStatusStr,
      statut: nextStatusStr,
    });

    const effectiveTargetStatus = targetArchived ? 'ARCHIVEE' : nextStatusStr;
    const statusOrLifecycleChanged =
      existingMachine &&
      (wasArchived !== targetArchived ||
        prevStatusStr.toUpperCase() !== effectiveTargetStatus.toUpperCase());

    let finalMachinePayload = sanitizedUpdatedMch;
    if (statusOrLifecycleChanged) {
      const transition = transitionMachineLifecycle({
        machine: { ...existingMachine, ...sanitizedUpdatedMch, status: prevStatusStr },
        targetStatus: effectiveTargetStatus,
        preventiveTasks,
        reason: targetArchived
          ? 'Archivage machine via fiche équipement'
          : wasArchived
          ? 'Réactivation machine via fiche équipement'
          : `Changement de statut vers ${effectiveTargetStatus}`,
      });
      finalMachinePayload = transition.updatedMachine;

      if (transition.suspendedTasksCount > 0 || transition.restoredTasksCount > 0) {
        setPreventiveTasks?.(transition.updatedPreventiveTasks);
      }

      if (targetArchived) {
        showToast?.(
          `Machine ${newId} archivée (${transition.suspendedTasksCount} tâche(s) préventive(s) suspendue(s)).`,
          'info'
        );
      } else if (wasArchived) {
        showToast?.(
          `Machine ${newId} réactivée en statut « ${effectiveTargetStatus} » (${transition.restoredTasksCount} tâche(s) préventive(s) réactivée(s)).`,
          'success'
        );
      }
    }

    setMachines((prev) => {
      const parentArchiveTriggered = targetArchived && !wasArchived;
      return (prev || []).map((m) => {
        const mCodeNorm = String(m?.id_machine_registered || m?.id || '').trim().toUpperCase();
        if (mCodeNorm === oldCodeNorm || m.id_machine_registered === id) {
          return finalMachinePayload;
        }
        const mParentNorm = String(m?.parent_id ?? m?.id_parent ?? '').trim().toUpperCase();
        if (!mParentNorm || mParentNorm !== oldCodeNorm) {
          return m;
        }
        if (parentArchiveTriggered && !isArchivedMachine(m)) {
          return {
            ...m,
            previous_parent_id: m.previous_parent_id || oldCodeNorm,
            parent_id: null,
            id_parent: null,
          };
        }
        if (oldCodeNorm && newCodeNorm && oldCodeNorm !== newCodeNorm) {
          return {
            ...m,
            parent_id: newCodeNorm,
            id_parent: newCodeNorm,
          };
        }
        return m;
      });
    });

    if (
      existingMachine &&
      (statusOrLifecycleChanged ||
        existingMachine.id_zone_default !== finalMachinePayload?.id_zone_default ||
        existingMachine.technician !== finalMachinePayload?.technician ||
        existingMachine.parent_id !== finalMachinePayload?.parent_id ||
        existingMachine.id_family !== finalMachinePayload?.id_family ||
        existingMachine.id_templates !== finalMachinePayload?.id_templates ||
        existingMachine.id_blueprint !== finalMachinePayload?.id_blueprint ||
        existingMachine.designation !== finalMachinePayload?.designation ||
        Number(existingMachine.cout_arret_horaire || 0) !==
          Number(finalMachinePayload?.cout_arret_horaire || 0) ||
        Number(existingMachine.valeur_acquisition || 0) !==
          Number(finalMachinePayload?.valeur_acquisition || 0) ||
        (existingMachine.regime_travail || '2x8') !==
          (finalMachinePayload?.regime_travail || '2x8') ||
        oldCodeNorm !== newCodeNorm)
    ) {
      appendAuditEvent?.({
        actionType: 'MACHINE_UPDATED',
        entityType: 'MACHINE',
        entityId: String(newId || id || '').trim(),
        before: {
          id_machine_registered: existingMachine.id_machine_registered,
          designation: existingMachine.designation,
          status: existingMachine.status ?? existingMachine.statut,
          is_active: existingMachine.is_active,
          id_zone_default: existingMachine.id_zone_default,
          technician: existingMachine.technician,
          parent_id: existingMachine.parent_id ?? null,
          id_family: existingMachine.id_family,
          id_templates: existingMachine.id_templates,
          id_blueprint: existingMachine.id_blueprint,
          cout_arret_horaire: existingMachine.cout_arret_horaire ?? 0,
          valeur_acquisition: existingMachine.valeur_acquisition ?? 0,
          regime_travail: existingMachine.regime_travail ?? '2x8',
        },
        after: {
          id_machine_registered: newId,
          designation: finalMachinePayload?.designation,
          status: finalMachinePayload?.status ?? finalMachinePayload?.statut,
          is_active: finalMachinePayload?.is_active,
          id_zone_default: finalMachinePayload?.id_zone_default,
          technician: finalMachinePayload?.technician,
          parent_id: finalMachinePayload?.parent_id ?? null,
          id_family: finalMachinePayload?.id_family,
          id_templates: finalMachinePayload?.id_templates,
          id_blueprint: finalMachinePayload?.id_blueprint,
          cout_arret_horaire: finalMachinePayload?.cout_arret_horaire ?? 0,
          valeur_acquisition: finalMachinePayload?.valeur_acquisition ?? 0,
          regime_travail: finalMachinePayload?.regime_travail ?? '2x8',
        },
      });
    }

    if (oldCodeNorm && newCodeNorm && oldCodeNorm !== newCodeNorm) {
      const matchesOldMachine = (val: unknown) =>
        String(val || '').trim().toUpperCase() === oldCodeNorm;

      setMouvements?.((prev) =>
        (prev || []).map((m) =>
          matchesOldMachine(m?.id_machine_registered) || matchesOldMachine(m?.machine)
            ? {
                ...m,
                id_machine_registered: newId,
                ...(m?.machine ? { machine: newId } : {}),
              }
            : m
        )
      );

      setPreventiveTasks?.((prev) =>
        (prev || []).map((t) =>
          matchesOldMachine(t?.id_machine || t?.code_machine || t?.machineCode || t?.machine_id)
            ? {
                ...t,
                id_machine: newId,
                ...(t?.code_machine !== undefined ? { code_machine: newId } : {}),
                ...(t?.machineCode !== undefined ? { machineCode: newId } : {}),
                ...(t?.machine_id !== undefined ? { machine_id: newId } : {}),
                ...(newName && t?.machine ? { machine: newName } : {}),
              }
            : t
        )
      );

      setPreventiveExecutions?.((prev) =>
        (prev || []).map((ex) =>
          matchesOldMachine(ex?.machineCode || ex?.id_machine)
            ? {
                ...ex,
                machineCode: newId,
                ...(ex?.id_machine !== undefined ? { id_machine: newId } : {}),
                ...(newName && ex?.machineName ? { machineName: newName } : {}),
              }
            : ex
        )
      );

      setMeterReadings?.((prev) =>
        (prev || []).map((r) =>
          matchesOldMachine(r?.machineId || r?.id_machine || r?.id_machine_registered)
            ? {
                ...r,
                machineId: newId,
                ...(r?.id_machine !== undefined ? { id_machine: newId } : {}),
                ...(newName ? { machineDesignation: newName } : {}),
              }
            : r
        )
      );

      setCorrectiveInterventions?.((prev) =>
        (prev || []).map((ci) =>
          matchesOldMachine(ci?.code_machine || ci?.id_machine || ci?.id_machine_registered)
            ? {
                ...ci,
                code_machine: newId,
                ...(ci?.id_machine !== undefined ? { id_machine: newId } : {}),
                ...(ci?.id_machine_registered !== undefined
                  ? { id_machine_registered: newId }
                  : {}),
                ...(newName && ci?.nom_machine ? { nom_machine: newName } : {}),
              }
            : ci
        )
      );

      setMachineElementsLedger?.((prev) =>
        (prev || []).map((el) =>
          matchesOldMachine(el?.id_machine || el?.id_machine_registered)
            ? {
                ...el,
                id_machine: newId,
                ...(el?.id_machine_registered !== undefined
                  ? { id_machine_registered: newId }
                  : {}),
              }
            : el
        )
      );

      setWarehouseItems?.((prev) =>
        (prev || []).map((w) =>
          matchesOldMachine(w?.id_machine_registered || w?.id_machine)
            ? {
                ...w,
                id_machine_registered: newId,
                ...(w?.id_machine !== undefined ? { id_machine: newId } : {}),
                ...(matchesOldMachine(w?.emplacement) ? { emplacement: newId } : {}),
              }
            : w
        )
      );

      setSortiesExterne?.((prev) =>
        (prev || []).map((se) =>
          matchesOldMachine(se?.id_machine || se?.code_machine)
            ? {
                ...se,
                id_machine: newId,
                ...(se?.code_machine !== undefined ? { code_machine: newId } : {}),
              }
            : se
        )
      );

      setSortieDemands?.((prev) =>
        (prev || []).map((sd) =>
          matchesOldMachine(sd?.id_machine_registered || sd?.code_machine || sd?.id_machine)
            ? {
                ...sd,
                id_machine_registered: newId,
                ...(sd?.code_machine !== undefined ? { code_machine: newId } : {}),
                ...(sd?.id_machine !== undefined ? { id_machine: newId } : {}),
              }
            : sd
        )
      );

      setMachineDocuments?.((prev) =>
        (prev || []).map((doc) =>
          matchesOldMachine(doc?.machineCode)
            ? {
                ...doc,
                machineCode: newId,
              }
            : doc
        )
      );
    }
    return true;
  };

  const handleDeleteMachine = (id) => {
    if (!assertAssetPermission(['machine.delete', 'equipment.delete'], 'supprimer ou archiver un équipement')) {
      return false;
    }
    const deps = dataIntegrityService.getMachineDependencies(id, {
      preventiveTasks,
      preventiveExecutions,
      correctiveInterventions,
      mouvements,
      machineElementsLedger,
      sortiesExterne,
      sortieDemands,
      warehouseItems,
      meterReadings,
      machineDocuments,
    });

    const parentPolicy = evaluateParentArchivePolicy(id, activeMachines || []);
    const hasAnyChildRefs = parentPolicy.allChildrenIds.length > 0;

    if (!deps.canHardDelete || hasAnyChildRefs) {
      const targetCodeNorm = String(id || '').trim().toUpperCase();
      const archiveTimestamp = new Date().toISOString();

      const parts = [];
      if (deps.preventiveCount) parts.push(`${deps.preventiveCount} tâche(s) préventive(s)`);
      if (deps.preventiveExecutionsCount) parts.push(`${deps.preventiveExecutionsCount} exécution(s) PM`);
      if (deps.correctiveCount) parts.push(`${deps.correctiveCount} intervention(s) corrective(s)`);
      if (deps.movementsCount) parts.push(`${deps.movementsCount} mouvement(s)`);
      if (deps.bomCount) parts.push(`${deps.bomCount} élément(s) BOM`);
      if (deps.warehouseCount) parts.push(`${deps.warehouseCount} organe(s) d'entrepôt`);
      if (deps.externalSortiesCount) parts.push(`${deps.externalSortiesCount} bobinage(s) externe(s)`);
      if (deps.sortieDemandsCount) parts.push(`${deps.sortieDemandsCount} demande(s) PDR`);
      if (deps.meterReadingsCount) parts.push(`${deps.meterReadingsCount} relevé(s) compteur`);
      if (deps.documentsCount) parts.push(`${deps.documentsCount} document(s) technique(s)`);
      if (parentPolicy.hasActiveChildren) {
        parts.push(`${parentPolicy.activeChildrenIds.length} équipement(s) enfant(s) actif(s)`);
      } else if (hasAnyChildRefs) {
        parts.push(`${parentPolicy.allChildrenIds.length} équipement(s) enfant(s) archivé(s)`);
      }

      const archiveReason = `Archivage automatique (historique protégé : ${parts.join(', ')})`;

      // Soft-archive machine + detach active child pointers + preserve history
      setMachines((prev) =>
        (prev || []).map((m) => {
          const mCodeNorm = String(m?.id_machine_registered || m?.id || '').trim().toUpperCase();
          if (m.id_machine_registered === id || mCodeNorm === targetCodeNorm) {
            const { updatedMachine } = transitionMachineLifecycle({
              machine: m,
              targetStatus: 'ARCHIVEE',
              preventiveTasks,
              timestamp: archiveTimestamp,
              reason: archiveReason,
            });
            return updatedMachine;
          }
          const parentNorm = String(m?.parent_id ?? m?.id_parent ?? '').trim().toUpperCase();
          if (parentNorm === targetCodeNorm && !isArchivedMachine(m)) {
            return {
              ...m,
              previous_parent_id: m.previous_parent_id || targetCodeNorm,
              parent_id: null,
              id_parent: null,
            };
          }
          return m;
        })
      );

      // Suspend active/scheduled preventive tasks on this archived machine so they don't pollute technician mobile queues
      setPreventiveTasks?.((prev) => {
        const targetMachine = (activeMachines || []).find(
          (m) => String(m?.id_machine_registered || '').trim().toUpperCase() === targetCodeNorm
        ) || { id_machine_registered: id };
        const { updatedPreventiveTasks } = transitionMachineLifecycle({
          machine: targetMachine,
          targetStatus: 'ARCHIVEE',
          preventiveTasks: prev || [],
          timestamp: archiveTimestamp,
          reason: archiveReason,
        });
        return updatedPreventiveTasks;
      });

      showToast?.(
        `Machine ${id} archivée (et ses gammes suspendues${parentPolicy.hasActiveChildren ? `, ${parentPolicy.activeChildrenIds.length} enfant(s) détaché(s)` : ''}) car liée à : ${parts.join(', ')}. L'historique est préservé.`,
        'info'
      );
      return 'ARCHIVED';
    }

    // No dependencies → hard delete
    const targetCodeNorm = String(id || '').trim().toUpperCase();
    const targetToDelete = (activeMachines || []).find(
      (m) => String(m?.id_machine_registered || m?.id || '').trim().toUpperCase() === targetCodeNorm
    ) || {
      id_machine_registered: id,
    };
    setMachines((prev) =>
      prev.filter(
        (m) => String(m?.id_machine_registered || m?.id || '').trim().toUpperCase() !== targetCodeNorm
      )
    );
    appendAuditEvent?.({
      actionType: 'MACHINE_DELETED',
      entityType: 'MACHINE',
      entityId: String(id || '').trim(),
      before: targetToDelete,
      after: null,
    });
    showToast?.(`Machine ${id} supprimée définitivement.`, 'success');
    return 'DELETED';
  };

  const handleUpdateType = (id, updatedType) => {
    if (!assertPdrPermission('stock.edit', 'modifier un type PDR')) return false;
    const oldNorm = String(id || '').trim().toUpperCase();
    const nextIdNorm = String(updatedType?.id_type || id || '').trim().toUpperCase();
    const nextLibelle = String(updatedType?.libelle || '').trim();
    if (!nextIdNorm || !nextLibelle) {
      showToast?.('Le code et le libellé du type PDR sont obligatoires.', 'warning');
      return false;
    }
    const oldType = (types || []).find(
      (t: any) => String(t?.id_type || '').trim().toUpperCase() === oldNorm
    );
    if (nextIdNorm !== oldNorm) {
      const hasCollision = (types || []).some(
        (t: any) => String(t?.id_type || '').trim().toUpperCase() === nextIdNorm
      );
      if (hasCollision) {
        showToast?.(`Erreur : Le type PDR "${nextIdNorm}" existe déjà.`, 'error');
        return false;
      }
    }
    const normalizedType = {
      ...(oldType || {}),
      ...updatedType,
      id_type: nextIdNorm,
      libelle: nextLibelle,
    };
    setTypes((prev) =>
      prev.map((t) =>
        String(t?.id_type || '').trim().toUpperCase() === oldNorm ? normalizedType : t
      )
    );
    if (oldNorm !== nextIdNorm) {
      const typeUpdater = (s: any) =>
        String(s?.type || '').trim().toUpperCase() === oldNorm ||
        String(s?.id_type || '').trim().toUpperCase() === oldNorm
          ? { ...s, type: nextIdNorm, id_type: nextIdNorm }
          : s;
      setRawStock((prev) => prev.map(typeUpdater));
      setDesignations?.((prev) => (prev || []).map(typeUpdater));
    }
    appendAuditEvent?.({
      actionType: 'PDR_TYPE_UPDATED',
      entityType: 'PDR_TYPE',
      entityId: nextIdNorm,
      before: oldType || { id_type: id },
      after: normalizedType,
    });
    return true;
  };
  const handleDeleteType = (id) => {
    if (!assertPdrPermission('stock.delete', 'supprimer un type PDR')) return false;
    const targetNorm = String(id || '').trim().toUpperCase();
    const linkedRefs = new Set<string>();
    [...(rawStock || []), ...(designations || [])].forEach((s: any) => {
      if (
        String(s?.type || '').trim().toUpperCase() === targetNorm ||
        String(s?.id_type || '').trim().toUpperCase() === targetNorm
      ) {
        linkedRefs.add(String(s?.ref || s?.id_designation || s?.id || '').trim().toUpperCase());
      }
    });
    if (linkedRefs.size > 0) {
      showToast?.(
        `Suppression refusée : le type "${id}" est lié à ${linkedRefs.size} article(s) PDR dans le catalogue.`,
        'warning'
      );
      return false;
    }
    const oldType = (types || []).find(
      (t: any) => String(t?.id_type || '').trim().toUpperCase() === targetNorm
    );
    setTypes((prev) =>
      prev.filter((t) => String(t?.id_type || '').trim().toUpperCase() !== targetNorm)
    );
    appendAuditEvent?.({
      actionType: 'PDR_TYPE_DELETED',
      entityType: 'PDR_TYPE',
      entityId: targetNorm,
      before: oldType || { id_type: id },
      after: null,
    });
    showToast?.(`Type "${id}" supprimé avec succès.`, 'info');
    return true;
  };

  const handleUpdateDesignation = (id, updatedDesig) => {
    if (!assertPdrPermission('stock.edit', 'modifier une désignation PDR')) return false;
    const targetNorm = String(id || '').trim().toUpperCase();
    const existingItem =
      (rawStock || []).find(
        (s: any) =>
          s.id === id ||
          String(s?.ref || '').trim().toUpperCase() === targetNorm ||
          String(s?.id_designation || '').trim().toUpperCase() === targetNorm
      ) ||
      (designations || []).find(
        (d: any) =>
          d.id === id ||
          String(d?.ref || '').trim().toUpperCase() === targetNorm ||
          String(d?.id_designation || '').trim().toUpperCase() === targetNorm
      );
    const oldRef = String(existingItem?.ref || id || '').trim();
    const oldRefNorm = oldRef.toUpperCase();
    const newRef = String(updatedDesig?.ref || oldRef).trim().toUpperCase();
    const newDesigLabel = String(updatedDesig?.designation ?? existingItem?.designation ?? '').trim();

    if (!newRef || !newDesigLabel) {
      showToast?.('La référence et la désignation PDR sont obligatoires.', 'warning');
      return false;
    }

    if (newRef !== oldRefNorm) {
      const collision = [...(rawStock || []), ...(designations || [])].some((item: any) => {
        const itemRefNorm = String(item?.ref || item?.id_designation || '').trim().toUpperCase();
        const isSelf =
          item.id === id ||
          (existingItem?.id && item.id === existingItem.id) ||
          itemRefNorm === oldRefNorm;
        return !isSelf && itemRefNorm === newRef;
      });
      if (collision) {
        showToast?.(`Erreur : La référence PDR "${newRef}" existe déjà.`, 'error');
        return false;
      }
    }

    const nextType = String(
      updatedDesig?.id_type ?? updatedDesig?.type ?? existingItem?.id_type ?? existingItem?.type ?? ''
    ).trim();

    const updater = (s: any) =>
      s.id === id ||
      (existingItem?.id && s.id === existingItem.id) ||
      String(s?.ref || '').trim().toUpperCase() === oldRefNorm ||
      String(s?.id_designation || '').trim().toUpperCase() === oldRefNorm
        ? {
            ...s,
            ...updatedDesig,
            ref: newRef,
            id_designation: newRef,
            designation: newDesigLabel,
            type: nextType,
            id_type: nextType,
            stockInitial:
              updatedDesig?.stockInitial !== undefined
                ? Math.max(0, Number(updatedDesig.stockInitial) || 0)
                : Number(s?.stockInitial || 0),
            seuil:
              updatedDesig?.seuil !== undefined
                ? Math.max(0, Number(updatedDesig.seuil) || 0)
                : Number(s?.seuil ?? 3),
            emplacement: updatedDesig?.emplacement ?? s?.emplacement ?? 'A1-R1',
          }
        : s;
    setRawStock((prev) => prev.map(updater));
    setDesignations?.((prev) => (prev || []).map(updater));

    if (oldRefNorm && newRef && oldRefNorm !== newRef) {
      setMouvements?.((prev) =>
        (prev || []).map((m) =>
          String(m?.ref || m?.code_article || '').trim().toUpperCase() === oldRefNorm
            ? {
                ...m,
                ref: newRef,
                ...(m?.code_article !== undefined ? { code_article: newRef } : {}),
                ...(newDesigLabel ? { designation: newDesigLabel } : {}),
              }
            : m
        )
      );
      setSortieDemands?.((prev) =>
        (prev || []).map((sd) => {
          const topMatch = String(sd?.ref || '').trim().toUpperCase() === oldRefNorm;
          const hasItemMatch =
            Array.isArray(sd?.items) &&
            sd.items.some((it: any) => String(it?.ref || '').trim().toUpperCase() === oldRefNorm);
          if (!topMatch && !hasItemMatch) return sd;
          return {
            ...sd,
            ...(topMatch ? { ref: newRef } : {}),
            ...(Array.isArray(sd?.items)
              ? {
                  items: sd.items.map((it: any) =>
                    String(it?.ref || '').trim().toUpperCase() === oldRefNorm
                      ? { ...it, ref: newRef }
                      : it
                  ),
                }
              : {}),
          };
        })
      );
    }

    appendAuditEvent?.({
      actionType: 'PDR_DESIGNATION_UPDATED',
      entityType: 'PDR_DESIGNATION',
      entityId: newRef,
      before: existingItem || { ref: oldRef },
      after: { ...(existingItem || {}), ...updatedDesig, ref: newRef, designation: newDesigLabel, id_type: nextType },
    });
    return true;
  };

  const handleDeleteDesignation = (id) => {
    if (!assertPdrPermission('stock.delete', 'supprimer une désignation PDR')) return false;
    const idNorm = String(id || '').trim().toUpperCase();
    const targetItem =
      (rawStock || []).find(
        (s: any) =>
          s.id === id ||
          String(s?.ref || '').trim().toUpperCase() === idNorm ||
          String(s?.id_designation || '').trim().toUpperCase() === idNorm
      ) ||
      (designations || []).find(
        (d: any) =>
          d.id === id ||
          String(d?.ref || '').trim().toUpperCase() === idNorm ||
          String(d?.id_designation || '').trim().toUpperCase() === idNorm
      );
    const refNorm = String(targetItem?.ref || targetItem?.id_designation || id || '').trim().toUpperCase();
    const deps = findPdrReferenceDependencies(refNorm);

    if (deps.hasAny) {
      const archiveTimestamp = new Date().toISOString();
      const archiveUpdater = (item: any) =>
        item.id === id ||
        (targetItem?.id && item.id === targetItem.id) ||
        String(item?.ref || '').trim().toUpperCase() === refNorm ||
        String(item?.id_designation || '').trim().toUpperCase() === refNorm
          ? {
              ...item,
              is_active: false,
              actif: false,
              statut: 'ARCHIVE',
              date_archivage: archiveTimestamp,
            }
          : item;
      setRawStock((prev) => prev.map(archiveUpdater));
      setDesignations?.((prev) => (prev || []).map(archiveUpdater));
      appendAuditEvent?.({
        actionType: 'PDR_DESIGNATION_ARCHIVED',
        entityType: 'PDR_DESIGNATION',
        entityId: refNorm,
        before: targetItem || { ref: refNorm },
        after: { is_active: false, statut: 'ARCHIVE', date_archivage: archiveTimestamp, dependencies: deps.reasons },
      });
      showToast?.(
        `Article ${targetItem?.ref || id} archivé (non supprimé) pour préserver l'historique (${deps.reasons.join(', ')}).`,
        'info'
      );
      return true;
    }

    const matchesTarget = (item: any) =>
      item.id === id ||
      (targetItem?.id && item.id === targetItem.id) ||
      String(item?.ref || '').trim().toUpperCase() === refNorm ||
      String(item?.id_designation || '').trim().toUpperCase() === refNorm;

    setRawStock((prev) => prev.filter((s) => !matchesTarget(s)));
    setDesignations?.((prev) => (prev || []).filter((d) => !matchesTarget(d)));
    appendAuditEvent?.({
      actionType: 'PDR_DESIGNATION_DELETED',
      entityType: 'PDR_DESIGNATION',
      entityId: refNorm,
      before: targetItem || { ref: refNorm },
      after: null,
    });
    showToast?.(`Désignation ${targetItem?.ref || id} supprimée définitivement.`, 'success');
    return true;
  };
  const handleUpdateDiagnostic = handleUpdateDesignation;
  const handleDeleteDiagnostic = handleDeleteDesignation;

  const handleUpdateFamily = (id, updatedFamily) => {
    if (!assertAssetPermission(['machine.edit', 'equipment.edit'], 'modifier une famille machine')) {
      return false;
    }
    const oldNorm = String(id || '').trim().toUpperCase();
    const nextIdNorm = String(updatedFamily?.id_family || id || '').trim().toUpperCase();
    const nextLibelle = String(updatedFamily?.libelle || '').trim();
    if (!nextIdNorm || !nextLibelle) {
      showToast?.('Le code et le libellé de la famille sont obligatoires.', 'warning');
      return false;
    }
    if (oldNorm && nextIdNorm !== oldNorm) {
      const collision = (families || []).some(
        (f) => String(f?.id_family || '').trim().toUpperCase() === nextIdNorm
      );
      if (collision) {
        showToast?.(`Renommage refusé : la famille "${nextIdNorm}" existe déjà.`, 'error');
        return false;
      }
    }
    const normalizedFamily = {
      ...updatedFamily,
      id_family: nextIdNorm,
      libelle: nextLibelle,
    };
    setFamilies((prev) =>
      (prev || []).map((f) =>
        String(f?.id_family || '').trim().toUpperCase() === oldNorm ? normalizedFamily : f
      )
    );
    if (oldNorm && oldNorm !== nextIdNorm) {
      setTemplates((prev) =>
        (prev || []).map((t) =>
          String(t?.id_family || '').trim().toUpperCase() === oldNorm
            ? { ...t, id_family: nextIdNorm }
            : t
        )
      );
      setMachines((prev) =>
        (prev || []).map((m) =>
          String(m?.id_family || '').trim().toUpperCase() === oldNorm
            ? { ...m, id_family: nextIdNorm }
            : m
        )
      );
      setBlueprints?.((prev) =>
        (prev || []).map((b) =>
          String(b?.id_family || '').trim().toUpperCase() === oldNorm
            ? { ...b, id_family: nextIdNorm }
            : b
        )
      );
    }
    appendAuditEvent?.({
      actionType: 'FAMILY_UPDATED',
      entityType: 'MACHINE_FAMILY',
      entityId: nextIdNorm,
      before: { id_family: id },
      after: normalizedFamily,
    });
    return true;
  };
  const handleDeleteFamily = (id) => {
    if (!assertAssetPermission(['machine.delete', 'equipment.delete'], 'supprimer une famille machine')) {
      return false;
    }
    const targetNorm = String(id || '').trim().toUpperCase();
    const linkedTemplates = (templates || []).filter(
      (t) => String(t?.id_family || '').trim().toUpperCase() === targetNorm
    ).length;
    const linkedMachines = (activeMachines || []).filter(
      (m) => String(m?.id_family || '').trim().toUpperCase() === targetNorm
    ).length;
    const linkedBlueprints = (blueprints || []).filter(
      (b) => String(b?.id_family || '').trim().toUpperCase() === targetNorm
    ).length;
    if (linkedTemplates > 0 || linkedMachines > 0 || linkedBlueprints > 0) {
      showToast?.(
        `Suppression refusée : la famille "${id}" est utilisée (${linkedMachines} machine(s), ${linkedTemplates} modèle(s), ${linkedBlueprints} blueprint(s)).`,
        'warning'
      );
      return false;
    }
    setFamilies((prev) =>
      (prev || []).filter((f) => String(f?.id_family || '').trim().toUpperCase() !== targetNorm)
    );
    appendAuditEvent?.({
      actionType: 'FAMILY_DELETED',
      entityType: 'MACHINE_FAMILY',
      entityId: String(id || '').trim(),
      before: { id_family: id },
      after: null,
    });
    showToast?.(`Famille "${id}" supprimée.`, 'info');
    return true;
  };

  // COMPONENT GROUPS, FAMILIES & TEMPLATES CRUD
  const handleUpdateCompGroup = (id, updatedGroup) => {
    setCompGroups((prev) =>
      prev.map((g) => (g.id === id || g.id_group === id || g.id_groupe === id ? updatedGroup : g))
    );
    const newGroupId = updatedGroup.id_group || updatedGroup.id_groupe || updatedGroup.id;
    if (newGroupId && id !== newGroupId) {
      setCompFamilies((prev) =>
        prev.map((f) =>
          f.id_group === id || f.id_groupe === id ? { ...f, id_group: newGroupId, id_groupe: newGroupId } : f
        )
      );
    }
    appendAuditEvent?.({
      actionType: 'COMP_GROUP_UPDATED',
      entityType: 'COMP_GROUP',
      entityId: String(newGroupId || id || '').trim(),
      before: { id },
      after: updatedGroup,
    });
    showToast?.(`Groupe "${updatedGroup.libelle || id}" mis à jour avec succès !`);
  };

  const handleDeleteCompGroup = (id) => {
    const targetGrp = (compGroups || []).find(
      (g) => g.id === id || g.id_group === id || g.id_groupe === id || g.code === id
    );
    const matchKeys = new Set(
      [id, targetGrp?.id, targetGrp?.id_group, targetGrp?.id_groupe, targetGrp?.code]
        .map((v) => String(v || '').trim().toUpperCase())
        .filter(Boolean)
    );
    const linkedFamilies = (compFamilies || []).filter((f) => {
      const fKey = String(f.id_group || f.id_groupe || f.groupe || '').trim().toUpperCase();
      return Boolean(fKey && matchKeys.has(fKey));
    }).length;
    if (linkedFamilies > 0) {
      showToast?.(
        `Suppression refusée : le groupe "${id}" contient ${linkedFamilies} famille(s) d'organes.`,
        'warning'
      );
      return;
    }
    setCompGroups((prev) =>
      prev.filter((g) => g.id !== id && g.id_group !== id && g.id_groupe !== id)
    );
    appendAuditEvent?.({
      actionType: 'COMP_GROUP_DELETED',
      entityType: 'COMP_GROUP',
      entityId: String(id || '').trim(),
      before: targetGrp || { id },
      after: null,
    });
    showToast?.(`Groupe supprimé avec succès !`, 'info');
  };

  const handleUpdateCompFamily = (id, updatedFam) => {
    setCompFamilies((prev) => prev.map((f) => (f.id_family === id ? updatedFam : f)));
    if (id !== updatedFam.id_family) {
      setCompTemplates((prev) =>
        prev.map((t) => (t.id_family === id ? { ...t, id_family: updatedFam.id_family } : t))
      );
      setWarehouseItems((prev) =>
        prev.map((w) => (w.id_family === id ? { ...w, id_family: updatedFam.id_family } : w))
      );
    }
    appendAuditEvent?.({
      actionType: 'COMP_FAMILY_UPDATED',
      entityType: 'COMP_FAMILY',
      entityId: String(updatedFam?.id_family || id || '').trim(),
      before: { id_family: id },
      after: updatedFam,
    });
  };
  const handleDeleteCompFamily = (id) => {
    const linkedTemplates = (compTemplates || []).filter((t) => t.id_family === id).length;
    const linkedWh = (warehouseItems || []).filter((w) => w.id_family === id).length;
    const linkedBp = (blueprints || []).filter((b) =>
      (b.components_theoriques || []).some((c) => c.id_family === id)
    ).length;
    if (linkedTemplates > 0 || linkedWh > 0 || linkedBp > 0) {
      showToast?.(
        `Suppression refusée : la famille "${id}" est liée à ${linkedWh} organe(s) Entrepôt, ${linkedTemplates} modèle(s) et ${linkedBp} blueprint(s).`,
        'warning'
      );
      return;
    }
    setCompFamilies((prev) => prev.filter((f) => f.id_family !== id));
    appendAuditEvent?.({
      actionType: 'COMP_FAMILY_DELETED',
      entityType: 'COMP_FAMILY',
      entityId: String(id || '').trim(),
      before: { id_family: id },
      after: null,
    });
    showToast?.(`Famille d'organes "${id}" supprimée.`, 'info');
  };

  const handleUpdateCompTemplate = (id, updatedTpl) => {
    setCompTemplates((prev) => prev.map((t) => (t.id_templates === id ? updatedTpl : t)));
    if (id !== updatedTpl.id_templates) {
      setWarehouseItems((prev) =>
        prev.map((w) =>
          w.id_templates === id ? { ...w, id_templates: updatedTpl.id_templates } : w
        )
      );
    }
    appendAuditEvent?.({
      actionType: 'COMP_TEMPLATE_UPDATED',
      entityType: 'COMP_TEMPLATE',
      entityId: String(updatedTpl?.id_templates || id || '').trim(),
      before: { id_templates: id },
      after: updatedTpl,
    });
  };
  const handleDeleteCompTemplate = (id) => {
    const linkedWh = (warehouseItems || []).filter(
      (w) => w.id_templates === id || w.id_template === id
    ).length;
    const linkedBp = (blueprints || []).filter((b) =>
      (b.components_theoriques || []).some((c) => c.id_template === id || c.id_templates === id)
    ).length;
    if (linkedWh > 0 || linkedBp > 0) {
      showToast?.(
        `Suppression refusée : le modèle "${id}" est lié à ${linkedWh} organe(s) Entrepôt et ${linkedBp} blueprint(s).`,
        'warning'
      );
      return;
    }
    setCompTemplates((prev) => prev.filter((t) => t.id_templates !== id));
    appendAuditEvent?.({
      actionType: 'COMP_TEMPLATE_DELETED',
      entityType: 'COMP_TEMPLATE',
      entityId: String(id || '').trim(),
      before: { id_templates: id },
      after: null,
    });
    showToast?.(`Modèle d'organe "${id}" supprimé.`, 'info');
  };

  // PART GROUPS, PART TYPES & PART DESIGNATIONS CRUD
  const handleUpdatePartGroup = (id, updatedGroup) => {
    setPartGroups?.((prev) =>
      (prev || []).map((g) =>
        g.id === id || g.id_groupe === id || g.id_group === id ? updatedGroup : g
      )
    );
    const newGroupId = updatedGroup.id_group || updatedGroup.id_groupe || updatedGroup.id;
    if (newGroupId && id !== newGroupId) {
      setPartTypes?.((prev) =>
        (prev || []).map((t) =>
          t.id_group === id || t.id_groupe === id ? { ...t, id_group: newGroupId, id_groupe: newGroupId } : t
        )
      );
      setWarehouseItems?.((prev) =>
        (prev || []).map((w) =>
          w.id_group === id || w.id_groupe === id ? { ...w, id_group: newGroupId, id_groupe: newGroupId } : w
        )
      );
    }
    appendAuditEvent?.({
      actionType: 'PART_GROUP_UPDATED',
      entityType: 'PART_GROUP',
      entityId: String(newGroupId || id || '').trim(),
      before: { id },
      after: updatedGroup,
    });
    showToast?.(`Groupe Part "${updatedGroup.libelle || id}" mis à jour avec succès !`);
  };

  const handleDeletePartGroup = (id) => {
    const linkedTypesCount = (_partTypes || []).filter(
      (t) => t.id_group === id || t.id_groupe === id
    ).length;
    const linkedWhCount = (warehouseItems || []).filter(
      (w) => w.id_group === id || w.id_groupe === id
    ).length;
    if (linkedTypesCount > 0 || linkedWhCount > 0) {
      setPartGroups?.((prev) =>
        (prev || []).map((g) =>
          g.id === id || g.id_groupe === id || g.id_group === id
            ? { ...g, is_active: false }
            : g
        )
      );
      appendAuditEvent?.({
        actionType: 'PART_GROUP_ARCHIVED',
        entityType: 'PART_GROUP',
        entityId: String(id || '').trim(),
        before: { id, is_active: true },
        after: { id, is_active: false, linkedTypesCount, linkedWhCount },
      });
      showToast?.(
        `Groupe Part "${id}" désactivé (non supprimé) car lié à ${linkedTypesCount} type(s) et ${linkedWhCount} part(s) en entrepôt.`,
        'info'
      );
      return;
    }
    setPartGroups?.((prev) =>
      (prev || []).filter((g) => g.id !== id && g.id_groupe !== id && g.id_group !== id)
    );
    appendAuditEvent?.({
      actionType: 'PART_GROUP_DELETED',
      entityType: 'PART_GROUP',
      entityId: String(id || '').trim(),
      before: { id },
      after: null,
    });
    showToast?.(`Groupe Part "${id}" supprimé avec succès !`, 'info');
  };

  const handleUpdatePartType = (id, updatedType) => {
    setPartTypes((prev) => prev.map((t) => (t.id_type === id ? updatedType : t)));
    if (id !== updatedType.id_type) {
      setPartDesignations((prev) =>
        prev.map((d) =>
          d.id_type === id
            ? { ...d, id_type: updatedType.id_type, type: updatedType.id_type }
            : d
        )
      );
      setWarehouseItems((prev) =>
        prev.map((w) =>
          w.id_type === id
            ? { ...w, id_type: updatedType.id_type, type: updatedType.id_type }
            : w
        )
      );
    }
    appendAuditEvent?.({
      actionType: 'PART_TYPE_UPDATED',
      entityType: 'PART_TYPE',
      entityId: String(updatedType?.id_type || id || '').trim(),
      before: { id_type: id },
      after: updatedType,
    });
  };
  const handleDeletePartType = (id) => {
    const linkedDesig = (partDesignations || []).filter(
      (d) => d.id_type === id || d.type === id
    ).length;
    const linkedWh = (warehouseItems || []).filter(
      (w) => w.id_type === id || w.type === id
    ).length;
    const linkedBp = (blueprints || []).filter((b) =>
      (b.parts_theoriques || []).some((p) => p.id_type === id)
    ).length;
    if (linkedDesig > 0 || linkedWh > 0 || linkedBp > 0) {
      showToast?.(
        `Suppression refusée : le type "${id}" est lié à ${linkedDesig} désignation(s), ${linkedWh} élément(s) Entrepôt et ${linkedBp} blueprint(s).`,
        'warning'
      );
      return;
    }
    setPartTypes((prev) => prev.filter((t) => t.id_type !== id));
    appendAuditEvent?.({
      actionType: 'PART_TYPE_DELETED',
      entityType: 'PART_TYPE',
      entityId: String(id || '').trim(),
      before: { id_type: id },
      after: null,
    });
    showToast?.(`Type de pièce "${id}" supprimé.`, 'info');
  };

  const handleUpdatePartDesignation = (id, updatedDesig) => {
    setPartDesignations((prev) =>
      prev.map((d) => (d.id === id || d.ref === id || d.id_part === id ? updatedDesig : d))
    );
    setWarehouseItems((prev) =>
      prev.map((w) =>
        w.id_part_designation === id || w.ref === id || w.id_warehouse_item === id
          ? {
              ...w,
              ref: updatedDesig.ref || w.ref,
              designation: updatedDesig.designation || w.designation,
              id_type: updatedDesig.id_type || w.id_type,
              type: updatedDesig.id_type || w.type,
              emplacement: updatedDesig.emplacement || w.emplacement,
              seuil: updatedDesig.seuil !== undefined ? Number(updatedDesig.seuil) : w.seuil,
            }
          : w
      )
    );
    appendAuditEvent?.({
      actionType: 'PART_DESIGNATION_UPDATED',
      entityType: 'PART_DESIGNATION',
      entityId: String(updatedDesig?.ref || updatedDesig?.id_part || id || '').trim(),
      before: { id },
      after: updatedDesig,
    });
  };
  const handleDeletePartDesignation = (id) => {
    const linkedWh = (warehouseItems || []).filter(
      (w) =>
        w.id_part_designation === id ||
        w.id_diag === id ||
        w.ref === id ||
        w.id_warehouse_item === id
    ).length;
    const linkedBp = (blueprints || []).filter((b) =>
      (b.parts_theoriques || []).some((p) => p.id_part === id || p.ref === id)
    ).length;
    if (linkedWh > 0 || linkedBp > 0) {
      showToast?.(
        `Suppression refusée : la désignation "${id}" est liée à ${linkedWh} élément(s) Entrepôt et ${linkedBp} blueprint(s).`,
        'warning'
      );
      return;
    }
    setPartDesignations((prev) =>
      prev.filter((d) => d.id !== id && d.ref !== id && d.id_part !== id)
    );
    appendAuditEvent?.({
      actionType: 'PART_DESIGNATION_DELETED',
      entityType: 'PART_DESIGNATION',
      entityId: String(id || '').trim(),
      before: { id },
      after: null,
    });
    showToast?.(`Désignation "${id}" supprimée.`, 'info');
  };

  const handleUpdateTemplate = (id, updatedTpl) => {
    if (!assertAssetPermission(['machine.edit', 'equipment.edit'], 'modifier un modèle template')) {
      return false;
    }
    const oldNorm = String(id || '').trim().toUpperCase();
    const nextIdNorm = String(updatedTpl?.id_templates || id || '').trim().toUpperCase();
    const nextLibelle = String(updatedTpl?.libelle || '').trim();
    const nextFamilyNorm = String(updatedTpl?.id_family || '').trim().toUpperCase();
    if (!nextIdNorm || !nextLibelle) {
      showToast?.('Le code et le libellé du modèle sont obligatoires.', 'warning');
      return false;
    }
    if (oldNorm && nextIdNorm !== oldNorm) {
      const collision = (templates || []).some(
        (t) => String(t?.id_templates || '').trim().toUpperCase() === nextIdNorm
      );
      if (collision) {
        showToast?.(`Renommage refusé : le modèle "${nextIdNorm}" existe déjà.`, 'error');
        return false;
      }
    }
    const normalizedTpl = {
      ...updatedTpl,
      id_templates: nextIdNorm,
      libelle: nextLibelle,
      ...(nextFamilyNorm ? { id_family: nextFamilyNorm } : {}),
    };
    setTemplates((prev) =>
      (prev || []).map((t) =>
        String(t?.id_templates || '').trim().toUpperCase() === oldNorm ? normalizedTpl : t
      )
    );
    if (oldNorm && oldNorm !== nextIdNorm) {
      setMachines((prev) =>
        (prev || []).map((m) =>
          String(m?.id_templates || '').trim().toUpperCase() === oldNorm ||
          String(m?.id_template || '').trim().toUpperCase() === oldNorm
            ? {
                ...m,
                id_templates: nextIdNorm,
                ...(m?.id_template !== undefined ? { id_template: nextIdNorm } : {}),
              }
            : m
        )
      );
      setBlueprints?.((prev) =>
        (prev || []).map((b) =>
          String(b?.id_templates || '').trim().toUpperCase() === oldNorm ||
          String(b?.id_template || '').trim().toUpperCase() === oldNorm
            ? {
                ...b,
                id_templates: nextIdNorm,
                ...(b.id_template !== undefined ? { id_template: nextIdNorm } : {}),
              }
            : b
        )
      );
    }
    appendAuditEvent?.({
      actionType: 'TEMPLATE_UPDATED',
      entityType: 'MACHINE_TEMPLATE',
      entityId: nextIdNorm,
      before: { id_templates: id },
      after: normalizedTpl,
    });
    return true;
  };
  const handleDeleteTemplate = (id) => {
    if (!assertAssetPermission(['machine.delete', 'equipment.delete'], 'supprimer un modèle template')) {
      return false;
    }
    const targetNorm = String(id || '').trim().toUpperCase();
    const linkedMachines = (activeMachines || []).filter(
      (m) =>
        String(m?.id_templates || '').trim().toUpperCase() === targetNorm ||
        String(m?.id_template || '').trim().toUpperCase() === targetNorm
    ).length;
    const linkedBp = (blueprints || []).filter(
      (b) =>
        String(b?.id_templates || '').trim().toUpperCase() === targetNorm ||
        String(b?.id_template || '').trim().toUpperCase() === targetNorm
    ).length;
    if (linkedMachines > 0 || linkedBp > 0) {
      showToast?.(
        `Suppression refusée : le modèle "${id}" est lié à ${linkedMachines} machine(s) et ${linkedBp} blueprint(s).`,
        'warning'
      );
      return false;
    }
    setTemplates((prev) =>
      (prev || []).filter((t) => String(t?.id_templates || '').trim().toUpperCase() !== targetNorm)
    );
    appendAuditEvent?.({
      actionType: 'TEMPLATE_DELETED',
      entityType: 'MACHINE_TEMPLATE',
      entityId: String(id || '').trim(),
      before: { id_templates: id },
      after: null,
    });
    showToast?.(`Modèle "${id}" supprimé.`, 'info');
    return true;
  };

  const assertRosterManagePermission = (actionLabel: string): boolean => {
    const currentUser = new AuthService().getCurrentUser();
    if (
      currentUser &&
      !AuthorizationService.hasPermission(currentUser, 'personnel.roster.manage') &&
      !AuthorizationService.hasPermission(currentUser, 'users.manage')
    ) {
      showToast?.(`Accès refusé : autorisation requise pour ${actionLabel}.`, 'error');
      return false;
    }
    return true;
  };

  const handleAddTechnician = (newTech) => {
    if (!assertRosterManagePermission('ajouter un technicien')) return;
    setTechnicians((prev) => [...prev, newTech]);
    appendAuditEvent?.({
      actionType: 'TECHNICIAN_CREATED',
      entityType: 'TECHNICIAN',
      entityId: String(newTech?.id_technician || newTech?.id || '').trim(),
      before: null,
      after: newTech,
    });
  };

  const handleUpdateTechnician = (id, updatedTech) => {
    if (!assertRosterManagePermission('modifier un technicien')) return;
    const oldTech = (technicians || []).find((t) => t.id_technician === id || t.id === id);
    setTechnicians((prev) =>
      prev.map((t) => (t.id_technician === id || t.id === id ? updatedTech : t))
    );

    const oldTechId = String(oldTech?.id_technician || oldTech?.id || id || '').trim();
    const nextTechId = String(updatedTech?.id_technician || updatedTech?.id || oldTechId).trim();
    const oldTechIdNorm = oldTechId.toUpperCase();

    const oldName = String(oldTech?.nom || '').trim();
    const newName = String(updatedTech?.nom || '').trim();
    const oldNameNorm = oldName.toUpperCase();

    const hasIdRename = Boolean(oldTechId && nextTechId && oldTechId !== nextTechId);
    const hasNameRename = Boolean(oldName && newName && oldName !== newName);

    // Cascade technician ID and/or legacy display-name updates across Machines
    if (hasIdRename || hasNameRename) {
      const resolveNextTechField = (rawVal: unknown): string | undefined => {
        const clean = String(rawVal || '').trim();
        if (!clean) return undefined;
        const norm = clean.toUpperCase();
        if (hasIdRename && norm === oldTechIdNorm) return nextTechId;
        if (hasNameRename && norm === oldNameNorm) return newName;
        return undefined;
      };

      setMachines((prev) =>
        (prev || []).map((m) => {
          const nextTechnician = resolveNextTechField(m?.technician);
          const nextTechnicien = resolveNextTechField(m?.technicien);
          const nextResponsable = resolveNextTechField(m?.technicien_responsable);
          if (
            nextTechnician === undefined &&
            nextTechnicien === undefined &&
            nextResponsable === undefined
          ) {
            return m;
          }
          return {
            ...m,
            ...(nextTechnician !== undefined ? { technician: nextTechnician } : {}),
            ...(nextTechnicien !== undefined ? { technicien: nextTechnicien } : {}),
            ...(nextResponsable !== undefined ? { technicien_responsable: nextResponsable } : {}),
          };
        })
      );
    }

    // Cascade update to Mouvements, Preventive & Corrective if name changed
    if (hasNameRename) {
      setMouvements((prev) =>
        prev.map((m) => (m.technicien === oldName ? { ...m, technicien: newName } : m))
      );
      setPreventiveTasks?.((prev) =>
        (prev || []).map((t) => {
          const matchResp = t?.responsable === oldName;
          const matchTech = t?.technicien === oldName;
          if (!matchResp && !matchTech) return t;
          return {
            ...t,
            ...(matchResp ? { responsable: newName } : {}),
            ...(matchTech ? { technicien: newName } : {}),
          };
        })
      );
      setPreventiveExecutions?.((prev) =>
        (prev || []).map((ex) =>
          ex?.executorName === oldName ? { ...ex, executorName: newName } : ex
        )
      );
      setCorrectiveInterventions?.((prev) =>
        (prev || []).map((ci) =>
          ci?.intervenant === oldName ? { ...ci, intervenant: newName } : ci
        )
      );
      setSortiesExterne?.((prev) =>
        (prev || []).map((se) =>
          se?.technicien_demontage === oldName || se?.technicien_montage === oldName
            ? {
                ...se,
                ...(se?.technicien_demontage === oldName ? { technicien_demontage: newName } : {}),
                ...(se?.technicien_montage === oldName ? { technicien_montage: newName } : {}),
              }
            : se
        )
      );
      setSortieDemands?.((prev) =>
        (prev || []).map((sd) =>
          sd?.demandeur_nom === oldName || sd?.technicien_nom === oldName
            ? {
                ...sd,
                ...(sd?.demandeur_nom === oldName ? { demandeur_nom: newName } : {}),
                ...(sd?.technicien_nom === oldName ? { technicien_nom: newName } : {}),
              }
            : sd
        )
      );
    }

    appendAuditEvent?.({
      actionType: 'TECHNICIAN_UPDATED',
      entityType: 'TECHNICIAN',
      entityId: String(updatedTech?.id_technician || id || '').trim(),
      before: oldTech || { id_technician: id },
      after: updatedTech,
    });
  };

  const handleDeleteTechnician = (id): 'ARCHIVED' | 'DELETED' | 'DENIED' => {
    if (!assertRosterManagePermission('archiver ou supprimer un technicien')) {
      return 'DENIED';
    }
    const currentUser = new AuthService().getCurrentUser();
    const canPhysicalDelete =
      !currentUser || AuthorizationService.hasPermission(currentUser, 'user.delete');

    const targetTech = (technicians || []).find((t) => t.id_technician === id || t.id === id);
    const techName = String(targetTech?.nom || targetTech?.name || id || '').trim();
    const techIdNorm = String(id || '').trim().toUpperCase();
    const techNameNorm = techName.toUpperCase();

    const matchesTechRef = (val: unknown) => {
      const v = String(val || '').trim().toUpperCase();
      return Boolean(v && (v === techIdNorm || (techNameNorm && v === techNameNorm)));
    };

    // Check if technician is linked to movements, machines, corrective BTs, preventive tasks/executions, or external bobinage
    const hasMovements = (mouvements || []).some(
      (m) => matchesTechRef(m?.technicien) || matchesTechRef(m?.id_technicien)
    );
    const hasMachines = activeMachines.some((m) => matchesTechRef(m?.technician));
    const hasCorrective = (correctiveInterventions || []).some(
      (ci) =>
        matchesTechRef(ci?.intervenant) ||
        matchesTechRef(ci?.id_technicien) ||
        matchesTechRef(ci?.submitted_by_id) ||
        matchesTechRef(ci?.submitted_by_name)
    );
    const hasPreventiveTasks = (preventiveTasks || []).some(
      (pt) =>
        matchesTechRef(pt?.responsable) ||
        matchesTechRef(pt?.technicien) ||
        matchesTechRef(pt?.id_technicien)
    );
    const hasPreventiveExecs = (preventiveExecutions || []).some(
      (ex) =>
        matchesTechRef(ex?.executorName) ||
        matchesTechRef(ex?.technicien) ||
        matchesTechRef(ex?.id_technicien)
    );
    const hasExternalSorties = (sortiesExterne || []).some(
      (se) =>
        matchesTechRef(se?.technicien_demontage) || matchesTechRef(se?.technicien_montage)
    );
    const hasSortieDemands = (sortieDemands || []).some(
      (sd) =>
        matchesTechRef(sd?.demandeur_id) ||
        matchesTechRef(sd?.demandeur_nom) ||
        matchesTechRef(sd?.technicien_id) ||
        matchesTechRef(sd?.technicien_nom) ||
        matchesTechRef(sd?.validated_by_id)
    );

    if (
      !canPhysicalDelete ||
      hasMovements ||
      hasMachines ||
      hasCorrective ||
      hasPreventiveTasks ||
      hasPreventiveExecs ||
      hasExternalSorties ||
      hasSortieDemands
    ) {
      const archivedPayload = {
        ...(targetTech || { id_technician: id }),
        is_active: false,
        actif: false,
        statut: 'ARCHIVE',
        date_archivage: new Date().toISOString(),
      };
      // Soft Delete: Mark as inactive / archived to preserve integrity of Work Orders, PMs & KPIs
      setTechnicians((prev) =>
        prev.map((t) =>
          t.id_technician === id || t.id === id
            ? archivedPayload
            : t
        )
      );
      appendAuditEvent?.({
        actionType: 'TECHNICIAN_ARCHIVED',
        entityType: 'TECHNICIAN',
        entityId: String(id || '').trim(),
        before: targetTech || { id_technician: id },
        after: archivedPayload,
      });
      showToast?.(
        !canPhysicalDelete
          ? `Technicien ${techName} archivé (désactivation sûre — suppression physique réservée à l'ADMIN).`
          : `Technicien ${techName} archivé (désactivé) pour préserver l'historique et les KPI des interventions passées.`,
        'info'
      );
      return 'ARCHIVED';
    }

    setTechnicians((prev) => prev.filter((t) => t.id_technician !== id && t.id !== id));
    appendAuditEvent?.({
      actionType: 'TECHNICIAN_DELETED',
      entityType: 'TECHNICIAN',
      entityId: String(id || '').trim(),
      before: targetTech || { id_technician: id },
      after: null,
    });
    showToast?.(`Technicien ${techName} supprimé avec succès.`, 'success');
    return 'DELETED';
  };

  const handleReassignTechnicianWorkload = (params: {
    sourceTechId: string;
    targetTechId: string;
    includeMachines?: boolean;
    includeOpenBts?: boolean;
    includeActivePm?: boolean;
  }) => {
    if (!assertRosterManagePermission('réaffecter la charge d’un technicien')) return null;
    const srcId = String(params?.sourceTechId || '').trim();
    const tgtId = String(params?.targetTechId || '').trim();
    if (!srcId || !tgtId || srcId.toUpperCase() === tgtId.toUpperCase()) {
      showToast?.('Veuillez sélectionner un technicien remplaçant différent.', 'warning');
      return null;
    }

    const sourceTech = (technicians || []).find(
      (t) => String(t?.id_technician || t?.id || '').trim().toUpperCase() === srcId.toUpperCase()
    );
    const targetTech = (technicians || []).find(
      (t) => String(t?.id_technician || t?.id || '').trim().toUpperCase() === tgtId.toUpperCase()
    );

    if (!targetTech || isArchivedPersonnel(targetTech)) {
      showToast?.('Le technicien remplaçant doit être actif.', 'warning');
      return null;
    }

    const result = reconcileTechnicianReassignment({
      sourceTechId: srcId,
      sourceTechName: sourceTech?.nom || sourceTech?.name || '',
      targetTechId: String(targetTech?.id_technician || targetTech?.id || tgtId).trim(),
      targetTechName: targetTech?.nom || targetTech?.name || tgtId,
      machines: activeMachines,
      correctiveInterventions,
      preventiveTasks,
      includeMachines: params.includeMachines,
      includeOpenBts: params.includeOpenBts,
      includeActivePm: params.includeActivePm,
    });

    if (result.totalReassigned === 0) {
      showToast?.('Aucune charge active correspondante à transférer.', 'info');
      return result;
    }

    if (result.reassignedMachinesCount > 0) {
      setMachines(result.updatedMachines);
    }
    if (result.reassignedBtsCount > 0) {
      setCorrectiveInterventions?.(result.updatedCorrectiveInterventions);
    }
    if (result.reassignedPmCount > 0) {
      setPreventiveTasks?.(result.updatedPreventiveTasks);
    }

    appendAuditEvent?.({
      actionType: 'PERSONNEL_WORKLOAD_REASSIGNED',
      entityType: 'TECHNICIAN',
      entityId: String(targetTech?.id_technician || tgtId).trim(),
      before: {
        sourceTechId: srcId,
        sourceTechName: sourceTech?.nom || srcId,
      },
      after: {
        targetTechId: String(targetTech?.id_technician || tgtId).trim(),
        targetTechName: targetTech?.nom || tgtId,
        reassignedMachinesCount: result.reassignedMachinesCount,
        reassignedBtsCount: result.reassignedBtsCount,
        reassignedPmCount: result.reassignedPmCount,
      },
    });

    showToast?.(
      `Réaffectation effectuée vers ${targetTech?.nom || tgtId} : ${result.reassignedMachinesCount} machine(s), ${result.reassignedBtsCount} BT, ${result.reassignedPmCount} PM.`,
      'success'
    );
    return result;
  };

  const handleAddOperation = (newOp) => {
    if (!assertPdrPermission('users.manage', 'ajouter un opérateur ou responsable')) return false;
    setOperations((prev) => [...prev, newOp]);
    appendAuditEvent?.({
      actionType: 'OPERATION_CREATED',
      entityType: 'OPERATION',
      entityId: String(newOp?.id_operation || newOp?.id || '').trim(),
      before: null,
      after: newOp,
    });
    return true;
  };

  const handleAddMachine = async (newMch) => {
    if (!assertAssetPermission(['machine.create', 'equipment.create'], 'créer un équipement')) {
      return false;
    }
    const codeNorm = String(newMch?.id_machine_registered || newMch?.id || '').trim().toUpperCase();
    const designationClean = String(newMch?.designation || newMch?.nom || '').trim();
    if (!codeNorm || !designationClean) {
      showToast?.('Veuillez renseigner le code et la désignation de la machine.', 'warning');
      return false;
    }
    if (
      (activeMachines || []).some(
        (m) => String(m?.id_machine_registered || m?.id || '').trim().toUpperCase() === codeNorm
      )
    ) {
      showToast?.(`Erreur : Le code machine "${codeNorm}" existe déjà dans le parc.`, 'error');
      return false;
    }
    const parentValidation = validateMachineParentAssignment(
      codeNorm,
      newMch?.parent_id ?? newMch?.id_parent ?? null
    );
    if (!parentValidation.ok) {
      return false;
    }
    const normalizedInput = {
      ...newMch,
      id_machine_registered: codeNorm,
      designation: designationClean,
      parent_id: parentValidation.normalizedParentId,
      id_parent: parentValidation.normalizedParentId,
    };
    const service = new MachineApplicationService();
    const saved = await service.createMachine(normalizedInput);
    setMachines((prev) => [...prev, saved]);
    appendAuditEvent?.({
      actionType: 'MACHINE_CREATED',
      entityType: 'MACHINE',
      entityId: String(saved?.id_machine_registered || codeNorm || '').trim(),
      before: null,
      after: {
        id_machine_registered: saved?.id_machine_registered,
        designation: saved?.designation,
        id_zone_default: saved?.id_zone_default,
        id_family: saved?.id_family,
        id_templates: saved?.id_templates,
        id_blueprint: saved?.id_blueprint,
        status: saved?.status,
      },
    });
    showToast?.(`Machine "${saved.id_machine_registered}" enregistrée avec succès !`, 'success');
    return saved;
  };

  const handleAddArticle = async (newArt) => {
    if (!assertPdrPermission('stock.create', 'ajouter un article au stock PDR')) return false;
    const refNorm = String(newArt?.ref || '').trim().toUpperCase();
    const desigClean = String(newArt?.designation || '').trim();
    if (!refNorm || !desigClean) {
      showToast?.('Veuillez renseigner la référence et la désignation de l’article.', 'warning');
      return false;
    }
    const existsInStock = (rawStock || []).some(
      (s: any) => String(s?.ref || s?.id_designation || '').trim().toUpperCase() === refNorm
    );
    const existsInDesignations = (designations || []).some(
      (d: any) => String(d?.ref || d?.id_designation || '').trim().toUpperCase() === refNorm
    );
    if (existsInStock || existsInDesignations) {
      showToast?.(`Erreur : La référence "${refNorm}" existe déjà.`, 'error');
      return false;
    }
    const service = new SparePartApplicationService();
    const typeNorm = String(newArt?.id_type || newArt?.type || '').trim();
    const payload = {
      id: newArt?.id || (crypto.randomUUID ? crypto.randomUUID() : safeId('ART')),
      ...newArt,
      ref: refNorm,
      designation: desigClean,
      type: typeNorm,
      id_type: typeNorm,
      stockInitial: Math.max(0, Number(newArt?.stockInitial) || 0),
      seuil: Math.max(0, Number(newArt?.seuil ?? 3) || 0),
    };
    const savedFromService = await service.createSparePart(payload);
    const saved = {
      ...payload,
      ...savedFromService,
      ref: refNorm,
      designation: desigClean,
    };
    setRawStock((prev) => [saved, ...prev]);
    setDesignations?.((prev) => [
      {
        ...saved,
        id_designation: saved.ref,
        type: saved.id_type || saved.type || '',
        id_type: saved.id_type || saved.type || '',
      },
      ...(prev || []).filter(
        (d: any) => String(d?.ref || d?.id_designation || '').trim().toUpperCase() !== refNorm
      ),
    ]);
    appendAuditEvent?.({
      actionType: 'STOCK_ARTICLE_CREATED',
      entityType: 'STOCK_ARTICLE',
      entityId: refNorm,
      before: null,
      after: saved,
    });
    return saved;
  };

  const handleAddMouvement = async (newMvtOrArray) => {
    if (!assertPdrPermission('movement.create', 'enregistrer un mouvement de stock')) return false;

    const enforceAvailability = Boolean(loadWorkspaceProfile().moduleVisibility.showStockInventory);
    if (enforceAvailability) {
      const candidates = Array.isArray(newMvtOrArray) ? newMvtOrArray : [newMvtOrArray];
      const stockList = Array.isArray(rawStock) ? rawStock : [];
      const currentMouvements = Array.isArray(mouvements) ? mouvements : [];
      const pendingDeductionByRef = new Map<string, number>();

      for (const candidate of candidates) {
        if (!candidate || typeof candidate !== 'object') continue;
        const typeLower = String(candidate.type || '').trim().toLowerCase();
        const isSortie = typeLower.includes('sortie');
        const actionUpper = String(candidate.action_id || '').trim().toUpperCase();
        const isPreValidatedOrAdjustment =
          actionUpper === 'INVENTAIRE' ||
          Boolean(candidate.source_bt_id) ||
          Boolean(candidate.source_pm_exec_id) ||
          Boolean(candidate.source_sortie_demand_id) ||
          Boolean(candidate.id_sortie_demand) ||
          Boolean(candidate.source_demand_id) ||
          String(candidate.validation_status || '').trim().toUpperCase() === 'APPROVED' ||
          candidate.allowOverdraft === true;
        if (!isSortie || isPreValidatedOrAdjustment) continue;

        const refNorm = String(candidate.ref || '').trim().toUpperCase();
        const qty = Number(candidate.quantite ?? 0);
        if (!refNorm || !Number.isFinite(qty) || qty <= 0) continue;

        const article = stockList.find(
          (a: any) => String(a?.ref || '').trim().toUpperCase() === refNorm
        );
        if (!article) continue;

        const alreadyClaimed = pendingDeductionByRef.get(refNorm) || 0;
        const cumulativeQty = alreadyClaimed + qty;
        const check = StockCalculationService.checkAvailability(
          refNorm,
          cumulativeQty,
          article,
          currentMouvements
        );
        if (!check.available) {
          Logger.warn(
            `[StockGuard] Blocked direct Sortie overdraft for ${refNorm}: requested=${cumulativeQty}, available=${check.currentStock}`
          );
          showToast?.(check.message, 'error');
          return false;
        }
        pendingDeductionByRef.set(refNorm, cumulativeQty);
      }
    }

    const service = new TaskApplicationService();
    if (Array.isArray(newMvtOrArray)) {
      const saved = await Promise.all(newMvtOrArray.map((m) => service.createTask(m)));
      const newlyInserted: any[] = [];
      setMouvements((prev) => {
        const existingIds = new Set((prev || []).map((m: any) => String(m?.id ?? '').trim()).filter(Boolean));
        const toPrepend = saved.filter((m: any) => {
          const idKey = String(m?.id ?? '').trim();
          return !idKey || !existingIds.has(idKey);
        });
        newlyInserted.push(...toPrepend);
        return toPrepend.length > 0 ? [...toPrepend, ...prev] : prev;
      });
      for (const m of newlyInserted) {
        movementRepository.add(m);
      }
      if (newlyInserted.length > 0) {
        appendAuditEvent?.({
          actionType: 'MOVEMENT_CREATED',
          entityType: 'MOVEMENT',
          entityId: String(newlyInserted[0]?.code_bon || newlyInserted[0]?.id || 'BATCH'),
          before: null,
          after: {
            count: newlyInserted.length,
            refs: newlyInserted.map((m: any) => m?.ref).filter(Boolean),
            type: newlyInserted[0]?.type,
            action_id: newlyInserted[0]?.action_id,
          },
        });
      }
      return saved;
    } else {
      const saved = await service.createTask(newMvtOrArray);
      let wasInserted = false;
      setMouvements((prev) => {
        const idKey = String(saved?.id ?? '').trim();
        const alreadyExists = Boolean(
          idKey && (prev || []).some((m: any) => String(m?.id ?? '').trim() === idKey)
        );
        if (alreadyExists) {
          return prev;
        }
        wasInserted = true;
        return [saved, ...prev];
      });
      if (wasInserted) {
        movementRepository.add(saved);
        appendAuditEvent?.({
          actionType: 'MOVEMENT_CREATED',
          entityType: 'MOVEMENT',
          entityId: String(saved?.id || saved?.code_bon || ''),
          before: null,
          after: {
            id: saved?.id,
            code_bon: saved?.code_bon,
            ref: saved?.ref,
            quantite: saved?.quantite,
            type: saved?.type,
            action_id: saved?.action_id,
          },
        });
      }
      return saved;
    }
  };

  const handleUpdateArticle = async (id, updatedArt) => {
    if (!assertPdrPermission('stock.edit', 'modifier un article du stock PDR')) return false;
    const idNorm = String(id || '').trim().toUpperCase();
    const beforeItem = (rawStock || []).find(
      (a: any) =>
        a.id === id ||
        (a.id != null && id != null && String(a.id) === String(id)) ||
        String(a?.ref || '').trim().toUpperCase() === idNorm ||
        String(a?.id_designation || '').trim().toUpperCase() === idNorm
    );
    const oldRefNorm = String(beforeItem?.ref || id || '').trim().toUpperCase();
    const nextRefNorm = String(updatedArt?.ref || beforeItem?.ref || id || '').trim().toUpperCase();

    if (nextRefNorm && nextRefNorm !== oldRefNorm) {
      const collision = (rawStock || []).some((a: any) => {
        const isSelf =
          a.id === id ||
          (a.id != null && id != null && String(a.id) === String(id)) ||
          (beforeItem?.id && a.id === beforeItem.id) ||
          String(a?.ref || '').trim().toUpperCase() === oldRefNorm;
        return !isSelf && String(a?.ref || '').trim().toUpperCase() === nextRefNorm;
      });
      if (collision) {
        showToast?.(`Erreur : La référence "${nextRefNorm}" existe déjà.`, 'error');
        return false;
      }
    }

    const service = new SparePartApplicationService();
    try {
      await service.updateSparePart(id, updatedArt);
    } catch (err) {
      Logger.warn('[useAppComplexHandlers] SparePart update warning:', err);
    }
    const articleUpdater = (a: any) =>
      a.id === id ||
      (a.id != null && id != null && String(a.id) === String(id)) ||
      (beforeItem?.id && a.id === beforeItem.id) ||
      String(a?.ref || '').trim().toUpperCase() === oldRefNorm ||
      String(a?.id_designation || '').trim().toUpperCase() === oldRefNorm
        ? {
            ...a,
            ...updatedArt,
            ref: nextRefNorm || a.ref,
            id_designation: nextRefNorm || a.id_designation || a.ref,
            type: updatedArt?.id_type || updatedArt?.type || a.type,
            id_type: updatedArt?.id_type || updatedArt?.type || a.id_type,
          }
        : a;
    setRawStock((prev) => prev.map(articleUpdater));
    setDesignations?.((prev) => (prev || []).map(articleUpdater));
    appendAuditEvent?.({
      actionType: 'STOCK_ARTICLE_UPDATED',
      entityType: 'STOCK_ARTICLE',
      entityId: nextRefNorm || String(id),
      before: beforeItem || { id },
      after: { ...(beforeItem || {}), ...updatedArt, ref: nextRefNorm || beforeItem?.ref },
    });
    return true;
  };

  const handleDeleteArticle = async (id) => {
    if (!assertPdrPermission('stock.delete', 'supprimer un article du stock PDR')) return false;
    const idNorm = String(id || '').trim().toUpperCase();
    const targetItem =
      (rawStock || []).find(
        (a: any) =>
          a.id === id ||
          String(a?.ref || '').trim().toUpperCase() === idNorm ||
          String(a?.id_designation || '').trim().toUpperCase() === idNorm
      ) ||
      (designations || []).find(
        (d: any) =>
          d.id === id ||
          String(d?.ref || '').trim().toUpperCase() === idNorm ||
          String(d?.id_designation || '').trim().toUpperCase() === idNorm
      );
    const refNorm = String(targetItem?.ref || targetItem?.id_designation || id || '').trim().toUpperCase();
    const deps = findPdrReferenceDependencies(refNorm);

    if (deps.hasAny) {
      const archiveStamp = new Date().toISOString();
      const archiveUpdater = (a: any) =>
        a.id === id ||
        (targetItem?.id && a.id === targetItem.id) ||
        String(a?.ref || '').trim().toUpperCase() === refNorm ||
        String(a?.id_designation || '').trim().toUpperCase() === refNorm
          ? { ...a, is_active: false, actif: false, statut: 'ARCHIVE', date_archivage: archiveStamp }
          : a;
      setRawStock((prev) => prev.map(archiveUpdater));
      setDesignations?.((prev) => (prev || []).map(archiveUpdater));
      appendAuditEvent?.({
        actionType: 'STOCK_ARTICLE_ARCHIVED',
        entityType: 'STOCK_ARTICLE',
        entityId: refNorm,
        before: targetItem || { id, ref: refNorm },
        after: { is_active: false, statut: 'ARCHIVE', date_archivage: archiveStamp, dependencies: deps.reasons },
      });
      showToast?.(
        `Article ${targetItem?.ref || id} archivé (désactivé) pour préserver l'historique (${deps.reasons.join(', ')}).`,
        'info'
      );
      return true;
    }

    const service = new SparePartApplicationService();
    try {
      await service.deleteSparePart(targetItem?.id || id);
    } catch (err) {
      Logger.warn('[useAppComplexHandlers] SparePart delete warning:', err);
    }
    const matchesTarget = (a: any) =>
      a.id === id ||
      (targetItem?.id && a.id === targetItem.id) ||
      String(a?.ref || '').trim().toUpperCase() === refNorm ||
      String(a?.id_designation || '').trim().toUpperCase() === refNorm;
    setRawStock((prev) => prev.filter((a) => !matchesTarget(a)));
    setDesignations?.((prev) => (prev || []).filter((d) => !matchesTarget(d)));
    appendAuditEvent?.({
      actionType: 'STOCK_ARTICLE_DELETED',
      entityType: 'STOCK_ARTICLE',
      entityId: refNorm,
      before: targetItem || { id, ref: refNorm },
      after: null,
    });
    showToast?.(`Article ${targetItem?.ref || id} supprimé définitivement.`, 'success');
    return true;
  };

  const handleUpdateMouvement = async (id, updatedMvt) => {
    if (!assertPdrPermission('movement.edit', 'modifier un mouvement de stock')) return false;
    // Match strictly by unique movement id first; fall back to code_bon only when no row has that id.
    // Never match sibling rows sharing updatedMvt.code_bon (multi-line bons share code_bon across lines).
    const mvtList = mouvements || [];
    const matchedById = mvtList.find((m) => m.id === id);
    const oldMvt = matchedById || mvtList.find((m) => m.code_bon === id);
    const targetId = oldMvt?.id ?? id;
    const isMatch = (m: any) => (matchedById ? m.id === matchedById.id : oldMvt ? m === oldMvt || (oldMvt.id != null ? m.id === oldMvt.id : m.code_bon === id) : m.id === id);

    const service = new TaskApplicationService();
    try {
      await service.updateTask(targetId, updatedMvt);
    } catch (err) {
      Logger.warn('[useAppComplexHandlers] Task update warning:', err);
    }
    if (oldMvt) {
      movementRepository.edit(oldMvt, { ...oldMvt, ...updatedMvt });
      const reconciliation = reconcileMakerCheckerOnMovementUpdate(
        oldMvt,
        { ...oldMvt, ...updatedMvt },
        {
          correctiveInterventions,
          preventiveExecutions,
          preventiveTasks,
          sortieDemands,
        }
      );
      if (reconciliation.correctiveChanged) {
        setCorrectiveInterventions?.(reconciliation.correctiveInterventions);
      }
      if (reconciliation.preventiveExecsChanged) {
        setPreventiveExecutions?.(reconciliation.preventiveExecutions);
      }
      if (reconciliation.preventiveTasksChanged) {
        setPreventiveTasks?.(reconciliation.preventiveTasks);
      }
      if (reconciliation.sortieDemandsChanged) {
        setSortieDemands?.(reconciliation.sortieDemands);
      }
      if (reconciliation.auditSummary) {
        showToast?.(reconciliation.auditSummary, 'info');
      }
    }
    setMouvements((prev) =>
      prev.map((m) => (isMatch(m) ? { ...m, ...updatedMvt } : m))
    );
    appendAuditEvent?.({
      actionType: 'MOVEMENT_UPDATED',
      entityType: 'MOVEMENT',
      entityId: String(oldMvt?.id || id || ''),
      before: oldMvt ? { id: oldMvt.id, code_bon: oldMvt.code_bon, ref: oldMvt.ref, quantite: oldMvt.quantite, statut: oldMvt.statut } : null,
      after: { ...(oldMvt || {}), ...updatedMvt },
    });
    return true;
  };
  const handleDeleteMouvement = async (id) => {
    if (!assertPdrPermission('movement.delete', 'supprimer un mouvement de stock')) return false;
    const mvtList = mouvements || [];
    const matchedById = mvtList.find((m) => m.id === id);
    const oldMvt = matchedById || mvtList.find((m) => m.code_bon === id);
    const targetId = oldMvt?.id ?? id;

    const service = new TaskApplicationService();
    try {
      await service.deleteTask(targetId);
    } catch (err) {
      Logger.warn('[useAppComplexHandlers] Task delete warning:', err);
    }
    if (oldMvt) {
      movementRepository.remove(oldMvt);
      const reconciliation = reconcileMakerCheckerOnMovementDelete(oldMvt, {
        correctiveInterventions,
        preventiveExecutions,
        preventiveTasks,
        sortieDemands,
      });
      if (reconciliation.correctiveChanged) {
        setCorrectiveInterventions?.(reconciliation.correctiveInterventions);
      }
      if (reconciliation.preventiveExecsChanged) {
        setPreventiveExecutions?.(reconciliation.preventiveExecutions);
      }
      if (reconciliation.preventiveTasksChanged) {
        setPreventiveTasks?.(reconciliation.preventiveTasks);
      }
      if (reconciliation.sortieDemandsChanged) {
        setSortieDemands?.(reconciliation.sortieDemands);
      }
      if (reconciliation.auditSummary) {
        showToast?.(reconciliation.auditSummary, 'info');
      }
    }
    setMouvements((prev) =>
      prev.filter((m) => {
        if (matchedById) return m.id !== matchedById.id;
        if (oldMvt && oldMvt.id != null) return m.id !== oldMvt.id;
        return m.id !== id && m.code_bon !== id;
      })
    );
    appendAuditEvent?.({
      actionType: 'MOVEMENT_DELETED',
      entityType: 'MOVEMENT',
      entityId: String(oldMvt?.id || id || ''),
      before: oldMvt || { id },
      after: null,
    });
    return true;
  };

  const inheritPmTasksOnComponentMount = (warehouseItem: any): number => {
    const itemCat = String(warehouseItem?.item_category || 'COMPONENT')
      .trim()
      .toUpperCase();
    if (itemCat !== 'COMPONENT' || typeof setPreventiveTasks !== 'function') return 0;

    const compId = String(
      warehouseItem?.id_item ||
        warehouseItem?.id ||
        warehouseItem?.id_warehouse_item ||
        warehouseItem?.code ||
        ''
    ).trim();
    const tplId = String(
      warehouseItem?.id_template ||
        warehouseItem?.id_templates ||
        warehouseItem?.id_comp_template ||
        ''
    ).trim();
    const targetMachRaw = String(
      warehouseItem?.machineId ||
        warehouseItem?.id_machine ||
        warehouseItem?.id_machine_actuelle ||
        warehouseItem?.id_machine_registered ||
        ''
    ).trim();

    if (!compId || !tplId || !targetMachRaw) return 0;

    const targetMachine = (activeMachines || []).find((m: any) => {
      const mKey = String(m?.id_machine_registered || m?.id || m?.code || '')
        .trim()
        .toUpperCase();
      return mKey && mKey === targetMachRaw.toUpperCase();
    });
    if (!targetMachine || !isWarehouseComponentMountedOnMachine(warehouseItem, targetMachine)) {
      return 0;
    }

    const template = (compTemplates || []).find(
      (tpl: any) => resolveCompTemplateId(tpl).toUpperCase() === tplId.toUpperCase()
    );
    if (
      !template ||
      !Array.isArray(template.default_pm_tasks) ||
      template.default_pm_tasks.length === 0
    ) {
      return 0;
    }

    const resolvedMachineCode = String(
      targetMachine.id_machine_registered ||
        targetMachine.code_machine ||
        targetMachine.id ||
        targetMachRaw
    ).trim();

    const currentPmTasks = Array.isArray(preventiveTasks) ? preventiveTasks : [];
    const instRes = instantiatePmTasksFromCompTemplate(
      template,
      targetMachine,
      warehouseItem,
      currentPmTasks
    );

    if (instRes.tasksToCreate.length > 0) {
      setPreventiveTasks((prev: any[]) => [...(prev || []), ...instRes.tasksToCreate]);
      appendAuditEvent?.({
        actionType: 'COMP_TEMPLATE_PM_MOUNT_INHERITED',
        entityType: 'WAREHOUSE_ITEM',
        entityId: compId,
        before: {
          existingPreventiveTasksCount: currentPmTasks.length,
        },
        after: {
          componentId: compId,
          templateId: resolveCompTemplateId(template),
          machineId: resolvedMachineCode,
          machineCode: resolvedMachineCode,
          createdCount: instRes.tasksToCreate.length,
          skippedExistingCount: instRes.skippedExistingCount,
          protectedCustomizedCount: instRes.protectedCustomizedCount,
          createdTaskIds: instRes.tasksToCreate.map((t) => String(t.id)),
        },
        meta: {
          summary: `Héritage PM au montage (${compId} ➔ ${resolvedMachineCode}) depuis ${resolveCompTemplateId(template)} : +${instRes.tasksToCreate.length} tâche(s) EN 13306 générée(s).`,
        },
      });
    }

    return instRes.tasksToCreate.length;
  };

  const handleAddWarehouseItem = (newItem) => {
    const codeNorm = String(newItem?.id_warehouse_item || '').trim().toUpperCase();
    const desigClean = String(newItem?.designation || '').trim();
    if (!codeNorm || !desigClean) {
      showToast?.('Veuillez renseigner le code et la désignation de l’élément.', 'warning');
      return false;
    }
    const exists = (warehouseItems || []).some(
      (it) => String(it?.id_warehouse_item || it?.id || '').trim().toUpperCase() === codeNorm
    );
    if (exists) {
      showToast?.(`Erreur : L’élément entrepôt "${codeNorm}" existe déjà.`, 'error');
      return false;
    }
    const normalized = {
      ...newItem,
      id_warehouse_item: codeNorm,
      designation: desigClean,
    };
    setWarehouseItems((prev) => [normalized, ...prev]);
    appendAuditEvent?.({
      actionType: 'WAREHOUSE_ITEM_CREATED',
      entityType: 'WAREHOUSE_ITEM',
      entityId: codeNorm,
      before: null,
      after: normalized,
    });
    const inheritedCount = inheritPmTasksOnComponentMount(normalized);
    if (inheritedCount > 0) {
      showToast?.(
        `Élément "${codeNorm}" enregistré et monté (+${inheritedCount} tâche(s) PM EN 13306 héritée(s) du modèle).`,
        'success'
      );
    } else {
      showToast?.(`Élément "${codeNorm}" enregistré dans l’entrepôt.`, 'success');
    }
    return true;
  };

  const handleUpdateWarehouseItem = (idOrCode, updatedItem) => {
    const beforeItem = (warehouseItems || []).find(
      (it) => it.id_warehouse_item === idOrCode || it.id === idOrCode
    );
    setWarehouseItems((prev) =>
      prev.map((it) => (it.id_warehouse_item === idOrCode || it.id === idOrCode ? updatedItem : it))
    );
    if (idOrCode && updatedItem?.id_warehouse_item && idOrCode !== updatedItem.id_warehouse_item) {
      const nextCode = updatedItem.id_warehouse_item;
      setMouvements((prev) =>
        prev.map((m) => (m.ref === idOrCode ? { ...m, ref: nextCode } : m))
      );
      setCorrectiveInterventions?.((prev) =>
        (prev || []).map((ci) =>
          ci.id_composant === idOrCode
            ? { ...ci, id_composant: nextCode }
            : ci.id_part === idOrCode
              ? { ...ci, id_part: nextCode }
              : ci
        )
      );
      setPreventiveTasks?.((prev) =>
        (prev || []).map((t) =>
          t.id_composant === idOrCode
            ? { ...t, id_composant: nextCode }
            : t.id_part === idOrCode
              ? { ...t, id_part: nextCode }
              : t
        )
      );
      setPreventiveExecutions?.((prev) =>
        (prev || []).map((pe) =>
          pe.id_composant === idOrCode
            ? { ...pe, id_composant: nextCode }
            : pe.id_part === idOrCode
              ? { ...pe, id_part: nextCode }
              : pe
        )
      );
    }
    appendAuditEvent?.({
      actionType: 'WAREHOUSE_ITEM_UPDATED',
      entityType: 'WAREHOUSE_ITEM',
      entityId: String(updatedItem?.id_warehouse_item || idOrCode || '').trim(),
      before: beforeItem || { id_warehouse_item: idOrCode },
      after: updatedItem,
    });
    const inheritedCount = inheritPmTasksOnComponentMount(updatedItem);
    if (inheritedCount > 0) {
      const targetMachineCode = String(
        updatedItem?.machineId ||
          updatedItem?.id_machine ||
          updatedItem?.id_machine_actuelle ||
          updatedItem?.id_machine_registered ||
          ''
      ).trim();
      showToast?.(
        `+${inheritedCount} tâche(s) PM EN 13306 héritée(s) du modèle pour ${updatedItem?.id_warehouse_item || idOrCode} sur ${targetMachineCode}.`,
        'success'
      );
    }
  };

  const handleDeleteWarehouseItem = (idOrCode) => {
    const target = (warehouseItems || []).find(
      (it) => it.id_warehouse_item === idOrCode || it.id === idOrCode || it.code === idOrCode
    );
    const attachedMachine =
      target?.rattachement_type === 'MACHINE'
        ? target?.id_machine_registered || target?.id_machine
        : '';

    if (attachedMachine) {
      showToast?.(
        `Suppression refusée : l'élément "${idOrCode}" est actuellement monté sur la machine ${attachedMachine}. Détachez-le vers l'Entrepôt d'abord.`,
        'warning'
      );
      return;
    }

    const hasMovements = (mouvements || []).some(
      (m) => m.ref === idOrCode || m.code_article === idOrCode
    );
    const hasInterventions = (correctiveInterventions || []).some(
      (i) => i.id_composant === idOrCode || i.id_part === idOrCode
    );
    const hasPreventive =
      (preventiveTasks || []).some(
        (t) => t.id_composant === idOrCode || t.id_part === idOrCode
      ) ||
      (preventiveExecutions || []).some(
        (e) => e.id_composant === idOrCode || e.id_part === idOrCode
      );
    const hasSortieExterne = (sortiesExterne || []).some(
      (s) => s.code_moteur === idOrCode || s.id_warehouse_item === idOrCode || s.id_composant === idOrCode
    );
    const hasBobinageHistory = Array.isArray(target?.historique_bobinage) && target.historique_bobinage.length > 0;

    if (hasMovements || hasInterventions || hasPreventive || hasSortieExterne || hasBobinageHistory) {
      const archiveStamp = new Date().toISOString();
      setWarehouseItems((prev) =>
        prev.map((it) =>
          it.id_warehouse_item === idOrCode || it.id === idOrCode
            ? {
                ...it,
                status: 'Hors service',
                statut: 'Archivé',
                is_active: false,
                actif: false,
                date_archivage: archiveStamp,
              }
            : it
        )
      );
      appendAuditEvent?.({
        actionType: 'WAREHOUSE_ITEM_ARCHIVED',
        entityType: 'WAREHOUSE_ITEM',
        entityId: String(idOrCode || '').trim(),
        before: target || { id_warehouse_item: idOrCode },
        after: { is_active: false, statut: 'Archivé', date_archivage: archiveStamp },
      });
      showToast?.(
        `Élément "${idOrCode}" archivé (Hors service) pour préserver l'historique des interventions et mouvements.`,
        'info'
      );
      return;
    }

    setWarehouseItems((prev) =>
      prev.filter((it) => it.id_warehouse_item !== idOrCode && it.id !== idOrCode)
    );
    appendAuditEvent?.({
      actionType: 'WAREHOUSE_ITEM_DELETED',
      entityType: 'WAREHOUSE_ITEM',
      entityId: String(idOrCode || '').trim(),
      before: target || { id_warehouse_item: idOrCode },
      after: null,
    });
    showToast?.(`Élément "${idOrCode}" supprimé définitivement.`, 'success');
  };

  const handleDirectAdjustStock = async (article, newTargetStock) => {
    if (
      !assertPdrPermission('stock.edit', 'ajuster un solde d’inventaire') ||
      !assertPdrPermission('movement.create', 'émettre un mouvement d’inventaire')
    ) {
      return false;
    }
    if (!article?.ref) return false;

    const clampedTarget = Math.max(0, Number(newTargetStock));
    if (!Number.isFinite(clampedTarget)) {
      showToast?.('Quantité cible d’inventaire invalide.', 'warning');
      return false;
    }

    const entrees = Number(article.entrees || 0);
    const sorties = Number(article.sorties || 0);
    const currentStock =
      article.stockActuel !== undefined && article.stockActuel !== null
        ? Number(article.stockActuel)
        : Number(article.stockInitial || 0) + entrees - sorties;
    const diff = clampedTarget - currentStock;
    if (diff === 0) return true;

    const now = new Date();
    const dateStr = now.toISOString().split('T')[0];
    const heureStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const currentUser = new AuthService().getCurrentUser();
    const mvtId = safeId('MVT_INV');
    const codeBon = `INV-${dateStr.replace(/-/g, '')}-${String(now.getTime()).slice(-4)}`;

    // AGENTS.md §1.3: Never mutate stockInitial to force a target balance — always emit an official INVENTAIRE movement
    const adjustmentMvt = {
      id: mvtId,
      code_bon: codeBon,
      num_commande: codeBon,
      date: dateStr,
      heure: heureStr,
      timestamp: now.toISOString(),
      ref: article.ref,
      designation: article.designation || article.ref,
      quantite: Math.abs(diff),
      stock_avant: currentStock,
      stock_apres: clampedTarget,
      seuil_min: Number(article.seuil ?? 3),
      unit: article.unite || article.unite_mesure || 'pcs',
      source_category: 'STOCK_PDR',
      type: diff > 0 ? 'Entrée Interne' : 'Sortie Interne',
      action_id: 'INVENTAIRE',
      technicien: currentUser?.name || 'Inventaire Magasin',
      id_technician: currentUser?.personnelId || currentUser?.id || '',
      validated_by_id: currentUser?.id || 'system',
      validated_by_name: currentUser?.name || 'Inventaire Magasin',
      commentaire: `Régularisation directe d'inventaire (${currentStock} → ${clampedTarget})`,
      statut: 'Effectué',
    };

    await handleAddMouvement(adjustmentMvt);
    appendAuditEvent?.({
      actionType: 'STOCK_INVENTORY_ADJUSTED',
      entityType: 'STOCK_ARTICLE',
      entityId: String(article.ref).trim().toUpperCase(),
      before: { ref: article.ref, stockActuel: currentStock },
      after: {
        ref: article.ref,
        stockActuel: clampedTarget,
        diff,
        movementId: mvtId,
        codeBon,
      },
    });
    showToast?.(
      `Inventaire régularisé pour ${article.ref} : ${currentStock} → ${clampedTarget} (${diff > 0 ? '+' : ''}${diff}).`,
      'success'
    );
    return true;
  };

  const handleQuickSortie = () => {
    startTransition(() => setCurrentTab('sortie'));
  };

  return {
    handleUpdateZone, handleDeleteZone,
    handleUpdateOperation, handleDeleteOperation,
    handleUpdateMachine, handleDeleteMachine,
    handleUpdateType, handleDeleteType,
    handleUpdateDesignation, handleDeleteDesignation,
    handleUpdateDiagnostic, handleDeleteDiagnostic,
    handleUpdateFamily, handleDeleteFamily,
    handleUpdateCompGroup, handleDeleteCompGroup,
    handleUpdatePartGroup, handleDeletePartGroup,
    handleUpdateCompFamily, handleDeleteCompFamily,
    handleUpdateCompTemplate, handleDeleteCompTemplate,
    handleUpdatePartType, handleDeletePartType,
    handleUpdatePartDesignation, handleDeletePartDesignation,
    handleUpdateTemplate, handleDeleteTemplate,
    handleAddTechnician, handleUpdateTechnician, handleDeleteTechnician, handleReassignTechnicianWorkload,
    handleAddOperation, handleAddMachine, handleAddArticle, handleAddMouvement,
    handleUpdateArticle, handleDeleteArticle,
    handleUpdateMouvement, handleDeleteMouvement,
    handleAddWarehouseItem, handleUpdateWarehouseItem, handleDeleteWarehouseItem,
    handleDirectAdjustStock, handleQuickSortie,
  };
}
