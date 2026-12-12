import { useState } from 'react';
import type {
  StockIntelligenceReport,
  StorageZoneSummary,
} from '../../../../domain/stock/stockIntelligenceService';
import { useCurrency } from '../../../../utils/currencyService';
import {
  MapPin,
  Layers,
  AlertTriangle,
  Truck,
  Clock,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  X,
} from 'lucide-react';

interface StockStorageZoneMapProps {
  intelligence: StockIntelligenceReport;
  activeEmplacementFilter: string;
  onSelectEmplacement: (emplacement: string) => void;
  dormantOnlyFilter: boolean;
  onToggleDormantOnly: () => void;
}

export default function StockStorageZoneMap({
  intelligence,
  activeEmplacementFilter,
  onSelectEmplacement,
  dormantOnlyFilter,
  onToggleDormantOnly,
}: StockStorageZoneMapProps) {
  const { formatCurrency } = useCurrency();
  const [expanded, setExpanded] = useState(false);

  const totalDormantCount =
    intelligence.totals.dormant180Count +
    intelligence.totals.dormant365Count +
    intelligence.totals.neverMovedWithStockCount;

  const totalInTransitSkus =
    intelligence.totals.ruptureInTransitCount + intelligence.totals.inTransitCoveredCount;

  if (intelligence.totals.totalSkus === 0) return null;

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-2xs overflow-hidden">
      {/* Compact Executive Intelligence Strip */}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-bold transition cursor-pointer shadow-2xs"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Plan des Zones & Rayonnages ({intelligence.totals.zonesCount})</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {/* 5-State Anti-Double-Order Indicator */}
          {totalInTransitSkus > 0 && (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 text-sky-800 dark:text-sky-300 text-[11px] font-bold"
              title="Articles déjà couverts par une commande fournisseur ouverte (anti-double commande)"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>
                {totalInTransitSkus} réf. en commande
                {intelligence.totals.ruptureInTransitCount > 0
                  ? ` (${intelligence.totals.ruptureInTransitCount} rupture couverte)`
                  : ''}
              </span>
            </span>
          )}

          {/* Dormant Stock Filter Button */}
          <button
            type="button"
            onClick={onToggleDormantOnly}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
              dormantOnlyFilter
                ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                : totalDormantCount > 0
                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30 hover:bg-amber-100'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
            }`}
            title="Filtrer les articles en stock sans mouvement depuis plus de 180 jours ou jamais consommés"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>
              Stock dormant (&gt;180j) : <strong className="font-mono">{totalDormantCount}</strong>
              {intelligence.totals.dormantTotalValue > 0
                ? ` • ${formatCurrency(intelligence.totals.dormantTotalValue, { decimals: 0 })}`
                : ''}
            </span>
          </button>
        </div>

        {/* Active Emplacement Filter Chip */}
        {activeEmplacementFilter && activeEmplacementFilter !== 'ALL' && (
          <button
            type="button"
            onClick={() => onSelectEmplacement('ALL')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-purple-50 dark:bg-purple-500/15 border border-purple-200 dark:border-purple-500/30 text-purple-800 dark:text-purple-300 text-[11px] font-bold hover:bg-purple-100 transition cursor-pointer"
          >
            <MapPin className="w-3 h-3" />
            <span>Zone active : {activeEmplacementFilter}</span>
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Expandable Visual Rack / Zone Cards Grid */}
      {expanded && (
        <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-2.5">
            {intelligence.zoneSummaries.map((zone: StorageZoneSummary) => {
              const isSelected =
                activeEmplacementFilter !== 'ALL' &&
                activeEmplacementFilter.toUpperCase() === zone.zoneLabel.toUpperCase();
              const isUnassigned = zone.zoneKey === '__UNASSIGNED__';

              const statusBorder =
                zone.healthStatus === 'CRITICAL'
                  ? 'border-rose-300 dark:border-rose-500/40 bg-rose-50/40 dark:bg-rose-950/20'
                  : zone.healthStatus === 'WARNING'
                  ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40';

              return (
                <button
                  key={zone.zoneKey}
                  type="button"
                  disabled={isUnassigned}
                  onClick={() => {
                    if (isUnassigned) return;
                    onSelectEmplacement(isSelected ? 'ALL' : zone.zoneLabel);
                  }}
                  className={`text-left p-3 rounded-xl border transition flex flex-col justify-between gap-2 ${
                    isSelected
                      ? 'ring-2 ring-blue-500 border-blue-500 bg-blue-50/60 dark:bg-blue-950/30'
                      : statusBorder
                  } ${isUnassigned ? 'opacity-80 cursor-default' : 'cursor-pointer hover:shadow-xs'}`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                      <span className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                        {zone.zoneLabel}
                      </span>
                    </div>
                    {zone.healthStatus === 'CRITICAL' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    ) : zone.healthStatus === 'WARNING' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    )}
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-sm font-black text-slate-900 dark:text-slate-100">
                      {zone.skuCount} <span className="text-[10px] font-sans font-semibold text-slate-500">réf.</span>
                    </span>
                    <span className="font-mono text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                      {formatCurrency(zone.totalValue, { decimals: 0 })}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono font-bold">
                    {zone.ruptureCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-200">
                        {zone.ruptureCount} rupt.
                      </span>
                    )}
                    {zone.alertCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200">
                        {zone.alertCount} alerte
                      </span>
                    )}
                    {zone.dormantCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                        {zone.dormantCount} dorm.
                      </span>
                    )}
                    {zone.ruptureCount === 0 && zone.alertCount === 0 && zone.dormantCount === 0 && (
                      <span className="text-emerald-700 dark:text-emerald-400">Nominal • {zone.totalUnits} u.</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
