import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  Moon,
  Sun,
  WifiOff,
} from 'lucide-react';
import { StorageBackendType } from '../storage/db';
import { ThemeMode } from '../hooks/useThemeMode';
import { ActiveTab } from '../domain/navigationLogic';
import { AppLanguage, TranslationDictionary } from '../i18n/translations';

export type { ActiveTab };

interface AppHeaderProps {
  activeTab: ActiveTab;
  isOnline: boolean;
  storageBackend: StorageBackendType;
  theme: ThemeMode;
  language: AppLanguage;
  unreadNotificationsCount: number;
  isNotificationsOpen: boolean;
  t: (key: keyof TranslationDictionary) => string;
  onToggleTheme: () => void;
  onToggleLanguage: () => void;
  onOpenNotifications: () => void;
  onSelectTab: (tab: ActiveTab) => void;
  onReturnToNexus?: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  activeTab,
  isOnline,
  storageBackend,
  theme,
  language,
  unreadNotificationsCount,
  isNotificationsOpen,
  t,
  onToggleTheme,
  onToggleLanguage,
  onOpenNotifications,
  onSelectTab,
  onReturnToNexus,
}) => {
  const isStatsActive = activeTab === 'stats';
  const badgeText =
    unreadNotificationsCount > 9 ? '9+' : String(unreadNotificationsCount);

  return (
    <>
      <header className="sticky top-0 z-30 pt-[calc(env(safe-area-inset-top,0px)+6px)] pb-1.5 px-2.5 pointer-events-none no-print">
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="oneui-top-nav-capsule pointer-events-auto w-full max-w-[430px] mx-auto h-[50px] px-2.5 rounded-full bg-white/78 backdrop-blur-2xl backdrop-saturate-180 border border-white/95 ring-1 ring-slate-900/[0.08] shadow-[0_14px_34px_-8px_rgba(15,23,42,0.20),0_4px_12px_-4px_rgba(15,23,42,0.09),inset_0_1px_1px_rgba(255,255,255,0.98)] flex items-center justify-between gap-2 will-change-transform"
        >
          {/* Left: Brand Identity (always LTR anchor) */}
          <div className="flex items-center gap-1.5 shrink-0">
            {onReturnToNexus && (
              <button
                type="button"
                onClick={onReturnToNexus}
                data-testid="btn-return-nexus"
                title="Retourner vers Nexus GMAO (Solo Expert)"
                aria-label="Retourner vers Nexus GMAO"
                className="min-h-[32px] px-2 rounded-full bg-[#0369A1]/10 hover:bg-[#0369A1]/20 border border-[#0369A1]/25 text-[#0369A1] text-[10px] font-extrabold inline-flex items-center gap-1 transition-all active:scale-[0.94] cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Nexus</span>
              </button>
            )}
            <a
              href="#dashboard"
              onClick={(e) => {
                e.preventDefault();
                onSelectTab('dashboard');
              }}
              className="flex items-center gap-1.5 pl-0.5 text-[13px] font-extrabold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
            >
              <img
                src={`${import.meta.env.BASE_URL}pwa-192x192.png`}
                alt=""
                className="w-[24px] h-[24px] rounded-full shadow-2xs shrink-0"
              />
              <span>Field Ledger</span>
            </a>
          </div>

          {/* Right: Isolated Top Controls (Bell · Stats · FR/AR · Theme) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label={t('topNotificationsTitle')}
              title={t('topNotificationsTitle')}
              aria-expanded={isNotificationsOpen}
              className={`relative min-h-[34px] min-w-[34px] sm:min-h-[36px] sm:min-w-[36px] rounded-full inline-flex items-center justify-center transition-all active:scale-[0.94] cursor-pointer ${
                isNotificationsOpen
                  ? 'bg-[#0369A1] text-white shadow-[0_4px_12px_-2px_rgba(3,105,161,0.45)]'
                  : 'bg-white/85 border border-slate-900/10 text-slate-700 hover:text-[#0369A1]'
              }`}
            >
              <Bell className="w-[15px] h-[15px]" />
              {unreadNotificationsCount > 0 && (
                <span
                  aria-label={`${unreadNotificationsCount} notifications non lues`}
                  className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#BE123C] text-white font-mono text-[9px] font-extrabold leading-none flex items-center justify-center ring-2 ring-white/95 tabular-nums"
                >
                  {badgeText}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('stats')}
              aria-label={t('topStatsTitle')}
              title={t('topStatsTitle')}
              aria-current={isStatsActive ? 'page' : undefined}
              className={`min-h-[34px] min-w-[34px] sm:min-h-[36px] sm:min-w-[36px] rounded-full inline-flex items-center justify-center transition-all active:scale-[0.94] cursor-pointer ${
                isStatsActive
                  ? 'bg-[#0369A1] text-white shadow-[0_4px_12px_-2px_rgba(3,105,161,0.45)]'
                  : 'bg-white/85 border border-slate-900/10 text-slate-700 hover:text-[#0369A1]'
              }`}
            >
              <BarChart3 className="w-[15px] h-[15px]" />
            </button>

            <button
              type="button"
              onClick={onToggleLanguage}
              aria-label={
                language === 'fr'
                  ? 'Traduire les textes en Arabe'
                  : 'Revenir au Français'
              }
              title={
                language === 'fr'
                  ? 'Langue : Français (Cliquer pour Arabe — mise en page fixe)'
                  : 'اللغة : العربية (العودة للفرنسية)'
              }
              className={`min-h-[32px] min-w-[32px] sm:min-h-[34px] sm:min-w-[34px] px-1.5 rounded-full font-mono text-[10px] font-extrabold inline-flex items-center justify-center transition-all active:scale-[0.94] cursor-pointer ${
                language === 'ar'
                  ? 'bg-emerald-50 border border-emerald-300 text-[#047857]'
                  : 'bg-white/85 border border-slate-900/10 text-[#0369A1]'
              }`}
            >
              {language === 'fr' ? 'FR' : 'AR'}
            </button>

            <motion.button
              type="button"
              onClick={onToggleTheme}
              whileTap={{ scale: 0.92 }}
              aria-label={
                theme === 'dark' ? 'Activer le mode clair' : 'Activer le mode sombre'
              }
              title={theme === 'dark' ? 'Mode Clair' : 'Mode Sombre'}
              className="min-h-[32px] min-w-[32px] sm:min-h-[36px] sm:min-w-[36px] rounded-full bg-white/85 border border-slate-900/10 text-slate-700 inline-flex items-center justify-center cursor-pointer overflow-hidden"
            >
              <AnimatePresence mode="wait" initial={false}>
                {theme === 'dark' ? (
                  <motion.span
                    key="sun"
                    initial={{ opacity: 0, rotate: -65, scale: 0.65 }}
                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                    exit={{ opacity: 0, rotate: 65, scale: 0.65 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="inline-flex items-center justify-center text-amber-400"
                  >
                    <Sun className="w-[16px] h-[16px]" />
                  </motion.span>
                ) : (
                  <motion.span
                    key="moon"
                    initial={{ opacity: 0, rotate: 65, scale: 0.65 }}
                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                    exit={{ opacity: 0, rotate: -65, scale: 0.65 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="inline-flex items-center justify-center text-[#0369A1]"
                  >
                    <Moon className="w-[16px] h-[16px]" />
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>
          </div>
        </motion.div>
      </header>

      {!isOnline && (
        <div className="max-w-[430px] mx-auto px-3 mb-1 no-print">
          <div className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-semibold text-[#B45309] flex items-center justify-center gap-1.5">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Hors-Ligne · {storageBackend}</span>
          </div>
        </div>
      )}
    </>
  );
};
