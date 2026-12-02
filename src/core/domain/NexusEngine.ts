import { isUnapprovedFieldClaim } from '../../application/services/MonthlyReportCalculationService';
import {
  buildUnifiedMachineNexusElements,
  matchesExactOrBoundaryToken,
  type BlueprintLedgerElement,
  type BlueprintPdrItem,
  type BlueprintTheoreticalElement,
} from './Blueprint';
import type { IBlueprint, IMachine, IMouvement, IWarehouseItem } from '../../types/domain';
import type { IMeterReading } from '../../types/meter';
import type {
  CorrectiveInterventionItem,
  MachineElement,
  PreventiveTaskItem,
} from '../../types/store';
import {
  ISO14224_SUBSYSTEMS,
  normalizeIso14224Subsystem,
  type Iso14224SubsystemCode,
} from '../../domain/corrective/iso14224FailureCatalog';

export interface NexusWearComputation {
  hours: number;
  isEstimated: boolean;
  source: 'METER' | 'CALENDAR' | 'MANUAL';
  dailyRateUsed?: number;
  counterResetDetected?: boolean;
}

export interface DiscoveredMachinePdr {
  ref_element: string;
  designation: string;
  qte_montee: number;
  date_installation: string;
  technicien: string;
  emplacement_machine: string;
  compteur_installation?: number;
  source: 'SORTIE' | 'CORRECTIF' | 'PREVENTIF';
  inCatalog: boolean;
}

/**
 * Resolves the authoritative machine operating counter for a given installation date:
 * 1. If `installDateIso` is provided and `meterReadings` has readings on or before that date, uses the closest prior reading.
 * 2. Otherwise falls back to `activeMachine.compteur_actuel` (or latest reading) when > 0.
 */
export function resolveInstallationCounter(
  activeMachine?: Partial<IMachine> | null,
  meterReadings: IMeterReading[] = [],
  installDateIso?: string
): number | undefined {
  const machIdNorm = String(
    activeMachine?.id_machine_registered ||
      (activeMachine as any)?.code_machine ||
      ''
  )
    .trim()
    .toUpperCase();

  const readings =
    machIdNorm && Array.isArray(meterReadings)
      ? meterReadings
          .filter(
            (r) =>
              r &&
              String(r.machineId || (r as any).id_machine_registered || (r as any).code_machine || '')
                .trim()
                .toUpperCase() === machIdNorm &&
              Number.isFinite(Number(r.valeur))
          )
          .sort((a, b) => String(a.date_releve || '').localeCompare(String(b.date_releve || '')))
      : [];

  const cleanDate = String(installDateIso || '').trim().slice(0, 10);
  if (cleanDate && readings.length > 0) {
    const onOrBefore = readings.filter(
      (r) => String(r.date_releve || '').slice(0, 10) <= cleanDate
    );
    if (onOrBefore.length > 0) {
      const val = Number(onOrBefore[onOrBefore.length - 1].valeur);
      if (Number.isFinite(val) && val >= 0) return Math.round(val);
    }
  }

  const latestReadingVal =
    readings.length > 0 ? Math.max(...readings.map((r) => Number(r.valeur) || 0)) : 0;
  const currentCounter = Math.max(
    Number((activeMachine as any)?.compteur_actuel ?? (activeMachine as any)?.compteur ?? 0) || 0,
    latestReadingVal
  );

  return Number.isFinite(currentCounter) && currentCounter > 0 ? Math.round(currentCounter) : undefined;
}

/**
 * Meter-Driven & Dynamic Calendar RUL Calculation (Hardened):
 * 1. Uses machine operating counter delta (`compteur_actuel - compteur_installation` or `meterReadings` delta since `date_installation`) when available.
 *    - When `compteur_installation` is explicitly anchored and `machineCurrentCounter >= baseCounter`, the meter delta is authoritative
 *      (allowing manual downward corrections that re-anchor `compteur_installation` to stay exact instead of locking stale high hours).
 *    - If `machineCurrentCounter < baseCounter` (counter physically replaced/reset), flags `counterResetDetected: true` and falls back safely.
 * 2. Falls back to dynamic calendar estimation (`elapsedDays * (heures_fonctionnement_jour || 6.3)`), never freezing when `heures_actuelles` is persisted by `handleSyncWearHours`.
 */
