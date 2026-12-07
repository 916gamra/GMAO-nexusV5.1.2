export type BootStageId =
  | 'BOOT_INIT'
  | 'STORAGE_OPEN'
  | 'DATA_HYDRATED'
  | 'COGNITION_SYNC'
  | 'PWA_READY';

export type BootStorageBackend = 'IndexedDB' | 'localStorage' | null;

export interface BootTelemetryMetrics {
  machineCount: number;
  recordCount: number;
  sparePartCount: number;
  auditCount: number;
  bomNodeCount: number;
  pmPlanCount: number;
  fleetHealthScore: number | null;
  activeAlertsCount: number;
}

export interface BootPipelineState {
  stage: BootStageId;
  percent: number;
  headline: string;
  detail: string;
  completedStages: BootStageId[];
  stageTimingsMs: Partial<Record<BootStageId, number>>;
  totalElapsedMs: number;
  backend: BootStorageBackend;
  storagePersisted: boolean | null;
  swReady: boolean;
  metrics: BootTelemetryMetrics;
  isComplete: boolean;
}

export interface BootStageDescriptor {
  id: BootStageId;
  shortLabel: string;
  defaultHeadline: string;
  basePercent: number;
}

export const BOOT_STAGE_SEQUENCE: readonly BootStageDescriptor[] = [
  {
    id: 'BOOT_INIT',
    shortLabel: 'Noyau',
    defaultHeadline: 'Initialisation du système GMAO...',
    basePercent: 10,
  },
  {
    id: 'STORAGE_OPEN',
    shortLabel: 'Base',
    defaultHeadline: 'Connexion au stockage local...',
    basePercent: 32,
  },
  {
    id: 'DATA_HYDRATED',
    shortLabel: 'Parc',
    defaultHeadline: 'Chargement du parc & des archives...',
    basePercent: 62,
  },
  {
    id: 'COGNITION_SYNC',
    shortLabel: 'Cognition',
    defaultHeadline: 'Calcul Santé Parc & conflits PM...',
    basePercent: 86,
  },
  {
    id: 'PWA_READY',
    shortLabel: 'Hors-Ligne',
    defaultHeadline: 'Poste terrain calibré & prêt',
    basePercent: 100,
  },
] as const;

const STAGE_ORDER_INDEX: Record<BootStageId, number> = {
  BOOT_INIT: 0,
  STORAGE_OPEN: 1,
  DATA_HYDRATED: 2,
  COGNITION_SYNC: 3,
  PWA_READY: 4,
};

export function getBootStageIndex(stage: BootStageId): number {
  return STAGE_ORDER_INDEX[stage];
}

export function getBootStageDescriptor(stage: BootStageId): BootStageDescriptor {
  return BOOT_STAGE_SEQUENCE[STAGE_ORDER_INDEX[stage]];
}

export function createInitialBootState(): BootPipelineState {
  const first = BOOT_STAGE_SEQUENCE[0];
  return {
    stage: first.id,
    percent: first.basePercent,
    headline: first.defaultHeadline,
    detail: 'Vérification environnement navigateur & sécurité locale',
    completedStages: ['BOOT_INIT'],
    stageTimingsMs: { BOOT_INIT: 0 },
    totalElapsedMs: 0,
    backend: null,
    storagePersisted: null,
    swReady: false,
    metrics: {
      machineCount: 0,
      recordCount: 0,
      sparePartCount: 0,
      auditCount: 0,
      bomNodeCount: 0,
      pmPlanCount: 0,
      fleetHealthScore: null,
      activeAlertsCount: 0,
    },
    isComplete: false,
  };
}

export interface AdvanceBootPatch {
  headline?: string;
  detail?: string;
  elapsedMs?: number;
  backend?: BootStorageBackend;
  storagePersisted?: boolean | null;
  swReady?: boolean;
  metrics?: Partial<BootTelemetryMetrics>;
}

/**
 * Pure monotonic state transition for the real boot pipeline.
 * Guarantees percent never regresses and completedStages accumulates strictly in order.
 */
