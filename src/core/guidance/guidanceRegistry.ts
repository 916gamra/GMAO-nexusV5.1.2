import type { WorkspaceProfile } from '../workspace/workspaceProfile';
import type { GuideDeepLinkTarget } from '../../presentation/pages/system/guideNavigation';

export type GuidanceLanguage = 'fr' | 'ar' | 'en';
export type LocalizedText = Record<GuidanceLanguage, string>;

export type GuidanceSurfaceId =
  | 'dashboard_onboarding'
  | 'nexus_hub'
  | 'preventive_plan'
  | 'corrective_hub';

export type GuidanceRequirementLevel = 'REQUIRED' | 'RECOMMENDED' | 'OPTIONAL';

export interface GuidanceDocLink {
  label: LocalizedText;
  target: GuideDeepLinkTarget;
}

export interface GuidanceStepDefinition {
  id: string;
  order: number;
  requirement: GuidanceRequirementLevel;
  title: LocalizedText;
  shortTitle: LocalizedText;
  summary: LocalizedText;
  whyItMatters: LocalizedText;
  unlocks: LocalizedText;
  proTip: LocalizedText;
  docLink?: GuidanceDocLink;
  /** Optional app tab target for quick navigation from any page. */
  targetTab?: string;
}

export interface GuidanceFlowDefinition {
  surfaceId: GuidanceSurfaceId;
  preset: 'TEAM_FULL' | 'SOLO_EXPERT';
  badge: LocalizedText;
  title: LocalizedText;
  subtitle: LocalizedText;
  philosophyNote: LocalizedText;
  /** Logical GMAO sequence pills explaining end-to-end causality. */
  sequenceChain: LocalizedText[];
  steps: GuidanceStepDefinition[];
  footerDocs: GuidanceDocLink[];
}

export function resolveGuidanceText(text: LocalizedText, lang: string): string {
  const key: GuidanceLanguage = lang === 'ar' || lang === 'en' ? lang : 'fr';
  return text[key] || text.fr;
}

