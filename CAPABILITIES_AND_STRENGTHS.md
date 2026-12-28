# قدرات النظام وتقنياته — GMAO/EAM Nexus v5.1.3

> **المرجعية الهندسية للوثيقة:**
> توثّق هذه الوثيقة القدرات التشغيلية والضمانات التصميمية المُنفَّذة فعلياً في الشيفرة المصدرية لنظام **GMAO/EAM Nexus v5.1.3** (`GMAO-EAM-nexusV5.1.3`)، مع ربط كل قدرة بمسار الملف البرمجي أو مفتاح التخزين أو ملف الاختبار الآلي الذي يثبتها.

---

## 1. ملخص تنفيذي (نصف صفحة)

**GMAO/EAM Nexus v5.1.3** هو نظام إدارة صيانة صناعية ومخزون قطع غيار (`GMAO / CMMS`) يعمل بمرجعية **تطبيق ويب تشغيلي أولاً (`Web-First Operational Platform`)**، صُمّم لضبط العمليات اليومية في المصنع عبر خمس ركائز مترابطة:
1. **إدارة الأصول والآلات (`Parc Machines & BOM`):** هيكلة الآلات حسب المناطق الصناعية (`Zones`) والعائلات (`Families`) وقوائم المكونات (`machineElementsLedger`).
2. **محرك المخزون والحركات (`Stock PDR & Mouvements`):** تتبع دقيق لقطع الغيار، أذونات الصرف السريع (`Sortie Rapide`)، الإرجاع، والطلبات المفتوحة.
3. **الصيانة الوقائية المبنية على الأحداث (`Event-Sourced Preventive Maintenance`):** جدولة المهام الدورية وتوثيق كل عملية تنفيذ كحدث زمني مستقل يحفظ التكلفة والمدة والفني المنفذ وقطع الغيار المستهلكة.
4. **الصيانة التصحيحية المحكومة بآلة حالة (`FSM-Governed Corrective Maintenance`):** إدارة طلبات التدخل (`DI`) وأوامر العمل (`Bon de Travail - BT`) بدورة حياة مضبوطة وحسابات اعتمادية آلية (`MTTR`، `MTBF`، ونسبة الإتاحة `Availability %`).
5. **الإغلاق الشهري التنفيذي (`Monthly Executive Close`):** توليد تقارير إدارة المصنع الشهرية ومؤشرات المقارنة الشهرية (`Month-over-Month`) مباشرةً من السجلات المؤرخة.

**لماذا يُعوَّل على عموده الفقري للبيانات؟**
يرتكز النظام على بوابة كتابة موحدة (`DataGateway`) تفرض مصدر حقيقة واحداً (`SSOT`)، وتفصل بشكل قاطع بين وضع التجربة (`Demo Mode`) ووضع المصنع الفارغ أو التشغيلي (`Empty / Custom Factory Mode`)، وتمنع الحذف الصلب للآلات المرتبطة بسجلات تاريخية، وتحسب أرصدة المخزون بمعادلة رياضية حتمية قابلة للتدقيق، مع خادم مزامنة محلي (`server.ts`) يدعم الكتابة الذرية (`Atomic Write Queue`) والتحكم التفاؤلي بالتزامن (`Optimistic Concurrency Control - HTTP 409`).

---

## 2. مصدر الحقيقة الواحد (SSOT)

### أ) بوابة الكتابة الموحدة والمفاتيح القياسية (`Canonical Storage Keys`)
- **القدرة التصميمية:** تمر جميع عمليات حفظ وتحديث وتفريغ الكيانات عبر بوابة برمجية واحدة هي `DataGateway`، والتي تكتب حصرياً في مفاتيح التخزين القياسية المعرّفة في `STORAGE_KEYS`.
- **المراجع البرمجية:**
  - تعريف المفاتيح القياسية وخريطة ترحيل المفاتيح القديمة (`LEGACY_KEY_MAP` و `ALL_LEGACY_KEYS`): `src/infrastructure/persistence/storageKeys.ts`.
  - بوابة الكتابة الموحدة: `src/application/DataGateway.ts` (الدوال `saveMachines`, `saveStock`, `saveMouvements`, `savePreventiveTasks`, `savePreventiveExecutions`, `saveCorrectiveInterventions`, إلخ).

### ب) الفصل الصارم بين `Demo` و `Empty` والبيانات التشغيلية الحقيقية
- **التقنية المُنفَّذة (`4-Stage Self-Healing Hydration`):** تعتمد دالة القراءة الموحدة `loadCollection(canonicalKey, options)` في `src/infrastructure/persistence/migrateStorage.ts` على أربع مراحل متدرجة:
  1. **المرحلة 1 (`Canonical Key`):** قراءة المفتاح القياسي من `storageService`. إذا كان يحتوي على مصفوفة بيانات للمستخدم، أو مصفوفة فارغة `[]` خارج وضع العرض التوضيحي، تُعتمد فوراً كمصدر حقيقة نهائي.
  2. **المرحلة 2 (`Legacy Key Migration`):** فحص المفاتيح القديمة المعرّفة في `LEGACY_KEY_MAP` لمرة واحدة فقط، ويُعطَّل هذا الفحص تماماً إذا كان النظام في وضع التفريغ الصريح (`START_MODE === 'empty'` أو `DEMO_MODE === false`).
  3. **المرحلة 3 (`Snapshot Recovery`):** الاستعادة من `FULL_STATE_SNAPSHOT` (`gmao_full_state_v1`) عند الحاجة، بشرط عدم وجود النظام في وضع `START_MODE === 'empty'`.
  4. **المرحلة 4 (`Explicit Demo Fallback`):** لا يتم تحميل بذور العرض (`demoSeed`) إلا إذا كانت راية `STORAGE_KEYS.DEMO_MODE` (`gmao_demo_data_loaded_v1`) مفعّلة صراحةً بقيمة `true` و `START_MODE !== 'empty'`.

### ج) الأثر التشغيلي بعد التحديث (`F5`) والتفريغ للمصنع الحقيقي (`clearAllForRealFactory`)
- عند استدعاء `DataGateway.clearAllForRealFactory()` في `src/application/DataGateway.ts`:
  - تُضبط الرايات السيادية: `DEMO_MODE = false` و `START_MODE = 'empty'`.
  - تُحذف اللقطة المجمعة `FULL_STATE_SNAPSHOT` وتُطهَّر جميع المفاتيح القديمة عبر `DataGateway.purgeLegacyKeysFor(null)` لمنع عودة أي بيانات قديمة.
  - تُكتب مصفوفات فارغة `[]` (أو كائنات `{}` للقواميس) في جميع المفاتيح القياسية عبر الذاكرة و `localStorage` و `IndexedDB` (`indexedDBService.setItemsBatch` و `indexedDBService.clear`).
- **النتيجة التشغيلية:** بعد التفريغ الكامل أو الجزئي والضغط على `F5`، يبقى النظام فارغاً تماماً وجاهزاً لإدخال بيانات المصنع الحقيقية، وأي سجل يضيفه المستخدم لاحقاً يُحفظ ويستمر بعد `F5`.
- **الاختبارات المُثبتة:**
  - `src/tests/unit/PreventiveClearPersistence.test.ts`
  - `src/tests/unit/ThreeCriticalPaths.test.ts` (المسار الثاني)

### د) نقاء الجداول الفارغة ومنع صفوف الحشو الوهمية (`Zero Fake Placeholder Rows`)
- **الضمان التصميمي:** عندما تكون أي مجموعة بيانات فارغة (`0` سجل)، تعرض جميع جداول التطبيق حالة الفراغ الموحدة (`Empty State: Aucun enregistrement trouvé`) دون توليد صفوف وهمية (`empty-0..18`) أو نصوص احتياطية مضللة أو أزرار إجراءات لصفوف غير موجودة.
- **المراجع البرمجية:**
  - **الحارس المركزي (`Central DataGrid Guard`):** يقوم `src/presentation/components/common/GmaoIndustrialDataGrid.tsx` بتصفية أي عنصر يحمل الراية `__isEmptyPlaceholder` تلقائياً قبل حساب حالة الفراغ (`data.length === 0`) وقبل استدعاء دوال رسم الأعمدة (`col.render`).
  - **تمرير الشرائح الفعلية مباشرة (`Unpadded Pagination Slices`):** تمرر جميع صفحات الصيانة التصحيحية (`DemandesInterventionTab.tsx`, `BonsTravailTab.tsx`, `ClotureRapportsTab.tsx`)، والمستخدمين (`UtilisateursView.tsx`)، والمرجعيات والمخزن (`PdrGroupView.tsx`, `TypeView.tsx`, `DesignationView.tsx`, `PartGroupView.tsx`, `PartTypeView.tsx`, `PartDesignationView.tsx`, `CompGroupView.tsx`, `CompFamilyView.tsx`, `CompTemplateView.tsx`, `ZonesView.tsx`, `EntrepotView.tsx`, `StockView.tsx`, `MouvementsJournalTable.tsx`, `BlueprintMachineView.tsx`, `FamilyView.tsx`, `TemplatesView.tsx`, `SettingsView.tsx`) شريحة البيانات الحقيقية المفلترة دون حشو `empty-${i}`.

---

## 3. سلامة السجلات الصناعية (سلامة مرجعية)

### أ) فحص الاعتماديات وأرشفة الآلة بدل الحذف الصلب (`Soft-Archive vs. Hard-Delete`)
- **القدرة التصميمية:** يمنع النظام الحذف الصلب (`Hard Delete`) لأي آلة تمتلك تاريخاً تشغيلياً مرتبطاً بها، ويحوّل العملية إلى أرشفة آمنة (`status: 'ARCHIVEE'` / `statut: 'Archivée'` / `is_active: false`) للحفاظ على دقة تقارير التكلفة ومؤشرات `MTBF` و `MTTR`.
- **المرجع البرمجي:** الدالة `dataIntegrityService.getMachineDependencies(machineId, datasets)` في `src/services/dataIntegrityService.ts` تفحص ارتباط الآلة عبر أربعة مسارات قبل السماح بالحذف:
  1. المهام الوقائية (`preventiveTasks` -> `preventiveCount`).
  2. التدخلات التصحيحية (`correctiveInterventions` -> `correctiveCount`).
  3. حركات المخزون (`mouvements` -> `movementsCount`).
  4. دفتر مكونات الآلة (`machineElementsLedger` -> `bomCount`).
  - لا تُرجع الدالة `canHardDelete: true` إلا إذا كان مجموع الروابط `total === 0`.

### ب) استبعاد الآلات المؤرشفة من قوائم الإنشاء الجديدة
- **القدرة التصميمية:** الآلات المؤرشفة أو غير النشطة تبقى محفوظة في السجلات التاريخية للتقارير، لكنها تُستبعد تلقائياً من جميع قوائم الاختيار عند إنشاء أمر عمل جديد أو مهمة وقائية جديدة أو حركة صرف.
- **المراجع البرمجية:**
  - `filterActiveMachines(machines)` و `getActiveMachineCodes(machines)` في `src/utils/activeMachines.ts`.
  - `dataIntegrityService.buildActiveMachineIdSet(machines)` في `src/services/dataIntegrityService.ts`.
- **الاختبار المُثبت:** `src/tests/unit/ThreeCriticalPaths.test.ts` (المسار الثالث: استبعاد الآلات ذات الحالة `Archivée` و `ARCHIVEE` و `is_active: false`).

### ج) كشف السجلات اليتيمة وإعادة الربط المتسلسل (`Referential Integrity & Cascade Relink`)
- **القدرة التصميمية:** يوفر النظام محرك فحص مرجعي شامل يحسب درجة صحة البيانات (`healthScore` من 0 إلى 100 وتصنيف `A+` إلى `D`) ويكتشف أي إشارات يتيمة (`_isOrphan`) مع أدوات لإعادة ربط المفاتيح الأجنبية عبر الوحدات.
- **المراجع البرمجية في `src/services/dataIntegrityService.ts`:**
  - `validateReferentialIntegrity` و `scanReferentialIntegrity`: فحص تطابق مراجع القطع والآلات والمناطق والفنيين.
  - `annotatePreventiveOrphans` و `annotateCorrectiveOrphans` (مربوطتان أيضاً داخل `DataGateway.savePreventiveTasks` و `DataGateway.saveCorrectiveInterventions`).
  - `relinkForeignKey` و `bulkRelinkOrphans`: إعادة توجيه كود آلة أو منطقة أو قطعة عبر الحركات والتدخلات والمهام الوقائية دفعةً واحدة.

### د) توحيد تصنيف المستودع، عزل المجموعات الثلاث (`PDR` / `Components` / `Parts`)، وحراس الحذف المرجعي (`Warehouse Taxonomy & Referential Delete Guards`)
- **عزل المجموعات المرجعية الثلاث (`PdrGroup` vs `CompGroup` vs `PartGroup`):**
  - يفصل النظام بشكل قاطع بين مفاتيح وصفحات المجموعات الثلاث:
    1. **مجموعات قطع الغيار الاستهلاكية (`PdrGroupView.tsx` — `#pdr_groups`):** المفتاح `STORAGE_KEYS.PDR_GROUPS` (`gmao_pdr_groups_v1`).
    2. **مجموعات الأعضاء الدوارة (`CompGroupView.tsx` — `#comp_groups`):** المفتاح `STORAGE_KEYS.COMP_GROUPS` (`gmao_comp_groups_v2`).
    3. **مجموعات الأجزاء الميكانيكية (`PartGroupView.tsx` — `#part_groups`):** المفتاح `STORAGE_KEYS.PART_GROUPS` (`gmao_part_groups_v1`).
  - وتوحد الدالتان `getGroupId(record)` و `getGroupRecordId(group)` في `src/domain/stock/pdrHierarchyService.ts` قراءة روابط المجموعات (`id_group` / `id_groupe`) عبر كافة الشاشات.
- **توحيد التصنيف القياسي (`isWarehouseComponent` & `isWarehousePart`):**
  - المرجع البرمجي: `src/core/domain/EntrepotItem.ts` يوفّر الدوال المعيارية `isComponentNature`, `isPartNature`, `isWarehouseComponent`, و `isWarehousePart` لضمان التطابق التام بين شاشة المستودع (`EntrepotView.tsx`) وشاشة طلبات التدخل التصحيحي (`DemandesInterventionTab.tsx`) مع دعم الحقول القياسية (`nature: 'COMPONENT' | 'PART'`) والسجلات القديمة (`category: 'COMPOSANT'`, `nature: 'PARTIE'`) والروابط الهيكلية (`id_comp_template`, `id_designation`).
- **حراس الحذف المرجعي والأرشفة الآمنة (`src/hooks/useAppComplexHandlers.ts` & `pdrHierarchyService.ts`):**
  - يمنع النظام الحذف الصلب لأي تصنيف أو قالب (`TypeMachine`, `Famille`, `Template`, `PdrGroup`, `CompGroup`, `CompFamily`, `CompTemplate`, `PartGroup`, `PartType`, `PartDesignation`) إذا كان مرتبطاً بسجلات تابعة (`machines`, `blueprints`, `warehouseItems`, `stockTypes`, `rawStock`)، ويحوله إلى تعطيل آمن (`is_active: false` عبر `safeDeleteOrDeactivatePdrGroup`).
  - عند محاولة حذف عنصر مستودع (`handleDeleteWarehouseItem`)، يمنع النظام الحذف إذا كان العنصر مركّباً حالياً على آلة (`status === 'MONTE'` أو `machine_id` نشط)، ويحوّل العملية تلقائياً إلى **أرشفة آمنة** (`status: 'REFORME'`, `is_active: false`) إذا كان العنصر مرتبطاً بسجل حركات (`mouvements`) أو تدخلات (`correctiveInterventions`) أو إرساليات خارجية (`sortiesExterne`) أو لف محركات (`bobinage`).
- **الاختبار المُثبت:** `src/tests/unit/DomainEntities.test.ts` (`EntrepotItem Nature & Taxonomy Classification (FIX-2)`).

---

## 4. محرك المخزون

### أ) المعادلة الرياضية الموحدة (`Twin Excel Formula`)
يُحسب الرصيد الفعلي وحالة التنبيه لكل صنف في المخزون وفق المعادلة الحتمية:
```text
stockActuel = stockInitial + Somme(Entrées) - Somme(Sorties)
alerte      = stockActuel <= 0 ? 'RUPTURE' : (stockActuel <= seuil ? 'ALERTE' : 'OK')
```

