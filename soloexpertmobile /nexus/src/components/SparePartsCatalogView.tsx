import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Boxes,
  Layers,
  Minus,
  PackagePlus,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CriticalityClass,
  Machine,
  SparePartCatalogueItem,
  SparePartDomainPrefix,
} from '../domain/types';
import { buildCanonicalShortDescription } from '../domain/isoCatalog';
import { computeBoundedStaggerDelay } from '../domain/lazyListLogic';
import { LazyListBuilder } from './LazyListBuilder';
import { OneUISelect, SelectOption } from './OneUISelect';

type SparesSubTab = 'stock' | 'alerts' | 'create';

interface SparePartsCatalogViewProps {
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  machines: ReadonlyArray<Machine>;
  onAddSparePart: (draft: {
    domainPrefix: SparePartDomainPrefix;
    groupNoun: string;
    typeModifier: string;
    designationSpecs: string;
    oemStandard?: string;
    stockQty?: number;
    reorderPoint?: number;
    criticality?: CriticalityClass;
    linkedMachineTag?: string;
  }) => SparePartCatalogueItem;
  onUpdateSparePartStock: (sku: string, delta: number) => void;
  onOpenMachineDossier: (machineId: string) => void;
  openCreateTrigger?: number;
}

const DOMAIN_META: Record<
  SparePartDomainPrefix,
  { code: SparePartDomainPrefix; badgeClass: string }
