import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Boxes,
  CheckCircle2,
  Compass,
  PackageCheck,
  RotateCw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { GmaoKpiCard, GmaoKpiGrid } from '../../../components/common/GmaoKpiCard';
import { useCurrency } from '../../../../utils/currencyService';
import { useWorkspaceProfile } from '../../../../core/workspace/workspaceProfile';
import type {
  AbcClass,
  ErgonomicShelfZone,
  XyzClass,
} from '../../../../domain/warehouse/WarehouseSlottingEngine';
import type {
  EmplacementAlignmentStatus,
  FefoTrackedSkuSummary,
  SmartSlottingRow,
  SmartSlottingSummary,
  StandbyAssetPreservationRow,
  StandbyPreservationSummary,
} from '../../../../application/services/warehouse/SmartWarehouseAdapter';
import { SmartWarehouseAdapter } from '../../../../application/services/warehouse/SmartWarehouseAdapter';

export interface SmartWarehouseSlottingAndPreservationViewProps {
  readonly slottingSummary: SmartSlottingSummary;
  readonly standbySummary: StandbyPreservationSummary;
  readonly fefoCatalog: readonly FefoTrackedSkuSummary[];
  readonly canEditStock: boolean;
  readonly onApplySuggestedBin?: (row: SmartSlottingRow) => void;
  readonly onUpdateSkuWeightKg?: (row: SmartSlottingRow, nextWeightKg: number) => void;
  readonly onRecordPreservationAction?: (
    warehouseItemId: string,
    actionType: 'SHAFT_ROTATION_450' | 'MEGGER_INSULATION_TEST',
    meggerMohm?: number
  ) => void;
}

const ABC_CLASSES: readonly AbcClass[] = ['A', 'B', 'C'];
const XYZ_CLASSES: readonly XyzClass[] = ['X', 'Y', 'Z'];

interface ZoneMetaInfo {
  readonly label: string;
  readonly shortLabel: string;
  readonly ergonomicsNote: string;
  readonly badgeClass: string;
}

