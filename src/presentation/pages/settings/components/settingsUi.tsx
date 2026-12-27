import React from 'react';
import {
  Activity,
  RotateCcw,
  Sparkles,
  FolderSync,
  ShieldAlert,
  FileSpreadsheet,
  Shield,
  Lock,
  Gauge,
  Palette,
  Coins,
} from 'lucide-react';
import { useTranslation } from '../../../../i18n/I18nContext';

export type SettingsTone = 'default' | 'warning' | 'danger';

export interface SettingsSectionCardProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  tone?: SettingsTone;
  headerRight?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  testId?: string;
}

const TONE_STYLES: Record<
  SettingsTone,
  {
    card: string;
    header: string;
    iconColor: string;
    title: string;
    description: string;
    footer: string;
  }
> = {
  default: {
    card: 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.05),0_6px_16px_-6px_rgba(15,23,42,0.06)] hover:shadow-[0_2px_6px_rgba(15,23,42,0.06),0_10px_22px_-8px_rgba(15,23,42,0.08)]',
    header: 'border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900',
    iconColor: 'text-accent-main dark:text-sky-400',
    title: 'text-slate-900 dark:text-slate-100',
    description: 'text-slate-500 dark:text-slate-400',
    footer: 'border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/50',
  },
  warning: {
    card: 'bg-white dark:bg-slate-900 border-amber-200/90 dark:border-amber-800/70 shadow-[0_8px_24px_-8px_rgba(245,158,11,0.14),0_2px_6px_-1px_rgba(15,23,42,0.04)]',
    header: 'border-amber-100 dark:border-amber-900/60 bg-amber-50/35 dark:bg-amber-950/30',
    iconColor: 'text-amber-600 dark:text-amber-400',
    title: 'text-slate-900 dark:text-amber-100',
    description: 'text-amber-900/75 dark:text-amber-200/80',
    footer: 'border-amber-100 dark:border-amber-900/60 bg-amber-50/30 dark:bg-amber-950/20',
  },
  danger: {
    card: 'bg-white dark:bg-slate-900 border-rose-200/90 dark:border-rose-800/70 shadow-[0_8px_24px_-8px_rgba(244,63,94,0.14),0_2px_6px_-1px_rgba(15,23,42,0.04)]',
    header: 'border-rose-100 dark:border-rose-900/60 bg-rose-50/35 dark:bg-rose-950/30',
    iconColor: 'text-rose-600 dark:text-rose-400',
    title: 'text-rose-950 dark:text-rose-100',
    description: 'text-rose-800/80 dark:text-rose-200/80',
    footer: 'border-rose-100 dark:border-rose-900/60 bg-rose-50/30 dark:bg-rose-950/20',
  },
};

/**
 * Unified Modern BDR Light GMAO card container for all Settings sections.
 * Features pure unboxed icons, hairline slate-200 borders, soft 3D elevation,
 * and industrial teal control-panel theme alignment.
 */
export function SettingsSectionCard({
  title,
  description,
  icon,
  children,
  footer,
  tone = 'default',
  headerRight,
  className = '',
  bodyClassName = '',
  testId,
}: SettingsSectionCardProps) {
  const styles = TONE_STYLES[tone] || TONE_STYLES.default;

  return (
    <section
      data-testid={testId}
      className={`rounded-2xl border overflow-hidden transition-all duration-300 ${styles.card} ${className}`}
    >
      <div
        className={`px-5 py-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${styles.header}`}
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          {icon && (
            <span className={`nexus-icon-box w-9 h-9 rounded-xl shrink-0 inline-flex items-center justify-center [&>svg]:w-4 [&>svg]:h-4 ${styles.iconColor}`}>
              {icon}
            </span>
          )}
          <div className="min-w-0">
            <h3 className={`text-sm font-extrabold tracking-tight ${styles.title}`}>{title}</h3>
            {description && (
              <p className={`text-xs mt-0.5 leading-relaxed ${styles.description}`}>
                {description}
              </p>
            )}
          </div>
        </div>
        {headerRight && <div className="flex items-center gap-2 shrink-0 flex-wrap">{headerRight}</div>}
      </div>

      <div className={`p-5 ${bodyClassName}`}>{children}</div>

      {footer && (
        <div className={`px-5 py-3.5 border-t text-xs text-slate-600 dark:text-slate-300 ${styles.footer}`}>
          {footer}
        </div>
      )}
    </section>
  );
}

