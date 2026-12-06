export type AppLanguage = 'fr' | 'ar';

export interface TranslationDictionary {
  // Bottom Nav
  navTerrain: string;
  navPreventive: string;
  navArchives: string;
  navMachines: string;
  navCatalogs: string;
  // Top Bar tooltips & badges
  topNotificationsTitle: string;
  topToolboxTitle: string;
  topProfileTitle: string;
  topStatsTitle: string;
  topDataTitle: string;
  topLangLabel: string;
  // Notification Center Bottom Sheet
  notifSheetTitle: string;
  notifSheetSubtitle: string;
  notifMarkAllRead: string;
  notifEmpty: string;
  notifSendOsDigest: string;
  // Page Titles
  titleDashboard: string;
  titlePreventive: string;
  titleArchives: string;
  titleMachines: string;
  titleComponents: string;
  titleSpares: string;
  titleCorrectiveCatalog: string;
  titleToolbox: string;
  titleProfile: string;
  titleStats: string;
  titleBackup: string;
  // Catalog Sheet
  sheetCatalogTitle: string;
  sheetCatalogSubtitle: string;
  sheetSectionCatalogs: string;
  sheetSectionUtilities: string;
  catComponents: string;
  catComponentsSub: string;
  catSpares: string;
  catSparesSub: string;
  catPreventive: string;
  catPreventiveSub: string;
  catCorrective: string;
  catCorrectiveSub: string;
  catToolbox: string;
  catToolboxSub: string;
  catProfile: string;
  catProfileSub: string;
  catBackup: string;
  catBackupSub: string;
  // Dashboard Field Cockpit
  cockpitOverduePm: string;
  cockpitOpenHolds: string;
  cockpitWatchMachines: string;
  cockpitSectionPm: string;
  cockpitSectionPmSub: string;
  cockpitSectionHolds: string;
  cockpitSectionHoldsSub: string;
  cockpitSectionMachines: string;
  cockpitSectionMachinesSub: string;
  cockpitAllClearPm: string;
  cockpitAllClearHolds: string;
  cockpitMarkDone: string;
  cockpitOpenWizard: string;
  cockpitUpdateQc: string;
  cockpitOpenStats: string;
  // FAB & Quick Actions Card & Wizard
  fabNewReport: string;
  qaTitle: string;
  qaSubtitle: string;
  qaCorrective: string;
  qaCorrectiveSub: string;
  qaPreventive: string;
  qaPreventiveSub: string;
  qaNote: string;
  qaNoteSub: string;
  qaSchedulePm: string;
  qaSchedulePmSub: string;
  qaComponent: string;
  qaComponentSub: string;
  qaSparePart: string;
  qaSparePartSub: string;
  qaMachine: string;
  qaMeter: string;
  wizardStep1: string;
  wizardStep2: string;
  wizardStep3: string;
  wizardStep4: string;
  wizardStep5: string;
  wizardNext: string;
  wizardPrev: string;
  wizardSave: string;
  wizardSavePdf: string;
  wizardCancel: string;
  // Preventive 3 Tabs
  pmTabCalendar: string;
  pmTabGammes: string;
  pmTabAssign: string;
  pmAddForDay: string;
  pmVerifyDone: string;
  pmMeterBased: string;
  pmTimeBased: string;
  pmUpdateMeter: string;
  // Machines
  machinesAddBtn: string;
  machinesSearchPlaceholder: string;
  machinesFilterAll: string;
  machinesQuickReport: string;
  machinesQuickDossier: string;
  machinesQuickMeter: string;
  // Archives
  archivesAllMonths: string;
  archivesFiltersBtn: string;
  archivesEmpty: string;
  archivesReset: string;
  // Common
  commonClose: string;
  commonSave: string;
  commonCancel: string;
  commonEdit: string;
  commonDelete: string;
  commonSearch: string;
}

