# تدقيق المرحلة G7 — وحدة الإعدادات ولوحة التحكم (`Settings Control Plane`)

> **النطاق:** فحص عميق لمحاور الإعدادات الثمانية:
> 1. نظرة عامة وصدق بطاقة سلطة التخزين (`SettingsOverviewTab` / `StorageAuthorityClarityCard`).
> 2. الحقن، تبديل وضع الديمو، والتصفير الكامل (`SettingsInjectionTab` / `StreamingBulkImportCard` / `useSettingsInjectionHandlers`).
> 3. الشبكة المحلية (LAN)، الرموز الأمنية، ومجدول النسخ الاحتياطي (`SettingsDirectoryTab` / `SyncButtons`).
> 4. حسابات الإدارة وروابط وصول التقنيين وفصل السجل البشري عن حسابات الدخول (`SettingsAdminTab`).
> 5. النسخ الاحتياطي والتدقيق وإزالة التكرار وفحص `TimeTravelInspectorModal` (`SettingsBackupAuditTab` / `settingsAuditHelpers`).
> 6. محرر JSON للقراءة فقط (`SettingsJsonEditorTab`).
> 7. وضع التشغيل `CENTRAL_COORDINATOR` (`WorkspaceModeSelectorCard`).
> 8. سياسة الإغلاق الآمن (`RBAC Fail-Closed`) عند كون `currentUser === null`.
>
> **سياسة المعالجة في هذه الجولة:** إصلاح جميع الثغرات **CRITICAL** و **HIGH** فقط؛ وتوثيق **MEDIUM** و **LOW** في جدول مستقل دون تعديلها.

---

## 1) النتائج الحرجة والعالية المُغلقة (CRITICAL & HIGH — 8/8 FIXED)

