import { describe, it, expect, beforeEach } from 'vitest';
import { StockCalculationService } from '../domain/pdr/services/StockCalculationService';

describe('StockCalculationService Tests', () => {
  beforeEach(() => {
    StockCalculationService.clearCache();
  });

  it('should calculate correct stock current balance', () => {
    const article = { ref: 'TEST-REF', stockInitial: 20, seuil: 5 };
    const movements = [
      { ref: 'TEST-REF', type: 'Entrée', quantite: 10 },
      { ref: 'TEST-REF', type: 'Sortie', quantite: 5 }
    ];
    const balance = StockCalculationService.calculateStockActuel(article, movements);
    expect(balance).toBe(25);
  });
});
