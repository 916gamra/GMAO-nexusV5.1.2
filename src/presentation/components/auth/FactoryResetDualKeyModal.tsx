import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  Trash2,
  X,
  ShieldAlert,
} from 'lucide-react';

export interface FactoryResetDualKeyModalProps {
  isOpen: boolean;
  isSystemActivated: boolean;
  onClose: () => void;
  onConfirmReset: (params: {
    licenseKey?: string;
    adminPassword?: string;
    confirmationWord?: string;
  }) => Promise<void>;
}

/**
 * SEC-RESET-P1: Guarded Factory Reset Confirmation Modal.
 * - When the workstation is activated, strictly requires BOTH:
 *   - Clé 1: Local Activation Code (`licenseKey`)
 *   - Clé 2: Primary `@admin` account password (`adminPassword`)
 *   The destructive submit button remains disabled until both secrets are supplied.
 * - When the workstation is not yet activated, requires typing `RESET` to confirm
 *   the complete purge of localStorage, sessionStorage, and IndexedDB.
 */
export default function FactoryResetDualKeyModal({
  isOpen,
  isSystemActivated,
  onClose,
  onConfirmReset,
}: FactoryResetDualKeyModalProps) {
  const [licenseKey, setLicenseKey] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmationWord, setConfirmationWord] = useState('');
  const [showKey1, setShowKey1] = useState(false);
  const [showKey2, setShowKey2] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setLicenseKey('');
      setAdminPassword('');
      setConfirmationWord('');
      setShowKey1(false);
      setShowKey2(false);
      setErrorMsg(null);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const canSubmit = isSystemActivated
    ? Boolean(licenseKey.trim() && adminPassword.trim()) && !isSubmitting
    : confirmationWord.trim().toUpperCase() === 'RESET' && !isSubmitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await onConfirmReset({
        licenseKey: licenseKey.trim(),
        adminPassword: adminPassword.trim(),
        confirmationWord: confirmationWord.trim(),
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Autorisation refusée. Vérifiez vos deux clés.');
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="factory-reset-modal-title"
      data-testid="factory-reset-dual-key-modal"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !isSubmitting) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white border border-rose-200 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-gradient-to-r from-rose-700 via-rose-800 to-red-900 px-5 py-4 text-white flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5 text-rose-100" />
            </div>
            <div>
              <h3
                id="factory-reset-modal-title"
                className="text-sm font-black tracking-tight text-white"
              >
                Réinitialisation Usine Protégée
              </h3>
              <p className="text-[11px] text-rose-100/90 mt-0.5">
                {isSystemActivated
                  ? 'Double vérification obligatoire : Clé 1 + Clé 2 (@admin)'
                  : 'Purge complète du stockage local et IndexedDB'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Fermer la fenêtre"
            className="p-1 rounded-lg text-rose-100/80 hover:text-white hover:bg-white/10 transition cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-[11.5px] text-rose-900 leading-relaxed flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <b>Action irréversible :</b> toutes les données locales (machines, interventions,
              stock, comptes, coffre-fort, <code>localStorage</code>, <code>sessionStorage</code>{' '}
              et bases <code>IndexedDB</code>) seront définitivement effacées de ce poste.
            </div>
          </div>

          {errorMsg && (
            <div
              data-testid="factory-reset-error"
              className="p-2.5 rounded-xl bg-rose-100/80 border border-rose-300 text-rose-800 text-xs font-semibold flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {isSystemActivated ? (
            <div className="space-y-3">
              {/* Clé 1 */}
              <div>
                <label
                  htmlFor="input-reset-license-key"
                  className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider font-mono mb-1"
                >
                  Clé 1 : Code d&apos;Activation Local
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    id="input-reset-license-key"
                    data-testid="input-reset-license-key"
                    type={showKey1 ? 'text' : 'password'}
                    value={licenseKey}
                    onChange={(e) => {
                      setLicenseKey(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Saisir la Clé 1..."
                    autoComplete="off"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-9 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-rose-600 focus:bg-white focus:ring-2 focus:ring-rose-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey1((v) => !v)}
                    tabIndex={-1}
                    aria-label="Afficher ou masquer la Clé 1"
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                  >
                    {showKey1 ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Clé 2 */}
              <div>
                <label
                  htmlFor="input-reset-admin-password"
                  className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider font-mono mb-1"
                >
                  Clé 2 : Mot de Passe Administrateur (@admin)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    id="input-reset-admin-password"
                    data-testid="input-reset-admin-password"
                    type={showKey2 ? 'text' : 'password'}
                    value={adminPassword}
                    onChange={(e) => {
                      setAdminPassword(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Saisir la Clé 2 (@admin)..."
                    autoComplete="off"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-9 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-rose-600 focus:bg-white focus:ring-2 focus:ring-rose-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey2((v) => !v)}
                    tabIndex={-1}
                    aria-label="Afficher ou masquer la Clé 2"
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                  >
                    {showKey2 ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <label
                htmlFor="input-reset-confirm-word"
                className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider font-mono mb-1"
              >
                Tapez <span className="text-rose-700">RESET</span> pour confirmer le nettoyage
              </label>
              <input
                id="input-reset-confirm-word"
                data-testid="input-reset-confirm-word"
                type="text"
                value={confirmationWord}
                onChange={(e) => {
                  setConfirmationWord(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="RESET"
                autoComplete="off"
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono uppercase tracking-widest text-slate-900 focus:outline-none focus:border-rose-600 focus:bg-white focus:ring-2 focus:ring-rose-500/20"
              />
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition cursor-pointer disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              id="btn-confirm-factory-reset"
              data-testid="btn-confirm-factory-reset"
              disabled={!canSubmit}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 active:bg-rose-900 transition shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {isSubmitting ? 'Vérification & Formatage...' : 'Formater & Réinitialiser'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
