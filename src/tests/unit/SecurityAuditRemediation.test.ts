// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  executeAtomicComponentSwap,
  generateFunctionalTag,
  inferElementTagPrefix,
  inferSubsystemCodeFromElement,
} from '../../application/services/warehouse/AssetSwapService';
import {
  createSerializedMutationLock,
  MutationLockTimeoutError,
} from '../../core/concurrency/mutationLock';
import {
  AUDIT_CHAIN_GENESIS_HASH,
  createChainedServerAuditEntry,
  verifyServerAuditChain,
} from '../../core/security/auditChain';
import { pbkdf2Sha256Hex, sha256Hex } from '../../core/security/nativeCrypto';
import { verifyAuditJsonlChain } from '../../server/auditLogReader';
import { createSqliteStateStore } from '../../server/persistence/sqliteStateStore';
import { createAtomicStatePersister, createDefaultState } from '../../server/persistence/stateStore';
import { parseTypeAExcelWorkbook } from '../../services/import/typeAExcelBridge';
import type { IMachine, IWarehouseItem } from '../../types/domain';
import type { MachineElement } from '../../types/store';

describe('Security & Architecture Audit Remediation Suite', () => {
  const tempDirs: string[] = [];

  const makeTempDir = (prefix: string): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  };

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  describe('1. Functional Tag Collision Prevention & ReDoS Input Bounding', () => {
    it('supports sequential tags up to 9999 and falls back to collision-free CSPRNG suffixes after exhaustion', () => {
      // Preserve IEC 81346 2-digit format for 1..99 and expand cleanly up to 9999
      expect(generateFunctionalTag('MAC-01', 'SYS-PWR', 'M', [])).toBe('MAC01-PWR-M01');

      const saturated: string[] = [];
      for (let seq = 1; seq <= 9999; seq++) {
        saturated.push(`MAC01-PWR-M${String(seq).padStart(2, '0')}`);
      }

      // Generate 20 tags in the exact same millisecond after 9,999 exhaustion
      const generated = new Set<string>();
      const workingPool = [...saturated];
      for (let i = 0; i < 20; i++) {
        const tag = generateFunctionalTag('MAC-01', 'SYS-PWR', 'M', workingPool);
        expect(tag).toMatch(/^MAC01-PWR-M-[0-9A-F]{8,}$/);
        expect(generated.has(tag)).toBe(false);
        generated.add(tag);
        workingPool.push(tag);
      }
      expect(generated.size).toBe(20);
    });

    it('bounds oversized untrusted strings against CPU/ReDoS abuse in tag & subsystem inference', () => {
      const huge = 'A'.repeat(200_000) + ' moteur automate';
      const start = performance.now();
      const tag = generateFunctionalTag(huge, 'SYS-PWR', huge, []);
      const sub = inferSubsystemCodeFromElement({ designation: huge });
      const pref = inferElementTagPrefix({ designation: huge });
      const elapsedMs = performance.now() - start;

      expect(elapsedMs).toBeLessThan(100);
      expect(tag.length).toBeLessThanOrEqual(520);
      expect(sub).toBe('SYS-MECH'); // Keyword past 500-char bound is ignored safely
      expect(pref).toBe('E');
    });

    it('preserves exact machineElementsLedger array reference (zero allocation) when swap touches no ledger row', () => {
      const machine: IMachine = {
        id: 'MAC-01',
        id_machine_registered: 'MAC-01',
        designation: 'Presse 01',
        id_zone_default: 'Z1',
        status: 'En service',
        is_active: true,
        compteur_actuel: 1000,
      };
      const outItem: IWarehouseItem = {
        id: 'MOT-OUT',
        id_warehouse_item: 'MOT-OUT',
        nature: 'COMPONENT',
        designation: 'Moteur 11kW',
        rattachement_type: 'MACHINE',
        id_machine_registered: 'MAC-01',
        status: 'Monté',
        functional_tag: 'MAC01-PWR-M01',
        subsystem_code: 'SYS-PWR',
      };
      const inItem: IWarehouseItem = {
        id: 'MOT-IN',
        id_warehouse_item: 'MOT-IN',
        nature: 'COMPONENT',
        designation: 'Moteur 11kW Rechange',
        rattachement_type: 'STOCK',
        status: 'En réserve',
      };
      const unrelatedLedger: MachineElement[] = [
        {
          id: 'LED-OTHER',
          id_machine_registered: 'MAC-99',
          element_type: 'COMPONENT',
          ref_element: 'MOT-OTHER',
          designation: 'Autre Moteur',
          qte_montee: 1,
        },
      ];

      const res = executeAtomicComponentSwap({
        machine,
        outgoingItemId: 'MOT-OUT',
        incomingItemId: 'MOT-IN',
        outgoingNextStatus: 'EN_RESERVE',
        warehouseItems: [outItem, inItem],
        machineElementsLedger: unrelatedLedger,
        actorRole: 'ADMIN',
      });

      expect(res.ok).toBe(true);
      expect(res.nextLedger).toBe(unrelatedLedger);
    });
  });

  describe('2. Isolated Crypto Primitives (No Shared Mutable SHA-256 State)', () => {
    it('matches standard FIPS 180-4 SHA-256 and RFC 6070 PBKDF2-HMAC-SHA256 vectors deterministically', () => {
      expect(sha256Hex('abc')).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
      );
      // RFC 6070 / NIST vector: password="password", salt="salt" (hex 73616c74), c=1, dkLen=32
      expect(pbkdf2Sha256Hex('password', '73616c74', 1, 32)).toBe(
        '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b'
      );
      expect(pbkdf2Sha256Hex('password', '73616c74', 2, 32)).toBe(
        'ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43'
      );
    });
  });

  describe('3. Tamper-Evident Audit Log Cryptographic Hash Chaining (Unit, SQLite & JSONL)', () => {
    it('verifies valid hash chains and detects field tampering, deletions, and unchained injections', () => {
      const e1 = createChainedServerAuditEntry(
        {
          id: 'aud_1',
          timestamp: '2026-12-25T10:00:00.000Z',
          version: 2,
          actor: 'admin',
          action: 'CREATE_ITEM',
          entity: 'machines',
          summary: 'Added MAC-01',
        },
        null
      );
      const e2 = createChainedServerAuditEntry(
        {
          id: 'aud_2',
          timestamp: '2026-12-25T10:05:00.000Z',
          version: 3,
          actor: 'admin',
          action: 'UPDATE_ITEM',
          entity: 'rawStock',
          summary: 'Stock updated',
        },
        e1.current_hash
      );
      const e3 = createChainedServerAuditEntry(
        {
          id: 'aud_3',
          timestamp: '2026-12-25T10:10:00.000Z',
          version: 4,
          actor: 'admin',
          action: 'DELETE_ITEM',
          entity: 'machines',
          summary: 'Archived MAC-02',
        },
        e2.current_hash
      );

      expect(e1.previous_hash).toBe(AUDIT_CHAIN_GENESIS_HASH);
      expect(verifyServerAuditChain([e1, e2, e3])).toMatchObject({
        isValid: true,
        checkedCount: 3,
        legacyUnchainedCount: 0,
        latestHash: e3.current_hash,
      });

      // Tampering with summary breaks current_hash check
      const tampered = [e1, { ...e2, summary: 'Stock secretly altered' }, e3];
      expect(verifyServerAuditChain(tampered)).toMatchObject({
        isValid: false,
        firstTamperedIndex: 1,
        firstTamperedId: 'aud_2',
        reason: 'CURRENT_HASH_MISMATCH',
      });

      // Deleting middle entry breaks previous_hash linkage
      expect(verifyServerAuditChain([e1, e3])).toMatchObject({
        isValid: false,
        firstTamperedIndex: 1,
        firstTamperedId: 'aud_3',
        reason: 'PREVIOUS_HASH_MISMATCH',
      });

      // Pre-upgrade legacy unchained prefix is tolerated, but unchained row AFTER chain start fails
      const legacyRow = {
        id: 'aud_legacy_0',
        timestamp: '2025-01-01T00:00:00.000Z',
        version: 1,
        actor: 'system',
        action: 'INIT',
        entity: 'state',
        summary: 'Pre-chain entry',
      };
      expect(verifyServerAuditChain([legacyRow, e1, e2])).toMatchObject({
        isValid: true,
        checkedCount: 2,
        legacyUnchainedCount: 1,
      });
      expect(verifyServerAuditChain([e1, legacyRow, e2])).toMatchObject({
        isValid: false,
        firstTamperedIndex: 1,
        reason: 'MISSING_HASH_AFTER_CHAIN_START',
      });
    });

    it('chains SQLite gmao_audit_log rows across restarts and detects offline DB tampering', async () => {
      const dir = makeTempDir('gmao-chain-sql-');
      const dbFile = path.join(dir, 'ciob_gmao.db');

      const store1 = createSqliteStateStore({ dbFile });
      await store1.persistState({
        actor: 'admin',
        action: 'CREATE_ITEM',
        entity: 'machines',
        summary: 'Machine 1',
      });
      await store1.persistState({
        actor: 'admin',
        action: 'UPDATE_ITEM',
        entity: 'machines',
        summary: 'Machine 1 updated',
      });
      expect(store1.verifyAuditIntegrity()).toMatchObject({ isValid: true, checkedCount: 2 });
      store1.close();

      // Reopen DB: hash chain must continue seamlessly from previous head
      const store2 = createSqliteStateStore({ dbFile });
      await store2.persistState({
        actor: 'resp',
        action: 'CREATE_ITEM',
        entity: 'rawStock',
        summary: 'PDR added',
      });
      const okCheck = store2.verifyAuditIntegrity();
      expect(okCheck).toMatchObject({ isValid: true, checkedCount: 3 });
      store2.close();

      // Simulate attacker modifying row 2 directly in SQLite
      const rawDb = new DatabaseSync(dbFile);
      rawDb.exec("UPDATE gmao_audit_log SET summary = 'TAMPERED_BY_ATTACKER' WHERE seq = 2;");
      rawDb.close();

      const store3 = createSqliteStateStore({ dbFile });
      const tamperedCheck = store3.verifyAuditIntegrity();
      expect(tamperedCheck.isValid).toBe(false);
      expect(tamperedCheck.firstTamperedIndex).toBe(1);
      expect(tamperedCheck.reason).toBe('CURRENT_HASH_MISMATCH');
      store3.close();
    });

    it('chains JSONL fallback gmao_audit.jsonl entries and detects file tampering', async () => {
      const dir = makeTempDir('gmao-chain-jsonl-');
      const stateFile = path.join(dir, 'gmao_state.json');
      const stateTmpFile = path.join(dir, 'gmao_state.json.tmp');
      const auditFile = path.join(dir, 'gmao_audit.jsonl');

      const dbState = createDefaultState();
      const persister = createAtomicStatePersister({
        dbState,
        stateFile,
        stateTmpFile,
        auditFile,
      });

      await persister.persistState({
        actor: 'admin',
        action: 'CREATE_ITEM',
        entity: 'machines',
        summary: 'Entry 1',
      });
      await persister.persistState({
        actor: 'admin',
        action: 'UPDATE_ITEM',
        entity: 'machines',
        summary: 'Entry 2',
      });

      expect(await verifyAuditJsonlChain(auditFile)).toMatchObject({
        isValid: true,
        checkedCount: 2,
      });

      // Tamper with first line on disk
      const tamperedContent = fs
        .readFileSync(auditFile, 'utf-8')
        .replace('Entry 1', 'Entry 1 FORGED');
      fs.writeFileSync(auditFile, tamperedContent, 'utf-8');

      const check = await verifyAuditJsonlChain(auditFile);
      expect(check.isValid).toBe(false);
      expect(check.firstTamperedIndex).toBe(0);
    });
  });

  describe('4. FIFO Serialized Mutation Lock with TTL Deadlock Watchdog', () => {
    it('executes concurrent mutations strictly in FIFO order and recovers automatically when one stalls', async () => {
      const lock = createSerializedMutationLock({ timeoutMs: 60, label: 'test-lock' });
      const order: string[] = [];

      const first = lock.withLock(async () => {
        order.push('start-1');
        await new Promise((r) => setTimeout(r, 15));
        order.push('end-1');
        return 'ok-1';
      });

      // Second task hangs indefinitely -> must reject with MutationLockTimeoutError after 60ms
      const stalled = lock.withLock(
        () =>
          new Promise<string>(() => {
            order.push('start-stalled');
          })
      );

      // Third task queued behind the stalled one -> MUST run and succeed once watchdog expires!
      const third = lock.withLock(async () => {
        order.push('start-3');
        return 'ok-3';
      });

      await expect(first).resolves.toBe('ok-1');
      await expect(stalled).rejects.toBeInstanceOf(MutationLockTimeoutError);
      await expect(third).resolves.toBe('ok-3');
      expect(order).toEqual(['start-1', 'end-1', 'start-stalled', 'start-3']);
      expect(lock.isLocked()).toBe(false);
    });
  });

  describe('5. Type A Excel Supply-Chain Input Guard', () => {
    it('rejects oversized Excel buffers above 20 MB before handing bytes to XLSX parser', () => {
      const oversized = new Uint8Array(20 * 1024 * 1024 + 1);
      const res = parseTypeAExcelWorkbook(oversized);
      expect(res.ok).toBe(false);
      expect(res.code).toBe('SCHEMA_MISMATCH');
      expect(res.message).toContain('20 Mo');
    });
  });
});
