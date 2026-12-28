import tavole from './v03-dati.mjs';

// Le tre varianti condividono la metrica dello Studio con correzione a zero.
// Si ritaglia solo il margine esterno della tavola di prova.
const namespace='http://www.w3.org/2000/svg';
const normalizza=s=>s.normalize('NFC').replace(/[’‘]/g,"'").replace(/[–—]/g,'-').replace(/·/g,'/');
const tabella=stile=>stile==='mosaic'?tavole.Mosaic:tavole.Regular;
export function compatibile(s,stile='regular'){
  const g=tabella(stile);
  return [...normalizza(s)].every(c=>c===' '||Object.hasOwn(g,c));
}
const rettangolo=(x,y,w,h)=>'M'+x+' '+y+'h'+w+'v'+h+'h-'+w+'Z';
export function disegno(s,stile,forma=rettangolo){
  const g=tabella(stile),h=stile==='double'?2:1;
  let x=0,gap=0,alto=stile==='mosaic'?-7:-9,basso=0,d='';
  for(const c of normalizza(s)){
    gap=stile==='mosaic' ? .8 : /^[a-zàèéìòù]$/.test(c)?8/7:2;
    if(c===' '){x+=4+gap;continue;}
    const lettera=g[c];
    if(!lettera)throw new RangeError('Carattere V03 assente');
    for(const [a,b,w,v] of lettera.r){
      alto=Math.min(alto,b);basso=Math.max(basso,b+v);
      d+=forma(x+a,b*h,w,v*h);
    }
    x+=lettera.w+gap;
  }
  return {d,x:Math.max(1,x-gap),y:alto*h,altezza:(basso-alto)*h};
}
function vettore(s,stile,scala){
  const {x,y,altezza,d}=disegno(s,stile);
  const svg=document.createElementNS(namespace,'svg');
  svg.setAttribute('viewBox','0 '+y+' '+x+' '+altezza);
  svg.setAttribute('width',x*scala);
  svg.setAttribute('height',altezza*scala);
  svg.setAttribute('shape-rendering','crispEdges');
  const path=document.createElementNS(namespace,'path');
  path.setAttribute('fill','currentColor');
  path.setAttribute('d',d);
  svg.append(path);
  return svg;
}
export function render(host,testo,stile='regular'){
  const doc=host.ownerDocument;
  const copia=doc.createElement('span');
  copia.className='tt-lettura';
  copia.textContent=testo;
  const fascia=doc.createElement('span');
  fascia.className='tt '+stile;
  fascia.setAttribute('aria-hidden','true');
  if(!compatibile(testo,stile)){
    // Indica esplicitamente un carattere assente, senza introdurre glifi estranei.
    fascia.dataset.incompleto='';
    testo=[...normalizza(testo)].map(c=>compatibile(c,stile)?c:'?').join('');
  }
  if(stile==='regular'){
    // 2 px per unità. Ogni parola conserva identica linea di base e spazio nativo.
    for(const parola of testo.split(/ +/).filter(Boolean)){
      const svg=vettore(parola,stile,2);
      const box=svg.viewBox.baseVal;
      svg.style.marginTop=(12+box.y)*2+'px';
      svg.style.marginRight=(/[a-zàèéìòù]$/.test(parola)?8/7:2)*2+'px';
      fascia.append(svg);
    }
  }else fascia.append(vettore(testo,stile,stile==='mosaic'?4:2));
  host.replaceChildren(copia,fascia);
}
