import React, { useMemo, useState } from 'react';
import {
  Zap,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Wrench,
} from 'lucide-react';
import {
  buildEnergyDriftInspectionDiPayload,
  evaluateFleetEnergyEfficiency,
  type MachineEnergyEfficiencyReport,
} from '../../../../domain/services/EnergyEfficiencyService';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { useAuth } from '../../../../context/AuthContext';
import type { IMachine } from '../../../../types/domain';
import type { IMeterReading } from '../../../../types/meter';

interface EnergyEfficiencyPanelProps {
  machines: IMachine[];
  meterReadings: IMeterReading[];
  canExecute?: boolean;
  showToast?: ((message: string, type?: 'success' | 'warning' | 'error' | 'info') => void) | null;
}

export const EnergyEfficiencyPanel: React.FC<EnergyEfficiencyPanelProps> = ({
  machines = [],
  meterReadings = [],
  canExecute = false,
  showToast = null,
}) => {
  const { user } = useAuth();
  const compTemplates = useGmaoStore((s) => s.compTemplates) || [];
  const handleAddDemandeIntervention = useGmaoStore((s) => s.handleAddDemandeIntervention);
  const [isExpanded, setIsExpanded] = useState(false);

  const fleetSummary = useMemo(
    () =>
      evaluateFleetEnergyEfficiency({
        machines,
        readings: meterReadings,
        compTemplates,
        alertThresholdPct: 15,
      }),
    [machines, meterReadings, compTemplates]
  );

  const handleOpenEnergyInspectionDi = (report: MachineEnergyEfficiencyReport) => {
    if (!canExecute) {
      showToast?.('Action refusée : droits d’exécution requis.', 'warning');
      return;
    }
    const payload = buildEnergyDriftInspectionDiPayload(
      report,
      String(user?.name || user?.nom || 'Analyseur SEC')
    );
    handleAddDemandeIntervention(payload);
    showToast?.(
      `DI d'inspection mécanique créée pour ${report.machineCode} (dérive SEC +${report.driftPct}%).`,
      'success'
    );
  };

  return (
    <div
      data-testid="energy-efficiency-sec-panel"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setIsExpanded((v) => !v)}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900/60 text-left cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
            <Zap className="w-4.5 h-4.5 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-black text-slate-900 dark:text-slate-100 flex items-center gap-2 flex-wrap">
              <span>Efficacité Énergétique &amp; Consommation Spécifique (SEC)</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {fleetSummary.trackedMachinesCount} suivie(s)
              </span>
              {fleetSummary.alertCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-black bg-rose-100 text-rose-800 border border-rose-300">
                  {fleetSummary.alertCount} DÉRIVE &gt; 15%
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Détection précoce de frottements / colmatages via SEC = ΔÉnergie (kWh) / ΔHeures de marche
            </p>
          </div>
        </div>
        <span className="text-slate-400 shrink-0">
          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {isExpanded && (
        <div className="p-4 border-t border-slate-200 dark:border-slate-800">
          {fleetSummary.machines.length === 0 ? (
            <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
              Renseignez le champ optionnel <b>Relevé Énergie (kWh)</b> lors d&apos;une saisie d&apos;horomètre pour activer le suivi SEC (minimum 2 relevés par machine).
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {fleetSummary.machines.map((rep) => {
                const isAlert = rep.status === 'EFFICIENCY_ALERT';
                const isWatch = rep.status === 'WATCH';
                return (
                  <div
                    key={rep.machineCode}
                    className={`p-3.5 rounded-xl border space-y-2 ${
                      isAlert
                        ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-300 dark:border-rose-800'
                        : isWatch
                        ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                        {rep.machineCode} • {rep.machineDesignation}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-black border shrink-0 inline-flex items-center gap-1 ${
                          isAlert
                            ? 'bg-rose-100 text-rose-800 border-rose-300'
                            : isWatch
                            ? 'bg-amber-100 text-amber-800 border-amber-300'
                            : rep.status === 'NOMINAL'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {isAlert ? (
                          <AlertTriangle className="w-3 h-3" />
                        ) : rep.status === 'NOMINAL' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : null}
                        {rep.driftPct !== null
                          ? `${rep.driftPct > 0 ? '+' : ''}${rep.driftPct}%`
                          : rep.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] font-mono bg-white/80 dark:bg-slate-950/40 rounded-lg p-2 border border-slate-200/70 dark:border-slate-800">
                      <div>
                        <span className="text-[9.5px] uppercase text-slate-400 block">SEC Actuel</span>
                        <b className="text-slate-900 dark:text-slate-100">
                          {rep.currentSec !== null ? `${rep.currentSec} ${rep.secUnitLabel}` : '—'}
                        </b>
                      </div>
                      <div>
                        <span className="text-[9.5px] uppercase text-slate-400 block">Référence</span>
                        <b className="text-slate-700 dark:text-slate-300">
                          {rep.baselineSec !== null ? `${rep.baselineSec} ${rep.secUnitLabel}` : '—'}
                        </b>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                      {rep.diagnosticFr}
                    </p>

                    {isAlert && canExecute && (
                      <button
                        type="button"
                        onClick={() => handleOpenEnergyInspectionDi(rep)}
                        className="w-full h-8 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>Ouvrir DI Inspection Mécanique</span>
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
};

export default EnergyEfficiencyPanel;
