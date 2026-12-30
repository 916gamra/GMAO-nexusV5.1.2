# توثيق تدقيق المرحلة G2 — الأصول، الهيكلية، العائلات، القوالب، المخططات والـ BOM

- **الحالة:** مغلقة 100% (`CRITICAL = 0`, `HIGH = 0`, `MEDIUM = 0`, `LOW = 0`)
- **النطاق:** `machines`، هرمية `LINE/MACHINE`، `families`، `templates`، `blueprints`، `machineDocuments`، `generalSystemTypes`، `machineElementsLedger` (BOM)، وقوائم اختيار الآلات.
- **ملف اختبارات الانحدار الرئيسي:** `src/tests/unit/G2AssetBlueprintHardening.test.tsx`

---

## 1. ملخص الإصابات حسب الخطورة

| درجة الخطورة | العدد المكتشف | المُصلح | المتبقّي |
| :--- | :---: | :---: | :---: |
| **CRITICAL** | 1 | 1 | 0 |
| **HIGH** | 4 | 4 | 0 |
| **MEDIUM** | 3 | 3 | 0 |
| **LOW** | 2 | 2 | 0 |
| **الإجمالي** | **10** | **10** | **0** |

---

## 2. تفاصيل الملاحظات والإصلاحات

### CRITICAL (1 / 1 مُصلح)

#### `G2-01` — عدم تطابق صلاحيات RBAC للخادم والعميل على كتالوج الأصول والآلات
- **الخطورة:** `CRITICAL`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** كيانات كتالوج الأصول (`families`, `templates`, `blueprints`, `machineDocuments`, `generalSystemTypes`) لم تكن مشمولة بحراسة موحّدة في `serverRbacPolicy.ts`، ومعالجات العميل لـ `Machine` / `Family` / `Template` / `Blueprint` كانت تفتقر لحراسة RBAC صريحة عند وجود مستخدم مسجّل.
- **الإصلاح المُطبّق:**
  - `src/core/security/serverRbacPolicy.ts`: تعريف `ASSET_CATALOG_ENTITIES` وتوحيد صلاحياتها: حظر `TECHNICIEN`/`OPERATEUR`/`RESPONSABLE_MAGASIN` بالكامل، السماح لـ `RESPONSABLE_MAINTENANCE` بـ `POST`/`PUT` ومنعه من `DELETE`، وإبقاء `DELETE` لـ `ADMIN` فقط، مع ضبط طرق HTTP لـ `machines`.
  - `src/hooks/useAppComplexHandlers.ts` (`assertAssetPermission`) و`src/hooks/useAppEntityActions.ts`: حراسة جميع عمليات الإضافة/التعديل/الحذف وتطبيق خطط Blueprints.
- **الاختبار:** `G2AssetBlueprintHardening.test.tsx` (`G2-01`).

---

### HIGH (4 / 4 مُصلح)

#### `G2-02` — ثغرات تصادم إعادة تسمية الآلة ودورات الهرمية والربط بأب مؤرشف
- **الخطورة:** `HIGH`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** إمكانية تصادم رمز الآلة عند إعادة التسمية، أو إنشاء دورة في شجرة `parent_id` (`LINE-A -> MCH-B -> LINE-A`)، أو ربط آلة بنفسها، أو إلحاقها بخط إنتاج مؤرشف (`ARCHIVEE`)، أو إنشاء آلة بتسمية فارغة.
- **الإصلاح المُطبّق:**
  - `src/hooks/useAppComplexHandlers.ts`: إضافة `validateMachineParentAssignment` (منع الأب الذاتي، الدورات عبر `wouldCreateHierarchyCycle`، والأب المؤرشف)، وحراسة تصادم الرمز غير الحساس لحالة الأحرف في `handleUpdateMachine`، والتحقق من التسمية في `handleAddMachine`.
- **الاختبار:** `G2AssetBlueprintHardening.test.tsx` (`G2-02`).

#### `G2-03` — حذف فيزيائي غير آمن لآلات تمتلك قراءات عدّاد أو وثائق أو أطفالاً مؤرشفين
- **الخطورة:** `HIGH`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** لم تكن `dataIntegrityService.getMachineDependencies` تفحص `meterReadings` و`machineDocuments`، ولم تكن `handleDeleteMachine` تمنع الحذف الفيزيائي لخط أب لديه أطفال مؤرشفون (`allChildrenIds`).
- **الإصلاح المُطبّق:**
  - `src/services/dataIntegrityService.ts`: إضافة `meterReadings` و`machineDocuments` إلى `MachineDependenciesParams` و`getMachineDependencies`.
  - `src/hooks/useAppComplexHandlers.ts`: التحويل التلقائي للأرشفة الآمنة (`ARCHIVED`) عند وجود `meterReadings` أو `machineDocuments` أو `allChildrenIds`.
  - `src/presentation/pages/machines/components/MachinesRegisteredModals.tsx` و`src/presentation/pages/equipment/EquipmentView.tsx`: تمرير `meterReadings` و`machineDocuments` إلى معاينة نافذة الحذف/الأرشفة.
