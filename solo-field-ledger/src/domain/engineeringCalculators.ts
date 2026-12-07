/**
 * Pure Industrial Engineering Calculators (Zero DOM, Explicit SI Units, Dimensional Safety).
 * Extensible architecture designed for field maintenance technicians (Electrical, 3-Phase Motors,
 * Hydraulics, Mechanical Transmissions, and Unit Conversions).
 */

export type CalculatorCardId =
  | 'ohm'
  | 'motor3ph'
  | 'hydraulics'
  | 'transmission'
  | 'converter';

export interface OhmSolverInput {
  P?: number | null; // Power (W)
  U?: number | null; // Voltage (V)
  I?: number | null; // Current (A)
  R?: number | null; // Resistance (Ω)
  voltageV?: number | null;
  currentA?: number | null;
  resistanceOhm?: number | null;
  powerW?: number | null;
}

export interface OhmSolverValue {
  P: number;
  U: number;
  I: number;
  R: number;
  voltageV: number;
  currentA: number;
  resistanceOhm: number;
  powerW: number;
  powerKw: number;
  formulaUsed: string;
  formulasUsed: string[];
}

export type OhmSolverResult =
  | ({
      ok: true;
      result: OhmSolverValue;
    } & OhmSolverValue)
  | { ok: false; error: string };

