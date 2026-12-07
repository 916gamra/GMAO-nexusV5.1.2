import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Cpu,
  FilePlus2,
  FolderOpen,
  Layers,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CriticalityClass,
  Machine,
  MachineBomNode,
  MachineSubSystemCode,
  SparePartCatalogueItem,
} from '../domain/types';
import { ASSEMBLY_TEMPLATES, MACHINE_SUBSYSTEMS } from '../domain/isoCatalog';
import { computeBoundedStaggerDelay } from '../domain/lazyListLogic';
import { LazyListBuilder } from './LazyListBuilder';
import { OneUISelect, SelectOption } from './OneUISelect';

type ComponentsSubTab = 'installed' | 'templates';

interface ComponentsCatalogViewProps {
  machines: ReadonlyArray<Machine>;
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  onOpenMachineDossier: (machineId: string) => void;
  onNewRecordForMachine: (machineId: string) => void;
  onInstallTemplate: (
    machineId: string,
    templateId: string,
    options?: {
      customName?: string;
      subSystem?: MachineSubSystemCode;
      customSpecs?: Record<string, string>;
      criticality?: CriticalityClass;
    }
  ) => Promise<string | null>;
  openMountTrigger?: number;
}

const CRITICALITY_BADGES: Record<CriticalityClass, { label: string; className: string }> = {
  A: {
    label: 'Cl. A · Critique',
    className: 'bg-rose-100 text-[#BE123C] border-rose-200',
  },
  B: {
    label: 'Cl. B · Essentiel',
    className: 'bg-amber-100 text-[#B45309] border-amber-200',
  },
  C: {
    label: 'Cl. C · Secondaire',
    className: 'bg-slate-100 text-slate-700 border-slate-300',
  },
};

