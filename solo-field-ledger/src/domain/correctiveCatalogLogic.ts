import {
  CorrectivePlaybookItem,
  CriticalityClass,
  IsoPmActivityCode,
  PreventiveStandardProcedure,
} from './types';
import {
  ISO_FAILURE_CAUSES,
  ISO_FAILURE_MODES,
  ISO_MAINTENANCE_ACTIONS,
  IsoFailureCauseDef,
  IsoFailureModeDef,
  IsoMaintenanceActionDef,
} from './isoCatalog';

export interface CorrectiveCatalogState {
  failureModes: IsoFailureModeDef[];
  failureCauses: IsoFailureCauseDef[];
  maintenanceActions: IsoMaintenanceActionDef[];
  playbooks: CorrectivePlaybookItem[];
  preventiveProcedures: PreventiveStandardProcedure[];
}

const LS_CORRECTIVE_CATALOG_KEY = 'gmao_custom_corrective_preventive_catalog_v1';

export const INITIAL_CORRECTIVE_PLAYBOOKS: ReadonlyArray<CorrectivePlaybookItem> = [
  {
    id: 'pb_iso_motor',
    code: 'PB-ELC-01',
    title: 'Défaut d’isolement moteur asynchrone 380V AC',
    failureModeCode: 'ISO',
    failureCauseCode: 'ISO_DEG',
    maintenanceActionCode: 'RPL',
    safetyLotoNote: 'Consignation Q0 + Cadenas LOTO + VAT 0V avant ouverture boîte à bornes.',
    standardSteps: [
      'Déconnecter les barrettes moteur et mesurer l’isolement phase/terre à 500V DC (seuil > 100 MΩ).',
      'Inspecter le serrage des cosses, l’état des presse-étoupes et la présence d’humidité/huile.',
      'Si isolement < 5 MΩ, déposer le moteur et ouvrir un Bon de Sortie Externe (SORT-EXT) vers bobinage.',
    ],
  },
  {
    id: 'pb_hyd_leak',
    code: 'PB-HYD-01',
    title: 'Fuite externe circuit hydraulique haute pression',
    failureModeCode: 'ELP',
    failureCauseCode: 'WEA',
    maintenanceActionCode: 'RPL',
    safetyLotoNote: 'Décompression complète des accumulateurs + manomètre à 0 bar avant desserrage.',
    standardSteps: [
      'Nettoyer la zone et localiser le point de fuite exact (flexible, joint de tige, raccord JIC/BSP).',
      'Purger la pression résiduelle, remplacer le flexible ou kit joints certifié SKU eCl@ss.',
      'Refaire le niveau d’huile ISO VG 46, purger l’air et tester en pression nominale 15 minutes.',
    ],
  },
  {
    id: 'pb_fuse_short',
    code: 'PB-ELC-02',
    title: 'Fusion fusibles de puissance suite court-circuit franc',
    failureModeCode: 'SHC',
    failureCauseCode: 'MCH',
    maintenanceActionCode: 'REP',
    safetyLotoNote: 'Déconnexion prise batterie / sectionneur principal + EPI arc électrique.',
    standardSteps: [
      'Ne jamais remplacer un fusible grillé sans contrôler la continuité aval à l’ohmmètre.',
      'Inspecter le cheminement des câbles (points de pincement, capots, colliers rompus).',
      'Refaire l’isolation/sertissage, poser fusible au calibre exact constructeur et mesurer le courant.',
    ],
  },
];