const ZONE_META: Readonly<Record<ErgonomicShelfZone, ZoneMetaInfo>> = {
  GOLDEN_WAIST_NEAR_DOOR: {
    label: 'Zone Dorée (Taille / Porte)',
    shortLabel: 'Zone Dorée',
    ergonomicsNote: 'Forte rotation AX/AY/BX • hauteur taille proche accès atelier',
    badgeClass:
      'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800/80',
  },
  FLOOR_HEAVY_PALLET: {
    label: 'Sol / Palette Lourde (≥ 15 kg)',
    shortLabel: 'Sol Lourd',
    ergonomicsNote: 'Sécurité rachis obligatoire • interdit en hauteur',
    badgeClass:
      'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/80',
  },
  MIDDLE_AISLE_STANDARD: {
    label: 'Allée Centrale Standard',
    shortLabel: 'Allée Std',
    ergonomicsNote: 'Rotation modérée • rayonnage intermédiaire',
    badgeClass:
      'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800/80',
  },
  UPPER_OR_DEEP_ARCHIVE: {
    label: 'Rayonnage Haut / Archive',
    shortLabel: 'Archive Haute',
    ergonomicsNote: 'Faible rotation CZ légère • réserve profonde',
    badgeClass:
      'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  },
};

const ALIGNMENT_META: Readonly<
  Record<
    EmplacementAlignmentStatus,
    { readonly label: string; readonly className: string }
  >
> = {
  ALIGNED: {
    label: 'Conforme',
    className:
      'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70',
  },
  CONFLICT: {
    label: 'Conflit ergo.',
    className:
      'text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70',
  },
  UNASSIGNED: {
    label: 'Non assigné',
    className:
      'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70',
  },
  OPTIMIZABLE: {
    label: 'À optimiser',
    className:
      'text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800/70',
  },
};

const CATEGORY_LABEL: Readonly<Record<StandbyAssetPreservationRow['assetCategory'], string>> = {
  ELECTRIC_MOTOR: 'Moteur Électrique',
  CENTRIFUGAL_PUMP: 'Pompe Centrifuge',
  GEARBOX: 'Réducteur Mécanique',
};

function getMatrixCellStyles(code: `${AbcClass}${XyzClass}`, isSelected: boolean): string {
  const base =
    'rounded-xl border p-2.5 text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';
  if (isSelected) {
    return `${base} bg-blue-50 dark:bg-sky-950/70 border-blue-500 dark:border-sky-400 ring-2 ring-blue-500/20`;
  }
  if (code === 'AX' || code === 'AY' || code === 'BX') {
    return `${base} bg-cyan-50/70 dark:bg-cyan-950/30 border-cyan-200/90 dark:border-cyan-800/60 hover:border-cyan-400`;
  }
  if (code === 'CZ') {
    return `${base} bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-slate-400`;
  }
  return `${base} bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-blue-300`;
}

function getRotationStatusText(asset: StandbyAssetPreservationRow): {
  readonly label: string;
  readonly urgent: boolean;
} {
  if (!asset.hasRotationBaseline) {
    return { label: 'Contrôle initial 450° requis', urgent: true };
  }
  if (asset.directive?.requiresShaftTurn125Deg) {
    return {
      label: `Retard +${asset.directive.overdueRotationDays} j`,
      urgent: true,
    };
  }
  return { label: 'Rotation conforme', urgent: false };
}

function getMeggerStatusText(asset: StandbyAssetPreservationRow): {
  readonly label: string;
  readonly urgent: boolean;
} {
  if (asset.assetCategory !== 'ELECTRIC_MOTOR') {
    return { label: 'N/A', urgent: false };
  }
  if (!asset.hasMeggerBaseline) {
    return { label: 'Mesure MΩ initiale requise', urgent: true };
  }
  if (asset.directive?.requiresMeggerTest) {
    return {
      label: `Retard +${asset.directive.overdueMeggerDays} j`,
      urgent: true,
    };
  }
  if (asset.lastMeggerMohm !== null) {
    return { label: `Conforme (${asset.lastMeggerMohm} MΩ)`, urgent: false };
  }
  return { label: 'Isolement conforme', urgent: false };
}

export function SmartWarehouseSlottingAndPreservationView({
  slottingSummary,
  standbySummary,
  fefoCatalog,
  canEditStock,
  onApplySuggestedBin,
  onUpdateSkuWeightKg,
  onRecordPreservationAction,
}: Readonly<SmartWarehouseSlottingAndPreservationViewProps>) {
  const { formatCurrency } = useCurrency();
  const workspaceProfile = useWorkspaceProfile();
  const showFinance = workspaceProfile.moduleVisibility.showFinance;

  const [searchQuery, setSearchQuery] = useState('');
  const [zoneFilter, setZoneFilter] = useState<'ALL' | ErgonomicShelfZone>('ALL');
  const [matrixFilter, setMatrixFilter] = useState<'ALL' | `${AbcClass}${XyzClass}`>('ALL');
  const [misalignedOnly, setMisalignedOnly] = useState(false);

  const [editingWeightSku, setEditingWeightSku] = useState<string | null>(null);
  const [draftWeightVal, setDraftWeightVal] = useState('1');

  const [selectedFefoSku, setSelectedFefoSku] = useState<string>('');
  const [requestedFefoQty, setRequestedFefoQty] = useState<number>(1);
  const [meggerInputs, setMeggerInputs] = useState<Record<string, number>>({});

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return slottingSummary.rows.filter((row) => {
      if (zoneFilter !== 'ALL' && row.recommendedZone !== zoneFilter) return false;
      if (matrixFilter !== 'ALL' && row.matrixCode !== matrixFilter) return false;
      if (misalignedOnly && row.alignmentStatus === 'ALIGNED') return false;
      if (!q) return true;
      return (
        row.skuId.toLowerCase().includes(q) ||
        row.designation.toLowerCase().includes(q) ||
        row.currentEmplacement.toLowerCase().includes(q) ||
        row.suggestedBinCode.toLowerCase().includes(q)
      );
    });
  }, [slottingSummary.rows, searchQuery, zoneFilter, matrixFilter, misalignedOnly]);

  const displayedSlottingRows = useMemo(() => filteredRows.slice(0, 60), [filteredRows]);

  const totalExpiredLotsCount = useMemo(
    () => fefoCatalog.reduce((acc, item) => acc + item.expiredBatchCount, 0),
    [fefoCatalog]
  );

  const activeFefoSummary = useMemo(() => {
    if (fefoCatalog.length === 0) return null;
    return fefoCatalog.find((c) => c.skuCode === selectedFefoSku) ?? fefoCatalog[0];
  }, [fefoCatalog, selectedFefoSku]);

  const activeFefoResult = useMemo(() => {
    if (!activeFefoSummary) return null;
    return SmartWarehouseAdapter.evaluateFefoAllocation({
      summary: activeFefoSummary,
      requestedQty: requestedFefoQty > 0 ? requestedFefoQty : 1,
    });
  }, [activeFefoSummary, requestedFefoQty]);

  const commitWeightEdit = (row: SmartSlottingRow) => {
    const parsed = Number(draftWeightVal);
    if (Number.isFinite(parsed) && parsed > 0 && onUpdateSkuWeightKg) {
      onUpdateSkuWeightKg(row, Number(parsed.toFixed(2)));
    }
    setEditingWeightSku(null);
  };

  return (
    <div className="space-y-4" data-testid="smart-warehouse-view">
      {/* 1. 4-KPI Strip matching GmaoKpiGrid standard */}
      <GmaoKpiGrid columns={4}>
        <GmaoKpiCard
          id="smart-kpi-total-skus"
          title="Articles Analysés (ABC-XYZ)"
          value={slottingSummary.totalSkus}
          unit="SKU"
          icon={Boxes}
          color="blue"
          isActive={zoneFilter === 'ALL' && matrixFilter === 'ALL'}
          onClick={() => {
            setZoneFilter('ALL');
            setMatrixFilter('ALL');
          }}
          badgeText={
            slottingSummary.conflictOrUnassignedCount > 0
              ? `${slottingSummary.conflictOrUnassignedCount} conflits • ${slottingSummary.optimizableCount} à opt.`
              : slottingSummary.optimizableCount > 0
                ? `${slottingSummary.optimizableCount} à optimiser`
                : '100% aligné'
          }
          footerLabel="Sorties 12 mois :"
          footerValue={`${slottingSummary.total12mPicks} prélèv.`}
        />

        <GmaoKpiCard
          id="smart-kpi-golden-zone"
          title="Zone Dorée (AX / AY / BX)"
          value={`${slottingSummary.goldenZonePickSharePct}%`}
          unit="des sorties"
          icon={Compass}
          color="cyan"
          isActive={zoneFilter === 'GOLDEN_WAIST_NEAR_DOOR'}
          onClick={() =>
            setZoneFilter((prev) =>
              prev === 'GOLDEN_WAIST_NEAR_DOOR' ? 'ALL' : 'GOLDEN_WAIST_NEAR_DOOR'
            )
          }
          badgeText={`${slottingSummary.zoneCounts.GOLDEN_WAIST_NEAR_DOOR} réf. prioritaires`}
          progressBarPercent={slottingSummary.goldenZonePickSharePct}
          footerLabel="Ergonomie :"
          footerValue="Hauteur taille / Porte"
        />

        <GmaoKpiCard
          id="smart-kpi-heavy-alerts"
          title="Charges Lourdes (≥ 15 kg)"
          value={slottingSummary.heavyErgonomicAlertsCount}
          unit="alertes sol"
          icon={Scale}
          color={slottingSummary.heavyErgonomicAlertsCount > 0 ? 'amber' : 'emerald'}
          isActive={zoneFilter === 'FLOOR_HEAVY_PALLET'}
          onClick={() =>
            setZoneFilter((prev) =>
              prev === 'FLOOR_HEAVY_PALLET' ? 'ALL' : 'FLOOR_HEAVY_PALLET'
            )
          }
          badgeText={`${slottingSummary.heavyItemsCount} réf. ≥ 15 kg`}
          footerLabel="Règle sécurité :"
          footerValue="Palette niveau sol"
        />

        <GmaoKpiCard
          id="smart-kpi-preservation-fefo"
          title="Préservation & Lots FEFO"
          value={standbySummary.directivesCount + totalExpiredLotsCount}
          unit="actions"
          icon={ShieldCheck}
          color={
            standbySummary.directivesCount + totalExpiredLotsCount > 0 ? 'indigo' : 'emerald'
          }
          badgeText={`${standbySummary.directivesCount} dues • ${totalExpiredLotsCount} expirés`}
          footerLabel="Parc réserve conforme :"
          footerValue={`${standbySummary.compliantCount}/${standbySummary.assets.length}`}
        />
      </GmaoKpiGrid>

      {/* 2. ABC-XYZ 3x3 Matrix & Ergonomic Slotting Table */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xs overflow-hidden">
        <div className="p-4 md:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="nexus-icon-box w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-cyan-600 dark:text-cyan-400">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm md:text-base font-black text-slate-900 dark:text-slate-100 tracking-tight">
                Slotting Ergonomique &amp; Matrice ABC-XYZ
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Classification Pareto valeur/fréquence 12 mois + contrainte ergonomique sol lourd (&ge; 15 kg)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial min-w-[210px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrer SKU, désignation, rack..."
                aria-label="Filtrer la table slotting"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>

            <button
              type="button"
              onClick={() => setMisalignedOnly((prev) => !prev)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                misalignedOnly
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              Désalignés uniquement
            </button>
          </div>
        </div>

        {/* 3x3 ABC-XYZ Heatmap + Zone Filter Strip */}
        <div className="p-4 md:p-5 grid grid-cols-1 xl:grid-cols-12 gap-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30">
          <div className="xl:col-span-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Matrice ABC (Valeur) × XYZ (Stabilité CV)
              </span>
              {matrixFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setMatrixFilter('ALL')}
                  className="text-[11px] font-bold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Réinitialiser ({matrixFilter})
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {ABC_CLASSES.flatMap((abc) =>
                XYZ_CLASSES.map((xyz) => {
                  const code: `${AbcClass}${XyzClass}` = `${abc}${xyz}`;
                  const count = slottingSummary.matrixCounts[code];
                  const selected = matrixFilter === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setMatrixFilter(selected ? 'ALL' : code)}
                      className={getMatrixCellStyles(code, selected)}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-black font-mono text-slate-800 dark:text-slate-100">
                          {code}
                        </span>
                        <span className="text-sm font-black font-mono tabular-nums text-blue-700 dark:text-sky-300">
                          {count}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {abc === 'A' ? '80% val.' : abc === 'B' ? '15% val.' : '5% val.'} •{' '}
                        {xyz === 'X' ? 'Régulier' : xyz === 'Y' ? 'Variable' : 'Erratique'}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="xl:col-span-7 flex flex-col justify-between gap-3">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-2">
                Répartition par Zone Ergonomique Cible
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(Object.keys(ZONE_META) as ErgonomicShelfZone[]).map((zoneKey) => {
                  const meta = ZONE_META[zoneKey];
                  const count = slottingSummary.zoneCounts[zoneKey];
                  const active = zoneFilter === zoneKey;
                  return (
                    <button
                      key={zoneKey}
                      type="button"
                      onClick={() => setZoneFilter(active ? 'ALL' : zoneKey)}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-slate-800 border-blue-500 dark:border-sky-400 ring-2 ring-blue-500/20'
                          : 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {meta.label}
                        </span>
                        <span className="text-sm font-black font-mono tabular-nums text-slate-900 dark:text-white shrink-0">
                          {count}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {meta.ergonomicsNote}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* High-Density Slotting Data Table */}
        {displayedSlottingRows.length === 0 ? (
          <div className="p-8 text-center">
            <Compass className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
              {slottingSummary.totalSkus === 0
                ? 'Aucune référence PDR ou pièce en stock à analyser'
                : 'Aucune référence ne correspond aux filtres actifs'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {slottingSummary.totalSkus === 0
                ? 'Ajoutez des articles au Magasin Stock PDR et enregistrez des sorties pour calculer automatiquement la matrice ABC-XYZ.'
                : 'Modifiez votre recherche ou réinitialisez le filtre de zone ergonomique.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th scope="col" className="py-2.5 px-3 text-left">
                    Rang &amp; SKU
                  </th>
                  <th scope="col" className="py-2.5 px-3 text-left">
                    Matrice
                  </th>
                  <th scope="col" className="py-2.5 px-3 text-right">
                    Sorties 12M / CV
                  </th>
                  {showFinance && (
                    <th scope="col" className="py-2.5 px-3 text-right">
                      Conso. Annuelle
                    </th>
                  )}
                  <th scope="col" className="py-2.5 px-3 text-right">
                    Poids (kg)
                  </th>
                  <th scope="col" className="py-2.5 px-3 text-left">
                    Emplacement → Zone Cible
                  </th>
                  <th scope="col" className="py-2.5 px-3 text-left">
                    État Ergo.
                  </th>
                  <th scope="col" className="py-2.5 px-3 text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {displayedSlottingRows.map((row) => {
                  const zoneInfo = ZONE_META[row.recommendedZone];
                  const alignInfo = ALIGNMENT_META[row.alignmentStatus];
                  const isHeavy = row.weightKg >= 15;
                  const isEditingThisWeight = editingWeightSku === row.skuId;

                  return (
                    <tr
                      key={row.skuId}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-3 align-middle">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-mono tabular-nums font-bold text-slate-400 dark:text-slate-500 w-6">
                            #{row.travelPriorityRank}
                          </span>
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                              {row.skuId}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                              {row.designation}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-middle">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md font-mono font-black text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700">
                          {row.matrixCode}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 align-middle text-right font-mono tabular-nums">
                        <div className="font-bold text-slate-800 dark:text-slate-100">
                          {row.totalPickFrequency}
                        </div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500">
                          CV {row.demandCoefficientOfVariation >= 99 ? '∞' : row.demandCoefficientOfVariation.toFixed(2)}
                        </div>
                      </td>

                      {showFinance && (
                        <td className="py-2.5 px-3 align-middle text-right font-mono tabular-nums font-bold text-slate-800 dark:text-slate-200">
                          {formatCurrency(row.annualConsumptionValueMad, { decimals: 0 })}
                        </td>
                      )}

                      <td className="py-2.5 px-3 align-middle text-right font-mono tabular-nums">
                        {isEditingThisWeight ? (
                          <div className="inline-flex items-center gap-1 justify-end">
                            <input
                              type="number"
                              min="0.1"
                              step="0.5"
                              value={draftWeightVal}
                              onChange={(e) => setDraftWeightVal(e.target.value)}
                              aria-label={`Poids en kg pour ${row.skuId}`}
                              className="w-16 px-1.5 py-0.5 text-right rounded border border-blue-400 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => commitWeightEdit(row)}
                              className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              OK
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!canEditStock || !onUpdateSkuWeightKg}
                            onClick={() => {
                              setEditingWeightSku(row.skuId);
                              setDraftWeightVal(String(row.weightKg));
                            }}
                            title={
                              row.weightSource === 'DEFAULT'
                                ? 'Poids standard par défaut (cliquez pour préciser le poids réel en kg)'
                                : 'Cliquez pour modifier le poids unitaire'
                            }
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-xs ${
                              isHeavy
                                ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 font-bold'
                                : 'bg-transparent border-transparent hover:border-slate-200 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                            } ${canEditStock && onUpdateSkuWeightKg ? 'cursor-pointer' : 'cursor-default'}`}
                          >
                            <span>{row.weightKg.toFixed(1)} kg</span>
                            {row.weightSource === 'DEFAULT' && (
                              <span className="text-[9px] text-slate-400">(déf.)</span>
                            )}
                          </button>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-middle">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {row.currentEmplacement || 'Non assigné'}
                          </span>
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold ${zoneInfo.badgeClass}`}
                          >
                            {zoneInfo.shortLabel} ({row.suggestedBinCode})
                          </span>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-middle">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${alignInfo.className}`}
                        >
                          {row.alignmentStatus === 'ALIGNED' ? (
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                          )}
                          <span>{alignInfo.label}</span>
                        </span>
                      </td>

                      <td className="py-2.5 px-3 align-middle text-right">
                        {canEditStock &&
                        onApplySuggestedBin &&
                        row.alignmentStatus !== 'ALIGNED' ? (
                          <button
                            type="button"
                            onClick={() => onApplySuggestedBin(row)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Affecter {row.suggestedBinCode}</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500">
                            —
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredRows.length > 60 && (
              <div className="px-4 py-2 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900">
                Affichage des 60 références prioritaires sur {filteredRows.length} analysées. Affinez la recherche pour cibler un code précis.
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Dual Operational Preservation Panels (Standby Shaft/Megger + FEFO Batches) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Panel Left: Standby Rotating Assets (450° Shaft Turn & Megger) */}
        <section
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xs overflow-hidden flex flex-col"
          data-testid="standby-preservation-panel"
        >
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-indigo-600 dark:text-indigo-400">
                <RotateCw className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                  Préservation Actifs Tournants en Réserve
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Rotation d&apos;arbre 450° (1.25 tour / 90j) &amp; test Megger bobinage (180j) anti-brinelling
                </p>
              </div>
            </div>
            <span className="font-mono tabular-nums text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/80 px-2.5 py-1 rounded-lg shrink-0">
              {standbySummary.assets.length} en réserve
            </span>
          </div>

          <div className="p-4 flex-1">
            {standbySummary.assets.length === 0 ? (
              <div className="py-8 text-center">
                <RotateCw className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Aucun moteur, pompe ou réducteur en réserve entrepôt
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Les composants rotatifs avec statut &laquo; En stock (Disponible) &raquo; apparaîtront ici automatiquement pour planifier leur rotation 450°.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                {standbySummary.assets.map((asset) => {
                  const rotStatus = getRotationStatusText(asset);
                  const megStatus = getMeggerStatusText(asset);
                  const mohmValue = meggerInputs[asset.warehouseItemId] ?? 500;

                  return (
                    <div
                      key={asset.warehouseItemId}
                      className="p-3 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex flex-col gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-black text-slate-900 dark:text-slate-100">
                              {asset.warehouseItemId}
                            </span>
                            <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {CATEGORY_LABEL[asset.assetCategory]}
                            </span>
                            <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                              {asset.emplacement}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                            {asset.designation}
                          </p>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold shrink-0 ${
                            asset.isCompliant
                              ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70'
                              : 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70'
                          }`}
                        >
                          {asset.isCompliant ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          <span>{asset.isCompliant ? 'Préservé' : 'Action due'}</span>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                          <span className="text-slate-500 dark:text-slate-400">
                            Rotation 450° ({asset.rotationIntervalDays}j)
                          </span>
                          <span
                            className={`font-mono font-bold tabular-nums ${
                              rotStatus.urgent
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {rotStatus.label}
                          </span>
                        </div>

                        {asset.assetCategory === 'ELECTRIC_MOTOR' && (
                          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                            <span className="text-slate-500 dark:text-slate-400">
                              Megger ({asset.meggerIntervalDays}j)
                            </span>
                            <span
                              className={`font-mono font-bold tabular-nums ${
                                megStatus.urgent
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {megStatus.label}
                            </span>
                          </div>
                        )}
                      </div>

                      {canEditStock && onRecordPreservationAction && (
                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() =>
                              onRecordPreservationAction(asset.warehouseItemId, 'SHAFT_ROTATION_450')
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition cursor-pointer"
                          >
                            <RotateCw className="w-3 h-3" />
                            <span>Valider rotation 450°</span>
                          </button>

                          {asset.assetCategory === 'ELECTRIC_MOTOR' && (
                            <div className="inline-flex items-center gap-1">
                              <div className="inline-flex items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                                <input
                                  type="number"
                                  min="1"
                                  max="10000"
                                  value={mohmValue}
                                  onChange={(e) =>
                                    setMeggerInputs((prev) => ({
                                      ...prev,
                                      [asset.warehouseItemId]: Math.max(1, Number(e.target.value) || 500),
                                    }))
                                  }
                                  aria-label={`Valeur Megger MΩ pour ${asset.warehouseItemId}`}
                                  className="w-14 px-2 py-1 text-[11px] font-mono tabular-nums bg-transparent text-slate-800 dark:text-slate-100 focus:outline-hidden"
                                />
                                <span className="px-1.5 py-1 text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 border-l border-slate-200 dark:border-slate-700">
                                  MΩ
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  onRecordPreservationAction(
                                    asset.warehouseItemId,
                                    'MEGGER_INSULATION_TEST',
                                    mohmValue
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 text-white text-[11px] font-bold transition cursor-pointer"
                              >
                                <Zap className="w-3 h-3" />
                                <span>Test Megger MΩ</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Panel Right: FEFO Shelf-Life Batch Allocator & Quarantine Guard */}
        <section
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xs overflow-hidden flex flex-col"
          data-testid="fefo-quarantine-panel"
        >
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-teal-600 dark:text-teal-400">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                  Allocation FEFO &amp; Quarantaine Péremption
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Premier Expiré, Premier Sorti (FEFO) avec verrouillage automatique des lots périmés
                </p>
              </div>
            </div>
            <span className="font-mono tabular-nums text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800/80 px-2.5 py-1 rounded-lg shrink-0">
              {fefoCatalog.length} SKU suivis
            </span>
          </div>

          <div className="p-4 flex-1">
            {!activeFefoSummary ? (
              <div className="py-8 text-center">
                <PackageCheck className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Aucun lot avec date de péremption suivi actuellement
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Saisissez une date de péremption lors des réceptions PO ou sur vos lots (colles, joints Viton, lubrifiants) pour activer l&apos;allocation FEFO et la quarantaine.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="fefo-sku-select"
                      className="block text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Article à lots périssables
                    </label>
                    <select
                      id="fefo-sku-select"
                      value={activeFefoSummary.skuCode}
                      onChange={(e) => setSelectedFefoSku(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                    >
                      {fefoCatalog.map((item) => (
                        <option key={item.skuCode} value={item.skuCode}>
                          {item.skuCode} — {item.designation} ({item.batches.length} lots)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="fefo-qty-input"
                      className="block text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Qté à prélever
                    </label>
                    <input
                      id="fefo-qty-input"
                      type="number"
                      min="1"
                      step="1"
                      value={requestedFefoQty}
                      onChange={(e) => setRequestedFefoQty(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                {activeFefoResult && (
                  <div className="space-y-2.5">
                    {activeFefoResult.quarantinedExpiredBatchIds.length > 0 && (
                      <div className="p-2.5 rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/50 flex items-start gap-2">
                        <Ban className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        <div className="text-xs">
                          <span className="font-bold text-rose-800 dark:text-rose-300">
                            Lots en quarantaine stricte (expirés) :
                          </span>{' '}
                          <span className="font-mono text-rose-700 dark:text-rose-200">
                            {activeFefoResult.quarantinedExpiredBatchIds.join(', ')}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          Plan de prélèvement FEFO optimal
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${
                            activeFefoResult.fulfilled
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {activeFefoResult.fulfilled ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {activeFefoResult.fulfilled
                              ? 'Couvert à 100%'
                              : `Manque ${activeFefoResult.shortageQty} u. valides`}
                          </span>
                        </span>
                      </div>

                      {activeFefoResult.allocations.length === 0 ? (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                          Aucun lot valide disponible pour ce prélèvement.
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {activeFefoResult.allocations.map((alloc, idx) => (
                            <li
                              key={alloc.batchId}
                              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] font-bold text-slate-400">
                                  #{idx + 1}
                                </span>
                                <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                                  {alloc.batchId}
                                </span>
                              </div>
                              <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
                                <span className="text-slate-500 dark:text-slate-400">
                                  Exp: {new Date(alloc.expiryEpochMs).toISOString().slice(0, 10)}
                                </span>
                                <span className="font-black text-teal-700 dark:text-teal-300">
                                  ×{alloc.allocatedQty}
                                </span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
