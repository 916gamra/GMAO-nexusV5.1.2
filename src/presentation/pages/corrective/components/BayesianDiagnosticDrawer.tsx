import React, { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  BayesianFaultDiagnosticEngine,
  type DiagnosticCheckMetadata,
  type FaultCauseProfile,
} from '../../../../domain/diagnostic/BayesianFaultDiagnosticEngine';
import { useTranslation } from '../../../../i18n/I18nContext';

export interface BayesianDiagnosticDrawerProps {
  readonly subsystemLabel: string;
  readonly causesCatalog: readonly FaultCauseProfile[];
  readonly checksCatalog: readonly DiagnosticCheckMetadata[];
  readonly onApplyIso14224Cause: (causeCodeIso14224: string, causeLabel: string) => void;
  readonly defaultExpanded?: boolean;
}

export const BayesianDiagnosticDrawer: React.FC<BayesianDiagnosticDrawerProps> = ({
  subsystemLabel,
  causesCatalog,
  checksCatalog,
  onApplyIso14224Cause,
  defaultExpanded = false,
}) => {
  const { language } = useTranslation();
  const isAr = language === 'ar';
  const isEn = language === 'en';

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [observations, setObservations] = useState<Readonly<Record<string, boolean>>>({});

  const diagnosis = useMemo(
    () => BayesianFaultDiagnosticEngine.diagnose(causesCatalog, observations, checksCatalog),
    [causesCatalog, observations, checksCatalog]
  );

  const setSymptomState = (symptomCode: string, value: boolean | null): void => {
    setObservations((prev) => {
      const next = { ...prev };
      if (value === null) {
        delete next[symptomCode];
      } else {
        next[symptomCode] = value;
      }
      return next;
    });
  };

  const tLabel = isAr
    ? {
        title: 'المساعد البايزي للتشخيص (ISO 14224)',
        subtitle: 'تحديث احتمالي فوري مع ترتيب الفحوصات حسب الكسب المعلوماتي في الدقيقة',
        entropy: 'الإنتروبيا',
        reset: 'تصفير',
        nextCheck: 'الفحص الأسرع حسماً الآن',
        efficiency: 'الكفاءة',
        yesLong: 'نعم، موجود',
        noLong: 'لا، سليم',
        yes: 'نعم',
        no: 'لا',
        minUnit: 'د',
        checksHeading: 'قائمة الفحوصات الميدانية',
        causesHeading: 'الأسباب الجذرية المرشحة (Posterior)',
        applyBtn: 'اعتماد كسبب جذري',
        toggleOpen: 'فتح المساعد البايزي',
        toggleClose: 'طي',
      }
    : isEn
      ? {
          title: 'Bayesian Fault Assistant (ISO 14224)',
          subtitle: 'Real-time posterior updating & next-best diagnostic check (ΔH/min)',
          entropy: 'Entropy',
          reset: 'Reset',
          nextCheck: 'Best Next Diagnostic Check',
          efficiency: 'Efficiency',
          yesLong: 'Yes, present',
          noLong: 'No, normal',
          yes: 'Yes',
          no: 'No',
          minUnit: 'min',
          checksHeading: 'Field Symptom Checks',
          causesHeading: 'Ranked Root Causes (Posterior)',
          applyBtn: 'Apply ISO 14224 Cause',
          toggleOpen: 'Open Bayesian Assistant',
          toggleClose: 'Collapse',
        }
      : {
          title: 'Assistant Bayésien de Diagnostic (ISO 14224)',
          subtitle: 'Mise à jour probabiliste instantanée & meilleur contrôle suivant (ΔH/min)',
          entropy: 'Entropie',
          reset: 'Réinit.',
          nextCheck: 'Contrôle le plus discriminant',
          efficiency: 'Efficacité',
          yesLong: 'Oui, présent',
          noLong: 'Non, conforme',
          yes: 'Oui',
          no: 'Non',
          minUnit: 'min',
          checksHeading: 'Contrôles terrain',
          causesHeading: 'Causes racines probables (Posterior)',
          applyBtn: 'Appliquer cette cause ISO 14224',
          toggleOpen: 'Ouvrir Assistant Bayésien',
          toggleClose: 'Réduire',
        };

  const getCauseText = (c: { labelAr: string; labelFr?: string }) =>
    isAr ? c.labelAr : c.labelFr || c.labelAr;
  const getQuestionText = (q: { questionAr: string; questionFr?: string }) =>
    isAr ? q.questionAr : q.questionFr || q.questionAr;

  const observedCount = Object.keys(observations).length;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="bayesian-diagnostic-drawer"
      className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-xs"
    >
      <button
        type="button"
        data-testid="bayesian-drawer-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-800/60 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition cursor-pointer text-start"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="nexus-icon-box w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-[#3c8ce0]">
            <Activity className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
              {tLabel.title} — {subsystemLabel}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {tLabel.subtitle}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            data-testid="bayesian-entropy-badge"
            className="rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums"
          >
            {tLabel.entropy}: {diagnosis.currentEntropyBits.toFixed(2)} bits
          </span>
          {observedCount > 0 && (
            <span className="rounded-full bg-[#3c8ce0] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
              {observedCount}
            </span>
          )}
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-slate-500" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="p-3.5 space-y-3 border-t border-slate-100 dark:border-slate-800">
          {observedCount > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setObservations({})}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" /> {tLabel.reset}
              </button>
            </div>
          )}

          {diagnosis.nextBestCheck && (
            <div className="rounded-xl border border-[#3c8ce0]/40 bg-[#3c8ce0]/5 dark:bg-[#3c8ce0]/10 p-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#3c8ce0]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {tLabel.nextCheck} (+{diagnosis.nextBestCheck.expectedInformationGainBits} bits)
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {tLabel.efficiency}: {diagnosis.nextBestCheck.efficiencyBitsPerMinute} bit/min
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {getQuestionText(diagnosis.nextBestCheck)}
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid="bayesian-next-check-yes"
                    onClick={() => {
                      if (diagnosis.nextBestCheck) {
                        setSymptomState(diagnosis.nextBestCheck.symptomCode, true);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> {tLabel.yesLong}
                  </button>
                  <button
                    type="button"
                    data-testid="bayesian-next-check-no"
                    onClick={() => {
                      if (diagnosis.nextBestCheck) {
                        setSymptomState(diagnosis.nextBestCheck.symptomCode, false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> {tLabel.noLong}
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-extrabold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                {tLabel.checksHeading} ({checksCatalog.length})
              </h4>
              <div className="space-y-1.5">
                {checksCatalog.map((chk) => {
                  const currentVal = observations[chk.symptomCode];
                  return (
                    <div
                      key={chk.symptomCode}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {getQuestionText(chk)}
                        </span>
                        <span className="mx-1.5 text-[10px] font-mono text-slate-400 tabular-nums">
                          ({chk.checkDurationMinutes} {tLabel.minUnit})
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          data-testid={`bayesian-sym-${chk.symptomCode}-yes`}
                          onClick={() =>
                            setSymptomState(chk.symptomCode, currentVal === true ? null : true)
                          }
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                            currentVal === true
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                          }`}
                        >
                          {tLabel.yes}
                        </button>
                        <button
                          type="button"
                          data-testid={`bayesian-sym-${chk.symptomCode}-no`}
                          onClick={() =>
                            setSymptomState(chk.symptomCode, currentVal === false ? null : false)
                          }
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                            currentVal === false
                              ? 'bg-rose-600 text-white'
                              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                          }`}
                        >
                          {tLabel.no}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-[11px] font-extrabold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                {tLabel.causesHeading}
              </h4>
              <div className="space-y-2">
                {diagnosis.rankedCauses.map((hyp, index) => {
                  const pct = Math.round(hyp.posteriorProbability * 100);
                  const isTop = index === 0 && pct >= 45;
                  const labelText = getCauseText(hyp);
                  return (
                    <div
                      key={hyp.causeCodeIso14224}
                      data-testid={`bayesian-cause-${hyp.causeCodeIso14224}`}
                      className={`rounded-xl border p-2.5 transition ${
                        isTop
                          ? 'border-[#3c8ce0] bg-blue-50/40 dark:bg-blue-950/25'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <code className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-200 shrink-0">
                            {hyp.causeCodeIso14224}
                          </code>
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {labelText}
                          </span>
                        </div>
                        <span className="font-mono text-xs font-black text-[#3c8ce0] tabular-nums shrink-0">
                          {pct}%
                        </span>
                      </div>

                      <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-[#3c8ce0] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <button
                        type="button"
                        data-testid={`bayesian-apply-${hyp.causeCodeIso14224}`}
                        onClick={() => onApplyIso14224Cause(hyp.causeCodeIso14224, labelText)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#3c8ce0] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#2f76c4] transition cursor-pointer"
                      >
                        {tLabel.applyBtn}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
