# G9 — بوابة جاهزية التشغيل والتكامل العابر للوحدات (Production Readiness & Cross-Module Gate)

- **التاريخ:** 2027-01-02
- **الإصدار المستهدف:** NEXUS GMAO / EAM v5.1.3
- **النطاق:** فحص المسارات التشغيلية المتكاملة عابرة الوحدات (`End-to-End Integration Paths`)، التحقق من عدم وجود انحدارات بعد `G0–G8`، فحص جودة `Sonar typescript:S2871`، وإعداد قائمة فحص الدخان البشري لشبكة المصنع (`LAN Plant Smoke Checklist`).
- **القيود المحترمة:**
  - لم تُعدَّل معادلات المخزون (`IncrementalStockIndex.ts` / `StockCalculationService.ts`).
  - لم يُعَد فتح تدقيقات `G0–G8`؛ أُصلحت فقط ثغرات التكامل العابرة للوحدات من درجة `CRITICAL / HIGH`.
  - سُجّلت ملاحظات `MEDIUM / LOW` في الجدول فقط دون تعديل كودها.
  - لم تُضَف أي ميزات منتج جديدة.
  - **لم يتم بدء G10** — سلسلة التدقيق البرمجية مكتملة ما لم يظهر فراغ فعلي أثناء فحص دخان المصنع.

---

## 1. جدول نتائج التدقيق العابر للوحدات (Findings Table)

### أ) الثغرات المكتشفة والمُصلَحة (`CRITICAL / HIGH`)

| المعرّف | الخطورة | المسار / الوحدات المتقاطعة | الوصف الجذري | الملفات المُعدَّلة | اختبار الإثبات | الحالة |
| :--- | :---: | :--- | :--- | :--- | :--- | :---: |
| **G9-H1** | **HIGH** | `Personnel Roster` ➔ `AuthService` / `LAN Auth` | الحذف الفيزيائي (`Hard Delete`) لتقني أو عامل تشغيل (بدون سجل تاريخي) عبر `handleDeleteTechnician` و`handleDeleteOperation` لم يكن يستدعي `deactivateLinkedPortalAccounts(...)` خلافاً لمسار الأرشفة، مما كان يُبقي حساب البوابة المرتبط (`authAccount`) بحالة `isActive: true` وقادراً على تسجيل الدخول. | `src/hooks/useAppComplexHandlers.ts` | `src/tests/unit/G9ProductionReadiness.test.ts` (`Path 1`) | **FIXED** |
| **G9-H2** | **HIGH** | `Zones` ➔ `Machines / Techs / PM / Stock` | دالة فحص التبعيات الموحّدة `collectZoneDeleteDependencies` وإعادة التسمية المتتالية `handleUpdateZone` كانتا تغطّيان `id_zone_default` و`id_zone` وتُغفلان حقل التوافق القديم `zone` في `machines` و`technicians` و`preventiveTasks` و`mouvements` و`sortieDemands`، مما يتيح حذف منطقة مرتبطة أو ترك مراجع يتيمة بعد إعادة التسمية. | `src/domain/referentiel/zoneDeleteDependencies.ts`, `src/hooks/useAppComplexHandlers.ts` | `src/tests/unit/G9ProductionReadiness.test.ts` (`Path 2`) | **FIXED** |
| **G9-H3** | **HIGH** | `Settings Audit Relink` ➔ `Active Assets & Roster` | نافذة الربط الفردي للأيتام `AuditRelinkModal` ومعالج `handleExecuteRelink` كانا يعرضان ويسمحان بربط السجلات اليتيمة على آلات مؤرشفة (`ARCHIVEE`) أو تقنيين/مشغلين مؤرشفين (على خلاف `handleBulkRelink` المحمي بـ `filterActiveMachines`). أُغلق المسار عبر تصفية الواجهة وحراسة `fail-closed` في المعالج. | `src/presentation/pages/settings/components/AuditModals.tsx`, `src/presentation/pages/settings/hooks/useSettingsAuditMatching.ts` | `src/tests/unit/G9ProductionReadiness.test.ts` (`Path 5`) | **FIXED** |

### ب) الملاحظات المتوسطة والمنخفضة المُصلَحة (`G9-RESIDUAL`: `MEDIUM / LOW` = 0 متبقّي)

