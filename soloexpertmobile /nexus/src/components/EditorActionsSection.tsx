import React from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';
import { RecordType } from '../domain/types';
import { QUICK_UNIT_TOKENS } from '../domain/recordMeta';

interface EditorActionsSectionProps {
  type: RecordType;
  isOpen: boolean;
  onToggle: () => void;
  actions: string;
  onChangeActions: React.Dispatch<React.SetStateAction<string>>;
  recommendations: string;
  onChangeRecommendations: (value: string) => void;
  safetyNote: string;
  onChangeSafetyNote: (value: string) => void;
  isApproved: boolean;
  onChangeIsApproved: (value: boolean) => void;
  actionsLabel: string;
  actionsPlaceholder: string;
  recoLabel: string;
  recoPlaceholder: string;
}

export const EditorActionsSection: React.FC<EditorActionsSectionProps> = ({
  type,
  isOpen,
  onToggle,
  actions,
  onChangeActions,
  recommendations,
  onChangeRecommendations,
  safetyNote,
  onChangeSafetyNote,
  isApproved,
  onChangeIsApproved,
  actionsLabel,
  actionsPlaceholder,
  recoLabel,
  recoPlaceholder,
}) => {
  return (
    <div className="bg-white border border-slate-900/[0.06] rounded-[24px] p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <button
        type="button"
        onClick={onToggle}
        className="w-full min-h-[44px] flex items-center justify-between pb-3 border-b border-slate-100 text-left text-xs font-bold text-[#0369A1] uppercase tracking-wider cursor-pointer"
      >
        <span>
          {type === 'corrective'
            ? '03. Travaux Réalisés, Recommandations & Consignation'
            : '02. Détails Techniques, Procédure & Recommandations'}
        </span>
        {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>

      {isOpen && (
        <div className="space-y-4 pt-3">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="editor-actions-textarea"
                className="block text-xs font-semibold text-slate-700"
              >
                {actionsLabel}
              </label>
              <div className="flex flex-wrap items-center gap-1">
                {QUICK_UNIT_TOKENS.map((token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() =>
                      onChangeActions((prev) =>
                        prev ? `${prev}${token === '• ' ? '\n• ' : ` ${token}`}` : token
                      )
                    }
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-[11px] font-semibold transition-colors cursor-pointer"
                    title={`Insérer ${token}`}
                  >
                    +{token.trim() || 'Puce'}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              id="editor-actions-textarea"
              value={actions}
              onChange={(e) => onChangeActions(e.target.value)}
              rows={5}
              placeholder={actionsPlaceholder}
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 leading-relaxed focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/20"
            />
          </div>

          <div>
            <label
              htmlFor="editor-reco-textarea"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              {recoLabel}
            </label>
            <textarea
              id="editor-reco-textarea"
              value={recommendations}
              onChange={(e) => onChangeRecommendations(e.target.value)}
              rows={4}
              placeholder={recoPlaceholder}
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 leading-relaxed focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/20"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="editor-safety-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Note Sécurité / Consignation LOTO / HSE (Apparaît en encadré sur le rapport A4)
            </label>
            <input
              id="editor-safety-input"
              type="text"
              value={safetyNote}
              onChange={(e) => onChangeSafetyNote(e.target.value)}
              placeholder="Ex: Ventilation obligatoire en fin de charge / Vérification 0V VAT avant remise en service"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-amber-50/40 px-3.5 py-2 text-xs text-slate-900 focus:border-[#B45309] focus:bg-white focus:outline-none"
            />
            <div className="rounded-xl border border-amber-200/90 bg-amber-50/75 px-3 py-2 text-[11px] text-amber-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
              <span>
                <strong>Avertissement Sécurité LOTO :</strong> Cette mention est enregistrée dans le
                journal d’audit mais ne remplace jamais la procédure officielle de consignation
                physique par cadenas nominatif et vérification d’absence de tension (VAT).
              </span>
            </div>
          </div>

          <div className="pt-1 border-t border-slate-100">
            <label className="flex items-start gap-3 p-3 rounded-2xl border border-slate-200 bg-[#F8FAFC] cursor-pointer hover:border-[#0284C7]/40 transition-colors">
              <input
                type="checkbox"
                checked={isApproved}
                onChange={(e) => onChangeIsApproved(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-[#0369A1] shrink-0"
              />
              <div className="text-xs">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#047857]" />
                  <span>Approuver et verrouiller ce rapport (Lecture seule)</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Une fiche approuvée devient immuable avec signature horodatée sur la feuille A4.
                  Toute modification ultérieure générera une nouvelle révision (Rév. N+1).
                </p>
              </div>
            </label>
          </div>
        </div>
      )}
    </div>
  );
};
