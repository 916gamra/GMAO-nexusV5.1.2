import { describe, it, expect, beforeEach } from 'vitest';
import {
  SOLO_BRIDGE_STORAGE_KEY,
  buildSoloBridgePayloadFromNexus,
  publishSoloBridgeSnapshotFromNexus,
} from '../../core/workspace/soloFieldLedgerBridge';

describe('Solo Expert <-> Field Ledger Bridge (GMAO_NEXUS_SOLO_BRIDGE_V1)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('builds a valid GMAO_NEXUS_SOLO_BRIDGE_V1 payload excluding archived machines and preserving stock & interventions', () => {
    const payload = buildSoloBridgePayloadFromNexus({
      exportedAt: '2026-12-06T12:00:00.000Z',
      source: 'NEXUS_DESKTOP',
      currentUser: {
        id: 'admin-1',
        name: 'Youssef Gamra',
        role: 'ADMIN',
        titleFr: 'Ingénieur Maintenance Solo',
        personnelId: 'EXP-01',
      },
      zones: [
        { id: 'Z1', code: 'ATELIER-A', libelle: 'Atelier Production A', description: 'Zone presses' },
      ],
      machines: [
        {
          id_machine_registered: 'PRESS-01',
          designation: 'Presse Hydraulique 250T',
          famille: 'Presses',
          id_zone_default: 'ATELIER-A',
          compteur_actuel: 1420,
          regime_travail: '2x8',
          status: 'En service',
        },
        {
          id_machine_registered: 'OLD-99',
          designation: 'Ancienne Machine Archivée',
          status: 'ARCHIVEE',
          archived: true,
        },
      ],
      stockItems: [
        {
          ref: 'ROUL-6205',
          designation: 'Roulement SKF 6205-2RS',
          stockInitial: 4,
          stockActuel: 6,
          seuil: 2,
          criticite: 'A',
          domaine_technique: 'MECANIQUE',
          emplacement: 'A1-B2',
        },
      ],
      correctiveInterventions: [
        {
          id: 'BT-2026-001',
          num_bt: 'BT-2026-001',
          code_machine: 'PRESS-01',
          date: '2026-12-05',
          anomalie: 'Fuite distributeur hydraulique',
          action_realisee: 'Remplacement joint torique VITON',
          statut: 'EN_COURS',
          intervenant: 'Youssef Gamra',
        },
      ],
      preventiveTasks: [
        {
          id: 'PM-101',
          code: 'PM-101',
          id_machine_registered: 'PRESS-01',
          titre: 'Contrôle pression & filtration',
          prochaine_echeance: '2026-12-10',
          statut: 'Planifié',
        },
      ],
    });

    expect(payload.schema).toBe('GMAO_NEXUS_SOLO_BRIDGE_V1');
    expect(payload.operator?.fullName).toBe('Youssef Gamra');
    expect(payload.zones).toHaveLength(1);
    expect(payload.machines).toHaveLength(1);
    expect(payload.machines?.[0]).toMatchObject({
      code: 'PRESS-01',
      name: 'Presse Hydraulique 250T',
      zoneName: 'Atelier Production A',
      operatingHours: 1420,
      dailyOperatingHours: 16,
    });
    expect(payload.spareParts).toHaveLength(1);
    expect(payload.spareParts?.[0]).toMatchObject({
      sku: 'ROUL-6205',
      stockQty: 6,
      reorderPoint: 2,
      criticality: 'A',
    });
    expect(payload.records).toHaveLength(2);
  });

  it('publishes bridge snapshot to localStorage under canonical key', () => {
    const published = publishSoloBridgeSnapshotFromNexus({
      source: 'NEXUS_MOBILE',
      machines: [
        {
          id_machine_registered: 'COMP-02',
          designation: 'Compresseur Atlas',
        },
      ],
    });

    const raw = localStorage.getItem(SOLO_BRIDGE_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.schema).toBe('GMAO_NEXUS_SOLO_BRIDGE_V1');
    expect(parsed.machines[0].code).toBe('COMP-02');
    expect(published.source).toBe('NEXUS_MOBILE');
  });
});
