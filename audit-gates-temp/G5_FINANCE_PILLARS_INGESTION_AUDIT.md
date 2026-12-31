# توثيق التدقيق الأمني والهندسي — المرحلة G5 (المالية، التقارير التنفيذية، الأعمدة الصناعية، وبوابات الاستيراد/التصدير)

- **الحالة النهائية:** مغلقة 100% (`CRITICAL=0`, `HIGH=0`, `MEDIUM=0`, `LOW=0` — جميع النتائج الـ 12 مُصلحة ومُثبتة باختبارات حتمية + اختبارات خصائص `fast-check` PBT)
- **النطاق المغطّى:**
  1. المالية والميزانيات وأسعار الصرف (`FinanceRepo`, `FinancialCalculationService`, `FinancialExportService`)
  2. التقارير الشهرية وتقارير الورديات/الأسبوع (`MonthlyReportCalculationService`, `ShiftWeeklyReportEngine`)
  3. الأعمدة الصناعية والحوكمة والتميز التشغيلي (`complianceGovernanceSlice`, `operationalExcellenceSlice`, `ShopFloorTpmAndMetrologyAdapter`, `ExecutiveOeeAndBusFactorAdapter`)
  4. بوابات الاستيراد/التصدير والتدفق (`UnifiedImportPipeline`, 8 bundles + `pipelineShared`, `typeAExcelBridge`, `importStreamRoutes`, `sqliteStateStore`, `spreadsheetSanitize`, `performanceService`)
  5. تطابق سياسة الصلاحيات بين الخادم والعميل (`serverRbacPolicy.ts`)
- **قيود محفوظة:** لم يُمس `IncrementalStockIndex.ts` أو `StockCalculationService.ts`، ولم تُعَد فتح المراحل المغلقة (`G0`–`G4`).

---

## 1. جدول النتائج والإصلاحات الكامل (`G5-01` .. `G5-12`)

