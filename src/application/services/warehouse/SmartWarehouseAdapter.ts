import { Units, type SkuId } from '../../../core/types/PhysicalUnits';
import {
  isWarehouseComponent,
  isWarehousePart,
} from '../../../core/domain/EntrepotItem';
import { buildItemLotsAndBins } from '../../../domain/stock/stockLotValuationService';
import {
  WarehouseSlottingEngine,
  type AbcClass,
  type ErgonomicShelfZone,
  type SlottingRecommendation,
  type SkuSlottingProfile,
  type XyzClass,
} from '../../../domain/warehouse/WarehouseSlottingEngine';
import {
  StandbyPreservationEngine,
  type FefoAllocationResult,
  type PreservationDirective,
  type ShelfLifeBatch,
  type StandbyRotatingAsset,
} from '../../../domain/warehouse/StandbyPreservationEngine';
import type {
  ICompFamily,
  ICompTemplate,
  IMachineFamily,
  IMachineTemplate,
  IMouvement,
  IStockItem,
  IWarehouseItem,
} from '../../../types/domain';

const MS_PER_DAY = 86_400_000;
const DEFAULT_WEIGHT_KG = 1.0;
const DEFAULT_ROTATION_INTERVAL_DAYS = 90;
const DEFAULT_MEGGER_INTERVAL_DAYS = 180;

export type EmplacementAlignmentStatus =
  | 'ALIGNED'
  | 'CONFLICT'
  | 'UNASSIGNED'
  | 'OPTIMIZABLE';

export interface SmartSlottingRow extends SlottingRecommendation {
  readonly source: 'RAW_STOCK' | 'WAREHOUSE_PART';
  readonly entityId: string;
  readonly designation: string;
  readonly unitCostMad: number;
  readonly weightKg: number;
  readonly weightSource: 'EXPLICIT' | 'DEFAULT';
  readonly currentEmplacement: string;
  readonly suggestedBinCode: string;
  readonly alignmentStatus: EmplacementAlignmentStatus;
  readonly currentStock: number;
  readonly alertThreshold: number;
}

export type MatrixCountMap = Record<`${AbcClass}${XyzClass}`, number>;

export interface SmartSlottingSummary {
  readonly rows: readonly SmartSlottingRow[];
  readonly matrixCounts: MatrixCountMap;
  readonly zoneCounts: Readonly<Record<ErgonomicShelfZone, number>>;
  readonly totalSkus: number;
  readonly total12mPicks: number;
  readonly goldenZonePickSharePct: number;
  readonly heavyItemsCount: number;
  readonly heavyErgonomicAlertsCount: number;
  readonly conflictOrUnassignedCount: number;
  readonly optimizableCount: number;
  readonly nonAlignedCount: number;
}

export interface StandbyAssetPreservationRow {
  readonly warehouseItemId: string;
  readonly designation: string;
  readonly emplacement: string;
  readonly assetCategory: StandbyRotatingAsset['assetCategory'];
  readonly lastShaftRotationAt: string | null;
  readonly lastInsulationMeggerAt: string | null;
  readonly lastMeggerMohm: number | null;
  readonly hasRotationBaseline: boolean;
  readonly hasMeggerBaseline: boolean;
  readonly rotationIntervalDays: number;
  readonly meggerIntervalDays: number;
  readonly directive: PreservationDirective | null;
  readonly isCompliant: boolean;
}

export interface StandbyPreservationSummary {
  readonly assets: readonly StandbyAssetPreservationRow[];
  readonly directivesCount: number;
  readonly overdueRotationCount: number;
  readonly overdueMeggerCount: number;
  readonly compliantCount: number;
}

export interface FefoTrackedSkuSummary {
  readonly skuCode: string;
  readonly skuId: SkuId;
  readonly designation: string;
  readonly currentStock: number;
  readonly batches: readonly ShelfLifeBatch[];
  readonly validBatchCount: number;
  readonly expiredBatchCount: number;
  readonly expiredBatchIds: readonly string[];
  readonly nextExpiryEpochMs: number | null;
  readonly daysUntilNextExpiry: number | null;
}

