import { CorrectiveCalculationService } from '../../../domain/corrective/services/CorrectiveCalculationService';
import {
  validateLotoConsignation,
  validateLotoDeconsignation,
} from '../../../domain/corrective/lotoService';
import { safeId } from '../../../utils/safeId';
import type { CorrectiveInterventionItem } from '../../../types/store';
import { Logger } from '../../../core/logger/LoggerService';
import {
  resolveAuthoritativeActorRole,
  resolveActiveActorContext,
} from '../storeBootstrapSlice';
import {
  canManageCorrectiveValidationSession,
  matchesIntervention,
  type CorrectiveSliceKeys,
  type StoreGet,
} from './correctiveHelpers';

const GOVERNANCE_FORBIDDEN_ROLES = new Set([
  'VIEWER',
  'OBSERVATEUR',
  'RESPONSABLE_MAGASIN',
  'MAGASINIER',
  'STOREKEEPER',
  'RMG',
]);

export type CorrectiveGovernanceActionKeys = Pick<
  CorrectiveSliceKeys,
  | 'handleConsignInterventionLoto'
  | 'handleDeconsignInterventionLoto'
  | 'handleSaveInterventionReport'
  | 'handleAppendWorkOrderStreamEntry'
  | 'handleEscalateCorrectiveSla'
  | 'correctiveKpis'
  | 'correctiveParetoAnomalies'
  | 'correctiveParetoMachines'
  | 'correctiveParetoTypes'
  | 'correctivePreventiveRecommendations'
>;

