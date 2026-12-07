export type RecordType = 'corrective' | 'preventive' | 'note';

export type RecordStatus =
  | 'Opérationnel'
  | 'Sous surveillance'
  | 'En attente pièce'
  | 'Attente atelier interne'
  | 'Réparation externe'
  | 'Référence Technique';

export type HoldReasonCode = 'HOLD-PDR' | 'HOLD-INT-WS' | 'HOLD-EXT-SUB';

export type SubOrderStatus =
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'QC_PENDING'
  | 'CLOSED_OK'
  | 'REJECTED';

export type WorkshopOperationType =
  | 'TOURNAGE'
  | 'FRAISAGE'
  | 'SOUDURE'
  | 'MECANIQUE_GENERALE'
  | 'FABRICATION'
  | 'REPARATION';

export interface InterventionSubOrder {
  id: string;
  code: string; // PR-2026-001 | BR-2026-001 | SORT-EXT-2026-001
  holdReasonCode: HoldReasonCode;
  status: SubOrderStatus;
  title: string;
  delayDuration?: string; // Ex: '65h 00min' (MLD / Workshop / External delay — separated from MTTR)
  sparePartSku?: string; // HOLD-PDR
  quantity?: number;
  priorityClass?: CriticalityClass;
  workshopOperation?: WorkshopOperationType; // HOLD-INT-WS
  isFabrication?: boolean; // true = Fabrication, false = Réparation
  dimensionsOrSpec?: string;
  assetSerialNumber?: string; // HOLD-EXT-SUB (ISO 55000)
  vendorName?: string;
  gatePassDate?: string; // YYYY-MM-DD
  returnDate?: string; // YYYY-MM-DD
  qcInspectionNotes?: string; // Essai à vide / Isolement MΩ
  qcPassed?: boolean;
  costAmount?: number;
  replacementValue?: number;
  notes?: string;
}

export type AuditActionType =
  | 'RECORD_CREATED'
  | 'RECORD_UPDATED'
  | 'RECORD_APPROVED'
  | 'RECORD_NEW_REVISION'
  | 'RECORD_DELETED'
  | 'MACHINE_CREATED'
  | 'MACHINE_UPDATED'
  | 'MACHINE_DELETED'
  | 'LOTO_SAFETY_UPDATED'
  | 'BACKUP_IMPORTED'
  | 'ZONE_CREATED'
  | 'ZONE_UPDATED'
  | 'ZONE_DELETED'
  | 'DOCUMENT_ADDED'
  | 'DOCUMENT_DELETED'
  | 'PROFILE_UPDATED'
  | 'PEER_SYNC_IMPORTED'
  | 'EXCEL_IMPORTED'
  | 'STOCK_MOVED'
  | 'BASE_EMPTIED'
  | 'NEXUS_BRIDGE_SYNCED';

export interface LotoVerification {
  required?: boolean;
  energyIsolated: boolean; // Coupure des sources d'énergie (380V AC / 48V DC / Hydraulique)
  padlocked?: boolean; // Pose cadenas personnel nominatif & pancarte LOTO
  padlockApplied?: boolean;
  vatZeroChecked?: boolean; // Vérification d'Absence de Tension (VAT 0.0V) / Purge 0 bar
  vatZeroVerified?: boolean;
  lockCode?: string;
  verifiedBy?: string;
  verifiedAt?: string;
}

export type StockMovementKind =
  | 'ENTREE'
  | 'SORTIE'
  | 'AJUSTEMENT'
  | 'SORTIE_OT'
  | 'SORTIE_PM'
  | 'ENTREE_MAGASIN'
  | 'RCA_CONSUME'
  | 'PM_CONSUME'
  | 'MANUAL_ADJUST';

export interface StockMovementEntry {
  id: string;
  sku: string;
  kind: StockMovementKind;
  delta?: number;
  deltaQty?: number;
  previousQty?: number;
  nextQty?: number;
  qtyAfter?: number;
  targetCode?: string; // e.g. GMAO-RPT-2026-001 or PM-MTR-MON-01 or MANUAL
  reason?: string;
  recordRef?: string;
  machineCode?: string;
  actor: string;
  timestamp: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string; // ISO-8601
  actor: string;
  action: AuditActionType;
  targetCode: string; // e.g., ELV-06 or GMAO-RPT-2026-001
  summary: string;
}

export type MachineSubSystemCode = 'SYS-CTRL' | 'SYS-PWR' | 'SYS-MECH';

