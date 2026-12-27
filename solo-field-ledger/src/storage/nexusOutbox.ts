import { openLedgerDatabase, STORE_NEXUS_OUTBOX } from './db';
import type { NexusOutboxEntry } from '../domain/nexusLanSyncLogic';

const inMemoryOutboxFallback = new Map<string, NexusOutboxEntry>();

function sortOutboxNewestFirst(entries: NexusOutboxEntry[]): NexusOutboxEntry[] {
  return [...entries].sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
}

export async function listNexusOutboxEntries(): Promise<NexusOutboxEntry[]> {
  let db: IDBDatabase | null = null;
  try {
    db = await openLedgerDatabase();
    if (!db.objectStoreNames.contains(STORE_NEXUS_OUTBOX)) {
      return sortOutboxNewestFirst(Array.from(inMemoryOutboxFallback.values()));
    }
    const rows = await new Promise<NexusOutboxEntry[]>((resolve, reject) => {
      const tx = db!.transaction(STORE_NEXUS_OUTBOX, 'readonly');
      const req = tx.objectStore(STORE_NEXUS_OUTBOX).getAll();
      req.onsuccess = () => resolve((req.result as NexusOutboxEntry[]) || []);
      req.onerror = () => reject(req.error || new Error('Erreur lecture outbox Nexus LAN'));
    });
    inMemoryOutboxFallback.clear();
    for (const row of rows) {
      inMemoryOutboxFallback.set(row.envelopeId, row);
    }
    return sortOutboxNewestFirst(rows);
  } catch {
    return sortOutboxNewestFirst(Array.from(inMemoryOutboxFallback.values()));
  } finally {
    db?.close();
  }
}

export async function putNexusOutboxEntry(entry: NexusOutboxEntry): Promise<void> {
  inMemoryOutboxFallback.set(entry.envelopeId, entry);
  let db: IDBDatabase | null = null;
  try {
    db = await openLedgerDatabase();
    if (!db.objectStoreNames.contains(STORE_NEXUS_OUTBOX)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NEXUS_OUTBOX, 'readwrite');
      tx.objectStore(STORE_NEXUS_OUTBOX).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Erreur écriture outbox Nexus LAN'));
    });
  } catch {
    // Graceful in-memory fallback when IndexedDB is unavailable
  } finally {
    db?.close();
  }
}

export async function deleteNexusOutboxEntry(envelopeId: string): Promise<void> {
  inMemoryOutboxFallback.delete(envelopeId);
  let db: IDBDatabase | null = null;
  try {
    db = await openLedgerDatabase();
    if (!db.objectStoreNames.contains(STORE_NEXUS_OUTBOX)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NEXUS_OUTBOX, 'readwrite');
      tx.objectStore(STORE_NEXUS_OUTBOX).delete(envelopeId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Erreur suppression outbox Nexus LAN'));
    });
  } catch {
    // Graceful fallback
  } finally {
    db?.close();
  }
}

export async function clearAckedNexusOutboxEntries(): Promise<number> {
  const entries = await listNexusOutboxEntries();
  const ackedIds = entries.filter((e) => e.status === 'acked').map((e) => e.envelopeId);
  if (ackedIds.length === 0) return 0;

  for (const id of ackedIds) {
    inMemoryOutboxFallback.delete(id);
  }

  let db: IDBDatabase | null = null;
  try {
    db = await openLedgerDatabase();
    if (!db.objectStoreNames.contains(STORE_NEXUS_OUTBOX)) return ackedIds.length;
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NEXUS_OUTBOX, 'readwrite');
      const store = tx.objectStore(STORE_NEXUS_OUTBOX);
      for (const id of ackedIds) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Erreur purge outbox Nexus LAN'));
    });
  } catch {
    // Fallback already cleaned
  } finally {
    db?.close();
  }
  return ackedIds.length;
}

export async function clearAllNexusOutboxEntries(): Promise<void> {
  inMemoryOutboxFallback.clear();
  let db: IDBDatabase | null = null;
  try {
    db = await openLedgerDatabase();
    if (!db.objectStoreNames.contains(STORE_NEXUS_OUTBOX)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NEXUS_OUTBOX, 'readwrite');
      tx.objectStore(STORE_NEXUS_OUTBOX).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Erreur vidage outbox Nexus LAN'));
    });
  } catch {
    // Graceful fallback
  } finally {
    db?.close();
  }
}
