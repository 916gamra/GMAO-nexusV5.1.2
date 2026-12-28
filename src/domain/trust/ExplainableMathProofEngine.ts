/**
 * @file ExplainableMathProofEngine.ts
 * @module domain/trust/ExplainableMathProofEngine
 * @description
 * Glass-Box Explainable Math Engine.
 * Produces deterministic, auditable mathematical derivation proofs with exact
 * cell-bound English and French Excel formulas for Stock O(1), Weibull conditional
 * failure risk, Dynamic RCM RPN, and MTBF. Zero external dependencies.
 */

export interface ProofVariable {
  readonly symbol: string;
  readonly labelAr: string;
  readonly labelFr?: string;
  readonly value: number;
  readonly unit: string;
  readonly unitFr?: string;
  readonly excelCell: string;
  readonly sourceRecordRef: string;
}

export interface ExplainableMathProof {
  readonly metricCode: 'MTBF' | 'WEIBULL_FAILURE_PROB' | 'STOCK_BALANCE_O1' | 'RCM_DYNAMIC_RPN';
  readonly titleAr: string;
  readonly titleFr?: string;
  readonly symbolicFormula: string;
  readonly substitutedFormula: string;
  readonly computedValue: number;
  readonly excelFormulaEn: string;
  readonly excelFormulaFr: string;
  readonly variables: readonly ProofVariable[];
  readonly generatedAtIso: string;
}

export class ExplainableMathProofEngine {
  private static fmt(n: number, decimals = 4): string {
    return Number(n.toFixed(decimals)).toString();
  }

  /** 1. Deterministic O(1) stock balance identity proof */
  public static proveStockBalance(params: {
    skuCode: string;
    stockInitial: number;
    totalEntries: number;
    totalIssues: number;
  }): ExplainableMathProof {
    const balance = params.stockInitial + params.totalEntries - params.totalIssues;

    return {
      metricCode: 'STOCK_BALANCE_O1',
      titleAr: `برهان الرصيد الفعلي للقطعة (${params.skuCode})`,
      titleFr: `Preuve d’identité de stock O(1) — Article (${params.skuCode})`,
      symbolicFormula: 'Stock_Actuel = Stock_Initial + ∑(Entrées) - ∑(Sorties)',
      substitutedFormula: `${this.fmt(params.stockInitial, 2)} + ${this.fmt(params.totalEntries, 2)} - ${this.fmt(params.totalIssues, 2)} = ${this.fmt(balance, 2)}`,
      computedValue: Number(balance.toFixed(4)),
      excelFormulaEn: '=B2+B3-B4',
      excelFormulaFr: '=B2+B3-B4',
      variables: [
        {
          symbol: 'Stock_Initial',
          labelAr: 'رصيد الافتتاح الجردي',
          labelFr: 'Stock initial d’inventaire',
          value: params.stockInitial,
          unit: 'وحدة',
          unitFr: 'u',
          excelCell: 'B2',
          sourceRecordRef: `SKU:${params.skuCode}#INIT`,
        },
        {
          symbol: '∑Entrées',
          labelAr: 'مجموع سندات الإدخال المعتمدة',
          labelFr: 'Somme des entrées validées',
          value: params.totalEntries,
          unit: 'وحدة',
          unitFr: 'u',
          excelCell: 'B3',
          sourceRecordRef: `LEDGER:${params.skuCode}#IN`,
        },
        {
          symbol: '∑Sorties',
          labelAr: 'مجموع سندات الصرف لأوامر العمل',
          labelFr: 'Somme des sorties (BT / PM)',
          value: params.totalIssues,
          unit: 'وحدة',
          unitFr: 'u',
          excelCell: 'B4',
          sourceRecordRef: `LEDGER:${params.skuCode}#OUT`,
        },
      ],
      generatedAtIso: new Date().toISOString(),
    };
  }

