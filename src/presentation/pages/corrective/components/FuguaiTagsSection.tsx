import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Plus,
  Tag,
  Wrench,
  X,
} from 'lucide-react';
import {
  FUGUAI_CATEGORY_OPTIONS,
  getCategoryLabel,
} from '../../../../application/services/workshop/ShopFloorTpmAndMetrologyAdapter';
import type {
  AnomalyCategory,
  FuguaiTagColor,
  FuguaiTagRecord,
} from '../../../../domain/tpm/TpmFuguaiTagEngine';
import type { IMachine } from '../../../../types/domain';
import type { CorrectiveInterventionItem } from '../../../../types/store';

export interface FuguaiTagsSectionProps {
  readonly tags: readonly FuguaiTagRecord[];
  readonly activeMachines: readonly IMachine[];
  readonly machineLookup: ReadonlyMap<string, string>;
  readonly openBts: readonly CorrectiveInterventionItem[];
  readonly currentUserName: string;
  readonly canCreate: boolean;
  readonly canManage: boolean;
  readonly canCreateCorrectiveDi: boolean;
  readonly onCreateTag: (input: {
    machineId: string;
    color: FuguaiTagColor;
    category: AnomalyCategory;
    description: string;
    reportedById: string;
  }) => { readonly ok: boolean; readonly error?: string };
  readonly onEscalateTag: (input: {
    tagId: string;
    linkedWorkOrderId: string;
    createNewDi: boolean;
    machineId: string;
    category: AnomalyCategory;
    description: string;
  }) => { readonly ok: boolean; readonly error?: string };
  readonly onResolveTag: (
    tagId: string,
    rootCountermeasure: string
  ) => { readonly ok: boolean; readonly error?: string };
  readonly onNavigateToBt?: (btKey: string) => void;
}

type StatusFilter = 'ALL' | 'OPEN' | 'ESCALATED_TO_BT' | 'RESOLVED';
type ColorFilter = 'ALL' | FuguaiTagColor;

function getMachineCode(machine: IMachine): string {
  return String(
    machine.id_machine_registered || machine.code_machine || machine.code || machine.id || ''
  ).trim();
}

function getMachineLabel(machine: IMachine): string {
  const code = getMachineCode(machine);
  const name = String(machine.nom || machine.designation || machine.name || '').trim();
  return name ? `${code} · ${name}` : code;
}

function formatEpochShort(epochMs: number): string {
  if (!Number.isFinite(epochMs)) return '—';
  return new Date(epochMs).toISOString().slice(0, 16).replace('T', ' ');
}

function getStatusText(status: FuguaiTagRecord['status']): string {
  if (status === 'OPEN') return 'Ouverte (À traiter)';
  if (status === 'ESCALATED_TO_BT') return 'Escaladée BT Rouge';
  return 'Clôturée (Résolue)';
}

function getStatusClass(status: FuguaiTagRecord['status']): string {
  if (status === 'OPEN') {
    return 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
  }
  if (status === 'ESCALATED_TO_BT') {
    return 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800';
  }
  return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
}

