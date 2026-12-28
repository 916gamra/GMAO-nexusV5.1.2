import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import AnimatedPage from '../../components/common/AnimatedPage';
import PageHeaderIcon from '../../components/common/PageHeaderIcon';
import Action3DButton from '../../components/common/Action3DButton';
import {
  BookOpen,
  Boxes,
  Search,
  ExternalLink,
  Code2,
  UserCheck,
  Layers,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Clock,
  FileText,
  ArrowUpRight,
  Cpu,
  Wrench,
  CalendarClock,
  Factory,
  BarChart3,
  Settings,
  LayoutGrid,
  X,
  Compass,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useTranslation } from '../../../i18n/I18nContext';
import {
  isTabVisibleInWorkspace,
  useWorkspaceProfile,
} from '../../../core/workspace/workspaceProfile';
import {
  canNavigateToGuideTab,
  consumeGuideDeepLink,
  executeGuideTabNavigation,
  findGuideDocForTab,
  getQuickTrackForUser,
  GUIDE_DEEP_LINK_EVENT,
  resolveGuideInternalHref,
  SOLO_EXPERT_QUICK_TRACK,
  type GuideDeepLinkTarget,
} from './guideNavigation';

interface GuideViewProps {
  onNavigateToTab?: (tabId: string) => void;
}

interface ParsedMarkdownDoc {
  id: string;
  groupId: string;
  groupTitle: string;
  docType: 'architecture' | 'page';
  audience: 'developer' | 'user';
  tabId?: string;
  title: string;
  subtitle?: string;
  summary: string;
  relatedTabs: string[];
  body: string;
  filePath: string;
}

type GuideLang = 'fr' | 'ar' | 'en';

interface RoadmapGroupMeta {
  groupId: string;
  number: string;
  title: Record<GuideLang, string>;
  description: Record<GuideLang, string>;
  icon: React.ComponentType<{ className?: string }>;
  tabs: { tabId: string; label: string }[];
}

const MODULE_ROADMAP: RoadmapGroupMeta[] = [
  {
    groupId: '01-stock-pdr',
    number: '01',
    title: {
      fr: 'Stock PDR, Mouvements & Commandes (PO)',
      ar: 'مخزون قطع الغيار (PDR) والحركات وأوامر الشراء (PO)',
      en: 'Spare Parts Stock (PDR), Movements & Purchase Orders',
    },
    description: {
      fr: 'Hiérarchie PDR 3 niveaux (Groupes ➔ Types ➔ Désignations/SKU), générateur ISO 22745 & anti-doublons, Inventaire Tournant ABC (IRA %), Prévision MRP / Jours de Couverture (DoC), Seuil Dynamique ROP & Simulateur Poisson/Palm (pièces lentes critiques) : inventaire O(1), Réservé/Dispo Net, achats PO avec déblocage auto des BT EN_ATTENTE_PDR en TEAM_FULL ; référentiel autonome et liaison directe BT/PM en SOLO_EXPERT.',
      ar: 'هرمية قطع الغيار من 3 مستويات، مولد ISO 22745، الجرد الدوري ABC ومؤشر IRA %، التنبؤ الديناميكي MRP وأيام التغطية (DoC) ونقطة الطلب ROP ومحاكي بواسون/Palm للقطع الحرجة البطيئة: جرد O(1)، المحجوز والمتاح الصافي، وأوامر الشراء PO مع فك حجز BT المنتظرة تلقائياً في الفريق الكامل؛ وكتالوج مستقل وربط مباشر في Solo Expert.',
      en: '3-level PDR hierarchy, ISO 22745 Noun-Modifier, ABC Cycle Counting (IRA %), Stock MRP / DoC / Dynamic ROP & Poisson/Palm critical spares optimizer: O(1) stock, Reserved/Net Available, PO procurement with automatic EN_ATTENTE_PDR WO unblocking in Full Team; autonomous catalog and direct WO/PM linkage in Solo Expert.',
    },
    icon: Boxes,
    tabs: [
      { tabId: 'stock', label: 'Stock Articles & PO' },
      { tabId: 'sortie', label: 'Sortie & Entrée Rapide' },
      { tabId: 'pdr_groups', label: 'Groupes PDR' },
      { tabId: 'types', label: 'Types PDR' },
      { tabId: 'designations', label: 'Désignations PDR' },
    ],
  },
  {
    groupId: '02-parc-machines',
    number: '02',
    title: {
      fr: 'Parc Machines, Blueprints & Architecture 3-Tiers',
      ar: 'حظيرة الآلات والمخططات المعرفية (Blueprints) والهندسة ثلاثية الطبقات',
      en: 'Machine Fleet, Blueprints & 3-Tier Architecture',
    },
    description: {
      fr: 'Machines enregistrées, hiérarchie opérationnelle (MACHINE / LINE), sous-systèmes IEC 81346 (SYS-CTRL / PWR / MECH / UTIL) & Functional Location Tags, Familles ➔ Templates ➔ Machines, Blueprints cognitifs et Passeport Santé 360° avec BOM As-Built.',
      ar: 'الآلات المسجلة، تجميع الخطوط (MACHINE / LINE)، الأنظمة الفرعية IEC 81346 ووسوم التموقع الوظيفي، هرمية العائلات ➔ النماذج ➔ الآلات، المخططات المعرفية وجواز الصحة 360° مع شجرة BOM الفعلية.',
      en: 'Registered machines, operational line grouping (MACHINE / LINE), IEC 81346 Sub-Systems & Functional Location Tags, Families ➔ Templates ➔ Machines, cognitive Blueprints, and 360° Health Passport with As-Built BOM.',
    },
    icon: Factory,
    tabs: [
      { tabId: 'machines', label: 'Machines Enregistrées' },
      { tabId: 'families', label: 'Familles de Machines' },
      { tabId: 'templates', label: 'Modèles (Templates)' },
      { tabId: 'blueprints', label: 'Blueprints Machines' },
      { tabId: 'nexus', label: 'Arborescence Nexus' },
    ],
  },
  {
    groupId: '03-preventive-meters',
    number: '03',
    title: {
      fr: 'Maintenance Préventive & Compteurs (Meter PM)',
      ar: 'الصيانة الوقائية ومتابعة العدادات (Meter PM)',
      en: 'Preventive Maintenance & Operating Meters',
    },
    description: {
      fr: '4 espaces actifs en TEAM_FULL & SOLO_EXPERT : Cockpit hebdomadaire + 6 vues planning (dont Charge & Capacité Préventif+Correctif avec garde HSE & rééquilibrage 1-clic), Auto-Ordonnancement sous contraintes (Simulated Annealing : compétences, kit PDR, fenêtre d’arrêt), Checklists PM structurées avec Auto-DI, stratégies EN 13306, Kitting PM 7j, Horomètres/CBM OLS & SEC, et Référentiel AFNOR/ISO 14224.',
      ar: '4 فضاءات نشطة في TEAM_FULL وSOLO_EXPERT: قمرة الأسبوع + 6 عروض تخطيط (منها موازن الحمل والسعة مع حارس HSE)، الجدولة المثلى بالقيود (Simulated Annealing: المهارات والتجهيز ونوافذ التوقف)، قوائم فحص PM مهيكلة مع Auto-DI، حزم القطع Kitting 7j، العدادات/CBM OLS وكفاءة الطاقة SEC، ومرجعية AFNOR/ISO 14224.',
      en: '4 active workspaces in TEAM_FULL & SOLO_EXPERT: Weekly Cockpit + 6 planning views (including Technician Capacity & HSE Balancer), Constraint Auto-Scheduler (Simulated Annealing: skills, kit readiness, shutdown windows), structured PM Checklists with Auto-DI, 7-day PM Kitting, Operating Meters/CBM OLS & Energy SEC, and AFNOR/ISO 14224 catalog.',
    },
    icon: CalendarClock,
    tabs: [
      { tabId: 'preventive', label: 'Planning & Compteurs Préventifs' },
      { tabId: 'preventive_referentiel', label: 'Ingénierie & Référentiel Préventif' },
    ],
  },
  {
    groupId: '04-corrective-di-bt',
    number: '04',
    title: {
      fr: 'Maintenance Corrective (DI / BT, Atelier Mécanique & Clôture)',
      ar: 'الصيانة العلاجية (DI / BT، الورشة الميكانيكية والإغلاق)',
      en: 'Corrective Maintenance (DI / WO, Workshop & Closure)',
    },
    description: {
      fr: 'Cycle complet en TEAM_FULL, CENTRAL_COORDINATOR & SOLO_EXPERT : DI avec alerte Garantie/OEM ➔ BT avec Watchdog SLA, Matrice RCM, Assistant Bayésien ISO 14224 (ΔH/min), Opportunité PM Knapsack 0/1 & Journal Photos WebP hors-ligne ➔ LOTO ➔ Besoins (BES), déblocage auto PO & Atelier (BR/RECT) ➔ Clôture, RCA A4, Graphe Causal IEC 81346, Fiabilité Weibull & Anti-Gaming KPI.',
      ar: 'الدورة الكاملة في TEAM_FULL وCENTRAL_COORDINATOR وSOLO_EXPERT: طلب DI مع تنبيه الضمان ➔ أمر العمل BT مع مراقب SLA ومصفوفة RCM والمساعد البايزي ISO 14224 ودمج الوقائي الانتهازي Knapsack 0/1 وسجل الصور WebP دون اتصال ➔ عزل LOTO ➔ الاحتياجات وفك الحجز مع PO والورشة ➔ الإغلاق وRCA وبيان التبعية IEC 81346 وموثوقية Weibull وAnti-Gaming KPI.',
      en: 'Full workflow across TEAM_FULL, CENTRAL_COORDINATOR & SOLO_EXPERT: DI with live Warranty/OEM Guard ➔ WO with SLA Watchdog, RCM Matrix, Bayesian ISO 14224 Diagnostic Assistant, 0/1 Knapsack Opportunistic PM & offline WebP Photos ➔ LOTO ➔ Need Requests, PO auto-unblock & Workshop ➔ Closure, A4 RCA, IEC 81346 Causal Graph, Weibull & Anti-Gaming KPIs.',
    },
    icon: Wrench,
    tabs: [
      { tabId: 'corrective_di', label: 'Demandes d’Intervention (DI)' },
      { tabId: 'corrective_bt', label: 'Bons de Travail (BT)' },
      { tabId: 'corrective_live', label: 'Intervention Live (Chrono)' },
      { tabId: 'corrective_atelier', label: 'Atelier Mécanique (BR / RECT)' },
      { tabId: 'corrective_cloture', label: 'Clôture & Retour d’Expérience' },
      { tabId: 'corrective_history', label: 'Historique & Pièces Correctives' },
      { tabId: 'corrective_referentiel', label: 'Catalogue Symptômes / Causes' },
    ],
  },
  {
    groupId: '05-entrepot-organes',
    number: '05',
    title: {
      fr: 'Entrepôt Organes & Pièces Détachées',
      ar: 'مستودع الأعضاء الدوّارة وقطع الورشة (Entrepôt)',
      en: 'Rotating Components & Workshop Parts Warehouse',
    },
    description: {
      fr: 'Double hiérarchie 4 niveaux identique en TEAM_FULL & SOLO_EXPERT : Organes rotatifs (avec Tag IEC 81346, Échange Standard Atomique Swap, plans PM/PDR par Modèle et Master Update) et Pièces d’atelier, santé technique, archivage sécurisé et export Type B.',
      ar: 'هرمية مزدوجة من 4 مستويات مطابقة في TEAM_FULL وSOLO_EXPERT: الأعضاء الدوّارة (مع وسم IEC 81346 والتبديل الذري Swap وخطط PM/PDR بالـ CompTemplate وتحديث Master Update) وقطع الورشة مع الصحة التقنية والأرشفة الآمنة.',
      en: 'Dual 4-level hierarchy identical in TEAM_FULL & SOLO_EXPERT: rotating Components (with IEC 81346 Functional Tags, Atomic Asset Swap, CompTemplate default PM/PDR & Master Update) and Workshop Parts, technical health, safe archive, and Type B export.',
    },
    icon: Cpu,
    tabs: [
      { tabId: 'entrepot', label: 'Entrepôt Organes & Pièces' },
      { tabId: 'comp_groups', label: 'Groupes d’Organes' },
      { tabId: 'comp_families', label: 'Familles d’Organes' },
      { tabId: 'comp_templates', label: 'Modèles d’Organes' },
      { tabId: 'part_groups', label: 'Groupes de Pièces (Parts)' },
      { tabId: 'part_types', label: 'Types de Pièces' },
      { tabId: 'part_designations', label: 'Désignations de Pièces' },
    ],
  },
  {
    groupId: '06-pilotage-gouvernance',
    number: '06',
    title: {
      fr: 'Pilotage, Finance & Validation Maker-Checker',
      ar: 'القيادة والمالية والتقارير ومركز الاعتماد (Maker-Checker)',
      en: 'Governance, Finance, Reports & Maker-Checker Validation',
    },
    description: {
      fr: 'Tableau de bord exécutif, Tableau d’Actions Atelier, Conformité Légale (VGP/Q18, SLA, Scorecard OTIF, Garanties & HSE), Cockpit KPI Anti-Gaming & EN 13306, Budgets, TCO & Simulation Cycle de Vie ISO 55000 (Monte Carlo EAC / P95 VaR & Weibull), rapports (Perte de Production), validation Maker-Checker, Zones & Plan 2D, Utilisateurs et Système Général.',
      ar: 'لوحة القيادة التنفيذية، لوحة إجراءات الورشة، الامتثال الصناعي وبطاقة الموردين OTIF والضمانات وHSE، قمرة KPI Anti-Gaming، الميزانيات وTCO ومحاكاة دورة الحياة ISO 55000 (Monte Carlo EAC / P95 VaR وWeibull)، التقارير التنفيذية، مركز المصادقة، المناطق والمخطط 2D وفريق الميدان.',
      en: 'Executive dashboard, Workshop Action Board, Industrial Compliance Hub (VGP/Q18, SLA, Vendor OTIF, Warranties & HSE), Anti-Gaming KPIs, Budgets, TCO & ISO 55000 Lifecycle Simulator (Monte Carlo EAC / P95 VaR & Weibull), executive reports, Maker-Checker validation, Zones & 2D Layout, Field Team, and General System.',
    },
    icon: BarChart3,
    tabs: [
      { tabId: 'dashboard', label: 'Tableau de Bord' },
      { tabId: 'action_board', label: 'Tableau d’Actions & Notes Atelier' },
      { tabId: 'compliance_hub', label: 'Conformité Légale, Contrats SLA & HSE' },
      { tabId: 'validation_center', label: 'Centre de Validation' },
      { tabId: 'finance', label: 'Coûts & Budgets' },
      { tabId: 'shift_weekly_report', label: 'Rapport Vacation / Hebdo & Passation' },
      { tabId: 'executive_report', label: 'Rapport Mensuel Exécutif' },
      { tabId: 'utilisateurs', label: 'Utilisateurs, Équipe & Habilitations HSE' },
      { tabId: 'zones', label: 'Zones, Ateliers & Plan 2D' },
      { tabId: 'equipment', label: 'Équipements & Système Général' },
      { tabId: 'nexus', label: 'Nexus (Nomenclature As-Built & Jumeaux)' },
    ],
  },
  {
    groupId: '07-settings-systeme',
    number: '07',
    title: {
      fr: 'Paramètres Système, Sauvegardes & Registre d’Audit',
      ar: 'إعدادات النظام والنسخ الاحتياطي وسجل التدقيق',
      en: 'System Settings, Backups & Append-Only Audit Ledger',
    },
    description: {
      fr: 'Supervision IndexedDB Primary, Dossier Local GMAO_Data/ (29 fichiers JSON + ZIP CRC-32), injection structurée Type A (JSON & Excel), synchronisation LAN SQLite, Centre de Preuve & Zero-Trust (Diagnostic Live CERT-NEXUS, Chaîne SHA-256, Preuve Math & Excel, Présence QR HMAC, Coffre Souverain HTML), inspecteur JSON lecture seule, registre d’audit append-only, apparence et devises ISO.',
      ar: 'إشراف IndexedDB Primary ومجلد البيانات المحلي GMAO_Data/ (29 ملف JSON وZIP CRC-32)، الاستيراد المهيكل Type A (JSON وExcel)، مزامنة الشبكة المحلية LAN SQLite، مركز البرهان والثقة الصفرية Zero-Trust (التشخيص الذاتي CERT-NEXUS، سلسلة SHA-256، براهين Excel الحية، التحقق QR HMAC، والخزنة السيادية HTML)، فاحص JSON وسجل التدقيق، المظهر والعملات ISO.',
      en: 'IndexedDB Primary supervision, local GMAO_Data/ Folder Store (29 JSON files + CRC-32 ZIP), structured Type A ingestion (JSON & Excel), LAN SQLite sync, Zero-Trust & Proof Center (Live Self-Diagnostic CERT-NEXUS, SHA-256 Audit Chain, Glass-Box Excel Proofs, HMAC QR Presence, Sovereign Offline HTML Vault), read-only JSON inspector, append-only audit ledger, appearance, and ISO currencies.',
    },
    icon: Settings,
    tabs: [
      { tabId: 'settings', label: 'Supervision & Stockage' },
      { tabId: 'settings_mvt_logic', label: 'Logique & Flux Mouvements' },
      { tabId: 'settings_injection', label: 'Injection Structurée (Type A)' },
      { tabId: 'settings_directory', label: 'Dossier Partagé & Sync LAN' },
      { tabId: 'settings_matching', label: 'Appairage & Audit' },
      { tabId: 'settings_json_editor', label: 'Inspecteur JSON SSOT' },
      { tabId: 'settings_backup_audit', label: 'Sauvegardes & Audit Ledger' },
      { tabId: 'settings_admin', label: 'Compte Admin & Coffre-Fort' },
      { tabId: 'settings_workspace_modes', label: 'Modes d’Exploitation (Équipe / Solo Expert / Solo Light)' },
      { tabId: 'settings_performance', label: 'Performance & Cache' },
      { tabId: 'settings_currency', label: 'Devises & Fiscalité ISO' },
      { tabId: 'appearance', label: 'Apparence & Ergonomie' },
    ],
  },
];

