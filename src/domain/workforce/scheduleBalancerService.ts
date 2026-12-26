/**
 * @module scheduleBalancerService
 * @description
 * Pure domain service for Wave 2 Pillar 2B — Technician Capacity & Preventive/Corrective Scheduling Balancer.
 *
 * Extends `workforceCapacityService.ts` and `dualAttributionService.ts` to:
 * 1. Aggregate active Corrective BTs + due/planned Preventive tasks per active technician (excluding archived staff).
 * 2. Compute Shift (8h = 480 min) or Week (40h = 2400 min) utilization and detect overload (>100%).
 * 3. Detect HSE habilitation conflicts against both technician profile tags and regulatory registry expiries.
 * 4. Generate deterministic, ranked 1-click rebalance proposals moving overloaded, unassigned, or
 *    HSE-conflicting work items to compliant technicians with available capacity.
 */

import type { ITechnician } from '../../types/domain';
import type { ITechnicianHabilitation } from '../../types/complianceGovernance';
import type { CorrectiveInterventionItem, PreventiveTaskItem } from '../../types/store';
import {
  evaluateHseComplianceForExecutor,
  type HseComplianceEvaluation,
} from '../../core/governance/dualAttributionService';
import { isArchivedPersonnel } from '../../application/services/ZoneOperationalAnalyticsService';
import { randomBytesHex } from '../../core/security/nativeCrypto';

export type WorkforceScheduleMode = 'SHIFT' | 'WEEK';
export type WorkforceLoadStatus = 'AVAILABLE' | 'HIGH_LOAD' | 'OVERLOADED';

export interface ScheduledWorkItem {
  id: string;
  kind: 'CORRECTIVE' | 'PREVENTIVE';
  code: string;
  title: string;
  machineCode: string;
  zone: string;
  priority: string;
  estimatedMinutes: number;
  assignedTechnicianId: string;
  assignedTechnicianName: string;
  weekLabel?: string;
  dueDate?: string;
  hseCompliant: boolean;
  hseRequiredCodes: string[];
  hseWarningFr: string | null;
  rawSource: CorrectiveInterventionItem | PreventiveTaskItem;
}

export interface TechnicianScheduleCard {
  technicianId: string;
  technicianName: string;
  specialite: string;
  zone: string;
  shift: string;
  capacityMinutes: number;
  correctiveMinutes: number;
  preventiveMinutes: number;
  totalMinutes: number;
  remainingMinutes: number;
  utilizationPct: number;
  loadStatus: WorkforceLoadStatus;
  hseConflictsCount: number;
  items: ScheduledWorkItem[];
  technician: ITechnician;
}

export interface ScheduleRebalanceProposal {
  id: string;
  reasonType: 'HSE_CONFLICT' | 'OVERLOAD' | 'UNASSIGNED';
  reasonLabelFr: string;
  item: ScheduledWorkItem;
  fromTechnicianId: string | null;
  fromTechnicianName: string;
  toTechnicianId: string;
  toTechnicianName: string;
  fromProjectedUtilizationPct: number | null;
  toProjectedUtilizationPct: number;
  score: number;
}

export interface WorkforceScheduleMatrix {
  mode: WorkforceScheduleMode;
  targetWeek: string;
  referenceDate: string;
  cards: TechnicianScheduleCard[];
  unassignedItems: ScheduledWorkItem[];
  summary: {
    activeTechniciansCount: number;
    overloadedCount: number;
    highLoadCount: number;
    availableCount: number;
    hseConflictsCount: number;
    totalAssignedMinutes: number;
    totalCapacityMinutes: number;
    averageUtilizationPct: number;
    unassignedCount: number;
  };
}

const DEFAULT_DAILY_CAPACITY_MINUTES = 480;

function normalizeToken(value: unknown): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function getTechDisplayName(tech: ITechnician): string {
  const rec = tech as Record<string, unknown>;
  const nom = String(rec.nom || rec.name || '').trim();
  const prenom = String(rec.prenom || '').trim();
  if (nom && prenom && !nom.toLowerCase().includes(prenom.toLowerCase())) {
    return `${nom} ${prenom}`.trim();
  }
  return nom || String(rec.id_technician || rec.id || 'Technicien').trim();
}

