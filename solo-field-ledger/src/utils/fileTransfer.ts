import { buildBackupPayload } from '../domain/ledgerLogic';
import {
  AuditLogEntry,
  EngineeringRecord,
  Machine,
  PlantZone,
  SparePartCatalogueItem,
  StockMovementEntry,
  TechKnowledgeNote,
  TechnicianProfile,
  WorkShiftLog,
} from '../domain/types';
import { encryptBackupPayloadJson } from './backupCrypto';

export interface BackupTransferExtras {
  stockMovements?: StockMovementEntry[];
  zones?: PlantZone[];
  techNotes?: TechKnowledgeNote[];
  workLogs?: WorkShiftLog[];
  profile?: TechnicianProfile;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 Ko';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} Go`;
}

function triggerJsonBlobDownload(jsonString: string, filename: string): void {
  const blob = new Blob([jsonString], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

/**
 * Triggers a JSON download and defers object URL revocation so mobile Chromium
 * can finish reading the blob before cleanup.
 */
export function downloadLedgerBackupJson(
  machines: Machine[],
  records: EngineeringRecord[],
  auditLogs: AuditLogEntry[] = [],
  spareParts: SparePartCatalogueItem[] = [],
  extras?: BackupTransferExtras
): void {
  const payload = buildBackupPayload(machines, records, auditLogs, spareParts, extras);
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerJsonBlobDownload(
    JSON.stringify(payload, null, 2),
    `gmao-field-ledger-backup-${dateStamp}.json`
  );
}

/**
 * Encrypts the ledger backup using AES-256-GCM (PBKDF2-SHA256) and triggers a download.
 */
export async function downloadEncryptedLedgerBackupJson(
  machines: Machine[],
  records: EngineeringRecord[],
  auditLogs: AuditLogEntry[],
  passphrase: string,
  spareParts: SparePartCatalogueItem[] = [],
  extras?: BackupTransferExtras
): Promise<void> {
  const payload = buildBackupPayload(machines, records, auditLogs, spareParts, extras);
  const plainJson = JSON.stringify(payload);
  const envelope = await encryptBackupPayloadJson(plainJson, passphrase);
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerJsonBlobDownload(
    JSON.stringify(envelope, null, 2),
    `gmao-field-ledger-encrypted-${dateStamp}.json`
  );
}

export function canUseNativeFileShare(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  );
}

export async function shareLedgerBackupJson(
  machines: Machine[],
  records: EngineeringRecord[],
  auditLogs: AuditLogEntry[] = [],
  spareParts: SparePartCatalogueItem[] = [],
  extras?: BackupTransferExtras
): Promise<'shared' | 'cancelled' | 'fallback_downloaded'> {
  try {
    const payload = buildBackupPayload(machines, records, auditLogs, spareParts, extras);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const file = new File(
      [JSON.stringify(payload, null, 2)],
      `gmao-field-ledger-${dateStamp}.json`,
      { type: 'application/json' }
    );

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        title: 'Sauvegarde GMAO Field Ledger',
        text: `Base GMAO (${machines.length} machines, ${records.length} fiches, ${spareParts.length} SKUs)`,
        files: [file],
      });
      return 'shared';
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      return 'cancelled';
    }
  }

  downloadLedgerBackupJson(machines, records, auditLogs, spareParts, extras);
  return 'fallback_downloaded';
}