export const INITIAL_PREVENTIVE_PROCEDURES: ReadonlyArray<PreventiveStandardProcedure> = [
  {
    id: 'proc_mtr_ins',
    code: 'STD-MTR-01',
    assemblyCategory: 'Moteur Électrique',
    isoActivity: 'MON',
    strategy: 'CBM',
    title: 'Contrôle thermique, intensité 3 phases & isolement moteur',
    defaultFrequencyValue: 30,
    defaultFrequencyUnit: 'DAYS',
    machineCondition: 'RUNNING',
    acceptanceCriteria: 'T° carcasse < 70°C, déséquilibre phases < 5%, bruits roulements absents',
    steps: [
      'Mesurer le courant absorbé par phase (L1/L2/L3) à la pince ampèremétrique en charge.',
      'Relever la température paliers AV/AR au thermomètre IR ou caméra thermique.',
      'Nettoyer le capot ventilateur et vérifier le serrage des fixations châssis.',
    ],
  },
  {
    id: 'proc_hyd_oil',
    code: 'STD-HYD-01',
    assemblyCategory: 'Groupe Hydraulique',
    isoActivity: 'RPL',
    strategy: 'SYSTEMATIC',
    title: 'Remplacement cartouche filtre retour & contrôle huile ISO VG 46',
    defaultFrequencyValue: 500,
    defaultFrequencyUnit: 'HOURS',
    machineCondition: 'SHUTDOWN',
    acceptanceCriteria: 'Indicateur colmatage vert, huile limpide sans émulsion, T° < 55°C',
    steps: [
      'Consigner la centrale hydraulique et vérifier pression 0 bar.',
      'Remplacer la cartouche filtrante et contrôler l’absence de limaille métallique dans le bol.',
      'Contrôler le niveau d’huile au voyant et tester l’étanchéité après redémarrage.',
    ],
  },
  {
    id: 'proc_belt_lub',
    code: 'STD-TRN-01',
    assemblyCategory: 'Transmission & Paliers',
    isoActivity: 'LUB',
    strategy: 'SYSTEMATIC',
    title: 'Graissage paliers, tension courroies & alignement poulies',
    defaultFrequencyValue: 250,
    defaultFrequencyUnit: 'HOURS',
    machineCondition: 'SHUTDOWN',
    acceptanceCriteria: 'Flèche courroie conforme, absence de craquelures, graisse NLGI 2 propre',
    steps: [
      'Consigner l’entraînement et ouvrir le carter de protection.',
      'Vérifier l’usure des gorges, la tension et l’alignement des poulies à la règle.',
      'Injecter la dose prescrite de graisse haute température dans chaque graisseur.',
    ],
  },
  {
    id: 'proc_bat_48v',
    code: 'STD-BAT-01',
    assemblyCategory: 'Batterie & Chargeur 48V',
    isoActivity: 'INS',
    strategy: 'CBM',
    title: 'Inspection connectique Anderson, niveaux BFS & câbles puissance',
    defaultFrequencyValue: 14,
    defaultFrequencyUnit: 'DAYS',
    machineCondition: 'SHUTDOWN',
    acceptanceCriteria: 'Tension totale ≥ 48.5V, absence d’oxydation bornes, flotteurs BFS libres',
    steps: [
      'Contrôler visuellement l’isolant des câbles 48V DC et l’absence d’échauffement sur prise Anderson.',
      'Vérifier la circulation d’eau déminéralisée sur chaque bouchon de la rampe BFS.',
      'Mesurer la tension à vide et contrôler les fusibles 30A DC / 15A AC.',
    ],
  },
];

export function getDefaultCorrectiveCatalogState(): CorrectiveCatalogState {
  return {
    failureModes: [...ISO_FAILURE_MODES],
    failureCauses: [...ISO_FAILURE_CAUSES],
    maintenanceActions: [...ISO_MAINTENANCE_ACTIONS],
    playbooks: [...INITIAL_CORRECTIVE_PLAYBOOKS],
    preventiveProcedures: [...INITIAL_PREVENTIVE_PROCEDURES],
  };
}

