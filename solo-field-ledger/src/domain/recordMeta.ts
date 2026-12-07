import { RecordStatus, RecordType } from './types';

export const DEFAULT_TECHNICIAN = 'Youssef — Ingénieur Maintenance';

export const RECORD_STATUS_COLORS: Record<RecordStatus, string> = {
  'Opérationnel': '#047857',
  'Sous surveillance': '#B45309',
  'En attente pièce': '#BE123C',
  'Attente atelier interne': '#D97706',
  'Réparation externe': '#7C3AED',
  'Référence Technique': '#0369A1',
};

export const RECORD_STATUS_TEXT_CLASSES: Record<RecordStatus, string> = {
  'Opérationnel': 'text-[#047857]',
  'Sous surveillance': 'text-[#B45309]',
  'En attente pièce': 'text-[#BE123C]',
  'Attente atelier interne': 'text-[#B45309]',
  'Réparation externe': 'text-[#7C3AED]',
  'Référence Technique': 'text-[#0369A1]',
};

export const RECORD_TYPE_META: Record<
  RecordType,
  {
    label: string;
    shortLabel: string;
    colorClass: string;
    dotColor: string;
    refPrefix: string;
    reportTitle: string;
    reportSubtitle: string;
  }
> = {
  corrective: {
    label: 'Intervention / Corrective',
    shortLabel: 'Corrective',
    colorClass: 'text-[#BE123C]',
    dotColor: '#BE123C',
    refPrefix: 'GMAO-RPT',
    reportTitle: 'RAPPORT TECHNIQUE D’INTERVENTION ET DE MAINTENANCE',
    reportSubtitle:
      'Diagnostic Électrique, Mécanique, Hydraulique & Analyse des Causes Racines (RCA)',
  },
  preventive: {
    label: 'Maintenance Préventive',
    shortLabel: 'Préventive',
    colorClass: 'text-[#047857]',
    dotColor: '#047857',
    refPrefix: 'GMAO-PRV',
    reportTitle: 'FICHE TECHNIQUE DE MAINTENANCE PRÉVENTIVE & CONTRÔLE',
    reportSubtitle: 'Inspection Périodique, Métrologie, Lubrification & Fiabilité Équipement',
  },
  note: {
    label: 'Note Technique / Astuce',
    shortLabel: 'Note / Astuce',
    colorClass: 'text-[#B45309]',
    dotColor: '#B45309',
    refPrefix: 'GMAO-NOTE',
    reportTitle: 'NOTE TECHNIQUE D’INGÉNIERIE & SAVOIR-FAIRE TERRAIN',
    reportSubtitle: 'Étude de Mécanisme, Procédure de Diagnostic & Architecture Système',
  },
};

export const EDITOR_SECTION_LABELS: Record<
  RecordType,
  {
    summaryLabel: string;
    summaryPlaceholder: string;
    actionsLabel: string;
    actionsPlaceholder: string;
    recoLabel: string;
    recoPlaceholder: string;
  }
> = {
  corrective: {
    summaryLabel: 'Résumé Exécutif / Contexte de la Panne (Executive Summary)',
    summaryPlaceholder:
      'Décrire le symptôme initial, les anomalies observées sur site (ex: fusion fusibles 2x 30A DC + 1x 15A AC, court-circuit châssis) et le résultat global...',
    actionsLabel: 'Actions Correctives & Préventives Associées Réalisées',
    actionsPlaceholder:
      '• Consignation électrique / LOTO\n• Réfection isolation câbles + sertissage cosses\n• Remplacement fusibles / composants avec calibres exacts\n• Essais fonctionnels et mesures de contrôle...',
    recoLabel: 'Recommandations Techniques (Prévention de Récurrence)',
    recoPlaceholder:
      '1. Modification de conception ou protection mécanique\n2. Consigne opérateur / exploitation\n3. Point à intégrer au plan préventif...',
  },
  preventive: {
    summaryLabel: 'Périmètre & Objectif de la Maintenance Préventive',
    summaryPlaceholder:
      'Préciser la périodicité (hebdomadaire, mensuelle, 500h), les sous-ensembles inspectés et l’état général...',
    actionsLabel: 'Points d’Inspection, Mesures, Lubrification, Réglages & Consommables Remplacés',
    actionsPlaceholder:
      '• Contrôle niveaux électrolyte / huile hydraulique\n• Dépoussiérage armoire & PCB\n• Vérification jeux mécaniques, couples de serrage et capteurs fin de course...',
    recoLabel: 'Observations & Prochaine Échéance Planifiée',
    recoPlaceholder:
      'Pièces d’usure à prévoir pour la prochaine visite, dérives mesurées ou date du prochain contrôle...',
  },
  note: {
    summaryLabel: 'Description du Mécanisme / Principe de Fonctionnement',
    summaryPlaceholder:
      'Expliquer l’architecture interne du mécanisme, le schéma électrique/hydraulique, le comportement automate/capteur ou la logique de sécurité...',
    actionsLabel: 'Astuce Ingénieur, Procédure Détaillée & Pièges à Éviter sur le Terrain',
    actionsPlaceholder:
      'Détaillez le savoir-faire terrain : ordre de démontage/remontage, réglage fin de course, logique de câblage (ex: Auto-Retraction E-Stop, Single Pulse), astuce de diagnostic rapide...',
    recoLabel: 'Points Clés à Retenir & Références Techniques (Normes, Schémas)',
    recoPlaceholder:
      'Valeurs cibles de référence, normes applicables (EN ISO 16092), références de pièces critiques...',
  },
};

export const QUICK_CUSTOM_PRESETS: ReadonlyArray<{ label: string; placeholder: string }> = [
  { label: 'Tension mesurée', placeholder: '49.6V DC / 380V AC' },
  { label: 'Calibre fusibles', placeholder: '2x 30A DC + 1x 15A AC' },
  { label: 'Pression service', placeholder: '6.5 bar / 160 bar' },
  { label: 'Résistance isolement', placeholder: '> 50 MΩ sous 500V DC' },
  { label: 'Réf. Pièce / Norme', placeholder: 'EN ISO 16092 / Anderson 48V' },
];

export const QUICK_UNIT_TOKENS: readonly string[] = [
  '• ',
  '48V DC',
  '380V AC',
  '30A DC',
  '15A AC',
  'bar',
  'MΩ',
  'LOTO',
];
