# Runbook: putting the first real lecture live

Everything here is ready except the upload. Work top to bottom; it takes about twenty minutes
once the Cloudflare account exists. Nothing in this file needs a code change.

Target lesson: **`ai-business-management` / `lec-02`** — the second lecture of the AI in business
programme, already wired in `src/data/courses.ts` with
`videoKey: "ai-business-management/lec-02.mp4"`.

---

## 0. The one thing only he can do in the dashboard

1. Create the Cloudflare account and verify the email.
2. **Enable R2** (Storage → R2 → Enable). Cloudflare asks for a payment method on file even though
   the free allowance is generous. Without this, `wrangler r2 bucket create` fails and there is no
   place to put the video.

Nothing else needs a click in the dashboard; the rest is `wrangler` commands.

## 1. Prerequisites

```bash
cd worker
npm install
npx wrangler login          # opens the browser, he approves once
```

## 2. Database (D1)

```bash
npx wrangler d1 create safeer-playback
# copy the printed database_id into worker/wrangler.toml → database_id
npx wrangler d1 execute safeer-playback --remote --file=schema.sql
```

Creates `entitlements`, `sessions`, `view_log`.

## 3. Media bucket (R2)

```bash
npx wrangler r2 bucket create safeer-media
```

## 4. Upload the lecture (the only missing piece)

Use the 167 MB 1080p master, one object per lesson. The three 720p WhatsApp parts are not used here.

```bash
npx wrangler r2 object put safeer-media/ai-business-management/lec-02.mp4 \
  --file="/path/to/master-1080p.mp4" --content-type video/mp4
```

- The key must be exactly `ai-business-management/lec-02.mp4`; it matches `videoKey` and the Worker
  only serves keys inside the course folder.
- 167 MB sits inside the R2 free allowance (10 GB-month, egress free). Ten lectures of this size is
  about 1.7 GB, still free.
- If he later wants a lighter file for mobile data, upload a 720p version under the same key and
  nothing else changes.

## 5. Worker secrets and settings

```bash
npx wrangler secret put PLAYBACK_SIGNING_KEY   # 32+ random characters, keep it somewhere safe
npx wrangler secret put SUPABASE_URL           # https://xxxx.supabase.co
npx wrangler secret put SUPABASE_JWT_SECRET    # Supabase → Settings → API → JWT Secret
```

In `worker/wrangler.toml` check the `[vars]` block:

| var | value for production |
|---|---|
| `ALLOWED_ORIGINS` | `https://safeerteam-sit.github.io` (add `http://localhost:5173` only while testing) |
| `WEEKLY_VIEW_CAP` | `5` (plays per lesson per 7 days) |
| `URL_TTL_SECONDS` | `300` |
| `SESSION_TTL_MINUTES` | `45` |
| `ENFORCE_IP_BINDING` | `true` if he wants the session to die when the network changes |
| `ADMIN_EMAILS` | his admin email, so the view log is readable from the dashboard |

## 6. Deploy the Worker

```bash
npx wrangler deploy
# prints the URL, e.g. https://safeer-playback.<subdomain>.workers.dev
```

## 7. Point the site at it

Set `VITE_PLAYBACK_API` to that URL in the build environment, then rebuild and publish the site.
Without this variable the site stays in demo mode and plays the bundled sample lesson.

## 8. Grant access to a student

Students need an account first, so **Supabase Auth has to be connected** for this step; the Worker
identifies a viewer by their Supabase user id.

```sql
insert into entitlements (user_id, course_id, student_email)
values ('<supabase-user-uuid>', 'ai-business-management', 'student@example.com');
```

## 9. Check it worked

```bash
curl -s https://safeer-playback.<subdomain>.workers.dev/api/health
```

Then, signed in as an entitled student, open the lesson: the player asks the Worker for a link, gets
one for five minutes, and plays. What to expect when it is wrong:

| symptom | cause |
|---|---|
| «لم يُرفع فيديو هذا الدرس بعد» | the object key in R2 does not match `videoKey` |
| 403 from `/api/playback` | no `entitlements` row for that user and course |
| 429 | weekly cap reached (`WEEKLY_VIEW_CAP`) |
| link works once, then 403 | the account was opened somewhere else; one active session by design |
| player falls back to the sample video | `VITE_PLAYBACK_API` missing from the build |

## 10. What this does not stop

- Screen recording on the viewer's machine. No browser can prevent it.
- A determined viewer re-encoding a stream they can already see.
- What it does stop: downloading the file, sharing a permanent link, watching without entitlement,
  sharing one account across several devices at once, and unlimited viewing.

## 11. Free tier, and where it stops

Free: Workers 100k requests/day, R2 10 GB storage with free egress, D1 5M rows read and 100k written
per day. One lecture streamed to a few dozen students a day stays well inside that. It stops being
free at roughly 100k Worker requests a day (about 3,000 lessons started), or when storage passes
10 GB (about 60 lectures of this size); the paid Worker plan is $5/month.
