// Coordinate del vetro sulla foto 940x1280. Una proiezione condivisa da tastiera,
// testi, sfondo, bordi e aree sensibili. Nessuna correzione per singolo pulsante.
const corners=[[164,419],[684,452],[687,816],[163,826]];
const width=520,height=400;
function projection([[x0,y0],[x1,y1],[x2,y2],[x3,y3]]){
  const u=x1-x2,v=x3-x2,s=y1-y2,t=y3-y2;
  const dx=x0-x1+x2-x3,dy=y0-y1+y2-y3;
  const g=(dx*t-v*dy)/(u*t-v*s),h=(u*dy-dx*s)/(u*t-v*s);
  const a=(x1-x0+g*x1)/width,b=(y1-y0+g*y1)/width;
  const c=(x3-x0+h*x3)/height,d=(y3-y0+h*y3)/height;
  return 'matrix3d('+[a,b,0,g/width,c,d,0,h/height,0,0,1,0,x0,y0,0,1].join(',')+')';
}

export async function accendi(azione,renderer){
  const foto=document.querySelector('#foto'), scena=document.querySelector('#scena');
  const vetro=document.querySelector('#vetro'), box=document.querySelector('#circolo');
  await foto.decode();
  if(foto.naturalWidth!==940||foto.naturalHeight!==1280)throw Error('Riferimento CRT non valido');
  Object.assign(vetro.style,{width:width+'px',height:height+'px',transform:projection(corners)});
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
    const sx=Math.min(w/940,Math.max(h/1280,Math.min(.63,h/530)));
    const sy=Math.max(.596,sx);
    // Raccordi sopra e sotto il mobile. Conserva tutta la larghezza della foto.
    const wall=Math.min(sx*1.14,Math.max(sx,(h-596*sy)/684));
    const counter=Math.min(sx*1.46,Math.max(sx,(h-596*sy-326*wall)/358));
    const room=326*wall+596*sy+358*counter;
    const margin=Math.min(0,(h-room)/2);
    const left=(w-940*sx)/2,top=margin+326*(wall-sy);
    scena.style.transform='translate('+left+'px,'+top+'px) scale('+sx+','+sy+')';
    scena.style.setProperty('--wall',wall/sy);
    scena.style.setProperty('--counter',counter/sy);
    scena.style.setProperty('--cloth',Math.max(0,1+(h-room)/counter)+'px');
    vetro.style.rowGap=(9.8/sy)+'px';
    // Mantiene il rapporto fra larghezza e altezza dei glifi del master.
    const row=(height-3*9.8/sy)/4;
    for(const button of tasti){
      const ink=button.querySelector('svg').viewBox.baseVal;
      const k=Math.min(row*.74/ink.height,width*.90/ink.width);
      const actual=Math.min(row*.74*sy/ink.height,width*.90*sx/ink.width);
      const svg=button.querySelector('svg');
      // La proiezione porta il centro ottico a destra, soprattutto sui testi brevi.
      const ratio=ink.width*actual/(width*sx);
      button.style.setProperty('--optical',vetro.dataset.affine?'0px':(-14*(1-ratio*ratio))+'px');
      svg.style.transform='scale('+actual/(k*sx)+','+actual/(k*sy)+')';
    }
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
  for(const button of tasti){
    const svg=button.querySelector('svg'),ink=svg.querySelector('path').getBBox();
    if(ink.width)svg.setAttribute('viewBox',[ink.x,ink.y,ink.width,ink.height].join(' '));
  }
  adatta();new ResizeObserver(adatta).observe(box);
  // Alcuni renderer 2D di WebKit ignorano la divisione prospettica di matrix3d.
  // Verifica il risultato reale prima di usare la proiezione affine sul vetro.
  const scale=scena.getBoundingClientRect().width/940;
  if(scale>0 && vetro.getBoundingClientRect().width>530*scale){
    vetro.style.transform='matrix(1,.022,0,.974,164,425)';
    vetro.dataset.affine='1';adatta();
  }
  illumina(0);
}
