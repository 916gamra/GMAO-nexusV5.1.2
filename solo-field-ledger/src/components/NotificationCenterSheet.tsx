import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  BellRing,
  Boxes,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  Info,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AppNotificationItem,
  filterNotificationsByTab,
  NotificationActionTarget,
  NotificationFilterTab,
} from '../domain/notificationEngine';
import { TranslationDictionary } from '../i18n/translations';
import {
  dispatchSystemNotification,
  getNotificationStatus,
  requestGmaoNotificationPermission,
} from '../utils/nativeNotifications';
import { triggerHaptic } from '../utils/nativeHardware';

interface NotificationCenterSheetProps {
  isOpen: boolean;
  items: ReadonlyArray<AppNotificationItem>;
  readIds: ReadonlySet<string>;
  dismissedIds: ReadonlySet<string>;
  unreadCount: number;
  t: (key: keyof TranslationDictionary) => string;
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDismissItem: (id: string) => void;
  onTriggerAction: (item: AppNotificationItem, action: NotificationActionTarget) => void;
}

const FILTER_TABS: Array<{ id: NotificationFilterTab; label: string }> = [
  { id: 'ALL', label: 'Toutes' },
  { id: 'CRITICAL', label: 'Urgentes' },
  { id: 'OPERATIONS', label: 'PM & Stock' },
  { id: 'SYSTEM', label: 'Système' },
];

function getItemVisualMeta(item: AppNotificationItem): {
  Icon: React.ComponentType<{ className?: string }>;
  iconBoxClass: string;
  badgeClass: string;
  accentDotClass: string;
} {
  if (item.category === 'pm') {
    return item.severity === 'critical'
      ? {
          Icon: CalendarClock,
          iconBoxClass: 'bg-rose-50 text-[#BE123C] border border-rose-200/80',
          badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200',
          accentDotClass: 'bg-[#BE123C]',
        }
      : {
          Icon: CalendarClock,
          iconBoxClass: 'bg-amber-50 text-[#B45309] border border-amber-200/80',
          badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200',
          accentDotClass: 'bg-[#B45309]',
        };
  }
  if (item.category === 'stock') {
    return item.severity === 'critical'
      ? {
          Icon: Boxes,
          iconBoxClass: 'bg-rose-50 text-[#BE123C] border border-rose-200/80',
          badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200',
          accentDotClass: 'bg-[#BE123C]',
        }
      : {
          Icon: Boxes,
          iconBoxClass: 'bg-amber-50 text-[#B45309] border border-amber-200/80',
          badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200',
          accentDotClass: 'bg-[#B45309]',
        };
  }
  if (item.category === 'hold') {
    return {
      Icon: Clock,
      iconBoxClass: 'bg-indigo-50 text-indigo-700 border border-indigo-200/80',
      badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      accentDotClass: 'bg-[#4338CA]',
    };
  }
  if (item.category === 'intelligence') {
    return {
      Icon: Activity,
      iconBoxClass: 'bg-sky-50 text-[#0369A1] border border-sky-200/80',
      badgeClass: 'bg-sky-50 text-[#0369A1] border-sky-200',
      accentDotClass: 'bg-[#0369A1]',
    };
  }
  // system
  if (item.action?.kind === 'apply_pwa_update') {
    return {
      Icon: RefreshCw,
      iconBoxClass: 'bg-sky-50 text-[#0369A1] border border-sky-200/80',
      badgeClass: 'bg-sky-50 text-[#0369A1] border-sky-200',
      accentDotClass: 'bg-[#0369A1]',
    };
  }
  if (item.severity === 'success') {
    return {
      Icon: CheckCircle2,
      iconBoxClass: 'bg-emerald-50 text-[#047857] border border-emerald-200/80',
      badgeClass: 'bg-emerald-50 text-[#047857] border-emerald-200',
      accentDotClass: 'bg-[#047857]',
    };
  }
  if (item.severity === 'warning') {
    return {
      Icon: AlertTriangle,
      iconBoxClass: 'bg-amber-50 text-[#B45309] border border-amber-200/80',
      badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200',
      accentDotClass: 'bg-[#B45309]',
    };
  }
  return {
    Icon: item.action?.kind === 'request_persist' ? ShieldCheck : Info,
    iconBoxClass: 'bg-slate-100 text-slate-700 border border-slate-200/80',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    accentDotClass: 'bg-[#0369A1]',
  };
}

