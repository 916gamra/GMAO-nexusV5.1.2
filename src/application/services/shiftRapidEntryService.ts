/**
 * Phase 4 — Central Coordinator End-of-Shift Rapid Proxy Entry Service
 * (`src/application/services/shiftRapidEntryService.ts`)
 *
 * Orchestrates 3 rapid operational workflows exclusively through real GMAO store handlers
 * (zero direct state bypasses, zero stock math duplication):
 *  1. `CORRECTIVE_BT`: DI -> BT -> Closure (or `BT_PLANIFIE` when `requires_loto === true`)
 *  2. `PREVENTIVE_PM`: `handleMarkTaskDone` (with Dual Attribution + HSE override audit)
 *  3. `STOCK_SORTIE`: `handleSubmitSortieDemand` -> `handleReviewSortieDemandValidation`
 *     (enforcing Phase 3 Anti-Gaming linkage + stock sufficiency)
 */

import { useGmaoStore } from '../../store/useGmaoStore';
import {
  resolveActiveActorContext,
  resolveActiveSessionRole,
} from '../../store/slices/storeBootstrapSlice';
import {
  loadWorkspaceProfile,
  type WorkspaceProfile,
} from '../../core/workspace/workspaceProfile';
import {
  canApplyHseOverride,
  canRecordOnBehalfOf,
  evaluateHseComplianceForExecutor,
  normalizeGovernanceRole,
  validateProxySortieLinkage,
  type CoExecutorAllocation,
  type HseComplianceEvaluation,
  type UnlinkedProxySortieReason,
} from '../../core/governance/dualAttributionService';
import { StockCalculationService } from '../../core/domain/services/StockCalculationService';
import { filterActiveMachines } from '../../utils/activeMachines';

export type RapidEntryMode = 'CORRECTIVE_BT' | 'PREVENTIVE_PM' | 'STOCK_SORTIE';

export interface RapidSpareInput {
  ref: string;
  designation?: string;
  quantite: number;
  prix_unitaire?: number;
}

export interface RapidCorrectivePayload {
  code_machine: string;
  executed_by_id: string;
  executed_by_name?: string;
  co_executors?: CoExecutorAllocation[];
  type_panne: string;
  priorite?: string;
  anomalie: string;
  action_realisee: string;
  temps_intervention_mins: number;
  arret_machine?: boolean;
  temps_arret_minutes?: number;
  requires_loto?: boolean;
  date_intervention?: string; // YYYY-MM-DD
  pieces_utilisees?: RapidSpareInput[];
  hse_override?: boolean;
  hse_override_reason?: string;
}

export interface RapidPreventivePayload {
  taskId: string;
  executed_by_id: string;
  executed_by_name?: string;
  co_executors?: CoExecutorAllocation[];
  durationMinutes: number;
  date_realisation?: string; // YYYY-MM-DD
  compteur_releve?: number;
  observations?: string;
  sparesUsed?: RapidSpareInput[];
  hasAnomaly?: boolean;
  followUpDiAnomalie?: string;
  hse_override?: boolean;
  hse_override_reason?: string;
}

export interface RapidStockSortiePayload {
  executed_by_id: string;
  executed_by_name?: string;
  id_machine_registered?: string;
  id_zone?: string;
  ref: string;
  quantite: number;
  date?: string; // YYYY-MM-DD
  source_bt_id?: string;
  source_preventive_task_id?: string;
  unlinked_reason?: UnlinkedProxySortieReason | '';
  notes?: string;
}

export interface RapidEntryExecutionResult {
  ok: boolean;
  mode: RapidEntryMode;
  recordId?: string;
  displayCode?: string;
  summaryFr: string;
  errorFr?: string;
  deferredForLoto?: boolean;
  hseEvaluation?: HseComplianceEvaluation;
}

// ============================================================================
// 1. ACCESS & ROLE GUARD (FAIL-CLOSED)
// ============================================================================

/**
 * Strictly determines whether the current user + workspace profile may open and execute
 * the End-of-Shift Rapid Entry workflow (`ShiftRapidEntryModal`).
 *
 * Allowed ONLY when:
 * - Workspace preset is `CENTRAL_COORDINATOR` (governanceMode `COORDINATOR_DIRECT`)
 * - Active role normalizes to `ADMIN` or `RESPONSABLE_MAINTENANCE`
 */
