// ✅ ملف: src/core/domain/services/ExcelFormulaEngine.ts

import { normalizeType } from '../../../application/IncrementalStockIndex';

export type FormulaRowObject = Record<string, unknown>;
export type FormulaTableRow = FormulaRowObject | ReadonlyArray<unknown>;

export interface FormulaStockArticle {
  ref: string;
  stockInitial: number;
  seuil: number;
  seuil_min?: number;
  stock_min?: number;
  isAchatUnique?: boolean;
  stockActuel?: number;
  alerte?: 'OK' | 'ALERTE' | 'RUPTURE' | string;
}

export interface FormulaMovementRow {
  ref?: string;
  type?: string;
  quantite?: number | string;
  [key: string]: unknown;
}

export interface CalculationDiscrepancy {
  ref: string;
  field?: 'stockActuel' | 'alerte';
  expected?: unknown;
  calculated?: unknown;
  difference?: number;
  error?: string;
}

/**
 * Excel Formula Engine
 * Provides deterministic TypeScript equivalents of Excel lookup/aggregation formulas
 * (`SUMIFS`, `COUNTIFS`, `FILTER`, `VLOOKUP`) and verifies the canonical stock invariant:
 *   `stockActuel = stockInitial + entrees - sorties`
 */
export class ExcelFormulaEngine {
  /**
   * Computes `=SUMIFS(sum_range, criteria_range1, criterion1, [criteria_range2, criterion2, ...])`.
   * Follows Excel semantics:
   * - Sums all finite numeric values (positive, zero, and negative) matching all criteria.
   * - Ignores booleans, `null`, `undefined`, empty strings, and non-numeric text.
   * - Supports case-insensitive string equality, comparison operators (`>`, `>=`, `<`, `<=`, `<>`, `=`),
   *   and Excel wildcards (`*`, `?`, with `~` escape).
   */
  static sumifs<T extends FormulaRowObject>(
    data: ReadonlyArray<T>,
    sumField: string,
    criteriaField1: string,
    criterion1: unknown,
    criteriaField2?: string,
    criterion2?: unknown,
    ...extraCriteria: unknown[]
  ): number {
    if (!Array.isArray(data) || data.length === 0) return 0;

    const pairs = this.collectCriteriaPairs(
      criteriaField1,
      criterion1,
      criteriaField2,
      criterion2,
      extraCriteria
    );
    let sum = 0;

    for (const row of data) {
      if (this.rowMatchesAllCriteria(row, pairs)) {
        const numValue = this.toExcelNumericValue(this.getNestedValue(row, sumField));
        if (numValue !== null) {
          sum += numValue;
        }
      }
    }

    return sum;
  }

  /**
   * Counts rows matching one or more Excel criteria pairs (`=COUNTIFS`).
   * Supports case-insensitive string equality, numeric comparisons (`>`, `>=`, `<`, `<=`, `<>`, `=`),
   * and Excel wildcards (`*`, `?`).
   */
  static countifs<T extends FormulaRowObject>(
    data: ReadonlyArray<T>,
    criteriaField1: string,
    criterion1: unknown,
    criteriaField2?: string,
    criterion2?: unknown,
    ...extraCriteria: unknown[]
  ): number {
    if (!Array.isArray(data) || data.length === 0) return 0;

    const pairs = this.collectCriteriaPairs(
      criteriaField1,
      criterion1,
      criteriaField2,
      criterion2,
      extraCriteria
    );
    let count = 0;

    for (const row of data) {
      if (this.rowMatchesAllCriteria(row, pairs)) {
        count++;
      }
    }

    return count;
  }

  /** Filters object rows matching a single Excel criterion while preserving row element type `T`. */
  static filter<T extends FormulaRowObject>(
    data: ReadonlyArray<T>,
    criteriaField: string,
    criterion: unknown
  ): T[] {
    if (!Array.isArray(data) || data.length === 0) return [];

    return data.filter((row) =>
      this.matchesExcelCriterion(this.getNestedValue(row, criteriaField), criterion)
    );
  }

