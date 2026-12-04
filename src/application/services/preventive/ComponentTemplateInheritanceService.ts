import type {
  En13306StrategyType,
  ICompTemplate,
  ICompTemplatePmTask,
  IMachine,
  IsoActivityCode,
  IWarehouseItem,
  PreventiveMachineCondition,
} from '../../../types/domain';
import type { PreventiveTaskItem } from '../../../types/store';
import type { PreventiveRequiredPdrItem } from '../../../types/preventive';
import { isWarehouseComponent } from '../../../core/domain/EntrepotItem';
import { filterActiveMachines } from '../../../utils/activeMachines';
import { resolveFrequencyDays } from '../../../domain/preventive/preventiveScheduleEngine';

export interface IsoActivityMetadata {
  code: IsoActivityCode;
  label: string;
  shortLabel: string;
  afnorCode: string;
  badgeClass: string;
}

export const ISO_ACTIVITY_CATALOG: Record<IsoActivityCode, IsoActivityMetadata> = {
  INS: {
    code: 'INS',
    label: 'Inspection visuelle / sensorielle',
    shortLabel: 'Inspection',
    afnorCode: 'C',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  MON: {
    code: 'MON',
    label: 'Surveillance / Mesure conditionnelle',
    shortLabel: 'Mesure / CBM',
    afnorCode: 'C',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  LUB: {
    code: 'LUB',
    label: 'Lubrification / Graissage',
    shortLabel: 'Lubrification',
    afnorCode: 'G',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  CLN: {
    code: 'CLN',
    label: 'Nettoyage / Dépoussiérage',
    shortLabel: 'Nettoyage',
    afnorCode: 'N',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  ADJ: {
    code: 'ADJ',
    label: 'Réglage / Alignement / Serrage',
    shortLabel: 'Réglage',
    afnorCode: 'R',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  RPL: {
    code: 'RPL',
    label: 'Remplacement systématique / Vidange',
    shortLabel: 'Remplacement',
    afnorCode: 'V',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

export const ISO_ACTIVITY_LIST: IsoActivityMetadata[] = Object.values(ISO_ACTIVITY_CATALOG);

export const EN13306_STRATEGY_META: Record<
  En13306StrategyType,
  { code: En13306StrategyType; label: string; shortLabel: string; badgeClass: string }
> = {
  SYSTEMATIC: {
    code: 'SYSTEMATIC',
    label: 'Systématique (Calendrier / Compteur)',
    shortLabel: 'Systématique',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  CBM: {
    code: 'CBM',
    label: 'Conditionnelle (CBM — EN 13306)',
    shortLabel: 'CBM',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
  },
};

export const MACHINE_CONDITION_META: Record<
  PreventiveMachineCondition,
  { code: PreventiveMachineCondition; label: string; shortLabel: string; badgeClass: string }
> = {
  RUNNING: {
    code: 'RUNNING',
    label: 'En marche (RUNNING)',
    shortLabel: 'En marche',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  SHUTDOWN: {
    code: 'SHUTDOWN',
    label: 'Arrêt requis (SHUTDOWN)',
    shortLabel: 'Arrêt requis',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

export const NAMEPLATE_PLACEHOLDER_CHIPS: Array<{ token: string; label: string }> = [
  { token: '{{courant_nominal_a}}', label: 'Courant nominal (A)' },
  { token: '{{tension_nominale}}', label: 'Tension nominale (V)' },
  { token: '{{indice_protection}}', label: 'Indice IP' },
  { token: '{{type_fixation}}', label: 'Fixation' },
  { token: '{{puissance_kw}}', label: 'Puissance (kW)' },
  { token: '{{vitesse_rpm}}', label: 'Vitesse (tr/min)' },
];

const MASTER_UPDATE_ALLOWED_ROLES = new Set(['ADMIN', 'RESPONSABLE', 'RESPONSABLE_MAINTENANCE']);

const NON_MOUNTED_STATUSES = new Set([
  'EN_RESERVE',
  'RESERVE',
  'DISPONIBLE',
  'EN_STOCK',
  'STOCK',
  'EN_BOBINAGE',
  'BOBINAGE',
  'EN_REPARATION',
  'REPARATION',
  'SORTIE_EXTERNE',
  'REFORME',
  'REFORMEE',
  'HS',
  'HORS_SERVICE',
  'ARCHIVE',
  'ARCHIVEE',
]);

export function canPropagateCompTemplatePm(role?: string | null): boolean {
  const normalized = String(role || '').trim().toUpperCase();
  return MASTER_UPDATE_ALLOWED_ROLES.has(normalized);
}

export function resolveIsoActivityFromLegacyAction(actionCode?: string | null): IsoActivityCode | undefined {
  const norm = String(actionCode || '').trim().toUpperCase();
  if (!norm) return undefined;
  if (norm === 'C' || norm === 'S') return 'INS';
  if (norm === 'G' || norm === 'L') return 'LUB';
  if (norm === 'N') return 'CLN';
  if (norm === 'R') return 'ADJ';
  if (norm === 'V') return 'RPL';
  if (norm in ISO_ACTIVITY_CATALOG) return norm as IsoActivityCode;
  return undefined;
}

export function resolveAfnorActionFromIsoActivity(code?: IsoActivityCode | string): string {
  const norm = String(code || '').trim().toUpperCase() as IsoActivityCode;
  return ISO_ACTIVITY_CATALOG[norm]?.afnorCode || 'C';
}

export const ISO_ACTIVITY_ALIASES: Readonly<Record<string, IsoActivityCode>> = {
  INS: 'INS',
  INSPECT: 'INS',
  INSPECTION: 'INS',
  CONTROLE: 'INS',
  MON: 'MON',
  MONITOR: 'MON',
  MONITORING: 'MON',
  SURVEILLANCE: 'MON',
  MESURE: 'MON',
  TST: 'MON',
  TEST: 'MON',
  TESTING: 'MON',
  VERIF: 'MON',
  VERIFICATION: 'MON',
  CHK: 'MON',
  CHECK: 'MON',
  CBM: 'MON',
  LUB: 'LUB',
  LUBRIF: 'LUB',
  LUBRIFICATION: 'LUB',
  GRAISSAGE: 'LUB',
  CLN: 'CLN',
  CLEAN: 'CLN',
  CLEANING: 'CLN',
  NETTOYAGE: 'CLN',
  ADJ: 'ADJ',
  ADJUST: 'ADJ',
  ADJUSTMENT: 'ADJ',
  REGLAGE: 'ADJ',
  ALIGNEMENT: 'ADJ',
  SERRAGE: 'ADJ',
  RPL: 'RPL',
  REPLACE: 'RPL',
  REPLACEMENT: 'RPL',
  REMPLACEMENT: 'RPL',
  OVH: 'RPL',
  OVERHAUL: 'RPL',
  REVISION: 'RPL',
  REV: 'RPL',
  VIDANGE: 'RPL',
};

/**
 * Single Source of Truth normalizer for ISO 14224 preventive activity codes.
 * Maps canonical values (`INS | MON | LUB | CLN | ADJ | RPL`) and documented legacy
 * aliases (`TST` -> `MON`, `OVH` -> `RPL`, etc.) and returns `undefined` for empty or
 * unknown values without inventing a code.
 */
export function normalizeIsoActivityCode(raw: unknown): IsoActivityCode | undefined {
  if (typeof raw !== 'string') return undefined;
  const normalizedKey = raw
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s-]+/g, '_');
  if (!normalizedKey) return undefined;
  return ISO_ACTIVITY_ALIASES[normalizedKey];
}

const EN13306_STRATEGY_ALIASES: Readonly<Record<string, En13306StrategyType>> = {
  SYSTEMATIC: 'SYSTEMATIC',
  TIME_BASED: 'SYSTEMATIC',
  TIME: 'SYSTEMATIC',
  CALENDAR: 'SYSTEMATIC',
  CBM: 'CBM',
  CONDITION_BASED: 'CBM',
  CONDITION: 'CBM',
  CONDITIONNELLE: 'CBM',
};

/**
 * Single Source of Truth normalizer for EN 13306 maintenance strategy codes.
 * Maps canonical values and legacy aliases (`TIME_BASED` -> `SYSTEMATIC`,
 * `CONDITION_BASED` -> `CBM`, etc.) and returns `undefined` for empty or unknown
 * values without inventing a strategy.
 */
export function normalizeEn13306StrategyType(raw: unknown): En13306StrategyType | undefined {
  if (typeof raw !== 'string') return undefined;
  const normalizedKey = raw
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s-]+/g, '_');
  if (!normalizedKey) return undefined;
  return EN13306_STRATEGY_ALIASES[normalizedKey];
}

/**
 * Normalizes `strategy_type` and `iso_activity_code` on every task inside a
 * `CompTemplate.default_pm_tasks` list. Omits either field when empty/unknown rather
 * than inventing a value.
 */
export function normalizeCompTemplatePmTasks(
  tasks: ReadonlyArray<ICompTemplatePmTask> | undefined | null
): ICompTemplatePmTask[] {
  if (!Array.isArray(tasks)) return [];
  return tasks.map((task) => {
    if (!task || typeof task !== 'object') return task;
    const {
      strategy_type: rawStrategy,
      iso_activity_code: rawIsoActivity,
      ...rest
    } = task as ICompTemplatePmTask & Record<string, unknown>;
    const normalizedStrategy = normalizeEn13306StrategyType(rawStrategy);
    const normalizedIsoActivity = normalizeIsoActivityCode(rawIsoActivity);
    return {
      ...rest,
      ...(normalizedIsoActivity ? { iso_activity_code: normalizedIsoActivity } : {}),
      ...(normalizedStrategy ? { strategy_type: normalizedStrategy } : {}),
    } as ICompTemplatePmTask;
  });
}

export function resolveCompTemplateId(template: Partial<ICompTemplate> | null | undefined): string {
  if (!template) return '';
  return String(
    template.id_templates ||
      template.id_template ||
      (template as Record<string, unknown>).id_comp_template ||
      template.code ||
      template.id ||
      ''
  ).trim();
}

export function resolveMachineCode(machine: Partial<IMachine> | null | undefined): string {
  if (!machine) return '';
  return String(
    machine.id_machine_registered ||
      machine.code_machine ||
      machine.code ||
      machine.id_machine ||
      machine.id ||
      ''
  ).trim();
}

export function resolveWarehouseComponentId(item: Partial<IWarehouseItem> | null | undefined): string {
  if (!item) return '';
  return String(
    item.id_warehouse_item ||
      (item as Record<string, unknown>).id_entrepot ||
      item.code ||
      item.id ||
      ''
  ).trim();
}

export function buildInheritanceIdempotencyKey(
  machineCode: string,
  componentId: string,
  templateTaskId: string
): string {
  const norm = (val: string) => String(val || '').trim().toUpperCase();
  return `${norm(machineCode)}::${norm(componentId)}::${norm(templateTaskId)}`;
}

function readNestedSpecValue(
  source: Record<string, unknown> | null | undefined,
  keys: string[]
): string {
  if (!source || typeof source !== 'object') return '';
  for (const key of keys) {
    const direct = source[key];
    if (direct !== undefined && direct !== null && String(direct).trim() !== '') {
      return String(direct).trim();
    }
  }
  const specs = source.specs;
  if (specs && typeof specs === 'object' && !Array.isArray(specs)) {
    const specRecord = specs as Record<string, unknown>;
    for (const key of keys) {
      const val = specRecord[key];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return String(val).trim();
      }
    }
  }
  return '';
}

function stripDuplicateTrailingUnit(value: string, trailingTextAfterPlaceholder: string): string {
  const trimmedVal = value.trim();
  const nextUnitMatch = trailingTextAfterPlaceholder.match(/^\s*(A|V|kW|KW|W|Hz|HZ|bar|BAR|°C|C|tr\/min|rpm|RPM|mm\/s|h)\b/);
  if (!nextUnitMatch) return trimmedVal;
  const followingUnit = nextUnitMatch[1];
  const escaped = followingUnit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const trailingUnitRegex = new RegExp(`\\s*${escaped}$`, 'i');
  if (trailingUnitRegex.test(trimmedVal)) {
    const stripped = trimmedVal.replace(trailingUnitRegex, '').trim();
    if (stripped.length > 0) return stripped;
  }
  return trimmedVal;
}

const NAMEPLATE_SPEC_LOOKUP_MAP: Record<string, string[]> = {
  courant_nominal_a: ['courant_nominal_a', 'courant_nominal', 'courant_a', 'courant', 'A', 'I', 'intensite_a'],
  tension_nominale: ['tension_nominale', 'tension', 'V', 'voltage', 'alimentation'],
  indice_protection: ['indice_protection', 'ip', 'IP'],
  type_fixation: ['type_fixation', 'fixation', 'montage'],
  puissance_kw: ['puissance_kw', 'puissance', 'kW', 'power_kw'],
  vitesse_rpm: ['vitesse_rpm', 'vitesse', 'rpm', 'RPM', 'tr_min'],
  marque: ['marque', 'fabricant', 'brand'],
  modele: ['modele', 'model', 'reference'],
  code: ['id_templates', 'id_template', 'code'],
  libelle: ['designation', 'libelle', 'nom'],
};

export interface TemplateNameplateSummary {
  courant: string;
  tension: string;
  ip: string;
  fixation: string;
}

/**
 * Resolves effective nameplate attributes from direct fields or nested `specs`
 * (`specs.alimentation`, `specs.courant`, `specs.A`, `specs.V`, etc.).
 */
export function resolveTemplateNameplateSummary(
  template: Partial<ICompTemplate> | null | undefined,
  warehouseItem?: Partial<IWarehouseItem> | null
): TemplateNameplateSummary {
  const itemRec = (warehouseItem || {}) as Record<string, unknown>;
  const tplRec = (template || {}) as Record<string, unknown>;
  const pick = (token: keyof typeof NAMEPLATE_SPEC_LOOKUP_MAP): string =>
    readNestedSpecValue(itemRec, NAMEPLATE_SPEC_LOOKUP_MAP[token]) ||
    readNestedSpecValue(tplRec, NAMEPLATE_SPEC_LOOKUP_MAP[token]);

  return {
    courant: pick('courant_nominal_a'),
    tension: pick('tension_nominale'),
    ip: pick('indice_protection'),
    fixation: pick('type_fixation'),
  };
}

/**
 * Interpolates dynamic nameplate variables (e.g. `{{courant_nominal_a}}`, `{{tension_nominale}}`,
 * `{{indice_protection}}`, `{{type_fixation}}`, `{{puissance_kw}}`) using the physical warehouse
 * item's overrides first, then falling back to the CompTemplate catalog values.
 * Deduplicates trailing units so `I <= {{courant_nominal_a}} A` with `"15A"` renders `"I <= 15 A"`.
 */
export function interpolateAcceptanceCriteria(
  templateStr: string | undefined | null,
  template: Partial<ICompTemplate> | null | undefined,
  warehouseItem?: Partial<IWarehouseItem> | null
): string {
  const raw = String(templateStr || '').trim();
  if (!raw) return '';

  const itemRec = (warehouseItem || {}) as Record<string, unknown>;
  const tplRec = (template || {}) as Record<string, unknown>;

  return raw.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (fullMatch, tokenRaw: string, offset: number) => {
    const token = String(tokenRaw || '').trim();
    const candidateKeys = NAMEPLATE_SPEC_LOOKUP_MAP[token] || [token];
    const resolved =
      readNestedSpecValue(itemRec, candidateKeys) ||
      readNestedSpecValue(tplRec, candidateKeys);
    if (!resolved) return fullMatch;

    const trailingSlice = raw.slice(offset + fullMatch.length);
    return stripDuplicateTrailingUnit(resolved, trailingSlice);
  });
}

export function isWarehouseItemMatchingCompTemplate(
  item: Partial<IWarehouseItem> | null | undefined,
  template: Partial<ICompTemplate> | null | undefined
): boolean {
  if (!item || !template) return false;
  if (!isWarehouseComponent(item as IWarehouseItem)) return false;

  const tplIds = new Set(
    [
      template.id_templates,
      template.id_template,
      (template as Record<string, unknown>).id_comp_template,
      template.code,
      template.id !== undefined ? String(template.id) : '',
    ]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean)
  );

  if (tplIds.size === 0) return false;

  const itemTplRefs = [
    item.id_templates,
    item.id_template,
    (item as Record<string, unknown>).id_comp_template,
  ]
    .map((v) => String(v || '').trim().toUpperCase())
    .filter(Boolean);

  return itemTplRefs.some((ref) => tplIds.has(ref));
}

export function isWarehouseComponentMountedOnMachine(
  item: Partial<IWarehouseItem> | null | undefined,
  _machine?: Partial<IMachine> | null
): boolean {
  if (!item) return false;
  const machineRef = String(
    item.id_machine_registered ||
      (item as Record<string, unknown>).id_machine ||
      (item as Record<string, unknown>).machine_id ||
      ''
  ).trim();
  if (!machineRef) return false;

  const rawStatus = String(
    item.statut || item.status || (item as Record<string, unknown>).etat || ''
  )
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s-]+/g, '_');

  if (!rawStatus) return true;
  return !NON_MOUNTED_STATUSES.has(rawStatus);
}

function buildDefaultWeeklyPlanning(frequence: string): Record<string, string> {
  const norm = String(frequence || 'Mensuel').trim().toLowerCase();
  const plan: Record<string, string> = {};
  let step = 4;
  if (norm.includes('bi-hebdo') || norm.includes('bimens') || norm.includes('bi-mens') || norm === '2s') {
    step = 2;
  } else if (norm.includes('quotid') || norm.includes('hebdo') || norm === '1s') {
    step = 1;
  } else if (norm.includes('bimestr') || norm === '2m' || norm === '60j') {
    step = 8;
  } else if (norm.includes('mens') || norm === '1m') {
    step = 4;
  } else if (norm.includes('trim') || norm === '3m') {
    step = 13;
  } else if (norm.includes('semest') || norm === '6m') {
    step = 26;
  } else if (norm.includes('annu') || norm === '1a' || norm === '12m') {
    step = 52;
  }

  for (let w = 1; w <= 52; w += step) {
    plan[`S${w}`] = 'X';
  }
  return plan;
}

function buildNextDueDateIso(frequence: string): string {
  const days = resolveFrequencyDays(frequence || 'Mensuel');
  const due = new Date();
  due.setDate(due.getDate() + days);
  return due.toISOString().slice(0, 10);
}

function findMatchingExistingTask(
  existingTasks: PreventiveTaskItem[],
  inheritanceKey: string,
  machineCode: string,
  componentId: string,
  templateTaskId: string
): PreventiveTaskItem | undefined {
  const normKey = inheritanceKey.toUpperCase();
  const normMachine = machineCode.trim().toUpperCase();
  const normComp = componentId.trim().toUpperCase();
  const normTplTask = templateTaskId.trim().toUpperCase();

  return existingTasks.find((t) => {
    if (!t) return false;
    if (String(t.inheritance_key || '').trim().toUpperCase() === normKey) {
      return true;
    }
    const tMachine = String(t.id_machine || t.id_machine_registered || t.machine_id || '')
      .trim()
      .toUpperCase();
    const tComp = String(t.inherited_component_id || t.id_composant || '')
      .trim()
      .toUpperCase();
    const tTplTask = String(t.inherited_template_task_id || '')
      .trim()
      .toUpperCase();
    return Boolean(tTplTask) && tMachine === normMachine && tComp === normComp && tTplTask === normTplTask;
  });
}

function isExistingTaskUserCustomized(
  existing: PreventiveTaskItem,
  candidate: PreventiveTaskItem
): boolean {
  if (existing.is_customized_override === true) return true;
  if (
    existing.acceptance_criteria !== undefined &&
    String(existing.acceptance_criteria).trim() !== String(candidate.acceptance_criteria || '').trim()
  ) {
    return true;
  }
  if (
    existing.machine_condition &&
    candidate.machine_condition &&
    existing.machine_condition !== candidate.machine_condition
  ) {
    return true;
  }
  const existingIso = normalizeIsoActivityCode(existing.iso_activity_code);
  const candidateIso = normalizeIsoActivityCode(candidate.iso_activity_code);
  if (existingIso && candidateIso && existingIso !== candidateIso) {
    return true;
  }
  const existingStrategy = normalizeEn13306StrategyType(existing.strategy_type);
  const candidateStrategy = normalizeEn13306StrategyType(candidate.strategy_type);
  if (
    existingStrategy &&
    candidateStrategy &&
    existingStrategy !== candidateStrategy
  ) {
    return true;
  }
  if (
    existing.frequence &&
    candidate.frequence &&
    String(existing.frequence).trim().toLowerCase() !== String(candidate.frequence).trim().toLowerCase()
  ) {
    return true;
  }
  return false;
}

export interface InstantiateCompTemplatePmResult {
  tasksToCreate: PreventiveTaskItem[];
  skippedExistingCount: number;
  protectedCustomizedCount: number;
}

/**
 * Pure inheritance engine: clones `template.default_pm_tasks` for a physical component mounted on
 * a machine, interpolates nameplate variables into `acceptance_criteria`, and guards idempotency
 * via `(machineId + componentId + templateTaskId)`.
 */
export function instantiatePmTasksFromCompTemplate(
  template: ICompTemplate,
  machine: IMachine,
  warehouseItem: IWarehouseItem,
  existingTasks: PreventiveTaskItem[] = []
): InstantiateCompTemplatePmResult {
  const defaultTasks: ICompTemplatePmTask[] = Array.isArray(template?.default_pm_tasks)
    ? template.default_pm_tasks
    : [];

  if (defaultTasks.length === 0) {
    return { tasksToCreate: [], skippedExistingCount: 0, protectedCustomizedCount: 0 };
  }

  const templateId = resolveCompTemplateId(template);
  const machineCode = resolveMachineCode(machine);
  const componentId = resolveWarehouseComponentId(warehouseItem);
  if (!templateId || !machineCode || !componentId) {
    return { tasksToCreate: [], skippedExistingCount: 0, protectedCustomizedCount: 0 };
  }

  const machineName = String(
    machine.designation || machine.nom_machine || machine.nom || machineCode
  ).trim();
  const zone = String(machine.id_zone_default || machine.id_zone || machine.zone || '').trim();
  const componentName = String(
    warehouseItem.designation ||
      (warehouseItem as Record<string, unknown>).nom_composant ||
      template.libelle ||
      componentId
  ).trim();
  const machineMeter = Number(
    (machine as Record<string, unknown>).compteur_heures ??
      (machine as Record<string, unknown>).compteur_actuel ??
      0
  );
  const nowIso = new Date().toISOString();

  const tasksToCreate: PreventiveTaskItem[] = [];
  let skippedExistingCount = 0;
  let protectedCustomizedCount = 0;

  const seenBatchKeys = new Set<string>();

  for (let idx = 0; idx < defaultTasks.length; idx += 1) {
    const tplTask = defaultTasks[idx];
    if (!tplTask || !tplTask.id || !String(tplTask.titre || '').trim()) continue;

    const inheritanceKey = buildInheritanceIdempotencyKey(machineCode, componentId, tplTask.id);
    if (seenBatchKeys.has(inheritanceKey)) continue;
    seenBatchKeys.add(inheritanceKey);

    const frequence = String(tplTask.frequence || 'Mensuel').trim();
    const intervalMeter = Number(tplTask.compteur_seuil_intervalle || 0);
    const hasMeterTrigger = Number.isFinite(intervalMeter) && intervalMeter > 0;
    const typeDeclencheur = hasMeterTrigger
      ? tplTask.frequence
        ? 'HYBRIDE'
        : 'COMPTEUR'
      : 'CALENDRIER';

    const acceptanceCriteria = interpolateAcceptanceCriteria(
      tplTask.acceptance_criteria_template,
      template,
      warehouseItem
    );
    const normalizedIsoActivity =
      normalizeIsoActivityCode(tplTask.iso_activity_code) ||
      resolveIsoActivityFromLegacyAction(
        (tplTask as unknown as Record<string, unknown>).action_code as string | undefined
      );
    const afnorAction = resolveAfnorActionFromIsoActivity(normalizedIsoActivity);
    const pdrRequises: PreventiveRequiredPdrItem[] = Array.isArray(tplTask.default_pdr_refs)
      ? tplTask.default_pdr_refs
          .filter((entry) => entry && String(entry.ref || '').trim())
          .map((entry) => ({
            ref: String(entry.ref).trim(),
            quantite: Math.max(1, Number(entry.qte || 1)),
          }))
      : [];

    const normalizedStrategy = normalizeEn13306StrategyType(tplTask.strategy_type);
    const taskCode = `PM-${machineCode}-${componentId}-${normalizedIsoActivity || 'INS'}-${String(idx + 1).padStart(2, '0')}`;
    const candidate: PreventiveTaskItem = {
      id: `PRV-CTPL-${inheritanceKey.replace(/[^A-Z0-9_-]/g, '_')}`,
      code: taskCode,
      code_tache: taskCode,
      id_machine: machineCode,
      id_machine_registered: machineCode,
      machine_id: machineCode,
      nom_machine: machineName,
      machine_nom: machineName,
      id_zone: zone,
      zone,
      id_composant: componentId,
      nom_composant: componentName,
      composant: `${componentName} — ${tplTask.titre.trim()}`,
      titre: tplTask.titre.trim(),
      consigne: acceptanceCriteria
        ? `${tplTask.titre.trim()} · Critère : ${acceptanceCriteria}`
        : tplTask.titre.trim(),
      action_code: afnorAction,
      ...(normalizedIsoActivity ? { iso_activity_code: normalizedIsoActivity } : {}),
      ...(normalizedStrategy ? { strategy_type: normalizedStrategy } : {}),
      machine_condition: tplTask.machine_condition,
      ...(acceptanceCriteria ? { acceptance_criteria: acceptanceCriteria } : {}),
      frequence,
      periodicite: frequence,
      duree_estimee: String(tplTask.duree_estimee || '20 min').trim(),
      etat: 'À faire',
      statut: 'À faire',
      type_declencheur: typeDeclencheur,
      ...(hasMeterTrigger
        ? {
            compteur_seuil_intervalle: intervalMeter,
            compteur_actuel: machineMeter,
            dernier_releve: machineMeter,
            compteur_prochain_declenchement: machineMeter + intervalMeter,
            compteur_unite: 'Heures',
          }
        : {}),
      ...(pdrRequises.length > 0
        ? { pdr_ref: pdrRequises[0].ref, pdr_requises: pdrRequises }
        : {}),
      planning: buildDefaultWeeklyPlanning(frequence),
      prochaine_echeance: buildNextDueDateIso(frequence),
      inherited_from_comp_template_id: templateId,
      inherited_template_task_id: tplTask.id,
      inherited_component_id: componentId,
      inheritance_key: inheritanceKey,
      is_customized_override: false,
      is_active: true,
      updated_at: nowIso,
    };

    const existing = findMatchingExistingTask(
      existingTasks,
      inheritanceKey,
      machineCode,
      componentId,
      tplTask.id
    );

    if (existing) {
      if (isExistingTaskUserCustomized(existing, candidate)) {
        protectedCustomizedCount += 1;
      } else {
        skippedExistingCount += 1;
      }
      continue;
    }

    tasksToCreate.push(candidate);
  }

  return {
    tasksToCreate,
    skippedExistingCount,
    protectedCustomizedCount,
  };
}

export interface MasterUpdateMachineSummary {
  machineCode: string;
  machineName: string;
  zone: string;
  componentId: string;
  componentName: string;
  tasksToAdd: PreventiveTaskItem[];
  skippedExistingCount: number;
  protectedCustomizedCount: number;
}

export interface MasterUpdatePropagationPreview {
  templateId: string;
  templateLabel: string;
  templateTasksCount: number;
  affectedMachinesCount: number;
  matchedComponentsCount: number;
  tasksToCreate: PreventiveTaskItem[];
  skippedExistingCount: number;
  protectedCustomizedCount: number;
  machineSummaries: MasterUpdateMachineSummary[];
}

/**
 * Pure non-destructive Master Update preview across all ACTIVE registered machines equipped
 * with components linked to `template`. Never mutates or overwrites existing/customized tasks.
 */
export function previewMasterUpdatePropagation(
  template: ICompTemplate,
  machines: IMachine[],
  warehouseItems: IWarehouseItem[],
  existingTasks: PreventiveTaskItem[]
): MasterUpdatePropagationPreview {
  const templateId = resolveCompTemplateId(template);
  const templateLabel = String(template?.libelle || templateId).trim();
  const templateTasksCount = Array.isArray(template?.default_pm_tasks)
    ? template.default_pm_tasks.length
    : 0;

  const activeMachines = filterActiveMachines(Array.isArray(machines) ? machines : []);
  const activeMachineMap = new Map<string, IMachine>();
  for (const m of activeMachines) {
    const code = resolveMachineCode(m).toUpperCase();
    if (code) activeMachineMap.set(code, m);
  }

  const matchedComponents = (Array.isArray(warehouseItems) ? warehouseItems : []).filter(
    (item) =>
      isWarehouseItemMatchingCompTemplate(item, template) &&
      isWarehouseComponentMountedOnMachine(item)
  );

  const tasksToCreate: PreventiveTaskItem[] = [];
  const machineSummaries: MasterUpdateMachineSummary[] = [];
  const affectedMachineCodes = new Set<string>();
  const seenCompMachinePairs = new Set<string>();

  let skippedExistingCount = 0;
  let protectedCustomizedCount = 0;

  const cumulativeExisting: PreventiveTaskItem[] = Array.isArray(existingTasks)
    ? [...existingTasks]
    : [];

  for (const item of matchedComponents) {
    const rawMachineRef = String(
      item.id_machine_registered ||
        (item as Record<string, unknown>).id_machine ||
        (item as Record<string, unknown>).machine_id ||
        ''
    )
      .trim()
      .toUpperCase();
    const machine = activeMachineMap.get(rawMachineRef);
    if (!machine) continue; // Archived or unknown machine: skip safely

    const machineCode = resolveMachineCode(machine);
    const componentId = resolveWarehouseComponentId(item);
    const pairKey = `${machineCode.toUpperCase()}::${componentId.toUpperCase()}`;
    if (seenCompMachinePairs.has(pairKey)) continue;
    seenCompMachinePairs.add(pairKey);

    affectedMachineCodes.add(machineCode.toUpperCase());

    const result = instantiatePmTasksFromCompTemplate(
      template,
      machine,
      item,
      cumulativeExisting
    );

    if (result.tasksToCreate.length > 0) {
      tasksToCreate.push(...result.tasksToCreate);
      cumulativeExisting.push(...result.tasksToCreate);
    }
    skippedExistingCount += result.skippedExistingCount;
    protectedCustomizedCount += result.protectedCustomizedCount;

    machineSummaries.push({
      machineCode,
      machineName: String(
        machine.designation || machine.nom_machine || machine.nom || machineCode
      ).trim(),
      zone: String(machine.id_zone_default || machine.id_zone || machine.zone || '').trim(),
      componentId,
      componentName: String(
        item.designation || (item as Record<string, unknown>).nom_composant || templateLabel
      ).trim(),
      tasksToAdd: result.tasksToCreate,
      skippedExistingCount: result.skippedExistingCount,
      protectedCustomizedCount: result.protectedCustomizedCount,
    });
  }

  return {
    templateId,
    templateLabel,
    templateTasksCount,
    affectedMachinesCount: affectedMachineCodes.size,
    matchedComponentsCount: machineSummaries.length,
    tasksToCreate,
    skippedExistingCount,
    protectedCustomizedCount,
    machineSummaries,
  };
}
