/**
 * Wave 3 Pillar 3C — Supplier OTIF & Subcontractor Maintenance Performance Scorecard
 *
 * Pure deterministic industrial evaluation unifying 3 SSOT data streams per vendor:
 *  1. Purchase Orders (`replenishmentOrders`): On-Time In-Full (OTIF %), average delivery lead
 *     time (days), fulfillment rate, cancellation rate, and total PO spend.
 *  2. External Workshop / Subcontractor Jobs (`sortiesExterne`): turnaround duration,
 *     repeat-repair / rework rate on the same asset/part within 90 days, and external spend.
 *  3. Contractual Governance (`supplierContracts`): active vs expired contracts, SLA terms.
 *
 * Computes a weighted 0–100 Vendor Score and Grade (`A_STRATEGIQUE` | `B_FIABLE` | `C_A_SURVEILLER` | `D_CRITIQUE`)
 * plus explicit industrial risk flags (`RETARD_RECURRENT`, `REPRISE_QUALITE`, `CONTRAT_EXPIRE`, `TAUX_ANNULATION_ELEVE`).
 */

import type { ISupplierContract } from '../../types/complianceGovernance';
import type { IReplenishmentOrder } from '../../types/replenishment';
import type { SortieExterneItem } from '../../types/store';

export type VendorGrade = 'A_STRATEGIQUE' | 'B_FIABLE' | 'C_A_SURVEILLER' | 'D_CRITIQUE';

export type VendorRiskFlag =
  | 'RETARD_RECURRENT'
  | 'REPRISE_QUALITE'
  | 'CONTRAT_EXPIRE'
  | 'TAUX_ANNULATION_ELEVE';

export interface VendorPerformanceRecord {
  vendorKey: string;
  vendorName: string;
  categories: string[];
  // Purchase Order metrics
  totalPoCount: number;
  receivedPoCount: number;
  cancelledPoCount: number;
  otifEligibleCount: number;
  otifMetCount: number;
  otifRatePct: number | null;
  avgPoLeadTimeDays: number | null;
  totalPoSpend: number;
  // Subcontractor / External Repair metrics
  totalExternalJobsCount: number;
  returnedExternalJobsCount: number;
  avgExternalTurnaroundDays: number | null;
  reworkCount: number;
  reworkRatePct: number | null;
  totalExternalSpend: number;
  // Contract metrics
  activeContractsCount: number;
  expiredContractsCount: number;
  annualContractSpend: number;
  // Composite Score & Classification
  totalCombinedSpend: number;
  compositeScore: number; // 0..100
  grade: VendorGrade;
  riskFlags: VendorRiskFlag[];
}

export interface VendorScorecardReport {
  referenceDateYmd: string;
  targetPoLeadTimeDays: number;
  vendors: VendorPerformanceRecord[];
  summary: {
    totalVendors: number;
    gradeACount: number;
    gradeBCount: number;
    gradeCCount: number;
    gradeDCount: number;
    avgOtifPct: number | null;
    avgCompositeScore: number;
    totalCombinedSpend: number;
    vendorsWithRiskFlagsCount: number;
  };
}

const DAY_MS = 86_400_000;

