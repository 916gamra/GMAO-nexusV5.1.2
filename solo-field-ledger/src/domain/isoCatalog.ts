import {
  CriticalityClass,
  EngineeringRecord,
  IsoPmActivityCode,
  Machine,
  MachineBomNode,
  MachineConditionType,
  MachinePmPlanItem,
  MachineSubSystemCode,
  PmStrategyType,
  SparePartCatalogueItem,
  SparePartDomainPrefix,
} from './types';
import { createUniqueId, parseDurationToMinutes } from './ledgerLogic';
import { computeRecordEn13306Breakdown } from './en13306HoldLogic';

export interface SubSystemMeta {
  code: MachineSubSystemCode;
  shortCode: 'CTRL' | 'PWR' | 'MECH';
  label: string;
   metaphor: string;
  description: string;
  badgeClass: string;
}

export const MACHINE_SUBSYSTEMS: Record<MachineSubSystemCode, SubSystemMeta> = {
  'SYS-CTRL': {
    code: 'SYS-CTRL',
    shortCode: 'CTRL',
    label: 'Système de Commande & Sécurité',
    metaphor: 'Cerveau & Nerfs',
    description: 'Automate PLC, armoire électrique, chaîne E-Stop, commande bimanuelle, capteurs.',
    badgeClass: 'bg-sky-50 text-[#0369A1] border-sky-200',
  },
  'SYS-PWR': {
    code: 'SYS-PWR',
    shortCode: 'PWR',
    label: 'Système de Puissance & Actionnement',
    metaphor: 'Muscles & Énergie',
    description: 'Moteurs 380V, batterie/chargeur 48V, centrale hydraulique, vérins, pneumatique.',
    badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200',
  },
  'SYS-MECH': {
    code: 'SYS-MECH',
    shortCode: 'MECH',
    label: 'Structure, Cinématique & Châssis',
    metaphor: 'Corps & Cinématique',
    description: 'Bâti, mât de levage, volant d’inertie, matrice de poinçonnage, guidages, carters.',
    badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200',
  },
};

export interface IsoFailureModeDef {
  code: string;
  label: string;
  category: 'ELECTRIQUE' | 'HYDRAULIQUE' | 'MECANIQUE' | 'SECURITE';
  defaultCriticality: CriticalityClass;
  suggestedCauseCodes: string[];
}

export const ISO_FAILURE_MODES: readonly IsoFailureModeDef[] = [
  {
    code: 'SHC',
    label: 'Court-circuit franc / Fusion protection (SHC)',
    category: 'ELECTRIQUE',
    defaultCriticality: 'A',
    suggestedCauseCodes: ['MCH', 'ISO_DEG', 'OVL'],
  },
  {
    code: 'ISO',
    label: 'Défaut d’isolement / Courant de fuite masse (ISO)',
    category: 'ELECTRIQUE',
    defaultCriticality: 'A',
    suggestedCauseCodes: ['MNT', 'ISO_DEG', 'CNT'],
  },
  {
    code: 'FTS',
    label: 'Refus de démarrage / Arrêt complet (FTS)',
    category: 'ELECTRIQUE',
    defaultCriticality: 'A',
    suggestedCauseCodes: ['ISO_DEG', 'OVL', 'WEA'],
  },
  {
    code: 'OVH',
    label: 'Échauffement thermique excessif (OVH)',
    category: 'ELECTRIQUE',
    defaultCriticality: 'B',
    suggestedCauseCodes: ['MNT', 'CNT', 'LUB', 'OVL'],
  },
  {
    code: 'ELP',
    label: 'Fuite externe fluide / Déséquilibre niveau (ELP)',
    category: 'HYDRAULIQUE',
    defaultCriticality: 'B',
    suggestedCauseCodes: ['WEA', 'MCH', 'FAT'],
  },
  {
    code: 'VIB',
    label: 'Vibration / Bruit mécanique anormal (VIB)',
    category: 'MECANIQUE',
    defaultCriticality: 'B',
    suggestedCauseCodes: ['WEA', 'LUB', 'MIS'],
  },
  {
    code: 'SAF',
    label: 'Défaut chaîne de sécurité / Blocage sous pression (SAF)',
    category: 'SECURITE',
    defaultCriticality: 'A',
    suggestedCauseCodes: ['DSN', 'MNT', 'WEA'],
  },
] as const;

export interface IsoFailureCauseDef {
  code: string;
  label: string;
  suggestedActionCodes: string[];
}

export const ISO_FAILURE_CAUSES: readonly IsoFailureCauseDef[] = [
  {
    code: 'MCH',
    label: 'Cisaillement / Écrasement mécanique (MCH)',
    suggestedActionCodes: ['REP', 'RPL', 'LOTO'],
  },
  {
    code: 'MNT',
    label: 'Montage non conforme / Piquage sauvage (MNT)',
    suggestedActionCodes: ['LOTO', 'REP', 'RPL'],
  },
  {
    code: 'WEA',
    label: 'Usure normale en service / Vieillissement (WEA)',
    suggestedActionCodes: ['RPL', 'ADJ'],
  },
  {
    code: 'CNT',
    label: 'Empoussièrement conducteur / Colmatage (CNT)',
    suggestedActionCodes: ['CLN', 'RPL'],
  },
  {
    code: 'LUB',
    label: 'Défaut de lubrification / Graissage insuffisant (LUB)',
    suggestedActionCodes: ['LUB', 'RPL'],
  },
  {
    code: 'OVL',
    label: 'Surcharge électrique ou mécanique (OVL)',
    suggestedActionCodes: ['RPL', 'ADJ'],
  },
  {
    code: 'DSN',
    label: 'Vice d’architecture / Logique E-Stop incomplète (DSN)',
    suggestedActionCodes: ['RET', 'LOTO', 'ADJ'],
  },
  {
    code: 'ISO_DEG',
    label: 'Dégradation diélectrique / Isolant à nu (ISO_DEG)',
    suggestedActionCodes: ['REP', 'RPL'],
  },
  {
    code: 'MIS',
    label: 'Désalignement / Desserrage mécanique (MIS)',
    suggestedActionCodes: ['ADJ', 'REP'],
  },
  {
    code: 'FAT',
    label: 'Fatigue cyclique / Vieillissement élastomère ou métal (FAT)',
    suggestedActionCodes: ['RPL', 'REP'],
  },
] as const;

export interface IsoMaintenanceActionDef {
  code: string;
  label: string;
}

export const ISO_MAINTENANCE_ACTIONS: readonly IsoMaintenanceActionDef[] = [
  { code: 'RPL', label: 'Remplacement composant / pièce de rechange (RPL)' },
  { code: 'REP', label: 'Réfection isolation / Sertissage / Réparation (REP)' },
  { code: 'LOTO', label: 'Consignation LOTO & Dépose circuit dangereux (LOTO)' },
  { code: 'ADJ', label: 'Réglage, Tarage pression & Équilibrage niveaux (ADJ)' },
  { code: 'CLN', label: 'Dépoussiérage air sec & Nettoyage technique (CLN)' },
  { code: 'LUB', label: 'Lubrification corrective & Appoint graisse/huile (LUB)' },
  { code: 'RET', label: 'Rétrofit électrohydraulique / électropneumatique (RET)' },
] as const;

export const ISO_PM_ACTIVITY_META: Record<
  IsoPmActivityCode,
  { code: IsoPmActivityCode; label: string; badgeClass: string }
