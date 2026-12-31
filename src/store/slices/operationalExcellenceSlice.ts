import type { GmaoStoreState, StateUpdater } from '../../types/store';
import type {
  AtelierNotePriority,
  AtelierNoteStatus,
  IAtelierNote,
  IMachineDocument,
  IPlantLayout2DConfig,
  IShiftHandoverRecord,
  MachineDocumentCategory,
  ShiftSlot,
} from '../../types/operationalExcellence';
import { OperationalExcellenceRepo } from '../../application/repositories/OperationalExcellenceRepo';
import { clampPlantPosition } from '../../domain/plant/plantLayout2DService';
import { validateMachineDocumentUpload } from '../../domain/documents/machineDocumentValidator';
import { safeId } from '../../utils/safeId';
import { AuthService } from '../../core/security/AuthService';
import { AuthorizationService } from '../../core/security/AuthorizationService';
import {
  resolveActiveActorContext,
  resolveActiveSessionRole,
  trackRemovedEntityIds,
} from './storeBootstrapSlice';

const SUPERVISOR_OPS_ROLES = new Set([
  'ADMIN',
  'ADMINISTRATEUR',
  'RESPONSABLE_MAINTENANCE',
]);
const READ_ONLY_OPS_ROLES = new Set(['VIEWER', 'OBSERVATEUR', 'VISITEUR']);

function canMutateOperationalShopfloor(): boolean {
  const sessionRole = resolveActiveSessionRole();
  if (!sessionRole) return true;
  return !READ_ONLY_OPS_ROLES.has(sessionRole);
}

function canMutateOperationalSupervisor(): boolean {
  const sessionRole = resolveActiveSessionRole();
  if (!sessionRole) return true;
  return SUPERVISOR_OPS_ROLES.has(sessionRole);
}

function assertMachineDocumentPermission(permissions: string[]): boolean {
  const currentUser = new AuthService().getCurrentUser();
  if (
    currentUser &&
    !permissions.some((perm) => AuthorizationService.hasPermission(currentUser, perm as any))
  ) {
    return false;
  }
  return true;
}

type StoreSet = (
  partial: Partial<GmaoStoreState> | ((state: GmaoStoreState) => Partial<GmaoStoreState>)
) => void;
type StoreGet = () => GmaoStoreState;

