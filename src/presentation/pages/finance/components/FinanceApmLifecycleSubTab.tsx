/**
 * @file FinanceApmLifecycleSubTab.tsx
 * @module presentation/pages/finance/components/FinanceApmLifecycleSubTab
 * @description
 * ISO 55000 Monte Carlo Asset Lifecycle & Weibull Reliability Cockpit.
 * Wires WeibullReliabilityEngine + MonteCarloLifecycleSimulator to real GMAO Nexus
 * machines, closed corrective interventions, and active FiscalBudgetConfig.
 */

import { useMemo, useState, useEffect } from 'react';
import {
  Activity,
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Cpu,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import type { FiscalBudgetConfig } from '../../../../domain/finance/entities/FinancialBudget';
import {
  analyzeFleetWeibull,
  buildMonteCarloParamsForMachine,
  simulateMachineLifecycle,
  type GmaoRawRecord,
} from '../../../../application/services/apm/ApmIntelligenceAdapter';
import { WeibullReliabilityEngine } from '../../../../domain/reliability/WeibullReliabilityEngine';
import { ExplainableMathProofEngine } from '../../../../domain/trust/ExplainableMathProofEngine';
import TrustAndProofCenterModal from '../../../components/trust/TrustAndProofCenterModal';

export interface FinanceApmLifecycleSubTabProps {
  machines: readonly GmaoRawRecord[];
  correctiveInterventions: readonly GmaoRawRecord[];
  budget: FiscalBudgetConfig;
  formatCurrency: (amount: number) => string;
  symbol: string;
}

const REGIME_LABELS: Record<'INFANT_MORTALITY' | 'RANDOM_FAILURE' | 'WEAR_OUT', string> = {
  INFANT_MORTALITY: 'Mortalité infantile (β < 0.9)',
  RANDOM_FAILURE: 'Défaillance aléatoire (β ≈ 1.0)',
  WEAR_OUT: 'Usure accélérée (β > 1.15)',
};

export default function FinanceApmLifecycleSubTab({
  machines,
  correctiveInterventions,
  budget,
  formatCurrency,
  symbol,
}: FinanceApmLifecycleSubTabProps) {
  const fleetProfiles = useMemo(
    () =>
      analyzeFleetWeibull(machines, correctiveInterventions, {
        dailyOperatingHours: 16,
        forecastHorizonHours: 500,
      }),
    [machines, correctiveInterventions]
  );

  const [selectedMachineCode, setSelectedMachineCode] = useState<string>(
    () => fleetProfiles[0]?.machineCode ?? ''
  );

  useEffect(() => {
    if (
      fleetProfiles.length > 0 &&
      !fleetProfiles.some((p) => p.machineCode === selectedMachineCode)
    ) {
      setSelectedMachineCode(fleetProfiles[0]?.machineCode ?? '');
    }
  }, [fleetProfiles, selectedMachineCode]);

  const selectedProfile = useMemo(
    () => fleetProfiles.find((p) => p.machineCode === selectedMachineCode) ?? fleetProfiles[0] ?? null,
    [fleetProfiles, selectedMachineCode]
  );

  const selectedMachineRaw = useMemo(() => {
    if (!selectedProfile) return null;
    return (
      machines.find((m) => {
        const code = String(m.id_machine_registered ?? m.id_machine ?? m.code ?? m.id ?? '')
          .trim()
          .toUpperCase();
        return code === selectedProfile.machineCode;
      }) ?? null
    );
  }, [machines, selectedProfile]);

  const defaultParams = useMemo(
    () => buildMonteCarloParamsForMachine(selectedMachineRaw, selectedProfile, budget),
    [selectedMachineRaw, selectedProfile, budget]
  );

  // Interactive engineering calibration overrides (reset whenever machine changes)
  const [horizonYears, setHorizonYears] = useState<number>(8);
  const [capex, setCapex] = useState<number>(defaultParams.replacementCapex);
  const [downtimeCost, setDowntimeCost] = useState<number>(defaultParams.downtimeCostPerFailure);
  const [annualHours, setAnnualHours] = useState<number>(defaultParams.annualOperatingHours);
  const [budgetCeiling, setBudgetCeiling] = useState<number>(defaultParams.annualBudgetCeiling);
  const [weibullBeta, setWeibullBeta] = useState<number>(
    Number(defaultParams.weibullBeta.toFixed(2))
  );
  const [weibullEta, setWeibullEta] = useState<number>(Math.round(defaultParams.weibullEtaHours));
  const [currentAge, setCurrentAge] = useState<number>(Math.round(defaultParams.currentAgeHours));

  useEffect(() => {
    setCapex(defaultParams.replacementCapex);
    setDowntimeCost(defaultParams.downtimeCostPerFailure);
    setAnnualHours(defaultParams.annualOperatingHours);
    setBudgetCeiling(defaultParams.annualBudgetCeiling);
    setWeibullBeta(Number(defaultParams.weibullBeta.toFixed(2)));
    setWeibullEta(Math.round(defaultParams.weibullEtaHours));
    setCurrentAge(Math.round(defaultParams.currentAgeHours));
  }, [defaultParams]);

  const activeParams = useMemo(
    () => ({
      ...defaultParams,
      replacementCapex: Math.max(10_000, capex),
      salvageValueInitial: Math.round(Math.max(10_000, capex) * 0.28),
      downtimeCostPerFailure: Math.max(0, downtimeCost),
      annualOperatingHours: Math.max(100, annualHours),
      annualBudgetCeiling: Math.max(5_000, budgetCeiling),
      weibullBeta: Math.max(0.3, Math.min(8, weibullBeta)),
      weibullEtaHours: Math.max(200, weibullEta),
      currentAgeHours: Math.max(0, currentAge),
    }),
    [defaultParams, capex, downtimeCost, annualHours, budgetCeiling, weibullBeta, weibullEta, currentAge]
  );

  const report = useMemo(
    () => simulateMachineLifecycle(activeParams, horizonYears, 800, 916513),
    [activeParams, horizonYears]
  );

  const next500hFailProb = useMemo(
    () =>
      WeibullReliabilityEngine.conditionalFailureProbability(
        activeParams.weibullBeta,
        activeParams.weibullEtaHours,
        activeParams.currentAgeHours,
        500
      ),
    [activeParams]
  );

  const [showProofModal, setShowProofModal] = useState(false);

  const liveWeibullProof = useMemo(
    () =>
      ExplainableMathProofEngine.proveWeibullConditionalRisk({
        assetTag: selectedProfile?.machineCode ?? 'SIM-ISO55000',
        beta: activeParams.weibullBeta,
        etaHours: activeParams.weibullEtaHours,
        currentAgeHours: activeParams.currentAgeHours,
        horizonDeltaHours: 500,
      }),
    [selectedProfile, activeParams]
  );

  const diagnosedRegime =
    activeParams.weibullBeta < 0.9
      ? 'INFANT_MORTALITY'
      : activeParams.weibullBeta > 1.15
        ? 'WEAR_OUT'
        : 'RANDOM_FAILURE';

  const year1Metrics = report.horizonCurve[0];
  const maxChartValue = useMemo(() => {
    const values = [
      activeParams.annualBudgetCeiling,
      ...report.horizonCurve.map((y) => Math.max(y.expectedAnnualizedCostEac, y.p95AnnualMaintenanceCost)),
    ];
    return Math.max(1, ...values) * 1.12;
  }, [report.horizonCurve, activeParams.annualBudgetCeiling]);

  const chartWidth = 680;
  const chartHeight = 230;
  const padLeft = 58;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 30;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;

  const xForIdx = (idx: number): number => {
    const count = Math.max(1, report.horizonCurve.length - 1);
    return padLeft + (idx / count) * plotW;
  };
  const yForVal = (val: number): number => {
    const ratio = Math.min(1, Math.max(0, val / maxChartValue));
    return padTop + plotH * (1 - ratio);
  };

  const eacPolyline = report.horizonCurve
    .map((pt, i) => `${xForIdx(i).toFixed(1)},${yForVal(pt.expectedAnnualizedCostEac).toFixed(1)}`)
    .join(' ');
  const p95Polyline = report.horizonCurve
    .map((pt, i) => `${xForIdx(i).toFixed(1)},${yForVal(pt.p95AnnualMaintenanceCost).toFixed(1)}`)
    .join(' ');
  const ceilingY = yForVal(activeParams.annualBudgetCeiling);

  const handleResetDefaults = () => {
    setHorizonYears(8);
    setCapex(defaultParams.replacementCapex);
    setDowntimeCost(defaultParams.downtimeCostPerFailure);
    setAnnualHours(defaultParams.annualOperatingHours);
    setBudgetCeiling(defaultParams.annualBudgetCeiling);
    setWeibullBeta(Number(defaultParams.weibullBeta.toFixed(2)));
    setWeibullEta(Math.round(defaultParams.weibullEtaHours));
    setCurrentAge(Math.round(defaultParams.currentAgeHours));
  };

  return (
    <div data-testid="finance-apm-lifecycle-panel" className="space-y-5">
      {/* 1. Asset Selector & Weibull Reliability Calibration Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="nexus-icon-box w-10 h-10 rounded-xl flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-slate-100">
                Simulation ISO 55000 &amp; Fiabilité Weibull (Monte Carlo)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Estimation du cycle de vie économique (EAC), risque budgétaire VaR P95 et arbitrage Remplacement vs Maintien.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="finance-weibull-show-proof-btn"
              onClick={() => setShowProofModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent-main hover:bg-accent-hover text-white text-xs font-bold shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>Preuve mathématique (Excel)</span>
            </button>
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Réinitialiser les paramètres</span>
            </button>
          </div>
        </div>

        {/* Machine Selector & Weibull Data Provenance */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-5 space-y-2">
            <label
              htmlFor="apm-machine-select"
              className="block text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              Actif industriel analysé ({fleetProfiles.length} machine(s) active(s))
            </label>
            {fleetProfiles.length > 0 ? (
              <select
                id="apm-machine-select"
                value={selectedProfile?.machineCode ?? ''}
                onChange={(e) => setSelectedMachineCode(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                {fleetProfiles.map((p) => (
                  <option key={p.machineCode} value={p.machineCode}>
                    {p.machineCode} — {p.machineName} ({p.closedFailureCount} panne(s) clôturée(s))
                  </option>
                ))}
              </select>
            ) : (
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-600 dark:text-slate-400">
                Aucune machine active enregistrée — mode simulation « What-If » ISO 55000 actif avec les paramètres ci-contre.
              </div>
            )}

            <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 pt-1">
              {selectedProfile?.sufficientData && selectedProfile.analysis ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                    Calibré sur {selectedProfile.closedFailureCount} pannes réelles
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    R² = {(selectedProfile.analysis.rSquared * 100).toFixed(1)}%
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    B10 = {Math.round(selectedProfile.analysis.b10Life).toLocaleString()} h
                  </span>
                </>
              ) : (
                <>
                  <Cpu className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>
                    Historique insuffisant (&lt; 3 pannes clôturées) · Paramètres Weibull β/η ajustables manuellement
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Weibull Diagnosis Readout */}
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Forme Weibull (β)</div>
              <div className="text-lg font-black font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {activeParams.weibullBeta.toFixed(2)}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 truncate" title={REGIME_LABELS[diagnosedRegime]}>
                {REGIME_LABELS[diagnosedRegime]}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Vie caract. (η)</div>
              <div className="text-lg font-black font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {activeParams.weibullEtaHours.toLocaleString()} h
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                Âge : {activeParams.currentAgeHours.toLocaleString()} h
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Risque panne (+500h)</div>
              <div
                className={`text-lg font-black font-mono tabular-nums mt-0.5 ${
                  next500hFailProb >= 0.4
                    ? 'text-rose-600 dark:text-rose-400'
                    : next500hFailProb >= 0.2
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {(next500hFailProb * 100).toFixed(1)}%
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Probabilité conditionnelle
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Préventif calendaire</div>
              <div
                className={`text-sm font-black mt-1.5 flex items-center gap-1.5 ${
                  diagnosedRegime === 'WEAR_OUT'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {diagnosedRegime === 'WEAR_OUT' ? (
                  <>
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Recommandé</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Conditionnel</span>
                  </>
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {diagnosedRegime === 'WEAR_OUT' ? 'Usure maîtrisable par PM' : 'Privilégier CND / CBM'}
              </div>
            </div>
          </div>
        </div>

        {/* Interactive Parameter Grid */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 mb-3">
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Hypothèses de simulation Monte Carlo (800 trajectoires déterministes)</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            <div>
              <label htmlFor="mc-capex" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                CAPEX neuf ({symbol})
              </label>
              <input
                id="mc-capex"
                type="number"
                min={10000}
                step={10000}
                value={capex}
                onChange={(e) => setCapex(Number(e.target.value) || 0)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="mc-downtime" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Perte arrêt/panne ({symbol})
              </label>
              <input
                id="mc-downtime"
                type="number"
                min={0}
                step={1000}
                value={downtimeCost}
                onChange={(e) => setDowntimeCost(Number(e.target.value) || 0)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="mc-ceiling" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Plafond budget ({symbol})
              </label>
              <input
                id="mc-ceiling"
                type="number"
                min={5000}
                step={5000}
                value={budgetCeiling}
                onChange={(e) => setBudgetCeiling(Number(e.target.value) || 0)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="mc-hours" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Heures / an
              </label>
              <input
                id="mc-hours"
                type="number"
                min={500}
                max={8760}
                step={250}
                value={annualHours}
                onChange={(e) => setAnnualHours(Number(e.target.value) || 0)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="mc-beta" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Weibull β
              </label>
              <input
                id="mc-beta"
                type="number"
                min={0.4}
                max={6}
                step={0.1}
                value={weibullBeta}
                onChange={(e) => setWeibullBeta(Number(e.target.value) || 1)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="mc-eta" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Weibull η (h)
              </label>
              <input
                id="mc-eta"
                type="number"
                min={500}
                step={500}
                value={weibullEta}
                onChange={(e) => setWeibullEta(Number(e.target.value) || 500)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="mc-horizon" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Horizon (ans)
              </label>
              <select
                id="mc-horizon"
                value={horizonYears}
                onChange={(e) => setHorizonYears(Number(e.target.value) || 8)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
              >
                {[5, 6, 8, 10, 12].map((y) => (
                  <option key={y} value={y}>
                    {y} ans
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Executive Decision Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Année optimale de remplacement
          </div>
          <div
            data-testid="mc-optimal-year"
            className={`text-2xl font-black font-mono tabular-nums mt-1 ${
              report.replaceImmediatelyRecommended
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-sky-700 dark:text-sky-400'
            }`}
          >
            Année {report.optimalReplacementYear}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {report.replaceImmediatelyRecommended
              ? 'Remplacement immédiat économiquement optimal'
              : `Maintien rentable jusqu'à N+${report.optimalReplacementYear}`}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Coût Annuel Équivalent Minimal (EAC)
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatCurrency(report.minimumEac)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Taux d&apos;actualisation {(activeParams.discountRate * 100).toFixed(0)}% / an
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Coût Maintenance P95 (An 1 · VaR)
          </div>
          <div className="text-2xl font-black font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
            {formatCurrency(year1Metrics?.p95AnnualMaintenanceCost ?? 0)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Plafond annuel : {formatCurrency(activeParams.annualBudgetCeiling)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Probabilité d&apos;excès budget (An 1)
          </div>
          <div
            className={`text-2xl font-black font-mono tabular-nums mt-1 ${
              (year1Metrics?.budgetBreachProbability ?? 0) >= 0.5
                ? 'text-rose-600 dark:text-rose-400'
                : (year1Metrics?.budgetBreachProbability ?? 0) >= 0.2
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {((year1Metrics?.budgetBreachProbability ?? 0) * 100).toFixed(1)}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            Pannes attendues An 1 : {(year1Metrics?.expectedFailuresInYear ?? 0).toFixed(2)}
          </div>
        </div>
      </div>

      {/* 3. SVG Lifecycle Curve + Yearly Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Activity className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>Courbe EAC &amp; Exposition P95 sur {horizonYears} ans</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Le minimum de la courbe bleue (EAC) désigne l&apos;année de remplacement optimale.
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-sky-600 inline-block" /> EAC
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-amber-500 inline-block" /> OPEX P95
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 border-t border-dashed border-rose-500 inline-block" /> Plafond
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              role="img"
              aria-label={`Courbe EAC et OPEX P95 sur ${horizonYears} ans, année optimale ${report.optimalReplacementYear}`}
              className="w-full h-auto min-w-[420px]"
            >
              {/* Horizontal grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                const y = padTop + plotH * step;
                const val = maxChartValue * (1 - step);
                return (
                  <g key={step}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={chartWidth - padRight}
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-200 dark:text-slate-800"
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 6}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-500 dark:fill-slate-400 text-[9px] font-mono"
                    >
                      {Math.round(val / 1000)}k
                    </text>
                  </g>
                );
              })}

              {/* Budget ceiling reference line */}
              <line
                x1={padLeft}
                y1={ceilingY}
                x2={chartWidth - padRight}
                y2={ceilingY}
                stroke="#e11d48"
                strokeWidth="1.5"
                strokeDasharray="5 4"
              />

              {/* P95 Curve */}
              <polyline
                fill="none"
                stroke="#f59e0b"
                strokeWidth="2"
                points={p95Polyline}
              />

              {/* EAC Curve */}
              <polyline
                fill="none"
                stroke="#247ad3"
                strokeWidth="2.75"
                points={eacPolyline}
              />

              {/* Points & X-axis labels */}
              {report.horizonCurve.map((pt, i) => {
                const cx = xForIdx(i);
                const cy = yForVal(pt.expectedAnnualizedCostEac);
                const isOptimal = pt.horizonYear === report.optimalReplacementYear;
                return (
                  <g key={pt.horizonYear}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isOptimal ? 6 : 3.5}
                      fill={isOptimal ? '#16a34a' : '#247ad3'}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                    <text
                      x={cx}
                      y={chartHeight - 10}
                      textAnchor="middle"
                      className={`text-[10px] font-mono ${
                        isOptimal
                          ? 'fill-emerald-700 dark:fill-emerald-400 font-bold'
                          : 'fill-slate-500 dark:fill-slate-400'
                      }`}
                    >
                      An {pt.horizonYear}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Yearly Horizon Breakdown Table */}
        <div className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 overflow-hidden flex flex-col">
          <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 mb-3">
            Projection annuelle EAC &amp; Risque budgétaire
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th scope="col" className="py-2 pr-3 text-left font-bold">Horizon</th>
                  <th scope="col" className="py-2 px-3 text-right font-bold">Pannes / an</th>
                  <th scope="col" className="py-2 px-3 text-right font-bold">OPEX P95</th>
                  <th scope="col" className="py-2 px-3 text-right font-bold">Risque excès</th>
                  <th scope="col" className="py-2 pl-3 text-right font-bold">EAC annuel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {report.horizonCurve.map((row) => {
                  const isOptimal = row.horizonYear === report.optimalReplacementYear;
                  return (
                    <tr
                      key={row.horizonYear}
                      className={
                        isOptimal
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30 font-bold'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }
                    >
                      <td className="py-2 pr-3 text-slate-900 dark:text-slate-100 font-mono tabular-nums whitespace-nowrap">
                        Année {row.horizonYear}
                        {isOptimal && (
                          <span className="ml-2 text-[10px] font-sans font-bold text-emerald-700 dark:text-emerald-400">
                            · Optimal
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.expectedFailuresInYear.toFixed(2)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatCurrency(row.p95AnnualMaintenanceCost)}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-mono tabular-nums font-bold ${
                          row.budgetBreachProbability >= 0.5
                            ? 'text-rose-600 dark:text-rose-400'
                            : row.budgetBreachProbability >= 0.2
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {(row.budgetBreachProbability * 100).toFixed(1)}%
                      </td>
                      <td className="py-2 pl-3 text-right font-mono tabular-nums font-black text-slate-900 dark:text-slate-100">
                        {formatCurrency(row.expectedAnnualizedCostEac)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <TrustAndProofCenterModal
        open={showProofModal}
        onClose={() => setShowProofModal(false)}
        initialTab="proof"
        initialProof={liveWeibullProof}
      />
    </div>
  );
}
