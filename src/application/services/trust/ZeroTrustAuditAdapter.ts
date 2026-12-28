/**
 * @file ZeroTrustAuditAdapter.ts
 * @module application/services/trust/ZeroTrustAuditAdapter
 * @description
 * Pure SSOT-to-Domain adapter bridging live `useGmaoStore` collections into the
 * 5 Zero-Trust & Verifiable Engineering engines:
 *  1. SystemSelfDiagnosticEngine (Zero-Drift O(1) stock, Zero Orphans, LOTO Safety, Acyclic Tree)
 *  2. CryptographicAuditChain (SHA-256 canonical block sealing & tamper simulation)
 *  3. ExplainableMathProofEngine (Stock O(1) proof from live SKU + live `.xlsx` formula export)
 *  4. PhysicalPresenceVerifier (machine roster & HMAC QR helper)
 *  5. AutonomousHtmlVaultGenerator (Zero Lock-In standalone offline HTML archive)
 *
 * Strictly read-only on SSOT: never mutates `rawStock`, `mouvements`, or `auditEvents`,
 * and never injects synthetic demo data when `START_MODE === 'empty'`.
 */

import { normalizeType } from '../../IncrementalStockIndex';
import {
  ExplainableMathProofEngine,
  type ExplainableMathProof,
} from '../../../domain/trust/ExplainableMathProofEngine';
import {
  SystemSelfDiagnosticEngine,
  type DiagnosticMachine,
  type DiagnosticStockItem,
  type DiagnosticStockMovement,
  type DiagnosticWorkOrder,
  type SystemIntegrityCertificate,
  type SystemStateSnapshotForAudit,
} from '../../../domain/trust/SystemSelfDiagnosticEngine';
import {
  CryptographicAuditChain,
  type ChainVerificationReport,
  type SealedAuditBlock,
} from '../../../infrastructure/security/CryptographicAuditChain';
import {
  AutonomousHtmlVaultGenerator,
  type AutonomousVaultPayload,
  type VaultAssetSummary,
  type VaultStockSummary,
} from '../../../infrastructure/vault/AutonomousHtmlVaultGenerator';

export type TrustRawRecord = Record<string, unknown>;

function toFiniteNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(',', '.');
    if (!cleaned) return fallback;
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function normalizeCode(raw: unknown): string {
  return String(raw ?? '').trim().toUpperCase();
}

function mapWorkOrderStatus(raw: unknown): DiagnosticWorkOrder['status'] {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (s === 'CLOTURE' || s === 'TERMINE' || s === 'FERME' || s === 'CLOSED') return 'CLOTURE';
  if (s === 'ANNULE' || s === 'CANCELLED') return 'ANNULE';
  if (s === 'EN_COURS' || s === 'EN COURS' || s === 'LIVE' || s === 'EN_ATTENTE_PDR') {
    return 'EN_COURS';
  }
  if (s === 'BT_PLANIFIE' || s === 'PLANIFIE') return 'BT_PLANIFIE';
  return 'DEMANDE';
}

export interface LiveStoreTrustInput {
  readonly rawStock: readonly TrustRawRecord[];
  readonly mouvements: readonly TrustRawRecord[];
  readonly machines: readonly TrustRawRecord[];
  readonly correctiveInterventions: readonly TrustRawRecord[];
  readonly auditEvents: readonly TrustRawRecord[];
  readonly factoryName?: string;
  readonly exportedBy?: string;
}

/**
 * Builds a clean, read-only diagnostic snapshot from live GMAO store slices.
 * Uses the exact same `normalizeType` movement classifier as `IncrementalStockIndex`.
 */