export const createOperationalExcellenceSlice = (set: StoreSet, get: StoreGet) => ({
  // ==========================================
  // 1. Atelier Action Board (`ATELIER_NOTES`)
  // ==========================================
  atelierNotes: OperationalExcellenceRepo.getAtelierNotes(),

  setAtelierNotes: (updater: StateUpdater<IAtelierNote[]>) =>
    set((state) => {
      const next = typeof updater === 'function' ? updater(state.atelierNotes) : updater;
      trackRemovedEntityIds('atelierNotes', state.atelierNotes || [], next || []);
      const saved = OperationalExcellenceRepo.saveAtelierNotes(next);
      return { atelierNotes: saved };
    }),

  handleAddAtelierNote: (input: {
    title: string;
    description?: string;
    priority: AtelierNotePriority;
    machineCode?: string;
    zoneId?: string;
    assignee?: string;
    dueDate?: string;
  }): IAtelierNote | null => {
    if (!canMutateOperationalShopfloor()) return null;
    const cleanTitle = String(input.title || '').trim();
    if (!cleanTitle) return null;
    const actor = resolveActiveActorContext();
    const now = new Date().toISOString();
    const note: IAtelierNote = {
      id: safeId('NOTE'),
      title: cleanTitle.slice(0, 140),
      description: String(input.description || '').trim().slice(0, 1000),
      priority: input.priority || 'MOYEN',
      status: 'OUVERTE',
      ...(input.machineCode ? { machineCode: String(input.machineCode).trim() } : {}),
      ...(input.zoneId ? { zoneId: String(input.zoneId).trim() } : {}),
      ...(input.assignee ? { assignee: String(input.assignee).trim() } : {}),
      ...(input.dueDate ? { dueDate: String(input.dueDate).trim() } : {}),
      createdBy: actor.actorName || 'Opérateur',
      createdAt: now,
      updatedAt: now,
    };
    const next = [note, ...(get().atelierNotes || [])];
    OperationalExcellenceRepo.saveAtelierNotes(next);
    set({ atelierNotes: next });
    get().appendAuditEvent({
      actionType: 'ATELIER_NOTE_CREATED',
      entityType: 'ATELIER_NOTE',
      entityId: note.id,
      before: null,
      after: { title: note.title, priority: note.priority, machineCode: note.machineCode || null },
    });
    return note;
  },

  handleUpdateAtelierNote: (
    noteId: string,
    patch: Partial<Pick<IAtelierNote, 'title' | 'description' | 'priority' | 'status' | 'machineCode' | 'zoneId' | 'assignee' | 'dueDate' | 'convertedTo'>>
  ): IAtelierNote | null => {
    if (!canMutateOperationalShopfloor()) return null;
    const current = get().atelierNotes || [];
    const target = current.find((n) => n.id === noteId);
    if (!target) return null;
    const updated: IAtelierNote = {
      ...target,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    const next = current.map((n) => (n.id === noteId ? updated : n));
    OperationalExcellenceRepo.saveAtelierNotes(next);
    set({ atelierNotes: next });
    get().appendAuditEvent({
      actionType: patch.convertedTo ? 'ATELIER_NOTE_CONVERTED' : 'ATELIER_NOTE_UPDATED',
      entityType: 'ATELIER_NOTE',
      entityId: noteId,
      before: { status: target.status, priority: target.priority },
      after: { status: updated.status, priority: updated.priority, convertedTo: updated.convertedTo || null },
    });
    return updated;
  },

  handleDeleteAtelierNote: (noteId: string): boolean => {
    if (!canMutateOperationalSupervisor()) return false;
    const current = get().atelierNotes || [];
    const target = current.find((n) => n.id === noteId);
    if (!target) return false;
    const next = current.filter((n) => n.id !== noteId);
    trackRemovedEntityIds('atelierNotes', current, next);
    OperationalExcellenceRepo.saveAtelierNotes(next);
    set({ atelierNotes: next });
    get().appendAuditEvent({
      actionType: 'ATELIER_NOTE_DELETED',
      entityType: 'ATELIER_NOTE',
      entityId: noteId,
      before: { title: target.title, status: target.status },
      after: null,
    });
    return true;
  },

  handleMarkAtelierNoteConverted: (
    noteId: string,
    type: 'DI' | 'PM',
    refId: string
  ): IAtelierNote | null => {
    if (!canMutateOperationalShopfloor()) return null;
    const actor = resolveActiveActorContext();
    return get().handleUpdateAtelierNote(noteId, {
      status: 'CONVERTIE' as AtelierNoteStatus,
      convertedTo: {
        type,
        refId,
        convertedAt: new Date().toISOString(),
        convertedBy: actor.actorName || 'Opérateur',
      },
    });
  },

  // ==========================================
  // 2. Daily Shift Handover Log (`SHIFT_HANDOVERS`)
  // ==========================================
  shiftHandovers: OperationalExcellenceRepo.getShiftHandovers(),

  setShiftHandovers: (updater: StateUpdater<IShiftHandoverRecord[]>) =>
    set((state) => {
      const next = typeof updater === 'function' ? updater(state.shiftHandovers) : updater;
      trackRemovedEntityIds('shiftHandovers', state.shiftHandovers || [], next || []);
      const saved = OperationalExcellenceRepo.saveShiftHandovers(next);
      return { shiftHandovers: saved };
    }),

  handleAddShiftHandover: (input: {
    dateYmd: string;
    shift: ShiftSlot;
    incomingSupervisor?: string;
    stoppedMachines?: string[];
    openUrgentNotesCount?: number;
    safetyLotoNotes?: string;
    handoverNotes: string;
  }): IShiftHandoverRecord | null => {
    if (!canMutateOperationalShopfloor()) return null;
    const cleanNotes = String(input.handoverNotes || '').trim();
    if (!cleanNotes) return null;
    const actor = resolveActiveActorContext();
    const record: IShiftHandoverRecord = {
      id: safeId('PASS'),
      dateYmd: input.dateYmd || new Date().toISOString().slice(0, 10),
      shift: input.shift || 'MATIN',
      author: actor.actorName || 'Chef de poste',
      ...(input.incomingSupervisor ? { incomingSupervisor: String(input.incomingSupervisor).trim() } : {}),
      stoppedMachines: Array.isArray(input.stoppedMachines) ? input.stoppedMachines : [],
      openUrgentNotesCount: Math.max(0, Number(input.openUrgentNotesCount) || 0),
      safetyLotoNotes: String(input.safetyLotoNotes || '').trim().slice(0, 800),
      handoverNotes: cleanNotes.slice(0, 2000),
      createdAt: new Date().toISOString(),
    };
    const next = [record, ...(get().shiftHandovers || [])];
    OperationalExcellenceRepo.saveShiftHandovers(next);
    set({ shiftHandovers: next });
    get().appendAuditEvent({
      actionType: 'SHIFT_HANDOVER_CREATED',
      entityType: 'SHIFT_HANDOVER',
      entityId: record.id,
      before: null,
      after: { dateYmd: record.dateYmd, shift: record.shift, stoppedCount: record.stoppedMachines.length },
    });
    return record;
  },

  handleAcknowledgeShiftHandover: (handoverId: string): IShiftHandoverRecord | null => {
    if (!canMutateOperationalShopfloor()) return null;
    const current = get().shiftHandovers || [];
    const target = current.find((h) => h.id === handoverId);
    if (!target || target.acknowledgedAt) return target || null;
    const actor = resolveActiveActorContext();
    const updated: IShiftHandoverRecord = {
      ...target,
      acknowledgedBy: actor.actorName || 'Superviseur entrant',
      acknowledgedAt: new Date().toISOString(),
    };
    const next = current.map((h) => (h.id === handoverId ? updated : h));
    OperationalExcellenceRepo.saveShiftHandovers(next);
    set({ shiftHandovers: next });
    get().appendAuditEvent({
      actionType: 'SHIFT_HANDOVER_ACKNOWLEDGED',
      entityType: 'SHIFT_HANDOVER',
      entityId: handoverId,
      before: { acknowledgedAt: null },
      after: { acknowledgedBy: updated.acknowledgedBy, acknowledgedAt: updated.acknowledgedAt },
    });
    return updated;
  },

  // ==========================================
  // 3. Interactive 2D Plant Layout (`PLANT_LAYOUT_2D`)
  // ==========================================
  plantLayout2D: OperationalExcellenceRepo.getPlantLayout2D(),

  setPlantLayout2D: (updater: StateUpdater<IPlantLayout2DConfig>) =>
    set((state) => {
      const next = typeof updater === 'function' ? updater(state.plantLayout2D) : updater;
      const saved = OperationalExcellenceRepo.savePlantLayout2D(next);
      return { plantLayout2D: saved };
    }),

  handleSaveMachinePlantPosition: (machineCode: string, xPct: number, yPct: number, zoneId?: string) => {
    if (!canMutateOperationalSupervisor()) return;
    const cleanCode = String(machineCode || '').trim();
    if (!cleanCode) return;
    const clamped = clampPlantPosition(xPct, yPct);
    const actor = resolveActiveActorContext();
    const current = get().plantLayout2D || { positions: {} };
    const next: IPlantLayout2DConfig = {
      positions: {
        ...(current.positions || {}),
        [cleanCode]: {
          xPct: clamped.xPct,
          yPct: clamped.yPct,
          ...(zoneId ? { zoneId } : {}),
        },
      },
      updatedAt: new Date().toISOString(),
      updatedBy: actor.actorName || 'Admin',
    };
    OperationalExcellenceRepo.savePlantLayout2D(next);
    set({ plantLayout2D: next });
  },

  handleResetPlantLayout2D: () => {
    if (!canMutateOperationalSupervisor()) return;
    const actor = resolveActiveActorContext();
    const prevCustomCount = Object.keys(get().plantLayout2D?.positions || {}).length;
    const next: IPlantLayout2DConfig = {
      positions: {},
      updatedAt: new Date().toISOString(),
      updatedBy: actor.actorName || 'Admin',
    };
    OperationalExcellenceRepo.savePlantLayout2D(next);
    set({ plantLayout2D: next });
    get().appendAuditEvent({
      actionType: 'PLANT_LAYOUT_2D_RESET',
      entityType: 'PLANT_LAYOUT_2D',
      entityId: 'GLOBAL',
      before: { customCount: prevCustomCount },
      after: { customCount: 0 },
    });
  },

  // ==========================================
  // 4. Machine Technical Documents Vault (`MACHINE_DOCUMENTS`)
  // ==========================================
  machineDocuments: OperationalExcellenceRepo.getMachineDocuments(),

  setMachineDocuments: (updater: StateUpdater<IMachineDocument[]>) =>
    set((state) => {
      const next = typeof updater === 'function' ? updater(state.machineDocuments) : updater;
      trackRemovedEntityIds('machineDocuments', state.machineDocuments || [], next || []);
      const saved = OperationalExcellenceRepo.saveMachineDocuments(next);
      return { machineDocuments: saved };
    }),

  handleAddMachineDocument: (input: {
    machineCode: string;
    title?: string;
    category: MachineDocumentCategory;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    dataUrl: string;
    notes?: string;
  }): { ok: boolean; error?: string; document?: IMachineDocument } => {
    if (!assertMachineDocumentPermission(['machine.edit', 'equipment.edit'])) {
      return {
        ok: false,
        error: 'Accès refusé : autorisation requise pour ajouter un document technique.',
      };
    }
    const cleanCode = String(input.machineCode || '').trim();
    if (!cleanCode) {
      return { ok: false, error: 'Code machine requis pour attacher un document.' };
    }
    const targetNorm = cleanCode.toUpperCase();
    const matchedMachine = (get().machines || []).find((m) => {
      const candidates = [m?.id_machine_registered, m?.id, m?.code];
      return candidates.some((c) => String(c || '').trim().toUpperCase() === targetNorm);
    });
    if (!matchedMachine) {
      return {
        ok: false,
        error: `Machine "${cleanCode}" introuvable dans le parc enregistré.`,
      };
    }
    const canonicalMachineCode = String(
      matchedMachine.id_machine_registered || matchedMachine.id || matchedMachine.code || cleanCode
    ).trim();
    const validation = validateMachineDocumentUpload({
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      dataUrl: input.dataUrl,
      title: input.title,
    });
    if (!validation.valid) {
      return { ok: false, error: validation.error };
    }
    const actor = resolveActiveActorContext();
    const doc: IMachineDocument = {
      id: safeId('DOC'),
      machineCode: canonicalMachineCode,
      title: validation.sanitizedTitle,
      category: input.category || 'NOTICE',
      fileName: validation.sanitizedFileName,
      mimeType: String(input.mimeType).trim().toLowerCase(),
      sizeBytes: Number(input.sizeBytes),
      dataUrl: input.dataUrl,
      uploadedBy: actor.actorName || 'Administrateur',
      uploadedAt: new Date().toISOString(),
      ...(input.notes ? { notes: String(input.notes).trim().slice(0, 400) } : {}),
    };
    const next = [doc, ...(get().machineDocuments || [])];
    OperationalExcellenceRepo.saveMachineDocuments(next);
    set({ machineDocuments: next });
    get().appendAuditEvent({
      actionType: 'MACHINE_DOCUMENT_ADDED',
      entityType: 'MACHINE_DOCUMENT',
      entityId: doc.id,
      before: null,
      after: {
        machineCode: doc.machineCode,
        title: doc.title,
        category: doc.category,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
      },
    });
    return { ok: true, document: doc };
  },

  handleDeleteMachineDocument: (docId: string): boolean => {
    if (!assertMachineDocumentPermission(['machine.delete', 'equipment.delete'])) {
      return false;
    }
    const current = get().machineDocuments || [];
    const target = current.find((d) => d.id === docId);
    if (!target) return false;
    const next = current.filter((d) => d.id !== docId);
    trackRemovedEntityIds('machineDocuments', current, next);
    OperationalExcellenceRepo.saveMachineDocuments(next);
    set({ machineDocuments: next });
    get().appendAuditEvent({
      actionType: 'MACHINE_DOCUMENT_DELETED',
      entityType: 'MACHINE_DOCUMENT',
      entityId: docId,
      before: { machineCode: target.machineCode, title: target.title, fileName: target.fileName },
      after: null,
    });
    return true;
  },
});
