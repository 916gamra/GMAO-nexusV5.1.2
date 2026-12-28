import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  Key,
  KeyRound,
  ArrowRight,
  AlertTriangle,
  User,
  Eye,
  EyeOff,
  CheckCircle2,
  LogIn,
  Users,
  Wrench,
  Package,
  MapPin,
  FileKey,
  Lock,
  Building2,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { SecurityService } from '../../../core/security/SecurityService';
import {
  LicenseGateService,
  validateLicenseKeyPolicy,
} from '../../../core/security/LicenseGateService';
import { validatePasswordPolicy } from '../../../core/security/AuthService';
import {
  applyWorkspacePreset,
  useWorkspaceProfile,
} from '../../../core/workspace/workspaceProfile';
import FactoryResetDualKeyModal from '../../components/auth/FactoryResetDualKeyModal';
import { APP_VERSION } from '../../../config/appVersion';
import NexusBrandIcon from '../../components/common/icons/NexusBrandIcon';

const ROLE_TILES = [
  {
    role: 'ADMIN',
    label: 'Administrateur',
    subLabel: 'Supervision & Sécurité',
    icon: ShieldCheck,
    activeClass: 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20 text-emerald-950',
    iconClass: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  {
    role: 'RESPONSABLE_MAINTENANCE',
    label: 'Resp. Maintenance',
    subLabel: 'Validation & Pilotage',
    icon: Users,
    activeClass: 'border-purple-600 bg-purple-50/70 ring-2 ring-purple-500/20 text-purple-950',
    iconClass: 'bg-purple-100 text-purple-700 border-purple-200',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
  },
  {
    role: 'TECHNICIEN',
    label: 'Technicien',
    subLabel: 'PM, Pannes & PDR',
    icon: Wrench,
    activeClass: 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20 text-blue-950',
    iconClass: 'bg-blue-100 text-blue-700 border-blue-200',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
  },
  {
    role: 'RESPONSABLE_MAGASIN',
    label: 'Magasin / RMG',
    subLabel: 'Stock & Mouvements',
    icon: Package,
    activeClass: 'border-amber-600 bg-amber-50/70 ring-2 ring-amber-500/20 text-amber-950',
    iconClass: 'bg-amber-100 text-amber-700 border-amber-200',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  {
    role: 'OPERATEUR',
    label: 'Opérateur',
    subLabel: 'Signalement DI',
    icon: User,
    activeClass: 'border-cyan-600 bg-cyan-50/70 ring-2 ring-cyan-500/20 text-cyan-950',
    iconClass: 'bg-cyan-100 text-cyan-700 border-cyan-200',
    badgeClass: 'bg-cyan-100 text-cyan-800 border-cyan-200',
  },
  {
    role: 'VIEWER',
    label: 'Observateur',
    subLabel: 'Consultation & KPIs',
    icon: Eye,
    activeClass: 'border-slate-600 bg-slate-100/80 ring-2 ring-slate-500/20 text-slate-950',
    iconClass: 'bg-slate-100 text-slate-700 border-slate-200',
    badgeClass: 'bg-slate-200 text-slate-800 border-slate-300',
  },
];

type PortalTab = 'signin' | 'license';
type SelectablePreset = 'TEAM_FULL' | 'SOLO_EXPERT';

export default function LoginScreen() {
  const {
    login,
    getAvailableAccounts,
    isPinConfigured,
    isLicenseActive,
    licenseRecord,
    rememberedLicenseKey,
    setRememberedLicenseKey,
    activateLicenseAndAdmin,
    authorizedFactoryReset,
    getCurrentSessionUser,
  } = useAuth();

  const workspaceProfile = useWorkspaceProfile();
  const isSoloWorkspace = workspaceProfile.preset === 'SOLO_EXPERT';

  // Check if returning from a Quick Screen Lock to pre-select the locked operator's account
  const lockedAccountInit = useMemo(() => {
    try {
      const locked = SecurityService.getSessionSecure('gmao_screen_locked_account');
      if (locked) {
        SecurityService.removeSecure('gmao_screen_locked_account');
        return typeof locked === 'string' ? JSON.parse(locked) : locked;
      }
    } catch {
      // ignore
    }
    return null;
  }, []);

  const isSystemActivated = Boolean(
    isLicenseActive || (isPinConfigured ? isPinConfigured() : false)
  );

  // Portal Navigation & Decongestion State
  const [activePortalTab, setActivePortalTab] = useState<PortalTab>('signin');
  const [isLicenseInlineExpanded, setIsLicenseInlineExpanded] = useState<boolean>(
    () => !rememberedLicenseKey
  );
  const [showAllTeamAccounts, setShowAllTeamAccounts] = useState<boolean>(() => {
    if (lockedAccountInit?.role && lockedAccountInit.role !== 'ADMIN') {
      return true;
    }
    return !isSoloWorkspace;
  });
  const [desiredAdminPreset, setDesiredAdminPreset] = useState<SelectablePreset>(() =>
    isSoloWorkspace ? 'SOLO_EXPERT' : 'TEAM_FULL'
  );
  const [isFactoryResetModalOpen, setIsFactoryResetModalOpen] = useState(false);

  // Dual-Key Login State (Key 1: Local Activation Code + Key 2: Account Password)
  const [selectedRole, setSelectedRole] = useState(() =>
    isSoloWorkspace && !lockedAccountInit?.role ? 'ADMIN' : lockedAccountInit?.role || 'ADMIN'
  );
  const [selectedUserKey, setSelectedUserKey] = useState(
    () => lockedAccountInit?.username || 'admin'
  );
  const [username, setUsername] = useState(() => lockedAccountInit?.username || 'admin');
  const [licenseKey, setLicenseKey] = useState(() => rememberedLicenseKey || '');
  const [rememberLicenseOnDevice, setRememberLicenseOnDevice] = useState(() =>
    Boolean(rememberedLicenseKey)
  );
  const [password, setPassword] = useState('');
  const [showLicenseKey, setShowLicenseKey] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // First-Run Activation Wizard State (when !isSystemActivated)
  const [setupLicenseKey, setSetupLicenseKey] = useState('');
  const [setupLicenseConfirm, setSetupLicenseConfirm] = useState('');
  const [setupOrganization, setSetupOrganization] = useState('Atelier Industriel Nexus');
  const [setupAdminPassword, setSetupAdminPassword] = useState('');
  const [setupAdminConfirm, setSetupAdminConfirm] = useState('');
  const [setupRememberLicense, setSetupRememberLicense] = useState(false);
  const [setupWorkspacePreset, setSetupWorkspacePreset] = useState<SelectablePreset>('TEAM_FULL');

  const licenseFileInputRef = useRef<HTMLInputElement | null>(null);
  const setupLicenseFileInputRef = useRef<HTMLInputElement | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(() => {
    try {
      const idleMsg = SecurityService.getSessionSecure('gmao_session_idle_expired');
      if (idleMsg) {
        SecurityService.removeSecure('gmao_session_idle_expired');
        return typeof idleMsg === 'string' ? idleMsg : String(idleMsg);
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Sync remembered license key if updated externally (auto-collapses inline Clé 1 bar)
  useEffect(() => {
    if (rememberedLicenseKey && !licenseKey) {
      setLicenseKey(rememberedLicenseKey);
      setRememberLicenseOnDevice(true);
      setIsLicenseInlineExpanded(false);
    }
  }, [rememberedLicenseKey, licenseKey]);

  // Keep desiredAdminPreset & focused view aligned when persisted workspace profile changes
  useEffect(() => {
    const preset: SelectablePreset = isSoloWorkspace ? 'SOLO_EXPERT' : 'TEAM_FULL';
    setDesiredAdminPreset(preset);
    if (isSoloWorkspace) {
      setShowAllTeamAccounts(false);
      setSelectedRole('ADMIN');
      setSelectedUserKey('admin');
      setUsername('admin');
    }
  }, [isSoloWorkspace]);

  // Active accounts from unified AuthService / AuthContext SSOT
  const accounts = useMemo(() => {
    const raw = getAvailableAccounts ? getAvailableAccounts(false) : [];
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.filter((a) => a.isActive !== false);
    }
    return [
      {
        id: 'admin',
        code: 'admin',
        username: 'admin',
        name: 'Administrateur',
        role: 'ADMIN',
        titleFr: 'Administrateur Système',
        avatar: 'AD',
        badgeColor: 'emerald',
        isActive: true,
      },
      {
        id: 'magasinier',
        code: 'magasinier',
        username: 'magasinier',
        name: 'Responsable Magasin',
        role: 'RESPONSABLE_MAGASIN',
        titleFr: 'Responsable Magasin (RMG)',
        avatar: 'RM',
        badgeColor: 'amber',
        isActive: true,
      },
      {
        id: 'viewer',
        code: 'viewer',
        username: 'viewer',
        name: 'Observateur',
        role: 'VIEWER',
        titleFr: 'Observateur',
        avatar: 'OB',
        badgeColor: 'slate',
        isActive: true,
      },
    ];
  }, [getAvailableAccounts]);

  const adminAccount = useMemo(
    () =>
      accounts.find(
        (acc) =>
          String(acc.username || '').toLowerCase() === 'admin' || acc.role === 'ADMIN'
      ) || accounts[0],
    [accounts]
  );

  const isSoloFocusedView = isSoloWorkspace && !showAllTeamAccounts;

  // Accounts filtered by currently selected Role Tile
  const roleAccounts = useMemo(() => {
    return accounts.filter((acc) => acc.role === selectedRole);
  }, [accounts, selectedRole]);

  // Currently selected account object
  const selectedAccount = useMemo(() => {
    if (isSoloFocusedView) {
      return adminAccount || null;
    }
    return (
      accounts.find(
        (acc) =>
          acc.username === selectedUserKey ||
          acc.code === selectedUserKey ||
          acc.username?.toLowerCase() === username?.trim().toLowerCase() ||
          acc.code?.toLowerCase() === username?.trim().toLowerCase()
      ) || null
    );
  }, [accounts, adminAccount, isSoloFocusedView, selectedUserKey, username]);

  const isAdminSelected =
    selectedAccount?.role === 'ADMIN' || username.trim().toLowerCase() === 'admin';

  // Keep selected account in sync when switching Role Tile (in team selector view)
  useEffect(() => {
    if (isSoloFocusedView) {
      const targetUsername = adminAccount?.username || 'admin';
      setSelectedUserKey(targetUsername);
      setUsername(targetUsername);
      return;
    }
    const matching = accounts.filter((acc) => acc.role === selectedRole);
    if (matching.length > 0) {
      const stillValid = matching.find(
        (a) => a.username === selectedUserKey || a.code === selectedUserKey
      );
      const target = stillValid || matching[0];
      setSelectedUserKey(target.username);
      setUsername(target.username);
    } else {
      setSelectedUserKey('');
      setUsername('');
    }
  }, [selectedRole, accounts, isSoloFocusedView, adminAccount]);

  // Current session user (if previously logged in or active in storage)
  const currentSession = useMemo(() => {
    return getCurrentSessionUser ? getCurrentSessionUser() : null;
  }, [getCurrentSessionUser]);

  // Live validation checks for First-Run Activation Wizard
  const activationChecks = useMemo(() => {
    let licenseValid = false;
    try {
      validateLicenseKeyPolicy(setupLicenseKey);
      licenseValid = true;
    } catch {
      licenseValid = false;
    }
    const licenseConfirmed =
      licenseValid && setupLicenseKey.trim() === setupLicenseConfirm.trim();

    let adminPassValid = false;
    try {
      validatePasswordPolicy(setupAdminPassword);
      adminPassValid = true;
    } catch {
      adminPassValid = false;
    }
    const adminPassConfirmed =
      adminPassValid && setupAdminPassword.trim() === setupAdminConfirm.trim();

    const secretsSeparated =
      Boolean(setupLicenseKey.trim()) &&
      Boolean(setupAdminPassword.trim()) &&
      setupLicenseKey.trim().toLowerCase() !== setupAdminPassword.trim().toLowerCase();

    return {
      licenseValid,
      licenseConfirmed,
      adminPassValid,
      adminPassConfirmed,
      secretsSeparated,
      allValid: licenseConfirmed && adminPassConfirmed && secretsSeparated,
    };
  }, [setupLicenseKey, setupLicenseConfirm, setupAdminPassword, setupAdminConfirm]);

  const handleSelectRole = (role: string) => {
    setSelectedRole(role);
    setPassword('');
    setErrorMsg(null);
  };

  const handleSelectAccount = (acc: any) => {
    if (acc.role && acc.role !== selectedRole) {
      setSelectedRole(acc.role);
    }
    setSelectedUserKey(acc.username);
    setUsername(acc.username);
    setPassword('');
    setErrorMsg(null);
  };

  // Load .lic / .json file into Login or Setup form
  const handleLicenseFileImport = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'login' | 'setup'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      const parsed = LicenseGateService.parseLicenseFilePayload(content);
      setErrorMsg(null);
      if (target === 'setup') {
        setSetupLicenseKey(parsed.licenseKey);
        setSetupLicenseConfirm(parsed.licenseKey);
        if (parsed.organizationLabel) {
          setSetupOrganization(parsed.organizationLabel);
        }
        setSuccessMsg(`Fichier d'activation "${file.name}" chargé avec succès.`);
      } else {
        setLicenseKey(parsed.licenseKey);
        setIsLicenseInlineExpanded(false);
        setActivePortalTab('signin');
        setSuccessMsg(`Clé 1 importée depuis "${file.name}" et prête pour la connexion.`);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Fichier d'activation invalide.");
    }
  };

  // First-Run Activation: Local Activation Code + Independent Admin Password + Initial Workspace Mode
  const handleFirstRunActivation = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanLic = setupLicenseKey.trim();
    const cleanLicConfirm = setupLicenseConfirm.trim();
    const cleanAdminPass = setupAdminPassword.trim();
    const cleanAdminConfirm = setupAdminConfirm.trim();

    if (cleanLic !== cleanLicConfirm) {
      setErrorMsg("La confirmation du code d'activation local ne correspond pas.");
      return;
    }
    if (cleanAdminPass !== cleanAdminConfirm) {
      setErrorMsg('La confirmation du mot de passe Administrateur ne correspond pas.');
      return;
    }

    setIsLoading(true);
    try {
      await activateLicenseAndAdmin({
        licenseKey: cleanLic,
        adminPassword: cleanAdminPass,
        organizationLabel: setupOrganization.trim() || 'Atelier Industriel Nexus',
        rememberLicenseOnDevice: setupRememberLicense,
      });

      // Apply selected initial workspace mode strictly after activation succeeds
      applyWorkspacePreset(setupWorkspacePreset);
      setDesiredAdminPreset(setupWorkspacePreset);
      setShowAllTeamAccounts(setupWorkspacePreset === 'TEAM_FULL');

      setLicenseKey(setupRememberLicense ? cleanLic : '');
      setRememberLicenseOnDevice(setupRememberLicense);
      setIsLicenseInlineExpanded(!setupRememberLicense);
      setSetupLicenseKey('');
      setSetupLicenseConfirm('');
      setSetupAdminPassword('');
      setSetupAdminConfirm('');
      setSuccessMsg(
        setupWorkspacePreset === 'SOLO_EXPERT'
          ? 'Poste activé en mode Solo Expert avec deux secrets distincts. Connectez-vous maintenant.'
          : "Code d'activation local configuré et compte Administrateur (@admin) initialisé avec deux secrets distincts. Connectez-vous maintenant."
      );
    } catch (err: any) {
      setErrorMsg(err?.message || "Échec de l'activation initiale.");
    } finally {
      setIsLoading(false);
    }
  };

  // Dual-Key AND Login: [Clé 1] AND [Compte] AND [Clé 2]
  const handleDualKeyLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanUser = (isSoloFocusedView ? adminAccount?.username || 'admin' : username).trim();
    const cleanLic = licenseKey.trim();
    const cleanPass = password;

    if (!cleanLic) {
      setIsLicenseInlineExpanded(true);
      setActivePortalTab('signin');
      setErrorMsg(
        "Authentification à double clé (AND) : veuillez saisir la Clé 1 (Code d'activation local)."
      );
      return;
    }
    if (!cleanUser) {
      setErrorMsg('Veuillez sélectionner un compte actif pour ce rôle avant de vous connecter.');
      return;
    }
    if (!cleanPass) {
      setErrorMsg('Veuillez saisir le mot de passe du compte sélectionné.');
      return;
    }

    setIsLoading(true);
    try {
      const loggedInUser = await login(cleanUser, cleanPass, cleanLic);
      if (setRememberedLicenseKey) {
        setRememberedLicenseKey(cleanLic, rememberLicenseOnDevice);
      }
      // Fail-Closed: apply Admin's chosen workspace preset ONLY after Dual-Key authentication succeeded
      if (
        loggedInUser &&
        String(loggedInUser.role || '').toUpperCase() === 'ADMIN' &&
        desiredAdminPreset !== workspaceProfile.preset
      ) {
        applyWorkspacePreset(desiredAdminPreset);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Échec de connexion');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmFactoryReset = async (params: {
    licenseKey?: string;
    adminPassword?: string;
    confirmationWord?: string;
  }) => {
    if (!authorizedFactoryReset) {
      throw new Error('Service de réinitialisation indisponible.');
    }
    await authorizedFactoryReset(params);
    setIsFactoryResetModalOpen(false);
    if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
      window.location.reload();
    }
  };

  const getBadgeClass = (role: string) => {
    switch (role) {
      case 'ADMIN':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'RESPONSABLE_MAINTENANCE':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      case 'RESPONSABLE_MAGASIN':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'TECHNICIEN':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'OPERATEUR':
        return 'bg-cyan-50 text-cyan-700 border-cyan-200';
      default:
        return 'bg-slate-100 text-slate-600 border-slate-200';
    }
  };

  const hasLicenseKeyReady = Boolean(licenseKey.trim());

  return (
    <div className="min-h-screen w-full bg-slate-100 text-slate-800 flex items-center justify-center p-3 sm:p-6 font-sans relative overflow-hidden select-none">
      {/* Background Subtle Grid & Ambient Tones */}
      <div className="absolute inset-0 opacity-[0.035] pointer-events-none bg-[radial-gradient(var(--color-accent-600)_1px,transparent_1px)] [background-size:20px_20px]" />
      <div
        className="absolute -top-32 -right-32 w-96 h-96 rounded-full blur-3xl pointer-events-none opacity-15"
        style={{ background: 'var(--color-accent-500)' }}
      />
      <div
        className="absolute -bottom-32 -left-32 w-96 h-96 rounded-full blur-3xl pointer-events-none opacity-10"
        style={{ background: 'var(--color-accent-700)' }}
      />

      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-3xl shadow-2xl overflow-hidden z-10 flex flex-col my-4">
        {/* Top Header Banner */}
        <div
          className="p-5 sm:p-6 text-white text-center relative shadow-xs"
          style={{
            background:
              'linear-gradient(135deg, var(--color-accent-800) 0%, var(--color-accent-700) 52%, var(--color-accent-950) 100%)',
          }}
        >
          <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
            <div className="flex items-center gap-2 bg-white/12 border border-white/25 pl-1.5 pr-3 py-1 rounded-full backdrop-blur-xs">
              <NexusBrandIcon size="sm" variant="nexus-blue" className="!w-5 !h-5" />
              <span className="text-[11px] font-mono font-bold text-white tracking-wide">
                GMAO/EAM Nexus
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {isSystemActivated && isSoloWorkspace && (
                <span
                  data-testid="login-header-solo-badge"
                  className="bg-sky-400/20 border border-sky-200/40 px-2.5 py-1 rounded-full flex items-center gap-1 text-[10px] font-mono font-bold text-sky-50"
                >
                  <Wrench className="w-3 h-3 text-sky-200" />
                  <span>SOLO EXPERT</span>
                </span>
              )}
              <div className="bg-white/15 border border-white/20 px-3 py-1 rounded-full flex items-center gap-1.5 backdrop-blur-xs">
                <ShieldCheck className="w-3.5 h-3.5 text-white/90" />
                <span className="text-[10px] font-mono font-bold text-white">
                  {isSystemActivated && licenseRecord?.licenseKeyId
                    ? `Double Clé • ${licenseRecord.licenseKeyId}`
                    : 'Activation Poste (AND)'}
                </span>
              </div>
            </div>
          </div>

          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white mt-2">
            {!isSystemActivated
              ? 'Activation Initiale du Poste & Administrateur'
              : isSoloFocusedView
                ? 'Accès Poste Solo Expert'
                : 'Portail de Connexion Sécurisé'}
          </h2>
          <p className="text-xs text-emerald-100 font-medium mt-0.5 max-w-md mx-auto">
            {!isSystemActivated
              ? "Définissez votre Code d'Activation Local (Clé 1) et un Mot de Passe @admin (Clé 2) distincts"
              : isSoloFocusedView
                ? 'Mode Ingénieur Maintenance Autonome • Double Clé cryptographique (AND)'
                : 'Authentification industrielle à Double Clé (Code Local AND Compte actif)'}
          </p>
        </div>

        {/* Current / Previous Active Session Card */}
        {isSystemActivated && currentSession && (
          <div className="bg-slate-50 border-b border-slate-200 p-3.5 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <div className="relative">
                <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white font-bold text-xs flex items-center justify-center shadow-xs">
                  {currentSession.avatar || 'US'}
                </div>
                <span className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-500 rounded-full ring-2 ring-white" />
              </div>
              <div className="text-left min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-slate-800 truncate">
                    {currentSession.name || currentSession.username}
                  </span>
                  {currentSession.personnelId && (
                    <span className="text-[9.5px] font-mono font-bold px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200">
                      {currentSession.personnelId}
                    </span>
                  )}
                  <span
                    className={`text-[9.5px] px-1.5 py-0.2 rounded font-bold border ${getBadgeClass(
                      currentSession.role
                    )}`}
                  >
                    {currentSession.titleFr || currentSession.role}
                  </span>
                </div>
                <div className="text-[10.5px] text-slate-500 font-mono">
                  Session mémorisée sur ce poste
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (currentSession.role && currentSession.role !== 'ADMIN') {
                  setShowAllTeamAccounts(true);
                }
                if (currentSession.role) {
                  setSelectedRole(currentSession.role);
                }
                setSelectedUserKey(currentSession.username || 'admin');
                setUsername(currentSession.username || 'admin');
                setActivePortalTab('signin');
                setErrorMsg(null);
              }}
              className="w-full sm:w-auto px-3.5 py-1.5 text-xs font-bold text-emerald-800 hover:text-emerald-900 bg-white hover:bg-emerald-50 border border-emerald-300 rounded-xl transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <LogIn className="w-3.5 h-3.5 text-emerald-700" />
              <span>Choisir ce compte</span>
            </button>
          </div>
        )}

        {/* Content Body */}
        <div className="p-5 sm:p-6 space-y-4 bg-white">
          {/* Error Message Box */}
          {errorMsg && (
            <div
              id="login-error-box"
              className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-rose-700 text-xs animate-shake"
            >
              <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <div className="font-medium leading-relaxed">{errorMsg}</div>
            </div>
          )}

          {/* Success Message Box */}
          {successMsg && (
            <div
              id="login-success-box"
              className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-emerald-800 text-xs"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="font-medium leading-relaxed">{successMsg}</div>
            </div>
          )}

          {!isSystemActivated ? (
            /* =====================================================================
             * FIRST-RUN ACTIVATION WIZARD (Clé 1 + Clé 2 @admin + Workspace Mode)
             * ===================================================================== */
            <form onSubmit={handleFirstRunActivation} className="space-y-4">
              <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs text-emerald-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    <span>Initialisation Double Secret (Clé 1 AND Clé 2)</span>
                  </span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                    PBKDF2 600k
                  </span>
                </div>
                <p className="text-[11px] text-emerald-800 leading-relaxed">
                  Définissez votre <b>Code d&apos;Activation Local</b> (6+ car.) et un{' '}
                  <b>Mot de passe @admin</b> strictement différent.
                </p>
              </div>

              {/* Hidden file input for .lic / .json in Setup */}
              <input
                ref={setupLicenseFileInputRef}
                type="file"
                accept=".lic,.json,.txt"
                onChange={(e) => handleLicenseFileImport(e, 'setup')}
                className="hidden"
              />

              {/* Initial Operating Mode Choice */}
              <div data-testid="setup-workspace-mode-picker">
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider font-mono mb-1.5">
                  Mode d&apos;exploitation initial
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="setup-mode-team-full"
                    onClick={() => setSetupWorkspacePreset('TEAM_FULL')}
                    className={`p-2.5 rounded-xl border text-left transition flex items-start gap-2.5 cursor-pointer ${
                      setupWorkspacePreset === 'TEAM_FULL'
                        ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
                      <Users className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900">Équipe Complète</div>
                      <div className="text-[10px] text-slate-500 leading-snug">
                        Multi-rôles, Maker-Checker, Stock &amp; Finance
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    data-testid="setup-mode-solo-expert"
                    onClick={() => setSetupWorkspacePreset('SOLO_EXPERT')}
                    className={`p-2.5 rounded-xl border text-left transition flex items-start gap-2.5 cursor-pointer ${
                      setupWorkspacePreset === 'SOLO_EXPERT'
                        ? 'border-sky-600 bg-sky-50/70 ring-2 ring-sky-500/20'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 border border-sky-200 flex items-center justify-center shrink-0">
                      <Wrench className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900">Solo Expert</div>
                      <div className="text-[10px] text-slate-500 leading-snug">
                        Ingénieur autonome, exécution directe sans surcharge
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Organization Label */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider font-mono mb-1">
                  Atelier / Organisation (Poste)
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                  <input
                    id="input-setup-organization"
                    type="text"
                    value={setupOrganization}
                    onChange={(e) => setSetupOrganization(e.target.value)}
                    placeholder="Ex: Atelier Industriel Nexus"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-4 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-accent-main focus:bg-white"
                  />
                </div>
              </div>

              {/* Secret 1: Local Activation Code */}
              <div className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-800 uppercase font-mono flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-accent-main" />
                    <span>Clé 1 : Code d&apos;Activation Local</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setupLicenseFileInputRef.current?.click()}
                    className="text-[10.5px] font-bold text-accent-main hover:opacity-90 bg-white border border-accent-subtle px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer shadow-2xs"
                  >
                    <FileKey className="w-3 h-3" />
                    <span>Charger .lic / .json</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="relative">
                    <input
                      id="input-setup-license-key"
                      type={showLicenseKey ? 'text' : 'password'}
                      value={setupLicenseKey}
                      onChange={(e) => {
                        setSetupLicenseKey(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="Code d'activation (ex: NXS-2026-9981)"
                      className="w-full bg-white border border-slate-300 rounded-xl pl-3.5 pr-9 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-accent-main"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLicenseKey(!showLicenseKey)}
                      aria-label={showLicenseKey ? 'Masquer la Clé 1' : 'Afficher la Clé 1'}
                      className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      tabIndex={-1}
                    >
                      {showLicenseKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <div>
                    <input
                      id="input-setup-license-confirm"
                      type={showLicenseKey ? 'text' : 'password'}
                      value={setupLicenseConfirm}
                      onChange={(e) => {
                        setSetupLicenseConfirm(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="Confirmer la Clé 1..."
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>
              </div>

              {/* Secret 2: Independent Admin Password */}
              <div className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-800 uppercase font-mono flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-sky-700" />
                    <span>Clé 2 : Mot de Passe Administrateur (@admin)</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    Min. 8 car. (lettre + chiffre)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="relative">
                    <input
                      id="input-setup-admin-password"
                      type={showPassword ? 'text' : 'password'}
                      value={setupAdminPassword}
                      onChange={(e) => {
                        setSetupAdminPassword(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="Mot de passe @admin..."
                      className="w-full bg-white border border-slate-300 rounded-xl pl-3.5 pr-9 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Masquer le mot de passe @admin' : 'Afficher le mot de passe @admin'}
                      className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <div>
                    <input
                      id="input-setup-admin-password-confirm"
                      type={showPassword ? 'text' : 'password'}
                      value={setupAdminConfirm}
                      onChange={(e) => {
                        setSetupAdminConfirm(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="Confirmer mot de passe @admin..."
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>
              </div>

              {/* Live Security Invariant Checklist */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-1.5">
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activationChecks.licenseConfirmed ? 'text-emerald-600' : 'text-slate-300'
                    }`}
                  />
                  <span
                    className={
                      activationChecks.licenseConfirmed
                        ? 'text-slate-800 font-semibold'
                        : 'text-slate-500'
                    }
                  >
                    Clé 1 valide et confirmée (PBKDF2 600k + sel d&apos;installation)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activationChecks.adminPassConfirmed ? 'text-emerald-600' : 'text-slate-300'
                    }`}
                  />
                  <span
                    className={
                      activationChecks.adminPassConfirmed
                        ? 'text-slate-800 font-semibold'
                        : 'text-slate-500'
                    }
                  >
                    Mot de passe @admin robuste (8+ caractères, lettre + chiffre) et confirmé
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activationChecks.secretsSeparated ? 'text-emerald-600' : 'text-slate-300'
                    }`}
                  />
                  <span
                    className={
                      activationChecks.secretsSeparated
                        ? 'text-slate-800 font-semibold'
                        : 'text-slate-500'
                    }
                  >
                    Séparation stricte : Clé 1 strictement différente de Clé 2 (@admin)
                  </span>
                </div>
              </div>

              {/* Optional Workshop Convenience Checkbox */}
              <label className="flex items-start gap-2.5 text-[11px] text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={setupRememberLicense}
                  onChange={(e) => setSetupRememberLicense(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>
                  Mémoriser la Clé 1 sur ce poste d&apos;atelier (option de confort — le mot de
                  passe du compte reste toujours exigé à chaque connexion).
                </span>
              </label>

              <button
                type="submit"
                id="btn-setup-pin"
                disabled={isLoading || !activationChecks.allValid}
                className="w-full bg-accent-main hover:bg-accent-hover text-white font-bold py-3 px-4 rounded-xl text-xs transition shadow-md hover:shadow-lg flex items-center justify-center gap-2 group cursor-pointer disabled:opacity-50"
              >
                <span>
                  {isLoading
                    ? 'Activation cryptographique en cours...'
                    : 'Activer le Poste & Initialiser @admin'}
                </span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>
            </form>
          ) : (
            /* =====================================================================
             * UNIFIED DUAL-KEY `AND` LOGIN PORTAL
             * Decongested 2-Tab Architecture: [Connexion] | [Clé 1 & Poste]
             * ===================================================================== */
            <div className="space-y-4">
              {/* Hidden file input for .lic / .json in Login */}
              <input
                ref={licenseFileInputRef}
                type="file"
                accept=".lic,.json,.txt"
                onChange={(e) => handleLicenseFileImport(e, 'login')}
                className="hidden"
              />

              {/* Clean Portal Mode Tabs */}
              <div
                data-testid="login-portal-tabs"
                className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200/80 gap-1"
              >
                <button
                  type="button"
                  data-testid="login-tab-signin"
                  onClick={() => setActivePortalTab('signin')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    activePortalTab === 'signin'
                      ? 'bg-white text-emerald-900 shadow-xs border border-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Connexion</span>
                </button>

                <button
                  type="button"
                  data-testid="login-tab-license"
                  onClick={() => setActivePortalTab('license')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    activePortalTab === 'license'
                      ? 'bg-white text-emerald-900 shadow-xs border border-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Clé 1 &amp; Poste</span>
                  <span
                    className={`w-2 h-2 rounded-full ${
                      hasLicenseKeyReady ? 'bg-emerald-500' : 'bg-amber-400'
                    }`}
                  />
                </button>
              </div>

              {activePortalTab === 'license' ? (
                /* -------------------------------------------------------------------
                 * TAB 2: DEDICATED CLÉ 1 & WORKSTATION ACTIVATION PANEL
                 * ------------------------------------------------------------------- */
                <div
                  data-testid="login-license-tab-panel"
                  className="space-y-4 p-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/30"
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div>
                      <h3 className="text-xs font-black text-emerald-950 uppercase tracking-wider font-mono flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4 text-emerald-700" />
                        <span>Clé 1 — Code d&apos;Activation Local</span>
                      </h3>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        {licenseRecord?.organizationLabel || 'Poste GMAO activé'}
                      </p>
                    </div>
                    {licenseRecord?.licenseKeyId && (
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-200">
                        {licenseRecord.licenseKeyId}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="input-login-license-key-tab"
                        className="text-[11px] font-bold text-slate-700 font-mono uppercase"
                      >
                        Saisir ou modifier la Clé 1
                      </label>
                      <button
                        type="button"
                        onClick={() => licenseFileInputRef.current?.click()}
                        className="text-[10.5px] font-bold text-emerald-800 hover:text-emerald-950 bg-white border border-emerald-300 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer shadow-2xs"
                      >
                        <FileKey className="w-3.5 h-3.5" />
                        <span>Importer .lic / .json</span>
                      </button>
                    </div>

                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-emerald-600 absolute left-3.5 top-3" />
                      <input
                        id="input-login-license-key-tab"
                        data-testid="input-login-license-key-tab"
                        type={showLicenseKey ? 'text' : 'password'}
                        value={licenseKey}
                        onChange={(e) => {
                          setLicenseKey(e.target.value);
                          if (errorMsg) setErrorMsg(null);
                        }}
                        placeholder="Code d'activation local du poste..."
                        className="w-full bg-white border border-emerald-300 rounded-xl pl-10 pr-10 py-2.5 text-xs font-mono text-slate-900 tracking-wider focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLicenseKey(!showLicenseKey)}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                        tabIndex={-1}
                      >
                        {showLicenseKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 text-[11px] text-slate-600 cursor-pointer bg-white/80 p-3 rounded-xl border border-slate-200/80">
                    <input
                      id="checkbox-remember-license"
                      type="checkbox"
                      checked={rememberLicenseOnDevice}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setRememberLicenseOnDevice(next);
                        if (!next && setRememberedLicenseKey) {
                          setRememberedLicenseKey('', false);
                        } else if (next && licenseKey.trim() && setRememberedLicenseKey) {
                          setRememberedLicenseKey(licenseKey.trim(), true);
                        }
                      }}
                      className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span className="leading-relaxed">
                      <b>Mémoriser la Clé 1 sur ce poste d&apos;atelier</b> — masque automatiquement
                      ce champ lors des connexions quotidiennes (le mot de passe du compte reste
                      toujours exigé).
                    </span>
                  </label>

                  <button
                    type="button"
                    data-testid="btn-license-tab-done"
                    onClick={() => {
                      if (licenseKey.trim()) {
                        setIsLicenseInlineExpanded(false);
                      }
                      setActivePortalTab('signin');
                    }}
                    className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-2.5 px-4 rounded-xl text-xs transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Continuer vers la Connexion</span>
                  </button>
                </div>
              ) : (
                /* -------------------------------------------------------------------
                 * TAB 1: CLEAN, FOCUSED SIGN-IN FLOW (ADAPTED TO SOLO_EXPERT & TEAM_FULL)
                 * ------------------------------------------------------------------- */
                <form onSubmit={handleDualKeyLogin} className="space-y-4">
                  {/* Compact Collapsible Clé 1 Status Strip */}
                  <div
                    data-testid="login-license-compact-bar"
                    className={`rounded-2xl border transition ${
                      hasLicenseKeyReady
                        ? 'border-emerald-200/80 bg-emerald-50/40'
                        : 'border-amber-200/90 bg-amber-50/40'
                    }`}
                  >
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        data-testid="btn-toggle-license-inline"
                        onClick={() => setIsLicenseInlineExpanded((v) => !v)}
                        className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <span
                          className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                            hasLicenseKeyReady
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {hasLicenseKeyReady ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <KeyRound className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5 truncate">
                            <span>Clé 1 : Code Local</span>
                            <span
                              className={`text-[9.5px] font-mono px-1.5 py-0.2 rounded-full border ${
                                hasLicenseKeyReady
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                  : 'bg-amber-100 text-amber-800 border-amber-200'
                              }`}
                            >
                              {hasLicenseKeyReady
                                ? rememberLicenseOnDevice
                                  ? 'Mémorisée'
                                  : 'Prête'
                                : 'Requise'}
                            </span>
                          </div>
                        </div>
                        {isLicenseInlineExpanded ? (
                          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                      </button>

                      <button
                        type="button"
                        data-testid="btn-open-license-tab-shortcut"
                        onClick={() => setActivePortalTab('license')}
                        className="text-[10px] font-bold text-slate-600 hover:text-emerald-800 bg-white border border-slate-200 hover:border-emerald-300 px-2 py-1 rounded-lg flex items-center gap-1 cursor-pointer shrink-0"
                        title="Importer un fichier .lic ou mémoriser la Clé 1 sur ce poste"
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        <span>Options / .lic</span>
                      </button>
                    </div>

                    {isLicenseInlineExpanded && (
                      <div className="px-3.5 pb-3 pt-0.5 space-y-2 border-t border-slate-200/50">
                        <div className="relative mt-2">
                          <KeyRound className="w-4 h-4 text-emerald-600 absolute left-3 top-2.5" />
                          <input
                            id="input-login-license-key"
                            data-testid="input-login-license-key"
                            type={showLicenseKey ? 'text' : 'password'}
                            value={licenseKey}
                            onChange={(e) => {
                              setLicenseKey(e.target.value);
                              if (errorMsg) setErrorMsg(null);
                            }}
                            placeholder="Saisir la Clé 1 (Code d'activation local)..."
                            className="w-full bg-white border border-slate-300 rounded-xl pl-9 pr-9 py-2 text-xs font-mono text-slate-900 tracking-wider focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition"
                          />
                          <button
                            type="button"
                            onClick={() => setShowLicenseKey(!showLicenseKey)}
                            aria-label={showLicenseKey ? 'Masquer la Clé 1' : 'Afficher la Clé 1'}
                            className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                            tabIndex={-1}
                          >
                            {showLicenseKey ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* ACCOUNT SELECTION: SOLO_EXPERT FOCUSED CARD vs TEAM_FULL MULTI-ROLE GRID */}
                  {isSoloFocusedView ? (
                    <div
                      data-testid="login-solo-expert-card"
                      className="p-4 rounded-2xl border border-sky-200/90 bg-gradient-to-br from-sky-50/70 via-white to-emerald-50/40 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-2xl bg-emerald-700 text-white font-black text-sm flex items-center justify-center shadow-xs shrink-0">
                            {adminAccount?.avatar || 'AD'}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-black text-slate-900 truncate">
                                {adminAccount?.name || 'Administrateur'}
                              </span>
                              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
                                Mode Solo Expert
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                              @{adminAccount?.username || 'admin'} • Exécution directe (SOLO_DIRECT)
                            </div>
                          </div>
                        </div>

                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 text-[11px]">
                        <span className="text-slate-500">
                          Accès direct sans surcharge multi-rôles
                        </span>
                        <button
                          type="button"
                          data-testid="btn-login-show-team-accounts"
                          onClick={() => setShowAllTeamAccounts(true)}
                          className="text-sky-700 hover:text-sky-900 font-bold underline underline-offset-2 cursor-pointer shrink-0"
                        >
                          Afficher les comptes Équipe
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider font-mono flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-slate-500" />
                          <span>Profil / Rôle</span>
                        </label>
                        <div className="flex items-center gap-2">
                          {isSoloWorkspace && (
                            <button
                              type="button"
                              data-testid="btn-login-back-solo"
                              onClick={() => {
                                setShowAllTeamAccounts(false);
                                setSelectedRole('ADMIN');
                                setSelectedUserKey(adminAccount?.username || 'admin');
                                setUsername(adminAccount?.username || 'admin');
                                setErrorMsg(null);
                              }}
                              className="text-[10.5px] font-bold text-sky-700 hover:text-sky-900 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-lg cursor-pointer"
                            >
                              Vue Solo Expert
                            </button>
                          )}
                          <span className="text-[10.5px] text-slate-400 font-mono">
                            {roleAccounts.length} actif(s)
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {ROLE_TILES.map((tile) => {
                          const IconComp = tile.icon;
                          const isSelected = selectedRole === tile.role;
                          const count = accounts.filter((a) => a.role === tile.role).length;
                          return (
                            <button
                              key={tile.role}
                              type="button"
                              onClick={() => handleSelectRole(tile.role)}
                              className={`p-2.5 rounded-2xl border text-left transition flex flex-col justify-between gap-1.5 cursor-pointer relative ${
                                isSelected
                                  ? tile.activeClass
                                  : 'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300'
                              }`}
                            >
                              <div className="flex items-center justify-between w-full">
                                <div
                                  className={`w-6 h-6 rounded-lg border flex items-center justify-center ${tile.iconClass}`}
                                >
                                  <IconComp className="w-3.5 h-3.5" />
                                </div>
                                <span
                                  className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full border ${tile.badgeClass}`}
                                  title={`${count} compte(s) actif(s)`}
                                >
                                  {count}
                                </span>
                              </div>

                              <div>
                                <div className="text-[11px] font-bold text-slate-900 truncate">
                                  {tile.label}
                                </div>
                                <div className="text-[9.5px] text-slate-500 truncate">
                                  {tile.subLabel}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Active Accounts under selected Role */}
                      {roleAccounts.length === 0 ? (
                        <div className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50/70 text-amber-900 text-xs space-y-1">
                          <div className="font-bold flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>Aucun compte actif pour ce rôle</span>
                          </div>
                          <p className="text-[11px] text-amber-800 leading-relaxed">
                            Connectez-vous en tant qu&apos;<b>Administrateur</b> puis activez
                            l&apos;accès dans <b>Utilisateurs &amp; Équipes</b>.
                          </p>
                        </div>
                      ) : (
                        <div
                          className={`grid gap-2 max-h-36 overflow-y-auto pr-0.5 ${
                            roleAccounts.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
                          }`}
                        >
                          {roleAccounts.map((acc) => {
                            const isSelected =
                              selectedUserKey === acc.username ||
                              username.trim().toLowerCase() === acc.username?.toLowerCase();
                            return (
                              <button
                                key={acc.id || acc.username}
                                type="button"
                                onClick={() => handleSelectAccount(acc)}
                                className={`p-2.5 rounded-2xl border text-left transition flex items-center justify-between gap-2.5 cursor-pointer ${
                                  isSelected
                                    ? 'border-emerald-600 bg-emerald-50/60 ring-2 ring-emerald-500/20 shadow-xs'
                                    : 'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-8 h-8 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center font-bold text-xs text-slate-800 shrink-0">
                                    {acc.avatar}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-xs font-bold text-slate-900 truncate">
                                        {acc.name}
                                      </span>
                                      {acc.personnelId && (
                                        <span className="text-[9.5px] font-mono font-bold px-1.5 py-0.2 rounded bg-blue-100/80 text-blue-800 border border-blue-200">
                                          {acc.personnelId}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-2 text-[10px] text-slate-500 font-mono truncate mt-0.5">
                                      <span>@{acc.username}</span>
                                      {acc.id_zone && acc.id_zone !== 'ALL' && (
                                        <span className="inline-flex items-center gap-0.5 text-emerald-700 font-sans font-semibold">
                                          <MapPin className="w-2.5 h-2.5 shrink-0" />
                                          {acc.id_zone}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                {isSelected && (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Direct Username Input (Team Mode) */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label
                            htmlFor="input-login-username"
                            className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider font-mono"
                          >
                            Identifiant
                          </label>
                          {selectedAccount?.personnelId && (
                            <span className="text-[10px] font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                              Matricule : {selectedAccount.personnelId}
                            </span>
                          )}
                        </div>
                        <div className="relative">
                          <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                          <input
                            id="input-login-username"
                            type="text"
                            value={username}
                            onChange={(e) => {
                              const val = e.target.value;
                              setUsername(val);
                              setSelectedUserKey(val);
                              const matched = accounts.find(
                                (a) =>
                                  a.username?.toLowerCase() === val.trim().toLowerCase() ||
                                  a.code?.toLowerCase() === val.trim().toLowerCase()
                              );
                              if (matched && matched.role !== selectedRole) {
                                setSelectedRole(matched.role);
                              }
                              if (errorMsg) setErrorMsg(null);
                            }}
                            placeholder="Ex: admin, magasinier, tech-01"
                            className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-4 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 transition"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Operational Account Password (Clé 2) */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="input-login-password"
                        className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider font-mono"
                      >
                        Mot de Passe du Compte (Clé 2)
                      </label>
                      <span className="text-[10px] font-mono text-emerald-700 font-bold">
                        @{isSoloFocusedView ? adminAccount?.username || 'admin' : username || '—'}
                      </span>
                    </div>

                    <div className="relative">
                      <Key className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        id="input-login-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (errorMsg) setErrorMsg(null);
                        }}
                        placeholder="Saisir le mot de passe du compte..."
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-10 py-2.5 text-xs font-mono text-slate-900 tracking-wider focus:outline-none focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                        tabIndex={-1}
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Admin Post-Auth Workspace Mode Selector (strictly applied ONLY after login succeeds) */}
                  {isAdminSelected && (
                    <div
                      data-testid="login-workspace-mode-picker"
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/90 flex items-center justify-between gap-2 flex-wrap"
                    >
                      <span className="text-[10.5px] font-bold text-slate-600 font-mono uppercase">
                        Ouvrir en mode :
                      </span>
                      <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70 gap-0.5">
                        <button
                          type="button"
                          data-testid="login-preset-solo-expert"
                          onClick={() => setDesiredAdminPreset('SOLO_EXPERT')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
                            desiredAdminPreset === 'SOLO_EXPERT'
                              ? 'bg-white text-sky-800 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Wrench className="w-3 h-3" />
                          <span>Solo Expert</span>
                        </button>
                        <button
                          type="button"
                          data-testid="login-preset-team-full"
                          onClick={() => setDesiredAdminPreset('TEAM_FULL')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
                            desiredAdminPreset === 'TEAM_FULL'
                              ? 'bg-white text-emerald-800 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Users className="w-3 h-3" />
                          <span>Équipe Complète</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Submit Button */}
                  <button
                    type="submit"
                    id="btn-submit-credentials"
                    disabled={
                      isLoading ||
                      !(isSoloFocusedView ? adminAccount?.username || 'admin' : username.trim()) ||
                      !licenseKey.trim() ||
                      !password
                    }
                    className="w-full bg-accent-main hover:bg-accent-hover text-white font-bold py-3 px-4 rounded-xl text-xs transition shadow-md hover:shadow-lg flex items-center justify-center gap-2 group cursor-pointer disabled:opacity-50"
                  >
                    <span>
                      {isLoading
                        ? 'Vérification des 2 Clés en cours...'
                        : isSoloFocusedView
                          ? 'Connexion Solo Expert (@admin)'
                          : selectedAccount
                            ? `Connecter (${selectedAccount.name})`
                            : 'Vérifier les 2 Clés & Connecter'}
                    </span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Footer info — preserves discreet, intentionally subtle troubleshooting reset control */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 flex flex-col gap-2">
          <div className="text-center text-[11px] text-slate-500 font-mono">
            GMAO/EAM Nexus v{APP_VERSION} • Portail à Double Clé (Clé 1 AND Clé 2)
          </div>

          <button
            type="button"
            data-testid="btn-open-factory-reset"
            onClick={() => setIsFactoryResetModalOpen(true)}
            className="text-[9px] text-slate-300 hover:text-rose-400 transition font-mono uppercase font-medium self-center cursor-pointer"
          >
            Réinitialiser l&apos;application (Dépannage)
          </button>
        </div>
      </div>

      {/* Guarded Dual-Key Factory Reset Modal */}
      <FactoryResetDualKeyModal
        isOpen={isFactoryResetModalOpen}
        isSystemActivated={isSystemActivated}
        onClose={() => setIsFactoryResetModalOpen(false)}
        onConfirmReset={handleConfirmFactoryReset}
      />
    </div>
  );
}