export const RECOMMENDED_BIN_BY_ZONE: Readonly<Record<ErgonomicShelfZone, string>> = {
  GOLDEN_WAIST_NEAR_DOOR: 'Z-OR-PORTE-N2',
  FLOOR_HEAVY_PALLET: 'SOL-PAL-01',
  MIDDLE_AISLE_STANDARD: 'STD-ALL-02',
  UPPER_OR_DEEP_ARCHIVE: 'ARCH-HAUT-04',
};

function normalizeSkuCode(raw: unknown): string {
  return String(raw ?? '').trim().toUpperCase();
}

function parseFinitePositive(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseEpochMs(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const numericCandidate = Number(trimmed);
  if (Number.isFinite(numericCandidate) && /^\d{10,13}$/.test(trimmed)) {
    return numericCandidate;
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function isSortieMovementType(rawType: unknown): boolean {
  const lower = String(rawType ?? '').trim().toLowerCase();
  return lower.includes('sortie');
}

function resolveMovementMonthBucket(dateStr: unknown, nowEpochMs: number): number {
  if (typeof dateStr !== 'string' || !dateStr.trim()) return -1;
  const parsed = Date.parse(dateStr.trim());
  if (!Number.isFinite(parsed)) return -1;

  const refDate = new Date(nowEpochMs);
  const mvtDate = new Date(parsed);
  const monthDiff =
    (refDate.getUTCFullYear() - mvtDate.getUTCFullYear()) * 12 +
    (refDate.getUTCMonth() - mvtDate.getUTCMonth());

  if (monthDiff < 0 || monthDiff > 11) return -1;
  return 11 - monthDiff;
}

function buildMonthlyIssuesBySku(
  mouvements: readonly IMouvement[],
  nowEpochMs: number
): Map<string, number[]> {
  const map = new Map<string, number[]>();
  for (const mvt of mouvements) {
    if (!mvt || !isSortieMovementType(mvt.type)) continue;
    const skuKey = normalizeSkuCode(mvt.ref || mvt.code_article);
    if (!skuKey) continue;

    const bucketIdx = resolveMovementMonthBucket(mvt.date, nowEpochMs);
    if (bucketIdx < 0) continue;

    const qty = Math.max(0, Number(mvt.quantite) || 0);
    if (qty <= 0) continue;

    let series = map.get(skuKey);
    if (!series) {
      series = new Array<number>(12).fill(0);
      map.set(skuKey, series);
    }
    series[bucketIdx] += qty;
  }
  return map;
}

function resolveItemWeightKg(record: Record<string, unknown>): {
  readonly weightKg: number;
  readonly weightSource: 'EXPLICIT' | 'DEFAULT';
} {
  const explicit =
    parseFinitePositive(record.poids_kg) ??
    parseFinitePositive(record.weight_kg) ??
    parseFinitePositive(record.poids) ??
    parseFinitePositive(record.masse_kg);

  if (explicit !== null) {
    return { weightKg: Number(explicit.toFixed(2)), weightSource: 'EXPLICIT' };
  }
  return { weightKg: DEFAULT_WEIGHT_KG, weightSource: 'DEFAULT' };
}

function evaluateAlignmentStatus(
  currentEmplacement: string,
  recommendedZone: ErgonomicShelfZone
): EmplacementAlignmentStatus {
  const clean = currentEmplacement.trim().toUpperCase();
  if (!clean || clean === 'NON ASSIGNÉ' || clean === 'NON ASSIGNE' || clean === 'N/A') {
    return 'UNASSIGNED';
  }

  const isHeavyFloorBin = /(SOL|PAL|FLOOR|BAS|PALETTE|GROUND|\bN0\b|\bN1\b)/.test(clean);
  const isGoldenBin = /(Z-OR|GOLDEN|GOLD|WAIST|PORTE|DOOR|TAILLE|\bN2\b)/.test(clean);
  const isArchiveHighBin = /(ARCH|HAUT|TOP|ETAGE|FOND|\bN4\b|\bN5\b)/.test(clean);
  const isStandardBin = /(STD|STANDARD|CENTR|\bN3\b)/.test(clean);

  if (recommendedZone === 'FLOOR_HEAVY_PALLET') {
    if (isHeavyFloorBin) return 'ALIGNED';
    return isArchiveHighBin ? 'CONFLICT' : 'OPTIMIZABLE';
  }

  if (recommendedZone === 'GOLDEN_WAIST_NEAR_DOOR') {
    if (isGoldenBin) return 'ALIGNED';
    return isArchiveHighBin ? 'CONFLICT' : 'OPTIMIZABLE';
  }

  if (recommendedZone === 'UPPER_OR_DEEP_ARCHIVE') {
    if (isArchiveHighBin) return 'ALIGNED';
    return isGoldenBin ? 'CONFLICT' : 'OPTIMIZABLE';
  }

  if (isStandardBin) return 'ALIGNED';
  return isGoldenBin ? 'CONFLICT' : 'OPTIMIZABLE';
}

function isWarehouseItemArchived(item: IWarehouseItem): boolean {
  const rec = item as Record<string, unknown>;
  const statusUpper = String(rec.statut || rec.status || rec.etat || '')
    .trim()
    .toUpperCase();
  return (
    rec.is_active === false ||
    rec.actif === false ||
    rec.archived === true ||
    statusUpper === 'ARCHIVE' ||
    statusUpper === 'ARCHIVEE' ||
    statusUpper === 'ARCHIVED'
  );
}

function isWarehouseItemInStandbyStorage(item: IWarehouseItem): boolean {
  if (isWarehouseItemArchived(item)) return false;
  const rec = item as Record<string, unknown>;
  const ratt = String(rec.rattachement_type || '').trim().toUpperCase();
  const statusLower = String(rec.status || rec.statut || rec.etat || '')
    .trim()
    .toLowerCase();

  if (statusLower.includes('stock') || statusLower.includes('dispo') || statusLower.includes('réserv') || statusLower.includes('reserv') || statusLower.includes('retourn')) {
    return true;
  }
  if (ratt === 'MACHINE' || statusLower.includes('service') || statusLower.includes('monté') || statusLower.includes('monte')) {
    return false;
  }
  return ratt === 'ENTREPOT' || ratt === 'ZONE' || !rec.id_machine_registered;
}

function resolveRotatingAssetCategory(
  item: IWarehouseItem,
  familyMap: ReadonlyMap<string, string>,
  templateMap: ReadonlyMap<string, string>
): StandbyRotatingAsset['assetCategory'] | null {
  if (!isWarehouseComponent(item)) return null;

  const famLabel = familyMap.get(normalizeSkuCode(item.id_family)) || '';
  const tplLabel = templateMap.get(normalizeSkuCode(item.id_templates || item.id_template)) || '';
  const corpus = `${item.id_warehouse_item || ''} ${item.designation || ''} ${item.libelle || ''} ${famLabel} ${tplLabel}`.toLowerCase();

  if (/(reduct|réduct|gearbox|motoreduct|motoréduct|multiplicateur|\bred[-_])/.test(corpus)) {
    return 'GEARBOX';
  }
  if (/(pompe|pump|centrifug|surpresseur|\bpmp[-_])/.test(corpus)) {
    return 'CENTRIFUGAL_PUMP';
  }
  if (/(moteur|motor|asynchron|bobin|triphas|\bmot[-_])/.test(corpus)) {
    return 'ELECTRIC_MOTOR';
  }
  return null;
}

function createEmptyMatrixCounts(): MatrixCountMap {
  return {
    AX: 0,
    AY: 0,
    AZ: 0,
    BX: 0,
    BY: 0,
    BZ: 0,
    CX: 0,
    CY: 0,
    CZ: 0,
  };
}

export class SmartWarehouseAdapter {
  public static buildSmartSlottingPlan(params: {
    readonly stockItems?: readonly IStockItem[];
    readonly warehouseItems?: readonly IWarehouseItem[];
    readonly mouvements?: readonly IMouvement[];
    readonly nowEpochMs?: number;
  }): SmartSlottingSummary {
    const stockItems = params.stockItems || [];
    const warehouseItems = params.warehouseItems || [];
    const mouvements = params.mouvements || [];
    const nowEpochMs = params.nowEpochMs ?? Date.now();

    const monthlyBySku = buildMonthlyIssuesBySku(mouvements, nowEpochMs);
    const seenSkus = new Set<string>();
    const profiles: SkuSlottingProfile[] = [];
    const metaBySku = new Map<
      string,
      {
        readonly source: 'RAW_STOCK' | 'WAREHOUSE_PART';
        readonly entityId: string;
        readonly designation: string;
        readonly unitCostMad: number;
        readonly weightKg: number;
        readonly weightSource: 'EXPLICIT' | 'DEFAULT';
        readonly currentEmplacement: string;
        readonly currentStock: number;
        readonly alertThreshold: number;
      }
    >();

    for (const stock of stockItems) {
      const skuKey = normalizeSkuCode(stock.ref || (stock as Record<string, unknown>).Ref);
      if (!skuKey || seenSkus.has(skuKey)) continue;
      seenSkus.add(skuKey);

      const rec = stock as Record<string, unknown>;
      const unitCostMad = Math.max(
        0,
        Number(stock.prixUnitaire ?? stock.prix_unitaire ?? stock.prix ?? 0) || 0
      );
      const { weightKg, weightSource } = resolveItemWeightKg(rec);
      const currentEmplacement = String(stock.emplacement || '').trim();
      const currentStock = Math.max(
        0,
        Number(stock.stockActuel ?? stock.stockInitial ?? 0) || 0
      );
      const alertThreshold = Math.max(0, Number(stock.seuil ?? 0) || 0);

      profiles.push({
        skuId: Units.skuId(skuKey),
        unitCostMad: Units.mad(unitCostMad),
        weightKg,
        monthlyIssuesLast12Months: monthlyBySku.get(skuKey) || new Array<number>(12).fill(0),
      });

      metaBySku.set(skuKey, {
        source: 'RAW_STOCK',
        entityId: String(stock.id ?? skuKey),
        designation: String(stock.designation || skuKey),
        unitCostMad,
        weightKg,
        weightSource,
        currentEmplacement,
        currentStock,
        alertThreshold,
      });
    }

    for (const wh of warehouseItems) {
      if (!isWarehousePart(wh) || isWarehouseItemArchived(wh)) continue;
      const skuKey = normalizeSkuCode(wh.id_warehouse_item || wh.ref || wh.code);
      if (!skuKey || seenSkus.has(skuKey)) continue;
      seenSkus.add(skuKey);

      const rec = wh as Record<string, unknown>;
      const unitCostMad = Math.max(
        0,
        Number(rec.prix_remplacement ?? rec.prixUnitaire ?? rec.prix ?? 0) || 0
      );
      const { weightKg, weightSource } = resolveItemWeightKg(rec);
      const currentEmplacement = String(wh.emplacement || '').trim();
      const currentStock = Math.max(
        0,
        Number(rec.stockActuel ?? wh.stock_actuel ?? wh.stockInitial ?? wh.quantite ?? 0) || 0
      );
      const alertThreshold = Math.max(0, Number(wh.seuil ?? wh.seuil_min ?? 0) || 0);

      profiles.push({
        skuId: Units.skuId(skuKey),
        unitCostMad: Units.mad(unitCostMad),
        weightKg,
        monthlyIssuesLast12Months: monthlyBySku.get(skuKey) || new Array<number>(12).fill(0),
      });

      metaBySku.set(skuKey, {
        source: 'WAREHOUSE_PART',
        entityId: String(wh.id_warehouse_item || wh.id || skuKey),
        designation: String(wh.designation || wh.libelle || skuKey),
        unitCostMad,
        weightKg,
        weightSource,
        currentEmplacement,
        currentStock,
        alertThreshold,
      });
    }

    const recommendations = WarehouseSlottingEngine.optimizeSlotting(profiles);
    const matrixCounts = createEmptyMatrixCounts();
    const zoneCounts: Record<ErgonomicShelfZone, number> = {
      GOLDEN_WAIST_NEAR_DOOR: 0,
      FLOOR_HEAVY_PALLET: 0,
      MIDDLE_AISLE_STANDARD: 0,
      UPPER_OR_DEEP_ARCHIVE: 0,
    };

    let total12mPicks = 0;
    let goldenZonePicks = 0;
    let heavyItemsCount = 0;
    let heavyErgonomicAlertsCount = 0;
    let conflictOrUnassignedCount = 0;
    let optimizableCount = 0;

    const rows: SmartSlottingRow[] = recommendations.map((rec) => {
      const meta = metaBySku.get(rec.skuId)!;
      matrixCounts[rec.matrixCode] += 1;
      zoneCounts[rec.recommendedZone] += 1;
      total12mPicks += rec.totalPickFrequency;

      if (rec.recommendedZone === 'GOLDEN_WAIST_NEAR_DOOR') {
        goldenZonePicks += rec.totalPickFrequency;
      }
      const alignmentStatus = evaluateAlignmentStatus(
        meta.currentEmplacement,
        rec.recommendedZone
      );
      if (alignmentStatus === 'CONFLICT' || alignmentStatus === 'UNASSIGNED') {
        conflictOrUnassignedCount += 1;
      } else if (alignmentStatus === 'OPTIMIZABLE') {
        optimizableCount += 1;
      }
      if (meta.weightKg >= WarehouseSlottingEngine.HEAVY_THRESHOLD_KG) {
        heavyItemsCount += 1;
        if (alignmentStatus !== 'ALIGNED') {
          heavyErgonomicAlertsCount += 1;
        }
      }

      return {
        ...rec,
        source: meta.source,
        entityId: meta.entityId,
        designation: meta.designation,
        unitCostMad: meta.unitCostMad,
        weightKg: meta.weightKg,
        weightSource: meta.weightSource,
        currentEmplacement: meta.currentEmplacement,
        suggestedBinCode: RECOMMENDED_BIN_BY_ZONE[rec.recommendedZone],
        alignmentStatus,
        currentStock: meta.currentStock,
        alertThreshold: meta.alertThreshold,
      };
    });

    const goldenZonePickSharePct =
      total12mPicks > 0 ? Math.round((goldenZonePicks / total12mPicks) * 100) : 0;

    return {
      rows,
      matrixCounts,
      zoneCounts,
      totalSkus: rows.length,
      total12mPicks,
      goldenZonePickSharePct,
      heavyItemsCount,
      heavyErgonomicAlertsCount,
      conflictOrUnassignedCount,
      optimizableCount,
      nonAlignedCount: conflictOrUnassignedCount + optimizableCount,
    };
  }

  public static auditStandbyRotatingAssetsCatalog(params: {
    readonly warehouseItems?: readonly IWarehouseItem[];
    readonly compFamilies?: readonly (ICompFamily & Partial<IMachineFamily>)[];
    readonly compTemplates?: readonly (ICompTemplate & Partial<IMachineTemplate>)[];
    readonly nowEpochMs?: number;
  }): StandbyPreservationSummary {
    const warehouseItems = params.warehouseItems || [];
    const nowEpochMs = params.nowEpochMs ?? Date.now();

    const familyMap = new Map<string, string>();
    for (const fam of params.compFamilies || []) {
      const id = normalizeSkuCode(fam.id_family || fam.id);
      if (id) familyMap.set(id, String(fam.libelle || fam.nom || fam.name || ''));
    }

    const templateMap = new Map<string, string>();
    for (const tpl of params.compTemplates || []) {
      const id = normalizeSkuCode(tpl.id_templates || tpl.id_template || tpl.id);
      if (id) templateMap.set(id, String(tpl.libelle || tpl.nom || ''));
    }

    const standbyAssets: StandbyRotatingAsset[] = [];
    const rowContextById = new Map<
      string,
      {
        readonly emplacement: string;
        readonly lastShaftRotationAt: string | null;
        readonly lastInsulationMeggerAt: string | null;
        readonly lastMeggerMohm: number | null;
        readonly hasRotationBaseline: boolean;
        readonly hasMeggerBaseline: boolean;
      }
    >();

    for (const item of warehouseItems) {
      if (!isWarehouseItemInStandbyStorage(item)) continue;
      const category = resolveRotatingAssetCategory(item, familyMap, templateMap);
      if (!category) continue;

      const rec = item as Record<string, unknown>;
      const whId = String(item.id_warehouse_item || item.id || '').trim();
      if (!whId) continue;

      const explicitRotMs =
        parseEpochMs(rec.last_shaft_rotation_at) ??
        parseEpochMs(rec.lastShaftRotationEpochMs) ??
        parseEpochMs(rec.date_derniere_rotation);
      const fallbackRotMs =
        explicitRotMs ??
        parseEpochMs(rec.updated_at) ??
        parseEpochMs(rec.date_installation) ??
        parseEpochMs(rec.created_at);

      const explicitMeggerMs =
        parseEpochMs(rec.last_megger_test_at) ??
        parseEpochMs(rec.lastInsulationMeggerEpochMs) ??
        parseEpochMs(rec.date_dernier_megger);
      const fallbackMeggerMs = explicitMeggerMs ?? fallbackRotMs;

      const rotInterval =
        parseFinitePositive(rec.rotation_interval_days) ?? DEFAULT_ROTATION_INTERVAL_DAYS;
      const meggerInterval =
        parseFinitePositive(rec.megger_interval_days) ?? DEFAULT_MEGGER_INTERVAL_DAYS;

      standbyAssets.push({
        warehouseItemId: whId,
        designation: String(item.designation || item.libelle || whId),
        assetCategory: category,
        lastShaftRotationEpochMs: fallbackRotMs ?? 0,
        lastInsulationMeggerEpochMs: fallbackMeggerMs ?? 0,
        rotationIntervalDays: rotInterval,
        meggerIntervalDays: meggerInterval,
      });

      const rawMohm = parseFinitePositive(rec.last_megger_mohm);
      rowContextById.set(whId, {
        emplacement: String(item.emplacement || 'Magasin').trim(),
        lastShaftRotationAt:
          fallbackRotMs !== null ? new Date(fallbackRotMs).toISOString() : null,
        lastInsulationMeggerAt:
          fallbackMeggerMs !== null ? new Date(fallbackMeggerMs).toISOString() : null,
        lastMeggerMohm: rawMohm,
        hasRotationBaseline: fallbackRotMs !== null,
        hasMeggerBaseline: fallbackMeggerMs !== null,
      });
    }

    const directives = StandbyPreservationEngine.auditStandbyRotatingAssets(
      standbyAssets,
      nowEpochMs
    );
    const directiveById = new Map<string, PreservationDirective>();
    for (const dir of directives) {
      directiveById.set(dir.warehouseItemId, dir);
    }

    let overdueRotationCount = 0;
    let overdueMeggerCount = 0;
    let compliantCount = 0;

    const assets: StandbyAssetPreservationRow[] = standbyAssets.map((asset) => {
      const ctx = rowContextById.get(asset.warehouseItemId)!;
      const directive = directiveById.get(asset.warehouseItemId) ?? null;
      const isCompliant = directive === null;

      if (isCompliant) {
        compliantCount += 1;
      } else {
        if (directive.requiresShaftTurn125Deg) overdueRotationCount += 1;
        if (directive.requiresMeggerTest) overdueMeggerCount += 1;
      }

      return {
        warehouseItemId: asset.warehouseItemId,
        designation: asset.designation,
        emplacement: ctx.emplacement,
        assetCategory: asset.assetCategory,
        lastShaftRotationAt: ctx.lastShaftRotationAt,
        lastInsulationMeggerAt: ctx.lastInsulationMeggerAt,
        lastMeggerMohm: ctx.lastMeggerMohm,
        hasRotationBaseline: ctx.hasRotationBaseline,
        hasMeggerBaseline: ctx.hasMeggerBaseline,
        rotationIntervalDays: asset.rotationIntervalDays,
        meggerIntervalDays: asset.meggerIntervalDays,
        directive,
        isCompliant,
      };
    });

    assets.sort((a, b) => {
      if (a.isCompliant !== b.isCompliant) return a.isCompliant ? 1 : -1;
      const ovA = (a.directive?.overdueRotationDays ?? 0) + (a.directive?.overdueMeggerDays ?? 0);
      const ovB = (b.directive?.overdueRotationDays ?? 0) + (b.directive?.overdueMeggerDays ?? 0);
      return ovB - ovA;
    });

    return {
      assets,
      directivesCount: directives.length,
      overdueRotationCount,
      overdueMeggerCount,
      compliantCount,
    };
  }

  public static extractFefoTrackedCatalog(params: {
    readonly stockItems?: readonly IStockItem[];
    readonly mouvements?: readonly IMouvement[];
    readonly nowEpochMs?: number;
  }): readonly FefoTrackedSkuSummary[] {
    const stockItems = params.stockItems || [];
    const mouvements = params.mouvements || [];
    const nowEpochMs = params.nowEpochMs ?? Date.now();
    const refDateStr = new Date(nowEpochMs).toISOString().slice(0, 10);

    const normalizedMovements: IMouvement[] = mouvements.map((m) => {
      const lower = String(m.type ?? '').trim().toLowerCase();
      if (lower === 'entrée fournisseur' || lower === 'entree fournisseur') {
        return { ...m, type: 'Entrée Externe' };
      }
      return m;
    });

    const summaries: FefoTrackedSkuSummary[] = [];

    for (const item of stockItems) {
      const skuCode = normalizeSkuCode(item.ref || (item as Record<string, unknown>).Ref);
      if (!skuCode) continue;

      const { lots } = buildItemLotsAndBins(item, normalizedMovements, refDateStr);
      const batchesWithExpiry: ShelfLifeBatch[] = [];
      const skuId = Units.skuId(skuCode);

      for (const lot of lots) {
        if (!lot.expiryDate || lot.remainingQty <= 0) continue;
        const expiryMs = parseEpochMs(lot.expiryDate);
        if (expiryMs === null) continue;
        batchesWithExpiry.push({
          batchId: lot.lotNumber,
          skuId,
          availableQty: lot.remainingQty,
          expiryEpochMs: expiryMs,
        });
      }

      if (batchesWithExpiry.length === 0) continue;

      const probeQty = Math.max(1, batchesWithExpiry.reduce((s, b) => s + b.availableQty, 0));
      const probe = StandbyPreservationEngine.allocateFefoBatches(
        skuId,
        probeQty,
        batchesWithExpiry,
        nowEpochMs
      );

      const earliestValid = probe.allocations[0]?.expiryEpochMs ?? null;
      const daysUntilNext =
        earliestValid !== null
          ? Math.ceil((earliestValid - nowEpochMs) / MS_PER_DAY)
          : null;

      summaries.push({
        skuCode,
        skuId,
        designation: String(item.designation || skuCode),
        currentStock: Math.max(0, Number(item.stockActuel ?? item.stockInitial ?? 0) || 0),
        batches: batchesWithExpiry,
        validBatchCount: batchesWithExpiry.length - probe.quarantinedExpiredBatchIds.length,
        expiredBatchCount: probe.quarantinedExpiredBatchIds.length,
        expiredBatchIds: probe.quarantinedExpiredBatchIds,
        nextExpiryEpochMs: earliestValid,
        daysUntilNextExpiry: daysUntilNext,
      });
    }

    summaries.sort((a, b) => {
      if (a.expiredBatchCount !== b.expiredBatchCount) {
        return b.expiredBatchCount - a.expiredBatchCount;
      }
      const nextA = a.nextExpiryEpochMs ?? Number.POSITIVE_INFINITY;
      const nextB = b.nextExpiryEpochMs ?? Number.POSITIVE_INFINITY;
      return nextA - nextB;
    });

    return summaries;
  }

  public static evaluateFefoAllocation(params: {
    readonly summary: FefoTrackedSkuSummary;
    readonly requestedQty: number;
    readonly nowEpochMs?: number;
  }): FefoAllocationResult | null {
    const qty = Number(params.requestedQty);
    if (!Number.isFinite(qty) || qty <= 0) return null;
    const nowEpochMs = params.nowEpochMs ?? Date.now();

    return StandbyPreservationEngine.allocateFefoBatches(
      params.summary.skuId,
      qty,
      params.summary.batches,
      nowEpochMs
    );
  }

  public static buildPreservationPatch(params: {
    readonly existingItem: IWarehouseItem;
    readonly actionType: 'SHAFT_ROTATION_450' | 'MEGGER_INSULATION_TEST';
    readonly meggerMohm?: number;
    readonly nowEpochMs?: number;
  }): IWarehouseItem {
    const nowIso = new Date(params.nowEpochMs ?? Date.now()).toISOString();
    const rec = params.existingItem as Record<string, unknown>;

    if (params.actionType === 'SHAFT_ROTATION_450') {
      return {
        ...params.existingItem,
        last_shaft_rotation_at: nowIso,
        last_shaft_rotation_turns: 1.25,
        updated_at: nowIso,
      };
    }

    const validMohm = parseFinitePositive(params.meggerMohm);
    return {
      ...params.existingItem,
      last_megger_test_at: nowIso,
      ...(validMohm !== null ? { last_megger_mohm: validMohm } : {}),
      ...(rec.last_shaft_rotation_at ? {} : { last_shaft_rotation_at: rec.last_shaft_rotation_at }),
      updated_at: nowIso,
    };
  }
}
