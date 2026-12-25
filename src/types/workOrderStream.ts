/**
 * Interactive Work Order Stream (Chatter) & Local/LAN WebP Photo Types
 *
 * Architectural Invariant:
 * - Never store raw base64 photo strings inside `CorrectiveInterventionItem` or `localStorage`.
 * - Attachments hold lightweight metadata (`mediaId`, `mimeType`, `sizeBytes`, dimensions) pointing
 *   to the offline IndexedDB Blob vault (`gmao_wo_media_vault_v1`) and authenticated LAN media API
 *   (`/api/gmao/media/:mediaId`).
 */

export type WorkOrderStreamEntryType =
  | 'COMMENT'
  | 'STATUS_CHANGE'
  | 'PHOTO_BEFORE'
  | 'PHOTO_AFTER'
  | 'PDR_UNBLOCKED'
  | 'WARRANTY_NOTE';

export type WorkOrderAllowedMediaMime = 'image/webp' | 'image/jpeg' | 'image/png';

export interface WorkOrderStreamAttachment {
  mediaId: string;
  mimeType: WorkOrderAllowedMediaMime;
  sizeBytes: number;
  width?: number;
  height?: number;
  caption?: string;
  uploadedToLan?: boolean;
}

export interface WorkOrderStreamEntry {
  id: string;
  type: WorkOrderStreamEntryType;
  createdAt: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  body: string;
  attachment?: WorkOrderStreamAttachment;
  meta?: Record<string, string | number | boolean>;
}

export interface AppendWorkOrderStreamInput {
  type: WorkOrderStreamEntryType;
  body: string;
  attachment?: WorkOrderStreamAttachment;
  meta?: Record<string, string | number | boolean>;
  actorRole?: string;
  actorId?: string;
  actorName?: string;
}

export interface AppendWorkOrderStreamResult {
  valid: boolean;
  reason?: string;
  entry?: WorkOrderStreamEntry;
}
