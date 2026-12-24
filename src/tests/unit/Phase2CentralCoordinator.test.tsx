import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_WORKSPACE_PROFILE,
  WORKSPACE_PRESET_DEFINITIONS,
  applyWorkspacePreset,
  isDirectExecutionAllowedForActor,
  isSoloDirectAllowedForActor,
  isTabVisibleInWorkspace,
  isWorkspacePresetEnabled,
  loadWorkspaceProfile,
  normalizeWorkspaceProfile,
  refreshWorkspaceProfileCache,
  resolveDirectExecutionModeForActor,
  resolveWorkspacePeopleVisibility,
} from '../../core/workspace/workspaceProfile';
import { resolveDashboardWorkspaceProjection } from '../../core/domain/DashboardEngine';
import { isMakerCheckerSelfApproval } from '../../store/slices/storeBootstrapSlice';
import { useGmaoStore } from '../../store/useGmaoStore';
import { AuthorizationService } from '../../core/security/AuthorizationService';
import {
  STRICT_ADMIN_ONLY_ENTITIES,
  canRoleMutateEntity,
} from '../../core/security/serverRbacPolicy';
import {
  serializeLiveStateToFolderFiles,
  hydrateLiveStateFromFolderFiles,
} from '../../application/folderStore/folderDataSerializer';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import WorkspaceModeSelectorCard from '../../presentation/pages/settings/components/WorkspaceModeSelectorCard';

