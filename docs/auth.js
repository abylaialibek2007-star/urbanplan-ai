/* UrbanPlan AI — кіру: аккаунт (логин + құпиясөз, серверде), 4 таңбалы код және Face ID / саусақ ізі (осы құрылғыда).
   Бірінші рет: тіркелу немесе кіру → 4 таңбалы кодты орнату → Face ID қосу (құрылғы қолдаса).
   Келесі ашқанда: код немесе Face ID. 5 рет қате код → қайта құпиясөзбен кіру. */
(() => {
'use strict';
const KEY = 'up_auth', LOCK_AFTER = 3 * 60 * 1000, MAX_PIN_FAILS = 5;
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const save = s => localStorage.setItem(KEY, JSON.stringify(s));
let S = load();
const b64u = buf => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

/* API сұрауларына токенді өзі қосады; 401 болса — қайта кіру */
const ofetch = window.fetch.bind(window);
window.fetch = (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  if (S && S.token && /^\/api\/(chat|review|fill)/.test(new URL(url, location.href).pathname)) {
    init = { ...init, headers: { ...(init.headers || {}), authorization: 'Bearer ' + S.token } };
    return ofetch(input, init).then(r => { if (r.status === 401) setTimeout(() => logout('Сессия аяқталды. Қайта кіріңіз.'), 0); return r; });
  }
  return ofetch(input, init);
};

/* ---------- экрандар ---------- */
const gate = $('#gate');
const LOGO = '<svg width="54" height="54" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="glg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#7C3AED"/><stop offset="1" stop-color="#EF4444"/></linearGradient></defs><rect width="32" height="32" rx="9" fill="url(#glg)"/><path d="M8 23V13l5-3v13M15 23V8l5 3v12M22 23v-7l3 2v5" stroke="#fff" stroke-width="2" fill="none" stroke-linejoin="round"/></svg>';
function show(html) { document.documentElement.classList.add('locked'); gate.hidden = false; gate.innerHTML = `<div class="gbox">${LOGO}${html}</div>`; }
function unlock() { gate.hidden = true; gate.innerHTML = ''; document.documentElement.classList.remove('locked'); hiddenAt = 0; drawUser(); }

function authScreen(tab = 'login', msg = '') {
  show(`<h1>UrbanPlan AI</h1><p class="gsub">ҚР нормаларын тексеретін ЖИ-көмекші</p>
   <div class="gtabs" role="tablist"><button class="${tab === 'login' ? 'on' : ''}" data-t="login" role="tab">Кіру</button><button class="${tab === 'reg' ? 'on' : ''}" data-t="reg" role="tab">Тіркелу</button></div>
   <form id="gform" novalidate>
    ${tab === 'reg' ? '<label>Атыңыз<input name="name" autocomplete="name" maxlength="60" placeholder="мысалы: Айгерім"></label>' : ''}
    <label>Логин<input name="login" autocomplete="username" autocapitalize="none" spellcheck="false" required minlength="3" maxlength="32" placeholder="латынша: aigerim_01"></label>
    <label>Құпиясөз<span class="pw"><input name="password" type="password" autocomplete="${tab === 'reg' ? 'new-password' : 'current-password'}" required minlength="8" maxlength="200"><button type="button" class="eye" aria-label="Құпиясөзді көрсету">👁</button></span></label>
    ${tab === 'reg' ? '<label>Құпиясөзді қайталаңыз<input name="password2" type="password" autocomplete="new-password" required></label><p class="ghint">Кемінде 8 таңба, әріп пен сан болсын.</p>' : ''}
    <p class="gerr" id="gerr" role="alert">${esc(msg)}</p>
    <button class="btn pri big" type="submit">${tab === 'reg' ? 'Аккаунт ашу' : 'Кіру'}</button>
   </form>`);
  gate.querySelectorAll('[data-t]').forEach(b => b.onclick = () => authScreen(b.dataset.t));
  gate.querySelector('.eye').onclick = () => { const i = gate.querySelector('[name=password]'); i.type = i.type === 'password' ? 'text' : 'password'; };
  const f = $('#gform'); setTimeout(() => f.querySelector('input').focus(), 30);
  f.onsubmit = async e => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(f)); const err = $('#gerr');
    if (tab === 'reg' && d.password !== d.password2) { err.textContent = 'Құпиясөздер сәйкес емес.'; return; }
    const btn = f.querySelector('[type=submit]'); btn.disabled = true; err.textContent = '';
    try {
      const r = await ofetch('/api/auth/' + (tab === 'reg' ? 'register' : 'login'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: d.login, password: d.password, name: d.name }) });
      let j = {}; try { j = await r.json(); } catch { }
      if (!r.ok) { err.textContent = j.error || ('Сервер қатесі ' + r.status); btn.disabled = false; return; }
      const keep = S && S.login === j.login ? S : {};
      S = { ...keep, token: j.token, login: j.login, name: j.name, fails: 0 };
      if (keep.pin) { save(S); unlock(); } else { save(S); pinSet(); }
    } catch { err.textContent = 'Серверге қосылу мүмкін болмады. Интернетті тексеріңіз.'; btn.disabled = false; }
  };
}

