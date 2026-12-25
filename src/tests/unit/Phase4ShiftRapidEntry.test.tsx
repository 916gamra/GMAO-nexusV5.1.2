import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  canAccessShiftRapidEntry,
  getLiveArticleAvailableStock,
  submitRapidCorrectiveEntry,
  submitRapidPreventiveEntry,
  submitRapidStockSortieEntry,
} from '../../application/services/shiftRapidEntryService';
import { useGmaoStore } from '../../store/useGmaoStore';
import { SecurityService } from '../../core/security/SecurityService';
import { applyWorkspacePreset, loadWorkspaceProfile } from '../../core/workspace/workspaceProfile';
import { I18nProvider } from '../../i18n/I18nContext';
import Header from '../../presentation/components/layout/Header';
import ShiftRapidEntryModal from '../../presentation/components/coordinator/ShiftRapidEntryModal';

function setSessionUser(user: { id: string; name: string; username?: string; role: string } | null) {
  if (!user) {
    sessionStorage.removeItem('gmao_session_v2');
    return;
  }
  SecurityService.saveSessionSecure('gmao_session_v2', {
    payload: {
      userId: user.id,
      id: user.id,
      name: user.name,
      nom: user.name,
      username: user.username || user.id,
      role: user.role,
    },
  });
}

