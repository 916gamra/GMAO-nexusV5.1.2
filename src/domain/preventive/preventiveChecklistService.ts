/**
 * @module preventiveChecklistService
 * @description
 * Pure domain service for Structured Preventive Maintenance Checklists (`Gammes de Contrôle` — Wave 2 Pillar 2A).
 *
 * Architectural Invariants:
 * 1. Deterministic tolerance evaluation: `NUMERIC_RANGE` items automatically evaluate `NOK` when
 *    `numericValue < minValue` or `numericValue > maxValue` (even if caller passed `'OK'`).
 * 2. Zero side effects: pure functions usable across UI runners, Zustand store slices, and ExecutionService.
 * 3. Actionable Auto-DI synthesis: produces an explicit, concise French anomaly summary listing every
 *    failed checkpoint with measured value vs. expected tolerance bounds and highest severity priority.
 */

import type {
  PmChecklistEvaluation,
  PmChecklistFailPriority,
  PmChecklistItem,
  PmChecklistItemStatus,
  PmChecklistResponse,
} from '../../types/preventiveChecklist';

const PRIORITY_RANK: Record<PmChecklistFailPriority, number> = {
  NORMALE: 1,
  HAUTE: 2,
  URGENTE: 3,
};

function toFiniteNumberOrNull(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function normalizePriority(raw: unknown): PmChecklistFailPriority {
  const key = String(raw || '').trim().toUpperCase();
  if (key === 'URGENTE' || key === 'CRITIQUE' || key === 'P1') return 'URGENTE';
  if (key === 'NORMALE' || key === 'BASSE' || key === 'P3') return 'NORMALE';
  return 'HAUTE';
}

export function normalizePmChecklistItems(rawItems: unknown): PmChecklistItem[] {
  if (!Array.isArray(rawItems)) return [];
  const result: PmChecklistItem[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i] as Record<string, unknown> | null | undefined;
    if (!raw || typeof raw !== 'object') continue;
    const label = String(raw.label || '').trim();
    if (!label) continue;

    let id = String(raw.id || `CHK-${i + 1}`).trim();
    if (!id || seen.has(id)) {
      id = `CHK-${i + 1}-${seen.size + 1}`;
    }
    seen.add(id);

    const rawType = String(raw.type || 'PASS_FAIL').trim().toUpperCase();
    const type: PmChecklistItem['type'] =
      rawType === 'NUMERIC_RANGE' || rawType === 'TEXT' ? rawType : 'PASS_FAIL';

    const minValue = toFiniteNumberOrNull(raw.minValue);
    const maxValue = toFiniteNumberOrNull(raw.maxValue);
    const unit = String(raw.unit || '').trim() || undefined;

    result.push({
      id,
      label,
      type,
      ...(unit ? { unit } : {}),
      ...(minValue !== null ? { minValue } : {}),
      ...(maxValue !== null ? { maxValue } : {}),
      required: raw.required !== false,
      autoDiOnFail: raw.autoDiOnFail !== false,
      priorityOnFail: normalizePriority(raw.priorityOnFail || 'HAUTE'),
    });
  }

  return result;
}

/**
 * Evaluates a single numeric reading against optional `[minValue, maxValue]` limits.
 */
export function isNumericOutOfRange(
  value: number | null | undefined,
  minValue?: number | null,
  maxValue?: number | null
): boolean {
  if (value === null || value === undefined || !Number.isFinite(value)) return false;
  if (minValue !== null && minValue !== undefined && Number.isFinite(minValue) && value < minValue) {
    return true;
  }
  if (maxValue !== null && maxValue !== undefined && Number.isFinite(maxValue) && value > maxValue) {
    return true;
  }
  return false;
}

/**
 * Builds initial draft checklist responses from a task's structured checklist items.
 */
export function buildInitialChecklistResponses(
  items: ReadonlyArray<PmChecklistItem>
): PmChecklistResponse[] {
  return normalizePmChecklistItems(items).map((item) => ({
    itemId: item.id,
    label: item.label,
    type: item.type,
    status: 'OK',
    numericValue: null,
    textValue: '',
    ...(item.unit ? { unit: item.unit } : {}),
    ...(item.minValue !== undefined && item.minValue !== null ? { minValue: item.minValue } : {}),
    ...(item.maxValue !== undefined && item.maxValue !== null ? { maxValue: item.maxValue } : {}),
    outOfRange: false,
    note: '',
  }));
}

/**
 * Evaluates submitted checklist responses against task checklist item definitions.
 * Enforces numeric range tolerance rules and computes Auto-DI trigger metadata.
 */
