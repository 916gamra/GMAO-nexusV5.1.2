import { useMemo, useState } from 'react';
import { CalendarRange, ChevronDown, ChevronUp, Clock, Users, Layers } from 'lucide-react';
import { computeAnnualPreventiveWorkload } from '../../../../domain/reliability/maintenanceWorkloadAndMwtService';
import type { IMachine } from '../../../../types/domain';
import type { PreventiveTaskItem } from '../../../../types/store';

interface PreventiveAnnualWorkloadCardProps {
  tasks: PreventiveTaskItem[];
  machines: IMachine[];
}

export default function PreventiveAnnualWorkloadCard({
  tasks,
  machines,
}: PreventiveAnnualWorkloadCardProps) {
  const [expanded, setExpanded] = useState(false);

  const report = useMemo(
    () => computeAnnualPreventiveWorkload(tasks || [], machines || [], { hoursPerFteYear: 1600 }),
    [tasks, machines]
  );

  return (
    <section
      data-testid="preventive-annual-workload-card"
      className="bg-white dark:bg-slate-900/95 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-xs space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center text-indigo-700 dark:text-indigo-400 shrink-0">
            <CalendarRange className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-900 dark:text-slate-100">
                Charge Préventive Annuelle & Dimensionnement ETP
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono tabular-nums font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                Base 1 600 h/an = 1 ETP
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              Projection de capacité requise sur les {report.activeTasksCount} tâche(s) préventives actives
              {report.meterOnlyTasksCount > 0
                ? ` (${report.meterOnlyTasksCount} déclenchée(s) uniquement au compteur)`
                : ''}
              .
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-4 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 text-xs">
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400">Charge / An</div>
              <div className="font-mono tabular-nums font-black text-slate-900 dark:text-white flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-indigo-500" />
                {report.annualHours.toLocaleString()} h
              </div>
            </div>
            <div className="h-7 w-px bg-slate-200 dark:bg-slate-700" />
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400">Charge / Semaine</div>
              <div className="font-mono tabular-nums font-black text-slate-900 dark:text-white">
                {report.weeklyHours.toLocaleString()} h/S
              </div>
            </div>
            <div className="h-7 w-px bg-slate-200 dark:bg-slate-700" />
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400">Effectif Requis</div>
              <div className="font-mono tabular-nums font-black text-indigo-700 dark:text-indigo-400 flex items-center gap-1">
                <Users className="w-3.5 h-3.5" />
                {report.estimatedFte.toFixed(2)} ETP
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{expanded ? 'Masquer ventilation' : 'Ventilation'}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          {/* By Frequency */}
          <div className="space-y-2">
            <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 tabular-nums">
              Par Fréquence ({report.annualExecutions.toLocaleString()} passages/an)
            </h3>
            {report.byFrequency.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune tâche calendaire active.</p>
            ) : (
              <div className="space-y-2">
                {report.byFrequency.map((b) => (
                  <div key={b.label} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                        {b.label}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] font-bold text-slate-900 dark:text-slate-100 shrink-0">
                        {b.annualHours} h ({b.sharePct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-500"
                        style={{ width: `${Math.min(100, b.sharePct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* By Zone */}
          <div className="space-y-2">
            <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Par Zone Atelier
            </h3>
            {report.byZone.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune zone affectée.</p>
            ) : (
              <div className="space-y-2">
                {report.byZone.slice(0, 6).map((z) => (
                  <div key={z.zone} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                        {z.zone}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] font-bold text-slate-900 dark:text-slate-100 shrink-0">
                        {z.annualHours} h ({z.taskCount} tâches)
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-500"
                        style={{ width: `${Math.min(100, z.sharePct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top Machines */}
          <div className="space-y-2">
            <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Top Machines (Charge Préventive)
            </h3>
            {report.topMachines.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune machine liée.</p>
            ) : (
              <div className="space-y-1.5">
                {report.topMachines.map((m) => (
                  <div
                    key={m.machineCode}
                    className="flex items-center justify-between gap-2 text-xs py-1 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-blue-700 dark:text-blue-400 mr-1.5">
                        {m.machineCode}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300 truncate">{m.machineName}</span>
                    </div>
                    <span className="font-mono tabular-nums font-black text-slate-900 dark:text-slate-100 shrink-0">
                      {m.annualHours} h/an
                    </span>
                  </div>
                ))}
              </div>
            )}
            {report.defaultedDurationCount > 0 && (
              <p className="text-[10.5px] text-slate-400 pt-1">
                * {report.defaultedDurationCount} tâche(s) sans durée estimée explicite évaluées sur une base standard de 30 min.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
