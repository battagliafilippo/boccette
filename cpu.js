"use strict";
// Simulazioni indipendenti. Nessuna scrittura sul tavolo della partita.
if (typeof importScripts === "function") {
  self.window = self;
  importScripts("pool-physics.js", "pool-physics-adapter.js", "boccette-multi-browser.js",
    "engine-multi-browser.js", "boccette-rules.js");
  self.onmessage = ({data}) => {
    try { self.postMessage(plan(data)); }
    catch (error) { self.postMessage({error: String(error)}); }
  };
}

function options(s) {
  const b = s.balls.find(o => o.id === s.id);
  const jack = s.balls.find(o => o.key === "blue");
  const {widthM:w,lengthM:h} = s.table, z = s.zone;
  const list = [];
  const reserve=[];
  function add(kind,x,y,target,speed) {
    if (!z) { x=b.x; y=b.y; }
    else {
      x=Math.max(z.minX,Math.min(x,z.maxX));
      y=Math.max(z.minY,Math.min(y,z.maxY));
    }
    if (s.balls.some(o=>o!==b && o.inPlay && !o.burned && Math.hypot(x-o.x,y-o.y)<o.r+b.r) ||
        s.pins.some(p=>p.standing && !p.offTable && Math.hypot(x-p.x,y-p.y)<p.r+b.r)) return;
    const dx=target.x-x,dy=target.y-y;
    if (dy<=0) return;
    const angle=Math.atan2(dx,dy)*180/Math.PI;
    // Stima per il primo tentativo. La scelta finale usa la simulazione completa.
    const guess=speed || Math.sqrt(2*s.decay*Math.max(0,Math.hypot(dx,dy)-b.r-target.r-.012));
    let i=15;
    while(i<1000 && guess>(s.speeds[i]+s.speeds[i+1])/2)i++;
    if(!list.some(c=>c.x===x && c.y===y && c.angle===angle && c.power===i/1000))
      list.push({kind,x,y,angle,power:i/1000,speed:s.speeds[i]});
  }
  if(s.phase==="opening"){
    const x=z?w*[.28,.72,.36,.64][mix(s.seed)%4]:b.x;
    for(const v of [1.71,1.58,1.84,1.65]) add("accosto iniziale",x,0,{x,y:h},v);
    return list;
  }
  if(s.phase==="pallino_acchito"){
    // Corridoi speculari, sempre fuori dal castello. Stessa quota
    // desiderata per tutte le alternative di questo acchito.
    const lanes=[.27,.73,.36,.64,.22,.78];
    const first=mix(s.seed)%lanes.length;
    const depth=h*[.71,.76,.81][mix(s.seed^0xb5297a4d)%3];
    const speed=Math.sqrt(2*s.decay*(depth-(z?.minY??b.y)));
    for(let k=0;k<lanes.length;k++){
      const i=((first+2*Math.floor(k/2))%lanes.length)^(k%2);
      const x=w*lanes[i];
      const n=list.length;
      add("acchito",x,0,{x,y:h},speed);
      if(list.length>n)list[n].depth=depth;
    }
    return list;
  }
  const initial=s.phase==="initial_bocciata";
  const lane=jack.x<w/2?w*.18:w*.82, other=w-lane;
  if(initial){
    for(const x of [lane,jack.x,other,w*.38,w*.62])
      add("bocciata d'acchito",x,.24,jack,x===lane?1.26:1.55);
    return list;
  }
  const rival=s.balls.filter(o=>o.owner!==b.owner && o.key!=="blue" && o.inPlay && o.thrown && o.y-o.r>h/2)
    .sort((a,b)=>Math.hypot(a.x-jack.x,a.y-jack.y)-Math.hypot(b.x-jack.x,b.y-jack.y))[0];
  // Stima misurata sul motore per il ritorno perpendicolare in puro rotolamento.
  // Serve solo a proporre una potenza, la simulazione verifica il rimbalzo.
  const rail=h-b.r;
  const bank=(x,y=.38)=>add("sponda alta",x,y,{x,y:h},
    Math.sqrt(2*s.decay*(rail-y+Math.max(0,rail-jack.y)/.27)));
  // Se il colore basta per chiudere, prova a lasciare l'ultima boccia
  // al largo. Solo la simulazione può confermare legalità e vittoria.
  if(s.level>=3&&s.target&&s.remaining.self+s.remaining.opponent===1&&jack.inPlay&&jack.y>h/2){
    const me=s.context.shooterPlayerId, color=me==="player-self"?"red":"white";
    const before=s.context.objectsBefore.map(o=>({...o,thrown:o.id!==s.id&&
      s.balls.some(a=>a.id===o.id&&a.thrown&&!a.burned)}));
    const points=window.BoccetteRulesModule.evaluateHandColorPoints(before,before.find(o=>o.kind==="pallino"));
    if(points.winnerPlayerId===me&&!points.tiedAtBoundary&&s.score[color]+points.points>=s.target){
      for(const x of [other,lane]){
        const stop=h/2+6*b.r;
        if(s.balls.some(o=>o!==b&&o.inPlay&&o.y<=stop+3*b.r&&Math.abs(o.x-x)<3*b.r))continue;
        add("conservazione",x,.45,{x,y:stop},Math.sqrt(2*s.decay*(stop-.45)));
        break;
      }
    }
  }
  if(jack.y<h/2){
    // Rilascio avanzato e corsia laterale libera sia all'andata sia al ritorno.
    const y=Math.min(z?.maxY??b.y,h/2-6*b.r);
    const obstacles=[...s.pins.filter(p=>p.standing&&!p.offTable),
      ...s.balls.filter(o=>o!==b&&o.inPlay&&!o.burned)];
    const clearance=b.r+jack.r+.006;
    const margin=Math.max(b.r+.003,...s.table.pockets.map(p=>p.radius+b.r*.4));
    for(let step=0;step<10 && list.length<3;step++){
      for(const sign of [-1,1]){
        const x=jack.x+sign*(clearance+step*b.r*.5);
        if(x<margin||x>w-margin)continue;
        if(obstacles.some(o=>o.y>=Math.min(y,jack.y)-b.r-o.r &&
            Math.abs(o.x-x)<o.r+b.r+.003))continue;
        bank(x,y);
        if(list.length===3)break;
      }
    }
    for(const x of [lane,other,w*.36,w*.64])bank(x,y);
  }
  add("accosto",lane,.45,jack);
  if(jack.inPlay&&jack.y>h/2&&jack.y-h/2<4*b.r){
    // L'accosto corto può fermarsi prima di superare la linea. Cerca un
    // contatto lieve col pallino e verifica sempre l'art. 4 nel rapporto.
    const y=.35;
    const d=jack.y-y-b.r-jack.r;
    for(const offset of [0,-.8*b.r,.8*b.r])
      add("accosto di contatto",jack.x,y,{x:jack.x+offset,y:jack.y},
        Math.sqrt(2*s.decay*(d+.012)));
  }
  if(rival&&jack.inPlay&&Math.hypot(jack.x-rival.x,jack.y-rival.y)<b.r+jack.r+.045){
    // Due tagli opposti sulla boccia che difende il pallino. Il raggio
    // determina lo scarto di mira, la distanza determina la velocità.
    const y=.35, v=Math.sqrt(2*s.decay*(rival.y-y+.38*h));
    // Se entrambe le linee di taglio incontrano prima un'altra boccia,
    // cerca un attacco dal lato opposto. Il controllo geometrico propone
    // soltanto la corsia. L'esito dipende dalla simulazione completa.
    const firstCut=list.length;
    if(s.level===4&&z&&jack.y>h/2+4*b.r){
      const obstacles=[...s.balls.filter(o=>o!==b&&o!==rival&&o.inPlay&&!o.burned),
        ...s.pins.filter(o=>o.standing&&!o.offTable)];
      const blocked=(x,y,offset=0)=>{
        const dx=rival.x+offset-x,dy=rival.y-y;
        const length=Math.hypot(dx,dy);
        for(const o of obstacles){
          const along=((o.x-x)*dx+(o.y-y)*dy)/length;
          if(along<=0||along>=length-b.r-rival.r)continue;
          if(Math.abs((o.x-x)*dy-(o.y-y)*dx)<length*(b.r+o.r))return true;
        }
        return false;
      };
      if(blocked(rival.x,y,-.8*b.r)&&blocked(rival.x,y,.8*b.r)){
        const advanced=Math.min(h/2-7*b.r,z.maxY);
        const [far,near]=other>w/2?[z.maxX,z.minX]:[z.minX,z.maxX];
        for(const x of [other,far,lane,near]){
          if(blocked(x,advanced))continue;
          const n=list.length;
          add("bocciata laterale",x,advanced,rival,v);
          if(list.length>n)break;
        }
      }
      // Solo per l'ultima boccia: due vie di riserva individuate
      // geometricamente. Vengono simulate solo se la partita è a rischio.
      if(s.remaining.self+s.remaining.opponent===1&&s.target){
        const advanced=Math.min(h/2-7*b.r,z.maxY);
        const side=Math.sign(jack.x-rival.x)||1;
        for(const offset of [side*.8*b.r,-side*.8*b.r,0]){
          for(let k=1;k<16;k++){
            const x=w*(other>w/2?16-k:k)/16;
            if(blocked(x,advanced,offset))continue;
            const n=list.length;
            add("taglio di recupero",x,advanced,{x:rival.x+offset,y:rival.y},v);
            if(list.length>n){
              reserve.push({...list.pop(),rescue:true});
              break;
            }
          }
          if(reserve.length===2)break;
        }
      }
    }
    // Sostituisci un solo taglio coperto, senza escludere lo
    // spostamento del pallino dal numero di tentativi disponibili.
    const cuts=list.length===firstCut?[-1,1]:[Math.sign(jack.x-rival.x)||1];
    for(const sign of cuts)
      add("bocciata di taglio",rival.x,y,{x:rival.x+sign*.8*b.r,y:rival.y},v);
  }
  if(rival)add("bocciata",lane,.36,rival,1.5);
  if(jack.inPlay && jack.y>h/2 && s.balls.filter(o=>o.inPlay && o.thrown &&
     o.owner!==b.owner && o.key!=="blue" && Math.hypot(o.x-jack.x,o.y-jack.y)<4*b.r).length>=3){
    const firstGroup=list.length;
    // Tra bocce serrate, prova anche un impatto appena fuori centro
    // verso il pallino prima di cercare l'apertura del gruppo.
    if(rival&&s.level===4){
      const direction=Math.sign(jack.x-rival.x)||1;
      add("bocciata decentrata",lane,.36,{x:rival.x+direction*b.r/16,y:rival.y},1.5);
    }
    // Gruppo serrato: entra da entrambi i lati con una forza intermedia.
    const side=jack.x<w/2?-1:1;
    for(const sign of [side,-side])
      add("apertura del gruppo",jack.x+sign*5*b.r,.38,jack,1.30);
    // Con poco tempo, prova subito le linee specifiche per il gruppo.
    // Conserva l'ordine dei tiri meno precisi degli altri livelli.
    if(s.level===4)list.unshift(...list.splice(firstGroup));
  }
  if(jack.y>h/2+4*b.r && jack.inPlay){
    // Se la via abituale è coperta, cerca un segmento sgombro da una
    // posizione più avanzata. Conta anche il raggio della boccia in moto.
    const blockers=[...s.balls.filter(o=>o!==b&&o!==jack&&o.inPlay),
      ...s.pins.filter(o=>o.standing&&!o.offTable)];
    function clearPath(x,y){
      const dx=jack.x-x,dy=jack.y-y;
      return blockers.every(o=>{
        const t=Math.max(0,Math.min(1,((o.x-x)*dx+(o.y-y)*dy)/(dx*dx+dy*dy)));
        return Math.hypot(o.x-x-dx*t,o.y-y-dy*t)>b.r+o.r+.003;
      });
    }
    if(!clearPath(lane,.45)){
      const y=Math.min(h/2-7*b.r,z?.maxY??b.y);
      const x=[other,lane,...Array.from({length:15},(_,i)=>w*(i+1)/16)].find(x=>clearPath(x,y));
      if(x!==undefined)add("accosto",x,y,jack);
    }
  }
  // Seconda linea dalla stessa metà del biliardo, per aggirare una boccia in traiettoria.
  add("accosto",jack.x<w/2?w*.43:w*.57,.58,jack);
  if(jack.inPlay && jack.y>h/2)add("spostamento pallino",lane,.3,jack,1.24);
  add("accosto",other,.45,jack);
  if(rival)add("bocciata",other,.32,rival,1.95);
  add("accosto",jack.x,.35,jack);
  for(const x of [lane,other,w*.36,w*.64])bank(x);
  // Proposta aggiuntiva solo se l'avversario ha ancora bocce. Dopo quelle
  // ordinarie per non cambiare gli scarti dei tiri già valutati.
  const style=preference(s);
  if(jack.inPlay && jack.y>h/2+4*b.r && style!=="neutra"){
    const y=Math.min(h/2-7*b.r,z?.maxY??b.y);
    const x=jack.x<w/2?w*.16:w*.84;
    const d=Math.hypot(jack.x-x,jack.y-y)-b.r-jack.r;
    const n=list.length;
    if(style==="accosto"){
      // Riduci lo spazio per il prossimo accosto avversario.
      add("accosto stretto",x,y,jack,Math.sqrt(2*s.decay*(d-.003)));
    }else{
      // Sposta leggermente il pallino lontano dal gruppo.
      add("spostamento corto",x,y,jack,Math.sqrt(2*s.decay*(d+2*b.r)));
    }
    if(list.length>n)list[n].reply=true;
  }
  if(jack.inPlay){
    // Il tiro di prima al castello può regalare punti. Proponi una
    // sponda alta verso i birilli, da verificare con fisica e articolo 5.
    const start=list.length, railY=h-b.r;
    for(const pin of s.pins.filter(p=>p.standing&&!p.offTable&&p.y>h/2)){
      for(const x of [lane,other]){
        const n=list.length;
        add("sponda alta al castello",x,.35,{x:pin.x,y:2*railY-pin.y},2.1);
        if(list.length>start+2)break;
      }
      if(list.length>start+2)break;
    }
    // Conserva almeno un accosto fra le prime alternative.
    const pinShots=list.splice(start);
    // Tutti i livelli possono tentare la sponda. Gli scarti di mira e
    // potenza del profilo si applicano in candidates prima della verifica.
    list.splice(Math.min(s.level===1?1:2,list.length),0,...pinShots.slice(0,3));
  }
  return list.concat(reserve);
}

