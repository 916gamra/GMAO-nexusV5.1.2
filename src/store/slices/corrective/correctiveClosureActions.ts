import SortieExterneService from '../../../application/services/SortieExterneService';
import { CorrectiveCalculationService } from '../../../domain/corrective/services/CorrectiveCalculationService';
import { WorkOrderStateMachine } from '../../../domain/corrective/services/WorkOrderStateMachine';
import { applyReplacementMovementToLedger } from '../../../core/domain/Blueprint';
import {
  isWorkshopOrderActive,
  getLinkedWorkshopOrdersForIntervention,
} from '../../../domain/corrective/workshopOrderService';
import { hasBlockingNeedRequestForIntervention } from '../../../domain/corrective/needRequestService';
import {
  canApplyHseOverride,
  evaluateHseComplianceForExecutor,
  resolveDualAttribution,
} from '../../../core/governance/dualAttributionService';
import { safeId } from '../../../utils/safeId';
import type {
  CorrectiveInterventionItem,
  ValidationReviewDecisionPayload,
} from '../../../types/store';
import type { IMouvement } from '../../../types/domain';
import { Logger } from '../../../core/logger/LoggerService';
import { resolveDirectExecutionModeForActor } from '../../../core/workspace/workspaceProfile';
import {
  resolveActiveSessionRole,
  resolveActiveActorContext,
  isMakerCheckerSelfApproval,
  normalizeInterventionNature,
  isPartAlreadyDeductedByStoreBon,
} from '../storeBootstrapSlice';
import {
  READ_ONLY_ROLES,
  areSamePdrLists,
  canExecuteCorrectiveSession,
  canManageCorrectiveValidationSession,
  computeDowntimeMinutesForClosure,
  matchesIntervention,
  normalizePdrItems,
  normalizeSessionRole,
  resolveCombinedWorkshopCost,
  resolveMachineAndTechnicianForBt,
  validateStockSufficiencyForDeduction,
  type CorrectiveSliceKeys,
  type StoreGet,
} from './correctiveHelpers';

export type CorrectiveClosureActionKeys = Pick<
  CorrectiveSliceKeys,
  | 'handleSubmitInterventionForValidation'
  | 'handleReviewInterventionValidation'
  | 'handleClotureIntervention'
>;

