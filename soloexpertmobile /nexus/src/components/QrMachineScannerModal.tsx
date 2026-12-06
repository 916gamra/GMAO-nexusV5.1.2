import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  QrCode,
  Search,
  X,
} from 'lucide-react';
import { Machine } from '../domain/types';
import { parseMachineQrPayload, triggerHaptic } from '../utils/nativeHardware';

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: CanvasImageSource) => Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
}

interface QrMachineScannerModalProps {
  isOpen: boolean;
  machines: ReadonlyArray<Machine>;
  onClose: () => void;
  onMachineFound: (machine: Machine) => void;
}

type CameraStatus = 'idle' | 'starting' | 'active' | 'unsupported' | 'denied';

export const QrMachineScannerModal: React.FC<QrMachineScannerModalProps> = ({
  isOpen,
  machines,
  onClose,
  onMachineFound,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [hasNativeBarcodeDetector, setHasNativeBarcodeDetector] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [lookupFeedback, setLookupFeedback] = useState<{
    kind: 'error' | 'success';
    message: string;
  } | null>(null);

  const stopCameraStream = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    stopCameraStream();
    setCameraStatus('idle');
    setCameraError(null);
    setLookupFeedback(null);
    setManualInput('');
    onClose();
  }, [onClose, stopCameraStream]);

  const resolvePayload = useCallback(
    (rawValue: string): boolean => {
      const matched = parseMachineQrPayload(rawValue, machines);
      if (!matched) {
        triggerHaptic('error');
        setLookupFeedback({
          kind: 'error',
          message: `Code « ${rawValue.trim()} » introuvable dans le parc machines.`,
        });
        return false;
      }
      const fullMachine = machines.find((m) => m.id === matched.id);
      if (!fullMachine) return false;

      triggerHaptic('success');
      stopCameraStream();
      setLookupFeedback({
        kind: 'success',
        message: `Machine ${fullMachine.code} reconnue — ouverture du dossier BOM...`,
      });
      onMachineFound(fullMachine);
      return true;
    },
    [machines, onMachineFound, stopCameraStream]
  );

  const startCamera = useCallback(async () => {
    stopCameraStream();
    setCameraError(null);
    setLookupFeedback(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraStatus('unsupported');
      setCameraError(
        'Caméra non disponible dans ce navigateur. Utilisez la saisie directe du code QR ci-dessous.'
      );
      return;
    }

    setCameraStatus('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {
          // Autoplay policy handled gracefully
        });
      }
      setCameraStatus('active');

      const DetectorCtor = (
        window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
      ).BarcodeDetector;

      if (typeof DetectorCtor === 'function') {
        setHasNativeBarcodeDetector(true);
        const detector = new DetectorCtor({
          formats: ['qr_code', 'code_128', 'code_39', 'ean_13'],
        });

        scanTimerRef.current = window.setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            for (const code of barcodes) {
              if (code.rawValue && resolvePayload(code.rawValue)) {
                return;
              }
            }
          } catch {
            // Ignore transient frame decode errors
          }
        }, 280);
      } else {
        setHasNativeBarcodeDetector(false);
      }
    } catch {
      stopCameraStream();
      setCameraStatus('denied');
      setCameraError(
        'Accès caméra refusé ou aucun capteur détecté. Saisissez ou choisissez le code machine ci-dessous.'
      );
    }
  }, [resolvePayload, stopCameraStream]);

  // Guaranteed stream cleanup when modal closes or unmounts
  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      return;
    }
    return () => {
      stopCameraStream();
    };
  }, [isOpen, stopCameraStream]);

  if (!isOpen) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    resolvePayload(manualInput);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Scanner QR Machine"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="oneui-sheet-up w-full max-w-[430px] max-h-[90dvh] rounded-t-[28px] bg-white shadow-2xl border-t border-slate-900/[0.08] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 pt-3 pb-3.5 border-b border-slate-100 shrink-0">
          <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-3" />
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-2xl bg-[#E0F2FE] text-[#0369A1] inline-flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[15px] font-extrabold text-slate-900 leading-tight truncate">
                  Scanner QR / Plaque Machine
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  Caméra arrière native ou lecture code GMAO
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Fermer le scanner QR"
              className="min-h-[42px] min-w-[42px] rounded-full bg-[#F2F4F7] text-slate-700 inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-4 py-4 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] space-y-3.5">
          {/* Camera Viewfinder */}
          <div className="relative rounded-[22px] overflow-hidden bg-slate-950 border border-slate-800 aspect-[16/10] flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${
                cameraStatus === 'active' ? 'block' : 'hidden'
              }`}
            />

            {cameraStatus === 'active' && (
              <>
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="w-40 h-40 rounded-2xl border-2 border-sky-400/90 shadow-[0_0_0_999px_rgba(2,6,23,0.42)]" />
                </div>
                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slate-950/80 text-[10.5px] font-bold text-sky-200 whitespace-nowrap">
                  {hasNativeBarcodeDetector
                    ? 'Visez le QR code plaque machine...'
                    : 'Caméra active (décodage auto non supporté — saisissez le code)'}
                </div>
              </>
            )}

            {cameraStatus !== 'active' && (
              <div className="p-4 text-center space-y-2.5">
                <div className="w-11 h-11 rounded-2xl bg-slate-800 text-sky-400 inline-flex items-center justify-center mx-auto">
                  {cameraStatus === 'denied' || cameraStatus === 'unsupported' ? (
                    <CameraOff className="w-5 h-5" />
                  ) : (
                    <Camera className="w-5 h-5" />
                  )}
                </div>
                <p className="text-[11.5px] text-slate-300 leading-relaxed max-w-[260px] mx-auto">
                  {cameraStatus === 'starting'
                    ? 'Initialisation du capteur arrière...'
                    : cameraError ||
                      'Activez la caméra arrière pour scanner une étiquette QR GMAO ou un code-barres d’équipement.'}
                </p>
                <button
                  type="button"
                  onClick={startCamera}
                  disabled={cameraStatus === 'starting'}
                  className="min-h-[42px] px-4 rounded-full bg-[#0284C7] hover:bg-sky-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>
                    {cameraStatus === 'denied'
                      ? 'Réessayer la caméra'
                      : 'Activer la caméra arrière'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {cameraStatus === 'active' && (
            <button
              type="button"
              onClick={() => {
                stopCameraStream();
                setCameraStatus('idle');
              }}
              className="w-full min-h-[40px] rounded-full border border-slate-200 bg-[#F8FAFC] text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CameraOff className="w-3.5 h-3.5" />
              <span>Couper la caméra</span>
            </button>
          )}

          {lookupFeedback && (
            <div
              role="status"
              className={`rounded-2xl border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
                lookupFeedback.kind === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-[#047857]'
                  : 'border-rose-200 bg-rose-50 text-[#BE123C]'
              }`}
            >
              {lookupFeedback.kind === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{lookupFeedback.message}</span>
            </div>
          )}

          {/* Direct Code / QR Payload Lookup Fallback */}
          <form onSubmit={handleManualSubmit} className="space-y-2">
            <label
              htmlFor="qr-manual-code-input"
              className="block text-xs font-bold text-slate-700"
            >
              Saisie manuelle ou payload QR (ex : ELV-06, GMAO:PRM-11)
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="qr-manual-code-input"
                  type="text"
                  value={manualInput}
                  onChange={(e) => {
                    setManualInput(e.target.value);
                    if (lookupFeedback) setLookupFeedback(null);
                  }}
                  placeholder="Code machine ou URL QR..."
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 font-mono text-xs font-bold text-slate-900 focus:border-[#0284C7] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#0369A1] hover:bg-[#0284C7] text-white text-xs font-extrabold shrink-0 cursor-pointer"
              >
                Ouvrir
              </button>
            </div>
          </form>

          {/* Fast Workshop Badge Selector */}
          {machines.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <span className="block text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500">
                Étiquettes Parc Enregistrées ({machines.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {machines.slice(0, 8).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => resolvePayload(m.code)}
                    className="min-h-[34px] px-3 rounded-full bg-[#F2F4F7] hover:bg-sky-50 border border-slate-200 text-slate-800 hover:text-[#0369A1] font-mono text-[11px] font-extrabold cursor-pointer transition-colors"
                  >
                    {m.code}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
