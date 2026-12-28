import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Building2,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Search,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import type { ISupplierContract } from '../../../../types/complianceGovernance';
import type { IReplenishmentOrder } from '../../../../types/replenishment';
import type { SortieExterneItem } from '../../../../types/store';
import {
  computeVendorScorecard,
  type VendorGrade,
  type VendorRiskFlag,
} from '../../../../domain/compliance/vendorScorecardService';
import { computeVendorTopsisRanking } from '../../../../application/services/or/ClosedLoopOrAdapter';
import { useCurrency } from '../../../../utils/currencyService';
import { exportTypeBWorkbook } from '../../../../utils/safeExcelExport';

export interface VendorScorecardTabProps {
  replenishmentOrders: IReplenishmentOrder[];
  sortiesExterne: SortieExterneItem[];
  supplierContracts: ISupplierContract[];
  showToast?: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

const GRADE_META: Record<VendorGrade, { label: string; short: string; badgeClass: string }> = {
  A_STRATEGIQUE: {
    label: 'Classe A · Stratégique',
    short: 'A',
    badgeClass:
      'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-200 dark:border-emerald-500/40',
  },
  B_FIABLE: {
    label: 'Classe B · Fiable',
    short: 'B',
    badgeClass:
      'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-500/20 dark:text-blue-200 dark:border-blue-500/40',
  },
  C_A_SURVEILLER: {
    label: 'Classe C · À Surveiller',
    short: 'C',
    badgeClass:
      'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-500/40',
  },
  D_CRITIQUE: {
    label: 'Classe D · Critique',
    short: 'D',
    badgeClass:
      'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-500/20 dark:text-rose-200 dark:border-rose-500/40',
  },
};

const RISK_FLAG_LABELS: Record<VendorRiskFlag, string> = {
  RETARD_RECURRENT: 'Retards Récurrents',
  REPRISE_QUALITE: 'Reprise Qualité (<90j)',
  CONTRAT_EXPIRE: 'Contrat Expiré',
  TAUX_ANNULATION_ELEVE: 'Annulations Élevées',
};

export default function VendorScorecardTab({
  replenishmentOrders,
  sortiesExterne,
  supplierContracts,
  showToast,
}: VendorScorecardTabProps) {
  const { formatCurrency } = useCurrency();
  const [targetLeadDays, setTargetLeadDays] = useState<number>(14);
  const [gradeFilter, setGradeFilter] = useState<'ALL' | VendorGrade>('ALL');
  const [search, setSearch] = useState('');

  const report = useMemo(
    () =>
      computeVendorScorecard({
        replenishmentOrders,
        sortiesExterne,
        supplierContracts,
        targetPoLeadTimeDays: targetLeadDays,
      }),
    [replenishmentOrders, sortiesExterne, supplierContracts, targetLeadDays]
  );

  const topsisRanking = useMemo(
    () => computeVendorTopsisRanking(report.vendors, replenishmentOrders),
    [report.vendors, replenishmentOrders]
  );

  const filteredVendors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return report.vendors.filter((v) => {
      if (gradeFilter !== 'ALL' && v.grade !== gradeFilter) return false;
      if (!q) return true;
      return (
        v.vendorName.toLowerCase().includes(q) ||
        v.categories.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [report.vendors, gradeFilter, search]);

  const handleExportTypeB = async () => {
    if (filteredVendors.length === 0) {
      showToast?.('Aucun fournisseur à exporter.', 'info');
      return;
    }
    const rows = filteredVendors.map((v) => ({
      Fournisseur: v.vendorName,
      Score_Global: v.compositeScore,
      Grade: GRADE_META[v.grade].label,
      Commandes_PO: v.totalPoCount,
      OTIF_Pct: v.otifRatePct !== null ? `${v.otifRatePct}%` : 'N/A',
      Delai_Moyen_PO_Jours: v.avgPoLeadTimeDays !== null ? v.avgPoLeadTimeDays : 'N/A',
      Interventions_Externes: v.totalExternalJobsCount,
      Reprises_Qualite_90j: v.reworkCount,
      Contrats_Actifs: v.activeContractsCount,
      Contrats_Expires: v.expiredContractsCount,
      Depense_Cumulee: v.totalCombinedSpend,
      Alertes_Risque: v.riskFlags.map((f) => RISK_FLAG_LABELS[f]).join(', ') || 'Aucune',
    }));
    try {
      await exportTypeBWorkbook({
        filename: `Scorecard_Fournisseurs_OTIF_${report.referenceDateYmd}.xlsx`,
        screenName: 'Scorecard Fournisseurs OTIF',
        sheets: [{ name: 'Scorecard_Fournisseurs', jsonRows: rows }],
      });
      showToast?.('Export Excel Type B du Scorecard Fournisseurs généré.', 'success');
    } catch {
      showToast?.('Échec de la génération de l’export Excel du Scorecard.', 'error');
    }
  };

  return (
    <div data-testid="vendor-scorecard-tab" className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Award className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Score Moyen Panel
          </div>
          <div
            data-testid="vendor-avg-score"
            className="text-2xl font-black text-slate-900 dark:text-slate-100 mt-1 tabular-nums"
          >
            {report.summary.avgCompositeScore} / 100
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {report.summary.totalVendors} fournisseur(s) évalué(s)
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            OTIF Moyen Commandes
          </div>
          <div
            data-testid="vendor-avg-otif"
            className="text-2xl font-black text-emerald-700 dark:text-emerald-200 mt-1 tabular-nums"
          >
            {report.summary.avgOtifPct !== null ? `${report.summary.avgOtifPct}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Cible délai PO : ≤ {report.targetPoLeadTimeDays} jours
          </div>
        </div>

        <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4" />
            Fournisseurs à Risque
          </div>
          <div
            data-testid="vendor-risk-count"
            className="text-2xl font-black text-rose-700 dark:text-rose-200 mt-1 tabular-nums"
          >
            {report.summary.vendorsWithRiskFlagsCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {report.summary.gradeCCount} Classe C · {report.summary.gradeDCount} Classe D
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            Volume Achats & Sous-Traitance
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {formatCurrency(report.summary.totalCombinedSpend)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            PO PDR + Travaux Externes + Contrats
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un fournisseur / atelier..."
              aria-label="Rechercher un fournisseur"
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 w-60"
            />
          </div>

          <select
            aria-label="Filtrer par grade fournisseur"
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value as 'ALL' | VendorGrade)}
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <option value="ALL">Tous les grades ({report.vendors.length})</option>
            <option value="A_STRATEGIQUE">Classe A ({report.summary.gradeACount})</option>
            <option value="B_FIABLE">Classe B ({report.summary.gradeBCount})</option>
            <option value="C_A_SURVEILLER">Classe C ({report.summary.gradeCCount})</option>
            <option value="D_CRITIQUE">Classe D ({report.summary.gradeDCount})</option>
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            Cible délai PO :
            <input
              type="number"
              min={1}
              max={180}
              value={targetLeadDays}
              onChange={(e) => setTargetLeadDays(Math.max(1, Number(e.target.value) || 14))}
              className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 tabular-nums"
            />
            j
          </label>
        </div>

        <button
          type="button"
          data-export-type="type_b"
          onClick={handleExportTypeB}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 transition-colors"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          Export Scorecard (Type B)
        </button>
      </div>

      {/* Scorecard Table */}
      {filteredVendors.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/60 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          <Building2 className="w-8 h-8 mx-auto mb-2 opacity-40" />
          Aucun historique fournisseur (Commandes PO, Sorties Externes ou Contrats SLA) disponible pour le scorecard.
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/80">
              <tr>
                <th className="py-3 px-4">Fournisseur / Prestataire</th>
                <th className="py-3 px-3 text-center">Score & Grade</th>
                <th className="py-3 px-3 text-right">OTIF Commandes</th>
                <th className="py-3 px-3 text-right">Délai Moy. PO</th>
                <th className="py-3 px-3 text-right">Sous-Traitance & Reprises</th>
                <th className="py-3 px-3 text-right">Dépense Totale</th>
                <th className="py-3 px-4">Alertes Risque</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredVendors.map((v) => {
                const gm = GRADE_META[v.grade];
                return (
                  <tr
                    key={v.vendorKey}
                    data-testid={`vendor-row-${v.vendorKey}`}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {v.vendorName}
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {v.categories.map((cat) => (
                          <span
                            key={cat}
                            className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {cat}
                          </span>
                        ))}
                        {v.activeContractsCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                            {v.activeContractsCount} contrat(s) actif(s)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <div className="inline-flex flex-col items-center gap-1">
                        <span className="text-sm font-black text-slate-900 dark:text-slate-100 tabular-nums">
                          {v.compositeScore}/100
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${gm.badgeClass}`}
                        >
                          {gm.label}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      {v.otifRatePct !== null ? (
                        <div>
                          <span
                            className={`font-bold ${
                              v.otifRatePct >= 85
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : v.otifRatePct >= 70
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {v.otifRatePct}%
                          </span>
                          <div className="text-[10px] text-slate-400">
                            {v.otifMetCount}/{v.otifEligibleCount} PO conformes
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {v.avgPoLeadTimeDays !== null ? `${v.avgPoLeadTimeDays} j` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      {v.totalExternalJobsCount > 0 ? (
                        <div>
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {v.totalExternalJobsCount} job(s)
                          </div>
                          <div
                            className={`text-[10px] ${
                              v.reworkCount > 0
                                ? 'font-bold text-rose-600 dark:text-rose-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {v.reworkCount > 0
                              ? `${v.reworkCount} reprise(s) <90j`
                              : v.avgExternalTurnaroundDays !== null
                                ? `Moy. ${v.avgExternalTurnaroundDays}j`
                                : '0 reprise'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {formatCurrency(v.totalCombinedSpend)}
                    </td>
                    <td className="py-3 px-4">
                      {v.riskFlags.length === 0 ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Nominal
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {v.riskFlags.map((flag) => (
                            <span
                              key={flag}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              {RISK_FLAG_LABELS[flag]}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Closed-Loop TOPSIS Multi-Criteria Vendor Ranking */}
      {topsisRanking.length > 0 && (
        <div
          data-testid="vendor-topsis-panel"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/40">
            <div>
              <h3 className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                Classement Closed-Loop TOPSIS (Prix × Stabilité Délai × OTIF × MTBF Terrain)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Poids industriel : 35% fiabilité MTBF estimée, 20% prix, 15% délai, 15% stabilité, 15% OTIF
              </p>
            </div>
            <span className="rounded-full bg-[#3c8ce0]/10 text-[#3c8ce0] px-2.5 py-0.5 text-[10px] font-bold">
              {topsisRanking.length} classé(s)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-4">Rang</th>
                  <th className="py-2.5 px-3">Fournisseur</th>
                  <th className="py-2.5 px-3 text-right">Indice TOPSIS (C*)</th>
                  <th className="py-2.5 px-4 text-right">Coût Effectif / 1000h</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {topsisRanking.slice(0, 8).map((row) => (
                  <tr key={row.vendorId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-4 font-mono font-black text-[#3c8ce0] tabular-nums">
                      #{row.rank}
                    </td>
                    <td className="py-2 px-3 font-bold text-slate-900 dark:text-slate-100">
                      {row.vendorName}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-slate-800 dark:text-slate-200">
                      {(row.topsisClosenessScore * 100).toFixed(1)}%
                    </td>
                    <td className="py-2 px-4 text-right font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                      {formatCurrency(row.effectiveCostPer1000OperatingHours)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
