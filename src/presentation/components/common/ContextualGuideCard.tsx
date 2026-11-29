import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Info,
  Lightbulb,
  Unlock,
  X,
} from 'lucide-react';
import CircuitBrainIcon from './icons/CircuitBrainIcon';
import { useTranslation } from '../../../i18n/I18nContext';
import { useWorkspaceProfile } from '../../../core/workspace/workspaceProfile';
import {
  getContextualGuidance,
  resolveGuidanceText,
  type GuidanceDocLink,
  type GuidanceLanguage,
  type GuidanceStepDefinition,
  type GuidanceSurfaceId,
} from '../../../core/guidance/guidanceRegistry';
import { requestGuideDeepLink } from '../../pages/system/guideNavigation';

export interface ContextualGuideStepRuntime {
  done?: boolean;
  badgeText?: string;
  icon?: React.ComponentType<{ className?: string }>;
  onOpenModule?: () => void;
  openModuleLabel?: string;
}

export interface ContextualGuideCardProps {
  surfaceId: GuidanceSurfaceId;
  /** Optional controlled active step ID (defaults to first incomplete step or step 0). */
  activeStepId?: string;
  onActiveStepChange?: (stepId: string) => void;
  /** Optional live runtime status keyed by `step.id`. */
  stepRuntimeById?: Record<string, ContextualGuideStepRuntime>;
  /** Optional progress pill label (e.g. "2 / 3"). */
  progressBadge?: string;
  /** Optional ready pill label when baseline is complete. */
  readyBadge?: string;
  /** Optional render slot injected inside the active step body (e.g., inline quick-create forms). */
  renderStepAction?: (step: GuidanceStepDefinition) => React.ReactNode;
  /** Callback that switches the app router to `#guide` after persisting `GUIDE_TARGET_DOC`. */
  onNavigateToGuide?: () => void;
  /** Optional dismiss handler (shows close button when provided). */
  onDismiss?: () => void;
  dismissLabel?: string;
  /** Optional test IDs for automated verification. */
  testId?: string;
  dismissTestId?: string;
  /** Starts with pedagogical explanation blocks collapsed (useful for compact embedded guides). */
  defaultCollapsedNotes?: boolean;
}

const UI_COPY: Record<
  GuidanceLanguage,
  {
    sequenceLabel: string;
    whyLabel: string;
    unlocksLabel: string;
    tipLabel: string;
    openDocBtn: string;
    relatedDocsLabel: string;
    hideNotes: string;
    showNotes: string;
    reqTag: string;
    recTag: string;
    optTag: string;
  }
> = {
  fr: {
    sequenceLabel: 'Logique de bout en bout',
    whyLabel: 'Pourquoi cette étape ?',
    unlocksLabel: 'Ce que cela débloque',
    tipLabel: 'Note d’ingénierie',
    openDocBtn: 'Ouvrir dans le Guide',
    relatedDocsLabel: 'Documentation liée (#guide)',
    hideNotes: 'Masquer les explications',
    showNotes: 'Afficher les explications',
    reqTag: 'REQ',
    recTag: 'REC',
    optTag: 'OPT',
  },
  ar: {
    sequenceLabel: 'التسلسل المنطقي للتطبيق',
    whyLabel: 'لماذا هذه الخطوة؟',
    unlocksLabel: 'ما الذي تفتحه لاحقاً؟',
    tipLabel: 'ملاحظة هندسية',
    openDocBtn: 'فتح التوثيق في الدليل',
    relatedDocsLabel: 'وثائق مرتبطة داخل الدليل (#guide)',
    hideNotes: 'إخفاء التوضيحات',
    showNotes: 'إظهار التوضيحات',
    reqTag: 'إلزامي',
    recTag: 'موصى به',
    optTag: 'اختياري',
  },
  en: {
    sequenceLabel: 'End-to-End GMAO Logic',
    whyLabel: 'Why this step?',
    unlocksLabel: 'What it unlocks',
    tipLabel: 'Engineering tip',
    openDocBtn: 'Open in Guide',
    relatedDocsLabel: 'Related documentation (#guide)',
    hideNotes: 'Hide explanations',
    showNotes: 'Show explanations',
    reqTag: 'REQ',
    recTag: 'REC',
    optTag: 'OPT',
  },
};

/**
 * Shared, reusable, profile-aware (`TEAM_FULL` vs `SOLO_EXPERT`) and localized (`FR / AR / EN`)
 * in-page Contextual Guidance Card. Can be embedded in any GMAO screen with optional inline actions
 * and direct deep-links into `#guide`.
 */
