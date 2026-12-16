import {  useState, useRef, useMemo, useEffect  } from 'react';
import AnimatedPage from '../../components/common/AnimatedPage';
import Action3DButton from '../../components/common/Action3DButton';
import FormulasModalButton from '../../components/common/FormulasModalButton';
import PageHeaderIcon from '../../components/common/PageHeaderIcon';
import CustomSelect from '../../components/common/CustomSelect';
import GmaoIndustrialDataGrid from '../../components/common/GmaoIndustrialDataGrid';
import { usePermission } from '../../components/common/PermissionGate';
import { HubIcon } from '../../components/common/icons/HubIcon';
import { CategoryIcon } from '../../components/common/icons/CategoryIcon';
import {
  Plus,
  Search,
  ArrowRight,
  Cpu,
  Trash2,
  Edit2,
  AlertTriangle,
  SlidersHorizontal,
  ArrowUpDown,
  ChevronDown,
  RotateCcw,
  ArrowDown,
  ArrowUp,
  Calculator,
  X,
  MoreVertical,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import { BlueprintPlusIcon } from '../../components/common/icons/BlueprintPlusIcon';
import { useI18n } from '../../../i18n/I18nContext';
import { useWorkspaceProfile } from '../../../core/workspace/workspaceProfile';
import { exportSanitizedExcelWorkbook } from '../../../utils/lazyExcelExport';
import { useModalDialogA11y } from '../../hooks/useModalDialogA11y';

export default function TemplatesView({
  templates,
  families,
  blueprints = [],
  machines,
  search: externalSearch = '',
  setSearch: setExternalSearch,
  templateFamilyFilter,
  setTemplateFamilyFilter,
  quickCreateTemplateFamily,
  setQuickCreateTemplateFamily,
  onAddTemplate,
  onUpdateTemplate,
  onDeleteTemplate,
  onOpenAddFamilyModal,
  onNavigateToMachinesByTemplate,
  onNavigateToFamilyFiltered,
  onNavigateToBlueprints,
  onQuickCreateBlueprint,
}) {
  const { t } = useI18n();
  const canCreate = usePermission('machine.create');
  const canEdit = usePermission('machine.edit');
  const canDelete = usePermission('machine.delete');
  const workspaceProfile = useWorkspaceProfile();
  const { showBlueprintsInPrimaryNav } = workspaceProfile.moduleVisibility;

  const safeTemplates = useMemo(() => (Array.isArray(templates) ? templates : []), [templates]);
  const safeFamilies = useMemo(() => (Array.isArray(families) ? families : []), [families]);
  const safeBlueprints = useMemo(() => (Array.isArray(blueprints) ? blueprints : []), [blueprints]);
  const safeMachines = useMemo(() => (Array.isArray(machines) ? machines : []), [machines]);

  // Precomputed O(1) lookup maps to eliminate O(T × (F + M + B)) scans in table rows, filter badges & exports
  const familyByIdMap = useMemo(() => {
    const map = new Map<string, (typeof safeFamilies)[number]>();
    for (const f of safeFamilies) {
      if (f?.id_family) map.set(f.id_family, f);
    }
    return map;
  }, [safeFamilies]);

  const templateCountByFamilyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const tpl of safeTemplates) {
      if (tpl?.id_family) map.set(tpl.id_family, (map.get(tpl.id_family) || 0) + 1);
    }
    return map;
  }, [safeTemplates]);

  const machineCountByTemplateMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of safeMachines) {
      if (m?.id_templates) map.set(m.id_templates, (map.get(m.id_templates) || 0) + 1);
    }
    return map;
  }, [safeMachines]);

  const blueprintCountByTemplateMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const bp of safeBlueprints) {
      if (bp?.id_templates) map.set(bp.id_templates, (map.get(bp.id_templates) || 0) + 1);
    }
    return map;
  }, [safeBlueprints]);

  const [localSearch, setLocalSearch] = useState(() => String(externalSearch || ''));
  const [search, setSearch] = useState(() => String(externalSearch || ''));

  useEffect(() => {
    const incoming = String(externalSearch || '');
    setLocalSearch(incoming);
    setSearch(incoming);
  }, [externalSearch]);

  useEffect(() => {
    const handler = setTimeout(() => {
      setSearch(localSearch);
    }, 200);
    return () => clearTimeout(handler);
  }, [localSearch]);

  const [showAddModal, setShowAddModal] = useState(false);
  const [showFormulasModal, setShowFormulasModal] = useState(false);
  const [form, setForm] = useState({
    id_templates: '',
    libelle: '',
    id_family: safeFamilies[0]?.id_family || '',
  });
  const [formError, setFormError] = useState('');
  const [toEdit, setToEdit] = useState(null);
  const [toDelete, setToDelete] = useState(null);

  useEffect(() => {
    if (quickCreateTemplateFamily) {
      const famUpper = String(quickCreateTemplateFamily).trim().toUpperCase();
      const baseCode = `TPL-${famUpper}`;
      const existingCodes = new Set(
        safeTemplates.map((tpl) => String(tpl?.id_templates || '').trim().toUpperCase())
      );
      let candidate = baseCode;
      if (existingCodes.has(candidate)) {
        let suffix = 2;
        while (existingCodes.has(`${baseCode}-${String(suffix).padStart(2, '0')}`)) {
          suffix += 1;
        }
        candidate = `${baseCode}-${String(suffix).padStart(2, '0')}`;
      }
      setFormError('');
      setForm((prev) => ({
        ...prev,
        id_family: quickCreateTemplateFamily,
        id_templates: prev.id_templates && !existingCodes.has(prev.id_templates.trim().toUpperCase())
          ? prev.id_templates
          : candidate,
      }));
      setShowAddModal(true);
    }
  }, [quickCreateTemplateFamily, templates]);

  const filtered = useMemo(() => {
    const q = search ? search.toLowerCase() : '';
    return safeTemplates.filter((tItem) => {
      if (templateFamilyFilter !== 'ALL' && tItem.id_family !== templateFamilyFilter) return false;
      if (!q) return true;
      return (
        String(tItem?.id_templates || '').toLowerCase().includes(q) ||
        String(tItem?.libelle || '').toLowerCase().includes(q) ||
        String(tItem?.id_family || '').toLowerCase().includes(q)
      );
    });
  }, [safeTemplates, templateFamilyFilter, search]);

  const [pageSize, setPageSize] = useState(25);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortField, setSortField] = useState('id_templates');
  const [sortOrder, setSortOrder] = useState('asc');
  const [showSortMenu, setShowSortMenu] = useState(false);

  const sortMenuRef = useRef(null);

  // Active Action Menu Popover
  const [activeActionMenuId, setActiveActionMenuId] = useState(null);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, templateFamilyFilter, sortField, sortOrder]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (sortMenuRef.current && !sortMenuRef.current.contains(event.target)) {
        setShowSortMenu(false);
      }
      if (!event.target.closest('.action-menu-container')) {
        setActiveActionMenuId(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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
      <ArrowUp className="w-3 h-3 text-amber-700 shrink-0 font-bold" />
    ) : (
      <ArrowDown className="w-3 h-3 text-amber-700 shrink-0 font-bold" />
    );
  };

  const sortedData = useMemo(() => {
    if (!sortField) return filtered;
    return [...filtered].sort((a, b) => {
      let valA = a[sortField] || '';
      let valB = b[sortField] || '';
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

  const templateColumns = useMemo(
    () => [
      {
        key: 'id_templates',
        label: t('machines.template.col_id', 'CODE TEMPLATE (B)'),
        colLetter: 'B',
        icon: CategoryIcon,
        sortable: true,
      },
      {
        key: 'libelle',
        label: t('machines.template.col_libelle', 'LIBELLÉ DU TEMPLATE (C)'),
        colLetter: 'C',
        icon: Cpu,
        sortable: true,
        headerClassName: 'min-w-[200px]',
      },
      {
        key: 'id_family',
        label: t('machines.template.col_family', 'FAMILLE PARENTE (D)'),
        colLetter: 'D',
        icon: HubIcon,
        sortable: true,
        headerClassName: 'min-w-[170px]',
      },
      {
        key: 'nb_machines',
        label: t('machines.template.col_machines', 'NB MACHINES (E)'),
        colLetter: 'E',
        icon: Cpu,
        align: 'center',
      },
      ...(showBlueprintsInPrimaryNav
        ? [
            {
              key: 'nb_blueprints',
              label: t('machines.template.col_blueprints', 'NB BLUEPRINTS (F)'),
              colLetter: 'F',
              icon: FileText,
              align: 'center',
            },
          ]
        : []),
      {
        key: 'actions',
        label: '•••',
        align: 'center',
        headerClassName: 'w-24 font-bold text-slate-400 tracking-widest',
      },
    ],
    [t, showBlueprintsInPrimaryNav]
  );

  const handleCloseAddModal = () => {
    setShowAddModal(false);
    setFormError('');
    if (quickCreateTemplateFamily && setQuickCreateTemplateFamily) {
      setQuickCreateTemplateFamily(null);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canCreate) return;
    const codeNorm = String(form.id_templates || '').trim().toUpperCase();
    const labelClean = String(form.libelle || '').trim();
    if (!codeNorm || !labelClean) return;
    if (!form.id_family) {
      setFormError('Veuillez sélectionner ou créer une famille parente avant d’enregistrer.');
      return;
    }
    const isDuplicate = safeTemplates.some(
      (tpl) => String(tpl?.id_templates || '').trim().toUpperCase() === codeNorm
    );
    if (isDuplicate) {
      setFormError(`Le code template "${codeNorm}" existe déjà.`);
      return;
    }
    setFormError('');
    onAddTemplate({ ...form, id_templates: codeNorm, libelle: labelClean });
    setForm({ id_templates: '', libelle: '', id_family: safeFamilies[0]?.id_family || '' });
    setShowAddModal(false);
    if (quickCreateTemplateFamily && setQuickCreateTemplateFamily) {
      setQuickCreateTemplateFamily(null);
    }
  };

  const handleExportExcel = async () => {
    const exportRows = filtered.map((tItem, idx) => {
      const fam = familyByIdMap.get(tItem.id_family);
      return {
        'N°': idx + 1,
        [t('machines.template.col_id', 'ID Template')]: tItem.id_templates || '',
        [t('machines.template.col_libelle', 'Désignation')]: tItem.libelle || '',
        [t('machines.template.col_family', 'Famille Parente')]: fam?.libelle
          ? `${fam.libelle} (${tItem.id_family})`
          : tItem.id_family || '',
        [t('machines.template.col_machines', 'Nb Machines')]:
          machineCountByTemplateMap.get(tItem.id_templates) || 0,
        ...(showBlueprintsInPrimaryNav
          ? {
              [t('machines.template.col_blueprints', 'Nb Blueprints')]:
                blueprintCountByTemplateMap.get(tItem.id_templates) || 0,
            }
          : {}),
      };
    });
    await exportSanitizedExcelWorkbook({
      rows: exportRows,
      sheetName: 'Templates_Machines',
      fileName: `templates_machines_${new Date().toISOString().slice(0, 10)}.xlsx`,
    });
  };

  const addDialogRef = useRef<HTMLDivElement>(null);
  const editDialogRef = useRef<HTMLDivElement>(null);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  const formulasDialogRef = useRef<HTMLDivElement>(null);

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

  return (
    <AnimatedPage className="space-y-4">
      {/* Top Banner (BDR Light GMAO Header Card with 3D Tactile Elevation) */}
      <div className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200/90 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative overflow-hidden group/header">
        {/* Subtle Ambient Gradient Background Highlight */}
        <div className="absolute -top-12 -right-12 w-48 h-48 bg-emerald-500/5 rounded-full blur-2xl pointer-events-none group-hover/header:bg-emerald-500/10 transition-colors duration-500" />

        <div className="min-w-0 flex-1 flex items-start sm:items-center gap-3.5 relative">
          <PageHeaderIcon icon={CategoryIcon} colorClass="text-emerald-600 dark:text-emerald-400" />
          <div>
            <h2 className="text-xl font-black text-slate-900 dark:text-zinc-100 tracking-tight">
              {t('machines.template.title')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 max-w-3xl leading-relaxed">
              {t('machines.template.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 relative">
          <FormulasModalButton
            onClick={() => setShowFormulasModal(true)}
            title={t('machines.template.formulas_button', 'Formules Excel (Templates de Machines)')}
          />

          {canCreate && (
            <Action3DButton
              variant="circle"
              color="emerald"
              icon={CategoryIcon}
              showAddBadge={true}
              onClick={() => {
                setFormError('');
                setForm({ id_templates: '', libelle: '', id_family: families[0]?.id_family || '' });
                setShowAddModal(true);
              }}
              title={t('machines.template.new_template_button', 'Nouveau Template')}
            />
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="relative z-30 bg-white border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 md:p-5 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out space-y-4">
        {/* Header Toolbar: Title + Count Badge + Excel Export + Circular Reset */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl nexus-icon-box flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-zinc-100">
                  {t('common.filters.title')}
                </span>
                <span className="bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 rounded-lg text-[11px] font-bold border border-amber-200/70 dark:border-amber-500/30 shadow-2xs font-mono tabular-nums">
                  {filtered.length} / {safeTemplates.length}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 dark:text-zinc-500 font-medium">
                {showBlueprintsInPrimaryNav
                  ? t('machines.template.filters_subtitle', 'Référentiel des Modèles / Templates de Machines • Colonnes B → F')
                  : 'Référentiel des Modèles / Templates de Machines • Colonnes B → E'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Export Excel Button */}
            <button
              onClick={handleExportExcel}
              className="h-8 px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900/80 hover:bg-emerald-50/70 dark:hover:bg-emerald-500/10 hover:border-emerald-300 dark:hover:border-emerald-500/40 text-slate-700 dark:text-zinc-200 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
              title="Export externe Type B (consultation uniquement — pour Round-Trip utilisez Paramètres ➔ REF_PARC)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{t('common.filters.export_excel')} (Type B)</span>
            </button>

            {/* Circular Reset Button */}
            {(localSearch || search || templateFamilyFilter !== 'ALL' || sortField !== 'id_templates' || sortOrder !== 'asc') && (
              <button
                onClick={() => {
                  setLocalSearch('');
                  setSearch('');
                  setExternalSearch?.('');
                  setTemplateFamilyFilter('ALL');
                  setSortField('id_templates');
                  setSortOrder('asc');
                }}
                title={t('common.filters.reset_tooltip')}
                className="w-8 h-8 rounded-full border border-rose-200/80 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 transition flex items-center justify-center cursor-pointer shadow-2xs active:scale-95 animate-in fade-in shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
          {/* Search */}
          <div className="w-full">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-800 dark:text-zinc-200">
                {t('common.filters.search')}
              </label>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-zinc-400 border border-slate-200 dark:border-zinc-700 shadow-2xs">
                Col. B + C
              </span>
            </div>
            <div className="relative flex items-center">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-md nexus-icon-box flex items-center justify-center text-amber-600 dark:text-amber-400 pointer-events-none z-10">
                <Search className="w-3 h-3" />
              </span>
              <input
                type="text"
                placeholder={t('machines.template.search_placeholder')}
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                className="w-full h-10 pl-9 pr-8 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition"
              />
              {localSearch && (
                <button
                  onClick={() => {
                    setLocalSearch('');
                    setSearch('');
                    setExternalSearch?.('');
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer z-10"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Family Filter Select */}
          <div className="w-full">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-800">
                {t('machines.template.family_select_label')}
              </label>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs">
                Col. D
              </span>
            </div>
            <CustomSelect
              value={templateFamilyFilter}
              onChange={(val) => setTemplateFamilyFilter(val)}
              prefixIcon={
                <span className="w-5 h-5 rounded-md nexus-icon-box flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                  <HubIcon className="w-3 h-3" />
                </span>
              }
              options={[
                {
                  value: 'ALL',
                  label: `${t('machines.blueprint.all_families')} (${safeFamilies.length})`,
                  badge: `${safeTemplates.length}`,
                  badgeColor: 'bg-slate-100 text-slate-700 font-bold',
                },
                ...safeFamilies.map((f) => {
                  const count = templateCountByFamilyMap.get(f.id_family) || 0;
                  return {
                    value: f.id_family,
                    label: `${f.libelle} (${f.id_family})`,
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
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-800">
                {t('common.filters.sort')}
              </label>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs">
                {sortOrder === 'asc' ? 'A→Z' : 'Z→A'}
              </span>
            </div>
            <button
              onClick={() => setShowSortMenu(!showSortMenu)}
              className={`w-full h-10 px-3 rounded-xl border text-xs font-semibold transition flex items-center justify-between cursor-pointer ${
                showSortMenu || sortField !== 'id_templates' || sortOrder !== 'asc'
                  ? 'bg-amber-50 text-amber-800 border-amber-300 ring-1 ring-amber-200 shadow-2xs'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-md nexus-icon-box flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                  <ArrowUpDown className="w-3 h-3" />
                </span>
                <span>
                  {t('common.filters.sort_prefix')} <b className="font-mono text-slate-900">{sortField.toUpperCase()}</b> (
                  {sortOrder === 'asc' ? 'A→Z' : 'Z→A'})
                </span>
              </div>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${showSortMenu ? 'rotate-180' : ''}`}
              />
            </button>

            {showSortMenu && (
              <div className="absolute left-0 right-0 mt-2 bg-white rounded-2xl border border-slate-200 shadow-xl z-50 p-3 space-y-2 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <span className="flex items-center gap-1.5 text-slate-700 font-semibold">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600" />
                    Trier par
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
                    <span>Modèle ID (B)</span>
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
                    <span>{t('machines.template.col_libelle')}</span>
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
                    <span>{t('machines.template.col_family')}</span>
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
        {(search || templateFamilyFilter !== 'ALL') && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{t('common.filters.active_filters')}</span>
            {search && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                <Search className="w-3 h-3 text-amber-600" />
                {search}
                <button
                  onClick={() => {
                    setLocalSearch('');
                    setSearch('');
                    setExternalSearch?.('');
                  }}
                  className="hover:bg-amber-200/60 p-0.5 rounded-full transition cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {templateFamilyFilter !== 'ALL' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                <SlidersHorizontal className="w-3 h-3 text-amber-600" />
                {templateFamilyFilter}
                <button
                  onClick={() => setTemplateFamilyFilter('ALL')}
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
        title={
          showBlueprintsInPrimaryNav
            ? t('machines.template.grid_title', 'Tableau Templates • Colonnes B → F')
            : 'Tableau Templates • Colonnes B → E'
        }
        icon={
          <span className="w-7 h-7 rounded-lg nexus-icon-box flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <CategoryIcon className="w-4 h-4" />
          </span>
        }
        excelMapping={
          showBlueprintsInPrimaryNav
            ? t('machines.template.excel_mapping', 'id_templates (B) | libelle (C) | id_family (D) | nb_machines (E) | nb_blueprints (F)')
            : 'id_templates (B) | libelle (C) | id_family (D) | nb_machines (E)'
        }
        bannerColor="slate"
        columns={templateColumns}
        data={displayedData}
        sortField={sortField}
        sortOrder={sortOrder}
        onSort={handleSort}
        renderSortIcon={renderSortIcon}
        startIndex={startIndex}
        showRowNumber={true}
        renderRow={(tItem, idx) => {
          const rowNum = startIndex + idx + 1;
          const fam = familyByIdMap.get(tItem.id_family);
          const mCount = machineCountByTemplateMap.get(tItem.id_templates) || 0;
          const bpCount = blueprintCountByTemplateMap.get(tItem.id_templates) || 0;

          return (
            <tr
              key={tItem.id_templates}
              className="even:bg-slate-50/80 odd:bg-white hover:bg-slate-100/70 border-b border-slate-200/70 transition-colors"
            >
              {/* Row N° Column */}
              <td className="py-3 px-3 text-center font-mono text-[11px] font-bold text-slate-400 bg-slate-100/40 border-r border-slate-200/80 shrink-0">
                {rowNum}
              </td>
              <td className="py-3 px-4 font-mono font-bold text-slate-900">
                <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200">
                  {tItem.id_templates}
                </span>
              </td>
              <td className="py-3 px-4 font-semibold text-slate-800 text-[13px]">
                {tItem.libelle}
              </td>
              <td className="py-3 px-4">
                <button
                  onClick={() => onNavigateToFamilyFiltered(tItem.id_family)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-cyan-50 text-cyan-800 border border-cyan-200 text-xs font-mono font-bold hover:bg-cyan-100 transition cursor-pointer"
                >
                  <HubIcon className="w-3 h-3 text-cyan-600" />
                  <span>{fam?.libelle ? `${fam.libelle} (${tItem.id_family})` : tItem.id_family}</span>
                </button>
              </td>
              <td className="py-3 px-4 text-center">
                <button
                  onClick={() => onNavigateToMachinesByTemplate(tItem.id_family, tItem.id_templates)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 text-xs font-semibold transition group shadow-2xs cursor-pointer"
                >
                  <Cpu className="w-3.5 h-3.5 text-amber-600" />
                  <span>{mCount} {t('machines.template.machine_unit', 'machines')}</span>
                  <ArrowRight className="w-3 h-3 text-amber-600 group-hover:translate-x-0.5 transition-transform" />
                </button>
              </td>
              {showBlueprintsInPrimaryNav && (
                <td className="py-3 px-4 text-center">
                  <button
                    type="button"
                    onClick={() => onNavigateToBlueprints?.(tItem.id_family, tItem.id_templates)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-50 text-indigo-800 hover:bg-indigo-100 border border-indigo-200 text-xs font-semibold transition group shadow-2xs cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-indigo-600" />
                    <span>{bpCount} {t('machines.template.blueprint_unit', 'blueprints')}</span>
                    <ArrowRight className="w-3 h-3 text-indigo-600 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                </td>
              )}
              {/* Actions (•••) */}
              <td className="py-3 px-3.5 text-center whitespace-nowrap">
                <div className="relative inline-flex items-center justify-center action-menu-container">
                  <div className="inline-flex rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                    {showBlueprintsInPrimaryNav && canCreate && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onQuickCreateBlueprint) {
                            onQuickCreateBlueprint(tItem.id_family, tItem.id_templates);
                          } else if (onNavigateToBlueprints) {
                            onNavigateToBlueprints(tItem.id_family, tItem.id_templates);
                          }
                          setActiveActionMenuId(null);
                        }}
                        className="p-1.5 bg-white hover:bg-slate-100/80 text-slate-800 hover:text-black transition flex items-center justify-center cursor-pointer border-r border-slate-200"
                        title={t('machines.blueprint.new_blueprint_button', 'Nouveau Blueprint')}
                      >
                        <BlueprintPlusIcon className="w-3.5 h-3.5 text-slate-900" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setActiveActionMenuId(activeActionMenuId === tItem.id_templates ? null : tItem.id_templates);
                      }}
                      className={`p-1.5 hover:bg-slate-100 transition cursor-pointer ${
                        activeActionMenuId === tItem.id_templates
                          ? 'bg-slate-100 text-amber-700 font-bold'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {activeActionMenuId === tItem.id_templates && (
                    <div className="absolute right-0 top-full mt-1.5 w-60 bg-white rounded-2xl shadow-xl border border-slate-200 z-50 p-1.5 text-left animate-in fade-in slide-in-from-top-2 duration-150 space-y-0.5">
                      <div className="px-3 py-2 border-b border-slate-100 mb-1 bg-slate-50/80 rounded-xl">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                          {t('machines.template.title')}
                        </span>
                        <span className="font-mono text-xs font-bold text-amber-700 block truncate">
                          {tItem.id_templates} • {tItem.libelle}
                        </span>
                      </div>

                      {showBlueprintsInPrimaryNav && canCreate && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveActionMenuId(null);
                            if (onQuickCreateBlueprint) {
                              onQuickCreateBlueprint(tItem.id_family, tItem.id_templates);
                            } else if (onNavigateToBlueprints) {
                              onNavigateToBlueprints(tItem.id_family, tItem.id_templates);
                            }
                          }}
                          className="w-full px-3 py-2 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-800 rounded-xl transition flex items-center gap-2.5 cursor-pointer"
                        >
                          <BlueprintPlusIcon className="w-3.5 h-3.5 text-indigo-600" />
                          <span>{t('machines.blueprint.new_blueprint_button')} ({tItem.id_templates})</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setActiveActionMenuId(null);
                          onNavigateToFamilyFiltered(tItem.id_family);
                        }}
                        className="w-full px-3 py-2 text-xs font-medium text-slate-700 hover:bg-cyan-50 hover:text-cyan-800 rounded-xl transition flex items-center gap-2.5 cursor-pointer"
                      >
                        <HubIcon className="w-3.5 h-3.5 text-cyan-600" />
                        <span>{t('machines.template.col_family')} ({tItem.id_family})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveActionMenuId(null);
                          onNavigateToMachinesByTemplate(tItem.id_family, tItem.id_templates);
                        }}
                        className="w-full px-3 py-2 text-xs font-medium text-slate-700 hover:bg-amber-50 hover:text-amber-800 rounded-xl transition flex items-center gap-2.5 cursor-pointer"
                      >
                        <Cpu className="w-3.5 h-3.5 text-amber-600" />
                        <span>{t('machines.template.col_machines')} ({mCount})</span>
                      </button>

                      {(canEdit || canDelete) && <div className="my-1 border-t border-slate-100" />}

                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveActionMenuId(null);
                            setToEdit({ ...tItem });
                          }}
                          className="w-full px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-xl transition flex items-center gap-2.5 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5 text-slate-600" />
                          <span>{t('machines.template.edit_title')}</span>
                        </button>
                      )}

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveActionMenuId(null);
                            setToDelete(tItem);
                          }}
                          className="w-full px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-xl transition flex items-center gap-2.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                          <span>{t('machines.template.delete_title')}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </td>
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
          color: 'amber',
          itemLabel: t('machines.template.item_label', 'templates'),
        }}
      />

      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            ref={addDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="template-add-modal-title"
            tabIndex={-1}
            className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 border border-slate-200 focus:outline-none"
          >
            <h3 id="template-add-modal-title" className="font-bold text-base text-slate-900 mb-1">
              {t('machines.template.add_title')}
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              {t('machines.template.add_desc')}
            </p>
            <form onSubmit={handleSubmit} className="space-y-3">
              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {formError}
                </div>
              )}
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t('machines.template.code_label')}
                </label>
                <input
                  type="text"
                  placeholder="TPL-HYD200"
                  value={form.id_templates}
                  onChange={(e) => {
                    setFormError('');
                    setForm({ ...form, id_templates: e.target.value });
                  }}
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold uppercase"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t('machines.template.libelle_label')}
                </label>
                <input
                  type="text"
                  placeholder={t('machines.template.libelle_placeholder')}
                  value={form.libelle}
                  onChange={(e) => setForm({ ...form, libelle: e.target.value })}
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {t('machines.template.family_select_label')}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddModal(false);
                      onOpenAddFamilyModal();
                    }}
                    className="text-[11px] text-cyan-700 hover:text-cyan-900 font-semibold inline-flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{t('machines.family.new_family_button')}</span>
                  </button>
                </div>
                <CustomSelect
                  value={form.id_family}
                  onChange={(val) => {
                    setFormError('');
                    setForm({ ...form, id_family: val });
                  }}
                  options={safeFamilies.map((f) => ({
                    value: f.id_family,
                    label: `${f.libelle} (${f.id_family})`,
                  }))}
                  placeholder="-- Choisir Famille --"
                />
              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={handleCloseAddModal}
                  className="flex-1 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-medium"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  className="flex-1 h-10 rounded-xl btn-primary-accent text-white text-xs font-bold transition shadow-xs hover:-translate-y-0.5 cursor-pointer"
                >
                  {t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toEdit && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            ref={editDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="template-edit-modal-title"
            tabIndex={-1}
            className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 border border-slate-200 focus:outline-none"
          >
            <h3 id="template-edit-modal-title" className="font-bold text-base text-slate-900 mb-1">{t('machines.template.edit_title')}</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onUpdateTemplate(toEdit.id_templates, toEdit);
                setToEdit(null);
              }}
              className="space-y-3"
            >
              <div>
                <label className="text-[11px] font-bold text-slate-500">{t('machines.template.code_label')}</label>
                <input
                  type="text"
                  value={toEdit.id_templates}
                  disabled
                  className="mt-1 w-full h-10 px-3 rounded-xl bg-slate-100 text-slate-500 text-xs font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500">{t('machines.template.libelle_label')}</label>
                <input
                  type="text"
                  value={toEdit.libelle}
                  onChange={(e) => setToEdit({ ...toEdit, libelle: e.target.value })}
                  required
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500">{t('machines.template.family_select_label')}</label>
                <CustomSelect
                  value={toEdit.id_family}
                  onChange={(val) => setToEdit({ ...toEdit, id_family: val })}
                  options={families.map((f) => ({
                    value: f.id_family,
                    label: `${f.libelle} (${f.id_family})`,
                  }))}
                />
              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setToEdit(null)}
                  className="flex-1 h-10 rounded-xl bg-slate-100 text-xs font-medium"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  className="flex-1 h-10 rounded-xl btn-primary-accent text-white text-xs font-bold transition shadow-xs cursor-pointer"
                >
                  {t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {toDelete && (() => {
        const linkedMachinesCount = machineCountByTemplateMap.get(toDelete.id_templates) || 0;
        const linkedBlueprintsCount = blueprintCountByTemplateMap.get(toDelete.id_templates) || 0;
        const hasLinkedRecords = linkedMachinesCount > 0 || linkedBlueprintsCount > 0;

        return (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div
              ref={deleteDialogRef}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="template-delete-modal-title"
              tabIndex={-1}
              className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-5 space-y-4 focus:outline-none"
            >
              <div className="flex flex-col items-center text-center">
                <AlertTriangle className="w-8 h-8 text-rose-600 mb-2" aria-hidden="true" />
                <h3 id="template-delete-modal-title" className="font-bold text-lg text-slate-900">{t('machines.template.delete_title')}</h3>
              </div>
              {hasLinkedRecords ? (
                <div
                  data-testid="template-delete-blocked-alert"
                  className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5 text-left"
                >
                  <p className="font-bold text-amber-950">
                    Suppression bloquée — Intégrité référentielle
                  </p>
                  <p>
                    Le modèle <span className="font-mono font-bold">{toDelete.id_templates}</span> est
                    encore référencé par{' '}
                    <strong>{linkedMachinesCount} machine(s)</strong>
                    {linkedBlueprintsCount > 0 && (
                      <>
                        {' '}et <strong>{linkedBlueprintsCount} blueprint(s)</strong>
                      </>
                    )}
                    . Réaffectez ou archivez ces éléments avant toute suppression.
                  </p>
                </div>
              ) : (
                <p className="text-sm text-center text-slate-600">
                  {t('machines.template.delete_confirm', { name: toDelete.libelle })}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setToDelete(null)}
                  className="flex-1 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium cursor-pointer"
                >
                  {hasLinkedRecords ? t('common.close', 'Fermer') : t('common.cancel')}
                </button>
                {!hasLinkedRecords && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteTemplate(toDelete.id_templates);
                      setToDelete(null);
                    }}
                    className="flex-1 h-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    {t('common.delete')}
                  </button>
                )}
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
            aria-labelledby="template-formulas-modal-title"
            tabIndex={-1}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden p-5 md:p-6 space-y-5 focus:outline-none"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl nexus-icon-box text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Calculator className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="template-formulas-modal-title" className="font-black text-slate-900 text-base">{t('machines.template.formulas_title')}</h3>
                  <p className="text-xs text-slate-500">{t('machines.template.formulas_subtitle')}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label={t('common.close', 'Fermer')}
                onClick={() => setShowFormulasModal(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5 max-h-[60vh] overflow-y-auto pr-1">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/90 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Formule C — Famille Parente</span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-cyan-100 text-cyan-800">LIAISON</span>
                </div>
                <div className="font-mono text-xs text-cyan-800 font-bold bg-white p-2 rounded-lg border border-cyan-100">
                  =[@id_family]
                </div>
              </div>

              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/90 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Formule D — Nb Machines Total</span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">COUNTIF</span>
                </div>
                <div className="font-mono text-xs text-amber-800 font-bold bg-white p-2 rounded-lg border border-amber-100">
                  =COUNTIF(Machines!E:E, [@id_templates])
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-400 font-medium">Modèle GMAO_Light_Template_V2</span>
              <button
                onClick={() => setShowFormulasModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold transition shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out cursor-pointer"
              >
                {t('common.close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </AnimatedPage>
  );
}
