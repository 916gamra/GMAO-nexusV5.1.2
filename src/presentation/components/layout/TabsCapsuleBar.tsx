import { useMemo, useRef, type KeyboardEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ArrowDownToLine,
  ArrowUpToLine,
  PanelTop,
} from 'lucide-react';
import { getParentModuleForTab } from './navConfig';
import { AuthorizationService } from '../../../core/security/AuthorizationService';
import {
  useWorkspaceProfile,
  isTabVisibleInWorkspace,
} from '../../../core/workspace/workspaceProfile';
import {
  canViewMakerCheckerValidation,
  type TabsCapsuleMode,
} from './appearanceBootstrap';
import { useTranslation } from '../../../i18n/I18nContext';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { storageService } from '../../../utils/storageService';

export interface TabsCapsuleBarProps {
  mode: TabsCapsuleMode;
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  currentUser: any;
  counts?: Record<string, any>;
  sidebarStyle?: string;
  sidebarBehavior?: string;
  desktopSidebarCollapsed?: boolean;
  onChangeMode?: (nextMode: TabsCapsuleMode) => void;
}

/**
 * Single Source of Truth responsive sub-tabs capsule bar supporting 3 ergonomics modes:
 * - `inline`: integrated inside the top Header capsule/bar (decongested, protected minimum width)
 * - `floating_top`: sticky glass capsule docked responsively beneath the Header
 * - `floating_bottom`: fixed glass capsule dock anchored at the bottom center of the viewport
 *
 * Strictly enforces Fail-Closed RBAC (`AuthorizationService.canAccessTab`) and
 * workspace visibility (`isTabVisibleInWorkspace`) across both `TEAM_FULL` and `SOLO_EXPERT`.
 */
