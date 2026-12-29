# 📚 فهرس التوثيق المعماري الموحد (`DOCS_INDEX.md`)

هذا الفهرس يوجّه المطورين، المدققين التقنيين، ووكلاء الذكاء الاصطناعي إلى الوثائق المعتمدة والمحدثة في مستودع **GMAO/EAM Nexus v5.1.3** (`GMAO-EAM-nexusV5.1.3`)، بعد تطهير المستودع من الملفات المكررة وسجلات المهام القديمة المنتهية.

---

## 🏛️ 1. الوثائق المرجعية العليا في الجذر (Root Authoritative Docs)

| الترتيب | الملف | الجمهور المستهدف | المحتوى والغرض |
| :---: | :--- | :--- | :--- |
| **1** | **[`AGENTS.md`](./AGENTS.md)** | وكلاء الذكاء الاصطناعي والمطورون | **البوابة الإلزامية الأولى:** القواعد غير القابلة للتفاوض (`SSOT`, `Zero Silent Seed`, معادلة المخزون، الفلسفة الثلاثية للأصول والـ `Blueprint`، سجل التدقيق `AUDIT_EVENTS`، الهوية البصرية `NEXUS GMAO`، وحدود الأمان). |
| **2** | **[`AGENT_HANDOFF.md`](./AGENT_HANDOFF.md)** | وكلاء الذكاء الاصطناعي عند النقل | **كبسولة نقل الوعي والسياق بين المحادثات:** ملخص الحالة الموثقة، الهوية البصرية الجديدة (`Bleu Nexus #3c8ce0` والأيقونة الدائرية والأوضاع الثلاثة)، الحدود التي يُمنع كسرها، وجرد ملفات `.gitignore` والملفات المستبعدة من GitHub وآلية استعادتها بأمان. |
| **3** | **[`ARCHITECTURE.md`](./ARCHITECTURE.md)** | المهندسون والمدققون التقنيون | **الملخص المعماري وسجل القرارات (`ADR-01` إلى `ADR-17`):** هيكل النظام، الفلسفة الثلاثية (`Family/Template` ➔ `Machine Registered` ➔ `Blueprint`)، التجميع التشغيلي للخطوط (`MACHINE \| LINE`)، محركات الـ APM الخمسة، محركات البرهان `Zero-Trust`، أعمدة المصنع الستة، وهندسة التخزين الفائق `OPFS/NXWL WAL`. |
| **4** | **[`CAPABILITIES_AND_STRENGTHS.md`](./CAPABILITIES_AND_STRENGTHS.md)** | الإدارة الهندسية والمراجعون | **سجل القدرات المنفذة فعلياً بالكود والاختبارات (`1..18` بما فيها `17a..17p`):** روابط مباشرة للملفات والخدمات والاختبارات الآلية. |
| **5** | **[`SECURITY.md`](./SECURITY.md)** | مدققو الأمن ومسؤولو الأنظمة | **سياسة الأمان المحدّثة (`v5.1.3`):** بوابة المفتاحين (`Dual-Key`), `PBKDF2 600k`, `AES-256-GCM`, حوكمة خادم `LAN` (`53` كياناً), سلسلة التجزئة `SHA-256` والتحقق `HMAC QR` والخزنة المقاومة لـ `XSS`, وترويسات `CSP Nonce`. |
| **6** | **[`README.md`](./README.md)** | جميع المستخدمين والمطورين | نظرة عامة على المنظومة، فلسفتها الصناعية، متطلبات التشغيل السريع، وأوامر البناء والاختبار. |
| **7** | **[`EXCEL_FORMULAS.md`](./EXCEL_FORMULAS.md)** | مهندسو البيانات ومستخدمو Excel | توثيق معادلات التصدير والاستيراد التوأم (`SUMIFS`, `COUNTIF`, `IF`) المتوافقة مع `excelEngineService.ts`. |

---

## 🗄️ 2. وثائق النواة المعمارية والتشغيل في `/docs`