describe('Phase 2: CENTRAL_COORDINATOR preset & COORDINATOR_DIRECT governance', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    applyWorkspacePreset('TEAM_FULL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    useGmaoStore.setState({
      auditEvents: [],
      machines: [
        {
          id_machine_registered: 'M-101',
          code_machine: 'M-101',
          nom_machine: 'Presse Hydraulique 101',
          id_zone_default: 'Z-01',
          status: 'ACTIVE',
        } as any,
      ],
      rawStock: [
        {
          ref: 'PDR-BEARING-6205',
          designation: 'Roulement 6205-2RS',
          stockInitial: 20,
          stockActuel: 20,
          stockMin: 4,
          prixUnitaire: 120,
        } as any,
      ],
      mouvements: [],
      sortieDemands: [],
      correctiveInterventions: [],
      preventiveTasks: [],
      preventiveExecutions: [],
      technicians: [
        {
          id_technician: 'TECH-01',
          nom: 'Karim Field',
          specialite: 'Mécanique',
          is_active: true,
        } as any,
      ],
    });
  });

  afterEach(() => {
    React.act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('1) activates CENTRAL_COORDINATOR with exact visibility flags, COORDINATOR_DIRECT mode, and zero data loss', () => {
    const res = applyWorkspacePreset('CENTRAL_COORDINATOR');
    expect(res.ok).toBe(true);
    expect(res.profile.preset).toBe('CENTRAL_COORDINATOR');
    expect(res.profile.governanceMode).toBe('COORDINATOR_DIRECT');
    expect(res.profile.uiComplexity).toBe('FULL');
    expect(res.profile.moduleVisibility).toEqual({
      showFinance: true,
      showStockInventory: true,
      showBlueprintsInPrimaryNav: true,
      showTeamManagement: false,
      showAccountControls: false,
      showFieldRoster: true,
    });

    expect(resolveWorkspacePeopleVisibility(res.profile)).toEqual({
      showAccountControls: false,
      showFieldRoster: true,
    });

    expect(isTabVisibleInWorkspace('finance', res.profile)).toBe(true);
    expect(isTabVisibleInWorkspace('stock', res.profile)).toBe(true);
    expect(isTabVisibleInWorkspace('blueprints', res.profile)).toBe(true);
    expect(isTabVisibleInWorkspace('validation_center', res.profile)).toBe(true);
    expect(isTabVisibleInWorkspace('utilisateurs', res.profile)).toBe(true);

    const dash = resolveDashboardWorkspaceProjection(res.profile, 2);
    expect(dash.isSoloExpert).toBe(false);
    expect(dash.isSoloDirect).toBe(false);
    expect(dash.showStockWidgets).toBe(true);
    expect(dash.showFinanceNav).toBe(true);
    expect(dash.showBlueprintsNav).toBe(true);
    expect(dash.showFieldRosterNav).toBe(true);
    expect(dash.showTeamManagementNav).toBe(false);
    expect(dash.showFullValidationGovernance).toBe(true);

    // Zero data loss in SSOT store
    const st = useGmaoStore.getState();
    expect(st.machines).toHaveLength(1);
    expect(st.rawStock).toHaveLength(1);
    expect(st.technicians).toHaveLength(1);
  });

  it('2) round-trips CENTRAL_COORDINATOR -> TEAM_FULL -> SOLO_EXPERT -> CENTRAL_COORDINATOR with zero data purge and folder serialization fidelity', () => {
    const step1 = applyWorkspacePreset('CENTRAL_COORDINATOR');
    expect(step1.profile.governanceMode).toBe('COORDINATOR_DIRECT');
    expect(step1.profile.moduleVisibility.showStockInventory).toBe(true);
    expect(step1.profile.moduleVisibility.showAccountControls).toBe(false);

    // Round-trip through folder serializer (config/system_flags.json)
    const entries = serializeLiveStateToFolderFiles();
    const filesMap = new Map<string, string>();
    for (const entry of entries) {
      if (!entry.isDirectory && typeof entry.content === 'string') {
        filesMap.set(entry.path, entry.content);
      }
    }
    const rawSystemFlags = filesMap.get('config/system_flags.json');
    expect(rawSystemFlags).toBeDefined();
    const parsedFlags = JSON.parse(rawSystemFlags || '{}');
    expect(parsedFlags.workspaceProfile?.preset).toBe('CENTRAL_COORDINATOR');
    expect(parsedFlags.workspaceProfile?.governanceMode).toBe('COORDINATOR_DIRECT');

    // Switch to TEAM_FULL
    const step2 = applyWorkspacePreset('TEAM_FULL');
    expect(step2.profile.preset).toBe('TEAM_FULL');
    expect(step2.profile.governanceMode).toBe('TEAM_MAKER_CHECKER');
    expect(step2.profile.moduleVisibility.showAccountControls).toBe(true);
    expect(step2.profile.moduleVisibility.showFieldRoster).toBe(true);

    // Switch to SOLO_EXPERT
    const step3 = applyWorkspacePreset('SOLO_EXPERT');
    expect(step3.profile.preset).toBe('SOLO_EXPERT');
    expect(step3.profile.governanceMode).toBe('SOLO_DIRECT');
    expect(step3.profile.moduleVisibility.showStockInventory).toBe(false);
    expect(step3.profile.moduleVisibility.showFinance).toBe(false);
    expect(step3.profile.moduleVisibility.showBlueprintsInPrimaryNav).toBe(false);
    expect(step3.profile.moduleVisibility.showFieldRoster).toBe(true);

    // Clear storage and hydrate saved CENTRAL_COORDINATOR folder files back
    storageService.removeItem(STORAGE_KEYS.WORKSPACE_PROFILE);
    refreshWorkspaceProfileCache();
    expect(loadWorkspaceProfile().preset).toBe('TEAM_FULL');

    hydrateLiveStateFromFolderFiles(filesMap);
    const restored = loadWorkspaceProfile();
    expect(restored.preset).toBe('CENTRAL_COORDINATOR');
    expect(restored.governanceMode).toBe('COORDINATOR_DIRECT');

    // Unknown / tampered preset fails closed to TEAM_FULL
    expect(normalizeWorkspaceProfile({ preset: 'UNKNOWN_MODE' }).preset).toBe('TEAM_FULL');
    expect(normalizeWorkspaceProfile({ preset: 'SOLO_LIGHT' }).preset).toBe('TEAM_FULL');
    expect(DEFAULT_WORKSPACE_PROFILE.preset).toBe('TEAM_FULL');

    // All SSOT entities still intact
    expect(useGmaoStore.getState().machines).toHaveLength(1);
    expect(useGmaoStore.getState().rawStock).toHaveLength(1);
    expect(useGmaoStore.getState().technicians).toHaveLength(1);
  });

  it('3) enforces fail-closed role matrix for isDirectExecutionAllowedForActor, isSoloDirectAllowedForActor, and isMakerCheckerSelfApproval', () => {
    const coordProfile = applyWorkspacePreset('CENTRAL_COORDINATOR').profile;
    const soloProfile = WORKSPACE_PRESET_DEFINITIONS.SOLO_EXPERT.defaultProfile;
    const teamProfile = WORKSPACE_PRESET_DEFINITIONS.TEAM_FULL.defaultProfile;

    // COORDINATOR_DIRECT: ADMIN + RESPONSABLE_MAINTENANCE (incl. legacy RESPONSABLE) ONLY
    expect(isDirectExecutionAllowedForActor('ADMIN', coordProfile)).toBe(true);
    expect(isDirectExecutionAllowedForActor('RESPONSABLE_MAINTENANCE', coordProfile)).toBe(true);
    expect(isDirectExecutionAllowedForActor('RESPONSABLE', coordProfile)).toBe(true);
    expect(resolveDirectExecutionModeForActor('RESPONSABLE_MAINTENANCE', coordProfile)).toBe(
      'COORDINATOR_DIRECT'
    );
    expect(resolveDirectExecutionModeForActor('ADMIN', coordProfile)).toBe('COORDINATOR_DIRECT');

    // Backward-compat: isSoloDirectAllowedForActor stays strictly false under COORDINATOR_DIRECT
    expect(isSoloDirectAllowedForActor('ADMIN', coordProfile)).toBe(false);
    expect(isSoloDirectAllowedForActor('RESPONSABLE_MAINTENANCE', coordProfile)).toBe(false);

    // Denied roles under COORDINATOR_DIRECT
    for (const deniedRole of [
      'TECHNICIEN',
      'OPERATEUR',
      'RESPONSABLE_MAGASIN',
      'MAGASINIER',
      'VIEWER',
      '',
      null,
      undefined,
    ]) {
      expect(isDirectExecutionAllowedForActor(deniedRole, coordProfile)).toBe(false);
      expect(resolveDirectExecutionModeForActor(deniedRole, coordProfile)).toBeNull();
    }

    // SOLO_DIRECT: ADMIN ONLY
    expect(isDirectExecutionAllowedForActor('ADMIN', soloProfile)).toBe(true);
    expect(isSoloDirectAllowedForActor('ADMIN', soloProfile)).toBe(true);
    expect(resolveDirectExecutionModeForActor('ADMIN', soloProfile)).toBe('SOLO_DIRECT');
    expect(isDirectExecutionAllowedForActor('RESPONSABLE_MAINTENANCE', soloProfile)).toBe(false);
    expect(isDirectExecutionAllowedForActor('RESPONSABLE', soloProfile)).toBe(false);
    expect(isDirectExecutionAllowedForActor('TECHNICIEN', soloProfile)).toBe(false);
    expect(isDirectExecutionAllowedForActor('VIEWER', soloProfile)).toBe(false);

    // TEAM_MAKER_CHECKER: NO bypass for any role
    expect(isDirectExecutionAllowedForActor('ADMIN', teamProfile)).toBe(false);
    expect(isDirectExecutionAllowedForActor('RESPONSABLE_MAINTENANCE', teamProfile)).toBe(false);
    expect(isDirectExecutionAllowedForActor('TECHNICIEN', teamProfile)).toBe(false);

    // isMakerCheckerSelfApproval respects active COORDINATOR_DIRECT profile
    expect(
      isMakerCheckerSelfApproval({
        submitterId: 'RESP-1',
        validatorId: 'RESP-1',
        hasExplicitValidatorId: true,
        actorRole: 'RESPONSABLE_MAINTENANCE',
      })
    ).toBe(false);

    expect(
      isMakerCheckerSelfApproval({
        submitterId: 'TECH-1',
        validatorId: 'TECH-1',
        hasExplicitValidatorId: true,
        actorRole: 'TECHNICIEN',
      })
    ).toBe(true);

    expect(
      isMakerCheckerSelfApproval({
        submitterId: 'MAG-1',
        validatorId: 'MAG-1',
        hasExplicitValidatorId: true,
        actorRole: 'RESPONSABLE_MAGASIN',
      })
    ).toBe(true);

    // Back in TEAM_FULL, even RESPONSABLE_MAINTENANCE and ADMIN are blocked from self-approval
    applyWorkspacePreset('TEAM_FULL');
    expect(
      isMakerCheckerSelfApproval({
        submitterId: 'RESP-1',
        validatorId: 'RESP-1',
        hasExplicitValidatorId: true,
        actorRole: 'RESPONSABLE_MAINTENANCE',
      })
    ).toBe(true);
    expect(
      isMakerCheckerSelfApproval({
        submitterId: 'ADM-1',
        validatorId: 'ADM-1',
        hasExplicitValidatorId: true,
        actorRole: 'ADMIN',
      })
    ).toBe(true);
  });

  it('4) emits COORDINATOR_DIRECT_EXECUTION audit events on direct execution in store slices while preserving all Phase 1 RBAC invariants', () => {
    applyWorkspacePreset('CENTRAL_COORDINATOR');

    // A) SortieDemand self-approval by RESPONSABLE_MAINTENANCE under COORDINATOR_DIRECT
    useGmaoStore.setState({
      sortieDemands: [
        {
          id: 'SD-COORD-1',
          code_bon_tech: 'BS-TECH-001',
          date: '2026-12-24',
          id_machine_registered: 'M-101',
          technicien: 'Karim Field',
          submitted_by_id: 'RESP-01',
          submitted_by_name: 'Nadia Coord',
          validation_status: 'PENDING_VALIDATION',
          items: [
            {
              ref: 'PDR-BEARING-6205',
              designation: 'Roulement 6205-2RS',
              quantite: 2,
              prix_unitaire: 120,
            },
          ],
        } as any,
      ],
    });

    const approvedDemand = useGmaoStore.getState().handleReviewSortieDemandValidation('SD-COORD-1', {
      decision: 'APPROVED',
      validatorId: 'RESP-01',
      validatorName: 'Nadia Coord',
      actorRole: 'RESPONSABLE_MAINTENANCE',
    });
    expect(approvedDemand).not.toBeNull();
    expect(approvedDemand?.validation_status).toBe('APPROVED');

    // B) Corrective BT direct closure by RESPONSABLE_MAINTENANCE under COORDINATOR_DIRECT
    useGmaoStore.setState({
      correctiveInterventions: [
        {
          id: 'BT-COORD-1',
          num_bt: 'BT-2026-001',
          code_machine: 'M-101',
          zone: 'Z-01',
          anomalie: 'Fuite joint hydraulique',
          statut: 'EN_COURS',
          date_debut: '2026-12-24',
          heure_debut: '08:00',
          intervenant: 'Karim Field',
        } as any,
      ],
    });

    const closedBt = useGmaoStore.getState().handleClotureIntervention('BT-COORD-1', {
      actorRole: 'RESPONSABLE_MAINTENANCE',
      validated_by_id: 'RESP-01',
      validated_by_name: 'Nadia Coord',
      action_realisee: 'Remplacement joint',
      date_fin: '2026-12-24',
      heure_fin: '09:30',
    });
    expect(closedBt).not.toBeNull();
    expect(closedBt?.statut).toBe('CLOTURE');

    // C) Preventive direct completion by RESPONSABLE_MAINTENANCE under COORDINATOR_DIRECT
    useGmaoStore.setState({
      preventiveTasks: [
        {
          id: 'PM-COORD-1',
          code: 'PM-101',
          id_machine: 'M-101',
          id_zone: 'Z-01',
          titre: 'Graissage paliers',
          frequence: 'Mensuelle',
          etat: 'À faire',
          prochaine_echeance: '2026-12-24',
        } as any,
      ],
    });

    const pmExec = useGmaoStore.getState().handleMarkTaskDone('PM-COORD-1', {
      actorRole: 'RESPONSABLE_MAINTENANCE',
      validated_by_id: 'RESP-01',
      validated_by_name: 'Nadia Coord',
      technicien: 'Karim Field',
      dureeMinutes: 45,
    });
    expect(pmExec).toBeTruthy();
    if (pmExec) {
      expect(pmExec.validation_status).toBe('APPROVED');
    }

    // Verify dedicated COORDINATOR_DIRECT_EXECUTION audit events emitted for all 3 operations
    const auditEvents = useGmaoStore.getState().auditEvents || [];
    const coordAuditEvents = auditEvents.filter(
      (e) => e.actionType === 'COORDINATOR_DIRECT_EXECUTION'
    );
    expect(coordAuditEvents.map((e) => e.entityType)).toEqual(
      expect.arrayContaining(['SORTIE_DEMAND', 'CORRECTIVE_BT', 'PREVENTIVE_EXECUTION'])
    );
    for (const ev of coordAuditEvents) {
      expect(ev.actorRole).toBe('RESPONSABLE_MAINTENANCE');
      expect((ev.after as any)?.executionMode).toBe('COORDINATOR_DIRECT');
    }

    // TECHNICIEN still cannot bypass Maker-Checker under COORDINATOR_DIRECT
    useGmaoStore.setState({
      correctiveInterventions: [
        {
          id: 'BT-TECH-GUARD',
          num_bt: 'BT-2026-002',
          code_machine: 'M-101',
          zone: 'Z-01',
          anomalie: 'Capteur desserré',
          statut: 'EN_COURS',
          date_debut: '2026-12-24',
          heure_debut: '10:00',
        } as any,
      ],
    });
    const techClosure = useGmaoStore.getState().handleClotureIntervention('BT-TECH-GUARD', {
      actorRole: 'TECHNICIEN',
      action_realisee: 'Serrage capteur',
    });
    expect(techClosure?.validation_status).toBe('PENDING_VALIDATION');
    expect(techClosure?.statut).not.toBe('CLOTURE');

    // Phase 1 locks MUST remain strictly preserved
    const respUser = { role: 'RESPONSABLE_MAINTENANCE' };
    expect(AuthorizationService.hasPermission(respUser, 'users.manage')).toBe(false);
    expect(AuthorizationService.hasPermission(respUser, 'settings.manage')).toBe(false);
    expect(AuthorizationService.hasPermission(respUser, 'personnel.roster.manage')).toBe(true);
    expect(AuthorizationService.hasPermission(respUser, 'personnel.roster.view')).toBe(true);

    expect(STRICT_ADMIN_ONLY_ENTITIES.has('users')).toBe(true);
    expect(STRICT_ADMIN_ONLY_ENTITIES.has('authAccounts')).toBe(true);
    expect(STRICT_ADMIN_ONLY_ENTITIES.has('currencyConfig')).toBe(true);
    expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'currencyConfig', 'POST').allowed).toBe(false);
    expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'authAccounts', 'POST').allowed).toBe(false);
    expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'users', 'POST').allowed).toBe(false);
    expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'technicians', 'POST').allowed).toBe(true);
    expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'technicians', 'DELETE').allowed).toBe(false);
    expect(canRoleMutateEntity('ADMIN', 'technicians', 'DELETE').allowed).toBe(true);
  });

  it('5) keeps SOLO_LIGHT locked and renders CENTRAL_COORDINATOR selector card with ADMIN-only switching', () => {
    expect(WORKSPACE_PRESET_DEFINITIONS.SOLO_LIGHT.enabled).toBe(false);
    expect(isWorkspacePresetEnabled('SOLO_LIGHT')).toBe(false);
    const lockedRes = applyWorkspacePreset('SOLO_LIGHT');
    expect(lockedRes.ok).toBe(false);
    expect(loadWorkspaceProfile().preset).toBe('TEAM_FULL');

    // Non-ADMIN (RESPONSABLE_MAINTENANCE) cannot switch presets via WorkspaceModeSelectorCard
    const respToast = vi.fn();
    React.act(() => {
      root.render(
        <WorkspaceModeSelectorCard
          currentUser={{ username: 'resp', name: 'Nadia Coord', role: 'RESPONSABLE_MAINTENANCE' }}
          showToast={respToast}
        />
      );
    });
    expect(container.querySelector('[data-testid="workspace-preset-card-CENTRAL_COORDINATOR"]')).not.toBeNull();
    const respCoordBtn = container.querySelector(
      '[data-testid="workspace-select-btn-CENTRAL_COORDINATOR"]'
    ) as HTMLButtonElement | null;
    expect(respCoordBtn?.disabled).toBe(true);
    const respLightBtn = container.querySelector(
      '[data-testid="workspace-select-btn-SOLO_LIGHT"]'
    ) as HTMLButtonElement | null;
    expect(respLightBtn?.disabled).toBe(true);

    // ADMIN can activate CENTRAL_COORDINATOR and receives audit event + updated badge
    const adminToast = vi.fn();
    React.act(() => {
      root.render(
        <WorkspaceModeSelectorCard
          currentUser={{ username: 'admin', name: 'Admin', role: 'ADMIN' }}
          showToast={adminToast}
        />
      );
    });

    const coordBtn = container.querySelector(
      '[data-testid="workspace-select-btn-CENTRAL_COORDINATOR"]'
    ) as HTMLButtonElement | null;
    expect(coordBtn).not.toBeNull();
    expect(coordBtn?.disabled).toBe(false);

    React.act(() => {
      coordBtn?.click();
    });

    expect(loadWorkspaceProfile().preset).toBe('CENTRAL_COORDINATOR');
    expect(loadWorkspaceProfile().governanceMode).toBe('COORDINATOR_DIRECT');
    const activeBadge = container.querySelector('[data-testid="workspace-active-mode-badge"]');
    expect(activeBadge?.textContent).toContain('Coordinateur Central');
    expect(activeBadge?.textContent).toContain('COORDINATOR_DIRECT');
    expect(storageService.getItem(STORAGE_KEYS.WORKSPACE_PROFILE)).toBeTruthy();

    const profileAudit = (useGmaoStore.getState().auditEvents || []).find(
      (e) => e.actionType === 'WORKSPACE_PROFILE_UPDATED'
    );
    expect(profileAudit).toBeTruthy();
    expect((profileAudit?.after as any)?.preset).toBe('CENTRAL_COORDINATOR');
    expect((profileAudit?.after as any)?.governanceMode).toBe('COORDINATOR_DIRECT');
  });
});
