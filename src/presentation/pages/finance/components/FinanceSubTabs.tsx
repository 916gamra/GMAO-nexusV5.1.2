import { useState, type ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  Cpu,
  ExternalLink,
  FileText,
  History,
  MapPin,
  Plus,
  Receipt,
  ShieldAlert,
  Sliders,
  Trash2,
  User,
  Wrench,
} from 'lucide-react';
import GmaoIndustrialDataGrid, { type GmaoColumn } from '../../../components/common/GmaoIndustrialDataGrid';
import type {
  BudgetPeriodMode,
  FiscalBudgetConfig,
  HistoricalExchangeRate,
} from '../../../../domain/finance/entities/FinancialBudget';
import type {
  BudgetVarianceItem,
  FinancialSynthesis,
  MachineTCOCalculation,
  PeriodFinancialSummary,
  ZoneCostSummary,
} from '../../../../application/services/FinancialCalculationService';

export interface FinanceExternalServiceRow {
  id?: string;
  designation_moteur?: string;
  designation?: string;
  nom?: string;
  code_moteur_reel?: string;
  id_machine?: string;
  machine_cible?: string;
  code_machine?: string;
  fournisseur_externe?: string;
  fournisseur?: string;
  prestataire?: string;
  atelier?: string;
  etat?: string;
  statut?: string;
  cout_reel?: number | string;
  cout_bobinage?: number | string;
  prix_reparation?: number | string;
  cout_estime?: number | string;
  cout?: number | string;
  [key: string]: unknown;
}

export interface FinanceTechnicianLaborRow {
  name: string;
  hours: number;
  costMAD: number;
  interventionsCount: number;
}

export interface FinanceValuedStockRow {
  ref: string;
  name: string;
  type: string;
  stockActuel: number;
  unit: string;
  pmp: number;
  totalHT: number;
}

export interface FinanceBudgetsSubTabProps {
  synthesis: FinancialSynthesis;
  budget: FiscalBudgetConfig;
  viewPeriodMode: BudgetPeriodMode;
  setViewPeriodMode: (mode: BudgetPeriodMode) => void;
  selectedMonthIdx: number;
  setSelectedMonthIdx: (idx: number) => void;
  selectedQuarterIdx: number;
  setSelectedQuarterIdx: (idx: number) => void;
  canManage: boolean;
  onOpenEditBudget: () => void;
  symbol: string;
  currencyCode: string;
  formatCurrency: (val: number) => string;
  deficitAlertsCount: number;
  warningAlertsCount: number;
  displayedVariances: BudgetVarianceItem[];
  activePeriodSummary: PeriodFinancialSummary | null;
  displayedTotalAllocated: number;
  displayedTotalActual: number;
  displayedTotalVariance: number;
  displayedTotalBurnRate: number;
  varianceColumns: GmaoColumn<BudgetVarianceItem>[];
  monthlyMatrixColumns: GmaoColumn<PeriodFinancialSummary>[];
}

