import React, { useState, useMemo } from 'react';
import {
  Factory,
  MapPin,
  Flame,
  Wrench,
  UserCheck,
  ShieldCheck,
  CheckCircle2,
  Plus,
  Calendar,
  Network,
} from 'lucide-react';
import { useGmaoStore } from '../../../store/useGmaoStore';
import { filterActiveMachines } from '../../../utils/activeMachines';
import { storageService } from '../../../utils/storageService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { useTranslation } from '../../../i18n/I18nContext';
import { useWorkspaceProfile, type WorkspacePreset } from '../../../core/workspace/workspaceProfile';
import type { GuidanceLanguage, GuidanceStepDefinition } from '../../../core/guidance/guidanceRegistry';
import { ContextualGuideCard, type ContextualGuideStepRuntime } from './ContextualGuideCard';

export const ONBOARDING_DISMISSED_KEY = STORAGE_KEYS.ONBOARDING_DISMISSED;

export interface FactoryOnboardingStatus {
  zonesCount: number;
  generalSystemTypesCount: number;
  activeMachinesCount: number;
  techniciansCount: number;
  step1ZonesDone: boolean;
  step2SysTypesOptionalDone: boolean;
  step3MachineDone: boolean;
  step4TechnicianDone: boolean;
  isMinimumComplete: boolean;
  isDismissed: boolean;
  shouldAutoShow: boolean;
  completedMandatoryCount: number;
  totalMandatoryCount: number;
}

/**
 * C4 — Pure evaluator for Empty Factory Onboarding readiness & auto-visibility.
 * - TEAM_FULL (default): >= 1 Zone, >= 1 Active Machine, >= 1 Active Technician (3 mandatory steps).
 * - SOLO_EXPERT: >= 1 Zone, >= 1 Active Machine (2 mandatory steps; Step 4 Technician is optional in SOLO_DIRECT).
 * - Step 2 (General System Types) and Step 5 (Launch Operations) are optional / skippable.
 * - Never auto-shows once `isMinimumComplete` is true or once the admin dismisses it (`isDismissed`).
 * - Never injects demo data silently (AGENTS.md Rule #2).
 */
export function evaluateFactoryOnboardingStatus(params: {
  zones?: any[];
  generalSystemTypes?: any[];
  machines?: any[];
  technicians?: any[];
  startMode?: string | null;
  dismissedFlag?: string | boolean | null;
  workspacePreset?: WorkspacePreset;
}): FactoryOnboardingStatus {
  const zonesCount = Array.isArray(params.zones) ? params.zones.length : 0;
  const generalSystemTypesCount = Array.isArray(params.generalSystemTypes)
    ? params.generalSystemTypes.filter((t) => t && t.is_active !== false).length
    : 0;
  const activeMachines = filterActiveMachines(params.machines || []);
  const activeMachinesCount = activeMachines.length;
  const techniciansCount = Array.isArray(params.technicians)
    ? params.technicians.filter(
        (t) => t && t.is_active !== false && String(t.statut || '').toUpperCase() !== 'ARCHIVE'
      ).length
    : 0;

  const isSolo = params.workspacePreset === 'SOLO_EXPERT';

  const step1ZonesDone = zonesCount >= 1;
  const step2SysTypesOptionalDone = generalSystemTypesCount >= 1;
  const step3MachineDone = activeMachinesCount >= 1;
  const step4TechnicianDone = techniciansCount >= 1;

  const totalMandatoryCount = isSolo ? 2 : 3;
  const isMinimumComplete = isSolo
    ? step1ZonesDone && step3MachineDone
    : step1ZonesDone && step3MachineDone && step4TechnicianDone;

  const isDismissed =
    params.dismissedFlag === true ||
    String(params.dismissedFlag || '').toLowerCase() === 'true';

  const isEmptyFactoryContext =
    String(params.startMode || '').toLowerCase() === 'empty' || activeMachinesCount === 0;

  const shouldAutoShow = !isDismissed && !isMinimumComplete && isEmptyFactoryContext;

  const completedMandatoryCount = isSolo
    ? (step1ZonesDone ? 1 : 0) + (step3MachineDone ? 1 : 0)
    : (step1ZonesDone ? 1 : 0) + (step3MachineDone ? 1 : 0) + (step4TechnicianDone ? 1 : 0);

  return {
    zonesCount,
    generalSystemTypesCount,
    activeMachinesCount,
    techniciansCount,
    step1ZonesDone,
    step2SysTypesOptionalDone,
    step3MachineDone,
    step4TechnicianDone,
    isMinimumComplete,
    isDismissed,
    shouldAutoShow,
    completedMandatoryCount,
    totalMandatoryCount,
  };
}

