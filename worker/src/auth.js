// التحقق من هوية الطالب عبر توكن Supabase (JWT)
// يدعم ES256/RS256 عبر مفاتيح JWKS، وHS256 عبر JWT Secret القديم.

const encoder = new TextEncoder();
let jwksCache = { url: "", at: 0, keys: [] };

function b64urlToBytes(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function b64urlToString(value) {
  return new TextDecoder().decode(b64urlToBytes(value));
}

async function loadJwks(env) {
  const base = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  if (!base) throw new Error("SUPABASE_URL غير مضبوط");
  const url = `${base}/auth/v1/.well-known/jwks.json`;
  const now = Date.now();
  if (jwksCache.url === url && now - jwksCache.at < 3_600_000) return jwksCache.keys;
  const response = await fetch(url);
  if (!response.ok) throw new Error("تعذّر تحميل مفاتيح التحقق من Supabase");
  const body = await response.json();
  jwksCache = { url, at: now, keys: Array.isArray(body.keys) ? body.keys : [] };
  return jwksCache.keys;
}

async function findKey(kid, env) {
  const keys = await loadJwks(env);
  const match = kid ? keys.find((key) => key.kid === kid) : keys[0];
  if (!match) throw new Error("لا يوجد مفتاح مطابق للتوكن");
  return match;
}

/**
 * يعيد بيانات المستخدم { sub, email } أو يرمي خطأ.
 */
export async function verifySupabaseJwt(token, env) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("توكن غير صالح");
  const [headerB64, payloadB64, signatureB64] = parts;

  const header = JSON.parse(b64urlToString(headerB64));
  const payload = JSON.parse(b64urlToString(payloadB64));

  if (!payload.sub) throw new Error("التوكن لا يحمل معرّف مستخدم");
  if (payload.exp && Date.now() / 1000 > payload.exp) throw new Error("انتهت صلاحية التوكن");

  const data = encoder.encode(`${headerB64}.${payloadB64}`);
  const signature = b64urlToBytes(signatureB64);
  let valid = false;

  if (header.alg === "HS256") {
    if (!env.SUPABASE_JWT_SECRET) throw new Error("SUPABASE_JWT_SECRET غير مضبوط");
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(env.SUPABASE_JWT_SECRET),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    valid = await crypto.subtle.verify("HMAC", key, signature, data);
  } else if (header.alg === "ES256") {
    const jwk = await findKey(header.kid, env);
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    valid = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, signature, data);
  } else if (header.alg === "RS256") {
    const jwk = await findKey(header.kid, env);
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, data);
  } else {
    throw new Error("خوارزمية توقيع غير مدعومة");
  }

  if (!valid) throw new Error("توقيع التوكن غير صحيح");

  return { sub: String(payload.sub), email: payload.email ? String(payload.email) : null };
}
