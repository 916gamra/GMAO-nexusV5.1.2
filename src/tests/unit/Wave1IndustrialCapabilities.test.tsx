import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach } from 'vitest';
import { evaluatePoReceiptUnblock } from '../../domain/stock/poReceiptUnblockService';
import { evaluateMachineWarrantyGuard } from '../../domain/machines/warrantyGuardService';
import { MonthlyReportCalculationService } from '../../application/services/MonthlyReportCalculationService';
import { StockCalculationService } from '../../domain/pdr/services/StockCalculationService';
import {
  clearWorkOrderMediaVaultForTests,
  getWorkOrderMediaBlob,
  getWorkOrderMediaStats,
  putWorkOrderMediaBlob,
} from '../../infrastructure/persistence/workOrderMediaVault';
import WarrantyGuardBanner from '../../presentation/components/common/WarrantyGuardBanner';
import { useGmaoStore } from '../../store/useGmaoStore';
import type { IMachine, IMouvement, IStockItem } from '../../types/domain';
import type { INeedRequest } from '../../domain/corrective/needRequestService';
import type { IWorkshopOrder } from '../../domain/corrective/workshopOrderService';
import type { CorrectiveInterventionItem } from '../../types/store';
import type { ISupplierContract } from '../../types/complianceGovernance';

