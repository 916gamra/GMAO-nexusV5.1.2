import React, { useEffect, useMemo, useState } from 'react';
import {
  Boxes,
  Building2,
  Edit3,
  Gauge,
  MapPin,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  CriticalityClass,
  EngineeringRecord,
  Machine,
  MachineDocCategory,
  MachineDocumentMeta,
  MachinePmPlanItem,
  MachineSubSystemCode,
  PlantZone,
  RecordStatus,
  SparePartCatalogueItem,
  ZoneRiskLevel,
} from '../domain/types';
import {
  buildMachineRecord,
  computeMachineDossierSummary,
  validateMachineInput,
} from '../domain/ledgerLogic';
import {
  buildPlantZone,
  countMachinesInZone,
  validateZoneInput,
} from '../domain/profileAndZonesLogic';
import { collectFleetPmSchedule } from '../domain/preventiveCalendarLogic';
import {
  computeMachineHealthIndex,
  MachineHealthReport,
} from '../domain/industrialCognition';
import { TranslationDictionary } from '../i18n/translations';
import { OneUISelect, SelectOption } from './OneUISelect';
import { LazyListBuilder } from './LazyListBuilder';
import { MachineFormCard } from './MachineFormCard';
import { MachineCard } from './MachineCard';
import { MachineDossierView } from './MachineDossierView';

type MachineQuickFilter = 'ALL' | 'OVERDUE_PM' | 'WATCH' | 'CLASS_A';
type RegistrySectionMode = 'MACHINES' | 'ZONES';

