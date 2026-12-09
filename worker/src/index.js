// ═══════════════════════════════════════════════════════════════
//  خادم بث الدروس — Cloudflare Worker
//  - يمنح رابطاً موقّعاً قصير العمر لكل درس، بعد التحقق من استحقاق الطالب
//  - جلسة مشاهدة واحدة لكل حساب، وحد أسبوعي لعدد مرات التشغيل
//  - يبثّ ملف الفيديو من مخزن R2 دون كشف أي رابط دائم
//  - يسجّل كل تشغيل في قاعدة D1
// ═══════════════════════════════════════════════════════════════

import { verifySupabaseJwt } from "./auth.js";
import { randomId, sha256Hex, signPlayback, verifyPlayback } from "./signing.js";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** إعادة الفتح خلال هذه المدة تُعد استكمالاً لا مشاهدة جديدة */
const RESUME_WINDOW_MS = 30 * 60 * 1000;

function json(body, status, extraHeaders) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { "content-type": "application/json; charset=utf-8", ...(extraHeaders || {}) },
  });
}

function corsHeaders(env, request) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const headers = {
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "authorization,content-type",
    vary: "Origin",
  };
  if (origin && allowed.includes(origin)) headers["access-control-allow-origin"] = origin;
  return headers;
}

function clientIp(request) {
  return request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "0.0.0.0";
}

async function requireUser(request, env) {
  const header = request.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  try {
    return await verifySupabaseJwt(token, env);
  } catch {
    return null;
  }
}

/** معرّف الدرس بصيغة <slug-البرنامج>/<معرّف-الدرس> */
function parseLessonId(value) {
  const lessonId = String(value || "").trim();
  const match = /^([a-z0-9-]+)\/([a-z0-9-]+)$/i.exec(lessonId);
  if (!match) return null;
  return { lessonId, courseId: match[1] };
}

/* ───────────── طلب رابط التشغيل ───────────── */

