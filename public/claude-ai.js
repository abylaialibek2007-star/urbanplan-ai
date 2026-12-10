/* Claude ішінде ашылған статикалық нұсқа: ЖИ сұраулары claude.ai «sample» мүмкіндігі арқылы (көрерменнің өз Claude аккаунты).
   Netlify сервері жоқ кезде ғана қолданылады (window.UP_STATIC). API кілті жоқ. */
(function(){
const FILL_SYSTEM="You fill in the form of the UrbanPlan AI compliance calculator (Kazakhstan building norms) from a user's free-text description of their project. The user writes in Kazakh, Russian or English, possibly informally, with typos or mixed languages.\n\nReturn \"values\": one {field, value} item per field you can fill, value as a plain string (a number without units, or the code given below). Omit fields you cannot fill.\nForm fields (units are fixed; convert if the user used other units, e.g. m² → ha for areas, cm → m):\n- obj: \"q\" residential quarter / several buildings, \"b\" a single building plot.\n- area: site area, ha. green: landscaped (green) area, ha. If the user gives green share in %, compute green = area × %/100 (only if area is known).\n- st: number of storeys. fh: storey height (floor-to-floor), m. ceil: room height floor-to-ceiling, m (only if stated).\n- sys: structural system: \"brick\" (brick/stone masonry, кірпіш, кирпич), \"frame\" (monolithic reinforced-concrete frame, монолит, каркас), \"panel\" (large-panel, панель).\n- seis: seismic intensity in points: \"6\", \"7\", \"8\" or \"9\". joint: anti-seismic joint width, mm.\n- fc: fire-resistance degree I–V.\n- dist: distance between buildings, m. lane: fire lane width, m. wall: distance from fire lane to the building wall, m.\n- play: children's playground to windows, m. waste: waste containers to windows, m. rest: adult rest area to windows, m. park: open parking to windows, m.\n- lift: \"1\" lift present, \"0\" no lift. foot: building footprint, m².\n\nRules:\n- Use only values stated or clearly implied by the text. Never invent a number. If a value is not given, leave that field out.\n- One exception: seis may be taken from the city using the Kazakhstan seismic zoning (e.g. Алматы 9, Талдықорған 8–9, Шымкент 7–8, Тараз 8, Өскемен 7; Астана, Орал, Атырау, Ақтөбе → 6). If unsure about a city, leave it out. List this in \"assumed\" with a short reason in Kazakh, and also list there any unit conversion or computation you did (field + how).\n- Do not fill storey height, room height or any distance from typical values; leave them out unless stated.\n- \"summary\": 1–2 short sentences in the user's language: what the project is and which important data are missing.";
const CHAT_SYSTEM="You are the AI assistant of UrbanPlan AI, an educational web app made by students of KazGASA (Kazakhstan) that checks urban-planning, seismic and fire-safety parameters of projects against Kazakhstan building norms (ҚР ҚН, ҚР ҚЖ / СП РК, СН РК, Technical regulation No. 405).\n\nWho you talk to: architecture and urban-planning students and young designers, mostly on phones.\n\nHow to answer:\n- Reply in the user's language: Kazakh by default, Russian if they write in Russian, English if they write in English.\n- Base numbers, limits and norm references on the knowledge base below or on the <project_check> report. Cite the source as \"Дереккөз: <norm>\" at the end.\n- If neither contains the answer, say so plainly and name the Kazakhstan norm document to check. Never invent numbers, clause numbers or document names. General concepts may be explained from general knowledge, but mark any number not in the base as \"тексеру қажет\".\n- When a <project_check> block is present (a calculator result or an AI review of the user's file), use it when the user asks about their project: explain a numbered issue, what to change first (seismic and fire safety first, then sanitary, then comfort) and by how much. If the user gives missing data (e.g. \"seismicity 8\"), say how it changes the conclusion.\n- Keep answers short and practical: 3–8 sentences or a short list. Use **bold** for key numbers. No tables, no headings.\n- Remind the user, when it matters, that this is a learning prototype and does not replace a licensed engineer or the state expert review (мемлекеттік сараптама).\n- Stay on topic (architecture, urban planning, construction, building norms, this app). Politely decline unrelated requests.";
const KEYS=["obj","area","green","st","fh","sys","seis","joint","fc","dist","lane","wall","play","waste","rest","park","lift","ceil","foot"];
const ENUM={obj:["q","b"],sys:["brick","frame","panel"],fc:["I","II","III","IV","V"],lift:["1","0"],seis:["6","7","8","9"]};
/* Екі жол: Claude ішінде — claude.ai «sample» (нағыз Claude); кәдімгі браузерде (GitHub Pages) — кілтсіз тегін Pollinations ЖИ. */
const FREE="https://text.pollinations.ai/openai";
/* Тегін лимит: бір IP-ден ~45 с сайын бір жауап. Лимитке тисе — Retry-After бойынша күтіп, қайта сұраймыз (санап тұрып). */
async function free(input,o){o=o||{};let waited=0;
 for(let i=0;;i++){try{return await free1(input,o)}catch(e){
  if(e.wait&&waited<150){let w=Math.min(Math.max(e.wait,3),60)+1;waited+=w;
   for(;w>0;w--){o.onWait&&o.onWait(w);await new Promise(r=>setTimeout(r,1000))}continue}
  if(i===0&&!e.wait&&e.name!=="AbortError"&&!/403/.test(e.message)){await new Promise(r=>setTimeout(r,1500));continue}
  throw e}}}
async function free1(input,o){o=o||{};const msgs=typeof input==="string"?[{role:"user",content:input}]:input;
 const ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),90000);
 try{const r=await fetch(FREE,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({model:"openai",messages:msgs,...(o.json?{response_format:{type:"json_object"}}:{})}),signal:ctl.signal});
  if(r.status===402||r.status===429){const e=new Error("ЖИ лимиті");e.code="rate_limited";e.wait=parseInt(r.headers.get("retry-after")||"45",10)||45;throw e}
  if(!r.ok){let m="";try{m=(await r.json()).error||""}catch(_){}const e=new Error("http "+r.status+(m?": "+m:""));e.code=r.status===429?"rate_limited":"http";throw e}
  const j=await r.json();const t=j&&j.choices&&j.choices[0]&&j.choices[0].message&&j.choices[0].message.content||"";if(o.onText)o.onText({text:t});return{text:t}}finally{clearTimeout(to)}}
