/* UrbanPlan AI — Тексергіш: ЖИ-сарапшы.
   Файлды (PDF / DXF / сурет) браузерде дайындайды, /api/review арқылы Claude-қа жібереді,
   нәтижені тексеру тізімі, DXF-көрсеткіш (қате орындары қызыл белгімен) және белгіленген DXF ретінде береді. */
(() => {
'use strict';
const UP = window.UP; if (!UP) return;
const { $, esc, md } = UP;
const MAX_FILES = 3, MAX_IMAGES = 8, IMG_SIDE = 1568, MAX_PAYLOAD = 4.4e6;
const STLAB = { violation: '✗ Бұзушылық', warning: '! Ескерту', no_data: '? Дерек жоқ', ok: '✓ Сәйкес' };
const SEV = { high: 'қауіпсіздік (жоғары)', medium: 'орташа', low: 'төмен' };
let files = [], last = null, ctl = null;

/* ---------- қойындылар ---------- */
document.querySelectorAll('[data-ct]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-ct]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
  $('#ct-ai').hidden = b.dataset.ct !== 'ai'; $('#ct-calc').hidden = b.dataset.ct !== 'calc';
  if (b.dataset.ct === 'calc') setTimeout(() => $('#st').dispatchEvent(new Event('change')), 60);
});

/* ---------- файлдар ---------- */
const kindOf = f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? 'pdf' : /\.dxf$/i.test(f.name) ? 'dxf'
  : /\.dwg$/i.test(f.name) ? 'dwg' : /^image\//.test(f.type) ? 'img' : 'bad';
const KLAB = { pdf: 'PDF', dxf: 'DXF (AutoCAD)', img: 'Сурет', dwg: 'DWG — DXF-ке сақтаңыз', bad: 'Қолдау жоқ' };
function addFiles(list) {
  for (const f of list) {
    if (files.length >= MAX_FILES) { alert('Бір тексеруде ең көбі ' + MAX_FILES + ' файл.'); break; }
    const k = kindOf(f);
    if (k === 'dxf' && files.some(x => x.k === 'dxf')) { alert('Бір тексеруде бір DXF файлы.'); continue; }
    if (f.size > 40e6) { alert(f.name + ': файл тым үлкен (40 МБ-тан көп).'); continue; }
    files.push({ f, k });
  }
  drawFiles();
}
function drawFiles() {
  $('#flist').innerHTML = files.map((x, i) => `<li class="${x.k === 'dwg' || x.k === 'bad' ? 'bad' : ''}"><b>${{ pdf: '📄', dxf: '📐', img: '🖼' }[x.k] || '⚠'}</b><span>${esc(x.f.name)}</span><em>${KLAB[x.k]} · ${(x.f.size / 1024 / 1024).toFixed(1)} МБ</em><button class="btn sm" type="button" data-rm="${i}" aria-label="Өшіру">✕</button></li>`).join('')
    + (files.some(x => x.k === 'dwg') ? '<li class="bad"><span>DWG-ті браузер оқи алмайды. AutoCAD-та <b>Сохранить как → DXF</b> жасап, DXF жүктеңіз.</span></li>' : '');
  $('#flist').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { files.splice(+b.dataset.rm, 1); drawFiles(); });
  $('#aigo').disabled = !files.some(x => ['pdf', 'dxf', 'img'].includes(x.k));
}
const drop = $('#drop'), inp = $('#aifile');
drop.onclick = () => inp.click();
drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } };
inp.onchange = () => { addFiles([...inp.files]); inp.value = ''; };
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => addFiles([...e.dataTransfer.files]));
$('#aidemo').onclick = async () => {
  try { const r = await fetch('samples/demo-genplan.dxf'); const b = await r.blob();
    files = files.filter(x => x.k !== 'dxf'); addFiles([new File([b], 'demo-genplan.dxf')]);
    if (!$('#aicity').value) $('#aicity').value = 'Алматы';
    if (!$('#ainote').value) $('#ainote').value = 'Мысал бас жоспар: екі 12 қабатты тұрғын үй. Бас жоспар мен өрт қауіпсіздігін тексеріңіз.';
  } catch { alert('Мысал файлы жүктелмеді.'); }
};

/* ---------- кескін көмекшілері ---------- */
const toJpeg = (cv, q = .72) => cv.toDataURL('image/jpeg', q);
const b64 = dataUrl => dataUrl.slice(dataUrl.indexOf(',') + 1);
function fitCanvas(w, h, side = IMG_SIDE) { const k = Math.min(1, side / Math.max(w, h)); const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k)); return [cv, k]; }

async function prepImg(f) {
  const bmp = await createImageBitmap(f); const [cv] = fitCanvas(bmp.width, bmp.height);
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
  return { name: f.name, kind: 'img', thumbs: [toJpeg(cv)], images: [{ label: 'сурет', data: toJpeg(cv) }] };
}

async function prepPdf(f, imgBudget, log) {
  const lib = await UP.loadPdfJs();
  const doc = await lib.getDocument({ data: await f.arrayBuffer() }).promise;
  const n = doc.numPages; let text = '';
  for (let i = 1; i <= Math.min(n, 60); i++) {
    const pg = await doc.getPage(i); const tc = await pg.getTextContent();
    const t = tc.items.map(t => t.str).join(' ').replace(/\s+/g, ' ').trim();
    if (t) text += `\n--- ${i}-бет ---\n${t}`;
    if (text.length > 60000) { text = text.slice(0, 60000) + '\n[мәтін қысқартылды]'; break; }
  }
  const pick = []; for (let i = 1; i <= n && pick.length < imgBudget; i++) pick.push(i);
  const thumbs = [], images = [];
  for (const i of pick) {
    log(`${f.name}: ${i}-бет суретке айналдырылуда`);
    const pg = await doc.getPage(i); const v0 = pg.getViewport({ scale: 1 });
    const sc = Math.min(3, IMG_SIDE / Math.max(v0.width, v0.height)); const vp = pg.getViewport({ scale: sc });
    const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: g, viewport: vp }).promise;
    const u = toJpeg(cv); thumbs.push(u); images.push({ label: `${i}-бет`, page: i, data: u });
  }
  return { name: f.name, kind: 'pdf', pages: n, text, thumbs, images, imgPages: pick.length };
}

