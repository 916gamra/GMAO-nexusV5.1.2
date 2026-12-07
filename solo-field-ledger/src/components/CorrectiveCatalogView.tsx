import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FilePlus2,
  Plus,
  Search,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import { CorrectivePlaybookItem, CriticalityClass } from '../domain/types';
import { CorrectiveCatalogState } from '../domain/correctiveCatalogLogic';
import { IsoFailureModeDef } from '../domain/isoCatalog';
import { TranslationDictionary } from '../i18n/translations';
import { OneUISelect, SelectOption } from './OneUISelect';

type CorrectiveSubTab = 'modes' | 'causes' | 'actions';

interface CorrectiveCatalogViewProps {
  catalog: CorrectiveCatalogState;
  t: (key: keyof TranslationDictionary) => string;
  onAddFailureMode: (input: {
    code: string;
    label: string;
    category: IsoFailureModeDef['category'];
    defaultCriticality: CriticalityClass;
  }) => { ok: boolean; error?: string };
  onAddFailureCause: (input: {
    code: string;
    label: string;
    linkedModes: string[];
  }) => { ok: boolean; error?: string };
  onAddMaintenanceAction: (input: {
    code: string;
    label: string;
  }) => { ok: boolean; error?: string };
  onLaunchPlaybookInWizard?: (playbook: CorrectivePlaybookItem) => void;
}