const DASHBOARD_TEAM_FULL_FLOW: GuidanceFlowDefinition = {
  surfaceId: 'dashboard_onboarding',
  preset: 'TEAM_FULL',
  badge: {
    fr: 'Équipe Complète · Gouvernance Maker-Checker',
    ar: 'الفريق الكامل · حوكمة Maker-Checker',
    en: 'Full Team · Maker-Checker Governance',
  },
  title: {
    fr: 'Guide de Démarrage & Logique Opérationnelle GMAO',
    ar: 'دليل بدء الاستخدام والتسلسل المنطقي لنظام GMAO',
    en: 'Quick-Start Guide & GMAO Operational Sequence',
  },
  subtitle: {
    fr: 'Comprenez l’ordre exact de construction de votre référentiel industriel : chaque étape alimente directement les tables officielles (zéro donnée démo injectée) et débloque les modules aval.',
    ar: 'افهم الترتيب الصحيح لبناء مرجعية مصنعك: كل خطوة تُسجل مباشرة في الجداول الرسمية (دون أي بيانات تجريبية صامتة) وتفعّل الوحدات التابعة تلقائياً.',
    en: 'Follow the exact industrial setup sequence: every step writes directly to official SSOT tables (zero silent demo data) and unlocks downstream workflows.',
  },
  philosophyNote: {
    fr: 'Philosophie Équipe Complète : séparation des responsabilités entre terrain (Techniciens / Opérateurs) et supervision (Responsable Maintenance / Magasin). Les clôtures BT, exécutions préventives et demandes PDR passent par le Centre de Validation avant toute déduction officielle de stock.',
    ar: 'فلسفة الفريق الكامل: فصل الصلاحيات بين الميدان (التقنيون / المشغلون) والإشراف (مسؤول الصيانة / المخزن). إغلاق أوامر العمل BT والتنفيذات الوقائية وطلبات قطع الغيار تمر عبر مركز الاعتماد قبل أي خصم رسمي من المخزون.',
    en: 'Full Team Philosophy: clear separation between shopfloor execution (Technicians / Operators) and supervision (Maintenance / Store Manager). Work order closures, preventive runs, and spare part requests flow through the Validation Center before official stock deduction.',
  },
  sequenceChain: [
    { fr: '1. Zones Usine', ar: '1. مناطق المصنع', en: '1. Plant Zones' },
    { fr: '2. Parc Machines & BOM', ar: '2. الآلات ومكوناتها', en: '2. Machines & BOM' },
    { fr: '3. Équipe & Rôles RBAC', ar: '3. الفريق والصلاحيات', en: '3. Team & RBAC' },
    { fr: '4. Préventif / Correctif', ar: '4. الوقائية والعلاجية', en: '4. PM & Corrective' },
    { fr: '5. Stock & Validation', ar: '5. المخزون والاعتماد', en: '5. Stock & Approval' },
  ],
  steps: [
    {
      id: 'step_zones',
      order: 1,
      requirement: 'REQUIRED',
      shortTitle: { fr: '1. Zones Usine', ar: '1. مناطق المصنع', en: '1. Plant Zones' },
      title: {
        fr: 'Étape 1 — Structurer les Zones & Ateliers physiques',
        ar: 'الخطوة 1 — هيكلة المناطق والورشات الفيزيائية',
        en: 'Step 1 — Structure Physical Plant Zones & Workshops',
      },
      summary: {
        fr: 'Définissez l’implantation géographique réelle de votre site (ex : Z-PROD-01, ATELIER-EXT, CHAUFFERIE).',
        ar: 'حدّد التوزيع الجغرافي الحقيقي لموقعك الصناعي (مثل: Z-PROD-01، ورشة البثق، غرفة الغلايات).',
        en: 'Define the physical layout of your plant (e.g., Z-PROD-01, EXTRUSION, BOILER-ROOM).',
      },
      whyItMatters: {
        fr: 'La Zone est l’ancre géographique obligatoire : chaque Machine physique et chaque Technicien y est rattaché pour filtrer les arrêts, tournées et budgets par atelier.',
        ar: 'المنطقة هي المرساة الجغرافية الأساسية: كل آلة فيزيائية وكل تقني يرتبط بها لفرز التوقفات والجولات والميزانيات حسب الورشة.',
        en: 'Zones are the geographic anchor: every physical Machine and Technician links to a zone to filter downtimes, rounds, and costs by workshop.',
      },
      unlocks: {
        fr: 'Débloque l’affectation propre des machines, le Cockpit Arrêts par Zone et le routage des Demandes d’Intervention (DI).',
        ar: 'يفتح ربط الآلات بمواقعها، لوحة التوقفات حسب المنطقة، وتوجيه طلبات التدخل (DI).',
        en: 'Unlocks machine placement, Zone Downtime Cockpit, and Intervention Request (DI) routing.',
      },
      proTip: {
        fr: 'Utilisez des codes courts stables (Z-EXT, Z-COND, Z-UTIL) : évitez de mélanger une Zone géographique avec une Ligne de production.',
        ar: 'استخدم رموزاً قصيرة وثابتة (Z-EXT، Z-UTIL) ولا تخلط بين المنطقة الجغرافية وخط الإنتاج.',
        en: 'Use short stable codes (Z-EXT, Z-UTIL); never mix geographic Zones with production Lines.',
      },
      docLink: {
        label: { fr: 'Lire le guide Zones & Ateliers', ar: 'قراءة دليل المناطق والورشات', en: 'Read Zones & Workshops Guide' },
        target: { tabId: 'zones', groupId: '06-pilotage-gouvernance', audience: 'user' },
      },
      targetTab: 'zones',
    },
    {
      id: 'step_sys_types',
      order: 2,
      requirement: 'OPTIONAL',
      shortTitle: { fr: '2. Système Général', ar: '2. النظام العام', en: '2. Utilities / SEC' },
      title: {
        fr: 'Étape 2 (Optionnelle) — Isoler les Utilités & Équipements Sécurité',
        ar: 'الخطوة 2 (اختيارية) — فصل المرافق وتجهيزات السلامة',
        en: 'Step 2 (Optional) — Isolate Utilities & Safety Systems',
      },
      summary: {
        fr: 'Activez des catégories Système Général (Sécurité Incendie, Compresseurs, TGBT, HVAC) distinctes des lignes de production.',
        ar: 'فعّل فئات النظام العام (مكافحة الحريق، الضواغط، لوحات الكهرباء) بشكل منفصل عن خطوط الإنتاج.',
        en: 'Enable General System categories (Fire Safety, Compressors, Electrical Panels, HVAC) separate from production lines.',
      },
      whyItMatters: {
        fr: 'Les rondes réglementaires (extincteurs, groupes électrogènes) ne doivent pas fausser les indicateurs MTBF et Disponibilité de vos machines de production.',
        ar: 'جولات السلامة الدورية (طفايات الحريق، المولدات) لا يجب أن تشوّه مؤشرات MTBF وجاهزية آلات الإنتاج.',
        en: 'Regulatory safety rounds (extinguishers, generators) should not distort MTBF and Availability KPIs of production machinery.',
      },
      unlocks: {
        fr: 'Débloque le classement `SYSTEM_GENERAL` dans le Parc Machines et les rondes dédiées dans Équipements & Préventif.',
        ar: 'يفتح تصنيف SYSTEM_GENERAL في حظيرة الآلات وجولات التفتيش الدورية في الصيانة الوقائية.',
        en: 'Unlocks the `SYSTEM_GENERAL` asset class in Fleet & dedicated regulatory rounds in Preventive.',
      },
      proTip: {
        fr: 'Si votre usine démarre uniquement sur des machines de production, vous pouvez passer cette étape et l’activer plus tard.',
        ar: 'إذا كنت تبدأ بآلات الإنتاج فقط، يمكنك تخطي هذه الخطوة وتفعيلها لاحقاً في أي وقت.',
        en: 'If you are starting exclusively with production machines, you can skip this step and add it later.',
      },
      docLink: {
        label: { fr: 'Guide Équipements & Système Général', ar: 'دليل التجهيزات والنظام العام', en: 'Utilities & General Systems Guide' },
        target: { tabId: 'equipment', groupId: '06-pilotage-gouvernance', audience: 'user' },
      },
      targetTab: 'equipment',
    },
    {
      id: 'step_machines',
      order: 3,
      requirement: 'REQUIRED',
      shortTitle: { fr: '3. Parc Machines', ar: '3. أول آلة مسجلة', en: '3. First Machine' },
      title: {
        fr: 'Étape 3 — Enregistrer votre première Machine physique (Actif Tier 2)',
        ar: 'الخطوة 3 — تسجيل أول آلة فيزيائية (أصل من الطبقة 2)',
        en: 'Step 3 — Register Your First Physical Machine (Tier 2 Asset)',
      },
      summary: {
        fr: 'Créez un équipement actif rattaché à sa Zone. Toutes les listes déroulantes GMAO (BT, Préventif, Sorties PDR, Nexus) s’appuient exclusivement sur ce registre.',
        ar: 'أنشئ معدة نشطة مرتبطة بمنطقتها. جميع القوائم في التطبيق (BT، الوقائية، صرف PDR، Nexus) تعتمد حصرياً على هذا السجل.',
        en: 'Create an active machine linked to its Zone. Every GMAO dropdown (WO, Preventive, PDR issues, Nexus) uses only registered active machines.',
      },
      whyItMatters: {
        fr: 'Dans l’architecture 3-Tiers, la Machine physique détient sa Zone, son compteur horaire, son historique de pannes et sa nomenclature d’organes montés (BOM).',
        ar: 'في الهندسة ثلاثية الطبقات، الآلة الفيزيائية هي المالكة لمنطقتها وعدادها وسجل أعطالها وتركيبة أعضائها (BOM).',
        en: 'In the 3-Tier architecture, the physical Machine owns its Zone, operating meter, failure history, and mounted components BOM.',
      },
      unlocks: {
        fr: 'Débloque immédiatement la création de DI/BT, les gammes préventives, le Passeport Santé 360° et l’audit Nexus.',
        ar: 'يفتح فوراً إنشاء طلبات وأوامر العمل، الخطط الوقائية، جواز الصحة 360° وتدقيق Nexus.',
        en: 'Immediately unlocks DI/WO creation, preventive plans, 360° Health Passport, and Nexus auditing.',
      },
      proTip: {
        fr: 'Pour un import massif (10 à 500 machines), utilisez Paramètres ➔ Injection Structurée (Type A) avec le modèle officiel.',
        ar: 'لاستيراد عدد كبير من الآلات دفعة واحدة، استخدم الإعدادات ➔ الاستيراد المهيكل (Type A) عبر القالب الرسمي.',
        en: 'For bulk onboarding (10–500 machines), use Settings ➔ Structured Ingestion (Type A) with the official template.',
      },
      docLink: {
        label: { fr: 'Guide Parc Machines & 3-Tiers', ar: 'دليل حظيرة الآلات والهندسة الثلاثية', en: 'Machine Fleet & 3-Tier Guide' },
        target: { tabId: 'machines', groupId: '02-parc-machines', audience: 'user' },
      },
      targetTab: 'machines',
    },
    {
      id: 'step_team',
      order: 4,
      requirement: 'REQUIRED',
      shortTitle: { fr: '4. Équipe & Rôles', ar: '4. الفريق والصلاحيات', en: '4. Team & Roles' },
      title: {
        fr: 'Étape 4 — Déclarer vos Techniciens & Activer la gouvernance Équipe',
        ar: 'الخطوة 4 — تسجيل التقنيين وتفعيل حوكمة الفريق',
        en: 'Step 4 — Register Technicians & Enable Team Governance',
      },
      summary: {
        fr: 'Ajoutez au moins un technicien actif afin d’assigner les BT, tracer les heures de main-d’œuvre et alimenter la boucle Maker-Checker.',
        ar: 'أضف تقنياً نشطاً واحداً على الأقل لإسناد أوامر العمل، تتبع ساعات الجهد، وتفعيل حلقة الاعتماد Maker-Checker.',
        en: 'Add at least one active technician to assign Work Orders, track labor hours, and feed the Maker-Checker loop.',
      },
      whyItMatters: {
        fr: 'En mode Équipe Complète, chaque intervention exécutée par un technicien entre en validation superviseur afin de garantir l’exactitude des stocks PDR et des rapports mensuels.',
        ar: 'في وضع الفريق الكامل، كل تدخل ينفذه تقني يمر عبر اعتماد المشرف لضمان دقة أرصدة قطع الغيار والتقارير الشهرية.',
        en: 'In Full Team mode, technician executions queue for supervisor approval to guarantee spare-part inventory and executive report integrity.',
      },
      unlocks: {
        fr: 'Débloque l’assignation des BT/Préventifs, l’analyse de charge par technicien et le Centre de Validation.',
        ar: 'يفتح إسناد أوامر العمل والوقائية، تحليل حمولة التقنيين، ومركز الاعتماد.',
        en: 'Unlocks WO/PM assignment, technician workload analytics, and the Validation Center.',
      },
      proTip: {
        fr: 'Pour créer des comptes de connexion nominatifs (Technicien, Magasinier, Opérateur), ouvrez le module Utilisateurs & Rôles.',
        ar: 'لإنشاء حسابات دخول شخصية (تقني، أمين مخزن، مشغل)، افتح وحدة المستخدمين والصلاحيات.',
        en: 'To issue named login accounts (Technician, Store Manager, Operator), open the Users & Roles module.',
      },
      docLink: {
        label: { fr: 'Guide Utilisateurs & Rôles RBAC', ar: 'دليل المستخدمين وصلاحيات RBAC', en: 'Users & RBAC Roles Guide' },
        target: { tabId: 'utilisateurs', groupId: '06-pilotage-gouvernance', audience: 'user' },
      },
      targetTab: 'utilisateurs',
    },
    {
      id: 'step_launch',
      order: 5,
      requirement: 'RECOMMENDED',
      shortTitle: { fr: '5. Exploiter & Piloter', ar: '5. التشغيل والقيادة', en: '5. Run & Pilot' },
      title: {
        fr: 'Étape 5 — Lancer vos opérations (Préventif, Correctif, Nexus & Stock)',
        ar: 'الخطوة 5 — إطلاق العمليات (الوقائية، العلاجية، Nexus والمخزون)',
        en: 'Step 5 — Launch Operations (Preventive, Corrective, Nexus & Stock)',
      },
      summary: {
        fr: 'Votre socle industriel est prêt ! Passez à l’exploitation quotidienne : planifiez votre première gamme préventive, ouvrez un BT ou auditez vos actifs dans Nexus.',
        ar: 'قاعدتك الصناعية جاهزة! انتقل إلى التشغيل اليومي: برمج أول مهمة وقائية، افتح أمر عمل، أو دقّق سلامة بياناتك في Nexus.',
        en: 'Your industrial baseline is ready! Move to daily operations: schedule your first preventive task, open a Work Order, or audit assets in Nexus.',
      },
      whyItMatters: {
        fr: 'C’est l’exécution continue (Préventif + Correctif + Sorties PDR + Validation) qui alimente automatiquement vos KPIs MTTR, Disponibilité, Pareto et Rapports Exécutifs.',
        ar: 'التنفيذ المستمر (الوقائية + العلاجية + صرف PDR + الاعتماد) هو ما يغذي تلقائياً مؤشرات MTTR والجاهزية وPareto والتقارير التنفيذية.',
        en: 'Continuous execution (PM + Corrective + PDR issues + Approval) automatically powers MTTR, Availability, Pareto, and Executive Reports.',
      },
      unlocks: {
        fr: 'Débloque le pilotage complet 360° depuis le Tableau de Bord, le Centre de Validation et le Rapport Mensuel.',
        ar: 'يفتح القيادة الشاملة 360° من لوحة القيادة ومركز الاعتماد والتقرير الشهري.',
        en: 'Unlocks 360° control across Dashboard, Validation Center, and Monthly Executive Report.',
      },
      proTip: {
        fr: 'Consultez Nexus une fois par semaine : il détecte les pièces manquantes, organes orphelins et écarts BOM avant qu’ils ne bloquent un dépannage.',
        ar: 'راجع صفحة Nexus أسبوعياً: فهي تكشف القطع الناقصة والأعضاء اليتيمة وفجوات BOM قبل أن تعطل أي تدخل.',
        en: 'Check Nexus weekly: it detects missing parts, orphan components, and BOM gaps before they stall a breakdown repair.',
      },
      docLink: {
        label: { fr: 'Guide Complet Tableau de Bord', ar: 'الدليل الكامل للوحة القيادة', en: 'Full Dashboard Guide' },
        target: { tabId: 'dashboard', groupId: '06-pilotage-gouvernance', audience: 'user' },
      },
      targetTab: 'preventive',
    },
  ],
  footerDocs: [
    {
      label: { fr: 'Guide Tableau de Bord', ar: 'دليل لوحة القيادة', en: 'Dashboard Guide' },
      target: { tabId: 'dashboard', groupId: '06-pilotage-gouvernance', audience: 'user' },
    },
    {
      label: { fr: 'Import Type A (Excel/JSON)', ar: 'الاستيراد المهيكل Type A', en: 'Type A Structured Import' },
      target: { tabId: 'settings_injection', groupId: '07-settings-systeme', audience: 'user' },
    },
    {
      label: { fr: 'Centre de Validation', ar: 'مركز الاعتماد Maker-Checker', en: 'Validation Center' },
      target: { tabId: 'validation_center', groupId: '06-pilotage-gouvernance', audience: 'user' },
    },
    {
      label: { fr: 'Cerveau Nexus (BOM)', ar: 'عقل التطبيق Nexus', en: 'Nexus Asset Brain' },
      target: { tabId: 'nexus', groupId: '06-pilotage-gouvernance', audience: 'user' },
    },
  ],
};

