import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { ExplainableMathProofEngine } from '../../domain/trust/ExplainableMathProofEngine';
import {
  CryptographicAuditChain,
  type SealedAuditBlock,
} from '../../infrastructure/security/CryptographicAuditChain';
import {
  SystemSelfDiagnosticEngine,
  type SystemStateSnapshotForAudit,
} from '../../domain/trust/SystemSelfDiagnosticEngine';
import {
  PhysicalPresenceVerifier,
  type FieldExecutionClaim,
} from '../../domain/trust/PhysicalPresenceVerifier';
import {
  AutonomousHtmlVaultGenerator,
  type AutonomousVaultPayload,
} from '../../infrastructure/vault/AutonomousHtmlVaultGenerator';
import {
  buildAutonomousVaultFromStore,
  buildStockProofForSku,
  runLiveStoreDiagnostic,
  sealAndVerifyStoreAuditChain,
  simulateIsolatedTamperOnChain,
} from '../../application/services/trust/ZeroTrustAuditAdapter';

describe('1. ExplainableMathProofEngine — Glass-Box Determinism & Formula Parity', () => {
  it('Property: Stock O(1) proof matches algebraic identity and binds exact Excel cells', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 3, maxLength: 12 }),
        fc.double({ min: 0, max: 10_000, noNaN: true }),
        fc.double({ min: 0, max: 50_000, noNaN: true }),
        fc.double({ min: 0, max: 30_000, noNaN: true }),
        (skuCode, stockInitial, totalEntries, totalIssues) => {
          const proof = ExplainableMathProofEngine.proveStockBalance({
            skuCode,
            stockInitial,
            totalEntries,
            totalIssues,
          });

          const expected = Number((stockInitial + totalEntries - totalIssues).toFixed(4));
          expect(proof.computedValue).toBeCloseTo(expected, 4);
          expect(proof.excelFormulaEn).toBe('=B2+B3-B4');
          expect(proof.excelFormulaFr).toBe('=B2+B3-B4');
          expect(proof.variables.map((v) => v.excelCell)).toEqual(['B2', 'B3', 'B4']);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('produces valid EN/FR Excel formulas and bounded [0,1] risk for Weibull proof', () => {
    const proof = ExplainableMathProofEngine.proveWeibullConditionalRisk({
      assetTag: 'MAC01-PWR-M01',
      beta: 2.8,
      etaHours: 4000,
      currentAgeHours: 3200,
      horizonDeltaHours: 500,
    });

    expect(proof.computedValue).toBeGreaterThan(0);
    expect(proof.computedValue).toBeLessThanOrEqual(1);
    expect(proof.excelFormulaEn).toBe('=1-EXP(POWER(B4/B3,B2)-POWER((B4+B5)/B3,B2))');
    expect(proof.excelFormulaFr).toBe('=1-EXP(PUISSANCE(B4/B3;B2)-PUISSANCE((B4+B5)/B3;B2))');
  });

  it('weights Safety 2x higher than Production in Dynamic RPN proof', () => {
    const highSafety = ExplainableMathProofEngine.proveDynamicRpn({
      workOrderId: 'WO-101',
      safetyImpact: 5,
      productionImpact: 1,
      probability: 4,
    });
    const highProd = ExplainableMathProofEngine.proveDynamicRpn({
      workOrderId: 'WO-102',
      safetyImpact: 1,
      productionImpact: 5,
      probability: 4,
    });

    // (5*2 + 1)*4 = 44 vs (1*2 + 5)*4 = 28
    expect(highSafety.computedValue).toBe(44);
    expect(highProd.computedValue).toBe(28);
    expect(highSafety.computedValue).toBeGreaterThan(highProd.computedValue);
  });
});