function simulate(s,c,savePosition) {
  const rules=window.BoccetteRulesModule;
  const {balls,pins,context:ctx}=structuredClone({balls:s.balls,pins:s.pins,context:s.context});
  const b=balls.find(o=>o.id===s.id), rad=c.angle*Math.PI/180;
  Object.assign(b,{x:c.x,y:c.y,thrown:true,vx:Math.sin(rad)*c.speed,vy:Math.cos(rad)*c.speed});
  ctx.objectsBefore.find(o=>o.id===b.id).positionM={x:b.x,y:b.y};
  if(s.phase==="pallino_acchito"){
    const ready=rules.preparePallinoAcchitoShot(s.state,{releaseX:b.x,releaseY:b.y,
      direction:{x:Math.sin(rad),y:Math.cos(rad)},power:c.power,pallinoId:b.id});
    if(ready.status!=="ready")return {reason:ready.reason};
    b.r=ready.shot.body.radiusM;b.m=ready.shot.body.massKg;
  }
  const sim=window.makeMultiPreviewEngine(()=>true,()=>s.table);
  sim.reset(balls,pins);
  if(!sim.launch(b.id,b.vx,b.vy,0,1,0))return {reason:"launch"};
  ctx.shotId=sim.getShotId();
  while(!sim.isSettled() && sim.getCurrentTime()<40)sim.step(s.dt);
  if(!sim.isSettled())return {reason:"timeout"};
  const events=sim.getShotEvents();
  if(s.phase==="opening"){
    const high=events.some(e=>e.type==="rail_contact" && /^top|^alta$/i.test(e.railId));
    const foul=events.some(e=>["collision","pocketed","out_of_field"].includes(e.type) ||
      e.type==="rail_contact" && e.positionM && (e.positionM.x<.08 || e.positionM.x>1.19));
    return high&&!foul&&b.inPlay ? {value:-Math.max(0,b.y-b.r)} : {reason:"opening_invalid"};
  }
  const objects=ctx.objectsBefore.map(o=>{
    const pin=o.kind==="birillo", body=(pin?pins:balls).find(a=>a.id===o.id);
    const end=events.find(e=>e.objectId===o.id && ["pocketed","out_of_field"].includes(e.type));
    const live=pin?!body.offTable:body.inPlay;
    return {...o,positionM:live||pin?{x:body.x,y:body.y}:null,inPlay:live,
      standing:body.standing,thrown:body.thrown,offTable:body.offTable,
      finalOutcome:end?.type||body.finalOutcome||(live?"in_play":body.burned?"burned":"removed"),
      holeId:end?.holeId||body.pocketedHoleId||undefined};
  });
  const fallen=pins.filter((p,i)=>s.pins[i].standing && !p.standing);
  const awards=rules.evaluateArticle5Pins(ctx,events,fallen).map(a=>({
    beneficiaryPlayerId:a.playerId,points:a.points,reason:a.reason,
    sourceEventIds:events.filter(e=>e.type==="pin_fallen"&&e.pinId===a.pin.id).map(e=>e.eventId)
  }));
  const report=sim.getShotReport(objects,awards,null);
  if(s.phase==="pallino_acchito"){
    const result=rules.resolvePallinoAcchitoFromPhysics(s.state,{pallinoId:b.id,table:ctx.table,
      penaltySpots:ctx.penaltySpots,events:report.events,finalObjects:objects,conditions:{
        preReleaseCrossed20cmSegment:false,holdingBocciaSameHand:false,pinsReady:pins.length===5&&pins.every(p=>p.standing&&!p.offTable),
        supportHandInsideRails:false,supportHandProjectsOnTable:false,supportHandPastSecondDiamond:false}});
    return result.status==="applied" && result.classification?.valid && b.inPlay ?
      {value:-Math.abs(b.y-(c.depth??s.table.lengthM*.76))} : {reason:result.reason};
  }
  const initial=s.phase==="initial_bocciata";
  if(initial)Object.assign(ctx,{initialBocciataValid:false,initialBocciataReply:!!s.state.initialBocciataReply,
    acchitoSide:c.x<s.table.widthM/2?"high-left":"high-right",launchElevationDeg:0});
  const result=initial?rules.resolveInitialBocciataFromPhysics(s.state,ctx,report):rules.evaluateShot(ctx,report);
  if(result.status!=="applied" || result.reason==="articolo_4p_tiro_diretto_birillo" ||
     result.objectActions?.some(a=>a.type==="annul_shot_ball"||a.type==="restore_to_snapshot"))
    return {reason:result.reason||result.status};
  for(const a of result.objectActions||[]){
    const o=objects.find(o=>o.id===a.objectId);
    if(!o || !a.positionM)continue;
    const hole=a.type==="remain_in_hole_until_hand_end";
    Object.assign(o,{positionM:a.positionM,inPlay:!hole,measurementOrigin:hole?{type:"hole_center",holeId:a.holeId}:null});
  }
  const jack=objects.find(o=>o.kind==="pallino");
  if(jack.measurementOrigin && !jack.positionM)jack.positionM=ctx.objectsBefore.find(o=>o.id===jack.id).positionM;
  const measure=rules.evaluateHandColorPoints(objects,jack);
  const me=ctx.shooterPlayerId, color=me==="player-self"?"red":"white";
  const projected=measure.status==="applied"?measure.points*(measure.winnerPlayerId===me?1:-1):0;
  const gap=measure.nearestDistanceM?.[me]??2;
  const total={...s.score};
  for(const delta of result.scoreDeltas||[])total[delta.playerId==="player-self"?"red":"white"]+=delta.points;
  const net=(total.red-s.score.red-total.white+s.score.white)*(color==="red"?1:-1);
  const last=!initial && s.remaining.self+s.remaining.opponent===1;
  // Il colore si somma solo a mano finita, se il tiro non ha già
  // concluso la partita. In parità l'eventuale spareggio resta al gioco.
  if(last&&s.target&&Math.max(total.red,total.white)<s.target&&!measure.tiedAtBoundary&&projected)
    total[projected>0?color:(color==="red"?"white":"red")]+=Math.abs(projected);
  let value=net+projected*(last?1:.6)+.4/(1+gap*15);
  if(initial && result.reason==="initial_bocciata_valida_articolo_3")value+=5;
  if(s.target && Math.max(total.red,total.white)>=s.target){
    const winner=total.red>=s.target && total.white>=s.target ?
      rules.decideDigitalMatchTie(total,s.target).winner : total.red>=s.target?"red":"white";
    value+=winner==="draw"?0:winner===color?1000:-1000;
  }
  const firstHit=events.find(e=>e.type==="collision" && (e.aId===b.id||e.bId===b.id));
  const hit=firstHit && (firstHit.aId===b.id?firstHit.bId:firstHit.aId);
  // Quanto sono separate le bocce che difendono il punto dopo il tiro?
  const own=objects.filter(o=>o.kind==="boccia"&&o.ownerPlayerId===me&&o.thrown&&o.inPlay&&o.positionM);
  let spread=own.length>1?Infinity:0;
  for(let i=0;i<own.length;i++)for(let j=0;j<i;j++){
    const a=own[i].positionM,d=own[j].positionM;
    spread=Math.min(spread,Math.hypot(a.x-d.x,a.y-d.y));
  }
  const rivalGap=measure.nearestDistanceM?.[ctx.opponentPlayerId]??2;
  // Solo posizioni senza ripristini, penalità o birilli da rialzare.
  // Le copie interne restano nel worker e non entrano nella partita.
  if(savePosition&&projected>0&&!measure.tiedAtBoundary&&!result.scoreDeltas?.length&&
     !result.objectActions?.length&&balls.every(o=>o.inPlay&&!o.burned)&&
     pins.every(p=>p.standing&&!p.offTable)&&!events.some(e=>e.type==="collision"&&
       (e.aKind==="birillo"||e.bKind==="birillo")))
    savePosition({balls,pins,ctx,objects});
  return {value,net,projected,gap,hit,spread,rivalGap,reason:result.reason};
}

