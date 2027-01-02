import { useMemo, useState, useRef, useEffect } from 'react';
import {
  Menu,
  Upload,
  Download,
  Link,
  Save,
  FileSpreadsheet,
  Bell,
  Keyboard,
  ChevronDown,
  Layers,
  Boxes,
  Truck,
  Clock,
  Cloud,
  Settings,
  LogOut,
  ShieldCheck,
  Lock,
  PanelLeftOpen,
  SlidersHorizontal,
  Smartphone,
  Zap,
} from 'lucide-react';
import PWAInstallButton from '../common/PWAInstallButton';
import LanguageSwitcher from '../common/LanguageSwitcher';
import SyncButtons from '../common/SyncButtons';
import { analytics } from '../../../services/AnalyticsService';
import { notificationService } from '../../../services/NotificationService';
import { getParentModuleForTab } from './navConfig';
import { storageService } from '../../../utils/storageService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { AuthorizationService } from '../../../core/security/AuthorizationService';
import { SecurityService } from '../../../core/security/SecurityService';
import {
  useWorkspaceProfile,
  isTabVisibleInWorkspace,
  canLaunchSoloFieldLedger,
} from '../../../core/workspace/workspaceProfile';
import { launchFieldLedgerPreferLan } from '../../../services/fieldLedgerLanClient';
import { canAccessShiftRapidEntry } from '../../../application/services/shiftRapidEntryService';
import { useGmaoStore } from '../../../store/useGmaoStore';
import {
  canViewMakerCheckerValidation,
  normalizeTabsCapsuleMode,
  type TabsCapsuleMode,
} from './appearanceBootstrap';
import TabsCapsuleBar from './TabsCapsuleBar';
import ShellModeSwitcher from '../common/ShellModeSwitcher';
import NexusBrandIcon from '../common/icons/NexusBrandIcon';
import { CommandPaletteCtrlK } from '../common/CommandPaletteCtrlK';
import { buildUnifiedSearchCatalog } from '../../../application/services/or/ClosedLoopOrAdapter';
import { useTranslation } from '../../../i18n/I18nContext';

// NH-9: Isolated 1Hz Shift Clock component to prevent re-rendering the entire Header every second
function HeaderShiftClock({ tooltip, locale = 'fr-FR' }: { tooltip?: string; locale?: string }) {
  const [currentTime, setCurrentTime] = useState(() => {
    const d = new Date();
    return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const d = new Date();
      setCurrentTime(d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 1000);
    return () => clearInterval(timer);
  }, [locale]);

  return (
    <div
      data-testid="header-shift-clock"
      className="hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-slate-100/90 border border-slate-200/90 text-slate-700 text-[11px] font-mono font-bold tabular-nums shadow-2xs select-none shrink-0"
      title={tooltip || 'Horloge de poste industrielle (Temps Réel)'}
      aria-label={`${tooltip || 'Horloge'} : ${currentTime}`}
    >
      <Clock className="w-3.5 h-3.5 text-accent-main animate-pulse shrink-0" aria-hidden="true" />
      <span>{currentTime}</span>
    </div>
  );
}

