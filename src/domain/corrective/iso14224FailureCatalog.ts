/**
 * ISO 14224 4-Axis Failure Coding Taxonomy & Self-Learning FMEA Engine
 * Pure Domain Module — zero React, zero browser storage, zero side-effects.
 *
 * Taxonomy:
 *   Axis 0 (optional, IEC 81346): Subsystem (SYS-CTRL, SYS-PWR, SYS-MECH, SYS-UTIL)
 *   Axis 1 (ISO 14224): Failure Mode  (e.g. OVH, VIB, LEK, FTS, ELI, ERR...)
 *   Axis 2 (ISO 14224): Failure Cause (e.g. WEA, LUB, OVL, MIS, LOO, ELE...)
 *   Axis 3 (ISO 14224): Maint. Action (e.g. RPL, REP, ADJ, CLN, LUB, RST...)
 */

export type Iso14224SubsystemCode = 'SYS-CTRL' | 'SYS-PWR' | 'SYS-MECH' | 'SYS-UTIL';

export type Iso14224CodeCategory = 'mode' | 'cause' | 'action';

export type Iso14224FmeaProfileCode =
  | 'MOTOR_ELECTRIC'
  | 'HYDRAULIC_PUMP'
  | 'PNEUMATIC'
  | 'MECHANICAL_ROTATING'
  | 'AUTOMATION_CTRL'
  | 'ELECTRICAL_GENERAL'
  | 'GENERIC';

export interface Iso14224SubsystemDefinition {
  code: Iso14224SubsystemCode;
  label: string;
  shortLabel: string;
  description: string;
}

export interface Iso14224CodeEntry {
  code: string;
  label: string;
  description?: string;
  isCustom?: boolean;
  profiles?: Iso14224FmeaProfileCode[];
  created_at?: string;
  created_by?: string;
}

export interface Iso14224CustomCodesStore {
  modes: Iso14224CodeEntry[];
  causes: Iso14224CodeEntry[];
  actions: Iso14224CodeEntry[];
}

export interface Iso14224ComponentContext {
  componentName?: string | null;
  templateLabel?: string | null;
  templateType?: string | null;
  templateFmeaProfile?: string | null;
  familyLabel?: string | null;
  groupLabel?: string | null;
  technicalDomain?: string | null;
  typePanne?: string | null;
}

export interface Iso14224FmeaProfileInfo {
  code: Iso14224FmeaProfileCode;
  label: string;
  defaultSubsystem: Iso14224SubsystemCode;
}

export interface Iso14224CascadingSuggestion {
  suggested: Iso14224CodeEntry[];
  other: Iso14224CodeEntry[];
  all: Iso14224CodeEntry[];
}

export interface CreateCustomIsoCodeInput {
  category: Iso14224CodeCategory;
  code: string;
  label: string;
  description?: string;
  profiles?: Iso14224FmeaProfileCode[];
  actorRole?: string | null;
  actorName?: string | null;
}

export type CreateCustomIsoCodeResult =
  | {
      ok: true;
      entry: Iso14224CodeEntry;
      nextStore: Iso14224CustomCodesStore;
    }
  | {
      ok: false;
      error: string;
    };

export const EMPTY_ISO14224_CUSTOM_CODES: Iso14224CustomCodesStore = Object.freeze({
  modes: [],
  causes: [],
  actions: [],
});

export const ISO14224_SUBSYSTEMS: readonly Iso14224SubsystemDefinition[] = Object.freeze([
  {
    code: 'SYS-CTRL',
    label: 'SYS-CTRL — Commande & Automatisme',
    shortLabel: 'Commande / PLC',
    description: 'Automates, capteurs, HMI, variateurs, relais et boucles de régulation.',
  },
  {
    code: 'SYS-PWR',
    label: 'SYS-PWR — Puissance & Énergie',
    shortLabel: 'Puissance / Énergie',
    description: 'Moteurs électriques, armoires puissance, pompes principales et entraînements.',
  },
  {
    code: 'SYS-MECH',
    label: 'SYS-MECH — Mécanique & Transmission',
    shortLabel: 'Mécanique / Organes',
    description: 'Roulements, arbres, réducteurs, courroies, accouplements et châssis.',
  },
  {
    code: 'SYS-UTIL',
    label: 'SYS-UTIL — Utilités & Fluides',
    shortLabel: 'Utilités / Fluides',
    description: 'Hydraulique, air comprimé, lubrification centralisée et refroidissement.',
  },
]);