export const NotificationCenterSheet: React.FC<NotificationCenterSheetProps> = ({
  isOpen,
  items,
  readIds,
  dismissedIds,
  unreadCount,
  t,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onDismissItem,
  onTriggerAction,
}) => {
  const [activeFilter, setActiveFilter] = useState<NotificationFilterTab>('ALL');
  const [osFeedback, setOsFeedback] = useState<string | null>(null);
  const [isSendingOs, setIsSendingOs] = useState(false);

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

  const tabCounts = useMemo(() => {
    const counts: Record<NotificationFilterTab, number> = {
      ALL: 0,
      CRITICAL: 0,
      OPERATIONS: 0,
      SYSTEM: 0,
    };
    for (const tab of FILTER_TABS) {
      counts[tab.id] = filterNotificationsByTab(items, tab.id, dismissedIds).length;
    }
    return counts;
  }, [dismissedIds, items]);

  const visibleItems = useMemo(
    () => filterNotificationsByTab(items, activeFilter, dismissedIds),
    [activeFilter, dismissedIds, items]
  );

  if (!isOpen) return null;

  const handleDispatchDigest = async () => {
    setIsSendingOs(true);
    setOsFeedback(null);
    triggerHaptic('light');

    const status = getNotificationStatus();
    if (!status.supported) {
      setOsFeedback('Notifications système non supportées sur ce navigateur.');
      setIsSendingOs(false);
      return;
    }

    let perm = status.permission;
    if (perm === 'default') {
      perm = await requestGmaoNotificationPermission();
    }

    if (perm !== 'granted') {
      setOsFeedback('Autorisation refusée — vérifiez les paramètres du navigateur.');
      setIsSendingOs(false);
      return;
    }

    const criticalCount = filterNotificationsByTab(
      items,
      'CRITICAL',
      dismissedIds
    ).length;
    const topAlert = visibleItems[0];
    const body = topAlert
      ? `${criticalCount} urgente(s) · ${topAlert.title} — ${topAlert.metaCode}`
      : 'Parc opérationnel : aucune alerte critique en attente.';

    const res = await dispatchSystemNotification({
      title: `GMAO Ledger (${unreadCount} non lue${unreadCount > 1 ? 's' : ''})`,
      body,
      tag: 'gmao-inbox-digest',
      url: '/?tab=preventive',
    });

    if (res.ok) {
      triggerHaptic('success');
      setOsFeedback('Résumé envoyé en notification système ✓');
    } else {
      setOsFeedback(res.reason || 'Impossible d’envoyer la notification.');
    }
    setIsSendingOs(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-sheet-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="oneui-sheet-up w-full max-w-[430px] rounded-t-[28px] bg-white shadow-2xl border-t border-slate-900/[0.08] max-h-[86dvh] flex flex-col overflow-hidden">
        {/* Grab Handle + Header */}
        <div className="px-4 pt-3 pb-3 border-b border-slate-100 shrink-0">
          <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="nav-sheet-icon w-9 h-9 rounded-2xl bg-sky-50 text-[#0369A1] flex items-center justify-center shrink-0">
                <Bell className="w-[18px] h-[18px]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2
                    id="notifications-sheet-title"
                    className="text-[14.5px] font-extrabold text-slate-900 leading-tight whitespace-nowrap"
                  >
                    {t('notifSheetTitle')}
                  </h2>
                  {unreadCount > 0 && (
                    <span className="font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-[#BE123C] text-white tabular-nums shrink-0">
                      {unreadCount}
                    </span>
                  )}
                </div>
                <p className="text-[10.5px] font-mono text-slate-500 mt-0.5 truncate">
                  {t('notifSheetSubtitle')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onMarkAllRead();
                  }}
                  className="min-h-[34px] px-2.5 rounded-full bg-sky-50 border border-sky-200 text-[#0369A1] text-[10.5px] font-bold inline-flex items-center gap-1 active:scale-[0.96] cursor-pointer whitespace-nowrap"
                >
                  <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('notifMarkAllRead')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={t('commonClose')}
                className="min-h-[36px] min-w-[36px] rounded-full bg-[#F2F4F7] hover:bg-slate-200/80 text-slate-700 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="mt-2.5 flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            {FILTER_TABS.map((tab) => {
              const isSelected = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id)}
                  className={`min-h-[32px] px-2.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#0F172A] text-white'
                      : 'bg-[#F2F4F7] border border-slate-200/80 text-slate-700'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono text-[9.5px] px-1.5 py-0.2 rounded-full tabular-nums ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-white text-slate-600'
                    }`}
                  >
                    {tabCounts[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Notifications List */}
        <div className="overflow-y-auto flex-1 px-4 py-3 space-y-2.5">
          {visibleItems.length === 0 ? (
            <div className="rounded-[22px] bg-[#F8FAFC] border border-slate-200/80 p-7 text-center">
              <CheckCircle2 className="w-8 h-8 text-[#047857] mx-auto mb-2" />
              <p className="text-xs font-bold text-slate-800">{t('notifEmpty')}</p>
            </div>
          ) : (
            visibleItems.map((item) => {
              const isUnread = !readIds.has(item.id);
              const visual = getItemVisualMeta(item);
              const Icon = visual.Icon;

              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (isUnread) onMarkRead(item.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (isUnread) onMarkRead(item.id);
                    }
                  }}
                  className={`rounded-[22px] border p-3 transition-all ${
                    isUnread
                      ? 'bg-[#F8FAFC] border-slate-300/90 shadow-2xs'
                      : 'bg-white border-slate-200/75 opacity-85'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`nav-sheet-icon w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 relative ${visual.iconBoxClass}`}
                    >
                      <Icon className="w-[18px] h-[18px]" />
                      {isUnread && (
                        <span
                          aria-label="Non lu"
                          className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white ${visual.accentDotClass}`}
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`font-mono text-[9.5px] font-extrabold px-1.5 py-0.5 rounded border ${visual.badgeClass}`}
                            >
                              {item.metaCode}
                            </span>
                            {isUnread && (
                              <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[#0369A1]">
                                Nouveau
                              </span>
                            )}
                          </div>
                          <h3 className="text-[13px] font-extrabold text-slate-900 leading-snug mt-1">
                            {item.title}
                          </h3>
                        </div>

                        {item.dismissible && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerHaptic('light');
                              onDismissItem(item.id);
                            }}
                            aria-label="Masquer cette notification"
                            className="min-h-[30px] min-w-[30px] rounded-full text-slate-400 hover:text-slate-700 inline-flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <p className="text-[11.5px] text-slate-600 leading-relaxed mt-1">
                        {item.body}
                      </p>

                      {item.action && item.actionLabel && (
                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerHaptic('light');
                              onMarkRead(item.id);
                              onTriggerAction(item, item.action!);
                            }}
                            className="min-h-[34px] px-3 rounded-full bg-[#0369A1] text-white text-[11px] font-bold inline-flex items-center gap-1 active:scale-[0.97] cursor-pointer"
                          >
                            <span>{item.actionLabel}</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer: OS Push Digest Trigger */}
        <div className="px-4 pt-2.5 pb-[calc(env(safe-area-inset-bottom,0px)+16px)] border-t border-slate-100 shrink-0 space-y-1.5">
          <button
            type="button"
            disabled={isSendingOs}
            onClick={handleDispatchDigest}
            className="w-full min-h-[42px] px-4 rounded-2xl bg-[#F2F4F7] border border-slate-200/80 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-2 active:scale-[0.985] cursor-pointer disabled:opacity-60"
          >
            <BellRing className="w-4 h-4 text-[#0369A1]" />
            <span>{t('notifSendOsDigest')}</span>
          </button>
          {osFeedback && (
            <p className="text-[11px] font-mono text-center text-[#0369A1]">
              {osFeedback}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
