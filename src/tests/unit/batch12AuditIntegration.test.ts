import { describe, it, expect } from 'vitest';
import {
  ADMIN_ONLY_ENTITIES,
  CATALOG_PROTECTED_ENTITIES,
  canRoleMutateEntity,
} from '../../core/security/serverRbacPolicy';
import {
  MASTER_REFERENTIAL_KEYS,
  OPERATIONS_HISTORY_KEYS,
} from '../../core/backup/AutoBackupService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import {
  normalizeWorkspaceProfile,
  isTabVisibleInWorkspace,
} from '../../core/workspace/workspaceProfile';
import { SOLO_EXPERT_QUICK_TRACK } from '../../presentation/pages/system/guideNavigation';

describe('Batch 1 & Batch 2 Deep Audit Integration Guards', () => {
  it('enforces server-side RBAC parity for all Batch 1 & Batch 2 entities', () => {
    for (const entity of [
      'regulatoryControls',
      'supplierContracts',
      'technicianHabilitations',
      'plantLayout2D',
    ]) {
      expect(ADMIN_ONLY_ENTITIES.has(entity)).toBe(true);
      expect(canRoleMutateEntity('TECHNICIEN', entity, 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('OPERATEUR', entity, 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', entity, 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', entity, 'POST').allowed).toBe(true);
      expect(canRoleMutateEntity('ADMIN', entity, 'POST').allowed).toBe(true);
    }

    expect(CATALOG_PROTECTED_ENTITIES.has('machineDocuments')).toBe(true);
    expect(canRoleMutateEntity('TECHNICIEN', 'machineDocuments', 'DELETE').allowed).toBe(false);
    expect(canRoleMutateEntity('ADMIN', 'machineDocuments', 'DELETE').allowed).toBe(true);
    expect(canRoleMutateEntity('VIEWER', 'atelierNotes', 'POST').allowed).toBe(false);
  });

  it('includes all 7 Batch 1 & Batch 2 storage keys in AutoBackupService snapshots', () => {
    const allBackupKeys = new Set([...MASTER_REFERENTIAL_KEYS, ...OPERATIONS_HISTORY_KEYS]);
    expect(allBackupKeys.has(STORAGE_KEYS.ATELIER_NOTES)).toBe(true);
    expect(allBackupKeys.has(STORAGE_KEYS.SHIFT_HANDOVERS)).toBe(true);
    expect(allBackupKeys.has(STORAGE_KEYS.PLANT_LAYOUT_2D)).toBe(true);
    expect(allBackupKeys.has(STORAGE_KEYS.MACHINE_DOCUMENTS)).toBe(true);
    expect(allBackupKeys.has(STORAGE_KEYS.REGULATORY_CONTROLS)).toBe(true);
    expect(allBackupKeys.has(STORAGE_KEYS.SUPPLIER_CONTRACTS)).toBe(true);
    expect(allBackupKeys.has(STORAGE_KEYS.TECHNICIAN_HABILITATIONS)).toBe(true);
  });

  it('exposes Batch 1 & Batch 2 modules consistently in BOTH TEAM_FULL and SOLO_EXPERT workspaces', () => {
    const teamProfile = normalizeWorkspaceProfile({ preset: 'TEAM_FULL' });
    const soloProfile = normalizeWorkspaceProfile({ preset: 'SOLO_EXPERT' });

    for (const tabId of ['action_board', 'compliance_hub', 'executive_report', 'shift_weekly_report']) {
      expect(isTabVisibleInWorkspace(tabId, teamProfile)).toBe(true);
      expect(isTabVisibleInWorkspace(tabId, soloProfile)).toBe(true);
    }

    const soloGuideTabs = SOLO_EXPERT_QUICK_TRACK.map((s) => s.tabId);
    expect(soloGuideTabs).toContain('action_board');
    expect(soloGuideTabs).toContain('compliance_hub');
    expect(soloGuideTabs).toContain('executive_report');
  });

  it('keeps OperationalExcellenceRepo and ComplianceGovernanceRepo free of static circular init crashes', async () => {
    const { OperationalExcellenceRepo } = await import(
      '../../application/repositories/OperationalExcellenceRepo'
    );
    const { ComplianceGovernanceRepo } = await import(
      '../../application/repositories/ComplianceGovernanceRepo'
    );
    expect(Array.isArray(OperationalExcellenceRepo.getAtelierNotes())).toBe(true);
    expect(Array.isArray(ComplianceGovernanceRepo.getRegulatoryControls())).toBe(true);
  });
});