| المعرّف | الخطورة | الملفات / الرموز المتأثرة | العيب المكتشف (السبب الجذري) | الإصلاح الهندسي المُطبّق | الحالة |
| :--- | :---: | :--- | :--- | :--- | :---: |
| **`G5-01`** | **CRITICAL** | `src/store/slices/complianceGovernanceSlice.ts` | غياب التحقق من RBAC (fail-closed) على جميع دوال تعديل الحوكمة والامتثال الـ 12، غياب منع ربط آلات مؤرشفة (`ARCHIVEE`)، غياب تحققات التماسك الزمني/المالي ووجود `reserveId`، وغياب تسجيل `trackRemovedEntityIds` عند الحذف (مما يسمح بعودة السجلات المحذوفة عند المزامنة مع LAN). | فرض صلاحية مشرف صيانة (`ADMIN`/`RESPONSABLE_MAINTENANCE`) عبر `resolveAuthoritativeActorRole` على كافة الدوال الـ 12، حظر الآلات المؤرشفة عبر `isMachineArchivedState`، فرض قيود التواريخ والتكاليف غير السالبة المنتهية والتحقق من وجود `reserveId`، وربط `trackRemovedEntityIds` (`regulatoryControls`, `supplierContracts`, `technicianHabilitations`). | مُصلح ومُختبر |
| **`G5-02`** | **CRITICAL** | `src/store/slices/operationalExcellenceSlice.ts` | غياب RBAC على ملاحظات الورشة وتسليم الورديات ومخطط المصنع (`plantLayout2D`)، خطأ ترتيب حالة التدقيق في `handleResetPlantLayout2D` حيث كان يُسجّل `before.customCount = 0` بعد التصفير، وغياب `trackRemovedEntityIds` عند حذف الملاحظات/الورديات/الوثائق. | حظر `VIEWER` على الملاحظات وتسليم الورديات، قصر حذف الملاحظات وتعديل/تصفير `plantLayout2D` على المشرفين، التقاط `prevCustomCount` قبل `set({ plantLayout2D: next })`، وربط `trackRemovedEntityIds` (`atelierNotes`, `shiftHandovers`, `machineDocuments`). | مُصلح ومُختبر |
| **`G5-03`** | **CRITICAL** | `src/server/routes/importStreamRoutes.ts` | فجوة تطابق RBAC على استيراد التدفق (`/api/gmao/import/stream/start` و `/:batchId/commit`) مما يسمح بدور `RESPONSABLE_MAINTENANCE` بمحاولة بدء أو اعتماد دفعات لكيانات محصورة بالمدير، مع ثغرة TOCTOU عند تخفيض الصلاحية بين `start` و `commit`. | فرض `canRoleMutateEntity(actor.role, entity, mode === 'REPLACE' ? 'DELETE' : 'POST')` عند كل من `start` و `commit` (`403 IMPORT_ENTITY_RBAC_DENIED`) بالإضافة إلى فرض `IMPORT_REPLACE_REQUIRES_ADMIN` عند `start` و `commit`. | مُصلح ومُختبر |
| **`G5-04`** | **CRITICAL** | `src/services/import/pipelineShared.ts` + جميع ملفات الحزم الـ 8 (`refParcBundle`, `refPersonnelBundle`, `assetsMachinesBundle`, `refPdrBundle`, `pmCatalogBundle`, `entrepotBomBundle`, `cmCatalogBundle`, `demoBundle`) | إمكانية انتحال `options.actorRole: 'ADMIN'` من جلسة `VIEWER`/`TECHNICIEN`/`OPERATEUR`/`RESPONSABLE_MAGASIN` لتجاوز صلاحيات `UnifiedImportPipeline` في وضع `MERGE` أو `REPLACE_CATALOG`. | تصدير وتطبيق `resolveImportActorRole` (المستند إلى الجلسة الموقّعة عبر `resolveAuthoritativeActorRole`) و `evaluateImportBundleRbac` في كافة الحزم الـ 8 مع تقييد `RESPONSABLE_MAGASIN` بـ `REF_PDR`/`ENTREPOT_BOM` في وضع `MERGE` فقط. | مُصلح ومُختبر |
| **`G5-05`** | **HIGH** | `src/application/repositories/FinanceRepo.ts` | غياب RBAC في `FinanceRepo` (`saveFinancialBudget`, `saveExchangeRate`, `deleteExchangeRate`)، غياب تعقيم قيم `NaN`/`Infinity`/السالبة في الميزانية والتوزيعات الشهرية، وإمكانية تزوير دور الفاعل في سجل التدقيق. | فرض `assertFinanceManageRbac` (يرمي `PermissionError`)، تعقيم جميع الأرقام والنسب المئوية والتوزيعات الشهرية (`safeFiniteNonNeg`, `safeFiniteClamped`)، وتثبيت دور الفاعل في سجل التدقيق من الجلسة الموقّعة. | مُصلح ومُختبر |
| **`G5-06`** | **HIGH** | `src/application/services/workshop/ShopFloorTpmAndMetrologyAdapter.ts` و `src/application/services/executive/ExecutiveOeeAndBusFactorAdapter.ts` | غياب RBAC في طبقة المحوّلات الصناعية (TPM Fuguai، أدوات المترولوجيا، سجلات OEE، ومصفوفة ILUO)، وقبول `calibrationExpiryEpochMs` غير صالح (`NaN`/`<=0`) أو مدخلات OEE سالبة/`NaN`. | فرض صلاحيات مصنّفة (`SUPERVISOR`, `FIELD_METROLOGY`, `NON_VIEWER`, `OEE_LOG_WRITER`)، التحقق من `calibrationExpiryEpochMs > 0 && Number.isFinite`, وتعقيم كافة مدخلات `OeeShiftInput` عبر `finiteNonNeg`. | مُصلح ومُختبر |
| **`G5-07`** | **HIGH** | `src/core/security/serverRbacPolicy.ts` | عدم تطابق صلاحيات `DELETE` والكتابة بين الكيانات المفردة وحزمة `/api/gmao/state` على كيانات G5 (`atelierNotes`, `shiftHandovers`, `oeeShiftLogs`, `tpmFuguaiTags`, `metrologyMeasurements`). | إضافة `G5_DELETE_SUPERVISOR_ENTITIES` لقصر `DELETE` على المشرفين، ومنع `OPERATEUR` من `metrologyMeasurements` و `RESPONSABLE_MAGASIN` من `oeeShiftLogs` و `metrologyMeasurements` بتطابق تام مع `sanitizeBulkStateForRole`. | مُصلح ومُختبر |
| **`G5-08`** | **HIGH** | `src/application/services/FinancialCalculationService.ts`, `MonthlyReportCalculationService.ts`, `ShiftWeeklyReportEngine.ts` | إمكانية تسميم مؤشرات التكاليف والتوقف بـ `NaN`/`Infinity`/قيم سالبة، واحتساب سجلات ملغاة/متخطّاة (`ANNULE`, `ANNULÉ`, `CANCELLED`, `REJECTED`, `SKIPPED`) ضمن التكاليف والمؤشرات الرسمية. | إضافة دوال تعقيم غير سالبة منتهية (`safeFinNonNeg`, `safeReportNonNeg`, `safeShiftNonNeg`) وتصدير وتطبيق `isExcludedCancelledOrSkippedRecord` لاستبعاد كافة السجلات الملغاة/المرفوضة/المتخطّاة. | مُصلح ومُختبر |
| **`G5-09`** | **HIGH** | `src/utils/spreadsheetSanitize.ts`, `src/services/performanceService.ts` | تجاوز حماية حقن صيغ Excel/CSV عبر بادئات `\n`/`\r`/`\t` أو المسافة غير القابلة للكسر `\u00A0` قبل `= + - @`، وغياب تعقيم خلايا ورؤوس `performanceService.convertToCSV`. | تقوية `FORMULA_TRIGGER_REGEX` إلى `/^(?:[\t\r\n]|[\s\u00A0]*[=+\-@])/` مع الحفاظ على `-` و `—` المنفردة، وتمرير كافة رؤوس وخلايا `convertToCSV` عبر `sanitizeCsvCell`. | مُصلح ومُختبر |
| **`G5-10`** | **MEDIUM** | `src/services/import/typeAExcelBridge.ts` | خطر تلوّث النموذج الأولي (Prototype Pollution) عند استيراد ملفات Excel Type A تحوي أعمدة أو JSON داخلي بمفاتيح `__proto__`/`constructor`/`prototype`، وغياب سقف لعدد صفوف الورقة (`DoS`). | إضافة `stripUnsafeProtoKeys` التكرارية على صفوف الأوراق ومحلّل JSON الداخلي، وتطبيق سقف `MAX_TYPE_A_SHEET_ROWS = 50_000`. | مُصلح ومُختبر |
| **`G5-11`** | **MEDIUM** | `src/server/persistence/sqliteStateStore.ts` | السماح باستيراد `currencyConfig` عبر التدفق (`stream`), وعدم فرض قاعدة سلامة القفل LOTO (`validateProjectedLotoInvariant`) عند اعتماد دفعات `correctiveInterventions` في `commitImportBatch`. | إضافة `'currencyConfig'` إلى `FORBIDDEN_STREAM_IMPORT_ENTITIES` (`403 ENTITY_STREAM_PROTECTED`)، وفرض `validateProjectedLotoInvariant` داخل معاملة `commitImportBatch` (`409 LOTO_CONSISTENCY_VIOLATION`). | مُصلح ومُختبر |
| **`G5-12`** | **LOW/MED** | `src/application/services/executive/ExecutiveOeeAndBusFactorAdapter.ts` | احتساب أوامر عمل ملغاة (`ANNULE`) أو عمليات وقائية متخطّاة (`SKIPPED`) ضمن دقائق التوقف في `extractMonthlyAvailabilityTelemetry`. | إضافة `isCancelledStatus` واستبعاد السجلات الملغاة/المرفوضة/المتخطّاة من حسابات دقائق الأعطال والتوقف الوقائي. | مُصلح ومُختبر |

