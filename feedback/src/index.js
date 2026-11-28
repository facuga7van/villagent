// Villagent feedback receiver (Cloudflare Worker + D1). One route: POST /api/feedback.
// Callers: the app's main process (no Origin header) and the landing page (CORS). Everything else is rejected.
// The raw IP is never stored: only a salted, truncated SHA-256 used for the rate limit.

export const LANDING = "https://villagent.wampaland.com.ar";
export const WINDOW_MS = 10 * 60_000;
export const PER_IP = 5; // accepted posts per IP hash per window
export const PER_DAY = 200; // accepted posts per day overall: caps a spam wave from many IPs
const DAY = 86_400_000;
const MAX_BODY = 16_384;

const KEYS = new Set(["message", "email", "kind", "source", "lang", "appVersion", "os", "website"]);
const KINDS = new Set(["bug", "idea", "other"]);
const SOURCES = new Set(["app", "landing"]);
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/; // tabs and newlines are fine
const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:.]+(\.[^\s@<>()",;:.]+)+$/;
const OPTIONAL = {
  lang: /^[a-z]{2}(-[A-Za-z]{2})?$/,
  appVersion: /^[0-9A-Za-z.+-]{1,32}$/,
  os: /^[\w .,()/+-]{1,80}$/,
};

/** Strict check of the parsed body. Returns { ok:false } | { ok:true, spam:true } | { ok:true, value }. */
export function validate(x) {
  const bad = { ok: false };
  if (!x || typeof x !== "object" || Array.isArray(x)) return bad;
  for (const k of Object.keys(x)) if (!KEYS.has(k)) return bad;
  for (const k of Object.keys(x)) if (typeof x[k] !== "string") return bad;
  if (x.website) return { ok: true, spam: true }; // honeypot: humans never see this field
  const message = (x.message ?? "").trim();
  if (message.length < 1 || message.length > 4000 || CONTROL.test(message)) return bad;
  if (!KINDS.has(x.kind) || !SOURCES.has(x.source)) return bad;
  const email = (x.email ?? "").trim();
  if (email && (email.length > 254 || !EMAIL.test(email))) return bad;
  const value = { message, email, kind: x.kind, source: x.source, lang: "", appVersion: "", os: "" };
  for (const [k, re] of Object.entries(OPTIONAL)) {
    const v = (x[k] ?? "").trim();
    if (v && !re.test(v)) return bad;
    value[k] = v;
  }
  return { ok: true, value };
}

/** The app's main process sends no Origin; a browser always does, and only the landing may. */
export const originOk = (origin) => origin === null || origin === LANDING;

export async function hashIp(ip, salt) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}|${ip}`));
  return [...new Uint8Array(d)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const json = (status, body, headers) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers },
});

export async function handle(req, env, now = Date.now()) {
  const origin = req.headers.get("origin");
  const h = { vary: "Origin", ...(origin === LANDING ? { "access-control-allow-origin": LANDING } : {}) };
  if (new URL(req.url).pathname !== "/api/feedback") return json(404, { error: "not_found" }, h);
  if (!originOk(origin)) return json(403, { error: "origin" }, h);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { ...h, "access-control-allow-methods": "POST",
      "access-control-allow-headers": "content-type", "access-control-max-age": "86400" } });
  }
  if (req.method !== "POST") return json(405, { error: "method" }, { ...h, allow: "POST, OPTIONS" });
  if (!/^application\/json\s*(;|$)/i.test(req.headers.get("content-type") ?? "")) return json(415, { error: "json" }, h);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return json(413, { error: "too_large" }, h);
  const text = await req.text();
  if (text.length > MAX_BODY) return json(413, { error: "too_large" }, h);
  let body;
  try { body = JSON.parse(text); } catch { return json(400, { error: "invalid" }, h); }
  const v = validate(body);
  if (!v.ok) return json(400, { error: "invalid" }, h);
  if (v.spam) return json(201, { ok: true }, h); // the bot sees success, nothing is stored
  if (!env.IP_SALT) return json(503, { error: "unavailable" }, h); // never store an unsalted hash

  const ipHash = await hashIp(req.headers.get("cf-connecting-ip") ?? "", env.IP_SALT);
  const [mine, today] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n FROM hit WHERE ip_hash = ? AND ts > ?").bind(ipHash, now - WINDOW_MS),
    env.DB.prepare("SELECT COUNT(*) AS n FROM feedback WHERE ts > ?").bind(now - DAY),
  ]);
  // ponytail: count-then-insert can let a burst of parallel posts pass by a few; fine for a feedback box.
  if (mine.results[0].n >= PER_IP || today.results[0].n >= PER_DAY) {
    return json(429, { error: "rate_limited" }, { ...h, "retry-after": String(WINDOW_MS / 1000) });
  }
  const f = v.value;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO feedback (ts, kind, source, message, email, lang, app_version, os, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(now, f.kind, f.source, f.message, f.email, f.lang, f.appVersion, f.os, ipHash),
    env.DB.prepare("INSERT INTO hit (ip_hash, ts) VALUES (?, ?)").bind(ipHash, now),
    env.DB.prepare("DELETE FROM hit WHERE ts < ?").bind(now - DAY),
  ]);
  return json(201, { ok: true }, h);
}

export default {
  async fetch(req, env) {
    try {
      return await handle(req, env);
    } catch (e) {
      console.error("feedback:", e?.message ?? e);
      return json(500, { error: "server" }, { vary: "Origin" });
    }
  },
};