export type CriticalityClass = 'A' | 'B' | 'C';

export type IsoPmActivityCode = 'INS' | 'MON' | 'LUB' | 'CLN' | 'ADJ' | 'RPL';

export type PmStrategyType = 'SYSTEMATIC' | 'CBM';

export type MachineConditionType = 'SHUTDOWN' | 'RUNNING';

export type SparePartDomainPrefix = '10' | '20' | '30'; // 10=Mécanique, 20=Électrique/Auto, 30=Hydraulique/Pneumatique

export interface SparePartCatalogueItem {
  sku: string; // e.g. '20-01-0001' or '10-02-0014'
  domainPrefix: SparePartDomainPrefix;
  groupNoun: string; // Layer 1 (Noun): e.g. 'ROULEMENT', 'COURROIE', 'FUSIBLE'
  typeModifier: string; // Layer 2 (Modifier): e.g. 'A BILLES', 'TRAPEZOIDALE', 'DC FORME U'
  designationSpecs: string; // Layer 3 (Specs): e.g. '6205-2RS (25x52x15mm)', 'PROFIL A - L:940mm (A37)'
  oemStandard: string; // Layer 4 (OEM/DIN): e.g. 'SKF 6205-2RS1', 'DIN 43560'
  shortDescription: string; // Canonical generated eCl@ss description
  warehouseBin: string; // e.g. 'Zone 20 - Rack 01 - Bin 0001'
  stockQty: number;
  reorderPoint: number;
  criticality: CriticalityClass;
  linkedMachineTags: string[]; // Functional location tags using this SKU
  rev?: number;
}

export interface MachineBomNode {
  id: string;
  tag: string; // IEC 81346 Functional Location Tag, e.g., 'PRM11-PWR-M01'
  machineId: string;
  subSystem: MachineSubSystemCode;
  templateId?: string; // e.g., 'TPL-MTR-3PH'
  name: string; // e.g., 'Moteur principal entraînement volant 380V'
  category: string; // e.g., 'Moteur Électrique', 'Chargeur 48V', 'Vérin Hydraulique'
  criticality: CriticalityClass;
  nameplateSpecs: Record<string, string>; // e.g., { 'Puissance': '5.5 kW', 'Tension': '380V AC', 'In': '11.5 A' }
  subUnits: string[]; // Maintainable items inside this assembly
  linkedSparePartSkus: string[]; // Linked SKUs from SparePartCatalogueItem
  failureCount: number;
  cumulativeDowntimeMinutes: number;
  lastFailureDate?: string;
  source: 'TEMPLATE' | 'REVERSE_CM'; // Installed via template or discovered via Reverse Engineering CM
}

export interface MachinePmPlanItem {
  id: string;
  taskCode: string; // e.g., 'PM-MTR-MON-01'
  machineId: string;
  bomNodeTag: string; // Target Functional Location Tag, e.g., 'PRM11-PWR-M01'
  isoActivity: IsoPmActivityCode; // INS | MON | LUB | CLN | ADJ | RPL
  strategy: PmStrategyType; // SYSTEMATIC | CBM
  title: string;
  frequencyValue: number;
  frequencyUnit: 'DAYS' | 'HOURS' | 'CYCLES';
  machineCondition: MachineConditionType; // SHUTDOWN | RUNNING
  acceptanceCriteria: string; // e.g., 'Température < 70°C, I < 11.5 A, Isolement > 50 MΩ'
  linkedSparePartSku?: string;
  // Calendar & Meter-based PM Scheduling (EN 13306)
  nextDueDate?: string; // YYYY-MM-DD (Calendar scheduled date)
  lastExecutedDate?: string; // YYYY-MM-DD (Last 1-tap or report execution)
  lastExecutedMeter?: number; // Machine operatingHours/cycles at last replacement/check
  scheduledTime?: string; // Optional HH:mm slot (e.g. '08:00')
  standardProcedureSteps?: string[]; // Reusable standard checklist steps
}

export interface Machine {
  id: string;
  code: string;
  name: string;
  family: string;
  zone?: string;
  serialNumber?: string;
  manufacturer?: string;
  powerRating?: string;
  operatingHours?: number; // Live equipment meter (hours) for Meter-Based PM
  dailyOperatingHours?: number; // Average hours/day (default 8) to project calendar due dates
  lastMeterUpdatedAt?: string; // ISO timestamp
  bomNodes?: MachineBomNode[];
  pmPlans?: MachinePmPlanItem[];
  rev?: number; // Monotonic revision counter for conflict-safe LWW sync
  createdAt: string;
  updatedAt: string;
}

