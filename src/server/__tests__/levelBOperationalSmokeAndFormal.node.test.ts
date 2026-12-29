import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import fc from 'fast-check';
import { createGmaoApiApp } from '../../../server.ts';
import { pbkdf2Sha256Hex, randomBytesHex } from '../../core/security/nativeCrypto.ts';
import { FiniteStateModelChecker } from '../../core/formal/FiniteStateModelChecker.ts';
import { AssetDependencyGraphEngine } from '../../domain/graph/AssetDependencyGraphEngine.ts';
import {
  canCloseWorkOrderWithLoto,
  canStartWorkWithLoto,
  type LotoStatus,
} from '../../domain/corrective/lotoService.ts';
import { validateProjectedLotoInvariant } from '../lotoInvariantGuard.ts';
import {
  fetchNexusFieldSnapshot,
  loginToNexusHost,
  pushNexusFieldReturn,
} from '../../../solo-field-ledger/src/platform/nexusLanClient.ts';
import type { FieldLedgerReturnPayloadV1 } from '../../../solo-field-ledger/src/domain/soloNexusBridge.ts';

function makePbkdf2Hash(plainPassword: string): string {
  const salt = randomBytesHex(16);
  const iterations = 10_000;
  const derived = pbkdf2Sha256Hex(plainPassword, salt, iterations, 32);
  return `pbkdf2:v1:${salt}:${iterations}:${derived}`;
}

