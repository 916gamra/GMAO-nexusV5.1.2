import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildFieldLedgerReturnPayload,
  type SoloNexusBridgePayload,
} from '../domain/soloNexusBridge';
import type {
  EngineeringRecord,
  Machine,
  PlantZone,
  StockMovementEntry,
  TechnicianProfile,
} from '../domain/types';
import {
  createOutboxEntry,
  isSessionExpired,
  normalizeNexusHostUrl,
  requeueAuthBlockedEntries,
  resolveHostUrlSource,
  selectNextFlushableEntry,
  shouldInvalidateSessionOnAuthError,
  summarizeOutboxCounts,
  transitionOutboxEntryOnResult,
  type NexusHostUrlSource,
  type NexusLanSession,
  type NexusOutboxEntry,
  type OutboxCountsSummary,
} from '../domain/nexusLanSyncLogic';
import {
  fetchNexusFieldSnapshot,
  loginToNexusHost,
  logoutFromNexusHost,
  pushNexusFieldReturn,
  type NexusFieldRosterEntry,
} from '../platform/nexusLanClient';
import {
  clearAckedNexusOutboxEntries,
  deleteNexusOutboxEntry,
  listNexusOutboxEntries,
  putNexusOutboxEntry,
} from '../storage/nexusOutbox';

const LS_HOST_URL_PREF_KEY = 'gmao_fl_nexus_host_url_v1';

function detectDefaultOrigin(): string {
  if (typeof window === 'undefined' || !window.location?.origin) return '';
  const checked = normalizeNexusHostUrl(window.location.origin);
  return checked.ok ? checked.origin : '';
}

