import React from 'react';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import type { MachineWarrantyGuardResult } from '../../../domain/machines/warrantyGuardService';

export interface WarrantyGuardBannerProps {
  guard: MachineWarrantyGuardResult | null | undefined;
  compact?: boolean;
  testId?: string;
}

/**
 * Live Warranty & OEM Contract Shield Banner rendered during DI/BT creation and Shift Rapid Entry.
 * Follows NEXUS GMAO visual standard (hairline full border, static semantic colors, tabular numerals,
 * full Light + Obsidian Dark Mode contrast pairs).
 */
export default function WarrantyGuardBanner({
  guard,
  compact = false,
  testId = 'warranty-guard-banner',
}: WarrantyGuardBannerProps) {
  if (!guard || !guard.isCovered) return null;

  const isExpiring = guard.isExpiringSoon;
  const Icon = isExpiring ? ShieldAlert : ShieldCheck;

  const containerTone = isExpiring
    ? 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-300/80 dark:border-amber-700/70 text-amber-950 dark:text-amber-100'
    : 'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-300/80 dark:border-emerald-700/70 text-emerald-950 dark:text-emerald-100';

  const iconTone = isExpiring
    ? 'text-amber-700 dark:text-amber-300 bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-800'
    : 'text-emerald-700 dark:text-emerald-300 bg-white dark:bg-slate-900 border-emerald-200 dark:border-emerald-800';

  const metaTone = isExpiring
    ? 'text-amber-800 dark:text-amber-200'
    : 'text-emerald-800 dark:text-emerald-200';

  return (
    <div
      role="status"
      data-testid={testId}
      className={`rounded-2xl border ${containerTone} ${
        compact ? 'px-3 py-2.5' : 'px-3.5 py-3'
      } flex items-start gap-3 transition-colors`}
    >
      <div
        className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 shadow-2xs ${iconTone}`}
      >
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <p className="text-xs font-bold leading-snug">{guard.headlineFr}</p>
          {guard.daysRemaining !== null && (
            <span className={`text-[11px] font-mono tabular-nums font-semibold ${metaTone}`}>
              · J-{guard.daysRemaining}
            </span>
          )}
        </div>
        <p className={`text-[11px] leading-relaxed ${metaTone}`}>{guard.advisoryFr}</p>
        {(guard.supplierName || guard.contractCode) && (
          <div className={`text-[10.5px] font-medium flex flex-wrap items-center gap-2 pt-0.5 ${metaTone}`}>
            {guard.supplierName && <span>OEM / Fournisseur : {guard.supplierName}</span>}
            {guard.supplierName && guard.contractCode && <span aria-hidden="true">·</span>}
            {guard.contractCode && (
              <span className="font-mono">Contrat {guard.contractCode}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
