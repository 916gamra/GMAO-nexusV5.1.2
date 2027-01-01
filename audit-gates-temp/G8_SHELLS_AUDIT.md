# G8 — التدقيق الأمني والهندسي للواجهات والأصداف (Desktop Shell vs MobileShell vs `/solo-mobile/`)

> **النطاق:**
> - **Desktop Shell:** `MainLayout.tsx`، `Header.tsx`، `Sidebar.tsx` / `FloatingSidebar.tsx` / `MobileSidebarDrawer.tsx`، `AppRouter.tsx`، `AuthorizationService.tsx`
> - **Mobile Shell & Supervisory Cockpit:** `MobileShell.tsx`، `SupervisoryMobileCockpit.tsx`، `TodayTab.tsx`، `PreventiveTab.tsx`، `CorrectiveTab.tsx`، `ShellModeSwitcher.tsx`
> - **Routing & Shell Policy:** `shellPolicy.ts` (`?shell=`, `#mobile`, `#desktop`, `useAppShell`)
> - **Solo Field Ledger (`/solo-mobile/`) Launch & Return Bridge:** `AuthenticatedApp.tsx`، `workspaceProfile.ts`، `soloFieldLedgerBridge.ts`، `fieldLedgerLanClient.ts`، `server.ts` (`/solo-mobile/`), `solo-field-ledger/src/App.tsx`

---

## 1) النتائج الحرجة والعالية المُصلحة (CRITICAL / HIGH — FIXED)

| المعرّف | الخطورة | الملفات المتأثرة | المشكلة المُكتشفة | الإصلاح المُنفّذ | اختبار الإثبات |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **G8-C1** | **CRITICAL** | `src/core/workspace/workspaceProfile.ts`, `src/AuthenticatedApp.tsx`, `src/presentation/components/layout/Header.tsx`, `src/presentation/components/shell/MobileShell.tsx`, `src/presentation/components/shell/mobile/SupervisoryMobileCockpit.tsx` | 1) أزرار إطلاق `/solo-mobile/` (Solo Field Ledger) في `Header` و`MobileShell` و`SupervisoryMobileCockpit` كانت تظهر لأي مستخدم مسجّل (بما في ذلك `VIEWER` و`OPERATEUR` و`TECHNICIEN` و`RESPONSABLE_MAGASIN`) عند تفعيل `SOLO_EXPERT`. 2) جسر العودة المحلي `applyFieldLedgerReturnLocally` في `AuthenticatedApp.tsx` كان يستثني `VIEWER` فقط، مما يسمح لأدوار الميدان (`TECHNICIEN`/`OPERATEUR`/`RESPONSABLE_MAGASIN`) بحقن حركات مخزون وBT مغلقة ومناطق مباشرة في `useGmaoStore` عند انقطاع LAN متجاوزاً Maker-Checker وحفظ المخزون. | إضافة 3 حراس Fail-Closed نقيّة في `workspaceProfile.ts`: `canLaunchSoloFieldLedger` (حصر الإطلاق على `ADMIN` داخل `SOLO_EXPERT`)، `canRoleSubmitFieldLedgerReturnViaLan` (حظر `VIEWER`/`OBSERVATEUR`/`null`)، و`canApplyLocalFieldLedgerDirectFallback` (حصر السقوط المحلي بدون LAN على أدوار التنفيذ المباشر فقط: `ADMIN` في `SOLO_DIRECT` أو `ADMIN`/`RESPONSABLE_MAINTENANCE` في `COORDINATOR_DIRECT`). تطبيقها في `AuthenticatedApp.tsx` و`Header` و`MobileShell` و`SupervisoryMobileCockpit`. | `G8ShellsHardening.test.tsx` (`G8-C1` + `G8-C1 (UI Surfaces)`) |
| **G8-C2** | **CRITICAL** | `src/core/security/AuthorizationService.tsx` | منح `ROLE_ALLOWED_TABS[ROLES.RESPONSABLE_MAINTENANCE]` القيمة `'*'` (وصول شامل لكل التبويبات)، مما يسرّب تبويب `'settings'` المخصّص لـ `ADMIN` فقط (وكل مسار إداري غير مُصرّح به) عبر `Header` و`Sidebar` و`MainLayout` و`AppRouter`. | استبدال `'*'` بقائمة بيضاء صريحة (`Set<string>`) تشمل جميع التبويبات التشغيلية والتقريرية و`utilisateurs` (Field Roster) و`appearance` مع استبعاد `'settings'` والمسارات غير المصرّح بها بوضوح (Fail-Closed). | `G8ShellsHardening.test.tsx` (`G8-C2`) |
| **G8-H1** | **HIGH** | `src/presentation/components/shell/MobileShell.tsx` | عند `currentUser === null`، كان شرط `!isTech` يمرّر التنفيذ مفتوحاً (Fail-Open) إلى `SupervisoryMobileCockpit` ويعرض مؤشرات الرادار والمخزون وزر `Forcer le mode Bureau`. | إضافة حاجز Fail-Closed صريح في `MobileShell.tsx` يعرض شاشة `mobile-shell-unauthenticated` مغلقة بدون أي بيانات مصنع أو رادار عند غياب الجلسة. | `G8ShellsHardening.test.tsx` (`G8-H1`) |
| **G8-H2** | **HIGH** | `src/presentation/components/shell/mobile/SupervisoryMobileCockpit.tsx` | 1) زر `Rapport Poste` (`shift_weekly_report`) كان يظهر لأدوار `OPERATEUR` و`VIEWER` رغم منعها في `AuthorizationService.canAccessTab`. 2) `handleConfirmDecision` كان يستدعي `reviewCorrective`/`reviewPreventive`/`reviewSortieDemand` دون تمرير `actorRole` و`validated_by_id`/`reviewer_id` ودون فحص القيمة المرجعة `null`، فيعرض Toast نجاح كاذباً ويغلق النافذة حتى عند رفض SoD أو عجز المخزون. 3) غياب حراسة `profile.canReportBreakdown` داخل `handleCreateOperatorDi`. | حراسة زر `Rapport Poste` بـ `AuthorizationService.canAccessTab(currentUser, 'shift_weekly_report')`؛ تمرير `actorRole` و`validated_by_id`/`reviewer_id` والتحقق الصارم من نتيجة المراجعة (إظهار خطأ وإبقاء النافذة مفتوحة عند `null`)؛ حراسة `handleCreateOperatorDi` بـ `profile.canReportBreakdown`. | `G8ShellsHardening.test.tsx` (`G8-H2`) |
| **G8-H3** | **HIGH** | `src/presentation/components/layout/Header.tsx` | `CommandPaletteCtrlK` كانت تعرض فهرس البحث `searchableCatalog` غير مفلتر حسب صلاحية التبويب وتستدعي `setCurrentTab(item.targetTab)` مباشرة دون تحقق `AuthorizationService.canAccessTab`. | فلترة `searchableCatalog` بـ `AuthorizationService.canAccessTab(currentUser, item.targetTab)` (وإرجاع `[]` عند `null`) مع حراسة `onSelectItem` وإظهار تنبيه عند رفض الصلاحية. | `G8ShellsHardening.test.tsx` + `Header.tsx` |
| **G8-H4** | **HIGH** | `src/core/shell/shellPolicy.ts` | `useAppShell` كان يحدّث حالة React عند التحميل و`hashchange`/`popstate`/`resize` دون مزامنة سمات DOM (`data-resolved-shell` و`data-device-mode`) على `document.documentElement`، كما كان يستخدم `window.localStorage` مباشرة بدل `getSafeLocalStorage()` داخل `handleAppearanceChanged`. | إضافة `useEffect([policy.mode, policy.resolved])` لمزامنة `data-device-mode` و`data-resolved-shell` على `document.documentElement`، واستخدام `getSafeLocalStorage()` الآمن. | `G8ShellsHardening.test.tsx` (`G8-H4`) |