export function canAccessShiftRapidEntry(
  actorRole: unknown,
  profile: WorkspaceProfile = loadWorkspaceProfile()
): boolean {
  if (!profile) return false;
  if (profile.preset !== 'CENTRAL_COORDINATOR' && profile.governanceMode !== 'COORDINATOR_DIRECT') {
    return false;
  }
  const normalized = normalizeGovernanceRole(actorRole);
  return normalized === 'ADMIN' || normalized === 'RESPONSABLE_MAINTENANCE';
}

// ============================================================================
// 2. LIVE STOCK BALANCE HELPER (USES CANONICAL StockCalculationService)
// ============================================================================

export function getLiveArticleAvailableStock(ref: string): {
  found: boolean;
  stockActuel: number;
  designation: string;
  prixUnitaire: number;
} {
  const cleanRef = String(ref || '').trim();
  if (!cleanRef) {
    return { found: false, stockActuel: 0, designation: '', prixUnitaire: 0 };
  }
  const state = useGmaoStore.getState();
  const article = (state.rawStock || []).find(
    (s) => String(s?.ref || '').trim().toUpperCase() === cleanRef.toUpperCase()
  );
  if (!article) {
    return { found: false, stockActuel: 0, designation: cleanRef, prixUnitaire: 0 };
  }
  const computed = StockCalculationService.calculateStockActuel(
    article as any,
    (state.mouvements || []) as any
  );
  return {
    found: true,
    stockActuel: Number.isFinite(computed) ? computed : Number(article.stockInitial ?? 0),
    designation: String(article.designation || article.ref || cleanRef).trim(),
    prixUnitaire: Number(article.prixUnitaire ?? article.prix ?? 0) || 0,
  };
}

function validateSparesSufficiency(spares: RapidSpareInput[]): string | null {
  const neededByRef = new Map<string, number>();
  for (const sp of spares || []) {
    const cleanRef = String(sp?.ref || '').trim();
    const qty = Math.max(0, Number(sp?.quantite || 0));
    if (!cleanRef || qty <= 0) continue;
    const key = cleanRef.toUpperCase();
    neededByRef.set(key, (neededByRef.get(key) || 0) + qty);
  }
  for (const [refUpper, totalQty] of neededByRef.entries()) {
    const info = getLiveArticleAvailableStock(refUpper);
    if (!info.found) {
      return `Article PDR introuvable dans le stock : ${refUpper}.`;
    }
    if (totalQty > info.stockActuel) {
      return `Stock insuffisant pour ${refUpper} : demandé ${totalQty}, disponible ${info.stockActuel}.`;
    }
  }
  return null;
}

function resolveTargetTechnician(techId: string, techName?: string) {
  const state = useGmaoStore.getState();
  const idClean = String(techId || '').trim();
  const nameClean = String(techName || '').trim();
  const matched = (state.technicians || []).find((t) => {
    if (!t) return false;
    const rec = t as Record<string, unknown>;
    const tId = String(rec.id_technician || rec.id || '').trim().toUpperCase();
    const tName = String(rec.nom || rec.name || '').trim().toUpperCase();
    if (idClean && tId === idClean.toUpperCase()) return true;
    if (nameClean && tName === nameClean.toUpperCase()) return true;
    return false;
  });
  const rec = matched as Record<string, unknown> | undefined;
  return {
    technician: matched || null,
    id: String(rec?.id_technician || rec?.id || idClean).trim(),
    name: String(rec?.nom || rec?.name || nameClean || idClean).trim(),
  };
}

