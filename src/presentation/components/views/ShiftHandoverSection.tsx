import { useMemo, useState } from 'react';
import { useGmaoStore } from '../../../store/useGmaoStore';
import { filterActiveMachines } from '../../../utils/activeMachines';
import { useAuth } from '../../../context/AuthContext';
import type { ShiftSlot } from '../../../types/operationalExcellence';
import {
  ClipboardCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Clock,
  UserCheck,
  Sun,
  Sunset,
  Moon,
} from 'lucide-react';

interface ShiftHandoverSectionProps {
  activeDateYmd: string;
}

const SHIFT_META: Record<ShiftSlot, { label: string; icon: typeof Sun; badgeClass: string }> = {
  MATIN: {
    label: 'Poste Matin',
    icon: Sun,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  },
  APRES_MIDI: {
    label: 'Poste Après-Midi',
    icon: Sunset,
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
  },
  NUIT: {
    label: 'Poste Nuit',
    icon: Moon,
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
  },
};

export default function ShiftHandoverSection({ activeDateYmd }: ShiftHandoverSectionProps) {
  const { user: currentUser } = useAuth();
  const isReadOnly = !currentUser || String(currentUser.role || '').toUpperCase() === 'VIEWER';

  const machines = useGmaoStore((s) => s.machines) || [];
  const correctiveInterventions = useGmaoStore((s) => s.correctiveInterventions) || [];
  const atelierNotes = useGmaoStore((s) => s.atelierNotes) || [];
  const shiftHandovers = useGmaoStore((s) => s.shiftHandovers) || [];
  const handleAddShiftHandover = useGmaoStore((s) => s.handleAddShiftHandover);
  const handleAcknowledgeShiftHandover = useGmaoStore((s) => s.handleAcknowledgeShiftHandover);

  const [showForm, setShowForm] = useState(false);
  const [shift, setShift] = useState<ShiftSlot>('MATIN');
  const [incomingSupervisor, setIncomingSupervisor] = useState('');
  const [safetyLotoNotes, setSafetyLotoNotes] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Auto-detect currently stopped machines & open urgent atelier notes
  const liveSnapshot = useMemo(() => {
    const activeMachines = filterActiveMachines(machines);
    const criticalBtMachineCodes = new Set<string>();
    for (const bt of correctiveInterventions) {
      const st = String(bt?.statut || '').toUpperCase();
      if (st === 'CLOTURE' || st === 'ANNULE' || String(bt?.action_fermee || '').toUpperCase() === 'OUI') continue;
      const isCrit =
        String(bt?.arret_machine || '').toUpperCase() === 'OUI' ||
        bt?.arret_machine === true ||
        String(bt?.priorite || '').toUpperCase() === 'CRITIQUE';
      if (isCrit && bt?.code_machine) {
        criticalBtMachineCodes.add(String(bt.code_machine).trim().toUpperCase());
      }
    }

    const stoppedMachines = activeMachines
      .filter((m) => {
        const code = String(m.id_machine_registered || m.code || m.id || '').trim().toUpperCase();
        const st = String(m.etat || m.status || '').trim().toUpperCase();
        return st === 'EN_PANNE' || st === 'ARRET' || st === 'HORS_SERVICE' || criticalBtMachineCodes.has(code);
      })
      .map((m) => String(m.id_machine_registered || m.code || m.id));

    const openUrgentNotes = atelierNotes.filter(
      (n) => n.priority === 'URGENT' && (n.status === 'OUVERTE' || n.status === 'EN_COURS')
    );

    return { stoppedMachines, openUrgentNotes };
  }, [machines, correctiveInterventions, atelierNotes]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !handoverNotes.trim()) return;
    const saved = handleAddShiftHandover({
      dateYmd: activeDateYmd || new Date().toISOString().slice(0, 10),
      shift,
      incomingSupervisor: incomingSupervisor.trim() || undefined,
      stoppedMachines: liveSnapshot.stoppedMachines,
      openUrgentNotesCount: liveSnapshot.openUrgentNotes.length,
      safetyLotoNotes: safetyLotoNotes.trim(),
      handoverNotes: handoverNotes.trim(),
    });
    if (saved) {
      setIncomingSupervisor('');
      setSafetyLotoNotes('');
      setHandoverNotes('');
      setShowForm(false);
      setFeedback(`Passation ${SHIFT_META[saved.shift].label} (${saved.dateYmd}) enregistrée.`);
      setTimeout(() => setFeedback(null), 4000);
    }
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-2xs overflow-hidden break-inside-avoid">
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">
              Cahier de Passation de Poste & Consignes Journalières
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Relève d’équipe traçable (Matin / Après-Midi / Nuit) avec état automatique des machines à l’arrêt et notes urgentes
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 print:hidden">
          {liveSnapshot.stoppedMachines.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] font-bold">
              <AlertTriangle className="w-3.5 h-3.5" />
              {liveSnapshot.stoppedMachines.length} machine(s) à l’arrêt
            </span>
          )}
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-2xs transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showForm ? 'Annuler' : 'Nouvelle passation'}</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="mx-4 mt-3 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Handover Creation Form */}
      {showForm && !isReadOnly && (
        <form
          onSubmit={handleSubmit}
          className="p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200/80 dark:border-slate-800 space-y-3.5 print:hidden"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Vacation / Quart
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['MATIN', 'APRES_MIDI', 'NUIT'] as ShiftSlot[]).map((slot) => {
                  const Icon = SHIFT_META[slot].icon;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setShift(slot)}
                      className={`inline-flex items-center justify-center gap-1 px-2 py-2 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                        shift === slot
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{slot === 'APRES_MIDI' ? 'Après-M.' : slot === 'MATIN' ? 'Matin' : 'Nuit'}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Superviseur / Chef de poste entrant
              </label>
              <input
                type="text"
                value={incomingSupervisor}
                onChange={(e) => setIncomingSupervisor(e.target.value)}
                placeholder="Ex : Youssef B. (Équipe B)"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Consignes Sécurité / Consignation LOTO
              </label>
              <input
                type="text"
                value={safetyLotoNotes}
                onChange={(e) => setSafetyLotoNotes(e.target.value)}
                placeholder="Ex : Cadenas LOTO actif sur Presse-02 (armoire HTA)"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Consignes techniques & travaux à poursuivre *
            </label>
            <textarea
              required
              rows={3}
              value={handoverNotes}
              onChange={(e) => setHandoverNotes(e.target.value)}
              placeholder="Décrivez les interventions en cours, pièces en attente, points de vigilance pour le poste suivant..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Snapshot automatique inclus : <strong>{liveSnapshot.stoppedMachines.length}</strong> machine(s) à l’arrêt •{' '}
              <strong>{liveSnapshot.openUrgentNotes.length}</strong> note(s) atelier urgente(s).
            </span>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
            >
              Enregistrer la passation
            </button>
          </div>
        </form>
      )}

      {/* Handovers List */}
      <div className="p-4 sm:p-5 space-y-3">
        {shiftHandovers.length === 0 ? (
          <div className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center bg-slate-50/70 dark:bg-slate-800/30 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
            Aucune passation de poste consignée. Cliquez sur « Nouvelle passation » pour formaliser la relève d’équipe.
          </div>
        ) : (
          shiftHandovers.slice(0, 6).map((h) => {
            const meta = SHIFT_META[h.shift] || SHIFT_META.MATIN;
            const ShiftIcon = meta.icon;
            return (
              <div
                key={h.id}
                className="p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black border ${meta.badgeClass}`}>
                      <ShiftIcon className="w-3 h-3" />
                      {meta.label}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      {h.dateYmd}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Par <strong className="text-slate-800 dark:text-slate-200">{h.author}</strong>
                      {h.incomingSupervisor ? ` → ${h.incomingSupervisor}` : ''}
                    </span>
                  </div>

                  {h.acknowledgedAt ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                      <UserCheck className="w-3 h-3" />
                      Pris en compte par {h.acknowledgedBy} ({h.acknowledgedAt.slice(11, 16)})
                    </span>
                  ) : (
                    !isReadOnly && (
                      <button
                        type="button"
                        onClick={() => handleAcknowledgeShiftHandover(h.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-emerald-400 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:text-emerald-700 transition cursor-pointer print:hidden"
                      >
                        <Clock className="w-3 h-3" />
                        <span>Accuser réception</span>
                      </button>
                    )
                  )}
                </div>

                <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                  {h.handoverNotes}
                </p>

                {h.safetyLotoNotes && (
                  <div className="px-2.5 py-1.5 rounded-lg bg-amber-50/90 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/30 text-[11px] text-amber-900 dark:text-amber-300 flex items-start gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      <strong>Sécurité / LOTO :</strong> {h.safetyLotoNotes}
                    </span>
                  </div>
                )}

                {h.stoppedMachines.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="font-bold text-rose-700 dark:text-rose-300">Machines à l’arrêt :</span>
                    {h.stoppedMachines.map((code) => (
                      <span
                        key={code}
                        className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-200 font-mono font-bold"
                      >
                        {code}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
