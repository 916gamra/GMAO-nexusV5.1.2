import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Clock,
  KeyRound,
  LogOut,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { UseNexusLanSyncReturn } from '../hooks/useNexusLanSync';
import {
  isCoordinatorRole,
  type NexusOutboxEntry,
} from '../domain/nexusLanSyncLogic';
import { formatDateTimeFR } from '../domain/ledgerLogic';

interface NexusLanSyncSheetProps {
  isOpen: boolean;
  isOnline: boolean;
  lanSync: UseNexusLanSyncReturn;
  localCounts: {
    zones: number;
    machines: number;
    records: number;
    stockMovements: number;
  };
  onPushCurrentReturn: () => Promise<void>;
  onClose: () => void;
}

function getOutboxStatusMeta(entry: NexusOutboxEntry): {
  label: string;
  badgeClass: string;
} {
  switch (entry.status) {
    case 'acked':
      return {
        label: entry.alreadyIngested ? 'Synchronisé (Déjà ingéré)' : 'Synchronisé',
        badgeClass: 'bg-emerald-50 text-[#047857] border-emerald-200',
      };
    case 'sending':
      return {
        label: 'Envoi…',
        badgeClass: 'bg-sky-50 text-[#0369A1] border-sky-200',
      };
    case 'conflict':
      return {
        label: 'Conflit 409',
        badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200',
      };
    case 'auth_required':
      return {
        label: 'Connexion requise',
        badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200',
      };
    case 'failed':
      return {
        label: 'Rejeté',
        badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200',
      };
    default:
      return {
        label: entry.attempts > 0 ? `En attente (essai ${entry.attempts})` : 'En file IndexedDB',
        badgeClass: 'bg-sky-50 text-[#0369A1] border-sky-200',
      };
  }
}