export const ISO14224_PROFILES: Record<Iso14224FmeaProfileCode, Iso14224FmeaProfileInfo> =
  Object.freeze({
    MOTOR_ELECTRIC: {
      code: 'MOTOR_ELECTRIC',
      label: 'Moteur électrique',
      defaultSubsystem: 'SYS-PWR',
    },
    HYDRAULIC_PUMP: {
      code: 'HYDRAULIC_PUMP',
      label: 'Hydraulique / Pompe',
      defaultSubsystem: 'SYS-UTIL',
    },
    PNEUMATIC: {
      code: 'PNEUMATIC',
      label: 'Pneumatique / Air comprimé',
      defaultSubsystem: 'SYS-UTIL',
    },
    MECHANICAL_ROTATING: {
      code: 'MECHANICAL_ROTATING',
      label: 'Mécanique / Transmission',
      defaultSubsystem: 'SYS-MECH',
    },
    AUTOMATION_CTRL: {
      code: 'AUTOMATION_CTRL',
      label: 'Automatisme / Capteurs',
      defaultSubsystem: 'SYS-CTRL',
    },
    ELECTRICAL_GENERAL: {
      code: 'ELECTRICAL_GENERAL',
      label: 'Électrique général',
      defaultSubsystem: 'SYS-PWR',
    },
    GENERIC: {
      code: 'GENERIC',
      label: 'Catalogue ISO 14224 complet',
      defaultSubsystem: 'SYS-MECH',
    },
  });

export const ISO14224_MODES: readonly Iso14224CodeEntry[] = Object.freeze([
  { code: 'FTS', label: 'Refus de démarrer', description: 'Fail to start on demand' },
  { code: 'STP', label: 'Arrêt intempestif', description: 'Spurious / unexpected stop' },
  { code: 'OVH', label: 'Surchauffe', description: 'Overheating / thermal drift' },
  { code: 'VIB', label: 'Vibration anormale', description: 'Abnormal mechanical vibration' },
  { code: 'NOI', label: 'Bruit anormal', description: 'Abnormal acoustic noise / knocking' },
  { code: 'LEK', label: 'Fuite externe / interne', description: 'Oil, hydraulic, or fluid leakage' },
  { code: 'ELP', label: 'Perte de pression / Débit', description: 'Low output / pressure drop' },
  { code: 'BRK', label: 'Rupture / Casse mécanique', description: 'Structural fracture or breakage' },
  { code: 'BLOCK', label: 'Blocage / Grippage', description: 'Seizure, jamming, or clogging' },
  { code: 'LOO', label: 'Jeu / Desserrage', description: 'Mechanical play or loose fastening' },
  { code: 'ELI', label: "Défaut d'isolement / Court-circuit", description: 'Insulation fault or short-circuit' },
  { code: 'ERR', label: 'Dérive signal / Défaut automate', description: 'Erratic signal, sensor, or PLC fault' },
  { code: 'AIR', label: "Fuite d'air / Chute pneumatique", description: 'Compressed air leakage' },
  { code: 'COR', label: 'Corrosion / Usure sévère', description: 'Severe abrasion or corrosion' },
  { code: 'OTH', label: 'Autre mode de défaillance', description: 'Other observed failure mode' },
]);

export const ISO14224_CAUSES: readonly Iso14224CodeEntry[] = Object.freeze([
  { code: 'WEA', label: 'Usure normale / Fatigue', description: 'Normal mechanical wear & fatigue' },
  { code: 'LUB', label: 'Défaut de lubrification', description: 'Lack of grease/oil or wrong grade' },
  { code: 'OVL', label: 'Surcharge mécanique / électrique', description: 'Mechanical or electrical overload' },
  { code: 'MIS', label: "Défaut d'alignement / Montage", description: 'Misalignment or improper assembly' },
  { code: 'LOO', label: 'Desserrage / Fixation défaillante', description: 'Loose bolts, belts, or terminals' },
  { code: 'MNT', label: 'Défaut maintenance antérieure', description: 'Previous maintenance error' },
  { code: 'ENV', label: 'Environnement (poussière, humidité, chaleur)', description: 'External environmental stress' },
  { code: 'ELE', label: 'Défaut alimentation / Surtension', description: 'Power supply fault or voltage surge' },
  { code: 'CNT', label: 'Contamination fluide / Air impur', description: 'Contaminated oil, coolant, or air' },
  { code: 'MAT', label: 'Défaut matière / Qualité pièce', description: 'Material or spare part defect' },
  { code: 'OPR', label: 'Erreur conduite / Utilisation', description: 'Improper machine operation' },
  { code: 'AGE', label: 'Vieillissement / Fin de vie', description: 'Component end-of-life degradation' },
]);

