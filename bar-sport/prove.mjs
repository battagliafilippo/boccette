// Distanze in metri fra centri sul panno. Le soglie sono obiettivi didattici.
// I verdetti sportivi e gli eventi provengono soltanto dal motore della partita.
const corsie=[.24,.34,.45,.82,.93,1.03];
const lezioni=[
 ['MISURA LA FORZA','Porta la rossa oltre metà campo, prima del pallino.','forza',.29,1.97],
 ['PRENDI IL PUNTO','Ferma la rossa entro 15 cm dal pallino.','accosto',.93,2.1],
 ['DI SPONDA','Tocca la sponda alta e torna entro 30 cm dal pallino.','ritorno',.35,1.76],
 ['FERMATI PRIMA','Accosta entro 18 cm senza toccare il pallino. Se lo muovi, riduci la forza.','fermo',.88,2.14],
 ['CERCA IL CONTATTO','Colpisci prima il pallino e portalo alla sponda alta. Evita di pagare punti.','spinta',.36,1.8],
 ['RIENTRO PULITO','Una sola sponda, quella alta. Torna entro 25 cm senza urtare il pallino.','pulito',.87,1.92]
];
const problemi=[
 ['PASSAGGIO STRETTO','Lascia la rossa più vicina della bianca al pallino. Evita di pagare punti.','difesa',.29,2.11,[.29,1.88]],
 ['CAMBIA LATO','Prendi il punto oppure guadagna punti netti senza perderne.','scelta',.91,1.86,[.81,1.85]],
 ['DIFENDI IL PALLINO','Batti la bianca in distanza lasciando fermo il pallino. Cerca una linea libera.','proteggi',.36,2.16,[.48,2.04]],
 ['SPOSTA LA BIANCA','Colpisci prima la bianca. Chiudi con la rossa a punto senza pagare.','scalza',.9,2.22,[.9,2.07]],
 ['PASSA DA DIETRO','Prendi il punto di rientro dalla sponda alta, senza pagare.','rientro',.28,1.9,[.42,1.75]]
];
export function prepara(modo,indice=0,data=new Date()){
  if(!Number.isInteger(indice)||indice<0)throw new RangeError('Indice prova');
  const giorno=data.toISOString().slice(0,10),n=Math.floor(data.getTime()/86400000);
  // 6 corsie per 7 profondità. Il passo 17 percorre l'intero ciclo senza ripetizioni.
  const posto=((n*17)%42+42)%42,x=corsie[posto%6],y=1.79+.08*Math.floor(posto/6);
  const aDestra=x>.635;
  const oggi=[
    ['Accosta entro 15 cm dal pallino.','accosto',x,y],
    ['Tocca la sponda alta e rientra entro 30 cm dal pallino.','ritorno',x,y],
    ['Supera la bianca e prendi il punto senza pagare.','difesa',x,y,[x,y-.22]],
    ['Prendi il punto o guadagna punti netti senza perderne.','scelta',x,y,[x+(aDestra?-.14:.14),y-.07]]
  ][((n+Math.floor(n/42))%4+4)%4];
  const prove={
    6:[['SFIDA DEL GIORNO',oggi[0]+' Vale il primo tentativo del giorno UTC.',...oggi.slice(1)]],
    7:[['SINISTRA','Modifica posizione, mira ed effetto. Puoi riprovare senza limiti.','libero',.30,1.94],
       ['DESTRA','Prova una traiettoria che eviti i birilli.','libero',.97,1.94],
       ['CON AVVERSARIA','Osserva come cambia il punto dopo il contatto.','libero',.91,2.1,[.91,1.7]]],
    8:lezioni,
    9:[['TRE ACCOSTI','Tre corsie. Porta la rossa entro 15 cm dal pallino in ogni prova.','accosto',corsie[indice*2],1.92],
       ['TRE RITORNI','Tre corsie. Sponda alta e rientro entro 30 cm dal pallino.','ritorno',corsie[indice*2+1],2.08],
       ['TRE SPINTE','Tre corsie. Porta il pallino alla sponda alta colpendolo per primo.','spinta',corsie[indice*2],1.84+.13*indice]],
    10:problemi
  };
  if(!Object.hasOwn(prove,modo)||indice>=(modo===9?3:prove[modo].length))throw new RangeError('Prova assente');
  const scelte=prove[modo];
  return {modo,indice,giorno,totale:modo===9?3:scelte.length,schede:scelte.map(([nome,istruzioni,tipo,x,y,b])=>
    ({nome,istruzioni,tipo,piano:{x,y,partenza:modo===6?x+(x>.635?-.12:.12):x,bianca:b?{x:b[0],y:b[1]}:null}}))};
}