export const TRANSLATIONS: Record<AppLanguage, TranslationDictionary> = {
  fr: {
    navTerrain: 'Terrain',
    navPreventive: 'Préventif',
    navArchives: 'Archives',
    navMachines: 'Machines',
    navCatalogs: 'Catalogues',
    topNotificationsTitle: 'Centre de notifications & alertes',
    topToolboxTitle: 'Boîte à outils & Carnet de savoir-faire',
    topProfileTitle: 'Profil Technicien, Pointage & Sync Locale',
    topStatsTitle: 'Statistiques & Fiabilité ISO 14224',
    topDataTitle: 'Données, Sauvegarde & Audit',
    topLangLabel: 'FR',
    notifSheetTitle: 'Alertes & Messages',
    notifSheetSubtitle: 'PM · Stock · Attentes EN 13306 · Système',
    notifMarkAllRead: 'Tout lire',
    notifEmpty: 'Aucune alerte active dans cette catégorie.',
    notifSendOsDigest: 'Envoyer un résumé vers le téléphone',
    titleDashboard: 'Poste Terrain',
    titlePreventive: 'Maintenance Préventive',
    titleArchives: 'Archives & Correctif',
    titleMachines: 'Parc Machines & Zones',
    titleComponents: 'Catalogue Composants',
    titleSpares: 'Catalogue Pièces',
    titleCorrectiveCatalog: 'Catalogue Correctif',
    titleToolbox: 'Outils & Carnet de Savoir',
    titleProfile: 'Profil Tech & Poste Admin',
    titleStats: 'Statistiques & Fiabilité',
    titleBackup: 'Données, Excel & PDF',
    sheetCatalogTitle: 'Catalogues, Outils & Données',
    sheetCatalogSubtitle: 'Composants · Pièces · Gammes · Outils · Profil · Données',
    sheetSectionCatalogs: 'Catalogues Normatifs (IEC · eCl@ss · ISO)',
    sheetSectionUtilities: 'Poste Technicien, Outils & Données',
    catComponents: 'Catalogue Composants',
    catComponentsSub: 'Modèles assemblages & organes BOM (IEC 81346)',
    catSpares: 'Catalogue Pièces de Rechange',
    catSparesSub: 'SKU 4 couches, stock min & ruptures (eCl@ss)',
    catPreventive: 'Catalogue Préventif (Gammes)',
    catPreventiveSub: 'Procédures standards & affectations (EN 13306)',
    catCorrective: 'Catalogue Correctif (Pannes)',
    catCorrectiveSub: 'Modes, causes racines & fiches réflexes (ISO 14224)',
    catToolbox: 'Boîte à Outils & Carnet Terrain',
    catToolboxSub: 'Calculatrices (P/U/I/R, 3~ 400V, Hydraulique) & Leçons',
    catProfile: 'Profil Technicien & Pointage',
    catProfileSub: 'Matricule, zone, heures/HS, appareil & Sync LAN locale',
    catBackup: 'Données, Excel/PDF & Coffre',
    catBackupSub: 'Export/Import Excel & PDF, partage Android & AES-256',
    cockpitOverduePm: 'PM Dues',
    cockpitOpenHolds: 'Attentes',
    cockpitWatchMachines: 'Surveillance',
    cockpitSectionPm: 'Préventif du Jour & En Retard',
    cockpitSectionPmSub: 'Validation 1-clic ou ouverture rapport A4',
    cockpitSectionHolds: 'Interventions Suspendues & Sorties Externes',
    cockpitSectionHoldsSub: 'PR Magasin · BR Atelier · SORT-EXT Bobinage',
    cockpitSectionMachines: 'Équipements à Surveiller',
    cockpitSectionMachinesSub: 'Machines hors statut nominal ou à compteur élevé',
    cockpitAllClearPm: 'Toutes les gammes préventives sont à jour.',
    cockpitAllClearHolds: 'Aucun sous-ordre en attente ou sortie externe active.',
    cockpitMarkDone: 'Fait ✓',
    cockpitOpenWizard: 'Rapport',
    cockpitUpdateQc: 'Suivre / QC',
    cockpitOpenStats: 'Voir KPIs & Pareto',
    fabNewReport: 'Actions rapides',
    qaTitle: 'Action Rapide Terrain',
    qaSubtitle: 'Créer ou planifier en 1 clic',
    qaCorrective: 'Rapport Correctif',
    qaCorrectiveSub: 'Panne, RCA & attentes',
    qaPreventive: 'Rapport Préventif',
    qaPreventiveSub: 'Fiche PM & mesures',
    qaNote: 'Note / Astuce',
    qaNoteSub: 'Rétrofit & savoir-faire',
    qaSchedulePm: 'Planifier PM',
    qaSchedulePmSub: 'Calendrier / Compteur',
    qaComponent: 'Composant BOM',
    qaComponentSub: 'Monter organe IEC',
    qaSparePart: 'Pièce (SKU)',
    qaSparePartSub: 'Codifier eCl@ss',
    qaMachine: '+ Machine',
    qaMeter: 'Compteur (h)',
    wizardStep1: '1. Équipement',
    wizardStep2: '2. Diagnostic',
    wizardStep3: '3. Attentes',
    wizardStep4: '4. Travaux',
    wizardStep5: '5. A4 & Envoi',
    wizardNext: 'Suivant',
    wizardPrev: 'Retour',
    wizardSave: 'Enregistrer',
    wizardSavePdf: 'Enregistrer & PDF A4',
    wizardCancel: 'Fermer',
    pmTabCalendar: 'Calendrier',
    pmTabGammes: 'Gammes',
    pmTabAssign: 'Affecter',
    pmAddForDay: 'Planifier',
    pmVerifyDone: 'Valider fait ✓',
    pmMeterBased: 'Compteur (h)',
    pmTimeBased: 'Calendaire',
    pmUpdateMeter: 'Compteur',
    machinesAddBtn: '+ Machine',
    machinesSearchPlaceholder: 'Code (ELV-06), nom, zone, série...',
    machinesFilterAll: 'Toutes',
    machinesQuickReport: '+ Rapport',
    machinesQuickDossier: 'BOM',
    machinesQuickMeter: 'Compteur',
    archivesAllMonths: 'Tous',
    archivesFiltersBtn: 'Filtres',
    archivesEmpty: 'Aucune fiche ne correspond à ces filtres.',
    archivesReset: 'Réinitialiser',
    commonClose: 'Fermer',
    commonSave: 'Enregistrer',
    commonCancel: 'Annuler',
    commonEdit: 'Modifier',
    commonDelete: 'Supprimer',
    commonSearch: 'Rechercher...',
  },
  ar: {
    navTerrain: 'الميدان',
    navPreventive: 'الوقائية',
    navArchives: 'الأرشيف',
    navMachines: 'الآلات',
    navCatalogs: 'الكاتالوج',
    topNotificationsTitle: 'مركز الإشعارات والتنبيهات',
    topToolboxTitle: 'حقيبة الأدوات الهندسية ودفتر المعرفة',
    topProfileTitle: 'ملف التقني وساعات العمل والمزامنة المحلية',
    topStatsTitle: 'الإحصائيات والاعتمادية ISO 14224',
    topDataTitle: 'البيانات والنسخ الاحتياطي',
    topLangLabel: 'AR',
    notifSheetTitle: 'التنبيهات والرسائل',
    notifSheetSubtitle: 'الوقائية · المخزون · الانتظار EN 13306 · النظام',
    notifMarkAllRead: 'قراءة الكل',
    notifEmpty: 'لا توجد تنبيهات نشطة في هذا القسم حالياً.',
    notifSendOsDigest: 'إرسال ملخص كإشعار للهاتف',
    titleDashboard: 'قمرة الميدان اليومية',
    titlePreventive: 'الصيانة الوقائية والروزنامة',
    titleArchives: 'الأرشيف والتدخلات',
    titleMachines: 'حظيرة الآلات والمناطق',
    titleComponents: 'كاتالوج المكونات',
    titleSpares: 'كاتالوج قطع الغيار',
    titleCorrectiveCatalog: 'كاتالوج الأعطال والتصحيح',
    titleToolbox: 'الأدوات الهندسية ودفتر المعرفة',
    titleProfile: 'ملف التقني وساعات العمل',
    titleStats: 'الإحصائيات والاعتمادية',
    titleBackup: 'البيانات، Excel و PDF',
    sheetCatalogTitle: 'الكاتالوجات والأدوات والبيانات',
    sheetCatalogSubtitle: 'مكونات · قطع غيار · وقائية · أدوات · ملف التقني · البيانات',
    sheetSectionCatalogs: 'الكاتالوجات القياسية (IEC · eCl@ss · ISO)',
    sheetSectionUtilities: 'مركز التقني والأدوات والبيانات',
    catComponents: 'كاتالوج المكونات والتجميعات',
    catComponentsSub: 'قوالب Assemblages وشجرة BOM (IEC 81346)',
    catSpares: 'كاتالوج قطع الغيار',
    catSparesSub: 'ترميز SKU والمخزون الحرج (eCl@ss)',
    catPreventive: 'كاتالوج الصيانة الوقائية',
    catPreventiveSub: 'الإجراءات القياسية والربط بالآلات (EN 13306)',
    catCorrective: 'كاتالوج التصحيح والأعطال',
    catCorrectiveSub: 'أكواد الأعطال والأسباب والإجراءات القياسية (ISO 14224)',
    catToolbox: 'حقيبة الأدوات ودفتر المعرفة الميداني',
    catToolboxSub: 'حاسبات (P/U/I/R، محركات 400V، هيدروليك) ودروس تقنية',
    catProfile: 'ملف التقني وساعات العمل والمزامنة',
    catProfileSub: 'الهوية، المنطقة، الساعات الإضافية، الجهاز ومشاركة LAN',
    catBackup: 'البيانات، Excel/PDF والخزنة',
    catBackupSub: 'تصدير واستيراد Excel وPDF، مشاركة أندرويد وتشفير AES-256',
    cockpitOverduePm: 'وقائية مستحقة',
    cockpitOpenHolds: 'قيد الانتظار',
    cockpitWatchMachines: 'تحت المراقبة',
    cockpitSectionPm: 'مهام الوقائية اليوم والمتأخرة',
    cockpitSectionPmSub: 'تحقق بضغطة واحدة أو فتح تقرير A4',
    cockpitSectionHolds: 'التدخلات المعلّقة والخروج الخارجي',
    cockpitSectionHoldsSub: 'مشتريات PR · ورشة BR · لف خارجي SORT-EXT',
    cockpitSectionMachines: 'آلات تتطلب المتابعة',
    cockpitSectionMachinesSub: 'آلات غير مستقرة أو قريبة من حد ساعات التشغيل',
    cockpitAllClearPm: 'جميع المهام الوقائية محدثة ولا يوجد تأخير.',
    cockpitAllClearHolds: 'لا توجد طلبات معلّقة أو قطع في الإصلاح الخارجي.',
    cockpitMarkDone: 'تم ✓',
    cockpitOpenWizard: 'تقرير',
    cockpitUpdateQc: 'متابعة / QC',
    cockpitOpenStats: 'عرض الإحصائيات وPareto',
    fabNewReport: 'إجراء سريع',
    qaTitle: 'إجراء ميداني سريع',
    qaSubtitle: 'تسجيل أو برمجة بضغطة واحدة',
    qaCorrective: 'تقرير تصحيحي',
    qaCorrectiveSub: 'عطل، RCA وتعليق',
    qaPreventive: 'تقرير وقائي',
    qaPreventiveSub: 'فحص PM وقياسات',
    qaNote: 'ملاحظة / حيلة',
    qaNoteSub: 'خبرة ميدانية وتطوير',
    qaSchedulePm: 'برمجة وقائية',
    qaSchedulePmSub: 'تاريخ أو عداد ساعات',
    qaComponent: 'مكوّن BOM',
    qaComponentSub: 'تركيب عضو IEC',
    qaSparePart: 'قطعة غيار SKU',
    qaSparePartSub: 'ترميز eCl@ss',
    qaMachine: '+ آلة جديدة',
    qaMeter: 'عداد الساعات',
    wizardStep1: '1. الآلة',
    wizardStep2: '2. التشخيص',
    wizardStep3: '3. الانتظار',
    wizardStep4: '4. الأشغال',
    wizardStep5: '5. A4 وحفظ',
    wizardNext: 'التالي',
    wizardPrev: 'السابق',
    wizardSave: 'حفظ التقرير',
    wizardSavePdf: 'حفظ وتوليد PDF A4',
    wizardCancel: 'إغلاق',
    pmTabCalendar: 'الروزنامة',
    pmTabGammes: 'الإجراءات',
    pmTabAssign: 'ربط بآلة',
    pmAddForDay: 'إضافة مهمة',
    pmVerifyDone: 'تأكيد الإنجاز ✓',
    pmMeterBased: 'بالعداد (h)',
    pmTimeBased: 'بالتاريخ',
    pmUpdateMeter: 'العداد',
    machinesAddBtn: '+ آلة',
    machinesSearchPlaceholder: 'رمز الآلة (ELV-06)، الاسم، المنطقة...',
    machinesFilterAll: 'الكل',
    machinesQuickReport: '+ تقرير',
    machinesQuickDossier: 'BOM',
    machinesQuickMeter: 'العداد',
    archivesAllMonths: 'الكل',
    archivesFiltersBtn: 'فلاتر',
    archivesEmpty: 'لا توجد تقارير مطابقة للفلترة الحالية.',
    archivesReset: 'إعادة الضبط',
    commonClose: 'إغلاق',
    commonSave: 'حفظ',
    commonCancel: 'إلغاء',
    commonEdit: 'تعديل',
    commonDelete: 'حذف',
    commonSearch: 'بحث...',
  },
};

export function translate(
  lang: AppLanguage,
  key: keyof TranslationDictionary
): string {
  return TRANSLATIONS[lang]?.[key] || TRANSLATIONS.fr[key];
}
