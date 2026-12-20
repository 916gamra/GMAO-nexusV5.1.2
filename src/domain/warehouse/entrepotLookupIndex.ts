import { isWarehouseComponent, isWarehousePart } from '../../core/domain/EntrepotItem';

export interface IndexedEntityLike {
  id?: string | number;
  code?: string;
  [key: string]: unknown;
}

export interface CompGroupLike extends IndexedEntityLike {
  id?: string | number;
  id_groupe?: string;
  code?: string;
  libelle?: string;
}

export interface CompFamilyLike extends IndexedEntityLike {
  id_family?: string;
  id_groupe?: string;
  libelle?: string;
}

export interface CompTemplateLike extends IndexedEntityLike {
  id_templates?: string;
  id_template?: string;
  id_comp_template?: string;
  id_family?: string;
  id_groupe?: string;
  libelle?: string;
}

export interface PartGroupLike extends IndexedEntityLike {
  id?: string | number;
  id_group?: string;
  id_groupe?: string;
  code?: string;
  libelle?: string;
}

export interface PartTypeLike extends IndexedEntityLike {
  id?: string | number;
  id_type?: string;
  id_group?: string;
  id_groupe?: string;
  code_group?: string;
  group?: string;
  libelle?: string;
}

export interface PartDesignationLike extends IndexedEntityLike {
  id?: string | number;
  ref?: string;
  id_part?: string;
  id_diag?: string;
  id_type?: string;
  type?: string;
  id_group?: string;
  id_groupe?: string;
  code_group?: string;
  group?: string;
  designation?: string;
  libelle?: string;
}

export interface WarehouseItemLike extends IndexedEntityLike {
  id?: string | number;
  id_warehouse_item?: string;
  ref?: string;
  id_diag?: string;
  id_part_designation?: string;
  designation?: string;
  id_family?: string;
  id_templates?: string;
  id_template?: string;
  id_groupe?: string;
  id_group?: string;
  code_group?: string;
  group?: string;
  id_type?: string;
  id_part_type?: string;
  categorie?: string;
  type_element?: string;
  type_objet?: string;
}

export interface MachineLike extends IndexedEntityLike {
  id_machine_registered?: string;
  id_machine?: string;
  id?: string | number;
  designation?: string;
  nom?: string;
  id_zone_default?: string;
}

export interface ZoneLike extends IndexedEntityLike {
  id_zone?: string;
  id?: string | number;
  libelle?: string;
  nom?: string;
  nom_zone?: string;
}

export interface EntrepotCatalogMaps<
  TFamily extends CompFamilyLike = CompFamilyLike,
  TTemplate extends CompTemplateLike = CompTemplateLike,
  TType extends PartTypeLike = PartTypeLike,
  TDiag extends PartDesignationLike = PartDesignationLike,
  TZone extends ZoneLike = ZoneLike,
  TMachine extends MachineLike = MachineLike,
> {
  familyById: Map<string, TFamily>;
  templateById: Map<string, TTemplate>;
  typeById: Map<string, TType>;
  diagnosticByKey: Map<string, TDiag>;
  zoneById: Map<string, TZone>;
  machineById: Map<string, TMachine>;
  resolveDiagnostic: (item: WarehouseItemLike) => TDiag | undefined;
}

export interface CompGroupStats {
  familiesCount: number;
  templatesCount: number;
  itemsCount: number;
}

export interface CompFamilyStatsIndex<TGroup extends CompGroupLike = CompGroupLike> {
  groupByKey: Map<string, TGroup>;
  templateCountByFamilyId: Map<string, number>;
  warehouseCountByFamilyId: Map<string, number>;
}

export interface CompTemplateStatsIndex<
  TGroup extends CompGroupLike = CompGroupLike,
  TFamily extends CompFamilyLike = CompFamilyLike,
> {
  groupByKey: Map<string, TGroup>;
  familyById: Map<string, TFamily>;
  warehouseCountByTemplateId: Map<string, number>;
}

export interface PartGroupStats {
  typesCount: number;
  designationsCount: number;
  itemsCount: number;
}

export interface PartTypeStatsIndex {
  designationCountByTypeId: Map<string, number>;
  warehouseCountByTypeId: Map<string, number>;
}

export interface PartDesignationStatsIndex<TType extends PartTypeLike = PartTypeLike> {
  typeById: Map<string, TType>;
  warehouseCountByDesignationKey: Map<string, number>;
}

function getNormalizedGroupRef(entity: Record<string, unknown> | null | undefined): string {
  if (!entity) return '';
  return String(
    entity.id_group || entity.id_groupe || entity.code_group || entity.group || ''
  ).trim();
}