export function FinanceBudgetsSubTab({
  synthesis,
  budget,
  viewPeriodMode,
  setViewPeriodMode,
  selectedMonthIdx,
  setSelectedMonthIdx,
  selectedQuarterIdx,
  setSelectedQuarterIdx,
  canManage,
  onOpenEditBudget,
  symbol,
  currencyCode,
  formatCurrency,
  deficitAlertsCount,
  warningAlertsCount,
  displayedVariances,
  activePeriodSummary,
  displayedTotalAllocated,
  displayedTotalActual,
  displayedTotalVariance,
  displayedTotalBurnRate,
  varianceColumns,
  monthlyMatrixColumns,
}: FinanceBudgetsSubTabProps): ReactNode {
  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wider text-slate-900 dark:text-slate-100">
            Suivi Budgétaire &amp; Contrôle Périodique (Exercice {synthesis.fiscalYear})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Suivi annuel, mensuel (12 mois) ou trimestriel (T1–T4). Seuil d&apos;alerte burn configuré à{' '}
            <strong className="text-slate-700 dark:text-slate-200 tabular-nums">{synthesis.burnWarningPercent}%</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* P2-3: Period Mode Selector (Annuel | Mensuel | Trimestriel) */}
          <div
            role="group"
            aria-label="Mode de période budgétaire"
            className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-1 text-xs"
          >
            <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 ml-1.5 mr-1" />
            <button
              type="button"
              aria-pressed={viewPeriodMode === 'ANNUAL'}
              onClick={() => setViewPeriodMode('ANNUAL')}
              className={`rounded-lg px-2.5 py-1 font-extrabold transition cursor-pointer ${
                viewPeriodMode === 'ANNUAL'
                  ? 'bg-slate-900 dark:bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Annuel
            </button>
            <button
              type="button"
              aria-pressed={viewPeriodMode === 'MONTHLY'}
              onClick={() => setViewPeriodMode('MONTHLY')}
              className={`rounded-lg px-2.5 py-1 font-extrabold transition cursor-pointer ${
                viewPeriodMode === 'MONTHLY'
                  ? 'bg-slate-900 dark:bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Mensuel (12M)
            </button>
            <button
              type="button"
              aria-pressed={viewPeriodMode === 'QUARTERLY'}
              onClick={() => setViewPeriodMode('QUARTERLY')}
              className={`rounded-lg px-2.5 py-1 font-extrabold transition cursor-pointer ${
                viewPeriodMode === 'QUARTERLY'
                  ? 'bg-slate-900 dark:bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Trimestriel (T1-T4)
            </button>
          </div>

          {/* Specific Month or Quarter Dropdown when MONTHLY / QUARTERLY */}
          {viewPeriodMode === 'MONTHLY' && (
            <select
              value={selectedMonthIdx}
              onChange={(e) => setSelectedMonthIdx(Number(e.target.value) || 1)}
              aria-label="Mois sélectionné"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              {synthesis.monthlyBreakdown.map((m) => (
                <option key={m.periodCode} value={m.periodIndex}>
                  {m.periodCode} — {m.labelFr} ({m.totalBurnRate}%)
                </option>
              ))}
            </select>
          )}

          {viewPeriodMode === 'QUARTERLY' && (
            <select
              value={selectedQuarterIdx}
              onChange={(e) => setSelectedQuarterIdx(Number(e.target.value) || 1)}
              aria-label="Trimestre sélectionné"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              {synthesis.quarterlyBreakdown.map((q) => (
                <option key={q.periodCode} value={q.periodIndex}>
                  {q.labelFr} ({q.totalBurnRate}%)
                </option>
              ))}
            </select>
          )}

          {canManage && (
            <button
              type="button"
              onClick={onOpenEditBudget}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-xs hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Configurer Plafonds &amp; Périodicité</span>
            </button>
          )}
        </div>
      </div>

      {/* Empty Factory Notice (Zero false alarms on EMPTY_FISCAL_BUDGET) */}
      {synthesis.totalAllocated === 0 && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-black text-amber-900 dark:text-amber-200">
              Aucun plafond budgétaire alloué (Mode Usine Réelle — 0 {symbol})
            </div>
            <p className="text-[11px] text-amber-800 dark:text-amber-300/90">
              Conformément à la règle Zero Silent Seed, aucune alerte fictive n&apos;est déclenchée tant que le budget est à 0. Définissez vos allocations pour activer la surveillance mensuelle et annuelle.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={onOpenEditBudget}
              className="shrink-0 rounded-xl bg-amber-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-800 transition cursor-pointer"
            >
              Définir le Budget {synthesis.fiscalYear}
            </button>
          )}
        </div>
      )}

      {/* P2-3: Active Budget Alerts & Top Deviations Banner */}
      {synthesis.totalAllocated > 0 && synthesis.budgetAlerts.length > 0 && (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/50 dark:bg-rose-950/30 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span className="text-xs font-black text-rose-950 dark:text-rose-200 uppercase tracking-wider">
                Alertes de Consommation Budgétaire &amp; Top Écarts ({synthesis.fiscalYear})
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold">
              {deficitAlertsCount > 0 && (
                <span className="rounded-md bg-rose-600 px-2.5 py-0.5 text-white tabular-nums">
                  {deficitAlertsCount} Dépassement(s) (DEFICIT)
                </span>
              )}
              {warningAlertsCount > 0 && (
                <span className="rounded-md bg-amber-500 px-2.5 py-0.5 text-slate-950 tabular-nums">
                  {warningAlertsCount} Alerte(s) Burn (≥{synthesis.burnWarningPercent}%)
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {synthesis.budgetAlerts.slice(0, 4).map((alert) => (
              <div
                key={alert.id}
                className={`rounded-xl border p-3 bg-white dark:bg-slate-900 shadow-2xs ${
                  alert.status === 'DEFICIT'
                    ? 'border-rose-300 dark:border-rose-800'
                    : 'border-amber-300 dark:border-amber-800'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-black text-slate-900 dark:text-slate-100 truncate">{alert.labelFr}</span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-black font-mono tabular-nums ${
                      alert.status === 'DEFICIT'
                        ? 'bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300'
                        : 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {alert.burnRatePercent}%
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-bold text-slate-700 dark:text-slate-300">{alert.periodLabelFr}</span>
                  <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400 font-bold">
                    Écart: {formatCurrency(alert.variance)}
                  </span>
                </div>
                <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Réel: {formatCurrency(alert.actual)} / Plafond: {formatCurrency(alert.allocated)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4 Category Cards (Dynamically scoped to Annual, Selected Month, or Selected Quarter) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {displayedVariances.map((item) => (
          <div key={item.key} className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
            <div
              className={`h-1 w-full ${
                item.status === 'DEFICIT'
                  ? 'bg-rose-500'
                  : item.status === 'WARNING'
                    ? 'bg-amber-500'
                    : item.status === 'UNCONFIGURED'
                      ? 'bg-slate-300 dark:bg-slate-700'
                      : 'bg-emerald-500'
              }`}
            />
            <div className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-xs font-black text-slate-900 dark:text-slate-100 uppercase tracking-wider">{item.labelFr}</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {activePeriodSummary ? `${activePeriodSummary.labelFr} ${synthesis.fiscalYear}` : item.labelAr}
                  </p>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-mono tabular-nums font-black shrink-0 ${
                    item.status === 'FAVORABLE'
                      ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                      : item.status === 'WARNING'
                        ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                        : item.status === 'UNCONFIGURED'
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          : 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300'
                  }`}
                >
                  {item.allocated > 0 ? `${item.burnRatePercent}%` : 'Non alloué'}
                </span>
              </div>

              <div className="mt-4 space-y-1">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Coût validé :</span>
                  <span className="text-base font-black text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {formatCurrency(item.actual)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Budget alloué :</span>
                  <span className="font-mono tabular-nums">{formatCurrency(item.allocated)}</span>
                </div>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Écart budgétaire :</span>
                  <span
                    className={`font-mono tabular-nums font-bold ${
                      item.variance >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {item.variance >= 0 ? '+' : ''}
                    {formatCurrency(item.variance)}
                  </span>
                </div>
              </div>

              <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    item.burnRatePercent > 100
                      ? 'bg-rose-500'
                      : item.burnRatePercent >= synthesis.burnWarningPercent
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, item.burnRatePercent)}%` }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Variance Breakdown Table with GmaoIndustrialDataGrid */}
      <div className="space-y-3">
        <GmaoIndustrialDataGrid
          title={`Tableau Récapitulatif Budgétaire — ${
            activePeriodSummary
              ? `${activePeriodSummary.periodCode} (${activePeriodSummary.labelFr} ${synthesis.fiscalYear})`
              : `Exercice Annuel ${synthesis.fiscalYear}`
          }`}
          icon={<Receipt className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
          excelMapping="poste (A) | budget (B) | reel (C) | ecart (D) | taux (E) | diagnostic (F)"
          bannerColor="emerald"
          columns={varianceColumns}
          data={displayedVariances}
          showRowNumber={true}
          headerRight={
            <span className="px-2.5 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-700 dark:text-slate-200">
              Monnaie : {symbol} ({currencyCode})
            </span>
          }
        />

        {/* Total Période Summary Bar */}
        <div className="bg-slate-100/90 dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums font-bold text-slate-700 dark:text-slate-300">
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 uppercase font-black">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span>Total Période ({activePeriodSummary ? activePeriodSummary.labelFr : `Exercice ${synthesis.fiscalYear}`})</span>
          </div>
          <div className="flex items-center gap-4 flex-wrap">
            <div>Budget: <span className="text-slate-800 dark:text-slate-100 font-black">{formatCurrency(displayedTotalAllocated)}</span></div>
            <div>Coûts Réels: <span className="text-slate-900 dark:text-slate-100 font-black">{formatCurrency(displayedTotalActual)}</span></div>
            <div>Écart: <span className={`font-black ${displayedTotalVariance >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{displayedTotalVariance >= 0 ? '+' : ''}{formatCurrency(displayedTotalVariance)}</span></div>
            <div>Taux: <span className="text-slate-800 dark:text-slate-100 font-black">{displayedTotalAllocated > 0 ? `${displayedTotalBurnRate}%` : '—'}</span></div>
            <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${displayedTotalVariance >= 0 ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800' : 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800'}`}>
              {displayedTotalAllocated === 0 && displayedTotalActual === 0 ? `Plafond ${formatCurrency(0)}` : displayedTotalVariance >= 0 ? 'Solde Positif' : 'Dépassement Période'}
            </span>
          </div>
        </div>
      </div>

      {/* P2-2: Full 12-Month or 4-Quarter Matrix Overview */}
      <GmaoIndustrialDataGrid
        title={
          viewPeriodMode === 'QUARTERLY'
            ? `Matrice d'Exécution Trimestrielle (T1–T4 ${synthesis.fiscalYear})`
            : `Matrice d'Exécution Mensuelle (12 Mois — ${synthesis.fiscalYear})`
        }
        icon={<Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
        excelMapping="periode (A) | plafond (B) | prev (C) | corr (D) | ext (E) | pdr (F) | total (G) | burn (H) | statut (I)"
        bannerColor="indigo"
        columns={monthlyMatrixColumns}
        data={viewPeriodMode === 'QUARTERLY' ? synthesis.quarterlyBreakdown : synthesis.monthlyBreakdown}
        showRowNumber={true}
        headerRight={
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            Périodes {synthesis.fiscalYear}
          </span>
        }
      />

      {/* P2-5: Lightweight Budget Audit Log (Last 5 Modifications) */}
      {Array.isArray(budget.budgetChangeLog) && budget.budgetChangeLog.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-wider">
              <History className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              Journal d&apos;Audit des Allocations Budgétaires (5 dernières modifications)
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Dernier auteur: <strong className="text-slate-800 dark:text-slate-200">{budget.updatedBy}</strong>
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {budget.budgetChangeLog.map((entry) => (
              <div key={entry.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-300">
                    {entry.updatedBy}
                  </span>
                  <span className="text-slate-700 dark:text-slate-300 font-medium">{entry.summary}</span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                  {new Date(entry.timestamp).toLocaleString('fr-FR')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export interface FinanceLaborSubcontractingSubTabProps {
  synthesis: FinancialSynthesis;
  budget: FiscalBudgetConfig;
  sortiesExterne: FinanceExternalServiceRow[];
  formatCurrency: (val: number) => string;
  symbol: string;
  onOpenMachineCard: (machineCode: string) => void;
}

export function FinanceLaborSubcontractingSubTab({
  synthesis,
  budget,
  sortiesExterne,
  formatCurrency,
  symbol,
  onOpenMachineCard,
}: FinanceLaborSubcontractingSubTabProps): ReactNode {
  const technicianLaborColumns: GmaoColumn<FinanceTechnicianLaborRow>[] = [
    {
      key: 'name',
      label: 'Technicien Référent',
      colLetter: 'A',
      icon: User,
      render: (t: FinanceTechnicianLaborRow) => (
        <span className="font-bold text-slate-900 dark:text-slate-100">{t.name}</span>
      ),
    },
    {
      key: 'interventionsCount',
      label: 'Interventions',
      colLetter: 'B',
      icon: Wrench,
      align: 'center',
      render: (t: FinanceTechnicianLaborRow) => (
        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">{t.interventionsCount}</span>
      ),
    },
    {
      key: 'hours',
      label: 'Heures Validées',
      colLetter: 'C',
      icon: Clock,
      align: 'right',
      render: (t: FinanceTechnicianLaborRow) => (
        <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">{t.hours} h</span>
      ),
    },
    {
      key: 'costMAD',
      label: `Coût Main d'Œuvre (${symbol})`,
      colLetter: 'D',
      icon: Receipt,
      align: 'right',
      render: (t: FinanceTechnicianLaborRow) => (
        <span className="font-mono tabular-nums font-bold text-emerald-800 dark:text-emerald-400">
          {formatCurrency(t.costMAD)}
        </span>
      ),
    },
  ];

  const externalServicesColumns: GmaoColumn<FinanceExternalServiceRow>[] = [
    {
      key: 'organe',
      label: 'Organe / Machine',
      colLetter: 'A',
      icon: Cpu,
      render: (se: FinanceExternalServiceRow) => {
        const organeLabel =
          se.designation_moteur || se.designation || se.nom || se.code_moteur_reel || 'Moteur / Organe';
        const machineLabel = String(se.id_machine || se.machine_cible || se.code_machine || 'Machine');
        return (
          <div>
            <div className="font-bold text-slate-900 dark:text-slate-100">{String(organeLabel)}</div>
            <button
              type="button"
              onClick={() => onOpenMachineCard(machineLabel)}
              className="text-[10px] text-emerald-700 dark:text-emerald-400 hover:underline font-mono cursor-pointer"
            >
              {machineLabel}
            </button>
          </div>
        );
      },
    },
    {
      key: 'prestataire',
      label: 'Prestataire Externe',
      colLetter: 'B',
      icon: Building2,
      render: (se: FinanceExternalServiceRow) => (
        <span className="text-slate-700 dark:text-slate-300 font-medium">
          {String(se.fournisseur_externe || se.fournisseur || se.prestataire || se.atelier || 'Atelier Externe')}
        </span>
      ),
    },
    {
      key: 'statut',
      label: 'Statut du Dossier',
      colLetter: 'C',
      icon: CheckCircle2,
      align: 'center',
      render: (se: FinanceExternalServiceRow) => (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
          {String(se.etat || se.statut || 'En cours')}
        </span>
      ),
    },
    {
      key: 'cout',
      label: `Coût Engagé (${symbol})`,
      colLetter: 'D',
      icon: Coins,
      align: 'right',
      render: (se: FinanceExternalServiceRow) => {
        const cost = Number(
          se.cout_reel ?? se.cout_bobinage ?? se.prix_reparation ?? se.cout_estime ?? se.cout ?? 0
        );
        return (
          <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
            {formatCurrency(cost)}
          </span>
        );
      },
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Internal Labor by Tech */}
      <GmaoIndustrialDataGrid
        title={`Répartition Main d'Œuvre Interne (${synthesis.fiscalYear})`}
        icon={<Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
        excelMapping="technicien (A) | interventions (B) | heures (C) | cout_mo (D)"
        bannerColor="indigo"
        columns={technicianLaborColumns}
        data={synthesis.technicianLaborBreakdown}
        showRowNumber={true}
        headerRight={
          <span className="rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-mono tabular-nums font-bold text-indigo-800 dark:text-indigo-300 shadow-2xs">
            {synthesis.internalLaborHours}h au total · {formatCurrency(budget.technicianHourlyRate)}/h
          </span>
        }
        emptyMessage={`Aucune heure d'intervention enregistrée sur l'exercice ${synthesis.fiscalYear}.`}
      />

      {/* External Services & Bobinage Ledger (Filtered to Active Fiscal Year) */}
      <GmaoIndustrialDataGrid
        title={`Sous-traitance & Bobinage Moteurs (${synthesis.fiscalYear})`}
        icon={<Wrench className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
        excelMapping="organe (A) | prestataire (B) | statut (C) | cout (D)"
        bannerColor="amber"
        columns={externalServicesColumns}
        data={sortiesExterne}
        showRowNumber={true}
        headerRight={
          <span className="rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-mono tabular-nums font-bold text-amber-900 dark:text-amber-300 shadow-2xs">
            {sortiesExterne.length} dossier(s) · {formatCurrency(synthesis.spendExternal)}
          </span>
        }
        emptyMessage={`Aucun dossier de sortie externe validé sur l'exercice ${synthesis.fiscalYear}.`}
      />
    </div>
  );
}

export interface FinanceDowntimeRoiSubTabProps {
  synthesis: FinancialSynthesis;
  budget: FiscalBudgetConfig;
  displayedZoneBreakdown: ZoneCostSummary[];
  zoneScopeMode: 'ANNUAL' | 'CURRENT_PERIOD';
  setZoneScopeMode: (mode: 'ANNUAL' | 'CURRENT_PERIOD') => void;
  selectedMonthIdx: number;
  setSelectedMonthIdx: (idx: number) => void;
  formatCurrency: (val: number) => string;
  symbol: string;
  onOpenMachineCard: (machineCode: string) => void;
}

export function FinanceDowntimeRoiSubTab({
  synthesis,
  budget,
  displayedZoneBreakdown,
  zoneScopeMode,
  setZoneScopeMode,
  selectedMonthIdx,
  setSelectedMonthIdx,
  formatCurrency,
  symbol,
  onOpenMachineCard,
}: FinanceDowntimeRoiSubTabProps): ReactNode {
  const zoneBreakdownColumns: GmaoColumn<ZoneCostSummary>[] = [
    {
      key: 'zone',
      label: 'Zone / Atelier',
      colLetter: 'A',
      icon: MapPin,
      render: (z: ZoneCostSummary) => (
        <span className="font-bold text-slate-900 dark:text-slate-100">{z.zone}</span>
      ),
    },
    {
      key: 'machinesCount',
      label: 'Machines Actives',
      colLetter: 'B',
      icon: Cpu,
      align: 'center',
      render: (z: ZoneCostSummary) => (
        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">{z.machinesCount}</span>
      ),
    },
    {
      key: 'preventiveCost',
      label: 'Coût Préventif',
      colLetter: 'C',
      icon: Clock,
      align: 'right',
      render: (z: ZoneCostSummary) => (
        <span className="font-mono tabular-nums text-indigo-700 dark:text-indigo-400 font-medium">
          {formatCurrency(z.preventiveCost)}
        </span>
      ),
    },
    {
      key: 'correctiveCost',
      label: 'Coût Correctif',
      colLetter: 'D',
      icon: Wrench,
      align: 'right',
      render: (z: ZoneCostSummary) => (
        <span className="font-mono tabular-nums text-amber-800 dark:text-amber-400 font-medium">
          {formatCurrency(z.correctiveCost)}
        </span>
      ),
    },
    {
      key: 'externalCost',
      label: 'Sous-traitance',
      colLetter: 'E',
      icon: ExternalLink,
      align: 'right',
      render: (z: ZoneCostSummary) => (
        <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 font-medium">
          {formatCurrency(z.externalCost)}
        </span>
      ),
    },
    {
      key: 'totalCost',
      label: `Total Zone (${symbol})`,
      colLetter: 'F',
      icon: Receipt,
      align: 'right',
      render: (z: ZoneCostSummary) => (
        <span className="font-mono tabular-nums font-black text-slate-900 dark:text-slate-100">
          {formatCurrency(z.totalCost)}
        </span>
      ),
    },
  ];

  const paretoMachinesColumns: GmaoColumn<MachineTCOCalculation>[] = [
    {
      key: 'code',
      label: 'Code Machine',
      colLetter: 'A',
      icon: Cpu,
      render: (m: MachineTCOCalculation) => (
        <button
          type="button"
          onClick={() => onOpenMachineCard(m.code)}
          className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-emerald-800 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 inline-flex items-center gap-1 cursor-pointer font-mono font-bold"
        >
          <span>{m.code}</span>
          <ExternalLink className="w-3 h-3" />
        </button>
      ),
    },
    {
      key: 'name',
      label: 'Désignation',
      colLetter: 'B',
      icon: FileText,
      render: (m: MachineTCOCalculation) => (
        <span className="font-medium text-slate-800 dark:text-slate-200">{m.name}</span>
      ),
    },
    {
      key: 'coutMaintenanceCumule',
      label: 'Coût Maint. Cumulé',
      colLetter: 'C',
      icon: Receipt,
      align: 'right',
      render: (m: MachineTCOCalculation) => (
        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
          {formatCurrency(m.coutMaintenanceCumule)}
        </span>
      ),
    },
    {
      key: 'valeurANeuf',
      label: 'Valeur à Neuf',
      colLetter: 'D',
      icon: Coins,
      align: 'right',
      render: (m: MachineTCOCalculation) => (
        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
          {m.valeurANeuf !== null ? formatCurrency(m.valeurANeuf) : 'Non évalué'}
        </span>
      ),
    },
    {
      key: 'berIndexPercent',
      label: 'Indice BER',
      colLetter: 'E',
      icon: AlertTriangle,
      align: 'right',
      render: (m: MachineTCOCalculation) => (
        <span className="font-mono tabular-nums font-black text-slate-900 dark:text-slate-100">
          {m.berIndexPercent !== null ? `${m.berIndexPercent}%` : 'Non évalué'}
        </span>
      ),
    },
    {
      key: 'berStatus',
      label: 'Recommandation Stratégique',
      colLetter: 'F',
      icon: ShieldAlert,
      align: 'center',
      render: (m: MachineTCOCalculation) => (
        <span
          className={`rounded-md px-2.5 py-0.5 text-[10px] font-black ${
            m.berStatus === 'REPLACE_RECOMMENDED'
              ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300'
              : m.berStatus === 'ATTENTION'
                ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                : m.berStatus === 'NON_EVALUE'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          {m.berStatus === 'REPLACE_RECOMMENDED'
            ? 'Investissement Remplacement Requis'
            : m.berStatus === 'ATTENTION'
              ? 'Renforcer Maintenance Préventive'
              : m.berStatus === 'NON_EVALUE'
                ? 'Renseigner Valeur à Neuf sur Fiche Machine'
                : 'Maintien Opérationnel Rentable'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
        <div className="max-w-3xl">
          <h2 className="text-base font-black text-slate-900 dark:text-slate-100">
            Pertes d&apos;Arrêt Confirmées &amp; Coûts par Zone ({synthesis.fiscalYear})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Seuls les Bons de Travail (BT) comportant une durée d&apos;arrêt déclarée et validée sont comptabilisés au taux de{' '}
            <span className="font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
              {formatCurrency(budget.productionDowntimeCostPerHour)}
            </span>{' '}
            par heure.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Heures d&apos;Arrêt Validées</span>
            <div className="text-2xl font-black text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1">
              {synthesis.totalDowntimeHours} h
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Sur les BT avec arrêt confirmé ({synthesis.fiscalYear})</span>
          </div>

          <div className="rounded-xl border border-rose-100 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/30 p-4">
            <span className="text-xs font-bold text-rose-800 dark:text-rose-300">Impact Financier des Arrêts</span>
            <div className="text-2xl font-black text-rose-700 dark:text-rose-400 font-mono tabular-nums mt-1">
              {formatCurrency(synthesis.totalDowntimeLossMAD)}
            </div>
            <span className="text-[11px] text-rose-600 dark:text-rose-400/80">Pertes directes de disponibilité</span>
          </div>

          <div className="rounded-xl border border-emerald-100 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/30 p-4">
            <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">Coût Maintenance Direct ({synthesis.fiscalYear})</span>
            <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 font-mono tabular-nums mt-1">
              {formatCurrency(synthesis.spendPreventive + synthesis.spendCorrective + synthesis.spendExternal)}
            </div>
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400/80">Préventif + Correctif + Sous-traitance</span>
          </div>
        </div>
      </div>

      {/* P2-4: Zone Cost Breakdown Table (Annual vs Current Selected Period) */}
      <GmaoIndustrialDataGrid
        title="Répartition des Coûts de Maintenance par Zone / Atelier"
        icon={<MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
        excelMapping="zone (A) | machines (B) | prev (C) | corr (D) | ext (E) | total (F)"
        bannerColor="emerald"
        columns={zoneBreakdownColumns}
        data={displayedZoneBreakdown}
        showRowNumber={true}
        headerRight={
          <div className="flex items-center gap-2 flex-wrap">
            <div
              role="group"
              aria-label="Portée des coûts par zone"
              className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 text-xs"
            >
              <button
                type="button"
                aria-pressed={zoneScopeMode === 'ANNUAL'}
                onClick={() => setZoneScopeMode('ANNUAL')}
                className={`rounded-lg px-2.5 py-1 font-extrabold transition cursor-pointer ${
                  zoneScopeMode === 'ANNUAL'
                    ? 'bg-slate-900 dark:bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Exercice {synthesis.fiscalYear}
              </button>
              <button
                type="button"
                aria-pressed={zoneScopeMode === 'CURRENT_PERIOD'}
                onClick={() => setZoneScopeMode('CURRENT_PERIOD')}
                className={`rounded-lg px-2.5 py-1 font-extrabold transition cursor-pointer ${
                  zoneScopeMode === 'CURRENT_PERIOD'
                    ? 'bg-slate-900 dark:bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Mois (M{String(selectedMonthIdx).padStart(2, '0')})
              </button>
            </div>
            {zoneScopeMode === 'CURRENT_PERIOD' && (
              <select
                value={selectedMonthIdx}
                aria-label="Mois pour la répartition par zone"
                onChange={(e) => setSelectedMonthIdx(Number(e.target.value) || 1)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-900 dark:text-slate-100"
              >
                {synthesis.monthlyBreakdown.map((m) => (
                  <option key={m.periodCode} value={m.periodIndex}>
                    {m.periodCode} — {m.labelFr}
                  </option>
                ))}
              </select>
            )}
          </div>
        }
        emptyMessage="Aucune zone active enregistrée."
      />

      {/* Pareto of Most Expensive Machines */}
      <GmaoIndustrialDataGrid
        title="Classement Pareto des Machines par Coût de Maintenance Cumulé"
        icon={<AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />}
        excelMapping="code (A) | designation (B) | cout_cumule (C) | valeurANeuf (D) | ber (E) | strategie (F)"
        bannerColor="rose"
        columns={paretoMachinesColumns}
        data={synthesis.machinesTCO.slice(0, 12)}
        showRowNumber={true}
        emptyMessage="Aucune machine évaluée."
      />
    </div>
  );
}

export interface FinanceCurrencyMatrixSubTabProps {
  exchangeRates: HistoricalExchangeRate[];
  symbol: string;
  baseCurrencyCode?: string;
  canManage?: boolean;
  onAddExchangeRate?: (input: {
    sourceCurrency: 'EUR' | 'USD';
    rate: number;
    date?: string;
    note?: string;
  }) => void;
  onDeleteExchangeRate?: (rateId: string) => void;
}

export function FinanceCurrencyMatrixSubTab({
  exchangeRates,
  symbol,
  baseCurrencyCode = 'MAD',
  canManage = false,
  onAddExchangeRate,
  onDeleteExchangeRate,
}: FinanceCurrencyMatrixSubTabProps): ReactNode {
  const [newSourceCurrency, setNewSourceCurrency] = useState<'EUR' | 'USD'>('EUR');
  const [newRateValue, setNewRateValue] = useState<string>(() =>
    String(exchangeRates.find((r) => r.sourceCurrency === 'EUR')?.rate || 10.85)
  );
  const [newRateDate, setNewRateDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [newRateNote, setNewRateNote] = useState<string>('');

  const eurCount = exchangeRates.filter((r) => r.sourceCurrency === 'EUR').length;
  const usdCount = exchangeRates.filter((r) => r.sourceCurrency === 'USD').length;

  const handleSubmitNewRate = () => {
    const parsedRate = Number(newRateValue);
    if (!canManage || !onAddExchangeRate || !Number.isFinite(parsedRate) || parsedRate <= 0) return;
    onAddExchangeRate({
      sourceCurrency: newSourceCurrency,
      rate: parsedRate,
      date: newRateDate,
      note: newRateNote.trim() || `Cours officiel ${newSourceCurrency}/${baseCurrencyCode}`,
    });
    setNewRateNote('');
  };

  const exchangeRatesColumns: GmaoColumn<HistoricalExchangeRate>[] = [
    {
      key: 'date',
      label: "Date d'Enregistrement",
      colLetter: 'A',
      icon: Calendar,
      render: (rate: HistoricalExchangeRate) => (
        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">{rate.date}</span>
      ),
    },
    {
      key: 'paire',
      label: 'Paire de Devises',
      colLetter: 'B',
      icon: Coins,
      render: (rate: HistoricalExchangeRate) => (
        <span className="font-bold text-slate-900 dark:text-slate-100">
          {rate.sourceCurrency} → {rate.targetCurrency}
        </span>
      ),
    },
    {
      key: 'rate',
      label: 'Taux de Conversion',
      colLetter: 'C',
      icon: Activity,
      align: 'right',
      render: (rate: HistoricalExchangeRate) => (
        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">{rate.rate}</span>
      ),
    },
    {
      key: 'note',
      label: 'Source / Note',
      colLetter: 'D',
      icon: FileText,
      render: (rate: HistoricalExchangeRate) => (
        <span className="text-slate-600 dark:text-slate-300">
          {rate.note || 'Taux standard'}
          {rate.updatedBy ? (
            <span className="ml-1.5 text-[10px] text-slate-400 dark:text-slate-500">({rate.updatedBy})</span>
          ) : null}
        </span>
      ),
    },
    ...(canManage && onDeleteExchangeRate
      ? [
          {
            key: 'actions',
            label: 'Action',
            colLetter: 'E',
            align: 'right' as const,
            render: (rate: HistoricalExchangeRate) => {
              const canRemove =
                rate.sourceCurrency === 'EUR' ? eurCount > 1 : usdCount > 1;
              if (!canRemove) {
                return (
                  <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">Référence</span>
                );
              }
              return (
                <button
                  type="button"
                  onClick={() => {
                    if (!canManage) return;
                    onDeleteExchangeRate(rate.id);
                  }}
                  title="Supprimer cette entrée historique"
                  aria-label={`Supprimer le taux ${rate.sourceCurrency}/${rate.targetCurrency} du ${rate.date}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-2 py-1 text-[10px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Supprimer</span>
                </button>
              );
            },
          },
        ]
      : []),
  ];

  const baseLabel =
    baseCurrencyCode === 'EUR'
      ? 'EUR — Euro Européen'
      : baseCurrencyCode === 'USD'
      ? 'USD — Dollar Américain'
      : 'MAD — Dirham Marocain';

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-[0_10px_28px_-6px_rgba(0,0,0,0.08)]">
        <div className="h-1 w-full bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500" />
        <div className="p-6 space-y-4">
          <div>
            <h2 className="text-base font-black text-slate-900 dark:text-slate-100">
              Matrice des Taux de Change &amp; Paramètres de Valorisation
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Configuration des cours de devises (Bank Al-Maghrib / Factures fournisseurs) synchronisés avec la conversion globale et audités.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-1">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Devise de Référence Usine</span>
              <div className="text-lg font-black text-slate-900 dark:text-slate-100">{baseLabel}</div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Symbole d&apos;affichage actif : {symbol}</p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-1">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Taux EUR / {baseCurrencyCode} Actif</span>
              <div className="text-lg font-black text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                1 EUR = {exchangeRates.find((r) => r.sourceCurrency === 'EUR')?.rate || 10.85} {baseCurrencyCode}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Synchronisé avec le simulateur et la devise globale</p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-1">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Taux USD / {baseCurrencyCode} Actif</span>
              <div className="text-lg font-black text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                1 USD = {exchangeRates.find((r) => r.sourceCurrency === 'USD')?.rate || 9.95} {baseCurrencyCode}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Synchronisé avec le simulateur et la devise globale</p>
            </div>
          </div>

          {/* Interactive Exchange Rate Update Form (Guarded by canManage) */}
          {canManage && onAddExchangeRate && (
            <div
              data-testid="finance-exchange-rate-form"
              className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/30 p-4 space-y-3"
            >
              <div className="text-xs font-black uppercase tracking-wider text-emerald-950 dark:text-emerald-200">
                Enregistrer un Nouveau Cours de Change
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Devise</label>
                  <select
                    aria-label="Devise source du taux"
                    value={newSourceCurrency}
                    onChange={(e) => {
                      const nextCurr = e.target.value as 'EUR' | 'USD';
                      setNewSourceCurrency(nextCurr);
                      const latest = exchangeRates.find((r) => r.sourceCurrency === nextCurr);
                      if (latest) setNewRateValue(String(latest.rate));
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                  >
                    <option value="EUR">EUR → {baseCurrencyCode}</option>
                    <option value="USD">USD → {baseCurrencyCode}</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Taux (1 {newSourceCurrency})
                  </label>
                  <input
                    type="number"
                    min="0.0001"
                    step="0.001"
                    value={newRateValue}
                    onChange={(e) => setNewRateValue(e.target.value)}
                    aria-label="Nouveau taux de change"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Date</label>
                  <input
                    type="date"
                    aria-label="Date du taux de change"
                    value={newRateDate}
                    onChange={(e) => setNewRateDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Source / Note</label>
                  <input
                    type="text"
                    aria-label="Source ou note du taux de change"
                    value={newRateNote}
                    onChange={(e) => setNewRateNote(e.target.value)}
                    placeholder="Ex: Bank Al-Maghrib / Facture..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                  />
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="button"
                    data-testid="finance-save-exchange-rate-btn"
                    onClick={handleSubmitNewRate}
                    disabled={!Number.isFinite(Number(newRateValue)) || Number(newRateValue) <= 0}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 px-3 py-2 text-xs font-black text-white shadow-xs transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Enregistrer</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Historical Rates Ledger */}
          <div className="mt-4 space-y-2">
            <GmaoIndustrialDataGrid
              title="Historique des Taux de Change Enregistrés"
              icon={<Coins className="w-4 h-4 text-purple-600 dark:text-purple-400" />}
              excelMapping="date (A) | paire (B) | taux (C) | note (D)"
              bannerColor="purple"
              columns={exchangeRatesColumns}
              data={exchangeRates}
              showRowNumber={true}
              emptyMessage="Aucun taux de change enregistré."
            />
          </div>
        </div>
      </div>
    </div>
  );
}
