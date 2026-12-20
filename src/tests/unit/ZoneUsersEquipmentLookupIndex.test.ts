import { describe, it, expect } from 'vitest';
import {
  buildZoneDirectoryIndex,
  buildPersonnelDirectoryIndex,
  buildEquipmentDirectoryIndex,
} from '../../domain/referentiel/zoneUsersEquipmentLookupIndex';

describe('ZoneUsersEquipmentLookupIndex (O(1) Domain Indexing)', () => {
  describe('buildZoneDirectoryIndex', () => {
    it('indexes multi-zone, ALL-zone, active, and archived staff accurately in a single pass', () => {
      const zones = [
        { id_zone: 'Z-01', code_zone: 'ATELIER_A', libelle: 'Atelier A' },
        { id_zone: 'Z-02', code_zone: 'UTILITES', libelle: 'Utilités' },
      ];
      const technicians = [
        { id_technician: 'TECH-1', nom: 'Ali', id_zone: 'Z-01', is_active: true },
        { id_technician: 'TECH-2', nom: 'Sami', zones: ['ALL'], is_active: true },
        { id_technician: 'TECH-3', nom: 'Old Tech', id_zone: 'Z-01', is_active: false },
      ];
      const operations = [
        { id_operation: 'OP-1', nom: 'Karim', role: 'RESPONSABLE', zones: ['Z-01', 'Z-02'], is_active: true },
        { id_operation: 'OP-2', nom: 'Nadia', role: 'OPERATEUR', id_zone: 'Z-01', is_active: true },
        { id_operation: 'OP-3', nom: 'Chef Global', role: 'RESPONSABLE', zones: ['ALL'], is_active: true },
        { id_operation: 'OP-4', nom: 'Former Op', role: 'OPERATEUR', id_zone: 'Z-02', is_active: false },
      ];

      const idx = buildZoneDirectoryIndex(zones, technicians, operations);

      const z1 = idx.getZoneStaff('Z-01');
      expect(z1.activeTechnicians.map((t) => t.id_technician)).toEqual(['TECH-1', 'TECH-2']);
      expect(z1.activeResponsables.map((o) => o.id_operation)).toEqual(['OP-1', 'OP-3']);
      expect(z1.activeOperators.map((o) => o.id_operation)).toEqual(['OP-2']);
      expect(z1.archivedMembersCount).toBe(1);
      expect(z1.linkedTechsTotal).toBe(3); // TECH-1 + TECH-3 + TECH-2(ALL)
      expect(z1.linkedOpsTotal).toBe(3); // OP-1 + OP-2 + OP-3(ALL)

      const z2 = idx.getZoneStaff('Z-02');
      expect(z2.activeTechnicians.map((t) => t.id_technician)).toEqual(['TECH-2']);
      expect(z2.activeResponsables.map((o) => o.id_operation)).toEqual(['OP-1', 'OP-3']);
      expect(z2.activeOperators).toHaveLength(0);
      expect(z2.archivedMembersCount).toBe(1);

      expect(idx.isDuplicateZoneId('z-01')).toBe(true);
      expect(idx.isDuplicateZoneId('Z-01', 'Z-01')).toBe(false);
      expect(idx.isDuplicateZoneCode('utilites')).toBe(true);
      expect(idx.isDuplicateZoneCode('UTILITES', 'Z-02')).toBe(false);
    });
  });

  describe('buildPersonnelDirectoryIndex', () => {
    it('computes all KPI counts and O(1) zone labels in a single pass', () => {
      const zones = [
        { id_zone: 'Z-01', code_zone: 'PROD', libelle: 'Hall Production' },
      ];
      const users = [
        { id: 'T1', type: 'TECHNICIEN', is_active: true, authAccount: { is_active: true } },
        { id: 'T2', type: 'TECHNICIEN', is_active: true, authAccount: null },
        { id: 'O1', type: 'OPERATEUR', is_active: true, authAccount: null },
        { id: 'R1', type: 'RESPONSABLE', is_active: true, authAccount: { is_active: true } },
        { id: 'T3', type: 'TECHNICIEN', is_active: false, authAccount: null },
      ];
      const workload = {
        T1: { isOverloaded: true },
        T2: { isOverloaded: false },
      };

      const idx = buildPersonnelDirectoryIndex(zones, users, workload);

      expect(idx.kpi).toEqual({
        activeTotal: 4,
        archivedTotal: 1,
        techCount: 2,
        opCount: 1,
        respCount: 1,
        overloadedCount: 1,
        noAccountCount: 2,
      });
      expect(idx.resolveZoneLabel('Z-01')).toBe('Hall Production');
      expect(idx.resolveZoneLabel('PROD')).toBe('Hall Production');
      expect(idx.resolveZoneLabel('ALL')).toBe('ALL');
      expect(idx.resolveZoneLabel('UNKNOWN')).toBe('UNKNOWN');
      expect(idx.existingIdsSet.has('T1')).toBe(true);
    });
  });

  describe('buildEquipmentDirectoryIndex', () => {
    it('indexes system types, zones, technicians (id_technician & id), and active SYSTEM_GENERAL counts', () => {
      const systemTypes = [{ id_system_type: 'SYS-AIR', nom: 'Air Comprimé' }];
      const zones = [{ id_zone: 'Z-UTIL', code_zone: 'UTIL', libelle: 'Local Utilités' }];
      const techs = [{ id_technician: 'TECH-09', nom: 'Youssef' }];
      const machines = [
        {
          id_machine: 'EQ-01',
          code_machine: 'COMP-01',
          asset_scope: 'SYSTEM_GENERAL',
          id_system_type: 'SYS-AIR',
          id_zone_default: 'Z-UTIL',
          statut: 'EN_SERVICE',
          is_active: true,
        },
        {
          id_machine: 'EQ-02',
          code_machine: 'COMP-02',
          asset_scope: 'SYSTEM_GENERAL',
          id_system_type: 'SYS-AIR',
          id_zone_default: 'Z-UTIL',
          statut: 'ARCHIVEE',
          is_active: false,
        },
        {
          id_machine: 'M-PROD-1',
          code_machine: 'PR-01',
          asset_scope: 'MACHINE_PRODUCTION',
          id_zone_default: 'Z-UTIL',
          statut: 'EN_SERVICE',
          is_active: true,
        },
      ];

      const idx = buildEquipmentDirectoryIndex(machines, systemTypes, zones, techs);

      expect(idx.systemTypeById.get('SYS-AIR')?.nom).toBe('Air Comprimé');
      expect(idx.techById.get('TECH-09')?.nom).toBe('Youssef');
      expect(idx.equipmentCountBySystemType.get('SYS-AIR')).toBe(1); // excludes archived EQ-02
      expect(idx.equipmentCountByZone.get('Z-UTIL')).toBe(1); // excludes production machine & archived
      expect(idx.isDuplicateMachineCode('comp-01')).toBe(true);
      expect(idx.isDuplicateMachineCode('COMP-01', 'EQ-01')).toBe(false);
    });
  });

  describe('O(1) Performance Benchmark (5,000 records)', () => {
    it('builds all 3 directory indexes and performs 5,000 lookups in < 100ms', () => {
      const zones = Array.from({ length: 500 }, (_, i) => ({
        id_zone: `Z-${i}`,
        code_zone: `CODE-${i}`,
        libelle: `Zone ${i}`,
      }));
      const techs = Array.from({ length: 2500 }, (_, i) => ({
        id_technician: `TECH-${i}`,
        nom: `Tech ${i}`,
        id_zone: `Z-${i % 500}`,
        is_active: i % 10 !== 0,
      }));
      const ops = Array.from({ length: 2500 }, (_, i) => ({
        id_operation: `OP-${i}`,
        nom: `Op ${i}`,
        role: i % 5 === 0 ? 'RESPONSABLE' : 'OPERATEUR',
        zones: i % 100 === 0 ? ['ALL'] : [`Z-${i % 500}`],
        is_active: i % 12 !== 0,
      }));
      const systemTypes = Array.from({ length: 50 }, (_, i) => ({
        id_system_type: `SYS-${i}`,
        nom: `System ${i}`,
      }));
      const machines = Array.from({ length: 5000 }, (_, i) => ({
        id_machine: `EQ-${i}`,
        code_machine: `EQC-${i}`,
        asset_scope: 'SYSTEM_GENERAL',
        id_system_type: `SYS-${i % 50}`,
        id_zone_default: `Z-${i % 500}`,
        statut: 'EN_SERVICE',
        is_active: true,
      }));

      const t0 = performance.now();
      const zIdx = buildZoneDirectoryIndex(zones, techs, ops);
      for (let i = 0; i < 500; i += 1) {
        zIdx.getZoneStaff(`Z-${i}`);
      }
      const pIdx = buildPersonnelDirectoryIndex(
        zones,
        techs.map((t) => ({ id: t.id_technician, type: 'TECHNICIEN', is_active: t.is_active }))
      );
      for (let i = 0; i < 2500; i += 1) {
        pIdx.resolveZoneLabel(`Z-${i % 500}`);
      }
      const eIdx = buildEquipmentDirectoryIndex(machines, systemTypes, zones, techs);
      for (let i = 0; i < 5000; i += 1) {
        eIdx.systemTypeById.get(`SYS-${i % 50}`);
      }
      const elapsedMs = performance.now() - t0;

      expect(pIdx.kpi.activeTotal + pIdx.kpi.archivedTotal).toBe(2500);
      expect(eIdx.equipmentCountBySystemType.get('SYS-0')).toBe(100);
      expect(elapsedMs).toBeLessThan(100);
    });
  });
});
