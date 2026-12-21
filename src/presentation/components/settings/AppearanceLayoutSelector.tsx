import { useState, useCallback, useEffect, useRef } from 'react';
import {
  Sun,
  Moon,
  Contrast,
  Laptop,
  Smartphone,
  Monitor,
  PanelLeft,
  PanelTop,
  PanelBottom,
  Layers,
  RefreshCw,
  Eye,
  CheckCircle2,
  Table,
  Sliders,
  Clock,
  Zap,
} from 'lucide-react';
import { storageService } from '../../../utils/storageService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import {
  isValidShellMode,
  setShellMode,
  SHELL_OVERRIDE_STORAGE_KEY,
  type ShellMode,
} from '../../../core/shell/shellPolicy';
import {
  applyThemeModeToDocument,
  normalizeTabsCapsuleMode,
  type TabsCapsuleMode,
} from '../layout/appearanceBootstrap';
import {
  ACCENT_THEMES,
  DEFAULT_ACCENT_ID,
  isSidebarDarkForMode,
  normalizeAccentColor,
  normalizeThemeMode,
  type AccentThemeId,
  type WorkspaceThemeMode,
} from '../../theme/themeRegistry';
import NexusBrandIcon from '../common/icons/NexusBrandIcon';
import {
  SettingsSectionCard,
  SETTINGS_BUTTON_STYLES,
} from '../../pages/settings/components/settingsUi';

/**
 * Composant de sélection et personnalisation de l'apparence NEXUS GMAO
 * Architecture 3 Modes (Clair Intégral / Contraste Barre Sombre / Sombre Intégral) + Règle 60-30-10
 */