### ب) المسار التقني الواحد للحساب وتطبيع الحركات
- **الفهرس التراكمي السريع (`O(1) Incremental Stock Index`):**
  - الملف الأساسي: `src/application/IncrementalStockIndex.ts` (وتُشير إليه مسارات المجال `src/domain/pdr/services/IncrementalStockIndex.ts` و `src/core/domain/services/IncrementalStockIndex.ts` كمرجع واحد مطابق).
  - الدالة `normalizeType(raw)` تطبّع جميع مسميات الحركات (مثل `Entrée`, `Entrée Interne`, `Réception`, `Retour`, `Sortie`, `Sortie Interne`, `Sortie Externe`, `Bon de sortie`, `Consommation`, `Commande`) مع إزالة التشكيل والهمزات (`NFD normalization`) وتحويلها إلى الأنواع القياسية: `'ENTREE' | 'SORTIE' | 'COMMANDE'`.
  - الدوال `calculatePhysicalStock` و `calculateCurrentStock` و `getStockIntegrity` تحسب الرصيد المادي والرصيد المتاح وتكشف أي عجز سالب (`hasNegativeDiscrepancy`).
- **ربط الواجهة التفاعلية والحسابات:**
  - `src/application/StockIndexStore.ts`: مخزن الحالة للفهرس التراكمي بدعم `useSyncExternalStore`.
  - `src/hooks/useAppCalculations.ts`: الدالتان `syncMovementsToIndex(mouvements)` و `calculateStockItems(rawStock, mouvements)` والخطاف `useAppCalculations`.
  - `src/services/reactiveCalculationEngine.ts`: الدالة `recalculateStockReactive(rawStock, mouvements)` و `computeStockKPIs(stockItems)`.
  - `src/domain/pdr/services/StockCalculationService.ts`: خدمة حساب المخزون والمدخلات والمخرجات مع التخزين المؤقت (`MultiLevelCacheManager`).

### ج) ترابط البذور القياسية والحقول الصناعية (`SEED-RESET-P0`, `CATALOG-GROUP-P1` & `P2/P3 Industrial Fields`)
- تحتوي بيانات العرض القياسية لهرم قطع الغيار (`PDR`) والأجزاء (`Parts`) على مصنع مصغّر متسق 100% خالٍ من أي يتامى مرجعية:
  - **`7` مجموعات عليا لقطع الغيار (`PdrGroup`)** في `src/data/stock/seedPdrGroups.json` (`GRP-PDR-01` إلى `GRP-PDR-07`) مزودة بـ `domaine_technique` ووسوم السياسة الافتراضية (`default_policy_tags`).
  - **`21` نوعاً تقنياً (`StockType`)** في `src/data/stock/seedStockTypes.json` (`TYP-01` إلى `TYP-21`) مربوطة بالكامل بمجموعاتها عبر `id_group`.
  - **`28` صنفاً قياسياً (`IStockItem`)** في `src/data/stock/seedStockItems.json`، جميعها متوافقة مع `item.id_group === type.id_group` ومزودة بوسوم `policy_tags` وحقول الميدان الصناعية (`unite_mesure`, `criticite`, `ref_constructeur`, `code_equivalents`, `delai_appro_jours`, `domaine_technique`) المحفوظة عبر `SparePartEntity.ts` و`SparePartMapper.ts`.
  - **`5` مجموعات عليا للأجزاء الميكانيكية (`PartGroup`)** في `src/data/warehouse/seedPartGroups.json` (`GRP-PART-01` إلى `GRP-PART-05`) مربوطة بأنواع الأجزاء (`seedPartTypes.json`) وتسمياتها (`seedPartDesignations.json` المزودة برباعية الورشة `matiere_nuance`, `ref_plan`, `dimensions_brut`, `traitement_thermique`).
  - **`36` حركة مخزون (`IMouvement`)** في `src/data/movements/seedMouvements.json`، جميع مراجعها (`ref`) موجودة ومطابقة بنسبة 100% لأصناف `seedStockItems.json`.
  - **`12` تدخلاً تصحيحياً** في `src/data/corrective/seedCorrectiveInterventions.json`، مرتبطة بآلات مسجلة في `seedMachines.json` وبأصناف مخزون حقيقية عبر `pdr_ref`.
- **الاختبارات المُثبتة:**
  - `src/__tests__/pdrHierarchy.test.ts` (**`30` اختباراً شاملاً** لهرم PDR، ومجموعات Parts، ودوال `getGroupId`/`getGroupRecordId`، وحفظ الحقول الصناعية `P0/P2/P3` في `SparePartMapper` واستيراد/تصدير Excel الثلاثي).
  - `src/__tests__/policyTags.test.ts` (اختبارات وسوم السياسة المادية `MaterialPolicyTag`).
  - `src/tests/unit/StockMovementsCorrectiveSeeds.test.ts`
  - `src/tests/unit/ThreeCriticalPaths.test.ts` (المسار الأول)

---

## 5. الذاكرة الزمنية للصيانة الوقائية

### أ) كيان `PreventiveExecutionRecord` كسجل حدث زمني مستقل
- **القدرة التصميمية:** إنهاء مهمة صيانة وقائية لا يكتفي بقلب حقل نصي في جدول المهام، بل يُنشئ سجل حدث تاريخي غير قابل للضياع (`PreventiveExecutionRecord`) يُحفظ في المفتاح القياسي `STORAGE_KEYS.PREVENTIVE_EXECUTIONS` (`gmao_preventive_executions_v1`).
- **المرجع البرمجي:** `ExecutionService.recordExecution(task, validationData)` في `src/application/services/preventive/ExecutionService.ts` يسجل لكل تنفيذ:
  - معرف الحدث الفريد (`EXEC-<MACHINE>-<TIMESTAMP>-<HASH>`)، ومعرف المهمة (`taskId`)، وكود الآلة (`machineCode`)، والمنطقة (`zone`)، والجزء (`organe`).
  - التاريخ المعياري (`executedAt` بصيغة `YYYY-MM-DD`)، وشهر الفترة (`periodMonth` بصيغة `YYYY-MM`)، ورقم الأسبوع (`periodWeek` بصيغة `S1..S52`).
  - اسم الفني المنفذ (`executorName`)، ومدة التنفيذ بالدقائق (`durationMinutes`)، وتكلفة ساعة العمل (`laborRate`).
  - قائمة قطع الغيار المستهلكة (`sparesUsed`)، وتكلفة القطع (`sparesCost`)، والتكلفة الإجمالية للتدخل (`totalCost = sparesCost + laborCost`).
- بالتوازي، تقوم `TaskService.markTaskAsDone` في `src/application/services/preventive/TaskService.ts` بتحديث تاريخ آخر تنفيذ (`derniere_realisation`) وحساب تاريخ الاستحقاق القادم (`prochaine_echeance`) تلقائياً بناءً على دورية المهمة (`frequence`).

### ب) واجهة السجل التاريخي (`Historique d'Exécution`)
- **المرجع البرمجي:** `src/presentation/pages/preventive/components/PreventiveExecutionsHistoryView.tsx`.
- تعرض الواجهة سجلات `PreventiveExecutionRecord` مع تصفية زمنية عبر `PeriodFilterBar`، وبحث نصي فوري (بالآلة، الفني، الكود، الجزء، أو الملاحظات)، وبطاقات مؤشرات مجمّعة للفترة المحددة:
  1. إجمالي التنفيذات المنجزة (`totalExecs`).
  2. إجمالي ساعات العمل المنفذة (`hours`).
  3. تكلفة قطع الغيار المستهلكة (`totalSparesCost`).
  4. التكلفة الإجمالية للصيانة الوقائية (`totalCost`).

### ج) الاستمرار بعد `F5` والتصفير مع `clearAllForRealFactory`
- تُحمَّل سجلات التنفيذ عبر `ExecutionService.getExecutions()` باستخدام `loadCollection(STORAGE_KEYS.PREVENTIVE_EXECUTIONS, { allowDemoFallback: false, demoSeed: [] })`، مما يضمن بقاءها بعد تحديث الصفحة (`F5`) وتصفيرها الكامل عند استدعاء `DataGateway.clearAllForRealFactory()`.
- **الاختبار المُثبت:** `src/tests/unit/Phase1FactoryMemory.test.ts` (`P1.1`, `P1.2`, `P1.6`).

### د) الجسر التنبؤي (`Correctif ⇄ Préventif`) ومزامنة عداد ساعات الآلة (`FIX-4`)
- **الجسر التنبؤي ثنائي الاتجاه (`Bidirectional Maintenance Bridge`):**
  1. **من التصحيحي إلى الوقائي (`Pont Prédictif Anti-Récidive`):** يرصد `CorrectiveCalculationService.detectPreventiveRecommendations` الآلات التي تعرضت لـ `≥ 3` أعطال متكررة مع تحديد العطل الأكثر تكراراً (`anomalie`). وعند النقر على `+ Créer routine` في `PreventiveView.tsx` أو `Créer la Tâche Préventive` في `AnalyseCorrectiveTab.tsx`، يقوم النظام (مع حارس منع التكرار) بإنشاء خطة ومهمة وقائية مجدولة فعلياً في `preventiveTasks` عبر `handleCreatePlanWithTasks`.
  2. **من الوقائي إلى التصحيحي (`Anomalie Préventive → DI Corrective`):** يتيح `onCreateCorrective` في `useAppRouterProps.ts` تحويل أي شذوذ يُكتشف أثناء الفحص الوقائي إلى طلب تدخل تصحيحي (`DI`) مربوط بـ `id_tache_preventive` دون الكتابة فوق معرف التدخل (`id`).
- **مزامنة عداد ساعات الآلة (`Machine Hour-Counter Propagation`):**
  - عند إدخال قراءة عداد الساعات (`compteur_releve`) أثناء التحقق من مهمة وقائية (`handleMarkTaskDone`) أو تحديث العداد (`handleUpdateTaskCounter`)، ينشر `TaskService` و `useGmaoStore` القراءة الجديدة (`dernier_releve`, `compteur_actuel`) على جميع المهام الوقائية التابعة لنفس الآلة، ويُحدّث حقل `compteur_heures` و `dernier_releve_compteur` في بطاقة الآلة (`machines`) تلقائياً.
- **الاختبار المُثبت:** `src/tests/unit/ThreeCriticalPaths.test.ts` (المسار السابع: `FIX-4`).

---

## 6. الزمن والتقارير

### أ) شريط التصفية الزمنية وأدوات التاريخ (`PeriodFilterBar` & `datePeriodUtils`)
- **المراجع البرمجية:**
  - مكوّن الواجهة: `src/presentation/components/common/PeriodFilterBar.tsx`.
  - دوال التطبيع والحساب الزمني: `src/utils/datePeriodUtils.ts` (`normalizeDateToYMD`, `getMonthFromDate`, `isDateInPeriod`, `extractAvailableMonths`, `getPeriodBoundaries`).
- **القدرات المُنفَّذة:**
  - تطبيع صيغ التواريخ المتعددة (`ISO-8601`, `DD/MM/YYYY`, `YYYY-MM-DD`) إلى صيغة قياسية موحدة `YYYY-MM-DD` للمقارنة الزمنية الدقيقة.
  - أوضاع تصفية جاهزة ومخصصة: الكل (`ALL`)، هذا الشهر (`THIS_MONTH`)، الشهر الماضي (`LAST_MONTH`)، ربع سنوي (`THIS_QUARTER`)، اختيار شهر محدد من الأشهر المتوفرة في السجلات (`CUSTOM_MONTH`)، أو نطاق تاريخ حر من-إلى (`CUSTOM_RANGE`)، مع عداد فوري للسجلات المطابقة (`filteredCount / totalCount`).

### ب) التقرير الشهري التنفيذي (`MonthlyExecutiveReportView` & `MonthlyReportCalculationService`)
- **المراجع البرمجية:**
  - محرك الحساب: `src/application/services/MonthlyReportCalculationService.ts`.
  - محرك مؤشرات الاعتمادية: `src/domain/services/AvailabilityCalculationService.ts`.
  - واجهة العرض التنفيذي: `src/presentation/components/views/MonthlyExecutiveReportView.tsx`.
- **ماذا يُحسب ومن أي سجلات؟**
  1. **تقييم المخزون والطلبات المفتوحة (من `stockItems` و `mouvements`):**
     - القيمة المالية الإجمالية للمخزون الحالي (`stockValuationTotal`)، وعدد الأصناف في حالة نفاد (`ruptureCount` عند `stockActuel <= 0`) أو تنبيه (`alerteCount` عند `stockActuel <= seuil`).
     - عدد وقيمة طلبات الشراء المفتوحة (`openOrdersCount` و `openOrdersValue`) التي لم تُختم بوسم الاستلام `#RECEPTION_VALIDE`.
  2. **استهلاك الشهر وأعلى 5 قطع غيار استهلاكاً (من `mouvements` المؤرخة ضمن `YYYY-MM`):**
     - عدد وتكلفة حركات الصرف (`monthSortiesCount`, `monthConsumptionCost`) وحركات الإدخال (`monthEntreesCount`, `monthEntriesCost`)، وترتيب أعلى 5 قطع مستهلكة (`topConsumedParts`) حسب التكلفة والكمية.
  3. **الأعطال التصحيحية ومؤشرات الاعتمادية (من `correctiveInterventions` المؤرخة ضمن `YYYY-MM`):**
     - إجمالي الأعطال (`correctiveCount`)، وساعات التوقف (`totalDowntimeHours`)، وتكلفة قطع غيار الأعطال (`correctiveSparesCost`)، وترتيب أعلى 3 آلات حرجة توقفاً (`topFailingMachines`).
     - حساب `MTTR` (`AvailabilityCalculationService.calculateMTTR`)، و `MTBF` (`calculateMTBF`)، ونسبة الإتاحة التشغيلية للمصنع `availabilityRate` (`calculateAvailability`).
  4. **انضباط الصيانة الوقائية وتوزيع الفنيين (من `preventiveExecutions` و `preventiveTasks` و `correctiveInterventions`):**
     - نسبة الانضباط الوقائي (`preventiveDisciplineRate %`)، وساعات العمل الوقائي (`preventiveLaborHours`)، وتكلفته (`preventiveTotalCost`)، وجدول توزيع أحمال العمل لكل فني (`technicianBreakdown`).
  5. **المقارنة الشهرية (`Month-over-Month Comparison`):**
     - تحسب `calculateMonthOverMonthComparison` الفروقات المئوية والاتجاهات (`UP` / `DOWN` / `STABLE`) بين الشهر المحدد (`currentMonth`) والشهر السابق له (`previousMonth`) عبر `DeltaBadge`.

### ج) التصدير والطباعة الرسمية
- **المرجع البرمجي:** `src/services/monthlyReportExportService.ts`.
- **تصدير ملف Excel متعدد الأوراق (`exportMonthlyReportToExcel`):** يولّد مصنف `.xlsx` (`GMAO_Rapport_Mensuel_Direction_<YYYY-MM>.xlsx`) مكوّناً من **5 أوراق عمل**:
  1. `Synthese_Direction`: جدول المؤشرات التنفيذية والمقارنة مع الشهر السابق.
  2. `Ruptures_et_Alertes`: قائمة الشراء ذات الأولوية للأصناف النافدة والحرجة مع الكمية المقترحة للطلب والميزانية التقديرية.
  3. `Mouvements_du_Mois`: سجل حركات المخزون للشهر المحدد.
  4. `Pannes_Correctives_Mois`: سجل التدخلات التصحيحية للشهر المحدد.
  5. `Executions_Preventives`: سجل التنفيذات الوقائية للشهر المحدد.
- **الطباعة الرسمية (`triggerMonthlyReportPrint`):** تهيئة عرض الطباعة عبر `window.print()` مع ترويسة تنفيذية وجدول توقيعات رسمي ثلاثي (`Responsable Maintenance`, `Responsable Magasin PDR`, `Direction Générale d’Usine`).

---

## 7. طبقة الحماية والتشغيل الشبكي (الخادم والمزامنة)

> **توصيف دقيق لمستوى النضج:** يعمل الخادم المحلي (`server.ts` والوحدات المرافقة في `src/server/`) كمضيف شبكة محلية (`LAN Host`) يعتمد على تخزين **SQLite (`WAL`)** أو ملف حالة ذري (`data/gmao_state.json`) مع سجل تدقيق إلحاقي (`data/gmao_audit.jsonl`) وقفل ذري للطفرات (`withMutationLock`). وهو مصمم لتشغيل ومزامنة حواسيب وهواتف المصنع على الشبكة المحلية، وليس نظام قواعد بيانات موزعة متعدد المستأجرين (`Multi-Tenant Cloud ERP`).

