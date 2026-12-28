// ✅ ملف: src/tests/unit/ExcelFormulaEngine.test.ts

import { describe, it, expect } from 'vitest';
import ExcelFormulaEngine from '../../core/domain/services/ExcelFormulaEngine';

describe('ExcelFormulaEngine', () => {
  describe('SUMIFS', () => {
    it('should calculate sum with multiple criteria', () => {
      const data = [
        { ref: 'ROUL-6204', type: 'Entrée', quantite: 50 },
        { ref: 'ROUL-6204', type: 'Sortie', quantite: 30 },
        { ref: 'ROUL-6204', type: 'Sortie', quantite: 20 },
        { ref: 'OTHER', type: 'Entrée', quantite: 100 }
      ];

      const result = ExcelFormulaEngine.sumifs(
        data,
        'quantite',
        'ref',
        'ROUL-6204',
        'type',
        'Sortie'
      );

      expect(result).toBe(50); // 30 + 20
    });

    it('should return 0 for empty data', () => {
      const result = ExcelFormulaEngine.sumifs([], 'quantite', 'ref', 'ROUL-6204', 'type', 'Sortie');
      expect(result).toBe(0);
    });

    it('should handle non-matching criteria', () => {
      const data = [{ ref: 'ROUL-6204', type: 'Entrée', quantite: 50 }];
      const result = ExcelFormulaEngine.sumifs(data, 'quantite', 'ref', 'ROUL-6204', 'type', 'Sortie');
      expect(result).toBe(0);
    });

    it('sums negative numeric values accurately (true Excel SUMIFS behavior) and ignores booleans/text', () => {
      const adjustments = [
        { ref: 'ROUL-6204', type: 'Ajustement', quantite: 50 },
        { ref: 'ROUL-6204', type: 'Ajustement', quantite: -12.5 },
        { ref: 'ROUL-6204', type: 'Ajustement', quantite: '-2.5' },
        { ref: 'ROUL-6204', type: 'Ajustement', quantite: true },
        { ref: 'ROUL-6204', type: 'Ajustement', quantite: '' },
        { ref: 'ROUL-6204', type: 'Ajustement', quantite: 'N/A' },
      ];

      expect(
        ExcelFormulaEngine.sumifs(
          adjustments,
          'quantite',
          'ref',
          'roul-6204', // case-insensitive like Excel
          'type',
          'AJUSTEMENT'
        )
      ).toBe(35);
    });

    it('supports Excel comparison operators, wildcards, and 3+ variadic criteria pairs', () => {
      const data = [
        { ref: 'ROUL-6204', type: 'Sortie', quantite: 10 },
        { ref: 'ROUL-6205', type: 'Sortie', quantite: 25 },
        { ref: 'ROUL-6205', type: 'Sortie', quantite: -5 },
        { ref: 'COUR-A42', type: 'Sortie', quantite: 40 },
      ];

      expect(
        ExcelFormulaEngine.sumifs(
          data,
          'quantite',
          'ref',
          'ROUL-*',
          'type',
          'Sortie',
          'quantite',
          '>0'
        )
      ).toBe(35);

      expect(
        ExcelFormulaEngine.countifs(data, 'ref', 'ROUL-620?', 'quantite', '>=10')
      ).toBe(2);

      expect(
        ExcelFormulaEngine.countifs(data, 'ref', '<>COUR-*', 'quantite', '<0')
      ).toBe(1);
    });
  });

  describe('VLOOKUP', () => {
    const thresholdTable = [
      [0, 'RUPTURE'],
      [10, 'ALERTE'],
      [50, 'OK'],
      [100, 'SURSTOCK'],
    ];

    it('performs Excel-faithful approximate lookup (largest key <= lookupValue on ascending table)', () => {
      expect(ExcelFormulaEngine.vlookup(-1, thresholdTable, 2, true)).toBeNull();
      expect(ExcelFormulaEngine.vlookup(0, thresholdTable, 2, true)).toBe('RUPTURE');
      expect(ExcelFormulaEngine.vlookup(9, thresholdTable, 2, true)).toBe('RUPTURE');
      expect(ExcelFormulaEngine.vlookup(10, thresholdTable, 2, true)).toBe('ALERTE');
      expect(ExcelFormulaEngine.vlookup(25, thresholdTable, 2, true)).toBe('ALERTE');
      expect(ExcelFormulaEngine.vlookup(50, thresholdTable, 2, true)).toBe('OK');
      expect(ExcelFormulaEngine.vlookup(999, thresholdTable, 2, true)).toBe('SURSTOCK');
    });

    it('performs case-insensitive exact lookup and validates colIndexNum bounds', () => {
      const catalog = [
        { ref: 'ROUL-6204', label: 'Roulement 6204', price: 45 },
        { ref: 'COUR-A42', label: 'Courroie A42', price: 80 },
      ];

      expect(ExcelFormulaEngine.vlookup('roul-6204', catalog, 2, false)).toBe('Roulement 6204');
      expect(ExcelFormulaEngine.vlookup('COUR-A42', catalog, 3, false)).toBe(80);
      expect(ExcelFormulaEngine.vlookup('MISSING', catalog, 2, false)).toBeNull();
      expect(ExcelFormulaEngine.vlookup('COUR-A42', catalog, 0, false)).toBeNull();
      expect(ExcelFormulaEngine.vlookup('COUR-A42', catalog, 9, false)).toBeNull();
    });
  });

  describe('calculateStockActuel', () => {
    it('should calculate correct stock and ignore malformed negative movement quantities', () => {
      const article = {
        ref: 'ROUL-6204',
        designation: 'Bearing',
        stockInitial: 100,
        seuil: 10,
      };

      const movements = [
        { ref: 'ROUL-6204', type: 'Entrée', quantite: 50 },
        { ref: 'ROUL-6204', type: 'Entrée', quantite: -20 }, // malformed negative ignored
        { ref: 'ROUL-6204', type: 'Sortie', quantite: 30 },
        { ref: 'ROUL-6204', type: 'Sortie', quantite: 20 },
      ];

      const result = ExcelFormulaEngine.calculateStockActuel(article, movements);

      expect(result.entrees).toBe(50);
      expect(result.sorties).toBe(50);
      expect(result.stockActuel).toBe(100); // 100 + 50 - 30 - 20
      expect(result.alerte).toBe('OK');
    });

    it('should detect rupture', () => {
      const article = {
        ref: 'ROUL-6204',
        stockInitial: 10,
        seuil: 10,
      };

      const movements = [{ ref: 'ROUL-6204', type: 'Sortie', quantite: 15 }];

      const result = ExcelFormulaEngine.calculateStockActuel(article, movements);

      expect(result.stockActuel).toBe(0);
      expect(result.alerte).toBe('RUPTURE');
    });

    it('should detect alerte', () => {
      const article = {
        ref: 'ROUL-6204',
        stockInitial: 100,
        seuil: 20,
      };

      const movements = [{ ref: 'ROUL-6204', type: 'Sortie', quantite: 85 }];

      const result = ExcelFormulaEngine.calculateStockActuel(article, movements);

      expect(result.stockActuel).toBe(15);
      expect(result.alerte).toBe('ALERTE');
    });
  });

  describe('verifyCalculations', () => {
    it('should detect calculation errors', () => {
      const articles = [
        {
          ref: 'ROUL-6204',
          stockInitial: 100,
          seuil: 10,
          stockActuel: 50, // خطأ
          alerte: 'OK',
        },
      ];

      const movements: any[] = [];

      const result = ExcelFormulaEngine.verifyCalculations(articles, movements);

      expect(result.isValid).toBe(false);
      expect(result.errorCount).toBe(1);
    });
  });
});