export function calculateElementWearHours(
  item: Partial<MachineElement> | null | undefined,
  activeMachine?: Partial<IMachine> | null,
  meterReadings: IMeterReading[] = [],
  nowMs: number = Date.now()
): NexusWearComputation {
  if (!item) return { hours: 0, isEstimated: false, source: 'MANUAL' };
  const explicitHours = Math.max(0, Number(item.heures_actuelles || 0));
  const wearSource = String((item as any).wear_source || '').trim().toUpperCase();

  const machIdNorm = String(
    activeMachine?.id_machine_registered ||
      (activeMachine as any)?.code_machine ||
      item.id_machine_registered ||
      ''
  )
    .trim()
    .toUpperCase();

  const machineReadings =
    machIdNorm && Array.isArray(meterReadings)
      ? meterReadings
          .filter(
            (r) =>
              r &&
              String(r.machineId || (r as any).id_machine_registered || (r as any).code_machine || '')
                .trim()
                .toUpperCase() === machIdNorm &&
              Number.isFinite(Number(r.valeur))
          )
          .sort((a, b) =>
            String(a.date_releve || '').localeCompare(String(b.date_releve || ''))
          )
      : [];

  const latestReadingVal =
    machineReadings.length > 0
      ? Math.max(...machineReadings.map((r) => Number(r.valeur) || 0))
      : 0;

  const machineCurrentCounter = Math.max(
    Number((activeMachine as any)?.compteur_actuel ?? (activeMachine as any)?.compteur ?? 0) || 0,
    latestReadingVal
  );

  let counterResetDetected = false;

  // 1. Meter-Driven Delta (explicit compteur_installation or meterReadings baseline at date_installation)
  if (machineCurrentCounter > 0) {
    const rawInstallCounter = (item as any).compteur_installation;
    if (
      rawInstallCounter !== undefined &&
      rawInstallCounter !== null &&
      rawInstallCounter !== '' &&
      Number.isFinite(Number(rawInstallCounter))
    ) {
      const baseCounter = Number(rawInstallCounter);
      if (machineCurrentCounter >= baseCounter) {
        const meterDelta = Math.round(machineCurrentCounter - baseCounter);
        // When explicitly anchored to compteur_installation, meterDelta is authoritative
        // (prevents stale higher explicitHours from locking after a manual correction/re-anchor).
        return {
          hours: meterDelta,
          isEstimated: false,
          source: 'METER',
        };
      } else {
        counterResetDetected = true;
      }
    } else if (item.date_installation && machineReadings.length > 0) {
      const installDateIso = String(item.date_installation).slice(0, 10);
      const readingsOnOrBefore = machineReadings.filter(
        (r) => String(r.date_releve || '').slice(0, 10) <= installDateIso
      );
      const baselineReading =
        readingsOnOrBefore.length > 0
          ? readingsOnOrBefore[readingsOnOrBefore.length - 1]
          : machineReadings[0];
      const baseVal = Number(baselineReading?.valeur ?? 0);
      if (Number.isFinite(baseVal) && machineCurrentCounter > baseVal) {
        const meterDelta = Math.round(machineCurrentCounter - baseVal);
        return {
          hours: wearSource === 'MANUAL' && explicitHours > 0 ? explicitHours : Math.max(explicitHours, meterDelta),
          isEstimated: false,
          source: 'METER',
        };
      }
    }
  }

  // 2. Calendar-Driven Dynamic Estimation (never frozen after handleSyncWearHours)
  const dailyRate =
    Number(
      (activeMachine as any)?.heures_fonctionnement_jour ??
        (activeMachine as any)?.cadence_journaliere ??
        6.3
    ) || 6.3;

  // If the engineer explicitly overrode hours manually (wear_source === 'MANUAL') and no counter is active,
  // respect the explicit manual hours instead of overwriting downward adjustments with calendar guesses.
  if (wearSource === 'MANUAL' && explicitHours > 0 && !counterResetDetected) {
    return {
      hours: explicitHours,
      isEstimated: false,
      source: 'MANUAL',
      dailyRateUsed: dailyRate,
    };
  }

  let calendarHours = 0;
  if (item.date_installation) {
    const installedMs = new Date(item.date_installation).getTime();
    if (!Number.isNaN(installedMs)) {
      const elapsedDays = Math.max(0, Math.floor((nowMs - installedMs) / (1000 * 60 * 60 * 24)));
      calendarHours = Math.round(elapsedDays * dailyRate);
    }
  }

  if (calendarHours > explicitHours) {
    return {
      hours: calendarHours,
      isEstimated: true,
      source: 'CALENDAR',
      dailyRateUsed: dailyRate,
      ...(counterResetDetected ? { counterResetDetected: true } : {}),
    };
  }

  if (explicitHours > 0) {
    const isCal =
      wearSource === 'CALENDAR' || (calendarHours > 0 && calendarHours === explicitHours);
    return {
      hours: explicitHours,
      isEstimated: isCal,
      source: isCal ? 'CALENDAR' : 'MANUAL',
      dailyRateUsed: dailyRate,
      ...(counterResetDetected ? { counterResetDetected: true } : {}),
    };
  }

  return {
    hours: 0,
    isEstimated: false,
    source: 'MANUAL',
    dailyRateUsed: dailyRate,
    ...(counterResetDetected ? { counterResetDetected: true } : {}),
  };
}

const UNAPPROVED_STATUS_SET = new Set([
  'PENDING_VALIDATION',
  'EN_ATTENTE_VALIDATION',
  'REJECTED',
  'REJETE',
  'NEEDS_CLARIFICATION',
  'A_CLARIFIER',
]);

function isUnapprovedNexusRecord(record: any): boolean {
  if (!record) return true;
  if (isUnapprovedFieldClaim(record)) return true;
  const camelStatus = String(record.validationStatus || '').trim().toUpperCase();
  const wfStatus = String(record.statut || record.status || '').trim().toUpperCase();
  return UNAPPROVED_STATUS_SET.has(camelStatus) || UNAPPROVED_STATUS_SET.has(wfStatus);
}

/**
 * Multi-source, Maker-Checker-safe discovery of PDR spare parts consumed on `activeMachine`
 * that are not yet mounted in its Nexus As-Built BOM:
 * - Scans approved `mouvements` (Sortie), approved `correctiveInterventions` (`pieces_utilisees` / `pdr_utilisees` / `pdr_consommees`),
 *   and approved `preventiveExecutions` (`sparesUsed` / `pieces_utilisees` / `pdr_utilisees`).
 * - Strictly excludes unapproved/rejected/needs-clarification field claims (`isUnapprovedFieldClaim` + camelCase/status guard).
 * - Keeps the MOST RECENT installation date per PDR ref instead of first array occurrence.
 * - Captures `compteur_installation` via `resolveInstallationCounter`.
 * - Does NOT drop unlisted/archived PDR refs (flags `inCatalog: boolean` instead).
 */
