import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { useGmaoStore } from '../../store/useGmaoStore';
import { storageService } from '../../utils/storageService';
import AtelierFabricationTab from '../../presentation/pages/corrective/AtelierFabricationTab';

let mockAuthUser: { id: string; name: string; nom: string; role: string } = {
  id: 'ADM-01',
  name: 'Chef Atelier',
  nom: 'Chef Atelier',
  role: 'ADMIN',
};

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuthUser,
  }),
}));

function setInputValue(el: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function setSelectValue(el: HTMLSelectElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('ShopFloorTpmAndMetrologyPanel UI Integration', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    storageService.setItem(STORAGE_KEYS.TPM_FUGUAI_TAGS, []);
    storageService.setItem(STORAGE_KEYS.METROLOGY_INSTRUMENTS, []);
    storageService.setItem(STORAGE_KEYS.METROLOGY_MEASUREMENTS, []);
    mockAuthUser = {
      id: 'ADM-01',
      name: 'Chef Atelier',
      nom: 'Chef Atelier',
      role: 'ADMIN',
    };

    useGmaoStore.setState({
      machines: [],
      workshopOrders: [],
      correctiveInterventions: [],
      auditEvents: [],
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root.unmount();
      });
    }
    container?.remove();
  });

  it('keeps BR/RECT orders default and displays honest empty TPM/Metrology states on empty factory', () => {
    act(() => {
      root.render(<AtelierFabricationTab showToast={vi.fn()} />);
    });

    expect(container.textContent).toContain('Bons Atelier (BR / RECT)');
    const tpmTab = container.querySelector('[data-testid="atelier-tab-tpm-metrology"]') as HTMLButtonElement;
    expect(tpmTab).not.toBeNull();

    act(() => {
      tpmTab.click();
    });

    expect(container.querySelector('[data-testid="shopfloor-tpm-metrology-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="fuguai-empty-state"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="metrology-empty-gauges"]')).not.toBeNull();
  });

  it('executes complete Fuguai workflow (create -> escalate -> validation -> resolve) and ISO 14253-1 metrology checks', () => {
    const sampleMachines = [
      {
        id_machine_registered: 'MAC-TOR-01',
        code_machine: 'MAC-TOR-01',
        designation: 'Tour CNC Mazak',
        statut: 'Active',
        asset_class: 'PRODUCTION',
      },
    ];

    useGmaoStore.setState({
      machines: sampleMachines as never,
      correctiveInterventions: [
        {
          id: 'BT-770',
          num_bt: 'BT-770',
          code_machine: 'MAC-TOR-01',
          statut: 'EN_COURS',
          action_fermee: 'NON',
        },
      ] as never,
    });

    const toastSpy = vi.fn();
    act(() => {
      root.render(<AtelierFabricationTab showToast={toastSpy} />);
    });

    const tpmTab = container.querySelector('[data-testid="atelier-tab-tpm-metrology"]') as HTMLButtonElement;
    act(() => {
      tpmTab.click();
    });

    // 1. Create a White Fuguai Tag
    const newBtn = container.querySelector('[data-testid="fuguai-new-btn"]') as HTMLButtonElement;
    act(() => {
      newBtn.click();
    });

    const descInput = container.querySelector('#fuguai-description-input') as HTMLInputElement;
    act(() => {
      setInputValue(descInput, 'Fuite huile carter broche');
    });

    const createForm = container.querySelector('[data-testid="fuguai-create-form"]') as HTMLFormElement;
    act(() => {
      createForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    const tagsAfterCreate = storageService.getItem<Array<{ tagId: string; status: string }>>(
      STORAGE_KEYS.TPM_FUGUAI_TAGS,
      []
    );
    expect(tagsAfterCreate).toHaveLength(1);
    expect(tagsAfterCreate[0]?.status).toBe('OPEN');

    // 2. Escalate to existing BT-770
    const escalateOpenBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Escalader vers BT Rouge')
    ) as HTMLButtonElement;
    act(() => {
      escalateOpenBtn.click();
    });

    const btSelect = container.querySelector(`#escalate-bt-${tagsAfterCreate[0].tagId}`) as HTMLSelectElement;
    act(() => {
      setSelectValue(btSelect, 'BT-770');
    });

    const confirmEscBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirmer Escalade BT Rouge')
    ) as HTMLButtonElement;
    act(() => {
      confirmEscBtn.click();
    });

    const tagsAfterEsc = storageService.getItem<Array<{ status: string; color: string; linkedWorkOrderId?: string }>>(
      STORAGE_KEYS.TPM_FUGUAI_TAGS,
      []
    );
    expect(tagsAfterEsc[0]?.status).toBe('ESCALATED_TO_BT');
    expect(tagsAfterEsc[0]?.color).toBe('RED_MAINTENANCE_SPECIALIST');
    expect(tagsAfterEsc[0]?.linkedWorkOrderId).toBe('BT-770');

    // 3. Reject < 5 chars countermeasure, then resolve with valid countermeasure
    const resolveOpenBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Clôturer Fuguai')
    ) as HTMLButtonElement;
    act(() => {
      resolveOpenBtn.click();
    });

    const measureInput = container.querySelector(
      `#resolve-measure-${tagsAfterCreate[0].tagId}`
    ) as HTMLInputElement;
    act(() => {
      setInputValue(measureInput, 'OK');
    });

    const confirmResolveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Valider Clôture TPM')
    ) as HTMLButtonElement;
    act(() => {
      confirmResolveBtn.click();
    });
    expect(container.textContent).toContain('minimum 5 caractères');

    act(() => {
      setInputValue(measureInput, 'Remplacement joint SPI broche + essai 2h');
    });
    act(() => {
      confirmResolveBtn.click();
    });

    const tagsAfterResolve = storageService.getItem<Array<{ status: string }>>(
      STORAGE_KEYS.TPM_FUGUAI_TAGS,
      []
    );
    expect(tagsAfterResolve[0]?.status).toBe('RESOLVED');

    // 4. Register active gauge + run Guard Band ISO 14253-1 measurement
    const addGaugeBtn = container.querySelector('[data-testid="metrology-new-gauge-btn"]') as HTMLButtonElement;
    act(() => {
      addGaugeBtn.click();
    });

    const serialInput = container.querySelector('#gauge-serial-input') as HTMLInputElement;
    const gaugeDesigInput = container.querySelector('#gauge-designation-input') as HTMLInputElement;
    const uncInput = container.querySelector('#gauge-uncertainty-input') as HTMLInputElement;
    act(() => {
      setInputValue(serialInput, 'CAL-01');
      setInputValue(gaugeDesigInput, 'Clé couple numérique');
      setInputValue(uncInput, '0.5');
    });

    const addGaugeForm = container.querySelector('[data-testid="metrology-add-gauge-form"]') as HTMLFormElement;
    act(() => {
      addGaugeForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(container.querySelector('[data-testid="gauge-card-CAL-01"]')).not.toBeNull();

    const valInput = container.querySelector('#check-measured-input') as HTMLInputElement;
    const lslInput = container.querySelector('#check-lsl-input') as HTMLInputElement;
    const uslInput = container.querySelector('#check-usl-input') as HTMLInputElement;
    act(() => {
      setInputValue(valInput, '54.7');
      setInputValue(lslInput, '45');
      setInputValue(uslInput, '55');
    });

    const checkForm = container.querySelector('[data-testid="metrology-check-form"]') as HTMLFormElement;
    act(() => {
      checkForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    const verdictBanner = container.querySelector('[data-testid="metrology-last-verdict"]');
    expect(verdictBanner?.textContent).toContain('Zone de Garde ISO 14253-1');
    expect(verdictBanner?.textContent).toContain('TUR = 10');

    // 5. Quarantine gauge and verify legal rejection
    const quarantineBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mettre en Quarantaine')
    ) as HTMLButtonElement;
    act(() => {
      quarantineBtn.click();
    });

    act(() => {
      checkForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    const blockedBanner = container.querySelector('[data-testid="metrology-last-verdict"]');
    expect(blockedBanner?.textContent).toContain('INSTRUMENT_QUARANTINED_OR_LOST');
    expect(toastSpy).toHaveBeenCalled();
  });

  it('enforces read-only protections for VIEWER role', () => {
    mockAuthUser = {
      id: 'VIEW-01',
      name: 'Auditeur Qualité',
      nom: 'Auditeur Qualité',
      role: 'VIEWER',
    };

    act(() => {
      root.render(<AtelierFabricationTab showToast={vi.fn()} />);
    });

    const tpmTab = container.querySelector('[data-testid="atelier-tab-tpm-metrology"]') as HTMLButtonElement;
    act(() => {
      tpmTab.click();
    });

    expect(container.querySelector('[data-testid="fuguai-new-btn"]')).toBeNull();
    expect(container.querySelector('[data-testid="metrology-new-gauge-btn"]')).toBeNull();
    const checkSubmit = container.querySelector(
      '[data-testid="metrology-check-form"] button[type="submit"]'
    ) as HTMLButtonElement;
    expect(checkSubmit.disabled).toBe(true);
  });
});