export function FuguaiTagsSection({
  tags,
  activeMachines,
  machineLookup,
  openBts,
  currentUserName,
  canCreate,
  canManage,
  canCreateCorrectiveDi,
  onCreateTag,
  onEscalateTag,
  onResolveTag,
  onNavigateToBt,
}: Readonly<FuguaiTagsSectionProps>) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [colorFilter, setColorFilter] = useState<ColorFilter>('ALL');
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);

  const [machineId, setMachineId] = useState<string>('');
  const [color, setColor] = useState<FuguaiTagColor>('WHITE_OPERATOR_AUTONOMOUS');
  const [category, setCategory] = useState<AnomalyCategory>('FLUID_LEAK');
  const [description, setDescription] = useState<string>('');
  const [createError, setCreateError] = useState<string | null>(null);

  const [escalateTagId, setEscalateTagId] = useState<string | null>(null);
  const [escalateBtChoice, setEscalateBtChoice] = useState<string>('NEW_DI');
  const [escalateCustomBt, setEscalateCustomBt] = useState<string>('');
  const [escalateError, setEscalateError] = useState<string | null>(null);

  const [resolveTagId, setResolveTagId] = useState<string | null>(null);
  const [countermeasure, setCountermeasure] = useState<string>('');
  const [resolveError, setResolveError] = useState<string | null>(null);

  const filteredTags = useMemo(() => {
    return tags.filter((tag) => {
      if (statusFilter !== 'ALL' && tag.status !== statusFilter) return false;
      if (colorFilter !== 'ALL' && tag.color !== colorFilter) return false;
      return true;
    });
  }, [tags, statusFilter, colorFilter]);

  const handleSubmitCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCreateError(null);
    const chosenMachine = machineId || (activeMachines[0] ? getMachineCode(activeMachines[0]) : '');
    const res = onCreateTag({
      machineId: chosenMachine,
      color,
      category,
      description,
      reportedById: currentUserName,
    });
    if (!res.ok) {
      setCreateError(res.error || 'Création impossible.');
      return;
    }
    setDescription('');
    setShowCreateForm(false);
  };

  const handleSubmitEscalate = (tag: FuguaiTagRecord) => {
    setEscalateError(null);
    const createNewDi = escalateBtChoice === 'NEW_DI' && canCreateCorrectiveDi;
    const btCode =
      escalateBtChoice === 'NEW_DI'
        ? escalateCustomBt.trim() || `BT-${tag.tagId}`
        : escalateBtChoice;

    const res = onEscalateTag({
      tagId: tag.tagId,
      linkedWorkOrderId: btCode,
      createNewDi,
      machineId: tag.machineId,
      category: tag.category,
      description: tag.description,
    });
    if (!res.ok) {
      setEscalateError(res.error || 'Escalade impossible.');
      return;
    }
    setEscalateTagId(null);
    setEscalateCustomBt('');
  };

  const handleSubmitResolve = (tagId: string) => {
    setResolveError(null);
    const res = onResolveTag(tagId, countermeasure);
    if (!res.ok) {
      setResolveError(res.error || 'Clôture refusée.');
      return;
    }
    setResolveTagId(null);
    setCountermeasure('');
  };

  return (
    <section
      aria-labelledby="tpm-fuguai-heading"
      className="bg-white dark:bg-[#111216] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800/80">
        <div className="flex items-center gap-3 min-w-0">
          <div className="nexus-icon-box w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
            <Tag className="w-5 h-5 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="min-w-0">
            <h3
              id="tpm-fuguai-heading"
              className="text-sm font-black text-slate-900 dark:text-white tracking-tight"
            >
              Tableau TPM Fuguai (Étiquettes Blanches & Rouges)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Détection autonome opérateur · Escalade vers BT spécialisé · Clôture avec
              contre-mesure racine
            </p>
          </div>
        </div>

        {canCreate && (
          <button
            type="button"
            data-testid="fuguai-new-btn"
            onClick={() => {
              setCreateError(null);
              setShowCreateForm((prev) => !prev);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent-main hover:opacity-95 text-white text-xs font-bold transition cursor-pointer shrink-0 whitespace-nowrap"
          >
            {showCreateForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showCreateForm ? 'Fermer' : 'Nouvelle Étiquette Fuguai'}</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filtrer par statut Fuguai"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800"
        >
          {(
            [
              { id: 'ALL', label: `Toutes (${tags.length})` },
              { id: 'OPEN', label: 'Ouvertes' },
              { id: 'ESCALATED_TO_BT', label: 'Escaladées BT' },
              { id: 'RESOLVED', label: 'Résolues' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setStatusFilter(item.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                statusFilter === item.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div
          role="group"
          aria-label="Filtrer par couleur Fuguai"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800"
        >
          {(
            [
              { id: 'ALL', label: 'Toutes couleurs' },
              { id: 'WHITE_OPERATOR_AUTONOMOUS', label: 'Blanches' },
              { id: 'RED_MAINTENANCE_SPECIALIST', label: 'Rouges' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setColorFilter(item.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                colorFilter === item.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Create Form */}
      {showCreateForm && canCreate && (
        <form
          onSubmit={handleSubmitCreate}
          data-testid="fuguai-create-form"
          className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3"
        >
          {activeMachines.length === 0 ? (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              Aucune machine active enregistrée dans le parc. Enregistrez une machine active avant
              de créer une étiquette Fuguai.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="fuguai-machine-select"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
                >
                  Machine Active
                </label>
                <select
                  id="fuguai-machine-select"
                  value={machineId || getMachineCode(activeMachines[0])}
                  onChange={(e) => setMachineId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                >
                  {activeMachines.map((m) => {
                    const code = getMachineCode(m);
                    return (
                      <option key={code} value={code}>
                        {getMachineLabel(m)}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label
                  htmlFor="fuguai-color-select"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
                >
                  Type d’Étiquette TPM
                </label>
                <select
                  id="fuguai-color-select"
                  value={color}
                  onChange={(e) => setColor(e.target.value as FuguaiTagColor)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                >
                  <option value="WHITE_OPERATOR_AUTONOMOUS">
                    Blanche · Autonome Opérateur (Nettoyage / Serrage)
                  </option>
                  <option value="RED_MAINTENANCE_SPECIALIST">
                    Rouge · Spécialiste Maintenance (Élec / Hydr / Méca)
                  </option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="fuguai-category-select"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
                >
                  Catégorie d’Anomalie
                </label>
                <select
                  id="fuguai-category-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as AnomalyCategory)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                >
                  {FUGUAI_CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="fuguai-description-input"
              className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1"
            >
              Description de l’Anomalie Observée
            </label>
            <input
              id="fuguai-description-input"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex : Suintement huile sur raccord hydraulique vérin presse..."
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-900 dark:text-slate-100"
            />
          </div>

          {createError && (
            <div
              role="alert"
              className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2"
            >
              {createError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={activeMachines.length === 0}
              className="px-4 py-1.5 rounded-lg bg-accent-main text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              Poser l’Étiquette Fuguai
            </button>
          </div>
        </form>
      )}

      {/* Tag List */}
      {filteredTags.length === 0 ? (
        <div
          data-testid="fuguai-empty-state"
          className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-1.5"
        >
          <ClipboardCheck className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600" />
          <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Aucune étiquette Fuguai enregistrée pour ces critères.
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Les anomalies mineures (Blanches) ou spécialisées (Rouges) posées sur le parc actif
            apparaîtront ici avec leur traçabilité TPM complète.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTags.map((tag) => {
            const machineName = machineLookup.get(String(tag.machineId).toUpperCase());
            const isRed = tag.color === 'RED_MAINTENANCE_SPECIALIST';
            const canResolveThisTag =
              tag.status !== 'RESOLVED' &&
              (canManage || (canCreate && tag.color === 'WHITE_OPERATOR_AUTONOMOUS'));
            const canEscalateThisTag = tag.status === 'OPEN' && (canCreate || canManage);

            return (
              <article
                key={tag.tagId}
                data-testid={`fuguai-card-${tag.tagId}`}
                className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                        {tag.tagId}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span
                        className={`font-bold ${
                          isRed
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {isRed ? 'Étiquette Rouge (Spécialiste)' : 'Étiquette Blanche (Autonome)'}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                        {tag.machineId}
                        {machineName ? ` (${machineName})` : ''}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {tag.description}
                    </p>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                      <span>{getCategoryLabel(tag.category)}</span>
                      <span aria-hidden="true">·</span>
                      <span>Signalé par {tag.reportedById}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatEpochShort(tag.openedAtEpochMs)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${getStatusClass(tag.status)}`}
                    >
                      {tag.status === 'RESOLVED' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{getStatusText(tag.status)}</span>
                    </span>
                  </div>
                </div>

                {tag.status === 'ESCALATED_TO_BT' && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900 text-xs">
                    <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200 font-semibold">
                      <Wrench className="w-3.5 h-3.5 shrink-0" />
                      <span>BT / DI rattaché :</span>
                      <span className="font-mono font-black">{tag.linkedWorkOrderId}</span>
                    </div>
                    {onNavigateToBt && (
                      <button
                        type="button"
                        onClick={() => onNavigateToBt(String(tag.linkedWorkOrderId))}
                        className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300 font-bold hover:underline cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Ouvrir BT</span>
                      </button>
                    )}
                  </div>
                )}

                {tag.status === 'RESOLVED' && (
                  <div className="px-3 py-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900 text-xs space-y-0.5">
                    <div className="font-bold text-emerald-800 dark:text-emerald-300">
                      Contre-mesure racine ({tag.resolvedById}) :
                    </div>
                    <div className="text-slate-800 dark:text-slate-200">
                      {tag.rootCountermeasure}
                    </div>
                  </div>
                )}

                {(canEscalateThisTag || canResolveThisTag) && (
                  <div className="flex items-center justify-end gap-2 pt-1">
                    {canEscalateThisTag && (
                      <button
                        type="button"
                        onClick={() => {
                          setEscalateError(null);
                          setResolveTagId(null);
                          setEscalateTagId((prev) => (prev === tag.tagId ? null : tag.tagId));
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-xs font-bold transition cursor-pointer"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        <span>Escalader vers BT Rouge</span>
                      </button>
                    )}

                    {canResolveThisTag && (
                      <button
                        type="button"
                        onClick={() => {
                          setResolveError(null);
                          setEscalateTagId(null);
                          setResolveTagId((prev) => (prev === tag.tagId ? null : tag.tagId));
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 text-xs font-bold transition cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Clôturer Fuguai</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Inline Escalate Drawer */}
                {escalateTagId === tag.tagId && (
                  <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor={`escalate-bt-${tag.tagId}`}
                          className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                        >
                          Rattacher ou créer un BT correctif
                        </label>
                        <select
                          id={`escalate-bt-${tag.tagId}`}
                          value={escalateBtChoice}
                          onChange={(e) => setEscalateBtChoice(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100"
                        >
                          <option value="NEW_DI">
                            {canCreateCorrectiveDi
                              ? 'Créer une Demande Corrective (DI) automatiquement'
                              : 'Saisir un code BT manuellement'}
                          </option>
                          {openBts.map((bt) => {
                            const key = String(bt.num_bt || bt.id);
                            return (
                              <option key={key} value={key}>
                                {key} · {String(bt.code_machine || '')}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      {escalateBtChoice === 'NEW_DI' && !canCreateCorrectiveDi && (
                        <div>
                          <label
                            htmlFor={`escalate-custom-${tag.tagId}`}
                            className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                          >
                            Référence BT / DI
                          </label>
                          <input
                            id={`escalate-custom-${tag.tagId}`}
                            type="text"
                            value={escalateCustomBt}
                            onChange={(e) => setEscalateCustomBt(e.target.value)}
                            placeholder={`BT-${tag.tagId}`}
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      )}
                    </div>

                    {escalateError && (
                      <div role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                        {escalateError}
                      </div>
                    )}

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEscalateTagId(null)}
                        className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Annuler
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSubmitEscalate(tag)}
                        className="px-3.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Confirmer Escalade BT Rouge
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline Resolve Drawer */}
                {resolveTagId === tag.tagId && (
                  <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 space-y-2">
                    <label
                      htmlFor={`resolve-measure-${tag.tagId}`}
                      className="block text-[11px] font-bold text-slate-700 dark:text-slate-200"
                    >
                      Contre-mesure racine obligatoire (minimum 5 caractères)
                    </label>
                    <input
                      id={`resolve-measure-${tag.tagId}`}
                      type="text"
                      value={countermeasure}
                      onChange={(e) => setCountermeasure(e.target.value)}
                      placeholder="Ex : Remplacement raccord JIC + resserrage au couple 40 Nm..."
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                    />
                    {resolveError && (
                      <div role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                        {resolveError}
                      </div>
                    )}
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setResolveTagId(null)}
                        className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Annuler
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSubmitResolve(tag.tagId)}
                        className="px-3.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Valider Clôture TPM
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