const WIZARD_COPY: Record<
  GuidanceLanguage,
  {
    progressPrefix: string;
    readyBadge: string;
    dismissReady: string;
    dismissLater: string;
    dismissToast: string;
    zonesUnit: string;
    machinesUnit: string;
    techsUnit: string;
    optionalBadge: string;
    openZones: string;
    openMachines: string;
    openUsersTeam: string;
    openUsersSolo: string;
    zoneCodePh: string;
    zoneNamePh: string;
    addZoneBtn: string;
    nextBtn: string;
    skipBtn: string;
    sysCodePh: string;
    sysNamePh: string;
    addSysBtn: string;
    machineCodePh: string;
    machineNamePh: string;
    addMachineBtn: string;
    defaultZoneOpt: string;
    techIdPh: string;
    techNamePh: string;
    techSpecPh: string;
    addTechBtn: string;
    launchSummary: (z: number, m: number, t: number) => string;
    openPreventiveBtn: string;
    openCorrectiveBtn: string;
    openNexusBtn: string;
    finishBtn: string;
    dupZone: (c: string) => string;
    okZone: (c: string, n: string) => string;
    okSys: (c: string) => string;
    dupMachine: (c: string) => string;
    okMachine: (c: string, n: string, cls: string) => string;
    dupTech: (c: string) => string;
    okTech: (n: string, c: string) => string;
  }