export const ISO14224_ACTIONS: readonly Iso14224CodeEntry[] = Object.freeze([
  { code: 'RPL', label: 'Remplacement', description: 'Replace faulty component or part' },
  { code: 'REP', label: 'Réparation / Remise en état', description: 'Repair or rebuild on site / workshop' },
  { code: 'ADJ', label: 'Réglage / Alignement / Calibration', description: 'Adjust, align, or calibrate' },
  { code: 'CLN', label: 'Nettoyage / Débouchage / Purge', description: 'Clean, unclog, or bleed circuit' },
  { code: 'LUB', label: 'Lubrification / Appoint / Vidange', description: 'Grease, top-up, or change oil' },
  { code: 'TIG', label: 'Resserrage / Fixation', description: 'Tighten fasteners or terminals' },
  { code: 'RST', label: 'Réarmement / Reset automate', description: 'Reset breaker, drive, or PLC' },
  { code: 'MOD', label: 'Modification / Amélioration', description: 'Engineering modification' },
  { code: 'INS', label: 'Inspection / Contrôle / Diagnostic', description: 'Inspect, test, and verify' },
]);

export const ISO14224_PROFILE_MODES: Record<Iso14224FmeaProfileCode, readonly string[]> =
  Object.freeze({
    MOTOR_ELECTRIC: ['OVH', 'VIB', 'FTS', 'ELI', 'NOI', 'BRK', 'STP', 'COR'],
    HYDRAULIC_PUMP: ['LEK', 'ELP', 'OVH', 'VIB', 'FTS', 'BLOCK', 'NOI', 'COR'],
    PNEUMATIC: ['AIR', 'ELP', 'BLOCK', 'FTS', 'ERR', 'NOI', 'LOO'],
    MECHANICAL_ROTATING: ['VIB', 'NOI', 'OVH', 'BRK', 'BLOCK', 'LOO', 'COR', 'FTS'],
    AUTOMATION_CTRL: ['ERR', 'FTS', 'STP', 'ELI', 'OVH', 'LOO'],
    ELECTRICAL_GENERAL: ['FTS', 'STP', 'OVH', 'ELI', 'ERR', 'VIB', 'NOI', 'LOO'],
    GENERIC: ISO14224_MODES.map((m) => m.code),
  });

export const ISO14224_MODE_TO_CAUSES: Record<string, readonly string[]> = Object.freeze({
  FTS: ['ELE', 'OVL', 'LOO', 'MNT', 'AGE', 'OPR'],
  STP: ['ELE', 'OVL', 'ENV', 'LOO', 'OPR', 'AGE'],
  OVH: ['LUB', 'OVL', 'ENV', 'ELE', 'MIS', 'WEA'],
  VIB: ['MIS', 'WEA', 'LOO', 'LUB', 'OVL', 'MAT'],
  NOI: ['WEA', 'LUB', 'MIS', 'LOO', 'CNT', 'MAT'],
  LEK: ['WEA', 'AGE', 'LOO', 'MIS', 'OVL', 'MNT'],
  ELP: ['WEA', 'CNT', 'LUB', 'LOO', 'AGE', 'MIS'],
  BRK: ['OVL', 'WEA', 'MAT', 'MIS', 'OPR', 'AGE'],
  BLOCK: ['CNT', 'LUB', 'WEA', 'ENV', 'MIS', 'OPR'],
  LOO: ['LOO', 'MNT', 'MIS', 'WEA'],
  ELI: ['ENV', 'OVL', 'ELE', 'AGE', 'MNT'],
  ERR: ['ELE', 'ENV', 'LOO', 'MNT', 'OPR', 'AGE'],
  AIR: ['WEA', 'AGE', 'LOO', 'CNT', 'MNT'],
  COR: ['ENV', 'AGE', 'LUB', 'CNT', 'MAT'],
  OTH: ['WEA', 'OVL', 'MNT', 'ENV', 'OPR', 'AGE'],
});

