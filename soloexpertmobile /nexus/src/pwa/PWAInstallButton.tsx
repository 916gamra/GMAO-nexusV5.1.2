import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from './usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        aria-label="Installer l'application Android PWA"
        className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0369A1] text-white text-xs font-bold hover:bg-[#0284C7] active:scale-[0.97] transition-all whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'min-h-[40px] px-3 py-1.5' : 'min-h-[42px] px-4 py-2'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>Installer App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        aria-label="Installer comme application Android"
        className={`inline-flex items-center justify-center gap-1.5 rounded-full border border-slate-900/10 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 active:scale-[0.97] transition-all whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'min-h-[40px] min-w-[40px] px-2.5' : 'min-h-[42px] px-3.5 py-2'
        }`}
        title="Installer comme application Android (PWA)"
      >
        <Smartphone className="w-4 h-4 text-[#0369A1]" />
        <span className={compact ? 'hidden sm:inline' : ''}>App Android</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full sm:max-w-md rounded-t-[28px] sm:rounded-[26px] bg-white border border-slate-200 p-6 pb-8 sm:pb-6 shadow-2xl">
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-4 sm:hidden" />

            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Icône GMAO Ledger"
                  className="w-11 h-11 rounded-2xl shrink-0"
                />
                <div>
                  <h3 id="pwa-guide-title" className="text-base font-bold text-slate-900">
                    Installer GMAO Ledger
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Application Android native hors-ligne
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fermer le guide PWA"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-slate-700 leading-relaxed">
              {isIOS ? (
                <div className="rounded-2xl bg-[#F2F4F7] p-4">
                  <p className="font-bold text-slate-900 mb-1.5">Sur iPhone / iPad (Safari) :</p>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>
                      Appuyez sur le bouton <strong>Partager</strong> dans Safari.
                    </li>
                    <li>
                      Sélectionnez <strong>Sur l’écran d’accueil</strong>.
                    </li>
                    <li>L’icône dédiée GMAO Ledger apparaît sur votre écran.</li>
                  </ol>
                </div>
              ) : isAndroid ? (
                <div className="rounded-2xl bg-[#F2F4F7] p-4">
                  <p className="font-bold text-slate-900 mb-1.5">
                    Sur Android (Samsung Internet / Chrome) :
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>
                      Ouvrez le menu du navigateur (<strong>≡</strong> sur Samsung Internet ou{' '}
                      <strong>⋮</strong> sur Chrome).
                    </li>
                    <li>
                      Appuyez sur <strong>Ajouter la page à → Écran d’accueil</strong> ou{' '}
                      <strong>Installer l’application</strong>.
                    </li>
                    <li>
                      Android génère automatiquement l’application autonome (WebAPK) avec son icône
                      et son stockage local persistant protégé.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="rounded-2xl bg-[#F2F4F7] p-4">
                  <p className="font-bold text-slate-900 mb-1.5">
                    Sur Android (Chrome / Samsung) &amp; PC :
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>
                      Ouvrez l’application dans Chrome ou Samsung Internet sur votre téléphone.
                    </li>
                    <li>
                      Touchez <strong>Installer l’application</strong> dans le menu du navigateur.
                    </li>
                    <li>
                      Profitez du plein écran natif, des raccourcis icône et du stockage IndexedDB
                      100 % hors-ligne.
                    </li>
                  </ol>
                </div>
              )}
            </div>

            <div className="mt-5">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#0369A1] text-white text-sm font-bold hover:bg-[#0284C7] active:scale-[0.98] transition-all cursor-pointer"
              >
                Compris
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