export function buildSystemStateSnapshotFromStore(
  input: Pick<LiveStoreTrustInput, 'rawStock' | 'mouvements' | 'machines' | 'correctiveInterventions'>
): SystemStateSnapshotForAudit {
  const normalizedMovements: DiagnosticStockMovement[] = [];
  const entriesMap = new Map<string, number>();
  const issuesMap = new Map<string, number>();

  for (let i = 0; i < input.mouvements.length; i++) {
    const m = input.mouvements[i];
    if (!m) continue;
    const skuId = normalizeCode(m.ref ?? m.Ref ?? m.code_article ?? m.sku);
    if (!skuId) continue;
    const norm = normalizeType(String(m.type ?? ''));
    if (norm !== 'ENTREE' && norm !== 'SORTIE') continue;
    const qty = toFiniteNumber(m.quantite ?? m.quantity ?? m.qte, 0);
    const movementId = String(m.id ?? m.code_bon ?? `MVT-${i + 1}`);
    normalizedMovements.push({
      movementId,
      skuId,
      direction: norm,
      quantity: qty,
    });
    if (qty > 0) {
      if (norm === 'ENTREE') {
        entriesMap.set(skuId, (entriesMap.get(skuId) ?? 0) + qty);
      } else {
        issuesMap.set(skuId, (issuesMap.get(skuId) ?? 0) + qty);
      }
    }
  }

  const items: DiagnosticStockItem[] = [];
  for (const item of input.rawStock) {
    const skuId = normalizeCode(item.ref ?? item.Ref ?? item.code ?? item.id);
    if (!skuId) continue;
    const stockInitial = toFiniteNumber(
      item.stockInitial ?? item.stock_initial ?? item.initialStock,
      0
    );
    const computedExpected =
      stockInitial + (entriesMap.get(skuId) ?? 0) - (issuesMap.get(skuId) ?? 0);
    // If the item carries an explicit `stockActuel`, check it for drift; otherwise verify computed balance
    const reportedCurrentStock =
      item.stockActuel !== undefined && item.stockActuel !== null
        ? toFiniteNumber(item.stockActuel, computedExpected)
        : computedExpected;

    items.push({
      skuId,
      stockInitial,
      reportedCurrentStock,
    });
  }

  const machines: DiagnosticMachine[] = [];
  const machineIdSet = new Set<string>();
  for (const m of input.machines) {
    const machineId = normalizeCode(m.id_machine_registered ?? m.id_machine ?? m.code ?? m.id);
    if (!machineId || machineIdSet.has(machineId)) continue;
    machineIdSet.add(machineId);
    const rawParent = m.parent_id ? normalizeCode(m.parent_id) : null;
    machines.push({
      machineId,
      parentLineId: rawParent && rawParent.length > 0 ? rawParent : null,
    });
  }

  const workOrders: DiagnosticWorkOrder[] = [];
  for (let i = 0; i < input.correctiveInterventions.length; i++) {
    const wo = input.correctiveInterventions[i];
    if (!wo) continue;
    const workOrderId = String(wo.num_bt ?? wo.code_bt ?? wo.id ?? `WO-${i + 1}`);
    const machineId = normalizeCode(wo.machine ?? wo.code_machine ?? wo.id_machine ?? wo.machine_id);
    if (!machineId) continue;

    const lotoObj =
      wo.loto && typeof wo.loto === 'object' ? (wo.loto as Record<string, unknown>) : null;
    const requiresLoto = Boolean(wo.requires_loto ?? lotoObj?.required ?? false);
    const lotoStatus = String(lotoObj?.status ?? '').toUpperCase();
    const lotoDeconsigneVerified = Boolean(
      wo.loto_deconsigne_verified ?? (lotoStatus === 'DECONSIGNE' || lotoStatus === 'VERIFIED')
    );
    const lotoBreakLockOverrideByAdmin = Boolean(
      wo.loto_break_lock_override ?? lotoObj?.breakLockOverrideByAdmin ?? false
    );

    workOrders.push({
      workOrderId,
      machineId,
      status: mapWorkOrderStatus(wo.statut ?? wo.status),
      requiresLoto,
      lotoDeconsigneVerified,
      lotoBreakLockOverrideByAdmin,
    });
  }

  return {
    items,
    movements: normalizedMovements,
    machines,
    workOrders,
  };
}