const DASHBOARD_SOLO_EXPERT_FLOW: GuidanceFlowDefinition = {
  surfaceId: 'dashboard_onboarding',
  preset: 'SOLO_EXPERT',
  badge: {
    fr: 'Solo Expert · Exécution Directe (SOLO_DIRECT)',
    ar: 'Solo Expert · تنفيذ ميداني مباشر (SOLO_DIRECT)',
    en: 'Solo Expert · Direct Execution (SOLO_DIRECT)',
  },
  title: {
    fr: 'Guide de Démarrage Rapide — Poste Ingénieur Solo Expert',
    ar: 'دليل البدء السريع — محطة مهندس الصيانة Solo Expert',
    en: 'Quick-Start Guide — Solo Expert Field Engineer Desk',
  },
  subtitle: {
    fr: 'Un parcours raccourci et sans friction : 2 prérequis suffisent (Zones + Machines) pour piloter tout votre parc en exécution directe sans file de validation ni gestion de magasin.',
    ar: 'مسار مختصر وعملي بدون تعقيد: شرطان أساسيان فقط (المناطق + الآلات) لإدارة كامل حظيرتك بتنفيذ مباشر دون طوابير اعتماد أو تعقيدات المخزون.',
    en: 'A streamlined, frictionless path: only 2 prerequisites (Zones + Machines) to run your entire fleet with direct execution—no approval queues or store-balance overhead.',
  },
  philosophyNote: {
    fr: 'Philosophie Solo Expert : vous exécutez et clôturez directement (SOLO_DIRECT). Le Stock magasin, les Commandes d’achat et la Finance sont masqués sans perte de données — vous pouvez basculer vers Équipe Complète à tout moment.',
    ar: 'فلسفة Solo Expert: تنفّذ وتغلق التدخلات مباشرةً (SOLO_DIRECT). يتم إخفاء أرصدة المخزون وأوامر الشراء والمالية دون حذف أي بيانات، ويمكنك العودة إلى وضع الفريق الكامل في أي وقت.',
    en: 'Solo Expert Philosophy: you execute and close directly (SOLO_DIRECT). Store balances, Purchase Orders, and Finance stay cleanly tucked away with zero data loss—switch back to Full Team anytime.',
  },
  sequenceChain: [
    { fr: '1. Zones', ar: '1. المناطق', en: '1. Zones' },
    { fr: '2. Machines Actives', ar: '2. الآلات النشطة', en: '2. Active Machines' },
    { fr: '3. Préventif & Compteurs', ar: '3. الوقائية والعدادات', en: '3. PM & Meters' },
    { fr: '4. Correctif Direct', ar: '4. العلاجية المباشرة', en: '4. Direct Corrective' },
    { fr: '5. Nexus & Sortie PDR', ar: '5. Nexus وسحب PDR', en: '5. Nexus & PDR Log' },
  ],
  steps: [
    {
      ...DASHBOARD_TEAM_FULL_FLOW.steps[0],
      unlocks: {
        fr: 'Débloque le classement géographique de vos machines et la vue Cockpit Arrêts par Atelier.',
        ar: 'يفتح التصنيف الجغرافي لآلاتك وعرض التوقفات حسب الورشة.',
        en: 'Unlocks geographic placement of your machines and Workshop Downtime views.',
      },
    },
    {
      ...DASHBOARD_TEAM_FULL_FLOW.steps[1],
    },
    {
      ...DASHBOARD_TEAM_FULL_FLOW.steps[2],
      proTip: {
        fr: 'En Solo Expert, nul besoin de créer un Blueprint : montez directement vos organes et pièces sur la machine ou via Nexus.',
        ar: 'في Solo Expert لا تحتاج إلى إنشاء Blueprint: اربط أعضاءك وقطعك مباشرةً على الآلة أو عبر Nexus.',
        en: 'In Solo Expert, Blueprints are optional: attach rotating components and parts directly on the machine or via Nexus.',
      },
    },
    {
      id: 'step_team',
      order: 4,
      requirement: 'OPTIONAL',
      shortTitle: { fr: '4. Intervenant (Opt.)', ar: '4. فني مساعد (اختياري)', en: '4. Helper / Tech (Opt.)' },
      title: {
        fr: 'Étape 4 (Optionnelle en Solo) — Répertoire Intervenants Terrain',
        ar: 'الخطوة 4 (اختيارية في Solo) — دليل المنفذين الميدانيين',
        en: 'Step 4 (Optional in Solo) — Field Technicians Directory',
      },
      summary: {
        fr: 'En Solo Expert, votre compte ADMIN exécute directement. Ajoutez un intervenant uniquement si vous souhaitez attribuer des tâches à des aides ou sous-traitants.',
        ar: 'في وضع Solo Expert ينفذ حسابك الإداري مباشرة. أضف تقنياً فقط إذا أردت إسناد مهام لمساعدين أو متعاقدين.',
        en: 'In Solo Expert, your ADMIN profile executes directly. Add technicians only if you want to tag assistants or contractors on tasks.',
      },
      whyItMatters: {
        fr: 'Aucune création de compte multi-utilisateurs ni file Maker-Checker n’est requise pour démarrer : vous restez 100% autonome.',
        ar: 'لا حاجة لإنشاء حسابات متعددة أو طوابير اعتماد للبدء؛ تبقى مستقلاً بالكامل في التنفيذ.',
        en: 'No multi-user login accounts or Maker-Checker queues are required to get started—you stay 100% autonomous.',
      },
      unlocks: {
        fr: 'Optionnel : permet de suivre la charge par intervenant et d’effectuer un transfert de charge en 1 clic si un collègue vous aide.',
        ar: 'اختياري: يتيح تتبع الحمولة لكل فني ونقل المهام بنقرة واحدة إذا كان لديك فريق مساعد.',
        en: 'Optional: enables per-technician workload tracking and 1-click handover if assistants support you.',
      },
      proTip: {
        fr: 'Vous pouvez passer directement à l’Étape 5 dès qu’une Zone et une Machine sont créées !',
        ar: 'يمكنك الانتقال مباشرة إلى الخطوة 5 بمجرد إنشاء منطقة واحدة وآلة واحدة!',
        en: 'You can jump straight to Step 5 as soon as 1 Zone and 1 Machine exist!',
      },
      docLink: {
        label: { fr: 'Guide Solo Expert & Modes', ar: 'دليل وضع Solo Expert والأوضاع', en: 'Solo Expert & Modes Guide' },
        target: { tabId: 'settings_workspace_modes', groupId: '07-settings-systeme', audience: 'user' },
      },
      targetTab: 'utilisateurs',
    },
    {
      id: 'step_launch',
      order: 5,
      requirement: 'RECOMMENDED',
      shortTitle: { fr: '5. Exécuter Terrain', ar: '5. التنفيذ الميداني', en: '5. Execute Field Work' },
      title: {
        fr: 'Étape 5 — Démarrer votre routine quotidienne Solo Expert',
        ar: 'الخطوة 5 — ابدأ روتينك اليومي في Solo Expert',
        en: 'Step 5 — Start Your Daily Solo Expert Routine',
      },
      summary: {
        fr: 'Votre tableau de bord Solo affiche désormais vos Priorités Terrain du Jour : planifiez votre préventif, lancez un chrono Live sur panne ou vérifiez vos organes dans Nexus.',
        ar: 'لوحة Solo تعرض الآن أولويات الميدان اليومية: برمج مهامك الوقائية، أطلق مؤقت التدخل المباشر عند الأعطال، أو راجع أعضائك في Nexus.',
        en: 'Your Solo Dashboard now surfaces Today’s Field Priorities: schedule preventive rounds, run a Live breakdown timer, or verify assemblies in Nexus.',
      },
      whyItMatters: {
        fr: 'Chaque exécution préventive ou clôture de BT met immédiatement à jour vos compteurs, votre MTTR et votre historique technique sans attendre d’approbation.',
        ar: 'كل تنفيذ وقائي أو إغلاق لأمر عمل يحدّث فوراً العدادات ومؤشر MTTR والسجل التقني دون انتظار مصادقة.',
        en: 'Every preventive execution or WO closure immediately updates meters, MTTR, and asset history with zero approval delay.',
      },
      unlocks: {
        fr: 'Débloque vos Priorités Terrain, la traçabilité des sorties PDR (journal sans soldes) et le suivi des réparations externes.',
        ar: 'يفتح لوحة الأولويات اليومية، تتبع سحب قطع الغيار (سجل بدون أرصدة)، ومتابعة الإصلاحات الخارجية.',
        en: 'Unlocks Field Priorities, balance-free PDR usage logs, and external workshop repair tracking.',
      },
      proTip: {
        fr: 'Si votre usine grandit et ajoute des techniciens ou un magasinier, basculez vers Équipe Complète dans Paramètres ➔ Modes d’Exploitation avec zéro perte de données.',
        ar: 'عندما يتوسع مصنعك وتضيف فريقاً أو أمين مخزن، يمكنك التبديل إلى وضع الفريق الكامل من الإعدادات دون فقدان أي سجل.',
        en: 'As your team grows, switch to Full Team in Settings ➔ Operating Modes with zero data loss.',
      },
      docLink: {
        label: { fr: 'Guide Complet Solo Expert', ar: 'الدليل الشامل لـ Solo Expert', en: 'Complete Solo Expert Guide' },
        target: { tabId: 'settings_workspace_modes', groupId: '07-settings-systeme', audience: 'user' },
      },
      targetTab: 'preventive',
    },
  ],
  footerDocs: [
    {
      label: { fr: 'Guide Solo Expert', ar: 'دليل Solo Expert', en: 'Solo Expert Guide' },
      target: { tabId: 'settings_workspace_modes', groupId: '07-settings-systeme', audience: 'user' },
    },
    {
      label: { fr: 'Guide Tableau de Bord', ar: 'دليل لوحة القيادة', en: 'Dashboard Guide' },
      target: { tabId: 'dashboard', groupId: '06-pilotage-gouvernance', audience: 'user' },
    },
    {
      label: { fr: 'Cerveau Nexus (BOM)', ar: 'عقل التطبيق Nexus', en: 'Nexus Asset Brain' },
      target: { tabId: 'nexus', groupId: '06-pilotage-gouvernance', audience: 'user' },
    },
    {
      label: { fr: 'Préventif & Compteurs', ar: 'الوقائية والعدادات', en: 'Preventive & Meters' },
      target: { tabId: 'preventive', groupId: '03-preventive-meters', audience: 'user' },
    },
  ],
};