export const SETTINGS_BUTTON_STYLES = {
  primary:
    'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-accent-main hover:bg-accent-hover text-white border border-accent-main text-xs font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.12)] hover:shadow-[0_3px_8px_-2px_rgba(15,23,42,0.14)] active:translate-y-px active:scale-[0.99] transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:pointer-events-none select-none whitespace-nowrap',
  secondary:
    'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white border border-slate-200/95 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 text-xs font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.05),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-none hover:shadow-[0_2px_6px_-1px_rgba(15,23,42,0.08)] active:bg-slate-100 dark:active:bg-slate-700 active:scale-[0.99] transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:pointer-events-none select-none whitespace-nowrap',
  warning:
    'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-white dark:bg-amber-950/40 hover:bg-amber-50/50 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-200 border border-amber-300/80 dark:border-amber-700/80 hover:border-amber-400 text-xs font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-[0_2px_5px_-1px_rgba(15,23,42,0.07)] active:bg-amber-50 active:scale-[0.99] transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:pointer-events-none select-none whitespace-nowrap',
  danger:
    'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-rose-700 hover:bg-rose-800 text-white border border-rose-800 text-xs font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.12)] hover:shadow-[0_3px_8px_-2px_rgba(15,23,42,0.14)] active:translate-y-px active:scale-[0.99] transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:pointer-events-none select-none whitespace-nowrap',
  dangerSoft:
    'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-white dark:bg-rose-950/35 hover:bg-rose-50/50 dark:hover:bg-rose-900/45 text-rose-700 dark:text-rose-300 border border-rose-200/90 dark:border-rose-800/80 hover:border-rose-300 text-xs font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-[0_2px_5px_-1px_rgba(15,23,42,0.07)] active:bg-rose-50 active:scale-[0.99] transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:pointer-events-none select-none whitespace-nowrap',
};

export const SETTINGS_INPUT_CLASS =
  'w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-accent-main focus:ring-2 focus:ring-accent-500/20 transition-all';

interface TabMetaEntry {
  category: 'factory' | 'advanced';
  icon: React.ComponentType<{ className?: string }>;
  fr: { title: string; subtitle: string };
  ar: { title: string; subtitle: string };
  en: { title: string; subtitle: string };
}