function setNativeSelectValue(el: HTMLSelectElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  descriptor?.set?.call(el, value);
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function setNativeInputValue(el: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  descriptor?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Phase 4 — End-of-Shift Rapid Proxy Entry (ShiftRapidEntryModal & Service)', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    applyWorkspacePreset('CENTRAL_COORDINATOR');

    setSessionUser({
      id: 'USR-COORD',
      name: 'Rachid Coordinateur',
      username: 'coord_rachid',
      role: 'RESPONSABLE_MAINTENANCE',
    });

    useGmaoStore.setState({
      auditEvents: [],
      mouvements: [],
      sortieDemands: [],
      correctiveInterventions: [],
      preventiveTasks: [
        {
          id: 'PM-SHIFT-01',
          code: 'PM-MCH01-GRAISS',
          id_machine: 'MCH-01',
          id_zone: 'Z-01',
          type_intervention: 'Graissage mensuel',
          consigne: 'Vérifier pression et graisser les paliers',
          frequence: 'Mensuelle',
          etat: 'Planifiée',
          prochaine_echeance: '2026-05-01',
          validation_status: 'VALIDATED',
        } as any,
      ],
      preventiveExecutions: [],
      technicianHabilitations: [
        {
          id: 'HAB-TECH01-BR',
          technicianId: 'TECH-01',
          technicianName: 'Karim Terrain',
          code: 'BR',
          label: 'Intervention BT générale',
          issuedDate: '2022-01-01',
          expiryDate: '2024-12-31', // Expired!
          createdBy: 'ADMIN',
          createdAt: '2022-01-01T00:00:00Z',
          updatedAt: '2022-01-01T00:00:00Z',
        } as any,
      ],
      rawStock: [
        {
          ref: 'PDR-6205',
          designation: 'Roulement SKF 6205-2RS',
          stockInitial: 10,
          prixUnitaire: 120,
          seuil: 2,
          is_active: true,
        } as any,
      ],
      machines: [
        {
          id_machine_registered: 'MCH-01',
          code_machine: 'MCH-01',
          designation: 'Presse Hydraulique 01',
          id_zone_default: 'Z-01',
          status: 'ACTIVE',
        } as any,
        {
          id_machine_registered: 'MCH-OLD',
          code_machine: 'MCH-OLD',
          designation: 'Ancienne Presse',
          id_zone_default: 'Z-01',
          status: 'ARCHIVEE',
        } as any,
      ],
      technicians: [
        {
          id_technician: 'TECH-01',
          id: 'TECH-01',
          nom: 'Karim Terrain',
          specialite: 'Électromécanique',
          id_zone: 'Z-01',
          is_active: true,
        } as any,
        {
          id_technician: 'TECH-02',
          id: 'TECH-02',
          nom: 'Nadia Atelier',
          specialite: 'Mécanique',
          id_zone: 'Z-01',
          is_active: true,
        } as any,
      ],
    });
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
      container = null;
    }
    vi.restoreAllMocks();
  });

  // =========================================================================
  // 1. ACCESS MATRIX (FAIL-CLOSED)
  // =========================================================================
  it('enforces strict fail-closed access matrix for canAccessShiftRapidEntry', () => {
    const coordProfile = applyWorkspacePreset('CENTRAL_COORDINATOR').profile;
    expect(canAccessShiftRapidEntry('RESPONSABLE_MAINTENANCE', coordProfile)).toBe(true);
    expect(canAccessShiftRapidEntry('RESPONSABLE', coordProfile)).toBe(true);
    expect(canAccessShiftRapidEntry('ADMIN', coordProfile)).toBe(true);

    // Non-coordinator roles MUST be denied even in CENTRAL_COORDINATOR
    expect(canAccessShiftRapidEntry('TECHNICIEN', coordProfile)).toBe(false);
    expect(canAccessShiftRapidEntry('OPERATEUR', coordProfile)).toBe(false);
    expect(canAccessShiftRapidEntry('RESPONSABLE_MAGASIN', coordProfile)).toBe(false);
    expect(canAccessShiftRapidEntry('VIEWER', coordProfile)).toBe(false);
    expect(canAccessShiftRapidEntry('', coordProfile)).toBe(false);
    expect(canAccessShiftRapidEntry(null, coordProfile)).toBe(false);

    // Non-CENTRAL_COORDINATOR presets MUST be denied even for ADMIN / RESPONSABLE_MAINTENANCE
    const teamProfile = applyWorkspacePreset('TEAM_FULL').profile;
    expect(canAccessShiftRapidEntry('ADMIN', teamProfile)).toBe(false);
    expect(canAccessShiftRapidEntry('RESPONSABLE_MAINTENANCE', teamProfile)).toBe(false);

    const soloProfile = applyWorkspacePreset('SOLO_EXPERT').profile;
    expect(canAccessShiftRapidEntry('ADMIN', soloProfile)).toBe(false);
    expect(canAccessShiftRapidEntry('RESPONSABLE_MAINTENANCE', soloProfile)).toBe(false);

    // Restore CENTRAL_COORDINATOR
    applyWorkspacePreset('CENTRAL_COORDINATOR');
    expect(loadWorkspaceProfile().preset).toBe('CENTRAL_COORDINATOR');
  });

  // =========================================================================
  // 2. RAPID CORRECTIVE BT ORCHESTRATION
  // =========================================================================
  it('closes a rapid corrective BT atomically with Dual Attribution, co-executor, and PDR stock deduction', () => {
    const res = submitRapidCorrectiveEntry({
      code_machine: 'MCH-01',
      executed_by_id: 'TECH-01',
      co_executors: [{ id: 'TECH-02', name: 'Nadia Atelier' }],
      type_panne: 'MECANIQUE',
      priorite: 'HAUTE',
      anomalie: 'Bruit roulement arbre',
      action_realisee: 'Remplacement roulement SKF 6205',
      temps_intervention_mins: 60,
      arret_machine: true,
      temps_arret_minutes: 45,
      date_intervention: '2026-04-20',
      pieces_utilisees: [{ ref: 'PDR-6205', quantite: 2 }],
    });

    expect(res.ok).toBe(true);
    expect(res.mode).toBe('CORRECTIVE_BT');
    expect(res.deferredForLoto).toBeUndefined();

    const state = useGmaoStore.getState();
    expect(state.correctiveInterventions).toHaveLength(1);
    const bt = state.correctiveInterventions[0];
    expect(bt.statut).toBe('CLOTURE');
    expect(bt.recorded_by_id).toBe('USR-COORD');
    expect(bt.executed_by_id).toBe('TECH-01');
    expect(bt.executed_by_name).toBe('Karim Terrain');
    expect(bt.entry_channel).toBe('COORDINATOR_PROXY');
    expect(bt.co_executors).toHaveLength(1);
    expect(bt.co_executors?.[0].id).toBe('TECH-02');

    // Canonical stock deduction (10 - 2 = 8) via IMouvement
    expect(getLiveArticleAvailableStock('PDR-6205').stockActuel).toBe(8);
    expect(state.mouvements.some((m) => m.ref === 'PDR-6205' && Number(m.quantite) === 2)).toBe(true);

    // Audit trail contains COORDINATOR_DIRECT_EXECUTION
    expect(state.auditEvents.some((e) => e.actionType === 'COORDINATOR_DIRECT_EXECUTION')).toBe(
      true
    );
  });

  it('pre-validates PDR stock BEFORE creating DI/BT so insufficient stock leaves zero orphan BTs', () => {
    const res = submitRapidCorrectiveEntry({
      code_machine: 'MCH-01',
      executed_by_id: 'TECH-01',
      type_panne: 'MECANIQUE',
      anomalie: 'Fuite palier',
      action_realisee: 'Remplacement multiple',
      temps_intervention_mins: 30,
      pieces_utilisees: [{ ref: 'PDR-6205', quantite: 99 }], // only 10 available
    });

    expect(res.ok).toBe(false);
    expect(res.errorFr).toMatch(/Stock insuffisant/i);
    expect(useGmaoStore.getState().correctiveInterventions).toHaveLength(0);
    expect(getLiveArticleAvailableStock('PDR-6205').stockActuel).toBe(10);
  });

  it('never bypasses LOTO consignation permit — stops cleanly at BT_PLANIFIE when requires_loto is true', () => {
    const res = submitRapidCorrectiveEntry({
      code_machine: 'MCH-01',
      executed_by_id: 'TECH-02',
      type_panne: 'MECANIQUE',
      anomalie: 'Intervention organe interne',
      action_realisee: 'Consignation requise avant démontage',
      temps_intervention_mins: 45,
      requires_loto: true,
      date_intervention: '2026-04-20',
      hse_override: true,
      hse_override_reason: 'Planification en attente permis LOTO BC',
    });

    expect(res.ok).toBe(true);
    expect(res.deferredForLoto).toBe(true);
    const bt = useGmaoStore.getState().correctiveInterventions[0];
    expect(bt.statut).toBe('BT_PLANIFIE');
    expect(bt.requires_loto).toBe(true);
  });

  it('blocks electrical corrective entry when executor BR habilitation is expired, and audits HSE override', () => {
    const blocked = submitRapidCorrectiveEntry({
      code_machine: 'MCH-01',
      executed_by_id: 'TECH-01',
      type_panne: 'ELECTRIQUE',
      anomalie: 'Défaut variateur armoire principale',
      action_realisee: 'Réarmement et serrage bornes',
      temps_intervention_mins: 30,
      date_intervention: '2026-04-20',
    });

    expect(blocked.ok).toBe(false);
    expect(blocked.hseEvaluation?.compliant).toBe(false);
    expect(useGmaoStore.getState().correctiveInterventions).toHaveLength(0);

    // With explicit HSE override + reason -> succeeds and logs HSE_HABILITATION_OVERRIDE
    const overridden = submitRapidCorrectiveEntry({
      code_machine: 'MCH-01',
      executed_by_id: 'TECH-01',
      type_panne: 'ELECTRIQUE',
      anomalie: 'Défaut variateur armoire principale',
      action_realisee: 'Réarmement sous supervision chef électrique',
      temps_intervention_mins: 30,
      date_intervention: '2026-04-20',
      hse_override: true,
      hse_override_reason: 'Supervision directe chef électrique — recyclage BR prévu',
    });

    expect(overridden.ok).toBe(true);
    expect(
      useGmaoStore.getState().auditEvents.some((e) => e.actionType === 'HSE_HABILITATION_OVERRIDE')
    ).toBe(true);
  });

  it('rejects empty executor, archived machine, and non-coordinator role', () => {
    const emptyExec = submitRapidCorrectiveEntry({
      code_machine: 'MCH-01',
      executed_by_id: '',
      type_panne: 'MECANIQUE',
      anomalie: 'Test',
      action_realisee: 'Test',
      temps_intervention_mins: 15,
    });
    expect(emptyExec.ok).toBe(false);

    const archived = submitRapidCorrectiveEntry({
      code_machine: 'MCH-OLD',
      executed_by_id: 'TECH-01',
      type_panne: 'MECANIQUE',
      anomalie: 'Test',
      action_realisee: 'Test',
      temps_intervention_mins: 15,
    });
    expect(archived.ok).toBe(false);
    expect(archived.errorFr).toMatch(/archiv/i);

    setSessionUser({
      id: 'TECH-01',
      name: 'Karim Terrain',
      role: 'TECHNICIEN',
    });
    const forbidden = submitRapidCorrectiveEntry({
      code_machine: 'MCH-01',
      executed_by_id: 'TECH-02',
      type_panne: 'MECANIQUE',
      anomalie: 'Test',
      action_realisee: 'Test',
      temps_intervention_mins: 15,
    });
    expect(forbidden.ok).toBe(false);
    expect(forbidden.errorFr).toMatch(/Accès refusé/i);
  });

  // =========================================================================
  // 3. RAPID PREVENTIVE EXECUTION
  // =========================================================================
  it('validates rapid preventive execution with Dual Attribution, spares deduction, and follow-up DI', () => {
    const res = submitRapidPreventiveEntry({
      taskId: 'PM-SHIFT-01',
      executed_by_id: 'TECH-02',
      co_executors: [{ id: 'TECH-01', name: 'Karim Terrain' }],
      durationMinutes: 45,
      date_realisation: '2026-04-20',
      compteur_releve: 14500,
      observations: 'Graissage OK, léger jeu détecté sur guide',
      sparesUsed: [{ ref: 'PDR-6205', quantite: 1 }],
      hasAnomaly: true,
      followUpDiAnomalie: 'Jeu guide supérieur à planifier',
    });

    expect(res.ok).toBe(true);
    expect(res.mode).toBe('PREVENTIVE_PM');

    const state = useGmaoStore.getState();
    expect(state.preventiveExecutions).toHaveLength(1);
    const exec = state.preventiveExecutions[0];
    expect(exec.recorded_by_id).toBe('USR-COORD');
    expect(exec.executed_by_id).toBe('TECH-02');
    expect(exec.entry_channel).toBe('COORDINATOR_PROXY');
    expect(getLiveArticleAvailableStock('PDR-6205').stockActuel).toBe(9);
    // Follow-up corrective DI created
    expect(state.correctiveInterventions.length).toBeGreaterThanOrEqual(1);
  });

  // =========================================================================
  // 4. RAPID STOCK SORTIE (ANTI-GAMING + DIRECT APPROVAL)
  // =========================================================================
  it('enforces Anti-Gaming linkage on rapid proxy stock sorties and deducts stock directly when justified', () => {
    // Unlinked proxy sortie WITHOUT BT/PM or reason -> REJECTED!
    const rejected = submitRapidStockSortieEntry({
      executed_by_id: 'TECH-01',
      id_machine_registered: 'MCH-01',
      ref: 'PDR-6205',
      quantite: 2,
      date: '2026-04-20',
    });
    expect(rejected.ok).toBe(false);
    expect(getLiveArticleAvailableStock('PDR-6205').stockActuel).toBe(10);

    // Justified WORKSHOP_CONSUMABLE proxy sortie -> APPROVED directly + audited
    const approved = submitRapidStockSortieEntry({
      executed_by_id: 'TECH-01',
      id_machine_registered: 'MCH-01',
      ref: 'PDR-6205',
      quantite: 3,
      date: '2026-04-20',
      unlinked_reason: 'WORKSHOP_CONSUMABLE',
      notes: 'Consommable atelier fin de poste',
    });
    expect(approved.ok).toBe(true);
    expect(approved.mode).toBe('STOCK_SORTIE');
    expect(getLiveArticleAvailableStock('PDR-6205').stockActuel).toBe(7);

    const state = useGmaoStore.getState();
    const demand = state.sortieDemands[0];
    expect(demand.validation_status).toBe('APPROVED');
    expect(demand.recorded_by_id).toBe('USR-COORD');
    expect(demand.executed_by_id).toBe('TECH-01');
    expect(demand.entry_channel).toBe('COORDINATOR_PROXY');
    expect(state.auditEvents.some((e) => e.actionType === 'PROXY_UNLINKED_SORTIE')).toBe(true);
  });

  // =========================================================================
  // 5. UI — HEADER TRIGGER & SHIFT RAPID ENTRY MODAL INTERACTION
  // =========================================================================
  it('renders Header trigger ONLY for RESPONSABLE_MAINTENANCE / ADMIN in CENTRAL_COORDINATOR', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    const onOpen = vi.fn();

    // Case A: RESPONSABLE_MAINTENANCE + CENTRAL_COORDINATOR -> visible & clickable
    act(() => {
      root!.render(
        <I18nProvider>
          <Header
            currentTab="dashboard"
            setCurrentTab={vi.fn()}
            counts={{}}
            currentUser={{ id: 'USR-COORD', name: 'Rachid Coordinateur', role: 'RESPONSABLE_MAINTENANCE' }}
            onOpenShiftRapidEntry={onOpen}
          />
        </I18nProvider>
      );
    });
    const btn = container.querySelector('[data-testid="header-shift-rapid-entry-btn"]') as HTMLButtonElement | null;
    expect(btn).not.toBeNull();
    act(() => {
      btn!.click();
    });
    expect(onOpen).toHaveBeenCalledTimes(1);

    // Case B: TECHNICIEN in CENTRAL_COORDINATOR -> hidden
    act(() => {
      root!.render(
        <I18nProvider>
          <Header
            currentTab="dashboard"
            setCurrentTab={vi.fn()}
            counts={{}}
            currentUser={{ id: 'TECH-01', name: 'Karim Terrain', role: 'TECHNICIEN' }}
            onOpenShiftRapidEntry={onOpen}
          />
        </I18nProvider>
      );
    });
    expect(container.querySelector('[data-testid="header-shift-rapid-entry-btn"]')).toBeNull();

    // Case C: RESPONSABLE_MAINTENANCE in TEAM_FULL -> hidden
    applyWorkspacePreset('TEAM_FULL');
    act(() => {
      root!.render(
        <I18nProvider>
          <Header
            currentTab="dashboard"
            setCurrentTab={vi.fn()}
            counts={{}}
            currentUser={{ id: 'USR-COORD', name: 'Rachid Coordinateur', role: 'RESPONSABLE_MAINTENANCE' }}
            onOpenShiftRapidEntry={onOpen}
          />
        </I18nProvider>
      );
    });
    expect(container.querySelector('[data-testid="header-shift-rapid-entry-btn"]')).toBeNull();
  });

  it('starts ShiftRapidEntryModal with empty executor, displays live HSE warning, and logs batch entry on Enregistrer & Suivant', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    const onClose = vi.fn();
    const showToast = vi.fn();

    act(() => {
      root!.render(
        <ShiftRapidEntryModal isOpen={true} onClose={onClose} showToast={showToast} />
      );
    });

    const executorSelect = container.querySelector(
      '[data-testid="shift-rapid-executor"]'
    ) as HTMLSelectElement;
    expect(executorSelect).not.toBeNull();
    // Zero silent pre-selection!
    expect(executorSelect.value).toBe('');

    // Select TECH-01 (expired BR) + ELECTRIQUE -> live HSE warning banner appears immediately
    const typePanneSelect = container.querySelector(
      '[data-testid="shift-rapid-type-panne"]'
    ) as HTMLSelectElement;
    act(() => {
      setNativeSelectValue(executorSelect, 'TECH-01');
      setNativeSelectValue(typePanneSelect, 'ELECTRIQUE');
    });
    expect(container.querySelector('[data-testid="shift-rapid-hse-warning"]')).not.toBeNull();

    // Switch to MECANIQUE (compliant), fill machine + anomalie + action, submit "Enregistrer & Suivant"
    const machineSelect = container.querySelector(
      '[data-testid="shift-rapid-machine"]'
    ) as HTMLSelectElement;
    const anomalieInput = container.querySelector(
      '[data-testid="shift-rapid-anomalie"]'
    ) as HTMLInputElement;
    const actionInput = container.querySelector(
      '[data-testid="shift-rapid-action"]'
    ) as HTMLInputElement;
    const submitNextBtn = container.querySelector(
      '[data-testid="shift-rapid-submit-next"]'
    ) as HTMLButtonElement;

    act(() => {
      setNativeSelectValue(typePanneSelect, 'MECANIQUE');
      setNativeSelectValue(machineSelect, 'MCH-01');
      setNativeInputValue(anomalieInput, 'Courroie détendue');
      setNativeInputValue(actionInput, 'Retension et contrôle alignement');
    });
    expect(container.querySelector('[data-testid="shift-rapid-hse-warning"]')).toBeNull();

    act(() => {
      submitNextBtn.click();
    });

    // Modal stays open for batch shift entry, session log displays 1 recorded item, executor resets to empty
    expect(onClose).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="shift-rapid-session-log"]')).not.toBeNull();
    expect(executorSelect.value).toBe('');
    expect(useGmaoStore.getState().correctiveInterventions).toHaveLength(1);
    expect(showToast).toHaveBeenCalledTimes(1);
  });
});