export function evaluatePmChecklistExecution(
  itemsRaw: ReadonlyArray<PmChecklistItem> | undefined | null,
  responsesRaw: ReadonlyArray<Partial<PmChecklistResponse>> | undefined | null,
  context?: { taskCode?: string; machineCode?: string; composant?: string }
): PmChecklistEvaluation {
  const items = normalizePmChecklistItems(itemsRaw);
  const rawResponses = Array.isArray(responsesRaw) ? responsesRaw : [];

  const responseById = new Map<string, Partial<PmChecklistResponse>>();
  for (const r of rawResponses) {
    if (!r || typeof r !== 'object') continue;
    const key = String(r.itemId || '').trim();
    if (key) responseById.set(key, r);
  }

  // Fallback when responses are provided directly without task definition items (e.g. historical/mobile payload)
  const effectiveItems: PmChecklistItem[] =
    items.length > 0
      ? items
      : rawResponses
          .filter((r): r is Partial<PmChecklistResponse> => Boolean(r && r.itemId && r.label))
          .map((r, idx) => ({
            id: String(r.itemId || `CHK-${idx + 1}`),
            label: String(r.label || `Point ${idx + 1}`),
            type:
              r.type === 'NUMERIC_RANGE' || r.type === 'TEXT' || r.type === 'PASS_FAIL'
                ? r.type
                : 'PASS_FAIL',
            unit: r.unit,
            minValue: toFiniteNumberOrNull(r.minValue),
            maxValue: toFiniteNumberOrNull(r.maxValue),
            required: true,
            autoDiOnFail: true,
            priorityOnFail: 'HAUTE',
          }));

  const normalizedResponses: PmChecklistResponse[] = [];
  const missingRequiredIds: string[] = [];
  const failedItems: PmChecklistResponse[] = [];
  let ok = 0;
  let nok = 0;
  let na = 0;
  let completed = 0;
  let shouldAutoTriggerDi = false;
  let recommendedDiPriority: PmChecklistFailPriority = 'NORMALE';

  for (const item of effectiveItems) {
    const resp = responseById.get(item.id);
    const numericValue = toFiniteNumberOrNull(resp?.numericValue);
    const textValue = String(resp?.textValue || '').trim();
    const note = String(resp?.note || '').trim();

    let status: PmChecklistItemStatus =
      resp?.status === 'NOK' || resp?.status === 'NA' || resp?.status === 'OK'
        ? resp.status
        : 'OK';

    let outOfRange = false;
    let isAnswered = Boolean(resp);

    if (item.type === 'NUMERIC_RANGE') {
      if (status === 'NA') {
        isAnswered = true;
      } else if (numericValue === null) {
        isAnswered = false;
      } else {
        isAnswered = true;
        outOfRange = isNumericOutOfRange(numericValue, item.minValue, item.maxValue);
        if (outOfRange) {
          status = 'NOK';
        }
      }
    } else if (item.type === 'TEXT') {
      if (status === 'NA') {
        isAnswered = true;
      } else {
        isAnswered = textValue.length > 0 || Boolean(resp && resp.status === 'NOK');
      }
    } else {
      isAnswered = Boolean(resp && (resp.status === 'OK' || resp.status === 'NOK' || resp.status === 'NA'));
    }

    if (isAnswered) {
      completed += 1;
    } else if (item.required !== false) {
      missingRequiredIds.push(item.id);
    }

    if (status === 'NOK') nok += 1;
    else if (status === 'NA') na += 1;
    else if (isAnswered) ok += 1;

    const normalized: PmChecklistResponse = {
      itemId: item.id,
      label: item.label,
      type: item.type,
      status,
      ...(numericValue !== null ? { numericValue } : {}),
      ...(textValue ? { textValue } : {}),
      ...(item.unit ? { unit: item.unit } : {}),
      ...(item.minValue !== undefined && item.minValue !== null ? { minValue: item.minValue } : {}),
      ...(item.maxValue !== undefined && item.maxValue !== null ? { maxValue: item.maxValue } : {}),
      ...(outOfRange ? { outOfRange: true } : {}),
      ...(note ? { note } : {}),
    };

    normalizedResponses.push(normalized);

    if (status === 'NOK') {
      failedItems.push(normalized);
      if (item.autoDiOnFail !== false) {
        shouldAutoTriggerDi = true;
        const itemPrio = normalizePriority(item.priorityOnFail || 'HAUTE');
        if (PRIORITY_RANK[itemPrio] > PRIORITY_RANK[recommendedDiPriority]) {
          recommendedDiPriority = itemPrio;
        }
      }
    }
  }

  let failureSummary = '';
  if (failedItems.length > 0) {
    const headerParts = [
      context?.taskCode ? `Gamme PM ${context.taskCode}` : 'Contrôle Préventif',
      context?.composant ? `(${context.composant})` : '',
    ].filter(Boolean);

    const details = failedItems.map((fi) => {
      if (fi.type === 'NUMERIC_RANGE' && fi.numericValue !== undefined && fi.numericValue !== null) {
        const bounds: string[] = [];
        if (fi.minValue !== undefined && fi.minValue !== null) bounds.push(`min ${fi.minValue}`);
        if (fi.maxValue !== undefined && fi.maxValue !== null) bounds.push(`max ${fi.maxValue}`);
        const unitSuffix = fi.unit ? ` ${fi.unit}` : '';
        const boundText = bounds.length > 0 ? ` [tolérance: ${bounds.join(' / ')}${unitSuffix}]` : '';
        return `${fi.label}: ${fi.numericValue}${unitSuffix} HORS TOLÉRANCE${boundText}${fi.note ? ` — ${fi.note}` : ''}`;
      }
      const extra = fi.note || fi.textValue;
      return `${fi.label}: NOK${extra ? ` (${extra})` : ''}`;
    });

    failureSummary = `[AUTO-DI CHECKLIST] ${headerParts.join(' ')} — ${failedItems.length} point(s) non conforme(s) : ${details.join(' ; ')}`;
  }

  return {
    normalizedResponses,
    summary: {
      total: effectiveItems.length,
      completed,
      ok,
      nok,
      na,
    },
    missingRequiredIds,
    isComplete: missingRequiredIds.length === 0,
    hasFailures: failedItems.length > 0,
    failedItems,
    shouldAutoTriggerDi,
    recommendedDiPriority: shouldAutoTriggerDi ? recommendedDiPriority : 'NORMALE',
    failureSummary,
  };
}

