import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  CalendarPlus,
  Cpu,
  Gauge,
  PackagePlus,
  Plus,
  Settings2,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  getQuickActionsByTier,
  QuickActionDefinition,
  QuickActionId,
} from '../domain/quickActionLogic';
import { TranslationDictionary } from '../i18n/translations';

interface QuickActionFabMenuProps {
  isOpen: boolean;
  isVisible: boolean;
  activeMachineCode?: string | null;
  t: (key: keyof TranslationDictionary) => string;
  onToggle: () => void;
  onClose: () => void;
  onSelectAction: (actionId: QuickActionId) => void;
}

const ACTION_ICONS: Record<
  QuickActionId,
  React.ComponentType<{ className?: string }>
> = {
  new_corrective: Wrench,
  new_preventive: ShieldCheck,
  new_note: BookOpen,
  schedule_pm: CalendarPlus,
  mount_component: Cpu,
  create_spare: PackagePlus,
  create_machine: Settings2,
  update_meter: Gauge,
};

function getActionText(
  actionId: QuickActionId,
  t: (key: keyof TranslationDictionary) => string
): { title: string; subtitle?: string } {
  switch (actionId) {
    case 'new_corrective':
      return { title: t('qaCorrective'), subtitle: t('qaCorrectiveSub') };
    case 'new_preventive':
      return { title: t('qaPreventive'), subtitle: t('qaPreventiveSub') };
    case 'new_note':
      return { title: t('qaNote'), subtitle: t('qaNoteSub') };
    case 'schedule_pm':
      return { title: t('qaSchedulePm'), subtitle: t('qaSchedulePmSub') };
    case 'mount_component':
      return { title: t('qaComponent'), subtitle: t('qaComponentSub') };
    case 'create_spare':
      return { title: t('qaSparePart'), subtitle: t('qaSparePartSub') };
    case 'create_machine':
      return { title: t('qaMachine') };
    case 'update_meter':
      return { title: t('qaMeter') };
  }
}

