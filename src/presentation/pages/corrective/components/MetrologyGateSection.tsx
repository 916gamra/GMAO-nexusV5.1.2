import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Gauge,
  Plus,
  Ruler,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  INSTRUMENT_STATUS_LABELS,
  isInstrumentExpired,
  type MetrologyInstrumentRecord,
  type MetrologyMeasurementLogRecord,
} from '../../../../application/services/workshop/ShopFloorTpmAndMetrologyAdapter';
import type { MeasuringInstrument } from '../../../../domain/metrology/CalibrationMetrologyGate';
import type { IMachine } from '../../../../types/domain';
import type { CorrectiveInterventionItem } from '../../../../types/store';

export interface MetrologyGateSectionProps {
  readonly instruments: readonly MetrologyInstrumentRecord[];
  readonly measurements: readonly MetrologyMeasurementLogRecord[];
  readonly activeMachines: readonly IMachine[];
  readonly openBts: readonly CorrectiveInterventionItem[];
  readonly canCreate: boolean;
  readonly canManage: boolean;
  readonly onSaveInstrument: (input: {
    serialNumber: string;
    designation: string;
    unit: string;
    status: MeasuringInstrument['status'];
    calibrationExpiryEpochMs: number;
    expandedUncertainty: number;
  }) => { readonly ok: boolean; readonly error?: string };
  readonly onUpdateInstrumentStatus: (
    instrumentId: string,
    status: MeasuringInstrument['status'],
    nextExpiryEpochMs?: number
  ) => void;
  readonly onSubmitMeasurement: (input: {
    instrumentId: string;
    measuredValue: number;
    lowerSpecLimit: number;
    upperSpecLimit: number;
    machineCode?: string;
    workOrderId?: string;
  }) => {
    readonly ok: boolean;
    readonly record?: MetrologyMeasurementLogRecord;
    readonly error?: string;
  };
}

