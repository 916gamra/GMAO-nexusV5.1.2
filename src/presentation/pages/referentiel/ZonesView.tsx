import { Suspense, useState, useRef, useMemo, useEffect, type FormEvent } from 'react';
import AnimatedPage from '../../components/common/AnimatedPage';
import SequentialCodePicker from '../../components/common/SequentialCodePicker';
import FormulasModalButton from '../../components/common/FormulasModalButton';
import Action3DButton from '../../components/common/Action3DButton';
import PageHeaderIcon from '../../components/common/PageHeaderIcon';
import GmaoIndustrialDataGrid from '../../components/common/GmaoIndustrialDataGrid';
import { GmaoKpiCard, GmaoKpiGrid } from '../../components/common/GmaoKpiCard';
import { MapPin, Map as MapIcon, LayoutGrid, Search, ArrowRight, Users, Wrench, Trash2, Edit2, AlertTriangle, SlidersHorizontal, ArrowUpDown, ChevronDown, ArrowDown, ArrowUp, AlignLeft, Tag, Hash, Key, Shield, User, RotateCcw, X, FileSpreadsheet, Activity, ShieldAlert, CheckCircle2, Calculator } from 'lucide-react';
import { useTranslation } from '../../../i18n/I18nContext';
import { usePermission } from '../../components/common/PermissionGate';
import { exportTypeBWorkbook } from '../../../utils/safeExcelExport';
import { useCurrency } from '../../../utils/currencyService';
import { useWorkspaceProfile } from '../../../core/workspace/workspaceProfile';
import { useModalDialogA11y } from '../../hooks/useModalDialogA11y';
import { lazyWithRetry } from '../../../utils/lazyWithRetry';
import { buildZoneDirectoryIndex } from '../../../domain/referentiel/zoneUsersEquipmentLookupIndex';
import {
  computeZoneOperationalAnalytics,
  getCanonicalZoneKey,
  matchesZoneRef,
} from '../../../application/services/ZoneOperationalAnalyticsService';

const PlantLayout2D = lazyWithRetry(
  () => import('../../components/plant/PlantLayout2D'),
  'PlantLayout2D'
);

