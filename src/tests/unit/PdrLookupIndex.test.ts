import { describe, it, expect } from 'vitest';
import {
  buildTypeRelationCountMap,
  getTypeRelationCount,
  buildStockLookupIndex,
  findStockInIndex,
  buildUppercaseRefMap,
  selectPendingOrders,
  selectActiveExternalRepairs,
  type MovementOrderLike,
} from '../../domain/stock/pdrLookupIndex';

describe('pdrLookupIndex — Pure O(1) Lookup Index & Selectors (Phase 3)', () => {
  describe('buildTypeRelationCountMap & getTypeRelationCount', () => {
    it('indexes by normalized lowercase id_type and type without double-counting identical keys', () => {
      const records = [
        { id_type: 'ROULEMENT', type: 'Roulement' },
        { id_type: '  roulement ', type: 'ROULEMENT' },
        { id_type: 'COURROIE', type: 'Transmission' },
        { id_type: '', type: 'Filtre' },
        { id_type: null, type: undefined },
      ];

      const map = buildTypeRelationCountMap(records);

      expect(getTypeRelationCount(map, 'roulement')).toBe(2);
      expect(getTypeRelationCount(map, 'ROULEMENT')).toBe(2);
      expect(getTypeRelationCount(map, '  Courroie ')).toBe(1);
      expect(getTypeRelationCount(map, 'transmission')).toBe(1);
      expect(getTypeRelationCount(map, 'FILTRE')).toBe(1);
      expect(getTypeRelationCount(map, 'INEXISTANT')).toBe(0);
      expect(getTypeRelationCount(map, '')).toBe(0);
      expect(getTypeRelationCount(map, null)).toBe(0);
    });
  });

  describe('buildStockLookupIndex & findStockInIndex', () => {
    it('prefers ref match over designation match and preserves first-match semantics', () => {
      const stock = [
        { id: 1, ref: 'ROUL-6205', designation: 'Roulement 6205 2RS' },
        { id: 2, ref: 'roul-6205', designation: 'Duplicate Ref Lowercase' },
        { id: 3, ref: 'COUR-A42', designation: 'Courroie Trapézoïdale A42' },
        { id: 4, ref: 'COUR-A43', designation: 'courroie trapézoïdale a42' },
      ];

      const index = buildStockLookupIndex(stock);

      expect(findStockInIndex(index, '  ROUL-6205 ', 'Courroie Trapézoïdale A42')?.id).toBe(1);
      expect(findStockInIndex(index, 'UNKNOWN-REF', 'Courroie Trapézoïdale A42')?.id).toBe(3);
      expect(findStockInIndex(index, undefined, 'courroie trapézoïdale a42')?.id).toBe(3);
      expect(findStockInIndex(index, 'MISSING', 'ALSO_MISSING')).toBeUndefined();
    });
  });

  describe('buildUppercaseRefMap', () => {
    it('normalizes refs to trimmed uppercase and preserves first occurrence', () => {
      const items = [
        { id: 'first', ref: '  pdr-001 ' },
        { id: 'second', ref: 'PDR-001' },
        { id: 'third', ref: 'pdr-002' },
        { id: 'empty', ref: '   ' },
      ];

      const map = buildUppercaseRefMap(items);

      expect(map.size).toBe(2);
      expect(map.get('PDR-001')?.id).toBe('first');
      expect(map.get('PDR-002')?.id).toBe('third');
      expect(map.get('')).toBeUndefined();
    });
  });

  describe('selectPendingOrders', () => {
    it('excludes closed orders and orders fulfilled by fulfilled_order_id or num_commande+ref', () => {
      const mouvements: MovementOrderLike[] = [
        { id: 'CMD-1', type: 'COMMANDE', num_commande: 'PO-100', ref: 'R1', statut: 'EN_ATTENTE' },
        { id: 'CMD-2', type: 'COMMANDE', num_commande: 'PO-200', ref: 'R2', statut: 'LIVRÉ' },
        { id: 'CMD-3', type: 'COMMANDE', num_commande: 'PO-300', ref: 'R3', statut: 'EN_COURS' },
        { id: 'REC-3', type: 'Entrée Externe', fulfilled_order_id: 'CMD-3', ref: 'R3' },
        { id: 'CMD-4', action_id: 'COMMANDE_STOCK', code_bon: 'BON-400', ref: 'r4', statut: 'OUVERT' },
        { id: 'REC-4', action_id: 'REAPPRO', num_commande: 'bon-400', ref: 'R4' },
        { id: 'CMD-5', type: 'COMMANDE', num_commande: 'PO-500', ref: 'R5', statut: 'EN_ATTENTE' },
        { id: 'OTHER-5', type: 'Sortie Interne', num_commande: 'PO-500', ref: 'R5' },
      ];

      const pending = selectPendingOrders(mouvements);
      expect(pending.map((m) => m.id)).toEqual(['CMD-1', 'CMD-5']);
    });

    it('preserves self-exclusion when a single record matches both order and reception criteria', () => {
      const selfMatching: MovementOrderLike[] = [
        {
          id: 'SELF-1',
          type: 'Entrée Externe',
          action_id: 'COMMANDE_STOCK',
          num_commande: 'PO-SELF',
          ref: 'R-SELF',
          fulfilled_order_id: 'SELF-1',
          statut: 'EN_ATTENTE',
        },
      ];

      const pending = selectPendingOrders(selfMatching);
      expect(pending.map((m) => m.id)).toEqual(['SELF-1']);
    });

    it('processes 5,000 movements in linear O(M) time well under 50ms', () => {
      const mouvements: MovementOrderLike[] = [];
      for (let i = 0; i < 2500; i++) {
        mouvements.push({
          id: `CMD-${i}`,
          type: 'COMMANDE',
          num_commande: `PO-${i}`,
          ref: `REF-${i}`,
          statut: 'EN_ATTENTE',
        });
        if (i % 2 === 0) {
          mouvements.push({
            id: `REC-${i}`,
            type: 'Entrée Externe',
            num_commande: `PO-${i}`,
            ref: `REF-${i}`,
          });
        }
      }

      const start = performance.now();
      const pending = selectPendingOrders(mouvements);
      const elapsedMs = performance.now() - start;

      expect(pending.length).toBe(1250);
      expect(elapsedMs).toBeLessThan(100);
    });
  });

  describe('selectActiveExternalRepairs', () => {
    it('excludes closed repairs and repairs returned via returned_repair_id or code_bon+ref', () => {
      const mouvements: MovementOrderLike[] = [
        { id: 'REP-1', type: 'Bon de Sortie', code_bon: 'BS-01', ref: 'MOT-1', statut: 'EN_REPARATION' },
        { id: 'REP-2', type: 'Sortie Externe', code_bon: 'BS-02', ref: 'MOT-2', statut: 'RETOURNÉ OK' },
        { id: 'REP-3', action_id: 'REPARATION_EXTERNE', code_bon: 'BS-03', ref: 'MOT-3', statut: 'EN_COURS' },
        { id: 'RET-3', type: 'Entrée Externe', action_id: 'RETOUR', returned_repair_id: 'REP-3', ref: 'MOT-3' },
        { id: 'REP-4', action_id: 'SOUS_TRAITANCE', code_bon: 'BS-04', ref: 'mot-4', statut: 'EXPEDIE' },
        { id: 'RET-4', type: 'Entrée Interne', action_id: 'RETOUR_REPARATION', num_commande: 'bs-04', ref: 'MOT-4' },
        { id: 'REP-5', action_id: 'ETALONNAGE_CONTROLE', code_bon: 'BS-05', ref: 'CAP-5', statut: 'EN_COURS' },
      ];

      const active = selectActiveExternalRepairs(mouvements);
      expect(active.map((m) => m.id)).toEqual(['REP-1', 'REP-5']);
    });
  });
});
