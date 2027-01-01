import React, { useState, useEffect, useId, useRef } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  Save,
  Users,
  Wrench,
  ArrowRight,
  CheckCircle2,
  XCircle,
  Lock,
  X,
  FileKey,
  Building2,
} from 'lucide-react';
import { storageService } from '../../../../utils/storageService';
import { SecurityService } from '../../../../core/security/SecurityService';
import { LicenseGateService } from '../../../../core/security/LicenseGateService';
import { AuthorizationService, type AuthActor } from '../../../../core/security/AuthorizationService';
import { useAuth } from '../../../../context/AuthContext';
import Action3DButton from '../../../components/common/Action3DButton';
import { useModalDialogA11y } from '../../../hooks/useModalDialogA11y';
import { SettingsSectionCard, SETTINGS_BUTTON_STYLES, SETTINGS_INPUT_CLASS } from './settingsUi';
import WorkspaceModeSelectorCard from './WorkspaceModeSelectorCard';

import type { SettingsAccountSummary } from '../settingsViewTypes';

export interface SettingsAdminAccountLike {
  id?: string | number;
  username?: string;
  name?: string;
  displayName?: string;
  role?: string;
  titleFr?: string;
  active?: boolean;
  isActive?: boolean;
  is_active?: boolean;
  avatar?: string;
  technicianId?: string;
  technician_id?: string;
}

export interface SettingsAdminTechnicianLike {
  id?: string;
  nom?: string;
  name?: string;
  statut?: string;
  is_active?: boolean;
}

export interface SettingsAdminTabProps {
  currentUser?: (AuthActor & { id?: string; name?: string; avatar?: string; username?: string }) | null;
  isVaultUnlocked?: boolean;
  isVaultExists?: boolean;
  showToast?: (message: string, type?: string) => void;
  getAvailableAccounts?: (
    includeInactive?: boolean
  ) => Array<SettingsAccountSummary | SettingsAdminAccountLike | Record<string, unknown>>;
  setAccountsList?: (accounts: SettingsAccountSummary[]) => void;
  currentMasterPin?: string;
  setCurrentMasterPin?: (val: string) => void;
  tempPin?: string;
  setTempPin?: (val: string) => void;
  handleResetAllAccounts?: (providedPin?: string) => Promise<void> | void;
  accountsList?: Array<SettingsAccountSummary | SettingsAdminAccountLike>;
  updateUserPassword?: (username: string, newPass: string, masterPin?: string) => Promise<unknown>;
  switchSessionToUser?: (username: string, masterPin?: string) => Promise<unknown>;
  technicians?: Array<SettingsAdminTechnicianLike | Record<string, unknown>>;
  onNavigateToUsers?: () => void;
}

/**
 * Admin Security, Commercial License Record (`ILicenseRecord`), Dual-Key Rotation, and RBAC matrix.
 */