export interface ZonesViewProps {
  zones?: any[];
  technicians?: any[];
  operations?: any[];
  machines?: any[];
  warehouseItems?: any[];
  correctiveInterventions?: any[];
  preventiveTasks?: any[];
  preventiveExecutions?: any[];
  sortiesExterne?: any[];
  stockItems?: any[];
  search?: string;
  setSearch?: (val: string) => void;
  onAddZone?: (zone: any) => boolean | void;
  onUpdateZone?: (id: string, patch: any) => boolean | void;
  onDeleteZone?: (id: string) => void;
  onNavigateToTechs?: (zoneId: string) => void;
  onNavigateToOps?: (zoneId: string) => void;
  onNavigateToMachines?: (zoneId: string) => void;
  onNavigateToEquipment?: (zoneId: string) => void;
  showToast?: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export default function ZonesView({
  zones = [],
  technicians = [],
  operations = [],
  machines = [],
  warehouseItems = [],
  correctiveInterventions = [],
  preventiveTasks = [],
  preventiveExecutions = [],
  sortiesExterne = [],
  stockItems = [],
  search: externalSearch = '',
  setSearch: setExternalSearch,
  onAddZone,
  onUpdateZone,
  onDeleteZone,
  onNavigateToTechs,
  onNavigateToOps,
  onNavigateToMachines,
  onNavigateToEquipment,
  showToast,
}: ZonesViewProps) {
  const { t } = useTranslation();
  const { formatCurrency, currencyCode } = useCurrency();
  const workspaceProfile = useWorkspaceProfile();
  const isSoloExpert = workspaceProfile.preset === 'SOLO_EXPERT';
  const showFinance = workspaceProfile.moduleVisibility.showFinance;
  const canCreate = usePermission('zone.create');
  const canEdit = usePermission('zone.edit');
  const canDelete = usePermission('zone.delete');

  const [localSearch, setLocalSearch] = useState(externalSearch || '');
  const [search, setSearch] = useState(externalSearch || '');

  useEffect(() => {
    if (externalSearch !== undefined && externalSearch !== localSearch) {
      setLocalSearch(externalSearch);
      setSearch(externalSearch);
    }
  }, [externalSearch]);

  useEffect(() => {
    const handler = setTimeout(() => {
      setSearch(localSearch);
      if (setExternalSearch) setExternalSearch(localSearch);
    }, 200);
    return () => clearTimeout(handler);
  }, [localSearch]);

  const [showAddModal, setShowAddModal] = useState(false);
  const [showFormulasModal, setShowFormulasModal] = useState(false);
  const [form, setForm] = useState({ code_zone: '', id_zone: '', libelle: '', type: 'FINITION', description: '' });
  const [toEdit, setToEdit] = useState<any>(null);
  const [editOriginalId, setEditOriginalId] = useState<string>('');
  const [toDelete, setToDelete] = useState<any>(null);
  const [healthFilter, setHealthFilter] = useState<'ALL' | 'ALERTS' | 'NO_TECH'>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'table' | 'plan2d'>('table');

  const addDialogRef = useRef<HTMLDivElement>(null);
  const editDialogRef = useRef<HTMLDivElement>(null);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  const formulasDialogRef = useRef<HTMLDivElement>(null);

  useModalDialogA11y({
    open: showAddModal,
    onClose: () => setShowAddModal(false),
    dialogRef: addDialogRef,
  });
  useModalDialogA11y({
    open: Boolean(toEdit),
    onClose: () => {
      setToEdit(null);
      setEditOriginalId('');
    },
    dialogRef: editDialogRef,
  });
  useModalDialogA11y({
    open: Boolean(toDelete),
    onClose: () => setToDelete(null),
    dialogRef: deleteDialogRef,
  });
  useModalDialogA11y({
    open: showFormulasModal,
    onClose: () => setShowFormulasModal(false),
    dialogRef: formulasDialogRef,
  });

  const safeZones = Array.isArray(zones) ? zones : [];
  const safeTechs = Array.isArray(technicians) ? technicians : [];
  const safeOps = Array.isArray(operations) ? operations : [];
  const safeMachines = Array.isArray(machines) ? machines : [];
  const safeWarehouse = Array.isArray(warehouseItems) ? warehouseItems : [];

  const matchesZoneValue = (val: unknown, z: any, includeLibelle = false) =>
    matchesZoneRef(val, z, includeLibelle);

  const zoneDirIndex = useMemo(
    () => buildZoneDirectoryIndex(safeZones, safeTechs, safeOps, { includeAll: false }),
    [safeZones, safeTechs, safeOps]
  );

  const zoneAnalytics = useMemo(
    () =>
      computeZoneOperationalAnalytics({
        zones: safeZones,
        machines: safeMachines,
        technicians: safeTechs,
        operations: safeOps,
        warehouseItems: safeWarehouse,
        correctiveInterventions,
        preventiveTasks,
        preventiveExecutions,
        sortiesExterne,
        stockItems,
      }),
    [
      safeZones,
      safeMachines,
      safeTechs,
      safeOps,
      safeWarehouse,
      correctiveInterventions,
      preventiveTasks,
      preventiveExecutions,
      sortiesExterne,
      stockItems,
    ]
  );

  const totalDowntimeHours12m = useMemo(() => {
    const sum = zoneAnalytics.summaries.reduce((acc, s) => acc + (Number(s.downtimeHours12m) || 0), 0);
    return Math.round(sum * 10) / 10;
  }, [zoneAnalytics.summaries]);

  // Auto-calculation of next Code Zone (e.g. ZONE-01)
  const autoCodeZone = useMemo(() => {
    const nums = safeZones
      .map((z) => {
        const val = z.code_zone || z.code || z.id_zone || '';
        const m = String(val).match(/ZONE-(\d+)/i);
        return m ? parseInt(m[1], 10) : 0;
      })
      .filter((n) => !isNaN(n));
    const max = nums.length > 0 ? Math.max(...nums) : 0;
    return `ZONE-${String(max + 1).padStart(2, '0')}`;
  }, [safeZones]);

  const takenZoneNumbers = useMemo(() => {
    const set = new Set();
    safeZones.forEach((z) => {
      const val = z.code_zone || z.code || z.id_zone || '';
      const m = String(val).match(/(\d+)$/);
      if (m) set.add(parseInt(m[1], 10));
    });
    return set;
  }, [safeZones]);

  useEffect(() => {
    if (showAddModal) {
      setForm((prev) => ({
        ...prev,
        code_zone: prev.code_zone || autoCodeZone,
        id_zone: prev.id_zone || '',
      }));
    }
  }, [showAddModal, autoCodeZone]);

  const zoneTypes = useMemo(() => {
    const set = new Set<string>();
    safeZones.forEach((z) => {
      const tp = String(z?.type || '').trim().toUpperCase();
      if (tp) set.add(tp);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [safeZones]);

  const filtered = safeZones.filter((z) => {
    const zSummary = zoneAnalytics.byZoneKey[getCanonicalZoneKey(z)];
    if (healthFilter === 'ALERTS') {
      if (!zSummary || zSummary.zoneStatus === 'NOMINAL') return false;
    } else if (healthFilter === 'NO_TECH') {
      if (!zSummary || zSummary.activeMachinesCount === 0 || zSummary.activeTechniciansCount > 0) {
        return false;
      }
    }
    if (typeFilter !== 'ALL') {
      if (String(z?.type || '').trim().toUpperCase() !== typeFilter) return false;
    }
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      String(z?.code_zone || z?.code || '').toLowerCase().includes(q) ||
      String(z?.id_zone || '').toLowerCase().includes(q) ||
      String(z?.libelle || '').toLowerCase().includes(q) ||
      String(z?.type || '').toLowerCase().includes(q) ||
      String(z?.description || '').toLowerCase().includes(q)
    );
  });

  const [pageSize, setPageSize] = useState(25);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortField, setSortField] = useState('id_zone');
  const [sortOrder, setSortOrder] = useState('asc');
  const [showSortMenu, setShowSortMenu] = useState(false);

  const sortMenuRef = useRef(null);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, sortField, sortOrder, healthFilter, typeFilter]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (sortMenuRef.current && !sortMenuRef.current.contains(event.target)) {
        setShowSortMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const sortedData = useMemo(() => {
    if (!sortField) return filtered;
    return [...filtered].sort((a, b) => {
      let valA =
        sortField === 'id_zone' || sortField === 'code_zone'
          ? a.id_zone || a.code_zone || a.code || ''
          : a[sortField] || '';
      let valB =
        sortField === 'id_zone' || sortField === 'code_zone'
          ? b.id_zone || b.code_zone || b.code || ''
          : b[sortField] || '';
      if (typeof valA === 'string') valA = valA.toLowerCase();
      if (typeof valB === 'string') valB = valB.toLowerCase();
      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filtered, sortField, sortOrder]);

  const totalItems = sortedData.length;
  const effectivePageSize = pageSize === 0 ? totalItems : pageSize;
  const startIndex = (currentPage - 1) * effectivePageSize;
  const rawDisplayedData =
    pageSize === 0 ? sortedData : sortedData.slice(startIndex, startIndex + effectivePageSize);
  const displayedData = rawDisplayedData;

  const handleSort = (field) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const renderSortIcon = (field) => {
    if (sortField !== field) {
      return (
        <ArrowUpDown className="w-3 h-3 text-slate-300 group-hover:text-slate-500 transition shrink-0" />
      );
    }
    return sortOrder === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-cyan-700 shrink-0 font-bold" />
    ) : (
      <ArrowDown className="w-3 h-3 text-cyan-700 shrink-0 font-bold" />
    );
  };

  const handleExportExcel = () => {
    const headers = [
      'Code Zone (B.1)',
      'ID Zone (B.2)',
      'Libellé / Atelier (C)',
      'Type',
      'Description',
      'Techniciens Actifs (D)',
      'Opérateurs / Resp. Actifs (E)',
      'Machines Production Actives',
      'Système Général Actifs',
      'Total Machines Actives (F)',
      'BT Ouverts',
      'PM en Retard',
      ...(showFinance
        ? [`Coût Maint. 12m (${currencyCode})`, `Perte Arrêt 12m (${currencyCode})`]
        : ['Arrêts 12m (h)']),
      'Statut Zone',
    ];
    const rows = filtered.map((z) => {
      const zId = z.id_zone || z.code_zone;
      const summary = zoneAnalytics.byZoneKey[getCanonicalZoneKey(z)];
      return [
        z.code_zone || z.code || zId || '',
        z.id_zone || '',
        z.libelle || '',
        z.type || '',
        z.description || '',
        summary?.activeTechniciansCount ?? 0,
        (summary?.activeResponsablesCount ?? 0) + (summary?.activeOperatorsCount ?? 0),
        summary?.activeProductionCount ?? 0,
        summary?.activeSystemGeneralCount ?? 0,
        summary?.activeMachinesCount ?? 0,
        summary?.openCorrectiveCount ?? 0,
        summary?.overduePreventiveCount ?? 0,
        ...(showFinance
          ? [summary?.totalMaintenanceCost12m ?? 0, summary?.downtimeProductionLossCost12m ?? 0]
          : [summary?.downtimeHours12m ?? 0]),
        summary?.zoneStatus || 'NOMINAL',
      ];
    });
    void exportTypeBWorkbook({
      filename: `Zones_Ateliers_${new Date().toISOString().slice(0, 10)}.xlsx`,
      screenName: 'Zones & Ateliers',
      sheets: [
        {
          name: 'Zones_Ateliers',
          headers,
          rows,
        },
      ],
    });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    if (!form.code_zone || !form.id_zone || !form.libelle) return;
    const cleanId = form.id_zone.trim().toUpperCase();
    const cleanCode = form.code_zone.trim().toUpperCase();
    if (zoneDirIndex.isDuplicateZoneId(cleanId) || zoneDirIndex.isDuplicateZoneCode(cleanCode)) {
      showToast?.(`L'identifiant "${cleanId}" ou le code "${cleanCode}" existe déjà.`, 'warning');
      return;
    }
    const created = onAddZone?.({
      code_zone: cleanCode,
      id_zone: cleanId,
      libelle: form.libelle.trim(),
      type: form.type,
      description: form.description || '',
    });
    if (created === false) return;
    setForm({ code_zone: '', id_zone: '', libelle: '', type: 'FINITION', description: '' });
    setShowAddModal(false);
  };

  const zoneColumns = useMemo(
    () => [
      {
        key: 'id_zone',
        label: t('zones.columns.identifiers'),
        colLetter: 'b.1/b.2',
        icon: Hash,
        sortable: true,
        render: (z: any, _idx: number, rowNum: number) => {
          const codeVal = z.code_zone || z.code || z.id_zone || `ZONE-${String(rowNum).padStart(2, '0')}`;
          const idVal = z.id_zone || z.code_zone || z.code;
          return (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-1.5">
                <Hash className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                <span className="font-mono tabular-nums text-[11px] font-bold text-cyan-800 dark:text-cyan-300 bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800/70 px-1.5 py-0.5 rounded shadow-2xs leading-none">
                  {codeVal}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                <span className="font-mono tabular-nums text-[11px] font-bold text-purple-800 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800/70 px-1.5 py-0.5 rounded shadow-2xs leading-none">
                  {idVal}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        key: 'libelle',
        label: t('zones.columns.label'),
        colLetter: 'C',
        icon: MapPin,
        sortable: true,
        render: (z: any) => (
          <div className="flex flex-col gap-0.5">
            <div className="flex items-start gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
              <span className="text-[12px] font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">
                {z.libelle}
              </span>
            </div>
            {z.description && (
              <div className="flex items-start gap-1.5">
                <AlignLeft className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium leading-snug line-clamp-2" title={z.description}>
                  {z.description}
                </span>
              </div>
            )}
            {z.type && (
              <div className="flex items-center gap-1.5 mt-0.5 text-[10px] font-semibold tracking-wide uppercase text-indigo-600 dark:text-indigo-400">
                <Tag className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <span className="truncate max-w-[180px]" title={z.type}>{z.type}</span>
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'utilisateurs',
        label: t('zones.columns.team'),
        colLetter: 'D/E',
        icon: Users,
        render: (z: any) => {
          const staff = zoneDirIndex.getZoneStaff(z.id_zone || z.code_zone || '');
          const responsables = staff.activeResponsables;
          const operators = staff.activeOperators;
          const zoneTechs = staff.activeTechnicians;
          const archivedMembersCount = staff.archivedMembersCount;
          const zoneTargetId = z.id_zone || z.code_zone;

          return (
            <div className="flex flex-col gap-2">
              {responsables.length > 0 && (
                <div className="flex flex-col gap-1">
                  {responsables.map((resp: any, i: number) => (
                    <button
                      key={`resp-${resp.id_operation || i}`}
                      type="button"
                      onClick={() => onNavigateToOps && onNavigateToOps(zoneTargetId)}
                      className="flex flex-col gap-0.5 text-left hover:bg-purple-50/60 dark:hover:bg-purple-950/40 rounded-lg px-1.5 py-0.5 transition cursor-pointer"
                      title="Voir les responsables dans Utilisateurs"
                    >
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wide uppercase text-slate-400 dark:text-slate-500">
                        <Shield className="w-3 h-3 text-purple-500 dark:text-purple-400 shrink-0" />
                        <span className="truncate">{resp.type_profil || 'RESPONSABLE'}</span>
                      </div>
                      <div className="flex items-start gap-1.5 pl-[1.125rem]">
                        <User className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
                        <span className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">
                          {resp.nom}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {zoneTechs.length > 0 && (
                <div className="flex flex-col gap-0.5 mt-0.5">
                  <button
                    type="button"
                    onClick={() => onNavigateToTechs && onNavigateToTechs(zoneTargetId)}
                    className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wide uppercase text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 transition text-left cursor-pointer tabular-nums"
                  >
                    <Wrench className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{t('zones.columns.technicians')} ({zoneTechs.length})</span>
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5 pl-[1.125rem] mt-0.5">
                    {zoneTechs.map((tech: any, i: number) => (
                      <button
                        key={`tech-${tech.id_technician || i}`}
                        type="button"
                        onClick={() => onNavigateToTechs && onNavigateToTechs(zoneTargetId)}
                        className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800/70 text-[10px] font-bold text-blue-700 dark:text-blue-300 shadow-2xs cursor-pointer transition"
                        title={tech.nom ? `${tech.nom} — ${tech.specialite || 'Maintenance'}` : undefined}
                      >
                        {tech.id_technician || tech.code || 'TECH'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {operators.length > 0 && (
                <div className="flex flex-col gap-0.5 mt-0.5">
                  <button
                    type="button"
                    onClick={() => onNavigateToOps && onNavigateToOps(zoneTargetId)}
                    className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wide uppercase text-slate-400 dark:text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition text-left cursor-pointer tabular-nums"
                  >
                    <Users className="w-3 h-3 text-indigo-400 shrink-0" />
                    <span>OPÉRATEURS ({operators.length})</span>
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5 pl-[1.125rem] mt-0.5">
                    {operators.slice(0, 4).map((op: any, i: number) => (
                      <button
                        key={`op-${op.id_operation || i}`}
                        type="button"
                        onClick={() => onNavigateToOps && onNavigateToOps(zoneTargetId)}
                        className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800/70 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 shadow-2xs cursor-pointer transition"
                        title={op.nom || op.id_operation}
                      >
                        {op.id_operation || 'OP'}
                      </button>
                    ))}
                    {operators.length > 4 && (
                      <span className="text-[10px] font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400">
                        +{operators.length - 4}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {responsables.length === 0 && operators.length === 0 && zoneTechs.length === 0 && (
                <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-2 py-0.5 rounded-md inline-flex items-center gap-1 w-fit">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>Aucun actif affecté</span>
                </span>
              )}

              {archivedMembersCount > 0 && (
                <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                  +{archivedMembersCount} archivé(s) masqué(s)
                </span>
              )}
            </div>
          );
        },
      },
      {
        key: 'machines',
        label: t('zones.columns.machines'),
        colLetter: 'F',
        icon: Wrench,
        render: (z: any) => {
          const summary = zoneAnalytics.byZoneKey[getCanonicalZoneKey(z)];
          const mCount = summary?.activeMachinesCount ?? 0;
          const prodCount = summary?.activeProductionCount ?? 0;
          const sysGenCount = summary?.activeSystemGeneralCount ?? 0;
          const stoppedCount = summary?.stoppedMachinesCount ?? 0;
          const archivedCount = summary?.archivedMachinesCount ?? 0;
          return (
            <div className="flex flex-col items-start gap-1.5">
              <button
                type="button"
                onClick={() => onNavigateToMachines && onNavigateToMachines(z.id_zone || z.code_zone)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 text-xs font-semibold tabular-nums transition group cursor-pointer shadow-2xs"
                title={t('zones.columns.machines')}
              >
                <Wrench className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{mCount} {mCount > 1 ? t('zones.columns.machines_plural') : t('zones.columns.machine')}</span>
                <ArrowRight className="w-3 h-3 text-emerald-600 dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform" />
              </button>
              <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono tabular-nums">
                {prodCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigateToMachines?.(z.id_zone || z.code_zone)}
                    className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-bold transition cursor-pointer"
                    title="Voir les machines de production de cette zone"
                  >
                    {prodCount} Prod
                  </button>
                )}
                {sysGenCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      (onNavigateToEquipment || onNavigateToMachines)?.(z.id_zone || z.code_zone)
                    }
                    className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 font-bold transition cursor-pointer"
                    title="Voir les équipements Système Général (utilités) de cette zone"
                  >
                    {sysGenCount} Sys.Gén
                  </button>
                )}
                {stoppedCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 font-bold">
                    {stoppedCount} Arrêt
                  </span>
                )}
                {archivedCount > 0 && (
                  <span className="text-slate-400 dark:text-slate-500">({archivedCount} arch.)</span>
                )}
              </div>
            </div>
          );
        },
      },
      {
        key: 'health',
        label: showFinance ? 'État & Coût 12m' : 'État & Arrêts 12m',
        icon: Activity,
        render: (z: any) => {
          const summary = zoneAnalytics.byZoneKey[getCanonicalZoneKey(z)];
          if (!summary) return <span className="text-xs text-slate-400">—</span>;
          const totalImpact =
            summary.totalMaintenanceCost12m + summary.downtimeProductionLossCost12m;
          return (
            <div className="flex flex-col items-start gap-1.5">
              {summary.zoneStatus === 'CRITIQUE' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 shadow-2xs">
                  <ShieldAlert className="w-3 h-3 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>CRITIQUE</span>
                </span>
              ) : summary.zoneStatus === 'VIGILANCE' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 shadow-2xs">
                  <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>VIGILANCE</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 shadow-2xs">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>NOMINAL</span>
                </span>
              )}

              <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono tabular-nums">
                {summary.openCorrectiveCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 font-bold">
                    {summary.openCorrectiveCount} BT ouv.
                  </span>
                )}
                {summary.overduePreventiveCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 font-bold">
                    {summary.overduePreventiveCount} PM ret.
                  </span>
                )}
                {summary.activeMachinesCount > 0 && summary.activeTechniciansCount === 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-orange-50 dark:bg-orange-950/50 text-orange-800 dark:text-orange-300 border border-orange-200 dark:border-orange-800/70 font-bold">
                    Sans tech
                  </span>
                )}
              </div>

              {showFinance && totalImpact > 0 ? (
                <div className="text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-300 font-bold">
                  {formatCurrency(totalImpact, { decimals: 0 })}
                  {summary.downtimeHours12m > 0 && (
                    <span className="text-slate-400 dark:text-slate-500 font-normal">
                      {' '}• {summary.downtimeHours12m}h arrêt
                    </span>
                  )}
                </div>
              ) : (
                summary.downtimeHours12m > 0 && (
                  <div className="text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-300 font-bold">
                    {summary.downtimeHours12m}h arrêt (12m)
                  </div>
                )
              )}
            </div>
          );
        },
      },
      {
        key: 'actions',
        label: t('zones.columns.actions'),
        align: 'center',
        headerClassName: 'w-24 text-center font-bold text-slate-400 tracking-widest select-none',
        render: (z: any) => (
          <div className="flex items-center justify-center gap-1.5">
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setEditOriginalId(String(z.id_zone || z.code_zone || ''));
                  setToEdit({ ...z });
                }}
                className="p-1.5 bg-white dark:bg-slate-800 hover:bg-purple-50 dark:hover:bg-purple-950/50 text-slate-600 dark:text-slate-300 hover:text-purple-700 dark:hover:text-purple-300 rounded-lg border border-slate-200 dark:border-slate-700 transition cursor-pointer shadow-2xs"
                title={t('zones.buttons.edit')}
                aria-label={t('zones.buttons.edit')}
              >
                <Edit2 className="w-3.5 h-3.5" />
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => setToDelete(z)}
                className="p-1.5 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300 rounded-lg border border-slate-200 dark:border-slate-700 transition cursor-pointer shadow-2xs"
                title={t('zones.buttons.delete')}
                aria-label={t('zones.buttons.delete')}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ),
      },
    ],
    [zoneDirIndex, zoneAnalytics, onNavigateToTechs, onNavigateToOps, onNavigateToMachines, onNavigateToEquipment, t, canEdit, canDelete, showFinance, formatCurrency]
  );

  return (
    <AnimatedPage className="space-y-4">
      {/* Top Banner */}
      <div className="bg-white dark:bg-slate-900 p-5 md:p-6 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out flex items-center justify-between gap-3 sm:gap-4 w-full relative overflow-hidden group/header">
        {/* Subtle Ambient Gradient Background Highlight */}
        <div className="absolute -top-12 -right-12 w-48 h-48 bg-purple-500/5 dark:bg-purple-500/10 rounded-full blur-2xl pointer-events-none group-hover/header:bg-purple-500/10 transition-colors duration-500" />

        <div className="flex items-center gap-3 min-w-0 relative">
          <PageHeaderIcon icon={MapPin} colorClass="text-purple-700 dark:text-purple-400" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                {t('zones.title')}
              </h2>
              {isSoloExpert && (
                <span
                  data-testid="zones-solo-expert-badge"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70"
                >
                  Mode Solo Expert · Exécution Directe
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t('zones.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <FormulasModalButton
            onClick={() => setShowFormulasModal(true)}
            title={t('zones.buttons.view_formulas')}
          />

          {canCreate && (
            <Action3DButton
              variant="circle"
              color="purple"
              icon={MapPin}
              showAddBadge={true}
              onClick={() => setShowAddModal(true)}
              title={t('zones.buttons.add_zone')}
            />
          )}
        </div>
      </div>

      {/* Unified 4-Tier Light Excel KPI Bar */}
      <GmaoKpiGrid columns={4}>
        <GmaoKpiCard
          title="Total Zones & Ateliers"
          value={zoneAnalytics.totals.totalZones}
          unit="secteurs"
          icon={MapPin}
          color="purple"
          valueColored={false}
          isActive={healthFilter === 'ALL'}
          onClick={() => setHealthFilter('ALL')}
          badgeText="Topologie Usine"
          footerLabel="Alertes actives :"
          footerValue={
            zoneAnalytics.totals.alertZonesCount > 0
              ? `${zoneAnalytics.totals.alertZonesCount} zone(s) à surveiller`
              : 'Toutes nominales'
          }
        />
        <GmaoKpiCard
          title="Machines Actives"
          value={zoneAnalytics.totals.activeMachinesCount}
          unit="équipements"
          icon={Wrench}
          color="emerald"
          badgeText={`${zoneAnalytics.totals.activeProductionCount} Prod • ${zoneAnalytics.totals.activeSystemGeneralCount} Sys.Gén`}
          footerLabel="Cycle de vie :"
          footerValue={
            zoneAnalytics.totals.archivedMachinesCount > 0
              ? `${zoneAnalytics.totals.archivedMachinesCount} archivée(s)`
              : '=COUNTIF(Machines[Zone])'
          }
          onClick={onNavigateToMachines ? () => onNavigateToMachines('') : undefined}
        />
        <GmaoKpiCard
          title="Techniciens Actifs"
          value={zoneAnalytics.totals.activeTechniciansCount}
          unit="techniciens"
          icon={Users}
          color="blue"
          badgeText={`${zoneAnalytics.totals.activeResponsablesCount} Resp. • ${zoneAnalytics.totals.activeOperatorsCount} Op.`}
          footerLabel="Couverture :"
          footerValue={
            zoneAnalytics.totals.zonesWithoutActiveTechCount > 0
              ? `${zoneAnalytics.totals.zonesWithoutActiveTechCount} zone(s) sans tech`
              : 'Secteurs couverts'
          }
          onClick={onNavigateToTechs ? () => onNavigateToTechs('') : undefined}
        />
        <GmaoKpiCard
          title={showFinance ? 'Risques & Coût Maint. 12m' : 'Risques & Arrêts 12m'}
          value={zoneAnalytics.totals.openCorrectiveCount}
          unit="BT ouverts"
          icon={ShieldAlert}
          color={
            zoneAnalytics.totals.criticalZonesCount > 0 || zoneAnalytics.totals.openCorrectiveCount > 0
              ? 'rose'
              : 'indigo'
          }
          isActive={healthFilter === 'ALERTS'}
          onClick={() => setHealthFilter(healthFilter === 'ALERTS' ? 'ALL' : 'ALERTS')}
          badgeText={`${zoneAnalytics.totals.overduePreventiveCount} PM retard • ${zoneAnalytics.totals.stoppedMachinesCount} arrêt(s)`}
          footerLabel={showFinance ? 'Impact 12m :' : 'Arrêts 12m :'}
          footerValue={
            showFinance
              ? formatCurrency(
                  zoneAnalytics.totals.totalMaintenanceCost12m +
                    zoneAnalytics.totals.downtimeProductionLossCost12m,
                  { decimals: 0 }
                )
              : `${totalDowntimeHours12m} h`
          }
        />
      </GmaoKpiGrid>

      {/* Small-Factory Owner Live Cockpit Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <Activity className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
            <span>Cockpit Ateliers</span>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Vue Zones</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('plan2d')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                viewMode === 'plan2d'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>Plan 2D Usine</span>
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setHealthFilter(healthFilter === 'ALERTS' ? 'ALL' : 'ALERTS')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
              healthFilter === 'ALERTS'
                ? 'bg-rose-600 text-white border-rose-600'
                : zoneAnalytics.totals.criticalZonesCount > 0
                  ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/70 hover:bg-rose-100 dark:hover:bg-rose-900/50'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>Zones Critiques / Alerte :</span>
            <span className="font-mono tabular-nums font-black">
              {zoneAnalytics.totals.criticalZonesCount} crit. / {zoneAnalytics.totals.alertZonesCount} alerte
            </span>
          </button>

          <button
            type="button"
            onClick={() => setHealthFilter(healthFilter === 'NO_TECH' ? 'ALL' : 'NO_TECH')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
              healthFilter === 'NO_TECH'
                ? 'bg-amber-600 text-white border-amber-600'
                : zoneAnalytics.totals.zonesWithoutActiveTechCount > 0
                  ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>Zones sans Tech. :</span>
            <span className="font-mono tabular-nums font-black">{zoneAnalytics.totals.zonesWithoutActiveTechCount}</span>
          </button>

          {onNavigateToEquipment && (
            <button
              type="button"
              onClick={() => onNavigateToEquipment('ALL')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition cursor-pointer"
              title="Ouvrir la vue Système Général (Utilités)"
            >
              <Wrench className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>Utilités Sys.Gén :</span>
              <span className="font-mono tabular-nums font-black">{zoneAnalytics.totals.activeSystemGeneralCount}</span>
              <ArrowRight className="w-3 h-3 text-amber-700 dark:text-amber-400" />
            </button>
          )}

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-mono tabular-nums">
            <span>{showFinance ? 'Impact 12m :' : 'Arrêts 12m :'}</span>
            <span className="text-indigo-700 dark:text-indigo-400 font-black">
              {showFinance
                ? formatCurrency(
                    zoneAnalytics.totals.totalMaintenanceCost12m +
                      zoneAnalytics.totals.downtimeProductionLossCost12m,
                    { decimals: 0 }
                  )
                : `${totalDowntimeHours12m} h`}
            </span>
          </div>
        </div>
      </div>

      {/* Interactive 2D Plant Layout View */}
      {viewMode === 'plan2d' && (
        <Suspense
          fallback={
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
              Chargement du Plan 2D Usine...
            </div>
          }
        >
          <PlantLayout2D
            zones={safeZones}
            machines={safeMachines}
            correctiveInterventions={correctiveInterventions}
            preventiveTasks={preventiveTasks}
            showToast={showToast}
          />
        </Suspense>
      )}

      {/* Filter Bar */}
      <div className={`${viewMode === 'plan2d' ? 'hidden' : ''} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out space-y-4`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center text-purple-600 dark:text-purple-400 shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  {t('zones.filters.title')}
                </span>
                <span className="bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 rounded-lg text-[11px] font-bold border border-amber-200/70 dark:border-amber-800/70 shadow-2xs font-mono tabular-nums">
                  {filtered.length} / {safeZones.length}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                {t('zones.filters.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {/* Operational Health Preset Pills */}
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700">
              {[
                { id: 'ALL' as const, label: 'Toutes', count: safeZones.length },
                { id: 'ALERTS' as const, label: 'En Alerte', count: zoneAnalytics.totals.alertZonesCount },
                { id: 'NO_TECH' as const, label: 'Sans Tech.', count: zoneAnalytics.totals.zonesWithoutActiveTechCount },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setHealthFilter(pill.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    healthFilter === pill.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span className="text-[10px] font-mono tabular-nums px-1 rounded bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                    {pill.count}
                  </span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportExcel}
              className="h-8 px-3 rounded-xl border border-emerald-200/80 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
              title="Export Excel externe (Type B — lecture seule, non réimportable)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Export Excel (Type B)</span>
            </button>

            {(localSearch || healthFilter !== 'ALL' || typeFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setLocalSearch('');
                  setHealthFilter('ALL');
                  setTypeFilter('ALL');
                  if (setExternalSearch) setExternalSearch('');
                }}
                title={t('zones.filters.reset_tooltip')}
                aria-label={t('zones.filters.reset_tooltip')}
                className="w-8 h-8 rounded-full border border-rose-200/80 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 transition flex items-center justify-center cursor-pointer shadow-2xs active:scale-95 animate-in fade-in shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          {/* Search */}
          <div className="relative w-full">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                {t('zones.filters.search_label')}
              </label>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shadow-2xs">
                [Col. A + B + C]
              </span>
            </div>
            <div className="relative flex items-center">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-md bg-amber-100 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-800/70 flex items-center justify-center text-amber-700 dark:text-amber-400 shadow-2xs pointer-events-none z-10">
                <Search className="w-3 h-3" />
              </span>
              <input
                type="text"
                placeholder={t('zones.filters.search_placeholder')}
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                className="w-full h-10 pl-9 pr-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition"
              />
              {localSearch && (
                <button
                  type="button"
                  aria-label="Effacer la recherche"
                  onClick={() => setLocalSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer z-10"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Zone Type Filter */}
          <div className="w-full">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Type d&apos;Atelier
              </label>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shadow-2xs">
                SECTEUR
              </span>
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition"
            >
              <option value="ALL">Tous les types de zones</option>
              {zoneTypes.map((tp) => (
                <option key={tp} value={tp}>
                  {tp}
                </option>
              ))}
            </select>
          </div>

          {/* Sort Dropdown */}
          <div className="w-full relative" ref={sortMenuRef}>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                {t('zones.filters.sort_label')}
              </label>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shadow-2xs">
                {sortOrder === 'asc' ? 'A→Z' : 'Z→A'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowSortMenu(!showSortMenu)}
              className={`w-full h-10 px-3 rounded-xl border text-xs font-semibold transition flex items-center justify-between cursor-pointer ${
                showSortMenu || sortField !== 'id_zone' || sortOrder !== 'asc'
                  ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700 ring-1 ring-amber-200 dark:ring-amber-800/60 shadow-2xs'
                  : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-md bg-amber-100 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-800/70 flex items-center justify-center text-amber-700 dark:text-amber-400 shadow-2xs shrink-0">
                  <ArrowUpDown className="w-3 h-3" />
                </span>
                <span>
                  {t('zones.filters.sort_label')} : <b className="font-mono text-slate-900 dark:text-slate-100">{sortField.toUpperCase()}</b> (
                  {sortOrder === 'asc' ? t('zones.filters.order_asc') : t('zones.filters.order_desc')})
                </span>
              </div>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${showSortMenu ? 'rotate-180' : ''}`}
              />
            </button>

            {showSortMenu && (
              <div className="absolute left-0 right-0 mt-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl z-50 p-3 space-y-2 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200 font-semibold">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    {t('zones.filters.sort_by')}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      if (sortField === 'id_zone') {
                        setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                      } else {
                        setSortField('id_zone');
                        setSortOrder('asc');
                      }
                    }}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg font-medium transition cursor-pointer ${
                      sortField === 'id_zone'
                        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-bold'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span>{t('zones.filters.code_col')}</span>
                    {sortField === 'id_zone' &&
                      (sortOrder === 'asc' ? (
                        <ArrowUp className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                      ) : (
                        <ArrowDown className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                      ))}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (sortField === 'libelle') {
                        setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                      } else {
                        setSortField('libelle');
                        setSortOrder('asc');
                      }
                    }}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg font-medium transition cursor-pointer ${
                      sortField === 'libelle'
                        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-bold'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span>{t('zones.filters.label_col')}</span>
                    {sortField === 'libelle' &&
                      (sortOrder === 'asc' ? (
                        <ArrowUp className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                      ) : (
                        <ArrowDown className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                      ))}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Active Filter Chips */}
        {localSearch && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{t('zones.filters.active_filter')}</span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800/70 text-purple-800 dark:text-purple-300 text-xs font-semibold">
              <Search className="w-3 h-3 text-purple-600 dark:text-purple-400" />
              {t('zones.filters.filter_search')}: &quot;{localSearch}&quot;
              <button
                type="button"
                aria-label="Retirer le filtre de recherche"
                onClick={() => setLocalSearch('')}
                className="hover:bg-purple-200/60 dark:hover:bg-purple-800/60 p-0.5 rounded-full transition cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          </div>
        )}
      </div>

      {/* Unified Industrial Data Grid */}
      {viewMode === 'table' && (
      <GmaoIndustrialDataGrid
        title={t('zones.table.title')}
        icon={<MapPin className="w-4 h-4 text-purple-600 dark:text-purple-400" />}
        excelMapping="code_zone (B.1) | id_zone (B.2) | libelle (C) | nb_techniciens (D) | nb_operations (E) | nb_machines (F)"
        bannerColor="purple"
        columns={zoneColumns}
        data={displayedData}
        sortField={sortField}
        sortOrder={sortOrder}
        onSort={handleSort}
        renderSortIcon={renderSortIcon}
        startIndex={startIndex}
        showRowNumber={true}
        emptyIcon={<MapPin className="w-8 h-8 text-slate-300 dark:text-slate-600" />}
        emptyMessage={t('zones.table.empty_msg')}
        renderRow={(z: any, idx: number, rowNum: number) => {
          return (
            <tr
              key={z.code_zone || z.id_zone || idx}
              className="even:bg-slate-50/80 odd:bg-white dark:even:bg-slate-900/60 dark:odd:bg-slate-950/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border-b border-slate-200/70 dark:border-slate-800 transition-colors"
            >
              {/* Row N° Column */}
              <td className="py-3 px-3 text-center font-mono tabular-nums text-[11px] font-bold text-slate-400 dark:text-slate-500 bg-slate-100/40 dark:bg-slate-900/50 border-r border-slate-200/80 dark:border-slate-800 shrink-0 select-none">
                {rowNum}
              </td>

              {/* Cells */}
              {zoneColumns.map((col: any) => (
                <td
                  key={col.key}
                  className={`py-3 px-3.5 ${
                    col.align === 'center'
                      ? 'text-center'
                      : col.align === 'right'
                      ? 'text-right'
                      : 'text-left'
                  } ${col.cellClassName || ''}`}
                >
                  {typeof col.render === 'function'
                    ? col.render(z, idx, rowNum)
                    : z[col.key]}
                </td>
              ))}
            </tr>
          );
        }}
        pagination={{
          currentPage,
          setCurrentPage,
          pageSize,
          setPageSize,
          totalItems,
          pageSizeOptions: [25, 50, 100, 200, 0],
          color: 'purple',
          itemLabel: t('zones.table.item_label'),
        }}
      />
      )}

      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            ref={addDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('zones.modal.add_title')}
            tabIndex={-1}
            className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md p-6 border border-slate-200 dark:border-slate-800 flex flex-col max-h-screen outline-none"
          >
            <div className="flex items-start justify-between gap-2 mb-4">
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-slate-100 mb-1">
                  {t('zones.modal.add_title')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('zones.modal.add_subtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label={t('zones.buttons.close')}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto pr-1">
              <form onSubmit={handleSubmit} className="space-y-3">
                {/* Code Zone (Automatic Picker) */}
                <div>
                  <SequentialCodePicker
                    prefix="ZONE-"
                    currentCode={form.code_zone}
                    onChangeCode={(newCode) => setForm((prev) => ({ ...prev, code_zone: newCode }))}
                    autoGeneratedCode={autoCodeZone}
                    takenNumbers={takenZoneNumbers}
                    label={t('zones.modal.code_label')}
                    helperText={t('zones.modal.code_helper')}
                  />
                </div>

                {/* ID Zone (Manual Input) */}
                <div>
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    {t('zones.modal.id_label')}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="ex: POL, DET, AMBO..."
                    value={form.id_zone}
                    onChange={(e) => setForm({ ...form, id_zone: e.target.value.toUpperCase() })}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-500 focus:bg-white dark:focus:bg-slate-900"
                  />
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">{t('zones.modal.id_helper')}</p>
                </div>

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t('zones.modal.libelle_label')}
                  </label>
                  <input
                    type="text"
                    placeholder={t('zones.modal.libelle_placeholder')}
                    value={form.libelle}
                    onChange={(e) => setForm({ ...form, libelle: e.target.value })}
                    className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-500"
                    required
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">{t('zones.modal.type_label')}</label>
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-500"
                  >
                    <option value="FINITION">FINITION</option>
                    <option value="DECOUPE">DECOUPE</option>
                    <option value="SUPPORT">SUPPORT</option>
                    <option value="FORMAGE">FORMAGE</option>
                    <option value="ASSEMBLAGE_FINAL">ASSEMBLAGE FINAL</option>
                    <option value="STOCK">STOCK</option>
                    <option value="AUTRE">AUTRE</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">{t('zones.modal.desc_label')}</label>
                  <textarea
                    rows={3}
                    placeholder={t('zones.modal.desc_placeholder')}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-500 resize-none"
                  />
                </div>

                <div className="flex gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="flex-1 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer"
                  >
                    {t('zones.buttons.cancel')}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 h-10 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out cursor-pointer"
                  >
                    {t('zones.buttons.save')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {toEdit && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            ref={editDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('zones.modal.edit_title')}
            tabIndex={-1}
            className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md p-6 border border-slate-200 dark:border-slate-800 flex flex-col max-h-screen outline-none"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">
                {t('zones.modal.edit_title')}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setToEdit(null);
                  setEditOriginalId('');
                }}
                aria-label={t('zones.buttons.close')}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto pr-1">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!canEdit) return;
                  const originalKey = editOriginalId || toEdit.id_zone;
                  const nextId = String(toEdit.id_zone || '').trim().toUpperCase();
                  const nextCode = String(toEdit.code_zone || toEdit.code || '').trim().toUpperCase();
                  if (
                    zoneDirIndex.isDuplicateZoneId(nextId, originalKey) ||
                    zoneDirIndex.isDuplicateZoneCode(nextCode, originalKey)
                  ) {
                    showToast?.(`Une zone utilise déjà l'identifiant "${nextId}".`, 'warning');
                    return;
                  }
                  const ok = onUpdateZone?.(originalKey, { ...toEdit, id_zone: nextId });
                  if (ok !== false) {
                    setToEdit(null);
                    setEditOriginalId('');
                  }
                }}
                className="space-y-3"
              >
                <div>
                  <SequentialCodePicker
                    prefix="ZONE-"
                    currentCode={toEdit.code_zone || toEdit.code || toEdit.id_zone}
                    onChangeCode={(newCode) => setToEdit((prev: any) => ({ ...prev, code_zone: newCode }))}
                    autoGeneratedCode={toEdit.code_zone || toEdit.code || toEdit.id_zone}
                    takenNumbers={takenZoneNumbers}
                    label={t('zones.modal.code_b1')}
                    disabled={true}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">{t('zones.modal.id_b2')}</label>
                  <input
                    type="text"
                    value={toEdit.id_zone || ''}
                    onChange={(e) => setToEdit({ ...toEdit, id_zone: e.target.value.toUpperCase() })}
                    required
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono font-bold text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{t('zones.modal.libelle_label')}</label>
                  <input
                    type="text"
                    value={toEdit.libelle}
                    onChange={(e) => setToEdit({ ...toEdit, libelle: e.target.value })}
                    required
                    className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">{t('zones.modal.type_label')}</label>
                  <select
                    value={toEdit.type || 'FINITION'}
                    onChange={(e) => setToEdit({ ...toEdit, type: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                  >
                    <option value="FINITION">FINITION</option>
                    <option value="DECOUPE">DECOUPE</option>
                    <option value="SUPPORT">SUPPORT</option>
                    <option value="FORMAGE">FORMAGE</option>
                    <option value="ASSEMBLAGE_FINAL">ASSEMBLAGE FINAL</option>
                    <option value="STOCK">STOCK</option>
                    <option value="AUTRE">AUTRE</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">{t('zones.modal.desc_label')}</label>
                  <textarea
                    rows={3}
                    value={toEdit.description || ''}
                    onChange={(e) => setToEdit({ ...toEdit, description: e.target.value })}
                    className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none resize-none"
                  />
                </div>

                <div className="flex gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setToEdit(null);
                      setEditOriginalId('');
                    }}
                    className="flex-1 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer"
                  >
                    {t('zones.buttons.cancel')}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    {t('zones.buttons.save')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
      {toDelete && (() => {
        const staffSnap = zoneDirIndex.getZoneStaff(toDelete.id_zone || toDelete.code_zone || '');
        const linkedMachinesCount = safeMachines.filter(
          (m) => matchesZoneValue(m.id_zone_default, toDelete, true) || matchesZoneValue(m.id_zone, toDelete, true)
        ).length;
        const linkedTechsCount = staffSnap.linkedTechsTotal;
        const linkedOpsCount = staffSnap.linkedOpsTotal;
        const linkedWhCount = safeWarehouse.filter(
          (w) => matchesZoneValue(w.id_zone, toDelete) || matchesZoneValue(w.id_zone_default, toDelete)
        ).length;
        const totalLinked = linkedMachinesCount + linkedTechsCount + linkedOpsCount + linkedWhCount;

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/55 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div
              ref={deleteDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label={t('zones.modal.delete_title')}
              tabIndex={-1}
              className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 w-full max-w-sm overflow-hidden p-5 space-y-4 outline-none"
            >
              <div className="flex flex-col items-center text-center">
                <AlertTriangle className="w-8 h-8 text-rose-600 dark:text-rose-400 mb-2" />
                <h3 className="font-bold text-lg text-slate-900 dark:text-slate-100">{t('zones.modal.delete_title')}</h3>
              </div>
              <p className="text-sm text-center text-slate-600 dark:text-slate-300">
                {t('zones.modal.delete_confirm')}
              </p>
              {totalLinked > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-xs font-semibold text-amber-800 dark:text-amber-300 space-y-1">
                  <div className="font-bold">Suppression bloquée (éléments rattachés) :</div>
                  <ul className="list-disc list-inside text-[11px] font-medium space-y-0.5 tabular-nums">
                    {linkedMachinesCount > 0 && <li>{linkedMachinesCount} machine(s)</li>}
                    {linkedTechsCount > 0 && <li>{linkedTechsCount} technicien(s)</li>}
                    {linkedOpsCount > 0 && <li>{linkedOpsCount} opérateur(s) / responsable(s)</li>}
                    {linkedWhCount > 0 && <li>{linkedWhCount} élément(s) d&apos;entrepôt</li>}
                  </ul>
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setToDelete(null)}
                  className="flex-1 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer"
                >
                  {t('zones.buttons.cancel')}
                </button>
                <button
                  type="button"
                  disabled={totalLinked > 0}
                  onClick={() => {
                    if (!canDelete || totalLinked > 0) return;
                    onDeleteZone?.(toDelete.id_zone || toDelete.code_zone);
                    setToDelete(null);
                  }}
                  className={`flex-1 h-10 rounded-xl text-white text-xs font-semibold ${
                    totalLinked > 0
                      ? 'bg-slate-300 dark:bg-slate-700 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                      : 'bg-rose-600 hover:bg-rose-700 cursor-pointer'
                  }`}
                >
                  {t('zones.buttons.delete')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Excel Formulas Preview Modal */}
      {showFormulasModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            ref={formulasDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('zones.formulas.title')}
            tabIndex={-1}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-2xl w-full p-5 space-y-4 animate-in zoom-in-95 duration-150 outline-none"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center text-purple-600 dark:text-purple-400 shrink-0">
                  <Calculator className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2">
                    <span>{t('zones.formulas.title')}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70">
                      {t('zones.formulas.sheet')}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('zones.formulas.subtitle')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowFormulasModal(false)}
                aria-label={t('zones.buttons.close')}
                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-slate-100 flex items-center justify-center transition cursor-pointer shrink-0"
                title={t('zones.buttons.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Content: 3 Formula Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              {/* Formule D: Techniciens */}
              <div className="bg-slate-50/80 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-700 flex flex-col justify-between gap-2 hover:border-blue-300 dark:hover:border-blue-700 transition">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="truncate">{t('zones.formulas.f_d_title')}</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-blue-100/80 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70 shrink-0">
                    Col. D
                  </span>
                </div>
                <div className="font-mono text-xs text-blue-800 dark:text-blue-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-blue-100 dark:border-blue-900/60">
                  =COUNTIF(Tech!D:D, [@id_zone])
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  {t('zones.formulas.f_d_desc')}
                </p>
              </div>

              {/* Formule E: Opérations */}
              <div className="bg-slate-50/80 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-700 flex flex-col justify-between gap-2 hover:border-indigo-300 dark:hover:border-indigo-700 transition">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <User className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span className="truncate">{t('zones.formulas.f_e_title')}</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-100/80 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/70 shrink-0">
                    Col. E
                  </span>
                </div>
                <div className="font-mono text-xs text-indigo-800 dark:text-indigo-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-indigo-100 dark:border-indigo-900/60">
                  =COUNTIF(Op!D:D, [@id_zone])
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  {t('zones.formulas.f_e_desc')}
                </p>
              </div>

              {/* Formule F: Machines */}
              <div className="bg-slate-50/80 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-700 flex flex-col justify-between gap-2 hover:border-emerald-300 dark:hover:border-emerald-700 transition">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 truncate">
                    <Wrench className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="truncate">{t('zones.formulas.f_f_title')}</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 shrink-0">
                    Col. F
                  </span>
                </div>
                <div className="font-mono text-xs text-emerald-800 dark:text-emerald-300 font-bold bg-white dark:bg-slate-900 p-2 rounded-lg border border-emerald-100 dark:border-emerald-900/60">
                  =COUNTIF(Mch!F:F, [@id_zone])
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                  {t('zones.formulas.f_f_desc')}
                </p>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                {t('zones.formulas.footer_note')}
              </span>
              <button
                type="button"
                onClick={() => setShowFormulasModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-black dark:hover:bg-blue-700 text-white text-xs font-bold transition shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out cursor-pointer"
              >
                {t('zones.buttons.close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </AnimatedPage>
  );
}
