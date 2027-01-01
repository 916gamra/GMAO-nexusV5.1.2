import { randomUUID } from 'crypto';
import type express from 'express';
import { normalizeType } from '../../application/IncrementalStockIndex.ts';
import {
  clampMakerCheckerRecordForRole,
  normalizeServerRole,
} from '../../core/security/serverRbacPolicy.ts';
import {
  buildSoloBridgePayloadFromNexus,
  isFieldLedgerReturnPayload,
  reconcileFieldLedgerReturnIntoNexus,
  type FieldLedgerReconcileSummary,
  type SoloNexusBridgePayloadV1,
} from '../../core/workspace/soloFieldLedgerBridge.ts';
import { validateProjectedStockInvariant } from '../stockInvariantGuard.ts';
import { validateProjectedLotoInvariant } from '../lotoInvariantGuard.ts';
import type {
  AuditWriteContext,
  FieldLedgerEnvelopeRecord,
  GmaoApiRequest,
  GmaoDbState,
  PersistStateTransactionHooks,
  ServerRecord,
} from '../types.ts';

const MAX_ENVELOPE_ID_LENGTH = 200;

export const FIELD_LEDGER_ENVELOPE_LIMITS = {
  zones: 200,
  machines: 500,
  records: 500,
  stockMovements: 500,
} as const;

export interface FieldLedgerEnvelopeStore {
  hasFieldLedgerEnvelope: (envelopeId: string) => boolean;
  listRecentFieldLedgerEnvelopes: (limit: number) => FieldLedgerEnvelopeRecord[];
}

function isEnvelopeUniqueConstraintError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    msg.includes('UNIQUE constraint failed') &&
    msg.includes('gmao_field_ledger_envelopes')
  );
}

export interface FieldLedgerLanSnapshotPayload extends SoloNexusBridgePayloadV1 {
  fieldRoster: Array<{
    id: string;
    name: string;
    specialite?: string;
    zone?: string;
  }>;
}

export interface FieldLedgerReturnIngestionSummary extends FieldLedgerReconcileSummary {
  pendingSortieDemandsCreated: number;
  makerCheckerClampedCount: number;
  skippedUnauthorizedMovements: number;
}

function getArraySlice(state: GmaoDbState, key: string): ServerRecord[] {
  const val = state[key];
  return Array.isArray(val) ? (val as ServerRecord[]) : [];
}

function toFiniteNumber(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function isRecordArchived(rec: ServerRecord | null | undefined): boolean {
  if (!rec || typeof rec !== 'object') return false;
  const status = String(rec.status || rec.statut || '').trim().toUpperCase();
  return (
    rec.archived === true ||
    rec.is_active === false ||
    rec.actif === false ||
    rec.isActive === false ||
    status === 'ARCHIVE' ||
    status === 'ARCHIVEE'
  );
}

/**
 * Computes canonical live `stockActuel = Math.max(0, stockInitial + entrees - sorties)`
 * for each stock article using `IncrementalStockIndex.normalizeType`.
 */
function enrichRawStockWithLiveBalances(
  rawStock: ReadonlyArray<ServerRecord>,
  mouvements: ReadonlyArray<ServerRecord>
): ServerRecord[] {
  const deltaByRef = new Map<string, number>();
  for (const mvt of mouvements) {
    if (!mvt || typeof mvt !== 'object') continue;
    const refKey = String(mvt.ref ?? mvt.Ref ?? mvt.code_article ?? '')
      .trim()
      .toUpperCase();
    if (!refKey) continue;
    const qty = toFiniteNumber(mvt.quantite ?? mvt.quantity);
    if (qty <= 0) continue;
    const kind = normalizeType(String(mvt.type ?? ''));
    if (kind === 'ENTREE') {
      deltaByRef.set(refKey, (deltaByRef.get(refKey) ?? 0) + qty);
    } else if (kind === 'SORTIE') {
      deltaByRef.set(refKey, (deltaByRef.get(refKey) ?? 0) - qty);
    }
  }

  return rawStock
    .filter((item) => item && !isRecordArchived(item))
    .map((item) => {
      const refKey = String(item.ref ?? item.Ref ?? '')
        .trim()
        .toUpperCase();
      const stockInitial = toFiniteNumber(
        item.stockInitial ?? item.stock_initial ?? item.initialStock
      );
      const liveBalance = Math.max(0, stockInitial + (deltaByRef.get(refKey) ?? 0));
      return {
        ...item,
        stockActuel: liveBalance,
      };
    });
}

function resolveExecutorFromRoster(
  rawNameOrId: string | undefined,
  technicians: ReadonlyArray<ServerRecord>,
  fallbackId: string,
  fallbackName: string
): { id: string; name: string } {
  const clean = String(rawNameOrId || '').trim();
  if (!clean) {
    return { id: fallbackId, name: fallbackName };
  }
  const needle = clean.toUpperCase();
  const matched = technicians.find((t) => {
    if (!t || typeof t !== 'object') return false;
    const candidates = [t.id_technician, t.id, t.code, t.nom, t.name]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);
    return candidates.includes(needle);
  });
  if (matched) {
    return {
      id: String(matched.id_technician || matched.id || matched.code || clean).trim(),
      name: String(matched.nom || matched.name || clean).trim(),
    };
  }
  return { id: clean, name: clean };
}