export function discoverUnregisteredMachinePdrs({
  activeMachine,
  currentMachineElements,
  mouvements = [],
  correctiveInterventions = [],
  preventiveExecutions = [],
  pdrStockMap,
  defaultTechnician = '',
  meterReadings = [],
}: {
  activeMachine: Partial<IMachine> | null | undefined;
  currentMachineElements: Array<Partial<MachineElement>>;
  mouvements?: IMouvement[];
  correctiveInterventions?: CorrectiveInterventionItem[];
  preventiveExecutions?: any[];
  pdrStockMap: Map<string, any>;
  defaultTechnician?: string;
  meterReadings?: IMeterReading[];
}): DiscoveredMachinePdr[] {
  if (!activeMachine) return [];
  const targetIdNorm = String(activeMachine.id_machine_registered || '').trim().toUpperCase();
  if (!targetIdNorm) return [];

  const mountedRefs = new Set(
    (currentMachineElements || []).map((e) => String(e?.ref_element || '').trim().toUpperCase())
  );

  const todayIso = new Date().toISOString().split('T')[0];
  const discoveredMap = new Map<string, DiscoveredMachinePdr>();

  const registerCandidate = (candidate: {
    ref: string;
    designation?: string;
    qty?: number;
    date?: string;
    technicien?: string;
    emplacement?: string;
    source: 'SORTIE' | 'CORRECTIF' | 'PREVENTIF';
  }) => {
    const cleanRef = String(candidate.ref || '').trim();
    const refUpper = cleanRef.toUpperCase();
    if (!refUpper || mountedRefs.has(refUpper)) return;

    const stockMatch = pdrStockMap.get(refUpper);
    const dateIso = String(candidate.date || todayIso).trim().slice(0, 10) || todayIso;
    const qty = Math.max(1, Number(candidate.qty || 1) || 1);
    const existing = discoveredMap.get(refUpper);

    // Keep the most recent installation/consumption event chronologically
    if (existing && existing.date_installation > dateIso) {
      return;
    }

    const compteurInstall = resolveInstallationCounter(activeMachine, meterReadings, dateIso);
    discoveredMap.set(refUpper, {
      ref_element: cleanRef,
      designation:
        String(candidate.designation || '').trim() ||
        String(stockMatch?.designation || '').trim() ||
        cleanRef,
      qte_montee: qty,
      date_installation: dateIso,
      technicien: String(candidate.technicien || '').trim() || defaultTechnician,
      emplacement_machine: String(candidate.emplacement || '').trim(),
      ...(compteurInstall !== undefined ? { compteur_installation: compteurInstall } : {}),
      source: candidate.source,
      inCatalog: Boolean(stockMatch),
    });
  };

  // 1. Approved Sortie Movements
  if (Array.isArray(mouvements)) {
    for (const mv of mouvements) {
      if (!mv || isUnapprovedNexusRecord(mv)) continue;
      const mvType = String(mv.type || '').trim().toLowerCase();
      if (!mvType.includes('sortie')) continue;
      const mvMach = String(
        mv.id_machine_registered || mv.machine || mv.id_machine || mv.code_machine || ''
      )
        .trim()
        .toUpperCase();
      if (mvMach !== targetIdNorm) continue;

      registerCandidate({
        ref: String(mv.ref || mv.reference || mv.id_article || '').trim(),
        designation: mv.designation,
        qty: Number(mv.quantite || mv.qte || 1),
        date: String(mv.date || todayIso),
        technicien: String(mv.technicien || mv.demandeur || '').trim(),
        emplacement: String(mv.emplacement || '').trim(),
        source: 'SORTIE',
      });
    }
  }

  // 2. Approved Corrective Interventions (consumed spare parts)
  if (Array.isArray(correctiveInterventions)) {
    for (const ci of correctiveInterventions) {
      if (!ci || isUnapprovedNexusRecord(ci)) continue;
      const ciMach = String(
        ci.code_machine || ci.id_machine || ci.id_machine_registered || ci.machine || ''
      )
        .trim()
        .toUpperCase();
      if (ciMach !== targetIdNorm) continue;

      const consumedArrays = [
        ci.pieces_utilisees,
        ci.pdr_utilisees,
        (ci as any).pdr_consommees,
      ];
      const ciDate = String(
        ci.date_cloture || ci.date_fin || ci.date_intervention || ci.date_demande || todayIso
      );
      const ciTech = String(ci.technicien || ci.technicien_assigne || '').trim();
      const ciEmpl = String(ci.nom_composant || ci.id_composant || '').trim();

      for (const arr of consumedArrays) {
        if (!Array.isArray(arr)) continue;
        for (const p of arr) {
          if (!p) continue;
          const pRef = String(p.ref || p.reference || p.id_pdr || p.code || '').trim();
          if (!pRef) continue;
          registerCandidate({
            ref: pRef,
            designation: p.designation || p.nom || p.label,
            qty: Number(p.quantite || p.qte || p.qty || 1),
            date: ciDate,
            technicien: ciTech,
            emplacement: ciEmpl,
            source: 'CORRECTIF',
          });
        }
      }
    }
  }

  // 3. Approved Preventive Executions (consumed spare parts)
  if (Array.isArray(preventiveExecutions)) {
    for (const exec of preventiveExecutions) {
      if (!exec || isUnapprovedNexusRecord(exec)) continue;
      const exMach = String(
        exec.machineId ||
          exec.id_machine ||
          exec.code_machine ||
          exec.id_machine_registered ||
          ''
      )
        .trim()
        .toUpperCase();
      if (exMach !== targetIdNorm) continue;

      const consumedArrays = [
        exec.sparesUsed,
        exec.pieces_utilisees,
        exec.pdr_utilisees,
      ];
      const exDate = String(exec.completedAt || exec.date_execution || exec.date || todayIso);
      const exTech = String(exec.performedBy || exec.technicien || '').trim();
      const exEmpl = String(exec.composant || exec.taskTitle || '').trim();

      for (const arr of consumedArrays) {
        if (!Array.isArray(arr)) continue;
        for (const p of arr) {
          if (!p) continue;
          const pRef = String(p.ref || p.reference || p.id_pdr || p.code || '').trim();
          if (!pRef) continue;
          registerCandidate({
            ref: pRef,
            designation: p.designation || p.nom || p.label,
            qty: Number(p.quantite || p.qte || p.qty || 1),
            date: exDate,
            technicien: exTech,
            emplacement: exEmpl,
            source: 'PREVENTIF',
          });
        }
      }
    }
  }

  return Array.from(discoveredMap.values()).sort((a, b) =>
    b.date_installation.localeCompare(a.date_installation)
  );
}

