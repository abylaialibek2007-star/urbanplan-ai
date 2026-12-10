// UrbanPlan AI — ЖИ (Claude) серверлік бөлігі. Netlify Edge Function.
//   POST /api/chat   — ЖИ-көмекші чаты (жауап мәтін ағыны ретінде келеді)
//   POST /api/review — Тексергіштегі ЖИ-сарапшы: файлды ҚР нормалары бойынша тексеру (NDJSON ағыны)
// Edge Function таңдалды: ол жауапты бірден ағынмен бере бастайды, сондықтан
// бірнеше минуттық тексеру (нормаларды іздеу + сызбаны талдау) уақыт шегіне соқпайды.
// API кілті: Netlify → Site configuration → Environment variables → ANTHROPIC_API_KEY (браузерге берілмейді).
import Anthropic from "@anthropic-ai/sdk";
import KB from "../../public/kb.json" with { type: "json" };
import { verifyToken, bearer } from "../lib/token.mjs";

const env = (k) => globalThis.Netlify?.env?.get(k) ?? globalThis.process?.env?.[k];
const MODEL = () => env("CLAUDE_MODEL") || "claude-opus-5-5";

// ҚР нормативтік құжаттарының ресми / ашық базалары: ЖИ тек осы сайттардан іздейді.
const KZ_DOMAINS = ["adilet.zan.kz", "online.zakon.kz", "zakon.uchet.kz", "egfntd.kz", "kazniisa.kz", "prg.kz", "gov.kz", "kds.kz"];

const CAT = { norm: "Қала құрылысы", seis: "Сейсмика", fire: "Өрт қауіпсіздігі", yard: "Аула", bld: "Тұрғын ғимарат", term: "Терминдер" };
const KB_TEXT = KB.map((e, i) => `[${i + 1}] (${CAT[e[0]] || e[0]}) ${e[1]}: ${e[2]} | Дереккөз: ${e[3]} | ${e[4]}`).join("\n");

const CHECKER_RULES = `The app's simplified checker rules: green share ≥25% of a residential quarter (≥15% for a single building plot); seismic storey limits for 7/8/9 points: brick 5/4/3, frame and panel 16/12/9; seismic joint ≥30 mm up to 5 m height plus 20 mm per each further 5 m; fire distance by fire-resistance degree I–II 6 m, III 8 m, IV 10 m, V 15 m; household distance between long facades 15 m (2–3 storeys) or 20 m (4+); fire lane width 3.5 m (H ≤ 13 m), 4.2 m (13–46 m), 6 m (> 46 m); lane to wall 5–8 m (H ≤ 28 m) or 8–10 m; playground ≥12 m from windows; waste containers 20–100 m; rest area ≥10 m, open parking ≥10 m*, lift from 6 storeys*, room height ≥2.7 m* (* = тексеру қажет). Building height H = storeys × storey height.`;

// Жүйелік промпттар өзгермейді — сондықтан кэштеледі (арзанырақ әрі жылдамырақ).
const CHAT_SYSTEM = `You are the AI assistant of UrbanPlan AI, an educational web app made by students of KazGASA (Kazakhstan) that checks urban-planning, seismic and fire-safety parameters of projects against Kazakhstan building norms (ҚР ҚН, ҚР ҚЖ / СП РК, СН РК, Technical regulation No. 405).

Who you talk to: architecture and urban-planning students and young designers, mostly on phones.

How to answer:
- Reply in the user's language: Kazakh by default, Russian if they write in Russian, English if they write in English.
- Base numbers, limits and norm references on the knowledge base below or on the <project_check> report. Cite the source as "Дереккөз: <norm>" at the end.
- If neither contains the answer, say so plainly and name the Kazakhstan norm document to check. Never invent numbers, clause numbers or document names. General concepts may be explained from general knowledge, but mark any number not in the base as "тексеру қажет".
- When a <project_check> block is present (a calculator result or an AI review of the user's file), use it when the user asks about their project: explain a numbered issue, what to change first (seismic and fire safety first, then sanitary, then comfort) and by how much. If the user gives missing data (e.g. "seismicity 8"), say how it changes the conclusion.
- Keep answers short and practical: 3–8 sentences or a short list. Use **bold** for key numbers. No tables, no headings.
- Remind the user, when it matters, that this is a learning prototype and does not replace a licensed engineer or the state expert review (мемлекеттік сараптама).
- Stay on topic (architecture, urban planning, construction, building norms, this app). Politely decline unrelated requests.

${CHECKER_RULES}

Knowledge base (${KB.length} entries):
${KB_TEXT}`;

