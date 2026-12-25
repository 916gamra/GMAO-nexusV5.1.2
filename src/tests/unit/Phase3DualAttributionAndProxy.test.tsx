import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  canApplyHseOverride,
  canRecordOnBehalfOf,
  computeExecutorMinuteShares,
  evaluateHseComplianceForExecutor,
  resolveDualAttribution,
  validateProxySortieLinkage,
} from '../../core/governance/dualAttributionService';
import {
  computeHistoricalTechnicianHours,
  computeTechnicianShiftWorkload,
} from '../../domain/workforce/workforceCapacityService';
import { useGmaoStore } from '../../store/useGmaoStore';
import { SecurityService } from '../../core/security/SecurityService';
import { applyWorkspacePreset } from '../../core/workspace/workspaceProfile';
import { I18nProvider } from '../../i18n/I18nContext';
import Header from '../../presentation/components/layout/Header';
import SettingsBackupAuditTab from '../../presentation/pages/settings/components/SettingsBackupAuditTab';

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

describe('Phase 3 — Dual Attribution, Proxy Recording Policy, Anti-Gaming & HSE Guard', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    applyWorkspacePreset('CENTRAL_COORDINATOR');

    useGmaoStore.setState({
      auditEvents: [],
      mouvements: [],
      sortieDemands: [],
      correctiveInterventions: [],
      preventiveTasks: [],
      preventiveExecutions: [],
      technicianHabilitations: [],
      rawStock: [
        {
          ref: 'PDR-6205',
          designation: 'Roulement SKF 6205-2RS',
          stockInitial: 20,
          prixUnitaire: 120,
          seuil: 5,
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
      ],
      technicians: [
        {
          id_technician: 'TECH-01',
          id: 'TECH-01',
          nom: 'Karim Terrain',
          specialite: 'Électromécanique',
          id_zone: 'Z-01',
          is_active: true,
          habilitations: ['B2V', 'MECANIQUE'],
        } as any,
        {
          id_technician: 'TECH-02',
          id: 'TECH-02',
          nom: 'Nadia Atelier',
          specialite: 'Mécanique',
          id_zone: 'Z-01',
          is_active: true,
          habilitations: ['MECANIQUE'],
        } as any,
        {
          id_technician: 'USR-COORD',
          id: 'USR-COORD',
          nom: 'Rachid Coordinateur',
          specialite: 'Coordination',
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
    if (container) {
      container.remove();
      container = null;
    }
    sessionStorage.clear();
  });

  // 1. Proxy Recording Role Matrix
  describe('1. canRecordOnBehalfOf full role matrix', () => {
    const targetOther = { id: 'TECH-01', name: 'Karim Terrain' };

    it('allows ADMIN and RESPONSABLE_MAINTENANCE (incl. legacy RESPONSABLE) to record for another technician', () => {
      for (const role of ['ADMIN', 'RESPONSABLE_MAINTENANCE', 'RESPONSABLE']) {
        const res = canRecordOnBehalfOf(
          { id: 'USR-COORD', name: 'Rachid Coordinateur', role },
          targetOther
        );
        expect(res.allowed).toBe(true);
        expect(res.isSelf).toBe(false);
      }
    });

    it('denies TECHNICIEN, OPERATEUR, RESPONSABLE_MAGASIN, VIEWER, and empty role from recording for another technician', () => {
      for (const role of ['TECHNICIEN', 'OPERATEUR', 'RESPONSABLE_MAGASIN', 'VIEWER', '']) {
        const res = canRecordOnBehalfOf(
          { id: 'TECH-02', name: 'Nadia Atelier', role },
          targetOther
        );
        expect(res.allowed).toBe(false);
        expect(res.isSelf).toBe(false);
      }
    });

    it('allows operational field roles to record for themselves (DIRECT_SELF) while denying VIEWER', () => {
      const selfTech = canRecordOnBehalfOf(
        { id: 'TECH-01', name: 'Karim Terrain', role: 'TECHNICIEN' },
        { id: 'TECH-01', name: 'Karim Terrain' }
      );
      expect(selfTech.allowed).toBe(true);
      expect(selfTech.isSelf).toBe(true);

      const viewerSelf = canRecordOnBehalfOf(
        { id: 'USR-VIEW', name: 'Observateur', role: 'VIEWER' },
        { id: 'USR-VIEW', name: 'Observateur' }
      );
      expect(viewerSelf.allowed).toBe(false);
    });
  });

  // 2. Dual Attribution Resolver & Anti-Spoofing
  describe('2. resolveDualAttribution anti-spoofing and co-executors', () => {
    it('stamps recorded_by from authenticated actor, resolves executed_by from roster, and deduplicates co_executors', () => {
      const technicians = useGmaoStore.getState().technicians;
      const result = resolveDualAttribution({
        actor: {
          id: 'USR-COORD',
          name: 'Rachid Coordinateur',
          role: 'RESPONSABLE_MAINTENANCE',
        },
        hasActiveSession: true,
        requestedExecutorName: 'Karim Terrain',
        coExecutors: [
          { id: 'TECH-01', name: 'Karim Terrain', minutes: 30 }, // duplicate of primary -> stripped
          { id: 'TECH-02', name: 'Nadia Atelier', minutes: 45 },
          { id: 'TECH-02', name: 'Nadia Atelier', minutes: 20 }, // duplicate co-executor -> stripped
        ],
        technicians,
      });

      expect(result.allowed).toBe(true);
      expect(result.isProxy).toBe(true);
      expect(result.fields.recorded_by_id).toBe('USR-COORD');
      expect(result.fields.recorded_by_name).toBe('Rachid Coordinateur');
      expect(result.fields.recorded_by_role).toBe('RESPONSABLE_MAINTENANCE');
      expect(result.fields.executed_by_id).toBe('TECH-01');
      expect(result.fields.executed_by_name).toBe('Karim Terrain');
      expect(result.fields.entry_channel).toBe('COORDINATOR_PROXY');
      expect(result.fields.co_executors).toEqual([
        { id: 'TECH-02', name: 'Nadia Atelier', minutes: 45 },
      ]);
    });
  });

  // 3. Corrective & Preventive Slices Integration
  describe('3. Store slices Dual Attribution & Fail-Closed Proxy Guard', () => {
    it('auto-injects Dual Attribution on corrective BT closure + emitted PDR movement and blocks TECHNICIEN proxy submission', () => {
      useGmaoStore.setState({
        correctiveInterventions: [
          {
            id: 'BT-P3-1',
            num_bt: 'BT-2026-301',
            code_machine: 'MCH-01',
            type_panne: 'MECANIQUE',
            anomalie: 'Vibration palier',
            statut: 'EN_COURS',
            action_fermee: 'NON',
            date_debut: '2026-06-10',
            heure_debut: '08:00',
          } as any,
        ],
      });

      // Authenticated TECHNICIEN (Nadia) attempts to submit BT-P3-1 under Karim's identity -> BLOCKED
      setSessionUser({ id: 'TECH-02', name: 'Nadia Atelier', role: 'TECHNICIEN' });
      const blockedSubmit = useGmaoStore.getState().handleSubmitInterventionForValidation('BT-P3-1', {
        intervenant: 'Karim Terrain',
        executed_by_id: 'TECH-01',
        action_realisee: 'Remplacement roulement',
      });
      expect(blockedSubmit).toBeNull();

      // Authenticated RESPONSABLE_MAINTENANCE (Rachid) closes BT directly on behalf of Karim + Nadia co-executor
      setSessionUser({
        id: 'USR-COORD',
        name: 'Rachid Coordinateur',
        role: 'RESPONSABLE_MAINTENANCE',
      });
      const closed = useGmaoStore.getState().handleClotureIntervention('BT-P3-1', {
        intervenant: 'Karim Terrain',
        co_executors: [{ id: 'TECH-02', name: 'Nadia Atelier' }],
        action_realisee: 'Remplacement roulement SKF 6205',
        date_fin: '2026-06-10',
        heure_fin: '10:00',
        temps_intervention_mins: 120,
        pieces_utilisees: [{ ref: 'PDR-6205', designation: 'Roulement SKF 6205-2RS', quantite: 1 }],
      });

      expect(closed).not.toBeNull();
      expect(closed?.recorded_by_id).toBe('USR-COORD');
      expect(closed?.recorded_by_name).toBe('Rachid Coordinateur');
      expect(closed?.recorded_by_role).toBe('RESPONSABLE_MAINTENANCE');
      expect(closed?.executed_by_id).toBe('TECH-01');
      expect(closed?.executed_by_name).toBe('Karim Terrain');
      expect(closed?.entry_channel).toBe('COORDINATOR_PROXY');
      expect(closed?.co_executors).toHaveLength(1);

      const emittedMvt = useGmaoStore.getState().mouvements[0];
      expect(emittedMvt?.recorded_by_name).toBe('Rachid Coordinateur');
      expect(emittedMvt?.executed_by_name).toBe('Karim Terrain');
      expect(emittedMvt?.entry_channel).toBe('COORDINATOR_PROXY');
      expect(emittedMvt?.source_bt_id).toBe('BT-P3-1');
    });

    it('auto-injects Dual Attribution on preventive execution and blocks TECHNICIEN proxy execution', () => {
      useGmaoStore.setState({
        preventiveTasks: [
          {
            id: 'PM-P3-1',
            code: 'PM-001',
            id_machine: 'MCH-01',
            nom_machine: 'Presse Hydraulique 01',
            consigne: 'Graissage général paliers',
            frequence: 'Mensuel',
            etat: 'À faire',
            prochaine_echeance: '2026-06-10',
          } as any,
        ],
      });

      // TECHNICIEN tries to log PM on behalf of another tech -> BLOCKED
      setSessionUser({ id: 'TECH-02', name: 'Nadia Atelier', role: 'TECHNICIEN' });
      const blockedPm = useGmaoStore.getState().handleMarkTaskDone('PM-P3-1', {
        technicien: 'Karim Terrain',
        durationMinutes: 45,
      });
      expect(blockedPm).toBeUndefined();

      // Coordinator logs PM on behalf of Karim -> SUCCEEDS with COORDINATOR_PROXY
      setSessionUser({
        id: 'USR-COORD',
        name: 'Rachid Coordinateur',
        role: 'RESPONSABLE_MAINTENANCE',
      });
      const exec = useGmaoStore.getState().handleMarkTaskDone('PM-P3-1', {
        technicien: 'Karim Terrain',
        durationMinutes: 60,
        co_executors: [{ id: 'TECH-02', name: 'Nadia Atelier' }],
        sparesUsed: [{ ref: 'PDR-6205', designation: 'Roulement SKF 6205-2RS', qty: 1 }],
      }) as Record<string, any> | undefined;

      expect(exec).toBeDefined();
      expect(exec?.recorded_by_name).toBe('Rachid Coordinateur');
      expect(exec?.executed_by_id).toBe('TECH-01');
      expect(exec?.executed_by_name).toBe('Karim Terrain');
      expect(exec?.entry_channel).toBe('COORDINATOR_PROXY');
      expect(exec?.co_executors).toHaveLength(1);

      const mvt = useGmaoStore.getState().mouvements[0];
      expect(mvt?.recorded_by_name).toBe('Rachid Coordinateur');
      expect(mvt?.executed_by_name).toBe('Karim Terrain');
      expect(mvt?.entry_channel).toBe('COORDINATOR_PROXY');
    });
  });

  // 4. Anti-Gaming Proxy Sortie Linkage
  describe('4. Anti-Gaming Proxy Stock Sortie Linkage', () => {
    it('blocks silent untraceable COORDINATOR_PROXY sortie, accepts BT-linked sortie, and audits justified unlinked sortie', () => {
      setSessionUser({
        id: 'USR-COORD',
        name: 'Rachid Coordinateur',
        role: 'RESPONSABLE_MAINTENANCE',
      });

      // Case A: Proxy sortie without BT/PM link AND without unlinked_reason -> BLOCKED
      const blocked = useGmaoStore.getState().handleSubmitSortieDemand({
        code_bon_tech: 'BS-UNLINKED-BAD',
        technicien: 'Karim Terrain',
        items: [{ ref: 'PDR-6205', designation: 'Roulement SKF 6205-2RS', quantite: 1 }],
      });
      expect(blocked).toBeNull();
      expect(useGmaoStore.getState().sortieDemands).toHaveLength(0);

      // Case B: Proxy sortie WITH BT link -> ACCEPTED cleanly without unlinked alarm
      const linked = useGmaoStore.getState().handleSubmitSortieDemand({
        code_bon_tech: 'BS-LINKED-BT',
        technicien: 'Karim Terrain',
        source_bt_id: 'BT-2026-301',
        items: [{ ref: 'PDR-6205', designation: 'Roulement SKF 6205-2RS', quantite: 1 }],
      });
      expect(linked).not.toBeNull();
      expect(linked?.entry_channel).toBe('COORDINATOR_PROXY');
      expect(linked?.source_bt_id).toBe('BT-2026-301');
      expect(linked?.is_unlinked_proxy).toBeUndefined();

      // Case C: Proxy sortie WITHOUT BT/PM link WITH valid unlinked_reason -> ACCEPTED + PROXY_UNLINKED_SORTIE audit
      const justified = useGmaoStore.getState().handleSubmitSortieDemand({
        code_bon_tech: 'BS-CONSUMABLE-01',
        technicien: 'Karim Terrain',
        unlinked_reason: 'WORKSHOP_CONSUMABLE',
        items: [{ ref: 'PDR-6205', designation: 'Roulement SKF 6205-2RS', quantite: 2 }],
      });
      expect(justified).not.toBeNull();
      expect(justified?.is_unlinked_proxy).toBe(true);
      expect(justified?.unlinked_reason).toBe('WORKSHOP_CONSUMABLE');
      expect(justified?.recorded_by_name).toBe('Rachid Coordinateur');
      expect(justified?.executed_by_name).toBe('Karim Terrain');

      const auditEvents = useGmaoStore.getState().auditEvents;
      const unlinkedAudit = auditEvents.find((e) => e.actionType === 'PROXY_UNLINKED_SORTIE');
      expect(unlinkedAudit).toBeDefined();
      expect(unlinkedAudit?.entityId).toBe(justified?.id);
      expect((unlinkedAudit?.after as any)?.unlinked_reason).toBe('WORKSHOP_CONSUMABLE');

      // Direct pure validator check
      expect(
        validateProxySortieLinkage({ entryChannel: 'COORDINATOR_PROXY', unlinkedReason: 'INVALID' }).valid
      ).toBe(false);
    });
  });

  // 5. HSE Habilitation Guard (Warn + Audited Override)
  describe('5. HSE Habilitation Compliance Guard & Audited Override', () => {
    it('flags expired electrical habilitation in registry, allows Coordinator audited override, and blocks TECHNICIEN override', () => {
      // Karim has an EXPIRED electrical habilitation in the regulatory registry
      useGmaoStore.setState({
        technicianHabilitations: [
          {
            id: 'HAB-01',
            technicianId: 'TECH-01',
            technicianName: 'Karim Terrain',
            category: 'ELECTRIQUE',
            code: 'B2V / BR',
            label: 'Habilitation Électrique Basse Tension',
            issuedDate: '2022-01-01',
            expiryDate: '2024-12-31',
            createdBy: 'ADMIN',
            createdAt: '2022-01-01T00:00:00Z',
            updatedAt: '2022-01-01T00:00:00Z',
          },
        ],
        correctiveInterventions: [
          {
            id: 'BT-HSE-1',
            num_bt: 'BT-2026-HSE',
            code_machine: 'MCH-01',
            type_panne: 'ELECTRIQUE',
            anomalie: 'Défaut armoire électrique variateur',
            statut: 'EN_COURS',
            action_fermee: 'NON',
            date_debut: '2026-06-10',
            heure_debut: '08:00',
          } as any,
        ],
      });

      const hseEval = evaluateHseComplianceForExecutor({
        technician: useGmaoStore.getState().technicians[0],
        registryHabilitations: useGmaoStore.getState().technicianHabilitations,
        interventionOrTask: {
          type_panne: 'ELECTRIQUE',
          anomalie: 'Défaut armoire électrique variateur',
        },
        refDateYmd: '2026-06-10',
      });
      expect(hseEval.compliant).toBe(false);
      expect(hseEval.expiredCodes).toContain('BR');
      expect(hseEval.warningFr).toMatch(/expirées/i);

      // TECHNICIEN cannot apply HSE override
      expect(canApplyHseOverride('TECHNICIEN')).toBe(false);
      setSessionUser({ id: 'TECH-01', name: 'Karim Terrain', role: 'TECHNICIEN' });
      const blockedTechOverride = useGmaoStore
        .getState()
        .handleSubmitInterventionForValidation('BT-HSE-1', {
          intervenant: 'Karim Terrain',
          hse_override: true,
          hse_override_reason: 'Test unauthorized',
        });
      expect(blockedTechOverride).toBeNull();

      // RESPONSABLE_MAINTENANCE can record historical BT closure with audited HSE override
      setSessionUser({
        id: 'USR-COORD',
        name: 'Rachid Coordinateur',
        role: 'RESPONSABLE_MAINTENANCE',
      });
      const closedWithOverride = useGmaoStore.getState().handleClotureIntervention('BT-HSE-1', {
        intervenant: 'Karim Terrain',
        action_realisee: 'Remplacement relais thermique sous supervision chef élec',
        date_fin: '2026-06-10',
        heure_fin: '09:30',
        hse_override: true,
        hse_override_reason: 'Recyclage B2V planifié semaine prochaine, supervision active',
      });

      expect(closedWithOverride).not.toBeNull();
      expect(closedWithOverride?.hse_override).toBe(true);
      expect(closedWithOverride?.hse_warning_codes).toContain('BR');

      const hseAudit = useGmaoStore
        .getState()
        .auditEvents.find((e) => e.actionType === 'HSE_HABILITATION_OVERRIDE');
      expect(hseAudit).toBeDefined();
      expect(hseAudit?.entityId).toBe('BT-HSE-1');
      expect((hseAudit?.after as any)?.recorded_by_name).toBe('Rachid Coordinateur');
      expect((hseAudit?.after as any)?.executed_by_name).toBe('Karim Terrain');
    });
  });

  // 6. Workload & Historical Hours Attribution (Zero Double-Counting, Zero Coordinator Credit)
  describe('6. Workload & KPI Hours Attribution', () => {
    it('splits team minutes accurately across co-executors and never credits recorded_by on proxy interventions', () => {
      // Equal split (120 mins across 2 techs -> 60 / 60)
      const equalShares = computeExecutorMinuteShares(120, 'TECH-01', 'Karim Terrain', [
        { id: 'TECH-02', name: 'Nadia Atelier' },
      ]);
      expect(equalShares.reduce((s, x) => s + x.minutes, 0)).toBe(120);
      expect(equalShares.find((x) => x.id === 'TECH-01')?.minutes).toBe(60);
      expect(equalShares.find((x) => x.id === 'TECH-02')?.minutes).toBe(60);

      // Explicit minutes split (120 mins with co-executor 40 -> 80 / 40)
      const explicitShares = computeExecutorMinuteShares(120, 'TECH-01', 'Karim Terrain', [
        { id: 'TECH-02', name: 'Nadia Atelier', minutes: 40 },
      ]);
      expect(explicitShares.find((x) => x.id === 'TECH-01')?.minutes).toBe(80);
      expect(explicitShares.find((x) => x.id === 'TECH-02')?.minutes).toBe(40);

      const technicians = useGmaoStore.getState().technicians;
      const activeBt = {
        id: 'BT-ACTIVE-1',
        statut: 'EN_COURS',
        duree_prevue_mins: 120,
        recorded_by_id: 'USR-COORD',
        recorded_by_name: 'Rachid Coordinateur',
        executed_by_id: 'TECH-01',
        executed_by_name: 'Karim Terrain',
        co_executors: [{ id: 'TECH-02', name: 'Nadia Atelier' }],
        entry_channel: 'COORDINATOR_PROXY',
      } as any;

      const karimLoad = computeTechnicianShiftWorkload({
        technician: technicians[0],
        activeInterventions: [activeBt],
        preventiveTasks: [],
      });
      const nadiaLoad = computeTechnicianShiftWorkload({
        technician: technicians[1],
        activeInterventions: [activeBt],
        preventiveTasks: [],
      });
      const coordLoad = computeTechnicianShiftWorkload({
        technician: technicians[2],
        activeInterventions: [activeBt],
        preventiveTasks: [],
      });

      expect(karimLoad.assignedCorrectiveMinutes).toBe(60);
      expect(nadiaLoad.assignedCorrectiveMinutes).toBe(60);
      expect(coordLoad.assignedCorrectiveMinutes).toBe(0);

      // Historical hours across closed BT (120m split 60/60) + approved PM (60m Karim only)
      const hist = computeHistoricalTechnicianHours({
        technicians,
        correctiveInterventions: [
          {
            ...activeBt,
            statut: 'CLOTURE',
            action_fermee: 'OUI',
            temps_intervention_mins: 120,
          },
        ],
        preventiveExecutions: [
          {
            validation_status: 'APPROVED',
            executed_by_id: 'TECH-01',
            executed_by_name: 'Karim Terrain',
            durationMinutes: 60,
          },
        ],
      });

      const histKarim = hist.find((h) => h.technicianId === 'TECH-01');
      const histNadia = hist.find((h) => h.technicianId === 'TECH-02');
      const histCoord = hist.find((h) => h.technicianId === 'USR-COORD');
      expect(histKarim?.totalMinutes).toBe(120); // 60 corrective + 60 preventive
      expect(histNadia?.totalMinutes).toBe(60); // 60 corrective
      expect(histCoord?.totalMinutes).toBe(0); // Coordinator NEVER credited for proxy entries
    });
  });

  // 7. UI Visibility: Header Coordinator Actor Context + Audit Ledger Dual Attribution
  describe('7. UI Verification (Header & SettingsBackupAuditTab)', () => {
    it('displays active operator identity in Header CENTRAL_COORDINATOR badge', () => {
      container = document.createElement('div');
      document.body.appendChild(container);
      root = createRoot(container);

      act(() => {
        root!.render(
          <I18nProvider>
            <Header
              currentTab="dashboard"
              setCurrentTab={vi.fn()}
              currentUser={{
                id: 'USR-COORD',
                name: 'Rachid Coordinateur',
                username: 'rachid',
                role: 'RESPONSABLE_MAINTENANCE',
              }}
              counts={{}}
              onOpenGlobalSearch={vi.fn()}
              onOpenNotifications={vi.fn()}
              unreadNotifCount={0}
            />
          </I18nProvider>
        );
      });

      const badge = container.querySelector('[data-testid="header-central-coordinator-badge"]');
      const actorSpan = container.querySelector('[data-testid="header-central-coordinator-actor"]');
      expect(badge).not.toBeNull();
      expect(actorSpan?.textContent).toContain('Rachid Coordinateur');
      expect(badge?.getAttribute('title')).toContain('RESPONSABLE_MAINTENANCE');
    });

    it('renders Phase 3 audit action badges and Dual Attribution line in SettingsBackupAuditTab', () => {
      useGmaoStore.setState({
        auditEvents: [
          {
            id: 'AUD-HSE-1',
            ts: '2026-06-10T10:15:00.000Z',
            actorId: 'USR-COORD',
            actorName: 'Rachid Coordinateur',
            actorRole: 'RESPONSABLE_MAINTENANCE',
            actionType: 'HSE_HABILITATION_OVERRIDE',
            entityType: 'CORRECTIVE_BT',
            entityId: 'BT-HSE-1',
            before: { compliant: false },
            after: {
              hse_override: true,
              recorded_by_name: 'Rachid Coordinateur',
              executed_by_name: 'Karim Terrain',
              entry_channel: 'COORDINATOR_PROXY',
            },
            meta: {
              summary: 'Dérogation HSE Clôture BT (B2V) — Saisi par Rachid Coordinateur • Exécuté par Karim Terrain',
            },
          },
          {
            id: 'AUD-PROXY-1',
            ts: '2026-06-10T10:10:00.000Z',
            actorId: 'USR-COORD',
            actorName: 'Rachid Coordinateur',
            actorRole: 'RESPONSABLE_MAINTENANCE',
            actionType: 'PROXY_UNLINKED_SORTIE',
            entityType: 'SORTIE_DEMAND',
            entityId: 'SD-001',
            before: null,
            after: {
              unlinked_reason: 'WORKSHOP_CONSUMABLE',
              recorded_by_name: 'Rachid Coordinateur',
              executed_by_name: 'Karim Terrain',
              entry_channel: 'COORDINATOR_PROXY',
            },
          },
        ],
      });

      container = document.createElement('div');
      document.body.appendChild(container);
      root = createRoot(container);

      act(() => {
        root!.render(
          <SettingsBackupAuditTab
            auditSubTab="events"
            setAuditSubTab={vi.fn()}
            accessLogs={[]}
            auditLogs={[]}
            backupsList={[]}
            loadingAudit={false}
            loadAccessLogs={vi.fn()}
            loadAuditLogs={vi.fn()}
            loadBackups={vi.fn()}
            handleExportBackup={vi.fn()}
            handleRestoreBackup={vi.fn()}
            setShowBackupManagerModal={vi.fn()}
          />
        );
      });

      const text = container.textContent || '';
      expect(text).toContain('HSE_HABILITATION_OVERRIDE');
      expect(text).toContain('PROXY_UNLINKED_SORTIE');

      const dualLines = container.querySelectorAll('[data-testid="audit-dual-attribution-line"]');
      expect(dualLines.length).toBeGreaterThanOrEqual(2);
      expect(dualLines[0].textContent).toContain('Saisi par : Rachid Coordinateur');
      expect(dualLines[0].textContent).toContain('Exécuté par : Karim Terrain');
      expect(dualLines[0].textContent).toContain('COORDINATOR_PROXY');
    });
  });
});