> = {
  '10': { code: '10', badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200' },
  '20': { code: '20', badgeClass: 'bg-sky-50 text-[#0369A1] border-sky-200' },
  '30': { code: '30', badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200' },
};

export const SparePartsCatalogView: React.FC<SparePartsCatalogViewProps> = ({
  spareParts,
  machines,
  onAddSparePart,
  onUpdateSparePartStock,
  onOpenMachineDossier,
  openCreateTrigger = 0,
}) => {
  const [subTab, setSubTab] = useState<SparesSubTab>(
    openCreateTrigger > 0 ? 'create' : 'stock'
  );
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (openCreateTrigger > 0) {
      setSubTab('create');
    }
  }, [openCreateTrigger]);
  const [domainFilter, setDomainFilter] = useState<'ALL' | SparePartDomainPrefix>('ALL');

  // 4-Layer Codifier state
  const [spDomain, setSpDomain] = useState<SparePartDomainPrefix>('10');
  const [spGroupNoun, setSpGroupNoun] = useState('COURROIE');
  const [spTypeModifier, setSpTypeModifier] = useState('TRAPEZOIDALE');
  const [spDesignation, setSpDesignation] = useState('');
  const [spOem, setSpOem] = useState('');
  const [spStock, setSpStock] = useState(4);
  const [spReorder, setSpReorder] = useState(2);
  const [spCrit, setSpCrit] = useState<CriticalityClass>('A');
  const [spLinkedTag, setSpLinkedTag] = useState('');

  const availableMachineTags = useMemo(() => {
    const tags: Array<{ tag: string; machineId: string; machineCode: string; nodeName: string }> =
      [];
    for (const m of machines) {
      for (const n of m.bomNodes || []) {
        tags.push({ tag: n.tag, machineId: m.id, machineCode: m.code, nodeName: n.name });
      }
    }
    return tags;
  }, [machines]);

  const domainSelectOptions = useMemo<SelectOption<SparePartDomainPrefix>[]>(
    () => [
      { value: '10', badge: '10-xx', label: 'Mécanique (Roulement, Courroie)' },
      { value: '20', badge: '20-xx', label: 'Électrique & Auto (Fusible, Relais)' },
      { value: '30', badge: '30-xx', label: 'Hydraulique & Pneum. (Filtre, BFS)' },
    ],
    []
  );

  const criticalitySelectOptions = useMemo<SelectOption<CriticalityClass>[]>(
    () => [
      { value: 'A', badge: 'A', label: 'Classe A · Critique' },
      { value: 'B', badge: 'B', label: 'Classe B · Essentiel' },
      { value: 'C', badge: 'C', label: 'Classe C · Consommable' },
    ],
    []
  );

  const linkedTagOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: '— Général / Multi-machines —' },
      ...availableMachineTags.map((item) => ({
        value: item.tag,
        badge: item.machineCode,
        label: item.tag,
        subtitle: item.nodeName,
      })),
    ],
    [availableMachineTags]
  );

  const lowStockCount = useMemo(
    () => spareParts.filter((sp) => sp.stockQty <= sp.reorderPoint).length,
    [spareParts]
  );

  const filteredParts = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return spareParts.filter((sp) => {
      if (subTab === 'alerts' && sp.stockQty > sp.reorderPoint) return false;
      if (domainFilter !== 'ALL' && sp.domainPrefix !== domainFilter) return false;
      if (!q) return true;
      return (
        sp.sku.toLowerCase().includes(q) ||
        sp.shortDescription.toLowerCase().includes(q) ||
        sp.warehouseBin.toLowerCase().includes(q) ||
        sp.oemStandard.toLowerCase().includes(q)
      );
    });
  }, [spareParts, subTab, searchQuery, domainFilter]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!spGroupNoun.trim() || !spTypeModifier.trim() || !spDesignation.trim()) return;
    onAddSparePart({
      domainPrefix: spDomain,
      groupNoun: spGroupNoun,
      typeModifier: spTypeModifier,
      designationSpecs: spDesignation,
      oemStandard: spOem || 'ISO / DIN STD',
      stockQty: spStock,
      reorderPoint: spReorder,
      criticality: spCrit,
      linkedMachineTag: spLinkedTag || undefined,
    });
    setSpDesignation('');
    setSpOem('');
    setSubTab('stock');
  };

  return (
    <div className="space-y-3">
      {/* Sticky 3-Tab Segmented Bar */}
      <div className="sticky top-[62px] z-20 rounded-[24px] p-2 bg-white/88 backdrop-blur-2xl backdrop-saturate-180 border border-white/95 ring-1 ring-slate-900/[0.08] shadow-[0_12px_26px_-10px_rgba(15,23,42,0.14)] space-y-2">
        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-full bg-[#F2F4F7]">
          <button
            type="button"
            onClick={() => setSubTab('stock')}
            className={`min-h-[38px] px-2 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer ${
              subTab === 'stock' ? 'bg-[#047857] text-white shadow-xs' : 'text-slate-600'
            }`}
          >
            <Boxes className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Magasin ({spareParts.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('alerts')}
            className={`min-h-[38px] px-2 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer ${
              subTab === 'alerts' ? 'bg-[#BE123C] text-white shadow-xs' : 'text-slate-600'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Ruptures ({lowStockCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('create')}
            className={`min-h-[38px] px-2 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer ${
              subTab === 'create' ? 'bg-[#0369A1] text-white shadow-xs' : 'text-slate-600'
            }`}
          >
            <PackagePlus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">+ Pièce</span>
          </button>
        </div>

        {subTab !== 'create' && (
          <div className="space-y-1.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="SKU, roulement, fusible, casier..."
                className="w-full min-h-[40px] rounded-full border border-slate-200 bg-white pl-9 pr-8 text-xs text-slate-900"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'ALL', label: 'Tous' },
                  { id: '10', label: '10·Méca' },
                  { id: '20', label: '20·Élec' },
                  { id: '30', label: '30·Hydro' },
                ] as const
              ).map((dom) => (
                <button
                  key={dom.id}
                  type="button"
                  onClick={() => setDomainFilter(dom.id)}
                  className={`min-h-[30px] px-3 rounded-full text-[10.5px] font-bold shrink-0 cursor-pointer ${
                    domainFilter === dom.id
                      ? 'bg-[#0F172A] text-white'
                      : 'bg-[#F8FAFC] border border-slate-200 text-slate-700'
                  }`}
                >
                  {dom.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* TAB 1 & 2: STOCK / ALERTS LIST */}
      {subTab !== 'create' && (
        <LazyListBuilder
          items={filteredParts}
          getItemKey={(sp) => sp.sku}
          initialBatchSize={20}
          batchIncrement={20}
          itemLabelSingular="référence SKU"
          itemLabelPlural="références SKUs"
          className="space-y-2.5"
          resetKey={`${subTab}|${searchQuery}|${domainFilter}`}
          renderItem={(sp, idx) => {
            const domMeta = DOMAIN_META[sp.domainPrefix];
            const isLow = sp.stockQty <= sp.reorderPoint;

            return (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.24,
                  delay: computeBoundedStaggerDelay(idx, 20, 0.03, 0.16),
                }}
                className="bg-white/95 border border-slate-900/[0.06] rounded-[22px] p-3.5 shadow-xs space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded bg-[#0F172A] text-white">
                      {sp.sku}
                    </span>
                    <span
                      className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border ${domMeta.badgeClass}`}
                    >
                      {sp.groupNoun}
                    </span>
                  </div>
                  <span className="font-mono text-[10.5px] font-bold text-slate-600">
                    📍 {sp.warehouseBin}
                  </span>
                </div>

                <div className="text-xs font-extrabold text-slate-900 leading-snug">
                  {sp.typeModifier} · <span className="text-[#0369A1]">{sp.designationSpecs}</span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                  <div className="text-[10.5px] font-mono text-slate-500 truncate">
                    {sp.oemStandard}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onUpdateSparePartStock(sp.sku, -1)}
                      aria-label={`Sortie stock ${sp.sku}`}
                      className="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 hover:bg-rose-100 text-slate-700 hover:text-[#BE123C] inline-flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>

                    <span
                      className={`font-mono text-xs font-extrabold px-2.5 py-1.5 rounded-xl border tabular-nums ${
                        isLow
                          ? 'bg-rose-50 text-[#BE123C] border-rose-200'
                          : 'bg-emerald-50 text-[#047857] border-emerald-200'
                      }`}
                    >
                      {sp.stockQty} / {sp.reorderPoint}
                    </span>

                    <button
                      type="button"
                      onClick={() => onUpdateSparePartStock(sp.sku, 1)}
                      aria-label={`Entrée stock ${sp.sku}`}
                      className="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-[#047857] inline-flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {sp.linkedMachineTags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    <Layers className="w-3 h-3 text-[#0369A1]" />
                    {sp.linkedMachineTags.map((tag) => {
                      const matchedM = availableMachineTags.find((t) => t.tag === tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            matchedM ? onOpenMachineDossier(matchedM.machineId) : undefined
                          }
                          className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1] cursor-pointer"
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            );
          }}
        />
      )}

      {/* TAB 3: CREATE NEW 4-LAYER SKU */}
      {subTab === 'create' && (
        <form
          onSubmit={handleCreateSubmit}
          className="bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-4 shadow-xs space-y-3"
        >
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Codifier une Pièce (eCl@ss / ISO 8000)
            </h2>
            <p className="text-[11px] text-slate-500">
              Structure 4 couches anti-doublon avec code SKU 8 chiffres.
            </p>
          </div>

          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs">
            <span className="block text-[9.5px] font-extrabold uppercase text-[#047857]">
              Description Canonique Auto-générée
            </span>
            <div className="font-mono font-bold text-slate-900 break-words mt-0.5">
              {buildCanonicalShortDescription(
                spGroupNoun || 'GROUPE',
                spTypeModifier || 'TYPE',
                spDesignation || 'SPECS',
                spOem
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Domaine SKU
              </label>
              <OneUISelect<SparePartDomainPrefix>
                id="spares-create-domain"
                ariaLabel="Domaine SKU"
                sheetTitle="Domaine Technique"
                value={spDomain}
                options={domainSelectOptions}
                onChange={setSpDomain}
                size="sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Criticité ABC
              </label>
              <OneUISelect<CriticalityClass>
                id="spares-create-crit"
                ariaLabel="Criticité ABC"
                sheetTitle="Criticité ABC"
                value={spCrit}
                options={criticalitySelectOptions}
                onChange={setSpCrit}
                size="sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                1. Groupe (Noun) *
              </label>
              <input
                type="text"
                required
                value={spGroupNoun}
                onChange={(e) => setSpGroupNoun(e.target.value.toUpperCase())}
                placeholder="COURROIE"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                2. Type (Modifier) *
              </label>
              <input
                type="text"
                required
                value={spTypeModifier}
                onChange={(e) => setSpTypeModifier(e.target.value.toUpperCase())}
                placeholder="TRAPEZOIDALE"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              3. Désignation Technique (Dimensions, Calibre) *
            </label>
            <input
              type="text"
              required
              value={spDesignation}
              onChange={(e) => setSpDesignation(e.target.value)}
              placeholder="Ex: 6205-2RS ou 30A DC FORME U"
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              4. Réf. Constructeur / Norme
            </label>
            <input
              type="text"
              value={spOem}
              onChange={(e) => setSpOem(e.target.value)}
              placeholder="SKF / GATES / DIN 43560"
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Tag Assemblage IEC 81346
            </label>
            <OneUISelect
              id="spares-create-linked-tag"
              ariaLabel="Tag assemblage"
              sheetTitle="Tag Assemblage IEC"
              value={spLinkedTag}
              options={linkedTagOptions}
              onChange={setSpLinkedTag}
              size="sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Stock Initial
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={spStock}
                onChange={(e) => setSpStock(Math.max(0, parseInt(e.target.value, 10) || 0))}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Seuil Min (Alerte)
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={spReorder}
                onChange={(e) => setSpReorder(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs font-bold text-slate-900"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[46px] rounded-full bg-[#047857] hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Générer SKU &amp; Ajouter au Magasin</span>
          </button>
        </form>
      )}
    </div>
  );
};