const TAB_TO_GROUP_MAP: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const group of MODULE_ROADMAP) {
    for (const tab of group.tabs) {
      if (!map[tab.tabId]) {
        map[tab.tabId] = group.groupId;
      }
    }
  }
  map.corrective_pieces = '04-corrective-di-bt';
  map.corrective_analyse = '04-corrective-di-bt';
  return map;
})();

const TAB_LABELS: Record<string, string> = {
  stock: 'Stock Articles & PO',
  sortie: 'Sortie & Entrée Rapide',
  pdr_groups: 'Groupes PDR',
  types: 'Types PDR',
  designations: 'Désignations PDR',
  machines: 'Machines Enregistrées',
  families: 'Familles Machines',
  templates: 'Modèles Machines',
  blueprints: 'Blueprints Machines',
  nexus: 'Arborescence Nexus',
  preventive: 'Planning Préventif',
  preventive_referentiel: 'Référentiel Préventif',
  corrective: 'Maintenance Corrective',
  corrective_di: 'Demandes (DI)',
  corrective_bt: 'Bons de Travail (BT)',
  corrective_live: 'Intervention Live (Chrono)',
  corrective_atelier: 'Atelier Mécanique (BR / RECT)',
  corrective_cloture: 'Clôture BT',
  corrective_analyse: 'Analyse Corrective & Pareto',
  corrective_history: 'Historique Correctif',
  corrective_pieces: 'Pièces Consommées en Correctif',
  corrective_referentiel: 'Catalogue Données Correctives',
  entrepot: 'Entrepôt Organes & Pièces',
  comp_groups: 'Groupes d’Organes',
  comp_families: 'Familles d’Organes',
  comp_templates: 'Modèles d’Organes',
  part_groups: 'Groupes de Pièces (Parts)',
  part_types: 'Types de Pièces',
  part_designations: 'Désignations de Pièces',
  action_board: 'Tableau d’Actions & Notes Atelier',
  compliance_hub: 'Conformité & Contrats (VGP / SLA / HSE)',
  validation_center: 'Centre de Validation (Maker-Checker)',
  finance: 'Coûts & Budgets',
  shift_weekly_report: 'Rapport Vacation / Hebdo & Passation',
  executive_report: 'Rapport Mensuel Exécutif',
  dashboard: 'Tableau de Bord',
  zones: 'Zones, Ateliers & Plan 2D',
  utilisateurs: 'Utilisateurs & Habilitations HSE',
  equipment: 'Équipements & Système Général',
  settings: 'Supervision & Stockage',
  settings_mvt_logic: 'Logique des Mouvements',
  settings_injection: 'Injection Structurée (Type A)',
  settings_directory: 'Dossier Partagé & Sync LAN',
  settings_matching: 'Appairage & Réconciliation',
  settings_json_editor: 'Inspecteur JSON SSOT',
  settings_backup_audit: 'Sauvegardes & Audit Ledger',
  settings_admin: 'Compte Admin & Coffre-Fort',
  settings_workspace_modes: 'Modes d’Exploitation (Équipe / Solo Expert / Solo Light)',
  settings_performance: 'Performance & Cache',
  settings_currency: 'Devises & Fiscalité ISO',
  appearance: 'Apparence & Ergonomie',
};