export const ISO14224_CAUSE_TO_ACTIONS: Record<string, readonly string[]> = Object.freeze({
  WEA: ['RPL', 'REP', 'ADJ', 'INS'],
  LUB: ['LUB', 'CLN', 'RPL', 'INS'],
  OVL: ['RST', 'ADJ', 'RPL', 'REP', 'MOD'],
  MIS: ['ADJ', 'TIG', 'REP', 'RPL'],
  LOO: ['TIG', 'ADJ', 'INS', 'RPL'],
  MNT: ['ADJ', 'REP', 'TIG', 'RPL', 'INS'],
  ENV: ['CLN', 'MOD', 'RPL', 'INS'],
  ELE: ['RST', 'RPL', 'REP', 'TIG', 'INS'],
  CNT: ['CLN', 'LUB', 'RPL', 'INS'],
  MAT: ['RPL', 'REP', 'MOD'],
  OPR: ['RST', 'ADJ', 'INS', 'MOD'],
  AGE: ['RPL', 'REP', 'MOD', 'INS'],
});

const SUBSYSTEM_CODE_SET = new Set<string>(ISO14224_SUBSYSTEMS.map((s) => s.code));
const VALID_PROFILE_SET = new Set<string>(Object.keys(ISO14224_PROFILES));
const CUSTOM_CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,15}$/;
const ALLOWED_ADMIN_ROLES = new Set(['ADMIN', 'RESPONSABLE_MAINTENANCE']);

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

export function normalizeIso14224Code(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
}

export function normalizeIso14224Subsystem(value: unknown): Iso14224SubsystemCode | undefined {
  const normalized = String(value ?? '').trim().toUpperCase();
  return SUBSYSTEM_CODE_SET.has(normalized)
    ? (normalized as Iso14224SubsystemCode)
    : undefined;
}

export function canManageIso14224CustomCodes(role?: string | null): boolean {
  const normalized = String(role ?? '').trim().toUpperCase();
  return ALLOWED_ADMIN_ROLES.has(normalized);
}

function sanitizeCustomEntryList(raw: unknown): Iso14224CodeEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Iso14224CodeEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const code = normalizeIso14224Code(rec.code);
    const label = String(rec.label ?? '').trim();
    if (!CUSTOM_CODE_REGEX.test(code) || label.length < 2 || seen.has(code)) continue;
    seen.add(code);
    const rawProfiles = Array.isArray(rec.profiles)
      ? rec.profiles
          .map((p) => String(p ?? '').trim().toUpperCase())
          .filter((p): p is Iso14224FmeaProfileCode => VALID_PROFILE_SET.has(p))
      : undefined;
    out.push({
      code,
      label: label.slice(0, 120),
      ...(typeof rec.description === 'string' && rec.description.trim()
        ? { description: rec.description.trim().slice(0, 240) }
        : {}),
      isCustom: true,
      ...(rawProfiles && rawProfiles.length > 0 ? { profiles: rawProfiles } : {}),
      ...(typeof rec.created_at === 'string' ? { created_at: rec.created_at } : {}),
      ...(typeof rec.created_by === 'string' ? { created_by: rec.created_by } : {}),
    });
  }
  return out;
}

export function normalizeIso14224CustomCodes(raw: unknown): Iso14224CustomCodesStore {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { modes: [], causes: [], actions: [] };
  }
  const obj = raw as Record<string, unknown>;
  return {
    modes: sanitizeCustomEntryList(obj.modes),
    causes: sanitizeCustomEntryList(obj.causes),
    actions: sanitizeCustomEntryList(obj.actions),
  };
}

