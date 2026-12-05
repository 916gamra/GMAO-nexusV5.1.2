# 🏭 سجل دمج المعايير الصناعية العالمية — `GMAO/EAM Nexus v5.1.3`
## (`ISO 14224` • `EN 13306` • `IEC 81346` • `ISO 22745 / eCl@ss`) — ✅ مكتمل ومُتحقَّق منه

> **حالة التنفيذ النهائية:** **مكتمل 100% (الموجات 1 و2 و3 و4 + إغلاق البقايا `R1–R5` + جسر `Type A .xlsx` ومجلد `GMAO_Data/`).**
> - **الضمانات المحفوظة:** `SSOT`, `Zero Silent Seed`, `IncrementalStockIndex`, الفصل الثلاثي `Components / Parts / PDR`, `3-Tier Asset/Blueprint`, `Maker-Checker / SOLO_DIRECT`, `WorkOrderStateMachine`, و`AUDIT_EVENTS`.
> - **التحقق الآلي المنجز:** اجتازت جميع بوابات الجودة (`typecheck`, `typecheck:server`, `typecheck:strict`, `eslint`, `vitest` بـ `146` ملف اختبار / `1,000` اختبار ناجح، و`vite build`).

---

## 0. ثوابت عدم الكسر (Non-Negotiable Invariants Across All 4 Waves)

1. **التوافق العكسي الكامل (100% Backward Compatibility):** جميع الحقول الجديدة في الكيانات (`CorrectiveInterventionItem`, `PreventiveTaskItem`, `ICompTemplate`, `MachineElement`, `IWarehouseItem`, `IStockItem`) تكون **اختيارية (`?`)** حتى تبقى كافة السجلات والنسخ الاحتياطية وملفات `Type A` القديمة صالحة 100% دون ترحيل قسري.
2. **لا تعديل على معادلة المخزون:** تبقى معادلة `IncrementalStockIndex` (`stockActuel = stockInitial + entrées − sorties`) محصّنة؛ ولا يجوز لأي عملية `Swap` لأعضاء `Components` أو `Parts` أن تمس أرصدة `rawStock`.
3. **لا تعديل صامت للبيانات:** اقتراحات `MTBF ➔ PM` أو ترقية الحرجية `Auto-Criticality` أو تعميم مهام `CompTemplate` (`Master Update`) تعمل دوماً بنظام **المعاينة والموافقة الصريحة (`Proposal ➔ Explicit User Confirm`)** مع تسجيل حدث تدقيق في `STORAGE_KEYS.AUDIT_EVENTS`.
4. **مزامنة `SSOT` و`LAN Host`:** إذا أُضيف أي مفتاح تخزين جديد في `STORAGE_KEYS` (`src/infrastructure/persistence/storageKeys.ts`)، يجب إضافته بالتوازي في:
   - `DataGateway.ts` (الحفظ، القراءة، و`clearAllForRealFactory`)
   - `ALLOWED_ENTITIES` في `src/server/types.ts` وسياسة الصلاحيات في `src/core/security/serverRbacPolicy.ts`
   - اختبارات التكامل والـ `Empty Factory Clear`.
5. **احترام `SOLO_EXPERT` و`TEAM_FULL`:** كل شاشة أو إجراء جديد يجب أن يعمل بسلاسة في كلا الوضعين دون كسر مسار `SOLO_DIRECT` أو قيود `RBAC` لـ `OPERATEUR / TECHNICIEN / VIEWER`.

---

## الموجة 1 (الأولوية القصوى): ترميز الأعطال القياسي `ISO 14224` وشجرة التشخيص المتسلسلة (`FMEA Cascading`)

### 1.1 المشكلة والهدف الهندسي
حالياً يعتمد التصحيحي على فئات عامة (`M/E/H/P` في `seedPanneByCategory.json`) ونص حر في `anomalie` و`cause_racine`، مما يمنع تجميع الأسباب الجذرية آلياً عبر المصنع (مثل اكتشاف أن 35% من الأعطال عبر 12 آلة سببها `LUB` نقص تزييت).
الهدف: اعتماد نموذج المحاور الأربعة القياسي (`ISO 14224 Annex B`) مع اختيار متسلسل سريع (< 15 ثانية) ومفلتر تلقائياً حسب نوع العضو/القالب.

