import {quadro,riprendi,salva,usaCpu} from './sessione.mjs';

import {validaTurno} from './turno.mjs';
const lati=['self','opponent'];
const giocatori=lati.map(l=>'player-'+l);
const idAmmessi=[...giocatori,...lati.flatMap(l=>[l+'-1',l+'-2'])];
const verifica=ok=>{if(!ok)throw new RangeError('Acchito non coerente con il set');};
const entro=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
const intero=(v,max)=>Number.isSafeInteger(v)&&entro(v,0,max);

// Il set e la sua ultima mano certa sono un solo record. Ricostruire per lista
// di campi impedisce di importare oggetti fisici o callback dal browser.
export function validaMano(s,m){
  const q=quadro(s);
  verifica(q&&m?.v===1&&m.numero===q.numero&&m.gara===q.gara.id&&m.target===s.punti);
  const {numero,gara,target,first,owner,x,angle}=m;
  verifica(entro(x,.028,1.242+1e-10)&&entro(angle,-180,180));
  let accosto;
  if(Object.hasOwn(m,'accosto')){
    const {tipo,numero,tentativi}=m.accosto;
    const apertura=tipo==='apertura';
    verifica((apertura||tipo==='spareggio')&&intero(numero,10000)&&numero>0&&!Object.hasOwn(m,'turno'));
    verifica(Array.isArray(tentativi)&&tentativi.length<=(apertura?2:1));
    accosto={tipo,numero,tentativi:tentativi.map(({playerId,valid,distanceToLowerRailM},i)=>{
      verifica(playerId===giocatori[i]&&typeof valid==='boolean'&&
        (valid?entro(distanceToLowerRailM,0,2.54):distanceToLowerRailM===null));
      return {playerId,valid,distanceToLowerRailM};
    })};
    if(tentativi.length===2)verifica(tentativi[0].distanceToLowerRailM!==tentativi[1].distanceToLowerRailM);
  }
  if(accosto?.tipo==='apertura')verifica(first===null&&owner===null&&m.ledger.length===0);
  else verifica(['red','white'].includes(first)&&giocatori.includes(owner));
  verifica(Array.isArray(m.ledger)&&m.ledger.length<=1000);
  const score={red:0,white:0};
  const ledger=m.ledger.map(({player,points,reason})=>{
    verifica(Object.hasOwn(score,player)&&Number.isSafeInteger(points)&&points!==0&&Math.abs(points)<=150);
    verifica(typeof reason==='string'&&reason.length<=300);
    score[player]+=points;
    return {player,points,reason};
  });
  for(const k of Object.keys(score))verifica(intero(score[k],target-1)&&score[k]===m.score[k]);
  const power={},release={},pair={},warnings={};
  for(const l of lati){
    if(Object.hasOwn(m.power,l)){
      verifica(entro(m.power[l],0,1));power[l]=m.power[l];
    }
    if(Object.hasOwn(m.release,l)){
      const {x,y}=m.release[l];
      verifica(entro(x,.029575,1.240425)&&entro(y,.029575,1.240425));release[l]={x,y};
    }
    verifica([l+'-1',l+'-2'].includes(m.pair[l]));pair[l]=m.pair[l];
  }
  for(const id of idAmmessi){
    verifica(intero(m.warnings[id],10000));warnings[id]=m.warnings[id];
  }
  verifica(Array.isArray(m.pending)&&m.pending.length<=100&&m.pending.every(id=>idAmmessi.includes(id)));
  let cpu=null;
  if(usaCpu(s)){
    const {seed,temperament,recent}=m.cpu;
    verifica(intero(seed,0xffffffff)&&['prudente','equilibrato','offensivo'].includes(temperament));
    const validi={};
    for(const id of giocatori){
      const a=recent[id];
      verifica(Array.isArray(a)&&a.length<=6&&a.every(v=>['attacco','accosto','altro'].includes(v)));
      validi[id]=a.slice();
    }
    cpu={seed,temperament,recent:validi};
  }else verifica(m.cpu===null);
  const mano={v:1,numero,gara,target,first,owner,x,angle,score,ledger,power,release,pair,warnings,pending:m.pending.slice(),cpu};
  if(Object.hasOwn(m,'turno'))mano.turno=validaTurno(m.turno,owner,s.modo===3);
  if(accosto)mano.accosto=accosto;
  // Solo un avviso sul confine valido. Mai importare la simulazione parziale.
  if(['lancio','vantaggio','sospeso','revisione'].includes(m.interruzione))mano.interruzione=m.interruzione;
  if(Object.hasOwn(m,'falli')){
    verifica(Array.isArray(m.falli)&&m.falli.length<=100);
    mano.falli=m.falli.map(codici=>{
      verifica(Array.isArray(codici)&&codici.length>0&&codici.length<=32&&codici.every(c=>typeof c==='string'&&c.length<=64));
      return codici.slice();
    });
  }
  if(Object.hasOwn(m,'preparazione')){
    const {x,y,modo,effettoX,effettoY,alzata}=m.preparazione;
    verifica(!mano.turno?.decision&&accosto?.tentativi.length!==2&&['aim','position'].includes(modo));
    const pallino=!mano.turno&&!accosto,margine=pallino ? .028:.029575;
    verifica(entro(x,margine,1.27-margine+1e-10)&&entro(y,margine,pallino?1.097:1.240425+1e-10));
    verifica(intero(alzata,pallino?0:mano.turno?.phase==='initial_bocciata'?45:12));
    if(accosto?.tipo==='spareggio')verifica(y===margine);
    verifica(entro(effettoX,-1,1)&&entro(effettoY,-1,1)&&Math.hypot(effettoX,effettoY)<=1+1e-10);
    mano.preparazione={x,y,modo,effettoX,effettoY,alzata};
  }
  return mano;
}

export function archivio(storage,temporaneo=null){
  const key='boccette.serie.v1';
  const riserva=key+'.fine-set';
  let precedente;
  return {
    leggi(){
      precedente=storage.getItem(key);
      // Una copia di emergenza è valida soltanto in questa scheda e rispetto
      // alla stessa versione locale. Un'altra scheda può aver già giocato.
      if(temporaneo){
        try{
          const copia=JSON.parse(temporaneo.getItem(riserva));
          if(copia&&copia.base===precedente){
            const sessione=riprendi(copia.esito);
            if(sessione.esiti.length)return {sessione,mano:null,errore:'Risultato recuperato in questa scheda. Riprova il salvataggio prima di chiuderla.'};
          }
        }catch{/* La copia principale rimane indipendente. */}
      }
      if(precedente===null)return {sessione:null,mano:null};
      const sessione=riprendi(precedente),dati=JSON.parse(precedente);
      try{return {sessione,mano:Object.hasOwn(dati,'mano')?validaMano(sessione,dati.mano):null};}
      catch{return {sessione,mano:null,errore:'Acchito non valido. Restano i set conclusi.'};}
    },
    conservaEsito(sessione){
      if(!temporaneo||!sessione.esiti.length||storage.getItem(key)!==precedente)return false;
      temporaneo.setItem(riserva,JSON.stringify({base:precedente,esito:salva(sessione)}));
      return true;
    },
    scrivi(sessione,mano){
      const raw=salva(sessione);
      const record=mano?JSON.stringify({...JSON.parse(raw),mano:validaMano(sessione,mano)}):raw;
      if(storage.getItem(key)!==precedente)throw Error('Serie modificata in un’altra scheda');
      storage.setItem(key,record);
      precedente=record;
      if(temporaneo&&!mano){try{temporaneo.removeItem(riserva);}catch{/* Scrittura principale riuscita. */}}
    }
  };
}
