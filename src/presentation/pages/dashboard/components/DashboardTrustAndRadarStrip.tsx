import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import SortieEntreeIcon from '../../../components/common/SortieEntreeIcon';
import type { serverSyncService } from '../../../../services/serverSyncService';
import type {
  buildAdminValidationRadar,
  selectValidationCenterQueues,
} from '../../../../core/security/validationReconciliation';
import type { DashboardWorkspaceProjection } from '../../../../core/domain/DashboardEngine';

export interface DashboardTrustAndRadarStripProps {
  t: (key: string) => string;
  workspaceProjection?: DashboardWorkspaceProjection;
  syncTrust: ReturnType<typeof serverSyncService.getOperationalSyncStatus>;
  isSyncBusy: boolean;
  canSyncLan: boolean;
  canAccessSettingsTab: boolean;
  canAccessValidationCenterTab: boolean;
  canAccessCorrectiveBtTab: boolean;
  canAccessPreventiveTab: boolean;
  canAccessSortieTab: boolean;
  referentialAudit: any;
  validationQueues: ReturnType<typeof selectValidationCenterQueues>;
  validationRadar: ReturnType<typeof buildAdminValidationRadar>;
  isRadarExpanded: boolean;
  onToggleRadar: () => void;
  onOpenConflictModal: () => void;
  onQuickLanMerge: () => void;
  onNavigateToSettings?: (section?: string) => void;
  onNavigateToValidationCenter?: () => void;
  onNavigateToCorrective?: (tab?: string) => void;
  onNavigateToPreventive?: () => void;
  onNavigateToSortie?: () => void;
}