  /**
   * Performs exact (`rangeLookup = false`) or ascending approximate (`rangeLookup = true`)
   * `=VLOOKUP(lookup_value, table_array, col_index_num, [range_lookup])`.
   *
   * - Exact match (`false`): case-insensitive for strings, exact for numbers.
   * - Approximate match (`true`): assumes first column is sorted ascending and returns
   *   the target cell of the **largest** key `<= lookupValue` (or `null` if `lookupValue`
   *   is smaller than the first comparable key).
   */
  static vlookup(
    lookupValue: string | number,
    tableArray: ReadonlyArray<FormulaTableRow>,
    colIndexNum: number,
    rangeLookup: boolean = false
  ): unknown {
    if (
      !Array.isArray(tableArray) ||
      tableArray.length === 0 ||
      !Number.isInteger(colIndexNum) ||
      colIndexNum < 1
    ) {
      return null;
    }

    const readCellAt = (row: FormulaTableRow, oneBasedCol: number): unknown => {
      if (Array.isArray(row)) {
        return oneBasedCol <= row.length ? row[oneBasedCol - 1] : null;
      }
      const keys = Object.keys(row);
      return oneBasedCol <= keys.length ? row[keys[oneBasedCol - 1]] : null;
    };

    if (!rangeLookup) {
      const normalizedLookup =
        typeof lookupValue === 'string' ? lookupValue.toLowerCase() : lookupValue;

      for (const row of tableArray) {
        const firstValue = readCellAt(row, 1);
        if (typeof normalizedLookup === 'string' && typeof firstValue === 'string') {
          if (firstValue.toLowerCase() === normalizedLookup) {
            return readCellAt(row, colIndexNum);
          }
        } else if (firstValue === lookupValue) {
          return readCellAt(row, colIndexNum);
        }
      }
      return null;
    }

    // Approximate match (rangeLookup = true): largest first-column value <= lookupValue
    let bestMatchRow: FormulaTableRow | null = null;
    const normalizedLookupStr =
      typeof lookupValue === 'string' ? lookupValue.toLowerCase() : null;

    for (const row of tableArray) {
      const firstValue = readCellAt(row, 1);

      if (typeof lookupValue === 'number' && typeof firstValue === 'number' && Number.isFinite(firstValue)) {
        if (firstValue <= lookupValue) {
          bestMatchRow = row;
        } else {
          break;
        }
      } else if (normalizedLookupStr !== null && typeof firstValue === 'string') {
        const candidate = firstValue.toLowerCase();
        if (candidate <= normalizedLookupStr) {
          bestMatchRow = row;
        } else {
          break;
        }
      }
    }

    return bestMatchRow ? readCellAt(bestMatchRow, colIndexNum) : null;
  }

  /**
   * Computes exact live stock balance using the canonical invariant:
   * `stockActuel = Math.max(0, stockInitial + entrees - sorties)`.
   * Uses Excel's explicit `>0` quantity criterion so malformed negative quantities
   * cannot silently invert movement direction.
   */
  static calculateStockActuel(
    article: FormulaStockArticle,
    movements: ReadonlyArray<FormulaMovementRow>
  ): {
    stockInitial: number;
    entrees: number;
    sorties: number;
    stockActuel: number;
    alerte: 'OK' | 'ALERTE' | 'RUPTURE';
  } {
    if (!article || !Array.isArray(movements)) {
      throw new Error('Invalid article or movements');
    }

    const normalizedMovements: FormulaMovementRow[] = movements.map((m) => {
      const canonical = normalizeType(String(m?.type ?? ''));
      const excelType =
        canonical === 'ENTREE'
          ? 'Entrée'
          : canonical === 'SORTIE'
          ? 'Sortie'
          : canonical === 'COMMANDE'
          ? 'Commande'
          : String(m?.type ?? '');
      return {
        ...m,
        ref: String(m?.ref ?? '').trim(),
        type: excelType,
      };
    });

    const targetRef = String(article.ref ?? '').trim();
    const entrees = this.sumifs(
      normalizedMovements,
      'quantite',
      'ref',
      targetRef,
      'type',
      'Entrée',
      'quantite',
      '>0'
    );
    const sorties = this.sumifs(
      normalizedMovements,
      'quantite',
      'ref',
      targetRef,
      'type',
      'Sortie',
      'quantite',
      '>0'
    );

    const stockInitial = Number(article.stockInitial) || 0;
    const seuil = Number(article.seuil ?? article.seuil_min ?? article.stock_min ?? 0) || 0;
    const stockActuel = stockInitial + entrees - sorties;

    return {
      stockInitial,
      entrees,
      sorties,
      stockActuel: Math.max(0, stockActuel),
      alerte: article.isAchatUnique ? 'OK' : this.calculateAlerte(stockActuel, seuil),
    };
  }

