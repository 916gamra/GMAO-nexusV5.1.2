import { Units } from '../../../core/types/PhysicalUnits';
import {
  CalibrationMetrologyGate,
  type MeasuringInstrument,
  type MetrologyGateVerdict,
} from '../../../domain/metrology/CalibrationMetrologyGate';
import {
  TpmFuguaiTagEngine,
  type AnomalyCategory,
  type FuguaiTagColor,
  type FuguaiTagRecord,
} from '../../../domain/tpm/TpmFuguaiTagEngine';
import { indexedDBService } from '../../../infrastructure/database/IndexedDBService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { safeId } from '../../../utils/safeId';
import { storageService } from '../../../utils/storageService';
import { serverSyncService } from '../../../services/serverSyncService';
import { resolveAuthoritativeActorRole } from '../../../store/slices/storeBootstrapSlice';

function checkShopFloorRole(
  requirement: 'SUPERVISOR' | 'FIELD_METROLOGY' | 'NON_VIEWER'
): { ok: true } | { ok: false; error: string } {
  const role = resolveAuthoritativeActorRole();
  if (!role) return { ok: true }; // Headless test without active signed session
  const upper = role.toUpperCase();
  const isSupervisor =
    upper === 'ADMIN' ||
    upper === 'ADMINISTRATEUR' ||
    upper === 'RESPONSABLE' ||
    upper === 'RESPONSABLE_MAINTENANCE' ||
    upper === 'CHEF' ||
    upper === 'CHEF_EQUIPE';

  if (requirement === 'SUPERVISOR') {
    if (!isSupervisor) {
      return {
        ok: false,
        error: `Accès refusé : le rôle '${upper}' ne peut pas modifier le parc d'instruments de métrologie.`,
      };
    }
    return { ok: true };
  }

  if (requirement === 'FIELD_METROLOGY') {
    const isTech = upper === 'TECHNICIEN' || upper === 'TECHNICIAN' || upper === 'TECH';
    if (!isSupervisor && !isTech) {
      return {
        ok: false,
        error: `Accès refusé : le rôle '${upper}' ne peut pas enregistrer de relevé métrologique.`,
      };
    }
    return { ok: true };
  }

  if (upper === 'VIEWER' || upper === 'OBSERVATEUR' || upper === 'VISITEUR') {
    return {
      ok: false,
      error: `Accès refusé : le rôle '${upper}' est en lecture seule sur les étiquettes TPM Fuguai.`,
    };
  }
  return { ok: true };
}

export interface MetrologyInstrumentRecord extends MeasuringInstrument {
  readonly unit: string;
  readonly machineScope?: string;
  readonly updatedAtIso: string;
}

export interface MetrologyMeasurementLogRecord {
  readonly measurementId: string;
  readonly instrumentId: string;
  readonly instrumentSerial: string;
  readonly instrumentDesignation: string;
  readonly unit: string;
  readonly machineCode?: string;
  readonly workOrderId?: string;
  readonly measuredValue: number;
  readonly lowerSpecLimit: number;
  readonly upperSpecLimit: number;
  readonly expandedUncertainty: number;
  readonly recordedAtEpochMs: number;
  readonly operatorName: string;
  readonly verdict: MetrologyGateVerdict;
}

export interface ShopFloorTpmKpis {
  readonly openTagsCount: number;
  readonly openWhiteTagsCount: number;
  readonly openRedTagsCount: number;
  readonly escalatedTagsCount: number;
  readonly resolvedTagsCount: number;
  readonly activeValidGaugesCount: number;
  readonly blockedOrExpiredGaugesCount: number;
  readonly totalGaugesCount: number;
  readonly totalMeasurementsCount: number;
  readonly acceptedMeasurementsCount: number;
  readonly rejectedMeasurementsCount: number;
  readonly guardBandWarningsCount: number;
  readonly lowTurCount: number;
}

export const FUGUAI_CATEGORY_OPTIONS: ReadonlyArray<{
  readonly value: AnomalyCategory;
  readonly label: string;
}> = [
  { value: 'FLUID_LEAK', label: 'Fuite fluide / huile / air' },
  { value: 'ABNORMAL_NOISE_VIBRATION', label: 'Bruit ou vibration anormale' },
  { value: 'LOOSE_FASTENER', label: 'Desserrage / jeu mécanique' },
  { value: 'CONTAMINATION_SOURCE', label: 'Source de contamination / encrassement' },
  { value: 'HARD_TO_ACCESS_AREA', label: 'Zone difficile d’accès (nettoyage / contrôle)' },
  { value: 'SAFETY_GUARD_DEFECT', label: 'Défaut carter / sécurité machine' },
];