/* ---------- DXF: оқу, геометрия, нысандар индексі ---------- */
function decodeDxf(buf) {
  const head = new TextDecoder('latin1').decode(new Uint8Array(buf, 0, Math.min(buf.byteLength, 60000)));
  const ver = (head.match(/\$ACADVER\s*\r?\n\s*1\s*\r?\n\s*(AC\d+)/) || [])[1] || 'AC1009';
  const cp = (head.match(/\$DWGCODEPAGE\s*\r?\n\s*3\s*\r?\n\s*(\S+)/) || [])[1] || '';
  let enc = 'utf-8';
  if (ver < 'AC1021') enc = /1251/.test(cp) ? 'windows-1251' : /1252/.test(cp) ? 'windows-1252' : /866/.test(cp) ? 'ibm866' : 'windows-1251';
  if (enc === 'windows-1252') { const u = new Uint8Array(buf); let hi = 0; for (let i = 0; i < u.length; i += 7) if (u[i] >= 0xC0) hi++; if (hi > 30) enc = 'windows-1251'; } // кириллица жиі 1252 деп қате белгіленеді
  let txt = new TextDecoder(enc).decode(buf);
  txt = txt.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  return { txt, ver };
}
const stripMtext = s => String(s || '').replace(/\\P/g, '\n').replace(/\\[A-Za-z][^;\\{}]*;/g, '').replace(/\\[~ ]/g, ' ').replace(/[{}]/g, '').replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').trim();
function bulgePts(a, b, bulge, out) {
  if (!bulge) { out.push([b.x, b.y]); return; }
  const th = 4 * Math.atan(bulge), dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); if (!d) return;
  const r = d / (2 * Math.sin(Math.abs(th) / 2)), h = r * Math.cos(Math.abs(th) / 2) * Math.sign(bulge);
  const cx = (a.x + b.x) / 2 - dy / d * h, cy = (a.y + b.y) / 2 + dx / d * h, a0 = Math.atan2(a.y - cy, a.x - cx);
  const seg = Math.max(4, Math.ceil(Math.abs(th) / (Math.PI / 18)));
  for (let i = 1; i <= seg; i++) { const t = a0 + th * i / seg; out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); }
}
function arcPts(cx, cy, r, a0, a1) { if (a1 < a0) a1 += 2 * Math.PI; const n = Math.max(8, Math.ceil((a1 - a0) / (Math.PI / 24))); const o = []; for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * i / n; o.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } return o; }
const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };
const bbox = p => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of p) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; } return [x0, y0, x1, y1]; };
const r2 = v => Math.round(v * 100) / 100;