const ALLOWED_MODE_CATEGORIES = new Set<IsoFailureModeDef['category']>([
  'ELECTRIQUE',
  'HYDRAULIQUE',
  'MECANIQUE',
  'SECURITE',
]);
const ALLOWED_CRITICALITIES = new Set<CriticalityClass>(['A', 'B', 'C']);
const ALLOWED_PM_ACTIVITIES = new Set<IsoPmActivityCode>([
  'INS',
  'MON',
  'LUB',
  'CLN',
  'ADJ',
  'RPL',
]);
const ALLOWED_STRATEGIES = new Set<PreventiveStandardProcedure['strategy']>([
  'SYSTEMATIC',
  'CBM',
]);
const ALLOWED_FREQ_UNITS = new Set<'DAYS' | 'HOURS' | 'CYCLES'>([
  'DAYS',
  'HOURS',
  'CYCLES',
]);
const ALLOWED_CONDITIONS = new Set<PreventiveStandardProcedure['machineCondition']>([
  'SHUTDOWN',
  'RUNNING',
]);

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function cleanText(val: unknown, fallback = '', maxLen = 500): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function cleanStringArray(val: unknown, maxItems = 40): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((entry) => cleanText(entry, '', 300))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function sanitizeCorrectiveCatalogState(input: unknown): CorrectiveCatalogState {
  const defaults = getDefaultCorrectiveCatalogState();
  if (!isPlainRecord(input)) return defaults;

  const sanitizeMode = (raw: unknown): IsoFailureModeDef | null => {
    if (!isPlainRecord(raw)) return null;
    const code = cleanText(raw.code, '', 32).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const label = cleanText(raw.label, '', 200);
    if (!code || !label) return null;
    const cat = cleanText(raw.category, 'MECANIQUE', 24) as IsoFailureModeDef['category'];
    const crit = cleanText(raw.defaultCriticality, 'B', 4) as CriticalityClass;
    return {
      code,
      label,
      category: ALLOWED_MODE_CATEGORIES.has(cat) ? cat : 'MECANIQUE',
      defaultCriticality: ALLOWED_CRITICALITIES.has(crit) ? crit : 'B',
      suggestedCauseCodes: cleanStringArray(raw.suggestedCauseCodes, 20),
    };
  };

  const sanitizeCause = (raw: unknown): IsoFailureCauseDef | null => {
    if (!isPlainRecord(raw)) return null;
    const code = cleanText(raw.code, '', 32).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const label = cleanText(raw.label, '', 200);
    if (!code || !label) return null;
    return {
      code,
      label,
      suggestedActionCodes: cleanStringArray(raw.suggestedActionCodes, 20),
    };
  };

  const sanitizeAction = (raw: unknown): IsoMaintenanceActionDef | null => {
    if (!isPlainRecord(raw)) return null;
    const code = cleanText(raw.code, '', 32).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const label = cleanText(raw.label, '', 200);
    if (!code || !label) return null;
    return { code, label };
  };

  const sanitizePlaybook = (raw: unknown): CorrectivePlaybookItem | null => {
    if (!isPlainRecord(raw)) return null;
    const id = cleanText(raw.id, '', 64);
    const code = cleanText(raw.code, '', 40);
    const title = cleanText(raw.title, '', 200);
    if (!id || !code || !title) return null;
    return {
      id,
      code,
      title,
      failureModeCode: cleanText(raw.failureModeCode, '', 32),
      failureCauseCode: cleanText(raw.failureCauseCode, '', 32),
      maintenanceActionCode: cleanText(raw.maintenanceActionCode, '', 32),
      safetyLotoNote: cleanText(raw.safetyLotoNote, '', 500),
      standardSteps: cleanStringArray(raw.standardSteps, 30),
      ...(raw.isCustom === true ? { isCustom: true } : {}),
    };
  };

  const sanitizeProcedure = (raw: unknown): PreventiveStandardProcedure | null => {
    if (!isPlainRecord(raw)) return null;
    const id = cleanText(raw.id, '', 64);
    const code = cleanText(raw.code, '', 40);
    const title = cleanText(raw.title, '', 200);
    if (!id || !code || !title) return null;
    const isoActivity = cleanText(raw.isoActivity, 'INS', 16) as IsoPmActivityCode;
    const strategy = cleanText(raw.strategy, 'SYSTEMATIC', 20) as PreventiveStandardProcedure['strategy'];
    const unit = cleanText(raw.defaultFrequencyUnit, 'DAYS', 16) as 'DAYS' | 'HOURS' | 'CYCLES';
    const condition = cleanText(raw.machineCondition, 'SHUTDOWN', 16) as PreventiveStandardProcedure['machineCondition'];
    const freqNum = Number(raw.defaultFrequencyValue);
    return {
      id,
      code,
      assemblyCategory: cleanText(raw.assemblyCategory, 'Assemblage Standard', 120),
      isoActivity: ALLOWED_PM_ACTIVITIES.has(isoActivity) ? isoActivity : 'INS',
      strategy: ALLOWED_STRATEGIES.has(strategy) ? strategy : 'SYSTEMATIC',
      title,
      defaultFrequencyValue: Number.isFinite(freqNum) && freqNum >= 1 ? Math.round(freqNum) : 30,
      defaultFrequencyUnit: ALLOWED_FREQ_UNITS.has(unit) ? unit : 'DAYS',
      machineCondition: ALLOWED_CONDITIONS.has(condition) ? condition : 'SHUTDOWN',
      acceptanceCriteria: cleanText(raw.acceptanceCriteria, '', 300),
      steps: cleanStringArray(raw.steps, 30),
      ...(raw.isCustom === true ? { isCustom: true } : {}),
    };
  };

  const mapValid = <T,>(arr: unknown, fn: (item: unknown) => T | null, fallback: T[]): T[] => {
    if (!Array.isArray(arr)) return fallback;
    const cleaned = arr.map(fn).filter((v): v is T => v !== null);
    return cleaned.length > 0 ? cleaned : fallback;
  };

  return {
    failureModes: mapValid(input.failureModes, sanitizeMode, defaults.failureModes),
    failureCauses: mapValid(input.failureCauses, sanitizeCause, defaults.failureCauses),
    maintenanceActions: mapValid(input.maintenanceActions, sanitizeAction, defaults.maintenanceActions),
    playbooks: mapValid(input.playbooks, sanitizePlaybook, defaults.playbooks),
    preventiveProcedures: mapValid(
      input.preventiveProcedures,
      sanitizeProcedure,
      defaults.preventiveProcedures
    ),
  };
}