/**
 * Parses an EN 13306 `acceptance_criteria` string (e.g. "I <= 15 A | T < 70 °C | Fuite nulle")
 * into structured `PmChecklistItem[]` for 1-click checklist generation.
 */
export function buildDefaultChecklistFromAcceptanceCriteria(
  acceptanceCriteria?: string | null
): PmChecklistItem[] {
  const raw = String(acceptanceCriteria || '').trim();
  if (!raw) return [];

  const segments = raw
    .split(/[|;·\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return segments.map((seg, idx) => {
    // Match range: "40 - 70 °C" or "40..70 bar"
    const rangeMatch = seg.match(
      /^(.*?)(\d+(?:[.,]\d+)?)\s*(?:-|–|\.\.|à)\s*(\d+(?:[.,]\d+)?)\s*([a-zA-Z°%²³/]+)?$/
    );
    if (rangeMatch) {
      const label = rangeMatch[1].replace(/[:=]+$/, '').trim() || seg;
      const minV = parseFloat(rangeMatch[2].replace(',', '.'));
      const maxV = parseFloat(rangeMatch[3].replace(',', '.'));
      const unit = rangeMatch[4]?.trim();
      return {
        id: `CHK-AC-${idx + 1}`,
        label,
        type: 'NUMERIC_RANGE',
        minValue: Math.min(minV, maxV),
        maxValue: Math.max(minV, maxV),
        ...(unit ? { unit } : {}),
        required: true,
        autoDiOnFail: true,
        priorityOnFail: 'HAUTE',
      };
    }

    // Match upper limit: "T <= 70 °C" or "Vib < 2.8 mm/s"
    const upperMatch = seg.match(/^(.*?)(?:<=|<|≤)\s*(\d+(?:[.,]\d+)?)\s*([a-zA-Z°%²³/]+)?$/);
    if (upperMatch) {
      const label = upperMatch[1].replace(/[:=]+$/, '').trim() || seg;
      const maxV = parseFloat(upperMatch[2].replace(',', '.'));
      const unit = upperMatch[3]?.trim();
      return {
        id: `CHK-AC-${idx + 1}`,
        label,
        type: 'NUMERIC_RANGE',
        maxValue: maxV,
        ...(unit ? { unit } : {}),
        required: true,
        autoDiOnFail: true,
        priorityOnFail: 'HAUTE',
      };
    }

    // Match lower limit: "P >= 6 bar"
    const lowerMatch = seg.match(/^(.*?)(?:>=|>|≥)\s*(\d+(?:[.,]\d+)?)\s*([a-zA-Z°%²³/]+)?$/);
    if (lowerMatch) {
      const label = lowerMatch[1].replace(/[:=]+$/, '').trim() || seg;
      const minV = parseFloat(lowerMatch[2].replace(',', '.'));
      const unit = lowerMatch[3]?.trim();
      return {
        id: `CHK-AC-${idx + 1}`,
        label,
        type: 'NUMERIC_RANGE',
        minValue: minV,
        ...(unit ? { unit } : {}),
        required: true,
        autoDiOnFail: true,
        priorityOnFail: 'HAUTE',
      };
    }

    return {
      id: `CHK-AC-${idx + 1}`,
      label: seg,
      type: 'PASS_FAIL',
      required: true,
      autoDiOnFail: true,
      priorityOnFail: 'HAUTE',
    };
  });
}