export interface PreventiveStandardProcedure {
  id: string;
  code: string;
  assemblyCategory: string; // e.g., 'Moteur Électrique', 'Hydraulique', 'Transmission'
  isoActivity: IsoPmActivityCode;
  strategy: PmStrategyType;
  title: string;
  defaultFrequencyValue: number;
  defaultFrequencyUnit: 'DAYS' | 'HOURS' | 'CYCLES';
  machineCondition: MachineConditionType;
  acceptanceCriteria: string;
  steps: string[];
  isCustom?: boolean;
}

export interface CorrectivePlaybookItem {
  id: string;
  code: string;
  title: string;
  failureModeCode: string;
  failureCauseCode: string;
  maintenanceActionCode: string;
  safetyLotoNote: string;
  standardSteps: string[];
  isCustom?: boolean;
}

export interface RcaRow {
  id: string;
  comp: string; // Question 1: Maintainable Item / Sub-unit label
  constat: string; // Question 2 & 3 narrative: Failure Mode + Root Cause observation
  impact: string; // Operational impact & Question 4 action summary
  // ISO 14224 Structured 4-Question Matrix Fields
  subSystem?: MachineSubSystemCode;
  bomNodeTag?: string; // Functional Location Tag (e.g. 'ELV06-PWR-CHR01')
  failureModeCode?: string; // ISO 14224 Failure Mode (e.g. 'SHC', 'ISO', 'ELP', 'VIB', 'OVH', 'FTS')
  failureCauseCode?: string; // ISO 14224 Failure Cause (e.g. 'WEA', 'MCH', 'LUB', 'OVL', 'MNT')
  maintenanceActionCode?: string; // ISO 14224 Action (e.g. 'RPL', 'REP', 'ADJ', 'CLN', 'LOTO')
  sparePartSku?: string; // Linked Spare Part SKU consumed/replaced
  sparePartQty?: number;
}

export interface CustomField {
  id: string;
  label: string;
  value: string;
}

export interface EngineeringRecord {
  id: string;
  refNumber: string;
  machineId: string;
  type: RecordType;
  date: string; // YYYY-MM-DD
  title: string;
  status: RecordStatus;
  downtime?: string; // Durée d'arrêt équipement (Asset Downtime)
  interventionDuration?: string; // Durée effective d'intervention technique (Work Duration)
  technician?: string;
  summary: string;
  rca: RcaRow[];
  actions: string;
  recommendations: string;
  safetyNote?: string;
  lotoVerification?: LotoVerification; // Mandatory 3-point LOTO Consignation gate before approval on hazardous interventions
  customFields: CustomField[];
  subOrders?: InterventionSubOrder[]; // EN 13306 / ISO 55000 Controlled Holds & Sub-Orders (PR / BR / SORT-EXT)
  revision?: number; // Default 1; incremented when creating a revision from an approved record
  rev?: number; // Monotonic sync revision counter
  isApproved?: boolean; // Read-only once approved; editing spawns a new Revision (Rev. N+1)
  approvedAt?: string; // ISO-8601 timestamp
  approvedBy?: string; // Approver / Engineer signature
  createdAt: string;
  updatedAt: string;
}

export interface LedgerBackupPayload {
  schemaVersion: '2.3' | '2.2' | '2.1' | '2.0';
  app: 'GMAO Field Ledger';
  exportedAt: string;
  machines: Machine[];
  records: EngineeringRecord[];
  spareParts?: SparePartCatalogueItem[];
  auditLogs?: AuditLogEntry[];
  stockMovements?: StockMovementEntry[];
  zones?: PlantZone[];
  techNotes?: TechKnowledgeNote[];
  workLogs?: WorkShiftLog[];
  profile?: TechnicianProfile;
}

export interface EncryptedBackupEnvelope {
  encrypted: true;
  schemaVersion: '2.2' | '2.1';
  app: 'GMAO Field Ledger';
  kdf: 'PBKDF2-SHA256';
  cipher: 'AES-256-GCM';
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  exportedAt: string;
}

export interface RecordFilterCriteria {
  machineId: string; // 'ALL' or machine.id
  family: string; // 'ALL' or machine.family
  type: 'ALL' | RecordType;
  status: 'ALL' | RecordStatus;
  month?: string; // 'ALL' or 'YYYY-MM'
  searchQuery: string;
}

