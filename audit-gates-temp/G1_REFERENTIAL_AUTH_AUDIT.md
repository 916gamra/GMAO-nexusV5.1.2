# توثيق تدقيق المرحلة G1 — الطبقة المرجعية، الموظفون، الحسابات والصلاحيات (Referential & Auth)

- **الحالة:** مغلقة 100% (`CRITICAL = 0`, `HIGH = 0`, `MEDIUM = 0`, `LOW = 0`)
- **النطاق:** `zones`، `technicians`، `operations`، `authAccounts`، `serverRbacPolicy`، `authRoutes`، `AuthService`، `zoneDeleteDependencies`، `ZonesView`، وروابط الربط مع الآلات والمستودع والحركات والصيانة.
- **ملف اختبارات الانحدار الرئيسي:** `src/tests/unit/G1ReferentialAndAuthHardening.test.tsx`

---

## 1. ملخص الإصابات حسب الخطورة

| درجة الخطورة | العدد المكتشف | المُصلح | المتبقّي |
| :--- | :---: | :---: | :---: |
| **CRITICAL** | 2 | 2 | 0 |
| **HIGH** | 3 | 3 | 0 |
| **MEDIUM** | 1 | 1 | 0 |
| **LOW** | 1 | 1 | 0 |

---

## 2. تفاصيل الملاحظات والإصلاحات

### CRITICAL (2 / 2 مُصلح)

#### `G1-02` — تجاوز المصادقة وتجديد الجلسة لحسابات الموظفين المؤرشفين (`ARCHIVED`)
- **الخطورة:** `CRITICAL`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** عند أرشفة فني (`technicians`) أو مشغّل/مسؤول (`operations`)، كان يمكن لحسابه المرتبط في `authAccounts` (إذا بقيت `isActive: true`) متابعة تسجيل الدخول أو تجديد الجلسة (`/api/gmao/auth/login`, `/api/gmao/auth/refresh`) أو التبديل إليه على العميل.
- **الإصلاح المُطبّق:**
  - `src/core/security/serverRbacPolicy.ts` (`resolveEffectiveServerRole`): فحص حالة الأرشفة في `dbTechnicians` و`dbOperations` وعبر الربط `personnelId` من `dbAuthAccounts`، وخفض الدور الفعلي تلقائياً إلى `VIEWER` مع `identityStatus: 'ARCHIVED'` و`isArchivedActor: true`.
  - `src/server/routes/authRoutes.ts`: رفض `/api/gmao/auth/login` و`/api/gmao/auth/refresh` برمز `403 ACTOR_ARCHIVED` وإلغاء الجلسة (`revokeSession`) فوراً إذا كان الموظف المرتبط مؤرشفاً.
  - `src/core/security/AuthService.ts`: حجب الموظفين المؤرشفين من `login` و`switchSessionToUser` و`getAvailableAccounts(false)`، وفرض `isActive: false` في `syncTechnicianAccountsFromPersonnel`، وإنهاء الجلسة النشطة فوراً عند تعطيل أو حذف الحساب (`toggleAccountActive` / `removePersonnelAuthAccount`).
- **الاختبار:** `G1ReferentialAndAuthHardening.test.tsx` (`G1-02`).

#### `G1-03` — نقص حراسة RBAC في معالجات العميل وتصعيد الصلاحيات عبر `switchSessionToUser`
- **الخطورة:** `CRITICAL`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** إمكانية استدعاء معالجات المناطق والعمليات وإعادة توزيع العبء بدون فحص صلاحية كافٍ على العميل، إضافةً إلى إمكانية إساءة استخدام `AuthService.switchSessionToUser` من جلسة غير `ADMIN`.
- **الإصلاح المُطبّق:**
  - `src/core/security/AuthService.ts`: تقييد `switchSessionToUser` بمدير النظام (`ADMIN`) فقط ورفض الانتقال من أي دور آخر.
  - `src/hooks/useAppEntityActions.ts` (`handleAddZone`) و`src/hooks/useAppComplexHandlers.ts` (`handleUpdateZone`, `handleDeleteZone`, `handleAddOperation`, `handleUpdateOperation`, `handleDeleteOperation`, `handleAddTechnician`, `handleUpdateTechnician`, `handleDeleteTechnician`, `handleReassignTechnicianWorkload`): فرض حراسة RBAC (`zone.*`, `users.manage`, `personnel.roster.manage`) fail-closed عند وجود مستخدم مسجّل.
