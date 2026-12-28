import {disegno} from './v03.mjs';

// Vetro in coordinate della foto. La stessa proiezione bilineare si applica
// ai quattro bordi di ogni fascia e a tutti i tratti del master Teletext.
// Le coordinate restano nel piano 2D anche nei renderer WebKit senza 3D.
const width=520;
function proietta(button,nome,i){
  const gap=15,alto=432,basso=820,altoDx=462,bassoDx=809;
  const h=(basso-alto-3*gap)/4,hDx=(bassoDx-altoDx-3*gap)/4;
  const l=alto+i*(h+gap),r=altoDx+i*(hDx+gap);
  const top=Math.min(l,r),height=Math.max(l+h,r+hDx)-top;
  const y=(x,v)=>(1-x/width)*(l+h*v)+x/width*(r+hDx*v)-top;
  const bordo=(x,v)=>x+'px '+y(x,v)+'px';
  Object.assign(button.style,{top:(top-420)+'px',height:height+'px',
    clipPath:'polygon('+[bordo(0,0),bordo(width,0),bordo(width,1),bordo(0,1)].join(',')+')'});
  const svg=button.querySelector('svg'),path=svg.querySelector('path');
  const ink=path.getBBox();
  const k=Math.min(.76*(h+hDx)/2/ink.height,width*.90/ink.width);
  function punto(a,b){
    const x=width/2+(a-ink.x-ink.width/2)*k;
    const v=.5+(b-ink.y-ink.height/2)*k*2/(h+hDx);
    return x.toFixed(3)+' '+y(x,v).toFixed(3);
  }
  const forma=(a,b,w,v)=>'M'+punto(a,b)+'L'+punto(a+w,b)+'L'+punto(a+w,b+v)+'L'+punto(a,b+v)+'Z';
  path.setAttribute('d',disegno(nome,'double',forma).d);
  svg.setAttribute('viewBox','0 0 '+width+' '+height);
  svg.setAttribute('preserveAspectRatio','none');
}

export async function accendi(azione,renderer){
  const foto=document.querySelector('#foto'), scena=document.querySelector('#scena');
  const vetro=document.querySelector('#vetro'), box=document.querySelector('#circolo');
  await foto.decode();
  if(foto.naturalWidth!==940||foto.naturalHeight!==1280)throw Error('Riferimento CRT non valido');
  vetro.dataset.source='V03';
  const tasti=['GIOCA','IMPOSTAZIONI','REGOLAMENTO','ESCI'].map((nome,i)=>{
    const b=document.createElement('button');
    b.type='button';b.setAttribute('aria-label',nome);
    renderer(b,nome,'double');
    vetro.append(b);
    return b;
  });
  let attivo=0,press=null;
  function illumina(index){tasti.forEach((b,i)=>b.toggleAttribute('data-lit',index===i));}
  function annulla(){
    const prima=press;press=null;
    if(prima&&vetro.hasPointerCapture(prima.id))vetro.releasePointerCapture(prima.id);
    illumina(attivo);
  }
  function adatta(){
    const w=box.clientWidth,h=box.clientHeight;
    if(!w||!h)return;
    annulla();
    // La fotografia non viene né tagliata né stirata per riempire il display.
    const scale=Math.min(w/940,h/1280);
    const left=(w-940*scale)/2,top=(h-1280*scale)/2;
    scena.style.transform='translate('+left+'px,'+top+'px) scale('+scale+')';
    scena.style.setProperty('--extra',top/scale+'px');
  }
  // Il click di compatibilità può raggiungere la pagina appena comparsa sotto il dito.
  // Non filtrare il tocco successivo, neppure se avviene subito.
  let consumaClick=false;
  window.addEventListener('pointerdown',()=>{consumaClick=false;},true);
  window.addEventListener('click',e=>{
    if(!consumaClick||e.detail===0)return;
    consumaClick=false;e.stopImmediatePropagation();e.preventDefault();
  },true);
  let ingresso=null;
  const scegli=i=>{
    if(ingresso)return;
    attivo=-1;
    if(i===3||matchMedia('(prefers-reduced-motion: reduce)').matches||!box.animate){
      illumina(-1);azione(i);return;
    }
    illumina(i);
    const r=vetro.getBoundingClientRect(),w=box.clientWidth,h=box.clientHeight;
    const x=w/2-r.left-r.width/2,y=h/2-r.top-r.height/2;
    const zoom=Math.max(w/r.width,h/r.height)*1.12;
    // La finestra successiva resta inattiva finché l'ingresso non è terminato.
    const anim=box.animate([
      {transform:'none',opacity:1},
      {transform:'scale(1.13) translate('+x*.32+'px,'+y*.32+'px)',offset:.32,opacity:1},
      {transform:'scale('+Math.min(zoom,1.9)+') translate('+x*.82+'px,'+y*.82+'px)',offset:.69,opacity:.84},
      {transform:'scale('+zoom+') translate('+x+'px,'+y+'px)',opacity:0}
    ],{duration:285,easing:'cubic-bezier(.36,.02,.22,1)',fill:'forwards'});
    ingresso=anim;
    anim.onfinish=()=>{
      if(ingresso!==anim)return;
      ingresso=null;anim.cancel();illumina(-1);azione(i);
      document.querySelector('#pagina').animate([{opacity:0},{opacity:1}],{duration:115,easing:'ease-out'});
    };
  };
  function interrompi(){
    if(!ingresso)return;
    ingresso.cancel();ingresso=null;illumina(-1);
  }
  window.addEventListener('pagehide',interrompi);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)interrompi();});
  const dentro=e=>document.elementFromPoint(e.clientX,e.clientY)===tasti[press?.i];
  vetro.addEventListener('pointerdown',e=>{
    if(ingresso)return;
    if(press||!e.isPrimary||e.button!==0){annulla();return;}
    const i=tasti.indexOf(e.target);
    if(i<0)return;
    e.preventDefault();press={id:e.pointerId,i};vetro.setPointerCapture(e.pointerId);illumina(i);
  });
  vetro.addEventListener('pointermove',e=>{
    if(press?.id===e.pointerId&&(!dentro(e)||e.getCoalescedEvents?.().some(p=>!dentro(p))))annulla();
  });
  vetro.addEventListener('pointerup',e=>{
    if(press?.id!==e.pointerId)return;
    consumaClick=true;const i=press.i,ok=dentro(e);annulla();if(ok)scegli(i);
  });
  for(const name of ['pointercancel','lostpointercapture'])vetro.addEventListener(name,e=>{
    if(press?.id===e.pointerId)annulla();
  });
  window.addEventListener('blur',annulla);
  window.addEventListener('pagehide',annulla);
  document.addEventListener('visibilitychange',annulla);
  vetro.addEventListener('contextmenu',e=>e.preventDefault());
  vetro.addEventListener('click',e=>{
    const i=tasti.indexOf(e.target);
    if(e.detail===0&&i!==-1&&!press)scegli(i);
  });
  vetro.addEventListener('focusin',e=>{if(!press)illumina(tasti.indexOf(e.target));});
  vetro.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();tasti[(tasti.indexOf(e.target)+(e.key==='ArrowDown'?1:3))%4].focus();
    }
  });
  vetro.hidden=false;
  tasti.forEach((b,i)=>proietta(b,b.getAttribute('aria-label'),i));
  adatta();new ResizeObserver(adatta).observe(box);
  illumina(0);
}