/** Runs the full Zero-Trust live self-diagnostic audit directly on store state. */
export async function runLiveStoreDiagnostic(
  input: Pick<LiveStoreTrustInput, 'rawStock' | 'mouvements' | 'machines' | 'correctiveInterventions'>
): Promise<SystemIntegrityCertificate> {
  const snapshot = buildSystemStateSnapshotFromStore(input);
  return SystemSelfDiagnosticEngine.runFullAudit(snapshot);
}

/**
 * Deterministically seals live store `AUDIT_EVENTS` into a cryptographic SHA-256 chain
 * and verifies its integrity. Read-only: never mutates the store array.
 */
export async function sealAndVerifyStoreAuditChain(
  auditEvents: readonly TrustRawRecord[]
): Promise<{
  readonly chain: readonly SealedAuditBlock[];
  readonly report: ChainVerificationReport;
}> {
  // Sort oldest -> newest deterministically by timestamp + id
  const ordered = [...auditEvents].sort((a, b) => {
    const tsA = String(a.ts ?? a.timestamp ?? '');
    const tsB = String(b.ts ?? b.timestamp ?? '');
    if (tsA !== tsB) return tsA.localeCompare(tsB);
    return String(a.id ?? '').localeCompare(String(b.id ?? ''));
  });

  const chain: SealedAuditBlock[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const ev = ordered[i];
    if (!ev) continue;
    const block = await CryptographicAuditChain.appendBlock(chain, {
      eventId: String(ev.id ?? `AUD-${i + 1}`),
      actorId: String(ev.actorId ?? ev.actorName ?? ev.userId ?? 'SYSTEM'),
      actionType: String(ev.actionType ?? ev.action ?? 'AUDIT_EVENT'),
      entityRef: String(ev.entityId ?? ev.entityType ?? ev.entity ?? 'GLOBAL'),
      timestampIso: String(ev.ts ?? ev.timestamp ?? new Date(0).toISOString()),
      payload: {
        entityType: String(ev.entityType ?? ev.entity ?? ''),
        actorRole: String(ev.actorRole ?? ''),
        summary: String(
          (ev.meta && typeof ev.meta === 'object'
            ? (ev.meta as Record<string, unknown>).summary
            : undefined) ??
            ev.summary ??
            ''
        ),
      },
    });
    chain.push(block);
  }

  const report = await CryptographicAuditChain.verifyChain(chain);
  return { chain, report };
}

/**
 * Runs a safe, isolated in-memory tamper simulation on a clone of the sealed chain
 * so auditors can witness live SHA-256 tamper detection without touching real factory data.
 */
export async function simulateIsolatedTamperOnChain(
  chain: readonly SealedAuditBlock[]
): Promise<ChainVerificationReport> {
  if (chain.length === 0) {
    // Build a 2-block synthetic demo chain strictly for tamper-proof demonstration
    const demo: SealedAuditBlock[] = [];
    const b0 = await CryptographicAuditChain.appendBlock(demo, {
      eventId: 'DEMO-EVT-001',
      actorId: 'ADMIN',
      actionType: 'STOCK_ISSUE',
      entityRef: 'SKU-DEMO-01',
      timestampIso: '2026-12-28T08:00:00.000Z',
      payload: { qty: 5 },
    });
    demo.push(b0);
    const b1 = await CryptographicAuditChain.appendBlock(demo, {
      eventId: 'DEMO-EVT-002',
      actorId: 'ADMIN',
      actionType: 'WO_CLOTURE',
      entityRef: 'BT-DEMO-01',
      timestampIso: '2026-12-28T09:00:00.000Z',
      payload: { downtimeMinutes: 45 },
    });
    demo.push(b1);
    const mutated: SealedAuditBlock[] = [
      { ...b0, payload: { qty: 1, _simulatedTamper: true } },
      b1,
    ];
    return CryptographicAuditChain.verifyChain(mutated);
  }

  const first = chain[0];
  if (!first) {
    return CryptographicAuditChain.verifyChain(chain);
  }
  const cloned: SealedAuditBlock[] = [
    {
      ...first,
      payload: { ...first.payload, _tamperedField: 'UNAUTHORIZED_EXTERNAL_EDIT' },
    },
    ...chain.slice(1),
  ];
  return CryptographicAuditChain.verifyChain(cloned);
}

