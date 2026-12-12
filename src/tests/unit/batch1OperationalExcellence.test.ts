import { describe, expect, it } from 'vitest';
import { computeStockIntelligence } from '../../domain/stock/stockIntelligenceService';
import {
  buildPlantLayout2DNodes,
  clampPlantPosition,
} from '../../domain/plant/plantLayout2DService';
import { computeDashboardSparklines } from '../../domain/dashboard/dashboardSparklineService';
import {
  MAX_MACHINE_DOCUMENT_BYTES,
  sanitizeDocumentFileName,
  validateMachineDocumentUpload,
} from '../../domain/documents/machineDocumentValidator';

describe('Batch 1 Operational Excellence — Pure Domain Engines', () => {
  const REF_DATE = new Date('2026-06-15T12:00:00.000Z');

  describe('1. Stock Intelligence Engine (Dormant + 5-State PO + Zone Map)', () => {
    it('handles empty factory cleanly with zero phantom alerts', () => {
      const report = computeStockIntelligence({
        stockItems: [],
        mouvements: [],
        replenishmentOrders: [],
        referenceDate: REF_DATE,
      });
      expect(report.totals.totalSkus).toBe(0);
      expect(report.zoneSummaries).toEqual([]);
      expect(report.totals.dormantTotalValue).toBe(0);
    });

    it('computes 5-state anti-double-order replenishment statuses and dormant tiers accurately', () => {
      const stockItems = [
        // RUPTURE without PO
        { ref: 'PDR-001', stockActuel: 0, seuil: 5, prixUnitaire: 100, emplacement: 'Rayon A1' },
        // RUPTURE with open PO -> RUPTURE_EN_CDE
        { ref: 'PDR-002', stockActuel: 0, seuil: 4, prixUnitaire: 50, emplacement: 'Rayon A1' },
        // Low stock (<= seuil) covered by open PO -> CDE_EN_COURS (no double order)
        { ref: 'PDR-003', stockActuel: 2, seuil: 5, prixUnitaire: 80, emplacement: 'Rayon B2' },
        // Low stock NOT covered by PO -> A_COMMANDER
        { ref: 'PDR-004', stockActuel: 2, seuil: 5, prixUnitaire: 40, emplacement: 'Rayon B2' },
        // Dormant > 365 days with stock
        { ref: 'PDR-005', stockActuel: 10, seuil: 2, prixUnitaire: 200, emplacement: 'Zone C' },
        // Slow > 180 days with stock
        { ref: 'PDR-006', stockActuel: 4, seuil: 1, prixUnitaire: 150, emplacement: 'Zone C' },
        // Never moved with stock & unassigned location
        { ref: 'PDR-007', stockActuel: 3, seuil: 1, prixUnitaire: 100, emplacement: '' },
      ];

      const mouvements = [
        { ref: 'PDR-001', type: 'SORTIE', quantite: 1, date: '2026-06-01' },
        { ref: 'PDR-002', type: 'SORTIE', quantite: 1, date: '2026-06-10' },
        { ref: 'PDR-003', type: 'SORTIE', quantite: 1, date: '2026-05-20' },
        { ref: 'PDR-004', type: 'ENTREE', quantite: 2, date: '2026-06-12' },
        { ref: 'PDR-005', type: 'ENTREE', quantite: 10, date: '2025-01-10' }, // > 365d
        { ref: 'PDR-006', type: 'SORTIE', quantite: 1, date: '2025-11-01' }, // ~226d -> SLOW_180D
      ];

      const replenishmentOrders = [
        {
          id: 'PO-01',
          status: 'SENT',
          lines: [
            { ref: 'PDR-002', qtyOrdered: 6, qtyReceived: 0 },
            { ref: 'PDR-003', qtyOrdered: 6, qtyReceived: 1 }, // remaining 5 -> effective 7 > seuil 5
          ],
        },
        {
          id: 'PO-CLOSED',
          status: 'RECEIVED',
          lines: [{ ref: 'PDR-004', qtyOrdered: 10, qtyReceived: 10 }], // ignored
        },
      ];

      const report = computeStockIntelligence({
        stockItems,
        mouvements,
        replenishmentOrders,
        referenceDate: REF_DATE,
      });

      expect(report.byReference['PDR-001'].smartStatus).toBe('RUPTURE');
      expect(report.byReference['PDR-002'].smartStatus).toBe('RUPTURE_EN_CDE');
      expect(report.byReference['PDR-002'].inTransitQty).toBe(6);
      expect(report.byReference['PDR-003'].smartStatus).toBe('CDE_EN_COURS');
      expect(report.byReference['PDR-003'].netSuggestedOrderQty).toBe(0);
      expect(report.byReference['PDR-004'].smartStatus).toBe('A_COMMANDER');
      expect(report.byReference['PDR-004'].netSuggestedOrderQty).toBeGreaterThan(0);

      expect(report.byReference['PDR-005'].dormantTier).toBe('DORMANT_365D');
      expect(report.byReference['PDR-006'].dormantTier).toBe('SLOW_180D');
      expect(report.byReference['PDR-007'].dormantTier).toBe('NEVER_MOVED');
      expect(report.totals.dormant365Count).toBe(1);
      expect(report.totals.dormant180Count).toBe(1);
      expect(report.totals.neverMovedWithStockCount).toBe(1);
      // 10*200 + 4*150 + 3*100 = 2900
      expect(report.totals.dormantTotalValue).toBe(2900);

      // Zone map grouping & sorting (critical first, unassigned last)
      expect(report.zoneSummaries[0].zoneLabel).toBe('Rayon A1');
      expect(report.zoneSummaries[0].healthStatus).toBe('CRITICAL');
      expect(report.zoneSummaries[report.zoneSummaries.length - 1].zoneKey).toBe('__UNASSIGNED__');
    });
  });

  describe('2. Interactive 2D Plant Layout Engine', () => {
    it('filters archived machines, computes live status rings, and clamps dragged positions', () => {
      const machines = [
        { id_machine_registered: 'M-01', nom: 'Presse 1', id_zone_default: 'Z1', status: 'ACTIVE' },
        { id_machine_registered: 'M-02', nom: 'Broyeur 2', id_zone_default: 'Z1', status: 'ACTIVE' },
        { id_machine_registered: 'M-03', nom: 'Convoyeur 3', id_zone_default: 'Z2', status: 'ACTIVE' },
        { id_machine_registered: 'M-OLD', nom: 'Ancienne', id_zone_default: 'Z2', status: 'ARCHIVEE' },
      ];
      const zones = [
        { id_zone: 'Z1', libelle: 'Atelier Pressage' },
        { id_zone: 'Z2', libelle: 'Conditionnement' },
      ];
      const correctiveInterventions = [
        { id: 'BT-1', code_machine: 'M-01', statut: 'EN_COURS', priorite: 'CRITIQUE', arret_machine: 'OUI' },
        { id: 'BT-2', code_machine: 'M-02', statut: 'BT_PLANIFIE', priorite: 'MOYENNE' },
        { id: 'BT-3', code_machine: 'M-03', statut: 'CLOTURE', priorite: 'CRITIQUE', action_fermee: 'OUI' },
      ];
      const preventiveTasks = [
        { id: 'PM-1', machine: 'M-03', prochaine_echeance: '2026-06-01', statut: 'PLANIFIE' }, // overdue
      ];

      const snapshot = buildPlantLayout2DNodes({
        machines,
        zones,
        correctiveInterventions,
        preventiveTasks,
        layoutConfig: {
          positions: {
            'M-01': { xPct: 120, yPct: -5 }, // out of bounds -> must clamp
          },
        },
        referenceDate: REF_DATE,
      });

      expect(snapshot.summary.totalActive).toBe(3); // M-OLD excluded
      expect(snapshot.summary.stoppedCount).toBe(1);
      expect(snapshot.summary.maintenanceCount).toBe(1);
      expect(snapshot.summary.runningCount).toBe(1);

      const m1 = snapshot.nodes.find((n) => n.machineCode === 'M-01')!;
      expect(m1.liveStatus).toBe('STOPPED');
      expect(m1.isCustomPositioned).toBe(true);
      expect(m1.xPct).toBe(96);
      expect(m1.yPct).toBe(8);

      const m3 = snapshot.nodes.find((n) => n.machineCode === 'M-03')!;
      expect(m3.liveStatus).toBe('RUNNING');
      expect(m3.overduePreventiveCount).toBe(1);

      expect(clampPlantPosition(-10, 200)).toEqual({ xPct: 4, yPct: 92 });
    });
  });

  describe('3. Dashboard 6-Month Sparklines Engine', () => {
    it('computes deterministic 6-month series without fabricating synthetic values', () => {
      const result = computeDashboardSparklines({
        mouvements: [
          { type: 'SORTIE', date: '2026-04-05' },
          { type: 'SORTIE', date: '2026-06-10' },
          { type: 'SORTIE', date: '2026-06-11' },
          { type: 'ENTREE', date: '2026-06-11' }, // ignored
        ],
        correctiveInterventions: [
          { date_demande: '2026-05-03' },
          { date_demande: '2026-06-02' },
        ],
        preventiveExecutions: [
          { periodMonth: '2026-06' },
          { periodMonth: '2026-06' },
          { periodMonth: '2026-06' },
        ],
        monthsCount: 6,
        referenceDate: REF_DATE,
      });

      expect(result.months).toEqual([
        '2026-01',
        '2026-02',
        '2026-03',
        '2026-04',
        '2026-05',
        '2026-06',
      ]);
      expect(result.sortiesCountSeries).toEqual([0, 0, 0, 1, 0, 2]);
      expect(result.correctiveCountSeries).toEqual([0, 0, 0, 0, 1, 1]);
      expect(result.preventiveCountSeries).toEqual([0, 0, 0, 0, 0, 3]);
      expect(result.preventiveShareSeries[5]).toBe(75); // 3 / (3 + 1) = 75%
      expect(result.hasAnyHistory).toBe(true);
    });
  });

  describe('4. Machine Technical Document Security Validator', () => {
    it('accepts valid PDF/image uploads and blocks SVG/HTML XSS and oversized files', () => {
      const okPdf = validateMachineDocumentUpload({
        fileName: 'Notice Presse_01.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 120_000,
        dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
      });
      expect(okPdf.valid).toBe(true);
      expect(okPdf.sanitizedTitle).toBe('Notice Presse_01');

      const badSvg = validateMachineDocumentUpload({
        fileName: 'schema.svg',
        mimeType: 'image/svg+xml',
        sizeBytes: 500,
        dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
      });
      expect(badSvg.valid).toBe(false);

      const badSize = validateMachineDocumentUpload({
        fileName: 'huge.pdf',
        mimeType: 'application/pdf',
        sizeBytes: MAX_MACHINE_DOCUMENT_BYTES + 1,
        dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
      });
      expect(badSize.valid).toBe(false);

      const mismatchedPrefix = validateMachineDocumentUpload({
        fileName: 'spoof.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1024,
        dataUrl: 'data:text/html;base64,PHNjcmlwdD4=',
      });
      expect(mismatchedPrefix.valid).toBe(false);

      expect(sanitizeDocumentFileName('../../etc/passwd<script>.pdf')).toBe(
        '.._.._etc_passwd_script_.pdf'
      );
    });
  });
});
