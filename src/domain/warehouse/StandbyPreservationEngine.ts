import { type SkuId } from '../../core/types/PhysicalUnits';

export interface ShelfLifeBatch {
  readonly batchId: string;
  readonly skuId: SkuId;
  readonly availableQty: number;
  readonly expiryEpochMs: number;
}

export interface BatchAllocationItem {
  readonly batchId: string;
  readonly allocatedQty: number;
  readonly expiryEpochMs: number;
}

export interface FefoAllocationResult {
  readonly skuId: SkuId;
  readonly requestedQty: number;
  readonly fulfilled: boolean;
  readonly shortageQty: number;
  readonly allocations: readonly BatchAllocationItem[];
  readonly quarantinedExpiredBatchIds: readonly string[];
}

export interface StandbyRotatingAsset {
  readonly warehouseItemId: string;
  readonly designation: string;
  readonly assetCategory: 'ELECTRIC_MOTOR' | 'CENTRIFUGAL_PUMP' | 'GEARBOX';
  readonly lastShaftRotationEpochMs: number;
  readonly lastInsulationMeggerEpochMs: number;
  readonly rotationIntervalDays: number; // المعيار الصناعي: 30 أو 90 يوماً
  readonly meggerIntervalDays: number;   // فحص عزل الملفات: 180 يوماً
}

export interface PreservationDirective {
  readonly warehouseItemId: string;
  readonly designation: string;
  readonly overdueRotationDays: number;
  readonly overdueMeggerDays: number;
  readonly requiresShaftTurn125Deg: boolean; // 1.25 دورة (450 درجة) لتغيير موضع كريات الرولمان
  readonly requiresMeggerTest: boolean;
}

export class StandbyPreservationEngine {
  private static readonly MS_PER_DAY = 86_400_000;

  /** تخصيص الدفعات الصالحة فقط وفق قاعدة FEFO وعزل المنتهية الصلاحية */
  public static allocateFefoBatches(
    skuId: SkuId,
    requestedQty: number,
    batches: readonly ShelfLifeBatch[],
    nowEpochMs: number
  ): FefoAllocationResult {
    if (requestedQty <= 0) {
      throw new Error('INVALID_FEFO_REQUEST_QTY');
    }

    const quarantinedExpiredBatchIds: string[] = [];
    const validBatches: ShelfLifeBatch[] = [];

    for (const b of batches) {
      if (b.skuId !== skuId || b.availableQty <= 0) continue;
      if (b.expiryEpochMs <= nowEpochMs) {
        quarantinedExpiredBatchIds.push(b.batchId);
      } else {
        validBatches.push(b);
      }
    }

    // ترتيب تصاعدي حسب تاريخ الانتهاء الأقرب
    validBatches.sort((a, b) => a.expiryEpochMs - b.expiryEpochMs);

    const allocations: BatchAllocationItem[] = [];
    let remaining = requestedQty;

    for (const vb of validBatches) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, vb.availableQty);
      allocations.push({
        batchId: vb.batchId,
        allocatedQty: take,
        expiryEpochMs: vb.expiryEpochMs,
      });
      remaining = Number((remaining - take).toFixed(6));
    }

    return {
      skuId,
      requestedQty,
      fulfilled: remaining <= 1e-9,
      shortageQty: Math.max(0, remaining),
      allocations,
      quarantinedExpiredBatchIds,
    };
  }

  /** تدقيق الأعضاء الدوارة الاحتياطية في المستودع (Entrepôt) لمنع تلف الرولمان أثناء التخزين */
  public static auditStandbyRotatingAssets(
    assets: readonly StandbyRotatingAsset[],
    nowEpochMs: number
  ): readonly PreservationDirective[] {
    const directives: PreservationDirective[] = [];

    for (const asset of assets) {
      const daysSinceRotation = (nowEpochMs - asset.lastShaftRotationEpochMs) / this.MS_PER_DAY;
      const daysSinceMegger = (nowEpochMs - asset.lastInsulationMeggerEpochMs) / this.MS_PER_DAY;

      const overdueRot = Math.max(0, daysSinceRotation - asset.rotationIntervalDays);
      const overdueMeg =
        asset.assetCategory === 'ELECTRIC_MOTOR'
          ? Math.max(0, daysSinceMegger - asset.meggerIntervalDays)
          : 0;

      const needsTurn = daysSinceRotation >= asset.rotationIntervalDays;
      const needsMegger =
        asset.assetCategory === 'ELECTRIC_MOTOR' && daysSinceMegger >= asset.meggerIntervalDays;

      if (needsTurn || needsMegger) {
        directives.push({
          warehouseItemId: asset.warehouseItemId,
          designation: asset.designation,
          overdueRotationDays: Number(overdueRot.toFixed(1)),
          overdueMeggerDays: Number(overdueMeg.toFixed(1)),
          requiresShaftTurn125Deg: needsTurn,
          requiresMeggerTest: needsMegger,
        });
      }
    }

    return directives.sort((a, b) => b.overdueRotationDays - a.overdueRotationDays);
  }
}
