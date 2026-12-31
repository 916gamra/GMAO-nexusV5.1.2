import type express from 'express';
import {
  canRoleMutateEntity,
  normalizeServerRole,
} from '../../core/security/serverRbacPolicy.ts';
import {
  ImportStreamError,
  MAX_IMPORT_CHUNK_ROWS,
  sanitizePlainRecord,
  type SqliteStateStore,
} from '../persistence/sqliteStateStore.ts';
import { serverLogger } from '../serverLogger.ts';
import type { GmaoApiRequest, ServerRecord, StreamImportMode } from '../types.ts';

const MAX_NDJSON_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MiB per chunk ceiling

function resolveActorIdentity(req: express.Request): {
  actor: string;
  actorId: string;
  role: string;
  isAdmin: boolean;
  sessionVerified: boolean;
} {
  const gmaoReq = req as GmaoApiRequest;
  const resolved = gmaoReq.resolvedServerActor;
  const role = normalizeServerRole(resolved?.effectiveRole);
  const sessionVerified = Boolean(resolved?.sessionVerified);
  const actorId = String(resolved?.actorId || resolved?.actorName || 'anonymous').trim().slice(0, 120);
  const actorName = String(resolved?.actorName || actorId || 'web-operator').trim();
  const actor = (resolved?.actorId ? `${actorName} (${resolved.actorId})` : actorName).slice(0, 120);
  return {
    actor,
    actorId,
    role,
    isAdmin: role === 'ADMIN',
    sessionVerified,
  };
}

function parseNdjsonRequestStream(req: express.Request): Promise<ServerRecord[]> {
  return new Promise<ServerRecord[]>((resolve, reject) => {
    const rows: ServerRecord[] = [];
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let totalBytes = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      req.removeAllListeners('data');
      req.removeAllListeners('end');
      req.removeAllListeners('error');
      reject(err);
    };

    const pushLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line) return;
      if (rows.length >= MAX_IMPORT_CHUNK_ROWS) {
        fail(
          new ImportStreamError(
            'CHUNK_TOO_LARGE',
            413,
            `NDJSON chunk exceeds maximum allowed row count (${MAX_IMPORT_CHUNK_ROWS}).`
          )
        );
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        fail(
          new ImportStreamError(
            'INVALID_NDJSON_LINE',
            400,
            `Malformed JSON line at row index ${rows.length}.`
          )
        );
        return;
      }
      const clean = sanitizePlainRecord(parsed);
      if (!clean) {
        fail(
          new ImportStreamError(
            'INVALID_ROW_OBJECT',
            400,
            `NDJSON row ${rows.length} must be a JSON object.`
          )
        );
        return;
      }
      rows.push(clean);
    };

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
      totalBytes += buf.byteLength;
      if (totalBytes > MAX_NDJSON_CHUNK_BYTES) {
        fail(
          new ImportStreamError(
            'CHUNK_PAYLOAD_TOO_LARGE',
            413,
            `NDJSON chunk exceeds maximum payload size (${MAX_NDJSON_CHUNK_BYTES} bytes).`
          )
        );
        return;
      }
      buffer += decoder.decode(buf, { stream: true });
      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx);
        buffer = buffer.slice(newlineIdx + 1);
        pushLine(line);
        if (settled) return;
        newlineIdx = buffer.indexOf('\n');
      }
    });

    req.on('end', () => {
      if (settled) return;
      buffer += decoder.decode();
      if (buffer.trim()) {
        pushLine(buffer);
      }
      if (!settled) {
        settled = true;
        resolve(rows);
      }
    });

    req.on('error', (err) => {
      fail(
        new ImportStreamError(
          'STREAM_READ_ERROR',
          400,
          err instanceof Error ? err.message : 'Failed to read chunk stream.'
        )
      );
    });
  });
}

function sendImportError(res: express.Response, err: unknown) {
  if (err instanceof ImportStreamError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }
  serverLogger.error('[ImportStream] Unexpected error:', err);
  return res.status(500).json({
    success: false,
    code: 'STREAM_IMPORT_ERROR',
    message: 'Unexpected streaming import failure.',
  });
}