- **الاختبار:** `G1ReferentialAndAuthHardening.test.tsx` (`G1-03`).

---

### HIGH (3 / 3 مُصلح)

#### `G1-01` — عدم تطابق صلاحية الحذف (`DELETE`) بين الخادم والعميل لـ `zones` و`operations` و`technicians`
- **الخطورة:** `HIGH`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** كان يُسمح لـ `RESPONSABLE_MAINTENANCE` بحذف فعلي (`DELETE`) أو إرسال `deletedIdsByEntity` لكيانات `zones` و`operations` و`technicians` على الخادم خلافاً لسياسة قصر الحذف الفيزيائي على `ADMIN`.
- **الإصلاح المُطبّق:**
  - `src/core/security/serverRbacPolicy.ts`: منع `RESPONSABLE_MAINTENANCE` من `DELETE` على `zones` و`operations` و`technicians` في المسارات المفردة وتنقيتها في `sanitizeBulkStateForRole` مع إبقاء `POST`/`PUT` متاحةً له وإبقاء `DELETE` لـ `ADMIN`.
- **الاختبار:** `G1ReferentialAndAuthHardening.test.tsx` (`G1-01`).

#### `G1-04` — فجوة في فحص التكامل المرجعي عند حذف منطقة (`handleDeleteZone`)
- **الخطورة:** `HIGH`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** كان حذف المنطقة قد يترك مراجع يتيمة في `preventiveExecutions` و`sortieDemands` و`machineElementsLedger` وحقل `correctiveInterventions.zone`.
- **الإصلاح المُطبّق:**
  - `src/hooks/useAppComplexHandlers.ts` (`handleDeleteZone`): توسيع الفحص ليشمل جميع المجموعات العشر (`machines`, `technicians`, `operations`, `warehouseItems`, `correctiveInterventions` (`id_zone` & `zone`), `preventiveTasks`, `preventiveExecutions`, `mouvements`, `sortieDemands`, `machineElementsLedger`) مع تطبيع متعدد الرموز وحظر الحذف مع رسالة تفصيلية.
  - `src/hooks/useAppComplexHandlers.ts` (`handleUpdateZone`): تمرير إعادة تسمية المنطقة عبر جميع المجموعات العشر إضافةً إلى `AuthService.cascadeZoneRename`.
- **الاختبار:** `G1ReferentialAndAuthHardening.test.tsx` (`G1-04`).

#### `G1-05` — ظهور الفنيين المؤرشفين في قوائم إنشاء حركات الصرف
- **الخطورة:** `HIGH`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** بقاء الفنيين المؤرشفين (`is_active: false` / `statut: 'ARCHIVE'`) قابلين للاختيار في نماذج حركات الصرف الداخلي والخارجي.
- **الإصلاح المُطبّق:**
  - `src/presentation/pages/movements/components/ExternalMovementContextSections.tsx` و`src/presentation/pages/movements/components/SortieInterneContextSection.tsx`: استبعاد الفنيين المؤرشفين من قوائم الاختيار.
- **الاختبار:** `G1ReferentialAndAuthHardening.test.tsx` (`G1-05`).

---

### MEDIUM / LOW (2 / 2 مُصلح بالكامل)

