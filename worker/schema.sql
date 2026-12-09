-- ═══════════════════════════════════════════════════════════════
--  مخطط قاعدة D1: من يملك وصولاً، الجلسات، وسجل المشاهدات
--  التشغيل: npx wrangler d1 execute safeer-playback --remote --file=schema.sql
-- ═══════════════════════════════════════════════════════════════

-- من يملك وصولاً لبرنامج: سطر لكل (حساب، برنامج)
create table if not exists entitlements (
  user_id       text not null,
  course_id     text not null,
  student_email text,
  created_at    text not null default (datetime('now')),
  primary key (user_id, course_id)
);

create index if not exists entitlements_course_idx on entitlements (course_id);

-- جلسة مشاهدة واحدة لكل حساب
create table if not exists sessions (
  user_id      text primary key,
  session_id   text not null,
  created_at   text not null,
  last_seen_at text not null,
  user_agent   text,
  ip_hash      text
);

-- سجل كل تشغيل لدرس
create table if not exists view_log (
  id              integer primary key autoincrement,
  user_id         text not null,
  lesson_id       text not null,
  course_id       text not null,
  session_id      text not null,
  student_email   text,
  started_at      text not null,
  ended_at        text,
  seconds_watched integer not null default 0
);

create index if not exists view_log_user_lesson_idx on view_log (user_id, lesson_id, started_at);
create index if not exists view_log_started_idx on view_log (started_at);

-- مثال لمنح حساب وصولاً لبرنامج (استبدل القيم):
-- insert into entitlements (user_id, course_id, student_email)
-- values ('<uuid-الحساب-من-supabase>', 'ai-business-management', 'student@example.com');
