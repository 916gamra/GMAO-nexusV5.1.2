import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FilePlus2,
  FolderOpen,
  Gauge,
  Layers,
  Link2,
  Package,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  EngineeringRecord,
  IsoPmActivityCode,
  Machine,
  MachineConditionType,
  MachinePmPlanItem,
  PmStrategyType,
  PreventiveStandardProcedure,
  SparePartCatalogueItem,
} from '../domain/types';
import { ISO_PM_ACTIVITY_META } from '../domain/isoCatalog';
import { formatDateFR } from '../domain/ledgerLogic';
import {
  buildMonthlyCalendarMatrix,
  collectFleetPmSchedule,
} from '../domain/preventiveCalendarLogic';
import { CorrectiveCatalogState } from '../domain/correctiveCatalogLogic';
import { TranslationDictionary } from '../i18n/translations';
import { OneUISelect, SelectOption } from './OneUISelect';

export type PreventiveSubTab = 'calendar' | 'gammes' | 'assign';

interface PreventiveCatalogViewProps {
  machines: ReadonlyArray<Machine>;
  records: ReadonlyArray<EngineeringRecord>;
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  machineMap: ReadonlyMap<string, Machine>;
  correctiveCatalog: CorrectiveCatalogState;
  initialSubTab?: PreventiveSubTab;
  subTabTrigger?: number;
  t: (key: keyof TranslationDictionary) => string;
  onCompletePmOneTap: (machineId: string, pmPlanId: string, executionDateIso: string) => void;
  onExecutePmPlan: (machine: Machine, pmPlan: MachinePmPlanItem) => void;
  onAddCustomPmPlan: (input: {
    machineId: string;
    bomNodeTag: string;
    isoActivity: IsoPmActivityCode;
    strategy: PmStrategyType;
    title: string;
    frequencyValue: number;
    frequencyUnit: 'DAYS' | 'HOURS' | 'CYCLES';
    machineCondition: MachineConditionType;
    acceptanceCriteria: string;
    linkedSparePartSku?: string;
    nextDueDate?: string;
    scheduledTime?: string;
    standardProcedureSteps?: string[];
    lastExecutedMeter?: number;
  }) => Promise<MachinePmPlanItem | null>;
  onAddPreventiveProcedure: (input: {
    assemblyCategory: string;
    isoActivity: IsoPmActivityCode;
    strategy: PmStrategyType;
    title: string;
    defaultFrequencyValue: number;
    defaultFrequencyUnit: 'DAYS' | 'HOURS' | 'CYCLES';
    machineCondition: MachineConditionType;
    acceptanceCriteria: string;
    steps: string[];
  }) => { ok: boolean; error?: string };
  onUpdateMachineMeter: (
    machineId: string,
    operatingHours: number,
    dailyOperatingHours?: number
  ) => void;
  onOpenMachineDossier: (machineId: string) => void;
}

const MONTH_NAMES_FR = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

