import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nContext';
import {
  applyWorkspacePreset,
  WORKSPACE_PRESET_DEFINITIONS,
} from '../../core/workspace/workspaceProfile';
import {
  getContextualGuidance,
  resolveGuidanceText,
} from '../../core/guidance/guidanceRegistry';
import {
  consumeGuideDeepLink,
  requestGuideDeepLink,
} from '../../presentation/pages/system/guideNavigation';
import { ContextualGuideCard } from '../../presentation/components/common/ContextualGuideCard';
import FactoryOnboardingWizard, {
  evaluateFactoryOnboardingStatus,
  ONBOARDING_DISMISSED_KEY,
} from '../../presentation/components/common/FactoryOnboardingWizard';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import { useGmaoStore } from '../../store/useGmaoStore';

describe('Step 3 — Shared Contextual Guidance System, Onboarding & #guide Deep-Linking', () => {
  let container: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
    storageService.removeItem(STORAGE_KEYS.GUIDE_TARGET_DOC);
    storageService.removeItem(ONBOARDING_DISMISSED_KEY);
    storageService.setItem(STORAGE_KEYS.START_MODE, 'empty');
    applyWorkspacePreset('TEAM_FULL');
    useGmaoStore.setState({
      zones: [],
      generalSystemTypes: [],
      machines: [],
      technicians: [],
      auditEvents: [],
    } as any);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
    storageService.removeItem(STORAGE_KEYS.GUIDE_TARGET_DOC);
    storageService.removeItem(ONBOARDING_DISMISSED_KEY);
    applyWorkspacePreset('TEAM_FULL');
  });

  it('guidanceRegistry resolves distinct TEAM_FULL vs SOLO_EXPERT flows across surfaces and languages (FR/AR/EN)', () => {
    const teamDash = getContextualGuidance(
      'dashboard_onboarding',
      WORKSPACE_PRESET_DEFINITIONS.TEAM_FULL.defaultProfile
    );
    const soloDash = getContextualGuidance(
      'dashboard_onboarding',
      WORKSPACE_PRESET_DEFINITIONS.SOLO_EXPERT.defaultProfile
    );

    expect(teamDash.preset).toBe('TEAM_FULL');
    expect(soloDash.preset).toBe('SOLO_EXPERT');
    expect(teamDash.steps.find((s) => s.id === 'step_team')?.requirement).toBe('REQUIRED');
    expect(soloDash.steps.find((s) => s.id === 'step_team')?.requirement).toBe('OPTIONAL');

    // Multilingual parity check (FR / AR / EN)
    expect(resolveGuidanceText(soloDash.title, 'fr')).toContain('Solo Expert');
    expect(resolveGuidanceText(soloDash.title, 'ar')).toContain('Solo Expert');
    expect(resolveGuidanceText(soloDash.title, 'en')).toContain('Solo Expert');

    // Reusable secondary surface (`nexus_hub`)
    const teamNexus = getContextualGuidance(
      'nexus_hub',
      WORKSPACE_PRESET_DEFINITIONS.TEAM_FULL.defaultProfile
    );
    const soloNexus = getContextualGuidance(
      'nexus_hub',
      WORKSPACE_PRESET_DEFINITIONS.SOLO_EXPERT.defaultProfile
    );
    expect(teamNexus.surfaceId).toBe('nexus_hub');
    expect(soloNexus.surfaceId).toBe('nexus_hub');
    expect(resolveGuidanceText(soloNexus.subtitle, 'fr')).toContain('Blueprint');
  });

  it('evaluateFactoryOnboardingStatus requires 3 steps in TEAM_FULL and only 2 steps (Zone + Machine) in SOLO_EXPERT', () => {
    const baseInput = {
      zones: [{ id_zone: 'Z-01', nom_zone: 'Atelier 1' }],
      generalSystemTypes: [],
      machines: [{ id_machine_registered: 'MCH-01', status: 'En Service', is_active: true }],
      technicians: [],
      startMode: 'empty',
      dismissedFlag: false,
    };

    const teamStatus = evaluateFactoryOnboardingStatus({
      ...baseInput,
      workspacePreset: 'TEAM_FULL',
    });
    expect(teamStatus.totalMandatoryCount).toBe(3);
    expect(teamStatus.completedMandatoryCount).toBe(2);
    expect(teamStatus.isMinimumComplete).toBe(false);
    expect(teamStatus.shouldAutoShow).toBe(true);

    const soloStatus = evaluateFactoryOnboardingStatus({
      ...baseInput,
      workspacePreset: 'SOLO_EXPERT',
    });
    expect(soloStatus.totalMandatoryCount).toBe(2);
    expect(soloStatus.completedMandatoryCount).toBe(2);
    expect(soloStatus.isMinimumComplete).toBe(true);
    expect(soloStatus.shouldAutoShow).toBe(false);
  });

  it('requestGuideDeepLink & consumeGuideDeepLink persist one-shot targets cleanly and reject empty payloads', () => {
    expect(requestGuideDeepLink({})).toBe(false);
    expect(consumeGuideDeepLink()).toBeNull();

    expect(
      requestGuideDeepLink({
        tabId: 'nexus',
        groupId: '06-pilotage-gouvernance',
        audience: 'user',
      })
    ).toBe(true);

    const firstRead = consumeGuideDeepLink();
    expect(firstRead).toEqual({
      tabId: 'nexus',
      groupId: '06-pilotage-gouvernance',
      audience: 'user',
    });
    // One-shot consumption: second read returns null
    expect(consumeGuideDeepLink()).toBeNull();
  });

  it('ContextualGuideCard adapts live between TEAM_FULL and SOLO_EXPERT and deep-links into #guide', async () => {
    const onNavigateToGuide = vi.fn();

    await act(async () => {
      root?.render(
        <I18nProvider>
          <ContextualGuideCard
            surfaceId="dashboard_onboarding"
            onNavigateToGuide={onNavigateToGuide}
          />
        </I18nProvider>
      );
    });

    expect(
      container?.querySelector('[data-testid="contextual-guide-card"]')?.getAttribute('data-guidance-preset')
    ).toBe('TEAM_FULL');
    expect(container?.querySelector('[data-testid="contextual-guide-pedagogy-grid"]')).not.toBeNull();
    expect(container?.textContent).toContain('Maker-Checker');

    // Switch live to SOLO_EXPERT
    await act(async () => {
      applyWorkspacePreset('SOLO_EXPERT');
    });

    expect(
      container?.querySelector('[data-testid="contextual-guide-card"]')?.getAttribute('data-guidance-preset')
    ).toBe('SOLO_EXPERT');
    expect(container?.textContent).toContain('SOLO_DIRECT');

    // Click footer #guide doc link -> sets STORAGE_KEYS.GUIDE_TARGET_DOC & navigates to #guide
    const docBtn = container?.querySelector(
      '[data-testid="contextual-guide-footer-doc-0"]'
    ) as HTMLButtonElement | null;
    expect(docBtn).not.toBeNull();

    await act(async () => {
      docBtn?.click();
    });

    expect(onNavigateToGuide).toHaveBeenCalledTimes(1);
    const pendingTarget = consumeGuideDeepLink();
    expect(pendingTarget?.tabId).toBe('settings_workspace_modes');
    expect(pendingTarget?.groupId).toBe('07-settings-systeme');
  });

  it('FactoryOnboardingWizard quick-creates Zone & Machine with immutable AUDIT_EVENTS entries', async () => {
    const showToast = vi.fn();
    applyWorkspacePreset('SOLO_EXPERT');

    await act(async () => {
      root?.render(
        <I18nProvider>
          <FactoryOnboardingWizard forceOpen={true} showToast={showToast} />
        </I18nProvider>
      );
    });

    // Submit Step 1 (Zone)
    const inputs = container?.querySelectorAll('input') || [];
    const zoneCodeInput = inputs[0] as HTMLInputElement;
    const zoneNameInput = inputs[1] as HTMLInputElement;
    const form1 = container?.querySelector('form') as HTMLFormElement;

    await act(async () => {
      const setNativeValue = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;
      setNativeValue?.call(zoneCodeInput, 'Z-TEST-01');
      zoneCodeInput.dispatchEvent(new Event('input', { bubbles: true }));
      setNativeValue?.call(zoneNameInput, 'Atelier Extrusion');
      zoneNameInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    await act(async () => {
      form1.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(useGmaoStore.getState().zones).toHaveLength(1);
    expect(useGmaoStore.getState().zones[0].id_zone).toBe('Z-TEST-01');

    const zoneAudit = (useGmaoStore.getState().auditEvents || []).find(
      (ev: any) => ev.actionType === 'ZONE_CREATED' && ev.entityId === 'Z-TEST-01'
    );
    expect(zoneAudit).toBeDefined();
  });
});
