import { useMemo, useState } from 'react';
import AnimatedPage from '../../components/common/AnimatedPage';
import PageHeaderIcon from '../../components/common/PageHeaderIcon';
import { GmaoKpiCard, GmaoKpiGrid } from '../../components/common/GmaoKpiCard';
import { useGmaoStore } from '../../../store/useGmaoStore';
import { filterActiveMachines } from '../../../utils/activeMachines';
import { useAuth } from '../../../context/AuthContext';
import { AuthorizationService } from '../../../core/security/AuthorizationService';
import type {
  AtelierNotePriority,
  AtelierNoteStatus,
  IAtelierNote,
} from '../../../types/operationalExcellence';
import {
  ClipboardList,
  Plus,
  Search,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Wrench,
  Calendar,
  Trash2,
  ArrowRight,
  MapPin,
  User,
  Factory,
  Archive,
  Play,
  X,
} from 'lucide-react';

interface AtelierActionBoardViewProps {
  onNavigateTab?: (tabId: string) => void;
  showToast?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

const PRIORITY_META: Record<
  AtelierNotePriority,
  {
    label: string;
    railClass: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  URGENT: {
    label: 'Urgent',
    railClass: 'border-l-rose-500',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
    dotClass: 'bg-rose-500',
  },
  MOYEN: {
    label: 'Moyen',
    railClass: 'border-l-amber-500',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
    dotClass: 'bg-amber-500',
  },
  FAIBLE: {
    label: 'Faible',
    railClass: 'border-l-sky-500',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
    dotClass: 'bg-sky-500',
  },
};

const STATUS_META: Record<
  AtelierNoteStatus,
  {
    label: string;
    badgeClass: string;
  }
> = {
  OUVERTE: {
    label: 'Ouverte',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  EN_COURS: {
    label: 'En cours',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
  },
  CONVERTIE: {
    label: 'Convertie',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  },
  ARCHIVEE: {
    label: 'Archivée',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800/70 dark:text-slate-400 dark:border-slate-700',
  },
};

export default function AtelierActionBoardView({
  onNavigateTab,
  showToast,
}: AtelierActionBoardViewProps) {
  const { user: currentUser } = useAuth();
  const isReadOnly = !currentUser || String(currentUser.role || '').toUpperCase() === 'VIEWER';
  const canCreateCorrective =
    Boolean(currentUser) &&
    (AuthorizationService.hasPermission(currentUser, 'corrective.execute') ||
      AuthorizationService.hasPermission(currentUser, 'corrective.manage'));

  const atelierNotes = useGmaoStore((s) => s.atelierNotes) || [];
  const machines = useGmaoStore((s) => s.machines) || [];
  const zones = useGmaoStore((s) => s.zones) || [];
  const technicians = useGmaoStore((s) => s.technicians) || [];
  const handleAddAtelierNote = useGmaoStore((s) => s.handleAddAtelierNote);
  const handleUpdateAtelierNote = useGmaoStore((s) => s.handleUpdateAtelierNote);
  const handleDeleteAtelierNote = useGmaoStore((s) => s.handleDeleteAtelierNote);
  const handleMarkAtelierNoteConverted = useGmaoStore((s) => s.handleMarkAtelierNoteConverted);
  const handleAddDemandeIntervention = useGmaoStore((s) => s.handleAddDemandeIntervention);

  const activeMachines = useMemo(() => filterActiveMachines(machines), [machines]);
  const activeTechnicians = useMemo(
    () => technicians.filter((t) => t && t.is_active !== false && String(t.statut || '').toUpperCase() !== 'ARCHIVE'),
    [technicians]
  );

  // Filters
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | AtelierNotePriority>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ALL' | AtelierNoteStatus>('ACTIVE');
  const [machineFilter, setMachineFilter] = useState<string>('ALL');

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<AtelierNotePriority>('URGENT');
  const [machineCode, setMachineCode] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [assignee, setAssignee] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const kpis = useMemo(() => {
    let openCount = 0;
    let urgentOpenCount = 0;
    let inProgressCount = 0;
    let convertedCount = 0;
    for (const note of atelierNotes) {
      if (note.status === 'OUVERTE') {
        openCount += 1;
        if (note.priority === 'URGENT') urgentOpenCount += 1;
      } else if (note.status === 'EN_COURS') {
        inProgressCount += 1;
        if (note.priority === 'URGENT') urgentOpenCount += 1;
      } else if (note.status === 'CONVERTIE') {
        convertedCount += 1;
      }
    }
    return { openCount, urgentOpenCount, inProgressCount, convertedCount };
  }, [atelierNotes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    const priorityRank: Record<AtelierNotePriority, number> = { URGENT: 0, MOYEN: 1, FAIBLE: 2 };
    return atelierNotes
      .filter((note) => {
        if (statusFilter === 'ACTIVE') {
          if (note.status === 'ARCHIVEE') return false;
        } else if (statusFilter !== 'ALL' && note.status !== statusFilter) {
          return false;
        }
        if (priorityFilter !== 'ALL' && note.priority !== priorityFilter) return false;
        if (machineFilter !== 'ALL' && String(note.machineCode || '') !== machineFilter) return false;
        if (!q) return true;
        return (
          note.title.toLowerCase().includes(q) ||
          note.description.toLowerCase().includes(q) ||
          String(note.machineCode || '').toLowerCase().includes(q) ||
          String(note.assignee || '').toLowerCase().includes(q) ||
          String(note.createdBy || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aDone = a.status === 'CONVERTIE' || a.status === 'ARCHIVEE' ? 1 : 0;
        const bDone = b.status === 'CONVERTIE' || b.status === 'ARCHIVEE' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        if (priorityRank[a.priority] !== priorityRank[b.priority]) {
          return priorityRank[a.priority] - priorityRank[b.priority];
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [atelierNotes, search, priorityFilter, statusFilter, machineFilter]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !title.trim()) return;
    const selectedMachine = activeMachines.find(
      (m) => String(m.id_machine_registered || m.code || m.id) === machineCode
    );
    const resolvedZone = zoneId || (selectedMachine?.id_zone_default ? String(selectedMachine.id_zone_default) : '');
    const created = handleAddAtelierNote({
      title: title.trim(),
      description: description.trim(),
      priority,
      machineCode: machineCode || undefined,
      zoneId: resolvedZone || undefined,
      assignee: assignee || undefined,
      dueDate: dueDate || undefined,
    });
    if (created) {
      setTitle('');
      setDescription('');
      setPriority('URGENT');
      setMachineCode('');
      setZoneId('');
      setAssignee('');
      setDueDate('');
      setShowCreateForm(false);
      showToast?.(`Note atelier "${created.title}" enregistrée.`, 'success');
    }
  };

  const handleConvertToDI = (note: IAtelierNote) => {
    if (isReadOnly || !canCreateCorrective) {
      showToast?.('Privilège insuffisant pour créer une Demande d’Intervention.', 'warning');
      return;
    }
    const matchedMachine = activeMachines.find(
      (m) =>
        String(m.id_machine_registered || m.code || m.id).toUpperCase() ===
        String(note.machineCode || '').toUpperCase()
    );
    const todayIso = new Date().toISOString().slice(0, 10);
    const machineLabel = matchedMachine?.designation || matchedMachine?.nom || note.machineCode || 'Atelier Général';
    const anomalieText = `[Note Atelier ${note.id}] ${note.title}${note.description ? ` — ${note.description}` : ''}`;
    const createdDi = handleAddDemandeIntervention({
      code_machine: note.machineCode || '',
      id_machine_registered: note.machineCode || '',
      machine: machineLabel,
      zone: note.zoneId || matchedMachine?.id_zone_default || '',
      anomalie: anomalieText,
      travail_a_faire: note.description ? `${note.title} — ${note.description}` : note.title,
      priorite: note.priority === 'URGENT' ? 'Critique' : note.priority === 'MOYEN' ? 'Haute' : 'Moyenne',
      type_panne: 'Observation Atelier',
      demandeur: note.createdBy || currentUser?.name || currentUser?.nom || 'Atelier',
      demande_date: todayIso,
      date_demande: todayIso,
    });
    if (!createdDi) {
      showToast?.('Impossible de créer la Demande d’Intervention (vérifiez vos permissions ou la machine).', 'error');
      return;
    }
    const rawRef = String(createdDi.num_bt || createdDi.id || 'DI').trim();
    const refId =
      rawRef.length > 18 && rawRef.includes('-')
        ? `DI-${rawRef.replace(/^DI-/i, '').slice(0, 8).toUpperCase()}`
        : rawRef;
    handleMarkAtelierNoteConverted(note.id, 'DI', refId);
    showToast?.(`Note convertie en Demande d’Intervention (${refId}).`, 'success');
  };

  const handleConvertToPM = (note: IAtelierNote) => {
    if (isReadOnly) return;
    handleMarkAtelierNoteConverted(note.id, 'PM', `PM-${note.machineCode || 'ATELIER'}`);
    showToast?.('Note marquée pour planification préventive. Ouverture du Planning Préventif.', 'info');
    if (onNavigateTab) {
      onNavigateTab('preventive');
    }
  };

  return (
    <AnimatedPage className="space-y-4">
      {/* Executive Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <PageHeaderIcon icon={ClipboardList} colorClass="text-blue-700" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-slate-100 tracking-tight truncate">
                Tableau d’Actions & Notes Atelier
              </h1>
              <span className="px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30">
                Terrain → DI / PM
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Consignez rapidement vos anomalies mineures, consignes d’équipe et actions de suivi, puis convertissez-les en 1 clic en Demande d’Intervention (DI) ou tâche Préventive.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
            >
              {showCreateForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{showCreateForm ? 'Fermer la saisie' : 'Nouvelle note atelier'}</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary */}
      <GmaoKpiGrid columns={4}>
        <GmaoKpiCard
          title="Actions Ouvertes"
          value={kpis.openCount}
          unit="notes"
          icon={ClipboardList}
          color="blue"
          isActive={statusFilter === 'OUVERTE'}
          onClick={() => setStatusFilter(statusFilter === 'OUVERTE' ? 'ACTIVE' : 'OUVERTE')}
          badgeText="En attente"
          footerLabel="Total actives :"
          footerValue={`${kpis.openCount + kpis.inProgressCount} suivi(s)`}
        />
        <GmaoKpiCard
          title="Priorité Urgente"
          value={kpis.urgentOpenCount}
          unit="critiques"
          icon={AlertTriangle}
          color={kpis.urgentOpenCount > 0 ? 'rose' : 'emerald'}
          isActive={priorityFilter === 'URGENT'}
          onClick={() => setPriorityFilter(priorityFilter === 'URGENT' ? 'ALL' : 'URGENT')}
          badgeText={kpis.urgentOpenCount > 0 ? 'Action immédiate' : 'RAS'}
          footerLabel="Visibilité :"
          footerValue="Sync. Rapport Poste"
        />
        <GmaoKpiCard
          title="En Cours de Traitement"
          value={kpis.inProgressCount}
          unit="actions"
          icon={Clock}
          color="amber"
          isActive={statusFilter === 'EN_COURS'}
          onClick={() => setStatusFilter(statusFilter === 'EN_COURS' ? 'ACTIVE' : 'EN_COURS')}
          badgeText="Pris en charge"
          footerLabel="Équipe :"
          footerValue={`${activeTechnicians.length} tech. actifs`}
        />
        <GmaoKpiCard
          title="Converties en DI / PM"
          value={kpis.convertedCount}
          unit="traçables"
          icon={CheckCircle2}
          color="emerald"
          isActive={statusFilter === 'CONVERTIE'}
          onClick={() => setStatusFilter(statusFilter === 'CONVERTIE' ? 'ACTIVE' : 'CONVERTIE')}
          badgeText="Audit Traçable"
          footerLabel="Historique :"
          footerValue={`${atelierNotes.length} note(s) totales`}
        />
      </GmaoKpiGrid>

      {/* Quick Create Form */}
      {showCreateForm && !isReadOnly && (
        <form
          onSubmit={handleCreateSubmit}
          className="bg-white dark:bg-slate-900 border border-blue-200/80 dark:border-blue-500/30 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">
              Nouvelle Action / Note Atelier
            </h2>
            <div className="flex items-center gap-1.5">
              {(['URGENT', 'MOYEN', 'FAIBLE'] as AtelierNotePriority[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPriority(p)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    priority === p
                      ? PRIORITY_META[p].badgeClass + ' ring-1 ring-current'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {PRIORITY_META[p].label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Intitulé de l’observation / action *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex : Fuite légère vérin hydraulique — prévoir joint au prochain arrêt"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Machine concernée (optionnel)
              </label>
              <select
                value={machineCode}
                onChange={(e) => setMachineCode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">— Atelier général —</option>
                {activeMachines.map((m) => {
                  const code = String(m.id_machine_registered || m.code || m.id);
                  return (
                    <option key={code} value={code}>
                      {code} — {m.nom || code}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Assigné à (optionnel)
              </label>
              <select
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">— Non assigné —</option>
                {activeTechnicians.map((t) => {
                  const name = String(t.nom || t.name || t.id_technician || '');
                  return (
                    <option key={String(t.id || name)} value={name}>
                      {name}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Détails techniques / consignes
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Précisez les symptômes, outillage requis ou fenêtre d’intervention souhaitée..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Zone / Atelier
              </label>
              <select
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">— Automatique via machine —</option>
                {zones.map((z) => {
                  const zid = String(z.id_zone || z.code_zone || z.id || '');
                  return (
                    <option key={zid} value={zid}>
                      {z.libelle || zid}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Échéance cible
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
            >
              Enregistrer la note
            </button>
          </div>
        </form>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-3.5 shadow-2xs flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[210px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher une note, machine, intervenant..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
          />
        </div>

        <select
          aria-label="Filtrer par priorité"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | AtelierNotePriority)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          <option value="ALL">Toutes priorités</option>
          <option value="URGENT">Urgent</option>
          <option value="MOYEN">Moyen</option>
          <option value="FAIBLE">Faible</option>
        </select>

        <select
          aria-label="Filtrer par statut"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ACTIVE' | 'ALL' | AtelierNoteStatus)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          <option value="ACTIVE">Actives (hors archivées)</option>
          <option value="OUVERTE">Ouvertes</option>
          <option value="EN_COURS">En cours</option>
          <option value="CONVERTIE">Converties DI/PM</option>
          <option value="ARCHIVEE">Archivées</option>
          <option value="ALL">Tous statuts</option>
        </select>

        <select
          aria-label="Filtrer par machine"
          value={machineFilter}
          onChange={(e) => setMachineFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 max-w-[200px]"
        >
          <option value="ALL">Toutes machines</option>
          {activeMachines.map((m) => {
            const code = String(m.id_machine_registered || m.code || m.id);
            return (
              <option key={code} value={code}>
                {code}
              </option>
            );
          })}
        </select>
      </div>

      {/* Action Cards Grid */}
      {filteredNotes.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
            <ClipboardList className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-black text-slate-800 dark:text-slate-100">
            Aucune action ou note atelier dans cette vue
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Utilisez ce tableau pour capter les anomalies terrain avant qu’elles ne deviennent des pannes majeures, ou ajustez vos filtres.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredNotes.map((note) => {
            const pMeta = PRIORITY_META[note.priority] || PRIORITY_META.MOYEN;
            const sMeta = STATUS_META[note.status] || STATUS_META.OUVERTE;
            const isConverted = note.status === 'CONVERTIE';

            return (
              <article
                key={note.id}
                className={`bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 border-l-4 ${pMeta.railClass} rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3 transition hover:shadow-sm`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase border ${pMeta.badgeClass}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${pMeta.dotClass}`} />
                        {pMeta.label}
                      </span>
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${sMeta.badgeClass}`}>
                        {sMeta.label}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0">
                      {note.createdAt.slice(0, 10)}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 leading-snug">
                      {note.title}
                    </h3>
                    {note.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed whitespace-pre-line">
                        {note.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {note.machineCode && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono font-bold text-slate-700 dark:text-slate-200">
                        <Factory className="w-3 h-3 text-blue-500" />
                        {note.machineCode}
                      </span>
                    )}
                    {note.zoneId && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        <MapPin className="w-3 h-3 text-purple-500" />
                        {note.zoneId}
                      </span>
                    )}
                    {note.assignee && (
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3 h-3" />
                        {note.assignee}
                      </span>
                    )}
                    {note.dueDate && (
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Clock className="w-3 h-3" />
                        Éch. {note.dueDate}
                      </span>
                    )}
                  </div>

                  {note.convertedTo && (
                    <div className="p-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/30 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
                      <span className="font-bold">
                        Convertie en {note.convertedTo.type} ({note.convertedTo.refId})
                      </span>
                      {onNavigateTab && (
                        <button
                          type="button"
                          onClick={() => onNavigateTab(note.convertedTo?.type === 'DI' ? 'corrective' : 'preventive')}
                          className="inline-flex items-center gap-1 font-black underline cursor-pointer"
                        >
                          Ouvrir <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Actions Footer */}
                {!isReadOnly && (
                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isConverted && canCreateCorrective && (
                        <button
                          type="button"
                          onClick={() => handleConvertToDI(note)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 text-[11px] font-bold transition cursor-pointer"
                          title="Convertir en Demande d’Intervention Corrective"
                        >
                          <Wrench className="w-3 h-3" />
                          <span>Créer DI</span>
                        </button>
                      )}
                      {!isConverted && (
                        <button
                          type="button"
                          onClick={() => handleConvertToPM(note)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 text-[11px] font-bold transition cursor-pointer"
                          title="Basculer vers le Planning Préventif"
                        >
                          <Calendar className="w-3 h-3" />
                          <span>Planifier PM</span>
                        </button>
                      )}
                      {note.status === 'OUVERTE' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateAtelierNote(note.id, { status: 'EN_COURS' })}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition cursor-pointer"
                          title="Passer en cours"
                        >
                          <Play className="w-3 h-3" />
                          <span>Démarrer</span>
                        </button>
                      )}
                      {note.status !== 'ARCHIVEE' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateAtelierNote(note.id, { status: 'ARCHIVEE' })}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold transition cursor-pointer"
                          title="Archiver cette note"
                        >
                          <Archive className="w-3 h-3" />
                          <span>Archiver</span>
                        </button>
                      )}
                    </div>

                    {confirmDeleteId === note.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            handleDeleteAtelierNote(note.id);
                            setConfirmDeleteId(null);
                            showToast?.('Note supprimée.', 'info');
                          }}
                          className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                        >
                          Confirmer
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold cursor-pointer"
                        >
                          Non
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Supprimer la note ${note.title}`}
                        onClick={() => setConfirmDeleteId(note.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition cursor-pointer"
                        title="Supprimer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </AnimatedPage>
  );
}