function loadInitialHostUrl(): string {
  const defaultOrigin = detectDefaultOrigin();
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(LS_HOST_URL_PREF_KEY);
      if (saved) {
        const checked = normalizeNexusHostUrl(saved);
        if (checked.ok) return checked.origin;
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return defaultOrigin;
}

export interface NexusSnapshotApplyResult {
  synced: boolean;
  machineCount: number;
  recordCount: number;
  sparePartCount: number;
}

export interface UseNexusLanSyncOptions {
  isOnline: boolean;
  isLoaded: boolean;
  onApplySnapshot: (
    payload: SoloNexusBridgePayload,
    sourceLabel?: string
  ) => Promise<NexusSnapshotApplyResult>;
  onNotify?: (message: string) => void;
}

export interface UseNexusLanSyncReturn {
  hostUrl: string;
  defaultOrigin: string;
  hostUrlSource: NexusHostUrlSource;
  hostUrlError: string | null;
  session: NexusLanSession | null;
  isAuthenticated: boolean;
  outboxEntries: NexusOutboxEntry[];
  outboxCounts: OutboxCountsSummary;
  fieldRoster: NexusFieldRosterEntry[];
  isLoggingIn: boolean;
  isPulling: boolean;
  isFlushing: boolean;
  lastSyncAtIso: string | null;
  lastServerVersion: number | null;
  lastError: string | null;
  lastInfo: string | null;
  setHostUrl: (nextUrl: string) => void;
  resetHostUrlToOrigin: () => void;
  login: (identifier: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  pullSnapshot: () => Promise<{ ok: boolean; error?: string }>;
  enqueueAndPushReturn: (input: {
    zones: PlantZone[];
    machines: Machine[];
    records: EngineeringRecord[];
    stockMovements: StockMovementEntry[];
    profile: TechnicianProfile;
  }) => Promise<{ ok: boolean; envelopeId: string; status: string }>;
  flushOutbox: (opts?: { force?: boolean }) => Promise<void>;
  retryEntry: (envelopeId: string) => Promise<void>;
  removeEntry: (envelopeId: string) => Promise<void>;
  clearAcked: () => Promise<void>;
}

export function useNexusLanSync({
  isOnline,
  isLoaded,
  onApplySnapshot,
  onNotify,
}: UseNexusLanSyncOptions): UseNexusLanSyncReturn {
  const defaultOrigin = useMemo(() => detectDefaultOrigin(), []);
  const [hostUrl, setHostUrlState] = useState<string>(() => loadInitialHostUrl());
  const [hostUrlError, setHostUrlError] = useState<string | null>(null);
  // Session token lives strictly in JS/React memory (never persisted to localStorage/sessionStorage/IDB)
  const [session, setSession] = useState<NexusLanSession | null>(null);
  const [outboxEntries, setOutboxEntries] = useState<NexusOutboxEntry[]>([]);
  const [fieldRoster, setFieldRoster] = useState<NexusFieldRosterEntry[]>([]);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isPulling, setIsPulling] = useState(false);
  const [isFlushing, setIsFlushing] = useState(false);
  const [lastSyncAtIso, setLastSyncAtIso] = useState<string | null>(null);
  const [lastServerVersion, setLastServerVersion] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastInfo, setLastInfo] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const flushingRef = useRef(false);
  const retryTimerRef = useRef<number | null>(null);
  const hostUrlRef = useRef(hostUrl);
  const sessionRef = useRef<NexusLanSession | null>(session);
  const outboxRef = useRef<NexusOutboxEntry[]>(outboxEntries);
  const isOnlineRef = useRef(isOnline);

  useEffect(() => {
    hostUrlRef.current = hostUrl;
  }, [hostUrl]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    outboxRef.current = outboxEntries;
  }, [outboxEntries]);

  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);

  const clearScheduledTimer = useCallback(() => {
    if (retryTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  // Hydrate durable IndexedDB outbox once ledger DB is open
  useEffect(() => {
    mountedRef.current = true;
    if (!isLoaded) return;

    void (async () => {
      const stored = await listNexusOutboxEntries();
      if (!mountedRef.current) return;
      // Recover any stale 'sending' state left by a mid-request tab crash back to 'pending'
      const recovered = stored.map((entry) =>
        entry.status === 'sending'
          ? { ...entry, status: 'pending' as const, nextRetryAtIso: new Date().toISOString() }
          : entry
      );
      for (const entry of recovered) {
        if (stored.find((s) => s.envelopeId === entry.envelopeId)?.status === 'sending') {
          await putNexusOutboxEntry(entry);
        }
      }
      if (!mountedRef.current) return;
      outboxRef.current = recovered;
      setOutboxEntries(recovered);
    })();

    return () => {
      mountedRef.current = false;
      clearScheduledTimer();
    };
  }, [isLoaded, clearScheduledTimer]);

  const setHostUrl = useCallback((nextRaw: string) => {
    setHostUrlState(nextRaw);
    const trimmed = nextRaw.trim();
    if (!trimmed) {
      setHostUrlError(null);
      return;
    }
    const checked = normalizeNexusHostUrl(trimmed);
    if (!checked.ok) {
      setHostUrlError(checked.error || 'URL hôte invalide.');
      return;
    }
    setHostUrlError(null);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LS_HOST_URL_PREF_KEY, checked.origin);
      }
    } catch {
      // Non-fatal preference save
    }
  }, []);

  const resetHostUrlToOrigin = useCallback(() => {
    const origin = detectDefaultOrigin();
    setHostUrlState(origin);
    setHostUrlError(null);
    try {
      if (typeof localStorage !== 'undefined') {
        if (origin) localStorage.setItem(LS_HOST_URL_PREF_KEY, origin);
        else localStorage.removeItem(LS_HOST_URL_PREF_KEY);
      }
    } catch {
      // Ignore
    }
  }, []);

  const persistAndSetEntry = useCallback(async (updated: NexusOutboxEntry) => {
    await putNexusOutboxEntry(updated);
    const nextList = [
      updated,
      ...outboxRef.current.filter((e) => e.envelopeId !== updated.envelopeId),
    ].sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
    outboxRef.current = nextList;
    if (mountedRef.current) {
      setOutboxEntries(nextList);
    }
    return nextList;
  }, []);

  const flushOutboxRef = useRef<(opts?: { force?: boolean }) => Promise<void>>(async () => {});

  const scheduleNextRetryTimer = useCallback(
    (entries: ReadonlyArray<NexusOutboxEntry>) => {
      clearScheduledTimer();
      if (typeof window === 'undefined') return;
      const activeSession = sessionRef.current;
      if (!isOnlineRef.current || !activeSession || isSessionExpired(activeSession)) return;

      const pendingWithFutureRetry = entries
        .filter((e) => e.status === 'pending')
        .map((e) => Date.parse(e.nextRetryAtIso))
        .filter((ms) => Number.isFinite(ms));

      if (pendingWithFutureRetry.length === 0) return;
      const earliestMs = Math.min(...pendingWithFutureRetry);
      const waitMs = Math.max(500, Math.min(60_000, earliestMs - Date.now()));
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        void flushOutboxRef.current({ force: false });
      }, waitMs);
    },
    [clearScheduledTimer]
  );

  const flushOutbox = useCallback(
    async (opts?: { force?: boolean }) => {
      if (flushingRef.current) return;
      const activeSession = sessionRef.current;
      const normalizedHost = normalizeNexusHostUrl(hostUrlRef.current, defaultOrigin);
      if (!normalizedHost.ok) {
        if (opts?.force && mountedRef.current) {
          setLastError(normalizedHost.error || 'Adresse hôte Nexus invalide.');
        }
        return;
      }

      if (!activeSession || isSessionExpired(activeSession)) {
        if (activeSession && isSessionExpired(activeSession) && mountedRef.current) {
          sessionRef.current = null;
          setSession(null);
          setLastError('Session Nexus expirée. Reconnectez-vous pour synchroniser la file.');
        }
        return;
      }

      if (!isOnlineRef.current && !opts?.force) {
        return;
      }

      flushingRef.current = true;
      clearScheduledTimer();
      if (mountedRef.current) {
        setIsFlushing(true);
      }

      let ackedThisRun = 0;

      try {
        while (mountedRef.current) {
          const nextEntry = selectNextFlushableEntry(
            outboxRef.current,
            Date.now(),
            Boolean(opts?.force)
          );
          if (!nextEntry) break;

          const currentSession = sessionRef.current;
          if (!currentSession || isSessionExpired(currentSession)) break;

          const sendingEntry: NexusOutboxEntry = {
            ...nextEntry,
            status: 'sending',
          };
          await persistAndSetEntry(sendingEntry);

          const outcome = await pushNexusFieldReturn({
            hostUrl: normalizedHost.origin,
            token: currentSession.token,
            payload: nextEntry.payload,
          });

          const jitterBytes = new Uint32Array(1);
          const jitterFraction =
            typeof globalThis.crypto?.getRandomValues === 'function'
              ? globalThis.crypto.getRandomValues(jitterBytes)[0] / 0x100000000
              : 0.5;
          const transitioned = transitionOutboxEntryOnResult(
            sendingEntry,
            outcome,
            Date.now(),
            jitterFraction
          );
          await persistAndSetEntry(transitioned);

          if (outcome.kind === 'acked') {
            ackedThisRun += 1;
            if (mountedRef.current) {
              setLastSyncAtIso(transitioned.ackedAtIso || new Date().toISOString());
              if (typeof outcome.version === 'number') {
                setLastServerVersion(outcome.version);
              }
              setLastError(null);
              const modeLabel =
                outcome.governanceMode === 'MAKER_CHECKER_PENDING'
                  ? 'en attente de validation superviseur (Maker-Checker)'
                  : 'appliqué directement sur le serveur';
              setLastInfo(
                outcome.alreadyIngested
                  ? `Enveloppe ${outcome.envelopeId.slice(0, 14)} déjà ingérée (idempotence garantie).`
                  : `Retour terrain synchronisé (${outcome.summary?.totalApplied ?? 0} maj · ${modeLabel}).`
              );
            }
            continue;
          }

          if (outcome.kind === 'auth_required') {
            if (mountedRef.current) {
              if (shouldInvalidateSessionOnAuthError(outcome.httpStatus, outcome.code)) {
                sessionRef.current = null;
                setSession(null);
              }
              setLastError(outcome.message);
            }
            break;
          }

          if (outcome.kind === 'conflict') {
            if (mountedRef.current) {
              setLastError(outcome.message);
            }
            // Do not block subsequent independent envelopes, continue loop
            continue;
          }

          if (outcome.kind === 'invalid') {
            if (mountedRef.current) {
              setLastError(outcome.message);
            }
            continue;
          }

          if (outcome.kind === 'network_error') {
            if (mountedRef.current) {
              setLastError(outcome.message);
            }
            // Stop loop on offline/network error and schedule exponential backoff
            break;
          }
        }
      } finally {
        flushingRef.current = false;
        if (mountedRef.current) {
          setIsFlushing(false);
          if (ackedThisRun > 0) {
            onNotify?.(
              `Nexus LAN : ${ackedThisRun} enveloppe(s) terrain synchronisée(s).`
            );
          }
          scheduleNextRetryTimer(outboxRef.current);
        }
      }
    },
    [
      clearScheduledTimer,
      defaultOrigin,
      onNotify,
      persistAndSetEntry,
      scheduleNextRetryTimer,
    ]
  );

  useEffect(() => {
    flushOutboxRef.current = flushOutbox;
  }, [flushOutbox]);

  // Auto-flush when network comes back online or app returns to foreground
  useEffect(() => {
    if (!isLoaded) return;
    if (isOnline && session && !isSessionExpired(session)) {
      void flushOutbox({ force: false });
    }
  }, [isLoaded, isOnline, session, flushOutbox]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const handleForeground = () => {
      if (document.visibilityState === 'visible' && isOnlineRef.current) {
        void flushOutboxRef.current({ force: false });
      }
    };
    window.addEventListener('online', handleForeground);
    document.addEventListener('visibilitychange', handleForeground);
    return () => {
      window.removeEventListener('online', handleForeground);
      document.removeEventListener('visibilitychange', handleForeground);
    };
  }, []);

  const login = useCallback(
    async (identifier: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      const normalized = normalizeNexusHostUrl(hostUrlRef.current, defaultOrigin);
      if (!normalized.ok) {
        const msg = normalized.error || 'Adresse serveur Nexus LAN invalide.';
        setHostUrlError(msg);
        setLastError(msg);
        return { ok: false, error: msg };
      }

      setIsLoggingIn(true);
      setLastError(null);
      setLastInfo(null);

      const res = await loginToNexusHost({
        hostUrl: normalized.origin,
        identifier,
        password,
      });

      if (!mountedRef.current) return { ok: false };
      setIsLoggingIn(false);

      if (!res.ok || !res.data) {
        const errMsg = res.error || 'Échec de l’authentification Nexus LAN.';
        setLastError(errMsg);
        return { ok: false, error: errMsg };
      }

      sessionRef.current = res.data;
      setSession(res.data);
      setHostUrlState(normalized.origin);
      setHostUrlError(null);
      setLastError(null);
      setLastInfo(
        `Connecté au routeur Nexus : ${res.data.actor.name} (${res.data.actor.role}).`
      );
      onNotify?.(`Connecté au serveur Nexus LAN (${res.data.actor.role}).`);

      // Requeue any envelopes previously paused by auth_required and trigger flush
      const hasAuthBlocked = outboxRef.current.some((e) => e.status === 'auth_required');
      if (hasAuthBlocked) {
        const requeued = requeueAuthBlockedEntries(outboxRef.current);
        for (const item of requeued) {
          if (item.status === 'pending') {
            await putNexusOutboxEntry(item);
          }
        }
        if (mountedRef.current) {
          outboxRef.current = requeued;
          setOutboxEntries(requeued);
        }
      }

      void flushOutbox({ force: true });
      return { ok: true };
    },
    [defaultOrigin, flushOutbox, onNotify]
  );

  const logout = useCallback(async () => {
    const active = sessionRef.current;
    const normalized = normalizeNexusHostUrl(hostUrlRef.current, defaultOrigin);
    sessionRef.current = null;
    clearScheduledTimer();
    if (mountedRef.current) {
      setSession(null);
      setLastInfo('Session Nexus fermée (jeton effacé de la mémoire).');
      setLastError(null);
    }
    if (active?.token && normalized.ok) {
      await logoutFromNexusHost({
        hostUrl: normalized.origin,
        token: active.token,
      });
    }
    onNotify?.('Déconnecté du routeur Nexus LAN.');
  }, [clearScheduledTimer, defaultOrigin, onNotify]);

  const pullSnapshot = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    const active = sessionRef.current;
    const normalized = normalizeNexusHostUrl(hostUrlRef.current, defaultOrigin);
    if (!normalized.ok) {
      const msg = normalized.error || 'Adresse hôte Nexus invalide.';
      setLastError(msg);
      return { ok: false, error: msg };
    }
    if (!active || isSessionExpired(active)) {
      const msg = 'Connectez-vous au routeur Nexus avant de télécharger le snapshot.';
      setLastError(msg);
      return { ok: false, error: msg };
    }

    setIsPulling(true);
    setLastError(null);
    const res = await fetchNexusFieldSnapshot({
      hostUrl: normalized.origin,
      token: active.token,
    });

    if (!mountedRef.current) return { ok: false };
    setIsPulling(false);

    if (!res.ok || !res.data) {
      if (shouldInvalidateSessionOnAuthError(res.status, res.code)) {
        sessionRef.current = null;
        setSession(null);
      }
      const msg = res.error || 'Impossible de récupérer le snapshot Nexus LAN.';
      setLastError(msg);
      return { ok: false, error: msg };
    }

    const applied = await onApplySnapshot(res.data.payload, 'NEXUS-LAN-ROUTER');
    if (!mountedRef.current) return { ok: true };

    setFieldRoster(res.data.fieldRoster);
    setLastServerVersion(res.data.version);
    setLastSyncAtIso(new Date().toISOString());
    const infoMsg = `Snapshot Nexus v${res.data.version} fusionné : ${applied.machineCount} machine(s), ${applied.recordCount} fiche(s), ${applied.sparePartCount} SKU(s).`;
    setLastInfo(infoMsg);
    onNotify?.(infoMsg);
    return { ok: true };
  }, [defaultOrigin, onApplySnapshot, onNotify]);

  const enqueueAndPushReturn = useCallback(
    async (input: {
      zones: PlantZone[];
      machines: Machine[];
      records: EngineeringRecord[];
      stockMovements: StockMovementEntry[];
      profile: TechnicianProfile;
    }): Promise<{ ok: boolean; envelopeId: string; status: string }> => {
      const payload = buildFieldLedgerReturnPayload(input);
      const entry = createOutboxEntry(payload);

      const active = sessionRef.current;
      const readyEntry: NexusOutboxEntry =
        !active || isSessionExpired(active)
          ? {
              ...entry,
              status: 'auth_required',
              lastErrorCode: 'SERVER_SESSION_REQUIRED',
              lastError: 'Enveloppe sauvegardée en file IndexedDB — connectez-vous pour l’envoyer.',
            }
          : entry;

      await persistAndSetEntry(readyEntry);

      if (!active || isSessionExpired(active)) {
        if (mountedRef.current) {
          setLastError(null);
          setLastInfo(
            `Enveloppe ${payload.envelopeId.slice(0, 14)} mise en file hors-ligne (IndexedDB). Connectez-vous pour transmettre.`
          );
        }
        onNotify?.('Retour terrain mis en file IndexedDB (en attente de connexion Nexus).');
        return { ok: true, envelopeId: payload.envelopeId, status: 'auth_required' };
      }

      if (!isOnlineRef.current) {
        if (mountedRef.current) {
          setLastInfo(
            `Hors-ligne : enveloppe ${payload.envelopeId.slice(0, 14)} enregistrée en file IndexedDB pour envoi automatique.`
          );
        }
        onNotify?.('Hors-ligne : enveloppe enregistrée dans la file IndexedDB.');
        return { ok: true, envelopeId: payload.envelopeId, status: 'pending' };
      }

      await flushOutbox({ force: true });
      const finalEntry = outboxRef.current.find((e) => e.envelopeId === payload.envelopeId);
      return {
        ok: finalEntry?.status === 'acked' || finalEntry?.status === 'pending',
        envelopeId: payload.envelopeId,
        status: finalEntry?.status || 'pending',
      };
    },
    [flushOutbox, onNotify, persistAndSetEntry]
  );

  const retryEntry = useCallback(
    async (envelopeId: string) => {
      const target = outboxRef.current.find((e) => e.envelopeId === envelopeId);
      if (!target) return;
      const reset: NexusOutboxEntry = {
        ...target,
        status: 'pending',
        nextRetryAtIso: new Date().toISOString(),
        lastError: undefined,
        lastErrorCode: undefined,
        stockViolations: undefined,
      };
      await persistAndSetEntry(reset);
      if (!isOnlineRef.current) {
        if (mountedRef.current) {
          setLastError(
            'Hors-ligne : l’enveloppe a été réarmée en file IndexedDB et partira dès le retour du réseau.'
          );
        }
        return;
      }
      const active = sessionRef.current;
      if (!active || isSessionExpired(active)) {
        if (mountedRef.current) {
          setLastError('Connectez-vous au routeur Nexus LAN avant de relancer cette enveloppe.');
        }
        return;
      }
      await flushOutbox({ force: true });
    },
    [flushOutbox, persistAndSetEntry]
  );

  const removeEntry = useCallback(async (envelopeId: string) => {
    await deleteNexusOutboxEntry(envelopeId);
    const nextList = outboxRef.current.filter((e) => e.envelopeId !== envelopeId);
    outboxRef.current = nextList;
    if (mountedRef.current) {
      setOutboxEntries(nextList);
    }
  }, []);

  const clearAcked = useCallback(async () => {
    const removed = await clearAckedNexusOutboxEntries();
    const nextList = outboxRef.current.filter((e) => e.status !== 'acked');
    outboxRef.current = nextList;
    if (mountedRef.current) {
      setOutboxEntries(nextList);
      if (removed > 0) {
        setLastInfo(`${removed} enveloppe(s) synchronisée(s) purgée(s) de la file locale.`);
      }
    }
  }, []);

  const outboxCounts = useMemo(
    () => summarizeOutboxCounts(outboxEntries),
    [outboxEntries]
  );

  const isAuthenticated = Boolean(session && !isSessionExpired(session));
  const hostUrlSource = useMemo(
    () => resolveHostUrlSource(hostUrl, defaultOrigin),
    [hostUrl, defaultOrigin]
  );

  return {
    hostUrl,
    defaultOrigin,
    hostUrlSource,
    hostUrlError,
    session,
    isAuthenticated,
    outboxEntries,
    outboxCounts,
    fieldRoster,
    isLoggingIn,
    isPulling,
    isFlushing,
    lastSyncAtIso,
    lastServerVersion,
    lastError,
    lastInfo,
    setHostUrl,
    resetHostUrlToOrigin,
    login,
    logout,
    pullSnapshot,
    enqueueAndPushReturn,
    flushOutbox,
    retryEntry,
    removeEntry,
    clearAcked,
  };
}