> = {
  INS: {
    code: 'INS',
    label: 'Inspection visuelle & sensorielle (INS)',
    badgeClass: 'bg-sky-50 text-[#0369A1] border-sky-200',
  },
  MON: {
    code: 'MON',
    label: 'Mesure & Monitoring métrologique (MON)',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  LUB: {
    code: 'LUB',
    label: 'Lubrification & Graissage (LUB)',
    badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200',
  },
  CLN: {
    code: 'CLN',
    label: 'Nettoyage & Soufflage technique (CLN)',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  ADJ: {
    code: 'ADJ',
    label: 'Ajustement, Tarage & Calibration (ADJ)',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  RPL: {
    code: 'RPL',
    label: 'Remplacement préventif systématique (RPL)',
    badgeClass: 'bg-emerald-50 text-[#047857] border-emerald-200',
  },
};

export interface AssemblyTemplatePmSeed {
  taskSuffix: string;
  isoActivity: IsoPmActivityCode;
  strategy: PmStrategyType;
  title: string;
  frequencyValue: number;
  frequencyUnit: 'DAYS' | 'HOURS' | 'CYCLES';
  machineCondition: MachineConditionType;
  acceptanceCriteriaTemplate: string;
  defaultSparePartSku?: string;
}

export interface AssemblyTemplate {
  id: string;
  name: string;
  category: string;
  defaultSubSystem: MachineSubSystemCode;
  tagPrefix: string; // e.g. 'M', 'CHR', 'HYD', 'CYL', 'SAF'
  defaultCriticality: CriticalityClass;
  attributeFields: Array<{ key: string; label: string; placeholder: string; defaultValue: string }>;
  defaultSubUnits: string[];
  defaultSparePartSkus: string[];
  allowedFailureModeCodes: string[];
  inheritedPmTasks: AssemblyTemplatePmSeed[];
}

export const ASSEMBLY_TEMPLATES: readonly AssemblyTemplate[] = [
  {
    id: 'TPL-CHR-48V',
    name: 'Chargeur & Batterie Traction 48V DC + Rampe BFS',
    category: 'Énergie & Traction 48V',
    defaultSubSystem: 'SYS-PWR',
    tagPrefix: 'CHR',
    defaultCriticality: 'A',
    attributeFields: [
      { key: 'Tension nominale', label: 'Tension nominale', placeholder: '48V DC (24x 2V)', defaultValue: '48V DC (24 éléments 2V)' },
      { key: 'Fusibles DC', label: 'Calibre Fusibles DC', placeholder: '2x 30A DC Forme U', defaultValue: '2x 30A DC (Forme U)' },
      { key: 'Fusible AC', label: 'Calibre Fusible Primaire AC', placeholder: '1x 15A AC', defaultValue: '1x 15A AC' },
      { key: 'Connectique', label: 'Connecteur Puissance', placeholder: 'Anderson SB175', defaultValue: 'Anderson SB175 48V' },
    ],
    defaultSubUnits: [
      'Câbles de puissance Batterie / Prise',
      'Circuit de protection Chargeur 48V (Fusibles DC/AC)',
      'Carte électronique de régulation (PCB)',
      'Système de remplissage centralisé (BFS)',
    ],
    defaultSparePartSkus: ['20-04-0001', '20-04-0002', '30-05-0001'],
    allowedFailureModeCodes: ['SHC', 'ISO', 'ELP', 'OVH', 'FTS'],
    inheritedPmTasks: [
      {
        taskSuffix: 'MON-01',
        isoActivity: 'MON',
        strategy: 'CBM',
        title: 'Contrôle densité électrolyte (24 éléments 2V) & isolement câbles châssis',
        frequencyValue: 90,
        frequencyUnit: 'DAYS',
        machineCondition: 'SHUTDOWN',
        acceptanceCriteriaTemplate: 'Densité 1.27–1.29 kg/l à 20°C · Isolement > 50 MΩ sous 500V DC · Tension {{Tension nominale}}',
      },
      {
        taskSuffix: 'INS-02',
        isoActivity: 'INS',
        strategy: 'SYSTEMATIC',
        title: 'Inspection anti-cisaillement câbles coffre batterie & flotteurs BFS',
        frequencyValue: 30,
        frequencyUnit: 'DAYS',
        machineCondition: 'SHUTDOWN',
        acceptanceCriteriaTemplate: 'Aucun pincement sous capot · Bouchons BFS étanches · Fusibles {{Fusibles DC}} intacts',
        defaultSparePartSku: '30-05-0001',
      },
      {
        taskSuffix: 'CLN-03',
        isoActivity: 'CLN',
        strategy: 'SYSTEMATIC',
        title: 'Dépoussiérage air sec régulé PCB chargeur & neutralisation sulfatation cosses',
        frequencyValue: 250,
        frequencyUnit: 'HOURS',
        machineCondition: 'SHUTDOWN',
        acceptanceCriteriaTemplate: 'Absence poussière conductrice sur PCB et pont redresseur',
      },
    ],
  },
  {
    id: 'TPL-MTR-3PH',
    name: 'Moteur Électrique Asynchrone Triphasé 380V AC',
    category: 'Motorisation Électrique',
    defaultSubSystem: 'SYS-PWR',
    tagPrefix: 'M',
    defaultCriticality: 'A',
    attributeFields: [
      { key: 'Puissance', label: 'Puissance nominale', placeholder: '5.5 kW', defaultValue: '5.5 kW' },
      { key: 'Tension', label: 'Tension alimentation', placeholder: '380V AC 50Hz', defaultValue: '380V AC Triphasé 50Hz' },
      { key: 'Courant In', label: 'Courant nominal (In)', placeholder: '11.5 A', defaultValue: '11.5 A' },
      { key: 'Terminaison', label: 'Terminaison boîte à bornes', placeholder: 'Cosses tubulaires à œil', defaultValue: 'Cosses tubulaires à œil serties' },
    ],
    defaultSubUnits: [
      'Boîte à Bornes Moteur (380V AC)',
      'Enroulements Stator',
      'Roulements Avant / Arrière',
      'Châssis / Liaison Équipotentielle Terre',
    ],
    defaultSparePartSkus: ['20-03-0001', '10-01-0001', '10-02-0014'],
    allowedFailureModeCodes: ['ISO', 'OVH', 'VIB', 'SHC', 'FTS'],
    inheritedPmTasks: [
      {
        taskSuffix: 'MON-01',
        isoActivity: 'MON',
        strategy: 'CBM',
        title: 'Vérification VAT 0.0V masse châssis, isolement enroulements & courant absorbé',
        frequencyValue: 30,
        frequencyUnit: 'DAYS',
        machineCondition: 'RUNNING',
        acceptanceCriteriaTemplate: 'Tension fuite bâti = 0.0 V AC · Courant < {{Courant In}} · Température < 70°C',
      },
      {
        taskSuffix: 'INS-02',
        isoActivity: 'INS',
        strategy: 'SYSTEMATIC',
        title: 'Contrôle serrage cosses à œil boîte à bornes & absence piquage auxiliaire',
        frequencyValue: 180,
        frequencyUnit: 'DAYS',
        machineCondition: 'SHUTDOWN',
        acceptanceCriteriaTemplate: 'Terminaison {{Terminaison}} sans brin nu ni échauffement',
        defaultSparePartSku: '20-03-0001',
      },
      {
        taskSuffix: 'LUB-03',
        isoActivity: 'LUB',
        strategy: 'SYSTEMATIC',
        title: 'Graissage roulements moteur & contrôle tension courroie entraînement',
        frequencyValue: 1000,
        frequencyUnit: 'HOURS',
        machineCondition: 'SHUTDOWN',
        acceptanceCriteriaTemplate: 'Vibration < 2.8 mm/s · Roulements étanches sans jeu axial',
        defaultSparePartSku: '10-01-0001',
      },
    ],
  },
  {
    id: 'TPL-HYD-GRP',
    name: 'Centrale Hydraulique & Vérins Opposés Haute Pression',
    category: 'Hydraulique Industrielle',
    defaultSubSystem: 'SYS-PWR',
    tagPrefix: 'HYD',
    defaultCriticality: 'A',
    attributeFields: [
      { key: 'Pression tarage', label: 'Pression nominale tarage', placeholder: '180 bar', defaultValue: '180 bar' },
      { key: 'Fluide', label: 'Huile hydraulique', placeholder: 'HM ISO VG 46', defaultValue: 'HM ISO VG 46' },
      { key: 'Filtration', label: 'Filtration ligne retour', placeholder: '10 µm absolu', defaultValue: '10 µm absolu' },
    ],
    defaultSubUnits: [
      'Limiteur de pression & Bloc foré (Prise Minimess)',
      'Filtre ligne retour 10 µm',
      'Distributeur électrohydraulique Avance / Recul',
      'Vérins opposés & Joints de tige',
    ],
    defaultSparePartSkus: ['30-01-0001', '30-02-0001'],
    allowedFailureModeCodes: ['ELP', 'SAF', 'OVH', 'FTS'],
    inheritedPmTasks: [
      {
        taskSuffix: 'MON-01',
        isoActivity: 'MON',
        strategy: 'CBM',
        title: 'Contrôle manomètre étalon Minimess du limiteur de pression & température bain',
        frequencyValue: 30,
        frequencyUnit: 'DAYS',
        machineCondition: 'RUNNING',
        acceptanceCriteriaTemplate: 'Pression tarage = {{Pression tarage}} ± 5 bar · Température huile {{Fluide}} < 55°C',
      },
      {
        taskSuffix: 'RPL-02',
        isoActivity: 'RPL',
        strategy: 'SYSTEMATIC',
        title: 'Remplacement cartouche filtrante ligne retour & purge air vérins opposés',
        frequencyValue: 500,
        frequencyUnit: 'HOURS',
        machineCondition: 'SHUTDOWN',
        acceptanceCriteriaTemplate: 'Décompression 0 bar vérifiée · Cartouche {{Filtration}} neuve · Absence émulsion',
        defaultSparePartSku: '30-01-0001',
      },
    ],
  },
  {
    id: 'TPL-SAFE-CMD',
    name: 'Chaîne de Sécurité E-Stop Auto-Retraction & Bimanuelle EN ISO 16092',
    category: 'Sécurité Machine & Automatisme',
    defaultSubSystem: 'SYS-CTRL',
    tagPrefix: 'SAF',
    defaultCriticality: 'A',
    attributeFields: [
      { key: 'Norme', label: 'Norme de référence', placeholder: 'EN ISO 16092 / EN ISO 13851', defaultValue: 'EN ISO 16092 / EN ISO 13851 Type III-C' },
      { key: 'Simultanéité', label: 'Tolérance simultanéité bimanuelle', placeholder: '≤ 500 ms', defaultValue: '≤ 500 ms (0.5 s)' },
      { key: 'Logique E-Stop', label: 'Séquence Arrêt d’Urgence', placeholder: 'Auto-Retraction + Coupure pompe', defaultValue: 'Inversion distributeur + Retrait vérins + Coupure pompe' },
    ],
    defaultSubUnits: [
      'Relais de sécurité & Logique Auto-Retraction',
      'Pupitre Commande Bimanuelle Synchrone',
      'Capteur Fin de Course Arrière / Came (Anti-Répétition)',
      'Ancien Circuit Auxiliaire / Transformateur',
    ],
    defaultSparePartSkus: ['20-02-0001', '20-05-0001'],
    allowedFailureModeCodes: ['SAF', 'ISO', 'SHC', 'FTS'],
    inheritedPmTasks: [
      {
        taskSuffix: 'MON-01',
        isoActivity: 'MON',
        strategy: 'CBM',
        title: 'Essai chronométré simultanéité bimanuelle & test dégagement automatique E-Stop',
        frequencyValue: 30,
        frequencyUnit: 'DAYS',
        machineCondition: 'RUNNING',
        acceptanceCriteriaTemplate: 'Simultanéité {{Simultanéité}} · Séquence {{Logique E-Stop}} validée en < 2.5s',
      },
      {
        taskSuffix: 'INS-02',
        isoActivity: 'INS',
        strategy: 'SYSTEMATIC',
        title: 'Contrôle cycle unique Anti-Répétition sur capteur fin de course à came',
        frequencyValue: 60,
        frequencyUnit: 'DAYS',
        machineCondition: 'RUNNING',
        acceptanceCriteriaTemplate: 'Interdiction stricte de second cycle si boutons maintenus appuyés ({{Norme}})',
      },
    ],
  },
  {
    id: 'TPL-MECH-DRV',
    name: 'Cinématique de Levage, Mât Duplex & Volant d’Inertie',
    category: 'Cinématique & Structure Mécanique',
    defaultSubSystem: 'SYS-MECH',
    tagPrefix: 'DRV',
    defaultCriticality: 'B',
    attributeFields: [
      { key: 'Organe', label: 'Sous-ensemble mécanique', placeholder: 'Mât duplex & chaînes levage', defaultValue: 'Mât duplex, chaînes & galets de guidage' },
      { key: 'Lubrifiant', label: 'Graisse haute pression', placeholder: 'Graisse EP2 Lithium', defaultValue: 'Graisse haute pression EP2 + Graisse neutre cosses' },
    ],
    defaultSubUnits: [
      'Chaînes de levage & Galets de mât duplex',
      'Capot métallique coffre batterie & Charnière',
      'Embrayage mécanique / Tringlerie pédale',
    ],
    defaultSparePartSkus: ['10-02-0014', '10-01-0001'],
    allowedFailureModeCodes: ['VIB', 'ELP', 'FTS'],
    inheritedPmTasks: [
      {
        taskSuffix: 'LUB-01',
        isoActivity: 'LUB',
        strategy: 'SYSTEMATIC',
        title: 'Graissage haute pression chaînes de levage, chemins de galets & articulations',
        frequencyValue: 250,
        frequencyUnit: 'HOURS',
        machineCondition: 'SHUTDOWN',
        acceptanceCriteriaTemplate: 'Calage mécanique obligatoire · Lubrification complète ({{Lubrifiant}})',
      },
    ],
  },
] as const;

/**
 * Generates canonical eCl@ss / ISO 8000 Short Description from the 4 Noun-Modifier layers.
 */
export function buildCanonicalShortDescription(
  groupNoun: string,
  typeModifier: string,
  designationSpecs: string,
  oemStandard?: string
): string {
  const parts = [
    groupNoun.trim().toUpperCase(),
    typeModifier.trim().toUpperCase(),
    designationSpecs.trim().toUpperCase(),
  ].filter(Boolean);
  if (oemStandard && oemStandard.trim()) {
    parts.push(oemStandard.trim().toUpperCase());
  }
  return parts.join(', ');
}

const GROUP_SUBCODE_MAP: Record<string, string> = {
  ROULEMENT: '01',
  COURROIE: '02',
  VIS: '03',
  CAPTEUR: '02',
  COSSE: '03',
  FUSIBLE: '04',
  RELAIS: '05',
  'CARTOUCHE FILTRE': '01',
  'KIT JOINTS': '02',
  'BOUCHON BFS': '05',
};

/**
 * Generates structured 8-digit warehouse SKU (e.g. "10-02-0014" or "20-04-0003") following UNSPSC / eCl@ss rules.
 */
export function generateNextSparePartSku(
  domainPrefix: SparePartDomainPrefix,
  groupNoun: string,
  existingParts: ReadonlyArray<SparePartCatalogueItem>
): string {
  const normalizedGroup = groupNoun.trim().toUpperCase();
  const subCode = GROUP_SUBCODE_MAP[normalizedGroup] || '09';
  const prefix = `${domainPrefix}-${subCode}-`;

  let maxSeq = 0;
  for (const item of existingParts) {
    if (item.sku.startsWith(prefix)) {
      const seqStr = item.sku.slice(prefix.length);
      const num = parseInt(seqStr, 10);
      if (!Number.isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export const INITIAL_SPARE_PARTS_CATALOGUE: SparePartCatalogueItem[] = [
  {
    sku: '20-04-0001',
    domainPrefix: '20',
    groupNoun: 'FUSIBLE',
    typeModifier: 'DC FORME U',
    designationSpecs: '30A - 80V DC (SORTIE REDRESSEUR)',
    oemStandard: 'DIN 43560 / CHARGEUR 48V',
    shortDescription: 'FUSIBLE, DC FORME U, 30A - 80V DC (SORTIE REDRESSEUR), DIN 43560 / CHARGEUR 48V',
    warehouseBin: 'Zone 20 - Rack 04 - Bin 0001',
    stockQty: 6,
    reorderPoint: 4,
    criticality: 'A',
    linkedMachineTags: ['ELV06-PWR-CHR01'],
  },
  {
    sku: '20-04-0002',
    domainPrefix: '20',
    groupNoun: 'FUSIBLE',
    typeModifier: 'AC CARTOUCHE PRIMAIRE',
    designationSpecs: '15A - 400V AC (ENTRÉE TRANSFO)',
    oemStandard: 'IEC 60269 gG 10x38',
    shortDescription: 'FUSIBLE, AC CARTOUCHE PRIMAIRE, 15A - 400V AC (ENTRÉE TRANSFO), IEC 60269 GG 10X38',
    warehouseBin: 'Zone 20 - Rack 04 - Bin 0002',
    stockQty: 5,
    reorderPoint: 2,
    criticality: 'A',
    linkedMachineTags: ['ELV06-PWR-CHR01'],
  },
  {
    sku: '30-05-0001',
    domainPrefix: '30',
    groupNoun: 'BOUCHON BFS',
    typeModifier: 'A FLOTTEUR AUTOMATIQUE',
    designationSpecs: 'CELLULE 2V TRACTION (REMPLISSAGE CENTRALISÉ)',
    oemStandard: 'BFS-2V-STD',
    shortDescription: 'BOUCHON BFS, A FLOTTEUR AUTOMATIQUE, CELLULE 2V TRACTION (REMPLISSAGE CENTRALISÉ), BFS-2V-STD',
    warehouseBin: 'Zone 30 - Rack 05 - Bin 0001',
    stockQty: 4,
    reorderPoint: 2,
    criticality: 'B',
    linkedMachineTags: ['ELV06-PWR-CHR01'],
  },
  {
    sku: '20-03-0001',
    domainPrefix: '20',
    groupNoun: 'COSSE',
    typeModifier: 'TUBULAIRE A OEIL SERTIE',
    designationSpecs: 'CUIVRE ÉTAMÉ M6 - 6mm² (BORNES MOTEUR 380V)',
    oemStandard: 'DIN 46235',
    shortDescription: 'COSSE, TUBULAIRE A OEIL SERTIE, CUIVRE ÉTAMÉ M6 - 6MM² (BORNES MOTEUR 380V), DIN 46235',
    warehouseBin: 'Zone 20 - Rack 03 - Bin 0001',
    stockQty: 25,
    reorderPoint: 10,
    criticality: 'A',
    linkedMachineTags: ['PRM11-PWR-M01'],
  },
  {
    sku: '30-01-0001',
    domainPrefix: '30',
    groupNoun: 'CARTOUCHE FILTRE',
    typeModifier: 'HYDRAULIQUE LIGNE RETOUR',
    designationSpecs: '10 µm ABSOLU - BETA > 200',
    oemStandard: 'ISO 16889 / HYDAC 10µM',
    shortDescription: 'CARTOUCHE FILTRE, HYDRAULIQUE LIGNE RETOUR, 10 µM ABSOLU - BETA > 200, ISO 16889 / HYDAC 10µM',
    warehouseBin: 'Zone 30 - Rack 01 - Bin 0001',
    stockQty: 3,
    reorderPoint: 2,
    criticality: 'A',
    linkedMachineTags: ['POI04-PWR-HYD01'],
  },
  {
    sku: '10-01-0001',
    domainPrefix: '10',
    groupNoun: 'ROULEMENT',
    typeModifier: 'A BILLES ETANCHE',
    designationSpecs: '6205-2RS - 25x52x15mm',
    oemStandard: 'SKF 6205-2RS1 / ISO 15',
    shortDescription: 'ROULEMENT, A BILLES ETANCHE, 6205-2RS - 25X52X15MM, SKF 6205-2RS1 / ISO 15',
    warehouseBin: 'Zone 10 - Rack 01 - Bin 0001',
    stockQty: 8,
    reorderPoint: 4,
    criticality: 'A',
    linkedMachineTags: ['PRM11-PWR-M01'],
  },
  {
    sku: '10-02-0014',
    domainPrefix: '10',
    groupNoun: 'COURROIE',
    typeModifier: 'TRAPEZOIDALE',
    designationSpecs: 'PROFIL A - 13x8mm - L:940mm (A37)',
    oemStandard: 'GATES A37 / DIN 2215',
    shortDescription: 'COURROIE, TRAPEZOIDALE, PROFIL A - 13X8MM - L:940MM (A37), GATES A37 / DIN 2215',
    warehouseBin: 'Zone 10 - Rack 02 - Bin 0014',
    stockQty: 4,
    reorderPoint: 2,
    criticality: 'B',
    linkedMachineTags: ['PRM11-PWR-M01', 'PRM11-MECH-DRV01'],
  },
  {
    sku: '20-05-0001',
    domainPrefix: '20',
    groupNoun: 'RELAIS',
    typeModifier: 'SECURITE BIMANUELLE & E-STOP',
    designationSpecs: 'TYPE III-C (SIMULTANÉITÉ ≤ 0.5s) + CANAL TEMPORISÉ RECUL',
    oemStandard: 'EN ISO 13851 / PILZ PNOZ',
    shortDescription: 'RELAIS, SECURITE BIMANUELLE & E-STOP, TYPE III-C (SIMULTANÉITÉ ≤ 0.5S) + CANAL TEMPORISÉ RECUL, EN ISO 13851 / PILZ PNOZ',
    warehouseBin: 'Zone 20 - Rack 05 - Bin 0001',
    stockQty: 2,
    reorderPoint: 1,
    criticality: 'A',
    linkedMachineTags: ['POI04-CTRL-SAF01', 'PRM11-CTRL-SAF01'],
  },
  {
    sku: '20-02-0001',
    domainPrefix: '20',
    groupNoun: 'CAPTEUR',
    typeModifier: 'FIN DE COURSE A CAME',
    designationSpecs: 'GALET ACIER NO+NC 24V DC (ANTI-RÉPÉTITION CYCLE UNIQUE)',
    oemStandard: 'EN ISO 14119 / TELEMECANIQUE XCKJ',
    shortDescription: 'CAPTEUR, FIN DE COURSE A CAME, GALET ACIER NO+NC 24V DC (ANTI-RÉPÉTITION CYCLE UNIQUE), EN ISO 14119 / TELEMECANIQUE XCKJ',
    warehouseBin: 'Zone 20 - Rack 02 - Bin 0001',
    stockQty: 3,
    reorderPoint: 1,
    criticality: 'A',
    linkedMachineTags: ['POI04-CTRL-SAF01', 'PRM11-CTRL-SAF01'],
  },
  {
    sku: '30-02-0001',
    domainPrefix: '30',
    groupNoun: 'KIT JOINTS',
    typeModifier: 'VERIN HYDRAULIQUE HAUTE PRESSION',
    designationSpecs: 'TIGE Ø50mm - POLYURÉTHANE 250 BAR (VÉRINS OPPOSÉS)',
    oemStandard: 'ISO 5597 / PARKER SEAL',
    shortDescription: 'KIT JOINTS, VERIN HYDRAULIQUE HAUTE PRESSION, TIGE Ø50MM - POLYURÉTHANE 250 BAR (VÉRINS OPPOSÉS), ISO 5597 / PARKER SEAL',
    warehouseBin: 'Zone 30 - Rack 02 - Bin 0001',
    stockQty: 2,
    reorderPoint: 1,
    criticality: 'A',
    linkedMachineTags: ['POI04-PWR-HYD01'],
  },
];

/**
 * Generates an IEC 81346 Functional Location Tag for an assembly on a machine, e.g., "PRM11-PWR-M01".
 */
export function generateIecFunctionalTag(
  machineCode: string,
  subSystem: MachineSubSystemCode,
  tagPrefix: string,
  existingNodes: ReadonlyArray<MachineBomNode>
): string {
  const cleanMachine = machineCode.replace(/[^A-Z0-9]/gi, '').toUpperCase() || 'MAC';
  const sysShort = MACHINE_SUBSYSTEMS[subSystem]?.shortCode || 'PWR';
  const cleanPrefix = tagPrefix.replace(/[^A-Z0-9]/gi, '').toUpperCase() || 'CMP';
  const basePrefix = `${cleanMachine}-${sysShort}-${cleanPrefix}`;

  let maxIdx = 0;
  for (const node of existingNodes) {
    if (node.tag.startsWith(basePrefix)) {
      const tail = node.tag.slice(basePrefix.length);
      const num = parseInt(tail, 10);
      if (!Number.isNaN(num) && num > maxIdx) {
        maxIdx = num;
      }
    }
  }
  return `${basePrefix}${String(maxIdx + 1).padStart(2, '0')}`;
}

/**
 * Interpolates {{Attribute}} placeholders in a template's PM Acceptance Criteria using actual instance nameplate values.
 */
function interpolateAcceptanceCriteria(
  templateStr: string,
  specs: Record<string, string>
): string {
  return templateStr.replace(/\{\{([^}]+)\}\}/g, (_, key: string) => {
    const val = specs[key.trim()];
    return val && val.trim() ? val.trim() : key.trim();
  });
}

/**
 * Plug & Play Assembly Template Instantiation:
 * Creates a new IEC 81346 MachineBomNode AND automatically clones & adapts its inherited EN 13306 / ISO 14224 PM tasks.
 */
export function instantiateAssemblyTemplateOnMachine(
  machine: Machine,
  templateId: string,
  options?: {
    customName?: string;
    subSystem?: MachineSubSystemCode;
    customSpecs?: Record<string, string>;
    criticality?: CriticalityClass;
    forcedTag?: string;
  }
): {
  newNode: MachineBomNode;
  inheritedPmPlans: MachinePmPlanItem[];
} {
  const template =
    ASSEMBLY_TEMPLATES.find((t) => t.id === templateId) || ASSEMBLY_TEMPLATES[0];
  const existingNodes = machine.bomNodes || [];
  const subSystem = options?.subSystem || template.defaultSubSystem;

  const mergedSpecs: Record<string, string> = {};
  for (const field of template.attributeFields) {
    mergedSpecs[field.key] =
      options?.customSpecs?.[field.key]?.trim() || field.defaultValue;
  }
  if (options?.customSpecs) {
    for (const [k, v] of Object.entries(options.customSpecs)) {
      if (v && v.trim()) mergedSpecs[k] = v.trim();
    }
  }

  const tag =
    options?.forcedTag ||
    generateIecFunctionalTag(machine.code, subSystem, template.tagPrefix, existingNodes);

  const newNode: MachineBomNode = {
    id: createUniqueId('bom'),
    tag,
    machineId: machine.id,
    subSystem,
    templateId: template.id,
    name: options?.customName?.trim() || template.name,
    category: template.category,
    criticality: options?.criticality || template.defaultCriticality,
    nameplateSpecs: mergedSpecs,
    subUnits: [...template.defaultSubUnits],
    linkedSparePartSkus: [...template.defaultSparePartSkus],
    failureCount: 0,
    cumulativeDowntimeMinutes: 0,
    source: 'TEMPLATE',
  };

  const inheritedPmPlans: MachinePmPlanItem[] = template.inheritedPmTasks.map((pmSeed) => ({
    id: createUniqueId('pm'),
    taskCode: `PM-${tag}-${pmSeed.taskSuffix}`,
    machineId: machine.id,
    bomNodeTag: tag,
    isoActivity: pmSeed.isoActivity,
    strategy: pmSeed.strategy,
    title: pmSeed.title,
    frequencyValue: pmSeed.frequencyValue,
    frequencyUnit: pmSeed.frequencyUnit,
    machineCondition: pmSeed.machineCondition,
    acceptanceCriteria: interpolateAcceptanceCriteria(
      pmSeed.acceptanceCriteriaTemplate,
      mergedSpecs
    ),
    linkedSparePartSku: pmSeed.defaultSparePartSku,
  }));

  return { newNode, inheritedPmPlans };
}

/**
 * Ensures a machine has its initial IEC 81346 BOM nodes & inherited PM plans (seeded for ELV-06, PRM-11, POI-04,
 * and dynamically enriched from Corrective Maintenance records via Reverse Engineering).
 */
export function ensureMachineBomAndPmInitialized(
  machine: Machine,
  records: ReadonlyArray<EngineeringRecord>
): Machine {
  let currentMachine: Machine = {
    ...machine,
    bomNodes: machine.bomNodes ? [...machine.bomNodes] : [],
    pmPlans: machine.pmPlans ? [...machine.pmPlans] : [],
  };

  // Seed default templates for our 3 reference industrial machines if their BOM is empty
  if (!currentMachine.bomNodes || currentMachine.bomNodes.length === 0) {
    const code = currentMachine.code.toUpperCase();
    const seededNodes: MachineBomNode[] = [];
    const seededPms: MachinePmPlanItem[] = [];

    const mount = (
      tplId: string,
      forcedTag: string,
      customName: string,
      customSpecs?: Record<string, string>
    ) => {
      const res = instantiateAssemblyTemplateOnMachine(currentMachine, tplId, {
        forcedTag,
        customName,
        customSpecs,
      });
      seededNodes.push(res.newNode);
      seededPms.push(...res.inheritedPmPlans);
      currentMachine = {
        ...currentMachine,
        bomNodes: seededNodes,
        pmPlans: seededPms,
      };
    };

    if (code === 'ELV-06') {
      mount(
        'TPL-CHR-48V',
        'ELV06-PWR-CHR01',
        'Chargeur 48V, Batterie Traction 24x2V & Rampe BFS',
        {
          'Tension nominale': '48V DC (49.6V à vide)',
          'Fusibles DC': '2x 30A DC (Forme U)',
          'Fusible AC': '1x 15A AC',
          Connectique: 'Anderson SB175 — 48V DC',
        }
      );
      mount(
        'TPL-MECH-DRV',
        'ELV06-MECH-DRV01',
        'Chaîne Cinématique de Levage, Mât Duplex & Vérins d’Inclinaison',
        {
          Organe: 'Mât duplex, chaînes & vérins 175 bar',
          Lubrifiant: 'Graisse haute pression EP2 + Graisse neutre cosses',
        }
      );
    } else if (code === 'PRM-11') {
      mount(
        'TPL-MTR-3PH',
        'PRM11-PWR-M01',
        'Moteur Principal Entraînement Volant d’Inertie 380V AC',
        {
          Puissance: '4.0 kW',
          Tension: '380V AC Triphasé 50Hz',
          'Courant In': '8.8 A',
          Terminaison: 'Cosses tubulaires à œil serties (0.0V bâti)',
        }
      );
      mount(
        'TPL-SAFE-CMD',
        'PRM11-CTRL-SAF01',
        'Commande Bimanuelle, Capteur Came Anti-Répétition & Rétrofit Électropneumatique',
        {
          Norme: 'EN ISO 13851 (Bimanuelle + Cycle Unique)',
          Simultanéité: '≤ 500 ms (Single Pulse)',
          'Logique E-Stop': 'Consignation LOTO 380V + Fin de course sur roue à came',
        }
      );
    } else if (code === 'POI-04') {
      mount(
        'TPL-HYD-GRP',
        'POI04-PWR-HYD01',
        'Centrale Hydraulique 180 bar & Vérins Opposés de Poinçonnage',
        {
          'Pression tarage': '180 bar (Manomètre Minimess)',
          Fluide: 'HM ISO VG 46 — 48°C en service',
          Filtration: 'Cartouche ligne retour 10 µm absolu',
        }
      );
      mount(
        'TPL-SAFE-CMD',
        'POI04-CTRL-SAF01',
        'Chaîne E-Stop à Dégagement Automatique (Auto-Retraction) & Bimanuelle EN ISO 16092',
        {
          Norme: 'EN ISO 16092 / EN ISO 13851 Type III-C',
          Simultanéité: '≤ 500 ms (0.5 s)',
          'Logique E-Stop': 'Inversion distributeur + Retrait vérins 1.5s-2.5s + Coupure pompe',
        }
      );
    }
  }

  // Reverse Engineering Accumulation: scan machine records to update failure counts, downtime, and auto-criticality A/B/C
  const machineRecords = records.filter((r) => r.machineId === currentMachine.id);
  const nodesMap = new Map<string, MachineBomNode>();
  for (const n of currentMachine.bomNodes || []) {
    nodesMap.set(n.tag, {
      ...n,
      failureCount: 0,
      cumulativeDowntimeMinutes: 0,
    });
  }

  for (const rec of machineRecords) {
    if (rec.type !== 'corrective') continue;
    const recDowntimeMins = parseDurationToMinutes(rec.downtime);
    // Prevent double/triple-counting downtime and failure count when multiple RCA rows reference the same BOM node in one incident
    const countedTagsForRecord = new Set<string>();

    if (rec.rca && rec.rca.length > 0) {
      for (const row of rec.rca) {
        let targetTag = row.bomNodeTag;
        if (!targetTag) {
          // Match by component name if it corresponds to an existing node or sub-unit
          const compLower = (row.comp || '').toLowerCase().trim();
          const matchedNode = compLower
            ? Array.from(nodesMap.values()).find(
                (n) =>
                  n.name.toLowerCase().includes(compLower) ||
                  n.subUnits.some((u) => compLower.includes(u.toLowerCase().slice(0, 12)))
              )
            : undefined;
          if (matchedNode) {
            targetTag = matchedNode.tag;
          } else if (!compLower && nodesMap.size > 0) {
            targetTag = Array.from(nodesMap.keys())[0];
          }
        }

        if (targetTag && nodesMap.has(targetTag)) {
          const existing = nodesMap.get(targetTag)!;
          const alreadyCounted = countedTagsForRecord.has(targetTag);
          if (!alreadyCounted) {
            countedTagsForRecord.add(targetTag);
          }

          const nextDowntime = alreadyCounted
            ? existing.cumulativeDowntimeMinutes
            : existing.cumulativeDowntimeMinutes + recDowntimeMins;
          const nextCount = alreadyCounted ? existing.failureCount : existing.failureCount + 1;
          // Auto-Criticality Escalation Rule: if downtime >= 120 mins or failure count >= 2 -> Class A (Cœur Battant)
          const nextCrit: CriticalityClass =
            nextDowntime >= 120 || nextCount >= 2 ? 'A' : existing.criticality;
          const nextSkus =
            row.sparePartSku && !existing.linkedSparePartSkus.includes(row.sparePartSku)
              ? [...existing.linkedSparePartSkus, row.sparePartSku]
              : existing.linkedSparePartSkus;

          nodesMap.set(targetTag, {
            ...existing,
            failureCount: nextCount,
            cumulativeDowntimeMinutes: nextDowntime,
            criticality: nextCrit,
            linkedSparePartSkus: nextSkus,
            lastFailureDate:
              !existing.lastFailureDate || rec.date > existing.lastFailureDate
                ? rec.date
                : existing.lastFailureDate,
          });
        } else if (row.comp && row.comp.trim()) {
          // Incremental Reverse-Engineered BOM node creation when a brand new component fails in the field!
          const subSys: MachineSubSystemCode = row.subSystem || 'SYS-PWR';
          const newTag =
            row.bomNodeTag ||
            generateIecFunctionalTag(
              currentMachine.code,
              subSys,
              'CMP',
              Array.from(nodesMap.values())
            );
          countedTagsForRecord.add(newTag);
          nodesMap.set(newTag, {
            id: createUniqueId('bom'),
            tag: newTag,
            machineId: currentMachine.id,
            subSystem: subSys,
            name: row.comp.trim(),
            category: 'Composant Découvert (Rétro-Ingénierie CM)',
            criticality: recDowntimeMins >= 120 ? 'A' : 'B',
            nameplateSpecs: { Origine: `Rapport ${rec.refNumber}` },
            subUnits: [row.comp.trim()],
            linkedSparePartSkus: row.sparePartSku ? [row.sparePartSku] : [],
            failureCount: 1,
            cumulativeDowntimeMinutes: recDowntimeMins,
            lastFailureDate: rec.date,
            source: 'REVERSE_CM',
          });
        }
      }
    }
  }

  return {
    ...currentMachine,
    bomNodes: Array.from(nodesMap.values()),
  };
}

export interface ReliabilityMachineMetric {
  machineId: string;
  machineCode: string;
  machineName: string;
  correctiveCount: number;
  mttrMinutes: number;
  mttrFormatted: string;
  mtbfDays: number | null;
  criticalAComponentsCount: number;
  autoPmRecommendation: string | null;
}

/**
 * Computes ISO 14224 Reliability Metrics (MTTR, MTBF, Class A Critical Components, and Auto-PM Feedback Loop)
 * in O(M + R) by pre-grouping records per machine. Returns null for MTBF when fewer than 2 corrective events exist.
 */
export function computeFleetReliabilityMetrics(
  machines: ReadonlyArray<Machine>,
  records: ReadonlyArray<EngineeringRecord>
): {
  fleetMttrFormatted: string;
  fleetMtbfDays: number | null;
  totalCriticalANodes: number;
  machineMetrics: ReliabilityMachineMetric[];
} {
  const recordsByMachine = new Map<string, EngineeringRecord[]>();
  for (const r of records) {
    const bucket = recordsByMachine.get(r.machineId);
    if (bucket) bucket.push(r);
    else recordsByMachine.set(r.machineId, [r]);
  }

  let totalCmWorkMins = 0;
  let totalCmCount = 0;
  let totalCriticalANodes = 0;
  const allIntervalsDays: number[] = [];

  const machineMetrics: ReliabilityMachineMetric[] = machines.map((rawM) => {
    const machineRecs = recordsByMachine.get(rawM.id) || [];
    const m = ensureMachineBomAndPmInitialized(rawM, machineRecs);
    const critACount = (m.bomNodes || []).filter((n) => n.criticality === 'A').length;
    totalCriticalANodes += critACount;

    const cmRecords = machineRecs
      .filter((r) => r.type === 'corrective')
      .sort((a, b) => a.date.localeCompare(b.date));

    let mWorkMins = 0;
    for (const r of cmRecords) {
      // EN 13306 Golden Rule: MTTR counts ONLY Active Maintenance Time (never Logistic MLD / Workshop / External waiting delays)
      const breakdown = computeRecordEn13306Breakdown(r);
      mWorkMins += breakdown.activeMaintenanceMinutes;
    }

    totalCmWorkMins += mWorkMins;
    totalCmCount += cmRecords.length;

    const mttrMinutes = cmRecords.length > 0 ? Math.round(mWorkMins / cmRecords.length) : 0;
    const mttrHours = Math.floor(mttrMinutes / 60);
    const mttrRemMins = mttrMinutes % 60;
    const mttrFormatted =
      mttrMinutes === 0
        ? '0h 00m'
        : mttrHours > 0
        ? `${mttrHours}h ${String(mttrRemMins).padStart(2, '0')}m`
        : `${mttrRemMins}m`;

    // ISO 14224 strict MTBF: requires at least 2 corrective failure events to compute an observed inter-failure interval
    let mtbfDays: number | null = null;
    if (cmRecords.length >= 2) {
      let sumDays = 0;
      for (let i = 1; i < cmRecords.length; i++) {
        const d1 = new Date(cmRecords[i - 1].date).getTime();
        const d2 = new Date(cmRecords[i].date).getTime();
        const diffDays = Math.max(1, Math.round(Math.abs(d2 - d1) / (1000 * 60 * 60 * 24)));
        sumDays += diffDays;
        allIntervalsDays.push(diffDays);
      }
      mtbfDays = Math.round(sumDays / (cmRecords.length - 1));
    }

    // Auto-Feedback Loop (Corrective -> Preventive Recommendation)
    let autoPmRecommendation: string | null = null;
    const topFailedNode = [...(m.bomNodes || [])].sort(
      (a, b) => b.cumulativeDowntimeMinutes - a.cumulativeDowntimeMinutes
    )[0];

    if (topFailedNode && topFailedNode.failureCount > 0) {
      const downtimeStr = `${Math.floor(topFailedNode.cumulativeDowntimeMinutes / 60)}h${String(
        topFailedNode.cumulativeDowntimeMinutes % 60
      ).padStart(2, '0')}m`;
      if (mtbfDays !== null) {
        const suggestedFreq = Math.max(7, Math.round(mtbfDays * 0.8));
        autoPmRecommendation = `Cœur Battant [Classe ${topFailedNode.criticality}] ${topFailedNode.tag} (${topFailedNode.name}) : Arrêt cumulé ${downtimeStr} (MTBF ${mtbfDays}j) → Gamme préventive CBM/INS recommandée tous les ${suggestedFreq} jours (80% MTBF).`;
      } else {
        autoPmRecommendation = `Cœur Battant [Classe ${topFailedNode.criticality}] ${topFailedNode.tag} (${topFailedNode.name}) : 1er arrêt critique (${downtimeStr}) → Gamme préventive CBM/INS initiale recommandée tous les 30 jours.`;
      }
    }

    return {
      machineId: m.id,
      machineCode: m.code,
      machineName: m.name,
      correctiveCount: cmRecords.length,
      mttrMinutes,
      mttrFormatted,
      mtbfDays,
      criticalAComponentsCount: critACount,
      autoPmRecommendation,
    };
  });

  const fleetMttrMins = totalCmCount > 0 ? Math.round(totalCmWorkMins / totalCmCount) : 0;
  const fHours = Math.floor(fleetMttrMins / 60);
  const fMins = fleetMttrMins % 60;
  const fleetMttrFormatted =
    fleetMttrMins === 0 ? '0h 00m' : `${fHours}h ${String(fMins).padStart(2, '0')}m`;

  const fleetMtbfDays =
    allIntervalsDays.length > 0
      ? Math.round(
          allIntervalsDays.reduce((acc, v) => acc + v, 0) / allIntervalsDays.length
        )
      : null;

  return {
    fleetMttrFormatted,
    fleetMtbfDays,
    totalCriticalANodes,
    machineMetrics,
  };
}

export interface ParetoAnalyticsBucket {
  code: string;
  label: string;
  count: number;
  downtimeMinutes: number;
  sharePercent: number;
  cumulativePercent: number;
}

/**
 * Pillar 6 Pareto 80/20 Analytics Engine:
 * Ranks ISO 14224 Failure Modes and Root Causes across corrective interventions by frequency & downtime.
 */
export function computeParetoFailureAnalytics(records: ReadonlyArray<EngineeringRecord>): {
  totalTaggedRcaRows: number;
  failureModes: ParetoAnalyticsBucket[];
  failureCauses: ParetoAnalyticsBucket[];
} {
  const modeMap = new Map<string, { count: number; downtimeMinutes: number }>();
  const causeMap = new Map<string, { count: number; downtimeMinutes: number }>();
  let totalTaggedRcaRows = 0;

  for (const rec of records) {
    if (rec.type !== 'corrective' || !rec.rca?.length) continue;
    const recDowntime = parseDurationToMinutes(rec.downtime);
    const countedModeDowntime = new Set<string>();
    const countedCauseDowntime = new Set<string>();

    for (const row of rec.rca) {
      if (row.failureModeCode) {
        totalTaggedRcaRows++;
        const prev = modeMap.get(row.failureModeCode) || { count: 0, downtimeMinutes: 0 };
        const addDt = countedModeDowntime.has(row.failureModeCode) ? 0 : recDowntime;
        countedModeDowntime.add(row.failureModeCode);
        modeMap.set(row.failureModeCode, {
          count: prev.count + 1,
          downtimeMinutes: prev.downtimeMinutes + addDt,
        });
      }
      if (row.failureCauseCode) {
        const prev = causeMap.get(row.failureCauseCode) || { count: 0, downtimeMinutes: 0 };
        const addDt = countedCauseDowntime.has(row.failureCauseCode) ? 0 : recDowntime;
        countedCauseDowntime.add(row.failureCauseCode);
        causeMap.set(row.failureCauseCode, {
          count: prev.count + 1,
          downtimeMinutes: prev.downtimeMinutes + addDt,
        });
      }
    }
  }

  const buildBuckets = (
    map: Map<string, { count: number; downtimeMinutes: number }>,
    resolveLabel: (code: string) => string
  ): ParetoAnalyticsBucket[] => {
    const entries = Array.from(map.entries()).sort((a, b) => {
      if (b[1].count !== a[1].count) return b[1].count - a[1].count;
      return b[1].downtimeMinutes - a[1].downtimeMinutes;
    });
    const totalCount = entries.reduce((sum, [, v]) => sum + v.count, 0);
    let running = 0;
    return entries.map(([code, stats]) => {
      const sharePercent = totalCount > 0 ? Math.round((stats.count / totalCount) * 100) : 0;
      running += stats.count;
      const cumulativePercent = totalCount > 0 ? Math.round((running / totalCount) * 100) : 0;
      return {
        code,
        label: resolveLabel(code),
        count: stats.count,
        downtimeMinutes: stats.downtimeMinutes,
        sharePercent,
        cumulativePercent,
      };
    });
  };

  return {
    totalTaggedRcaRows,
    failureModes: buildBuckets(
      modeMap,
      (code) => ISO_FAILURE_MODES.find((m) => m.code === code)?.label || code
    ),
    failureCauses: buildBuckets(
      causeMap,
      (code) => ISO_FAILURE_CAUSES.find((c) => c.code === code)?.label || code
    ),
  };
}

function normalizeEclassKey(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, ' ');
}

/**
 * Pillar 3 Zero-Duplicate eCl@ss / ISO 8000 Spare Part Upsert:
 * Prevents duplicate SKUs when (groupNoun + typeModifier + designationSpecs) already exist in the warehouse catalogue.
 */
export function upsertSparePartInCatalogue(
  currentParts: ReadonlyArray<SparePartCatalogueItem>,
  draft: {
    domainPrefix: SparePartDomainPrefix;
    groupNoun: string;
    typeModifier: string;
    designationSpecs: string;
    oemStandard?: string;
    stockQty?: number;
    reorderPoint?: number;
    criticality?: CriticalityClass;
    linkedMachineTag?: string;
  }
): {
  parts: SparePartCatalogueItem[];
  item: SparePartCatalogueItem;
  wasExisting: boolean;
} {
  const normGroup = normalizeEclassKey(draft.groupNoun);
  const normType = normalizeEclassKey(draft.typeModifier);
  const normSpecs = normalizeEclassKey(draft.designationSpecs);
  const cleanTag = draft.linkedMachineTag?.trim().toUpperCase() || '';

  const existing = currentParts.find(
    (p) =>
      normalizeEclassKey(p.groupNoun) === normGroup &&
      normalizeEclassKey(p.typeModifier) === normType &&
      normalizeEclassKey(p.designationSpecs) === normSpecs
  );

  if (existing) {
    const mergedTags =
      cleanTag && !existing.linkedMachineTags.includes(cleanTag)
        ? [...existing.linkedMachineTags, cleanTag]
        : existing.linkedMachineTags;
    const updatedItem: SparePartCatalogueItem = {
      ...existing,
      linkedMachineTags: mergedTags,
    };
    const nextParts = currentParts.map((p) => (p.sku === existing.sku ? updatedItem : p));
    return { parts: nextParts, item: updatedItem, wasExisting: true };
  }

  const sku = generateNextSparePartSku(draft.domainPrefix, normGroup, currentParts);
  const shortDescription = buildCanonicalShortDescription(
    normGroup,
    normType,
    normSpecs,
    draft.oemStandard
  );
  const [z, r, b] = sku.split('-');
  const warehouseBin = `Zone ${z} - Rack ${r} - Bin ${b}`;

  const newItem: SparePartCatalogueItem = {
    sku,
    domainPrefix: draft.domainPrefix,
    groupNoun: normGroup,
    typeModifier: normType,
    designationSpecs: normSpecs,
    oemStandard: (draft.oemStandard || 'ISO / DIN STD').trim().toUpperCase(),
    shortDescription,
    warehouseBin,
    stockQty: Math.max(0, draft.stockQty ?? 2),
    reorderPoint: Math.max(1, draft.reorderPoint ?? 1),
    criticality: draft.criticality || 'B',
    linkedMachineTags: cleanTag ? [cleanTag] : [],
  };

  return {
    parts: [newItem, ...currentParts],
    item: newItem,
    wasExisting: false,
  };
}

/**
 * Builds a new standardized EN 13306 / ISO 14224 Preventive Maintenance plan item for a machine and BOM node tag.
 */
export function buildCustomMachinePmPlan(input: {
  machine: Machine;
  bomNodeTag: string;
  isoActivity: IsoPmActivityCode;
  strategy: PmStrategyType;
  title: string;
  frequencyValue: number;
  frequencyUnit: 'DAYS' | 'HOURS' | 'CYCLES';
  machineCondition: MachineConditionType;
  acceptanceCriteria: string;
  linkedSparePartSku?: string;
}): MachinePmPlanItem {
  const existingPlans = input.machine.pmPlans || [];
  const cleanTag =
    input.bomNodeTag.trim().toUpperCase() ||
    `${input.machine.code.replace(/[^A-Z0-9]/gi, '').toUpperCase()}-PWR-GEN01`;
  const seq = String(existingPlans.length + 1).padStart(2, '0');
  const taskCode = `PM-${cleanTag}-${input.isoActivity}-${seq}`;

  return {
    id: createUniqueId('pm'),
    taskCode,
    machineId: input.machine.id,
    bomNodeTag: cleanTag,
    isoActivity: input.isoActivity,
    strategy: input.strategy,
    title: input.title.trim(),
    frequencyValue: Math.max(1, Math.round(input.frequencyValue || 30)),
    frequencyUnit: input.frequencyUnit,
    machineCondition: input.machineCondition,
    acceptanceCriteria:
      input.acceptanceCriteria.trim() || 'Conforme aux spécifications constructeur ISO 14224',
    linkedSparePartSku: input.linkedSparePartSku?.trim() || undefined,
  };
}

/**
 * Pure helper to adjust a spare part's warehouse stock quantity without dropping below 0.
 */
export function adjustSparePartStockQty(
  parts: ReadonlyArray<SparePartCatalogueItem>,
  sku: string,
  delta: number
): SparePartCatalogueItem[] {
  return parts.map((item) => {
    if (item.sku !== sku) return item;
    return {
      ...item,
      stockQty: Math.max(0, item.stockQty + delta),
    };
  });
}

