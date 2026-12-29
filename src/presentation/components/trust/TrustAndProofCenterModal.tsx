/**
 * @file TrustAndProofCenterModal.tsx
 * @module presentation/components/trust/TrustAndProofCenterModal
 * @description
 * Zero-Trust & Verifiable Engineering Center Modal.
 * Exposes all 5 mission-critical verification engines on live GMAO SSOT state:
 *  1. Live Self-Diagnostic Console + Signed Integrity Certificate
 *  2. Tamper-Evident SHA-256 Cryptographic Audit Chain + Isolated Tamper Simulation
 *  3. Glass-Box Explainable Math Proof + Live Excel EN/FR Formula Copy & .xlsx Export
 *  4. Physical Presence Anti-Pencil-Whipping HMAC-SHA256 QR & Claim Verifier
 *  5. Zero Lock-In Sovereign Standalone Offline HTML Vault Generator
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Archive,
  Calculator,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Fingerprint,
  Link2,
  Play,
  Printer,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useGmaoStore } from '../../../store/useGmaoStore';
import { useModalDialogA11y } from '../../hooks/useModalDialogA11y';
import {
  ExplainableMathProofEngine,
  type ExplainableMathProof,
} from '../../../domain/trust/ExplainableMathProofEngine';
import type { SystemIntegrityCertificate } from '../../../domain/trust/SystemSelfDiagnosticEngine';
import type {
  ChainVerificationReport,
  SealedAuditBlock,
} from '../../../infrastructure/security/CryptographicAuditChain';
import {
  PhysicalPresenceVerifier,
  type PresenceVerificationVerdict,
} from '../../../domain/trust/PhysicalPresenceVerifier';
import {
  buildAutonomousVaultFromStore,
  buildLiveExcelProofWorkbook,
  buildStockProofForSku,
  runLiveStoreDiagnostic,
  sealAndVerifyStoreAuditChain,
  simulateIsolatedTamperOnChain,
  type TrustRawRecord,
} from '../../../application/services/trust/ZeroTrustAuditAdapter';

export type TrustCenterTabId = 'diagnostic' | 'chain' | 'proof' | 'presence' | 'vault';

export interface TrustAndProofCenterModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: TrustCenterTabId;
  initialProof?: ExplainableMathProof | null;
  factoryName?: string;
  actorName?: string;
  onNotify?: (message: string, type?: string) => void;
}

const TAB_ITEMS: ReadonlyArray<{
  id: TrustCenterTabId;
  label: string;
  icon: typeof ShieldCheck;
}> = [
  { id: 'diagnostic', label: 'Diagnostic Live', icon: ShieldCheck },
  { id: 'chain', label: 'Chaîne SHA-256', icon: Link2 },
  { id: 'proof', label: 'Preuve Math & Excel', icon: Calculator },
  { id: 'presence', label: 'Présence QR (HMAC)', icon: QrCode },
  { id: 'vault', label: 'Coffre Souverain HTML', icon: Archive },
];

const ANOMALY_LABELS: Record<string, string> = {
  INVALID_ASSET_QR_SIGNATURE: 'Signature QR HMAC invalide ou falsifiée',
  GALLERY_UPLOAD_REJECTED: 'Import depuis la galerie rejeté (caméra live requise)',
  IMPOSSIBLE_EXECUTION_SPEED: 'Durée physiquement impossible (clôture fictive / pencil-whipping)',
  CLOCK_ROLLBACK_DETECTED: 'Incohérence horloge (clôture antérieure à l’ouverture)',
  DUPLICATE_EVIDENCE_IMAGE_HASH: 'Photo déjà recyclée sur un autre ordre de travail',
};

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeText(raw: unknown, fallback = ''): string {
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  return fallback;
}

function resolveActiveProof(params: {
  readonly proofMode: 'CUSTOM' | 'STOCK' | 'WEIBULL' | 'RPN';
  readonly initialProof: ExplainableMathProof | null;
  readonly selectedSku: string;
  readonly firstSku: string | undefined;
  readonly firstMachineTag: string | undefined;
  readonly rawStock: readonly TrustRawRecord[];
  readonly mouvements: readonly TrustRawRecord[];
  readonly rpnSafety: number;
  readonly rpnProd: number;
  readonly rpnProb: number;
}): ExplainableMathProof {
  if (params.proofMode === 'CUSTOM' && params.initialProof) {
    return params.initialProof;
  }
  if (params.proofMode === 'STOCK') {
    const ref = params.selectedSku || params.firstSku || 'SKU-DEMO';
    return buildStockProofForSku(ref, params.rawStock, params.mouvements);
  }
  if (params.proofMode === 'RPN') {
    return ExplainableMathProofEngine.proveDynamicRpn({
      workOrderId: 'BT-RCM-LIVE',
      safetyImpact: params.rpnSafety,
      productionImpact: params.rpnProd,
      probability: params.rpnProb,
    });
  }
  return ExplainableMathProofEngine.proveWeibullConditionalRisk({
    assetTag: params.firstMachineTag ?? 'MAC01-PWR-M01',
    beta: 2.6,
    etaHours: 4000,
    currentAgeHours: 2800,
    horizonDeltaHours: 500,
  });
}

export default function TrustAndProofCenterModal({
  open,
  onClose,
  initialTab = 'diagnostic',
  initialProof = null,
  factoryName = 'NEXUS GMAO',
  actorName = 'Administrateur',
  onNotify,
}: Readonly<TrustAndProofCenterModalProps>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useModalDialogA11y({ open, onClose, dialogRef });

  const rawStock = useGmaoStore((s) => s.rawStock) as unknown as readonly TrustRawRecord[];
  const mouvements = useGmaoStore((s) => s.mouvements) as unknown as readonly TrustRawRecord[];
  const machines = useGmaoStore((s) => s.machines) as unknown as readonly TrustRawRecord[];
  const correctiveInterventions = useGmaoStore(
    (s) => s.correctiveInterventions
  ) as unknown as readonly TrustRawRecord[];
  const auditEvents = useGmaoStore((s) => s.auditEvents) as unknown as readonly TrustRawRecord[];

  const [activeTab, setActiveTab] = useState<TrustCenterTabId>(initialTab);

  // 1. Live Self-Diagnostic state
  const [cert, setCert] = useState<SystemIntegrityCertificate | null>(null);
  const [runningDiag, setRunningDiag] = useState(false);

  // 2. Cryptographic Audit Chain state
  const [sealedChain, setSealedChain] = useState<readonly SealedAuditBlock[]>([]);
  const [chainReport, setChainReport] = useState<ChainVerificationReport | null>(null);
  const [tamperReport, setTamperReport] = useState<ChainVerificationReport | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);

  // 3. Glass-Box Explainable Math Proof state
  const [proofMode, setProofMode] = useState<'CUSTOM' | 'STOCK' | 'WEIBULL' | 'RPN'>(
    initialProof ? 'CUSTOM' : 'WEIBULL'
  );
  const [selectedSku, setSelectedSku] = useState<string>('');
  const [rpnSafety, setRpnSafety] = useState<number>(4);
  const [rpnProd, setRpnProd] = useState<number>(3);
  const [rpnProb, setRpnProb] = useState<number>(4);
  const [copiedFormula, setCopiedFormula] = useState<'EN' | 'FR' | null>(null);
  const [exportingXlsx, setExportingXlsx] = useState(false);

  // 4. Physical Presence Verifier state
  const [presenceAssetTag, setPresenceAssetTag] = useState<string>('MAC01-PWR-M01');
  const [presenceSecret, setPresenceSecret] = useState<string>('NEXUS_FACTORY_QR_KEY_V1');
  const [signedQrToken, setSignedQrToken] = useState<string>('');
  const [scannedInput, setScannedInput] = useState<string>('');
  const [captureSource, setCaptureSource] = useState<'LIVE_CAMERA_STREAM' | 'FILE_PICKER_GALLERY'>(
    'LIVE_CAMERA_STREAM'
  );
  const [standardMinutes, setStandardMinutes] = useState<number>(45);
  const [elapsedMinutes, setElapsedMinutes] = useState<number>(36);
  const [simulateReusedPhoto, setSimulateReusedPhoto] = useState<boolean>(false);
  const [presenceVerdict, setPresenceVerdict] = useState<PresenceVerificationVerdict | null>(null);

  // 5. Autonomous HTML Vault state
  const [vaultPreview, setVaultPreview] = useState<{
    sha256Checksum: string;
    suggestedFileName: string;
    assetCount: number;
    stockCount: number;
    htmlContent: string;
  } | null>(null);
  const [buildingVault, setBuildingVault] = useState(false);

  const skuOptions = useMemo(() => {
    return rawStock
      .map((s) => ({
        ref: safeText(s.ref ?? s.Ref ?? s.code).trim().toUpperCase(),
        designation: safeText(s.designation ?? s.name),
      }))
      .filter((s) => s.ref.length > 0)
      .slice(0, 80);
  }, [rawStock]);

  const machineTagOptions = useMemo(() => {
    return machines
      .filter((m) => safeText(m.status ?? m.statut).toUpperCase() !== 'ARCHIVEE')
      .map((m) =>
        safeText(m.functional_location_tag ?? m.id_machine_registered ?? m.code).trim()
      )
      .filter((t) => t.length > 0)
      .slice(0, 60);
  }, [machines]);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    if (initialProof) {
      setProofMode('CUSTOM');
    } else if (skuOptions.length > 0 && !selectedSku) {
      setSelectedSku(skuOptions[0]?.ref ?? '');
    }
    if (machineTagOptions.length > 0) {
      setPresenceAssetTag(machineTagOptions[0] ?? 'MAC01-PWR-M01');
    }
  }, [open, initialTab, initialProof, skuOptions, selectedSku, machineTagOptions]);

  const handleRunDiagnostic = useCallback(async () => {
    setRunningDiag(true);
    try {
      const result = await runLiveStoreDiagnostic({
        rawStock,
        mouvements,
        machines,
        correctiveInterventions,
      });
      setCert(result);
    } finally {
      setRunningDiag(false);
    }
  }, [rawStock, mouvements, machines, correctiveInterventions]);

  const handleVerifyAuditChain = useCallback(async () => {
    setVerifyingChain(true);
    setTamperReport(null);
    try {
      const res = await sealAndVerifyStoreAuditChain(auditEvents);
      setSealedChain(res.chain);
      setChainReport(res.report);
    } finally {
      setVerifyingChain(false);
    }
  }, [auditEvents]);

  const handleSimulateTamper = useCallback(async () => {
    const res = await simulateIsolatedTamperOnChain(sealedChain);
    setTamperReport(res);
  }, [sealedChain]);

  const handleGenerateQr = useCallback(async () => {
    const cleanTag = presenceAssetTag.trim() || 'MAC01-PWR-M01';
    const cleanSecret = presenceSecret.trim() || 'NEXUS_FACTORY_QR_KEY_V1';
    const token = await PhysicalPresenceVerifier.generateSignedAssetQrPayload(
      cleanTag,
      cleanSecret
    );
    setSignedQrToken(token);
    setScannedInput(token);
  }, [presenceAssetTag, presenceSecret]);

  const handleVerifyPresence = useCallback(async () => {
    const cleanTag = presenceAssetTag.trim() || 'MAC01-PWR-M01';
    const cleanSecret = presenceSecret.trim() || 'NEXUS_FACTORY_QR_KEY_V1';
    const now = Date.now();
    const startMs = now - Math.max(0, elapsedMinutes) * 60_000;
    const endMs = elapsedMinutes < 0 ? startMs + elapsedMinutes * 60_000 : now;
    const photoHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

    const verdict = await PhysicalPresenceVerifier.verifyExecution(
      {
        workOrderId: 'DEMO-PM-VERIF',
        expectedAssetTag: cleanTag,
        scannedQrToken: scannedInput.trim(),
        captureSource,
        checkInEpochMs: startMs,
        checkOutEpochMs: endMs,
        standardDurationMinutes: Math.max(1, standardMinutes),
        photoSha256Hex: photoHash,
        previouslyUsedPhotoHashes: simulateReusedPhoto ? new Set([photoHash]) : new Set(),
      },
      cleanSecret
    );
    setPresenceVerdict(verdict);
  }, [
    presenceAssetTag,
    presenceSecret,
    scannedInput,
    captureSource,
    standardMinutes,
    elapsedMinutes,
    simulateReusedPhoto,
  ]);

  const handleBuildVault = useCallback(
    async (downloadNow: boolean) => {
      setBuildingVault(true);
      try {
        const built = await buildAutonomousVaultFromStore({
          rawStock,
          mouvements,
          machines,
          correctiveInterventions,
          auditEvents,
          factoryName,
          exportedBy: actorName,
        });
        setVaultPreview(built);
        if (downloadNow) {
          const blob = new Blob([built.htmlContent], { type: 'text/html;charset=utf-8' });
          triggerBlobDownload(blob, built.suggestedFileName);
          onNotify?.(`Coffre souverain exporté : ${built.suggestedFileName}`, 'success');
        }
      } finally {
        setBuildingVault(false);
      }
    },
    [rawStock, mouvements, machines, correctiveInterventions, auditEvents, factoryName, actorName, onNotify]
  );

  // Auto-run active tab calculation on open for instant auditor feedback
  useEffect(() => {
    if (!open) return;
    if (activeTab === 'diagnostic' && !cert) {
      void handleRunDiagnostic();
    } else if (activeTab === 'chain' && !chainReport) {
      void handleVerifyAuditChain();
    } else if (activeTab === 'presence' && !signedQrToken) {
      void handleGenerateQr();
    }
  }, [
    open,
    activeTab,
    cert,
    chainReport,
    signedQrToken,
    handleRunDiagnostic,
    handleVerifyAuditChain,
    handleGenerateQr,
  ]);

  const activeProof: ExplainableMathProof = useMemo(
    () =>
      resolveActiveProof({
        proofMode,
        initialProof,
        selectedSku,
        firstSku: skuOptions[0]?.ref,
        firstMachineTag: machineTagOptions[0],
        rawStock,
        mouvements,
        rpnSafety,
        rpnProd,
        rpnProb,
      }),
    [
      proofMode,
      initialProof,
      selectedSku,
      skuOptions,
      rawStock,
      mouvements,
      rpnSafety,
      rpnProd,
      rpnProb,
      machineTagOptions,
    ]
  );

  const handleCopyFormula = async (lang: 'EN' | 'FR') => {
    const formula = lang === 'EN' ? activeProof.excelFormulaEn : activeProof.excelFormulaFr;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(formula);
      }
      setCopiedFormula(lang);
      onNotify?.(`Formule Excel (${lang}) copiée : ${formula}`, 'success');
      window.setTimeout(() => setCopiedFormula(null), 2000);
    } catch {
      onNotify?.('Copie manuelle disponible dans le champ formule.', 'info');
    }
  };

  const handleExportLiveExcelProof = async () => {
    setExportingXlsx(true);
    try {
      const bytes = await buildLiveExcelProofWorkbook(activeProof);
      const blob = new Blob([bytes.buffer as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const filename = `NEXUS_PROOF_${activeProof.metricCode}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      triggerBlobDownload(blob, filename);
      onNotify?.(`Preuve Excel avec formule vive exportée : ${filename}`, 'success');
    } finally {
      setExportingXlsx(false);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Fermer le centre de preuve"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs cursor-default"
      />
      <dialog
        ref={dialogRef}
        open
        aria-modal="true"
        aria-labelledby="trust-proof-center-title"
        data-testid="trust-proof-center-modal"
        tabIndex={-1}
        className="relative z-10 m-0 p-0 text-inherit w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="nexus-icon-box w-10 h-10 rounded-xl flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
              <Fingerprint className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="trust-proof-center-title"
                className="text-base font-black text-slate-900 dark:text-slate-100 truncate"
              >
                Centre de Preuve, Diagnostic &amp; Confiance Zero-Trust
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Preuves mathématiques vérifiables (Excel), chaîne SHA-256, audit O(1), présence HMAC et coffre souverain hors-ligne.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le centre de preuve"
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white flex items-center justify-center cursor-pointer transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Modules Zero-Trust"
          className="flex flex-wrap items-center gap-1.5 px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30"
        >
          {TAB_ITEMS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                data-testid={`trust-tab-${tab.id}`}
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer border ${
                  isActive
                    ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                    : 'bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-sky-400 dark:hover:border-sky-600'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* TAB 1: LIVE SELF-DIAGNOSTIC */}
          {activeTab === 'diagnostic' && (
            <div data-testid="trust-panel-diagnostic" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div>
                  <div className="text-sm font-black text-slate-900 dark:text-slate-100">
                    Audit d’Invariants en Mémoire Isolée (Lecture Seule)
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Recalcule l’intégralité des mouvements stock O(1), les clés étrangères, la gouvernance LOTO et l’acyclicité des lignes.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="trust-run-diagnostic-btn"
                    onClick={() => void handleRunDiagnostic()}
                    disabled={runningDiag}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{runningDiag ? 'Audit en cours...' : 'Lancer le diagnostic'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Imprimer Certificat</span>
                  </button>
                </div>
              </div>

              {cert && (
                <>
                  <div
                    className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      cert.allPassed
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                        : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {cert.allPassed ? (
                        <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <ShieldAlert className="w-7 h-7 text-rose-600 dark:text-rose-400 shrink-0" />
                      )}
                      <div>
                        <div className="text-sm font-black text-slate-900 dark:text-slate-100 font-mono">
                          {cert.certificateId}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300">
                          {cert.allPassed
                            ? '100% des invariants mathématiques et sécuritaires sont vérifiés.'
                            : 'Des écarts ont été détectés — consultez les détails ci-dessous.'}
                        </div>
                      </div>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 sm:text-right">
                      <div>Durée : {cert.durationMs.toFixed(2)} ms</div>
                      <div className="truncate max-w-[260px]" title={cert.verificationDigestHex}>
                        SHA-256 : {cert.verificationDigestHex.slice(0, 18)}…
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {cert.checks.map((chk) => (
                      <div
                        key={chk.code}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                              {chk.code}
                            </div>
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                              {chk.titleFr ?? chk.titleAr}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-black shrink-0 ${
                              chk.passed
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                          >
                            {chk.passed ? 'CONFORME' : `${chk.violations.length} ÉCART(S)`}
                          </span>
                        </div>
                        {chk.violations.length > 0 && (
                          <ul className="text-[11px] text-rose-700 dark:text-rose-300 space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                            {Array.from(new Set(chk.violations))
                              .slice(0, 5)
                              .map((v) => (
                                <li key={`${chk.code}:${v}`}>• {v}</li>
                              ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 2: CRYPTOGRAPHIC SHA-256 AUDIT CHAIN */}
          {activeTab === 'chain' && (
            <div data-testid="trust-panel-chain" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div>
                  <div className="text-sm font-black text-slate-900 dark:text-slate-100">
                    Chaîne Cryptographique SHA-256 des Événements d’Audit ({auditEvents.length} événements SSOT)
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Sérialisation JSON canonique triée récursivement : toute altération d’un seul caractère brise la chaîne.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="trust-verify-chain-btn"
                    onClick={() => void handleVerifyAuditChain()}
                    disabled={verifyingChain}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{verifyingChain ? 'Vérification...' : 'Vérifier l’intégrité'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="trust-simulate-tamper-btn"
                    onClick={() => void handleSimulateTamper()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-900/40 transition cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Simuler une falsification (Clone isolé)</span>
                  </button>
                </div>
              </div>

              {chainReport && (
                <div className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/25 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 text-sm font-black">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        Chaîne réelle intacte ({chainReport.totalBlocksChecked} bloc(s) scellé(s))
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                      Statut : {chainReport.failureReason}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all">
                    Head Merkle Tip : {chainReport.headMerkleTip}
                  </div>
                </div>
              )}

              {tamperReport && (
                <div
                  data-testid="trust-tamper-alert"
                  className="p-4 rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50/80 dark:bg-rose-950/35 space-y-1.5"
                >
                  <div className="flex items-center gap-2 text-rose-800 dark:text-rose-300 text-sm font-black">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Falsification détectée instantanément sur le clone de test !</span>
                  </div>
                  <div className="text-xs text-rose-700 dark:text-rose-200 font-mono">
                    Raison : <strong>{tamperReport.failureReason}</strong> · Bloc #{tamperReport.tamperedSequenceIndex} · ID : {tamperReport.tamperedEventId}
                  </div>
                  <p className="text-[11px] text-rose-600 dark:text-rose-300">
                    Les données réelles du magasin SSOT n’ont pas été modifiées (test isolé en mémoire).
                  </p>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: GLASS-BOX EXPLAINABLE MATH PROOF */}
          {activeTab === 'proof' && (
            <div data-testid="trust-panel-proof" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {initialProof && (
                    <button
                      type="button"
                      onClick={() => setProofMode('CUSTOM')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                        proofMode === 'CUSTOM'
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Preuve active ({initialProof.metricCode})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setProofMode('WEIBULL')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      proofMode === 'WEIBULL'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Risque Weibull
                  </button>
                  <button
                    type="button"
                    onClick={() => setProofMode('STOCK')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      proofMode === 'STOCK'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Stock O(1) SSOT
                  </button>
                  <button
                    type="button"
                    onClick={() => setProofMode('RPN')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      proofMode === 'RPN'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    RCM RPN Dynamique
                  </button>
                </div>

                <button
                  type="button"
                  data-testid="trust-export-excel-proof-btn"
                  onClick={() => void handleExportLiveExcelProof()}
                  disabled={exportingXlsx}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{exportingXlsx ? 'Export...' : 'Exporter .xlsx avec formule vive'}</span>
                </button>
              </div>

              {proofMode === 'STOCK' && (
                <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <label htmlFor="trust-sku-select" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Article PDR :
                  </label>
                  {skuOptions.length > 0 ? (
                    <select
                      id="trust-sku-select"
                      value={selectedSku}
                      onChange={(e) => setSelectedSku(e.target.value)}
                      className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                    >
                      {skuOptions.map((s) => (
                        <option key={s.ref} value={s.ref}>
                          {s.ref} — {s.designation}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Aucun article en stock (mode usine vide — preuve sur valeurs 0).
                    </span>
                  )}
                </div>
              )}

              {proofMode === 'RPN' && (
                <div className="grid grid-cols-3 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex flex-col gap-1">
                    <span>Sécurité (1–5)</span>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={rpnSafety}
                      onChange={(e) => setRpnSafety(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                      className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex flex-col gap-1">
                    <span>Production (1–5)</span>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={rpnProd}
                      onChange={(e) => setRpnProd(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                      className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex flex-col gap-1">
                    <span>Probabilité (1–5)</span>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={rpnProb}
                      onChange={(e) => setRpnProb(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                      className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                  </label>
                </div>
              )}

              {/* Mathematical Derivation Card */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-black text-slate-900 dark:text-slate-100">
                    {activeProof.titleFr ?? activeProof.titleAr}
                  </div>
                  <div className="text-base font-black font-mono tabular-nums text-sky-700 dark:text-sky-400">
                    Résultat :{' '}
                    {activeProof.metricCode === 'WEIBULL_FAILURE_PROB'
                      ? `${(activeProof.computedValue * 100).toFixed(2)}% (${activeProof.computedValue})`
                      : activeProof.computedValue}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-800 dark:text-slate-200 space-y-1.5 overflow-x-auto">
                  <div>
                    <span className="text-slate-400">Formule : </span>
                    <strong>{activeProof.symbolicFormula}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Substitution : </span>
                    <span className="text-sky-700 dark:text-sky-400">{activeProof.substitutedFormula}</span>
                  </div>
                </div>

                {/* Excel EN / FR Copy Boxes */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase text-slate-400">Excel (EN)</div>
                      <code className="text-xs font-mono text-emerald-700 dark:text-emerald-400 break-all">
                        {activeProof.excelFormulaEn}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyFormula('EN')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedFormula === 'EN' ? 'Copié' : 'Copier'}</span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase text-slate-400">Excel (FR)</div>
                      <code className="text-xs font-mono text-emerald-700 dark:text-emerald-400 break-all">
                        {activeProof.excelFormulaFr}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyFormula('FR')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedFormula === 'FR' ? 'Copié' : 'Copier'}</span>
                    </button>
                  </div>
                </div>

                {/* Variable Provenance Table */}
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="text-left px-3 py-2 font-bold">Cellule</th>
                        <th className="text-left px-3 py-2 font-bold">Symbole</th>
                        <th className="text-left px-3 py-2 font-bold">Description</th>
                        <th className="text-right px-3 py-2 font-bold">Valeur</th>
                        <th className="text-left px-3 py-2 font-bold">Source SSOT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                      {activeProof.variables.map((v) => (
                        <tr key={v.excelCell}>
                          <td className="px-3 py-2 font-mono font-bold text-sky-700 dark:text-sky-400">
                            {v.excelCell}
                          </td>
                          <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {v.symbol}
                          </td>
                          <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                            {v.labelFr ?? v.labelAr}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                            {v.value}
                            {(v.unitFr ?? v.unit) && (v.unitFr ?? v.unit) !== '-'
                              ? ` ${v.unitFr ?? v.unit}`
                              : ''}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {v.sourceRecordRef}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PHYSICAL PRESENCE VERIFIER */}
          {activeTab === 'presence' && (
            <div data-testid="trust-panel-presence" className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
                  <div className="text-xs font-black text-slate-900 dark:text-slate-100">
                    1. Générateur de Jeton QR Signé HMAC-SHA256
                  </div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
                    <span>Tag IEC 81346 / Code Machine</span>
                    <input
                      type="text"
                      value={presenceAssetTag}
                      onChange={(e) => setPresenceAssetTag(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
                    <span>Clé secrète HMAC d’atelier (local)</span>
                    <input
                      type="text"
                      value={presenceSecret}
                      onChange={(e) => setPresenceSecret(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleGenerateQr()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Générer le jeton QR signé</span>
                  </button>
                  {signedQrToken && (
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs text-emerald-700 dark:text-emerald-400 break-all">
                      {signedQrToken}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
                  <div className="text-xs font-black text-slate-900 dark:text-slate-100">
                    2. Simulateur Anti Pencil-Whipping (Contrôle Terrain)
                  </div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
                    <span>Jeton QR scanné</span>
                    <input
                      type="text"
                      value={scannedInput}
                      onChange={(e) => setScannedInput(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
                      <span>Durée standard (min)</span>
                      <input
                        type="number"
                        min={5}
                        value={standardMinutes}
                        onChange={(e) => setStandardMinutes(Number(e.target.value) || 30)}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 space-y-1">
                      <span>Durée réelle (min)</span>
                      <input
                        type="number"
                        value={elapsedMinutes}
                        onChange={(e) => setElapsedMinutes(Number(e.target.value))}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <select
                      aria-label="Source de capture"
                      value={captureSource}
                      onChange={(e) =>
                        setCaptureSource(
                          e.target.value as 'LIVE_CAMERA_STREAM' | 'FILE_PICKER_GALLERY'
                        )
                      }
                      className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    >
                      <option value="LIVE_CAMERA_STREAM">Caméra Live (Authentique)</option>
                      <option value="FILE_PICKER_GALLERY">Galerie Photo (Suspect)</option>
                    </select>
                    <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={simulateReusedPhoto}
                        onChange={(e) => setSimulateReusedPhoto(e.target.checked)}
                      />
                      <span>Simuler photo recyclée</span>
                    </label>
                  </div>
                  <button
                    type="button"
                    data-testid="trust-verify-presence-btn"
                    onClick={() => void handleVerifyPresence()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Vérifier la présence physique</span>
                  </button>
                </div>
              </div>

              {presenceVerdict && (
                <div
                  data-testid="trust-presence-verdict"
                  className={`p-4 rounded-2xl border space-y-2 ${
                    presenceVerdict.trusted
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                      : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-black text-slate-900 dark:text-slate-100">
                      {presenceVerdict.trusted
                        ? 'Présence terrain authentifiée'
                        : 'Anomalie de présence détectée — Revue superviseur requise'}
                    </div>
                    <div className="text-sm font-black font-mono tabular-nums">
                      Score : {presenceVerdict.trustScore}/100
                    </div>
                  </div>
                  {presenceVerdict.anomalies.length > 0 && (
                    <ul className="text-xs text-rose-700 dark:text-rose-300 space-y-1">
                      {presenceVerdict.anomalies.map((flag) => (
                        <li key={flag}>
                          • <code className="font-mono">{flag}</code> — {ANOMALY_LABELS[flag] ?? flag}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: AUTONOMOUS SOVEREIGN HTML VAULT */}
          {activeTab === 'vault' && (
            <div data-testid="trust-panel-vault" className="space-y-4">
              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-black text-slate-900 dark:text-slate-100">
                      Coffre d’Urgence Souverain Autonome (Zero Vendor Lock-In)
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Génère un fichier HTML unique 100% hors-ligne (zéro CDN, zéro serveur, anti-XSS, recherche intégrée et sceau SHA-256) lisible dans 20 ans sur n’importe quel navigateur.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="trust-preview-vault-btn"
                      onClick={() => void handleBuildVault(false)}
                      disabled={buildingVault}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Calculer le sceau SHA-256</span>
                    </button>
                    <button
                      type="button"
                      data-testid="trust-download-vault-btn"
                      onClick={() => void handleBuildVault(true)}
                      disabled={buildingVault}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{buildingVault ? 'Génération...' : 'Télécharger le Coffre .html'}</span>
                    </button>
                  </div>
                </div>

                {vaultPreview && (
                  <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 space-y-1.5 text-xs">
                    <div className="font-bold text-emerald-700 dark:text-emerald-400">
                      Archive prête : <code className="font-mono">{vaultPreview.suggestedFileName}</code>
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 tabular-nums">
                      Actifs inclus : <strong>{vaultPreview.assetCount}</strong> · Articles PDR :{' '}
                      <strong>{vaultPreview.stockCount}</strong> · Taille :{' '}
                      <strong>{(vaultPreview.htmlContent.length / 1024).toFixed(1)} Ko</strong>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                      Sceau SHA-256 : {vaultPreview.sha256Checksum}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </dialog>
    </div>,
    document.body
  );
}
