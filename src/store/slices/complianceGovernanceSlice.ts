import type { GmaoStoreState, StateUpdater } from '../../types/store';
import type {
  ContractType,
  HabilitationCategory,
  IRegulatoryControl,
  IRegulatoryReserve,
  ISupplierContract,
  ITechnicianHabilitation,
  RegulatoryControlResult,
  RegulatoryControlType,
  RegulatoryReserveSeverity,
  SupplierCategory,
} from '../../types/complianceGovernance';
import { ComplianceGovernanceRepo } from '../../application/repositories/ComplianceGovernanceRepo';
import { computeNextDueDate } from '../../domain/compliance/regulatoryControlService';
import { safeId } from '../../utils/safeId';
import { resolveActiveActorContext } from './storeBootstrapSlice';

type StoreSet = (
  partial: Partial<GmaoStoreState> | ((state: GmaoStoreState) => Partial<GmaoStoreState>)
) => void;
type StoreGet = () => GmaoStoreState;

export const createComplianceGovernanceSlice = (set: StoreSet, get: StoreGet) => ({
  // ============================================================================
  // 1. Regulatory Controls Registry (VGP / Q18 / Étalonnage / ATEX)
  // ============================================================================
  regulatoryControls: ComplianceGovernanceRepo.getRegulatoryControls(),

  setRegulatoryControls: (updater: StateUpdater<IRegulatoryControl[]>) =>
    set((state) => {
      const next = typeof updater === 'function' ? updater(state.regulatoryControls) : updater;
      const saved = ComplianceGovernanceRepo.saveRegulatoryControls(next);
      return { regulatoryControls: saved };
    }),

  handleAddRegulatoryControl: (input: {
    title: string;
    controlType: RegulatoryControlType;
    machineCode: string;
    machineName?: string;
    zoneId?: string;
    organism: string;
    certificateNumber?: string;
    periodicityMonths: number;
    lastControlDate: string;
    nextDueDate?: string;
    result: RegulatoryControlResult;
    initialReserveDescription?: string;
    initialReserveSeverity?: RegulatoryReserveSeverity;
    cost?: number;
    notes?: string;
  }): IRegulatoryControl | null => {
    const cleanTitle = String(input.title || '').trim();
    const cleanMachine = String(input.machineCode || '').trim();
    const cleanOrganism = String(input.organism || '').trim();
    if (!cleanTitle || !cleanMachine || !cleanOrganism) return null;

    const actor = resolveActiveActorContext();
    const now = new Date().toISOString();
    const periodicityMonths = Math.max(1, Math.min(120, Math.round(Number(input.periodicityMonths) || 12)));
    const lastDate = String(input.lastControlDate || now.slice(0, 10)).slice(0, 10);
    const nextDue =
      String(input.nextDueDate || '').trim().slice(0, 10) ||
      computeNextDueDate(lastDate, periodicityMonths);

    const reserves: IRegulatoryReserve[] = [];
    const reserveDesc = String(input.initialReserveDescription || '').trim();
    if (reserveDesc) {
      reserves.push({
        id: safeId('RES'),
        description: reserveDesc.slice(0, 500),
        severity: input.initialReserveSeverity || 'MAJEURE',
        status: 'OUVERTE',
        createdAt: now,
      });
    }

    const record: IRegulatoryControl = {
      id: safeId('REG'),
      title: cleanTitle.slice(0, 160),
      controlType: input.controlType || 'VGP_LEVAGE',
      machineCode: cleanMachine,
      ...(input.machineName ? { machineName: String(input.machineName).trim() } : {}),
      ...(input.zoneId ? { zoneId: String(input.zoneId).trim() } : {}),
      organism: cleanOrganism.slice(0, 120),
      ...(input.certificateNumber
        ? { certificateNumber: String(input.certificateNumber).trim().slice(0, 80) }
        : {}),
      periodicityMonths,
      lastControlDate: lastDate,
      nextDueDate: nextDue,
      result: reserves.length > 0 && input.result === 'CONFORME' ? 'CONFORME_AVEC_RESERVES' : input.result || 'CONFORME',
      reserves,
      ...(Number.isFinite(Number(input.cost)) && Number(input.cost) > 0
        ? { cost: Number(input.cost) }
        : {}),
      ...(input.notes ? { notes: String(input.notes).trim().slice(0, 800) } : {}),
      createdBy: actor.actorName || 'Responsable HSE/Maintenance',
      createdAt: now,
      updatedAt: now,
    };

    const next = [record, ...(get().regulatoryControls || [])];
    ComplianceGovernanceRepo.saveRegulatoryControls(next);
    set({ regulatoryControls: next });
    get().appendAuditEvent({
      actionType: 'REGULATORY_CONTROL_CREATED',
      entityType: 'REGULATORY_CONTROL',
      entityId: record.id,
      before: null,
      after: {
        title: record.title,
        controlType: record.controlType,
        machineCode: record.machineCode,
        organism: record.organism,
        nextDueDate: record.nextDueDate,
        reservesCount: record.reserves.length,
      },
    });
    return record;
  },

  handleUpdateRegulatoryControl: (
    controlId: string,
    patch: Partial<
      Pick<
        IRegulatoryControl,
        | 'title'
        | 'controlType'
        | 'organism'
        | 'certificateNumber'
        | 'periodicityMonths'
        | 'lastControlDate'
        | 'nextDueDate'
        | 'result'
        | 'cost'
        | 'notes'
      >
    >
  ): IRegulatoryControl | null => {
    const current = get().regulatoryControls || [];
    const target = current.find((c) => c.id === controlId);
    if (!target) return null;
    const updated: IRegulatoryControl = {
      ...target,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    const next = current.map((c) => (c.id === controlId ? updated : c));
    ComplianceGovernanceRepo.saveRegulatoryControls(next);
    set({ regulatoryControls: next });
    get().appendAuditEvent({
      actionType: 'REGULATORY_CONTROL_UPDATED',
      entityType: 'REGULATORY_CONTROL',
      entityId: controlId,
      before: { nextDueDate: target.nextDueDate, result: target.result },
      after: { nextDueDate: updated.nextDueDate, result: updated.result },
    });
    return updated;
  },

  handleDeleteRegulatoryControl: (controlId: string): boolean => {
    const current = get().regulatoryControls || [];
    const target = current.find((c) => c.id === controlId);
    if (!target) return false;
    const next = current.filter((c) => c.id !== controlId);
    ComplianceGovernanceRepo.saveRegulatoryControls(next);
    set({ regulatoryControls: next });
    get().appendAuditEvent({
      actionType: 'REGULATORY_CONTROL_DELETED',
      entityType: 'REGULATORY_CONTROL',
      entityId: controlId,
      before: { title: target.title, machineCode: target.machineCode },
      after: null,
    });
    return true;
  },

  handleAddRegulatoryReserve: (
    controlId: string,
    input: { description: string; severity: RegulatoryReserveSeverity; dueDate?: string }
  ): IRegulatoryReserve | null => {
    const desc = String(input.description || '').trim();
    if (!desc) return null;
    const current = get().regulatoryControls || [];
    const target = current.find((c) => c.id === controlId);
    if (!target) return null;

    const now = new Date().toISOString();
    const reserve: IRegulatoryReserve = {
      id: safeId('RES'),
      description: desc.slice(0, 500),
      severity: input.severity || 'MAJEURE',
      status: 'OUVERTE',
      createdAt: now,
      ...(input.dueDate ? { dueDate: String(input.dueDate).slice(0, 10) } : {}),
    };

    const updated: IRegulatoryControl = {
      ...target,
      result: target.result === 'CONFORME' ? 'CONFORME_AVEC_RESERVES' : target.result,
      reserves: [...(target.reserves || []), reserve],
      updatedAt: now,
    };
    const next = current.map((c) => (c.id === controlId ? updated : c));
    ComplianceGovernanceRepo.saveRegulatoryControls(next);
    set({ regulatoryControls: next });
    get().appendAuditEvent({
      actionType: 'REGULATORY_RESERVE_ADDED',
      entityType: 'REGULATORY_CONTROL',
      entityId: controlId,
      before: { reservesCount: (target.reserves || []).length },
      after: { reserveId: reserve.id, severity: reserve.severity },
    });
    return reserve;
  },

  handleLiftRegulatoryReserve: (
    controlId: string,
    reserveId: string,
    liftNote?: string
  ): IRegulatoryControl | null => {
    const current = get().regulatoryControls || [];
    const target = current.find((c) => c.id === controlId);
    if (!target) return null;
    const actor = resolveActiveActorContext();
    const now = new Date().toISOString();

    const updatedReserves = (target.reserves || []).map((r) =>
      r.id === reserveId
        ? {
            ...r,
            status: 'LEVEE' as const,
            liftedAt: now,
            liftedBy: actor.actorName || 'Responsable Maintenance',
            ...(liftNote ? { liftNote: String(liftNote).trim().slice(0, 400) } : {}),
          }
        : r
    );
    const stillOpen = updatedReserves.some((r) => r.status !== 'LEVEE');
    const updated: IRegulatoryControl = {
      ...target,
      reserves: updatedReserves,
      result: !stillOpen && target.result === 'CONFORME_AVEC_RESERVES' ? 'CONFORME' : target.result,
      updatedAt: now,
    };
    const next = current.map((c) => (c.id === controlId ? updated : c));
    ComplianceGovernanceRepo.saveRegulatoryControls(next);
    set({ regulatoryControls: next });
    get().appendAuditEvent({
      actionType: 'REGULATORY_RESERVE_LIFTED',
      entityType: 'REGULATORY_CONTROL',
      entityId: controlId,
      before: { reserveId, status: 'OUVERTE' },
      after: { reserveId, status: 'LEVEE', stillOpen },
    });
    return updated;
  },

  handleLinkRegulatoryReserveToDI: (
    controlId: string,
    reserveId: string,
    diRef: string
  ): IRegulatoryControl | null => {
    const current = get().regulatoryControls || [];
    const target = current.find((c) => c.id === controlId);
    if (!target || !diRef) return null;
    const now = new Date().toISOString();
    const updated: IRegulatoryControl = {
      ...target,
      reserves: (target.reserves || []).map((r) =>
        r.id === reserveId ? { ...r, linkedDiRef: String(diRef).trim() } : r
      ),
      updatedAt: now,
    };
    const next = current.map((c) => (c.id === controlId ? updated : c));
    ComplianceGovernanceRepo.saveRegulatoryControls(next);
    set({ regulatoryControls: next });
    get().appendAuditEvent({
      actionType: 'REGULATORY_RESERVE_LINKED_DI',
      entityType: 'REGULATORY_CONTROL',
      entityId: controlId,
      before: { reserveId, linkedDiRef: null },
      after: { reserveId, linkedDiRef: diRef },
    });
    return updated;
  },

  // ============================================================================
  // 2. Suppliers & Maintenance SLA Contracts
  // ============================================================================
  supplierContracts: ComplianceGovernanceRepo.getSupplierContracts(),

  setSupplierContracts: (updater: StateUpdater<ISupplierContract[]>) =>
    set((state) => {
      const next = typeof updater === 'function' ? updater(state.supplierContracts) : updater;
      const saved = ComplianceGovernanceRepo.saveSupplierContracts(next);
      return { supplierContracts: saved };
    }),

  handleAddSupplierContract: (input: {
    supplierName: string;
    category: SupplierCategory;
    contractType: ContractType;
    contractNumber?: string;
    contactName?: string;
    contactPhone?: string;
    contactEmail?: string;
    startDate: string;
    endDate: string;
    slaResponseHours: number;
    slaResolutionHours: number;
    annualCost?: number;
    coveredMachineCodes?: string[];
    notes?: string;
  }): ISupplierContract | null => {
    const cleanName = String(input.supplierName || '').trim();
    if (!cleanName) return null;
    const actor = resolveActiveActorContext();
    const now = new Date().toISOString();

    const record: ISupplierContract = {
      id: safeId('SUP'),
      supplierName: cleanName.slice(0, 140),
      category: input.category || 'SOUS_TRAITANT',
      contractType: input.contractType || 'ASTREINTE_SLA',
      ...(input.contractNumber
        ? { contractNumber: String(input.contractNumber).trim().slice(0, 80) }
        : {}),
      ...(input.contactName ? { contactName: String(input.contactName).trim().slice(0, 100) } : {}),
      ...(input.contactPhone ? { contactPhone: String(input.contactPhone).trim().slice(0, 40) } : {}),
      ...(input.contactEmail ? { contactEmail: String(input.contactEmail).trim().slice(0, 120) } : {}),
      startDate: String(input.startDate || now.slice(0, 10)).slice(0, 10),
      endDate: String(input.endDate || computeNextDueDate(now.slice(0, 10), 12)).slice(0, 10),
      slaResponseHours: Math.max(0, Number(input.slaResponseHours) || 0),
      slaResolutionHours: Math.max(0, Number(input.slaResolutionHours) || 0),
      ...(Number.isFinite(Number(input.annualCost)) && Number(input.annualCost) > 0
        ? { annualCost: Number(input.annualCost) }
        : {}),
      coveredMachineCodes: Array.isArray(input.coveredMachineCodes)
        ? input.coveredMachineCodes.map((c) => String(c).trim()).filter(Boolean)
        : [],
      isActive: true,
      ...(input.notes ? { notes: String(input.notes).trim().slice(0, 800) } : {}),
      createdBy: actor.actorName || 'Administrateur',
      createdAt: now,
      updatedAt: now,
    };

    const next = [record, ...(get().supplierContracts || [])];
    ComplianceGovernanceRepo.saveSupplierContracts(next);
    set({ supplierContracts: next });
    get().appendAuditEvent({
      actionType: 'SUPPLIER_CONTRACT_CREATED',
      entityType: 'SUPPLIER_CONTRACT',
      entityId: record.id,
      before: null,
      after: {
        supplierName: record.supplierName,
        contractType: record.contractType,
        endDate: record.endDate,
        slaResponseHours: record.slaResponseHours,
        slaResolutionHours: record.slaResolutionHours,
      },
    });
    return record;
  },

  handleToggleSupplierContractActive: (contractId: string): ISupplierContract | null => {
    const current = get().supplierContracts || [];
    const target = current.find((c) => c.id === contractId);
    if (!target) return null;
    const updated: ISupplierContract = {
      ...target,
      isActive: !target.isActive,
      updatedAt: new Date().toISOString(),
    };
    const next = current.map((c) => (c.id === contractId ? updated : c));
    ComplianceGovernanceRepo.saveSupplierContracts(next);
    set({ supplierContracts: next });
    get().appendAuditEvent({
      actionType: 'SUPPLIER_CONTRACT_STATUS_CHANGED',
      entityType: 'SUPPLIER_CONTRACT',
      entityId: contractId,
      before: { isActive: target.isActive },
      after: { isActive: updated.isActive },
    });
    return updated;
  },

  handleDeleteSupplierContract: (contractId: string): boolean => {
    const current = get().supplierContracts || [];
    const target = current.find((c) => c.id === contractId);
    if (!target) return false;
    const next = current.filter((c) => c.id !== contractId);
    ComplianceGovernanceRepo.saveSupplierContracts(next);
    set({ supplierContracts: next });
    get().appendAuditEvent({
      actionType: 'SUPPLIER_CONTRACT_DELETED',
      entityType: 'SUPPLIER_CONTRACT',
      entityId: contractId,
      before: { supplierName: target.supplierName },
      after: null,
    });
    return true;
  },

  // ============================================================================
  // 3. Technician Safety Habilitations (Élec / CACES / SST / Hauteur / ATEX)
  // ============================================================================
  technicianHabilitations: ComplianceGovernanceRepo.getTechnicianHabilitations(),

  setTechnicianHabilitations: (updater: StateUpdater<ITechnicianHabilitation[]>) =>
    set((state) => {
      const next =
        typeof updater === 'function' ? updater(state.technicianHabilitations) : updater;
      const saved = ComplianceGovernanceRepo.saveTechnicianHabilitations(next);
      return { technicianHabilitations: saved };
    }),

  handleAddTechnicianHabilitation: (input: {
    technicianId: string;
    technicianName?: string;
    category: HabilitationCategory;
    code: string;
    label: string;
    organism?: string;
    issuedDate: string;
    expiryDate: string;
    certificateNumber?: string;
    notes?: string;
  }): ITechnicianHabilitation | null => {
    const techId = String(input.technicianId || '').trim();
    const cleanCode = String(input.code || '').trim();
    if (!techId || !cleanCode) return null;

    const actor = resolveActiveActorContext();
    const now = new Date().toISOString();
    const record: ITechnicianHabilitation = {
      id: safeId('HAB'),
      technicianId: techId,
      ...(input.technicianName ? { technicianName: String(input.technicianName).trim() } : {}),
      category: input.category || 'ELECTRIQUE',
      code: cleanCode.slice(0, 60),
      label: String(input.label || cleanCode).trim().slice(0, 140),
      ...(input.organism ? { organism: String(input.organism).trim().slice(0, 120) } : {}),
      issuedDate: String(input.issuedDate || now.slice(0, 10)).slice(0, 10),
      expiryDate: String(input.expiryDate || computeNextDueDate(now.slice(0, 10), 36)).slice(0, 10),
      ...(input.certificateNumber
        ? { certificateNumber: String(input.certificateNumber).trim().slice(0, 80) }
        : {}),
      ...(input.notes ? { notes: String(input.notes).trim().slice(0, 400) } : {}),
      createdBy: actor.actorName || 'Administrateur',
      createdAt: now,
      updatedAt: now,
    };

    const next = [record, ...(get().technicianHabilitations || [])];
    ComplianceGovernanceRepo.saveTechnicianHabilitations(next);
    set({ technicianHabilitations: next });
    get().appendAuditEvent({
      actionType: 'TECHNICIAN_HABILITATION_CREATED',
      entityType: 'TECHNICIAN_HABILITATION',
      entityId: record.id,
      before: null,
      after: {
        technicianId: record.technicianId,
        category: record.category,
        code: record.code,
        expiryDate: record.expiryDate,
      },
    });
    return record;
  },

  handleDeleteTechnicianHabilitation: (habilitationId: string): boolean => {
    const current = get().technicianHabilitations || [];
    const target = current.find((h) => h.id === habilitationId);
    if (!target) return false;
    const next = current.filter((h) => h.id !== habilitationId);
    ComplianceGovernanceRepo.saveTechnicianHabilitations(next);
    set({ technicianHabilitations: next });
    get().appendAuditEvent({
      actionType: 'TECHNICIAN_HABILITATION_DELETED',
      entityType: 'TECHNICIAN_HABILITATION',
      entityId: habilitationId,
      before: { technicianId: target.technicianId, code: target.code },
      after: null,
    });
    return true;
  },

  // ============================================================================
  // 4. Machine Warranty Metadata Update (Persisted directly to Machines SSOT)
  // ============================================================================
  handleUpdateMachineWarranty: (
    machineCode: string,
    payload: {
      date_fin_garantie?: string | null;
      fournisseur_garantie?: string | null;
      duree_garantie_mois?: number | null;
    }
  ): boolean => {
    const cleanCode = String(machineCode || '').trim();
    if (!cleanCode) return false;
    const currentMachines = get().machines || [];
    const target = currentMachines.find(
      (m) =>
        String(m.id_machine_registered || m.id_machine || m.code || '').trim() === cleanCode
    );
    if (!target) return false;

    const beforeWarranty = {
      date_fin_garantie: target.date_fin_garantie || null,
      fournisseur_garantie: target.fournisseur_garantie || null,
      duree_garantie_mois: target.duree_garantie_mois || null,
    };

    const nextDate = payload.date_fin_garantie ? String(payload.date_fin_garantie).trim().slice(0, 10) : undefined;
    const nextSupplier = payload.fournisseur_garantie
      ? String(payload.fournisseur_garantie).trim().slice(0, 120)
      : undefined;
    const nextMonths =
      payload.duree_garantie_mois && Number(payload.duree_garantie_mois) > 0
        ? Math.round(Number(payload.duree_garantie_mois))
        : undefined;

    get().setMachines((prev) =>
      prev.map((m) => {
        const code = String(m.id_machine_registered || m.id_machine || m.code || '').trim();
        if (code !== cleanCode) return m;
        return {
          ...m,
          date_fin_garantie: nextDate,
          fournisseur_garantie: nextSupplier,
          duree_garantie_mois: nextMonths,
        };
      })
    );

    get().appendAuditEvent({
      actionType: 'MACHINE_WARRANTY_UPDATED',
      entityType: 'MACHINE',
      entityId: cleanCode,
      before: beforeWarranty,
      after: {
        date_fin_garantie: nextDate || null,
        fournisseur_garantie: nextSupplier || null,
        duree_garantie_mois: nextMonths || null,
      },
    });
    return true;
  },
});
