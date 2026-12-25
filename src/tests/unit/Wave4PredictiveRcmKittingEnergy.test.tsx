import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildRcmPriorityOverrideAuditPayload,
  computeRcmDynamicPriorityScore,
  evaluateCorrectiveRcmRisk,
  evaluateRcmRiskInput,
  rankCorrectiveQueueByRcmRisk,
} from '../../domain/corrective/services/RcmRiskService';
import {
  analyzeCbmRuleTrend,
  analyzeCbmTrend,
  buildCbmPredictiveDiPayload,
} from '../../domain/preventive/services/CbmTrendAnalyticsService';
import {
  ingestTelemetryPayload,
  type ICbmSensorRule,
} from '../../domain/preventive/cbmTelemetryService';
import {
  buildPmKittingShortagePoDraft,
  evaluatePmKittingLookahead,
} from '../../application/services/preventive/PmKittingService';
import {
  buildEnergyDriftInspectionDiPayload,
  computeSpecificEnergyConsumption,
  evaluateFleetEnergyEfficiency,
  evaluateMachineEnergyEfficiency,
} from '../../domain/services/EnergyEfficiencyService';
import { MeterService } from '../../application/services/meter/MeterService';
import { StockCalculationService } from '../../domain/pdr/services/StockCalculationService';
import type { ICompTemplate, IMachine, IMouvement, IStockItem } from '../../types/domain';
import type { IMeterReading } from '../../types/meter';
import type { CorrectiveInterventionItem, PreventiveTaskItem } from '../../types/store';

