# 🧠 محركات هندسة الموثوقية والجدولة والمحاكاة المتقدمة — Next-Gen APM / EAM Engines (`v5.1.3`)

> **المرجعية الهندسية:** توثّق هذه الوثيقة المحركات الخمسة المتقدمة المُنفَّذة كلياً بلغة **TypeScript Strict (Tier-3)** وبـ **صفر تبعيات خارجية (`Zero External Dependencies`)** للعمل 100% دون اتصال (`Offline-First`) داخل المتصفح وخادم الشبكة المحلية (`LAN Host`) في **NEXUS GMAO v5.1.3**.

---

## 1. خريطة المحركات الخمسة والربط الفعلي بالواجهات (`SSOT ➔ Adapter ➔ UI`)

| # | المحرك الهندسي | ملف النواة (`Domain / Infrastructure`) | محوّل ربط `SSOT` (`Adapter / Bridge`) | التكامل الفعلي مع الواجهة (`UI`) | حالة الربط |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **1** | **محرك تحليل موثوقية ويبول (`Weibull Reliability Engine`)** | `src/domain/reliability/WeibullReliabilityEngine.ts` | `src/application/services/apm/ApmIntelligenceAdapter.ts` (`analyzeFleetWeibull`) | • التبويب السابع في المالية: `FinanceApmLifecycleSubTab.tsx` (`#finance` ➔ `Simulation ISO 55000 & Weibull`)<br>• جدول موثوقية الأسطول في التحليلات التصحيحية: `LotoBlastRadiusGraphCard.tsx` (`AnalyseCorrectiveTab.tsx`) | ✅ مدمج ومربوط بالواجهة |
| **2** | **الجدولة المثلى المقيدة (`Constraint-Based Auto-Scheduler`)** | `src/domain/scheduling/ConstraintMaintenanceScheduler.ts` | `src/application/services/apm/ApmIntelligenceAdapter.ts` (`optimizeMaintenanceScheduleFromStore`) | • بطاقة الجدولة الذكية داخل الصيانة الوقائية: `PreventiveAutoSchedulerPanel.tsx` (`PreventiveView.tsx` أسفل `PmJobKittingPanel`) | ✅ مدمج ومربوط بالواجهة |
| **3** | **بيان التبعية السببية `IEC 81346` (`LOTO Blast Radius & Root Cause LCA`)** | `src/domain/graph/AssetDependencyGraphEngine.ts` | `src/application/services/apm/ApmIntelligenceAdapter.ts` (`buildPlantDependencyGraph`, `previewLotoIsolation`) | • بطاقة التبعية السببية ومحاكاة أثر `LOTO` واستنتاج السبب الجذري `LCA`: `LotoBlastRadiusGraphCard.tsx` داخل `AnalyseCorrectiveTab.tsx` | ✅ مدمج ومربوط بالواجهة |
| **4** | **محرك التزامن الموزّع دون اتصال (`CRDT: HLC + LWW-Element-Map + PN-Counter`)** | `src/infrastructure/crdt/WorkOrderCrdtDocument.ts` | `src/infrastructure/crdt/lanCrdtBridge.ts` (`mergeWorkOrderReplicasWithGuard`, `reconcileOfflineStockPnCounters`) | • نواة جسر تزامن مجربة رياضياً بخصائص `fast-check` (التبديل، التجميع، الإديمبوتنس) مع حارس `Maker-Checker` وعدم سالبية المخزون؛ يعمل خادم `LAN` الحي حالياً عبر `lanStateMergeService.ts` + `HTTP 409 OCC` و`SyncQueueService`، ويمثّل `lanCrdtBridge.ts` الطبقة الجاهزة للترقية التدريجية لحقول أوامر العمل والمخزون دون كسر توافق المخطط الحالي. | ✅ نواة + جسر مختبَر (جاهز للترقية التدريجية على LAN) |
| **5** | **محاكاة دورة حياة الأصول `ISO 55000` (`Monte Carlo Lifecycle Simulator`)** | `src/domain/finance/MonteCarloLifecycleSimulator.ts` | `src/application/services/apm/ApmIntelligenceAdapter.ts` (`buildMonteCarloParamsForMachine`, `simulateMachineLifecycle`) | • التبويب السابع في المالية: `FinanceApmLifecycleSubTab.tsx` (`data-testid="finance-tab-apm-lifecycle"`) داخل `FinanceView.tsx` مع منحنى `SVG` متجاوب لـ `EAC` و`OPEX P95` وسقف الميزانية وسنة الاستبدال المثلى | ✅ مدمج ومربوط بالواجهة |

---

## 2. التفاصيل الرياضية والمعمارية لكل محرك