// Ready-to-mount reusable contextual guides for future in-page adoption (Nexus, Preventive, Corrective)
const NEXUS_HUB_GUIDANCE: Record<'TEAM_FULL' | 'SOLO_EXPERT', GuidanceFlowDefinition> = {
  TEAM_FULL: {
    surfaceId: 'nexus_hub',
    preset: 'TEAM_FULL',
    badge: {
      fr: 'Nexus · Cerveau de Cohérence (Équipe)',
      ar: 'Nexus · عقل الترابط والتدقيق (الفريق)',
      en: 'Nexus · Integrity Brain (Team)',
    },
    title: {
      fr: 'Comment utiliser Nexus pour auditer & enrichir vos actifs',
      ar: 'كيف تستخدم Nexus لتدقيق وإثراء أصولك الصناعية',
      en: 'How to Use Nexus to Audit & Enrich Industrial Assets',
    },
    subtitle: {
      fr: 'Nexus relie le Parc Machines, l’Entrepôt Organes, le Stock PDR, le Préventif et les Blueprints pour détecter et réparer les écarts de données.',
      ar: 'يربط Nexus بين حظيرة الآلات والمستودع وقطع الغيار والوقائية والمخططات المعرفية لاكتشاف الفجوات وإصلاحها.',
      en: 'Nexus links Machines, Components Warehouse, PDR Stock, Preventive plans, and Blueprints to detect and heal data gaps.',
    },
    philosophyNote: {
      fr: 'Chaque machine physique (Tier 2) est comparée à son Jumeau Cognitif (Tier 3 Blueprint) : les pièces/organes montés ou découverts sur le terrain peuvent être promus vers le Blueprint.',
      ar: 'تُقارن كل آلة فيزيائية (الطبقة 2) بتوأمها المعرفي (Blueprint الطبقة 3) لترقية المعرفة الميدانية دون خلط المواقع.',
      en: 'Each physical machine (Tier 2) is compared against its Cognitive Twin (Tier 3 Blueprint) so shopfloor discoveries enrich standards safely.',
    },
    sequenceChain: [
      { fr: '1. Audit Santé', ar: '1. فحص السلامة', en: '1. Health Audit' },
      { fr: '2. Arborescence BOM', ar: '2. شجرة BOM', en: '2. BOM Tree' },
      { fr: '3. Réparation 1-Clic', ar: '3. إصلاح فوري', en: '3. 1-Click Heal' },
      { fr: '4. Sync Blueprint', ar: '4. مزامنة Blueprint', en: '4. Blueprint Sync' },
    ],
    steps: [
      {
        id: 'nexus_audit',
        order: 1,
        requirement: 'REQUIRED',
        shortTitle: { fr: '1. Diagnostiquer', ar: '1. التشخيص', en: '1. Diagnose' },
        title: { fr: 'Repérer les lacunes BOM & liens orphelins', ar: 'رصد فجوات BOM والروابط اليتيمة', en: 'Spot BOM Gaps & Orphan Links' },
        summary: { fr: 'Ouvrez les filtres de diagnostic pour isoler les machines sans organes, sans PDR ou sans plan préventif.', ar: 'استخدم مرشحات التشخيص لعزل الآلات التي تفتقر لأعضاء أو قطع غيار أو خطة وقائية.', en: 'Use diagnostic filters to isolate machines missing components, PDRs, or preventive coverage.' },
        whyItMatters: { fr: 'Un dossier incomplet ralentit les dépannages urgents et empêche la préparation rapide des pièces.', ar: 'الملف الناقص يبطّئ التدخلات الطارئة ويمنع تحضير قطع الغيار بسرعة.', en: 'Incomplete asset dossiers slow emergency repairs and stall spare-part staging.' },
        unlocks: { fr: 'Donne une liste d’actions correctives directement réparables depuis Nexus.', ar: 'يمنح قائمة إجراءات إصلاح مباشرة من داخل Nexus.', en: 'Provides an actionable repair queue executable directly inside Nexus.' },
        proTip: { fr: 'Commencez par les machines critiques (arrêt ligne) avant les équipements auxiliaires.', ar: 'ابدأ بالآلات الحرجة لخط الإنتاج قبل التجهيزات المساعدة.', en: 'Prioritize critical production-line machines before auxiliary equipment.' },
        docLink: {
          label: { fr: 'Documentation Nexus', ar: 'توثيق Nexus', en: 'Nexus Documentation' },
          target: { tabId: 'nexus', groupId: '06-pilotage-gouvernance', audience: 'user' },
        },
      },
    ],
    footerDocs: [
      {
        label: { fr: 'Guide Utilisateur Nexus', ar: 'دليل مستخدم Nexus', en: 'Nexus User Guide' },
        target: { tabId: 'nexus', groupId: '06-pilotage-gouvernance', audience: 'user' },
      },
    ],
  },
  SOLO_EXPERT: {
    surfaceId: 'nexus_hub',
    preset: 'SOLO_EXPERT',
    badge: {
      fr: 'Nexus · Cerveau BOM Direct (Solo Expert)',
      ar: 'Nexus · عقل الـ BOM المباشر (Solo Expert)',
      en: 'Nexus · Direct BOM Brain (Solo Expert)',
    },
    title: {
      fr: 'Audit & Liaison Directe Machine ⇄ Organes ⇄ PDR',
      ar: 'تدقيق وربط مباشر بين الآلة والأعضاء وقطع الغيار',
      en: 'Direct Machine ⇄ Components ⇄ PDR Audit & Linking',
    },
    subtitle: {
      fr: 'En Solo Expert, Nexus travaille directement sur vos machines réelles et leur BOM physique — sans imposer de couche Blueprint.',
      ar: 'في وضع Solo Expert يعمل Nexus مباشرة على آلاتك الحقيقية وتركيبها الفيزيائي دون إلزامك بطبقة Blueprint.',
      en: 'In Solo Expert, Nexus operates directly on your physical machines and mounted BOM—no Blueprint layer required.',
    },
    philosophyNote: {
      fr: 'Reliez vos organes critiques, pièces d’usure et gammes préventives en un seul écran pour gagner un temps décisif lors des pannes.',
      ar: 'اربط الأعضاء الحرجة وقطع التآكل والخطط الوقائية في شاشة واحدة لاختصار وقت التشخيص عند الأعطال.',
      en: 'Link critical components, wear parts, and preventive tasks in one screen to cut breakdown diagnosis time.',
    },
    sequenceChain: [
      { fr: '1. Audit Parc', ar: '1. فحص الحظيرة', en: '1. Fleet Audit' },
      { fr: '2. Montage Organes/PDR', ar: '2. تركيب الأعضاء والقطع', en: '2. Mount Parts' },
      { fr: '3. Couverture Préventive', ar: '3. التغطية الوقائية', en: '3. PM Coverage' },
    ],
    steps: [
      {
        id: 'nexus_solo_direct',
        order: 1,
        requirement: 'REQUIRED',
        shortTitle: { fr: '1. Compléter BOM', ar: '1. إكمال BOM', en: '1. Complete BOM' },
        title: { fr: 'Relier organes & PDR critiques sur chaque machine', ar: 'ربط الأعضاء وقطع الغيار الحرجة بكل آلة', en: 'Link Critical Components & PDR to Each Machine' },
        summary: { fr: 'Associez directement moteurs, pompes, roulements et courroies à vos machines actives.', ar: 'اربط المحركات والمضخات والمدحرجات والسيور مباشرة بآلاتك النشطة.', en: 'Attach motors, pumps, bearings, and belts directly to your active machines.' },
        whyItMatters: { fr: 'Lors d’un BT ou d’une ronde, la liste exacte des pièces compatibles apparaît immédiatement.', ar: 'أثناء أمر العمل أو الجولة الوقائية تظهر القائمة الدقيقة للقطع المتوافقة فوراً.', en: 'During any WO or PM round, exact compatible parts appear immediately.' },
        unlocks: { fr: 'Accélère la sortie PDR rapide et fiabilise l’historique machine.', ar: 'يسرّع سحب قطع الغيار ويرفع دقة سجل الآلة.', en: 'Speeds up quick PDR issues and strengthens machine history.' },
        proTip: { fr: 'Utilisez les actions rapides de réparation Nexus pour corriger les zones ou liaisons manquantes en 1 clic.', ar: 'استخدم إجراءات الإصلاح السريع في Nexus لتصحيح الروابط الناقصة بنقرة واحدة.', en: 'Use Nexus quick-heal actions to fix missing zones or links in 1 click.' },
        docLink: {
          label: { fr: 'Documentation Nexus', ar: 'توثيق Nexus', en: 'Nexus Documentation' },
          target: { tabId: 'nexus', groupId: '06-pilotage-gouvernance', audience: 'user' },
        },
      },
    ],
    footerDocs: [
      {
        label: { fr: 'Guide Utilisateur Nexus', ar: 'دليل مستخدم Nexus', en: 'Nexus User Guide' },
        target: { tabId: 'nexus', groupId: '06-pilotage-gouvernance', audience: 'user' },
      },
    ],
  },
};