export const INSTRUMENT_STATUS_LABELS: Readonly<
  Record<MeasuringInstrument['status'], string>
> = {
  ACTIVE_CALIBRATED: 'Calibré (Actif)',
  OUT_OF_TOLERANCE_QUARANTINED: 'Quarantaine (Hors Tolérance)',
  LOST: 'Perdu / Hors Parc',
};

function persistClientValue<T>(storageKey: string, value: T): T {
  storageService.setItem(storageKey, value);
  indexedDBService.setItem(storageKey, value).catch(() => {});
  serverSyncService.markLocalModified();
  serverSyncService.scheduleAutoPush();
  return value;
}

function mapFuguaiEngineError(err: unknown): string {
  const code = err instanceof Error ? err.message : String(err);
  if (code.includes('COUNTERMEASURE_TOO_SHORT')) {
    return 'La contre-mesure racine est obligatoire (minimum 5 caractères).';
  }
  if (code.includes('CLOCK_ROLLBACK_ON_ESCALATION') || code.includes('CLOCK_ROLLBACK_ON_RESOLVE')) {
    return 'Horodatage incohérent : la date d’action est antérieure à l’ouverture de l’étiquette.';
  }
  if (code.includes('ILLEGAL_FUGUAI_TRANSITION')) {
    return 'Transition interdite : seule une étiquette Ouverte peut être escaladée vers un BT.';
  }
  if (code.includes('TAG_ALREADY_RESOLVED')) {
    return 'Cette étiquette Fuguai est déjà clôturée.';
  }
  if (code.includes('EMPTY_MACHINE_ID')) {
    return 'Veuillez sélectionner une machine active valide.';
  }
  if (code.includes('EMPTY_WORK_ORDER_ID')) {
    return 'Veuillez indiquer ou générer un identifiant de Bon de Travail (BT).';
  }
  return `Erreur moteur TPM : ${code}`;
}

export function isInstrumentExpired(
  instrument: MeasuringInstrument,
  nowEpochMs: number = Date.now()
): boolean {
  return nowEpochMs > instrument.calibrationExpiryEpochMs;
}

export function getCategoryLabel(category: AnomalyCategory): string {
  return FUGUAI_CATEGORY_OPTIONS.find((item) => item.value === category)?.label ?? category;
}

export function computeShopFloorTpmKpis(
  tags: readonly FuguaiTagRecord[],
  instruments: readonly MetrologyInstrumentRecord[],
  measurements: readonly MetrologyMeasurementLogRecord[],
  nowEpochMs: number = Date.now()
): ShopFloorTpmKpis {
  let openWhiteTagsCount = 0;
  let openRedTagsCount = 0;
  let escalatedTagsCount = 0;
  let resolvedTagsCount = 0;

  for (const tag of tags) {
    if (tag.status === 'OPEN') {
      if (tag.color === 'WHITE_OPERATOR_AUTONOMOUS') {
        openWhiteTagsCount += 1;
      } else {
        openRedTagsCount += 1;
      }
    } else if (tag.status === 'ESCALATED_TO_BT') {
      escalatedTagsCount += 1;
    } else if (tag.status === 'RESOLVED') {
      resolvedTagsCount += 1;
    }
  }

  let activeValidGaugesCount = 0;
  let blockedOrExpiredGaugesCount = 0;
  for (const inst of instruments) {
    if (inst.status === 'ACTIVE_CALIBRATED' && !isInstrumentExpired(inst, nowEpochMs)) {
      activeValidGaugesCount += 1;
    } else {
      blockedOrExpiredGaugesCount += 1;
    }
  }

  let acceptedMeasurementsCount = 0;
  let rejectedMeasurementsCount = 0;
  let guardBandWarningsCount = 0;
  let lowTurCount = 0;

  for (const item of measurements) {
    if (item.verdict.accepted) {
      acceptedMeasurementsCount += 1;
      if (item.verdict.inGuardBandWarningZone) {
        guardBandWarningsCount += 1;
      }
      if (!item.verdict.metrologyGradeAdequate) {
        lowTurCount += 1;
      }
    } else {
      rejectedMeasurementsCount += 1;
    }
  }

  return {
    openTagsCount: openWhiteTagsCount + openRedTagsCount,
    openWhiteTagsCount,
    openRedTagsCount,
    escalatedTagsCount,
    resolvedTagsCount,
    activeValidGaugesCount,
    blockedOrExpiredGaugesCount,
    totalGaugesCount: instruments.length,
    totalMeasurementsCount: measurements.length,
    acceptedMeasurementsCount,
    rejectedMeasurementsCount,
    guardBandWarningsCount,
    lowTurCount,
  };
}

