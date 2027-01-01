import { useSyncExternalStore } from 'react';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';

/**
 * Workspace Operating Modes (Phase SOLO-EXPERT-P1 + Phase 2 CENTRAL_COORDINATOR)
 *
 * Orthogonal 2-axis model + modular UI projection:
 * - `TEAM_FULL` (Default): Full enterprise multi-role GMAO with Maker-Checker governance.
 * - `CENTRAL_COORDINATOR` (Active): Single office coordinator (`RESPONSABLE_MAINTENANCE` / `ADMIN`)
 *   running day-to-day GMAO (Corrective, Preventive, Stock, PO, Finance, Blueprints, Field Roster)
 *   with controlled direct execution (`COORDINATOR_DIRECT`) and multi-login account UI hidden.
 * - `SOLO_EXPERT` (Active): Field Maintenance Engineer mode with direct ADMIN execution (`SOLO_DIRECT`),
 *   focused navigation (Machines, Components/Parts, Preventive, Corrective, PDR Sortie, Reports),
 *   optional Blueprint layer, and zero data loss when toggling back to `TEAM_FULL`.
 * - `SOLO_LIGHT` (Locked / Coming Soon): Future simplified solo mode — defined in architecture & docs
 *   but strictly blocked from activation until its dedicated design phase is approved.
 */

export type WorkspacePreset = 'TEAM_FULL' | 'CENTRAL_COORDINATOR' | 'SOLO_EXPERT' | 'SOLO_LIGHT';
export type WorkspaceGovernanceMode = 'TEAM_MAKER_CHECKER' | 'COORDINATOR_DIRECT' | 'SOLO_DIRECT';
export type WorkspaceUiComplexity = 'FULL' | 'LIGHT';

export interface WorkspaceModuleVisibility {
  /** Show Coûts & Budgets (`finance`) in primary navigation. */
  showFinance: boolean;
  /** Show Magasin Stock Balances (`stock` articles view) in primary navigation (Sortie & PDR catalogs stay visible). */
  showStockInventory: boolean;
  /** Show Tier 3 Blueprints (`blueprints` & Blueprint fields) in primary navigation; Families -> Templates -> Machines remain visible. */
  showBlueprintsInPrimaryNav: boolean;
  /** Legacy alias synchronized with `showAccountControls` for backward compatibility. */
  showTeamManagement: boolean;
  /** Show multi-user login accounts & RBAC access controls inside Utilisateurs. */
  showAccountControls: boolean;
  /** Show operational field roster / technician pickers & columns across Machines, Equipment, Warehouse & Maintenance forms. */
  showFieldRoster: boolean;
}

export interface WorkspaceProfile {
  preset: WorkspacePreset;
  governanceMode: WorkspaceGovernanceMode;
  uiComplexity: WorkspaceUiComplexity;
  moduleVisibility: WorkspaceModuleVisibility;
  updatedAt?: string;
}

export interface WorkspacePresetDefinition {
  preset: WorkspacePreset;
  enabled: boolean;
  status: 'ACTIVE' | 'COMING_SOON';
  defaultProfile: WorkspaceProfile;
}

export const WORKSPACE_PROFILE_EVENT = 'gmao:workspace_profile_changed';

export const WORKSPACE_PRESET_DEFINITIONS: Readonly<Record<WorkspacePreset, WorkspacePresetDefinition>> = {
  TEAM_FULL: {
    preset: 'TEAM_FULL',
    enabled: true,
    status: 'ACTIVE',
    defaultProfile: {
      preset: 'TEAM_FULL',
      governanceMode: 'TEAM_MAKER_CHECKER',
      uiComplexity: 'FULL',
      moduleVisibility: {
        showFinance: true,
        showStockInventory: true,
        showBlueprintsInPrimaryNav: true,
        showTeamManagement: true,
        showAccountControls: true,
        showFieldRoster: true,
      },
    },
  },
  CENTRAL_COORDINATOR: {
    preset: 'CENTRAL_COORDINATOR',
    enabled: true,
    status: 'ACTIVE',
    defaultProfile: {
      preset: 'CENTRAL_COORDINATOR',
      governanceMode: 'COORDINATOR_DIRECT',
      uiComplexity: 'FULL',
      moduleVisibility: {
        showFinance: true,
        showStockInventory: true,
        showBlueprintsInPrimaryNav: true,
        showTeamManagement: false,
        showAccountControls: false,
        showFieldRoster: true,
      },
    },
  },
  SOLO_EXPERT: {
    preset: 'SOLO_EXPERT',
    enabled: true,
    status: 'ACTIVE',
    defaultProfile: {
      preset: 'SOLO_EXPERT',
      governanceMode: 'SOLO_DIRECT',
      uiComplexity: 'FULL',
      moduleVisibility: {
        showFinance: false,
        showStockInventory: false,
        showBlueprintsInPrimaryNav: false,
        showTeamManagement: false,
        showAccountControls: false,
        showFieldRoster: true,
      },
    },
  },
  SOLO_LIGHT: {
    preset: 'SOLO_LIGHT',
    enabled: false,
    status: 'COMING_SOON',
    defaultProfile: {
      preset: 'SOLO_LIGHT',
      governanceMode: 'SOLO_DIRECT',
      uiComplexity: 'LIGHT',
      moduleVisibility: {
        showFinance: false,
        showStockInventory: false,
        showBlueprintsInPrimaryNav: false,
        showTeamManagement: false,
        showAccountControls: false,
        showFieldRoster: true,
      },
    },
  },
};

