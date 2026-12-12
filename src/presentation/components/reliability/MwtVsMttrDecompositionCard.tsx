import { Clock, Hourglass, Wrench, Activity, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { MwtVsMttrReport } from '../../../domain/reliability/maintenanceWorkloadAndMwtService';

function formatMins(mins: number | null): string {
  if (mins === null || !Number.isFinite(mins)) return '—';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${h}h`;
}

interface MwtVsMttrDecompositionCardProps {
  report: MwtVsMttrReport;
}

export default function MwtVsMttrDecompositionCard({ report }: MwtVsMttrDecompositionCardProps) {
  const diagnosisBanner = (() => {
    switch (report.diagnosis) {
      case 'REACTIVE_BOTTLENECK':
        return {
          tone: 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300',
          icon: AlertTriangle,
          title: 'Goulot de Réactivité (MWT élevé)',
          text: `Le temps d’attente avant prise en charge représente ${report.waitingSharePct}% du temps d’intervention. Optimisez le dispatch, l’astreinte ou l’accès PDR avant d’incriminer la vitesse technique.`,
        };
      case 'REPAIR_COMPLEXITY':
        return {
          tone: 'bg-blue-500/10 border-blue-500/30 text-blue-800 dark:text-blue-300',
          icon: Wrench,
          title: 'Complexité Technique Dominante (MTTR élevé)',
          text: 'La prise en charge est réactive mais la réparation active est longue (> 2h). Renforcez les gammes opératoires, outillages dédiés et kits PDR pré-préparés.',
        };
      case 'BALANCED':
        return {
          tone: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300',
          icon: CheckCircle2,
          title: 'Équilibre Réactivité / Réparation maîtrisé',
          text: 'Le ratio entre attente prise en charge (MWT) et réparation active (MTTR) reste conforme aux standards EN 13306.',
        };
      default:
        return {
          tone: 'bg-slate-100 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300',
          icon: Activity,
          title: 'Horodatage DI → Début Intervention partiel',
          text: 'Renseignez l’heure de demande et l’heure de début d’intervention sur vos BT pour décomposer automatiquement MWT (réactivité) et MTTR (réparation).',
        };
    }
  })();

  const DiagIcon = diagnosisBanner.icon;

  return (
    <div
      data-testid="mwt-vs-mttr-card"
      className="bg-white dark:bg-slate-900/95 rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-xs space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-200/80 dark:border-blue-800/60 flex items-center justify-center text-blue-700 dark:text-blue-400 shrink-0">
            <Hourglass className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-slate-100">
              Décomposition EN 13306 : MWT (Réactivité) vs MTTR (Réparation)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Sépare le temps d&apos;attente avant intervention (MWT) du temps de réparation technique active (MTTR) dans le temps d&apos;arrêt global (MDT).
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[10.5px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
          {report.totalAnalyzed} BT analysés · {report.mwtSampleCount} MWT mesurés
        </span>
      </div>

      {/* 3 Core EN 13306 Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50">
          <div className="flex items-center justify-between text-[10.5px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
            <span>MWT — Temps de Réponse</span>
            <Hourglass className="w-3.5 h-3.5" />
          </div>
          <div className="text-2xl font-black font-mono text-slate-900 dark:text-white mt-1.5">
            {formatMins(report.avgMwtMinutes)}
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
            DI créée → Début prise en charge terrain
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-800/50">
          <div className="flex items-center justify-between text-[10.5px] font-extrabold uppercase tracking-wider text-blue-800 dark:text-blue-300">
            <span>MTTR — Réparation Active</span>
            <Wrench className="w-3.5 h-3.5" />
          </div>
          <div className="text-2xl font-black font-mono text-slate-900 dark:text-white mt-1.5">
            {formatMins(report.avgMttrMinutes)}
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
            Temps technique effectif de remise en service
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700/80">
          <div className="flex items-center justify-between text-[10.5px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            <span>MDT — Arrêt Moyen Global</span>
            <Clock className="w-3.5 h-3.5" />
          </div>
          <div className="text-2xl font-black font-mono text-slate-900 dark:text-white mt-1.5">
            {formatMins(report.avgMdtMinutes)}
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
            MWT + MTTR
            {report.avgLogisticDelayMinutes && report.avgLogisticDelayMinutes > 0
              ? ` + ${formatMins(report.avgLogisticDelayMinutes)} logistique/PDR`
              : ' (indisponibilité totale)'}
          </p>
        </div>
      </div>

      {/* Split Ratio Bar */}
      {report.waitingSharePct !== null && report.repairSharePct !== null && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span className="text-amber-700 dark:text-amber-400">
              Part Réactivité / Attente (MWT) : {report.waitingSharePct}%
            </span>
            <span className="text-blue-700 dark:text-blue-400">
              Part Réparation Active (MTTR) : {report.repairSharePct}%
            </span>
          </div>
          <div className="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
            <div
              className="h-full bg-amber-500 transition-all duration-500"
              style={{ width: `${report.waitingSharePct}%` }}
            />
            <div
              className="h-full bg-blue-600 transition-all duration-500"
              style={{ width: `${report.repairSharePct}%` }}
            />
          </div>
        </div>
      )}

      {/* Executive Diagnosis */}
      <div className={`p-3.5 rounded-2xl border flex items-start gap-3 text-xs ${diagnosisBanner.tone}`}>
        <DiagIcon className="w-4 h-4 shrink-0 mt-0.5" />
        <div>
          <div className="font-black">{diagnosisBanner.title}</div>
          <p className="opacity-90 mt-0.5 text-[11.5px] leading-relaxed">{diagnosisBanner.text}</p>
        </div>
      </div>

      {/* Breakdown by Priority */}
      {report.byPriority.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-[10.5px] uppercase text-slate-400">
                <th className="py-2 pr-3 font-bold">Priorité</th>
                <th className="py-2 px-3 font-bold">BT</th>
                <th className="py-2 px-3 font-bold">MWT Moyen</th>
                <th className="py-2 px-3 font-bold">MTTR Moyen</th>
                <th className="py-2 pl-3 font-bold">MDT Moyen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono">
              {report.byPriority.map((row) => (
                <tr key={row.priority}>
                  <td className="py-2 pr-3 font-sans font-bold text-slate-800 dark:text-slate-200">
                    {row.priority}
                  </td>
                  <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{row.count}</td>
                  <td className="py-2 px-3 text-amber-700 dark:text-amber-400 font-bold">
                    {formatMins(row.avgMwtMinutes)}
                  </td>
                  <td className="py-2 px-3 text-blue-700 dark:text-blue-400 font-bold">
                    {formatMins(row.avgMttrMinutes)}
                  </td>
                  <td className="py-2 pl-3 text-slate-800 dark:text-slate-200">
                    {formatMins(row.avgMdtMinutes)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