#### `G1-M1` — تعطيل فوري لحسابات البوابة (`authAccounts.isActive = false`) وإنهاء الجلسة النشطة عند أرشفة الموظف
- **الخطورة:** `MEDIUM`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** عند أرشفة فني أو مشغّل عبر `handleDeleteTechnician` / `handleDeleteOperation` (أو مسار التحديث المؤرشف `handleUpdateTechnician` / `handleUpdateOperation`)، كان الدخول محجوباً وقت التشغيل (`G1-02`) لكن علم `isActive` داخل `authAccounts` لم يكن يتحول إلى `false` فورياً دون استدعاء مزامنة منفصل.
- **الإصلاح المُطبّق:**
  - `src/core/security/AuthService.ts`: إضافة الدالة المتكافئة عند التكرار (idempotent) `deactivatePersonnelAuthAccounts(personnelIdentifiers)` لتعطيل جميع الحسابات المرتبطة (`isActive: false`) دون حذف السجل (حفاظاً على نسبة أوامر العمل وسجل التدقيق)، مع حماية حساب `admin` الرئيسي، وإنهاء الجلسة النشطة فوراً (`logout()`) إذا كانت تعود للموظف المؤرشف.
  - `src/hooks/useAppComplexHandlers.ts`: استدعاء `deactivateLinkedPortalAccounts(...)` فورياً داخل `handleDeleteTechnician` (فرع الأرشفة)، `handleDeleteOperation` (فرع الأرشفة)، و`handleUpdateTechnician` / `handleUpdateOperation` عند تمرير حالة أرشفة (`isArchivedPersonnel`).
  - `src/presentation/pages/utilisateurs/UtilisateursView.tsx`: تقييد استدعاء `removePersonnelAuthAccount` على نتيجة `'DELETED'` فقط (`else if (result === 'DELETED')`) منعاً لتأثر الحساب عند نتيجة `'DENIED'`.
- **الاختبار:** `G1ReferentialAndAuthHardening.test.tsx` (`G1-M1`).

#### `G1-L1` — توحيد فحص تبعيات حذف المنطقة (10 كيانات) بين المعالج ونافذة التأكيد في `ZonesView`
- **الخطورة:** `LOW`
- **الحالة:** `FIXED & VERIFIED`
- **المشكلة المكتشفة:** نافذة تأكيد حذف المنطقة في `ZonesView.tsx` كانت تفحص 4 مجموعات فقط بينما يفحص `handleDeleteZone` 10 مجموعات كاملة، ما خلق تبايناً بين معاينة الواجهة وحكم المعالج.
- **الإصلاح المُطبّق:**
  - `src/domain/referentiel/zoneDeleteDependencies.ts`: إنشاء الدالة النقية المشتركة `collectZoneDeleteDependencies(zoneOrId, snapshots)` ومصفوفة `ZONE_DEPENDENCY_KEYS` التي تفحص الكيانات العشرة الموحّدة (`machines`, `technicians`, `operations`, `warehouseItems`, `correctiveInterventions`, `preventiveTasks`, `preventiveExecutions`, `mouvements`, `sortieDemands`, `machineElementsLedger`).
  - `src/hooks/useAppComplexHandlers.ts`: استهلاك `collectZoneDeleteDependencies` مباشرة داخل `handleDeleteZone` بدل التكرار الموضعي.
  - `src/presentation/router/useAppRouterProps.ts` و`src/presentation/pages/referentiel/ZonesView.tsx`: تمرير `mouvements` و`sortieDemands` و`machineElementsLedger` إلى `ZonesView` وعرض جميع التبعيات ديناميكياً وتعطيل زر الحذف عبر نفس الدالة المشتركة.
- **الاختبار:** `G1ReferentialAndAuthHardening.test.tsx` (`G1-L1`).

---

## 3. التحقق المُنفّذ لـ G1
- `src/tests/unit/G1ReferentialAndAuthHardening.test.tsx` — ناجح بالكامل (يشمل `G1-01..G1-05` + `G1-M1` + `G1-L1`).
- اختبارات مساندة: `Round3StateAndWiringFixes.test.ts`, `Phase1RbacAndFieldRosterSeparation.test.tsx`, `GroupZoneUsersEquipmentHardening.test.tsx`, `ZoneUsersEquipmentPhaseA.test.ts`, `ZoneUsersEquipmentPhaseC.test.ts`.