const ZONE_RISK_BADGES: Record<ZoneRiskLevel, { label: string; className: string }> = {
  STANDARD: {
    label: 'Risque Standard',
    className: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  ELEVATED: {
    label: 'Risque Élevé (LOTO)',
    className: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  ATEX_CRITIQUE: {
    label: 'Zone ATEX / Critique',
    className: 'bg-rose-100 text-rose-900 border-rose-300',
  },
  LOW: {
    label: 'Risque Standard',
    className: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  MEDIUM: {
    label: 'Risque Modéré (EPI)',
    className: 'bg-blue-100 text-blue-900 border-blue-300',
  },
  HIGH: {
    label: 'Risque Élevé (LOTO)',
    className: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  ATEX: {
    label: 'Zone ATEX / Critique',
    className: 'bg-rose-100 text-rose-900 border-rose-300',
  },
};

interface MachineRegistryViewProps {
  machines: Machine[];
  records: EngineeringRecord[];
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  zones?: ReadonlyArray<PlantZone>;
  documentsMeta?: ReadonlyArray<MachineDocumentMeta>;
  activeDossierMachineId: string | null;
  t: (key: keyof TranslationDictionary) => string;
  onSelectDossierMachine: (machineId: string | null) => void;
  onSaveMachine: (machine: Machine) => void;
  onDeleteMachine: (machine: Machine) => void;
  onSaveZone?: (zone: PlantZone) => Promise<boolean>;
  onDeleteZone?: (zoneId: string) => Promise<void>;
  onUploadPdfDocument?: (params: {
    machineId: string;
    file: File;
    category: MachineDocCategory;
    customTitle?: string;
  }) => Promise<MachineDocumentMeta>;
  onDeletePdfDocument?: (docId: string) => Promise<void>;
  onUpdateMachineMeter: (
    machineId: string,
    operatingHours: number,
    dailyOperatingHours?: number
  ) => void;
  onNewRecordForMachine: (machineId: string) => void;
  onExecutePmPlan?: (machine: Machine, pmPlan: MachinePmPlanItem) => void;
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
  onOpenSparesCatalog: () => void;
  onOpenPrintModal: (record: EngineeringRecord) => void;
  onEditRecord: (record: EngineeringRecord) => void;
  onDuplicateRecord: (record: EngineeringRecord) => void;
  onDeleteRecord: (record: EngineeringRecord) => void;
  onApproveRecord?: (recordId: string) => void;
  onOpenQrScanner?: () => void;
  onNotify?: (msg: string) => void;
  openCreateTrigger?: number;
  openMeterTrigger?: number;
}

export const MachineRegistryView: React.FC<MachineRegistryViewProps> = ({
  machines,
  records,
  spareParts,
  zones = [],
  documentsMeta = [],
  activeDossierMachineId,
  t,
  onSelectDossierMachine,
  onSaveMachine,
  onDeleteMachine,
  onSaveZone,
  onDeleteZone,
  onUploadPdfDocument,
  onDeletePdfDocument,
  onUpdateMachineMeter,
  onNewRecordForMachine,
  onExecutePmPlan,
  onInstallTemplate,
  onOpenSparesCatalog,
  onOpenPrintModal,
  onEditRecord,
  onDuplicateRecord,
  onDeleteRecord,
  onApproveRecord,
  onOpenQrScanner,
  onNotify,
  openCreateTrigger = 0,
  openMeterTrigger = 0,
}) => {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [sectionMode, setSectionMode] = useState<RegistrySectionMode>('MACHINES');

  // PlantZone Create/Edit Bottom Sheet state
  const [isZoneSheetOpen, setIsZoneSheetOpen] = useState(false);
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [zoneCode, setZoneCode] = useState('');
  const [zoneName, setZoneName] = useState('');
  const [zoneBuilding, setZoneBuilding] = useState('');
  const [zoneBay, setZoneBay] = useState('');
  const [zoneRisk, setZoneRisk] = useState<ZoneRiskLevel>('MEDIUM');
  const [zoneResponsible, setZoneResponsible] = useState('');
  const [zoneDescription, setZoneDescription] = useState('');
  const [zoneFormError, setZoneFormError] = useState<string | null>(null);

  // Create/Edit Bottom Sheet state (NEVER inline in list!)
  const [isFormSheetOpen, setIsFormSheetOpen] = useState(openCreateTrigger > 0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [family, setFamily] = useState('');
  const [zone, setZone] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Meter Bottom Sheet state
  const [meterMachine, setMeterMachine] = useState<Machine | null>(() =>
    openMeterTrigger > 0 ? machines[0] || null : null
  );
  const [meterHours, setMeterHours] = useState(() =>
    openMeterTrigger > 0 ? machines[0]?.operatingHours ?? 0 : 0
  );
  const [meterDaily, setMeterDaily] = useState(() =>
    openMeterTrigger > 0 ? machines[0]?.dailyOperatingHours ?? 8 : 8
  );

  useEffect(() => {
    if (openCreateTrigger > 0) {
      setEditingId(null);
      setCode('');
      setName('');
      setFamily('');
      setZone('');
      setFormError(null);
      setIsFormSheetOpen(true);
    }
  }, [openCreateTrigger]);

  useEffect(() => {
    if (openMeterTrigger > 0 && machines.length > 0) {
      const target =
        (activeDossierMachineId
          ? machines.find((m) => m.id === activeDossierMachineId)
          : undefined) || machines[0];
      if (target) {
        setMeterMachine(target);
        setMeterHours(target.operatingHours ?? 0);
        setMeterDaily(target.dailyOperatingHours ?? 8);
      }
    }
  }, [openMeterTrigger, machines, activeDossierMachineId]);

  // Advanced Filters state
  const [searchMachine, setSearchMachine] = useState('');
  const [quickFilter, setQuickFilter] = useState<MachineQuickFilter>('ALL');
  const [selectedFamilyFilter, setSelectedFamilyFilter] = useState<string>('ALL');
  const [selectedZoneFilter, setSelectedZoneFilter] = useState<string>('ALL');
  const [isAdvancedFilterOpen, setIsAdvancedFilterOpen] = useState(false);

  const distinctFamilies = useMemo(
    () => Array.from(new Set(machines.map((m) => m.family))).sort((a, b) => a.localeCompare(b)),
    [machines]
  );

  const distinctZones = useMemo(
    () =>
      Array.from(
        new Set(machines.map((m) => (m.zone || '').trim()).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b)),
    [machines]
  );

  const familyFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'ALL', label: `Toutes les familles (${distinctFamilies.length})` },
      ...distinctFamilies.map((f) => ({ value: f, label: f })),
    ],
    [distinctFamilies]
  );

  const zoneFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'ALL', label: `Toutes les zones (${distinctZones.length})` },
      ...distinctZones.map((z) => ({ value: z, label: z })),
    ],
    [distinctZones]
  );

  const pmSchedule = useMemo(
    () => collectFleetPmSchedule(machines, todayIso),
    [machines, todayIso]
  );

  const overduePmCountByMachine = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of pmSchedule.items) {
      if (item.status === 'OVERDUE' || item.status === 'DUE_TODAY') {
        map.set(item.machine.id, (map.get(item.machine.id) || 0) + 1);
      }
    }
    return map;
  }, [pmSchedule.items]);

  const machineHealthMap = useMemo(() => {
    const map = new Map<string, MachineHealthReport>();
    for (const m of machines) {
      map.set(
        m.id,
        computeMachineHealthIndex(m, records, pmSchedule.items, todayIso)
      );
    }
    return map;
  }, [machines, records, pmSchedule.items, todayIso]);

  const machineStatsMap = useMemo(() => {
    const stats = new Map<
      string,
      { count: number; lastDate: string | null; latestStatus: RecordStatus }
    >();
    for (const m of machines) {
      const summary = computeMachineDossierSummary(m.id, records);
      const latestRecord = summary.machineRecords[0];
      stats.set(m.id, {
        count: summary.machineRecords.length,
        lastDate: summary.lastDate,
        latestStatus: latestRecord?.status || 'Opérationnel',
      });
    }
    return stats;
  }, [machines, records]);

  const filteredMachines = useMemo(() => {
    const q = searchMachine.toLowerCase().trim();
    return machines.filter((m) => {
      if (selectedFamilyFilter !== 'ALL' && m.family !== selectedFamilyFilter) {
        return false;
      }
      if (selectedZoneFilter !== 'ALL' && (m.zone || '').trim() !== selectedZoneFilter) {
        return false;
      }
      if (quickFilter === 'OVERDUE_PM' && (overduePmCountByMachine.get(m.id) || 0) === 0) {
        return false;
      }
      if (quickFilter === 'WATCH') {
        const st = machineStatsMap.get(m.id)?.latestStatus || 'Opérationnel';
        if (st === 'Opérationnel') return false;
      }
      if (quickFilter === 'CLASS_A') {
        const hasClassA = (m.bomNodes || []).some((n) => n.criticality === 'A');
        if (!hasClassA) return false;
      }
      if (!q) return true;
      return (
        m.code.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.family.toLowerCase().includes(q) ||
        (m.zone || '').toLowerCase().includes(q) ||
        (m.serialNumber || '').toLowerCase().includes(q)
      );
    });
  }, [
    machines,
    searchMachine,
    selectedFamilyFilter,
    selectedZoneFilter,
    quickFilter,
    overduePmCountByMachine,
    machineStatsMap,
  ]);

  const activeExtraFiltersCount =
    (selectedFamilyFilter !== 'ALL' ? 1 : 0) +
    (selectedZoneFilter !== 'ALL' ? 1 : 0);

  const openCreateSheet = () => {
    setEditingId(null);
    setCode('');
    setName('');
    setFamily('');
    setZone('');
    setFormError(null);
    setIsFormSheetOpen(true);
  };

  const handleEditClick = (m: Machine) => {
    setEditingId(m.id);
    setCode(m.code);
    setName(m.name);
    setFamily(m.family);
    setZone(m.zone || '');
    setFormError(null);
    setIsFormSheetOpen(true);
  };

  const closeFormSheet = () => {
    setEditingId(null);
    setFormError(null);
    setIsFormSheetOpen(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const validation = validateMachineInput(
      { id: editingId || undefined, code, name, family, zone },
      machines
    );

    if ('error' in validation) {
      setFormError(validation.error);
      return;
    }

    const existing = editingId ? machines.find((x) => x.id === editingId) : undefined;
    const machineObj = buildMachineRecord({
      id: editingId || undefined,
      normalizedCode: validation.normalizedCode,
      name,
      family,
      zone,
      serialNumber: existing?.serialNumber,
      manufacturer: existing?.manufacturer,
      powerRating: existing?.powerRating,
      createdAt: existing?.createdAt,
      bomNodes: existing?.bomNodes,
      pmPlans: existing?.pmPlans,
    });
    if (existing?.operatingHours !== undefined) {
      machineObj.operatingHours = existing.operatingHours;
      machineObj.dailyOperatingHours = existing.dailyOperatingHours;
      machineObj.lastMeterUpdatedAt = existing.lastMeterUpdatedAt;
    }

    onSaveMachine(machineObj);
    closeFormSheet();
  };

  const openMeterSheet = (m: Machine) => {
    setMeterMachine(m);
    setMeterHours(m.operatingHours ?? 0);
    setMeterDaily(m.dailyOperatingHours ?? 8);
  };

  const handleSaveMeter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!meterMachine) return;
    onUpdateMachineMeter(meterMachine.id, meterHours, meterDaily);
    setMeterMachine(null);
  };

  const openCreateZoneSheet = () => {
    setEditingZoneId(null);
    setZoneCode('');
    setZoneName('');
    setZoneBuilding('');
    setZoneBay('');
    setZoneRisk('MEDIUM');
    setZoneResponsible('');
    setZoneDescription('');
    setZoneFormError(null);
    setIsZoneSheetOpen(true);
  };

  const openEditZoneSheet = (z: PlantZone) => {
    setEditingZoneId(z.id);
    setZoneCode(z.code);
    setZoneName(z.name);
    setZoneBuilding(z.building);
    setZoneBay(z.floorOrBay || '');
    setZoneRisk(z.riskLevel);
    setZoneResponsible(z.responsible || '');
    setZoneDescription(z.description || '');
    setZoneFormError(null);
    setIsZoneSheetOpen(true);
  };

  const handleSaveZoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setZoneFormError(null);
    const validation = validateZoneInput(
      { code: zoneCode, name: zoneName, building: zoneBuilding },
      zones,
      editingZoneId
    );
    if ('error' in validation) {
      setZoneFormError(validation.error);
      return;
    }
    const existing = editingZoneId ? zones.find((z) => z.id === editingZoneId) : undefined;
    const built = buildPlantZone({
      id: editingZoneId || undefined,
      code: validation.normalizedCode,
      name: zoneName,
      building: zoneBuilding,
      floorOrBay: zoneBay,
      riskLevel: zoneRisk,
      responsible: zoneResponsible,
      description: zoneDescription,
      existing,
    });
    await onSaveZone?.(built);
    setIsZoneSheetOpen(false);
    onNotify?.(`Zone usine « ${built.code} — ${built.name} » enregistrée.`);
  };

  if (activeDossierMachineId) {
    const dossierMachine = machines.find((m) => m.id === activeDossierMachineId);
    return (
      <MachineDossierView
        machine={dossierMachine}
        records={records}
        spareParts={spareParts}
        documentsMeta={documentsMeta}
        onBack={() => onSelectDossierMachine(null)}
        onNewRecordForMachine={onNewRecordForMachine}
        onExecutePmPlan={onExecutePmPlan}
        onInstallTemplate={onInstallTemplate}
        onUploadPdfDocument={onUploadPdfDocument}
        onDeletePdfDocument={onDeletePdfDocument}
        onOpenPrintModal={onOpenPrintModal}
        onEditRecord={onEditRecord}
        onDuplicateRecord={onDuplicateRecord}
        onDeleteRecord={onDeleteRecord}
        onApproveRecord={onApproveRecord}
        onNotify={onNotify}
      />
    );
  }

  const editingMachine = editingId ? machines.find((m) => m.id === editingId) || null : null;

  return (
    <div className="space-y-3">
      {/* Top Mode Switcher: Équipements vs Zones Usine */}
      <div className="bg-white rounded-[22px] p-1.5 border border-slate-200/90 shadow-xs flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSectionMode('MACHINES')}
          className={`flex-1 py-2 px-3 rounded-[16px] text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            sectionMode === 'MACHINES'
              ? 'bg-[#0369A1] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Wrench className="w-3.5 h-3.5" />
          Équipements ({machines.length})
        </button>
        <button
          type="button"
          onClick={() => setSectionMode('ZONES')}
          className={`flex-1 py-2 px-3 rounded-[16px] text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            sectionMode === 'ZONES'
              ? 'bg-[#0369A1] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          Zones Usine ({zones.length})
        </button>
      </div>

      {sectionMode === 'ZONES' ? (
        <div className="space-y-3">
          <div className="bg-white rounded-[24px] border border-slate-200 p-4 shadow-xs flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#0369A1]">
                Topologie &amp; Découpage Usine (ISO 14224 Niveau 3-4)
              </span>
              <h3 className="text-sm font-extrabold text-slate-900">
                Registre des Zones, Ateliers &amp; Risques HSE
              </h3>
            </div>
            <button
              type="button"
              onClick={openCreateZoneSheet}
              className="px-3.5 py-2 rounded-full bg-[#0369A1] text-white text-xs font-extrabold flex items-center gap-1 shrink-0 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              + Zone
            </button>
          </div>

          <div className="space-y-2.5">
            {zones.map((z) => {
              const riskMeta = ZONE_RISK_BADGES[z.riskLevel];
              const machineCount = countMachinesInZone(z, machines);
              return (
                <div
                  key={z.id}
                  className="bg-white rounded-[24px] border border-slate-200/90 p-4 shadow-xs space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-0.5 rounded-lg bg-[#0369A1] text-white font-mono text-xs font-extrabold">
                        {z.code}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border ${riskMeta.className}`}
                      >
                        {riskMeta.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                        {machineCount} machine(s)
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditZoneSheet(z)}
                        className="p-1.5 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
                        title="Modifier la zone"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {onDeleteZone && (
                        <button
                          type="button"
                          onClick={() => onDeleteZone(z.id)}
                          className="p-1.5 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100"
                          title="Supprimer la zone"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900">{z.name}</h4>
                    <p className="text-xs text-slate-600 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>
                        {z.building}
                        {z.floorOrBay ? ` · ${z.floorOrBay}` : ''}
                        {z.responsible ? ` · Resp: ${z.responsible}` : ''}
                      </span>
                    </p>
                  </div>

                  {z.description && (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/70 rounded-xl p-2.5">
                      {z.description}
                    </p>
                  )}

                  <div className="pt-1 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedZoneFilter(z.name);
                        setSectionMode('MACHINES');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-[#0369A1] text-[11px] font-extrabold"
                    >
                      Voir les équipements de cette zone ({machineCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setCode('');
                        setName('');
                        setFamily('');
                        setZone(z.name);
                        setFormError(null);
                        setIsFormSheetOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-[11px] font-bold"
                    >
                      + Machine ici
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <>
      {/* Sticky Search + Create Machine + Quick Filters Capsule */}
      <div className="sticky top-[62px] z-20 rounded-[24px] p-2.5 bg-white/88 backdrop-blur-2xl backdrop-saturate-180 border border-white/95 ring-1 ring-slate-900/[0.08] shadow-[0_12px_26px_-10px_rgba(15,23,42,0.14)] space-y-2">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchMachine}
              onChange={(e) => setSearchMachine(e.target.value)}
              placeholder={t('machinesSearchPlaceholder')}
              aria-label="Rechercher une machine"
              className="w-full min-h-[42px] rounded-full border border-slate-200 bg-white/85 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-500 focus:border-[#0284C7] focus:outline-none"
            />
            {searchMachine && (
              <button
                type="button"
                onClick={() => setSearchMachine('')}
                aria-label="Effacer la recherche"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {onOpenQrScanner && (
            <button
              type="button"
              onClick={onOpenQrScanner}
              aria-label="Scanner QR Machine"
              title="Scanner une plaque QR machine"
              className="min-h-[42px] min-w-[42px] rounded-full border border-slate-200 bg-white text-[#0369A1] inline-flex items-center justify-center shrink-0 active:scale-[0.96] transition-all cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsAdvancedFilterOpen((prev) => !prev)}
            aria-label="Filtres avancés machines"
            className={`min-h-[42px] min-w-[42px] px-2.5 rounded-full border text-xs font-bold inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer ${
              activeExtraFiltersCount > 0 || isAdvancedFilterOpen
                ? 'bg-[#0369A1] border-[#0369A1] text-white'
                : 'bg-white border-slate-200 text-slate-700'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            {activeExtraFiltersCount > 0 && (
              <span className="font-mono text-[10px]">{activeExtraFiltersCount}</span>
            )}
          </button>

          <button
            type="button"
            onClick={openCreateSheet}
            className="min-h-[42px] px-3.5 rounded-full bg-[#0369A1] hover:bg-[#0284C7] text-white text-xs font-extrabold inline-flex items-center gap-1 shrink-0 active:scale-[0.97] transition-all cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>{t('machinesAddBtn').replace(/^\+\s*/, '')}</span>
          </button>
        </div>

        {/* Quick Status Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'ALL', label: `${t('machinesFilterAll')} (${machines.length})` },
              { id: 'OVERDUE_PM', label: 'PM Dues' },
              { id: 'WATCH', label: 'Surveillance' },
              { id: 'CLASS_A', label: 'Classe A' },
            ] as const
          ).map((chip) => {
            const active = quickFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setQuickFilter(chip.id)}
                className={`min-h-[32px] px-3 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#0F172A] text-white'
                    : 'bg-[#F8FAFC] border border-slate-200 text-slate-700'
                }`}
              >
                {chip.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={onOpenSparesCatalog}
            className="min-h-[32px] px-3 rounded-full bg-emerald-50 border border-emerald-200 text-[#047857] text-[11px] font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer"
          >
            <Boxes className="w-3 h-3" />
            <span>eCl@ss ({spareParts.length})</span>
          </button>
        </div>

        {/* Collapsible Family & Zone Selectors */}
        {isAdvancedFilterOpen && (
          <div className="pt-2 border-t border-slate-200/70 grid grid-cols-2 gap-2">
            <OneUISelect
              id="machine-fleet-family-filter"
              ariaLabel="Filtrer par famille"
              sheetTitle="Famille d’équipement"
              value={selectedFamilyFilter}
              options={familyFilterOptions}
              onChange={setSelectedFamilyFilter}
              size="sm"
            />
            <OneUISelect
              id="machine-fleet-zone-filter"
              ariaLabel="Filtrer par zone"
              sheetTitle="Atelier / Zone"
              value={selectedZoneFilter}
              options={zoneFilterOptions}
              onChange={setSelectedZoneFilter}
              size="sm"
            />
          </div>
        )}
      </div>

      {/* Machines Fleet List */}
      {filteredMachines.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-[24px] p-8 text-center space-y-2">
          <Wrench className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-xs font-bold text-slate-700">
            Aucune machine ne correspond à vos critères.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchMachine('');
              setQuickFilter('ALL');
              setSelectedFamilyFilter('ALL');
              setSelectedZoneFilter('ALL');
            }}
            className="min-h-[40px] px-4 rounded-full bg-[#0369A1] text-white text-xs font-bold cursor-pointer"
          >
            {t('archivesReset')}
          </button>
        </div>
      ) : (
        <LazyListBuilder
          items={filteredMachines}
          getItemKey={(m) => m.id}
          initialBatchSize={20}
          batchIncrement={20}
          itemLabelSingular="équipement"
          itemLabelPlural="équipements"
          className="space-y-2.5"
          resetKey={`${searchMachine}|${selectedFamilyFilter}|${selectedZoneFilter}|${quickFilter}`}
          renderItem={(m, idx) => {
            const stat = machineStatsMap.get(m.id);
            const health = machineHealthMap.get(m.id);
            return (
              <MachineCard
                machine={m}
                recordsCount={stat?.count ?? 0}
                lastDate={stat?.lastDate ?? null}
                latestStatus={stat?.latestStatus ?? 'Opérationnel'}
                overduePmCount={overduePmCountByMachine.get(m.id) || 0}
                healthScore={health?.score}
                healthBand={health?.band}
                index={idx}
                t={t}
                onOpenDossier={onSelectDossierMachine}
                onNewRecord={onNewRecordForMachine}
                onOpenMeter={openMeterSheet}
                onEdit={handleEditClick}
                onDelete={onDeleteMachine}
              />
            );
          }}
        />
      )}
    </>
  )}

      {/* DEDICATED MACHINE CREATE / EDIT BOTTOM SHEET MODAL */}
      {isFormSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 backdrop-blur-xs no-print"
          role="dialog"
          aria-modal="true"
          aria-label={editingMachine ? 'Modifier la machine' : 'Ajouter une machine'}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeFormSheet();
          }}
        >
          <div className="oneui-sheet-up w-full max-w-[430px] max-h-[88dvh] rounded-t-[28px] bg-white shadow-2xl border-t border-slate-900/[0.08] flex flex-col overflow-hidden">
            {/* Single Unified One UI Sheet Header */}
            <div className="px-4 pt-3 pb-3.5 border-b border-slate-100 shrink-0">
              <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-3" />
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-2xl bg-[#E0F2FE] text-[#0369A1] inline-flex items-center justify-center shrink-0">
                    {editingMachine ? <Edit3 className="w-4 h-4" /> : <Plus className="w-5 h-5" />}
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-[15px] font-extrabold text-slate-900 leading-tight truncate">
                      {editingMachine ? 'Modifier l’Équipement' : 'Référencer une Machine'}
                    </h2>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      Code GMAO, désignation, famille &amp; zone
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeFormSheet}
                  aria-label={t('commonClose')}
                  className="min-h-[42px] min-w-[42px] rounded-full bg-[#F2F4F7] text-slate-700 inline-flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto px-4 py-4 pb-[calc(env(safe-area-inset-bottom,0px)+20px)]">
              <MachineFormCard
                editingMachine={editingMachine}
                distinctFamilies={distinctFamilies}
                registeredZones={zones}
                isExpandedMobile={true}
                embeddedInSheet={true}
                onToggleMobileExpand={closeFormSheet}
                code={code}
                name={name}
                family={family}
                zone={zone}
                formError={formError}
                onChangeCode={setCode}
                onChangeName={setName}
                onChangeFamily={setFamily}
                onChangeZone={setZone}
                onSubmit={handleSubmit}
                onCancelEdit={closeFormSheet}
              />
            </div>
          </div>
        </div>
      )}

      {/* DEDICATED PLANT ZONE CREATE / EDIT BOTTOM SHEET MODAL */}
      {isZoneSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 backdrop-blur-xs no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Référencer une Zone Usine"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setIsZoneSheetOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveZoneSubmit}
            className="oneui-sheet-up w-full max-w-[430px] max-h-[88dvh] rounded-t-[28px] bg-white shadow-2xl border-t border-slate-900/[0.08] flex flex-col overflow-hidden"
          >
            <div className="px-4 pt-3 pb-3 border-b border-slate-100 shrink-0">
              <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-3" />
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {editingZoneId ? 'Modifier la Zone Usine' : 'Nouvelle Zone / Atelier Usine'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Code zone, bâtiment, niveau de risque HSE / ATEX &amp; responsable
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsZoneSheetOpen(false)}
                  className="min-h-[38px] min-w-[38px] rounded-full bg-slate-100 text-slate-700 inline-flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto flex-1">
              {zoneFormError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{zoneFormError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-700">Code Zone *</span>
                  <input
                    type="text"
                    required
                    value={zoneCode}
                    onChange={(e) => setZoneCode(e.target.value.toUpperCase())}
                    placeholder="Ex: Z-PROD-03"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs font-bold text-slate-900 bg-slate-50"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-bold text-slate-700">Niveau Risque HSE</span>
                  <select
                    value={zoneRisk}
                    onChange={(e) => setZoneRisk(e.target.value as ZoneRiskLevel)}
                    className="mt-1 w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 bg-slate-50"
                  >
                    <option value="LOW">Standard (LOW)</option>
                    <option value="MEDIUM">Modéré EPI (MEDIUM)</option>
                    <option value="HIGH">Élevé LOTO (HIGH)</option>
                    <option value="ATEX">Zone ATEX Critique</option>
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="text-[11px] font-bold text-slate-700">
                  Nom de l’Atelier / Zone *
                </span>
                <input
                  type="text"
                  required
                  value={zoneName}
                  onChange={(e) => setZoneName(e.target.value)}
                  placeholder="Ex: Atelier Soudure Robotisée & Assemblage"
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-900 bg-slate-50"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-700">Bâtiment / Hall *</span>
                  <input
                    type="text"
                    required
                    value={zoneBuilding}
                    onChange={(e) => setZoneBuilding(e.target.value)}
                    placeholder="Ex: Bâtiment B · Hall Est"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 bg-slate-50"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-bold text-slate-700">Travée / Niveau</span>
                  <input
                    type="text"
                    value={zoneBay}
                    onChange={(e) => setZoneBay(e.target.value)}
                    placeholder="Ex: Travée B2"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 bg-slate-50"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-[11px] font-bold text-slate-700">
                  Responsable Zone / Chef d’Atelier
                </span>
                <input
                  type="text"
                  value={zoneResponsible}
                  onChange={(e) => setZoneResponsible(e.target.value)}
                  placeholder="Ex: Ing. K. Mansouri"
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 bg-slate-50"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-bold text-slate-700">
                  Description &amp; Consignes Spécifiques
                </span>
                <textarea
                  rows={2}
                  value={zoneDescription}
                  onChange={(e) => setZoneDescription(e.target.value)}
                  placeholder="Équipements principaux, consignes de consignation LOTO..."
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 bg-slate-50"
                />
              </label>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsZoneSheetOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-[#0369A1] text-white text-xs font-extrabold"
              >
                Enregistrer la Zone Usine
              </button>
            </div>
          </form>
        </div>
      )}

      {/* METER HOURS BOTTOM SHEET */}
      {meterMachine && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 backdrop-blur-xs no-print"
          role="dialog"
          aria-modal="true"
          aria-label={`Compteur Horamètre ${meterMachine.code}`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMeterMachine(null);
          }}
        >
          <form
            onSubmit={handleSaveMeter}
            className="oneui-sheet-up w-full max-w-[430px] rounded-t-[28px] bg-white shadow-2xl border-t border-slate-900/[0.08] overflow-hidden"
          >
            <div className="px-4 pt-3 pb-3.5 border-b border-slate-100">
              <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-3" />
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-2xl bg-cyan-50 text-[#0E7490] inline-flex items-center justify-center shrink-0">
                    <Gauge className="w-4.5 h-4.5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 leading-tight truncate">
                      Compteur Horamètre · {meterMachine.code}
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {meterMachine.name}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMeterMachine(null)}
                  aria-label={t('commonClose')}
                  className="min-h-[42px] min-w-[42px] rounded-full bg-[#F2F4F7] text-slate-700 inline-flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-4 py-4 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] space-y-4">
              {machines.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {machines.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setMeterMachine(m);
                        setMeterHours(m.operatingHours ?? 0);
                        setMeterDaily(m.dailyOperatingHours ?? 8);
                      }}
                      className={`min-h-[34px] px-3 rounded-full font-mono text-[11px] font-extrabold shrink-0 cursor-pointer transition-colors ${
                        m.id === meterMachine.id
                          ? 'bg-[#0E7490] text-white'
                          : 'bg-[#F2F4F7] text-slate-700'
                      }`}
                    >
                      {m.code}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Compteur actuel (h)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={meterHours}
                    onChange={(e) =>
                      setMeterHours(Math.max(0, parseInt(e.target.value, 10) || 0))
                    }
                    className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm font-extrabold text-slate-900 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Marche moyenne (h/j)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={24}
                    value={meterDaily}
                    onChange={(e) =>
                      setMeterDaily(
                        Math.min(24, Math.max(1, parseInt(e.target.value, 10) || 8))
                      )
                    }
                    className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm font-extrabold text-slate-900 tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                {[8, 24, 50, 100].map((inc) => (
                  <button
                    key={inc}
                    type="button"
                    onClick={() => setMeterHours((h) => h + inc)}
                    className="flex-1 min-h-[40px] rounded-full bg-cyan-50 border border-cyan-200 text-[#0E7490] font-mono text-xs font-extrabold cursor-pointer active:scale-[0.97]"
                  >
                    +{inc}h
                  </button>
                ))}
              </div>

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-full bg-[#0E7490] hover:bg-cyan-800 text-white text-xs font-extrabold cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-xs"
              >
                <Gauge className="w-4 h-4" />
                <span>Enregistrer le relevé compteur</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
