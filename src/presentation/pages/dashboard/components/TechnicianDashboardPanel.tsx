import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Plus,
  Wrench,
} from 'lucide-react';
import SortieEntreeIcon from '../../../components/common/SortieEntreeIcon';
import type { buildTechnicianDashboardScope } from '../../../../core/security/technicianScope';

export type TechnicianDashboardScope = ReturnType<typeof buildTechnicianDashboardScope>;

export interface TechnicianDashboardPanelProps {
  techScope: TechnicianDashboardScope;
  correctiveInterventions: Array<{ statut?: string }>;
  onNavigateToPreventive?: () => void;
  onNavigateToCorrective?: (tabId?: string) => void;
  onNavigateToSortie?: () => void;
  t: (key: string) => string;
}

export function TechnicianDashboardPanel({
  techScope,
  correctiveInterventions,
  onNavigateToPreventive,
  onNavigateToCorrective,
  onNavigateToSortie,
  t,
}: TechnicianDashboardPanelProps) {
  const openDiCount = (correctiveInterventions || []).filter((i) => {
    const st = String(i?.statut || '').trim().toUpperCase();
    return st === 'DEMANDE' || st === 'DEMANDE_CREEE';
  }).length;

  return (
    <div className="space-y-6">
      {/* Technician Shift KPIs (4 Scoped Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Mes Tâches Préventives (Focal Accent KPI) */}
        <button
          type="button"
          onClick={onNavigateToPreventive}
          className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md hover:-translate-y-0.5 hover-accent-border transition-all duration-200 relative overflow-hidden group cursor-pointer flex flex-col justify-between text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          <div className="w-full">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10.5px] font-extrabold text-slate-500 uppercase tracking-wider">
                {t('dashboard.tech.myPreventiveTasks')}
              </span>
              <div className="w-9 h-9 rounded-xl bg-accent-subtle flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Calendar className="w-5 h-5 text-accent-main" />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-slate-900 font-mono tabular-nums tracking-tight group-hover-accent-text transition-colors">
                {techScope.overdueTasks.length + techScope.todoTasks.length}
              </span>
              <span className="text-xs font-bold text-slate-400 font-mono">
                {t('dashboard.tech.toProcess')}
              </span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
              <span
                className={`px-2 py-0.5 rounded font-bold text-[10px] font-mono border ${
                  techScope.overdueTasks.length > 0
                    ? 'bg-rose-100 text-rose-800 border-rose-200/80'
                    : 'bg-slate-100 text-slate-700 border-slate-200/80'
                }`}
              >
                {techScope.overdueTasks.length} {t('dashboard.tech.overdue')}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px] font-mono border border-slate-200/80">
                {techScope.thisWeekTasks.length} {t('dashboard.tech.weekShort')} {techScope.currentWeekKey}
              </span>
              {techScope.needsClarificationPreventive?.length > 0 && (
                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-900 font-bold text-[10px] font-mono border border-rose-200 animate-pulse">
                  {techScope.needsClarificationPreventive.length} {t('dashboard.tech.toClarify')}
                </span>
              )}
              {techScope.pendingValidationPreventive?.length > 0 && (
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px] font-mono border border-amber-200">
                  {techScope.pendingValidationPreventive.length} {t('dashboard.tech.pendingValidation')}
                </span>
              )}
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 w-full flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-medium">{t('dashboard.tech.totalAssigned')}</span>
            <span className="font-mono tabular-nums font-bold text-accent-main">
              {techScope.myPreventiveTasks.length} {t('dashboard.tech.tasksCount')} ({techScope.doneTasks.length}{' '}
              {t('dashboard.tech.doneCount')})
            </span>
          </div>
        </button>

        {/* 2. Mes Ordres de Travail Correctifs Ouverts */}
        <button
          type="button"
          onClick={() => onNavigateToCorrective?.('corrective_bt')}
          className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md hover:-translate-y-0.5 hover-accent-border transition-all duration-200 relative overflow-hidden group cursor-pointer flex flex-col justify-between text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          <div className="w-full">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10.5px] font-extrabold text-slate-500 uppercase tracking-wider">
                {t('dashboard.tech.myOpenInterventions')}
              </span>
              <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200/80 text-slate-600 group-hover-accent-icon flex items-center justify-center shrink-0 group-hover:scale-105 transition-all">
                <Wrench className="w-5 h-5" />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-slate-900 font-mono tabular-nums tracking-tight group-hover-accent-text transition-colors">
                {techScope.openCorrective.length}
              </span>
              <span className="text-xs font-bold text-slate-400 font-mono">
                {t('dashboard.tech.openUnit')}
              </span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
              <span
                className={`px-2 py-0.5 rounded font-bold text-[10px] font-mono border ${
                  techScope.liveCorrective.length > 0
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200/80'
                    : 'bg-slate-100 text-slate-700 border-slate-200/80'
                }`}
              >
                {techScope.liveCorrective.length} {t('dashboard.tech.inProgress')}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px] font-mono border border-slate-200/80">
                {techScope.plannedBtCorrective.length} {t('dashboard.tech.plannedBt')}
              </span>
              {techScope.pendingValidationCorrective?.length > 0 && (
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px] font-mono border border-amber-200">
                  {techScope.pendingValidationCorrective.length} {t('dashboard.tech.pendingValidation')}
                </span>
              )}
              {techScope.needsClarificationCorrective?.length > 0 && (
                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-900 font-bold text-[10px] font-mono border border-rose-200 animate-pulse">
                  {techScope.needsClarificationCorrective.length} {t('dashboard.tech.toClarify')}
                </span>
              )}
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 w-full flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-medium">{t('dashboard.tech.closedByMe')}</span>
            <span className="font-mono tabular-nums font-bold text-slate-700">
              {techScope.closedCorrective.length} {t('dashboard.tech.reportsUnit')}
            </span>
          </div>
        </button>

        {/* 3. Mes Exécutions Préventives */}
        <button
          type="button"
          onClick={onNavigateToPreventive}
          className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md hover:-translate-y-0.5 hover-accent-border transition-all duration-200 relative overflow-hidden group cursor-pointer flex flex-col justify-between text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          <div className="w-full">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10.5px] font-extrabold text-slate-500 uppercase tracking-wider">
                {t('dashboard.tech.myValidatedExecutions')}
              </span>
              <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200/80 text-slate-600 group-hover-accent-icon flex items-center justify-center shrink-0 group-hover:scale-105 transition-all">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-slate-900 font-mono tabular-nums tracking-tight group-hover-accent-text transition-colors">
                {techScope.myPreventiveExecutions.length}
              </span>
              <span className="text-xs font-bold text-slate-400 font-mono">
                {t('dashboard.tech.historyUnit')}
              </span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold text-[10px] font-mono border border-emerald-200/80">
                {techScope.doneTasks.length} {t('dashboard.tech.tasksMarkedDone')}
              </span>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 w-full flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-medium">{t('dashboard.tech.traceability')}</span>
            <span className="font-mono font-bold text-slate-700">
              {t('dashboard.tech.personalRegistry')}
            </span>
          </div>
        </button>

        {/* 4. Mes Sorties PDR & Mouvements */}
        <button
          type="button"
          onClick={onNavigateToSortie}
          className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md hover:-translate-y-0.5 hover-accent-border transition-all duration-200 relative overflow-hidden group cursor-pointer flex flex-col justify-between text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          <div className="w-full">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10.5px] font-extrabold text-slate-500 uppercase tracking-wider">
                {t('dashboard.tech.myMovementsSpares')}
              </span>
              <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200/80 text-slate-600 group-hover-accent-icon flex items-center justify-center shrink-0 group-hover:scale-105 transition-all">
                <SortieEntreeIcon className="w-5 h-5" />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-slate-900 font-mono tabular-nums tracking-tight group-hover-accent-text transition-colors">
                {techScope.myMouvements.length}
              </span>
              <span className="text-xs font-bold text-slate-400 font-mono">
                {t('dashboard.tech.validatedVouchers')}
              </span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 font-bold text-[10px] font-mono border border-rose-200/80">
                -{techScope.totalMySortiePieces} {t('dashboard.tech.piecesIssued')}
              </span>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 w-full flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-medium">{t('dashboard.tech.storeRegistry')}</span>
            <span className="font-mono font-bold text-slate-700">
              {t('dashboard.tech.viewMyVouchers')}
            </span>
          </div>
        </button>
      </div>

      {/* Scoped Maintenance Corrective Hub for Technician */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 md:p-6 space-y-4 relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-700 shrink-0">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-base font-black text-slate-900 tracking-tight">
                  {t('dashboard.tech.fieldCorrectiveHub')} · {techScope.badgeLabel}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-accent-badge tracking-wider font-mono">
                  {t('dashboard.tech.myInterventionsBadge')}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
                {t('dashboard.tech.fieldCorrectiveDesc')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => onNavigateToCorrective?.('corrective_bt')}
              className="px-4 py-2 rounded-xl text-xs font-bold btn-primary-accent shadow-xs hover:shadow-md transition-all flex items-center gap-2 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>{t('dashboard.tech.openMyBt')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => onNavigateToCorrective?.('corrective_di')}
            className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 hover-accent-surface text-left transition-all group cursor-pointer shadow-2xs hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <div className="text-[10px] font-bold text-slate-400 uppercase">
              {t('dashboard.tech.step1Requests')}
            </div>
            <div className="text-xs font-black text-slate-800 group-hover-accent-text flex items-center justify-between mt-0.5 transition-colors">
              <span>{t('dashboard.tech.reportDi')}</span>
              <span
                className={`text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded border ${
                  openDiCount > 0
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {openDiCount}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateToCorrective?.('corrective_bt')}
            className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 hover-accent-surface text-left transition-all group cursor-pointer shadow-2xs hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <div className="text-[10px] font-bold text-slate-400 uppercase">
              {t('dashboard.tech.step2MyBt')}
            </div>
            <div className="text-xs font-black text-slate-800 group-hover-accent-text flex items-center justify-between mt-0.5 transition-colors">
              <span>{t('dashboard.tech.assignedBt')}</span>
              <span className="text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200">
                {techScope.plannedBtCorrective.length}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateToCorrective?.('corrective_live')}
            className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 hover-accent-surface text-left transition-all group cursor-pointer shadow-2xs hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <div className="text-[10px] font-bold text-slate-400 uppercase">
              {t('dashboard.tech.step3LiveTimer')}
            </div>
            <div className="text-xs font-black text-slate-800 group-hover-accent-text flex items-center justify-between mt-0.5 transition-colors">
              <span>{t('dashboard.tech.myLive')}</span>
              <span
                className={`text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded border ${
                  techScope.liveCorrective.length > 0
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {techScope.liveCorrective.length} {t('dashboard.tech.inProgress')}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateToCorrective?.('corrective_cloture')}
            className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 hover-accent-surface text-left transition-all group cursor-pointer shadow-2xs hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <div className="text-[10px] font-bold text-slate-400 uppercase">
              {t('dashboard.tech.step4MyReports')}
            </div>
            <div className="text-xs font-black text-slate-800 group-hover-accent-text flex items-center justify-between mt-0.5 transition-colors">
              <span>{t('dashboard.tech.closedLabel')}</span>
              <span className="text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200">
                {techScope.closedCorrective.length}
              </span>
            </div>
          </button>
        </div>
      </div>

      {/* Two-Column Technician Operational Workboard: Preventive Tasks & Open Corrective WOs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Mes Tâches Préventives Prioritaires */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 md:p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4 text-slate-600" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-slate-900 tracking-tight">
                  Mes Tâches Préventives (Retard · Sem. {techScope.currentWeekKey} · À faire)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Filtrées sur votre profil ({techScope.badgeLabel})
                </p>
              </div>
            </div>
            {onNavigateToPreventive && (
              <button
                type="button"
                onClick={onNavigateToPreventive}
                className="text-xs font-bold text-accent-main hover-accent-link inline-flex items-center gap-1 cursor-pointer rounded-lg px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <span>Planning</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {techScope.priorityTasks.length > 0 ? (
            <div className="space-y-2.5">
              {techScope.priorityTasks.slice(0, 8).map((task, idx) => {
                const isClarify =
                  task.validation_status === 'NEEDS_CLARIFICATION' || task.etat === 'À clarifier';
                const isPendingVal =
                  task.validation_status === 'PENDING_VALIDATION' ||
                  task.etat === 'En attente validation';
                const isLate = task.etat === 'En retard';
                const isDone = task.etat === 'Fait';
                const isThisWeek =
                  !isDone &&
                  ((task.planning && Boolean(task.planning[techScope.currentWeekKey])) ||
                    String(task.semaine_cible || '').toUpperCase() === techScope.currentWeekKey);

                return (
                  <div
                    key={`tech-prv-${task.id ?? idx}`}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs transition ${
                      isClarify || isLate
                        ? 'bg-rose-50/40 border-rose-200/90'
                        : isPendingVal
                        ? 'bg-amber-50/40 border-amber-200/90'
                        : 'bg-slate-50/80 border-slate-200/80'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200 text-[11px]">
                          {task.id_machine || 'MACHINE'}
                        </span>
                        {isClarify ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-900 border border-rose-300 animate-pulse">
                            À CLARIFIER
                          </span>
                        ) : isPendingVal ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                            À VALIDER
                          </span>
                        ) : isLate ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            En retard
                          </span>
                        ) : isThisWeek ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-accent-badge">
                            Semaine {techScope.currentWeekKey}
                          </span>
                        ) : isDone ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            Fait
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                            {task.etat || 'À faire'}
                          </span>
                        )}
                        {task.frequence && (
                          <span className="text-[10px] font-mono text-slate-500">
                            • {task.frequence}
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-slate-800 truncate">
                        {task.composant || task.action_libelle || 'Contrôle préventif'}
                      </div>
                      {isClarify && task.validation_note && (
                        <div className="text-[10.5px] text-rose-700 font-semibold truncate">
                          Motif : « {task.validation_note} »
                        </div>
                      )}
                    </div>

                    {onNavigateToPreventive && (
                      <button
                        type="button"
                        onClick={onNavigateToPreventive}
                        className={`px-2.5 py-1.5 rounded-xl font-bold text-[11px] shrink-0 cursor-pointer transition ${
                          isClarify
                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                            : 'btn-subtle-accent'
                        }`}
                      >
                        {isClarify ? 'Corriger' : 'Traiter'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-6 rounded-xl bg-slate-50/80 border border-slate-200/80 text-center space-y-1.5">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <div className="text-xs font-bold text-slate-800">Aucune tâche préventive assignée</div>
              <p className="text-[11px] text-slate-500">
                Votre liste de maintenance préventive est à jour pour {techScope.badgeLabel}.
              </p>
            </div>
          )}
        </div>

        {/* Right: Mes Ordres de Travail & Interventions Correctives Ouvertes */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 md:p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
                <Wrench className="w-4 h-4 text-slate-600" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-slate-900 tracking-tight">
                  Mes Bons de Travail & Interventions Ouvertes ({techScope.openCorrective.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Ordres de travail en cours ou planifiés à votre nom
                </p>
              </div>
            </div>
            {onNavigateToCorrective && (
              <button
                type="button"
                onClick={() => onNavigateToCorrective('corrective_bt')}
                className="text-xs font-bold text-accent-main hover-accent-link inline-flex items-center gap-1 cursor-pointer rounded-lg px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <span>Voir BT</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {techScope.openCorrective.length > 0 ? (
            <div className="space-y-2.5">
              {techScope.openCorrective.slice(0, 8).map((bt, idx) => {
                const isLive = bt.statut === 'EN_COURS';
                const isPendingVal = bt.validation_status === 'PENDING_VALIDATION';
                const isClarif =
                  bt.validation_status === 'NEEDS_CLARIFICATION' ||
                  bt.validation_status === 'REJECTED';
                return (
                  <div
                    key={`tech-bt-${bt.id ?? idx}`}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs transition ${
                      isClarif
                        ? 'bg-rose-50/50 border-rose-300/90'
                        : isPendingVal
                        ? 'bg-amber-50/40 border-amber-200/90'
                        : isLive
                        ? 'bg-emerald-50/40 border-emerald-200/90'
                        : 'bg-slate-50/80 border-slate-200/80'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200 text-[11px]">
                          {bt.code_machine || 'MACHINE'}
                        </span>
                        {bt.num_bt && (
                          <span className="font-mono text-[10.5px] font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                            {bt.num_bt}
                          </span>
                        )}
                        {isClarif ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-rose-100 text-rose-900 border border-rose-300">
                            {bt.validation_status === 'REJECTED' ? 'REJETÉ' : 'À CLARIFIER'}
                          </span>
                        ) : isPendingVal ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-amber-100 text-amber-900 border border-amber-300">
                            À VALIDER
                          </span>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono ${
                              isLive
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            {bt.statut || 'OUVERT'}
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-slate-800 truncate">
                        {bt.anomalie || bt.travail_a_faire || 'Intervention corrective'}
                      </div>
                      {isClarif && bt.validation_note && (
                        <div className="text-[11px] font-semibold text-rose-800 bg-white/80 px-2 py-1 rounded-lg border border-rose-200 mt-1">
                          Note responsable : {bt.validation_note}
                        </div>
                      )}
                    </div>

                    {onNavigateToCorrective && (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateToCorrective(
                            isClarif || isLive ? 'corrective_live' : 'corrective_bt'
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-xl font-bold text-[11px] shrink-0 cursor-pointer transition ${
                          isClarif
                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                            : 'btn-subtle-accent'
                        }`}
                      >
                        {isClarif ? 'Corriger' : isLive ? 'Chrono Live' : 'Ouvrir BT'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-6 rounded-xl bg-slate-50/80 border border-slate-200/80 text-center space-y-1.5">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <div className="text-xs font-bold text-slate-800">
                Aucune intervention corrective ouverte
              </div>
              <p className="text-[11px] text-slate-500">
                Aucun bon de travail en attente pour {techScope.badgeLabel}.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Two-Column Technician Recent Activity: Executions & Movements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 md:p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4 text-slate-600" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-slate-900 tracking-tight">
                  Mes Dernières Exécutions Préventives
                </h3>
                <p className="text-[11px] text-slate-500">
                  Historique d’exécution enregistré à votre matricule
                </p>
              </div>
            </div>
          </div>

          {techScope.myPreventiveExecutions.length > 0 ? (
            <div className="space-y-2">
              {techScope.myPreventiveExecutions.slice(0, 5).map((ex, idx) => (
                <div
                  key={`tech-ex-${ex.id ?? idx}`}
                  className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 flex items-center justify-between text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200 text-[10.5px]">
                        {ex.id_machine || 'MACHINE'}
                      </span>
                      <span className="font-bold text-slate-800 truncate">
                        {ex.composant || ex.action_libelle || 'Exécution préventive'}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-slate-400 font-mono">
                      {ex.date_execution || ex.date_realisation || ex.periodMonth || 'Date N/A'}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-mono font-bold text-[10px] border border-emerald-200 shrink-0">
                    Validé
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-slate-400 text-center py-5">
              Aucune exécution préventive enregistrée pour votre profil.
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 md:p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
                <SortieEntreeIcon className="w-4 h-4 text-slate-600" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-slate-900 tracking-tight">
                  Mes Derniers Mouvements Magasin
                </h3>
                <p className="text-[11px] text-slate-500">Vos sorties et mouvements PDR récents</p>
              </div>
            </div>
            {onNavigateToSortie && (
              <button
                type="button"
                onClick={onNavigateToSortie}
                className="text-xs font-bold text-accent-main hover-accent-link inline-flex items-center gap-1 cursor-pointer rounded-lg px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Sortie</span>
              </button>
            )}
          </div>

          {techScope.myMouvements.length > 0 ? (
            <div className="space-y-2">
              {techScope.myMouvements.slice(0, 5).map((m, idx) => {
                const isSortie = String(m.type || '').toLowerCase().includes('sort');
                return (
                  <div
                    key={`tech-mvt-${m.id ?? idx}`}
                    className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 flex items-center justify-between text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.2 rounded-full font-mono ${
                            isSortie
                              ? 'bg-rose-100 text-rose-800 border border-rose-200'
                              : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          }`}
                        >
                          {m.type}
                        </span>
                        <span className="font-mono font-bold text-slate-900">{m.ref}</span>
                      </div>
                      <div className="text-[11px] text-slate-600 truncate">
                        {m.designation || 'Article'}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {m.code_bon || 'Bon'} • {m.date}{' '}
                        {m.id_machine_registered ? `• ${m.id_machine_registered}` : ''}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums font-black text-sm shrink-0">
                      {isSortie ? (
                        <span className="text-rose-600">-{m.quantite}</span>
                      ) : (
                        <span className="text-emerald-600">+{m.quantite}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-slate-400 text-center py-5">
              Aucun mouvement de stock enregistré sous votre nom.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
