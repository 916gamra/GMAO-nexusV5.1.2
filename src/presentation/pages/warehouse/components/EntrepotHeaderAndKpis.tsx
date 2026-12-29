import { CheckCircle2, Compass, Sparkles, Warehouse } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import PageHeaderIcon from '../../../components/common/PageHeaderIcon';
import FormulasModalButton from '../../../components/common/FormulasModalButton';
import Action3DButton from '../../../components/common/Action3DButton';
import { GmaoKpiCard, GmaoKpiGrid } from '../../../components/common/GmaoKpiCard';
import { CubeIcon } from '../../../components/common/icons/CubeIcon';
import { LayersIcon } from '../../../components/common/icons/LayersIcon';
import { isComponentNature, isPartNature } from '../../../../core/domain/EntrepotItem';
import { useWorkspaceProfile } from '../../../../core/workspace/workspaceProfile';

export interface EntrepotHeaderAndKpisProps {
  t: (key: string, paramsOrFallback?: Record<string, unknown> | string) => string;
  totalWarehouseCount: number;
  activeWarehouseTab: 'COMPONENTS' | 'PARTS' | 'SMART';
  onTabSwitch: (tab: 'COMPONENTS' | 'PARTS' | 'SMART') => void;
  canCreateStock: boolean;
  onOpenFormulas: () => void;
  onOpenAddModal: () => void;
  kpis: {
    total: number;
    components: number;
    parts: number;
    enService: number;
    enStock: number;
    enRevision: number;
  };
  activeKpiFilter: string;
  setActiveKpiFilter: (val: string) => void;
  currentNatureFilter: string;
  changeNatureFilter: (val: string) => void;
}

