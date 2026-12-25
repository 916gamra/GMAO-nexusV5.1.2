import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGmaoStore } from '../../store/useGmaoStore';
import { StockCalculationService } from '../../domain/pdr/services/StockCalculationService';
import {
  DEFAULT_SLA_POLICY_CONFIG,
  evaluateCorrectiveSlaPortfolio,
} from '../../domain/corrective/slaGovernanceService';
import { computeStockMrpForecast } from '../../domain/stock/stockMrpForecastService';
import { computeVendorScorecard } from '../../domain/compliance/vendorScorecardService';
import SlaGovernancePanel from '../../presentation/pages/corrective/components/SlaGovernancePanel';
import StockMrpForecastModal from '../../presentation/pages/stock/components/StockMrpForecastModal';
import VendorScorecardTab from '../../presentation/pages/compliance/components/VendorScorecardTab';
import type { IMachine, IMouvement, IStockItem } from '../../types/domain';
import type { IReplenishmentOrder } from '../../types/replenishment';
import type { ISupplierContract } from '../../types/complianceGovernance';
import type { CorrectiveInterventionItem, SortieExterneItem } from '../../types/store';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'USR-ADMIN',
      nom: 'Admin Central',
      username: 'admin',
      role: 'ADMIN',
    },
  }),
}));