function parseDxf(buf, name) {
  const { txt, ver } = decodeDxf(buf);
  const P = window.DxfParser && (window.DxfParser.default || window.DxfParser);
  if (!P) throw new Error('DXF оқу кітапханасы жүктелмеді');
  const dxf = new P().parseSync(txt);
  const prims = [], idx = { T: [], D: [], P: [], I: [] }, layerCount = {}, blocks = dxf.blocks || {};
  let n = 0; const LIM = 120000;
  const tf = (m, x, y) => [m[0] * x + m[1] * y + m[4], m[2] * x + m[3] * y + m[5]];
  const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[0] * b[4] + a[1] * b[5] + a[4], a[2] * b[4] + a[3] * b[5] + a[5]];
  const I = [1, 0, 0, 1, 0, 0];
  function emit(e, m, layer, depth, top) {
    if (n > LIM) return; const L = e.layer && e.layer !== '0' ? e.layer : layer;
    const pl = (pts, closed) => { if (pts.length < 2) return null; const q = pts.map(p => tf(m, p[0], p[1])); prims.push({ k: 'l', p: q, c: closed, L }); n++; return q; };
    switch (e.type) {
      case 'LINE': pl(e.vertices.map(v => [v.x, v.y])); break;
      case 'LWPOLYLINE': case 'POLYLINE': {
        const vs = (e.vertices || []).filter(v => v && v.x != null); if (vs.length < 2) break;
        const pts = [[vs[0].x, vs[0].y]]; const cl = !!(e.shape || e.closed);
        for (let i = 1; i < vs.length; i++) bulgePts(vs[i - 1], vs[i], vs[i - 1].bulge, pts);
        if (cl) bulgePts(vs[vs.length - 1], vs[0], vs[vs.length - 1].bulge, pts);
        const q = pl(pts, cl);
        if (top && q && cl && q.length >= 3) { const a = area(q), bb = bbox(q); idx.P.push({ L, a, bb, pts: q.length > 400 ? q.filter((_, i) => i % Math.ceil(q.length / 400) === 0) : q, w: bb[2] - bb[0], h: bb[3] - bb[1], per: q.reduce((s, p, i) => s + Math.hypot(p[0] - q[(i + 1) % q.length][0], p[1] - q[(i + 1) % q.length][1]), 0), x: (bb[0] + bb[2]) / 2, y: (bb[1] + bb[3]) / 2, r: Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2 }); }
        break; }
      case 'CIRCLE': { const q = pl(arcPts(e.center.x, e.center.y, e.radius, 0, 2 * Math.PI), true); break; }
      case 'ARC': pl(arcPts(e.center.x, e.center.y, e.radius, e.startAngle, e.endAngle)); break;
      case 'ELLIPSE': { const mx = e.majorAxisEndPoint.x, my = e.majorAxisEndPoint.y, R = Math.hypot(mx, my), rot = Math.atan2(my, mx), rr = R * e.axisRatio;
        let a0 = e.startAngle || 0, a1 = e.endAngle || 2 * Math.PI; if (a1 <= a0) a1 += 2 * Math.PI; const o = [];
        for (let i = 0; i <= 48; i++) { const t = a0 + (a1 - a0) * i / 48, x = R * Math.cos(t), y = rr * Math.sin(t); o.push([e.center.x + x * Math.cos(rot) - y * Math.sin(rot), e.center.y + x * Math.sin(rot) + y * Math.cos(rot)]); }
        pl(o); break; }
      case 'SPLINE': { const v = (e.fitPoints && e.fitPoints.length ? e.fitPoints : e.controlPoints) || []; pl(v.map(p => [p.x, p.y])); break; }
      case 'SOLID': case '3DFACE': { const v = (e.points || e.vertices || []).map(p => [p.x, p.y]); if (v.length >= 3) { if (v.length === 4) v.splice(2, 2, v[3], v[2]); pl(v, true); } break; }
      case 'TEXT': case 'MTEXT': case 'ATTRIB': {
        const s = e.type === 'MTEXT' ? stripMtext(e.text) : stripMtext(e.text); if (!s) break;
        const pt = e.position || e.startPoint || e.insertionPoint; if (!pt) break; const [x, y] = tf(m, pt.x, pt.y);
        const h = (e.height || e.textHeight || 2.5) * Math.hypot(m[0], m[2]);
        const rot = (e.rotation || 0) + Math.atan2(m[2], m[0]) * 180 / Math.PI;
        prims.push({ k: 't', x, y, h, rot, s, L }); n++;
        if (top || depth <= 1) { const w = h * Math.min(s.split('\n')[0].length, 80) * .6, ra = rot * Math.PI / 180; idx.T.push({ L, s: s.slice(0, 160), x: x + Math.cos(ra) * w / 2 - Math.sin(ra) * h / 2, y: y + Math.sin(ra) * w / 2 + Math.cos(ra) * h / 2, h, r: Math.max(w / 2, h) }); }
        break; }
      case 'DIMENSION': {
        const b = blocks[e.block]; if (b && depth < 3) for (const c of b.entities || []) emit(c, m, L, depth + 1, false);
        const p1 = e.linearOrAngularPoint1, p2 = e.linearOrAngularPoint2; let val = null;
        if (p1 && p2) { const ang = (e.angle || 0) * Math.PI / 180, dx = p2.x - p1.x, dy = p2.y - p1.y;
          val = (e.dimensionType & 7) === 1 ? Math.hypot(dx, dy) : Math.abs(dx * Math.cos(ang) + dy * Math.sin(ang)); }
        const txo = e.text && e.text !== '<>' ? stripMtext(e.text).replace('<>', val != null ? r2(val) : '') : null;
        const at = e.middleOfText || e.anchorPoint || p1; if (!at) break; const [x, y] = tf(m, at.x, at.y);
        idx.D.push({ L, v: val != null ? r2(val) : null, t: txo, x, y, r: (val || 5) / 2 + 1 });
        break; }
      case 'INSERT': {
        const b = blocks[e.name]; const pos = e.position || { x: 0, y: 0 }; const sx = e.xScale || 1, sy = e.yScale || 1, a = (e.rotation || 0) * Math.PI / 180;
        const base = (b && b.position) || { x: 0, y: 0 };
        const mi = mul(m, mul([Math.cos(a), -Math.sin(a), Math.sin(a), Math.cos(a), pos.x, pos.y], [sx, 0, 0, sy, -base.x * sx, -base.y * sy]));
        const before = prims.length;
        if (b && depth < 4) for (const c of b.entities || []) emit(c, mi, L, depth + 1, false);
        if (top) { const pts = []; for (let i = before; i < prims.length; i++) { const q = prims[i]; if (q.k === 'l') pts.push(...q.p); else pts.push([q.x, q.y]); }
          const [x, y] = tf(m, pos.x, pos.y), bb = pts.length ? bbox(pts) : [x, y, x, y];
          idx.I.push({ L, name: e.name, x: (bb[0] + bb[2]) / 2, y: (bb[1] + bb[3]) / 2, r: Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2 || 1, attrs: (e.attribs || []).map(t => (t.tag || '') + '=' + stripMtext(t.text)).join('; ').slice(0, 120) }); }
        for (const t of e.attribs || []) emit({ ...t, type: 'ATTRIB' }, I, L, depth + 1, top);
        break; }
      default: break;
    }
    if (top) layerCount[L] = (layerCount[L] || 0) + 1;
  }
  for (const e of dxf.entities || []) { if (e.inPaperSpace) continue; emit(e, I, e.layer || '0', 0, true); }
  if (!prims.length) throw new Error('DXF-те модель кеңістігінде сызба табылмады');
  // экстенттер (шет нүктелерді алып тастап)
  const xs = [], ys = []; const step = Math.max(1, Math.floor(prims.length / 4000));
  for (let i = 0; i < prims.length; i += step) { const q = prims[i]; if (q.k === 'l') for (const p of q.p) { xs.push(p[0]); ys.push(p[1]); } else { xs.push(q.x); ys.push(q.y); } }
  xs.sort((a, b) => a - b); ys.sort((a, b) => a - b); const qn = (a, f) => a[Math.min(a.length - 1, Math.max(0, Math.floor(f * (a.length - 1))))];
  const tr = xs.length > 400 ? .005 : 0; let ext = [qn(xs, tr), qn(ys, tr), qn(xs, 1 - tr), qn(ys, 1 - tr)];
  const pad = Math.max(ext[2] - ext[0], ext[3] - ext[1]) * .04 || 1; ext = [ext[0] - pad, ext[1] - pad, ext[2] + pad, ext[3] + pad];
  // нысандарға ID береміз
  idx.P.sort((a, b) => b.a - a.a); idx.P = idx.P.slice(0, 300);
  idx.T = idx.T.slice(0, 600); idx.D = idx.D.slice(0, 400); idx.I = idx.I.slice(0, 400);
  const objs = {};
  for (const k of ['T', 'D', 'P', 'I']) idx[k].forEach((o, i) => { o.id = k + (i + 1); objs[o.id] = o; });
  const units = { 0: 'бірліксіз', 1: 'дюйм', 2: 'фут', 4: 'мм', 5: 'см', 6: 'м', 14: 'дм' }[dxf.header && dxf.header.$INSUNITS] || 'белгісіз';
  const owner = ((dxf.entities || []).find(e => !e.inPaperSpace && e.ownerHandle) || {}).ownerHandle || '';
  return { name, ver, units, prims, idx, objs, ext, layerCount, owner, buf, dxf };
}

UP.parseDxf = parseDxf;
function dxfSummary(D) {
  const f = v => (v == null ? '' : r2(v));
  const L = Object.entries(D.layerCount).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}(${v})`).join(', ');
  const blk = {}; for (const o of D.idx.I) blk[o.name] = (blk[o.name] || 0) + 1;
  let s = `DXF "${D.name}", нұсқа ${D.ver}, сызба бірлігі ($INSUNITS): ${D.units}. Сызба шекарасы: x ${f(D.ext[0])}…${f(D.ext[2])}, y ${f(D.ext[1])}…${f(D.ext[3])}.
Қабаттар (нысан саны): ${L}
Блоктар (атауы × саны): ${Object.entries(blk).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k, v]) => k + '×' + v).join(', ') || 'жоқ'}

ЖАЗУЛАР [id | қабат | x,y | биіктік | мәтін]:
${D.idx.T.map(o => `${o.id} | ${o.L} | ${f(o.x)},${f(o.y)} | ${f(o.h)} | ${o.s.replace(/\n/g, ' / ')}`).join('\n') || 'жоқ'}