const PREVENTIVE_GUIDANCE: GuidanceFlowDefinition = {
  surfaceId: 'preventive_plan',
  preset: 'TEAM_FULL',
  badge: { fr: 'Guide Préventif & Compteurs', ar: 'دليل الوقائية والعدادات', en: 'Preventive & Meters Guide' },
  title: { fr: 'Maîtriser le Plan Préventif 52 Semaines & Compteurs', ar: 'إتقان الخطة الوقائية (52 أسبوعاً) والعدادات', en: 'Mastering 52-Week & Meter-Based Preventive Maintenance' },
  subtitle: { fr: 'Combinez visites calendaires et seuils horamètres pour prévenir les arrêts imprévus.', ar: 'اجمع بين الجولات الزمنية وعتبات العدادات لمنع التوقفات المفاجئة.', en: 'Combine calendar schedules and operating-meter thresholds to eliminate unexpected breakdowns.' },
  philosophyNote: { fr: 'Chaque exécution crée un enregistrement horodaté immuable et fait avancer automatiquement la prochaine échéance.', ar: 'كل تنفيذ يسجّل أثراً زمنياً ثابتاً ويحدّث موعد الاستحقاق القادم تلقائياً.', en: 'Every execution creates an immutable dated record and automatically advances the next due threshold.' },
  sequenceChain: [
    { fr: '1. Plan & Gamme', ar: '1. الخطة والإجراء', en: '1. Plan & Checklist' },
    { fr: '2. Relevé Compteur', ar: '2. قراءة العداد', en: '2. Meter Reading' },
    { fr: '3. Exécution Horodatée', ar: '3. تنفيذ مؤرخ', en: '3. Dated Execution' },
  ],
  steps: [
    {
      id: 'pm_overview',
      order: 1,
      requirement: 'REQUIRED',
      shortTitle: { fr: '1. Planifier', ar: '1. التخطيط', en: '1. Schedule' },
      title: { fr: 'Créer une gamme calendaire ou compteur', ar: 'إنشاء مهمة وقائية زمنية أو بالعداد', en: 'Create a Calendar or Meter PM Task' },
      summary: { fr: 'Choisissez une machine active, une périodicité et les PDR standards associées.', ar: 'اختر آلة نشطة ودورية التنفيذ وقطع الغيار القياسية المرتبطة بها.', en: 'Select an active machine, recurrence interval, and standard spare parts.' },
      whyItMatters: { fr: 'Assure une couverture préventive mesurable sur le Tableau de Bord.', ar: 'يضمن تغطية وقائية قابلة للقياس في لوحة القيادة.', en: 'Ensures measurable preventive compliance on the Dashboard.' },
      unlocks: { fr: 'Aligne le Cockpit Hebdomadaire, les alertes retard et les rapports mensuels.', ar: 'يغذي قمرة الأسبوع وتنبيهات التأخر والتقارير الشهرية.', en: 'Feeds the Weekly Cockpit, overdue alerts, and monthly reports.' },
      proTip: { fr: 'Utilisez les Guides PDR dans le Référentiel Préventif pour préparer les kits avant l’arrêt.', ar: 'استخدم أدلة PDR في المرجعية الوقائية لتحضير القطع قبل توقف الآلة.', en: 'Use PDR Guides in Preventive Engineering to stage kits ahead of shutdown.' },
      docLink: {
        label: { fr: 'Guide Préventif & Compteurs', ar: 'دليل الصيانة الوقائية', en: 'Preventive Guide' },
        target: { tabId: 'preventive', groupId: '03-preventive-meters', audience: 'user' },
      },
    },
  ],
  footerDocs: [
    {
      label: { fr: 'Guide Préventif', ar: 'دليل الوقائية', en: 'Preventive Guide' },
      target: { tabId: 'preventive', groupId: '03-preventive-meters', audience: 'user' },
    },
  ],
};