function verifyCoordinatorGate(targetId: string, targetName: string): {
  ok: boolean;
  errorFr?: string;
  actor: ReturnType<typeof resolveActiveActorContext>;
  effectiveRole: string;
} {
  const actor = resolveActiveActorContext();
  const sessionRole = resolveActiveSessionRole();
  const effectiveRole = sessionRole || actor.actorRole;
  if (!canAccessShiftRapidEntry(effectiveRole)) {
    return {
      ok: false,
      errorFr:
        'Accès refusé : la Saisie Rapide Poste est réservée au Coordinateur (RESPONSABLE_MAINTENANCE / ADMIN) en mode Coordinateur Central.',
      actor,
      effectiveRole,
    };
  }
  const proxyPerm = canRecordOnBehalfOf(
    { id: actor.actorId, name: actor.actorName, role: effectiveRole },
    { id: targetId, name: targetName }
  );
  if (!proxyPerm.allowed) {
    return {
      ok: false,
      errorFr: proxyPerm.reason || 'Enregistrement par procuration non autorisé pour ce rôle.',
      actor,
      effectiveRole,
    };
  }
  return { ok: true, actor, effectiveRole };
}

// ============================================================================
// 3. MODE 1 — RAPID CORRECTIVE INTERVENTION (DI -> BT -> CLOTURE / PLANIFIE)
// ============================================================================

