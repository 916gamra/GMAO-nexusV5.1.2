# 📡 اكتشاف الشبكة المحلية الاختياري (`mDNS`) والاستيراد المتدفق عبر `SQLite Staging`

> **الجمهور:** مهندسو النظم الخلفية، مديرو شبكات المصنع، ومطورو الواجهة الأمامية.  
> **الحالة:** مُنفَّذ ومُتحقَّق منه بالكامل (اختبارات وحدة وتكامل + `tsconfig.strict.json`).  
> **القاعدة المعمارية:** صفر تبعيات خارجية إضافية (`node:dgram`, `node:sqlite`, `ReadableStream` + `TextDecoder`).

---

## 1. الاكتشاف التلقائي الاختياري `mDNS` (`UDP 5353` — RFC 6762 / RFC 6763)

### لماذا هو اختياري (`Opt-in`) مع إبقاء `QR Code` والـ `IP` اليدوي كخطة بديلة مضمونة؟
- في كثير من شبكات المصانع المعزولة (`VLANs` / نقاط وصول Wi-Fi صناعية مع `Multicast Filtering` أو `Client Isolation`) تُحجب حزم `UDP 5353` (`224.0.0.251`) بالكامل.
- لذلك يبقى **رمز `QR Code` غير المتصل (`ISO/IEC 18004`) وإدخال الـ `IP` اليدوي** هما قناة الربط الأساسية المضمونة دائماً، بينما يعمل `mDNS` كتحسين اختياري لتجربة الفنيين على الشبكات المسطّحة (`Flat LAN`).

### الملفات الرئيسية
- **`src/server/network/mdnsAdvertiser.ts`**: مستجيب `RFC 6762 / RFC 6763` صفر تبعيات:
  - `sanitizeMdnsHostname(raw)` يطبّع الاسم وفق حدود `RFC 1035` (`<= 63` محرفاً، الافتراضي: `nexus-gmao` → `nexus-gmao.local`).
  - `buildMdnsResponsePacket(...)` يبني سجلات `PTR` (`_http._tcp.local` و`_services._dns-sd._udp.local`)، `SRV`، `TXT` (`app=nexus-gmao`, `path=/`, `port=<port>`, `proto=http`)، و`A`، ويرسل حزمة وداع (`TTL=0`) عند الإيقاف.
  - `parseDnsQueryQuestions(buf)` يفحص الحزم الواردة بحدود صارمة (`<= 4096` بايت، حد `32` سؤالاً، حماية ضد حلقات مؤشرات الضغط `DNS compression loops`).
  - **Fail-Soft بالكامل:** أي فشل في `bind(5353)` أو `addMembership('224.0.0.251')` يُسجَّل كتحذير ويعيد `active: false` مع سبب واضح دون إسقاط خادم HTTP أبداً.
- **`src/server/routes/systemRoutes.ts`**: يعيد كائن `mdns` الحي ضمن `GET /api/network/info` ويشارك نفس دالة اكتشاف واجهة الـ IPv4 (`listLanIpv4Interfaces` / `getPrimaryLanIpv4`).
- **`src/services/networkConfigService.ts` + `src/presentation/pages/settings/components/SettingsDirectoryTab.tsx`**: يعرض حالة `mDNS` الفعلية (نشط / غير متاح / معطل افتراضياً) مع تذكير صريح بقيود `UDP 5353` وبقاء `QR Code` والـ `IP` اليدوي مضمونَين.

### التفعيل والضبط (من الإعدادات أو عبر متغيرات البيئة)
- **من داخل التطبيق (موصى به لصلاحية `ADMIN` فقط):** `Settings ➔ Dossier Partagé & Sync` عبر المسار **`PUT /api/network/mdns`**، حيث تُحفظ الإعدادات داخل `gmao_meta` (`mdns_enabled`, `mdns_hostname`) في `SQLite` ويُعاد ضبط المستجيب لحظياً دون إعادة تشغيل الخادم مع تسجيل `MDNS_CONFIG_UPDATED` في سجل التدقيق المتسلسل بالتجزئة.
- **عبر متغيرات البيئة (قيم افتراضية عند أول تشغيل):**
```env
GMAO_ENABLE_MDNS=true
GMAO_MDNS_HOSTNAME=nexus-gmao
```
*(معطل افتراضياً حتى لا يُصدر الخادم حركة Multicast في بيئات التطوير والحاويات والاختبارات الآلية).*

- **ضبط حوكمة المضيف الحي (`PUT /api/network/host-config` — `ADMIN` فقط):** من نفس لوحة `LAN Host` (`Settings ➔ Dossier Partagé & Sync`) يمكن ضبط:
  - **`backupRetention`** (`1..100`، الافتراضي `10`): عدد النسخ الاحتياطية الساخنة (`SQLite VACUUM INTO`) المحتفظ بها تلقائياً.
  - **`requireSyncPin`** (`true / false`): فرض رمز `PIN` (`>= 4` أحرف) لحظياً على قنوات المزامنة الميدانية للهواتف (`/api/sync/room/*` و`/ws/peer-sync`).
  - تُحفظ الإعدادات في `gmao_meta` (`backup_retention`, `sync_require_pin`) وتُسجَّل عبر حدث التدقيق المتسلسل `HOST_CONFIG_UPDATED`، وتُعرض قراءتها ضمن `GET /api/network/info` و`GET /api/security/env-status`.