- **الاختبار:** `G2AssetBlueprintHardening.test.tsx` (`G2-03`).

#### `G2-04` — تصادمات `Family`/`Template`/`Blueprint`، الحذف الحسّاس لحالة الأحرف، ونقاء الطبقة الثالثة (Tier-3 Purity)
- **الخطورة:** `HIGH`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** إمكانية تصادم الرموز عند التعديل، وتجاوز منع الحذف عند اختلاف حالة الأحرف (`fam-01` مقابل `FAM-01`)، وإمكانية تسرب حقول فيزيائية (`id_zone`, `id_zone_default`, `technician`) داخل `Blueprint` (مخالفة للقاعدة 4)، وعدم تمرير إعادة تسمية `Blueprint` إلى الآلات ومهام الوقائي.
- **الإصلاح المُطبّق:**
  - `src/hooks/useAppComplexHandlers.ts`: حراسة تصادم الرموز وحماية الحذف غير الحساسة لحالة الأحرف لـ `Family` و`Template`.
  - `src/hooks/useAppEntityActions.ts`: إضافة `stripPhysicalBlueprintFields` لتنقية كل `Blueprint` عند الإضافة/التعديل، ومنع تصادم التسمية، وتمرير إعادة تسمية `id_blueprint` إلى `machines` و`preventiveTasks`.
- **الاختبار:** `G2AssetBlueprintHardening.test.tsx` (`G2-04`).

#### `G2-05` — ظهور الآلات المؤرشفة في قوائم التصريح بالأعطال على الجوال وتعديل الحركات
- **الخطورة:** `HIGH`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** قوائم اختيار الآلات في إنشاء DI على الجوال وتعديل حركات المخزون كانت تعرض الآلات المؤرشفة.
- **الإصلاح المُطبّق:**
  - `src/presentation/components/shell/mobile/SupervisoryMobileCockpit.tsx` و`src/presentation/pages/warehouse/MouvementsJournalTable.tsx`: تطبيق التصفية بـ `filterActiveMachines` (مع الإبقاء الآمن على القيمة الحالية فقط عند تعديل سجل تاريخي قديم).
- **الاختبار:** `G2AssetBlueprintHardening.test.tsx` (`G2-05`).

---

### MEDIUM (3 / 3 مُصلح)

#### `G2-06` — حراسة RBAC وفحص FK وتمرير إعادة تسمية الآلة لـ `machineDocuments`
- **الخطورة:** `MEDIUM`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** كانت `handleAddMachineDocument` و`handleDeleteMachineDocument` في المتجر تعمل بدون حراسة RBAC أو تحقق من وجود الآلة في `machines`، كما لم يكن تغيير رمز الآلة يُحدّث `machineDocuments.machineCode`، وكان زر الحذف في الواجهة مربوطاً بـ `machine.edit` بدل `machine.delete`.
- **الإصلاح المُطبّق:**
  - `src/store/slices/operationalExcellenceSlice.ts`: حراسة `handleAddMachineDocument` بـ `machine.edit`/`equipment.edit` وفحص وجود الآلة وتخزين رمزها القانوني، وحراسة `handleDeleteMachineDocument` بـ `machine.delete`/`equipment.delete` (متطابقاً مع `serverRbacPolicy`).
  - `src/presentation/pages/machines/components/MachineDocumentsVaultTab.tsx`: مواءمة زر الرفع مع `machine.edit`/`equipment.edit` وزر الحذف مع `machine.delete`/`equipment.delete`.
  - `src/hooks/useAppEntityActions.ts` و`src/hooks/useAppComplexHandlers.ts`: تمرير `setMachineDocuments` وتحديث `machineCode` تلقائياً عند إعادة تسمية الآلة.
- **الاختبار:** `G2AssetBlueprintHardening.test.tsx` (`G2-06`).

#### `G2-07` — تمرير تحديث معرّف/اسم الفني على الآلات وتطبيع القائمة في نافذة التعديل
- **الخطورة:** `MEDIUM`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** كانت `handleUpdateTechnician` تمرّر فقط تطابق الاسم الحرفي على `m.technician` وتتجاهل إعادة تسمية `id_technician` وحقول `technicien` / `technicien_responsable` واختلاف حالة الأحرف، كما كانت `MachinesRegisteredModals` لا تطابق الاسم القديم مع `id_technician`.
- **الإصلاح المُطبّق:**
  - `src/hooks/useAppComplexHandlers.ts` (`handleUpdateTechnician`): تمرير تحديث `id_technician` وتحديث الاسم القديم (غير حساس لحالة الأحرف) عبر `technician`, `technicien`, `technicien_responsable` في `machines`.
  - `src/presentation/pages/machines/components/MachinesRegisteredModals.tsx`: حل القيمة المعروضة في `CustomSelect` إلى المعرّف القانوني `id_technician` عند وجود اسم قديم محفوظ.
