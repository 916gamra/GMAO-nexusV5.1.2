/**
 * @file TimeTravelInspectorModal.tsx
 * @module presentation/components/trust/TimeTravelInspectorModal
 * @description
 * Forensic Time-Travel Inspector Modal (Phase 4):
 *  - Reconstructs exact historical GMAO entity state at any sequence number via DeltaWalSnapshotStore
 *  - Verifies per-entry FNV-1a checksums and displays field-level Avant -> Après diffs
 *  - Seals & verifies binary NXWL archives (41-byte header + gzip + SHA-256) via OpfsWorkerStorageBridge
 *  - Supports exporting & offline re-importing .nxwl binary forensic archives
 *  - Runs a non-destructive 1-bit tamper self-test proving both SHA-256 & FNV-1a rejection
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  HardDrive,
  History,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Upload,
  X,
} from 'lucide-react';
import { useModalDialogA11y } from '../../hooks/useModalDialogA11y';
import {
  buildForensicWalFromAuditEvents,
  inspectNxwlBinaryArchive,
  inspectSequenceState,
  runZeroTrustTamperProof,
  sealAndVerifyNxwlEnvelope,
  type ForensicAuditInput,
  type ForensicWalContext,
  type SealedNxwlVerificationReport,
  type ZeroTrustTamperProofReport,
} from '../../../application/services/forensics/TimeTravelForensicService';
import TimeTravelSnapshotDetailPane from './TimeTravelSnapshotDetailPane';
import { useAuth } from '../../../context/AuthContext';
import {
  AuthorizationService,
  type AuthActor,
} from '../../../core/security/AuthorizationService';
import { ROLES, normalizeRole } from '../../../core/security/Roles';

export interface TimeTravelInspectorModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly auditEvents: readonly ForensicAuditInput[];
  readonly currentUser?: AuthActor | null;
  readonly onNotify?: (message: string, type?: string) => void;
}

function triggerBinaryDownload(bytes: Uint8Array<ArrayBuffer>, filename: string): void {
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  return `${(bytes / 1024).toFixed(2)} Ko`;
}

function formatShortTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function TimeTravelInspectorModal({
  open,
  onClose,
  auditEvents,
  currentUser,
  onNotify,
}: Readonly<TimeTravelInspectorModalProps>) {
  const auth = useAuth();
  const effectiveUser = (
    currentUser !== undefined ? currentUser : auth?.user ?? auth?.currentUser ?? null
  ) as AuthActor | null;
  const isAdmin =
    Boolean(effectiveUser) &&
    normalizeRole(effectiveUser.role) === ROLES.ADMIN &&
    AuthorizationService.hasPermission(effectiveUser, 'settings.manage') &&
    AuthorizationService.hasPermission(effectiveUser, 'users.manage');

  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  useModalDialogA11y({ open: open && isAdmin, onClose, dialogRef });

  const liveWalContext = useMemo<ForensicWalContext>(
    () => buildForensicWalFromAuditEvents(auditEvents),
    [auditEvents]
  );

  const [importedArchiveContext, setImportedArchiveContext] = useState<ForensicWalContext | null>(
    null
  );
  const activeContext = importedArchiveContext ?? liveWalContext;

  const [targetSeq, setTargetSeq] = useState<number>(activeContext.headSeq);
  const [entityFilter, setEntityFilter] = useState<string>('ALL');
  const [sealingNxwl, setSealingNxwl] = useState(false);
  const [sealReport, setSealReport] = useState<SealedNxwlVerificationReport | null>(null);
  const [runningTamperProof, setRunningTamperProof] = useState(false);
  const [tamperReport, setTamperReport] = useState<ZeroTrustTamperProofReport | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTargetSeq(activeContext.headSeq);
    setEntityFilter('ALL');
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [open, activeContext.headSeq, activeContext.sourceLabel]);

  const inspection = useMemo(
    () => inspectSequenceState(activeContext, targetSeq),
    [activeContext, targetSeq]
  );

  const filteredTimeline = useMemo(() => {
    if (entityFilter === 'ALL') return activeContext.timeline;
    return activeContext.timeline.filter((item) => item.entityType === entityFilter);
  }, [activeContext.timeline, entityFilter]);

  const handleSealAndVerify = useCallback(async () => {
    if (!isAdmin) return;
    setSealingNxwl(true);
    setArchiveError(null);
    try {
      const report = await sealAndVerifyNxwlEnvelope(activeContext.store, Date.now());
      setSealReport(report);
      onNotify?.(
        `Enveloppe NXWL scellée et vérifiée (${report.activeBackend} · SHA-256 ${report.meta.payloadSha256Hex.slice(0, 12)}…)`,
        'success'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur de scellement NXWL';
      setArchiveError(msg);
      onNotify?.(`Échec du scellement NXWL : ${msg}`, 'error');
    } finally {
      setSealingNxwl(false);
    }
  }, [activeContext.store, isAdmin, onNotify]);

  const handleExportNxwl = useCallback(() => {
    if (!isAdmin || !sealReport || sealReport.envelopeBytes.byteLength === 0) return;
    const dateTag = new Date(sealReport.meta.flushedAtMs).toISOString().slice(0, 10);
    const filename = `NEXUS_FORENSIC_WAL_SEQ${sealReport.meta.flushedSeq}_${dateTag}.nxwl`;
    triggerBinaryDownload(sealReport.envelopeBytes, filename);
    onNotify?.(`Archive binaire .nxwl exportée : ${filename}`, 'success');
  }, [isAdmin, sealReport, onNotify]);

  const handleRunTamperProof = useCallback(async () => {
    if (!isAdmin) return;
    setRunningTamperProof(true);
    try {
      const report = await runZeroTrustTamperProof(activeContext.store, Date.now());
      setTamperReport(report);
    } finally {
      setRunningTamperProof(false);
    }
  }, [activeContext.store, isAdmin]);

  const handleImportNxwlFile = useCallback(
    async (file: File | null) => {
      if (!isAdmin || !file) return;
      setArchiveError(null);
      const buffer = await file.arrayBuffer();
      const parsed = await inspectNxwlBinaryArchive(new Uint8Array(buffer), file.name);
      if ('errorCode' in parsed) {
        setArchiveError(`Archive .nxwl rejetée : ${parsed.errorCode}`);
        onNotify?.(`Archive .nxwl invalide ou altérée (${parsed.errorCode})`, 'error');
        return;
      }
      setImportedArchiveContext(parsed.context);
      setTargetSeq(parsed.context.headSeq);
      setSealReport(null);
      setTamperReport(null);
      onNotify?.(
        `Archive .nxwl vérifiée (${parsed.context.headSeq} séquences · ${formatByteSize(parsed.byteLength)})`,
        'success'
      );
    },
    [isAdmin, onNotify]
  );

  if (!open || !isAdmin || typeof document === 'undefined') return null;

  const canStepBack = inspection.targetSeq > activeContext.baseSeq;
  const canStepForward = inspection.targetSeq < activeContext.headSeq;
  const compressionSavingsPct =
    sealReport && sealReport.meta.rawByteLength > 0
      ? Math.max(
          0,
          Math.round((1 - sealReport.meta.envelopeByteLength / sealReport.meta.rawByteLength) * 100)
        )
      : 0;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Fermer la machine à remonter le temps"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs cursor-default"
      />
      <dialog
        ref={dialogRef}
        open
        aria-modal="true"
        aria-labelledby="time-travel-inspector-title"
        data-testid="time-travel-inspector-modal"
        tabIndex={-1}
        className="relative z-10 m-0 p-0 text-inherit w-full max-w-6xl max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden focus:outline-none"
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-950/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="nexus-icon-box w-10 h-10 rounded-xl flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="time-travel-inspector-title"
                  className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100 leading-tight"
                >
                  Historique Temporel — Inspecteur d&apos;Audit (Lecture Seule)
                </h2>
                <span className="px-2 py-0.5 rounded-md font-mono text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/70 shrink-0">
                  {activeContext.sourceLabel}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                Reconstitution chronologique en lecture seule à partir du journal d&apos;audit, contrôle
                d&apos;intégrité et archives scellées (.nxwl). Aucune écriture sur le SSOT.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l’inspecteur d’historique temporel"
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white flex items-center justify-center cursor-pointer transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div
          ref={bodyScrollRef}
          data-testid="time-travel-modal-body"
          className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4"
        >
          {/* 4-KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
              <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Position Temporelle WAL
              </div>
              <div
                data-testid="time-travel-seq-kpi"
                className="text-lg font-black font-mono tabular-nums text-sky-700 dark:text-sky-400 mt-1"
              >
                seq #{inspection.targetSeq}{' '}
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  / {activeContext.headSeq}
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
              <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Entités Reconstruites
              </div>
              <div className="text-lg font-black font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {inspection.reconstructedEntities.length}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
              <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Intégrité FNV-1a WAL
              </div>
              <div className="text-sm font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1.5 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{activeContext.verifiedChecksums} bloc(s) vérifié(s)</span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
              <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Enveloppe NXWL (OPFS)
              </div>
              <div className="text-sm font-black font-mono tabular-nums text-slate-800 dark:text-slate-100 mt-1.5 truncate">
                {sealReport
                  ? `${sealReport.activeBackend} · ${sealReport.meta.compression.toUpperCase()} (-${compressionSavingsPct}%)`
                  : 'Prête au scellement'}
              </div>
            </div>
          </div>

          {/* Forensic Actions Bar: Seal NXWL, Export, Import Archive, Tamper Self-Test */}
          <div className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="time-travel-seal-nxwl-btn"
                  onClick={() => void handleSealAndVerify()}
                  disabled={sealingNxwl}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
                >
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>
                    {sealingNxwl
                      ? 'Scellement NXWL...'
                      : 'Sceller & Vérifier Enveloppe NXWL (OPFS)'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="time-travel-tamper-proof-btn"
                  onClick={() => void handleRunTamperProof()}
                  disabled={runningTamperProof}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-900/40 transition cursor-pointer disabled:opacity-60"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>
                    {runningTamperProof
                      ? 'Test en cours...'
                      : 'Auto-Test Anti-Altération (1-bit flip)'}
                  </span>
                </button>

                {sealReport && (
                  <button
                    type="button"
                    data-testid="time-travel-export-nxwl-btn"
                    onClick={handleExportNxwl}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Exporter Archive .nxwl</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".nxwl,application/octet-stream"
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0] ?? null;
                    void handleImportNxwlFile(selected);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Inspecter .nxwl hors-ligne</span>
                </button>
                {importedArchiveContext && (
                  <button
                    type="button"
                    onClick={() => {
                      setImportedArchiveContext(null);
                      setArchiveError(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-sky-700 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Revenir au SSOT Live</span>
                  </button>
                )}
              </div>
            </div>

            {archiveError && (
              <div
                role="alert"
                className="p-3 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs font-bold text-rose-800 dark:text-rose-200 flex items-center gap-2"
              >
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{archiveError}</span>
              </div>
            )}

            {sealReport && (
              <div
                data-testid="time-travel-nxwl-seal-card"
                className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black text-emerald-800 dark:text-emerald-300">
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      Enveloppe NXWL v1 scellée &amp; réhydratée avec succès (seq #
                      {sealReport.hydratedSeq} · {sealReport.hydratedEntityCount} entité(s))
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    {formatByteSize(sealReport.meta.rawByteLength)} ➔{' '}
                    {formatByteSize(sealReport.meta.envelopeByteLength)} (
                    {sealReport.meta.compression.toUpperCase()} · {sealReport.activeBackend})
                  </span>
                </div>
                <div
                  data-testid="time-travel-nxwl-sha256"
                  className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all"
                >
                  SHA-256 : {sealReport.meta.payloadSha256Hex}
                </div>
              </div>
            )}

            {tamperReport && (
              <div
                data-testid="time-travel-tamper-proof-card"
                className={`p-3.5 rounded-xl border space-y-1.5 ${
                  tamperReport.allProofsPassed
                    ? 'border-rose-300 dark:border-rose-800 bg-rose-50/75 dark:bg-rose-950/35'
                    : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-black text-rose-800 dark:text-rose-200">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>
                    Double Preuve Anti-Altération Validée (clones isolés en mémoire — SSOT intact)
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[11px]">
                  <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-rose-200 dark:border-rose-900/70 text-rose-900 dark:text-rose-200">
                    1. Flip 1 bit enveloppe NXWL ➔ <strong>{tamperReport.nxwlErrorCode}</strong>
                  </div>
                  <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-rose-200 dark:border-rose-900/70 text-rose-900 dark:text-rose-200">
                    2. Altération entrée WAL FNV-1a ➔ <strong>{tamperReport.walErrorCode}</strong>
                    {tamperReport.usedIsolatedProbeForEmptyWal ? ' (sonde isolée)' : ''}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Interactive Timeline Scrubber */}
          {activeContext.headSeq > 0 ? (
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="time-travel-seq-slider"
                  className="text-xs font-black text-slate-900 dark:text-slate-100"
                >
                  Curseur Temporel Point-in-Time (Séquence #{activeContext.baseSeq} ➔ #
                  {activeContext.headSeq})
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Aller à la séquence initiale"
                    disabled={!canStepBack}
                    onClick={() => setTargetSeq(activeContext.baseSeq)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="time-travel-prev-btn"
                    aria-label="Séquence précédente"
                    disabled={!canStepBack}
                    onClick={() => setTargetSeq((prev) => Math.max(activeContext.baseSeq, prev - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Précédent</span>
                  </button>
                  <button
                    type="button"
                    data-testid="time-travel-next-btn"
                    aria-label="Séquence suivante"
                    disabled={!canStepForward}
                    onClick={() => setTargetSeq((prev) => Math.min(activeContext.headSeq, prev + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    <span>Suivant</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Aller à la dernière séquence"
                    disabled={!canStepForward}
                    onClick={() => setTargetSeq(activeContext.headSeq)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <input
                id="time-travel-seq-slider"
                data-testid="time-travel-seq-slider"
                type="range"
                min={activeContext.baseSeq}
                max={activeContext.headSeq}
                step={1}
                value={inspection.targetSeq}
                onChange={(e) => setTargetSeq(Number(e.target.value))}
                className="w-full accent-sky-600 cursor-pointer"
              />
            </div>
          ) : (
            <div
              data-testid="time-travel-empty-state"
              className="p-6 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 text-center space-y-2"
            >
              <History className="w-7 h-7 text-slate-400 mx-auto" />
              <div className="text-sm font-black text-slate-800 dark:text-slate-100">
                Journal WAL Forensique Vierge (0 mutation enregistrée)
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
                En mode usine vierge (Zero Silent Seed), aucune transaction artificielle n’est
                injectée. Chaque ajustement de stock, archivage machine, validation ou budget
                génère automatiquement un bloc WAL chaîné et vérifiable ci-dessus.
              </p>
            </div>
          )}

          {/* Split Master-Detail Forensics View */}
          {activeContext.headSeq > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left Pane: Chronological WAL Entries */}
              <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden min-w-0">
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-black text-slate-900 dark:text-slate-100">
                    Journal WAL ({filteredTimeline.length})
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs">
                    <Filter className="w-3.5 h-3.5 text-slate-400" />
                    <span className="sr-only">Filtrer par type d’entité</span>
                    <select
                      value={entityFilter}
                      onChange={(e) => setEntityFilter(e.target.value)}
                      className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-700 dark:text-slate-200"
                    >
                      <option value="ALL">Toutes entités ({activeContext.timeline.length})</option>
                      {activeContext.entityTypes.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="max-h-[460px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {[...filteredTimeline].reverse().map((entry) => {
                    const isSelected = entry.seq === inspection.targetSeq;
                    const isFuture = entry.seq > inspection.targetSeq;
                    return (
                      <button
                        key={entry.seq}
                        type="button"
                        data-testid={`time-travel-wal-entry-${entry.seq}`}
                        onClick={() => setTargetSeq(entry.seq)}
                        className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-sky-50/90 dark:bg-sky-950/40 border-l-4 border-l-sky-600 dark:border-l-sky-400'
                            : isFuture
                              ? 'opacity-55 hover:opacity-100 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono tabular-nums text-[11px] font-black text-sky-700 dark:text-sky-400">
                            seq #{entry.seq}
                          </span>
                          <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                            {formatShortTime(entry.timestampIso)}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                          {entry.actionType}
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <span className="font-mono text-[10.5px] text-slate-600 dark:text-slate-300 truncate">
                            {entry.entityType}:{entry.entityId}
                          </span>
                          <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400 shrink-0">
                            0x{entry.crc32Hex}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Right Pane: Diff + Reconstructed Snapshot */}
              <div className="lg:col-span-7 min-w-0">
                <TimeTravelSnapshotDetailPane
                  targetSeq={inspection.targetSeq}
                  selectedEntry={inspection.selectedEntry}
                  diffRows={inspection.diffRows}
                  changedFieldCount={inspection.changedFieldCount}
                  reconstructedEntities={inspection.reconstructedEntities}
                />
              </div>
            </div>
          )}
        </div>
      </dialog>
    </div>,
    document.body
  );
}