export const DEFAULT_WORKSPACE_PROFILE: WorkspaceProfile = Object.freeze({
  ...WORKSPACE_PRESET_DEFINITIONS.TEAM_FULL.defaultProfile,
  moduleVisibility: Object.freeze({
    ...WORKSPACE_PRESET_DEFINITIONS.TEAM_FULL.defaultProfile.moduleVisibility,
  }),
});

export function isWorkspacePresetEnabled(
  preset: unknown
): preset is 'TEAM_FULL' | 'CENTRAL_COORDINATOR' | 'SOLO_EXPERT' {
  const clean = String(preset || '').trim().toUpperCase();
  if (clean === 'TEAM_FULL' || clean === 'CENTRAL_COORDINATOR' || clean === 'SOLO_EXPERT') {
    return WORKSPACE_PRESET_DEFINITIONS[clean].enabled;
  }
  return false;
}

/**
 * Normalizes any persisted/imported raw value into a safe, valid WorkspaceProfile.
 * Fail-closed: `SOLO_LIGHT` (locked) or malformed payloads safely resolve to `TEAM_FULL`.
 */
export function normalizeWorkspaceProfile(raw: unknown): WorkspaceProfile {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return cloneProfile(DEFAULT_WORKSPACE_PROFILE);
  }
  const obj = raw as Record<string, unknown>;
  const rawPreset = String(obj.preset || '').trim().toUpperCase();

  if (!isWorkspacePresetEnabled(rawPreset)) {
    return cloneProfile(DEFAULT_WORKSPACE_PROFILE);
  }

  const base = WORKSPACE_PRESET_DEFINITIONS[rawPreset].defaultProfile;
  const rawGov = String(obj.governanceMode || '').trim().toUpperCase();
  const governanceMode: WorkspaceGovernanceMode =
    rawGov === 'SOLO_DIRECT' ||
    rawGov === 'COORDINATOR_DIRECT' ||
    rawGov === 'TEAM_MAKER_CHECKER'
      ? (rawGov as WorkspaceGovernanceMode)
      : base.governanceMode;

  const rawVis =
    obj.moduleVisibility && typeof obj.moduleVisibility === 'object' && !Array.isArray(obj.moduleVisibility)
      ? (obj.moduleVisibility as Record<string, unknown>)
      : {};

  const resolvedAccountControls =
    typeof rawVis.showAccountControls === 'boolean'
      ? rawVis.showAccountControls
      : typeof rawVis.showTeamManagement === 'boolean'
        ? rawVis.showTeamManagement
        : base.moduleVisibility.showAccountControls;

  const moduleVisibility: WorkspaceModuleVisibility = {
    showFinance:
      typeof rawVis.showFinance === 'boolean' ? rawVis.showFinance : base.moduleVisibility.showFinance,
    showStockInventory:
      typeof rawVis.showStockInventory === 'boolean'
        ? rawVis.showStockInventory
        : base.moduleVisibility.showStockInventory,
    showBlueprintsInPrimaryNav:
      typeof rawVis.showBlueprintsInPrimaryNav === 'boolean'
        ? rawVis.showBlueprintsInPrimaryNav
        : base.moduleVisibility.showBlueprintsInPrimaryNav,
    showTeamManagement: resolvedAccountControls,
    showAccountControls: resolvedAccountControls,
    showFieldRoster:
      typeof rawVis.showFieldRoster === 'boolean'
        ? rawVis.showFieldRoster
        : base.moduleVisibility.showFieldRoster,
  };

  return {
    preset: rawPreset,
    governanceMode,
    uiComplexity: 'FULL',
    moduleVisibility,
    ...(typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? { updatedAt: obj.updatedAt.trim() } : {}),
  };
}

