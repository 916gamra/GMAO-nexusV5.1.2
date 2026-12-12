# 🏭 حزمة التميز التشغيلي — الحزمة الأولى (`OPERATIONAL_EXCELLENCE_BATCH1.md`)

> **النطاق:** توثيق معماري وتشغيلي شامل للركائز الخمس المنفذة في **الحزمة الأولى للتميز التشغيلي (Batch 1 — Operational Excellence)** داخل **NEXUS GMAO**، مع المحافظة الصارمة على مصدر الحقيقة الواحد (`SSOT`)، معادلة المخزون الحتمية، حوكمة `RBAC`، وهوية التصميم الصناعي الناضج (Light Mode + Obsidian Dark Mode).

---

## 1. الخلاصة التنفيذية والركائز الخمس

تستهدف الحزمة الأولى رفع السرعة الميدانية والوضوح البصري والذكاء اللوجستي للورشة وإدارة الصيانة عبر **5 ركائز متكاملة**:

| الركيزة | الوحدة / الشاشة | النواة المجردة (`Domain`) | واجهة العرض (`Presentation`) |
| :--- | :--- | :--- | :--- |
| **1. لوحة ملاحظات وإجراءات الورشة** | تبويب `Notes & Actions Atelier` (`#action_board`) | `OperationalExcellenceRepo` + `operationalExcellenceSlice` | `AtelierActionBoardView.tsx` |
| **2. خريطة مناطق التخزين والمخزون الراكد و5 حالات للتموين** | شاشة المخزون `StockView.tsx` | `stockIntelligenceService.ts` | `StockStorageZoneMap.tsx` + `StockDataGridRow.tsx` |
| **3. مخطط المصنع التفاعلي ثنائي الأبعاد (`Plan 2D Usine`)** | شاشة المناطق والورشات `ZonesView.tsx` | `plantLayout2DService.ts` | `PlantLayout2D.tsx` |
| **4. دفتر تسليم الورديات اليومي (`Cahier de Passation de Poste`)** | شاشة تقرير الوردية والأسبوعي `ShiftWeeklyReportView.tsx` | `OperationalExcellenceRepo` + `operationalExcellenceSlice` | `ShiftHandoverSection.tsx` |
| **5. خزنة الوثائق التقنية للآلة (`PDF Vault`) + تصنيف `Amélioratif EN 13306` + خطوط اتجاه لوحة القيادة (`Sparklines 6M`)** | `MachinePassport360Modal.tsx` · `DemandesInterventionTab.tsx` · `DashboardKPIs.tsx` | `machineDocumentValidator.ts` + `dashboardSparklineService.ts` | `MachineDocumentsVaultTab.tsx` · `DemandesInterventionModals.tsx` · `GmaoKpiCard.tsx` |

---

## 2. مفاتيح التخزين القياسية (`STORAGE_KEYS`) ومزامنة الشبكة المحلية (`LAN Sync`)

تم تسجيل أربعة كيانات قياسية جديدة في `src/infrastructure/persistence/storageKeys.ts`، ومربوطة بالكامل عبر `OperationalExcellenceRepo.ts` و`DataGateway.ts` و`useGmaoStore.ts` و`server.ts`:

| المفتاح البرمجي | قيمة التخزين (`STORAGE_KEYS`) | نوع التخزين | سياسة `IDB_ONLY` | كيان خادم LAN (`ALLOWED_ENTITIES`) |
| :--- | :--- | :--- | :---: | :--- |
| `ATELIER_NOTES` | `gmao_atelier_notes_v1` | `AtelierActionNote[]` | `Memory + localStorage + IDB` | `atelierNotes` |
| `SHIFT_HANDOVERS` | `gmao_shift_handovers_v1` | `ShiftHandoverLog[]` | `Memory + localStorage + IDB` | `shiftHandovers` |
| `PLANT_LAYOUT_2D` | `gmao_plant_layout_2d_v1` | `PlantLayout2DConfig` (كائن قاموسي في `OBJECT_ENTITY_SET`) | `Memory + localStorage + IDB` | `plantLayout2D` |
| `MACHINE_DOCUMENTS` | `gmao_machine_documents_v1` | `MachineTechnicalDocument[]` | **نعم (`IDB_ONLY_KEYS`)** | `machineDocuments` |

