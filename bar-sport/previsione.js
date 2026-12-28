"use strict";
// Il postMessage del browser consegna copie private di bocce e birilli.
// In tutte le modalità giocabili il tavolo usa il ramo multiplo del motore.
self.window=self;
importScripts("../pool-physics-adapter.js","../boccette-multi-browser.js","../engine-multi-browser.js");

// Osserva la posizione all'istante degli urti, inclusi quelli multipli nello
// stesso passo. La posizione di fine frame non basta per disegnare la tangente.
// L'osservatore vive soltanto nel worker e non cambia alcun integratore.
const simula=BoccetteMultiModule.simulateMulti;
let suMoto;
BoccetteMultiModule.simulateMulti=function(balls,pins,table,dt,options){
  const originale=options.onMotion;
  options.onMotion=(b,from,to,t,duration)=>{
    originale(b,from,to,t,duration);
    suMoto(b,t+duration);
  };
  return simula(balls,pins,table,dt,options);
};
const punto=b=>({x:b.x,y:b.y});
function* prevedi(s){
  const {balls,pins,ballId,angle,speed,sideSpin,rollSpinFactor,elevation,pockets,dt,level}=s;
  const shot=balls.find(b=>b.id===ballId);
  if(!shot?.inPlay||shot.burned||!['easy','medium'].includes(level)||
    ![angle,speed,sideSpin,rollSpinFactor,elevation,dt].every(Number.isFinite)||
    speed<=0||Math.abs(angle)>90||dt!==1/120)throw Error('Parametri non validi');
  const table={widthM:1.27,lengthM:2.54,pockets};
  const motore=makeMultiPreviewEngine(()=>true,()=>table);
  const a=angle*Math.PI/180;
  const dir=s.direction||{x:Math.sin(a),y:Math.cos(a)};
  const v=speed*Math.cos(elevation*Math.PI/180);
  shot.vx=dir.x*v;shot.vy=dir.y*v;shot.thrown=true;
  motore.reset(balls,pins);
  if(!motore.launch(ballId,shot.vx,shot.vy,sideSpin,rollSpinFactor,elevation))throw Error('Lancio rifiutato');
  const points=[punto(shot)],impacts=[];
  // Riutilizza la memoria dei sottopassi. Un evento può avvenire a t=0.
  const tempi=[],xs=[],ys=[];
  let n=0,vincolo=0;
  suMoto=(b,t)=>{
    if(b!==shot)return;
    tempi[n]=t;xs[n]=b.x;ys[n++]=b.y;
  };
  // Riduzione solo grafica dei segmenti rettilinei. Conserva ogni impatto.
  function appendi(p,urto){
    const j=points.length-1,b=points[j];
    if(p.x!==b.x||p.y!==b.y){
      let sostituisci=false;
      if(j>vincolo){
        const a=points[j-1],dx=b.x-a.x,dy=b.y-a.y,ex=p.x-b.x,ey=p.y-b.y;
        sostituisci=dx*ex+dy*ey>0&&Math.abs(dx*ey-dy*ex)<1e-14;
      }
      if(sostituisci)points[j]=p;
      else points.push(p);
    }
    if(urto){
      vincolo=points.length-1;
      const prima=impacts.at(-1);
      if(!prima||Math.hypot(prima.x-p.x,prima.y-p.y)>1e-7)impacts.push(p);
    }
  }
  let deadline=performance.now()+9,ultimoInvio=0;
  // Anteprima progressiva di soli tratti già risolti. Nessun arresto inventato.
  function parziale(){
    if(!s.stream||points.length<2)return;
    const now=performance.now();
    if(ultimoInvio&&now-ultimoInvio<55)return;
    ultimoInvio=now;
    self.postMessage({id:s.id,points,impacts,stop:null,partial:true});
  }
  const ultimiBirilli=new Map();
  while(motore.getCurrentTime()<40){
    if(performance.now()>deadline){
      parziale();yield;
      deadline=performance.now()+12;
    }
    const inizio=motore.getCurrentTime();
    n=0;suMoto(shot,0);
    motore.step(dt);
    for(const ev of motore.getRecentEvents()){
      if(ev.type==='rail_contact'&&ev.objectId===ballId||
         ev.type==='collision'&&(ev.aId===ballId||ev.bId===ballId)){
        let k=0;
        while(k+1<n&&inizio+tempi[k]<ev.timeSeconds-1e-12)k++;
        // Un appoggio sullo stesso birillo può durare migliaia di sottopassi.
        // Mantieni il tracciato, segna soltanto l'inizio di ciascun contatto.
        const pin=ev.aKind==='birillo'?ev.aId:ev.bKind==='birillo'?ev.bId:null;
        const ripetuto=pin&&ev.timeSeconds-ultimiBirilli.get(pin)<=dt;
        if(pin)ultimiBirilli.set(pin,ev.timeSeconds);
        appendi({x:xs[k],y:ys[k]},!ripetuto);
        if(level==='medium')return {points,impacts,stop:null};
      }
    }
    const p=punto(shot);
    appendi(p,false);
    if(!ultimoInvio&&inizio>=.09)parziale();
    if(!shot.inPlay)return {points,impacts,stop:null};
    if(motore.isSettled())return {points,impacts,stop:p};
  }
  throw Error('Simulazione non conclusa');
}
// Una sola simulazione in corso, sostituibile tra due lotti di passi fisici.
let lavoro;
const canale=new MessageChannel();
function avanza(){
  if(!lavoro)return;
  const {id,iter,t}=lavoro;
  try{
    const passo=iter.next();
    if(!passo.done){canale.port2.postMessage(0);return;}
    self.postMessage({...passo.value,id,ms:performance.now()-t});
  }catch(e){
    self.postMessage({id,points:[],impacts:[],stop:null,error:e.message,ms:performance.now()-t});
  }
  suMoto=null;lavoro=null;
}
canale.port1.onmessage=avanza;
self.onmessage=({data})=>{
  const occupato=!!lavoro;
  suMoto=null;
  lavoro=data.cancel?null:{id:data.id,iter:prevedi(data),t:performance.now()};
  if(!occupato&&lavoro)avanza();
};