ӨЛШЕМДЕР [id | қабат | өлшенген мән | мәтін (егер өзгертілсе) | x,y]:
${D.idx.D.map(o => `${o.id} | ${o.L} | ${f(o.v)} | ${o.t || ''} | ${f(o.x)},${f(o.y)}`).join('\n') || 'жоқ'}

ТҰЙЫҚ КОНТУРЛАР, ауданы бойынша [id | қабат | аудан (бірлік²) | ені×биіктігі | периметр | центр x,y]:
${D.idx.P.map(o => `${o.id} | ${o.L} | ${f(o.a)} | ${f(o.w)}×${f(o.h)} | ${f(o.per)} | ${f(o.x)},${f(o.y)}`).join('\n') || 'жоқ'}

БЛОК КІРІСТІРУЛЕРІ [id | блок | қабат | центр x,y | атрибуттар]:
${D.idx.I.slice(0, 200).map(o => `${o.id} | ${o.name} | ${o.L} | ${f(o.x)},${f(o.y)} | ${o.attrs}`).join('\n') || 'жоқ'}`;
  if (s.length > 90000) s = s.slice(0, 90000) + '\n[тізім қысқартылды]';
  return s;
}

/* DXF → сурет (ЖИ үшін: ақ фон, қара сызық) */
function dxfImage(D, side = 2000) {
  const [x0, y0, x1, y1] = D.ext, w = x1 - x0, h = y1 - y0, k = side / Math.max(w, h);
  const cv = document.createElement('canvas'); cv.width = Math.max(200, Math.round(w * k)); cv.height = Math.max(200, Math.round(h * k));
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  const X = x => (x - x0) * k, Y = y => (y1 - y) * k;
  g.strokeStyle = '#111'; g.lineWidth = 1; g.beginPath();
  for (const q of D.prims) if (q.k === 'l') { g.moveTo(X(q.p[0][0]), Y(q.p[0][1])); for (let i = 1; i < q.p.length; i++) g.lineTo(X(q.p[i][0]), Y(q.p[i][1])); if (q.c) g.closePath(); }
  g.stroke(); g.fillStyle = '#1d4ed8';
  for (const q of D.prims) if (q.k === 't') { const fs = q.h * k; if (fs < 4) continue; g.save(); g.translate(X(q.x), Y(q.y)); g.rotate(-q.rot * Math.PI / 180); g.font = `${Math.min(fs, 60)}px sans-serif`; g.fillText(q.s.split('\n')[0].slice(0, 80), 0, 0); g.restore(); }
  return toJpeg(cv, .8);
}

/* ---------- DXF-көрсеткіш (SVG, жылжыту/масштаб, қабаттар, қызыл белгілер) ---------- */
const PAL = ['#E9D5FF', '#93C5FD', '#86EFAC', '#FDE68A', '#FCA5A5', '#67E8F9', '#F0ABFC', '#FDBA74', '#C4B5FD', '#A7F3D0'];
function viewer(D, host, marks) {
  const layers = Object.keys(D.layerCount); const col = {}; layers.forEach((l, i) => col[l] = PAL[i % PAL.length]);
  const byL = {}; for (const q of D.prims) { (byL[q.L] = byL[q.L] || []).push(q); }
  const f = v => Math.round(v * 1000) / 1000;
  let svg = '';
  for (const L in byL) {
    let d = '', t = '';
    for (const q of byL[L]) {
      if (q.k === 'l') d += 'M' + q.p.map(p => f(p[0]) + ' ' + f(-p[1])).join('L') + (q.c ? 'Z' : '');
      else t += `<text x="${f(q.x)}" y="${f(-q.y)}" font-size="${f(q.h)}" transform="rotate(${f(-q.rot)} ${f(q.x)} ${f(-q.y)})">${esc(q.s.split('\n')[0].slice(0, 120))}</text>`;
    }
    svg += `<g data-l="${esc(L)}" stroke="${col[L] || '#E9D5FF'}" fill="none"><path d="${d}" vector-effect="non-scaling-stroke" stroke-width="1"/><g fill="${col[L] || '#E9D5FF'}" stroke="none" font-family="Inter,sans-serif">${t}</g></g>`;
  }
  const [x0, y0, x1, y1] = D.ext; const home = [x0, -y1, x1 - x0, y1 - y0];
  host.innerHTML = `<div class="vbar"><button class="btn sm" data-z="in">＋</button><button class="btn sm" data-z="out">－</button><button class="btn sm" data-z="fit">Толық көрініс</button><label class="chk" style="margin:0 0 0 auto"><input type="checkbox" id="vmk" checked> Қате белгілері</label></div>
   <div class="layers">${layers.map(l => `<label><input type="checkbox" checked data-tl="${esc(l)}"><i style="width:10px;height:10px;border-radius:3px;background:${col[l]}"></i>${esc(l)}</label>`).join('')}</div>
   <div class="viewer" id="vw"><svg xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet"><rect x="-1e9" y="-1e9" width="2e9" height="2e9" fill="#0B0718"/>${svg}<g id="vmarks"></g></svg></div>
   <p class="note">Тінтуірмен немесе саусақпен жылжытыңыз, дөңгелекпен / екі саусақпен үлкейтіңіз. Қызыл сандар — тексеру тізіміндегі № ескертулер.</p>`;
  const sv = host.querySelector('svg'), vw = host.querySelector('#vw'); let vb = home.slice();
  const set = () => { sv.setAttribute('viewBox', vb.join(' ')); drawMarks(); };
  const zoom = (k, cx = vb[0] + vb[2] / 2, cy = vb[1] + vb[3] / 2) => { vb = [cx - (cx - vb[0]) * k, cy - (cy - vb[1]) * k, vb[2] * k, vb[3] * k]; set(); };
  function toSvg(e) { const r = sv.getBoundingClientRect(), s = Math.max(vb[2] / r.width, vb[3] / r.height); const ox = vb[0] + vb[2] / 2 - r.width * s / 2, oy = vb[1] + vb[3] / 2 - r.height * s / 2; return [ox + (e.clientX - r.left) * s, oy + (e.clientY - r.top) * s, s]; }
  vw.addEventListener('wheel', e => { e.preventDefault(); const [x, y] = toSvg(e); zoom(e.deltaY > 0 ? 1.2 : 1 / 1.2, x, y); }, { passive: false });
  const pts = new Map(); let pinch = 0;
  vw.addEventListener('pointerdown', e => { vw.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); });
  vw.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; const prev = pts.get(e.pointerId); pts.set(e.pointerId, e);
    if (pts.size === 1) { const [, , s] = toSvg(e); vb[0] -= (e.clientX - prev.clientX) * s; vb[1] -= (e.clientY - prev.clientY) * s; set(); }
    else if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch) { const m = toSvg({ clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }); zoom(pinch / d, m[0], m[1]); } pinch = d; }
  });
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; };
  vw.addEventListener('pointerup', up); vw.addEventListener('pointercancel', up);
  host.querySelectorAll('[data-z]').forEach(b => b.onclick = () => b.dataset.z === 'fit' ? (vb = home.slice(), set()) : zoom(b.dataset.z === 'in' ? 1 / 1.4 : 1.4));
  host.querySelectorAll('[data-tl]').forEach(c => c.onchange = () => { const g = sv.querySelector(`g[data-l="${CSS.escape(c.dataset.tl)}"]`); if (g) g.style.display = c.checked ? '' : 'none'; });
  host.querySelector('#vmk').onchange = drawMarks;
  function drawMarks() {
    const g = sv.querySelector('#vmarks'); if (!host.querySelector('#vmk').checked) { g.innerHTML = ''; return; }
    const u = Math.max(vb[2], vb[3]) / 60;
    const big = Math.max(home[2], home[3]);
    g.innerHTML = marks.map(m => { const c = m.st === 'violation' ? '#EF4444' : '#FBBF24';
      if (m.poly) { const bx = m.bb[2], by = m.bb[3];
        return `<g><polygon points="${m.poly.map(p => f(p[0]) + ',' + f(-p[1])).join(' ')}" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-width="3" vector-effect="non-scaling-stroke"/><circle cx="${f(bx)}" cy="${f(-by)}" r="${f(u)}" fill="${c}"/><text x="${f(bx)}" y="${f(-by + u * .38)}" font-size="${f(u * 1.1)}" text-anchor="middle" fill="#fff" font-weight="700" font-family="Inter,sans-serif">${m.n}</text></g>`; }
      const r = Math.min(Math.max(m.r * 1.15, u * 1.2), big / 10);
      return `<g><circle cx="${f(m.x)}" cy="${f(-m.y)}" r="${f(r)}" fill="${c}" fill-opacity=".12" stroke="${c}" stroke-width="2.5" vector-effect="non-scaling-stroke"/><circle cx="${f(m.x + r * .72)}" cy="${f(-m.y - r * .72)}" r="${f(u)}" fill="${c}"/><text x="${f(m.x + r * .72)}" y="${f(-m.y - r * .72 + u * .38)}" font-size="${f(u * 1.1)}" text-anchor="middle" fill="#fff" font-weight="700" font-family="Inter,sans-serif">${m.n}</text></g>`; }).join('');
  }
  set();
  return { focus(m) { const big = Math.max(home[2], home[3]), r = Math.min(Math.max(m.r * 2.2, big / 25), big / 3); vb = [m.x - r, -m.y - r, 2 * r, 2 * r]; set(); vw.scrollIntoView({ behavior: 'smooth', block: 'center' }); } };
}

/* ---------- белгіленген DXF (AutoCAD-та ашуға) ---------- */
const dxfEsc = s => String(s).replace(/[^\x20-\x7E]/g, c => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
function markedDxf(D, marks) {
  const u8 = new Uint8Array(D.buf); let s = '';                 // 1 байт = 1 таңба: файлдың байттары өзгермейді
  for (let j = 0; j < u8.length; j += 32768) s += String.fromCharCode.apply(null, u8.subarray(j, j + 32768));
  const nl = s.includes('\r\n') ? '\r\n' : '\n';
  const modern = D.ver >= 'AC1012';
  let seed = 0;
  if (modern) { const m = s.match(/\$HANDSEED\s*\r?\n\s*5\s*\r?\n\s*([0-9A-Fa-f]+)/); seed = m ? parseInt(m[1], 16) : 0x50000; }
  const H = () => (seed++).toString(16).toUpperCase();
  const ext = Math.max(D.ext[2] - D.ext[0], D.ext[3] - D.ext[1]);
  const out = [];
  const ent = (type, sub, pairs) => { out.push('0', type); if (modern) { out.push('5', H()); if (D.owner) out.push('330', D.owner); out.push('100', 'AcDbEntity'); }
    out.push('8', 'UP_AI_ERRORS', '62', '1'); if (modern) out.push('100', sub); out.push(...pairs); };
  for (const m of marks) {
    const r = Math.min(Math.max(m.r * 1.2, ext / 70), ext / 10), th = ext / 110;
    ent('CIRCLE', 'AcDbCircle', ['10', r2(m.x), '20', r2(m.y), '30', '0', '40', r2(r)]);
    ent('TEXT', 'AcDbText', ['10', r2(m.x + r), '20', r2(m.y + r), '30', '0', '40', r2(th), '1', dxfEsc(`№${m.n} ${m.title}`.slice(0, 200))].concat(modern ? ['100', 'AcDbText'] : []));
  }
  if (!out.length) return null;
  // ENTITIES бөлімінің соңын табамыз
  const lines = s.split(/\r?\n/); let i = 0, inEnt = false, at = -1;
  for (; i < lines.length - 1; i += 2) {
    const c = lines[i].trim(), v = lines[i + 1].trim();
    if (c === '2' && v === 'ENTITIES' && lines[i - 1] !== undefined && lines[i - 2] !== undefined && lines[i - 1].trim() === 'SECTION') inEnt = true;
    else if (inEnt && c === '0' && v === 'ENDSEC') { at = i; break; }
  }
  if (at < 0) return null;
  if (modern) { const hs = lines.findIndex((l, j) => l.trim() === '$HANDSEED' && j < at); if (hs >= 0 && lines[hs + 1].trim() === '5') lines[hs + 2] = (seed + 1).toString(16).toUpperCase(); }
  lines.splice(at, 0, ...out.map(String));
  const res = lines.join(nl); const bytes = new Uint8Array(res.length); for (let j = 0; j < res.length; j++) bytes[j] = res.charCodeAt(j) & 255;
  return new Blob([bytes], { type: 'application/dxf' });
}

/* ---------- сұрау ---------- */
const plog = t => { const li = document.createElement('li'); li.textContent = t; $('#plog').appendChild(li); $('#plog').scrollTop = 1e9; };
const stage = t => { $('#aistage').textContent = t; };
$('#aistop').onclick = () => { if (ctl) ctl.abort(); };

$('#aiform').onsubmit = async e => {
  e.preventDefault(); if ($('#aigo').disabled) return;
  $('#aigo').disabled = true; $('#aires').hidden = true; $('#aiprog').hidden = false; $('#plog').innerHTML = '';
  $('#aiprog').scrollIntoView({ behavior: 'smooth', block: 'center' });
  const prepared = []; let imgLeft = MAX_IMAGES;
  try {
    stage('Файл дайындалуда…');
    for (const x of files) {
      if (x.k === 'pdf') { const r = await prepPdf(x.f, Math.max(1, imgLeft - files.filter(y => y.k !== 'pdf').length), plog); imgLeft -= r.images.length; prepared.push(r); plog(`${x.f.name}: ${r.pages} бет, мәтін ${r.text.length} таңба, ${r.images.length} бет суретпен`); }
      else if (x.k === 'img') { prepared.push(await prepImg(x.f)); imgLeft--; plog(`${x.f.name}: сурет дайын`); }
      else if (x.k === 'dxf') {
        stage('DXF оқылуда…'); await new Promise(r => setTimeout(r, 30));
        const D = parseDxf(await x.f.arrayBuffer(), x.f.name);
        const r = { name: x.f.name, kind: 'dxf', D, text: dxfSummary(D), images: [{ label: 'сызбаның жалпы көрінісі', data: dxfImage(D) }] };
        imgLeft--; prepared.push(r);
        plog(`${x.f.name}: ${D.prims.length} элемент, ${Object.keys(D.layerCount).length} қабат, ${D.idx.T.length} жазу, ${D.idx.D.length} өлшем, ${D.idx.P.length} контур`);
      }
    }
    if (!prepared.length) throw new Error('Тексеретін файл жоқ');
    // сұрау денесі
    const payload = { note: $('#ainote').value.trim(), obj: $('#aiobj').value, city: $('#aicity').value.trim(), web: $('#aiweb').checked, files: [], images: [] };
    prepared.forEach((p, i) => {
      const F = 'F' + (i + 1);
      payload.files.push({ id: F, name: p.name, kind: p.kind, pages: p.pages || null, imgPages: p.imgPages || null, text: (p.text || '').slice(0, 95000) });
      for (const im of p.images) payload.images.push({ label: `${F} «${p.name}» — ${im.label}`, data: b64(im.data) });
    });
    let body = JSON.stringify(payload);
    while (body.length > MAX_PAYLOAD && payload.images.length > 1) { payload.images.pop(); body = JSON.stringify(payload); plog('Файл үлкен: бір бет суреті алынып тасталды'); }
    stage(payload.web ? 'ЖИ тексеруде: файлды оқып, ҚР нормаларын іздеп жатыр (1–3 мин)…' : 'ЖИ тексеруде (30–90 с)…');
    plog(`ЖИ-ге жіберілді: ${payload.images.length} сурет, ${(body.length / 1e6).toFixed(1)} МБ`);
    ctl = new AbortController();
    const r = await fetch('/api/review', { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: ctl.signal });
    if (!r.ok || !r.body) { let m = ''; try { m = (await r.json()).error; } catch { } throw new Error(m || ('Сервер қатесі ' + r.status)); }
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', text = '', err = null, got = 0;
    for (;;) {
      const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true });
      let k; while ((k = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1); if (!line) continue;
        let ev; try { ev = JSON.parse(line); } catch { continue; }
        if (ev.t === 'x') { text += ev.d; if (text.length - got > 400) { got = text.length; stage(`ЖИ есеп жазып жатыр… (${text.length} таңба)`); } }
        else if (ev.t === 's') plog(ev.m);
        else if (ev.t === 'e') err = ev.m;
      }
    }
    if (err && !text) throw new Error(err);
    last = { prepared, result: parseResult(text), raw: text, note: payload.note };
    render(last);
  } catch (ex) {
    $('#aires').hidden = false;
    $('#aires').innerHTML = `<div class="panel"><p class="bad"><b>Тексеру орындалмады:</b> ${esc(ex.name === 'AbortError' ? 'тоқтатылды' : ex.message)}</p><p class="note">Интернетті тексеріп, қайталап көріңіз. Сайт жергілікті ашылса немесе API кілті орнатылмаса, ЖИ-сарапшы жұмыс істемейді — «Калькулятор» қойындысын қолданыңыз.</p></div>`;
  } finally { $('#aiprog').hidden = true; $('#aigo').disabled = false; ctl = null; }
};

function parseResult(t) {
  const m = t.match(/```json\s*([\s\S]*?)```/i); let j = null;
  const tries = [m && m[1], t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)];
  for (const c of tries) { if (!c) continue; try { j = JSON.parse(c); break; } catch { } }
  if (!j || typeof j !== 'object') return null;
  j.checks = Array.isArray(j.checks) ? j.checks.filter(c => c && c.title) : [];
  j.missing = Array.isArray(j.missing) ? j.missing : []; j.recommendations = Array.isArray(j.recommendations) ? j.recommendations : [];
  j.sources = Array.isArray(j.sources) ? j.sources : []; j.object = j.object && typeof j.object === 'object' ? j.object : {};
  for (const c of j.checks) { if (!STLAB[c.status]) c.status = 'no_data'; c.refs = Array.isArray(c.refs) ? c.refs.map(String) : []; }
  const rank = { violation: 0, warning: 1, no_data: 2, ok: 3 }, sv = { high: 0, medium: 1, low: 2 };
  j.checks.sort((a, b) => rank[a.status] - rank[b.status] || (sv[a.severity] ?? 1) - (sv[b.severity] ?? 1));
  j.checks.forEach((c, i) => c.n = i + 1);
  return j;
}

/* ---------- нәтиже ---------- */
function render(S) {
  const R = S.result, box = $('#aires'); box.hidden = false;
  if (!R) { box.innerHTML = `<div class="panel"><h3 style="margin-top:0">ЖИ жауабы</h3><div class="rawans">${md(S.raw || 'Жауап бос.')}</div></div>`; setCtx(S.raw); thread(box); return; }
  const dx = S.prepared.find(p => p.kind === 'dxf'), pdfs = S.prepared.filter(p => p.kind === 'pdf' || p.kind === 'img');
  const marks = []; const pageHits = {};
  for (const c of R.checks) {
    if (c.status !== 'violation' && c.status !== 'warning') continue;
    for (const ref of c.refs) {
      const o = dx && dx.D.objs[ref.replace(/^F\d+[:\-]/, '')]; if (o) { marks.push({ n: c.n, x: o.x, y: o.y, r: o.r, poly: o.pts || null, bb: o.bb || null, st: c.status, title: c.title, ref }); }
      const pm = ref.match(/^(F\d+)(?:-p(\d+))?$/i); if (pm) { const key = pm[1].toUpperCase() + '-' + (pm[2] || 1); (pageHits[key] = pageHits[key] || []).push(c.n); }
    }
  }
  const cnt = s => R.checks.filter(c => c.status === s).length;
  const score = Math.max(0, Math.min(100, Math.round(+R.score || 0))), col = score >= 85 ? '#34D399' : score >= 60 ? '#FBBF24' : '#EF4444', C = 2 * Math.PI * 46;
  const ob = R.object, kv = [['Нысан', ob.type], ['Қала', ob.city], ['Сейсмика', ob.seismic], ['Қабат', ob.storeys], ['Биіктік', ob.height], ['Конструктив', ob.structure], ['Отқа төзімділік', ob.fire_resistance], ['Аудан', ob.area]].filter(x => x[1] != null && String(x[1]).trim() !== '');
  const fileIdx = p => 'F' + (S.prepared.indexOf(p) + 1);
  box.innerHTML = `
  <div class="panel"><div class="rhead">
    <svg class="ring" viewBox="0 0 110 110" width="120" height="120" aria-label="Сәйкестік ${score}%"><circle cx="55" cy="55" r="46" stroke="rgba(248,250,252,.12)" stroke-width="10" fill="none"/><circle cx="55" cy="55" r="46" stroke="${col}" stroke-width="10" fill="none" stroke-linecap="round" stroke-dasharray="${C * score / 100} ${C}" transform="rotate(-90 55 55)"/><text x="55" y="62" text-anchor="middle" fill="#F8FAFC" font-family="Montserrat" font-weight="800" font-size="24">${score}%</text></svg>
    <div><h2 style="margin:0 0 8px;font-size:clamp(22px,3vw,30px)">ЖИ-сарапшы қорытындысы</h2><p style="margin:0">${md(R.summary || '')}</p>
     <div class="kv">${kv.map(([k, v]) => `<span>${k}: <b>${esc(v)}</b></span>`).join('')}</div>
     <div class="cnt"><span class="st-violation">✗ ${cnt('violation')} бұзушылық</span><span class="st-warning">! ${cnt('warning')} ескерту</span><span class="st-no_data">? ${cnt('no_data')} дерек жоқ</span><span class="st-ok">✓ ${cnt('ok')} сәйкес</span></div></div>
  </div>
  <div class="cta" style="margin:16px 0 0"><button class="btn pri sm" id="rpdf">Есепті PDF-ке сақтау</button>${dx && marks.length ? '<button class="btn sm" id="rdxf">Белгіленген DXF жүктеу (AutoCAD)</button>' : ''}<button class="btn sm" id="rcopy">Есепті көшіру</button></div><p class="note" id="rnote"></p></div>
  ${dx ? `<div class="panel"><h3 style="margin-top:0">Сызба: ${esc(dx.name)}</h3><div id="vhost"></div></div>` : ''}
  ${pdfs.length ? `<div class="panel"><h3 style="margin-top:0">Файл беттері</h3><div class="pages">${pdfs.map(p => p.thumbs.map((u, i) => { const key = fileIdx(p) + '-' + (p.kind === 'pdf' ? p.images[i].page : 1); const h = pageHits[key]; return `<figure class="${h ? 'hit' : ''}" data-src="${i}" data-f="${S.prepared.indexOf(p)}"><img src="${u}" alt="${esc(p.name)} ${i + 1}" loading="lazy"><figcaption>${p.kind === 'pdf' ? p.images[i].page + '-бет' : 'сурет'}${h ? ` · <i>№${h.join(', №')}</i>` : ''}</figcaption></figure>`; }).join('')).join('')}</div></div>` : ''}
  <div class="panel"><h3 style="margin-top:0">Тексеру тізімі (${R.checks.length})</h3>
   <div class="filt">${['all', 'violation', 'warning', 'no_data', 'ok'].map(s => `<button class="btn sm${s === 'all' ? ' on' : ''}" data-fs="${s}">${s === 'all' ? 'Барлығы' : STLAB[s]}</button>`).join('')}</div>
   <div class="chk-list" id="clist">${R.checks.map(c => `<div class="ci ${c.status}" data-s="${c.status}"><div class="top"><span class="num" style="background:${c.status === 'violation' ? 'var(--r)' : c.status === 'warning' ? '#B45309' : c.status === 'ok' ? '#047857' : '#475569'}">${c.n}</span><b>${esc(c.title)}</b><span class="tag st-${c.status}">${STLAB[c.status]}</span></div>
     <div class="meta">${esc(c.area || '')}${c.norm ? ' · ' + esc(c.norm) : ''}${c.severity && c.status !== 'ok' ? ' · қауіп: ' + (SEV[c.severity] || esc(c.severity)) : ''}</div>
     ${c.project_value || c.required_value ? `<div class="vals"><span>Жобада: <b>${esc(c.project_value || '—')}</b></span><span>Норма: <b>${esc(c.required_value || '—')}</b></span></div>` : ''}
     ${c.explanation ? `<p style="margin:4px 0;font-size:14.5px">${md(c.explanation)}</p>` : ''}
     ${c.fix && c.status !== 'ok' ? `<p class="fix">${md(c.fix)}</p>` : ''}
     ${marks.some(m => m.n === c.n) ? `<button class="btn sm show" data-mk="${c.n}">Сызбада көрсету</button>` : ''}</div>`).join('')}</div></div>
  ${R.missing.length ? `<div class="panel"><h3 style="margin-top:0">Файлда жоқ, бірақ тексеру үшін керек деректер</h3><ol class="miss">${R.missing.map(m => `<li><b>${esc(m.item || m)}</b>${m.why ? ' — ' + esc(m.why) : ''}${m.how ? `<br><span class="note">Қалай беру керек: ${esc(m.how)}</span>` : ''}</li>`).join('')}</ol><p class="note">Бұл деректерді төмендегі чатқа жазып жіберсеңіз, ЖИ тексеруді толықтырады.</p></div>` : ''}
  ${R.recommendations.length ? `<div class="panel"><h3 style="margin-top:0">Жобаны жақсарту бойынша кеңестер</h3><ol>${R.recommendations.map(x => `<li style="margin-bottom:6px">${md(String(x))}</li>`).join('')}</ol></div>` : ''}
  ${R.sources.length ? `<div class="panel"><h3 style="margin-top:0">Қолданылған нормалар мен дереккөздер</h3><ul>${R.sources.map(s => `<li>${s.url && /^https:\/\//.test(s.url) ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || s.url)}</a>` : esc(s.title || s)}</li>`).join('')}</ul></div>` : ''}
  <p class="note">ЖИ қателесуі мүмкін: «тексеру қажет» белгісі бар және дереккөзсіз мәндерді нормативтік құжаттан тексеріңіз. Нәтиже лицензиясы бар маман мен мемлекеттік сараптаманы алмастырмайды.</p>`;
  let V = null; if (dx) V = viewer(dx.D, $('#vhost'), marks);
  box.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => { const m = marks.find(x => x.n === +b.dataset.mk); if (m && V) V.focus(m); });
  box.querySelectorAll('[data-fs]').forEach(b => b.onclick = () => { box.querySelectorAll('[data-fs]').forEach(x => x.classList.toggle('on', x === b)); box.querySelectorAll('#clist .ci').forEach(c => c.hidden = b.dataset.fs !== 'all' && c.dataset.s !== b.dataset.fs); });
  box.querySelectorAll('.pages figure').forEach(fg => fg.onclick = () => zoomImg(fg.querySelector('img').src));
  const rep = reportText(R, S);
  $('#rcopy').onclick = async () => { try { await navigator.clipboard.writeText(rep); $('#rnote').textContent = 'Есеп көшірілді.'; } catch { $('#rnote').textContent = 'Көшіру бұл браузерде шектелген.'; } };
  $('#rpdf').onclick = () => printReport(R, S);
  if ($('#rdxf')) $('#rdxf').onclick = () => { const bl = markedDxf(dx.D, marks); if (!bl) { $('#rnote').textContent = 'DXF құрылымы танылмады — белгі қосу мүмкін болмады.'; return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = dx.name.replace(/\.dxf$/i, '') + '_UrbanPlanAI.dxf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    $('#rnote').innerHTML = 'Файл жүктелді. AutoCAD-та ашыңыз: қателер <b>UP_AI_ERRORS</b> қабатында қызыл шеңбер мен № жазуымен белгіленген (LAYISO / қабатты өшіріп-қосуға болады).'; };
  setCtx(rep); thread(box);
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function reportText(R, S) {
  return `ЖИ-САРАПШЫ ЕСЕБІ (${S.prepared.map(p => p.name).join(', ')})\nСәйкестік: ${R.score}%\n${R.summary || ''}\nНысан: ${JSON.stringify(R.object)}\n`
    + R.checks.map(c => `№${c.n} [${STLAB[c.status]}] ${c.title} (${c.norm || ''}): жобада ${c.project_value || '—'}, норма ${c.required_value || '—'}.${c.status !== 'ok' && c.fix ? ' Түзету: ' + c.fix : ''}`).join('\n')
    + (R.missing.length ? '\nЖетіспейтін деректер: ' + R.missing.map(m => m.item || m).join('; ') : '') + (S.note ? '\nПайдаланушы ескертпесі: ' + S.note : '');
}
let ctxText = '';
function setCtx(t) { ctxText = String(t).slice(0, 8000); UP.setCtx(ctxText); }
function thread(box) {
  const p = document.createElement('div'); p.className = 'panel thread';
  p.innerHTML = `<h3 style="margin-top:0">Нәтиже бойынша ЖИ-ден сұраңыз</h3><p class="note" style="margin-top:0">Мысалы: «№2 қатені қалай түзетемін?», «Эвакуация шығуларының ені қандай болуы керек?», немесе жетіспейтін деректерді жазыңыз: «сейсмика 8 балл, отқа төзімділік II».</p><div class="msgs" id="tmsgs"></div><form class="ask" id="task"><input id="tq" placeholder="Сұрағыңыз немесе қосымша дерек..." maxlength="1500" autocomplete="off" aria-label="ЖИ-сарапшыға сұрақ"><button class="btn pri" type="submit">Жіберу</button></form>`;
  box.appendChild(p);
  const ch = UP.makeChat(p.querySelector('#tmsgs'), p.querySelector('#tq'), () => ctxText);
  p.querySelector('#task').onsubmit = e => { e.preventDefault(); ch.send(p.querySelector('#tq').value); };
}
function zoomImg(src) {
  const d = document.createElement('div'); d.className = 'lb open'; d.setAttribute('role', 'dialog');
  d.innerHTML = `<button class="btn sm x">Жабу ✕</button><div class="img" style="overflow:auto"><img src="${src}" alt="" style="max-width:none;width:min(1400px,96vw);background:#fff"></div>`;
  const close = () => { d.remove(); document.removeEventListener('keydown', k); }; const k = e => { if (e.key === 'Escape') close(); };
  d.querySelector('.x').onclick = close; d.onclick = e => { if (e.target === d) close(); }; document.addEventListener('keydown', k); document.body.appendChild(d);
}
function printReport(R, S) {
  const h = `<h1>UrbanPlan AI — ЖИ-сарапшы есебі</h1><p>Күні: ${new Date().toLocaleDateString('kk-KZ')} · Файл: ${esc(S.prepared.map(p => p.name).join(', '))} · Сәйкестік: <b>${R.score}%</b></p><p>${esc(R.summary || '')}</p>
   <table><thead><tr><th>№</th><th>Тексеріс</th><th>Жобада</th><th>Норма</th><th>Нәтиже</th><th>Түзету</th></tr></thead><tbody>${R.checks.map(c => `<tr><td>${c.n}</td><td><b>${esc(c.title)}</b><br><small>${esc(c.norm || '')}</small></td><td>${esc(c.project_value || '—')}</td><td>${esc(c.required_value || '—')}</td><td>${STLAB[c.status]}</td><td>${c.status !== 'ok' ? esc(c.fix || '') : ''}</td></tr>`).join('')}</tbody></table>
   ${R.missing.length ? '<h2>Жетіспейтін деректер</h2><ol>' + R.missing.map(m => `<li>${esc(m.item || m)}${m.how ? ' — ' + esc(m.how) : ''}</li>`).join('') + '</ol>' : ''}
   ${R.recommendations.length ? '<h2>Кеңестер</h2><ol>' + R.recommendations.map(x => `<li>${esc(x)}</li>`).join('') + '</ol>' : ''}
   ${R.sources.length ? '<h2>Дереккөздер</h2><ul>' + R.sources.map(s => `<li>${esc(s.title || '')} ${esc(s.url || '')}</li>`).join('') + '</ul>' : ''}
   <p><small>ЖИ дайындаған оқу есебі. Мемлекеттік сараптаманы алмастырмайды.</small></p>`;
  $('#printrep').innerHTML = h; document.body.classList.add('printing');
  setTimeout(() => { try { window.print(); } catch { } document.body.classList.remove('printing'); }, 50);
}
})();
