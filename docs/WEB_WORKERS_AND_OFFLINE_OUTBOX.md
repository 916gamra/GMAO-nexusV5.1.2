# ⚡ محرك المعالجة غير الحاجبة (Web Workers) وصندوق الصادر الحتمي دون اتصال (`WEB_WORKERS_AND_OFFLINE_OUTBOX.md`)

> **الإصدار المستهدف:** `GMAO/EAM Nexus v5.1.3` — المرحلة 1 من خارطة الأداء والموثوقية (`Step 1: Off-Main-Thread Workers & Hardened Idempotent Outbox`)  
> **النطاق:** إزالة تجمّد واجهة React 19 أثناء قراءة/بناء ملفات Excel وPKZIP وJSON الضخمة + تحصين طابور المزامنة دون اتصال `SyncQueueService` بمفاتيح الإديمبوتنس (`opId`) والـ `Exponential Backoff + Jitter`.

---

## 1. محرك Web Worker غير الحاجب (`Off-Main-Thread Data Processing`)

### 1.1 المشكلة التي تم حلّها
في تطبيقات الويب الصناعية، تنفيذ عمليات فك ضغط OpenXML (`.xlsx`)، فحص حزم `PKZIP` (`DEFLATE` + `CRC-32`)، أو تحليل ملفات `JSON` كبيرة على خيط واجهة المستخدم الرئيسي (`Main Thread`) يؤدي إلى تجمّد الإطارات (`Frame Drops`) وتأخر استجابة الأزرار.

### 1.2 المعمارية والملفات المعتمدة
| الملف | الدور الهندسي |
| :--- | :--- |
| `src/workers/dataProcessing.worker.ts` | عامل خلفي مستقل (`ES Module Web Worker`) ينفّذ 4 عمليات نقية: `PARSE_TYPE_A_EXCEL`، `BUILD_TYPE_A_EXCEL`، `PARSE_ZIP_ARCHIVE`، و`PARSE_JSON_TEXT` (مع سقف أمان `25 MB` للنص الخام). |
| `src/services/workers/dataWorkerClient.ts` | عميل RPC مطبّع (`createDataWorkerClient`) مع ربط الطلبات عبر `reqId`، حارس مهلة (`30s` Timeout Watchdog)، استنساخ `ArrayBuffer` قبل النقل عبر `Transferable` لمنع فصل (`Detach`) مخزن المستدعي، وتراجع شفاف إلى الخيط الرئيسي (`main-thread-fallback`) في بيئات Vitest / Node / SSR. |
| `vite.config.ts` | تفعيل `worker: { format: 'es' }` لبناء حزمة العامل الخلفي بالتوازي مع `manualChunks`، مع سماح سياسة CSP مسبقاً بـ `worker-src 'self' blob:;`. |

### 1.3 نقاط التكامل الميدانية (UI & Hooks)
1. **`src/presentation/pages/settings/components/SettingsInjectionTab.tsx`:**
   - تحميل ملفات Excel Type A عبر `parseTypeAExcelInWorker`.
   - تحليل حزم JSON في `handleRunPipeline` عبر `parseJsonTextInWorker`.
   - بناء وتنزيل قوالب وتصديرات Type A `.xlsx` عبر `buildTypeAExcelInWorker` + `triggerBinaryBlobDownload` (مع تراجع آمن لـ `downloadTypeAExcelWorkbook`).
2. **`src/presentation/pages/stock/components/PdrCatalogExcelModal.tsx`:**
   - تحليل وبناء كتالوج `REF_PDR` `.xlsx` خارج الخيط الرئيسي عبر `parseTypeAExcelInWorker` و`buildTypeAExcelInWorker`.
3. **`src/presentation/pages/settings/components/DataFolderPhaseL1Card.tsx`:**
   - فك وفحص أرشيفات `GMAO_Data.zip` (`DEFLATE` + `CRC-32`) خارج الخيط الرئيسي عبر `parseZipArchiveInWorker`.
4. **`src/hooks/useAppExcelOperations.ts`:**
   - توفير `executeGuardedGlobalFileImportAsync` واستخدامه في `handleImportFile` لقراءة `.json` و`.xlsx` عبر العامل الخلفي مع إبقاء الدالة المتزامنة `executeGuardedGlobalFileImport` سليمة 100% للتوافق مع الاختبارات.