export function loadCorrectiveCatalogState(): CorrectiveCatalogState {
  const defaults = getDefaultCorrectiveCatalogState();
  try {
    const raw = localStorage.getItem(LS_CORRECTIVE_CATALOG_KEY);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    return sanitizeCorrectiveCatalogState(parsed);
  } catch {
    return defaults;
  }
}

export function saveCorrectiveCatalogState(state: CorrectiveCatalogState): void {
  try {
    const sanitized = sanitizeCorrectiveCatalogState(state);
    localStorage.setItem(LS_CORRECTIVE_CATALOG_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore storage quota failure
  }
}

export function addFailureModeToCatalog(
  state: CorrectiveCatalogState,
  input: {
    code: string;
    label: string;
    category: IsoFailureModeDef['category'];
    defaultCriticality: CriticalityClass;
  }
): { ok: true; state: CorrectiveCatalogState } | { ok: false; error: string } {
  const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const label = input.label.trim();
  if (!code || code.length < 2) {
    return { ok: false, error: 'Le code mode ISO doit contenir au moins 2 caractères (ex: BRK).' };
  }
  if (!label) {
    return { ok: false, error: 'Le libellé du mode de défaillance est obligatoire.' };
  }
  if (state.failureModes.some((m) => m.code === code)) {
    return { ok: false, error: `Le code mode « ${code} » existe déjà dans le catalogue.` };
  }
  return {
    ok: true,
    state: {
      ...state,
      failureModes: [
        ...state.failureModes,
        {
          code,
          label: label.includes(`(${code})`) ? label : `${label} (${code})`,
          category: input.category,
          defaultCriticality: input.defaultCriticality,
          suggestedCauseCodes: ['WEA', 'MCH'],
        },
      ],
    },
  };
}

export function addFailureCauseToCatalog(
  state: CorrectiveCatalogState,
  input: {
    code: string;
    label: string;
    linkedModes: string[];
  }
): { ok: true; state: CorrectiveCatalogState } | { ok: false; error: string } {
  const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const label = input.label.trim();
  if (!code || code.length < 2) {
    return { ok: false, error: 'Le code cause doit contenir au moins 2 caractères.' };
  }
  if (!label) {
    return { ok: false, error: 'Le libellé de la cause racine est obligatoire.' };
  }
  if (state.failureCauses.some((c) => c.code === code)) {
    return { ok: false, error: `Le code cause « ${code} » existe déjà.` };
  }
  return {
    ok: true,
    state: {
      ...state,
      failureCauses: [
        ...state.failureCauses,
        {
          code,
          label: label.includes(`(${code})`) ? label : `${label} (${code})`,
          suggestedActionCodes:
            input.linkedModes.length > 0 ? input.linkedModes : ['REP', 'RPL'],
        },
      ],
    },
  };
}

export function addMaintenanceActionToCatalog(
  state: CorrectiveCatalogState,
  input: { code: string; label: string }
): { ok: true; state: CorrectiveCatalogState } | { ok: false; error: string } {
  const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const label = input.label.trim();
  if (!code || code.length < 2) {
    return { ok: false, error: 'Le code action doit contenir au moins 2 caractères.' };
  }
  if (!label) {
    return { ok: false, error: 'Le libellé de l’action est obligatoire.' };
  }
  if (state.maintenanceActions.some((a) => a.code === code)) {
    return { ok: false, error: `Le code action « ${code} » existe déjà.` };
  }
  return {
    ok: true,
    state: {
      ...state,
      maintenanceActions: [...state.maintenanceActions, { code, label }],
    },
  };
}

export function addPreventiveProcedureToCatalog(
  state: CorrectiveCatalogState,
  input: {
    assemblyCategory: string;
    isoActivity: IsoPmActivityCode;
    strategy: PreventiveStandardProcedure['strategy'];
    title: string;
    defaultFrequencyValue: number;
    defaultFrequencyUnit: 'DAYS' | 'HOURS' | 'CYCLES';
    machineCondition: PreventiveStandardProcedure['machineCondition'];
    acceptanceCriteria: string;
    steps: string[];
  }
): { ok: true; state: CorrectiveCatalogState; created: PreventiveStandardProcedure } | { ok: false; error: string } {
  const title = input.title.trim();
  const assemblyCategory = input.assemblyCategory.trim() || 'Assemblage Standard';
  if (!title) {
    return { ok: false, error: 'Le titre de la procédure préventive est obligatoire.' };
  }
  const seq = state.preventiveProcedures.length + 1;
  const created: PreventiveStandardProcedure = {
    id: `proc_custom_${Date.now()}`,
    code: `STD-${input.isoActivity}-${String(seq).padStart(2, '0')}`,
    assemblyCategory,
    isoActivity: input.isoActivity,
    strategy: input.strategy,
    title,
    defaultFrequencyValue: Math.max(1, input.defaultFrequencyValue || 30),
    defaultFrequencyUnit: input.defaultFrequencyUnit,
    machineCondition: input.machineCondition,
    acceptanceCriteria: input.acceptanceCriteria.trim() || 'Conforme aux tolérances constructeur',
    steps: input.steps.map((s) => s.trim()).filter(Boolean),
    isCustom: true,
  };
  return {
    ok: true,
    created,
    state: {
      ...state,
      preventiveProcedures: [created, ...state.preventiveProcedures],
    },
  };
}