  /** Maps signed raw stock balance and reorder threshold to `'RUPTURE' | 'ALERTE' | 'OK'`. */
  static calculateAlerte(
    stockActuel: number,
    seuil: number
  ): 'OK' | 'ALERTE' | 'RUPTURE' {
    if (stockActuel <= 0) return 'RUPTURE';
    if (stockActuel <= seuil) return 'ALERTE';
    return 'OK';
  }

  /** Audits persisted article snapshots against ledger sums and reports numeric or alert drifts. */
  static verifyCalculations(
    articles: ReadonlyArray<FormulaStockArticle>,
    movements: ReadonlyArray<FormulaMovementRow>
  ): {
    isValid: boolean;
    errorCount: number;
    errors: CalculationDiscrepancy[];
  } {
    const errors: CalculationDiscrepancy[] = [];

    for (const article of articles) {
      try {
        const calculated = this.calculateStockActuel(article, movements);

        if (article.stockActuel !== calculated.stockActuel) {
          errors.push({
            ref: article.ref,
            field: 'stockActuel',
            expected: article.stockActuel,
            calculated: calculated.stockActuel,
            difference: (article.stockActuel ?? 0) - calculated.stockActuel,
          });
        }

        if (article.alerte !== calculated.alerte) {
          errors.push({
            ref: article.ref,
            field: 'alerte',
            expected: article.alerte,
            calculated: calculated.alerte,
          });
        }
      } catch (error) {
        errors.push({
          ref: article.ref,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return {
      isValid: errors.length === 0,
      errorCount: errors.length,
      errors,
    };
  }

  private static collectCriteriaPairs(
    field1: string,
    criterion1: unknown,
    field2?: string,
    criterion2?: unknown,
    extraCriteria: unknown[] = []
  ): Array<[string, unknown]> {
    const pairs: Array<[string, unknown]> = [[field1, criterion1]];
    if (field2 !== undefined) {
      pairs.push([field2, criterion2]);
    }
    for (let i = 0; i + 1 < extraCriteria.length; i += 2) {
      const f = extraCriteria[i];
      if (typeof f === 'string') {
        pairs.push([f, extraCriteria[i + 1]]);
      }
    }
    return pairs;
  }

  private static rowMatchesAllCriteria(
    row: FormulaRowObject,
    pairs: ReadonlyArray<[string, unknown]>
  ): boolean {
    for (const [field, criterion] of pairs) {
      if (!this.matchesExcelCriterion(this.getNestedValue(row, field), criterion)) {
        return false;
      }
    }
    return true;
  }

  private static toExcelNumericValue(raw: unknown): number | null {
    if (typeof raw === 'number') {
      return Number.isFinite(raw) ? raw : null;
    }
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) return null;
      const parsed = Number(trimmed);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }

  /**
   * Evaluates a single Excel criterion (`SUMIFS`/`COUNTIFS`/`FILTER`) with:
   * - Operators: `>=`, `<=`, `<>`, `>`, `<`, `=`
   * - Case-insensitive text matching
   * - Non-backtracking Excel wildcard matching (`*`, `?`, `~` escape)
   */
  private static matchesExcelCriterion(cellValue: unknown, criterion: unknown): boolean {
    if (criterion === null || criterion === undefined) {
      return cellValue === null || cellValue === undefined || cellValue === '';
    }

    if (typeof criterion === 'number') {
      if (!Number.isFinite(criterion)) return false;
      const numericCell = this.toExcelNumericValue(cellValue);
      return numericCell !== null && numericCell === criterion;
    }

    if (typeof criterion === 'boolean') {
      return cellValue === criterion;
    }

    if (typeof criterion === 'string') {
      const operatorMatch = /^(>=|<=|<>|>|<|=)(.*)$/.exec(criterion);
      if (operatorMatch) {
        const [, op, rawOperand] = operatorMatch;
        const operandNum = this.toExcelNumericValue(rawOperand);

        if (operandNum !== null) {
          const cellNum = this.toExcelNumericValue(cellValue);
          if (cellNum === null) {
            return op === '<>';
          }
          switch (op) {
            case '>':
              return cellNum > operandNum;
            case '>=':
              return cellNum >= operandNum;
            case '<':
              return cellNum < operandNum;
            case '<=':
              return cellNum <= operandNum;
            case '<>':
              return cellNum !== operandNum;
            case '=':
              return cellNum === operandNum;
            default:
              return false;
          }
        }

        const cellStr = cellValue === null || cellValue === undefined ? '' : String(cellValue).toLowerCase();
        const opStr = rawOperand.toLowerCase();
        switch (op) {
          case '=':
            return this.hasExcelWildcard(opStr)
              ? this.matchExcelWildcard(cellStr, opStr)
              : cellStr === opStr;
          case '<>':
            return this.hasExcelWildcard(opStr)
              ? !this.matchExcelWildcard(cellStr, opStr)
              : cellStr !== opStr;
          case '>':
            return cellStr > opStr;
          case '>=':
            return cellStr >= opStr;
          case '<':
            return cellStr < opStr;
          case '<=':
            return cellStr <= opStr;
          default:
            return false;
        }
      }

      if (typeof cellValue === 'string') {
        const loweredCell = cellValue.toLowerCase();
        const loweredCrit = criterion.toLowerCase();
        if (this.hasExcelWildcard(loweredCrit)) {
          return this.matchExcelWildcard(loweredCell, loweredCrit);
        }
        return loweredCell === loweredCrit;
      }

      const critNum = this.toExcelNumericValue(criterion);
      if (critNum !== null) {
        const cellNum = this.toExcelNumericValue(cellValue);
        return cellNum !== null && cellNum === critNum;
      }

      return cellValue === criterion;
    }

    return cellValue === criterion;
  }

  private static hasExcelWildcard(pattern: string): boolean {
    return pattern.includes('*') || pattern.includes('?') || pattern.includes('~');
  }

  /**
   * Iterative, ReDoS-safe Excel wildcard matcher supporting `*` (0+ chars), `?` (1 char),
   * and `~` escape sequences (`~*`, `~?`, `~~`).
   */
  private static matchExcelWildcard(text: string, pattern: string): boolean {
    const tokens: Array<{ type: 'star' | 'qmark' | 'char'; ch?: string }> = [];
    for (let i = 0; i < pattern.length; i++) {
      const ch = pattern[i];
      if (ch === '~' && i + 1 < pattern.length) {
        tokens.push({ type: 'char', ch: pattern[i + 1] });
        i++;
      } else if (ch === '*') {
        tokens.push({ type: 'star' });
      } else if (ch === '?') {
        tokens.push({ type: 'qmark' });
      } else {
        tokens.push({ type: 'char', ch });
      }
    }

    let ti = 0;
    let pi = 0;
    let starIdx = -1;
    let matchIdx = 0;

    while (ti < text.length) {
      if (
        pi < tokens.length &&
        (tokens[pi].type === 'qmark' || (tokens[pi].type === 'char' && tokens[pi].ch === text[ti]))
      ) {
        ti++;
        pi++;
      } else if (pi < tokens.length && tokens[pi].type === 'star') {
        starIdx = pi;
        matchIdx = ti;
        pi++;
      } else if (starIdx !== -1) {
        pi = starIdx + 1;
        matchIdx++;
        ti = matchIdx;
      } else {
        return false;
      }
    }

    while (pi < tokens.length && tokens[pi].type === 'star') {
      pi++;
    }

    return pi === tokens.length;
  }

  /** Safely reads a field from a dynamic row record without `any` escape hatches. */
  private static getNestedValue(obj: FormulaRowObject, path: string): unknown {
    return obj ? obj[path] : undefined;
  }
}

export default ExcelFormulaEngine;