export const QuickActionFabMenu: React.FC<QuickActionFabMenuProps> = ({
  isOpen,
  isVisible,
  activeMachineCode,
  t,
  onToggle,
  onClose,
  onSelectAction,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isVisible) return null;

  const primaryActions = getQuickActionsByTier('primary');
  const catalogActions = getQuickActionsByTier('catalog');
  const utilityActions = getQuickActionsByTier('utility');

  const triggerAction = (actionId: QuickActionId) => {
    onClose();
    onSelectAction(actionId);
  };

  const renderTile = (
    def: QuickActionDefinition,
    variant: 'primary' | 'catalog' | 'utility'
  ) => {
    const Icon = ACTION_ICONS[def.id];
    const { title, subtitle } = getActionText(def.id, t);

    if (variant === 'utility') {
      return (
        <button
          key={def.id}
          type="button"
          onClick={() => triggerAction(def.id)}
          className={`min-h-[48px] px-3 py-2 rounded-[16px] border text-left flex items-center gap-2.5 transition-all active:scale-[0.97] cursor-pointer ${def.tone.cardClass}`}
        >
          <span
            className={`w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0 ${def.tone.iconBadgeClass}`}
          >
            <Icon className="w-4 h-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-extrabold leading-tight truncate">
              {title}
            </span>
            <span className="block font-mono text-[9.5px] font-bold opacity-70 truncate mt-0.5">
              {def.codeBadge}
            </span>
          </span>
        </button>
      );
    }

    const isPrimary = variant === 'primary';

    return (
      <button
        key={def.id}
        type="button"
        onClick={() => triggerAction(def.id)}
        className={`${
          isPrimary ? 'min-h-[82px] p-3.5 rounded-[20px]' : 'min-h-[72px] p-3 rounded-[18px]'
        } border text-left flex flex-col justify-between gap-2 transition-all active:scale-[0.97] cursor-pointer ${
          def.tone.cardClass
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span
            className={`${
              isPrimary ? 'w-9 h-9 rounded-[12px]' : 'w-8 h-8 rounded-[10px]'
            } inline-flex items-center justify-center shrink-0 ${def.tone.iconBadgeClass}`}
          >
            <Icon className={isPrimary ? 'w-4.5 h-4.5' : 'w-4 h-4'} />
          </span>
          <span
            className={`font-mono text-[9px] font-extrabold px-1.5 py-0.5 rounded-md border shrink-0 ${def.tone.tagClass}`}
          >
            {def.codeBadge}
          </span>
        </div>

        <div className="min-w-0">
          <div
            className={`${
              isPrimary ? 'text-[13px]' : 'text-[12px]'
            } font-extrabold leading-tight truncate`}
          >
            {title}
          </div>
          {subtitle && (
            <div className="text-[10.5px] text-slate-600 leading-snug truncate mt-0.5">
              {subtitle}
            </div>
          )}
        </div>
      </button>
    );
  };

  return (
    <>
      {/* Translucent Backdrop Scrim when Quick Actions Floating Card is open */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="quick-action-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-[2px] no-print"
          />
        )}
      </AnimatePresence>

      {/* Floating Quick Action Command Card — Strictly locked inside 430px phone shell */}
      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-x-0 bottom-0 z-40 pointer-events-none no-print">
            <div className="w-full max-w-[430px] mx-auto relative">
              <motion.div
                key="quick-action-card"
                role="dialog"
                aria-modal="false"
                aria-label={t('qaTitle')}
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 14, scale: 0.96 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-auto mx-3 mb-[144px] rounded-[28px] bg-white/95 backdrop-blur-2xl backdrop-saturate-180 border border-white/95 ring-1 ring-slate-900/[0.08] shadow-[0_24px_48px_-12px_rgba(15,23,42,0.28)] p-4 space-y-3"
              >
                {/* Header */}
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div className="min-w-0">
                    <h2 className="text-[14px] font-extrabold text-slate-900 leading-tight truncate">
                      {t('qaTitle')}
                    </h2>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {t('qaSubtitle')}
                    </p>
                  </div>
                  {activeMachineCode && (
                    <span className="font-mono text-[10.5px] font-extrabold px-2.5 py-1 rounded-full bg-[#0F172A] text-white shrink-0">
                      {activeMachineCode}
                    </span>
                  )}
                </div>

                {/* Tier 1: Primary Field Reports (Corrective vs Preventive) */}
                <div className="grid grid-cols-2 gap-2.5">
                  {primaryActions.map((def) => renderTile(def, 'primary'))}
                </div>

                {/* Tier 2: Technical Actions (Note, Plan PM, Component BOM, Spare Part SKU) */}
                <div className="grid grid-cols-2 gap-2.5">
                  {catalogActions.map((def) => renderTile(def, 'catalog'))}
                </div>

                {/* Tier 3: Fleet & Meter Utilities */}
                <div className="pt-2.5 border-t border-slate-200/75 grid grid-cols-2 gap-2.5">
                  {utilityActions.map((def) => renderTile(def, 'utility'))}
                </div>
              </motion.div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Circular Floating Action Button (+ rotates 45° to × when open) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 pointer-events-none no-print">
        <div className="w-full max-w-[430px] mx-auto relative h-0">
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={onToggle}
            aria-label={isOpen ? t('commonClose') : t('fabNewReport')}
            aria-expanded={isOpen}
            title={isOpen ? t('commonClose') : t('fabNewReport')}
            className={`pointer-events-auto absolute bottom-[76px] right-3.5 w-[56px] h-[56px] rounded-full text-white ring-2 ring-white/95 inline-flex items-center justify-center cursor-pointer transition-colors duration-200 ${
              isOpen
                ? 'bg-[#0F172A] hover:bg-slate-800 shadow-[0_14px_30px_-4px_rgba(15,23,42,0.5)]'
                : 'bg-[#0369A1] hover:bg-[#0284C7] shadow-[0_12px_28px_-4px_rgba(3,105,161,0.55),0_4px_12px_-2px_rgba(15,23,42,0.22)]'
            }`}
          >
            <motion.span
              animate={{ rotate: isOpen ? 45 : 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="inline-flex items-center justify-center"
            >
              <Plus className="w-7 h-7 stroke-[2.5]" />
            </motion.span>
          </motion.button>
        </div>
      </div>
    </>
  );
};
