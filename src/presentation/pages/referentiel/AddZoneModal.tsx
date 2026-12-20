import { useState, useEffect, useMemo, useRef, type FormEvent } from 'react';
import { MapPin, Plus, X } from 'lucide-react';
import SequentialCodePicker from '../../components/common/SequentialCodePicker';
import { useModalDialogA11y } from '../../hooks/useModalDialogA11y';

export interface AddZoneModalProps {
  isOpen: boolean;
  onClose: () => void;
  zones?: any[];
  onAddZone: (zone: {
    code_zone: string;
    id_zone: string;
    libelle: string;
    type: string;
    description: string;
  }) => boolean | void;
}

export default function AddZoneModal({
  isOpen,
  onClose,
  zones = [],
  onAddZone,
}: AddZoneModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialogA11y({ open: isOpen, onClose, dialogRef });

  const [form, setForm] = useState({
    code_zone: '',
    id_zone: '',
    libelle: '',
    type: 'FINITION',
    description: '',
  });
  const [error, setError] = useState('');

  const autoZoneCode = useMemo(() => {
    const nums = zones
      .map((z) => {
        const val = z.code_zone || z.code || z.id_zone || '';
        const m = String(val).match(/ZONE-(\d+)/i);
        return m ? parseInt(m[1], 10) : 0;
      })
      .filter((n) => !isNaN(n));
    const max = nums.length > 0 ? Math.max(...nums) : 0;
    return `ZONE-${String(max + 1).padStart(2, '0')}`;
  }, [zones]);

  const takenZoneNumbers = useMemo(() => {
    const set = new Set<number>();
    zones.forEach((z) => {
      const val = z.code_zone || z.code || z.id_zone || '';
      const m = String(val).match(/(\d+)$/);
      if (m) set.add(parseInt(m[1], 10));
    });
    return set;
  }, [zones]);

  useEffect(() => {
    if (isOpen) {
      setForm({
        code_zone: autoZoneCode,
        id_zone: '',
        libelle: '',
        type: 'FINITION',
        description: '',
      });
      setError('');
    }
  }, [isOpen, autoZoneCode]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!form.code_zone.trim()) {
      setError('Veuillez sélectionner ou générer un Code Zone.');
      return;
    }
    if (!form.id_zone.trim()) {
      setError("Veuillez saisir l'ID Zone (ex: POL, DET, AMBO).");
      return;
    }
    if (!form.libelle.trim()) {
      setError('Veuillez saisir le libellé de la zone.');
      return;
    }

    const cleanId = form.id_zone.trim().toUpperCase();
    const cleanCode = form.code_zone.trim().toUpperCase();
    if (
      zones.some((z) => {
        const zId = String(z.id_zone || '').trim().toUpperCase();
        const zCode = String(z.code_zone || z.code || '').trim().toUpperCase();
        return zId === cleanId || (cleanCode && zCode === cleanCode);
      })
    ) {
      setError(`Cet ID ("${cleanId}") ou code ("${cleanCode}") de zone existe déjà.`);
      return;
    }

    const ok = onAddZone({
      code_zone: cleanCode,
      id_zone: cleanId,
      libelle: form.libelle.trim(),
      type: form.type.trim().toUpperCase(),
      description: form.description.trim(),
    });
    if (ok === false) {
      setError('Impossible de créer la zone (doublon ou règle de validation).');
      return;
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/55 dark:bg-black/75 backdrop-blur-xs overflow-y-auto animate-fadeIn">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Nouvelle Zone / Atelier"
        tabIndex={-1}
        className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col outline-none"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between rounded-t-2xl">
          <div className="flex items-center gap-3">
            <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center text-purple-600 dark:text-purple-400 shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 leading-tight">
                Nouvelle Zone / Atelier
              </h3>
              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                Création et intégration directe au workflow
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-4 sm:p-5 overflow-y-auto max-h-[calc(100vh-120px)]">
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 text-xs font-medium">
                {error}
              </div>
            )}

            {/* Code Zone (Automatic / Sequential Picker) */}
            <div>
              <SequentialCodePicker
                prefix="ZONE-"
                currentCode={form.code_zone}
                onChangeCode={(newCode) => setForm((prev) => ({ ...prev, code_zone: newCode }))}
                autoGeneratedCode={autoZoneCode}
                takenNumbers={takenZoneNumbers}
                label="Code Zone (ex: ZONE-01) *"
                helperText="Code séquentiel système avec choix libre du numéro"
              />
            </div>

            {/* ID Zone (Manual User Identifier) */}
            <div>
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                ID Zone (ex: POL, DET, AMBO) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="ex: POL, DET, AMBO..."
                value={form.id_zone}
                onChange={(e) => setForm({ ...form, id_zone: e.target.value.toUpperCase() })}
                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/15 shadow-2xs transition"
              />
              <p className="text-[10.5px] text-slate-400 dark:text-slate-500 mt-1">
                Identifiant manuel utilisateur (ex: DET, POL, SAT, AMBO)
              </p>
            </div>

            {/* Libellé */}
            <div>
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Libellé / Désignation de l&apos;Atelier <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="ex: Polissage, Emboutissage..."
                value={form.libelle}
                onChange={(e) => setForm({ ...form, libelle: e.target.value })}
                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/15 shadow-2xs transition"
              />
            </div>

            {/* Type */}
            <div>
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Type de Zone
              </label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
                className="w-full h-9 px-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/15 shadow-2xs transition"
              >
                <option value="FINITION">FINITION</option>
                <option value="DECOUPE">DECOUPE</option>
                <option value="SUPPORT">SUPPORT</option>
                <option value="FORMAGE">FORMAGE</option>
                <option value="ASSEMBLAGE_FINAL">ASSEMBLAGE FINAL</option>
                <option value="STOCK">STOCK</option>
                <option value="AUTRE">AUTRE</option>
              </select>
            </div>

            {/* Description */}
            <div>
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Description (Philosophie Industrielle)
              </label>
              <textarea
                rows={3}
                placeholder="Principe physique et mécanique de l'opération..."
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/15 shadow-2xs transition resize-none"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold transition cursor-pointer text-xs shadow-2xs"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl btn-primary-accent font-bold transition shadow-xs cursor-pointer text-xs flex items-center gap-1.5 active:scale-[0.98]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Créer la Zone</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