describe('Wave 1 — Industrial Capabilities (PO Auto-Unblock, Warranty Guard, Production Loss, Work Order Stream & WebP Vault)', () => {
  beforeEach(() => {
    clearWorkOrderMediaVaultForTests();
  });

  // =========================================================================
  // PILLAR 1A: PO Receipt -> NeedRequest RECU_STRUCTURE -> EN_ATTENTE_PDR BT Auto-Unblock
  // =========================================================================
  describe('Pillar 1A — poReceiptUnblockService & Store Integration', () => {
    it('advances matching ACHAT needRequests to RECU_STRUCTURE and auto-unblocks EN_ATTENTE_PDR BTs while respecting blockers', () => {
      const rawStock: IStockItem[] = [
        {
          id: 'STK-1',
          ref: 'ROUL-6205',
          designation: 'Roulement SKF 6205',
          stockInitial: 0,
          seuil: 2,
          prixUnitaire: 120,
        },
        {
          id: 'STK-2',
          ref: 'JOINT-40',
          designation: 'Joint Spi 40x60',
          stockInitial: 0,
          seuil: 2,
          prixUnitaire: 35,
        },
      ];

      // Post-receipt movements: 4 units of ROUL-6205 just arrived; JOINT-40 still at 0
      const mouvements: IMouvement[] = [
        {
          id: 'MVT-REC-1',
          code_bon: 'BR-20260510-01',
          type: 'Entrée',
          ref: 'ROUL-6205',
          designation: 'Roulement SKF 6205',
          quantite: 4,
          date: '2026-05-10',
          technicien: 'Magasinier',
        },
      ];

      const needRequests: INeedRequest[] = [
        {
          id: 'ND-1',
          code_demande: 'DB-001',
          id_bt: 'BT-WAIT-1',
          id_machine: 'MCH-01',
          id_technicien_demandeur: 'TECH-01',
          nom_technicien_demandeur: 'Tech Ali',
          material_class: 'PDR',
          id_ref_pdr: 'ROUL-6205',
          designation_pdr: 'Roulement SKF 6205',
          quantite: 2,
          description_besoin: 'Roulement palier avant',
          statut: 'APPROVISIONNEMENT',
          canal_appro: 'ACHAT',
          requires_material: true,
          date_creation: '2026-05-08T08:00:00Z',
          date_statut: '2026-05-08T09:00:00Z',
        },
        // BT-WAIT-2 needs BOTH ROUL-6205 (received) AND JOINT-40 (still missing)
        {
          id: 'ND-2A',
          code_demande: 'DB-002A',
          id_bt: 'BT-WAIT-2',
          id_machine: 'MCH-02',
          id_technicien_demandeur: 'TECH-01',
          nom_technicien_demandeur: 'Tech Ali',
          material_class: 'PDR',
          id_ref_pdr: 'ROUL-6205',
          designation_pdr: 'Roulement SKF 6205',
          quantite: 1,
          description_besoin: 'Roulement',
          statut: 'APPROVISIONNEMENT',
          canal_appro: 'ACHAT',
          requires_material: true,
          date_creation: '2026-05-08T08:00:00Z',
          date_statut: '2026-05-08T09:00:00Z',
        },
        {
          id: 'ND-2B',
          code_demande: 'DB-002B',
          id_bt: 'BT-WAIT-2',
          id_machine: 'MCH-02',
          id_technicien_demandeur: 'TECH-01',
          nom_technicien_demandeur: 'Tech Ali',
          material_class: 'PDR',
          id_ref_pdr: 'JOINT-40',
          designation_pdr: 'Joint Spi 40x60',
          quantite: 2,
          description_besoin: 'Joint spi',
          statut: 'APPROVISIONNEMENT',
          canal_appro: 'ACHAT',
          requires_material: true,
          date_creation: '2026-05-08T08:00:00Z',
          date_statut: '2026-05-08T09:00:00Z',
        },
        // BT-WAIT-3 has its need fulfilled, BUT still has an active internal workshop order!
        {
          id: 'ND-3',
          code_demande: 'DB-003',
          id_bt: 'BT-WAIT-3',
          id_machine: 'MCH-03',
          id_technicien_demandeur: 'TECH-02',
          nom_technicien_demandeur: 'Tech Sami',
          material_class: 'PDR',
          id_ref_pdr: 'ROUL-6205',
          designation_pdr: 'Roulement SKF 6205',
          quantite: 1,
          description_besoin: 'Roulement arbre',
          statut: 'APPROVISIONNEMENT',
          canal_appro: 'ACHAT',
          requires_material: true,
          date_creation: '2026-05-08T08:00:00Z',
          date_statut: '2026-05-08T09:00:00Z',
        },
      ];

      const workshopOrders: IWorkshopOrder[] = [
        {
          id: 'WO-AT-1',
          code_bon: 'BA-2026-01',
          type_demande: 'RECTIFICATION',
          statut: 'EN_COURS_FABRICATION',
          id_machine: 'MCH-03',
          id_bt: 'BT-WAIT-3',
          quantite: 1,
          description_travaux: 'Rectification arbre moteur',
          emetteur_section: 'SM',
          destinataire: 'Atelier Fabrication Mécanique',
          date_emission: '2026-05-08T10:00:00Z',
        },
      ];

      const correctiveInterventions: CorrectiveInterventionItem[] = [
        {
          id: 'BT-WAIT-1',
          num_bt: 'BT-2026-0101',
          code_machine: 'MCH-01',
          statut: 'EN_ATTENTE_PDR',
          anomalie: 'Bruit roulement palier avant',
        },
        {
          id: 'BT-WAIT-2',
          num_bt: 'BT-2026-0102',
          code_machine: 'MCH-02',
          statut: 'EN_ATTENTE_PDR',
          anomalie: 'Fuite huile + roulement HS',
        },
        {
          id: 'BT-WAIT-3',
          num_bt: 'BT-2026-0103',
          code_machine: 'MCH-03',
          statut: 'EN_ATTENTE_PDR',
          anomalie: 'Arbre + roulement',
        },
      ];

      const result = evaluatePoReceiptUnblock({
        receivedRefs: ['ROUL-6205'],
        bonCode: 'BR-20260510-01',
        orderNumber: 'CMD-2026-009',
        actorId: 'USR-COORD',
        actorName: 'Rachid Coordinateur',
        actorRole: 'RESPONSABLE_MAINTENANCE',
        nowIso: '2026-05-10T11:30:00.000Z',
        rawStock,
        mouvements,
        needRequests,
        correctiveInterventions,
        workshopOrders,
      });

      // All 3 ROUL-6205 ACHAT needs advanced to RECU_STRUCTURE; JOINT-40 stays APPROVISIONNEMENT
      expect(result.advancedNeedIds).toEqual(['ND-1', 'ND-2A', 'ND-3']);
      expect(result.updatedNeedRequests.find((n) => n.id === 'ND-1')?.statut).toBe('RECU_STRUCTURE');
      expect(result.updatedNeedRequests.find((n) => n.id === 'ND-2B')?.statut).toBe(
        'APPROVISIONNEMENT'
      );

      // ONLY BT-WAIT-1 is unblocked to BT_PLANIFIE!
      // BT-WAIT-2 still waits on ND-2B (JOINT-40); BT-WAIT-3 still waits on active WorkshopOrder WO-AT-1
      expect(result.unblockedBtIds).toEqual(['BT-WAIT-1']);
      expect(result.unblockedBtCodes).toEqual(['BT-2026-0101']);

      const bt1 = result.updatedInterventions.find((b) => b.id === 'BT-WAIT-1')!;
      const bt2 = result.updatedInterventions.find((b) => b.id === 'BT-WAIT-2')!;
      const bt3 = result.updatedInterventions.find((b) => b.id === 'BT-WAIT-3')!;

      expect(bt1.statut).toBe('BT_PLANIFIE');
      expect(bt1.pdr_unblocked_by_po).toBe('CMD-2026-009');
      expect(bt1.work_order_stream?.length).toBe(1);
      expect(bt1.work_order_stream?.[0].type).toBe('PDR_UNBLOCKED');
      expect(bt1.work_order_stream?.[0].body).toContain('ROUL-6205');

      expect(bt2.statut).toBe('EN_ATTENTE_PDR');
      expect(bt3.statut).toBe('EN_ATTENTE_PDR');
    });

    it('store handleReceiveReplenishmentOrder preserves StockCalculationService math and auto-unblocks waiting BT + emits audit event', async () => {
      const store = useGmaoStore.getState();
      store.setRawStock([
        {
          id: 'STK-W1',
          ref: 'COUR-B52',
          designation: 'Courroie Trapézoïdale B52',
          stockInitial: 1,
          seuil: 3,
          prixUnitaire: 80,
        },
      ]);
      store.setMouvements([]);
      store.setWorkshopOrders([]);
      store.setNeedRequests([
        {
          id: 'ND-W1',
          code_demande: 'DB-W1-01',
          id_bt: 'BT-W1-WAIT',
          id_machine: 'MCH-09',
          id_technicien_demandeur: 'TECH-01',
          nom_technicien_demandeur: 'Tech Karim',
          material_class: 'PDR',
          id_ref_pdr: 'COUR-B52',
          designation_pdr: 'Courroie Trapézoïdale B52',
          quantite: 3,
          description_besoin: 'Courroie convoyeur',
          statut: 'APPROVISIONNEMENT',
          canal_appro: 'ACHAT',
          requires_material: true,
          date_creation: '2026-05-09T08:00:00Z',
          date_statut: '2026-05-09T08:00:00Z',
        },
      ]);
      store.setCorrectiveInterventions([
        {
          id: 'BT-W1-WAIT',
          num_bt: 'BT-W1-007',
          code_machine: 'MCH-09',
          statut: 'EN_ATTENTE_PDR',
          anomalie: 'Courroie cassée convoyeur',
        },
      ]);
      store.setReplenishmentOrders([
        {
          id: 'PO-W1-1',
          numero_commande: 'CMD-W1-2026',
          date_creation: '2026-05-09',
          statut: 'COMMANDE',
          fournisseur: 'Optibelt Maroc',
          priorite: 'URGENTE',
          items: [
            {
              ref: 'COUR-B52',
              designation: 'Courroie Trapézoïdale B52',
              quantite_demandee: 5,
              quantite_recue: 0,
              prix_unitaire_estime: 85,
              stock_actuel_moment: 1,
              seuil_alerte: 3,
            },
          ],
          montant_total_estime: 425,
          cree_par: 'Rachid',
        },
      ]);

      const unblockResult = await useGmaoStore
        .getState()
        .handleReceiveReplenishmentOrder(
          'PO-W1-1',
          [{ ref: 'COUR-B52', quantite_recue: 5, prix_unitaire_reel: 90 }],
          'BR-W1-900',
          'Magasinier Rachid',
          'RESPONSABLE_MAINTENANCE'
        );

      const nextState = useGmaoStore.getState();
      // Stock math invariant: stockInitial(1) + Entrée(5) - Sortie(0) = 6
      const liveStock = StockCalculationService.calculateStockActuel(
        nextState.rawStock[0],
        nextState.mouvements
      );
      expect(liveStock).toBe(6);

      // Need request advanced & BT auto-unblocked
      expect(
        unblockResult && typeof unblockResult === 'object' ? unblockResult.unblockedBtCodes : []
      ).toEqual(['BT-W1-007']);
      expect(nextState.needRequests.find((n) => n.id === 'ND-W1')?.statut).toBe('RECU_STRUCTURE');
      expect(
        nextState.correctiveInterventions.find((b) => b.id === 'BT-W1-WAIT')?.statut
      ).toBe('BT_PLANIFIE');

      // Audit event emitted
      const auditEvents = nextState.auditEvents || [];
      expect(
        auditEvents.some(
          (ev) => ev.actionType === 'BT_AUTO_UNBLOCKED_ON_PO_RECEIPT' && ev.entityId === 'PO-W1-1'
        )
      ).toBe(true);
    });
  });

  // =========================================================================
  // PILLAR 1B: Live Warranty Guard + Monthly Production Loss Cost
  // =========================================================================
  describe('Pillar 1B — Machine Warranty Guard & Monthly Production Loss Calculation', () => {
    it('evaluates active manufacturer warranty, derived commissioning warranty, active OEM contract, and expired assets', () => {
      const underWarrantyMachine: IMachine = {
        id: 'MCH-NEW-1',
        id_machine_registered: 'MCH-NEW-1',
        designation: 'Compresseur Atlas Copco GA55',
        date_fin_garantie: '2026-08-15',
        fournisseur_garantie: 'Atlas Copco OEM',
      };
      const resActive = evaluateMachineWarrantyGuard(underWarrantyMachine, [], '2026-05-10');
      expect(resActive.isCovered).toBe(true);
      expect(resActive.isUnderWarranty).toBe(true);
      expect(resActive.severity).toBe('ACTIVE_WARRANTY');
      expect(resActive.daysRemaining).toBe(97);
      expect(resActive.supplierName).toBe('Atlas Copco OEM');

      // Derived warranty from commissioning + duree_garantie_mois (expiring soon <= 60 days)
      const derivedMachine: IMachine = {
        id: 'MCH-DER-2',
        id_machine_registered: 'MCH-DER-2',
        designation: 'Extrudeuse Battenfeld',
        date_mise_en_service: '2024-06-01',
        duree_garantie_mois: 24,
        fournisseur_garantie: 'Battenfeld SAV',
      };
      const resDerived = evaluateMachineWarrantyGuard(derivedMachine, [], '2026-05-10');
      expect(resDerived.isCovered).toBe(true);
      expect(resDerived.warrantyEndDate).toBe('2026-06-01');
      expect(resDerived.isExpiringSoon).toBe(true);

      // Expired warranty BUT covered by active supplier SLA contract
      const contractMachine: IMachine = {
        id: 'MCH-OLD-3',
        id_machine_registered: 'MCH-OLD-3',
        designation: 'Chiller Trane 400kW',
        date_fin_garantie: '2024-01-01',
      };
      const contracts: ISupplierContract[] = [
        {
          id: 'CTR-1',
          contractNumber: 'SLA-TRANE-2026',
          supplierName: 'Trane Service',
          category: 'CONSTRUCTEUR_OEM',
          contractType: 'ASTREINTE_SLA',
          coveredMachineCodes: ['MCH-OLD-3'],
          startDate: '2026-01-01',
          endDate: '2026-12-31',
          slaResponseHours: 4,
          slaResolutionHours: 24,
          annualCost: 48000,
          isActive: true,
          createdBy: 'ADMIN',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ];
      const resContract = evaluateMachineWarrantyGuard(contractMachine, contracts, '2026-05-10');
      expect(resContract.isCovered).toBe(true);
      expect(resContract.isUnderWarranty).toBe(false);
      expect(resContract.isContractCovered).toBe(true);
      expect(resContract.severity).toBe('CONTRACT_COVERED');
      expect(resContract.contractCode).toBe('SLA-TRANE-2026');

      // Expired and no contract
      const resNone = evaluateMachineWarrantyGuard(contractMachine, [], '2026-05-10');
      expect(resNone.isCovered).toBe(false);
      expect(resNone.severity).toBe('NONE');
    });

    it('renders WarrantyGuardBanner when covered and renders null when uncovered', () => {
      const covered = evaluateMachineWarrantyGuard(
        {
          id: 'MCH-W1',
          id_machine_registered: 'MCH-W1',
          designation: 'Presse 200T',
          date_fin_garantie: '2026-11-30',
          fournisseur_garantie: 'Schuler OEM',
        },
        [],
        '2026-05-10'
      );

      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      act(() => {
        root.render(<WarrantyGuardBanner guard={covered} />);
      });
      expect(container.querySelector('[data-testid="warranty-guard-banner"]')).not.toBeNull();
      expect(container.textContent).toContain('Schuler OEM');
      expect(container.textContent).toContain('2026-11-30');

      act(() => {
        root.render(<WarrantyGuardBanner guard={null} />);
      });
      expect(container.querySelector('[data-testid="warranty-guard-banner"]')).toBeNull();

      act(() => {
        root.unmount();
      });
      container.remove();
    });

    it('calculates exact monthly productionLossCost and totalIndustrialImpactCost while excluding unapproved claims', () => {
      const report = MonthlyReportCalculationService.calculateMonthlyReport({
        month: '2026-05',
        machines: [
          {
            id: 'MCH-A',
            id_machine_registered: 'MCH-A',
            designation: 'Ligne Embouteillage A',
            asset_class: 'PRODUCTION',
            cout_arret_horaire: 1500,
          },
          {
            id: 'MCH-B',
            id_machine_registered: 'MCH-B',
            designation: 'Ligne Conditionnement B',
            asset_class: 'PRODUCTION',
            cout_arret_horaire: 800,
          },
        ],
        correctiveInterventions: [
          {
            id: 'BT-1',
            code_machine: 'MCH-A',
            statut: 'CLOTURE',
            validation_status: 'APPROVED',
            date_cloture: '2026-05-12',
            temps_arret_minutes: 120, // 2h * 1500 = 3000
            cout_pdr: 450,
          },
          {
            id: 'BT-2',
            code_machine: 'MCH-B',
            statut: 'CLOTURE',
            validation_status: 'APPROVED',
            date_cloture: '2026-05-18',
            temps_arret_minutes: 90, // 1.5h * 800 = 1200
            cout_pdr: 200,
          },
          {
            // Pending Maker-Checker validation -> MUST be excluded from productionLossCost!
            id: 'BT-UNAPPROVED',
            code_machine: 'MCH-A',
            statut: 'EN_ATTENTE_VALIDATION',
            validation_status: 'PENDING_VALIDATION',
            date_demande: '2026-05-20',
            temps_arret_minutes: 240,
            cout_pdr: 900,
          },
        ],
      });

      expect(report.machinesWithDowntimeCostCount).toBe(2);
      expect(report.totalOfficialMaintenanceCost).toBe(650);
      expect(report.productionLossCost).toBe(4200);
      expect(report.totalIndustrialImpactCost).toBe(4850);

      const rowA = report.machineCostBreakdown.find((r) => r.machineCode === 'MCH-A');
      const rowB = report.machineCostBreakdown.find((r) => r.machineCode === 'MCH-B');
      expect(rowA?.productionLossCost).toBe(3000);
      expect(rowB?.productionLossCost).toBe(1200);
    });
  });

  // =========================================================================
  // PILLAR 1C: Local WebP Media Vault (LRU + Validation) & Work Order Stream RBAC
  // =========================================================================
  describe('Pillar 1C — workOrderMediaVault & Work Order Stream Store Action', () => {
    it('stores, retrieves, and evicts blobs via LRU while rejecting invalid mediaId or disallowed MIME', async () => {
      const blobA = new Blob(
        [new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])],
        { type: 'image/webp' }
      );
      const blobB = new Blob([new Uint8Array(64)], { type: 'image/webp' });
      const blobC = new Blob([new Uint8Array(64)], { type: 'image/jpeg' });

      await expect(
        putWorkOrderMediaBlob({
          mediaId: '../evil',
          blob: blobA,
          mimeType: 'image/webp',
        })
      ).rejects.toThrow(/Identifiant média invalide/i);

      await expect(
        putWorkOrderMediaBlob({
          mediaId: 'WOM_VALID_SVG',
          blob: blobA,
          mimeType: 'image/svg+xml' as any,
        })
      ).rejects.toThrow(/Type MIME non autorisé/i);

      await putWorkOrderMediaBlob(
        { mediaId: 'WOM_TEST_A1', blob: blobA, mimeType: 'image/webp', width: 800, height: 600 },
        { maxRecords: 2 }
      );
      await new Promise((r) => setTimeout(r, 5));
      await putWorkOrderMediaBlob(
        { mediaId: 'WOM_TEST_B2', blob: blobB, mimeType: 'image/webp', width: 800, height: 600 },
        { maxRecords: 2 }
      );
      await new Promise((r) => setTimeout(r, 5));
      // Touch A1 so B2 becomes oldest in LRU
      const fetchedA = await getWorkOrderMediaBlob('WOM_TEST_A1');
      expect(fetchedA?.mediaId).toBe('WOM_TEST_A1');
      await new Promise((r) => setTimeout(r, 5));

      // Insert C3 with maxRecords=2 -> B2 evicted, A1 & C3 retained
      await putWorkOrderMediaBlob(
        { mediaId: 'WOM_TEST_C3', blob: blobC, mimeType: 'image/jpeg' },
        { maxRecords: 2 }
      );

      const stats = await getWorkOrderMediaStats();
      expect(stats.count).toBe(2);
      expect(await getWorkOrderMediaBlob('WOM_TEST_A1')).not.toBeNull();
      expect(await getWorkOrderMediaBlob('WOM_TEST_C3')).not.toBeNull();
      expect(await getWorkOrderMediaBlob('WOM_TEST_B2')).toBeNull();
    });

    it('enforces VIEWER read-only guard and stores lightweight photo metadata without raw base64', () => {
      const store = useGmaoStore.getState();
      store.setCorrectiveInterventions([
        {
          id: 'BT-STR-1',
          num_bt: 'BT-2026-0777',
          code_machine: 'MCH-01',
          statut: 'EN_COURS',
          anomalie: 'Fuite vérin',
        },
      ]);

      // VIEWER blocked
      const viewerRes = useGmaoStore.getState().handleAppendWorkOrderStreamEntry('BT-STR-1', {
        type: 'COMMENT',
        body: 'Tentative lecture seule',
        actorRole: 'VIEWER',
      });
      expect(viewerRes.valid).toBe(false);

      // Invalid mediaId (raw data URI or path traversal) blocked
      const badMediaRes = useGmaoStore.getState().handleAppendWorkOrderStreamEntry('BT-STR-1', {
        type: 'PHOTO_BEFORE',
        body: 'Constat',
        actorRole: 'TECHNICIEN',
        attachment: {
          mediaId: 'data:image/png;base64,AAAA',
          mimeType: 'image/webp',
          sizeBytes: 1024,
        },
      });
      expect(badMediaRes.valid).toBe(false);

      // Valid TECHNICIEN photo entry accepted
      const okRes = useGmaoStore.getState().handleAppendWorkOrderStreamEntry('BT-STR-1', {
        type: 'PHOTO_BEFORE',
        body: 'Fuite huile visible sur joint tige',
        actorRole: 'TECHNICIEN',
        actorId: 'TECH-01',
        actorName: 'Karim Tech',
        attachment: {
          mediaId: 'WOM_2026_abc123',
          mimeType: 'image/webp',
          sizeBytes: 42800,
          width: 1024,
          height: 768,
          uploadedToLan: false,
        },
      });
      expect(okRes.valid).toBe(true);

      const updatedBt = useGmaoStore
        .getState()
        .correctiveInterventions.find((b) => b.id === 'BT-STR-1');
      expect(updatedBt?.work_order_stream?.length).toBe(1);
      expect(updatedBt?.work_order_stream?.[0].attachment?.mediaId).toBe('WOM_2026_abc123');
      // Zero base64 data persisted on the BT object
      expect(JSON.stringify(updatedBt)).not.toContain('data:image');
    });
  });
});
