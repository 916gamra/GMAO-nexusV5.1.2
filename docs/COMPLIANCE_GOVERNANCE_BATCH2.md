# 🏛️ حزمة الامتثال الصناعي والحوكمة المتقدمة — الحزمة الثانية (`COMPLIANCE-GOV-B2`)

توثّق هذه الوثيقة المعمارية القفزة التنفيذية للحزمة الثانية داخل **NEXUS GMAO (v5.1.3)**، والمصممة لإحكام الامتثال القانوني (HSE/VGP)، حوكمة الموردين وعقود الـ `SLA`، تتبع ضمانات الآلات، تأهيلات الكادر البشري، وتعميق معيار `EN 13306` عبر فصل زمن الاستجابة (`MWT`) عن زمن الإصلاح الفعلي (`MTTR`) وحساب العبء الوقائي السنوي (`ETP`).

---

## 1. مفاتيح التخزين القياسية (`SSOT`) وتكافؤ خادم الشبكة المحلية (`LAN Sync`)

تم تسجيل ثلاث مجموعات بيانات جديدة بالكامل ضمن النواة الموحدة مع ترحيل تلقائي إلى `IndexedDB` (`IDB_PRIMARY_KEYS`)، مسح نظيف عند `clearAllForRealFactory` (`START_MODE === 'empty'`)، وتكافؤ كامل في قائمة الكيانات المسموح بها على خادم `server.ts` (`ALLOWED_ENTITIES`):

| الكيان | مفتاح التخزين القياسي (`STORAGE_KEYS`) | اسم الكيان في الخادم (`ALLOWED_ENTITIES`) | المستودع والشريحة |
| :--- | :--- | :--- | :--- |
| **سجل الفحوصات التنظيمية** | `gmao_regulatory_controls_v1` | `regulatoryControls` | `ComplianceGovernanceRepo` · `complianceGovernanceSlice` |
| **الموردون وعقود الـ SLA** | `gmao_supplier_contracts_v1` | `supplierContracts` | `ComplianceGovernanceRepo` · `complianceGovernanceSlice` |
| **تأهيلات الفنيين (HSE)** | `gmao_technician_habilitations_v1` | `technicianHabilitations` | `ComplianceGovernanceRepo` · `complianceGovernanceSlice` |
| **ضمانات الآلات** | حقول اختيارية في `gmao_machines_v2` (`date_fin_garantie`, `fournisseur_garantie`, `duree_garantie_mois`) | `machines` | `handleUpdateMachineWarranty` + `AUDIT_EVENTS` |

---

## 2. المحاور الخمسة المنفّذة بالكود والاختبارات

### 2.1. سجل الفحوصات التنظيمية الإلزامية (`Contrôles Réglementaires` — VGP / Q18 / Étalonnage / ATEX)
- **المسار والواجهة:** شاشة `#compliance_hub` (`src/presentation/pages/compliance/ComplianceGovernanceView.tsx`) المدرجة ضمن قائمة القيادة (`Dashboard ➔ Conformité & Contrats`).
- **المحرك التحليلي (`src/domain/compliance/regulatoryControlService.ts`):**
  - حساب آلي آمن لتاريخ الاستحقاق القادم (`computeNextDueDate` مع تثبيت نهايات الأشهر `End-of-Month Clamping`).
  - أولوية حالات الامتثال الصارمة:
    1. `EXPIRE` إذا تجاوز تاريخ الاستحقاق تاريخ اليوم (`daysRemaining < 0`).
    2. `RESERVE_OUVERTE` إذا وُجدت تحفظات مفتوحة (`reserves` بحالة `OUVERTE`) أو كان التقرير `NON_CONFORME`.
    3. `A_RENOUVELER` خلال نافذة الإنذار الاستباقي (`≤ 30 يوماً`).
    4. `CONFORME` عند صلاحية الشهادة وخلوها من أي تحفظ مفتوح.
  - **تحويل التحفظات إلى `DI` بضغطة واحدة:** الزر `Créer DI` على أي تحفظ مفتوح يُنشئ فوراً طلب تدخل تصحيحي حقيقي (`handleAddDemandeIntervention`) مرتبط بالآلة المسجلة ويربط مرجع الـ `DI` بالتحفظ (`linkedDiRef`) مع قيد في `AUDIT_EVENTS`. وعند رفع التحفظ (`Lever`)، ينتقل الفحص تلقائياً إلى `CONFORME` إذا لم تبقَ تحفظات مفتوحة.