  /** 2. Conditional Weibull failure probability proof over horizon Δt */
  public static proveWeibullConditionalRisk(params: {
    assetTag: string;
    beta: number;
    etaHours: number;
    currentAgeHours: number;
    horizonDeltaHours: number;
  }): ExplainableMathProof {
    const { beta, etaHours, currentAgeHours, horizonDeltaHours } = params;
    const safeEta = Math.max(1e-6, etaHours);
    const safeBeta = Math.max(1e-6, beta);
    const safeAge = Math.max(0, currentAgeHours);
    const safeDelta = Math.max(0, horizonDeltaHours);

    const rNow = Math.exp(-Math.pow(safeAge / safeEta, safeBeta));
    const rFuture = Math.exp(-Math.pow((safeAge + safeDelta) / safeEta, safeBeta));
    const prob = rNow <= 1e-15 ? 1 : Math.min(1, Math.max(0, 1 - rFuture / rNow));

    return {
      metricCode: 'WEIBULL_FAILURE_PROB',
      titleAr: `برهان احتمال العطل الشرطي للأصل (${params.assetTag})`,
      titleFr: `Preuve de risque conditionnel Weibull — Actif (${params.assetTag})`,
      symbolicFormula: 'P(T ≤ t+Δt | T > t) = 1 - exp( (t/η)^β - ((t+Δt)/η)^β )',
      substitutedFormula: `1 - exp( (${this.fmt(safeAge, 1)}/${this.fmt(safeEta, 1)})^${this.fmt(safeBeta, 3)} - ((${this.fmt(safeAge + safeDelta, 1)})/${this.fmt(safeEta, 1)})^${this.fmt(safeBeta, 3)} ) = ${this.fmt(prob * 100, 2)}%`,
      computedValue: Number(prob.toFixed(6)),
      excelFormulaEn: '=1-EXP(POWER(B4/B3,B2)-POWER((B4+B5)/B3,B2))',
      excelFormulaFr: '=1-EXP(PUISSANCE(B4/B3;B2)-PUISSANCE((B4+B5)/B3;B2))',
      variables: [
        {
          symbol: 'β',
          labelAr: 'معامل الشكل (طور التآكل)',
          labelFr: 'Paramètre de forme (régime d’usure)',
          value: safeBeta,
          unit: '-',
          unitFr: '',
          excelCell: 'B2',
          sourceRecordRef: 'WEIBULL_FIT#BETA',
        },
        {
          symbol: 'η',
          labelAr: 'العمر المميز للأصل',
          labelFr: 'Vie caractéristique de l’actif',
          value: safeEta,
          unit: 'ساعة',
          unitFr: 'h',
          excelCell: 'B3',
          sourceRecordRef: 'WEIBULL_FIT#ETA',
        },
        {
          symbol: 't',
          labelAr: 'عداد التشغيل الحالي',
          labelFr: 'Âge / compteur de marche actuel',
          value: safeAge,
          unit: 'ساعة',
          unitFr: 'h',
          excelCell: 'B4',
          sourceRecordRef: `ASSET:${params.assetTag}#METER`,
        },
        {
          symbol: 'Δt',
          labelAr: 'نافذة التنبؤ القادمة',
          labelFr: 'Horizon de prévision Δt',
          value: safeDelta,
          unit: 'ساعة',
          unitFr: 'h',
          excelCell: 'B5',
          sourceRecordRef: 'PLANNING_WINDOW',
        },
      ],
      generatedAtIso: new Date().toISOString(),
    };
  }