> = {
  fr: {
    progressPrefix: 'Socle minimum',
    readyBadge: "Prêt pour l'exploitation",
    dismissReady: 'Terminer & Masquer',
    dismissLater: 'Ignorer / Fermer',
    dismissToast:
      "Guide de démarrage masqué. Vous pouvez le rouvrir à tout moment depuis l'en-tête du tableau de bord.",
    zonesUnit: 'zone(s)',
    machinesUnit: 'machine(s)',
    techsUnit: 'tech(s)',
    optionalBadge: 'Optionnel',
    openZones: 'Ouvrir Zones',
    openMachines: 'Ouvrir Parc Machines',
    openUsersTeam: 'Gérer Comptes & Rôles',
    openUsersSolo: 'Répertoire Intervenants',
    zoneCodePh: 'Code Zone (ex: Z-PROD-01)',
    zoneNamePh: 'Nom de la zone (ex: Atelier Pressage)',
    addZoneBtn: 'Ajouter la Zone',
    nextBtn: 'Suivant →',
    skipBtn: 'Passer →',
    sysCodePh: 'Code Type (ex: SYS-SEC)',
    sysNamePh: 'Libellé (ex: Sécurité Incendie)',
    addSysBtn: 'Activer ce Type',
    machineCodePh: 'Code (ex: PRESSE-01)',
    machineNamePh: 'Désignation (ex: Presse 250T)',
    addMachineBtn: 'Ajouter',
    defaultZoneOpt: 'Z-PROD (Par défaut)',
    techIdPh: 'Matricule (ex: TECH-01)',
    techNamePh: 'Nom & Prénom du technicien',
    techSpecPh: 'Spécialité (ex: Électromécanique)',
    addTechBtn: 'Ajouter Tech',
    launchSummary: (z, m, t) =>
      `Référentiel actif : ${z} zone(s), ${m} machine(s) et ${t} intervenant(s). Lancez votre première action terrain ou fermez ce guide.`,
    openPreventiveBtn: 'Ouvrir Préventif',
    openCorrectiveBtn: 'Ouvrir Correctif',
    openNexusBtn: 'Auditer dans Nexus',
    finishBtn: 'Terminer & Masquer',
    dupZone: (c) => `La zone ${c} existe déjà.`,
    okZone: (c, n) => `Zone « ${c} — ${n} » enregistrée et journalisée.`,
    okSys: (c) => `Type Système Général « ${c} » activé.`,
    dupMachine: (c) => `L'équipement ${c} existe déjà.`,
    okMachine: (c, n, cls) => `Équipement « ${c} — ${n} » (${cls}) enregistré et journalisé.`,
    dupTech: (c) => `Le matricule ${c} existe déjà.`,
    okTech: (n, c) => `Technicien « ${n} (${c}) » enregistré et journalisé.`,
  },
  ar: {
    progressPrefix: 'القاعدة الأساسية',
    readyBadge: 'جاهز للتشغيل',
    dismissReady: 'إنهاء وإخفاء',
    dismissLater: 'إغلاق مؤقت',
    dismissToast: 'تم إخفاء دليل بدء الاستخدام. يمكنك إعادة فتحه في أي وقت من شريط لوحة القيادة.',
    zonesUnit: 'منطقة',
    machinesUnit: 'آلة',
    techsUnit: 'فني',
    optionalBadge: 'اختياري',
    openZones: 'فتح المناطق',
    openMachines: 'فتح حظيرة الآلات',
    openUsersTeam: 'إدارة الحسابات والصلاحيات',
    openUsersSolo: 'دليل الفنيين',
    zoneCodePh: 'رمز المنطقة (مثال: Z-PROD-01)',
    zoneNamePh: 'اسم المنطقة (مثال: ورشة الكبس)',
    addZoneBtn: 'إضافة المنطقة',
    nextBtn: 'التالي →',
    skipBtn: 'تخطي →',
    sysCodePh: 'رمز الفئة (مثال: SYS-SEC)',
    sysNamePh: 'التسمية (مثال: السلامة والحريق)',
    addSysBtn: 'تفعيل الفئة',
    machineCodePh: 'الرمز (مثال: PRESSE-01)',
    machineNamePh: 'التسمية (مثال: مكبس 250 طن)',
    addMachineBtn: 'إضافة الآلة',
    defaultZoneOpt: 'Z-PROD (افتراضي)',
    techIdPh: 'الرقم التعريفي (مثال: TECH-01)',
    techNamePh: 'الاسم الكامل للفني',
    techSpecPh: 'التخصص (مثال: كهروميكانيك)',
    addTechBtn: 'إضافة فني',
    launchSummary: (z, m, t) =>
      `المرجعية الجاهزة: ${z} منطقة، ${m} آلة نشطة، و${t} فني. يمكنك بدء أول عملية ميدانية الآن أو إغلاق الدليل.`,
    openPreventiveBtn: 'فتح الوقائية',
    openCorrectiveBtn: 'فتح العلاجية',
    openNexusBtn: 'تدقيق في Nexus',
    finishBtn: 'إنهاء وإخفاء',
    dupZone: (c) => `المنطقة ${c} مسجلة مسبقاً.`,
    okZone: (c, n) => `تم تسجيل المنطقة « ${c} — ${n} » وتوثيقها في سجل التدقيق.`,
    okSys: (c) => `تم تفعيل فئة النظام العام « ${c} ».`,
    dupMachine: (c) => `المعدة ${c} مسجلة مسبقاً.`,
    okMachine: (c, n, cls) => `تم تسجيل المعدة « ${c} — ${n} » (${cls}) وتوثيقها في سجل التدقيق.`,
    dupTech: (c) => `الرقم التعريفي ${c} موجود مسبقاً.`,
    okTech: (n, c) => `تم تسجيل الفني « ${n} (${c}) » وتوثيقه في سجل التدقيق.`,
  },
  en: {
    progressPrefix: 'Minimum baseline',
    readyBadge: 'Ready for operations',
    dismissReady: 'Finish & Hide',
    dismissLater: 'Dismiss / Close',
    dismissToast:
      'Quick-start guide hidden. You can reopen it anytime from the Dashboard header.',
    zonesUnit: 'zone(s)',
    machinesUnit: 'machine(s)',
    techsUnit: 'tech(s)',
    optionalBadge: 'Optional',
    openZones: 'Open Zones',
    openMachines: 'Open Machine Fleet',
    openUsersTeam: 'Manage Accounts & Roles',
    openUsersSolo: 'Field Team Directory',
    zoneCodePh: 'Zone Code (e.g. Z-PROD-01)',
    zoneNamePh: 'Zone Name (e.g. Press Workshop)',
    addZoneBtn: 'Add Zone',
    nextBtn: 'Next →',
    skipBtn: 'Skip →',
    sysCodePh: 'Type Code (e.g. SYS-SEC)',
    sysNamePh: 'Label (e.g. Fire Safety)',
    addSysBtn: 'Enable Type',
    machineCodePh: 'Code (e.g. PRESS-01)',
    machineNamePh: 'Designation (e.g. 250T Press)',
    addMachineBtn: 'Add Machine',
    defaultZoneOpt: 'Z-PROD (Default)',
    techIdPh: 'Badge ID (e.g. TECH-01)',
    techNamePh: 'Technician Full Name',
    techSpecPh: 'Specialty (e.g. Electromechanical)',
    addTechBtn: 'Add Tech',
    launchSummary: (z, m, t) =>
      `Active baseline: ${z} zone(s), ${m} machine(s), ${t} technician(s). Launch your first field workflow or close this guide.`,
    openPreventiveBtn: 'Open Preventive',
    openCorrectiveBtn: 'Open Corrective',
    openNexusBtn: 'Audit in Nexus',
    finishBtn: 'Finish & Hide',
    dupZone: (c) => `Zone ${c} already exists.`,
    okZone: (c, n) => `Zone "${c} — ${n}" saved and logged to audit trail.`,
    okSys: (c) => `General System Type "${c}" enabled.`,
    dupMachine: (c) => `Asset ${c} already exists.`,
    okMachine: (c, n, cls) => `Asset "${c} — ${n}" (${cls}) saved and logged to audit trail.`,
    dupTech: (c) => `Badge ID ${c} already exists.`,
    okTech: (n, c) => `Technician "${n} (${c})" saved and logged to audit trail.`,
  },
};