### 1.2 النموذج البياني والمفاتيح (`Types & Persistence`)
- **توسيع `CorrectiveInterventionItem` في `src/types/store.ts`:**
  ```ts
  subsystem_code?: 'SYS-CTRL' | 'SYS-PWR' | 'SYS-MECH' | 'SYS-UTIL';
  failure_mode_code?: string;       // e.g. 'FTS' | 'OVH' | 'VIB' | 'ELP' | 'BRK' | 'ERR' | 'LOO' | 'NOI'
  failure_cause_code?: string;      // e.g. 'WEA' | 'LUB' | 'OVL' | 'MIS' | 'MNT' | 'ENV' | 'ELE' | 'MAT'
  maintenance_action_code?: string; // e.g. 'RPL' | 'REP' | 'ADJ' | 'CLN' | 'RST' | 'LUB' | 'MOD'
  ```
- **إنشاء خدمة القاموس المعياري والتعلم الذاتي:**
  - الملف المقترح: `src/domain/corrective/iso14224FailureCatalog.ts`
  - يحتوي على القاموس الأساسي الثابت (`ISO14224_MODES`, `ISO14224_CAUSES`, `ISO14224_ACTIONS`) + خريطة الربط الذكي:
    - `Domain/CompFamily ➔ Allowed Failure Modes` (مثلاً: المحركات تظهر `OVH, VIB, FTS, ELI` لا أعطال الهيدروليك).
    - `Failure Mode ➔ Suggested Causes` (مثلاً: `VIB` يقترح `WEA`, `MIS`, `LOO`).
    - `Cause ➔ Suggested Action` (مثلاً: `WEA` يقترح `RPL`).
  - دعم **الأكواد المخصصة (`Custom Codes`)** عبر مفتاح جديد اختياري في `STORAGE_KEYS` (`ISO14224_CUSTOM_CODES: 'gmao_iso14224_custom_codes_v1'`) مع السماح لـ `ADMIN / RESPONSABLE_MAINTENANCE` بالإضافة فقط (`+ Ajouter un code`).

### 1.3 نقاط التكامل في الواجهة والتحليلات
1. **`DemandesInterventionTab.tsx` و`InterventionLiveTab.tsx` و`BonsTravailTab.tsx`:**
   - إضافة شريط اختيار سريع (`ISO 14224 Coding Bar`): `Mode` ➔ `Cause` ➔ `Action` بجانب الحقول الحالية (مع إبقاء `anomalie` و`cause_racine` مدعومَين تلقائياً أو يدوياً للتوافق العكسي).
   - عند اختيار `id_composant` مرتبط بـ `CompTemplate`، تُفلتر القوائم تلقائياً حسب `domaine_technique` أو `fmea_profile_code` للقالب.
2. **`AnalyseCorrectiveTab.tsx` و`CorrectiveCalculationService.ts`:**
   - إضافة لوحة **«Pareto الأسباب الجذرية (`Root Cause Analytics — ISO 14224`)»** تعرض أعلى الأسباب الجذرية (`WEA / LUB / OVL / MIS...`) بعدد الأعطال وساعات التوقف ونسبتها المئوية التراكمية (`80/20`).
   - إظهار شارة شفافية لعدد التدخلات غير المرمّزة (القديمة) دون إفساد النسب.

### 1.4 معايير القبول والاختبارات (Wave 1 Exit Criteria)
- ملف اختبار جديد: `src/tests/unit/Iso14224FailureCatalog.test.ts` يغطي:
  - التصفية المتسلسلة حسب نوع العضو (`Moteur` vs `Pompe Hydraulique`).
  - حفظ/استرجاع الأكواد المخصصة وصفر بقايا بعد `clearAllForRealFactory`.
  - حساب `Root Cause Pareto` بدقة مع تجاهل السجلات غير المغلقة أو المرفوضة (`isUnapprovedFieldClaim`).
  - التوافق الكامل مع التدخلات القديمة الخالية من أكواد `ISO 14224`.

---

## الموجة 2: معايير `EN 13306` في بطاقة الصيانة الوقائية ومحرك الوراثة من `CompTemplate`

