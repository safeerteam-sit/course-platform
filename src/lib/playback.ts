import { supabase } from "./supabase";

/**
 * طبقة تشغيل الدروس.
 * - مع ضبط خادم البث (VITE_PLAYBACK_API) وSupabase: يُطلب لكل درس رابط موقّع
 *   قصير العمر من خادم البث، ولا يظهر أي رابط دائم للفيديو في الصفحة.
 * - بدون ضبطهما: وضع تجريبي يعرض عيّنة قصيرة معلَّمة بوضوح، حتى لا يتعطّل الموقع.
 */

const rawBase = (import.meta.env.VITE_PLAYBACK_API as string | undefined) ?? "";

/** عنوان خادم البث (Cloudflare Worker)، بدون شرطة في النهاية */
export const playbackApiBase = rawBase.replace(/\/+$/, "");

export const isPlaybackConfigured = playbackApiBase !== "" && supabase !== null;

/** ملف العيّنة التجريبية المرفق مع الموقع */
export const demoLessonSrc = `${import.meta.env.BASE_URL}demo/sample-lesson.mp4`;

export type PlaybackErrorCode =
  | "unauthorized"
  | "not_entitled"
  | "session_conflict"
  | "weekly_cap"
  | "not_ready"
  | "network";

const MESSAGES: Record<PlaybackErrorCode, string> = {
  unauthorized: "سجّل الدخول بحسابك لبدء الدرس.",
  not_entitled: "هذا الدرس يحتاج وصولاً مفعّلاً على حسابك. تواصل معنا لتفعيل اشتراكك.",
  session_conflict: "الدرس مفتوح الآن على جهاز آخر. أغلق الجلسة الأخرى ثم أعد المحاولة.",
  weekly_cap: "وصلت للحد الأسبوعي لمشاهدة هذا الدرس.",
  not_ready: "لم يُرفع فيديو هذا الدرس بعد.",
  network: "تعذّر الاتصال بخادم البث. تحقّق من اتصالك وحاول مرة أخرى.",
};

export class PlaybackError extends Error {
  code: PlaybackErrorCode;
  constructor(code: PlaybackErrorCode, message?: string) {
    super(message ?? MESSAGES[code]);
    this.code = code;
    this.name = "PlaybackError";
  }
}

export interface LivePlayback {
  kind: "live";
  url: string;
  /** وقت انتهاء صلاحية الرابط (مللي ثانية) */
  expiresAt: number;
  sessionId: string;
  viewsThisWeek: number;
  weeklyCap: number;
}

export interface DemoPlayback {
  kind: "demo";
  url: string;
  note: string;
}

export type Playback = LivePlayback | DemoPlayback;

async function accessToken(forceRefresh = false): Promise<string> {
  if (!supabase) throw new PlaybackError("unauthorized");
  if (forceRefresh) await supabase.auth.refreshSession().catch(() => undefined);
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new PlaybackError("unauthorized");
  return token;
}

function mapError(status: number, code: string | undefined): PlaybackError {
  if (code && code in MESSAGES) return new PlaybackError(code as PlaybackErrorCode);
  if (status === 401) return new PlaybackError("unauthorized");
  if (status === 403) return new PlaybackError("not_entitled");
  if (status === 409) return new PlaybackError("session_conflict");
  if (status === 429) return new PlaybackError("weekly_cap");
  if (status === 503) return new PlaybackError("not_ready");
  return new PlaybackError("network");
}

async function post(path: string, body: unknown, token: string): Promise<Response> {
  try {
    return await fetch(`${playbackApiBase}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new PlaybackError("network");
  }
}

/** يطلب رابطاً موقّعاً قصير العمر لدرس واحد */
export async function requestPlayback(lessonKey: string, videoKey?: string): Promise<Playback> {
  if (!isPlaybackConfigured) {
    return {
      kind: "demo",
      url: demoLessonSrc,
      note: "وضع تجريبي: هذه عيّنة قصيرة من درس. الفيديو الكامل يُبثّ من حسابك بعد التفعيل.",
    };
  }

  let token = await accessToken();
  const payload = { lessonId: lessonKey, videoKey: videoKey ?? "" };
  let response = await post("/api/playback", payload, token);

  if (response.status === 401) {
    token = await accessToken(true);
    response = await post("/api/playback", payload, token);
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: { code?: string } };
    throw mapError(response.status, payload.error?.code);
  }

  const data = (await response.json()) as {
    url: string;
    expiresAt: string;
    sessionId: string;
    viewsThisWeek: number;
    weeklyCap: number;
  };

  return {
    kind: "live",
    url: data.url,
    expiresAt: new Date(data.expiresAt).getTime(),
    sessionId: data.sessionId,
    viewsThisWeek: data.viewsThisWeek,
    weeklyCap: data.weeklyCap,
  };
}

/** نبضة أثناء المشاهدة: تُبقي الجلسة حيّة وتُسجّل موضع التوقف */
export async function heartbeat(
  lessonKey: string,
  sessionId: string,
  positionSeconds: number,
): Promise<{ viewsThisWeek: number; weeklyCap: number } | null> {
  if (!isPlaybackConfigured) return null;
  const token = await accessToken();
  const response = await post(
    "/api/heartbeat",
    { lessonId: lessonKey, sessionId, position: Math.max(0, Math.round(positionSeconds)) },
    token,
  );
  if (response.status === 409) throw new PlaybackError("session_conflict");
  if (!response.ok) return null;
  const data = (await response.json()) as { viewsThisWeek: number; weeklyCap: number };
  return data;
}

export interface AdminViewRow {
  lessonId: string;
  startedAt: string;
  secondsWatched: number;
  userEmail: string | null;
}

/** آخر المشاهدات من سجل D1 (للأدمن فقط) */
export async function fetchAdminViews(limit = 50): Promise<AdminViewRow[]> {
  if (!isPlaybackConfigured) throw new PlaybackError("network", "لم يُضبط خادم البث بعد.");
  const token = await accessToken();
  let response: Response;
  try {
    response = await fetch(`${playbackApiBase}/api/admin/views?limit=${limit}`, {
      headers: { authorization: `Bearer ${token}` },
    });
  } catch {
    throw new PlaybackError("network");
  }
  if (!response.ok) throw new PlaybackError("not_entitled", "سجل المشاهدات متاح لحساب الإدارة فقط.");
  const data = (await response.json()) as { views: AdminViewRow[] };
  return data.views ?? [];
}
