/**
 * @file TimeTravelSnapshotDetailPane.tsx
 * @module presentation/components/trust/TimeTravelSnapshotDetailPane
 * @description
 * Right-hand forensic detail pane for TimeTravelInspectorModal:
 *  1. Selected WAL mutation header with verified FNV-1a crc32Hex badge & actor provenance
 *  2. Deterministic field-by-field Diff table (Avant -> Après)
 *  3. Searchable Point-in-Time reconstructed factory entities at targetSeq
 */

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  FileDiff,
  Layers,
  Search,
} from 'lucide-react';
import type {
  ForensicEntityState,
  ForensicFieldDiff,
  ForensicTimelineItem,
} from '../../../application/services/forensics/TimeTravelForensicService';

export interface TimeTravelSnapshotDetailPaneProps {
  readonly targetSeq: number;
  readonly selectedEntry: ForensicTimelineItem | null;
  readonly diffRows: readonly ForensicFieldDiff[];
  readonly changedFieldCount: number;
  readonly reconstructedEntities: readonly ForensicEntityState[];
}

const DIFF_BADGE_STYLES: Record<ForensicFieldDiff['kind'], string> = {
  ADDED:
    'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
  MODIFIED:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
  REMOVED:
    'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
  UNCHANGED:
    'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
};

const DIFF_KIND_LABELS: Record<ForensicFieldDiff['kind'], string> = {
  ADDED: 'Ajouté',
  MODIFIED: 'Modifié',
  REMOVED: 'Supprimé',
  UNCHANGED: 'Inchangé',
};

function formatIsoDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString('fr-FR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function summarizeSnapshot(snapshot: Readonly<Record<string, unknown>> | null): string {
  if (!snapshot) return '∅';
  const entries = Object.entries(snapshot).slice(0, 4);
  if (entries.length === 0) return '{}';
  return entries
    .map(([key, val]) => {
      const text =
        val === null || val === undefined
          ? '∅'
          : typeof val === 'object'
            ? JSON.stringify(val)
            : String(val);
      return `${key}: ${text}`;
    })
    .join(' · ');
}

export default function TimeTravelSnapshotDetailPane({
  targetSeq,
  selectedEntry,
  diffRows,
  changedFieldCount,
  reconstructedEntities,
}: Readonly<TimeTravelSnapshotDetailPaneProps>) {
  const [entitySearch, setEntitySearch] = useState('');
  const [showUnchanged, setShowUnchanged] = useState(false);

  const visibleDiffRows = useMemo(() => {
    if (showUnchanged) return diffRows;
    const changed = diffRows.filter((row) => row.kind !== 'UNCHANGED');
    return changed.length > 0 ? changed : diffRows;
  }, [diffRows, showUnchanged]);

  const filteredEntities = useMemo(() => {
    const query = entitySearch.trim().toLowerCase();
    if (!query) return reconstructedEntities;
    return reconstructedEntities.filter((entity) => {
      const haystack = `${entity.entityType} ${entity.entityId} ${entity.lastActionType} ${entity.summary}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [reconstructedEntities, entitySearch]);

  return (
    <div className="space-y-4 min-w-0">
      {/* 1. Selected Mutation & Field-by-Field Diff */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FileDiff className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <h3 className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
              {selectedEntry
                ? `Mutation WAL #${selectedEntry.seq} · ${selectedEntry.actionType}`
                : `État Initial (Séquence #${targetSeq})`}
            </h3>
          </div>
          {selectedEntry && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                data-testid="time-travel-selected-crc"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[10.5px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70"
                title="Empreinte FNV-1a vérifiée sur ce bloc WAL"
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>FNV-1a: 0x{selectedEntry.crc32Hex}</span>
              </span>
              <span className="px-2 py-0.5 rounded-md font-mono text-[10.5px] font-bold bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                {selectedEntry.op}
              </span>
            </div>
          )}
        </div>

        {selectedEntry ? (
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 min-w-0">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Entité Ciblée
                </div>
                <div className="font-mono font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                  {selectedEntry.entityType}:{selectedEntry.entityId}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 min-w-0">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Acteur &amp; Rôle
                </div>
                <div className="font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                  {selectedEntry.actorName}{' '}
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    ({selectedEntry.actorRole})
                  </span>
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 min-w-0">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Horodatage Exact
                </div>
                <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                  {formatIsoDateTime(selectedEntry.timestampIso)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <p className="text-slate-700 dark:text-slate-300 font-medium">
                {selectedEntry.summary}
              </p>
              {diffRows.length > changedFieldCount && changedFieldCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowUnchanged((prev) => !prev)}
                  className="text-[11px] font-bold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  {showUnchanged
                    ? 'Masquer les champs inchangés'
                    : `Afficher tous les champs (${diffRows.length})`}
                </button>
              )}
            </div>

            {visibleDiffRows.length === 0 ? (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                Aucun champ structuré comparé sur cette entrée d’audit.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-100/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th scope="col" className="text-left px-3 py-2 font-bold">
                        Champ
                      </th>
                      <th scope="col" className="text-left px-3 py-2 font-bold">
                        Statut
                      </th>
                      <th scope="col" className="text-left px-3 py-2 font-bold">
                        Avant
                      </th>
                      <th scope="col" className="text-left px-3 py-2 font-bold">
                        Après
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {visibleDiffRows.map((row) => (
                      <tr key={row.field} className="align-top">
                        <td className="px-3 py-2 font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {row.field}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-bold ${DIFF_BADGE_STYLES[row.kind]}`}
                          >
                            {DIFF_KIND_LABELS[row.kind]}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all max-w-[180px]">
                          {row.beforeValue}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100 break-all max-w-[200px]">
                          <span className="inline-flex items-center gap-1">
                            <ArrowRight className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
                            <span>{row.afterValue}</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="p-5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2.5">
            <Database className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              Positionné sur la base initiale (#0) — déplacez le curseur temporel vers une séquence
              ≥ 1 pour inspecter le différentiel cryptographique.
            </span>
          </div>
        )}
      </section>

      {/* 2. Reconstructed Entities Snapshot at targetSeq */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h3 className="text-xs font-black text-slate-900 dark:text-slate-100">
              État Reconstruit du Parc &amp; SSOT à seq #{targetSeq}
            </h3>
            <span
              data-testid="time-travel-reconstructed-count"
              className="px-2 py-0.5 rounded-md font-mono tabular-nums text-[10.5px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/70"
            >
              {reconstructedEntities.length} entité(s)
            </span>
          </div>
          {reconstructedEntities.length > 0 && (
            <label className="relative flex items-center">
              <span className="sr-only">Rechercher une entité reconstruite</span>
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <input
                type="search"
                value={entitySearch}
                onChange={(e) => setEntitySearch(e.target.value)}
                placeholder="Filtrer entités..."
                className="h-8 pl-8 pr-2.5 w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
              />
            </label>
          )}
        </div>

        <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {filteredEntities.length === 0 ? (
            <div className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
              {reconstructedEntities.length === 0
                ? 'Aucune entité présente dans le magasin WAL à cette séquence.'
                : 'Aucune entité reconstruite ne correspond à ce filtre.'}
            </div>
          ) : (
            filteredEntities.map((entity) => (
              <div
                key={entity.id}
                data-testid={`reconstructed-entity-${entity.entityId}`}
                className="px-4 py-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-300 shrink-0">
                      {entity.entityType}
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {entity.entityId}
                    </span>
                  </div>
                  <span className="font-mono text-[10.5px] text-sky-700 dark:text-sky-400 font-semibold">
                    {entity.lastActionType}
                  </span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                  {summarizeSnapshot(entity.snapshot)}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
