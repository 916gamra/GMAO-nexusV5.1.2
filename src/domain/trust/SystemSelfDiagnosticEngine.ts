/**
 * @file SystemSelfDiagnosticEngine.ts
 * @module domain/trust/SystemSelfDiagnosticEngine
 * @description
 * Live read-only self-diagnostic invariant engine that verifies O(1) stock zero-drift,
 * referential integrity (zero orphans), LOTO safety closure governance, and acyclic
 * asset hierarchy, issuing a SHA-256 signed SystemIntegrityCertificate.
 */

export interface DiagnosticStockItem {
  readonly skuId: string;
  readonly stockInitial: number;
  readonly reportedCurrentStock: number;
}

export interface DiagnosticStockMovement {
  readonly movementId: string;
  readonly skuId: string;
  readonly direction: 'ENTREE' | 'SORTIE';
  readonly quantity: number;
}

export interface DiagnosticMachine {
  readonly machineId: string;
  readonly parentLineId: string | null;
}

export interface DiagnosticWorkOrder {
  readonly workOrderId: string;
  readonly machineId: string;
  readonly status: 'DEMANDE' | 'BT_PLANIFIE' | 'EN_COURS' | 'CLOTURE' | 'ANNULE';
  readonly requiresLoto: boolean;
  readonly lotoDeconsigneVerified: boolean;
  readonly lotoBreakLockOverrideByAdmin: boolean;
}

export interface SystemStateSnapshotForAudit {
  readonly items: readonly DiagnosticStockItem[];
  readonly movements: readonly DiagnosticStockMovement[];
  readonly machines: readonly DiagnosticMachine[];
  readonly workOrders: readonly DiagnosticWorkOrder[];
}

export interface InvariantCheckResult {
  readonly code:
    | 'INV_01_STOCK_ZERO_DRIFT'
    | 'INV_02_REFERENTIAL_INTEGRITY'
    | 'INV_03_LOTO_SAFETY_CLOSURE'
    | 'INV_04_ASSET_HIERARCHY_ACYCLIC';
  readonly titleAr: string;
  readonly titleFr?: string;
  readonly passed: boolean;
  readonly violations: readonly string[];
}

export interface SystemIntegrityCertificate {
  readonly certificateId: string;
  readonly executedAtIso: string;
  readonly durationMs: number;
  readonly allPassed: boolean;
  readonly checks: readonly InvariantCheckResult[];
  readonly verificationDigestHex: string;
}

export class SystemSelfDiagnosticEngine {
  private static auditStockBalances(snapshot: SystemStateSnapshotForAudit): {
    readonly stockViolations: string[];
    readonly orphanViolations: string[];
  } {
    const entriesBySku = new Map<string, number>();
    const issuesBySku = new Map<string, number>();
    const validSkuSet = new Set(snapshot.items.map((i) => i.skuId));
    const stockViolations: string[] = [];
    const orphanViolations: string[] = [];

    for (const mov of snapshot.movements) {
      if (!validSkuSet.has(mov.skuId)) {
        orphanViolations.push(
          `حركة مخزون يتيمة (${mov.movementId}) تشير لقطعة غير موجودة (${mov.skuId})`
        );
        continue;
      }
      if (mov.quantity <= 0 || !Number.isFinite(mov.quantity)) {
        stockViolations.push(`كمية غير صالحة في الحركة (${mov.movementId}): ${mov.quantity}`);
        continue;
      }
      const targetMap = mov.direction === 'ENTREE' ? entriesBySku : issuesBySku;
      targetMap.set(mov.skuId, (targetMap.get(mov.skuId) ?? 0) + mov.quantity);
    }

    for (const item of snapshot.items) {
      const expected =
        item.stockInitial +
        (entriesBySku.get(item.skuId) ?? 0) -
        (issuesBySku.get(item.skuId) ?? 0);

      if (Math.abs(expected - item.reportedCurrentStock) > 1e-6) {
        stockViolations.push(
          `انحراف رصيد القطعة (${item.skuId}): المعروض=${item.reportedCurrentStock} | المحسوب=${expected}`
        );
      }
    }

    return { stockViolations, orphanViolations };
  }