async function handlePlayback(request, env, cors) {
  const user = await requireUser(request, env);
  if (!user) return json({ error: { code: "unauthorized", message: "سجّل الدخول أولاً" } }, 401, cors);

  const body = await request.json().catch(() => ({}));
  const parsed = parseLessonId(body.lessonId);
  if (!parsed) return json({ error: { code: "bad_request", message: "معرّف درس غير صالح" } }, 400, cors);
  const { lessonId, courseId } = parsed;

  // ملف الفيديو: مسار افتراضي، أو مسار مخصّص داخل مجلد البرنامج نفسه فقط
  const override = String(body.videoKey || "").trim();
  const objectKey = override.startsWith(`${courseId}/`) ? override : `${lessonId}.mp4`;

  const entitlement = await env.DB.prepare(
    "select 1 as ok from entitlements where user_id = ? and course_id = ?",
  )
    .bind(user.sub, courseId)
    .first();
  if (!entitlement) {
    return json({ error: { code: "not_entitled", message: "لا يوجد وصول لهذا البرنامج" } }, 403, cors);
  }

  const head = await env.MEDIA.head(objectKey);
  if (!head) return json({ error: { code: "not_ready", message: "لم يُرفع فيديو هذا الدرس بعد" } }, 503, cors);

  /* ── جلسة واحدة لكل حساب ── */
  const now = Date.now();
  const sessionTtlMs = Number(env.SESSION_TTL_MINUTES || 45) * 60000;
  const bindIp = String(env.ENFORCE_IP_BINDING || "false") === "true";
  const ipHash = bindIp ? await sha256Hex(`${clientIp(request)}|${env.PLAYBACK_SIGNING_KEY || ""}`) : null;

  const existing = await env.DB.prepare(
    "select session_id, last_seen_at, ip_hash from sessions where user_id = ?",
  )
    .bind(user.sub)
    .first();

  const stale = !existing || now - Date.parse(existing.last_seen_at) > sessionTtlMs;
  const ipChanged = Boolean(bindIp && existing && existing.ip_hash && existing.ip_hash !== ipHash);
  let sessionId;

  if (stale || ipChanged) {
    sessionId = randomId();
    await env.DB.prepare(
      `insert into sessions (user_id, session_id, created_at, last_seen_at, user_agent, ip_hash)
       values (?, ?, ?, ?, ?, ?)
       on conflict(user_id) do update set
         session_id = excluded.session_id,
         created_at = excluded.created_at,
         last_seen_at = excluded.last_seen_at,
         user_agent = excluded.user_agent,
         ip_hash = excluded.ip_hash`,
    )
      .bind(user.sub, sessionId, new Date(now).toISOString(), new Date(now).toISOString(), request.headers.get("User-Agent") || "", ipHash)
      .run();
  } else {
    sessionId = existing.session_id;
    await env.DB.prepare("update sessions set last_seen_at = ? where user_id = ?")
      .bind(new Date(now).toISOString(), user.sub)
      .run();
  }

  /* ── الحد الأسبوعي ── */
  const cap = Math.max(1, Number(env.WEEKLY_VIEW_CAP || 5));
  const since = new Date(now - WEEK_MS).toISOString();

  const counted = await env.DB.prepare(
    "select count(*) as n from view_log where user_id = ? and lesson_id = ? and started_at >= ?",
  )
    .bind(user.sub, lessonId, since)
    .first();
  let used = Number(counted?.n || 0);

  const lastView = await env.DB.prepare(
    "select started_at from view_log where user_id = ? and lesson_id = ? and session_id = ? order by started_at desc limit 1",
  )
    .bind(user.sub, lessonId, sessionId)
    .first();
  const isResume = Boolean(lastView && now - Date.parse(lastView.started_at) < RESUME_WINDOW_MS);

  if (!isResume) {
    if (used >= cap) {
      const oldest = await env.DB.prepare(
        "select started_at from view_log where user_id = ? and lesson_id = ? and started_at >= ? order by started_at asc limit 1",
      )
        .bind(user.sub, lessonId, since)
        .first();
      const resetsAt = oldest ? new Date(Date.parse(oldest.started_at) + WEEK_MS).toISOString() : null;
      return json(
        { error: { code: "weekly_cap", message: "وصلت للحد الأسبوعي لهذا الدرس" }, viewsThisWeek: used, weeklyCap: cap, resetsAt },
        429,
        cors,
      );
    }

    await env.DB.prepare(
      `insert into view_log (user_id, lesson_id, course_id, session_id, student_email, started_at)
       values (?, ?, ?, ?, ?, ?)`,
    )
      .bind(user.sub, lessonId, courseId, sessionId, user.email, new Date(now).toISOString())
      .run();
    used += 1;
  }

  /* ── الرابط الموقّع ── */
  const ttlSeconds = Math.max(30, Number(env.URL_TTL_SECONDS || 300));
  const expiresAt = now + ttlSeconds * 1000;
  const signature = await signPlayback(env.PLAYBACK_SIGNING_KEY, objectKey, sessionId, expiresAt);
  const origin = new URL(request.url).origin;
  const signedUrl = `${origin}/media/play?k=${encodeURIComponent(objectKey)}&exp=${expiresAt}&sid=${encodeURIComponent(sessionId)}&sig=${signature}`;

  return json(
    {
      lessonId,
      courseId,
      videoKey: objectKey,
      url: signedUrl,
      expiresAt: new Date(expiresAt).toISOString(),
      sessionId,
      viewsThisWeek: used,
      weeklyCap: cap,
    },
    200,
    cors,
  );
}

/* ───────────── نبضة المشاهدة ───────────── */

async function handleHeartbeat(request, env, cors) {
  const user = await requireUser(request, env);
  if (!user) return json({ error: { code: "unauthorized" } }, 401, cors);

  const body = await request.json().catch(() => ({}));
  const parsed = parseLessonId(body.lessonId);
  if (!parsed) return json({ error: { code: "bad_request" } }, 400, cors);

  const session = await env.DB.prepare("select session_id from sessions where user_id = ?")
    .bind(user.sub)
    .first();
  if (!session || session.session_id !== String(body.sessionId || "")) {
    return json({ error: { code: "session_conflict", message: "الجلسة انتقلت إلى جهاز آخر" } }, 409, cors);
  }

  const now = new Date();
  await env.DB.prepare("update sessions set last_seen_at = ? where user_id = ?")
    .bind(now.toISOString(), user.sub)
    .run();

  const position = Math.max(0, Math.round(Number(body.position) || 0));
  await env.DB.prepare(
    `update view_log set seconds_watched = max(seconds_watched, ?), ended_at = ?
     where id = (
       select id from view_log
       where user_id = ? and lesson_id = ? and session_id = ?
       order by started_at desc limit 1
     )`,
  )
    .bind(position, now.toISOString(), user.sub, parsed.lessonId, session.session_id)
    .run();

  const since = new Date(Date.now() - WEEK_MS).toISOString();
  const counted = await env.DB.prepare(
    "select count(*) as n from view_log where user_id = ? and lesson_id = ? and started_at >= ?",
  )
    .bind(user.sub, parsed.lessonId, since)
    .first();

  return json({ viewsThisWeek: Number(counted?.n || 0), weeklyCap: Math.max(1, Number(env.WEEKLY_VIEW_CAP || 5)) }, 200, cors);
}

