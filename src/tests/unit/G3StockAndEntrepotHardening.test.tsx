import React from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGmaoStore } from '../../store/useGmaoStore';
import { useAppEntityActions } from '../../hooks/useAppEntityActions';
import { AuthService } from '../../core/security/AuthService';
import { canRoleMutateEntity, sanitizeBulkStateForRole } from '../../core/security/serverRbacPolicy';
import { StockCalculationService } from '../../domain/pdr/services/StockCalculationService';
import SortieExterneService from '../../application/services/SortieExterneService';

let currentUserSpy: ReturnType<typeof vi.spyOn> | null = null;

function setSessionUser(user: { id: string; username: string; name: string; role: string } | null) {
  currentUserSpy?.mockRestore();
  currentUserSpy = vi.spyOn(AuthService.prototype, 'getCurrentUser').mockReturnValue(user as any);
}

function mountEntityActions() {
  const toasts: Array<{ msg: string; type?: string }> = [];
  let api: any = null;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  function Harness() {
    const state = useGmaoStore();
    api = useAppEntityActions({
      gmaoState: state,
      showToast: (msg: string, type?: string) => toasts.push({ msg, type }),
      setCurrentTab: () => {},
    });
    return null;
  }

  React.act(() => {
    root.render(React.createElement(Harness));
  });

  return {
    getApi: () => api,
    toasts,
    unmount: () => {
      React.act(() => root.unmount());
      container.remove();
    },
  };
}