export interface MonthlyRecordGroup {
  monthKey: string; // 'YYYY-MM'
  label: string; // e.g., 'Novembre 2026'
  records: EngineeringRecord[];
  correctiveCount: number;
  preventiveCount: number;
  noteCount: number;
  approvedCount: number;
}

export interface DashboardStatsSummary {
  totalRecords: number;
  totalMachines: number;
  correctiveCount: number;
  preventiveCount: number;
  noteCount: number;
  approvedCount: number;
  pendingApprovalCount: number;
  operationalMachinesCount: number;
  surveillanceCount: number;
  waitingPartsCount: number;
  totalDowntimeMinutes: number;
  totalWorkMinutes: number;
  totalDowntimeFormatted: string;
  totalWorkDurationFormatted: string;
  preventiveRatioPercent: number;
  monthlyBreakdown: Array<{
    monthKey: string;
    label: string;
    total: number;
    corrective: number;
    preventive: number;
    note: number;
  }>;
  machineActivity: Array<{
    machine: Machine;
    totalRecords: number;
    correctiveCount: number;
    preventiveCount: number;
    noteCount: number;
    lastDate: string | null;
    latestStatus: RecordStatus;
  }>;
  recentRecords: EngineeringRecord[];
}

export const EQUIPMENT_FAMILY_SUGGESTIONS: readonly string[] = [
  'Chariot Élévateur',
  'Riveteuse',
  'Poinçonneuse',
  'Presse Hydraulique',
  'Presse Mécanique',
  'Laser Fibre',
  'Compresseur',
  'Pont Roulant',
  'Groupe Hydraulique',
  'Automate / Armoire PLC',
] as const;

export const RECORD_STATUS_OPTIONS: readonly RecordStatus[] = [
  'Opérationnel',
  'Sous surveillance',
  'En attente pièce',
  'Attente atelier interne',
  'Réparation externe',
  'Référence Technique',
] as const;

// ============================================================================
// Plant Zones Registry (First-Class Factory Location Entity)
// ============================================================================

export type ZoneRiskLevel = 'STANDARD' | 'ELEVATED' | 'ATEX_CRITIQUE' | 'LOW' | 'MEDIUM' | 'HIGH' | 'ATEX';