export default function Header({
  currentTab,
  setCurrentTab,
  filters,
  _navigation,
  counts = {},
  setMobileMenuOpen,
  fileInputRef,
  handleImportFile,
  handleExportExcel,
  exportMasterTopologyWorkbook,
  exportInventoryMaterialsWorkbook,
  exportMovementsUnifiedWorkbook,
  linkedFileName,
  onDirectLink,
  onDirectSave,
  stockItems,
  currentUser,
  onOpenShortcuts,
  onOpenShiftRapidEntry,
  onLogout,
  showToast,
  desktopSidebarCollapsed = false,
  onToggleDesktopSidebar,
  tabsCapsuleMode: tabsCapsuleModeProp,
}: any) {
  const { t, language } = useTranslation();
  const clockLocale = language === 'en' ? 'en-GB' : language === 'ar' ? 'ar-MA-u-nu-latn' : 'fr-FR';
  const [topologyMenuOpen, setTopologyMenuOpen] = useState(false);
  const [syncMenuOpen, setSyncMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const topologyMenuRef = useRef<HTMLDivElement | null>(null);
  const syncMenuRef = useRef<HTMLDivElement | null>(null);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const notifMenuRef = useRef<HTMLDivElement | null>(null);
  const [sidebarStyle, setSidebarStyle] = useState(() => {
    return storageService.getItem(STORAGE_KEYS.SIDEBAR_STYLE) || 'floating';
  });
  const [localTabsCapsuleMode, setLocalTabsCapsuleMode] = useState<TabsCapsuleMode>(() =>
    normalizeTabsCapsuleMode(storageService.getItem(STORAGE_KEYS.TABS_CAPSULE_MODE))
  );
  const effectiveTabsCapsuleMode: TabsCapsuleMode = tabsCapsuleModeProp
    ? normalizeTabsCapsuleMode(tabsCapsuleModeProp)
    : localTabsCapsuleMode;

  // RBAC Capability Guards (Fail-Closed — NH-1)
  const canExportData =
    Boolean(currentUser) &&
    (AuthorizationService.hasPermission(currentUser, 'stock.export') ||
      AuthorizationService.hasPermission(currentUser, 'report.export'));
  const canImportData =
    Boolean(currentUser) &&
    (AuthorizationService.hasPermission(currentUser, 'settings.restore') ||
      AuthorizationService.hasPermission(currentUser, 'settings.manage'));
  const canDirectLinkOrSave =
    Boolean(currentUser) &&
    !AuthorizationService.isReadOnly(currentUser) &&
    (AuthorizationService.hasPermission(currentUser, 'settings.backup') ||
      AuthorizationService.hasPermission(currentUser, 'stock.export'));
  const canSyncServer =
    Boolean(currentUser) &&
    !AuthorizationService.isReadOnly(currentUser) &&
    (AuthorizationService.hasPermission(currentUser, 'settings.backup') ||
      AuthorizationService.hasPermission(currentUser, 'stock.export'));
  const workspaceProfile = useWorkspaceProfile();
  const canAccessSettings =
    Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'settings');
  const canAccessAppearance =
    Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'appearance');
  const canViewValidation =
    workspaceProfile.governanceMode !== 'SOLO_DIRECT' &&
    canViewMakerCheckerValidation(currentUser);

  const orMachines = useGmaoStore((s) => s.machines);
  const orRawStock = useGmaoStore((s) => s.rawStock);
  const orCorrective = useGmaoStore((s) => s.correctiveInterventions);
  const searchableCatalog = useMemo(() => {
    if (!currentUser) return [];
    return buildUnifiedSearchCatalog({
      machines: orMachines || [],
      stockItems: orRawStock || [],
      interventions: orCorrective || [],
    }).filter((item) => AuthorizationService.canAccessTab(currentUser, item.targetTab));
  }, [currentUser, orMachines, orRawStock, orCorrective]);

  const [headerClockEnabled, setHeaderClockEnabled] = useState(() => {
    return storageService.getItem(STORAGE_KEYS.HEADER_CLOCK) !== 'false';
  });

  useEffect(() => {
    const handleAppearanceChanged = (e: any) => {
      if (e?.detail?.headerClockEnabled !== undefined) {
        setHeaderClockEnabled(e.detail.headerClockEnabled);
      }
      if (e?.detail?.sidebarStyle !== undefined) {
        setSidebarStyle(e.detail.sidebarStyle);
      }
      if (e?.detail?.tabsCapsuleMode !== undefined) {
        setLocalTabsCapsuleMode(normalizeTabsCapsuleMode(e.detail.tabsCapsuleMode));
      }
    };
    window.addEventListener('gmao_appearance_changed', handleAppearanceChanged);
    return () => window.removeEventListener('gmao_appearance_changed', handleAppearanceChanged);
  }, []);

  // DEPTH-DEFENSE-LIGHT: 1-Click Application Screen Lock (preserves all data & current tab, requires password to resume)
  const handleLockScreen = () => {
    try {
      if (currentUser) {
        SecurityService.saveSessionSecure('gmao_screen_locked_account', {
          username: currentUser.username || currentUser.code || 'admin',
          role: currentUser.role || 'ADMIN',
          name: currentUser.name || 'Administrateur',
        });
      }
      SecurityService.saveSessionSecure(
        'gmao_session_idle_expired',
        t(
          'header.lock_screen_banner',
          'Écran verrouillé — Veuillez saisir votre mot de passe pour reprendre votre session.'
        )
      );
    } catch {
      // ignore storage errors
    }
    setUserMenuOpen(false);
    showToast?.(t('header.lock_screen_toast', 'Écran verrouillé par sécurité'), 'info');
    onLogout?.({ preserveActiveTab: true });
  };

  useEffect(() => {
    function handleClickOutside(event) {
      if (topologyMenuRef.current && !topologyMenuRef.current.contains(event.target)) {
        setTopologyMenuOpen(false);
      }
      if (syncMenuRef.current && !syncMenuRef.current.contains(event.target)) {
        setSyncMenuOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
      if (notifMenuRef.current && !notifMenuRef.current.contains(event.target)) {
        setNotifMenuOpen(false);
      }
    }
    function handleEscapeKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setTopologyMenuOpen(false);
        setSyncMenuOpen(false);
        setUserMenuOpen(false);
        setNotifMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscapeKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscapeKey);
    };
  }, []);
  const activeParent = getParentModuleForTab(currentTab);
  const childTabs = useMemo(() => {
    const rawChildren = activeParent.children || [];
    if (!currentUser) return [];
    return rawChildren.filter(
      (c) =>
        AuthorizationService.canAccessTab(currentUser, c.id) &&
        isTabVisibleInWorkspace(c.id, workspaceProfile)
    );
  }, [activeParent, currentUser, workspaceProfile]);

  // Smart Dynamic Breadcrumbs Calculation (NH-8: Fail-Closed RBAC-guarded links & NH-6: Corrective sub-routes)
  const breadcrumbs = useMemo(() => {
    const canGoTo = (tabId: string) =>
      Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, tabId);

    // 1. MODULE: STOCK PDR & ITS SUB-PAGES
    if (activeParent.id === 'stock') {
      const rootCrumb = {
        id: 'stock-root',
        label: t('nav.stock', 'Stock PDR'),
        onClick: canGoTo('stock')
          ? () => {
              filters?.setStockTypeFilter?.('ALL');
              filters?.setStockSearch?.('');
              filters?.setDiagTypeFilter?.('ALL');
              setCurrentTab('stock');
            }
          : undefined,
        title: t('nav.stock', 'Retourner au Stock PDR (Réinitialiser les filtres)'),
      };

      if (currentTab === 'stock') {
        if (filters?.stockTypeFilter && filters.stockTypeFilter !== 'ALL') {
          return [
            rootCrumb,
            {
              id: 'stock-type-filter',
              label: `${t('common.type', 'Type')}: ${filters.stockTypeFilter}`,
              onClick: canGoTo('types') ? () => setCurrentTab('types') : undefined,
              title: canGoTo('types')
                ? `${t('nav.subtabs.types', 'Types PDR')} (${filters.stockTypeFilter})`
                : `${t('common.type', 'Type')}: ${filters.stockTypeFilter}`,
            },
            {
              id: 'stock-articles',
              label: t('nav.subtabs.stock', 'Articles'),
              active: true,
            },
          ];
        }
        if (filters?.stockSearch) {
          return [
            rootCrumb,
            {
              id: 'stock-search-filter',
              label: `${t('common.reference', 'Réf')}: ${filters.stockSearch}`,
              onClick: () => filters?.setStockSearch?.(''),
              title: t('common.filters.reset', 'Effacer la recherche par référence'),
              active: true,
            },
          ];
        }
        return [
          {
            ...rootCrumb,
            label: t('nav.stock', 'Stock PDR'),
            active: false,
          },
          {
            id: 'stock-articles',
            label: t('nav.subtabs.stock', 'Stock Articles'),
            active: true,
          },
        ];
      }

      if (currentTab === 'types') {
        return [
          rootCrumb,
          {
            id: 'types-page',
            label: t('nav.subtabs.types', 'Types PDR'),
            active: true,
          },
        ];
      }

      if (currentTab === 'designations' || currentTab === 'diagnostics') {
        if (filters?.diagTypeFilter && filters.diagTypeFilter !== 'ALL') {
          return [
            rootCrumb,
            {
              id: 'type-filtered-breadcrumb',
              label: `${t('common.type', 'Type')}: ${filters.diagTypeFilter}`,
              onClick: canGoTo('types') ? () => setCurrentTab('types') : undefined,
              title: canGoTo('types')
                ? `${t('nav.subtabs.types', 'Types PDR')} (${filters.diagTypeFilter})`
                : `${t('common.type', 'Type')}: ${filters.diagTypeFilter}`,
            },
            {
              id: 'designations-page',
              label: t('nav.subtabs.designations', 'Désignations'),
              active: true,
            },
          ];
        }
        return [
          rootCrumb,
          {
            id: 'designations-page',
            label: t('nav.subtabs.designations', 'Désignations PDR'),
            active: true,
          },
        ];
      }

      if (currentTab === 'sortie') {
        return [
          rootCrumb,
          {
            id: 'mouvements-page',
            label: t('nav.subtabs.sortie', 'Mouvements'),
            active: true,
          },
        ];
      }
    }

    // 2. MODULE: ENTREPÔT & ITS SUB-PAGES
    if (activeParent.id === 'entrepot') {
      const rootCrumb = {
        id: 'entrepot-root',
        label: t('nav.entrepot', 'Entrepôt'),
        onClick: canGoTo('entrepot')
          ? () => {
              filters?.setWhFamilyFilter?.('ALL');
              filters?.setWhTemplateFilter?.('ALL');
              filters?.setWhTypeFilter?.('ALL');
              filters?.setWhNatureFilter?.('ALL');
              filters?.setCompTemplateFamilyFilter?.('');
              filters?.setPartDesignationTypeFilter?.('');
              setCurrentTab('entrepot');
            }
          : undefined,
        title: t('nav.entrepot', "Aller à l'Entrepôt"),
      };

      if (currentTab === 'entrepot') {
        return [
          rootCrumb,
          { id: 'wh-stock', label: t('nav.subtabs.entrepot', 'Stock Entrepôt'), active: true },
        ];
      }
      if (currentTab === 'comp_groups') {
        return [
          rootCrumb,
          { id: 'comp-groups', label: t('nav.subtabs.comp_groups', 'Groupes Composants'), active: true },
        ];
      }
      if (currentTab === 'comp_families') {
        return [
          rootCrumb,
          { id: 'comp-families', label: t('nav.subtabs.comp_families', 'Familles Composants'), active: true },
        ];
      }
      if (currentTab === 'comp_templates') {
        if (filters?.compTemplateFamilyFilter) {
          return [
            rootCrumb,
            {
              id: 'comp-fam-link',
              label: `${t('nav.subtabs.families', 'Famille')}: ${filters.compTemplateFamilyFilter}`,
              onClick: canGoTo('comp_families') ? () => setCurrentTab('comp_families') : undefined,
              title: t('nav.subtabs.comp_families', 'Retourner aux Familles Composants'),
            },
            { id: 'comp-templates', label: t('nav.subtabs.comp_templates', 'Templates Composants'), active: true },
          ];
        }
        return [
          rootCrumb,
          { id: 'comp-templates', label: t('nav.subtabs.comp_templates', 'Templates Composants'), active: true },
        ];
      }
      if (currentTab === 'part_groups') {
        return [
          rootCrumb,
          { id: 'part-groups', label: t('nav.subtabs.part_groups', 'Groupes Parts'), active: true },
        ];
      }
      if (currentTab === 'part_types') {
        return [
          rootCrumb,
          { id: 'part-types', label: t('nav.subtabs.part_types', 'Types Parts'), active: true },
        ];
      }
      if (currentTab === 'part_designations') {
        if (filters?.partDesignationTypeFilter) {
          return [
            rootCrumb,
            {
              id: 'part-type-link',
              label: `${t('common.type', 'Type')}: ${filters.partDesignationTypeFilter}`,
              onClick: canGoTo('part_types') ? () => setCurrentTab('part_types') : undefined,
              title: t('nav.subtabs.part_types', 'Retourner aux Types Parts'),
            },
            { id: 'part-designations', label: t('nav.subtabs.part_designations', 'Désignations Parts'), active: true },
          ];
        }
        return [
          rootCrumb,
          { id: 'part-designations', label: t('nav.subtabs.part_designations', 'Désignations Parts'), active: true },
        ];
      }
    }

    // 3. MODULE: MACHINES & ITS SUB-PAGES
    if (activeParent.id === 'machines') {
      const rootCrumb = {
        id: 'machines-root',
        label: t('nav.machines', 'Machines'),
        onClick: canGoTo('machines')
          ? () => {
              filters?.setMchFamilyFilter?.('ALL');
              filters?.setMchTemplateFilter?.('ALL');
              filters?.setTemplateFamilyFilter?.('ALL');
              setCurrentTab('machines');
            }
          : undefined,
        title: t('nav.machines', 'Aller aux Machines'),
      };

      if (currentTab === 'machines') {
        if (filters?.mchFamilyFilter && filters.mchFamilyFilter !== 'ALL') {
          return [
            rootCrumb,
            {
              id: 'mch-fam-link',
              label: `${t('nav.subtabs.families', 'Famille')}: ${filters.mchFamilyFilter}`,
              onClick: canGoTo('families') ? () => setCurrentTab('families') : undefined,
              title: canGoTo('families') ? t('nav.subtabs.families', 'Voir la Famille') : `${t('nav.subtabs.families', 'Famille')}: ${filters.mchFamilyFilter}`,
            },
            { id: 'mch-list', label: t('nav.subtabs.machines', 'Machines Registered'), active: true },
          ];
        }
        return [
          rootCrumb,
          { id: 'mch-list', label: t('nav.subtabs.machines', 'Machines Registered'), active: true },
        ];
      }
      if (currentTab === 'families') {
        return [rootCrumb, { id: 'mch-fam', label: t('nav.subtabs.families', 'Familles'), active: true }];
      }
      if (currentTab === 'templates') {
        if (filters?.templateFamilyFilter && filters.templateFamilyFilter !== 'ALL') {
          return [
            rootCrumb,
            {
              id: 'tmpl-fam-link',
              label: `${t('nav.subtabs.families', 'Famille')}: ${filters.templateFamilyFilter}`,
              onClick: canGoTo('families') ? () => setCurrentTab('families') : undefined,
              title: canGoTo('families')
                ? t('nav.subtabs.families', 'Retourner aux Familles')
                : `${t('nav.subtabs.families', 'Famille')}: ${filters.templateFamilyFilter}`,
            },
            { id: 'tmpl-list', label: t('nav.subtabs.templates', 'Templates'), active: true },
          ];
        }
        return [rootCrumb, { id: 'tmpl-list', label: t('nav.subtabs.templates', 'Templates'), active: true }];
      }
      if (currentTab === 'blueprints') {
        return [rootCrumb, { id: 'mch-blueprints', label: t('nav.subtabs.blueprints', 'Blueprints'), active: true }];
      }
    }

    // 4. MODULE: CORRECTIVE SUB-TABS (NH-6 & NH-10)
    if (
      activeParent.id === 'corrective' &&
      String(currentTab || '').startsWith('corrective_') &&
      currentTab !== 'corrective_referentiel'
    ) {
      const subTabLabels: Record<string, string> = {
        corrective_di: t('nav.subtabs.corrective_di', 'Demandes (DI)'),
        corrective_bt: t('nav.subtabs.corrective_bt', 'Bons de Travail (BT)'),
        corrective_live: t('nav.subtabs.corrective_live', 'Intervention Live'),
        corrective_besoins: t('nav.subtabs.corrective_besoins', 'Besoins & Main Courante'),
        corrective_atelier: t('nav.subtabs.corrective_atelier', 'Atelier Mécanique (BR / RECT)'),
        corrective_cloture: t('nav.subtabs.corrective_cloture', 'Clôture & Rapports'),
        corrective_analyse: t('nav.subtabs.corrective_analytics', 'Analytique & Pareto'),
        corrective_analytics: t('nav.subtabs.corrective_analytics', 'Analytique & Pareto'),
        corrective_history: t('nav.subtabs.corrective_history', 'Historique'),
        corrective_pieces: t('nav.subtabs.corrective_pieces', 'Pièces Consommées'),
      };
      const parentLabel = t(`nav.${activeParent.id}`, activeParent.label);
      return [
        {
          id: 'corrective-parent',
          label: parentLabel,
          onClick: canGoTo('corrective') ? () => setCurrentTab('corrective') : undefined,
          title: parentLabel,
        },
        {
          id: `${currentTab}-child`,
          label: subTabLabels[currentTab] || t('nav.subtabs.corrective', 'Correctif Hub'),
          active: true,
        },
      ];
    }

    // 5. OTHER MODULES & FALLBACK (NH-7: Only navigate to allowed child & NH-10: Localized)
    const activeChild = childTabs.find((c) => c.id === currentTab);
    const parentLabel = t(`nav.${activeParent.id}`, activeParent.label);
    if (activeChild && activeChild.label !== activeParent.label) {
      const firstAllowedChild = childTabs[0]?.id;
      const childLabel = t(`nav.subtabs.${activeChild.id}`, activeChild.label);
      return [
        {
          id: `${activeParent.id}-parent`,
          label: parentLabel,
          onClick: firstAllowedChild ? () => setCurrentTab(firstAllowedChild) : undefined,
          title: parentLabel,
        },
        {
          id: `${activeChild.id}-child`,
          label: childLabel,
          active: true,
        },
      ];
    }

    return [
      {
        id: `${activeParent.id}-current`,
        label: parentLabel,
        active: true,
      },
    ];
  }, [activeParent, currentTab, setCurrentTab, childTabs, filters, currentUser, t]);

  const onExportWithTracking = () => {
    if (!canExportData) return;
    analytics.track('excel_exported', 'excel', { timestamp: Date.now() });
    handleExportExcel?.();
  };

  const onImportWithTracking = (e) => {
    if (!canImportData) return;
    analytics.track('excel_imported', 'excel', { fileName: e.target.files?.[0]?.name });
    handleImportFile?.(e);
  };

  const onSaveWithTracking = () => {
    if (!canDirectLinkOrSave) return;
    analytics.track('excel_direct_save', 'excel', { fileName: linkedFileName });
    onDirectSave?.();
  };

  const handleEnableBrowserNotifications = async () => {
    if (notificationService.isSupported()) {
      const perm = await notificationService.requestPermission();
      if (perm === 'granted') {
        notificationService.notify('🔔 Notifications GMAO/EAM Nexus', {
          body: 'Les notifications d’alertes de stock et de sauvegarde sont maintenant actives.',
        });
        showToast?.(t('header.notifications_enabled_toast', 'Notifications système actives'), 'success');
        setNotifMenuOpen(false);
        return;
      }
    }
    showToast?.(t('header.notifications_enabled_toast', 'Notifications système actives'), 'info');
    setNotifMenuOpen(false);
  };

  const isStandardFixed = sidebarStyle === 'standard';
  const isInlineTabsActive = effectiveTabsCapsuleMode === 'inline' && childTabs.length > 0;
  const hasMultipleInlineTabs = effectiveTabsCapsuleMode === 'inline' && childTabs.length > 1;

  return (
    <header
      role="banner"
      className={`sticky select-none transition-all duration-200 ${
        isStandardFixed
          ? desktopSidebarCollapsed
            ? 'top-0 z-30 w-full ml-0 bg-white/95 backdrop-blur-md border-b border-zinc-200/90 shadow-2xs my-0 rounded-none h-16 flex items-center'
            : 'top-0 z-30 w-full lg:w-[calc(100%-270px)] lg:ml-[270px] bg-white/95 backdrop-blur-md border-b border-zinc-200/90 shadow-2xs my-0 rounded-none h-16 flex items-center'
          : 'top-2 sm:top-3 z-30 w-[calc(100%-0.75rem)] sm:w-[calc(100%-1.25rem)] lg:w-[calc(100%-2rem)] xl:w-[calc(100%-2.5rem)] 2xl:w-[calc(100%-3rem)] max-w-[2200px] mx-auto rounded-[22px] sm:rounded-full bg-white/95 backdrop-blur-xl border border-zinc-200/90 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] my-2 sm:my-3 overflow-visible'
      }`}
    >
      <div className={`flex items-center justify-between gap-1.5 sm:gap-2.5 w-full min-w-0 ${isStandardFixed ? 'px-4 sm:px-6 py-0' : 'px-2.5 sm:px-4 py-1.5 sm:py-2'}`}>
        {/* Left: Brand Capsule (strictly non-shrinkable; hidden on desktop in uncollapsed standard mode) */}
        <div
          className={`flex items-center gap-1.5 sm:gap-2 shrink-0 ${
            isStandardFixed && !desktopSidebarCollapsed ? 'lg:hidden' : ''
          }`}
        >
          {/* Menu Drawer Button: visible exclusively on mobile/tablet (drawer); hidden on desktop */}
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="flex lg:hidden w-8 h-8 rounded-full bg-white border border-zinc-200/90 items-center justify-center text-zinc-700 hover:text-black hover:border-zinc-300 shadow-xs hover:shadow-md cursor-pointer transition-all shrink-0 focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden"
            aria-label={t('header.open_menu_aria', 'Ouvrir le menu de navigation complet')}
            title={t('header.open_menu_title', 'Menu complet des modules et sections')}
            aria-haspopup="dialog"
          >
            <Menu size={15} />
          </button>

          {/* Desktop Reopen Sidebar Circular Pill (Only shown in Standard Fixed mode when collapsed) */}
          {isStandardFixed && desktopSidebarCollapsed && onToggleDesktopSidebar && (
            <button
              type="button"
              onClick={onToggleDesktopSidebar}
              className="hidden lg:flex w-8 h-8 rounded-full bg-white/95 hover:bg-accent-subtle border border-zinc-200/90 hover:border-accent-main items-center justify-center text-zinc-600 hover:text-accent-main shadow-2xs hover:shadow-sm cursor-pointer transition-all duration-200 shrink-0 group focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden"
              aria-label={t('nav.open_sidebar', 'Déplier le menu latéral')}
              title={t('nav.open_sidebar', 'Déplier le menu latéral')}
            >
              <PanelLeftOpen className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
          )}

          {/* Brand Capsule Pill: Always visible in Floating/Collapsed mode, and on <1024px mobile/tablet in Standard mode */}
          <button
            onClick={() => setCurrentTab('dashboard')}
            data-testid="header-brand-capsule"
            className={`${
              !isStandardFixed || desktopSidebarCollapsed ? 'flex' : 'flex lg:hidden'
            } items-center gap-2 px-1.5 ${
              isInlineTabsActive ? '2xl:px-2.5' : 'xl:px-2.5'
            } py-1 rounded-full bg-white border border-zinc-200/90 shadow-[0_2px_8px_rgba(0,0,0,0.04)] hover:border-accent-main hover:shadow-md transition-all cursor-pointer shrink-0 group focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden`}
            title="GMAO/EAM Nexus — Tableau de bord"
            aria-label="Tableau de bord GMAO/EAM Nexus"
          >
              <NexusBrandIcon
                size="sm"
                variant="accent"
                animated
                className="group-hover:scale-105 transition-transform"
              />

              {/* Brand Title & Subtitle */}
              <div className={`text-left leading-tight pr-0.5 ${isInlineTabsActive ? 'hidden 2xl:block' : 'hidden xl:block'}`}>
                <div className="font-bold text-[12px] tracking-tight text-zinc-900 flex items-center gap-1">
                  <span>GMAO/EAM</span>
                  <span className="text-[8.5px] font-extrabold uppercase px-1 py-0.1 rounded-md bg-accent-badge">
                    NEXUS
                  </span>
                </div>
                <div className="hidden 2xl:block text-[9.5px] font-semibold text-accent-main tracking-tight truncate max-w-[125px]">
                  {t('header.brand_subtitle', 'Maintenance Industrielle')}
                </div>
              </div>
            </button>
        </div>

        {/* Smart Breadcrumb Navigation Capsule (Visually hidden when inline multi-tabs occupy the center capsule) */}
        <div
          className={`items-center gap-1.5 min-w-0 shrink overflow-hidden ${
            hasMultipleInlineTabs
              ? 'hidden'
              : isStandardFixed
              ? 'flex px-2.5 py-1 rounded-lg bg-zinc-100/80 border border-zinc-200/70 text-xs shadow-none max-w-[180px] lg:max-w-[260px] xl:max-w-[340px] 2xl:max-w-[440px]'
              : 'hidden md:flex px-2.5 py-1 rounded-full bg-white border border-zinc-200/90 shadow-[0_2px_8px_rgba(0,0,0,0.04)] max-w-[220px] lg:max-w-[300px] 2xl:max-w-[440px]'
          }`}
          role="navigation"
          aria-label={t('header.breadcrumbs_aria', "Fil d'Ariane (Breadcrumbs)")}
        >
          <span className="w-2 h-2 rounded-full bg-accent-main animate-pulse shrink-0" aria-hidden="true" />
          <ol className="flex items-center gap-1.5 text-xs tracking-tight truncate m-0 p-0 list-none">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <li key={`${crumb.id || 'crumb'}-${idx}`} className="inline-flex items-center gap-1.5 min-w-0">
                  {idx > 0 && (
                    <span className="text-zinc-300 font-normal select-none shrink-0" aria-hidden="true">
                      /
                    </span>
                  )}
                  {(crumb as any).onClick && !isLast ? (
                    <button
                      type="button"
                      onClick={(crumb as any).onClick}
                      title={(crumb as any).title || `Aller à ${crumb.label}`}
                      className="text-zinc-500 hover:text-accent-main hover:underline font-semibold cursor-pointer truncate transition-colors focus-visible:outline-hidden"
                    >
                      {crumb.label}
                    </button>
                  ) : (
                    <span
                      className={`truncate ${
                        isLast
                          ? 'font-bold text-zinc-900'
                          : 'font-semibold text-zinc-600'
                      }`}
                      title={crumb.label}
                    >
                      {crumb.label}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        {/* Center: Inline Tabs Capsule (when mode === 'inline') or clean flexible spacer (when floating_top / floating_bottom) */}
        {effectiveTabsCapsuleMode === 'inline' ? (
          <TabsCapsuleBar
            mode="inline"
            currentTab={currentTab}
            setCurrentTab={setCurrentTab}
            currentUser={currentUser}
            counts={counts}
          />
        ) : (
          <div className="flex-1 min-w-0" aria-hidden="true" />
        )}

        {/* Right: Actions & Tools (Smartly decongested per Workspace Mode, Role & Tabs Mode) */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {workspaceProfile.preset === 'CENTRAL_COORDINATOR' && (() => {
            const coordUserName = String(
              currentUser?.name || currentUser?.username || ''
            ).trim();
            const coordRoleTag = String(currentUser?.role || '').trim().toUpperCase();
            const coordContextSuffix = coordUserName
              ? ` • ${coordUserName}${coordRoleTag ? ` (${coordRoleTag})` : ''}`
              : '';
            return (
              <button
                type="button"
                data-testid="header-central-coordinator-badge"
                onClick={() => {
                  if (!canAccessSettings) return;
                  storageService.setItem(STORAGE_KEYS.SETTINGS_TARGET_TAB, 'admin');
                  setCurrentTab('settings');
                }}
                className={`h-8 hidden sm:inline-flex items-center gap-1.5 px-2 sm:px-2.5 rounded-full text-[11px] font-extrabold border transition shrink-0 max-w-[240px] ${
                  canAccessSettings
                    ? 'bg-sky-50 hover:bg-sky-100 border-sky-300/90 text-sky-800 dark:bg-sky-950/60 dark:hover:bg-sky-900/60 dark:border-sky-700/80 dark:text-sky-200 cursor-pointer'
                    : 'bg-sky-50/80 border-sky-200 text-sky-800 dark:bg-sky-950/50 dark:border-sky-800 dark:text-sky-200 cursor-default'
                }`}
                title={
                  canAccessSettings
                    ? `Mode Coordinateur Central actif (COORDINATOR_DIRECT)${coordContextSuffix} — Cliquer pour configurer dans Paramètres > Sécurité & Comptes`
                    : `Mode Coordinateur Central actif (Exécution directe contrôlée)${coordContextSuffix}`
                }
                aria-label={`Mode Coordinateur Central actif${coordContextSuffix}`}
              >
                <span className="w-2 h-2 rounded-full bg-sky-500 shrink-0" aria-hidden="true" />
                {isInlineTabsActive ? (
                  <>
                    <span className="tracking-tight 2xl:hidden">COORD</span>
                    <span className="tracking-tight hidden 2xl:inline">COORDINATEUR</span>
                  </>
                ) : (
                  <span className="tracking-tight">COORDINATEUR</span>
                )}
                {coordUserName && (
                  <span
                    data-testid="header-central-coordinator-actor"
                    className={`${isInlineTabsActive ? 'hidden 2xl:inline' : 'hidden xl:inline'} font-semibold text-sky-700/90 dark:text-sky-300/90 truncate max-w-[115px]`}
                  >
                    • {coordUserName}
                  </span>
                )}
              </button>
            );
          })()}
          {canAccessShiftRapidEntry(currentUser?.role, workspaceProfile) &&
            typeof onOpenShiftRapidEntry === 'function' && (
              <button
                type="button"
                data-testid="header-shift-rapid-entry-btn"
                onClick={onOpenShiftRapidEntry}
                className="h-8 inline-flex items-center gap-1.5 px-2.5 sm:px-3 rounded-full text-[11px] font-extrabold bg-accent-main hover:bg-accent-hover text-white shadow-xs transition active:scale-[0.98] shrink-0 cursor-pointer"
                title="Saisie Rapide Fin de Poste — BT, Préventif & Sortie PDR (Alt+Shift+S)"
                aria-label="Ouvrir la Saisie Rapide Fin de Poste"
              >
                <Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="tracking-tight whitespace-nowrap">Saisie Poste</span>
              </button>
            )}
          {workspaceProfile.preset === 'SOLO_EXPERT' && (
            <>
              <button
                type="button"
                data-testid="header-workspace-mode-pill"
                onClick={() => {
                  if (!canAccessSettings) return;
                  storageService.setItem(STORAGE_KEYS.SETTINGS_TARGET_TAB, 'admin');
                  setCurrentTab('settings');
                }}
                className={`h-8 hidden sm:inline-flex items-center gap-1.5 px-2 sm:px-2.5 rounded-full text-[11px] font-extrabold border transition shrink-0 ${
                  canAccessSettings
                    ? 'bg-amber-50 hover:bg-amber-100 border-amber-300/90 text-amber-800 cursor-pointer'
                    : 'bg-amber-50/80 border-amber-200 text-amber-800 cursor-default'
                }`}
                title={
                  canAccessSettings
                    ? 'Mode Solo Expert actif (Exécution directe terrain) — Cliquer pour configurer dans Paramètres > Sécurité & Comptes'
                    : 'Mode Solo Expert actif (Exécution directe terrain)'
                }
                aria-label="Mode Solo Expert actif"
              >
                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                {isInlineTabsActive ? (
                  <>
                    <span className="tracking-tight 2xl:hidden">SOLO</span>
                    <span className="tracking-tight hidden 2xl:inline">SOLO EXPERT</span>
                  </>
                ) : (
                  <span className="tracking-tight">SOLO EXPERT</span>
                )}
              </button>
              {canLaunchSoloFieldLedger(currentUser?.role, workspaceProfile) && (
                <button
                  type="button"
                  data-testid="header-launch-solo-field-ledger-btn"
                  onClick={() => {
                    const st = useGmaoStore.getState();
                    void launchFieldLedgerPreferLan({
                      source: 'NEXUS_DESKTOP',
                      currentUser,
                      zones: st.zones,
                      machines: st.machines,
                      stockItems: Array.isArray(stockItems) ? stockItems : st.rawStock,
                      correctiveInterventions: st.correctiveInterventions,
                      preventiveTasks: st.preventiveTasks,
                    });
                  }}
                  className={`h-8 inline-flex items-center gap-1.5 ${
                    isInlineTabsActive ? 'px-2 2xl:px-2.5' : 'px-2.5'
                  } rounded-full text-[11px] font-extrabold bg-blue-600 hover:bg-blue-700 text-white border border-blue-500 shadow-xs transition cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:outline-hidden`}
                  title="Ouvrir GMAO Field Ledger Mobile (One UI 8.5) synchronisé avec votre session Solo Expert"
                  aria-label="Ouvrir Field Ledger Mobile (One UI)"
                >
                  <Smartphone size={13} className="shrink-0" aria-hidden="true" />
                  <span className={`${isInlineTabsActive ? 'hidden 2xl:inline' : 'inline'} tracking-tight`}>
                    Field Ledger
                  </span>
                </button>
              )}
            </>
          )}
          {canViewValidation && (() => {
              const totalPending =
                Number(counts?.pendingSortieDemands || 0) +
                Number(counts?.pendingPreventiveValidation || 0) +
                Number(counts?.pendingCorrectiveValidation || 0);
              const isValidationCenterActive = currentTab === 'validation_center';
              return (
                <button
                  type="button"
                  onClick={() => setCurrentTab('validation_center')}
                  className={`h-8 flex items-center gap-1.5 px-2 sm:px-2.5 rounded-full text-xs font-extrabold transition cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden ${
                    isValidationCenterActive
                      ? 'bg-slate-900 text-white border border-slate-900 shadow-sm'
                      : totalPending > 0
                      ? 'bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 shadow-[0_2px_6px_rgba(225,29,72,0.12)]'
                      : 'bg-slate-100 hover:bg-slate-200/80 border border-slate-200/90 text-slate-700'
                  }`}
                  title={t('header.open_validation_center', 'Ouvrir le Centre de Validation unifié (Maker-Checker)')}
                  aria-label={`Centre de validation : ${totalPending} élément(s) à valider`}
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      totalPending > 0 ? 'bg-rose-600 animate-pulse' : 'bg-emerald-500'
                    }`}
                    aria-hidden="true"
                  />
                  {!isInlineTabsActive && (
                    <span className="hidden xl:inline text-[11px] tracking-tight">
                      {t('header.to_validate', 'À valider')}
                    </span>
                  )}
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-black font-mono leading-tight ${
                      isValidationCenterActive
                        ? 'bg-white/20 text-white'
                        : totalPending > 0
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {totalPending}
                  </span>
                </button>
              );
            })()}

          {canImportData && (
            <input
              type="file"
              ref={fileInputRef}
              onChange={onImportWithTracking}
              accept=".json,.xlsx,.xls"
              className="hidden"
              aria-label={t('header.import_excel', 'Importer un fichier JSON ou Excel')}
            />
          )}

          {/* Direct Link / Direct Save Button - Icon-Only in Emerald Theme (RBAC Guarded) */}
          {canDirectLinkOrSave && (
            linkedFileName ? (
              <div className="flex items-center gap-1 shrink-0">
                <span
                  className="hidden 2xl:inline-flex h-8 items-center gap-1.5 px-2.5 rounded-full text-[11px] font-mono font-bold text-accent-main bg-accent-subtle border border-accent-subtle shadow-2xs truncate max-w-[130px]"
                  title={`${t('header.linked_file', 'Fichier lié')} : ${linkedFileName}`}
                  aria-label={`${t('header.linked_file', 'Fichier lié')} : ${linkedFileName}`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-accent-main shrink-0" aria-hidden="true" />
                  <span className="truncate">{linkedFileName}</span>
                </span>
                <button
                  onClick={onSaveWithTracking}
                  className="w-8 h-8 rounded-full bg-accent-main hover:bg-accent-hover text-white flex items-center justify-center transition shadow-2xs cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden"
                  title={`${t('header.save_to_excel', 'Enregistrer vers Excel')} (${linkedFileName})`}
                  aria-label="Sauvegarder dans le fichier Excel lié"
                >
                  <Save size={15} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                onClick={onDirectLink}
                className="w-8 h-8 rounded-full bg-accent-subtle hover:bg-accent-100 border border-accent-subtle flex items-center justify-center text-accent-main transition shadow-[0_2px_6px_rgba(0,0,0,0.04)] hover:shadow-md cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden"
                title={t('header.link_excel', 'Lier un classeur miroir sortant (.xlsx — Type B)')}
                aria-label="Lier un classeur miroir sortant Excel .xlsx (Type B)"
              >
                <Link size={15} className="text-accent-main shrink-0" aria-hidden="true" />
              </button>
            )
          )}

          <PWAInstallButton variant="header" />

          {/* Explicit Server Sync Capsule & Popover Menu (RBAC Guarded) */}
          {canSyncServer && (
            <div className="relative shrink-0" ref={syncMenuRef}>
              <button
                type="button"
                onClick={() => setSyncMenuOpen((prev) => !prev)}
                className="h-8 flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 rounded-full bg-accent-subtle hover:bg-accent-100 border border-accent-subtle text-accent-main text-xs font-bold transition shadow-xs hover:shadow-md cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden group"
                title={t('header.sync_server', 'Synchronisation Serveur (Sauvegarde / Restauration)')}
                aria-label="Synchronisation Serveur gmao_state.json"
                aria-expanded={syncMenuOpen}
              >
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-accent-main" />
                </span>
                <Cloud size={14} className="text-accent-main group-hover:scale-110 transition-transform shrink-0" />
                {!isInlineTabsActive && (
                  <span className="hidden xl:inline text-[11px] font-extrabold tracking-tight">
                    {t('header.sync_server', 'Sync Serveur')}
                  </span>
                )}
                <ChevronDown
                  size={12}
                  className={`text-accent-main transition-transform duration-200 shrink-0 ${syncMenuOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {syncMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-80 bg-white rounded-2xl shadow-2xl border border-slate-200/90 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <SyncButtons
                    variant="dropdown"
                    showToast={showToast}
                    onCloseDropdown={() => setSyncMenuOpen(false)}
                  />
                </div>
              )}
            </div>
          )}

          <CommandPaletteCtrlK
            items={searchableCatalog}
            compactTrigger={isInlineTabsActive}
            onSelectItem={(item) => {
              if (!currentUser || !AuthorizationService.canAccessTab(currentUser, item.targetTab)) {
                showToast?.(
                  'Accès restreint : votre rôle ne dispose pas des droits requis pour cette section.',
                  'warning'
                );
                return;
              }
              if (typeof setCurrentTab === 'function') {
                setCurrentTab(item.targetTab);
              }
            }}
          />

          {/* Live Industrial Shift Clock (Configurable via Appearance — NH-9 isolated 1Hz component) */}
          {headerClockEnabled && (
            <HeaderShiftClock
              tooltip={t('header.clock_tooltip', 'Horloge de poste industrielle (Temps Réel)')}
              locale={clockLocale}
            />
          )}

          {/* Offline Language Switcher (Fixed-width trigger + floating popover — NH-13) */}
          <LanguageSwitcher compactLabel={isInlineTabsActive} />

          {/* DEPTH-DEFENSE-LIGHT: Quick Session / Screen Lock Button (replaces Light/Dark toggle in Header) */}
          <button
            type="button"
            onClick={handleLockScreen}
            data-testid="header-lock-screen-btn"
            className="w-8 h-8 rounded-full bg-white hover:bg-amber-50 border border-zinc-200 hover:border-amber-300 flex items-center justify-center text-zinc-600 hover:text-amber-700 transition shadow-[0_2px_6px_rgba(0,0,0,0.04)] hover:shadow-md cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-hidden group"
            title={t('header.lock_screen_tooltip', "Verrouiller l'écran (Protéger le poste sans perdre vos données)")}
            aria-label={t('header.lock_screen', "Verrouiller l'écran")}
          >
            <Lock size={14} className="text-zinc-600 group-hover:text-amber-700 transition-colors shrink-0" aria-hidden="true" />
          </button>

          {/* Export Excel Dropdown Menu - Unified across Floating and Standard modes (including collapsed sidebar) */}
          {canExportData && (
            <div className="relative hidden sm:block shrink-0" ref={topologyMenuRef} data-testid="header-export-menu">
              <button
                onClick={() => setTopologyMenuOpen((prev) => !prev)}
                className="h-8 flex items-center gap-1 px-2 sm:px-2.5 rounded-full bg-slate-900 hover:bg-black text-white text-xs font-bold transition shadow-[0_2px_8px_rgba(0,0,0,0.18)] hover:shadow-md cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden group"
                title={t('header.export_excel', 'Export externe Type B (Consultation Excel — non réimportable)')}
                aria-label="Menu d'exportation Excel externe (Type B)"
                aria-expanded={topologyMenuOpen}
              >
                <Download size={14} className="text-accent-400 group-hover:scale-110 transition-transform shrink-0" aria-hidden="true" />
                {!isInlineTabsActive && (
                  <span className="hidden xl:inline text-[11px] font-mono tracking-tight text-slate-100">
                    {t('header.export_short', 'Export')}
                  </span>
                )}
                <ChevronDown size={12} className={`text-slate-400 transition-transform duration-200 shrink-0 ${topologyMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {topologyMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-2xl shadow-2xl border border-slate-200/90 py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="px-3.5 py-1.5 border-b border-slate-100 mb-1">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 font-mono">
                      {t('header.type_b_banner', 'Type B — Export Externe (Non Réimportable)')}
                    </div>
                    <div className="text-xs font-bold text-slate-800">
                      {t('header.topology_hub_subtitle', 'Rapports & consultation externe')}
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setTopologyMenuOpen(false);
                      onExportWithTracking();
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-emerald-50/70 flex items-start gap-2.5 transition group cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition">
                      <FileSpreadsheet size={15} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 group-hover:text-emerald-800">
                        {t('header.workbook_full_title', 'Classeur Complet GMAO (.xlsx — Type B)')}
                      </div>
                      <div className="text-[10px] text-slate-500 font-medium">
                        {t('header.workbook_full_desc', 'Consultation & KPIs externes (ne pas réimporter)')}
                      </div>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      setTopologyMenuOpen(false);
                      exportMasterTopologyWorkbook?.();
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-blue-50/70 flex items-start gap-2.5 transition group cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition">
                      <Layers size={15} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 group-hover:text-blue-800">
                        Classeur 1 : GMAO_Topology_Master
                      </div>
                      <div className="text-[10px] text-slate-500 font-medium">
                        {t('header.workbook_1_desc', '6 feuilles (Zones, Machines, Staff, BOM...)')}
                      </div>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      setTopologyMenuOpen(false);
                      exportInventoryMaterialsWorkbook?.();
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-amber-50/70 flex items-start gap-2.5 transition group cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition">
                      <Boxes size={15} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 group-hover:text-amber-800">
                        Classeur 2 : GMAO_Inventory_Materials
                      </div>
                      <div className="text-[10px] text-slate-500 font-medium">
                        {t('header.workbook_2_desc', '3 feuilles (PDR, Warehouse, Part Types)')}
                      </div>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      setTopologyMenuOpen(false);
                      exportMovementsUnifiedWorkbook?.();
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-purple-50/70 flex items-start gap-2.5 transition group cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition">
                      <Truck size={15} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 group-hover:text-purple-800">
                        Classeur 3 : GMAO_Movements_Unified
                      </div>
                      <div className="text-[10px] text-slate-500 font-medium">
                        {t('header.workbook_3_desc', '2 feuilles (Mouvements, Sortie Externe)')}
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Import Paquet Type A Button - Unified across Floating and Standard modes (RBAC Guarded) */}
          {canImportData && (
            <button
              onClick={() => fileInputRef.current?.click()}
              data-testid="header-import-btn"
              className="hidden sm:flex w-8 h-8 rounded-full bg-white border border-zinc-200 items-center justify-center text-zinc-600 hover:text-black hover:border-zinc-300 transition shadow-[0_2px_6px_rgba(0,0,0,0.04)] hover:shadow-md cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden"
              title={t('header.import_excel', 'Importer un paquet JSON officiel (Type A — UnifiedImportPipeline)')}
              aria-label={t('header.import_excel', 'Importer un paquet JSON officiel Type A')}
            >
              <Upload size={15} aria-hidden="true" />
            </button>
          )}

          {/* 1-Click ShellPolicy Switcher (Auto / Desktop / Mobile — decongested on narrow standard+inline) */}
          <div
            className={`${
              isStandardFixed && !desktopSidebarCollapsed && isInlineTabsActive
                ? 'hidden xl:block'
                : 'hidden md:block'
            } shrink-0`}
          >
            <ShellModeSwitcher compact hideResolvedAtXl={isInlineTabsActive} />
          </div>

          {/* Standalone Shortcuts icon kept only on ultra-wide (2xl+); always available via F1 & User Menu */}
          <button
            onClick={onOpenShortcuts}
            className="hidden 2xl:flex w-8 h-8 rounded-full bg-white border border-zinc-200 items-center justify-center text-zinc-600 hover:text-black hover:border-zinc-300 transition shadow-[0_2px_6px_rgba(0,0,0,0.04)] hover:shadow-md cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden"
            title={t('header.shortcuts', 'Raccourcis clavier (F1)')}
            aria-label={t('header.shortcuts', 'Raccourcis clavier (F1)')}
          >
            <Keyboard size={15} aria-hidden="true" />
          </button>

          {/* NH-12: Interactive Notification Bell (Shown strictly when Maker-Checker validation applies; hidden in SOLO_EXPERT & non-validator roles) */}
          {canViewValidation && (() => {
            const totalPendingAlerts =
              Number(counts?.pendingSortieDemands || 0) +
              Number(counts?.pendingPreventiveValidation || 0) +
              Number(counts?.pendingCorrectiveValidation || 0);
            const canOpenValidation = canViewValidation;
            return (
              <div className="relative shrink-0" ref={notifMenuRef} data-testid="header-notifications-bell">
                <button
                  type="button"
                  onClick={() => setNotifMenuOpen((prev) => !prev)}
                  aria-expanded={notifMenuOpen}
                  aria-haspopup="menu"
                  className="w-8 h-8 rounded-full bg-white border border-zinc-200 flex items-center justify-center text-zinc-600 hover:text-black hover:border-zinc-300 transition shadow-[0_2px_6px_rgba(0,0,0,0.04)] hover:shadow-md relative cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden"
                  title={
                    totalPendingAlerts > 0
                      ? t('header.notifications_pending', `${totalPendingAlerts} élément(s) en attente de validation`, { count: totalPendingAlerts })
                      : t('header.notifications_title', "Centre d'alertes & notifications")
                  }
                  aria-label={t('header.notifications_title', "Centre d'alertes & notifications")}
                >
                  <Bell size={15} aria-hidden="true" />
                  <span
                    className={`absolute top-1 right-1 w-2 h-2 rounded-full ring-2 ring-white ${
                      totalPendingAlerts > 0 ? 'bg-rose-600 animate-pulse' : 'bg-emerald-500'
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {notifMenuOpen && (
                  <div
                    role="menu"
                    aria-label={t('header.notifications_title', "Centre d'alertes & notifications")}
                    className="absolute right-0 top-full mt-2 w-72 bg-white rounded-2xl shadow-2xl border border-slate-200/90 p-3 z-50 animate-in fade-in slide-in-from-top-2 duration-150 space-y-2.5"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <span className="text-xs font-extrabold text-slate-900">
                        {t('header.notifications_title', "Centre d'alertes & notifications")}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold font-mono ${
                          totalPendingAlerts > 0
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {totalPendingAlerts > 0 ? totalPendingAlerts : 'OK'}
                      </span>
                    </div>

                    {totalPendingAlerts > 0 ? (
                      <div className="rounded-xl bg-rose-50/80 border border-rose-200/80 p-2.5 space-y-2">
                        <div className="text-[11.5px] font-bold text-rose-900">
                          {t('header.notifications_pending', `${totalPendingAlerts} élément(s) en attente de validation`, { count: totalPendingAlerts })}
                        </div>
                        {canOpenValidation && (
                          <button
                            type="button"
                            onClick={() => {
                              setNotifMenuOpen(false);
                              setCurrentTab('validation_center');
                            }}
                            className="w-full py-1.5 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition cursor-pointer"
                          >
                            {t('header.open_validation_center', 'Ouvrir le Centre de Validation')}
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-2.5 text-[11.5px] font-semibold text-emerald-800 flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        <span>{t('header.notifications_all_clear', 'Aucune alerte de validation en attente')}</span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleEnableBrowserNotifications}
                      className="w-full py-1.5 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <Bell size={13} className="text-accent-main shrink-0" />
                      <span>{t('header.notifications_enable_browser', 'Activer les alertes navigateur')}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* User Profile Account Card Pill & Popover Menu (Shown in Floating, Collapsed Standard, or Mobile/Tablet) */}
          {Boolean(currentUser) && (
            <div
              className={`relative shrink-0 ${
                !isStandardFixed || desktopSidebarCollapsed ? 'block' : 'block lg:hidden'
              }`}
              ref={userMenuRef}
              data-testid="header-user-menu"
            >
              <button
                type="button"
                onClick={() => setUserMenuOpen((prev) => !prev)}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-white border border-zinc-200/90 shadow-[0_2px_8px_rgba(0,0,0,0.04)] hover:border-accent-main hover:shadow-md transition-all cursor-pointer shrink-0 group focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden"
                title={
                  currentUser?.personnelId
                    ? `${currentUser.name} (${currentUser.personnelId})`
                    : t('header.my_account', 'Mon Compte')
                }
                aria-label={`${t('header.my_account', 'Mon Compte')} : ${currentUser?.name || 'Administrateur'}`}
              >
                {/* Rounded Avatar Icon matching sidebar accent */}
                <div
                  className="w-6.5 h-6.5 rounded-lg bg-accent-main text-white font-extrabold text-[10px] flex items-center justify-center shadow-2xs shrink-0 group-hover:scale-105 transition-transform"
                  aria-hidden="true"
                >
                  {currentUser?.avatar || 'RM'}
                </div>
                {/* User Name & Role matching sidebar typography */}
                <div className={`${isInlineTabsActive ? 'hidden' : 'hidden 2xl:block'} text-left leading-tight min-w-0 max-w-[140px] pr-0.5`}>
                  <div className="text-[11.5px] font-bold text-slate-900 truncate flex items-center gap-1">
                    <span>{currentUser?.name || 'Administrateur'}</span>
                    {currentUser?.personnelId && (
                      <span className="text-[9.5px] font-mono text-blue-700 bg-blue-50 px-1 rounded border border-blue-200">
                        {currentUser.personnelId}
                      </span>
                    )}
                  </div>
                  <div className="text-[9.5px] font-semibold text-accent-main truncate">
                    {currentUser?.titleFr || currentUser?.role || 'Administrateur'}
                  </div>
                </div>
                <ChevronDown
                  size={12}
                  className={`text-slate-400 transition-transform duration-200 hidden sm:block shrink-0 ${userMenuOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  aria-label={t('header.user_menu_aria', 'Menu du compte utilisateur')}
                  className="absolute right-0 top-full mt-2 w-64 bg-white rounded-2xl shadow-2xl border border-slate-200/90 py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150"
                >
                  <div className="px-3.5 py-2.5 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-accent-main text-white font-extrabold text-xs flex items-center justify-center shadow-xs shrink-0">
                        {currentUser?.avatar || 'RM'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold text-slate-900 truncate flex items-center gap-1">
                          <span className="truncate">{currentUser?.name || 'Administrateur'}</span>
                          {currentUser?.personnelId && (
                            <span className="text-[9.5px] font-mono text-blue-700 bg-blue-50 px-1 py-0.2 rounded border border-blue-200 shrink-0">
                              {currentUser.personnelId}
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] font-semibold text-accent-main truncate mt-0.5 flex items-center gap-1">
                          <ShieldCheck size={11} className="shrink-0" />
                          <span className="truncate">{currentUser?.titleFr || currentUser?.role || 'Administrateur'}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="py-1 px-1.5 space-y-0.5">
                    {canAccessSettings && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setCurrentTab('settings');
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-slate-100 flex items-center gap-2.5 text-xs font-semibold text-slate-700 hover:text-slate-900 transition cursor-pointer"
                      >
                        <Settings size={14} className="text-slate-500 shrink-0" />
                        <span>{t('header.settings_security', 'Paramètres & Sécurité')}</span>
                      </button>
                    )}

                    {canAccessAppearance && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setCurrentTab('appearance');
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-slate-100 flex items-center gap-2.5 text-xs font-semibold text-slate-700 hover:text-slate-900 transition cursor-pointer"
                      >
                        <SlidersHorizontal size={14} className="text-slate-500 shrink-0" />
                        <span>{t('nav.subtabs.appearance', 'Apparence & Ergonomie')}</span>
                      </button>
                    )}

                    {onOpenShortcuts && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          onOpenShortcuts();
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-slate-100 flex items-center gap-2.5 text-xs font-semibold text-slate-700 hover:text-slate-900 transition cursor-pointer"
                      >
                        <Keyboard size={14} className="text-slate-500 shrink-0" />
                        <span>{t('header.shortcuts', 'Raccourcis clavier (F1)')}</span>
                      </button>
                    )}
                  </div>

                  {onLogout && (
                    <div className="pt-1 mt-1 border-t border-slate-100 px-1.5 space-y-0.5">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleLockScreen}
                        className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-amber-50 flex items-center gap-2.5 text-xs font-bold text-amber-700 hover:text-amber-800 transition cursor-pointer"
                      >
                        <Lock size={14} className="text-amber-600 shrink-0" />
                        <span>{t('header.lock_screen', "Verrouiller l'écran")}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          onLogout();
                        }}
                        className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-rose-50 flex items-center gap-2.5 text-xs font-bold text-rose-600 hover:text-rose-700 transition cursor-pointer"
                      >
                        <LogOut size={14} className="text-rose-600 shrink-0" />
                        <span>{t('nav.logout', 'Déconnexion')}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
