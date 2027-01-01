import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SettingsBackupAuditTab from '../../presentation/pages/settings/components/SettingsBackupAuditTab';
import { useGmaoStore } from '../../store/useGmaoStore';
import type { IAuditEvent } from '../../types/audit';

const TEST_AUDIT_EVENTS: IAuditEvent[] = [
  {
    id: 'audit-seq-1',
    ts: '2026-12-28T08:00:00.000Z',
    actorId: 'u-admin',
    actorName: 'A. Mansouri',
    actorRole: 'ADMIN',
    actionType: 'STOCK_INITIAL_CHANGED',
    entityType: 'STOCK_ITEM',
    entityId: 'RLT-6205',
    before: null,
    after: { stockInitial: 12, prixUnitaire: 110 },
    meta: { summary: 'Création initiale RLT-6205' },
  },
  {
    id: 'audit-seq-2',
    ts: '2026-12-28T09:15:00.000Z',
    actorId: 'u-mgr',
    actorName: 'K. Bennani',
    actorRole: 'MANAGER',
    actionType: 'MACHINE_ARCHIVED',
    entityType: 'MACHINE',
    entityId: 'M-COMP-04',
    before: { status: 'ACTIVE', zone: 'Z-UTIL' },
    after: { status: 'ARCHIVEE', zone: 'Z-UTIL' },
    meta: { summary: 'Archivage compresseur M-COMP-04' },
  },
  {
    id: 'audit-seq-3',
    ts: '2026-12-28T10:45:00.000Z',
    actorId: 'u-admin',
    actorName: 'A. Mansouri',
    actorRole: 'ADMIN',
    actionType: 'STOCK_PRICE_CHANGED',
    entityType: 'STOCK_ITEM',
    entityId: 'RLT-6205',
    before: { stockInitial: 12, prixUnitaire: 110 },
    after: { stockInitial: 12, prixUnitaire: 145 },
    meta: { summary: 'Révision tarif fournisseur' },
  },
];

function byTestId(testId: string): HTMLElement | null {
  return document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
}

async function flushAsync(rounds = 6): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
    });
  }
}

describe('TimeTravelInspectorModal UI integration', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    useGmaoStore.setState({ auditEvents: [] });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('shows honest empty WAL state when 0 audit events exist (Zero Silent Seed)', async () => {
    const onNotify = vi.fn();
    act(() => {
      root.render(
        <SettingsBackupAuditTab
          auditSubTab="events"
          setAuditSubTab={vi.fn()}
          setShowBackupManagerModal={vi.fn()}
          handleExportBackup={vi.fn()}
          handleRestoreBackup={vi.fn()}
          currentUser={{ id: 'u-admin', name: 'A. Mansouri', role: 'ADMIN' }}
          showToast={onNotify}
        />
      );
    });

    const openBtn = byTestId('open-time-travel-inspector-btn');
    expect(openBtn).not.toBeNull();
    act(() => {
      openBtn?.click();
    });

    expect(byTestId('time-travel-inspector-modal')).not.toBeNull();
    expect(byTestId('time-travel-empty-state')).not.toBeNull();
    expect(byTestId('time-travel-seq-kpi')?.textContent).toContain('seq #0');

    // Even in empty factory mode, 1-bit tamper self-test works deterministically
    act(() => {
      byTestId('time-travel-tamper-proof-btn')?.click();
    });
    await flushAsync();

    const tamperCard = byTestId('time-travel-tamper-proof-card');
    expect(tamperCard).not.toBeNull();
    expect(tamperCard?.textContent).toContain('NXWL_SHA256_INTEGRITY_FAILED');
    expect(tamperCard?.textContent).toContain('WAL_CORRUPTION_DETECTED_AT_SEQ_1');
  });

  it('reconstructs historical Point-in-Time states, seals NXWL envelope, and proves 1-bit tamper detection', async () => {
    useGmaoStore.setState({ auditEvents: TEST_AUDIT_EVENTS });
    const onNotify = vi.fn();

    act(() => {
      root.render(
        <SettingsBackupAuditTab
          auditSubTab="events"
          setAuditSubTab={vi.fn()}
          setShowBackupManagerModal={vi.fn()}
          handleExportBackup={vi.fn()}
          handleRestoreBackup={vi.fn()}
          currentUser={{ id: 'u-admin', name: 'A. Mansouri', role: 'ADMIN' }}
          showToast={onNotify}
        />
      );
    });

    act(() => {
      byTestId('open-time-travel-inspector-btn')?.click();
    });

    expect(byTestId('time-travel-inspector-modal')).not.toBeNull();

    // Initially at head seq #3: 2 entities reconstructed, RLT-6205 has prixUnitaire = 145
    expect(byTestId('time-travel-seq-kpi')?.textContent).toContain('seq #3');
    expect(byTestId('time-travel-reconstructed-count')?.textContent).toContain('2 entité(s)');
    expect(byTestId('reconstructed-entity-RLT-6205')?.textContent).toContain('145');

    // Scrub back to seq #1 via timeline entry click: only RLT-6205 exists with prixUnitaire = 110
    act(() => {
      byTestId('time-travel-wal-entry-1')?.click();
    });
    expect(byTestId('time-travel-seq-kpi')?.textContent).toContain('seq #1');
    expect(byTestId('time-travel-reconstructed-count')?.textContent).toContain('1 entité(s)');
    expect(byTestId('reconstructed-entity-RLT-6205')?.textContent).toContain('110');
    expect(byTestId('reconstructed-entity-M-COMP-04')).toBeNull();

    // Seal & verify NXWL binary envelope (OPFS / Memory fallback)
    act(() => {
      byTestId('time-travel-seal-nxwl-btn')?.click();
    });
    await flushAsync();

    const sealCard = byTestId('time-travel-nxwl-seal-card');
    expect(sealCard).not.toBeNull();
    expect(sealCard?.textContent).toContain('seq #3');
    expect(byTestId('time-travel-nxwl-sha256')?.textContent).toMatch(/[a-f0-9]{64}/);
    expect(byTestId('time-travel-export-nxwl-btn')).not.toBeNull();
    expect(onNotify).toHaveBeenCalled();

    // Run 1-bit tamper self-test on populated store
    act(() => {
      byTestId('time-travel-tamper-proof-btn')?.click();
    });
    await flushAsync();

    const tamperCard = byTestId('time-travel-tamper-proof-card');
    expect(tamperCard).not.toBeNull();
    expect(tamperCard?.textContent).toContain('NXWL_SHA256_INTEGRITY_FAILED');
    expect(tamperCard?.textContent).toContain('WAL_CORRUPTION_DETECTED_AT_SEQ_1');
  });
});