export class ShopFloorTpmAndMetrologyAdapter {
  public static loadFuguaiTags(): FuguaiTagRecord[] {
    const raw = storageService.getItem(STORAGE_KEYS.TPM_FUGUAI_TAGS, []);
    return Array.isArray(raw) ? (raw as FuguaiTagRecord[]) : [];
  }

  public static createFuguaiTag(params: {
    readonly machineId: string;
    readonly color: FuguaiTagColor;
    readonly category: AnomalyCategory;
    readonly description: string;
    readonly reportedById: string;
    readonly nowEpochMs?: number;
  }):
    | { readonly ok: true; readonly tag: FuguaiTagRecord; readonly tags: FuguaiTagRecord[] }
    | { readonly ok: false; readonly error: string } {
    const auth = checkShopFloorRole('NON_VIEWER');
    if (auth.ok === false) return { ok: false, error: auth.error };
    const cleanDesc = params.description.trim();
    if (cleanDesc.length < 3) {
      return {
        ok: false,
        error: 'Veuillez décrire l’anomalie observée (minimum 3 caractères).',
      };
    }

    try {
      const brandedMachine = Units.machineId(params.machineId.trim());
      const nowEpochMs = params.nowEpochMs ?? Date.now();
      const newTag: FuguaiTagRecord = {
        status: 'OPEN',
        tagId: safeId('FUG'),
        machineId: brandedMachine,
        color: params.color,
        category: params.category,
        description: cleanDesc,
        reportedById: params.reportedById.trim() || 'Opérateur',
        openedAtEpochMs: nowEpochMs,
      };
      const nextTags = [newTag, ...this.loadFuguaiTags()];
      persistClientValue(STORAGE_KEYS.TPM_FUGUAI_TAGS, nextTags);
      return { ok: true, tag: newTag, tags: nextTags };
    } catch (err) {
      return { ok: false, error: mapFuguaiEngineError(err) };
    }
  }

  public static escalateFuguaiTagToRedBt(params: {
    readonly tagId: string;
    readonly linkedWorkOrderId: string;
    readonly nowEpochMs?: number;
  }):
    | { readonly ok: true; readonly tag: FuguaiTagRecord; readonly tags: FuguaiTagRecord[] }
    | { readonly ok: false; readonly error: string } {
    const auth = checkShopFloorRole('NON_VIEWER');
    if (auth.ok === false) return { ok: false, error: auth.error };
    const current = this.loadFuguaiTags();
    const existing = current.find((t) => t.tagId === params.tagId);
    if (!existing) {
      return { ok: false, error: 'Étiquette Fuguai introuvable.' };
    }

    try {
      const brandedBt = Units.workOrderId(params.linkedWorkOrderId.trim());
      const updated = TpmFuguaiTagEngine.escalateToRedWorkOrder(
        existing,
        brandedBt,
        params.nowEpochMs ?? Date.now()
      );
      const nextTags = current.map((t) => (t.tagId === params.tagId ? updated : t));
      persistClientValue(STORAGE_KEYS.TPM_FUGUAI_TAGS, nextTags);
      return { ok: true, tag: updated, tags: nextTags };
    } catch (err) {
      return { ok: false, error: mapFuguaiEngineError(err) };
    }
  }

