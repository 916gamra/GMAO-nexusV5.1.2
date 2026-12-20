import { useMemo, useState } from 'react';
import { Award, CalendarClock, ChevronDown, ChevronUp, Plus, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import {
  computeNextDueDate,
  evaluateHabilitationsRegistry,
  todayYmd,
} from '../../../../domain/compliance/regulatoryControlService';
import type { ITechnician } from '../../../../types/domain';
import type { HabilitationCategory } from '../../../../types/complianceGovernance';

const CATEGORY_LABELS: Record<HabilitationCategory, string> = {
  ELECTRIQUE: 'Habilitation Électrique (NF C 18-510)',
  CACES: 'CACES / Conduite Engins',
  SST: 'SST (Secourisme Travail)',
  HAUTEUR: 'Travail en Hauteur / Harnais',
  ATEX: 'Zone ATEX',
  SOUDAGE: 'Soudage / Permis Feu',
  AUTRE: 'Autre Certification HSE',
};

const QUICK_PRESETS: Array<{ category: HabilitationCategory; code: string; label: string; months: number }> = [
  { category: 'ELECTRIQUE', code: 'B2V / BR', label: 'Chargé de travaux & intervention BT', months: 36 },
  { category: 'ELECTRIQUE', code: 'H0V / B1V', label: 'Exécutant électricien BT / voisinage HT', months: 36 },
  { category: 'CACES', code: 'CACES R489 Cat 3', label: 'Chariot élévateur frontal ≤ 6T', months: 60 },
  { category: 'CACES', code: 'CACES R486', label: 'Nacelle PEMP (Travail en hauteur)', months: 60 },
  { category: 'SST', code: 'SST', label: 'Sauveteur Secouriste du Travail', months: 24 },
  { category: 'ATEX', code: 'ATEX Niveau 1', label: 'Intervention en atmosphère explosive', months: 36 },
];

interface TechnicianHabilitationsPanelProps {
  technicians: ITechnician[];
  canManage: boolean;
  showToast?: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export default function TechnicianHabilitationsPanel({
  technicians,
  canManage,
  showToast,
}: TechnicianHabilitationsPanelProps) {
  const technicianHabilitations = useGmaoStore((s) => s.technicianHabilitations);
  const handleAddTechnicianHabilitation = useGmaoStore((s) => s.handleAddTechnicianHabilitation);
  const handleDeleteTechnicianHabilitation = useGmaoStore(
    (s) => s.handleDeleteTechnicianHabilitation
  );

  const today = useMemo(() => todayYmd(), []);
  const activeTechs = useMemo(
    () =>
      (Array.isArray(technicians) ? technicians : []).filter(
        (t) => t && t.is_active !== false && String(t.statut || '').toUpperCase() !== 'ARCHIVE'
      ),
    [technicians]
  );

  const summary = useMemo(
    () => evaluateHabilitationsRegistry(technicianHabilitations || [], activeTechs, today),
    [technicianHabilitations, activeTechs, today]
  );

  const [isExpanded, setIsExpanded] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    technicianId: '',
    category: 'ELECTRIQUE' as HabilitationCategory,
    code: 'B2V / BR',
    label: 'Chargé de travaux & intervention BT',
    organism: '',
    issuedDate: today,
    expiryDate: computeNextDueDate(today, 36),
    certificateNumber: '',
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (!form.technicianId || !form.code.trim()) {
      showToast?.('Sélectionnez un technicien et saisissez le code d’habilitation.', 'warning');
      return;
    }
    const tech = activeTechs.find(
      (t) => String((t as any).id_technician || t.id || '') === form.technicianId
    );
    const created = handleAddTechnicianHabilitation({
      technicianId: form.technicianId,
      technicianName: tech?.nom || form.technicianId,
      category: form.category,
      code: form.code,
      label: form.label || form.code,
      organism: form.organism || undefined,
      issuedDate: form.issuedDate,
      expiryDate: form.expiryDate,
      certificateNumber: form.certificateNumber || undefined,
    });
    if (created) {
      showToast?.(`Habilitation « ${created.code} » enregistrée pour ${created.technicianName}.`, 'success');
      setShowForm(false);
    }
  };

  return (
    <section
      data-testid="technician-habilitations-panel"
      className="bg-white dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">
                Habilitations Sécurité & Qualifications (Électrique · CACES · SST · ATEX)
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-mono tabular-nums font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                {summary.validCount} valide(s)
              </span>
              {summary.expiringSoonCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-mono tabular-nums font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300">
                  {summary.expiringSoonCount} recyclage ≤30j
                </span>
              )}
              {summary.expiredCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-mono tabular-nums font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300">
                  {summary.expiredCount} expirée(s)
                </span>
              )}
            </div>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400 tabular-nums">
              Suivi réglementaire des titres de sécurité du personnel technique ({summary.coveredTechniciansCount}/
              {summary.activeTechniciansCount} techniciens actifs habilités).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setIsExpanded(true);
                setShowForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showForm ? 'Fermer' : 'Ajouter Habilitation'}</span>
            </button>
          )}
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-label={isExpanded ? 'Replier les habilitations' : 'Déplier les habilitations'}
            onClick={() => setIsExpanded((v) => !v)}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="space-y-4">
          {showForm && canManage && (
            <form
              onSubmit={handleSubmit}
              className="p-4 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/90 dark:border-slate-700 space-y-3"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
                  Modèles rapides :
                </span>
                {QUICK_PRESETS.map((p) => (
                  <button
                    key={p.code}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        category: p.category,
                        code: p.code,
                        label: p.label,
                        expiryDate: computeNextDueDate(prev.issuedDate, p.months),
                      }))
                    }
                    className="px-2 py-1 rounded-lg text-[10.5px] font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400 cursor-pointer"
                  >
                    {p.code}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="hab-tech" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Technicien *
                  </label>
                  <select
                    id="hab-tech"
                    required
                    value={form.technicianId}
                    onChange={(e) => setForm({ ...form, technicianId: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">— Choisir un technicien —</option>
                    {activeTechs.map((t, idx) => {
                      const techId = String((t as any).id_technician || t.id || '');
                      return (
                        <option key={techId || `tech-${idx}`} value={techId}>
                          {t.nom} ({techId})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label htmlFor="hab-cat" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Domaine HSE
                  </label>
                  <select
                    id="hab-cat"
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as HabilitationCategory })
                    }
                    className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="hab-code" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Code titre *
                  </label>
                  <input
                    id="hab-code"
                    required
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="Ex: B2V / BR"
                    className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label htmlFor="hab-label" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Intitulé
                  </label>
                  <input
                    id="hab-label"
                    type="text"
                    value={form.label}
                    onChange={(e) => setForm({ ...form, label: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label htmlFor="hab-issued" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Date délivrance
                  </label>
                  <input
                    id="hab-issued"
                    type="date"
                    value={form.issuedDate}
                    onChange={(e) => setForm({ ...form, issuedDate: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label htmlFor="hab-expiry" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Date expiration *
                  </label>
                  <input
                    id="hab-expiry"
                    required
                    type="date"
                    value={form.expiryDate}
                    onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label htmlFor="hab-org" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Organisme formateur
                  </label>
                  <input
                    id="hab-org"
                    type="text"
                    value={form.organism}
                    onChange={(e) => setForm({ ...form, organism: e.target.value })}
                    placeholder="Ex: APAVE / OFPPT / Bureau Veritas"
                    className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full py-2 px-3 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer"
                  >
                    Enregistrer le titre
                  </button>
                </div>
              </div>
            </form>
          )}

          {summary.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-5 text-center text-xs text-slate-500 dark:text-slate-400">
              Aucune habilitation enregistrée. Ajoutez les titres électriques (B2V/BR), CACES ou SST de vos techniciens pour activer la veille automatique des recyclages.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {summary.items.map(({ habilitation, status, daysRemaining }) => (
                <div
                  key={habilitation.id}
                  className="p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex items-start justify-between gap-2"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {status === 'EXPIRE' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300">
                          <ShieldAlert className="w-3 h-3" /> Expirée
                        </span>
                      ) : status === 'A_RENOUVELER' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300">
                          <CalendarClock className="w-3 h-3" /> J-{daysRemaining}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                          <ShieldCheck className="w-3 h-3" /> Valide
                        </span>
                      )}
                      <span className="font-mono text-[11px] font-black text-blue-700 dark:text-blue-400">
                        {habilitation.code}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {habilitation.technicianName || habilitation.technicianId}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {habilitation.label}
                    </div>
                    <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                      Exp: {habilitation.expiryDate}
                      {habilitation.organism ? ` · ${habilitation.organism}` : ''}
                    </div>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      aria-label={`Supprimer habilitation ${habilitation.code}`}
                      onClick={() => {
                        if (!canManage) return;
                        handleDeleteTechnicianHabilitation(habilitation.id);
                        showToast?.('Habilitation supprimée.', 'info');
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