### أ) القائمة البيضاء للكيانات (`ALLOWED_ENTITIES`) وحماية `POST /api/gmao/state`
- **المرجع البرمجي:** `src/server/types.ts` و `src/server/routes/stateRoutes.ts` و `src/server/routes/entityRoutes.ts`.
- يعرّف الخادم قائمة بيضاء صارمة (`ALLOWED_ENTITIES`) تضم **53 كياناً قياسياً** (`rawStock`, `stock`, `types`, `pdrGroups`, `designations`, `machines`, `generalSystemTypes`, `families`, `templates`, `blueprints`, `zones`, `machineElementsLedger`, `mouvements`, `preventiveTasks`, `preventiveActions`, `preventiveGuides`, `preventivePlans`, `preventiveExecutions`, `correctiveInterventions`, `correctiveActionsByPanne`, `correctivePanneCategories`, `correctiveTravauxAFaire`, `correctiveIntervenants`, `iso14224CustomCodes`, `users`, `technicians`, `operations`, `authAccounts`, `warehouseItems`, `entrepotComponents`, `compGroups`, `compFamilies`, `compTemplates`, `partGroups`, `partTypes`, `partDesignations`, `sortiesExterne`, `sortieDemands`, `meterReadings`, `cbmManualRules`, `replenishmentOrders`, `workshopOrders`, `needRequests`, `financialBudgets`, `currencyConfig`, `auditEvents`, `atelierNotes`, `shiftHandovers`, `plantLayout2D`, `machineDocuments`, `regulatoryControls`, `supplierContracts`, `technicianHabilitations`).
- يفرض حارس المسارات `requireAllowedEntity` الرد `403 Forbidden` على أي طلب CRUD يستهدف كياناً خارج القائمة البيضاء.
- عند استدعاء `POST /api/gmao/state`، يرفض الخادم أي حمولة ليست كائناً (`400 Bad Request`)، ويتجاهل أي مفاتيح غير مدرجة في `ALLOWED_ENTITIES`، ويتحقق من نوع كل كيان (مصفوفة مقابل قاموس كائن في `OBJECT_ENTITY_SET`).

### ب) المصادقة بالتوكن (`API Token`) والتحكم بالصلاحيات (`RBAC`)
- **المراجع البرمجية:** `src/server/middleware/authMiddleware.ts`، و `src/core/security/serverRbacPolicy.ts`، و `src/core/security/AuthorizationService.tsx`، و `src/services/serverSyncService.ts`.
- **حماية التوكن (`x-gmao-api-token`):**
  - في طلبات التعديل (`POST`, `PUT`, `DELETE`)، يتحقق الخادم من الترويسة `x-gmao-api-token` مقابل المتغير البيئي `GMAO_API_TOKEN`، مع دعم وضع التشديد الصارم `GMAO_STRICT_TOKEN=true`، ويرفض أي توكن خاطئ فوراً بالرد `401 Unauthorized`.
- **فرض الأدوار (Fail-Closed RBAC):**
  - يطبّع الخادم الدور عبر `normalizeServerRole` إلى الأدوار القياسية (`ADMIN`, `RESPONSABLE_MAINTENANCE`, `RESPONSABLE_MAGASIN`, `TECHNICIEN`, `OPERATEUR`, `VIEWER`) ويتحقق من هوية الفاعل عبر جلسة الخادم الموقّعة (`serverSession.ts`) وسجل المستخدمين الفعلي.
  - يمنع دور المراقب (`VIEWER`) من أي تعديل على حالة الخادم (`403 Forbidden`)، كما يمنع `serverSyncService.pushToServer` إرسال طلبات الدفع من طرف العميل لدور `VIEWER`.
  - يفرض حدود `STRICT_ADMIN_ONLY_ENTITIES` (`users`, `authAccounts`) لـ `ADMIN` فقط، و `ADMIN_ONLY_ENTITIES` (`users`, `technicians`, `operations`, `zones`, `authAccounts`, `financialBudgets`, `currencyConfig`)، ويدرج `cbmManualRules` ضمن `FIELD_WRITABLE_ENTITIES` جنباً إلى جنب مع `meterReadings`.
  - يمنع أدوار `TECHNICIEN` و `OPERATEUR` من التلاعب المباشر بدفتر المخزون (`STOCK_LEDGER_ENTITIES`) أو حذف سجلات الكتالوج الأساسي (`CATALOG_PROTECTED_ENTITIES`)، كما يحصر عمليات الاستعادة الحساسة (`POST /api/gmao/storage/backup`, `restore`, `POST /api/gmao/import/excel`) بالأدوار المخولة فقط.