/**
 * Computes the accurate factory-wide mounted element count across all active production machines,
 * unifying `machineElementsLedger` AND physically mounted `warehouseItems` via the exact same SSOT
 * deduplication rules (`buildUnifiedMachineNexusElements`) so `totalMounted <= totalWorkshopElements` always holds.
 */
export function countWorkshopMountedElements(
  activeMachines: Array<Partial<IMachine>>,
  machineElementsLedger: MachineElement[] = [],
  warehouseItems: IWarehouseItem[] = []
): number {
  if (!Array.isArray(activeMachines) || activeMachines.length === 0) {
    return Array.isArray(machineElementsLedger) ? machineElementsLedger.length : 0;
  }
  let total = 0;
  for (const m of activeMachines) {
    const machId = String(m?.id_machine_registered || '').trim();
    if (!machId) continue;
    total += buildUnifiedMachineNexusElements(machId, machineElementsLedger, warehouseItems).length;
  }
  return total;
}

export interface NexusWorkspaceProjection {
  isSoloExpert: boolean;
  isSoloDirect: boolean;
  showStockInventory: boolean;
  showBlueprints: boolean;
  requireTechnician: boolean;
}

/**
 * Pure Workspace Profile Projection for Nexus:
 * Maps active WorkspaceProfile (`TEAM_FULL` vs `SOLO_EXPERT` + modular visibility flags)
 * into clean UI/export capabilities with zero data loss or domain mutation.
 */
export function resolveNexusWorkspaceProjection(profile?: {
  preset?: string;
  governanceMode?: string;
  moduleVisibility?: {
    showStockInventory?: boolean;
    showBlueprintsInPrimaryNav?: boolean;
  };
} | null): NexusWorkspaceProjection {
  const isSoloExpert = String(profile?.preset || '').trim().toUpperCase() === 'SOLO_EXPERT';
  const isSoloDirect = String(profile?.governanceMode || '').trim().toUpperCase() === 'SOLO_DIRECT';
  const showStockInventory =
    typeof profile?.moduleVisibility?.showStockInventory === 'boolean'
      ? profile.moduleVisibility.showStockInventory
      : !isSoloExpert;
  const showBlueprints =
    typeof profile?.moduleVisibility?.showBlueprintsInPrimaryNav === 'boolean'
      ? profile.moduleVisibility.showBlueprintsInPrimaryNav
      : !isSoloExpert;

  return {
    isSoloExpert,
    isSoloDirect,
    showStockInventory,
    showBlueprints,
    requireTechnician: !isSoloExpert,
  };
}

/**
 * Resolves the default technician label for a machine without injecting a fake hardcoded `'Technicien'`
 * string when running in `SOLO_EXPERT` mode where technician assignment is optional.
 */
export function resolveDefaultMachineTechnician({
  activeMachine,
  activeTechnicians = [],
  user,
  isSoloExpert = false,
}: {
  activeMachine?: Partial<IMachine> | null;
  activeTechnicians?: Array<{ nom?: string; name?: string }>;
  user?: { name?: string; username?: string } | null;
  isSoloExpert?: boolean;
}): string {
  const fromMachine = String(
    activeMachine?.technician ||
      (activeMachine as any)?.technicien_responsable ||
      (activeMachine as any)?.technicien ||
      ''
  ).trim();
  if (fromMachine) return fromMachine;

  const fromDirectory = String(
    activeTechnicians[0]?.nom || activeTechnicians[0]?.name || ''
  ).trim();
  if (fromDirectory) return fromDirectory;

  if (isSoloExpert) {
    return String(user?.name || user?.username || '').trim();
  }
  return 'Technicien';
}

/**
 * Counts mounted `CRITIQUE` elements on the active machine that have NO active preventive routine,
 * powering KPI Card 4 in `SOLO_EXPERT` (when `showStockInventory === false`) and Fleet Gap analysis.
 */
export function countCriticalUncoveredElements(
  currentMachineElements: Array<Partial<MachineElement>>,
  activeMachinePreventiveRefs: Set<string>
): number {
  if (!Array.isArray(currentMachineElements) || currentMachineElements.length === 0) return 0;
  let count = 0;
  for (const el of currentMachineElements) {
    if (!el || String(el.criticalite || '').trim().toUpperCase() !== 'CRITIQUE') continue;
    const refUpper = String(el.ref_element || '').trim().toUpperCase();
    if (!refUpper || !activeMachinePreventiveRefs.has(refUpper)) {
      count++;
    }
  }
  return count;
}

/**
 * Shared SSOT Preventive Coverage Resolver for a single machine:
 * Collects all normalized element references covered by active (non-archived) preventive tasks
 * on `machineId`, using strict token-boundary matching (`matchesExactOrBoundaryToken`) and
 * template/designation IDs for serialized ENTREPOT items.
 */