/* ───────────── بث الفيديو من R2 ───────────── */

async function handleMedia(request, env, url) {
  const objectKey = url.searchParams.get("k") || "";
  const exp = Number(url.searchParams.get("exp") || 0);
  const sid = url.searchParams.get("sid") || "";
  const sig = url.searchParams.get("sig") || "";

  if (!objectKey || !exp || !sid || !sig) return new Response("Forbidden", { status: 403 });
  if (Date.now() > exp) return new Response("انتهت صلاحية الرابط", { status: 403 });

  const valid = await verifyPlayback(env.PLAYBACK_SIGNING_KEY, objectKey, sid, exp, sig);
  if (!valid) return new Response("Forbidden", { status: 403 });

  const session = await env.DB.prepare(
    "select user_id, session_id, last_seen_at from sessions where session_id = ? limit 1",
  )
    .bind(sid)
    .first();
  if (!session || session.session_id !== sid) return new Response("Forbidden", { status: 403 });

  const ttlMs = Number(env.SESSION_TTL_MINUTES || 45) * 60000;
  if (Date.now() - Date.parse(session.last_seen_at) > ttlMs) {
    return new Response("انتهت الجلسة", { status: 403 });
  }

  const headers = new Headers({
    "content-type": "video/mp4",
    "accept-ranges": "bytes",
    "cache-control": "private, no-store, max-age=0",
    "content-disposition": "inline",
    "x-robots-tag": "noindex",
  });

  const rangeHeader = request.headers.get("Range");
  let object = null;
  let status = 200;

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match && match[1]) {
      const offset = Number(match[1]);
      const end = match[2] ? Number(match[2]) : null;
      const length = end !== null ? Math.max(0, end - offset + 1) : undefined;
      object = await env.MEDIA.get(objectKey, { range: length ? { offset, length } : { offset } });
      if (object) {
        const total = object.size;
        const sent = object.range && object.range.length ? object.range.length : total - offset;
        headers.set("content-range", `bytes ${offset}-${offset + sent - 1}/${total}`);
        headers.set("content-length", String(sent));
        status = 206;
      }
    }
  }

  if (!object) object = await env.MEDIA.get(objectKey);
  if (!object) return new Response("Not found", { status: 404 });

  if (status === 200) {
    headers.set("content-length", String(object.size));
    if (object.httpMetadata && object.httpMetadata.contentType) {
      headers.set("content-type", object.httpMetadata.contentType);
    }
  }

  return new Response(object.body, { status, headers });
}

/* ───────────── سجل المشاهدات للأدمن ───────────── */

async function handleAdminViews(request, env, url, cors) {
  const user = await requireUser(request, env);
  if (!user) return json({ error: { code: "unauthorized" } }, 401, cors);

  const admins = String(env.ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (!user.email || !admins.includes(user.email.toLowerCase())) {
    return json({ error: { code: "not_entitled", message: "سجل المشاهدات لحساب الإدارة فقط" } }, 403, cors);
  }

  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 50)));
  const rows = await env.DB.prepare(
    `select lesson_id, student_email, started_at, ended_at, seconds_watched
     from view_log order by started_at desc limit ?`,
  )
    .bind(limit)
    .all();

  const views = (rows.results || []).map((row) => ({
    lessonId: row.lesson_id,
    userEmail: row.student_email,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    secondsWatched: Number(row.seconds_watched || 0),
  }));

  return json({ views }, 200, cors);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(env, request);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    try {
      if (url.pathname === "/api/health") {
        return json({ ok: true, service: "safeer-playback", time: new Date().toISOString() }, 200, cors);
      }
      if (url.pathname === "/api/playback" && request.method === "POST") {
        return await handlePlayback(request, env, cors);
      }
      if (url.pathname === "/api/heartbeat" && request.method === "POST") {
        return await handleHeartbeat(request, env, cors);
      }
      if (url.pathname === "/api/admin/views" && request.method === "GET") {
        return await handleAdminViews(request, env, url, cors);
      }
      if (url.pathname === "/media/play") {
        return await handleMedia(request, env, url);
      }
      return json({ error: { code: "not_found" } }, 404, cors);
    } catch (error) {
      const message = error && error.message ? String(error.message) : "خطأ غير متوقع";
      return json({ error: { code: "server_error", message } }, 500, cors);
    }
  },
};