### 2.1 المشكلة والهدف الهندسي
حالياً تنشر الخطط الوقائية من `Blueprint` الآلة، بينما يملك `CompTemplate` لوحة بيانات غنية (`courant_nominal_a`, `tension_nominale`, `indice_protection`, `type_fixation`) غير مستغلة تلقائياً في توليد المهام الوقائية أو ضبط عتبات القبول، كما تفتقر بطاقة المهمة الوقائية إلى حالتَي التشغيل/الإيقاف ومعيار القبول القياسي.

### 2.2 النموذج البياني (`Types & Domain`)
- **توسيع `PreventiveTaskItem` و`IPreventiveActionCatalogItem` في `src/types/store.ts`:**
  ```ts
  iso_activity_code?: 'INS' | 'MON' | 'LUB' | 'CLN' | 'ADJ' | 'RPL';
  strategy_type?: 'SYSTEMATIC' | 'CBM'; // EN 13306
  machine_condition?: 'RUNNING' | 'SHUTDOWN';
  acceptance_criteria?: string;         // e.g. 'I <= 15 A' | 'T < 70°C' | 'Vib < 2.8 mm/s'
  inherited_from_comp_template_id?: string;
  ```
- **توسيع `ICompTemplate` في `src/types/domain.ts`:**
  ```ts
  default_pdr_slots?: Array<{
    slot_code: string;        // e.g. 'BRG-FRONT', 'BRG-REAR', 'SEAL-KIT'
    label: string;            // e.g. 'Roulement Avant'
    default_pdr_ref?: string; // optional SKU from rawStock
    qte?: number;
  }>;
  default_pm_tasks?: Array<{
    id: string;
    titre: string;
    iso_activity_code: 'INS' | 'MON' | 'LUB' | 'CLN' | 'ADJ' | 'RPL';
    strategy_type: 'SYSTEMATIC' | 'CBM';
    machine_condition: 'RUNNING' | 'SHUTDOWN';
    frequence?: string;
    compteur_seuil_intervalle?: number;
    acceptance_criteria_template?: string; // supports '{{courant_nominal_a}}', '{{tension_nominale}}'
    default_pdr_refs?: Array<{ ref: string; qte: number }>;
  }>;
  ```

### 2.3 محرك الوراثة والتعميم المركزي (`Inheritance & Master Update`)
- **الملف المقترح:** `src/application/services/preventive/ComponentTemplateInheritanceService.ts`
- **دالتان نقيتان + طبقة تطبيق محمية:**
  1. `instantiatePmTasksFromCompTemplate(template, machine, warehouseItem)`:
     - تستنسخ `default_pm_tasks` للعضو الجديد المركّب على الآلة.
     - تستبدل المتغيرات الديناميكية تلقائياً من بطاقة العضو/القالب (مثلاً `I <= {{courant_nominal_a}} A` ➔ `I <= 15 A`).
     - تحترم حارس منع التكرار (`idempotency key`: `machineId + componentId + templateTaskId`).
  2. `previewMasterUpdatePropagation(template, machines, warehouseItems, existingTasks)`:
     - تحسب عدد الآلات والأعضاء المطابقة للقالب والمهام الجديدة التي ستُضاف **دون تعديل أي مهمة خصّصها المستخدم يدوياً**.
     - عند موافقة `ADMIN / RESPONSABLE_MAINTENANCE`، تضيف المهام الجديدة وتوثق العملية في `AUDIT_EVENTS`.

### 2.4 نقاط التكامل في الواجهة
- **`CompTemplateView.tsx`:** تبويب/قسم «Plan PM Standard & Slots PDR» + زر «Propager aux machines équipées (Master Update)» مع نافذة معاينة.
- **`PreventiveView.tsx` و`PreventiveReferentielView.tsx`:** شارة واضحة `En marche (RUNNING)` مقابل `Arrêt requis (SHUTDOWN)`، كود النشاط `ISO 14224` (`INS/MON/LUB/CLN/ADJ/RPL`)، وفلتر «Travaux nécessitant arrêt» لتنسيق نوافذ التوقف مع الإنتاج، وعرض `acceptance_criteria` في نافذة التنفيذ.

### 2.5 معايير القبول والاختبارات (Wave 2 Exit Criteria)
- `src/tests/unit/ComponentTemplateInheritance.test.ts`:
  - اختبار الاستبدال الديناميكي لـ `courant_nominal_a` داخل `acceptance_criteria`.
  - اختبار منع التكرار عند إعادة التشغيل أو إعادة التركيب.
  - اختبار `Master Update` (إضافة المهام الناقصة فقط دون مسح أو استبدال مهام مخصصة مسبقاً) + توثيق `AUDIT_EVENTS`.

