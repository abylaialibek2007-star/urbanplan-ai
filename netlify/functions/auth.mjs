// UrbanPlan AI — аккаунттар: тіркелу, кіру, профиль.  POST /api/auth/register | /api/auth/login, GET /api/auth/me
// Пайдаланушылар Netlify Blobs-та сақталады (store "users"). Құпиясөз PBKDF2-SHA256 (210 000 итерация) хэші түрінде ғана сақталады.
// Қажетті орта айнымалысы: AUTH_SECRET (кемінде 32 таңба). Тест аккаунты: demo / DEMO_PASSWORD (әдепкі: UrbanPlan2026).
import { webcrypto } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { signToken, verifyToken, bearer, b64u, unb64u, TOKEN_DAYS } from "../lib/token.mjs";

if (!globalThis.crypto) globalThis.crypto = webcrypto; // ескі Node нұсқаларында глобал crypto жоқ
const env = (k) => process.env[k];
const store = () => globalThis.__UP_TEST_STORE || getStore({ name: "users", consistency: "strong" });
const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const LOGIN_RE = /^[a-z0-9._-]{3,32}$/;
const ITER = 210000;
const DEMO = () => ({ login: "demo", name: "Тест (оқытушы)", password: env("DEMO_PASSWORD") || "UrbanPlan2026" });

async function hashPw(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return b64u(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITER }, key, 256));
}
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const issue = async (login, name) => ({ token: await signToken({ u: login, n: name, exp: Math.floor(Date.now() / 1000) + TOKEN_DAYS * 86400 }, env("AUTH_SECRET")), login, name });

const handler = async (req) => {
  const secret = env("AUTH_SECRET");
  if (!secret || secret.length < 32) return json(503, { error: "Серверде AUTH_SECRET орнатылмаған" });
  const action = new URL(req.url).pathname.split("/").pop();

  if (action === "me") {
    const p = await verifyToken(bearer(req), secret);
    return p ? json(200, { login: p.u, name: p.n }) : json(401, { error: "Қайта кіріңіз" });
  }
  if (req.method !== "POST") return json(405, { error: "POST қажет" });
  let b; try { b = await req.json(); } catch { return json(400, { error: "JSON қате" }); }
  const login = String(b.login || "").trim().toLowerCase(), password = String(b.password || "");
  if (!LOGIN_RE.test(login)) return json(400, { error: "Логин: 3–32 таңба, латын әріптері, сандар, . _ -" });
  if (password.length < 8 || password.length > 200) return json(400, { error: "Құпиясөз кемінде 8 таңба болуы керек" });
  const users = store();

  if (action === "register") {
    const name = String(b.name || "").trim().slice(0, 60) || login;
    if (login === "demo") return json(409, { error: "Бұл логин бос емес" });
    if (!/[a-zа-яәғқңөұүһі]/i.test(password) || !/\d/.test(password)) return json(400, { error: "Құпиясөзде әріп те, сан да болсын" });
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const rec = { login, name, salt: b64u(salt), hash: await hashPw(password, salt), iter: ITER, created: new Date().toISOString() };
    const r = await users.setJSON("u:" + login, rec, { onlyIfNew: true });
    if (r && r.modified === false) return json(409, { error: "Бұл логин бос емес" });
    return json(200, await issue(login, name));
  }

  if (action === "login") {
    const d = DEMO();
    if (login === d.login && d.password !== "off") return same(password, d.password) ? json(200, await issue(d.login, d.name)) : json(401, { error: "Логин немесе құпиясөз қате" });
    const fk = "f:" + login, f = (await users.get(fk, { type: "json" })) || { n: 0, until: 0 };
    if (f.until > Date.now()) return json(429, { error: `Тым көп қате әрекет. ${Math.ceil((f.until - Date.now()) / 60000)} минуттан соң қайталаңыз` });
    const rec = await users.get("u:" + login, { type: "json" });
    const ok = rec && same(await hashPw(password, unb64u(rec.salt)), rec.hash);
    if (!ok) { f.n++; if (f.n >= 8) { f.n = 0; f.until = Date.now() + 15 * 60000; } await users.setJSON(fk, f); return json(401, { error: "Логин немесе құпиясөз қате" }); }
    if (f.n) await users.delete(fk);
    return json(200, await issue(rec.login, rec.name));
  }
  return json(404, { error: "белгісіз әрекет" });
};

export default async (req) => {
  try { return await handler(req); }
  catch (e) { console.error("auth error", e?.name, e?.message); return json(500, { error: "Сервер қатесі, сәлден соң қайталаңыз" }); }
};

export const config = { path: ["/api/auth/register", "/api/auth/login", "/api/auth/me"] };