describe('G3 Stock PDR, Movements, Replenishment, External Repairs & Entrepôt Hardening', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    StockCalculationService.clearCache();
    useGmaoStore.setState({
      rawStock: [],
      designations: [],
      mouvements: [],
      sortieDemands: [],
      replenishmentOrders: [],
      warehouseItems: [],
      compGroups: [],
      compFamilies: [],
      compTemplates: [],
      partGroups: [],
      partTypes: [],
      partDesignations: [],
      machines: [],
      blueprints: [],
      machineElementsLedger: [],
      sortiesExterne: [],
      preventiveTasks: [],
      preventiveExecutions: [],
      correctiveInterventions: [],
      auditEvents: [],
    });
  });

  afterEach(() => {
    currentUserSpy?.mockRestore();
    currentUserSpy = null;
  });

  describe('G3-01: Server RBAC Parity on Entrepôt/PDR Catalogs, SortiesExterne & ADMIN-Only Hard DELETE', () => {
    it('blocks TECHNICIEN and OPERATEUR from POST/PUT/DELETE on Entrepôt & PDR catalog entities', () => {
      const protectedEntities = [
        'warehouseItems',
        'entrepotComponents',
        'compGroups',
        'compFamilies',
        'compTemplates',
        'partGroups',
        'partTypes',
        'partDesignations',
        'pdrGroups',
        'types',
        'designations',
      ];
      for (const entity of protectedEntities) {
        for (const role of ['TECHNICIEN', 'OPERATEUR']) {
          expect(canRoleMutateEntity(role, entity, 'POST').allowed).toBe(false);
          expect(canRoleMutateEntity(role, entity, 'PUT').allowed).toBe(false);
          expect(canRoleMutateEntity(role, entity, 'DELETE').allowed).toBe(false);
        }
        // RESPONSABLE_MAGASIN & RESPONSABLE_MAINTENANCE can create/update Entrepôt & PDR catalogs
        expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', entity, 'POST').allowed).toBe(true);
        expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', entity, 'PUT').allowed).toBe(true);
      }

      // sortiesExterne: OPERATEUR fully blocked; TECHNICIEN can create/update (workshop.create) but never DELETE
      expect(canRoleMutateEntity('OPERATEUR', 'sortiesExterne', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('OPERATEUR', 'sortiesExterne', 'PUT').allowed).toBe(false);
      expect(canRoleMutateEntity('OPERATEUR', 'sortiesExterne', 'DELETE').allowed).toBe(false);
      expect(canRoleMutateEntity('TECHNICIEN', 'sortiesExterne', 'POST').allowed).toBe(true);
      expect(canRoleMutateEntity('TECHNICIEN', 'sortiesExterne', 'DELETE').allowed).toBe(false);
    });

    it('restricts hard DELETE on Stock Ledger, PDR Catalog & sortiesExterne strictly to ADMIN (and filters bulk deletedIdsByEntity)', () => {
      const adminDeleteOnly = [
        'rawStock',
        'stock',
        'mouvements',
        'replenishmentOrders',
        'pdrGroups',
        'types',
        'designations',
        'sortiesExterne',
      ];
      for (const entity of adminDeleteOnly) {
        expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', entity, 'DELETE').allowed).toBe(false);
        expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', entity, 'DELETE').allowed).toBe(false);
        expect(canRoleMutateEntity('ADMIN', entity, 'DELETE').allowed).toBe(true);
      }

      const bulkMag = sanitizeBulkStateForRole('RESPONSABLE_MAGASIN', {
        deletedIdsByEntity: {
          rawStock: ['STK-1'],
          mouvements: ['MVT-1'],
          warehouseItems: ['WH-1'],
        },
      });
      const magDeletes = (bulkMag.sanitizedState.deletedIdsByEntity || {}) as Record<string, unknown>;
      expect(magDeletes.rawStock).toBeUndefined();
      expect(magDeletes.mouvements).toBeUndefined();
      expect(magDeletes.warehouseItems).toEqual(['WH-1']);
    });
  });

  describe('G3-02: Client RBAC on All Entrepôt Catalog & Physical Item CRUD Handlers', () => {
    it('blocks TECHNICIEN and VIEWER from creating, updating, or deleting Entrepôt catalog & warehouseItems', () => {
      useGmaoStore.setState({
        compGroups: [{ id: 'CG-1', id_groupe: 'CG-1', code: 'CG-1', libelle: 'Moteurs' } as any],
        compFamilies: [{ id_family: 'CF-1', libelle: 'Asynchrone' } as any],
        compTemplates: [{ id_templates: 'CT-1', libelle: '15kW' } as any],
        partGroups: [{ id: 'PG-1', id_group: 'PG-1', code: 'PG-1', libelle: 'Transmission' } as any],
        partTypes: [{ id_type: 'PT-1', libelle: 'Arbre' } as any],
        partDesignations: [{ id: 'PD-1', id_part: 'PD-1', ref: 'PD-1', designation: 'Arbre principal' } as any],
        warehouseItems: [{ id: 'WH-1', id_warehouse_item: 'WH-1', designation: 'Moteur #1', rattachement_type: 'STOCK' } as any],
      });

      setSessionUser({ id: 'U-TECH', username: 'tech1', name: 'Ali Tech', role: 'TECHNICIEN' });
      const harness = mountEntityActions();
      try {
        expect(harness.getApi().handleAddCompGroup({ code: 'CG-2', libelle: 'Pompes' })).toBe(false);
        expect(harness.getApi().handleAddPartGroup({ code: 'PG-2', libelle: 'Joints' })).toBe(false);
        expect(harness.getApi().handleAddCompFamily({ id_family: 'CF-2', libelle: 'Hydraulique' })).toBe(false);
        expect(harness.getApi().handleAddCompTemplate({ id_templates: 'CT-2', libelle: '22kW' })).toBe(false);
        expect(harness.getApi().handleAddPartType({ id_type: 'PT-2', libelle: 'Pignon' })).toBe(false);
        expect(harness.getApi().handleAddPartDesignation({ ref: 'PD-2', designation: 'Pignon Z24' })).toBe(false);
        expect(harness.getApi().handleAddWarehouseItem({ id_warehouse_item: 'WH-2', designation: 'Moteur #2' })).toBe(false);

        expect(harness.getApi().handleUpdateCompGroup('CG-1', { libelle: 'Hacked' })).toBe(false);
        expect(harness.getApi().handleDeleteCompGroup('CG-1')).toBe(false);
        expect(harness.getApi().handleUpdateCompFamily('CF-1', { libelle: 'Hacked' })).toBe(false);
        expect(harness.getApi().handleDeleteCompFamily('CF-1')).toBe(false);
        expect(harness.getApi().handleUpdateCompTemplate('CT-1', { libelle: 'Hacked' })).toBe(false);
        expect(harness.getApi().handleDeleteCompTemplate('CT-1')).toBe(false);
        expect(harness.getApi().handleUpdatePartGroup('PG-1', { libelle: 'Hacked' })).toBe(false);
        expect(harness.getApi().handleDeletePartGroup('PG-1')).toBe(false);
        expect(harness.getApi().handleUpdatePartType('PT-1', { libelle: 'Hacked' })).toBe(false);
        expect(harness.getApi().handleDeletePartType('PT-1')).toBe(false);
        expect(harness.getApi().handleUpdatePartDesignation('PD-1', { designation: 'Hacked' })).toBe(false);
        expect(harness.getApi().handleDeletePartDesignation('PD-1')).toBe(false);
        expect(harness.getApi().handleUpdateWarehouseItem('WH-1', { designation: 'Hacked' })).toBe(false);
        expect(harness.getApi().handleDeleteWarehouseItem('WH-1')).toBe(false);

        // Authorized RESPONSABLE_MAGASIN succeeds
        setSessionUser({ id: 'U-MAG', username: 'mag1', name: 'Hassan Mag', role: 'RESPONSABLE_MAGASIN' });
        React.act(() => {
          expect(
            harness.getApi().handleAddWarehouseItem({ id_warehouse_item: 'WH-OK', designation: 'Moteur Secours' })
          ).toBe(true);
        });
        expect(useGmaoStore.getState().warehouseItems.some((w) => w.id_warehouse_item === 'WH-OK')).toBe(true);
      } finally {
        harness.unmount();
      }
    });
  });

  describe('G3-03: External Repairs (sortiesExterne) RBAC, Archived Machine Mount Block & Terminal FSM Guards', () => {
    it('enforces client RBAC, blocks mounting on archived machines, and prevents invalid Monté -> Retourné transitions', () => {
      useGmaoStore.setState({
        machines: [
          { id: 'M-ACT', id_machine_registered: 'M-ACT', nom: 'Presse Active', status: 'ACTIVE', is_active: true } as any,
          { id: 'M-ARC', id_machine_registered: 'M-ARC', nom: 'Presse Archivée', status: 'ARCHIVEE', is_active: false } as any,
        ],
      });

      // OPERATEUR cannot create sortieExterne
      setSessionUser({ id: 'U-OP', username: 'op1', name: 'Opérateur', role: 'OPERATEUR' });
      const blockedAdd = useGmaoStore.getState().handleAddSortieExterne({
        id_machine: 'M-ACT',
        code_moteur_reel: 'MOT-01',
      });
      expect(blockedAdd).toBeNull();
      expect(useGmaoStore.getState().sortiesExterne).toHaveLength(0);

      // TECHNICIEN can create & return, but cannot mount or delete
      setSessionUser({ id: 'U-TECH', username: 'tech1', name: 'Tech', role: 'TECHNICIEN' });
      const created = useGmaoStore.getState().handleAddSortieExterne({
        id_machine: 'M-ACT',
        code_moteur_reel: 'MOT-01',
        etat: 'En réparation externe',
      });
      expect(created).not.toBeNull();
      expect(useGmaoStore.getState().handleMarkSortieReturned(created.id, { cout_bobinage: 900 })?.etat).toBe('Retourné OK');
      expect(useGmaoStore.getState().handleMarkSortieMounted(created.id, { id_machine_cible: 'M-ACT' })).toBeNull();
      useGmaoStore.getState().handleDeleteSortieExterne(created.id);
      expect(useGmaoStore.getState().sortiesExterne).toHaveLength(1);

      // RESPONSABLE_MAGASIN cannot mount onto an ARCHIVED machine
      setSessionUser({ id: 'U-MAG', username: 'mag1', name: 'Magasinier', role: 'RESPONSABLE_MAGASIN' });
      expect(useGmaoStore.getState().handleMarkSortieMounted(created.id, { id_machine_cible: 'M-ARC' })).toBeNull();

      // Mounting onto active machine succeeds and emits SORTIE_EXTERNE_MOUNTED audit
      const mounted = useGmaoStore.getState().handleMarkSortieMounted(created.id, { id_machine_cible: 'M-ACT' });
      expect(mounted?.etat).toBe('Monté');
      expect(useGmaoStore.getState().auditEvents.some((e) => e.actionType === 'SORTIE_EXTERNE_MOUNTED')).toBe(true);

      // Cannot re-return or re-mount an already Monté sortie
      expect(SortieExterneService.markAsReturned(created.id, 100, useGmaoStore.getState().sortiesExterne)).toBeNull();
      expect(SortieExterneService.markAsMounted(created.id, { id_machine_cible: 'M-ACT' }, useGmaoStore.getState().sortiesExterne)).toBeNull();

      // Non-ADMIN (RESPONSABLE_MAGASIN) cannot delete sortieExterne; ADMIN can (with audit)
      useGmaoStore.getState().handleDeleteSortieExterne(created.id);
      expect(useGmaoStore.getState().sortiesExterne).toHaveLength(1);

      setSessionUser({ id: 'U-ADM', username: 'admin', name: 'Admin', role: 'ADMIN' });
      useGmaoStore.getState().handleDeleteSortieExterne(created.id);
      expect(useGmaoStore.getState().sortiesExterne).toHaveLength(0);
      expect(useGmaoStore.getState().auditEvents.some((e) => e.actionType === 'SORTIE_EXTERNE_DELETED')).toBe(true);
    });
  });

  describe('G3-04: PDR Reference Rename Cascade & Complete Dependency Detection (BOM ref_element + Blueprints)', () => {
    it('cascades handleUpdateArticle ref rename across mouvements, sortieDemands, POs, BOM ledger & blueprints, and soft-archives on blueprint/BOM refs', async () => {
      useGmaoStore.setState({
        rawStock: [
          { id: 'STK-1', ref: 'PDR-OLD', designation: 'Joint Torique', stockInitial: 10, seuil: 2 } as any,
          { id: 'STK-2', ref: 'PDR-BP', designation: 'Capteur BP', stockInitial: 4, seuil: 1 } as any,
        ],
        designations: [
          { id: 'STK-1', id_designation: 'PDR-OLD', ref: 'PDR-OLD', designation: 'Joint Torique' } as any,
          { id: 'STK-2', id_designation: 'PDR-BP', ref: 'PDR-BP', designation: 'Capteur BP' } as any,
        ],
        mouvements: [{ id: 'M-1', ref: 'PDR-OLD', type: 'Sortie', quantite: 3 } as any],
        sortieDemands: [{ id: 'SD-1', items: [{ ref: 'PDR-OLD', designation: 'Joint Torique', quantite: 1 }] } as any],
        replenishmentOrders: [{ id: 'PO-1', statut: 'BROUILLON', items: [{ ref: 'PDR-OLD', quantite_demandee: 5 }] } as any],
        machineElementsLedger: [{ id: 'EL-1', id_machine_registered: 'M-1', ref_element: 'PDR-OLD' } as any],
        blueprints: [
          { id_blueprint: 'BP-1', pdr_theoriques: [{ ref: 'PDR-OLD', designation: 'Joint Torique' }, { ref: 'PDR-BP', designation: 'Capteur BP' }] } as any,
        ],
      });

      const harness = mountEntityActions();
      try {
        // Rename PDR-OLD -> PDR-NEW via handleUpdateArticle
        let ok = false;
        await React.act(async () => {
          ok = await harness.getApi().handleUpdateArticle('STK-1', {
            ref: 'PDR-NEW',
            designation: 'Joint Torique Viton',
          });
        });
        expect(ok).toBe(true);

        const st = useGmaoStore.getState();
        expect(st.rawStock.find((s) => s.id === 'STK-1')?.ref).toBe('PDR-NEW');
        expect(st.mouvements[0].ref).toBe('PDR-NEW');
        expect(st.sortieDemands[0].items[0].ref).toBe('PDR-NEW');
        expect(st.replenishmentOrders[0].items[0].ref).toBe('PDR-NEW');
        expect(st.machineElementsLedger[0].ref_element).toBe('PDR-NEW');
        expect((st.blueprints[0] as any).pdr_theoriques[0].ref).toBe('PDR-NEW');

        // Stock balance stays 10 - 3 = 7 after rename!
        const updatedArticle = st.rawStock.find((s) => s.id === 'STK-1')!;
        expect(StockCalculationService.calculateStockActuel(updatedArticle, st.mouvements)).toBe(7);

        // Deleting PDR-BP (referenced ONLY in blueprint pdr_theoriques) must soft-archive, NOT hard-delete
        await React.act(async () => {
          await harness.getApi().handleDeleteArticle('STK-2');
        });
        const bpArticle = useGmaoStore.getState().rawStock.find((s) => s.id === 'STK-2') as any;
        expect(bpArticle).toBeDefined();
        expect(bpArticle.is_active).toBe(false);
        expect(bpArticle.statut).toBe('ARCHIVE');
      } finally {
        harness.unmount();
      }
    });
  });

  describe('G3-05 & G3-07: Movement Quantity & Overdraft Validation + Live Stock Adjustment Calculation', () => {
    it('rejects <= 0 quantities, archived-article sorties, overdraft edits in handleUpdateMouvement, and computes live stock in handleDirectAdjustStock', async () => {
      useGmaoStore.setState({
        rawStock: [
          { id: 'S-1', ref: 'ROUL-1', designation: 'Roulement', stockInitial: 5, seuil: 2 } as any,
          { id: 'S-ARC', ref: 'ROUL-ARC', designation: 'Roulement Archivé', stockInitial: 10, seuil: 2, is_active: false, statut: 'ARCHIVE' } as any,
        ],
        mouvements: [
          { id: 'MVT-1', code_bon: 'BS-1', ref: 'ROUL-1', type: 'Sortie Interne', quantite: 2 } as any,
        ],
      });

      const harness = mountEntityActions();
      try {
        // 1. Reject <= 0 quantity in handleAddMouvement
        let resZero: any;
        await React.act(async () => {
          resZero = await harness.getApi().handleAddMouvement({ ref: 'ROUL-1', type: 'Sortie Interne', quantite: 0 });
        });
        expect(resZero).toBe(false);

        // 2. Reject direct Sortie on archived PDR article
        let resArch: any;
        await React.act(async () => {
          resArch = await harness.getApi().handleAddMouvement({ ref: 'ROUL-ARC', type: 'Sortie Interne', quantite: 1 });
        });
        expect(resArch).toBe(false);

        // 3. Reject negative/zero quantity & overdraft edit in handleUpdateMouvement (stockInitial=5, editing Sortie 2 -> 6 would produce -1)
        let resEditNeg: any;
        let resEditOver: any;
        await React.act(async () => {
          resEditNeg = await harness.getApi().handleUpdateMouvement('MVT-1', { quantite: -3 });
          resEditOver = await harness.getApi().handleUpdateMouvement('MVT-1', { quantite: 6 });
        });
        expect(resEditNeg).toBe(false);
        expect(resEditOver).toBe(false);
        expect(useGmaoStore.getState().mouvements[0].quantite).toBe(2);

        // 4. handleDirectAdjustStock ignores stale UI stockActuel (99) and uses live stock (5 - 2 = 3 -> target 7 => +4 Entrée)
        await React.act(async () => {
          await harness.getApi().handleDirectAdjustStock(
            { id: 'S-1', ref: 'ROUL-1', designation: 'Roulement', stockInitial: 5, stockActuel: 99 },
            7
          );
        });
        const liveAfter = StockCalculationService.calculateStockActuel(
          useGmaoStore.getState().rawStock[0],
          useGmaoStore.getState().mouvements
        );
        expect(liveAfter).toBe(7);
      } finally {
        harness.unmount();
      }
    });
  });

  describe('G3-06: Entrepôt Collision, Archived Machine Mount Guard, Rename Cascade & SortieExterne Delete Protection', () => {
    it('blocks mounting warehouseItem on archived machine, cascades rename to sortiesExterne/BOM, and soft-archives on code_moteur_reel match', () => {
      useGmaoStore.setState({
        machines: [
          { id: 'M-ARC', id_machine_registered: 'M-ARC', nom: 'Machine Archivée', status: 'ARCHIVEE', is_active: false } as any,
        ],
        warehouseItems: [
          { id: 'WH-1', id_warehouse_item: 'MOT-100', designation: 'Moteur 100', rattachement_type: 'STOCK' } as any,
          { id: 'WH-2', id_warehouse_item: 'MOT-200', designation: 'Moteur 200', rattachement_type: 'STOCK' } as any,
        ],
        sortiesExterne: [
          { id: 'SE-1', code: 'SORT-EXT-001', code_moteur_reel: 'MOT-100', etat: 'En réparation externe' } as any,
        ],
        machineElementsLedger: [
          { id: 'LED-1', id_machine_registered: 'M-ACT', ref_element: 'MOT-100' } as any,
        ],
      });

      const harness = mountEntityActions();
      try {
        // Block mounting onto archived machine
        expect(
          harness.getApi().handleAddWarehouseItem({
            id_warehouse_item: 'MOT-300',
            designation: 'Moteur 300',
            rattachement_type: 'MACHINE',
            id_machine_registered: 'M-ARC',
          })
        ).toBe(false);

        // Block duplicate code collision on rename
        expect(
          harness.getApi().handleUpdateWarehouseItem('MOT-100', {
            id_warehouse_item: 'MOT-200',
            designation: 'Collision',
          })
        ).toBe(false);

        // Valid rename cascades to sortiesExterne (code_moteur_reel) & machineElementsLedger (ref_element)
        React.act(() => {
          expect(
            harness.getApi().handleUpdateWarehouseItem('MOT-100', {
              id_warehouse_item: 'MOT-101',
              designation: 'Moteur 101',
            })
          ).toBe(true);
        });
        expect(useGmaoStore.getState().sortiesExterne[0].code_moteur_reel).toBe('MOT-101');
        expect(useGmaoStore.getState().machineElementsLedger[0].ref_element).toBe('MOT-101');

        // Delete of MOT-101 must soft-archive (NOT hard-delete) because sortiesExterne.code_moteur_reel & ledger match!
        React.act(() => {
          harness.getApi().handleDeleteWarehouseItem('MOT-101');
        });
        const archived = useGmaoStore.getState().warehouseItems.find((w) => w.id_warehouse_item === 'MOT-101') as any;
        expect(archived).toBeDefined();
        expect(archived.is_active).toBe(false);
        expect(archived.statut).toBe('Archivé');
      } finally {
        harness.unmount();
      }
    });
  });

  describe('G3-08, G3-09 & G3-10: SortieDemand Validation, PO FSM Guard & Authoritative Session Role on Atomic Swap', () => {
    it('rejects empty/invalid SortieDemand & archived machine target, enforces PO FSM, and blocks actorRole spoofing in Atomic Swap', async () => {
      useGmaoStore.setState({
        machines: [
          { id: 'M-ACT', id_machine_registered: 'M-ACT', nom: 'Active', status: 'ACTIVE', is_active: true } as any,
          { id: 'M-ARC', id_machine_registered: 'M-ARC', nom: 'Archived', status: 'ARCHIVEE', is_active: false } as any,
        ],
        rawStock: [{ id: 'S-1', ref: 'PDR-1', designation: 'Joint', stockInitial: 10, seuil: 2 } as any],
        warehouseItems: [
          { id: 'W-OUT', id_warehouse_item: 'MOT-OUT', designation: 'Moteur Out', nature: 'COMPONENT', rattachement_type: 'MACHINE', id_machine_registered: 'M-ACT', status: 'Monté' } as any,
          { id: 'W-IN', id_warehouse_item: 'MOT-IN', designation: 'Moteur In', nature: 'COMPONENT', rattachement_type: 'STOCK', status: 'En réserve' } as any,
        ],
      });

      // G3-08: Empty items / invalid quantity / archived machine rejected
      expect(
        useGmaoStore.getState().handleSubmitSortieDemand({
          actorRole: 'TECHNICIEN',
          items: [],
        })
      ).toBeNull();
      expect(
        useGmaoStore.getState().handleSubmitSortieDemand({
          actorRole: 'TECHNICIEN',
          items: [{ ref: 'PDR-1', designation: 'Joint', quantite: 0 }],
        })
      ).toBeNull();
      expect(
        useGmaoStore.getState().handleSubmitSortieDemand({
          actorRole: 'TECHNICIEN',
          id_machine_registered: 'M-ARC',
          items: [{ ref: 'PDR-1', designation: 'Joint', quantite: 1 }],
        })
      ).toBeNull();

      // G3-09: Empty PO rejected; direct manual status jump to RECU_CONFORME blocked
      await expect(
        useGmaoStore.getState().handleCreateReplenishmentOrder({
          fournisseur: 'SKF',
          items: [],
        })
      ).rejects.toThrow(/Commande invalide/);

      const po = await useGmaoStore.getState().handleCreateReplenishmentOrder({
        fournisseur: 'SKF',
        items: [{ ref: 'PDR-1', designation: 'Joint', quantite_demandee: 4, quantite_recue: 0, stock_actuel_moment: 10, seuil_alerte: 2, prix_unitaire_estime: 50 }],
      });
      await useGmaoStore.getState().handleUpdateReplenishmentOrderStatus(po.id, 'RECU_CONFORME');
      expect(useGmaoStore.getState().replenishmentOrders[0].statut).toBe('BROUILLON');

      // G3-10: Logged-in VIEWER cannot spoof actorRole: 'ADMIN' on handleExecuteAtomicComponentSwap
      setSessionUser({ id: 'U-VIEW', username: 'viewer', name: 'Observateur', role: 'VIEWER' });
      const spoofedSwap = useGmaoStore.getState().handleExecuteAtomicComponentSwap({
        machineId: 'M-ACT',
        outgoingItemId: 'MOT-OUT',
        incomingItemId: 'MOT-IN',
        outgoingNextStatus: 'EN_RESERVE',
        actor: 'Spoofed Admin',
        actorRole: 'ADMIN',
      });
      expect(spoofedSwap.ok).toBe(false);
      expect(spoofedSwap.error).toMatch(/RBAC/);
    });
  });
});