export function collectMachinePreventiveRefs(
  machineId: string,
  currentMachineElements: BlueprintLedgerElement[] = [],
  preventiveTasks: PreventiveTaskItem[] = []
): { refs: Set<string>; taskCount: number } {
  const refs = new Set<string>();
  let taskCount = 0;
  const machNorm = String(machineId || '').trim().toUpperCase();
  if (!machNorm || !Array.isArray(preventiveTasks)) {
    return { refs, taskCount: 0 };
  }

  for (const task of preventiveTasks) {
    if (!task || task.is_active === false || String(task.statut || '').toUpperCase() === 'ARCHIVEE') {
      continue;
    }
    const taskMach = String(
      task.id_machine ||
        task.code_machine ||
        (task as any).machine_id ||
        (task as any).id_machine_registered ||
        ''
    )
      .trim()
      .toUpperCase();
    if (taskMach !== machNorm) continue;

    taskCount++;
    if (task.pdr_ref) refs.add(String(task.pdr_ref).trim().toUpperCase());
    if (task.id_composant) refs.add(String(task.id_composant).trim().toUpperCase());
    if (task.id_part) refs.add(String(task.id_part).trim().toUpperCase());
    if (Array.isArray(task.pdr_requises)) {
      for (const p of task.pdr_requises) {
        const pRef = String((p as any)?.ref || (p as any)?.reference || (p as any)?.id_pdr || '')
          .trim()
          .toUpperCase();
        if (pRef) refs.add(pRef);
      }
    }

    const compText = String(task.composant || '').trim();
    for (const el of currentMachineElements) {
      const r = String(el?.ref_element || '').trim().toUpperCase();
      if (!r) continue;
      const tplComp = String(el?._compTemplateId || '').trim().toUpperCase();
      const tplPart = String(el?._partDesignationId || '').trim().toUpperCase();
      if (
        (tplComp && refs.has(tplComp)) ||
        (tplPart && refs.has(tplPart)) ||
        (compText && matchesExactOrBoundaryToken(compText, r)) ||
        (compText && tplComp && matchesExactOrBoundaryToken(compText, tplComp)) ||
        (compText && tplPart && matchesExactOrBoundaryToken(compText, tplPart))
      ) {
        refs.add(r);
      }
    }
  }

  return { refs, taskCount };
}

export interface NexusFleetElementGap {
  machine: IMachine;
  element: BlueprintLedgerElement;
}

export interface NexusFleetOrphanParentGap extends NexusFleetElementGap {
  missingParentKey: string;
}

export interface NexusFleetWearAlert extends NexusFleetElementGap {
  wearHours: number;
  maxHours: number;
  wearRatio: number;
}

export interface NexusFleetHistoryGap {
  machine: IMachine;
  discoveredCount: number;
  refs: string[];
}

export interface NexusFleetHealthRadar {
  totalMachines: number;
  machinesWithBomCount: number;
  totalElements: number;
  totalCriticalElements: number;
  machinesWithoutBom: IMachine[];
  criticalElementsWithoutPm: NexusFleetElementGap[];
  unlistedPdrElements: NexusFleetElementGap[];
  orphanParentLinks: NexusFleetOrphanParentGap[];
  highWearAlerts: NexusFleetWearAlert[];
  machinesWithUndiscoveredHistory: NexusFleetHistoryGap[];
  healthScore: number;
  totalGapCount: number;
  isEmptyFleet: boolean;
}

