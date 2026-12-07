export type ActiveTab =
  | 'dashboard'
  | 'preventive'
  | 'journal'
  | 'machines'
  | 'components'
  | 'spares'
  | 'corrective_catalog'
  | 'toolbox'
  | 'profile'
  | 'stats'
  | 'backup';

export type BottomNavSlot =
  | 'dashboard'
  | 'preventive'
  | 'journal'
  | 'machines'
  | 'catalogs';

export interface NavigationModuleDescriptor {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  subtitle: string;
  standardBadge: string;
  group: 'core' | 'catalog' | 'system';
}

/**
 * Strictly ONLY technical engineering catalogs appear in the Catalogues Bottom Sheet primary list.
 * System & technician utilities (Outils, Profil, Stats, Données) live cleanly accessible without clutter.
 */
export const CATALOG_SHEET_TABS: ReadonlyArray<ActiveTab> = [
  'components',
  'spares',
  'preventive',
  'corrective_catalog',
];

export const NAVIGATION_MODULES: ReadonlyArray<NavigationModuleDescriptor> = [
  {
    id: 'dashboard',
    label: 'Poste Terrain',
    shortLabel: 'Terrain',
    subtitle: 'Tâches PM dues, attentes PR/BR/SORT-EXT & alertes',
    standardBadge: 'EN 13306',
    group: 'core',
  },
  {
    id: 'preventive',
    label: 'Préventif & Calendrier',
    shortLabel: 'Préventif',
    subtitle: 'Calendrier mensuel, gammes assemblages & compteurs',
    standardBadge: 'EN 13306',
    group: 'catalog',
  },
  {
    id: 'journal',
    label: 'Archives & Correctif',
    shortLabel: 'Archives',
    subtitle: 'Interventions curatives, préventives & rapports A4',
    standardBadge: 'A4 / LOTO',
    group: 'core',
  },
  {
    id: 'machines',
    label: 'Parc Machines & Zones',
    shortLabel: 'Machines',
    subtitle: 'Équipements, zones usine, BOM IEC 81346 & docs PDF',
    standardBadge: 'IEC 81346',
    group: 'core',
  },
  {
    id: 'components',
    label: 'Catalogue Composants',
    shortLabel: 'Composants',
    subtitle: 'Modèles assemblages & organes BOM installés',
    standardBadge: 'IEC 81346',
    group: 'catalog',
  },
  {
    id: 'spares',
    label: 'Catalogue Pièces',
    shortLabel: 'Pièces',
    subtitle: 'Codification eCl@ss 4 couches, SKU & stock min',
    standardBadge: 'eCl@ss',
    group: 'catalog',
  },
  {
    id: 'corrective_catalog',
    label: 'Catalogue Correctif',
    shortLabel: 'Correctif',
    subtitle: 'Modes de panne, causes racines & procédures ISO 14224',
    standardBadge: 'ISO 14224',
    group: 'catalog',
  },
  {
    id: 'toolbox',
    label: 'Outils & Carnet Savoir',
    shortLabel: 'Outils',
    subtitle: 'Calculatrices P/U/I/R, moteurs, hydro & fiches métiers',
    standardBadge: 'INGÉNIERIE',
    group: 'system',
  },
  {
    id: 'profile',
    label: 'Profil, Pointage & Poste',
    shortLabel: 'Profil',
    subtitle: 'Identité technicien, heures supp., appareil & sync LAN',
    standardBadge: 'ADMIN',
    group: 'system',
  },
  {
    id: 'stats',
    label: 'Statistiques & Fiabilité',
    shortLabel: 'Stats',
    subtitle: 'MTTR actif, MTBF, Pareto 80/20 & ventilation EN 13306',
    standardBadge: 'ISO 14224',
    group: 'system',
  },
  {
    id: 'backup',
    label: 'Données, Excel/PDF & Coffre',
    shortLabel: 'Données',
    subtitle: 'Export/Import Excel & PDF, partage Android, AES-256',
    standardBadge: 'AES-256',
    group: 'system',
  },
];

export function isCatalogSheetTab(tab: ActiveTab): boolean {
  return (
    tab === 'components' ||
    tab === 'spares' ||
    tab === 'corrective_catalog' ||
    tab === 'toolbox' ||
    tab === 'profile' ||
    tab === 'backup'
  );
}

export function getActiveBottomNavSlot(tab: ActiveTab): BottomNavSlot {
  if (tab === 'dashboard') return 'dashboard';
  if (tab === 'preventive') return 'preventive';
  if (tab === 'journal') return 'journal';
  if (tab === 'machines') return 'machines';
  if (tab === 'stats') {
    return 'dashboard';
  }
  return 'catalogs';
}

export function getModuleDescriptor(tab: ActiveTab): NavigationModuleDescriptor {
  return (
    NAVIGATION_MODULES.find((m) => m.id === tab) || NAVIGATION_MODULES[0]
  );
}