  public static resolveFuguaiTag(params: {
    readonly tagId: string;
    readonly resolvedById: string;
    readonly rootCountermeasure: string;
    readonly nowEpochMs?: number;
  }):
    | { readonly ok: true; readonly tag: FuguaiTagRecord; readonly tags: FuguaiTagRecord[] }
    | { readonly ok: false; readonly error: string } {
    const auth = checkShopFloorRole('NON_VIEWER');
    if (auth.ok === false) return { ok: false, error: auth.error };
    const current = this.loadFuguaiTags();
    const existing = current.find((t) => t.tagId === params.tagId);
    if (!existing) {
      return { ok: false, error: 'Étiquette Fuguai introuvable.' };
    }

    try {
      const updated = TpmFuguaiTagEngine.resolveTag(
        existing,
        params.resolvedById.trim() || 'Technicien',
        params.rootCountermeasure,
        params.nowEpochMs ?? Date.now()
      );
      const nextTags = current.map((t) => (t.tagId === params.tagId ? updated : t));
      persistClientValue(STORAGE_KEYS.TPM_FUGUAI_TAGS, nextTags);
      return { ok: true, tag: updated, tags: nextTags };
    } catch (err) {
      return { ok: false, error: mapFuguaiEngineError(err) };
    }
  }

  public static loadInstruments(): MetrologyInstrumentRecord[] {
    const raw = storageService.getItem(STORAGE_KEYS.METROLOGY_INSTRUMENTS, []);
    return Array.isArray(raw) ? (raw as MetrologyInstrumentRecord[]) : [];
  }

  public static saveInstrument(params: {
    readonly instrumentId?: string;
    readonly serialNumber: string;
    readonly designation: string;
    readonly unit: string;
    readonly status: MeasuringInstrument['status'];
    readonly calibrationExpiryEpochMs: number;
    readonly expandedUncertainty: number;
    readonly machineScope?: string;
  }):
    | {
        readonly ok: true;
        readonly instrument: MetrologyInstrumentRecord;
        readonly instruments: MetrologyInstrumentRecord[];
      }
    | { readonly ok: false; readonly error: string } {
    const auth = checkShopFloorRole('SUPERVISOR');
    if (auth.ok === false) return { ok: false, error: auth.error };
    const cleanSerial = params.serialNumber.trim();
    const cleanDesignation = params.designation.trim();
    const cleanUnit = params.unit.trim() || 'mm';

    if (!cleanSerial) {
      return { ok: false, error: 'Le numéro de série (N° Série) de l’instrument est requis.' };
    }
    if (!cleanDesignation) {
      return { ok: false, error: 'La désignation de l’instrument est requise.' };
    }
    if (!Number.isFinite(params.calibrationExpiryEpochMs) || params.calibrationExpiryEpochMs <= 0) {
      return { ok: false, error: 'La date d’expiration de calibration est invalide.' };
    }
    if (!Number.isFinite(params.expandedUncertainty) || params.expandedUncertainty < 0) {
      return {
        ok: false,
        error: 'L’incertitude élargie ±U doit être un nombre positif ou nul.',
      };
    }

    const current = this.loadInstruments();
    const serialNorm = cleanSerial.toUpperCase();
    const duplicateSerial = current.find(
      (inst) =>
        inst.serialNumber.trim().toUpperCase() === serialNorm &&
        inst.instrumentId !== params.instrumentId
    );
    if (duplicateSerial) {
      return {
        ok: false,
        error: `Un instrument avec le numéro de série ${cleanSerial} existe déjà.`,
      };
    }

    const record: MetrologyInstrumentRecord = {
      instrumentId: params.instrumentId || safeId('INST'),
      serialNumber: cleanSerial,
      designation: cleanDesignation,
      unit: cleanUnit,
      status: params.status,
      calibrationExpiryEpochMs: params.calibrationExpiryEpochMs,
      expandedUncertainty: params.expandedUncertainty,
      ...(params.machineScope?.trim() ? { machineScope: params.machineScope.trim() } : {}),
      updatedAtIso: new Date().toISOString(),
    };

    const exists = current.some((item) => item.instrumentId === record.instrumentId);
    const nextInstruments = exists
      ? current.map((item) => (item.instrumentId === record.instrumentId ? record : item))
      : [record, ...current];

    persistClientValue(STORAGE_KEYS.METROLOGY_INSTRUMENTS, nextInstruments);
    return { ok: true, instrument: record, instruments: nextInstruments };
  }

