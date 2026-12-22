import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  Edit2,
  GitBranch,
  Layers,
  Link2Off,
  Package,
  ShieldAlert,
  Tag,
  Wrench,
  Zap,
} from 'lucide-react';
import { useTranslation } from '../../../../i18n/I18nContext';
import type { NexusHierarchyTree, NexusSubsystemTree } from '../../../../core/domain';
import type { BlueprintLedgerElement } from '../../../../core/domain/Blueprint';
import type { NexusPdrStockStatus } from './NexusModals';

export interface NexusTreeViewProps {
  tree: NexusHierarchyTree;
  subsystemTree?: NexusSubsystemTree;
  groupBySubsystem?: boolean;
  showStockInventory: boolean;
  canManageNexus: boolean;
  canSwapComponent?: boolean;
  canReplaceViaSortie: boolean;
  canTriggerCorrective: boolean;
  canManagePreventive: boolean;
  activeMachinePreventiveRefs: Set<string>;
  activeMachineOpenCorrectiveRefs: Set<string>;
  computeEffectiveWearHours: (item: BlueprintLedgerElement) => {
    hours: number;
    isEstimated: boolean;
    source: string;
  };
  getPdrLiveStockStatus: (item: BlueprintLedgerElement) => NexusPdrStockStatus;
  onReplaceViaMouvement: (item: BlueprintLedgerElement) => void;
  onTriggerCorrective: (item: BlueprintLedgerElement) => void;
  onTriggerPreventive: (item: BlueprintLedgerElement) => void;
  onEditElement: (item: BlueprintLedgerElement) => void;
  onSwapComponent?: (item: BlueprintLedgerElement) => void;
}

const SUBSYSTEM_BADGE_STYLES: Record<string, string> = {
  'SYS-CTRL': 'bg-sky-50 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-500/30',
  'SYS-PWR': 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  'SYS-MECH': 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30',
  'SYS-UTIL': 'bg-teal-50 dark:bg-teal-500/15 text-teal-800 dark:text-teal-300 border-teal-200 dark:border-teal-500/30',
  UNASSIGNED: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
};

