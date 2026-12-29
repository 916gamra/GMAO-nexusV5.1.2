# 🧠 GMAO/EAM Nexus (`v5.1.3` • `GMAO-EAM-nexusV5.1.3`)
### منصة هندسة الصيانة الصناعية، التوأم المعرفي للأصول، وإدارة مخزون قطع الغيار (`GMAO / EAM / CMMS`)

> **سيادة كاملة على بيانات المصنع بدون سحابة إجبارية:** يعمل محلياً دون إنترنت (**Offline-First PWA** على `IndexedDB Primary`)، أو عبر مجلد ملفات JSON مهيكل على قرص الحاسوب (**`GMAO_Data/` — 29 ملفاً + ZIP CRC-32**)، أو عبر خادم شبكة محلية متعدد المحطات (**`LAN Host`** — Express 5 + SQLite `WAL` + `SSE`).

[![Version](https://img.shields.io/badge/Version-5.1.3-247ad3.svg)](./CHANGELOG.md)
[![Standards](https://img.shields.io/badge/Standards-ISO%2014224%20%7C%20EN%2013306%20%7C%20IEC%2081346%20%7C%20ISO%2022745%20%7C%20ISO%2055000-0f766e.svg)](./docs/INDUSTRIAL_STANDARDS_ROADMAP.md)
[![Tests](https://img.shields.io/badge/Vitest-1354%20Tests%20%7C%20195%20Suites%20PASS-047857.svg)](#%D8%A7%D9%84%D8%AC%D9%88%D8%AF%D8%A9-%D8%A7%D9%84%D9%87%D9%86%D8%AF%D8%B3%D9%8A%D8%A9-%D9%88%D8%A7%D9%84%D8%AA%D8%AD%D9%82%D9%82-%D8%A7%D9%84%D8%A2%D9%84%D9%8A-verified-metrics)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8%20(3--Tier%20Strict)-3178c6.svg)](./tsconfig.strict.json)
[![React](https://img.shields.io/badge/React-19.2%20%2B%20Vite%206.2-0284c7.svg)](./package.json)
[![Security](https://img.shields.io/badge/Security-Fail--Closed%20RBAC%20%2B%20Dual--Key-b91c1c.svg)](./SECURITY.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-3c8ce0.svg)](./LICENSE)

---

## 📊 لقطة تنفيذية بالأرقام المُتحقَّق منها فعلياً في المستودع

كل رقم أدناه مقاس مباشرة من الشيفرة المصدرية ومن نتائج تشغيل الاختبارات الفعلية — بلا تضخيم ولا أرقام تقديرية:

| المؤشر الهندسي | القيمة الفعلية المُتحقَّق منها | الدليل المرجعي في المستودع |
| :--- | :--- | :--- |
| **وحدات TypeScript / TSX** | **`840`** ملفاً برمجياً منظماً بمعمارية طبقية (`core / domain / application / infrastructure / presentation / server`) | `src/**` |
| **الاختبارات الآلية (`Vitest`)** | **`1,354` اختبار ناجح عبر `195` ملف اختبار** (`100% PASS`) + اختبارات `Playwright E2E` و`fast-check` | `npm test` / `e2e/` |
| **فحص الأنواع الصارم** | **3 مستويات فحص بـ `0` أخطاء** (`typecheck`, `typecheck:server`, `typecheck:strict`) | `tsconfig*.json` |
| **المعايير الصناعية ومحركات APM & Zero-Trust** | **`6` معايير عالمية** (`ISO 14224`, `EN 13306`, `IEC 81346`, `ISO 22745`, `AFNOR`, `ISO 55000`) + **5 محركات APM** + **5 محركات برهان Zero-Trust** (Glass-Box Excel, SHA-256 Chain, Self-Diagnostic, HMAC QR, Sovereign HTML Vault) | [`docs/APM_ADVANCED_ENGINES.md`](./docs/APM_ADVANCED_ENGINES.md)<br>[`docs/ZERO_TRUST_VERIFICATION_ENGINES.md`](./docs/ZERO_TRUST_VERIFICATION_ENGINES.md) |
| **عقود الاستيراد الرسمية (`Type A`)** | **`7` حزم ممهورة** (JSON + Excel `.xlsx` بورقة `README_TYPE_A`) + Web Workers + استيراد متدفق `SQLite Staging` | `templates/import/*.template.json` |
| **مجلد التخزين المحلي (`GMAO_Data/`)** | **`29` ملف JSON قياسياً** (`manifest.json` + 7 كتالوج + 19 تشغيلي + 3 إعدادات بلا أي سر/كلمة مرور) | `src/application/folderStore/` |
| **خادم الشبكة المحلية (`LAN Host`)** | **`58` كياناً في القائمة البيضاء** (`ALLOWED_ENTITIES`) مع `SQLite WAL` و`HTTP 409 OCC` و`SSE` و`mDNS` اختياري | `src/server/types.ts` / `server.ts` |
| **التوثيق الحي داخل التطبيق** | **`110` وثائق في `/docs`** منها **`74` دليلاً حياً** تُحمَّل مباشرة في `Guide Utilisateur` (`FR / AR / EN`) | `docs/modules/**` |

---

## 🎯 لماذا NEXUS GMAO؟ (قيمة واضحة لـ 3 فئات)

### 1. لأصحاب المصانع والمدراء التنفيذيين والمستثمرين
- **تكلفة امتلاك متوقعة وسيادة بيانات كاملة:** لا اشتراكات سحابية إلزامية لكل مستخدم ولا رهن لبيانات المصنع خارج الجدار الناري؛ يعمل النظام داخل المصنع على حاسوب عادي أو شبكة LAN محلية بتكلفة تشغيلية شبه صفرية.
- **رقابة داخلية ومالية صارمة (`Maker-Checker` + `Audit Ledger`):** لا يستطيع الفني الميداني خصم قطعة من المخزون أو إغلاق تكلفة دون اعتماد المشرف في وضع `TEAM_FULL`؛ كل تعديل حرج (مخزون، سعر، أرشفة آلة، ميزانية، أمر شراء، تبديل عضو) يُختم بلقطة `before / after` غير قابلة للمسح في `AUDIT_EVENTS`.
- **مرونة تامة حسب حجم المصنع (`TEAM_FULL` ⇄ `SOLO_EXPERT`):** يشتغل بنفس المحرك لمصنع كامل متعدد الورش والأدوار (`TEAM_FULL`) أو لمهندس صيانة مستقل يقود فريقه الميداني دون تعقيد إداري (`SOLO_EXPERT` عبر `SOLO_DIRECT`) مع تبديل عكسي بلا فقدان ذرة بيانات.
- **قرارات مبنية على قياس رياضي لا على التخمين:** تقارير إغلاق شهري تنفيذية (`M vs M-1`)، تقارير ورديات وأسبوعية، مؤشرات `MTTR / MTBF / Availability / TCO / BER`، وحلقة مغلقة تحوّل الأعطال المتكررة إلى صيانة وقائية محسوبة بـ `0.8 × MTBF`.

### 2. لمهندسي الصيانة والاعتمادية وفنيي الورشة
- **تشخيص أعطال سريع بمعيار `ISO 14224`:** 4 محاور مترابطة (`Sous-Système ➔ Mode ➔ Cause ➔ Action`) مفلترة تلقائياً حسب ملف `AMDEC` (`fmea_profile_code`) للعضو، مع `Pareto 80/20` فوري للأسباب الجذرية.
- **توقفات مخططة ومعايير قبول واضحة (`EN 13306`):** تمييز صريح بين المهام أثناء التشغيل (`RUNNING`) والمهام التي تتطلب توقف الإنتاج (`SHUTDOWN`) مع فلتر مخصص، ومعايير قبول رقمية (`I <= 15 A`, `T < 70°C`) تُحقن تلقائياً من لوحة بيانات المحرك عند تركيبه (`CompTemplate` Inheritance).
- **أمان طاقي ميداني (`LOTO`):** منع إغلاق أو بدء أمر العمل عند اشتراط العزل الطاقي حتى يُوثّق رقم القفل وفحص غياب التوتر (`VAT`)، مع مسار `Break-Lock Override` موثّق للمسؤولين فقط.
- **دورة حياة الأعضاء الدوارة والتبديل الذري (`Atomic Asset Swap`):** استبدال محرك أو مضخة معطوبة بأخرى احتياطية بضغطة واحدة مع نقل وسم الموقع الوظيفي `IEC 81346` (`MAC01-PWR-M01`) وحفظ تاريخ العضو المفكوك وتوريث مهام الوقائي للعضو الجديد — دون لمس مخزون قطع الغيار الاستهلاكية `rawStock`.

### 3. للمبرمجين ومهندسي البرمجيات ومدققي الأمن
- **جعل الحالات غير القانونية غير قابلة للتمثيل (`Make Illegal States Unrepresentable`):** آلة حالة محدودة `WorkOrderStateMachine`، معادلة مخزون حتمية $O(1)$ في `IncrementalStockIndex` تمنع الخصم المزدوج، أرشفة آمنة (`Soft-Archive`) تمنع اليتامى المرجعية، وعقد `Zero Silent Seed` يضمن بقاء المصنع الفارغ عند `0` بعد `F5`.
- **أمن افتراضي (`Security-by-Default`):** بوابة دخول بالمفتاحين (`Dual-Key`)، اشتقاق `PBKDF2-HMAC-SHA256` (600,000 دورة)، تشفير `AES-256-GCM` للخزنة، جلسات موقّعة `HMAC-SHA256` مع إلغاء دائم، حراسة `Fail-Closed RBAC` على العميل والخادم، وقفل تسلسلي ذري للطفرات (`withMutationLock`) ضد سباقات التزامن.
- **معمارية نظيفة قابلة للتدقيق:** فصل واضح بين النطاق (`domain/`)، التطبيق (`application/`)، البنية التحتية (`infrastructure/`)، العرض (`presentation/`)، والخادم (`server/`), مع `1,354+` اختبار آلي (منها اختبارات خاصية `fast-check` ومثبتات صورية) وفحص صارم بـ `tsconfig.strict.json`.

---

## 🏆 مصفوفة المعايير الصناعية العالمية المُطبَّقة فعلياً (Waves 1–4 + R1–R5)

| المعيار العالمي | التطبيق الفعلي داخل NEXUS GMAO | الوحدات البرمجية والاختبارات المُثبتة |
| :--- | :--- | :--- |
| **`ISO 14224`**<br>*(تصنيف الأعطال وأنشطة الصيانة)* | • ترميز تصحيحي رباعي المحاور (`subsystem_code`, `failure_mode_code`, `failure_cause_code`, `maintenance_action_code`) بتصفية شلالية حسب `fmea_profile_code`<br>• أكواد مخصصة محكومة بـ `RBAC` ومزامَنة عبر `STORAGE_KEYS`, `LAN Host`, و`GMAO_Data/config/system_flags.json`<br>• لوحة `Pareto` الأسباب الجذرية (`80/20`) مع شارة شفافية `Non codé ISO` وتنبيه حوكمة في `TEAM_FULL`<br>• توحيد رموز أنشطة الوقائي (`INS \| MON \| LUB \| CLN \| ADJ \| RPL`) عبر `normalizeIsoActivityCode` | `src/domain/corrective/iso14224FailureCatalog.ts`<br>`src/presentation/components/corrective/Iso14224CodingBar.tsx`<br>`src/tests/unit/Iso14224FailureCatalog.test.ts` |
| **`EN 13306`**<br>*(استراتيجيات الصيانة ومؤشرات الاعتمادية)* | • استراتيجيات وقائية معيارية (`SYSTEMATIC \| CBM`) مع دالة التطبيع الموحدة `normalizeEn13306StrategyType`<br>• حالة الآلة (`RUNNING \| SHUTDOWN`) مع شارات وفلتر `SHUTDOWN` في الجداول والمصفوفة 52 أسبوعاً<br>• معايير قبول فنية (`acceptance_criteria`) مع استبدال آلي لمتغيرات اللوحة (`{{courant_nominal_a}}`, `{{puissance}}`)<br>• محرك وراثة المهام الوقائية من `CompTemplate` عند التركيب/التبديل + تعميم `Master Update` محمي بـ `RBAC` وحراسة عدم تعارض `Blueprint`<br>• دورية `Bimestriel (2M / 60j)` متكاملة في المجدول والواجهات<br>• حساب `MTTR`, `MTBF`, `Availability %` (`D_o`) و`OTCR` | `src/application/services/preventive/ComponentTemplateInheritanceService.ts`<br>`src/domain/services/AvailabilityCalculationService.ts`<br>`src/tests/unit/ComponentTemplateInheritance.test.ts` |
| **`IEC 81346`**<br>*(الأنظمة الفرعية والموقع الوظيفي الثابت)* | • تجميع شجرة `Nexus BOM` حسب 4 أنظمة فرعية وظيفية (`SYS-CTRL`, `SYS-PWR`, `SYS-MECH`, `SYS-UTIL`)<br>• مولد حتمي لوسم الموقع الوظيفي `Functional Location Tag` (مثل `MAC01-PWR-M01`) مع ترقيم تسلسلي يمنع التصادم<br>• خدمة التدوير الذري للأعضاء الدوارة (`AssetSwapService`): فك (`SWAP_OUT`) + تركيب (`SWAP_IN`) + نقل الوسم والعداد + حفظ `swap_history` + صفر مساس بـ `rawStock` + `AUDIT_EVENTS`<br>• التقاط تصاعدي (`Bottom-Up`) لـ `machineElementsLedger` من إغلاق أوامر العمل التصحيحية | `src/application/services/warehouse/AssetSwapService.ts`<br>`src/domain/warehouse/functionalLocationTag.ts`<br>`src/tests/unit/AssetSwapAndFunctionalTag.test.ts` |
| **`ISO 22745` / `MDM` + الحلقة المغلقة** | • مولد التسمية القياسية `Noun-Modifier` (مثل `ROULEMENT, A BILLES, 6205-2RS (SKF)`) وكاشف التكرار الدلالي `findSimilarStockItems` بتطبيع `NFD`<br>• حلقة مغلقة رياضية `Item-Level MTBF ➔ PM`: حساب `MTBF` الفعلي بالأيام وتطبيق معامل أمان **`0.8 × MTBF`** (بحد أدنى 7 أيام) وإسقاطه على الدوريات القياسية (`1S`, `2S`, `1M`, `2M`, `3M`, `6M`) مع حقن بضغطة واحدة<br>• اقتراحات الحرجية التلقائية `Auto-Criticality ABC` (`B/C ➔ A`) محكومة بـ `stock.edit` وسجل تدقيق | `src/domain/stock/nounModifierService.ts`<br>`src/domain/stock/autoCriticalityService.ts`<br>`src/domain/corrective/services/CorrectiveCalculationService.ts`<br>`src/tests/unit/ClosedLoopReliabilityAndMdm.test.ts` |
| **`AFNOR` + `LOTO`** | • 4 أكواد أساسية محمية ضد الحذف (`C`, `N`, `G`, `V`) + أكواد مخصصة مدمجة في مصفوفة `S1..S52` وأوامر العمل المطبوعة (`OT`)<br>• بروتوكول عزل طاقي `LOTO` (`ATTENTE_CONSIGNATION ➔ CONSIGNE ➔ DECONSIGNE` + `Break-Lock Override` موثّق) | `src/domain/corrective/services/lotoService.ts`<br>`src/application/services/preventive/ActionService.ts` |

---

## 🏗️ الهندسة المعمارية وتدفق البيانات (`Architecture Overview`)

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│  PRESENTATION LAYER (React 19 + Tailwind CSS 4 + Virtualized 60fps Grids)    │
│  Dashboard • Parc 3-Tiers & Nexus • Stock PDR & PO • Entrepôt & Atomic Swap  │
│  Preventive (5 Views + Meters + CBM) • Corrective (DI/BT/Live/LOTO/BR/RCA)   │
│  Validation Center (Maker-Checker) • Finance & Reports • Live Guide (74 md)  │
└───────────────────────────────────────┬──────────────────────────────────────┘
                                        │ Sliced State + Selectors
┌───────────────────────────────────────▼──────────────────────────────────────┐
│  STATE & APPLICATION LAYER (Zustand 5 Slices + Services + Domain Engines)    │
│  • DataGateway (Single Write Gateway — Zero Silent Seed Enforcement)         │
│  • IncrementalStockIndex O(1): stockActuel = stockInitial + Entrées - Sorties│
│  • WorkOrderStateMachine (FSM) • AssetSwapService • CompTemplateInheritance  │
│  • UnifiedImportPipeline (7 Type A Bundles JSON/XLSX, Strict FK + Dry-Run)   │
│  • AuthorizationService (Fail-Closed RBAC) • WorkspaceProfile (TEAM / SOLO)  │
└──────────────┬────────────────────────┬───────────────────────────┬──────────┘
               │                        │                           │
               ▼                        ▼                           ▼
┌─────────────────────────┐ ┌─────────────────────────┐ ┌──────────────────────┐
│ 1. BROWSER PRIMARY      │ │ 2. LOCAL DISK FOLDER    │ │ 3. LAN HOST SERVER   │
│ • In-Memory + IDB Sync  │ │ • GMAO_Data/ (29 JSON)  │ │ • Express 5 + Node   │
│ • IndexedDB Primary     │ │ • manifest.json         │ │ • SQLite (WAL) /     │
│ • localStorage (<128KB) │ │ • File System Access RW │ │   Atomic JSON Queue  │
│ • MultiLevelCache L1-L3 │ │ • webkitdirectory RO    │ │ • 46-Entity Allowlist│
│ • WebCrypto AES-256-GCM │ │ • PKZIP DEFLATE+CRC-32  │ │ • HTTP 409 OCC + SSE │
└─────────────────────────┘ └─────────────────────────┘ └──────────────────────┘
```

---

## 🧩 الوحدات التشغيلية الكاملة

### 1. الفلسفة الثلاثية للأصول وشجرة `Nexus BOM` (`3-Tier Asset Architecture`)
- **Tier 1 (`Family & Template`):** التصنيف الصناعي والمواصفات القياسية للطراز.
- **Tier 2 (`Machine Registered`):** الأصل الفيزيائي في المصنع — المالك الحصري للمنطقة (`Zone`)، الفني المسؤول، العداد الحي (`compteur_actuel`)، والمكونات الفعلية (`machineElementsLedger` / `warehouseItems`). يدعم تجميع الخطوط (`MACHINE | LINE` مع كشف الحلقات الدائرية) والفصل الصارم بين آلات الإنتاج (`PRODUCTION`) ومعدات المرافق (`SYSTEM_GENERAL`).
- **Tier 3 (`Blueprint`):** التوأم المعرفي الافتراضي (`gmao_blueprints_v2`) الذي يراكم شجرة الـ `BOM` النظرية وخطط الوقائي والأعطال الشائعة دون أن يمتلك أبداً منطقة أو فنياً.
- **جواز السفر الفني 360° (`Machine Passport 360°`):** درجة الصحة (`/100`)، التكلفة الكلية `TCO`، تنبيهات التكلفة الاقتصادية `BER`، السجل الزمني، وملصق `QR` ميداني يُولَّد بدون إنترنت.

### 2. مخزون قطع الغيار (`Stock PDR`)، المستودع الدوّار (`Entrepôt`)، والتموين (`PO`)
- **يقين حسابي واحد (`O(1)`):** `stockActuel = stockInitial + Somme(Entrées) − Somme(Sorties)`؛ يمنع مطلقاً خصم الأعضاء الدوارة أو الأجزاء الهيكلية من مخزون `PDR` الاستهلاكي (`buildConsumablePdrInventory`).
- **تصنيف معزول:** هرم `PDR` ثلاثي (`Group ➔ Type ➔ SKU`) + هرم مزدوج رباعي للمستودع (`CompGroup ➔ CompFamily ➔ CompTemplate ➔ Entrepôt` و`PartGroup ➔ PartType ➔ PartDesignation ➔ Entrepôt`) مع وسوم السياسة المادية (`MaterialPolicyTag`).
- **دورة أوامر الشراء (`Replenishment PO`):** `DEMANDE ➔ COMMANDE ➔ RECU_PARTIEL ➔ RECU_CONFORME` مع توليد آلي لحركات `Entrée` وسقف كميات الاستلام.

### 3. الصيانة الوقائية (`Calendar + Meter PM + CBM`)
- **4 فضاءات عمل متكاملة:** قمرة الأسبوع (`Cockpit`) مع 5 عروض (`Liste`, `Matrice S1-S52`, `Grille J1-J31`, `Par Machine`, `Calendrier`)، فضاء العدادات (`Heures / Cycles / Km`) وجولة الورشة وقياسات `CBM` اليدوية، فضاء التاريخ والتحليلات (`PREVENTIVE_EXECUTIONS`, `OTCR`, حمولة الفنيين)، وفضاء الهندسة الوقائية (`Plan Builder`, `Guides PDR`, `Actions AFNOR / EN 13306`).
- **طباعة `OT` رسمية:** تتضمن قائمة `PDR` المحلولة، معايير القبول، وبروتوكول `LOTO` القابل للتأشير ميدانياً.

### 4. الصيانة التصحيحية (`DI ➔ BT ➔ Live ➔ Atelier ➔ RCA`)
- **آلة الحالة الصارمة:** `DEMANDE ➔ BT_PLANIFIE ➔ EN_COURS ⇄ EN_ATTENTE_PDR / ATTENTE_ATELIER ➔ CLOTURE` (أو `ANNULE`)، مع إغلاق ذري وحيد الخصم (`1×`) وكرونومتر ذكي يُحيّد استراحة الغداء (`Shift-Aware`).
- **جسور التشغيل الحقيقية:** أوامر ورشة التصنيع الميكانيكي (`BR / RECT`)، الإرساليات الخارجية ولف المحركات (`SORT-EXT / Bobinage`)، طلبات الاحتياج (`BES` مع `Fast-Track` في `SOLO_EXPERT`)، وحارس منع الإغلاق قبل استكمال `LOTO` أو استلام القطع.
- **التقرير التقني الرسمي `A4 (RCA)`:** محفوظ مباشرة في `SSOT` (`intervention.technical_report`) مع توثيق `CORRECTIVE_RCA_SAVED` في `AUDIT_EVENTS` وجاهز للطباعة/PDF.

### 5. الحوكمة، المالية، ومحركات الـ APM المتقدمة (`Next-Gen APM / EAM`)
- **أوضاع التشغيل (`Workspace Modes`):** `TEAM_FULL` (حوكمة `Maker-Checker` `VAL-1..VAL-5`)، و`CENTRAL_COORDINATOR` (`COORDINATOR_DIRECT` + الإسناد المزدوج + `ShiftRapidEntryModal` + `LAN Field-Ledger API`)، و`SOLO_EXPERT` (حوكمة `SOLO_DIRECT` المحصورة بـ `ADMIN` مع توثيق `AUDIT_EVENTS`)؛ أما `SOLO_LIGHT` فمعلّم صراحةً كخارطة طريق مقفلة (`COMING_SOON`).
- **محركات الـ APM الخمسة بصفر تبعيات خارجية ([`docs/APM_ADVANCED_ENGINES.md`](./docs/APM_ADVANCED_ENGINES.md)):**
  1. **موثوقية ويبول (`WeibullReliabilityEngine`):** تقدير $\beta, \eta$ بوسطاء برنارد + `Lanczos Gamma MTTF` + $B_{10}$ + احتمال الفشل الشرطي وتصنيف نظام التآكل.
  2. **الجدولة المثلى بالقيود (`ConstraintMaintenanceScheduler`):** مجدول `Simulated Annealing` حتمي يفرض المهارات وسعة الوردية وتجهيز `Kit` ونوافذ التوقف داخل `PreventiveView`.
  3. **بيان التبعية السببية `IEC 81346` (`AssetDependencyGraphEngine`):** حساب أثر العزل الطاقي `LOTO Blast Radius` واستنتاج السبب الجذري المشترك `LCA` داخل `AnalyseCorrectiveTab`.
  4. **نواة وجسر التزامن الموزّع `CRDT` (`WorkOrderCrdtDocument` + `lanCrdtBridge`):** `HLC` + `LWW-Element-Map` + `PN-Counter` مثبَت بـ `fast-check` مع حارس `Maker-Checker`.
  5. **محاكاة `Monte Carlo ISO 55000` (`MonteCarloLifecycleSimulator`):** حساب `EAC`، القيمة المعرضة للخطر `OPEX P95 VaR`، وسنة الاستبدال المثلى داخل التبويب السابع **`Simulation ISO 55000 & Weibull`** في `FinanceView`.
- **محركات هندسة البرهان القابل للتدقيق (`Zero-Trust & Verifiable Engineering` — [`docs/ZERO_TRUST_VERIFICATION_ENGINES.md`](./docs/ZERO_TRUST_VERIFICATION_ENGINES.md)):**
  1. **صندوق الزجاج الحسابي (`ExplainableMathProofEngine`):** عرض البرهان الرياضي خطوة بخطوة مع صيغ وتصدير **Excel حية (`.xlsx`)** من داخل شاشة المالية ومركز الثقة.
  2. **سلسلة التجزئة التشفيرية (`CryptographicAuditChain`):** توقيع `AUDIT_EVENTS` بـ `SHA-256` و`Canonical JSON` مع كشف جنائي فوري لأي تزوير.
  3. **التشخيص الذاتي وشهادة النزاهة (`SystemSelfDiagnosticEngine`):** فحص 4 ثوابت (`Zero Stock Drift`, `Referential Integrity`, `LOTO Safety`, `Acyclic DAG`) وإصدار شهادة `CERT-NEXUS-...`.
  4. **التحقق من الحضور الفيزيائي (`PhysicalPresenceVerifier`):** توقيع `HMAC-SHA256 QR` ومنع صور المعرض وتكرار الصور والسرعة الفيزيائية المستحيلة.
  5. **الخزنة السيادية المستقلة (`AutonomousHtmlVaultGenerator`):** تصدير قاعدة بيانات المصنع كملف HTML مستقل 100% دون اتصال محمي ضد `XSS` مع بصمة `SHA-256`.
- **حزم التميز والامتثال والتحليلات المتقدمة:** `Anti-Gaming KPI Engine`، فحوصات `VGP/Q18` وبطاقة الموردين `Vendor OTIF`، مراقب `SLA`، التنبؤ `MRP / DoC / ROP`، الجرد الدوري `ABC (IRA %)`، مصفوفة مخاطر `RCM`، انحدار `CBM OLS`، حزم `PM Job Kitting`، كفاءة الطاقة `SEC`، المعالجة بـ `Web Workers`، `Outbox` الحتمي، `mDNS` الاختياري، والاستيراد المتدفق عبر `SQLite Staging`.
- **المالية والعملات الدولية (`ISO 4217`) والهوية البصرية:** ميزانيات سنوية وشهرية (`FINANCIAL_BUDGETS_BY_YEAR`)، أسعار صرف (`EXCHANGE_RATES`)، `TVA`، و3 أوضاع عرض (`light`, `sidebar_dark`, `dark`) بلون **Bleu Nexus (`#3c8ce0`)**.

---

## 📦 بوابة البيانات: الاستيراد الموحد (`Type A / Type B`) واستمرارية التخزين

### 1. عقد `Type A` مقابل `Type B` (`UnifiedImportPipeline`)
- **الاستيراد الرسمي (`Type A` — JSON و`.xlsx` بورقة `README_TYPE_A`):**
  1. `REF_PARC` (`ZONES ➔ FAMILIES ➔ TEMPLATES ➔ GENERAL_SYSTEM_TYPES`)
  2. `REF_PERSONNEL` (`TECHNICIANS`, `OPERATIONS` — بلا أي كلمات مرور أو أسرار)
  3. `ASSETS_MACHINES` (`PRODUCTION` و`SYSTEM_GENERAL` + ربط الخطوط)
  4. `REF_PDR` (`PDR_GROUPS ➔ PDR_TYPES ➔ PDR_ITEMS`)
  5. `PM_CATALOG` (`PM_ACTIONS` بحقول `EN 13306 / ISO 14224` + `PM_GUIDES`)
  6. `ENTREPOT_BOM` (`COMP_*` بما فيها `fmea_profile_code`, `default_subsystem_code`, `default_pm_tasks_json`, `default_pdr_slots_json` + `PART_*`)
  7. `CM_CATALOG` (`CM_CATEGORIES ➔ CM_FAULTS`)
- **المعاينة قبل الكتابة (`Dry-Run`) ووضعَا الكتابة:** `MERGE` أو `REPLACE_CATALOG` (محصور بـ `ADMIN` مع منع إزالة أي كيان مرتبط بسجل نشط `REFERENCED_BY_ACTIVE_RECORDS`).
- **تصديرات الشاشات (`Type B`):** موسومة صراحةً كملفات استشارة/تقارير غير قابلة لإعادة الاستيراد؛ وتُرفض حتمياً في بوابة الاستيراد (`TYPE_B_EXCEL_BLOCKED`). كما لا تُستورد حركات المخزون بالجملة أبداً لأنها معاملات حية محروسة.

### 2. استمرارية التخزين المحلي الثلاثية (`Verified Persistence`)
1. **المتصفح (`IndexedDB Primary` + `localStorage`):** تحميل استباقي قبل إقلاع React (`hydrateAllFromIndexedDB`)، ذاكرة تخزين مؤقت فورية (`In-Memory Cache`) مع كتابة مستمرة ومباشرة إلى `IndexedDB` لحماية الحالة عند إخلاء ذاكرة المتصفح، وتفريغ تلقائي للمجموعات > `128 KB` إلى `IndexedDB` لحماية حصة `localStorage`.
2. **مجلد البيانات المحلي (`GMAO_Data/` — 29 ملف JSON):** قراءة/كتابة مباشرة على Chrome/Edge (مع إعادة اتصال بنقرة بعد `F5` عبر `NEEDS_PERMISSION` وطابور ملفات متسلسل لا يفقد أي تعديل)، قراءة حقيقية عبر `webkitdirectory` للمتصفحات الأخرى، وتصدير/استيراد `ZIP` مع فحص `CRC-32` وحماية `Zip-Slip`.
3. **خادم الشبكة المحلية (`server.ts`):** تخزين `SQLite (WAL)` (`data/ciob_gmao.db`) أو ملف JSON ذري (`.tmp ➔ rename`) مع `withMutationLock`، تحكم بالإصدار (`HTTP 409 Conflict`)، بث فوري `SSE` (`/api/gmao/events`)، وسجل تدقيق إلحاقي (`data/gmao_audit.jsonl`).

---

## 🛠️ المكدس التقني الفعلي (`Verified from package.json`)

| الطبقة | الحزم والإصدارات المُثبتة فعلياً |
| :--- | :--- |
| **الواجهة الأمامية** | `React 19.2`, `TypeScript 5.8`, `Vite 6.2`, `Tailwind CSS 4.3`, `Lucide React`, `Motion 13` |
| **الحالة والتحقق** | `Zustand 5.0` (Sliced Store), `Zod 4.5` |
| **الجداول، الصيغ، وExcel** | `HyperFormula 3.4`, `ExcelJS 4.4`, `@tanstack/react-virtual 3.14`, `react-window 2.3`, `qrcode` |
| **العمل دون إنترنت وPWA** | `IndexedDB`, `LZ-String 1.5`, `vite-plugin-pwa 1.3`, `File System Access API` |
| **خادم الشبكة المحلية** | `Node.js`, `Express 5.2`, `SQLite (WAL)`, `cors`, `swagger-ui-express` (OpenAPI 3.0), `SSE` |
| **الأمن والتشفير** | `Web Crypto API`, `nativeCrypto.ts` (`PBKDF2-SHA256 600k`, `AES-256-GCM`, `HMAC-SHA256`), `DOMPurify 3.4` |
| **الاختبار والجودة** | `Vitest 4.1`, `fast-check 4.10`, `Playwright 1.65`, `ESLint 9`, `Prettier`, `tsx` |

---

## 🔒 الأمن السيبراني والحدود الهندسية الصريحة

### الضوابط الأمنية المُنفَّذة
- **بوابة الدخول بالمفتاحين (`Dual-Key Gate`):** كود تفعيل محلي + كلمة مرور حساب المستخدم؛ لا تُحفظ كلمات المرور أو الأسرار بنص صريح أبداً، وتُستبعد من `GMAO_Data/` ومن حزم `Type A`.
- **حوكمة الخادم (`Fail-Closed RBAC`):** قائمة بيضاء بـ **53 كياناً** (`ALLOWED_ENTITIES`)، تطهير ردود القراءة وكتابات الحسابات (`serverSession.ts`)، مصادقة `X-GMAO-API-TOKEN` + جلسات موقّعة قابلة للإلغاء الدائم، ترويسات `CSP` بـ Nonce، حراسة مسارات `/api/gmao/media` و`/api/gmao/field-ledger`، ومحدد معدل طلبات (`HTTP 429`).
- **تأمين الأجهزة اللوحية المشتركة:** مسارات `/api/gmao/*` مضبوطة على `NetworkOnly` في `Service Worker` لمنع تسرب بيانات مستخدم لآخر، وتوجيه التعافي في `public/boot-init.js` محصور بمسار نسبي ثابت على نفس النطاق.

### الحدود الهندسية الصريحة (شفافية كاملة دون مجاملة)
1. **نطاق الخادم (`LAN Host` وليس `Multi-Tenant Cloud ERP`):** الخادم المحلي مصمم لمصنع أو ورشة محلية عبر شبكة LAN (`SQLite WAL` + قفل طفرات متسلسل) وليس لعشرات الآلاف من المستخدمين المتزامنين عبر السحابة.
2. **واجهة الكتابة المباشرة للمجلد (`showDirectoryPicker`):** يدعمها المتصفح أمنياً في **Chrome / Edge على الحاسوب في تبويب مستقل** فقط؛ في Firefox / Safari / الهواتف / `iframe` يُستخدم مسار القراءة `webkitdirectory` أو التبادل عبر حزم `ZIP (CRC-32)`.
3. **التقييم المالي التشغيلي:** يضبط ميزانيات وتكاليف الصيانة والمخزون (`PUMP`, `TCO`, `BER`, `EAC`) لدعم القرار الصناعي، ولا يستبدل أنظمة المحاسبة القانونية والفوترة الضريبية (`ERP FI/CO`).
4. **وضع `SOLO_LIGHT`:** ظاهر في الإعدادات كخارطة طريق مقفلة (`COMING_SOON`) ولم يُفعّل بعد؛ الأوضاع الإنتاجية النشطة هي `TEAM_FULL` و`CENTRAL_COORDINATOR` و`SOLO_EXPERT`.

---

## 🚀 التشغيل السريع وأوامر التحقق

```bash
# 1. تثبيت الاعتماديات
npm install

# 2. تشغيل التطبيق وخادم LAN المحلي على المنفذ 3000
npm run dev

# 3. تشغيل كامل الاختبارات الآلية (195 ملف اختبار / 1,354 اختبار)
npm test

# 4. فحص الأنواع الصارم بـ 3 مستويات
npm run typecheck
npm run typecheck:server
npm run typecheck:strict

# 5. التدقيق البرمجي والبناء الإنتاجي
npm run lint
npm run build
```

> **ملاحظة الإنتاج (`NODE_ENV=production`):** انسخ `.env.example` إلى `.env.local` وولّد مفاتيح عشوائية قوية (`openssl rand -hex 32`) لـ `VITE_SECRET_KEY`, `VITE_CRYPTO_KEY`, `GMAO_API_TOKEN`, و`GMAO_SESSION_SECRET`. لا تُرفع ملفات `.env*` أو `/data/*.db` أبداً إلى Git.

---

## 🧭 البوابة السريعة للتوثيق الهندسي

| الوثيقة | الجمهور والغرض |
| :--- | :--- |
| **[`AGENTS.md`](./AGENTS.md)** | دستور الهندسة الـ 10 قواعد غير القابلة للتفاوض (بوابة المطورين والوكلاء). |
| **[`ARCHITECTURE.md`](./ARCHITECTURE.md)** | الملخص المعماري التنفيذي وسجل القرارات (`ADR-01` .. `ADR-14`). |
| **[`docs/APM_ADVANCED_ENGINES.md`](./docs/APM_ADVANCED_ENGINES.md)** | **محركات الـ APM الخمسة المتقدمة:** Weibull، جدولة Simulated Annealing، بيان `IEC 81346 LOTO/LCA`، `CRDT`، ومحاكاة `Monte Carlo ISO 55000`. |
| **[`docs/ZERO_TRUST_VERIFICATION_ENGINES.md`](./docs/ZERO_TRUST_VERIFICATION_ENGINES.md)** | **محركات البرهان القابل للتدقيق (`Zero-Trust`):** Glass-Box Excel، سلسلة `SHA-256`، التشخيص الذاتي `CERT-NEXUS`، التحقق `HMAC QR`، والخزنة السيادية HTML. |
| **[`docs/INDUSTRIAL_STANDARDS_ROADMAP.md`](./docs/INDUSTRIAL_STANDARDS_ROADMAP.md)** | سجل إنجاز المعايير الصناعية العالمية (الموجات 1–4 + `R1–R5` مكتملة ومُثبتة). |
| **[`CAPABILITIES_AND_STRENGTHS.md`](./CAPABILITIES_AND_STRENGTHS.md)** | سجل القدرات المنفذة بالكود ومصفوفة الاختبارات الآلية (`17a..17n`). |
| **[`docs/DATA_SSOT.md`](./docs/DATA_SSOT.md)** | مفاتيح التخزين القياسية (`STORAGE_KEYS`) والعلاقات المرجعية (`FK`). |
| **[`docs/DATA_INGESTION_AND_BUNDLES.md`](./docs/DATA_INGESTION_AND_BUNDLES.md)** | عقد الاستيراد الموحد (`Type A` vs `Type B`) وحزم القوالب السبع. |
| **[`docs/WORKSPACE_MODES.md`](./docs/WORKSPACE_MODES.md)** | أوضاع التشغيل (`TEAM_FULL`, `CENTRAL_COORDINATOR`, `SOLO_EXPERT`, `SOLO_LIGHT`). |
| **[`docs/SECURITY_LICENSE_GATE.md`](./docs/SECURITY_LICENSE_GATE.md)** | بوابة المفتاحين (`Dual-Key`) والأمن الميداني. |
| **[`DOCS_INDEX.md`](./DOCS_INDEX.md)** | الفهرس الكامل لـ 110 وثائق بما فيها 74 ملفاً للدليل التفاعلي (`Guide Utilisateur`). |
| **[`AGENT_HANDOFF.md`](./AGENT_HANDOFF.md)** | كبسولة الاستمرارية، الهوية البصرية، وقواعد `.gitignore`. |
| **[`SECURITY.md`](./SECURITY.md)** • **[`CHANGELOG.md`](./CHANGELOG.md)** • **[`LICENSE`](./LICENSE)** | سياسة الأمان المحدّثة (`v5.1.3`)، سجل الإصدارات، وترخيص `MIT`. |