### 1) محرك موثوقية ويبول (`WeibullReliabilityEngine.ts`)
- **المشكلة التي يحلّها:** المتوسط البسيط `MTBF` يفترض معدل أعطال ثابتاً عبر عمر الأصل، وهو افتراض غير دقيق ميكانيكياً وكهربائياً.
- **التنفيذ الخوارزمي:**
  - تقدير معاملي ويبول ($\beta$ معامل الشكل و$\eta$ العمر المميز) بطريقة **الانحدار الترتيبي بوسطاء برنارد (`Bernard Median Ranks RRY`)**: $F_i = \frac{i - 0.3}{n + 0.4}$ مع دعم الملاحظات المبتورة يميناً (`Right-Censored Observations` للآلات العاملة حالياً دون عطل).
  - حساب العمر المتوسط للفشل **MTTF** عبر تقريب دالة غاما بـ **Lanczos Approximation**: $\text{MTTF} = \eta \cdot \Gamma\left(1 + \frac{1}{\beta}\right)$، وحساب عمر $B_{10} = \eta \cdot (-\ln 0.9)^{1/\beta}$.
  - تصنيف نظام الأعطال تلقائياً (`FailureRegime`):
    - `INFANT_MORTALITY` ($\beta < 0.85$): أعطال مبكرة (تركيب/جودة) — الصيانة الوقائية الدورية غير مجدية وقد تزيد الأعطال.
    - `RANDOM` ($0.85 \le \beta \le 1.15$): أعطال عشوائية — يُفضَّل الرصد الشرطي `CBM` على الصيانة الزمنية الثابتة.
    - `WEAR_OUT` ($\beta > 1.15$): تآكل متسارع — الصيانة الوقائية المجدولة مجدية اقتصادياً (`pmRecommended = true`).
  - حساب احتمال الفشل الشرطي خلال الأفق القادم $\Delta t$ انطلاقاً من العمر الحالي $t_0$:
    $$P(T \le t_0 + \Delta t \mid T > t_0) = 1 - \exp\left(\left(\frac{t_0}{\eta}\right)^\beta - \left(\frac{t_0 + \Delta t}{\eta}\right)^\beta\right)$$

### 2) الجدولة المثلى بالقيود (`ConstraintMaintenanceScheduler.ts`)
- **القيود الصارمة (`Hard Constraints`) التي لا تُكسر أبداً:**
  1. توافق المهارة والتأهيل المطلوب (`SkillCode` مثل `ELEC`, `MECH`, `HYDR`, `AUTO`, `INST`, `WELD`).
  2. عدم تجاوز سعة الوردية القصوى لكل فني (`availableHours`).
  3. منع جدولة أي أمر عمل ينقصه تجهيز قطع الغيار (`kitReady === false` ➔ مؤجّل بسبب `KIT_NOT_READY`).
  4. اشتراط نافذة توقف إنتاج مناسبة (`ShutdownWindow`) للأوامر التي تتطلب توقف الآلة (`requiresShutdown === true`).
- **الخوارزمية:** بناء حل أولي جشع موزون بالمخاطر (`riskScore`) متبوعاً بتحسين **التلدين المحاكى الحتمي (`Deterministic Mulberry32 Simulated Annealing`)** لتقليل دالة الهدف الكلية (مجموع المخاطر غير المجدولة + اختلال توازن الأحمال بين الفنيين) مع تفسير صريح لسبب تأجيل كل أمر عمل غير مسند.

### 3) بيان التبعية السببية `IEC 81346` (`AssetDependencyGraphEngine.ts`)
- **تمثيل الشبكة:** رسم موجه لا دوري (`DAG`) يربط بين المرافق والآلات والأعضاء عبر علاقات التغذية (`POWER`, `COMPRESSED_AIR`, `COOLING_WATER`, `CONTROL_SIGNAL`, `MECHANICAL_DRIVE`, `MATERIAL_FLOW`).
- **ضمان اللا-دورية (`Cycle Detection`):** التحقق بخوارزمية **Kahn's Topological Sort** لمنع أي حلقة تبعية دائرية.
- **حساب نطاق تأثير العزل الطاقي (`computeLotoBlastRadius`):** اجتياز آمن للشبكات الماسية (`Diamond-Safe BFS`) يجمع كل الأصول المتضررة نزولاً دون تكرار ويحسب مجموع خسارة توقف الإنتاج بالساعة (`totalHourlyLoss`) قبل تنفيذ قفل `LOTO`.
- **استنتاج السبب الجذري المشترك (`inferCommonRootCause`):** عند توقف عدة آلات معاً في وقت واحد، يبحث المحرك عن الأسلاف المشتركة الأعمق (**LCA — Lowest Common Ancestor**) لتمييز عطل مرفق مشترك (مثل ضاغط هواء أو لوحة كهرباء) عن أعطال متزامنة مستقلة.

