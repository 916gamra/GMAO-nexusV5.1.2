import React, { useMemo } from 'react';
import { Sparkles, AlertTriangle, Check } from 'lucide-react';
import {
  formatNounModifierDesignation,
  findSimilarStockItems,
  type SimilarStockMatch,
} from '../../../../domain/stock/nounModifierService';
import type { IStockItem } from '../../../../types/domain';

export interface StockMdmAssistantBarProps {
  groupLabel?: string;
  typeLabel?: string;
  refValue?: string;
  designation: string;
  refConstructeur?: string;
  codeEquivalents?: string;
  stockItems: Array<Partial<IStockItem>>;
  excludeId?: string | number;
  excludeRef?: string;
  onApplyStandardDesignation: (formatted: string) => void;
}

const REASON_LABELS: Record<string, string> = {
  OEM_MATCH: 'Même Réf. OEM',
  EQUIVALENT_MATCH: 'Code équivalent identique',
  EXACT_DESIGNATION: 'Désignation identique',
  SPEC_CODE_MATCH: 'Code technique commun',
  TOKEN_SIMILARITY: 'Libellé très proche',
};

export function StockMdmAssistantBar({
  groupLabel,
  typeLabel,
  refValue,
  designation,
  refConstructeur,
  codeEquivalents,
  stockItems,
  excludeId,
  excludeRef,
  onApplyStandardDesignation,
}: StockMdmAssistantBarProps) {
  const formattedPreview = useMemo(() => {
    const hasMeaningfulInput =
      Boolean(String(designation || '').trim()) || Boolean(String(refConstructeur || '').trim());
    if (!hasMeaningfulInput) return '';
    return formatNounModifierDesignation({
      groupLabel,
      typeLabel,
      specs: designation,
      oemRef: refConstructeur,
    });
  }, [groupLabel, typeLabel, designation, refConstructeur]);

  const isAlreadyStandardized =
    Boolean(formattedPreview) &&
    String(designation || '').trim() === formattedPreview;

  const similarMatches: SimilarStockMatch[] = useMemo(() => {
    return findSimilarStockItems(
      {
        ref: refValue,
        designation,
        ref_constructeur: refConstructeur,
        code_equivalents: codeEquivalents,
        excludeId,
        excludeRef,
      },
      stockItems,
      { minScore: 60, limit: 3 }
    );
  }, [refValue, designation, refConstructeur, codeEquivalents, excludeId, excludeRef, stockItems]);

  if (!formattedPreview && similarMatches.length === 0) return null;

  return (
    <div className="space-y-2.5" data-testid="stock-mdm-assistant">
      {/* ISO 22745 / eCl@ss Noun-Modifier 1-Click Standardization Preview */}
      {formattedPreview && (
        <div
          data-testid="iso22745-preview-bar"
          className="rounded-xl border border-indigo-200/90 bg-indigo-50/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-indigo-800">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>Standard ISO 22745 (Nom-Modificateur)</span>
            </div>
            <p
              data-testid="iso22745-preview-text"
              className="font-mono text-[11.5px] font-bold text-slate-900 truncate mt-0.5"
              title={formattedPreview}
            >
              {formattedPreview}
            </p>
          </div>

          {isAlreadyStandardized ? (
            <span
              data-testid="iso22745-standardized-badge"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10.5px] font-bold shrink-0"
            >
              <Check className="w-3 h-3" />
              Standardisé
            </span>
          ) : (
            <button
              type="button"
              data-testid="iso22745-apply-btn"
              onClick={() => onApplyStandardDesignation(formattedPreview)}
              className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-bold transition cursor-pointer shadow-2xs shrink-0 active:scale-95"
            >
              Appliquer standard
            </button>
          )}
        </div>
      )}

      {/* Non-Blocking Live Duplicate / Near-Duplicate Warning */}
      {similarMatches.length > 0 && (
        <div
          data-testid="mdm-duplicate-warning"
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50/90 px-3 py-2.5 space-y-1.5"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-black text-amber-900">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>
              Doublon potentiel détecté ({similarMatches.length} article
              {similarMatches.length > 1 ? 's' : ''} similaire
              {similarMatches.length > 1 ? 's' : ''} en stock — avertissement non bloquant)
            </span>
          </div>

          <ul className="space-y-1">
            {similarMatches.map((match) => (
              <li
                key={match.ref}
                data-testid={`mdm-duplicate-item-${match.ref}`}
                className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white/85 rounded-lg px-2.5 py-1.5 border border-amber-200/80"
              >
                <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono font-black text-slate-900">{match.ref}</span>
                  <span className="text-slate-700 font-semibold truncate">{match.designation}</span>
                  {match.ref_constructeur && (
                    <span className="font-mono text-[10px] text-slate-500">
                      (OEM: {match.ref_constructeur})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {match.reasons.slice(0, 2).map((r) => (
                    <span
                      key={r}
                      className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 text-[9.5px] font-bold"
                    >
                      {REASON_LABELS[r] || r}
                    </span>
                  ))}
                  <span className="font-mono text-[10px] font-black text-amber-800 ml-0.5">
                    {match.score}%
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default StockMdmAssistantBar;