---

## 2) الملاحظات المتوسطة والمنخفضة (MEDIUM / LOW — موثّقة فقط، لم تُعدّل في هذه الجولة)

| المعرّف | الخطورة | الملف / الموضع | الوصف |
| :--- | :---: | :--- | :--- |
| **G8-M1** | **MEDIUM** | `src/presentation/components/shell/MobileShell.tsx:444` vs `src/core/security/supervisoryMobileScope.ts:54` | عدم تطابق سياسة واجهة: `supervisoryMobileScope.ts` يضبط `canForceDesktop: false` لدور `TECHNICIEN` بينما `MobileShell.tsx` يعرض زر `tech-force-desktop-btn` كمخرج طوارئ للشاشات الكبيرة. |
| **G8-M2** | **MEDIUM** | `src/AuthenticatedApp.tsx:658-661` | داخل `MachineQrFieldModal` أثناء تشغيل `MobileShell`، استدعاء `onNavigateToPreventive` و`onNavigateToQuickSortie` يغيّر `currentTab` المكتبي دون تبديل الصدفة إلى Desktop أو التوجيه لتبويب MobileShell الداخلي. |
| **G8-M3** | **MEDIUM** | `src/presentation/components/layout/Header.tsx:868` | عند إطلاق Field Ledger محلياً دون LAN من `Header`، يُمرّر `st.rawStock` غير المحسوب بدل `stockItems` المزوّدة بـ `stockActuel` (بينما مسار LAN يحسب الرصيد الحي عبر `enrichRawStockWithLiveBalances`). |
| **G8-L1** | **LOW** | `src/presentation/components/shell/MobileShell.tsx:150` | مطابقة مسح رمز QR في `MobileShell` تبحث ضمن `machines` الكاملة (بما فيها المؤرشفة) بدل `activeMachines`. |
| **G8-L2** | **LOW** | `solo-field-ledger/src/App.tsx` | تطبيق `/solo-mobile/` المستقل يتيح أزرار Demo Seed / Factory Reset محلياً ضمن IndexedDB الخاص به فقط (معزول عن Nexus SSOT ولا يؤثر عليه إلا عبر جسر العودة المحروس بـ RBAC). |

---

## 3) المسارات التي تم التحقق من سلامتها (Verified Clean)
- **`AppRouter.tsx`:** حاجز Fail-Closed (`Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, currentTab)`) يمنع تصيير أي شاشة غير مصرح بها ويعيد المستخدم إلى `dashboard`.
- **`MainLayout.tsx`:** اختصارات لوحة المفاتيح (`navigateIfAllowed`) والسحب والإفلات (`canImportData`, `canDirectSave`) محروسة بـ `AuthorizationService` (Fail-Closed).
- **`server.ts` (`/solo-mobile/`):** إعادة التوجيه من `/solo-mobile` إلى `/solo-mobile/${query}` آمنة ضد Open Redirect لأنها مقيّدة بمسار ثابت محلي.
- **`TodayTab.tsx` / `PreventiveTab.tsx` / `CorrectiveTab.tsx`:** تلتزم بنطاق التقني الميداني وMaker-Checker (`PENDING_VALIDATION` دون خصم مخزون مباشر) ولا تسرّب أي إجراءات ADMIN.