// Prova una risposta offensiva dall'altra parte, a regole invariate.
// Non richiama plan e non legge né la mira né la potenza dell'avversario.
function counter(s,{balls,pins,ctx,objects}){
  const owner=ctx.opponentPlayerId==="player-self"?"self":"opponent";
  const key=owner==="self"?"red":"white";
  const b=balls.find(o=>o.id===s.id);
  const id="cpu-reply";
  const shot={...b,id,owner,key,thrown:false,distance:0,vx:0,vy:0,vz:0,omega:0,omegaX:0,omegaY:0};
  const context={...ctx,shotBallId:id,shooterPlayerId:ctx.opponentPlayerId,opponentPlayerId:ctx.shooterPlayerId,
    objectsBefore:[...objects,{id,kind:"boccia",ownerPlayerId:ctx.opponentPlayerId,
      radiusM:b.r,positionM:{x:b.x,y:b.y},inPlay:true}]};
  const next={...s,context,id,remaining:{self:0,opponent:0,[owner]:1},recent:[],
    balls:[...balls,shot],pins};
  const push=options(next).find(t=>t.kind==="spostamento pallino");
  if(!push)return null;
  const r=simulate(next,push);
  if(!Number.isFinite(r.value))return null;
  return r.net+r.projected;
}

function mix(seed){
  let n=seed>>>0;
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return (n^(n>>>16))>>>0;
}