export function getPartGroupRecordId(group: PartGroupLike): string {
  return String(group.id_group || group.id_groupe || group.id || group.code || '').trim();
}

export function getCompTemplateRecordId(template: CompTemplateLike): string {
  return String(
    template.id_templates || template.id_template || template.id_comp_template || ''
  ).trim();
}

export function getPartDesignationRecordKey(designation: PartDesignationLike): string {
  return String(
    designation.ref || designation.id_part || designation.id_diag || designation.id || ''
  );
}

/**
 * Single-pass O(F + T + PT + D + Z + M) catalog lookup maps for Entrepôt tables and controllers.
 */
export function buildEntrepotCatalogMaps<
  TFamily extends CompFamilyLike = CompFamilyLike,
  TTemplate extends CompTemplateLike = CompTemplateLike,
  TType extends PartTypeLike = PartTypeLike,
  TDiag extends PartDesignationLike = PartDesignationLike,
  TZone extends ZoneLike = ZoneLike,
  TMachine extends MachineLike = MachineLike,
>(params: {
  families?: readonly TFamily[];
  templates?: readonly TTemplate[];
  types?: readonly TType[];
  diagnostics?: readonly TDiag[];
  zones?: readonly TZone[];
  machines?: readonly TMachine[];
}): EntrepotCatalogMaps<TFamily, TTemplate, TType, TDiag, TZone, TMachine> {
  const familyById = new Map<string, TFamily>();
  for (const f of params.families || []) {
    if (f?.id_family) familyById.set(f.id_family, f);
  }

  const templateById = new Map<string, TTemplate>();
  for (const t of params.templates || []) {
    const id = getCompTemplateRecordId(t);
    if (id) templateById.set(id, t);
    if (t?.id_templates) templateById.set(t.id_templates, t);
    if (t?.id_template) templateById.set(t.id_template, t);
  }

  const typeById = new Map<string, TType>();
  for (const pt of params.types || []) {
    if (pt?.id_type) typeById.set(pt.id_type, pt);
    if (pt?.id !== undefined && pt?.id !== '') {
      const idStr = String(pt.id);
      if (!typeById.has(idStr)) typeById.set(idStr, pt);
    }
  }

  const diagnosticByKey = new Map<string, TDiag>();
  const diagnosticByText = new Map<string, TDiag>();
  for (const d of params.diagnostics || []) {
    if (!d) continue;
    if (d.id_part && !diagnosticByKey.has(d.id_part)) diagnosticByKey.set(d.id_part, d);
    if (d.ref && !diagnosticByKey.has(d.ref)) diagnosticByKey.set(d.ref, d);
    if (d.id_diag && !diagnosticByKey.has(d.id_diag)) diagnosticByKey.set(d.id_diag, d);
    if (d.id !== undefined && d.id !== '') {
      const idStr = String(d.id);
      if (!diagnosticByKey.has(idStr)) diagnosticByKey.set(idStr, d);
    }
    if (d.designation && !diagnosticByText.has(d.designation)) diagnosticByText.set(d.designation, d);
    if (d.libelle && !diagnosticByText.has(d.libelle)) diagnosticByText.set(d.libelle, d);
  }

  const zoneById = new Map<string, TZone>();
  for (const z of params.zones || []) {
    if (z?.id_zone) zoneById.set(z.id_zone, z);
    if (z?.id !== undefined && z?.id !== '') {
      const idStr = String(z.id);
      if (!zoneById.has(idStr)) zoneById.set(idStr, z);
    }
  }

  const machineById = new Map<string, TMachine>();
  for (const m of params.machines || []) {
    if (m?.id_machine_registered) machineById.set(m.id_machine_registered, m);
    if (m?.id_machine && !machineById.has(m.id_machine)) machineById.set(m.id_machine, m);
    if (m?.id !== undefined && m?.id !== '') {
      const idStr = String(m.id);
      if (!machineById.has(idStr)) machineById.set(idStr, m);
    }
  }

  const resolveDiagnostic = (item: WarehouseItemLike): TDiag | undefined => {
    if (!item) return undefined;
    if (item.id_diag) {
      const hit = diagnosticByKey.get(item.id_diag);
      if (hit) return hit;
    }
    if (item.ref) {
      const hit = diagnosticByKey.get(item.ref);
      if (hit) return hit;
    }
    if (item.id_part_designation) {
      const hit = diagnosticByKey.get(item.id_part_designation);
      if (hit) return hit;
    }
    if (item.designation) {
      const hit = diagnosticByText.get(item.designation);
      if (hit) return hit;
    }
    return undefined;
  };

  return {
    familyById,
    templateById,
    typeById,
    diagnosticByKey,
    zoneById,
    machineById,
    resolveDiagnostic,
  };
}

