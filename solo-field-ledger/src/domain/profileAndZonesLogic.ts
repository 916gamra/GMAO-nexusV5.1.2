import {
  EngineeringRecord,
  LocalPeerSyncConfig,
  Machine,
  PlantZone,
  TechKnowledgeNote,
  TechNoteCategory,
  TechnicianProfile,
  WorkShiftLog,
  ZoneRiskLevel,
} from './types';
import { createUniqueId, parseDurationToMinutes } from './ledgerLogic';

export const SEED_ZONES: PlantZone[] = [
  {
    id: 'zone_log_01',
    code: 'Z-LOG-01',
    name: 'Zone Logistique & Salle Charge 48V',
    building: 'Bâtiment A — Réception & Quais',
    floorOrBay: 'Quai Nord · Local Charge Ventilé',
    riskLevel: 'ATEX_CRITIQUE',
    responsible: 'M. Hassan — Resp. Logistique',
    description:
      'Chariots élévateurs électriques 48V, chargeurs traction et rampes BFS eau déminéralisée.',
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
  },
  {
    id: 'zone_hyd_02',
    code: 'Z-HYD-02',
    name: 'Atelier Presses & Rivetage Hydraulique',
    building: 'Hall B — Production Principale',
    floorOrBay: 'Travées 2 & 3 · Sol Industriel',
    riskLevel: 'ELEVATED',
    responsible: 'M. Rachid — Chef d’Atelier Hall B',
    description:
      'Presses mécaniques, riveteuses PRM-11, poinçonneuses POI-04 et centrales hydrauliques.',
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
  },
  {
    id: 'zone_util_03',
    code: 'Z-UTIL-03',
    name: 'Utilités, Air Comprimé & TGBT',
    building: 'Local Technique Sud',
    floorOrBay: 'Niveau 0 · Accès Habilités BR/BC',
    riskLevel: 'STANDARD',
    responsible: 'Service Maintenance & Énergie',
    description:
      'Compresseurs vis, sécheurs d’air, groupes froid et tableau général basse tension.',
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
  },
];

export function generatePersistentDeviceId(): string {
  if (
    typeof globalThis !== 'undefined' &&
    globalThis.crypto &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    const bytes = new Uint8Array(4);
    globalThis.crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 6)
      .toUpperCase();
    return `GMAO-DEV-${hex}`;
  }
  return `GMAO-DEV-${Date.now().toString(36).slice(-6).toUpperCase()}`;
}

export const DEFAULT_TECHNICIAN_PROFILE: TechnicianProfile = {
  id: 'technician_profile',
  fullName: 'Youssef — Ingénieur Maintenance',
  employeeId: 'TECH-204',
  role: 'Ingénieur Maintenance & Fiabilité',
  department: 'Direction Technique & Maintenance (GMAO)',
  companyName: 'Complexe Industriel Atlas — Unité Production',
  assignedZoneCode: 'Z-HYD-02',
  shiftLabel: 'Équipe A · Matin (06h00 – 14h00)',
  standardDailyHours: 8,
  phoneExtension: 'Poste 412 / DECT Maintenance',
  certifications: [
    'Habilitation BR / BC / B2V',
    'Consignation LOTO ISO 14118',
    'Diagnostic ISO 14224 & Hydraulique',
  ],
  deviceId: 'GMAO-NODE-A01',
  deviceAlias: 'Terminal Mobile Maintenance #01',
  updatedAt: '2026-11-11T08:00:00.000Z',
};

export const DEFAULT_LOCAL_SYNC_CONFIG: LocalPeerSyncConfig = {
  id: 'local_sync_config',
  mode: 'LAN_WIFI_HTTP',
  syncChannelCode: 'CIOB-ATELIER-01',
  syncChannelPin: '',
  autoMergeIncomingPackets: true,
  lanHostIp: 'nexus-gmao.local',
  lanPort: 3000,
  ftpSubPath: '/ws/peer-sync',
  autoSyncOnWifi: true,
  trustedPeers: [],
  updatedAt: '2026-11-11T08:00:00.000Z',
};

