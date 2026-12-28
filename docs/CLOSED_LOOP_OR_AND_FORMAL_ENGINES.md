# 🧮 محركات بحوث العمليات المغلقة والتحقق الصوري (Closed-Loop OR & Formal Engines)

توثق هذه الوثيقة الجيل الثالث من النواة الهندسية في **GMAO/EAM Nexus (`v5.1.3`)**، حيث ينتقل النظام من تسجيل البيانات والتحقق التشفيري إلى **الاستدلال الاحتمالي البايزي، التحسين التوافقي الدقيق، البحث المضغوط بالبتات، والتحقق الرياضي الصوري** بصفر اعتماديات خارجية (`0 External Runtime Dependencies`) وعمل كامل دون إنترنت (`100% Offline-First`, `tsconfig.strict.json` Tier-3).

---

## 1. مصفوفة المحركات السبعة ومواقعها المعمارية

| المحرك البرمجي | المسار في المستودع | الأساس الرياضي والخوارزمي | التعقيد الزمني | نقطة الدمج الحي بالواجهة |
| :--- | :--- | :--- | :--- | :--- |
| **PhysicalUnits** | `src/core/types/PhysicalUnits.ts` | Phantom Branded Types (تحليل بُعدي وقت الترجمة) | $O(1)$ / Zero-Cost | `ClosedLoopOrAdapter.ts` وجميع الحسابات الزمنية والمالية |
| **FiniteStateModelChecker** | `src/core/formal/FiniteStateModelChecker.ts` | استكشاف فضاء الحالات الشامل (BFS TLA+-Style) | $O(\|V\| + \|E\|)$ | حزمة الاختبارات الصورية لإثبات `WorkOrderStateMachine` و`LOTO` |
| **SuccinctBitsetTrigramIndex** | `src/core/search/SuccinctBitsetTrigramIndex.ts` | 3-Grams + `Uint32Array` Bitwise + معامل Dice-Sørensen | $< 0.5\text{ ms}$ | `CommandPaletteCtrlK.tsx` (`Ctrl+K` / `Cmd+K` في `Header.tsx`) |
| **BayesianFaultDiagnosticEngine** | `src/domain/diagnostic/BayesianFaultDiagnosticEngine.ts` | تحديث بايز اللوغاريتمي (`Log-Sum-Exp`) + إنتروبيا شانون ($\Delta H / \text{min}$) | $O(\|C\| \times \|S\|)$ | `BayesianDiagnosticDrawer.tsx` في `InterventionLiveDiagnosticStep.tsx` |
| **OpportunisticPmGroupingEngine** | `src/domain/preventive/OpportunisticPmGroupingEngine.ts` | البرمجة الديناميكية الدقيقة لحقيبة الظهر (0/1 Knapsack DP + سقف `2,880` د) | $O(N \times W)$ | `OpportunisticShutdownBanner.tsx` أثناء التوقفات الطارئة |
| **PoissonCriticalSparesEngine** | `src/domain/stock/PoissonCriticalSparesEngine.ts` | مبرهنة Palm + توزيع بواسون التكراري (`CDF / EBO`) لقطع الدوران البطيء | $O(S_{\max})$ | لوحة `Simulateur Poisson / Palm` داخل `StockMrpForecastModal.tsx` |
| **ClosedLoopVendorTopsisEngine** | `src/domain/procurement/ClosedLoopVendorTopsisEngine.ts` | القرار متعدد المعايير TOPSIS المربوط بـ `MTBF` الميداني و`OTIF` | $O(M \times K)$ | بطاقة `Classement Closed-Loop TOPSIS` داخل `VendorScorecardTab.tsx` |

---

## 2. محوّل `SSOT` النقي (`src/application/services/or/ClosedLoopOrAdapter.ts`)

يعمل المحوّل للقراءة فقط (`Read-Only`) فوق مخزن `useGmaoStore` دون أي تعديل مباشر على `rawStock` ودون حقن بيانات وهمية في وضع المصنع الفارغ (`START_MODE === 'empty'`):
- **`buildUnifiedSearchCatalog`:** يبني فهرس البحث الموحد للآلات (`MACHINE`) وقطع الغيار (`STOCK_PDR`) وأوامر العمل (`WORK_ORDER`).
- **`buildEmpiricalBayesianCauses`:** يحدّث الاحتمالات المسبقة المرجعية لـ `ISO 14224` تجريبياً من أوامر العمل الفعلية المغلقة عبر تمليس لابلاس (`Empirical Bayes`).
- **`computeOpportunisticShutdownPlan`:** يحوّل مهام الصيانة الوقائية المستحقة لنفس الآلة المتوقفة إلى خطة دمج مثالية باستخدام وحدات `Units.minutes` و`Units.mad`.
- **`computeVendorTopsisRanking`:** يشتق متوسط الأسعار وتذبذب التوريد (`StdDev`) وموثوقية الميدان من سجل أوامر الشراء `replenishmentOrders` وبطاقة الموردين `VendorScorecardTab`.

---

## 3. القواعد الهندسية غير القابلة للتفاوض (Architectural Invariants)

1. **عزل الوحدات الفيزيائية والمالية:** تُمرَّر القيم الزمنية والمالية والاحتمالات عبر `Units.hours()` / `Units.minutes()` / `Units.mad()` / `Units.probability()` لمنع أخطاء الخلط البُعدي الصامتة.
2. **الحتمية المطلقة (`100% Determinism`):** جميع المحركات نقية تماماً (`Pure Functions`)؛ نفس المدخلات تعطي نفس المخرجات بالملليم دون أي استدعاء شبكي.
3. **حماية المخزون $O(1)$:** محركات `OpportunisticPmGroupingEngine` و`PoissonCriticalSparesEngine` هي محركات توصية وتخطيط استباقي فقط، ولا تخصم أي كمية من `IncrementalStockIndex`.
4. **ثنائية اللغة الصناعية (`AR / FR / EN`):** يدعم فهرس `SuccinctBitsetTrigramIndex` تطبيع الهمزات والتشكيل العربي والنبرات الفرنسية (`é, è, ê, à`) في آنٍ واحد، كما تحمل واجهات `CommandPaletteCtrlK` و`BayesianDiagnosticDrawer` نصوصاً متكيفة مع لغة العرض النشطة.

---

## 4. التحقق الآلي (Formal, Unit & Property Suite)

تثبت حزمة `src/tests/unit/NextGenIndustrialAndFormalSuite.test.ts` سلامة جميع المحركات السبعة، بما فيها **إثبات صوري شامل لآلة الحالة الحقيقية `WorkOrderStateMachine`** (خلو من الخصم المزدوج، خلو من الإغلاق مع عزل `LOTO` نشط، خلو من الـ `Deadlock`) واختبار حقن خطأ (`Counterexample Trace`) واختبار `fast-check` لرتابة منحنى `Fill-Rate` في نموذج بواسون:

```bash
npx vitest run src/tests/unit/NextGenIndustrialAndFormalSuite.test.ts
npm run typecheck:strict
```
