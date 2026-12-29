/**
 * Canonical Role Definitions & Normalization Layer (GMAO Single Source of Truth)
 * Eliminates domain identity mismatches (e.g. RESPONSABLE_MAGASIN vs MAGASINIER)
 */

export const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  RESPONSABLE_MAINTENANCE: 'RESPONSABLE_MAINTENANCE',
  RESPONSABLE_MAGASIN: 'RESPONSABLE_MAGASIN',
  TECHNICIEN: 'TECHNICIEN',
  OPERATEUR: 'OPERATEUR',
  VIEWER: 'VIEWER',
  SYSTEM_OFFLINE: 'SYSTEM_OFFLINE',
});

export type CanonicalRole = (typeof ROLES)[keyof typeof ROLES];

// Legacy aliases gracefully mapped to Canonical Roles
const ROLE_ALIASES: Readonly<Record<string, CanonicalRole>> = Object.freeze({
  'ADMIN': ROLES.ADMIN,
  'ADMINISTRATEUR': ROLES.ADMIN,
  'RESPONSABLE': ROLES.RESPONSABLE_MAINTENANCE,
  'RESPONSABLE_MAINTENANCE': ROLES.RESPONSABLE_MAINTENANCE,
  'CHEF': ROLES.RESPONSABLE_MAINTENANCE,
  'CHEF_EQUIPE': ROLES.RESPONSABLE_MAINTENANCE,
  'MAGASINIER': ROLES.RESPONSABLE_MAGASIN,
  'RESPONSABLE_MAGASIN': ROLES.RESPONSABLE_MAGASIN,
  'RMG': ROLES.RESPONSABLE_MAGASIN,
  'TECHNICIEN': ROLES.TECHNICIEN,
  'TECHNICIAN': ROLES.TECHNICIEN,
  'TECH': ROLES.TECHNICIEN,
  'OPERATEUR': ROLES.OPERATEUR,
  'OPERATOR': ROLES.OPERATEUR,
  'VIEWER': ROLES.VIEWER,
  'OBSERVATEUR': ROLES.VIEWER,
  'VISITEUR': ROLES.VIEWER,
  'SYSTEM_OFFLINE': ROLES.SYSTEM_OFFLINE,
  'SYSTÈME_HORS_LIGNE': ROLES.SYSTEM_OFFLINE,
  'SYSTEME_HORS_LIGNE': ROLES.SYSTEM_OFFLINE,
});

/**
 * Normalizes any role string to its Canonical Role representation
 * @param raw - raw role string
 * @returns canonical role
 */
export function normalizeRole(raw: unknown): CanonicalRole {
  if (!raw || typeof raw !== 'string') return ROLES.VIEWER;
  const clean = raw.trim().toUpperCase();
  return ROLE_ALIASES[clean] || ROLES.VIEWER;
}

/**
 * Checks if a given role matches or has equivalent privileges
 */
export function isRoleMatch(userRole: unknown, targetRole: unknown): boolean {
  return normalizeRole(userRole) === normalizeRole(targetRole);
}

export default ROLES;
