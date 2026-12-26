import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { I18nProvider } from '../../i18n/I18nContext';
import ContextualGuideCard from '../../presentation/components/common/ContextualGuideCard';
import {
  installCopySelectionGuard,
  copyToClipboardGuarded,
} from '../../core/security/copySelectionGuard';

describe('Step 1: CircuitBrainIcon & Global Anti-Copy/Anti-Selection Guard', () => {
  let cleanupGuard: (() => void) | null = null;
  let container: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  afterEach(async () => {
    cleanupGuard?.();
    cleanupGuard = null;
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
      container = null;
    }
    vi.restoreAllMocks();
  });

  it('renders electronic CircuitBrainIcon in ContextualGuideCard with zero AI Sparkles SVG', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(
        <I18nProvider>
          <ContextualGuideCard surfaceId="dashboard_onboarding" />
        </I18nProvider>
      );
    });

    // Must not render lucide-sparkles icon
    expect(container.querySelector('.lucide-sparkles')).toBeNull();
    // Must render the electronic circuit brain paths with 4 circuit node circles (2 instances: header + philosophy strip)
    const circuitCircles = container.querySelectorAll('svg circle[r=".5"]');
    expect(circuitCircles.length).toBeGreaterThanOrEqual(8);
  });

  it('blocks manual copy, cut, selectstart, dblclick selection, and Ctrl+C/X/A inside inputs', () => {
    cleanupGuard = installCopySelectionGuard(document);

    const input = document.createElement('input');
    input.type = 'text';
    input.value = 'ROUL-SKF-6204';
    document.body.appendChild(input);

    try {
      input.focus();
      input.setSelectionRange(0, 4);

      const copyEv = new Event('copy', { bubbles: true, cancelable: true });
      input.dispatchEvent(copyEv);
      expect(copyEv.defaultPrevented).toBe(true);
      expect(input.selectionStart).toBe(input.selectionEnd);

      const cutEv = new Event('cut', { bubbles: true, cancelable: true });
      input.dispatchEvent(cutEv);
      expect(cutEv.defaultPrevented).toBe(true);

      const selectStartEv = new Event('selectstart', { bubbles: true, cancelable: true });
      input.dispatchEvent(selectStartEv);
      expect(selectStartEv.defaultPrevented).toBe(true);

      input.setSelectionRange(0, 8);
      const dblClickEv = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
      input.dispatchEvent(dblClickEv);
      expect(dblClickEv.defaultPrevented).toBe(true);
      expect(input.selectionStart).toBe(input.selectionEnd);

      const ctrlCEv = new KeyboardEvent('keydown', {
        key: 'c',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(ctrlCEv);
      expect(ctrlCEv.defaultPrevented).toBe(true);

      const ctrlAEv = new KeyboardEvent('keydown', {
        key: 'a',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(ctrlAEv);
      expect(ctrlAEv.defaultPrevented).toBe(true);

      // Programmatic 'select' (used by autofill / replacement) must not collapse selection range
      input.setSelectionRange(0, input.value.length);
      input.dispatchEvent(new Event('select', { bubbles: true }));
      expect(input.selectionStart).toBe(0);
      expect(input.selectionEnd).toBe(input.value.length);

      // Normal typing and Paste (Ctrl+V) remain permitted
      const ctrlVEv = new KeyboardEvent('keydown', {
        key: 'v',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(ctrlVEv);
      expect(ctrlVEv.defaultPrevented).toBe(false);
    } finally {
      document.body.removeChild(input);
    }
  });

  it('allows explicit programmatic copy icons via copyToClipboardGuarded', async () => {
    cleanupGuard = installCopySelectionGuard(document);

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const ok = await copyToClipboardGuarded('PDR-2026-001');
    expect(ok).toBe(true);
    expect(writeTextMock).toHaveBeenCalledWith('PDR-2026-001');
  });
});