  /** 3. Dynamic RCM RPN priority score proof */
  public static proveDynamicRpn(params: {
    workOrderId: string;
    safetyImpact: number;
    productionImpact: number;
    probability: number;
  }): ExplainableMathProof {
    const score = (params.safetyImpact * 2 + params.productionImpact) * params.probability;

    return {
      metricCode: 'RCM_DYNAMIC_RPN',
      titleAr: `برهان أولوية المخاطرة لأمر العمل (${params.workOrderId})`,
      titleFr: `Preuve de criticité RCM dynamique — OT (${params.workOrderId})`,
      symbolicFormula: 'RPN_Dynamic = (Safety × 2 + Production) × Probability',
      substitutedFormula: `(${params.safetyImpact} × 2 + ${params.productionImpact}) × ${params.probability} = ${score}`,
      computedValue: score,
      excelFormulaEn: '=(B2*2+B3)*B4',
      excelFormulaFr: '=(B2*2+B3)*B4',
      variables: [
        {
          symbol: 'Safety',
          labelAr: 'أثر السلامة المهنية والبيئية (وزن مضاعف)',
          labelFr: 'Impact Sécurité / HSE (pondération ×2)',
          value: params.safetyImpact,
          unit: '/5',
          unitFr: '/5',
          excelCell: 'B2',
          sourceRecordRef: `WO:${params.workOrderId}#SAFETY`,
        },
        {
          symbol: 'Production',
          labelAr: 'أثر توقف خط الإنتاج',
          labelFr: 'Impact arrêt de production',
          value: params.productionImpact,
          unit: '/5',
          unitFr: '/5',
          excelCell: 'B3',
          sourceRecordRef: `WO:${params.workOrderId}#PROD`,
        },
        {
          symbol: 'Probability',
          labelAr: 'معامل تكرار الحدوث',
          labelFr: 'Indice de probabilité d’occurrence',
          value: params.probability,
          unit: '/5',
          unitFr: '/5',
          excelCell: 'B4',
          sourceRecordRef: `WO:${params.workOrderId}#PROB`,
        },
      ],
      generatedAtIso: new Date().toISOString(),
    };
  }

  /** 4. Mean Time Between Failures (MTBF) proof per EN 13306 */
  public static proveMtbf(params: {
    assetTag: string;
    totalOperatingHours: number;
    totalDowntimeHours: number;
    failureCount: number;
  }): ExplainableMathProof {
    const safeFailures = Math.max(1, Math.floor(params.failureCount));
    const netUptime = Math.max(0, params.totalOperatingHours - params.totalDowntimeHours);
    const mtbf = netUptime / safeFailures;

    return {
      metricCode: 'MTBF',
      titleAr: `برهان متوسط الزمن بين الأعطال MTBF للأصل (${params.assetTag})`,
      titleFr: `Preuve MTBF (EN 13306) — Actif (${params.assetTag})`,
      symbolicFormula: 'MTBF = (Heures_Ouverture - Heures_Arrêt) / Nb_Pannes',
      substitutedFormula: `(${this.fmt(params.totalOperatingHours, 1)} - ${this.fmt(params.totalDowntimeHours, 1)}) / ${safeFailures} = ${this.fmt(mtbf, 2)} h`,
      computedValue: Number(mtbf.toFixed(4)),
      excelFormulaEn: '=(B2-B3)/B4',
      excelFormulaFr: '=(B2-B3)/B4',
      variables: [
        {
          symbol: 'H_total',
          labelAr: 'إجمالي ساعات التشغيل المرجعية',
          labelFr: 'Heures d’ouverture de référence',
          value: params.totalOperatingHours,
          unit: 'ساعة',
          unitFr: 'h',
          excelCell: 'B2',
          sourceRecordRef: `ASSET:${params.assetTag}#UPTIME`,
        },
        {
          symbol: 'H_downtime',
          labelAr: 'مجموع ساعات التوقف التصحيحي',
          labelFr: 'Heures d’arrêt correctif cumulées',
          value: params.totalDowntimeHours,
          unit: 'ساعة',
          unitFr: 'h',
          excelCell: 'B3',
          sourceRecordRef: `ASSET:${params.assetTag}#DOWNTIME`,
        },
        {
          symbol: 'N_fail',
          labelAr: 'عدد الأعطال المغلقة',
          labelFr: 'Nombre de pannes clôturées',
          value: safeFailures,
          unit: 'عطل',
          unitFr: 'pannes',
          excelCell: 'B4',
          sourceRecordRef: `ASSET:${params.assetTag}#FAILURES`,
        },
      ],
      generatedAtIso: new Date().toISOString(),
    };
  }
}