export function AppearanceLayoutSelector({
  onChange,
  showToast,
  className = '',
}: {
  onChange?: (prefs: any) => void;
  showToast?: any;
  className?: string;
}) {
  // 1. Mode de rendu de l'appareil : 'auto' (détection dynamique) | 'desktop' (bureau forcé) | 'mobile' (compagnon terrain)
  const [deviceMode, setDeviceMode] = useState<ShellMode>(() => {
    const raw = storageService.getItem(STORAGE_KEYS.DEVICE_MODE);
    return isValidShellMode(raw) ? raw : 'auto';
  });

  // 2. Thème visuel : 'light' (Clair) | 'sidebar_dark' (Contraste barre sombre) | 'dark' (Sombre intégral)
  const [theme, setTheme] = useState<WorkspaceThemeMode>(() => {
    return normalizeThemeMode(storageService.getItem(STORAGE_KEYS.THEME));
  });

  // 3. Style du menu latéral : 'floating' (flottant rétractable) | 'standard' (fixe ancré déployé)
  const [sidebarStyle, setSidebarStyle] = useState(() => {
    return storageService.getItem(STORAGE_KEYS.SIDEBAR_STYLE) || 'floating';
  });

  // 4. Comportement du menu : 'push' (décale le contenu) | 'overlay' (superposition)
  const [sidebarBehavior, setSidebarBehavior] = useState(() => {
    return storageService.getItem(STORAGE_KEYS.SIDEBAR_BEHAVIOR) || 'push';
  });

  // 5. Densité d'affichage : 'comfortable' (standard) | 'compact' (haute densité)
  const [density, setDensity] = useState(() => {
    return storageService.getItem(STORAGE_KEYS.DENSITY) || 'comfortable';
  });

  // 6. Couleur d'accentuation : 'blue' (Bleu Nexus par défaut) | 'emerald' | 'indigo' | 'slate'
  const [accentColor, setAccentColor] = useState<AccentThemeId>(() => {
    return normalizeAccentColor(storageService.getItem(STORAGE_KEYS.ACCENT_COLOR));
  });

  // 7. Options ergonomiques additionnelles (Horloge et Animations)
  const [animationsEnabled, setAnimationsEnabled] = useState(() => {
    return storageService.getItem(STORAGE_KEYS.ANIMATIONS) !== 'false';
  });

  const [headerClockEnabled, setHeaderClockEnabled] = useState(() => {
    return storageService.getItem(STORAGE_KEYS.HEADER_CLOCK) !== 'false';
  });

  // 8. Mode d'affichage de la capsule des onglets : 'inline' | 'floating_top' | 'floating_bottom'
  const [tabsCapsuleMode, setTabsCapsuleMode] = useState<TabsCapsuleMode>(() => {
    return normalizeTabsCapsuleMode(storageService.getItem(STORAGE_KEYS.TABS_CAPSULE_MODE));
  });

  // Synchronous snapshot prevents rapid back-to-back clicks in the same frame from
  // persisting stale closure values and reverting earlier updates via the event listener.
  const prefsRef = useRef({
    deviceMode,
    theme,
    sidebarStyle,
    sidebarBehavior,
    density,
    accentColor,
    animationsEnabled,
    headerClockEnabled,
    tabsCapsuleMode,
  });
  useEffect(() => {
    prefsRef.current = {
      deviceMode,
      theme,
      sidebarStyle,
      sidebarBehavior,
      density,
      accentColor,
      animationsEnabled,
      headerClockEnabled,
      tabsCapsuleMode,
    };
  }, [
    deviceMode,
    theme,
    sidebarStyle,
    sidebarBehavior,
    density,
    accentColor,
    animationsEnabled,
    headerClockEnabled,
    tabsCapsuleMode,
  ]);

  // Mise à jour des attributs DOM (Thème global/barre latérale, Densité, Accentuation, Animations, Capsule onglets et Appareil)
  const applyDOMPreferences = useCallback(
    (
      currentDensity: string,
      currentAccent: string,
      currentDeviceMode: string,
      currentSidebarStyle: string,
      currentTheme: WorkspaceThemeMode,
      currentAnims = true,
      currentTabsMode: TabsCapsuleMode = 'inline'
    ) => {
      if (typeof document === 'undefined') return;
      applyThemeModeToDocument(normalizeThemeMode(currentTheme), document);
      document.documentElement.setAttribute('data-density', currentDensity);
      document.documentElement.setAttribute('data-accent', normalizeAccentColor(currentAccent));
      document.documentElement.setAttribute('data-animations', currentAnims ? 'on' : 'off');
      document.documentElement.setAttribute('data-device-mode', currentDeviceMode);
      document.documentElement.setAttribute('data-sidebar-style', currentSidebarStyle);
      document.documentElement.setAttribute('data-tabs-capsule-mode', currentTabsMode);
    },
    []
  );

  // Ensure DOM is synced when mounting Settings view
  useEffect(() => {
    applyDOMPreferences(
      density,
      accentColor,
      deviceMode,
      sidebarStyle,
      theme,
      animationsEnabled,
      tabsCapsuleMode
    );
  }, [
    applyDOMPreferences,
    density,
    accentColor,
    deviceMode,
    sidebarStyle,
    theme,
    animationsEnabled,
    tabsCapsuleMode,
  ]);

  // Listen for external appearance changes (e.g. Sidebar Sun/Moon theme toggle or Floating Tabs dock toggle)
  useEffect(() => {
    const handleExternalAppearanceChange = (e) => {
      const detail = e?.detail;
      if (!detail) return;
      if (detail.theme !== undefined) {
        const next = normalizeThemeMode(detail.theme);
        prefsRef.current.theme = next;
        setTheme(next);
      }
      if (detail.deviceMode !== undefined && isValidShellMode(detail.deviceMode)) {
        prefsRef.current.deviceMode = detail.deviceMode;
        setDeviceMode(detail.deviceMode);
      }
      if (detail.sidebarStyle !== undefined) {
        prefsRef.current.sidebarStyle = detail.sidebarStyle;
        setSidebarStyle(detail.sidebarStyle);
      }
      if (detail.sidebarBehavior !== undefined) {
        prefsRef.current.sidebarBehavior = detail.sidebarBehavior;
        setSidebarBehavior(detail.sidebarBehavior);
      }
      if (detail.density !== undefined) {
        prefsRef.current.density = detail.density;
        setDensity(detail.density);
      }
      if (detail.accentColor !== undefined) {
        const next = normalizeAccentColor(detail.accentColor);
        prefsRef.current.accentColor = next;
        setAccentColor(next);
      }
      if (detail.animationsEnabled !== undefined) {
        const next = Boolean(detail.animationsEnabled);
        prefsRef.current.animationsEnabled = next;
        setAnimationsEnabled(next);
      }
      if (detail.headerClockEnabled !== undefined) {
        const next = Boolean(detail.headerClockEnabled);
        prefsRef.current.headerClockEnabled = next;
        setHeaderClockEnabled(next);
      }
      if (detail.tabsCapsuleMode !== undefined) {
        const next = normalizeTabsCapsuleMode(detail.tabsCapsuleMode);
        prefsRef.current.tabsCapsuleMode = next;
        setTabsCapsuleMode(next);
      }
    };
    window.addEventListener('gmao_appearance_changed', handleExternalAppearanceChange);
    return () => window.removeEventListener('gmao_appearance_changed', handleExternalAppearanceChange);
  }, []);

  // Sauvegarde globale et notification unique de tous les composants (Header, Sidebar, MainLayout)
  const persistAndDispatch = (
    newDeviceMode: ShellMode,
    newTheme: WorkspaceThemeMode,
    newStyle: string,
    newBehavior: string,
    newDensity: string,
    newAccent: AccentThemeId,
    newAnims: boolean,
    newClock: boolean,
    extraDetail: Record<string, unknown> = {},
    newTabsMode: TabsCapsuleMode = prefsRef.current.tabsCapsuleMode
  ) => {
    const normalizedTabsMode = normalizeTabsCapsuleMode(newTabsMode);
    const normalizedTheme = normalizeThemeMode(newTheme);
    const normalizedAccent = normalizeAccentColor(newAccent);
    const normalizedDeviceMode: ShellMode = isValidShellMode(newDeviceMode) ? newDeviceMode : 'auto';
    prefsRef.current = {
      deviceMode: normalizedDeviceMode,
      theme: normalizedTheme,
      sidebarStyle: newStyle,
      sidebarBehavior: newBehavior,
      density: newDensity,
      accentColor: normalizedAccent,
      animationsEnabled: newAnims,
      headerClockEnabled: newClock,
      tabsCapsuleMode: normalizedTabsMode,
    };
    const sidebarThemeValue = isSidebarDarkForMode(normalizedTheme) ? 'dark' : 'light';
    const previousDeviceMode = storageService.getItem(STORAGE_KEYS.DEVICE_MODE) || 'auto';
    storageService.setItem(STORAGE_KEYS.DEVICE_MODE, normalizedDeviceMode);
    storageService.setItem(SHELL_OVERRIDE_STORAGE_KEY, normalizedDeviceMode);
    if (normalizedDeviceMode !== previousDeviceMode || extraDetail.forceShellSync) {
      setShellMode(normalizedDeviceMode, { emitAppearanceEvent: false });
    }
    storageService.setItem(STORAGE_KEYS.THEME, normalizedTheme);
    storageService.setItem(STORAGE_KEYS.SIDEBAR_THEME, sidebarThemeValue);
    storageService.setItem(STORAGE_KEYS.SIDEBAR_STYLE, newStyle);
    storageService.setItem(STORAGE_KEYS.SIDEBAR_BEHAVIOR, newBehavior);
    storageService.setItem(STORAGE_KEYS.DENSITY, newDensity);
    storageService.setItem(STORAGE_KEYS.ACCENT_COLOR, normalizedAccent);
    storageService.setItem(STORAGE_KEYS.ANIMATIONS, String(newAnims));
    storageService.setItem(STORAGE_KEYS.HEADER_CLOCK, String(newClock));
    storageService.setItem(STORAGE_KEYS.TABS_CAPSULE_MODE, normalizedTabsMode);

    applyDOMPreferences(
      newDensity,
      normalizedAccent,
      normalizedDeviceMode,
      newStyle,
      normalizedTheme,
      newAnims,
      normalizedTabsMode
    );

    window.dispatchEvent(
      new CustomEvent('gmao_appearance_changed', {
        detail: {
          deviceMode: normalizedDeviceMode,
          theme: normalizedTheme,
          sidebarStyle: newStyle,
          sidebarBehavior: newBehavior,
          density: newDensity,
          accentColor: normalizedAccent,
          animationsEnabled: newAnims,
          headerClockEnabled: newClock,
          tabsCapsuleMode: normalizedTabsMode,
          ...extraDetail,
        },
      })
    );

    if (onChange) {
      onChange({
        deviceMode: normalizedDeviceMode,
        theme: normalizedTheme,
        sidebarStyle: newStyle,
        sidebarBehavior: newBehavior,
        density: newDensity,
        accentColor: normalizedAccent,
        animationsEnabled: newAnims,
        headerClockEnabled: newClock,
        tabsCapsuleMode: normalizedTabsMode,
      });
    }
  };

  const commitPrefPatch = (
    patch: Partial<typeof prefsRef.current>,
    extraDetail: Record<string, unknown> = {}
  ) => {
    const next = { ...prefsRef.current, ...patch };
    persistAndDispatch(
      next.deviceMode,
      next.theme,
      next.sidebarStyle,
      next.sidebarBehavior,
      next.density,
      next.accentColor,
      next.animationsEnabled,
      next.headerClockEnabled,
      extraDetail,
      next.tabsCapsuleMode
    );
  };

  const handleDeviceModeChange = (newMode: ShellMode) => {
    const normalized = isValidShellMode(newMode) ? newMode : 'auto';
    setDeviceMode(normalized);
    commitPrefPatch({ deviceMode: normalized });
    if (showToast) {
      if (newMode === 'auto') {
        showToast('Mode Auto (Adaptation intelligente au navigateur) activé', 'success');
      } else if (newMode === 'desktop') {
        showToast('Mode Bureau (Desktop Forcé - Suite complète 1440px) activé', 'success');
      } else {
        showToast('Mode Compagnon Mobile (Interface tactile de terrain) activé', 'info');
      }
    }
  };

  const handleThemeChange = (newTheme: WorkspaceThemeMode) => {
    const normalized = normalizeThemeMode(newTheme);
    setTheme(normalized);
    commitPrefPatch({ theme: normalized });
    if (showToast) {
      if (normalized === 'dark') {
        showToast('Thème Sombre Intégral actif (Ardoise industrielle)', 'info');
      } else if (normalized === 'sidebar_dark') {
        showToast('Mode Contraste actif (Espace clair + Barre latérale sombre)', 'info');
      } else {
        showToast('Thème Clair Intégral actif', 'info');
      }
    }
  };

  const handleSidebarStyleChange = (newStyle) => {
    setSidebarStyle(newStyle);
    commitPrefPatch({ sidebarStyle: newStyle });
    if (showToast) {
      showToast(newStyle === 'floating' ? 'Menu latéral flottant rétractable activé' : 'Barre latérale fixe déployée activée', 'info');
    }
  };

  const handleSidebarBehaviorChange = (newBehavior) => {
    setSidebarBehavior(newBehavior);
    commitPrefPatch({ sidebarBehavior: newBehavior });
    if (showToast) {
      showToast(newBehavior === 'push' ? 'Mode décalage du contenu (Push) actif' : 'Mode superposition (Overlay) actif', 'info');
    }
  };

  const handleDensityChange = (newDensity) => {
    setDensity(newDensity);
    commitPrefPatch({ density: newDensity });
    if (showToast) {
      showToast(newDensity === 'compact' ? 'Densité compacte (haute lisibilité tableur) activée' : 'Densité confortable activée', 'info');
    }
  };

  const handleAccentChange = (newAccent: AccentThemeId) => {
    const normalized = normalizeAccentColor(newAccent);
    setAccentColor(normalized);
    commitPrefPatch({ accentColor: normalized });
    if (showToast) {
      const def = ACCENT_THEMES.find((item) => item.id === normalized);
      showToast(`Thème d'accentuation « ${def?.label || normalized} » appliqué`, 'info');
    }
  };

  const handleToggleAnimations = () => {
    const nextVal = !prefsRef.current.animationsEnabled;
    setAnimationsEnabled(nextVal);
    commitPrefPatch({ animationsEnabled: nextVal });
    if (showToast) {
      showToast(nextVal ? 'Animations d’interface activées' : 'Animations réduites', 'info');
    }
  };

  const handleToggleClock = () => {
    const nextVal = !prefsRef.current.headerClockEnabled;
    setHeaderClockEnabled(nextVal);
    commitPrefPatch({ headerClockEnabled: nextVal });
    if (showToast) {
      showToast(nextVal ? 'Horloge industrielle activée dans la barre supérieure' : 'Horloge masquée', 'info');
    }
  };

  const handleTabsCapsuleModeChange = (newMode: TabsCapsuleMode) => {
    const normalized = normalizeTabsCapsuleMode(newMode);
    setTabsCapsuleMode(normalized);
    commitPrefPatch({ tabsCapsuleMode: normalized });
    if (showToast) {
      if (normalized === 'floating_top') {
        showToast('Capsule d’onglets flottante supérieure activée (ancrée sous l’en-tête)', 'success');
      } else if (normalized === 'floating_bottom') {
        showToast('Capsule d’onglets flottante inférieure activée (dock bas d’écran)', 'success');
      } else {
        showToast('Capsule d’onglets intégrée dans la barre supérieure', 'info');
      }
    }
  };

  const handleResetDefaults = () => {
    setDeviceMode('auto');
    setTheme('light');
    setSidebarStyle('floating');
    setSidebarBehavior('push');
    setDensity('comfortable');
    setAccentColor(DEFAULT_ACCENT_ID);
    setAnimationsEnabled(true);
    setHeaderClockEnabled(true);
    setTabsCapsuleMode('inline');
    storageService.setItem(STORAGE_KEYS.DESKTOP_SIDEBAR_COLLAPSED, 'false');

    persistAndDispatch(
      'auto',
      'light',
      'floating',
      'push',
      'comfortable',
      DEFAULT_ACCENT_ID,
      true,
      true,
      {
        desktopSidebarCollapsed: false,
        forceShellSync: true,
      },
      'inline'
    );

    if (showToast) {
      showToast('Préférences réinitialisées au standard Bleu Nexus', 'success');
    }
  };

  const previewSidebarDark = isSidebarDarkForMode(theme);
  const previewFullDark = theme === 'dark';

  const activeOptionCardClass =
    'border-accent-main bg-white dark:bg-slate-800 ring-1 ring-accent-500/20 shadow-[0_2px_8px_-2px_rgba(15,23,42,0.08)]';
  const inactiveOptionCardClass =
    'border-slate-200/90 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800/80 hover:border-slate-300 dark:hover:border-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.03)]';

  return (
    <div className={`w-full space-y-6 text-slate-800 dark:text-slate-100 ${className}`}>
      {/* 1. GRILLE RESPONSIVE 2 COLONNES SUR PC / 1 COLONNE SUR MOBILE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* COLONNE GAUCHE */}
        <div className="space-y-6">
          {/* SECTION 1 : MODE D'AFFICHAGE ET APPAREIL (Auto vs Desktop vs Mobile) */}
          <SettingsSectionCard
            title="Mode d'affichage & Cible de l'appareil"
            description="Adaptation automatique ou mode Ordinateur de Bureau / Terminal Mobile forcé."
            icon={<Monitor className="w-4 h-4" />}
            headerRight={
              <button
                type="button"
                onClick={handleResetDefaults}
                className={SETTINGS_BUTTON_STYLES.secondary}
              >
                <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
                <span>Valeurs d&apos;usine</span>
              </button>
            }
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Mode Automatique */}
              <button
                type="button"
                aria-pressed={deviceMode === 'auto'}
                onClick={() => handleDeviceModeChange('auto')}
                className={`group relative rounded-xl border-2 p-3.5 text-left transition-all cursor-pointer flex flex-col justify-between ${
                  deviceMode === 'auto' ? activeOptionCardClass : inactiveOptionCardClass
                }`}
              >
                {deviceMode === 'auto' && (
                  <div className="absolute top-2.5 right-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-main text-white shadow-xs">
                    <CheckCircle2 className="h-3 w-3" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <Laptop className="w-4 h-4 text-accent-main" />
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100">
                      Mode Auto
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-normal">
                    Détection intelligente de l&apos;appareil.
                  </p>
                </div>
              </button>

              {/* Mode Desktop Forcé */}
              <button
                type="button"
                aria-pressed={deviceMode === 'desktop'}
                onClick={() => handleDeviceModeChange('desktop')}
                className={`group relative rounded-xl border-2 p-3.5 text-left transition-all cursor-pointer flex flex-col justify-between ${
                  deviceMode === 'desktop' ? activeOptionCardClass : inactiveOptionCardClass
                }`}
              >
                {deviceMode === 'desktop' && (
                  <div className="absolute top-2.5 right-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-main text-white shadow-xs">
                    <CheckCircle2 className="h-3 w-3" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <Monitor className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100">
                      Poste Bureau
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-normal">
                    Suite complète 1440px sur tout écran.
                  </p>
                </div>
              </button>

              {/* Mode Mobile Forcé */}
              <button
                type="button"
                aria-pressed={deviceMode === 'mobile'}
                onClick={() => handleDeviceModeChange('mobile')}
                className={`group relative rounded-xl border-2 p-3.5 text-left transition-all cursor-pointer flex flex-col justify-between ${
                  deviceMode === 'mobile' ? activeOptionCardClass : inactiveOptionCardClass
                }`}
              >
                {deviceMode === 'mobile' && (
                  <div className="absolute top-2.5 right-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-main text-white shadow-xs">
                    <CheckCircle2 className="h-3 w-3" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <Smartphone className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100">
                      Compagnon
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-normal">
                    Interface tactile simplifiée de terrain.
                  </p>
                </div>
              </button>
            </div>
          </SettingsSectionCard>

          {/* SECTION 2 : STYLE ET DISPOSITION DU MENU LATÉRAL */}
          <SettingsSectionCard
            title="Disposition & Style de la barre latérale"
            description="Menu flottant rétractable ou barre fixe ancrée déployée."
            icon={<PanelLeft className="w-4 h-4" />}
          >
            <div className="space-y-4">
              {/* Choix Style */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Style Flottant */}
                <button
                  type="button"
                  aria-pressed={sidebarStyle === 'floating'}
                  onClick={() => handleSidebarStyleChange('floating')}
                  className={`relative rounded-xl border-2 p-3.5 text-left transition-all cursor-pointer ${
                    sidebarStyle === 'floating' ? activeOptionCardClass : inactiveOptionCardClass
                  }`}
                >
                  {sidebarStyle === 'floating' && (
                    <div className="absolute top-2.5 right-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-main text-white shadow-xs">
                      <CheckCircle2 className="h-3 w-3" />
                    </div>
                  )}
                  <span className="block text-xs font-bold text-slate-900 dark:text-slate-100">
                    Menu Flottant
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-normal">
                    Dock rétractable (icône dans la page) + En-tête flottant capsule
                  </span>
                </button>

                {/* Style Standard Fixe */}
                <button
                  type="button"
                  aria-pressed={sidebarStyle === 'standard'}
                  onClick={() => handleSidebarStyleChange('standard')}
                  className={`relative rounded-xl border-2 p-3.5 text-left transition-all cursor-pointer ${
                    sidebarStyle === 'standard' ? activeOptionCardClass : inactiveOptionCardClass
                  }`}
                >
                  {sidebarStyle === 'standard' && (
                    <div className="absolute top-2.5 right-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-main text-white shadow-xs">
                      <CheckCircle2 className="h-3 w-3" />
                    </div>
                  )}
                  <span className="block text-xs font-bold text-slate-900 dark:text-slate-100">
                    Barre Fixe
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-normal">
                    Ancrée fixe (270px) + En-tête rectangulaire continue
                  </span>
                </button>
              </div>

              {/* Comportement Flottant (Overlay vs Push) */}
              {sidebarStyle !== 'standard' ? (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-1.5 mb-2">
                    <Layers className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                      Comportement en mode flottant
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      aria-pressed={sidebarBehavior === 'overlay'}
                      onClick={() => handleSidebarBehaviorChange('overlay')}
                      className={`relative rounded-xl border-2 p-3 text-left transition-all cursor-pointer ${
                        sidebarBehavior === 'overlay' ? activeOptionCardClass : inactiveOptionCardClass
                      }`}
                    >
                      {sidebarBehavior === 'overlay' && (
                        <div className="absolute top-2 right-2 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-accent-main text-white shadow-xs">
                          <CheckCircle2 className="h-2.5 w-2.5" />
                        </div>
                      )}
                      <span className="block text-xs font-bold text-slate-900 dark:text-slate-100">
                        Superposition (Overlay)
                      </span>
                      <span className="block text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                        L&apos;icône flotte sur la page
                      </span>
                    </button>

                    <button
                      type="button"
                      aria-pressed={sidebarBehavior === 'push'}
                      onClick={() => handleSidebarBehaviorChange('push')}
                      className={`relative rounded-xl border-2 p-3 text-left transition-all cursor-pointer ${
                        sidebarBehavior === 'push' ? activeOptionCardClass : inactiveOptionCardClass
                      }`}
                    >
                      {sidebarBehavior === 'push' && (
                        <div className="absolute top-2 right-2 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-accent-main text-white shadow-xs">
                          <CheckCircle2 className="h-2.5 w-2.5" />
                        </div>
                      )}
                      <span className="block text-xs font-bold text-slate-900 dark:text-slate-100">
                        Décalage (Push)
                      </span>
                      <span className="block text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Décale le contenu à droite
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="font-bold text-slate-800 dark:text-slate-100">Mode Fixe Déployé : </span>
                  La barre latérale reste ancrée à 270px sans masquer le contenu principal.
                </div>
              )}
            </div>
          </SettingsSectionCard>

          {/* SECTION 2B : POSITION & STYLE DE LA CAPSULE DES ONGLETS */}
          <SettingsSectionCard
            title="Capsule de navigation des onglets"
            description="Choisissez l'ancrage des sous-onglets : intégré au bandeau ou capsule flottante (haut / bas)."
            icon={<PanelTop className="w-4 h-4" />}
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Mode Intégré */}
              <button
                type="button"
                aria-pressed={tabsCapsuleMode === 'inline'}
                data-testid="appearance-tabs-mode-inline"
                onClick={() => handleTabsCapsuleModeChange('inline')}
                className={`group relative rounded-xl border-2 p-3 text-left transition-all cursor-pointer flex flex-col justify-between ${
                  tabsCapsuleMode === 'inline' ? activeOptionCardClass : inactiveOptionCardClass
                }`}
              >
                {tabsCapsuleMode === 'inline' && (
                  <div className="absolute top-2.5 right-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-main text-white shadow-xs">
                    <CheckCircle2 className="h-3 w-3" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5 mb-1">
                    <PanelTop className="w-3.5 h-3.5 text-slate-700 dark:text-slate-300" />
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100">Intégrée</span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-normal">
                    Au centre de la barre supérieure, décongestionnée.
                  </p>
                </div>
              </button>

              {/* Mode Flottant Haut */}
              <button
                type="button"
                aria-pressed={tabsCapsuleMode === 'floating_top'}
                data-testid="appearance-tabs-mode-floating-top"
                onClick={() => handleTabsCapsuleModeChange('floating_top')}
                className={`group relative rounded-xl border-2 p-3 text-left transition-all cursor-pointer flex flex-col justify-between ${
                  tabsCapsuleMode === 'floating_top' ? activeOptionCardClass : inactiveOptionCardClass
                }`}
              >
                {tabsCapsuleMode === 'floating_top' && (
                  <div className="absolute top-2.5 right-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-main text-white shadow-xs">
                    <CheckCircle2 className="h-3 w-3" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5 mb-1">
                    <Layers className="w-3.5 h-3.5 text-accent-main" />
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100">Flottante Haut</span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-normal">
                    Capsule verre flottante sous la barre supérieure (suit le défilement).
                  </p>
                </div>
              </button>

              {/* Mode Flottant Bas */}
              <button
                type="button"
                aria-pressed={tabsCapsuleMode === 'floating_bottom'}
                data-testid="appearance-tabs-mode-floating-bottom"
                onClick={() => handleTabsCapsuleModeChange('floating_bottom')}
                className={`group relative rounded-xl border-2 p-3 text-left transition-all cursor-pointer flex flex-col justify-between ${
                  tabsCapsuleMode === 'floating_bottom' ? activeOptionCardClass : inactiveOptionCardClass
                }`}
              >
                {tabsCapsuleMode === 'floating_bottom' && (
                  <div className="absolute top-2.5 right-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-main text-white shadow-xs">
                    <CheckCircle2 className="h-3 w-3" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5 mb-1">
                    <PanelBottom className="w-3.5 h-3.5 text-accent-main" />
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100">Flottante Bas</span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-normal">
                    Dock capsule ancré en bas d&apos;écran avec bascule Haut ⇄ Bas directe.
                  </p>
                </div>
              </button>
            </div>
          </SettingsSectionCard>

          {/* SECTION 3 : THÈME VISUEL (3 MODES : CLAIR / CONTRASTE / SOMBRE INTÉGRAL) */}
          <SettingsSectionCard
            title="Mode d'affichage & Contraste"
            description="Choisissez entre interface claire, contraste à barre latérale sombre ou mode sombre intégral."
            icon={<Sun className="w-4 h-4" />}
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                aria-pressed={theme === 'light'}
                data-testid="appearance-theme-light"
                onClick={() => handleThemeChange('light')}
                className={`relative rounded-xl border-2 p-3.5 text-left transition-all cursor-pointer flex flex-col justify-between ${
                  theme === 'light' ? activeOptionCardClass : inactiveOptionCardClass
                }`}
              >
                {theme === 'light' && (
                  <div className="absolute top-2.5 right-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-main text-white shadow-xs">
                    <CheckCircle2 className="h-3 w-3" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <Sun className="w-4 h-4 text-amber-500" />
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100">Thème Clair</span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-normal">
                    Espace et navigation clairs, haute lisibilité en atelier.
                  </p>
                </div>
              </button>

              <button
                type="button"
                aria-pressed={theme === 'sidebar_dark'}
                data-testid="appearance-theme-sidebar-dark"
                onClick={() => handleThemeChange('sidebar_dark')}
                className={`relative rounded-xl border-2 p-3.5 text-left transition-all cursor-pointer flex flex-col justify-between ${
                  theme === 'sidebar_dark' ? activeOptionCardClass : inactiveOptionCardClass
                }`}
              >
                {theme === 'sidebar_dark' && (
                  <div className="absolute top-2.5 right-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-main text-white shadow-xs">
                    <CheckCircle2 className="h-3 w-3" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <Contrast className="w-4 h-4 text-accent-main" />
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100">Contraste</span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-normal">
                    Espace de travail clair avec barre latérale sombre.
                  </p>
                </div>
              </button>

              <button
                type="button"
                aria-pressed={theme === 'dark'}
                data-testid="appearance-theme-dark"
                onClick={() => handleThemeChange('dark')}
                className={`relative rounded-xl border-2 p-3.5 text-left transition-all cursor-pointer flex flex-col justify-between ${
                  theme === 'dark' ? activeOptionCardClass : inactiveOptionCardClass
                }`}
              >
                {theme === 'dark' && (
                  <div className="absolute top-2.5 right-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-main text-white shadow-xs">
                    <CheckCircle2 className="h-3 w-3" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <Moon className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100">Sombre Intégral</span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-normal">
                    Interface ardoise profonde 100% adaptée aux postes de nuit.
                  </p>
                </div>
              </button>
            </div>
          </SettingsSectionCard>
        </div>

        {/* COLONNE DROITE */}
        <div className="space-y-6">
          {/* SECTION 4 : APERÇU INTERACTIF EN DIRECT */}
          <SettingsSectionCard
            title="Aperçu en direct de l'espace de travail"
            description="Prévisualisation fidèle du thème (Clair / Contraste / Sombre), du menu et de la palette."
            icon={<Eye className="w-4 h-4" />}
            headerRight={
              <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                <span>Mode : {deviceMode}</span>
                <span aria-hidden="true">·</span>
                <span>Menu : {sidebarStyle === 'floating' ? 'Flottant' : 'Barre Fixe'}</span>
              </div>
            }
          >
            {/* Maquette dynamique NEXUS GMAO fidèle aux 3 thèmes */}
            <div
              data-testid="appearance-live-preview"
              data-preview-theme={previewFullDark ? 'dark' : 'light'}
              className={`h-56 w-full rounded-xl p-3 relative overflow-hidden border shadow-inner flex flex-col transition-colors duration-300 ${
                previewFullDark
                  ? 'border-slate-700 bg-[#0b1120] text-slate-100'
                  : 'border-slate-200 bg-slate-50/90 text-slate-900'
              }`}
            >
              {/* Barre supérieure simulée */}
              <div
                className={`h-8 flex items-center justify-between gap-2 text-[11px] font-semibold border transition-all shrink-0 ${
                  previewFullDark
                    ? 'border-slate-800 bg-[#0f172a] text-slate-100'
                    : 'border-slate-200 bg-white text-slate-900'
                } ${
                  sidebarStyle === 'standard'
                    ? 'w-full rounded-none px-3 shadow-2xs border-b border-x-0 border-t-0'
                    : 'w-[calc(100%-0.5rem)] mx-auto rounded-full px-3 shadow-xs'
                }`}
              >
                <div className="flex items-center gap-1.5 shrink-0">
                  <NexusBrandIcon size="sm" variant="accent" className="!w-5 !h-5" />
                  <span className={`font-bold ${previewFullDark ? 'text-slate-100' : 'text-slate-900'}`}>
                    GMAO/EAM Nexus
                  </span>
                </div>

                {/* Inline Tabs Capsule Preview */}
                {tabsCapsuleMode === 'inline' && (
                  <div
                    data-testid="appearance-preview-tabs-inline"
                    className={`inline-flex items-center gap-0.5 p-0.5 rounded-full border text-[8.5px] ${
                      previewFullDark
                        ? 'bg-slate-800 border-slate-700'
                        : 'bg-zinc-100 border-zinc-200'
                    }`}
                  >
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold text-white ${
                        previewFullDark ? 'bg-accent-main' : 'bg-zinc-900'
                      }`}
                    >
                      Stock
                    </span>
                    <span className={`px-1.5 py-0.5 font-semibold ${previewFullDark ? 'text-slate-300' : 'text-zinc-500'}`}>
                      Sortie
                    </span>
                    <span className={`px-1.5 py-0.5 font-semibold ${previewFullDark ? 'text-slate-300' : 'text-zinc-500'}`}>
                      Types
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-1.5 font-mono text-[10px] shrink-0">
                  {headerClockEnabled && (
                    <span
                      className={`flex items-center gap-1 font-bold px-1.5 py-0.5 rounded border ${
                        previewFullDark
                          ? 'text-slate-200 bg-slate-800 border-slate-700'
                          : 'text-slate-700 bg-slate-100 border-slate-200'
                      }`}
                    >
                      <Clock className="w-2.5 h-2.5 text-accent-main" />
                      <span>14:30</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-accent-badge font-bold text-[9px]">
                    NXS
                  </span>
                </div>
              </div>

              {/* Floating Top Tabs Capsule Preview */}
              {tabsCapsuleMode === 'floating_top' && (
                <div
                  data-testid="appearance-preview-tabs-floating-top"
                  className="flex justify-center mt-1.5 shrink-0"
                >
                  <div
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border shadow-xs text-[8.5px] ${
                      previewFullDark
                        ? 'bg-slate-900 border-slate-700'
                        : 'bg-white/95 border-zinc-200'
                    }`}
                  >
                    <span
                      className={`px-2 py-0.5 rounded-full text-white font-bold ${
                        previewFullDark ? 'bg-accent-main' : 'bg-zinc-900'
                      }`}
                    >
                      Stock
                    </span>
                    <span className={`px-1.5 py-0.5 font-semibold ${previewFullDark ? 'text-slate-300' : 'text-zinc-600'}`}>
                      Sortie
                    </span>
                    <span className={`px-1.5 py-0.5 font-semibold ${previewFullDark ? 'text-slate-300' : 'text-zinc-600'}`}>
                      Groupes
                    </span>
                    <span className="px-1 py-0.5 rounded-full bg-accent-subtle text-accent-main font-bold">↓</span>
                  </div>
                </div>
              )}

              {/* Corps de la fenêtre de simulation */}
              <div className="flex flex-1 min-h-0 mt-2 gap-2.5 relative">
                {/* Menu latéral simulé (reflète fidèlement Clair / Contraste / Sombre et Flottant / Fixe) */}
                <div
                  data-testid="appearance-preview-sidebar"
                  data-preview-sidebar-dark={previewSidebarDark ? 'true' : 'false'}
                  className={`transition-all duration-300 flex flex-col justify-between p-2 shrink-0 ${
                    sidebarStyle === 'floating'
                      ? previewSidebarDark
                        ? 'w-12 rounded-xl border border-slate-700 bg-slate-900 shadow-md text-slate-100'
                        : 'w-12 rounded-xl border border-accent-subtle bg-white shadow-xs text-accent-main'
                      : previewSidebarDark
                        ? 'w-28 rounded-none border-r border-slate-800 bg-slate-900 text-slate-100'
                        : 'w-28 rounded-none border-r border-slate-200 bg-white text-slate-800'
                  } ${sidebarStyle === 'floating' && sidebarBehavior === 'overlay' ? 'absolute top-0 left-0 bottom-0 z-20 shadow-lg' : ''}`}
                >
                  <div className="space-y-1.5">
                    <div className="h-2 w-3/4 rounded bg-accent-main opacity-95" />
                    <div className={`h-1.5 w-full rounded ${previewSidebarDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
                    <div className={`h-1.5 w-5/6 rounded ${previewSidebarDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
                  </div>
                  <div
                    className={`h-2 w-full rounded border ${
                      previewSidebarDark
                        ? 'bg-slate-800 border-slate-700'
                        : 'bg-slate-100 border-slate-200'
                    }`}
                  />
                </div>

                {/* Zone de tableau simulée */}
                <div
                  className={`flex-1 rounded-xl p-2.5 space-y-1.5 border shadow-2xs relative overflow-hidden ${
                    previewFullDark
                      ? 'border-slate-800 bg-[#0f172a]'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div
                    className={`flex items-center justify-between pb-1.5 border-b ${
                      previewFullDark ? 'border-slate-800' : 'border-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-accent-main" />
                      <span
                        className={`text-[10px] font-bold font-mono ${
                          previewFullDark ? 'text-slate-200' : 'text-slate-700'
                        }`}
                      >
                        NEXUS_PDR_SSOT
                      </span>
                    </div>
                    <div className="text-[9px] font-mono bg-accent-badge px-1.5 py-0.5 rounded font-semibold">
                      10 000+ Lignes
                    </div>
                  </div>

                  {/* Lignes de données */}
                  <div className={density === 'compact' ? 'space-y-1' : 'space-y-1.5'}>
                    <div
                      className={`flex items-center justify-between p-1.5 rounded border text-[10px] font-mono ${
                        previewFullDark
                          ? 'bg-[#162033] border-slate-700/80'
                          : 'bg-slate-50 border-slate-200/80'
                      }`}
                    >
                      <span className={`font-semibold ${previewFullDark ? 'text-slate-200' : 'text-slate-700'}`}>
                        ROUL-SKF-6204-2RS
                      </span>
                      <span className="font-bold text-accent-main">142 unités</span>
                    </div>
                    <div
                      className={`flex items-center justify-between p-1.5 rounded border text-[10px] font-mono ${
                        previewFullDark
                          ? 'bg-[#162033] border-slate-700/80'
                          : 'bg-slate-50 border-slate-200/80'
                      }`}
                    >
                      <span className={`font-semibold ${previewFullDark ? 'text-slate-200' : 'text-slate-700'}`}>
                        JOINT-TOR-NBR-45
                      </span>
                      <span className="font-bold text-accent-main">85 unités</span>
                    </div>
                  </div>

                  {/* Floating Bottom Tabs Capsule Preview */}
                  {tabsCapsuleMode === 'floating_bottom' && (
                    <div
                      data-testid="appearance-preview-tabs-floating-bottom"
                      className="absolute bottom-1.5 inset-x-0 flex justify-center pointer-events-none"
                    >
                      <div
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border shadow-md text-[8.5px] ${
                          previewFullDark
                            ? 'bg-slate-900 border-slate-700'
                            : 'bg-white/95 border-zinc-300'
                        }`}
                      >
                        <span
                          className={`px-2 py-0.5 rounded-full text-white font-bold ${
                            previewFullDark ? 'bg-accent-main' : 'bg-zinc-900'
                          }`}
                        >
                          Stock
                        </span>
                        <span className={`px-1.5 py-0.5 font-semibold ${previewFullDark ? 'text-slate-300' : 'text-zinc-600'}`}>
                          Sortie
                        </span>
                        <span className={`px-1.5 py-0.5 font-semibold ${previewFullDark ? 'text-slate-300' : 'text-zinc-600'}`}>
                          Groupes
                        </span>
                        <span className="px-1 py-0.5 rounded-full bg-accent-subtle text-accent-main font-bold">↑</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </SettingsSectionCard>

          {/* SECTION 5 : DENSITÉ & IDENTITÉ VISUELLE */}
          <SettingsSectionCard
            title="Densité des tableaux & Couleur d'accent"
            description="Espacement des lignes et palette d'accentuation 60-30-10 (les couleurs métier OK / Alerte / Critique restent préservées)."
            icon={<Table className="w-4 h-4" />}
          >
            <div className="space-y-4">
              {/* Densité */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  aria-pressed={density === 'comfortable'}
                  onClick={() => handleDensityChange('comfortable')}
                  className={`rounded-xl border-2 p-3 text-left transition-all cursor-pointer ${
                    density === 'comfortable' ? activeOptionCardClass : inactiveOptionCardClass
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100">Confortable</span>
                    {density === 'comfortable' && <CheckCircle2 className="w-3.5 h-3.5 text-accent-main" />}
                  </div>
                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-normal">
                    Espacement aéré adapté au tactile.
                  </p>
                </button>

                <button
                  type="button"
                  aria-pressed={density === 'compact'}
                  onClick={() => handleDensityChange('compact')}
                  className={`rounded-xl border-2 p-3 text-left transition-all cursor-pointer ${
                    density === 'compact' ? activeOptionCardClass : inactiveOptionCardClass
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-slate-900 dark:text-slate-100">Compacte</span>
                    {density === 'compact' && <CheckCircle2 className="w-3.5 h-3.5 text-accent-main" />}
                  </div>
                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-normal">
                    Haute densité de lignes par écran.
                  </p>
                </button>
              </div>

              {/* Accents pilotés par le registre extensible ACCENT_THEMES */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-1.5 mb-2">
                  <Sliders className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Couleur d&apos;accentuation
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {ACCENT_THEMES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={accentColor === item.id}
                      data-testid={`appearance-accent-${item.id}`}
                      onClick={() => handleAccentChange(item.id)}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border-2 transition-all cursor-pointer ${
                        accentColor === item.id
                          ? `${item.borderActiveClass} bg-white dark:bg-slate-800 ring-2 ring-slate-400/20 shadow-xs`
                          : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-800/50'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full ${item.swatchClass} shrink-0 shadow-2xs`}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {item.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </SettingsSectionCard>

          {/* SECTION 6 : OPTIONS ERGONOMIQUES ET HORLOGE INDUSTRIELLE */}
          <SettingsSectionCard
            title="Options de la barre supérieure et fluidité"
            description="Horloge industrielle en direct et transitions fluides."
            icon={<Zap className="w-4 h-4" />}
          >
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {/* Option Horloge en direct */}
              <div className="py-2.5 flex items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <Clock className="w-4 h-4 text-accent-main mt-0.5 shrink-0" />
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block">
                      Horloge industrielle en direct (Barre Supérieure)
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Affiche l&apos;heure exacte locale par seconde dans la barre supérieure.
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleToggleClock}
                  role="switch"
                  aria-checked={headerClockEnabled}
                  aria-label="Afficher l'horloge industrielle en direct dans la barre supérieure"
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                    headerClockEnabled ? 'bg-accent-main' : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      headerClockEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* Option Animations */}
              <div className="py-2.5 flex items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <Sliders className="w-4 h-4 text-accent-main mt-0.5 shrink-0" />
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block">
                      Transitions et animations fluides (60fps)
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Active les transitions douces des volets et des fenêtres modales.
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleToggleAnimations}
                  role="switch"
                  aria-checked={animationsEnabled}
                  aria-label="Activer les transitions et animations fluides"
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                    animationsEnabled ? 'bg-accent-main' : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      animationsEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          </SettingsSectionCard>
        </div>
      </div>
    </div>
  );
}

export default AppearanceLayoutSelector;

