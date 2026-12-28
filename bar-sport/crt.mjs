// Coordinate del vetro sulla foto 940x1280. Una proiezione condivisa da tastiera,
// testi, sfondo, bordi e aree sensibili. Nessuna correzione per singolo pulsante.
const corners=[[165,409],[683,439],[687,817],[163,829]];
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
    // In verticale si privilegia la zona utile fra insegna e buca in primo piano.
    const sy=Math.max(.585,h/1280);
    const sx=Math.min(sy,w/696);
    const top=Math.max(h-1280*sy,Math.min(0,Math.max(h/2-620*sy,h>500?-64*sy:-Infinity)));
    const left=w>=940*sx?(w-940*sx)/2:Math.max(w-940*sx,Math.min(0,w/2-414*sx));
    scena.style.transform='translate('+left+'px,'+top+'px) scale('+sx+','+sy+')';
    vetro.style.rowGap=(9.8/sy)+'px';
  }
  // Il click di compatibilità può raggiungere la pagina appena comparsa sotto il dito.
  // Non filtrare il tocco successivo, neppure se avviene subito.
  let consumaClick=false;
  window.addEventListener('pointerdown',()=>{consumaClick=false;},true);
  window.addEventListener('click',e=>{
    if(!consumaClick||e.detail===0)return;
    consumaClick=false;e.stopImmediatePropagation();e.preventDefault();
  },true);
  const scegli=i=>{attivo=-1;illumina(-1);azione(i);};
  const dentro=e=>document.elementFromPoint(e.clientX,e.clientY)===tasti[press?.i];
  vetro.addEventListener('pointerdown',e=>{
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
  adatta();new ResizeObserver(adatta).observe(box);vetro.hidden=false;
  // Alcuni renderer 2D di WebKit ignorano la divisione prospettica di matrix3d.
  // Verifica il risultato reale prima di usare la proiezione affine sul vetro.
  const scale=scena.getBoundingClientRect().width/940;
  if(scale>0 && vetro.getBoundingClientRect().width>530*scale){
    vetro.style.transform='matrix(1,.018,0,.9675,165,427)';
  }
  illumina(0);
}