function parseMinutes(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.max(15, Math.round(raw));
  }
  const str = String(raw || '').trim().toLowerCase();
  if (!str) return fallback;
  const match = str.match(/(\d+(?:[.,]\d+)?)/);
  if (!match) return fallback;
  const val = parseFloat(match[1].replace(',', '.'));
  if (!Number.isFinite(val) || val <= 0) return fallback;
  if (str.includes('h') && !str.includes('min')) {
    return Math.max(15, Math.round(val * 60));
  }
  return Math.max(15, Math.round(val));
}

function isPreventiveTaskMatchingWeek(
  task: PreventiveTaskItem,
  targetWeek: string,
  mode: WorkforceScheduleMode
): boolean {
  const etat = String((task as Record<string, unknown>).etat || task.statut || '')
    .trim()
    .toLowerCase();
  if (etat === 'fait' || etat === 'en attente validation' || etat === 'cloture') return false;
  if (task.is_active === false) return false;

  const cleanTarget = String(targetWeek || 'ALL').trim().toUpperCase();
  if (!cleanTarget || cleanTarget === 'ALL') return true;

  // Always include overdue tasks so planners never miss late PM work
  if (etat.includes('retard')) return true;

  // Check explicit weekly grid marker (e.g. task['S12'] = 'C') or semaine_cible
  const rec = task as Record<string, unknown>;
  const cellVal = rec[cleanTarget];
  if (cellVal !== undefined && cellVal !== null && String(cellVal).trim() !== '' && String(cellVal).trim() !== '-') {
    return true;
  }
  const semaineField = String(rec.semaine || rec.semaine_cible || '').trim().toUpperCase();
  if (semaineField && semaineField === cleanTarget) return true;

  // Fallback for tasks without explicit S1..S52 markers: include in SHIFT/WEEK when scheduled
  const hasAnyWeekMarker = Object.keys(rec).some(
    (k) => /^S\d{1,2}$/i.test(k) && String(rec[k] || '').trim() !== ''
  );
  if (!hasAnyWeekMarker) {
    return mode === 'WEEK' || etat === 'a faire' || etat === 'à faire' || etat === '';
  }

  return false;
}

function isActiveCorrectiveBt(bt: CorrectiveInterventionItem): boolean {
  const statut = String(bt?.statut || bt?.status || '').trim().toUpperCase();
  if (!statut || statut === 'CLOTURE' || statut === 'DEMANDE' || statut === 'DEMANDE_CREEE') {
    return false;
  }
  if (String(bt?.action_fermee || '').trim().toUpperCase() === 'OUI') return false;
  if (bt?.validation_status === 'PENDING_VALIDATION' || bt?.validation_status === 'APPROVED') {
    return false;
  }
  return true;
}

function resolveTechnicianForIdentity<
  T extends {
    tech: ITechnician;
    id: string;
    name: string;
    normId: string;
    normName: string;
    normNomOnly: string;
  },
>(identityName: string, identityId: string, activeTechs: T[]): T | null {
  const nId = normalizeToken(identityId);
  const nName = normalizeToken(identityName);
  if (!nId && !nName) return null;

  for (const entry of activeTechs) {
    if (nId && entry.normId && entry.normId === nId) return entry;
    if (nName && entry.normName && entry.normName === nName) return entry;
    if (nName && entry.normNomOnly && entry.normNomOnly === nName) return entry;
    if (nName && entry.normId && entry.normId === nName) return entry;
    if (nId && entry.normName && entry.normName === nId) return entry;
  }
  return null;
}

