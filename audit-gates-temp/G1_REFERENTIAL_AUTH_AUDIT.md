# توثيق تدقيق المرحلة G1 — الطبقة المرجعية، الموظفون، الحسابات والصلاحيات (Referential & Auth)

- **الحالة:** مغلقة (`CRITICAL = 0`, `HIGH = 0`)
- **النطاق:** `zones`، `technicians`، `operations`، `authAccounts`، `serverRbacPolicy`، `authRoutes`، `AuthService`، وروابط الربط مع الآلات والمستودع والحركات والصيانة.
- **ملف اختبارات الانحدار الرئيسي:** `src/tests/unit/G1ReferentialAndAuthHardening.test.tsx`

---

## 1. ملخص الإصابات حسب الخطورة

| درجة الخطورة | العدد المكتشف | المُصلح | المتبقّي |
| :--- | :---: | :---: | :---: |
| **CRITICAL** | 2 | 2 | 0 |
| **HIGH** | 3 | 3 | 0 |
| **MEDIUM** | 1 | — (محمي وقت التشغيل؛ تحسين تنظيمي مؤجّل) | 1 |
| **LOW** | 1 | — (محمي في المعالج؛ معاينة UI فقط) | 1 |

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

### MEDIUM / LOW (ملاحظات توثيقية مؤجّلة خارج نطاق الحرج/العالي في G1)

| ID | الخطورة | الحالة | الوصف والموقع |
| :--- | :---: | :--- | :--- |
| `G1-M1` | `MEDIUM` | موثّقة (محمية وقت التشغيل) | عند أرشفة فني أو مشغّل عبر `handleDeleteTechnician` / `handleDeleteOperation` في `src/hooks/useAppComplexHandlers.ts`، يتم الحظر فعلياً وقت الدخول وتجديد الجلسة عبر فحص الـ roster (`G1-02`)، لكن علم `isActive` داخل `authAccounts` لا يُعطّل فورياً لحظة الأرشفة ما لم تُستدعَ `syncTechnicianAccountsFromPersonnel` (لا يوجد ثغرة تجاوز بسبب حماية `G1-02`، لكنها تبقى نقطة تحسين نظافة بيانات). |
| `G1-L1` | `LOW` | موثّقة (محمية في المعالج) | معاينة الحذف في واجهة `ZonesView.tsx` لا تعرض تفصيل كل الكيانات العشر (`sortieDemands`, `machineElementsLedger`) مثلما يفحص `handleDeleteZone` في `src/hooks/useAppComplexHandlers.ts:368-425` (الحذف الفعلي محمي بالكامل في المعالج). |

---

## 3. التحقق المُنفّذ لـ G1
- `src/tests/unit/G1ReferentialAndAuthHardening.test.tsx` — ناجح بالكامل.
- اختبارات مساندة: `ZoneUsersEquipmentPhaseA.test.ts`, `ZoneUsersEquipmentPhaseC.test.ts`, `GroupZoneUsersEquipmentHardening.test.tsx`, `Phase1RbacAndFieldRosterSeparation.test.ts`.
