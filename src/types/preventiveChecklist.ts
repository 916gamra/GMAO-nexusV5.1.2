/**
 * @module preventiveChecklist
 * @description
 * Structured Preventive Maintenance Checklists (`Gammes de Contrôle`) types for Wave 2 (Pillar 2A).
 * Supports pass/fail checks, numeric measurement ranges (`[minValue, maxValue]`), and text notes,
 * with deterministic automatic Corrective DI triggering when a checkpoint fails or drifts out of tolerance.
 */

export type PmChecklistItemType = 'PASS_FAIL' | 'NUMERIC_RANGE' | 'TEXT';

export type PmChecklistItemStatus = 'OK' | 'NOK' | 'NA';

export type PmChecklistFailPriority = 'NORMALE' | 'HAUTE' | 'URGENTE';

export interface PmChecklistItem {
  id: string;
  label: string;
  type: PmChecklistItemType;
  unit?: string;
  minValue?: number | null;
  maxValue?: number | null;
  required?: boolean;
  /** When true (default), a NOK / out-of-range result auto-flags follow-up DI creation. */
  autoDiOnFail?: boolean;
  priorityOnFail?: PmChecklistFailPriority;
}

export interface PmChecklistResponse {
  itemId: string;
  label: string;
  type: PmChecklistItemType;
  status: PmChecklistItemStatus;
  numericValue?: number | null;
  textValue?: string;
  unit?: string;
  minValue?: number | null;
  maxValue?: number | null;
  outOfRange?: boolean;
  note?: string;
}

export interface PmChecklistSummary {
  total: number;
  completed: number;
  ok: number;
  nok: number;
  na: number;
}

export interface PmChecklistEvaluation {
  normalizedResponses: PmChecklistResponse[];
  summary: PmChecklistSummary;
  missingRequiredIds: string[];
  isComplete: boolean;
  hasFailures: boolean;
  failedItems: PmChecklistResponse[];
  shouldAutoTriggerDi: boolean;
  recommendedDiPriority: PmChecklistFailPriority;
  failureSummary: string;
}
