import { AlertOctagon, Flame, Wrench, ClipboardList } from 'lucide-react';
import type {
  MachinesCockpitFilter,
  MachinesCockpitMetrics,
} from '../../../../domain/machines/machinesCockpitService';
import { useCurrency } from '../../../../utils/currencyService';
import { useWorkspaceProfile } from '../../../../core/workspace/workspaceProfile';

interface MachinesCockpitBarProps {
  metrics: MachinesCockpitMetrics;
  statusFilter: string;
  cockpitFilter: MachinesCockpitFilter;
  onToggleStopped: () => void;
  onToggleBadActors: () => void;
  onToggleMaintDue: () => void;
  onToggleIncompleteSetup: () => void;
}

export function MachinesCockpitBar({
  metrics,
  statusFilter,
  cockpitFilter,
  onToggleStopped,
  onToggleBadActors,
  onToggleMaintDue,
  onToggleIncompleteSetup,
}: MachinesCockpitBarProps) {
  const { formatCurrency, currencySymbol } = useCurrency();
  const workspaceProfile = useWorkspaceProfile();
  const { showFinance, showTeamManagement } = workspaceProfile.moduleVisibility;

  const isStoppedActive =
    cockpitFilter === 'STOPPED_OR_MAINT' || statusFilter === 'STOPPED_OR_MAINT';
  const isBadActorsActive = cockpitFilter === 'BAD_ACTORS';
  const isMaintDueActive = cockpitFilter === 'MAINT_DUE';
  const isIncompleteActive = cockpitFilter === 'INCOMPLETE_SETUP';

  const incompleteSubtitle =
    showFinance && showTeamManagement
      ? 'Fiches à Compléter (Zone/Coût)'
      : showFinance
        ? 'Fiches à Compléter (Zone/Coût)'
        : showTeamManagement
          ? 'Fiches à Compléter (Zone/Tech)'
          : 'Fiches à Compléter (Zone)';

  return (
    <div
      data-testid="machines-owner-cockpit"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
    >
      {/* 1. Machines à l'Arrêt / Perte Horaire */}
      <button
        type="button"
        onClick={onToggleStopped}
        data-testid="machines-cockpit-stopped"
        className={`group p-3.5 rounded-2xl border text-left transition-all duration-200 flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 ${
          isStoppedActive
            ? 'bg-rose-50/85 dark:bg-rose-500/15 border-rose-500 dark:border-rose-400/70 ring-2 ring-rose-500/20 shadow-sm'
            : 'bg-white dark:bg-[#131317] hover:bg-slate-50/80 dark:hover:bg-white/[0.04] border-slate-200/90 dark:border-zinc-800 hover:border-rose-300/80 dark:hover:border-rose-500/40 shadow-2xs hover:shadow-xs'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl nexus-icon-box flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform duration-200">
            <AlertOctagon
              className={`w-4 h-4 ${
                metrics.stoppedMachinesCount > 0 || isStoppedActive
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-rose-500/80 dark:text-rose-400/80'
              }`}
            />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider truncate text-slate-500 dark:text-zinc-400">
              Arrêts / Maintenance Actifs
            </div>
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span
                className={`text-lg font-black font-mono tabular-nums leading-tight ${
                  metrics.stoppedMachinesCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-zinc-100'
                }`}
              >
                {metrics.stoppedMachinesCount}
              </span>
              <span className="text-[10.5px] font-mono tabular-nums font-bold text-slate-500 dark:text-zinc-400">
                {showFinance && metrics.activeHourlyLossDh > 0
                  ? `(${metrics.activeHourlyLossDh.toLocaleString('fr-FR')} ${currencySymbol}/h)`
                  : 'équip.'}
              </span>
            </div>
          </div>
        </div>
        <span
          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border shrink-0 ${
            isStoppedActive
              ? 'bg-rose-600 text-white border-rose-600'
              : metrics.stoppedMachinesCount > 0
                ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-500/30'
                : 'bg-slate-50 dark:bg-white/5 text-emerald-700 dark:text-emerald-400 border-slate-200/80 dark:border-zinc-700/80'
          }`}
        >
          {isStoppedActive ? 'Filtré' : metrics.stoppedMachinesCount > 0 ? 'Filtrer' : 'RAS'}
        </span>
      </button>

      {/* 2. Bad Actors & Santé Critique */}
      <button
        type="button"
        onClick={onToggleBadActors}
        data-testid="machines-cockpit-bad-actors"
        className={`group p-3.5 rounded-2xl border text-left transition-all duration-200 flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 ${
          isBadActorsActive
            ? 'bg-amber-50/85 dark:bg-amber-500/15 border-amber-500 dark:border-amber-400/70 ring-2 ring-amber-500/20 shadow-sm'
            : 'bg-white dark:bg-[#131317] hover:bg-slate-50/80 dark:hover:bg-white/[0.04] border-slate-200/90 dark:border-zinc-800 hover:border-amber-300/80 dark:hover:border-amber-500/40 shadow-2xs hover:shadow-xs'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl nexus-icon-box flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform duration-200">
            <Flame
              className={`w-4 h-4 ${
                metrics.badActorsCount > 0 || isBadActorsActive
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-amber-600/80 dark:text-amber-400/80'
              }`}
            />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider truncate text-slate-500 dark:text-zinc-400">
              {showFinance ? 'Bad Actors & Alertes BER' : 'Bad Actors & Santé Critique'}
            </div>
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span
                className={`text-lg font-black font-mono tabular-nums leading-tight ${
                  metrics.badActorsCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-900 dark:text-zinc-100'
                }`}
              >
                {metrics.badActorsCount}
              </span>
              <span className="text-[10.5px] font-mono tabular-nums font-bold text-slate-500 dark:text-zinc-400">
                {showFinance
                  ? `(${
                      metrics.badActorsEconomicImpact12m > 0
                        ? formatCurrency(metrics.badActorsEconomicImpact12m, { decimals: 0 })
                        : 'TCO 12m'
                    })`
                  : '(Santé / Pannes)'}
              </span>
            </div>
          </div>
        </div>
        <span
          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border shrink-0 ${
            isBadActorsActive
              ? 'bg-amber-600 text-white border-amber-600'
              : metrics.badActorsCount > 0
                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30'
                : 'bg-slate-50 dark:bg-white/5 text-emerald-700 dark:text-emerald-400 border-slate-200/80 dark:border-zinc-700/80'
          }`}
        >
          {isBadActorsActive ? 'Filtré' : metrics.badActorsCount > 0 ? 'Analyser' : 'Sain'}
        </span>
      </button>

      {/* 3. BT Ouverts & Préventif à Exécuter */}
      <button
        type="button"
        onClick={onToggleMaintDue}
        data-testid="machines-cockpit-maint-due"
        className={`group p-3.5 rounded-2xl border text-left transition-all duration-200 flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 ${
          isMaintDueActive
            ? 'bg-orange-50/85 dark:bg-orange-500/15 border-orange-500 dark:border-orange-400/70 ring-2 ring-orange-500/20 shadow-sm'
            : 'bg-white dark:bg-[#131317] hover:bg-slate-50/80 dark:hover:bg-white/[0.04] border-slate-200/90 dark:border-zinc-800 hover:border-orange-300/80 dark:hover:border-orange-500/40 shadow-2xs hover:shadow-xs'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl nexus-icon-box flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform duration-200">
            <Wrench
              className={`w-4 h-4 ${
                metrics.maintDueMachinesCount > 0 || isMaintDueActive
                  ? 'text-orange-600 dark:text-orange-400'
                  : 'text-orange-600/80 dark:text-orange-400/80'
              }`}
            />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider truncate text-slate-500 dark:text-zinc-400">
              BT Ouverts / PM en Cours
            </div>
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span
                className={`text-lg font-black font-mono tabular-nums leading-tight ${
                  metrics.maintDueMachinesCount > 0
                    ? 'text-orange-600 dark:text-orange-400'
                    : 'text-slate-900 dark:text-zinc-100'
                }`}
              >
                {metrics.maintDueMachinesCount}
              </span>
              <span className="text-[10.5px] font-mono tabular-nums font-bold text-slate-500 dark:text-zinc-400">
                ({metrics.totalOpenBtsCount} BT ouverts)
              </span>
            </div>
          </div>
        </div>
        <span
          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border shrink-0 ${
            isMaintDueActive
              ? 'bg-orange-600 text-white border-orange-600'
              : metrics.maintDueMachinesCount > 0
                ? 'bg-orange-50 dark:bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-200/80 dark:border-orange-500/30'
                : 'bg-slate-50 dark:bg-white/5 text-slate-600 dark:text-zinc-400 border-slate-200/80 dark:border-zinc-700/80'
          }`}
        >
          {isMaintDueActive ? 'Filtré' : 'Suivre'}
        </span>
      </button>

      {/* 4. Fiches Incomplètes (Onboarding Usine) */}
      <button
        type="button"
        onClick={onToggleIncompleteSetup}
        data-testid="machines-cockpit-incomplete"
        className={`group p-3.5 rounded-2xl border text-left transition-all duration-200 flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
          isIncompleteActive
            ? 'bg-accent-subtle border-accent-main ring-2 ring-accent/25 shadow-sm'
            : 'bg-white dark:bg-[#131317] hover:bg-slate-50/80 dark:hover:bg-white/[0.04] border-slate-200/90 dark:border-zinc-800 hover-accent-border shadow-2xs hover:shadow-xs'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl nexus-icon-box flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform duration-200">
            <ClipboardList className="w-4 h-4 text-accent-main" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider truncate text-slate-500 dark:text-zinc-400">
              {incompleteSubtitle}
            </div>
            <div className="text-lg font-black font-mono tabular-nums leading-tight text-slate-900 dark:text-zinc-100">
              {metrics.incompleteSetupCount}{' '}
              <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                machine(s)
              </span>
            </div>
          </div>
        </div>
        <span
          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border shrink-0 ${
            isIncompleteActive
              ? 'bg-accent-main text-white border-accent-main'
              : metrics.incompleteSetupCount > 0
                ? 'bg-accent-subtle text-accent-main border-accent-subtle'
                : 'bg-slate-50 dark:bg-white/5 text-emerald-700 dark:text-emerald-400 border-slate-200/80 dark:border-zinc-700/80'
          }`}
        >
          {isIncompleteActive ? 'Filtré' : metrics.incompleteSetupCount > 0 ? 'Compléter' : '100%'}
        </span>
      </button>
    </div>
  );
}
