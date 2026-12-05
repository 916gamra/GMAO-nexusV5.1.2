import type { WorkspaceProfile } from '../workspace/workspaceProfile';
import type { GuideDeepLinkTarget } from '../../presentation/pages/system/guideNavigation';
import rawGuidanceData from './guidanceRegistryData.json';

export type GuidanceLanguage = 'fr' | 'ar' | 'en';
export type LocalizedText = Record<GuidanceLanguage, string>;

export type GuidanceSurfaceId =
  | 'dashboard_onboarding'
  | 'nexus_hub'
  | 'preventive_plan'
  | 'corrective_hub';

export type GuidanceRequirementLevel = 'REQUIRED' | 'RECOMMENDED' | 'OPTIONAL';

export interface GuidanceDocLink {
  label: LocalizedText;
  target: GuideDeepLinkTarget;
}

export interface GuidanceStepDefinition {
  id: string;
  order: number;
  requirement: GuidanceRequirementLevel;
  title: LocalizedText;
  shortTitle: LocalizedText;
  summary: LocalizedText;
  whyItMatters: LocalizedText;
  unlocks: LocalizedText;
  proTip: LocalizedText;
  docLink?: GuidanceDocLink;
  /** Optional app tab target for quick navigation from any page. */
  targetTab?: string;
}

export interface GuidanceFlowDefinition {
  surfaceId: GuidanceSurfaceId;
  preset: 'TEAM_FULL' | 'SOLO_EXPERT';
  badge: LocalizedText;
  title: LocalizedText;
  subtitle: LocalizedText;
  philosophyNote: LocalizedText;
  /** Logical GMAO sequence pills explaining end-to-end causality. */
  sequenceChain: LocalizedText[];
  steps: GuidanceStepDefinition[];
  footerDocs: GuidanceDocLink[];
}

interface GuidanceDataBundle {
  dashboardTeamFull: GuidanceFlowDefinition;
  dashboardSoloMeta: Omit<GuidanceFlowDefinition, 'steps'> & {
    step0Unlocks: LocalizedText;
    step2ProTip: LocalizedText;
    tailSteps: GuidanceStepDefinition[];
  };
  nexusHub: Record<'TEAM_FULL' | 'SOLO_EXPERT', GuidanceFlowDefinition>;
  preventive: GuidanceFlowDefinition;
  corrective: GuidanceFlowDefinition;
}

export function resolveGuidanceText(text: LocalizedText, lang: string): string {
  const key: GuidanceLanguage = lang === 'ar' || lang === 'en' ? lang : 'fr';
  return text[key] || text.fr;
}

const DATA = rawGuidanceData as unknown as GuidanceDataBundle;

const DASHBOARD_TEAM_FULL_FLOW: GuidanceFlowDefinition = DATA.dashboardTeamFull;

const DASHBOARD_SOLO_EXPERT_FLOW: GuidanceFlowDefinition = {
  surfaceId: DATA.dashboardSoloMeta.surfaceId,
  preset: DATA.dashboardSoloMeta.preset,
  badge: DATA.dashboardSoloMeta.badge,
  title: DATA.dashboardSoloMeta.title,
  subtitle: DATA.dashboardSoloMeta.subtitle,
  philosophyNote: DATA.dashboardSoloMeta.philosophyNote,
  sequenceChain: DATA.dashboardSoloMeta.sequenceChain,
  steps: [
    {
      ...DASHBOARD_TEAM_FULL_FLOW.steps[0],
      unlocks: DATA.dashboardSoloMeta.step0Unlocks,
    },
    { ...DASHBOARD_TEAM_FULL_FLOW.steps[1] },
    {
      ...DASHBOARD_TEAM_FULL_FLOW.steps[2],
      proTip: DATA.dashboardSoloMeta.step2ProTip,
    },
    ...DATA.dashboardSoloMeta.tailSteps,
  ],
  footerDocs: DATA.dashboardSoloMeta.footerDocs,
};

const NEXUS_HUB_GUIDANCE: Record<'TEAM_FULL' | 'SOLO_EXPERT', GuidanceFlowDefinition> =
  DATA.nexusHub;

const PREVENTIVE_GUIDANCE: GuidanceFlowDefinition = DATA.preventive;
const CORRECTIVE_GUIDANCE: GuidanceFlowDefinition = DATA.corrective;

/**
 * Pure selector returning the profile-aware contextual guidance definition for any supported GMAO surface.
 */
export function getContextualGuidance(
  surfaceId: GuidanceSurfaceId,
  workspaceProfile?: WorkspaceProfile | null
): GuidanceFlowDefinition {
  const isSolo = workspaceProfile?.preset === 'SOLO_EXPERT';

  switch (surfaceId) {
    case 'dashboard_onboarding':
      return isSolo ? DASHBOARD_SOLO_EXPERT_FLOW : DASHBOARD_TEAM_FULL_FLOW;
    case 'nexus_hub':
      return isSolo ? NEXUS_HUB_GUIDANCE.SOLO_EXPERT : NEXUS_HUB_GUIDANCE.TEAM_FULL;
    case 'preventive_plan':
      return { ...PREVENTIVE_GUIDANCE, preset: isSolo ? 'SOLO_EXPERT' : 'TEAM_FULL' };
    case 'corrective_hub':
      return { ...CORRECTIVE_GUIDANCE, preset: isSolo ? 'SOLO_EXPERT' : 'TEAM_FULL' };
    default:
      return isSolo ? DASHBOARD_SOLO_EXPERT_FLOW : DASHBOARD_TEAM_FULL_FLOW;
  }
}
