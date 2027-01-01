import { SecurityService } from './SecurityService';
import { clearClientServerSessionToken } from './serverSession';
import { indexedDBService } from '../../infrastructure/database/IndexedDBService';
import { vaultService } from '../../utils/vaultService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { getSafeLocalStorage, getSafeSessionStorage } from '../../infrastructure/persistence/safeStorage';
import { storageService } from '../../utils/storageService';
import {
  LicenseGateService,
  validateLicenseKeyPolicy,
  looksLikeStoredVerifierOrHash,
  type ILicenseRecord,
} from './LicenseGateService';

const USERS_KEY = 'gmao_auth_accounts_v2';
const SESSION_KEY = 'gmao_session_v2';

export const PROHIBITED_BOOTSTRAP_PASSWORDS = new Set([
  'admin',
  'magasinier',
  'viewer',
  'tech',
  '1234',
]);

/**
 * SEC-HARDENING-P1 (Batch A) + LOGIN-LICENSE-P0: Unified password strength policy
 * - Rejects prohibited bootstrap passwords first
 * - Rejects pasted cryptographic hashes/verifiers (pbkdf2:v1:..., AG1:...)
 * - Minimum 8 characters
 * - Must contain at least one letter ([a-zA-Z]) and one digit ([0-9])
 */
export function validatePasswordPolicy(rawPassword: string): string {
  const cleanPass = String(rawPassword || '').trim();
  if (!cleanPass) {
    throw new Error('Veuillez saisir un mot de passe.');
  }
  if (looksLikeStoredVerifierOrHash(cleanPass)) {
    throw new Error(
      'Format de mot de passe invalide : les empreintes cryptographiques stockées ne peuvent pas être utilisées comme mot de passe.'
    );
  }
  if (PROHIBITED_BOOTSTRAP_PASSWORDS.has(cleanPass.toLowerCase())) {
    throw new Error(
      'Ce mot de passe fait partie des mots de passe par défaut interdits. Veuillez choisir un mot de passe sécurisé et robuste.'
    );
  }
  if (cleanPass.length < 8) {
    throw new Error(
      'Le nouveau mot de passe doit comporter au moins 8 caractères (avec au moins une lettre et un chiffre).'
    );
  }
  if (!/[a-zA-Z]/.test(cleanPass) || !/[0-9]/.test(cleanPass)) {
    throw new Error('Le mot de passe doit contenir au moins une lettre et un chiffre.');
  }
  return cleanPass;
}

function isPersonnelRecordArchived(record: unknown): boolean {
  if (!record || typeof record !== 'object') return false;
  const rec = record as Record<string, unknown>;
  const statusNorm = String(rec.statut ?? rec.status ?? '')
    .trim()
    .toUpperCase();
  return (
    rec.is_active === false ||
    rec.actif === false ||
    rec.isActive === false ||
    statusNorm === 'ARCHIVE' ||
    statusNorm === 'ARCHIVED' ||
    statusNorm === 'ARCHIVEE' ||
    statusNorm === 'INACTIF' ||
    statusNorm === 'INACTIVE' ||
    statusNorm === 'DISABLED'
  );
}

