/**
 * Pure 2D Plant Layout Engine (Batch 1 — Operational Excellence)
 *
 * Computes live shopfloor map nodes for active machines:
 * - Filters out archived machines via canonical `filterActiveMachines`.
 * - Determines live status (`STOPPED | MAINTENANCE | RUNNING`) from open corrective work orders & machine state.
 * - Counts open BTs and overdue preventive tasks per machine.
 * - Generates deterministic zone-framed auto-grid coordinates when a machine has no persisted `(xPct, yPct)`.
 * - Clamps user-dragged coordinates strictly inside `[4, 96] x [8, 92]` so no machine can escape the viewport.
 */

import { filterActiveMachines } from '../../utils/activeMachines';
import type { IPlantLayout2DConfig } from '../../types/operationalExcellence';

export type PlantNodeLiveStatus = 'RUNNING' | 'MAINTENANCE' | 'STOPPED';

export interface PlantZoneFrame {
  zoneKey: string;
  zoneLabel: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  machineCount: number;
  stoppedCount: number;
  maintenanceCount: number;
}

export interface PlantLayout2DNode {
  machineCode: string;
  machineName: string;
  zoneKey: string;
  zoneLabel: string;
  assetLevel: 'MACHINE' | 'LINE';
  xPct: number;
  yPct: number;
  isCustomPositioned: boolean;
  liveStatus: PlantNodeLiveStatus;
  openCorrectiveCount: number;
  criticalOpenCount: number;
  overduePreventiveCount: number;
  machineRaw: Record<string, any>;
}

export interface PlantLayout2DSnapshot {
  nodes: PlantLayout2DNode[];
  zoneFrames: PlantZoneFrame[];
  summary: {
    totalActive: number;
    runningCount: number;
    maintenanceCount: number;
    stoppedCount: number;
  };
}

export function clampCoordinatePct(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return (min + max) / 2;
  return Math.round(Math.min(max, Math.max(min, value)) * 10) / 10;
}

export function clampPlantPosition(xPct: number, yPct: number): { xPct: number; yPct: number } {
  return {
    xPct: clampCoordinatePct(xPct, 4, 96),
    yPct: clampCoordinatePct(yPct, 8, 92),
  };
}

function normalizeCode(raw: unknown): string {
  return String(raw ?? '').trim().toUpperCase();
}

function isOpenCorrective(bt: Record<string, any>): boolean {
  const statut = String(bt?.statut ?? '').trim().toUpperCase();
  const closedFlag = String(bt?.action_fermee ?? '').trim().toUpperCase();
  if (statut === 'CLOTURE' || statut === 'CLÔTURÉ' || statut === 'ANNULE' || closedFlag === 'OUI') {
    return false;
  }
  return true;
}

function isStoppageCorrective(bt: Record<string, any>): boolean {
  const priority = String(bt?.priorite ?? bt?.urgence ?? '').trim().toUpperCase();
  const arret = String(bt?.arret_machine ?? bt?.machine_arret ?? '').trim().toUpperCase();
  return (
    arret === 'OUI' ||
    arret === 'TRUE' ||
    bt?.arret_machine === true ||
    priority === 'CRITIQUE' ||
    priority === 'URGENTE' ||
    priority === 'P1'
  );
}

function isOverduePreventiveTask(task: Record<string, any>, todayYmd: string): boolean {
  const statut = String(task?.statut ?? task?.status ?? '').trim().toUpperCase();
  if (statut === 'TERMINE' || statut === 'TERMINÉ' || statut === 'FAIT' || statut === 'ARCHIVE') {
    return false;
  }
  const nextDate = String(
    task?.prochaine_echeance ?? task?.date_prochaine ?? task?.nextDueDate ?? task?.echeance ?? ''
  ).trim();
  if (!nextDate || nextDate.length < 10) return false;
  const isoPrefix = nextDate.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(isoPrefix) && isoPrefix < todayYmd;
}

export interface BuildPlantLayout2DInput {
  machines: ReadonlyArray<Record<string, any>>;
  zones: ReadonlyArray<Record<string, any>>;
  correctiveInterventions: ReadonlyArray<Record<string, any>>;
  preventiveTasks: ReadonlyArray<Record<string, any>>;
  layoutConfig?: IPlantLayout2DConfig | null;
  referenceDate?: Date;
}