---

## الموجة 3: طبقة الأنظمة الفرعية (`IEC 81346`)، الموقع الوظيفي الثابت (`Tag`)، والتدوير الذري (`Atomic Asset Swap`)

### 3.1 المشكلة والهدف الهندسي
حالياً ترتبط الأعضاء (`IWarehouseItem` حيث `nature === 'COMPONENT'`) بالآلة عبر `id_machine_registered` وحقل نصي حر `emplacement`. عند فك محرك لإرساله للّف (`EN_BOBINAGE`) وتركيب محرك احتياطي مكانه، لا يوجد كيان «موقع وظيفي ثابت (`Functional Tag`)» يفصل هوية الموقع داخل الآلة عن الرقم التسلسلي للمحرك الفيزيائي، ولا توجد عملية `Swap` ذرية بضغطة زر.

### 3.2 النموذج البياني (`Types & Tagging`)
- **توسيع `MachineElement` (`src/types/store.ts`) و`IWarehouseItem` (`src/types/domain.ts`):**
  ```ts
  subsystem_code?: 'SYS-CTRL' | 'SYS-PWR' | 'SYS-MECH' | 'SYS-UTIL';
  functional_tag?: string; // e.g. 'MAC01-PWR-M01' (auto-generated IEC 81346 style, editable)
  swap_history?: Array<{
    date: string;
    action: 'MOUNT' | 'UNMOUNT' | 'SWAP_OUT' | 'SWAP_IN';
    machine_id: string;
    functional_tag: string;
    counterpart_item_id?: string;
    reason?: string;
    actor?: string;
  }>;
  ```
- **مولد الترقيم الآلي (`Auto-Tagging`):**
  - دالة نقية `generateFunctionalTag(machineCode, subsystemCode, elementPrefix, existingTags)` تولّد رمزاً فريداً غير متكرر مثل `MAC01-PWR-M01`، `MAC01-CTRL-PLC01`، `MAC01-MECH-RED01`.

### 3.3 خدمة التدوير الذري (`Atomic Asset Swap`)
- **الملف المقترح:** `src/application/services/warehouse/AssetSwapService.ts`
- **الدالة الأساسية:** `executeAtomicComponentSwap({ outgoingItem, incomingItem, machine, functionalTag, outgoingNextStatus, reason, actor })`
- **الشروط الصارمة (Make Illegal States Unrepresentable):**
  1. يجب أن يكون `outgoingItem` مركّباً (`MONTE`) على نفس الآلة و`incomingItem` متاحاً (`EN_RESERVE` أو `DISPONIBLE`) ومن نوع `COMPONENT`.
  2. في معاملة واحدة متكاملة على `warehouseItems` و`machineElementsLedger`:
     - يُفك `outgoingItem` وتُحدَّث حالته إلى `EN_BOBINAGE` أو `EN_RESERVE` أو `REFORME` مع تسجيل حدث `SWAP_OUT` في `swap_history` (يحتفظ بكامل تاريخه وأعطاله).
     - يُركَّب `incomingItem` على نفس `id_machine_registered` ونفس `functional_tag` ونفس `subsystem_code` بحالة `MONTE` مع حدث `SWAP_IN` وإعادة تثبيت `compteur_installation` على العداد الحالي للآلة (`resolveInstallationCounter`).
     - يُربط `outgoingItem` تلقائياً بمسار `SortieExterneService` إذا اختار المستخدم `EN_BOBINAGE`.
     - يُسجل حدث تدقيق شامل `ASSET_SWAP` (`before / after`) في `STORAGE_KEYS.AUDIT_EVENTS`.
     - **لا تُمسّ أرصدة `rawStock` مطلقاً.**

### 3.4 تحسينات `NexusEngine` والالتقاط التصاعدي (`Bottom-Up`)
- إضافة وضع عرض اختياري في `NexusView`: **تجميع حسب الأنظمة الفرعية (`SYS-CTRL / SYS-PWR / SYS-MECH / SYS-UTIL`)** فوق شجرة `buildNexusHierarchyTree` (`Organe ➔ PDR`).
- عند تسجيل عطل في `InterventionLiveTab` على آلة بلا شجرة مكتملة، إتاحة تحديد النظام الفرعي + إضافة القطعة المستبدلة إلى `machineElementsLedger` مباشرةً بنقرة واحدة (مع احترام `Zero Silent Seed`).