export function submitRapidCorrectiveEntry(
  payload: RapidCorrectivePayload
): RapidEntryExecutionResult {
  const machineCode = String(payload.code_machine || '').trim();
  const tech = resolveTargetTechnician(payload.executed_by_id, payload.executed_by_name);
  const anomalie = String(payload.anomalie || '').trim();
  const actionRealisee = String(payload.action_realisee || '').trim();
  const durationMins = Math.max(1, Math.round(Number(payload.temps_intervention_mins || 0)));

  const gate = verifyCoordinatorGate(tech.id, tech.name);
  if (!gate.ok) {
    return { ok: false, mode: 'CORRECTIVE_BT', summaryFr: '', errorFr: gate.errorFr };
  }

  if (!machineCode) {
    return {
      ok: false,
      mode: 'CORRECTIVE_BT',
      summaryFr: '',
      errorFr: 'Sélectionnez une machine active.',
    };
  }
  const state = useGmaoStore.getState();
  const activeMachines = filterActiveMachines(state.machines || []);
  const matchedMachine = activeMachines.find(
    (m) =>
      String(m.id_machine_registered || m.code_machine || '')
        .trim()
        .toUpperCase() === machineCode.toUpperCase()
  );
  if (!matchedMachine) {
    return {
      ok: false,
      mode: 'CORRECTIVE_BT',
      summaryFr: '',
      errorFr: `Machine introuvable ou archivée : ${machineCode}.`,
    };
  }
  if (!tech.id && !tech.name) {
    return {
      ok: false,
      mode: 'CORRECTIVE_BT',
      summaryFr: '',
      errorFr: 'Sélectionnez le technicien exécutant (aucune pré-sélection silencieuse).',
    };
  }
  if (!anomalie && !actionRealisee) {
    return {
      ok: false,
      mode: 'CORRECTIVE_BT',
      summaryFr: '',
      errorFr: "Décrivez l'anomalie ou l'action réalisée.",
    };
  }

  const spares = (payload.pieces_utilisees || [])
    .filter((p) => String(p?.ref || '').trim() && Number(p?.quantite || 0) > 0)
    .map((p) => {
      const info = getLiveArticleAvailableStock(p.ref);
      return {
        ref: String(p.ref).trim(),
        designation: String(p.designation || info.designation || p.ref).trim(),
        quantite: Math.max(1, Math.round(Number(p.quantite))),
        prix_unitaire: Number(p.prix_unitaire ?? info.prixUnitaire) || 0,
      };
    });

  // Pre-validate stock BEFORE creating DI/BT so we never leave orphan work orders
  const sparesError = validateSparesSufficiency(spares);
  if (sparesError) {
    return { ok: false, mode: 'CORRECTIVE_BT', summaryFr: '', errorFr: sparesError };
  }

  const dateYmd = String(payload.date_intervention || new Date().toISOString().slice(0, 10)).slice(
    0,
    10
  );

  // Live HSE compliance check
  const hseEvaluation = evaluateHseComplianceForExecutor({
    technician: tech.technician,
    technicianId: tech.id,
    technicianName: tech.name,
    registryHabilitations: state.technicianHabilitations || [],
    interventionOrTask: {
      type_panne: payload.type_panne,
      anomalie,
      travail_a_faire: actionRealisee,
      requires_loto: Boolean(payload.requires_loto),
    },
    refDateYmd: dateYmd,
  });

  if (!hseEvaluation.compliant) {
    if (!payload.hse_override) {
      return {
        ok: false,
        mode: 'CORRECTIVE_BT',
        summaryFr: '',
        errorFr:
          hseEvaluation.warningFr ||
          'Alerte HSE : cochez la dérogation HSE tracée avec un motif pour enregistrer cette intervention.',
        hseEvaluation,
      };
    }
    if (!canApplyHseOverride(gate.effectiveRole)) {
      return {
        ok: false,
        mode: 'CORRECTIVE_BT',
        summaryFr: '',
        errorFr: 'Votre rôle ne permet pas de valider une dérogation HSE.',
        hseEvaluation,
      };
    }
    if (!String(payload.hse_override_reason || '').trim()) {
      return {
        ok: false,
        mode: 'CORRECTIVE_BT',
        summaryFr: '',
        errorFr: 'Veuillez préciser le motif de dérogation HSE pour la traçabilité audit.',
        hseEvaluation,
      };
    }
  }

  // Step 1: Create DI via canonical store handler
  const createdDi = state.handleAddDemandeIntervention({
    code_machine: String(
      matchedMachine.id_machine_registered || matchedMachine.code_machine || machineCode
    ),
    id_machine_registered: String(matchedMachine.id_machine_registered || machineCode),
    nom_machine: String(matchedMachine.designation || machineCode),
    zone: String(matchedMachine.id_zone_default || ''),
    id_zone: String(matchedMachine.id_zone_default || ''),
    type_panne: payload.type_panne || 'MECANIQUE',
    priorite: payload.priorite || 'MOYENNE',
    anomalie: anomalie || actionRealisee,
    travail_a_faire: actionRealisee || anomalie,
    intervenant: tech.name,
    technicien_matricule: tech.id,
    executed_by_id: tech.id,
    executed_by_name: tech.name,
    co_executors: payload.co_executors,
    requires_loto: Boolean(payload.requires_loto),
    demande_date: dateYmd,
    date_demande: dateYmd,
  });

  if (!createdDi || !createdDi.id) {
    return {
      ok: false,
      mode: 'CORRECTIVE_BT',
      summaryFr: '',
      errorFr: 'Impossible de créer la Demande d’Intervention (vérifiez les droits ou la machine).',
    };
  }

  // Step 2: Convert DI -> BT (respecting LOTO FSM: BT_PLANIFIE if LOTO required, EN_COURS otherwise)
  const convertedBt = useGmaoStore.getState().handleConvertToBt(createdDi.id, {
    intervenant: tech.name,
    technicien_matricule: tech.id,
    executed_by_id: tech.id,
    executed_by_name: tech.name,
    co_executors: payload.co_executors,
    requires_loto: Boolean(payload.requires_loto),
    date_debut: dateYmd,
    heure_debut: '08:00',
    statut: payload.requires_loto ? 'BT_PLANIFIE' : 'EN_COURS',
  });

  if (!convertedBt) {
    return {
      ok: false,
      mode: 'CORRECTIVE_BT',
      summaryFr: '',
      errorFr: 'La conversion en Bon de Travail a été refusée par la machine à états.',
    };
  }

  // Safety invariant: NEVER bypass LOTO consignation permit on rapid closure!
  if (payload.requires_loto) {
    return {
      ok: true,
      mode: 'CORRECTIVE_BT',
      recordId: convertedBt.id,
      displayCode: convertedBt.num_bt || convertedBt.id,
      deferredForLoto: true,
      hseEvaluation,
      summaryFr: `${convertedBt.num_bt || convertedBt.id} planifié (LOTO requis) • ${tech.name} • ${machineCode}`,
    };
  }

  // Compute deterministic end time from 08:00 + durationMins for clean display
  const totalEndMins = 8 * 60 + durationMins;
  const endHour = Math.min(23, Math.floor(totalEndMins / 60));
  const endMin = totalEndMins % 60;
  const heureFin = `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}`;

  // Step 3: Close BT atomically (deducts PDR stock, computes TCO, emits Dual Attribution + Audit)
  const closedBt = useGmaoStore.getState().handleClotureIntervention(convertedBt.id!, {
    intervenant: tech.name,
    technicien_matricule: tech.id,
    executed_by_id: tech.id,
    executed_by_name: tech.name,
    co_executors: payload.co_executors,
    action_realisee: actionRealisee || anomalie,
    date_debut: dateYmd,
    heure_debut: '08:00',
    date_fin: dateYmd,
    heure_fin: heureFin,
    temps_intervention_mins: durationMins,
    arret_machine: payload.arret_machine ? 'OUI' : 'NON',
    temps_arret_minutes: payload.arret_machine
      ? Math.max(0, Math.round(Number(payload.temps_arret_minutes ?? durationMins)))
      : 0,
    pieces_utilisees: spares,
    ...(payload.hse_override
      ? {
          hse_override: true,
          hse_override_reason: String(payload.hse_override_reason || '').trim(),
        }
      : {}),
  });

  if (!closedBt) {
    return {
      ok: false,
      mode: 'CORRECTIVE_BT',
      summaryFr: '',
      errorFr: 'La clôture du Bon de Travail a échoué (vérifiez le stock PDR ou les règles métier).',
    };
  }

  const coSuffix =
    Array.isArray(closedBt.co_executors) && closedBt.co_executors.length > 0
      ? ` (+${closedBt.co_executors.length})`
      : '';
  return {
    ok: true,
    mode: 'CORRECTIVE_BT',
    recordId: closedBt.id,
    displayCode: closedBt.num_bt || closedBt.id,
    hseEvaluation,
    summaryFr: `${closedBt.num_bt || closedBt.id} clôturé • ${tech.name}${coSuffix} • ${machineCode} (${durationMins} min)`,
  };
}