### 4) محرك التزامن الموزّع دون اتصال (`WorkOrderCrdtDocument.ts` & `lanCrdtBridge.ts`)
- **ساعة منطقية هجينة (`HybridLogicalClock`):** ترتّب الأحداث بين أجهزة ميدانية قد تعاني من انحراف ساعة الجهاز (`Clock Skew`) عبر ثلاثية `(physicalMs, logicalCounter, nodeId)`.
- **خريطة سجلات الحقول (`LWW-Element-Map` داخل `WorkOrderCrdtDocument<TFields>`):** دمج حقل بحقل مع ضمان الخصائص الجبرية الثلاث (`Commutativity`, `Associativity`, `Idempotence`) بحيث لا يمسح تعديل فني لحقل الملاحظات تعديل مشرف لحقل قطع الغيار.
- **عداد مخزون موزع (`DistributedStockPnCounter`):** فصل تراكمي للإدخالات ($P$) والإخراجات ($N$) يحقق معادلة المخزون `stockInitial + ΣP - ΣN` مع تقييد عدم السالبية (`Math.max(0, ...)`) ومنع فقدان أي حركة مسجلة دون اتصال.
- **حارس `Maker-Checker` (`lanCrdtBridge.ts`):** يمنع أي نسخة قديمة غير متصلة من إرجاع حالة أمر عمل معتمد أو مغلق (`CLOTURE` / `APPROVED`) إلى حالة مفتوحة.

### 5) محاكاة دورة حياة الأصول `ISO 55000` (`MonteCarloLifecycleSimulator.ts`)
- **المنهجية:** محاكاة عشوائية حتمية البذرة (`Mulberry32 PRNG`) لمئات المسارات عبر أفق زمني قابل للتخصيص (حتى 15 سنة) باستخدام التوليد العكسي الشرطي لتوزيع ويبول لكل عام، مع حاجز تشبّع فيزيائي (`MAX_FAILURES_PER_YEAR = 365`) يضمن استجابة فورية للواجهة حتى عند نسب `age/eta` المتطرفة.
- **المخرجات التنفيذية:**
  - **التكلفة السنوية المكافئة (`EAC — Equivalent Annual Cost`)** مع التخصيم المالي (`discountRate`) والقيمة المتبقية للأصل (`salvageValue`).
  - **سنة الاستبدال المثلى اقتصادياً (`optimalReplacementYear`):** السنة التي تبلغ فيها `EAC` حدها الأدنى قبل تصاعد منحنى التآكل.
  - **القيمة المعرّضة للخطر `P95 VaR` (`opexP95`)** واحتمال تجاوز سقف الميزانية السنوية (`budgetBreachProbability`).

---

## 3. قواعد السلامة والالتزام بدستور `AGENTS.md`

1. **صفر حقن بيانات وهمية (`Zero Silent Seed`):** في وضع المصنع الفارغ (`START_MODE === 'empty'`)، تعرض الشاشات حالات فراغ صريحة ونظيفة دون أي أرقام مختلقة.
2. **عدم المساس بمعادلة المخزون (`Stock Math Invariant`):** جميع القراءات المخزنية في المحوّل والمحركات قراءة فقط عبر `StockCalculationService` / `useGmaoStore` دون أي تعديل مباشر على `rawStock`.
3. **الفحص الصارم (`Tier-3 TypeScript Strict`):** جميع ملفات المحركات الخمسة مشمولة في `tsconfig.strict.json` (`strict: true`, `noUncheckedIndexedAccess: true`) بـ `0` أخطاء.

---

## 4. سجل التحقق الآلي (`Automated Verification`)

| الملف الاختباري | نطاق التحقق |
| :--- | :--- |
| `src/tests/unit/AdvancedEngineeringEngines.test.ts` | **16 اختباراً** تشمل الدقة العددية لـ Weibull، وقيود الجدولة المثلى، وشبكة `IEC 81346` الماسية و`LCA`، وإثباتات الخصائص الجبرية بـ `fast-check` لـ `CRDT` (`Commutativity`, `Associativity`, `Idempotence`)، واستقرار محاكاة `Monte Carlo` (100% PASS). |
| `src/tests/unit/ApmIntelligenceAdapter.test.ts` | **5 اختبارات تكامل** تربط بيانات المخزن الحي `useGmaoStore` بالمحركات الخمسة مع اختبار حالة المصنع الفارغ وحارس `Maker-Checker` في `lanCrdtBridge.ts` (100% PASS). |
| `src/tests/unit/FinanceGroupHardening.test.tsx` | **7 اختبارات واجهة وحوكمة** تتحقق من التبويبات السبعة في `FinanceView` وتشغيل لوحة `Simulation ISO 55000 & Weibull` (`finance-apm-lifecycle-panel`) (100% PASS). |