### 3.5 معايير القبول والاختبارات (Wave 3 Exit Criteria)
- `src/tests/unit/AssetSwapAndFunctionalTag.test.ts`:
  - منع `Swap` لمحرك غير متاح (`EN_BOBINAGE` أو مركّب على آلة أخرى).
  - بقاء تاريخ `outgoingItem` سليماً 100% بعد الفك، وتوارث `incomingItem` نفس `functional_tag` وتثبيت `compteur_installation`.
  - التحقق من عدم تغيّر `rawStock` وتسجيل `AUDIT_EVENTS`.

---

## الموجة 4: الذكاء الرياضي للحلقة المغلقة (`Item-Level MTBF ➔ PM` + `Auto-Criticality` + `ISO 22745 Noun-Modifier`)

### 4.1 ترقية `detectPreventiveRecommendations` إلى حساب `MTBF` رياضي
- **الملف المستهدف:** `src/domain/corrective/services/CorrectiveCalculationService.ts`
- **التحسين الهندسي:**
  - بدلاً من الاعتماد فقط على العدد الثابت (`≥ 3` أعطال)، تُجمع التدخلات المعتمدة والمغلقة حسب المفتاح `(machineCode, targetRef/organe, failure_mode_code?)` مرتبة زمنياً.
  - عند وجود فترتين زمنيتين صالحتين على الأقل (`≥ 3` أحداث بتواريخ مختلفة صالحة `Δt > 0` أيام، أو قراءات عداد صالحة):
    - حساب `empiricalMtbfDays = mean(Δt_days)` (مع فحص الاستقرار العددي: استبعاد القيم الشاذة الصفرية `Δt <= 0` والتقريب لعدد صحيح).
    - اقتراح التردد الوقائي الآمن: `recommendedIntervalDays = Math.max(7, Math.round(empiricalMtbfDays * 0.8))` (مع تحويله لأقرب دورية قياسية: `1S`, `2S`, `1M`, `2M`, `3M`, `6M`).
    - إظهار المعادلة والبيانات الداعمة بشفافية للمستخدم: مثلاً *«Courroie A37 — MTBF observé : 90 j (3 pannes) ➔ Proposition PM : tous les 72 j (0.8 × MTBF)»*.

### 4.2 اقتراحات الحرجية التلقائية (`Auto-Criticality Proposals — ABC`)
- **الملف المقترح:** `src/domain/stock/autoCriticalityService.ts`
- يحلل التداخل بين `correctiveInterventions` المعتمدة و`rawStock` (`IStockItem`):
  - إذا تسببت قطعة حالياً مصنفة `B` أو `C` في توقف آلة حرج (`arret_machine === true`) يتجاوز عتبة معينة (مثلاً `≥ 2` توقفات أو `≥ 4h` توقف تراكمي خلال 12 شهراً)، يُولّد اقتراح ترقية إلى `criticite: 'A'` مع تبرير رقمي واضح.
  - **حماية الحوكمة:** تُعرض الاقتراحات كبطاقة قرار في `AnalyseCorrectiveTab` / `StockView` مع زر **«Valider passage en Classe A»** (فقط لـ `ADMIN / RESPONSABLE_MAINTENANCE / RESPONSABLE_MAGASIN`) ويُوثّق التغيير في `AUDIT_EVENTS`.

### 4.3 مولّد التسمية القياسية وكاشف التكرار (`ISO 22745 / eCl@ss Noun-Modifier`)
- **الملف المقترح:** `src/domain/stock/nounModifierService.ts`
- دالتان نقيتان:
  1. `formatNounModifierDesignation({ groupLabel, typeLabel, specs, oemRef })`: يولّد معاينة تسمية قياسية مثل `ROULEMENT, A BILLES, 6205-2RS (SKF)` قابلة للاعتماد بنقرة واحدة في نموذج إضافة/تعديل `PDR` (مع إبقاء حرية التعديل للمستخدم).
  2. `findSimilarStockItems(candidate, existingStockItems)`: يكشف التشابه العالي عبر تطبيع الحروف والأبعاد والمرجع الأصلي (`ref_constructeur` / `code_equivalents`) ويعرض تحذيراً فورياً (*«Article similaire détecté : PDR-014 — Roulement 6205-2RS»*) لمنع تكرار القطع في المستودع.