function normalizeVendorKey(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function parseDateMs(raw?: unknown): number | null {
  const s = String(raw || '').trim().slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(ms) ? ms : null;
}

function resolvePoOrderDateMs(po: IReplenishmentOrder): number | null {
  return parseDateMs(po.date_commande || po.date_creation);
}

function resolvePoReceiptDateMs(po: IReplenishmentOrder): number | null {
  return parseDateMs(po.date_reception_reelle || po.date_reception);
}

function isPoReceivedStatus(status: unknown): boolean {
  const st = String(status || '').trim().toUpperCase();
  return st === 'RECU_CONFORME' || st === 'RECEIVED' || st === 'CLOTURE';
}

function isPoCancelledStatus(status: unknown): boolean {
  const st = String(status || '').trim().toUpperCase();
  return st === 'ANNULE' || st === 'CANCELLED';
}

function isPoInFull(po: IReplenishmentOrder): boolean {
  const lines = Array.isArray(po.items) ? po.items : [];
  if (lines.length === 0) return true;
  return lines.every((l) => {
    const req = Math.max(0, Number(l?.quantite_demandee || 0) || 0);
    const rec = Math.max(0, Number(l?.quantite_recue || 0) || 0);
    return req === 0 || rec >= req;
  });
}

function computePoAmount(po: IReplenishmentOrder): number {
  const realAmt = Number(po.montant_total_reel);
  if (Number.isFinite(realAmt) && realAmt > 0) return realAmt;
  const estAmt = Number(po.montant_total_estime);
  if (Number.isFinite(estAmt) && estAmt > 0) return estAmt;
  return (po.items || []).reduce((sum, item) => {
    const qty = Math.max(0, Number(item.quantite_recue || item.quantite_demandee || 0) || 0);
    const pu = Math.max(0, Number(item.prix_unitaire_reel ?? item.prix_unitaire_estime ?? 0) || 0);
    return sum + qty * pu;
  }, 0);
}

function classifyGrade(score: number): VendorGrade {
  if (score >= 85) return 'A_STRATEGIQUE';
  if (score >= 70) return 'B_FIABLE';
  if (score >= 50) return 'C_A_SURVEILLER';
  return 'D_CRITIQUE';
}

export function computeVendorScorecard(params: {
  replenishmentOrders?: IReplenishmentOrder[];
  sortiesExterne?: SortieExterneItem[];
  supplierContracts?: ISupplierContract[];
  targetPoLeadTimeDays?: number;
  referenceDateYmd?: string;
}): VendorScorecardReport {
  const targetPoLeadTimeDays = Math.max(
    1,
    Math.min(180, Math.round(Number(params.targetPoLeadTimeDays) || 14))
  );
  const referenceDateYmd = String(
    params.referenceDateYmd || new Date().toISOString().slice(0, 10)
  ).slice(0, 10);
  const refMs = parseDateMs(referenceDateYmd) ?? Date.UTC(2026, 0, 1);

  interface MutableVendorBucket {
    vendorKey: string;
    vendorName: string;
    categories: Set<string>;
    pos: IReplenishmentOrder[];
    extJobs: SortieExterneItem[];
    contracts: ISupplierContract[];
  }

  const buckets = new Map<string, MutableVendorBucket>();
  const ensureBucket = (rawName: unknown, category?: string): MutableVendorBucket | null => {
    const displayName = String(rawName ?? '').trim();
    const key = normalizeVendorKey(displayName);
    if (!key || key === 'N/A' || key === '-' || key === 'NON RENSEIGNE') return null;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        vendorKey: key,
        vendorName: displayName,
        categories: new Set<string>(),
        pos: [],
        extJobs: [],
        contracts: [],
      };
      buckets.set(key, bucket);
    }
    if (category) bucket.categories.add(category);
    return bucket;
  };

  for (const po of params.replenishmentOrders || []) {
    if (!po) continue;
    const b = ensureBucket(po.fournisseur, 'FOURNISSEUR_PDR');
    if (b) b.pos.push(po);
  }

  for (const job of params.sortiesExterne || []) {
    if (!job) continue;
    const rec = job as Record<string, unknown>;
    const rawVendor = rec.prestataire || rec.fournisseur || rec.atelier_externe || rec.sous_traitant;
    const b = ensureBucket(rawVendor, 'SOUS_TRAITANT');
    if (b) b.extJobs.push(job);
  }

  for (const contract of params.supplierContracts || []) {
    if (!contract) continue;
    const b = ensureBucket(contract.supplierName, contract.category || 'CONTRAT_SLA');
    if (b) b.contracts.push(contract);
  }

  const vendors: VendorPerformanceRecord[] = [];
  let otifSum = 0;
  let otifCount = 0;

  for (const bucket of buckets.values()) {
    // 1. Purchase Orders Evaluation
    let receivedPoCount = 0;
    let cancelledPoCount = 0;
    let otifEligibleCount = 0;
    let otifMetCount = 0;
    let totalLeadDays = 0;
    let leadDaysCount = 0;
    let totalPoSpend = 0;

    for (const po of bucket.pos) {
      if (isPoCancelledStatus(po.statut)) {
        cancelledPoCount += 1;
        continue;
      }
      totalPoSpend += computePoAmount(po);
      if (isPoReceivedStatus(po.statut)) {
        receivedPoCount += 1;
        const orderMs = resolvePoOrderDateMs(po);
        const recMs = resolvePoReceiptDateMs(po);
        const expectedMs = parseDateMs((po as Record<string, unknown>).date_livraison_prevue);
        const actualLeadDays =
          orderMs !== null && recMs !== null ? Math.max(0, Math.round((recMs - orderMs) / DAY_MS)) : null;

        if (actualLeadDays !== null) {
          totalLeadDays += actualLeadDays;
          leadDaysCount += 1;
        }

        const onTime =
          expectedMs !== null && recMs !== null
            ? recMs <= expectedMs
            : actualLeadDays !== null
              ? actualLeadDays <= targetPoLeadTimeDays
              : true;
        const inFull = isPoInFull(po);

        otifEligibleCount += 1;
        if (onTime && inFull) {
          otifMetCount += 1;
        }
      }
    }

    const otifRatePct =
      otifEligibleCount > 0 ? Math.round((otifMetCount / otifEligibleCount) * 1000) / 10 : null;
    const avgPoLeadTimeDays =
      leadDaysCount > 0 ? Math.round((totalLeadDays / leadDaysCount) * 10) / 10 : null;

    if (otifRatePct !== null) {
      otifSum += otifRatePct;
      otifCount += 1;
    }

    // 2. External Subcontractor Jobs Evaluation
    let returnedExternalJobsCount = 0;
    let turnaroundSum = 0;
    let turnaroundCount = 0;
    let totalExternalSpend = 0;
    let reworkCount = 0;

    // Detect repeat external sends of the same machine/asset within 90 days (rework quality signal)
    const sendsByAsset = new Map<string, number[]>();
    for (const job of bucket.extJobs) {
      const rec = job as Record<string, unknown>;
      const cost = Math.max(
        0,
        Number(rec.cout_reel ?? rec.cout_reparation ?? rec.cout_estime ?? rec.cout ?? 0) || 0
      );
      totalExternalSpend += cost;

      const sendMs = parseDateMs(rec.date_sortie || rec.date_envoi || rec.date);
      const returnMs = parseDateMs(rec.date_retour_reelle || rec.date_retour);
      const st = String(rec.statut || '').trim().toUpperCase();
      const isReturned =
        Boolean(returnMs) || st === 'RETOURNE' || st === 'CLOTURE' || st === 'TERMINE';

      if (isReturned) {
        returnedExternalJobsCount += 1;
        if (sendMs !== null && returnMs !== null && returnMs >= sendMs) {
          turnaroundSum += Math.round((returnMs - sendMs) / DAY_MS);
          turnaroundCount += 1;
        }
      }

      const assetKey = normalizeVendorKey(
        rec.code_machine || rec.id_machine || rec.machine || rec.ref_piece || rec.designation
      );
      if (assetKey && sendMs !== null) {
        const list = sendsByAsset.get(assetKey) || [];
        list.push(sendMs);
        sendsByAsset.set(assetKey, list);
      }
    }

    for (const dates of sendsByAsset.values()) {
      if (dates.length < 2) continue;
      dates.sort((a, b) => a - b);
      for (let i = 1; i < dates.length; i += 1) {
        if ((dates[i] - dates[i - 1]) / DAY_MS <= 90) {
          reworkCount += 1;
        }
      }
    }

    const avgExternalTurnaroundDays =
      turnaroundCount > 0 ? Math.round((turnaroundSum / turnaroundCount) * 10) / 10 : null;
    const reworkRatePct =
      bucket.extJobs.length > 0
        ? Math.round((reworkCount / bucket.extJobs.length) * 1000) / 10
        : null;

    // 3. Contract Governance Evaluation
    let activeContractsCount = 0;
    let expiredContractsCount = 0;
    let annualContractSpend = 0;
    for (const c of bucket.contracts) {
      const endMs = parseDateMs(c.endDate);
      const isExpired = endMs !== null && endMs < refMs;
      if (c.isActive && !isExpired) {
        activeContractsCount += 1;
        annualContractSpend += Math.max(0, Number(c.annualCost || 0) || 0);
      } else if (isExpired) {
        expiredContractsCount += 1;
      }
    }

    // 4. Weighted Composite Score (0..100)
    // Only weight dimensions for which this vendor actually has operational evidence
    const components: Array<{ score: number; weight: number }> = [];

    if (otifRatePct !== null) {
      components.push({ score: otifRatePct, weight: 0.45 });
    }

    if (bucket.pos.length > 0) {
      const cancelRate = (cancelledPoCount / bucket.pos.length) * 100;
      const poReliabilityScore = Math.max(0, 100 - cancelRate * 1.5);
      components.push({ score: poReliabilityScore, weight: 0.15 });
    }

    if (bucket.extJobs.length > 0) {
      const qualityScore = Math.max(0, 100 - (reworkRatePct || 0) * 1.5);
      const turnaroundPenalty =
        avgExternalTurnaroundDays !== null && avgExternalTurnaroundDays > targetPoLeadTimeDays
          ? Math.min(40, (avgExternalTurnaroundDays - targetPoLeadTimeDays) * 2)
          : 0;
      const extScore = Math.max(0, qualityScore - turnaroundPenalty);
      components.push({ score: extScore, weight: 0.35 });
    }

    if (bucket.contracts.length > 0) {
      const contractScore =
        activeContractsCount > 0 && expiredContractsCount === 0
          ? 100
          : activeContractsCount > 0
            ? 75
            : 40;
      components.push({ score: contractScore, weight: 0.2 });
    }

    let compositeScore = 80;
    if (components.length > 0) {
      const totalWeight = components.reduce((s, c) => s + c.weight, 0);
      compositeScore = Math.round(
        components.reduce((s, c) => s + c.score * c.weight, 0) / Math.max(0.01, totalWeight)
      );
    }
    compositeScore = Math.max(0, Math.min(100, compositeScore));

    const riskFlags: VendorRiskFlag[] = [];
    if (
      (otifRatePct !== null && otifRatePct < 75) ||
      (avgPoLeadTimeDays !== null && avgPoLeadTimeDays > targetPoLeadTimeDays * 1.25)
    ) {
      riskFlags.push('RETARD_RECURRENT');
    }
    if (reworkCount > 0) {
      riskFlags.push('REPRISE_QUALITE');
    }
    if (expiredContractsCount > 0 && activeContractsCount === 0) {
      riskFlags.push('CONTRAT_EXPIRE');
    }
    if (bucket.pos.length >= 2 && cancelledPoCount / bucket.pos.length >= 0.25) {
      riskFlags.push('TAUX_ANNULATION_ELEVE');
    }

    const totalCombinedSpend =
      Math.round((totalPoSpend + totalExternalSpend + annualContractSpend) * 100) / 100;

    vendors.push({
      vendorKey: bucket.vendorKey,
      vendorName: bucket.vendorName,
      categories: Array.from(bucket.categories),
      totalPoCount: bucket.pos.length,
      receivedPoCount,
      cancelledPoCount,
      otifEligibleCount,
      otifMetCount,
      otifRatePct,
      avgPoLeadTimeDays,
      totalPoSpend: Math.round(totalPoSpend * 100) / 100,
      totalExternalJobsCount: bucket.extJobs.length,
      returnedExternalJobsCount,
      avgExternalTurnaroundDays,
      reworkCount,
      reworkRatePct,
      totalExternalSpend: Math.round(totalExternalSpend * 100) / 100,
      activeContractsCount,
      expiredContractsCount,
      annualContractSpend: Math.round(annualContractSpend * 100) / 100,
      totalCombinedSpend,
      compositeScore,
      grade: classifyGrade(compositeScore),
      riskFlags,
    });
  }

  vendors.sort((a, b) => {
    if (a.compositeScore !== b.compositeScore) return b.compositeScore - a.compositeScore;
    return b.totalCombinedSpend - a.totalCombinedSpend;
  });

  const gradeACount = vendors.filter((v) => v.grade === 'A_STRATEGIQUE').length;
  const gradeBCount = vendors.filter((v) => v.grade === 'B_FIABLE').length;
  const gradeCCount = vendors.filter((v) => v.grade === 'C_A_SURVEILLER').length;
  const gradeDCount = vendors.filter((v) => v.grade === 'D_CRITIQUE').length;
  const avgCompositeScore =
    vendors.length > 0
      ? Math.round(vendors.reduce((s, v) => s + v.compositeScore, 0) / vendors.length)
      : 0;
  const totalCombinedSpend =
    Math.round(vendors.reduce((s, v) => s + v.totalCombinedSpend, 0) * 100) / 100;

  return {
    referenceDateYmd,
    targetPoLeadTimeDays,
    vendors,
    summary: {
      totalVendors: vendors.length,
      gradeACount,
      gradeBCount,
      gradeCCount,
      gradeDCount,
      avgOtifPct: otifCount > 0 ? Math.round((otifSum / otifCount) * 10) / 10 : null,
      avgCompositeScore,
      totalCombinedSpend,
      vendorsWithRiskFlagsCount: vendors.filter((v) => v.riskFlags.length > 0).length,
    },
  };
}
