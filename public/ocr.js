/* Сканерленген PDF үшін OCR: tesseract.js (браузерде, тегін), орыс + қазақ тілдері. Тек мәтін қабаты жоқ PDF-те іске қосылады. */
(function(){
let lib=null;
function load(){return lib?Promise.resolve(lib):new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';s.onload=()=>{lib=window.Tesseract;lib?ok(lib):no(new Error('OCR кітапханасы жүктелмеді'))};s.onerror=()=>no(new Error('OCR кітапханасы жүктелмеді (интернетті тексеріңіз)'));document.head.appendChild(s)})}
window.UP_OCR=async function(doc,maxPages,status){const T=await load();const n=Math.min(doc.numPages,maxPages);
 status&&status('OCR: тіл деректері жүктелуде (бір рет, ~10 МБ)…');
 const w=await T.createWorker(['rus','kaz'],1,{logger:m=>{if(m.status==='recognizing text'&&status)status('OCR: мәтін танылуда '+Math.round(m.progress*100)+'%…')}});
 const out=[];
 try{for(let i=1;i<=n;i++){status&&status('OCR: '+i+'/'+n+'-бет…');const pg=await doc.getPage(i);const v0=pg.getViewport({scale:1});const sc=Math.min(3,2200/Math.max(v0.width,v0.height));
   const vp=pg.getViewport({scale:sc});const c=document.createElement('canvas');c.width=vp.width;c.height=vp.height;await pg.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;
   const {data}=await w.recognize(c);String(data.text||'').split('\n').map(l=>l.replace(/\s+/g,' ').trim()).filter(l=>l.length>1).forEach(l=>out.push([i,l]))}}
 finally{await w.terminate()}
 return out};
})();