/** Computes a live Glass-Box Stock O(1) mathematical proof for a specific SKU from store state. */
export function buildStockProofForSku(
  skuCode: string,
  rawStock: readonly TrustRawRecord[],
  mouvements: readonly TrustRawRecord[]
): ExplainableMathProof {
  const target = normalizeCode(skuCode);
  const found = rawStock.find(
    (s) => normalizeCode(s.ref ?? s.Ref ?? s.code ?? s.id) === target
  );
  const stockInitial = found
    ? toFiniteNumber(found.stockInitial ?? found.stock_initial ?? found.initialStock, 0)
    : 0;

  let totalEntries = 0;
  let totalIssues = 0;
  for (const m of mouvements) {
    if (normalizeCode(m.ref ?? m.Ref ?? m.code_article ?? m.sku) !== target) continue;
    const norm = normalizeType(String(m.type ?? ''));
    const qty = toFiniteNumber(m.quantite ?? m.quantity ?? m.qte, 0);
    if (qty <= 0) continue;
    if (norm === 'ENTREE') totalEntries += qty;
    else if (norm === 'SORTIE') totalIssues += qty;
  }

  return ExplainableMathProofEngine.proveStockBalance({
    skuCode: target || 'SKU',
    stockInitial,
    totalEntries,
    totalIssues,
  });
}

/**
 * Builds the Zero Lock-In standalone HTML Sovereign Vault directly from real SSOT state.
 */
export async function buildAutonomousVaultFromStore(
  input: LiveStoreTrustInput
): Promise<{
  readonly htmlContent: string;
  readonly sha256Checksum: string;
  readonly suggestedFileName: string;
  readonly assetCount: number;
  readonly stockCount: number;
}> {
  const { report } = await sealAndVerifyStoreAuditChain(input.auditEvents);
  const snapshot = buildSystemStateSnapshotFromStore(input);

  // Compute per-machine TCO from corrective interventions
  const tcoByMachine = new Map<string, number>();
  for (const wo of input.correctiveInterventions) {
    const code = normalizeCode(wo.machine ?? wo.code_machine ?? wo.id_machine ?? wo.machine_id);
    if (!code) continue;
    const cost =
      toFiniteNumber(wo.cout_total ?? wo.total_cost, 0) ||
      toFiniteNumber(wo.cout_pdr ?? wo.pdr_cost, 0) + toFiniteNumber(wo.cout_mo, 0);
    tcoByMachine.set(code, (tcoByMachine.get(code) ?? 0) + Math.max(0, cost));
  }

  const assets: VaultAssetSummary[] = input.machines
    .filter((m) => {
      const status = String(m.status ?? m.statut ?? '').toUpperCase();
      return status !== 'ARCHIVEE' && m.is_active !== false;
    })
    .map((m) => {
      const code = normalizeCode(m.id_machine_registered ?? m.id_machine ?? m.code ?? m.id);
      const functionalTag = String(m.functional_location_tag ?? code);
      const designation = String(m.nom ?? m.designation ?? m.name ?? code);
      const zone = String(m.zone ?? m.id_zone_default ?? m.atelier ?? '—');
      const meterHours = toFiniteNumber(m.compteur_actuel ?? m.compteur_heures, 0);
      const healthScore = Math.min(100, Math.max(0, Math.round(toFiniteNumber(m.health_score, 95))));
      return {
        functionalTag,
        designation,
        zone,
        healthScore,
        meterHours,
        totalCostTco: Number((tcoByMachine.get(code) ?? 0).toFixed(2)),
      };
    });

  const balanceBySku = new Map<string, number>();
  for (const item of snapshot.items) {
    balanceBySku.set(item.skuId, item.reportedCurrentStock);
  }

  const stock: VaultStockSummary[] = input.rawStock
    .filter((s) => s.is_active !== false && String(s.statut ?? '').toUpperCase() !== 'ARCHIVE')
    .map((s) => {
      const skuCode = normalizeCode(s.ref ?? s.Ref ?? s.code ?? s.id);
      const rawCrit = String(s.criticite ?? 'B').trim().toUpperCase();
      const criticality: 'A' | 'B' | 'C' =
        rawCrit === 'A' || rawCrit === 'B' || rawCrit === 'C' ? rawCrit : 'B';
      return {
        skuCode,
        nounModifierName: String(s.designation ?? s.name ?? skuCode),
        criticality,
        currentBalance: balanceBySku.get(skuCode) ?? toFiniteNumber(s.stockActuel, 0),
        minThreshold: toFiniteNumber(s.seuil ?? s.seuil_min ?? s.minThreshold, 0),
      };
    });

  const payload: AutonomousVaultPayload = {
    factoryName: input.factoryName?.trim() || 'NEXUS GMAO Factory',
    exportedBy: input.exportedBy?.trim() || 'Administrateur',
    auditChainHeadHash: report.headMerkleTip,
    assets,
    stock,
  };

  const built = await AutonomousHtmlVaultGenerator.buildStandaloneHtml(payload);
  return {
    ...built,
    assetCount: assets.length,
    stockCount: stock.length,
  };
}