// ============================================================================
// 4. MODE 2 — RAPID PREVENTIVE EXECUTION (`handleMarkTaskDone`)
// ============================================================================

export function submitRapidPreventiveEntry(
  payload: RapidPreventivePayload
): RapidEntryExecutionResult {
  const taskId = String(payload.taskId || '').trim();
  const tech = resolveTargetTechnician(payload.executed_by_id, payload.executed_by_name);
  const durationMinutes = Math.max(1, Math.round(Number(payload.durationMinutes || 30)));

  const gate = verifyCoordinatorGate(tech.id, tech.name);
  if (!gate.ok) {
    return { ok: false, mode: 'PREVENTIVE_PM', summaryFr: '', errorFr: gate.errorFr };
  }

  if (!taskId) {
    return {
      ok: false,
      mode: 'PREVENTIVE_PM',
      summaryFr: '',
      errorFr: 'Sélectionnez une tâche préventive ouverte.',
    };
  }
  if (!tech.id && !tech.name) {
    return {
      ok: false,
      mode: 'PREVENTIVE_PM',
      summaryFr: '',
      errorFr: 'Sélectionnez le technicien exécutant.',
    };
  }

  const state = useGmaoStore.getState();
  const targetTask = (state.preventiveTasks || []).find((t) => String(t.id) === taskId);
  if (!targetTask) {
    return {
      ok: false,
      mode: 'PREVENTIVE_PM',
      summaryFr: '',
      errorFr: `Tâche préventive introuvable : ${taskId}.`,
    };
  }

  const spares = (payload.sparesUsed || [])
    .filter((p) => String(p?.ref || '').trim() && Number(p?.quantite || 0) > 0)
    .map((p) => {
      const info = getLiveArticleAvailableStock(p.ref);
      return {
        ref: String(p.ref).trim(),
        designation: String(p.designation || info.designation || p.ref).trim(),
        qty: Math.max(1, Math.round(Number(p.quantite))),
        quantite: Math.max(1, Math.round(Number(p.quantite))),
        unitPrice: Number(p.prix_unitaire ?? info.prixUnitaire) || 0,
      };
    });

  const sparesError = validateSparesSufficiency(spares);
  if (sparesError) {
    return { ok: false, mode: 'PREVENTIVE_PM', summaryFr: '', errorFr: sparesError };
  }

  const dateYmd = String(payload.date_realisation || new Date().toISOString().slice(0, 10)).slice(
    0,
    10
  );

  const hseEvaluation = evaluateHseComplianceForExecutor({
    technician: tech.technician,
    technicianId: tech.id,
    technicianName: tech.name,
    registryHabilitations: state.technicianHabilitations || [],
    interventionOrTask: {
      consigne: String(targetTask.consigne || ''),
      description: String(targetTask.type_intervention || targetTask.description || ''),
      requires_loto: Boolean((targetTask as any)?.requires_loto),
      required_habilitations: (targetTask as any)?.required_habilitations,
    },
    refDateYmd: dateYmd,
  });

  if (!hseEvaluation.compliant) {
    if (!payload.hse_override) {
      return {
        ok: false,
        mode: 'PREVENTIVE_PM',
        summaryFr: '',
        errorFr:
          hseEvaluation.warningFr ||
          'Alerte HSE : cochez la dérogation HSE tracée avec un motif pour valider cette tâche préventive.',
        hseEvaluation,
      };
    }
    if (!canApplyHseOverride(gate.effectiveRole)) {
      return {
        ok: false,
        mode: 'PREVENTIVE_PM',
        summaryFr: '',
        errorFr: 'Votre rôle ne permet pas de valider une dérogation HSE.',
        hseEvaluation,
      };
    }
    if (!String(payload.hse_override_reason || '').trim()) {
      return {
        ok: false,
        mode: 'PREVENTIVE_PM',
        summaryFr: '',
        errorFr: 'Veuillez préciser le motif de dérogation HSE pour la traçabilité audit.',
        hseEvaluation,
      };
    }
  }

  const exec = useGmaoStore.getState().handleMarkTaskDone(taskId, {
    technicien: tech.name,
    id_technician: tech.id,
    executed_by_id: tech.id,
    executed_by_name: tech.name,
    co_executors: payload.co_executors,
    durationMinutes,
    date_realisation: dateYmd,
    observations: String(payload.observations || '').trim(),
    ...(payload.compteur_releve && payload.compteur_releve > 0
      ? { compteur_releve: Number(payload.compteur_releve) }
      : {}),
    sparesUsed: spares,
    ...(payload.hasAnomaly
      ? {
          hasAnomaly: true,
          createFollowUpDi: true,
          followUpDiAnomalie:
            String(payload.followUpDiAnomalie || payload.observations || '').trim() ||
            `Anomalie détectée lors du préventif ${targetTask.code || taskId}`,
        }
      : {}),
    ...(payload.hse_override
      ? {
          hse_override: true,
          hse_override_reason: String(payload.hse_override_reason || '').trim(),
        }
      : {}),
  }) as Record<string, any> | undefined;

  if (!exec) {
    return {
      ok: false,
      mode: 'PREVENTIVE_PM',
      summaryFr: '',
      errorFr: 'Impossible de valider cette exécution préventive (vérifiez le stock ou les droits).',
    };
  }

  const codeLabel = String(targetTask.code || exec.id || taskId);
  const coSuffix =
    Array.isArray(exec.co_executors) && exec.co_executors.length > 0
      ? ` (+${exec.co_executors.length})`
      : '';
  return {
    ok: true,
    mode: 'PREVENTIVE_PM',
    recordId: String(exec.id || taskId),
    displayCode: codeLabel,
    hseEvaluation,
    summaryFr: `PM ${codeLabel} exécutée • ${tech.name}${coSuffix} • ${targetTask.id_machine || ''} (${durationMinutes} min)`,
  };
}