### 1.4 ضمانات السلامة والحدود
- **حفظ مخزن المستدعي (Non-Detaching Transfer):** ينسخ `dataWorkerClient` المصفوفة الثنائية (`toCopiedArrayBuffer`) قبل إدراجها في مصفوفة `Transferable`، حتى تبقى المصفوفة الأصلية لدى المستدعي صالحة لأي مسار تراجع (مثل `parsePdrCatalogWorkbookBuffer` في `PdrCatalogExcelModal`).
- **حارس المهلة (`Watchdog`):** إذا استغرقت عملية أو علِق الـ Worker أكثر من `timeoutMs` (افتراضياً `30,000 ms`)، يتم إنهاؤه فوراً (`worker.terminate()`) ورفض الوعد برسالة صريحة، ثم يُنشأ Worker نظيف تلقائياً عند الطلب التالي.
- **سقف الحجم:** ملفات Type A `.xlsx` مقيدة بسقف `20 MB` (`MAX_TYPE_A_EXCEL_BYTES`) ونصوص JSON بسقف `25 MB` (`DEFAULT_MAX_JSON_WORKER_BYTES`).

---

## 2. صندوق الصادر الحتمي دون اتصال (`Hardened Idempotent Outbox — SyncQueueService`)

### 2.1 الترقيات المنفذة في `src/services/syncQueueService.ts`
1. **معرّفات رقمية رتيبة خالية من التصادم (`Monotonic IDs`):**
   - استبدال `Date.now() + Math.random()` بمولّد رتيب (`Date.now() * 1000` مع زيادة `+1` عند تتابع العمليات داخل نفس الميلي-ثانية) لمنع التصادم وترتيب FIFO الحتمي ضمن نفس الأولوية.
2. **مفتاح الإديمبوتنس (`opId`) ومنع إعادة التنفيذ المكرر (`Duplicate Replay Guard`):**
   - كل عملية تحمل معرّف `opId` (`crypto.randomUUID()` أو `randomBytesHex(12)` من `nativeCrypto.ts`).
   - إذا أُضيفت عملية بنفس `opId` وهي قيد الانتظار (`pending`) تُعاد العملية القائمة دون تكرار.
   - يحتفظ الطابور بحلقة ذاكرة محدودة (`MAX_ACKED_OP_IDS_HISTORY = 256`) للمعرّفات المؤكدة (`completedOpIds`)، فيتجاهل بأمان أي إعادة إرسال مكررة بعد نجاح المزامنة.
3. **حمل رقم المراجعة الأساسي (`baseRev`):**
   - يدعم `SerializableSyncOperation` و`SyncQueueItem` الحقل الاختياري `baseRev`، ويقوم `serverSyncService.ts` بتعبئته تلقائياً من `lastServerVersion` عند إدراج `PUSH_SERVER_STATE` في الطابور أثناء الانقطاع.
4. **التراجع الأسي مع الجيجر (`Exponential Backoff + Jitter`):**
   - دالة نقية ومصدّرة `computeBackoffDelayMs(retries, options)` تحسب زمن الانتظار (`1.5s ➔ 3s ➔ 6s ...` حتى سقف `60s` مع جيجر `±20%`).
   - يسجّل كل عنصر `lastAttemptAt` و`nextRetryAt`. أثناء المعالجة التلقائية، يتم تجاوز العناصر المؤجلة حتى يحين موعدها وتُجدول مؤقتة واحدة (`retryTimer` بـ `unref()`).
   - عند استعادة الشبكة (`online`) أو ضغط المستخدم يدوياً على **« Rejouer la file »** (`processQueue({ ignoreBackoff: true })`) أو `retryFailed()`، يُعاد التشغيل فوراً دون انتظار.
5. **الاستئناف عند العودة للواجهة (`visibilitychange`) وقابلية المراقبة (`Observability`):**
   - الاستماع لحدث `document.visibilitychange` لاستئناف معالجة العمليات المستحقة فور عودة التطبيق للواجهة.
   - توسيع `SyncQueueState` بحقول `deferredBackoffCount`، `lastSuccessAt`، `lastError`، و`lastErrorAt` وعرضها في تبويب الإعدادات (`SettingsBackupAuditTab.tsx`).

---

## 3. الاختبارات والتحقق (`Verification`)
- **ملف الاختبارات المخصص:** `src/tests/unit/Step1WorkersAndOutbox.test.ts` (يغطي مسار Worker RPC بـ `WorkerLike`، نقل `Transferable`، المهلة واسترداد العامل، مسار التراجع الرئيسي لـ Excel/ZIP/JSON، تفرد المعرّفات المتتابعة، إديمبوتنس `opId`، `Exponential Backoff + Jitter`، `ignoreBackoff`، و`baseRev`).
- **فحص الصرامة (`TypeScript Strict`):** أُدرجت الملفات الثلاثة (`dataProcessing.worker.ts`، `dataWorkerClient.ts`، `syncQueueService.ts`) ضمن `tsconfig.strict.json`.
