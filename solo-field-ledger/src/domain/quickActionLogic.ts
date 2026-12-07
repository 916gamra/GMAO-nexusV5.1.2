import { RecordType } from './types';

export type QuickActionId =
  | 'new_corrective'
  | 'new_preventive'
  | 'new_note'
  | 'schedule_pm'
  | 'mount_component'
  | 'create_spare'
  | 'create_machine'
  | 'update_meter';

export type QuickActionTier = 'primary' | 'catalog' | 'utility';

export interface QuickActionTone {
  /** Primary accent hex for icon badge / active ring */
  accentHex: string;
  /** Distinct tinted surface classes for card background & border */
  cardClass: string;
  /** Distinct icon badge classes */
  iconBadgeClass: string;
  /** Distinct code chip classes */
  tagClass: string;
}

export interface QuickActionDefinition {
  id: QuickActionId;
  tier: QuickActionTier;
  codeBadge: string;
  wizardRecordType?: RecordType;
  tone: QuickActionTone;
}

/**
 * Pure domain definition for the Floating Quick Action Launcher.
 * Each action has a unique ID, an explicit engineering tier, a domain standard tag,
 * and a distinct high-contrast visual tone so technicians never confuse actions in the field.
 */
export const QUICK_ACTION_DEFINITIONS: ReadonlyArray<QuickActionDefinition> = [
  {
    id: 'new_corrective',
    tier: 'primary',
    codeBadge: 'ISO 14224',
    wizardRecordType: 'corrective',
    tone: {
      accentHex: '#BE123C',
      cardClass:
        'bg-rose-50/90 hover:bg-rose-100/80 border-rose-200/90 text-slate-900',
      iconBadgeClass: 'bg-[#BE123C] text-white shadow-xs',
      tagClass: 'text-[#BE123C] bg-white/90 border-rose-200',
    },
  },
  {
    id: 'new_preventive',
    tier: 'primary',
    codeBadge: 'EN 13306',
    wizardRecordType: 'preventive',
    tone: {
      accentHex: '#047857',
      cardClass:
        'bg-emerald-50/90 hover:bg-emerald-100/80 border-emerald-200/90 text-slate-900',
      iconBadgeClass: 'bg-[#047857] text-white shadow-xs',
      tagClass: 'text-[#047857] bg-white/90 border-emerald-200',
    },
  },
  {
    id: 'new_note',
    tier: 'catalog',
    codeBadge: 'ASTUCE',
    wizardRecordType: 'note',
    tone: {
      accentHex: '#B45309',
      cardClass:
        'bg-amber-50/85 hover:bg-amber-100/80 border-amber-200/90 text-slate-900',
      iconBadgeClass: 'bg-[#B45309] text-white shadow-xs',
      tagClass: 'text-[#B45309] bg-white/90 border-amber-200',
    },
  },
  {
    id: 'schedule_pm',
    tier: 'catalog',
    codeBadge: 'PLAN PM',
    tone: {
      accentHex: '#0F766E',
      cardClass:
        'bg-teal-50/85 hover:bg-teal-100/80 border-teal-200/90 text-slate-900',
      iconBadgeClass: 'bg-[#0F766E] text-white shadow-xs',
      tagClass: 'text-[#0F766E] bg-white/90 border-teal-200',
    },
  },
  {
    id: 'mount_component',
    tier: 'catalog',
    codeBadge: 'IEC 81346',
    tone: {
      accentHex: '#4338CA',
      cardClass:
        'bg-indigo-50/85 hover:bg-indigo-100/80 border-indigo-200/90 text-slate-900',
      iconBadgeClass: 'bg-[#4338CA] text-white shadow-xs',
      tagClass: 'text-[#4338CA] bg-white/90 border-indigo-200',
    },
  },
  {
    id: 'create_spare',
    tier: 'catalog',
    codeBadge: 'eCl@ss',
    tone: {
      accentHex: '#6D28D9',
      cardClass:
        'bg-violet-50/85 hover:bg-violet-100/80 border-violet-200/90 text-slate-900',
      iconBadgeClass: 'bg-[#6D28D9] text-white shadow-xs',
      tagClass: 'text-[#6D28D9] bg-white/90 border-violet-200',
    },
  },
  {
    id: 'create_machine',
    tier: 'utility',
    codeBadge: 'PARC',
    tone: {
      accentHex: '#0369A1',
      cardClass:
        'bg-sky-50/90 hover:bg-sky-100/80 border-sky-200/90 text-slate-900',
      iconBadgeClass: 'bg-[#0369A1] text-white shadow-xs',
      tagClass: 'text-[#0369A1] bg-white/90 border-sky-200',
    },
  },
  {
    id: 'update_meter',
    tier: 'utility',
    codeBadge: 'HORAMÈTRE',
    tone: {
      accentHex: '#0E7490',
      cardClass:
        'bg-cyan-50/90 hover:bg-cyan-100/80 border-cyan-200/90 text-slate-900',
      iconBadgeClass: 'bg-[#0E7490] text-white shadow-xs',
      tagClass: 'text-[#0E7490] bg-white/90 border-cyan-200',
    },
  },
];

export function getQuickActionsByTier(
  tier: QuickActionTier
): ReadonlyArray<QuickActionDefinition> {
  return QUICK_ACTION_DEFINITIONS.filter((item) => item.tier === tier);
}

export function getWizardThemeByRecordType(type: RecordType): {
  badgeClass: string;
  activeStepClass: string;
  primaryButtonClass: string;
  labelKey: 'qaCorrective' | 'qaPreventive' | 'qaNote';
} {
  if (type === 'corrective') {
    return {
      badgeClass: 'bg-[#BE123C] text-white',
      activeStepClass: 'bg-[#BE123C] text-white shadow-xs',
      primaryButtonClass: 'bg-[#BE123C] hover:bg-rose-800 text-white',
      labelKey: 'qaCorrective',
    };
  }
  if (type === 'preventive') {
    return {
      badgeClass: 'bg-[#047857] text-white',
      activeStepClass: 'bg-[#047857] text-white shadow-xs',
      primaryButtonClass: 'bg-[#047857] hover:bg-emerald-800 text-white',
      labelKey: 'qaPreventive',
    };
  }
  return {
    badgeClass: 'bg-[#B45309] text-white',
    activeStepClass: 'bg-[#B45309] text-white shadow-xs',
    primaryButtonClass: 'bg-[#B45309] hover:bg-amber-800 text-white',
    labelKey: 'qaNote',
  };
}