export function createCorrectiveClosureActions(get: StoreGet): CorrectiveClosureActionKeys {
  return {
    handleSubmitInterventionForValidation: (id, submissionData: Record<string, any> = {}) => {
      if (!canExecuteCorrectiveSession(submissionData?.actorRole)) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleSubmitInterventionForValidation');
        return null;
      }
      const current = get().correctiveInterventions || [];
      const existing = current.find((i) => matchesIntervention(i, id));
      if (!existing) return null;

      const existingStatus = WorkOrderStateMachine.normalizeStatus(existing.statut);
      if (existingStatus === 'CLOTURE' || existingStatus === 'ANNULE') {
        Logger.warn(
          `[CorrectiveSlice] Blocked handleSubmitInterventionForValidation on terminal BT (${existingStatus})`
        );
        return null;
      }

      const nowIso = new Date().toISOString();
      const actor = resolveActiveActorContext();
      const hasActiveSession = Boolean(resolveActiveSessionRole());
      const effectiveRole = normalizeSessionRole(submissionData?.actorRole) || actor.actorRole;

      const attribution = resolveDualAttribution({
        actor: {
          id: submissionData?.actorId || actor.actorId,
          name: submissionData?.actorName || actor.actorName,
          role: effectiveRole,
        },
        hasActiveSession,
        requestedExecutorId:
          submissionData.executed_by_id ??
          submissionData.technicien_matricule ??
          existing.executed_by_id ??
          existing.technicien_matricule,
        requestedExecutorName:
          submissionData.executed_by_name ??
          submissionData.intervenant ??
          existing.executed_by_name ??
          existing.intervenant,
        requestedChannel: submissionData.entry_channel ?? existing.entry_channel,
        coExecutors: submissionData.co_executors ?? existing.co_executors,
        technicians: get().technicians || [],
      });
      if (!attribution.allowed) {
        Logger.warn(
          `[CorrectiveSlice] Proxy attribution blocked handleSubmitInterventionForValidation: ${attribution.reason}`
        );
        return null;
      }

      const hseEval = evaluateHseComplianceForExecutor({
        technician: attribution.resolvedTechnician || null,
        technicianId: attribution.fields.executed_by_id,
        technicianName: attribution.fields.executed_by_name,
        registryHabilitations: get().technicianHabilitations || [],
        interventionOrTask: {
          type_panne: submissionData.type_panne ?? existing.type_panne,
          anomalie: submissionData.anomalie ?? existing.anomalie,
          travail_a_faire: submissionData.travail_a_faire ?? existing.travail_a_faire,
          requires_loto: Boolean(submissionData.requires_loto ?? existing.requires_loto),
          required_habilitations:
            submissionData.required_habilitations ?? (existing as any).required_habilitations,
        },
      });
      const hseWarningCodes = [...hseEval.expiredCodes, ...hseEval.missingCodes];
      const wantsHseOverride = submissionData?.hse_override === true;
      const hseOverrideAllowed = wantsHseOverride && canApplyHseOverride(effectiveRole);
      if (wantsHseOverride && !hseOverrideAllowed) {
        Logger.warn('[CorrectiveSlice] Blocked unauthorized HSE override on BT submission');
        return null;
      }
      const hseOverrideReason = hseOverrideAllowed
        ? String(submissionData?.hse_override_reason || 'Dérogation HSE saisie par coordinateur').trim()
        : undefined;

      const prevStatus = String(existing.validation_status || '').trim().toUpperCase();
      const prevNote = String(existing.validation_note || '').trim();
      const isResubmission = prevStatus === 'NEEDS_CLARIFICATION' || prevStatus === 'REJECTED';

      const rawProposed =
        submissionData.pieces_proposees ??
        submissionData.pieces_utilisees ??
        submissionData.pdr_proposees ??
        submissionData.pdr_utilisees ??
        existing.pieces_proposees ??
        [];
      const normalizedProposed = normalizePdrItems(rawProposed);

      const dDebut = String(
        submissionData.date_debut || existing.date_debut || existing.date || nowIso.slice(0, 10)
      );
      const hDebut = String(submissionData.heure_debut || existing.heure_debut || '08:00');
      const dFin = String(submissionData.date_fin_proposee || submissionData.date_fin || dDebut);
      const hFin = String(
        submissionData.heure_fin_proposee || submissionData.heure_fin || nowIso.slice(11, 16)
      );

      const timing = CorrectiveCalculationService.calculateWorkingTime(dDebut, hDebut, dFin, hFin);
      const nature = normalizeInterventionNature(
        submissionData.intervention_nature ?? existing.intervention_nature
      );
      const stockEffect = normalizedProposed.length > 0 ? 'RESERVED' : 'NONE';

      const updated: CorrectiveInterventionItem = {
        ...existing,
        ...submissionData,
        ...attribution.fields,
        ...(attribution.fields.executed_by_name
          ? { intervenant: attribution.fields.executed_by_name }
          : {}),
        ...(hseWarningCodes.length > 0 ? { hse_warning_codes: hseWarningCodes } : {}),
        ...(hseOverrideAllowed
          ? { hse_override: true, hse_override_reason: hseOverrideReason }
          : {}),
        ...(nature ? { intervention_nature: nature } : {}),
        pieces_proposees: normalizedProposed,
        pieces_claimed: normalizedProposed,
        pieces_utilisees: [],
        pdr_utilisees: [],
        pdr_quantite: 0,
        statut: existing.statut === 'CLOTURE' ? 'EN_COURS' : existing.statut || 'EN_COURS',
        action_fermee: 'NON',
        validation_status: 'PENDING_VALIDATION',
        validation_note: '',
        ...(isResubmission
          ? {
              previous_validation_status: prevStatus,
              previous_validation_note: prevNote,
              resubmitted_count: Number(existing.resubmitted_count || 0) + 1,
            }
          : {}),
        submitted_by_id: String(
          hasActiveSession
            ? attribution.fields.recorded_by_id || actor.actorId
            : submissionData.submitted_by_id || existing.submitted_by_id || actor.actorId
        ).trim(),
        submitted_by_name: String(
          hasActiveSession
            ? attribution.fields.recorded_by_name || actor.actorName
            : submissionData.submitted_by_name ||
              existing.submitted_by_name ||
              existing.intervenant ||
              actor.actorName
        ).trim(),
        submitted_at: String(submissionData.submitted_at || nowIso),
        date_fin_proposee: dFin,
        heure_fin_proposee: hFin,
        temps_intervention_propose: submissionData.temps_intervention_propose || timing.formatted,
        stock_deducted: false,
        stock_effect: stockEffect,
        updated_at: nowIso,
      };

      get().setCorrectiveInterventions((prev) =>
        (prev || []).map((i) => (matchesIntervention(i, id) ? updated : i))
      );

      if (hseOverrideAllowed && !hseEval.compliant) {
        get().appendAuditEvent?.({
          actorId: attribution.fields.recorded_by_id || actor.actorId,
          actorName: attribution.fields.recorded_by_name || actor.actorName,
          actorRole: effectiveRole,
          actionType: 'HSE_HABILITATION_OVERRIDE',
          entityType: 'CORRECTIVE_BT',
          entityId: String(updated.id || id),
          before: { compliant: false, requiredCodes: hseEval.requiredCodes },
          after: {
            hse_override: true,
            hse_override_reason: hseOverrideReason,
            expiredCodes: hseEval.expiredCodes,
            missingCodes: hseEval.missingCodes,
            recorded_by_name: attribution.fields.recorded_by_name,
            executed_by_name: attribution.fields.executed_by_name,
            entry_channel: attribution.fields.entry_channel,
          },
          meta: {
            summary: `Dérogation HSE BT (${hseWarningCodes.join(', ')}) — Saisi par ${attribution.fields.recorded_by_name} • Exécuté par ${attribution.fields.executed_by_name}`,
          },
        });
      }

      if (String(get().activeLiveInterventionId ?? '') === String(existing.id ?? id)) {
        get().setActiveLiveInterventionId(null);
      }

      return updated;
    },

    handleReviewInterventionValidation: (
      id,
      decisionData: ValidationReviewDecisionPayload = {},
      onAddMouvement = null
    ) => {
      if (!canManageCorrectiveValidationSession(decisionData?.actorRole)) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleReviewInterventionValidation');
        return null;
      }

      const current = get().correctiveInterventions || [];
      const existing = current.find((i) => matchesIntervention(i, id));
      if (!existing) return null;

      const existingStatus = WorkOrderStateMachine.normalizeStatus(existing.statut);
      if (
        String(existing.validation_status || '').toUpperCase() === 'APPROVED' ||
        existing.stock_deducted === true ||
        existingStatus === 'CLOTURE' ||
        existingStatus === 'ANNULE'
      ) {
        return null;
      }

      const nowIso = new Date().toISOString();
      const actor = resolveActiveActorContext();
      const hasActiveSession = Boolean(resolveActiveSessionRole());
      const explicitValidatorId = decisionData?.validated_by_id || decisionData?.reviewer_id;
      const decision = String(decisionData?.decision || 'APPROVED').trim().toUpperCase();
      if (decision !== 'APPROVED' && decision !== 'REJECTED' && decision !== 'NEEDS_CLARIFICATION') {
        Logger.warn(`[CorrectiveSlice] Rejected unrecognized validation decision: ${decision}`);
        return null;
      }
      const validatorId = String(explicitValidatorId || actor.actorId).trim();
      const validatorName = String(
        decisionData?.validated_by_name ||
          decisionData?.reviewer_name ||
          decisionData?.reviewerName ||
          actor.actorName
      ).trim();
      const validationNote = String(decisionData?.validation_note || decisionData?.notes || '').trim();

      if (decision === 'NEEDS_CLARIFICATION' || decision === 'REJECTED') {
        const nextStatus = decision === 'REJECTED' ? 'REJECTED' : 'NEEDS_CLARIFICATION';
        const updated: CorrectiveInterventionItem = {
          ...existing,
          validation_status: nextStatus,
          validated_by_id: validatorId,
          validated_by_name: validatorName,
          validated_at: nowIso,
          validation_note: validationNote,
          statut: 'EN_COURS',
          action_fermee: 'NON',
          stock_deducted: false,
          stock_effect: nextStatus === 'REJECTED' ? 'NONE' : existing.stock_effect || 'RESERVED',
          pieces_utilisees: [],
          updated_at: nowIso,
        };

        get().setCorrectiveInterventions((prev) =>
          (prev || []).map((i) => (matchesIntervention(i, id) ? updated : i))
        );

        get().appendAuditEvent({
          actorId: validatorId,
          actorName: validatorName,
          actorRole: actor.actorRole,
          actionType:
            nextStatus === 'REJECTED' ? 'VALIDATION_REJECTED' : 'VALIDATION_NEEDS_CLARIFICATION',
          entityType: 'CORRECTIVE_BT',
          entityId: String(existing.id || id),
          before: { validation_status: existing.validation_status },
          after: { validation_status: nextStatus, validation_note: validationNote },
        });
        return updated;
      }

      // Enforce Segregation of Duties (SoD): submitter cannot approve their own corrective claim
      const resolvedValidatorRole =
        normalizeSessionRole(decisionData?.actorRole) || actor.actorRole;
      if (
        isMakerCheckerSelfApproval({
          submitterId: existing.submitted_by_id,
          submitterName: existing.submitted_by_name || existing.intervenant,
          validatorId,
          validatorName,
          hasExplicitValidatorId: Boolean(explicitValidatorId),
          hasActiveSession,
          actorRole: resolvedValidatorRole,
        })
      ) {
        Logger.warn('[CorrectiveSlice] SoD blocked self-approval on BT validation', {
          btId: String(existing.id || id),
          validatorId,
        });
        return null;
      }

      // APPROVED branch: verify FSM guards first
      const linkedSorties = SortieExterneService.getLinkedOrdersForBt(
        existing,
        get().sortiesExterne || []
      );
      const openSorties = linkedSorties.some((s) =>
        SortieExterneService.isWorkshopOrderOpen(s.etat)
      );
      const linkedWorkshopOrders = getLinkedWorkshopOrdersForIntervention(
        existing,
        get().workshopOrders || []
      );
      const openWorkshopOrders = linkedWorkshopOrders.some((o) => isWorkshopOrderActive(o));
      const openNeedRequest = hasBlockingNeedRequestForIntervention(
        { ...existing, ...(decisionData || {}) },
        get().needRequests || []
      );

      const fsmCheck = WorkOrderStateMachine.validateTransition(existing, 'CLOTURE', {
        ...decisionData,
        action_realisee:
          decisionData?.action_realisee ||
          existing.action_realisee ||
          existing.travail_a_faire ||
          existing.anomalie ||
          'Validé',
        hasOpenWorkshopOrder: openSorties || openWorkshopOrders,
        hasOpenNeedRequest: openNeedRequest,
      });
      if (!fsmCheck.valid) return null;

      const claimedPieces = normalizePdrItems(
        existing.pieces_claimed ?? existing.pieces_proposees ?? existing.pdr_utilisees ?? []
      );
      const rawApproved =
        decisionData?.pieces_utilisees ??
        decisionData?.approvedItems ??
        existing.pieces_proposees ??
        existing.pdr_utilisees ??
        [];
      const approvedPieces = normalizePdrItems(rawApproved);
      const piecesEdited =
        Boolean(decisionData?.pieces_utilisees || decisionData?.approvedItems) &&
        !areSamePdrLists(claimedPieces, approvedPieces);
      const prevActionText = String(existing.action_realisee || '').trim();
      const nextActionText = String(decisionData?.action_realisee ?? existing.action_realisee ?? '').trim();
      const actionEdited =
        decisionData?.action_realisee !== undefined && nextActionText !== prevActionText;
      const prevNatureNorm = normalizeInterventionNature(existing.intervention_nature) || '';
      const nextNatureNorm =
        normalizeInterventionNature(decisionData?.intervention_nature ?? existing.intervention_nature) || '';
      const natureEdited =
        decisionData?.intervention_nature !== undefined && nextNatureNorm !== prevNatureNorm;
      const editedByAdmin = piecesEdited || actionEdited || natureEdited;

      const currentMovements = get().mouvements || [];
      const stockMap = new Map<string, any>();
      for (const s of get().rawStock || []) {
        const refKey = String(s?.ref || (s as any)?.reference || '').trim().toUpperCase();
        if (refKey) stockMap.set(refKey, s);
      }

      const targetBtId = String(existing.id || id);
      const skipDeduction = Boolean(decisionData?.skipStockDeduction);
      const stockSufficiency = validateStockSufficiencyForDeduction(
        approvedPieces,
        stockMap,
        currentMovements,
        existing.num_bon_saisi_par_tech,
        skipDeduction,
        targetBtId
      );
      if (!stockSufficiency.valid) return null;

      const bonRef = `BS-BT-${existing.id || id}`;
      const newMovements: IMouvement[] = [];
      const emittedIds: string[] = [];
      let totalPdrCost = 0;

      for (const piece of approvedPieces) {
        const stockMatch = stockMap.get(piece.ref.toUpperCase());
        const unitPrice =
          Number(piece.prix_unitaire) ||
          Number(stockMatch?.prixUnitaire) ||
          Number(stockMatch?.prix_unitaire) ||
          Number(stockMatch?.prix_achat_ht) ||
          Number(stockMatch?.prix) ||
          0;
        totalPdrCost += unitPrice * piece.quantite;

        const alreadyDeducted =
          skipDeduction ||
          isPartAlreadyDeductedByStoreBon(
            currentMovements,
            existing.num_bon_saisi_par_tech,
            piece.ref,
            targetBtId
          );
        if (!alreadyDeducted) {
          const mvtId = safeId('MVT');
          emittedIds.push(mvtId);
          newMovements.push({
            id: mvtId,
            code_bon: bonRef,
            num_bon_saisi_par_tech: existing.num_bon_saisi_par_tech,
            source_bt_id: String(existing.id || id),
            ...(existing.recorded_by_id ? { recorded_by_id: existing.recorded_by_id } : {}),
            ...(existing.recorded_by_name ? { recorded_by_name: existing.recorded_by_name } : {}),
            ...(existing.recorded_by_role ? { recorded_by_role: existing.recorded_by_role } : {}),
            ...(existing.executed_by_id ? { executed_by_id: existing.executed_by_id } : {}),
            ...(existing.executed_by_name ? { executed_by_name: existing.executed_by_name } : {}),
            ...(existing.entry_channel ? { entry_channel: existing.entry_channel } : {}),
            type: 'Sortie Interne',
            ref: piece.ref,
            designation: piece.designation || piece.ref,
            quantite: piece.quantite,
            date: existing.date_fin_proposee || nowIso.slice(0, 10),
            technicien:
              existing.executed_by_name ||
              existing.submitted_by_name ||
              existing.intervenant ||
              validatorName,
            id_machine_registered: existing.code_machine || existing.id_machine_registered,
            id_zone: existing.zone || existing.id_zone,
            action_id: 'CORRECTIVE',
            prix_unitaire: unitPrice,
          });
        }
      }

      if (newMovements.length > 0) {
        get().setMouvements((prev) => [...newMovements, ...(prev || [])]);
        if (typeof onAddMouvement === 'function') {
          for (const mv of newMovements) {
            onAddMouvement(mv);
          }
        }
      }

      // N4 Closed-Loop: Reset wear hours in machineElementsLedger for approved PDR replacements on target machine
      const targetBtMachine = String(
        existing.code_machine || existing.id_machine_registered || existing.id_machine || ''
      ).trim();
      if (
        targetBtMachine &&
        approvedPieces.length > 0 &&
        typeof get().setMachineElementsLedger === 'function'
      ) {
        const targetMachObj = (get().machines || []).find(
          (m: any) =>
            String(m?.id_machine_registered || m?.code_machine || m?.id || '')
              .trim()
              .toUpperCase() === targetBtMachine.toUpperCase()
        );
        const machineCounter = Number(
          (targetMachObj as any)?.compteur_actuel ?? (targetMachObj as any)?.compteur ?? 0
        );
        let currLedger = get().machineElementsLedger || [];
        let ledgerChanged = false;
        const installDate = String(
          decisionData?.date_fin || existing.date_fin_proposee || nowIso.slice(0, 10)
        );
        const techName = String(
          existing.executed_by_name || existing.submitted_by_name || existing.intervenant || validatorName
        ).trim();
        for (const piece of approvedPieces) {
          if (!piece?.ref || !(Number(piece.quantite) > 0)) continue;
          const { updatedElement, updatedLedger } = applyReplacementMovementToLedger(currLedger, {
            id_machine_registered: targetBtMachine,
            ref: piece.ref,
            date: installDate,
            technicien: techName,
            ...(machineCounter > 0 ? { compteur_installation: machineCounter } : {}),
          });
          if (updatedElement) {
            currLedger = updatedLedger as any;
            ledgerChanged = true;
          }
        }
        if (ledgerChanged) {
          get().setMachineElementsLedger(currLedger as any);
        }
      }

      const dDebut = String(existing.date_debut || existing.date || nowIso.slice(0, 10));
      const hDebut = String(existing.heure_debut || '08:00');
      const dFin = String(decisionData?.date_fin || existing.date_fin_proposee || dDebut);
      const hFin = String(decisionData?.heure_fin || existing.heure_fin_proposee || '17:00');
      const timing = CorrectiveCalculationService.calculateWorkingTime(dDebut, hDebut, dFin, hFin);
      const resolvedRepairMins =
        Number(decisionData?.temps_intervention_mins) ||
        existing.temps_intervention_mins ||
        timing.minutes;
      const resolvedDowntimeMins = computeDowntimeMinutesForClosure(
        { ...existing, ...decisionData },
        resolvedRepairMins
      );

      const coutAtelier = resolveCombinedWorkshopCost(
        existing,
        linkedSorties,
        linkedWorkshopOrders,
        decisionData?.cout_atelier
      );
      const coutPdr = Number(totalPdrCost.toFixed(2));
      const coutTotal = Number((coutPdr + coutAtelier).toFixed(2));
      const { machine: linkedMachine, technician: linkedTech } = resolveMachineAndTechnicianForBt(
        { ...existing, ...decisionData },
        get().machines || [],
        get().technicians || []
      );
      const tcoBreakdown = CorrectiveCalculationService.computeInterventionCostBreakdown(
        {
          ...existing,
          ...decisionData,
          cout_pdr: coutPdr,
          cout_atelier: coutAtelier,
          temps_intervention_mins: resolvedRepairMins,
          temps_arret_minutes: resolvedDowntimeMins,
        },
        { machine: linkedMachine, technician: linkedTech, stockMap }
      );
      const nature = normalizeInterventionNature(
        decisionData?.intervention_nature ?? existing.intervention_nature
      );

      const formattedRepair =
        decisionData?.temps_intervention ||
        existing.temps_intervention_propose ||
        timing.formatted;

      const closedBt: CorrectiveInterventionItem = {
        ...existing,
        ...decisionData,
        ...(nature ? { intervention_nature: nature } : {}),
        statut: 'CLOTURE',
        action_fermee: 'OUI',
        validation_status: 'APPROVED',
        validated_by_id: validatorId,
        validated_by_name: validatorName,
        validated_at: nowIso,
        validation_note: validationNote,
        validated_with_edits: editedByAdmin,
        pieces_claimed: claimedPieces,
        pieces_utilisees: approvedPieces,
        pdr_utilisees: approvedPieces,
        pdr_quantite: approvedPieces.reduce((sum, p) => sum + p.quantite, 0),
        date_fin: dFin,
        heure_fin: hFin,
        date_cloture: nowIso.slice(0, 10),
        temps_intervention: formattedRepair,
        temps_intervention_calc: formattedRepair,
        temps_intervention_mins: resolvedRepairMins,
        temps_arret_minutes: resolvedDowntimeMins,
        cout_pdr: coutPdr,
        cout_atelier: coutAtelier,
        taux_horaire: tcoBreakdown.tauxHoraire,
        cout_main_oeuvre: tcoBreakdown.coutMainOeuvre,
        cout_arret_horaire: tcoBreakdown.coutArretHoraire,
        cout_arret_production: tcoBreakdown.coutArretProduction,
        cout_total: coutTotal,
        cout_total_tco: tcoBreakdown.coutTotalTco,
        stock_deducted:
          emittedIds.length > 0 ||
          Boolean(existing.emitted_movement_ids?.length) ||
          (skipDeduction && approvedPieces.length > 0),
        stock_effect:
          emittedIds.length > 0
            ? 'APPLIED'
            : (skipDeduction || Boolean(existing.emitted_movement_ids?.length)) &&
              approvedPieces.length > 0
            ? 'ALREADY_DEDUCTED_BY_STORE'
            : 'NONE',
        emitted_movement_ids: Array.from(
          new Set([...(existing.emitted_movement_ids || []), ...emittedIds])
        ),
        updated_at: nowIso,
      };

      get().setCorrectiveInterventions((prev) =>
        (prev || []).map((i) => (matchesIntervention(i, id) ? closedBt : i))
      );

      const reviewDirectExecMode = resolveDirectExecutionModeForActor(resolvedValidatorRole);
      get().appendAuditEvent({
        actorId: validatorId,
        actorName: validatorName,
        actorRole: String(resolvedValidatorRole || actor.actorRole || ''),
        actionType: 'VALIDATION_APPROVED',
        entityType: 'CORRECTIVE_BT',
        entityId: String(existing.id || id),
        before: {
          validation_status: existing.validation_status,
          statut: existing.statut,
          ...(editedByAdmin
            ? {
                action_realisee: prevActionText,
                intervention_nature: prevNatureNorm || undefined,
                pieces_claimed: claimedPieces.map((p) => ({ ref: p.ref, quantite: p.quantite })),
              }
            : {}),
        },
        after: {
          validation_status: 'APPROVED',
          statut: 'CLOTURE',
          cout_total: coutTotal,
          cout_main_oeuvre: tcoBreakdown.coutMainOeuvre,
          cout_arret_production: tcoBreakdown.coutArretProduction,
          cout_total_tco: tcoBreakdown.coutTotalTco,
          validated_with_edits: editedByAdmin,
          ...(editedByAdmin
            ? {
                action_realisee: nextActionText,
                intervention_nature: nextNatureNorm || undefined,
                pieces_utilisees: approvedPieces.map((p) => ({ ref: p.ref, quantite: p.quantite })),
              }
            : {}),
          skip_stock_deduction: skipDeduction,
          emitted_movement_ids: emittedIds,
          ...(reviewDirectExecMode ? { executionMode: reviewDirectExecMode } : {}),
        },
      });
      if (reviewDirectExecMode === 'COORDINATOR_DIRECT') {
        get().appendAuditEvent({
          actorId: validatorId,
          actorName: validatorName,
          actorRole: String(resolvedValidatorRole || actor.actorRole || ''),
          actionType: 'COORDINATOR_DIRECT_EXECUTION',
          entityType: 'CORRECTIVE_BT',
          entityId: String(existing.id || id),
          before: { validation_status: existing.validation_status, statut: existing.statut },
          after: {
            executionMode: 'COORDINATOR_DIRECT',
            sourceAction: 'VALIDATION_APPROVED',
            statut: 'CLOTURE',
            emitted_movement_ids: emittedIds,
          },
        });
      }

      return closedBt;
    },

    handleClotureIntervention: (
      id,
      clotureData: Partial<CorrectiveInterventionItem> & Record<string, any> = {},
      onAddMouvement = null
    ) => {
      const current = get().correctiveInterventions || [];
      const existing = current.find((i) => matchesIntervention(i, id));
      if (!existing) return null;

      // Maker-Checker guard: Technicians / Operators cannot bypass supervisor validation on closure
      const effectiveRole = normalizeSessionRole(clotureData?.actorRole);
      if (READ_ONLY_ROLES.has(effectiveRole)) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleClotureIntervention for read-only role');
        return null;
      }
      if (
        effectiveRole === 'RESPONSABLE_MAGASIN' ||
        effectiveRole === 'MAGASINIER' ||
        effectiveRole === 'STOREKEEPER'
      ) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleClotureIntervention for storekeeper role');
        return null;
      }
      if (
        clotureData?.isTechnician === true ||
        effectiveRole === 'TECHNICIEN' ||
        effectiveRole === 'TECHNICIAN' ||
        effectiveRole === 'OPERATEUR' ||
        effectiveRole === 'OPERATOR'
      ) {
        return get().handleSubmitInterventionForValidation(id, {
          ...clotureData,
          pieces_proposees:
            clotureData?.pieces_proposees ??
            clotureData?.pieces_utilisees ??
            clotureData?.pdr_utilisees ??
            [],
          date_fin_proposee: clotureData?.date_fin_proposee ?? clotureData?.date_fin,
          heure_fin_proposee: clotureData?.heure_fin_proposee ?? clotureData?.heure_fin,
        });
      }
      if (!canManageCorrectiveValidationSession(effectiveRole)) {
        Logger.warn(
          '[CorrectiveSlice] RBAC blocked handleClotureIntervention for unauthorized role'
        );
        return null;
      }

      // Check linked open workshop/external orders or incomplete need requests
      const linkedSorties = SortieExterneService.getLinkedOrdersForBt(
        existing,
        get().sortiesExterne || []
      );
      const hasOpenSortie = linkedSorties.some((s) =>
        SortieExterneService.isWorkshopOrderOpen(s.etat)
      );
      const linkedWorkshopOrders = getLinkedWorkshopOrdersForIntervention(
        existing,
        get().workshopOrders || []
      );
      const hasOpenWorkshop = linkedWorkshopOrders.some((o) => isWorkshopOrderActive(o));
      const hasOpenNeed = hasBlockingNeedRequestForIntervention(
        { ...existing, ...clotureData },
        get().needRequests || []
      );

      const fsmResult = WorkOrderStateMachine.validateTransition(existing, 'CLOTURE', {
        ...clotureData,
        hasOpenWorkshopOrder:
          Boolean(clotureData?.hasOpenWorkshopOrder) || hasOpenSortie || hasOpenWorkshop,
        hasOpenNeedRequest: Boolean(clotureData?.hasOpenNeedRequest) || hasOpenNeed,
      });

      if (!fsmResult.valid) {
        return null;
      }

      const nowIso = new Date().toISOString();
      const actor = resolveActiveActorContext();
      const hasActiveSession = Boolean(resolveActiveSessionRole());
      const closureAttribution = resolveDualAttribution({
        actor: {
          id: clotureData?.actorId || actor.actorId,
          name: clotureData?.actorName || actor.actorName,
          role: effectiveRole || actor.actorRole,
        },
        hasActiveSession,
        requestedExecutorId:
          clotureData?.executed_by_id ??
          clotureData?.technicien_matricule ??
          existing.executed_by_id ??
          existing.technicien_matricule,
        requestedExecutorName:
          clotureData?.executed_by_name ??
          clotureData?.intervenant ??
          existing.executed_by_name ??
          existing.intervenant,
        requestedChannel: clotureData?.entry_channel ?? existing.entry_channel,
        coExecutors: clotureData?.co_executors ?? existing.co_executors,
        technicians: get().technicians || [],
      });
      if (!closureAttribution.allowed) {
        Logger.warn(
          `[CorrectiveSlice] Proxy attribution blocked handleClotureIntervention: ${closureAttribution.reason}`
        );
        return null;
      }

      const closureHseEval = evaluateHseComplianceForExecutor({
        technician: closureAttribution.resolvedTechnician || null,
        technicianId: closureAttribution.fields.executed_by_id,
        technicianName: closureAttribution.fields.executed_by_name,
        registryHabilitations: get().technicianHabilitations || [],
        interventionOrTask: {
          type_panne: clotureData?.type_panne ?? existing.type_panne,
          anomalie: clotureData?.anomalie ?? existing.anomalie,
          travail_a_faire: clotureData?.travail_a_faire ?? existing.travail_a_faire,
          requires_loto: Boolean(clotureData?.requires_loto ?? existing.requires_loto),
          required_habilitations:
            clotureData?.required_habilitations ?? (existing as any).required_habilitations,
        },
      });
      const closureHseWarningCodes = [...closureHseEval.expiredCodes, ...closureHseEval.missingCodes];
      const wantsClosureHseOverride = clotureData?.hse_override === true;
      const closureHseOverrideAllowed =
        wantsClosureHseOverride && canApplyHseOverride(effectiveRole || actor.actorRole);
      if (wantsClosureHseOverride && !closureHseOverrideAllowed) {
        Logger.warn('[CorrectiveSlice] Blocked unauthorized HSE override on BT closure');
        return null;
      }
      const closureHseOverrideReason = closureHseOverrideAllowed
        ? String(clotureData?.hse_override_reason || 'Dérogation HSE saisie par coordinateur').trim()
        : undefined;

      let pieces = normalizePdrItems(
        clotureData?.pieces_utilisees ??
          clotureData?.pdr_utilisees ??
          existing.pieces_utilisees ??
          []
      );
      if (pieces.length === 0) {
        const singleRef = String(clotureData?.pdr_ref || existing.pdr_ref || '').trim();
        const singleQty = Number(clotureData?.pdr_quantite ?? existing.pdr_quantite ?? 0);
        if (singleRef && Number.isFinite(singleQty) && singleQty > 0) {
          pieces = normalizePdrItems([
            {
              ref: singleRef,
              designation: String(
                clotureData?.pdr_designation || existing.pdr_designation || singleRef
              ).trim(),
              quantite: singleQty,
              prix_unitaire: Number(clotureData?.pdr_prix ?? existing.pdr_prix ?? 0) || 0,
            },
          ]);
        }
      }

      const currentMovements = get().mouvements || [];
      const stockMap = new Map<string, any>();
      for (const s of get().rawStock || []) {
        const refKey = String(s?.ref || (s as any)?.reference || '').trim().toUpperCase();
        if (refKey) stockMap.set(refKey, s);
      }

      const targetBtId = String(existing.id || id);
      const skipDeduction = Boolean(clotureData?.skipStockDeduction);
      const stockSufficiency = validateStockSufficiencyForDeduction(
        pieces,
        stockMap,
        currentMovements,
        clotureData?.num_bon_saisi_par_tech ?? existing.num_bon_saisi_par_tech,
        skipDeduction,
        targetBtId
      );
      if (!stockSufficiency.valid) {
        return null;
      }

      const manualBon = String(
        clotureData?.num_bon_saisi_par_tech || existing.num_bon_saisi_par_tech || ''
      ).trim();
      const baseBtBon = `BS-BT-${existing.num_bt || existing.id || id}`;

      const newMovements: IMouvement[] = [];
      const emittedIds: string[] = [];
      let totalPdrCost = 0;

      for (let idx = 0; idx < pieces.length; idx++) {
        const piece = pieces[idx];
        const stockMatch = stockMap.get(piece.ref.toUpperCase());
        const unitPrice =
          Number(piece.prix_unitaire) ||
          Number(stockMatch?.prixUnitaire) ||
          Number(stockMatch?.prix_unitaire) ||
          Number(stockMatch?.prix_achat_ht) ||
          Number(stockMatch?.prix) ||
          0;
        totalPdrCost += unitPrice * piece.quantite;

        const bonRef = manualBon || (pieces.length > 1 ? `${baseBtBon}-${idx + 1}` : baseBtBon);

        const alreadyDeducted =
          skipDeduction ||
          isPartAlreadyDeductedByStoreBon(
            currentMovements,
            clotureData?.num_bon_saisi_par_tech ?? existing.num_bon_saisi_par_tech,
            piece.ref,
            targetBtId
          );
        if (!alreadyDeducted) {
          const mvtId = safeId('MVT');
          emittedIds.push(mvtId);
          newMovements.push({
            id: mvtId,
            code_bon: bonRef,
            source_bt_id: String(existing.id || id),
            ...(closureAttribution.fields.recorded_by_id
              ? { recorded_by_id: closureAttribution.fields.recorded_by_id }
              : {}),
            ...(closureAttribution.fields.recorded_by_name
              ? { recorded_by_name: closureAttribution.fields.recorded_by_name }
              : {}),
            ...(closureAttribution.fields.recorded_by_role
              ? { recorded_by_role: closureAttribution.fields.recorded_by_role }
              : {}),
            ...(closureAttribution.fields.executed_by_id
              ? { executed_by_id: closureAttribution.fields.executed_by_id }
              : {}),
            ...(closureAttribution.fields.executed_by_name
              ? { executed_by_name: closureAttribution.fields.executed_by_name }
              : {}),
            ...(closureAttribution.fields.entry_channel
              ? { entry_channel: closureAttribution.fields.entry_channel }
              : {}),
            type: 'Sortie Interne',
            ref: piece.ref,
            designation: piece.designation || piece.ref,
            quantite: piece.quantite,
            date: clotureData?.date_fin || nowIso.slice(0, 10),
            technicien:
              closureAttribution.fields.executed_by_name ||
              clotureData?.intervenant ||
              existing.intervenant ||
              actor.actorName,
            id_machine_registered: existing.code_machine || existing.id_machine_registered,
            id_zone: existing.zone || existing.id_zone,
            action_id: 'CORRECTIVE',
            prix_unitaire: unitPrice,
          });
        }
      }

      if (newMovements.length > 0) {
        get().setMouvements((prev) => [...newMovements, ...(prev || [])]);
        if (typeof onAddMouvement === 'function') {
          for (const mv of newMovements) {
            onAddMouvement(mv);
          }
        }
      }

      // N4 Closed-Loop: Reset wear hours in machineElementsLedger for consumed PDR replacements on direct BT closure
      const targetCloseMachine = String(
        clotureData?.code_machine ||
          existing.code_machine ||
          existing.id_machine_registered ||
          existing.id_machine ||
          ''
      ).trim();
      if (
        targetCloseMachine &&
        pieces.length > 0 &&
        typeof get().setMachineElementsLedger === 'function'
      ) {
        const targetMachObj = (get().machines || []).find(
          (m: any) =>
            String(m?.id_machine_registered || m?.code_machine || m?.id || '')
              .trim()
              .toUpperCase() === targetCloseMachine.toUpperCase()
        );
        const machineCounter = Number(
          (targetMachObj as any)?.compteur_actuel ?? (targetMachObj as any)?.compteur ?? 0
        );
        let currLedger = get().machineElementsLedger || [];
        let ledgerChanged = false;
        const installDate = String(clotureData?.date_fin || nowIso.slice(0, 10));
        const techName = String(
          clotureData?.intervenant || existing.intervenant || actor.actorName
        ).trim();
        for (const piece of pieces) {
          if (!piece?.ref || !(Number(piece.quantite) > 0)) continue;
          const { updatedElement, updatedLedger } = applyReplacementMovementToLedger(currLedger, {
            id_machine_registered: targetCloseMachine,
            ref: piece.ref,
            date: installDate,
            technicien: techName,
            ...(machineCounter > 0 ? { compteur_installation: machineCounter } : {}),
          });
          if (updatedElement) {
            currLedger = updatedLedger as any;
            ledgerChanged = true;
          }
        }
        if (ledgerChanged) {
          get().setMachineElementsLedger(currLedger as any);
        }
      }

      const dDebut = String(clotureData?.date_debut || existing.date_debut || nowIso.slice(0, 10));
      const hDebut = String(clotureData?.heure_debut || existing.heure_debut || '08:00');
      const dFin = String(clotureData?.date_fin || nowIso.slice(0, 10));
      const hFin = String(clotureData?.heure_fin || nowIso.slice(11, 16));
      const timing = CorrectiveCalculationService.calculateWorkingTime(dDebut, hDebut, dFin, hFin);
      const resolvedRepairMins =
        Number(clotureData?.temps_intervention_mins) ||
        existing.temps_intervention_mins ||
        timing.minutes;
      const resolvedDowntimeMins = computeDowntimeMinutesForClosure(
        { ...existing, ...clotureData },
        resolvedRepairMins
      );

      const coutPdr = Number(totalPdrCost.toFixed(2));
      const coutAtelier = resolveCombinedWorkshopCost(
        existing,
        linkedSorties,
        linkedWorkshopOrders,
        clotureData?.cout_atelier
      );
      const coutTotal = Number((coutPdr + coutAtelier).toFixed(2));
      const { machine: linkedMachine, technician: linkedTech } = resolveMachineAndTechnicianForBt(
        { ...existing, ...clotureData },
        get().machines || [],
        get().technicians || []
      );
      const tcoBreakdown = CorrectiveCalculationService.computeInterventionCostBreakdown(
        {
          ...existing,
          ...clotureData,
          cout_pdr: coutPdr,
          cout_atelier: coutAtelier,
          temps_intervention_mins: resolvedRepairMins,
          temps_arret_minutes: resolvedDowntimeMins,
        },
        { machine: linkedMachine, technician: linkedTech, stockMap }
      );
      const nature = normalizeInterventionNature(
        clotureData?.intervention_nature ?? existing.intervention_nature
      );

      const firstPiece = pieces[0];
      const summaryDesignation = firstPiece
        ? pieces.length > 1
          ? `${firstPiece.designation} (+${pieces.length - 1} réf.)`
          : firstPiece.designation
        : clotureData?.pdr_designation ?? existing.pdr_designation;

      const formattedRepair = clotureData?.temps_intervention || timing.formatted;

      const closedBt: CorrectiveInterventionItem = {
        ...existing,
        ...clotureData,
        ...closureAttribution.fields,
        ...(closureAttribution.fields.executed_by_name
          ? { intervenant: closureAttribution.fields.executed_by_name }
          : {}),
        ...(closureHseWarningCodes.length > 0 ? { hse_warning_codes: closureHseWarningCodes } : {}),
        ...(closureHseOverrideAllowed
          ? { hse_override: true, hse_override_reason: closureHseOverrideReason }
          : {}),
        ...(nature ? { intervention_nature: nature } : {}),
        statut: 'CLOTURE',
        action_fermee: 'OUI',
        validation_status: 'APPROVED',
        validated_by_id: String(clotureData?.validated_by_id || actor.actorId),
        validated_by_name: String(clotureData?.validated_by_name || actor.actorName),
        validated_at: nowIso,
        pieces_utilisees: pieces,
        pdr_utilisees: pieces,
        ...(firstPiece
          ? {
              pdr_ref: firstPiece.ref,
              pdr_designation: summaryDesignation,
            }
          : {}),
        pdr_quantite: pieces.reduce((sum, p) => sum + p.quantite, 0),
        date_fin: dFin,
        heure_fin: hFin,
        date_cloture: clotureData?.date_cloture || dFin,
        temps_intervention: formattedRepair,
        temps_intervention_calc: formattedRepair,
        temps_intervention_mins: resolvedRepairMins,
        temps_arret_minutes: resolvedDowntimeMins,
        cout_pdr: coutPdr,
        cout_atelier: coutAtelier,
        taux_horaire: tcoBreakdown.tauxHoraire,
        cout_main_oeuvre: tcoBreakdown.coutMainOeuvre,
        cout_arret_horaire: tcoBreakdown.coutArretHoraire,
        cout_arret_production: tcoBreakdown.coutArretProduction,
        cout_total: coutTotal,
        cout_total_tco: tcoBreakdown.coutTotalTco,
        stock_deducted:
          emittedIds.length > 0 ||
          Boolean(existing.emitted_movement_ids?.length) ||
          (skipDeduction && pieces.length > 0),
        stock_effect:
          emittedIds.length > 0
            ? 'APPLIED'
            : (skipDeduction || Boolean(existing.emitted_movement_ids?.length)) && pieces.length > 0
            ? 'ALREADY_DEDUCTED_BY_STORE'
            : 'NONE',
        emitted_movement_ids: Array.from(
          new Set([...(existing.emitted_movement_ids || []), ...emittedIds])
        ),
        updated_at: nowIso,
      };

      get().setCorrectiveInterventions((prev) =>
        (prev || []).map((i) => (matchesIntervention(i, id) ? closedBt : i))
      );

      const resolvedAuditRole = effectiveRole || actor.actorRole;
      const closureDirectExecMode = resolveDirectExecutionModeForActor(resolvedAuditRole);
      get().appendAuditEvent?.({
        actorId: String(clotureData?.validated_by_id || actor.actorId),
        actorName: String(clotureData?.validated_by_name || actor.actorName),
        actorRole: resolvedAuditRole,
        actionType: 'CORRECTIVE_BT_CLOSED',
        entityType: 'CORRECTIVE_BT',
        entityId: String(existing.id || id),
        before: { statut: existing.statut, action_fermee: existing.action_fermee },
        after: {
          statut: 'CLOTURE',
          cout_total: coutTotal,
          cout_main_oeuvre: tcoBreakdown.coutMainOeuvre,
          cout_arret_production: tcoBreakdown.coutArretProduction,
          cout_total_tco: tcoBreakdown.coutTotalTco,
          temps_intervention_mins: resolvedRepairMins,
          temps_arret_minutes: resolvedDowntimeMins,
          emitted_movement_ids: emittedIds,
          ...(closureDirectExecMode ? { executionMode: closureDirectExecMode } : {}),
          recorded_by_name: closureAttribution.fields.recorded_by_name,
          executed_by_name: closureAttribution.fields.executed_by_name,
          entry_channel: closureAttribution.fields.entry_channel,
        },
      });
      if (closureDirectExecMode === 'COORDINATOR_DIRECT') {
        get().appendAuditEvent?.({
          actorId: String(clotureData?.validated_by_id || actor.actorId),
          actorName: String(clotureData?.validated_by_name || actor.actorName),
          actorRole: resolvedAuditRole,
          actionType: 'COORDINATOR_DIRECT_EXECUTION',
          entityType: 'CORRECTIVE_BT',
          entityId: String(existing.id || id),
          before: { statut: existing.statut, action_fermee: existing.action_fermee },
          after: {
            executionMode: 'COORDINATOR_DIRECT',
            sourceAction: 'CORRECTIVE_BT_CLOSED',
            statut: 'CLOTURE',
            emitted_movement_ids: emittedIds,
            recorded_by_name: closureAttribution.fields.recorded_by_name,
            executed_by_name: closureAttribution.fields.executed_by_name,
            entry_channel: closureAttribution.fields.entry_channel,
          },
        });
      }
      if (closureHseOverrideAllowed && !closureHseEval.compliant) {
        get().appendAuditEvent?.({
          actorId: closureAttribution.fields.recorded_by_id || actor.actorId,
          actorName: closureAttribution.fields.recorded_by_name || actor.actorName,
          actorRole: resolvedAuditRole,
          actionType: 'HSE_HABILITATION_OVERRIDE',
          entityType: 'CORRECTIVE_BT',
          entityId: String(existing.id || id),
          before: { compliant: false, requiredCodes: closureHseEval.requiredCodes },
          after: {
            hse_override: true,
            hse_override_reason: closureHseOverrideReason,
            expiredCodes: closureHseEval.expiredCodes,
            missingCodes: closureHseEval.missingCodes,
            recorded_by_name: closureAttribution.fields.recorded_by_name,
            executed_by_name: closureAttribution.fields.executed_by_name,
            entry_channel: closureAttribution.fields.entry_channel,
          },
          meta: {
            summary: `Dérogation HSE Clôture BT (${closureHseWarningCodes.join(', ')}) — Saisi par ${closureAttribution.fields.recorded_by_name} • Exécuté par ${closureAttribution.fields.executed_by_name}`,
          },
        });
      }

      // Sync linked warehouse component status if requested at BT closure
      const compId = String(clotureData?.id_composant || existing.id_composant || '').trim();
      const compStatus = clotureData?.statut_composant_cloture;
      if (compId && compStatus) {
        get().setWarehouseItems((prev) =>
          (prev || []).map((w: any) => {
            const wId = String(w?.id_warehouse_item || w?.id || '').trim();
            if (wId !== compId) return w;
            return {
              ...w,
              status: compStatus,
              derniere_intervention_bt: existing.num_bt || existing.id,
              updated_at: nowIso,
            };
          })
        );
      }

      if (String(get().activeLiveInterventionId ?? '') === String(existing.id ?? id)) {
        get().setActiveLiveInterventionId(null);
      }

      return closedBt;
    },
  };
}