| المعرّف | الخطورة | الملفات المُعدَّلة | الوصف والإصلاح | التحقق / الاختبار | الحالة |
| :--- | :---: | :--- | :--- | :--- | :---: |
| **G9-M1** | **MEDIUM** | `src/server/middleware/authenticateApi.ts` | إضافة الحقل الموحّد `code: 'ACTOR_ARCHIVED'` إلى استجابة الرفض `403` في الفرع غير الموقّع للممثل المؤرشف لتطابق كامل مع فرع الجلسة الموقّعة ومسارات `authRoutes` و`fieldLedgerRoutes`. | `src/tests/unit/G9LanReadiness.test.ts` (`step 6`) | **FIXED** |
| **G9-L1** | **LOW** | `solo-field-ledger/server.ts`, `solo-field-ledger/src/App.tsx`, `BackupView.tsx`, `EditorHoldSubOrdersSection.tsx`, `EntryWizardModal.tsx`, `MachineRegistryView.tsx`, `TechnicianToolboxView.tsx` | إصلاح إعداد `hmr` في `solo-field-ledger/server.ts` وتضييق الاتحادات المميّزة (`'error' in ...`) وتمرير دوال `onChange` المحدّدة النوع في `OneUISelect` ليصبح `tsc --noEmit -p solo-field-ledger/tsconfig.json` صفري الأخطاء (`0 errors`). | `tsc --noEmit -p solo-field-ledger/tsconfig.json` + `npm run build` | **FIXED** |

---

## 2. مصفوفة التحقق الشامل لمسارات G9 (Cross-Module Verification Matrix)

| المسار التشغيلي | ما تم التحقق منه فعلياً | الاختبار المُثبِت | النتيجة |
| :--- | :--- | :--- | :---: |
| **1. أرشفة وحذف الأفراد ➔ Auth & LAN** | تعطيل فوري (`isActive: false`) عند الأرشفة والحذف الفيزيائي + رفض الدخول المحلي + رفض `/api/gmao/auth/login` و`/auth/refresh` و`/field-ledger/return` برمز `403 ACTOR_ARCHIVED`. | `G9ProductionReadiness.test.ts`, `G9LanReadiness.test.ts`, `G1ReferentialAndAuthHardening.test.tsx` | **PASS** |
| **2. نزاهة روابط المناطق (`Zones`)** | فحص موحّد للحذف يشمل الحقول القياسية وحقل `zone` القديم عبر المجموعات الـ10 + تحديث متتالٍ عند تغيير المعرّف. | `G9ProductionReadiness.test.ts` | **PASS** |
| **3. مسار `Maker-Checker` والخصم الوحيد** | إرسال تقني (`SortieDemand` / `PM` / `CM`) ➔ `PENDING_VALIDATION` (0 خصم) ➔ رفض (`REJECTED`، 0 خصم، `stock_effect: 'NONE'`) مقابل اعتماد (`APPROVED`، خصم وحيد مطابق لمعادلة المخزون + ثبات عند الإعادة `idempotent replay`). | `G9ProductionReadiness.test.ts`, `G6ValidationAndFieldLedgerHardening.test.tsx` | **PASS** |
| **4. عودة الميدان عبر الشبكة (`Field Ledger LAN Return`)** | حدود المظاريف (`400 FIELD_LEDGER_ENVELOPE_LIMIT_EXCEEDED`)، رفض المؤرشف (`403 ACTOR_ARCHIVED`)، تكرار `envelopeId` (`200 alreadyIngested: true`)، حصانة أوامر العمل المعتمدة `APPROVED`/`CLOTURE`، وتجاهل الآلات المؤرشفة وقوالب `PM-*`. | `G9LanReadiness.test.ts`, `G9ProductionReadiness.test.ts`, `G6FieldLedgerLanHardening.test.ts` | **PASS** |
| **5. الإعدادات وسلطة التخزين (`Settings & Storage Authority`)** | إغلاق آمن عند `currentUser === null`، تصفير `clearAllForRealFactory()` يثبت `START_MODE='empty'` و`0` سجلات (بلا إعادة حقن تجريبية)، وضوح طبقات التخزين الأربع، ومنع إعادة ربط الأيتام على آلات/أفراد مؤرشفين. | `G9ProductionReadiness.test.ts`, `G7SettingsHardening.test.tsx` | **PASS** |
| **6. الأصداف، `QR`، وفصل `SYSTEM_GENERAL`** | إطلاق `/solo-mobile/` محصور بـ `ADMIN + SOLO_EXPERT`، `resolveActiveMachineForQrScan` يستبعد الآلات المؤرشفة، `resolveMobileQrNavigationAction` يطبّق `RBAC`، وفصل واضح بين `PRODUCTION` و`SYSTEM_GENERAL`. | `G9ProductionReadiness.test.ts`, `G8ShellsHardening.test.tsx` | **PASS** |
| **7. جودة `Sonar typescript:S2871`** | فحص آلي شامل يثبت **0** استدعاءات `.sort()` بدون دالة مقارنة عبر `src/` (خارج الاختبارات) و`server.ts` و`solo-field-ledger/src/`. | `G9ProductionReadiness.test.ts` (`Path 7`) | **PASS** |