export default function TabsCapsuleBar({
  mode,
  currentTab,
  setCurrentTab,
  currentUser,
  counts = {},
  sidebarStyle = 'floating',
  sidebarBehavior = 'push',
  desktopSidebarCollapsed = false,
  onChangeMode,
}: TabsCapsuleBarProps) {
  const { t } = useTranslation();
  const workspaceProfile = useWorkspaceProfile();
  const tablistRef = useRef<HTMLDivElement | null>(null);

  const canViewValidation =
    workspaceProfile.governanceMode !== 'SOLO_DIRECT' &&
    canViewMakerCheckerValidation(currentUser);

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

  const handleChildTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (childTabs.length === 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const nextIdx = (index + 1) % childTabs.length;
      setCurrentTab(childTabs[nextIdx].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prevIdx = (index - 1 + childTabs.length) % childTabs.length;
      setCurrentTab(childTabs[prevIdx].id);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setCurrentTab(childTabs[0].id);
    } else if (e.key === 'End') {
      e.preventDefault();
      setCurrentTab(childTabs[childTabs.length - 1].id);
    }
  };

  const commitModeChange = (nextMode: TabsCapsuleMode) => {
    storageService.setItem(STORAGE_KEYS.TABS_CAPSULE_MODE, nextMode);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-tabs-capsule-mode', nextMode);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('gmao_appearance_changed', {
          detail: { tabsCapsuleMode: nextMode },
        })
      );
    }
    onChangeMode?.(nextMode);
  };

  const scrollTabs = (delta: number) => {
    tablistRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  // Fail-closed: no user or no allowed child tabs -> render nothing (except empty inline flex spacer in Header)
  if (mode !== 'inline' && (!currentUser || childTabs.length <= 1)) {
    return null;
  }

  const totalPendingValidation =
    Number(counts?.pendingSortieDemands || 0) +
    Number(counts?.pendingPreventiveValidation || 0) +
    Number(counts?.pendingCorrectiveValidation || 0);

  const renderTabButtons = () =>
    childTabs.map((child, index) => {
      const isActive =
        currentTab === child.id ||
        (child.id === 'designations' && currentTab === 'diagnostics') ||
        (child.id === 'corrective' &&
          String(currentTab || '').startsWith('corrective_') &&
          currentTab !== 'corrective_referentiel');
      const childPending = canViewValidation
        ? child.id === 'validation_center'
          ? totalPendingValidation
          : child.id === 'sortie'
          ? Number(counts?.pendingSortieDemands || 0)
          : child.id === 'preventive'
          ? Number(counts?.pendingPreventiveValidation || 0)
          : child.id === 'corrective'
          ? Number(counts?.pendingCorrectiveValidation || 0)
          : 0
        : 0;
      return (
        <button
          key={child.id}
          type="button"
          role="tab"
          id={`tab-${child.id}`}
          aria-selected={isActive}
          aria-current={isActive ? 'page' : undefined}
          tabIndex={isActive ? 0 : -1}
          onKeyDown={(e) => handleChildTabKeyDown(e, index)}
          onClick={() => setCurrentTab(child.id)}
          className={`whitespace-nowrap px-2.5 lg:px-3 xl:px-3.5 py-1 rounded-full text-[11px] lg:text-[12px] font-semibold transition-all duration-200 cursor-pointer shrink-0 inline-flex items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden ${
            isActive
              ? 'bg-[#111111] dark:bg-accent-main text-white shadow-[0_4px_14px_rgba(0,0,0,0.25)] scale-[1.02]'
              : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-950 dark:hover:text-white hover:bg-white/75 dark:hover:bg-slate-700/70'
          }`}
        >
          <span>{t(`nav.subtabs.${child.id}`, child.label)}</span>
          {childPending > 0 && (
            <span
              className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-black font-mono leading-tight"
              title={`${childPending} ${t('header.to_validate', 'À valider')}`}
            >
              {childPending}
            </span>
          )}
        </button>
      );
    });

  // 1. INLINE MODE — Integrated inside Header center (protected against flex crush)
  if (mode === 'inline') {
    return (
      <nav
        role="navigation"
        data-testid="tabs-capsule-inline"
        aria-label={t('header.subtabs_aria', 'Sous-onglets de navigation')}
        className={`flex items-center justify-center flex-1 mx-1 sm:mx-1.5 overflow-hidden gap-1 ${
          childTabs.length >= 2
            ? 'min-w-[180px] sm:min-w-[215px] xl:min-w-[240px]'
            : childTabs.length > 0
            ? 'min-w-[130px] sm:min-w-[175px]'
            : 'min-w-0'
        }`}
      >
        {childTabs.length > 0 && (
          <>
            {childTabs.length >= 3 && (
              <button
                type="button"
                onClick={() => scrollTabs(-160)}
                className="hidden sm:flex 2xl:hidden w-6 h-6 rounded-full bg-zinc-100 hover:bg-zinc-200 border border-zinc-200/80 items-center justify-center text-zinc-600 hover:text-zinc-900 shrink-0 cursor-pointer transition"
                title={t('header.scroll_tabs_left', 'Faire défiler les onglets vers la gauche')}
                aria-label={t('header.scroll_tabs_left', 'Faire défiler les onglets vers la gauche')}
              >
                <ChevronLeft size={13} />
              </button>
            )}
            <div
              ref={tablistRef}
              role="tablist"
              aria-label={activeParent.label}
              className="inline-flex items-center p-1 rounded-full bg-[#EFEFEE] border border-[#E5E5E3] shadow-[inset_0_1px_2px_rgba(0,0,0,0.06),0_2px_10px_rgba(0,0,0,0.03)] overflow-x-auto max-w-full scrollbar-none no-scrollbar flex-nowrap shrink min-w-0 gap-0.5 sm:gap-1 scroll-smooth"
            >
              {renderTabButtons()}
            </div>
            {childTabs.length >= 3 && (
              <button
                type="button"
                onClick={() => scrollTabs(160)}
                className="hidden sm:flex 2xl:hidden w-6 h-6 rounded-full bg-zinc-100 hover:bg-zinc-200 border border-zinc-200/80 items-center justify-center text-zinc-600 hover:text-zinc-900 shrink-0 cursor-pointer transition"
                title={t('header.scroll_tabs_right', 'Faire défiler les onglets vers la droite')}
                aria-label={t('header.scroll_tabs_right', 'Faire défiler les onglets vers la droite')}
              >
                <ChevronRight size={13} />
              </button>
            )}
          </>
        )}
      </nav>
    );
  }

  // 2. FLOATING MODES (`floating_top` & `floating_bottom`)
  const isStandardFixed = sidebarStyle === 'standard';
  const isFloatingBottom = mode === 'floating_bottom';
  const sidebarOffsetClass = isStandardFixed
    ? desktopSidebarCollapsed
      ? ''
      : isFloatingBottom
      ? 'lg:pl-[270px]'
      : 'lg:ml-[270px]'
    : sidebarBehavior === 'push'
    ? 'lg:pl-20'
    : 'lg:pl-16';

  const parentLabel = t(`nav.${activeParent.id}`, activeParent.label);
  const ParentIcon = activeParent.icon;

  return (
    <div
      data-testid={isFloatingBottom ? 'tabs-capsule-floating-bottom' : 'tabs-capsule-floating-top'}
      data-tabs-capsule-position={mode}
      className={
        isFloatingBottom
          ? `fixed bottom-3 sm:bottom-4 inset-x-0 z-30 pointer-events-none px-2.5 sm:px-6 flex justify-center transition-all duration-200 ${sidebarOffsetClass}`
          : `sticky ${
              isStandardFixed ? 'top-[68px]' : 'top-[62px] sm:top-[70px]'
            } z-25 pointer-events-none px-2.5 sm:px-6 pt-1 pb-1.5 flex justify-center transition-all duration-200 ${sidebarOffsetClass}`
      }
    >
      <nav
        role="navigation"
        aria-label={t('header.subtabs_aria', 'Sous-onglets de navigation')}
        className="pointer-events-auto inline-flex items-center gap-1 sm:gap-1.5 max-w-full rounded-full bg-white/95 backdrop-blur-xl border border-zinc-200/90 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.16),0_4px_12px_-2px_rgba(15,23,42,0.06)] px-1.5 sm:px-2 py-1 select-none"
      >
        {/* Module Context Pill (Desktop md+) */}
        <span
          className="hidden md:inline-flex items-center gap-1.5 pl-2 pr-2.5 py-1 rounded-full bg-zinc-100/90 border border-zinc-200/80 text-[11px] font-bold text-zinc-700 shrink-0"
          title={parentLabel}
        >
          <ParentIcon size={13} className={activeParent.color || 'text-accent-main'} aria-hidden="true" />
          <span className="max-w-[120px] truncate">{parentLabel}</span>
          {workspaceProfile.preset === 'SOLO_EXPERT' && (
            <span className="px-1 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[9px] font-extrabold tracking-tight">
              SOLO
            </span>
          )}
          {workspaceProfile.preset === 'CENTRAL_COORDINATOR' && (
            <span className="px-1 py-0.2 rounded bg-sky-100 text-sky-800 border border-sky-200 text-[9px] font-extrabold tracking-tight">
              COORD
            </span>
          )}
        </span>

        {childTabs.length >= 4 && (
          <button
            type="button"
            onClick={() => scrollTabs(-180)}
            className="flex lg:hidden w-6 h-6 rounded-full bg-zinc-100 hover:bg-zinc-200 border border-zinc-200/80 items-center justify-center text-zinc-600 hover:text-zinc-900 shrink-0 cursor-pointer transition"
            title={t('header.scroll_tabs_left', 'Faire défiler les onglets vers la gauche')}
            aria-label={t('header.scroll_tabs_left', 'Faire défiler les onglets vers la gauche')}
          >
            <ChevronLeft size={13} />
          </button>
        )}

        <div
          ref={tablistRef}
          role="tablist"
          aria-label={activeParent.label}
          className="inline-flex items-center p-0.5 rounded-full bg-[#EFEFEE] border border-[#E5E5E3] shadow-[inset_0_1px_2px_rgba(0,0,0,0.05)] overflow-x-auto max-w-full scrollbar-none no-scrollbar flex-nowrap shrink min-w-0 gap-0.5 sm:gap-1 scroll-smooth"
        >
          {renderTabButtons()}
        </div>

        {childTabs.length >= 4 && (
          <button
            type="button"
            onClick={() => scrollTabs(180)}
            className="flex lg:hidden w-6 h-6 rounded-full bg-zinc-100 hover:bg-zinc-200 border border-zinc-200/80 items-center justify-center text-zinc-600 hover:text-zinc-900 shrink-0 cursor-pointer transition"
            title={t('header.scroll_tabs_right', 'Faire défiler les onglets vers la droite')}
            aria-label={t('header.scroll_tabs_right', 'Faire défiler les onglets vers la droite')}
          >
            <ChevronRight size={13} />
          </button>
        )}

        {/* Quick Floating Dock Controls: Flip Top <-> Bottom & Re-integrate Inline */}
        <div className="flex items-center gap-0.5 pl-1 border-l border-zinc-200/80 shrink-0">
          <button
            type="button"
            data-testid="tabs-capsule-toggle-position"
            onClick={() =>
              commitModeChange(isFloatingBottom ? 'floating_top' : 'floating_bottom')
            }
            className="w-7 h-7 rounded-full bg-zinc-100/90 dark:bg-slate-800 hover:bg-accent-subtle border border-zinc-200/80 dark:border-slate-700 hover:border-accent-subtle flex items-center justify-center text-zinc-600 dark:text-slate-300 hover:text-accent-main transition cursor-pointer focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden"
            title={
              isFloatingBottom
                ? t('header.tabs_dock_top', 'Ancrer la capsule en haut (sous la barre supérieure)')
                : t('header.tabs_dock_bottom', 'Ancrer la capsule flottante en bas de l’écran')
            }
            aria-label={
              isFloatingBottom
                ? t('header.tabs_dock_top', 'Ancrer la capsule en haut')
                : t('header.tabs_dock_bottom', 'Ancrer la capsule en bas')
            }
          >
            {isFloatingBottom ? <ArrowUpToLine size={13} /> : <ArrowDownToLine size={13} />}
          </button>

          <button
            type="button"
            data-testid="tabs-capsule-pin-inline"
            onClick={() => commitModeChange('inline')}
            className="hidden sm:flex w-7 h-7 rounded-full bg-zinc-100/90 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 border border-zinc-200/80 dark:border-slate-700 flex items-center justify-center text-zinc-500 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-white transition cursor-pointer focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:outline-hidden"
            title={t('header.tabs_dock_inline', 'Réintégrer la capsule dans la barre supérieure')}
            aria-label={t('header.tabs_dock_inline', 'Réintégrer la capsule dans la barre supérieure')}
          >
            <PanelTop size={13} />
          </button>
        </div>
      </nav>
    </div>
  );
}