### الضمانات المعمارية المطبّقة
1. **عدم إجهاد `localStorage`:** ملفات `PDF` والصور التقنية المشفرة `DataURL` داخل `MACHINE_DOCUMENTS` تُحفظ في **IndexedDB فقط** (`IDB_ONLY_KEYS`) لمنع تجاوز حصة 5MB في `localStorage`.
2. **التصفير المصنعي (`clearAllForRealFactory`):** يقوم `DataGateway.clearAllForRealFactory()` و`useGmaoStore.handleClearAllForRealFactory()` بتصفير جميع الكيانات الأربعة دون حقن أي بيانات تجريبية صامتة (`Zero Silent Seed`).
3. **حوكمة الصلاحيات (`RBAC Fail-Closed`):**
   - تم تسجيل `atelierNotes` و`shiftHandovers` ضمن `FIELD_WRITABLE_ENTITIES` و`MAGASIN_WRITABLE_ENTITIES` في `src/core/security/serverRbacPolicy.ts` حتى يتمكن الفنيون وأمناء المخازن من تسجيل ملاحظات الورشة وتسليم الورديات، مع إبقاء `plantLayout2D` و`machineDocuments` تحت صلاحيات الإدارة والإشراف.
   - تُسجَّل العمليات الحرجة (تحويل ملاحظة إلى `DI`، اعتماد استلام الوردية `Acknowledge`، رفع/حذف الوثائق) في سجل التدقيق المؤسسي غير القابل للتعديل `AUDIT_EVENTS`.

---

## 3. التفاصيل الهندسية للركائز الخمس

### الركيزة 1: لوحة ملاحظات وإجراءات الورشة (`Atelier Action Board`)
- **الملف:** `src/presentation/pages/operations/AtelierActionBoardView.tsx`
- **المسار:** تبويب `action_board` داخل مجموعة `Dashboard` (`navConfig.ts`, `MobileSidebarDrawer.tsx`, `AppRouter.tsx`).
- **القدرات:**
  - مستويات أولوية منضبطة (`URGENT | MOYEN | FAIBLE`) وحالات دورة حياة واضحة (`OPEN | IN_PROGRESS | DONE`).
  - ربط اختياري بآلة نشطة فقط عبر `filterActiveMachines(machines)` ومنطقة/ورشة وموعد استحقاق ومسؤول.
  - **تحويل بنقرة واحدة إلى الصيانة التصحيحية (`DI`):** ينشئ طلب تدخل (`CorrectiveIntervention`) فعلياً في `SSOT`، ويربطه عبر `linkedDiId`، ويحدّث حالة الملاحظة إلى `IN_PROGRESS` مع تسجيل حدث `ATELIER_NOTE_CONVERTED_TO_DI` في `AUDIT_EVENTS`.
  - **تحويل مباشر إلى تخطيط الصيانة الوقائية (`PM`):** ينقل المستخدم مباشرة مع سياق الآلة والملاحظة.

### الركيزة 2: ذكاء المخزون — خريطة المناطق، المخزون الراكد، و5 حالات لمنع الطلب المزدوج
- **النواة المجردة:** `src/domain/stock/stockIntelligenceService.ts`
- **المكونات:** `StockStorageZoneMap.tsx` و`StockDataGridRow.tsx` المدمجان في `StockView.tsx`.
- **عدم المساس بمعادلة المخزون الحتمية:** تقرأ الخدمة `StockCalculationService.calculateStockActuel` دون تعديل `IncrementalStockIndex` أو إحداث خصم مزدوج.
- **الحالات الخمس للتموين (`SmartReplenishmentStatus`):**
  1. `RUPTURE`: رصيد فعلي `<= 0` ولا توجد كمية في الطريق (`inTransitQty === 0`).
  2. `RUPTURE_EN_CDE`: رصيد فعلي `<= 0` لكن توجد طلبية شراء مفتوحة (`DRAFT | SENT | PARTIAL_RECEIVED`) تغطي العجز جزئياً أو كلياً (`En cde +X`).
  3. `A_COMMANDER`: رصيد فعلي `<= seuil` والرصيد الفعال (`stockActuel + inTransitQty`) لا يزال `<= seuil`.
  4. `CDE_EN_COURS`: رصيد فعلي `<= seuil` لكن الكمية قيد التوريد ترفع الرصيد الفعال فوق `seuil` (**منع الطلب المزدوج**).
  5. `OK`: الرصيد فوق الحد الأدنى.
- **كشف المخزون الراكد (`DormantStockTier`):**
  - `ACTIVE`: آخر حركة منذ `<= 180` يوماً.
  - `SLOW_180D`: بدون حركة بين `181` و`365` يوماً مع رصيد `> 0`.
  - `DORMANT_365D`: بدون حركة لأكثر من `365` يوماً مع رصيد `> 0`.
  - `NEVER_MOVED`: لا توجد أي حركة مسجلة مطلقاً مع رصيد `> 0`.
- **خريطة مناطق التخزين والرفوف (`Plan des Zones & Rayonnages`):** تجميع فوري حسب `emplacement` مع عدد المراجع، القيمة المالية، حالات العجز/التنبيه/الركود، وفلترة بنقرة واحدة للجدول.