---

## 3. قائمة فحص دخان المصنع البشري على شبكة LAN (7-Step Plant LAN Smoke Checklist)

> يُنفّذ هذا الفحص الميداني القصير (10–15 دقيقة) قبل الإطلاق الفعلي على خادم المصنع:

1. **إقلاع الخادم النظيف (`Empty Factory Boot`):** تشغيل خادم `NEXUS GMAO` على جهاز المضيف (`Host PC`، منفذ `3000`)، الدخول بحساب `ADMIN` + مفتاح الترخيص، تنفيذ `Reset / Démarrer à zéro`، ثم إعادة تحميل الصفحة (`F5`) والتحقق من أن جميع العدادات تبقى `0` ولا تُحقن بيانات تجريبية صامتة، وأن بطاقة `StorageAuthorityClarityCard` تعرض `SQLite LAN Host` كسلطة كتابة رئيسية.
2. **إنشاء المرجعيات والترحيل (`Zones → Active Fleet → Roster`):** إنشاء منطقة حقيقية (`Z-01`)، آلة إنتاج نشطة (`MCH-01`)، قطعة غيار برصيد أولي معلوم (`PDR-01 = 10`)، وحساب تقني (`TECH-01`). محاولة حذف `Z-01` والتحقق من منع الحذف مع رسالة تبعيات دقيقة.
3. **اتصال جهازين فعليين على LAN (`Desktop + Mobile`):** فتح `http://<HOST_IP>:3000` من هاتف تقني على نفس شبكة Wi-Fi المصنع، تسجيل الدخول بحساب `TECH-01`، التحقق من فتح `MobileShell` وعدم ظهور زر إطلاق `/solo-mobile/` أو صلاحيات `Settings`.
4. **مسار `Maker-Checker` الميداني الكامل (`Submit → Reject / Approve`):** من هاتف التقني، إرسال طلب خروج قطعة (`Qty = 2`) أو تنفيذ `BT` بقطعة `PDR-01`. التحقق على `Desktop` أن رصيد المخزون ما يزال `10` وأن السجل في `Validation Center` بحالة `PENDING_VALIDATION`. اختبار الرفض أولاً (الرصيد يبقى `10`)، ثم إرسال جديد والاعتماد (الرصيد يصبح `8` بدقة، بلا خصم مزدوج بعد `F5`).
5. **اختبار الأوفلاين وعودة المزامنة (`Offline Field-Ledger Return`):** فصل Wi-Fi مؤقتاً على هاتف ميداني بعد تحميل لقطة العمل، تسجيل ملاحظة/قراءة عدّاد في الوضع غير المتصل، إعادة الاتصال بالشبكة ومزامنة المظروف، ثم التحقق من وصول السجل مرة واحدة فقط (دون تكرار عند الضغط مجدداً على المزامنة).
6. **اختبار القفل الفوري عند أرشفة تقني (`Live Session Revocation`):** أثناء بقاء جلسة `TECH-01` مفتوحة على الهاتف، يقوم `ADMIN` من `Desktop` بأرشفة `TECH-01`. التحقق من أن أول طلب من الهاتف يُرفض فوراً (`403 ACTOR_ARCHIVED`) ويُخرج الجلسة تلقائياً ولا يسمح بتسجيل الدخول مجدداً.
7. **النسخ الاحتياطي والاسترداد (`Backup & Restore Drill`):** تنزيل نسخة احتياطية كاملة (`JSON / Snapshot`) من `Settings → Backups & Audit`، التحقق من سلامة الملف وتاريخ النسخة، وتأكيد وجود سجل التدقيق غير القابل للتعديل (`AUDIT_EVENTS`) لجميع العمليات السابقة.