export const SEED_WORK_LOGS: WorkShiftLog[] = [
  {
    id: 'wlog_2026_11_08',
    date: '2026-11-08',
    shiftType: 'MATIN_A',
    regularHours: 8,
    overtimeHours: 1.5,
    zoneCode: 'Z-HYD-02',
    note: 'Inspection préventive poinçonneuse POI-04 + vérification capteur proximité.',
    createdAt: '2026-11-08T15:30:00.000Z',
  },
  {
    id: 'wlog_2026_11_09',
    date: '2026-11-09',
    shiftType: 'MATIN_A',
    regularHours: 8,
    overtimeHours: 1,
    zoneCode: 'Z-HYD-02',
    note: 'Étude rétrofit E-Stop POI-04 + ronde préventive Hall B.',
    createdAt: '2026-11-09T15:10:00.000Z',
  },
  {
    id: 'wlog_2026_11_10',
    date: '2026-11-10',
    shiftType: 'MATIN_A',
    regularHours: 8,
    overtimeHours: 2,
    zoneCode: 'Z-HYD-02',
    note: 'Consignation LOTO 380V PRM-11 & contrôle VAT isolement bâti.',
    createdAt: '2026-11-10T16:00:00.000Z',
  },
  {
    id: 'wlog_2026_11_11',
    date: '2026-11-11',
    shiftType: 'MATIN_A',
    regularHours: 8,
    overtimeHours: 1,
    zoneCode: 'Z-LOG-01',
    note: 'Diagnostic court-circuit chargeur 48V ELV-06 et équilibrage BFS.',
    createdAt: '2026-11-11T15:00:00.000Z',
  },
];

export const SEED_TECH_NOTES: TechKnowledgeNote[] = [
  {
    id: 'tnote_megger_500v',
    title: 'Procédure contrôle d’isolement moteur 400V (Mégohmmètre 500V DC)',
    category: 'SECURITE_LOTO',
    summary:
      'Seuils normatifs NF C 15-100 / IEEE 43 avant remise sous tension après défaut masse ou bobinage.',
    content:
      '1. Consigner (LOTO) et vérifier VAT = 0.0 V entre phases et terre.\n2. Déconnecter impérativement variateur (VFD) ou démarreur électronique avant injection 500V DC.\n3. Mesurer U1-PE, V1-PE, W1-PE pendant 60 s :\n   • > 100 MΩ : Excellent\n   • 10 à 100 MΩ : Acceptable — surveiller humidité\n   • < 2 MΩ : CRITIQUE — étuvage ou rebobinage externe requis.\n4. Décharger les enroulements à la terre après essai.',
    tags: ['ISOLEMENT', 'MEGGER', '400V', 'LOTO', 'MOTEUR'],
    pinned: true,
    author: 'Youssef — Ingénieur Maintenance (TECH-204)',
    createdAt: '2026-11-05T09:00:00.000Z',
    updatedAt: '2026-11-05T09:00:00.000Z',
  },
  {
    id: 'tnote_hyd_cavitation',
    title: 'Diagnostic rapide cavitation pompe hydraulique & contrôle huile ISO VG 46',
    category: 'HYDRAULIQUE',
    summary:
      'Identifier bruits métalliques, émulsion réservoir et colmatage crépine aspiration.',
    content:
      '• Symptômes : bruit crépitant aigu, chute de pression en charge, mousse blanche dans le regard.\n• Contrôles terrain :\n  1. Température bain huile (nominale 40–55 °C, alarme > 65 °C).\n  2. Étanchéité raccord aspiration (prise d’air sans fuite visible !).\n  3. Indicateur colmatage filtre retour 10 µm (ΔP < 1.2 bar).\n  4. Niveau réservoir à vérins rentrés.',
    tags: ['HYDRAULIQUE', 'CAVITATION', 'POMPE', 'FILTRE', 'VG46'],
    pinned: false,
    author: 'Youssef — Ingénieur Maintenance (TECH-204)',
    createdAt: '2026-11-08T11:30:00.000Z',
    updatedAt: '2026-11-08T11:30:00.000Z',
  },
  {
    id: 'tnote_vfd_faults',
    title: 'Mémo codes défauts fréquents Variateurs (OCF / OVF / OHF / SCF)',
    category: 'AUTOMATISME',
    summary:
      'Grille de levée de doute immédiate sur défauts variateurs industriels ATV / Siemens.',
    content:
      '• OCF (Surintensité) : vérifier blocage mécanique, rampe d’accélération trop courte ou courant nominal In.\n• OVF (Surtension bus DC) : décélération charge inertielle trop rapide → augmenter rampe DEC ou vérifier résistance freinage.\n• SCF (Court-circuit moteur/terre) : débrancher câble moteur côté sortie U/V/W et tester isolement câble + moteur.\n• OHF (Surchauffe variateur) : nettoyer filtre ventilateur armoire et vérifier T° ambiante < 45 °C.',
    tags: ['VARIATEUR', 'VFD', 'OCF', 'SCF', 'AUTOMATISME'],
    pinned: false,
    author: 'Youssef — Ingénieur Maintenance (TECH-204)',
    createdAt: '2026-11-10T16:15:00.000Z',
    updatedAt: '2026-11-10T16:15:00.000Z',
  },
];

