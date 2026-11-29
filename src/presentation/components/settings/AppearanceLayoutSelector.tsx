import { useState, useCallback, useEffect } from 'react';
import {
  Sun,
  Moon,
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
  FileSpreadsheet,
} from 'lucide-react';
import { storageService } from '../../../utils/storageService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { setShellMode, SHELL_OVERRIDE_STORAGE_KEY } from '../../../core/shell/shellPolicy';
import {
  normalizeTabsCapsuleMode,
  type TabsCapsuleMode,
} from '../layout/appearanceBootstrap';
import {
  SettingsSectionCard,
  SETTINGS_BUTTON_STYLES,
} from '../../pages/settings/components/settingsUi';

/**
 * Composant de sélection et personnalisation de l'apparence
 * Design 100% Light UI Excel & Multi-Device Mode (Auto / Desktop / Mobile)
 * Entièrement Responsive (Mobile, Tablette, PC Bureau & Écrans Larges)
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
  const [deviceMode, setDeviceMode] = useState(() => {
    return storageService.getItem(STORAGE_KEYS.DEVICE_MODE) || 'auto';
  });

  // 2. Thème visuel (Par défaut Light UI Excel)
  const [theme, setTheme] = useState(() => {
    return storageService.getItem(STORAGE_KEYS.THEME) || 'light';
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

  // 6. Couleur d'accentuation : 'emerald' | 'blue' | 'indigo' | 'slate'
  const [accentColor, setAccentColor] = useState(() => {
    return storageService.getItem(STORAGE_KEYS.ACCENT_COLOR) || 'emerald';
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

  // Mise à jour des attributs DOM (Thème barre latérale, Densité, Accentuation, Animations, Capsule onglets et Appareil)
  const applyDOMPreferences = useCallback(
    (
      currentDensity,
      currentAccent,
      currentDeviceMode,
      currentSidebarStyle,
      currentTheme,
      currentAnims = true,
      currentTabsMode: TabsCapsuleMode = 'inline'
    ) => {
      if (typeof document === 'undefined') return;
      const nextTheme = currentTheme === 'dark' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-sidebar-theme', nextTheme);
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-density', currentDensity);
      document.documentElement.setAttribute('data-accent', currentAccent);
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
      if (detail.theme !== undefined) setTheme(detail.theme);
      if (detail.deviceMode !== undefined) setDeviceMode(detail.deviceMode);
      if (detail.sidebarStyle !== undefined) setSidebarStyle(detail.sidebarStyle);
      if (detail.sidebarBehavior !== undefined) setSidebarBehavior(detail.sidebarBehavior);
      if (detail.density !== undefined) setDensity(detail.density);
      if (detail.accentColor !== undefined) setAccentColor(detail.accentColor);
      if (detail.animationsEnabled !== undefined) setAnimationsEnabled(Boolean(detail.animationsEnabled));
      if (detail.headerClockEnabled !== undefined) setHeaderClockEnabled(Boolean(detail.headerClockEnabled));
      if (detail.tabsCapsuleMode !== undefined) {
        setTabsCapsuleMode(normalizeTabsCapsuleMode(detail.tabsCapsuleMode));
      }
    };
    window.addEventListener('gmao_appearance_changed', handleExternalAppearanceChange);
    return () => window.removeEventListener('gmao_appearance_changed', handleExternalAppearanceChange);
  }, []);

  // Sauvegarde globale et notification unique de tous les composants (Header, Sidebar, MainLayout)
  const persistAndDispatch = (
    newDeviceMode,
    newTheme,
    newStyle,
    newBehavior,
    newDensity,
    newAccent,
    newAnims,
    newClock,
    extraDetail: Record<string, unknown> = {},
    newTabsMode: TabsCapsuleMode = tabsCapsuleMode
  ) => {
    const normalizedTabsMode = normalizeTabsCapsuleMode(newTabsMode);
    const previousDeviceMode = storageService.getItem(STORAGE_KEYS.DEVICE_MODE) || 'auto';
    storageService.setItem(STORAGE_KEYS.DEVICE_MODE, newDeviceMode);
    storageService.setItem(SHELL_OVERRIDE_STORAGE_KEY, newDeviceMode);
    if (newDeviceMode !== previousDeviceMode || extraDetail.forceShellSync) {
      setShellMode(newDeviceMode, { emitAppearanceEvent: false });
    }
    storageService.setItem(STORAGE_KEYS.THEME, newTheme);
    storageService.setItem(STORAGE_KEYS.SIDEBAR_THEME, newTheme);
    storageService.setItem(STORAGE_KEYS.SIDEBAR_STYLE, newStyle);
    storageService.setItem(STORAGE_KEYS.SIDEBAR_BEHAVIOR, newBehavior);
    storageService.setItem(STORAGE_KEYS.DENSITY, newDensity);
    storageService.setItem(STORAGE_KEYS.ACCENT_COLOR, newAccent);
    storageService.setItem(STORAGE_KEYS.ANIMATIONS, String(newAnims));
    storageService.setItem(STORAGE_KEYS.HEADER_CLOCK, String(newClock));
    storageService.setItem(STORAGE_KEYS.TABS_CAPSULE_MODE, normalizedTabsMode);

    applyDOMPreferences(
      newDensity,
      newAccent,
      newDeviceMode,
      newStyle,
      newTheme,
      newAnims,
      normalizedTabsMode
    );

    window.dispatchEvent(
      new CustomEvent('gmao_appearance_changed', {
        detail: {
          deviceMode: newDeviceMode,
          theme: newTheme,
          sidebarStyle: newStyle,
          sidebarBehavior: newBehavior,
          density: newDensity,
          accentColor: newAccent,
          animationsEnabled: newAnims,
          headerClockEnabled: newClock,
          tabsCapsuleMode: normalizedTabsMode,
          ...extraDetail,
        },
      })
    );

    if (onChange) {
      onChange({
        deviceMode: newDeviceMode,
        theme: newTheme,
        sidebarStyle: newStyle,
        sidebarBehavior: newBehavior,
        density: newDensity,
        accentColor: newAccent,
        animationsEnabled: newAnims,
        headerClockEnabled: newClock,
        tabsCapsuleMode: normalizedTabsMode,
      });
    }
  };

  const handleDeviceModeChange = (newMode) => {
    setDeviceMode(newMode);
    persistAndDispatch(newMode, theme, sidebarStyle, sidebarBehavior, density, accentColor, animationsEnabled, headerClockEnabled);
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

  const handleThemeChange = (newTheme) => {
    setTheme(newTheme);
    persistAndDispatch(deviceMode, newTheme, sidebarStyle, sidebarBehavior, density, accentColor, animationsEnabled, headerClockEnabled);
    if (showToast) {
      if (newTheme === 'dark') {
        showToast('Mode Sombre appliqué à la barre latérale et navigation', 'info');
      } else {
        showToast('Thème Light UI Excel actif', 'info');
      }
    }
  };

  const handleSidebarStyleChange = (newStyle) => {
    setSidebarStyle(newStyle);
    persistAndDispatch(deviceMode, theme, newStyle, sidebarBehavior, density, accentColor, animationsEnabled, headerClockEnabled);
    if (showToast) {
      showToast(newStyle === 'floating' ? 'Menu latéral flottant rétractable activé' : 'Barre latérale fixe déployée activée', 'info');
    }
  };

  const handleSidebarBehaviorChange = (newBehavior) => {
    setSidebarBehavior(newBehavior);
    persistAndDispatch(deviceMode, theme, sidebarStyle, newBehavior, density, accentColor, animationsEnabled, headerClockEnabled);
    if (showToast) {
      showToast(newBehavior === 'push' ? 'Mode décalage du contenu (Push) actif' : 'Mode superposition (Overlay) actif', 'info');
    }
  };

  const handleDensityChange = (newDensity) => {
    setDensity(newDensity);
    persistAndDispatch(deviceMode, theme, sidebarStyle, sidebarBehavior, newDensity, accentColor, animationsEnabled, headerClockEnabled);
    if (showToast) {
      showToast(newDensity === 'compact' ? 'Densité compacte (haute lisibilité tableur) activée' : 'Densité confortable activée', 'info');
    }
  };

  const handleAccentChange = (newAccent) => {
    setAccentColor(newAccent);
    persistAndDispatch(deviceMode, theme, sidebarStyle, sidebarBehavior, density, newAccent, animationsEnabled, headerClockEnabled);
    if (showToast) {
      showToast("Couleur d'accentuation mise à jour", 'info');
    }
  };

  const handleToggleAnimations = () => {
    const nextVal = !animationsEnabled;
    setAnimationsEnabled(nextVal);
    persistAndDispatch(deviceMode, theme, sidebarStyle, sidebarBehavior, density, accentColor, nextVal, headerClockEnabled);
    if (showToast) {
      showToast(nextVal ? 'Animations d’interface activées' : 'Animations réduites', 'info');
    }
  };

  const handleToggleClock = () => {
    const nextVal = !headerClockEnabled;
    setHeaderClockEnabled(nextVal);
    persistAndDispatch(deviceMode, theme, sidebarStyle, sidebarBehavior, density, accentColor, animationsEnabled, nextVal);
    if (showToast) {
      showToast(nextVal ? 'Horloge industrielle activée dans la barre supérieure' : 'Horloge masquée', 'info');
    }
  };

  const handleTabsCapsuleModeChange = (newMode: TabsCapsuleMode) => {
    const normalized = normalizeTabsCapsuleMode(newMode);
    setTabsCapsuleMode(normalized);
    persistAndDispatch(
      deviceMode,
      theme,
      sidebarStyle,
      sidebarBehavior,
      density,
      accentColor,
      animationsEnabled,
      headerClockEnabled,
      {},
      normalized
    );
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
    setAccentColor('emerald');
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
      'emerald',
      true,
      true,
      {
        desktopSidebarCollapsed: false,
        forceShellSync: true,
      },
      'inline'
    );

    if (showToast) {
      showToast("Préférences réinitialisées au standard Light UI Excel", 'success');
    }
  };

  const activeOptionCardClass =
    'border-sky-700/75 bg-white ring-1 ring-sky-700/15 shadow-[0_2px_8px_-2px_rgba(15,23,42,0.08)]';
  const inactiveOptionCardClass =
    'border-slate-200/90 bg-slate-50/70 hover:bg-white hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)]';

  return (
    <div className={`w-full space-y-6 text-slate-800 ${className}`}>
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
                    <span className="font-bold text-xs text-slate-900">
                      Mode Auto
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-normal">
                    Détection intelligente de l'appareil.
                  </p>
                </div>
              </button>

              {/* Mode Desktop Forcé */}
              <button
                type="button"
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
                    <Monitor className="w-4 h-4 text-blue-600" />
                    <span className="font-bold text-xs text-slate-900">
                      Poste Bureau
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-normal">
                    Suite complète 1440px sur tout écran.
                  </p>
                </div>
              </button>

              {/* Mode Mobile Forcé */}
              <button
                type="button"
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
                    <Smartphone className="w-4 h-4 text-sky-700" />
                    <span className="font-bold text-xs text-slate-900">
                      Compagnon
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-normal">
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
                  <span className="block text-xs font-bold text-slate-900">
                    Menu Flottant
                  </span>
                  <span className="block text-[11px] text-slate-500 mt-1 leading-normal">
                    Dock rétractable (icône dans la page) + En-tête flottant capsule
                  </span>
                </button>

                {/* Style Standard Fixe */}
                <button
                  type="button"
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
                  <span className="block text-xs font-bold text-slate-900">
                    Barre Fixe
                  </span>
                  <span className="block text-[11px] text-slate-500 mt-1 leading-normal">
                    Ancrée fixe (270px) + En-tête rectangulaire continue
                  </span>
                </button>
              </div>

              {/* Comportement Flottant (Overlay vs Push) */}
              {sidebarStyle !== 'standard' ? (
                <div className="pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-1.5 mb-2">
                    <Layers className="w-3.5 h-3.5 text-slate-500" />
                    <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                      Comportement en mode flottant
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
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
                      <span className="block text-xs font-bold text-slate-900">
                        Superposition (Overlay)
                      </span>
                      <span className="block text-[10.5px] text-slate-500 mt-0.5">
                        L'icône flotte sur la page
                      </span>
                    </button>

                    <button
                      type="button"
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
                      <span className="block text-xs font-bold text-slate-900">
                        Décalage (Push)
                      </span>
                      <span className="block text-[10.5px] text-slate-500 mt-0.5">
                        Décale le contenu à droite
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                  <span className="font-bold text-slate-800">Mode Fixe Déployé : </span>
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
                    <PanelTop className="w-3.5 h-3.5 text-slate-700" />
                    <span className="font-bold text-xs text-slate-900">Intégrée</span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 leading-normal">
                    Au centre de la barre supérieure, décongestionnée.
                  </p>
                </div>
              </button>

              {/* Mode Flottant Haut */}
              <button
                type="button"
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
                    <Layers className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="font-bold text-xs text-slate-900">Flottante Haut</span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 leading-normal">
                    Capsule verre flottante sous la barre supérieure (suit le défilement).
                  </p>
                </div>
              </button>

              {/* Mode Flottant Bas */}
              <button
                type="button"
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
                    <PanelBottom className="w-3.5 h-3.5 text-sky-700" />
                    <span className="font-bold text-xs text-slate-900">Flottante Bas</span>
                  </div>
                  <p className="text-[10.5px] text-slate-500 leading-normal">
                    Dock capsule ancré en bas d&apos;écran avec bascule Haut ⇄ Bas directe.
                  </p>
                </div>
              </button>
            </div>
          </SettingsSectionCard>

          {/* SECTION 3 : THÈME VISUEL */}
          <SettingsSectionCard
            title="Thème d'affichage de la navigation"
            description="Contraste visuel pour la barre latérale et les menus."
            icon={<Sun className="w-4 h-4" />}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => handleThemeChange('light')}
                className={`flex items-center justify-between p-3.5 rounded-xl border-2 transition-all cursor-pointer ${
                  theme === 'light' ? activeOptionCardClass : inactiveOptionCardClass
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Sun className="w-4 h-4 text-sky-700" />
                  <div className="text-left">
                    <span className="block text-xs font-bold text-slate-900">Thème Clair (Standard)</span>
                    <span className="block text-[10.5px] text-slate-500">Haute lisibilité en atelier</span>
                  </div>
                </div>
                {theme === 'light' && <CheckCircle2 className="w-4 h-4 text-accent-main" />}
              </button>

              <button
                type="button"
                onClick={() => handleThemeChange('dark')}
                className={`flex items-center justify-between p-3.5 rounded-xl border-2 transition-all cursor-pointer ${
                  theme === 'dark'
                    ? 'border-slate-700 bg-slate-100 ring-2 ring-slate-400/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Moon className="w-4 h-4 text-slate-700" />
                  <div className="text-left">
                    <span className="block text-xs font-bold text-slate-900">Thème Sombre</span>
                    <span className="block text-[10.5px] text-slate-500">Barre latérale sombre</span>
                  </div>
                </div>
                {theme === 'dark' && <CheckCircle2 className="w-4 h-4 text-slate-800" />}
              </button>
            </div>
          </SettingsSectionCard>
        </div>

        {/* COLONNE DROITE */}
        <div className="space-y-6">
          {/* SECTION 4 : APERÇU INTERACTIF EN DIRECT */}
          <SettingsSectionCard
            title="Aperçu en direct de l'espace de travail"
            description="Prévisualisation immédiate de l'ergonomie sélectionnée."
            icon={<Eye className="w-4 h-4" />}
            headerRight={
              <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                <span>Mode : {deviceMode}</span>
                <span aria-hidden="true">·</span>
                <span>Menu : {sidebarStyle === 'floating' ? 'Flottant' : 'Barre Fixe'}</span>
              </div>
            }
          >

            {/* Maquette dynamique en Light UI Excel */}
            <div className="h-56 w-full rounded-xl p-3 relative overflow-hidden border border-slate-200 bg-slate-50/90 text-slate-900 shadow-inner flex flex-col">
              {/* Barre supérieure simulée (Excel Header) */}
              <div
                className={`h-8 flex items-center justify-between gap-2 text-[11px] font-semibold border border-slate-200 bg-white transition-all shrink-0 ${
                  sidebarStyle === 'standard'
                    ? 'w-full rounded-none px-3 shadow-2xs border-b border-x-0 border-t-0'
                    : 'w-[calc(100%-0.5rem)] mx-auto rounded-full px-3 shadow-xs'
                }`}
              >
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="w-2 h-2 rounded-full bg-accent-main" />
                  <span className="font-bold text-slate-900">CIOB GMAO</span>
                </div>

                {/* Inline Tabs Capsule Preview */}
                {tabsCapsuleMode === 'inline' && (
                  <div
                    data-testid="appearance-preview-tabs-inline"
                    className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-zinc-100 border border-zinc-200 text-[8.5px]"
                  >
                    <span className="px-2 py-0.5 rounded-full bg-zinc-900 text-white font-bold">Stock</span>
                    <span className="px-1.5 py-0.5 text-zinc-500 font-semibold">Sortie</span>
                    <span className="px-1.5 py-0.5 text-zinc-500 font-semibold">Types</span>
                  </div>
                )}

                <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-600 shrink-0">
                  {headerClockEnabled && (
                    <span className="flex items-center gap-1 text-slate-700 font-bold bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                      <Clock className="w-2.5 h-2.5 text-accent-main" />
                      <span>14:30</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-accent-subtle text-accent-main border border-accent-subtle font-bold">
                    <FileSpreadsheet className="w-2.5 h-2.5" />
                    <span>XLS</span>
                  </span>
                </div>
              </div>

              {/* Floating Top Tabs Capsule Preview */}
              {tabsCapsuleMode === 'floating_top' && (
                <div
                  data-testid="appearance-preview-tabs-floating-top"
                  className="flex justify-center mt-1.5 shrink-0"
                >
                  <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/95 border border-zinc-200 shadow-xs text-[8.5px]">
                    <span className="px-2 py-0.5 rounded-full bg-zinc-900 text-white font-bold">Stock</span>
                    <span className="px-1.5 py-0.5 text-zinc-600 font-semibold">Sortie</span>
                    <span className="px-1.5 py-0.5 text-zinc-600 font-semibold">Groupes</span>
                    <span className="px-1 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">↓</span>
                  </div>
                </div>
              )}

              {/* Corps de la fenêtre de simulation */}
              <div className="flex flex-1 min-h-0 mt-2 gap-2.5 relative">
                {/* Menu latéral simulé (reflète fidèlement le thème sombre/clair et le mode flottant/fixe) */}
                <div
                  data-testid="appearance-preview-sidebar"
                  className={`transition-all duration-300 flex flex-col justify-between p-2 shrink-0 ${
                    sidebarStyle === 'floating'
                      ? theme === 'dark'
                        ? 'w-12 rounded-xl border border-slate-700 bg-slate-900 shadow-md text-slate-100'
                        : 'w-12 rounded-xl border border-accent-subtle bg-white shadow-xs text-accent-main'
                      : theme === 'dark'
                        ? 'w-28 rounded-none border-r border-slate-800 bg-slate-900 text-slate-100'
                        : 'w-28 rounded-none border-r border-slate-200 bg-white text-slate-800'
                  } ${sidebarStyle === 'floating' && sidebarBehavior === 'overlay' ? 'absolute top-0 left-0 bottom-0 z-20 shadow-lg' : ''}`}
                >
                  <div className="space-y-1.5">
                    <div className="h-2 w-3/4 rounded bg-accent-main opacity-90" />
                    <div className={`h-1.5 w-full rounded ${theme === 'dark' ? 'bg-slate-700' : 'bg-slate-200'}`} />
                    <div className={`h-1.5 w-5/6 rounded ${theme === 'dark' ? 'bg-slate-700' : 'bg-slate-200'}`} />
                  </div>
                  <div
                    className={`h-2 w-full rounded border ${
                      theme === 'dark'
                        ? 'bg-slate-800 border-slate-700'
                        : 'bg-slate-100 border-slate-200'
                    }`}
                  />
                </div>

                {/* Zone de tableau simulée */}
                <div className="flex-1 rounded-xl p-2.5 space-y-1.5 border border-slate-200 bg-white shadow-2xs relative overflow-hidden">
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-accent-main" />
                      <span className="text-[10px] font-bold text-slate-700 font-mono">STOCK_PDR_ACTIF.XLSX</span>
                    </div>
                    <div className="text-[9px] font-mono text-accent-main bg-accent-subtle px-1.5 py-0.5 rounded border border-accent-subtle font-semibold">
                      10 000+ Lignes
                    </div>
                  </div>

                  {/* Lignes de données */}
                  <div className={density === 'compact' ? 'space-y-1' : 'space-y-1.5'}>
                    <div className="flex items-center justify-between p-1.5 rounded bg-slate-50 border border-slate-200/80 text-[10px] font-mono">
                      <span className="font-semibold text-slate-700">ROUL-SKF-6204-2RS</span>
                      <span className="font-bold text-accent-main">142 unités</span>
                    </div>
                    <div className="flex items-center justify-between p-1.5 rounded bg-slate-50 border border-slate-200/80 text-[10px] font-mono">
                      <span className="font-semibold text-slate-700">JOINT-TOR-NBR-45</span>
                      <span className="font-bold text-accent-main">85 unités</span>
                    </div>
                  </div>

                  {/* Floating Bottom Tabs Capsule Preview */}
                  {tabsCapsuleMode === 'floating_bottom' && (
                    <div
                      data-testid="appearance-preview-tabs-floating-bottom"
                      className="absolute bottom-1.5 inset-x-0 flex justify-center pointer-events-none"
                    >
                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/95 border border-zinc-300 shadow-md text-[8.5px]">
                        <span className="px-2 py-0.5 rounded-full bg-zinc-900 text-white font-bold">Stock</span>
                        <span className="px-1.5 py-0.5 text-zinc-600 font-semibold">Sortie</span>
                        <span className="px-1.5 py-0.5 text-zinc-600 font-semibold">Groupes</span>
                        <span className="px-1 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">↑</span>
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
            description="Espacement des lignes de données et palette dominante."
            icon={<Table className="w-4 h-4" />}
          >
            <div className="space-y-4">
              {/* Densité */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleDensityChange('comfortable')}
                  className={`rounded-xl border-2 p-3 text-left transition-all cursor-pointer ${
                    density === 'comfortable' ? activeOptionCardClass : inactiveOptionCardClass
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-slate-900">Confortable</span>
                    {density === 'comfortable' && <CheckCircle2 className="w-3.5 h-3.5 text-accent-main" />}
                  </div>
                  <p className="text-[10.5px] text-slate-500 leading-normal">
                    Espacement aéré adapté au tactile.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleDensityChange('compact')}
                  className={`rounded-xl border-2 p-3 text-left transition-all cursor-pointer ${
                    density === 'compact' ? activeOptionCardClass : inactiveOptionCardClass
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-slate-900">Compacte</span>
                    {density === 'compact' && <CheckCircle2 className="w-3.5 h-3.5 text-accent-main" />}
                  </div>
                  <p className="text-[10.5px] text-slate-500 leading-normal">
                    Haute densité de lignes par écran.
                  </p>
                </button>
              </div>

              {/* Accents */}
              <div className="pt-2 border-t border-slate-100">
                <div className="flex items-center gap-1.5 mb-2">
                  <Sliders className="w-3.5 h-3.5 text-slate-500" />
                  <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                    Couleur d'accentuation
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    { id: 'emerald', label: 'Vert Usine', colorClass: 'bg-emerald-600', borderActive: 'border-emerald-600' },
                    { id: 'blue', label: 'Bleu', colorClass: 'bg-blue-600', borderActive: 'border-blue-600' },
                    { id: 'indigo', label: 'Indigo', colorClass: 'bg-indigo-600', borderActive: 'border-indigo-600' },
                    { id: 'slate', label: 'Ardoise', colorClass: 'bg-slate-700', borderActive: 'border-slate-700' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleAccentChange(item.id)}
                      className={`flex items-center gap-2 p-2 rounded-xl border-2 transition-all cursor-pointer ${
                        accentColor === item.id
                          ? `${item.borderActive} bg-slate-50 ring-2 ring-slate-400/20`
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <span className={`w-3.5 h-3.5 rounded-full ${item.colorClass} shrink-0`} />
                      <span className="text-xs font-semibold text-slate-800 truncate">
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
            <div className="divide-y divide-slate-100">
              {/* Option Horloge en direct */}
              <div className="py-2.5 flex items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <Clock className="w-4 h-4 text-accent-main mt-0.5 shrink-0" />
                  <div>
                    <span className="text-xs font-bold text-slate-900 block">
                      Horloge industrielle en direct (Barre Supérieure)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Affiche l'heure exacte locale par seconde dans la barre supérieure.
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleToggleClock}
                  role="switch"
                  aria-checked={headerClockEnabled}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                    headerClockEnabled ? 'bg-accent-main' : 'bg-slate-200'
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
                  <Sliders className="w-4 h-4 text-sky-700 mt-0.5 shrink-0" />
                  <div>
                    <span className="text-xs font-bold text-slate-900 block">
                      Transitions et animations fluides (60fps)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Active les transitions douces des volets et des fenêtres modales.
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleToggleAnimations}
                  role="switch"
                  aria-checked={animationsEnabled}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                    animationsEnabled ? 'bg-accent-main' : 'bg-slate-200'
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