### 2.2. سجل الموردين وعقود الصيانة والـ `SLA` (`Fournisseurs & Contrats SLA`)
- توثيق الموردين والمقاولين والهيئات المعتمدة، أرقام العقود، هواتف المناوبة، التكلفة السنوية، وأهداف الـ `SLA` (`slaResponseHours` و`slaResolutionHours`).
- **القياس الفعلي لاحترام الـ `SLA`:** يقوم المحرك `evaluateSupplierContracts` بمطابقة اسم المزوّد تلقائياً مع أوامر العمل التصحيحية الخارجية (`prestataire_atelier`) وسجلات الخروج الخارجي (`sortiesExterne`) لحساب نسبة احترام الـ `SLA` الفعلية ومراقبة العقود القريبة من الانتهاء (`≤ 60 يوماً`).

### 2.3. رادار انتهاء ضمان الآلات (`Garanties Parc Machines`)
- يستقرئ الآلات النشطة حصراً عبر `filterActiveMachines(machines)` ويصنّفها إلى: `ACTIVE`، `EXPIRING_SOON (≤ 90j)`، `EXPIRED`، و`UNTRACKED` (مع دعم الاستنتاج التلقائي من `date_mise_en_service + duree_garantie_mois`).
- يتيح تعديلاً فورياً مباشراً لبيانات الضمان داخل الجدول يُحفظ مباشرة في سجل الآلات `machines` ويُسجّل في `AUDIT_EVENTS` (`MACHINE_WARRANTY_UPDATED`).

### 2.4. تأهيلات الفنيين وسلامة الورش (`Habilitations Électriques · CACES · SST · Hauteur · ATEX`)
- مدمج مباشرة داخل شاشة **`Utilisateurs & Équipes`** (`src/presentation/pages/utilisateurs/components/TechnicianHabilitationsPanel.tsx`) مع قوالب سريعة (`B2V/BR`, `H0V/B1V`, `CACES R489 Cat 3`, `CACES R486`, `SST`, `ATEX`) وحساب تلقائي لفترة الصلاحية والإنذار المبكر (`≤ 30 يوماً` / `منتهية`)، كما يظهر ملخصه التنفيذي داخل مركز الامتثال `#compliance_hub`.

### 2.5. فصل زمن الاستجابة `MWT` عن `MTTR` + حساب العبء الوقائي السنوي `Charge Annuelle PM & ETP`
- **المحرك الرياضي (`src/domain/reliability/maintenanceWorkloadAndMwtService.ts`):**
  - **تفكيك `EN 13306` (`MWT` vs `MTTR` vs `MDT`):** يُعرض في شاشة التحليل التصحيحي (`AnalyseCorrectiveTab.tsx` ➔ `MwtVsMttrDecompositionCard.tsx`). يستبعد الطلبات المرفوضة (`REJECTED`) والساعات المقلوبة السالبة، ويفصل بين زمن الانتظار والاستجابة (`MWT`) وزمن الإصلاح التقني الفعلي (`MTTR`) والانتظار اللوجستي، مع تشخيص إداري مباشر (`REACTIVE_BOTTLENECK` / `REPAIR_COMPLEXITY` / `BALANCED`) وجدول حسب الأولوية.
  - **العبء الوقائي السنوي (`PreventiveAnnualWorkloadCard.tsx` في `PreventiveView.tsx`):** يحوّل جميع التواترات الصناعية (بما فيها `Quotidien 5j/7 = 260`، `Hebdo = 52`، `Bimensuel = 26`، `Mensuel = 12`، `Bimestriel 2M = 6`، `Trimestriel = 4`، `Semestriel = 2`، `Annuel = 1`) إلى إجمالي الساعات السنوية والأسبوعية ومكافئ الدوام الكامل **`ETP`** على قاعدة `1,600 ساعة/سنة` مع توزيع حسب التواتر، المنطقة، وأكثر الآلات استهلاكاً للوقائي.

---

## 3. التحقق الآلي والتشغيلي
- **الاختبارات الآلية:** `src/tests/unit/batch2ComplianceGovernance.test.ts` (7 اختبارات تغطي الفحوصات التنظيمية، التأهيلات، عقود الـ SLA، رادار الضمان، فصل `MWT/MTTR` وحماية الساعات المعكوسة، وحساب العبء الوقائي السنوي والـ `ETP`).
- **الأمان والصلاحيات (`RBAC`):** حوكمة Fail-Closed في `AuthorizationService.tsx` (تعديل الامتثال والعقود حصراً لـ `ADMIN` / `RESPONSABLE_MAINTENANCE`، والقراءة المتاحة لـ `RESPONSABLE_MAGASIN` و`VIEWER`، مع منع التعديل غير المصرح به).