export default function SettingsAdminTab({
  currentUser,
  isVaultUnlocked,
  isVaultExists,
  showToast,
  getAvailableAccounts,
  setAccountsList,
  currentMasterPin = '',
  setCurrentMasterPin,
  tempPin = '',
  setTempPin,
  handleResetAllAccounts,
  accountsList = [],
  updateUserPassword,
  switchSessionToUser,
  technicians = [],
  onNavigateToUsers,
}: SettingsAdminTabProps) {
  const auth = useAuth() || {};
  const effectiveUser = (
    currentUser !== undefined ? currentUser : auth.user ?? auth.currentUser ?? null
  ) as (AuthActor & { name?: string; avatar?: string; username?: string }) | null;
  const isAdmin =
    Boolean(effectiveUser) &&
    AuthorizationService.hasPermission(effectiveUser, 'settings.manage') &&
    AuthorizationService.hasPermission(effectiveUser, 'users.manage');
  const licenseRecord = auth.licenseRecord || LicenseGateService.getLicenseRecord();
  const isLicenseActive = Boolean(
    auth.isLicenseActive ?? LicenseGateService.isLicenseActive()
  );

  // First-run activation state inside Settings (if not yet activated)
  const [initLicenseKey, setInitLicenseKey] = useState('');
  const [initAdminPass, setInitAdminPass] = useState('');
  const [initOrgLabel, setInitOrgLabel] = useState('Atelier Industriel CIOB');

  // License rotation state (requires current license key + current Admin password + new license key)
  const [adminPasswordForRotation, setAdminPasswordForRotation] = useState('');
  const [confirmNewLicenseKey, setConfirmNewLicenseKey] = useState('');
  const [organizationLabel, setOrganizationLabel] = useState(
    () => licenseRecord?.organizationLabel || 'Atelier Industriel CIOB'
  );
  const rotationFileInputRef = useRef<HTMLInputElement | null>(null);

  const [vaultModal, setVaultModal] = useState<{
    isOpen: boolean;
    mode: 'change_password' | 'switch_session' | 'reset_vault';
    targetUsername: string;
    targetDisplayName: string;
    newPassword: string;
    masterPin: string;
    submitting: boolean;
  }>({
    isOpen: false,
    mode: 'change_password',
    targetUsername: '',
    targetDisplayName: '',
    newPassword: '',
    masterPin: '',
    submitting: false,
  });

  const vaultDialogRef = useRef<HTMLDivElement>(null);
  const vaultTitleId = useId();
  const vaultIdPrefix = useId();

  useEffect(() => {
    if (licenseRecord?.organizationLabel) {
      setOrganizationLabel(licenseRecord.organizationLabel);
    }
  }, [licenseRecord?.organizationLabel]);

  const closeVaultModal = () => {
    if (vaultModal.submitting) return;
    setVaultModal((prev) => ({ ...prev, isOpen: false, newPassword: '', masterPin: '' }));
  };

  useModalDialogA11y({
    open: vaultModal.isOpen,
    onClose: closeVaultModal,
    dialogRef: vaultDialogRef,
  });

  const handleLoadLicenseFileForRotation = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = LicenseGateService.parseLicenseFilePayload(text);
      setTempPin?.(parsed.licenseKey);
      setConfirmNewLicenseKey(parsed.licenseKey);
      if (parsed.organizationLabel) {
        setOrganizationLabel(parsed.organizationLabel);
      }
      showToast?.(`Nouveau code d'activation local chargé depuis "${file.name}".`, 'success');
    } catch (err: any) {
      showToast?.(err?.message || "Fichier d'activation invalide.", 'error');
    }
  };

  const handleConfirmVaultModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      showToast?.('Accès refusé : privilèges Administrateur requis pour cette opération.', 'error');
      return;
    }
    const licenseKeyInput = vaultModal.masterPin.trim();
    if (!licenseKeyInput) {
      showToast?.("Veuillez saisir le code d'activation local.", 'error');
      return;
    }

    setVaultModal((prev) => ({ ...prev, submitting: true }));
    try {
      if (vaultModal.mode === 'change_password') {
        const newPass = vaultModal.newPassword.trim();
        if (newPass.length < 8 || !/[a-zA-Z]/.test(newPass) || !/[0-9]/.test(newPass)) {
          showToast?.(
            'Le nouveau mot de passe doit contenir au moins 8 caractères (avec au moins une lettre et un chiffre).',
            'error'
          );
          setVaultModal((prev) => ({ ...prev, submitting: false }));
          return;
        }
        if (updateUserPassword) {
          await updateUserPassword(vaultModal.targetUsername, newPass, licenseKeyInput);
          showToast?.(
            `Mot de passe de @${vaultModal.targetUsername} mis à jour (séparé du code d'activation local) !`,
            'success'
          );
          if (getAvailableAccounts) {
            setAccountsList?.(getAvailableAccounts(true) as SettingsAccountSummary[]);
          }
        }
      } else if (vaultModal.mode === 'switch_session') {
        if (switchSessionToUser) {
          await switchSessionToUser(vaultModal.targetUsername, licenseKeyInput);
          showToast?.(
            `Session basculée vers ${vaultModal.targetDisplayName || `@${vaultModal.targetUsername}`} (Code d'activation local vérifié)`,
            'success'
          );
        }
      } else if (vaultModal.mode === 'reset_vault') {
        if (handleResetAllAccounts) {
          await handleResetAllAccounts(licenseKeyInput);
        }
      }
      setVaultModal({
        isOpen: false,
        mode: 'change_password',
        targetUsername: '',
        targetDisplayName: '',
        newPassword: '',
        masterPin: '',
        submitting: false,
      });
    } catch (err: any) {
      showToast?.(err?.message || 'Opération refusée.', 'error');
      setVaultModal((prev) => ({ ...prev, submitting: false }));
    }
  };

  const systemAccounts = (accountsList || []).filter((acc: any) => {
    const roleUpper = String(acc?.role || '').toUpperCase();
    const codeLower = String(acc?.code || acc?.username || '').toLowerCase();
    if (codeLower === 'tech' && !acc?.personnelId) return false;
    return !acc?.personnelId && roleUpper !== 'TECHNICIEN';
  });

  const technicianAccounts = (accountsList || []).filter((acc: any) => {
    const roleUpper = String(acc?.role || '').toUpperCase();
    const codeLower = String(acc?.code || acc?.username || '').toLowerCase();
    if (codeLower === 'tech' && !acc?.personnelId) return false;
    return Boolean(acc?.personnelId) || roleUpper === 'TECHNICIEN';
  });

  const activeTechAccountsCount = technicianAccounts.filter(
    (acc: any) => acc?.isActive !== false
  ).length;
  const inactiveTechAccountsCount = technicianAccounts.filter(
    (acc: any) => acc?.isActive === false
  ).length;

  if (!isAdmin) {
    return (
      <div data-testid="settings-admin-access-denied" className="space-y-4 max-w-full overflow-hidden">
        <SettingsSectionCard
          title="Accès Administrateur Requis (Fail-Closed)"
          description="La gestion de la licence locale, du coffre-fort cryptographique, des comptes système et du mode d'exploitation est strictement réservée au rôle ADMIN."
          icon={<Lock />}
          tone="danger"
        >
          <div className="p-4 rounded-xl bg-rose-50/70 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-900 dark:text-rose-200 font-semibold flex items-center gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>
              Session actuelle :{' '}
              <code className="font-mono font-bold">
                {effectiveUser?.role ? String(effectiveUser.role) : 'NON AUTHENTIFIÉ'}
              </code>
              . Connectez-vous avec un compte Administrateur pour accéder à cet onglet.
            </span>
          </div>
        </SettingsSectionCard>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-full overflow-hidden">
      {/* 1. Header Card - Local Activation Code Status & Dual-Key Gate Summary */}
      <SettingsSectionCard
        title={
          <span className="flex items-center gap-2 flex-wrap">
            <span>Code d&apos;Activation Local &amp; Sécurité à Double Clé (LOGIN-LICENSE-P0)</span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              {isLicenseActive ? 'POSTE ACTIVÉ (AND)' : 'ACTIVATION REQUISE'}
            </span>
          </span>
        }
        description="Séparation stricte des secrets locaux : Code d'Activation Local (installSalt + PBKDF2-SHA256) ≠ Mot de passe opérationnel des comptes."
        icon={<ShieldCheck />}
        headerRight={
          <div className="bg-slate-50/80 dark:bg-slate-800/80 px-3.5 py-2 rounded-2xl border border-slate-200/90 dark:border-slate-700 flex items-center gap-3 shrink-0">
            <div className="w-9 h-9 rounded-full bg-sky-800 dark:bg-sky-700 text-white font-extrabold text-xs flex items-center justify-center font-mono shadow-xs">
              {effectiveUser?.avatar || 'AD'}
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold">
                Session Active
              </div>
              <div className="text-xs font-extrabold text-slate-900 dark:text-slate-100 font-mono">
                {effectiveUser?.name || effectiveUser?.username || 'ADMIN'}
              </div>
              <div
                className={`text-[10px] font-mono font-bold ${
                  isLicenseActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {licenseRecord?.licenseKeyId || 'Non activé'}
              </div>
            </div>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700">
            <div className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 font-mono">
              Empreinte d&apos;Activation (ID Public)
            </div>
            <div className="font-mono font-extrabold text-emerald-800 dark:text-emerald-400 mt-0.5 truncate">
              {licenseRecord?.licenseKeyId || 'Aucun code actif'}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700">
            <div className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 font-mono">
              Atelier / Organisation
            </div>
            <div className="font-bold text-slate-800 dark:text-slate-100 mt-0.5 truncate">
              {licenseRecord?.organizationLabel || 'Non renseigné'}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700">
            <div className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 font-mono">
              Activée le / Dernier Accès
            </div>
            <div className="font-mono tabular-nums text-[11px] text-slate-700 dark:text-slate-200 mt-0.5 truncate">
              {licenseRecord?.activatedAt
                ? new Date(licenseRecord.activatedAt).toLocaleDateString('fr-FR')
                : '—'}{' '}
              •{' '}
              {licenseRecord?.lastAuthAt
                ? new Date(licenseRecord.lastAuthAt).toLocaleTimeString('fr-FR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '—'}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700">
            <div className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 font-mono">
              Dérivation Cryptographique
            </div>
            <div className="font-mono text-[11px] text-sky-800 dark:text-sky-400 font-bold mt-0.5 truncate">
              PBKDF2-SHA256 (600k) • {licenseRecord?.installSalt ? 'Sel unique isolé' : 'Non initialisé'}
            </div>
          </div>
        </div>
      </SettingsSectionCard>

      {/* 1b. Workspace Operating Modes (TEAM_FULL / SOLO_EXPERT / locked SOLO_LIGHT) */}
      <WorkspaceModeSelectorCard currentUser={currentUser} showToast={showToast} />

      {/* 2. Initial Activation + Admin Setup (if not yet activated) */}
      {!isLicenseActive && (
        <SettingsSectionCard
          title="Activation Initiale — Code d'Activation Local + Mot de Passe @admin"
          description="Définissez le Code d'Activation Local et un Mot de Passe Administrateur strictement différent."
          icon={<ShieldAlert />}
          tone="warning"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={initOrgLabel}
              onChange={(e) => setInitOrgLabel(e.target.value)}
              placeholder="Atelier / Organisation"
              className={`${SETTINGS_INPUT_CLASS} font-mono`}
            />
            <input
              type="password"
              value={initLicenseKey}
              onChange={(e) => setInitLicenseKey(e.target.value)}
              placeholder="Code d'Activation Local (6+ car.)"
              className={`${SETTINGS_INPUT_CLASS} font-mono font-bold`}
            />
            <input
              type="password"
              value={initAdminPass}
              onChange={(e) => setInitAdminPass(e.target.value)}
              placeholder="Mot de passe @admin (8+ car., lettre+chiffre)"
              className={`${SETTINGS_INPUT_CLASS} font-mono font-bold`}
            />
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={async () => {
                if (!isAdmin) {
                  showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
                  return;
                }
                try {
                  if (auth.activateLicenseAndAdmin) {
                    await auth.activateLicenseAndAdmin({
                      licenseKey: initLicenseKey,
                      adminPassword: initAdminPass,
                      organizationLabel: initOrgLabel,
                    });
                    showToast?.(
                      "Code d'activation local configuré et mot de passe Administrateur initialisé !",
                      'success'
                    );
                    setInitLicenseKey('');
                    setInitAdminPass('');
                    if (getAvailableAccounts) {
                      setAccountsList?.(getAvailableAccounts(true) as SettingsAccountSummary[]);
                    }
                  }
                } catch (err: any) {
                  showToast?.(err.message, 'error');
                }
              }}
              className={SETTINGS_BUTTON_STYLES.primary}
            >
              Activer le Poste &amp; Compte @admin
            </button>
          </div>
        </SettingsSectionCard>
      )}

      {/* 3. System Accounts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Box A: Local Activation Code Rotation (Independent of Account Passwords) */}
        <SettingsSectionCard
          title="Rotation / Réactivation du Code d'Activation Local"
          description="Modifie uniquement le Code d'Activation Local (Clé 1 / 2) et re-chiffre le coffre AES-256-GCM sans modifier les mots de passe des comptes."
          icon={<KeyRound />}
          headerRight={
            <>
              <input
                ref={rotationFileInputRef}
                type="file"
                accept=".lic,.json,.txt"
                onChange={handleLoadLicenseFileForRotation}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => rotationFileInputRef.current?.click()}
                className={SETTINGS_BUTTON_STYLES.secondary}
              >
                <FileKey className="w-3.5 h-3.5" />
                <span>Importer .lic / .json</span>
              </button>
            </>
          }
        >
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  Code d&apos;Activation Actuel
                </label>
                <input
                  type="password"
                  value={currentMasterPin}
                  onChange={(e) => setCurrentMasterPin?.(e.target.value)}
                  placeholder="Code d'activation actuel..."
                  className={`${SETTINGS_INPUT_CLASS} font-mono font-bold`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  Mot de Passe @admin (Autorisation)
                </label>
                <input
                  type="password"
                  value={adminPasswordForRotation}
                  onChange={(e) => setAdminPasswordForRotation(e.target.value)}
                  placeholder="Mot de passe @admin actuel..."
                  className={`${SETTINGS_INPUT_CLASS} font-mono font-bold`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  Nouveau Code d&apos;Activation
                </label>
                <input
                  type="password"
                  value={tempPin}
                  onChange={(e) => setTempPin?.(e.target.value)}
                  placeholder="Nouveau code (6+ chiffres ou code)"
                  className={`${SETTINGS_INPUT_CLASS} font-mono font-bold`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                  Confirmer le Nouveau Code
                </label>
                <input
                  type="password"
                  value={confirmNewLicenseKey}
                  onChange={(e) => setConfirmNewLicenseKey(e.target.value)}
                  placeholder="Confirmer le nouveau code..."
                  className={`${SETTINGS_INPUT_CLASS} font-mono font-bold`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">
                Atelier / Organisation
              </label>
              <div className="relative">
                <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={organizationLabel}
                  onChange={(e) => setOrganizationLabel(e.target.value)}
                  placeholder="Atelier Industriel CIOB"
                  className={`${SETTINGS_INPUT_CLASS} pl-8`}
                />
              </div>
            </div>

            {/* Live License & Vault Cryptographic Telemetry */}
            <div className="p-3.5 bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-2xl text-slate-600 dark:text-slate-300 font-mono text-[11px] space-y-2 overflow-hidden">
              <div className="flex items-center justify-between text-slate-800 dark:text-slate-100 border-b border-slate-200/80 dark:border-slate-700 pb-2 font-bold">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  GATE DOUBLE CLÉ — CODE LOCAL AND COMPTE
                </span>
                <span className="text-[10px] bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-0.5 rounded-full text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  PBKDF2 600k + AES-256-GCM
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <span className="text-slate-500 dark:text-slate-400">Empreinte Code Local:</span>
                <span className="col-span-2 text-emerald-800 dark:text-emerald-400 font-bold truncate select-all">
                  {licenseRecord?.licenseKeyId || 'Non configurée'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <span className="text-slate-500 dark:text-slate-400">Sel Installation:</span>
                <span className="col-span-2 text-sky-800 dark:text-sky-400 font-semibold truncate">
                  {licenseRecord?.installSalt || SecurityService.getSecure('gmao_vault_salt_v2')
                    ? 'Sel cryptographique unique configuré (masqué)'
                    : 'Non généré'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <span className="text-slate-500 dark:text-slate-400">Coffre-Fort AES-256:</span>
                <span className="col-span-2 text-slate-700 dark:text-slate-200 font-semibold truncate">
                  {isVaultExists || SecurityService.getSecure('gmao_vault_cipher_v2')
                    ? isVaultUnlocked
                      ? 'Chiffré & Déverrouillé en mémoire'
                      : 'Chiffré (Verrouillé)'
                    : 'Aucun — Vault non initialisé'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 pt-1.5 border-t border-slate-200/80 dark:border-slate-700">
                <span className="text-slate-500 dark:text-slate-400 font-bold">Statut Activation:</span>
                <span
                  className={`col-span-2 font-bold ${
                    isLicenseActive && isVaultUnlocked ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {isLicenseActive
                    ? 'ACTIF — Aucun secret en clair stocké'
                    : 'INACTIF — Activation initiale requise'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={async () => {
                if (!isAdmin) {
                  showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
                  return;
                }
                try {
                  if (!currentMasterPin.trim()) {
                    showToast?.("Veuillez saisir le code d'activation local actuel.", 'error');
                    return;
                  }
                  if (!adminPasswordForRotation.trim()) {
                    showToast?.(
                      'Veuillez saisir le mot de passe Administrateur (@admin) actuel.',
                      'error'
                    );
                    return;
                  }
                  if (!tempPin.trim()) {
                    showToast?.("Veuillez saisir le nouveau code d'activation local.", 'error');
                    return;
                  }
                  if (tempPin.trim() !== confirmNewLicenseKey.trim()) {
                    showToast?.(
                      "La confirmation du nouveau code d'activation local ne correspond pas.",
                      'error'
                    );
                    return;
                  }
                  if (auth.rotateLicenseKey) {
                    const rotated = await auth.rotateLicenseKey({
                      currentLicenseKey: currentMasterPin.trim(),
                      adminPassword: adminPasswordForRotation.trim(),
                      newLicenseKey: tempPin.trim(),
                      organizationLabel: organizationLabel.trim(),
                    });
                    storageService.removeItem('gmao_admin_pin');
                    showToast?.(
                      `Code d'activation local renouvelé (${rotated.licenseKeyId}) — les mots de passe des comptes restent inchangés !`,
                      'success'
                    );
                    setCurrentMasterPin?.('');
                    setAdminPasswordForRotation('');
                    setTempPin?.('');
                    setConfirmNewLicenseKey('');
                  }
                } catch (err: any) {
                  showToast?.(
                    err.message || "Échec de la rotation du code d'activation local.",
                    'error'
                  );
                }
              }}
              className={`w-full py-2.5 ${SETTINGS_BUTTON_STYLES.primary}`}
            >
              <Save className="w-4 h-4" />
              <span>Effectuer la Rotation du Code d&apos;Activation Local</span>
            </button>
          </div>
        </SettingsSectionCard>

        {/* Box B: Comptes Portail Système — Mots de Passe Indépendants */}
        <SettingsSectionCard
          title={`Comptes Portail Système (${systemAccounts.length})`}
          description="Mots de passe opérationnels (Clé 2 / 2) indépendants du Code d'Activation Local"
          icon={<Users />}
          headerRight={
            <button
              type="button"
              onClick={() =>
                setVaultModal({
                  isOpen: true,
                  mode: 'reset_vault',
                  targetUsername: '',
                  targetDisplayName: 'Coffre-Fort Complet',
                  newPassword: '',
                  masterPin: '',
                  submitting: false,
                })
              }
              className={SETTINGS_BUTTON_STYLES.dangerSoft}
            >
              Reset Vault
            </button>
          }
          bodyClassName="p-5 flex flex-col justify-between space-y-5"
        >
          <div className="space-y-3">
            {systemAccounts.map((userAcc: any) => {
              const accLogin = userAcc.code || userAcc.username;
              const accLabel = userAcc.libelle || userAcc.name || accLogin;
              return (
                <div
                  key={userAcc.id || accLogin}
                  className="p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-slate-50/50 dark:bg-slate-800/60 hover:bg-white dark:hover:bg-slate-800 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-900 text-sky-800 dark:text-sky-300 border border-slate-200 dark:border-slate-700 font-extrabold text-xs flex items-center justify-center font-mono shrink-0">
                      {String(accLogin || 'US').substring(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2 flex-wrap">
                        <span className="truncate">{accLabel}</span>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">@{accLogin}</span>
                        <span className="text-[9px] px-2 py-0.5 rounded-full font-bold bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          {userAcc.role}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono mt-0.5 truncate">
                        Mot de passe : •••••••• (PBKDF2-SHA256 distinct du code local) — ID :{' '}
                        {(userAcc.id || 'ID-001').substring(0, 12)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                    <button
                      type="button"
                      onClick={() =>
                        setVaultModal({
                          isOpen: true,
                          mode: 'change_password',
                          targetUsername: accLogin,
                          targetDisplayName: accLabel,
                          newPassword: '',
                          masterPin: '',
                          submitting: false,
                        })
                      }
                      className={SETTINGS_BUTTON_STYLES.secondary}
                    >
                      Changer Pass
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setVaultModal({
                          isOpen: true,
                          mode: 'switch_session',
                          targetUsername: accLogin,
                          targetDisplayName: `${accLabel} (@${accLogin})`,
                          newPassword: '',
                          masterPin: '',
                          submitting: false,
                        })
                      }
                      className={SETTINGS_BUTTON_STYLES.primary}
                    >
                      Basculer (2FA)
                    </button>
                  </div>
                </div>
              );
            })}

            {systemAccounts.length === 0 && (
              <div className="text-xs text-slate-400 dark:text-slate-500 text-center py-6 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">
                Aucun compte système chargé.
              </div>
            )}
          </div>

          {/* Explicit Bridge Callout inside Box B */}
          <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-800 dark:text-slate-100">
              <span className="font-bold block">
                Accès Techniciens Individuels ({activeTechAccountsCount} actif
                {activeTechAccountsCount > 1 ? 's' : ''})
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Les comptes techniciens sont rattachés aux fiches matricules (
                <code className="font-mono font-bold text-sky-800 dark:text-sky-400">TECH-0X</code>) sans contenir la
                clé de licence dans les exports RH.
              </span>
            </div>
            {onNavigateToUsers && (
              <button
                type="button"
                onClick={onNavigateToUsers}
                className={SETTINGS_BUTTON_STYLES.secondary}
              >
                <span>Équipe &amp; Utilisateurs</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </SettingsSectionCard>
      </div>

      {/* 4. Section C — Comptes Techniciens Terrain */}
      <SettingsSectionCard
        title={
          <span className="flex items-center gap-2 flex-wrap">
            <span>Comptes Techniciens Terrain — Liés au Personnel (SSOT AuthService)</span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              {activeTechAccountsCount} actif{activeTechAccountsCount > 1 ? 's' : ''}
            </span>
            {inactiveTechAccountsCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                {inactiveTechAccountsCount} désactivé{inactiveTechAccountsCount > 1 ? 's' : ''}
              </span>
            )}
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums font-bold bg-slate-100 dark:bg-slate-800 text-sky-800 dark:text-sky-300 border border-slate-200 dark:border-slate-700">
              {Array.isArray(technicians) ? technicians.length : 0} fiche(s) technicien
            </span>
          </span>
        }
        description="L'activation, la désactivation et la définition du mot de passe d'un technicien s'effectuent depuis sa fiche dans Équipe & Utilisateurs afin de préserver le lien personnelId."
        icon={<Wrench />}
        headerRight={
          onNavigateToUsers ? (
            <button
              type="button"
              onClick={onNavigateToUsers}
              className={SETTINGS_BUTTON_STYLES.primary}
            >
              <span>Gérer les accès dans Équipe &amp; Utilisateurs</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : undefined
        }
      >
        {technicianAccounts.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {technicianAccounts.map((techAcc: any) => {
              const isActive = techAcc.isActive !== false;
              const code = techAcc.personnelId || techAcc.id || techAcc.code;
              const loginId = techAcc.username || techAcc.code;
              return (
                <div
                  key={techAcc.id || loginId}
                  className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                    isActive
                      ? 'bg-white dark:bg-slate-800/80 border-slate-200/90 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 shadow-2xs'
                      : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200/60 dark:border-slate-800 opacity-70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {techAcc.personnelName || techAcc.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-900 text-sky-800 dark:text-sky-300 border border-slate-200 dark:border-slate-700">
                        {code}
                      </span>
                      {isActive ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400" />
                          Actif
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                          <XCircle className="w-2.5 h-2.5 text-slate-400 dark:text-slate-500" />
                          Désactivé
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 font-mono mt-1 truncate">
                      Login: <b>@{loginId}</b>
                      {techAcc.id_zone ? ` • Zone: ${techAcc.id_zone}` : ''}
                    </div>
                  </div>

                  {isActive && switchSessionToUser && (
                    <button
                      type="button"
                      onClick={() =>
                        setVaultModal({
                          isOpen: true,
                          mode: 'switch_session',
                          targetUsername: loginId,
                          targetDisplayName: `${techAcc.personnelName || loginId} (${code})`,
                          newPassword: '',
                          masterPin: '',
                          submitting: false,
                        })
                      }
                      className={SETTINGS_BUTTON_STYLES.secondary}
                      title="Tester la vue de ce technicien (Validation par Code d'Activation Local)"
                    >
                      Basculer
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-6 rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 border border-dashed border-slate-200 dark:border-slate-700 text-center space-y-2">
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Aucun compte de connexion technicien configuré (Mode Usine Vide ou accès non activés).
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Ouvrez <b>Équipe &amp; Utilisateurs</b> et cliquez sur l&apos;icône clé d&apos;un
              technicien pour activer son compte individuel.
            </p>
          </div>
        )}
      </SettingsSectionCard>

      {/* Vault Cryptographic Action Modal */}
      {vaultModal.isOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeVaultModal();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') closeVaultModal();
          }}
        >
          <div
            ref={vaultDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={vaultTitleId}
            tabIndex={-1}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-700 shadow-2xl w-full max-w-md overflow-hidden focus:outline-none"
          >
            <div
              className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
                vaultModal.mode === 'reset_vault'
                  ? 'bg-rose-50/50 dark:bg-rose-950/40 border-rose-100 dark:border-rose-900/60'
                  : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 text-slate-900 dark:text-slate-100'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
                  <Lock
                    className={`w-4 h-4 shrink-0 ${
                      vaultModal.mode === 'reset_vault'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-sky-700 dark:text-sky-400'
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <h4
                    id={vaultTitleId}
                    className={`text-sm font-extrabold truncate ${
                      vaultModal.mode === 'reset_vault'
                        ? 'text-rose-950 dark:text-rose-100'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {vaultModal.mode === 'change_password' &&
                      `Modifier le mot de passe (@${vaultModal.targetUsername})`}
                    {vaultModal.mode === 'switch_session' &&
                      "Basculement de Session Sécurisé (Code Local)"}
                    {vaultModal.mode === 'reset_vault' &&
                      "Réinitialiser le Coffre-Fort & le Code d'Activation"}
                  </h4>
                  <p
                    className={`text-[11px] ${
                      vaultModal.mode === 'reset_vault'
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Autorisation par Code d&apos;Activation Local (PBKDF2-SHA256)
                  </p>
                </div>
              </div>
              <Action3DButton
                variant="circle"
                color={vaultModal.mode === 'reset_vault' ? 'rose' : 'slate'}
                icon={X}
                onClick={closeVaultModal}
                title="Fermer"
                ariaLabel="Fermer"
                className="!w-8 !h-8"
              />
            </div>

            <form onSubmit={handleConfirmVaultModal} className="p-5 space-y-4">
              {vaultModal.mode === 'switch_session' && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100">
                  Vous allez basculer votre session active vers{' '}
                  <b className="font-mono text-sky-800 dark:text-sky-400">{vaultModal.targetDisplayName}</b>.
                </div>
              )}

              {vaultModal.mode === 'reset_vault' && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
                  <b>Attention :</b> Cette action réinitialise le coffre-fort chiffré, révoque la
                  licence locale et rétablit tous les comptes système aux valeurs d&apos;usine.
                </div>
              )}

              {vaultModal.mode === 'change_password' && (
                <div>
                  <label htmlFor={`${vaultIdPrefix}-new-pass`} className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nouveau mot de passe (min. 8 caractères, lettre + chiffre, distinct de la licence)
                  </label>
                  <input
                    id={`${vaultIdPrefix}-new-pass`}
                    type="password"
                    required
                    minLength={8}
                    autoFocus
                    value={vaultModal.newPassword}
                    onChange={(e) =>
                      setVaultModal((prev) => ({ ...prev, newPassword: e.target.value }))
                    }
                    placeholder="Saisir le nouveau mot de passe..."
                    className={`${SETTINGS_INPUT_CLASS} font-mono font-bold`}
                  />
                </div>
              )}

              <div>
                <label htmlFor={`${vaultIdPrefix}-master-pin`} className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Code d&apos;Activation Local requis pour autoriser l&apos;opération
                </label>
                <input
                  id={`${vaultIdPrefix}-master-pin`}
                  type="password"
                  required
                  autoFocus={vaultModal.mode !== 'change_password'}
                  value={vaultModal.masterPin}
                  onChange={(e) =>
                    setVaultModal((prev) => ({
                      ...prev,
                      masterPin: e.target.value,
                    }))
                  }
                  placeholder="Saisir le code d'activation local actuel..."
                  className={`${SETTINGS_INPUT_CLASS} font-mono font-bold`}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={closeVaultModal}
                  disabled={vaultModal.submitting}
                  className={SETTINGS_BUTTON_STYLES.secondary}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={vaultModal.submitting}
                  className={
                    vaultModal.mode === 'reset_vault'
                      ? SETTINGS_BUTTON_STYLES.danger
                      : SETTINGS_BUTTON_STYLES.primary
                  }
                >
                  {vaultModal.submitting ? 'Validation...' : 'Confirmer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