export const SETTINGS_TAB_META: Record<string, TabMetaEntry> = {
  overview: {
    category: 'factory',
    icon: Activity,
    fr: {
      title: "Vue d'ensemble & État du Stockage",
      subtitle:
        'Supervision de la capacité locale (L1/L2), volumétrie des référentiels SSOT et exports rapides.',
    },
    ar: {
      title: 'نظرة عامة وحالة التخزين',
      subtitle: 'مراقبة سعة التخزين المحلي (L1/L2)، حجم سجلات المصدر الموحد SSOT والتصدير السريع.',
    },
    en: {
      title: 'System Overview & Storage Health',
      subtitle: 'Monitor local storage quota (L1/L2), SSOT entity counts, and quick snapshot exports.',
    },
  },
  appearance: {
    category: 'factory',
    icon: Palette,
    fr: {
      title: 'Apparence, Ergonomie & Mode Terminal Terrain',
      subtitle:
        "Personnalisation du mode d'affichage (PC / Mobile Terrain), de la densité des grilles et du thème visuel.",
    },
    ar: {
      title: 'المظهر وبيئة العمل الميدانية',
      subtitle: 'تخصيص وضع العرض (سطح المكتب / الجوال الميداني)، كثافة الجداول والسمة البصرية.',
    },
    en: {
      title: 'Appearance, Layout & Field Ergonomics',
      subtitle: 'Configure device display mode (Desktop / Field Mobile), table density, and visual theme.',
    },
  },
  currency: {
    category: 'factory',
    icon: Coins,
    fr: {
      title: 'Devise, Fiscalité & Taux de Change',
      subtitle:
        'Configuration de la devise de référence ISO 4217, du symbole monétaire, de la TVA et de la période fiscale.',
    },
    ar: {
      title: 'العملة والضرائب وأسعار الصرف',
      subtitle: 'ضبط العملة المرجعية ISO 4217، رمز العملة، ضريبة القيمة المضافة والسنة المالية.',
    },
    en: {
      title: 'Currency, Tax & Exchange Rates',
      subtitle: 'Configure ISO 4217 base currency, display symbol, VAT rate, and fiscal year.',
    },
  },
  'mvt-logic': {
    category: 'factory',
    icon: RotateCcw,
    fr: {
      title: 'Référentiel des Règles de Mouvements Stock',
      subtitle:
        'Documentation opérationnelle des 5 flux magasin (Sortie/Entrée interne, externe et commandes en attente).',
    },
    ar: {
      title: 'دليل قواعد حركات المخزون',
      subtitle: 'التوثيق التشغيلي للتدفقات الخمسة للمخزن (صرف/إرجاع داخلي، خارجي، وطلبات الشراء المعلقة).',
    },
    en: {
      title: 'Stock Movement Rules Reference',
      subtitle: 'Operational reference for the 5 warehouse flows (Internal/External issue, return, and pending POs).',
    },
  },
  directory: {
    category: 'factory',
    icon: FolderSync,
    fr: {
      title: 'Réseau Local LAN & Synchronisation Excel Miroir',
      subtitle:
        "Configuration du poste hôte/client LAN, génération QR mobile terrain et liaison du fichier Excel miroir d'usine.",
    },
    ar: {
      title: 'الشبكة المحلية LAN ومزامنة ملف Excel المرآة',
      subtitle: 'إعداد عقدة المضيف/العميل على الشبكة المحلية، رمز QR للجوال، وربط ملف Excel المرآة.',
    },
    en: {
      title: 'LAN Network & Excel Mirror Synchronization',
      subtitle: 'Configure LAN Host/Client node mode, mobile QR pairing, and local Excel mirror file binding.',
    },
  },
  'backup-audit': {
    category: 'factory',
    icon: Shield,
    fr: {
      title: "Sauvegardes, Intégrité & Journal d'Audit",
      subtitle:
        'Points de restauration, diagnostic mathématique du stock, nettoyage des orphelins et journal immuable.',
    },
    ar: {
      title: 'النسخ الاحتياطي، سلامة البيانات وسجل التدقيق',
      subtitle: 'نقاط الاستعادة، فحص تطابق المخزون، معالجة السجلات اليتيمة وسجل التدقيق غير القابل للتعديل.',
    },
    en: {
      title: 'Backups, Data Integrity & Audit Ledger',
      subtitle: 'Restore points, mathematical stock diagnostics, orphan cleanup, and append-only audit logs.',
    },
  },
  admin: {
    category: 'factory',
    icon: Lock,
    fr: {
      title: 'Sécurité Administrateur, Coffre PIN & Comptes',
      subtitle:
        'Gestion de la clé maîtresse Master PIN (AES-256-GCM), des comptes système et des accès techniciens.',
    },
    ar: {
      title: 'أمان المسؤول، خزنة PIN والحسابات',
      subtitle: 'إدارة المفتاح الرئيسي Master PIN (AES-256-GCM)، حسابات النظام وصلاحيات الفنيين.',
    },
    en: {
      title: 'Admin Security, PIN Vault & User Accounts',
      subtitle: 'Manage the Master PIN key (AES-256-GCM), system portal accounts, and technician access.',
    },
  },
  injection: {
    category: 'advanced',
    icon: Sparkles,
    fr: {
      title: "Mode Démonstration & Réinitialisation d'Usine",
      subtitle:
        "Chargement contrôlé des jeux d'essai par module ou remise à zéro complète pour le démarrage réel.",
    },
    ar: {
      title: 'وضع البيانات التجريبية وإعادة ضبط المصنع',
      subtitle: 'حقن محكوم لبيانات التجربة حسب القسم أو تصفير شامل للانطلاق الفعلي بالمصنع.',
    },
    en: {
      title: 'Demo Data Seeding & Factory Reset',
      subtitle: 'Controlled per-module demo data loading or full factory wipe for production go-live.',
    },
  },
  matching: {
    category: 'advanced',
    icon: ShieldAlert,
    fr: {
      title: 'Appairage & Réconciliation des Référentiels',
      subtitle:
        'Détection et rattachement des codes machines, articles, zones ou intervenants absents des fiches officielles.',
    },
    ar: {
      title: 'مطابقة البيانات وتصحيح الارتباطات المرجعية',
      subtitle: 'اكتشاف وربط رموز الآلات أو القطع أو المناطق أو الفنيين غير المسجلين في الجداول الرسمية.',
    },
    en: {
      title: 'Entity Matching & Referential Reconciliation',
      subtitle: 'Detect and relink machine, article, zone, or user codes missing from official master tables.',
    },
  },
  'json-editor': {
    category: 'advanced',
    icon: FileSpreadsheet,
    fr: {
      title: 'Inspecteur JSON Brut (Lecture seule & Export)',
      subtitle:
        'Consultation et export en lecture seule des collections JSON du magasin de données SSOT (écrasement brut bloqué).',
    },
    ar: {
      title: 'فاحص JSON الخام (قراءة فقط وتصدير)',
      subtitle: 'فحص وتصدير للقراءة فقط لمجموعات بيانات المصدر الموحد SSOT (الكتابة المباشرة محظورة).',
    },
    en: {
      title: 'Raw JSON Inspector (Read-Only & Export)',
      subtitle: 'Read-only inspection and export of underlying SSOT JSON data collections (direct overwrite blocked).',
    },
  },
  performance: {
    category: 'advanced',
    icon: Gauge,
    fr: {
      title: 'Diagnostics Avancés & Cache Multi-Niveaux',
      subtitle:
        'Supervision de la fluidité (FPS), de la latence du moteur de calcul de stock et des caches L1/L2/L3.',
    },
    ar: {
      title: 'التشخيص المتقدم وذاكرة التخزين المؤقت متعددة المستويات',
      subtitle: 'مراقبة سلاسة الواجهة (FPS)، زمن استجابة محرك حساب المخزون وذاكرة الكاش L1/L2/L3.',
    },
    en: {
      title: 'Advanced Diagnostics & Multi-Level Cache',
      subtitle: 'Monitor UI frame rate (FPS), stock calculation engine latency, and L1/L2/L3 cache layers.',
    },
  },
};

export function SettingsPageHeader({
  tabId,
  rightSlot,
}: {
  tabId: string;
  rightSlot?: React.ReactNode;
}) {
  const { language } = useTranslation();
  const meta = SETTINGS_TAB_META[tabId] || SETTINGS_TAB_META.overview;
  const langKey = language === 'ar' ? 'ar' : language === 'en' ? 'en' : 'fr';
  const copy = meta[langKey];
  const Icon = meta.icon;

  const categoryLabel =
    meta.category === 'factory'
      ? language === 'ar'
        ? 'تشغيل المصنع'
        : language === 'en'
          ? 'Factory Operations'
          : 'Exploitation Usine'
      : language === 'ar'
        ? 'أدوات متقدمة'
        : language === 'en'
          ? 'Advanced Tools'
          : 'Système & Avancé';

  return (
    <div className="mb-6 pb-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
        <div className="nexus-icon-box w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
          <Icon className="w-5 h-5 text-accent-main dark:text-sky-400" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-black uppercase tracking-wider text-accent-main dark:text-sky-400">
              {categoryLabel}
            </span>
          </div>
          <h2 className="text-base md:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight mt-0.5">
            {copy.title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">{copy.subtitle}</p>
        </div>
      </div>
      {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
    </div>
  );
}