### 4.4 معايير القبول والاختبارات (Wave 4 Exit Criteria)
- `src/tests/unit/ClosedLoopReliabilityAndMdm.test.ts`:
  - اختبار دقة `empiricalMtbfDays` وحدوده الحدية (تواريخ متطابقة، عطل واحد، تواريخ غير مرتبة، `0.8 × MTBF` بحد أدنى 7 أيام).
  - اختبار اقتراحات `Auto-Criticality` وعدم تعديل `rawStock` تلقائياً دون اعتماد.
  - اختبار `Noun-Modifier` وكاشف التكرار ضد تباين المسافات وحالة الأحرف والتشكيل (`NFD`).

---

## 5. مصفوفة الإنجاز والتحقق النهائية (Waves 1–4 + R1–R5 — ✅ مكتملة ومُتحقَّق منها)

| المرحلة | الحالة | أبرز الملفات والخدمات المُنفَّذة فعلياً | الاختبارات الآلية المُثبتة |
| :---: | :---: | :--- | :--- |
| **الموجة 1 (`ISO 14224`)** | ✅ **مكتملة** | `iso14224FailureCatalog.ts`, `Iso14224CodingBar.tsx`, `ISO14224_CUSTOM_CODES` في `storageKeys.ts` / `DataGateway.ts` / `server/types.ts` (46 كياناً) / `GMAO_Data/config/system_flags.json`, `computeIso14224RootCausePareto`, وتنبيه `TEAM_FULL` في `BtValidationReviewModal` | `src/tests/unit/Iso14224FailureCatalog.test.ts` |
| **الموجة 2 (`EN 13306`)** | ✅ **مكتملة** | `ComponentTemplateInheritanceService.ts` (`normalizeEn13306StrategyType`, `normalizeIsoActivityCode`, وراثة `default_pm_tasks` عند التركيب/التبديل + `Master Update` المحمي بـ `RBAC`), حراسة تعارض `Blueprint`, شارات وفلتر `SHUTDOWN`, ودورية `Bimestriel (2M)` | `src/tests/unit/ComponentTemplateInheritance.test.ts` |
| **الموجة 3 (`IEC 81346`)** | ✅ **مكتملة** | `functionalLocationTag.ts`, `AssetSwapService.ts` (`SWAP_OUT`/`SWAP_IN`, `swap_history`, صفر مساس بـ `rawStock`, `AUDIT_EVENTS`), تجميع الأنظمة الفرعية `SYS-CTRL/PWR/MECH/UTIL` في `NexusView`, والتقاط `Bottom-Up` في `machineElementsLedger` | `src/tests/unit/AssetSwapAndFunctionalTag.test.ts` |
| **الموجة 4 (`MTBF ➔ PM` / `ABC` / `ISO 22745`)** | ✅ **مكتملة** | `CorrectiveCalculationService.ts` (`0.8 × MTBF`, `1S..6M` بما فيها `2M Bimestriel`), `autoCriticalityService.ts` (`B/C ➔ A` محمي بـ `stock.edit`), `nounModifierService.ts` (`formatNounModifierDesignation`, `findSimilarStockItems`) | `src/tests/unit/ClosedLoopReliabilityAndMdm.test.ts` |
| **إغلاق البقايا (`R1–R5`) وتكامل التخزين و`Type A .xlsx`** | ✅ **مكتملة** | تطبيع `iso_activity_code`، دعم `Bimestriel (2M)` في المجدول والواجهات، أعمدة `PM_ACTIONS` و`COMP_TEMPLATES` في `typeAExcelBridge.ts` والقوالب الرسمية، حفظ `financialBudgetsByYear` و`exchangeRates` و`iso14224CustomCodes` في `GMAO_Data/`، ومزامنة `Guide Utilisateur` | `UnifiedImportPipeline.test.ts` (47) + `FolderStoreEngine.test.ts` (20) + كامل الحزمة (**146 ملفاً / 1,000 اختبار**) |