  private static auditWorkOrders(
    workOrders: readonly DiagnosticWorkOrder[],
    machineMap: ReadonlyMap<string, DiagnosticMachine>,
    orphanViolations: string[]
  ): string[] {
    const lotoViolations: string[] = [];
    for (const wo of workOrders) {
      if (!machineMap.has(wo.machineId)) {
        orphanViolations.push(`أمر عمل (${wo.workOrderId}) مرتبط بآلة مفقودة (${wo.machineId})`);
      }
      const isUnsafeClosure =
        wo.status === 'CLOTURE' &&
        wo.requiresLoto &&
        !wo.lotoDeconsigneVerified &&
        !wo.lotoBreakLockOverrideByAdmin;
      if (isUnsafeClosure) {
        lotoViolations.push(
          `خرق أمان طاقي: أمر العمل (${wo.workOrderId}) أُغلق دون توثيق فك العزل LOTO`
        );
      }
    }
    return lotoViolations;
  }

  private static auditAssetHierarchy(
    machines: readonly DiagnosticMachine[],
    machineMap: ReadonlyMap<string, DiagnosticMachine>
  ): string[] {
    const cycleViolations: string[] = [];
    for (const machine of machines) {
      const visited = new Set<string>([machine.machineId]);
      let currParent = machine.parentLineId;
      while (currParent !== null) {
        if (visited.has(currParent)) {
          cycleViolations.push(`حلقة مرجعية دائرية في شجرة الأصول عند (${machine.machineId})`);
          break;
        }
        visited.add(currParent);
        currParent = machineMap.get(currParent)?.parentLineId ?? null;
      }
    }
    return cycleViolations;
  }

  public static async runFullAudit(
    snapshot: SystemStateSnapshotForAudit
  ): Promise<SystemIntegrityCertificate> {
    const startMs = performance.now();
    const { stockViolations, orphanViolations } = this.auditStockBalances(snapshot);
    const machineMap = new Map(snapshot.machines.map((m) => [m.machineId, m]));
    const lotoViolations = this.auditWorkOrders(snapshot.workOrders, machineMap, orphanViolations);
    const cycleViolations = this.auditAssetHierarchy(snapshot.machines, machineMap);

    const checks: readonly InvariantCheckResult[] = [
      {
        code: 'INV_01_STOCK_ZERO_DRIFT',
        titleAr: 'تطابق معادلة المخزون الحتمية O(1) بلا انحراف',
        titleFr: 'Équation de stock déterministe O(1) — Zéro dérive',
        passed: stockViolations.length === 0,
        violations: stockViolations,
      },
      {
        code: 'INV_02_REFERENTIAL_INTEGRITY',
        titleAr: 'سلامة الروابط المرجعية وخلو القاعدة من السجلات اليتيمة',
        titleFr: 'Intégrité référentielle — Zéro clé étrangère orpheline',
        passed: orphanViolations.length === 0,
        violations: orphanViolations,
      },
      {
        code: 'INV_03_LOTO_SAFETY_CLOSURE',
        titleAr: 'حوكمة العزل الطاقي الإلزامي (LOTO) قبل إغلاق التدخلات',
        titleFr: 'Gouvernance consignation LOTO obligatoire avant clôture',
        passed: lotoViolations.length === 0,
        violations: lotoViolations,
      },
      {
        code: 'INV_04_ASSET_HIERARCHY_ACYCLIC',
        titleAr: 'سلامة الهيكل الشجري لخطوط الإنتاج من الحلقات المغلقة',
        titleFr: 'Hiérarchie des lignes de production acyclique (DAG)',
        passed: cycleViolations.length === 0,
        violations: cycleViolations,
      },
    ];

    const allPassed = checks.every((c) => c.passed);
    const executedAtIso = new Date().toISOString();
    const durationMs = Number((performance.now() - startMs).toFixed(2));

    const digestPayload = JSON.stringify({ executedAtIso, allPassed, checks });
    const digestBuf = await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(digestPayload)
    );
    const verificationDigestHex = Array.from(new Uint8Array(digestBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    return {
      certificateId: `CERT-NEXUS-${verificationDigestHex.slice(0, 12).toUpperCase()}`,
      executedAtIso,
      durationMs,
      allPassed,
      checks,
      verificationDigestHex,
    };
  }
}