function isNdjsonContentType(req: express.Request): boolean {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  return ct.includes('application/x-ndjson') || ct.includes('application/ndjson') || ct.includes('text/plain');
}

function parseChunkIndexFromRequest(req: express.Request, bodyChunkIndex?: unknown): number {
  const headerVal = req.headers['x-chunk-index'];
  const queryVal = req.query?.chunkIndex;
  let raw: unknown = bodyChunkIndex;
  if (typeof headerVal === 'string' && headerVal.trim() !== '') {
    raw = headerVal.trim();
  } else if (typeof queryVal === 'string' && queryVal.trim() !== '') {
    raw = queryVal.trim();
  }
  const num = Number(raw);
  return Number.isInteger(num) ? num : Number.NaN;
}

/**
 * Mounts chunked streaming bulk import endpoints backed by SQLite staging tables:
 *  - `POST   /api/gmao/import/stream/start`
 *  - `POST   /api/gmao/import/stream/:batchId/chunk` (JSON array OR `application/x-ndjson`)
 *  - `POST   /api/gmao/import/stream/:batchId/commit`
 *  - `GET    /api/gmao/import/stream/:batchId`
 *  - `DELETE /api/gmao/import/stream/:batchId`
 *
 * Must be mounted BEFORE `/api/gmao/:entity` so Express resolves `/import/stream/*` first.
 */
