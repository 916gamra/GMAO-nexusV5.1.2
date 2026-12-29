/**
 * @file LotoBlastRadiusGraphCard.tsx
 * @module presentation/pages/corrective/components/LotoBlastRadiusGraphCard
 * @description
 * IEC 81346 Causal Dependency DAG Panel inside AnalyseCorrectiveTab.
 * Combines:
 * - Pre-isolation LOTO Blast Radius simulator (AssetDependencyGraphEngine.computeLotoBlastRadius)
 * - Multi-machine simultaneous failure Root Cause LCA inference (inferCommonRootCause)
 * - Fleet Weibull Reliability summary for assets with >= 3 closed failures.
 */

import { useMemo, useState, useEffect } from 'react';
import {
  AlertTriangle,
  GitBranch,
  Lock,
  Network,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  analyzeFleetWeibull,
  buildPlantDependencyGraph,
  previewLotoIsolation,
  type GmaoRawRecord,
} from '../../../../application/services/apm/ApmIntelligenceAdapter';

export interface LotoBlastRadiusGraphCardProps {
  machines: readonly GmaoRawRecord[];
  interventions: readonly GmaoRawRecord[];
}

function formatWeibullRegimeLabel(regime: string | undefined): string {
  if (regime === 'WEAR_OUT') return 'Usure (PM conseillé)';
  if (regime === 'INFANT_MORTALITY') return 'Mortalité infantile';
  return 'Aléatoire';
}