describe('Wave 3 Industrial Capabilities (SLA Watchdog, Stock MRP Forecast, Vendor OTIF Scorecard)', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    useGmaoStore.setState({
      machines: [
        {
          id: 'M-CRIT-1',
          id_machine_registered: 'M-CRIT-1',
          code: 'M-CRIT-1',
          designation: 'Extrudeuse Principale L1',
          criticite: 'A',
          cout_arret_horaire: 1200,
          status: 'ACTIVE',
        } as unknown as IMachine,
        {
          id: 'M-STD-2',
          id_machine_registered: 'M-STD-2',
          code: 'M-STD-2',
          designation: 'Convoyeur Secondaire',
          criticite: 'C',
          cout_arret_horaire: 200,
          status: 'ACTIVE',
        } as unknown as IMachine,
      ],
      correctiveInterventions: [],
      rawStock: [],
      mouvements: [],
      replenishmentOrders: [],
      sortieDemands: [],
      needRequests: [],
      auditEvents: [],
    });
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    container.remove();
  });

  // =========================================================================
  // PILLAR 3A — SLA WATCHDOG & ESCALATION ENGINE
  // =========================================================================
  describe('Pillar 3A: Corrective SLA Watchdog & Escalation Engine', () => {
    it('evaluates priority targets, Criticality A tightening, PDR pause, and production loss exposure', () => {
      const machines = useGmaoStore.getState().machines as IMachine[];
      const interventions: CorrectiveInterventionItem[] = [
        // 1. Criticality A machine + HAUTE => target = 4h * 0.75 = 3h. Elapsed = 5h => BREACHED, exposure = 5 * 1200 = 6000
        {
          id: 'WO-BREACH',
          num_bt: 'BT-2026-101',
          code_machine: 'M-CRIT-1',
          statut: 'EN_COURS',
          priorite: 'HAUTE',
          arret_machine: 'OUI',
          anomalie: 'Arrêt moteur principal extrudeuse',
          created_at: '2026-06-10T05:00:00.000Z',
        } as CorrectiveInterventionItem,
        // 2. Standard machine + HAUTE => target = 4h. Elapsed = 3.2h (80% >= 75%) => AT_RISK
        {
          id: 'WO-RISK',
          num_bt: 'BT-2026-102',
          code_machine: 'M-STD-2',
          statut: 'BT_PLANIFIE',
          priorite: 'HAUTE',
          arret_machine: 'OUI',
          anomalie: 'Capteur dérive bande',
          created_at: '2026-06-10T06:48:00.000Z',
        } as CorrectiveInterventionItem,
        // 3. EN_ATTENTE_PDR with pauseDuringPdrWait=true => PAUSED_PDR (does not breach SLA)
        {
          id: 'WO-PDR',
          num_bt: 'BT-2026-103',
          code_machine: 'M-STD-2',
          statut: 'EN_ATTENTE_PDR',
          priorite: 'HAUTE',
          anomalie: 'Attente réducteur neuf',
          created_at: '2026-06-08T08:00:00.000Z',
        } as CorrectiveInterventionItem,
        // 4. Closed in 2h against 24h target => MET
        {
          id: 'WO-MET',
          num_bt: 'BT-2026-104',
          code_machine: 'M-STD-2',
          statut: 'CLOTURE',
          action_fermee: 'OUI',
          priorite: 'MOYENNE',
          anomalie: 'Réglage fin de course',
          created_at: '2026-06-10T06:00:00.000Z',
          updated_at: '2026-06-10T08:00:00.000Z',
        } as CorrectiveInterventionItem,
      ];

      const summary = evaluateCorrectiveSlaPortfolio({
        interventions,
        machines,
        policy: DEFAULT_SLA_POLICY_CONFIG,
        referenceTimeIso: '2026-06-10T10:00:00.000Z',
      });

      expect(summary.breachedCount).toBe(1);
      expect(summary.atRiskCount).toBe(1);
      expect(summary.pausedPdrCount).toBe(1);
      expect(summary.closedMetCount).toBe(1);
      expect(summary.byId['WO-BREACH'].targetHours).toBe(3);
      expect(summary.byId['WO-BREACH'].slaStatus).toBe('BREACHED');
      expect(summary.byId['WO-BREACH'].productionLossExposure).toBe(6000);
      expect(summary.byId['WO-RISK'].slaStatus).toBe('AT_RISK');
      expect(summary.byId['WO-PDR'].slaStatus).toBe('PAUSED_PDR');
      expect(summary.byId['WO-MET'].slaStatus).toBe('MET');
      // 3 evaluated (WO-BREACH, WO-RISK, WO-MET; WO-PDR paused): 2 compliant (MET + AT_RISK) / 3 = 66.7%
      expect(summary.complianceRatePct).toBe(66.7);
      expect(summary.escalationQueue[0].woId).toBe('WO-BREACH');
    });

    it('enforces RBAC & state guards on handleEscalateCorrectiveSla and appends stream + audit event', () => {
      useGmaoStore.setState({
        correctiveInterventions: [
          {
            id: 'WO-OPEN-1',
            num_bt: 'BT-OPEN-1',
            code_machine: 'M-CRIT-1',
            statut: 'EN_COURS',
            priorite: 'MOYENNE',
            anomalie: 'Surchauffe palier',
          } as CorrectiveInterventionItem,
          {
            id: 'WO-CLOSED-1',
            num_bt: 'BT-CLOSED-1',
            code_machine: 'M-STD-2',
            statut: 'CLOTURE',
            action_fermee: 'OUI',
            priorite: 'MOYENNE',
            anomalie: 'Déjà fermé',
          } as CorrectiveInterventionItem,
        ],
      });

      // RBAC fail-closed: TECHNICIEN & VIEWER denied
      const deniedTech = useGmaoStore.getState().handleEscalateCorrectiveSla('WO-OPEN-1', {
        actorRole: 'TECHNICIEN',
        reason: 'Tentative non autorisée',
      });
      expect(deniedTech.valid).toBe(false);

      // Illegal state: closed WO cannot be escalated
      const deniedClosed = useGmaoStore.getState().handleEscalateCorrectiveSla('WO-CLOSED-1', {
        actorRole: 'ADMIN',
      });
      expect(deniedClosed.valid).toBe(false);

      // Valid manager escalation
      const ok = useGmaoStore.getState().handleEscalateCorrectiveSla('WO-OPEN-1', {
        actorRole: 'RESPONSABLE_MAINTENANCE',
        actorId: 'USR-RESP',
        actorName: 'Responsable Maintenance',
        reason: 'Dépassement SLA sur machine critique A',
      });
      expect(ok.valid).toBe(true);
      expect(ok.intervention?.priorite).toBe('HAUTE');
      expect((ok.intervention as any)?.sla_escalation_count).toBe(1);
      expect(ok.intervention?.work_order_stream?.length).toBe(1);
      expect(ok.intervention?.work_order_stream?.[0].body).toContain('[ESCALADE SLA #1]');

      const auditEv = useGmaoStore
        .getState()
        .auditEvents.find((e) => e.actionType === 'CORRECTIVE_SLA_ESCALATED');
      expect(auditEv).toBeTruthy();
      expect(auditEv?.entityId).toBe('WO-OPEN-1');
    });

    it('renders SlaGovernancePanel and fires 1-click escalation callback', () => {
      const onEscalateSla = vi.fn();
      const machines = useGmaoStore.getState().machines as IMachine[];
      const oldDate = new Date(Date.now() - 8 * 3_600_000).toISOString();

      root = createRoot(container);
      act(() => {
        root!.render(
          <SlaGovernancePanel
            interventions={[
              {
                id: 'WO-UI-1',
                num_bt: 'BT-UI-01',
                code_machine: 'M-CRIT-1',
                statut: 'EN_COURS',
                priorite: 'HAUTE',
                arret_machine: 'OUI',
                anomalie: 'Défaut critique variateur',
                created_at: oldDate,
              } as CorrectiveInterventionItem,
            ]}
            machines={machines}
            canManageSla={true}
            onEscalateSla={onEscalateSla}
          />
        );
      });

      expect(container.querySelector('[data-testid="sla-governance-panel"]')).not.toBeNull();
      const expandBtn = container.querySelector('[data-testid="sla-expand-queue-btn"]') as HTMLButtonElement;
      act(() => {
        expandBtn.click();
      });

      const escBtn = container.querySelector('[data-testid="sla-escalate-btn-WO-UI-1"]') as HTMLButtonElement;
      expect(escBtn).not.toBeNull();
      act(() => {
        escBtn.click();
      });
      expect(onEscalateSla).toHaveBeenCalledTimes(1);
      expect(onEscalateSla.mock.calls[0][0]).toBe('WO-UI-1');
    });
  });

  // =========================================================================
  // PILLAR 3B — STOCK MRP, DAYS-OF-COVER & DYNAMIC ROP FORECASTER
  // =========================================================================
  describe('Pillar 3B: Stock MRP, Days-of-Cover & Dynamic ROP Forecaster', () => {
    it('computes Days-of-Cover, dynamic ROP, safety stock, and excludes archived items without altering Stock Math', () => {
      const stockItems: IStockItem[] = [
        {
          id: 'ST-FAST',
          ref: 'ROUL-6308',
          designation: 'Roulement SKF 6308-2RS',
          stock_initial: 50,
          seuil_min: 3,
          prix_unitaire: 250,
          criticite: 'A',
          delai_livraison_jours: 15,
          fournisseur: 'SKF Distribution',
        } as unknown as IStockItem,
        {
          id: 'ST-ARCH',
          ref: 'OLD-PART',
          designation: 'Article archivé',
          stock_initial: 100,
          seuil_min: 5,
          prix_unitaire: 100,
          status: 'ARCHIVEE',
        } as unknown as IStockItem,
      ];

      // 45 units consumed across 90 days => ADC = 0.5/day; stockActuel = 50 - 45 = 5 units
      // Days of cover = floor(5 / 0.5) = 10 days <= 15 days lead time => RUPTURE_IMMINENTE!
      const mouvements: IMouvement[] = [
        { id: 'M1', ref: 'ROUL-6308', type: 'Sortie', quantite: 15, date: '2026-04-01' } as IMouvement,
        { id: 'M2', ref: 'ROUL-6308', type: 'Sortie', quantite: 15, date: '2026-05-01' } as IMouvement,
        { id: 'M3', ref: 'ROUL-6308', type: 'Sortie', quantite: 15, date: '2026-06-01' } as IMouvement,
      ];

      const report = computeStockMrpForecast({
        stockItems,
        mouvements,
        lookbackDays: 90,
        defaultLeadTimeDays: 14,
        reviewCycleDays: 30,
        referenceDateYmd: '2026-06-10',
      });

      // Archived SKU excluded
      expect(report.items).toHaveLength(1);
      const item = report.items[0];
      expect(item.ref).toBe('ROUL-6308');
      expect(item.stockActuel).toBe(5);
      expect(item.averageDailyConsumption).toBe(0.5);
      expect(item.daysOfCover).toBe(10);
      expect(item.riskTier).toBe('RUPTURE_IMMINENTE');
      expect(item.dynamicRop).toBeGreaterThan(item.currentSeuilMin);
      expect(item.mrpSuggestedOrderQty).toBeGreaterThan(0);

      // Stock Calculation Invariant verified untouched
      expect(StockCalculationService.calculateStockActuel(stockItems[0], mouvements)).toBe(5);
    });

    it('applies dynamic ROP via RBAC-guarded handleApplyMrpReorderPoints without mutating stock_initial or movements', () => {
      const initialItem = {
        id: 'ST-1',
        ref: 'COUR-B52',
        designation: 'Courroie B52',
        stock_initial: 20,
        seuil_min: 2,
        stock_min: 2,
        prix_unitaire: 120,
      } as unknown as IStockItem;

      useGmaoStore.setState({
        rawStock: [initialItem],
        mouvements: [
          { id: 'M-1', ref: 'COUR-B52', type: 'Sortie', quantite: 6, date: '2026-06-01' } as IMouvement,
        ],
      });

      // RBAC fail-closed: VIEWER blocked
      const denied = useGmaoStore.getState().handleApplyMrpReorderPoints({
        updates: [{ ref: 'COUR-B52', nextSeuilMin: 12 }],
        actorRole: 'VIEWER',
      });
      expect(denied.success).toBe(false);
      expect((useGmaoStore.getState().rawStock[0] as any).seuil_min).toBe(2);

      // Allowed for ADMIN/MAGASINIER
      const ok = useGmaoStore.getState().handleApplyMrpReorderPoints({
        updates: [{ ref: 'COUR-B52', nextSeuilMin: 12 }],
        actorRole: 'ADMIN',
        reason: 'Calibrage MRP 90j',
      });
      expect(ok.success).toBe(true);
      expect(ok.updatedCount).toBe(1);

      const updatedItem = useGmaoStore.getState().rawStock[0] as any;
      expect(updatedItem.seuil_min).toBe(12);
      expect(updatedItem.stock_initial).toBe(20); // Untouched!
      expect(useGmaoStore.getState().mouvements).toHaveLength(1); // Untouched!
      expect(
        StockCalculationService.calculateStockActuel(updatedItem, useGmaoStore.getState().mouvements)
      ).toBe(14);

      const auditEv = useGmaoStore
        .getState()
        .auditEvents.find((e) => e.actionType === 'STOCK_MRP_ROP_APPLIED');
      expect(auditEv).toBeTruthy();
    });

    it('renders StockMrpForecastModal and displays imminent stockout forecast row', () => {
      const todayYmd = new Date().toISOString().slice(0, 10);
      const stockItems: IStockItem[] = [
        {
          id: 'ST-UI',
          ref: 'FILTRE-HYD-10',
          designation: 'Filtre Hydraulique 10µm',
          stock_initial: 20,
          seuil_min: 2,
          prix_unitaire: 300,
          criticite: 'A',
          delai_livraison_jours: 20,
        } as unknown as IStockItem,
      ];
      const mouvements: IMouvement[] = [
        { id: 'M-UI', ref: 'FILTRE-HYD-10', type: 'Sortie', quantite: 18, date: todayYmd } as IMouvement,
      ];

      root = createRoot(container);
      act(() => {
        root!.render(
          <StockMrpForecastModal
            isOpen={true}
            onClose={vi.fn()}
            stockItems={stockItems}
            mouvements={mouvements}
            canEditStock={true}
          />
        );
      });

      expect(container.querySelector('[data-testid="stock-mrp-forecast-modal"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="mrp-imminent-count"]')?.textContent).toBe('1');
      expect(container.querySelector('[data-testid="mrp-row-FILTRE-HYD-10"]')).not.toBeNull();
    });
  });

  // =========================================================================
  // PILLAR 3C — SUPPLIER OTIF & SUBCONTRACTOR SCORECARD
  // =========================================================================
  describe('Pillar 3C: Supplier OTIF & Subcontractor Performance Scorecard', () => {
    it('unifies PO OTIF, external repair rework detection (<90d), and contract health into graded vendor scores', () => {
      const pos: IReplenishmentOrder[] = [
        {
          id: 'PO-1',
          numero_commande: 'BC-2026-001',
          date_creation: '2026-04-01',
          date_commande: '2026-04-01',
          date_reception_reelle: '2026-04-08', // 7 days <= 14 => On-Time & In-Full
          fournisseur: 'SKF Indus',
          statut: 'RECU_CONFORME',
          cree_par: 'Admin',
          montant_total_estime: 10000,
          montant_total_reel: 10000,
          items: [
            {
              ref: 'ROUL-6308',
              designation: 'Roulement',
              quantite_demandee: 10,
              quantite_recue: 10,
              prix_unitaire_estime: 1000,
              stock_actuel_moment: 2,
              seuil_alerte: 5,
            },
          ],
        },
        {
          id: 'PO-2',
          numero_commande: 'BC-2026-002',
          date_creation: '2026-03-01',
          date_commande: '2026-03-01',
          date_reception_reelle: '2026-04-10', // 40 days > 14 => Late!
          fournisseur: 'Atelier Bobinage Retards',
          statut: 'RECU_CONFORME',
          cree_par: 'Admin',
          montant_total_estime: 5000,
          items: [
            {
              ref: 'KIT-BOB',
              designation: 'Kit bobinage',
              quantite_demandee: 5,
              quantite_recue: 3, // Short delivery!
              prix_unitaire_estime: 1000,
              stock_actuel_moment: 0,
              seuil_alerte: 2,
            },
          ],
        },
      ];

      const sortiesExterne: SortieExterneItem[] = [
        {
          id: 'EXT-1',
          prestataire: 'Atelier Bobinage Retards',
          code_machine: 'M-CRIT-1',
          date_sortie: '2026-02-01',
          date_retour_reelle: '2026-02-25',
          statut: 'RETOURNE',
          cout_reel: 8000,
        } as unknown as SortieExterneItem,
        {
          id: 'EXT-2',
          prestataire: 'Atelier Bobinage Retards',
          code_machine: 'M-CRIT-1', // Same machine sent again within 35 days => REPRISE_QUALITE!
          date_sortie: '2026-03-08',
          date_retour_reelle: '2026-03-30',
          statut: 'RETOURNE',
          cout_reel: 6000,
        } as unknown as SortieExterneItem,
      ];

      const contracts: ISupplierContract[] = [
        {
          id: 'CTR-1',
          supplierName: 'SKF Indus',
          category: 'FOURNISSEUR_PDR',
          contractType: 'APPRO_PDR',
          startDate: '2026-01-01',
          endDate: '2026-12-31',
          slaResponseHours: 24,
          slaResolutionHours: 72,
          annualCost: 25000,
          coveredMachineCodes: [],
          isActive: true,
          createdBy: 'ADMIN',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
        {
          id: 'CTR-2',
          supplierName: 'Atelier Bobinage Retards',
          category: 'ATELIER_EXTERNE',
          contractType: 'PONCTUEL',
          startDate: '2024-01-01',
          endDate: '2025-12-31', // Expired!
          slaResponseHours: 48,
          slaResolutionHours: 120,
          coveredMachineCodes: [],
          isActive: true,
          createdBy: 'ADMIN',
          createdAt: '2024-01-01T00:00:00Z',
          updatedAt: '2024-01-01T00:00:00Z',
        },
      ];

      const report = computeVendorScorecard({
        replenishmentOrders: pos,
        sortiesExterne,
        supplierContracts: contracts,
        targetPoLeadTimeDays: 14,
        referenceDateYmd: '2026-06-10',
      });

      expect(report.vendors).toHaveLength(2);
      const skf = report.vendors.find((v) => v.vendorName === 'SKF Indus')!;
      const bad = report.vendors.find((v) => v.vendorName === 'Atelier Bobinage Retards')!;

      expect(skf.otifRatePct).toBe(100);
      expect(skf.grade).toBe('A_STRATEGIQUE');
      expect(skf.riskFlags).toHaveLength(0);

      expect(bad.otifRatePct).toBe(0);
      expect(bad.reworkCount).toBe(1);
      expect(bad.grade).toBe('D_CRITIQUE');
      expect(bad.riskFlags).toContain('RETARD_RECURRENT');
      expect(bad.riskFlags).toContain('REPRISE_QUALITE');
      expect(bad.riskFlags).toContain('CONTRAT_EXPIRE');
    });

    it('renders VendorScorecardTab with computed KPIs and vendor rows', () => {
      root = createRoot(container);
      act(() => {
        root!.render(
          <VendorScorecardTab
            replenishmentOrders={[
              {
                id: 'PO-UI',
                numero_commande: 'BC-UI-1',
                date_creation: '2026-05-01',
                date_commande: '2026-05-01',
                date_reception_reelle: '2026-05-06',
                fournisseur: 'Siemens Maroc',
                statut: 'RECU_CONFORME',
                cree_par: 'Admin',
                montant_total_estime: 15000,
                items: [
                  {
                    ref: 'VAR-G120',
                    designation: 'Variateur G120',
                    quantite_demandee: 1,
                    quantite_recue: 1,
                    prix_unitaire_estime: 15000,
                    stock_actuel_moment: 0,
                    seuil_alerte: 1,
                  },
                ],
              },
            ]}
            sortiesExterne={[]}
            supplierContracts={[]}
          />
        );
      });

      expect(container.querySelector('[data-testid="vendor-scorecard-tab"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="vendor-avg-otif"]')?.textContent).toBe('100%');
      expect(container.querySelector('[data-testid="vendor-row-SIEMENS MAROC"]')).not.toBeNull();
    });
  });
});