/**
 * Generates a real `.xlsx` workbook buffer with live Excel formula cells matching `proof`.
 * Uses lazy-loaded `exceljs` so the main bundle stays lean.
 */
export async function buildLiveExcelProofWorkbook(
  proof: ExplainableMathProof
): Promise<Uint8Array> {
  const ExcelJS = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'NEXUS GMAO Glass-Box Proof Engine';
  wb.created = new Date();

  const sheet = wb.addWorksheet('GlassBox_Proof');
  sheet.columns = [
    { header: 'Variable / Paramètre', key: 'label', width: 38 },
    { header: 'Valeur (Cellule)', key: 'value', width: 20 },
    { header: 'Unité', key: 'unit', width: 14 },
    { header: 'Symbole', key: 'symbol', width: 16 },
    { header: 'Source SSOT', key: 'source', width: 28 },
  ];

  for (const col of ['A1', 'B1', 'C1', 'D1', 'E1']) {
    sheet.getCell(col).font = { bold: true };
  }

  // Place variables starting at row 2 so B2, B3, B4, B5 align 1:1 with proof.excelFormulaEn
  for (const v of proof.variables) {
    sheet.addRow({
      label: v.labelAr,
      value: v.value,
      unit: v.unit,
      symbol: v.symbol,
      source: v.sourceRecordRef,
    });
  }

  const resultRowIdx = proof.variables.length + 3;
  const formulaBody = proof.excelFormulaEn.startsWith('=')
    ? proof.excelFormulaEn.slice(1)
    : proof.excelFormulaEn;

  sheet.getCell(`A${resultRowIdx}`).value = `Résultat calculé (${proof.metricCode})`;
  sheet.getCell(`A${resultRowIdx}`).font = { bold: true };
  sheet.getCell(`B${resultRowIdx}`).value = {
    formula: formulaBody,
    result: proof.computedValue,
  };
  sheet.getCell(`B${resultRowIdx}`).font = { bold: true };
  sheet.getCell(`C${resultRowIdx}`).value = proof.symbolicFormula;

  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}