function preference(s){
  if(!(s.level>=3)||s.phase!=="ordinary_play")return "neutra";
  const remaining=s.context.shooterPlayerId==="player-self"?s.remaining.opponent:s.remaining.self;
  if(!remaining)return "neutra";
  const recent=s.recent||[];
  for(const kind of ["attacco","accosto"]){
    const count=recent.filter(t=>t===kind).length;
    if(count>=3&&count*3>=recent.length*2)return kind;
    // Due accosti stretti suggeriscono una risposta di precisione.
    // Un contatto può essere fortuito, per l'attacco servono più indizi.
    if(s.level===4&&kind==="accosto"&&recent.length===2&&count===2)return kind;
  }
  return "neutra";
}

function choose(s,trials,best){
  if(!best||s.phase!=="ordinary_play"||Math.abs(best.value)>900||
     s.remaining.self+s.remaining.opponent<=1)return best;
  // Penultima boccia. In vantaggio vicino al traguardo conta difendere
  // il punto utile, anche se un altro tiro darebbe più colore provvisorio.
  const ending=s.level>=3&&s.target&&s.remaining.self+s.remaining.opponent===2;
  if(ending&&best.net>=0&&best.projected>0){
    const red=s.context.shooterPlayerId==="player-self";
    const mine=red?s.score.red:s.score.white, theirs=red?s.score.white:s.score.red;
    const other=red?s.remaining.opponent:s.remaining.self;
    if(mine>theirs&&mine+best.projected>=s.target){
      const safe=trials.filter(t=>Number.isFinite(t.value)&&Math.abs(t.value)<900&&
        t.net===best.net&&t.net===0&&!t.hit&&t.gap<=.020&&t.rivalGap>t.gap+.003&&
        mine+t.projected>=s.target);
      if(safe.length)return safe.reduce((a,b)=>b.gap<a.gap?b:a);
    }
    // Con due bocce proprie e in rimonta, a parità di punti cerca
    // spazio per aggiungere un altro accosto prima della fine della mano.
    if(!other&&mine<theirs){
      const space=trials.filter(t=>Number.isFinite(t.value)&&Math.abs(t.value)<900&&
        t.net===best.net&&t.projected===best.projected&&t.gap<=best.gap+.003);
      return space.reduce((a,b)=>b.rivalGap-b.gap>a.rivalGap-a.gap?b:a,best);
    }
  }
  // Stessi punti immediati e di colore, nessuna sconfitta e al massimo
  // tre millimetri di scarto rispetto alla miglior distanza simulata.
  const same=trials.filter(t=>Number.isFinite(t.value)&&t.net===best.net&&
    t.projected===best.projected&&t.value>=best.value-.015&&t.gap<=best.gap+.003);
  if(same.length<2)return best;
  const style=preference(s);
  if(style==="accosto")return best;
  if(style==="attacco"&&best.projected>0)
    return same.reduce((a,b)=>b.spread>a.spread?b:a,best);
  // Lo stile varia l'esecuzione di una giocata, non la sostituisce
  // con un'altra famiglia di tiri solo perché il punteggio è identico.
  const normal=same[mix(s.seed)%same.length];
  const related=same.filter(t=>t.kind===normal.kind);
  if(s.temperament==="prudente"){
    const quiet=related.filter(t=>!t.hit);
    if(quiet.length)return quiet.reduce((a,b)=>b.power<a.power?b:a);
  }
  if(s.temperament==="offensivo")
    return related.reduce((a,b)=>b.rivalGap>a.rivalGap?b:a,normal);
  return normal;
}