// Lazy markdown loader (splits all 62 docs out of the initial GuideView JS bundle)
const lazyMarkdownLoaders = import.meta.glob('/docs/modules/**/*.md', {
  query: '?raw',
  import: 'default',
}) as Record<string, () => Promise<string>>;

interface DocPathIndexEntry {
  filePath: string;
  groupId: string;
  docType: 'architecture' | 'page';
  audience: 'developer' | 'user';
}

const DOC_PATH_INDEX: DocPathIndexEntry[] = Object.keys(lazyMarkdownLoaders)
  .sort((a, b) => a.localeCompare(b))
  .map((filePath) => {
    const match = filePath.match(/\/docs\/modules\/([^/]+)\/([^/]+)$/);
    const groupId = match?.[1] || '01-stock-pdr';
    const fileName = match?.[2] || '';
    const isArch = fileName === 'GROUP_ARCHITECTURE.md' || fileName.startsWith('page-dev-');
    return {
      filePath,
      groupId,
      docType: isArch ? 'architecture' : 'page',
      audience: isArch ? 'developer' : 'user',
    };
  });

const parsedDocCache = new Map<string, ParsedMarkdownDoc>();

function sortParsedDocs(docs: ParsedMarkdownDoc[]): ParsedMarkdownDoc[] {
  return [...docs].sort((a, b) => {
    if (a.groupId !== b.groupId) return a.groupId.localeCompare(b.groupId);
    if (a.docType !== b.docType) return a.docType === 'page' ? -1 : 1;
    return a.filePath.localeCompare(b.filePath);
  });
}