| المعرّف | الخطورة | الملف / الموضع | وصف الخلل الجذري | الإصلاح المُنفّذ | الاختبار المثبت |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **`G7-C1`** | **CRITICAL** | `src/presentation/pages/settings/components/SettingsInjectionTab.tsx`, `StreamingBulkImportCard.tsx` | كان `handleRunPipeline` يُصعّد `actorRole` الفارغ تلقائياً إلى `'ADMIN'` و`actorId` إلى `'ADMIN'` دون فحص `settings.manage`، كما كان `StreamingBulkImportCard` يفتح بوابة الاستيراد التدفقي عندما يكون `!actorRole` (Fail-Open). | فرض `canManageSettings` (`Boolean(currentUser) && AuthorizationService.hasPermission(currentUser, 'settings.manage')`) وحجب `handleRunPipeline` و`handleApplyDemoSwitch` مع إزالة كل fallback نحو `'ADMIN'`؛ وتصحيح `canStreamImport` إلى `Boolean(actorRole) && STREAM_ALLOWED_ROLES.has(actorRole)` وعرض `ANONYME` عند غياب الدور. | `G7SettingsHardening.test.tsx` (`G7-C1`) |
| **`G7-C2`** | **CRITICAL** | `src/presentation/components/common/SyncButtons.tsx` | كانت صلاحيتا `canPushToServer` و`canRestoreFromServer` تستخدم `!currentUser \|\| ...` (Fail-Open) مما يسمح للمستخدم `null` بدفع/سحب الحالة الكاملة للخادم، كما خلا `handleSmartMerge` من أي حراسة RBAC. | التحويل الصارم إلى `Boolean(currentUser) && ...`، وحراسة `handleSmartMerge` بشرط `canPushToServer && canRestoreFromServer`، وتعطيل أزرار Push/Pull في كلا النمطين (`card` و`dropdown`) عند غياب الصلاحية. | `G7SettingsHardening.test.tsx` (`G7-C2`) |
| **`G7-C3`** | **CRITICAL** | `src/presentation/pages/settings/components/SettingsAdminTab.tsx` | غياب حراسة RBAC على مستوى المكوّن وعلى معالجات الخزنة والترخيص (`handleConfirmVaultModal`, `activateLicenseAndAdmin`, `rotateLicenseKey`)، مع عرض اسم `'Administrateur'` عند كون `currentUser === null`. | التحقق الصارم `isAdmin` (`settings.manage && users.manage` على `effectiveUser` غير الفارغ)، وإرجاع بطاقة رفض وصول صريحة (`settings-admin-access-denied`) عند `!isAdmin`، وحراسة جميع معالجات التفعيل/التدوير/الخزنة داخلياً. | `G7SettingsHardening.test.tsx` (`G7-C3`) |
| **`G7-C4`** | **CRITICAL** | `src/presentation/components/trust/TimeTravelInspectorModal.tsx`, `SettingsBackupAuditTab.tsx`, `useSettingsDataLifecycle.ts` | لم يكن `TimeTravelInspectorModal` وزر فتحه مقيّدين بـ `ADMIN` فقط (كان أي دور أو مستخدم `null` قادراً على فحص الحالة التاريخية وختم/تصدير/استيراد `.nxwl`)؛ كما كانت أزرار مسح/إعادة تشغيل طابور المزامنة و`handleDownloadJSON` / `handleClearErrorReports` / `handleClearAnalytics` / `handleExportBackup` تفتقر لحراسة RBAC. | قصر زر فتح `TimeTravelInspectorModal` وعرضه وأفعاله التشفيرية (`.nxwl` / tamper proof) حصراً على `ADMIN` (`normalizeRole === ROLES.ADMIN && settings.manage && users.manage`)؛ وحراسة `syncQueueService.processQueue/clearQueue` ومعالجات `useSettingsDataLifecycle` بسياسة Fail-Closed. | `G7SettingsHardening.test.tsx` (`G7-C4`), `TimeTravelInspectorModalUi.test.tsx` |
| **`G7-H1`** | **HIGH** | `SettingsView.tsx`, `SettingsTabPanels.tsx`, `SettingsOverviewTab.tsx`, `SettingsModalsGroup.tsx` | تمرير `onOpenBackupManager` وإظهار زر `Exporter Snapshot JSON` دون اشتراط `canBackupSettings \|\| canManageSettings`، وفتح `BackupManagerModal` في `SettingsModalsGroup` دون حراسة صلاحية. | تمرير `canBackupSettings` و`canManageSettings` بشكل صريح من `SettingsView` إلى `SettingsTabPanels` و`SettingsModalsGroup`، وقصر إظهار وتنفيذ تصدير Snapshot JSON وفتح `BackupManagerModal` على من يملك `settings.backup` أو `settings.manage`. | `G7SettingsHardening.test.tsx` (`G7-H1`) |
| **`G7-H2`** | **HIGH** | `src/presentation/pages/settings/hooks/useSettingsInjectionHandlers.ts` | عدم انتظار (`await`) استدعاءات `onLoadDemoData` و`onLoadDemoSection` و`onClearDemoSection` وغياب قفل التنفيذ الأحادي (`single-flight`) ومعالجة الأخطاء، ما قد يسبب عدم اتساق بين حالة `isDemoMode` / `DEMO_MODE` / `START_MODE` ونجاح العملية الفعلية أو عند النقر المزدوج. | توسيع التوقيعات لدعم `Promise<unknown> \| void`، وإضافة قفل `inFlightRef` أحادي التنفيذ، وانتظار جميع الاستدعاءات داخل `try/catch/finally` بحيث لا تتغيّر أعلام `isDemoMode` / `DEMO_MODE` / `START_MODE` إلا بعد نجاح التنفيذ الفعلي. | `G7SettingsHardening.test.tsx` (`G7-H2`), `settingsDemoToggleDesync.test.tsx` |
| **`G7-H3`** | **HIGH** | `src/presentation/pages/settings/components/SettingsDirectoryTab.tsx` | غياب حراسة RBAC على `handleSwitchNodeMode` و`handleSaveLanClientUrl` و`handleSaveCustomIp` و`handleApplyMdnsConfig` و`handleApplyHostConfig` و`handleTriggerManualSqliteBackup` مما يسمح لغير المصرح لهم بتبديل وضع `HOST`/`LAN_CLIENT` أو توجيه عنوان الخادم البعيد. | فرض حراسة Fail-Closed (`effectiveCanManage` للتعديل الشبكي وإعدادات المضيف و`effectiveCanBackup` للنسخ الاحتياطي اليدوي لـ SQLite) وتعطيل الأزرار والحقول المقابلة عند غياب الصلاحية. | `G7SettingsHardening.test.tsx` (`G7-H3`) |
| **`G7-H4`** | **HIGH** | `src/presentation/pages/settings/utils/settingsAuditHelpers.ts`, `SettingsBackupAuditTab.tsx` | لم تكن دالتا `countDeduplicatedAuditEvents` و`mergeAndDeduplicateAuditEvents` تزيلان التكرارات الداخلية داخل `storeAuditEvents` نفسه (بل فقط بين `storeAuditEvents` و`legacyAuditLogs`)؛ كما بقيت الأزرار الإتلافية في `SettingsBackupAuditTab` مفعّلة بصرياً عند `!effectiveCanManage` / `!effectiveCanBackup`. | إضافة تتبع `seenStoreIds` لإزالة تكرار المعرّفات داخل `storeAuditEvents` وكذلك عبر `legacyAuditLogs` بدقة 100%، وتعطيل جميع الأزرار الإتلافية/الاستعادة/الطابور عند نقص الصلاحية. | `G7SettingsHardening.test.tsx` (`G7-H4`) |

---

## 2) الملاحظات المتوسطة والمنخفضة (MEDIUM / LOW — موثّقة فقط، لم تُعدّل)

