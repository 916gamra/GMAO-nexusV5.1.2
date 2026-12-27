export type DemoToggleReason = 'COMMITTED' | 'CANCELLED' | 'FORBIDDEN';

export interface DemoToggleExecutionResult {
  committed: boolean;
  reason: DemoToggleReason;
}

export interface DemoToggleDependencies {
  nextActive: boolean;
  targetSection?: string;
  canManageSettings: boolean;
  onForbidden?: () => void;
  injectAll: () => Promise<boolean>;
  resetToZero: () => Promise<boolean>;
  injectGroup: (section: string) => Promise<boolean>;
  clearGroup: (section: string) => Promise<boolean>;
}

/**
 * Pure coordination helper for Demo Mode / Startup Preference toggles.
 * Guarantees that UI toggles NEVER mutate persisted `isDemoMode` / `START_MODE`
 * unless the underlying confirmed action succeeds and commits.
 */
export async function executeDemoModeToggle({
  nextActive,
  targetSection = 'all',
  canManageSettings,
  onForbidden,
  injectAll,
  resetToZero,
  injectGroup,
  clearGroup,
}: DemoToggleDependencies): Promise<DemoToggleExecutionResult> {
  if (!canManageSettings) {
    onForbidden?.();
    return { committed: false, reason: 'FORBIDDEN' };
  }

  let committed = false;
  if (targetSection === 'all') {
    committed = nextActive ? await injectAll() : await resetToZero();
  } else {
    committed = nextActive
      ? await injectGroup(targetSection)
      : await clearGroup(targetSection);
  }

  return {
    committed: Boolean(committed),
    reason: committed ? 'COMMITTED' : 'CANCELLED',
  };
}