export function resolveComponentFmeaProfile(
  context?: Iso14224ComponentContext | null
): Iso14224FmeaProfileInfo {
  if (!context) return ISO14224_PROFILES.GENERIC;

  const explicitProfile = String(context.templateFmeaProfile ?? '').trim().toUpperCase();
  if (VALID_PROFILE_SET.has(explicitProfile)) {
    return ISO14224_PROFILES[explicitProfile as Iso14224FmeaProfileCode];
  }

  const combinedText = [
    context.componentName,
    context.templateLabel,
    context.templateType,
    context.familyLabel,
    context.groupLabel,
  ]
    .map(normalizeText)
    .filter(Boolean)
    .join(' ');

  if (combinedText) {
    if (
      /\b(MOTEUR|MOTOR|MOTORE|BOBIN|ALTERNATEUR|STATOR|ROTOR|ELECTROMOTEUR)\b/.test(combinedText) ||
      combinedText.includes('MOTEUR')
    ) {
      return ISO14224_PROFILES.MOTOR_ELECTRIC;
    }
    if (
      /\b(POMPE|HYDRAUL|CENTRALE HYD|DISTRIBUTEUR HYD|FLEXIBLE HYD|VERIN HYD|SURPRESSEUR)\b/.test(
        combinedText
      ) ||
      combinedText.includes('HYDRAUL')
    ) {
      return ISO14224_PROFILES.HYDRAULIC_PUMP;
    }
    if (
      /\b(PNEUMAT|COMPRESSEUR|ELECTROVANNE|VERIN|AIR COMPRIME|FRL|SOUFFLETTE|MANOMETRE AIR)\b/.test(
        combinedText
      ) ||
      combinedText.includes('PNEUMAT')
    ) {
      return ISO14224_PROFILES.PNEUMATIC;
    }
    if (
      /\b(AUTOMATE|PLC|API|CAPTEUR|SENSOR|VARIATEUR|VFD|HMI|PUPITRE|RELAIS|CONTACTEUR|ENCODEUR|ARMOIRE|CARTE ELECTR|SONDE|THERMOCOUPLE)\b/.test(
        combinedText
      )
    ) {
      return ISO14224_PROFILES.AUTOMATION_CTRL;
    }
    if (
      /\b(ROULEMENT|PALIER|REDUCTEUR|COURROIE|CHAINE|ARBRE|BROCHE|ENGRENAGE|ACCOUPLEMENT|CONVOYEUR|PIGNON|POULIE|VENTILATEUR|TURBINE)\b/.test(
        combinedText
      )
    ) {
      return ISO14224_PROFILES.MECHANICAL_ROTATING;
    }
  }

  const techDomain = normalizeText(context.technicalDomain);
  if (techDomain) {
    if (techDomain.includes('HYDRAUL')) return ISO14224_PROFILES.HYDRAULIC_PUMP;
    if (techDomain.includes('PNEUMAT')) return ISO14224_PROFILES.PNEUMATIC;
    if (techDomain.includes('AUTOMAT') || techDomain.includes('INSTRUMENT')) {
      return ISO14224_PROFILES.AUTOMATION_CTRL;
    }
    if (techDomain.includes('ELECTR')) return ISO14224_PROFILES.ELECTRICAL_GENERAL;
    if (techDomain.includes('MECAN')) return ISO14224_PROFILES.MECHANICAL_ROTATING;
  }

  const typePanne = normalizeText(context.typePanne);
  if (typePanne === 'H' || typePanne.includes('HYDRAUL')) return ISO14224_PROFILES.HYDRAULIC_PUMP;
  if (typePanne === 'P' || typePanne.includes('PNEUMAT')) return ISO14224_PROFILES.PNEUMATIC;
  if (typePanne === 'E' || typePanne.includes('ELECTR')) return ISO14224_PROFILES.ELECTRICAL_GENERAL;
  if (typePanne === 'M' || typePanne.includes('MECAN')) return ISO14224_PROFILES.MECHANICAL_ROTATING;

  return ISO14224_PROFILES.GENERIC;
}

export function inferSubsystemFromContext(
  context?: Iso14224ComponentContext | null
): Iso14224SubsystemCode {
  return resolveComponentFmeaProfile(context).defaultSubsystem;
}

function mergeCatalogEntries(
  standard: readonly Iso14224CodeEntry[],
  custom: readonly Iso14224CodeEntry[]
): Iso14224CodeEntry[] {
  const seen = new Set<string>();
  const merged: Iso14224CodeEntry[] = [];
  for (const item of standard) {
    const code = normalizeIso14224Code(item.code);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    merged.push({ ...item, code, isCustom: false });
  }
  for (const item of custom) {
    const code = normalizeIso14224Code(item.code);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    merged.push({ ...item, code, isCustom: true });
  }
  return merged;
}