export function advanceBootState(
  prev: BootPipelineState,
  nextStage: BootStageId,
  patch: AdvanceBootPatch = {}
): BootPipelineState {
  const prevIdx = STAGE_ORDER_INDEX[prev.stage];
  const nextIdx = STAGE_ORDER_INDEX[nextStage];
  const targetStage = nextIdx >= prevIdx ? nextStage : prev.stage;
  const descriptor = getBootStageDescriptor(targetStage);
  const safeElapsed = Math.max(
    prev.totalElapsedMs,
    typeof patch.elapsedMs === 'number' && Number.isFinite(patch.elapsedMs)
      ? Math.max(0, Math.round(patch.elapsedMs))
      : prev.totalElapsedMs
  );

  const mergedCompleted = new Set<BootStageId>(prev.completedStages);
  for (const step of BOOT_STAGE_SEQUENCE) {
    if (STAGE_ORDER_INDEX[step.id] <= STAGE_ORDER_INDEX[targetStage]) {
      mergedCompleted.add(step.id);
    }
  }

  const nextTimings: Partial<Record<BootStageId, number>> = {
    ...prev.stageTimingsMs,
  };
  if (nextTimings[targetStage] === undefined) {
    nextTimings[targetStage] = safeElapsed;
  }

  const nextMetrics: BootTelemetryMetrics = {
    ...prev.metrics,
    ...(patch.metrics || {}),
  };

  const nextPercent = Math.max(prev.percent, descriptor.basePercent);
  const isComplete = targetStage === 'PWA_READY';

  return {
    stage: targetStage,
    percent: isComplete ? 100 : nextPercent,
    headline: patch.headline ?? descriptor.defaultHeadline,
    detail: patch.detail ?? prev.detail,
    completedStages: BOOT_STAGE_SEQUENCE.map((s) => s.id).filter((id) =>
      mergedCompleted.has(id)
    ),
    stageTimingsMs: nextTimings,
    totalElapsedMs: safeElapsed,
    backend: patch.backend !== undefined ? patch.backend : prev.backend,
    storagePersisted:
      patch.storagePersisted !== undefined
        ? patch.storagePersisted
        : prev.storagePersisted,
    swReady: patch.swReady !== undefined ? patch.swReady : prev.swReady,
    metrics: nextMetrics,
    isComplete,
  };
}

/**
 * Formats a concise human-readable telemetry string for a given stage using real loaded values.
 */
export function formatBootStageDetail(
  stage: BootStageId,
  state: BootPipelineState
): string {
  switch (stage) {
    case 'BOOT_INIT':
      return 'Vérification environnement local & profil terrain';
    case 'STORAGE_OPEN': {
      const dbLabel = state.backend || 'IndexedDB';
      const persistLabel =
        state.storagePersisted === true
          ? 'Persistance protégée'
          : state.storagePersisted === false
          ? 'Stockage standard'
          : 'Contrôle quota...';
      return `${dbLabel} · ${persistLabel}`;
    }
    case 'DATA_HYDRATED':
      return `${state.metrics.machineCount} machines · ${state.metrics.recordCount} fiches · ${state.metrics.sparePartCount} SKUs`;
    case 'COGNITION_SYNC': {
      const healthPart =
        state.metrics.fleetHealthScore !== null
          ? `Santé Parc ${state.metrics.fleetHealthScore}/100`
          : 'Analyse en cours';
      return `${state.metrics.bomNodeCount} organes BOM · ${state.metrics.pmPlanCount} gammes PM · ${healthPart}`;
    }
    case 'PWA_READY': {
      const dbLabel = state.backend || 'IndexedDB';
      const swLabel = state.swReady ? 'Mode Hors-Ligne actif' : 'Session locale prête';
      return `${dbLabel} · ${swLabel} (${state.totalElapsedMs} ms)`;
    }
  }
}

/**
 * Determines whether the Splash Screen can safely transition out to the main cockpit.
 * Ensures the technician sees a calm, composed startup without ever trapping them.
 */
export function shouldReleaseSplash(params: {
  isBootComplete: boolean;
  elapsedMs: number;
  minDwellMs: number;
  maxSafetyMs: number;
  visualStageIndex: number;
  totalStages: number;
}): boolean {
  if (params.elapsedMs >= params.maxSafetyMs) {
    return true;
  }
  return (
    params.isBootComplete &&
    params.elapsedMs >= params.minDwellMs &&
    params.visualStageIndex >= params.totalStages - 1
  );
}