/* ---------- 4 таңбалы код ---------- */
async function hashPin(pin, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin + '|' + S.login), 'PBKDF2', false, ['deriveBits']);
  return b64u(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64u(salt), iterations: 150000 }, k, 256));
}
function pad(title, sub, onDone, extra = {}) {
  show(`<h2>${title}</h2><p class="gsub">${sub}</p><div class="dots" aria-hidden="true"><i></i><i></i><i></i><i></i></div><p class="gerr" id="gerr" role="alert"></p>
   <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-k="${n}">${n}</button>`).join('')}
    ${extra.bio ? '<button data-k="bio" class="kbio" aria-label="Face ID / саусақ ізімен кіру">◉<small>Face ID</small></button>' : '<span></span>'}<button data-k="0">0</button><button data-k="del" aria-label="Өшіру">⌫</button></div>
   <div class="glinks">${extra.links || ''}</div>`);
  let v = '';
  const dots = gate.querySelectorAll('.dots i');
  const draw = () => dots.forEach((d, i) => d.classList.toggle('on', i < v.length));
  const press = k => {
    if (k === 'bio') return extra.bio && extra.bio();
    if (k === 'del') v = v.slice(0, -1); else if (v.length < 4) v += k;
    draw();
    if (v.length === 4) { const val = v; setTimeout(async () => { const ok = await onDone(val); if (ok === false) { v = ''; draw(); const b = gate.querySelector('.dots'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); } }, 120); }
  };
  gate.querySelectorAll('[data-k]').forEach(b => b.onclick = () => press(b.dataset.k));
  gate.onkeydown = e => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); };
  gate.tabIndex = -1; gate.focus();
  gate.querySelectorAll('[data-a]').forEach(a => a.onclick = e => { e.preventDefault(); ({ pw: () => authScreen('login', ''), out: () => logout(), cancel: unlock })[a.dataset.a](); });
  return { err: t => { $('#gerr').textContent = t; } };
}
function pinSet(change = false) {
  let first = '';
  const step1 = () => { const p = pad(change ? 'Жаңа код' : '4 таңбалы код ойлап табыңыз', 'Келесі жолы қосымшаға осы кодпен кіресіз', v => {
      if (/^(\d)\1{3}$/.test(v) || '0123456789'.includes(v) || '9876543210'.includes(v)) { p.err('Тым оңай код (1111, 1234). Басқасын таңдаңыз.'); return false; }
      first = v; step2(); }, { links: change ? '<a href="#" data-a="cancel">Болдырмау</a>' : '' }); };
  const step2 = () => { const p = pad('Кодты қайталаңыз', 'Сол 4 санды тағы енгізіңіз', async v => {
      if (v !== first) { p.err('Кодтар сәйкес емес. Қайта бастаймыз.'); setTimeout(step1, 900); return false; }
      const salt = b64u(crypto.getRandomValues(new Uint8Array(16)));
      S.pin = { salt, hash: await hashPin(v, salt) }; S.fails = 0; save(S);
      if (!change && await bioAvailable() && !S.bio) bioOffer(); else unlock(); }); };
  step1();
}
function lockScreen() {
  if (!S || !S.token) return authScreen();
  if (!S.pin) return pinSet();
  const p = pad(`Сәлем, ${esc(S.name || S.login)}!`, 'Кіру кодын енгізіңіз', async v => {
    if (await hashPin(v, S.pin.salt) === S.pin.hash) { S.fails = 0; save(S); unlock(); checkSession(); return true; }
    S.fails = (S.fails || 0) + 1; save(S);
    if (S.fails >= MAX_PIN_FAILS) { logout('Код 5 рет қате енгізілді. Логин мен құпиясөзбен кіріңіз.'); return true; }
    p.err(`Код қате. Тағы ${MAX_PIN_FAILS - S.fails} әрекет.`); return false;
  }, { bio: S.bio ? bioUnlock : null, links: '<a href="#" data-a="pw">Құпиясөзбен кіру</a><a href="#" data-a="out">Басқа аккаунт</a>' });
  if (S.bio) setTimeout(bioUnlock, 250);
}

/* ---------- Face ID / саусақ ізі (WebAuthn, құрылғының өз биометриясы) ---------- */
async function bioAvailable() { try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; } }
function bioOffer() {
  show(`<h2>Face ID арқылы кіру</h2><p class="gsub">Келесі жолы кодты термей, бетіңізбен немесе саусақ ізіңізбен кіре аласыз. Биометрия құрылғыдан шықпайды — оны тек телефоныңыз тексереді.</p>
   <div class="bioicon" aria-hidden="true">◉</div><p class="gerr" id="gerr" role="alert"></p>
   <button class="btn pri big" id="bon">Face ID / саусақ ізін қосу</button><button class="btn" id="boff" style="margin-top:10px">Кейін</button>`);
  $('#bon').onclick = async () => { const ok = await bioRegister(); if (ok) unlock(); else $('#gerr').textContent = 'Қосылмады. Кейін профильден қайталауға болады.'; };
  $('#boff').onclick = unlock;
}
async function bioRegister() {
  try {
    const c = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'UrbanPlan AI', id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: S.login, displayName: S.name || S.login },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000, attestation: 'none' } });
    if (!c) return false; S.bio = { id: b64u(c.rawId) }; save(S); return true;
  } catch { return false; }
}
let bioBusy = false;
async function bioUnlock() {
  if (bioBusy || !S.bio) return; bioBusy = true;
  try {
    const a = await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: unb64u(S.bio.id), transports: ['internal', 'hybrid'] }], userVerification: 'required', timeout: 60000 } });
    if (a && b64u(a.rawId) === S.bio.id && (new Uint8Array(a.response.authenticatorData)[32] & 4)) { S.fails = 0; save(S); unlock(); checkSession(); }
  } catch { const e = $('#gerr'); if (e) e.textContent = 'Face ID өтпеді — кодты енгізіңіз.'; }
  bioBusy = false;
}

/* ---------- профиль мәзірі ---------- */
function drawUser() {
  const b = $('#userbtn'); if (!b) return;
  b.hidden = !(S && S.token); if (b.hidden) return;
  b.textContent = '👤 ' + (S.name || S.login).split(' ')[0].slice(0, 14);
  b.onclick = async () => {
    const bio = await bioAvailable();
    show(`<h2>${esc(S.name || S.login)}</h2><p class="gsub">Логин: <b>${esc(S.login)}</b></p>
     <div class="gmenu"><button class="btn" id="m-pin">4 таңбалы кодты өзгерту</button>
      ${bio ? `<button class="btn" id="m-bio">${S.bio ? 'Face ID-ді өшіру' : 'Face ID / саусақ ізін қосу'}</button>` : '<p class="ghint">Бұл құрылғыда Face ID / саусақ ізі қолжетімсіз.</p>'}
      <button class="btn" id="m-lock">Қазір құлыптау</button><button class="btn" id="m-out">Аккаунттан шығу</button><button class="btn pri" id="m-x">Жабу</button></div><p class="gerr" id="gerr"></p>`);
    $('#m-pin').onclick = () => pinSet(true);
    if ($('#m-bio')) $('#m-bio').onclick = async () => { if (S.bio) { delete S.bio; save(S); unlock(); } else if (await bioRegister()) unlock(); else $('#gerr').textContent = 'Қосылмады.'; };
    $('#m-lock').onclick = lockScreen; $('#m-out').onclick = () => logout(); $('#m-x').onclick = unlock;
  };
}
function logout(msg = '') { const login = S && S.login; S = null; localStorage.removeItem(KEY); authScreen('login', msg); const i = gate.querySelector('[name=login]'); if (login && i) { i.value = login; setTimeout(() => gate.querySelector('[name=password]')?.focus(), 40); } drawUser(); }

/* сервер токенді әлі мойындай ма (интернет болса) */
async function checkSession() {
  if (!S || !S.token || !navigator.onLine) return;
  try { const r = await ofetch('/api/auth/me', { headers: { authorization: 'Bearer ' + S.token } }); if (r.status === 401) logout('Сессия аяқталды. Қайта кіріңіз.'); } catch { }
}

/* фонда 3 минуттан көп тұрса — қайта құлыптау */
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (gate.hidden) hiddenAt = Date.now(); }
  else if (hiddenAt && Date.now() - hiddenAt > LOCK_AFTER && S && S.pin) lockScreen();
});

lockScreen();
})();