export function getMergedIso14224Catalog(customCodes?: Iso14224CustomCodesStore | null): {
  modes: Iso14224CodeEntry[];
  causes: Iso14224CodeEntry[];
  actions: Iso14224CodeEntry[];
} {
  const normalized = normalizeIso14224CustomCodes(customCodes);
  return {
    modes: mergeCatalogEntries(ISO14224_MODES, normalized.modes),
    causes: mergeCatalogEntries(ISO14224_CAUSES, normalized.causes),
    actions: mergeCatalogEntries(ISO14224_ACTIONS, normalized.actions),
  };
}

export function getFilteredFailureModes(
  profileCode: Iso14224FmeaProfileCode = 'GENERIC',
  customCodes?: Iso14224CustomCodesStore | null
): Iso14224CascadingSuggestion {
  const { modes } = getMergedIso14224Catalog(customCodes);
  if (profileCode === 'GENERIC') {
    return { suggested: modes, other: [], all: modes };
  }

  const allowedOrder = ISO14224_PROFILE_MODES[profileCode] || ISO14224_PROFILE_MODES.GENERIC;
  const orderMap = new Map<string, number>();
  allowedOrder.forEach((code, idx) => orderMap.set(code, idx));

  const suggested: Iso14224CodeEntry[] = [];
  const other: Iso14224CodeEntry[] = [];

  for (const entry of modes) {
    const matchesStandardProfile = orderMap.has(entry.code);
    const matchesCustomProfile =
      entry.isCustom &&
      (!entry.profiles || entry.profiles.length === 0 || entry.profiles.includes(profileCode));
    if (matchesStandardProfile || matchesCustomProfile) {
      suggested.push(entry);
    } else {
      other.push(entry);
    }
  }

  suggested.sort((a, b) => {
    const idxA = orderMap.has(a.code) ? (orderMap.get(a.code) as number) : 999;
    const idxB = orderMap.has(b.code) ? (orderMap.get(b.code) as number) : 999;
    if (idxA !== idxB) return idxA - idxB;
    return a.label.localeCompare(b.label, 'fr');
  });

  return { suggested, other, all: [...suggested, ...other] };
}

export function getSuggestedCausesForMode(
  modeCode?: string | null,
  customCodes?: Iso14224CustomCodesStore | null
): Iso14224CascadingSuggestion {
  const { causes } = getMergedIso14224Catalog(customCodes);
  const normalizedMode = normalizeIso14224Code(modeCode);
  const preferredOrder = normalizedMode ? ISO14224_MODE_TO_CAUSES[normalizedMode] : undefined;

  if (!preferredOrder || preferredOrder.length === 0) {
    return { suggested: causes, other: [], all: causes };
  }

  const orderMap = new Map<string, number>();
  preferredOrder.forEach((code, idx) => orderMap.set(code, idx));

  const suggested: Iso14224CodeEntry[] = [];
  const other: Iso14224CodeEntry[] = [];

  for (const entry of causes) {
    if (orderMap.has(entry.code) || entry.isCustom) {
      suggested.push(entry);
    } else {
      other.push(entry);
    }
  }

  suggested.sort((a, b) => {
    const idxA = orderMap.has(a.code) ? (orderMap.get(a.code) as number) : 999;
    const idxB = orderMap.has(b.code) ? (orderMap.get(b.code) as number) : 999;
    if (idxA !== idxB) return idxA - idxB;
    return a.label.localeCompare(b.label, 'fr');
  });

  return { suggested, other, all: [...suggested, ...other] };
}

export function getSuggestedActionsForCause(
  causeCode?: string | null,
  customCodes?: Iso14224CustomCodesStore | null
): Iso14224CascadingSuggestion {
  const { actions } = getMergedIso14224Catalog(customCodes);
  const normalizedCause = normalizeIso14224Code(causeCode);
  const preferredOrder = normalizedCause ? ISO14224_CAUSE_TO_ACTIONS[normalizedCause] : undefined;

  if (!preferredOrder || preferredOrder.length === 0) {
    return { suggested: actions, other: [], all: actions };
  }

  const orderMap = new Map<string, number>();
  preferredOrder.forEach((code, idx) => orderMap.set(code, idx));

  const suggested: Iso14224CodeEntry[] = [];
  const other: Iso14224CodeEntry[] = [];

  for (const entry of actions) {
    if (orderMap.has(entry.code) || entry.isCustom) {
      suggested.push(entry);
    } else {
      other.push(entry);
    }
  }

  suggested.sort((a, b) => {
    const idxA = orderMap.has(a.code) ? (orderMap.get(a.code) as number) : 999;
    const idxB = orderMap.has(b.code) ? (orderMap.get(b.code) as number) : 999;
    if (idxA !== idxB) return idxA - idxB;
    return a.label.localeCompare(b.label, 'fr');
  });

  return { suggested, other, all: [...suggested, ...other] };
}