function parseFrontmatter(raw: string, filePath: string): ParsedMarkdownDoc {
  const normalized = raw.replace(/\r\n/g, '\n');
  let body = normalized;
  const meta: Record<string, string | string[]> = {};

  if (normalized.startsWith('---\n')) {
    const endIdx = normalized.indexOf('\n---\n', 4);
    if (endIdx !== -1) {
      const fmBlock = normalized.slice(4, endIdx);
      body = normalized.slice(endIdx + 5).trim();
      let currentArrayKey: string | null = null;

      for (const line of fmBlock.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (trimmed.startsWith('- ') && currentArrayKey) {
          const arr = (meta[currentArrayKey] as string[]) || [];
          arr.push(trimmed.slice(2).trim());
          meta[currentArrayKey] = arr;
          continue;
        }
        const colonIdx = line.indexOf(':');
        if (colonIdx !== -1) {
          const key = line.slice(0, colonIdx).trim();
          const val = line.slice(colonIdx + 1).trim();
          if (!val) {
            currentArrayKey = key;
            meta[key] = [];
          } else {
            currentArrayKey = null;
            meta[key] = val;
          }
        }
      }
    }
  }

  // Strip top H1 from body if it duplicates title
  const bodyWithoutDuplicateH1 = body.replace(/^#\s+[^\n]+\n+/, '');

  return {
    id: (meta.id as string) || filePath,
    groupId: (meta.groupId as string) || '01-stock-pdr',
    groupTitle: (meta.groupTitle as string) || 'Documentation GMAO',
    docType: ((meta.docType as string) === 'architecture' ? 'architecture' : 'page'),
    audience: ((meta.audience as string) === 'developer' ? 'developer' : 'user'),
    tabId: meta.tabId as string | undefined,
    title: (meta.title as string) || filePath,
    subtitle: meta.subtitle as string | undefined,
    summary: (meta.summary as string) || '',
    relatedTabs: Array.isArray(meta.relatedTabs) ? meta.relatedTabs : [],
    body: bodyWithoutDuplicateH1,
    filePath,
  };
}

function renderInlineFormatting(
  text: string,
  onOpenHref?: (href: string) => void,
  depth = 0
): React.ReactNode[] {
  if (depth > 3) {
    return [<React.Fragment key={0}>{text}</React.Fragment>];
  }
  // Handle inline code `...`, math $...$, bold **...**, markdown links [label](href), and italics *...*
  const tokens = text.split(/(`[^`]+`|\$[^$]+\$|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)|\*[^*\n]+\*)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length >= 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11.5px] text-amber-800 dark:text-amber-300 font-semibold"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith('$') && tok.endsWith('$') && tok.length >= 2) {
      const cleanFormula = tok
        .slice(1, -1)
        .replace(/\\text\{([^}]+)\}/g, '$1')
        .replace(/\\times/g, '×')
        .replace(/\\le/g, '≤')
        .replace(/\\ge/g, '≥')
        .replace(/\\rightarrow/g, '➔')
        .replace(/\\sum/g, '∑')
        .replace(/\\max/g, 'max')
        .replace(/\\min/g, 'min')
        .replace(/\\left\(/g, '(')
        .replace(/\\right\)/g, ')')
        .replace(/\\_/g, '_')
        .replace(/\\/g, ' ');
      return (
        <span
          key={idx}
          className="px-2 py-0.5 mx-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 font-mono text-xs font-bold text-amber-900 dark:text-amber-200"
        >
          {cleanFormula}
        </span>
      );
    }
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-900 dark:text-slate-100">
          {renderInlineFormatting(tok.slice(2, -2), onOpenHref, depth + 1)}
        </strong>
      );
    }
    if (tok.startsWith('[') && tok.includes('](') && tok.endsWith(')')) {
      const match = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (match) {
        const [, label, rawHref] = match;
        const href = rawHref.trim();
        if (/^https?:\/\//i.test(href)) {
          return (
            <a
              key={idx}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-amber-700 dark:text-amber-400 underline decoration-amber-400/70 underline-offset-2 hover:text-amber-900 dark:hover:text-amber-200"
            >
              {label}
            </a>
          );
        }
        if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href) && onOpenHref) {
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onOpenHref(href)}
              className="font-semibold text-amber-700 dark:text-amber-400 underline decoration-amber-400/70 underline-offset-2 hover:text-amber-900 dark:hover:text-amber-200 cursor-pointer"
            >
              {label}
            </button>
          );
        }
        return <React.Fragment key={idx}>{label}</React.Fragment>;
      }
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return (
        <em key={idx} className="italic text-slate-800 dark:text-slate-200">
          {renderInlineFormatting(tok.slice(1, -1), onOpenHref, depth + 1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{tok}</React.Fragment>;
  });
}

export function MarkdownBodyRenderer({
  markdown,
  onOpenHref,
}: {
  markdown: string;
  onOpenHref?: (href: string) => void;
}) {
  const blocks = useMemo(() => {
    const lines = markdown.split('\n');
    const result: Array<
      | { type: 'h2'; text: string }
      | { type: 'h3'; text: string }
      | { type: 'hr' }
      | { type: 'blockquote'; lines: string[] }
      | { type: 'code'; code: string }
      | { type: 'formula'; formula: string }
      | { type: 'table'; headers: string[]; rows: string[][] }
      | { type: 'ul'; items: string[] }
      | { type: 'ol'; items: string[] }
      | { type: 'p'; text: string }
    > = [];

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      if (trimmed === '---') {
        result.push({ type: 'hr' });
        i++;
        continue;
      }

      if (trimmed.startsWith('## ')) {
        result.push({ type: 'h2', text: trimmed.slice(3).trim() });
        i++;
        continue;
      }

      if (trimmed.startsWith('### ')) {
        result.push({ type: 'h3', text: trimmed.slice(4).trim() });
        i++;
        continue;
      }

      // Block math $$...$$
      if (trimmed.startsWith('$$')) {
        const formulaLines: string[] = [];
        if (trimmed.endsWith('$$') && trimmed.length > 4) {
          formulaLines.push(trimmed.slice(2, -2));
          i++;
        } else {
          i++;
          while (i < lines.length && !lines[i].trim().endsWith('$$')) {
            formulaLines.push(lines[i]);
            i++;
          }
          if (i < lines.length) i++;
        }
        const cleanFormula = formulaLines
          .join(' ')
          .replace(/\\text\{([^}]+)\}/g, '$1')
          .replace(/\\times/g, '×')
          .replace(/\\le/g, '≤')
          .replace(/\\ge/g, '≥')
          .replace(/\\sum/g, '∑')
          .replace(/\\max/g, 'max')
          .replace(/\\min/g, 'min')
          .replace(/\\left\(/g, '(')
          .replace(/\\right\)/g, ')')
          .replace(/\\_/g, '_')
          .replace(/\\/g, ' ');
        result.push({ type: 'formula', formula: cleanFormula.trim() });
        continue;
      }

      // Code block ```
      if (trimmed.startsWith('```')) {
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        result.push({ type: 'code', code: codeLines.join('\n') });
        continue;
      }

      // Table | ... |
      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        const tableLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          tableLines.push(lines[i].trim());
          i++;
        }
        if (tableLines.length >= 2) {
          const parseRow = (r: string) =>
            r
              .slice(1, -1)
              .split('|')
              .map((c) => c.trim());
          const headers = parseRow(tableLines[0]);
          const rows = tableLines
            .slice(2)
            .filter((r) => !/^\|[\s:-]+\|$/.test(r))
            .map(parseRow);
          result.push({ type: 'table', headers, rows });
        }
        continue;
      }

      // Unordered list
      if (trimmed.startsWith('- ')) {
        const items: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('- ')) {
          items.push(lines[i].trim().slice(2).trim());
          i++;
        }
        result.push({ type: 'ul', items });
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && (/^\d+\.\s+/.test(lines[i].trim()) || lines[i].startsWith('   - '))) {
          const currentTrimmed = lines[i].trim();
          if (/^\d+\.\s+/.test(currentTrimmed)) {
            items.push(currentTrimmed.replace(/^\d+\.\s+/, ''));
          } else if (items.length > 0) {
            items[items.length - 1] += ` — ${currentTrimmed.replace(/^-\s+/, '')}`;
          }
          i++;
        }
        result.push({ type: 'ol', items });
        continue;
      }

      // Blockquote > ...
      if (trimmed.startsWith('>')) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          const stripped = lines[i].trim().replace(/^>\s?/, '');
          if (stripped) quoteLines.push(stripped);
          i++;
        }
        if (quoteLines.length > 0) {
          result.push({ type: 'blockquote', lines: quoteLines });
        }
        continue;
      }

      // Paragraph
      const pLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !lines[i].trim().startsWith('#') &&
        !lines[i].trim().startsWith('>') &&
        !lines[i].trim().startsWith('- ') &&
        !/^\d+\.\s+/.test(lines[i].trim()) &&
        !lines[i].trim().startsWith('|') &&
        !lines[i].trim().startsWith('```') &&
        !lines[i].trim().startsWith('$$') &&
        lines[i].trim() !== '---'
      ) {
        pLines.push(lines[i].trim());
        i++;
      }
      result.push({ type: 'p', text: pLines.join(' ') });
    }

    return result;
  }, [markdown]);

  return (
    <div className="space-y-4">
      {blocks.map((block, index) => {
        if (block.type === 'hr') {
          return <hr key={index} className="border-slate-200 dark:border-slate-800 my-5" />;
        }
        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={index}
              className="border-l-4 border-amber-500 bg-amber-50/60 dark:bg-amber-950/30 px-4 py-3 rounded-r-2xl text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 space-y-1.5 leading-relaxed"
            >
              {block.lines.map((qLine, qi) => (
                <p key={qi}>{renderInlineFormatting(qLine, onOpenHref)}</p>
              ))}
            </blockquote>
          );
        }
        if (block.type === 'h2') {
          return (
            <div key={index} className="pt-3 pb-1 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-2.5">
              <span className="w-1.5 h-5 rounded-full bg-amber-500 shrink-0" />
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight">
                {renderInlineFormatting(block.text, onOpenHref)}
              </h2>
            </div>
          );
        }
        if (block.type === 'h3') {
          return (
            <h3 key={index} className="text-sm font-extrabold text-slate-900 dark:text-slate-100 pt-2 flex items-center gap-2">
              <ChevronRight className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{renderInlineFormatting(block.text, onOpenHref)}</span>
            </h3>
          );
        }
        if (block.type === 'formula') {
          return (
            <div
              key={index}
              className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-50/90 to-orange-50/50 dark:from-amber-950/40 dark:to-orange-950/20 border border-amber-200/80 dark:border-amber-800/60 font-mono text-xs sm:text-sm font-bold text-slate-900 dark:text-amber-200 text-center shadow-2xs"
            >
              {block.formula}
            </div>
          );
        }
        if (block.type === 'code') {
          return (
            <pre
              key={index}
              className="p-4 rounded-2xl bg-slate-900 dark:bg-slate-950 text-amber-300 font-mono text-xs overflow-x-auto border border-slate-800 leading-relaxed"
            >
              <code>{block.code}</code>
            </pre>
          );
        }
        if (block.type === 'table') {
          return (
            <div key={index} className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-black uppercase tracking-wider text-[10.5px]">
                    {block.headers.map((h, hi) => (
                      <th key={hi} className="py-2.5 px-3.5">
                        {renderInlineFormatting(h, onOpenHref)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 bg-white dark:bg-slate-900">
                  {block.rows.map((row, ri) => (
                    <tr key={ri} className="hover:bg-amber-50/40 dark:hover:bg-amber-950/20 transition-colors">
                      {row.map((cell, ci) => (
                        <td key={ci} className="py-2.5 px-3.5 text-slate-700 dark:text-slate-300 leading-relaxed">
                          {renderInlineFormatting(cell, onOpenHref)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={index} className="space-y-2 pl-1">
              {block.items.map((item, ii) => (
                <li key={ii} className="flex items-start gap-2.5 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-2 shrink-0" />
                  <div className="flex-1">{renderInlineFormatting(item, onOpenHref)}</div>
                </li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={index} className="space-y-2.5 pl-1">
              {block.items.map((item, ii) => (
                <li key={ii} className="flex items-start gap-2.5 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  <span className="w-5 h-5 rounded-lg bg-amber-100 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-300 font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                    {ii + 1}
                  </span>
                  <div className="flex-1">{renderInlineFormatting(item, onOpenHref)}</div>
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={index} className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
            {renderInlineFormatting(block.text, onOpenHref)}
          </p>
        );
      })}
    </div>
  );
}

export default function GuideView({ onNavigateToTab }: GuideViewProps) {
  const { currentUser } = useAuth();
  const { t, language } = useTranslation();
  const workspaceProfile = useWorkspaceProfile();
  const isSoloExpertActive = workspaceProfile.preset === 'SOLO_EXPERT';
  const langKey: GuideLang = language === 'ar' || language === 'en' ? language : 'fr';

  const [allDocs, setAllDocs] = useState<ParsedMarkdownDoc[]>(() =>
    sortParsedDocs(Array.from(parsedDocCache.values()))
  );
  const [isLoadingDocs, setIsLoadingDocs] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [audienceFilter, setAudienceFilter] = useState<'all' | 'user' | 'developer'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const stripContainerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const totalDocsCount = DOC_PATH_INDEX.length;
  const isReaderOpen = selectedGroupId !== null;
  const quickTrack = useMemo(
    () => getQuickTrackForUser(currentUser, workspaceProfile),
    [currentUser, workspaceProfile]
  );

  const docsCountByGroup = useMemo(() => {
    const counts: Record<string, { total: number; pages: number; arch: number }> = {};
    for (const entry of DOC_PATH_INDEX) {
      if (!counts[entry.groupId]) counts[entry.groupId] = { total: 0, pages: 0, arch: 0 };
      counts[entry.groupId].total += 1;
      if (entry.docType === 'page') counts[entry.groupId].pages += 1;
      else counts[entry.groupId].arch += 1;
    }
    return counts;
  }, []);

  const ensureGroupLoaded = useCallback(async (groupId: string): Promise<ParsedMarkdownDoc[]> => {
    const targetPaths =
      groupId === 'all'
        ? DOC_PATH_INDEX.map((e) => e.filePath)
        : DOC_PATH_INDEX.filter((e) => e.groupId === groupId).map((e) => e.filePath);

    const missing = targetPaths.filter((p) => !parsedDocCache.has(p));
    if (missing.length > 0) {
      if (isMountedRef.current) setIsLoadingDocs(true);
      try {
        const loaded = await Promise.all(
          missing.map(async (filePath) => {
            const loader = lazyMarkdownLoaders[filePath];
            if (!loader) return null;
            const raw = await loader();
            return parseFrontmatter(raw, filePath);
          })
        );
        for (const doc of loaded) {
          if (doc) parsedDocCache.set(doc.filePath, doc);
        }
      } finally {
        if (isMountedRef.current) {
          setAllDocs(sortParsedDocs(Array.from(parsedDocCache.values())));
          setIsLoadingDocs(false);
        }
      }
    }

    return sortParsedDocs(Array.from(parsedDocCache.values()));
  }, []);

  // Hydrate all docs lazily when user searches from the landing view or selects 'all'
  useEffect(() => {
    if ((!isReaderOpen && searchQuery.trim().length > 0) || selectedGroupId === 'all') {
      void ensureGroupLoaded('all');
    }
  }, [isReaderOpen, searchQuery, selectedGroupId, ensureGroupLoaded]);

  const landingSearchResults = useMemo(() => {
    if (isReaderOpen) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allDocs.filter((doc) => {
      if (audienceFilter === 'user' && doc.audience !== 'user') return false;
      if (audienceFilter === 'developer' && doc.audience !== 'developer') return false;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.summary.toLowerCase().includes(q) ||
        doc.body.toLowerCase().includes(q) ||
        (doc.tabId && doc.tabId.toLowerCase().includes(q))
      );
    });
  }, [allDocs, isReaderOpen, audienceFilter, searchQuery]);

  const filteredDocs = useMemo(() => {
    if (!selectedGroupId) return [];
    const q = searchQuery.trim().toLowerCase();
    return allDocs.filter((doc) => {
      if (selectedGroupId !== 'all' && doc.groupId !== selectedGroupId) return false;
      if (audienceFilter === 'user' && doc.audience !== 'user') return false;
      if (audienceFilter === 'developer' && doc.audience !== 'developer') return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.summary.toLowerCase().includes(q) ||
        doc.body.toLowerCase().includes(q) ||
        (doc.tabId && doc.tabId.toLowerCase().includes(q))
      );
    });
  }, [allDocs, selectedGroupId, audienceFilter, searchQuery]);

  const activeDoc = useMemo(() => {
    if (!selectedGroupId) return null;
    return (
      filteredDocs.find((d) => d.id === selectedDocId) ||
      filteredDocs[0] ||
      allDocs.find((d) => d.id === selectedDocId) ||
      null
    );
  }, [filteredDocs, allDocs, selectedDocId, selectedGroupId]);

  const scrollCardIntoStripCenter = (groupId: string) => {
    window.setTimeout(() => {
      const target = cardRefs.current[groupId];
      if (typeof target?.scrollIntoView === 'function') {
        target.scrollIntoView({
          behavior: 'smooth',
          inline: 'center',
          block: 'nearest',
        });
      }
    }, 360);
  };

  const handleSelectGroup = async (groupId: string) => {
    setSelectedGroupId(groupId);
    scrollCardIntoStripCenter(groupId);
    const docsNow = await ensureGroupLoaded(groupId);
    if (!isMountedRef.current) return;
    const firstMatchingDoc =
      docsNow.find(
        (d) =>
          (groupId === 'all' || d.groupId === groupId) &&
          (audienceFilter === 'all' || d.audience === audienceFilter)
      ) || docsNow.find((d) => groupId === 'all' || d.groupId === groupId);
    if (firstMatchingDoc) setSelectedDocId(firstMatchingDoc.id);
  };

  const handleOpenScreen = (rawTabId: string) => {
    executeGuideTabNavigation(currentUser, rawTabId, onNavigateToTab);
  };

  const handleSelectDocByTab = useCallback(
    async (
      tabId: string,
      preferredGroupId?: string | null,
      preferredAudience: 'all' | 'user' | 'developer' = audienceFilter
    ) => {
      const targetGroup = preferredGroupId || TAB_TO_GROUP_MAP[tabId] || 'all';
      const docsNow = await ensureGroupLoaded(targetGroup);
      if (!isMountedRef.current) return;

      let targetDoc = findGuideDocForTab(
        docsNow,
        tabId,
        preferredGroupId ?? selectedGroupId,
        preferredAudience
      );

      if (!targetDoc && targetGroup !== 'all') {
        const allLoaded = await ensureGroupLoaded('all');
        if (!isMountedRef.current) return;
        targetDoc = findGuideDocForTab(
          allLoaded,
          tabId,
          preferredGroupId ?? selectedGroupId,
          preferredAudience
        );
      }

      if (targetDoc) {
        if (preferredAudience !== 'all' && audienceFilter !== 'all' && audienceFilter !== preferredAudience) {
          setAudienceFilter('all');
        }
        setSelectedGroupId(targetDoc.groupId);
        setSelectedDocId(targetDoc.id);
        scrollCardIntoStripCenter(targetDoc.groupId);
      } else {
        executeGuideTabNavigation(currentUser, tabId, onNavigateToTab);
      }
    },
    [audienceFilter, currentUser, ensureGroupLoaded, onNavigateToTab, selectedGroupId]
  );

  const applyGuideDeepLink = useCallback(
    async (target: GuideDeepLinkTarget) => {
      if (target.audience) {
        setAudienceFilter(target.audience);
      }
      const preferredGroup =
        target.groupId || (target.tabId ? TAB_TO_GROUP_MAP[target.tabId] : undefined) || 'all';
      const docsNow = await ensureGroupLoaded(preferredGroup);
      if (!isMountedRef.current) return;

      if (target.docId) {
        let exact = docsNow.find((d) => d.id === target.docId);
        if (!exact && preferredGroup !== 'all') {
          const allLoaded = await ensureGroupLoaded('all');
          if (!isMountedRef.current) return;
          exact = allLoaded.find((d) => d.id === target.docId);
        }
        if (exact) {
          setSelectedGroupId(exact.groupId);
          setSelectedDocId(exact.id);
          scrollCardIntoStripCenter(exact.groupId);
          return;
        }
      }

      if (target.tabId) {
        await handleSelectDocByTab(target.tabId, preferredGroup, target.audience ?? 'user');
        return;
      }

      if (target.groupId) {
        setSelectedGroupId(target.groupId);
        scrollCardIntoStripCenter(target.groupId);
        const firstDoc = docsNow.find((d) => d.groupId === target.groupId);
        if (firstDoc) setSelectedDocId(firstDoc.id);
      }
    },
    [ensureGroupLoaded, handleSelectDocByTab]
  );

  useEffect(() => {
    const pending = consumeGuideDeepLink();
    if (pending) {
      void applyGuideDeepLink(pending);
    }
    const handleEvent = (ev: Event) => {
      const custom = ev as CustomEvent<GuideDeepLinkTarget>;
      const detail = consumeGuideDeepLink() || custom.detail;
      if (detail) {
        void applyGuideDeepLink(detail);
      }
    };
    window.addEventListener(GUIDE_DEEP_LINK_EVENT, handleEvent);
    return () => window.removeEventListener(GUIDE_DEEP_LINK_EVENT, handleEvent);
  }, [applyGuideDeepLink]);

  const handleOpenMarkdownHref = async (href: string) => {
    let resolved = resolveGuideInternalHref(allDocs, href, activeDoc);
    if (!resolved) {
      const allLoaded = await ensureGroupLoaded('all');
      if (!isMountedRef.current) return;
      resolved = resolveGuideInternalHref(allLoaded, href, activeDoc);
    }
    if (!resolved) return;
    if (resolved.doc) {
      setSelectedGroupId(resolved.doc.groupId);
      setSelectedDocId(resolved.doc.id);
      scrollCardIntoStripCenter(resolved.doc.groupId);
    } else if (resolved.tabId) {
      handleOpenScreen(resolved.tabId);
    }
  };

  const handleScrollStrip = (direction: 'left' | 'right') => {
    const el = stripContainerRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === 'left' ? -300 : 300,
      behavior: 'smooth',
    });
  };

  const handleCloseReader = () => {
    setSelectedGroupId(null);
    setSelectedDocId('');
    setSearchQuery('');
  };

  const floatingCircleDepth =
    'shadow-[0_10px_24px_-4px_rgba(245,158,11,0.24),0_4px_10px_-2px_rgba(15,23,42,0.12),inset_0_1px_1px_rgba(255,255,255,0.95)]';
  const floatingNeutralDepth =
    'shadow-[0_8px_20px_-4px_rgba(15,23,42,0.14),0_3px_8px_-2px_rgba(15,23,42,0.08),inset_0_1px_1px_rgba(255,255,255,0.95)]';

  const roleLabel =
    quickTrack.role === 'SOLO_EXPERT'
      ? langKey === 'ar'
        ? 'Solo Expert (مهندس صيانة ميداني)'
        : langKey === 'en'
        ? 'Solo Expert (Field Engineer)'
        : 'Solo Expert (Ingénieur Terrain)'
      : t(`guide.quickTrack.roles.${quickTrack.role}`, quickTrack.role);

  return (
    <AnimatedPage className="space-y-5 pb-10 font-sans">
      {/* 1. En-tête Exécutif Partagé (BDR Light GMAO Header Card + Orange/Amber Sidebar Theme) */}
      <div className="bg-white dark:bg-slate-900 px-5 py-4 md:px-6 md:py-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 relative overflow-hidden group/header">
        {/* Subtle Ambient Glow matching Sidebar Amber/Orange Color */}
        <div className="absolute -top-12 -right-12 w-48 h-48 bg-amber-500/5 dark:bg-amber-400/10 rounded-full blur-2xl pointer-events-none group-hover/header:bg-amber-500/10 transition-colors duration-500" />

        <div className="min-w-0 flex-1 flex items-start sm:items-center gap-3.5 relative">
          <PageHeaderIcon icon={BookOpen} colorClass="text-amber-600 dark:text-amber-400" />

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg md:text-xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                {t('guide.header.title', 'Guide d’Utilisation & Architecture GMAO')}
              </h2>
              <span className="px-2.5 py-0.5 text-[10px] font-mono font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 rounded-full tabular-nums">
                {t('guide.header.documentsCount', `${totalDocsCount} documents`, {
                  count: totalDocsCount,
                })}
              </span>
              <span
                data-testid="guide-active-workspace-badge"
                className={`px-2.5 py-0.5 text-[10px] font-mono font-black rounded-full border ${
                  isSoloExpertActive
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {isSoloExpertActive ? 'MODE ACTIF : SOLO_EXPERT' : 'MODE ACTIF : TEAM_FULL'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl leading-snug">
              {isReaderOpen
                ? t(
                    'guide.header.subtitleReader',
                    'Navigation rapide entre modules dans le ruban horizontal ou retour à la vue complète.'
                  )
                : t(
                    'guide.header.subtitleLanding',
                    'Sélectionnez un module, utilisez votre parcours rapide ou recherchez directement dans toute la documentation.'
                  )}
            </p>
          </div>
        </div>

        {/* Sélecteur de profil de lecture + Retour Grille 3D Flottant */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0 relative">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/80 rounded-2xl border border-slate-200/90 dark:border-slate-700 shadow-2xs">
            <button
              type="button"
              aria-pressed={audienceFilter === 'all'}
              onClick={() => setAudienceFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                audienceFilter === 'all'
                  ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-[0_2px_8px_rgba(0,0,0,0.08)] border border-amber-200/70 dark:border-amber-700/60'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-700/60 border border-transparent'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>
                {t('guide.header.filterAll', `Tout (${totalDocsCount})`, {
                  count: totalDocsCount,
                })}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={audienceFilter === 'user'}
              onClick={() => {
                setAudienceFilter('user');
                if (selectedGroupId) {
                  const firstUserDoc = allDocs.find(
                    (d) => (selectedGroupId === 'all' || d.groupId === selectedGroupId) && d.audience === 'user'
                  );
                  if (firstUserDoc) setSelectedDocId(firstUserDoc.id);
                }
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                audienceFilter === 'user'
                  ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-[0_2px_8px_rgba(0,0,0,0.08)] border border-amber-200/70 dark:border-amber-700/60'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-700/60 border border-transparent'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{t('guide.header.filterUser', 'Guides Utilisateur')}</span>
            </button>
            <button
              type="button"
              aria-pressed={audienceFilter === 'developer'}
              onClick={() => {
                setAudienceFilter('developer');
                if (selectedGroupId) {
                  const firstDevDoc = allDocs.find(
                    (d) => (selectedGroupId === 'all' || d.groupId === selectedGroupId) && d.audience === 'developer'
                  );
                  if (firstDevDoc) setSelectedDocId(firstDevDoc.id);
                }
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                audienceFilter === 'developer'
                  ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-[0_2px_8px_rgba(0,0,0,0.08)] border border-amber-200/70 dark:border-amber-700/60'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-700/60 border border-transparent'
              }`}
            >
              <Code2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t('guide.header.filterDev', 'Architecture & Dev')}</span>
            </button>
          </div>

          <AnimatePresence>
            {isReaderOpen && (
              <motion.div
                initial={{ opacity: 0, scale: 0.75 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.75 }}
                transition={{ duration: 0.2 }}
              >
                <Action3DButton
                  variant="circle"
                  color="amber"
                  icon={LayoutGrid}
                  onClick={handleCloseReader}
                  title={t('guide.header.backToGrid', 'Afficher la grille complète des modules')}
                  ariaLabel={t('guide.header.backToGrid', 'Afficher la grille complète des modules')}
                  className={floatingCircleDepth}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* 1.5. Recherche Globale + Parcours Rapide selon le Rôle (Page d'accueil du Guide) */}
      {!isReaderOpen && (
        <div className="space-y-4">
          {/* Barre de recherche globale */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xs p-3.5 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                data-testid="guide-global-search-input"
                aria-label={t(
                  'guide.search.globalPlaceholder',
                  `Recherche globale dans les ${totalDocsCount} guides (PO, Nexus, TVA, Type A, RUL, BT...)`,
                  { count: totalDocsCount }
                )}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(
                  'guide.search.globalPlaceholder',
                  `Recherche globale dans les ${totalDocsCount} guides (PO, Nexus, TVA, Type A, RUL, BT...)`,
                  { count: totalDocsCount }
                )}
                className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 focus:bg-white dark:focus:bg-slate-900 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t('guide.search.clear', 'Effacer la recherche')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {searchQuery.trim().length > 0 && (
              <div data-testid="guide-global-search-results" className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10.5px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 tabular-nums">
                    {isLoadingDocs
                      ? t('guide.search.loading', 'Chargement des guides...')
                      : t(
                          'guide.search.resultsTitle',
                          `Résultats de recherche globale (${landingSearchResults.length})`,
                          { count: landingSearchResults.length }
                        )}
                  </span>
                </div>

                {isLoadingDocs ? (
                  <div className="flex items-center gap-2 px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin text-amber-600 dark:text-amber-400" />
                    <span>{t('guide.search.loading', 'Chargement des guides...')}</span>
                  </div>
                ) : landingSearchResults.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                    {landingSearchResults.slice(0, 12).map((doc) => {
                      const isArch = doc.docType === 'architecture';
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => {
                            setSelectedGroupId(doc.groupId);
                            setSelectedDocId(doc.id);
                            scrollCardIntoStripCenter(doc.groupId);
                          }}
                          className="text-left p-3 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/50 hover:bg-white dark:hover:bg-slate-800 hover:border-amber-400 dark:hover:border-amber-500 transition flex items-start gap-2.5 cursor-pointer"
                        >
                          {isArch ? (
                            <Code2 className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0 mt-0.5" />
                          ) : (
                            <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`text-[9.5px] font-black uppercase px-1.5 py-0.5 rounded ${
                                  isArch
                                    ? 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200'
                                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300'
                                }`}
                              >
                                {isArch
                                  ? t('guide.reader.badgeArch', 'Architecture & Dev')
                                  : t('guide.reader.badgeUser', 'Guide Écran')}
                              </span>
                              {doc.tabId && (
                                <span className="text-[9.5px] font-mono text-slate-500 dark:text-slate-400">
                                  #{doc.tabId}
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100 mt-1 truncate">
                              {doc.title}
                            </p>
                            {doc.summary && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                                {doc.summary}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-4 text-center rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
                    {t('guide.search.noResults', `Aucun document ne correspond à « ${searchQuery} ».`, {
                      query: searchQuery,
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Parcours Rapide selon le rôle utilisateur */}
          <div
            data-testid="guide-role-quick-track"
            className="bg-gradient-to-r from-amber-50/80 via-white to-orange-50/40 dark:from-amber-950/30 dark:via-slate-900 dark:to-orange-950/20 rounded-2xl border border-amber-200/80 dark:border-amber-800/60 p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100">
                  {t('guide.quickTrack.title', `Parcours Rapide — ${roleLabel}`, {
                    role: roleLabel,
                  })}
                </h3>
              </div>
              <span className="text-[11px] text-slate-600 dark:text-slate-400">
                {t(
                  'guide.quickTrack.subtitle',
                  'Accès direct aux guides essentiels pour votre profil opérationnel.'
                )}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {quickTrack.steps.map((step, idx) => {
                const canOpen = Boolean(onNavigateToTab) && canNavigateToGuideTab(currentUser, step.tabId);
                return (
                  <div
                    key={`${quickTrack.role}-${step.tabId}`}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-amber-200/90 dark:border-amber-800/60 shadow-2xs hover:border-amber-400 dark:hover:border-amber-500 transition"
                  >
                    <button
                      type="button"
                      onClick={() => void handleSelectDocByTab(step.tabId, step.groupId)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 hover:text-amber-700 dark:hover:text-amber-300 cursor-pointer"
                    >
                      <span className="w-4 h-4 rounded-md bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 font-black text-[10px] flex items-center justify-center shrink-0 tabular-nums">
                        {idx + 1}
                      </span>
                      <span>{step.label[langKey]}</span>
                    </button>
                    {canOpen && (
                      <button
                        type="button"
                        onClick={() => handleOpenScreen(step.tabId)}
                        title={t(
                          'guide.reader.goDirect',
                          `Aller directement à l'écran ${step.label[langKey]}`,
                          { label: step.label[langKey] }
                        )}
                        aria-label={t(
                          'guide.reader.goDirect',
                          `Aller directement à l'écran ${step.label[langKey]}`,
                          { label: step.label[langKey] }
                        )}
                        className="p-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white transition cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section dédiée Modes d'Exploitation : TEAM_FULL vs SOLO_EXPERT (Guide d'Utilisation Pratique) */}
          <div
            data-testid="guide-solo-expert-section"
            className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 ${
              isSoloExpertActive
                ? 'bg-gradient-to-br from-emerald-50/85 via-white to-teal-50/40 dark:from-emerald-950/30 dark:via-slate-900 dark:to-teal-950/20 border-emerald-200/90 dark:border-emerald-800/60'
                : 'bg-gradient-to-br from-slate-50/90 via-white to-emerald-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/20 border-slate-200/90 dark:border-slate-800'
            }`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
              <div className="flex items-start gap-2.5">
                <div className="nexus-icon-box w-9 h-9 rounded-xl flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5">
                  <Wrench className="w-4.5 h-4.5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100">
                      {langKey === 'ar'
                        ? 'دليل الاستخدام العملي : وضع Solo Expert مقارنة بوضع Équipe Complète (TEAM_FULL)'
                        : langKey === 'en'
                        ? 'Practical Usage Guide: Solo Expert Mode vs Full Team (TEAM_FULL)'
                        : 'Guide Pratique : Mode Solo Expert vs Équipe Complète (TEAM_FULL)'}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-black border ${
                        isSoloExpertActive
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                      }`}
                    >
                      {isSoloExpertActive ? 'SOLO_EXPERT ACTIF' : 'BASCULE RÉVERSIBLE • ZÉRO PERTE'}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {langKey === 'ar'
                      ? 'وضع Solo Expert مصمم لمهندس الصيانة الميداني المستقل: تنفيذ مباشر (SOLO_DIRECT) بدون مصادقة مزدوجة، إخفاء المالية/المخزن/حسابات الدخول المتعددة وBlueprints مع إبقاء Parc Machines وEntrepôt (4 مستويات) وZones وفريق الميدان والتجهيزات العامة والصيانة الوقائية والعدادات وCBM نشطة بالكامل.'
                      : langKey === 'en'
                      ? 'Solo Expert is built for autonomous field engineers: direct execution (SOLO_DIRECT) without dual approval, Finance/Stock/Multi-account Auth & Blueprints hidden by default, while keeping Machine Fleet, Entrepôt (4 levels), Zones, Field Technicians, Utilities, and Preventive/Meters/CBM fully active.'
                      : 'Pensé pour l’ingénieur maintenance autonome : exécution directe (SOLO_DIRECT) sans double validation, Finance/Magasin/Comptes multi-utilisateurs et Blueprints masqués par défaut, tout en gardant actifs Parc Machines, Entrepôt (4 niveaux), Zones, Équipe Terrain, Utilités et Préventif / Compteurs / CBM.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleSelectDocByTab('settings_workspace_modes', '07-settings-systeme')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition cursor-pointer shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>
                  {langKey === 'ar'
                    ? 'قراءة الدليل الكامل للأوضاع'
                    : langKey === 'en'
                    ? 'Read Full Modes Guide'
                    : 'Lire le Guide Complet des Modes'}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-2.5 text-[11.5px]">
              <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
                <div className="font-black text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Factory className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    {langKey === 'ar'
                      ? '1. حظيرة الآلات (Parc Machines)'
                      : langKey === 'en'
                      ? '1. Machine Fleet (Parc Machines)'
                      : '1. Parc Machines (Sans Blueprint)'}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {langKey === 'ar'
                    ? 'نفس الترتيب الهرمي (Familles ➔ Templates ➔ Machines). تُخفى Blueprints والتكاليف المالية ويبقى تعيين التقني اختيارياً، مع ربط Components/Parts/PDR مباشرة في Passeport 360°.'
                    : langKey === 'en'
                    ? 'Same hierarchy (Families ➔ Templates ➔ Machines). Blueprints & financial costs are hidden while Technician assignment stays optional; attach Components/Parts/PDR directly in Passport 360° BOM.'
                    : 'Même hiérarchie (Familles ➔ Templates ➔ Machines). Blueprints et coûts financiers sont masqués, le Technicien reste optionnel ; ajout direct de Components/Parts/PDR dans le Passeport 360° (BOM).'}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
                <div className="font-black text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    {langKey === 'ar'
                      ? '2. المستودع (Entrepôt — 4 مستويات)'
                      : langKey === 'en'
                      ? '2. Warehouse (Entrepôt — 4 Levels)'
                      : '2. Entrepôt Organes & Parts (4 Niveaux)'}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {langKey === 'ar'
                    ? 'نفس الشاشات الـ7 ونفس التسلسل المزدوج للـ Components والـ Parts. يُخفى عمود Responsable والمبالغ المالية مع الاحتفاظ بمؤشر الصحة التقنية (/100) والأرشفة الآمنة.'
                    : langKey === 'en'
                    ? 'All 7 screens & exact dual 4-level hierarchy preserved. Responsable column and financial amounts are hidden while technical health (/100) and safe archive remain active.'
                    : 'Les 7 écrans et la double hiérarchie 4 niveaux restent identiques. La colonne Responsable et les montants financiers sont masqués ; la santé technique (/100) et l’archivage sécurisé restent actifs.'}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
                <div className="font-black text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    {langKey === 'ar'
                      ? '3. المناطق وفريق الميدان والتجهيزات'
                      : langKey === 'en'
                      ? '3. Zones, Field Team & Utilities'
                      : '3. Zones, Équipe Terrain & Utilités'}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {langKey === 'ar'
                    ? 'المناطق (#zones) تعرض ساعات التوقف 12m؛ #utilisateurs يبقى ظاهراً كدليل لفريق الميدان (الحمولة والتحويل بنقرة بدون حسابات دخول)؛ و#equipment يدير المرافق بالتوجيه السريع بدون تكاليف.'
                    : langKey === 'en'
                    ? 'Zones (#zones) tracks 12m downtime hours; #utilisateurs stays visible as Field Team directory (workload & 1-click handover, no multi-login controls); #equipment manages utilities with Quick Edit and optional Technician.'
                    : 'Zones (#zones) suit les arrêts 12m (h) ; #utilisateurs reste visible en mode Équipe Terrain (charge & transfert 1 clic, sans multi-comptes) ; #equipment pilote les utilités en Pilotage Rapide sans coûts.'}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
                <div className="font-black text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    {langKey === 'ar'
                      ? '4. الوقائية والعدادات وCBM الميداني'
                      : langKey === 'en'
                      ? '4. Preventive, Meters & Field CBM'
                      : '4. Préventif, Compteurs & CBM Terrain'}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {langKey === 'ar'
                    ? 'تنفيذ مباشر (SOLO_DIRECT) بدون تكاليف أو تعقيد Maker-Checker، مع إبقاء توزيع وطباعة OT للفنيين، تعديل/إعادة إسناد المهام، قياسات العدادات وCBM اليدوية، وجدول أداء الفنيين.'
                    : langKey === 'en'
                    ? 'Direct SOLO_DIRECT execution without financial or Maker-Checker clutter, while keeping technician dispatch & OT printing, task edit/reassign, Meter PM & manual CBM, and Technician Workload analytics.'
                    : 'Exécution directe SOLO_DIRECT sans bruit financier ni Maker-Checker, tout en conservant le dispatch techniciens, l’impression OT/LOTO, l’édition/réaffectation, Compteurs & CBM terrain, et le bilan par technicien.'}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
                <div className="font-black text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    {langKey === 'ar'
                      ? '5. التبديل الآمن والتحكم الجزئي'
                      : langKey === 'en'
                      ? '5. Reversible Switch & Modular Toggles'
                      : '5. Bascule Réversible & Interrupteurs'}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {langKey === 'ar'
                    ? 'من Paramètres ➔ Sécurité & Comptes يمكنك التبديل بين TEAM_FULL وSOLO_EXPERT دون فقدان أي بيانات، أو إعادة إظهار أي وحدة (Blueprints، Finance، Stock، Comptes Multi-Utilisateurs) بشكل فردي.'
                    : langKey === 'en'
                    ? 'Switch between TEAM_FULL and SOLO_EXPERT anytime in Settings ➔ Security & Accounts with zero data loss, or re-enable Blueprints, Finance, Stock, or Multi-User Accounts individually.'
                    : 'Basculez entre TEAM_FULL et SOLO_EXPERT dans Paramètres ➔ Sécurité & Comptes sans aucune perte de données, ou réactivez à la carte Blueprints, Finance, Stock ou Comptes Multi-Utilisateurs.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {SOLO_EXPERT_QUICK_TRACK.map((step, idx) => (
                <button
                  key={`solo-card-${step.tabId}`}
                  type="button"
                  onClick={() => void handleSelectDocByTab(step.tabId, step.groupId)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-emerald-200/90 dark:border-emerald-800/60 text-[11px] font-bold text-slate-800 dark:text-slate-200 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition cursor-pointer"
                >
                  <span className="w-4 h-4 rounded-md bg-emerald-100 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-300 font-black text-[10px] flex items-center justify-center shrink-0 tabular-nums">
                    {idx + 1}
                  </span>
                  <span>{step.label[langKey]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. Barre de contrôle du ruban horizontal (Visible uniquement lorsqu'une carte est sélectionnée) */}
      <AnimatePresence>
        {isReaderOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.45, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-center justify-between gap-3 px-1"
          >
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 tabular-nums">
                {t('guide.ribbon.label', `Ruban Modules (${MODULE_ROADMAP.length})`, {
                  count: MODULE_ROADMAP.length,
                })}
              </span>
              {selectedGroupId === 'all' && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70">
                  {t('guide.ribbon.allModules', 'Tous les modules')}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Action3DButton
                variant="circle"
                color="slate"
                icon={ChevronLeft}
                onClick={() => handleScrollStrip('left')}
                title={t('guide.ribbon.scrollLeft', 'Faire défiler vers la gauche')}
                ariaLabel={t('guide.ribbon.scrollLeft', 'Faire défiler vers la gauche')}
                className={`!w-9 !h-9 ${floatingNeutralDepth}`}
              />
              <Action3DButton
                variant="circle"
                color="slate"
                icon={ChevronRight}
                onClick={() => handleScrollStrip('right')}
                title={t('guide.ribbon.scrollRight', 'Faire défiler vers la droite')}
                ariaLabel={t('guide.ribbon.scrollRight', 'Faire défiler vers la droite')}
                className={`!w-9 !h-9 ${floatingNeutralDepth}`}
              />
              <Action3DButton
                variant="circle"
                color="amber"
                icon={X}
                onClick={handleCloseReader}
                title={t('guide.ribbon.closeReader', 'Fermer le lecteur et revenir à la grille')}
                ariaLabel={t('guide.ribbon.closeReader', 'Fermer le lecteur et revenir à la grille')}
                className={`!w-9 !h-9 ${floatingCircleDepth}`}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3. Cartes des Modules : Grille complète par défaut ➔ Ruban horizontal fluide au clic */}
      <motion.div
        ref={stripContainerRef}
        layout
        transition={{ layout: { duration: 0.7, ease: [0.22, 1, 0.36, 1] } }}
        className={
          isReaderOpen
            ? 'flex items-stretch gap-3 overflow-x-auto pb-3 pt-1 px-1 snap-x snap-mandatory scroll-smooth [scrollbar-width:thin]'
            : 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'
        }
      >
        {MODULE_ROADMAP.map((group) => {
          const stats = docsCountByGroup[group.groupId] || { total: 0, pages: 0, arch: 0 };
          const isDocumented = stats.total > 0;
          const isSelected = selectedGroupId === group.groupId;
          const IconComponent = group.icon;

          return (
            <motion.div
              key={group.groupId}
              ref={(el) => {
                cardRefs.current[group.groupId] = el;
              }}
              layout
              transition={{ layout: { duration: 0.72, ease: [0.22, 1, 0.36, 1] } }}
              role={isDocumented ? 'button' : undefined}
              tabIndex={isDocumented ? 0 : undefined}
              aria-pressed={isDocumented ? isSelected : undefined}
              onClick={() => {
                if (isDocumented) {
                  void handleSelectGroup(group.groupId);
                }
              }}
              onKeyDown={(e) => {
                if (
                  isDocumented &&
                  e.target === e.currentTarget &&
                  (e.key === 'Enter' || e.key === ' ')
                ) {
                  e.preventDefault();
                  void handleSelectGroup(group.groupId);
                }
              }}
              className={`group rounded-2xl border transition-shadow duration-300 flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                isReaderOpen
                  ? 'min-w-[235px] sm:min-w-[260px] max-w-[280px] shrink-0 snap-center p-3.5 gap-2'
                  : 'p-4.5 gap-3'
              } ${
                isDocumented ? 'cursor-pointer hover:-translate-y-0.5' : 'opacity-80'
              } ${
                isSelected
                  ? 'bg-gradient-to-br from-amber-50/95 via-white to-orange-50/70 dark:from-amber-950/40 dark:via-slate-900 dark:to-orange-950/25 border-amber-500 ring-2 ring-amber-500/20 shadow-[0_10px_25px_-5px_rgba(245,158,11,0.22),0_4px_10px_-3px_rgba(15,23,42,0.08)]'
                  : isDocumented
                  ? 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500 shadow-[0_4px_14px_-4px_rgba(15,23,42,0.07)] hover:shadow-[0_12px_26px_-6px_rgba(245,158,11,0.16)]'
                  : 'bg-slate-50/80 dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <IconComponent
                      className={`shrink-0 mt-0.5 transition-transform duration-300 group-hover:scale-110 ${
                        isReaderOpen ? 'w-5 h-5' : 'w-6 h-6'
                      } ${isDocumented ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400 dark:text-slate-500'}`}
                    />
                    <div className="min-w-0">
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 block">
                        {t('guide.cards.groupPrefix', `Groupe ${group.number}`, {
                          number: group.number,
                        })}
                      </span>
                      <h3
                        className={`font-black text-slate-900 dark:text-slate-100 leading-snug ${
                          isReaderOpen ? 'text-xs line-clamp-2' : 'text-xs sm:text-sm'
                        }`}
                      >
                        {group.title[langKey]}
                      </h3>
                    </div>
                  </div>

                  {isDocumented ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300 text-[10px] font-black shrink-0 tabular-nums">
                      <CheckCircle2 className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                      <span>{stats.total}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] font-bold shrink-0">
                      <Clock className="w-3 h-3" />
                      <span>{t('guide.cards.soon', 'Bientôt')}</span>
                    </span>
                  )}
                </div>

                {!isReaderOpen && (
                  <p className="text-[11.5px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    {group.description[langKey]}
                  </p>
                )}
              </div>

              {/* Liens rapides vers les écrans du groupe (affichés en vue grille complète) */}
              {!isReaderOpen && (
                <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
                  {group.tabs.map((tab) => {
                    const canOpenScreen = canNavigateToGuideTab(currentUser, tab.tabId);
                    const isVisibleInCurrentMode = isTabVisibleInWorkspace(tab.tabId, workspaceProfile);
                    const isClickable = isDocumented || (Boolean(onNavigateToTab) && canOpenScreen);
                    return (
                      <button
                        key={`${group.groupId}-${tab.tabId}`}
                        type="button"
                        disabled={!isClickable}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleSelectDocByTab(tab.tabId, group.groupId);
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold transition ${
                          !isClickable
                            ? 'bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-70'
                            : !isVisibleInCurrentMode
                            ? 'bg-slate-50 dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-amber-600 hover:text-white hover:border-amber-600 cursor-pointer'
                            : isDocumented
                            ? 'bg-white dark:bg-slate-800 border border-amber-200/90 dark:border-amber-800/60 text-amber-900 dark:text-amber-300 hover:bg-amber-600 hover:text-white hover:border-amber-600 cursor-pointer'
                            : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer'
                        }`}
                        title={
                          !isVisibleInCurrentMode
                            ? `${tab.label} — Masqué en mode SOLO_EXPERT (actif par défaut en TEAM_FULL). Cliquez pour lire la documentation.`
                            : isDocumented
                            ? t('guide.cards.readGuide', `Lire le guide de l'écran ${tab.label}`, {
                                label: tab.label,
                              })
                            : canOpenScreen
                            ? t('guide.cards.openScreen', `Ouvrir directement l'écran ${tab.label}`, {
                                label: tab.label,
                              })
                            : t('guide.cards.restrictedScreen', `Accès restreint à l'écran ${tab.label}`, {
                                label: tab.label,
                              })
                        }
                      >
                        <span>{tab.label}</span>
                        {!isVisibleInCurrentMode && (
                          <span className="px-1 py-0.2 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-mono text-[8.5px] uppercase">
                            TEAM
                          </span>
                        )}
                        <ArrowUpRight className="w-3 h-3 opacity-70" />
                      </button>
                    );
                  })}
                </div>
              )}
            </motion.div>
          );
        })}
      </motion.div>

      {/* 4. Corps Principal : Sommaire Latéral + Lecteur de Document (N'apparaît qu'après sélection d'une carte) */}
      <AnimatePresence mode="wait">
        {isReaderOpen && (
          <motion.div
            key={`guide-reader-${selectedGroupId}`}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.52, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
          >
            {/* Colonne Gauche : Recherche & Arborescence des Fichiers du Groupe */}
            <div className="lg:col-span-4 xl:col-span-3 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs p-4 space-y-4 lg:sticky lg:top-4">
              {/* Barre de recherche */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label={t('guide.search.sidebarPlaceholder', 'Filtrer dans le sommaire...')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('guide.search.sidebarPlaceholder', 'Filtrer dans le sommaire...')}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500 focus:bg-white dark:focus:bg-slate-900 transition"
                />
              </div>

              {/* Liste structurée des documents */}
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10.5px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 tabular-nums">
                    {t('guide.reader.toc', `Sommaire (${filteredDocs.length})`, {
                      count: filteredDocs.length,
                    })}
                  </span>
                  {selectedGroupId !== 'all' && (
                    <button
                      type="button"
                      onClick={() => void handleSelectGroup('all')}
                      className="text-[10.5px] font-bold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      {t('guide.reader.viewAll', 'Voir tout')}
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  {filteredDocs.map((doc) => {
                    const isSelected = activeDoc?.id === doc.id;
                    const isArch = doc.docType === 'architecture';

                    return (
                      <button
                        key={doc.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedDocId(doc.id)}
                        className={`w-full text-left p-3 rounded-2xl border transition-all flex items-start gap-2.5 cursor-pointer ${
                          isSelected
                            ? isArch
                              ? 'bg-slate-900 dark:bg-slate-800 border-slate-800 dark:border-slate-600 text-white shadow-sm'
                              : 'bg-amber-600 border-amber-600 text-white shadow-sm'
                            : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-800 hover:bg-white dark:hover:bg-slate-800 hover:border-amber-300 dark:hover:border-amber-500 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {isArch ? (
                          <Code2
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              isSelected ? 'text-amber-300' : 'text-slate-600 dark:text-slate-400'
                            }`}
                          />
                        ) : (
                          <FileText
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              isSelected ? 'text-white' : 'text-amber-600 dark:text-amber-400'
                            }`}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-[9.5px] font-black uppercase tracking-wider px-1.5 py-0.2 rounded ${
                                isSelected
                                  ? 'bg-white/20 text-white'
                                  : isArch
                                  ? 'bg-slate-200/80 dark:bg-slate-700 text-slate-800 dark:text-slate-200'
                                  : 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300'
                              }`}
                            >
                              {isArch
                                ? t('guide.reader.badgeArch', 'Architecture & Dev')
                                : t('guide.reader.badgeUser', 'Guide Écran')}
                            </span>
                            {doc.tabId && (
                              <span
                                className={`text-[9.5px] font-mono px-1.5 py-0.2 rounded ${
                                  isSelected
                                    ? 'bg-black/25 text-amber-200'
                                    : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                #{doc.tabId}
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-extrabold mt-1 leading-snug truncate">{doc.title}</p>
                          {doc.subtitle && (
                            <p
                              className={`text-[10.5px] mt-0.5 line-clamp-1 ${
                                isSelected ? 'text-amber-100' : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {doc.subtitle}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}

                  {isLoadingDocs && filteredDocs.length === 0 && (
                    <div className="p-6 flex items-center justify-center gap-2 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin text-amber-600 dark:text-amber-400" />
                      <span>{t('guide.reader.loadingDoc', 'Chargement du document...')}</span>
                    </div>
                  )}

                  {!isLoadingDocs && filteredDocs.length === 0 && (
                    <div className="p-6 text-center rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
                      {t('guide.search.noResults', `Aucun document ne correspond à « ${searchQuery} ».`, {
                        query: searchQuery,
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Colonne Droite : Contenu Détaillé du Document Sélectionné */}
            <div className="lg:col-span-8 xl:col-span-9">
              {activeDoc ? (
                <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
                  {/* Bannière du Document */}
                  <div
                    className={`p-5 sm:p-6 border-b ${
                      activeDoc.docType === 'architecture'
                        ? 'bg-gradient-to-r from-slate-900 via-slate-800 to-amber-950/90 text-white border-slate-800'
                        : 'bg-gradient-to-r from-amber-50/80 via-orange-50/40 to-white dark:from-amber-950/35 dark:via-orange-950/20 dark:to-slate-900 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-black uppercase tracking-wider ${
                              activeDoc.docType === 'architecture'
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-amber-600 text-white'
                            }`}
                          >
                            {activeDoc.docType === 'architecture'
                              ? t('guide.reader.bannerArch', 'Spécification Architecture & Logique Métier')
                              : t('guide.reader.bannerUser', 'Guide Opérationnel Utilisateur')}
                          </span>
                          <span
                            className={`text-xs font-bold ${
                              activeDoc.docType === 'architecture' ? 'text-amber-300' : 'text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            • {activeDoc.groupTitle}
                          </span>
                          <span
                            className={`text-[11px] font-mono px-2 py-0.5 rounded ${
                              activeDoc.docType === 'architecture'
                                ? 'bg-white/10 text-slate-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {activeDoc.filePath}
                          </span>
                        </div>

                        <h2 className="text-lg sm:text-xl font-black tracking-tight">{activeDoc.title}</h2>
                        {activeDoc.subtitle && (
                          <p
                            className={`text-xs sm:text-sm font-medium ${
                              activeDoc.docType === 'architecture' ? 'text-slate-300' : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {activeDoc.subtitle}
                          </p>
                        )}
                      </div>

                      {/* Bouton d'action circulaire 3D flottant pour ouvrir la page correspondante (gardé RBAC) */}
                      {activeDoc.tabId && onNavigateToTab && canNavigateToGuideTab(currentUser, activeDoc.tabId) && (
                        <Action3DButton
                          variant="circle"
                          color="amber"
                          icon={ExternalLink}
                          onClick={() => handleOpenScreen(activeDoc.tabId!)}
                          title={t(
                            'guide.reader.openScreenTitle',
                            `Ouvrir l’écran : ${TAB_LABELS[activeDoc.tabId!] || activeDoc.tabId}`,
                            { label: TAB_LABELS[activeDoc.tabId!] || activeDoc.tabId }
                          )}
                          ariaLabel={t(
                            'guide.reader.openScreenTitle',
                            `Ouvrir l’écran : ${TAB_LABELS[activeDoc.tabId!] || activeDoc.tabId}`,
                            { label: TAB_LABELS[activeDoc.tabId!] || activeDoc.tabId }
                          )}
                          className={floatingCircleDepth}
                        />
                      )}
                    </div>

                    {/* Résumé exécutif */}
                    {activeDoc.summary && (
                      <div
                        className={`mt-4 p-3.5 rounded-2xl text-xs leading-relaxed border ${
                          activeDoc.docType === 'architecture'
                            ? 'bg-white/5 border-white/10 text-amber-100'
                            : 'bg-white dark:bg-slate-800/80 border-amber-200/80 dark:border-amber-800/60 text-slate-700 dark:text-slate-300 shadow-2xs'
                        }`}
                      >
                        <strong className="font-black uppercase tracking-wider text-[10.5px] mr-1.5">
                          {t('guide.reader.summaryLabel', 'Résumé :')}
                        </strong>
                        {activeDoc.summary}
                      </div>
                    )}
                  </div>

                  {/* Corps du Document Markdown */}
                  <div className="p-5 sm:p-7">
                    <MarkdownBodyRenderer
                      markdown={activeDoc.body}
                      onOpenHref={(href) => void handleOpenMarkdownHref(href)}
                    />
                  </div>

                  {/* Pied de document : Navigation croisée avec bouton 3D flottant intégré dans chaque carte */}
                  {activeDoc.relatedTabs.length > 0 && (
                    <div className="px-5 sm:px-7 py-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                        {t('guide.reader.relatedTitle', 'Écrans & Guides Associés dans ce Groupe :')}
                      </span>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {activeDoc.relatedTabs.map((relTab) => {
                          const linkedDoc = findGuideDocForTab(
                            allDocs,
                            relTab,
                            activeDoc.groupId,
                            audienceFilter
                          );
                          const hasKnownGroup = Boolean(TAB_TO_GROUP_MAP[relTab]);
                          const canOpenRelTab = canNavigateToGuideTab(currentUser, relTab);
                          const label = TAB_LABELS[relTab] || relTab;
                          const canClickLabel =
                            Boolean(linkedDoc) || hasKnownGroup || (Boolean(onNavigateToTab) && canOpenRelTab);
                          return (
                            <div
                              key={relTab}
                              className="inline-flex items-center gap-2.5 pl-3 pr-1.5 py-1.5 rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-[0_4px_12px_-3px_rgba(15,23,42,0.07)] hover:border-amber-300 dark:hover:border-amber-500 hover:shadow-[0_8px_20px_-4px_rgba(245,158,11,0.16)] transition-all"
                            >
                              <button
                                type="button"
                                disabled={!canClickLabel}
                                onClick={() => {
                                  if (linkedDoc) {
                                    setSelectedGroupId(linkedDoc.groupId);
                                    setSelectedDocId(linkedDoc.id);
                                  } else if (hasKnownGroup) {
                                    void handleSelectDocByTab(relTab);
                                  } else if (canOpenRelTab) {
                                    handleOpenScreen(relTab);
                                  }
                                }}
                                className={`inline-flex items-center gap-1.5 text-xs font-bold transition ${
                                  canClickLabel
                                    ? 'text-slate-800 dark:text-slate-200 hover:text-amber-700 dark:hover:text-amber-300 cursor-pointer'
                                    : 'text-slate-400 dark:text-slate-500 cursor-not-allowed'
                                }`}
                                title={
                                  linkedDoc
                                    ? t('guide.reader.readRelated', `Lire le guide : ${linkedDoc.title}`, {
                                        title: linkedDoc.title,
                                      })
                                    : canOpenRelTab
                                    ? t('guide.reader.openScreenTitle', `Ouvrir l'écran : ${label}`, {
                                        label,
                                      })
                                    : t('guide.reader.restricted', `Accès restreint : ${label}`, {
                                        label,
                                      })
                                }
                              >
                                <BookOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                <span>{label}</span>
                              </button>
                              {onNavigateToTab && canOpenRelTab && (
                                <Action3DButton
                                  variant="circle"
                                  color="amber"
                                  icon={ExternalLink}
                                  onClick={() => handleOpenScreen(relTab)}
                                  title={t('guide.reader.goDirect', `Aller directement à l'écran ${label}`, {
                                    label,
                                  })}
                                  ariaLabel={t('guide.reader.goDirect', `Aller directement à l'écran ${label}`, {
                                    label,
                                  })}
                                  className={`!w-8 !h-8 ${floatingCircleDepth}`}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : isLoadingDocs ? (
                <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-600 dark:text-amber-400" />
                  <span>{t('guide.reader.loadingDoc', 'Chargement du document...')}</span>
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {t('guide.reader.emptyState', 'Aucun document disponible pour le filtre actif.')}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </AnimatedPage>
  );
}