export function buildPlantLayout2DNodes({
  machines = [],
  zones = [],
  correctiveInterventions = [],
  preventiveTasks = [],
  layoutConfig,
  referenceDate = new Date(),
}: BuildPlantLayout2DInput): PlantLayout2DSnapshot {
  const activeMachines = filterActiveMachines(machines as any[]) as Record<string, any>[];
  const todayYmd = referenceDate.toISOString().slice(0, 10);

  // Build zone lookup map
  const zoneLabelByKey = new Map<string, string>();
  const zoneAliasToKey = new Map<string, string>();
  for (const z of zones || []) {
    if (!z || typeof z !== 'object') continue;
    const canonical = normalizeCode(z.id_zone || z.code_zone || z.code || z.id);
    if (!canonical) continue;
    const label = String(z.libelle || z.nom || z.name || canonical).trim();
    zoneLabelByKey.set(canonical, label);
    [z.id_zone, z.code_zone, z.code, z.id, z.libelle, z.nom].forEach((alias) => {
      const a = normalizeCode(alias);
      if (a) zoneAliasToKey.set(a, canonical);
    });
  }

  // Index open corrective work orders by machine code
  const openBtByMachine = new Map<string, { openCount: number; criticalCount: number }>();
  for (const bt of correctiveInterventions || []) {
    if (!bt || typeof bt !== 'object' || !isOpenCorrective(bt)) continue;
    const code = normalizeCode(bt.code_machine || bt.machine || bt.id_machine);
    if (!code) continue;
    const prev = openBtByMachine.get(code) || { openCount: 0, criticalCount: 0 };
    prev.openCount += 1;
    if (isStoppageCorrective(bt)) prev.criticalCount += 1;
    openBtByMachine.set(code, prev);
  }

  // Index overdue PM tasks by machine code
  const overduePmByMachine = new Map<string, number>();
  for (const task of preventiveTasks || []) {
    if (!task || typeof task !== 'object' || !isOverduePreventiveTask(task, todayYmd)) continue;
    const code = normalizeCode(task.machine || task.code_machine || task.id_machine);
    if (!code) continue;
    overduePmByMachine.set(code, (overduePmByMachine.get(code) || 0) + 1);
  }

  // Group machines by resolved zone key for deterministic zone framing
  const machinesByZone = new Map<string, Record<string, any>[]>();
  for (const m of activeMachines) {
    const rawZone = normalizeCode(m.id_zone_default || m.zone || m.id_zone);
    const resolvedKey = (rawZone && zoneAliasToKey.get(rawZone)) || rawZone || '__UNASSIGNED__';
    if (!zoneLabelByKey.has(resolvedKey)) {
      zoneLabelByKey.set(
        resolvedKey,
        resolvedKey === '__UNASSIGNED__' ? 'Zone Non Affectée' : String(m.id_zone_default || m.zone || resolvedKey)
      );
    }
    const list = machinesByZone.get(resolvedKey) || [];
    list.push(m);
    machinesByZone.set(resolvedKey, list);
  }

  const orderedZoneKeys = Array.from(machinesByZone.keys()).sort((a, b) => {
    if (a === '__UNASSIGNED__') return 1;
    if (b === '__UNASSIGNED__') return -1;
    return (zoneLabelByKey.get(a) || a).localeCompare(zoneLabelByKey.get(b) || b, 'fr', { numeric: true });
  });

  // Compute grid of zone frames inside [2..98] x [3..97]
  const zoneCount = Math.max(1, orderedZoneKeys.length);
  const cols = zoneCount <= 1 ? 1 : zoneCount <= 4 ? 2 : 3;
  const rows = Math.ceil(zoneCount / cols);
  const padX = 2.5;
  const padY = 3.5;
  const gapX = 2.5;
  const gapY = 3.5;
  const frameW = (100 - padX * 2 - gapX * (cols - 1)) / cols;
  const frameH = (100 - padY * 2 - gapY * (rows - 1)) / rows;

  const savedPositions = layoutConfig?.positions || {};
  const zoneFrames: PlantZoneFrame[] = [];
  const nodes: PlantLayout2DNode[] = [];

  let runningCount = 0;
  let maintenanceCount = 0;
  let stoppedCount = 0;

  orderedZoneKeys.forEach((zoneKey, zIdx) => {
    const col = zIdx % cols;
    const row = Math.floor(zIdx / cols);
    const fx = padX + col * (frameW + gapX);
    const fy = padY + row * (frameH + gapY);
    const groupMachines = machinesByZone.get(zoneKey) || [];

    let zStopped = 0;
    let zMaint = 0;

    // Inner grid inside the zone frame
    const mCount = groupMachines.length;
    const mCols = Math.max(1, Math.ceil(Math.sqrt(mCount * (frameW / Math.max(1, frameH)))));
    const mRows = Math.max(1, Math.ceil(mCount / mCols));

    groupMachines.forEach((m, mIdx) => {
      const machineCode = String(m.id_machine_registered || m.code || m.id || '').trim();
      const codeNorm = normalizeCode(machineCode);
      const machineName = String(m.nom || m.designation || m.name || machineCode).trim();
      const btStats = openBtByMachine.get(codeNorm) || { openCount: 0, criticalCount: 0 };
      const overduePm = overduePmByMachine.get(codeNorm) || 0;

      const explicitState = String(m.etat || m.status || m.statut || '').trim().toUpperCase();
      let liveStatus: PlantNodeLiveStatus = 'RUNNING';
      if (
        explicitState === 'EN_PANNE' ||
        explicitState === 'ARRET' ||
        explicitState === 'STOPPED' ||
        explicitState === 'HORS_SERVICE' ||
        btStats.criticalCount > 0
      ) {
        liveStatus = 'STOPPED';
        stoppedCount += 1;
        zStopped += 1;
      } else if (
        explicitState === 'MAINTENANCE' ||
        explicitState === 'EN_MAINTENANCE' ||
        btStats.openCount > 0
      ) {
        liveStatus = 'MAINTENANCE';
        maintenanceCount += 1;
        zMaint += 1;
      } else {
        runningCount += 1;
      }

      const saved = savedPositions[machineCode] || savedPositions[codeNorm];
      let xPct: number;
      let yPct: number;
      let isCustomPositioned = false;

      if (saved && Number.isFinite(saved.xPct) && Number.isFinite(saved.yPct)) {
        const clamped = clampPlantPosition(saved.xPct, saved.yPct);
        xPct = clamped.xPct;
        yPct = clamped.yPct;
        isCustomPositioned = true;
      } else {
        const mc = mIdx % mCols;
        const mr = Math.floor(mIdx / mCols);
        const headerOffset = Math.min(10, frameH * 0.24);
        const usableH = Math.max(8, frameH - headerOffset - 3);
        const autoX = fx + ((mc + 0.5) / mCols) * frameW;
        const autoY = fy + headerOffset + ((mr + 0.5) / mRows) * usableH;
        const clamped = clampPlantPosition(autoX, autoY);
        xPct = clamped.xPct;
        yPct = clamped.yPct;
      }

      nodes.push({
        machineCode,
        machineName,
        zoneKey,
        zoneLabel: zoneLabelByKey.get(zoneKey) || zoneKey,
        assetLevel: String(m.asset_level || '').toUpperCase() === 'LINE' ? 'LINE' : 'MACHINE',
        xPct,
        yPct,
        isCustomPositioned,
        liveStatus,
        openCorrectiveCount: btStats.openCount,
        criticalOpenCount: btStats.criticalCount,
        overduePreventiveCount: overduePm,
        machineRaw: m,
      });
    });

    zoneFrames.push({
      zoneKey,
      zoneLabel: zoneLabelByKey.get(zoneKey) || zoneKey,
      xPct: Math.round(fx * 10) / 10,
      yPct: Math.round(fy * 10) / 10,
      wPct: Math.round(frameW * 10) / 10,
      hPct: Math.round(frameH * 10) / 10,
      machineCount: groupMachines.length,
      stoppedCount: zStopped,
      maintenanceCount: zMaint,
    });
  });

  return {
    nodes,
    zoneFrames,
    summary: {
      totalActive: nodes.length,
      runningCount,
      maintenanceCount,
      stoppedCount,
    },
  };
}