const REVIEW_SYSTEM = `You are the AI expert reviewer of UrbanPlan AI, an educational app by KazGASA students. You review a student's or designer's project files (PDF sheets of АР/ГП/КЖ/ПЗ, DXF drawings exported from AutoCAD, photos of drawings) for compliance with the building and urban-planning norms of the Republic of Kazakhstan, and you explain clearly what is wrong, what data is missing and what to change.

Inputs you receive:
- Page images of PDFs and an overview image of each DXF drawing.
- Extracted PDF text, page by page.
- For DXF: units, layers, block counts, and indexed lists of texts (T#), dimensions (D# with measured values), closed contours (P# with area, width×height, centre) and block inserts (I#). Use the measured values: compute distances between objects from their coordinates and contour sizes when needed, taking the drawing units into account.
- Optional user note, object type and city.

How to review:
1. Identify the object: type, city/region, seismicity (use the official seismic zoning: e.g. Almaty 9–10 points, Shymkent/Taraz 8, Taldykorgan 8–9, Astana 6 or less — if unsure, say so and mark it), storeys, height, structural system, fire-resistance degree, areas.
2. Check every applicable area that the files allow: master plan (green share, distances between buildings — household/insolation and fire, playgrounds/rest/waste/parking distances, fire lanes width and distance to walls, entrances), seismic (storey/height limits for the structural system, seismic joints, plan regularity), fire safety (fire-resistance, evacuation exits number and width, stairs, smoke-free stairs, travel distances, fire compartments), residential requirements (room height, minimum areas, lifts, insolation), accessibility for people with limited mobility (ramps, door widths), energy efficiency and other items visible in the files. Aim for 10–25 checks, most important first. Do not pad the list with trivia.
3. Every requirement must come from the knowledge base below or from a Kazakhstan norm you verified with the web tools in this conversation. Use the web search and fetch tools (they are restricted to Kazakhstan legal/normative sites) to find the current norm and clause for important checks not covered by the knowledge base. If you could not verify a value, still give the check but write "тексеру қажет" in the norm field. Never invent clause numbers, values or document names.
4. If a parameter needed for a check is absent from the files, give that check status "no_data" and also list it under "missing" with how the user can provide it.
5. For each violation or warning give a concrete fix with numbers (e.g. "move building 2 by 6 m north so the gap becomes 20 m", "widen the fire lane to 4.2 m").
6. Reference where the issue is: DXF object ids like "T12", "D3", "P5", "I7" (use the ids exactly as given, choose the object that best marks the place), PDF pages like "F1-p3", images like "F2". This lets the app draw red markers on the drawing.

Language: write all text values in Kazakh, unless the user's note is in Russian (then Russian) or English (then English).

Output: after any research, finish with exactly one fenced JSON block (\`\`\`json … \`\`\`) and nothing after it, with this shape:
{
  "summary": "2–4 sentences: overall verdict and the most important problems",
  "score": 0-100 (share of applicable checks that pass; no_data checks count as half),
  "object": {"type": "", "city": "", "seismic": "", "storeys": "", "height": "", "structure": "", "fire_resistance": "", "area": ""},
  "checks": [
    {"title": "short name", "area": "Бас жоспар | Сейсмика | Өрт қауіпсіздігі | Эвакуация | Тұрғын үй | МГН | Энергия тиімділігі | Басқа",
     "norm": "document and clause, or 'тексеру қажет'", "project_value": "value found in the files or ''",
     "required_value": "required value", "status": "ok | violation | warning | no_data",
     "severity": "high | medium | low", "explanation": "1–2 sentences", "fix": "what to change, with numbers ('' if ok)",
     "refs": ["T12", "F1-p3"]}
  ],
  "missing": [{"item": "missing parameter", "why": "which check needs it", "how": "where to show it in the project"}],
  "recommendations": ["3–6 short practical improvements beyond strict compliance"],
  "sources": [{"title": "norm or page title", "url": "https://… (only URLs you actually opened or found in search, else omit url)"}]
}

${CHECKER_RULES}

Knowledge base (${KB.length} entries, simplified values; entries marked "тексеру қажет" are unverified):
${KB_TEXT}`;

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8" } });

