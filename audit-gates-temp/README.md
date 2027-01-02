# سجل تتبع مراحل التدقيق الأمني والهندسي (مؤقت)

> **تنبيه مهم:** هذا المجلد (`audit-gates-temp/`) مؤقت ومخصّص لتوثيق نتائج التدقيق والإصلاحات مرحلةً بمرحلة (`G1`, `G2`, `G3`, ...) حتى لا تتشتّت الملاحظات أثناء التدقيق، وسيُحذف بالكامل بعد إنهاء جميع المراحل والتحقق النهائي.

---

## لوحة حالة المراحل (Audit Gates Dashboard)

| المرحلة | النطاق | CRITICAL | HIGH | MEDIUM | LOW | الحالة | ملف التوثيق |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- | :--- |
| **G0** | الأساسيات، عقد التخزين، التصفير (`clearAllForRealFactory`) | 0 مفتوح | 0 مفتوح | 0 مفتوح | 0 مفتوح | **مغلقة وموثّقة مسبقاً** | — (أُغلقت قبل إنشاء هذا السجل) |
| **G1** | الطبقة المرجعية: Zones، Personnel Roster، Auth Accounts، RBAC Parity، قوائم الحركات | 2/2 مُصلح | 3/3 مُصلح | 1/1 مُصلح | 1/1 مُصلح | **مغلقة 100% (0 متبقّي)** | [`G1_REFERENTIAL_AUTH_AUDIT.md`](./G1_REFERENTIAL_AUTH_AUDIT.md) |
| **G2** | الأصول، الهيكلية (Line/Machine)، Families، Templates، Blueprints، Documents، BOM، General Systems | 1/1 مُصلح | 4/4 مُصلح | 3/3 مُصلح | 2/2 مُصلح | **مغلقة 100% (0 متبقّي)** | [`G2_ASSET_BLUEPRINT_AUDIT.md`](./G2_ASSET_BLUEPRINT_AUDIT.md) |
| **G3** | المخزون (PDR)، الحركات، Maker-Checker، التموين (PO)، الخروج الخارجي، والمستودع (Entrepôt) | 3/3 مُصلح | 4/4 مُصلح | 2/2 مُصلح | 1/1 مُصلح | **مغلقة 100% (0 متبقّي)** | [`G3_STOCK_ENTREPOT_AUDIT.md`](./G3_STOCK_ENTREPOT_AUDIT.md) |
| **G4** | الصيانة الوقائية والعلاجية: LOTO، FSM، Maker-Checker، العدادات، الورشة، طلبات الحاجة، Field-Ledger | 3/3 مُصلح | 5/5 مُصلح | 2/2 مُصلح | 1/1 مُصلح | **مغلقة 100% (0 متبقّي)** | [`G4_PREVENTIVE_CORRECTIVE_AUDIT.md`](./G4_PREVENTIVE_CORRECTIVE_AUDIT.md) |
| **G5** | المالية، التقارير التنفيذية، الأعمدة الصناعية (TPM/OEE/ILUO/المترولوجيا/الحوكمة)، وبوابات الاستيراد/التصدير والتدفق | 4/4 مُصلح | 5/5 مُصلح | 2/2 مُصلح | 1/1 مُصلح | **مغلقة 100% (0 متبقّي)** | [`G5_FINANCE_PILLARS_INGESTION_AUDIT.md`](./G5_FINANCE_PILLARS_INGESTION_AUDIT.md) |
| **G6** | محطة الاعتماد (`Validation Center` / Maker-Checker) ومسار العودة الميدانية (`Field Ledger LAN Return`) | 2/2 مُصلح | 5/5 مُصلح | 3/3 مُصلح | 2/2 مُصلح | **مغلقة 100% (0 متبقّي)** | [`G6_VALIDATION_FIELD_LEDGER_AUDIT.md`](./G6_VALIDATION_FIELD_LEDGER_AUDIT.md) |
| **G7** | وحدة الإعدادات ولوحة التحكم (`Settings`: Overview, Injection/Demo, LAN Directory, Admin, Backup/Audit/TimeTravel, JSON, Coordinator, Fail-Closed) | 4/4 مُصلح | 4/4 مُصلح | 4/4 مغلق (3 مُصلح + 1 مُعتمد) | 2/2 مُصلح | **مغلقة 100% (0 متبقّي)** | [`G7_SETTINGS_AUDIT.md`](./G7_SETTINGS_AUDIT.md) |
| **G8** | الأصداف والتوجيه (`Desktop Shell` vs `MobileShell` / `SupervisoryMobileCockpit` vs `/solo-mobile/` + `shellPolicy` + Return Bridge) | 2/2 مُصلح | 4/4 مُصلح | 3/3 مُصلح | 2/2 مُصلح | **مغلقة 100% (0 متبقّي)** | [`G8_SHELLS_AUDIT.md`](./G8_SHELLS_AUDIT.md) |
| **G9** | جاهزية التشغيل والتكامل العابر للوحدات (`End-to-End Integration`, `LAN Return`, `Sonar S2871`, `Plant LAN Smoke`) | 0 مفتوح | 3/3 مُصلح | 1/1 مُصلح | 1/1 مُصلح | **مغلقة 100% (0 متبقّي)** | [`G9_PRODUCTION_READINESS.md`](./G9_PRODUCTION_READINESS.md) |
| **G10** | بوابة الإصدار النهائي وتشغيل المصنع (`Final Release Integrity`, `Empty->Real`, `Maker-Checker`, `KPIs/Reports`, `Backup Restore`, `Commissioning`) | 0 مفتوح | 1/1 مُصلح | 0 مفتوح | 1/1 مُصلح | **مغلقة 100% — `READY FOR PLANT SMOKE` (نهاية السلسلة، لا توجد G11)** | [`G10_FINAL_RELEASE.md`](./G10_FINAL_RELEASE.md) |

---

## قواعد الحوكمة أثناء التدقيق
1. لا يُعاد فتح مرحلة مغلقة (`G0`..`G10`) إلا عند ظهور انحدار فعلي مثبت باختبار فاشل.
2. لا تُعدّل معادلات المخزون (`IncrementalStockIndex` / `StockCalculationService`) إلا ببرهان اختبار فاشل على خطأ عددي.
3. كل إصلاح يُوثّق بالمعرّف، درجة الخطورة، الملفات المتأثرة، التغيير الفعلي، واختبار الانحدار الذي يثبته.
4. اكتملت سلسلة التدقيق البرمجي (`G0–G10`) بالكامل ولا توجد بوابة `G11`؛ يُحذف المجلد `audit-gates-temp/` بعد إتمام الدخان البشري الميداني في المصنع.
