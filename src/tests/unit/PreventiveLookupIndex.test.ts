import { describe, expect, it } from 'vitest';
import {
  buildMachineTaskComponentIndex,
  buildPreventiveMachineMap,
  buildStockByLowerRefMap,
  buildTechnicianByDisplayNameMap,
  buildZoneMachineCountMap,
  computePreventiveHeaderCounters,
  formatPreventiveTechnicianDisplayName,
  hasExistingRoutineForAnomaly,
  normalizePreventiveMachineKey,
  resolvePreventiveMachine,
} from '../../domain/preventive/preventiveLookupIndex';

describe('PreventiveLookupIndex — O(1) Lookup Maps & Single-Pass Header Counters', () => {
  it('indexes machines by raw and normalized identifiers while preserving first-match semantics', () => {
    const machines = [
      { id_machine_registered: 'FRM-01', code: 'C01', compteur_heures: 1200 },
      { id_machine_registered: 'frm-01', code: 'C01-DUP', compteur_heures: 9999 },
      { id: 'EXT-02', id_machine: 'EXT-LEGACY', compteur_heures: 540 },
    ];

    const map = buildPreventiveMachineMap(machines);

    expect(normalizePreventiveMachineKey('  frm-01 ')).toBe('FRM-01');
    expect(resolvePreventiveMachine(map, 'FRM-01')?.compteur_heures).toBe(1200);
    expect(resolvePreventiveMachine(map, 'frm-01')?.compteur_heures).toBe(1200);
    expect(resolvePreventiveMachine(map, 'c01')?.compteur_heures).toBe(1200);
    expect(resolvePreventiveMachine(map, 'ext-legacy')?.id).toBe('EXT-02');
    expect(resolvePreventiveMachine(map, '')).toBeUndefined();
    expect(resolvePreventiveMachine(map, null)).toBeUndefined();
  });

  it('counts machines per zone in a single pass across canonical and fallback zone fields', () => {
    const counts = buildZoneMachineCountMap([
      { id_zone_default: 'Z1' },
      { id_zone: 'Z1 ' },
      { zone: 'Z2' },
      { id_zone_default: '' },
    ]);

    expect(counts.get('Z1')).toBe(2);
    expect(counts.get('Z2')).toBe(1);
    expect(counts.size).toBe(2);
  });

  it('indexes technicians by canonical display name across object and string representations', () => {
    const techs = [
      { nom: 'Alami', prenom: 'Karim', specialite: 'Électromécanique' },
      { nom_technicien: 'Bennani Omar', specialite: 'Hydraulique' },
      'Technicien Externe',
    ];

    expect(formatPreventiveTechnicianDisplayName(techs[0])).toBe('Alami Karim');
    expect(formatPreventiveTechnicianDisplayName(techs[1])).toBe('Bennani Omar');
    expect(formatPreventiveTechnicianDisplayName(techs[2])).toBe('Technicien Externe');

    const map = buildTechnicianByDisplayNameMap(techs);
    const karim = map.get('Alami Karim');
    expect(typeof karim === 'object' && karim?.specialite).toBe('Électromécanique');
    expect(map.get('Technicien Externe')).toBe('Technicien Externe');
  });

  it('indexes consumable stock references case-insensitively with first-match semantics', () => {
    const stockMap = buildStockByLowerRefMap([
      { ref: 'FILT-HYD-01', prix_unitaire: 120 },
      { ref: 'filt-hyd-01', prix_unitaire: 999 },
      { reference: 'ROUL-6205', prix_unitaire: 45 },
    ]);

    expect(stockMap.get('filt-hyd-01')?.prix_unitaire).toBe(120);
    expect(stockMap.get('roul-6205')?.prix_unitaire).toBe(45);
    expect(stockMap.get('unknown')).toBeUndefined();
  });

  it('detects existing anti-recurrence preventive routines via O(1) machine bucket lookup', () => {
    const idx = buildMachineTaskComponentIndex([
      { id_machine: 'FRM-01', composant: 'Contrôle fuite hydraulique' },
      { id_machine: 'FRM-02', composant: 'Graissage palier' },
    ]);

    expect(
      hasExistingRoutineForAnomaly(idx, 'frm-01', 'Contrôle fuite hydraulique', 'fuite hydraulique')
    ).toBe(true);
    expect(
      hasExistingRoutineForAnomaly(idx, 'FRM-01', 'Contrôle vérin', 'fuite hydraulique')
    ).toBe(true);
    expect(
      hasExistingRoutineForAnomaly(idx, 'FRM-02', 'Contrôle fuite hydraulique', 'fuite hydraulique')
    ).toBe(false);
    expect(
      hasExistingRoutineForAnomaly(idx, 'FRM-99', 'Contrôle moteur', 'moteur')
    ).toBe(false);
  });

  it('computes pending validation, clarification, and overdue counter tasks in a single pass', () => {
    const machines = [
      { id_machine_registered: 'M-1', compteur_heures: 1500 },
      { id_machine_registered: 'M-2', dernier_releve_compteur: 800 },
    ];
    const machineMap = buildPreventiveMachineMap(machines);

    const tasks = [
      // Overdue via machine live compteur_heures (1500 >= 1200)
      {
        id_machine: 'M-1',
        type_declencheur: 'COMPTEUR',
        etat: 'À faire',
        compteur_prochain_declenchement: 1200,
      },
      // Overdue via fallback target = last(500) + interval(300) = 800 <= 800
      {
        id_machine: 'm-2',
        type_declencheur: 'HYBRIDE',
        etat: 'À faire',
        compteur_dernier_declenchement: 500,
        compteur_seuil_intervalle: 300,
      },
      // Excluded from overdue because awaiting supervisor validation
      {
        id_machine: 'M-1',
        type_declencheur: 'COMPTEUR',
        etat: 'En attente validation',
        compteur_prochain_declenchement: 1000,
      },
      // Counted in clarification, excluded from overdue counter badge
      {
        id_machine: 'M-1',
        type_declencheur: 'COMPTEUR',
        etat: 'À clarifier',
        validation_status: 'NEEDS_CLARIFICATION',
        compteur_prochain_declenchement: 1000,
      },
      // Clarification via validation_status even if etat differs
      {
        id_machine: 'M-2',
        type_declencheur: 'CALENDAIRE',
        etat: 'À faire',
        validation_status: 'NEEDS_CLARIFICATION',
      },
      // Not yet overdue (1500 < 2000)
      {
        id_machine: 'M-1',
        compteur_seuil_intervalle: 500,
        compteur_prochain_declenchement: 2000,
        etat: 'À faire',
      },
    ];

    const executions = [
      { validation_status: 'PENDING_VALIDATION' },
      { validation_status: 'APPROVED' },
      { validation_status: 'PENDING_VALIDATION' },
    ];

    const counters = computePreventiveHeaderCounters({ tasks, executions, machineMap });
    expect(counters).toEqual({
      pendingValidationCount: 2,
      needsClarificationCount: 2,
      overdueCounterTasksCount: 2,
    });
  });

  it('scales cleanly on 2,000 tasks across 500 machines in O(T + M) time', () => {
    const machines = Array.from({ length: 500 }, (_, i) => ({
      id_machine_registered: `MACH-${i + 1}`,
      id_zone_default: `Z-${(i % 10) + 1}`,
      compteur_heures: 1000 + i,
    }));
    const tasks = Array.from({ length: 2000 }, (_, i) => ({
      id_machine: `MACH-${(i % 500) + 1}`,
      type_declencheur: 'COMPTEUR',
      etat: 'À faire',
      compteur_prochain_declenchement: i % 2 === 0 ? 500 : 5000,
    }));

    const machineMap = buildPreventiveMachineMap(machines);
    const counters = computePreventiveHeaderCounters({ tasks, executions: [], machineMap });

    expect(counters.overdueCounterTasksCount).toBe(1000);
    expect(buildZoneMachineCountMap(machines).get('Z-1')).toBe(50);
  });
});