### الركيزة 3: مخطط المصنع التفاعلي ثنائي الأبعاد (`Plan 2D Usine`)
- **النواة المجردة:** `src/domain/plant/plantLayout2DService.ts`
- **المكون:** `src/presentation/components/plant/PlantLayout2D.tsx` (مدمج في `ZonesView.tsx` عبر زر التبديل `Vue Zones | Plan 2D Usine`).
- **القدرات:**
  - حساب حالة التشغيل الحية لكل آلة (`RUNNING` أخضر · `MAINTENANCE` كهرماني · `STOPPED` أحمر عند وجود عطل `arret_machine` غير مغلق) وشارات أوامر العمل المفتوحة (`BT`) والوقائي المتأخر (`PM`).
  - توزيع تلقائي حتمي بالشبكة (`Auto-grid`) عند عدم وجود إحداثيات محفوظة، مع تقييد الإحداثيات (`clampCoord` بين `4%` و`96%`) لمنع خروج الآلات عن الخريطة.
  - وضع تحرير المواقع (`Déplacer`) بالسحب والإفلات المباشر عبر `Pointer Events` وحفظ الإحداثيات في `PLANT_LAYOUT_2D`.
  - النقر على أي آلة يفتح مباشرةً **جواز الآلة 360° (`MachinePassport360Modal`)** دون مغادرة المخطط.

### الركيزة 4: دفتر تسليم الورديات اليومي (`Cahier de Passation de Poste`)
- **المكون:** `src/presentation/components/views/ShiftHandoverSection.tsx` (مدمج في `ShiftWeeklyReportView.tsx`).
- **القدرات:**
  - دعم الورديات الثلاث القياسية (`MATIN` · `APRES_MIDI` · `NUIT`).
  - **التقاط آلي حي من SSOT:** يحسب تلقائياً الآلات المتوقفة حالياً (`arret_machine`) وعدد ملاحظات الورشة العاجلة (`URGENT`) عند إنشاء سجل التسليم.
  - حقل خاص لتنبيهات السلامة وعزل الطاقة (`Consignes Sécurité / LOTO`) وتأكيد استلام رسمي من مشرف الوردية التالية (`Accuser réception`) مع الطابع الزمني وتسجيل في `AUDIT_EVENTS`.

### الركيزة 5: خزنة الوثائق التقنية للآلة + تصنيف `Amélioratif EN 13306` + `Sparklines 6M`
1. **خزنة الوثائق التقنية (`MachineDocumentsVaultTab.tsx`):**
   - التبويب السادس (`DOCUMENTS`) في `MachinePassport360Modal.tsx`.
   - فاحص أمني صارم (`src/domain/documents/machineDocumentValidator.ts`): يسمح حصراً بالأنواع الآمنة (`application/pdf`, `image/png`, `image/jpeg`, `image/webp`) وبحد أقصى **`3 MB`** للملف، مع تطهير أسماء الملفات ومنع أنواع `SVG/HTML/JS` الخطرة وفتح المعاينة بأمان عبر نافذة مدمجة داخل التطبيق (بدون `window.open`).
   - تصنيف الوثائق: `MANUEL`, `SCHEMA_ELEC`, `SCHEMA_HYD`, `PROCEDURE_LOTO`, `FICHE_TECH`, `AUTRE`.
2. **تصنيف الصيانة التحسينية (`Amélioratif — Norme EN 13306`):**
   - مدمج في `DemandesInterventionModals.tsx` و`DemandesInterventionTab.tsx`: اختيار `Correctif` مقابل `Amélioratif` (الذي يعطّل تلقائياً افتراض التوقف `arret_machine: false`) مع شارة Indigo واضحة في جدول طلبات التدخل.
3. **خطوط الاتجاه المصغرة لـ 6 أشهر (`Dashboard 6M Micro-Sparklines`):**
   - نواة حسابية حتمية في `src/domain/dashboard/dashboardSparklineService.ts` (لا بيانات عشوائية) مدمجة في `GmaoKpiCard.tsx` و`DashboardKPIs.tsx` لعرض الاتجاه الفعلي خلال آخر 6 أشهر لأوامر العمل والإنفاق وتنفيذ الوقائي.

---

## 4. التحقق والاختبارات الآلية (`Verification Matrix`)

- **اختبارات الوحدة للنواة الجديدة:** `src/tests/unit/batch1OperationalExcellence.test.ts` (تغطي حسابات المخزون الذكي الـ 5 حالات والمخزون الراكد، خريطة المناطق، حالة وتقييد مخطط المصنع 2D، فاحص أمن الوثائق MIME/3MB، وحساب سلاسل Sparklines 6M).
- **اختبارات مزامنة الخادم والكيانات المسموحة:** `src/tests/unit/Round4ServerSyncAndConcurrency.test.ts`.
- **اختبارات الأمان والتصدير ومؤشرات مكافحة التحايل:** `PhaseASecurityAndExports.test.ts` و`antiGamingKpiEngine.test.ts`.