const WEEKDAYS_SHORT = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export const PreventiveCatalogView: React.FC<PreventiveCatalogViewProps> = ({
  machines,
  spareParts,
  correctiveCatalog,
  initialSubTab = 'calendar',
  subTabTrigger = 0,
  t,
  onCompletePmOneTap,
  onExecutePmPlan,
  onAddCustomPmPlan,
  onAddPreventiveProcedure,
  onUpdateMachineMeter,
  onOpenMachineDossier,
}) => {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const todayYear = Number(todayIso.slice(0, 4));
  const todayMonth = Number(todayIso.slice(5, 7)) - 1;

  const [subTab, setSubTab] = useState<PreventiveSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab, subTabTrigger]);

  // Calendar state
  const [calYear, setCalYear] = useState(todayYear);
  const [calMonth, setCalMonth] = useState(todayMonth);
  const [selectedDateIso, setSelectedDateIso] = useState(todayIso);
  const [calendarMachineFilter, setCalendarMachineFilter] = useState<string>('ALL');

  // Meter quick-edit modal state
  const [meterEditMachineId, setMeterEditMachineId] = useState<string | null>(null);
  const [meterInputHours, setMeterInputHours] = useState<number>(0);
  const [meterInputDaily, setMeterInputDaily] = useState<number>(8);

  // Gammes & Standards state
  const [gammeSearch, setGammeSearch] = useState('');
  const [isNewProcOpen, setIsNewProcOpen] = useState(false);
  const [procCategory, setProcCategory] = useState('Moteur Électrique');
  const [procActivity, setProcActivity] = useState<IsoPmActivityCode>('MON');
  const [procStrategy, setProcStrategy] = useState<PmStrategyType>('CBM');
  const [procTitle, setProcTitle] = useState('');
  const [procFreqVal, setProcFreqVal] = useState(30);
  const [procFreqUnit, setProcFreqUnit] = useState<'DAYS' | 'HOURS' | 'CYCLES'>('DAYS');
  const [procCondition, setProcCondition] = useState<MachineConditionType>('SHUTDOWN');
  const [procCriteria, setProcCriteria] = useState('');
  const [procStepsText, setProcStepsText] = useState('');
  const [procError, setProcError] = useState<string | null>(null);

  // Assign-to-Machine state (Tab 3)
  const [assignMachineId, setAssignMachineId] = useState<string>(machines[0]?.id || '');
  const [assignBomTag, setAssignBomTag] = useState<string>(
    machines[0]?.bomNodes?.[0]?.tag || ''
  );
  const [assignActivity, setAssignActivity] = useState<IsoPmActivityCode>('INS');
  const [assignStrategy, setAssignStrategy] = useState<PmStrategyType>('SYSTEMATIC');
  const [assignTitle, setAssignTitle] = useState('');
  const [assignFreqVal, setAssignFreqVal] = useState(30);
  const [assignFreqUnit, setAssignFreqUnit] = useState<'DAYS' | 'HOURS' | 'CYCLES'>('DAYS');
  const [assignCondition, setAssignCondition] = useState<MachineConditionType>('SHUTDOWN');
  const [assignCriteria, setAssignCriteria] = useState('');
  const [assignDueDate, setAssignDueDate] = useState(todayIso);
  const [assignTime, setAssignTime] = useState('08:30');
  const [assignSpareSku, setAssignSpareSku] = useState('');
  const [assignStepsText, setAssignStepsText] = useState('');
  const [assignSourceCode, setAssignSourceCode] = useState<string | null>(null);

  const fleetSchedule = useMemo(
    () => collectFleetPmSchedule(machines, todayIso),
    [machines, todayIso]
  );

  const filteredCalendarItems = useMemo(
    () =>
      calendarMachineFilter === 'ALL'
        ? fleetSchedule.items
        : fleetSchedule.items.filter((i) => i.machine.id === calendarMachineFilter),
    [fleetSchedule.items, calendarMachineFilter]
  );

  const calendarCells = useMemo(
    () =>
      buildMonthlyCalendarMatrix(calYear, calMonth, filteredCalendarItems, todayIso),
    [calYear, calMonth, filteredCalendarItems, todayIso]
  );

  const selectedDayItems = useMemo(() => {
    const cell = calendarCells.find((c) => c.dateIso === selectedDateIso);
    if (cell) return cell.items;
    return filteredCalendarItems.filter(
      (i) => i.dueDateIso === selectedDateIso || i.pmPlan.lastExecutedDate === selectedDateIso
    );
  }, [calendarCells, selectedDateIso, filteredCalendarItems]);

  const meterBasedItems = useMemo(
    () => filteredCalendarItems.filter((i) => i.isMeterBased),
    [filteredCalendarItems]
  );

  const sparePartsMap = useMemo(() => {
    const map = new Map<string, SparePartCatalogueItem>();
    for (const sp of spareParts) map.set(sp.sku, sp);
    return map;
  }, [spareParts]);

  const filteredProcedures = useMemo(() => {
    const q = gammeSearch.toLowerCase().trim();
    if (!q) return correctiveCatalog.preventiveProcedures;
    return correctiveCatalog.preventiveProcedures.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.assemblyCategory.toLowerCase().includes(q) ||
        p.acceptanceCriteria.toLowerCase().includes(q)
    );
  }, [correctiveCatalog.preventiveProcedures, gammeSearch]);

  const selectedAssignMachine = useMemo(
    () => machines.find((m) => m.id === assignMachineId) || machines[0],
    [machines, assignMachineId]
  );

  const machineOptions = useMemo<SelectOption[]>(
    () =>
      machines.map((m) => ({
        value: m.id,
        badge: m.code,
        label: m.name,
        subtitle: `${m.operatingHours ?? 0}h · ${m.family}`,
      })),
    [machines]
  );

  const bomOptions = useMemo<SelectOption[]>(
    () =>
      (selectedAssignMachine?.bomNodes || []).map((n) => ({
        value: n.tag,
        badge: n.tag,
        label: n.name,
        subtitle: `Classe ${n.criticality}`,
      })),
    [selectedAssignMachine]
  );

  const activityOptions = useMemo<SelectOption<IsoPmActivityCode>[]>(
    () =>
      (Object.keys(ISO_PM_ACTIVITY_META) as IsoPmActivityCode[]).map((code) => ({
        value: code,
        badge: code,
        label: ISO_PM_ACTIVITY_META[code].label,
      })),
    []
  );

  const strategyOptions = useMemo<SelectOption<PmStrategyType>[]>(
    () => [
      { value: 'SYSTEMATIC', badge: 'SYS', label: 'Systématique (Date / Compteur)' },
      { value: 'CBM', badge: 'CBM', label: 'Conditionnelle (Seuils / Métrologie)' },
    ],
    []
  );

  const freqUnitOptions = useMemo<SelectOption<'DAYS' | 'HOURS' | 'CYCLES'>[]>(
    () => [
      { value: 'DAYS', label: 'Jours (Calendaire)' },
      { value: 'HOURS', label: 'Heures de marche (h)' },
      { value: 'CYCLES', label: 'Cycles' },
    ],
    []
  );

  const conditionOptions = useMemo<SelectOption<MachineConditionType>[]>(
    () => [
      { value: 'SHUTDOWN', badge: 'LOTO', label: 'À l’arrêt consigné (LOTO)' },
      { value: 'RUNNING', badge: 'RUN', label: 'En marche (Dynamique)' },
    ],
    []
  );

  const spareOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: '— Aucune pièce liée —' },
      ...spareParts.map((sp) => ({
        value: sp.sku,
        badge: sp.sku,
        label: `${sp.groupNoun} (${sp.designationSpecs})`,
        subtitle: `Stock: ${sp.stockQty}`,
      })),
    ],
    [spareParts]
  );

  const shiftMonth = (delta: number) => {
    const dt = new Date(Date.UTC(calYear, calMonth + delta, 1));
    setCalYear(dt.getUTCFullYear());
    setCalMonth(dt.getUTCMonth());
  };

  const jumpToToday = () => {
    setCalYear(todayYear);
    setCalMonth(todayMonth);
    setSelectedDateIso(todayIso);
  };

  const openAssignForDate = (dateIso: string) => {
    setAssignDueDate(dateIso);
    setAssignFreqUnit('DAYS');
    setSubTab('assign');
  };

  const prefillAssignFromProcedure = (proc: PreventiveStandardProcedure) => {
    setAssignSourceCode(proc.code);
    setAssignActivity(proc.isoActivity);
    setAssignStrategy(proc.strategy);
    setAssignTitle(proc.title);
    setAssignFreqVal(proc.defaultFrequencyValue);
    setAssignFreqUnit(proc.defaultFrequencyUnit);
    setAssignCondition(proc.machineCondition);
    setAssignCriteria(proc.acceptanceCriteria);
    setAssignStepsText(proc.steps.join('\n'));
    setAssignDueDate(selectedDateIso || todayIso);
    setSubTab('assign');
  };

  const handleCreateProcedureSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setProcError(null);
    const res = onAddPreventiveProcedure({
      assemblyCategory: procCategory,
      isoActivity: procActivity,
      strategy: procStrategy,
      title: procTitle,
      defaultFrequencyValue: procFreqVal,
      defaultFrequencyUnit: procFreqUnit,
      machineCondition: procCondition,
      acceptanceCriteria: procCriteria,
      steps: procStepsText.split('\n').filter((s) => s.trim().length > 0),
    });
    if (!res.ok) {
      setProcError(res.error || 'Erreur de validation.');
      return;
    }
    setProcTitle('');
    setProcCriteria('');
    setProcStepsText('');
    setIsNewProcOpen(false);
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignMachineId || !assignTitle.trim()) return;
    const targetMachine = machines.find((m) => m.id === assignMachineId);
    const steps = assignStepsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const created = await onAddCustomPmPlan({
      machineId: assignMachineId,
      bomNodeTag: assignBomTag || `${targetMachine?.code || 'MAC'}-PWR-01`,
      isoActivity: assignActivity,
      strategy: assignStrategy,
      title: assignTitle.trim(),
      frequencyValue: assignFreqVal,
      frequencyUnit: assignFreqUnit,
      machineCondition: assignCondition,
      acceptanceCriteria:
        assignCriteria.trim() || 'Conforme aux tolérances constructeur EN 13306',
      linkedSparePartSku: assignSpareSku || undefined,
      nextDueDate: assignDueDate || todayIso,
      scheduledTime: assignTime || undefined,
      standardProcedureSteps: steps.length > 0 ? steps : undefined,
      lastExecutedMeter:
        assignFreqUnit === 'HOURS' || assignFreqUnit === 'CYCLES'
          ? targetMachine?.operatingHours ?? 0
          : undefined,
    });

    if (created) {
      const targetDate = assignDueDate || todayIso;
      setSelectedDateIso(targetDate);
      setCalYear(Number(targetDate.slice(0, 4)));
      setCalMonth(Number(targetDate.slice(5, 7)) - 1);
      setAssignTitle('');
      setAssignCriteria('');
      setAssignStepsText('');
      setAssignSourceCode(null);
      setSubTab('calendar');
    }
  };

  const openMeterEditor = (m: Machine) => {
    setMeterEditMachineId(m.id);
    setMeterInputHours(m.operatingHours ?? 0);
    setMeterInputDaily(m.dailyOperatingHours ?? 8);
  };

  const handleSaveMeter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!meterEditMachineId) return;
    onUpdateMachineMeter(meterEditMachineId, meterInputHours, meterInputDaily);
    setMeterEditMachineId(null);
  };

  const meterEditMachine = meterEditMachineId
    ? machines.find((m) => m.id === meterEditMachineId) || null
    : null;

  return (
    <div className="space-y-3.5">
      {/* Sticky 3-Tab Segmented Control */}
      <div className="sticky top-[62px] z-20 rounded-full p-1 bg-white/88 backdrop-blur-2xl backdrop-saturate-180 border border-white/95 ring-1 ring-slate-900/[0.08] shadow-[0_12px_26px_-10px_rgba(15,23,42,0.14)] grid grid-cols-3 gap-1">
        {(
          [
            { id: 'calendar', label: t('pmTabCalendar'), Icon: CalendarDays },
            { id: 'gammes', label: t('pmTabGammes'), Icon: Layers },
            { id: 'assign', label: t('pmTabAssign'), Icon: Link2 },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`min-h-[40px] px-2 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center gap-1 transition-all cursor-pointer truncate ${
                active
                  ? 'bg-[#047857] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100/80'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: SAMSUNG CALENDAR STYLE PLANNER + METER TRACKER */}
      {subTab === 'calendar' && (
        <div className="space-y-3.5">
          {/* Machine Filter Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setCalendarMachineFilter('ALL')}
              className={`min-h-[34px] px-3 rounded-full text-[11px] font-bold shrink-0 cursor-pointer transition-colors ${
                calendarMachineFilter === 'ALL'
                  ? 'bg-[#0F172A] text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              {t('machinesFilterAll')} ({fleetSchedule.items.length})
            </button>
            {machines.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setCalendarMachineFilter(m.id)}
                className={`min-h-[34px] px-3 rounded-full font-mono text-[11px] font-bold shrink-0 cursor-pointer transition-colors ${
                  calendarMachineFilter === m.id
                    ? 'bg-[#0369A1] text-white'
                    : 'bg-white border border-slate-200 text-slate-700'
                }`}
              >
                {m.code}
              </button>
            ))}
          </div>

          {/* Samsung Calendar Card */}
          <div className="bg-white/95 border border-slate-900/[0.06] rounded-[26px] p-3.5 shadow-xs space-y-3">
            {/* Month Navigator */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Mois précédent"
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#F2F4F7] text-slate-700 inline-flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="text-center min-w-0">
                <h2 className="text-sm font-extrabold text-slate-900 capitalize">
                  {MONTH_NAMES_FR[calMonth]} {calYear}
                </h2>
                <button
                  type="button"
                  onClick={jumpToToday}
                  className="text-[10.5px] font-bold text-[#0369A1] hover:underline cursor-pointer"
                >
                  Aujourd’hui ({formatDateFR(todayIso)})
                </button>
              </div>

              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Mois suivant"
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#F2F4F7] text-slate-700 inline-flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEKDAYS_SHORT.map((dayLabel, i) => (
                <div
                  key={`${dayLabel}-${i}`}
                  className={`text-[10px] font-extrabold uppercase py-1 ${
                    i >= 5 ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {dayLabel}
                </div>
              ))}
            </div>

            {/* 42-Day Matrix */}
            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell) => {
                const isSelected = cell.dateIso === selectedDateIso;
                const hasAny =
                  cell.overdueCount > 0 ||
                  cell.dueCount > 0 ||
                  cell.completedCount > 0;

                return (
                  <button
                    key={cell.dateIso}
                    type="button"
                    onClick={() => setSelectedDateIso(cell.dateIso)}
                    aria-label={`${cell.dateIso} — ${cell.items.length} tâche(s)`}
                    className={`min-h-[46px] rounded-2xl p-1 flex flex-col items-center justify-between transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#0369A1] text-white shadow-sm ring-2 ring-[#0369A1]/30'
                        : cell.isToday
                        ? 'bg-[#E0F2FE] text-[#0369A1] font-extrabold'
                        : cell.isCurrentMonth
                        ? 'bg-[#F8FAFC] hover:bg-slate-100 text-slate-900'
                        : 'bg-transparent text-slate-400 opacity-55'
                    }`}
                  >
                    <span className="font-mono text-xs font-bold leading-none mt-0.5 tabular-nums">
                      {cell.dayNumber}
                    </span>

                    {/* Samsung-style crisp colored dots */}
                    <div className="flex items-center justify-center gap-0.5 h-2">
                      {cell.overdueCount > 0 && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-rose-200' : 'bg-[#BE123C]'
                          }`}
                        />
                      )}
                      {cell.dueCount > 0 && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-white' : 'bg-[#0284C7]'
                          }`}
                        />
                      )}
                      {cell.completedCount > 0 && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-emerald-200' : 'bg-[#047857]'
                          }`}
                        />
                      )}
                      {cell.meterProjectedCount > 0 && !hasAny && (
                        <span className="w-1.5 h-1.5 rounded-full bg-purple-600" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[10px] font-bold text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#BE123C]" />
                Retard ({fleetSchedule.overdueCount})
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#0284C7]" />
                Planifié
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#047857]" />
                Validé ✓
              </span>
            </div>
          </div>

          {/* Selected Day Agenda Card */}
          <div className="bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                  Agenda du jour
                </div>
                <h3 className="text-sm font-extrabold text-slate-900 font-mono">
                  {formatDateFR(selectedDateIso)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => openAssignForDate(selectedDateIso)}
                className="min-h-[40px] px-3.5 rounded-full bg-[#047857] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('pmAddForDay')}</span>
              </button>
            </div>

            {selectedDayItems.length === 0 ? (
              <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-4 text-center space-y-1">
                <CalendarClock className="w-5 h-5 text-slate-400 mx-auto" />
                <p className="text-xs font-semibold text-slate-600">
                  Aucune gamme préventive planifiée le {formatDateFR(selectedDateIso)}.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {selectedDayItems.map((item) => {
                  const actMeta = ISO_PM_ACTIVITY_META[item.pmPlan.isoActivity];
                  const isDoneOnDay =
                    item.completedToday ||
                    item.pmPlan.lastExecutedDate === selectedDateIso;

                  return (
                    <div
                      key={`${item.machine.id}-${item.pmPlan.id}-${selectedDateIso}`}
                      className={`rounded-2xl p-3 border space-y-2 ${
                        isDoneOnDay
                          ? 'bg-emerald-50/60 border-emerald-200'
                          : item.status === 'OVERDUE'
                          ? 'bg-rose-50/60 border-rose-200'
                          : 'bg-[#F8FAFC] border-slate-200/90'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded bg-[#0369A1] text-white">
                            {item.machine.code}
                          </span>
                          <span
                            className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border ${actMeta.badgeClass}`}
                          >
                            {item.pmPlan.isoActivity}
                          </span>
                          {item.pmPlan.scheduledTime && (
                            <span className="font-mono text-[10.5px] font-bold text-slate-600 inline-flex items-center gap-0.5">
                              <Clock className="w-3 h-3" />
                              {item.pmPlan.scheduledTime}
                            </span>
                          )}
                        </div>

                        {isDoneOnDay ? (
                          <span className="text-[10.5px] font-extrabold text-[#047857] inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Fait ✓
                          </span>
                        ) : (
                          <span className="font-mono text-[10px] font-bold text-slate-500">
                            {item.pmPlan.taskCode}
                          </span>
                        )}
                      </div>

                      <h4 className="text-xs font-extrabold text-slate-900 leading-snug">
                        {item.pmPlan.title}
                      </h4>

                      <p className="text-[11px] font-mono text-slate-600 bg-white/80 rounded-xl px-2.5 py-1.5 border border-slate-200/70">
                        Seuil : {item.pmPlan.acceptanceCriteria}
                      </p>

                      {item.isMeterBased && item.meterUsagePercent !== null && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10.5px] font-mono">
                            <span className="text-slate-600 font-bold">
                              Compteur : {item.currentMeter}h / {item.nextDueMeter}h
                            </span>
                            <span className="font-extrabold text-[#0369A1]">
                              {item.meterUsagePercent}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                item.meterUsagePercent >= 100
                                  ? 'bg-[#BE123C]'
                                  : item.meterUsagePercent >= 85
                                  ? 'bg-[#B45309]'
                                  : 'bg-[#0369A1]'
                              }`}
                              style={{ width: `${Math.min(100, item.meterUsagePercent)}%` }}
                            />
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 pt-1">
                        {!isDoneOnDay && (
                          <button
                            type="button"
                            onClick={() =>
                              onCompletePmOneTap(
                                item.machine.id,
                                item.pmPlan.id,
                                selectedDateIso
                              )
                            }
                            className="flex-1 min-h-[44px] px-3 rounded-full bg-[#047857] hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 active:scale-[0.97] transition-all cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>{t('pmVerifyDone')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onExecutePmPlan(item.machine, item.pmPlan)}
                          className="min-h-[44px] px-3.5 rounded-full bg-white border border-slate-300 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <FilePlus2 className="w-3.5 h-3.5 text-[#0369A1]" />
                          <span>Rapport A4</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Meter-Based Wear Parts & Running Hours Card */}
          <div className="bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Gauge className="w-4 h-4 text-[#0369A1]" />
                <h3 className="text-xs font-extrabold text-slate-900">
                  Compteurs Machines &amp; Échéances Heures (h)
                </h3>
              </div>
              <span className="font-mono text-[10px] font-bold text-slate-500">
                {meterBasedItems.length} gamme(s) h
              </span>
            </div>

            <div className="space-y-2">
              {machines.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-extrabold text-[#0369A1]">
                        {m.code}
                      </span>
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {m.name}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-600 mt-0.5">
                      Compteur : <strong>{m.operatingHours ?? 0} h</strong> ·{' '}
                      {m.dailyOperatingHours ?? 8} h/j
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openMeterEditor(m)}
                    className="min-h-[38px] px-3 rounded-full bg-[#E0F2FE] text-[#0369A1] text-[11px] font-extrabold shrink-0 cursor-pointer"
                  >
                    + Heures
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: GAMMES & PROCEDURES STANDARDS (REUSABLE LIBRARY) */}
      {subTab === 'gammes' && (
        <div className="space-y-3">
          <div className="bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-3.5 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Bibliothèque des Procédures Standards
                </h2>
                <p className="text-[11px] text-slate-500">
                  Créez une gamme réutilisable puis affectez-la à n’importe quelle machine.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsNewProcOpen((prev) => !prev)}
                className="min-h-[40px] px-3.5 rounded-full bg-[#047857] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouvelle</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={gammeSearch}
                onChange={(e) => setGammeSearch(e.target.value)}
                placeholder="Chercher moteur, filtre, graissage, 48V..."
                className="w-full min-h-[42px] rounded-full border border-slate-200 bg-[#F8FAFC] pl-10 pr-8 text-xs text-slate-900"
              />
              {gammeSearch && (
                <button
                  type="button"
                  onClick={() => setGammeSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {isNewProcOpen && (
              <form
                onSubmit={handleCreateProcedureSubmit}
                className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/40 p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#047857]">
                    Nouvelle Procédure Standard EN 13306
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsNewProcOpen(false)}
                    className="text-xs font-bold text-slate-600 cursor-pointer"
                  >
                    {t('commonClose')}
                  </button>
                </div>

                {procError && (
                  <p className="text-xs font-bold text-[#BE123C]">{procError}</p>
                )}

                <input
                  type="text"
                  required
                  value={procTitle}
                  onChange={(e) => setProcTitle(e.target.value)}
                  placeholder="Titre de la procédure (ex: Graissage paliers broche) *"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900"
                />

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={procCategory}
                    onChange={(e) => setProcCategory(e.target.value)}
                    placeholder="Famille organe (Moteur, Hydraulique...)"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
                  />
                  <OneUISelect<IsoPmActivityCode>
                    id="proc-activity"
                    ariaLabel="Activité EN 13306"
                    sheetTitle="Activité EN 13306"
                    value={procActivity}
                    options={activityOptions}
                    onChange={setProcActivity}
                    size="sm"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={procFreqVal}
                    onChange={(e) =>
                      setProcFreqVal(Math.max(1, parseInt(e.target.value, 10) || 30))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 font-mono text-xs font-bold text-slate-900"
                  />
                  <div className="col-span-2">
                    <OneUISelect<'DAYS' | 'HOURS' | 'CYCLES'>
                      id="proc-unit"
                      ariaLabel="Unité"
                      sheetTitle="Unité de périodicité"
                      value={procFreqUnit}
                      options={freqUnitOptions}
                      onChange={setProcFreqUnit}
                      size="sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <OneUISelect<PmStrategyType>
                    id="proc-strategy"
                    ariaLabel="Stratégie"
                    sheetTitle="Stratégie"
                    value={procStrategy}
                    options={strategyOptions}
                    onChange={setProcStrategy}
                    size="sm"
                  />
                  <OneUISelect<MachineConditionType>
                    id="proc-condition"
                    ariaLabel="État machine"
                    sheetTitle="État machine"
                    value={procCondition}
                    options={conditionOptions}
                    onChange={setProcCondition}
                    size="sm"
                  />
                </div>

                <input
                  type="text"
                  value={procCriteria}
                  onChange={(e) => setProcCriteria(e.target.value)}
                  placeholder="Critère d’acceptation (ex: T° < 65°C, jeu nul)"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900"
                />

                <textarea
                  rows={3}
                  value={procStepsText}
                  onChange={(e) => setProcStepsText(e.target.value)}
                  placeholder="Étapes de contrôle (1 étape par ligne)..."
                  className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                />

                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-full bg-[#047857] text-white text-xs font-extrabold cursor-pointer"
                >
                  Enregistrer dans la Bibliothèque
                </button>
              </form>
            )}
          </div>

          {/* Standard Procedures List */}
          <div className="space-y-2.5">
            {filteredProcedures.map((proc) => {
              const actMeta = ISO_PM_ACTIVITY_META[proc.isoActivity];
              return (
                <div
                  key={proc.id}
                  className="bg-white/95 border border-slate-900/[0.06] rounded-[22px] p-3.5 shadow-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10.5px] font-extrabold px-2 py-0.5 rounded bg-[#0F172A] text-white">
                        {proc.code}
                      </span>
                      <span
                        className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded border ${actMeta.badgeClass}`}
                      >
                        {proc.isoActivity}
                      </span>
                      <span className="text-[10.5px] font-bold text-slate-600">
                        {proc.assemblyCategory}
                      </span>
                    </div>
                    <span className="font-mono text-[10.5px] font-extrabold text-[#0369A1]">
                      /{proc.defaultFrequencyValue}{' '}
                      {proc.defaultFrequencyUnit === 'DAYS'
                        ? 'j'
                        : proc.defaultFrequencyUnit === 'HOURS'
                        ? 'h'
                        : 'cyc'}
                    </span>
                  </div>

                  <h3 className="text-xs font-extrabold text-slate-900 leading-snug">
                    {proc.title}
                  </h3>

                  <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 px-2.5 py-1.5 text-[11px] font-mono text-slate-700">
                    ✓ {proc.acceptanceCriteria}
                  </div>

                  {proc.steps.length > 0 && (
                    <ul className="space-y-1 text-[11px] text-slate-600 pl-1">
                      {proc.steps.map((step, i) => (
                        <li key={i} className="leading-snug">
                          • {step}
                        </li>
                      ))}
                    </ul>
                  )}

                  <button
                    type="button"
                    onClick={() => prefillAssignFromProcedure(proc)}
                    className="w-full min-h-[42px] rounded-full bg-[#E0F2FE] hover:bg-[#BAE6FD] text-[#0369A1] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Affecter à une machine →</span>
                  </button>
                </div>
              );
            })}
          </div>

          {/* Active Machine-Bound Plans Directory */}
          <div className="pt-2 space-y-2">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Gammes actives sur le Parc ({fleetSchedule.items.length})
              </h3>
            </div>
            {fleetSchedule.items.map((item) => {
              const sp = item.pmPlan.linkedSparePartSku
                ? sparePartsMap.get(item.pmPlan.linkedSparePartSku)
                : undefined;

              return (
                <div
                  key={`${item.machine.id}-${item.pmPlan.id}`}
                  className="bg-white/95 border border-slate-900/[0.06] rounded-[20px] p-3 shadow-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenMachineDossier(item.machine.id)}
                      className="font-mono text-[11px] font-extrabold text-[#0369A1] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      {item.machine.code} · {item.pmPlan.bomNodeTag}
                    </button>
                    <span className="font-mono text-[10.5px] font-bold text-slate-500">
                      Éch. {formatDateFR(item.dueDateIso)}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-900">{item.pmPlan.title}</p>
                  {sp && (
                    <div className="text-[10.5px] font-mono text-[#047857] inline-flex items-center gap-1">
                      <Package className="w-3 h-3" />
                      {sp.sku} ({sp.groupNoun})
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: ASSIGN PROCEDURE TO MACHINE & DATE / METER */}
      {subTab === 'assign' && (
        <form
          onSubmit={handleAssignSubmit}
          className="bg-white/95 border border-slate-900/[0.06] rounded-[24px] p-4 shadow-xs space-y-3"
        >
          <div className="border-b border-slate-100 pb-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">
                Affecter une Tâche Préventive
              </h2>
              {assignSourceCode && (
                <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200">
                  Modèle {assignSourceCode}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Planification calendaire (Date/Heure) ou par compteur (Heures/Cycles).
            </p>
          </div>

          <div className="space-y-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Machine Cible *
              </label>
              <OneUISelect
                id="assign-pm-machine"
                ariaLabel="Machine cible"
                sheetTitle="Choisir la machine"
                value={assignMachineId}
                options={machineOptions}
                onChange={(nextId) => {
                  setAssignMachineId(nextId);
                  const m = machines.find((x) => x.id === nextId);
                  setAssignBomTag(m?.bomNodes?.[0]?.tag || '');
                }}
                size="sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Organe / Assemblage IEC 81346 *
              </label>
              <OneUISelect
                id="assign-pm-bom"
                ariaLabel="Organe BOM"
                sheetTitle="Assemblage IEC 81346"
                value={assignBomTag}
                options={bomOptions}
                onChange={setAssignBomTag}
                size="sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Intitulé de la tâche préventive *
              </label>
              <input
                type="text"
                required
                value={assignTitle}
                onChange={(e) => setAssignTitle(e.target.value)}
                placeholder="Ex: Contrôle serrage cosses + thermographie moteur"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Date planifiée *
                </label>
                <input
                  type="date"
                  required
                  value={assignDueDate}
                  onChange={(e) => setAssignDueDate(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 font-mono text-xs font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Heure (Optionnel)
                </label>
                <input
                  type="time"
                  value={assignTime}
                  onChange={(e) => setAssignTime(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 font-mono text-xs font-bold text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Intervalle
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={assignFreqVal}
                  onChange={(e) =>
                    setAssignFreqVal(Math.max(1, parseInt(e.target.value, 10) || 30))
                  }
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 font-mono text-xs font-bold text-slate-900"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Déclencheur (Temps ou Compteur)
                </label>
                <OneUISelect<'DAYS' | 'HOURS' | 'CYCLES'>
                  id="assign-pm-unit"
                  ariaLabel="Unité déclencheur"
                  sheetTitle="Type de déclencheur"
                  value={assignFreqUnit}
                  options={freqUnitOptions}
                  onChange={setAssignFreqUnit}
                  size="sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Activité EN 13306
                </label>
                <OneUISelect<IsoPmActivityCode>
                  id="assign-pm-activity"
                  ariaLabel="Activité"
                  sheetTitle="Activité EN 13306"
                  value={assignActivity}
                  options={activityOptions}
                  onChange={setAssignActivity}
                  size="sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Condition Machine
                </label>
                <OneUISelect<MachineConditionType>
                  id="assign-pm-condition"
                  ariaLabel="Condition"
                  sheetTitle="Condition Machine"
                  value={assignCondition}
                  options={conditionOptions}
                  onChange={setAssignCondition}
                  size="sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Critère d’Acceptation Métrologique
              </label>
              <input
                type="text"
                value={assignCriteria}
                onChange={(e) => setAssignCriteria(e.target.value)}
                placeholder="Ex: T° < 60°C · Jeu radial nul · 0 fuite"
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Pièce de Rechange SKU (Optionnel)
              </label>
              <OneUISelect
                id="assign-pm-sku"
                ariaLabel="Pièce SKU"
                sheetTitle="Pièce SKU eCl@ss"
                value={assignSpareSku}
                options={spareOptions}
                onChange={setAssignSpareSku}
                size="sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Check-list d’exécution (1 point par ligne)
              </label>
              <textarea
                rows={3}
                value={assignStepsText}
                onChange={(e) => setAssignStepsText(e.target.value)}
                placeholder="Ex: Consigner sectionneur Q0..."
                className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[46px] rounded-full bg-[#047857] hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Planifier sur le Calendrier</span>
          </button>
        </form>
      )}

      {/* Meter Hours Quick Bottom Sheet */}
      {meterEditMachine && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 backdrop-blur-xs no-print"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMeterEditMachineId(null);
          }}
        >
          <form
            onSubmit={handleSaveMeter}
            className="oneui-sheet-up w-full max-w-[430px] rounded-t-[28px] bg-white p-4 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] space-y-3.5 shadow-2xl"
          >
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto" />
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Compteur · {meterEditMachine.code}
                </h3>
                <p className="text-[11px] text-slate-500 truncate">
                  {meterEditMachine.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMeterEditMachineId(null)}
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#F2F4F7] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Heures totales (h)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={meterInputHours}
                  onChange={(e) =>
                    setMeterInputHours(Math.max(0, parseInt(e.target.value, 10) || 0))
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm font-extrabold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Cadence (h / jour)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={24}
                  value={meterInputDaily}
                  onChange={(e) =>
                    setMeterInputDaily(
                      Math.min(24, Math.max(1, parseInt(e.target.value, 10) || 8))
                    )
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm font-extrabold text-slate-900"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {[8, 24, 50, 100].map((inc) => (
                <button
                  key={inc}
                  type="button"
                  onClick={() => setMeterInputHours((h) => h + inc)}
                  className="flex-1 min-h-[36px] rounded-full bg-[#E0F2FE] text-[#0369A1] font-mono text-xs font-extrabold cursor-pointer"
                >
                  +{inc}h
                </button>
              ))}
            </div>

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-full bg-[#0369A1] text-white text-xs font-extrabold cursor-pointer"
            >
              Mettre à jour le Compteur
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