export function ContextualGuideCard({
  surfaceId,
  activeStepId,
  onActiveStepChange,
  stepRuntimeById = {},
  progressBadge,
  readyBadge,
  renderStepAction,
  onNavigateToGuide,
  onDismiss,
  dismissLabel,
  testId = 'contextual-guide-card',
  dismissTestId = 'contextual-guide-dismiss-btn',
  defaultCollapsedNotes = false,
}: ContextualGuideCardProps) {
  const { language } = useTranslation();
  const workspaceProfile = useWorkspaceProfile();
  const langKey: GuidanceLanguage = language === 'ar' || language === 'en' ? language : 'fr';
  const ui = UI_COPY[langKey];

  const flow = useMemo(
    () => getContextualGuidance(surfaceId, workspaceProfile),
    [surfaceId, workspaceProfile]
  );

  const [internalStepId, setInternalStepId] = useState<string>(
    () => flow.steps[0]?.id || ''
  );
  const [showPedagogy, setShowPedagogy] = useState<boolean>(!defaultCollapsedNotes);

  const effectiveStepId = activeStepId || internalStepId;
  const activeStep = useMemo(
    () => flow.steps.find((s) => s.id === effectiveStepId) || flow.steps[0],
    [flow.steps, effectiveStepId]
  );

  const handleSelectStep = (stepId: string) => {
    setInternalStepId(stepId);
    onActiveStepChange?.(stepId);
  };

  const handleOpenGuideDoc = (docLink: GuidanceDocLink) => {
    requestGuideDeepLink(docLink.target);
    onNavigateToGuide?.();
  };

  const isSolo = flow.preset === 'SOLO_EXPERT';
  const activeRuntime = activeStep ? stepRuntimeById[activeStep.id] : undefined;

  return (
    <div
      data-testid={testId}
      data-guidance-surface={surfaceId}
      data-guidance-preset={flow.preset}
      className="bg-white rounded-3xl border border-slate-200/90 shadow-[0_8px_30px_rgba(0,0,0,0.04)] p-5 md:p-6 space-y-4"
    >
      {/* 1. Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              isSolo
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-indigo-50 border-indigo-200 text-indigo-700'
            }`}
          >
            <CircuitBrainIcon className="w-5 h-5" strokeWidth={2} />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-black text-slate-900 tracking-tight">
                {resolveGuidanceText(flow.title, langKey)}
              </h2>
              <span
                data-testid="contextual-guide-mode-badge"
                className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-mono font-bold border ${
                  isSolo
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                }`}
              >
                {resolveGuidanceText(flow.badge, langKey)}
              </span>
              {progressBadge && (
                <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200">
                  {progressBadge}
                </span>
              )}
              {readyBadge && (
                <span
                  data-testid="contextual-guide-ready-badge"
                  className="px-2.5 py-0.5 rounded-full text-[10.5px] font-mono font-bold bg-emerald-100 text-emerald-900 border border-emerald-300"
                >
                  {readyBadge}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed max-w-4xl">
              {resolveGuidanceText(flow.subtitle, langKey)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => setShowPedagogy((prev) => !prev)}
            className="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            {showPedagogy ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{showPedagogy ? ui.hideNotes : ui.showNotes}</span>
          </button>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              data-testid={dismissTestId}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>{dismissLabel || '×'}</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Mode Philosophy + End-to-End Sequence Chain */}
      <div className="space-y-2.5">
        <div
          className={`px-3.5 py-2.5 rounded-2xl border text-[11.5px] leading-relaxed flex items-start gap-2.5 ${
            isSolo
              ? 'bg-emerald-50/50 border-emerald-200/80 text-emerald-950'
              : 'bg-indigo-50/50 border-indigo-200/80 text-indigo-950'
          }`}
        >
          <CircuitBrainIcon
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              isSolo ? 'text-emerald-600' : 'text-indigo-600'
            }`}
            strokeWidth={2}
          />
          <span>{resolveGuidanceText(flow.philosophyNote, langKey)}</span>
        </div>

        {flow.sequenceChain.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap px-1">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mr-1">
              {ui.sequenceLabel} :
            </span>
            {flow.sequenceChain.map((node, idx) => (
              <React.Fragment key={`seq-${idx}`}>
                <span className="px-2 py-0.5 rounded-lg bg-slate-100/90 border border-slate-200/80 text-[10.5px] font-bold text-slate-700">
                  {resolveGuidanceText(node, langKey)}
                </span>
                {idx < flow.sequenceChain.length - 1 && (
                  <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                )}
              </React.Fragment>
            ))}
          </div>
        )}
      </div>

      {/* 3. Interactive Stepper Tabs */}
      {flow.steps.length > 1 && (
        <div
          className={`grid gap-2 ${
            flow.steps.length >= 5
              ? 'grid-cols-2 sm:grid-cols-5'
              : flow.steps.length === 4
              ? 'grid-cols-2 sm:grid-cols-4'
              : 'grid-cols-1 sm:grid-cols-3'
          }`}
        >
          {flow.steps.map((step) => {
            const rt = stepRuntimeById[step.id];
            const Icon = rt?.icon || Compass;
            const isCurrent = activeStep?.id === step.id;
            const isDone = Boolean(rt?.done);
            const tagLabel =
              step.requirement === 'REQUIRED'
                ? ui.reqTag
                : step.requirement === 'RECOMMENDED'
                ? ui.recTag
                : ui.optTag;

            return (
              <button
                key={step.id}
                type="button"
                onClick={() => handleSelectStep(step.id)}
                data-testid={`guide-step-tab-${step.id}`}
                className={`p-3 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between gap-1.5 ${
                  isCurrent
                    ? isSolo
                      ? 'bg-emerald-50/70 border-emerald-400 shadow-2xs ring-1 ring-emerald-300'
                      : 'bg-indigo-50/70 border-indigo-400 shadow-2xs ring-1 ring-indigo-300'
                    : isDone
                    ? 'bg-emerald-50/40 border-emerald-200 hover:bg-emerald-50'
                    : 'bg-slate-50/80 border-slate-200/80 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <Icon
                    className={`w-4 h-4 ${
                      isCurrent
                        ? isSolo
                          ? 'text-emerald-700'
                          : 'text-indigo-700'
                        : isDone
                        ? 'text-emerald-600'
                        : 'text-slate-400'
                    }`}
                  />
                  {isDone ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <span
                      className={`text-[9.5px] font-mono font-bold px-1.5 py-0.2 rounded ${
                        step.requirement === 'REQUIRED'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-slate-200/70 text-slate-600'
                      }`}
                    >
                      {tagLabel}
                    </span>
                  )}
                </div>
                <div className="text-xs font-black text-slate-900 truncate">
                  {resolveGuidanceText(step.shortTitle, langKey)}
                </div>
                {rt?.badgeText && (
                  <div className="text-[10px] font-mono font-bold text-slate-500 truncate">
                    {rt.badgeText}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* 4. Active Step Pedagogical Panel + Inline Action Slot */}
      {activeStep && (
        <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/90 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
            <div className="space-y-1">
              <h3 className="text-xs sm:text-[13px] font-black text-slate-900 uppercase tracking-wide">
                {resolveGuidanceText(activeStep.title, langKey)}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {resolveGuidanceText(activeStep.summary, langKey)}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {activeRuntime?.onOpenModule && (
                <button
                  type="button"
                  onClick={activeRuntime.onOpenModule}
                  className="text-xs font-bold text-indigo-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>{activeRuntime.openModuleLabel || 'Ouvrir'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}

              {activeStep.docLink && onNavigateToGuide && (
                <button
                  type="button"
                  data-testid={`guide-step-doc-link-${activeStep.id}`}
                  onClick={() => handleOpenGuideDoc(activeStep.docLink!)}
                  className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/90 text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-amber-700" />
                  <span>{resolveGuidanceText(activeStep.docLink.label, langKey)}</span>
                </button>
              )}
            </div>
          </div>

          {showPedagogy && (
            <div
              data-testid="contextual-guide-pedagogy-grid"
              className="grid grid-cols-1 md:grid-cols-3 gap-2.5"
            >
              <div className="p-3 rounded-xl bg-white border border-slate-200/80 space-y-1">
                <div className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-indigo-700">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>{ui.whyLabel}</span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {resolveGuidanceText(activeStep.whyItMatters, langKey)}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white border border-slate-200/80 space-y-1">
                <div className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-700">
                  <Unlock className="w-3.5 h-3.5 shrink-0" />
                  <span>{ui.unlocksLabel}</span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {resolveGuidanceText(activeStep.unlocks, langKey)}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/80 space-y-1">
                <div className="flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-wider text-amber-800">
                  <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                  <span>{ui.tipLabel}</span>
                </div>
                <p className="text-[11px] text-amber-950/90 leading-relaxed">
                  {resolveGuidanceText(activeStep.proTip, langKey)}
                </p>
              </div>
            </div>
          )}

          {/* Optional live action slot (forms / launch buttons) */}
          {renderStepAction && <div>{renderStepAction(activeStep)}</div>}
        </div>
      )}

      {/* 5. Footer Deep Links into #guide */}
      {onNavigateToGuide && flow.footerDocs.length > 0 && (
        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
            <BookOpen className="w-3.5 h-3.5 text-amber-600" />
            <span>{ui.relatedDocsLabel} :</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {flow.footerDocs.map((doc, idx) => (
              <button
                key={`footer-doc-${idx}`}
                type="button"
                data-testid={`contextual-guide-footer-doc-${idx}`}
                onClick={() => handleOpenGuideDoc(doc)}
                className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-amber-50 text-slate-700 hover:text-amber-900 border border-slate-200 hover:border-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer"
              >
                <span>{resolveGuidanceText(doc.label, langKey)}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default ContextualGuideCard;