function normalizeParentLookupKey(val: unknown): string {
  return String(val || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

function collectOrganeKeys(elements: BlueprintLedgerElement[]): Set<string> {
  const keys = new Set<string>();
  for (const el of elements) {
    if (!el) continue;
    const type = String(el.element_type || '').trim().toUpperCase();
    if (type !== 'COMPONENT' && type !== 'PART') continue;
    for (const candidate of [
      el.ref_element,
      el.designation,
      el._compTemplateId,
      el._partDesignationId,
    ]) {
      const k = normalizeParentLookupKey(candidate);
      if (k) keys.add(k);
    }
  }
  return keys;
}

/**
 * Factory-Wide Nexus Health & Gap Radar (SSOT Pure Analysis):
 * Scans ALL active production machines to detect real structural, preventive, stock-catalog,
 * and historical consumption gaps across the entire plant.
 */
export function computeFleetHealthRadar({
  activeMachines = [],
  machineElementsLedger = [],
  warehouseItems = [],
  preventiveTasks = [],
  mouvements = [],
  correctiveInterventions = [],
  preventiveExecutions = [],
  meterReadings = [],
  pdrStockMap,
  showStockInventory = true,
  nowMs = Date.now(),
}: {
  activeMachines: IMachine[];
  machineElementsLedger?: MachineElement[];
  warehouseItems?: IWarehouseItem[];
  preventiveTasks?: PreventiveTaskItem[];
  mouvements?: IMouvement[];
  correctiveInterventions?: CorrectiveInterventionItem[];
  preventiveExecutions?: any[];
  meterReadings?: IMeterReading[];
  pdrStockMap: Map<string, any>;
  showStockInventory?: boolean;
  nowMs?: number;
}): NexusFleetHealthRadar {
  const machinesWithoutBom: IMachine[] = [];
  const criticalElementsWithoutPm: NexusFleetElementGap[] = [];
  const unlistedPdrElements: NexusFleetElementGap[] = [];
  const orphanParentLinks: NexusFleetOrphanParentGap[] = [];
  const highWearAlerts: NexusFleetWearAlert[] = [];
  const machinesWithUndiscoveredHistory: NexusFleetHistoryGap[] = [];

  if (!Array.isArray(activeMachines) || activeMachines.length === 0) {
    return {
      totalMachines: 0,
      machinesWithBomCount: 0,
      totalElements: 0,
      totalCriticalElements: 0,
      machinesWithoutBom,
      criticalElementsWithoutPm,
      unlistedPdrElements,
      orphanParentLinks,
      highWearAlerts,
      machinesWithUndiscoveredHistory,
      healthScore: 100,
      totalGapCount: 0,
      isEmptyFleet: true,
    };
  }

  let machinesWithBomCount = 0;
  let totalElements = 0;
  let totalCriticalElements = 0;

  for (const machine of activeMachines) {
    const machId = String(machine?.id_machine_registered || '').trim();
    if (!machId) continue;

    const elements = buildUnifiedMachineNexusElements(
      machId,
      machineElementsLedger,
      warehouseItems
    );

    if (elements.length === 0) {
      machinesWithoutBom.push(machine);
    } else {
      machinesWithBomCount++;
      totalElements += elements.length;

      const { refs: pmRefs } = collectMachinePreventiveRefs(machId, elements, preventiveTasks);
      const validOrganeKeys = collectOrganeKeys(elements);

      for (const el of elements) {
        const refUpper = String(el.ref_element || '').trim().toUpperCase();
        const isCritical = String(el.criticalite || '').trim().toUpperCase() === 'CRITIQUE';

        if (isCritical) {
          totalCriticalElements++;
          if (!refUpper || !pmRefs.has(refUpper)) {
            criticalElementsWithoutPm.push({ machine, element: el });
          }
        }

        // Unlisted PDR check (only relevant when Stock Inventory module is visible)
        if (
          showStockInventory &&
          String(el.element_type || '').trim().toUpperCase() === 'PDR' &&
          refUpper &&
          !pdrStockMap.has(refUpper)
        ) {
          unlistedPdrElements.push({ machine, element: el });
        }

        // Orphan parent_component_key check
        const rawParent = String(el.parent_component_key || '').trim();
        if (rawParent) {
          const parentNorm = normalizeParentLookupKey(rawParent);
          if (parentNorm && !validOrganeKeys.has(parentNorm)) {
            orphanParentLinks.push({ machine, element: el, missingParentKey: rawParent });
          }
        }

        // Fleet-wide wear / RUL alert check
        const { hours } = calculateElementWearHours(el, machine, meterReadings, nowMs);
        const maxHours = Number(el.duree_vie_estimee_heures) || 5000;
        const wearRatio = Math.min(100, Math.round((hours / maxHours) * 100));
        if (el.statut === 'A_REMPLACER' || wearRatio >= 85) {
          highWearAlerts.push({
            machine,
            element: el,
            wearHours: hours,
            maxHours,
            wearRatio,
          });
        }
      }
    }

    // Undiscovered approved consumption history across the fleet
    const discovered = discoverUnregisteredMachinePdrs({
      activeMachine: machine,
      currentMachineElements: elements,
      mouvements,
      correctiveInterventions,
      preventiveExecutions,
      pdrStockMap,
      meterReadings,
    });
    if (discovered.length > 0) {
      machinesWithUndiscoveredHistory.push({
        machine,
        discoveredCount: discovered.length,
        refs: discovered.map((d) => d.ref_element),
      });
    }
  }

  const totalMachines = activeMachines.length;
  const bomCoverage = totalMachines > 0 ? machinesWithBomCount / totalMachines : 1;
  const pmCoverage =
    totalCriticalElements > 0
      ? Math.max(0, totalCriticalElements - criticalElementsWithoutPm.length) /
        totalCriticalElements
      : 1;
  const structuralIssues =
    orphanParentLinks.length + (showStockInventory ? unlistedPdrElements.length : 0);
  const integrityRatio =
    totalElements > 0 ? Math.max(0, totalElements - structuralIssues) / totalElements : 1;
  const wearHealthRatio =
    totalElements > 0 ? Math.max(0, totalElements - highWearAlerts.length) / totalElements : 1;

  const rawScore = Math.round(
    (bomCoverage * 0.3 + pmCoverage * 0.3 + integrityRatio * 0.2 + wearHealthRatio * 0.2) * 100
  );
  const healthScore = Math.max(0, Math.min(100, rawScore));

  const totalGapCount =
    machinesWithoutBom.length +
    criticalElementsWithoutPm.length +
    (showStockInventory ? unlistedPdrElements.length : 0) +
    orphanParentLinks.length +
    machinesWithUndiscoveredHistory.length;

  return {
    totalMachines,
    machinesWithBomCount,
    totalElements,
    totalCriticalElements,
    machinesWithoutBom,
    criticalElementsWithoutPm,
    unlistedPdrElements,
    orphanParentLinks,
    highWearAlerts,
    machinesWithUndiscoveredHistory,
    healthScore,
    totalGapCount,
    isEmptyFleet: false,
  };
}

export interface BlueprintPromotionResult {
  updatedBlueprint: IBlueprint;
  promotedCount: number;
  skippedDuplicateCount: number;
  skippedSerializedCount: number;
  promotedRefs: string[];
}

function formatBlueprintCriticite(raw?: string): string {
  const c = String(raw || '').trim().toUpperCase();
  if (c.includes('CRIT') || c.includes('HAUT')) return 'Critique';
  if (c.includes('MIN') || c.includes('BASS') || c.includes('FAIB')) return 'Mineure';
  return 'Majeure';
}

/**
 * Reverse Promotion (`As-Built ➔ Blueprint` — 3-Tier Philosophy Safe):
 * Promotes field-mounted extra elements from a physical machine into its virtual Tier-3 `Blueprint`.
 * - Pure & idempotent: never mutates the input blueprint and deduplicates case-insensitively.
 * - Strict Tier-3 boundary: NEVER copies physical `Zone`, `Technician`, wear hours, meter counters,
 *   or physical `ENTREPOT` serial IDs (resolves `_compTemplateId` / `_partDesignationId` for ENTREPOT
 *   items and skips serialized items that lack a catalog template reference).
 */
export function buildBlueprintPromotionPatch(
  blueprint: IBlueprint,
  extraElements: BlueprintLedgerElement[] = []
): BlueprintPromotionResult {
  const nextPdrs: BlueprintPdrItem[] = Array.isArray(blueprint.pdr_theoriques)
    ? [...blueprint.pdr_theoriques]
    : [];
  const nextComps: BlueprintTheoreticalElement[] = Array.isArray(blueprint.components_theoriques)
    ? [...blueprint.components_theoriques]
    : [];
  const nextParts: BlueprintTheoreticalElement[] = Array.isArray(blueprint.parts_theoriques)
    ? [...blueprint.parts_theoriques]
    : [];

  const existingPdrKeys = new Set(
    nextPdrs.map((p) => String(p?.id_pdr || p?.ref || p?.code || '').trim().toUpperCase()).filter(Boolean)
  );
  const existingCompKeys = new Set(
    nextComps
      .map((c) => String(c?.id_component || c?.ref || c?.code || c?.id || '').trim().toUpperCase())
      .filter(Boolean)
  );
  const existingPartKeys = new Set(
    nextParts
      .map((pt) => String(pt?.id_part || pt?.ref || pt?.code || pt?.id || '').trim().toUpperCase())
      .filter(Boolean)
  );

  let promotedCount = 0;
  let skippedDuplicateCount = 0;
  let skippedSerializedCount = 0;
  const promotedRefs: string[] = [];

  for (const el of extraElements || []) {
    if (!el) continue;
    const type = String(el.element_type || 'PDR').trim().toUpperCase();
    const isEntrepot = el._source === 'ENTREPOT';
    const qte = Math.max(1, Number(el.qte_montee) || 1);
    const criticite = formatBlueprintCriticite(el.criticalite);
    const emplacement = String(el.emplacement_machine || '').trim();
    const designation = String(el.designation || el.ref_element || '').trim();

    if (type === 'PDR') {
      const ref = String(el.ref_element || '').trim();
      const key = ref.toUpperCase();
      if (!key) continue;
      if (existingPdrKeys.has(key)) {
        skippedDuplicateCount++;
        continue;
      }
      existingPdrKeys.add(key);
      const parentKey = String(el.parent_component_key || '').trim();
      nextPdrs.push({
        id_pdr: ref,
        libelle: designation || ref,
        qte,
        criticite,
        ...(emplacement ? { emplacement } : {}),
        ...(parentKey ? { parent_component_key: parentKey } : {}),
      });
      promotedCount++;
      promotedRefs.push(ref);
    } else if (type === 'COMPONENT') {
      const catalogRef = isEntrepot
        ? String(el._compTemplateId || '').trim()
        : String(el.ref_element || '').trim();
      if (!catalogRef) {
        if (isEntrepot) skippedSerializedCount++;
        continue;
      }
      const key = catalogRef.toUpperCase();
      if (existingCompKeys.has(key)) {
        skippedDuplicateCount++;
        continue;
      }
      existingCompKeys.add(key);
      nextComps.push({
        id_component: catalogRef,
        libelle: designation || catalogRef,
        qte,
        criticite,
        ...(emplacement ? { emplacement } : {}),
      });
      promotedCount++;
      promotedRefs.push(catalogRef);
    } else if (type === 'PART') {
      const catalogRef = isEntrepot
        ? String(el._partDesignationId || '').trim()
        : String(el.ref_element || '').trim();
      if (!catalogRef) {
        if (isEntrepot) skippedSerializedCount++;
        continue;
      }
      const key = catalogRef.toUpperCase();
      if (existingPartKeys.has(key)) {
        skippedDuplicateCount++;
        continue;
      }
      existingPartKeys.add(key);
      nextParts.push({
        id_part: catalogRef,
        libelle: designation || catalogRef,
        qte,
        criticite,
        ...(emplacement ? { emplacement } : {}),
      });
      promotedCount++;
      promotedRefs.push(catalogRef);
    }
  }

  return {
    updatedBlueprint: {
      ...blueprint,
      pdr_theoriques: nextPdrs,
      components_theoriques: nextComps,
      parts_theoriques: nextParts,
    },
    promotedCount,
    skippedDuplicateCount,
    skippedSerializedCount,
    promotedRefs,
  };
}

export interface NexusHierarchyGroup {
  groupKey: string;
  parentElement: BlueprintLedgerElement | null;
  parentLabel: string;
  isOrphanParent: boolean;
  children: BlueprintLedgerElement[];
}

export interface NexusHierarchyTree {
  organeGroups: NexusHierarchyGroup[];
  orphanParentGroups: NexusHierarchyGroup[];
  standalonePdrs: BlueprintLedgerElement[];
}

/**
 * Builds a deterministic 2-tier As-Built BOM Hierarchy Tree (`Organe Parent ➔ PDR`):
 * - Uses `allMachineElements` to resolve parent organes even when filters hide parent rows,
 *   preventing false-positive orphan parent flags while filtering to `PDR` or searching.
 * - Flags broken `parent_component_key` links explicitly in `orphanParentGroups`.
 */
export function buildNexusHierarchyTree(
  displayedElements: BlueprintLedgerElement[] = [],
  allMachineElements: BlueprintLedgerElement[] = displayedElements
): NexusHierarchyTree {
  const allOrganes = (allMachineElements || []).filter((el) => {
    const t = String(el?.element_type || '').trim().toUpperCase();
    return t === 'COMPONENT' || t === 'PART';
  });

  const organeLookup = new Map<string, BlueprintLedgerElement>();
  for (const org of allOrganes) {
    for (const candidate of [
      org.ref_element,
      org.designation,
      org._compTemplateId,
      org._partDesignationId,
    ]) {
      const k = normalizeParentLookupKey(candidate);
      if (k && !organeLookup.has(k)) {
        organeLookup.set(k, org);
      }
    }
  }

  const groupMap = new Map<string, NexusHierarchyGroup>();
  const orphanMap = new Map<string, NexusHierarchyGroup>();
  const standalonePdrs: BlueprintLedgerElement[] = [];

  // Seed groups for displayed organes first to keep stable order
  for (const el of displayedElements || []) {
    const t = String(el?.element_type || '').trim().toUpperCase();
    if (t === 'COMPONENT' || t === 'PART') {
      const key = String(el.id || el.ref_element || '').trim();
      if (!groupMap.has(key)) {
        groupMap.set(key, {
          groupKey: key,
          parentElement: el,
          parentLabel: `${el.ref_element || key} — ${el.designation || ''}`.trim(),
          isOrphanParent: false,
          children: [],
        });
      }
    }
  }

  // Attach displayed PDRs (and any child element with parent_component_key)
  for (const el of displayedElements || []) {
    const t = String(el?.element_type || '').trim().toUpperCase();
    if (t === 'COMPONENT' || t === 'PART') continue;

    const rawParent = String(el?.parent_component_key || '').trim();
    if (!rawParent) {
      standalonePdrs.push(el);
      continue;
    }

    const parentNorm = normalizeParentLookupKey(rawParent);
    const matchedOrgane = organeLookup.get(parentNorm);

    if (matchedOrgane) {
      const gKey = String(matchedOrgane.id || matchedOrgane.ref_element || '').trim();
      if (!groupMap.has(gKey)) {
        groupMap.set(gKey, {
          groupKey: gKey,
          parentElement: matchedOrgane,
          parentLabel: `${matchedOrgane.ref_element || gKey} — ${matchedOrgane.designation || ''}`.trim(),
          isOrphanParent: false,
          children: [],
        });
      }
      groupMap.get(gKey)!.children.push(el);
    } else {
      const oKey = `ORPHAN::${parentNorm}`;
      if (!orphanMap.has(oKey)) {
        orphanMap.set(oKey, {
          groupKey: oKey,
          parentElement: null,
          parentLabel: rawParent,
          isOrphanParent: true,
          children: [],
        });
      }
      orphanMap.get(oKey)!.children.push(el);
    }
  }

  return {
    organeGroups: Array.from(groupMap.values()),
    orphanParentGroups: Array.from(orphanMap.values()),
    standalonePdrs,
  };
}

export type NexusSubsystemBucketCode = Iso14224SubsystemCode | 'UNASSIGNED';

export interface NexusSubsystemGroup {
  code: NexusSubsystemBucketCode;
  label: string;
  description: string;
  totalElements: number;
  tree: NexusHierarchyTree;
}

export interface NexusSubsystemTree {
  subsystems: NexusSubsystemGroup[];
  assignedCount: number;
  unassignedCount: number;
}

/**
 * Wave 3 (IEC 81346): Groups displayed BOM elements by standardized Sub-Systems
 * (`SYS-CTRL`, `SYS-PWR`, `SYS-MECH`, `SYS-UTIL`) plus a backward-compatible `UNASSIGNED`
 * bucket for legacy records without `subsystem_code`.
 * Child PDRs without an explicit `subsystem_code` inherit their mounted parent organe's subsystem.
 */
export function buildNexusSubsystemTree(
  displayedElements: BlueprintLedgerElement[] = [],
  allMachineElements: BlueprintLedgerElement[] = displayedElements
): NexusSubsystemTree {
  const parentSubsystemLookup = new Map<string, Iso14224SubsystemCode>();
  for (const el of allMachineElements || []) {
    const subsys = normalizeIso14224Subsystem(el?.subsystem_code);
    if (!subsys) continue;
    const t = String(el?.element_type || '').trim().toUpperCase();
    if (t !== 'COMPONENT' && t !== 'PART') continue;
    for (const candidate of [
      el.ref_element,
      el.designation,
      el.functional_tag,
      el._compTemplateId,
      el._partDesignationId,
    ]) {
      const k = normalizeParentLookupKey(candidate);
      if (k && !parentSubsystemLookup.has(k)) {
        parentSubsystemLookup.set(k, subsys);
      }
    }
  }

  const buckets = new Map<NexusSubsystemBucketCode, BlueprintLedgerElement[]>();
  for (const def of ISO14224_SUBSYSTEMS) {
    buckets.set(def.code, []);
  }
  buckets.set('UNASSIGNED', []);

  let assignedCount = 0;
  let unassignedCount = 0;

  for (const el of displayedElements || []) {
    let resolved: Iso14224SubsystemCode | undefined = normalizeIso14224Subsystem(el?.subsystem_code);
    if (!resolved && el?.parent_component_key) {
      resolved = parentSubsystemLookup.get(normalizeParentLookupKey(el.parent_component_key));
    }
    if (resolved) {
      buckets.get(resolved)!.push(el);
      assignedCount++;
    } else {
      buckets.get('UNASSIGNED')!.push(el);
      unassignedCount++;
    }
  }

  const subsystems: NexusSubsystemGroup[] = [];

  for (const def of ISO14224_SUBSYSTEMS) {
    const items = buckets.get(def.code) || [];
    if (items.length === 0) continue;
    subsystems.push({
      code: def.code,
      label: def.label,
      description: def.description,
      totalElements: items.length,
      tree: buildNexusHierarchyTree(items, allMachineElements),
    });
  }

  const unassignedItems = buckets.get('UNASSIGNED') || [];
  if (unassignedItems.length > 0) {
    subsystems.push({
      code: 'UNASSIGNED',
      label: 'Non classé (Hérité)',
      description: 'Éléments montés sans sous-système IEC 81346 assigné',
      totalElements: unassignedItems.length,
      tree: buildNexusHierarchyTree(unassignedItems, allMachineElements),
    });
  }

  return {
    subsystems,
    assignedCount,
    unassignedCount,
  };
}