export const ComponentsCatalogView: React.FC<ComponentsCatalogViewProps> = ({
  machines,
  spareParts,
  onOpenMachineDossier,
  onNewRecordForMachine,
  onInstallTemplate,
  openMountTrigger = 0,
}) => {
  const [subTab, setSubTab] = useState<ComponentsSubTab>('installed');
  const [searchQuery, setSearchQuery] = useState('');
  const [machineFilter, setMachineFilter] = useState<string>('ALL');
  const [subSystemFilter, setSubSystemFilter] = useState<'ALL' | MachineSubSystemCode>('ALL');
  const [criticalityFilter, setCriticalityFilter] = useState<'ALL' | CriticalityClass>('ALL');

  // Plug & Play Mounting Bottom Sheet
  const [isMountOpen, setIsMountOpen] = useState(openMountTrigger > 0);
  const [targetMachineId, setTargetMachineId] = useState<string>(machines[0]?.id || '');

  useEffect(() => {
    if (openMountTrigger > 0) {
      if (!targetMachineId && machines[0]) setTargetMachineId(machines[0].id);
      setIsMountOpen(true);
    }
  }, [openMountTrigger, machines, targetMachineId]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(ASSEMBLY_TEMPLATES[0].id);
  const [customAssemblyName, setCustomAssemblyName] = useState(ASSEMBLY_TEMPLATES[0].name);
  const [customCriticality, setCustomCriticality] = useState<CriticalityClass>(
    ASSEMBLY_TEMPLATES[0].defaultCriticality
  );
  const [customSpecs, setCustomSpecs] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const f of ASSEMBLY_TEMPLATES[0].attributeFields) {
      init[f.key] = f.defaultValue;
    }
    return init;
  });

  const selectedTemplate = useMemo(
    () =>
      ASSEMBLY_TEMPLATES.find((t) => t.id === selectedTemplateId) || ASSEMBLY_TEMPLATES[0],
    [selectedTemplateId]
  );

  const sparePartsMap = useMemo(() => {
    const map = new Map<string, SparePartCatalogueItem>();
    for (const sp of spareParts) map.set(sp.sku, sp);
    return map;
  }, [spareParts]);

  const allBomNodesWithMachine = useMemo(() => {
    const list: Array<{ machine: Machine; node: MachineBomNode }> = [];
    for (const m of machines) {
      for (const n of m.bomNodes || []) {
        list.push({ machine: m, node: n });
      }
    }
    return list;
  }, [machines]);

  const filteredComponents = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return allBomNodesWithMachine.filter(({ machine, node }) => {
      if (machineFilter !== 'ALL' && machine.id !== machineFilter) return false;
      if (subSystemFilter !== 'ALL' && node.subSystem !== subSystemFilter) return false;
      if (criticalityFilter !== 'ALL' && node.criticality !== criticalityFilter) return false;
      if (!q) return true;
      return (
        node.tag.toLowerCase().includes(q) ||
        node.name.toLowerCase().includes(q) ||
        node.category.toLowerCase().includes(q) ||
        machine.code.toLowerCase().includes(q)
      );
    });
  }, [allBomNodesWithMachine, searchQuery, machineFilter, subSystemFilter, criticalityFilter]);

  const machineFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'ALL', label: `Toutes machines (${machines.length})` },
      ...machines.map((m) => ({
        value: m.id,
        badge: m.code,
        label: m.name,
      })),
    ],
    [machines]
  );

  const subSystemFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'ALL', label: 'Tous systèmes IEC' },
      ...(Object.keys(MACHINE_SUBSYSTEMS) as MachineSubSystemCode[]).map((key) => ({
        value: key,
        badge: MACHINE_SUBSYSTEMS[key].shortCode,
        label: MACHINE_SUBSYSTEMS[key].label,
      })),
    ],
    []
  );

  const targetMachineOptions = useMemo<SelectOption[]>(
    () =>
      machines.map((m) => ({
        value: m.id,
        badge: m.code,
        label: m.name,
        subtitle: m.family,
      })),
    [machines]
  );

  const templateSelectOptions = useMemo<SelectOption[]>(
    () =>
      ASSEMBLY_TEMPLATES.map((tpl) => ({
        value: tpl.id,
        badge: tpl.defaultSubSystem,
        label: tpl.name,
      })),
    []
  );

  const criticalitySelectOptions = useMemo<SelectOption<CriticalityClass>[]>(
    () => [
      { value: 'A', badge: 'A', label: 'Classe A · Critique' },
      { value: 'B', badge: 'B', label: 'Classe B · Essentiel' },
      { value: 'C', badge: 'C', label: 'Classe C · Secondaire' },
    ],
    []
  );

  const handleSelectTemplateForMount = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = ASSEMBLY_TEMPLATES.find((t) => t.id === tplId) || ASSEMBLY_TEMPLATES[0];
    setCustomAssemblyName(tpl.name);
    setCustomCriticality(tpl.defaultCriticality);
    const specsInit: Record<string, string> = {};
    for (const f of tpl.attributeFields) specsInit[f.key] = f.defaultValue;
    setCustomSpecs(specsInit);
    if (!targetMachineId && machines[0]) setTargetMachineId(machines[0].id);
    setIsMountOpen(true);
  };

  const handleMountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetMachineId) return;
    await onInstallTemplate(targetMachineId, selectedTemplate.id, {
      customName: customAssemblyName || selectedTemplate.name,
      subSystem: selectedTemplate.defaultSubSystem,
      criticality: customCriticality,
      customSpecs,
    });
    setIsMountOpen(false);
    setSubTab('installed');
  };

  return (
    <div className="space-y-3">
      {/* Sticky 2-Tab Segmented Navigation */}
      <div className="sticky top-[62px] z-20 rounded-[24px] p-2 bg-white/88 backdrop-blur-2xl backdrop-saturate-180 border border-white/95 ring-1 ring-slate-900/[0.08] shadow-[0_12px_26px_-10px_rgba(15,23,42,0.14)] space-y-2">
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-full bg-[#F2F4F7]">
          <button
            type="button"
            onClick={() => setSubTab('installed')}
            className={`min-h-[38px] px-2.5 rounded-full text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              subTab === 'installed' ? 'bg-[#0369A1] text-white shadow-xs' : 'text-slate-600'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Organes BOM ({allBomNodesWithMachine.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('templates')}
            className={`min-h-[38px] px-2.5 rounded-full text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              subTab === 'templates' ? 'bg-[#047857] text-white shadow-xs' : 'text-slate-600'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Modèles IEC ({ASSEMBLY_TEMPLATES.length})</span>
          </button>
        </div>

        {subTab === 'installed' && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tag (ELV06-PWR), moteur, 380V..."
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
              <button
                type="button"
                onClick={() => handleSelectTemplateForMount(ASSEMBLY_TEMPLATES[0].id)}
                className="min-h-[40px] px-3 rounded-full bg-[#047857] text-white text-xs font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Monter</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <OneUISelect
                id="bom-catalog-machine-filter"
                ariaLabel="Filtrer par machine"
                sheetTitle="Machine"
                value={machineFilter}
                options={machineFilterOptions}
                onChange={setMachineFilter}
                size="sm"
              />
              <OneUISelect
                id="bom-catalog-subsys-filter"
                ariaLabel="Filtrer par système"
                sheetTitle="Système IEC 81346"
                value={subSystemFilter}
                options={subSystemFilterOptions}
                onChange={(v) => setSubSystemFilter(v as 'ALL' | MachineSubSystemCode)}
                size="sm"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(['ALL', 'A', 'B', 'C'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCriticalityFilter(c)}
                  className={`min-h-[30px] px-3 rounded-full text-[10.5px] font-bold shrink-0 cursor-pointer ${
                    criticalityFilter === c
                      ? 'bg-[#0F172A] text-white'
                      : 'bg-[#F8FAFC] border border-slate-200 text-slate-700'
                  }`}
                >
                  {c === 'ALL' ? 'Toutes classes' : `Classe ${c}`}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* TAB 1: INSTALLED BOM COMPONENTS */}
      {subTab === 'installed' && (
        <LazyListBuilder
          items={filteredComponents}
          getItemKey={({ node }) => node.id}
          initialBatchSize={20}
          batchIncrement={20}
          itemLabelSingular="composant BOM"
          itemLabelPlural="composants BOM"
          className="space-y-2.5"
          resetKey={`${searchQuery}|${machineFilter}|${subSystemFilter}|${criticalityFilter}`}
          renderItem={({ machine, node }, idx) => {
            const sysMeta = MACHINE_SUBSYSTEMS[node.subSystem];
            const critMeta = CRITICALITY_BADGES[node.criticality];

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
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded bg-[#0369A1] text-white">
                    {node.tag}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border ${sysMeta.badgeClass}`}
                  >
                    {sysMeta.shortCode}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${critMeta.className}`}
                  >
                    {critMeta.label}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 leading-snug">
                    {node.name}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {machine.code} · {machine.name}
                  </p>
                </div>

                {Object.keys(node.nameplateSpecs).length > 0 && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {Object.entries(node.nameplateSpecs).map(([k, v]) => (
                      <div
                        key={k}
                        className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 px-2.5 py-1.5"
                      >
                        <span className="block text-[9.5px] font-bold uppercase text-slate-500 truncate">
                          {k}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-slate-900 break-words">
                          {v}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {node.linkedSparePartSkus.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {node.linkedSparePartSkus.map((sku) => {
                      const sp = sparePartsMap.get(sku);
                      return (
                        <span
                          key={sku}
                          className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#E0F2FE]/70 text-[#0369A1]"
                        >
                          {sku} {sp ? `· ${sp.groupNoun}` : ''}
                        </span>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => onOpenMachineDossier(machine.id)}
                    className="flex-1 min-h-[42px] px-3 rounded-full bg-[#F2F4F7] text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#0369A1]" />
                    <span>Dossier {machine.code}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNewRecordForMachine(machine.id)}
                    className="flex-1 min-h-[42px] px-3 rounded-full bg-[#E0F2FE] text-[#0369A1] text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>+ Rapport</span>
                  </button>
                </div>
              </motion.div>
            );
          }}
        />
      )}

      {/* TAB 2: PLUG & PLAY ASSEMBLY TEMPLATES */}
      {subTab === 'templates' && (
        <div className="space-y-2.5">
          {ASSEMBLY_TEMPLATES.map((tpl) => {
            const sysMeta = MACHINE_SUBSYSTEMS[tpl.defaultSubSystem];
            return (
              <div
                key={tpl.id}
                className="bg-white/95 border border-slate-900/[0.06] rounded-[22px] p-3.5 shadow-xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] font-extrabold px-2 py-0.5 rounded bg-[#0F172A] text-white">
                    {tpl.id}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded border ${sysMeta.badgeClass}`}
                  >
                    {sysMeta.code}
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-slate-900 leading-snug">
                  {tpl.name}
                </h3>
                <p className="text-[11px] text-slate-600">
                  {tpl.defaultSubUnits.join(' · ')}
                </p>
                <div className="font-mono text-[10.5px] font-bold text-[#047857]">
                  ✓ Hérite {tpl.inheritedPmTasks.length} gamme(s) PM +{' '}
                  {tpl.defaultSparePartSkus.length} SKU(s)
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectTemplateForMount(tpl.id)}
                  className="w-full min-h-[42px] rounded-full bg-[#047857] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Monter sur une machine</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* MOUNT TEMPLATE BOTTOM SHEET */}
      {isMountOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 backdrop-blur-xs no-print"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setIsMountOpen(false);
          }}
        >
          <form
            onSubmit={handleMountSubmit}
            className="oneui-sheet-up w-full max-w-[430px] max-h-[88dvh] rounded-t-[28px] bg-white shadow-2xl border-t border-slate-900/[0.08] flex flex-col overflow-hidden"
          >
            <div className="px-4 pt-3 pb-3.5 border-b border-slate-100 shrink-0">
              <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-3" />
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-2xl bg-indigo-50 text-[#4338CA] inline-flex items-center justify-center shrink-0">
                    <Cpu className="w-4.5 h-4.5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 leading-tight truncate">
                      Monter un Assemblage IEC 81346
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      Tag fonctionnel + héritage PM automatique
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMountOpen(false)}
                  aria-label="Fermer"
                  className="min-h-[42px] min-w-[42px] rounded-full bg-[#F2F4F7] text-slate-700 inline-flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto px-4 py-4 space-y-3.5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)]">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Machine Cible *
                </label>
                <OneUISelect
                  id="bom-mount-target-machine"
                  ariaLabel="Machine cible"
                  sheetTitle="Machine Cible"
                  value={targetMachineId}
                  options={targetMachineOptions}
                  onChange={setTargetMachineId}
                  size="sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Modèle Standard
                </label>
                <OneUISelect
                  id="bom-mount-template"
                  ariaLabel="Modèle standard"
                  sheetTitle="Modèle Standard"
                  value={selectedTemplateId}
                  options={templateSelectOptions}
                  onChange={handleSelectTemplateForMount}
                  size="sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Criticité ABC
                </label>
                <OneUISelect<CriticalityClass>
                  id="bom-mount-criticality"
                  ariaLabel="Criticité ABC"
                  sheetTitle="Criticité ABC"
                  value={customCriticality}
                  options={criticalitySelectOptions}
                  onChange={setCustomCriticality}
                  size="sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Désignation fonctionnelle
                </label>
                <input
                  type="text"
                  value={customAssemblyName}
                  onChange={(e) => setCustomAssemblyName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                {selectedTemplate.attributeFields.map((field) => (
                  <div key={field.key}>
                    <label className="block text-[10.5px] font-bold text-slate-600 mb-1">
                      {field.label}
                    </label>
                    <input
                      type="text"
                      value={customSpecs[field.key] ?? field.defaultValue}
                      onChange={(e) =>
                        setCustomSpecs((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900"
                    />
                  </div>
                ))}
              </div>
            <div className="pt-2">
              <button
                type="submit"
                className="w-full min-h-[48px] rounded-full bg-[#4338CA] hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Installer &amp; Hériter les Gammes PM</span>
              </button>
            </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
