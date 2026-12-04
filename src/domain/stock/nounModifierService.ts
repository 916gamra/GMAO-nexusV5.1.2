import type { IStockItem } from '../../types/domain';

export interface NounModifierInput {
  groupLabel?: string;
  typeLabel?: string;
  specs?: string;
  oemRef?: string;
}

export type SimilarityMatchReason =
  | 'OEM_MATCH'
  | 'EQUIVALENT_MATCH'
  | 'EXACT_DESIGNATION'
  | 'SPEC_CODE_MATCH'
  | 'TOKEN_SIMILARITY';

export interface SimilarStockCandidate {
  ref?: string;
  designation?: string;
  ref_constructeur?: string;
  code_equivalents?: string;
  excludeId?: string | number;
  excludeRef?: string;
}

export interface SimilarStockMatch {
  stockItemId: string | number;
  ref: string;
  designation: string;
  ref_constructeur?: string;
  score: number; // 0..100
  reasons: SimilarityMatchReason[];
  warningMessage: string;
}

const FRENCH_STOPWORDS = new Set([
  'DE',
  'DU',
  'DES',
  'LA',
  'LE',
  'LES',
  'ET',
  'EN',
  'POUR',
  'AVEC',
  'SANS',
  'SUR',
  'PAR',
  'AUX',
  'AU',
  'UN',
  'UNE',
  'D',
  'L',
]);

/**
 * Strips Unicode diacritics (`NFD`), uppercases, and normalizes separators to single spaces.
 */
