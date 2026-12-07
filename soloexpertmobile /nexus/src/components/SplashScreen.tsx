import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Cpu, Database, HardDrive, ShieldCheck } from 'lucide-react';
import {
  BOOT_STAGE_SEQUENCE,
  BootPipelineState,
  BootStageId,
  formatBootStageDetail,
  getBootStageIndex,
  shouldReleaseSplash,
} from '../domain/bootPipeline';
import { ThemeMode } from '../hooks/useThemeMode';

interface SplashScreenProps {
  bootState: BootPipelineState;
  theme: ThemeMode;
  onComplete: () => void;
}

type SplashPhase = 'active' | 'exiting';

const VISIBLE_CHECK_STAGES: ReadonlyArray<{
  id: BootStageId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'STORAGE_OPEN', label: 'Base', Icon: Database },
  { id: 'DATA_HYDRATED', label: 'Parc', Icon: HardDrive },
  { id: 'COGNITION_SYNC', label: 'Cognition', Icon: Cpu },
  { id: 'PWA_READY', label: 'Hors-Ligne', Icon: ShieldCheck },
];

export const SplashScreen: React.FC<SplashScreenProps> = ({
  bootState,
  theme,
  onComplete,
}) => {
  const [phase, setPhase] = useState<SplashPhase>('active');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [visualStageIdx, setVisualStageIdx] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  const mountedAtRef = useRef<number>(0);
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const actualStageIdx = getBootStageIndex(bootState.stage);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    mountedAtRef.current =
      typeof performance !== 'undefined' ? performance.now() : Date.now();

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      onCompleteRef.current();
      return;
    }

    const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setReducedMotion(isReduced);

    // Lightweight elapsed clock driven by requestAnimationFrame / calm tick for smooth dwell tracking
    const tick = window.setInterval(() => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      setElapsedMs(Math.round(now - mountedAtRef.current));
    }, 80);

    return () => {
      window.clearInterval(tick);
    };
  }, []);

  // Advance displayed stage strictly up to the REAL completed boot stage at a human-readable One UI cadence
  useEffect(() => {
    if (visualStageIdx >= actualStageIdx) return;

    const stepCadenceMs = reducedMotion ? 45 : 470;
    const timer = window.setTimeout(() => {
      setVisualStageIdx((prev) => Math.min(actualStageIdx, prev + 1));
    }, stepCadenceMs);

    return () => window.clearTimeout(timer);
  }, [actualStageIdx, visualStageIdx, reducedMotion]);

  // Release splash cleanly once real boot is complete, every real stage was readable, and minimum One UI dwell elapsed
  useEffect(() => {
    if (phase !== 'active') return;
    const minDwellMs = reducedMotion ? 260 : 2650;
    const maxSafetyMs = reducedMotion ? 1200 : 4800;

    const canRelease = shouldReleaseSplash({
      isBootComplete: bootState.isComplete,
      elapsedMs,
      minDwellMs,
      maxSafetyMs,
      visualStageIndex: visualStageIdx,
      totalStages: BOOT_STAGE_SEQUENCE.length,
    });

    if (canRelease) {
      setPhase('exiting');
    }
  }, [bootState.isComplete, elapsedMs, phase, reducedMotion, visualStageIdx]);

  useEffect(() => {
    if (phase !== 'exiting') return;
    const exitDuration = reducedMotion ? 120 : 420;
    const exitTimer = window.setTimeout(() => {
      onCompleteRef.current();
    }, exitDuration);
    return () => window.clearTimeout(exitTimer);
  }, [phase, reducedMotion]);

  const isExiting = phase === 'exiting';
  const isDark = theme === 'dark';

  const displayedStageDesc =
    BOOT_STAGE_SEQUENCE[Math.min(visualStageIdx, BOOT_STAGE_SEQUENCE.length - 1)];
  const displayedPercent =
    visualStageIdx >= actualStageIdx
      ? bootState.percent
      : displayedStageDesc.basePercent;

  const displayedHeadline = useMemo(() => {
    if (displayedStageDesc.id === bootState.stage) {
      return bootState.headline;
    }
    return displayedStageDesc.defaultHeadline;
  }, [bootState.headline, bootState.stage, displayedStageDesc]);

  const displayedDetail = useMemo(
    () => formatBootStageDetail(displayedStageDesc.id, bootState),
    [bootState, displayedStageDesc.id]
  );

  const hasHydratedMetrics =
    visualStageIdx >= getBootStageIndex('DATA_HYDRATED') &&
    (bootState.metrics.machineCount > 0 || bootState.metrics.recordCount > 0);

  const hasHealthMetric =
    visualStageIdx >= getBootStageIndex('COGNITION_SYNC') &&
    bootState.metrics.fleetHealthScore !== null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Initialisation de GMAO Field Ledger"
      aria-hidden={isExiting}
      className={`fixed inset-0 z-[100] min-h-dvh w-full flex justify-center select-none no-print transition-all duration-400 ease-out ${
        isDark
          ? 'bg-[#09090B] text-[#F4F4F5]'
          : 'bg-[#F2F4F7] text-[#0F172A]'
      } ${
        isExiting
          ? 'opacity-0 scale-[1.03] pointer-events-none'
          : 'opacity-100 scale-100'
      }`}
    >
      {/* Ambient Samsung One UI Radial Depth Surface */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: isDark
            ? 'radial-gradient(circle at 50% 34%, rgba(147, 197, 253, 0.10) 0%, rgba(24, 24, 27, 0.35) 42%, rgba(9, 9, 11, 0) 74%)'
            : 'radial-gradient(circle at 50% 34%, rgba(3, 105, 161, 0.09) 0%, rgba(255, 255, 255, 0.45) 38%, rgba(242, 244, 247, 0) 72%)',
        }}
      />

      {/* Centered Mobile Shell Composition (max-w-[430px]) */}
      <div className="relative z-10 w-full max-w-[430px] min-h-dvh pt-safe pb-safe px-6 flex flex-col items-center justify-between">
        {/* Top One UI Header Breathing Space + Subtle Build Stamp */}
        <div className="w-full pt-5 flex items-center justify-between text-[10px] font-mono tracking-[0.14em] uppercase">
          <span className={isDark ? 'text-zinc-500' : 'text-slate-400'}>
            ONE UI FIELD OS
          </span>
          <span
            className={`px-2 py-0.5 rounded-full border ${
              isDark
                ? 'bg-white/[0.06] border-white/10 text-zinc-400'
                : 'bg-white/80 border-slate-200/80 text-slate-500'
            }`}
          >
            {bootState.backend || 'INIT'}
          </span>
        </div>

        {/* Center Focal One UI Brand Composition */}
        <div className="w-full flex flex-col items-center text-center my-auto py-6">
          {/* Squircle App Emblem with Calm Precision Halo */}
          <div className="relative flex items-center justify-center mb-7 splash-emblem-in">
            <div
              aria-hidden="true"
              className={`absolute -inset-3.5 rounded-[36px] border transition-colors duration-500 ${
                isDark
                  ? 'border-white/12 bg-white/[0.04] shadow-[0_14px_40px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl'
                  : 'border-[#0369A1]/14 bg-white/75 shadow-[0_14px_34px_rgba(3,105,161,0.10)]'
              }`}
            />
            <div
              aria-hidden="true"
              className={`absolute -inset-6 rounded-[42px] border border-dashed splash-ring-spin ${
                isDark ? 'border-sky-300/20' : 'border-[#0369A1]/18'
              }`}
            />
            <img
              src="/pwa-192x192.png"
              alt="Icône Nexus GMAO"
              width={96}
              height={96}
              className={`relative w-[96px] h-[96px] rounded-[28px] ${
                isDark
                  ? 'shadow-[0_16px_36px_rgba(0,0,0,0.72)] ring-1 ring-white/15'
                  : 'shadow-[0_14px_30px_rgba(3,105,161,0.22)]'
              }`}
            />
          </div>

          {/* Primary App Identity */}
          <div className="space-y-1.5 splash-text-in">
            <h2
              className={`text-[26px] font-extrabold tracking-tight leading-tight ${
                isDark ? 'text-[#F4F4F5]' : 'text-[#0F172A]'
              }`}
            >
              Nexus GMAO
            </h2>
            <p
              className={`font-mono text-[11px] font-bold tracking-[0.16em] uppercase ${
                isDark ? 'text-[#93C5FD]' : 'text-[#0369A1]'
              }`}
            >
              NEXUS · Ingénierie &amp; Maintenance
            </p>
          </div>

          {/* Real Boot Verification Telemetry Card (Samsung One UI Crafted Surface) */}
          <div
            className={`w-full max-w-[332px] mt-8 rounded-[26px] p-4 border text-left transition-all duration-300 splash-text-in ${
              isDark
                ? 'bg-zinc-900/65 border-white/12 shadow-[0_18px_42px_-12px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-2xl'
                : 'bg-white/95 border-slate-200/90 shadow-[0_12px_32px_-10px_rgba(15,23,42,0.10)]'
            }`}
          >
            {/* Top Progress Row */}
            <div className="flex items-center justify-between gap-2 mb-2">
              <span
                className={`text-[12px] font-bold truncate ${
                  isDark ? 'text-zinc-100' : 'text-slate-900'
                }`}
              >
                {displayedHeadline}
              </span>
              <span
                className={`font-mono text-[11px] font-extrabold tabular-nums shrink-0 ${
                  isDark ? 'text-[#93C5FD]' : 'text-[#0369A1]'
                }`}
              >
                {displayedPercent}%
              </span>
            </div>

            {/* Smooth One UI Progress Track */}
            <div
              className={`h-1.5 w-full rounded-full overflow-hidden ${
                isDark ? 'bg-white/10' : 'bg-slate-200/90'
              }`}
            >
              <div
                className={`h-full rounded-full transition-all duration-500 ease-out ${
                  isDark
                    ? 'bg-gradient-to-r from-[#3B82F6] via-[#60A5FA] to-[#86EFAC]'
                    : 'bg-gradient-to-r from-[#0369A1] via-[#0284C7] to-[#047857]'
                }`}
                style={{ width: `${displayedPercent}%` }}
              />
            </div>

            {/* Live Verified Telemetry Line */}
            <p
              className={`mt-2 font-mono text-[10.5px] leading-snug tabular-nums truncate ${
                isDark ? 'text-zinc-400' : 'text-slate-500'
              }`}
            >
              {displayedDetail}
            </p>

            {/* 4-Stage Real Verification Checklist Rail */}
            <div
              className={`mt-3.5 pt-3 border-t grid grid-cols-4 gap-1.5 ${
                isDark ? 'border-white/10' : 'border-slate-100'
              }`}
            >
              {VISIBLE_CHECK_STAGES.map(({ id, label, Icon }) => {
                const idx = getBootStageIndex(id);
                const isDone =
                  visualStageIdx >= idx && bootState.completedStages.includes(id);
                const isActive = visualStageIdx === idx - 1 && !isDone;
                return (
                  <div
                    key={id}
                    className="flex flex-col items-center gap-1 text-center"
                  >
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center border transition-all duration-300 ${
                        isDone
                          ? isDark
                            ? 'bg-emerald-400/15 border-emerald-400/35 text-emerald-300'
                            : 'bg-emerald-50 border-emerald-200 text-[#047857]'
                          : isActive
                          ? isDark
                            ? 'bg-sky-400/15 border-sky-400/35 text-sky-300 animate-pulse'
                            : 'bg-sky-50 border-sky-200 text-[#0369A1] animate-pulse'
                          : isDark
                          ? 'bg-white/[0.04] border-white/10 text-zinc-500'
                          : 'bg-slate-50 border-slate-200/80 text-slate-400'
                      }`}
                    >
                      {isDone ? (
                        <Check className="w-3.5 h-3.5 stroke-[2.6]" />
                      ) : (
                        <Icon className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <span
                      className={`text-[9.5px] font-semibold tracking-tight ${
                        isDone
                          ? isDark
                            ? 'text-zinc-200'
                            : 'text-slate-800'
                          : isDark
                          ? 'text-zinc-500'
                          : 'text-slate-400'
                      }`}
                    >
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Verified Fleet Snapshot Strip (Populated ONLY with real loaded data) */}
            <div
              className={`mt-3 pt-2.5 border-t flex items-center justify-between gap-1.5 font-mono text-[10px] tabular-nums ${
                isDark
                  ? 'border-white/8 text-zinc-400'
                  : 'border-slate-100 text-slate-500'
              }`}
            >
              <span>
                {hasHydratedMetrics
                  ? `${bootState.metrics.machineCount} mach. · ${bootState.metrics.recordCount} fiches`
                  : 'Lecture stockage...'}
              </span>
              <span
                className={`font-bold ${
                  hasHealthMetric
                    ? (bootState.metrics.fleetHealthScore ?? 0) >= 85
                      ? isDark
                        ? 'text-emerald-300'
                        : 'text-[#047857]'
                      : (bootState.metrics.fleetHealthScore ?? 0) >= 65
                      ? isDark
                        ? 'text-amber-300'
                        : 'text-[#B45309]'
                      : isDark
                      ? 'text-rose-300'
                      : 'text-[#BE123C]'
                    : isDark
                    ? 'text-zinc-500'
                    : 'text-slate-400'
                }`}
              >
                {hasHealthMetric
                  ? `Santé ${bootState.metrics.fleetHealthScore}/100`
                  : `${bootState.totalElapsedMs} ms`}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom One UI Industrial Standards Signature */}
        <footer className="pb-6 pt-3 flex flex-col items-center gap-1.5 text-center splash-text-in">
          <div
            className={`flex items-center gap-2 font-mono text-[10px] font-semibold tracking-[0.16em] uppercase ${
              isDark ? 'text-zinc-500' : 'text-slate-400'
            }`}
          >
            <span>ISO 14224</span>
            <span aria-hidden="true">·</span>
            <span>EN 13306</span>
            <span aria-hidden="true">·</span>
            <span>IEC 81346</span>
          </div>
          <span
            className={`text-[10px] font-medium ${
              isDark ? 'text-zinc-600' : 'text-slate-400/90'
            }`}
          >
            Offline-First · Cognition Déterministe
          </span>
        </footer>
      </div>
    </div>
  );
};
