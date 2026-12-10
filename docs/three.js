import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
const box=document.getElementById('three'),msg=document.getElementById('threemsg');
let R,S,C,grp,theta=0.8,phi=0.95,dist=90,center=new THREE.Vector3(),labels=[];
try{R=new THREE.WebGLRenderer({antialias:true,alpha:false});}catch(e){msg.textContent='Бұл құрылғыда WebGL жоқ — 3D көрсетілмейді. Тексеру нәтижесі әсер етпейді.';window.up3d=null;throw e}
msg.remove();R.setPixelRatio(Math.min(devicePixelRatio,2));R.setClearColor(0x140C2A);box.appendChild(R.domElement);
S=new THREE.Scene();C=new THREE.PerspectiveCamera(45,1,0.5,2000);
S.add(new THREE.HemisphereLight(0xE9E3FF,0x1C1236,1.1));const sun=new THREE.DirectionalLight(0xffffff,1.4);sun.position.set(60,120,40);S.add(sun);
const mat=(c,o=1)=>new THREE.MeshStandardMaterial({color:c,roughness:.75,metalness:.05,transparent:o<1,opacity:o});
function label(text,color){const d=document.createElement('div');d.className='lbl';d.textContent=text;d.style.border='1px solid '+color;d.style.color='#F8FAFC';box.appendChild(d);return d}
function size(){const w=box.clientWidth,h=box.clientHeight;R.setSize(w,h,false);C.aspect=w/h;C.updateProjectionMatrix()}
function cam(){C.position.set(center.x+dist*Math.sin(phi)*Math.cos(theta),center.y+dist*Math.cos(phi),center.z+dist*Math.sin(phi)*Math.sin(theta));C.lookAt(center);draw()}
function draw(){R.render(S,C);const w=box.clientWidth,h=box.clientHeight;
 for(const l of labels){const v=l.p.clone().project(C);const vis=v.z<1&&v.z>-1;l.el.style.display=vis?'block':'none';l.el.style.left=((v.x+1)/2*w-l.el.offsetWidth/2)+'px';l.el.style.top=((1-v.y)/2*h-12)+'px'}}
window.up3d=p=>{if(grp)S.remove(grp);labels.forEach(l=>l.el.remove());labels=[];grp=new THREE.Group();S.add(grp);
 const side=Math.sqrt(Math.max(20,p.foot||400)),H=Math.max(3,p.st*p.fh),gap=Math.max(0.5,p.dist||0.5),lane=Math.max(0.3,p.lane||0.3),wall=Math.max(0.3,p.wall||0.3);
 const ground=new THREE.Mesh(new THREE.PlaneGeometry(side*4+gap*2+60,side*3+60),mat(0x241446));ground.rotation.x=-Math.PI/2;grp.add(ground);
 const b=new THREE.Mesh(new THREE.BoxGeometry(side,H,side),mat(0x7C3AED));b.position.set(0,H/2,0);grp.add(b);
 const edges=new THREE.LineSegments(new THREE.EdgesGeometry(b.geometry),new THREE.LineBasicMaterial({color:0xC4B5FD}));edges.position.copy(b.position);grp.add(edges);
 for(let i=1;i<p.st;i++){const fl=new THREE.Mesh(new THREE.BoxGeometry(side+.15,.12,side+.15),mat(0xA78BFA));fl.position.set(0,i*p.fh,0);grp.add(fl)}
 const nH=Math.max(3,H*0.75),n=new THREE.Mesh(new THREE.BoxGeometry(side,nH,side),mat(0x4C1D95,.85));n.position.set(side+gap,nH/2,0);grp.add(n);
 const l=new THREE.Mesh(new THREE.BoxGeometry(side*2+gap,.05,lane),mat(0xEF4444,.85));l.position.set((side+gap)/2,.03,side/2+wall+lane/2);grp.add(l);
 const dl=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(side/2,1,0),new THREE.Vector3(side/2+gap,1,0)]),new THREE.LineBasicMaterial({color:0xFCA5A5}));grp.add(dl);
 labels.push({el:label(`H = ${H.toFixed(1)} м · ${p.st} қабат`,'#A78BFA'),p:new THREE.Vector3(0,H+2,0)});
 labels.push({el:label(`арақашықтық ${gap} м`,'#FCA5A5'),p:new THREE.Vector3(side/2+gap/2,2,0)});
 labels.push({el:label(`өрт жолы ${lane} м, қабырғадан ${wall} м`,'#EF4444'),p:new THREE.Vector3((side+gap)/2,1,side/2+wall+lane/2)});
 labels.push({el:label('көрші ғимарат','#7C3AED'),p:new THREE.Vector3(side+gap,nH+2,0)});
 center.set((side+gap)/2,H/3,side/4);dist=Math.max(60,(side*2+gap+H)*1.25);size();cam()};
let drag=null;
box.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};box.setPointerCapture(e.pointerId)});
box.addEventListener('pointermove',e=>{if(!drag)return;theta+=(e.clientX-drag.x)*0.01;phi=Math.min(1.45,Math.max(0.25,phi-(e.clientY-drag.y)*0.01));drag={x:e.clientX,y:e.clientY};cam()});
box.addEventListener('pointerup',()=>drag=null);box.addEventListener('pointercancel',()=>drag=null);
box.addEventListener('wheel',e=>{e.preventDefault();dist=Math.min(600,Math.max(20,dist*(e.deltaY>0?1.1:0.9)));cam()},{passive:false});
new ResizeObserver(()=>{size();draw()}).observe(box);
const ev=new Event('change');document.getElementById('st').dispatchEvent(ev);