export function misura(tipo,{events,finalObjects,regola,potenza}){
  const distanza=(a,b)=>a?.positionM&&b?.positionM&&a.inPlay&&b.inPlay
    ?Math.hypot(a.positionM.x-b.positionM.x,a.positionM.y-b.positionM.y):Infinity;
  const [rossa,pallino,bianca]=['Rossa','Pallino','Bianca'].map(id=>finalObjects.find(o=>o.id===id));
  const d=distanza(rossa,pallino),altra=distanza(bianca,pallino);
  const sponde=events.filter(e=>e.type==='rail_contact'&&e.objectId==='Rossa');
  const alta=sponde.some(e=>e.railId==='top');
  const contatti=events.filter(e=>e.type==='collision'&&[e.aId,e.bId].includes('Rossa'));
  const primo=contatti[0],bersaglio=primo&&(primo.aId==='Rossa'?primo.bId:primo.aId);
  const mosso=events.some(e=>e.type==='collision'&&[e.aId,e.bId].includes('Pallino'));
  const punti=(regola.scoreDeltas||[]).reduce((a,e)=>a+(e.playerId==='player-self'?e.points:-e.points),0);
  const info=['Potenza '+(potenza*100).toFixed(1).replace(".",",")+'%','Sponde '+sponde.length,
    Number.isFinite(d)?'Distanza '+(d*100).toFixed(1).replace('.',',')+' cm':'Distanza non misurabile'];
  if(bianca&&Number.isFinite(altra))info.push('Bianca '+(altra*100).toFixed(1).replace('.',',')+' cm');
  const esito=(ok,messaggio)=>({ok,messaggio,info});
  if(tipo==='libero')return esito(null,'Tiro libero');
  if(regola.status!=='applied')return esito(null,'Esito da verificare. Ripeti il tiro.');
  if(regola.reason?.startsWith('article_4')||regola.reason?.startsWith('articolo_4p'))
    return esito(false,regola.notes?.[0]||'Tiro annullato');
  const pagati=(regola.scoreDeltas||[]).filter(e=>e.playerId==='player-opponent').reduce((n,e)=>n+e.points,0);
  if(pagati>0)return esito(false,'Hai pagato '+pagati+' punti.');
  if(tipo==='spinta'){
    if(bersaglio!=='Pallino')return esito(false,'Mira al centro del pallino.');
    const arriva=events.some(e=>e.type==='rail_contact'&&e.objectId==='Pallino'&&e.railId==='top'&&e.sequence>primo.sequence);
    return arriva&&pallino?.inPlay?esito(true,'Pallino alla sponda alta.'):esito(false,'Porta il pallino alla sponda alta e tienilo sul panno.');
  }
  if(tipo==='scelta'&&punti>0)return esito(true,'Attacco riuscito. Saldo +'+punti);
  if(!Number.isFinite(d))return esito(false,'Tieni la rossa e il pallino sul panno.');
  if(['fermo','proteggi','pulito'].includes(tipo)&&mosso)return esito(false,'Il pallino si è mosso. Lascia più spazio.');
  if(tipo==='fermo')return d<=.18?esito(true,'Pallino fermo e distanza corretta.'):esito(false,'Avvicinati entro 18 cm.');
  if(tipo==='pulito')return alta&&sponde.length===1&&d<=.25?esito(true,'Rientro pulito.'):esito(false,'Una sola sponda alta, poi entro 25 cm.');
  if(tipo==='rientro'&&!alta)return esito(false,'Raggiungi la sponda alta prima di fermarti.');
  if(tipo==='scalza'&&bersaglio!=='Bianca')return esito(false,'Cerca prima la bianca.');
  if(['scelta','difesa','proteggi','scalza','rientro'].includes(tipo))return d<altra?esito(true,'Il punto è tuo.'):esito(false,'Riduci la distanza dal pallino.');
  if(tipo==='ritorno'&&!alta)return esito(false,'Cerca prima la sponda alta.');
  if(tipo==='forza')return rossa.positionM.y<pallino.positionM.y&&rossa.positionM.y>1.27?
    esito(true,'Forza ben dosata.'):esito(false,'Ferma la rossa fra la mezzeria e il pallino.');
  if(!['ritorno','accosto'].includes(tipo))throw new RangeError('Obiettivo sconosciuto');
  return d<=(tipo==='ritorno' ? .30 : .15)?esito(true,'Obiettivo raggiunto.'):
    esito(false,alta?'Regola la forza del rientro.':'Prova a dosare la potenza.');
}