// Profili di gioco. Gli errori sono limiti di mira (gradi) e di dosaggio
// (millesimi della barra), applicati PRIMA della verifica regolamentare.
const levels=[
  {limit:2,degrees:1.55,power:25},
  {limit:3,degrees:.75,power:12},
  {limit:4,degrees:.25,power:4},
  {limit:6,degrees:0,power:0}
];
function candidates(s,profile){
  const ideal=options(s);
  if(!profile.power)return ideal;
  // Sequenza riproducibile con lo stesso seme. Non usa i comandi del giocatore.
  let seed=s.seed>>>0;
  function variation(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/2147483648-1;
  }
  const proposed=ideal.map(c=>{
    const angle=Math.max(-89.9,Math.min(89.9,c.angle+variation()*profile.degrees));
    const i=Math.max(15,Math.min(1000,Math.round(c.power*1000+variation()*profile.power)));
    return {...c,angle,power:i/1000,speed:s.speeds[i]};
  });
  // Se tutte le varianti sono irregolari, riprova il piano senza scarto.
  return proposed.concat(ideal);
}
function plan(s){
  const start=performance.now(), trials=[];
  const review=s.level===4&&s.phase==="ordinary_play"&&s.target&&
    s.remaining.self===1&&s.remaining.opponent===1&&s.score.red!==s.score.white&&
    Math.max(s.score.red,s.score.white)+2>=s.target;
  const positions=review?new Map():null;
  function evaluate(c){
    const trial={...c};
    Object.assign(trial,simulate(s,c,positions?pos=>positions.set(trial,pos):null));
    trials.push(trial);
    if(Number.isFinite(trial.value)&&(!choice||trial.value>choice.value))choice=trial;
  }
  const profile=levels[s.level-1]||levels[3];
  let choice=null;
  const proposals=candidates(s,profile);
  const reply=proposals.find(c=>c.reply);
  // Lascia spazio per un'altra simulazione intera senza troncare il moto.
  const room=()=>{
    const elapsed=performance.now()-start;
    return elapsed+elapsed/trials.length<1200;
  };
  const ordinary=proposals.filter(c=>!c.rescue);
  for(const c of ordinary){
    if(c.reply)continue;
    evaluate(c);
    if(choice?.value>900)break;
    if(s.phase==="opening"&&!profile.power&&choice?.angle===0&&choice.value>=-.02)break;
    // Corsie vuote, verticali e identica velocità nel solo profilo
    // senza scarti. Entro un passo di dosaggio le altre sono simmetriche.
    if(s.phase==="pallino_acchito"&&!profile.power&&s.balls.length===1&&
       choice?.angle===0&&choice.value>=-.01)break;
    // Sul libero, dopo aver valutato anche l'attacco, evita altre
    // simulazioni se il punto è già vicino, pulito e senza pericolo di buca.
    if(s.phase==="ordinary_play"&&trials.length>=3&&choice?.kind==="accosto"&&
       !choice.hit&&choice.projected>0&&choice.net>=0&&choice.gap<.012&&
       choice.rivalGap>.05&&s.remaining.self+s.remaining.opponent>1&&
       (!s.target||Math.max(s.score.red,s.score.white)+10<s.target||
        (s.remaining.self+s.remaining.opponent===7&&choice.rivalGap>.2&&s.level===4))&&
       !s.balls.some(b=>b.inPlay&&b.thrown&&s.table.pockets.some(p=>Math.hypot(b.x-p.x,b.y-p.y)<.15)))break;
    if(choice?.kind==="sponda alta" && choice.projected>0 && choice.net>=0 &&
       choice.gap<.012 && !choice.hit)break;
    // Dopo tre tentativi sfavorevoli consenti una quarta simulazione
    // completa anche se la stima del prossimo costo supera il budget.
    // Rimane un solo tentativo aggiuntivo, con limite di avvio a 1200 ms.
    const fourth=s.level>=3&&s.phase==="ordinary_play"&&trials.length===3&&
      choice&&choice.projected<=0&&performance.now()-start<1200;
    if(choice && (trials.length>=profile.limit || !room())&&!fourth)break;
  }
  if(s.level===4&&s.phase==="ordinary_play"&&s.remaining.self+s.remaining.opponent===1&&
     (!choice||choice.value < -900)){
    const rescue=proposals.filter(c=>c.rescue).concat(ordinary.slice(trials.length));
    for(const c of rescue.slice(0,2)){
      if(choice&&!room())break;
      evaluate(c);
      if(choice&&choice.value>=-900)break;
    }
  }
  const baseline=choose({...s,recent:[]},trials,choice);
  if(reply&&(!choice||(Math.abs(choice.value)<900&&performance.now()-start<1000&&room()))){
    evaluate(reply);
  }
  const best=choice;
  choice=choose(s,trials,best);
  const adapted=choice!==baseline;
  const reviews=[];
  if(positions&&choice&&choice!==best&&choice.projected<best.projected&&
     positions.has(choice)&&positions.has(best)){
    const alternatives=[choice,best];
    for(const t of alternatives){
      if(!room())break;
      reviews.push({index:trials.indexOf(t),points:counter(s,positions.get(t))});
    }
    if(reviews.length===2&&reviews.every(r=>r.points!==null)&&reviews[0].points>reviews[1].points)
      choice=best;
  }
  return {choice,trials,adapted,reviews,elapsed:Math.round(performance.now()-start)};
}
if(typeof module!=="undefined")module.exports={plan,options,simulate,choose,preference};