export function EntrepotHeaderAndKpis({
  t,
  totalWarehouseCount,
  activeWarehouseTab,
  onTabSwitch,
  canCreateStock,
  onOpenFormulas,
  onOpenAddModal,
  kpis,
  activeKpiFilter,
  setActiveKpiFilter,
  currentNatureFilter,
  changeNatureFilter,
}: EntrepotHeaderAndKpisProps) {
  const workspaceProfile = useWorkspaceProfile();
  const isSoloExpert = workspaceProfile.preset === 'SOLO_EXPERT';

  return (
    <>
      {/* 1. Top Banner */}
      <div className="bg-white dark:bg-slate-900 px-4 py-3.5 md:px-5 md:py-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5 relative overflow-hidden group/header">
        <div className="absolute -top-12 -right-12 w-48 h-48 bg-indigo-500/5 dark:bg-indigo-400/10 rounded-full blur-2xl pointer-events-none group-hover/header:bg-indigo-500/10 transition-colors duration-500" />

        <div className="min-w-0 flex-1 flex items-start sm:items-center gap-3 relative">
          <PageHeaderIcon icon={Warehouse} colorClass="text-indigo-700 dark:text-indigo-400" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg md:text-xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                {t('entrepot.title')}
              </h2>
              <span className="px-2.5 py-0.5 text-[10px] font-mono font-bold tabular-nums bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/80 rounded-full">
                {t('entrepot.registered_count', { count: totalWarehouseCount })}
              </span>
              {isSoloExpert && (
                <span
                  data-testid="entrepot-solo-expert-badge"
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/80 rounded-full"
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>Mode Solo Expert · Exécution Directe</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-3xl leading-snug line-clamp-1">
              {t('entrepot.subtitle')}
            </p>
          </div>
        </div>

        {/* Unified Single-Row Tab Switcher + Action Buttons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 shrink-0 relative">
          <div
            role="tablist"
            aria-label="Catégorie Entrepôt"
            className="inline-grid grid-cols-3 p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 shadow-2xs w-full sm:w-auto sm:min-w-[440px] select-none"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeWarehouseTab === 'COMPONENTS'}
              onClick={() => onTabSwitch('COMPONENTS')}
              className={`w-full py-1.5 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold tabular-nums transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeWarehouseTab === 'COMPONENTS'
                  ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-sky-300 shadow-[0_2px_8px_rgba(0,0,0,0.08)] border border-slate-200/60 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-slate-700/60 border border-transparent'
              }`}
            >
              <CubeIcon
                className={`w-4 h-4 shrink-0 ${
                  activeWarehouseTab === 'COMPONENTS'
                    ? 'text-blue-600 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <span className="truncate">
                {t('entrepot.tabs.components')} ({kpis.components})
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeWarehouseTab === 'PARTS'}
              onClick={() => onTabSwitch('PARTS')}
              className={`w-full py-1.5 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold tabular-nums transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeWarehouseTab === 'PARTS'
                  ? 'bg-white dark:bg-slate-900 text-indigo-950 dark:text-indigo-300 shadow-[0_2px_8px_rgba(0,0,0,0.08)] border border-slate-200/60 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-slate-700/60 border border-transparent'
              }`}
            >
              <LayersIcon
                className={`w-4 h-4 shrink-0 ${
                  activeWarehouseTab === 'PARTS'
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <span className="truncate">
                {t('entrepot.tabs.parts')} ({kpis.parts})
              </span>
            </button>

            <button
              type="button"
              role="tab"
              data-testid="entrepot-tab-smart"
              aria-selected={activeWarehouseTab === 'SMART'}
              onClick={() => onTabSwitch('SMART')}
              className={`w-full py-1.5 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold tabular-nums transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeWarehouseTab === 'SMART'
                  ? 'bg-white dark:bg-slate-900 text-cyan-950 dark:text-cyan-300 shadow-[0_2px_8px_rgba(0,0,0,0.08)] border border-slate-200/60 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-slate-700/60 border border-transparent'
              }`}
            >
              <Compass
                className={`w-4 h-4 shrink-0 ${
                  activeWarehouseTab === 'SMART'
                    ? 'text-cyan-600 dark:text-cyan-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              />
              <span className="truncate">
                {t('entrepot.tabs.smart', 'Slotting & FEFO')}
              </span>
            </button>
          </div>

          <div className="flex items-center justify-end gap-2">
            <FormulasModalButton
              onClick={onOpenFormulas}
              title={t('entrepot.buttons.view_formulas')}
            />

            {canCreateStock && activeWarehouseTab !== 'SMART' && (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`action-btn-${activeWarehouseTab}`}
                  initial={{ scale: 0.82, rotate: -12, opacity: 0 }}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  exit={{ scale: 0.82, rotate: 12, opacity: 0 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                >
                  <Action3DButton
                    variant="circle"
                    color={activeWarehouseTab === 'COMPONENTS' ? 'blue' : 'indigo'}
                    icon={activeWarehouseTab === 'COMPONENTS' ? CubeIcon : LayersIcon}
                    showAddBadge={true}
                    onClick={onOpenAddModal}
                    title={
                      activeWarehouseTab === 'COMPONENTS'
                        ? t('entrepot.buttons.add_component')
                        : t('entrepot.buttons.add_part')
                    }
                  />
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </div>
      </div>

      {/* 2. Top Metric Cards (hidden on SMART tab because Smart view renders its dedicated 4 KPI strip) */}
      {activeWarehouseTab !== 'SMART' && (
      <GmaoKpiGrid columns={4}>
        <GmaoKpiCard
          title={t('entrepot.stats.global_inventory')}
          value={kpis.total}
          unit="éléments"
          icon={Warehouse}
          color="teal"
          valueColored={false}
          isActive={activeKpiFilter === 'ALL' && currentNatureFilter === 'ALL'}
          onClick={() => {
            setActiveKpiFilter('ALL');
            changeNatureFilter('ALL');
          }}
          badgeText={t('entrepot.stats.global_sub')}
          footerLabel="Feuille Entrepôt :"
          footerValue="Vue complète"
        />

        <GmaoKpiCard
          title={t('entrepot.stats.components_title')}
          value={kpis.components}
          unit="ensembles"
          icon={CubeIcon}
          color="blue"
          isActive={activeWarehouseTab === 'COMPONENTS' && (isComponentNature(currentNatureFilter) || isComponentNature(activeKpiFilter))}
          onClick={() => {
            onTabSwitch('COMPONENTS');
          }}
          badgeText={t('entrepot.stats.components_sub')}
          footerLabel="Architecture :"
          footerValue="Sous-systèmes"
        />

        <GmaoKpiCard
          title={t('entrepot.stats.parts_title')}
          value={kpis.parts}
          unit="pièces"
          icon={LayersIcon}
          color="indigo"
          isActive={activeWarehouseTab === 'PARTS' && (isPartNature(currentNatureFilter) || isPartNature(activeKpiFilter))}
          onClick={() => {
            onTabSwitch('PARTS');
          }}
          badgeText={t('entrepot.stats.parts_sub')}
          footerLabel="Nomenclature :"
          footerValue="Pièces élémentaires"
        />

        <GmaoKpiCard
          title={t('entrepot.stats.active_service')}
          value={kpis.enService}
          unit="actifs"
          icon={CheckCircle2}
          color="emerald"
          isActive={activeKpiFilter === 'SERVICE'}
          onClick={() => setActiveKpiFilter(activeKpiFilter === 'SERVICE' ? 'ALL' : 'SERVICE')}
          badgeText={t('entrepot.stats.active_service_sub')}
          footerLabel="Taux affectation :"
          footerValue={`${kpis.total ? Math.round((kpis.enService / kpis.total) * 100) : 0}%`}
        />
      </GmaoKpiGrid>
      )}
    </>
  );
}