- **مراقبة حالة الأسرار للقراءة فقط (`GET /api/security/env-status` — `ADMIN` فقط):** يعرض فقط حالة القوة (`CONFIGURED | WEAK | MISSING`) لمتغيرات `GMAO_API_TOKEN` و`GMAO_SESSION_SECRET` ولا يكشف أو يعدّل أي قيمة سرية مطلقاً.

---

## 2. الاستيراد الضخم المتدفق عبر جداول تجهيز `SQLite` (`Batch Staging`)

### السبب الجذري الذي عالجه التصميم
في `gmao_entities` يُخزَّن كل كيان كوثيقة `payload_json TEXT` واحدة؛ لو كنا نعيد تسلسل ودمج الكيان الكامل مع كل دفعة (`Chunk`) لكانت التعقيدية **`O(N²)`**.  
الحل الجذري هو **جداول تجهيز مرحلية معيارية (`SQLite Staging Tables`)** داخل `src/server/persistence/sqliteStateStore.ts` (`SQLITE_SCHEMA_VERSION = 2`):

| الجدول | الغرض |
| :--- | :--- |
| `gmao_import_batches` | دورة حياة الدفعة (`OPEN` / `COMMITTED` / `ABORTED`)، الكيان، الوضع (`MERGE` / `REPLACE`)، المالك (`actor_id`)، وتاريخ الانتهاء (`TTL = 30 min`). |
| `gmao_import_chunks` | مفتاح أساسي `(batch_id, chunk_index)` لتحقيق **إديمبوتنس تام** عند إعادة إرسال نفس الدفعة. |
| `gmao_import_staging_rows` | الصفوف المجهزة معقَّمةً ومفهرسةً بـ `(batch_id, chunk_index, row_ordinal)` مع حذف تتابعي `ON DELETE CASCADE`. |

### مسارات API (مركَّبة قبل `/api/gmao/:entity`)
| المسار | الصلاحية | الوظيفة |
| :--- | :--- | :--- |
| `POST /api/gmao/import/stream/start` | `ADMIN` / `RESPONSABLE_MAINTENANCE` (`REPLACE` لـ `ADMIN` فقط) | فتح دفعة جديدة (سقف `8` دفعات مفتوحة متزامنة، تنظيف تلقائي للمنتهية). |
| `POST /api/gmao/import/stream/:batchId/chunk` | المالك أو `ADMIN` | استقبال دفعة **JSON** (`{ chunkIndex, rows }`) أو **تدفق `application/x-ndjson`** مباشر عبر `req` (`x-chunk-index`، سقف `2 MiB` و`1,000` صف/دفعة). |
| `POST /api/gmao/import/stream/:batchId/commit` | المالك أو `ADMIN` (`REPLACE` لـ `ADMIN` فقط) | تحت `withStateMutationLock` و`writeQueue`: قراءة الصفوف بصفحات محدودة (`500` صف)، دمج/استبدال، فحص `validateProjectedStockInvariant` للمخزون، تحديث `gmao_entities` **مرة واحدة**، كتابة سجل تدقيق `STREAM_IMPORT_COMMITTED` متسلسل بالتجزئة، حذف صفوف التجهيز، وبث `STATE_UPDATED` عبر `SSE`. |
| `GET /api/gmao/import/stream/:batchId` | المالك أو `ADMIN` | استعلام حالة الدفعة. |
| `DELETE /api/gmao/import/stream/:batchId` | المالك أو `ADMIN` | إلغاء الدفعة وحذف جميع صفوف التجهيز فوراً. |

### حدود الأمان والحماية
- حظر مطلق للاستيراد المتدفق على الكيانات الحساسة (`authAccounts`, `users`, `auditEvents`) وكائنات القاموس (`OBJECT_ENTITY_SET`).
- استعلامات SQLite معلمة بالكامل (`Parameterized Prepared Statements`).
- تعقيم تكراري لإزالة مفاتيح تلوث النماذج الأولية (`__proto__`, `constructor`, `prototype`) بحد عمق `12`.
- سقف `250,000` صف للدفعة، `1,000` صف / `2 MiB` للقطعة، و`30` دقيقة `TTL`.
- فحص حفظ رصيد المخزون (`stockInitial + entrees - sorties >= 0`) قبل تثبيت أي دفعة `rawStock` / `stock` / `mouvements` (`409 STOCK_NEGATIVE_PREVENTED`).

### عميل التدفق (`src/services/import/chunkedImportClient.ts`)
- **`streamNdjsonImport(source, options)`**: يقرأ `Blob` / `File` / `ReadableStream<Uint8Array>` سطراً بسطر باستخدام `TextDecoder` بذاكرة **`O(chunk)`** (لا يستدعي `file.text()` إطلاقاً) مع إعادة محاولة إديمبوتنس للدفعات، تتبع التقدم، ودعم `AbortSignal` مع تنظيف تلقائي (`DELETE`).
- **`uploadChunkedRows(rows, options)`**: يبث أي `Iterable` أو `AsyncIterable` في دفعات JSON محدودة.

### الاختبارات المُثبتة
- `src/tests/unit/MdnsAndStreamingImport.test.ts`
