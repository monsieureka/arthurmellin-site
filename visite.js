(()=>{
const s=document.getElementById('s'),m=document.getElementById('m'),$=i=>document.getElementById(i);
const OEUVRES=JSON.parse(document.getElementById('oeuvres').textContent);
const PAS=330,DEP=700,pos=[],portes=[];
let fond=DEP;
OEUVRES.forEach((o,i)=>{if(!i||o[4]!==OEUVRES[i-1][4]){if(i)fond+=320;portes.push([fond-230,o[4]])}pos.push(fond);fond+=PAS});
const MAX=pos[pos.length-1],FIN=MAX+650;
const SALLE=OEUVRES.findIndex(o=>o[4]===$('ton').dataset.nb);
const proche=d=>pos.reduce((m,p,i)=>Math.abs(p-d)<Math.abs(pos[m]-d)?i:m,0);
const calme=matchMedia('(prefers-reduced-motion: reduce)').matches;
const el=(c,t,d=m)=>{const e=document.createElement('div');e.className=c;e.style.transform=t;d.append(e);return e};
const segs=[];
for(let k=0;k*400<FIN;k++){const z=-k*400-200;segs.push([z,[el('mur',`translate3d(-350px,0,${z}px) rotateY(90deg)`),el('mur',`translate3d(350px,0,${z}px) rotateY(-90deg)`),el('sol',`translate3d(0,258px,${z}px) rotateX(90deg)`),el('plafond',`translate3d(0,-258px,${z}px) rotateX(-90deg)`)]])}
const bout=el('fin',`translate3d(0,0,${-Math.ceil(FIN/400)*400}px)`);bout.append('ARTHUR MELLIN',Object.assign(document.createElement('a'),{href:m.dataset.devis,textContent:m.dataset.cta}));
const arches=portes.map(([d,nom])=>{const z=-d,n=[el('linteau',`translate3d(0,-214px,${z}px)`),el('pilier',`translate3d(-318px,0,${z}px)`),el('pilier',`translate3d(318px,0,${z}px)`)];n[0].textContent=nom;return{z,n}});
const oeuvres=OEUVRES.map(([src,lien,titre,r],i)=>{
  const cote=i%2?1:-1,z=-pos[i],w=r>=1?Math.min(300,230*r):250*r,h=w/r;
  const e=el('o',`translate3d(${cote*346}px,-12px,${z}px) rotateY(${-cote*90}deg)`);
  const pose3d=e.style.transform;e.style.setProperty('--w',w+40+'px');e.style.setProperty('--h',h+40+'px');
  const pose=(c,x,y,dz=0)=>{const n=el(c,`translate3d(${cote*x}px,${y}px,${z+dz}px) rotateY(${-cote*90}deg)`);return n};
  const halo=pose('halo',348,0);const cartel=pose('cartel',346,34,-cote*((w+40)/2+52));cartel.append(Object.assign(document.createElement('b'),{textContent:titre}),document.createElement('br'),'Arthur Mellin');
  const reflet=pose('reflet',346,528);reflet.style.setProperty('--w',w+40+'px');reflet.style.setProperty('--h',h+40+'px');const image=(d,alt)=>{const n=new Image();n.alt=alt;n.dataset.src=src;d.append(n);return n};const im2=image(reflet,'');
  const im1=image(e,titre);e.dataset.i=i;return{lien,titre,src,pose3d,net:0,im1,images:[im1,im2],cote,z,w:w+40,h:h+40,e,tout:[e,halo,cartel,reflet]}});
let P=1,but={x:0,z:0,yaw:0},cam={x:0,z:0,yaw:0},choisi=null,marche=0,regard=0;
const taille=()=>{P=Math.max(innerWidth*.55,innerHeight*.6);s.style.perspective=P+'px';if(choisi!==null)approche(choisi)};
function nettete(i,n){const o=oeuvres[i];if(!o||o.net>=n)return;o.net=n;
  const url=o.src.replace('/thumb/','/img/').replace('.jpg',n>1||o.src.includes('/M')?'.jpg':'-1000.jpg'),g=new Image();
  g.onload=()=>{if(o.net===n){o.im1.src=url;delete o.im1.dataset.src}};g.src=url}
// seule l’œuvre regardée est dessinée trois fois plus grande puis réduite : nette sans saturer la mémoire graphique
let grande=null;
function grandir(o){if(grande===o)return;for(const [x,k] of [[grande,1],[o,3]]){if(!x)continue;
  x.e.style.setProperty('--k',k);x.e.style.setProperty('--w',k*x.w+'px');x.e.style.setProperty('--h',k*x.h+'px');x.e.style.transform=x.pose3d+(k>1?` scale(${1/k})`:'')}grande=o}
function approche(i){const o=oeuvres[i];choisi=i;grandir(o);nettete(i,2);nettete(i+1,1);nettete(i-1,1);
  const d=Math.max(o.w*P/(innerWidth*.86),o.h*P/(innerHeight*.66));
  but={x:o.cote*(346-d),z:o.z,yaw:o.cote*90};$('t').textContent=o.titre;libelle(i);$('ret').hidden=$('voir').hidden=false}
let guide=null;
function arret(){if(!guide)return;clearInterval(guide);guide=null;$('gui').textContent=$('gui').dataset.go}
$('gui').onclick=()=>{if(guide)return arret();let i=choisi===null?proche(marche+380):choisi;approche(i);
  guide=setInterval(()=>approche((choisi===null?0:choisi+1)%oeuvres.length),4800);$('gui').textContent=$('gui').dataset.stop};
for(const t of ['wheel','keydown','pointerdown'])addEventListener(t,e=>{if(e.target.id!=='gui')arret()},{passive:true});
const libelle=i=>$('ton').textContent=i<SALLE?$('ton').dataset.nb:$('ton').dataset.couleur;
// passe d’une salle à l’autre sans traverser toute l’allée
$('ton').onclick=()=>{const nb=(choisi===null?proche(marche+380):choisi)<SALLE;arret();sortir();marche=nb?pos[SALLE]-700:0;avance(0);cam={x:0,z:nb?but.z+300:0,yaw:0}};
function sortir(){if(choisi===null)return;marche=-oeuvres[choisi].z-380;choisi=null;grandir(null);$('ret').hidden=$('voir').hidden=true;avance(0)}
function avance(d){marche=Math.min(MAX,Math.max(0,marche+d));if(choisi===null)but={x:0,z:-marche,yaw:0};
  const i=proche(marche+380);for(const n of [i-1,i,i+1,i+2])nettete(n,1);if(choisi===null){$('t').textContent=oeuvres[i]?oeuvres[i].titre:'';libelle(i)}}
function voisin(d){if(choisi===null)avance(pos[Math.min(pos.length-1,Math.max(0,proche(marche+380)+d))]-380-marche);else approche((choisi+d+oeuvres.length)%oeuvres.length)}
$('av').onclick=()=>voisin(1);$('rec').onclick=()=>voisin(-1);$('ret').onclick=sortir;
$('voir').onclick=()=>location.assign(oeuvres[choisi].lien);
addEventListener('wheel',e=>{if(choisi!==null){if(Math.abs(e.deltaY)>30)sortir();return}avance(e.deltaY*1.3)},{passive:true});
addEventListener('keydown',e=>{if(e.key==='Escape')sortir();if(['ArrowUp','ArrowRight'].includes(e.key))voisin(1);if(['ArrowDown','ArrowLeft'].includes(e.key))voisin(-1)});
let appui=null;
s.onpointerdown=e=>appui={x:e.clientX,y:e.clientY,dy:e.clientY,n:0,cible:e.target.closest('.o')};
s.onpointermove=e=>{regard=(e.clientX/innerWidth-.5)*16;if(appui){const d=e.clientY-appui.dy;appui.dy=e.clientY;appui.n+=Math.abs(d);if(choisi===null&&appui.n>8)avance(d*3)}};
s.onpointerup=()=>{if(appui&&appui.n<9){if(appui.cible)approche(+appui.cible.dataset.i);else sortir()}appui=null};
let t0=performance.now(),avant='';
const voit=(n,v)=>{if(n.v!==v){n.v=v;n.style.visibility=v?'':'hidden'}};
function image(t){const k=calme?1:1-Math.exp(-(t-t0)/230);t0=t;
  for(const a of ['x','z','yaw'])cam[a]+=(but[a]-cam[a])*k;
  const yaw=cam.yaw+(choisi===null&&!calme?regard:0);
  const tr=`translateZ(${P}px) rotateY(${yaw.toFixed(2)}deg) translate3d(${(-cam.x).toFixed(1)}px,0,${(-cam.z).toFixed(1)}px)`;
  if(tr!==avant){avant=m.style.transform=tr;
  for(const o of oeuvres)if(o.z>cam.z-2600&&o.z<cam.z+400&&o.images[0].dataset.src){for(const n of o.images){n.src=n.dataset.src;delete n.dataset.src}}
  for(const [z,es] of segs){const v=z<cam.z+420&&z>cam.z-6000;for(const e of es)voit(e,v)}
  for(const o of oeuvres){const v=o.z<cam.z+60&&o.z>cam.z-6000;for(const n of o.tout)voit(n,v)}
  for(const a of arches){const v=a.z<cam.z&&a.z>cam.z-6000&&choisi===null;for(const n of a.n)voit(n,v)}}
  requestAnimationFrame(image)}
addEventListener('resize',taille);taille();avance(0);
const vise=oeuvres.findIndex(o=>location.hash&&o.lien.includes('photo-'+location.hash.slice(1)+'.'));
if(vise>=0){marche=pos[vise]-380;approche(vise)}requestAnimationFrame(image);
})();