| المعرّف | الخطورة | الملف / الموضع | الوصف | التوصية المستقبلية |
| :--- | :---: | :--- | :--- | :--- |
| **`G7-M1`** | **MEDIUM** | `src/presentation/pages/settings/SettingsView.tsx:161` | يبقى تبويب `appearance` متاحاً حتى عندما يكون `currentUser === null` (تفضيلات عرض محلية فقط بلا أي بيانات أعمال أو تعديل SSOT). | إظهار شريط توضيحي بأن الجلسة غير مصادق عليها أو قصر التبويب على المستخدم المصادق عليه. |
| **`G7-M2`** | **MEDIUM** | `src/presentation/pages/settings/components/SettingsOverviewTab.tsx:153-190` | يتيح تغيير عتبة التنبيه البصرية `STORAGE_CEILING_MB` وطلب `navigator.storage.persist()` لأي مشاهد لتبويب Overview. | حصر تعديل عتبة التنبيه على `canManageSettings` (تأثيرها محصور محلياً في المتصفح حالياً). |
| **`G7-M3`** | **MEDIUM** | `src/presentation/components/backup/BackupManagerModal.tsx:249-252` | العنوان الفرعي للنافذة لا يميّز صراحةً في السطر الأول بين snapshots المتصفح (`localStorage`/IndexedDB) ونسخ خادم SQLite `VACUUM INTO` (بخلاف `SettingsDirectoryTab` و`SettingsBackupAuditTab` الموضّحَين بوضوح). | إضافة شارة توضيحية ثابتة `Navigateur (localStorage / IndexedDB)` في رأس `BackupManagerModal`. |
| **`G7-M4`** | **MEDIUM** | `src/presentation/pages/settings/SettingsView.tsx:337` | زر تصدير Excel في الترويسة يتحقق من `canViewSettings \|\| canBackupSettings \|\| canManageSettings` دون فحص `stock.export` أو `report.export` (آمن حالياً لأن `settings.view` محصور بـ `ADMIN`). | ربط الزر أيضاً بـ `report.export` في حال توسيع `settings.view` مستقبلاً لأدوار أخرى. |
| **`G7-L1`** | **LOW** | `SettingsDirectoryTab.tsx`, `SettingsOverviewTab.tsx`, `SettingsAdminTab.tsx` | استخدام `: any` لتعريف `props` في هذه المكوّنات بدلاً من واجهات TypeScript صارمة. | استبدال `: any` بواجهات `interface *Props` صريحة. |
| **`G7-L2`** | **LOW** | `src/presentation/pages/settings/hooks/useSettingsDataLifecycle.ts:529` | قائمة الاعتماديات في `useEffect` تعتمد على `[activeTab]` فقط دون إدراج الدوال المستدعاة. | توثيق أو استقرار الاعتماديات عبر `useCallback` لتفادي تحذيرات `exhaustive-deps`. |

---

## 3) المحاور المُتحقّق من سلامتها (Verified Clean)

- **بطاقة سلطة التخزين (`StorageAuthorityClarityCard` / `storageAuthorityStatus.ts`):** تعكس بصدق الطبقات الأربع (خادم SQLite، مجلد PC `GMAO_Data/`، تخزين المتصفح IndexedDB/localStorage، وملف Excel Type B الصادر فقط) مع تحذير صريح لحالة `memory-degraded` وملاحظة الكيانات المحلية للجهاز (`cycle_count_sessions`, `sla_policy_config`).
- **محرر JSON (`SettingsJsonEditorTab.tsx`):** مقفل كلياً للقراءة فقط (`RAW_JSON_OVERWRITE_POLICY`, `<textarea readOnly={true} />`) ومحصور بـ `canManageSettings` ولا يسمح بأي كتابة غير مصرح بها.
- **وضع `CENTRAL_COORDINATOR` (`WorkspaceModeSelectorCard.tsx`):** موجود ومُفعل ومقيد بـ `ADMIN` مع تسجيل أحداث تدقيق في `AUDIT_EVENTS`.
- **فصل سجل التقنيين عن حسابات الدخول (`SettingsAdminTab.tsx`):** يعرض بوضوح عدد حسابات النظام وحسابات التقنيين النشطة/المعطّلة بشكل منفصل عن عدد بطاقات الموظفين (`N fiche(s) technicien`) مع رابط مباشر إلى `Équipe & Utilisateurs`.
- **تشخيص الأسرار ومجدول النسخ الاحتياطي في `SettingsDirectoryTab.tsx`:** لا يعرض ولا يتيح تعديل قيم `GMAO_API_TOKEN` أو `GMAO_SESSION_SECRET` (قراءة حالة فقط)، ويميّز بوضوح بين Auto-Backup على قرص خادم SQLite (`data/backups/*.db` عبر `VACUUM INTO`) ونسخ المتصفح.
