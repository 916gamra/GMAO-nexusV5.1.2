import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nContext';
import {
  applyWorkspacePreset,
  refreshWorkspaceProfileCache,
} from '../../core/workspace/workspaceProfile';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import PreventiveSecondaryView from '../../presentation/pages/preventive/PreventiveSecondaryView';
import PreventiveAnnualWorkloadCard from '../../presentation/pages/preventive/components/PreventiveAnnualWorkloadCard';
import PreventiveAnalyticsView from '../../presentation/pages/preventive/components/PreventiveAnalyticsView';
import { PreventiveMetersView } from '../../presentation/pages/preventive/components/PreventiveMetersView';
import frPreventive from '../../i18n/locales/fr/preventive.json';
import arPreventive from '../../i18n/locales/ar/preventive.json';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', username: 'admin', name: 'Admin', role: 'ADMIN' },
    currentUser: { id: 'admin-1', username: 'admin', name: 'Admin', role: 'ADMIN' },
  }),
}));

describe('Preventive Maintenance — Phase 2 UI/UX Polish, Copy Cleanup, tabular-nums & Keyboard A11y', () => {
  let container: HTMLDivElement;
  let root: Root;

  const renderInRoot = (ui: React.ReactElement) => {
    React.act(() => {
      root.render(<I18nProvider>{ui}</I18nProvider>);
    });
  };

  beforeEach(() => {
    localStorage.clear();
    storageService.removeItem(STORAGE_KEYS.WORKSPACE_PROFILE);
    refreshWorkspaceProfileCache();
    applyWorkspacePreset('TEAM_FULL');

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    React.act(() => {
      root.unmount();
    });
    container.remove();
    storageService.removeItem(STORAGE_KEYS.WORKSPACE_PROFILE);
    refreshWorkspaceProfileCache();
  });

  it('removes internal "(Page Secondaire)" copy and localizes subtitle badges in FR and AR', () => {
    expect(frPreventive.referentiel.title).not.toContain('Page Secondaire');
    expect(frPreventive.referentiel.subtitle_badge).toBe('MODULES DE CONFIGURATION');
    expect(arPreventive.referentiel.subtitle_badge).toBe('وحدات الإعداد');

    renderInRoot(
      <PreventiveSecondaryView
        actions={[]}
        guides={[]}
        machines={[]}
        zones={[]}
        technicians={[]}
        stockItems={[]}
        onNavigateToMainView={vi.fn()}
        showToast={vi.fn()}
      />
    );

    expect(container.textContent).not.toContain('Page Secondaire');
    expect(container.textContent).toContain('Ingénierie & Référentiel Préventif');
    expect(container.querySelector('[data-testid="preventive-secondary-solo-badge"]')).toBeNull();

    React.act(() => {
      applyWorkspacePreset('SOLO_EXPERT');
    });
    renderInRoot(
      <PreventiveSecondaryView
        actions={[]}
        guides={[]}
        machines={[]}
        zones={[]}
        technicians={[]}
        stockItems={[]}
        onNavigateToMainView={vi.fn()}
        showToast={vi.fn()}
      />
    );
    expect(container.querySelector('[data-testid="preventive-secondary-solo-badge"]')).toBeTruthy();
  });

  it('applies nexus-icon-box and tabular-nums on PreventiveAnnualWorkloadCard and PreventiveAnalyticsView', () => {
    renderInRoot(<PreventiveAnnualWorkloadCard tasks={[]} machines={[]} />);
    expect(container.querySelector('.nexus-icon-box')).toBeTruthy();
    expect(container.querySelectorAll('.tabular-nums').length).toBeGreaterThanOrEqual(4);

    renderInRoot(
      <PreventiveAnalyticsView
        tasks={[]}
        executions={[]}
        machines={[]}
        stockItems={[]}
        mouvements={[]}
        correctiveInterventions={[]}
      />
    );
    expect(container.querySelectorAll('.tabular-nums').length).toBeGreaterThanOrEqual(4);
  });

  it('supports keyboard activation (Enter/Space) and aria-pressed on PreventiveMetersView filter KPI cards', () => {
    renderInRoot(
      <PreventiveMetersView
        machines={[]}
        tasks={[]}
        meterReadings={[]}
        onRecordReading={vi.fn()}
        onBatchRecordReadings={vi.fn()}
      />
    );

    const overdueCard = Array.from(container.querySelectorAll('[role="button"]')).find((el) =>
      /Échues au Compteur/i.test(el.textContent || '')
    ) as HTMLElement | undefined;
    expect(overdueCard).toBeTruthy();
    expect(overdueCard?.getAttribute('tabindex')).toBe('0');
    expect(overdueCard?.getAttribute('aria-pressed')).toBe('false');

    React.act(() => {
      overdueCard!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(overdueCard?.getAttribute('aria-pressed')).toBe('true');

    React.act(() => {
      overdueCard!.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    });
    expect(overdueCard?.getAttribute('aria-pressed')).toBe('false');
  });
});
