/**
 * Operational Excellence Batch 1 — Strict Domain Contracts
 *
 * Covers:
 * 1. Atelier Action Board (`IAtelierNote`)
 * 2. Daily Shift Handover Log (`IShiftHandoverRecord`)
 * 3. Interactive 2D Plant Layout (`IPlantLayout2DConfig`)
 * 4. Machine Technical Documents Vault (`IMachineDocument`)
 * 5. EN 13306 Maintenance Category (`MaintenanceCategory`: CORRECTIF | AMELIORATIF)
 */

export type AtelierNotePriority = 'URGENT' | 'MOYEN' | 'FAIBLE';
export type AtelierNoteStatus = 'OUVERTE' | 'EN_COURS' | 'CONVERTIE' | 'ARCHIVEE';

export interface IAtelierNoteConversion {
  type: 'DI' | 'PM';
  refId: string;
  convertedAt: string;
  convertedBy: string;
}

export interface IAtelierNote {
  id: string;
  title: string;
  description: string;
  priority: AtelierNotePriority;
  status: AtelierNoteStatus;
  machineCode?: string;
  zoneId?: string;
  assignee?: string;
  dueDate?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  convertedTo?: IAtelierNoteConversion;
}

export type ShiftSlot = 'MATIN' | 'APRES_MIDI' | 'NUIT';

export interface IShiftHandoverRecord {
  id: string;
  dateYmd: string; // YYYY-MM-DD
  shift: ShiftSlot;
  author: string;
  incomingSupervisor?: string;
  stoppedMachines: string[];
  openUrgentNotesCount: number;
  safetyLotoNotes: string;
  handoverNotes: string;
  createdAt: string;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
}

export interface IPlantLayout2DPosition {
  xPct: number; // Clamped 4..96
  yPct: number; // Clamped 8..92
  zoneId?: string;
}

export interface IPlantLayout2DConfig {
  positions: Record<string, IPlantLayout2DPosition>;
  updatedAt?: string;
  updatedBy?: string;
}

export type MachineDocumentCategory =
  | 'NOTICE'
  | 'SCHEMA_ELEC'
  | 'HYDRAULIQUE'
  | 'CERTIFICAT'
  | 'PROCEDURE'
  | 'AUTRE';

export interface IMachineDocument {
  id: string;
  machineCode: string;
  title: string;
  category: MachineDocumentCategory;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  uploadedBy: string;
  uploadedAt: string;
  notes?: string;
}

export type MaintenanceCategory = 'CORRECTIF' | 'AMELIORATIF';