async function startServer(app: ReturnType<typeof createGmaoApiApp>['app']) {
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const port = (server.address() as AddressInfo).port;
  return {
    server,
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

// ---------------------------------------------------------------------------
// 1. GRAND MASTER FORMAL MODEL CHECKING (TLA+-style BFS on WO × LOTO × Stock)
// ---------------------------------------------------------------------------
type CoupledWoStatus = 'DEMANDE' | 'BT_PLANIFIE' | 'EN_COURS' | 'EN_ATTENTE_PDR' | 'CLOTURE' | 'ANNULE';
type CoupledAction =
  | 'PLAN'
  | 'CONSIGN_LOTO'
  | 'START_WORK'
  | 'HOLD_PDR'
  | 'RESUME_WORK'
  | 'ISSUE_STOCK_ONCE'
  | 'DECONSIGN_LOTO'
  | 'CLOSE_BT'
  | 'CANCEL_BT';

interface CoupledSafetyState {
  readonly woStatus: CoupledWoStatus;
  readonly requiresLoto: boolean;
  readonly lotoStatus: LotoStatus;
  readonly stockIssuedCount: number;
}

test('Grand Master Formal Verification: exhaustive BFS proves zero deadlocks, zero LOTO safety breaches, and zero double stock deduction', () => {
  const serialize = (s: CoupledSafetyState) =>
    `${s.woStatus}|${s.requiresLoto ? 1 : 0}|${s.lotoStatus}|${s.stockIssuedCount}`;

  const isTerminal = (s: CoupledSafetyState) =>
    s.woStatus === 'CLOTURE' || s.woStatus === 'ANNULE';

  const safeTransitions = [
    {
      action: 'PLAN' as CoupledAction,
      guard: (s: CoupledSafetyState) => s.woStatus === 'DEMANDE',
      apply: (s: CoupledSafetyState) => ({ ...s, woStatus: 'BT_PLANIFIE' as const }),
    },
    {
      action: 'CONSIGN_LOTO' as CoupledAction,
      guard: (s: CoupledSafetyState) =>
        !isTerminal(s) &&
        s.requiresLoto &&
        (s.lotoStatus === 'ATTENTE_CONSIGNATION' || s.lotoStatus === 'DECONSIGNE'),
      apply: (s: CoupledSafetyState) => ({ ...s, lotoStatus: 'CONSIGNE' as const }),
    },
    {
      action: 'START_WORK' as CoupledAction,
      guard: (s: CoupledSafetyState) =>
        (s.woStatus === 'BT_PLANIFIE' || s.woStatus === 'EN_ATTENTE_PDR') &&
        canStartWorkWithLoto({ requires_loto: s.requiresLoto, loto_status: s.lotoStatus }).valid,
      apply: (s: CoupledSafetyState) => ({ ...s, woStatus: 'EN_COURS' as const }),
    },
    {
      action: 'HOLD_PDR' as CoupledAction,
      guard: (s: CoupledSafetyState) => s.woStatus === 'EN_COURS',
      apply: (s: CoupledSafetyState) => ({ ...s, woStatus: 'EN_ATTENTE_PDR' as const }),
    },
    {
      action: 'ISSUE_STOCK_ONCE' as CoupledAction,
      guard: (s: CoupledSafetyState) => s.woStatus === 'EN_COURS' && s.stockIssuedCount === 0,
      apply: (s: CoupledSafetyState) => ({ ...s, stockIssuedCount: s.stockIssuedCount + 1 }),
    },
    {
      action: 'DECONSIGN_LOTO' as CoupledAction,
      guard: (s: CoupledSafetyState) =>
        !isTerminal(s) && s.woStatus !== 'EN_COURS' && s.requiresLoto && s.lotoStatus === 'CONSIGNE',
      apply: (s: CoupledSafetyState) => ({ ...s, lotoStatus: 'DECONSIGNE' as const }),
    },
    {
      action: 'CLOSE_BT' as CoupledAction,
      guard: (s: CoupledSafetyState) =>
        (s.woStatus === 'BT_PLANIFIE' || s.woStatus === 'EN_COURS' || s.woStatus === 'EN_ATTENTE_PDR') &&
        canCloseWorkOrderWithLoto({ requires_loto: s.requiresLoto, loto_status: s.lotoStatus }).valid,
      apply: (s: CoupledSafetyState) => ({ ...s, woStatus: 'CLOTURE' as const }),
    },
    {
      action: 'CANCEL_BT' as CoupledAction,
      guard: (s: CoupledSafetyState) =>
        !isTerminal(s) && (!s.requiresLoto || s.lotoStatus !== 'CONSIGNE'),
      apply: (s: CoupledSafetyState) => ({ ...s, woStatus: 'ANNULE' as const }),
    },
  ];

  const invariants = [
    {
      code: 'NO_CLOSURE_WITH_ACTIVE_LOTO',
      description: 'A LOTO-required BT can never reach CLOTURE unless lotoStatus === DECONSIGNE',
      predicate: (s: CoupledSafetyState) =>
        !(s.woStatus === 'CLOTURE' && s.requiresLoto && s.lotoStatus !== 'DECONSIGNE'),
    },
    {
      code: 'NO_WORK_WITHOUT_ISOLATION',
      description: 'A LOTO-required BT can never be EN_COURS unless lotoStatus === CONSIGNE',
      predicate: (s: CoupledSafetyState) =>
        !(s.woStatus === 'EN_COURS' && s.requiresLoto && s.lotoStatus !== 'CONSIGNE'),
    },
    {
      code: 'NO_DOUBLE_STOCK_DEDUCTION',
      description: 'Stock issuance count per work order must never exceed 1',
      predicate: (s: CoupledSafetyState) => s.stockIssuedCount <= 1,
    },
  ];

  const initialStates: CoupledSafetyState[] = [
    { woStatus: 'DEMANDE', requiresLoto: true, lotoStatus: 'ATTENTE_CONSIGNATION', stockIssuedCount: 0 },
    { woStatus: 'DEMANDE', requiresLoto: false, lotoStatus: 'NON_REQUIS', stockIssuedCount: 0 },
  ];

  const report = FiniteStateModelChecker.verify({
    initialStates,
    serializeState: serialize,
    isTerminalState: isTerminal,
    transitions: safeTransitions,
    invariants,
  });

  assert.equal(report.verified, true, `Unexpected violation: ${report.violatedInvariantCode}`);
  assert.equal(report.deadlockedStates.length, 0);
  assert.equal(report.violatedInvariantCode, null);
  assert.ok(report.exploredStatesCount >= 16);

  // Fault-injection proof: removing LOTO guard from CLOSE_BT must emit a minimal counterexample trace
  const faultyTransitions = safeTransitions.map((tr) =>
    tr.action === 'CLOSE_BT'
      ? {
          ...tr,
          guard: (s: CoupledSafetyState) => s.woStatus === 'EN_COURS',
        }
      : tr
  );
  const faultyReport = FiniteStateModelChecker.verify({
    initialStates: [initialStates[0]],
    serializeState: serialize,
    isTerminalState: isTerminal,
    transitions: faultyTransitions,
    invariants,
  });
  assert.equal(faultyReport.verified, false);
  assert.equal(faultyReport.violatedInvariantCode, 'NO_CLOSURE_WITH_ACTIVE_LOTO');
  assert.ok(Array.isArray(faultyReport.counterexampleTrace) && faultyReport.counterexampleTrace.includes('CLOSE_BT'));
});

// ---------------------------------------------------------------------------
// 2. GRAND MASTER PROPERTY-BASED PROOFS (fast-check) ON LOTO & BLAST RADIUS
// ---------------------------------------------------------------------------
test('Grand Master PBT (fast-check): server LOTO invariant guard and IEC 81346 blast radius hold universally', () => {
  const nonReleasedLotoStatus = fc.constantFrom('ATTENTE_CONSIGNATION', 'CONSIGNE', 'PENDING', 'LOCKED', '');
  const closureStatus = fc.constantFrom('CLOTURE', 'CLÔTURÉ', 'CLOSED', 'TERMINE');

  // Property A: Closing any LOTO-required BT whose padlock is not DECONSIGNE is ALWAYS rejected
  fc.assert(
    fc.property(
      fc.string({ minLength: 1, maxLength: 12 }),
      nonReleasedLotoStatus,
      closureStatus,
      (idSuffix, lotoStatus, targetClosure) => {
        const id = `BT-PBT-${idSuffix}`;
        const prev = [
          {
            id,
            num_bt: id,
            statut: 'EN_COURS',
            requires_loto: true,
            loto_status: lotoStatus || 'CONSIGNE',
          },
        ];
        const next = [
          {
            id,
            num_bt: id,
            statut: targetClosure,
            requires_loto: true,
            loto_status: lotoStatus || 'CONSIGNE',
          },
        ];
        const result = validateProjectedLotoInvariant({
          previousCorrective: prev,
          nextCorrective: next,
        });
        assert.equal(result.valid, false);
        assert.equal(result.violations[0]?.rule, 'LOTO_CLOSURE_BLOCKED');
      }
    ),
    { numRuns: 100 }
  );

  // Property B: Stripping requires_loto while actively CONSIGNE is ALWAYS blocked as LOTO_ACTIVE_LOCK_BYPASS
  fc.assert(
    fc.property(fc.string({ minLength: 1, maxLength: 12 }), (idSuffix) => {
      const id = `BT-STRIP-${idSuffix}`;
      const prev = [
        {
          id,
          num_bt: id,
          statut: 'EN_COURS',
          requires_loto: true,
          loto_status: 'CONSIGNE',
        },
      ];
      const next = [
        {
          id,
          num_bt: id,
          statut: 'CLOTURE',
          requires_loto: false,
          loto_status: 'NON_REQUIS',
        },
      ];
      const result = validateProjectedLotoInvariant({
        previousCorrective: prev,
        nextCorrective: next,
      });
      assert.equal(result.valid, false);
      assert.equal(result.violations[0]?.rule, 'LOTO_ACTIVE_LOCK_BYPASS');
    }),
    { numRuns: 60 }
  );

  // Property C: Diamond-safe IEC 81346 Blast Radius monotonicity (never includes isolated node, covers all downstream)
  fc.assert(
    fc.property(
      fc.uniqueArray(fc.stringMatching(/^[A-Z]{2,4}-[0-9]{2}$/), { minLength: 4, maxLength: 7 }),
      (tags) => {
        const [root, b1, b2, leaf, ...rest] = tags;
        const edges = [
          { providerTag: root, consumerTag: b1, medium: 'ELECTRICAL' as const },
          { providerTag: root, consumerTag: b2, medium: 'PNEUMATIC' as const },
          { providerTag: b1, consumerTag: leaf, medium: 'ELECTRICAL' as const },
          { providerTag: b2, consumerTag: leaf, medium: 'PNEUMATIC' as const },
          ...rest.map((extra, idx) => ({
            providerTag: idx === 0 ? leaf : rest[idx - 1],
            consumerTag: extra,
            medium: 'HYDRAULIC' as const,
          })),
        ];
        const engine = new AssetDependencyGraphEngine(edges);
        const report = engine.computeLotoBlastRadius(root);

        assert.equal(report.isolatedTag, root);
        assert.equal(report.transitivelyImpacted.includes(root), false);
        assert.equal(report.totalImpactedCount, tags.length - 1);
        assert.equal(new Set(report.transitivelyImpacted).size, report.transitivelyImpacted.length);
        for (const downstream of tags.slice(1)) {
          assert.ok(report.transitivelyImpacted.includes(downstream));
        }
      }
    ),
    { numRuns: 50 }
  );
});

// ---------------------------------------------------------------------------
// 3. END-TO-END LEVEL B OPERATIONAL SMOKE PROOF (LAN + Field Ledger + LOTO + Backup + Restart)
// ---------------------------------------------------------------------------
test('Level B Operational Proof: Coordinator + Technician Field-Ledger LAN sync, IEC 81346 Blast Radius, 4-vector Server LOTO Interlock, Scheduled VACUUM INTO Backup, Audit Chain & Restart Durability', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-levelb-smoke-'));
  const adminPass = 'CoordSmoke#2026';
  const techPass = 'TechSmoke#2026';

  const instance1 = createGmaoApiApp({
    dataDir: tmpDir,
    storageEngine: 'sqlite',
    isProduction: false,
    initialState: {
      users: [
        {
          id: 'USR-COORD',
          username: 'coord-smoke',
          nom: 'Youssef Coordinateur',
          role: 'ADMIN',
          is_active: true,
          passwordHash: makePbkdf2Hash(adminPass),
        },
        {
          id: 'TECH-SMOKE-01',
          username: 'tech-smoke',
          nom: 'Karim Terrain',
          role: 'TECHNICIEN',
          is_active: true,
          passwordHash: makePbkdf2Hash(techPass),
        },
      ],
      technicians: [
        {
          id_technician: 'TECH-SMOKE-01',
          id: 'TECH-SMOKE-01',
          nom: 'Karim Terrain',
          specialite: 'Électromécanique',
          is_active: true,
        },
      ],
      zones: [
        { id_zone: 'Z-UTIL', code: 'Z-UTIL', nom: 'Centrale Utilités & Air Comprimé' },
      ],
      machines: [
        {
          id_machine_registered: 'M-COMP-01',
          code: 'COMP-01',
          nom: 'Compresseur Vis Principal 01',
          id_zone_default: 'Z-UTIL',
          compteur_actuel: 1500,
          status: 'ACTIF',
          criticite: 'CRITIQUE',
        },
        {
          id_machine_registered: 'M-PRESS-02',
          code: 'PRESS-02',
          nom: 'Presse Pneumatique 02',
          id_zone_default: 'Z-UTIL',
          compteur_actuel: 800,
          status: 'ACTIF',
        },
        {
          id_machine_registered: 'M-CONV-03',
          code: 'CONV-03',
          nom: 'Convoyeur Sortie 03',
          id_zone_default: 'Z-UTIL',
          compteur_actuel: 650,
          status: 'ACTIF',
        },
      ],
      rawStock: [
        {
          ref: 'PDR-ROUL-6205',
          designation: 'Roulement 6205-2RS SKF',
          stockInitial: 10,
          stockMin: 3,
          prixUnitaire: 18.5,
          categorie: 'Mécanique',
        },
      ],
      mouvements: [],
      sortieDemands: [],
      preventiveExecutions: [],
      correctiveInterventions: [
        {
          id: 'BT-LOTO-001',
          num_bt: 'BT-LOTO-001',
          code_machine: 'COMP-01',
          machine: 'Compresseur Vis Principal 01',
          anomalie: 'Surchauffe palier moteur principal',
          action_realisee: 'Remplacement roulement + contrôle alignement',
          statut: 'EN_COURS',
          action_fermee: 'NON',
          requires_loto: true,
          loto_status: 'CONSIGNE',
          loto: {
            required: true,
            status: 'CONSIGNE',
            energy_types: ['ELECTRIQUE', 'PNEUMATIQUE'],
            num_cadenas: 'CAD-EL-401',
            vat_verified: true,
            consignateur_id: 'USR-COORD',
            consignateur_name: 'Youssef Coordinateur',
          },
          date_ouverture: '2026-12-29',
        },
      ],
    },
  });

  const started1 = await startServer(instance1.app);
  let activeCleanup: Array<() => Promise<void> | void> = [
    () => started1.close(),
    () => instance1.cleanup(),
  ];

  t.after(async () => {
    for (const fn of activeCleanup) {
      await fn();
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // ── PHASE A: Technician + Coordinator LAN & Field-Ledger Return Cycle ────
  const [adminLogin, techLogin] = await Promise.all([
    loginToNexusHost({ hostUrl: started1.baseUrl, identifier: 'coord-smoke', password: adminPass }),
    loginToNexusHost({ hostUrl: started1.baseUrl, identifier: 'tech-smoke', password: techPass }),
  ]);
  assert.equal(adminLogin.ok, true, adminLogin.error ?? 'Admin login failed');
  assert.equal(techLogin.ok, true, techLogin.error ?? 'Technician login failed');

  const adminHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${adminLogin.data!.token}`,
    'X-GMAO-SESSION': adminLogin.data!.token,
  };

  // Technician pulls live snapshot from Host SQLite
  const fieldSnapshot = await fetchNexusFieldSnapshot({
    hostUrl: started1.baseUrl,
    token: techLogin.data!.token,
  });
  assert.equal(fieldSnapshot.ok, true);
  assert.equal(fieldSnapshot.data?.payload.machines?.length, 3);
  assert.equal(fieldSnapshot.data?.payload.spareParts?.length, 1);

  // Technician pushes offline Field-Ledger return (meter update + corrective note + stock sortie)
  const techReturnEnvelope: FieldLedgerReturnPayloadV1 = {
    schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
    envelopeId: 'env-levelb-tech-001',
    exportedAt: '2026-12-29T08:00:00.000Z',
    source: 'FIELD_LEDGER',
    operator: {
      fullName: 'Karim Terrain',
      employeeId: 'TECH-SMOKE-01',
      role: 'TECHNICIEN',
    },
    zones: [],
    machines: [
      {
        id: 'M-COMP-01',
        code: 'COMP-01',
        name: 'Compresseur Vis Principal 01',
        operatingHours: 1540,
      },
    ],
    records: [
      {
        id: 'rec-field-002',
        refNumber: 'BT-FL-PRESS-02',
        machineId: 'M-PRESS-02',
        machineCode: 'PRESS-02',
        type: 'corrective',
        date: '2026-12-29',
        title: 'Fuite raccord pneumatique Presse 02',
        status: 'Opérationnel',
        technician: 'Karim Terrain',
        summary: 'Serrage et remplacement joint',
      },
    ],
    stockMovements: [
      {
        id: 'mov-levelb-001',
        sku: 'PDR-ROUL-6205',
        kind: 'SORTIE',
        delta: -2,
        actor: 'Karim Terrain',
        reason: 'Sortie terrain COMP-01',
        machineCode: 'COMP-01',
        timestamp: '2026-12-29T08:00:00.000Z',
      },
    ],
  };

  const push1 = await pushNexusFieldReturn({
    hostUrl: started1.baseUrl,
    token: techLogin.data!.token,
    payload: techReturnEnvelope,
  });
  assert.equal(push1.kind, 'acked');
  if (push1.kind === 'acked') {
    assert.equal(push1.alreadyIngested, false);
    assert.equal(push1.governanceMode, 'MAKER_CHECKER_PENDING');
    assert.equal(push1.summary?.movementsAdded, 0);
    assert.equal(push1.summary?.pendingSortieDemandsCreated, 1);
  }

  // Idempotent duplicate replay must NOT duplicate sortieDemands
  const pushReplay = await pushNexusFieldReturn({
    hostUrl: started1.baseUrl,
    token: techLogin.data!.token,
    payload: techReturnEnvelope,
  });
  assert.equal(pushReplay.kind, 'acked');
  if (pushReplay.kind === 'acked') {
    assert.equal(pushReplay.alreadyIngested, true);
  }

  // Coordinator verifies live visibility via GET /api/gmao/state
  const stateAfterFieldRes = await fetch(`${started1.baseUrl}/api/gmao/state`, {
    headers: adminHeaders,
  });
  assert.equal(stateAfterFieldRes.status, 200);
  const stateAfterField = (await stateAfterFieldRes.json()) as {
    version: number;
    data: {
      machines: Array<{ code: string; compteur_actuel: number }>;
      mouvements: unknown[];
      sortieDemands: unknown[];
    };
  };
  const comp01AfterField = stateAfterField.data.machines.find((m) => m.code === 'COMP-01');
  assert.equal(comp01AfterField?.compteur_actuel, 1540);
  assert.equal(stateAfterField.data.mouvements.length, 0);
  assert.equal(stateAfterField.data.sortieDemands.length, 1);

  // ── PHASE B: IEC 81346 LOTO Blast Radius + 4-Vector Server Closure Guard ─
  const plantGraph = new AssetDependencyGraphEngine([
    { providerTag: 'COMP-01', consumerTag: 'PRESS-02', medium: 'PNEUMATIC' },
    { providerTag: 'PRESS-02', consumerTag: 'CONV-03', medium: 'MECHANICAL_DRIVE' },
  ]);
  const blast = plantGraph.computeLotoBlastRadius('COMP-01');
  assert.deepEqual(blast.directlyImpacted, ['PRESS-02']);
  assert.deepEqual(blast.transitivelyImpacted, ['PRESS-02', 'CONV-03']);
  assert.equal(blast.totalImpactedCount, 2);

  // Attack Vector 1: Direct PUT /api/gmao/correctiveInterventions/BT-LOTO-001 -> CLOTURE while CONSIGNE
  const vector1Res = await fetch(`${started1.baseUrl}/api/gmao/correctiveInterventions/BT-LOTO-001`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      statut: 'CLOTURE',
      action_fermee: 'OUI',
    }),
  });
  assert.equal(vector1Res.status, 409);
  const vector1Json = (await vector1Res.json()) as { code: string; violations: Array<{ rule: string }> };
  assert.equal(vector1Json.code, 'LOTO_SAFETY_VIOLATION');
  assert.equal(vector1Json.violations[0]?.rule, 'LOTO_CLOSURE_BLOCKED');

  // Attack Vector 2: Attempt to bypass LOTO by setting requires_loto: false while CONSIGNE
  const vector2Res = await fetch(`${started1.baseUrl}/api/gmao/correctiveInterventions/BT-LOTO-001`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      statut: 'CLOTURE',
      action_fermee: 'OUI',
      requires_loto: false,
      loto_status: 'NON_REQUIS',
    }),
  });
  assert.equal(vector2Res.status, 409);
  const vector2Json = (await vector2Res.json()) as { code: string; violations: Array<{ rule: string }> };
  assert.equal(vector2Json.code, 'LOTO_SAFETY_VIOLATION');
  assert.equal(vector2Json.violations[0]?.rule, 'LOTO_ACTIVE_LOCK_BYPASS');

  // Attack Vector 3: Bulk POST /api/gmao/state attempting CLOTURE while CONSIGNE
  const vector3Res = await fetch(`${started1.baseUrl}/api/gmao/state`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      merge: true,
      correctiveInterventions: [
        {
          id: 'BT-LOTO-001',
          num_bt: 'BT-LOTO-001',
          code_machine: 'COMP-01',
          statut: 'CLOTURE',
          action_fermee: 'OUI',
          requires_loto: true,
          loto_status: 'CONSIGNE',
        },
      ],
    }),
  });
  assert.equal(vector3Res.status, 409);
  const vector3Json = (await vector3Res.json()) as { code: string };
  assert.equal(vector3Json.code, 'LOTO_SAFETY_VIOLATION');

  // Attack Vector 4: Coordinator Field-Ledger Return marking BT-LOTO-001 Opérationnel while CONSIGNE
  const unsafeFieldClosureEnvelope: FieldLedgerReturnPayloadV1 = {
    schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
    envelopeId: 'env-levelb-unsafe-loto-close',
    exportedAt: '2026-12-29T08:15:00.000Z',
    source: 'FIELD_LEDGER',
    operator: {
      fullName: 'Youssef Coordinateur',
      employeeId: 'USR-COORD',
      role: 'ADMIN',
    },
    zones: [],
    machines: [],
    records: [
      {
        id: 'BT-LOTO-001',
        refNumber: 'BT-LOTO-001',
        machineId: 'M-COMP-01',
        machineCode: 'COMP-01',
        type: 'corrective',
        date: '2026-12-29',
        title: 'Tentative clôture terrain sans déconsignation',
        status: 'Opérationnel',
        technician: 'Youssef Coordinateur',
        summary: 'Clôture prématurée bloquée par le serveur',
      },
    ],
    stockMovements: [],
  };
  const vector4Push = await pushNexusFieldReturn({
    hostUrl: started1.baseUrl,
    token: adminLogin.data!.token,
    payload: unsafeFieldClosureEnvelope,
  });
  assert.equal(vector4Push.kind, 'conflict');
  if (vector4Push.kind === 'conflict') {
    assert.equal(vector4Push.httpStatus, 409);
    assert.equal(vector4Push.code, 'LOTO_SAFETY_VIOLATION');
  }

  // Confirm BT-LOTO-001 remained EN_COURS + CONSIGNE across all 4 rejected vectors
  const btCheckRes = await fetch(`${started1.baseUrl}/api/gmao/correctiveInterventions`, {
    headers: adminHeaders,
  });
  const btCheckJson = (await btCheckRes.json()) as {
    data: Array<{ id: string; statut: string; loto_status: string }>;
  };
  const lockedBt = btCheckJson.data.find((bt) => bt.id === 'BT-LOTO-001');
  assert.equal(lockedBt?.statut, 'EN_COURS');
  assert.equal(lockedBt?.loto_status, 'CONSIGNE');

  // Safe operational completion: explicitly DECONSIGNE padlock, then CLOTURE succeeds (200 OK)
  const safeCloseRes = await fetch(`${started1.baseUrl}/api/gmao/correctiveInterventions/BT-LOTO-001`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      statut: 'CLOTURE',
      action_fermee: 'OUI',
      loto_status: 'DECONSIGNE',
      loto: {
        required: true,
        status: 'DECONSIGNE',
        energy_types: ['ELECTRIQUE', 'PNEUMATIQUE'],
        num_cadenas: 'CAD-EL-401',
        vat_verified: true,
        deconsignateur_id: 'USR-COORD',
        deconsignateur_name: 'Youssef Coordinateur',
        deconsigned_at: '2026-12-29T08:30:00.000Z',
      },
    }),
  });
  assert.equal(safeCloseRes.status, 200);
  const safeCloseJson = (await safeCloseRes.json()) as {
    data: { statut: string; loto_status: string };
  };
  assert.equal(safeCloseJson.data.statut, 'CLOTURE');
  assert.equal(safeCloseJson.data.loto_status, 'DECONSIGNE');

  // ── PHASE C: Scheduled VACUUM INTO Backup + SHA-256 Audit Chain + Restart ─
  const cfgRes = await fetch(`${started1.baseUrl}/api/network/host-config`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      autoBackupEnabled: true,
      autoBackupIntervalMinutes: 60,
      backupRetention: 2,
    }),
  });
  assert.equal(cfgRes.status, 200);

  const scheduledBackup = await instance1.triggerScheduledBackup();
  assert.equal(scheduledBackup.skipped, false);
  assert.ok(scheduledBackup.backup);
  assert.equal(fs.existsSync(scheduledBackup.backup!.backupFile), true);

  // Open standalone VACUUM INTO snapshot DB read-only and verify all operational records
  const snapshotDb = new DatabaseSync(scheduledBackup.backup!.backupFile, { readOnly: true });
  try {
    const btRow = snapshotDb
      .prepare("SELECT payload_json FROM gmao_entities WHERE entity_key = 'correctiveInterventions'")
      .get() as { payload_json: string } | undefined;
    assert.ok(btRow);
    const snapshotBts = JSON.parse(btRow!.payload_json) as Array<{
      id: string;
      statut: string;
      loto_status: string;
    }>;
    const snapBt = snapshotBts.find((b) => b.id === 'BT-LOTO-001');
    assert.equal(snapBt?.statut, 'CLOTURE');
    assert.equal(snapBt?.loto_status, 'DECONSIGNE');

    const demandsRow = snapshotDb
      .prepare("SELECT payload_json FROM gmao_entities WHERE entity_key = 'sortieDemands'")
      .get() as { payload_json: string } | undefined;
    assert.ok(demandsRow);
    assert.equal((JSON.parse(demandsRow!.payload_json) as unknown[]).length, 1);

    const machinesRow = snapshotDb
      .prepare("SELECT payload_json FROM gmao_entities WHERE entity_key = 'machines'")
      .get() as { payload_json: string } | undefined;
    assert.ok(machinesRow);
    const snapMachines = JSON.parse(machinesRow!.payload_json) as Array<{
      code: string;
      compteur_actuel: number;
    }>;
    assert.equal(snapMachines.find((m) => m.code === 'COMP-01')?.compteur_actuel, 1540);
  } finally {
    snapshotDb.close();
  }

  // Verify unbroken server SHA-256 audit hash chain
  const auditRes = await fetch(`${started1.baseUrl}/api/gmao/audit?limit=50`, {
    headers: adminHeaders,
  });
  assert.equal(auditRes.status, 200);
  const auditJson = (await auditRes.json()) as {
    success: boolean;
    data: unknown[];
    integrity: { isValid: boolean; checkedCount: number };
  };
  assert.equal(auditJson.success, true);
  assert.equal(auditJson.integrity.isValid, true);
  assert.ok(auditJson.integrity.checkedCount >= 2);

  // Restart Host #2 on the exact same SQLite directory -> prove zero data loss & zero silent seed
  await started1.close();
  instance1.cleanup();
  activeCleanup = [];

  const instance2 = createGmaoApiApp({
    dataDir: tmpDir,
    storageEngine: 'sqlite',
    isProduction: false,
  });
  const started2 = await startServer(instance2.app);
  activeCleanup = [() => started2.close(), () => instance2.cleanup()];

  const adminLogin2 = await loginToNexusHost({
    hostUrl: started2.baseUrl,
    identifier: 'coord-smoke',
    password: adminPass,
  });
  assert.equal(adminLogin2.ok, true);

  const restoredStateRes = await fetch(`${started2.baseUrl}/api/gmao/state`, {
    headers: {
      Authorization: `Bearer ${adminLogin2.data!.token}`,
      'X-GMAO-SESSION': adminLogin2.data!.token,
    },
  });
  assert.equal(restoredStateRes.status, 200);
  const restoredState = (await restoredStateRes.json()) as {
    data: {
      machines: Array<{ code: string; compteur_actuel: number }>;
      correctiveInterventions: Array<{ id: string; statut: string; loto_status: string }>;
      sortieDemands: unknown[];
      mouvements: unknown[];
    };
  };
  assert.equal(restoredState.data.machines.length, 3);
  assert.equal(restoredState.data.machines.find((m) => m.code === 'COMP-01')?.compteur_actuel, 1540);
  assert.equal(restoredState.data.sortieDemands.length, 1);
  assert.equal(restoredState.data.mouvements.length, 0);
  const restoredBt = restoredState.data.correctiveInterventions.find((b) => b.id === 'BT-LOTO-001');
  assert.equal(restoredBt?.statut, 'CLOTURE');
  assert.equal(restoredBt?.loto_status, 'DECONSIGNE');
});