export function validateAndCreateCustomIsoCode(
  input: CreateCustomIsoCodeInput,
  existingStore?: Iso14224CustomCodesStore | null
): CreateCustomIsoCodeResult {
  if (!canManageIso14224CustomCodes(input.actorRole)) {
    return {
      ok: false,
      error:
        'Sécurité RBAC : seul un Administrateur ou Responsable Maintenance peut enrichir le référentiel ISO 14224.',
    };
  }

  const code = normalizeIso14224Code(input.code);
  const label = String(input.label ?? '').trim();
  const description = String(input.description ?? '').trim();

  if (!CUSTOM_CODE_REGEX.test(code)) {
    return {
      ok: false,
      error:
        'Code ISO invalide : utilisez 2 à 16 caractères alphanumériques majuscules (ex: CAVIT, SURCH_B).',
    };
  }
  if (label.length < 2 || label.length > 120) {
    return {
      ok: false,
      error: 'Le libellé doit contenir entre 2 et 120 caractères.',
    };
  }

  const current = normalizeIso14224CustomCodes(existingStore);
  const merged = getMergedIso14224Catalog(current);
  const bucketKey: keyof Iso14224CustomCodesStore =
    input.category === 'mode' ? 'modes' : input.category === 'cause' ? 'causes' : 'actions';

  if (merged[bucketKey].some((item) => item.code === code)) {
    return {
      ok: false,
      error: `Le code "${code}" existe déjà dans le référentiel ISO 14224.`,
    };
  }

  const validProfiles = Array.isArray(input.profiles)
    ? input.profiles.filter((p) => VALID_PROFILE_SET.has(p))
    : undefined;

  const entry: Iso14224CodeEntry = {
    code,
    label,
    ...(description ? { description: description.slice(0, 240) } : {}),
    isCustom: true,
    ...(validProfiles && validProfiles.length > 0 ? { profiles: validProfiles } : {}),
    created_at: new Date().toISOString(),
    ...(input.actorName ? { created_by: String(input.actorName).trim() } : {}),
  };

  return {
    ok: true,
    entry,
    nextStore: {
      ...current,
      [bucketKey]: [...current[bucketKey], entry],
    },
  };
}

export function resolveIso14224Labels(
  codes: {
    subsystem_code?: string | null;
    failure_mode_code?: string | null;
    failure_cause_code?: string | null;
    maintenance_action_code?: string | null;
  },
  customCodes?: Iso14224CustomCodesStore | null
): {
  subsystemLabel?: string;
  modeLabel?: string;
  causeLabel?: string;
  actionLabel?: string;
} {
  const catalog = getMergedIso14224Catalog(customCodes);
  const subCode = normalizeIso14224Subsystem(codes.subsystem_code);
  const modeCode = normalizeIso14224Code(codes.failure_mode_code);
  const causeCode = normalizeIso14224Code(codes.failure_cause_code);
  const actionCode = normalizeIso14224Code(codes.maintenance_action_code);

  const sub = subCode ? ISO14224_SUBSYSTEMS.find((s) => s.code === subCode) : undefined;
  const mode = modeCode ? catalog.modes.find((m) => m.code === modeCode) : undefined;
  const cause = causeCode ? catalog.causes.find((c) => c.code === causeCode) : undefined;
  const action = actionCode ? catalog.actions.find((a) => a.code === actionCode) : undefined;

  return {
    ...(sub ? { subsystemLabel: sub.shortLabel } : {}),
    ...(mode ? { modeLabel: mode.label } : modeCode ? { modeLabel: modeCode } : {}),
    ...(cause ? { causeLabel: cause.label } : causeCode ? { causeLabel: causeCode } : {}),
    ...(action ? { actionLabel: action.label } : actionCode ? { actionLabel: actionCode } : {}),
  };
}