export function createCorrectiveGovernanceActions(get: StoreGet): CorrectiveGovernanceActionKeys {
  return {
    handleConsignInterventionLoto: (id, payload = {}) => {
      const current = get().correctiveInterventions || [];
      const existing = current.find((i) => matchesIntervention(i, id));
      if (!existing) {
        return { valid: false, reason: 'Bon de travail introuvable.' };
      }

      const actor = resolveActiveActorContext();
      const effectiveRole = resolveAuthoritativeActorRole(payload?.actorRole, actor.actorRole);
      if (GOVERNANCE_FORBIDDEN_ROLES.has(effectiveRole)) {
        return {
          valid: false,
          reason: `Sécurité RBAC (${effectiveRole}) : consignation LOTO refusée.`,
        };
      }

      if (existing.statut === 'CLOTURE' || existing.statut === 'ANNULE') {
        return {
          valid: false,
          reason: 'Consignation impossible sur une intervention clôturée ou annulée.',
        };
      }

      const check = validateLotoConsignation(existing.loto, {
        ...payload,
        consignateur_id: payload.consignateur_id || actor.actorId,
        consignateur_name: payload.consignateur_name || actor.actorName,
      });
      if (!check.valid || !check.permit) {
        return { valid: false, reason: check.reason };
      }

      const nowIso = new Date().toISOString();
      const updated: CorrectiveInterventionItem = {
        ...existing,
        requires_loto: true,
        loto_status: check.permit.status,
        loto: check.permit,
        updated_at: nowIso,
      };

      get().setCorrectiveInterventions((prev) =>
        (prev || []).map((i) => (matchesIntervention(i, id) ? updated : i))
      );

      get().appendAuditEvent?.({
        actorId: check.permit.consignateur_id || actor.actorId,
        actorName: check.permit.consignateur_name || actor.actorName,
        actorRole: effectiveRole,
        actionType: 'LOTO_CONSIGNED',
        entityType: 'CORRECTIVE_BT',
        entityId: String(existing.id || id),
        before: { loto_status: existing.loto_status || existing.loto?.status || 'NON_REQUIS' },
        after: {
          loto_status: check.permit.status,
          num_cadenas: check.permit.num_cadenas,
          energy_types: check.permit.energy_types,
          vat_verified: check.permit.vat_verified,
        },
      });

      return { valid: true, intervention: updated };
    },

    handleDeconsignInterventionLoto: (id, payload = {}) => {
      const current = get().correctiveInterventions || [];
      const existing = current.find((i) => matchesIntervention(i, id));
      if (!existing) {
        return { valid: false, reason: 'Bon de travail introuvable.' };
      }

      const actor = resolveActiveActorContext();
      const effectiveRole = resolveAuthoritativeActorRole(payload?.actorRole, actor.actorRole);
      if (GOVERNANCE_FORBIDDEN_ROLES.has(effectiveRole)) {
        return {
          valid: false,
          reason: `Sécurité RBAC (${effectiveRole}) : déconsignation LOTO refusée.`,
        };
      }

      if (existing.statut === 'CLOTURE' || existing.statut === 'ANNULE') {
        return {
          valid: false,
          reason: 'Déconsignation impossible sur une intervention déjà clôturée ou annulée.',
        };
      }

      const check = validateLotoDeconsignation(existing.loto, {
        ...payload,
        actorRole: effectiveRole,
        deconsignateur_id: payload.deconsignateur_id || actor.actorId,
        deconsignateur_name: payload.deconsignateur_name || actor.actorName,
      });
      if (!check.valid || !check.permit) {
        return { valid: false, reason: check.reason };
      }

      const nowIso = new Date().toISOString();
      const updated: CorrectiveInterventionItem = {
        ...existing,
        requires_loto: true,
        loto_status: check.permit.status,
        loto: check.permit,
        updated_at: nowIso,
      };

      get().setCorrectiveInterventions((prev) =>
        (prev || []).map((i) => (matchesIntervention(i, id) ? updated : i))
      );

      get().appendAuditEvent?.({
        actorId: check.permit.deconsignateur_id || actor.actorId,
        actorName: check.permit.deconsignateur_name || actor.actorName,
        actorRole: effectiveRole,
        actionType: check.permit.override_break_lock
          ? 'LOTO_BREAK_LOCK_OVERRIDE'
          : 'LOTO_DECONSIGNED',
        entityType: 'CORRECTIVE_BT',
        entityId: String(existing.id || id),
        before: {
          loto_status: existing.loto_status || existing.loto?.status,
          consignateur_id: existing.loto?.consignateur_id || null,
        },
        after: {
          loto_status: check.permit.status,
          num_cadenas: check.permit.num_cadenas,
          deconsigned_at: check.permit.deconsigned_at,
          ...(check.permit.override_break_lock
            ? {
                override_break_lock: true,
                override_reason: check.permit.override_reason || '',
              }
            : {}),
        },
      });

      return { valid: true, intervention: updated };
    },

    handleSaveInterventionReport: (id, report, context = {}) => {
      const current = get().correctiveInterventions || [];
      const existing = current.find((i) => matchesIntervention(i, id));
      if (!existing) {
        return { valid: false, reason: 'Bon de travail introuvable pour enregistrement RCA.' };
      }

      const actor = resolveActiveActorContext();
      const effectiveRole = resolveAuthoritativeActorRole(context?.actorRole, actor.actorRole);
      if (GOVERNANCE_FORBIDDEN_ROLES.has(effectiveRole)) {
        return {
          valid: false,
          reason: `Sécurité RBAC (${effectiveRole}) : enregistrement du rapport technique refusé.`,
        };
      }
      if (report === null && !canManageCorrectiveValidationSession(effectiveRole)) {
        return {
          valid: false,
          reason:
            'Sécurité RBAC : seul un Administrateur ou Responsable Maintenance peut supprimer un rapport RCA existant.',
        };
      }

      const nowIso = new Date().toISOString();
      const savedById = String(context?.actorId || actor.actorId || 'ADMIN');
      const savedByName = String(context?.actorName || actor.actorName || 'Administrateur');

      const sanitizedReport = report
        ? {
            fields: { ...(report.fields || {}) },
            extraRcaRows: Array.isArray(report.extraRcaRows)
              ? report.extraRcaRows.map((row, idx) => ({
                  id: String(row?.id || `rca-${idx + 1}`),
                  component: String(row?.component || ''),
                  observation: String(row?.observation || ''),
                  impact: String(row?.impact || ''),
                }))
              : [],
            updatedAt: String(report.updatedAt || nowIso),
            savedById,
            savedByName,
          }
        : null;

      const rootCauseSummary = sanitizedReport
        ? String(sanitizedReport.fields.root_cause_detail || '').trim()
        : '';

      // Post-mortem RCA documentation is explicitly permitted on CLOTURE BTs without mutating statut, stock, or costs.
      const updated: CorrectiveInterventionItem = {
        ...existing,
        technical_report: sanitizedReport,
        ...(rootCauseSummary
          ? { cause_racine: rootCauseSummary }
          : report === null
          ? { cause_racine: '' }
          : {}),
        rapport_redige: sanitizedReport ? 'OUI' : 'NON',
        updated_at: nowIso,
      };

      get().setCorrectiveInterventions((prev) =>
        (prev || []).map((i) => (matchesIntervention(i, id) ? updated : i))
      );

      get().appendAuditEvent?.({
        actorId: savedById,
        actorName: savedByName,
        actorRole: effectiveRole,
        actionType: sanitizedReport ? 'CORRECTIVE_RCA_SAVED' : 'CORRECTIVE_RCA_CLEARED',
        entityType: 'CORRECTIVE_BT',
        entityId: String(existing.id || id),
        before: {
          has_report: Boolean(existing.technical_report),
          cause_racine: existing.cause_racine || '',
        },
        after: {
          has_report: Boolean(sanitizedReport),
          cause_racine: rootCauseSummary,
          extra_rca_rows: sanitizedReport ? sanitizedReport.extraRcaRows.length : 0,
        },
      });

      return { valid: true, intervention: updated };
    },

    handleAppendWorkOrderStreamEntry: (id, input) => {
      const current = get().correctiveInterventions || [];
      const existing = current.find((i) => matchesIntervention(i, id));
      if (!existing) {
        return { valid: false, reason: 'Bon de travail introuvable pour le journal.' };
      }

      const actor = resolveActiveActorContext();
      const effectiveRole = resolveAuthoritativeActorRole(input?.actorRole, actor.actorRole);
      if (GOVERNANCE_FORBIDDEN_ROLES.has(effectiveRole)) {
        return {
          valid: false,
          reason: `Sécurité RBAC (${effectiveRole}) : ajout au journal refusé.`,
        };
      }

      const cleanBody = String(input?.body || '').trim().slice(0, 2000);
      if (!cleanBody && !input?.attachment) {
        return {
          valid: false,
          reason: 'Veuillez saisir un commentaire ou joindre une photo.',
        };
      }

      // Guard: reject any accidental raw data: URI or invalid mediaId so localStorage SSOT never bloats
      const sanitizedAttachment = input?.attachment
        ? {
            mediaId: String(input.attachment.mediaId || '').trim(),
            mimeType: input.attachment.mimeType,
            sizeBytes: Math.max(0, Number(input.attachment.sizeBytes) || 0),
            ...(input.attachment.width ? { width: Number(input.attachment.width) } : {}),
            ...(input.attachment.height ? { height: Number(input.attachment.height) } : {}),
            ...(input.attachment.caption
              ? { caption: String(input.attachment.caption).trim().slice(0, 180) }
              : {}),
            uploadedToLan: Boolean(input.attachment.uploadedToLan),
          }
        : undefined;

      if (sanitizedAttachment && !/^[A-Za-z0-9_-]{6,64}$/.test(sanitizedAttachment.mediaId)) {
        return {
          valid: false,
          reason: 'Identifiant média invalide : stockage sécurisé refusé.',
        };
      }

      const nowIso = new Date().toISOString();
      const authorId = String(input?.actorId || actor.actorId || 'ADMIN').trim();
      const authorName = String(input?.actorName || actor.actorName || 'Administrateur').trim();

      const entry = {
        id: safeId('WOS'),
        type: input.type || 'COMMENT',
        createdAt: nowIso,
        authorId,
        authorName,
        authorRole: effectiveRole,
        body: cleanBody || sanitizedAttachment?.caption || 'Photo ajoutée',
        ...(sanitizedAttachment ? { attachment: sanitizedAttachment } : {}),
        ...(input?.meta ? { meta: { ...input.meta } } : {}),
      };

      const prevStream = Array.isArray(existing.work_order_stream)
        ? existing.work_order_stream
        : [];
      const updated: CorrectiveInterventionItem = {
        ...existing,
        work_order_stream: [...prevStream, entry],
        updated_at: nowIso,
      };

      get().setCorrectiveInterventions((prev) =>
        (prev || []).map((i) => (matchesIntervention(i, id) ? updated : i))
      );

      get().appendAuditEvent?.({
        actorId: authorId,
        actorName: authorName,
        actorRole: effectiveRole,
        actionType: 'WORK_ORDER_STREAM_UPDATED',
        entityType: 'CORRECTIVE_BT',
        entityId: String(existing.id || id),
        before: { streamCount: prevStream.length },
        after: {
          streamCount: prevStream.length + 1,
          entryType: entry.type,
          hasAttachment: Boolean(sanitizedAttachment),
          ...(sanitizedAttachment ? { mediaId: sanitizedAttachment.mediaId } : {}),
        },
      });

      return { valid: true, entry };
    },

    handleEscalateCorrectiveSla: (id, payload) => {
      if (!canManageCorrectiveValidationSession(payload?.actorRole)) {
        Logger.warn('[CorrectiveSlice] RBAC blocked handleEscalateCorrectiveSla');
        return {
          valid: false,
          reason:
            'Droits insuffisants : seuls les managers/superviseurs peuvent escalader un SLA.',
        };
      }

      const current = get().correctiveInterventions || [];
      const existing = current.find((i) => matchesIntervention(i, id));
      if (!existing) {
        return { valid: false, reason: 'Bon de travail introuvable pour escalade SLA.' };
      }

      const statut = String(existing.statut || existing.status || '').trim().toUpperCase();
      const isClosed =
        statut === 'CLOTURE' ||
        statut === 'CLOSED' ||
        statut === 'ANNULE' ||
        String(existing.action_fermee || '').trim().toUpperCase() === 'OUI';
      if (isClosed) {
        return {
          valid: false,
          reason: 'Impossible d’escalader le SLA d’une intervention déjà clôturée ou annulée.',
        };
      }

      const actor = resolveActiveActorContext();
      const effectiveRole = resolveAuthoritativeActorRole(
        payload?.actorRole,
        actor.actorRole || 'ADMIN'
      );
      const actorId = String(payload?.actorId || actor.actorId || 'ADMIN').trim();
      const actorName = String(payload?.actorName || actor.actorName || 'Superviseur').trim();
      const nowIso = new Date().toISOString();
      const prevPriority = String(existing.priorite || 'MOYENNE');
      const prevEscCount = Math.max(
        0,
        Number((existing as Record<string, unknown>).sla_escalation_count || 0) || 0
      );
      const nextEscCount = prevEscCount + 1;
      const reason = String(
        payload?.reason || 'Dépassement ou risque imminent SLA — priorité passée à HAUTE.'
      )
        .trim()
        .slice(0, 500);

      const prevStream = Array.isArray(existing.work_order_stream)
        ? existing.work_order_stream
        : [];
      const escEntry = {
        id: safeId('WOS'),
        type: 'STATUS_CHANGE' as const,
        createdAt: nowIso,
        authorId: actorId,
        authorName: actorName,
        authorRole: effectiveRole,
        body: `[ESCALADE SLA #${nextEscCount}] Priorité ${prevPriority} ➔ HAUTE — ${reason}`,
        meta: {
          slaEscalation: true,
          escalationCount: nextEscCount,
          previousPriority: prevPriority,
        },
      };

      const updated: CorrectiveInterventionItem = {
        ...existing,
        priorite: 'HAUTE',
        sla_escalated_at: nowIso,
        sla_escalated_by: actorName,
        sla_escalation_count: nextEscCount,
        sla_escalation_reason: reason,
        work_order_stream: [...prevStream, escEntry],
        updated_at: nowIso,
      };

      get().setCorrectiveInterventions((prev) =>
        (prev || []).map((i) => (matchesIntervention(i, id) ? updated : i))
      );

      get().appendAuditEvent?.({
        actorId,
        actorName,
        actorRole: effectiveRole,
        actionType: 'CORRECTIVE_SLA_ESCALATED',
        entityType: 'CORRECTIVE_BT',
        entityId: String(existing.id || id),
        before: {
          priorite: prevPriority,
          sla_escalation_count: prevEscCount,
        },
        after: {
          priorite: 'HAUTE',
          sla_escalation_count: nextEscCount,
          sla_escalated_at: nowIso,
          reason,
        },
        meta: {
          summary: `Escalade SLA #${nextEscCount} sur ${existing.num_bt || existing.id} (${existing.code_machine || 'N/A'})`,
        },
      });

      return { valid: true, intervention: updated };
    },

    correctiveKpis: () =>
      CorrectiveCalculationService.computeKpis(get().correctiveInterventions || []),
    correctiveParetoAnomalies: () =>
      CorrectiveCalculationService.computePareto(get().correctiveInterventions || [], 'anomalie'),
    correctiveParetoMachines: () =>
      CorrectiveCalculationService.computePareto(
        get().correctiveInterventions || [],
        'code_machine'
      ),
    correctiveParetoTypes: () =>
      CorrectiveCalculationService.computePareto(get().correctiveInterventions || [], 'type_panne'),
    correctivePreventiveRecommendations: () =>
      CorrectiveCalculationService.detectPreventiveRecommendations(
        get().correctiveInterventions || []
      ),
  };
}