function isPositiveFinite(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function roundTo(n: number, decimals = 3): number {
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}

/**
 * Solves Ohm's Law & DC / Resistive AC Power from ANY 2 strictly positive known quantities among U, I, R, P.
 */
export function solveOhmLaw(input: OhmSolverInput): OhmSolverResult {
  const rawU = input.U ?? input.voltageV;
  const rawI = input.I ?? input.currentA;
  const rawR = input.R ?? input.resistanceOhm;
  const rawP = input.P ?? input.powerW;

  const hasU = isPositiveFinite(rawU);
  const hasI = isPositiveFinite(rawI);
  const hasR = isPositiveFinite(rawR);
  const hasP = isPositiveFinite(rawP);

  const knownCount = [hasU, hasI, hasR, hasP].filter(Boolean).length;
  if (knownCount < 2) {
    return {
      ok: false,
      error: 'Saisissez au moins 2 grandeurs strictement positives parmi P, U, I ou R.',
    };
  }

  let U = hasU ? rawU! : 0;
  let I = hasI ? rawI! : 0;
  let R = hasR ? rawR! : 0;
  let P = hasP ? rawP! : 0;
  const formulas: string[] = [];

  if (hasU && hasI) {
    R = U / I;
    P = U * I;
    formulas.push('R = U / I', 'P = U × I');
  } else if (hasU && hasR) {
    I = U / R;
    P = (U * U) / R;
    formulas.push('I = U / R', 'P = U² / R');
  } else if (hasU && hasP) {
    I = P / U;
    R = (U * U) / P;
    formulas.push('I = P / U', 'R = U² / P');
  } else if (hasI && hasR) {
    U = R * I;
    P = R * I * I;
    formulas.push('U = R × I', 'P = R × I²');
  } else if (hasI && hasP) {
    U = P / I;
    R = P / (I * I);
    formulas.push('U = P / I', 'R = P / I²');
  } else if (hasR && hasP) {
    U = Math.sqrt(P * R);
    I = Math.sqrt(P / R);
    formulas.push('U = √(P × R)', 'I = √(P / R)');
  }

  const val: OhmSolverValue = {
    P: roundTo(P, 2),
    U: roundTo(U, 3),
    I: roundTo(I, 3),
    R: roundTo(R, 3),
    voltageV: roundTo(U, 3),
    currentA: roundTo(I, 3),
    resistanceOhm: roundTo(R, 3),
    powerW: roundTo(P, 2),
    powerKw: roundTo(P / 1000, 3),
    formulaUsed: formulas.join('  ·  '),
    formulasUsed: formulas,
  };

  return {
    ok: true,
    result: val,
    ...val,
  };
}

export interface ThreePhaseMotorInput {
  mode: 'KW_TO_A' | 'A_TO_KW' | 'POWER_TO_CURRENT' | 'CURRENT_TO_POWER';
  voltageV: number; // e.g., 400 V
  powerKw?: number; // Mechanical shaft power P_m (kW)
  currentA?: number; // Line current I (A)
  cosPhi?: number; // Power factor (0.5 .. 1.0), default 0.85
  powerFactorCosPhi?: number;
  efficiencyPercent: number; // η in % (20 .. 100), e.g., 90
}

export interface ThreePhaseMotorValue {
  currentA: number;
  lineCurrentA: number;
  powerKw: number;
  shaftPowerKw: number;
  electricalInputKw: number;
  apparentKva: number;
  apparentPowerKva: number;
  thermalRelayMinA: number;
  thermalRelayMaxA: number;
  thermalRelayRangeA: string;
  recommendedCableMm2: string;
  formulaUsed: string;
}

export type ThreePhaseMotorResult =
  | ({
      ok: true;
      result: ThreePhaseMotorValue;
    } & ThreePhaseMotorValue)
  | { ok: false; error: string };

function recommendCopperCableMm2(currentA: number): string {
  if (currentA <= 10) return '1.5 mm² Cu';
  if (currentA <= 16) return '2.5 mm² Cu';
  if (currentA <= 25) return '4 mm² Cu';
  if (currentA <= 32) return '6 mm² Cu';
  if (currentA <= 50) return '10 mm² Cu';
  if (currentA <= 68) return '16 mm² Cu';
  if (currentA <= 89) return '25 mm² Cu';
  if (currentA <= 110) return '35 mm² Cu';
  if (currentA <= 140) return '50 mm² Cu';
  return '≥ 70 mm² Cu (étude NF C 15-100)';
}

export function solveThreePhaseMotor(input: ThreePhaseMotorInput): ThreePhaseMotorResult {
  const U = input.voltageV;
  const cosPhi = input.cosPhi ?? input.powerFactorCosPhi ?? 0.85;
  const eta = input.efficiencyPercent > 1 ? input.efficiencyPercent / 100 : input.efficiencyPercent;

  if (!isPositiveFinite(U) || U < 100 || U > 15000) {
    return { ok: false, error: 'Tension composée U invalide (ex: 400 V ou 230 V).' };
  }
  if (!Number.isFinite(cosPhi) || cosPhi <= 0.2 || cosPhi > 1) {
    return { ok: false, error: 'Facteur de puissance cos(φ) doit être entre 0.20 et 1.00.' };
  }
  if (!Number.isFinite(eta) || eta <= 0.2 || eta > 1) {
    return { ok: false, error: 'Rendement η doit être entre 20% et 100%.' };
  }

  const sqrt3 = Math.sqrt(3);

  if (input.mode === 'KW_TO_A' || input.mode === 'POWER_TO_CURRENT') {
    if (!isPositiveFinite(input.powerKw)) {
      return { ok: false, error: 'Saisissez une puissance utile (kW) > 0.' };
    }
    const mechKw = input.powerKw;
    const elecKw = mechKw / eta;
    const currentA = (elecKw * 1000) / (sqrt3 * U * cosPhi);
    const apparentKva = (sqrt3 * U * currentA) / 1000;
    const minRelay = roundTo(currentA * 0.95, 1);
    const maxRelay = roundTo(currentA * 1.05, 1);
    const val: ThreePhaseMotorValue = {
      currentA: roundTo(currentA, 2),
      lineCurrentA: roundTo(currentA, 2),
      powerKw: roundTo(mechKw, 2),
      shaftPowerKw: roundTo(mechKw, 2),
      electricalInputKw: roundTo(elecKw, 2),
      apparentKva: roundTo(apparentKva, 2),
      apparentPowerKva: roundTo(apparentKva, 2),
      thermalRelayMinA: minRelay,
      thermalRelayMaxA: maxRelay,
      thermalRelayRangeA: `${minRelay} – ${maxRelay} A`,
      recommendedCableMm2: recommendCopperCableMm2(currentA),
      formulaUsed: 'I = (P_kW × 1000) / (√3 × U × cos φ × η)',
    };
    return {
      ok: true,
      result: val,
      ...val,
    };
  }

  if (!isPositiveFinite(input.currentA)) {
    return { ok: false, error: 'Saisissez un courant de ligne mesuré (A) > 0.' };
  }
  const currentA = input.currentA;
  const apparentKva = (sqrt3 * U * currentA) / 1000;
  const elecKw = apparentKva * cosPhi;
  const mechKw = elecKw * eta;
  const minRelay = roundTo(currentA * 0.95, 1);
  const maxRelay = roundTo(currentA * 1.05, 1);

  const val: ThreePhaseMotorValue = {
    currentA: roundTo(currentA, 2),
    lineCurrentA: roundTo(currentA, 2),
    powerKw: roundTo(mechKw, 2),
    shaftPowerKw: roundTo(mechKw, 2),
    electricalInputKw: roundTo(elecKw, 2),
    apparentKva: roundTo(apparentKva, 2),
    apparentPowerKva: roundTo(apparentKva, 2),
    thermalRelayMinA: minRelay,
    thermalRelayMaxA: maxRelay,
    thermalRelayRangeA: `${minRelay} – ${maxRelay} A`,
    recommendedCableMm2: recommendCopperCableMm2(currentA),
    formulaUsed: 'P_m = (√3 × U × I × cos φ × η) / 1000',
  };

  return {
    ok: true,
    result: val,
    ...val,
  };
}

export interface HydraulicsInput {
  pressureBar: number; // P (bar) -> 1 bar = 0.1 N/mm²
  boreDiameterMm: number; // D (mm)
  rodDiameterMm: number; // d (mm)
  flowRateLpm: number; // Q (L/min)
}

export interface HydraulicsValue {
  pistonAreaCm2: number;
  annularAreaCm2: number;
  pushForceKn: number;
  pushForceTonnes: number;
  pullForceKn: number;
  pullForceTonnes: number;
  hydraulicPowerKw: number;
  pistonSpeedMmPerSec: number;
  extendSpeedMmPerSec: number;
  retractSpeedMmPerSec: number;
}

export type HydraulicsResult =
  | ({
      ok: true;
      result: HydraulicsValue;
    } & HydraulicsValue)
  | { ok: false; error: string };

/**
 * Hydraulic Cylinder & Pump Power Solver (SI-verified):
 * Area A = π × D² / 4 (mm²); Force F (N) = P (bar) × 0.1 (N/mm²) × A (mm²)
 * Power P_hyd (kW) = (P_bar × Q_lpm) / 600
 * Extend Speed v (mm/s) = (Q_lpm × 1e6 / 60) / A_mm2
 */
export function solveHydraulics(input: HydraulicsInput): HydraulicsResult {
  if (!isPositiveFinite(input.pressureBar) || !isPositiveFinite(input.boreDiameterMm)) {
    return { ok: false, error: 'Pression (bar) et diamètre alésage D (mm) doivent être > 0.' };
  }
  const rodMm = Number.isFinite(input.rodDiameterMm) ? input.rodDiameterMm : 0;
  if (rodMm < 0 || rodMm >= input.boreDiameterMm) {
    return { ok: false, error: 'Le diamètre de tige d doit être inférieur à l’alésage D.' };
  }

  const areaMm2 = (Math.PI * input.boreDiameterMm * input.boreDiameterMm) / 4;
  const rodAreaMm2 = rodMm > 0 ? (Math.PI * rodMm * rodMm) / 4 : 0;
  const annularAreaMm2 = areaMm2 - rodAreaMm2;

  const pushForceN = input.pressureBar * 0.1 * areaMm2;
  const pullForceN = input.pressureBar * 0.1 * annularAreaMm2;

  const flowLpm = isPositiveFinite(input.flowRateLpm) ? input.flowRateLpm : 0;
  const hydraulicPowerKw = roundTo((input.pressureBar * flowLpm) / 600, 2);
  const flowMm3PerSec = (flowLpm * 1_000_000) / 60;
  const extendSpeedMmPerSec = roundTo(flowMm3PerSec / areaMm2, 1);
  const retractSpeedMmPerSec =
    annularAreaMm2 > 0 ? roundTo(flowMm3PerSec / annularAreaMm2, 1) : extendSpeedMmPerSec;

  const val: HydraulicsValue = {
    pistonAreaCm2: roundTo(areaMm2 / 100, 2),
    annularAreaCm2: roundTo(annularAreaMm2 / 100, 2),
    pushForceKn: roundTo(pushForceN / 1000, 2),
    pushForceTonnes: roundTo(pushForceN / 9806.65, 2),
    pullForceKn: roundTo(pullForceN / 1000, 2),
    pullForceTonnes: roundTo(pullForceN / 9806.65, 2),
    hydraulicPowerKw,
    pistonSpeedMmPerSec: extendSpeedMmPerSec,
    extendSpeedMmPerSec,
    retractSpeedMmPerSec,
  };

  return {
    ok: true,
    result: val,
    ...val,
  };
}

export interface TransmissionInput {
  driverRpm: number; // N1 (tr/min)
  driverDiameterMm: number; // D1 (mm) or teeth Z1
  drivenDiameterMm: number; // D2 (mm) or teeth Z2
  powerKw?: number; // Optional P (kW) for torque T = 9550 * P / N
  transmittedPowerKw?: number;
}

export interface TransmissionValue {
  ratio: number;
  drivenRpm: number;
  linearSpeedMps: number;
  beltLinearSpeedMps: number;
  driverTorqueNm: number;
  drivenTorqueNm: number;
}

export type TransmissionResult =
  | ({
      ok: true;
      result: TransmissionValue;
    } & TransmissionValue)
  | { ok: false; error: string };

export function solveTransmission(input: TransmissionInput): TransmissionResult {
  if (
    !isPositiveFinite(input.driverRpm) ||
    !isPositiveFinite(input.driverDiameterMm) ||
    !isPositiveFinite(input.drivenDiameterMm)
  ) {
    return { ok: false, error: 'N1, D1 et D2 doivent être strictement positifs.' };
  }

  const ratio = input.drivenDiameterMm / input.driverDiameterMm;
  const drivenRpm = input.driverRpm / ratio;
  const linearSpeedMps =
    (Math.PI * (input.driverDiameterMm / 1000) * input.driverRpm) / 60;

  const rawPower = input.powerKw ?? input.transmittedPowerKw;
  const pKw = isPositiveFinite(rawPower) ? rawPower : 0;
  const k = 9549.2966;
  const driverTorqueNm = pKw > 0 ? roundTo((k * pKw) / input.driverRpm, 2) : 0;
  const drivenTorqueNm = pKw > 0 ? roundTo((k * pKw) / drivenRpm, 2) : 0;

  const val: TransmissionValue = {
    ratio: roundTo(ratio, 3),
    drivenRpm: roundTo(drivenRpm, 1),
    linearSpeedMps: roundTo(linearSpeedMps, 2),
    beltLinearSpeedMps: roundTo(linearSpeedMps, 2),
    driverTorqueNm,
    drivenTorqueNm,
  };

  return {
    ok: true,
    result: val,
    ...val,
  };
}

export type UnitConversionKind =
  | 'BAR_TO_PSI'
  | 'PSI_TO_BAR'
  | 'BAR_TO_MPA'
  | 'KW_TO_CV'
  | 'CV_TO_KW'
  | 'KW_TO_HP'
  | 'HP_TO_KW'
  | 'NM_TO_KGFM'
  | 'C_TO_F'
  | 'F_TO_C';

export function convertIndustrialUnit(
  value: number,
  kind: UnitConversionKind
): { outputValue: number; outputUnit: string; formula: string } {
  if (!Number.isFinite(value)) {
    return { outputValue: 0, outputUnit: '', formula: '' };
  }
  switch (kind) {
    case 'BAR_TO_PSI':
      return { outputValue: roundTo(value * 14.50377, 2), outputUnit: 'PSI', formula: 'bar × 14.5038' };
    case 'PSI_TO_BAR':
      return { outputValue: roundTo(value / 14.50377, 3), outputUnit: 'bar', formula: 'PSI / 14.5038' };
    case 'BAR_TO_MPA':
      return { outputValue: roundTo(value * 0.1, 3), outputUnit: 'MPa', formula: 'bar × 0.1' };
    case 'KW_TO_CV':
    case 'KW_TO_HP':
      return { outputValue: roundTo(value * 1.35962, 2), outputUnit: 'CV', formula: 'kW × 1.3596' };
    case 'CV_TO_KW':
    case 'HP_TO_KW':
      return { outputValue: roundTo(value / 1.35962, 2), outputUnit: 'kW', formula: 'CV / 1.3596' };
    case 'NM_TO_KGFM':
      return { outputValue: roundTo(value / 9.80665, 3), outputUnit: 'kgf·m', formula: 'N·m / 9.8067' };
    case 'C_TO_F':
      return { outputValue: roundTo(value * 1.8 + 32, 1), outputUnit: '°F', formula: '(°C × 1.8) + 32' };
    case 'F_TO_C':
      return { outputValue: roundTo((value - 32) / 1.8, 1), outputUnit: '°C', formula: '(°F - 32) / 1.8' };
  }
}
