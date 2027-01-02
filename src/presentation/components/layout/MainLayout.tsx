import { useEffect, useState, useCallback, useRef, useMemo, lazy, Suspense } from 'react';
import { FileSpreadsheet, UploadCloud } from 'lucide-react';
import Sidebar from './Sidebar';
import Header from './Header';
import TabsCapsuleBar from './TabsCapsuleBar';
import {
  applyThemeModeToDocument,
  normalizeTabsCapsuleMode,
  type TabsCapsuleMode,
} from './appearanceBootstrap';
import ContextMenu from '../common/ContextMenu';
import AutoSaveIndicator from '../common/AutoSaveIndicator';
import KeyboardShortcutsModal from '../common/KeyboardShortcutsModal';
import { keyboardShortcuts } from '../../../services/KeyboardShortcutsService';
import { useAuth } from '../../../context/AuthContext';
import { AuthorizationService } from '../../../core/security/AuthorizationService';
import { useWorkspaceProfile } from '../../../core/workspace/workspaceProfile';
import { canAccessShiftRapidEntry } from '../../../application/services/shiftRapidEntryService';
import { storageService } from '../../../utils/storageService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';

const ShiftRapidEntryModal = lazy(() => import('../coordinator/ShiftRapidEntryModal'));

export default function MainLayout({
  children,
  currentTab,
  setCurrentTab,
  filters,
  navigation,
  counts,
  mobileMenuOpen,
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
  machines: _machines,
  zones: _zones,
  technicians: _technicians,
  preventiveTasks: _preventiveTasks,
  onMarkTaskDone: _onMarkTaskDone,
  onAddMouvement: _onAddMouvement,
  showToast,
  operationProgress,
}) {
  const { user, logout } = useAuth();
  const workspaceProfile = useWorkspaceProfile();
  const canUseShiftRapidEntry = canAccessShiftRapidEntry(user?.role, workspaceProfile);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [shiftRapidEntryOpen, setShiftRapidEntryOpen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const dragCounter = useRef(0);

  useEffect(() => {
    if (!canUseShiftRapidEntry && shiftRapidEntryOpen) {
      setShiftRapidEntryOpen(false);
    }
  }, [canUseShiftRapidEntry, shiftRapidEntryOpen]);

  // Appearance & Layout States
  const [sidebarStyle, setSidebarStyle] = useState(() => {
    return storageService.getItem(STORAGE_KEYS.SIDEBAR_STYLE) || 'floating';
  });

  const [sidebarBehavior, setSidebarBehavior] = useState(() => {
    return storageService.getItem(STORAGE_KEYS.SIDEBAR_BEHAVIOR) || 'push';
  });

  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(() => {
    return storageService.getItem(STORAGE_KEYS.DESKTOP_SIDEBAR_COLLAPSED) === 'true';
  });

  const [tabsCapsuleMode, setTabsCapsuleMode] = useState<TabsCapsuleMode>(() => {
    return normalizeTabsCapsuleMode(storageService.getItem(STORAGE_KEYS.TABS_CAPSULE_MODE));
  });

  const toggleDesktopSidebar = useCallback(() => {
    setDesktopSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        storageService.setItem(STORAGE_KEYS.DESKTOP_SIDEBAR_COLLAPSED, String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const handleAppearanceChanged = (e) => {
      if (e?.detail?.theme !== undefined && typeof document !== 'undefined') {
        applyThemeModeToDocument(e.detail.theme, document);
      }
      if (e?.detail?.sidebarStyle !== undefined) {
        setSidebarStyle(e.detail.sidebarStyle);
      }
      if (e?.detail?.sidebarBehavior !== undefined) {
        setSidebarBehavior(e.detail.sidebarBehavior);
      }
      if (e?.detail?.desktopSidebarCollapsed !== undefined) {
        setDesktopSidebarCollapsed(Boolean(e.detail.desktopSidebarCollapsed));
      }
      if (e?.detail?.tabsCapsuleMode !== undefined) {
        const nextMode = normalizeTabsCapsuleMode(e.detail.tabsCapsuleMode);
        setTabsCapsuleMode(nextMode);
        if (typeof document !== 'undefined') {
          document.documentElement.setAttribute('data-tabs-capsule-mode', nextMode);
        }
      }
      if (e?.detail?.accentColor !== undefined && typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-accent', e.detail.accentColor);
      }
      if (e?.detail?.density !== undefined && typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-density', e.detail.density);
      }
      if (e?.detail?.animationsEnabled !== undefined && typeof document !== 'undefined') {
        document.documentElement.setAttribute(
          'data-animations',
          e.detail.animationsEnabled ? 'on' : 'off'
        );
      }
    };
    window.addEventListener('gmao_appearance_changed', handleAppearanceChanged);
    return () => window.removeEventListener('gmao_appearance_changed', handleAppearanceChanged);
  }, []);

  // MainLayout is rendered exclusively for desktop (ShellPolicy.resolved === 'desktop').
  // The dedicated mobile field companion shell is handled separately by MobileShell.

  // RBAC Capability Guards for Global Drag-and-Drop & Shortcuts (Fail-Closed — NH-1 & NH-2)
  const canImportData =
    Boolean(user) &&
    (AuthorizationService.hasPermission(user, 'settings.restore') ||
      AuthorizationService.hasPermission(user, 'settings.manage'));

  const canDirectSave =
    Boolean(user) &&
    !AuthorizationService.isReadOnly(user) &&
    (AuthorizationService.hasPermission(user, 'settings.backup') ||
      AuthorizationService.hasPermission(user, 'stock.export'));

  const navigateIfAllowed = useCallback(
    (targetTab: string) => {
      if (!user || !AuthorizationService.canAccessTab(user, targetTab)) {
        showToast?.(
          `Accès restreint : votre rôle (${user?.titleFr || user?.role || 'Non authentifié'}) ne dispose pas des droits requis pour accéder à cette section.`,
          'warning'
        );
        return;
      }
      setCurrentTab(targetTab);
    },
    [user, setCurrentTab, showToast]
  );

  const handleLogout = useCallback(
    (options?: { preserveActiveTab?: boolean }) => {
      if (!options?.preserveActiveTab) {
        try {
          storageService.setItem(STORAGE_KEYS.ACTIVE_TAB, 'dashboard');
        } catch {
          /* ignore */
        }
        setCurrentTab('dashboard');
      }
      logout();
    },
    [setCurrentTab, logout]
  );

  // Drag and Drop File Handlers (Window level — RBAC Guarded)
  const handleDragEnter = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!canImportData) return;
      dragCounter.current += 1;
      if (e.dataTransfer?.items && e.dataTransfer.items.length > 0) {
        setIsDragOver(true);
      }
    },
    [canImportData]
  );

  const handleDragLeave = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!canImportData) return;
      dragCounter.current -= 1;
      if (dragCounter.current <= 0) {
        dragCounter.current = 0;
        setIsDragOver(false);
      }
    },
    [canImportData]
  );

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter.current = 0;
      setIsDragOver(false);

      if (!canImportData) {
        const files = e.dataTransfer?.files;
        if (files && files.length > 0) {
          showToast?.(
            'Action non autorisée : seuls les administrateurs peuvent importer un fichier global.',
            'warning'
          );
        }
        return;
      }

      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        // Synthesize standard change event for handleImportFile
        const syntheticEvent = {
          target: {
            files,
          },
        };
        handleImportFile(syntheticEvent);
      }
    },
    [canImportData, handleImportFile, showToast]
  );

  // Global Keyboard Shortcuts Registry (RBAC Guarded — NH-2)
  useEffect(() => {
    const unregisters = [
      keyboardShortcuts.registerShortcut({
        id: 'nav-dashboard',
        key: '1',
        label: 'Alt+1',
        description: 'Aller au Tableau de bord',
        category: 'navigation',
        alt: true,
        callback: () => navigateIfAllowed('dashboard'),
      }),
      keyboardShortcuts.registerShortcut({
        id: 'nav-stock',
        key: '2',
        label: 'Alt+2',
        description: 'Aller au Stock PDR',
        category: 'navigation',
        alt: true,
        callback: () => navigateIfAllowed('stock'),
      }),
      keyboardShortcuts.registerShortcut({
        id: 'nav-entrepot',
        key: '3',
        label: 'Alt+3',
        description: 'Aller à l’Entrepôt Parts',
        category: 'navigation',
        alt: true,
        callback: () => navigateIfAllowed('entrepot'),
      }),
      keyboardShortcuts.registerShortcut({
        id: 'nav-machines',
        key: '4',
        label: 'Alt+4',
        description: 'Aller aux Machines Enregistrées',
        category: 'navigation',
        alt: true,
        callback: () => navigateIfAllowed('machines'),
      }),
      keyboardShortcuts.registerShortcut({
        id: 'nav-users',
        key: '5',
        label: 'Alt+5',
        description: 'Aller aux Opérations & Chefs',
        category: 'navigation',
        alt: true,
        callback: () => navigateIfAllowed('utilisateurs'),
      }),
      keyboardShortcuts.registerShortcut({
        id: 'nav-settings',
        key: '6',
        label: 'Alt+6',
        description: 'Aller aux Paramètres & Sécurité',
        category: 'navigation',
        alt: true,
        callback: () => navigateIfAllowed('settings'),
      }),
      keyboardShortcuts.registerShortcut({
        id: 'nav-preventive',
        key: '7',
        label: 'Alt+7',
        description: 'Aller à la Maintenance Préventive',
        category: 'navigation',
        alt: true,
        callback: () => navigateIfAllowed('preventive'),
      }),
      keyboardShortcuts.registerShortcut({
        id: 'nav-corrective',
        key: '8',
        label: 'Alt+8',
        description: 'Aller à la Maintenance Corrective (Nexus)',
        category: 'navigation',
        alt: true,
        callback: () => navigateIfAllowed('corrective'),
      }),
      keyboardShortcuts.registerShortcut({
        id: 'action-save',
        key: 's',
        label: 'Ctrl+S',
        description: 'Sauvegarder directement dans le fichier lié',
        category: 'actions',
        ctrl: true,
        allowInInputs: true,
        callback: () => {
          if (!canDirectSave) return;
          onDirectSave?.();
        },
      }),
      keyboardShortcuts.registerShortcut({
        id: 'system-shortcuts-f1',
        key: 'F1',
        label: 'F1',
        description: 'Afficher la liste des raccourcis clavier',
        category: 'system',
        allowInInputs: true,
        callback: () => setShortcutsModalOpen((prev) => !prev),
      }),
      keyboardShortcuts.registerShortcut({
        id: 'system-shortcuts-slash',
        key: '/',
        label: 'Ctrl+/',
        description: 'Afficher la liste des raccourcis clavier',
        category: 'system',
        ctrl: true,
        allowInInputs: true,
        callback: () => setShortcutsModalOpen((prev) => !prev),
      }),
      keyboardShortcuts.registerShortcut({
        id: 'action-shift-rapid-entry',
        key: 's',
        label: 'Alt+Shift+S',
        description: 'Ouvrir la Saisie Rapide Fin de Poste (Coordinateur Central)',
        category: 'actions',
        alt: true,
        shift: true,
        callback: () => {
          if (!canUseShiftRapidEntry) return;
          setShiftRapidEntryOpen(true);
        },
      }),
      keyboardShortcuts.registerShortcut({
        id: 'system-escape',
        key: 'Escape',
        label: 'Échap',
        description: 'Fermer les menus et fenêtres modales',
        category: 'system',
        allowInInputs: true,
        callback: () => {
          setShortcutsModalOpen(false);
          setShiftRapidEntryOpen(false);
          setMobileMenuOpen(false);
        },
      }),
    ];

    return () => {
      unregisters.forEach((unreg) => unreg());
    };
  }, [navigateIfAllowed, canDirectSave, canUseShiftRapidEntry, onDirectSave, setMobileMenuOpen]);

  const mainContentSpacingClass = useMemo(() => {
    const bottomPad = tabsCapsuleMode === 'floating_bottom' ? 'pb-24 lg:pb-24' : 'pb-24 lg:pb-6';
    if (sidebarStyle === 'standard') {
      return desktopSidebarCollapsed
        ? `p-2.5 sm:p-4 lg:p-6 ${bottomPad} transition-[margin,padding] duration-200 ease-in-out`
        : `lg:ml-[270px] p-2.5 sm:p-4 lg:p-6 ${bottomPad} transition-[margin,padding] duration-200 ease-in-out`;
    }
    if (sidebarStyle === 'floating') {
      if (sidebarBehavior === 'push') {
        return `lg:pl-20 p-2.5 sm:p-4 lg:p-6 ${bottomPad}`;
      }
      // overlay mode: reserve a minimal 64px gutter on desktop so the compact edge dock (8px..54px) never obscures titles or first table columns
      return `p-2.5 sm:p-4 lg:py-6 lg:pr-6 lg:pl-16 ${bottomPad}`;
    }
    return `p-2.5 sm:p-4 lg:p-6 ${bottomPad}`;
  }, [sidebarStyle, sidebarBehavior, desktopSidebarCollapsed, tabsCapsuleMode]);


  return (
    <div

      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className="min-h-screen bg-[#FAFAF9] dark:bg-slate-950 text-zinc-900 dark:text-slate-100 flex flex-col relative isolate select-none font-sans antialiased"
    >
      {/* Drag & Drop Visual Dropzone Overlay */}
      {isDragOver && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex flex-col items-center justify-center p-6 text-white text-center animate-in fade-in duration-150 pointer-events-none">
          <div className="w-24 h-24 rounded-3xl bg-accent-main/20 border-2 border-dashed border-accent-400 flex items-center justify-center mb-6 shadow-2xl animate-bounce">
            <UploadCloud className="w-12 h-12 text-accent-300" />
          </div>
          <h2 className="text-2xl font-black mb-2 tracking-tight">
            Glissez-déposez votre fichier ici
          </h2>
          <p className="text-sm text-slate-200/90 max-w-md mb-4">
            Importation automatique et instantanée de vos classeurs Excel (<code>.xlsx</code>, <code>.xls</code>) ou sauvegardes JSON.
          </p>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-accent-main/25 border border-accent-400/40 text-xs font-mono text-accent-200">
            <FileSpreadsheet className="w-4 h-4" />
            <span>Format GMAO/EAM Nexus (Type A) pris en charge</span>
          </div>
        </div>
      )}

      {/* Accessible Skip Link for Keyboard & Screen-reader navigation */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2.5 focus:bg-accent-main focus:text-white focus:rounded-full focus:shadow-xl focus:outline-hidden font-bold text-xs tracking-tight transition"
      >
        Passer directement au contenu principal
      </a>

      {/* Subtle Background Accent Glows */}
      <div className="fixed -top-32 -right-32 w-96 h-96 bg-accent-500/5 rounded-full blur-3xl pointer-events-none -z-10" />
      <div className="fixed -bottom-32 -left-32 w-96 h-96 bg-blue-500/5 rounded-full blur-3xl pointer-events-none -z-10" />

      {/* Heavy Operation Progress Overlay */}
      {operationProgress?.active && (
        <div className="fixed inset-0 z-100 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-6 select-none">
          <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl p-6 border border-slate-200 animate-in zoom-in-95 duration-200">
            <div className="flex items-center gap-4 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-accent-subtle flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-6 h-6 text-accent-main animate-pulse" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 leading-tight uppercase tracking-tight">
                  Opération en cours
                </h3>
                <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                  {operationProgress.status || 'Traitement des données...'}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-[10px] font-bold text-slate-600 font-mono">
                <span>PROGRESSION</span>
                <span>{operationProgress.percent}%</span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                <div 
                  className="h-full bg-accent-main transition-all duration-300 ease-out shadow-sm"
                  style={{ width: `${operationProgress.percent}%` }}
                />
              </div>
            </div>
            
            <p className="text-[9px] text-slate-400 mt-4 text-center font-medium leading-relaxed italic">
              Veuillez patienter pendant la finalisation de l&apos;opération GMAO/EAM Nexus...
            </p>
          </div>
        </div>
      )}

      {/* Sticky Top Header: Desktop Back-Office Header */}
      <Header
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        filters={filters}
        navigation={navigation}
        counts={counts}
        setMobileMenuOpen={setMobileMenuOpen}
        fileInputRef={fileInputRef}
        handleImportFile={handleImportFile}
        handleExportExcel={handleExportExcel}
        exportMasterTopologyWorkbook={exportMasterTopologyWorkbook}
        exportInventoryMaterialsWorkbook={exportInventoryMaterialsWorkbook}
        exportMovementsUnifiedWorkbook={exportMovementsUnifiedWorkbook}
        linkedFileName={linkedFileName}
        onDirectLink={onDirectLink}
        onDirectSave={onDirectSave}
        stockItems={stockItems}
        currentUser={user}
        onOpenShortcuts={() => setShortcutsModalOpen(true)}
        onOpenShiftRapidEntry={
          canUseShiftRapidEntry ? () => setShiftRapidEntryOpen(true) : undefined
        }
        onLogout={handleLogout}
        showToast={showToast}
        desktopSidebarCollapsed={desktopSidebarCollapsed}
        onToggleDesktopSidebar={toggleDesktopSidebar}
        tabsCapsuleMode={tabsCapsuleMode}
      />

      {/* Responsive Floating Tabs Capsule (Top mode: sticky glass capsule docked beneath Header) */}
      {tabsCapsuleMode === 'floating_top' && (
        <TabsCapsuleBar
          mode="floating_top"
          currentTab={currentTab}
          setCurrentTab={setCurrentTab}
          currentUser={user}
          counts={counts}
          sidebarStyle={sidebarStyle}
          sidebarBehavior={sidebarBehavior}
          desktopSidebarCollapsed={desktopSidebarCollapsed}
          onChangeMode={setTabsCapsuleMode}
        />
      )}

      {/* Content Layout */}
      <div className="flex-1 flex w-full relative min-w-0">
        <Sidebar
          currentTab={currentTab}
          setCurrentTab={setCurrentTab}
          mobileMenuOpen={mobileMenuOpen}
          setMobileMenuOpen={setMobileMenuOpen}
          counts={counts}
          currentUser={user}
          fileInputRef={fileInputRef}
          handleImportFile={handleImportFile}
          handleExportExcel={handleExportExcel}
          onLogout={handleLogout}
          desktopSidebarCollapsed={desktopSidebarCollapsed}
          onToggleDesktopSidebar={toggleDesktopSidebar}
        />

        {/* Main Page Content - Full width layout with responsive touch-friendly padding */}
        <main
          id="main-content"
          role="main"
          tabIndex={-1}
          aria-label="Contenu principal"
          className={`flex-1 w-full min-w-0 focus:outline-hidden overflow-x-hidden ${mainContentSpacingClass}`}
        >
          {children}
        </main>
      </div>

      {/* Responsive Floating Tabs Capsule (Bottom mode: fixed glass capsule dock at bottom viewport) */}
      {tabsCapsuleMode === 'floating_bottom' && (
        <TabsCapsuleBar
          mode="floating_bottom"
          currentTab={currentTab}
          setCurrentTab={setCurrentTab}
          currentUser={user}
          counts={counts}
          sidebarStyle={sidebarStyle}
          sidebarBehavior={sidebarBehavior}
          desktopSidebarCollapsed={desktopSidebarCollapsed}
          onChangeMode={setTabsCapsuleMode}
        />
      )}

      {/* Context Menu Global Portal */}
      <ContextMenu />

      {/* Live AutoSave Floating Indicator */}
      <AutoSaveIndicator />

      {/* Keyboard Shortcuts Help Dialog */}
      <KeyboardShortcutsModal
        isOpen={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
      />

      {/* Phase 4: End-of-Shift Rapid Proxy Entry Modal (CENTRAL_COORDINATOR + ADMIN / RESPONSABLE_MAINTENANCE only) */}
      {canUseShiftRapidEntry && shiftRapidEntryOpen && (
        <Suspense fallback={null}>
          <ShiftRapidEntryModal
            isOpen={shiftRapidEntryOpen}
            onClose={() => setShiftRapidEntryOpen(false)}
            showToast={showToast}
          />
        </Suspense>
      )}
    </div>
  );
}