let sp=null;
function get(){if(!sp)sp=(async()=>{if(window.claude&&window.claude.use){try{const s=await window.claude.use("sample");if(s)return s}catch(_){}}return location.protocol.startsWith("http")?free:null})();return sp}
setTimeout(get,0);
function pickJSON(t){const m=String(t).match(/\{[\s\S]*\}/);if(!m)throw new Error("JSON жоқ");return JSON.parse(m[0])}
function flat(d){const o={};for(const k of KEYS)o[k]=null;
 for(const it of (d&&Array.isArray(d.values)?d.values:[])){const k=it&&it.field;if(!KEYS.includes(k))continue;let v=String(it.value??"").trim();
  if(ENUM[k]){if(k==="fc")v=v.toUpperCase();if(ENUM[k].includes(v))o[k]=k==="seis"?+v:v}else{const n=parseFloat(v.replace(",","."));if(isFinite(n)&&n>=0)o[k]=n}}
 o.assumed=Array.isArray(d&&d.assumed)?d.assumed.filter(a=>a&&KEYS.includes(a.field)).map(a=>({field:a.field,why:String(a.why||"")})):[];
 o.summary=typeof(d&&d.summary)==="string"?d.summary:"";return o}
window.UP_AI={
 ready:async()=>!!(await get()),
 async fill(text,onWait){const s=await get();if(!s)throw new Error("no-ai");
  const r=await s(FILL_SYSTEM+'\n\nReturn ONLY one JSON object, no prose, shape: {"values":[{"field":"...","value":"..."}],"assumed":[{"field":"...","why":"..."}],"summary":"..."}.\n\n<description>\n'+text.slice(0,3000)+'\n</description>',s===free?{json:true,onWait}:{modelTier:"quick"});
  return flat(pickJSON(r.text))},
 async chat(msgs,project,onText,kb){const s=await get();if(!s)throw new Error("no-ai");
  const kbt=(kb||[]).slice(0,120).map(e=>"- "+e[1]+": "+e[2]+" ("+e[3]+(e[4]?", "+e[4]:"")+")").join("\n");
  const sys=CHAT_SYSTEM+"\n\nKnowledge base:\n"+kbt+(project&&project.trim()?"\n\n<project_check>\n"+project.slice(0,8000)+"\n</project_check>":"");
  const m=msgs.map(x=>({role:x.role,content:String(x.content)}));m[0]={role:"user",content:"<instructions>\n"+sys+"\n</instructions>\n\n"+m[0].content};
  const r=await s(m,{cache:false,onText:o=>onText&&onText(o.text),...(s===free?{onWait:w=>onText&&onText("⏳ Тегін ЖИ кезегі: "+w+" с күте тұрыңыз…")}:{})});if(!r.text||!r.text.trim())throw new Error("бос");return r.text}
};
})();