// ============================================================================
// 5. MODE 3 — RAPID PROXY STOCK SORTIE (ANTI-GAMING + DIRECT APPROVAL)
// ============================================================================

export function submitRapidStockSortieEntry(
  payload: RapidStockSortiePayload
): RapidEntryExecutionResult {
  const tech = resolveTargetTechnician(payload.executed_by_id, payload.executed_by_name);
  const articleRef = String(payload.ref || '').trim();
  const quantite = Math.max(1, Math.round(Number(payload.quantite || 0)));

  const gate = verifyCoordinatorGate(tech.id, tech.name);
  if (!gate.ok) {
    return { ok: false, mode: 'STOCK_SORTIE', summaryFr: '', errorFr: gate.errorFr };
  }

  if (!tech.id && !tech.name) {
    return {
      ok: false,
      mode: 'STOCK_SORTIE',
      summaryFr: '',
      errorFr: 'Sélectionnez le technicien bénéficiaire de la pièce.',
    };
  }
  if (!articleRef) {
    return {
      ok: false,
      mode: 'STOCK_SORTIE',
      summaryFr: '',
      errorFr: 'Sélectionnez un article PDR.',
    };
  }

  const stockInfo = getLiveArticleAvailableStock(articleRef);
  if (!stockInfo.found) {
    return {
      ok: false,
      mode: 'STOCK_SORTIE',
      summaryFr: '',
      errorFr: `Article PDR introuvable : ${articleRef}.`,
    };
  }
  if (quantite > stockInfo.stockActuel) {
    return {
      ok: false,
      mode: 'STOCK_SORTIE',
      summaryFr: '',
      errorFr: `Stock insuffisant pour ${articleRef} : demandé ${quantite}, disponible ${stockInfo.stockActuel}.`,
    };
  }

  // Enforce Phase 3 Anti-Gaming linkage proactively before creating demand
  const isProxy =
    tech.id.toUpperCase() !== gate.actor.actorId.toUpperCase() &&
    tech.name.toUpperCase() !== gate.actor.actorName.toUpperCase();
  const linkageCheck = validateProxySortieLinkage({
    entryChannel: isProxy ? 'COORDINATOR_PROXY' : 'DIRECT_SELF',
    btRef: payload.source_bt_id,
    pmTaskId: payload.source_preventive_task_id,
    unlinkedReason: payload.unlinked_reason,
  });
  if (!linkageCheck.valid) {
    return {
      ok: false,
      mode: 'STOCK_SORTIE',
      summaryFr: '',
      errorFr: linkageCheck.errorMessage,
    };
  }

  const dateYmd = String(payload.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const state = useGmaoStore.getState();

  const demand = state.handleSubmitSortieDemand({
    code_bon_tech: `BS-SHIFT-${Date.now().toString().slice(-5)}`,
    type: 'Sortie Interne',
    date: dateYmd,
    technicien: tech.name,
    id_technician: tech.id,
    executed_by_id: tech.id,
    executed_by_name: tech.name,
    id_machine_registered: String(payload.id_machine_registered || '').trim() || undefined,
    id_zone: String(payload.id_zone || '').trim() || undefined,
    ...(payload.source_bt_id ? { id_bt: payload.source_bt_id, source_bt_id: payload.source_bt_id } : {}),
    ...(payload.source_preventive_task_id
      ? { source_preventive_task_id: payload.source_preventive_task_id }
      : {}),
    ...(linkageCheck.normalizedReason ? { unlinked_reason: linkageCheck.normalizedReason } : {}),
    notes: String(payload.notes || '').trim(),
    items: [
      {
        ref: articleRef,
        designation: stockInfo.designation,
        quantite,
        prix_unitaire: stockInfo.prixUnitaire,
      },
    ],
  });

  if (!demand) {
    return {
      ok: false,
      mode: 'STOCK_SORTIE',
      summaryFr: '',
      errorFr:
        'Sortie PDR refusée : vérifiez la liaison BT/PM ou le motif justifié (Anti-Gaming).',
    };
  }

  // Approve immediately under COORDINATOR_DIRECT so physical stock movement is recorded atomically
  const approved = useGmaoStore.getState().handleReviewSortieDemandValidation(demand.id, {
    decision: 'APPROVED',
    code_bon_magasin: demand.code_bon_tech,
  });

  if (!approved) {
    return {
      ok: false,
      mode: 'STOCK_SORTIE',
      recordId: demand.id,
      displayCode: demand.code_bon_tech,
      summaryFr: '',
      errorFr:
        'La demande de sortie a été enregistrée en attente mais la validation directe a été refusée.',
    };
  }

  const linkLabel =
    payload.source_bt_id ||
    payload.source_preventive_task_id ||
    (linkageCheck.normalizedReason ? `Motif: ${linkageCheck.normalizedReason}` : 'Direct');

  return {
    ok: true,
    mode: 'STOCK_SORTIE',
    recordId: approved.id,
    displayCode: approved.code_bon_tech,
    summaryFr: `${approved.code_bon_tech} validé • -${quantite} × ${articleRef} • ${tech.name} (${linkLabel})`,
  };
}
