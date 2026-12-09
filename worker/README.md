# خادم بث الدروس (Cloudflare Worker)

هذا المجلد هو الجزء الذي يحمي الفيديو: هو الوحيد الذي يعرف مكان الملفات، ويعطي كل طالب رابطاً موقّعاً قصير العمر بعد التحقق من استحقاقه.

## ما يفعله

| المسار | الوظيفة |
|---|---|
| `POST /api/playback` | يتحقق من توكن الطالب (Supabase)، ومن استحقاقه للبرنامج، ومن سقف المشاهدات الأسبوعي، ثم يعيد رابطاً موقّعاً صالحاً لخمس دقائق |
| `POST /api/heartbeat` | نبضة كل 45 ثانية أثناء المشاهدة: تُبقي الجلسة حيّة وتُسجّل موضع التوقف |
| `GET /media/play?k=…&exp=…&sid=…&sig=…` | يبثّ ملف الفيديو من R2 بعد التحقق من التوقيع والجلسة، ويدعم التقديم والتأخير (Range) |
| `GET /api/admin/views` | آخر المشاهدات (لبريد الإدارة فقط) |
| `GET /api/health` | فحص سريع أن الخادم يعمل |

الحماية المطبّقة:

- **لا رابط دائم للفيديو**: الملف داخل R2، ولا يُذكر اسمه في الصفحة، والرابط الموقّع ينتهي بعد `URL_TTL_SECONDS`، ويرتبط بجلسة الطالب.
- **استحقاق لكل برنامج**: لا يُصدر الرابط إلا لمن له سطر في جدول `entitlements`.
- **جلسة واحدة لكل حساب**: فتح الدرس على جهاز جديد يُلغي جلسة الجهاز السابق (روابطه ونبضاته ترفض فوراً).
- **سقف أسبوعي**: `WEEKLY_VIEW_CAP` تشغيلات لكل درس في 7 أيام. إعادة فتح الدرس في نفس الجلسة خلال 30 دقيقة تُحسب استكمالاً لا مشاهدة جديدة.
- **سجل كامل**: كل تشغيل يُسجَّل في `view_log` (الحساب، الدرس، وقت البداية، ثواني المشاهدة).
- **ربط بالشبكة (اختياري)**: `ENFORCE_IP_BINDING = "true"` يجعل الجلسة تنتهي إذا تغيّر عنوان الشبكة.

## النشر

```bash
cd worker
npm install

# 1) قاعدة البيانات
npx wrangler d1 create safeer-playback        # انسخ database_id إلى wrangler.toml
npx wrangler d1 execute safeer-playback --remote --file=schema.sql

# 2) مخزن الفيديو
npx wrangler r2 bucket create safeer-media

# 3) الأسرار
npx wrangler secret put PLAYBACK_SIGNING_KEY  # نص عشوائي طويل (32 حرفاً أو أكثر)
npx wrangler secret put SUPABASE_URL          # https://xxxx.supabase.co
npx wrangler secret put SUPABASE_JWT_SECRET   # Supabase → Settings → API → JWT Secret

# 4) النشر
npx wrangler deploy
```

بعد النشر ضع عنوان الخادم في متغيّر `VITE_PLAYBACK_API` عند بناء الموقع.

## منح وصول طالب

الطالب يسجّل حساباً على المنصة (Supabase Auth)، ثم تُضاف له سطر واحد:

```sql
insert into entitlements (user_id, course_id, student_email)
values ('<uuid-الحساب>', 'ai-business-management', 'student@example.com');
```

`course_id` هو الجزء الأول من معرّف الدرس (نفس `slug` البرنامج في `src/data/courses.ts`).

## رفع فيديو درس

مسار الملف هو `<slug-البرنامج>/<معرّف-الدرس>.mp4`:

```bash
npx wrangler r2 object put safeer-media/ai-business-management/lec-01.mp4 --file=lec-01.mp4
```

إذا كان الملف بصيغة أخرى أو باسم مختلف، ضع مساره في خانة «ملف الفيديو» للدرس في لوحة التحكم (يجب أن يبدأ بمجلد البرنامج نفسه).

## التشغيل المحلي

```bash
cp .dev.vars.example .dev.vars   # واملأ القيم
npx wrangler d1 execute safeer-playback --local --file=schema.sql
npx wrangler dev
```

## ملاحظات

- التوقيع بـ HMAC-SHA256 على `المسار|الجلسة|وقت الانتهاء`، ولا يُخزَّن أي رابط.
- التحقق من توكن Supabase يدعم ES256/RS256 عبر مفاتيح JWKS، وHS256 عبر `SUPABASE_JWT_SECRET`.
- لا يُبثّ الفيديو عبر نطاق عام؛ نفس العامل (Worker) هو الذي يقدّم البايتات.