  public static updateInstrumentStatus(params: {
    readonly instrumentId: string;
    readonly status: MeasuringInstrument['status'];
    readonly calibrationExpiryEpochMs?: number;
  }):
    | {
        readonly ok: true;
        readonly instrument: MetrologyInstrumentRecord;
        readonly instruments: MetrologyInstrumentRecord[];
      }
    | { readonly ok: false; readonly error: string } {
    const auth = checkShopFloorRole('SUPERVISOR');
    if (auth.ok === false) return { ok: false, error: auth.error };
    const current = this.loadInstruments();
    const target = current.find((inst) => inst.instrumentId === params.instrumentId);
    if (!target) {
      return { ok: false, error: 'Instrument de mesure introuvable.' };
    }

    const updated: MetrologyInstrumentRecord = {
      ...target,
      status: params.status,
      calibrationExpiryEpochMs:
        params.calibrationExpiryEpochMs !== undefined &&
        Number.isFinite(params.calibrationExpiryEpochMs)
          ? params.calibrationExpiryEpochMs
          : target.calibrationExpiryEpochMs,
      updatedAtIso: new Date().toISOString(),
    };

    const nextInstruments = current.map((inst) =>
      inst.instrumentId === params.instrumentId ? updated : inst
    );
    persistClientValue(STORAGE_KEYS.METROLOGY_INSTRUMENTS, nextInstruments);
    return { ok: true, instrument: updated, instruments: nextInstruments };
  }

  public static loadMeasurements(): MetrologyMeasurementLogRecord[] {
    const raw = storageService.getItem(STORAGE_KEYS.METROLOGY_MEASUREMENTS, []);
    return Array.isArray(raw) ? (raw as MetrologyMeasurementLogRecord[]) : [];
  }

  public static evaluateAndRecordMeasurement(params: {
    readonly instrumentId: string;
    readonly measuredValue: number;
    readonly lowerSpecLimit: number;
    readonly upperSpecLimit: number;
    readonly machineCode?: string;
    readonly workOrderId?: string;
    readonly operatorName: string;
    readonly recordedAtEpochMs?: number;
  }):
    | {
        readonly ok: true;
        readonly record: MetrologyMeasurementLogRecord;
        readonly measurements: MetrologyMeasurementLogRecord[];
      }
    | { readonly ok: false; readonly error: string } {
    const auth = checkShopFloorRole('FIELD_METROLOGY');
    if (auth.ok === false) return { ok: false, error: auth.error };
    if (
      !Number.isFinite(params.measuredValue) ||
      !Number.isFinite(params.lowerSpecLimit) ||
      !Number.isFinite(params.upperSpecLimit)
    ) {
      return {
        ok: false,
        error: 'La mesure, LSL et USL doivent être des valeurs numériques finies.',
      };
    }

    const instruments = this.loadInstruments();
    const instrument = instruments.find((i) => i.instrumentId === params.instrumentId);
    const recordedAtEpochMs = params.recordedAtEpochMs ?? Date.now();

    const verdict = CalibrationMetrologyGate.validateMeasurement(
      {
        instrumentId: params.instrumentId,
        measuredValue: params.measuredValue,
        lowerSpecLimit: params.lowerSpecLimit,
        upperSpecLimit: params.upperSpecLimit,
        recordedAtEpochMs,
      },
      instrument
    );

    const record: MetrologyMeasurementLogRecord = {
      measurementId: safeId('MES'),
      instrumentId: params.instrumentId,
      instrumentSerial: instrument?.serialNumber ?? 'INCONNU',
      instrumentDesignation: instrument?.designation ?? 'Instrument non enregistré',
      unit: instrument?.unit ?? 'mm',
      ...(params.machineCode?.trim() ? { machineCode: params.machineCode.trim() } : {}),
      ...(params.workOrderId?.trim() ? { workOrderId: params.workOrderId.trim() } : {}),
      measuredValue: params.measuredValue,
      lowerSpecLimit: params.lowerSpecLimit,
      upperSpecLimit: params.upperSpecLimit,
      expandedUncertainty: instrument?.expandedUncertainty ?? 0,
      recordedAtEpochMs,
      operatorName: params.operatorName.trim() || 'Atelier',
      verdict,
    };

    const nextMeasurements = [record, ...this.loadMeasurements()];
    persistClientValue(STORAGE_KEYS.METROLOGY_MEASUREMENTS, nextMeasurements);
    return { ok: true, record, measurements: nextMeasurements };
  }
}
