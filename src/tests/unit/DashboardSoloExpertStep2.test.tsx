import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardView from '../../presentation/pages/dashboard/DashboardView';
import { I18nProvider } from '../../i18n/I18nContext';
import {
  computeFieldPriorities,
  computeRecentFieldActivities,
} from '../../core/domain/DashboardEngine';
import { applyWorkspacePreset } from '../../core/workspace/workspaceProfile';
import { useGmaoStore } from '../../store/useGmaoStore';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'ADM-SOLO',
      name: 'Ingénieur Maintenance',
      nom: 'Ingénieur Maintenance',
      role: 'ADMIN',
      matricule: 'ADM-01',
    },
  }),
}));

function setSessionAdmin() {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    window.sessionStorage.setItem(
      'gmao_session_v2',
      JSON.stringify({ id: 'ADM-SOLO', name: 'Ingénieur Maintenance', role: 'ADMIN' })
    );
  }
}

describe('Dashboard — Step 2 Modular SOLO_EXPERT vs TEAM_FULL Projection', () => {
  let container: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
    setSessionAdmin();
    applyWorkspacePreset('TEAM_FULL');
    useGmaoStore.setState({
      correctiveInterventions: [],
      preventiveExecutions: [],
      sortieDemands: [],
      sortiesExterne: [],
      machines: [],
      mouvements: [],
      zones: [],
      technicians: [],
      preventiveTasks: [],
    } as any);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
    applyWorkspacePreset('TEAM_FULL');
  });

  it('computeFieldPriorities prioritizes overdue PMs, excludes archived machines & FAIT tasks, and ranks LIVE > DI > Planned BT', () => {
    const priorities = computeFieldPriorities({
      todayStr: '2026-06-15',
      machines: [
        { id_machine_registered: 'MCH-01', status: 'En Service' },
        { id_machine_registered: 'MCH-ARC', status: 'ARCHIVEE', is_active: false },
      ],
      preventiveTasks: [
        { id: 'PM-DONE', code_machine: 'MCH-01', composant: 'Filtre huile', etat: 'Fait', date_prochaine: '2026-06-01' },
        { id: 'PM-UPCOMING', code_machine: 'MCH-01', composant: 'Graissage paliers', etat: 'Planifié', date_prochaine: '2026-06-22' },
        { id: 'PM-LATE', code_machine: 'MCH-01', composant: 'Contrôle courroie', etat: 'Planifié', date_prochaine: '2026-06-10' },
        { id: 'PM-ARCHIVED', code_machine: 'MCH-ARC', composant: 'Tâche machine archivée', etat: 'Planifié', date_prochaine: '2026-06-05' },
      ],
      correctiveInterventions: [
        { id: 'WO-PLANNED', code_machine: 'MCH-01', num_bt: 'BT-001', anomalie: 'Fuite joint', statut: 'BT_PLANIFIE' },
        { id: 'WO-DI', code_machine: 'MCH-01', num_bt: 'DI-002', anomalie: 'Surchauffe moteur', statut: 'DEMANDE' },
        { id: 'WO-LIVE', code_machine: 'MCH-01', num_bt: 'BT-003', anomalie: 'Arrêt variateur', statut: 'EN_COURS' },
        { id: 'WO-CLOSED', code_machine: 'MCH-01', num_bt: 'BT-004', anomalie: 'Clôturée', statut: 'CLOTURE' },
        { id: 'WO-PENDING-VAL', code_machine: 'MCH-01', num_bt: 'BT-005', anomalie: 'En validation', statut: 'EN_ATTENTE_VALIDATION' },
        { id: 'WO-ARCHIVED', code_machine: 'MCH-ARC', num_bt: 'BT-006', anomalie: 'Sur archivée', statut: 'EN_COURS' },
      ],
    });

    expect(priorities.overduePreventiveCount).toBe(1);
    expect(priorities.urgentPreventiveTasks.map((t) => t.id)).toEqual(['PM-LATE', 'PM-UPCOMING']);
    expect(priorities.urgentPreventiveTasks[0].isOverdue).toBe(true);
    expect(priorities.activeCorrectiveWOs.map((w) => w.id)).toEqual([
      'WO-LIVE',
      'WO-DI',
      'WO-PLANNED',
    ]);
    expect(priorities.totalUrgentCount).toBe(5);
  });

  it('computeRecentFieldActivities merges PM executions, corrective WOs, and PDR movements chronologically while excluding pending POs', () => {
    const feed = computeRecentFieldActivities({
      preventiveExecutions: [
        {
          id: 'EX-1',
          id_machine: 'MCH-01',
          composant: 'Contrôle vibration',
          date_execution: '2026-06-14',
          timestamp: '2026-06-14T10:00:00Z',
          technicien: 'Karim',
        },
      ],
      correctiveInterventions: [
        {
          id: 'WO-9',
          code_machine: 'MCH-02',
          num_bt: 'BT-009',
          anomalie: 'Remplacement capteur',
          statut: 'CLOTURE',
          date_cloture: '2026-06-15',
          updated_at: '2026-06-15T14:30:00Z',
        },
      ],
      mouvements: [
        {
          id: 'MVT-PO',
          type: 'Commande',
          ref: 'PDR-99',
          designation: 'Commande ignorée',
          quantite: 5,
          date: '2026-06-16',
          timestamp: '2026-06-16T08:00:00Z',
        },
        {
          id: 'MVT-SORT',
          type: 'Sortie',
          ref: 'PDR-01',
          designation: 'Roulement 6205',
          quantite: 2,
          code_bon: 'BON-12',
          id_machine_registered: 'MCH-02',
          date: '2026-06-13',
          timestamp: '2026-06-13T09:00:00Z',
        },
      ],
    });

    expect(feed).toHaveLength(3);
    expect(feed.map((f) => f.kind)).toEqual(['CORRECTIVE', 'PREVENTIVE', 'MOVEMENT']);
    expect(feed[0].badgeText).toBe('BT ✓');
    expect(feed[1].badgeText).toBe('PM ✓');
    expect(feed[2].badgeText).toBe('-2');
  });

  it('projects Dashboard cleanly between TEAM_FULL and SOLO_EXPERT with zero data loss and compact residual validation alert', async () => {
    const sharedMachines = [
      { id: 'MCH-01', id_machine_registered: 'MCH-01', designation: 'Extrudeuse E1', status: 'En Service', id_zone_default: 'Z-EXT' },
    ];
    const sharedPmTasks = [
      { id: 'PM-1', code_machine: 'MCH-01', composant: 'Nettoyage filtre', etat: 'En retard', date_prochaine: '2026-06-01' },
    ];
    const sharedCorrective = [
      { id: 'WO-LIVE-1', code_machine: 'MCH-01', num_bt: 'BT-101', anomalie: 'Capteur pression HS', statut: 'EN_COURS' },
    ];
    const sharedStock = [
      { id: 'STK-1', ref: 'PDR-100', designation: 'Joint Viton', stockActuel: 0, seuil: 3, alerte: 'RUPTURE', emplacement: 'A1' },
    ];
    const sharedSortiesExterne = [
      {
        id: 'SE-1',
        code: 'SORT-EXT-01',
        ref_moteur: 'MOT-11KW',
        designation_moteur: 'Moteur Principal 11kW',
        id_machine: 'MCH-01',
        fournisseur_externe: 'Atelier Atlas',
        date_retour_prevue: '2026-06-01',
        etat: 'EN_COURS',
      },
    ];

    useGmaoStore.setState({
      machines: sharedMachines,
      preventiveTasks: sharedPmTasks,
      correctiveInterventions: sharedCorrective,
      sortiesExterne: sharedSortiesExterne,
      zones: [{ id: 'Z-EXT', nom: 'Extrusion' }],
      technicians: [{ id: 'T1', nom: 'Karim', actif: true }],
    } as any);

    const commonProps = {
      stockItems: sharedStock,
      machines: sharedMachines,
      mouvements: [],
      sortiesExterne: sharedSortiesExterne,
      types: [{ id: 'TYP-1', libelle: 'Joints' }],
      zones: [{ id: 'Z-EXT', nom: 'Extrusion' }],
      technicians: [{ id: 'T1', nom: 'Karim', actif: true }],
      stockKPIs: {
        totalArticles: 1,
        totalStockActuel: 0,
        totalEntrees: 0,
        totalSorties: 0,
        ruptures: 1,
        alertes: 0,
        ok: 0,
      },
      preventiveTasks: sharedPmTasks,
      preventiveExecutions: [],
      correctiveInterventions: sharedCorrective,
      onNavigateToStock: vi.fn(),
      onNavigateToMachines: vi.fn(),
      onNavigateToPreventive: vi.fn(),
      onNavigateToCorrective: vi.fn(),
      onNavigateToNexus: vi.fn(),
      onNavigateToSortie: vi.fn(),
      onNavigateToValidationCenter: vi.fn(),
    };

    // 1. Render in TEAM_FULL
    await act(async () => {
      root?.render(
        <I18nProvider>
          <DashboardView {...commonProps} />
        </I18nProvider>
      );
    });

    expect(container?.querySelector('[data-testid="dashboard-solo-badge"]')).toBeNull();
    expect(container?.querySelector('[data-testid="dashboard-solo-kpis"]')).toBeNull();
    expect(container?.querySelector('[data-testid="dashboard-solo-priorities"]')).toBeNull();
    expect(container?.querySelector('#kpi-card-total-articles')).not.toBeNull();
    expect(container?.textContent).toContain('Suivi des Commandes');
    expect(container?.textContent).toContain('Top 5 Pièces Consommées');

    // 2. Switch to SOLO_EXPERT (calm — 0 residual pending validation dossiers)
    await act(async () => {
      applyWorkspacePreset('SOLO_EXPERT');
    });

    expect(container?.querySelector('[data-testid="dashboard-solo-badge"]')).not.toBeNull();
    expect(container?.querySelector('[data-testid="dashboard-solo-kpis"]')).not.toBeNull();
    expect(container?.querySelector('[data-testid="dashboard-solo-priorities"]')).not.toBeNull();
    expect(container?.querySelector('#kpi-card-total-articles')).toBeNull();
    expect(container?.querySelector('[data-testid="solo-operational-trust-strip"]')).toBeNull();
    expect(container?.textContent).not.toContain('Suivi des Commandes');
    expect(container?.textContent).not.toContain('Top 5 Pièces Consommées');
    expect(container?.textContent).toContain('Nettoyage filtre');
    expect(container?.textContent).toContain('Capteur pression HS');
    expect(container?.textContent).toContain('Moteur Principal 11kW');

    // 3. Inject residual pending validation BT from previous Team session -> compact solo reconciliation strip appears
    const correctiveWithResidual = [
      ...sharedCorrective,
      {
        id: 'WO-RESIDUAL',
        code_machine: 'MCH-01',
        num_bt: 'BT-RES-1',
        anomalie: 'Clôture tech en attente',
        statut: 'EN_ATTENTE_VALIDATION',
        validation_status: 'PENDING_VALIDATION',
      },
    ];
    await act(async () => {
      useGmaoStore.setState({ correctiveInterventions: correctiveWithResidual } as any);
      root?.render(
        <I18nProvider>
          <DashboardView {...commonProps} correctiveInterventions={correctiveWithResidual} />
        </I18nProvider>
      );
    });

    expect(container?.querySelector('[data-testid="solo-operational-trust-strip"]')).not.toBeNull();

    // 4. Switch back to TEAM_FULL -> zero data loss, all Stock & Orders views immediately restored
    await act(async () => {
      applyWorkspacePreset('TEAM_FULL');
    });

    expect(container?.querySelector('[data-testid="dashboard-solo-badge"]')).toBeNull();
    expect(container?.querySelector('#kpi-card-total-articles')).not.toBeNull();
    expect(container?.textContent).toContain('Suivi des Commandes');
    expect(container?.textContent).toContain('Top 5 Pièces Consommées');
    expect(useGmaoStore.getState().machines).toHaveLength(1);
    expect(useGmaoStore.getState().sortiesExterne).toHaveLength(1);
  });
});
