import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  History,
  Link2Off,
  Package,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { useTranslation } from '../../../../i18n/I18nContext';
import type { NexusFleetHealthRadar } from '../../../../core/domain';
import type { IMachine } from '../../../../types/domain';
import type { BlueprintLedgerElement } from '../../../../core/domain/Blueprint';

type RadarTab = 'NO_BOM' | 'CRIT_NO_PM' | 'HISTORY' | 'ORPHAN' | 'UNLISTED';

export interface NexusFleetRadarProps {
  radar: NexusFleetHealthRadar;
  showStockInventory: boolean;
  canManageNexus: boolean;
  canManagePreventive: boolean;
  onSelectMachine: (machineId: string) => void;
  onCreatePreventiveForGap: (machine: IMachine, element: BlueprintLedgerElement) => void;
  onRepairOrphanLink: (machine: IMachine, element: BlueprintLedgerElement) => void;
}

export function NexusFleetRadar({
  radar,
  showStockInventory,
  canManageNexus,
  canManagePreventive,
  onSelectMachine,
  onCreatePreventiveForGap,
  onRepairOrphanLink,
}: NexusFleetRadarProps) {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(false);

  const pickDefaultTab = (): RadarTab => {
    if (radar.criticalElementsWithoutPm.length > 0) return 'CRIT_NO_PM';
    if (radar.machinesWithoutBom.length > 0) return 'NO_BOM';
    if (radar.machinesWithUndiscoveredHistory.length > 0) return 'HISTORY';
    if (radar.orphanParentLinks.length > 0) return 'ORPHAN';
    if (showStockInventory && radar.unlistedPdrElements.length > 0) return 'UNLISTED';
    return 'NO_BOM';
  };

  const [activeTab, setActiveTab] = useState<RadarTab>(pickDefaultTab);

  if (radar.isEmptyFleet) return null;

  const effectiveTab: RadarTab =
    !showStockInventory && activeTab === 'UNLISTED' ? pickDefaultTab() : activeTab;

  const scoreTone =
    radar.healthScore >= 85
      ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
      : radar.healthScore >= 60
      ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
      : 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30';

  const openSpecificTab = (tab: RadarTab) => {
    setActiveTab(tab);
    setIsExpanded(true);
  };

  const tabs: Array<{ id: RadarTab; count: number; label: string; tone: string }> = [
    {
      id: 'NO_BOM',
      count: radar.machinesWithoutBom.length,
      label: t('nexus.radar.tabNoBom', { count: radar.machinesWithoutBom.length }),
      tone: 'rose',
    },
    {
      id: 'CRIT_NO_PM',
      count: radar.criticalElementsWithoutPm.length,
      label: t('nexus.radar.tabCritNoPm', { count: radar.criticalElementsWithoutPm.length }),
      tone: 'amber',
    },
    {
      id: 'HISTORY',
      count: radar.machinesWithUndiscoveredHistory.length,
      label: t('nexus.radar.tabHistory', {
        count: radar.machinesWithUndiscoveredHistory.length,
      }),
      tone: 'indigo',
    },
    {
      id: 'ORPHAN',
      count: radar.orphanParentLinks.length,
      label: t('nexus.radar.tabOrphan', { count: radar.orphanParentLinks.length }),
      tone: 'purple',
    },
    ...(showStockInventory
      ? [
          {
            id: 'UNLISTED' as const,
            count: radar.unlistedPdrElements.length,
            label: t('nexus.radar.tabUnlisted', { count: radar.unlistedPdrElements.length }),
            tone: 'slate',
          },
        ]
      : []),
  ];

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 shadow-xs overflow-hidden">
      {/* Compact Executive Summary Bar */}
      <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                {t('nexus.radar.title')}
              </h3>
              <span
                className={`px-2 py-0.5 rounded-md font-mono font-bold text-[10px] border tabular-nums ${scoreTone}`}
              >
                {t('nexus.radar.healthScore', { score: radar.healthScore })}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {radar.totalGapCount === 0
                ? t('nexus.radar.allClean')
                : t('nexus.radar.subtitle', { machines: radar.totalMachines })}
            </p>
          </div>
        </div>

        {/* Interactive Gap Counters + Expand Toggle */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {radar.machinesWithoutBom.length > 0 && (
            <button
              type="button"
              onClick={() => openSpecificTab('NO_BOM')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 transition cursor-pointer tabular-nums"
            >
              <Cpu className="w-3 h-3" />
              <span>{t('nexus.radar.tabNoBom', { count: radar.machinesWithoutBom.length })}</span>
            </button>
          )}
          {radar.criticalElementsWithoutPm.length > 0 && (
            <button
              type="button"
              onClick={() => openSpecificTab('CRIT_NO_PM')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 transition cursor-pointer tabular-nums"
            >
              <ShieldAlert className="w-3 h-3" />
              <span>
                {t('nexus.radar.tabCritNoPm', {
                  count: radar.criticalElementsWithoutPm.length,
                })}
              </span>
            </button>
          )}
          {radar.machinesWithUndiscoveredHistory.length > 0 && (
            <button
              type="button"
              onClick={() => openSpecificTab('HISTORY')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 transition cursor-pointer tabular-nums"
            >
              <History className="w-3 h-3" />
              <span>
                {t('nexus.radar.tabHistory', {
                  count: radar.machinesWithUndiscoveredHistory.length,
                })}
              </span>
            </button>
          )}
          {radar.orphanParentLinks.length > 0 && (
            <button
              type="button"
              onClick={() => openSpecificTab('ORPHAN')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-purple-50 dark:bg-purple-500/15 hover:bg-purple-100 dark:hover:bg-purple-500/25 text-purple-800 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30 transition cursor-pointer tabular-nums"
            >
              <Link2Off className="w-3 h-3" />
              <span>{t('nexus.radar.tabOrphan', { count: radar.orphanParentLinks.length })}</span>
            </button>
          )}
          {showStockInventory && radar.unlistedPdrElements.length > 0 && (
            <button
              type="button"
              onClick={() => openSpecificTab('UNLISTED')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition cursor-pointer tabular-nums"
            >
              <Package className="w-3 h-3" />
              <span>
                {t('nexus.radar.tabUnlisted', { count: radar.unlistedPdrElements.length })}
              </span>
            </button>
          )}

          {radar.totalGapCount > 0 ? (
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => setIsExpanded((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-bold bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 transition cursor-pointer tabular-nums"
            >
              <span>
                {isExpanded
                  ? t('nexus.radar.toggleCollapse')
                  : t('nexus.radar.toggleExpand', { count: radar.totalGapCount })}
              </span>
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 tabular-nums">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>100%</span>
            </span>
          )}
        </div>
      </div>

      {/* Expandable Actionable Gap Inspector */}
      {isExpanded && radar.totalGapCount > 0 && (
        <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-4 space-y-3">
          <div role="tablist" aria-label={t('nexus.radar.title')} className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={effectiveTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition cursor-pointer tabular-nums ${
                  effectiveTab === tab.id
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700/80">
            {effectiveTab === 'NO_BOM' &&
              (radar.machinesWithoutBom.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400 dark:text-slate-500">
                  {t('nexus.radar.emptyTab')}
                </div>
              ) : (
                radar.machinesWithoutBom.map((m) => (
                  <div
                    key={m.id_machine_registered}
                    className="p-2.5 px-3 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {m.id_machine_registered}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        {m.designation || m.nom || '—'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectMachine(m.id_machine_registered);
                        setIsExpanded(false);
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 shrink-0 cursor-pointer"
                    >
                      {t('nexus.radar.actionOpenMachine')}
                    </button>
                  </div>
                ))
              ))}

            {effectiveTab === 'CRIT_NO_PM' &&
              (radar.criticalElementsWithoutPm.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400 dark:text-slate-500">
                  {t('nexus.radar.emptyTab')}
                </div>
              ) : (
                radar.criticalElementsWithoutPm.map(({ machine, element }) => (
                  <div
                    key={`${machine.id_machine_registered}-${element.id}`}
                    className="p-2.5 px-3 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono font-bold text-[10px] text-slate-700 dark:text-slate-300">
                        {machine.id_machine_registered}
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {element.ref_element}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 truncate">{element.designation}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {canManagePreventive && (
                        <button
                          type="button"
                          onClick={() => onCreatePreventiveForGap(machine, element)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                        >
                          <CalendarPlus className="w-3 h-3" />
                          <span>{t('nexus.radar.actionCreatePm')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onSelectMachine(machine.id_machine_registered);
                          setIsExpanded(false);
                        }}
                        className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        {t('nexus.radar.actionOpenMachine')}
                      </button>
                    </div>
                  </div>
                ))
              ))}

            {effectiveTab === 'HISTORY' &&
              (radar.machinesWithUndiscoveredHistory.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400 dark:text-slate-500">
                  {t('nexus.radar.emptyTab')}
                </div>
              ) : (
                radar.machinesWithUndiscoveredHistory.map(({ machine, discoveredCount, refs }) => (
                  <div
                    key={machine.id_machine_registered}
                    className="p-2.5 px-3 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {machine.id_machine_registered}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 font-mono text-[10px] font-bold tabular-nums">
                        {t('nexus.radar.historyCountBadge', { count: discoveredCount })}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono text-[11px] truncate">
                        {refs.slice(0, 4).join(', ')}
                        {refs.length > 4 ? '…' : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectMachine(machine.id_machine_registered);
                        setIsExpanded(false);
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 shrink-0 cursor-pointer"
                    >
                      {t('nexus.radar.actionOpenMachine')}
                    </button>
                  </div>
                ))
              ))}

            {effectiveTab === 'ORPHAN' &&
              (radar.orphanParentLinks.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400 dark:text-slate-500">
                  {t('nexus.radar.emptyTab')}
                </div>
              ) : (
                radar.orphanParentLinks.map(({ machine, element, missingParentKey }) => (
                  <div
                    key={`${machine.id_machine_registered}-${element.id}`}
                    className="p-2.5 px-3 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono font-bold text-[10px] text-slate-700 dark:text-slate-300">
                        {machine.id_machine_registered}
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {element.ref_element}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-purple-50 dark:bg-purple-500/15 text-purple-800 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30 font-mono text-[10px]">
                        {t('nexus.radar.missingParentBadge', { key: missingParentKey })}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {canManageNexus && (
                        <button
                          type="button"
                          onClick={() => {
                            onRepairOrphanLink(machine, element);
                            setIsExpanded(false);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-purple-600 hover:bg-purple-700 text-white cursor-pointer"
                        >
                          <Wrench className="w-3 h-3" />
                          <span>{t('nexus.radar.actionRepairLink')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onSelectMachine(machine.id_machine_registered);
                          setIsExpanded(false);
                        }}
                        className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        {t('nexus.radar.actionOpenMachine')}
                      </button>
                    </div>
                  </div>
                ))
              ))}

            {showStockInventory &&
              effectiveTab === 'UNLISTED' &&
              (radar.unlistedPdrElements.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400 dark:text-slate-500">
                  {t('nexus.radar.emptyTab')}
                </div>
              ) : (
                radar.unlistedPdrElements.map(({ machine, element }) => (
                  <div
                    key={`${machine.id_machine_registered}-${element.id}`}
                    className="p-2.5 px-3 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono font-bold text-[10px] text-slate-700 dark:text-slate-300">
                        {machine.id_machine_registered}
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {element.ref_element}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 truncate">{element.designation}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectMachine(machine.id_machine_registered);
                        setIsExpanded(false);
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 shrink-0 cursor-pointer"
                    >
                      {t('nexus.radar.actionOpenMachine')}
                    </button>
                  </div>
                ))
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
