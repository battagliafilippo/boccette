// Il salvataggio contiene dati del turno, mai specifiche fisiche, HTML o timer.
const lati=['self','opponent'];
const nomiBirilli=['Rosso centrale','Bianco alto','Bianco basso','Bianco sinistro','Bianco destro'];
const buche=['high-left','high-right','low-left','low-right','side-left','side-right'];
const verifica=ok=>{if(!ok)throw new RangeError('Turno non ripristinabile');};
const tra=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
const quota=(n,max=4)=>Number.isInteger(n)&&tra(n,0,max);
const flag=v=>{verifica(typeof v==='boolean');return v;};
const posizione=({x,y})=>{verifica(tra(x,-.1,1.37)&&tra(y,-.1,2.64));return {x,y};};

export function validaTurno(t,acchita,coppie){
  const {phase,turn,active,initial,reply,opening,previous,elevation}=t;
  const iniziale=phase==='initial_bocciata',lato=acchita==='player-self'?'self':'opponent';
  const fallo2=phase==='acchito_fault_choice',fallo3=phase==='initial_bocciata_fault_choice';
  const scelta=fallo2||fallo3,prima=iniziale||scelta;
  let decision;
  if(scelta){
    const {tipo,penitenza}=t.decision;
    verifica(fallo2?tipo==='2':['3.F','3.H'].includes(tipo));
    verifica(['high','low','center-high','center-low','buca'].includes(penitenza));
    verifica(active===null&&opening===null&&turn===previous);
    verifica(fallo2?turn===lato&&!initial&&!reply&&!t.risposta:initial>0&&(turn===lato)!==t.risposta);
    decision={tipo,penitenza};
  }else verifica(!Object.hasOwn(t,'decision'));
  verifica(t.versione===1&&(prima||phase==='ordinary_play')&&lati.includes(turn)&&lati.includes(previous));
  verifica(quota(initial)&&quota(reply)&&quota(elevation,iniziale||fallo3?45:12));
  const risposta=flag(t.risposta);
  verifica(!risposta||iniziale||fallo3);
  if(iniziale)verifica((turn===lato)!==risposta);
  const remaining={},counts={};
  for(const l of lati){
    const n=t.remaining[l],consumo=l===lato?initial:reply;
    verifica(quota(n)&&(prima?n===4:n+consumo<=4));
    remaining[l]=n;
    if(coppie){
      const a=t.counts[l][l+'-1'],b=t.counts[l][l+'-2'];
      verifica(quota(a,2)&&quota(b,2)&&a+b===(prima?consumo:4-n));
      counts[l]={[l+'-1']:a,[l+'-2']:b};
    }
  }
  verifica(opening===null||(coppie&&[lato+'-1',lato+'-2'].includes(opening)));
  const nome=l=>l==='self'?'Rossa':'Bianca';
  if(!scelta)verifica(remaining[turn]>0&&active===(iniziale?'Boccia iniziale':nome(turn)+' tiro '+(5-remaining[turn])));
  verifica(Array.isArray(t.balls)&&(scelta?t.balls.length===(fallo2?1:2):t.balls.length>=2&&t.balls.length<=9));
  const ids=new Set(),usate={self:0,opponent:0};
  const balls=t.balls.map(b=>{
    const {id,owner,omega,omegaX,omegaY,hole}=b;
    verifica(typeof id==='string'&&!ids.has(id)&&lati.includes(owner));
    ids.add(id);
    const pallino=id==='Pallino',pronta=id===active;
    if(pallino)verifica(owner===lato);
    else{
      verifica(id==='Boccia iniziale'||(!iniziale&&[1,2,3,4].some(i=>id===nome(owner)+' tiro '+i)));
      if(!pronta)usate[owner]++;
    }
    const inPlay=flag(b.inPlay),burned=flag(b.burned);
    verifica(!burned||(!inPlay&&!pallino));
    verifica(hole===null||pallino&&!inPlay&&buche.includes(hole));
    if(pallino)verifica(inPlay||hole);
    if(pronta)verifica(inPlay&&owner===turn&&tra(b.x,.02957,1.24043)&&tra(b.y,.02957,1.24043));
    verifica([omega,omegaX,omegaY].every(v=>tra(v,-2000,2000)));
    return {id,owner,...posizione(b),inPlay,burned,hole,omega,omegaX,omegaY,wasShotBall:flag(b.wasShotBall)};
  });
  verifica(ids.has('Pallino')&&(scelta||ids.has(active)));
  if(scelta){
    verifica((decision.penitenza==='buca')===!!balls.find(b=>b.id==='Pallino').hole);
    if(fallo3)verifica(balls.some(b=>b.id==='Boccia iniziale'&&b.owner===turn&&b.burned));
  }
  for(const l of lati)verifica(usate[l]<=(prima?(l===lato?initial:reply):4-remaining[l]));
  verifica(Array.isArray(t.pins)&&t.pins.length===5);
  const pins=t.pins.map((p,i)=>{
    verifica(p.id===nomiBirilli[i]&&tra(p.fallDirection,-10,10));
    return {id:p.id,...posizione(p),standing:flag(p.standing),offTable:flag(p.offTable),
      displaced:flag(p.displaced),fallDirection:p.fallDirection};
  });
  return {versione:1,phase,turn,active,initial,reply,opening,previous,elevation,risposta,remaining,
    ...(decision?{decision}:{}),counts,balls,pins,pinCheck:flag(t.pinCheck)};
}