- **حماية إضافية في `server.ts`:** ترويسات أمان قياسية (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-XSS-Protection`, `Referrer-Policy`) ومحدد معدل طلبات في الذاكرة (`apiRateLimiter`: `300` طلب/دقيقة لكل عنوان IP مع الرد `429 Too Many Requests`).

### ج) التسلسل الذري للطفرات والكتابة (`withMutationLock` / `writeQueue`) وسجل التدقيق
- **المرجع البرمجي:** `src/server/stateStore.ts` و `src/server/sqliteStateStore.ts`.
- تُنفَّذ جميع طفرات القراءة-التعديل-الكتابة (Read-Modify-Write) تحت قفل تسلسلي ذري (`withMutationLock`) يمنع سباقات الكتابة المتزامنة (`Race Conditions`) وتعارض أرقام الإصدارات.
- في وضع JSON تتم الكتابة في ملف مؤقت `data/gmao_state.json.tmp` ثم الاستبدال الذري عبر `fs.promises.rename`، وفي وضع SQLite تتم الكتابة ضمن معاملات `WAL` محمية.
- مع كل عملية حفظ، يُلحق سجل تدقيق غير قابل للتعديل في `data/gmao_audit.jsonl` يتضمن (`id`, `timestamp`, `version`, `actor`, `action`, `entity`, `summary`) ويُعرض عبر `GET /api/gmao/audit` لدور `ADMIN` الموثّق فقط.

### د) التحكم التفاؤلي بالتزامن (`version` / `409 Conflict`) والبث الفوري (`SSE`) واكتشاف `LAN`
- **التحكم بالإصدار (`Optimistic Concurrency`):**
  - يحمل `dbState` عداد إصدار متزايد (`version`) وتاريخ تحديث (`updatedAt`) وترويسة `ETag: W/"v<version>"`.
  - يرسل `serverSyncService.pushToServer` رقم الإصدار المتوقع (`expectedVersion`). إذا كان إصدار الخادم أحدث من إصدار العميل (`expectedVersion < dbState.version`) ولم يُطلب الفرض الصريح (`force !== true`)، يرفض الخادم الكتابة الفوقية الصامتة ويرد بـ `409 Conflict` مرفقاً بالحالة الأحدث للخادم، وتطلق الواجهة الحدث `gmao:server_conflict` لمعالجته.
- **البث الفوري (`Server-Sent Events - SSE`):**
  - يوفّر الخادم المسار `GET /api/gmao/events` لبث أحداث `STATE_UPDATED` مع رقم الإصدار الجديد لجميع العملاء المتصلين لحظة إتمام الحفظ، ويشترك العميل عبر `networkConfigService.subscribeToRevisionStream`.
- **اكتشاف الشبكة المحلية (`LAN Discovery`) ومصفوفة QR بدون إنترنت:**
  - يفحص المسار `GET /api/network/info` واجهات الشبكة الفعلية عبر `os.networkInterfaces()` ويعطي الأولوية لشبكات LAN الخاصة (`192.168.x.x`, `10.x.x.x`, `172.16-31.x.x`).
  - يدير `src/services/networkConfigService.ts` التبديل بين وضع المضيف (`HOST`) ووضع العميل الشبكي (`LAN_CLIENT`) عبر `resolveApiUrl`، ويولّد مصفوفة QR حتمية بأبعاد `21x21` (`generateDeterministicQrMatrix`) محلياً بالكامل بدون أي اتصال بالإنترنت.
- **الاختبارات المُثبتة:**
  - `src/tests/unit/Round4ServerSyncAndConcurrency.test.ts`
  - `src/tests/unit/Round5RbacAndSecurity.test.ts`
  - `src/tests/unit/Round7LanArchitectureAndRefactoring.test.ts`
  - `src/core/security/__tests__/batch1ServerHardening.test.ts`
  - `src/tests/unit/Batch1PersistenceAndBackup.test.tsx`
  - `src/tests/unit/Batch2StockAndCbmHardening.test.ts`

---

## 8. آلة الحالة المحدودة للصيانة التصحيحية (`Work Order FSM`)

- **المراجع البرمجية:**
  - آلة الحالة: `src/domain/corrective/services/WorkOrderStateMachine.ts`.
  - معالجات الحالة في المخزن المركزي: `src/store/useGmaoStore.ts` (`handleConvertToBt`, `handleStartLiveIntervention`, `handleClotureIntervention`, `handleUpdateCorrectiveIntervention`).
  - واجهات التشغيل الميداني: `src/presentation/pages/corrective/BonsTravailTab.tsx` و `src/presentation/pages/corrective/InterventionLiveTab.tsx`.
- **الحالات القياسية المعتمدة (`WorkOrderStatus`):**
  `DEMANDE` ← `BT_PLANIFIE` ← `EN_COURS` ⇄ `EN_ATTENTE_PDR` ← `CLOTURE` (أو `ANNULE`).
- **الضمانات التصميمية المُنفَّذة:**
  1. **تطبيع المسميات (`normalizeStatus`):** تحويل جميع المسميات التاريخية والفرنسية (`DEMANDE_CREEE`, `DI`, `PLANIFIE`, `LIVE`, `ON_HOLD`, `FERME`, `TERMINE`, إلخ) إلى الحالات الست القياسية.
  2. **حراسة الانتقالات على مستوى المخزن (`Store-Level Transition Guards`):** تتحقق جميع دوال التحويل والبدء والتحديث والإغلاق في `useGmaoStore.ts` عبر `WorkOrderStateMachine.validateTransition` قبل تعديل الحالة، وتعتبر حالتي `CLOTURE` و `ANNULE` حالات نهائية (`Terminal States`) لا تقبل إعادة الإغلاق أو الرجوع إلى `EN_COURS`.
  3. **التعليق المؤقت بانتظار قطعة غيار (`EN_ATTENTE_PDR`):** إتاحة تعليق أمر العمل من جدول `BonsTravailTab` أو شاشة `InterventionLiveTab` إلى حالة `EN_ATTENTE_PDR` واستئنافه لاحقاً إلى `EN_COURS` مع فلترة مخصصة وعداد مستقل.
  4. **الإغلاق الذري غير المتكرر ومنع الخصم المزدوج (`Idempotent BT Closure & Single Movement Path`):**
     - يرفض `handleClotureIntervention` في `src/store/useGmaoStore.ts` أي محاولة لإعادة إغلاق أمر عمل مغلق مسبقاً (`statut === 'CLOTURE'` أو `action_fermee === 'OUI'`) ويُرجع `null` دون المساس بالمخزون.
     - عند الإغلاق الصالح مع استهلاك قطعة غيار (`pdr_ref` و `pdr_quantite > 0`)، تمر حركة الصرف عبر مسار واحد فقط (`onAddMouvement` عند تمريره من الموجه، أو `movementRepository.add` + `setMouvements` عند الاستدعاء المباشر للمخزن) لمنع تكرار الإضافة في `movementRepository`.
  5. **استهلاك متعدد لقطع الغيار (`Multi-PDR pieces_utilisees`) وتحديث حالة المكون (`Component Lifecycle Sync` — `FIX-3`):**
     - يدعم `handleClotureIntervention` في `src/store/useGmaoStore.ts` وشاشة `InterventionLiveTab.tsx` إضافة قائمة متعددة من قطع الغيار المستهلكة (`pieces_utilisees`) في نفس أمر العمل، مع توليد حركة صرف مستقلة (`BS-BT-<num>-1`, `BS-BT-<num>-2`, ...) لكل قطعة، وحساب التكلفة الإجمالية (`cout_pdr` / `pdr_cost`) المتوافقة مع `MonthlyReportCalculationService.ts`، مع الحفاظ على التوافق التام مع الحقل المفرد `pdr_ref`.
     - عند ربط التدخل التصحيحي بمكون مستودع (`id_composant`)، تتيح شاشة الإغلاق تحديد الحالة الجديدة للمكون بعد التدخل (`En service`, `En réparation`, `Hors service`) وتُحدّث سجله في `warehouseItems` تلقائياً مع ختم رقم أمر العمل وتاريخ آخر تدخل (`derniere_intervention_bt`, `derniere_intervention_date`).
- **الاختبارات المُثبتة:**
  - `src/tests/unit/Round6FsmAndMonthlyReport.test.ts`
  - `src/tests/unit/ThreeCriticalPaths.test.ts` (المساران الخامس والسادس: `FIX-1` و `FIX-3`)

---

## 9. دستور ترابط الأصول وقوائم المكونات والصيانة (`P0–P5 Core — Asset, BOM & Maintenance Nexus` / `ADR-09`)

> **توحيد المرجعية الاصطلاحية:** يُعتمد المسمى الهندسي **`P0–P5`** كمرجع وحيد للنواة المنجزة الخاصة بفصل أدوار المستودع والمخزون وربط القوالب (`Blueprints`) بالصيانة الوقائية والتصحيحية (وتُعد التسمية التاريخية `Phase P7` / `P7.1–P7.4` مجرد غلاف مرادف لنفس الحزمة المُثبتة في `src/tests/unit/Phase7AssetBomNexus.test.ts`).

| البند | الضمان التصميمي المُنفَّذ | المراجع البرمجية في المستودع |
|---|---|---|
| **P0 — صدق الخصم المخزني (`Consumable PDR Only`)** | قوائم استهلاك قطع الغيار في الصيانة الوقائية والتصحيحية تسحب حصرياً من مخزون قطع الغيار الاستهلاكية (`stockItems` / `rawStock` المحكوم بـ `IncrementalStockIndex`) وتستبعد بشكل قاطع الأعضاء الدوارة (`COMPONENT` / `COMPOSANT`) والأجزاء الهيكلية (`PART` / `PARTIE` / `id_warehouse_item`) لمنع الخصم الكاذب. | `buildConsumablePdrInventory` في `src/core/domain/StockItem.ts` (ومُصدَّرة عبر `src/core/domain/index.ts` و `TabMainView.tsx`) + حارس الحركة في `src/presentation/pages/preventive/PreventiveView.tsx` |
| **P1 — الهوية المرجعية للعضو في الوقائي (`id_composant` & `id_part`)** | تدعم المهام الوقائية (`PreventiveTask`) وسجلات التنفيذ المؤرخة (`PreventiveExecutionRecord`) المفاتيح المرجعية `id_composant` / `nom_composant` و `id_part` / `nom_part` إلى جانب النص `composant`، وتظهر تنفيذات الوقائي والتصحيحي والإرساليات الخارجية موحّدة في **بطاقة الحياة (`Carnet de Vie & Historique`)** داخل المستودع (`EntrepotView.tsx`). | `src/types/preventive.ts`, `src/application/services/preventive/ExecutionService.ts`, `src/application/services/preventive/TaskService.ts`, `src/application/services/preventive/PlanService.ts`, `src/presentation/pages/warehouse/EntrepotView.tsx` |
| **P2 — الترشيح الذكي لقطع الغيار (`Smart BOM PDR Ranking`)** | تُرتَّب قطع الغيار في نوافذ التحقق الوقائي (`TabMainView`) والتدخل المباشر (`InterventionLiveTab`) وطلبات التدخل (`DemandesInterventionTab`) على ثلاث درجات دون حجب باقي المخزن: **(1)** قطع مرتبطة بالعضو أو المهمة (`bomPriority = 1` ★)، **(2)** قطع مرتبطة بقالب الآلة `Blueprint` (`bomPriority = 2` ★)، **(3)** باقي مخزن `PDR` العام (`bomPriority = 3`). | `rankStockItemsByMachineBom` في `src/core/domain/Blueprint.ts` |
| **P3 — توطين الأعطال بالأجزاء الهيكلية (`Part as Structural Localization`)** | يُعامَل `Part` كموقع عطل هيكلي (`Localization`) بلا خصم كمي، ويُحفظ عبر كامل المسار (`DI` ← `InterventionLiveTab` ← `ClotureRapportsTab` ← `useGmaoStore`) ويُغذّي جدول **Pareto للأعضاء ومواقع الأعطال (`Organes & Pièces`)** في تحليلات الصيانة التصحيحية. | `src/domain/corrective/entities/CorrectiveIntervention.ts`, `src/store/useGmaoStore.ts`, `src/presentation/pages/corrective/InterventionLiveTab.tsx`, `src/presentation/pages/corrective/ClotureRapportsTab.tsx`, `src/presentation/pages/corrective/AnalyseCorrectiveTab.tsx` |
| **P4 & P5 — BOM شبه الهرمي ووراثة القالب (`Semi-Hierarchical BOM & Blueprint Inheritance`)** | يدعم جدول `pdr_theoriques` في `Blueprint` الحقل الاختياري `parent_component_key` (أو `parent_component_code`) لربط القطعة الاستهلاكية بعضو أب داخل القالب. وعند تطبيق القالب (`applyBlueprintPlanToActiveMachines`)، يرث البند الوقائي قائمة `pdr_requises` ويرتبط تلقائياً بمعرف العضو الفعلي المركّب على الآلة (`id_composant` / `id_part`) من `warehouseItems`. | `applyBlueprintPlanToActiveMachines` في `src/core/domain/Blueprint.ts`, `src/hooks/useAppEntityActions.ts`, `src/presentation/pages/machines/BlueprintMachineView.tsx`, `src/application/services/PreventiveService.ts` |

---

---

## 10. حوكمة مركز الاعتماد وفصل السلطات (`Maker-Checker Cockpit — VAL-1..VAL-5`)

- **القدرة التصميمية:** إقامة محطة فصل صارمة بين إدخال الفني الميداني («تصريح أولي / Field Claim») واعتماد الإدارة («حقيقة مخزنية ومالية رسمية»). لا يصبح أي إدخال حرّ للقطع أو التكاليف حقيقة رسمية حتى يمر بمركز الاعتماد (`ValidationCenterView.tsx`).
- **المراجع البرمجية:**
  - لوحة تحكم الاعتماد: `src/presentation/pages/validation/ValidationCenterView.tsx`.
  - منطق الحوكمة في المتجر: `src/store/useGmaoStore.ts` (`handleSubmitInterventionForValidation`, `handleReviewInterventionValidation`, `handleReviewPreventiveExecutionValidation`, `handleReviewSortieDemandValidation`).
  - شارات الحالة المعتمدة: `src/presentation/components/common/ValidationStatusBadge.tsx`.
- **الضمانات المنجزة والمُثبتة:**
  1. **صون التصريح الأصلي (`Preservation of pieces_claimed`):** عند تعديل القطع من قبل المسؤول أثناء الاعتماد، تُحفظ القطع المصرح بها أصلاً من قِبل التقني في حقل `pieces_claimed` دون ضياع، بينما تُعتمد القطع المعدلة فعلياً في `pieces_utilisees` مع ختم الشارة `VALIDATED_WITH_EDITS`.
  2. **فصل طبيعة التدخل (`Intervention Nature`):** التمييز الصريح بين الاستبدال والتصليح والتنظيف (`REPLACE`, `REPAIR`, `CLEAN`, `ADJUST`, `INSPECT`). تصليح القطعة أو تنظيفها لا يخصم قطعاً جديدة من المخزن، منعاً للخصم المخزني الكاذب.
  3. **دورة التوضيح والرفض الرسمي (`NEEDS_CLARIFICATION & REJECTED`):** إرجاع التكليف للفني مع تعليق توضيحي محدد دون أن يختفي السجل أو يُخصم مخزنياً، أو رفضه رسمياً مع سبب مكتوب.
  4. **مؤشرات القيادة المباشرة (`Cockpit KPI Cards`):** 4 بطاقات تفاعلية أعلى الصفحة توضح المعلق (`PENDING_VALIDATION`) مفصلاً (BT / وقائي / طلبيات صرف)، بانتظار التوضيح (`NEEDS_CLARIFICATION`)، والمرفوض اليوم.
- **الاختبارات المُثبتة:**
  - `src/tests/ValidationGovernance.test.ts` (7 اختبارات حوكمة ناجحة بنسبة 100%).

---

## 11. الرقابة المالية والميزانيات التشغيلية الموزعة (`Financial Budgeting & Operational Cost Control — FIN-P0..FIN-P2`)

- **القدرة التصميمية:** تحويل الرقابة المالية من مجرد ملخص سنوي جامد إلى ميزانية تشغيلية حية موزعة عبر السنة المالية (`P2-1 Temporal Budget Model`)، مع رصد معدلات الحرق المالي والتجاوزات لكل ماكينة وربطها المباشر بسجل التدقيق.
- **المراجع البرمجية:**
  - نموذج الميزانية: `src/types/FinancialBudget.ts`.
  - محرك الحسابات المالية: `src/application/services/finance/FinancialCalculationService.ts`.
  - بوابة الحفظ والاسترجاع: `src/application/DataGateway.ts` (`saveFinancialBudgets`).
  - لوحة التحكم المالية: `src/presentation/pages/finance/FinanceView.tsx`.
- **الضمانات المنجزة والمُثبتة:**
  1. **توزيع الميزانية على 4 بنود مستقلة:** الوقائي (`Preventive`)، التصحيحي (`Corrective`)، الخدمات الخارجية والبوبيناج (`External`)، وقطع الغيار (`Spares Stock`)، موزعة على 12 شهراً و4 أرباع سنوية.
  2. **إنذارات الحرق المالي التراكمي (`Burn-Rate Alerts`):** حساب نسبة الاستهلاك مقابل الوقت المنقضي من السنة ومقارنتها التلقائية؛ إظهار شارات الأمان (`CONFORME`)، التحذير (`ATTENTION` عند اقتراب الاستهلاك من 90%)، والتجاوز (`DEPASSEMENT` باللون الأحمر).
  3. **تجميع التكلفة لكل آلة مع الرابط المباشر:** جدول توزيع التكاليف الفعلي لكل ماكينة مع زر انتقال فوري لبطاقة الآلة في سجل الأصول (`Parc Machines`).
  4. **سجل تدقيق خفيف لتعديلات الميزانية (`budget_audit_log`):** توثيق كل عملية تعديل للميزانية بالتاريخ والقيم السابقة والجديدة والمسؤول، مع استمرار صمود حالة الصفر/الفراغ (`Zero Silent Seed Invariant`).

---

## 12. الصيانة الوقائية بالعدادات وساعات التشغيل (`Meter & Counter-based Maintenance — Horomètres / Cycles / Km`)

- **القدرة التصميمية:** تفعيل الصيانة الوقائية الشرطية المرتبطة بجهد التشغيل الحقيقي للآلات الصناعية (`Horomètres`, `Cycles de production`, `Kilométrage`)، تماشياً مع المعيار الدولي ISO 14224، دون الاقتصار على التقويم الزمني.
- **المراجع البرمجية:**
  - نموذج العدادات: `src/types/meter.ts`.
  - محرك حساب العتبات والتقييم: `src/application/services/meter/MeterService.ts`.
  - محطة متابعة العدادات: `src/presentation/pages/preventive/components/PreventiveMetersView.tsx`.
  - مفتاح التخزين القياسي: `STORAGE_KEYS.METER_READINGS` = `'gmao_meter_readings_v1'`.
- **الضمانات المنجزة والمُثبتة:**
  1. **نمط الإطلاق الثلاثي (`Triple Trigger Engine`):**
     - `CALENDRIER`: تقويمي اعتيادي.
     - `COMPTEUR`: شرطي مرتبط ببلوغ عتبة العداد المحددة (`compteur_prochain_declenchement`).
     - `HYBRIDE`: المعيار المزدوج («الأجل الأسبق» / *Whichever comes first* مثل: 6 أشهر أو 500 ساعة).
  2. **تقييم الحالة الحركي (`Dynamic Threshold Status`):**
     - `OK`: القراءة الحالية أقل من عتبة الإنذار.
     - `WARNING`: القراءة تدخل في هامش الـ 10% الاستباقي قبل موعد الصيانة (`Alerte Seuil Imminent`).
     - `OVERDUE`: القراءة تتجاوز عتبة الإطلاق (`Seuil dépassé`).
  3. **جولة القراءة السريعة للأتيليه (`Tournée de Relevé Rapide`):** نافذة جماعية تتيح للفني إدخال قراءات عدادات خطوط الإنتاج كاملة في مسار واحد مع حساب تلقائي للفوارق ($\Delta$).
  4. **الترحيل التلقائي للعتبة القادمة:** تقديم العتبة القادمة آلياً عند إنجاز وتأكيد المهمة بمقدار الفاصل التشغيلي (`compteur_seuil_intervalle`).
  5. **الدمج مع سجل الأصول (`Parc Machines`):** إظهار وتعديل العداد ووحدته الافتراضية داخل بطاقة الآلة في `MachinesRegisteredView.tsx`.
- **الاختبارات المُثبتة:**
  - `src/tests/unit/MeterMaintenance.test.ts` (8 اختبارات ناجحة 100%).

---

## 13. السجل الفني الشامل للآلة 360° (`Dossier Technique Machine 360° / Passeport Digital`)

- **القدرة الهندسية:** توفير رؤية مركزية موحدة لكل أصل صناعي مسجل في النظام عبر بطاقة جواز السفر الفني الشاملة (`MachinePassport360Modal.tsx` و `MachinesRegisteredView.tsx`):
  1. **المواصفات الفنية وبطاقة الهوية:** الكود، المنطقة، خط الإنتاج، النمرة التسلسلية، الموديل، الصانع، وتاريخ التشغيل.
  2. **مؤشرات الصحة والاعتمادية (12 شهراً):** تقييم الصحة العام (`Health Score / 100`)، وتكلفة الملكية الشاملة للآلة ($\text{TCO} = \text{Correctif PDR} + \text{Préventif} + \text{Bobinage Externe}$)، وساعات التوقف التراكمية ($\text{Downtime Hours}$).
  3. **كشف الأعطال المتكررة للمكونات (`Recurrent Organ Failure BER Alerts`):** تنبيه آلي عند تكرار تعطل عضو محدد 3 مرات أو أكثر خلال 60 أو 365 يوماً مع توصية الصيانة الوقائية أو الاستبدال.
  4. **سجل العدادات وساعات التشغيل المباشر:** عرض العداد الحالي وتاريخ القراءات والفوارق التراكمية.
  5. **السجل التاريخي المزدوج الموحد:** استعراض متزامن لجميع أوامر العمل التصحيحية السابقة (`BT/DI`) والزيارات الوقائية المنفذة للمعدة وتكلفتها وفنييها.
- **المراجع البرمجية:**
  - واجهة العرض الشاملة: `src/presentation/pages/machines/components/MachinePassport360Modal.tsx`.
  - محرك الحسابات المجرد: `src/application/services/MachineHealthPassportService.ts`.
  - زر الإجراء المباشر في الجداول: `MachinesRegisteredView.tsx`.

---

## 14. محرك إعادة التموين التلقائي وأوامر الشراء (`Automated Replenishment & Purchase Orders Engine`)

- **القدرة الهندسية:** سد الفجوة بين نفاد المخزون وإصدار طلبيات التوريد عبر محرك مشتريات مؤتمت بالكامل متكامل مع محرك المخزون الأساسي (`IncrementalStockIndex`):
  1. **رصد العجز ونقاط إعادة الطلب الآلية:** فحص حتمي لجميع الأصناف التي بلغت أو تجاوزت هبوطاً حد الأمان أو الحد الأدنى (`stockActuel <= seuilMin`).
  2. **حساب كمية الطلب الاقتصادية المقترحة:** توليد فوري للكمية المقترحة $\text{Quantité Suggérée} = \max(1, \text{seuilMin} \times 2 - \text{stockActuel})$ مع تقدير التكلفة الإجمالية بالدرهم.
  3. **دورة حياة منضبطة لأوامر الشراء (`ReplenishmentOrder FSM`):**
     $$\text{BROUILLON (مسودة)} \longrightarrow \text{COMMANDE (مُرسل للمورد)} \longrightarrow \text{RECEPTION\_PARTIELLE} \longrightarrow \text{REÇU\_CONFORME} \quad (\text{أو } \text{ANNULE})$$
  4. **الاستلام المباشر والتحويل الآلي للمخزن (حفظ معادلة المخزون دون ازدواجية):**
     عند تسجيل استلام الشحنة وإدخال رقم إشعار الاستلام (`Bon de Réception - BR`):
     - يُولد النظام تلقائياً حركة دخول مخزن: `type: 'Entrée'`, `action_id: 'reapprovisionnement'`.
     - يستجيب محرك `IncrementalStockIndex` فورياً لتحديث الرصيد الفعلي دون أي خرق لمعادلة `stockActuel = stockInitial + entrées - sorties`.
     - تحديث دوري وحتمي لحالة بنود الطلبية دون الحاجة لإدخال يدوي منفصل في شاشة الحركات.
- **المراجع البرمجية:**
  - نماذج البيانات: `src/types/replenishment.ts`.
  - مفتاح التخزين الكانونيكال: `STORAGE_KEYS.REPLENISHMENT_ORDERS = 'gmao_replenishment_orders_v1'`.
  - بوابة التخزين والتفريغ: `DataGateway.saveReplenishmentOrders` و `DataGateway.clearAllForRealFactory`.
  - واجهة مركز التموين: `src/presentation/pages/stock/components/StockReplenishmentModal.tsx` و `StockView.tsx`.
- **الاختبارات المُثبتة:**
  - `src/tests/unit/MachinePassportAndReplenishment.test.ts` (3 اختبارات حاسمة وناجحة 100%).
  - `src/tests/unit/GapClosureConstitution.test.ts` (اختبارات حراسة سقف الاستلام `remainingNeeded` ومنع الاستلام المزدوج).

---

## 15. سجل التدقيق المؤسسي غير القابل للطمس (`Institutional Append-Only Audit Ledger — AUDIT-LEDGER-P0`)

- **القدرة الهندسية:** توثيق مركزي غير قابل للتعديل أو الحذف (`Append-Only`) لكافة العمليات الحرجة في المصنع، يسجل الحالة قبل وبعد (`before / after`) مع هوية الفاعل ودوره الوظيفي والطابع الزمني الدقيق.
- **المراجع البرمجية:**
  - عقد البيانات: `src/types/audit.ts` (`AuditEvent`, `AuditActionType`, `AuditEntityType`).
  - خدمة التدقيق: `src/application/services/audit/AuditService.ts`.
  - مفتاح التخزين القياسي: `STORAGE_KEYS.AUDIT_EVENTS = 'gmao_audit_events_v1'`.
  - واجهة الاستعراض والفلترة والتصدير: `src/presentation/pages/settings/components/SettingsAuditTrailSection.tsx`.
- **النقاط الإلزامية الموثقة تلقائياً (`Before / After Snapshots`):**
  1. تعديل الرصيد الافتتاحي (`stockInitial`) أو السعر الوحدوي (`prix_unitaire`) أو الحد الأدنى (`seuil`) لمقال مخزني (`STOCK_INITIAL_CHANGED`, `STOCK_PRICE_CHANGED`).
  2. أرشفة أو استعادة آلة مسجلة (`MACHINE_ARCHIVED`, `MACHINE_RESTORED`).
  3. قرارات مركز الاعتماد `Maker-Checker` (`VALIDATION_APPROVED`, `VALIDATION_REJECTED`, `VALIDATION_CLARIFICATION`).
  4. دورة حياة أوامر الشراء والتموين (`PO_CREATED`, `PO_RECEIVED`, `PO_CANCELLED`).
  5. تعديلات الميزانيات المالية السنوية والشهرية (`BUDGET_UPDATED`).
- **الاختبارات المُثبتة:**
  - `src/tests/unit/GapClosureConstitution.test.ts`.

---

## 16. الفلسفة الثلاثية للأصول والـ `Blueprint` والتجميع التشغيلي للخطوط (`3-Tier Asset, Blueprint & Line Rollup`)

- **القدرة الهندسية:** فصل معماري صارم بين المستويات الثلاثة للأصول الصناعية مع دعم التجميع التشغيلي الاختياري لخطوط الإنتاج دون تحويل النظام إلى شجرة معقدة تخلط الجغرافيا بالمكونات:
  1. **المستوى الأول (`Family & Template`):** التصنيف القياسي والمواصفات العامة للطراز.
  2. **المستوى الثاني (`Machine Registered`):** الآلة الفيزيائية المسجلة في الورشة، وهي **المالك الحصري** للمنطقة الجغرافية (`Zone`)، الفني المسؤول (`Technician`)، العداد الحي (`compteur_actuel`)، والمكونات والأجزاء المركبة فعلياً (`machineElementsLedger`).
  3. **المستوى الثالث (`Blueprint`):** البصمة المعرفية الافتراضية التي تتراكم فيها الخبرة الهندسية (`BOM` النظري، خطط الوقائي، الأعطال الشائعة) مع كل تدخل، ولا تمتلك أبداً منطقة أو فنياً.
  4. **التجميع التشغيلي للخطوط (`Rôle Opérationnel: MACHINE | LINE`):** إمكانية ربط آلة بخط إنتاج أو آلة أم (`parent_id`) عبر `src/utils/assetHierarchy.ts` مع منع الحلقات الدائرية (`Cycle Detection`)، وفصل الأبناء تلقائياً عند أرشفة الخط الأب (`detachChildrenOnParentArchive`)، وتجميع مؤشرات التوقف والتكلفة للخط (`computeBranchRollupMetrics`) مع احتفاظ كل آلة بمنطقتها وقالبها ومخططها المستقل.
- **الاختبارات المُثبتة:**
  - `src/tests/unit/Phase7AssetBomNexus.test.ts` و `src/tests/unit/GapClosureConstitution.test.ts`.

---

## 17. سجل التحقق الآلي (`Automated Verification Matrix`)

| المجال الهندسي | القدرة الموثّقة | ملف الاختبار الآلي (`Vitest`) |
|---|---|---|
| **SSOT والتفريغ** | ثبات التفريغ (`clearAllForRealFactory`)، تطهير المفاتيح القديمة، وعدم عودة البيانات بعد `F5` | `src/tests/unit/PreventiveClearPersistence.test.ts` |
| **المسارات الحرجة السبعة** | 1) معادلة المخزون، 2) ثبات التفريغ الشامل، 3) عزل الآلات المؤرشفة، 4) منع الحقن التلقائي للبذور، 5) الإغلاق الذري لأوامر العمل (`BT`) وحراسة `EN_ATTENTE_PDR`، 6) الصرف المتعدد لقطع الغيار (`Multi-PDR`) وتحديث حالة المكون، 7) الجسر التنبؤي (`Correctif → Préventif`) ومزامنة عداد ساعات الآلة | `src/tests/unit/ThreeCriticalPaths.test.ts` |
| **ترابط البذور ومحرك المخزون** | توحيد `IncrementalStockIndex` و `StockCalculationService` وتطابق الرصيد 100% مع كشف `RUPTURE` و `ALERTE` | `src/tests/unit/StockMovementsCorrectiveSeeds.test.ts` |
| **الذاكرة الزمنية والتقارير** | `ExecutionService.recordExecution`، تحديث الاستحقاق، فلاتر الفترات، وحساب التقرير الشهري | `src/tests/unit/Phase1FactoryMemory.test.ts` |
| **التزامن والتدقيق (الخادم)** | كشف تعارض الإصدارات (`SERVER_NEWER`)، معالجة `HTTP 409 Conflict`، وسجل التدقيق `GET /api/gmao/audit` | `src/tests/unit/Round4ServerSyncAndConcurrency.test.ts` |
| **الأمن والصلاحيات (RBAC)** | مصفوفة صلاحيات `AuthorizationService`، منع `VIEWER` من الدفع، وفحص `x-gmao-role` و `x-gmao-api-token` | `src/tests/unit/Round5RbacAndSecurity.test.ts` |
| **آلة الحالة والاعتمادية** | حراسة انتقالات `WorkOrderStateMachine`، حساب `MTTR / MTBF / OEE`، والمقارنة الشهرية (`MoM`) | `src/tests/unit/Round6FsmAndMonthlyReport.test.ts` |
| **معمارية LAN وتفكيك الإعدادات** | أوضاع `HOST / LAN_CLIENT`، مصفوفة QR الحتمية `21x21`، مسارات `/api/network/info` و `/api/gmao/events`، وتفكيك `SettingsView.tsx` | `src/tests/unit/Round7LanArchitectureAndRefactoring.test.ts` |
| **دستور ترابط الأصول و BOM (`P0–P5`)** | عزل مخزون `PDR` الاستهلاكي (`P0`)، انتشار `id_composant / id_part` إلى سجلات التنفيذ الوقائي (`P1`)، ترتيب `BOM` الذكي (`P2`)، توطين `Part` في التصحيحي (`P3`)، ووراثة `parent_component_key` و `pdr_requises` من القالب (`P4/P5`) | `src/tests/unit/Phase7AssetBomNexus.test.ts` |
| **مركز الاعتماد وفصل السلطات** | حماية الصرف المخزني للفنيين، حفظ `pieces_claimed`، دورة التوضيح والرفض، ومسارات Maker-Checker | `src/tests/ValidationGovernance.test.ts` |
| **الصيانة بالعدادات وساعات التشغيل** | رتابة قراءات العدادات، حساب الفوارق التراكمية، إنذارات الاقتراب من السقف، وتقييم المهام الهجينة | `src/tests/unit/MeterMaintenance.test.ts` |
| **السجل الفني 360° ومحرك التموين** | حساب TCO ومؤشرات صحة الآلة، حراسة دورة أوامر الشراء، والتوليد التلقائي لحركات Entrée المخزنية | `src/tests/unit/MachinePassportAndReplenishment.test.ts` |
| **دستور إغلاق الفجوات (`Batch A–E`)** | سجل التدقيق المؤسسي `AUDIT_EVENTS`، التجميع التشغيلي للخطوط `MACHINE \| LINE` ومنع الحلقات واستقلالية المنطقة/الـ `Blueprint`، حراسة العدادات وأوامر الشراء وRBAC | `src/tests/unit/GapClosureConstitution.test.ts` |
| **هرم PDR الثلاثي واستيراد Excel (`CATALOG-GROUP-P1`)** | هرم `Group ➔ Type ➔ SKU`، التعطيل الآمن دون حذف يتيم، واستيراد/تصدير Excel من 3 أوراق (`PDR_GROUPS`, `PDR_TYPES`, `PDR_ITEMS`) بوضعي `MERGE` و`REPLACE_CATALOG` | `src/__tests__/pdrHierarchy.test.ts` |
| **وسوم السياسة المادية (`POLICY-TAGS-P1`)** | وراثة وتخصيص `MaterialPolicyTag` (`PDR_MAGASIN`, `FABRICABLE_ATELIER`, `REPARABLE_ATELIER`, `SOUS_TRAITABLE`, `CONSOMMABLE_CRITIQUE`) | `src/__tests__/policyTags.test.ts` |
| **جسر الورشة الميكانيكية وطلبات الاحتياج التصحيحية** | أوامر التصنيع والتجليخ (`BR / RECT` في `workshopOrderService.ts`)، طلبات الاحتياج (`NeedRequest` في `needRequestService.ts`)، ومنع الإغلاق المبكر لأمر العمل (`BT`) | `src/__tests__/correctiveAtelierBridge.test.ts`<br>`src/__tests__/correctiveNeedHandoff.test.ts` |
| **عزل معدات النظام العام (`SYSTEM_GENERAL`)** | فصل آلات الإنتاج (`PRODUCTION`) عن معدات المرافق (`SYSTEM_GENERAL`) ومنع إضافة عناصر BOM إنتاجية لمعدات النظام العام | `src/__tests__/systemGeneralMachines.test.ts` |
| **التشفير الأصيل وأمن الجلسات والخزنة (`Native Crypto`)** | محرك `nativeCrypto.ts` (`SHA-256`, `HMAC-SHA256`, `PBKDF2-HMAC-SHA256`, `NC1:` CTR-HMAC) بدون اعتماديات خارجية، وتشفير `localStorage` / `sessionStorage` والخزنة `AES-256-GCM` | `src/tests/unit/SecurityAndProtection.test.tsx`<br>`src/tests/unit/securityBootstrapP0.test.ts` |
| **المعمارية وأداء العرض** | التصفح الافتراضي 60fps لـ 1,000 سجل دون إجهاد المتصفح (`GmaoIndustrialDataGrid`) | `src/tests/unit/VirtualScrolling.test.tsx` |
| **أوضاع التشغيل (`TEAM_FULL` / `SOLO_EXPERT` / `SOLO_LIGHT`)** | التبديل العكسي بدون فقدان بيانات، إسقاط التنقل المعياري، حراسة `SOLO_DIRECT` المحصورة بـ `ADMIN` مع وسم `AUDIT_EVENTS`، ربط BOM مباشر للطبقة الثانية دون اشتراط `Blueprint`، وقفل `SOLO_LIGHT` قيد التصميم | `src/tests/unit/WorkspaceProfileSoloExpert.test.tsx` |
| **المعايير الصناعية — الموجة 1 (`ISO 14224`)** | ترميز الأعطال رباعي المحاور، التصفية الشلالية حسب ملف AMDEC، الأكواد المخصصة (`ISO14224_CUSTOM_CODES` + `ALLOWED_ENTITIES` 46 كياناً)، و`Pareto` الأسباب الجذرية | `src/tests/unit/Iso14224FailureCatalog.test.ts` |
| **المعايير الصناعية — الموجة 2 (`EN 13306` + `CompTemplate`)** | تطبيع `SYSTEMATIC \| CBM` و`iso_activity_code`، وراثة `default_pm_tasks` عند التركيب/التبديل مع المتغيرات الديناميكية، `Master Update` محمي بـ `RBAC`، ودورية `Bimestriel (2M)` | `src/tests/unit/ComponentTemplateInheritance.test.ts` |
| **المعايير الصناعية — الموجة 3 (`IEC 81346` + `Atomic Swap`)** | الأنظمة الفرعية `SYS-CTRL/PWR/MECH/UTIL`، وسم الموقع الوظيفي `Functional Location Tag`، والتبديل الذري `AssetSwapService` دون لمس `rawStock` مع `AUDIT_EVENTS` | `src/tests/unit/AssetSwapAndFunctionalTag.test.ts` |
| **المعايير الصناعية — الموجة 4 (`MTBF ➔ PM` / `ABC` / `ISO 22745`)** | حساب `0.8 × MTBF ➔ PM` (`1S..6M` بما فيها `2M`)، اقتراحات ترقية الحرجية `ABC` (`B/C ➔ A`)، ومولد التسمية `Noun-Modifier` وكاشف التكرار `findSimilarStockItems` | `src/tests/unit/ClosedLoopReliabilityAndMdm.test.ts` |
| **الاستيراد الموحد (`Type A` JSON / `.xlsx`) ومجلد القرص (`GMAO_Data/`)** | القوالب السبع الرسمية `Type A` (بما فيها حقول الموجتين 2 و3 في `PM_CATALOG` و`ENTREPOT_BOM`)، حظر `Type B`، ومجلد `GMAO_Data/` (29 ملف JSON + `ZIP CRC-32` + `financialBudgetsByYear` / `exchangeRates` / `iso14224CustomCodes`) | `src/tests/unit/UnifiedImportPipeline.test.ts`<br>`src/tests/unit/FolderStoreEngine.test.ts` |
| **محرك النزاهة ومكافحة التحايل على المؤشرات (`Anti-Gaming KPI Engine`)** | أزواج المؤشرات المضادة (`MTTR↔FTFR 14j`, `MTBF↔Ghost PDR ±2j`, `Taux PM↔PM Yield`, `Backlog↔Weeks & MLD EN 13306 & Aging`)، قواعد كشف التناقضات الـ 7، والاتجاهات المتدحرجة `6M/12M` (مصنع وآلة) | `src/tests/unit/antiGamingKpiEngine.test.ts` |
| **حزمة التميز التشغيلي — الحزمة الأولى (`Batch 1 Operational Excellence`)** | لوحة ملاحظات الورشة (`ATELIER_NOTES`)، خريطة مناطق المخزون والمخزون الراكد و5 حالات منع الطلب المزدوج، مخطط المصنع التفاعلي 2D (`PLANT_LAYOUT_2D`)، دفتر تسليم الورديات (`SHIFT_HANDOVERS`)، خزنة الوثائق `PDF Vault` (`MACHINE_DOCUMENTS` بـ `IDB_ONLY`)، تصنيف `Amélioratif EN 13306`، و`Sparklines 6M` | `src/tests/unit/batch1OperationalExcellence.test.ts` |
| **حزمة الامتثال الصناعي والحوكمة — الحزمة الثانية (`Batch 2 Compliance & Governance`)** | سجل الفحوصات التنظيمية (`REGULATORY_CONTROLS` + تحفظات ➔ `DI`)، سجل الموردين وعقود الـ `SLA` (`SUPPLIER_CONTRACTS`)، رادار ضمان الآلات، تأهيلات الفنيين (`TECHNICIAN_HABILITATIONS`)، تفكيك `MWT vs MTTR (EN 13306)`، وحساب العبء الوقائي السنوي والـ `ETP` | `src/tests/unit/batch2ComplianceGovernance.test.ts` |
| **وضع المنسّق المركزي والإسناد المزدوج وجسر الـ LAN (`Central Coordinator Phases 1–5`)** | فصل سجل الفنيين الميداني عن حسابات `RBAC`، وضع `CENTRAL_COORDINATOR` (`COORDINATOR_DIRECT`)، الإسناد المزدوج (`recorded_by` ≠ `executed_by` + `co_executors`)، حارس `HSE`، نافذة `ShiftRapidEntryModal` (`Saisie Poste`)، وواجهة `LAN Field-Ledger API` المحمية بـ `Idempotency` و`Maker-Checker` | `src/tests/unit/Phase1RbacAndFieldRosterSeparation.test.tsx`<br>`src/tests/unit/Phase2CentralCoordinator.test.tsx`<br>`src/tests/unit/Phase3DualAttributionAndProxy.test.tsx`<br>`src/tests/unit/Phase4ShiftRapidEntry.test.tsx`<br>`src/tests/unit/Phase5LanFieldLedgerApi.test.ts` |
| **التطوير الصناعي — الموجة الأولى (`Wave 1 — PO Auto-Unblock, Warranty Guard, Production Loss, Stream & WebP Media API`)** | فك حجز أوامر العمل (`EN_ATTENTE_PDR ➔ BT_PLANIFIE`) تلقائياً عند استلام `PO`، تنبيه الضمان والعقود المباشر (`WarrantyGuardBanner`)، كلفة توقف الإنتاج (`productionLossCost`) بالتقرير الشهري، الخط الزمني التفاعلي وخزنة صور `WebP` في `IndexedDB`، وأمن مسارات `/api/gmao/media` | `src/tests/unit/Wave1IndustrialCapabilities.test.tsx`<br>`src/tests/unit/Wave1MediaLanApi.test.ts` |
| **التطوير الصناعي — الموجتان الثانية والثالثة (`Wave 2 & Wave 3`)** | قوائم الفحص الوقائي المهيكلة (`Gammes de Contrôle` + `Auto-DI`)، موازن الحمولة والسعة مع حارس `HSE`، الجرد الدوري `ABC` ومؤشر `IRA %`، مراقب `SLA` والتصعيد العلاجي، التنبؤ الديناميكي `MRP / DoC / ROP`، وبطاقة أداء الموردين `Vendor OTIF Scorecard` | `src/tests/unit/Wave2IndustrialCapabilities.test.tsx`<br>`src/tests/unit/Wave3IndustrialCapabilities.test.tsx` |
| **التطوير الصناعي — الموجة الرابعة (`Wave 4 — RCM, CBM OLS, PM Kitting, Energy SEC`)** | مصفوفة مخاطر `RCM` (`RPN`)، الانحدار الخطي `CBM OLS` للتنبؤ بالحد الأحمر، حزم القطع الوقائية `PM Job Kitting` لاستشراف 7 أيام، ومراقبة كفاءة الطاقة النوعية `SEC` | `src/tests/unit/Wave4AdvancedCapabilities.test.ts` |
| **المعالجة الخلفية (`Web Workers`), `Outbox`, `mDNS` والاستيراد المتدفق** | تشغيل Excel/ZIP/JSON في عامل خلفي مع مهلة `30s`، صندوق الصادر `opId + baseRev + Backoff/Jitter`، مستجيب `mDNS` الاختياري `UDP 5353`، والاستيراد المتدفق المرحلي عبر `SQLite Staging` | `src/tests/unit/Step1WorkersAndOutbox.test.ts`<br>`src/tests/unit/MdnsAndStreamingImport.test.ts` |
| **محركات الـ APM المتقدمة الخمسة (`Next-Gen APM/EAM Pure-TS Engines`)** | موثوقية **Weibull** (برنارد + Lanczos Gamma + احتمال الفشل الشرطي)، جدولة **Simulated Annealing** المقيدة بالمهارات والسعة والتجهيز والنوافذ، بيان **IEC 81346 DAG** (`LOTO Blast Radius` + `LCA`)، نواة **CRDT** (`HLC` + `LWW-Map` + `PN-Counter` + حارس `Maker-Checker` بإثباتات `fast-check`)، ومحاكاة **Monte Carlo ISO 55000** (`EAC`, `P95 VaR`, سنة الاستبدال المثلى) وربطها بالواجهات الحية | `src/tests/unit/AdvancedEngineeringEngines.test.ts`<br>`src/tests/unit/ApmIntelligenceAdapter.test.ts`<br>`src/tests/unit/FinanceGroupHardening.test.tsx` |
| **محركات هندسة البرهان القابل للتدقيق (`Zero-Trust & Verifiable Engineering`)** | صندوق الزجاج الحسابي (`ExplainableMathProofEngine` + معادلات Excel EN/FR وتصدير `.xlsx` حي)، سلسلة التجزئة التشفيرية (`CryptographicAuditChain` SHA-256 + JSON قانوني)، التشخيص الذاتي وشهادة `CERT-NEXUS` (`INV_01..04`)، التحقق الميداني ضد التوقيع الصوري (`PhysicalPresenceVerifier` HMAC-SHA256 QR + كاميرا حية + كشف تدوير الصور)، والخزنة السيادية المستقلة دون اتصال (`AutonomousHtmlVaultGenerator` مقاومة لـ XSS) | `src/tests/unit/ZeroTrustVerificationEngines.test.ts` |

---

## 17b. أوضاع التشغيل وملف مساحة العمل (`Workspace Operating Modes`)

- **المرجع المعماري:** [`docs/WORKSPACE_MODES.md`](./docs/WORKSPACE_MODES.md) و `src/core/workspace/workspaceProfile.ts` (`STORAGE_KEYS.WORKSPACE_PROFILE` + مزامنة `GMAO_Data/config/system_flags.json`).
- **الأوضاع الأربعة:**
  1. **`TEAM_FULL` (الوضع الكامل للفريق — افتراضي ونشط):** حوكمة `TEAM_MAKER_CHECKER` الكاملة مع إظهار كافة الوحدات (المالية، المخزون، المخططات المعرفية، وإدارة الفريق).
  2. **`CENTRAL_COORDINATOR` (وضع المنسّق المركزي — نشط وقابل للتبديل):** مخصّص للمصانع التي يدير فيها منسّق صيانة واحد (`RESPONSABLE_MAINTENANCE` دون صلاحيات `ADMIN`) التسجيل اليومي بالنيابة عن فنيي الميدان تحت حوكمة `COORDINATOR_DIRECT` الموثّقة في `AUDIT_EVENTS` (`COORDINATOR_DIRECT_EXECUTION`)، مع إبقاء الحسابات و`replaceAll` والعملات محصورة بـ `ADMIN` فقط.
  3. **`SOLO_EXPERT` (وضع الخبير الميداني المستقل — نشط وقابل للتبديل الفوري):** إسقاط تنقل يركّز على الصيانة الميدانية (الآلات والـ BOM المباشر دون اشتراط `Blueprint`، الوقائي، التصحيحي الكامل مع الورشة والاحتياجات، المستودع، وسجل الصرف السريع)، مع حوكمة `SOLO_DIRECT` محروسة بقاعدة `Fail-Closed` لدور `ADMIN` فقط وتوثيق `executionMode: 'SOLO_DIRECT'` في `AUDIT_EVENTS`، مع الحفاظ الكامل على `LOTO` و`SYSTEM_GENERAL` و4 مفاتيح إظهار اختيارية.
  4. **`SOLO_LIGHT` (الوضع المبسّط — قيد التصميم ومغلق):** ظاهر في البنية والإعدادات والتوثيق كخارطة طريق وغير قابل للتفعيل حالياً (`enabled: false`, `COMING_SOON`).

---

## 17c. محرك التحقق المتقاطع لمؤشرات الأداء ومكافحة التحايل (`Anti-Gaming KPI & Rolling Reliability Engine`)

- **المرجع المعماري:** [`docs/ANTI_GAMING_KPI_ENGINE.md`](./docs/ANTI_GAMING_KPI_ENGINE.md) · النواة المجردة: `src/domain/reliability/antiGamingKpiEngine.ts` · قمرة القيادة التفاعلية: `src/presentation/components/reliability/AntiGamingKpiCockpit.tsx`.
- **الفلسفة الصناعية (قانون جودهارت + `EN 13306` + `ISO 14224`):** لا يُقرأ أي مؤشر صيانة بمعزل عن مؤشر مضاد يكشف التشويه أو الترقيع:
  1. **`MTTR` ↔ معدل الإصلاح من المرة الأولى (`FTFR / Rework 14j`):** يرصد تكرار العطل على نفس الآلة والعضو خلال 14 يوماً لكشف فخ الترقيع السريع (`PATCHWORK_REPAIR_TRAP`) مع عزل تصريحات `Maker-Checker` غير المعتمدة.
  2. **`MTBF` ↔ كاشف الأعطال الشبح (`Ghost Failures PDR ±2j`):** يطابق حركات صرف قطع الغيار للآلات مع وجود أمر عمل (`BT`) أو زيارة وقائية (`PM`) ضمن هامش يومين لكشف الأعطال المخفية وتكلفتها غير المعلنة (`GHOST_FAILURES_MTBF_INFLATION`).
  3. **تغطية الوقائي ↔ عائد الصيانة الوقائية (`PM Yield`):** يقيس نسبة اكتشاف العيوب الاستباقية في الزيارات الوقائية مقابل استمرار الأعطال لكشف «الوقائي الورقي / نفض الغبار» (`PAPER_PM_DUSTING_TRAP`).
  4. **الـ `Backlog` الحقيقي بالأسابيع وتقسيم `EN 13306` (`Ready vs Waiting MLD` + `Aging`):** يحسب حمل العمل الفعلي بأسابيع الطاقم (`Total / Ready Weeks`)، نسبة الانتظار اللوجستي لقطع الغيار/الورشة (`MLD`)، وشرائح تقادم التذاكر (`0–14j`, `15–30j`, `31–60j`, `>60j`) مع رصد فخ الإغلاق المبكر (`BACKLOG_SUSPICIOUS_UNDERFLOW`).
  5. **المسار المتدحرج التفاعلي (`6M / 12M Rolling Trend`):** مخطط `SVG` متجاوب يعرض `CM vs PM` ومنحنى الجاهزية `Availability %` واتجاهات التحسن/التدهور مع جدول أدلة فحص جنائي (`Forensic Drill-Down`) ومندمج في 3 شاشات رئيسية: التحليل التصحيحي (`AnalyseCorrectiveTab`)، جواز الآلة 360° (`MachinePassport360Modal`)، والتقرير التنفيذي الشهري (`MonthlyExecutiveReportView`).

---

## 17d. حزمة التميز التشغيلي — الحزمة الأولى (`Batch 1 — Operational Excellence`)

- **المرجع المعماري:** [`docs/OPERATIONAL_EXCELLENCE_BATCH1.md`](./docs/OPERATIONAL_EXCELLENCE_BATCH1.md) · الاختبار المعتمد: `src/tests/unit/batch1OperationalExcellence.test.ts`.
- **الركائز الخمس المنفذة في `SSOT` ومزامنة `LAN`:**
  1. **لوحة ملاحظات وإجراءات الورشة (`AtelierActionBoardView.tsx` — `#action_board`):** حفظ دائم في `STORAGE_KEYS.ATELIER_NOTES` مع أولويات `URGENT | MOYEN | FAIBLE` وتحويل بنقرة واحدة إلى طلب تدخل تصحيحي (`DI`) أو تخطيط وقائي مع توثيق `AUDIT_EVENTS`.
  2. **خريطة مناطق المخزون والمخزون الراكد ومنع الطلب المزدوج (`stockIntelligenceService.ts` + `StockStorageZoneMap.tsx`):** عرض بصري لمناطق الرفوف `emplacement`، كشف الأصناف الراكدة (`>180j / >365j / Jamais sorti`)، وحالات التموين الـ 5 (`RUPTURE | RUPTURE_EN_CDE | A_COMMANDER | CDE_EN_COURS | OK`) بدمج أوامر الشراء المفتوحة دون المساس بمعادلة المخزون الحتمية.
  3. **مخطط المصنع التفاعلي ثنائي الأبعاد (`plantLayout2DService.ts` + `PlantLayout2D.tsx`):** مدمج داخل `ZonesView.tsx` مع حلقات حالة التشغيل الحية (`RUNNING | MAINTENANCE | STOPPED`)، سحب وإفلات محفوظ في `STORAGE_KEYS.PLANT_LAYOUT_2D`، وفتح جواز الآلة 360° بنقرة واحدة.
  4. **دفتر تسليم الورديات اليومي (`ShiftHandoverSection.tsx`):** مدمج في `ShiftWeeklyReportView.tsx` مع ورديات `MATIN | APRES_MIDI | NUIT`، التقاط آلي للآلات المتوقفة والملاحظات العاجلة، تعليمات السلامة `LOTO`، وتوقيع استلام المشرف (`Accuser réception`).
  5. **خزنة الوثائق التقنية للآلة (`MachineDocumentsVaultTab.tsx`) + `Amélioratif EN 13306` + `Sparklines 6M`:** التبويب السادس `DOCUMENTS` في جواز الآلة 360° مخزّن حصراً في `IndexedDB` (`IDB_ONLY_KEYS`) بفحص أمني صارم (`PDF/PNG/JPG/WEBP` بحد `3 MB`)، وتصنيف `Amélioratif` المعياري في طلبات التدخل (`DemandesInterventionTab.tsx`)، ومنحنيات اتجاه حتمية لـ 6 أشهر على بطاقات لوحة القيادة (`DashboardKPIs.tsx`).

---

## 17e. حزمة الامتثال الصناعي والحوكمة المتقدمة — الحزمة الثانية (`Batch 2 — Compliance & Governance`)

- **المرجع المعماري:** [`docs/COMPLIANCE_GOVERNANCE_BATCH2.md`](./docs/COMPLIANCE_GOVERNANCE_BATCH2.md) · الاختبار المعتمد: `src/tests/unit/batch2ComplianceGovernance.test.ts`.
- **الركائز الخمس المنفذة في `SSOT` ومزامنة `LAN`:**
  1. **سجل الفحوصات التنظيمية الإلزامية (`ComplianceGovernanceView.tsx` — `#compliance_hub`):** تتبع فحوصات `VGP / Q18 / Étalonnage / Pression / ATEX` في `STORAGE_KEYS.REGULATORY_CONTROLS`، احتساب تلقائي لتاريخ الاستحقاق وأولوية الحالة (`EXPIRE > RESERVE_OUVERTE > A_RENOUVELER > CONFORME`)، مع تحويل أي تحفظ مفتوح إلى طلب تدخل تصحيحي (`DI`) بضغطة واحدة ورفع التحفظات بتتبع `AUDIT_EVENTS`.
  2. **سجل الموردين وعقود الـ `SLA` (`SUPPLIER_CONTRACTS`):** توثيق عقود الصيانة والاستجابة/الحل (`slaResponseHours / slaResolutionHours`)، التنبيه عند الاقتراب من التجديد (`≤ 60j`)، وقياس نسبة احترام الـ `SLA` فعلياً بمقاطعة أوامر العمل الخارجية وعمليات الخروج للورشة الخارجية.
  3. **رادار ضمان الآلات (`evaluateMachineWarranties`):** مراقبة الآلات النشطة (`Active / ≤90j / Expirée / Non renseignée`) مع تحديث فوري لبيانات الضمان داخل `machines` SSOT وتوثيق `AUDIT_EVENTS`.
  4. **تأهيلات الفنيين وسلامة الورش (`TechnicianHabilitationsPanel.tsx` — `TECHNICIAN_HABILITATIONS`):** مدمجة مباشرة في `UtilisateursView.tsx` (وملخصها في `#compliance_hub`) لتتبع `B2V/BR` و`CACES` و`SST` و`ATEX` مع إنذارات التجديد (`≤ 30j`) والمنتهية.
  5. **فصل `MWT` عن `MTTR` وحساب العبء الوقائي السنوي (`maintenanceWorkloadAndMwtService.ts`):** بطاقة تفكيك `EN 13306` (`MwtVsMttrDecompositionCard.tsx`) داخل `AnalyseCorrectiveTab.tsx` لفصل زمن الاستجابة عن زمن الإصلاح الفعلي، وبطاقة العبء الوقائي السنوي ومكافئ الدوام الكامل `ETP` (`PreventiveAnnualWorkloadCard.tsx`) داخل `PreventiveView.tsx`.

---

## 17f. المنسّق المركزي، الإسناد المزدوج، الإدخال السريع لنهاية الوردية، وجسر `LAN Field-Ledger` (`Phases 1–5`)

- **الركائز المعمارية والأمنية المنفّذة:**
  1. **فصل سجل الفنيين الميداني عن حسابات الدخول (`Field Roster vs Auth Accounts`):** يتيح لـ `RESPONSABLE_MAINTENANCE` إدارة الفنيين الميدانيين وأرشفتهم الآمنة (`is_active: false`) دون الوصول إلى `authAccounts` أو `replaceAll` أو `currencyConfig` (`serverRbacPolicy.ts` + `UtilisateursView.tsx`).
  2. **الإسناد المزدوج وحراس النزاهة (`dualAttributionService.ts`):** يثبّت لكل عملية هوية المسجّل (`recorded_by_*`) منفصلةً عن المنفّذ الفعلي (`executed_by_*`) والمنفذين المشاركين (`co_executors`) وقناة الإدخال (`COORDINATOR_PROXY | DIRECT_SELF | MOBILE_FIELD`)، مع تقسيم عادل للساعات في `workforceCapacityService.ts`، وربط إلزامي لـ `BT/PM` أو تبرير مسجّل في التدقيق (`PROXY_UNLINKED_SORTIE`)، وفحص فوري لتأهيلات `HSE` مع استثناءات موثّقة (`HSE_HABILITATION_OVERRIDE`).
  3. **الإدخال السريع لنهاية الوردية (`ShiftRapidEntryModal.tsx` + `shiftRapidEntryService.ts`):** متاح حصراً للمنسّق المركزي عبر زر `Saisie Poste` في الشريط العلوي (`Alt+Shift+S`) لتسجيل أوامر العمل التصحيحية والمهام الوقائية وسحوبات القطع على التوالي دون اختيار مسبق صامت للفني، مع فحص كفاية المخزون قبل الإنشاء وحماية قفل `LOTO` (`BT_PLANIFIE`).
  4. **واجهة جسر الميدان عبر الشبكة المحلية (`LAN Field-Ledger API`):** ثلاث نقاط نهاية مؤمّنة بجلسات خادم موقّعة في `src/server/routes/fieldLedgerRoutes.ts` وعميل `src/services/fieldLedgerLanClient.ts`:
     - `GET /api/gmao/field-ledger/snapshot`: لقطة حية بأرصدة المخزون المحسوبة فعلياً وقائمة الفنيين النشطين دون أي بيانات اعتماد.
     - `POST /api/gmao/field-ledger/return`: استقبال حتمي قابل لإعادة الإرسال (`envelopeId` Idempotency محفوظ في `SQLite`) مع قفل تزامن مشترك وتراجع ذري عند عجز المخزون (`409 STOCK_NEGATIVE_PREVENTED`)، وتطبيق تلقائي لـ `COORDINATOR_DIRECT` للمنسّق أو تقييد `PENDING_VALIDATION` + تحويل الصرف إلى `sortieDemands` للفنيين.
     - `GET /api/gmao/field-ledger/envelopes`: سجل الحزم المستقبلة حصراً لـ `ADMIN` و`RESPONSABLE_MAINTENANCE`.

---

## 17g. قدرات التطوير الصناعي — الموجة الأولى (`Wave 1 — Odoo/OCA-Inspired Industrial Upgrades`)

- **الركائز الثلاث المنفّذة والمُتحقَّق منها مع الحفاظ الكامل على ثوابت `NEXUS GMAO`:**
  1. **الركيزة 1A — فك حجز أوامر العمل تلقائياً عند استلام `PO` وإظهار المحجوز/المتاح الصافي (`poReceiptUnblockService.ts`):**
     - استدعاء `evaluatePoReceiptUnblock` داخل `handleReceiveReplenishmentOrder` (`src/store/slices/stockSlice.ts`) لقراءة الرصيد الحي عبر `StockCalculationService` دون تعديل معادلة المخزون.
     - ترقية طلبات الاحتياج من نوع `ACHAT` (`APPROVISIONNEMENT ➔ RECU_STRUCTURE`) وفك حجز أوامر العمل المنتظرة (`EN_ATTENTE_PDR ➔ BT_PLANIFIE`) فقط عند زوال كافة العوائق وطلبات الورشة النشطة، مع إدراج سجل `PDR_UNBLOCKED` وتوثيق `BT_AUTO_UNBLOCKED_ON_PO_RECEIPT` في `AUDIT_EVENTS` وإظهار أكواد الأوامر المفكوكة في `StockReplenishmentModal.tsx`.
  2. **الركيزة 1B — حارس الضمان وعقود `OEM` المباشر + خسارة توقف الإنتاج الشهرية (`warrantyGuardService.ts` + `MonthlyReportCalculationService.ts`):**
     - مكوّن `WarrantyGuardBanner.tsx` مدمج مباشرةً في إنشاء `DI` وتحويلها إلى `BT` (`DemandesInterventionModals.tsx`) وفي نافذة `ShiftRapidEntryModal.tsx` للتنبيه الفوري بوجود ضمان مصنع نشط أو عقد `OEM` سارٍ قبل التفكيك الداخلي.
     - توسيع `MonthlyReportCalculationService.ts` و`MonthlyExecutiveReportView.tsx` لحساب وعرض `productionLossCost = Σ (downtimeHours × cout_arret_horaire)` و`totalIndustrialImpactCost` والتغير الشهري `productionLossCostDelta` تحت شريط `monthly-production-loss-strip`.
  3. **الركيزة 1C — الخط الزمني التفاعلي لأمر العمل + خزنة صور `WebP` دون اتصال + واجهة `/api/gmao/media`:**
     - نموذج `work_order_stream` خفيف (`src/types/workOrderStream.ts`) بلا أي صور `base64` في `localStorage`/SSOT، ومحمي بصلاحيات `RBAC` وتدقيق `WORK_ORDER_STREAM_UPDATED` في `correctiveSlice.ts`.
     - ضاغط `WebP` محلي (`≤ 1280px`, `≤ 450 KB`) مع خزنة `IndexedDB` بسياسة `LRU` (`workOrderMediaVault.ts`، حد 120 صورة / 45 ميجابايت، ومعالجة `QuotaExceededError`) ومكوّن `WorkOrderStreamDrawer.tsx` داخل `BonsTravailTab.tsx`.
     - واجهة الشبكة المحلية المؤمّنة (`src/server/routes/mediaRoutes.ts` + `authenticateApi.ts` + `workOrderMediaClient.ts`): التحقق الإلزامي من الجلسات الموقّعة (`Fail-Closed`)، فحص التواقيع الثنائية (`RIFF/WEBP`, `JPEG`, `PNG`)، حصر مسار القرص (`path.resolve`)، الكتابة الذرية (`.tmp ➔ rename`)، ترويسة `nosniff`، ومنع `VIEWER` من الرفع وحصر الحذف بـ `ADMIN`/`RESPONSABLE_MAINTENANCE`.

  - **17h. قدرات التطوير الصناعي — الموجة الثانية (`Wave 2` — قوائم الفحص الوقائي المهيكلة و`Auto-DI`، موازنة حمولة التقنيين `Charge & Capacité`، والجرد الدوري `ABC` ومؤشر `IRA`) :**
    1. **الركيزة 2A — قوائم فحص الصيانة الوقائية المهيكلة (`Gammes de Contrôle`) والتصعيد التلقائي `AUTO_DI_PREVENTIF` (`preventiveChecklistService.ts` + `PmChecklistEditor.tsx` + `PmChecklistRunner.tsx`):**
       - تعريف بنود فحص مهيكلة لكل مهمة وقائية (`PASS_FAIL` أو قياس رقمي مع حدود `minValue`/`maxValue` ووحدة قياس، مع خيار `criticalOnFail` و`autoCreateDiOnFail`) داخل `TabMainModals.tsx` وتنفيذها ميدانياً في نافذة التحقق.
       - عند فشل أي بند حرج أو خروج قياس رقمي عن المجال، تُحفظ `checklist_results` و`checklist_summary` داخل السجل الزمني غير القابل للتعديل (`PREVENTIVE_EXECUTIONS`) مع تعيين `hasAnomaly = true`، ويتم إنشاء طلب تدخل علاجي تلقائي (`AUTO_DI_PREVENTIF`) مرتبط بالآلة والتقني وتفاصيل البنود الفاشلة، مع تدوين حدث التدقيق `PREVENTIVE_CHECKLIST_FAILED_AUTO_DI` في `AUDIT_EVENTS` — ويعمل ذلك بدقة في كل من المسار المباشر (`handleMarkTaskDone`) ومسار موافقة المشرف Maker-Checker (`handleReviewPreventiveExecutionValidation`).
    2. **الركيزة 2B — موازن حمولة وكفاءة التقنيين (`scheduleBalancerService.ts` + `TechnicianCapacitySchedulerView.tsx`):**
       - إضافة منظور سادس **`Charge & Capacité`** داخل `PreventiveView` / `TabMainView` يدمج حمولة المهام الوقائية المفتوحة (`PM`) وأوامر العمل العلاجية النشطة (`BT`) لكل تقني عبر أفقي **الوردية (`8h`)** و**الأسبوع (`40h`)**.
       - كشف تلقائي للتقنيين المثقلين (`> 100%`)، التحقق الإلزامي من **توافق التأهيلات السلامية (`HSE`)** للمهمة ضد شهادات التقني الصالحة قبل أي إسناد، وإعادة إسناد بضغطة واحدة مع تسجيل حدث `WORKFORCE_SCHEDULE_REASSIGNED` في `AUDIT_EVENTS`.
    3. **الركيزة 2C — الجرد الدوري `ABC` وتدقيق موثوقية المخزون `IRA %` (`cycleCountService.ts` + `StockCycleCountModal.tsx`):**
       - تصنيف `ABC` تلقائي حسب القيمة المالية المحتجزة للمخزون، إطلاق حملات جرد دوري مفلترة حسب الفئة أو الموقع، وحساب فوري لمؤشر **موثوقية المخزون (`IRA %`)** والفروقات المالية والكمية.
       - تسوية الفروقات حصرياً عبر المسار المحمي بـ RBAC (`handleBatchPhysicalInventory` في `stockSlice.ts`) دون أي مساس بمعادلة `StockCalculationService`، مع أرشفة الجلسات في `CYCLE_COUNT_SESSIONS` (`gmao_cycle_count_sessions_v1`) وتوثيق حدث `CYCLE_COUNT_RECONCILED` في `AUDIT_EVENTS`.
  - **17i. قدرات التطوير الصناعي — الموجة الثالثة (`Wave 3` — مراقب `SLA` والتصعيد العلاجي، التنبؤ الديناميكي بالمخزون `MRP / Days-of-Cover`، وبطاقة أداء الموردين والمقاولين `Vendor OTIF Scorecard`) :**
    1. **الركيزة 3A — مراقب `SLA` والتصعيد العلاجي (`slaGovernanceService.ts` + `SlaGovernancePanel.tsx` + `BonsTravailTab.tsx`):**
       - سياسة `SLA` قابلة للتخصيص (`SLA_POLICY_CONFIG`) حسب الأولوية (`HAUTE` / `MOYENNE` / `BASSE`) مع معامل تشديد تلقائي لآلات الحرجية `A` (`× 0.75`)، خيار إيقاف العداد مؤقتاً أثناء انتظار القطع (`EN_ATTENTE_PDR` ➔ `PAUSED_PDR`)، حساب مباشر لنسبة الالتزام `Respect SLA (%)` والتعرض المالي لخسارة توقف الإنتاج (`elapsedHours × cout_arret_horaire`).
       - تصعيد فوري محمي بـ `RBAC` (`handleEscalateCorrectiveSla` في `correctiveSlice.ts`) يرقّي الأولوية إلى `HAUTE`، يضيف قيد `[ESCALADE SLA #N]` إلى `work_order_stream`، ويدوّن `CORRECTIVE_SLA_ESCALATED` و`SLA_POLICY_UPDATED` في `AUDIT_EVENTS`.
    2. **الركيزة 3B — محرك التنبؤ الديناميكي `MRP` وأيام التغطية ونقطة إعادة الطلب (`stockMrpForecastService.ts` + `StockMrpForecastModal.tsx`):**
       - يقرأ الرصيد الفعلي حصرياً عبر `StockCalculationService.calculateStockActuel` مع طرح المحجوز (`computeReservedStockMap`) وإضافة أوامر الشراء المفتوحة قيد التوريد واستبعاد الأصناف المؤرشفة.
       - يحسب متوسط الاستهلاك اليومي (`ADC`) والانحراف المعياري (`σ`) عبر نوافذ `30 / 90 / 180 / 365` يوماً، ومخزون الأمان الموزون بـ `ABC` ($SS = \lceil z \cdot \sigma \cdot \sqrt{LT} \rceil$)، ونقطة إعادة الطلب الديناميكية (`ROP`)، وأيام التغطية (`DoC`) وتاريخ النفاد المتوقع.
       - تفعيل مباشر محمي بـ `RBAC` لتطبيق حدود `seuil_min` (`handleApplyMrpReorderPoints` + حدث `STOCK_MRP_ROP_APPLIED` دون مساس بـ `stock_initial` أو الحركات) أو توليد أمر شراء `PO` مقترح بنقرة واحدة عبر `handleCreateReplenishmentOrder`.
    3. **الركيزة 3C — بطاقة أداء الموردين والمقاولين `Vendor OTIF & Subcontractor Scorecard` (`vendorScorecardService.ts` + `VendorScorecardTab.tsx`):**
       - تبويب **`Scorecard OTIF`** داخل `ComplianceGovernanceView.tsx` يوحّد 3 مصادر SSOT حقيقية: أوامر الشراء (`OTIF %`، متوسط مدة التوريد، نسبة الإلغاء)، الصيانة الخارجية/اللف (`sortiesExterne` مع كشف تلقائي لتكرار الإصلاح خلال `< 90` يوماً `REPRISE_QUALITE`)، وصحة عقود `SLA`.
       - تقييم مركّب `0–100` ودرجات صناعية (`A_STRATEGIQUE` / `B_FIABLE` / `C_A_SURVEILLER` / `D_CRITIQUE`) مع أعلام مخاطر صريحة وتصدير Excel Type B.

---

  - **17j. قدرات التحليلات المتقدمة والموثوقية — الموجة الرابعة (`Wave 4` — مصفوفة مخاطر `RCM`، التنبؤ بالانحرافات `CBM OLS`، حزم القطع الوقائية `PM Job Kitting`، وكفاءة الطاقة `SEC`) :**
    1. **مصفوفة تقييم المخاطر والحرجية الديناميكية (`src/domain/corrective/services/RcmRiskService.ts` + `RcmRiskMatrixBar.tsx`):**
       - حساب مؤشر الأولوية الديناميكي `Dynamic Priority Score = (Safety × 2 + Production) × Probability` مع تقييد المدخلات في `[1..5]` وتصعيد فوري لشارة `CRITICAL RPN` وفرز تنازلي في `BonsTravailTab.tsx` مع تدقيق `RCM_PRIORITY_OVERRIDDEN` في `AUDIT_EVENTS`.
    2. **التنبؤ الخفيف بالانحرافات (`src/domain/preventive/services/CbmTrendAnalyticsService.ts` + `CbmIoTSensorPanel.tsx`):**
       - انحدار خطي بسيط (`OLS`) على آخر `N` قياسات `CBM` لحساب الميل اليومي (`β₁`) ومعامل `R²` والأيام المتبقية للحد الأحمر (`Days to Threshold`) وإطلاق `EARLY_WARNING` عند `≤ 14` يوماً مع اقتراح فتح طلب تدخل وقائي بنقرة واحدة.
    3. **حزم الصيانة الوقائية واستشراف 7 أيام (`src/application/services/preventive/PmKittingService.ts` + `PmJobKittingPanel.tsx`):**
       - حجز افتراضي (`Soft-Allocation`) عبر `StockCalculationService` دون مساس بـ `rawStock` أو `IncrementalStockIndex`، مع شارات `KIT_READY` / `KIT_SHORTAGE` وتوليد مسودة أمر شراء `PO` بالكمية الناقصة الصافية بنقرة واحدة.
    4. **مراقبة كفاءة الطاقة للآلات (`src/domain/services/EnergyEfficiencyService.ts` + `EnergyEfficiencyPanel.tsx` + `MeterService.ts`):**
       - حقل `energy_reading_kwh` الاختياري في قراءات العدادات، حساب الاستهلاك النوعي `SEC = ΔEnergy / ΔOperating Hours`، ومقارنة الخط المرجعي (`IMachine` / `ICompTemplate` / متوسط أول 3 فواصل) مع توصيات فحص ميكانيكي عند انحراف `> 15%`.

  - **17k. محرك المعالجة الخلفية (`Web Workers`) وصندوق الصادر الحتمي دون اتصال (`Step 1 — Non-Blocking Data Engine & Idempotent Outbox`):**
    1. **المعالجة خارج الخيط الرئيسي (`src/workers/dataProcessing.worker.ts` + `src/services/workers/dataWorkerClient.ts`):**
       - نقل عمليات تحليل وبناء مصنفات Excel Type A (`.xlsx`)، وفك وضبط أرشيفات `GMAO_Data.zip` (`DEFLATE` + `CRC-32`)، وتحليل نصوص `JSON` (حتى سقف `25 MB`) إلى عامل خلفي (`ES Module Worker`) عبر `Transferable` مستنسخ لا يفصل مخزن المستدعي، مع حارس مهلة `30s` وتراجع شفاف في بيئات الاختبار وSSR.
       - الدمج الكامل في `SettingsInjectionTab.tsx`، `PdrCatalogExcelModal.tsx`، `DataFolderPhaseL1Card.tsx`، و`useAppExcelOperations.ts` (`executeGuardedGlobalFileImportAsync`).
    2. **طابور المزامنة الحتمي دون اتصال (`src/services/syncQueueService.ts` + `serverSyncService.ts` + `SettingsBackupAuditTab.tsx`):**
       - ترقية `SyncQueueService` بمعرّفات رقمية رتيبة بلا تصادم، ومفتاح إديمبوتنس `opId` لمنع الازدواجية وتجاهل إعادات الإرسال المؤكدة، وحقل `baseRev` المربوط بآخر إصدار خادم، و`Exponential Backoff + Jitter` (`computeBackoffDelayMs` + `nextRetryAt`)، واستئناف تلقائي عند عودة التبويب للواجهة (`visibilitychange`) ومؤشرات مراقبة (`deferredBackoffCount`, `lastSuccessAt`, `lastError`).
       - توثيق مرجعي شامل في `docs/WEB_WORKERS_AND_OFFLINE_OUTBOX.md` واختبارات آلية في `src/tests/unit/Step1WorkersAndOutbox.test.ts`، مع إخضاع الوحدات الجديدة لتدقيق `tsconfig.strict.json`.

  - **17l. اكتشاف `mDNS` الاختياري (`UDP 5353`) والاستيراد المتدفق عبر `SQLite Staging` (`mDNS + Chunked Streaming Import`):**
    1. **مستجيب `mDNS` صفر تبعيات (`src/server/network/mdnsAdvertiser.ts` + `systemRoutes.ts` + `SettingsDirectoryTab.tsx`):**
       - إعلان اختياري `RFC 6762 / RFC 6763` (`GMAO_ENABLE_MDNS=true`, الاسم الافتراضي `nexus-gmao.local`) بسجلات `PTR`, `SRV`, `TXT`, `A` وإرسال حزمة وداع `TTL=0` عند الإيقاف، مع فشل مرن (`Fail-Soft`) لا يُسقط الخادم عند حجب `UDP 5353` وإبقاء `QR Code` غير المتصل وإدخال `IP` اليدوي كقناة مضمونة دائماً.
    2. **الاستيراد المتدفق المرحلي `O(chunk)` (`src/server/persistence/sqliteStateStore.ts` + `src/server/routes/importStreamRoutes.ts` + `src/services/import/chunkedImportClient.ts`):**
       - جداول تجهيز معيارية (`gmao_import_batches`, `gmao_import_chunks`, `gmao_import_staging_rows`) بمعاملات `BEGIN IMMEDIATE` مستقلة لكل دفعة، إديمبوتنس بـ `(batch_id, chunk_index)`، دعم `JSON` وتدفق `application/x-ndjson` بسقف `2 MiB` / `1,000` صف، التزام نهائي بصفحات محدودة (`500` صف) وتحديث `gmao_entities` مرة واحدة مع فحص حفظ المخزون وتدقيق `STREAM_IMPORT_COMMITTED` متسلسل بالتجزئة وحذف فوري لصفوف التجهيز.
       - توثيق مرجعي في `docs/MDNS_AND_STREAMING_IMPORT.md` واختبارات شاملة في `src/tests/unit/MdnsAndStreamingImport.test.ts`.

  - **17m. محركات الاستدلال الهندسي والـ APM من الجيل القادم (`Next-Gen Pure-TS APM / EAM Engines — Tier-3 Strict, Zero Dependencies`):**
    - **المرجع المعماري الكامل:** [`docs/APM_ADVANCED_ENGINES.md`](./docs/APM_ADVANCED_ENGINES.md) · محوّل `SSOT`: `src/application/services/apm/ApmIntelligenceAdapter.ts` · الاختبارات: `AdvancedEngineeringEngines.test.ts` (`16` اختباراً مع `fast-check`) + `ApmIntelligenceAdapter.test.ts` (`5` اختبارات).
    1. **محرك موثوقية ويبول (`src/domain/reliability/WeibullReliabilityEngine.ts`):** تقدير معاملي الشكل ($\beta$) والعمر المميز ($\eta$) بوسطاء برنارد (`Bernard Median Ranks RRY`) مع دعم الملاحظات المبتورة يميناً، وحساب `MTTF` بتقريب `Lanczos Gamma` و$B_{10}$ واحتمال الفشل الشرطي وتصنيف نظام الفشل (`INFANT_MORTALITY | RANDOM | WEAR_OUT`) وتوصية جدوى الوقائي. مدمج حياً في التبويب السابع للمالية وجدول الأسطول داخل `AnalyseCorrectiveTab.tsx`.
    2. **الجدولة المثلى المقيدة (`src/domain/scheduling/ConstraintMaintenanceScheduler.ts` + `PreventiveAutoSchedulerPanel.tsx`):** مجدول موزون بالمخاطر مع تحسين **التلدين المحاكى الحتمي (`Mulberry32 Simulated Annealing`)** يفرض قيود المهارات (`SkillCode`) وسعة الوردية وجاهزية التجهيز (`kitReady`) ونوافذ التوقف (`ShutdownWindow`) مع أسباب تأجيل صريحة. مدمج حياً في `PreventiveView.tsx` أسفل `PmJobKittingPanel`.
    3. **بيان التبعية السببية `IEC 81346` (`src/domain/graph/AssetDependencyGraphEngine.ts` + `LotoBlastRadiusGraphCard.tsx`):** رسم موجه لا دوري (`DAG`) بكشف الحلقات `Kahn`، ومحاكاة نطاق أثر العزل الطاقي `computeLotoBlastRadius` (آمن للشبكات الماسية مع مجموع خسارة الإنتاج بالساعة)، واستنتاج السبب الجذري المشترك `inferCommonRootCause` (`LCA`) عند تعطل عدة آلات متزامناً. مدمج حياً في `AnalyseCorrectiveTab.tsx`.
    4. **نواة وجسر التزامن الموزّع دون اتصال `CRDT` (`src/infrastructure/crdt/WorkOrderCrdtDocument.ts` + `src/infrastructure/crdt/lanCrdtBridge.ts`):** ساعة منطقية هجينة `HybridLogicalClock`، وخريطة دمج حقل بحقل `LWW-Element-Map`، وعداد مخزون `DistributedStockPnCounter` مثبت رياضياً بـ `fast-check` مع حارس `Maker-Checker` يمنع ارتداد الحالات المغلقة أو المعتمدة (`CLOTURE / APPROVED`) ويحفظ عدم سالبية المخزون. *(توثيق شفاف: خادم `LAN` الحي يعمل حالياً بـ `lanStateMergeService.ts` + `HTTP 409 OCC` و`SyncQueueService`، و`lanCrdtBridge.ts` جاهز ومختبر كطبقة ترقية تدريجية).*
    5. **محاكاة دورة حياة الأصول `ISO 55000` (`src/domain/finance/MonteCarloLifecycleSimulator.ts` + `FinanceApmLifecycleSubTab.tsx`):** محاكاة `Monte Carlo` حتمية البذرة بالتحويل العكسي الشرطي لـ `Weibull` (مع حارس تشبّع `MAX_FAILURES_PER_YEAR = 365`) لحساب التكلفة السنوية المكافئة (`EAC`)، سنة الاستبدال المثلى اقتصادياً، القيمة المعرضة للخطر `OPEX P95 VaR`، واحتمال تجاوز سقف الميزانية. مدمج حياً كالتبويب السابع **`Simulation ISO 55000 & Weibull`** داخل `FinanceView.tsx`.

  - **17n. محركات هندسة البرهان القابل للتدقيق (`Zero-Trust & Verifiable Engineering Engines — Tier-3 Strict, Zero Dependencies`):**
    - **المرجع المعماري الكامل:** [`docs/ZERO_TRUST_VERIFICATION_ENGINES.md`](./docs/ZERO_TRUST_VERIFICATION_ENGINES.md) · محوّل `SSOT`: `src/application/services/trust/ZeroTrustAuditAdapter.ts` · مركز الواجهة: `src/presentation/components/trust/TrustAndProofCenterModal.tsx` · الاختبارات: `ZeroTrustVerificationEngines.test.ts` (`13` اختباراً جنائياً وخصائصياً بـ `fast-check`).
    1. **صندوق الزجاج الحسابي (`src/domain/trust/ExplainableMathProofEngine.ts`):** يولّد برهاناً رياضياً خطوة بخطوة لكل من رصيد المخزون $O(1)$، احتمال الفشل الشرطي `Weibull`، مؤشر مخاطر `RCM RPN`، و`MTBF` مع صيغ **Excel حية (EN & FR)** وتصدير مباشر إلى مصنف `.xlsx` بمعادلات حية (`buildLiveExcelProofWorkbook`). مربوط حياً بزر **`Preuve mathématique (Excel)`** في `FinanceApmLifecycleSubTab.tsx` وفي مركز الثقة.
    2. **دفتر الأستاذ المشفّر غير القابل للتزوير (`src/infrastructure/security/CryptographicAuditChain.ts`):** تسلسل كتل `SHA-256` عبر `Web Crypto API` بترميز `Canonical Recursive JSON` ومقارنة بزمن ثابت (`constantTimeEqual`) على سجل `AUDIT_EVENTS` مع كشف جنائي فوري للتزوير (`PAYLOAD_MUTATED`, `BROKEN_PREVIOUS_LINK`, `SEQUENCE_GAP`) وتجربة محاكاة تزوير معزولة لا تمس البيانات الحقيقية.
    3. **لوحة التشخيص الذاتي وشهادة النزاهة (`src/domain/trust/SystemSelfDiagnosticEngine.ts`):** فحص حي للقراءة فقط لـ 4 ثوابت صارمة (`INV_01_STOCK_ZERO_DRIFT`, `INV_02_REFERENTIAL_INTEGRITY`, `INV_03_LOTO_SAFETY_CLOSURE`, `INV_04_ASSET_HIERARCHY_ACYCLIC`) مع إصدار شهادة نزاهة موقّعة بـ `SHA-256` (`CERT-NEXUS-...`) جاهزة للطباعة والتدقيق.
    4. **التحقق من الحضور الفيزيائي ومكافحة التوقيع الصوري (`src/domain/trust/PhysicalPresenceVerifier.ts`):** توقيع وتحقق بزمن ثابت لرموز QR الفيزيائية للآلات عبر `HMAC-SHA256` (`NEXUS-QR-V1|...`)، رفض صور المعرض (`GALLERY_UPLOAD_REJECTED`)، منع إعادة تدوير صور الإثبات (`DUPLICATE_EVIDENCE_IMAGE_HASH`)، وكشف تراجع الساعة والسرعة الفيزيائية المستحيلة (`IMPOSSIBLE_EXECUTION_SPEED`).
    5. **الخزنة السيادية المستقلة دون اتصال (`src/infrastructure/vault/AutonomousHtmlVaultGenerator.ts`):** تصدير قاعدة بيانات المصنع كملف `.html` فردي مستقل 100% (`ZERO` روابط خارجية أو خوادم، تعقيم كامل ضد `XSS`، بحث فوري مدمج، إبراز النواقص `<tr class="low">`، وبصمة `SHA-256`). مدمج بالكامل في **`Centre de Preuve & Zero-Trust`** داخل `SettingsBackupAuditTab.tsx`.

  - **17o. محركات بحوث العمليات المغلقة والتحقق الصوري (`Closed-Loop OR & Formal Engines — Tier-3 Strict, Zero Dependencies`):**
    - **المرجع المعماري الكامل:** [`docs/CLOSED_LOOP_OR_AND_FORMAL_ENGINES.md`](./docs/CLOSED_LOOP_OR_AND_FORMAL_ENGINES.md) · محوّل `SSOT`: `src/application/services/or/ClosedLoopOrAdapter.ts` · الاختبارات: `src/tests/unit/NextGenIndustrialAndFormalSuite.test.ts`.
    1. **نظام الوحدات الفيزيائية والمالية (`src/core/types/PhysicalUnits.ts`):** `Phantom Branded Types` بصفر تكلفة وقت التشغيل لمنع خلط الساعات بالدقائق أو المعرّفات أو العملات.
    2. **المدقق الصوري لآلات الحالة (`src/core/formal/FiniteStateModelChecker.ts`):** استكشاف فضاء الحالات الشامل `BFS` (`TLA+-style`) أثبت رياضياً خلو آلة الحالة الحقيقية `WorkOrderStateMachine` من الخصم المزدوج والإغلاق مع عزل `LOTO` نشط والـ `Deadlock`.
    3. **فهرس البحث المضغوط بالبتات (`src/core/search/SuccinctBitsetTrigramIndex.ts` + `CommandPaletteCtrlK.tsx`):** بحث `AR/FR` متسامح مع الأخطاء الإملائية بـ `Uint32Array` و`Dice-Sørensen` مدمج في الشريط العلوي (`Ctrl+K` / `Cmd+K`) مع مؤشر زمن البحث الفعلي بالمللي ثانية.
    4. **الاستدلال البايزي للأعطال (`src/domain/diagnostic/BayesianFaultDiagnosticEngine.ts` + `BayesianDiagnosticDrawer.tsx`):** تحديث احتمالي لوغاريتمي `Log-Sum-Exp` مع إنتروبيا شانون وترتيب الفحص الميداني التالي الأعلى قيمة (`ΔH / min`) وحقن كود `ISO 14224` بضغطة واحدة داخل `InterventionLiveDiagnosticStep.tsx`.
    5. **الصيانة الانتهازية أثناء التوقفات الطارئة (`src/domain/preventive/OpportunisticPmGroupingEngine.ts` + `OpportunisticShutdownBanner.tsx`):** برمجة ديناميكية دقيقة `0/1 Knapsack DP` لاختيار المهام الوقائية المربحة داخل نافذة التوقف الطارئ (`SHUTDOWN`).
    6. **محرك بواسون للقطع الحرجة البطيئة (`src/domain/stock/PoissonCriticalSparesEngine.ts`):** مبرهنة `Palm` وتوزيع بواسون التكراري (`CDF / EBO`) لحساب الرصيد الأساسي الأمثل `S*` مدمج كحاسبة تفاعلية داخل `StockMrpForecastModal.tsx`.
    7. **التقييم المغلق للموردين (`src/domain/procurement/ClosedLoopVendorTopsisEngine.ts`):** خوارزمية `TOPSIS` متعددة المعايير تربط السعر ومتوسط/تذبذب التوريد و`OTIF` بـ `MTBF` الميداني مع حساب التكلفة الفعلية لكل 1000 ساعة تشغيل داخل `VendorScorecardTab.tsx`.

  - **17p. محركات أعمدة المصنع الستة وهندسة التخزين الفائق والمهارات الـ 11 (`Grand Master Plant Pillars & Hyper-Storage — Tier-3 Strict, Zero Dependencies`):**
    - **الاختبارات المُثبتة:** `src/tests/unit/PlantPillarsGrandMasterSuite.test.ts`، `src/tests/unit/HyperStorageArchitecture.test.ts`، و`src/tests/unit/OpfsWorkerStorageBridge.test.ts`.
    1. **تموضع الرفوف الإرغونومي (`src/domain/warehouse/WarehouseSlottingEngine.ts`):** تصنيف `ABC-XYZ` (باريتو + معامل التذبذب `CV`) مع إلزامية `FLOOR_HEAVY_PALLET` للقطع `>= 15 kg`.
    2. **حفظ الأصول الاحتياطية (`src/domain/warehouse/StandbyPreservationEngine.ts`):** صرف `FEFO` مع عزل الدفعات المنتهية، وجدولة تدوير محاور المحركات والمضخات المخزنة بزاوية `450°` وفحص عزل `Megger`.
    3. **بطاقات الشذوذ الميداني (`src/domain/tpm/TpmFuguaiTagEngine.ts`):** آلة حالة `Discriminated Union` لبطاقات `TPM` البيضاء والحمراء مع منع الإغلاق دون إجراء جذري موثق وحماية رتابة الوقت.
    4. **مصفوفة تعدد المهارات والخطر البشري (`src/domain/hr/PolyvalenceBusFactorEngine.ts`):** مقياس `ILUO (0–4)`، رصد `Bus Factor` لكل آلة حرجة، واقتراح أفضل ثنائي (مدرب/متدرب).
    5. **بوابة المعايرة المترولوجية (`src/domain/metrology/CalibrationMetrologyGate.ts`):** معيار `ISO 10012`، رفض الأجهزة المحجورة والمنتهية، نطاق الحراسة `ISO 14253-1`، وفحص `TUR >= 4.0`.
    6. **شلال الخسائر الست الكبرى (`src/domain/executive/OeeSixBigLossesEngine.ts`):** تفكيك وقت الوردية والدرهم (`MAD`) وتحقيق `OEE = A × P × Q` مع حفظ الزمن الكلي.
    7. **سجل الفروقات الإلحاقي (`src/infrastructure/storage/DeltaWalSnapshotStore.ts`):** كتابة تفاضلية `O(1)`، بصمة `FNV-1a`، استرجاع تاريخي `reconstructAtSequence`، طي تلقائي، وتحقق عند استعادة الحزم.
    8. **المخزن العمودي (`src/infrastructure/storage/ColumnarTelemetryStore.ts`):** أعمدة `TypedArrays` متجاورة لمسح `MTTR`/التكلفة دون تخصيص كائنات في حلقة البحث.
    9. **الفهرس المقلوب متعدد الأبعاد (`src/infrastructure/storage/MultiKeyRelationalIndex.ts`):** تقاطع فهارس مقلوبة مرتب من المجموعة الأصغر (`Cardinality-Ordered Short-Circuit`).
    10. **جسر التخزين الهجين (`src/infrastructure/storage/OpfsWorkerStorageBridge.ts`):** خلفية `OPFS`، مظروف `NXWL` برأس `41` بايت وبصمة `SHA-256`، ضغط `CompressionStream('gzip')`، أقفال `navigator.locks`، بث `BroadcastChannel`، ودعم `Zero Silent Seed`.
    11. **بروتوكولات الوكيل الـ 11 (`.agents/skills/*.md`):** جدول التوجيه الديناميكي المدمج في `AGENTS.md` (القسم 4) بجانب المهارات الـ 16 القائمة.

---

## 18. الحدود الهندسية الصريحة (`Explicit System Boundaries`)

التزاماً بالشفافية الهندسية أمام المستثمرين والمطورين:
1. **منصة ويب تشغيلية أولاً (`Web-First Operational Platform`):** يعمل النظام بكامل قدراته عبر المتصفح مع تخزين هجين (`Memory Cache + localStorage + IndexedDB`) وخادم Node/Express محلي (`server.ts`).
2. **نطاق التشغيل الشبكي المحلي (`LAN Host Scope`):** يوفر الخادم الحالي كتابة ذرية متسلسلة (`writeQueue` إلى `gmao_state.json`) ورقم إصدار (`version`) وكشف تعارض (`HTTP 409`) وبث إشعارات تحديث (`SSE`). هذا التصميم مناسب لمزامنة عدة أجهزة داخل ورشة أو مصنع محلي، لكنه ليس قاعدة بيانات علائقية موزعة (`PostgreSQL / Cloud SQL`) لآلاف المستخدمين المتزامنين في نفس اللحظة.
3. **التقييم المالي التشغيلي وليس المحاسبة القانونية (`Operational Valuation vs. Financial ERP`):** يحسب النظام تكلفة قطع الغيار المستهلكة، قيمة المخزون الحالي، الميزانيات التشغيلية، وتكلفة ساعات الصيانة لأغراض الضبط الصناعي وإدارة المصنع، ولا يدّعي استبدال برامج المحاسبة القانونية والفوترة الضريبية (`SAP FI/CO` أو `ERP` المالي).