function addIndex(map: Map<string, number[]>, key: string | undefined, idx: number): void {
  if (!key) return;
  const list = map.get(key);
  if (list) {
    if (!list.includes(idx)) list.push(idx);
  } else {
    map.set(key, [idx]);
  }
}

/**
 * Single-pass O(G + F + T + W) stats aggregation for CompGroupView.
 */
export function buildCompGroupStatsMap(
  compGroups: readonly CompGroupLike[] = [],
  compFamilies: readonly CompFamilyLike[] = [],
  compTemplates: readonly CompTemplateLike[] = [],
  warehouseItems: readonly WarehouseItemLike[] = []
): Record<string, CompGroupStats> {
  const safeGroups = Array.isArray(compGroups) ? compGroups : [];
  const statsByIndex: CompGroupStats[] = safeGroups.map(() => ({
    familiesCount: 0,
    templatesCount: 0,
    itemsCount: 0,
  }));

  const groupIdxByRef = new Map<string, number[]>();
  const groupIdxByIdOnly = new Map<string, number[]>();

  safeGroups.forEach((g, idx) => {
    const gId = String(g?.id || g?.id_groupe || '');
    const gCode = String(g?.code || '');
    if (gId) {
      addIndex(groupIdxByRef, gId, idx);
      addIndex(groupIdxByIdOnly, gId, idx);
    }
    if (gCode) {
      addIndex(groupIdxByRef, gCode, idx);
    }
  });

  const groupIdxByFamilyId = new Map<string, number[]>();
  for (const f of compFamilies || []) {
    if (!f) continue;
    const matched = f.id_groupe ? groupIdxByRef.get(f.id_groupe) : undefined;
    if (!matched || matched.length === 0) continue;
    for (const gIdx of matched) {
      statsByIndex[gIdx].familiesCount += 1;
      if (f.id_family) {
        addIndex(groupIdxByFamilyId, f.id_family, gIdx);
      }
    }
  }

  const groupIdxByTemplateId = new Map<string, number[]>();
  const matchedSet = new Set<number>();
  for (const t of compTemplates || []) {
    if (!t) continue;
    matchedSet.clear();
    if (t.id_groupe) {
      for (const gIdx of groupIdxByRef.get(t.id_groupe) || []) matchedSet.add(gIdx);
    }
    if (t.id_family) {
      for (const gIdx of groupIdxByFamilyId.get(t.id_family) || []) matchedSet.add(gIdx);
    }
    if (matchedSet.size === 0) continue;
    const tId = t.id_templates;
    for (const gIdx of matchedSet) {
      statsByIndex[gIdx].templatesCount += 1;
      if (tId) addIndex(groupIdxByTemplateId, tId, gIdx);
    }
  }

  for (const w of warehouseItems || []) {
    if (!w || !isWarehouseComponent(w)) continue;
    matchedSet.clear();
    if (w.id_family) {
      for (const gIdx of groupIdxByFamilyId.get(w.id_family) || []) matchedSet.add(gIdx);
    }
    if (w.id_templates) {
      for (const gIdx of groupIdxByTemplateId.get(w.id_templates) || []) matchedSet.add(gIdx);
    }
    if (w.id_groupe) {
      for (const gIdx of groupIdxByIdOnly.get(w.id_groupe) || []) matchedSet.add(gIdx);
    }
    for (const gIdx of matchedSet) {
      statsByIndex[gIdx].itemsCount += 1;
    }
  }

  const result: Record<string, CompGroupStats> = {};
  safeGroups.forEach((g, idx) => {
    const gId = String(g?.id || g?.id_groupe || '');
    result[gId] = statsByIndex[idx];
  });
  return result;
}

/**
 * Single-pass O(G + F + T + W) lookup and count index for CompFamilyView.
 */
