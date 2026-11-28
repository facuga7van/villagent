import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { handle, LANDING, PER_DAY, PER_IP, validate, WINDOW_MS } from "../src/index.js";

// The few D1 methods the Worker uses, over node:sqlite with the real migration.
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8"));
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), all: async () => ({ results: db.prepare(sql).all(...args) }) });
  return { db, prepare: (sql) => stmt(sql), batch: async (ss) => { const out = []; for (const s of ss) out.push(await s.all()); return out; } };
}

const good = { message: "Me encanta", email: "", kind: "idea", source: "app", lang: "es", appVersion: "0.1.0", os: "Windows 10.0.26100" };
const post = (body, { origin, ip = "1.2.3.4", type = "application/json" } = {}) => new Request("https://x/api/feedback", {
  method: "POST",
  headers: { "content-type": type, "cf-connecting-ip": ip, ...(origin ? { origin } : {}) },
  body: typeof body === "string" ? body : JSON.stringify(body),
});
const env = () => ({ DB: fakeD1(), IP_SALT: "salt" });

test("validate accepts the contract and trims", () => {
  const v = validate({ ...good, message: "  hola  ", email: " a@b.co " });
  assert.equal(v.ok, true);
  assert.equal(v.value.message, "hola");
  assert.equal(v.value.email, "a@b.co");
  assert.equal(validate({ message: "x", kind: "bug", source: "landing" }).ok, true);
});

test("validate rejects anything else", () => {
  const bad = [
    null, [], "x", {},
    { ...good, message: "" }, { ...good, message: "   " }, { ...good, message: "x".repeat(4001) },
    { ...good, message: "a\u0000b" }, { ...good, kind: "rant" }, { ...good, source: "web" },
    { ...good, email: "nope" }, { ...good, email: "a@b" }, { ...good, email: `${"a".repeat(250)}@b.co` },
    { ...good, extra: "1" }, { ...good, message: 5 }, { ...good, lang: "español" }, { ...good, appVersion: "1 0" },
    { ...good, os: "<script>" }, { ...good, website: 1 },
  ];
  for (const b of bad) assert.equal(validate(b).ok, false, JSON.stringify(b)?.slice(0, 80));
  assert.equal(validate({ ...good, message: "x".repeat(4000) }).ok, true);
  assert.equal(validate({ ...good, message: "linea\nlinea\tfin" }).ok, true);
});

test("a good post lands in D1 with a salted hash, never the raw IP", async () => {
  const e = env();
  const r = await handle(post(good), e, 1000);
  assert.equal(r.status, 201);
  assert.deepEqual(await r.json(), { ok: true });
  const rows = e.DB.db.prepare("SELECT * FROM feedback").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].message, "Me encanta");
  assert.equal(rows[0].app_version, "0.1.0");
  assert.match(rows[0].ip_hash, /^[0-9a-f]{32}$/);
  assert.ok(!JSON.stringify(rows).includes("1.2.3.4"));
});

test("bad requests get small JSON errors and store nothing", async () => {
  const e = env();
  const cases = [
    [post({ ...good, kind: "x" }), 400, "invalid"],
    [post("{not json"), 400, "invalid"],
    [post(good, { type: "text/plain" }), 415, "json"],
    [post({ ...good, message: "x".repeat(17000) }), 413, "too_large"],
    [post(good, { origin: "https://evil.example" }), 403, "origin"],
    [new Request("https://x/api/feedback"), 405, "method"],
    [new Request("https://x/"), 404, "not_found"],
  ];
  for (const [req, status, error] of cases) {
    const r = await handle(req, e, 1000);
    assert.equal(r.status, status, error);
    assert.deepEqual(await r.json(), { error });
  }
  assert.equal(e.DB.db.prepare("SELECT COUNT(*) AS n FROM feedback").get().n, 0);
});

test("GET has no side effects", async () => {
  const e = env();
  await handle(new Request("https://x/api/feedback?message=hi&kind=bug&source=app"), e, 1000);
  assert.equal(e.DB.db.prepare("SELECT COUNT(*) AS n FROM hit").get().n, 0);
});

test("CORS: the landing gets its origin back and a preflight; nobody else does", async () => {
  const e = env();
  const pre = await handle(new Request("https://x/api/feedback", { method: "OPTIONS", headers: { origin: LANDING } }), e);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), LANDING);
  assert.equal(pre.headers.get("access-control-allow-headers"), "content-type");
  const r = await handle(post({ ...good, source: "landing" }, { origin: LANDING }), e, 1000);
  assert.equal(r.status, 201);
  assert.equal(r.headers.get("access-control-allow-origin"), LANDING);
  const app = await handle(post(good, { ip: "9.9.9.9" }), e, 1000);
  assert.equal(app.status, 201);
  assert.equal(app.headers.get("access-control-allow-origin"), null);
  const evil = await handle(new Request("https://x/api/feedback", { method: "OPTIONS", headers: { origin: "https://evil.example" } }), e);
  assert.equal(evil.status, 403);
  assert.equal(evil.headers.get("access-control-allow-origin"), null);
});

test("honeypot: the bot sees success and nothing is stored", async () => {
  const e = env();
  const r = await handle(post({ ...good, source: "landing", website: "http://spam" }, { origin: LANDING }), e, 1000);
  assert.equal(r.status, 201);
  assert.equal(e.DB.db.prepare("SELECT COUNT(*) AS n FROM feedback").get().n, 0);
});

test("rate limit: 5 per IP per 10 min, then 429 with Retry-After; other IPs and later windows pass", async () => {
  const e = env();
  for (let i = 0; i < PER_IP; i++) assert.equal((await handle(post(good), e, 1000 + i)).status, 201);
  const r = await handle(post(good), e, 2000);
  assert.equal(r.status, 429);
  assert.deepEqual(await r.json(), { error: "rate_limited" });
  assert.equal(r.headers.get("retry-after"), "600");
  assert.equal((await handle(post(good, { ip: "5.6.7.8" }), e, 2000)).status, 201);
  assert.equal((await handle(post(good), e, 1000 + WINDOW_MS + PER_IP)).status, 201);
});

test("daily cap across all IPs", async () => {
  const e = env();
  const ins = e.DB.db.prepare("INSERT INTO feedback (ts, kind, source, message, ip_hash) VALUES (?, 'idea', 'app', 'x', 'h')");
  for (let i = 0; i < PER_DAY; i++) ins.run(1000);
  assert.equal((await handle(post(good, { ip: "8.8.8.8" }), e, 2000)).status, 429);
});

test("no salt configured: refuse instead of storing an unsalted hash", async () => {
  const e = { DB: fakeD1() };
  assert.equal((await handle(post(good), e, 1000)).status, 503);
});