export const CorrectiveCatalogView: React.FC<CorrectiveCatalogViewProps> = ({
  catalog,
  t,
  onAddFailureMode,
  onAddFailureCause,
  onAddMaintenanceAction,
  onLaunchPlaybookInWizard,
}) => {
  const [subTab, setSubTab] = useState<CorrectiveSubTab>('modes');
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreatorOpen, setIsCreatorOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add Mode fields
  const [modeCode, setModeCode] = useState('');
  const [modeLabel, setModeLabel] = useState('');
  const [modeCategory, setModeCategory] =
    useState<IsoFailureModeDef['category']>('ELECTRIQUE');
  const [modeCrit, setModeCrit] = useState<CriticalityClass>('A');

  // Add Cause fields
  const [causeCode, setCauseCode] = useState('');
  const [causeLabel, setCauseLabel] = useState('');
  const [causeModesCsv, setCauseModesCsv] = useState('');

  // Add Action fields
  const [actionCode, setActionCode] = useState('');
  const [actionLabel, setActionLabel] = useState('');

  const categoryOptions = useMemo<SelectOption<IsoFailureModeDef['category']>[]>(
    () => [
      { value: 'ELECTRIQUE', label: 'Électrique & Automatisme' },
      { value: 'MECANIQUE', label: 'Mécanique & Cinématique' },
      { value: 'HYDRAULIQUE', label: 'Hydraulique & Fluides' },
      { value: 'SECURITE', label: 'Sécurité & LOTO' },
    ],
    []
  );

  const critOptions = useMemo<SelectOption<CriticalityClass>[]>(
    () => [
      { value: 'A', badge: 'A', label: 'Classe A · Critique' },
      { value: 'B', badge: 'B', label: 'Classe B · Essentiel' },
      { value: 'C', badge: 'C', label: 'Classe C · Secondaire' },
    ],
    []
  );

  const q = searchQuery.toLowerCase().trim();

  const filteredModes = useMemo(
    () =>
      !q
        ? catalog.failureModes
        : catalog.failureModes.filter(
            (m) =>
              m.code.toLowerCase().includes(q) ||
              m.label.toLowerCase().includes(q) ||
              m.category.toLowerCase().includes(q)
          ),
    [catalog.failureModes, q]
  );

  const filteredCauses = useMemo(
    () =>
      !q
        ? catalog.failureCauses
        : catalog.failureCauses.filter(
            (c) =>
              c.code.toLowerCase().includes(q) ||
              c.label.toLowerCase().includes(q) ||
              c.suggestedActionCodes.some((ac) => ac.toLowerCase().includes(q))
          ),
    [catalog.failureCauses, q]
  );

  const filteredActions = useMemo(
    () =>
      !q
        ? catalog.maintenanceActions
        : catalog.maintenanceActions.filter(
            (a) =>
              a.code.toLowerCase().includes(q) || a.label.toLowerCase().includes(q)
          ),
    [catalog.maintenanceActions, q]
  );

  const filteredPlaybooks = useMemo(
    () =>
      !q
        ? catalog.playbooks
        : catalog.playbooks.filter(
            (pb) =>
              pb.code.toLowerCase().includes(q) ||
              pb.title.toLowerCase().includes(q) ||
              pb.failureModeCode.toLowerCase().includes(q)
          ),
    [catalog.playbooks, q]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (subTab === 'modes') {
      const res = onAddFailureMode({
        code: modeCode,
        label: modeLabel,
        category: modeCategory,
        defaultCriticality: modeCrit,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Erreur');
        return;
      }
      setModeCode('');
      setModeLabel('');
      setIsCreatorOpen(false);
    } else if (subTab === 'causes') {
      const linkedModes = causeModesCsv
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const res = onAddFailureCause({
        code: causeCode,
        label: causeLabel,
        linkedModes,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Erreur');
        return;
      }
      setCauseCode('');
      setCauseLabel('');
      setCauseModesCsv('');
      setIsCreatorOpen(false);
    } else {
      const res = onAddMaintenanceAction({
        code: actionCode,
        label: actionLabel,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Erreur');
        return;
      }
      setActionCode('');
      setActionLabel('');
      setIsCreatorOpen(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Sticky 3-Tab Segmented Bar + Search */}
      <div className="sticky top-[62px] z-20 rounded-[24px] p-2 bg-white/88 backdrop-blur-2xl backdrop-saturate-180 border border-white/95 ring-1 ring-slate-900/[0.08] shadow-[0_12px_26px_-10px_rgba(15,23,42,0.14)] space-y-2">
        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-full bg-[#F2F4F7]">
          {(
            [
              {
                id: 'modes',
                label: `Modes (${catalog.failureModes.length})`,
                Icon: ShieldAlert,
              },
              {
                id: 'causes',
                label: `Causes (${catalog.failureCauses.length})`,
                Icon: Wrench,
              },
              {
                id: 'actions',
                label: `Réflexes (${catalog.playbooks.length})`,
                Icon: BookOpen,
              },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSubTab(id);
                  setIsCreatorOpen(false);
                  setErrorMsg(null);
                }}
                className={`min-h-[38px] px-2 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center gap-1 transition-all cursor-pointer truncate ${
                  active ? 'bg-[#BE123C] text-white shadow-xs' : 'text-slate-600'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('commonSearch')}
              className="w-full min-h-[40px] rounded-full border border-slate-200 bg-white pl-9 pr-8 text-xs text-slate-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setIsCreatorOpen((prev) => !prev);
              setErrorMsg(null);
            }}
            className="min-h-[40px] px-3.5 rounded-full bg-[#BE123C] text-white text-xs font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ajouter</span>
          </button>
        </div>
      </div>

      {/* Inline Add Drawer */}
      {isCreatorOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border-2 border-rose-200 rounded-[24px] p-3.5 shadow-xs space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold text-[#BE123C]">
              {subTab === 'modes'
                ? 'Nouveau Mode de Défaillance ISO 14224'
                : subTab === 'causes'
                ? 'Nouvelle Cause Racine ISO 14224'
                : 'Nouvelle Action de Maintenance ISO 14224'}
            </h3>
            <button
              type="button"
              onClick={() => setIsCreatorOpen(false)}
              className="text-xs font-bold text-slate-500 cursor-pointer"
            >
              {t('commonClose')}
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-[#BE123C] flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {subTab === 'modes' && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={modeCode}
                  onChange={(e) => setModeCode(e.target.value.toUpperCase())}
                  placeholder="Code (BRK)"
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 font-mono text-xs font-extrabold text-slate-900 uppercase"
                />
                <input
                  type="text"
                  required
                  value={modeLabel}
                  onChange={(e) => setModeLabel(e.target.value)}
                  placeholder="Libellé du mode *"
                  className="col-span-2 min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <OneUISelect<IsoFailureModeDef['category']>
                  id="corr-mode-cat"
                  ariaLabel="Catégorie mode"
                  sheetTitle="Catégorie Technique"
                  value={modeCategory}
                  options={categoryOptions}
                  onChange={setModeCategory}
                  size="sm"
                />
                <OneUISelect<CriticalityClass>
                  id="corr-mode-crit"
                  ariaLabel="Criticité par défaut"
                  sheetTitle="Criticité par défaut"
                  value={modeCrit}
                  options={critOptions}
                  onChange={setModeCrit}
                  size="sm"
                />
              </div>
            </>
          )}

          {subTab === 'causes' && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={causeCode}
                  onChange={(e) => setCauseCode(e.target.value.toUpperCase())}
                  placeholder="Code (OVL)"
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 font-mono text-xs font-extrabold text-slate-900 uppercase"
                />
                <input
                  type="text"
                  required
                  value={causeLabel}
                  onChange={(e) => setCauseLabel(e.target.value)}
                  placeholder="Libellé cause racine *"
                  className="col-span-2 min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
                />
              </div>
              <input
                type="text"
                value={causeModesCsv}
                onChange={(e) => setCauseModesCsv(e.target.value.toUpperCase())}
                placeholder="Codes modes liés (ex: SHC, OHE, VIB)"
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900"
              />
            </>
          )}

          {subTab === 'actions' && (
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={actionCode}
                onChange={(e) => setActionCode(e.target.value.toUpperCase())}
                placeholder="Code (CLN)"
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 font-mono text-xs font-extrabold text-slate-900 uppercase"
              />
              <input
                type="text"
                required
                value={actionLabel}
                onChange={(e) => setActionLabel(e.target.value)}
                placeholder="Libellé action corrective *"
                className="col-span-2 min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
              />
            </div>
          )}

          <button
            type="submit"
            className="w-full min-h-[44px] rounded-full bg-[#BE123C] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Ajouter au Catalogue ISO 14224</span>
          </button>
        </form>
      )}

      {/* TAB 1: FAILURE MODES */}
      {subTab === 'modes' && (
        <div className="space-y-2">
          {filteredModes.map((mode) => (
            <div
              key={mode.code}
              className="bg-white/95 border border-slate-900/[0.06] rounded-[20px] p-3 shadow-xs flex items-center justify-between gap-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded bg-rose-100 text-[#BE123C]">
                    {mode.code}
                  </span>
                  <span className="text-[10.5px] font-bold text-slate-500">
                    {mode.category}
                  </span>
                </div>
                <p className="text-xs font-extrabold text-slate-900 mt-1 leading-snug">
                  {mode.label}
                </p>
              </div>
              <span
                className={`font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 ${
                  mode.defaultCriticality === 'A'
                    ? 'bg-rose-50 text-[#BE123C] border border-rose-200'
                    : mode.defaultCriticality === 'B'
                    ? 'bg-amber-50 text-[#B45309] border border-amber-200'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                Cl.{mode.defaultCriticality}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: ROOT CAUSES */}
      {subTab === 'causes' && (
        <div className="space-y-2">
          {filteredCauses.map((cause) => (
            <div
              key={cause.code}
              className="bg-white/95 border border-slate-900/[0.06] rounded-[20px] p-3 shadow-xs space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded bg-amber-100 text-[#B45309]">
                  {cause.code}
                </span>
                {cause.suggestedActionCodes.length > 0 && (
                  <div className="flex flex-wrap gap-1 justify-end">
                    {cause.suggestedActionCodes.map((ac) => (
                      <span
                        key={ac}
                        className="font-mono text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600"
                      >
                        {ac}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-xs font-extrabold text-slate-900 leading-snug">
                {cause.label}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: PLAYBOOKS & STANDARD ACTIONS */}
      {subTab === 'actions' && (
        <div className="space-y-3">
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 px-1">
              Fiches Réflexes Dépannage ({filteredPlaybooks.length})
            </h3>
            {filteredPlaybooks.map((pb) => (
              <div
                key={pb.id}
                className="bg-white/95 border border-slate-900/[0.06] rounded-[22px] p-3.5 shadow-xs space-y-2"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10.5px] font-extrabold px-2 py-0.5 rounded bg-[#0F172A] text-white">
                    {pb.code}
                  </span>
                  <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-[#BE123C]">
                    {pb.failureModeCode}
                  </span>
                  <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-[#B45309]">
                    {pb.failureCauseCode}
                  </span>
                  <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-[#047857]">
                    {pb.maintenanceActionCode}
                  </span>
                </div>

                <h4 className="text-xs font-extrabold text-slate-900 leading-snug">
                  {pb.title}
                </h4>

                <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-2.5 py-1.5 text-[11px] font-semibold text-[#B45309]">
                  🔒 {pb.safetyLotoNote}
                </div>

                <ul className="space-y-1 text-[11px] text-slate-600">
                  {pb.standardSteps.map((step, i) => (
                    <li key={i} className="leading-snug">
                      {i + 1}. {step}
                    </li>
                  ))}
                </ul>

                {onLaunchPlaybookInWizard && (
                  <button
                    type="button"
                    onClick={() => onLaunchPlaybookInWizard(pb)}
                    className="w-full min-h-[42px] rounded-full bg-[#0369A1] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>Appliquer dans un Nouveau Rapport</span>
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 px-1">
              Codes Actions ISO 14224 ({filteredActions.length})
            </h3>
            <div className="grid grid-cols-1 gap-1.5">
              {filteredActions.map((act) => (
                <div
                  key={act.code}
                  className="bg-white/95 border border-slate-900/[0.06] rounded-2xl p-2.5 flex items-center gap-2"
                >
                  <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded bg-emerald-100 text-[#047857] shrink-0">
                    {act.code}
                  </span>
                  <span className="text-xs font-bold text-slate-900 truncate">
                    {act.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
