import React from 'react';
import {
  Archive,
  CalendarClock,
  Compass,
  LayoutGrid,
  Settings,
} from 'lucide-react';
import {
  ActiveTab,
  BottomNavSlot,
  getActiveBottomNavSlot,
} from '../domain/navigationLogic';
import { TranslationDictionary } from '../i18n/translations';

interface MobileBottomNavProps {
  activeTab: ActiveTab;
  isCatalogSheetOpen: boolean;
  overduePmCount?: number;
  t: (key: keyof TranslationDictionary) => string;
  onSelectDashboard: () => void;
  onSelectPreventive: () => void;
  onSelectJournal: () => void;
  onSelectMachines: () => void;
  onOpenCatalogSheet: () => void;
}

const ACTIVE_PILL_CLASSES =
  'oneui-nav-pill-active bg-[#E0F2FE]/95 text-[#0369A1] ring-1 ring-[#0284C7]/20 shadow-[0_4px_12px_-2px_rgba(3,105,161,0.18),inset_0_1px_0_rgba(255,255,255,0.95)]';
const INACTIVE_PILL_CLASSES =
  'oneui-nav-pill-inactive text-slate-600 hover:bg-slate-900/[0.03] hover:text-slate-900';

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  isCatalogSheetOpen,
  overduePmCount = 0,
  t,
  onSelectDashboard,
  onSelectPreventive,
  onSelectJournal,
  onSelectMachines,
  onOpenCatalogSheet,
}) => {
  const activeSlot = getActiveBottomNavSlot(activeTab);
  const isSystemTopPage = activeTab === 'stats';

  const items: Array<{
    slot: BottomNavSlot;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    onClick: () => void;
    badgeCount?: number;
  }> = [
    {
      slot: 'dashboard',
      label: t('navTerrain'),
      Icon: Compass,
      onClick: onSelectDashboard,
    },
    {
      slot: 'preventive',
      label: t('navPreventive'),
      Icon: CalendarClock,
      onClick: onSelectPreventive,
      badgeCount: overduePmCount,
    },
    {
      slot: 'journal',
      label: t('navArchives'),
      Icon: Archive,
      onClick: onSelectJournal,
    },
    {
      slot: 'machines',
      label: t('navMachines'),
      Icon: Settings,
      onClick: onSelectMachines,
    },
    {
      slot: 'catalogs',
      label: t('navCatalogs'),
      Icon: LayoutGrid,
      onClick: onOpenCatalogSheet,
    },
  ];

  return (
    <nav
      aria-label="Navigation principale"
      className="fixed bottom-0 left-0 right-0 z-30 px-2.5 pb-[calc(env(safe-area-inset-bottom,0px)+8px)] pt-0.5 pointer-events-none no-print"
    >
      <div className="oneui-bottom-nav-capsule pointer-events-auto w-full max-w-[430px] mx-auto h-[56px] p-1 grid grid-cols-5 gap-1 items-center rounded-full bg-white/78 backdrop-blur-2xl backdrop-saturate-180 border border-white/95 ring-1 ring-slate-900/[0.08] shadow-[0_16px_38px_-8px_rgba(15,23,42,0.22),0_4px_14px_-4px_rgba(15,23,42,0.10),inset_0_1px_1px_rgba(255,255,255,0.98)] will-change-transform">
        {items.map(({ slot, label, Icon, onClick, badgeCount }) => {
          const isActive =
            slot === 'catalogs'
              ? isCatalogSheetOpen || activeSlot === 'catalogs'
              : !isCatalogSheetOpen && !isSystemTopPage && activeSlot === slot;

          return (
            <button
              key={slot}
              type="button"
              onClick={onClick}
              aria-current={isActive ? 'page' : undefined}
              aria-expanded={slot === 'catalogs' ? isCatalogSheetOpen : undefined}
              aria-haspopup={slot === 'catalogs' ? 'dialog' : undefined}
              className={`relative h-full min-h-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.95] cursor-pointer ${
                isActive ? ACTIVE_PILL_CLASSES : INACTIVE_PILL_CLASSES
              }`}
            >
              <div className="relative">
                <Icon className="w-[18px] h-[18px]" />
                {typeof badgeCount === 'number' && badgeCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#BE123C] text-white font-mono text-[9px] font-extrabold inline-flex items-center justify-center tabular-nums shadow-xs">
                    {badgeCount > 9 ? '9+' : badgeCount}
                  </span>
                )}
              </div>
              <span
                className={`text-[10px] leading-none tracking-tight truncate max-w-full px-0.5 ${
                  isActive ? 'font-extrabold' : 'font-semibold'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