function cloneProfile(profile: WorkspaceProfile): WorkspaceProfile {
  return {
    preset: profile.preset,
    governanceMode: profile.governanceMode,
    uiComplexity: profile.uiComplexity,
    moduleVisibility: { ...profile.moduleVisibility },
    ...(profile.updatedAt ? { updatedAt: profile.updatedAt } : {}),
  };
}

let cachedSerializedKey = '';
let cachedSnapshot: WorkspaceProfile = DEFAULT_WORKSPACE_PROFILE;
const listeners = new Set<() => void>();

function notifyWorkspaceListeners(profile: WorkspaceProfile): void {
  const serialized = JSON.stringify(profile);
  cachedSerializedKey = serialized;
  cachedSnapshot = profile;
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore subscriber failure
    }
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(WORKSPACE_PROFILE_EVENT, { detail: profile }));
    } catch {
      // ignore non-DOM environments
    }
  }
}

export function loadWorkspaceProfile(): WorkspaceProfile {
  try {
    const raw = storageService.getItem(STORAGE_KEYS.WORKSPACE_PROFILE);
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const normalized = normalizeWorkspaceProfile(parsed);
    const serialized = JSON.stringify(normalized);
    if (serialized === cachedSerializedKey) {
      return cachedSnapshot;
    }
    cachedSerializedKey = serialized;
    cachedSnapshot = normalized;
    return normalized;
  } catch {
    return DEFAULT_WORKSPACE_PROFILE;
  }
}

export function saveWorkspaceProfile(next: WorkspaceProfile): WorkspaceProfile {
  const normalized = normalizeWorkspaceProfile({
    ...next,
    updatedAt: next.updatedAt || new Date().toISOString(),
  });
  storageService.setItem(STORAGE_KEYS.WORKSPACE_PROFILE, normalized);
  notifyWorkspaceListeners(normalized);
  return normalized;
}

export interface ApplyWorkspacePresetResult {
  ok: boolean;
  profile: WorkspaceProfile;
  error?: string;
}

/**
 * Switches between enabled presets (`TEAM_FULL` <-> `SOLO_EXPERT`) cleanly with zero data mutation.
 * Explicitly refuses `SOLO_LIGHT` until its design & specification phase is enabled.
 */
export function applyWorkspacePreset(preset: WorkspacePreset): ApplyWorkspacePresetResult {
  if (!isWorkspacePresetEnabled(preset)) {
    return {
      ok: false,
      profile: loadWorkspaceProfile(),
      error:
        preset === 'SOLO_LIGHT'
          ? 'Le mode Solo Light est en cours de conception et n’est pas encore activable.'
          : `Mode d'espace de travail non pris en charge : ${String(preset)}`,
    };
  }
  const base = WORKSPACE_PRESET_DEFINITIONS[preset].defaultProfile;
  const saved = saveWorkspaceProfile({
    ...cloneProfile(base),
    updatedAt: new Date().toISOString(),
  });
  return { ok: true, profile: saved };
}

/**
 * Updates one or more modular visibility switches without altering the active preset or any domain data.
 */
