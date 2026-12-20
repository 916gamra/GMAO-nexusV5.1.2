import { useState, useRef, useMemo, useEffect, useCallback, Suspense } from 'react';
import AnimatedPage from '../../components/common/AnimatedPage';
import Action3DButton from '../../components/common/Action3DButton';
import FormulasModalButton from '../../components/common/FormulasModalButton';
import PageHeaderIcon from '../../components/common/PageHeaderIcon';
import CustomSelect from '../../components/common/CustomSelect';
import GmaoIndustrialDataGrid from '../../components/common/GmaoIndustrialDataGrid';
import { Engine } from '../../components/common/icons/Engine';
import { CubeIcon } from '../../components/common/icons/CubeIcon';
import { SpokeIcon } from '../../components/common/icons/SpokeIcon';
import { useI18n } from '../../../i18n/I18nContext';
import { usePermission } from '../../components/common/PermissionGate';
import {
  Search,
  ArrowRight,
  Trash2,
  Edit2,
  Warehouse,
  SlidersHorizontal,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  RotateCcw,
  X,
  Calculator,
  MoreVertical,
  Tag,
  FileSpreadsheet,
  Boxes,
  FolderTree,
  AlertTriangle,
  CalendarClock,
} from 'lucide-react';
import { exportTypeBCsv } from '../../../utils/safeExcelExport';
import { lazyWithRetry } from '../../../utils/lazyWithRetry';
import { useModalDialogA11y } from '../../hooks/useModalDialogA11y';
import {
  buildCompTemplateStatsIndex,
  getCompTemplateRecordId,
} from '../../../domain/warehouse/entrepotLookupIndex';

const CompTemplatePmPlanModal = lazyWithRetry(
  () => import('./components/CompTemplatePmPlanModal'),
  'CompTemplatePmPlanModal'
);

export interface CompTemplateViewProps {
  compGroups?: any[];
  compTemplates?: any[];
  compFamilies?: any[];
  warehouseItems?: any[];
  groupFilter?: string;
  setGroupFilter?: (val: string) => void;
  compTemplateGroupFilter?: string;
  setCompTemplateGroupFilter?: (val: string) => void;
  compTemplateFamilyFilter?: string;
  setCompTemplateFamilyFilter?: (val: string) => void;
  quickCreateFamily?: string | null;
  setQuickCreateFamily?: (val: string | null) => void;
  onReturnToFamilies?: () => void;
  onAddCompTemplate?: (tpl: any) => boolean | void;
  onUpdateCompTemplate?: (id: string, tpl: any) => void;
  onDeleteCompTemplate?: (id: string) => void;
  onNavigateToCompFamilies?: (familyId: string) => void;
  onNavigateToEntrepotByTemplate?: (templateId: string, familyId?: string) => void;
  _onNavigateToQuickSortie?: (...args: any[]) => void;
  onNavigateToCompGroups?: () => void;
}

