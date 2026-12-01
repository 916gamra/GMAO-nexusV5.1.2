import React, { useMemo, useState } from 'react';
import {
  Cpu,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Check,
  X,
  Filter,
  AlertCircle,
} from 'lucide-react';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { useAuth } from '../../../../context/AuthContext';
import {
  ISO14224_SUBSYSTEMS,
  canManageIso14224CustomCodes,
  getFilteredFailureModes,
  getSuggestedActionsForCause,
  getSuggestedCausesForMode,
  normalizeIso14224Code,
  normalizeIso14224Subsystem,
  resolveComponentFmeaProfile,
  resolveIso14224Labels,
  type Iso14224CodeCategory,
  type Iso14224CustomCodesStore,
  type Iso14224SubsystemCode,
} from '../../../../domain/corrective/iso14224FailureCatalog';

export interface Iso14224CodingValue {
  subsystem_code?: Iso14224SubsystemCode | '';
  failure_mode_code?: string;
  failure_cause_code?: string;
  maintenance_action_code?: string;
}

export interface Iso14224CodingMeta {
  subsystemLabel?: string;
  modeLabel?: string;
  causeLabel?: string;
  actionLabel?: string;
}

export interface Iso14224CodingBarProps {
  value: Iso14224CodingValue;
  onChange: (next: Iso14224CodingValue, meta: Iso14224CodingMeta) => void;
  componentId?: string | null;
  componentName?: string | null;
  typePanne?: string | null;
  compact?: boolean;
  disabled?: boolean;
  actorRole?: string | null;
  subtitle?: string;
  testIdPrefix?: string;
}

