(()=>{
const calme=matchMedia('(prefers-reduced-motion: reduce)').matches,en=document.documentElement.lang==='en';
const visite=document.body.classList.contains('p-visite');

// brume : quelques nappes floues, peintes en petit puis agrandies (coût faible)
function brume(hote,force){
  const c=document.createElement('canvas');c.className='brume';c.setAttribute('aria-hidden','true');c.width=320;c.height=180;hote.append(c);
  const x=c.getContext('2d'),n=[...Array(9)].map((_,i)=>({x:Math.random()*320,y:105+Math.random()*75,r:45+Math.random()*70,v:(i%2?1:-1)*(.04+Math.random()*.09)}));
  let vu=true;new IntersectionObserver(e=>vu=e[0].isIntersecting).observe(c);
  (function peindre(){
    if(vu&&!document.hidden){x.clearRect(0,0,320,180);
      for(const p of n){p.x=(p.x+p.v+460)%460;const g=x.createRadialGradient(p.x-70,p.y,0,p.x-70,p.y,p.r);
        g.addColorStop(0,`rgba(205,212,232,${force})`);g.addColorStop(1,'rgba(205,212,232,0)');x.fillStyle=g;x.fillRect(0,0,320,180)}}
    if(!calme)requestAnimationFrame(peindre)})();
}
const hero=document.querySelector('.hero');
if(hero&&!document.body.classList.contains('p-accueil'))brume(hero,.11);
if(visite)return;

const cibles=document.querySelectorAll('main section:not(.hero) h2, main section .lead, .grid>a, .places>a');
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('vu');io.unobserve(e.target)}}),{rootMargin:'0px 0px -6% 0px'});
cibles.forEach(el=>{if(el.getBoundingClientRect().top>innerHeight){el.classList.add('rv');io.observe(el)}});

// aimant à devis : un rappel discret après le premier écran
const lien=document.querySelector('a.quote');
if(lien&&!document.body.classList.contains('p-devis')){
  let d=document.querySelector('.dock');
  if(!d){d=document.createElement('div');d.className='dock';d.innerHTML='<a class="cta"></a>';document.body.append(d);d.firstChild.href=lien.href}
  d.classList.add('aura');const a=d.querySelector('a');a.textContent=en?'Request a quote':'Demander un devis';
  const s=document.createElement('span');s.textContent=en?'Print or framed, total price before you commit':'Tirage ou encadré, prix total avant tout engagement';d.prepend(s);
  const mur=document.querySelector('.accrochage');
  const bandes=[...document.querySelectorAll('.band .cta')];
  const libre=()=>{if(bandes.some(b=>{const r=b.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0}))return false;if(!mur)return true;const r=mur.getBoundingClientRect();return r.top>innerHeight*.7||r.bottom<innerHeight*.6};
  const voir=()=>d.classList.toggle('vu',libre()&&scrollY>innerHeight*.6&&innerHeight+scrollY<document.body.scrollHeight-260);
  addEventListener('scroll',voir,{passive:true});voir();
}
if(HTMLScriptElement.supports?.('speculationrules')){const r=document.createElement('script');r.type='speculationrules';
  r.textContent=JSON.stringify({prefetch:[{where:{href_matches:'/*'},eagerness:'moderate'}]});document.head.append(r)}
})();
