import React, { useEffect } from 'react';
import {
  Boxes,
  Calculator,
  CalendarClock,
  ChevronRight,
  Cpu,
  Database,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { ActiveTab } from '../domain/navigationLogic';
import { TranslationDictionary } from '../i18n/translations';

export type BottomSheetTargetTab =
  | 'components'
  | 'spares'
  | 'preventive'
  | 'corrective_catalog'
  | 'toolbox'
  | 'profile'
  | 'backup';

interface MobileNavigationSheetProps {
  isOpen: boolean;
  activeTab: ActiveTab;
  componentsCount: number;
  sparesCount: number;
  pmPlansCount: number;
  correctiveCodesCount: number;
  techNotesCount?: number;
  t: (key: keyof TranslationDictionary) => string;
  onClose: () => void;
  onSelectCatalog: (tab: BottomSheetTargetTab) => void;
}

interface SheetNavItem {
  id: BottomSheetTargetTab;
  title: string;
  subtitle: string;
  standardBadge: string;
  count: number | string;
  Icon: React.ComponentType<{ className?: string }>;
  iconStyle: string;
}

export const MobileNavigationSheet: React.FC<MobileNavigationSheetProps> = ({
  isOpen,
  activeTab,
  componentsCount,
  sparesCount,
  pmPlansCount,
  correctiveCodesCount,
  techNotesCount = 0,
  t,
  onClose,
  onSelectCatalog,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const standardCatalogItems: SheetNavItem[] = [
    {
      id: 'components',
      title: t('catComponents'),
      subtitle: t('catComponentsSub'),
      standardBadge: 'IEC 81346',
      count: componentsCount,
      Icon: Cpu,
      iconStyle: 'bg-indigo-50 text-indigo-700',
    },
    {
      id: 'spares',
      title: t('catSpares'),
      subtitle: t('catSparesSub'),
      standardBadge: 'eCl@ss',
      count: sparesCount,
      Icon: Boxes,
      iconStyle: 'bg-emerald-50 text-[#047857]',
    },
    {
      id: 'preventive',
      title: t('catPreventive'),
      subtitle: t('catPreventiveSub'),
      standardBadge: 'EN 13306',
      count: pmPlansCount,
      Icon: CalendarClock,
      iconStyle: 'bg-amber-50 text-[#B45309]',
    },
    {
      id: 'corrective_catalog',
      title: t('catCorrective'),
      subtitle: t('catCorrectiveSub'),
      standardBadge: 'ISO 14224',
      count: correctiveCodesCount,
      Icon: Wrench,
      iconStyle: 'bg-rose-50 text-[#BE123C]',
    },
  ];

  const utilityItems: SheetNavItem[] = [
    {
      id: 'toolbox',
      title: t('catToolbox'),
      subtitle: t('catToolboxSub'),
      standardBadge: 'P/U/I/R · 3~',
      count: `${5 + techNotesCount}`,
      Icon: Calculator,
      iconStyle: 'bg-sky-50 text-[#0369A1]',
    },
    {
      id: 'profile',
      title: t('catProfile'),
      subtitle: t('catProfileSub'),
      standardBadge: 'POSTE & LAN',
      count: 'ID',
      Icon: UserCheck,
      iconStyle: 'bg-violet-50 text-violet-700',
    },
    {
      id: 'backup',
      title: t('catBackup'),
      subtitle: t('catBackupSub'),
      standardBadge: 'EXCEL · PDF · AES',
      count: 'AES-256',
      Icon: Database,
      iconStyle: 'bg-teal-50 text-teal-700',
    },
  ];

  const handleOpen = (id: BottomSheetTargetTab) => {
    onSelectCatalog(id);
    onClose();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderCard = ({
    id,
    title,
    subtitle,
    standardBadge,
    count,
    Icon,
    iconStyle,
  }: SheetNavItem) => {
    const isActive = activeTab === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => handleOpen(id)}
        aria-current={isActive ? 'page' : undefined}
        className={`w-full min-h-[60px] px-3.5 py-2.5 rounded-[22px] border text-left flex items-center justify-between gap-3 transition-all active:scale-[0.985] cursor-pointer ${
          isActive
            ? 'bg-[#E0F2FE]/80 border-[#0369A1]/35 ring-1 ring-[#0369A1]/20'
            : 'bg-[#F8FAFC] hover:bg-[#F2F4F7] border-slate-200/80'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`nav-sheet-icon w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
              isActive ? 'bg-[#0369A1] text-white' : iconStyle
            }`}
          >
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div
              className={`text-[13px] font-extrabold leading-tight truncate ${
                isActive ? 'text-[#0369A1]' : 'text-slate-900'
              }`}
            >
              {title}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
              <span className="font-mono text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-white/90 border border-slate-200 text-[#0369A1] shrink-0">
                {standardBadge}
              </span>
              <p className="text-[11px] text-slate-600 truncate">{subtitle}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`font-mono text-[11px] font-extrabold px-2.5 py-1 rounded-full tabular-nums ${
              isActive
                ? 'bg-[#0369A1] text-white'
                : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            {count}
          </span>
          <ChevronRight
            className={`w-4 h-4 ${isActive ? 'text-[#0369A1]' : 'text-slate-400'}`}
          />
        </div>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="catalog-bottom-sheet-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="oneui-sheet-up w-full max-w-[430px] rounded-t-[28px] bg-white shadow-2xl border-t border-slate-900/[0.08] max-h-[86dvh] flex flex-col overflow-hidden">
        {/* Grab Handle + Header */}
        <div className="px-4 pt-3 pb-3 border-b border-slate-100 shrink-0">
          <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-3" />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2
                id="catalog-bottom-sheet-title"
                className="text-base font-extrabold text-slate-900 leading-tight"
              >
                {t('sheetCatalogTitle')}
              </h2>
              <p className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                {t('sheetCatalogSubtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('commonClose')}
              className="min-h-[44px] min-w-[44px] rounded-full bg-[#F2F4F7] hover:bg-slate-200/80 text-slate-700 inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Grouped Samsung One UI 8 Sections */}
        <div className="overflow-y-auto px-4 py-3.5 space-y-3.5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)]">
          <div className="space-y-2">
            <div className="px-1 text-[10.5px] font-mono uppercase tracking-wider font-extrabold text-slate-500">
              {t('sheetSectionCatalogs')}
            </div>
            {standardCatalogItems.map(renderCard)}
          </div>

          <div className="space-y-2 pt-1 border-t border-slate-100">
            <div className="px-1 text-[10.5px] font-mono uppercase tracking-wider font-extrabold text-slate-500">
              {t('sheetSectionUtilities')}
            </div>
            {utilityItems.map(renderCard)}
          </div>
        </div>
      </div>
    </div>
  );
};