function evaluateItemHse(
  item: ScheduledWorkItem,
  tech: ITechnician | null,
  registryHabilitations: ITechnicianHabilitation[],
  referenceDate: string
): HseComplianceEvaluation {
  if (item.kind === 'CORRECTIVE') {
    const bt = item.rawSource as CorrectiveInterventionItem;
    return evaluateHseComplianceForExecutor({
      technician: tech,
      technicianId: tech ? String(tech.id_technician || (tech as any).id || '') : undefined,
      technicianName: tech ? getTechDisplayName(tech) : undefined,
      registryHabilitations,
      interventionOrTask: {
        type_panne: bt.type_panne,
        anomalie: bt.anomalie || bt.panne,
        travail_a_faire: bt.travail_a_faire,
        requires_loto: Boolean(bt.requires_loto),
      },
      refDateYmd: referenceDate,
    });
  }

  const task = item.rawSource as PreventiveTaskItem;
  return evaluateHseComplianceForExecutor({
    technician: tech,
    technicianId: tech ? String(tech.id_technician || (tech as any).id || '') : undefined,
    technicianName: tech ? getTechDisplayName(tech) : undefined,
    registryHabilitations,
    interventionOrTask: {
      consigne: String((task as any).consigne || ''),
      description: String((task as any).type_intervention || task.description || task.composant || ''),
      requires_loto: Boolean((task as any).requires_loto || task.machine_condition === 'SHUTDOWN'),
      required_habilitations: (task as any).required_habilitations,
    },
    refDateYmd: referenceDate,
  });
}

/**
 * Computes the complete per-technician Shift or Weekly capacity matrix combining
 * active corrective BTs and due/planned preventive tasks with HSE compliance evaluation.
 */