/**
 * Mounts LAN Field-Ledger Synchronization & Coordinator Ingestion Routes:
 *  - `GET  /api/gmao/field-ledger/snapshot`  — Live canonical bridge snapshot (+ active field roster)
 *  - `POST /api/gmao/field-ledger/return`    — Idempotent, RBAC-enforced, stock-guarded return ingestion
 *  - `GET  /api/gmao/field-ledger/envelopes` — Recent ingested return envelope audit history (Coordinator/Admin)
 *
 * Security & Governance Guarantees:
 *  - Requires a server-verified signed session (`resolvedServerActor.sessionVerified === true`).
 *  - `VIEWER` is strictly rejected (`403`) on write routes.
 *  - `ADMIN` & `RESPONSABLE_MAINTENANCE` ingest under `COORDINATOR_DIRECT` with server-stamped Dual Attribution
 *    and atomic `validateProjectedStockInvariant` rollback (`409 STOCK_NEGATIVE_PREVENTED`).
 *  - `TECHNICIEN` & `OPERATEUR` are clamped to `PENDING_VALIDATION` (cannot self-approve BTs/PMs, cannot
 *    impersonate other technicians, and stock `SORTIE` items are routed into pending `sortieDemands`).
 *  - Strictly idempotent by `envelopeId` persisted atomically in indexed SQLite table
 *    `gmao_field_ledger_envelopes` (O(1) PK lookup; prevents `dbState.auditEvents` bloat).
 *    Legacy JSON storage mode falls back cleanly to `dbState.auditEvents` using `randomUUID()`.
 */