const CORRECTIVE_GUIDANCE: GuidanceFlowDefinition = {
  surfaceId: 'corrective_hub',
  preset: 'TEAM_FULL',
  badge: { fr: 'Guide Cycle Correctif DI ➔ BT ➔ Clôture', ar: 'دليل الدورة العلاجية DI ➔ BT ➔ إغلاق', en: 'Corrective Lifecycle Guide' },
  title: { fr: 'Piloter une panne de la DI au Rapport Technique', ar: 'قيادة العطل من الطلب حتى التقرير التقني', en: 'Drive a Breakdown from DI to Technical Report' },
  subtitle: { fr: 'Transitions d’état sécurisées : Demande (DI) ➔ Bon de Travail (BT) ➔ Chrono Live ➔ Clôture & RCA.', ar: 'انتقالات حالة محمية: طلب تدخل (DI) ➔ أمر عمل (BT) ➔ مؤقت مباشر ➔ إغلاق وتحليل السبب الجذري.', en: 'Guarded state transitions: Request (DI) ➔ Work Order (WO) ➔ Live Timer ➔ Closure & RCA.' },
  philosophyNote: { fr: 'Les durées nettes enregistrées alimentent automatiquement le MTTR et le Pareto 80/20.', ar: 'المدد الصافية المسجلة تغذي تلقائياً مؤشر MTTR وتحليل Pareto 80/20.', en: 'Logged net repair durations automatically compute MTTR and 80/20 Pareto rankings.' },
  sequenceChain: [
    { fr: '1. DI', ar: '1. طلب DI', en: '1. DI' },
    { fr: '2. BT & LOTO', ar: '2. BT وعزل LOTO', en: '2. WO & LOTO' },
    { fr: '3. Chrono Live', ar: '3. مؤقت مباشر', en: '3. Live Timer' },
    { fr: '4. Clôture & Pareto', ar: '4. إغلاق وPareto', en: '4. Closure & Pareto' },
  ],
  steps: [
    {
      id: 'cm_overview',
      order: 1,
      requirement: 'REQUIRED',
      shortTitle: { fr: '1. Cycle BT', ar: '1. دورة BT', en: '1. WO Cycle' },
      title: { fr: 'Transformer une DI en BT et tracer les pièces', ar: 'تحويل DI إلى BT وتتبع القطع المستهلكة', en: 'Convert DI to WO and Trace Spare Parts' },
      summary: { fr: 'Qualifiez la panne, consignez l’équipement (LOTO) et clôturez avec cause racine.', ar: 'وصّف العطل، طبّق العزل الآمن LOTO، وأغلق الأمر بتحديد السبب الجذري.', en: 'Qualify the failure, apply LOTO safety lockout, and close with root cause.' },
      whyItMatters: { fr: 'Empêche la perte de mémoire technique et sécurise les coûts PDR.', ar: 'يمنع فقدان الذاكرة التقنية ويضبط تكاليف قطع الغيار.', en: 'Preserves institutional failure memory and secures spare-part costs.' },
      unlocks: { fr: 'Alimente le Pareto pannes, le Rapport A4 et l’enrichissement Nexus.', ar: 'يغذي Pareto الأعطال والتقرير التقني A4 وإثراء Nexus.', en: 'Feeds failure Pareto charts, A4 Reports, and Nexus learning.' },
      proTip: { fr: 'En mode Solo Expert, la clôture valide directement le BT sans passage par la file d’attente.', ar: 'في وضع Solo Expert يعتمد الإغلاق أمر العمل مباشرةً دون انتظار مصادقة.', en: 'In Solo Expert mode, closure validates the WO directly without queuing.' },
      docLink: {
        label: { fr: 'Guide Maintenance Corrective', ar: 'دليل الصيانة العلاجية', en: 'Corrective Guide' },
        target: { tabId: 'corrective_bt', groupId: '04-corrective-di-bt', audience: 'user' },
      },
    },
  ],
  footerDocs: [
    {
      label: { fr: 'Guide Correctif DI/BT', ar: 'دليل الصيانة العلاجية', en: 'Corrective DI/WO Guide' },
      target: { tabId: 'corrective_bt', groupId: '04-corrective-di-bt', audience: 'user' },
    },
  ],
};

/**
 * Pure selector returning the profile-aware contextual guidance definition for any supported GMAO surface.
 */
export function getContextualGuidance(
  surfaceId: GuidanceSurfaceId,
  workspaceProfile?: WorkspaceProfile | null
): GuidanceFlowDefinition {
  const isSolo = workspaceProfile?.preset === 'SOLO_EXPERT';

  switch (surfaceId) {
    case 'dashboard_onboarding':
      return isSolo ? DASHBOARD_SOLO_EXPERT_FLOW : DASHBOARD_TEAM_FULL_FLOW;
    case 'nexus_hub':
      return isSolo ? NEXUS_HUB_GUIDANCE.SOLO_EXPERT : NEXUS_HUB_GUIDANCE.TEAM_FULL;
    case 'preventive_plan':
      return { ...PREVENTIVE_GUIDANCE, preset: isSolo ? 'SOLO_EXPERT' : 'TEAM_FULL' };
    case 'corrective_hub':
      return { ...CORRECTIVE_GUIDANCE, preset: isSolo ? 'SOLO_EXPERT' : 'TEAM_FULL' };
    default:
      return isSolo ? DASHBOARD_SOLO_EXPERT_FLOW : DASHBOARD_TEAM_FULL_FLOW;
  }
}