describe('Wave 4 — RCM Risk Matrix, CBM OLS Trend Analytics, PM Job Kitting & Energy SEC Engine', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  // =========================================================================
  // 1. RCM DYNAMIC RISK MATRIX
  // =========================================================================
  describe('1. RcmRiskService — Dynamic Priority Score & Queue Ranking', () => {
    it('computes (Safety*2 + Production) * Probability, flags CRITICAL_RPN, and clamps out-of-range inputs', () => {
      // Exact formula check: (5*2 + 4) * 4 = 14 * 4 = 56 -> CRITICAL_RPN
      expect(computeRcmDynamicPriorityScore(5, 4, 4)).toBe(56);

      const critical = evaluateRcmRiskInput({
        safetyImpact: 5,
        productionImpact: 4,
        failureProbability: 4,
      });
      expect(critical.dynamicPriorityScore).toBe(56);
      expect(critical.band).toBe('CRITICAL_RPN');
      expect(critical.isCriticalRpn).toBe(true);
      expect(critical.recommendedPriorite).toBe('HAUTE');

      // Safety weight guarantees Safety=5, Prod=1, Prob=3 -> (10+1)*3 = 33 STILL escalates to CRITICAL_RPN
      const safetyEscalation = evaluateRcmRiskInput({
        safetyImpact: 5,
        productionImpact: 1,
        failureProbability: 3,
      });
      expect(safetyEscalation.dynamicPriorityScore).toBe(33);
      expect(safetyEscalation.band).toBe('CRITICAL_RPN');
      expect(safetyEscalation.isCriticalRpn).toBe(true);

      // Out-of-bounds values clamp strictly to [1..5]
      const clamped = evaluateRcmRiskInput({
        safetyImpact: 99,
        productionImpact: -3,
        failureProbability: 2,
      });
      expect(clamped.safetyImpact).toBe(5);
      expect(clamped.productionImpact).toBe(1);
      expect(clamped.dynamicPriorityScore).toBe(22);
    });

    it('ranks corrective DI/BT queue descending by RPN, inherits machine ratings, keeps CLOTURE last, and builds audit payload', () => {
      const machines: IMachine[] = [
        {
          id_machine_registered: 'M-PRESS-01',
          designation: 'Presse Hydraulique 200T',
          safety_impact: 5,
          production_impact: 4,
          failure_probability: 4,
        },
        {
          id_machine_registered: 'M-CONV-02',
          designation: 'Convoyeur Secondaire',
          safety_impact: 1,
          production_impact: 2,
          failure_probability: 2,
        },
      ];

      const queue: CorrectiveInterventionItem[] = [
        {
          id: 'BT-LOW',
          num_bt: 'BT-2026-001',
          code_machine: 'M-CONV-02',
          statut: 'EN_COURS',
          priorite: 'BASSE',
          created_at: '2026-06-01T08:00:00Z',
        },
        {
          id: 'BT-CLOSED-HIGH',
          num_bt: 'BT-2026-002',
          code_machine: 'M-PRESS-01',
          statut: 'CLOTURE',
          action_fermee: 'OUI',
          safety_impact: 5,
          production_impact: 5,
          failure_probability: 5,
          created_at: '2026-06-01T07:00:00Z',
        },
        {
          id: 'BT-MED',
          num_bt: 'BT-2026-003',
          code_machine: 'M-CONV-02',
          statut: 'EN_COURS',
          safety_impact: 3,
          production_impact: 4,
          failure_probability: 3, // (6+4)*3 = 30
          created_at: '2026-06-01T09:00:00Z',
        },
        {
          id: 'BT-INHERITED-CRIT',
          num_bt: 'BT-2026-004',
          code_machine: 'M-PRESS-01', // inherits 5,4,4 => 56
          statut: 'EN_COURS',
          created_at: '2026-06-01T10:00:00Z',
        },
      ];

      const ranked = rankCorrectiveQueueByRcmRisk(queue, machines);
      expect(ranked.map((r) => r.item.id)).toEqual([
        'BT-INHERITED-CRIT', // 56 (open)
        'BT-MED', // 30 (open)
        'BT-LOW', // 8 (open, inherited 1,2,2)
        'BT-CLOSED-HIGH', // 75 (closed -> last)
      ]);
      expect(ranked[0].assessment.isCriticalRpn).toBe(true);

      const prevAssess = evaluateCorrectiveRcmRisk(queue[0], machines[1]);
      const nextAssess = evaluateRcmRiskInput({
        safetyImpact: 4,
        productionImpact: 4,
        failureProbability: 4,
      });
      const audit = buildRcmPriorityOverrideAuditPayload({
        interventionId: 'BT-LOW',
        numBt: 'BT-2026-001',
        machineCode: 'M-CONV-02',
        previousPriorite: 'BASSE',
        nextPriorite: 'HAUTE',
        previousAssessment: prevAssess,
        nextAssessment: nextAssess,
        reason: 'Risque pincement constaté sur le terrain',
        actorId: 'SUP-01',
        actorName: 'Chef Atelier',
        actorRole: 'RESPONSABLE_MAINTENANCE',
      });
      expect(audit.actionType).toBe('RCM_PRIORITY_OVERRIDDEN');
      expect((audit.after as Record<string, unknown>).rpn).toBe(48);
      expect((audit.after as Record<string, unknown>).rcm_priority_override).toBe(true);
    });
  });

  // =========================================================================
  // 2. CBM LINEAR REGRESSION TREND ANALYTICS
  // =========================================================================
  describe('2. CbmTrendAnalyticsService — OLS Regression & Early Warning', () => {
    it('computes exact OLS slope, R²=1, and Days to Threshold <= 14 triggering EARLY_WARNING', () => {
      // Bearing temperature rising +2 °C/day: Day 0=60, Day 2=64, Day 4=68, Day 6=72
      // Max critical limit = 90 °C => remaining = 18 °C => 18 / 2 = 9.0 days -> EARLY_WARNING (<= 14d)
      const readings = [
        { timestamp: '2026-06-01T08:00:00Z', value: 60 },
        { timestamp: '2026-06-03T08:00:00Z', value: 64 },
        { timestamp: '2026-06-05T08:00:00Z', value: 68 },
        { timestamp: '2026-06-07T08:00:00Z', value: 72 },
      ];

      const res = analyzeCbmTrend(readings, {
        criticalLimit: 90,
        direction: 'HIGH_BAD',
        slopeThreshold: 0.2,
        warningHorizonDays: 14,
        unit: '°C',
      });

      expect(res.status).toBe('EARLY_WARNING');
      expect(res.dailySlope).toBeCloseTo(2, 3);
      expect(res.rSquared).toBeCloseTo(1, 3);
      expect(res.daysToThreshold).toBeCloseTo(9, 1);
      expect(res.projectedBreachDateYmd).toBe('2026-06-16');
      expect(res.shouldProposePreventiveDi).toBe(true);
      expect(res.confidence).toBe('HIGH');
    });

    it('handles LOW_BAD declining trend (airflow drop), flat/stable readings, and history persistence in ingestTelemetryPayload', () => {
      // Airflow dropping -5 m³/h per day towards critical min 85 m³/h:
      // Day 0=150, Day 2=140, Day 4=130 => remaining = 130 - 85 = 45 => 45 / 5 = 9 days -> EARLY_WARNING
      const lowBad = analyzeCbmTrend(
        [
          { timestamp: '2026-06-01T00:00:00Z', value: 150 },
          { timestamp: '2026-06-03T00:00:00Z', value: 140 },
          { timestamp: '2026-06-05T00:00:00Z', value: 130 },
        ],
        { criticalLimit: 85, direction: 'LOW_BAD', warningHorizonDays: 14, unit: 'm³/h' }
      );
      expect(lowBad.status).toBe('EARLY_WARNING');
      expect(lowBad.dailySlope).toBeCloseTo(-5, 3);
      expect(lowBad.daysToThreshold).toBeCloseTo(9, 1);

      // Stable readings must never fire false alarms
      const stable = analyzeCbmTrend(
        [
          { timestamp: '2026-06-01T00:00:00Z', value: 52 },
          { timestamp: '2026-06-05T00:00:00Z', value: 52.01 },
          { timestamp: '2026-06-10T00:00:00Z', value: 51.99 },
        ],
        { criticalLimit: 90, direction: 'HIGH_BAD', slopeThreshold: 0.05 }
      );
      expect(stable.status).toBe('STABLE');
      expect(stable.daysToThreshold).toBeNull();

      // End-to-end with ingestTelemetryPayload building rolling history on ICbmSensorRule
      let rules: ICbmSensorRule[] = [
        {
          id: 'CBM-1',
          machineCode: 'M-COMP-01',
          organe: 'Palier Arrière',
          parameter: 'TEMPERATURE_PALIER',
          unit: '°C',
          protocol: 'MANUEL',
          endpointAddress: 'IR-01',
          direction: 'HIGH_BAD',
          warningThreshold: 75,
          criticalThreshold: 90,
          hysteresis: 2,
          minPhysicalBound: -40,
          maxPhysicalBound: 250,
          autoTriggerDi: true,
        },
      ];
      rules = ingestTelemetryPayload(
        { sensorId: 'CBM-1', value: 65, timestamp: '2026-06-01T08:00:00Z' },
        rules
      ).updatedRules;
      rules = ingestTelemetryPayload(
        { sensorId: 'CBM-1', value: 70, timestamp: '2026-06-03T08:00:00Z' },
        rules
      ).updatedRules;
      rules = ingestTelemetryPayload(
        { sensorId: 'CBM-1', value: 75, timestamp: '2026-06-05T08:00:00Z' },
        rules
      ).updatedRules;

      const ruleTrend = analyzeCbmRuleTrend(rules[0]);
      expect(rules[0].history).toHaveLength(3);
      expect(ruleTrend.status).toBe('EARLY_WARNING');
      expect(ruleTrend.daysToThreshold).toBeCloseTo(6, 1);

      const diPayload = buildCbmPredictiveDiPayload(rules[0], ruleTrend);
      expect(diPayload.source).toBe('CBM_TREND_EARLY_WARNING');
      expect(diPayload.code_machine).toBe('M-COMP-01');
      expect(diPayload.priorite).toBe('HAUTE');
    });
  });

  // =========================================================================
  // 3. PM JOB KITTING & 7-DAY LOOKAHEAD
  // =========================================================================
  describe('3. PmKittingService — 7-Day Soft-Allocation, KIT_READY & Shortage PO Draft', () => {
    it('evaluates 7-day lookahead without mutating rawStock, flags KIT_READY vs KIT_SHORTAGE, and creates exact shortage PO draft', () => {
      const rawStock: IStockItem[] = [
        {
          ref: 'FILT-HYD-10',
          designation: 'Filtre Hydraulique 10µ',
          stockInitial: 5,
          prix_unitaire: 250,
          fournisseur: 'HydraMaroc',
        },
        {
          ref: 'ROUL-6308',
          designation: 'Roulement SKF 6308',
          stockInitial: 2,
          prix_unitaire: 180,
          fournisseur: 'SKF Distrib',
        },
      ];
      // 1 unit of FILT-HYD-10 already consumed -> stockActuel = 4; ROUL-6308 stockActuel = 2
      const mouvements: IMouvement[] = [
        {
          id: 'MVT-1',
          code_bon: 'BS-2026-001',
          type: 'Sortie Interne',
          ref: 'FILT-HYD-10',
          quantite: 1,
          date: '2026-06-01',
        },
      ];

      const tasks: PreventiveTaskItem[] = [
        {
          id: 'PM-1',
          code: 'PM-001',
          id_machine: 'M-01',
          composant: 'Centrale Hydraulique',
          etat: 'À faire',
          prochaine_echeance: '2026-06-12', // J+2 -> needs 2 FILT-HYD-10 (4 avail -> KIT_READY, 2 left)
          pdr_requises: [{ ref: 'FILT-HYD-10', quantite: 2 }],
        },
        {
          id: 'PM-2',
          code: 'PM-002',
          id_machine: 'M-02',
          composant: 'Moteur Principal',
          etat: 'À faire',
          prochaine_echeance: '2026-06-15', // J+5 -> needs 2 FILT-HYD-10 (2 left -> OK) + 4 ROUL-6308 (2 avail -> shortage 2!)
          pdr_requises: [
            { ref: 'FILT-HYD-10', quantite: 2 },
            { ref: 'ROUL-6308', quantite: 4 },
          ],
        },
        {
          id: 'PM-FAR',
          code: 'PM-999',
          id_machine: 'M-03',
          composant: 'Réducteur',
          etat: 'À faire',
          prochaine_echeance: '2026-07-20', // J+40 -> outside 7-day lookahead
          pdr_requises: [{ ref: 'ROUL-6308', quantite: 10 }],
        },
      ];

      const stockBefore = StockCalculationService.calculateStockActuel(rawStock[1], mouvements);
      const report = evaluatePmKittingLookahead({
        tasks,
        rawStock,
        mouvements,
        referenceDateYmd: '2026-06-10',
        lookaheadDays: 7,
      });

      // Strictly zero mutation on rawStock / StockCalculationService
      expect(rawStock[0].stockInitial).toBe(5);
      expect(rawStock[1].stockInitial).toBe(2);
      expect(StockCalculationService.calculateStockActuel(rawStock[1], mouvements)).toBe(stockBefore);

      expect(report.totalScheduledTasks).toBe(2);
      expect(report.kitReadyCount).toBe(1);
      expect(report.kitShortageCount).toBe(1);
      expect(report.tasks.find((t) => t.taskCode === 'PM-001')?.status).toBe('KIT_READY');
      expect(report.tasks.find((t) => t.taskCode === 'PM-002')?.status).toBe('KIT_SHORTAGE');

      expect(report.shortageParts).toHaveLength(1);
      expect(report.shortageParts[0].ref).toBe('ROUL-6308');
      expect(report.shortageParts[0].shortageQty).toBe(2); // 4 required - 2 available = 2 missing
      expect(report.estimatedShortageValue).toBe(360);

      const poDraft = buildPmKittingShortagePoDraft(report, { createdBy: 'Préparateur' });
      expect(poDraft).not.toBeNull();
      expect(poDraft?.statut).toBe('BROUILLON');
      expect(poDraft?.items).toEqual([
        {
          ref: 'ROUL-6308',
          designation: 'Roulement SKF 6308',
          stock_actuel_moment: 2,
          seuil_alerte: 0,
          quantite_demandee: 2,
          quantite_recue: 0,
          prix_unitaire_estime: 180,
        },
      ]);
      expect(poDraft?.montant_total_estime).toBe(360);
    });
  });

  // =========================================================================
  // 4. ENERGY & CONSUMPTION EFFICIENCY (SEC)
  // =========================================================================
  describe('4. EnergyEfficiencyService — SEC Computation & >15% Mechanical Degradation Detection', () => {
    it('computes SEC = ΔEnergy / ΔHours, resolves CompTemplate baseline, and flags >15% drift with mechanical recommendations', () => {
      expect(computeSpecificEnergyConsumption(250, 10)).toBe(25);
      expect(computeSpecificEnergyConsumption(250, 0)).toBeNull();
      expect(computeSpecificEnergyConsumption(-10, 5)).toBeNull();

      const compTemplates: ICompTemplate[] = [
        {
          id_template: 'TPL-COMP-75KW',
          libelle: 'Compresseur Vis 75kW',
          baseline_sec: 40, // 40 kWh/h nominal
        },
      ];
      const machine: IMachine = {
        id_machine_registered: 'COMP-01',
        designation: 'Compresseur Principal Atelier 1',
        id_templates: 'TPL-COMP-75KW',
      };

      // Use MeterService.recordReading end-to-end to verify energy_delta & specific_energy_sec storage
      const r1 = MeterService.recordReading(
        {
          machineId: 'COMP-01',
          valeur: 1000,
          unite: 'Heures',
          date_releve: '2026-06-01',
          energy_reading_kwh: 10000,
          energy_unit: 'kWh',
        },
        [],
        [machine]
      );
      const r2 = MeterService.recordReading(
        {
          machineId: 'COMP-01',
          valeur: 1010, // +10h
          unite: 'Heures',
          date_releve: '2026-06-02',
          energy_reading_kwh: 10410, // +410 kWh -> SEC = 41 kWh/h (+2.5% -> NOMINAL)
          energy_unit: 'kWh',
        },
        r1.updatedReadings,
        r1.updatedMachines
      );
      expect(r2.newReading.energy_delta).toBe(410);
      expect(r2.newReading.specific_energy_sec).toBe(41);

      // Simulate later reading with clogged filter/bearing friction: +10h, +480 kWh -> SEC = 48 kWh/h (+20% > 15%!)
      const readings: IMeterReading[] = [
        {
          ...r1.newReading,
          createdAt: '2026-06-01T08:00:00Z',
        },
        {
          ...r2.newReading,
          createdAt: '2026-06-02T08:00:00Z',
        },
        {
          id: 'REL-3',
          machineId: 'COMP-01',
          valeur: 1020,
          valeur_precedente: 1010,
          delta: 10,
          unite: 'Heures',
          date_releve: '2026-06-03',
          releve_par: 'Tech',
          source: 'MANUEL',
          energy_reading_kwh: 10890, // +480 kWh / +10h = 48 kWh/h
          energy_unit: 'kWh',
          createdAt: '2026-06-03T08:00:00Z',
        },
      ];

      const report = evaluateMachineEnergyEfficiency({
        machineCode: 'COMP-01',
        machine,
        compTemplates,
        readings,
      });

      expect(report.baselineSource).toBe('COMP_TEMPLATE');
      expect(report.baselineSec).toBe(40);
      expect(report.currentSec).toBe(48);
      expect(report.driftPct).toBe(20);
      expect(report.status).toBe('EFFICIENCY_ALERT');
      expect(report.mechanicalRecommendations.length).toBeGreaterThanOrEqual(3);

      const di = buildEnergyDriftInspectionDiPayload(report);
      expect(di.source).toBe('ENERGY_SEC_DRIFT_ALERT');
      expect(di.code_machine).toBe('COMP-01');

      const fleet = evaluateFleetEnergyEfficiency({
        machines: [machine],
        readings,
        compTemplates,
      });
      expect(fleet.trackedMachinesCount).toBe(1);
      expect(fleet.alertCount).toBe(1);
    });

    it('falls back to average of first 3 valid intervals when no explicit or CompTemplate baseline exists and skips counter resets', () => {
      const readings: IMeterReading[] = [
        { id: 'R1', machineId: 'M-9', valeur: 100, valeur_precedente: 0, delta: 100, unite: 'Heures', date_releve: '2026-06-01', releve_par: 'T', source: 'MANUEL', energy_reading_kwh: 1000, createdAt: '2026-06-01T08:00:00Z' },
        { id: 'R2', machineId: 'M-9', valeur: 110, valeur_precedente: 100, delta: 10, unite: 'Heures', date_releve: '2026-06-02', releve_par: 'T', source: 'MANUEL', energy_reading_kwh: 1200, createdAt: '2026-06-02T08:00:00Z' }, // SEC = 20
        { id: 'R3', machineId: 'M-9', valeur: 120, valeur_precedente: 110, delta: 10, unite: 'Heures', date_releve: '2026-06-03', releve_par: 'T', source: 'MANUEL', energy_reading_kwh: 1400, createdAt: '2026-06-03T08:00:00Z' }, // SEC = 20
        { id: 'R4', machineId: 'M-9', valeur: 130, valeur_precedente: 120, delta: 10, unite: 'Heures', date_releve: '2026-06-04', releve_par: 'T', source: 'MANUEL', energy_reading_kwh: 1600, createdAt: '2026-06-04T08:00:00Z' }, // SEC = 20 -> baseline = 20
        { id: 'R5', machineId: 'M-9', valeur: 140, valeur_precedente: 130, delta: 10, unite: 'Heures', date_releve: '2026-06-05', releve_par: 'T', source: 'MANUEL', energy_reading_kwh: 1840, createdAt: '2026-06-05T08:00:00Z' }, // SEC = 24 (+20% -> ALERT)
      ];

      const res = evaluateMachineEnergyEfficiency({ machineCode: 'M-9', readings });
      expect(res.baselineSource).toBe('FIRST_3_INTERVALS');
      expect(res.baselineSec).toBe(20);
      expect(res.currentSec).toBe(24);
      expect(res.driftPct).toBe(20);
      expect(res.status).toBe('EFFICIENCY_ALERT');
    });
  });
});
