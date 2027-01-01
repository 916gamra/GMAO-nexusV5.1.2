import React, { useRef, useState } from 'react';
import {
  Upload,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Database,
  StopCircle,
  Layers,
  Loader2,
} from 'lucide-react';
import { SettingsSectionCard, SETTINGS_BUTTON_STYLES } from './settingsUi';
import { confirmAction } from '../../../../utils/confirmAction';
import {
  streamNdjsonImport,
  uploadChunkedRows,
  type ChunkedImportProgress,
} from '../../../../services/import/chunkedImportClient';
import { parseJsonTextInWorker } from '../../../../services/workers/dataWorkerClient';
import { serverSyncService } from '../../../../services/serverSyncService';
import type { ImportCommitResult, StreamImportMode } from '../../../../server/types';

export interface StreamingBulkImportCardProps {
  currentUser?: {
    id?: string;
    username?: string;
    name?: string;
    role?: string;
  } | null;
  showToast?: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const STREAMABLE_IMPORT_ENTITIES: ReadonlyArray<{
  value: string;
  label: string;
  hint: string;
}> = [
  { value: 'stock', label: 'Stock PDR (stock)', hint: 'Références pièces de rechange (ref)' },
  { value: 'machines', label: 'Parc Machines (machines)', hint: 'Actifs physiques (code_machine)' },
  { value: 'zones', label: 'Zones & Ateliers (zones)', hint: 'Localisations (code_zone)' },
  { value: 'technicians', label: 'Équipes Terrain (technicians)', hint: 'Intervenants (code)' },
  { value: 'warehouseItems', label: 'Entrepôt & Organes (warehouseItems)', hint: 'Organes & pièces' },
  { value: 'machineFamilies', label: 'Familles Machines (machineFamilies)', hint: 'Classification Tier 1' },
  { value: 'machineTemplates', label: 'Modèles Constructeurs (machineTemplates)', hint: 'Spécifications Tier 1' },
  { value: 'preventivePlan', label: 'Planning Préventif (preventivePlan)', hint: 'Tâches PM' },
  { value: 'preventiveActions', label: 'Actions Préventives (preventiveActions)', hint: 'Catalogue PM' },
  { value: 'correctiveInterventions', label: 'Interventions Correctives (correctiveInterventions)', hint: 'Historique BT' },
];

const STREAM_ALLOWED_ROLES = new Set(['ADMIN', 'MANAGER', 'SUPERVISOR']);

function isNdjsonFilename(filename: string): boolean {
  const lower = filename.trim().toLowerCase();
  return lower.endsWith('.ndjson') || lower.endsWith('.jsonl');
}

function buildUserActorHeaders(
  currentUser?: StreamingBulkImportCardProps['currentUser']
): Record<string, string> {
  if (!currentUser) return {};
  const actorId = String(currentUser.id || currentUser.username || '').trim();
  const actorName = String(currentUser.name || currentUser.username || '').trim();
  const actorRole = String(currentUser.role || '').trim().toUpperCase();
  return {
    ...(actorId ? { 'x-gmao-actor-id': actorId } : {}),
    ...(actorName ? { 'x-gmao-actor': actorName } : {}),
    ...(actorRole ? { 'x-gmao-role': actorRole } : {}),
  };
}

function extractRowsFromJsonPayload(parsed: unknown, entity: string): Record<string, unknown>[] {
  if (Array.isArray(parsed)) {
    return parsed.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    );
  }
  if (parsed && typeof parsed === 'object') {
    const record = parsed as Record<string, unknown>;
    const direct = record[entity];
    if (Array.isArray(direct)) {
      return direct.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === 'object' && !Array.isArray(item)
      );
    }
    if (Array.isArray(record.rows)) {
      return record.rows.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === 'object' && !Array.isArray(item)
      );
    }
  }
  return [];
}

/**
 * Enterprise Streaming Bulk Import Card (`/api/gmao/import/stream/*`).
 * Streams large NDJSON/JSONL files directly via `ReadableStream` or uploads JSON arrays
 * in bounded chunks into SQLite staging tables, then performs a single ACID commit and
 * refreshes the client SSOT store from the host.
 */
