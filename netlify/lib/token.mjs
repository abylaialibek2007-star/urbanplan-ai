// Сессия токені: base64url(JSON{u,n,exp}) + "." + base64url(HMAC-SHA256). Құпия кілт: AUTH_SECRET.
// Edge (Deno) және Node функциялары бірдей қолданады — тек WebCrypto.
const enc = new TextEncoder();
const b64u = (buf) => { let s = ""; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = (s) => { const t = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)); return Uint8Array.from(t, (c) => c.charCodeAt(0)); };
const hmacKey = (secret) => crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

export const TOKEN_DAYS = 30;
export async function signToken(payload, secret) {
  const body = b64u(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body));
  return body + "." + b64u(sig);
}
export async function verifyToken(token, secret) {
  if (!secret || typeof token !== "string" || token.length > 2000) return null;
  const [body, sig] = token.split("."); if (!body || !sig) return null;
  let ok = false;
  try { ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), unb64u(sig), enc.encode(body)); } catch { return null; }
  if (!ok) return null;
  try { const p = JSON.parse(new TextDecoder().decode(unb64u(body))); return p.exp > Date.now() / 1000 ? p : null; } catch { return null; }
}
export const bearer = (req) => (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
export { b64u, unb64u };
