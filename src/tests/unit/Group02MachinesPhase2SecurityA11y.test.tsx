import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  isFormulaInjectionPayload,
  sanitizeExcelCellValue,
  sanitizeExcelRow,
  sanitizeExcelRows,
} from '../../utils/excelFormulaSanitizer';
import { GmaoFormulaSanitizer } from '../../utils/gmaoAdvancedEngine';
import { useModalDialogA11y } from '../../presentation/hooks/useModalDialogA11y';
import BatchQrPrintModal from '../../presentation/pages/machines/components/BatchQrPrintModal';
import {
  BlueprintDeleteModal,
  BlueprintFormulasModal,
} from '../../presentation/pages/machines/components/BlueprintModals';
import GmaoIndustrialDataGrid from '../../presentation/components/common/GmaoIndustrialDataGrid';
import { I18nProvider } from '../../i18n/I18nContext';

function NestedDialogsHarness({
  onCloseOuter,
  onCloseInner,
  innerOpen,
}: {
  onCloseOuter: () => void;
  onCloseInner: () => void;
  innerOpen: boolean;
}) {
  const outerRef = React.useRef<HTMLDivElement>(null);
  const innerRef = React.useRef<HTMLDivElement>(null);
  useModalDialogA11y({ open: true, onClose: onCloseOuter, dialogRef: outerRef });
  useModalDialogA11y({ open: innerOpen, onClose: onCloseInner, dialogRef: innerRef });

  return (
    <div>
      <div ref={outerRef} role="dialog" aria-modal="true" tabIndex={-1} data-testid="outer-dialog">
        <button type="button">Outer Action</button>
      </div>
      {innerOpen && (
        <div ref={innerRef} role="dialog" aria-modal="true" tabIndex={-1} data-testid="inner-dialog">
          <button type="button">Inner Action</button>
        </div>
      )}
    </div>
  );
}

