import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_ORDER_QUANTITY,
  sanitizeIndustrialText,
  validateDashboardPurchaseOrder,
} from '../../core/domain/dashboardOrderValidation';
import { computeMachineHealthSummary } from '../../core/domain/DashboardEngine';
import {
  DashboardPurchaseOrderModal,
  type DashboardOrderFormState,
} from '../../presentation/pages/dashboard/components/DashboardModals';
import { DashboardLogisticsAndAnalyticsSection } from '../../presentation/pages/dashboard/components/DashboardLogisticsAndAnalyticsSection';
import { DashboardSectionErrorBoundary } from '../../presentation/pages/dashboard/components/DashboardSectionErrorBoundary';

const mockT = (key: string) => key;

function setNativeInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    input instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('Dashboard Full Team — Phase 3 Performance & Phase 4 Security Hardening', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
    vi.restoreAllMocks();
  });

  describe('Zod Purchase Order Validation Boundary', () => {
    it('accepts a valid purchase order and strips ASCII control characters', () => {
      expect(sanitizeIndustrialText('  SKF\u0000\t  6204\r\n  ')).toBe('SKF 6204');

      const result = validateDashboardPurchaseOrder(
        {
          ref: '  ROUL-6204\u0007  ',
          designation: 'Roulement\u0000 à billes  ',
          quantite: 12,
          order_nature: 'STOCK_PERMANENT',
          code_bon: 'CMD-2026-009',
          fournisseur: 'SKF\tMaroc',
          technicien: 'Karim',
          id_zone: '',
          id_machine_registered: '',
          commentaire: 'Urgent\r\nligne 1',
        },
        ['CMD-2026-001', 'CMD-2026-002']
      );

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.resolvedCodeBon).toBe('CMD-2026-009');
        expect(result.data.ref).toBe('ROUL-6204');
        expect(result.data.designation).toBe('Roulement à billes');
        expect(result.data.fournisseur).toBe('SKF Maroc');
        expect(result.data.commentaire).toBe('Urgent ligne 1');
      }
    });

    it('rejects duplicate code_bon case-insensitively', () => {
      const result = validateDashboardPurchaseOrder(
        {
          ref: 'ROUL-6204',
          quantite: 4,
          order_nature: 'STOCK_PERMANENT',
          code_bon: 'cmd-2026-001',
        },
        ['CMD-2026-001']
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('existe déjà');
      }
    });

    it('rejects invalid quantities (0, negative, fractional, NaN, above max) and invalid order_nature', () => {
      for (const badQty of [0, -3, 2.5, Number.NaN, '', MAX_ORDER_QUANTITY + 1]) {
        const res = validateDashboardPurchaseOrder(
          {
            ref: 'ROUL-6204',
            quantite: badQty,
            order_nature: 'STOCK_PERMANENT',
            code_bon: 'CMD-TEST-QTY',
          },
          []
        );
        expect(res.ok).toBe(false);
      }

      const badNature = validateDashboardPurchaseOrder(
        {
          ref: 'ROUL-6204',
          quantite: 5,
          order_nature: 'ARBITRARY_TYPE',
          code_bon: 'CMD-TEST-NAT',
        },
        []
      );
      expect(badNature.ok).toBe(false);

      const emptyRef = validateDashboardPurchaseOrder(
        {
          ref: '   \u0000 ',
          quantite: 5,
          order_nature: 'ACHAT_UNIQUE',
          code_bon: 'CMD-TEST-REF',
        },
        []
      );
      expect(emptyRef.ok).toBe(false);
    });
  });

  describe('O(1) Engine Lookup Accuracy', () => {
    it('computes machineHealth.topMachines accurately via O(1) lookup map', () => {
      const summary = computeMachineHealthSummary({
        machines: [
          { code: 'M-101', nom: 'Presse Hydraulique 1', statut: 'EN_SERVICE', id_zone_default: 'Z-PROD' },
          { code: 'M-202', nom: 'Convoyeur Nord', statut: 'EN_MAINTENANCE', id_zone_default: 'Z-PACK' },
          { code: 'M-OLD', nom: 'Ancienne Presse', statut: 'ARCHIVEE', id_zone_default: 'Z-OLD' },
        ],
        mouvements: [
          { id_machine_registered: 'M-101' },
          { id_machine_registered: 'M-101' },
          { id_machine_registered: 'M-202' },
        ],
        correctiveInterventions: [
          { id_machine_registered: 'M-101', statut: 'EN_COURS' },
        ],
        preventiveExecutions: [],
      });

      expect(summary.total).toBe(2);
      expect(summary.availabilityRate).toBe(50);
      expect(summary.topMachines[0]).toEqual({
        id: 'M-101',
        designation: 'Presse Hydraulique 1',
        zone: 'Z-PROD',
        count: 3,
      });
    });
  });

  describe('Purchase Order Modal Render Isolation & Inline Validation', () => {
    it('isolates typing state inside modal (0 parent re-renders) and shows inline role="alert" on validation failure', async () => {
      let parentRenderCount = 0;
      const submittedDrafts: DashboardOrderFormState[] = [];

      const initialDraft: DashboardOrderFormState = {
        ref: 'ROUL-6204',
        designation: 'Roulement 6204',
        quantite: 5,
        order_nature: 'STOCK_PERMANENT',
        fournisseur: '',
        technicien: 'Karim',
        id_zone: '',
        id_machine_registered: '',
        commentaire: '',
        code_bon: 'CMD-2026-001',
      };

      const stockItems = [{ ref: 'ROUL-6204', designation: 'Roulement 6204' }];
      const stockByRefMap = new Map([['roul-6204', stockItems[0]]]);
      const emptyActors: Array<{ nom: string }> = [];

      function ParentHarness() {
        parentRenderCount += 1;
        const [open, setOpen] = useState(true);

        const handleSubmitOrder = (draft: DashboardOrderFormState) => {
          submittedDrafts.push(draft);
          const check = validateDashboardPurchaseOrder(draft, ['CMD-2026-001']);
          if (!check.ok) return { ok: false as const, error: check.error };
          setOpen(false);
          return { ok: true as const };
        };

        return (
          <DashboardPurchaseOrderModal
            open={open}
            t={mockT}
            selectedArticleForOrder={null}
            initialOrderForm={initialDraft}
            sessionKey={1}
            stockItems={stockItems}
            stockByRefMap={stockByRefMap}
            activeTechnicians={emptyActors}
            activeOperationsChefs={emptyActors}
            onClose={() => setOpen(false)}
            onSubmitOrder={handleSubmitOrder}
          />
        );
      }

      await act(async () => {
        root.render(<ParentHarness />);
      });

      const rendersAfterMount = parentRenderCount;
      const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement | null;
      expect(dialog).not.toBeNull();

      // Type into supplier field multiple times — parent must NOT re-render
      const supplierInput = dialog?.querySelector('input[placeholder*="SKF"]') as HTMLInputElement | null;
      expect(supplierInput).not.toBeNull();

      await act(async () => {
        if (supplierInput) {
          setNativeInputValue(supplierInput, 'S');
          setNativeInputValue(supplierInput, 'SK');
          setNativeInputValue(supplierInput, 'SKF Maroc');
        }
      });

      expect(parentRenderCount).toBe(rendersAfterMount);

      // Submit with duplicate code_bon -> inline role="alert" appears and modal stays open
      const form = dialog?.querySelector('form') as HTMLFormElement | null;
      expect(form).not.toBeNull();

      await act(async () => {
        form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      const alertBanner = dialog?.querySelector('[role="alert"]');
      expect(alertBanner?.textContent).toContain('existe déjà');
      expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();

      // Fix code_bon to unique value and submit -> succeeds and closes modal
      const codeInput = dialog?.querySelector('input[placeholder*="CMD-2026-001"]') as HTMLInputElement | null;
      expect(codeInput).not.toBeNull();

      await act(async () => {
        if (codeInput) {
          setNativeInputValue(codeInput, 'CMD-2026-099');
        }
      });

      await act(async () => {
        form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      expect(submittedDrafts).toHaveLength(2);
      expect(submittedDrafts[1].code_bon).toBe('CMD-2026-099');
      expect(submittedDrafts[1].fournisseur).toBe('SKF Maroc');
      expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    });
  });

  describe('2-Step Inline Purchase Order Delete Confirmation', () => {
    it('requires explicit confirmation before calling onDeleteMouvement and allows safe cancellation', async () => {
      const onDelete = vi.fn();
      const order = {
        id: 'ord-42',
        ref: 'ROUL-6204',
        code_bon: 'CMD-2026-042',
        quantite: 10,
        date: '2026-12-13',
        tags: ['#COMMANDE_EN_ATTENTE'],
      };
      const stockItems = [{ ref: 'ROUL-6204', designation: 'Roulement SKF 6204' }];
      const stockByRefMap = new Map([['roul-6204', stockItems[0]]]);

      await act(async () => {
        root.render(
          <DashboardLogisticsAndAnalyticsSection
            t={mockT}
            isOperatorRole={false}
            isReadOnlyUser={false}
            canCreateMovement={true}
            canEditMovement={true}
            canDeleteMovement={true}
            canAccessSortieTab={true}
            canAccessStockTab={true}
            canAccessMachinesTab={true}
            allOrders={[order]}
            pendingOrders={[order]}
            completedOrders={[]}
            displayedOrders={[order]}
            orderFilterTab="ALL"
            setOrderFilterTab={vi.fn()}
            stockItems={stockItems}
            stockByRefMap={stockByRefMap}
            handleOpenNewOrder={vi.fn()}
            handleValidateReception={vi.fn()}
            onDeleteMouvement={onDelete}
            pendingExternalRepairs={[]}
            overdueRepairs={[]}
            todayStr="2026-12-13"
            mouvements={[order]}
            actionStats={{
              counts: { CORRECTIVE: 0, PREVENTIVE: 0, AMELIORATIVE: 0, USAGE: 0, REAPPRO: 0, AUTRE: 0 },
              totalActions: 0,
              totalSortieQty: 0,
              totalEntreeQty: 0,
            }}
            topConsumedArticles={[]}
            machineHealth={{ enService: 1, enMaintenance: 0, arret: 0, total: 1, topMachines: [] }}
          />
        );
      });

      // Step 1: First click on Trash arms confirmation without deleting
      const deleteBtn = container.querySelector(
        'button[aria-label*="CMD-2026-042"]'
      ) as HTMLButtonElement | null;
      expect(deleteBtn).not.toBeNull();

      await act(async () => {
        deleteBtn?.click();
      });

      expect(onDelete).not.toHaveBeenCalled();
      const confirmBtn = container.querySelector(
        '[data-testid="confirm-delete-order-btn"]'
      ) as HTMLButtonElement | null;
      const cancelBtn = container.querySelector(
        '[data-testid="cancel-delete-order-btn"]'
      ) as HTMLButtonElement | null;
      expect(confirmBtn).not.toBeNull();
      expect(cancelBtn).not.toBeNull();

      // Cancel aborts safely
      await act(async () => {
        cancelBtn?.click();
      });
      expect(onDelete).not.toHaveBeenCalled();
      expect(container.querySelector('[data-testid="confirm-delete-order-btn"]')).toBeNull();

      // Re-arm and confirm -> calls onDeleteMouvement once with order id
      const deleteBtnAgain = container.querySelector(
        'button[aria-label*="CMD-2026-042"]'
      ) as HTMLButtonElement | null;
      await act(async () => {
        deleteBtnAgain?.click();
      });
      const confirmBtnAgain = container.querySelector(
        '[data-testid="confirm-delete-order-btn"]'
      ) as HTMLButtonElement | null;
      await act(async () => {
        confirmBtnAgain?.click();
      });

      expect(onDelete).toHaveBeenCalledTimes(1);
      expect(onDelete).toHaveBeenCalledWith('ord-42');
    });
  });

  describe('DashboardSectionErrorBoundary Fault Containment', () => {
    it('isolates render errors with role="alert", hides internal stack details, and recovers on retry', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      let shouldThrow = true;

      function FlakySection() {
        if (shouldThrow) {
          throw new Error('SUPER_SECRET_INTERNAL_STACK_409');
        }
        return <div data-testid="recovered-section">Section OK</div>;
      }

      await act(async () => {
        root.render(
          <DashboardSectionErrorBoundary sectionName="Logistique & Analytique">
            <FlakySection />
          </DashboardSectionErrorBoundary>
        );
      });

      const alertEl = container.querySelector('[role="alert"]');
      expect(alertEl).not.toBeNull();
      expect(alertEl?.textContent).toContain('Logistique & Analytique');
      // Must never leak raw error message / stack details into user-facing UI
      expect(alertEl?.textContent).not.toContain('SUPER_SECRET_INTERNAL_STACK_409');

      // Recover on Retry click
      shouldThrow = false;
      const retryBtn = alertEl?.querySelector('button') as HTMLButtonElement | null;
      expect(retryBtn).not.toBeNull();

      await act(async () => {
        retryBtn?.click();
      });

      expect(container.querySelector('[data-testid="recovered-section"]')?.textContent).toBe('Section OK');
      consoleErrorSpy.mockRestore();
    });
  });
});