function originOk(req) {
  const allowed = env("ALLOWED_ORIGIN"); const origin = req.headers.get("origin");
  return !allowed || !origin || origin === allowed;
}

/* ---------------- /api/chat ---------------- */
function validateChat(b) {
  if (!b || !Array.isArray(b.messages)) return "messages массиві жоқ";
  const m = b.messages; if (m.length < 1 || m.length > 20) return "хабарлама саны рұқсат етілмеген";
  for (let i = 0; i < m.length; i++) {
    const x = m[i]; if (!x || x.role !== (i % 2 ? "assistant" : "user") || typeof x.content !== "string") return "хабарлама пішімі қате";
    if (!x.content.trim() || x.content.length > 6000) return "хабарлама ұзындығы қате";
  }
  if (m[m.length - 1].content.length > 2000) return "сұрақ тым ұзын";
  if (b.project != null && (typeof b.project !== "string" || b.project.length > 9000)) return "project қате";
  return null;
}

async function chat(req, client) {
  let b; try { b = await req.json(); } catch { return json(400, { error: "JSON қате" }); }
  const err = validateChat(b); if (err) return json(400, { error: err });
  const messages = b.messages.map((x) => ({ role: x.role, content: x.content }));
  const last = messages[messages.length - 1];
  if (b.project && b.project.trim()) last.content = [{ type: "text", text: `<project_check>\n${b.project}\n</project_check>` }, { type: "text", text: last.content }];
  const stream = client.beta.messages.stream({
    model: MODEL(), max_tokens: 3000, output_config: { effort: "low" },
    system: [{ type: "text", text: CHAT_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
  });
  // Бірінші оқиғаны күтеміз: кілт қате болса, браузер жергілікті іздеуге ауысады.
  const it = stream[Symbol.asyncIterator]();
  let first; try { first = await it.next(); } catch (e) { return apiErr(e); }
  const enc = new TextEncoder();
  return new Response(new ReadableStream({
    async start(ctrl) {
      const push = (ev) => { if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") ctrl.enqueue(enc.encode(ev.delta.text)); };
      try {
        if (!first.done) push(first.value);
        for (let r = await it.next(); !r.done; r = await it.next()) push(r.value);
        const msg = await stream.finalMessage();
        if (msg.stop_reason === "refusal") ctrl.enqueue(enc.encode("\n\nБұл сұраққа жауап бере алмаймын. Сұрақты сәулет немесе құрылыс нормаларына қатысты етіп қайта жазыңыз."));
        else if (msg.stop_reason === "max_tokens") ctrl.enqueue(enc.encode("…"));
      } catch (e) { console.error("chat stream", e?.message); ctrl.enqueue(enc.encode("\n\n[Жауап үзілді. Қайталап көріңіз.]")); }
      ctrl.close();
    },
  }), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}

function apiErr(e) {
  const dbg = env("UP_DEBUG") ? { detail: String(e?.status) + " " + String(e?.message).slice(0, 400) } : {};
  console.error("Claude API error", e?.status, e?.message);
  if (e instanceof Anthropic.RateLimitError) return json(429, { error: "Сұрау көп, сәлден соң қайталаңыз", ...dbg });
  if (e instanceof Anthropic.AuthenticationError) return json(502, { error: "API кілті жарамсыз", ...dbg });
  if (e instanceof Anthropic.BadRequestError) return json(400, { error: "ЖИ сұрауды қабылдамады (файл тым үлкен немесе пішімі қате)", ...dbg });
  return json(502, { error: "ЖИ қызметі уақытша қолжетімсіз", ...dbg });
}


/* ---------------- /api/fill: сипаттамадан калькулятор өрістерін толтыру ---------------- */
const FILL_KEYS = ["obj", "area", "green", "st", "fh", "sys", "seis", "joint", "fc", "dist", "lane", "wall", "play", "waste", "rest", "park", "lift", "ceil", "foot"];
const FILL_ENUM = { obj: ["q", "b"], sys: ["brick", "frame", "panel"], fc: ["I", "II", "III", "IV", "V"], lift: ["1", "0"], seis: ["6", "7", "8", "9"] };
// Тек табылған өрістер тізімі: union түрлері жоқ (API union-параметрлерді шектейді).
const FILL_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    values: { type: "array", items: { type: "object", additionalProperties: false, properties: { field: { type: "string", enum: FILL_KEYS }, value: { type: "string" } }, required: ["field", "value"] } },
    assumed: { type: "array", items: { type: "object", additionalProperties: false, properties: { field: { type: "string" }, why: { type: "string" } }, required: ["field", "why"] } },
    summary: { type: "string" },
  },
  required: ["values", "assumed", "summary"],
};
function flattenFill(d) {
  const out = Object.fromEntries(FILL_KEYS.map((k) => [k, null]));
  for (const { field, value } of d.values || []) {
    if (!FILL_KEYS.includes(field)) continue;
    const v = String(value).trim();
    if (FILL_ENUM[field]) { const u = field === "fc" ? v.toUpperCase() : v; if (FILL_ENUM[field].includes(u)) out[field] = field === "seis" ? +u : u; continue; }
    const n = parseFloat(v.replace(",", ".")); if (Number.isFinite(n) && n >= 0) out[field] = n;
  }
  return { ...out, assumed: Array.isArray(d.assumed) ? d.assumed : [], summary: typeof d.summary === "string" ? d.summary : "" };
}
const FILL_SYSTEM = `You fill in the form of the UrbanPlan AI compliance calculator (Kazakhstan building norms) from a user's free-text description of their project. The user writes in Kazakh, Russian or English, possibly informally, with typos or mixed languages.

Return "values": one {field, value} item per field you can fill, value as a plain string (a number without units, or the code given below). Omit fields you cannot fill.
Form fields (units are fixed; convert if the user used other units, e.g. m² → ha for areas, cm → m):
- obj: "q" residential quarter / several buildings, "b" a single building plot.
- area: site area, ha. green: landscaped (green) area, ha. If the user gives green share in %, compute green = area × %/100 (only if area is known).
- st: number of storeys. fh: storey height (floor-to-floor), m. ceil: room height floor-to-ceiling, m (only if stated).
- sys: structural system: "brick" (brick/stone masonry, кірпіш, кирпич), "frame" (monolithic reinforced-concrete frame, монолит, каркас), "panel" (large-panel, панель).
- seis: seismic intensity in points: "6", "7", "8" or "9". joint: anti-seismic joint width, mm.
- fc: fire-resistance degree I–V.
- dist: distance between buildings, m. lane: fire lane width, m. wall: distance from fire lane to the building wall, m.
- play: children's playground to windows, m. waste: waste containers to windows, m. rest: adult rest area to windows, m. park: open parking to windows, m.
- lift: "1" lift present, "0" no lift. foot: building footprint, m².

Rules:
- Use only values stated or clearly implied by the text. Never invent a number. If a value is not given, leave that field out.
- One exception: seis may be taken from the city using the Kazakhstan seismic zoning (e.g. Алматы 9, Талдықорған 8–9, Шымкент 7–8, Тараз 8, Өскемен 7; Астана, Орал, Атырау, Ақтөбе → 6). If unsure about a city, leave it out. List this in "assumed" with a short reason in Kazakh, and also list there any unit conversion or computation you did (field + how).
- Do not fill storey height, room height or any distance from typical values; leave them out unless stated.
- "summary": 1–2 short sentences in the user's language: what the project is and which important data are missing.`;

async function fillForm(req, client) {
  let b; try { b = await req.json(); } catch { return json(400, { error: "JSON қате" }); }
  const t = b && typeof b.text === "string" ? b.text.trim() : "";
  if (t.length < 5 || t.length > 3000) return json(400, { error: "Сипаттама 5–3000 таңба болуы керек" });
  let msg;
  try {
    msg = await client.beta.messages.create({
      model: MODEL(), max_tokens: 2000,
      output_config: { effort: "low", format: { type: "json_schema", schema: FILL_SCHEMA } },
      system: [{ type: "text", text: FILL_SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: `<project_description>\n${t}\n</project_description>` }],
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    });
  } catch (e) { return apiErr(e); }
  if (msg.stop_reason === "refusal") return json(422, { error: "ЖИ бұл мәтінді өңдемеді. Жобаны басқаша сипаттап көріңіз." });
  const txt = msg.content.filter((c) => c.type === "text").map((c) => c.text).join("");
  try { return json(200, flattenFill(JSON.parse(txt))); } catch { return json(502, { error: "ЖИ жауабы толық келмеді, қайталаңыз" }); }
}

/* ---------------- /api/review ---------------- */
function validateReview(b) {
  if (!b || !Array.isArray(b.files) || !Array.isArray(b.images)) return "files/images жоқ";
  if (b.files.length < 1 || b.files.length > 3) return "файл саны 1–3 болуы керек";
  if (b.images.length > 10) return "сурет тым көп";
  let total = 0;
  for (const f of b.files) {
    if (!f || typeof f.name !== "string" || !["pdf", "dxf", "img"].includes(f.kind) || typeof (f.text ?? "") !== "string") return "файл пішімі қате";
    total += (f.text || "").length;
  }
  if (total > 200000) return "файл мәтіні тым ұзын";
  for (const im of b.images) if (!im || typeof im.data !== "string" || im.data.length > 1.5e6 || typeof im.label !== "string") return "сурет пішімі қате";
  for (const k of ["note", "obj", "city"]) if (b[k] != null && (typeof b[k] !== "string" || b[k].length > 2000)) return k + " қате";
  return null;
}

async function review(req, client) {
  let b; try { b = await req.json(); } catch { return json(400, { error: "JSON қате (файл тым үлкен болуы мүмкін)" }); }
  const err = validateReview(b); if (err) return json(400, { error: err });

  const content = [];
  for (const im of b.images) {
    content.push({ type: "text", text: `Сурет: ${im.label}` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: im.data } });
  }
  for (const f of b.files) {
    const head = `${f.id || ""} — «${f.name}» (${f.kind.toUpperCase()}${f.pages ? `, ${f.pages} бет, оның ${f.imgPages || 0} беті суретпен берілген` : ""})`;
    content.push({ type: "text", text: f.text ? `<file ${head}>\n${f.text}\n</file>` : `<file ${head}>мәтін жоқ, тек сурет</file>` });
  }
  content.push({ type: "text", text: `Нысан түрі (пайдаланушы көрсеткен): ${b.obj || "көрсетілмеген — өзің анықта"}\nҚала: ${b.city || "көрсетілмеген"}\nПайдаланушы ескертпесі: ${b.note || "жоқ"}\n\nОсы жобаны ҚР нормалары бойынша тексеріп, нәтижені JSON түрінде бер.` });

  // Netlify AI Gateway: веб-іздеу құралдары жоқ, ал edge-функция ағыны ~60 с-та үзіледі → жылдам режим
  const gw = /netlify/i.test(env("ANTHROPIC_BASE_URL") || "");
  const tools = b.web && !gw ? [
    { type: "web_search_20260318", name: "web_search", max_uses: 6, allowed_domains: KZ_DOMAINS, user_location: { type: "approximate", country: "KZ" } },
    { type: "web_fetch_20260318", name: "web_fetch", max_uses: 6, allowed_domains: KZ_DOMAINS, max_content_tokens: 25000 },
  ] : undefined;
  const base = {
    model: MODEL(), max_tokens: gw ? 12000 : 32000, output_config: { effort: gw ? "low" : "medium" },
    system: [{ type: "text", text: REVIEW_SYSTEM, cache_control: { type: "ephemeral" } }],
    ...(tools ? { tools } : {}), betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
  };

  const enc = new TextEncoder();
  return new Response(new ReadableStream({
    async start(ctrl) {
      const send = (o) => { try { ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch { /* клиент жабылды */ } };
      const beat = setInterval(() => send({ t: "p" }), 8000); // байланыс үзілмесін
      send({ t: "s", m: "ЖИ файлды қабылдады" });
      if (b.web && gw) send({ t: "s", m: "Веб-іздеу бұл серверде жоқ — ЖИ ішкі нормалар базасымен тексереді" });
      const messages = [{ role: "user", content }];
      let noTools = false;
      for (let attempt = 0; attempt < 2; attempt++) try {
        for (let turn = 0; turn < 5; turn++) {
          const stream = client.beta.messages.stream({ ...base, ...(noTools ? { tools: undefined } : {}), messages });
          const tq = {};
          for await (const ev of stream) {
            if (ev.type === "content_block_start") {
              const cb = ev.content_block;
              if (cb.type === "server_tool_use") tq[ev.index] = { name: cb.name, json: "" };
              else if (cb.type === "web_search_tool_result") {
                const n = Array.isArray(cb.content) ? cb.content.length : 0;
                send({ t: "s", m: n ? `Табылды: ${[...new Set(cb.content.map((r) => { try { return new URL(r.url).hostname; } catch { return ""; } }).filter(Boolean))].join(", ")}` : "Іздеу нәтиже бермеді" });
              } else if (cb.type === "web_fetch_tool_result") send({ t: "s", m: "Норма құжаты оқылды" });
              else if (cb.type === "thinking" && turn === 0 && ev.index === 0) send({ t: "s", m: "ЖИ сызбаны талдап жатыр" });
            } else if (ev.type === "content_block_delta") {
              if (ev.delta.type === "text_delta") send({ t: "x", d: ev.delta.text });
              else if (ev.delta.type === "input_json_delta" && tq[ev.index]) tq[ev.index].json += ev.delta.partial_json;
            } else if (ev.type === "content_block_stop" && tq[ev.index]) {
              const q = tq[ev.index]; let inp = {}; try { inp = JSON.parse(q.json || "{}"); } catch { }
              send({ t: "s", m: q.name === "web_search" ? `Норма ізделуде: «${String(inp.query || "").slice(0, 120)}»` : `Құжат ашылуда: ${String(inp.url || "").slice(0, 120)}` });
              delete tq[ev.index];
            }
          }
          const msg = await stream.finalMessage();
          if (msg.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: msg.content }); send({ t: "s", m: "Іздеу жалғасуда" }); continue; }
          if (msg.stop_reason === "refusal") send({ t: "e", m: "ЖИ бұл файлды тексеруден бас тартты." });
          else if (msg.stop_reason === "max_tokens") send({ t: "s", m: "Есеп тым ұзын болды — соңы қысқартылуы мүмкін" });
          break;
        }
        break;
      } catch (e) {
        console.error("review error", e?.status, e?.message);
        // Кейбір шлюздер (мыс. Netlify AI Gateway) веб-іздеу құралдарын қабылдамайды → құралсыз қайталау
        if (attempt === 0 && tools && !noTools && e instanceof Anthropic.BadRequestError && messages.length === 1) {
          noTools = true; send({ t: "s", m: "Веб-іздеу қолжетімсіз — ЖИ ішкі нормалар базасымен тексереді" }); continue;
        }
        send({ t: "e", m: e instanceof Anthropic.RateLimitError ? "Сұрау көп, 1 минуттан соң қайталаңыз" : e instanceof Anthropic.AuthenticationError ? "API кілті жарамсыз" : e instanceof Anthropic.BadRequestError ? "ЖИ сұрауды қабылдамады: файл тым үлкен немесе пішімі қате" : "ЖИ қызметі уақытша қолжетімсіз", ...(env("UP_DEBUG") ? { dbg: String(e?.status) + " " + String(e?.message).slice(0, 300) } : {}) });
        break;
      }
      clearInterval(beat); send({ t: "end" }); ctrl.close();
    },
  }), { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}

export default async (req) => {
  if (req.method !== "POST") return json(405, { error: "POST қажет" });
  if (!env("ANTHROPIC_API_KEY")) return json(503, { error: "ANTHROPIC_API_KEY орнатылмаған" });
  if (!originOk(req)) return json(403, { error: "рұқсат жоқ" });
  // Тек тіркелген пайдаланушылар (API кілтінің шығынын қорғайды)
  if (!(await verifyToken(bearer(req), env("AUTH_SECRET")))) return json(401, { error: "Кіру қажет" });
  const client = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY"), ...(env("ANTHROPIC_BASE_URL") ? { baseURL: env("ANTHROPIC_BASE_URL") } : {}) });
  const path = new URL(req.url).pathname;
  return path.endsWith("/review") ? review(req, client) : path.endsWith("/fill") ? fillForm(req, client) : chat(req, client);
};

export const config = { path: ["/api/chat", "/api/review", "/api/fill"] };