export const Iso14224CodingBar: React.FC<Iso14224CodingBarProps> = ({
  value,
  onChange,
  componentId,
  componentName,
  typePanne,
  compact = false,
  disabled = false,
  actorRole,
  subtitle,
  testIdPrefix = 'iso14224',
}) => {
  const { user: currentUser } = useAuth();
  const effectiveRole = String(actorRole || currentUser?.role || '').trim().toUpperCase();
  const canAddCustomCode = !disabled && canManageIso14224CustomCodes(effectiveRole);

  const warehouseItems = useGmaoStore((s) => s.warehouseItems || []);
  const compTemplates = useGmaoStore((s) => s.compTemplates || []);
  const compFamilies = useGmaoStore((s) => s.compFamilies || []);
  const compGroups = useGmaoStore((s) => s.compGroups || []);
  const iso14224CustomCodes = useGmaoStore((s) => s.iso14224CustomCodes);
  const handleAddIso14224CustomCode = useGmaoStore((s) => s.handleAddIso14224CustomCode);

  const [showAllModes, setShowAllModes] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newCategory, setNewCategory] = useState<Iso14224CodeCategory>('mode');
  const [newCode, setNewCode] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [addSuccess, setAddSuccess] = useState<string | null>(null);

  const fmeaProfile = useMemo(() => {
    const cleanId = String(componentId || '').trim();
    const cleanName = String(componentName || '').trim();

    const matchedWarehouse = cleanId
      ? warehouseItems.find(
          (w) =>
            String(w?.id_warehouse_item || w?.id || w?.code || '').trim() === cleanId
        )
      : undefined;

    const templateId = String(
      matchedWarehouse?.id_template || matchedWarehouse?.id_templates || ''
    ).trim();
    const matchedTemplate = templateId
      ? compTemplates.find(
          (t) =>
            String(t?.id_template || t?.id_templates || t?.id || t?.code || '').trim() ===
            templateId
        )
      : undefined;

    const familyId = String(
      matchedWarehouse?.id_family || matchedTemplate?.id_family || ''
    ).trim();
    const matchedFamily = familyId
      ? compFamilies.find(
          (f) =>
            String(f?.id_family || f?.id_comp_family || f?.id || f?.code || '').trim() ===
            familyId
        )
      : undefined;

    const groupId = String(
      matchedWarehouse?.id_group ||
        matchedWarehouse?.id_groupe ||
        matchedTemplate?.id_group ||
        matchedTemplate?.id_groupe ||
        matchedFamily?.id_group ||
        matchedFamily?.id_groupe ||
        ''
    ).trim();
    const matchedGroup = groupId
      ? compGroups.find(
          (g) =>
            String(g?.id_group || g?.id_groupe || g?.id || g?.code || '').trim() === groupId
        )
      : undefined;

    return resolveComponentFmeaProfile({
      componentName: cleanName || matchedWarehouse?.designation || matchedWarehouse?.libelle || null,
      templateLabel: matchedTemplate?.libelle || null,
      templateType: matchedTemplate?.type || null,
      templateFmeaProfile: matchedTemplate?.fmea_profile_code || null,
      familyLabel: matchedFamily?.libelle || null,
      groupLabel: matchedGroup?.libelle || null,
      technicalDomain:
        matchedTemplate?.domaine_technique || matchedGroup?.domaine_technique || null,
      typePanne: typePanne || null,
    });
  }, [componentId, componentName, typePanne, warehouseItems, compTemplates, compFamilies, compGroups]);

  const modeOptions = useMemo(
    () => getFilteredFailureModes(fmeaProfile.code, iso14224CustomCodes),
    [fmeaProfile.code, iso14224CustomCodes]
  );

  const causeOptions = useMemo(
    () => getSuggestedCausesForMode(value.failure_mode_code, iso14224CustomCodes),
    [value.failure_mode_code, iso14224CustomCodes]
  );

  const actionOptions = useMemo(
    () => getSuggestedActionsForCause(value.failure_cause_code, iso14224CustomCodes),
    [value.failure_cause_code, iso14224CustomCodes]
  );

  const activeModeCode = normalizeIso14224Code(value.failure_mode_code);
  const activeCauseCode = normalizeIso14224Code(value.failure_cause_code);
  const activeActionCode = normalizeIso14224Code(value.maintenance_action_code);
  const activeSubsystem = normalizeIso14224Subsystem(value.subsystem_code) || '';

  const hasAnyCode = Boolean(
    activeSubsystem || activeModeCode || activeCauseCode || activeActionCode
  );

  const emitChange = (partial: Partial<Iso14224CodingValue>) => {
    const next: Iso14224CodingValue = {
      subsystem_code:
        partial.subsystem_code !== undefined ? partial.subsystem_code : activeSubsystem,
      failure_mode_code:
        partial.failure_mode_code !== undefined ? partial.failure_mode_code : activeModeCode,
      failure_cause_code:
        partial.failure_cause_code !== undefined ? partial.failure_cause_code : activeCauseCode,
      maintenance_action_code:
        partial.maintenance_action_code !== undefined
          ? partial.maintenance_action_code
          : activeActionCode,
    };
    const labels = resolveIso14224Labels(next, iso14224CustomCodes);
    onChange(next, labels);
  };

  const handleCreateCustomCode = () => {
    setAddError(null);
    setAddSuccess(null);
    const result = handleAddIso14224CustomCode({
      category: newCategory,
      code: newCode,
      label: newLabel,
      description: newDescription || undefined,
      profiles: fmeaProfile.code !== 'GENERIC' ? [fmeaProfile.code] : undefined,
      actorRole: effectiveRole,
      actorName:
        (currentUser as any)?.nom ||
        (currentUser as any)?.name ||
        (currentUser as any)?.username ||
        effectiveRole,
    });

    if (!result.ok || !('entry' in result)) {
      setAddError('error' in result ? result.error : 'Erreur lors de la création du code ISO 14224.');
      return;
    }

    // Auto-select the freshly created code in the matching dropdown
    if (newCategory === 'mode') {
      emitChange({ failure_mode_code: result.entry.code });
    } else if (newCategory === 'cause') {
      emitChange({ failure_cause_code: result.entry.code });
    } else {
      emitChange({ maintenance_action_code: result.entry.code });
    }

    setAddSuccess(`Code ${result.entry.code} ajouté au référentiel ISO 14224.`);
    setNewCode('');
    setNewLabel('');
    setNewDescription('');
    setTimeout(() => {
      setIsAddOpen(false);
      setAddSuccess(null);
    }, 900);
  };

  // Ensure currently selected code always appears even if filter changed
  const visibleSuggestedModes = modeOptions.suggested;
  const visibleOtherModes = showAllModes
    ? modeOptions.other
    : modeOptions.other.filter((m) => m.code === activeModeCode);

  const selectClass = compact
    ? 'w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none disabled:opacity-60'
    : 'w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none disabled:opacity-60';

  return (
    <div
      data-testid={`${testIdPrefix}-coding-bar`}
      className={`rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/40 dark:bg-slate-900/70 ${
        compact ? 'p-3' : 'p-4'
      } space-y-3`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-blue-600/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Cpu size={15} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                Codification ISO 14224 (AMDEC)
              </span>
              <span
                data-testid={`${testIdPrefix}-profile-badge`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800"
              >
                <Sparkles size={10} />
                {fmeaProfile.label}
              </span>
            </div>
            {subtitle && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {modeOptions.other.length > 0 && !disabled && (
            <button
              type="button"
              onClick={() => setShowAllModes((prev) => !prev)}
              data-testid={`${testIdPrefix}-toggle-all-modes`}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                showAllModes
                  ? 'bg-slate-800 text-white border-slate-700 dark:bg-slate-200 dark:text-slate-900'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
              }`}
              title="Basculer entre le filtre AMDEC du composant et tous les modes ISO 14224"
            >
              <Filter size={11} />
              {showAllModes ? 'Filtre AMDEC' : `Tous les modes (+${modeOptions.other.length})`}
            </button>
          )}

          {canAddCustomCode && (
            <button
              type="button"
              onClick={() => {
                setAddError(null);
                setAddSuccess(null);
                setIsAddOpen((prev) => !prev);
              }}
              data-testid={`${testIdPrefix}-add-custom-btn`}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-blue-600 hover:bg-blue-700 text-white transition-colors shadow-xs"
            >
              <Plus size={12} />
              Ajouter un code
            </button>
          )}

          {hasAnyCode && !disabled && (
            <button
              type="button"
              onClick={() =>
                emitChange({
                  subsystem_code: '',
                  failure_mode_code: '',
                  failure_cause_code: '',
                  maintenance_action_code: '',
                })
              }
              data-testid={`${testIdPrefix}-reset-btn`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-colors"
              title="Effacer les codes ISO 14224"
            >
              <RotateCcw size={11} />
            </button>
          )}
        </div>
      </div>

      {/* 4-Axis Cascading Selectors */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          compact ? '' : 'xl:grid-cols-4'
        } gap-2.5 items-end`}
      >
        {/* Axis 0: Subsystem (IEC 81346, optional) */}
        <div>
          <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            0. Sous-système <span className="font-normal opacity-70">(opt.)</span>
          </label>
          <select
            value={activeSubsystem}
            disabled={disabled}
            data-testid={`${testIdPrefix}-subsystem-select`}
            onChange={(e) =>
              emitChange({
                subsystem_code: (e.target.value as Iso14224SubsystemCode | '') || '',
              })
            }
            className={selectClass}
          >
            <option value="">Auto ({fmeaProfile.defaultSubsystem})</option>
            {ISO14224_SUBSYSTEMS.map((sub) => (
              <option key={sub.code} value={sub.code}>
                {sub.code} — {sub.shortLabel}
              </option>
            ))}
          </select>
        </div>

        {/* Axis 1: Failure Mode */}
        <div>
          <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            1. Mode de défaillance
          </label>
          <select
            value={activeModeCode}
            disabled={disabled}
            data-testid={`${testIdPrefix}-mode-select`}
            onChange={(e) => {
              const nextMode = e.target.value;
              emitChange({
                failure_mode_code: nextMode,
                ...(nextMode && !activeSubsystem
                  ? { subsystem_code: fmeaProfile.defaultSubsystem }
                  : {}),
              });
            }}
            className={selectClass}
          >
            <option value="">-- Sélectionner un mode --</option>
            <optgroup
              label={
                fmeaProfile.code === 'GENERIC'
                  ? 'Modes ISO 14224'
                  : `Modes AMDEC — ${fmeaProfile.label}`
              }
            >
              {visibleSuggestedModes.map((m) => (
                <option key={m.code} value={m.code}>
                  [{m.code}] {m.label}
                  {m.isCustom ? ' ★' : ''}
                </option>
              ))}
            </optgroup>
            {visibleOtherModes.length > 0 && (
              <optgroup label="Autres modes ISO 14224">
                {visibleOtherModes.map((m) => (
                  <option key={m.code} value={m.code}>
                    [{m.code}] {m.label}
                    {m.isCustom ? ' ★' : ''}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        {/* Axis 2: Root Cause (cascaded by Mode) */}
        <div>
          <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            2. Cause racine
          </label>
          <select
            value={activeCauseCode}
            disabled={disabled}
            data-testid={`${testIdPrefix}-cause-select`}
            onChange={(e) => emitChange({ failure_cause_code: e.target.value })}
            className={selectClass}
          >
            <option value="">-- Sélectionner une cause --</option>
            <optgroup
              label={
                activeModeCode
                  ? `Causes probables pour [${activeModeCode}]`
                  : 'Causes racines ISO 14224'
              }
            >
              {causeOptions.suggested.map((c) => (
                <option key={c.code} value={c.code}>
                  [{c.code}] {c.label}
                  {c.isCustom ? ' ★' : ''}
                </option>
              ))}
            </optgroup>
            {causeOptions.other.length > 0 && (
              <optgroup label="Autres causes ISO 14224">
                {causeOptions.other.map((c) => (
                  <option key={c.code} value={c.code}>
                    [{c.code}] {c.label}
                    {c.isCustom ? ' ★' : ''}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        {/* Axis 3: Maintenance Action (cascaded by Cause) */}
        <div>
          <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            3. Action réalisée
          </label>
          <select
            value={activeActionCode}
            disabled={disabled}
            data-testid={`${testIdPrefix}-action-select`}
            onChange={(e) => emitChange({ maintenance_action_code: e.target.value })}
            className={selectClass}
          >
            <option value="">-- Sélectionner une action --</option>
            <optgroup
              label={
                activeCauseCode
                  ? `Actions recommandées pour [${activeCauseCode}]`
                  : 'Actions ISO 14224'
              }
            >
              {actionOptions.suggested.map((a) => (
                <option key={a.code} value={a.code}>
                  [{a.code}] {a.label}
                  {a.isCustom ? ' ★' : ''}
                </option>
              ))}
            </optgroup>
            {actionOptions.other.length > 0 && (
              <optgroup label="Autres actions ISO 14224">
                {actionOptions.other.map((a) => (
                  <option key={a.code} value={a.code}>
                    [{a.code}] {a.label}
                    {a.isCustom ? ' ★' : ''}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
      </div>

      {/* Inline Custom Code Creation Drawer (strictly ADMIN / RESPONSABLE_MAINTENANCE) */}
      {isAddOpen && canAddCustomCode && (
        <div
          data-testid={`${testIdPrefix}-custom-drawer`}
          className="rounded-xl border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 p-3 space-y-2.5 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-blue-700 dark:text-blue-300">
              <ShieldCheck size={14} />
              Enrichir le référentiel ISO 14224 (persistant usine)
            </div>
            <button
              type="button"
              onClick={() => setIsAddOpen(false)}
              className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              aria-label="Fermer"
            >
              <X size={14} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <div className="sm:col-span-3">
              <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                Axe
              </label>
              <select
                value={newCategory}
                data-testid={`${testIdPrefix}-custom-category`}
                onChange={(e) => setNewCategory(e.target.value as Iso14224CodeCategory)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                <option value="mode">Mode de défaillance</option>
                <option value="cause">Cause racine</option>
                <option value="action">Action réalisée</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                Code (ex: CAVIT)
              </label>
              <input
                type="text"
                value={newCode}
                maxLength={16}
                data-testid={`${testIdPrefix}-custom-code`}
                onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                placeholder="CAVIT"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono font-bold text-slate-800 dark:text-slate-100 uppercase"
              />
            </div>
            <div className="sm:col-span-6">
              <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                Libellé métier
              </label>
              <input
                type="text"
                value={newLabel}
                maxLength={120}
                data-testid={`${testIdPrefix}-custom-label`}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Ex: Cavitation pompe hydraulique"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <input
              type="text"
              value={newDescription}
              maxLength={240}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Description technique (optionnel)"
              className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200"
            />
            <button
              type="button"
              onClick={handleCreateCustomCode}
              data-testid={`${testIdPrefix}-custom-save-btn`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors"
            >
              <Check size={13} />
              Enregistrer
            </button>
          </div>

          {addError && (
            <div
              data-testid={`${testIdPrefix}-custom-error`}
              className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400"
            >
              <AlertCircle size={13} />
              <span>{addError}</span>
            </div>
          )}
          {addSuccess && (
            <div
              data-testid={`${testIdPrefix}-custom-success`}
              className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400"
            >
              <Check size={13} />
              <span>{addSuccess}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export interface Iso14224CodeBadgesProps {
  subsystem_code?: string | null;
  failure_mode_code?: string | null;
  failure_cause_code?: string | null;
  maintenance_action_code?: string | null;
  customCodes?: Iso14224CustomCodesStore | null;
  compact?: boolean;
}

export const Iso14224CodeBadges: React.FC<Iso14224CodeBadgesProps> = ({
  subsystem_code,
  failure_mode_code,
  failure_cause_code,
  maintenance_action_code,
  customCodes,
  compact = true,
}) => {
  const storeCustomCodes = useGmaoStore((s) => s.iso14224CustomCodes);
  const effectiveCustom = customCodes ?? storeCustomCodes;
  const sub = normalizeIso14224Subsystem(subsystem_code);
  const mode = normalizeIso14224Code(failure_mode_code);
  const cause = normalizeIso14224Code(failure_cause_code);
  const action = normalizeIso14224Code(maintenance_action_code);

  if (!sub && !mode && !cause && !action) return null;

  const labels = resolveIso14224Labels(
    {
      subsystem_code: sub,
      failure_mode_code: mode,
      failure_cause_code: cause,
      maintenance_action_code: action,
    },
    effectiveCustom
  );

  const badgeSize = compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]';

  return (
    <div className="inline-flex flex-wrap items-center gap-1" data-testid="iso14224-code-badges">
      {sub && (
        <span
          title={`Sous-système : ${labels.subsystemLabel || sub}`}
          className={`${badgeSize} rounded font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700`}
        >
          {sub}
        </span>
      )}
      {mode && (
        <span
          title={`Mode ISO 14224 : ${labels.modeLabel || mode}`}
          className={`${badgeSize} rounded font-mono font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800`}
        >
          M:{mode}
        </span>
      )}
      {cause && (
        <span
          title={`Cause racine ISO 14224 : ${labels.causeLabel || cause}`}
          className={`${badgeSize} rounded font-mono font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800`}
        >
          C:{cause}
        </span>
      )}
      {action && (
        <span
          title={`Action ISO 14224 : ${labels.actionLabel || action}`}
          className={`${badgeSize} rounded font-mono font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800`}
        >
          A:{action}
        </span>
      )}
    </div>
  );
};
