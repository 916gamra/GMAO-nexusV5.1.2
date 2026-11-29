import { describe, expect, it } from 'vitest';
import {
  reconcileExternalRepairs,
  computeExecutiveMaintenanceSummary,
  computeMachineHealthSummary,
  computeDashboardActivityMix,
  computeStockComplianceRate,
  formatRateDisplay,
  resolveDashboardWorkspaceProjection,
} from '../../core/domain/DashboardEngine';
import { WORKSPACE_PRESET_DEFINITIONS } from '../../core/workspace/workspaceProfile';

describe('DashboardEngine — Step 1 SSOT & Math Hardening', () => {
  it('reconciles sortiesExterne as canonical SSOT, suppresses returned mirrors in mouvements, and keeps legacy standalone rows', () => {
    const result = reconcileExternalRepairs({
      todayStr: '2026-06-15',
      sortiesExterne: [
        {
          id: 'SE-OPEN-1',
          code: 'SORT-EXT-001',
          ref_moteur: 'MOT-15KW',
          designation_moteur: 'Moteur 15kW Extrudeuse',
          id_machine: 'MCH-01',
          fournisseur_externe: 'Bobinage Atlas',
          date_retour_prevue: '2026-06-10',
          etat: 'EN_COURS',
        },
        {
          id: 'SE-RETURNED-2',
          code: 'SORT-EXT-002',
          ref_moteur: 'MOT-7KW',
          designation_moteur: 'Moteur 7.5kW Convoyeur',
          id_machine: 'MCH-02',
          fournisseur_externe: 'Bobinage Atlas',
          date_retour_prevue: '2026-06-05',
          etat: 'RETOURNÉ',
        },
      ],
      mouvements: [
        // Stale mirror of SORT-EXT-002 (no #RETOUR_RECU tag) -> MUST be suppressed!
        {
          id: 'MVT-MIRROR-2',
          type: 'Sortie Externe',
          action_id: 'REPARATION_EXTERNE',
          code_bon: 'SORT-EXT-002',
          ref: 'MOT-7KW',
          quantite: 1,
          date_retour_prevue: '2026-06-05',
        },
        // Stale mirror of SORT-EXT-001 -> MUST NOT be double-counted!
        {
          id: 'MVT-MIRROR-1',
          type: 'Sortie Externe',
          code_bon: 'SORT-EXT-001',
          ref: 'MOT-15KW',
          quantite: 1,
        },
        // Genuine standalone legacy movement -> MUST be preserved
        {
          id: 'MVT-LEGACY-3',
          type: 'Sortie Externe',
          code_bon: 'BS-EXT-099',
          ref: 'PMP-04',
          designation: 'Pompe Hydraulique',
          quantite: 1,
          date_retour_prevue: '2026-06-20',
          prestataire_externe: 'Hydro Service',
        },
      ],
    });

    expect(result.allExternalRepairs).toHaveLength(3);
    expect(result.pendingExternalRepairs.map((r) => r.code_bon)).toEqual([
      'SORT-EXT-001',
      'BS-EXT-099',
    ]);
    expect(result.overdueRepairs.map((r) => r.code_bon)).toEqual(['SORT-EXT-001']);
  });

  it('returns honest null rates (displayed as —) on empty factory with zero contradiction', () => {
    const exec = computeExecutiveMaintenanceSummary({
      machines: [],
      preventiveTasks: [],
      correctiveInterventions: [],
      todayStr: '2026-06-15',
    });
    const fleet = computeMachineHealthSummary({
      machines: [],
      mouvements: [],
      correctiveInterventions: [],
      preventiveExecutions: [],
    });
    const stockRate = computeStockComplianceRate({ totalArticles: 0, ok: 0 });

    expect(exec.pmComplianceRate).toBeNull();
    expect(formatRateDisplay(exec.pmComplianceRate)).toBe('—');
    expect(fleet.availabilityRate).toBeNull();
    expect(formatRateDisplay(fleet.availabilityRate)).toBe('—');
    expect(stockRate).toBeNull();
    expect(formatRateDisplay(stockRate)).toBe('—');
  });

  it('strictly separates EN_ATTENTE_VALIDATION from openDiCount and respects camelCase validationStatus', () => {
    const exec = computeExecutiveMaintenanceSummary({
      machines: [{ id_machine_registered: 'MCH-01', status: 'En Service' }],
      preventiveTasks: [
        { id: 'PM-1', id_machine: 'MCH-01', etat: 'Fait' },
        { id: 'PM-2', id_machine: 'MCH-01', etat: 'Planifié', date_prochaine: '2026-06-01' },
      ],
      correctiveInterventions: [
        { id: 'WO-1', statut: 'DEMANDE' },
        { id: 'WO-2', statut: 'EN_ATTENTE_VALIDATION', validation_status: 'PENDING_VALIDATION' },
        { id: 'WO-3', statut: 'BT_PLANIFIE' },
        { id: 'WO-4', statut: 'EN_COURS' },
        { id: 'WO-5', statut: 'CLOTURE', validationStatus: 'REJECTED' },
        { id: 'WO-6', statut: 'CLOTURE', duree_nette_min: 90 },
      ],
      todayStr: '2026-06-15',
    });

    expect(exec.openDiCount).toBe(1);
    expect(exec.pendingValidationBtCount).toBe(1);
    expect(exec.plannedBtCount).toBe(1);
    expect(exec.liveBtCount).toBe(1);
    expect(exec.activeCorrectiveTotal).toBe(3);
    expect(exec.closedBtCount).toBe(1);
    expect(exec.mttrMinutes).toBe(90);
    expect(exec.mttrDisplay).toBe('1.5 h');
    expect(exec.pmDoneCount).toBe(1);
    expect(exec.pmOverdueCount).toBe(1);
    expect(exec.pmComplianceRate).toBe(50);
  });

  it('computes real maintenance activity mix even when mouvements is empty and avoids double-counting BT movements', () => {
    const mix = computeDashboardActivityMix({
      correctiveInterventions: [
        { id: 'WO-10', num_bt: 'BT-010', statut: 'CLOTURE' },
        { id: 'WO-11', num_bt: 'BT-011', statut: 'EN_COURS' },
      ],
      preventiveExecutions: [
        { id: 'EX-1', id_machine: 'MCH-01', date_execution: '2026-06-10' },
      ],
      mouvements: [
        // Linked to BT-010 -> should NOT double-count CORRECTIVE
        {
          id: 'MVT-1',
          type: 'Sortie',
          action_id: 'CORRECTIVE',
          code_bon: 'BT-010',
          quantite: 2,
        },
        // Standalone consumable sortie -> counts in USAGE
        {
          id: 'MVT-2',
          type: 'Sortie',
          action_id: 'USAGE',
          code_bon: 'BON-99',
          quantite: 5,
        },
      ],
      includeStockFlows: false,
    });

    expect(mix.counts.CORRECTIVE).toBe(2);
    expect(mix.counts.PREVENTIVE).toBe(1);
    expect(mix.counts.USAGE).toBe(1);
    expect(mix.counts.REAPPRO).toBe(0);
    expect(mix.totalActions).toBe(4);
    expect(mix.totalSortieQty).toBe(7);
  });

  it('projects TEAM_FULL vs SOLO_EXPERT workspace capabilities cleanly', () => {
    const teamProj = resolveDashboardWorkspaceProjection(
      WORKSPACE_PRESET_DEFINITIONS.TEAM_FULL.defaultProfile,
      0
    );
    expect(teamProj.showStockWidgets).toBe(true);
    expect(teamProj.showFullValidationGovernance).toBe(true);
    expect(teamProj.showSoloReconciliationBanner).toBe(false);

    const soloClean = resolveDashboardWorkspaceProjection(
      WORKSPACE_PRESET_DEFINITIONS.SOLO_EXPERT.defaultProfile,
      0
    );
    expect(soloClean.isSoloExpert).toBe(true);
    expect(soloClean.showStockWidgets).toBe(false);
    expect(soloClean.showPurchaseOrders).toBe(false);
    expect(soloClean.showFullValidationGovernance).toBe(false);
    expect(soloClean.showSoloReconciliationBanner).toBe(false);

    const soloResidual = resolveDashboardWorkspaceProjection(
      WORKSPACE_PRESET_DEFINITIONS.SOLO_EXPERT.defaultProfile,
      3
    );
    expect(soloResidual.showFullValidationGovernance).toBe(false);
    expect(soloResidual.showSoloReconciliationBanner).toBe(true);
  });
});