interface FactoryOnboardingWizardProps {
  onNavigateToZones?: () => void;
  onNavigateToMachines?: () => void;
  onNavigateToUsers?: () => void;
  onNavigateToPreventive?: () => void;
  onNavigateToCorrective?: (tab?: string) => void;
  onNavigateToNexus?: () => void;
  onNavigateToGuide?: () => void;
  showToast?: (msg: string, type?: string) => void;
  forceOpen?: boolean;
  onCloseForceOpen?: () => void;
}

export default function FactoryOnboardingWizard({
  onNavigateToZones,
  onNavigateToMachines,
  onNavigateToUsers,
  onNavigateToPreventive,
  onNavigateToCorrective,
  onNavigateToNexus,
  onNavigateToGuide,
  showToast,
  forceOpen = false,
  onCloseForceOpen,
}: FactoryOnboardingWizardProps) {
  const { language } = useTranslation();
  const langKey: GuidanceLanguage = language === 'ar' || language === 'en' ? language : 'fr';
  const copy = WIZARD_COPY[langKey];
  const workspaceProfile = useWorkspaceProfile();
  const isSoloExpert = workspaceProfile.preset === 'SOLO_EXPERT';

  const zones = useGmaoStore((s) => s.zones);
  const setZones = useGmaoStore((s) => s.setZones);
  const generalSystemTypes = useGmaoStore((s) => s.generalSystemTypes);
  const handleAddGeneralSystemType = useGmaoStore((s) => s.handleAddGeneralSystemType);
  const machines = useGmaoStore((s) => s.machines);
  const setMachines = useGmaoStore((s) => s.setMachines);
  const technicians = useGmaoStore((s) => s.technicians);
  const setTechnicians = useGmaoStore((s) => s.setTechnicians);
  const appendAuditEvent = useGmaoStore((s) => s.appendAuditEvent);

  const [dismissedFlag, setDismissedFlag] = useState<boolean>(() => {
    try {
      const val = storageService.getItem(ONBOARDING_DISMISSED_KEY);
      return val === true || val === 'true';
    } catch {
      return false;
    }
  });

  const startMode = useMemo(() => {
    try {
      const val = storageService.getItem(STORAGE_KEYS.START_MODE);
      return typeof val === 'string' ? val : val != null ? String(val) : null;
    } catch {
      return null;
    }
  }, []);

  const status = useMemo(
    () =>
      evaluateFactoryOnboardingStatus({
        zones,
        generalSystemTypes,
        machines,
        technicians,
        startMode,
        dismissedFlag,
        workspacePreset: workspaceProfile.preset,
      }),
    [zones, generalSystemTypes, machines, technicians, startMode, dismissedFlag, workspaceProfile.preset]
  );

  const [activeStepId, setActiveStepId] = useState<string>(() => {
    if (!status.step1ZonesDone) return 'step_zones';
    if (!status.step3MachineDone) return 'step_machines';
    if (!isSoloExpert && !status.step4TechnicianDone) return 'step_team';
    return 'step_launch';
  });

  // Step 1 form state (Zone)
  const [zoneCode, setZoneCode] = useState('');
  const [zoneName, setZoneName] = useState('');

  // Step 2 form state (General System Type - optional)
  const [sysCode, setSysCode] = useState('SYS-SEC');
  const [sysName, setSysName] = useState('Sécurité Incendie & Extincteurs');

  // Step 3 form state (Machine)
  const [machineCode, setMachineCode] = useState('');
  const [machineName, setMachineName] = useState('');
  const [machineAssetClass, setMachineAssetClass] = useState<'PRODUCTION' | 'SYSTEM_GENERAL'>(
    'PRODUCTION'
  );
  const [machineZone, setMachineZone] = useState('');
  const [machineSysType, setMachineSysType] = useState('SYS-SEC');

  // Step 4 form state (Technician)
  const [techId, setTechId] = useState('');
  const [techName, setTechName] = useState('');
  const [techSpec, setTechSpec] = useState('Électromécanique');

  const [wasEngagedInSession, setWasEngagedInSession] = useState(false);

  const isVisible = forceOpen || status.shouldAutoShow || (!status.isDismissed && wasEngagedInSession);
  if (!isVisible) return null;

  const handleDismiss = () => {
    try {
      storageService.setItem(ONBOARDING_DISMISSED_KEY, true);
    } catch {
      // ignore storage errors
    }
    setWasEngagedInSession(false);
    setDismissedFlag(true);
    onCloseForceOpen?.();
    showToast?.(copy.dismissToast, 'info');
  };

  const handleAddQuickZone = (e: React.FormEvent) => {
    e.preventDefault();
    const code = zoneCode.trim().toUpperCase();
    const name = zoneName.trim() || code;
    if (!code) return;

    const exists = (zones || []).some(
      (z: any) => String(z.id_zone || '').trim().toUpperCase() === code
    );
    if (exists) {
      showToast?.(copy.dupZone(code), 'warning');
      return;
    }

    const createdZone = {
      id_zone: code,
      nom_zone: name,
      description: `Zone créée via le guide de démarrage (${workspaceProfile.preset})`,
    };
    setZones((prev: any[]) => [...(prev || []), createdZone]);
    appendAuditEvent?.({
      actionType: 'ZONE_CREATED',
      entityType: 'ZONE',
      entityId: code,
      before: null,
      after: createdZone,
      meta: { source: 'FactoryOnboardingWizard', preset: workspaceProfile.preset },
    });

    setZoneCode('');
    setZoneName('');
    if (!machineZone) setMachineZone(code);
    setWasEngagedInSession(true);
    showToast?.(copy.okZone(code, name), 'success');
    setActiveStepId(isSoloExpert ? 'step_machines' : 'step_sys_types');
  };

  const handleAddQuickSysType = (e: React.FormEvent) => {
    e.preventDefault();
    const code = sysCode.trim().toUpperCase();
    const name = sysName.trim() || code;
    if (!code) return;
    handleAddGeneralSystemType({ code, name });
    setMachineSysType(code);
    showToast?.(copy.okSys(code), 'success');
    setActiveStepId('step_machines');
  };

  const handleAddQuickMachine = (e: React.FormEvent) => {
    e.preventDefault();
    const code = machineCode.trim().toUpperCase();
    const name = machineName.trim() || code;
    if (!code) return;

    const exists = (machines || []).some(
      (m: any) =>
        String(m.id_machine_registered || m.id || m.code || '')
          .trim()
          .toUpperCase() === code
    );
    if (exists) {
      showToast?.(copy.dupMachine(code), 'warning');
      return;
    }

    const selectedZone = machineZone || (zones && zones[0]?.id_zone) || 'Z-PROD';
    const newMachine = {
      id: code,
      id_machine_registered: code,
      code_machine: code,
      designation: name,
      nom: name,
      id_zone_default: selectedZone,
      id_zone: selectedZone,
      asset_class: machineAssetClass,
      system_type_code:
        machineAssetClass === 'SYSTEM_GENERAL' ? machineSysType || 'SYS-SEC' : undefined,
      status: 'En Service',
      statut: 'En Service',
      lifecycle_state: 'ACTIVE',
      is_active: true,
      created_at: new Date().toISOString(),
    };

    setMachines((prev: any[]) => [...(prev || []), newMachine]);
    appendAuditEvent?.({
      actionType: 'MACHINE_CREATED',
      entityType: 'MACHINE',
      entityId: code,
      before: null,
      after: newMachine,
      meta: { source: 'FactoryOnboardingWizard', preset: workspaceProfile.preset },
    });

    setMachineCode('');
    setMachineName('');
    setWasEngagedInSession(true);
    showToast?.(copy.okMachine(code, name, machineAssetClass), 'success');
    setActiveStepId(isSoloExpert ? 'step_launch' : 'step_team');
  };

  const handleAddQuickTechnician = (e: React.FormEvent) => {
    e.preventDefault();
    const name = techName.trim();
    if (!name) return;
    const code =
      techId.trim().toUpperCase() ||
      `TECH-${String((technicians || []).length + 1).padStart(2, '0')}`;

    const exists = (technicians || []).some(
      (t: any) => String(t.id_technician || t.id || '').trim().toUpperCase() === code
    );
    if (exists) {
      showToast?.(copy.dupTech(code), 'warning');
      return;
    }

    const defaultZone = (zones && zones[0]?.id_zone) || 'Z-PROD';
    const createdTech = {
      id: code,
      id_technician: code,
      nom: name,
      specialite: techSpec || 'Maintenance Générale',
      role: 'Technicien',
      id_zone: defaultZone,
      is_active: true,
      actif: true,
    };

    setTechnicians((prev: any[]) => [...(prev || []), createdTech]);
    appendAuditEvent?.({
      actionType: 'TECHNICIAN_CREATED',
      entityType: 'TECHNICIAN',
      entityId: code,
      before: null,
      after: createdTech,
      meta: { source: 'FactoryOnboardingWizard', preset: workspaceProfile.preset },
    });

    setTechId('');
    setTechName('');
    setWasEngagedInSession(true);
    showToast?.(copy.okTech(name, code), 'success');
    setActiveStepId('step_launch');
  };

  const stepRuntimeById: Record<string, ContextualGuideStepRuntime> = {
    step_zones: {
      done: status.step1ZonesDone,
      badgeText: `${status.zonesCount} ${copy.zonesUnit}`,
      icon: MapPin,
      onOpenModule: onNavigateToZones,
      openModuleLabel: copy.openZones,
    },
    step_sys_types: {
      done: status.step2SysTypesOptionalDone,
      badgeText: copy.optionalBadge,
      icon: Flame,
    },
    step_machines: {
      done: status.step3MachineDone,
      badgeText: `${status.activeMachinesCount} ${copy.machinesUnit}`,
      icon: Factory,
      onOpenModule: onNavigateToMachines,
      openModuleLabel: copy.openMachines,
    },
    step_team: {
      done: status.step4TechnicianDone,
      badgeText: `${status.techniciansCount} ${copy.techsUnit}`,
      icon: UserCheck,
      onOpenModule: onNavigateToUsers,
      openModuleLabel: isSoloExpert ? copy.openUsersSolo : copy.openUsersTeam,
    },
    step_launch: {
      done: status.isMinimumComplete,
      badgeText: status.isMinimumComplete ? copy.readyBadge : copy.optionalBadge,
      icon: Calendar,
    },
  };

  const renderStepAction = (step: GuidanceStepDefinition) => {
    if (step.id === 'step_zones') {
      return (
        <form onSubmit={handleAddQuickZone} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={zoneCode}
            onChange={(e) => setZoneCode(e.target.value)}
            placeholder={copy.zoneCodePh}
            className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
          />
          <input
            type="text"
            value={zoneName}
            onChange={(e) => setZoneName(e.target.value)}
            placeholder={copy.zoneNamePh}
            className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-indigo-600"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{copy.addZoneBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveStepId(isSoloExpert ? 'step_machines' : 'step_sys_types')}
              className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              {copy.nextBtn}
            </button>
          </div>
        </form>
      );
    }

    if (step.id === 'step_sys_types') {
      return (
        <form onSubmit={handleAddQuickSysType} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={sysCode}
            onChange={(e) => setSysCode(e.target.value)}
            placeholder={copy.sysCodePh}
            className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
          />
          <input
            type="text"
            value={sysName}
            onChange={(e) => setSysName(e.target.value)}
            placeholder={copy.sysNamePh}
            className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-indigo-600"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{copy.addSysBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveStepId('step_machines')}
              className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              {copy.skipBtn}
            </button>
          </div>
        </form>
      );
    }

    if (step.id === 'step_machines') {
      return (
        <form onSubmit={handleAddQuickMachine} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
          <input
            type="text"
            value={machineCode}
            onChange={(e) => setMachineCode(e.target.value)}
            placeholder={copy.machineCodePh}
            className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
          />
          <input
            type="text"
            value={machineName}
            onChange={(e) => setMachineName(e.target.value)}
            placeholder={copy.machineNamePh}
            className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-indigo-600"
          />
          <select
            value={machineAssetClass}
            onChange={(e) =>
              setMachineAssetClass(e.target.value as 'PRODUCTION' | 'SYSTEM_GENERAL')
            }
            aria-label="Classe d'équipement"
            className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
          >
            <option value="PRODUCTION">PRODUCTION</option>
            <option value="SYSTEM_GENERAL">SYSTEM_GENERAL</option>
          </select>
          <select
            value={machineZone || (zones && zones[0]?.id_zone) || ''}
            onChange={(e) => setMachineZone(e.target.value)}
            aria-label="Zone par défaut"
            className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-indigo-600"
          >
            {(zones || []).length === 0 ? (
              <option value="Z-PROD">{copy.defaultZoneOpt}</option>
            ) : (
              (zones || []).map((z: any) => (
                <option key={z.id_zone} value={z.id_zone}>
                  {z.id_zone} — {z.nom_zone || z.id_zone}
                </option>
              ))
            )}
          </select>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{copy.addMachineBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveStepId(isSoloExpert ? 'step_launch' : 'step_team')}
              className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              {copy.nextBtn}
            </button>
          </div>
        </form>
      );
    }

    if (step.id === 'step_team') {
      return (
        <form onSubmit={handleAddQuickTechnician} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="text"
            value={techId}
            onChange={(e) => setTechId(e.target.value)}
            placeholder={copy.techIdPh}
            className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
          />
          <input
            type="text"
            value={techName}
            onChange={(e) => setTechName(e.target.value)}
            placeholder={copy.techNamePh}
            className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-indigo-600"
          />
          <input
            type="text"
            value={techSpec}
            onChange={(e) => setTechSpec(e.target.value)}
            placeholder={copy.techSpecPh}
            className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-indigo-600"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{copy.addTechBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveStepId('step_launch')}
              className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              {isSoloExpert ? copy.skipBtn : copy.nextBtn}
            </button>
          </div>
        </form>
      );
    }

    return (
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
        <div className="flex items-start gap-2 text-xs text-slate-700">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>
            {copy.launchSummary(
              status.zonesCount,
              status.activeMachinesCount,
              status.techniciansCount
            )}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {onNavigateToPreventive && (
            <button
              type="button"
              onClick={onNavigateToPreventive}
              className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{copy.openPreventiveBtn}</span>
            </button>
          )}
          {onNavigateToCorrective && (
            <button
              type="button"
              onClick={() => onNavigateToCorrective('corrective')}
              className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>{copy.openCorrectiveBtn}</span>
            </button>
          )}
          {onNavigateToNexus && (
            <button
              type="button"
              onClick={onNavigateToNexus}
              className="px-3 py-2 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Network className="w-3.5 h-3.5" />
              <span>{copy.openNexusBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{copy.finishBtn}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <ContextualGuideCard
      surfaceId="dashboard_onboarding"
      activeStepId={activeStepId}
      onActiveStepChange={setActiveStepId}
      stepRuntimeById={stepRuntimeById}
      progressBadge={`${copy.progressPrefix} : ${status.completedMandatoryCount} / ${status.totalMandatoryCount}`}
      readyBadge={status.isMinimumComplete ? copy.readyBadge : undefined}
      renderStepAction={renderStepAction}
      onNavigateToGuide={onNavigateToGuide}
      onDismiss={handleDismiss}
      dismissLabel={status.isMinimumComplete ? copy.dismissReady : copy.dismissLater}
      testId="c4-factory-onboarding-wizard"
      dismissTestId="c4-onboarding-dismiss-btn"
    />
  );
}