export function mountImportStreamRoutes(
  app: express.Application,
  deps: {
    sqliteStore: SqliteStateStore | null;
    withStateMutationLock: <T>(fn: () => Promise<T>) => Promise<T>;
  }
): void {
  const { sqliteStore, withStateMutationLock } = deps;

  const requireImportRole: express.RequestHandler = (req, res, next) => {
    const actor = resolveActorIdentity(req);
    if (
      !actor.sessionVerified ||
      (actor.role !== 'ADMIN' && actor.role !== 'RESPONSABLE_MAINTENANCE')
    ) {
      return res.status(403).json({
        success: false,
        code: 'IMPORT_FORBIDDEN',
        message: 'Verified ADMIN or RESPONSABLE_MAINTENANCE session required for streaming imports.',
      });
    }
    return next();
  };

  const requireSqliteEngine = (res: express.Response): SqliteStateStore | null => {
    if (!sqliteStore) {
      res.status(501).json({
        success: false,
        code: 'STREAM_IMPORT_REQUIRES_SQLITE',
        message: 'Streaming SQLite batch staging requires the SQLite storage engine.',
      });
      return null;
    }
    return sqliteStore;
  };

  app.post('/api/gmao/import/stream/start', requireImportRole, (req, res) => {
    const store = requireSqliteEngine(res);
    if (!store) return;

    const actor = resolveActorIdentity(req);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const entity = typeof body.entity === 'string' ? body.entity.trim() : '';
    const requestedMode =
      typeof body.mode === 'string' ? body.mode.trim().toUpperCase() : 'MERGE';
    const mode: StreamImportMode = requestedMode === 'REPLACE' ? 'REPLACE' : 'MERGE';

    if (mode === 'REPLACE' && !actor.isAdmin) {
      return res.status(403).json({
        success: false,
        code: 'IMPORT_REPLACE_REQUIRES_ADMIN',
        message: 'Only ADMIN sessions may start a REPLACE streaming import.',
      });
    }

    const rbacCheck = canRoleMutateEntity(
      actor.role,
      entity,
      mode === 'REPLACE' ? 'DELETE' : 'POST'
    );
    if (!rbacCheck.allowed) {
      return res.status(403).json({
        success: false,
        code: 'IMPORT_ENTITY_RBAC_DENIED',
        message: rbacCheck.reason || `Role '${actor.role}' cannot stream-import '${entity}'.`,
      });
    }

    try {
      const batch = store.startImportBatch({
        entity,
        mode,
        actor: actor.actor,
        actorId: actor.actorId,
      });
      return res.status(201).json({
        success: true,
        data: batch,
      });
    } catch (err) {
      return sendImportError(res, err);
    }
  });

  app.post('/api/gmao/import/stream/:batchId/chunk', requireImportRole, async (req, res) => {
    const store = requireSqliteEngine(res);
    if (!store) return;

    const actor = resolveActorIdentity(req);
    const batchId = String(req.params.batchId || '').trim();

    try {
      let chunkIndex: number;
      let rows: ServerRecord[];

      if (isNdjsonContentType(req)) {
        chunkIndex = parseChunkIndexFromRequest(req);
        rows = await parseNdjsonRequestStream(req);
      } else {
        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
        chunkIndex = parseChunkIndexFromRequest(req, body.chunkIndex);
        if (!Array.isArray(body.rows)) {
          throw new ImportStreamError(
            'INVALID_ROWS',
            400,
            'JSON body must contain a rows array (or send Content-Type: application/x-ndjson).'
          );
        }
        rows = body.rows as ServerRecord[];
      }

      const result = store.appendImportChunk({
        batchId,
        chunkIndex,
        rows,
        actorId: actor.actorId,
        isAdmin: actor.isAdmin,
      });

      return res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      return sendImportError(res, err);
    }
  });

  app.post('/api/gmao/import/stream/:batchId/commit', requireImportRole, async (req, res) => {
    const store = requireSqliteEngine(res);
    if (!store) return;

    const actor = resolveActorIdentity(req);
    const batchId = String(req.params.batchId || '').trim();

    try {
      const existing = store.getImportBatchStatus(batchId);
      if (!existing) {
        throw new ImportStreamError('BATCH_NOT_FOUND', 404, 'Import batch not found or expired.');
      }
      if (existing.mode === 'REPLACE' && !actor.isAdmin) {
        return res.status(403).json({
          success: false,
          code: 'IMPORT_REPLACE_REQUIRES_ADMIN',
          message: 'Only ADMIN sessions may commit a REPLACE streaming import.',
        });
      }

      const commitRbacCheck = canRoleMutateEntity(
        actor.role,
        existing.entity,
        existing.mode === 'REPLACE' ? 'DELETE' : 'POST'
      );
      if (!commitRbacCheck.allowed) {
        return res.status(403).json({
          success: false,
          code: 'IMPORT_ENTITY_RBAC_DENIED',
          message:
            commitRbacCheck.reason ||
            `Role '${actor.role}' is not authorized to commit streaming import for '${existing.entity}'.`,
        });
      }

      const committed = await withStateMutationLock(() =>
        store.commitImportBatch({
          batchId,
          actor: actor.actor,
          actorId: actor.actorId,
          isAdmin: actor.isAdmin,
        })
      );

      return res.json({
        success: true,
        data: committed,
      });
    } catch (err) {
      return sendImportError(res, err);
    }
  });

  app.get('/api/gmao/import/stream/:batchId', requireImportRole, (req, res) => {
    const store = requireSqliteEngine(res);
    if (!store) return;

    const actor = resolveActorIdentity(req);
    const batchId = String(req.params.batchId || '').trim();

    try {
      const status = store.getImportBatchStatus(batchId);
      if (!status) {
        throw new ImportStreamError('BATCH_NOT_FOUND', 404, 'Import batch not found or expired.');
      }
      const ownerId = store.getImportBatchOwnerId(batchId);
      if (!actor.isAdmin && ownerId !== actor.actorId) {
        throw new ImportStreamError(
          'BATCH_FORBIDDEN',
          403,
          'Only the batch owner or an ADMIN can inspect this import batch.'
        );
      }
      return res.json({
        success: true,
        data: status,
      });
    } catch (err) {
      return sendImportError(res, err);
    }
  });

  app.delete('/api/gmao/import/stream/:batchId', requireImportRole, (req, res) => {
    const store = requireSqliteEngine(res);
    if (!store) return;

    const actor = resolveActorIdentity(req);
    const batchId = String(req.params.batchId || '').trim();

    try {
      const aborted = store.abortImportBatch({
        batchId,
        actorId: actor.actorId,
        isAdmin: actor.isAdmin,
      });
      return res.json({
        success: true,
        data: aborted,
      });
    } catch (err) {
      return sendImportError(res, err);
    }
  });
}
