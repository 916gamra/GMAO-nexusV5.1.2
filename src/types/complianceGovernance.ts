/**
 * Batch 2 — Industrial Compliance & Advanced Governance Types (`COMPLIANCE-GOV-B2`)
 * Covers:
 *  1. Regulatory Controls Registry (VGP, Q18, Étalonnage, Pression, ATEX) + Reservations (Réserves)
 *  2. Suppliers & Maintenance SLA Contracts
 *  3. Technician Safety Qualifications (Habilitations Électriques, CACES, SST, Hauteur, ATEX)
 */

export type RegulatoryControlType =
  | 'VGP_LEVAGE'
  | 'Q18_THERMOGRAPHIE'
  | 'ELECTRIQUE_REGLEMENTAIRE'
  | 'ETALONNAGE_METROLOGIE'
  | 'APPAREIL_PRESSION'
  | 'INCENDIE_ATEX'
  | 'ENVIRONNEMENT_REJETS'
  | 'AUTRE';

export type RegulatoryControlResult =
  | 'CONFORME'
  | 'CONFORME_AVEC_RESERVES'
  | 'NON_CONFORME'
  | 'EN_ATTENTE';

export type RegulatoryComputedStatus =
  | 'CONFORME'
  | 'A_RENOUVELER'
  | 'EXPIRE'
  | 'RESERVE_OUVERTE';

export type RegulatoryReserveSeverity = 'CRITIQUE' | 'MAJEURE' | 'MINEURE';

export type RegulatoryReserveStatus = 'OUVERTE' | 'LEVEE';

export interface IRegulatoryReserve {
  id: string;
  description: string;
  severity: RegulatoryReserveSeverity;
  status: RegulatoryReserveStatus;
  createdAt: string;
  dueDate?: string;
  linkedDiRef?: string;
  liftedAt?: string;
  liftedBy?: string;
  liftNote?: string;
}

export interface IRegulatoryControl {
  id: string;
  title: string;
  controlType: RegulatoryControlType;
  machineCode: string;
  machineName?: string;
  zoneId?: string;
  organism: string;
  certificateNumber?: string;
  periodicityMonths: number;
  lastControlDate: string; // YYYY-MM-DD
  nextDueDate: string; // YYYY-MM-DD
  result: RegulatoryControlResult;
  reserves: IRegulatoryReserve[];
  cost?: number;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type SupplierCategory =
  | 'SOUS_TRAITANT'
  | 'CONSTRUCTEUR_OEM'
  | 'FOURNISSEUR_PDR'
  | 'ORGANISME_CONTROLE'
  | 'ATELIER_EXTERNE';

export type ContractType =
  | 'FULL_SERVICE'
  | 'PREVENTIF_CONSTRUCTEUR'
  | 'ASTREINTE_SLA'
  | 'APPRO_PDR'
  | 'CONTROLE_REGLEMENTAIRE'
  | 'PONCTUEL';

export type SupplierContractComputedStatus =
  | 'ACTIF'
  | 'A_RENOUVELER'
  | 'EXPIRE'
  | 'INACTIF';

export interface ISupplierContract {
  id: string;
  supplierName: string;
  category: SupplierCategory;
  contractType: ContractType;
  contractNumber?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  slaResponseHours: number;
  slaResolutionHours: number;
  annualCost?: number;
  coveredMachineCodes: string[];
  isActive: boolean;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type HabilitationCategory =
  | 'ELECTRIQUE'
  | 'CACES'
  | 'SST'
  | 'HAUTEUR'
  | 'ATEX'
  | 'SOUDAGE'
  | 'AUTRE';

export type HabilitationComputedStatus = 'VALIDE' | 'A_RENOUVELER' | 'EXPIRE';

export interface ITechnicianHabilitation {
  id: string;
  technicianId: string;
  technicianName?: string;
  category: HabilitationCategory;
  code: string; // e.g., 'B2V / BR', 'CACES R489 Cat 3', 'SST'
  label: string;
  organism?: string;
  issuedDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  certificateNumber?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type MachineWarrantyStatus =
  | 'ACTIVE'
  | 'EXPIRING_SOON'
  | 'EXPIRED'
  | 'UNTRACKED';
