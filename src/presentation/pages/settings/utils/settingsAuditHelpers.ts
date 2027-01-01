import type { IAuditEvent } from '../../../../types/audit';
import type { LegacyAuditLogEntry } from '../components/SettingsBackupAuditTab';

/**
 * Normalizes and deduplicates store audit events with legacy audit logs.
 * Prevents double-counting records that share an identical `id`.
 */
export function mergeAndDeduplicateAuditEvents(
  storeAuditEvents: readonly IAuditEvent[] | null | undefined,
  legacyAuditLogs: readonly LegacyAuditLogEntry[] | null | undefined,
  entityTypeFilter: string = 'ALL'
): Array<IAuditEvent | LegacyAuditLogEntry> {
  const rawStore = Array.isArray(storeAuditEvents) ? storeAuditEvents.filter(Boolean) : [];
  const storeIds = new Set<string>();
  const fromStore: IAuditEvent[] = [];
  for (const item of rawStore) {
    const rawId = typeof item?.id === 'string' ? item.id.trim() : '';
    if (rawId) {
      if (storeIds.has(rawId)) {
        continue;
      }
      storeIds.add(rawId);
    }
    fromStore.push(item);
  }

  const seenLegacyIds = new Set<string>();
  const fromLegacy: LegacyAuditLogEntry[] = [];
  if (Array.isArray(legacyAuditLogs)) {
    legacyAuditLogs.forEach((entry, idx) => {
      if (!entry) return;
      const rawId = typeof entry.id === 'string' ? entry.id.trim() : '';
      if (rawId && (storeIds.has(rawId) || seenLegacyIds.has(rawId))) {
        return;
      }
      if (rawId) {
        seenLegacyIds.add(rawId);
      }
      fromLegacy.push({
        id: rawId || `LEG-${entry.ts || entry.timestamp || idx}-${idx}`,
        ts: entry.ts || entry.timestamp || new Date(0).toISOString(),
        actorId: entry.actorId || entry.userId || 'SYSTEM',
        actorName: entry.actorName || entry.userId || 'Système',
        actorRole: entry.actorRole || 'ADMIN',
        actionType: entry.actionType || entry.action || 'MUTATION',
        entityType: entry.entityType || entry.entity || 'ENTITY',
        entityId: entry.entityId || 'N/A',
        before: entry.before ?? null,
        after: entry.after ?? null,
        meta: entry.meta || {},
      });
    });
  }

  const merged: Array<IAuditEvent | LegacyAuditLogEntry> = [...fromStore, ...fromLegacy].sort(
    (a, b) => new Date(String(b.ts || 0)).getTime() - new Date(String(a.ts || 0)).getTime()
  );

  const normalizedFilter = String(entityTypeFilter || 'ALL').trim().toUpperCase();
  if (!normalizedFilter || normalizedFilter === 'ALL') {
    return merged;
  }
  return merged.filter((ev) => String(ev.entityType || '').toUpperCase() === normalizedFilter);
}

/**
 * Returns the exact deduplicated count of audit events across the append-only store
 * and legacy audit records.
 */
export function countDeduplicatedAuditEvents(
  storeAuditEvents: readonly IAuditEvent[] | null | undefined,
  legacyAuditLogs: readonly LegacyAuditLogEntry[] | null | undefined
): number {
  return mergeAndDeduplicateAuditEvents(storeAuditEvents, legacyAuditLogs, 'ALL').length;
}
