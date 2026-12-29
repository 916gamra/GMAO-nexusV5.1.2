/**
 * @module PhysicalUnits
 * @description
 * Zero-cost phantom branded types enforcing entity ID isolation and dimensional
 * analysis at compile time across domain, reliability, and financial engines.
 */

declare const UNIT_BRAND: unique symbol;

export type Branded<TValue, TTag extends string> = TValue & {
  readonly [UNIT_BRAND]: TTag;
};

// Entity ID isolation
export type MachineId = Branded<string, 'MachineId'>;
export type SkuId = Branded<string, 'SkuId'>;
export type WorkOrderId = Branded<string, 'WorkOrderId'>;
export type VendorId = Branded<string, 'VendorId'>;

// Dimensional physical, temporal, and monetary units
export type Hours = Branded<number, 'Hours'>;
export type Minutes = Branded<number, 'Minutes'>;
export type MoneyMAD = Branded<number, 'MoneyMAD'>;
export type RatePerHour = Branded<number, 'RatePerHour'>;
export type Probability = Branded<number, 'Probability_0_1'>;

export const Units = {
  machineId(id: string): MachineId {
    if (!id.trim()) throw new Error('EMPTY_MACHINE_ID');
    return id as MachineId;
  },
  skuId(id: string): SkuId {
    if (!id.trim()) throw new Error('EMPTY_SKU_ID');
    return id as SkuId;
  },
  workOrderId(id: string): WorkOrderId {
    if (!id.trim()) throw new Error('EMPTY_WORK_ORDER_ID');
    return id as WorkOrderId;
  },
  vendorId(id: string): VendorId {
    if (!id.trim()) throw new Error('EMPTY_VENDOR_ID');
    return id as VendorId;
  },

  hours(val: number): Hours {
    if (!Number.isFinite(val) || val < 0) {
      throw new Error(`INVALID_HOURS: ${val}`);
    }
    return val as Hours;
  },
  minutes(val: number): Minutes {
    if (!Number.isFinite(val) || val < 0) {
      throw new Error(`INVALID_MINUTES: ${val}`);
    }
    return val as Minutes;
  },
  mad(val: number): MoneyMAD {
    if (!Number.isFinite(val)) {
      throw new TypeError(`INVALID_MAD_AMOUNT: ${val}`);
    }
    return val as MoneyMAD;
  },
  ratePerHour(events: number, span: Hours): RatePerHour {
    if (!Number.isFinite(events) || !Number.isFinite(span) || span <= 0 || events < 0) {
      throw new Error('INVALID_RATE_PARAMETERS');
    }
    return (events / span) as RatePerHour;
  },
  probability(p: number): Probability {
    if (!Number.isFinite(p) || p < 0 || p > 1) {
      throw new Error(`OUT_OF_RANGE_PROBABILITY: ${p}`);
    }
    return p as Probability;
  },

  // Type-safe dimensional conversions and algebra
  minutesToHours(m: Minutes): Hours {
    return (m / 60) as Hours;
  },
  hoursToMinutes(h: Hours): Minutes {
    return (h * 60) as Minutes;
  },
  addHours(a: Hours, b: Hours): Hours {
    return (a + b) as Hours;
  },
  addMinutes(a: Minutes, b: Minutes): Minutes {
    return (a + b) as Minutes;
  },
  addMoney(a: MoneyMAD, b: MoneyMAD): MoneyMAD {
    return (a + b) as MoneyMAD;
  },
  scaleMoney(amount: MoneyMAD, factor: number): MoneyMAD {
    if (!Number.isFinite(factor)) {
      throw new TypeError('INVALID_SCALE_FACTOR');
    }
    return (amount * factor) as MoneyMAD;
  },
  costForDuration(ratePerHour: MoneyMAD, duration: Hours): MoneyMAD {
    return (ratePerHour * duration) as MoneyMAD;
  },
} as const;
