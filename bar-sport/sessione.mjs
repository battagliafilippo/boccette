import {crea,prossima,registra,classifica} from './competizioni.mjs';

export const modalita = Object.freeze([
  ['Partita singola','Sfida la CPU in una serie a set.'],
  ['Partita in compagnia','In due o a turno. Chi vince resta al tavolo.'],
  ['Partita a coppie','Due contro due, due bocce per compagno.'],
  ['Tornei','Girone o eliminazione diretta sullo stesso dispositivo.'],
  ['Sfida online','Un avversario a distanza, con invito privato.'],
  ['Sfida del giorno','La stessa posizione per tutti. Conta il primo tentativo.'],
  ['Biliardo libero','Scegli una disposizione e ripeti il tiro.'],
  ['Scuola di boccette','Impara un gesto alla volta con esercizi guidati.'],
  ['Specialità','Misura la precisione in serie di prove tecniche.'],
  ['Risolvi la giocata','Leggi la situazione e scegli tra attacco e difesa.']
].map(([nome,descrizione],i)=>Object.freeze({id:i+1,nome,descrizione})));

function richiedi(ok, messaggio) { if(!ok) throw new RangeError(messaggio); }
function intero(n,min,max) {return Number.isSafeInteger(n)&&n>=min&&n<=max;}
export function nuova({modo,nomi,punti,set,livello=4,formula='girone',componenti,livelliCoppie}) {
  richiedi(intero(modo,1,4),'Modalità di partita non disponibile');
  richiedi(intero(punti,1,150)&&intero(set,1,5),'Punti da 1 a 150, set da 1 a 5');
  richiedi(intero(livello,1,4),'Livello non valido');
  richiedi(Array.isArray(nomi)&&intero(nomi.length,2,modo===4?16:modo===2?8:2),'Numero di partecipanti non valido');
  richiedi(modo!==1||nomi[1]==='CPU','Avversario CPU mancante');
  richiedi(modo!==4||['girone','eliminazione'].includes(formula),'Formula non valida');
  if(modo===3&&livelliCoppie!==undefined){
    richiedi(Array.isArray(livelliCoppie)&&livelliCoppie.length===2&&livelliCoppie.every(g=>
      Array.isArray(g)&&g.length===2&&g.every(v=>intero(v,0,4))),'Configurazione coppie non valida');
    richiedi(livelliCoppie.flat().includes(0),'Serve almeno una persona al tavolo');
  }
  const persone=Array.from(nomi,(nome,i)=>{
    richiedi(typeof nome==='string'&&nome.trim()&&nome.length<=18&&!/[\x00-\x1f]/.test(nome),'Nome non valido');
    const p={id:'p'+i,nome:nome.trim(),cpu:modo===1&&i===1};
    if(modo===3){
      const gruppo=componenti===undefined?['Compagno 1','Compagno 2']:componenti?.[i];
      richiedi(Array.isArray(gruppo)&&gruppo.length===2,'Coppia incompleta');
      p.membri=Array.from(gruppo,(n,j)=>{
        richiedi(typeof n==='string'&&n.trim()&&n.length<=18&&!/[\x00-\x1f]/.test(n),'Compagno non valido');
        return {id:p.id+'-'+j,nome:n.trim(),livello:livelliCoppie?.[i][j]??0};
      });
    }
    return p;
  });
  const formato=modo===4?formula:persone.length>2?'amici':'eliminazione';
  return {versione:1,modo,punti,set,livello,persone,calendario:crea(formato,persone.map(p=>p.id)),esiti:[]};
}

export function livelliSquadre(s){
  if(s.modo===3)return s.persone.map(p=>p.membri.map(m=>m.livello));
}
export function usaCpu(s){
  return s.modo===1||s.modo===3&&s.persone.some(p=>p.membri.some(m=>m.livello>0));
}
export function quadro(s){
  const gara=prossima(s.calendario);
  if(!gara)return null;
  const wins=[0,0], ids=[gara.a,gara.b];
  for(let i=s.esiti.length-1;i>=0&&s.esiti[i].gara===gara.id;i--){
    const v=s.esiti[i].vincitore;
    if(v!==null)wins[ids.indexOf(v)]++;
  }
  return {gara,partecipanti:ids.map(id=>s.persone.find(p=>p.id===id)),wins,numero:s.esiti.length+1};
}

// L'esito arriva dal motore soltanto a tiro concluso. Il colore cambia a ogni apertura.
export function registraSet(s,{numero,rosso,bianco,coloreA,vincente}) {
  const q=quadro(s);
  richiedi(q&&numero===q.numero,'Set concluso o fuori sequenza');
  richiedi(['red','white'].includes(coloreA),'Colori mancanti');
  richiedi([rosso,bianco].every(v=>intero(v,0,Number.MAX_SAFE_INTEGER))&&Math.max(rosso,bianco)>=s.punti,'Set incompleto');
  richiedi(vincente===(rosso===bianco?'draw':rosso>bianco?'red':'white'),'Esito incompatibile');
  const {gara,wins}=q;
  const lato=vincente===coloreA?0:1;
  const vincitore=vincente==='draw'?null:[gara.a,gara.b][lato];
  const esito={gara:gara.id,numero,rosso,bianco,coloreA,vincente,vincitore};
  let calendario=s.calendario;
  if(vincitore&&++wins[lato]===s.set)
    calendario=registra(calendario,{id:gara.id,vincitore,puntiA:wins[0],puntiB:wins[1]});
  return {...s,calendario,esiti:[...s.esiti,esito]};
}
export function statistiche(s){
  const righe=classifica(s.calendario);
  const perId=new Map(righe.map(r=>[r.id,Object.assign(r,{setVinti:0,punti:0,giocati:0})]));
  const incontri=[...s.calendario.risultati,prossima(s.calendario)];
  for(const e of s.esiti){
    const {a,b}=incontri[e.gara-1];
    for(const id of [a,b]){
      const r=perId.get(id);
      r.giocati++;
      r.punti+=((id===a)===(e.coloreA==='red'))?e.rosso:e.bianco;
      if(e.vincitore===id)r.setVinti++;
    }
  }
  return righe;
}

// Si salva soltanto ciò che serve a ricostruire il tabellone. Nessun dato di input
// del telefono, posizione sul panno o decisione CPU entra in questo registro.
export function salva(s){
  const {versione,modo,punti,set,livello,persone,calendario,esiti}=s;
  return JSON.stringify({versione,modo,punti,set,livello,nomi:persone.map(p=>p.nome),formula:calendario.formato,
    livelliCoppie:livelliSquadre(s),
    componenti:modo===3?persone.map(p=>p.membri.map(m=>m.nome)):undefined,
    esiti:esiti.map(({numero,rosso,bianco,coloreA,vincente})=>({numero,rosso,bianco,coloreA,vincente}))});
}
export function riprendi(raw) {
  const dati=JSON.parse(raw);
  richiedi(dati?.versione===1&&Array.isArray(dati.esiti),'Salvataggio non valido');
  return dati.esiti.reduce(registraSet,nuova(dati));
}