export function NexusTreeView({
  tree,
  subsystemTree,
  groupBySubsystem = false,
  showStockInventory,
  canManageNexus,
  canSwapComponent = false,
  canReplaceViaSortie,
  canTriggerCorrective,
  canManagePreventive,
  activeMachinePreventiveRefs,
  activeMachineOpenCorrectiveRefs,
  computeEffectiveWearHours,
  getPdrLiveStockStatus,
  onReplaceViaMouvement,
  onTriggerCorrective,
  onTriggerPreventive,
  onEditElement,
  onSwapComponent,
}: NexusTreeViewProps) {
  const { t } = useTranslation();
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderElementRow = (item: BlueprintLedgerElement, isChild = false) => {
    const { hours: effectiveHours, isEstimated } = computeEffectiveWearHours(item);
    const maxH = Number(item.duree_vie_estimee_heures) || 5000;
    const remainingH = Math.max(0, maxH - effectiveHours);
    const lifeRatio = Math.min(100, Math.round((effectiveHours / maxH) * 100));
    const isHighWear = lifeRatio >= 85 || item.statut === 'A_REMPLACER';
    const stockSt = getPdrLiveStockStatus(item);
    const refUpper = String(item.ref_element || '').trim().toUpperCase();
    const hasPm = activeMachinePreventiveRefs.has(refUpper);
    const hasDi = activeMachineOpenCorrectiveRefs.has(refUpper);

    return (
      <div
        key={item.id}
        className={`flex flex-col md:flex-row md:items-center justify-between gap-2 px-3 py-2.5 text-xs ${
          isChild ? 'pl-8 border-t border-slate-100 dark:border-slate-800' : ''
        } ${
          isHighWear
            ? 'bg-rose-50/40 dark:bg-rose-500/10'
            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          {isChild && <GitBranch className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0" />}
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${
              item.element_type === 'PDR'
                ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30'
                : item.element_type === 'COMPONENT'
                ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30'
                : 'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30'
            }`}
          >
            {item.element_type}
          </span>
          {item.subsystem_code && !groupBySubsystem && (
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border ${
                SUBSYSTEM_BADGE_STYLES[item.subsystem_code] || SUBSYSTEM_BADGE_STYLES.UNASSIGNED
              }`}
            >
              {item.subsystem_code}
            </span>
          )}
          {item.functional_tag && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900">
              <Tag className="w-2.5 h-2.5" />
              {item.functional_tag}
            </span>
          )}
          <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{item.ref_element}</span>
          <span className="text-slate-600 dark:text-slate-300 truncate max-w-xs">{item.designation}</span>
          <span className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded tabular-nums">
            ×{item.qte_montee} {item.unite || 'U'}
          </span>
          {item.criticalite === 'CRITIQUE' && (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
              <ShieldAlert className="w-3 h-3" />
              <span>CRITIQUE</span>
            </span>
          )}
          {hasPm && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
              {t('nexus.table.pmActive')}
            </span>
          )}
          {hasDi && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
              {t('nexus.table.diOpen')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0 flex-wrap">
          {showStockInventory && stockSt.isPdr && (
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border tabular-nums ${
                stockSt.status === 'OK'
                  ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                  : stockSt.status === 'LOW'
                  ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                  : stockSt.status === 'OUT'
                  ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Package className="w-3 h-3" />
              <span>{stockSt.label}</span>
            </span>
          )}

          <span
            className={`font-mono text-[11px] font-semibold tabular-nums ${
              isHighWear ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            RUL {remainingH}h ({effectiveHours}h{isEstimated ? '~' : ''})
          </span>

          <div className="flex items-center gap-1">
            {canReplaceViaSortie &&
              item._source !== 'ENTREPOT' &&
              item.element_type === 'PDR' && (
                <button
                  type="button"
                  onClick={() => onReplaceViaMouvement(item)}
                  title={t('nexus.table.actionReplace')}
                  aria-label={`${t('nexus.table.actionReplace')} — ${item.ref_element}`}
                  className="p-1.5 rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 transition cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                </button>
              )}
            {canTriggerCorrective && (
              <button
                type="button"
                onClick={() => onTriggerCorrective(item)}
                title={t('nexus.table.actionCorrective')}
                aria-label={`${t('nexus.table.actionCorrective')} — ${item.ref_element}`}
                className="p-1.5 rounded-lg text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/15 transition cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
              </button>
            )}
            {canManagePreventive && !hasPm && (
              <button
                type="button"
                onClick={() => onTriggerPreventive(item)}
                title={t('nexus.table.actionPreventive')}
                aria-label={`${t('nexus.table.actionPreventive')} — ${item.ref_element}`}
                className="p-1.5 rounded-lg text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 transition cursor-pointer"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
              </button>
            )}
            {canManageNexus && (
              <button
                type="button"
                onClick={() => onEditElement(item)}
                title={t('nexus.table.actionEdit')}
                aria-label={`${t('nexus.table.actionEdit')} — ${item.ref_element}`}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderHierarchyTreeBody = (targetTree: NexusHierarchyTree, keyPrefix = '') => (
    <div className="space-y-4">
      {/* 1. Mounted Parent Assemblies (COMPONENT / PART) -> Attached PDRs */}
      {targetTree.organeGroups.map((group) => {
        const groupId = `${keyPrefix}${group.groupKey}`;
        const isCollapsed = Boolean(collapsedGroups[groupId]);
        const parent = group.parentElement;
        const canSwapParent =
          canSwapComponent &&
          typeof onSwapComponent === 'function' &&
          parent?.element_type === 'COMPONENT' &&
          parent?._source === 'ENTREPOT';

        return (
          <div
            key={groupId}
            className="border border-slate-200 dark:border-slate-700/80 rounded-xl overflow-hidden bg-white dark:bg-slate-900"
          >
            <div className="bg-slate-50/90 dark:bg-slate-800/70 px-3 py-2.5 flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-700/80">
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => toggleGroup(groupId)}
                className="flex items-center gap-2 text-left min-w-0 flex-1 flex-wrap cursor-pointer"
              >
                {isCollapsed ? (
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                )}
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border shrink-0 ${
                    parent?.element_type === 'COMPONENT'
                      ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30'
                      : 'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30'
                  }`}
                >
                  {parent?.element_type || 'ORGANE'}
                </span>
                {parent?.subsystem_code && !groupBySubsystem && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border shrink-0 ${
                      SUBSYSTEM_BADGE_STYLES[parent.subsystem_code] ||
                      SUBSYSTEM_BADGE_STYLES.UNASSIGNED
                    }`}
                  >
                    {parent.subsystem_code}
                  </span>
                )}
                {parent?.functional_tag && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shrink-0">
                    <Tag className="w-2.5 h-2.5" />
                    {parent.functional_tag}
                  </span>
                )}
                <span className="font-mono font-bold text-xs text-slate-900 dark:text-slate-100">
                  {parent?.ref_element || group.parentLabel}
                </span>
                {parent?.designation && (
                  <span className="text-xs text-slate-600 dark:text-slate-300 truncate">{parent.designation}</span>
                )}
                {parent?._source === 'ENTREPOT' && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 shrink-0">
                    {t('nexus.table.syncEntrepot')}
                  </span>
                )}
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 tabular-nums">
                  {t('nexus.tree.childrenCount', { count: group.children.length })}
                </span>
                {canSwapParent && parent && (
                  <button
                    type="button"
                    onClick={() => onSwapComponent?.(parent)}
                    title="Permuter cet organe (Atomic Asset Swap)"
                    aria-label={`Permuter ${parent.ref_element}`}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 text-[10px] font-bold transition cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                    <span>Swap</span>
                  </button>
                )}
                {parent && canManageNexus && (
                  <button
                    type="button"
                    onClick={() => onEditElement(parent)}
                    title={t('nexus.table.actionEdit')}
                    aria-label={`${t('nexus.table.actionEdit')} — ${parent.ref_element}`}
                    className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {!isCollapsed && (
              <div>
                {group.children.length === 0 ? (
                  <div className="px-8 py-3 text-[11px] text-slate-400 dark:text-slate-500 italic">
                    {t('nexus.tree.noChildren')}
                  </div>
                ) : (
                  group.children.map((child) => renderElementRow(child, true))
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* 2. Orphan Parent Links */}
      {targetTree.orphanParentGroups.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-purple-800 dark:text-purple-300">
            <Link2Off className="w-3.5 h-3.5" />
            <span>{t('nexus.tree.orphanSectionTitle')}</span>
          </div>
          {targetTree.orphanParentGroups.map((group) => (
            <div
              key={`${keyPrefix}${group.groupKey}`}
              className="border border-purple-200 dark:border-purple-500/30 rounded-xl overflow-hidden bg-white dark:bg-slate-900"
            >
              <div className="bg-purple-50/70 dark:bg-purple-500/15 px-3 py-2 flex items-center justify-between gap-2 border-b border-purple-200/80 dark:border-purple-500/30 text-xs">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-purple-700 dark:text-purple-400" />
                  <span className="font-mono font-bold text-purple-900 dark:text-purple-200">
                    {t('nexus.tree.orphanParentLabel', { key: group.parentLabel })}
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-purple-700 dark:text-purple-300 tabular-nums">
                  {t('nexus.tree.childrenCount', { count: group.children.length })}
                </span>
              </div>
              <div>{group.children.map((child) => renderElementRow(child, true))}</div>
            </div>
          ))}
        </div>
      )}

      {/* 3. Standalone PDRs */}
      {targetTree.standalonePdrs.length > 0 && (
        <div className="border border-slate-200 dark:border-slate-700/80 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
          <div className="bg-slate-50 dark:bg-slate-800/70 px-3 py-2 flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700/80 text-xs">
            <div className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200">
              <Boxes className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>{t('nexus.tree.standaloneSectionTitle')}</span>
            </div>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              {t('nexus.tree.childrenCount', { count: targetTree.standalonePdrs.length })}
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {targetTree.standalonePdrs.map((item) => renderElementRow(item, false))}
          </div>
        </div>
      )}
    </div>
  );

  if (groupBySubsystem && subsystemTree) {
    return (
      <div data-testid="nexus-iec81346-subsystem-tree" className="space-y-4">
        {subsystemTree.subsystems.map((bucket) => {
          const subKey = `SUBSYS::${bucket.code}`;
          const isCollapsed = Boolean(collapsedGroups[subKey]);
          const badgeStyle =
            SUBSYSTEM_BADGE_STYLES[bucket.code] || SUBSYSTEM_BADGE_STYLES.UNASSIGNED;

          return (
            <div
              key={bucket.code}
              data-testid={`subsystem-bucket-${bucket.code}`}
              className="border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden bg-slate-50/40 dark:bg-slate-800/30"
            >
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => toggleGroup(subKey)}
                className="w-full px-4 py-3 bg-white dark:bg-slate-900 hover:bg-slate-50/80 dark:hover:bg-slate-800/80 border-b border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-3 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                  {isCollapsed ? (
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                  )}
                  <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-black border shrink-0 ${badgeStyle}`}
                  >
                    {bucket.code}
                  </span>
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">{bucket.label}</span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline truncate">
                    — {bucket.description}
                  </span>
                </div>
                <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 shrink-0 tabular-nums">
                  {bucket.totalElements} élément{bucket.totalElements > 1 ? 's' : ''}
                </span>
              </button>

              {!isCollapsed && (
                <div className="p-3.5">
                  {renderHierarchyTreeBody(bucket.tree, `${bucket.code}::`)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return renderHierarchyTreeBody(tree);
}