export default function CompTemplateView({
  compGroups = [],
  compTemplates = [],
  compFamilies = [],
  warehouseItems = [],
  groupFilter = '',
  setGroupFilter,
  compTemplateGroupFilter = '',
  setCompTemplateGroupFilter,
  compTemplateFamilyFilter = '',
  setCompTemplateFamilyFilter,
  quickCreateFamily,
  setQuickCreateFamily,
  onReturnToFamilies,
  onAddCompTemplate,
  onUpdateCompTemplate,
  onDeleteCompTemplate,
  onNavigateToCompFamilies,
  onNavigateToEntrepotByTemplate,
  _onNavigateToQuickSortie,
  onNavigateToCompGroups,
}: CompTemplateViewProps) {
  const { t } = useI18n();
  const canCreateStock = usePermission('stock.create');
  const canEditStock = usePermission('stock.edit');
  const canDeleteStock = usePermission('stock.delete');
  const [search, setSearch] = useState('');
  const [internalGroupFilter, setInternalGroupFilter] = useState('');
  const activeGroupFilter =
    compTemplateGroupFilter !== undefined && setCompTemplateGroupFilter
      ? compTemplateGroupFilter
      : groupFilter !== undefined && setGroupFilter
      ? groupFilter
      : internalGroupFilter;
  const setActiveGroupFilter = setCompTemplateGroupFilter || setGroupFilter || setInternalGroupFilter;

  const [showAddModal, setShowAddModal] = useState(false);
  const [showFormulasModal, setShowFormulasModal] = useState(false);
  const [toEdit, setToEdit] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [pmPlanTemplate, setPmPlanTemplate] = useState(null);
  const [activeActionMenuId, setActiveActionMenuId] = useState(null);
  const [sortField, setSortField] = useState('id_templates');
  const [sortOrder, setSortOrder] = useState('asc');
  const [showSortMenu, setShowSortMenu] = useState(false);
  const sortMenuRef = useRef(null);
  const addDialogRef = useRef<HTMLDivElement | null>(null);
  const editDialogRef = useRef<HTMLDivElement | null>(null);
  const deleteDialogRef = useRef<HTMLDivElement | null>(null);
  const formulasDialogRef = useRef<HTMLDivElement | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setCurrentPage(1);
  }, [search, activeGroupFilter, compTemplateFamilyFilter, sortField, sortOrder]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (!event.target.closest('.action-menu-container')) {
        setActiveActionMenuId(null);
      }
      if (sortMenuRef.current && !sortMenuRef.current.contains(event.target)) {
        setShowSortMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Form state
  const [form, setForm] = useState({
    id_templates: '',
    libelle: '',
    id_family: '',
    mode_reparation_defaut: 'NON_DEFINI',
    tension_nominale: '',
    courant_nominal_a: '',
    indice_protection: '',
    type_fixation: '',
  });

  const handleFamilySelect = useCallback(
    (selectedFamily) => {
      if (!selectedFamily) return;
      const cleanFamily = selectedFamily.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const prefix = cleanFamily.startsWith('FAM')
        ? 'TPL-' + cleanFamily.replace('FAM', '')
        : 'TPL-' + cleanFamily;

      let maxIndex = 0;
      compTemplates.forEach((t) => {
        const tFamily = t.id_family || '';
        const tid = String(t.id_templates || '');
        if (
          tFamily.toLowerCase() === selectedFamily.toLowerCase() ||
          tid.toUpperCase().startsWith(prefix)
        ) {
          const match = tid.match(/\d+$/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (num > maxIndex) maxIndex = num;
          }
        }
      });

      const nextNumber = maxIndex + 1;
      const generatedCode = `${prefix}-${String(nextNumber).padStart(2, '0')}`;

      setForm((prev) => ({
        ...prev,
        id_family: selectedFamily,
        id_templates: generatedCode,
      }));
    },
    [compTemplates]
  );

  useEffect(() => {
    if (quickCreateFamily && canCreateStock) {
      handleFamilySelect(quickCreateFamily);
      setShowAddModal(true);
    }
  }, [quickCreateFamily, handleFamilySelect, canCreateStock]);

  const handleCloseAddModal = useCallback(() => {
    setShowAddModal(false);
    setFormError('');
    if (quickCreateFamily) {
      if (setQuickCreateFamily) setQuickCreateFamily(null);
      if (onReturnToFamilies) onReturnToFamilies();
    }
  }, [quickCreateFamily, setQuickCreateFamily, onReturnToFamilies]);

  useModalDialogA11y({
    open: showAddModal,
    onClose: handleCloseAddModal,
    dialogRef: addDialogRef,
  });
  useModalDialogA11y({
    open: Boolean(toEdit),
    onClose: () => setToEdit(null),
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

  // Single-pass O(G + F + T + W) lookup & count index
  const templateIndex = useMemo(
    () => buildCompTemplateStatsIndex(compGroups, compFamilies, warehouseItems),
    [compGroups, compFamilies, warehouseItems]
  );

  const familyCountByGroupKey = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of compFamilies) {
      if (!f?.id_groupe) continue;
      counts.set(f.id_groupe, (counts.get(f.id_groupe) || 0) + 1);
    }
    return counts;
  }, [compFamilies]);

  const templateCountByFamilyId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tpl of compTemplates) {
      if (!tpl?.id_family) continue;
      counts.set(tpl.id_family, (counts.get(tpl.id_family) || 0) + 1);
    }
    return counts;
  }, [compTemplates]);

  // Scoped families based on active group
  const availableFamilies = useMemo(() => {
    if (!activeGroupFilter || activeGroupFilter === 'ALL') {
      return compFamilies;
    }
    const activeGroupObj = templateIndex.groupByKey.get(activeGroupFilter);
    return compFamilies.filter(
      (f) =>
        f.id_groupe === activeGroupFilter ||
        (activeGroupObj?.code !== undefined && activeGroupObj.code === f.id_groupe)
    );
  }, [compFamilies, activeGroupFilter, templateIndex.groupByKey]);

  // Filter
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const activeGroupObj =
      activeGroupFilter && activeGroupFilter !== 'ALL'
        ? templateIndex.groupByKey.get(activeGroupFilter)
        : undefined;
    return compTemplates.filter((t) => {
      const matchSearch =
        !q ||
        t.id_templates?.toLowerCase().includes(q) ||
        t.libelle?.toLowerCase().includes(q) ||
        t.id_family?.toLowerCase().includes(q);

      const matchFamily = !compTemplateFamilyFilter || t.id_family === compTemplateFamilyFilter;

      const familyObj = t.id_family ? templateIndex.familyById.get(t.id_family) : undefined;
      const matchGroup =
        !activeGroupFilter ||
        activeGroupFilter === 'ALL' ||
        familyObj?.id_groupe === activeGroupFilter ||
        (activeGroupObj?.code !== undefined && activeGroupObj.code === familyObj?.id_groupe) ||
        (activeGroupObj?.id_groupe !== undefined && activeGroupObj.id_groupe === familyObj?.id_groupe);

      return matchSearch && matchFamily && matchGroup;
    });
  }, [compTemplates, search, compTemplateFamilyFilter, activeGroupFilter, templateIndex]);

  // Sort
  const sortedData = useMemo(() => {
    if (!sortField) return filtered;
    return [...filtered].sort((a, b) => {
      let valA = a[sortField] || '';
      let valB = b[sortField] || '';
      if (sortField === 'groupe') {
        valA = (a.id_family ? templateIndex.familyById.get(a.id_family)?.id_groupe : '') || '';
        valB = (b.id_family ? templateIndex.familyById.get(b.id_family)?.id_groupe : '') || '';
      } else if (sortField === 'warehouse_count') {
        const idA = getCompTemplateRecordId(a);
        const idB = getCompTemplateRecordId(b);
        valA = templateIndex.warehouseCountByTemplateId.get(idA) || 0;
        valB = templateIndex.warehouseCountByTemplateId.get(idB) || 0;
      }
      if (typeof valA === 'string') valA = valA.toLowerCase();
      if (typeof valB === 'string') valB = valB.toLowerCase();
      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filtered, sortField, sortOrder, templateIndex]);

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
      return <ArrowUpDown className="w-3 h-3 text-slate-300 dark:text-slate-600 group-hover:text-slate-500 dark:group-hover:text-slate-300 transition shrink-0" />;
    }
    return sortOrder === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-teal-700 dark:text-teal-400 shrink-0 font-bold" />
    ) : (
      <ArrowDown className="w-3 h-3 text-teal-700 dark:text-teal-400 shrink-0 font-bold" />
    );
  };

  const getSortFieldLabel = (field) => {
    switch (field) {
      case 'id_templates':
        return t('components.template.col_id', 'Code Template');
      case 'groupe':
        return t('components.template.col_group', 'Groupe');
      case 'libelle':
        return t('components.template.col_libelle', 'Libellé / Modèle');
      case 'id_family':
        return t('components.template.col_family', 'Famille');
      case 'warehouse_count':
        return t('components.template.col_warehouse', 'Entrepôt');
      default:
        return field?.toUpperCase() || '';
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canCreateStock) return;
    setFormError('');
    const cleanId = form.id_templates.trim().toUpperCase();
    const cleanLibelle = form.libelle.trim();
    if (!cleanId || !cleanLibelle || !form.id_family) {
      setFormError('Le code template, le libellé et la famille parente sont obligatoires.');
      return;
    }
    if (
      compTemplates.some(
        (tpl) => String(tpl.id_templates || '').trim().toUpperCase() === cleanId
      )
    ) {
      setFormError(`Le code template "${cleanId}" existe déjà.`);
      return;
    }
    const created = onAddCompTemplate?.({
      ...form,
      id_templates: cleanId,
      libelle: cleanLibelle,
      mode_reparation_defaut: form.mode_reparation_defaut || 'NON_DEFINI',
      tension_nominale: String(form.tension_nominale || '').trim() || undefined,
      courant_nominal_a: String(form.courant_nominal_a || '').trim() || undefined,
      indice_protection: String(form.indice_protection || '').trim() || undefined,
      type_fixation: String(form.type_fixation || '').trim() || undefined,
    });
    if (created === false) return;
    setForm({
      id_templates: '',
      libelle: '',
      id_family: '',
      mode_reparation_defaut: 'NON_DEFINI',
      tension_nominale: '',
      courant_nominal_a: '',
      indice_protection: '',
      type_fixation: '',
    });
    setFormError('');
    if (quickCreateFamily && setQuickCreateFamily) {
      setQuickCreateFamily(null);
    }
    setShowAddModal(false);
  };

  const handleExportExcel = () => {
    const headers = [
      'ID Désignation',
      'Libellé Désignation',
      'Type Parent',
      'Mode Réparation Défaut',
      'Tension Nominale',
      'Courant Nominal (A)',
      'Indice Protection (IP)',
      'Type Fixation',
      'Nb Composants Entrepôt',
    ];
    const rows = filtered.map((tItem) => {
      const tplId = getCompTemplateRecordId(tItem);
      return [
        tItem.id_templates || '',
        tItem.libelle || '',
        tItem.id_family || '',
        tItem.mode_reparation_defaut || 'NON_DEFINI',
        tItem.tension_nominale || tItem.specs?.V || tItem.specs?.alimentation || '',
        tItem.courant_nominal_a || tItem.specs?.A || tItem.specs?.courant || '',
        tItem.indice_protection || '',
        tItem.type_fixation || '',
        templateIndex.warehouseCountByTemplateId.get(tplId) || 0,
      ];
    });
    exportTypeBCsv({
      filename: `GMAO_Templates_Composants_TypeB_${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows,
    });
  };

  const templateColumns = useMemo(
    () => [
      {
        key: 'id_templates',
        label: t('components.template.col_id', 'ID DÉSIGNATION'),
        colLetter: 'A',
        icon: Tag,
        sortable: true,
        render: (item) => {
          const templateId = item.id_templates || item.id_template || item.id_comp_template || '';
          return (
            <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 font-mono font-bold text-xs">
              {templateId}
            </span>
          );
        },
      },
      {
        key: 'groupe',
        label: t('components.template.col_group', 'GROUPE (NIV 1)'),
        colLetter: '',
        icon: Boxes,
        sortable: true,
        render: (item) => {
          const fam = item.id_family ? templateIndex.familyById.get(item.id_family) : undefined;
          return fam?.id_groupe ? (
            <button
              type="button"
              onClick={() => {
                setActiveGroupFilter(fam.id_groupe);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 text-xs font-bold transition cursor-pointer shadow-2xs"
              title={`Filtrer sur le groupe ${fam.id_groupe}`}
            >
              <Boxes className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>{fam.id_groupe}</span>
            </button>
          ) : (
            <span className="text-slate-400 font-mono text-xs italic">—</span>
          );
        },
      },
      {
        key: 'libelle',
        label: t('components.template.col_libelle', 'MODÈLE / LIBELLÉ'),
        colLetter: 'B',
        icon: CubeIcon,
        sortable: true,
        render: (item) => {
          const effTension = item.tension_nominale || item.specs?.V || item.specs?.alimentation || '';
          const effCourant = item.courant_nominal_a || item.specs?.A || item.specs?.courant || '';
          const effIp = item.indice_protection || '';
          const effFix = item.type_fixation || '';
          const effMode = item.mode_reparation_defaut && item.mode_reparation_defaut !== 'NON_DEFINI' ? item.mode_reparation_defaut : '';
          return (
            <div className="space-y-1">
              <span className="font-semibold text-slate-800 text-[13px] block">
                {item.libelle}
              </span>
              {(effMode || effTension || effCourant || effIp || effFix) && (
                <div className="flex flex-wrap items-center gap-1">
                  {effMode && (
                    <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-mono font-bold text-[10px]" title="Mode de réparation par défaut">
                      {effMode}
                    </span>
                  )}
                  {effTension && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-mono text-[10px]" title="Tension nominale">
                      U: {effTension}
                    </span>
                  )}
                  {effCourant && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono text-[10px]" title="Courant nominal">
                      I: {String(effCourant).endsWith('A') ? effCourant : `${effCourant}A`}
                    </span>
                  )}
                  {effIp && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[10px]" title="Indice de protection">
                      {effIp}
                    </span>
                  )}
                  {effFix && (
                    <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 font-mono text-[10px]" title="Type de fixation">
                      Fix: {effFix}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        },
      },
      {
        key: 'id_family',
        label: t('components.template.col_family', 'FAMILLE (NIV 2)'),
        colLetter: 'C',
        icon: SpokeIcon,
        sortable: true,
        render: (item) => {
          const fam = item.id_family ? templateIndex.familyById.get(item.id_family) : undefined;
          return (
            <button
              type="button"
              onClick={() =>
                onNavigateToCompFamilies && onNavigateToCompFamilies(item.id_family)
              }
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-semibold transition cursor-pointer"
              title={t('components.template.view_type_title', 'Voir le type de composants')}
            >
              <Engine className="w-3 h-3 text-teal-600 dark:text-teal-400 animate-pulse-slow" />
              <span className="font-mono">{item.id_family}</span>
              {fam && <span className="text-slate-500 dark:text-slate-400 font-normal"> ({fam.libelle})</span>}
            </button>
          );
        },
      },
      {
        key: 'warehouse_count',
        label: t('components.template.col_warehouse', 'COMPOSANTS EN ENTREPÔT'),
        colLetter: 'D',
        icon: Warehouse,
        sortable: true,
        render: (item) => {
          const templateId = getCompTemplateRecordId(item);
          const cCount = templateIndex.warehouseCountByTemplateId.get(templateId) || 0;
          return (
            <button
              type="button"
              onClick={() =>
                onNavigateToEntrepotByTemplate &&
                onNavigateToEntrepotByTemplate(templateId, item.id_family)
              }
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800/60 text-xs font-semibold tabular-nums transition group shadow-2xs cursor-pointer"
              title={t('components.template.filter_warehouse_title', 'Filtrer Entrepôt sur cette désignation de composant')}
            >
              <Warehouse className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{cCount} {t('components.template.component_unit', 'composants')}</span>
              <ArrowRight className="w-3 h-3 text-emerald-600 dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform" />
            </button>
          );
        },
      },
      {
        key: 'pm_standard',
        label: 'PLAN PM & SLOTS (EN 13306)',
        colLetter: 'E',
        icon: CalendarClock,
        sortable: false,
        render: (item) => {
          const pmCount = Array.isArray(item.default_pm_tasks) ? item.default_pm_tasks.length : 0;
          const slotCount = Array.isArray(item.default_pdr_slots) ? item.default_pdr_slots.length : 0;
          return (
            <button
              type="button"
              onClick={() => setPmPlanTemplate(item)}
              data-testid={`btn-open-pm-plan-${item.id_templates || item.id_template || item.id}`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold transition cursor-pointer shadow-2xs ${
                pmCount > 0 || slotCount > 0
                  ? 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200'
              }`}
              title="Configurer le Plan PM Standard (EN 13306), Slots PDR & Master Update"
            >
              <CalendarClock className="w-3.5 h-3.5 text-indigo-600" />
              <span>PM: {pmCount}</span>
              <span className="text-slate-300">·</span>
              <span>Slots: {slotCount}</span>
            </button>
          );
        },
      },
      {
        key: 'actions',
        label: '•••',
        colLetter: '',
        align: 'center',
        render: (item) => {
          const templateId = item.id_templates || item.id_template || item.id_comp_template || '';
          return (
            <div className="relative inline-flex items-center justify-center action-menu-container">
              <div className="inline-flex rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    if (onNavigateToEntrepotByTemplate) {
                      onNavigateToEntrepotByTemplate(templateId, item.id_family);
                    }
                  }}
                  className="p-1.5 bg-white hover:bg-slate-100/80 text-slate-800 hover:text-black transition flex items-center justify-center cursor-pointer border-r border-slate-200"
                  title="Filtrer l'entrepôt sur cette désignation de composant"
                >
                  <Warehouse className="w-3.5 h-3.5 text-slate-900" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveActionMenuId(activeActionMenuId === templateId ? null : templateId);
                  }}
                  className={`p-1.5 hover:bg-slate-100 transition cursor-pointer ${
                    activeActionMenuId === templateId
                      ? 'bg-slate-100 text-teal-700 font-bold'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                  title="Actions et options"
                >
                  <MoreVertical className="w-3.5 h-3.5" />
                </button>
              </div>

              {activeActionMenuId === templateId && (
                <div className="absolute right-0 top-full mt-1.5 w-60 bg-white rounded-2xl shadow-xl border border-slate-200 p-2 z-50 text-left animate-in fade-in slide-in-from-top-2 duration-150 space-y-1">
                  <div className="px-3 py-2 border-b border-slate-100 mb-1 bg-slate-50/80 rounded-xl">
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Actions Désignation Composant
                    </div>
                    <div className="font-mono font-bold text-xs text-slate-800 truncate mt-0.5">
                      {templateId}
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveActionMenuId(null);
                        setPmPlanTemplate(item);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold text-indigo-800 hover:bg-indigo-50 flex items-center gap-2 transition cursor-pointer group"
                    >
                      <CalendarClock className="w-3.5 h-3.5 text-indigo-600 group-hover:scale-110 transition-transform" />
                      <span>Plan PM Standard &amp; Master Update</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveActionMenuId(null);
                        if (onNavigateToEntrepotByTemplate) {
                          onNavigateToEntrepotByTemplate(templateId, item.id_family);
                        }
                      }}
                      className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:text-teal-700 hover:bg-teal-50 flex items-center gap-2 transition cursor-pointer group"
                    >
                      <Warehouse className="w-3.5 h-3.5 text-teal-600 group-hover:scale-110 transition-transform" />
                      <span>Filtrer l'Entrepôt</span>
                    </button>
                    {canEditStock && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveActionMenuId(null);
                          setToEdit({ ...item });
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:text-indigo-700 hover:bg-indigo-50 flex items-center gap-2 transition cursor-pointer group"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-indigo-600 group-hover:scale-110 transition-transform" />
                        <span>Modifier la Désignation</span>
                      </button>
                    )}
                    {canDeleteStock && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveActionMenuId(null);
                          setToDelete(item);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 transition cursor-pointer group"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-500 group-hover:scale-110 transition-transform" />
                        <span>Supprimer du Référentiel</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        },
      },
    ],
    [t, templateIndex, activeActionMenuId, onNavigateToEntrepotByTemplate, onNavigateToCompFamilies, setActiveGroupFilter, canEditStock, canDeleteStock]
  );

  return (
    <AnimatedPage className="space-y-4">
      {/* Top Banner */}
      <div className="bg-white dark:bg-[#14171f] p-5 md:p-6 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative overflow-hidden group/header">
        <div className="absolute -top-12 -right-12 w-48 h-48 bg-indigo-500/5 rounded-full blur-2xl pointer-events-none group-hover/header:bg-indigo-500/10 transition-colors duration-500" />

        <div className="min-w-0 flex-1 flex items-start sm:items-center gap-3.5 relative">
          <PageHeaderIcon icon={CubeIcon} colorClass="text-indigo-700 dark:text-indigo-400" />
          <div className="min-w-0">
            <h2 className="text-xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
              {t('components.template.title', "Désignations de Composants d'Entrepôt")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-3xl leading-relaxed">
              {t('components.template.subtitle', 'Modèles et spécifications standardisés des sous-systèmes stockés en entrepôt rattachés aux Types de Composants.')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 relative">
          <FormulasModalButton
            onClick={() => setShowFormulasModal(true)}
            title={t('components.template.formulas_button', 'Formules Excel (Désignations Composants)')}
          />

          {canCreateStock && (
            <Action3DButton
              variant="circle"
              color="purple"
              icon={CubeIcon}
              showAddBadge={true}
              onClick={() => {
                setFormError('');
                const defaultFamily =
                  compTemplateFamilyFilter || availableFamilies[0]?.id_family || compFamilies[0]?.id_family || '';
                let maxIdx = 0;
                compTemplates.forEach((tpl) => {
                  const m = String(tpl.id_templates || '').match(/(\d+)$/);
                  if (m) {
                    const n = parseInt(m[1], 10);
                    if (n > maxIdx) maxIdx = n;
                  }
                });
                const nextIdx = Math.max(maxIdx, compTemplates.length) + 1;
                setForm({
                  id_templates: `TPL-CMP${String(nextIdx).padStart(2, '0')}`,
                  libelle: '',
                  id_family: defaultFamily,
                  mode_reparation_defaut: 'NON_DEFINI',
                  tension_nominale: '',
                  courant_nominal_a: '',
                  indice_protection: '',
                  type_fixation: '',
                });
                if (defaultFamily) {
                  handleFamilySelect(defaultFamily);
                }
                setShowAddModal(true);
              }}
              title={t('components.template.add_button', 'Nouvelle Désignation')}
            />
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="relative z-30 bg-white dark:bg-[#14171f] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out space-y-4">
        {/* Header Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="nexus-icon-box w-8 h-8 rounded-xl flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  {t('components.template.filter_title', 'Filtres & Recherche Avancée')}
                </span>
                <span className="bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 rounded-lg text-[11px] font-bold border border-amber-200/70 dark:border-amber-800/60 shadow-2xs font-mono tabular-nums">
                  {filtered.length} / {compTemplates.length}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                {t('components.template.filter_subtitle', 'Référentiel des Modèles & Désignations de Composants Entrepôt • Colonnes A → E')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Export Excel Button */}
            <button
              onClick={handleExportExcel}
              className="h-8 px-3 rounded-xl border border-emerald-200/80 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
              title={`${t('common.export_excel_title', 'Exporter le tableau vers Excel / CSV')} — Type B : Export externe (non réimportable)`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>{t('components.template.export_excel', 'Export Excel')} (Type B)</span>
            </button>

            {/* Circular Reset Button */}
            {(search || (activeGroupFilter && activeGroupFilter !== 'ALL') || compTemplateFamilyFilter || sortField !== 'id_templates' || sortOrder !== 'asc') && (
              <button
                onClick={() => {
                  setSearch('');
                  setActiveGroupFilter('');
                  setCompTemplateFamilyFilter && setCompTemplateFamilyFilter('');
                  setSortField('id_templates');
                  setSortOrder('asc');
                }}
                title={t('components.template.reset_filters', 'Réinitialiser tous les filtres actifs')}
                className="w-8 h-8 rounded-full border border-rose-200/80 bg-rose-50 hover:bg-rose-100 text-rose-700 transition flex items-center justify-center cursor-pointer shadow-2xs active:scale-95 animate-in fade-in shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Active Group / Family Filter Notification Banner */}
        {((activeGroupFilter && activeGroupFilter !== 'ALL') || compTemplateFamilyFilter) && (
          <div className="flex items-center justify-between px-4 py-2.5 bg-indigo-50/90 border border-indigo-200/90 rounded-2xl text-xs text-indigo-900 animate-in fade-in shadow-2xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shadow-2xs">
                <Boxes className="w-3.5 h-3.5" />
              </span>
              <span>
                {t('common.filtered_display', 'Affichage filtré :')}
                {activeGroupFilter && activeGroupFilter !== 'ALL' && (
                  <> Groupe <strong className="font-mono font-bold text-indigo-950 px-1.5 py-0.5 rounded bg-white border border-indigo-200 mx-1">{activeGroupFilter}</strong></>
                )}
                {compTemplateFamilyFilter && (
                  <> • Famille <strong className="font-mono font-bold text-indigo-950 px-1.5 py-0.5 rounded bg-white border border-indigo-200 mx-1">{compTemplateFamilyFilter}</strong></>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {onNavigateToCompGroups && (
                <button
                  onClick={() => onNavigateToCompGroups()}
                  className="px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:text-indigo-900 hover:bg-white/80 rounded-lg transition cursor-pointer flex items-center gap-1 border border-indigo-200/60"
                >
                  <FolderTree className="w-3 h-3" />
                  <span>{t('components.template.all_groups', 'Tous les Groupes')}</span>
                </button>
              )}
              <button
                onClick={() => {
                  setActiveGroupFilter('');
                  setCompTemplateFamilyFilter && setCompTemplateFamilyFilter('');
                }}
                className="p-1 hover:bg-indigo-200/60 text-indigo-600 hover:text-indigo-900 rounded-full transition cursor-pointer"
                title={t('common.remove_filters', 'Supprimer les filtres de hiérarchie')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          {/* Search */}
          <div className="w-full">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-800">
                {t('components.template.search_label', 'RECHERCHE LIBRE')}
              </label>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs">
                {t('components.template.search_fields', 'Col. A + B')}
              </span>
            </div>
            <div className="relative flex items-center">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-md bg-amber-100 border border-amber-300/80 flex items-center justify-center text-amber-700 shadow-2xs pointer-events-none z-10">
                <Search className="w-3 h-3" />
              </span>
              <input
                type="text"
                placeholder={t('components.template.search_placeholder', 'Rechercher désignation, modèle...')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-10 pl-9 pr-8 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer z-10"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Groupe Parent (Niv 1) CustomSelect */}
          <div className="w-full">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-800">
                {t('components.template.group_label', 'GROUPE COMPOSANT (NIV 1)')}
              </label>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs">
                {t('components.template.level1_badge', 'Niveau 1')}
              </span>
            </div>
            <CustomSelect
              value={activeGroupFilter || 'ALL'}
              onChange={(val) => {
                setActiveGroupFilter(val === 'ALL' ? '' : val);
                if (compTemplateFamilyFilter && val !== 'ALL') {
                  const currFam = templateIndex.familyById.get(compTemplateFamilyFilter);
                  if (currFam && currFam.id_groupe !== val) {
                    setCompTemplateFamilyFilter && setCompTemplateFamilyFilter('');
                  }
                }
              }}
              prefixIcon={
                <span className="w-5 h-5 rounded-md bg-amber-100 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-800/60 flex items-center justify-center text-amber-700 dark:text-amber-400 shadow-2xs shrink-0">
                  <Boxes className="w-3 h-3" />
                </span>
              }
              options={[
                {
                  value: 'ALL',
                  label: `${t('components.template.group_select_all', 'Tous les Groupes')} (${compGroups.length})`,
                  badge: `${compTemplates.length}`,
                  badgeColor: 'bg-slate-100 text-slate-700 font-bold',
                },
                ...compGroups.map((g, gIdx) => {
                  const grpCode = g.code || g.id || `grp-${gIdx}`;
                  const byCode = familyCountByGroupKey.get(grpCode) || 0;
                  const byId = g.id && g.id !== grpCode ? familyCountByGroupKey.get(g.id) || 0 : 0;
                  const famCount = byCode + byId;
                  return {
                    value: grpCode,
                    label: `${grpCode} - ${g.name || g.libelle}`,
                    badge: `${famCount} fam`,
                    badgeColor: 'bg-amber-50 text-amber-800 font-bold',
                  };
                }),
              ]}
            />
          </div>

          {/* Family CustomSelect (Niv 2) */}
          <div className="w-full">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                {t('components.template.family_label', 'FAMILLE COMPOSANT (NIV 2)')}
              </label>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shadow-2xs">
                Col. C
              </span>
            </div>
            <CustomSelect
              value={compTemplateFamilyFilter || 'ALL'}
              onChange={(val) =>
                setCompTemplateFamilyFilter && setCompTemplateFamilyFilter(val === 'ALL' ? '' : val)
              }
              prefixIcon={
                <span className="w-5 h-5 rounded-md bg-amber-100 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-800/60 flex items-center justify-center text-amber-700 dark:text-amber-400 shadow-2xs shrink-0">
                  <SpokeIcon className="w-3 h-3" />
                </span>
              }
              options={[
                {
                  value: 'ALL',
                  label: `${t('components.template.family_select_all', 'Toutes les familles')} (${availableFamilies.length})`,
                  badge: `${compTemplates.length}`,
                  badgeColor: 'bg-slate-100 text-slate-700 font-bold',
                },
                ...availableFamilies.map((f, fIdx) => {
                  const count = templateCountByFamilyId.get(f.id_family) || 0;
                  return {
                    value: f.id_family || `fam-${fIdx}`,
                    label: `${f.id_family || ''} - ${f.libelle || ''}`,
                    badge: `${count}`,
                    badgeColor: 'bg-amber-50 text-amber-800 font-bold',
                  };
                }),
              ]}
            />
          </div>

          {/* Sort Dropdown */}
          <div className="w-full relative" ref={sortMenuRef}>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                {t('components.template.sort_label', 'TRI DES ENREGISTREMENTS')}
              </label>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shadow-2xs">
                {sortOrder === 'asc' ? t('common.filters.order_asc', 'Ordre A-Z') : t('common.filters.order_desc', 'Ordre Z-A')}
              </span>
            </div>
            <button
              type="button"
              aria-expanded={showSortMenu}
              onClick={() => setShowSortMenu(!showSortMenu)}
              className={`w-full h-10 px-3 rounded-xl border text-xs font-semibold transition flex items-center justify-between cursor-pointer ${
                showSortMenu || sortField !== 'id_templates' || sortOrder !== 'asc'
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700 ring-1 ring-amber-200 dark:ring-amber-800/60 shadow-2xs'
                  : 'bg-slate-50 dark:bg-slate-900/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-md bg-amber-100 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-800/60 flex items-center justify-center text-amber-700 dark:text-amber-400 shadow-2xs shrink-0">
                  <ArrowUpDown className="w-3 h-3" />
                </span>
                <span>
                  {t('common.filters.sort_prefix', 'Tri :')} <b className="font-semibold text-slate-900 dark:text-slate-100">{getSortFieldLabel(sortField)}</b> ({sortOrder === 'asc' ? t('common.filters.order_asc_short', 'A→Z') : t('common.filters.order_desc_short', 'Z→A')})
                </span>
              </div>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${showSortMenu ? 'rotate-180' : ''}`}
              />
            </button>

            {showSortMenu && (
              <div className="absolute left-0 right-0 mt-2 bg-white dark:bg-[#1a1e28] rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl z-50 p-3 space-y-2 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200 font-semibold">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    {t('common.filters.sort_by', 'Trier par')}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1 text-xs">
                  <button
                    onClick={() => {
                      if (sortField === 'id_templates') {
                        setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                      } else {
                        setSortField('id_templates');
                        setSortOrder('asc');
                      }
                    }}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg font-medium transition cursor-pointer ${
                      sortField === 'id_templates'
                        ? 'bg-amber-50 text-amber-800 font-bold'
                        : 'hover:bg-slate-50 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{t('components.template.sort_id', 'ID Désignation (A)')}</span>
                    {sortField === 'id_templates' &&
                      (sortOrder === 'asc' ? (
                        <ArrowUp className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      ) : (
                        <ArrowDown className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      ))}
                  </button>

                  <button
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
                        ? 'bg-amber-50 text-amber-800 font-bold'
                        : 'hover:bg-slate-50 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{t('components.template.sort_libelle', 'Libellé / Modèle (B)')}</span>
                    {sortField === 'libelle' &&
                      (sortOrder === 'asc' ? (
                        <ArrowUp className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      ) : (
                        <ArrowDown className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      ))}
                  </button>

                  <button
                    onClick={() => {
                      if (sortField === 'id_family') {
                        setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                      } else {
                        setSortField('id_family');
                        setSortOrder('asc');
                      }
                    }}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg font-medium transition cursor-pointer ${
                      sortField === 'id_family'
                        ? 'bg-amber-50 text-amber-800 font-bold'
                        : 'hover:bg-slate-50 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{t('components.template.sort_family', 'Type de Composant (C)')}</span>
                    {sortField === 'id_family' &&
                      (sortOrder === 'asc' ? (
                        <ArrowUp className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      ) : (
                        <ArrowDown className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      ))}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Active Filter Chips */}
        {(search || (activeGroupFilter && activeGroupFilter !== 'ALL') || compTemplateFamilyFilter) && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{t('common.filters.active_filters', 'Filtres actifs :')}</span>
            {activeGroupFilter && activeGroupFilter !== 'ALL' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                <Boxes className="w-3 h-3 text-amber-600" />
                {t('common.group', 'Groupe')} : {activeGroupFilter}
                <button
                  onClick={() => setActiveGroupFilter('')}
                  className="hover:bg-amber-200/60 p-0.5 rounded-full transition cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {compTemplateFamilyFilter && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                <Tag className="w-3 h-3 text-amber-600" />
                {t('common.family', 'Famille')} : {compTemplateFamilyFilter}
                <button
                  onClick={() => setCompTemplateFamilyFilter && setCompTemplateFamilyFilter('')}
                  className="hover:bg-amber-200/60 p-0.5 rounded-full transition cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {search && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                <Search className="w-3 h-3 text-amber-600" />
                {t('common.filters.search_prefix', 'Recherche :')} &quot;{search}&quot;
                <button
                  onClick={() => setSearch('')}
                  className="hover:bg-amber-200/60 p-0.5 rounded-full transition cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Unified Industrial Data Grid */}
      <GmaoIndustrialDataGrid
        title={t('components.template.grid_title', 'Tableau Désignations de Composants (Entrepôt)')}
        icon={<CubeIcon className="w-4 h-4 text-teal-600" />}
        excelMapping="id_templates (A) | groupe | libelle (B) | id_family (C) | warehouse_items (D)"
        bannerColor="slate"
        columns={templateColumns}
        data={displayedData}
        sortField={sortField}
        sortOrder={sortOrder}
        onSort={handleSort}
        renderSortIcon={renderSortIcon}
        startIndex={startIndex}
        showRowNumber={true}
        emptyIcon={<CubeIcon className="w-8 h-8 text-slate-300" />}
        emptyMessage={t('components.template.empty', 'Aucune désignation de composant trouvée')}
        pagination={{
          currentPage,
          setCurrentPage,
          pageSize,
          setPageSize,
          totalItems,
          pageSizeOptions: [25, 50, 100, 200, 0],
          color: 'teal',
          itemLabel: t('components.template.item_label', 'désignations'),
        }}
      />

      {/* Add Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            ref={addDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('components.template.add_title', 'Nouveau Template de Composant')}
            tabIndex={-1}
            className="bg-white dark:bg-[#14171f] rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150 focus:outline-none"
          >
            <h3 className="font-bold text-base text-slate-900 dark:text-slate-100 mb-1">
              {t('components.template.add_title', 'Nouveau Template de Composant')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              {t('components.template.add_desc', 'Modèle et gabarit technique de composant rattaché à une famille.')}
            </p>
            {formError && (
              <div className="mb-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t('components.template.code_label', 'Code Template (ex: TPL-MOT-01) *')}
                </label>
                <input
                  type="text"
                  required
                  value={form.id_templates}
                  onChange={(e) => setForm({ ...form, id_templates: e.target.value })}
                  placeholder="ex: TPL-MOT380, TPL-POMVAC"
                  className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t('components.template.libelle_label', 'Libellé / Désignation du Modèle *')}
                </label>
                <input
                  type="text"
                  required
                  value={form.libelle}
                  onChange={(e) => setForm({ ...form, libelle: e.target.value })}
                  placeholder={t('components.template.libelle_placeholder', 'ex: Moteur Asynchrone 380V Triphasé 5.5kW')}
                  className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t('components.template.family_select_label', 'Famille Parente (Niveau 2) *')}
                </label>
                <select
                  required
                  value={form.id_family}
                  onChange={(e) => {
                    const selected = e.target.value;
                    setForm((prev) => ({ ...prev, id_family: selected }));
                    handleFamilySelect(selected);
                  }}
                  className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-teal-500 cursor-pointer"
                >
                  <option value="">{t('components.template.no_parent_family', '-- Sélectionner une Famille --')}</option>
                  {compFamilies.map((f) => (
                    <option key={f.id_family} value={f.id_family}>
                      {f.id_family} - {f.libelle} {f.id_groupe ? `(${f.id_groupe})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Spécifications Plaque Signalétique & Mode de Réparation (P3) */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Plaque Signalétique & Mode Réparation (Optionnel)
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Mode de Réparation par Défaut
                  </label>
                  <select
                    value={form.mode_reparation_defaut || 'NON_DEFINI'}
                    onChange={(e) => setForm({ ...form, mode_reparation_defaut: e.target.value })}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
                  >
                    <option value="NON_DEFINI">NON_DEFINI — Non spécifié</option>
                    <option value="REBOBINAGE_EXTERNE">REBOBINAGE_EXTERNE — Rebobinage Externe</option>
                    <option value="REVISION_ATELIER">REVISION_ATELIER — Révision Atelier Interne</option>
                    <option value="ECHANGE_STANDARD">ECHANGE_STANDARD — Échange Standard</option>
                    <option value="GARANTIE">GARANTIE — Sous Garantie Constructeur</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Tension Nominale
                    </label>
                    <input
                      type="text"
                      placeholder="ex: 230/400V"
                      value={form.tension_nominale || ''}
                      onChange={(e) => setForm({ ...form, tension_nominale: e.target.value })}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Courant Nominal (A)
                    </label>
                    <input
                      type="text"
                      placeholder="ex: 8.8A"
                      value={form.courant_nominal_a || ''}
                      onChange={(e) => setForm({ ...form, courant_nominal_a: e.target.value })}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Indice Protection (IP)
                    </label>
                    <input
                      type="text"
                      placeholder="ex: IP55"
                      value={form.indice_protection || ''}
                      onChange={(e) => setForm({ ...form, indice_protection: e.target.value })}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Type de Fixation
                    </label>
                    <input
                      type="text"
                      placeholder="ex: B3, B5, B14"
                      value={form.type_fixation || ''}
                      onChange={(e) => setForm({ ...form, type_fixation: e.target.value })}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={handleCloseAddModal}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  {t('common.cancel', 'Annuler')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-xl shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out cursor-pointer"
                >
                  {t('common.save', 'Enregistrer')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {toEdit && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            ref={editDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('components.template.edit_title', 'Modifier le Template de Composant')}
            tabIndex={-1}
            className="bg-white dark:bg-[#14171f] rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150 focus:outline-none"
          >
            <h3 className="font-bold text-base text-slate-900 dark:text-slate-100 mb-1">
              {t('components.template.edit_title', 'Modifier le Template de Composant')}
            </h3>
            <p className="text-xs font-mono text-teal-700 dark:text-teal-400 mb-4">{toEdit.id_templates}</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!canEditStock) return;
                onUpdateCompTemplate(toEdit.id_templates, toEdit);
                setToEdit(null);
              }}
              className="space-y-3"
            >
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t('components.template.libelle_label', 'Libellé / Désignation du Modèle *')}
                </label>
                <input
                  type="text"
                  required
                  value={toEdit.libelle || ''}
                  onChange={(e) => setToEdit({ ...toEdit, libelle: e.target.value })}
                  className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t('components.template.family_select_label', 'Famille Parente (Niveau 2) *')}
                </label>
                <select
                  required
                  value={toEdit.id_family || ''}
                  onChange={(e) => setToEdit({ ...toEdit, id_family: e.target.value })}
                  className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-teal-500 cursor-pointer"
                >
                  {compFamilies.map((f) => (
                    <option key={f.id_family} value={f.id_family}>
                      {f.id_family} - {f.libelle} {f.id_groupe ? `(${f.id_groupe})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Spécifications Plaque Signalétique & Mode de Réparation (P3) */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Plaque Signalétique & Mode Réparation (Optionnel)
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Mode de Réparation par Défaut
                  </label>
                  <select
                    value={toEdit.mode_reparation_defaut || 'NON_DEFINI'}
                    onChange={(e) => setToEdit({ ...toEdit, mode_reparation_defaut: e.target.value })}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
                  >
                    <option value="NON_DEFINI">NON_DEFINI — Non spécifié</option>
                    <option value="REBOBINAGE_EXTERNE">REBOBINAGE_EXTERNE — Rebobinage Externe</option>
                    <option value="REVISION_ATELIER">REVISION_ATELIER — Révision Atelier Interne</option>
                    <option value="ECHANGE_STANDARD">ECHANGE_STANDARD — Échange Standard</option>
                    <option value="GARANTIE">GARANTIE — Sous Garantie Constructeur</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Tension Nominale
                    </label>
                    <input
                      type="text"
                      placeholder="ex: 230/400V"
                      value={toEdit.tension_nominale || ''}
                      onChange={(e) => setToEdit({ ...toEdit, tension_nominale: e.target.value })}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Courant Nominal (A)
                    </label>
                    <input
                      type="text"
                      placeholder="ex: 8.8A"
                      value={toEdit.courant_nominal_a || ''}
                      onChange={(e) => setToEdit({ ...toEdit, courant_nominal_a: e.target.value })}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Indice Protection (IP)
                    </label>
                    <input
                      type="text"
                      placeholder="ex: IP55"
                      value={toEdit.indice_protection || ''}
                      onChange={(e) => setToEdit({ ...toEdit, indice_protection: e.target.value })}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Type de Fixation
                    </label>
                    <input
                      type="text"
                      placeholder="ex: B3, B5, B14"
                      value={toEdit.type_fixation || ''}
                      onChange={(e) => setToEdit({ ...toEdit, type_fixation: e.target.value })}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setToEdit(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  {t('common.cancel', 'Annuler')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-xl shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out cursor-pointer"
                >
                  {t('common.save', 'Mettre à jour')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Modal */}
      {toDelete && (() => {
        const delId = getCompTemplateRecordId(toDelete);
        const linkedWarehouseCount = templateIndex.warehouseCountByTemplateId.get(delId) || 0;
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div
              ref={deleteDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label={t('components.template.delete_title', 'Supprimer ce template de composant ?')}
              tabIndex={-1}
              className="bg-white dark:bg-[#14171f] rounded-2xl shadow-xl w-full max-w-sm p-6 border border-slate-200 dark:border-slate-800 focus:outline-none"
            >
              <h3 className="font-bold text-base text-slate-900 dark:text-slate-100 mb-1">
                {t('components.template.delete_title', 'Supprimer ce template de composant ?')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                {t('components.template.delete_confirm', 'Confirmez-vous la suppression de {{name}} ?', { name: `${delId} (${toDelete.libelle})` })}
              </p>
              {linkedWarehouseCount > 0 && (
                <div className="mb-4 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Suppression bloquée : {linkedWarehouseCount} composant(s) en entrepôt utilisent ce template.
                  </span>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setToDelete(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
                >
                  {t('common.cancel', 'Annuler')}
                </button>
                <button
                  type="button"
                  disabled={linkedWarehouseCount > 0}
                  onClick={() => {
                    if (!canDeleteStock || linkedWarehouseCount > 0) return;
                    onDeleteCompTemplate?.(delId);
                    setToDelete(null);
                  }}
                  className={`px-4 py-2 text-xs font-bold text-white rounded-xl transition-all duration-300 ease-out ${
                    linkedWarehouseCount > 0
                      ? 'bg-slate-300 dark:bg-slate-700 cursor-not-allowed'
                      : 'bg-rose-600 hover:bg-rose-700 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 cursor-pointer'
                  }`}
                >
                  {t('common.delete', 'Supprimer')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Excel Formulas Modal */}
      {showFormulasModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div
            ref={formulasDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('components.template.formulas_title', 'Formules Excel — Templates Composants')}
            tabIndex={-1}
            className="bg-white dark:bg-[#14171f] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-2xl overflow-hidden p-5 md:p-6 space-y-5 focus:outline-none"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="nexus-icon-box w-9 h-9 rounded-xl text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                  <Calculator className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 dark:text-slate-100 text-base">{t('components.template.formulas_title', 'Formules Excel — Templates Composants')}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t('components.template.formulas_subtitle', "Formules miroir de l'onglet Templates Composants (GMAO)")}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label={t('common.close', 'Fermer')}
                onClick={() => setShowFormulasModal(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5 max-h-[60vh] overflow-y-auto pr-1">
              <div className="bg-slate-50 dark:bg-slate-900/70 p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">Formule C — Liaison Type Parent</span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300">LIAISON</span>
                </div>
                <div className="font-mono text-xs text-teal-800 dark:text-teal-300 font-bold bg-white dark:bg-[#14171f] p-2 rounded-lg border border-teal-100 dark:border-teal-900/50">
                  =[@id_family] (Clé étrangère vers Comp_Families)
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Rattache la désignation de composant à son type parent.</p>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/70 p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">Formule D — Articles Entrepôt Associés</span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-cyan-100 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300">COUNTIF</span>
                </div>
                <div className="font-mono text-xs text-cyan-800 dark:text-cyan-300 font-bold bg-white dark:bg-[#14171f] p-2 rounded-lg border border-cyan-100 dark:border-cyan-900/50">
                  =COUNTIF(Warehouse_Items!D:D, [@id_templates])
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Compte les éléments d&apos;entrepôt configurés avec cette désignation.</p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-400 font-medium">Modèle GMAO_Light_Template_V2</span>
              <button
                type="button"
                onClick={() => setShowFormulasModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-black dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out cursor-pointer"
              >
                {t('common.close', 'Fermer')}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Plan PM Standard & Slots PDR Modal (EN 13306 + Master Update) — Lazy Loaded */}
      {pmPlanTemplate && (
        <Suspense fallback={null}>
          <CompTemplatePmPlanModal
            template={pmPlanTemplate}
            onClose={() => setPmPlanTemplate(null)}
            canEditTemplate={canEditStock}
            onSaveTemplate={(updated) => {
              const targetId =
                pmPlanTemplate?.id_templates ||
                updated.id_templates ||
                updated.id_template ||
                updated.id;
              if (onUpdateCompTemplate && targetId) {
                onUpdateCompTemplate(targetId, updated);
              }
              setPmPlanTemplate(updated);
            }}
          />
        </Suspense>
      )}
    </AnimatedPage>
  );
}