export interface PlantZone {
  id: string;
  code: string; // e.g., 'Z-LOG-01', 'Z-HYD-02'
  name: string; // e.g., 'Zone Logistique & Quais'
  building: string; // e.g., 'Bâtiment A — Réception'
  floorOrBay: string; // e.g., 'Travée 1–4 · Quai Nord'
  riskLevel: ZoneRiskLevel;
  responsible: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// Technician Admin Profile, Shift Pointage & Local LAN Peer Sync Seeds
// ============================================================================

export type ShiftType =
  | 'MATIN_A'
  | 'APRES_MIDI_B'
  | 'NUIT_C'
  | 'JOUR_NORMAL'
  | 'ASTREINTE'
  | 'MATIN'
  | 'APRES_MIDI'
  | 'NUIT'
  | 'JOUR';

export interface TechnicianProfile {
  id: 'technician_profile';
  fullName: string;
  employeeId: string; // Matricule RH / GMAO (e.g., 'TECH-204')
  role: string; // e.g., 'Ingénieur Maintenance & Fiabilité'
  department: string; // e.g., 'Direction Technique & Maintenance'
  companyName: string; // e.g., 'Complexe Industriel Atlas — Unité Production'
  assignedZoneCode: string; // Linked PlantZone.code
  shiftLabel: string; // e.g., 'Équipe A (06h00 – 14h00)'
  standardDailyHours?: number; // Default 8h/day
  phoneExtension?: string;
  phone?: string;
  certifications: string[];
  deviceId: string; // Persistent local node UUID (Android-native LAN sync identity)
  deviceAlias: string; // e.g., 'Terminal Mobile Maintenance #01'
  updatedAt: string;
}

export interface WorkShiftLog {
  id: string;
  date: string; // YYYY-MM-DD
  shiftType: ShiftType;
  regularHours: number; // e.g., 8
  overtimeHours: number; // e.g., 2.5
  zoneCode: string;
  note?: string;
  createdAt: string;
}

export type LocalSyncTransportMode = 'OFFLINE_ONLY' | 'LAN_WIFI_HTTP' | 'LAN_FTP_LOCAL';

export interface TrustedPeerNode {
  id: string;
  deviceId: string;
  alias: string;
  technicianName: string;
  employeeId?: string;
  role: string;
  zoneCode?: string;
  ipAddress: string;
  localIp?: string;
  isSelf?: boolean;
  connectedAt?: string;
  lastSeenAt?: string;
  lastSeenIso?: string;
}

export interface ReceivedPeerInboxItem {
  packet: PeerSyncPacket;
  receivedAtIso: string;
  transport: 'websocket' | 'broadcast' | 'http' | 'file';
  serverSeq?: number;
  merged: boolean;
}

export interface LocalPeerSyncConfig {
  id: 'local_sync_config';
  mode: LocalSyncTransportMode;
  syncChannelCode: string; // Real workshop channel/room code for live WebSocket + HTTP sync
  syncChannelPin?: string; // Optional shared workshop PIN for channel access
  autoMergeIncomingPackets?: boolean;
  lanHostIp: string; // Optional direct LAN host IP metadata
  lanPort: number;
  ftpSubPath: string;
  autoSyncOnWifi: boolean;
  localHostIp?: string;
  port?: number;
  ftpRootPath?: string;
  autoBroadcastAlertsOnLan?: boolean;
  trustedPeers: TrustedPeerNode[];
  lastLocalSyncIso?: string;
  updatedAt?: string;
}

// ============================================================================
// Field Technician Knowledge Notes (Independent of Specific Machines)
// ============================================================================

export type TechNoteCategory =
  | 'ELECTRIQUE'
  | 'MECANIQUE'
  | 'HYDRAULIQUE'
  | 'AUTOMATISME'
  | 'SECURITE_LOTO'
  | 'METHODE';

export interface TechKnowledgeNote {
  id: string;
  title: string;
  category: TechNoteCategory;
  linkedMachineCode?: string;
  summary?: string;
  taskContext?: string;
  safetyWarning?: string;
  content: string;
  tags: string[];
  pinned: boolean;
  author?: string;
  authorName?: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// Machine PDF & Technical Documents (Stored as Real Blobs in IndexedDB v4)
// ============================================================================

export type MachineDocCategory =
  | 'SCHEMA_ELEC'
  | 'SCHEMA_HYD'
  | 'MANUEL_OEM'
  | 'PROCEDURE_LOTO'
  | 'FICHE_TECH'
  | 'CONSIGNE_SEC'
  | 'AUTRE'
  | 'SCHEMA_ELECTRIQUE'
  | 'SCHEMA_HYDRAULIQUE'
  | 'NOTICE_SECURITE'
  | 'CATALOGUE_PDR';

export interface MachineDocumentMeta {
  id: string;
  machineId: string;
  title: string;
  fileName: string;
  category: MachineDocCategory;
  mimeType: string;
  sizeBytes: number;
  pageCount?: number;
  extractedSnippet?: string;
  extractedTextSnippet?: string;
  uploadedBy: string;
  createdAt: string;
  uploadedAt?: string;
}

export interface MachineDocumentRecord extends MachineDocumentMeta {
  blob: Blob;
}

// ============================================================================
// Android Native / Local LAN Peer-to-Peer Share Packet (.gmao.peer.json)
// ============================================================================

export type PeerPacketKind =
  | 'SHIFT_HANDOFF'
  | 'MACHINE_DOSSIER'
  | 'TECH_ALERT'
  | 'KNOWLEDGE_NOTE'
  | 'ALERT_BROADCAST'
  | 'TECH_NOTE_SHARE'
  | 'FULL_DELTA_SYNC'
  | 'MACHINE'
  | 'RECORD_ALERT'
  | 'TECH_NOTE';

export interface PeerSyncPacket {
  schema: 'GMAO_LAN_PEER_V1';
  packetId: string;
  kind: PeerPacketKind;
  createdAt: string;
  senderDeviceId: string;
  senderDeviceAlias: string;
  senderName: string;
  senderEmployeeId: string;
  senderRole: string;
  targetZoneCode?: string;
  urgency?: 'INFO' | 'WARNING' | 'CRITICAL';
  title?: string;
  message?: string;
  machines?: Machine[];
  records?: EngineeringRecord[];
  spareParts?: SparePartCatalogueItem[];
  zones?: PlantZone[];
  techNotes?: TechKnowledgeNote[];
}