export default function LotoBlastRadiusGraphCard({
  machines,
  interventions,
}: Readonly<LotoBlastRadiusGraphCardProps>) {
  const graphSnapshot = useMemo(
    () => buildPlantDependencyGraph(machines, interventions),
    [machines, interventions]
  );

  const fleetWeibull = useMemo(
    () => analyzeFleetWeibull(machines, interventions).filter((p) => p.sufficientData && p.analysis),
    [machines, interventions]
  );

  const [selectedFeeder, setSelectedFeeder] = useState<string>(
    () => graphSnapshot.providerTags[0] ?? ''
  );
  const [selectedFailingTags, setSelectedFailingTags] = useState<string[]>(() =>
    graphSnapshot.currentlyFailingTags.length >= 2
      ? [...graphSnapshot.currentlyFailingTags]
      : graphSnapshot.allNodeTags.filter((tag) => !graphSnapshot.providerTags.includes(tag)).slice(0, 2)
  );

  useEffect(() => {
    if (
      graphSnapshot.providerTags.length > 0 &&
      !graphSnapshot.providerTags.includes(selectedFeeder)
    ) {
      setSelectedFeeder(graphSnapshot.providerTags[0] ?? '');
    }
  }, [graphSnapshot.providerTags, selectedFeeder]);

  const blastReport = useMemo(() => {
    if (!selectedFeeder) return null;
    return previewLotoIsolation(graphSnapshot, selectedFeeder);
  }, [graphSnapshot, selectedFeeder]);

  const inferredRootCause = useMemo(() => {
    if (selectedFailingTags.length < 2) return null;
    return graphSnapshot.engine.inferCommonRootCause(selectedFailingTags);
  }, [graphSnapshot.engine, selectedFailingTags]);

  const toggleFailingAsset = (tag: string) => {
    setSelectedFailingTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const consumerNodes = useMemo(
    () =>
      graphSnapshot.allNodeTags.filter(
        (tag) => graphSnapshot.edges.some((e) => e.consumerTag === tag)
      ),
    [graphSnapshot]
  );

  return (
    <section
      data-testid="loto-blast-radius-graph-card"
      aria-label="Graphe causal IEC 81346, impact LOTO et fiabilité Weibull"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="nexus-icon-box w-10 h-10 rounded-xl flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
            <Network className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-slate-100">
              Graphe Causal IEC 81346 · Impact LOTO &amp; Cause Racine Commune
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Topologie DAG sans cycle ({graphSnapshot.allNodeTags.length} nœud(s) · {graphSnapshot.edges.length} liaison(s) utilités / lignes) pour simuler l&apos;impact d&apos;une consignation LOTO et corréler les pannes simultanées.
            </p>
          </div>
        </div>
      </div>

      {graphSnapshot.edges.length === 0 ? (
        <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-xs text-slate-600 dark:text-slate-400">
          Aucune liaison amont/aval détectée dans le parc actuel. Associez des équipements de classe{' '}
          <span className="font-mono font-bold">SYSTEM_GENERAL</span> (compresseur, TGBT, groupe froid) ou définissez des lignes parentes (<span className="font-mono font-bold">parent_id</span>) dans le Parc Machines pour activer le calcul de Blast Radius LOTO.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Panel A: Pre-Isolation LOTO Blast Radius */}
          <div className="space-y-3 p-4 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-slate-100">
              <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <span>Simulation d&apos;Impact LOTO (avant passage CONSIGNÉ)</span>
            </div>

            <div>
              <label
                htmlFor="loto-feeder-select"
                className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
              >
                Source / Utility Feeder à consigner
              </label>
              <select
                id="loto-feeder-select"
                value={selectedFeeder}
                onChange={(e) => setSelectedFeeder(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
              >
                {graphSnapshot.providerTags.map((tag) => {
                  const meta = graphSnapshot.nodeLabels[tag];
                  return (
                    <option key={tag} value={tag}>
                      {tag} — {meta?.name ?? tag} ({meta?.zone ?? 'Usine'})
                    </option>
                  );
                })}
              </select>
            </div>

            {blastReport && (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Impact direct</div>
                    <div className="text-xl font-black font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {blastReport.directlyImpacted.length}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Rayon total (transitif)</div>
                    <div
                      data-testid="loto-blast-total"
                      className="text-xl font-black font-mono tabular-nums text-rose-600 dark:text-rose-400"
                    >
                      {blastReport.totalImpactedCount} actif(s)
                    </div>
                  </div>
                </div>

                <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1.5">
                  <div className="font-bold text-slate-800 dark:text-slate-200">
                    Équipements mis hors service par la consignation de {blastReport.isolatedTag} :
                  </div>
                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800 bg-white dark:bg-slate-900 rounded-lg border border-slate-200/80 dark:border-slate-800 px-3">
                    {blastReport.transitivelyImpacted.map((tag) => {
                      const meta = graphSnapshot.nodeLabels[tag];
                      const isDirect = blastReport.directlyImpacted.includes(tag);
                      return (
                        <div key={tag} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                            {tag}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 truncate flex-1">
                            {meta?.name ?? tag}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                            {isDirect ? 'Direct' : 'Cascade'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Panel B: Simultaneous Failure Root Cause LCA */}
          <div className="space-y-3 p-4 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-slate-100">
              <GitBranch className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Corrélation Multi-Pannes · Cause Racine Commune (LCA)</span>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Sélectionnez 2 équipements ou plus en défaut simultané pour identifier automatiquement le nœud amont commun le plus proche :
            </p>

            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
              {consumerNodes.slice(0, 18).map((tag) => {
                const isSelected = selectedFailingTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleFailingAsset(tag)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition cursor-pointer border ${
                      isSelected
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-sky-400'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>

            <div
              data-testid="loto-inferred-root-cause"
              className={`p-3.5 rounded-xl border text-xs ${
                inferredRootCause
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              {selectedFailingTags.length < 2 ? (
                <span>Sélectionnez au moins 2 machines en panne simultanée pour lancer l&apos;inférence causale.</span>
              ) : inferredRootCause ? (
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-black">
                      Cause racine amont probable :{' '}
                      <span className="font-mono">{inferredRootCause}</span>
                    </div>
                    <div className="text-[11px] mt-0.5 opacity-90">
                      {graphSnapshot.nodeLabels[inferredRootCause]?.name ?? inferredRootCause} explique simultanément les {selectedFailingTags.length} équipements sélectionnés ({selectedFailingTags.join(', ')}).
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>Aucun fournisseur utilitaire commun trouvé dans le graphe pour cette combinaison.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fleet Weibull Wear-Out Strip (if any machines have >= 3 closed breakdowns) */}
      {fleetWeibull.length > 0 && (
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-slate-100">
            <TrendingUp className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>Synthèse Weibull du parc ({fleetWeibull.length} machine(s) avec ≥ 3 pannes clôturées)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th scope="col" className="py-1.5 pr-3 text-left font-bold">Machine</th>
                  <th scope="col" className="py-1.5 px-3 text-right font-bold">β (Forme)</th>
                  <th scope="col" className="py-1.5 px-3 text-right font-bold">η (Heures)</th>
                  <th scope="col" className="py-1.5 px-3 text-right font-bold">R²</th>
                  <th scope="col" className="py-1.5 px-3 text-left font-bold">Régime</th>
                  <th scope="col" className="py-1.5 pl-3 text-right font-bold">Risque +500h</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {fleetWeibull.slice(0, 6).map((item) => (
                  <tr key={item.machineCode}>
                    <td className="py-1.5 pr-3 font-mono font-bold text-slate-900 dark:text-slate-100">
                      {item.machineCode} · <span className="font-sans font-medium text-slate-600 dark:text-slate-400">{item.machineName}</span>
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {item.analysis?.beta.toFixed(2)}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {Math.round(item.analysis?.eta ?? 0).toLocaleString()} h
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {((item.analysis?.rSquared ?? 0) * 100).toFixed(0)}%
                    </td>
                    <td className="py-1.5 px-3 font-semibold text-slate-700 dark:text-slate-300">
                      {formatWeibullRegimeLabel(item.analysis?.regime)}
                    </td>
                    <td className="py-1.5 pl-3 text-right font-mono tabular-nums font-bold text-sky-700 dark:text-sky-400">
                      {item.nextHorizonFailureProb !== null
                        ? `${(item.nextHorizonFailureProb * 100).toFixed(1)}%`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