---

## 2. اختبارات التحقق وبراهين الخصائص (`fast-check` PBT + Unit/Integration)

### ملفات الاختبارات الجديدة (G5 Grand Master Suites)
1. **`src/tests/unit/G5FinancePillarsAndIngestionHardening.test.tsx`** (`19/19` اختباراً ناجحاً — بيئة `jsdom`):
   - اختبارات حتمية لـ `G5-01`, `G5-02`, `G5-04`, `G5-05`, `G5-06`, `G5-07`, `G5-08`, `G5-09`, `G5-10`, `G5-12`.
   - **4 براهين خصائص `fast-check` PBT:**
     - `PBT-1`: قانون الحفظ والتناهي في `FinancialCalculationService.computeFinancialSynthesis` تحت مدخلات عشوائية وعدائية (`NaN`, `±Infinity`, قيم سالبة).
     - `PBT-2`: قانون حفظ `totalOfficialMaintenanceCost` وثبات المؤشرات عند حقن سجلات `ANNULE`/`CANCELLED`/`SKIPPED` في `MonthlyReportCalculationService`.
     - `PBT-3`: تحييد جميع حمولات حقن الصيغ العشوائية (بما في ذلك `\n`, `\r`, `\t`, `\u00A0`) في `sanitizeSpreadsheetCell` و `sanitizeCsvCell`.
     - `PBT-4`: تطابق سياسة `canRoleMutateEntity(role, entity, 'POST')` مع `sanitizeBulkStateForRole` عبر كافة الأدوار الستة وكافة كيانات G5 الـ 14.
2. **`src/tests/unit/G5StreamingImportSecurity.test.ts`** (`3/3` اختبارات ناجحة — بيئة `node` مع SQLite حقيقي):
   - اختبارات `G5-03` و `G5-11`: حظر الكيانات الحساسة (`users`, `authAccounts`, `currencyConfig`) وحظر `REPLACE` على `RESPONSABLE_MAINTENANCE` وحظر `TECHNICIEN` كلياً، حماية TOCTOU عند تخفيض الصلاحية قبل `commit`، حظر `currencyConfig` حتى على `ADMIN` (`403 ENTITY_STREAM_PROTECTED`)، وفرض قاعدة LOTO عند `commit` (`409 LOTO_CONSISTENCY_VIOLATION`).

### نتائج التحقق الشامل (أُجريت بعد آخر تعديل)
- **Vitest (G5 + حزم الانحدار المجاورة و G4):** `18/18` ملف اختبار — **`177/177` اختباراً ناجحاً** (`0` فشل).
- **`npm run typecheck`:** نجاح (`exit 0`).
- **`npm run typecheck:server`:** نجاح (`exit 0`).
- **`npm run typecheck:strict`:** نجاح (`exit 0`).
- **`npm run lint`:** نجاح (`exit 0`).
- **`npm run build`:** نجاح بناء تطبيق الويب الرئيسي (`dist/`) وتطبيق الجوّال `solo-field-ledger` مع PWA/Workbox (`exit 0`).
