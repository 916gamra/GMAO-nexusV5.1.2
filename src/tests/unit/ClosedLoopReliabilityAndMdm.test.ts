import { describe, it, expect } from 'vitest';
import {
  CorrectiveCalculationService,
  computeEmpiricalMtbfDays,
  computeEmpiricalMtbfHours,
  mapIntervalDaysToStandardFrequency,
} from '../../domain/corrective/services/CorrectiveCalculationService';
import {
  computeAutoCriticalityProposals,
  buildCriticalityUpgradePatch,
} from '../../domain/stock/autoCriticalityService';
import {
  formatNounModifierDesignation,
  findSimilarStockItems,
} from '../../domain/stock/nounModifierService';
import { resolveFrequencyDays } from '../../domain/preventive/preventiveScheduleEngine';
import { PlanService } from '../../application/services/preventive/PlanService';
import seedCorrectiveInterventions from '../../data/corrective/seedCorrectiveInterventions.json';
import seedStockItems from '../../data/stock/seedStockItems.json';
import type { IStockItem } from '../../types/domain';
import type { CorrectiveInterventionItem } from '../../types/store';

describe('Wave 4 — Closed-Loop Reliability (MTBF -> PM, Auto-Criticality ABC) & Master Data Management (ISO 22745)', () => {
  // =========================================================================
  // 4.1 Item-Level Mathematical MTBF -> PM Engine
  // =========================================================================
  describe('4.1 Item-Level Empirical MTBF -> PM Engine', () => {
    it('computes exact 90d empirical MTBF -> 72d (0.8x) -> 2M Bimestriel with transparent formula', () => {
      const refDate = new Date('2026-07-15T12:00:00Z');
      const interventions = [
        {
          id: 'BT-1',
          code_machine: 'COMP-01',
          pdr_ref: 'CR-A37',
          pdr_designation: 'Courroie A37',
          anomalie: 'Rupture_courroie',
          type_panne: 'M',
          failure_mode_code: 'BRD',
          date_debut: '2026-01-01',
          statut: 'CLOTURE',
          zone: 'Utilités',
        },
        {
          id: 'BT-2',
          code_machine: 'COMP-01',
          pdr_ref: 'CR-A37',
          pdr_designation: 'Courroie A37',
          anomalie: 'Rupture_courroie',
          type_panne: 'M',
          failure_mode_code: 'BRD',
          date_debut: '2026-04-01', // +90 days
          statut: 'CLOTURE',
          zone: 'Utilités',
        },
        {
          id: 'BT-3',
          code_machine: 'COMP-01',
          pdr_ref: 'CR-A37',
          pdr_designation: 'Courroie A37',
          anomalie: 'Rupture_courroie',
          type_panne: 'M',
          failure_mode_code: 'BRD',
          date_debut: '2026-06-30', // +90 days
          statut: 'CLOTURE',
          zone: 'Utilités',
        },
      ];

      const recs = CorrectiveCalculationService.detectPreventiveRecommendations(interventions, {
        windowDays: 365,
        minRecurrences: 3,
        referenceDate: refDate,
      });

      expect(recs).toHaveLength(1);
      const rec = recs[0];
      expect(rec.code_machine).toBe('COMP-01');
      expect(rec.targetKind).toBe('PDR');
      expect(rec.targetRef).toBe('CR-A37');
      expect(rec.failureModeCode).toBe('BRD');
      expect(rec.calculationMode).toBe('EMPIRICAL_MTBF');
      expect(rec.empiricalMtbfDays).toBe(90);
      expect(rec.recommendedIntervalDays).toBe(72);
      expect(rec.recommendedFrequencyCode).toBe('2M');
      expect(rec.recommendedFrequencyLabel).toBe('Bimestriel');
      expect(rec.recommendedPlanFrequency).toBe('Bimestriel');
      expect(rec.mtbfFormula).toContain('90 j');
      expect(rec.mtbfFormula).toContain('72 j');
      expect(rec.mtbfFormula).toContain('0.8 × MTBF');
      expect(rec.mtbfFormula).toContain('2M');

      // Verify schedule engine & PlanService support Bimestriel (2M) cleanly
      expect(resolveFrequencyDays(rec.recommendedPlanFrequency)).toBe(60);
      const planning = PlanService.generatePlanningForFrequency(rec.recommendedPlanFrequency, 'S1', 'C');
      expect(planning['S1']).toBe('C');
      expect(planning['S9']).toBe('C');
      expect(planning['S17']).toBe('C');
      expect(planning['S5']).toBeUndefined();

      // Verify creating a plan from the 2M MTBF proposal preserves Bimestriel, 8-week cadence & ISO/EN metadata
      const created = PlanService.createPlanWithTasks(
        {
          id_machine: rec.code_machine,
          nom_machine: 'Compresseur 01',
          id_zone: 'Utilités',
          id_technicien: 'Tech-01',
          semaine_cible: 'S1',
          description: `Plan MTBF ${rec.recommendedFrequencyCode}`,
        },
        [
          {
            composant: `Contrôle ${rec.targetLabel}`,
            action_code: 'C',
            frequence: rec.recommendedPlanFrequency,
            iso_activity_code: 'INS',
            strategy_type: 'SYSTEMATIC',
            consigne: rec.mtbfFormula,
          },
        ]
      );
      expect(created.tasks).toHaveLength(1);
      expect(created.tasks[0].frequence).toBe('Bimestriel');
      expect(created.tasks[0].planning['S1']).toBe('C');
      expect(created.tasks[0].planning['S9']).toBe('C');
      expect(created.tasks[0].planning['S17']).toBe('C');
      expect(created.tasks[0].planning['S5']).toBeUndefined();
      expect(created.tasks[0].iso_activity_code).toBe('INS');
      expect(created.tasks[0].strategy_type).toBe('SYSTEMATIC');
    });

    it('sorts unsorted dates identically, filters same-day duplicates (Δt = 0), and enforces 7-day floor', () => {
      // Unsorted dates + duplicate same-day incident -> effective deltas are 30d and 30d
      const unsorted = computeEmpiricalMtbfDays([
        '2026-03-02',
        '2026-01-01',
        '2026-01-31',
        '2026-01-31', // same-day duplicate (Δt = 0 ignored)
      ]);
      expect(unsorted).not.toBeNull();
      expect(unsorted!.empiricalMtbfDays).toBe(30);
      expect(unsorted!.validIntervalsCount).toBe(2);
      expect(unsorted!.recommendedIntervalDays).toBe(24);
      expect(unsorted!.standardFrequency.code).toBe('1M');

      // Only 2 distinct dates with duplicate -> only 1 positive interval -> returns null
      expect(computeEmpiricalMtbfDays(['2026-01-01', '2026-01-01', '2026-01-10'])).toBeNull();

      // Single failure -> null
      expect(computeEmpiricalMtbfDays(['2026-01-01'])).toBeNull();

      // Very short MTBF (5 days -> 0.8 × 5 = 4 -> floored to 7 days / 1S)
      const shortMtbf = computeEmpiricalMtbfDays(['2026-05-01', '2026-05-06', '2026-05-11']);
      expect(shortMtbf).not.toBeNull();
      expect(shortMtbf!.empiricalMtbfDays).toBe(5);
      expect(shortMtbf!.recommendedIntervalDays).toBe(7);
      expect(shortMtbf!.standardFrequency.code).toBe('1S');
      expect(shortMtbf!.standardFrequency.planFrequency).toBe('Hebdo');

      // Verify full frequency ladder
      expect(mapIntervalDaysToStandardFrequency(7).code).toBe('1S');
      expect(mapIntervalDaysToStandardFrequency(16).code).toBe('2S');
      expect(mapIntervalDaysToStandardFrequency(30).code).toBe('1M');
      expect(mapIntervalDaysToStandardFrequency(72).code).toBe('2M');
      expect(mapIntervalDaysToStandardFrequency(96).code).toBe('3M');
      expect(mapIntervalDaysToStandardFrequency(160).code).toBe('6M');
    });

    it('computes meter-based MTBF hours alongside calendar MTBF and ignores unapproved/cancelled BTs', () => {
      const meter = computeEmpiricalMtbfHours([2000, 1000, 1500, 1500]);
      expect(meter).toEqual({
        empiricalMtbfHours: 500,
        recommendedIntervalHours: 400,
        validIntervalsCount: 2,
      });

      const interventions = [
        { id: '1', code_machine: 'M-10', pdr_ref: 'RLM-6205', date_debut: '2026-01-10', compteur_machine: 1000, statut: 'CLOTURE' },
        { id: '2', code_machine: 'M-10', pdr_ref: 'RLM-6205', date_debut: '2026-02-20', compteur_machine: 1500, statut: 'CLOTURE' },
        { id: '3', code_machine: 'M-10', pdr_ref: 'RLM-6205', date_debut: '2026-04-02', compteur_machine: 2000, statut: 'CLOTURE' },
        // Unapproved & cancelled on another part should never create a recommendation
        { id: '4', code_machine: 'M-10', pdr_ref: 'JOIN-01', date_debut: '2026-01-10', validation_status: 'PENDING_VALIDATION' },
        { id: '5', code_machine: 'M-10', pdr_ref: 'JOIN-01', date_debut: '2026-02-10', validation_status: 'REJECTED' },
        { id: '6', code_machine: 'M-10', pdr_ref: 'JOIN-01', date_debut: '2026-03-10', statut: 'ANNULE' },
      ];

      const recs = CorrectiveCalculationService.detectPreventiveRecommendations(interventions, {
        windowDays: 365,
        referenceDate: new Date('2026-05-01T12:00:00Z'),
      });
      expect(recs).toHaveLength(1);
      expect(recs[0].targetRef).toBe('RLM-6205');
      expect(recs[0].empiricalMtbfHours).toBe(500);
      expect(recs[0].recommendedIntervalHours).toBe(400);
      expect(recs[0].mtbfFormula).toContain('400h');
    });
  });

  // =========================================================================
  // 4.2 Auto-Criticality Proposals (ABC Governance)
  // =========================================================================
  describe('4.2 Auto-Criticality Proposals (ABC Governance)', () => {
    const baseStock: IStockItem[] = [
      {
        id: 'STK-B1',
        ref: 'VLV-100',
        designation: 'ELECTROVANNE 24V',
        criticite: 'B',
        stockInitial: 10,
        entrees: 4,
        sorties: 3,
        stockActuel: 11,
        seuil: 2,
        prix_unitaire: 450,
      },
      {
        id: 'STK-C1',
        ref: 'CAP-200',
        designation: 'CAPTEUR INDUCTIF M12',
        criticite: 'C',
        stockInitial: 20,
        entrees: 0,
        sorties: 1,
        stockActuel: 19,
        seuil: 4,
        prix_unitaire: 120,
      },
      {
        id: 'STK-A1',
        ref: 'MOT-300',
        designation: 'MOTEUR PRINCIPAL 15KW',
        criticite: 'A',
        stockInitial: 2,
        entrees: 0,
        sorties: 0,
        stockActuel: 2,
        seuil: 1,
        prix_unitaire: 8500,
      },
    ];

    it('proposes B/C -> A upgrade on >= 2 stoppages OR >= 4h downtime, ignores Class A / non-stoppages / unapproved, and never mutates stock', () => {
      const refDate = new Date('2026-08-01T12:00:00Z');
      const stockSnapshot = JSON.stringify(baseStock);

      const interventions: Array<Partial<CorrectiveInterventionItem>> = [
        // VLV-100 (Class B): 2 stoppages (1h + 1.5h = 2.5h) -> triggered by STOPPAGE_COUNT
        { id: 'I1', code_machine: 'PRS-01', pdr_ref: 'VLV-100', arret_machine: true, duree_arret: '01:00', date_debut: '2026-05-10', statut: 'CLOTURE' },
        { id: 'I2', code_machine: 'PRS-02', pdr_ref: 'VLV-100', arret_machine: true, duree_arret: '01:30', date_debut: '2026-06-12', statut: 'CLOTURE' },
        // CAP-200 (Class C): 1 stoppage of 5h (300 min >= 240 min) -> triggered by CUMULATIVE_DOWNTIME
        { id: 'I3', code_machine: 'CNC-01', pdr_ref: 'CAP-200', arret_machine: true, duree_arret: '05:00', date_debut: '2026-07-01', statut: 'CLOTURE' },
        // Non-stoppage interventions on CAP-200 -> must NOT be counted
        { id: 'I4', code_machine: 'CNC-01', pdr_ref: 'CAP-200', arret_machine: false, duree_arret: '03:00', date_debut: '2026-07-02', statut: 'CLOTURE' },
        // Pending validation stoppage -> must NOT be counted
        { id: 'I5', code_machine: 'CNC-01', pdr_ref: 'CAP-200', arret_machine: true, duree_arret: '06:00', date_debut: '2026-07-03', validation_status: 'PENDING_VALIDATION' },
        // MOT-300 already Class A -> must NOT appear in proposals
        { id: 'I6', code_machine: 'EXT-01', pdr_ref: 'MOT-300', arret_machine: true, duree_arret: '08:00', date_debut: '2026-07-05', statut: 'CLOTURE' },
        { id: 'I7', code_machine: 'EXT-01', pdr_ref: 'MOT-300', arret_machine: true, duree_arret: '04:00', date_debut: '2026-07-10', statut: 'CLOTURE' },
      ];

      const proposals = computeAutoCriticalityProposals(interventions, baseStock, {
        windowDays: 365,
        minStoppages: 2,
        minDowntimeMinutes: 240,
        referenceDate: refDate,
      });

      // Zero silent mutation check
      expect(JSON.stringify(baseStock)).toBe(stockSnapshot);

      expect(proposals).toHaveLength(2);
      // Sorted by totalDowntimeMinutes desc: CAP-200 (300m) then VLV-100 (150m)
      expect(proposals[0].ref).toBe('CAP-200');
      expect(proposals[0].currentCriticality).toBe('C');
      expect(proposals[0].proposedCriticality).toBe('A');
      expect(proposals[0].stoppageCount).toBe(1);
      expect(proposals[0].totalDowntimeMinutes).toBe(300);
      expect(proposals[0].triggerReasons).toContain('CUMULATIVE_DOWNTIME');

      expect(proposals[1].ref).toBe('VLV-100');
      expect(proposals[1].currentCriticality).toBe('B');
      expect(proposals[1].stoppageCount).toBe(2);
      expect(proposals[1].affectedMachines).toEqual(['PRS-01', 'PRS-02']);
      expect(proposals[1].triggerReasons).toContain('STOPPAGE_COUNT');

      // Verify upgrade patch ONLY touches criticite and preserves all stock math fields untouched
      const patch = buildCriticalityUpgradePatch(baseStock[0], proposals[1]);
      expect(patch.updatedItem.criticite).toBe('A');
      expect(patch.updatedItem.stockInitial).toBe(10);
      expect(patch.updatedItem.entrees).toBe(4);
      expect(patch.updatedItem.sorties).toBe(3);
      expect(patch.updatedItem.stockActuel).toBe(11);
      expect(patch.auditBefore).toEqual({ ref: 'VLV-100', criticite: 'B' });
      expect(patch.auditAfter).toEqual({ ref: 'VLV-100', criticite: 'A' });
    });

    it('detects Distributeur05 (Class B -> A) naturally on the official demo seed dataset', () => {
      const proposals = computeAutoCriticalityProposals(
        seedCorrectiveInterventions as unknown as Array<Partial<CorrectiveInterventionItem>>,
        seedStockItems as unknown as Array<Partial<IStockItem>>,
        {
          windowDays: 365,
          minStoppages: 2,
          minDowntimeMinutes: 240,
          referenceDate: new Date('2026-12-03T12:00:00Z'),
        }
      );

      const distProposal = proposals.find((p) => p.ref === 'Distributeur05');
      expect(distProposal).toBeDefined();
      expect(distProposal!.currentCriticality).toBe('B');
      expect(distProposal!.proposedCriticality).toBe('A');
      expect(distProposal!.stoppageCount).toBeGreaterThanOrEqual(2);
      expect(distProposal!.totalDowntimeMinutes).toBeGreaterThanOrEqual(240);
    });
  });

  // =========================================================================
  // 4.3 ISO 22745 / eCl@ss Noun-Modifier & Duplicate Detector
  // =========================================================================
  describe('4.3 ISO 22745 Noun-Modifier Formatter & Duplicate Detector', () => {
    it('formats Noun, Modifier, Specs (OEM) deterministically and strips redundant prefixes', () => {
      const formatted = formatNounModifierDesignation({
        groupLabel: 'Roulements & Paliers',
        typeLabel: 'Roulement à billes',
        specs: '6205-2RS',
        oemRef: 'SKF',
      });
      expect(formatted).toBe('ROULEMENT, A BILLES, 6205-2RS (SKF)');
      // Strictly idempotent: re-applying on an already standardized designation yields the exact same output
      expect(
        formatNounModifierDesignation({
          groupLabel: 'Roulements & Paliers',
          typeLabel: 'Roulement à billes',
          specs: formatted,
          oemRef: 'SKF',
        })
      ).toBe('ROULEMENT, A BILLES, 6205-2RS (SKF)');

      // Deduplicates when specs already contains the noun/modifier and OEM repeats part code
      expect(
        formatNounModifierDesignation({
          groupLabel: 'Roulements',
          typeLabel: 'Roulement à billes',
          specs: 'roulement à billes 6205-2RS',
          oemRef: 'SKF 6205-2RS',
        })
      ).toBe('ROULEMENT, A BILLES, 6205-2RS (SKF)');

      // Works cleanly without OEM or group
      expect(
        formatNounModifierDesignation({
          typeLabel: 'Courroie trapézoïdale',
          specs: 'SPZ 2650',
        })
      ).toBe('COURROIE, TRAPEZOIDALE, SPZ 2650');
    });

    it('detects duplicates across casing, accents, whitespace, OEM, and equivalents without false positives on distinct SKUs', () => {
      const catalog: Array<Partial<IStockItem>> = [
        {
          id: '1',
          ref: 'RLM-6205',
          designation: 'ROULEMENT, A BILLES, 6205-2RS (SKF)',
          ref_constructeur: 'SKF 6205-2RSH',
          code_equivalents: 'FAG 6205-2RSR; NSK 6205DDU',
        },
        {
          id: '2',
          ref: 'RLM-6206',
          designation: 'ROULEMENT, A BILLES, 6206-2Z (SKF)',
          ref_constructeur: 'SKF 6206-2Z',
        },
        {
          id: '3',
          ref: 'CRR-SPZ2650',
          designation: 'COURROIE, TRAPEZOIDALE, SPZ 2650',
          ref_constructeur: 'OPTIBELT SPZ 2650',
        },
      ];

      // 1. Accents + spacing + lowercase variation matches RLM-6205 and NOT RLM-6206
      const dupByText = findSimilarStockItems(
        { designation: '  roulement   à billes  6205 2rs  ' },
        catalog
      );
      expect(dupByText.length).toBeGreaterThanOrEqual(1);
      expect(dupByText[0].ref).toBe('RLM-6205');
      expect(dupByText.some((m) => m.ref === 'RLM-6206')).toBe(false);

      // 2. OEM / Equivalent collision detection
      const dupByEquiv = findSimilarStockItems(
        { designation: 'Pièce roulement', ref_constructeur: 'fag 6205-2rsr' },
        catalog
      );
      expect(dupByEquiv).toHaveLength(1);
      expect(dupByEquiv[0].ref).toBe('RLM-6205');
      expect(dupByEquiv[0].reasons).toContain('OEM_MATCH');

      // 3. Edit mode excludes self via excludeId / excludeRef
      const selfExcluded = findSimilarStockItems(
        {
          ref: 'RLM-6205',
          designation: 'ROULEMENT, A BILLES, 6205-2RS (SKF)',
          ref_constructeur: 'SKF 6205-2RSH',
          excludeId: '1',
          excludeRef: 'RLM-6205',
        },
        catalog
      );
      expect(selfExcluded).toHaveLength(0);
    });
  });
});