describe('2. CryptographicAuditChain — Tamper-Evident SHA-256 Forensics', () => {
  it('Property: Canonical JSON serialization is 100% invariant to object key insertion order', () => {
    fc.assert(
      fc.property(fc.string(), fc.integer(), fc.boolean(), (strVal, numVal, boolVal) => {
        const objA = { z: strVal, a: numVal, m: { b: boolVal, a: 1 } };
        const objB = { a: numVal, m: { a: 1, b: boolVal }, z: strVal };

        expect(CryptographicAuditChain.canonicalize(objA)).toBe(
          CryptographicAuditChain.canonicalize(objB)
        );
      }),
      { numRuns: 100 }
    );
  });

  it('seals a valid multi-block chain and detects payload mutation, deleted blocks, and broken links', async () => {
    const chain: SealedAuditBlock[] = [];

    const b0 = await CryptographicAuditChain.appendBlock(chain, {
      eventId: 'EVT-001',
      actorId: 'ADMIN-01',
      actionType: 'STOCK_ISSUE',
      entityRef: 'SKU-6205',
      timestampIso: '2026-12-28T08:00:00.000Z',
      payload: { qty: 4, wo: 'BT-900' },
    });
    chain.push(b0);

    const b1 = await CryptographicAuditChain.appendBlock(chain, {
      eventId: 'EVT-002',
      actorId: 'TECH-03',
      actionType: 'LOTO_CONSIGNE',
      entityRef: 'MAC01-PWR-M01',
      timestampIso: '2026-12-28T09:15:00.000Z',
      payload: { padlockId: 'LOCK-77', vatVerified: true },
    });
    chain.push(b1);

    const b2 = await CryptographicAuditChain.appendBlock(chain, {
      eventId: 'EVT-003',
      actorId: 'SUPERVISOR-01',
      actionType: 'WO_CLOTURE',
      entityRef: 'BT-900',
      timestampIso: '2026-12-28T11:30:00.000Z',
      payload: { downtimeMinutes: 135 },
    });
    chain.push(b2);

    // 1. Intact chain passes
    const intactReport = await CryptographicAuditChain.verifyChain(chain);
    expect(intactReport.isIntact).toBe(true);
    expect(intactReport.totalBlocksChecked).toBe(3);
    expect(intactReport.failureReason).toBe('NONE');

    // 2. Silent payload mutation in block 0
    const mutatedPayloadChain: SealedAuditBlock[] = [
      { ...b0, payload: { qty: 1, wo: 'BT-900' } },
      b1,
      b2,
    ];
    const mutatedReport = await CryptographicAuditChain.verifyChain(mutatedPayloadChain);
    expect(mutatedReport.isIntact).toBe(false);
    expect(mutatedReport.tamperedSequenceIndex).toBe(0);
    expect(mutatedReport.tamperedEventId).toBe('EVT-001');
    expect(mutatedReport.failureReason).toBe('PAYLOAD_MUTATED');

    // 3. Middle block deletion
    const deletedMiddleChain: SealedAuditBlock[] = [b0, b2];
    const gapReport = await CryptographicAuditChain.verifyChain(deletedMiddleChain);
    expect(gapReport.isIntact).toBe(false);
    expect(gapReport.tamperedEventId).toBe('EVT-003');
    expect(gapReport.failureReason).toBe('SEQUENCE_GAP');

    // 4. Broken previous hash link in block 1
    const brokenLinkChain: SealedAuditBlock[] = [
      b0,
      {
        ...b1,
        previousHash: 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
      },
      b2,
    ];
    const linkReport = await CryptographicAuditChain.verifyChain(brokenLinkChain);
    expect(linkReport.isIntact).toBe(false);
    expect(linkReport.tamperedSequenceIndex).toBe(1);
    expect(linkReport.failureReason).toBe('BROKEN_PREV_LINK');
  });
});

describe('3. SystemSelfDiagnosticEngine — Live Invariant & Zero-Drift Verification', () => {
  const cleanSnapshot: SystemStateSnapshotForAudit = {
    items: [{ skuId: 'SKU-ROUL-6205', stockInitial: 10, reportedCurrentStock: 13 }],
    movements: [
      { movementId: 'MOV-1', skuId: 'SKU-ROUL-6205', direction: 'ENTREE', quantity: 5 },
      { movementId: 'MOV-2', skuId: 'SKU-ROUL-6205', direction: 'SORTIE', quantity: 2 },
    ],
    machines: [
      { machineId: 'LINE-PACK-01', parentLineId: null },
      { machineId: 'MAC-FILLER-01', parentLineId: 'LINE-PACK-01' },
    ],
    workOrders: [
      {
        workOrderId: 'BT-2026-01',
        machineId: 'MAC-FILLER-01',
        status: 'CLOTURE',
        requiresLoto: true,
        lotoDeconsigneVerified: true,
        lotoBreakLockOverrideByAdmin: false,
      },
    ],
  };

  it('issues a passing cryptographic certificate on a mathematically sound state', async () => {
    const cert = await SystemSelfDiagnosticEngine.runFullAudit(cleanSnapshot);

    expect(cert.allPassed).toBe(true);
    expect(cert.certificateId).toMatch(/^CERT-NEXUS-[0-9A-F]{12}$/);
    expect(cert.verificationDigestHex).toHaveLength(64);
    expect(cert.checks.every((c) => c.passed)).toBe(true);
  });

  it('catches O(1) stock drift, orphan references, illegal LOTO closures, and asset cycles', async () => {
    const corruptedSnapshot: SystemStateSnapshotForAudit = {
      items: [{ skuId: 'SKU-ROUL-6205', stockInitial: 10, reportedCurrentStock: 99 }],
      movements: [
        { movementId: 'MOV-ORPHAN', skuId: 'SKU-GHOST', direction: 'SORTIE', quantity: 3 },
      ],
      machines: [
        { machineId: 'MAC-A', parentLineId: 'MAC-B' },
        { machineId: 'MAC-B', parentLineId: 'MAC-A' },
      ],
      workOrders: [
        {
          workOrderId: 'BT-UNSAFE',
          machineId: 'MAC-A',
          status: 'CLOTURE',
          requiresLoto: true,
          lotoDeconsigneVerified: false,
          lotoBreakLockOverrideByAdmin: false,
        },
      ],
    };

    const cert = await SystemSelfDiagnosticEngine.runFullAudit(corruptedSnapshot);
    expect(cert.allPassed).toBe(false);

    const byCode = new Map(cert.checks.map((c) => [c.code, c]));
    expect(byCode.get('INV_01_STOCK_ZERO_DRIFT')?.passed).toBe(false);
    expect(byCode.get('INV_02_REFERENTIAL_INTEGRITY')?.passed).toBe(false);
    expect(byCode.get('INV_03_LOTO_SAFETY_CLOSURE')?.passed).toBe(false);
    expect(byCode.get('INV_04_ASSET_HIERARCHY_ACYCLIC')?.passed).toBe(false);
  });
});