- **الاختبار:** `G2AssetBlueprintHardening.test.tsx` (`G2-07`).

#### `G2-08` — حراسة RBAC على عمليات تعديل BOM (`machineElementsLedger`) في المتجر
- **الخطورة:** `MEDIUM`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** كانت الدوال الست في `assetNexusSlice.ts` (`addMachineElement`, `updateMachineElement`, `upsertMachineElementsBatch`, `updateMachineElementsBatch`, `deleteMachineElement`, `duplicateBOMToTwins`) تقبل التعديل من أي دور عند الاستدعاء المباشر.
- **الإصلاح المُطبّق:**
  - `src/store/slices/assetNexusSlice.ts`: إضافة `assertSlicePermission(['machine.edit', 'equipment.edit', 'warehouse.manage'])` لحجب `TECHNICIEN`/`OPERATEUR`/`VIEWER` والسماح لـ `ADMIN`/`RESPONSABLE_MAINTENANCE`/`RESPONSABLE_MAGASIN` بما يطابق `serverRbacPolicy.ts`.
- **الاختبار:** `G2AssetBlueprintHardening.test.tsx` (`G2-08`).

---

### LOW (2 / 2 مُصلح)

#### `G2-09` — وعي نافذة حذف `FamilyView` بالمخططات المرتبطة (`blueprints`) وتطبيع مفاتيح العدّ
- **الخطورة:** `LOW`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** كانت نافذة الحذف في `FamilyView.tsx` تتحقق فقط من `templates` و`machines` بمطابقة حساسة لحالة الأحرف، وتتجاهل `blueprints` المرتبطة بالعائلة.
- **الإصلاح المُطبّق:**
  - `src/presentation/pages/machines/FamilyView.tsx`: قراءة `blueprints` من المتجر (أو الـ prop الاختياري)، تطبيع خرائط العدّ إلى أحرف كبيرة (`blueprintCountByFamilyMap`، `templateCountByFamilyMap`، `machineCountByFamilyMap`)، وحظر الحذف مع عرض عدد الـ `blueprint(s)`.
- **الاختبار:** `G2AssetBlueprintHardening.test.tsx` (`G2-09`).

#### `G2-10` — نقل تعديل وحذف `generalSystemTypes` من الواجهة إلى إجراءات المتجر المحروسة
- **الخطورة:** `LOW`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** كانت `EquipmentView.tsx` تعدّل وتحذف `generalSystemTypes` مباشرةً عبر `setGeneralSystemTypes` و`appendAuditEvent` داخل الواجهة دون حراسة RBAC موحّدة في طبقة المتجر.
- **الإصلاح المُطبّق:**
  - `src/store/slices/assetNexusSlice.ts`: إضافة `handleUpdateGeneralSystemType` و`handleDeleteGeneralSystemType` وحراسة `handleAddGeneralSystemType` و`handleToggleGeneralSystemType` بـ RBAC + التحقق من التكرار + منع الحذف عند وجود معدات مرتبطة + تسجيل `auditEvents`.
  - ربطها عبر `src/types/store.ts`, `src/store/useGmaoStore.ts`, `src/hooks/useGmaoState.ts`, `src/presentation/router/useAppRouterProps.ts`, و`src/presentation/pages/equipment/EquipmentView.tsx`.
- **الاختبار:** `G2AssetBlueprintHardening.test.tsx` (`G2-10`).

---

## 3. التحقق المُنفّذ لـ G2
- **Vitest:** `132/132` اختبار ناجح عبر 12 ملف اختبار (`G2AssetBlueprintHardening.test.tsx`, `Group02ParcMachinesAuditFixes.test.tsx`, `ParcMachinesPhaseA.test.ts`, `ParcMachinesPhaseB.test.ts`, `Phase7AssetBomNexus.test.ts`, `ZoneUsersEquipmentPhaseA.test.ts`, `ZoneUsersEquipmentPhaseC.test.ts`, `GroupZoneUsersEquipmentHardening.test.tsx`, `G1ReferentialAndAuthHardening.test.tsx`, `Phase1RbacAndFieldRosterSeparation.test.ts`, `MachinePassportAndReplenishment.test.ts`, `shellPolicy.test.ts`).
- **TypeScript:** `npm run typecheck`, `npm run typecheck:server`, `npm run typecheck:strict` — 0 أخطاء.
- **Lint & Build:** `eslint .` و`npm run build` (`compile_applet`) — ناجحان بالكامل.
