// توقيع روابط التشغيل: HMAC-SHA256 على (معرّف الدرس + الجلسة + وقت الانتهاء)

const encoder = new TextEncoder();

function toB64url(bytes) {
  let binary = "";
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i += 1) binary += String.fromCharCode(view[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

function equals(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signPlayback(secret, lessonId, sessionId, expiresAt) {
  if (!secret) throw new Error("PLAYBACK_SIGNING_KEY غير مضبوط");
  return toB64url(await hmac(secret, `${lessonId}|${sessionId}|${expiresAt}`));
}

export async function verifyPlayback(secret, lessonId, sessionId, expiresAt, signature) {
  const expected = await signPlayback(secret, lessonId, sessionId, expiresAt);
  return equals(expected, String(signature || ""));
}

export function randomId(bytes = 18) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return toB64url(buffer).slice(0, 24);
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