describe('4. PhysicalPresenceVerifier — Anti Pencil-Whipping & HMAC QR Guard', () => {
  const secret = 'FACTORY_MASTER_HMAC_KEY_2026';
  const assetTag = 'MAC01-HYDR-P01';

  it('approves legitimate live-camera execution with valid HMAC QR and realistic duration', async () => {
    const validQr = await PhysicalPresenceVerifier.generateSignedAssetQrPayload(assetTag, secret);
    const startMs = Date.UTC(2026, 11, 28, 10, 0, 0);
    const endMs = startMs + 38 * 60_000;

    const claim: FieldExecutionClaim = {
      workOrderId: 'PM-880',
      expectedAssetTag: assetTag,
      scannedQrToken: validQr,
      captureSource: 'LIVE_CAMERA_STREAM',
      checkInEpochMs: startMs,
      checkOutEpochMs: endMs,
      standardDurationMinutes: 45,
      photoSha256Hex: 'a1b2c3d4e5f600112233445566778899aabbccddeeff00112233445566778899',
      previouslyUsedPhotoHashes: new Set(),
    };

    const verdict = await PhysicalPresenceVerifier.verifyExecution(claim, secret);
    expect(verdict.trusted).toBe(true);
    expect(verdict.trustScore).toBe(100);
    expect(verdict.anomalies).toHaveLength(0);
    expect(verdict.requiresSupervisorReview).toBe(false);
  });

  it('flags forged QR, gallery upload, recycled photo, and 30-second pencil-whipping', async () => {
    const reusedHash = 'deadbeef00000000000000000000000000000000000000000000000000000000';
    const startMs = Date.UTC(2026, 11, 28, 14, 0, 0);

    const fraudulentClaim: FieldExecutionClaim = {
      workOrderId: 'PM-881',
      expectedAssetTag: assetTag,
      scannedQrToken: `${assetTag}|FORGED0000000000`,
      captureSource: 'FILE_PICKER_GALLERY',
      checkInEpochMs: startMs,
      checkOutEpochMs: startMs + 30_000,
      standardDurationMinutes: 60,
      photoSha256Hex: reusedHash,
      previouslyUsedPhotoHashes: new Set([reusedHash]),
    };

    const verdict = await PhysicalPresenceVerifier.verifyExecution(fraudulentClaim, secret);
    expect(verdict.trusted).toBe(false);
    expect(verdict.trustScore).toBe(0);
    expect(verdict.requiresSupervisorReview).toBe(true);
    expect(verdict.anomalies).toEqual(
      expect.arrayContaining([
        'INVALID_ASSET_QR_SIGNATURE',
        'GALLERY_UPLOAD_REJECTED',
        'DUPLICATE_EVIDENCE_IMAGE_HASH',
        'IMPOSSIBLE_EXECUTION_SPEED',
      ])
    );
  });

  it('detects device clock rollback tampering immediately', async () => {
    const validQr = await PhysicalPresenceVerifier.generateSignedAssetQrPayload(assetTag, secret);
    const verdict = await PhysicalPresenceVerifier.verifyExecution(
      {
        workOrderId: 'PM-882',
        expectedAssetTag: assetTag,
        scannedQrToken: validQr,
        captureSource: 'LIVE_CAMERA_STREAM',
        checkInEpochMs: 2_000_000,
        checkOutEpochMs: 1_900_000,
        standardDurationMinutes: 30,
        photoSha256Hex: 'unique_hash_999',
        previouslyUsedPhotoHashes: new Set(),
      },
      secret
    );

    expect(verdict.anomalies).toContain('CLOCK_ROLLBACK_DETECTED');
    expect(verdict.trusted).toBe(false);
  });
});

