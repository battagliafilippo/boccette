// Il progresso didattico appartiene al dispositivo, separato dalle partite.
const prefisso='boccette.esercizi.v1.';
const intero=n=>Number.isSafeInteger(n)&&n>=0;
function chiave(modo,indice){
  if(![8,9,10].includes(modo)||!intero(indice))throw new RangeError('Esercizio sconosciuto');
  return prefisso+modo+'.'+indice;
}
export function lettura(storage,modo,indice){
  const raw=storage.getItem(chiave(modo,indice));
  if(raw===null)return {prove:0,riuscite:0,record:0};
  const {prove,riuscite,record}=JSON.parse(raw);
  const max=modo===9?3:1;
  if(![prove,riuscite,record].every(intero)||record>max||record>riuscite||riuscite>prove*record)
    throw new RangeError('Risultati locali non validi');
  return {prove,riuscite,record};
}
export function registra(storage,modo,indice,risultati){
  if(!Array.isArray(risultati)||risultati.length!==(modo===9?3:1)||!risultati.every(x=>typeof x==='boolean'))
    throw new RangeError('Prova incompleta');
  const prima=lettura(storage,modo,indice);
  const centri=risultati.filter(Boolean).length;
  const dopo={prove:prima.prove+1,riuscite:prima.riuscite+centri,record:Math.max(prima.record,centri)};
  storage.setItem(chiave(modo,indice),JSON.stringify(dopo));
  return dopo;
}
export function bilancio(modo,{prove,riuscite,record}){
  if(!prove)return 'Ancora da provare';
  if(modo===9)return 'Record '+record+' su 3 · Serie '+prove+' · Centri '+riuscite+' su '+(prove*3);
  return (riuscite?'Superata':'Da riprovare')+' · Riuscite '+riuscite+' su '+prove;
}

// Una bozza per disciplina. Un totale nuovo rende obsoleta la bozza, anche
// se il browser si chiude subito dopo la scrittura del terzo risultato.
export function corsie(storage,indice){
  const key=chiave(9,indice)+'.corsie';
  let base=lettura(storage,9,indice).prove;
  let raw=storage.getItem(key),serie=[];
  if(raw!==null){
    const b=JSON.parse(raw);
    if(!intero(b.base)||!Array.isArray(b.esiti)||![1,2].includes(b.esiti.length)||
      !b.esiti.every(x=>typeof x==='boolean'))throw new RangeError('Serie non leggibile');
    if(b.base===base)serie=b.esiti;
  }
  function scrivi(esiti){
    if(!Array.isArray(esiti)||esiti.length>3||!esiti.every(x=>typeof x==='boolean'))
      throw new RangeError('Corsa non valida');
    if(storage.getItem(key)!==raw||lettura(storage,9,indice).prove!==base)
      throw Error('Serie modificata in un’altra scheda');
    if(esiti.length===3){
      const dopo=registra(storage,9,indice,esiti);
      base=dopo.prove;
      try{storage.removeItem(key);raw=null;}catch{/* Il vecchio contatore non corrisponde più. */}
    }else if(esiti.length){
      const nuovo=JSON.stringify({base,esiti});
      storage.setItem(key,nuovo);
      raw=nuovo;
    }else{
      storage.removeItem(key);raw=null;
    }
  }
  return {serie,scrivi};
}