export function mountFieldLedgerRoutes(
  app: express.Application,
  deps: {
    dbState: GmaoDbState;
    persistState: (
      auditContext?: AuditWriteContext,
      rollbackState?: () => void,
      txHooks?: PersistStateTransactionHooks
    ) => Promise<void>;
    withStateMutationLock: <T>(fn: () => Promise<T>) => Promise<T>;
    fieldLedgerEnvelopeStore?: FieldLedgerEnvelopeStore | null;
  }
): void {
  const {
    dbState,
    persistState,
    withStateMutationLock,
    fieldLedgerEnvelopeStore = null,
  } = deps;

  const sendDuplicateEnvelopeResponse = (
    res: express.Response,
    envelopeId: string
  ) => {
    res.setHeader('ETag', `W/"v${dbState.version}"`);
    return res.status(200).json({
      success: true,
      alreadyIngested: true,
      duplicate: true,
      envelopeId,
      version: dbState.version,
      updatedAt: dbState.updatedAt,
      summary: {
        zonesAdded: 0,
        metersUpdated: 0,
        correctiveAdded: 0,
        correctiveUpdated: 0,
        preventiveAdded: 0,
        movementsAdded: 0,
        pendingSortieDemandsCreated: 0,
        makerCheckerClampedCount: 0,
        skippedUnauthorizedMovements: 0,
        totalApplied: 0,
      },
    });
  };

  // 1. Live Snapshot for Field Ledger / Coordinator LAN clients
  app.get('/api/gmao/field-ledger/snapshot', (req, res) => {
    const gmaoReq = req as GmaoApiRequest;
    const actor = gmaoReq.resolvedServerActor;
    if (actor?.isArchivedActor || actor?.identityStatus === 'ARCHIVED') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'ACTOR_ARCHIVED',
        message: 'Actor profile is archived/inactive and cannot access Field-Ledger snapshot.',
      });
    }
    if (!actor?.sessionVerified || actor.identityStatus !== 'VERIFIED') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'SERVER_SESSION_REQUIRED',
        message: 'Verified server session required to fetch Field-Ledger snapshot.',
      });
    }

    const rawStock = getArraySlice(dbState, 'rawStock');
    const mouvements = getArraySlice(dbState, 'mouvements');
    const enrichedStock = enrichRawStockWithLiveBalances(rawStock, mouvements);
    const technicians = getArraySlice(dbState, 'technicians');

    const baseSnapshot = buildSoloBridgePayloadFromNexus({
      zones: getArraySlice(dbState, 'zones') as any,
      machines: getArraySlice(dbState, 'machines') as any,
      stockItems: enrichedStock as any,
      correctiveInterventions: getArraySlice(dbState, 'correctiveInterventions') as any,
      preventiveTasks: getArraySlice(dbState, 'preventiveTasks') as any,
      currentUser: {
        id: actor.actorId || actor.actorName,
        name: actor.actorName,
        role: actor.effectiveRole,
      },
      source: 'NEXUS_DESKTOP',
    });

    const fieldRoster = technicians
      .filter((t) => t && !isRecordArchived(t))
      .map((t) => ({
        id: String(t.id_technician || t.id || t.code || '').trim(),
        name: String(t.nom || t.name || t.id_technician || t.id || '').trim(),
        specialite:
          typeof t.specialite === 'string' && t.specialite.trim()
            ? t.specialite.trim()
            : undefined,
        zone:
          typeof (t.id_zone || t.zone) === 'string' && String(t.id_zone || t.zone).trim()
            ? String(t.id_zone || t.zone).trim()
            : undefined,
      }))
      .filter((entry) => Boolean(entry.id && entry.name));

    const payload: FieldLedgerLanSnapshotPayload = {
      ...baseSnapshot,
      fieldRoster,
    };

    res.setHeader('ETag', `W/"v${dbState.version}"`);
    return res.json({
      success: true,
      version: dbState.version,
      updatedAt: dbState.updatedAt,
      data: payload,
    });
  });

  // 2. Recent Ingested Return Envelopes (ADMIN / RESPONSABLE_MAINTENANCE only)
  app.get('/api/gmao/field-ledger/envelopes', (req, res) => {
    const gmaoReq = req as GmaoApiRequest;
    const actor = gmaoReq.resolvedServerActor;
    const role = normalizeServerRole(actor?.effectiveRole);
    if (actor?.isArchivedActor || actor?.identityStatus === 'ARCHIVED') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'ACTOR_ARCHIVED',
        message: 'Actor profile is archived/inactive and cannot inspect Field-Ledger envelopes.',
      });
    }
    if (
      !actor?.sessionVerified ||
      actor.identityStatus !== 'VERIFIED' ||
      (role !== 'ADMIN' && role !== 'RESPONSABLE_MAINTENANCE')
    ) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        message: 'Verified ADMIN or RESPONSABLE_MAINTENANCE session required to inspect Field-Ledger envelopes.',
      });
    }

    const rawLimit = Number(req.query.limit) || 50;
    const limit = Math.min(Math.max(1, Math.floor(rawLimit)), 100);
    const envelopes = fieldLedgerEnvelopeStore
      ? fieldLedgerEnvelopeStore.listRecentFieldLedgerEnvelopes(limit).map((row) => ({
          envelopeId: row.envelopeId,
          ingestedAt: row.ingestedAt,
          actorId: row.actorId,
          actorName: row.actorName,
          actorRole: row.actorRole,
          governanceMode: row.governanceMode,
          source: row.source,
          operatorName: row.operatorName,
          stateVersion: row.stateVersion,
          summary: row.summary,
        }))
      : getArraySlice(dbState, 'auditEvents')
          .filter((ev) => ev && String(ev.actionType || '') === 'FIELD_LEDGER_RETURN_INGESTED')
          .slice(0, limit)
          .map((ev) => ({
            envelopeId: String(ev.entityId || (ev.meta as ServerRecord | undefined)?.envelopeId || ''),
            ingestedAt: String(ev.ts || ''),
            actorId: String(ev.actorId || ''),
            actorName: String(ev.actorName || ''),
            actorRole: String(ev.actorRole || ''),
            governanceMode: String((ev.meta as ServerRecord | undefined)?.governanceMode || ''),
            summary: (ev.after as ServerRecord | undefined) || null,
          }));

    return res.json({
      success: true,
      version: dbState.version,
      data: envelopes,
    });
  });

  // 3. Idempotent, Transactional, RBAC-Guarded Return Envelope Ingestion
  app.post('/api/gmao/field-ledger/return', (req, res) =>
    withStateMutationLock(async () => {
      const gmaoReq = req as GmaoApiRequest;
      const actor = gmaoReq.resolvedServerActor;
      if (actor?.isArchivedActor || actor?.identityStatus === 'ARCHIVED') {
        return res.status(403).json({
          success: false,
          error: 'Forbidden',
          code: 'ACTOR_ARCHIVED',
          message: 'Actor profile is archived/inactive and cannot ingest Field-Ledger returns.',
        });
      }
      if (!actor?.sessionVerified || actor.identityStatus !== 'VERIFIED') {
        return res.status(403).json({
          success: false,
          error: 'Forbidden',
          code: 'SERVER_SESSION_REQUIRED',
          message: 'Verified server session required to ingest Field-Ledger returns.',
        });
      }

      const role = normalizeServerRole(actor.effectiveRole);
      if (role === 'VIEWER') {
        return res.status(403).json({
          success: false,
          error: 'Forbidden',
          message: 'Role VIEWER is read-only and cannot submit Field-Ledger returns.',
        });
      }

      const rawPayload: unknown = req.body;
      if (!isFieldLedgerReturnPayload(rawPayload)) {
        return res.status(400).json({
          success: false,
          error: 'Bad Request',
          code: 'INVALID_FIELD_LEDGER_PAYLOAD',
          message:
            'Invalid payload: expected schema GMAO_FIELD_LEDGER_RETURN_V1 with non-empty envelopeId and collections.',
        });
      }

      const envelopeId = rawPayload.envelopeId.trim();
      if (!envelopeId || envelopeId.length > MAX_ENVELOPE_ID_LENGTH) {
        return res.status(400).json({
          success: false,
          error: 'Bad Request',
          code: 'INVALID_FIELD_LEDGER_PAYLOAD',
          message: `Invalid envelopeId: must be between 1 and ${MAX_ENVELOPE_ID_LENGTH} characters.`,
        });
      }

      const arrayChecks: Array<{
        field: keyof typeof FIELD_LEDGER_ENVELOPE_LIMITS;
        length: number;
      }> = [
        { field: 'zones', length: rawPayload.zones.length },
        { field: 'machines', length: rawPayload.machines.length },
        { field: 'records', length: rawPayload.records.length },
        { field: 'stockMovements', length: rawPayload.stockMovements.length },
      ];
      const exceeded = arrayChecks.find(
        (c) => c.length > FIELD_LEDGER_ENVELOPE_LIMITS[c.field]
      );
      if (exceeded) {
        const limit = FIELD_LEDGER_ENVELOPE_LIMITS[exceeded.field];
        return res.status(400).json({
          success: false,
          error: 'Bad Request',
          code: 'FIELD_LEDGER_ENVELOPE_LIMIT_EXCEEDED',
          field: exceeded.field,
          limit,
          received: exceeded.length,
          message: `Envelope collection "${exceeded.field}" exceeds maximum allowed length (${exceeded.length} > ${limit}). Split into smaller envelopes.`,
        });
      }

      const existingAuditEvents = getArraySlice(dbState, 'auditEvents');
      const isAlreadyIngested = fieldLedgerEnvelopeStore
        ? fieldLedgerEnvelopeStore.hasFieldLedgerEnvelope(envelopeId)
        : existingAuditEvents.some(
            (ev) =>
              ev &&
              String(ev.actionType || '') === 'FIELD_LEDGER_RETURN_INGESTED' &&
              (String(ev.entityId || '') === envelopeId ||
                String((ev.meta as ServerRecord | undefined)?.envelopeId || '') === envelopeId)
          );

      if (isAlreadyIngested) {
        return sendDuplicateEnvelopeResponse(res, envelopeId);
      }

      const isCoordinator = role === 'ADMIN' || role === 'RESPONSABLE_MAINTENANCE';
      const isFieldRole = role === 'TECHNICIEN' || role === 'OPERATEUR';
      const canMutateStockLedger = isCoordinator || role === 'RESPONSABLE_MAGASIN';
      const canAddZones = isCoordinator;

      const prevZones = [...getArraySlice(dbState, 'zones')];
      const prevMachines = [...getArraySlice(dbState, 'machines')];
      const prevRawStock = [...getArraySlice(dbState, 'rawStock')];
      const prevMouvements = [...getArraySlice(dbState, 'mouvements')];
      const prevCorrective = [...getArraySlice(dbState, 'correctiveInterventions')];
      const prevPreventiveExecs = [...getArraySlice(dbState, 'preventiveExecutions')];
      const prevSortieDemands = [...getArraySlice(dbState, 'sortieDemands')];
      const prevAuditEvents = [...existingAuditEvents];
      const technicians = getArraySlice(dbState, 'technicians');

      const rollbackAll = () => {
        dbState.zones = prevZones;
        dbState.machines = prevMachines;
        dbState.mouvements = prevMouvements;
        dbState.correctiveInterventions = prevCorrective;
        dbState.preventiveExecutions = prevPreventiveExecs;
        dbState.sortieDemands = prevSortieDemands;
        dbState.auditEvents = prevAuditEvents;
      };

      try {
        // Reconcile using canonical pure engine
        const reconciled = reconcileFieldLedgerReturnIntoNexus(rawPayload, {
          zones: prevZones as any,
          machines: prevMachines as any,
          rawStock: prevRawStock as any,
          mouvements: prevMouvements as any,
          correctiveInterventions: prevCorrective as any,
          preventiveExecutions: prevPreventiveExecs as any,
        });

        const actorId = actor.actorId || actor.actorName || 'SERVER_ACTOR';
        const actorName = actor.actorName || actorId;

        // Track newly inserted IDs to stamp server-authoritative Dual Attribution & Maker-Checker clamps
        const prevBtIds = new Set(prevCorrective.map((b) => String(b.id || '')));
        const prevPmIds = new Set(prevPreventiveExecs.map((p) => String(p.id || '')));
        const prevMvtIds = new Set(prevMouvements.map((m) => String(m.id || '')));

        let makerCheckerClampedCount = 0;
        let pendingSortieDemandsCreated = 0;
        let skippedUnauthorizedMovements = 0;

        // 1. Zones (only ADMIN / RESPONSABLE_MAINTENANCE can create new zones)
        const finalZones: ServerRecord[] = canAddZones
          ? (reconciled.nextZones as unknown as ServerRecord[])
          : prevZones;
        const effectiveZonesAdded = canAddZones ? reconciled.summary.zonesAdded : 0;

        const canMutateCorrective = isCoordinator || isFieldRole;
        const canMutatePreventive = isCoordinator || role === 'TECHNICIEN';
        const canMutateMeters = isCoordinator || isFieldRole;
        const ingestedAt = new Date().toISOString();

        // 2. Corrective BTs — inject Dual Attribution & Maker-Checker clamp for field roles; ignore for storekeepers
        let effectiveCorrectiveAdded = 0;
        let effectiveCorrectiveUpdated = 0;
        const finalCorrective: ServerRecord[] = !canMutateCorrective
          ? prevCorrective
          : (reconciled.nextCorrectiveInterventions as unknown as ServerRecord[]).map((bt) => {
          const btId = String(bt.id || '');
          const isNew = !prevBtIds.has(btId);
          const prevBt = !isNew
            ? prevCorrective.find((p) => String(p.id || '') === btId)
            : undefined;
          const wasUpdated = !isNew && prevBt !== bt;

          if (!isNew && !wasUpdated) return bt;

          if (isFieldRole) {
            // G6-C1: Already-approved, closed, cancelled, or stock-deducted BTs are strictly immutable for field roles
            if (prevBt) {
              const prevStatutUpper = String(prevBt.statut || '').trim().toUpperCase();
              const prevValUpper = String(prevBt.validation_status || '').trim().toUpperCase();
              const isTerminalOrApproved =
                prevStatutUpper === 'CLOTURE' ||
                prevStatutUpper === 'ANNULE' ||
                prevValUpper === 'APPROVED' ||
                prevBt.stock_deducted === true;
              if (isTerminalOrApproved) {
                return prevBt;
              }
              // Prevent field roles from hijacking another technician's pending/open BT
              const ownerId = String(prevBt.executed_by_id || prevBt.submitted_by_id || '').trim().toUpperCase();
              if (ownerId && ownerId !== actorId.trim().toUpperCase()) {
                return prevBt;
              }
            }

            const clamped: ServerRecord = clampMakerCheckerRecordForRole<ServerRecord>(
              role,
              'correctiveInterventions',
              {
                ...bt,
                validation_status: 'APPROVED',
                stock_deducted: false,
              },
              prevBt ?? null
            );
            const clampedStatus = String(clamped.statut || 'EN_COURS');
            const clampedValidation = String(clamped.validation_status || 'PENDING_VALIDATION');
            makerCheckerClampedCount += 1;
            if (isNew) effectiveCorrectiveAdded += 1;
            else effectiveCorrectiveUpdated += 1;

            return {
              ...clamped,
              statut: clampedStatus,
              status: clampedStatus,
              action_fermee: 'NON',
              validation_status: clampedValidation,
              stock_deducted: false,
              intervenant: actorName,
              submitted_by_id: actorId,
              submitted_by_name: actorName,
              submitted_at: ingestedAt,
              recorded_by_id: actorId,
              recorded_by_name: actorName,
              recorded_by_role: role,
              executed_by_id: actorId,
              executed_by_name: actorName,
              entry_channel: 'MOBILE_FIELD',
            };
          }

          // Coordinator / Admin — resolve executor from Field Roster (Dual Attribution)
          const resolvedExec = resolveExecutorFromRoster(
            typeof bt.intervenant === 'string' ? bt.intervenant : rawPayload.operator?.fullName,
            technicians,
            actorId,
            actorName
          );
          const isProxy =
            resolvedExec.id.toUpperCase() !== actorId.toUpperCase() &&
            resolvedExec.name.toUpperCase() !== actorName.toUpperCase();
          if (isNew) effectiveCorrectiveAdded += 1;
          else effectiveCorrectiveUpdated += 1;

          return {
            ...bt,
            intervenant: resolvedExec.name,
            recorded_by_id: actorId,
            recorded_by_name: actorName,
            recorded_by_role: role,
            executed_by_id: resolvedExec.id,
            executed_by_name: resolvedExec.name,
            entry_channel: isProxy ? 'COORDINATOR_PROXY' : 'MOBILE_FIELD',
          };
        });

        // 3. Preventive Executions — inject Dual Attribution & Maker-Checker clamp; ignore for non-maintenance roles
        const finalPreventiveExecs: ServerRecord[] = !canMutatePreventive
          ? prevPreventiveExecs
          : (reconciled.nextPreventiveExecutions as unknown as ServerRecord[]).map((exec) => {
          const execId = String(exec.id || '');
          if (prevPmIds.has(execId)) return exec;

          if (isFieldRole) {
            makerCheckerClampedCount += 1;
            const clampedPm = clampMakerCheckerRecordForRole(
              role,
              'preventiveExecutions',
              {
                ...exec,
                validation_status: 'APPROVED',
                stock_deducted: false,
              },
              null
            );
            return {
              ...clampedPm,
              executorName: actorName,
              validation_status: String(clampedPm.validation_status || 'PENDING_VALIDATION'),
              stock_deducted: false,
              submitted_by_id: actorId,
              submitted_by_name: actorName,
              submitted_at: ingestedAt,
              recorded_by_id: actorId,
              recorded_by_name: actorName,
              recorded_by_role: role,
              executed_by_id: actorId,
              executed_by_name: actorName,
              entry_channel: 'MOBILE_FIELD',
            };
          }

          const resolvedExec = resolveExecutorFromRoster(
            typeof exec.executorName === 'string'
              ? exec.executorName
              : rawPayload.operator?.fullName,
            technicians,
            actorId,
            actorName
          );
          const isProxy =
            resolvedExec.id.toUpperCase() !== actorId.toUpperCase() &&
            resolvedExec.name.toUpperCase() !== actorName.toUpperCase();

          return {
            ...exec,
            executorName: resolvedExec.name,
            validation_status: 'APPROVED',
            recorded_by_id: actorId,
            recorded_by_name: actorName,
            recorded_by_role: role,
            executed_by_id: resolvedExec.id,
            executed_by_name: resolvedExec.name,
            entry_channel: isProxy ? 'COORDINATOR_PROXY' : 'MOBILE_FIELD',
          };
        });

        // 4. Stock Movements vs Maker-Checker Sortie Demands
        const newReconciledMouvements = (
          reconciled.nextMouvements as unknown as ServerRecord[]
        ).filter((m) => !prevMvtIds.has(String(m.id || '')));

        let finalMouvements: ServerRecord[] = prevMouvements;
        const nextSortieDemands: ServerRecord[] = [...prevSortieDemands];
        let effectiveMovementsAdded = 0;

        if (canMutateStockLedger) {
          const stampedNewMovements: ServerRecord[] = newReconciledMouvements.map((m) => {
            const resolvedExec = resolveExecutorFromRoster(
              typeof m.technicien === 'string' ? m.technicien : rawPayload.operator?.fullName,
              technicians,
              actorId,
              actorName
            );
            const isProxy =
              resolvedExec.id.toUpperCase() !== actorId.toUpperCase() &&
              resolvedExec.name.toUpperCase() !== actorName.toUpperCase();

            return {
              ...m,
              technicien: resolvedExec.name,
              recorded_by_id: actorId,
              recorded_by_name: actorName,
              recorded_by_role: role,
              executed_by_id: resolvedExec.id,
              executed_by_name: resolvedExec.name,
              entry_channel: isProxy ? 'COORDINATOR_PROXY' : 'MOBILE_FIELD',
            };
          });
          finalMouvements = [...stampedNewMovements, ...prevMouvements];
          effectiveMovementsAdded = stampedNewMovements.length;

          // Enforce canonical Stock Conservation Invariant BEFORE committing
          if (stampedNewMovements.length > 0) {
            const stockGuard = validateProjectedStockInvariant({
              previousRawStock: prevRawStock,
              previousMouvements: prevMouvements,
              nextRawStock: prevRawStock,
              nextMouvements: finalMouvements,
            });
            if (!stockGuard.valid) {
              rollbackAll();
              return res.status(409).json({
                success: false,
                error: 'Conflict',
                code: 'STOCK_NEGATIVE_PREVENTED',
                message: `Stock insuffisant : solde négatif interdit pour ${stockGuard.violations.map((v) => v.ref).join(', ')}.`,
                violations: stockGuard.violations,
                version: dbState.version,
              });
            }
          }
        } else {
          // TECHNICIEN / OPERATEUR: never mutate `mouvements` directly!
          // Route SORTIE claims into pending `sortieDemands` (Maker-Checker), skip ENTREE/adjustments.
          const existingDemandCodes = new Set(
            nextSortieDemands.map((d) => String(d.code_bon_tech || d.id || ''))
          );
          for (const mov of newReconciledMouvements) {
            const kind = normalizeType(String(mov.type || ''));
            if (kind !== 'SORTIE') {
              skippedUnauthorizedMovements += 1;
              continue;
            }
            const codeBonTech = String(mov.code_bon || mov.id || `FL-SD-${Date.now()}`);
            if (existingDemandCodes.has(codeBonTech)) continue;

            const demandRecord: ServerRecord = clampMakerCheckerRecordForRole(
              role,
              'sortieDemands',
              {
                id: `SD-${codeBonTech}`,
                code_bon_tech: codeBonTech,
                type: 'Sortie Interne',
                date: String(mov.date || new Date().toISOString().slice(0, 10)),
                technicien: actorName,
                id_technician: actorId,
                submitted_by_id: actorId,
                submitted_by_name: actorName,
                submitted_at: ingestedAt,
                id_machine_registered: mov.id_machine_registered || undefined,
                validation_status: 'PENDING_VALIDATION',
                stock_deducted: false,
                stock_effect: 'RESERVED',
                recorded_by_id: actorId,
                recorded_by_name: actorName,
                recorded_by_role: role,
                executed_by_id: actorId,
                executed_by_name: actorName,
                entry_channel: 'MOBILE_FIELD',
                notes: String(mov.commentaire || 'Demande issue de Solo Field Ledger (LAN)'),
                source: 'FIELD_LEDGER',
                items: [
                  {
                    ref: String(mov.ref || ''),
                    designation: String(mov.designation || mov.ref || ''),
                    quantite: toFiniteNumber(mov.quantite),
                    prix_unitaire: toFiniteNumber(mov.prix_unitaire),
                  },
                ],
                created_at: ingestedAt,
              },
              null
            );
            nextSortieDemands.unshift(demandRecord);
            existingDemandCodes.add(codeBonTech);
            pendingSortieDemandsCreated += 1;
            makerCheckerClampedCount += 1;
          }
        }

        const effectivePreventiveAdded = canMutatePreventive ? reconciled.summary.preventiveAdded : 0;
        const effectiveMetersUpdated = canMutateMeters ? reconciled.summary.metersUpdated : 0;
        const finalMachines: ServerRecord[] = canMutateMeters
          ? (reconciled.nextMachines as unknown as ServerRecord[])
          : prevMachines;

        const ingestionSummary: FieldLedgerReturnIngestionSummary = {
          zonesAdded: effectiveZonesAdded,
          metersUpdated: effectiveMetersUpdated,
          correctiveAdded: effectiveCorrectiveAdded,
          correctiveUpdated: effectiveCorrectiveUpdated,
          preventiveAdded: effectivePreventiveAdded,
          movementsAdded: effectiveMovementsAdded,
          pendingSortieDemandsCreated,
          makerCheckerClampedCount,
          skippedUnauthorizedMovements,
          totalApplied:
            effectiveZonesAdded +
            effectiveMetersUpdated +
            effectiveCorrectiveAdded +
            effectiveCorrectiveUpdated +
            effectivePreventiveAdded +
            effectiveMovementsAdded +
            pendingSortieDemandsCreated,
        };

        const governanceMode = isCoordinator
          ? 'COORDINATOR_DIRECT'
          : role === 'RESPONSABLE_MAGASIN'
          ? 'STOREKEEPER_DIRECT'
          : 'MAKER_CHECKER_PENDING';
        const operatorName = String(rawPayload.operator?.fullName || actorName).trim();
        const source = String(rawPayload.source || 'FIELD_LEDGER').trim() || 'FIELD_LEDGER';

        // Enforce LOTO life-safety invariant BEFORE committing any corrective updates from Field-Ledger
        const lotoGuard = validateProjectedLotoInvariant({
          previousCorrective: prevCorrective,
          nextCorrective: finalCorrective,
        });
        if (!lotoGuard.valid) {
          rollbackAll();
          return res.status(409).json({
            success: false,
            error: 'Conflict',
            code: 'LOTO_SAFETY_VIOLATION',
            message:
              lotoGuard.violations[0]?.reason ||
              `Clôture refusée par sécurité LOTO sur ${lotoGuard.violations.map((v) => v.numBt).join(', ')}.`,
            violations: lotoGuard.violations,
            version: dbState.version,
          });
        }

        // Commit mutated collections atomically to dbState.
        // In SQLite mode, envelope idempotency is persisted transactionally in the indexed
        // `gmao_field_ledger_envelopes` table (preventing unbounded `dbState.auditEvents` growth).
        dbState.zones = finalZones;
        dbState.machines = finalMachines;
        dbState.correctiveInterventions = finalCorrective;
        dbState.preventiveExecutions = finalPreventiveExecs;
        dbState.mouvements = finalMouvements;
        dbState.sortieDemands = nextSortieDemands;

        if (!fieldLedgerEnvelopeStore) {
          const auditEventRecord: ServerRecord = {
            id: `AUD-FL-${Date.now()}-${randomUUID()}`,
            ts: ingestedAt,
            actorId,
            actorName,
            actorRole: role,
            actionType: 'FIELD_LEDGER_RETURN_INGESTED',
            entityType: 'FIELD_LEDGER_ENVELOPE',
            entityId: envelopeId,
            before: null,
            after: ingestionSummary,
            meta: {
              envelopeId,
              source,
              governanceMode,
              operatorName,
              summary: `Enveloppe Field-Ledger ${envelopeId} ingérée (${ingestionSummary.totalApplied} maj, mode ${governanceMode})`,
            },
          };
          dbState.auditEvents = [auditEventRecord, ...prevAuditEvents];
        }

        try {
          await persistState(
            {
              actor: actorId ? `${actorName} (${actorId})` : actorName,
              action: 'FIELD_LEDGER_RETURN_INGESTED',
              entity: 'field-ledger',
              summary: `Ingested Field-Ledger envelope '${envelopeId}' (${ingestionSummary.totalApplied} operations, ${governanceMode})`,
            },
            rollbackAll,
            fieldLedgerEnvelopeStore
              ? {
                  fieldLedgerEnvelope: {
                    envelopeId,
                    ingestedAt,
                    actorId,
                    actorName,
                    actorRole: role,
                    governanceMode,
                    source,
                    operatorName,
                    summary: { ...ingestionSummary },
                  },
                }
              : undefined
          );
        } catch (persistError) {
          if (isEnvelopeUniqueConstraintError(persistError)) {
            rollbackAll();
            return sendDuplicateEnvelopeResponse(res, envelopeId);
          }
          throw persistError;
        }

        res.setHeader('ETag', `W/"v${dbState.version}"`);
        return res.status(201).json({
          success: true,
          alreadyIngested: false,
          duplicate: false,
          envelopeId,
          governanceMode,
          version: dbState.version,
          updatedAt: dbState.updatedAt,
          summary: ingestionSummary,
        });
      } catch (error) {
        rollbackAll();
        return res.status(500).json({
          success: false,
          code: 'FIELD_LEDGER_INGEST_FAILED',
          message:
            error instanceof Error && error.message
              ? error.message
              : 'Failed to ingest Field-Ledger return envelope.',
        });
      }
    })
  );
}