describe('5. AutonomousHtmlVaultGenerator — Zero Lock-In & XSS Hardening', () => {
  it('generates a self-contained offline HTML vault with SHA-256 seal and neutralizes XSS payloads', async () => {
    const maliciousPayload: AutonomousVaultPayload = {
      factoryName: 'مصنع الأطلس <script>alert("pwned")</script>',
      exportedBy: 'Admin "Root"',
      auditChainHeadHash: 'abc123def456',
      assets: [
        {
          functionalTag: 'MAC01-PWR-M01',
          designation: 'محرك رئيسي <img src=x onerror=alert(1)>',
          zone: 'الورشة أ',
          healthScore: 92,
          meterHours: 4120,
          totalCostTco: 18450.5,
        },
      ],
      stock: [
        {
          skuCode: 'PDR-009',
          nounModifierName: 'ROULEMENT, A BILLES, 6205',
          criticality: 'A',
          currentBalance: 2,
          minThreshold: 5,
        },
      ],
    };

    const vault = await AutonomousHtmlVaultGenerator.buildStandaloneHtml(maliciousPayload);
    expect(vault.sha256Checksum).toHaveLength(64);
    expect(vault.suggestedFileName).toMatch(/^NEXUS_SOVEREIGN_VAULT_\d{4}-\d{2}-\d{2}\.html$/);

    // 1. Neutralizes injected XSS script and img tags
    expect(vault.htmlContent).not.toContain('<script>alert("pwned")</script>');
    expect(vault.htmlContent).not.toContain('<img src=x onerror=alert(1)>');
    expect(vault.htmlContent).toContain('&lt;script&gt;alert(&quot;pwned&quot;)&lt;/script&gt;');
    expect(vault.htmlContent).toContain('&lt;img src=x onerror=alert(1)&gt;');

    // 2. Embeds SHA-256 seal, highlights low stock row, and uses zero external URLs
    expect(vault.htmlContent).toContain(vault.sha256Checksum);
    expect(vault.htmlContent).toContain('<tr class="low">');
    expect(vault.htmlContent).not.toMatch(/https?:\/\//i);
  });
});

describe('6. ZeroTrustAuditAdapter — Live SSOT Integration & Empty Factory Invariant', () => {
  it('passes cleanly on Empty Factory state (0 records) without injecting synthetic data', async () => {
    const cert = await runLiveStoreDiagnostic({
      rawStock: [],
      mouvements: [],
      machines: [],
      correctiveInterventions: [],
    });
    expect(cert.allPassed).toBe(true);

    const vault = await buildAutonomousVaultFromStore({
      rawStock: [],
      mouvements: [],
      machines: [],
      correctiveInterventions: [],
      auditEvents: [],
    });
    expect(vault.assetCount).toBe(0);
    expect(vault.stockCount).toBe(0);
    expect(vault.sha256Checksum).toHaveLength(64);
  });

  it('seals live audit events, detects simulated tamper on clone, and computes SKU proof from movements', async () => {
    const { chain, report } = await sealAndVerifyStoreAuditChain([
      {
        id: 'AUD-10',
        ts: '2026-12-28T08:00:00Z',
        actorId: 'ADMIN',
        actionType: 'STOCK_INITIAL_CHANGED',
        entityType: 'STOCK',
        entityId: 'SKU-6205',
      },
      {
        id: 'AUD-11',
        ts: '2026-12-28T09:00:00Z',
        actorId: 'ADMIN',
        actionType: 'PO_RECEIVED',
        entityType: 'PO',
        entityId: 'PO-01',
      },
    ]);
    expect(report.isIntact).toBe(true);
    expect(chain).toHaveLength(2);

    const tampered = await simulateIsolatedTamperOnChain(chain);
    expect(tampered.isIntact).toBe(false);
    expect(tampered.failureReason).toBe('PAYLOAD_MUTATED');

    const proof = buildStockProofForSku(
      'SKU-6205',
      [{ ref: 'SKU-6205', stockInitial: 10 }],
      [
        { id: 'M1', ref: 'SKU-6205', type: 'Entrée', quantite: 6 },
        { id: 'M2', ref: 'SKU-6205', type: 'Sortie Interne', quantite: 4 },
        { id: 'M3', ref: 'SKU-6205', type: 'Commande', quantite: 20 },
      ]
    );
    expect(proof.computedValue).toBe(12);
    expect(proof.excelFormulaEn).toBe('=B2+B3-B4');
  });
});