function defaultFutureDateYmd(daysAhead: number): string {
  const dt = new Date(Date.now() + daysAhead * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

function parseYmdEndOfDayEpoch(ymd: string): number {
  const parsed = Date.parse(`${ymd}T23:59:59.000Z`);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function formatEpochDate(epochMs: number): string {
  if (!Number.isFinite(epochMs)) return '—';
  return new Date(epochMs).toISOString().slice(0, 10);
}

function getMachineCode(machine: IMachine): string {
  return String(
    machine.id_machine_registered || machine.code_machine || machine.code || machine.id || ''
  ).trim();
}

function renderVerdictBanner(record: MetrologyMeasurementLogRecord) {
  const { verdict } = record;
  if ('rejectionCode' in verdict) {
    return (
      <div
        role="status"
        data-testid="metrology-last-verdict"
        className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 space-y-1"
      >
        <div className="flex items-center gap-2 text-xs font-black text-rose-700 dark:text-rose-300">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>MESURE REJETÉE ({verdict.rejectionCode})</span>
        </div>
        <p className="text-xs text-rose-900 dark:text-rose-200 font-medium">{verdict.reasonAr}</p>
      </div>
    );
  }

  const tone = !verdict.withinToleranceBand
    ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
    : verdict.inGuardBandWarningZone || !verdict.metrologyGradeAdequate
      ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
      : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200';

  return (
    <div
      role="status"
      data-testid="metrology-last-verdict"
      className={`p-3.5 rounded-xl border space-y-1.5 ${tone}`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-xs font-black">
          {verdict.withinToleranceBand ? (
            <ShieldCheck className="w-4 h-4 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0" />
          )}
          <span>
            {verdict.withinToleranceBand
              ? verdict.inGuardBandWarningZone
                ? 'ACCEPTÉE SOUS RÉSERVE · Zone de Garde ISO 14253-1 (±U)'
                : 'MESURE CONFORME (Dans la tolérance hors zone d’incertitude)'
              : 'HORS TOLÉRANCE GÉOMÉTRIQUE (Rebut / Reprise requise)'}
          </span>
        </div>
        <span className="font-mono text-xs font-black tabular-nums">
          TUR = {verdict.testUncertaintyRatioTur} ({verdict.metrologyGradeAdequate ? 'Adéquat ≥ 4.0' : 'Insuffisant < 4.0'})
        </span>
      </div>
      <div className="text-[11px] font-mono tabular-nums opacity-90">
        {record.instrumentSerial} · Mesure {record.measuredValue} {record.unit} vs [{record.lowerSpecLimit},{' '}
        {record.upperSpecLimit}] {record.unit} · ±U = {record.expandedUncertainty} {record.unit}
      </div>
    </div>
  );
}

export function MetrologyGateSection({
  instruments,
  measurements,
  activeMachines,
  openBts,
  canCreate,
  canManage,
  onSaveInstrument,
  onUpdateInstrumentStatus,
  onSubmitMeasurement,
}: Readonly<MetrologyGateSectionProps>) {
  const [showAddGauge, setShowAddGauge] = useState<boolean>(false);
  const [serialNumber, setSerialNumber] = useState<string>('');
  const [designation, setDesignation] = useState<string>('');
  const [unit, setUnit] = useState<string>('mm');
  const [expiryDate, setExpiryDate] = useState<string>(() => defaultFutureDateYmd(180));
  const [uncertainty, setUncertainty] = useState<string>('0.02');
  const [gaugeStatus, setGaugeStatus] =
    useState<MeasuringInstrument['status']>('ACTIVE_CALIBRATED');
  const [gaugeError, setGaugeError] = useState<string | null>(null);

  const [selectedInstrumentId, setSelectedInstrumentId] = useState<string>(
    () => instruments[0]?.instrumentId ?? ''
  );
  const [measuredValue, setMeasuredValue] = useState<string>('');
  const [lslValue, setLslValue] = useState<string>('');
  const [uslValue, setUslValue] = useState<string>('');
  const [machineCode, setMachineCode] = useState<string>('');
  const [workOrderId, setWorkOrderId] = useState<string>('');
  const [measureError, setMeasureError] = useState<string | null>(null);
  const [lastRecord, setLastRecord] = useState<MetrologyMeasurementLogRecord | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!selectedInstrumentId && instruments.length > 0) {
      setSelectedInstrumentId(instruments[0].instrumentId);
    }
  }, [instruments, selectedInstrumentId]);

  const handleSaveGauge = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setGaugeError(null);
    setNowMs(Date.now());
    const expiryMs = parseYmdEndOfDayEpoch(expiryDate);
    const unc = Number(uncertainty);
    const res = onSaveInstrument({
      serialNumber,
      designation,
      unit,
      status: gaugeStatus,
      calibrationExpiryEpochMs: expiryMs,
      expandedUncertainty: unc,
    });
    if (!res.ok) {
      setGaugeError(res.error || 'Enregistrement instrument refusé.');
      return;
    }
    setSerialNumber('');
    setDesignation('');
    setShowAddGauge(false);
  };

  const handleSubmitCheck = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setMeasureError(null);
    setNowMs(Date.now());
    const targetInstId = selectedInstrumentId || instruments[0]?.instrumentId || '';
    if (!targetInstId) {
      setMeasureError('Veuillez d’abord enregistrer un instrument de mesure.');
      return;
    }
    const res = onSubmitMeasurement({
      instrumentId: targetInstId,
      measuredValue: Number(measuredValue),
      lowerSpecLimit: Number(lslValue),
      upperSpecLimit: Number(uslValue),
      machineCode: machineCode || undefined,
      workOrderId: workOrderId || undefined,
    });
    if (!res.ok) {
      setMeasureError(res.error || 'Évaluation impossible.');
      return;
    }
    if (res.record) {
      setLastRecord(res.record);
    }
  };

  return (
    <section
      aria-labelledby="metrology-gate-heading"
      className="bg-white dark:bg-[#111216] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800/80">
        <div className="flex items-center gap-3 min-w-0">
          <div className="nexus-icon-box w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
            <Ruler className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
          </div>
          <div className="min-w-0">
            <h3
              id="metrology-gate-heading"
              className="text-sm font-black text-slate-900 dark:text-white tracking-tight"
            >
              Portail Métrologie ISO 14253-1 & Verrou Calibration
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Blocage légal des calibres expirés/quarantainés · Zone de garde ±U · Ratio TUR ≥ 4.0
            </p>
          </div>
        </div>

        {canManage && (
          <button
            type="button"
            data-testid="metrology-new-gauge-btn"
            onClick={() => {
              setGaugeError(null);
              setShowAddGauge((v) => !v);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold transition cursor-pointer shrink-0 whitespace-nowrap"
          >
            {showAddGauge ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showAddGauge ? 'Fermer' : 'Enregistrer Instrument'}</span>
          </button>
        )}
      </div>

      {/* Add Instrument Form */}
      {showAddGauge && canManage && (
        <form
          onSubmit={handleSaveGauge}
          data-testid="metrology-add-gauge-form"
          className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="gauge-serial-input"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                N° Série Instrument
              </label>
              <input
                id="gauge-serial-input"
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="Ex : CAL-TORQ-04"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="gauge-designation-input"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Désignation
              </label>
              <input
                id="gauge-designation-input"
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="Ex : Micromètre alésage 25-50 mm"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="gauge-unit-select"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Unité
              </label>
              <select
                id="gauge-unit-select"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
              >
                <option value="mm">mm (Millimètre)</option>
                <option value="µm">µm (Micromètre)</option>
                <option value="Nm">Nm (Couple)</option>
                <option value="bar">bar (Pression)</option>
                <option value="°C">°C (Température)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="gauge-expiry-input"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Expiration Calibration
              </label>
              <input
                id="gauge-expiry-input"
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="gauge-uncertainty-input"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Incertitude Élargie (±U)
              </label>
              <input
                id="gauge-uncertainty-input"
                type="number"
                step="any"
                min="0"
                value={uncertainty}
                onChange={(e) => setUncertainty(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="gauge-status-select"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
              >
                Statut Métrologique
              </label>
              <select
                id="gauge-status-select"
                value={gaugeStatus}
                onChange={(e) =>
                  setGaugeStatus(e.target.value as MeasuringInstrument['status'])
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
              >
                <option value="ACTIVE_CALIBRATED">Calibré (Actif)</option>
                <option value="OUT_OF_TOLERANCE_QUARANTINED">
                  Quarantaine (Hors Tolérance)
                </option>
                <option value="LOST">Perdu / Hors Parc</option>
              </select>
            </div>
          </div>

          {gaugeError && (
            <div
              role="alert"
              className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2"
            >
              {gaugeError}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddGauge(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-accent-main text-white text-xs font-bold cursor-pointer"
            >
              Enregistrer l’Instrument
            </button>
          </div>
        </form>
      )}

      {/* 2-Column Workspace: Instrument Parc + Live Verification Gate */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Instrument Parc */}
        <div className="lg:col-span-5 space-y-2.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Parc Instruments Enregistrés ({instruments.length})
          </div>

          {instruments.length === 0 ? (
            <div
              data-testid="metrology-empty-gauges"
              className="p-5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-1.5"
            >
              <Gauge className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Aucun instrument de mesure calibré enregistré.
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Ajoutez vos micromètres, comparateurs ou clés dynamométriques avec leur ±U et date
                d’échéance.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {instruments.map((inst) => {
                const expired = isInstrumentExpired(inst, nowMs);
                const blocked = inst.status !== 'ACTIVE_CALIBRATED' || expired;
                return (
                  <div
                    key={inst.instrumentId}
                    data-testid={`gauge-card-${inst.serialNumber}`}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-black text-slate-900 dark:text-white truncate">
                          {inst.serialNumber}
                        </div>
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                          {inst.designation}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-bold shrink-0 ${
                          blocked
                            ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                            : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        }`}
                      >
                        {blocked ? (
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                        )}
                        <span>
                          {inst.status !== 'ACTIVE_CALIBRATED'
                            ? INSTRUMENT_STATUS_LABELS[inst.status]
                            : expired
                              ? 'Calibration Expirée'
                              : 'Calibré Valide'}
                        </span>
                      </span>
                    </div>

                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2 flex-wrap">
                      <span>
                        ±U : {inst.expandedUncertainty} {inst.unit}
                      </span>
                      <span>Échéance : {formatEpochDate(inst.calibrationExpiryEpochMs)}</span>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-200/70 dark:border-slate-800">
                        {inst.status !== 'OUT_OF_TOLERANCE_QUARANTINED' && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateInstrumentStatus(
                                inst.instrumentId,
                                'OUT_OF_TOLERANCE_QUARANTINED'
                              )
                            }
                            className="px-2 py-1 rounded-md border border-rose-200 dark:border-rose-800 text-[10.5px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            Mettre en Quarantaine
                          </button>
                        )}
                        {(inst.status !== 'ACTIVE_CALIBRATED' || expired) && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateInstrumentStatus(
                                inst.instrumentId,
                                'ACTIVE_CALIBRATED',
                                Date.now() + 365 * 86_400_000
                              )
                            }
                            className="px-2 py-1 rounded-md border border-emerald-200 dark:border-emerald-800 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                          >
                            Recalibrer (+1 an)
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Live ISO 14253-1 Gate Form & Verdict */}
        <div className="lg:col-span-7 space-y-3">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Contrôle Dimensionnel & Verdict ISO 14253-1
          </div>

          <form
            onSubmit={handleSubmitCheck}
            data-testid="metrology-check-form"
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-1">
                <label
                  htmlFor="check-instrument-select"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
                >
                  Instrument
                </label>
                <select
                  id="check-instrument-select"
                  value={selectedInstrumentId}
                  onChange={(e) => setSelectedInstrumentId(e.target.value)}
                  disabled={instruments.length === 0}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                >
                  {instruments.length === 0 ? (
                    <option value="">Aucun instrument</option>
                  ) : (
                    instruments.map((inst) => (
                      <option key={inst.instrumentId} value={inst.instrumentId}>
                        {inst.serialNumber} · ±{inst.expandedUncertainty} {inst.unit}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="check-machine-select"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
                >
                  Machine (Optionnel)
                </label>
                <select
                  id="check-machine-select"
                  value={machineCode}
                  onChange={(e) => setMachineCode(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                >
                  <option value="">— Sans machine —</option>
                  {activeMachines.map((m) => {
                    const code = getMachineCode(m);
                    return (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label
                  htmlFor="check-bt-select"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
                >
                  BT Lié (Optionnel)
                </label>
                <select
                  id="check-bt-select"
                  value={workOrderId}
                  onChange={(e) => setWorkOrderId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                >
                  <option value="">— Autonome —</option>
                  {openBts.map((bt) => {
                    const key = String(bt.num_bt || bt.id);
                    return (
                      <option key={key} value={key}>
                        {key}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="check-measured-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
                >
                  Valeur Mesurée
                </label>
                <input
                  id="check-measured-input"
                  type="number"
                  step="any"
                  required
                  value={measuredValue}
                  onChange={(e) => setMeasuredValue(e.target.value)}
                  placeholder="Ex : 54.7"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="check-lsl-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
                >
                  Limite Inférieure (LSL)
                </label>
                <input
                  id="check-lsl-input"
                  type="number"
                  step="any"
                  required
                  value={lslValue}
                  onChange={(e) => setLslValue(e.target.value)}
                  placeholder="Ex : 45"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="check-usl-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
                >
                  Limite Supérieure (USL)
                </label>
                <input
                  id="check-usl-input"
                  type="number"
                  step="any"
                  required
                  value={uslValue}
                  onChange={(e) => setUslValue(e.target.value)}
                  placeholder="Ex : 55"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {measureError && (
              <div
                role="alert"
                className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2"
              >
                {measureError}
              </div>
            )}

            <div className="flex items-center justify-end">
              <button
                type="submit"
                disabled={!canCreate && !canManage}
                className="px-4 py-2 rounded-xl bg-accent-main hover:opacity-95 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                Vérifier & Enregistrer Mesure
              </button>
            </div>
          </form>

          {lastRecord && renderVerdictBanner(lastRecord)}

          {/* Ledger Table */}
          {measurements.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/80 dark:bg-slate-900 text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th scope="col" className="py-2.5 px-3">
                      Instrument
                    </th>
                    <th scope="col" className="py-2.5 px-3">
                      Mesure vs [LSL, USL]
                    </th>
                    <th scope="col" className="py-2.5 px-3">
                      TUR / ±U
                    </th>
                    <th scope="col" className="py-2.5 px-3">
                      Verdict ISO 14253-1
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {measurements.slice(0, 10).map((row) => (
                    <tr
                      key={row.measurementId}
                      className="bg-white dark:bg-[#111216] hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                    >
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">
                          {row.instrumentSerial}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          {row.machineCode || 'Atelier'} · {row.operatorName}
                        </div>
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap text-slate-800 dark:text-slate-200">
                        <span className="font-bold">{row.measuredValue}</span> {row.unit}{' '}
                        <span className="text-slate-400">
                          [{row.lowerSpecLimit}, {row.upperSpecLimit}]
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {row.verdict.accepted
                          ? `TUR ${row.verdict.testUncertaintyRatioTur} · ±${row.expandedUncertainty}`
                          : `Bloqué · ±${row.expandedUncertainty}`}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {'rejectionCode' in row.verdict ? (
                          <span className="font-bold text-rose-700 dark:text-rose-300">
                            Rejeté ({row.verdict.rejectionCode})
                          </span>
                        ) : !row.verdict.withinToleranceBand ? (
                          <span className="font-bold text-rose-700 dark:text-rose-300">
                            Hors Tolérance
                          </span>
                        ) : row.verdict.inGuardBandWarningZone ? (
                          <span className="font-bold text-amber-700 dark:text-amber-300">
                            Zone de Garde ±U
                          </span>
                        ) : (
                          <span className="font-bold text-emerald-700 dark:text-emerald-300">
                            Conforme
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