export const NexusLanSyncSheet: React.FC<NexusLanSyncSheetProps> = ({
  isOpen,
  isOnline,
  lanSync,
  localCounts,
  onPushCurrentReturn,
  onClose,
}) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await lanSync.login(identifier, password);
    if (res.ok) {
      setPassword('');
    }
  };

  const isCoordinator = isCoordinatorRole(lanSync.session?.actor.role);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Routeur LAN Nexus GMAO"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 backdrop-blur-xs p-0 sm:p-3 no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="oneui-sheet-up w-full max-w-[430px] max-h-[88dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-white border border-slate-900/[0.08] shadow-2xl overflow-hidden">
        {/* One UI Grab Handle & Sheet Header */}
        <div className="px-4 pt-2.5 pb-3 border-b border-slate-100 shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-2.5" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${
                  lanSync.isAuthenticated
                    ? 'bg-emerald-50 text-[#047857] border border-emerald-200'
                    : 'bg-sky-50 text-[#0369A1] border border-sky-200'
                }`}
              >
                <Server className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-slate-900 truncate">
                  Routeur LAN Nexus GMAO
                </h2>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  {isOnline ? (
                    <Wifi className="w-3 h-3 text-[#047857] shrink-0" />
                  ) : (
                    <WifiOff className="w-3 h-3 text-[#B45309] shrink-0" />
                  )}
                  <span className="truncate">
                    {!isOnline
                      ? 'Hors-ligne · Outbox IndexedDB actif'
                      : lanSync.isAuthenticated
                      ? `Connecté · v${lanSync.lastServerVersion ?? 'LAN'}`
                      : 'Prêt · Authentification requise'}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le panneau Routeur LAN Nexus"
              className="min-h-[38px] min-w-[38px] rounded-full bg-[#F2F4F7] text-slate-600 hover:text-slate-900 inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5 pb-safe">
          {/* Status Feedback Banners */}
          {lanSync.lastError && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-[#BE123C] flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{lanSync.lastError}</span>
            </div>
          )}

          {lanSync.lastInfo && !lanSync.lastError && (
            <div
              role="status"
              className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-[#047857] flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{lanSync.lastInfo}</span>
            </div>
          )}

          {/* Block 1: LAN Host URL */}
          <div className="rounded-[22px] border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <label
                  htmlFor="nexus-lan-host-url"
                  className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600"
                >
                  Adresse du Hôte Nexus LAN
                </label>
                <span
                  data-testid="nexus-host-url-source-badge"
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    lanSync.hostUrlSource === 'saved'
                      ? 'bg-sky-50 text-[#0369A1] border-sky-200'
                      : lanSync.hostUrlSource === 'origin_auto'
                        ? 'bg-emerald-50 text-[#047857] border-emerald-200'
                        : 'bg-amber-50 text-[#B45309] border-amber-200'
                  }`}
                >
                  {lanSync.hostUrlSource === 'saved'
                    ? 'URL personnalisée'
                    : lanSync.hostUrlSource === 'origin_auto'
                      ? 'Origine courante (auto)'
                      : 'Non configurée'}
                </span>
              </div>
              {lanSync.defaultOrigin && lanSync.hostUrl !== lanSync.defaultOrigin && (
                <button
                  type="button"
                  onClick={lanSync.resetHostUrlToOrigin}
                  className="text-[11px] font-bold text-[#0369A1] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Origine auto</span>
                </button>
              )}
            </div>
            <input
              id="nexus-lan-host-url"
              type="url"
              inputMode="url"
              value={lanSync.hostUrl}
              onChange={(e) => lanSync.setHostUrl(e.target.value)}
              placeholder="nexus-host.local:3000"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#0284C7] focus:outline-none"
            />
            {lanSync.hostUrlError && (
              <p className="text-[11px] font-semibold text-[#BE123C]">{lanSync.hostUrlError}</p>
            )}
          </div>

          {/* Block 2: Authenticated Session (In-Memory Bearer Token) */}
          {lanSync.isAuthenticated && lanSync.session ? (
            <div className="rounded-[22px] border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#047857]">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span className="truncate">{lanSync.session.actor.name}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[#047857]">
                      {lanSync.session.actor.role}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        isCoordinator
                          ? 'bg-sky-50 text-[#0369A1] border-sky-200'
                          : 'bg-amber-50 text-[#B45309] border-amber-200'
                      }`}
                    >
                      {isCoordinator
                        ? 'Mode Direct Coordinateur'
                        : 'Maker-Checker (Validation requise)'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void lanSync.logout()}
                  className="min-h-[38px] px-3 rounded-full border border-slate-200 bg-white text-slate-700 hover:text-[#BE123C] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Déconnexion</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-600 leading-snug">
                Session vérifiée en mémoire uniquement (jamais enregistrée dans le stockage du
                navigateur).
              </p>
            </div>
          ) : (
            <form
              onSubmit={handleLoginSubmit}
              className="rounded-[22px] border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-2.5"
            >
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                <KeyRound className="w-4 h-4 text-[#0369A1]" />
                <span>Connexion Session Serveur Nexus</span>
              </div>

              <div className="space-y-2">
                <div>
                  <label
                    htmlFor="nexus-lan-identifier"
                    className="block text-[11px] font-bold text-slate-600 mb-1"
                  >
                    Identifiant / Matricule
                  </label>
                  <input
                    id="nexus-lan-identifier"
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="ex: admin ou TECH-01"
                    required
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0284C7] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="nexus-lan-password"
                    className="block text-[11px] font-bold text-slate-600 mb-1"
                  >
                    Mot de passe
                  </label>
                  <input
                    id="nexus-lan-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mot de passe Nexus GMAO"
                    required
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0284C7] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={lanSync.isLoggingIn || Boolean(lanSync.hostUrlError)}
                className="w-full min-h-[46px] px-4 rounded-2xl bg-[#0369A1] hover:bg-[#0284C7] disabled:opacity-55 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>
                  {lanSync.isLoggingIn
                    ? 'Vérification en cours…'
                    : 'Se connecter au Routeur Nexus'}
                </span>
              </button>
            </form>
          )}

          {/* Block 3: Bidirectional Sync Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!lanSync.isAuthenticated || lanSync.isPulling || !isOnline}
              onClick={() => void lanSync.pullSnapshot()}
              className="min-h-[54px] px-3 py-2.5 rounded-2xl bg-[#0369A1] hover:bg-[#0284C7] disabled:opacity-45 text-white text-xs font-extrabold flex flex-col items-center justify-center gap-1 transition-all active:scale-[0.98] cursor-pointer"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span>{lanSync.isPulling ? 'Récupération…' : 'Pull Snapshot'}</span>
            </button>

            <button
              type="button"
              disabled={lanSync.isFlushing}
              onClick={() => void onPushCurrentReturn()}
              className="min-h-[54px] px-3 py-2.5 rounded-2xl bg-[#047857] hover:bg-emerald-700 disabled:opacity-55 text-white text-xs font-extrabold flex flex-col items-center justify-center gap-1 transition-all active:scale-[0.98] cursor-pointer"
            >
              <ArrowUpFromLine className="w-4 h-4" />
              <span>
                {lanSync.isAuthenticated && isOnline
                  ? 'Push Retour LAN'
                  : 'Mettre en file (Outbox)'}
              </span>
            </button>
          </div>

          <p className="text-[11px] text-slate-500 text-center font-mono tabular-nums">
            Local prêt : {localCounts.machines} mach. · {localCounts.records} fiches ·{' '}
            {localCounts.stockMovements} mvt · {localCounts.zones} zones
          </p>

          {/* Block 4: Durable IndexedDB Outbox Queue */}
          <div className="rounded-[22px] border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#0369A1]" />
                <h3 className="text-xs font-extrabold text-slate-900">
                  File Outbox IndexedDB ({lanSync.outboxCounts.total})
                </h3>
              </div>

              <div className="flex items-center gap-1.5">
                {lanSync.outboxCounts.pending > 0 && lanSync.isAuthenticated && (
                  <button
                    type="button"
                    disabled={lanSync.isFlushing}
                    onClick={() => void lanSync.flushOutbox({ force: true })}
                    className="min-h-[32px] px-2.5 rounded-full bg-sky-50 border border-sky-200 text-[#0369A1] text-[10.5px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${lanSync.isFlushing ? 'animate-spin' : ''}`}
                    />
                    <span>Forcer envoi</span>
                  </button>
                )}

                {lanSync.outboxCounts.acked > 0 && (
                  <button
                    type="button"
                    onClick={() => void lanSync.clearAcked()}
                    className="min-h-[32px] px-2.5 rounded-full bg-white border border-slate-200 text-slate-600 text-[10.5px] font-bold cursor-pointer"
                  >
                    Purger OK
                  </button>
                )}
              </div>
            </div>

            {lanSync.lastSyncAtIso && (
              <p className="font-mono text-[10.5px] text-slate-500 tabular-nums">
                Dernière synchro réussie : {formatDateTimeFR(lanSync.lastSyncAtIso)}
              </p>
            )}

            {lanSync.outboxEntries.length === 0 ? (
              <p className="text-xs text-slate-500 py-2 text-center">
                Aucune enveloppe en attente. Vos retours terrain sont sauvegardés ici même hors-ligne.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                {lanSync.outboxEntries.map((entry) => {
                  const meta = getOutboxStatusMeta(entry);
                  return (
                    <div
                      key={entry.envelopeId}
                      className="rounded-2xl border border-slate-200/80 bg-white p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10.5px] font-bold text-slate-700 truncate">
                          {entry.envelopeId}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border shrink-0 ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>

                      <div className="font-mono text-[10px] text-slate-500 tabular-nums flex flex-wrap items-center gap-2">
                        <span>{formatDateTimeFR(entry.createdAtIso)}</span>
                        <span>·</span>
                        <span>{entry.payload.records.length} fiche(s)</span>
                        <span>·</span>
                        <span>{entry.payload.stockMovements.length} mvt</span>
                        {entry.serverSummary && (
                          <>
                            <span>·</span>
                            <span className="text-[#047857] font-bold">
                              {entry.serverSummary.totalApplied} appliqué(s)
                            </span>
                          </>
                        )}
                      </div>

                      {entry.lastError && (
                        <p
                          className={`text-[11px] font-semibold leading-snug ${
                            entry.status === 'auth_required'
                              ? 'text-[#B45309]'
                              : 'text-[#BE123C]'
                          }`}
                        >
                          {entry.lastError}
                        </p>
                      )}

                      {entry.status === 'conflict' &&
                        entry.stockViolations &&
                        entry.stockViolations.length > 0 && (
                          <ul
                            data-testid={`outbox-violations-${entry.envelopeId}`}
                            className="rounded-xl bg-rose-50/90 border border-rose-200 px-2.5 py-1.5 space-y-1 text-[10.5px] font-mono text-[#9F1239]"
                          >
                            {entry.stockViolations.map((v) => (
                              <li
                                key={`${entry.envelopeId}-${v.ref}`}
                                className="flex items-center justify-between gap-2 tabular-nums"
                              >
                                <span className="font-bold truncate">{v.ref}</span>
                                <span className="shrink-0">
                                  {v.available !== undefined ? `Dispo: ${v.available}` : ''}
                                  {v.available !== undefined && v.projectedStock !== undefined
                                    ? ' · '
                                    : ''}
                                  {v.projectedStock !== undefined
                                    ? `Projeté: ${v.projectedStock}`
                                    : ''}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}

                      <div className="flex items-center justify-end gap-1.5 pt-1">
                        {entry.status !== 'acked' && entry.status !== 'sending' && (
                          <button
                            type="button"
                            onClick={() => void lanSync.retryEntry(entry.envelopeId)}
                            className="min-h-[30px] px-2.5 rounded-full bg-sky-50 border border-sky-200 text-[#0369A1] text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Réessayer</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void lanSync.removeEntry(entry.envelopeId)}
                          aria-label={`Supprimer l'enveloppe ${entry.envelopeId}`}
                          className="min-h-[30px] px-2.5 rounded-full bg-[#F2F4F7] text-slate-600 hover:text-[#BE123C] text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Retirer</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
