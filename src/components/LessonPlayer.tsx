import { useCallback, useEffect, useRef, useState } from "react";
import {
  LoaderCircle,
  Lock,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  TriangleAlert,
  Volume2,
  VolumeX,
} from "lucide-react";
import { lessonKey } from "../lib/format";
import { PlaybackError, heartbeat, requestPlayback, type Playback } from "../lib/playback";
import type { Course, Lesson } from "../types";

/** يحوّل الثواني إلى صيغة 12:05 أو 1:02:30 */
function clock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "0:00";
  const s = Math.floor(totalSeconds % 60);
  const m = Math.floor((totalSeconds / 60) % 60);
  const h = Math.floor(totalSeconds / 3600);
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

export function LessonPlayer({
  course,
  lesson,
}: {
  course: Course;
  lesson: Lesson;
}) {
  const key = lessonKey(course, lesson.id);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const resumeAt = useRef<number | null>(null);

  const [playback, setPlayback] = useState<Playback | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [attempt, setAttempt] = useState(0);

  /* ── جلب الرابط الموقّع ── */
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPlayback(null);

    requestPlayback(key, lesson.videoKey)
      .then((result) => {
        if (!cancelled) setPlayback(result);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof PlaybackError ? e.message : "تعذّر تشغيل الدرس. حاول مرة أخرى.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [key, lesson.videoKey, attempt]);

  /* ── تجديد الرابط قبل انتهائه، مع الحفاظ على موضع التشغيل ── */
  useEffect(() => {
    if (!playback || playback.kind !== "live") return;
    const refreshIn = Math.max(5_000, playback.expiresAt - Date.now() - 90_000);
    const timer = window.setTimeout(() => {
      const video = videoRef.current;
      resumeAt.current = video ? video.currentTime : null;
      setAttempt((n) => n + 1);
    }, refreshIn);
    return () => window.clearTimeout(timer);
  }, [playback]);

  /* ── نبضة الجلسة أثناء المشاهدة ── */
  useEffect(() => {
    if (!playback || playback.kind !== "live" || !playing) return;
    const send = () => {
      const video = videoRef.current;
      heartbeat(key, playback.sessionId, video?.currentTime ?? 0)
        .then((info) => {
          if (!info) return;
          setPlayback((prev) =>
            prev && prev.kind === "live"
              ? { ...prev, viewsThisWeek: info.viewsThisWeek, weeklyCap: info.weeklyCap }
              : prev,
          );
        })
        .catch((e: unknown) => {
          if (e instanceof PlaybackError && e.code === "session_conflict") {
            setError(e.message);
            setPlaying(false);
            videoRef.current?.pause();
          }
        });
    };
    send();
    const timer = window.setInterval(send, 45_000);
    return () => window.clearInterval(timer);
  }, [playback, playing, key]);

  /* ── تقليل مخارج التنزيل والمشاهدة المصغّرة على مستوى العنصر ── */
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.setAttribute("controlslist", "nodownload noplaybackrate noremoteplayback");
    video.disablePictureInPicture = true;
    video.disableRemotePlayback = true;
  }, [playback]);

  /* ── حالة ملء الشاشة ── */
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggle = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => undefined);
    else video.pause();
  }, []);

  const toggleFullscreen = useCallback(() => {
    const shell = shellRef.current;
    if (!shell) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void shell.requestFullscreen?.().catch(() => undefined);
  }, []);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    if (!video) return;
    if (event.key === " " || event.key === "k") {
      event.preventDefault();
      toggle();
    } else if (event.key === "ArrowRight") {
      video.currentTime = Math.min(video.duration || 0, video.currentTime + 5);
    } else if (event.key === "ArrowLeft") {
      video.currentTime = Math.max(0, video.currentTime - 5);
    } else if (event.key === "m") {
      video.muted = !video.muted;
      setMuted(video.muted);
    } else if (event.key === "f") {
      toggleFullscreen();
    }
  };

  const onLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    setDuration(video.duration || 0);
    if (resumeAt.current != null) {
      video.currentTime = resumeAt.current;
      resumeAt.current = null;
      void video.play().catch(() => undefined);
    }
  };

  return (
    <div className="overflow-hidden rounded-[2rem] border border-line bg-ink text-cream shadow-lift">
      {playback?.kind === "demo" && (
        <div className="flex items-start gap-2 border-b border-cream/15 bg-gold px-4 py-2.5 text-[13px] font-bold leading-6 text-white">
          <TriangleAlert className="mt-1 size-4 shrink-0" />
          <span>{playback.note}</span>
        </div>
      )}

      <div
        ref={shellRef}
        onKeyDown={onKeyDown}
        tabIndex={0}
        role="region"
        aria-label={`مشغل الدرس: ${lesson.title}`}
        className="relative aspect-video w-full select-none bg-black outline-none"
        onContextMenu={(event) => event.preventDefault()}
      >
        {playback && (
          <video
            ref={videoRef}
            src={playback.url}
            poster={undefined}
            className="size-full"
            playsInline
            preload="metadata"
            onLoadedMetadata={onLoadedMetadata}
            onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onVolumeChange={(event) => {
              setMuted(event.currentTarget.muted);
              setVolume(event.currentTarget.volume);
            }}
          />
        )}

        {(loading || error) && (
          <div className="absolute inset-0 grid place-items-center bg-ink/90 px-6 text-center">
            {loading ? (
              <div className="flex flex-col items-center gap-3">
                <LoaderCircle className="size-8 animate-spin text-gold" />
                <p className="text-sm text-cream/80">جارٍ تحضير الدرس…</p>
              </div>
            ) : (
              <div className="max-w-md">
                <Lock className="mx-auto size-8 text-gold" />
                <p className="mt-3 leading-8 text-cream/90">{error}</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAttempt((n) => n + 1)}
                    className="inline-flex items-center gap-2 rounded-full bg-cream px-5 py-2.5 text-sm font-bold text-ink"
                  >
                    <RotateCcw className="size-4" /> إعادة المحاولة
                  </button>
                  <a
                    href="https://wa.me/201149766955"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-full border border-cream/30 px-5 py-2.5 text-sm font-bold text-cream"
                  >
                    تواصل معنا
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {playback && !error && !playing && (
          <button
            type="button"
            onClick={toggle}
            aria-label="تشغيل الدرس"
            className="absolute inset-0 grid place-items-center bg-gradient-to-t from-black/60 via-black/10 to-black/40 transition-opacity"
          >
            <span className="grid size-20 place-items-center rounded-full bg-cream/95 text-ink shadow-lift">
              <Play className="ms-1 size-9 fill-current" />
            </span>
          </button>
        )}
      </div>

      {/* شريط التحكم */}
      <div className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center md:gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggle}
            disabled={!playback || Boolean(error)}
            aria-label={playing ? "إيقاف مؤقت" : "تشغيل"}
            className="grid size-10 place-items-center rounded-full bg-cream text-ink disabled:opacity-40"
          >
            {playing ? <Pause className="size-4 fill-current" /> : <Play className="ms-0.5 size-4 fill-current" />}
          </button>

          <span dir="ltr" className="font-mono text-xs text-cream/70 tabular-nums">
            {clock(current)} / {clock(duration)}
          </span>
        </div>

        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={current}
          disabled={!playback || Boolean(error)}
          aria-label="موضع التشغيل"
          onChange={(event) => {
            const video = videoRef.current;
            const next = Number(event.target.value);
            setCurrent(next);
            if (video) video.currentTime = next;
          }}
          className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-cream/25 accent-gold disabled:opacity-40"
        />

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const video = videoRef.current;
              if (!video) return;
              video.muted = !video.muted;
            }}
            aria-label={muted ? "إلغاء كتم الصوت" : "كتم الصوت"}
            className="grid size-9 place-items-center rounded-full text-cream/80 hover:bg-cream/10"
          >
            {muted || volume === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={fullscreen ? "إنهاء ملء الشاشة" : "ملء الشاشة"}
            className="grid size-9 place-items-center rounded-full text-cream/80 hover:bg-cream/10"
          >
            {fullscreen ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cream/10 px-4 py-2.5 text-[11px] leading-5 text-cream/55">
        <span>{lesson.title}</span>
        {playback?.kind === "live" ? (
          <span>
            مشاهداتك لهذا الدرس هذا الأسبوع: {playback.viewsThisWeek} من {playback.weeklyCap}
          </span>
        ) : (
          <span>هذه عيّنة تجريبية مرفقة مع الموقع، ولا تحتوي على أي درس حقيقي.</span>
        )}
      </div>
    </div>
  );
}