export function DashboardTrustAndRadarStrip({
  t,
  workspaceProjection,
  syncTrust,
  isSyncBusy,
  canSyncLan,
  canAccessSettingsTab,
  canAccessValidationCenterTab,
  canAccessCorrectiveBtTab,
  canAccessPreventiveTab,
  canAccessSortieTab,
  referentialAudit,
  validationQueues,
  validationRadar,
  isRadarExpanded,
  onToggleRadar,
  onOpenConflictModal,
  onQuickLanMerge,
  onNavigateToSettings,
  onNavigateToValidationCenter,
  onNavigateToCorrective,
  onNavigateToPreventive,
  onNavigateToSortie,
}: DashboardTrustAndRadarStripProps) {
  const showFullGovernance = workspaceProjection
    ? workspaceProjection.showFullValidationGovernance
    : true;
  const showSoloReconciliation = Boolean(workspaceProjection?.showSoloReconciliationBanner);
  const hasReferentialGap = Boolean(
    referentialAudit?.summary && !referentialAudit.summary.isFullyAligned
  );
  const hasActiveLanEvent = Boolean(
    syncTrust.hasUnresolvedConflict ||
      syncTrust.lastSyncStatus === 'ERROR' ||
      syncTrust.lastSyncAt
  );

  // In SOLO_EXPERT (SOLO_DIRECT), stay completely calm and unobtrusive unless there is an actual
  // residual reconciliation queue, referential integrity gap, or active LAN sync event/conflict.
  if (!showFullGovernance) {
    if (!showSoloReconciliation && !hasReferentialGap && !hasActiveLanEvent) {
      return null;
    }

    return (
      <div
        data-testid="solo-operational-trust-strip"
        className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
      >
        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
          {showSoloReconciliation && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-300 font-bold text-[11px] inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>
                  {t('dashboard.solo.reconciliationLabel')} ({validationQueues.totalPending})
                </span>
              </span>
              <span className="text-[11px] text-slate-500">
                {t('dashboard.solo.reconciliationHint')}
              </span>
            </div>
          )}

          {hasReferentialGap &&
            (canAccessSettingsTab && onNavigateToSettings ? (
              <button
                type="button"
                onClick={() => onNavigateToSettings('matching')}
                className="px-2.5 py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-mono text-[10.5px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                title={t('dashboard.radar.referentialTooltip')}
              >
                <ShieldAlert className="w-3 h-3 text-amber-600" />
                <span>
                  {t('dashboard.trust.referentialGaps')} (
                  {referentialAudit.summary.totalOrphanErrors || 0}) · {t('dashboard.trust.health')}{' '}
                  {referentialAudit.healthScore ?? 100}%
                </span>
                <span className="underline ml-0.5">{t('dashboard.trust.pairAction')}</span>
              </button>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-300 font-mono text-[10.5px] font-bold inline-flex items-center gap-1">
                <ShieldAlert className="w-3 h-3 text-amber-600" />
                <span>
                  {t('dashboard.trust.referentialGaps')} (
                  {referentialAudit.summary.totalOrphanErrors || 0})
                </span>
              </span>
            ))}

          {syncTrust.hasUnresolvedConflict && (
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-mono text-[10.5px] font-extrabold border border-amber-300 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3 text-amber-600" />
              {t('dashboard.trust.conflictBadge')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {canSyncLan && syncTrust.hasUnresolvedConflict && (
            <button
              type="button"
              onClick={onOpenConflictModal}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-2xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{t('dashboard.trust.resolveLanConflict')}</span>
            </button>
          )}
          {showSoloReconciliation && canAccessValidationCenterTab && onNavigateToValidationCenter && (
            <button
              type="button"
              onClick={onNavigateToValidationCenter}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-black text-white font-bold text-xs shadow-2xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {t('dashboard.solo.openValidationBtn')} ({validationQueues.totalPending})
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="a2-operational-trust-card"
      className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xs p-3.5 sm:p-4 space-y-3 text-xs"
    >
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {/* Left: LAN Sync Status + Queue Counters + Referential Health */}
        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-wrap">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold shrink-0 shadow-2xs ${
              syncTrust.hasUnresolvedConflict
                ? 'bg-amber-500 text-white'
                : syncTrust.lastSyncStatus === 'ERROR'
                ? 'bg-rose-600 text-white'
                : 'bg-emerald-600 text-white'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
          </div>

          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="font-extrabold text-xs text-slate-900 dark:text-slate-100">
              {t('dashboard.trust.title')}
            </span>

            {syncTrust.hasUnresolvedConflict ? (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 font-mono tabular-nums text-[10.5px] font-extrabold border border-amber-300 dark:border-amber-700/70 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                {t('dashboard.trust.conflictBadge')}
              </span>
            ) : syncTrust.lastSyncStatus === 'ERROR' ? (
              <span className="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/70 text-rose-900 dark:text-rose-200 font-mono tabular-nums text-[10.5px] font-extrabold border border-rose-300 dark:border-rose-700/70 flex items-center gap-1">
                <XCircle className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                {t('dashboard.trust.errorBadge')}
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 font-mono tabular-nums text-[10.5px] font-bold border border-emerald-200 dark:border-emerald-800/70 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                {syncTrust.lastSyncAt
                  ? `${t('dashboard.trust.syncedOk')} (${new Date(syncTrust.lastSyncAt).toLocaleTimeString('fr-FR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}${syncTrust.lastServerVersion ? ` · v${syncTrust.lastServerVersion}` : ''})`
                  : t('dashboard.trust.readyLocalLan')}
              </span>
            )}

            {hasReferentialGap && (
              canAccessSettingsTab && onNavigateToSettings ? (
                <button
                  type="button"
                  onClick={() => onNavigateToSettings('matching')}
                  className="px-2.5 py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-mono text-[10.5px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                  title={t('dashboard.radar.referentialTooltip')}
                >
                  <ShieldAlert className="w-3 h-3 text-amber-600" />
                  <span>
                    {t('dashboard.trust.referentialGaps')} ({referentialAudit.summary.totalOrphanErrors || 0}) · {t('dashboard.trust.health')} {referentialAudit.healthScore ?? 100}%
                  </span>
                  <span className="underline ml-0.5">{t('dashboard.trust.pairAction')}</span>
                </button>
              ) : (
                <span
                  className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-300 font-mono text-[10.5px] font-bold inline-flex items-center gap-1"
                  title={t('dashboard.radar.referentialTooltip')}
                >
                  <ShieldAlert className="w-3 h-3 text-amber-600" />
                  <span>
                    {t('dashboard.trust.referentialGaps')} ({referentialAudit.summary.totalOrphanErrors || 0}) · {t('dashboard.trust.health')} {referentialAudit.healthScore ?? 100}%
                  </span>
                </span>
              )
            )}
          </div>

          <div className="hidden lg:block h-4 w-px bg-slate-200 dark:bg-slate-700" />

          {/* Live PENDING Queue Counters */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {t('dashboard.trust.pendingQueueLabel')} ({validationQueues.totalPending}) :
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-50 dark:bg-slate-800/90 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-mono tabular-nums font-bold text-[10.5px]">
              {t('dashboard.trust.correctiveBt')} <b className="text-amber-700 dark:text-amber-400">{validationQueues.pendingCorrective.length}</b>
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-50 dark:bg-slate-800/90 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-mono tabular-nums font-bold text-[10.5px]">
              {t('dashboard.trust.preventive')} <b className="text-indigo-700 dark:text-indigo-400">{validationQueues.pendingPreventive.length}</b>
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-50 dark:bg-slate-800/90 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-mono tabular-nums font-bold text-[10.5px]">
              {t('dashboard.trust.spareIssues')} <b className="text-teal-700 dark:text-teal-400">{validationQueues.pendingSortieDemands.length}</b>
            </span>
            {validationQueues.totalClarification > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border border-rose-200 dark:border-rose-800/70 font-mono tabular-nums font-bold text-[10.5px]">
                {t('dashboard.trust.toClarify')} {validationQueues.totalClarification}
              </span>
            )}
          </div>
        </div>

        {/* Right: Conflict / Sync / Validation Center Actions */}
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {canSyncLan && syncTrust.hasUnresolvedConflict && (
            <button
              type="button"
              onClick={onOpenConflictModal}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-2xs transition flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{t('dashboard.trust.resolveLanConflict')}</span>
            </button>
          )}

          {(validationRadar.totalPendingCount > 0 || validationRadar.totalClarificationCount > 0) && (
            <button
              type="button"
              onClick={onToggleRadar}
              aria-expanded={isRadarExpanded}
              aria-controls="v4-admin-validation-radar-panel"
              className="px-3 py-1.5 rounded-xl bg-purple-50 dark:bg-purple-950/60 hover:bg-purple-100 dark:hover:bg-purple-900/60 text-purple-900 dark:text-purple-200 border border-purple-200 dark:border-purple-800/70 font-bold text-xs transition flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/50"
            >
              <span>{t('dashboard.trust.fieldRadar')} ({validationRadar.totalPendingCount})</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isRadarExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}

          {canSyncLan && (
            <button
              type="button"
              onClick={onQuickLanMerge}
              disabled={isSyncBusy}
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-bold text-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              title={t('dashboard.radar.syncTooltip')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncBusy ? 'animate-spin text-emerald-600' : 'text-slate-600 dark:text-slate-300'}`} />
              <span>{t('dashboard.trust.syncLanBtn')}</span>
            </button>
          )}

          {canAccessValidationCenterTab && onNavigateToValidationCenter && (
            <button
              type="button"
              onClick={onNavigateToValidationCenter}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-black dark:hover:bg-white text-white dark:text-slate-950 font-bold text-xs shadow-2xs transition flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
              <span>{t('dashboard.trust.validationCenterBtn')} ({validationQueues.totalPending})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {syncTrust.lastSyncError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-50/90 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800/70 px-3 py-2 text-[11px] font-semibold text-rose-800 dark:text-rose-200"
        >
          <span className="min-w-0 flex-1 break-words">
            {t('dashboard.trust.lastError')} {syncTrust.lastSyncError}
          </span>
          {canSyncLan && (
            <button
              type="button"
              onClick={onQuickLanMerge}
              disabled={isSyncBusy}
              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] inline-flex items-center gap-1 shrink-0 transition cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncBusy ? 'animate-spin' : ''}`} />
              <span>{t('dashboard.radar.retrySyncBtn')}</span>
            </button>
          )}
        </div>
      )}

      {/* Collapsible V4 Admin Validation Radar */}
      {(validationRadar.totalPendingCount > 0 || validationRadar.totalClarificationCount > 0) && (
        <div
          id="v4-admin-validation-radar-panel"
          data-testid="v4-admin-validation-radar"
          className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-xs text-slate-800">
                {t('dashboard.radar.title')} : {validationRadar.totalPendingCount}{' '}
                {t('dashboard.radar.toValidateSuffix')}
              </span>
              {validationRadar.criticalAlertCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 font-mono text-[10px] font-bold border border-rose-200 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-rose-600" />
                  {validationRadar.criticalAlertCount} {t('dashboard.radar.anomaliesSuffix')}
                </span>
              )}
              {validationRadar.totalClarificationCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 font-mono text-[10px] font-bold border border-amber-200">
                  {validationRadar.totalClarificationCount} {t('dashboard.radar.clarificationSuffix')}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {validationRadar.pendingCorrectiveCount > 0 &&
                (canAccessValidationCenterTab || canAccessCorrectiveBtTab) && (
                  <button
                    type="button"
                    onClick={() =>
                      canAccessValidationCenterTab && onNavigateToValidationCenter
                        ? onNavigateToValidationCenter()
                        : canAccessCorrectiveBtTab
                        ? onNavigateToCorrective?.('corrective_bt')
                        : undefined
                    }
                    className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold text-[11px] transition flex items-center gap-1 cursor-pointer"
                  >
                    <Wrench className="w-3 h-3 text-amber-700" />
                    <span>{t('dashboard.trust.correctiveBt')} ({validationRadar.pendingCorrectiveCount})</span>
                  </button>
                )}
              {validationRadar.pendingPreventiveCount > 0 &&
                (canAccessValidationCenterTab || canAccessPreventiveTab) && (
                  <button
                    type="button"
                    onClick={() =>
                      canAccessValidationCenterTab && onNavigateToValidationCenter
                        ? onNavigateToValidationCenter()
                        : canAccessPreventiveTab
                        ? onNavigateToPreventive?.()
                        : undefined
                    }
                    className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold text-[11px] transition flex items-center gap-1 cursor-pointer"
                  >
                    <Calendar className="w-3 h-3 text-indigo-700" />
                    <span>{t('dashboard.trust.preventive')} ({validationRadar.pendingPreventiveCount})</span>
                  </button>
                )}
              {validationRadar.pendingSortieCount > 0 &&
                (canAccessValidationCenterTab || canAccessSortieTab) && (
                  <button
                    type="button"
                    onClick={() =>
                      canAccessValidationCenterTab && onNavigateToValidationCenter
                        ? onNavigateToValidationCenter()
                        : canAccessSortieTab
                        ? onNavigateToSortie?.()
                        : undefined
                    }
                    className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 font-bold text-[11px] transition flex items-center gap-1 cursor-pointer"
                  >
                    <SortieEntreeIcon className="w-3 h-3 text-teal-700" />
                    <span>{t('dashboard.trust.spareIssues')} ({validationRadar.pendingSortieCount})</span>
                  </button>
                )}
            </div>
          </div>

          {isRadarExpanded && validationRadar.items.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
              {validationRadar.items.slice(0, 6).map((item) => {
                const canInspectRadarItem =
                  item.claimType === 'CORRECTIVE'
                    ? canAccessCorrectiveBtTab || canAccessValidationCenterTab
                    : item.claimType === 'PREVENTIVE'
                    ? canAccessPreventiveTab || canAccessValidationCenterTab
                    : canAccessSortieTab || canAccessValidationCenterTab;

                return (
                  <div
                    key={`${item.claimType}-${item.id}`}
                    className={`p-3 rounded-xl bg-slate-50/80 border flex items-center justify-between gap-2.5 text-xs ${
                      item.reconciliation.hasCritical
                        ? 'border-rose-300'
                        : item.reconciliation.hasWarning
                        ? 'border-amber-300'
                        : 'border-slate-200/90'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 py-0.2 rounded text-[9.5px] font-mono font-black ${
                            item.claimType === 'CORRECTIVE'
                              ? 'bg-amber-100 text-amber-900 border border-amber-200'
                              : item.claimType === 'PREVENTIVE'
                              ? 'bg-indigo-100 text-indigo-900 border border-indigo-200'
                              : 'bg-teal-100 text-teal-900 border border-teal-200'
                          }`}
                        >
                          {item.claimType === 'CORRECTIVE'
                            ? 'BT'
                            : item.claimType === 'PREVENTIVE'
                            ? 'PRÉV'
                            : 'SORTIE'}
                        </span>
                        <span className="font-mono font-bold text-slate-900">{item.machineCode}</span>
                        <span className="text-[10.5px] text-slate-500 truncate">• {item.technicianName}</span>
                      </div>
                      <div className="font-bold text-slate-800 truncate">{item.title}</div>
                      {item.reconciliation.alerts.length > 0 ? (
                        <div className="text-[10px] font-bold text-rose-700 flex items-center gap-1 truncate">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span className="truncate">{item.reconciliation.alerts[0].title}</span>
                        </div>
                      ) : (
                        <div className="text-[10px] font-mono text-emerald-700">
                          {item.sparesCount} PDR • {t('dashboard.radar.concordanceOk')}
                        </div>
                      )}
                    </div>

                    {canInspectRadarItem && (
                      <button
                        type="button"
                        onClick={() =>
                          item.claimType === 'CORRECTIVE'
                            ? canAccessCorrectiveBtTab
                              ? onNavigateToCorrective?.('corrective_bt')
                              : onNavigateToValidationCenter?.()
                            : item.claimType === 'PREVENTIVE'
                            ? canAccessPreventiveTab
                              ? onNavigateToPreventive?.()
                              : onNavigateToValidationCenter?.()
                            : canAccessSortieTab
                            ? onNavigateToSortie?.()
                            : onNavigateToValidationCenter?.()
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 font-bold text-[11px] shrink-0 cursor-pointer transition"
                      >
                        {t('dashboard.radar.inspectBtn')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