export function normalizeMdmText(raw: unknown): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/['’`]/g, ' ')
    .replace(/[^A-Z0-9Ø/.+-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compact alphanumeric signature for OEM / part-number comparison (`"6205-2RS"` === `"6205 2RS"` === `"62052RS"`).
 */
export function compactCodeSignature(raw: unknown): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
}

function singularizeSimpleNoun(word: string): string {
  if (word.length > 4 && word.endsWith('S') && !word.endsWith('SS') && !word.endsWith('RS')) {
    return word.slice(0, -1);
  }
  return word;
}

function splitOemEntries(raw: unknown): string[] {
  return String(raw || '')
    .split(/[;|,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function extractTechnicalTokens(raw: unknown): string[] {
  const normalized = normalizeMdmText(raw)
    .replace(/[()[\],;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return [];
  return normalized
    .split(' ')
    .map((tok) => tok.replace(/^[-+./]+|[-+./]+$/g, ''))
    .filter((tok) => tok.length >= 2 && !FRENCH_STOPWORDS.has(tok));
}

function extractAlphanumericSpecCodes(raw: unknown): Set<string> {
  const result = new Set<string>();
  const normalized = normalizeMdmText(raw);
  if (!normalized) return result;

  // Match industrial part-number / dimension codes containing at least one digit (e.g., 6205-2RS, UCP208, SPZ2650, Ø20x3, M12, 24V)
  const rawTokens = normalized.split(/[\s,;()[\]|]+/).filter(Boolean);
  for (const tok of rawTokens) {
    if (!/\d/.test(tok)) continue;
    const compact = compactCodeSignature(tok);
    if (compact.length >= 3) {
      result.add(compact);
    }
    // Also index sub-segments split on dash/slash (e.g., "6205-2RSH/C3" -> "6205", "62052RSH")
    const parts = tok.split(/[-/]+/).filter((p) => /\d/.test(p) && p.length >= 3);
    for (const part of parts) {
      const subCompact = compactCodeSignature(part);
      if (subCompact.length >= 3) result.add(subCompact);
    }
  }

  // Combine adjacent digit-bearing tokens ("6205 2RS" -> "62052RS")
  for (let i = 0; i < rawTokens.length - 1; i++) {
    const a = rawTokens[i];
    const b = rawTokens[i + 1];
    if (/\d/.test(a) && /[A-Z0-9]/.test(b) && b.length <= 5 && !FRENCH_STOPWORDS.has(b)) {
      const merged = compactCodeSignature(`${a}${b}`);
      if (merged.length >= 5) result.add(merged);
    }
  }

  return result;
}

/**
 * Pure ISO 22745 / eCl@ss Noun-Modifier designation formatter (Wave 4.3).
 *
 * Produces clean, deterministic uppercase industrial designations of the form:
 * `NOUN, MODIFIER, SPECS (OEM)` — e.g. `ROULEMENT, A BILLES, 6205-2RS (SKF)`.
 *
 * Deduplicates overlapping noun prefixes between `groupLabel` and `typeLabel`
 * (e.g. Group `"Roulements & Paliers"` + Type `"Roulement à billes"` ➔ `"ROULEMENT, A BILLES"`).
 */
export function formatNounModifierDesignation(input: NounModifierInput): string {
  const rawGroup = normalizeMdmText(input.groupLabel);
  const rawType = normalizeMdmText(input.typeLabel);
  const rawSpecs = normalizeMdmText(input.specs);
  const rawOem = normalizeMdmText(input.oemRef);

  // 1. Determine Noun and Modifier cleanly without double-prefixing
  let noun = '';
  let modifier = '';

  const primaryGroupSegment = rawGroup.split(/[&/]/)[0]?.trim() || '';
  const primaryTypeSegment = rawType.split(/[&/]/)[0]?.trim() || '';

  if (primaryGroupSegment && primaryTypeSegment) {
    const groupWords = primaryGroupSegment.split(' ').filter(Boolean);
    const typeWords = primaryTypeSegment.split(' ').filter(Boolean);
    const groupFirstSingular = singularizeSimpleNoun(groupWords[0] || '');
    const typeFirstSingular = singularizeSimpleNoun(typeWords[0] || '');

    if (groupFirstSingular && groupFirstSingular === typeFirstSingular) {
      // Type already begins with the group noun (e.g. Group "ROULEMENTS" + Type "ROULEMENT A BILLES")
      noun = typeWords[0];
      modifier = typeWords.slice(1).join(' ');
    } else if (groupWords.length === 1) {
      noun = singularizeSimpleNoun(groupWords[0]);
      modifier = primaryTypeSegment;
    } else {
      noun = primaryGroupSegment;
      modifier = primaryTypeSegment;
    }
  } else if (primaryTypeSegment) {
    const typeWords = primaryTypeSegment.split(' ').filter(Boolean);
    noun = typeWords[0] || '';
    modifier = typeWords.slice(1).join(' ');
  } else if (primaryGroupSegment) {
    const groupWords = primaryGroupSegment.split(' ').filter(Boolean);
    noun = groupWords.length === 1 ? singularizeSimpleNoun(groupWords[0]) : primaryGroupSegment;
  }

  // Strip trailing parenthesized OEM from raw input before normalizing specs so f(f(x)) === f(x)
  const rawSpecsWithoutTrailingOem = String(input.specs || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  let cleanSpecs = normalizeMdmText(rawSpecsWithoutTrailingOem || input.specs);
  if (cleanSpecs && noun) {
    const nounRegex = new RegExp(`^${noun.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}S?\\b[,\\s-]*`, 'i');
    const strippedNoun = cleanSpecs.replace(nounRegex, '').trim();
    if (strippedNoun) cleanSpecs = strippedNoun;
  }
  if (cleanSpecs && modifier) {
    const modRegex = new RegExp(`^${modifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[,\\s-]*`, 'i');
    const strippedMod = cleanSpecs.replace(modRegex, '').trim();
    if (strippedMod) cleanSpecs = strippedMod;
  }

  // 2. Format OEM suffix cleanly without repeating tokens already present in `cleanSpecs`
  let oemSuffix = '';
  if (rawOem) {
    const firstOemEntry = splitOemEntries(rawOem)[0] || rawOem;
    const specCompact = compactCodeSignature(cleanSpecs);
    const oemTokens = firstOemEntry.split(/\s+/).filter(Boolean);
    const nonDuplicateTokens = oemTokens.filter((tok) => {
      const c = compactCodeSignature(tok);
      return !c || !specCompact || !specCompact.includes(c);
    });
    if (nonDuplicateTokens.length > 0) {
      oemSuffix = `(${nonDuplicateTokens.join(' ')})`;
    } else if (firstOemEntry && !specCompact.includes(compactCodeSignature(firstOemEntry))) {
      oemSuffix = `(${firstOemEntry})`;
    }
  }

  const segments = [noun, modifier, cleanSpecs]
    .map((s) => s.replace(/^[,.\s-]+|[,.\s-]+$/g, '').trim())
    .filter(Boolean);

  const core = segments.join(', ');
  if (!core && !oemSuffix) return '';
  if (!core) return oemSuffix.replace(/^\(|\)$/g, '');
  return oemSuffix ? `${core} ${oemSuffix}` : core;
}

/**
 * Pure duplicate / near-duplicate detector for Spare Parts Master Data Management (Wave 4.3).
 *
 * Resilient to whitespace, casing, punctuation, and French diacritics (`NFD`).
 * Detects exact OEM/equivalent collisions, normalized designation collisions, and high-confidence
 * technical code + token overlaps so storekeepers prevent duplicate SKUs before saving.
 */
export function findSimilarStockItems(
  candidate: SimilarStockCandidate,
  existingStockItems: Array<Partial<IStockItem>> = [],
  options: { minScore?: number; limit?: number } = {}
): SimilarStockMatch[] {
  const minScore = options.minScore ?? 60;
  const limit = options.limit ?? 5;

  const candDesignationNorm = normalizeMdmText(candidate.designation);
  const candDesignationCompact = compactCodeSignature(candidate.designation);
  const candRefNorm = compactCodeSignature(candidate.ref);
  const excludeIdStr = candidate.excludeId !== undefined && candidate.excludeId !== null
    ? String(candidate.excludeId).trim().toUpperCase()
    : '';
  const excludeRefNorm = compactCodeSignature(candidate.excludeRef);

  const candOemSignatures = new Set<string>(
    splitOemEntries(candidate.ref_constructeur)
      .map(compactCodeSignature)
      .filter((s) => s.length >= 4)
  );
  const candEquivSignatures = new Set<string>(
    splitOemEntries(candidate.code_equivalents)
      .map(compactCodeSignature)
      .filter((s) => s.length >= 4)
  );

  const candAllText = [candidate.designation, candidate.ref_constructeur, candidate.code_equivalents]
    .filter(Boolean)
    .join(' ');
  const candTokens = new Set(extractTechnicalTokens(candAllText));
  const candSpecCodes = extractAlphanumericSpecCodes(candAllText);

  if (!candDesignationNorm && candOemSignatures.size === 0 && candEquivSignatures.size === 0) {
    return [];
  }

  const matches: SimilarStockMatch[] = [];

  for (const item of existingStockItems || []) {
    if (!item || typeof item !== 'object') continue;
    const itemRef = String(item.ref || '').trim();
    const itemId = item.id ?? itemRef;
    const itemRefCompact = compactCodeSignature(itemRef);

    // Exclude current article when editing
    if (excludeIdStr && String(itemId).trim().toUpperCase() === excludeIdStr) continue;
    if (excludeRefNorm && itemRefCompact === excludeRefNorm) continue;

    const itemDesignation = String(item.designation || '').trim();
    const itemDesignationNorm = normalizeMdmText(itemDesignation);
    const itemDesignationCompact = compactCodeSignature(itemDesignation);

    const itemOemSignatures = new Set<string>(
      splitOemEntries(item.ref_constructeur)
        .map(compactCodeSignature)
        .filter((s) => s.length >= 4)
    );
    const itemEquivSignatures = new Set<string>(
      splitOemEntries(item.code_equivalents)
        .map(compactCodeSignature)
        .filter((s) => s.length >= 4)
    );

    const reasons = new Set<SimilarityMatchReason>();
    let bestScore = 0;

    // 1. Exact OEM or Equivalent code match
    for (const sig of candOemSignatures) {
      if (itemOemSignatures.has(sig) || itemEquivSignatures.has(sig) || itemRefCompact === sig) {
        reasons.add('OEM_MATCH');
        bestScore = Math.max(bestScore, 98);
      }
    }
    for (const sig of candEquivSignatures) {
      if (itemOemSignatures.has(sig) || itemEquivSignatures.has(sig) || itemRefCompact === sig) {
        reasons.add('EQUIVALENT_MATCH');
        bestScore = Math.max(bestScore, 95);
      }
    }
    if (candRefNorm.length >= 4 && (itemOemSignatures.has(candRefNorm) || itemEquivSignatures.has(candRefNorm))) {
      reasons.add('OEM_MATCH');
      bestScore = Math.max(bestScore, 96);
    }

    // 2. Exact normalized designation match (case/diacritic/punctuation insensitive)
    if (
      candDesignationCompact.length >= 5 &&
      itemDesignationCompact.length >= 5 &&
      (candDesignationCompact === itemDesignationCompact || candDesignationNorm === itemDesignationNorm)
    ) {
      reasons.add('EXACT_DESIGNATION');
      bestScore = Math.max(bestScore, 96);
    }

    // 3. Technical spec code overlap + token Dice/Jaccard similarity
    const itemAllText = [itemDesignation, item.ref_constructeur, item.code_equivalents]
      .filter(Boolean)
      .join(' ');
    const itemTokens = new Set(extractTechnicalTokens(itemAllText));
    const itemSpecCodes = extractAlphanumericSpecCodes(itemAllText);

    // Check shared specific alphanumeric spec codes (e.g. 62052RS, UCP208, SPZ2650)
    const sharedSpecCodes: string[] = [];
    for (const code of candSpecCodes) {
      if (itemSpecCodes.has(code)) {
        sharedSpecCodes.push(code);
      }
    }

    // Check distinct numeric cores so "6205" vs "6206" doesn't over-score on generic words ("ROULEMENT", "BILLES")
    const candNumericRoots = new Set(
      Array.from(candSpecCodes).filter((c) => /^\d{3,}$/.test(c))
    );
    const itemNumericRoots = new Set(
      Array.from(itemSpecCodes).filter((c) => /^\d{3,}$/.test(c))
    );
    const hasConflictingPrimaryModelNumber =
      candNumericRoots.size > 0 &&
      itemNumericRoots.size > 0 &&
      Array.from(candNumericRoots).every((n) => !itemNumericRoots.has(n));

    let sharedTokenCount = 0;
    for (const tok of candTokens) {
      if (itemTokens.has(tok)) sharedTokenCount += 1;
    }

    const unionSize = candTokens.size + itemTokens.size - sharedTokenCount;
    const jaccard = unionSize > 0 ? sharedTokenCount / unionSize : 0;
    const minCard = Math.min(candTokens.size, itemTokens.size);
    const containment = minCard > 0 ? sharedTokenCount / minCard : 0;

    if (sharedSpecCodes.length > 0 && !hasConflictingPrimaryModelNumber) {
      const longestSharedCode = sharedSpecCodes.reduce((max, c) => Math.max(max, c.length), 0);
      if (longestSharedCode >= 5 || (sharedSpecCodes.length >= 2 && sharedTokenCount >= 2)) {
        reasons.add('SPEC_CODE_MATCH');
        const codeScore = Math.min(
          94,
          Math.round(62 + Math.min(20, sharedSpecCodes.length * 8) + containment * 16)
        );
        bestScore = Math.max(bestScore, codeScore);
      }
    }

    if (sharedTokenCount >= 2 && !hasConflictingPrimaryModelNumber) {
      const blendedSimilarity = jaccard * 0.65 + containment * 0.35;
      const tokenScore = Math.round(blendedSimilarity * 100);
      if (tokenScore >= minScore) {
        reasons.add('TOKEN_SIMILARITY');
        bestScore = Math.max(bestScore, Math.min(92, tokenScore));
      }
    }

    if (bestScore >= minScore && reasons.size > 0) {
      matches.push({
        stockItemId: itemId,
        ref: itemRef,
        designation: itemDesignation || itemRef,
        ...(item.ref_constructeur ? { ref_constructeur: String(item.ref_constructeur) } : {}),
        score: bestScore,
        reasons: Array.from(reasons),
        warningMessage: `Article similaire détecté : ${itemRef} — ${itemDesignation || itemRef}`,
      });
    }
  }

  return matches
    .sort((a, b) => b.score - a.score || a.ref.localeCompare(b.ref))
    .slice(0, limit);
}