export function buildCompFamilyStatsIndex<TGroup extends CompGroupLike = CompGroupLike>(
  compGroups: readonly TGroup[] = [],
  compTemplates: readonly CompTemplateLike[] = [],
  warehouseItems: readonly WarehouseItemLike[] = []
): CompFamilyStatsIndex<TGroup> {
  const groupByKey = new Map<string, TGroup>();
  for (const g of compGroups || []) {
    if (!g) continue;
    if (g.id !== undefined && g.id !== '') groupByKey.set(String(g.id), g);
    if (g.id_groupe) groupByKey.set(g.id_groupe, g);
    if (g.code) groupByKey.set(g.code, g);
  }

  const templateCountByFamilyId = new Map<string, number>();
  for (const t of compTemplates || []) {
    if (t?.id_family) {
      templateCountByFamilyId.set(
        t.id_family,
        (templateCountByFamilyId.get(t.id_family) || 0) + 1
      );
    }
  }

  const warehouseCountByFamilyId = new Map<string, number>();
  for (const w of warehouseItems || []) {
    if (w && isWarehouseComponent(w) && w.id_family) {
      warehouseCountByFamilyId.set(
        w.id_family,
        (warehouseCountByFamilyId.get(w.id_family) || 0) + 1
      );
    }
  }

  return {
    groupByKey,
    templateCountByFamilyId,
    warehouseCountByFamilyId,
  };
}

/**
 * Single-pass O(G + F + T + W) lookup and count index for CompTemplateView.
 */
export function buildCompTemplateStatsIndex<
  TGroup extends CompGroupLike = CompGroupLike,
  TFamily extends CompFamilyLike = CompFamilyLike,
>(
  compGroups: readonly TGroup[] = [],
  compFamilies: readonly TFamily[] = [],
  warehouseItems: readonly WarehouseItemLike[] = []
): CompTemplateStatsIndex<TGroup, TFamily> {
  const groupByKey = new Map<string, TGroup>();
  for (const g of compGroups || []) {
    if (!g) continue;
    if (g.id !== undefined && g.id !== '') groupByKey.set(String(g.id), g);
    if (g.id_groupe) groupByKey.set(g.id_groupe, g);
    if (g.code) groupByKey.set(g.code, g);
  }

  const familyById = new Map<string, TFamily>();
  for (const f of compFamilies || []) {
    if (f?.id_family) familyById.set(f.id_family, f);
  }

  const warehouseCountByTemplateId = new Map<string, number>();
  for (const w of warehouseItems || []) {
    if (!w || !isWarehouseComponent(w)) continue;
    const tId1 = w.id_templates;
    const tId2 = w.id_template;
    if (tId1) {
      warehouseCountByTemplateId.set(
        tId1,
        (warehouseCountByTemplateId.get(tId1) || 0) + 1
      );
    }
    if (tId2 && tId2 !== tId1) {
      warehouseCountByTemplateId.set(
        tId2,
        (warehouseCountByTemplateId.get(tId2) || 0) + 1
      );
    }
  }

  return {
    groupByKey,
    familyById,
    warehouseCountByTemplateId,
  };
}

/**
 * Single-pass O(G + T + D + W) stats aggregation for PartGroupView.
 * Strictly counts only PART warehouse items via `isWarehousePart`.
 */
export function buildPartGroupStatsMap(
  partGroups: readonly PartGroupLike[] = [],
  partTypes: readonly PartTypeLike[] = [],
  partDesignations: readonly PartDesignationLike[] = [],
  warehouseItems: readonly WarehouseItemLike[] = []
): Record<string, PartGroupStats> {
  const safeGroups = Array.isArray(partGroups) ? partGroups : [];
  const statsByIndex: PartGroupStats[] = safeGroups.map(() => ({
    typesCount: 0,
    designationsCount: 0,
    itemsCount: 0,
  }));

  const groupIdxByRef = new Map<string, number[]>();
  safeGroups.forEach((g, idx) => {
    const gId = getPartGroupRecordId(g);
    const gCode = String(g?.code || '').trim();
    if (gId) addIndex(groupIdxByRef, gId, idx);
    if (gCode) addIndex(groupIdxByRef, gCode, idx);
  });

  const groupIdxByTypeId = new Map<string, number[]>();
  for (const pt of partTypes || []) {
    if (!pt) continue;
    const ptGrp = getNormalizedGroupRef(pt);
    const matched = ptGrp ? groupIdxByRef.get(ptGrp) : undefined;
    if (!matched || matched.length === 0) continue;
    const ptId = String(pt.id_type || pt.id || '');
    for (const gIdx of matched) {
      statsByIndex[gIdx].typesCount += 1;
      if (ptId) addIndex(groupIdxByTypeId, ptId, gIdx);
    }
  }

  const matchedSet = new Set<number>();
  for (const pd of partDesignations || []) {
    if (!pd) continue;
    matchedSet.clear();
    const pdGrp = getNormalizedGroupRef(pd);
    const pdType = String(pd.id_type || pd.type || '');
    if (pdGrp) {
      for (const gIdx of groupIdxByRef.get(pdGrp) || []) matchedSet.add(gIdx);
    }
    if (pdType) {
      for (const gIdx of groupIdxByTypeId.get(pdType) || []) matchedSet.add(gIdx);
    }
    for (const gIdx of matchedSet) {
      statsByIndex[gIdx].designationsCount += 1;
    }
  }

  for (const w of warehouseItems || []) {
    if (!w || !isWarehousePart(w)) continue;
    matchedSet.clear();
    const wGrp = getNormalizedGroupRef(w);
    const wType = String(w.id_type || w.id_part_type || '');
    if (wGrp) {
      for (const gIdx of groupIdxByRef.get(wGrp) || []) matchedSet.add(gIdx);
    }
    if (wType) {
      for (const gIdx of groupIdxByTypeId.get(wType) || []) matchedSet.add(gIdx);
    }
    for (const gIdx of matchedSet) {
      statsByIndex[gIdx].itemsCount += 1;
    }
  }

  const result: Record<string, PartGroupStats> = {};
  safeGroups.forEach((g, idx) => {
    const gId = getPartGroupRecordId(g);
    result[gId] = statsByIndex[idx];
  });
  return result;
}