| الملف | الوظيفة الهندسية |
| :--- | :--- |
| **[`docs/DATA_SSOT.md`](./docs/DATA_SSOT.md)** | الجدول الرسمي لجميع مفاتيح التخزين القياسية (`STORAGE_KEYS` — 36+ كياناً)، العلاقات المرجعية (`FK`)، والفلسفة الثلاثية للأصول والمخطط المعرفي (`Blueprint`) والـ `BOM Nexus`. |
| **[`docs/STORAGE_CONTRACT.md`](./docs/STORAGE_CONTRACT.md)** | **عقد التخزين الموحد وسلطة الكتابة (`6` طبقات):** يحدد بدقة من يكتب ومن يقرأ ومن يحسم التعارض (`SQLite WAL` ⇄ `DataGateway/IDB` ⇄ `Field Ledger` ⇄ `GMAO_Data/Excel` ⇄ `OPFS Forensique` ⇄ الفهارس المشتقة)، والخطوط الحمراء، وسجل الفجوات الشفاف. |
| **[`docs/WORKSPACE_MODES.md`](./docs/WORKSPACE_MODES.md)** | **أوضاع التشغيل وملف مساحة العمل (`TEAM_FULL` / `SOLO_EXPERT` / `SOLO_LIGHT`):** الفلسفة التشغيلية، المقارنة بين الأوضاع الثلاثة، حوكمة `SOLO_DIRECT` المحروسة، الاستقلالية الميدانية Tier 2 دون اشتراط `Blueprint`، وضمان صفر فقدان عند التبديل. |
| **[`docs/DESIGN_SYSTEM_UI_UX.md`](./docs/DESIGN_SYSTEM_UI_UX.md)** | **الدستور البصري ونظام التصميم لتجربة وواجهة المستخدم:** المرجع الشامل لجميع المكونات المشتركة، أزرار `Action3DButton`، بطاقات `GmaoKpiCard`، شبكة `GmaoIndustrialDataGrid`، منظومة الفلاتر، قواعد الوضع الفاتح والداكن، وقالب إنشاء الصفحات الجديدة بدون ارتباك. |
| **[`docs/COMPOSANTS_HIERARCHIE_ET_IDENTIFIANTS.md`](./docs/COMPOSANTS_HIERARCHIE_ET_IDENTIFIANTS.md)** | فلسفة الترقيم الثلاثي (`ID / CODE / REF`) والهيكل الهرمي الرباعي للمكونات (`Groupes ➔ Familles ➔ Templates ➔ Stock Entrepôt`). |
| **[`docs/WIZARD_ENGINE.md`](./docs/WIZARD_ENGINE.md)** | توثيق محرك المعالجات الموجهة (`Profile-Driven Wizard Engine`) ومفاتيح التفعيل (`WIZARD_FEATURE_FLAGS`). |
| **[`docs/USER_MANUAL.md`](./docs/USER_MANUAL.md)** | الدليل التشغيلي الميداني للمديرين والمهندسين وفنيي الصيانة. |
| **[`docs/SECURITY_LICENSE_GATE.md`](./docs/SECURITY_LICENSE_GATE.md)** | بوابة الدخول بالمفتاحين (`AND`) وكود التفعيل المحلي وتدوير المفاتيح (`LOGIN-LICENSE-P0`). |
| **[`docs/OPERATIONAL_SECURITY_GUIDE.md`](./docs/OPERATIONAL_SECURITY_GUIDE.md)** | الدليل التشغيلي للأمن الميداني في المصنع والورشة وإدارة الأجهزة المشتركة. |
| **[`docs/WINDOWS_DESKTOP_AND_SQLITE.md`](./docs/WINDOWS_DESKTOP_AND_SQLITE.md)** | دليل التشغيل المحلي على Windows وتخزين SQLite أحادي الملف (`scripts/windows/`). |
| **[`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md)** | تعليمات البناء الإنتاجي (`npm run build`) وتشغيل خادم الشبكة المحلية (`server.ts`). |
| **[`docs/INDUSTRIAL_STANDARDS_ROADMAP.md`](./docs/INDUSTRIAL_STANDARDS_ROADMAP.md)** | **سجل دمج المعايير الصناعية العالمية (الموجات 1–4 + `R1–R5` — ✅ مكتملة ومُتحقَّق منها):** `ISO 14224` (ترميز الأعطال الرباعي)، `EN 13306` (وراثة `CompTemplate`، `Bimestriel 2M`، ومعايير القبول والتوقف)، `IEC 81346` (`Functional Location Tag` والتدوير الذري `Swap`)، و`ISO 22745` (`0.8×MTBF ➔ PM` و`Auto-Criticality ABC` و`Noun-Modifier`). |
| **[`docs/ANTI_GAMING_KPI_ENGINE.md`](./docs/ANTI_GAMING_KPI_ENGINE.md)** | **محرك التحقق المتقاطع لمؤشرات الأداء ومكافحة التحايل (`Anti-Gaming KPI Engine` — قانون جودهارت · `EN 13306` · `ISO 14224`):** مؤشر الإصلاح من المرة الأولى (`FTFR / Rework 14j`) مقابل `MTTR`، كاشف الأعطال الشبح (`Ghost Failures PDR ±2j`) مقابل `MTBF`، عائد الصيانة الوقائية (`PM Yield`)، الـ `Backlog` الحقيقي بالأسابيع وتقسيم `Ready / Waiting (MLD)` مع شرائح التعمير (`Aging`)، واتجاهات الاعتمادية المتدحرجة `6M / 12M`. |
| **[`docs/OPERATIONAL_EXCELLENCE_BATCH1.md`](./docs/OPERATIONAL_EXCELLENCE_BATCH1.md)** | **حزمة التميز التشغيلي — الحزمة الأولى (`Batch 1 Operational Excellence`):** لوحة ملاحظات وإجراءات الورشة (`#action_board`) مع التحويل لـ `DI/PM`، خريطة مناطق التخزين والرفوف والمخزون الراكد و5 حالات لمنع الطلب المزدوج، مخطط المصنع التفاعلي `Plan 2D Usine`، دفتر تسليم الورديات اليومي (`Cahier de Passation`)، خزنة الوثائق التقنية للآلة (`PDF Vault` بـ `IDB_ONLY` وحارس 3MB/MIME)، تصنيف `Amélioratif EN 13306`، وخطوط اتجاه 6 أشهر في لوحة القيادة. |
| **[`docs/COMPLIANCE_GOVERNANCE_BATCH2.md`](./docs/COMPLIANCE_GOVERNANCE_BATCH2.md)** | **حزمة الامتثال الصناعي والحوكمة المتقدمة — الحزمة الثانية (`Batch 2 Compliance & Governance`):** سجل الفحوصات التنظيمية الإلزامية (`VGP / Q18 / Étalonnage / ATEX`) مع تتبع التحفظات وتحويلها لـ `DI` بضغطة واحدة، سجل الموردين وعقود الـ `SLA` مع قياس الالتزام الفعلي، رادار انتهاء ضمان الآلات (`Garanties Parc`)، تأهيلات الفنيين (`Habilitations Élec / CACES / SST`) في شاشة المستخدمين، تفكيك `EN 13306` لزمن الاستجابة `MWT` مقابل `MTTR`، وحساب العبء الوقائي السنوي ومكافئ `ETP`. |
| **[`docs/WEB_WORKERS_AND_OFFLINE_OUTBOX.md`](./docs/WEB_WORKERS_AND_OFFLINE_OUTBOX.md)** | **محرك المعالجة غير الحاجبة (`Web Workers`) وصندوق الصادر الحتمي دون اتصال (`SyncQueueService`):** نقل قراءة وبناء Excel Type A وأرشيفات `PKZIP` وملفات JSON الضخمة إلى `dataProcessing.worker.ts` عبر `Transferable` وحارس مهلة `30s`، وتحصين طابور المزامنة دون اتصال بمفاتيح الإديمبوتنس `opId` و`baseRev` و`Exponential Backoff + Jitter` واستئناف `visibilitychange`. |
| **[`docs/MDNS_AND_STREAMING_IMPORT.md`](./docs/MDNS_AND_STREAMING_IMPORT.md)** | **اكتشاف الشبكة المحلية الاختياري (`mDNS UDP 5353`) والاستيراد المتدفق عبر `SQLite Staging`:** مستجيب `RFC 6762/6763` اختياري (`GMAO_ENABLE_MDNS=true`) مع إبقاء `QR Code` والـ `IP` اليدوي كخطة بديلة مضمونة لـ VLANs، واستيراد دفعات ضخم `O(chunk)` عبر جداول تجهيز `SQLite` مع إديمبوتنس `(batch_id, chunk_index)` وتدفق `application/x-ndjson`. |
| **[`docs/APM_ADVANCED_ENGINES.md`](./docs/APM_ADVANCED_ENGINES.md)** | **محركات الاستدلال الهندسي والـ APM من الجيل القادم (`Pure-TS, Zero Dependencies, Tier-3 Strict`):** موثوقية **Weibull** (برنارد + Lanczos Gamma)، الجدولة المقيدة بـ **Simulated Annealing**، بيان التبعية السببية **`IEC 81346` (`LOTO Blast Radius` + `LCA`)**، نواة وجسر **`CRDT` (`HLC + LWW-Map + PN-Counter`)**، ومحاكاة دورة الحياة **`Monte Carlo ISO 55000` (`EAC / P95 VaR`)** مع خريطة الربط الكاملة بالواجهات. |
| **[`docs/ZERO_TRUST_VERIFICATION_ENGINES.md`](./docs/ZERO_TRUST_VERIFICATION_ENGINES.md)** | **محركات هندسة البرهان القابل للتدقيق (`Zero-Trust & Verifiable Engineering` — `Pure-TS, Zero Dependencies, Tier-3 Strict`):** صندوق الزجاج الحسابي **Glass-Box Math** بصيغ وتصدير `.xlsx` حية، سلسلة التجزئة التشفيرية **`SHA-256` (`Canonical JSON`)**، التشخيص الذاتي للثوابت الـ 4 وشهادة **`CERT-NEXUS`**، التحقق الميداني **`HMAC-SHA256 QR`** ضد التوقيع الصوري، والخزنة السيادية المستقلة **Autonomous Offline HTML Vault**. |
| **[`docs/CLOSED_LOOP_OR_AND_FORMAL_ENGINES.md`](./docs/CLOSED_LOOP_OR_AND_FORMAL_ENGINES.md)** | **محركات بحوث العمليات المغلقة والتحقق الصوري (`Closed-Loop OR & Formal Engines` — `Pure-TS, Zero Dependencies, Tier-3 Strict`):** أنواع الوحدات الفيزيائية `PhysicalUnits`، مدقق آلات الحالة الشامل `FiniteStateModelChecker` (`TLA+-style`)، فهرس البحث بالبتات `SuccinctBitsetTrigramIndex` (`Ctrl+K`)، التشخيص البايزي `ISO 14224`، الصيانة الانتهازية `0/1 Knapsack`، قطع الغيار الحرجة `Poisson/Palm`، وتقييم الموردين المغلق `TOPSIS`. |

---

## 🖥️ 3. مواصفات شاشات العرض التفصيلية (`docs/*_VIEW.md`)

> **قاعدة للوكلاء:** افتح فقط ملف الشاشة التي تقوم بتعديلها فعلياً.

| الملف | الشاشة المقابلة في الكود |
| :--- | :--- |
| **[`docs/DASHBOARD_VIEW.md`](./docs/DASHBOARD_VIEW.md)** | لوحة القيادة والمؤشرات التنفيذية (`DashboardView.tsx`). |
| **[`docs/MACHINES_VIEW.md`](./docs/MACHINES_VIEW.md)** | سجل آلات الإنتاج، العائلات، القوالب، الـ `Blueprint` المعرفي، وجواز الآلة 360° (`MachinesRegisteredView.tsx`). |
| **[`docs/EQUIPEMENTS_VIEW.md`](./docs/EQUIPEMENTS_VIEW.md)** | شاشة معدات النظام العام والمرافق وفئاتها (`EquipmentView.tsx` — `#equipment`). |
| **[`docs/STOCK_VIEW.md`](./docs/STOCK_VIEW.md)** | مخزون قطع الغيار `PDR` ومركز التموين وأوامر الشراء `PO` (`StockView.tsx`). |
| **[`docs/MOUVEMENTS_VIEW.md`](./docs/MOUVEMENTS_VIEW.md)** | دفتر الأستاذ الموحد لحركات المخزون (`MouvementsView.tsx`). |
| **[`docs/SORTIE_RAPIDE_VIEW.md`](./docs/SORTIE_RAPIDE_VIEW.md)** | بوابة الصرف والإدخال السريع وطلبيات الصرف الميدانية (`SortieRapideView.tsx`). |
| **[`docs/SORTIE_EXTERNE_VIEW.md`](./docs/SORTIE_EXTERNE_VIEW.md)** | أوامر الإنجاز بالورشة الميكانيكية (`BON-ATEL`) والصيانة الخارجية/لف المحركات (`SORT-EXT`) (`SortieExterneBobinageTab.tsx`). |
| **[`docs/ENTREPOT_VIEW.md`](./docs/ENTREPOT_VIEW.md)** | مستودع المكونات الدوارة والأجزاء المركبة (`EntrepotView.tsx`). |
| **[`docs/COMPONENTS_VIEW.md`](./docs/COMPONENTS_VIEW.md)** | المرجعيات الهيكلية المزدوجة للأعضاء الدوارة والأجزاء الميكانيكية (`CompGroupView`, `CompFamilyView`, `CompTemplateView`, `PartGroupView`, `PartTypeView`, `PartDesignationView`). |
| **[`docs/PREVENTIVE_VIEW.md`](./docs/PREVENTIVE_VIEW.md)** | الصيانة الوقائية (مصفوفة 52 أسبوعاً + الصيانة بالعدادات `PreventiveMetersView.tsx`). |
| **[`docs/ZONES_VIEW.md`](./docs/ZONES_VIEW.md)** | الورش والمناطق الجغرافية (`ZonesView.tsx`). |
| **[`docs/UTILISATEURS_VIEW.md`](./docs/UTILISATEURS_VIEW.md)** | إدارة الكادر البشري، الفنيين، المشرفين، والأدوار (`UtilisateursView.tsx`). |
| **[`docs/SETTINGS_BACKUP.md`](./docs/SETTINGS_BACKUP.md)** | الإعدادات، المزامنة عبر الشبكة المحلية `LAN`, النسخ الاحتياطي، وسجل التدقيق المؤسسي (`SettingsView.tsx`). |

---

## 📖 4. التوثيق الحي ثنائي الطبقة حسب المجموعات (`docs/modules/*` ➔ `GuideView.tsx`)

هذه الملفات تُقرأ مباشرة داخل شاشة **`Guide d'utilisation`** (`src/presentation/pages/system/GuideView.tsx`) وتجمع بين **مرجع الهندسة والمعمارية للمطورين/الوكلاء (`GROUP_ARCHITECTURE.md`)** و**الأدلة التشغيلية للمستخدمين (`page-*.md`)**:

### المجموعة 01: `Stock PDR, Hiérarchie 3-Niveaux, Mouvements & Commandes (PO)` (`docs/modules/01-stock-pdr/`)
- **[`docs/modules/01-stock-pdr/GROUP_ARCHITECTURE.md`](./docs/modules/01-stock-pdr/GROUP_ARCHITECTURE.md)** — المرجع المعماري للمطورين والوكيل في **`TEAM_FULL`** و**`SOLO_EXPERT`** (هرم `Group ➔ Type ➔ Designation/SKU`، إسقاط `hideStockBalances`، الربط المباشر `Sortie ➔ BT/PM` بدون خصم مزدوج، محرك `IncrementalStockIndex` $O(1)$، الحجز المؤقت `Maker-Checker`، دورة `PO` وفك حجز `BT` التلقائي `poReceiptUnblockService.ts`، الجرد الدوري `ABC` ودقة المخزون `IRA %` `cycleCountService.ts`، التنبؤ الديناميكي `MRP / Days-of-Cover / ROP` `stockMrpForecastService.ts`، العملة الديناميكية `useCurrency()`، وسجل التدقيق `AUDIT_EVENTS`).
- **[`docs/modules/01-stock-pdr/page-stock-articles.md`](./docs/modules/01-stock-pdr/page-stock-articles.md)** — دليل المستخدم التشغيلي لشاشة `Stock Articles` (`TEAM_FULL` وإسقاطها غير الإتلافي في `SOLO_EXPERT`)، الفلاتر الشلالية، إظهار المحجوز/المتاح الصافي، حملات **الجرد الدوري `ABC` ومؤشر `IRA %`**، **التنبؤ الديناميكي `MRP` وأيام التغطية `DoC` ونقطة الطلب `ROP`**، العملة الديناميكية، ومركز أوامر الشراء `PO` مع فك حجز `BT` المنتظرة تلقائياً.
- **[`docs/modules/01-stock-pdr/page-sortie-entree-rapide.md`](./docs/modules/01-stock-pdr/page-sortie-entree-rapide.md)** — دليل المستخدم التشغيلي لشاشة `Sortie & Entrée Rapide` في `TEAM_FULL` (التدفقات الـ 5 وطلبيات الميدان) و`SOLO_EXPERT` (الاستمارات الداخلية بدون أرصدة، الربط المباشر بـ `BT` التصحيحي ومهام الوقائي، ووصل الورشة).
- **[`docs/modules/01-stock-pdr/page-groupes-pdr.md`](./docs/modules/01-stock-pdr/page-groupes-pdr.md)** — دليل المستخدم التشغيلي لشاشة `Groupes PDR` (المستوى 1 — `#pdr_groups`) في `TEAM_FULL` و`SOLO_EXPERT`.
- **[`docs/modules/01-stock-pdr/page-types-pdr.md`](./docs/modules/01-stock-pdr/page-types-pdr.md)** — دليل المستخدم التشغيلي لشاشة `Types PDR` (المستوى 2 — `TYP-XX` المرتبطة بـ `id_group` وفلتر `Non classé` `UNCLASSIFIED`) في `TEAM_FULL` و`SOLO_EXPERT`.
- **[`docs/modules/01-stock-pdr/page-designations-pdr.md`](./docs/modules/01-stock-pdr/page-designations-pdr.md)** — دليل المستخدم التشغيلي لشاشة `Désignations PDR` (المستوى 3) مع إخفاء الأرصدة والوصول السريع لـ `Sortie Rapide` في `SOLO_EXPERT`.

### المجموعة 02: `Parc Machines, Blueprints & Architecture 3-Tiers` (`docs/modules/02-parc-machines/`)
- **[`docs/modules/02-parc-machines/GROUP_ARCHITECTURE.md`](./docs/modules/02-parc-machines/GROUP_ARCHITECTURE.md)** — المرجع المعماري للمطورين والوكيل (فلسفة الطبقات الثلاث `Tier 1..3`، فصل إدارة آلات الإنتاج `PRODUCTION` عن معدات النظام العام `SYSTEM_GENERAL` التي تُدار في `#equipment`، التجميع التشغيلي `MACHINE | LINE`، جواز صحة الآلة 360° ومؤشر `BER`، دمج الـ `BOM As-Built` في `Nexus`، وسياسة `Safe Archive`).
- **[`docs/modules/02-parc-machines/page-machines-registered.md`](./docs/modules/02-parc-machines/page-machines-registered.md)** — دليل المستخدم التشغيلي لشاشة `Machines Enregistrées` (إنشاء وتعديل آلات الإنتاج، عرض معدات النظام العام مع التوجيه المباشر لصفحة `#equipment`، وجواز الآلة 360° والملصق الميداني `QR`).
- **[`docs/modules/02-parc-machines/page-families-machines.md`](./docs/modules/02-parc-machines/page-families-machines.md)** — دليل المستخدم التشغيلي لشاشة `Familles de Machines` (`FAM-XX`).
- **[`docs/modules/02-parc-machines/page-templates-machines.md`](./docs/modules/02-parc-machines/page-templates-machines.md)** — دليل المستخدم التشغيلي لشاشة `Modèles / Templates de Machines` (`TPL-XXX`).
- **[`docs/modules/02-parc-machines/page-blueprints-machines.md`](./docs/modules/02-parc-machines/page-blueprints-machines.md)** — دليل المستخدم التشغيلي لشاشة `Blueprints Machines` (التوأم المعرفي ونشر الخطط الوقائية بضغطة واحدة).
- **[`docs/modules/02-parc-machines/page-arborescence-nexus.md`](./docs/modules/02-parc-machines/page-arborescence-nexus.md)** — دليل المستخدم التشغيلي لشاشة `Arborescence & Nomenclature Réelle (Nexus BOM)`.

### المجموعة 03: `Maintenance Préventive & Compteurs (Meter PM)` (`docs/modules/03-preventive-meters/`)
- **[`docs/modules/03-preventive-meters/GROUP_ARCHITECTURE.md`](./docs/modules/03-preventive-meters/GROUP_ARCHITECTURE.md)** — المرجع المعماري للمطورين والوكيل (المحرك الهجين `CALENDRIER | COMPTEUR | HYBRIDE`، قوائم الفحص المهيكلة و`Auto-DI` `preventiveChecklistService.ts`، موازن الحمل والسعة وحارس `HSE` `scheduleBalancerService.ts`، الذاكرة الزمنية `PREVENTIVE_EXECUTIONS`، خوارزميات `MeterService`، وحوكمة `Maker-Checker`).
- **[`docs/modules/03-preventive-meters/page-preventive-planning-meters.md`](./docs/modules/03-preventive-meters/page-preventive-planning-meters.md)** — دليل المستخدم التشغيلي لشاشة `Planning & Compteurs Préventifs` (عروض التخطيط الـ 6 بما فيها `Charge & Capacité`، قوائم الفحص المهيكلة و`Auto-DI`، تسجيل الزيارات، جولات العدادات المجمعة `Tournée d'Atelier`، وجولات النظام العام).
- **[`docs/modules/03-preventive-meters/page-preventive-referentiel.md`](./docs/modules/03-preventive-meters/page-preventive-referentiel.md)** — دليل المستخدم التشغيلي لشاشة `Ingénierie & Référentiel Préventif` (مصمم الخطط `Plan Builder`، بطاقات الإرشاد للأعضاء `Guides & PDR`، وكتالوج أفعال `AFNOR`).

### المجموعة 04: `Maintenance Corrective (DI / BT / LOTO / Besoins / Atelier Mécanique / Clôture RCA & Catalogue)` (`docs/modules/04-corrective-di-bt/`)
- **[`docs/modules/04-corrective-di-bt/GROUP_ARCHITECTURE.md`](./docs/modules/04-corrective-di-bt/GROUP_ARCHITECTURE.md)** — المرجع المعماري للمطورين والوكيل (آلة الحالات المحدودة `WorkOrderStateMachine`، عزل الطاقة `LOTO` `lotoService.ts`، ضمان الخصم الفريد للمخزون `1×`، حارس الضمان والعقود الفوري `warrantyGuardService.ts`، الخط الزمني `work_order_stream` وخزنة صور `WebP` وواجهة `/api/gmao/media`، جسر طلبات الاحتياج `NeedRequest` وأوامر الورشة `BR / RECT`، حوكمة `TEAM_FULL` مقابل `SOLO_EXPERT`، وتقرير `RCA` وخوارزميات `MTTR/MTBF/Pareto`).
- **[`docs/modules/04-corrective-di-bt/page-demandes-intervention.md`](./docs/modules/04-corrective-di-bt/page-demandes-intervention.md)** — دليل المستخدم التشغيلي لشاشة `Demandes d'Intervention` (تسجيل البلاغات الطارئة، تنبيه الضمان والعقود الفوري `WarrantyGuardBanner`، الإنشاء المسبق بنقرة واحدة من الكتالوج عبر `CORRECTIVE_DI_PRESET`، خيار `LOTO`، والتحويل الفوري **`Créer BT & Démarrer Live ⚡`**).
- **[`docs/modules/04-corrective-di-bt/page-bons-travail.md`](./docs/modules/04-corrective-di-bt/page-bons-travail.md)** — دليل المستخدم التشغيلي لشاشتي `Bons de Travail` و `Intervention Live` (مراقب `SLA` والتصعيد بضغطة واحدة `SlaGovernancePanel`، التشغيل الزمني المباشر، بروتوكول `LOTO`، الخط الزمني وصور `WebP` دون اتصال `Journal & Photos`، الرصيد اللحظي لقطع الغيار وفك الحجز الآلي عند استلام `PO`، طلبات الاحتياج `BES` وبونات الورشة `BR / RECT`، والإغلاق المباشر `SOLO_DIRECT` مقابل `Maker-Checker`).
- **[`docs/modules/04-corrective-di-bt/page-atelier-mecanique.md`](./docs/modules/04-corrective-di-bt/page-atelier-mecanique.md)** — دليل المستخدم التشغيلي لتبويب `Atelier Fabrication Mécanique — Bons de Réalisation (BR) & Rectification (RECT)` (`AtelierFabricationTab.tsx` وطباعة الأوامر الرسمية `AtelierFabOrderPrintModal.tsx` — `#corrective_atelier`).
- **[`docs/modules/04-corrective-di-bt/page-cloture-analyse.md`](./docs/modules/04-corrective-di-bt/page-cloture-analyse.md)** — دليل المستخدم التشغيلي لشاشتي `Rapports Clôturés` و `Analyse Corrective & Pareto` (التقرير التقني الرسمي A4 وتحليل السبب الجذري `RCA` المحفوظ في SSOT عبر `handleSaveInterventionReport`، تحليلات باريتو 80/20، ومؤشرات `MTTR/MTBF`).
- **[`docs/modules/04-corrective-di-bt/page-catalogue-correctif.md`](./docs/modules/04-corrective-di-bt/page-catalogue-correctif.md)** — دليل المستخدم التشغيلي لشاشة `Catalogue des Données / Référentiel Correctif` (قاعدة الأعراض، الأعمال المعيارية، مصفوفة العرض-الحل مع استنتاج الفئة تلقائياً، إدارة الفنيين بدون فقدان بيانات، وحراس الصلاحيات `RBAC`).
- **[`docs/modules/04-corrective-di-bt/page-historique-pieces-correctif.md`](./docs/modules/04-corrective-di-bt/page-historique-pieces-correctif.md)** — دليل المستخدم التشغيلي لشاشتي `Historique Correctif` (`#corrective_history`) و`Pièces Consommées en Correctif` (`#corrective_pieces`).

### المجموعة 05: `Entrepôt Organes & Pièces Détachées` (`docs/modules/05-entrepot-organes/`)
- **[`docs/modules/05-entrepot-organes/GROUP_ARCHITECTURE.md`](./docs/modules/05-entrepot-organes/GROUP_ARCHITECTURE.md)** — المرجع المعماري للمطورين والوكيل (الهرم المزدوج رباعي المستويات للأعضاء `CompGroup ➔ CompFamily ➔ CompTemplate ➔ Entrepôt` وللأجزاء `PartGroup ➔ PartType ➔ PartDesignation ➔ Entrepôt`، حقول لوحة المحرك `C2`، رباعية التصنيع بالورشة `C3`، دورة الحياة الفيزيائية للأعضاء، وتقييم صحة العضو `componentHealthScore`).
- **[`docs/modules/05-entrepot-organes/page-entrepot-organes.md`](./docs/modules/05-entrepot-organes/page-entrepot-organes.md)** — دليل المستخدم التشغيلي لشاشة `Entrepôt Organes & Pièces` (التبديل بين الأعضاء والقطع، التثبيت على الآلات، التتبع الحركي، وتصنيف الحالات).
- **[`docs/modules/05-entrepot-organes/page-groupes-organes.md`](./docs/modules/05-entrepot-organes/page-groupes-organes.md)** — دليل المستخدم التشغيلي لشاشة `Groupes d'Organes` (`CompGroupView.tsx` — `#comp_groups`).
- **[`docs/modules/05-entrepot-organes/page-familles-organes.md`](./docs/modules/05-entrepot-organes/page-familles-organes.md)** — دليل المستخدم التشغيلي لشاشة `Familles d'Organes` (`CompFamilyView.tsx` — `#comp_families`).
- **[`docs/modules/05-entrepot-organes/page-modeles-organes.md`](./docs/modules/05-entrepot-organes/page-modeles-organes.md)** — دليل المستخدم التشغيلي لشاشة `Modèles / Templates d'Organes` (`CompTemplateView.tsx` — `#comp_templates` ولوحة البيانات الكهربائية والميكانيكية `C2`).
- **[`docs/modules/05-entrepot-organes/page-groupes-pieces.md`](./docs/modules/05-entrepot-organes/page-groupes-pieces.md)** — دليل المستخدم التشغيلي لشاشة `Groupes de Pièces (Parts)` المستقلة (`PartGroupView.tsx` — `#part_groups`، الهرم الرباعي التوأم للأجزاء، وعزل البيانات عن مجموعات الأعضاء و`PDR`).
- **[`docs/modules/05-entrepot-organes/page-types-pieces.md`](./docs/modules/05-entrepot-organes/page-types-pieces.md)** — دليل المستخدم التشغيلي لشاشة `Types de Pièces` (`PartTypeView.tsx` — `#part_types` المرتبطة بـ `PartGroup`).
- **[`docs/modules/05-entrepot-organes/page-designations-pieces.md`](./docs/modules/05-entrepot-organes/page-designations-pieces.md)** — دليل المستخدم التشغيلي لشاشة `Désignations de Pièces` (`PartDesignationView.tsx` — `#part_designations` ورباعية الورشة `matiere_nuance`, `ref_plan`, `dimensions_brut`, `traitement_thermique`).

### المجموعة 06: `Pilotage, Finance & Gouvernance` (`docs/modules/06-pilotage-gouvernance/`)
> **ملاحظة معمارية:** تم إعداد **توثيقين مستقلين لكل صفحة**: دليل هندسي معماري للمطورين والوكلاء (`page-dev-*.md`) + دليل تشغيلي ميداني للمستخدمين (`page-user-*.md`).

- **[`docs/modules/06-pilotage-gouvernance/GROUP_ARCHITECTURE.md`](./docs/modules/06-pilotage-gouvernance/GROUP_ARCHITECTURE.md)** — المرجع المعماري الشامل لحوكمة المنظومة (الأركان الاستراتيجية، سياسة الصلاحيات Fail-Closed، التكامل المالي والتقارير، وإسقاط `TEAM_FULL` مقابل `SOLO_EXPERT`).
- **لوحة القيادة (`Dashboard`):**
  - **[`docs/modules/06-pilotage-gouvernance/page-dev-dashboard.md`](./docs/modules/06-pilotage-gouvernance/page-dev-dashboard.md)** — المرجع التقني (محرك التجميع، الكاش متعدد الطبقات L1/L2/L3، ومعادلات التوافر والاعتمادية دون حقن وهمي).
  - **[`docs/modules/06-pilotage-gouvernance/page-user-dashboard.md`](./docs/modules/06-pilotage-gouvernance/page-user-dashboard.md)** — دليل المستخدم التشغيلي (قراءة المؤشرات التنفيذية، تنبيهات الأعطال الحرجة، وقيمة المخزون).
- **الامتثال الصناعي وعقود الموردين وبطاقة الأداء (`Compliance Hub & Vendor Scorecard OTIF`):**
  - **[`docs/modules/06-pilotage-gouvernance/page-dev-compliance-hub.md`](./docs/modules/06-pilotage-gouvernance/page-dev-compliance-hub.md)** — المرجع التقني (`regulatoryControlService.ts`، بطاقة أداء الموردين والمقاولين `vendorScorecardService.ts` `OTIF + Rework <90j`، و`maintenanceWorkloadAndMwtService.ts`).
  - **[`docs/modules/06-pilotage-gouvernance/page-user-compliance-hub.md`](./docs/modules/06-pilotage-gouvernance/page-user-compliance-hub.md)** — دليل المستخدم التشغيلي (الفحوصات القانونية `VGP/Q18`، عقود `SLA`، **بطاقة أداء الموردين `Scorecard OTIF`**، الضمانات، وتأهيلات `HSE`).
- **مركز الاعتماد (`Validation Center`):**
  - **[`docs/modules/06-pilotage-gouvernance/page-dev-validation-center.md`](./docs/modules/06-pilotage-gouvernance/page-dev-validation-center.md)** — المرجع التقني (حوكمة `Maker-Checker` `VAL-1..VAL-5` في `TEAM_FULL` وإسقاط `SOLO_DIRECT` في `SOLO_EXPERT`، بنية `ValidationCenterQueuesResult`، فهرس $O(M+N)$ `createClaimReconciliationIndex`، دالة `reconcileFieldClaim`، حارس `Auto-DI`، ومصفوفة RBAC الدقيقة).
  - **[`docs/modules/06-pilotage-gouvernance/page-user-validation-center.md`](./docs/modules/06-pilotage-gouvernance/page-user-validation-center.md)** — دليل المستخدم التشغيلي (الأقسام الثلاثة المتراكبة وبطاقات الفلترة، مراجعة التقارير وتفادي الخصم المزدوج، واستخدام الشاشة في `TEAM_FULL` و`SOLO_EXPERT`).
- **المالية والميزانيات (`Finance & Budgets`):**
  - **[`docs/modules/06-pilotage-gouvernance/page-dev-finance-budgets.md`](./docs/modules/06-pilotage-gouvernance/page-dev-finance-budgets.md)** — المرجع التقني (مبدأ `Field Claim ≠ Coût Validé ≠ ERP`، بنية `FiscalBudgetConfig` بعملة الأساس `MAD`، التوزيع الرباعي للتكاليف `MO + PDR + Atelier + Externe approuvé`، استبعاد المؤرشف، `TCO/BER`، والإخفاء الافتراضي القابل لإعادة التفعيل في `SOLO_EXPERT`).
  - **[`docs/modules/06-pilotage-gouvernance/page-user-finance-budgets.md`](./docs/modules/06-pilotage-gouvernance/page-user-finance-budgets.md)** — دليل المستخدم التشغيلي (تخصيص الميزانية بعملة الأساس `MAD` مع العرض متعدد العملات `ISO 4217`، محاور التكلفة الأربعة، مؤشر `BER`، وخيار التفعيل في `SOLO_EXPERT`).
- **تقرير الوردية والأسبوعي (`Rapport Vacation & Hebdomadaire`):**
  - **[`docs/modules/06-pilotage-gouvernance/page-dev-shift-weekly-report.md`](./docs/modules/06-pilotage-gouvernance/page-dev-shift-weekly-report.md)** — المرجع التقني (`ShiftWeeklyReportEngine.ts`، عزل `PRODUCTION` عن `SYSTEM_GENERAL`، فصل `cout_atelier`، الامتثال الوقائي `B3`، تنبيهات `C3`، وتصديرات Excel 5 مقابل 4 أوراق تقنية في `SOLO_EXPERT`).
  - **[`docs/modules/06-pilotage-gouvernance/page-user-shift-weekly-report.md`](./docs/modules/06-pilotage-gouvernance/page-user-shift-weekly-report.md)** — دليل المستخدم التشغيلي (تسليم الورديات والمراجعة الأسبوعية، الفلاتر الزمنية، والعرض الكامل في `TEAM_FULL` مقابل السجل التقني الخالي من الأسعار والأرصدة في `SOLO_EXPERT`).
- **التقرير الشهري التنفيذي (`Rapport Mensuel Exécutif`):**
  - **[`docs/modules/06-pilotage-gouvernance/page-dev-executive-report.md`](./docs/modules/06-pilotage-gouvernance/page-dev-executive-report.md)** — المرجع التقني (`MonthlyReportCalculationService.ts`، مقارنات `M vs M-1`، حساب خسارة توقف الإنتاج `productionLossCost` والتكلفة الصناعية الإجمالية `totalIndustrialImpactCost`، `isStockItemArchived`، شريط شفافية المستبعدات، وتصديرات Excel 6 مقابل 5 أوراق تقنية في `SOLO_EXPERT`).
  - **[`docs/modules/06-pilotage-gouvernance/page-user-executive-report.md`](./docs/modules/06-pilotage-gouvernance/page-user-executive-report.md)** — دليل المستخدم التشغيلي (الملخص الشهري للإدارة `M vs M-1` وشريط خسارة توقف الإنتاج في `TEAM_FULL` والحصيلة الشهرية التقنية ومؤشرات الاعتمادية `MTTR/MTBF/OEE` و`B3` في `SOLO_EXPERT`).
- **المستخدمون والصلاحيات (`Utilisateurs & RBAC`):**
  - **[`docs/modules/06-pilotage-gouvernance/page-dev-utilisateurs.md`](./docs/modules/06-pilotage-gouvernance/page-dev-utilisateurs.md)** — المرجع التقني (مصفوفة `PERMISSIONS`، التشفير بـ AES-GCM 256-bit، وسياسة الحماية من الهجمات بالتخمين).
  - **[`docs/modules/06-pilotage-gouvernance/page-user-utilisateurs.md`](./docs/modules/06-pilotage-gouvernance/page-user-utilisateurs.md)** — دليل المستخدم التشغيلي (إدارة الحسابات، تعيين الأدوار الوظيفية، وسياسة الأرشفة الآمنة Soft Archive).
- **المناطق والورشات (`Zones & Ateliers`):**
  - **[`docs/modules/06-pilotage-gouvernance/page-dev-zones.md`](./docs/modules/06-pilotage-gouvernance/page-dev-zones.md)** — المرجع التقني (الفصل الصارم بين الجغرافيا والتراتب الفني، وحماية الحذف `handleDeleteZone`).
  - **[`docs/modules/06-pilotage-gouvernance/page-user-zones.md`](./docs/modules/06-pilotage-gouvernance/page-user-zones.md)** — دليل المستخدم التشغيلي (المخطط المكاني للمصنع، ربط الآلات والفنيين بالورش، ومنع حذف المناطق المشغولة).
- **المعدات والنظام العام (`Équipements & Système Général`):**
  - **[`docs/modules/06-pilotage-gouvernance/page-dev-equipment.md`](./docs/modules/06-pilotage-gouvernance/page-dev-equipment.md)** — المرجع التقني (`EquipmentView.tsx`، مشاركة SSOT الوحيد `STORAGE_KEYS.MACHINES` + `STORAGE_KEYS.GENERAL_SYSTEM_TYPES`، العزل الوظيفي عن شاشة آلات الإنتاج، وصلاحيات `equipment.*`).
  - **[`docs/modules/06-pilotage-gouvernance/page-user-equipment.md`](./docs/modules/06-pilotage-gouvernance/page-user-equipment.md)** — دليل المستخدم التشغيلي (إدارة معدات المرافق وفئات النظام العام `AIR/ELEC/SEC/CHILL` والترقيم التلقائي).
- **شجرة نيكسوس والتسميات الحقيقية (`Nexus As-Built & Digital Twins`):**
  - **[`docs/modules/06-pilotage-gouvernance/page-dev-nexus.md`](./docs/modules/06-pilotage-gouvernance/page-dev-nexus.md)** — المرجع التقني (بناء التسمية الموحدة buildUnifiedMachineNexusElements، تحليل فروقات البلوبرنت، واستنساخ التسمية للخطوط التوأم).
  - **[`docs/modules/06-pilotage-gouvernance/page-user-nexus.md`](./docs/modules/06-pilotage-gouvernance/page-user-nexus.md)** — دليل المستخدم التشغيلي (استعراض التشريح الفيزيائي للآلة، مقارنة الواقع مع النظرية، والربط المباشر مع أذونات الصرف السريعة).

### المجموعة 07: `Paramètres Système, Sauvegardes & Registre d'Audit` (`docs/modules/07-settings-systeme/`)
> **ملاحظة معمارية:** قسم الإعدادات هو العصب التقني للمنظومة؛ لذلك تم تفكيكه وتوثيق كل تبويب من تبويباته العشرة **بتوثيقين مستقلين** (دليل مطورين وهندسة + دليل مستخدمين وتشغيل).

- **[`docs/modules/07-settings-systeme/GROUP_ARCHITECTURE.md`](./docs/modules/07-settings-systeme/GROUP_ARCHITECTURE.md)** — المعمارية الكلية للإعدادات (SSOT، سياسة Zero Silent Seed، السيرفر المحلي LAN، التخزين الذري writeQueue، وسجل التدقيق).
- **1. الإشراف والتخزين (`Overview / Settings`):**
  - **[`docs/modules/07-settings-systeme/page-dev-settings-overview.md`](./docs/modules/07-settings-systeme/page-dev-settings-overview.md)** — المرجع التقني (إدارة التخزين الهجين LocalStorage/IndexedDB، عقد المصنع الفارغ، والتحقق الصحي).
  - **[`docs/modules/07-settings-systeme/page-user-settings-overview.md`](./docs/modules/07-settings-systeme/page-user-settings-overview.md)** — دليل المستخدم التشغيلي (مراقبة استهلاك الذاكرة، تهيئة المصنع الجديد، وتشغيل البيانات التجريبية).
- **2. منطق وتدفقات الحركات (`Movement Logic`):**
  - **[`docs/modules/07-settings-systeme/page-dev-mvt-logic.md`](./docs/modules/07-settings-systeme/page-dev-mvt-logic.md)** — المرجع التقني (معادلة المخزون الحتمية، محرك IncrementalStockIndex O(1)، والمسارات الخمسة).
  - **[`docs/modules/07-settings-systeme/page-user-mvt-logic.md`](./docs/modules/07-settings-systeme/page-user-mvt-logic.md)** — دليل المستخدم التشغيلي (فهم حركات الصرف والإدخال، حساب سعر التكلفة PUMP، ومنع الأخطاء).
- **3. حقن واستيراد البيانات (`Excel Data Injection`):**
  - **[`docs/modules/07-settings-systeme/page-dev-injection-excel.md`](./docs/modules/07-settings-systeme/page-dev-injection-excel.md)** — المرجع التقني (معالجة الملفات، فحص Schéma بـ Zod، والمعاينة الجافة Dry-Run).
  - **[`docs/modules/07-settings-systeme/page-user-injection-excel.md`](./docs/modules/07-settings-systeme/page-user-injection-excel.md)** — دليل المستخدم التشغيلي (تحميل النماذج الجاهزة، استيراد القوائم، وتصحيح الأخطاء).
- **4. المجلد المشترك والمزامنة (`Shared Folder & LAN Sync`):**
  - **[`docs/modules/07-settings-systeme/page-dev-directory-sync.md`](./docs/modules/07-settings-systeme/page-dev-directory-sync.md)** — المرجع التقني (خادم server.ts، أمان الـ Token، حل التعارضات 409، والكتابة الذرية).
  - **[`docs/modules/07-settings-systeme/page-user-directory-sync.md`](./docs/modules/07-settings-systeme/page-user-directory-sync.md)** — دليل المستخدم التشغيلي (ربط أجهزة التابلت بشبكة الورشة، ومتابعة حالة الاتصال بالخادم).
- **5. المطابقة والربط (`Entity Matching & Audit`):**
  - **[`docs/modules/07-settings-systeme/page-dev-matching-audit.md`](./docs/modules/07-settings-systeme/page-dev-matching-audit.md)** — المرجع التقني (خوارزميات فحص المفاتيح الأجنبية Orphaned FKs، وإعادة الربط التلقائي).
  - **[`docs/modules/07-settings-systeme/page-user-matching-audit.md`](./docs/modules/07-settings-systeme/page-user-matching-audit.md)** — دليل المستخدم التشغيلي (اكتشاف الآلات أو القطع المعزولة، وإعادة تعيينها بنقرة واحدة).
- **6. محرر قاعدة البيانات (`JSON Database Editor`):**
  - **[`docs/modules/07-settings-systeme/page-dev-json-editor.md`](./docs/modules/07-settings-systeme/page-dev-json-editor.md)** — المرجع التقني (الفحص النحوي، حماية التراكيب الحيوية، وحفظ التعديلات الطارئة).
  - **[`docs/modules/07-settings-systeme/page-user-json-editor.md`](./docs/modules/07-settings-systeme/page-user-json-editor.md)** — دليل المستخدم التشغيلي (عرض البيانات الخام، البحث بالكلمات، وضوابط الحذر).
- **7. النسخ الاحتياطي والتدقيق المؤسسي (`Backup & Audit Ledger`):**
  - **[`docs/modules/07-settings-systeme/page-dev-backup-audit.md`](./docs/modules/07-settings-systeme/page-dev-backup-audit.md)** — المرجع التقني (سجل AUDIT_EVENTS غير القابل للتعديل، التقاط الفروقات قبل/بعد، واستعادة الحالة الكاملة).
  - **[`docs/modules/07-settings-systeme/page-user-settings-backup-audit.md`](./docs/modules/07-settings-systeme/page-user-settings-backup-audit.md)** — دليل المستخدم التشغيلي (تصدير النسخ الدورية، الاسترجاع بعد الأعطال، وتتبع تاريخ العمليات).
- **8. بوابة الدخول بالمفتاحين، حساب المسؤول والخزنة المشفرة (`Dual-Key Auth Portal, Admin Account & Vault`):**
  - **[`docs/modules/07-settings-systeme/page-dev-admin-vault.md`](./docs/modules/07-settings-systeme/page-dev-admin-vault.md)** — المرجع التقني (بوابة الدخول بالمفتاحين `AND`، اشتقاق PBKDF2-SHA256 بـ 600 ألف تكرار، الجلسات الموقعة `HMAC-SHA256 Fail-Closed`، التشفير `AES-256-GCM`، مقاومة التخمين المشفرة، وإعادة التهيئة المحمية بالمفتاحين `Clé 1 + Clé 2`).
  - **[`docs/modules/07-settings-systeme/page-user-admin-vault.md`](./docs/modules/07-settings-systeme/page-user-admin-vault.md)** — دليل المستخدم التشغيلي (بوابة الدخول المنظّمة بعلامتي التبويب `Connexion` و`Clé 1 & Poste`، التكيف مع `Solo Expert` و`Équipe Complète`، الخزنة الرقمية، وإعادة التهيئة المصنعية المحمية).
- **9. الأداء وذاكرة التخزين المؤقت (`Performance & Cache`):**
  - **[`docs/modules/07-settings-systeme/page-dev-performance-cache.md`](./docs/modules/07-settings-systeme/page-dev-performance-cache.md)** — المرجع التقني (هيكلية الكاش L1/L2/L3، الإبطال الذكي بالوسوم Tag Invalidation، ومراقبة الـ Latency).
  - **[`docs/modules/07-settings-systeme/page-user-settings-performance-cache.md`](./docs/modules/07-settings-systeme/page-user-settings-performance-cache.md)** — دليل المستخدم التشغيلي (مؤشرات سرعة الاستجابة، وتفريغ الذاكرة المؤقتة لتحسين الأداء).
- **10. العملات والمالية الدولية (`Currency & Multi-Currency ISO`):**
  - **[`docs/modules/07-settings-systeme/page-dev-currency-finance.md`](./docs/modules/07-settings-systeme/page-dev-currency-finance.md)** — المرجع التقني (معايير ISO 4217، التحويل الآني للـ PUMP، والاحتفاظ بسعر الصرف التاريخي).
  - **[`docs/modules/07-settings-systeme/page-user-currency-finance.md`](./docs/modules/07-settings-systeme/page-user-currency-finance.md)** — دليل المستخدم التشغيلي (اختيار العملة الأساسية DA/MAD/EUR/USD، وتسجيل أسعار الصرف).
- **11. أوضاع التشغيل (`Workspace Modes — Équipe Complète / Solo Expert / Solo Light`):**
  - **[`docs/modules/07-settings-systeme/page-dev-workspace-modes.md`](./docs/modules/07-settings-systeme/page-dev-workspace-modes.md)** — المرجع التقني (`WorkspaceProfile`, `STORAGE_KEYS.WORKSPACE_PROFILE`, حراسة `SOLO_DIRECT`، وتزامن `config/system_flags.json`).
  - **[`docs/modules/07-settings-systeme/page-user-workspace-modes.md`](./docs/modules/07-settings-systeme/page-user-workspace-modes.md)** — دليل المستخدم التشغيلي (مقارنة الأوضاع الثلاثة، التبديل الآمن بين `TEAM_FULL` و`SOLO_EXPERT`، وقفل `SOLO_LIGHT` قيد التصميم).
- **12. المظهر، الشريط العلوي الكبسولي، كبسولة التبويبات العائمة، والشريط الجانبي (`Appearance, Capsule Header, TabsCapsuleBar & Sidebar`):**
  - **[`docs/modules/07-settings-systeme/page-dev-appearance.md`](./docs/modules/07-settings-systeme/page-dev-appearance.md)** — المرجع التقني (أوضاع `TabsCapsuleBar` الثلاثة `inline / floating_top / floating_bottom`، إزالة الازدواجية في `MobileSidebarDrawer`، مفاتيح `STORAGE_KEYS` المعتمدة، هوية `CircuitBrainIcon`، وحارس منع النسخ `copySelectionGuard.ts`).
  - **[`docs/modules/07-settings-systeme/page-user-appearance.md`](./docs/modules/07-settings-systeme/page-user-appearance.md)** — دليل المستخدم التشغيلي (تخصيص موضع كبسولة التبويبات، التبديل السريع أعلى/أسفل، تكيف الشريط العلوي مع `SOLO_EXPERT` والأدوار، وقواعد النسخ الآمن).