export default function StreamingBulkImportCard({
  currentUser,
  showToast,
}: StreamingBulkImportCardProps) {
  const actorRole = String(currentUser?.role || '').trim().toUpperCase();
  const isAdmin = actorRole === 'ADMIN';
  const canStreamImport = Boolean(actorRole) && STREAM_ALLOWED_ROLES.has(actorRole);

  const [entity, setEntity] = useState<string>('stock');
  const [mode, setMode] = useState<StreamImportMode>('MERGE');
  const [chunkSize, setChunkSize] = useState<number>(500);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [progress, setProgress] = useState<ChunkedImportProgress | null>(null);
  const [lastCommit, setLastCommit] = useState<ImportCommitResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const effectiveMode: StreamImportMode = mode === 'REPLACE' && isAdmin ? 'REPLACE' : 'MERGE';

  const handleSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setSelectedFile(file);
    setErrorMessage(null);
    setLastCommit(null);
    setProgress(null);
    e.target.value = '';
  };

  const handleAbort = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  };

  const handleStartStreamImport = async () => {
    if (!canStreamImport) {
      const deniedMsg = 'Droits insuffisants : import massif réservé aux rôles ADMIN, MANAGER ou SUPERVISOR.';
      setErrorMessage(deniedMsg);
      showToast?.(deniedMsg, 'error');
      return;
    }

    if (!selectedFile) {
      setErrorMessage('Sélectionnez un fichier .ndjson, .jsonl ou .json avant de lancer le flux.');
      return;
    }

    if (effectiveMode === 'REPLACE') {
      const confirmed = await confirmAction({
        title: `Remplacement massif SQLite — ${entity}`,
        message: `Attention : le mode REPLACE remplacera intégralement la table '${entity}' sur le serveur SQLite après staging ACID. Voulez-vous continuer ?`,
        confirmText: 'Confirmer REPLACE',
        cancelText: 'Annuler',
        variant: 'danger',
        isDestructive: true,
      });
      if (!confirmed) return;
    }

    setErrorMessage(null);
    setLastCommit(null);
    setIsRunning(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const options = {
      entity,
      mode: effectiveMode,
      chunkSize,
      signal: controller.signal,
      extraHeaders: buildUserActorHeaders(currentUser),
      onProgress: (next: ChunkedImportProgress) => {
        setProgress(next);
      },
    };

    try {
      let result: ImportCommitResult;

      if (isNdjsonFilename(selectedFile.name)) {
        result = await streamNdjsonImport(selectedFile, options);
      } else {
        const rawText = await selectedFile.text();
        const parsed = await parseJsonTextInWorker(rawText);
        const rows = extractRowsFromJsonPayload(parsed, entity);
        if (rows.length === 0) {
          throw new Error(
            `Aucun enregistrement objet détecté dans '${selectedFile.name}' (attendu : tableau JSON ou objet { "${entity}": [...] }).`
          );
        }
        result = await uploadChunkedRows(rows, options);
      }

      setLastCommit(result);

      // Hydrate the client SSOT store from SQLite immediately after ACID commit
      try {
        await serverSyncService.pullFromServer({ force: true });
      } catch {
        // Non-blocking: server commit succeeded; SSE/next poll will reconcile if offline
      }

      showToast?.(
        `Import massif SQLite (${entity}) engagé : ${result.stagedRows} lignes traitées (v${result.version}).`,
        'success'
      );
    } catch (err: unknown) {
      const isAborted = controller.signal.aborted;
      const msg = isAborted
        ? 'Import massif interrompu par l’utilisateur (lot de staging annulé sur le serveur).'
        : err instanceof Error
        ? err.message
        : 'Échec de l’import massif en flux continu.';
      setErrorMessage(msg);
      showToast?.(msg, isAborted ? 'info' : 'error');
    } finally {
      abortControllerRef.current = null;
      setIsRunning(false);
    }
  };

  return (
    <SettingsSectionCard
      title="Import Massif en Flux Continu (Streaming NDJSON / JSON ➔ Staging SQLite ACID)"
      description="Conçu pour les catalogues volumineux (10 000 à 250 000 lignes) : envoi par paquets idempotents vers les tables de staging SQLite (/api/gmao/import/stream/*) avec reprise automatique et validation atomique en fin de lot."
      icon={<Database />}
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={entity}
            onChange={(e) => setEntity(e.target.value)}
            disabled={isRunning}
            data-testid="stream-import-entity-select"
            aria-label="Entité d'import flux"
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-sky-600 cursor-pointer"
          >
            {STREAMABLE_IMPORT_ENTITIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>

          <select
            value={effectiveMode}
            onChange={(e) => setMode(e.target.value === 'REPLACE' ? 'REPLACE' : 'MERGE')}
            disabled={isRunning}
            data-testid="stream-import-mode-select"
            aria-label="Mode d'import flux"
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-sky-600 cursor-pointer"
          >
            <option value="MERGE">MERGE (Fusion)</option>
            <option value="REPLACE" disabled={!isAdmin}>
              REPLACE {isAdmin ? '(ADMIN)' : '(Réservé ADMIN)'}
            </option>
          </select>
        </div>
      }
    >
      <div
        data-testid="streaming-bulk-import-card"
        className="space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50">
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".ndjson,.jsonl,.json,application/x-ndjson,application/json"
              onChange={handleSelectFile}
              data-testid="stream-import-file-input"
              className="hidden"
            />
            <button
              type="button"
              disabled={isRunning || !canStreamImport}
              onClick={() => fileInputRef.current?.click()}
              data-testid="btn-stream-select-file"
              className={SETTINGS_BUTTON_STYLES.secondary}
            >
              <Upload className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
              <span>Choisir fichier (.NDJSON / .JSONL / .JSON)</span>
            </button>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              <Layers className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
              <label htmlFor="stream-chunk-size" className="font-semibold">
                Taille lot :
              </label>
              <select
                id="stream-chunk-size"
                value={chunkSize}
                disabled={isRunning}
                onChange={(e) => setChunkSize(Number(e.target.value) || 500)}
                data-testid="stream-import-chunk-size"
                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px] font-bold text-slate-800 dark:text-slate-100"
              >
                <option value={250}>250 lignes</option>
                <option value={500}>500 lignes</option>
                <option value={1000}>1 000 lignes</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isRunning && (
              <button
                type="button"
                onClick={handleAbort}
                data-testid="btn-stream-abort"
                className={SETTINGS_BUTTON_STYLES.dangerSoft}
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>Interrompre</span>
              </button>
            )}
            <button
              type="button"
              disabled={!selectedFile || isRunning || !canStreamImport}
              onClick={handleStartStreamImport}
              data-testid="btn-stream-start-import"
              className={
                effectiveMode === 'REPLACE'
                  ? SETTINGS_BUTTON_STYLES.danger
                  : SETTINGS_BUTTON_STYLES.primary
              }
            >
              {isRunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                {isRunning
                  ? 'Diffusion vers SQLite...'
                  : `Lancer l'import flux (${effectiveMode})`}
              </span>
            </button>
          </div>
        </div>

        {selectedFile && (
          <div
            data-testid="stream-selected-file-banner"
            className="px-3.5 py-2 rounded-xl bg-sky-50/70 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-800/70 text-[11px] text-sky-950 dark:text-sky-200 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="font-mono font-bold">
              Fichier prêt : {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} Ko)
            </span>
            <span className="font-mono text-[10.5px] text-sky-800 dark:text-sky-300">
              Mode lecture :{' '}
              {isNdjsonFilename(selectedFile.name)
                ? 'Flux NDJSON natif (mémoire constante)'
                : 'JSON parsé en Web Worker ➔ lots SQLite'}
            </span>
          </div>
        )}

        {!canStreamImport && (
          <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-[11px] font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <span>
              Votre rôle actuel (<code className="font-mono">{actorRole || 'ANONYME'}</code>) est en lecture seule pour les imports massifs serveur.
            </span>
          </div>
        )}

        {progress && (
          <div
            data-testid="stream-import-progress"
            className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-slate-900 dark:text-slate-100">
                Étape : <code className="font-mono text-sky-700 dark:text-sky-400">{progress.phase}</code>
              </span>
              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                Lots : {progress.chunkIndex} · Lignes diffusées : {progress.rowsSent.toLocaleString()}
                {progress.duplicateChunks > 0
                  ? ` · Doublons ignorés : ${progress.duplicateChunks}`
                  : ''}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  progress.phase === 'DONE'
                    ? 'w-full bg-emerald-500'
                    : progress.phase === 'ABORTED'
                      ? 'w-full bg-rose-500'
                      : progress.phase === 'COMMITTING'
                        ? 'w-11/12 bg-sky-600 animate-pulse'
                        : 'w-2/3 bg-sky-500 animate-pulse'
                }`}
              />
            </div>
            {progress.batchId && (
              <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                Lot SQLite : {progress.batchId}
              </div>
            )}
          </div>
        )}

        {errorMessage && (
          <div
            data-testid="stream-import-error"
            className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/70 text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-center gap-2"
          >
            <XCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {lastCommit && (
          <div
            data-testid="stream-import-result"
            className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-950 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 font-extrabold">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>
                Commit ACID réussi sur <code className="font-mono">{lastCommit.entity}</code> (
                {lastCommit.mode})
              </span>
            </div>
            <div className="font-mono text-[11px] text-emerald-900 dark:text-emerald-300">
              +{lastCommit.insertedCount} créés · ~{lastCommit.updatedCount} maj · Total :{' '}
              {lastCommit.totalCount} · Rev v{lastCommit.version}
            </div>
          </div>
        )}
      </div>
    </SettingsSectionCard>
  );
}
