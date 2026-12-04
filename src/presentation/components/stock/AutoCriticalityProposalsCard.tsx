import React, { useState } from 'react';
import { ShieldAlert, ArrowRight, CheckCircle2, X, Clock, AlertTriangle, Lock } from 'lucide-react';
import type { AutoCriticalityProposal } from '../../../domain/stock/autoCriticalityService';

export interface AutoCriticalityProposalsCardProps {
  proposals: AutoCriticalityProposal[];
  canApprove: boolean;
  onApprove: (proposal: AutoCriticalityProposal) => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}

export function AutoCriticalityProposalsCard({
  proposals,
  canApprove,
  onApprove,
  title = 'Propositions Auto-Criticité ABC (Gouvernance Stock ➔ Fiabilité)',
  subtitle = 'Pièces de classe B/C impliquées dans ≥ 2 arrêts critiques ou ≥ 4h d’arrêt cumulé sur 12 mois. Aucune mutation silencieuse : validation explicite et journalisation AUDIT_EVENTS.',
  compact = false,
}: AutoCriticalityProposalsCardProps) {
  const [dismissedRefs, setDismissedRefs] = useState<Record<string, boolean>>({});

  const visibleProposals = (proposals || []).filter((p) => !dismissedRefs[p.ref]);
  if (visibleProposals.length === 0) return null;

  const handleDismiss = (ref: string) => {
    setDismissedRefs((prev) => ({ ...prev, [ref]: true }));
  };

  return (
    <section
      data-testid="auto-criticality-proposals-card"
      className={`rounded-3xl border border-rose-200/90 bg-gradient-to-br from-rose-500/8 via-amber-500/5 to-white shadow-sm ${
        compact ? 'p-4 space-y-3' : 'p-5 sm:p-6 space-y-4'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-2xl bg-rose-500/15 border border-rose-200 flex items-center justify-center text-rose-700 shrink-0 mt-0.5">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-black text-slate-900 tracking-tight">{title}</h3>
              <span
                data-testid="auto-criticality-count-badge"
                className="px-2 py-0.5 rounded-full text-[10.5px] font-mono font-black bg-rose-100 text-rose-800 border border-rose-200"
              >
                {visibleProposals.length} proposition{visibleProposals.length > 1 ? 's' : ''}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{subtitle}</p>
          </div>
        </div>

        {!canApprove && (
          <span
            data-testid="auto-criticality-readonly-badge"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200"
          >
            <Lock className="w-3.5 h-3.5" />
            Validation réservée (Responsable / Magasinier)
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {visibleProposals.map((proposal) => (
          <div
            key={proposal.ref}
            data-testid={`auto-criticality-item-${proposal.ref}`}
            className="bg-white rounded-2xl border border-rose-200/80 p-4 shadow-2xs flex flex-col justify-between gap-3"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono font-black text-xs text-slate-900 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200">
                      {proposal.ref}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-black bg-amber-50 text-amber-800 border border-amber-200">
                      Classe {proposal.currentCriticality}
                      <ArrowRight className="w-2.5 h-2.5" />
                      <span className="text-rose-700">Classe A</span>
                    </span>
                  </div>
                  <p
                    className="text-xs font-bold text-slate-800 mt-1.5 truncate"
                    title={proposal.designation}
                  >
                    {proposal.designation}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleDismiss(proposal.ref)}
                  title="Masquer temporairement cette proposition"
                  aria-label={`Ignorer la proposition pour ${proposal.ref}`}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 font-bold">
                  <AlertTriangle className="w-3 h-3" />
                  {proposal.stoppageCount} arrêt{proposal.stoppageCount > 1 ? 's' : ''}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-50 text-slate-700 border border-slate-200 font-bold">
                  <Clock className="w-3 h-3 text-slate-500" />
                  {proposal.totalDowntimeHours}h cumulées
                </span>
              </div>

              {proposal.affectedMachines.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {proposal.affectedMachines.slice(0, 4).map((m) => (
                    <span
                      key={m}
                      className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-mono font-bold"
                    >
                      {m}
                    </span>
                  ))}
                  {proposal.affectedMachines.length > 4 && (
                    <span className="text-[10px] font-mono text-slate-500">
                      +{proposal.affectedMachines.length - 4}
                    </span>
                  )}
                </div>
              )}

              <p className="text-[11px] text-slate-600 leading-relaxed">{proposal.justification}</p>
            </div>

            {canApprove && (
              <button
                type="button"
                data-testid={`approve-criticality-${proposal.ref}`}
                onClick={() => onApprove(proposal)}
                className="w-full py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition cursor-pointer shadow-sm shadow-rose-600/20 flex items-center justify-center gap-1.5 active:scale-[0.99]"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Valider passage en Classe A</span>
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export default AutoCriticalityProposalsCard;