function buildAvatar(nameOrCode = '') {
  const clean = String(nameOrCode || '').trim();
  if (!clean) return 'TC';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export interface AuthUserRecord {
  id: string;
  code?: string;
  username: string;
  passwordHash?: string | null;
  defaultPass?: string;
  role: string;
  name?: string;
  titleFr?: string;
  avatar?: string;
  badgeColor?: string;
  description?: string;
  personnelId?: string | null;
  personnelName?: string | null;
  id_zone?: string | null;
  specialite?: string | null;
  isActive?: boolean;
  mustChangePassword?: boolean;
  [key: string]: any;
}

export class AuthService {
  static instance: AuthService | null = null;
  static _warnedDevBootstrap = false;
  static _volatileSessionStr: string | null = null;

  /**
   * Determine if running in a production environment
   */
  static isProductionMode(): boolean {
    return Boolean(
      import.meta.env.PROD ||
      (typeof process !== 'undefined' && process.env?.NODE_ENV === 'production')
    );
  }

  constructor() {
    if (AuthService.instance) return AuthService.instance;
    this.initDefaultUsers();
    AuthService.instance = this;
  }

  /**
   * Read the canonical accounts list from SecurityService (with seamless fallback migration).
   */
  getStoredUsersList(): AuthUserRecord[] {
    let users: AuthUserRecord[] | null = null;
    try {
      users = SecurityService.getSecure(USERS_KEY) as AuthUserRecord[] | null;
    } catch {
      users = null;
    }

    if (!users || !Array.isArray(users) || users.length === 0) {
      return this.getDefaultUsersList();
    }
    return users.map((u) => {
      if (!u || typeof u !== 'object') return u;
      const copy = { ...u };
      delete copy.defaultPass;
      return copy;
    });
  }

  /**
   * Persist the canonical accounts list to SecurityService and IndexedDB.
   */
  saveStoredUsersList(
    users: AuthUserRecord[] | null | undefined,
    emitEvent = true
  ): AuthUserRecord[] {
    const rawUsers = Array.isArray(users) ? users : this.getDefaultUsersList();
    const safeUsers = rawUsers.map((u) => {
      if (!u || typeof u !== 'object') return u;
      const copy = { ...u };
      delete copy.defaultPass;
      return copy;
    });
    SecurityService.saveSecure(USERS_KEY, safeUsers);
    indexedDBService.setItem(USERS_KEY, safeUsers).catch(() => {});
    if (emitEvent && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('gmao_auth_accounts_updated', { detail: safeUsers }));
    }
    return safeUsers;
  }

  /**
   * Encrypt and sign session with HMAC-SHA256, storing securely in sessionStorage and encrypted IndexedDB.
   * Eliminates plaintext or vulnerable long-term session storage in localStorage.
   */
  saveSignedSession(sessionPayload: Record<string, any>) {
    const payload: Record<string, any> = {
      ...sessionPayload,
      personnelId: sessionPayload.personnelId ?? null,
      personnelName: sessionPayload.personnelName ?? sessionPayload.name ?? null,
      id_zone: sessionPayload.id_zone ?? null,
      specialite: sessionPayload.specialite ?? null,
      loginTime: sessionPayload.loginTime || Date.now(),
    };
    delete payload.passwordHash;
    delete payload.defaultPass;

    const token = SecurityService.generateToken(payload);
    const sessionEnvelope = {
      token,
      payload,
    };
    const envelopeStr = JSON.stringify(sessionEnvelope);

    // 1. Store actively in sessionStorage for the current tab / window session (with volatile fallback if blocked)
    AuthService._volatileSessionStr = envelopeStr;
    try {
      const ss = getSafeSessionStorage();
      if (ss) {
        ss.setItem(SESSION_KEY, envelopeStr);
      }
    } catch {
      // keep volatile session in memory when Web Storage is blocked
    }

    // 2. Persist securely in IndexedDB app_data store
    indexedDBService.setItem(SESSION_KEY, sessionEnvelope).catch(() => {});

    // 3. Remove any legacy unencrypted/vulnerable session from localStorage
    try {
      const ls = getSafeLocalStorage();
      if (ls) {
        ls.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore storage errors
    }

    return payload;
  }

  getDefaultUsersList(): AuthUserRecord[] {
    return [
      {
        id: 'admin',
        code: 'admin',
        username: 'admin',
        passwordHash: null,
        role: 'ADMIN',
        name: 'Administrateur',
        titleFr: 'Administrateur Système',
        avatar: 'AD',
        badgeColor: 'emerald',
        description: 'Supervision complète, paramétrage & sécurité',
        personnelId: null,
        personnelName: 'Administrateur',
        id_zone: 'ALL',
        isActive: true,
      },
      {
        id: 'magasinier',
        code: 'magasinier',
        username: 'magasinier',
        passwordHash: null,
        role: 'RESPONSABLE_MAGASIN',
        name: 'Responsable Magasin',
        titleFr: 'Responsable Magasin (RMG)',
        avatar: 'RM',
        badgeColor: 'amber',
        description: 'Gestion du stock, réapprovisionnement & PDR',
        personnelId: 'RESP-04',
        personnelName: 'Responsable Magasin',
        id_zone: 'ALL',
        isActive: true,
      },
      {
        id: 'viewer',
        code: 'viewer',
        username: 'viewer',
        passwordHash: null,
        role: 'VIEWER',
        name: 'Observateur',
        titleFr: 'Observateur / Consultation',
        avatar: 'OB',
        badgeColor: 'slate',
        description: 'Accès lecture seule aux KPIs et tables',
        personnelId: null,
        personnelName: 'Observateur',
        id_zone: 'ALL',
        isActive: true,
      },
    ];
  }

  /**
   * Build an AuthAccount object from a technician reference record.
   */
  buildTechnicianAccount(
    tech: any,
    existingAccount: any = null,
    options: { isActive?: boolean; activateByDefault?: boolean } = {}
  ) {
    const techId = String(tech?.id_technician || tech?.id || '').trim();
    const nom = String(tech?.nom || techId).trim();
    const zone = String(tech?.id_zone || '').trim() || null;
    const specialite = String(tech?.specialite || 'Maintenance Industrielle').trim();
    const defaultUsername = techId.toLowerCase();

    return {
      id: existingAccount?.id || `acct-${techId}`,
      code: techId,
      username: existingAccount?.username || defaultUsername,
      passwordHash:
        existingAccount?.passwordHash && !String(existingAccount.passwordHash).includes('_init_seed')
          ? existingAccount.passwordHash
          : null,
      role: existingAccount?.role || 'TECHNICIEN',
      name: nom,
      titleFr: zone ? `Technicien (${zone})` : 'Technicien Maintenance',
      avatar: buildAvatar(nom),
      badgeColor: 'blue',
      description: zone ? `${specialite} • Zone ${zone}` : specialite,
      personnelId: techId,
      personnelName: nom,
      id_zone: zone,
      specialite,
      isActive:
        options.isActive !== undefined
          ? Boolean(options.isActive)
          : existingAccount?.isActive !== undefined
            ? Boolean(existingAccount.isActive)
            : Boolean(options.activateByDefault ?? true),
    };
  }

  /**
   * Build an AuthAccount object from an operations/supervisor reference record (e.g. RESP-01, RESP-02).
   */
  buildOperationAccount(
    op: any,
    existingAccount: any = null,
    options: { isActive?: boolean; activateByDefault?: boolean } = {}
  ) {
    const opId = String(op?.id_operation || op?.id || '').trim();
    const nom = String(op?.nom || opId).trim();
    const zone = String(op?.id_zone || 'ALL').trim() || 'ALL';
    const templateIds: string[] = Array.isArray(op?.template_ids)
      ? op.template_ids.map((v: any) => String(v).trim().toUpperCase())
      : Array.isArray(op?.templates)
      ? op.templates.map((v: any) => String(v).trim().toUpperCase())
      : [];
    const inferredRole =
      existingAccount?.role ||
      (templateIds.includes('RMG') && !templateIds.includes('RMT')
        ? 'RESPONSABLE_MAGASIN'
        : 'RESPONSABLE_MAINTENANCE');
    const specialite = String(
      op?.template_label || op?.specialite || (inferredRole === 'RESPONSABLE_MAGASIN' ? 'Gestion Magasin' : 'Responsable Maintenance')
    ).trim();

    return {
      id: existingAccount?.id || `acct-${opId}`,
      code: opId,
      username: existingAccount?.username || opId.toLowerCase(),
      passwordHash:
        existingAccount?.passwordHash && !String(existingAccount.passwordHash).includes('_init_seed')
          ? existingAccount.passwordHash
          : null,
      role: inferredRole,
      name: nom,
      titleFr: specialite,
      avatar: buildAvatar(nom),
      badgeColor: inferredRole === 'RESPONSABLE_MAGASIN' ? 'amber' : 'indigo',
      description: zone && zone !== 'ALL' ? `${specialite} • Zone ${zone}` : specialite,
      personnelId: opId,
      personnelName: nom,
      id_zone: zone,
      specialite,
      isActive:
        options.isActive !== undefined
          ? Boolean(options.isActive)
          : existingAccount?.isActive !== undefined
            ? Boolean(existingAccount.isActive)
            : Boolean(options.activateByDefault ?? true),
    };
  }

  initDefaultUsers(): void {
    let rawStored: unknown = null;
    try {
      rawStored = SecurityService.getSecure(USERS_KEY);
    } catch {
      rawStored = null;
    }

    const defaultUsers: AuthUserRecord[] = this.getDefaultUsersList();
    let users: AuthUserRecord[];
    let updated = false;

    if (!rawStored || !Array.isArray(rawStored) || rawStored.length === 0) {
      users = [...defaultUsers];
      updated = true;
    } else {
      users = [...(rawStored as AuthUserRecord[])];
      // Remove legacy generic shared 'tech' account (replaced by individual technician accounts)
      const withoutLegacyGenericTech = users.filter(
        (u) => !(u.id === 'tech' && u.username === 'tech' && !u.personnelId)
      );
      if (withoutLegacyGenericTech.length !== users.length) {
        users = withoutLegacyGenericTech;
        updated = true;
      }

      // Ensure core default accounts ('admin', 'magasinier', 'viewer') are present and enriched
      defaultUsers.forEach((defUser) => {
        const idx = users.findIndex((u: AuthUserRecord) => u.username === defUser.username || u.id === defUser.id);
        if (idx === -1) {
          users.push(defUser);
          updated = true;
        } else {
          const current = users[idx];
          if (
            !current.avatar ||
            !current.titleFr ||
            current.isActive === undefined ||
            current.personnelId === undefined
          ) {
            users[idx] = {
              ...defUser,
              ...current,
              isActive: current.isActive !== undefined ? current.isActive : true,
              personnelId: current.personnelId !== undefined ? current.personnelId : defUser.personnelId,
              personnelName: current.personnelName !== undefined ? current.personnelName : defUser.personnelName,
            };
            updated = true;
          }
        }
      });
    }

    // If not in empty factory start mode and stored technicians/operations exist in localStorage, ensure their accounts are synced
    try {
      const ls = getSafeLocalStorage();
      if (ls) {
        const startModeRaw = ls.getItem(STORAGE_KEYS.START_MODE);
        const startMode = startModeRaw ? startModeRaw.replace(/^"|"$/g, '') : '';
        if (startMode !== 'empty') {
          const rawTechs = ls.getItem(STORAGE_KEYS.TECHNICIANS);
          if (rawTechs) {
            const parsedTechs = JSON.parse(rawTechs);
            if (Array.isArray(parsedTechs) && parsedTechs.length > 0) {
              parsedTechs.forEach((tech: any) => {
                const techId = String(tech?.id_technician || tech?.id || '').trim();
                if (!techId) return;
                const techArchived = isPersonnelRecordArchived(tech);
                const existingIdx = users.findIndex(
                  (u) => u.personnelId === techId || u.code === techId || u.id === `acct-${techId}`
                );
                if (existingIdx === -1) {
                  users.push(
                    this.buildTechnicianAccount(tech, null, { activateByDefault: !techArchived })
                  );
                  updated = true;
                }
              });
            }
          }
          const rawOps = ls.getItem(STORAGE_KEYS.OPERATIONS);
          if (rawOps) {
            const parsedOps = JSON.parse(rawOps);
            if (Array.isArray(parsedOps) && parsedOps.length > 0) {
              parsedOps.forEach((op: any) => {
                const opId = String(op?.id_operation || op?.id || '').trim();
                if (!opId) return;
                const opArchived = isPersonnelRecordArchived(op);
                const existingIdx = users.findIndex(
                  (u) => u.personnelId === opId || u.code === opId || u.id === `acct-${opId}`
                );
                if (existingIdx === -1) {
                  users.push(
                    this.buildOperationAccount(op, null, { activateByDefault: !opArchived })
                  );
                  updated = true;
                }
              });
            }
          }
        }
      }
    } catch {
      // Ignore storage read errors during bootstrap
    }

    if (updated) {
      this.saveStoredUsersList(users, false);
    }
  }

  /**
   * Synchronize technician login accounts from a list of technician reference records.
   * Used when demo data is loaded or when syncing personnel directory.
   */
  syncTechnicianAccountsFromPersonnel(
    technicians: any[] = [],
    options: { activateByDefault?: boolean; emitEvent?: boolean } = {}
  ) {
    const { activateByDefault = true, emitEvent = true } = options;
    let users = this.getStoredUsersList().filter(
      (u) => !(u.id === 'tech' && u.username === 'tech' && !u.personnelId)
    );

    if (Array.isArray(technicians)) {
      technicians.forEach((tech) => {
        const techId = String(tech?.id_technician || tech?.id || '').trim();
        if (!techId) return;
        const techArchived = isPersonnelRecordArchived(tech);
        const idx = users.findIndex(
          (u) => u.personnelId === techId || u.code === techId || u.id === `acct-${techId}`
        );
        if (idx === -1) {
          users.push(
            this.buildTechnicianAccount(tech, null, {
              activateByDefault: techArchived ? false : activateByDefault,
            })
          );
        } else {
          users[idx] = this.buildTechnicianAccount(tech, users[idx], {
            isActive: techArchived
              ? false
              : users[idx].isActive !== undefined
              ? users[idx].isActive
              : activateByDefault,
          });
        }
      });
    }

    return this.saveStoredUsersList(users, emitEvent);
  }

  /**
   * Synchronize operation/supervisor login accounts (e.g. RESP-01, RESP-02) from personnel records.
   */
  syncOperationAccountsFromPersonnel(
    operations: any[] = [],
    options: { activateByDefault?: boolean; emitEvent?: boolean } = {}
  ) {
    const { activateByDefault = true, emitEvent = true } = options;
    const users = this.getStoredUsersList().filter(
      (u) => !(u.id === 'tech' && u.username === 'tech' && !u.personnelId)
    );

    if (Array.isArray(operations)) {
      operations.forEach((op) => {
        const opId = String(op?.id_operation || op?.id || '').trim();
        if (!opId) return;
        const opArchived = isPersonnelRecordArchived(op);
        const idx = users.findIndex(
          (u) => u.personnelId === opId || u.code === opId || u.id === `acct-${opId}`
        );
        if (idx === -1) {
          users.push(
            this.buildOperationAccount(op, null, {
              activateByDefault: opArchived ? false : activateByDefault,
            })
          );
        } else {
          users[idx] = this.buildOperationAccount(op, users[idx], {
            isActive: opArchived
              ? false
              : users[idx].isActive !== undefined
              ? users[idx].isActive
              : activateByDefault,
          });
        }
      });
    }

    return this.saveStoredUsersList(users, emitEvent);
  }

  /**
   * Returns auth accounts formatted for synchronization with server `dbState.authAccounts`.
   */
  getServerSyncAuthAccounts() {
    return this.getStoredUsersList()
      .filter((u) => !(u.id === 'tech' && u.username === 'tech' && !u.personnelId))
      .map((u) => ({
        id: u.id,
        code: u.code || u.personnelId || u.username,
        username: u.username,
        passwordHash: u.passwordHash,
        role: u.role,
        name: u.name,
        personnelId: u.personnelId || null,
        personnelName: u.personnelName || u.name || null,
        id_zone: u.id_zone || null,
        specialite: u.specialite || null,
        isActive: u.isActive !== false,
      }));
  }

  /**
   * Clear all personnel-linked login accounts (used on clearAllForRealFactory / clearDemoSection('users')).
   * Preserves core system accounts (admin, magasinier, viewer).
   */
  clearPersonnelAuthAccounts(emitEvent = true) {
    const coreDefaults = this.getDefaultUsersList();
    const existing = this.getStoredUsersList();
    const preservedCore = coreDefaults.map((def) => {
      const found = existing.find((u) => u.id === def.id || u.username === def.username);
      return found
        ? {
            ...def,
            passwordHash: found.passwordHash || def.passwordHash,
            isActive: true,
          }
        : def;
    });
    return this.saveStoredUsersList(preservedCore, emitEvent);
  }

  /**
   * Retrieve the AuthAccount associated with a specific personnelId (e.g. 'TECH-01', 'RESP-01', 'OP-01').
   */
  getAccountForPersonnel(personnelId: string | null | undefined) {
    if (!personnelId) return null;
    const cleanId = String(personnelId).trim().toLowerCase();
    const users = this.getStoredUsersList();
    const found = users.find(
      (u) =>
        String(u.personnelId || '').toLowerCase() === cleanId ||
        String(u.code || '').toLowerCase() === cleanId ||
        String(u.id || '').toLowerCase() === `acct-${cleanId}`
    );
    if (!found) return null;
    return {
      id: found.id,
      code: found.code || found.username,
      username: found.username,
      name: found.name,
      role: found.role,
      titleFr: found.titleFr || found.role,
      avatar: found.avatar || buildAvatar(found.name),
      badgeColor: found.badgeColor || 'blue',
      description: found.description || '',
      personnelId: found.personnelId || null,
      personnelName: found.personnelName || found.name || null,
      id_zone: found.id_zone || null,
      specialite: found.specialite || null,
      isActive: found.isActive !== false,
      hasPassword: Boolean(found.passwordHash && !String(found.passwordHash).includes('_init_seed')),
    };
  }

  /**
   * Create or update a login account linked to a personnel record (Admin action from UtilisateursView).
   */
  async upsertPersonnelAuthAccount({
    personnelId,
    nom,
    id_zone = null,
    specialite = null,
    role = 'TECHNICIEN',
    username = '',
    plainPassword = '',
    isActive = true,
  }: {
    personnelId: string;
    nom?: string;
    id_zone?: string | null;
    specialite?: string | null;
    role?: string;
    username?: string;
    plainPassword?: string;
    isActive?: boolean;
  }) {
    const cleanPersonnelId = String(personnelId || '').trim();
    if (!cleanPersonnelId) {
      throw new Error('Identifiant du personnel (personnelId) requis.');
    }

    const users = [...this.getStoredUsersList()];
    const idx = users.findIndex(
      (u) =>
        String(u.personnelId || '').toLowerCase() === cleanPersonnelId.toLowerCase() ||
        String(u.code || '').toLowerCase() === cleanPersonnelId.toLowerCase() ||
        String(u.id || '').toLowerCase() === `acct-${cleanPersonnelId.toLowerCase()}`
    );

    const existing = idx !== -1 ? users[idx] : null;
    const finalUsername = String(username || existing?.username || cleanPersonnelId.toLowerCase())
      .trim()
      .toLowerCase();

    if (finalUsername.length < 3) {
      throw new Error("L'identifiant de connexion doit comporter au moins 3 caractères.");
    }

    // Ensure username does not collide with another distinct account
    const collision = users.find(
      (u, i) => i !== idx && String(u.username || '').toLowerCase() === finalUsername
    );
    if (collision) {
      throw new Error(`L'identifiant "${finalUsername}" est déjà utilisé par un autre compte.`);
    }

    let passwordHash =
      existing?.passwordHash && !String(existing.passwordHash).includes('_init_seed')
        ? existing.passwordHash
        : null;

    const cleanPass = String(plainPassword || '').trim();
    if (cleanPass) {
      validatePasswordPolicy(cleanPass);
      passwordHash = await SecurityService.hashPassword(cleanPass);
    }

    const cleanName = String(nom || existing?.name || cleanPersonnelId).trim();
    const cleanZone = id_zone !== undefined ? id_zone : existing?.id_zone || null;
    const cleanSpec = specialite !== undefined ? specialite : existing?.specialite || null;
    const finalRole = role || existing?.role || 'TECHNICIEN';

    const badgeColor =
      finalRole === 'ADMIN'
        ? 'emerald'
        : finalRole === 'RESPONSABLE_MAINTENANCE'
          ? 'purple'
          : finalRole === 'RESPONSABLE_MAGASIN'
            ? 'amber'
            : finalRole === 'OPERATEUR'
              ? 'cyan'
              : finalRole === 'VIEWER'
                ? 'slate'
                : 'blue';

    const titleFr =
      finalRole === 'TECHNICIEN'
        ? cleanZone
          ? `Technicien (${cleanZone})`
          : 'Technicien Maintenance'
        : finalRole === 'RESPONSABLE_MAINTENANCE'
          ? cleanZone
            ? `Responsable Maintenance (${cleanZone})`
            : 'Responsable Maintenance'
          : finalRole === 'RESPONSABLE_MAGASIN'
            ? 'Responsable Magasin (RMG)'
            : finalRole === 'OPERATEUR'
              ? cleanZone
                ? `Opérateur Production (${cleanZone})`
                : 'Opérateur Production'
              : finalRole === 'ADMIN'
                ? 'Administrateur Système'
                : 'Observateur / Consultation';

    const accountObj = {
      ...(existing || {}),
      id: existing?.id || `acct-${cleanPersonnelId}`,
      code: cleanPersonnelId,
      username: finalUsername,
      passwordHash,
      role: finalRole,
      name: cleanName,
      titleFr,
      avatar: buildAvatar(cleanName),
      badgeColor,
      description: cleanSpec
        ? cleanZone
          ? `${cleanSpec} • Zone ${cleanZone}`
          : cleanSpec
        : `Compte ${cleanPersonnelId}`,
      personnelId: cleanPersonnelId,
      personnelName: cleanName,
      id_zone: cleanZone,
      specialite: cleanSpec,
      isActive: Boolean(isActive),
    };

    delete accountObj.defaultPass;

    if (idx !== -1) {
      users[idx] = accountObj;
    } else {
      users.push(accountObj);
    }

    this.saveStoredUsersList(users, true);

    // Update active session if it belongs to this account
    const currentSession = this.getCurrentUser();
    if (
      currentSession &&
      (currentSession.id === accountObj.id ||
        currentSession.username === accountObj.username ||
        currentSession.personnelId === accountObj.personnelId)
    ) {
      if (!accountObj.isActive) {
        this.logout();
      } else {
        this.saveSignedSession({
          ...currentSession,
          name: accountObj.name,
          username: accountObj.username,
          role: accountObj.role,
          titleFr: accountObj.titleFr,
          personnelId: accountObj.personnelId,
          personnelName: accountObj.personnelName,
          id_zone: accountObj.id_zone,
          specialite: accountObj.specialite,
        });
      }
    }

    return {
      ...accountObj,
      hasPassword: Boolean(passwordHash && !String(passwordHash).includes('_init_seed')),
    };
  }

  /**
   * Cascade a Zone identifier rename to all personnel-linked login accounts and active session.
   */
  cascadeZoneRename(oldZoneId: string, newZoneId: string) {
    const oldNorm = String(oldZoneId || '').trim().toUpperCase();
    const nextZone = String(newZoneId || '').trim();
    if (!oldNorm || !nextZone || oldNorm === nextZone.toUpperCase()) return 0;

    const users = this.getStoredUsersList();
    let changed = 0;
    const nextUsers = users.map((u) => {
      if (!u || !u.id_zone) return u;
      const rawZone = String(u.id_zone).trim();
      const parts = rawZone.split(',').map((p) => p.trim()).filter(Boolean);
      const updatedParts = parts.map((p) => (p.toUpperCase() === oldNorm ? nextZone : p));
      const nextZoneStr = updatedParts.join(', ');
      if (nextZoneStr !== rawZone) {
        changed += 1;
        return { ...u, id_zone: nextZoneStr };
      }
      return u;
    });

    if (changed > 0) {
      this.saveStoredUsersList(nextUsers, true);
      const currentSession = this.getCurrentUser();
      if (currentSession?.id_zone) {
        const sParts = String(currentSession.id_zone)
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
        const sNext = sParts.map((p) => (p.toUpperCase() === oldNorm ? nextZone : p)).join(', ');
        if (sNext !== String(currentSession.id_zone).trim()) {
          this.saveSignedSession({ ...currentSession, id_zone: sNext });
        }
      }
    }
    return changed;
  }

  /**
   * Enable or disable an existing login account without deleting the personnel record.
   */
  toggleAccountActive(usernameOrIdOrPersonnelId: string, isActive: boolean) {
    const target = String(usernameOrIdOrPersonnelId || '').trim().toLowerCase();
    if (!target) throw new Error('Identifiant du compte requis.');

    const users = [...this.getStoredUsersList()];
    const idx = users.findIndex(
      (u) =>
        String(u.username || '').toLowerCase() === target ||
        String(u.id || '').toLowerCase() === target ||
        String(u.code || '').toLowerCase() === target ||
        String(u.personnelId || '').toLowerCase() === target
    );

    if (idx === -1) {
      throw new Error(`Compte "${usernameOrIdOrPersonnelId}" introuvable.`);
    }

    if (users[idx].role === 'ADMIN' && users[idx].username === 'admin' && !isActive) {
      throw new Error('Le compte Administrateur principal ne peut pas être désactivé.');
    }

    users[idx] = {
      ...users[idx],
      isActive: Boolean(isActive),
    };

    this.saveStoredUsersList(users, true);
    if (!isActive) {
      const currentSession = this.getCurrentUser();
      if (
        currentSession &&
        (String(currentSession.id || '').toLowerCase() === String(users[idx].id || '').toLowerCase() ||
          String(currentSession.username || '').toLowerCase() ===
            String(users[idx].username || '').toLowerCase() ||
          (users[idx].personnelId &&
            String(currentSession.personnelId || '').toLowerCase() ===
              String(users[idx].personnelId || '').toLowerCase()))
      ) {
        this.logout();
      }
    }
    return users[idx];
  }

  /**
   * Immediately deactivate all portal auth accounts linked to an archived personnel member
   * without deleting the account record (preserves audit/WO attribution).
   * Idempotent on repeated calls and immediately terminates the active session if it belongs
   * to the archived member.
   */
  deactivatePersonnelAuthAccounts(
    personnelIdentifiers: string | readonly (string | null | undefined)[] | null | undefined
  ): number {
    const rawList = Array.isArray(personnelIdentifiers)
      ? personnelIdentifiers
      : [personnelIdentifiers];
    const targets = new Set(
      rawList
        .map((v) => String(v ?? '').trim().toLowerCase())
        .filter((v) => v.length > 0)
    );
    if (targets.size === 0) return 0;

    const matchesIdentifier = (candidate: {
      id?: unknown;
      username?: unknown;
      code?: unknown;
      personnelId?: unknown;
    }): boolean => {
      const idNorm = String(candidate.id ?? '').trim().toLowerCase();
      const userNorm = String(candidate.username ?? '').trim().toLowerCase();
      const codeNorm = String(candidate.code ?? '').trim().toLowerCase();
      const persNorm = String(candidate.personnelId ?? '').trim().toLowerCase();

      for (const token of targets) {
        if (
          persNorm === token ||
          codeNorm === token ||
          idNorm === token ||
          idNorm === `acct-${token}` ||
          userNorm === token
        ) {
          return true;
        }
      }
      return false;
    };

    const users = this.getStoredUsersList();
    let mutated = false;
    let matchedCount = 0;
    const matchedAccounts: Array<{ id?: string; username?: string; personnelId?: string | null }> =
      [];

    const nextUsers = users.map((u) => {
      if (u.role === 'ADMIN' && u.username === 'admin') {
        return u;
      }
      if (!matchesIdentifier(u)) {
        return u;
      }
      matchedCount += 1;
      matchedAccounts.push({
        id: u.id,
        username: u.username,
        personnelId: u.personnelId ?? null,
      });
      if (u.isActive !== false) {
        mutated = true;
        return {
          ...u,
          isActive: false,
        };
      }
      return u;
    });

    if (mutated) {
      this.saveStoredUsersList(nextUsers, true);
    }

    const currentSession = this.getCurrentUser();
    if (currentSession) {
      const sessionIsProtectedAdmin =
        currentSession.role === 'ADMIN' &&
        String(currentSession.username || '').trim().toLowerCase() === 'admin';

      if (!sessionIsProtectedAdmin) {
        const sessionMatchesDirect = matchesIdentifier(currentSession);
        const sessionMatchesAccount = matchedAccounts.some((acc) => {
          const curId = String(currentSession.id || '').trim().toLowerCase();
          const curUser = String(currentSession.username || '').trim().toLowerCase();
          const curPers = String(currentSession.personnelId || '').trim().toLowerCase();
          return Boolean(
            (acc.id && curId === String(acc.id).trim().toLowerCase()) ||
              (acc.username && curUser === String(acc.username).trim().toLowerCase()) ||
              (acc.personnelId && curPers === String(acc.personnelId).trim().toLowerCase())
          );
        });
        if (sessionMatchesDirect || sessionMatchesAccount) {
          this.logout();
        }
      }
    }

    return matchedCount;
  }

  /**
   * Remove a personnel-linked login account when the person is deleted from UtilisateursView.
   */
  removePersonnelAuthAccount(personnelId: string | null | undefined): boolean {
    const target = String(personnelId || '').trim().toLowerCase();
    if (!target) return false;
    const users = this.getStoredUsersList();
    const nextUsers = users.filter(
      (u) =>
        String(u.personnelId || '').toLowerCase() !== target &&
        String(u.code || '').toLowerCase() !== target &&
        String(u.id || '').toLowerCase() !== `acct-${target}`
    );
    if (nextUsers.length !== users.length) {
      this.saveStoredUsersList(nextUsers, true);
      const currentSession = this.getCurrentUser();
      if (
        currentSession &&
        (String(currentSession.personnelId || '').toLowerCase() === target ||
          String(currentSession.code || '').toLowerCase() === target ||
          String(currentSession.id || '').toLowerCase() === `acct-${target}`)
      ) {
        this.logout();
      }
      return true;
    }
    return false;
  }

  /**
   * Checks whether a personnel-linked account points to an archived technician or operation member
   * in the persisted field roster (`STORAGE_KEYS.TECHNICIANS` / `STORAGE_KEYS.OPERATIONS`).
   */
  private isLinkedPersonnelArchived(personnelId: string | null | undefined): boolean {
    const target = String(personnelId || '').trim().toUpperCase();
    if (!target) return false;
    try {
      const ls = getSafeLocalStorage();
      if (!ls) return false;
      const collections = [STORAGE_KEYS.TECHNICIANS, STORAGE_KEYS.OPERATIONS];
      for (const key of collections) {
        const raw = ls.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) continue;
        const matched = parsed.find((entry: any) => {
          if (!entry || typeof entry !== 'object') return false;
          const ids = [entry.id_technician, entry.id_operation, entry.id, entry.code]
            .map((v) => String(v || '').trim().toUpperCase())
            .filter(Boolean);
          return ids.includes(target);
        });
        if (matched && isPersonnelRecordArchived(matched)) {
          return true;
        }
      }
    } catch {
      return false;
    }
    return false;
  }

  getAvailableAccounts(includeInactive = false) {
    const users = this.getStoredUsersList();
    return users
      .filter((u) => !(u.id === 'tech' && u.username === 'tech' && !u.personnelId))
      .map((u) => ({
        user: u,
        effectivelyActive: u.isActive !== false && !this.isLinkedPersonnelArchived(u.personnelId),
      }))
      .filter(({ effectivelyActive }) => (includeInactive ? true : effectivelyActive))
      .map(({ user: u, effectivelyActive }) => ({
        id: u.id,
        code: u.code || u.personnelId || u.username,
        username: u.username,
        name: u.name,
        libelle: u.titleFr || u.name,
        role: u.role,
        titleFr: u.titleFr || u.role,
        avatar: u.avatar || buildAvatar(u.name || u.username),
        badgeColor: u.badgeColor || 'slate',
        description: u.description || '',
        personnelId: u.personnelId || null,
        personnelName: u.personnelName || u.name || null,
        id_zone: u.id_zone || null,
        specialite: u.specialite || null,
        isActive: effectivelyActive,
        hasPassword: Boolean(u.passwordHash && !String(u.passwordHash).includes('_init_seed')),
      }));
  }

  async updateUserPassword(usernameOrId: string, newPlainPassword: string) {
    const cleanPass = validatePasswordPolicy(newPlainPassword);

    if (LicenseGateService.isLicenseActive()) {
      const matchesLicense = await LicenseGateService.verifyLicenseKey(cleanPass, {
        touchLastAuth: false,
      });
      if (matchesLicense) {
        throw new Error(
          "Séparation des secrets obligatoire : le mot de passe d'un compte ne peut pas être identique au code d'activation local."
        );
      }
    }

    const users = [...this.getStoredUsersList()];
    const target = String(usernameOrId || '').trim().toLowerCase();
    const idx = users.findIndex(
      (u) =>
        String(u.username || '').toLowerCase() === target ||
        String(u.id || '').toLowerCase() === target ||
        String(u.code || '').toLowerCase() === target ||
        String(u.personnelId || '').toLowerCase() === target
    );

    if (idx === -1) {
      throw new Error(`Compte "${usernameOrId}" introuvable.`);
    }

    const newHash = await SecurityService.hashPassword(cleanPass);
    users[idx] = { ...users[idx], passwordHash: newHash };
    delete users[idx].defaultPass;

    this.saveStoredUsersList(users, true);

    // Update active session if it corresponds to this user
    const currentSession = this.getCurrentUser();
    if (
      currentSession &&
      (currentSession.username === users[idx].username || currentSession.id === users[idx].id)
    ) {
      this.saveSignedSession({
        ...currentSession,
        mustChangePassword: false,
      });
    }

    return users[idx];
  }

  updateUserProfile(usernameOrId: string, updates: Record<string, any> = {}) {
    const users = [...this.getStoredUsersList()];
    const target = String(usernameOrId || '').trim().toLowerCase();
    const idx = users.findIndex(
      (u) =>
        String(u.username || '').toLowerCase() === target ||
        String(u.id || '').toLowerCase() === target ||
        String(u.code || '').toLowerCase() === target ||
        String(u.personnelId || '').toLowerCase() === target
    );

    if (idx === -1) {
      throw new Error(`Compte "${usernameOrId}" introuvable.`);
    }

    users[idx] = { ...users[idx], ...updates };
    this.saveStoredUsersList(users, true);

    const currentSession = this.getCurrentUser();
    if (
      currentSession &&
      (currentSession.username === users[idx].username || currentSession.id === users[idx].id)
    ) {
      const updatedSession = { ...currentSession, ...updates };
      this.saveSignedSession(updatedSession);
    }

    return users[idx];
  }

  resetAllAccountsToDefaults() {
    const defaultUsers = this.getDefaultUsersList();
    this.saveStoredUsersList(defaultUsers, true);
    LicenseGateService.clearLicenseRecord();
    return defaultUsers;
  }

  async hashPassword(plainPassword: string) {
    if (!plainPassword) return '';
    return await SecurityService.hashPassword(plainPassword);
  }

  async verifyPassword(plainPassword: string, hash: string) {
    if (!plainPassword || !hash) return false;
    return await SecurityService.comparePassword(plainPassword, hash);
  }

  /**
   * @deprecated Legacy alias retained for backward compatibility — delegates to
   * PBKDF2-HMAC-SHA256 (600,000 iterations) via `SecurityService.hashPassword`, NOT bcrypt.
   * Prefer `hashPassword()`.
   */
  hashPasswordBCrypt(plainPassword: string) {
    if (!plainPassword) return '';
    return SecurityService.hashPassword(plainPassword);
  }

  /**
   * @deprecated Legacy alias retained for backward compatibility — delegates to
   * PBKDF2-HMAC-SHA256 verification via `SecurityService.comparePassword`, NOT bcrypt.
   * Prefer `verifyPassword()`.
   */
  verifyPasswordBCrypt(plainPassword: string, hash: string) {
    if (!plainPassword || !hash) return false;
    return SecurityService.comparePassword(plainPassword, hash);
  }

  switchSessionToUser(usernameOrId: string) {
    const currentSession = this.getCurrentUser();
    if (currentSession && String(currentSession.role || '').toUpperCase() !== 'ADMIN') {
      throw new Error(
        'Accès refusé : seul un Administrateur peut basculer vers une autre session.'
      );
    }
    const users = this.getStoredUsersList();
    const target = String(usernameOrId || '').trim().toLowerCase();
    const user = users.find(
      (u) =>
        String(u.username || '').toLowerCase() === target ||
        String(u.id || '').toLowerCase() === target ||
        String(u.code || '').toLowerCase() === target ||
        String(u.personnelId || '').toLowerCase() === target
    );
    if (!user) {
      throw new Error(`Compte "${usernameOrId}" introuvable.`);
    }
    if (user.isActive === false || this.isLinkedPersonnelArchived(user.personnelId)) {
      throw new Error(`Le compte "${user.name || usernameOrId}" est actuellement désactivé ou archivé.`);
    }
    const sessionPayload = {
      ...user,
      authMethod: 'ADMIN_SWITCH',
    };
    const session = this.saveSignedSession(sessionPayload);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
    }
    return session;
  }

  getLicenseRecord(): ILicenseRecord | null {
    return LicenseGateService.getLicenseRecord();
  }

  /**
   * Returns true if and only if BOTH:
   * 1. An ACTIVE commercial license record (`ILicenseRecord`) exists, AND
   * 2. The primary `admin` account has a real initialized passwordHash (not `_init_seed`).
   */
  isLicenseActivated(): boolean {
    if (!LicenseGateService.isLicenseActive()) return false;
    const users = this.getStoredUsersList();
    const adminAcc = users.find(
      (u) =>
        String(u.username || '').toLowerCase() === 'admin' ||
        String(u.id || '').toLowerCase() === 'admin'
    );
    const storedHash = String(adminAcc?.passwordHash || '').trim();
    return Boolean(storedHash) && !storedHash.includes('_init_seed');
  }

  isPinConfigured() {
    return this.isLicenseActivated();
  }

  /**
   * LOGIN-LICENSE-P0: First-run activation of Commercial License Key + Independent Admin Password.
   * Strictly enforces `licenseKey !== adminPassword` and never copies the license key into `admin.passwordHash`.
   */
  async activateLicenseAndAdmin(params: {
    licenseKey: string;
    adminPassword: string;
    organizationLabel?: string;
    seatsHint?: string;
    rememberLicenseOnDevice?: boolean;
  }): Promise<{ licenseRecord: ILicenseRecord; adminAccount: any }> {
    const cleanLicenseKey = validateLicenseKeyPolicy(params.licenseKey);
    const cleanAdminPass = validatePasswordPolicy(params.adminPassword);

    if (cleanLicenseKey.toLowerCase() === cleanAdminPass.toLowerCase()) {
      throw new Error(
        "Séparation des secrets obligatoire : le code d'activation local et le mot de passe Administrateur doivent être strictement différents."
      );
    }

    const licenseRecord = await LicenseGateService.activateLicense({
      licenseKey: cleanLicenseKey,
      organizationLabel: params.organizationLabel,
      seatsHint: params.seatsHint,
    });

    const adminHash = await SecurityService.hashPassword(cleanAdminPass);
    const storedUsers = [...this.getStoredUsersList()];
    let adminAccount: AuthUserRecord | null = null;

    const updatedUsers = storedUsers.map((u) => {
      if (
        String(u.username || '').toLowerCase() === 'admin' ||
        String(u.id || '').toLowerCase() === 'admin'
      ) {
        const nextAdmin = {
          ...u,
          passwordHash: adminHash,
          isActive: true,
        };
        delete nextAdmin.defaultPass;
        adminAccount = nextAdmin;
        return nextAdmin;
      }
      return u;
    });

    this.saveStoredUsersList(updatedUsers, true);

    const newVault = {
      version: 2,
      createdAt: new Date().toISOString(),
      licenseKeyId: licenseRecord.licenseKeyId,
      accounts: updatedUsers,
    };

    await vaultService.encryptVault(newVault, cleanLicenseKey);
    await vaultService.setPinHash(cleanLicenseKey);
    SecurityService.removeSecure('gmao_admin_pin');

    LicenseGateService.setRememberedLicenseKey(
      cleanLicenseKey,
      Boolean(params.rememberLicenseOnDevice)
    );

    return { licenseRecord, adminAccount };
  }

  /**
   * LOGIN-LICENSE-P0: Rotate the commercial license key after verifying both
   * the current license key AND the current Admin account password.
   * Account passwords remain untouched.
   */
  async rotateLicenseKeyWithAdminAuth(params: {
    currentLicenseKey: string;
    adminPassword: string;
    newLicenseKey: string;
    organizationLabel?: string;
    seatsHint?: string;
  }): Promise<ILicenseRecord> {
    const cleanCurrentKey = String(params.currentLicenseKey || '').trim();
    const cleanAdminPass = String(params.adminPassword || '').trim();
    const cleanNewKey = validateLicenseKeyPolicy(params.newLicenseKey);

    if (!cleanCurrentKey || !cleanAdminPass) {
      throw new Error(
        "Veuillez saisir le code d'activation local actuel ainsi que le mot de passe Administrateur pour autoriser la rotation."
      );
    }

    if (cleanNewKey.toLowerCase() === cleanAdminPass.toLowerCase()) {
      throw new Error(
        "Séparation des secrets obligatoire : le nouveau code d'activation local ne peut pas être identique au mot de passe Administrateur."
      );
    }

    const users = this.getStoredUsersList();
    const adminAcc = users.find(
      (u) =>
        String(u.username || '').toLowerCase() === 'admin' ||
        String(u.id || '').toLowerCase() === 'admin'
    );
    const adminHash = String(adminAcc?.passwordHash || '').trim();
    if (!adminHash || adminHash.includes('_init_seed')) {
      throw new Error("Le compte Administrateur n'est pas initialisé.");
    }

    const isAdminPassValid = await SecurityService.comparePassword(cleanAdminPass, adminHash);
    if (!isAdminPassValid) {
      throw new Error('Mot de passe Administrateur incorrect.');
    }

    // Also ensure the new license key does not match any other active user's password
    for (const u of users) {
      const h = String(u.passwordHash || '').trim();
      if (h && !h.includes('_init_seed')) {
        const collides = await SecurityService.comparePassword(cleanNewKey, h);
        if (collides) {
          throw new Error(
            `Séparation des secrets obligatoire : le nouveau code d'activation local ne peut pas être identique au mot de passe du compte "${u.username}".`
          );
        }
      }
    }

    const rotatedRecord = await LicenseGateService.rotateLicenseKey({
      currentLicenseKey: cleanCurrentKey,
      newLicenseKey: cleanNewKey,
      organizationLabel: params.organizationLabel,
      seatsHint: params.seatsHint,
    });

    const newVault = {
      version: 2,
      createdAt: new Date().toISOString(),
      licenseKeyId: rotatedRecord.licenseKeyId,
      accounts: users,
    };
    await vaultService.encryptVault(newVault, cleanNewKey);
    await vaultService.setPinHash(cleanNewKey);

    return rotatedRecord;
  }

  createAdminSession(role = 'ADMIN', authMethod = 'DUAL_KEY_AND') {
    const sessionPayload = {
      id: 'admin',
      code: 'admin',
      username: 'admin',
      role: role,
      name: 'Administrateur',
      titleFr: `Administrateur Système (${role})`,
      avatar: 'AD',
      personnelId: null,
      personnelName: 'Administrateur',
      id_zone: 'ALL',
      authMethod: authMethod,
    };
    return this.saveSignedSession(sessionPayload);
  }

  /**
   * LOGIN-LICENSE-P0: PIN-only login is strictly prohibited.
   * Authentication requires `[Clé de licence] AND [Mot de passe du compte]`.
   */
  async loginWithPin(_pin?: string): Promise<never> {
    throw new Error(
      "Authentification à clé unique désactivée (LOGIN-LICENSE-P0) : la connexion nécessite obligatoirement le code d'activation local ET le mot de passe du compte (logique AND)."
    );
  }

  /**
   * LOGIN-LICENSE-P0: Strict Dual-Key `AND` Authentication Gate.
   * Requires:
   * 1. Active `ILicenseRecord` on the installation
   * 2. Valid `licenseKey` matching `ILicenseRecord.licenseVerifier` (PBKDF2-SHA256)
   * 3. Valid `username` + `password` matching the active account's `passwordHash` (PBKDF2-SHA256)
   */
  async login(username: string, password: string, licenseKey?: string) {
    const cleanUsername = String(username || '').trim().toLowerCase();
    const cleanPassword = String(password || '').trim();
    const cleanLicenseKey = String(licenseKey || '').trim();

    if (!cleanUsername) {
      throw new Error('Veuillez sélectionner un compte actif avant de vous connecter.');
    }

    if (!cleanPassword) {
      throw new Error('Veuillez saisir le mot de passe du compte.');
    }

    // 1. Always reject prohibited bootstrap passwords immediately in all environments
    if (PROHIBITED_BOOTSTRAP_PASSWORDS.has(cleanPassword.toLowerCase())) {
      throw new Error(
        'Les mots de passe par défaut interdits (admin, magasinier, viewer, tech, 1234) sont désactivés dans tous les environnements. Veuillez utiliser un mot de passe personnel sécurisé.'
      );
    }

    // 2. Reject pass-the-hash / pasted cryptographic verifier or hash strings
    if (
      looksLikeStoredVerifierOrHash(cleanPassword) ||
      looksLikeStoredVerifierOrHash(cleanLicenseKey)
    ) {
      throw new Error(
        "Format d'authentification invalide : les empreintes cryptographiques stockées (hash/verifier) ne peuvent pas être utilisées pour ouvrir une session."
      );
    }

    // 3. Require an ACTIVE local activation record on this installation
    if (!LicenseGateService.isLicenseActive()) {
      throw new Error(
        "Licence système non activée. Veuillez compléter l'activation initiale (Code d'activation local + Mot de passe Administrateur)."
      );
    }

    // 4. Require the second key (Code d'activation local) — zero password-only or PIN-only path
    if (!cleanLicenseKey) {
      throw new Error(
        "Authentification à double clé requise (AND) : le code d'activation local ET le mot de passe du compte sont obligatoires."
      );
    }

    // 5. Lookup target account by username, code, personnelId, or alias
    const users = this.getStoredUsersList();
    const user = users.find(
      (u) =>
        String(u.username || '').toLowerCase() === cleanUsername ||
        String(u.code || '').toLowerCase() === cleanUsername ||
        String(u.personnelId || '').toLowerCase() === cleanUsername ||
        String(u.id || '').toLowerCase() === cleanUsername ||
        (cleanUsername === 'rmg' && (u.username === 'magasinier' || u.id === 'magasinier')) ||
        (cleanUsername === 'magasin' && (u.username === 'magasinier' || u.id === 'magasinier'))
    );

    if (!user) {
      throw new Error(
        "Échec d'authentification : code d'activation local, identifiant ou mot de passe incorrect."
      );
    }

    if (user.isActive === false || this.isLinkedPersonnelArchived(user.personnelId)) {
      throw new Error(
        "Ce compte d'accès est désactivé ou le profil personnel associé est archivé."
      );
    }

    const storedHash = String(user.passwordHash || '').trim();
    const hasValidRealHash = Boolean(storedHash) && !storedHash.includes('_init_seed');

    if (!hasValidRealHash) {
      throw new Error(
        "Ce compte n'est pas encore initialisé. Veuillez définir un mot de passe sécurisé pour ce compte."
      );
    }

    // 6. Evaluate BOTH secrets independently (Strict AND: License Key AND Account Password)
    const [isLicenseValid, isPasswordHashMatch] = await Promise.all([
      LicenseGateService.verifyLicenseKey(cleanLicenseKey),
      SecurityService.comparePassword(cleanPassword, storedHash),
    ]);

    if (!isLicenseValid || !isPasswordHashMatch) {
      throw new Error(
        "Échec d'authentification : clé de licence, identifiant ou mot de passe incorrect."
      );
    }

    // Upgrade legacy SHA-256 hash to full PBKDF2-SHA256 (600,000 iterations) if needed
    if (SecurityService.isLegacyHash(storedHash) || user.defaultPass) {
      const modernHash = await SecurityService.hashPassword(cleanPassword);
      user.passwordHash = modernHash;
      delete user.defaultPass;
      this.saveStoredUsersList(users, false);
    }

    const activeLicense = LicenseGateService.getLicenseRecord();
    const sessionPayload = {
      ...user,
      personnelId: user.personnelId || null,
      personnelName: user.personnelName || user.name || null,
      id_zone: user.id_zone || null,
      specialite: user.specialite || null,
      authMethod: 'DUAL_KEY_AND',
      licenseKeyId: activeLicense?.licenseKeyId || null,
      mustChangePassword: false,
    };
    return this.saveSignedSession(sessionPayload);
  }

  /**
   * SEC-RESET-P1: Strict Dual-Key (`Clé 1` AND `Clé 2`) verification before Factory Reset.
   * Requires both the active Local Activation Code (`Clé 1`) AND the primary `@admin` password (`Clé 2`).
   * Evaluates both secrets concurrently and emits a unified generic error on mismatch.
   */
  async verifyDualKeyForFactoryReset(params: {
    licenseKey: string;
    adminPassword: string;
  }): Promise<{ verified: true }> {
    const cleanLicenseKey = String(params?.licenseKey || '').trim();
    const cleanAdminPassword = String(params?.adminPassword || '').trim();

    if (!this.isLicenseActivated()) {
      throw new Error(
        "Le système n'est pas encore activé. Utilisez la confirmation manuelle RESET."
      );
    }

    if (!cleanLicenseKey || !cleanAdminPassword) {
      throw new Error(
        "Autorisation à double clé obligatoire : saisissez la Clé 1 (Code d'activation local) ET la Clé 2 (Mot de passe Administrateur @admin)."
      );
    }

    if (
      looksLikeStoredVerifierOrHash(cleanLicenseKey) ||
      looksLikeStoredVerifierOrHash(cleanAdminPassword)
    ) {
      throw new Error(
        "Format d'autorisation invalide : les empreintes cryptographiques stockées ne peuvent pas être utilisées."
      );
    }

    const users = this.getStoredUsersList();
    const adminAcc = users.find(
      (u) =>
        String(u.username || '').toLowerCase() === 'admin' ||
        String(u.id || '').toLowerCase() === 'admin'
    );
    const adminHash = String(adminAcc?.passwordHash || '').trim();
    if (!adminHash || adminHash.includes('_init_seed')) {
      throw new Error("Le compte Administrateur (@admin) n'est pas initialisé.");
    }

    const [isLicenseValid, isAdminPasswordValid] = await Promise.all([
      LicenseGateService.verifyLicenseKey(cleanLicenseKey, { touchLastAuth: false }),
      SecurityService.comparePassword(cleanAdminPassword, adminHash),
    ]);

    if (!isLicenseValid || !isAdminPasswordValid) {
      throw new Error(
        "Autorisation refusée : la Clé 1 (Code d'activation local) ou la Clé 2 (Mot de passe @admin) est incorrecte."
      );
    }

    return { verified: true };
  }

  /**
   * SEC-RESET-P1: Complete deep wipe of all client-side persistence tiers
   * (RAM caches, sessionStorage, localStorage, Vault, IndexedDB `CIOB_GMAO_INDUSTRIAL_DB`,
   * and WebCrypto keystore `gmao_security_keystore_v1`).
   */
  async performFactoryResetWipe(): Promise<void> {
    this.logout();
    vaultService.clearMasterPin?.();
    storageService.clearCache();
    LicenseGateService.clearLicenseRecord();

    await Promise.allSettled([
      indexedDBService.wipeAllStoresAndDeleteDb(),
      SecurityService.purgeKeystore(),
    ]);

    try {
      const ls = getSafeLocalStorage();
      ls?.clear();
    } catch {
      // ignore blocked storage
    }
    try {
      const ss = getSafeSessionStorage();
      ss?.clear();
    } catch {
      // ignore blocked storage
    }
  }

  logout() {
    AuthService._volatileSessionStr = null;
    clearClientServerSessionToken();
    SecurityService.removeSecure(SESSION_KEY);
    indexedDBService.removeItem(SESSION_KEY).catch(() => {});
  }

  getCurrentUser() {
    try {
      // 1. Read active signed session from sessionStorage first (or volatile fallback if blocked)
      const ss = getSafeSessionStorage();
      let sessionStr: string | null = null;
      if (ss) {
        try {
          sessionStr = ss.getItem(SESSION_KEY);
        } catch {
          sessionStr = null;
        }
      }
      if (!sessionStr && !ss) {
        sessionStr = AuthService._volatileSessionStr;
      }

      // 2. Legacy localStorage cleanup: remove any stale localStorage session; only carry over if HMAC-signed
      let migratedFromLocal = false;
      if (!sessionStr) {
        const ls = getSafeLocalStorage();
        if (ls) {
          try {
            const legacyLocalStr = ls.getItem(SESSION_KEY);
            if (legacyLocalStr) {
              ls.removeItem(SESSION_KEY);
              sessionStr = legacyLocalStr;
              migratedFromLocal = true;
            }
          } catch {
            // ignore storage errors
          }
        }
      }

      if (!sessionStr) return null;

      let parsed: any;
      try {
        parsed = JSON.parse(sessionStr);
      } catch {
        this.logout();
        return null;
      }

      // 3. Fail-Closed HMAC signature enforcement: reject any unsigned or malformed session object
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        typeof parsed.token !== 'string' ||
        !parsed.token.trim() ||
        !parsed.payload ||
        typeof parsed.payload !== 'object'
      ) {
        this.logout();
        return null;
      }

      try {
        const verifiedPayload = SecurityService.verifyToken(parsed.token);
        if (
          !verifiedPayload ||
          typeof verifiedPayload !== 'object' ||
          !verifiedPayload.username ||
          !verifiedPayload.role
        ) {
          this.logout();
          return null;
        }

        if (migratedFromLocal) {
          AuthService._volatileSessionStr = sessionStr;
          if (ss) {
            try {
              ss.setItem(SESSION_KEY, sessionStr);
            } catch {
              // ignore storage errors
            }
          }
        }

        // Sliding session renewal: auto-refresh if token is older than 24 hours
        const nowSec = Math.floor(Date.now() / 1000);
        if (verifiedPayload.iat && nowSec - verifiedPayload.iat > 24 * 60 * 60) {
          return this.saveSignedSession(verifiedPayload);
        }
        return verifiedPayload;
      } catch {
        // Token expired naturally or invalid HMAC signature: purge cleanly (Fail-Closed)
        this.logout();
        return null;
      }
    } catch {
      // Clear corrupt session
      this.logout();
      return null;
    }
  }
}