/**
 * Single-pass O(T + D + W) count index for PartTypeView.
 */
export function buildPartTypeStatsIndex(
  partDesignations: readonly PartDesignationLike[] = [],
  warehouseItems: readonly WarehouseItemLike[] = []
): PartTypeStatsIndex {
  const designationCountByTypeId = new Map<string, number>();
  for (const d of partDesignations || []) {
    if (d?.id_type) {
      designationCountByTypeId.set(
        d.id_type,
        (designationCountByTypeId.get(d.id_type) || 0) + 1
      );
    }
  }

  const warehouseCountByTypeId = new Map<string, number>();
  for (const w of warehouseItems || []) {
    if (w && isWarehousePart(w) && w.id_type) {
      warehouseCountByTypeId.set(
        w.id_type,
        (warehouseCountByTypeId.get(w.id_type) || 0) + 1
      );
    }
  }

  return {
    designationCountByTypeId,
    warehouseCountByTypeId,
  };
}

/**
 * Single-pass O(T + D + W) lookup and deduplicated count index for PartDesignationView.
 * Matches each PART warehouse item at most once per designation across
 * `id_warehouse_item`, `ref`, `id_diag`, `id_part_designation`, and `designation`.
 */
export function buildPartDesignationStatsIndex<TType extends PartTypeLike = PartTypeLike>(
  partTypes: readonly TType[] = [],
  partDesignations: readonly PartDesignationLike[] = [],
  warehouseItems: readonly WarehouseItemLike[] = []
): PartDesignationStatsIndex<TType> {
  const typeById = new Map<string, TType>();
  for (const pt of partTypes || []) {
    if (pt?.id_type) typeById.set(pt.id_type, pt);
    if (pt?.id !== undefined && pt?.id !== '') {
      const idStr = String(pt.id);
      if (!typeById.has(idStr)) typeById.set(idStr, pt);
    }
  }

  const safeDesignations = Array.isArray(partDesignations) ? partDesignations : [];
  const counts = new Int32Array(safeDesignations.length);
  const byKey = new Map<string, number[]>();
  const byText = new Map<string, number[]>();

  safeDesignations.forEach((d, idx) => {
    const key = getPartDesignationRecordKey(d);
    if (key) addIndex(byKey, key, idx);
    if (d?.designation) addIndex(byText, d.designation, idx);
  });

  const matchedSet = new Set<number>();
  for (const w of warehouseItems || []) {
    if (!w || !isWarehousePart(w)) continue;
    matchedSet.clear();
    if (w.id_warehouse_item) {
      for (const idx of byKey.get(w.id_warehouse_item) || []) matchedSet.add(idx);
    }
    if (w.ref) {
      for (const idx of byKey.get(w.ref) || []) matchedSet.add(idx);
    }
    if (w.id_diag) {
      for (const idx of byKey.get(w.id_diag) || []) matchedSet.add(idx);
    }
    if (w.id_part_designation) {
      for (const idx of byKey.get(w.id_part_designation) || []) matchedSet.add(idx);
    }
    if (w.designation) {
      for (const idx of byText.get(w.designation) || []) matchedSet.add(idx);
    }
    for (const idx of matchedSet) {
      counts[idx] += 1;
    }
  }

  const warehouseCountByDesignationKey = new Map<string, number>();
  safeDesignations.forEach((d, idx) => {
    const key = getPartDesignationRecordKey(d);
    if (key) {
      warehouseCountByDesignationKey.set(key, counts[idx]);
    }
  });

  return {
    typeById,
    warehouseCountByDesignationKey,
  };
}