export function computeWorkforceScheduleMatrix(params: {
  technicians: ITechnician[];
  correctiveInterventions: CorrectiveInterventionItem[];
  preventiveTasks: PreventiveTaskItem[];
  registryHabilitations?: ITechnicianHabilitation[];
  mode?: WorkforceScheduleMode;
  targetWeek?: string;
  referenceDate?: string;
}): WorkforceScheduleMatrix {
  const mode: WorkforceScheduleMode = params.mode === 'SHIFT' ? 'SHIFT' : 'WEEK';
  const targetWeek = String(params.targetWeek || 'ALL').trim().toUpperCase() || 'ALL';
  const referenceDate = String(params.referenceDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const registryHabs = Array.isArray(params.registryHabilitations) ? params.registryHabilitations : [];

  const activeTechEntries = (params.technicians || [])
    .filter((t) => t && !isArchivedPersonnel(t as any))
    .map((tech) => {
      const rec = tech as Record<string, unknown>;
      const id = String(rec.id_technician || rec.id || '').trim() || getTechDisplayName(tech);
      const name = getTechDisplayName(tech);
      const nomOnly = String(rec.nom || rec.name || name).trim();
      const dailyCap = Math.max(
        60,
        Number(rec.capacite_journaliere_min ?? rec.shift_capacity_min ?? DEFAULT_DAILY_CAPACITY_MINUTES) ||
          DEFAULT_DAILY_CAPACITY_MINUTES
      );
      const capacityMinutes = mode === 'WEEK' ? dailyCap * 5 : dailyCap;

      return {
        tech,
        id,
        name,
        normId: normalizeToken(id),
        normName: normalizeToken(name),
        normNomOnly: normalizeToken(nomOnly),
        specialite: String(rec.specialite || rec.role || 'Maintenance').trim(),
        zone: String(rec.id_zone || rec.zone || 'Toutes zones').trim(),
        shift: String(rec.shift_poste || rec.poste || 'JOUR').trim().toUpperCase(),
        capacityMinutes,
        items: [] as ScheduledWorkItem[],
      };
    });

  const unassignedItems: ScheduledWorkItem[] = [];

  // 1. Collect active corrective BTs
  for (const bt of params.correctiveInterventions || []) {
    if (!isActiveCorrectiveBt(bt)) continue;
    const rawExecName = String(bt.executed_by_name || bt.intervenant || '').trim();
    const rawExecId = String(bt.executed_by_id || bt.technicien_matricule || '').trim();
    const matched = resolveTechnicianForIdentity(rawExecName, rawExecId, activeTechEntries);

    const priority = String(bt.priorite || 'NORMALE').trim().toUpperCase();
    const estimatedMinutes = parseMinutes(
      (bt as any).duree_prevue_mins ?? bt.temps_intervention_mins,
      priority === 'URGENTE' || priority === 'HAUTE' ? 120 : 90
    );

    const baseItem: ScheduledWorkItem = {
      id: String(bt.id || bt.num_bt || `BT-${randomBytesHex(4)}`),
      kind: 'CORRECTIVE',
      code: String(bt.num_bt || bt.id || 'BT'),
      title: String(bt.anomalie || bt.panne || bt.travail_a_faire || 'Intervention corrective').trim(),
      machineCode: String(bt.code_machine || bt.id_machine || bt.machine || 'GLOBAL').trim(),
      zone: String(bt.id_zone || bt.zone || '').trim(),
      priority,
      estimatedMinutes,
      assignedTechnicianId: matched ? matched.id : '',
      assignedTechnicianName: matched ? matched.name : rawExecName || 'Non assigné',
      dueDate: String(bt.date_debut || bt.date || '').slice(0, 10) || undefined,
      hseCompliant: true,
      hseRequiredCodes: [],
      hseWarningFr: null,
      rawSource: bt,
    };

    const hse = evaluateItemHse(baseItem, matched?.tech || null, registryHabs, referenceDate);
    baseItem.hseRequiredCodes = hse.requiredCodes;
    if (matched) {
      baseItem.hseCompliant = hse.compliant;
      baseItem.hseWarningFr = hse.warningFr;
      matched.items.push(baseItem);
    } else {
      unassignedItems.push(baseItem);
    }
  }

  // 2. Collect due/planned preventive tasks
  for (const task of params.preventiveTasks || []) {
    if (!isPreventiveTaskMatchingWeek(task, targetWeek, mode)) continue;
    const rawResp = String(task.responsable || (task as any).technicien || '').trim();
    const rawRespId = String((task as any).id_technicien || '').trim();
    const matched =
      rawResp.toLowerCase() === 'non assigné' || rawResp.toLowerCase() === 'non assigne'
        ? null
        : resolveTechnicianForIdentity(rawResp, rawRespId, activeTechEntries);

    const estimatedMinutes = parseMinutes(
      (task as any).duree_estimee_min ?? (task as any).duree_estimee,
      45
    );

    const baseItem: ScheduledWorkItem = {
      id: String(task.id),
      kind: 'PREVENTIVE',
      code: String(task.code || task.code_tache || `PM-${task.id}`),
      title: String(
        task.composant || (task as any).type_intervention || task.titre || task.description || 'Tâche préventive'
      ).trim(),
      machineCode: String(task.id_machine || task.machine_id || 'GLOBAL').trim(),
      zone: String(task.id_zone || task.zone || '').trim(),
      priority: String(task.priorite || ((task as any).etat === 'En retard' ? 'HAUTE' : 'NORMALE'))
        .trim()
        .toUpperCase(),
      estimatedMinutes,
      assignedTechnicianId: matched ? matched.id : '',
      assignedTechnicianName: matched ? matched.name : 'Non assigné',
      weekLabel: targetWeek !== 'ALL' ? targetWeek : undefined,
      dueDate: String(task.prochaine_echeance || task.date_echeance || '').slice(0, 10) || undefined,
      hseCompliant: true,
      hseRequiredCodes: [],
      hseWarningFr: null,
      rawSource: task,
    };

    const hse = evaluateItemHse(baseItem, matched?.tech || null, registryHabs, referenceDate);
    baseItem.hseRequiredCodes = hse.requiredCodes;
    if (matched) {
      baseItem.hseCompliant = hse.compliant;
      baseItem.hseWarningFr = hse.warningFr;
      matched.items.push(baseItem);
    } else {
      unassignedItems.push(baseItem);
    }
  }

  // 3. Build TechnicianScheduleCard[]
  const cards: TechnicianScheduleCard[] = activeTechEntries.map((entry) => {
    let correctiveMinutes = 0;
    let preventiveMinutes = 0;
    let hseConflictsCount = 0;

    for (const item of entry.items) {
      if (item.kind === 'CORRECTIVE') correctiveMinutes += item.estimatedMinutes;
      else preventiveMinutes += item.estimatedMinutes;
      if (!item.hseCompliant) hseConflictsCount += 1;
    }

    const totalMinutes = correctiveMinutes + preventiveMinutes;
    const remainingMinutes = Math.max(0, entry.capacityMinutes - totalMinutes);
    const utilizationPct = Math.round((totalMinutes / entry.capacityMinutes) * 100);

    let loadStatus: WorkforceLoadStatus = 'AVAILABLE';
    if (utilizationPct > 100) loadStatus = 'OVERLOADED';
    else if (utilizationPct >= 75) loadStatus = 'HIGH_LOAD';

    return {
      technicianId: entry.id,
      technicianName: entry.name,
      specialite: entry.specialite,
      zone: entry.zone,
      shift: entry.shift,
      capacityMinutes: entry.capacityMinutes,
      correctiveMinutes,
      preventiveMinutes,
      totalMinutes,
      remainingMinutes,
      utilizationPct,
      loadStatus,
      hseConflictsCount,
      items: entry.items,
      technician: entry.tech,
    };
  });

  // Sort cards: overloaded & HSE-conflicting first, then descending utilization
  cards.sort((a, b) => {
    if (b.hseConflictsCount !== a.hseConflictsCount) return b.hseConflictsCount - a.hseConflictsCount;
    return b.utilizationPct - a.utilizationPct;
  });

  const totalAssignedMinutes = cards.reduce((acc, c) => acc + c.totalMinutes, 0);
  const totalCapacityMinutes = cards.reduce((acc, c) => acc + c.capacityMinutes, 0);

  return {
    mode,
    targetWeek,
    referenceDate,
    cards,
    unassignedItems,
    summary: {
      activeTechniciansCount: cards.length,
      overloadedCount: cards.filter((c) => c.loadStatus === 'OVERLOADED').length,
      highLoadCount: cards.filter((c) => c.loadStatus === 'HIGH_LOAD').length,
      availableCount: cards.filter((c) => c.loadStatus === 'AVAILABLE').length,
      hseConflictsCount: cards.reduce((acc, c) => acc + c.hseConflictsCount, 0),
      totalAssignedMinutes,
      totalCapacityMinutes,
      averageUtilizationPct:
        totalCapacityMinutes > 0 ? Math.round((totalAssignedMinutes / totalCapacityMinutes) * 100) : 0,
      unassignedCount: unassignedItems.length,
    },
  };
}

/**
 * Generates deterministic, ranked 1-click rebalance proposals for:
 * 1. HSE habilitation conflicts (highest priority — safety first)
 * 2. Overloaded technicians (`utilizationPct > 100%`)
 * 3. Unassigned work items
 */
export function generateRebalanceProposals(
  matrix: WorkforceScheduleMatrix,
  registryHabilitations: ITechnicianHabilitation[] = []
): ScheduleRebalanceProposal[] {
  if (!matrix.cards || matrix.cards.length === 0) return [];

  // Track simulated minute allocations so multiple proposals don't overload a single target technician
  const simulatedMinutes = new Map<string, number>();
  for (const card of matrix.cards) {
    simulatedMinutes.set(card.technicianId, card.totalMinutes);
  }

  const proposals: ScheduleRebalanceProposal[] = [];

  const findBestTarget = (
    item: ScheduledWorkItem,
    excludeTechId: string | null
  ): { card: TechnicianScheduleCard; projectedPct: number; score: number } | null => {
    let best: { card: TechnicianScheduleCard; projectedPct: number; score: number } | null = null;

    for (const candidate of matrix.cards) {
      if (excludeTechId && candidate.technicianId === excludeTechId) continue;

      const hse = evaluateItemHse(item, candidate.technician, registryHabilitations, matrix.referenceDate);
      if (!hse.compliant) continue;

      const currentMins = simulatedMinutes.get(candidate.technicianId) ?? candidate.totalMinutes;
      const projectedMins = currentMins + item.estimatedMinutes;
      const projectedPct = Math.round((projectedMins / candidate.capacityMinutes) * 100);
      if (projectedPct > 100) continue;

      const itemZone = normalizeToken(item.zone);
      const candZone = normalizeToken(candidate.zone);
      const zoneMatch =
        !itemZone || candZone === 'toutes zones' || candZone === itemZone;

      const score = 100 - projectedPct + (zoneMatch ? 15 : 0);
      if (!best || score > best.score) {
        best = { card: candidate, projectedPct, score };
      }
    }

    return best;
  };

  // Pass 1: Resolve HSE conflicts first
  for (const card of matrix.cards) {
    for (const item of card.items) {
      if (item.hseCompliant) continue;
      const best = findBestTarget(item, card.technicianId);
      if (!best) continue;

      const fromNextMins = Math.max(
        0,
        (simulatedMinutes.get(card.technicianId) ?? card.totalMinutes) - item.estimatedMinutes
      );
      simulatedMinutes.set(card.technicianId, fromNextMins);
      simulatedMinutes.set(
        best.card.technicianId,
        (simulatedMinutes.get(best.card.technicianId) ?? best.card.totalMinutes) + item.estimatedMinutes
      );

      proposals.push({
        id: `PROP-HSE-${item.kind}-${item.id}`,
        reasonType: 'HSE_CONFLICT',
        reasonLabelFr: `Conflit HSE (${item.hseRequiredCodes.join(', ')}) — Réaffectation sécurisée`,
        item,
        fromTechnicianId: card.technicianId,
        fromTechnicianName: card.technicianName,
        toTechnicianId: best.card.technicianId,
        toTechnicianName: best.card.technicianName,
        fromProjectedUtilizationPct: Math.round((fromNextMins / card.capacityMinutes) * 100),
        toProjectedUtilizationPct: best.projectedPct,
        score: best.score + 50,
      });
    }
  }

  // Pass 2: Rebalance overloaded technicians (prefer moving preventive tasks first, then shorter BTs)
  for (const card of matrix.cards) {
    let currentFromMins = simulatedMinutes.get(card.technicianId) ?? card.totalMinutes;
    if (currentFromMins <= card.capacityMinutes) continue;

    const movableItems = [...card.items]
      .filter((it) => !proposals.some((p) => p.item.id === it.id && p.item.kind === it.kind))
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'PREVENTIVE' ? -1 : 1;
        return b.estimatedMinutes - a.estimatedMinutes;
      });

    for (const item of movableItems) {
      if (currentFromMins <= card.capacityMinutes) break;
      const best = findBestTarget(item, card.technicianId);
      if (!best) continue;

      currentFromMins = Math.max(0, currentFromMins - item.estimatedMinutes);
      simulatedMinutes.set(card.technicianId, currentFromMins);
      simulatedMinutes.set(
        best.card.technicianId,
        (simulatedMinutes.get(best.card.technicianId) ?? best.card.totalMinutes) + item.estimatedMinutes
      );

      proposals.push({
        id: `PROP-LOAD-${item.kind}-${item.id}`,
        reasonType: 'OVERLOAD',
        reasonLabelFr: `Surcharge ${card.technicianName} (${card.utilizationPct}% → ${Math.round(
          (currentFromMins / card.capacityMinutes) * 100
        )}%)`,
        item,
        fromTechnicianId: card.technicianId,
        fromTechnicianName: card.technicianName,
        toTechnicianId: best.card.technicianId,
        toTechnicianName: best.card.technicianName,
        fromProjectedUtilizationPct: Math.round((currentFromMins / card.capacityMinutes) * 100),
        toProjectedUtilizationPct: best.projectedPct,
        score: best.score + 20,
      });
    }
  }

  // Pass 3: Assign unassigned items
  for (const item of matrix.unassignedItems) {
    const best = findBestTarget(item, null);
    if (!best) continue;

    simulatedMinutes.set(
      best.card.technicianId,
      (simulatedMinutes.get(best.card.technicianId) ?? best.card.totalMinutes) + item.estimatedMinutes
    );

    proposals.push({
      id: `PROP-UNASS-${item.kind}-${item.id}`,
      reasonType: 'UNASSIGNED',
      reasonLabelFr: 'Tâche non affectée — Attribution optimale',
      item,
      fromTechnicianId: null,
      fromTechnicianName: 'Non assigné',
      toTechnicianId: best.card.technicianId,
      toTechnicianName: best.card.technicianName,
      fromProjectedUtilizationPct: null,
      toProjectedUtilizationPct: best.projectedPct,
      score: best.score,
    });
  }

  proposals.sort((a, b) => b.score - a.score);
  return proposals;
}