export const ZONE_RISK_META: Record<
  ZoneRiskLevel,
  { label: string; badgeClass: string }
> = {
  STANDARD: {
    label: 'Risque Standard',
    badgeClass: 'bg-emerald-50 text-[#047857] border-emerald-200',
  },
  ELEVATED: {
    label: 'Vigilance Élevée',
    badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200',
  },
  ATEX_CRITIQUE: {
    label: 'Zone ATEX / Critique',
    badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200',
  },
  LOW: {
    label: 'Risque Standard',
    badgeClass: 'bg-emerald-50 text-[#047857] border-emerald-200',
  },
  MEDIUM: {
    label: 'Risque Modéré',
    badgeClass: 'bg-sky-50 text-[#0369A1] border-sky-200',
  },
  HIGH: {
    label: 'Haute Vigilance',
    badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200',
  },
  ATEX: {
    label: 'Zone ATEX / Critique',
    badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200',
  },
};

export const TECH_NOTE_CATEGORY_META: Record<
  TechNoteCategory,
  { label: string; short: string; badgeClass: string }
> = {
  ELECTRIQUE: {
    label: 'Électrique',
    short: 'Élec',
    badgeClass: 'bg-sky-50 text-[#0369A1] border-sky-200',
  },
  MECANIQUE: {
    label: 'Mécanique',
    short: 'Méca',
    badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200',
  },
  HYDRAULIQUE: {
    label: 'Hydraulique',
    short: 'Hydro',
    badgeClass: 'bg-cyan-50 text-[#0E7490] border-cyan-200',
  },
  AUTOMATISME: {
    label: 'Automatisme / VFD',
    short: 'Auto',
    badgeClass: 'bg-indigo-50 text-[#4338CA] border-indigo-200',
  },
  SECURITE_LOTO: {
    label: 'Sécurité / LOTO',
    short: 'LOTO',
    badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200',
  },
  METHODE: {
    label: 'Méthode & Outils',
    short: 'Méthode',
    badgeClass: 'bg-emerald-50 text-[#047857] border-emerald-200',
  },
};

export function formatTechnicianSignature(profile?: TechnicianProfile | null): string {
  if (!profile) return 'Youssef — Ingénieur Maintenance (TECH-204)';
  const name = profile.fullName.trim() || 'Technicien Maintenance';
  const empId = profile.employeeId.trim();
  return empId ? `${name} (${empId})` : name;
}

export function normalizeZoneCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 20);
}