export function updateWorkspaceModuleVisibility(
  patch: Partial<WorkspaceModuleVisibility>
): WorkspaceProfile {
  const current = loadWorkspaceProfile();
  const nextVisibility: WorkspaceModuleVisibility = {
    ...current.moduleVisibility,
    ...patch,
  };
  if (typeof patch.showAccountControls === 'boolean') {
    nextVisibility.showTeamManagement = patch.showAccountControls;
  } else if (typeof patch.showTeamManagement === 'boolean') {
    nextVisibility.showAccountControls = patch.showTeamManagement;
  }
  return saveWorkspaceProfile({
    ...current,
    moduleVisibility: nextVisibility,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Pure helper separating System Auth Accounts UI (`showAccountControls`) from
 * operational Field Roster / technician selector visibility (`showFieldRoster`).
 */
export function resolveWorkspacePeopleVisibility(
  profile: WorkspaceProfile = loadWorkspaceProfile()
): { showAccountControls: boolean; showFieldRoster: boolean } {
  const vis = profile?.moduleVisibility || DEFAULT_WORKSPACE_PROFILE.moduleVisibility;
  const showAccountControls =
    typeof vis.showAccountControls === 'boolean'
      ? vis.showAccountControls
      : Boolean(vis.showTeamManagement);
  const showFieldRoster =
    typeof vis.showFieldRoster === 'boolean' ? vis.showFieldRoster : true;
  return { showAccountControls, showFieldRoster };
}

/**
 * Hydrates in-memory snapshot after an external storage load (e.g., GMAO_Data/ folder restore)
 * without re-writing storage.
 */
export function refreshWorkspaceProfileCache(): WorkspaceProfile {
  const fresh = loadWorkspaceProfile();
  notifyWorkspaceListeners(fresh);
  return fresh;
}

/**
 * Fail-closed governance check (backward-compatible):
 * `SOLO_DIRECT` self-execution/validation is authorized ONLY when:
 * 1) Active workspace governanceMode is explicitly `'SOLO_DIRECT'`, AND
 * 2) Authenticated actor's verified role is strictly `'ADMIN'`.
 *
 * Never applies to TECHNICIEN, OPERATEUR, RESPONSABLE_MAINTENANCE, MAGASINIER, VIEWER, or null.
 */
export function isSoloDirectAllowedForActor(
  actorRole?: unknown,
  profile: WorkspaceProfile = loadWorkspaceProfile()
): boolean {
  if (profile.governanceMode !== 'SOLO_DIRECT') return false;
  if (typeof actorRole !== 'string') return false;
  const cleanRole = actorRole.trim().toUpperCase();
  return cleanRole === 'ADMIN';
}

export type DirectExecutionMode = 'SOLO_DIRECT' | 'COORDINATOR_DIRECT';

/**
 * Fail-closed unified direct-execution governance check:
 * - `SOLO_DIRECT` -> strictly `'ADMIN'` only.
 * - `COORDINATOR_DIRECT` -> strictly `'ADMIN'` or `'RESPONSABLE_MAINTENANCE'` (including legacy alias `'RESPONSABLE'`).
 * - `TEAM_MAKER_CHECKER` (or any unknown mode) -> `false` (full Maker-Checker applies).
 *
 * Never grants direct execution to TECHNICIEN, OPERATEUR, RESPONSABLE_MAGASIN, MAGASINIER, VIEWER, '', or null.
 */
export function isDirectExecutionAllowedForActor(
  actorRole?: unknown,
  profile: WorkspaceProfile = loadWorkspaceProfile()
): boolean {
  if (typeof actorRole !== 'string') return false;
  const cleanRole = actorRole.trim().toUpperCase();
  if (!cleanRole) return false;

  if (profile.governanceMode === 'SOLO_DIRECT') {
    return cleanRole === 'ADMIN';
  }
  if (profile.governanceMode === 'COORDINATOR_DIRECT') {
    return (
      cleanRole === 'ADMIN' ||
      cleanRole === 'RESPONSABLE_MAINTENANCE' ||
      cleanRole === 'RESPONSABLE'
    );
  }
  return false;
}

/**
 * Resolves the active direct-execution mode tag for audit attribution (`'SOLO_DIRECT' | 'COORDINATOR_DIRECT' | null`).
 */
export function resolveDirectExecutionModeForActor(
  actorRole?: unknown,
  profile: WorkspaceProfile = loadWorkspaceProfile()
): DirectExecutionMode | null {
  if (!isDirectExecutionAllowedForActor(actorRole, profile)) return null;
  if (profile.governanceMode === 'COORDINATOR_DIRECT') return 'COORDINATOR_DIRECT';
  if (profile.governanceMode === 'SOLO_DIRECT') return 'SOLO_DIRECT';
  return null;
}

const FIELD_LEDGER_LAN_SUBMIT_ALLOWED_ROLES = new Set([
  'ADMIN',
  'ADMINISTRATEUR',
  'SUPER_ADMIN',
  'RESPONSABLE_MAINTENANCE',
  'RESPONSABLE',
  'CHEF_MAINTENANCE',
  'MANAGER',
  'RESPONSABLE_MAGASIN',
  'MAGASINIER',
  'STOREKEEPER',
  'TECHNICIEN',
  'TECHNICIAN',
  'TECH',
  'OPERATEUR',
  'OPERATOR',
]);

/**
 * G8-C1 (Fail-Closed):
 * Solo Field Ledger one-tap launch buttons inside Nexus (`SOLO_EXPERT` mode)
 * are strictly restricted to authenticated `ADMIN` actors authorized for `SOLO_DIRECT`.
 * Never exposed to VIEWER, OPERATEUR, TECHNICIEN, RESPONSABLE_MAGASIN, or null.
 */
export function canLaunchSoloFieldLedger(
  actorRole?: unknown,
  profile: WorkspaceProfile = loadWorkspaceProfile()
): boolean {
  if (profile.preset !== 'SOLO_EXPERT') return false;
  return isSoloDirectAllowedForActor(actorRole, profile);
}

/**
 * G8-C1 (Fail-Closed):
 * Determines whether an authenticated actor may submit a Field Ledger return envelope
 * to the LAN server endpoint (`POST /api/gmao/field-ledger/return`, where server-side RBAC
 * and Maker-Checker clamping apply). Explicitly rejects null, empty, VIEWER, and OBSERVATEUR.
 */
export function canRoleSubmitFieldLedgerReturnViaLan(actorRole?: unknown): boolean {
  if (typeof actorRole !== 'string') return false;
  const cleanRole = actorRole.trim().toUpperCase();
  if (!cleanRole || cleanRole === 'VIEWER' || cleanRole === 'OBSERVATEUR') return false;
  return FIELD_LEDGER_LAN_SUBMIT_ALLOWED_ROLES.has(cleanRole);
}

/**
 * G8-C1 (Fail-Closed):
 * Determines whether the browser may fall back to direct local same-browser ingestion
 * (`reconcileFieldLedgerReturnIntoNexus`) when the LAN server is offline/unreachable.
 * Strictly restricted to actors authorized for direct execution (`ADMIN` in `SOLO_DIRECT`,
 * or `ADMIN`/`RESPONSABLE_MAINTENANCE` in `COORDINATOR_DIRECT`).
 * Never allows TECHNICIEN, OPERATEUR, RESPONSABLE_MAGASIN, VIEWER, or TEAM_MAKER_CHECKER
 * sessions to bypass Maker-Checker and stock conservation locally.
 */
export function canApplyLocalFieldLedgerDirectFallback(
  actorRole?: unknown,
  profile: WorkspaceProfile = loadWorkspaceProfile()
): boolean {
  return isDirectExecutionAllowedForActor(actorRole, profile);
}

/**
 * Pure navigation projection filter:
 * Determines whether a tab/sub-tab should be displayed in primary navigation for the active workspace profile.
 * Never deletes routes or data — hidden modules remain intact and immediately accessible if re-enabled.
 */
export function isTabVisibleInWorkspace(
  tabId: string,
  profile: WorkspaceProfile = loadWorkspaceProfile()
): boolean {
  const cleanTab = String(tabId || '').trim();
  if (!cleanTab) return false;

  // `validation_center` remains accessible in both TEAM_FULL (Maker-Checker) and SOLO_EXPERT
  // (reconciling residual pending/clarification items, reviewing withdrawals & rejected history).
  if (cleanTab === 'finance' && !profile.moduleVisibility.showFinance) {
    return false;
  }
  if (cleanTab === 'stock' && !profile.moduleVisibility.showStockInventory) {
    return false;
  }
  if (cleanTab === 'blueprints' && !profile.moduleVisibility.showBlueprintsInPrimaryNav) {
    return false;
  }

  return true;
}

function subscribeWorkspaceProfile(callback: () => void): () => void {
  listeners.add(callback);
  const handleWindowEvent = () => callback();
  if (typeof window !== 'undefined') {
    window.addEventListener(WORKSPACE_PROFILE_EVENT, handleWindowEvent);
  }
  return () => {
    listeners.delete(callback);
    if (typeof window !== 'undefined') {
      window.removeEventListener(WORKSPACE_PROFILE_EVENT, handleWindowEvent);
    }
  };
}

/**
 * Reactive hook backed by `useSyncExternalStore` so Header, Sidebars, and Settings
 * update immediately on workspace mode switch without requiring a page reload.
 */
export function useWorkspaceProfile(): WorkspaceProfile {
  return useSyncExternalStore(
    subscribeWorkspaceProfile,
    loadWorkspaceProfile,
    () => DEFAULT_WORKSPACE_PROFILE
  );
}
