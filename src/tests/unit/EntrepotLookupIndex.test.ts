import { describe, expect, it } from 'vitest';
import {
  buildEntrepotCatalogMaps,
  buildCompGroupStatsMap,
  buildCompFamilyStatsIndex,
  buildCompTemplateStatsIndex,
  buildPartGroupStatsMap,
  buildPartTypeStatsIndex,
  buildPartDesignationStatsIndex,
  getCompTemplateRecordId,
  getPartDesignationRecordKey,
  getPartGroupRecordId,
} from '../../domain/warehouse/entrepotLookupIndex';

describe('entrepotLookupIndex — O(1) Warehouse & Referentiel Indexing', () => {
  it('resolves catalog maps and multi-key diagnostic lookups in O(1)', () => {
    const maps = buildEntrepotCatalogMaps({
      families: [{ id_family: 'FAM-MOT', libelle: 'Moteurs' }],
      templates: [{ id_templates: 'TPL-MOT-01', id_family: 'FAM-MOT', libelle: 'Moteur 5.5kW' }],
      types: [{ id_type: 'TYPE-RLM', id_group: 'GRP-MEC', libelle: 'Roulements' }],
      diagnostics: [
        { id: 'D-1', ref: 'PRT-6205', id_part: 'PRT-6205', id_diag: 'DIAG-6205', designation: 'Roulement 6205-2RS', id_type: 'TYPE-RLM' },
      ],
      zones: [{ id_zone: 'Z-01', nom: 'Atelier A' }],
      machines: [{ id_machine_registered: 'M-100', designation: 'Presse 100T' }],
    });

    expect(maps.familyById.get('FAM-MOT')?.libelle).toBe('Moteurs');
    expect(maps.templateById.get('TPL-MOT-01')?.libelle).toBe('Moteur 5.5kW');
    expect(maps.typeById.get('TYPE-RLM')?.libelle).toBe('Roulements');
    expect(maps.zoneById.get('Z-01')?.nom).toBe('Atelier A');
    expect(maps.machineById.get('M-100')?.designation).toBe('Presse 100T');

    expect(maps.resolveDiagnostic({ id_diag: 'DIAG-6205' })?.ref).toBe('PRT-6205');
    expect(maps.resolveDiagnostic({ ref: 'PRT-6205' })?.id).toBe('D-1');
    expect(maps.resolveDiagnostic({ id_part_designation: 'PRT-6205' })?.id).toBe('D-1');
    expect(maps.resolveDiagnostic({ designation: 'Roulement 6205-2RS' })?.ref).toBe('PRT-6205');
    expect(maps.resolveDiagnostic({ ref: 'UNKNOWN' })).toBeUndefined();
  });

  it('aggregates CompGroup, CompFamily, and CompTemplate stats counting strictly COMPONENT items and deduplicating multi-link matches', () => {
    const compGroups = [
      { id: 'GRP-COMP-01', id_groupe: 'GRP-COMP-01', code: 'ELEC', libelle: 'Électrique' },
      { id: 'GRP-COMP-02', id_groupe: 'GRP-COMP-02', code: 'HYD', libelle: 'Hydraulique' },
    ];
    const compFamilies = [
      { id_family: 'FAM-MOT', id_groupe: 'GRP-COMP-01', libelle: 'Moteurs' },
      { id_family: 'FAM-PMP', id_groupe: 'HYD', libelle: 'Pompes' },
    ];
    const compTemplates = [
      { id_templates: 'TPL-MOT-01', id_family: 'FAM-MOT', id_groupe: 'GRP-COMP-01', libelle: 'Moteur 5.5kW' },
      { id_templates: 'TPL-PMP-01', id_family: 'FAM-PMP', libelle: 'Pompe Hyd' },
    ];
    const warehouseItems = [
      // Component matching both id_family, id_templates, and id_groupe -> must count ONCE per group
      { id_warehouse_item: 'C-1', nature: 'COMPONENT', id_family: 'FAM-MOT', id_templates: 'TPL-MOT-01', id_groupe: 'GRP-COMP-01' },
      // Component matching via template only
      { id_warehouse_item: 'C-2', nature: 'COMPOSANT', id_templates: 'TPL-PMP-01' },
      // PART item carrying same id_family/id_templates must be EXCLUDED
      { id_warehouse_item: 'P-1', nature: 'PART', id_family: 'FAM-MOT', id_templates: 'TPL-MOT-01', id_groupe: 'GRP-COMP-01' },
    ];

    const grpStats = buildCompGroupStatsMap(compGroups, compFamilies, compTemplates, warehouseItems);
    expect(grpStats['GRP-COMP-01']).toEqual({ familiesCount: 1, templatesCount: 1, itemsCount: 1 });
    expect(grpStats['GRP-COMP-02']).toEqual({ familiesCount: 1, templatesCount: 1, itemsCount: 1 });

    const famIndex = buildCompFamilyStatsIndex(compGroups, compTemplates, warehouseItems);
    expect(famIndex.groupByKey.get('ELEC')?.id).toBe('GRP-COMP-01');
    expect(famIndex.templateCountByFamilyId.get('FAM-MOT')).toBe(1);
    expect(famIndex.warehouseCountByFamilyId.get('FAM-MOT')).toBe(1);
    expect(famIndex.warehouseCountByFamilyId.get('FAM-PMP')).toBeUndefined();

    const tplIndex = buildCompTemplateStatsIndex(compGroups, compFamilies, warehouseItems);
    expect(tplIndex.familyById.get('FAM-MOT')?.libelle).toBe('Moteurs');
    expect(tplIndex.warehouseCountByTemplateId.get('TPL-MOT-01')).toBe(1);
    expect(tplIndex.warehouseCountByTemplateId.get('TPL-PMP-01')).toBe(1);
  });

  it('aggregates PartGroup, PartType, and PartDesignation stats counting strictly PART items and deduplicating multi-key matches', () => {
    const partGroups = [
      { id: 'GRP-PRT-01', id_group: 'GRP-PRT-01', code: 'MEC', libelle: 'Mécanique' },
    ];
    const partTypes = [
      { id_type: 'TYPE-RLM', id_group: 'GRP-PRT-01', libelle: 'Roulements' },
    ];
    const partDesignations = [
      { id: 'PD-1', ref: 'PRT-6205', id_part: 'PRT-6205', id_type: 'TYPE-RLM', designation: 'Roulement 6205' },
    ];
    const warehouseItems = [
      // Matches by id_warehouse_item AND ref AND designation -> must count ONCE
      {
        id_warehouse_item: 'PRT-6205',
        ref: 'PRT-6205',
        id_type: 'TYPE-RLM',
        id_group: 'GRP-PRT-01',
        designation: 'Roulement 6205',
        nature: 'PART',
      },
      // Matches by designation only -> counts as 2nd item
      {
        id_warehouse_item: 'PRT-6205-B',
        id_type: 'TYPE-RLM',
        designation: 'Roulement 6205',
        nature: 'PARTIE',
      },
      // COMPONENT item must be strictly excluded
      {
        id_warehouse_item: 'COMP-6205',
        ref: 'PRT-6205',
        id_type: 'TYPE-RLM',
        id_group: 'GRP-PRT-01',
        designation: 'Roulement 6205',
        nature: 'COMPONENT',
      },
    ];

    const partGrpStats = buildPartGroupStatsMap(partGroups, partTypes, partDesignations, warehouseItems);
    expect(partGrpStats[getPartGroupRecordId(partGroups[0])]).toEqual({
      typesCount: 1,
      designationsCount: 1,
      itemsCount: 2,
    });

    const partTypeIndex = buildPartTypeStatsIndex(partDesignations, warehouseItems);
    expect(partTypeIndex.designationCountByTypeId.get('TYPE-RLM')).toBe(1);
    expect(partTypeIndex.warehouseCountByTypeId.get('TYPE-RLM')).toBe(2);

    const desigIndex = buildPartDesignationStatsIndex(partTypes, partDesignations, warehouseItems);
    expect(desigIndex.typeById.get('TYPE-RLM')?.libelle).toBe('Roulements');
    expect(desigIndex.warehouseCountByDesignationKey.get(getPartDesignationRecordKey(partDesignations[0]))).toBe(2);
  });

  it('normalizes record keys consistently via helper functions', () => {
    expect(getPartGroupRecordId({ id: 'ID-1', id_group: 'GRP-1', code: 'C1' })).toBe('GRP-1');
    expect(getCompTemplateRecordId({ id_template: 'TPL-2' })).toBe('TPL-2');
    expect(getPartDesignationRecordKey({ id_part: 'P-9', id: 'X' })).toBe('P-9');
  });

  it('scales linearly on 5,000 warehouse items well under 100ms', () => {
    const groups = Array.from({ length: 25 }, (_, i) => ({
      id: `GRP-${i}`,
      id_group: `GRP-${i}`,
      id_groupe: `GRP-${i}`,
      code: `C-${i}`,
    }));
    const families = Array.from({ length: 100 }, (_, i) => ({
      id_family: `FAM-${i}`,
      id_groupe: `GRP-${i % 25}`,
    }));
    const templates = Array.from({ length: 250 }, (_, i) => ({
      id_templates: `TPL-${i}`,
      id_family: `FAM-${i % 100}`,
    }));
    const types = Array.from({ length: 100 }, (_, i) => ({
      id_type: `TYPE-${i}`,
      id_group: `GRP-${i % 25}`,
    }));
    const designations = Array.from({ length: 500 }, (_, i) => ({
      ref: `PRT-${i}`,
      id_type: `TYPE-${i % 100}`,
      designation: `Part ${i}`,
    }));
    const warehouseItems = Array.from({ length: 5000 }, (_, i) =>
      i % 2 === 0
        ? {
            id_warehouse_item: `COMP-${i}`,
            nature: 'COMPONENT',
            id_family: `FAM-${i % 100}`,
            id_templates: `TPL-${i % 250}`,
          }
        : {
            id_warehouse_item: `PART-${i}`,
            ref: `PRT-${i % 500}`,
            nature: 'PART',
            id_type: `TYPE-${i % 100}`,
            designation: `Part ${i % 500}`,
          }
    );

    const t0 = performance.now();
    const cg = buildCompGroupStatsMap(groups, families, templates, warehouseItems);
    const pg = buildPartGroupStatsMap(groups, types, designations, warehouseItems);
    const pd = buildPartDesignationStatsIndex(types, designations, warehouseItems);
    const elapsedMs = performance.now() - t0;

    expect(Object.keys(cg).length).toBe(25);
    expect(Object.keys(pg).length).toBe(25);
    expect(pd.warehouseCountByDesignationKey.get('PRT-1')).toBe(10);
    expect(elapsedMs).toBeLessThan(100);
  });
});
