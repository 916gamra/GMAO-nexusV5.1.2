export interface WorkOrderAnalyticsRow {
  readonly machineNumericIdx: number;   // فهرس الآلة في القاموس (0..65535)
  readonly closedTimestampSec: number;  // وقت الإغلاق بالثواني (Unix Seconds)
  readonly downtimeMinutes: number;
  readonly totalCostMad: number;
  readonly statusFlag: number;          // 1 = CLOTURE_CORRECTIVE, 2 = CLOTURE_PREVENTIVE
}

export interface ColumnarAggregationSummary {
  readonly matchedCount: number;
  readonly totalDowntimeMinutes: number;
  readonly totalCostMad: number;
  readonly meanDowntimeMttrMinutes: number;
}

export class ColumnarTelemetryStore {
  private machineIdxCol: Uint16Array;
  private closedSecCol: Uint32Array;
  private downtimeMinCol: Float32Array;
  private costMadCol: Float64Array;
  private statusFlagCol: Uint8Array;
  private count = 0;

  public constructor(initialCapacity = 4096) {
    const cap = Math.max(16, initialCapacity);
    this.machineIdxCol = new Uint16Array(cap);
    this.closedSecCol = new Uint32Array(cap);
    this.downtimeMinCol = new Float32Array(cap);
    this.costMadCol = new Float64Array(cap);
    this.statusFlagCol = new Uint8Array(cap);
  }

  private ensureCapacity(): void {
    if (this.count < this.machineIdxCol.length) return;
    const nextCap = this.machineIdxCol.length * 2;

    const nextMac = new Uint16Array(nextCap);
    nextMac.set(this.machineIdxCol);
    this.machineIdxCol = nextMac;

    const nextSec = new Uint32Array(nextCap);
    nextSec.set(this.closedSecCol);
    this.closedSecCol = nextSec;

    const nextDown = new Float32Array(nextCap);
    nextDown.set(this.downtimeMinCol);
    this.downtimeMinCol = nextDown;

    const nextCost = new Float64Array(nextCap);
    nextCost.set(this.costMadCol);
    this.costMadCol = nextCost;

    const nextFlag = new Uint8Array(nextCap);
    nextFlag.set(this.statusFlagCol);
    this.statusFlagCol = nextFlag;
  }

  public append(row: WorkOrderAnalyticsRow): void {
    this.ensureCapacity();
    const i = this.count++;
    this.machineIdxCol[i] = row.machineNumericIdx;
    this.closedSecCol[i] = row.closedTimestampSec >>> 0;
    this.downtimeMinCol[i] = row.downtimeMinutes;
    this.costMadCol[i] = row.totalCostMad;
    this.statusFlagCol[i] = row.statusFlag;
  }

  public get length(): number {
    return this.count;
  }

  /**
   * مسح خطي متجهي صديق للذاكرة المخبئية للمعالج (L1/L2 CPU Cache-Line Scan)
   * يحسب إجمالي التوقف والتكلفة و MTTR لنطاق زمني وآلة محددة بدون تخصيص كائن واحد في الذاكرة!
   */
  public aggregateRange(filter: {
    readonly fromSec: number;
    readonly toSec: number;
    readonly machineNumericIdx?: number; // اختياري: إن تُرك فارغاً يجمع المصنع بالكامل
    readonly statusFlag?: number;
  }): ColumnarAggregationSummary {
    const { fromSec, toSec, machineNumericIdx, statusFlag } = filter;
    const filterByMac = machineNumericIdx !== undefined;
    const filterByFlag = statusFlag !== undefined;

    const macArr = this.machineIdxCol;
    const secArr = this.closedSecCol;
    const downArr = this.downtimeMinCol;
    const costArr = this.costMadCol;
    const flagArr = this.statusFlagCol;
    const n = this.count;

    let matchedCount = 0;
    let sumDowntime = 0;
    let sumCost = 0;

    for (let i = 0; i < n; i++) {
      const ts = secArr[i] ?? 0;
      if (ts < fromSec || ts > toSec) continue;
      if (filterByMac && macArr[i] !== machineNumericIdx) continue;
      if (filterByFlag && flagArr[i] !== statusFlag) continue;

      matchedCount++;
      sumDowntime += downArr[i] ?? 0;
      sumCost += costArr[i] ?? 0;
    }

    return {
      matchedCount,
      totalDowntimeMinutes: Number(sumDowntime.toFixed(2)),
      totalCostMad: Number(sumCost.toFixed(2)),
      meanDowntimeMttrMinutes:
        matchedCount > 0 ? Number((sumDowntime / matchedCount).toFixed(2)) : 0,
    };
  }
}