describe('Group 02 (Parc Machines) — Phase 2 Security (OWASP CWE-1236) & WCAG 2.1 AA', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    document.body.style.overflow = '';
  });

  afterEach(() => {
    React.act(() => {
      root.unmount();
    });
    container.remove();
    document.body.style.overflow = '';
    vi.restoreAllMocks();
  });

  describe('OWASP CWE-1236 Excel Formula Injection Sanitizer', () => {
    it('neutralizes all dangerous leading formula prefixes and control characters', () => {
      const dangerousPayloads = [
        "=CMD|' /C calc'!A0",
        '+2+3+cmd|/C calc!A0',
        '-2+3+cmd|/C calc!A0',
        '@SUM(1+1)*cmd|/C calc!A0',
        '\t=1+1',
        '\r\n=HYPERLINK("https://evil.test","click")',
        '   =1+1',
        '\tPlain text after leading tab',
        '\nPlain text after leading newline',
        '\rPlain text after leading CR',
      ];

      for (const payload of dangerousPayloads) {
        expect(isFormulaInjectionPayload(payload)).toBe(true);
        const sanitized = sanitizeExcelCellValue(payload);
        expect(typeof sanitized).toBe('string');
        expect((sanitized as string).startsWith("'")).toBe(true);
        expect(sanitized).toBe(`'${payload}`);
        expect(GmaoFormulaSanitizer.sanitize(payload)).toBe(sanitized);
      }
    });

    it('preserves safe strings, numeric values (including negatives), booleans, and null/undefined', () => {
      expect(isFormulaInjectionPayload('Presse Hydraulique 120T')).toBe(false);
      expect(sanitizeExcelCellValue('Presse Hydraulique 120T')).toBe('Presse Hydraulique 120T');
      expect(sanitizeExcelCellValue('')).toBe('');
      expect(sanitizeExcelCellValue('  Normal indented text')).toBe('  Normal indented text');
      expect(sanitizeExcelCellValue("'=1+1")).toBe("'=1+1");
      expect(sanitizeExcelCellValue(-42.5)).toBe(-42.5);
      expect(sanitizeExcelCellValue(0)).toBe(0);
      expect(sanitizeExcelCellValue(true)).toBe(true);
      expect(sanitizeExcelCellValue(null)).toBeNull();
      expect(sanitizeExcelCellValue(undefined)).toBeUndefined();
    });

    it('sanitizes full export rows without mutating original objects', () => {
      const originalRows = [
        {
          'Code Machine': 'MAC-01',
          Désignation: '=HYPERLINK("http://evil.test","Panne")',
          Notes: '+SUM(A1:A5)',
          'Compteur Actuel': 1420,
          Criticité: 'A',
        },
        {
          'Code Machine': 'MAC-02',
          Désignation: 'Compresseur Vis',
          Notes: '  -1+1',
          'Compteur Actuel': -10,
          Criticité: 'B',
        },
      ];

      const singleRow = sanitizeExcelRow(originalRows[0]);
      expect(singleRow['Désignation']).toBe('\'=HYPERLINK("http://evil.test","Panne")');
      expect(originalRows[0]['Désignation']).toBe('=HYPERLINK("http://evil.test","Panne")');

      const sanitized = sanitizeExcelRows(originalRows);
      expect(sanitized).toHaveLength(2);
      expect(sanitized[0]['Code Machine']).toBe('MAC-01');
      expect(sanitized[0]['Désignation']).toBe('\'=HYPERLINK("http://evil.test","Panne")');
      expect(sanitized[0]['Notes']).toBe("'+SUM(A1:A5)");
      expect(sanitized[0]['Compteur Actuel']).toBe(1420);
      expect(sanitized[1]['Notes']).toBe("'  -1+1");
      expect(sanitized[1]['Compteur Actuel']).toBe(-10);
    });
  });

  describe('WCAG 2.1 AA Dialog Hook (Stack-Safe Escape, Scroll Lock & Focus Restore)', () => {
    it('closes only the topmost stacked dialog on Escape and restores overflow on full unmount', () => {
      const trigger = document.createElement('button');
      trigger.textContent = 'Open Trigger';
      document.body.appendChild(trigger);
      trigger.focus();

      const onCloseOuter = vi.fn();
      const onCloseInner = vi.fn();

      React.act(() => {
        root.render(
          <NestedDialogsHarness
            onCloseOuter={onCloseOuter}
            onCloseInner={onCloseInner}
            innerOpen={true}
          />
        );
      });

      expect(document.body.style.overflow).toBe('hidden');

      React.act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(onCloseInner).toHaveBeenCalledTimes(1);
      expect(onCloseOuter).not.toHaveBeenCalled();

      React.act(() => {
        root.render(
          <NestedDialogsHarness
            onCloseOuter={onCloseOuter}
            onCloseInner={onCloseInner}
            innerOpen={false}
          />
        );
      });

      expect(document.body.style.overflow).toBe('hidden');

      React.act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(onCloseOuter).toHaveBeenCalledTimes(1);

      React.act(() => {
        root.unmount();
      });
      expect(document.body.style.overflow).toBe('');
      expect(document.activeElement).toBe(trigger);

      trigger.remove();
      root = createRoot(container);
    });
  });

  describe('WCAG 2.1 AA Group Machine Modals & Industrial Data Grid', () => {
    it('BatchQrPrintModal exposes dialog semantics, labeled close button, and Escape dismissal', () => {
      const onClose = vi.fn();
      React.act(() => {
        root.render(
          <BatchQrPrintModal
            machines={[
              {
                id_machine_registered: 'MAC-01',
                designation: 'Presse 1',
                id_zone_default: 'Z-01',
              } as any,
            ]}
            zones={[{ id_zone: 'Z-01', libelle: 'Atelier Nord' } as any]}
            onClose={onClose}
          />
        );
      });

      const dialog = container.querySelector('[role="dialog"]');
      expect(dialog).not.toBeNull();
      expect(dialog?.getAttribute('aria-modal')).toBe('true');
      expect(dialog?.getAttribute('aria-labelledby')).toBe('batch-qr-print-title');
      expect(container.querySelector('#batch-qr-print-title')).not.toBeNull();
      expect(container.querySelector('button[aria-label="Fermer"]')).not.toBeNull();

      React.act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('BlueprintDeleteModal exposes alertdialog semantics and BlueprintFormulasModal exposes dialog semantics + Escape', () => {
      const setToDelete = vi.fn();
      const setShowFormulas = vi.fn();

      React.act(() => {
        root.render(
          <>
            <BlueprintDeleteModal
              toDelete={{ id_blueprint: 'BP-001', libelle: 'Schéma Presse' }}
              setToDelete={setToDelete}
              blueprintMachineCountMap={{ 'BP-001': 0 }}
              onDeleteBlueprint={vi.fn()}
            />
            <BlueprintFormulasModal
              showFormulasModal={true}
              setShowFormulasModal={setShowFormulas}
            />
          </>
        );
      });

      const alertDialog = container.querySelector('[role="alertdialog"]');
      expect(alertDialog).not.toBeNull();
      expect(alertDialog?.getAttribute('aria-modal')).toBe('true');
      expect(alertDialog?.getAttribute('aria-labelledby')).toBe('blueprint-delete-modal-title');

      const formulasDialog = container.querySelector('[role="dialog"]');
      expect(formulasDialog).not.toBeNull();
      expect(formulasDialog?.getAttribute('aria-modal')).toBe('true');
      expect(formulasDialog?.getAttribute('aria-labelledby')).toBe('blueprint-formulas-modal-title');
      expect(formulasDialog?.querySelector('button[aria-label="Fermer"]')).not.toBeNull();

      // Topmost dialog (BlueprintFormulasModal) closes first on Escape
      React.act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(setShowFormulas).toHaveBeenCalledWith(false);
      expect(setToDelete).not.toHaveBeenCalled();
    });

    it('GmaoIndustrialDataGrid renders th[scope="col"], accurate aria-sort, and supports Enter/Space keyboard sorting', () => {
      const onSort = vi.fn();
      React.act(() => {
        root.render(
          <I18nProvider>
            <GmaoIndustrialDataGrid
              columns={[
                { key: 'id', label: 'Code', sortable: true, render: (r: any) => r.id },
                { key: 'name', label: 'Libellé', sortable: true, render: (r: any) => r.name },
                { key: 'notes', label: 'Notes', sortable: false, render: (r: any) => r.notes },
              ]}
              data={[{ id: 'FAM-01', name: 'Presses', notes: 'OK' }]}
              rowKey={(r: any) => r.id}
              showRowNumber={false}
              sortField="id"
              sortOrder="asc"
              onSort={onSort}
            />
          </I18nProvider>
        );
      });

      const headers = Array.from(container.querySelectorAll('thead th'));
      expect(headers).toHaveLength(3);

      for (const th of headers) {
        expect(th.getAttribute('scope')).toBe('col');
      }

      expect(headers[0].getAttribute('aria-sort')).toBe('ascending');
      expect(headers[0].getAttribute('tabindex')).toBe('0');
      expect(headers[1].getAttribute('aria-sort')).toBe('none');
      expect(headers[1].getAttribute('tabindex')).toBe('0');
      expect(headers[2].getAttribute('aria-sort')).toBeNull();
      expect(headers[2].getAttribute('tabindex')).toBeNull();

      React.act(() => {
        headers[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        headers[0].dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      });

      expect(onSort).toHaveBeenNthCalledWith(1, 'name');
      expect(onSort).toHaveBeenNthCalledWith(2, 'id');
    });
  });
});