export interface ZoneFormInput {
  code: string;
  name: string;
  building: string;
  floorOrBay?: string;
  riskLevel?: ZoneRiskLevel;
  responsible?: string;
  description?: string;
}

export function validateZoneInput(
  input: ZoneFormInput,
  existingZones: ReadonlyArray<PlantZone>,
  editingId: string | null = null
): { valid: true; normalizedCode: string } | { valid: false; error: string } {
  const normalizedCode = normalizeZoneCode(input.code);
  if (!normalizedCode) {
    return { valid: false, error: 'Le code Zone est obligatoire (ex: Z-HYD-02).' };
  }
  if (!input.name.trim()) {
    return { valid: false, error: 'Le libellé de la Zone est obligatoire.' };
  }
  if (!input.building.trim()) {
    return { valid: false, error: 'Le bâtiment / hall est obligatoire.' };
  }
  const duplicate = existingZones.find(
    (z) => z.code.toUpperCase() === normalizedCode && z.id !== editingId
  );
  if (duplicate) {
    return { valid: false, error: `Une zone avec le code ${normalizedCode} existe déjà.` };
  }
  return { valid: true, normalizedCode };
}

export function buildPlantZone(
  codeOrParams:
    | string
    | {
        id?: string;
        code: string;
        name: string;
        building: string;
        floorOrBay?: string;
        riskLevel: ZoneRiskLevel;
        responsible?: string;
        description?: string;
        existing?: PlantZone;
      },
  input?: ZoneFormInput,
  existing?: PlantZone
): PlantZone {
  const now = new Date().toISOString();
  if (typeof codeOrParams === 'string') {
    const src = input!;
    return {
      id: existing?.id || createUniqueId('zone'),
      code: normalizeZoneCode(codeOrParams),
      name: src.name.trim(),
      building: src.building.trim(),
      floorOrBay: (src.floorOrBay || 'Rez-de-chaussée').trim(),
      riskLevel: src.riskLevel || 'STANDARD',
      responsible: (src.responsible || 'Resp. Zone').trim(),
      description: src.description?.trim() || undefined,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
  }

  return {
    id: codeOrParams.id || codeOrParams.existing?.id || createUniqueId('zone'),
    code: normalizeZoneCode(codeOrParams.code),
    name: codeOrParams.name.trim(),
    building: codeOrParams.building.trim(),
    floorOrBay: (codeOrParams.floorOrBay || 'Rez-de-chaussée').trim(),
    riskLevel: codeOrParams.riskLevel,
    responsible: (codeOrParams.responsible || 'Resp. Zone').trim(),
    description: codeOrParams.description?.trim() || undefined,
    createdAt: codeOrParams.existing?.createdAt || now,
    updatedAt: now,
  };
}

/**
 * Counts how many machines belong to a given PlantZone (by code or zone name match).
 */
export function countMachinesInZone(
  zone: PlantZone,
  machines: ReadonlyArray<Machine>
): number {
  const codeUpper = zone.code.toUpperCase();
  const nameLower = zone.name.toLowerCase();
  return machines.filter((m) => {
    const mz = (m.zone || '').trim();
    const mName = (m.name || '').toLowerCase();
    if (!mz && !mName) return false;
    const mzUpper = mz.toUpperCase();
    const mzLower = mz.toLowerCase();
    return (
      mzUpper === codeUpper ||
      mzUpper.includes(codeUpper) ||
      mzLower === nameLower ||
      mzLower.includes(nameLower.slice(0, 10)) ||
      (codeUpper === 'Z-HYD-02' &&
        (mzLower.includes('rivet') ||
          mzLower.includes('poinçon') ||
          mzLower.includes('atelier') ||
          mzLower.includes('hall b') ||
          mName.includes('rivet') ||
          mName.includes('poinçon'))) ||
      (codeUpper === 'Z-LOG-01' &&
        (mzLower.includes('logist') || mName.includes('chariot') || mName.includes('elv')))
    );
  }).length;
}

export interface WorkHoursSummary {
  totalDaysWorked: number;
  currentMonthDays: number;
  currentMonthDaysWorked: number;
  totalRegularHours: number;
  totalOvertimeHours: number;
  totalHours: number;
  totalCombinedHours: number;
  currentMonthRegularHours: number;
  currentMonthOvertimeHours: number;
  gmaoInterventionHours: number;
  gmaoFieldInterventionHours: number;
  loggedInterventionHours: number;
}

export function computeWorkHoursSummary(
  workLogs: ReadonlyArray<WorkShiftLog>,
  records: ReadonlyArray<EngineeringRecord>,
  profileOrMonth?: TechnicianProfile | string,
  optionalMonthKey?: string
): WorkHoursSummary {
  const referenceMonthKey =
    typeof profileOrMonth === 'string'
      ? profileOrMonth
      : optionalMonthKey || new Date().toISOString().slice(0, 7);

  const uniqueDatesAll = new Set<string>();
  const uniqueDatesMonth = new Set<string>();
  let totalRegular = 0;
  let totalOvertime = 0;
  let monthRegular = 0;
  let monthOvertime = 0;

  for (const log of workLogs) {
    const reg = Math.max(0, Number.isFinite(log.regularHours) ? log.regularHours : 0);
    const ot = Math.max(0, Number.isFinite(log.overtimeHours) ? log.overtimeHours : 0);
    if (reg > 0 || ot > 0) {
      uniqueDatesAll.add(log.date);
      if (log.date.startsWith(referenceMonthKey)) {
        uniqueDatesMonth.add(log.date);
        monthRegular += reg;
        monthOvertime += ot;
      }
    }
    totalRegular += reg;
    totalOvertime += ot;
  }

  let fieldMinutes = 0;
  for (const r of records) {
    fieldMinutes += parseDurationToMinutes(r.interventionDuration);
  }

  const round1 = (n: number) => Math.round(n * 10) / 10;
  const fieldHours = round1(fieldMinutes / 60);
  const combined = round1(totalRegular + totalOvertime);

  return {
    totalDaysWorked: uniqueDatesAll.size,
    currentMonthDays: uniqueDatesMonth.size,
    currentMonthDaysWorked: uniqueDatesMonth.size,
    totalRegularHours: round1(totalRegular),
    totalOvertimeHours: round1(totalOvertime),
    totalHours: combined,
    totalCombinedHours: combined,
    currentMonthRegularHours: round1(monthRegular),
    currentMonthOvertimeHours: round1(monthOvertime),
    gmaoInterventionHours: fieldHours,
    gmaoFieldInterventionHours: fieldHours,
    loggedInterventionHours: fieldHours,
  };
}

const KNOWN_TECH_CATEGORIES = new Set<string>([
  'ALL',
  'ELECTRIQUE',
  'MECANIQUE',
  'HYDRAULIQUE',
  'AUTOMATISME',
  'SECURITE_LOTO',
  'METHODE',
]);

export function filterTechKnowledgeNotes(
  notes: ReadonlyArray<TechKnowledgeNote>,
  categoryOrSearch: string,
  searchOrCategory: string
): TechKnowledgeNote[] {
  const isFirstCategory = KNOWN_TECH_CATEGORIES.has(categoryOrSearch);
  const category = (isFirstCategory ? categoryOrSearch : searchOrCategory) as
    | 'ALL'
    | TechNoteCategory;
  const searchQuery = isFirstCategory ? searchOrCategory : categoryOrSearch;

  const q = (searchQuery || '').trim().toLowerCase();
  const filtered = notes.filter((n) => {
    if (category && category !== 'ALL' && n.category !== category) return false;
    if (!q) return true;
    const hay = `${n.title} ${n.summary || ''} ${n.taskContext || ''} ${n.content} ${n.tags.join(' ')} ${n.author || n.authorName || ''}`.toLowerCase();
    return hay.includes(q);
  });
  return [...filtered].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) {
      return a.pinned ? -1 : 1;
    }
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}
