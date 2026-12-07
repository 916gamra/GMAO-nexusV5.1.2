import React, { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { EngineeringRecord, Machine } from '../domain/types';

export type DeleteTarget =
  | { kind: 'record'; record: EngineeringRecord }
  | { kind: 'machine'; machine: Machine; linkedRecordsCount: number };

interface DeleteConfirmModalProps {
  target: DeleteTarget | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  target,
  onCancel,
  onConfirm,
}) => {
  const [confirmCascade, setConfirmCascade] = useState(false);

  useEffect(() => {
    setConfirmCascade(false);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [target, onCancel]);

  if (!target) return null;

  const isMachineWithLinkedRecords =
    target.kind === 'machine' && target.linkedRecordsCount > 0;
  const isDeleteDisabled = isMachineWithLinkedRecords && !confirmCascade;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full sm:max-w-md rounded-t-[28px] sm:rounded-[26px] bg-white border border-slate-200 p-6 pb-8 sm:pb-6 shadow-2xl">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-4 sm:hidden" />
        <h3 id="delete-modal-title" className="text-base font-bold text-slate-900">
          {target.kind === 'record'
            ? 'Supprimer cette entrée technique ?'
            : `Supprimer la machine ${target.machine.code} ?`}
        </h3>
        <div className="text-xs text-slate-600 mt-2 leading-relaxed space-y-2.5">
          {target.kind === 'record' ? (
            <p>
              L’entrée <strong>« {target.record.title} »</strong> ({target.record.refNumber}) sera
              supprimée définitivement de la base locale et consignée dans le journal d’audit.
            </p>
          ) : (
            <>
              <p>
                La machine <strong>{target.machine.code}</strong> ({target.machine.name}) est
                sélectionnée pour suppression.
              </p>
              {isMachineWithLinkedRecords && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-950">
                  <div className="flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                    <div className="text-[11px] leading-relaxed">
                      <strong>Protection Intégrité GMAO (Anti-Orphelins) :</strong> Cet équipement
                      possède <strong>{target.linkedRecordsCount}</strong> fiche(s) technique(s)
                      rattachée(s). Pour éviter toute fiche orpheline, la suppression est verrouillée
                      par défaut.
                    </div>
                  </div>
                  <label className="mt-2.5 flex items-center gap-2 cursor-pointer font-semibold text-[11px] text-amber-950">
                    <input
                      type="checkbox"
                      checked={confirmCascade}
                      onChange={(e) => setConfirmCascade(e.target.checked)}
                      className="w-4 h-4 accent-[#BE123C] rounded cursor-pointer"
                    />
                    <span>
                      Autoriser la suppression en cascade ({target.linkedRecordsCount} fiche(s) +
                      machine)
                    </span>
                  </label>
                </div>
              )}
            </>
          )}
        </div>
        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 bg-[#F2F4F7] hover:bg-slate-200/70 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={isDeleteDisabled}
            onClick={onConfirm}
            className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#BE123C] hover:bg-rose-800 disabled:opacity-40 disabled:pointer-events-none text-white text-xs font-bold cursor-pointer transition-opacity"
          >
            Supprimer
          </button>
        </div>
      </div>
    </div>
  );
};
