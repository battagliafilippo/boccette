import {installaPausa} from './pausa.mjs';
import {compatibile} from './v03.mjs';
import {modalita,nuova,quadro,registraSet,statistiche,livelliSquadre,usaCpu} from './sessione.mjs';

import {lettura,registra,bilancio,corsie} from './progressi.mjs';
import {prepara,misura} from './prove.mjs';
import {archivio,validaMano} from './ripresa.mjs';
export function avviaMenu(pagina,scena,render){
  const crea=(tag,cls)=>Object.assign(document.createElement(tag),{className:cls});
  const testo=(el,value,stile='regular')=>{
    el.replaceChildren();
    el.setAttribute('aria-label',value);
    render(el,value,stile);
    return el;
  };
  const scritta=(value,cls='',stile='regular')=>testo(crea('div',cls),value,stile);
  TeleRotella.renderNumber=(host,value)=>render(host,value,'double');
  const pulsante=(title,fn)=>{
    const b=testo(crea('button','comando'),title,'double');
    b.type='button';b.addEventListener('click',fn);
    return b;
  };
  // Il tocco è momentaneo. Il focus della tastiera resta visibile durante la navigazione.
  let premuto;
  function rilascia(){
    premuto?.removeAttribute('data-premuto');
    premuto=null;
  }
  window.addEventListener('keydown',()=>pagina.toggleAttribute('data-tastiera',true),true);
  window.addEventListener('pointerdown',e=>{
    rilascia();
    pagina.removeAttribute('data-tastiera');
    if(e.isPrimary&&e.button===0)premuto=e.target.closest('#pagina .comando:not(:disabled)');
    premuto?.setAttribute('data-premuto','');
  },true);
  for(const tipo of ['pointerup','pointercancel','blur','pagehide'])window.addEventListener(tipo,rilascia,true);
  pagina.addEventListener('pointerout',e=>{if(premuto?.contains(e.target)&&!premuto.contains(e.relatedTarget))rilascia();});
  const prefsKey='boccette.opzioni.v1';
  const preferenze={gameDifficulty:'medium',showPreviousPower:true};
  let ritorno=null,sessione=null,errore='',ultimo=null,mano=null,deposito=null;
  function archivioLocale(){
    let riserva;
    try{riserva=sessionStorage;}catch{/* Il salvataggio locale può essere disponibile. */}
    return archivio(localStorage,riserva);
  }
  function conserva(fineSet=false){
    try{
      deposito.scrivi(sessione,mano);errore='';
    }catch(e){
      errore=e.message?.includes('altra scheda')?'Serie cambiata in un’altra scheda. Copia locale non sovrascritta.':
        'Salvataggio non riuscito. Serie disponibile solo in questa pagina.';
      if(fineSet){
        try{
          if(deposito.conservaEsito(sessione))errore='Risultato solo in questa scheda. Riprova il salvataggio prima di chiuderla.';
        }catch{/* La sessione in memoria rimane disponibile per un nuovo tentativo. */}
      }
    }
  }
  try{
    const p=JSON.parse(localStorage.getItem(prefsKey));
    if(['easy','medium','hard','champion'].includes(p?.gameDifficulty))preferenze.gameDifficulty=p.gameDifficulty;
    if(p?.guideToggle===false)preferenze.gameDifficulty='champion';
    for(const k of ['showPreviousPower'])if(typeof p?.[k]==='boolean')preferenze[k]=p[k];
  }catch{errore='Impostazioni locali non leggibili.';}
  try{
    deposito=archivioLocale();
    const dati=deposito.leggi();
    sessione=dati.sessione;mano=dati.mano;
    if(dati.errore)errore=dati.errore;
  }catch{errore='Salvataggio non leggibile. Verifica lo spazio disponibile.';}
  function casa(){
    pagina.replaceChildren();pagina.hidden=true;scena.hidden=false;ritorno=null;
  }
  function schermata(titolo,indietro=casa){
    rilascia();ritorno=indietro;
    scena.hidden=true;pagina.hidden=false;pagina.scrollTop=0;
    const heading=testo(crea('h1','titolo'),titolo,'mosaic');
    heading.tabIndex=-1;
    const body=crea('div','contenuto');
    pagina.replaceChildren(heading,body,pulsante('INDIETRO',indietro));
    heading.focus({preventScroll:true});
    return body;
  }
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&ritorno&&!e.defaultPrevented&&e.target.tagName!=='INPUT')ritorno();
  });
  const avviso=(body,msg)=>body.append(scritta(msg,'avviso'));
  // Lascia montati campi e rotelle fino alla conferma, incluso lo scroll.
  function confermaUscita(titolo,msg,continua){
    const elementi=[...pagina.children],prima=ritorno,y=pagina.scrollTop,focus=document.activeElement;
    for(const el of elementi)el.hidden=true;
    const h=testo(crea('h1','titolo'),titolo,'mosaic'),body=crea('div','contenuto');
    const torna=()=>{
      h.remove();body.remove();ritorno=prima;
      for(const el of elementi)el.hidden=false;
      focus?.focus({preventScroll:true});pagina.scrollTop=y;
    };
    ritorno=torna;h.tabIndex=-1;
    body.append(scritta(msg),pulsante('CONTINUA',continua),pulsante('INDIETRO',torna));
    pagina.append(h,body);pagina.scrollTop=0;h.focus({preventScroll:true});
  }
  function ciclo(nome,scelte,attuale,cambia){
    const etichetta=()=>nome+'  '+scelte[attuale];
    const b=pulsante(etichetta(),()=>{
      attuale=(attuale+1)%scelte.length;
      cambia(attuale);testo(b,etichetta(),'double');
    });
    return b;
  }
  function impostazioni(){
    const body=schermata('IMPOSTAZIONI');
    body.addEventListener('click',()=>{
      try{localStorage.setItem(prefsKey,JSON.stringify(preferenze));}
      catch{avviso(body,'Preferenze disponibili solo in questa pagina.');}
    });
    const livelli=['easy','medium','hard','champion'];
    body.append(ciclo('MIRA',['PRINCIPIANTE','MEDIO','ESPERTO','CAMPIONE'],livelli.indexOf(preferenze.gameDifficulty),
      i=>preferenze.gameDifficulty=livelli[i]));
    for(const [id,nome] of [['showPreviousPower','MEMORIA POTENZA']])
      body.append(ciclo(nome,['NO','SÌ'],Number(preferenze[id]),i=>preferenze[id]=Boolean(i)));
    body.append(scritta('L’aiuto alla mira è indipendente dalla CPU. Trascina la boccia verso il basso per tirare. Tieni premuto per l’effetto.'));
    body.append(scritta('Principiante segue anche il pallino dopo le sponde. Medio lo segue se lo colpisci al primo urto. Il cerchio con il punto indica dove si ferma.'));
  }
  function gioca(){
    const body=schermata('GIOCA');
    if(errore)avviso(body,errore);
    if(sessione)body.append(pulsante(quadro(sessione)?'RIPRENDI SERIE':'ULTIMI RISULTATI',riepilogo));
    for(const m of modalita){
      const b=pulsante(m.nome.toUpperCase(),()=>m.id>=6?allenamento(m):configura(m));
      if(m.id===5){b.disabled=true;b.setAttribute('aria-description','Non disponibile');}
      body.append(b);
    }
  }
  function configura(m){
    const body=schermata(m.nome.toUpperCase(),gioca);
    body.append(scritta(m.descrizione));
    const opzioni={modo:m.id,punti:50,set:1,livello:4,formula:'girone'};
    const nomi=crea('div','nomi'),selettori=crea('div','selettori');
    const riga=(nome,min,max,valore)=>{
      const contenitore=crea('div','parametro');
      const el=document.createElement('tele-rotella');
      for(const [key,value] of Object.entries({min,max,value:valore,'aria-label':nome}))el.setAttribute(key,value);
      contenitore.append(scritta(nome),el);return [contenitore,el];
    };
    const [setBox,set]=riga('SET DA VINCERE',1,5,opzioni.set);
    const [ puntiBox,punti]=riga('PUNTI PER SET',1,150,opzioni.punti);
    const [numeroBox,numero]=riga('GIOCATORI',2,m.id===4?16:8,m.id===4?4:2);
    const nomiLiberi=[],livelliCoppie=[[0,0],[0,0]];
    const difficolta=['PRINCIPIANTE','INTERMEDIO','AVANZATO','ESPERTO'];
    function partecipanti(){
      if(!numero.checkValidity())return;
      const n=m.id===1?1:m.id===3?6:numero.value;
      while(nomi.children.length>n)nomi.lastChild.remove();
      for(let i=nomi.children.length;i<n;i++){
        const nome=m.id!==3?'Giocatore '+(i+1):i%3===0?'Coppia '+(1+i/3):
          'Giocatore '+(i-Math.floor(i/3));
        const label=crea('label','nome');
        const input=document.createElement('input');
        input.type='text';input.maxLength=18;input.autocapitalize='words';
        input.setAttribute('aria-label',nome);input.value=nomiLiberi[i]||'';
        const visibile=scritta(input.value||nome);
        input.oninput=()=>{nomiLiberi[i]=input.value;testo(visibile,input.value||nome);};
        label.append(input,visibile);nomi.append(label);
        if(m.id===3&&i%3){
          const squadra=Math.floor(i/3),membro=i%3-1;
          const controllo=ciclo('G'+(squadra*2+membro+1),['PERSONA',...difficolta],0,livello=>{
            livelliCoppie[squadra][membro]=livello;
            valida();
          });
          label.after(controllo);
        }
      }
    }
    const error=crea('div','avviso');error.setAttribute('role','alert');
    function valida(){
      const tuttiCpu=m.id===3&&!livelliCoppie.flat().includes(0);
      const fuoriTavola=Array.from(nomi.querySelectorAll('input')).some(el=>!compatibile(el.value));
      const ok=!tuttiCpu&&!fuoriTavola&&[punti,set,numero].every(x=>x.checkValidity());
      vai.disabled=!ok;
      if(ok)error.replaceChildren();
      else testo(error,fuoriTavola?'Carattere assente nel nome. Usa lettere italiane, cifre o spazi.':tuttiCpu?'Serve almeno una persona al tavolo.':'Inserisci un intero negli intervalli indicati.');
    }
    const vai=pulsante('INIZIA PARTITA',()=>{
      valida();if(vai.disabled)return;
      const elenco=Array.from(nomi.querySelectorAll('input'),input=>input.value.trim()||input.getAttribute('aria-label'));
      if(m.id===1)elenco.push('CPU');
      const squadre=m.id===3?{livelliCoppie,nomi:[elenco[0],elenco[3]],componenti:[elenco.slice(1,3),elenco.slice(4,6)]}:{nomi:elenco};
      const candidate=nuova({...opzioni,...squadre,punti:punti.value,set:set.value});
      function inizia(){sessione=candidate;ultimo=null;mano=null;tavolo();}
      if(sessione&&(sessione.esiti.length||mano)){
        confermaUscita('NUOVA SERIE',quadro(sessione)?'La nuova partita sostituirà la serie salvata.':'La nuova partita sostituirà gli ultimi risultati.',inizia);
      }else inizia();
    });
    if(m.id===1)body.append(ciclo('CPU',difficolta,3,i=>opzioni.livello=i+1));
    if(m.id===4)body.append(ciclo('FORMULA',['GIRONE','ELIMINAZIONE'],0,i=>opzioni.formula=i?'eliminazione':'girone'));
    if(m.id===2||m.id===4){
      body.append(numeroBox);
      numero.addEventListener('change',partecipanti);
      numero.addEventListener('input',partecipanti);
    }
    if(m.id===3)body.append(scritta('Tocca PERSONA per scegliere la CPU e il livello. Inizia il primo compagno. Cambialo dal menu del tavolo prima del tiro.'));
    partecipanti();selettori.append(setBox,puntiBox);
    body.append(nomi,scritta('FORMATO PERSONALIZZATO · 1–5 SET · 1–150 PUNTI'),selettori,error,vai);
    body.addEventListener('input',valida);valida();
  }
  function riepilogo(){
    const q=quadro(sessione),fine=!q;
    const body=schermata(fine?'RISULTATO FINALE':'SERIE',gioca);
    if(errore){
      avviso(body,errore);
      if(!mano&&sessione.esiti.length)body.append(pulsante('RIPROVA SALVATAGGIO',()=>{
        // Il set è già stato attribuito. Ripetere solo la scrittura.
        conserva(true);riepilogo();
      }));
    }
    if(ultimo)body.append(scritta(ultimo,'conferma'));
    if(q){
      body.append(scritta(q.partecipanti.map(p=>p.nome).join(' / ')),
        scritta('Set vinti '+q.wins.join(' - ')+'   Traguardo '+sessione.punti),
        pulsante(mano?'RIPRENDI MANO':'INIZIA SET',tavolo));
      if(mano){
        if(mano.interruzione){
          const motivo={lancio:'Tiro interrotto',vantaggio:'Vantaggio non deciso',sospeso:'Esito sospeso',revisione:'Esito non deciso'};
          avviso(body,motivo[mano.interruzione]+'. Si riparte da prima del tiro, senza contarne i punti.');
        }
        if(mano.first){
          const punti=q.partecipanti.map((p,i)=>p.nome+' '+mano.score[i===0?mano.first:mano.first==='red'?'white':'red']);
          body.append(scritta(punti.join(' / ')));
        }
        body.append(scritta(mano.accosto?
          (mano.accosto.tipo==='spareggio'?'Spareggio · art. 7.F':mano.accosto.tentativi.length===2?'Scelta del colore':'Accosto iniziale'):
          mano.turno?.decision?'Scelta dopo il fallo · art. '+mano.turno.decision.tipo:mano.turno?
          (mano.turno.phase==='initial_bocciata'?'Bocciata d’acchito':'Tiro ordinario')+' · '+(mano.turno.turn==='self'?'Rosso':'Bianco')+' al tiro':
          'Si riparte dall’acchito della mano.'));
      }
    }else{
      const esito=sessione.calendario.risultati.at(-1);
      if(sessione.calendario.formato==='eliminazione')
        body.append(scritta('Vince '+sessione.persone.find(p=>p.id===esito.vincitore).nome,'conferma'));
    }
    const classifica=statistiche(sessione);
    if(fine&&sessione.calendario.formato==='girone'){
      const primi=classifica.filter(r=>r.posizione===1).map(r=>sessione.persone.find(p=>p.id===r.id).nome);
      body.append(scritta((primi.length===1?'Vince ':'Pari merito ')+primi.join(' / '),'conferma'));
    }
    body.append(scritta('NOME / VITTORIE / SET / PUNTI'));
    for(const r of classifica){
      const nome=sessione.persone.find(p=>p.id===r.id).nome;
      body.append(scritta([nome,r.vittorie,r.setVinti,r.punti].join(' / '),'riga'));
    }
    function rivincita(){
      sessione=nuova({...sessione,livelliCoppie:livelliSquadre(sessione),nomi:sessione.persone.map(p=>p.nome),componenti:sessione.persone.map(p=>p.membri?.map(m=>m.nome)),formula:sessione.calendario.formato});
      ultimo=null;tavolo();
    }
    if(fine)body.append(pulsante('RIVINCITA',()=>errore?
      confermaUscita('RIVINCITA?','Perderai il risultato non salvato.',rivincita):rivincita()));
  }
  function allenamento(m){
    let indice=0,disciplina=0,serie=[];
    let archivioCorsie=null,daSalvare=false;
    const dayKey='boccette.giorno.v1';
    const data=new Date();
    const prova=()=>prepara(m.id,indice,data);
    const scheda=()=>prova().schede[m.id===9?disciplina:indice];
    function risultati(body,esiti){
      if(![8,9,10].includes(m.id))return;
      try{
        const r=esiti?registra(localStorage,m.id,disciplina,esiti):lettura(localStorage,m.id,disciplina);
        body.append(scritta(bilancio(m.id,r)));
      }catch{avviso(body,esiti?'Risultato non salvato.':'Risultati locali non disponibili.');}
    }
    function elenco(){
      const body=schermata(m.nome.toUpperCase(),gioca);
      body.append(scritta(m.descrizione));
      if(m.id===6){
        try{
          const precedente=JSON.parse(localStorage.getItem(dayKey));
          if(precedente?.giorno===prova().giorno)
            body.append(scritta('Primo tiro · '+precedente.esito.messaggio),scritta(precedente.esito.info.join(' / ')));
        }catch{avviso(body,'Archivio locale non leggibile.');}
      }
      if([8,10].includes(m.id)){
        try{
          const provaAttuale=prova();
          const fatte=provaAttuale.schede.filter((_,i)=>lettura(localStorage,m.id,i).record>0).length;
          body.append(scritta('Superate '+fatte+' su '+provaAttuale.totale));
        }catch{avviso(body,'Risultati locali non disponibili.');}
      }
      prova().schede.forEach((s,i)=>body.append(pulsante(s.nome,()=>{
        indice=m.id===9?0:i;disciplina=i;serie=[];daSalvare=false;
        if(m.id===9){
          archivioCorsie=null;
          try{
            archivioCorsie=corsie(localStorage,i);
            serie=archivioCorsie.serie.slice();indice=serie.length;
          }catch{/* La prova si può comunque svolgere su questo dispositivo. */}
        }
        istruzioni();
      })));
    }
    function tornaAlleProve(){
      if(m.id===9&&daSalvare)
        confermaUscita('LASCIA LA SERIE?','Perderai i tiri non salvati.',elenco);
      else if(m.id===9&&serie.length>0&&serie.length<3)
        confermaUscita('TORNA ALLE PROVE?','Potrai riprendere dalla corsia '+(serie.length+1)+'.',elenco);
      else elenco();
    }
    function istruzioni(){
      const s=scheda(),body=schermata(s.nome,tornaAlleProve);
      body.append(scritta(s.istruzioni),scritta('Rossa contro pallino. Regola posizione e mira sul panno.'));
      if(m.id===9&&!archivioCorsie)avviso(body,'Archivio non leggibile. I tiri restano in questa pagina.');
      if(m.id===9&&serie.length){
        body.append(scritta('Centri '+serie.filter(Boolean).length+' su '+serie.length),
          pulsante('RIPRENDI CORSIA '+(indice+1),tira),
          pulsante('NUOVA SERIE',()=>confermaUscita('NUOVA SERIE?','Perderai i tiri già fatti in questa serie.',()=>{
            if(archivioCorsie){
              try{archivioCorsie.scrivi([]);}
              catch{istruzioni();avviso(pagina.querySelector('.contenuto'),'Serie non azzerata. Verifica lo spazio e le altre schede.');return;}
            }
            indice=0;serie=[];daSalvare=false;tira();
          })));
      }else body.append(pulsante('AL TAVOLO',tira));
      risultati(body);
    }
    function salvaCorsia(body){
      body.append(scritta('Centri '+serie.filter(Boolean).length+' su '+serie.length));
      const azioni=crea('div','azioniSalvataggio');
      azioni.style.display='contents';
      body.append(azioni);
      function provaScrittura(){
        if(!azioni.isConnected)return;
        azioni.replaceChildren();
        try{
          if(!archivioCorsie)throw Error('Archivio non leggibile');
          archivioCorsie.scrivi(serie);
          daSalvare=false;
        }catch(e){
          daSalvare=true;
          avviso(azioni,e.message?.includes('altra scheda')?'Serie cambiata in un’altra scheda. Nessun dato sovrascritto.':
            'Risultato non salvato. I tiri restano in questa pagina.');
          if(archivioCorsie)azioni.append(pulsante('RIPROVA SALVATAGGIO',()=>{if(daSalvare)provaScrittura();}));
        }
        if(serie.length<3)azioni.append(pulsante('PROSSIMA CORSIA',()=>{indice=serie.length;tira();}));
        else if(!daSalvare){
          risultati(azioni);
          azioni.append(pulsante('NUOVA SERIE',()=>{indice=0;serie=[];tira();}));
        }
      }
      provaScrittura();
    }
    function tira(){
      const s=scheda(),giorno=prova().giorno;
      if(m.id===6&&giorno!==new Date().toISOString().slice(0,10)){allenamento(m);return;}
      apriTavolo(null,{piano:s.piano,indietro:istruzioni,fine:dati=>{
        const esito=misura(s.tipo,dati);
        const body=schermata(s.nome,tornaAlleProve);
        body.append(scritta(esito.messaggio,esito.ok===true?'conferma':esito.ok===false?'avviso':''));
        esito.info.forEach(r=>body.append(scritta(r)));
        if(m.id===6&&esito.ok!==null){
          try{
            const raw=localStorage.getItem(dayKey);
            if(raw&&JSON.parse(raw).giorno>=giorno)body.append(scritta('Allenamento. Primo tiro già registrato.'));
            else{
              localStorage.setItem(dayKey,JSON.stringify({giorno,esito}));
              body.append(scritta('Primo tiro registrato su questo dispositivo.'));
            }
          }catch{avviso(body,'Primo tiro non salvato.');}
        }
        if(m.id===9&&esito.ok!==null){
          serie.push(esito.ok);
          salvaCorsia(body);
          return;
        }
        if(esito.ok!==null)risultati(body,[esito.ok]);
        if(esito.ok&&[8,10].includes(m.id)&&indice+1<prova().totale)
          body.append(pulsante('AVANTI',()=>{indice++;disciplina=indice;istruzioni();}));
        body.append(pulsante('RIPROVA',tira));
      }});
    }
    elenco();
  }
  function tavolo(){apriTavolo(quadro(sessione),null);}
  function apriTavolo(q,prova){
    const frame=crea('iframe','partita');
    const attesa=scritta('AL TAVOLO','titolo','mosaic');
    attesa.setAttribute('role','status');
    frame.inert=true;
    frame.style.opacity='0';
    const limite=setTimeout(()=>{
      if(!frame.isConnected||!frame.inert)return;
      frame.remove();
      const body=schermata('TAVOLO',prova?prova.indietro:riepilogo);
      avviso(body,'Tavolo non caricato. Controlla la connessione e riprova.');
      body.append(pulsante('RIPROVA',()=>apriTavolo(q,prova)));
    },15000);
    frame.title='Biliardo';frame.allow='accelerometer; gyroscope';
    frame.src='./tavolo.html?serie=1'+(prova?'&prova=1':sessione.modo===1?'&cpu=1':usaCpu(sessione)?'&coppieCpu=1':'');
    ritorno=null;scena.hidden=true;pagina.hidden=false;
    frame.onload=()=>{
      const doc=frame.contentDocument,w=frame.contentWindow;
      const mostra=()=>{
        if(!frame.isConnected){clearTimeout(limite);return;}
        const canvas=doc.getElementById('board');
        if(w.BoccetteTableView?.ready&&canvas?.width&&canvas.height){
          // Un solo campione all'avvio, prima di consentire un lancio sul panno.
          const [r,g,b,a]=canvas.getContext('2d').getImageData(canvas.width*.41,canvas.height*.36,1,1).data;
          if(a&&g>r&&g>b){
            clearTimeout(limite);attesa.remove();frame.style.opacity='';frame.inert=false;
            return;
          }
        }
        requestAnimationFrame(mostra);
      };
      requestAnimationFrame(mostra);
      function assegna(selector,valore,evento){
        const el=doc.querySelector(selector);
        if(typeof valore==='boolean')el.checked=valore;else el.value=valore;
        if(evento)el.dispatchEvent(new w.Event(evento,{bubbles:true}));
      }
      doc.activeElement?.blur();
      const nomi=prova?['Tu','Prova']:q.partecipanti.map(p=>p.nome);
      if(!prova&&sessione.modo===3){
        const compagno=(lato,numero,colori)=>{
          const invertiti=colori?.['player-self']==='white';
          return q.partecipanti[Number((lato==='opponent')!==invertiti)].membri[numero];
        };
        w.boccetteNomeCompagno=(...args)=>{
          const m=compagno(...args);
          return m.nome+(m.livello?' · CPU '+m.livello:'');
        };
        w.boccetteLivelloCompagno=(...args)=>compagno(...args).livello;
      }
      assegna('#nameRed',nomi[0],'input');
      assegna('#nameWhite',nomi[1],'input');
      assegna('.setupTarget',prova?'':sessione.punti);
      assegna('.setupPairs',!prova&&sessione.modo===3);
      if(!prova&&sessione.modo===1)assegna('.cpuLevel',sessione.livello);
      for(const [key,v] of Object.entries(preferenze))assegna('#'+key,v,'change');
      // L'iframe può essere ancora connesso durante il suo pagehide.
      // Chiudere prima il canale di scrittura evita salvataggi del vecchio tavolo.
      let attivo=true;
      installaPausa(w,{
        prova:!!prova,
        scarta:()=>{
          // Non riscrivere il record più recente, anche se appartiene a un'altra scheda.
          attivo=false;
          sessione=mano=ultimo=null;
          try{
            deposito=archivioLocale();
            const dati=deposito.leggi();
            sessione=dati.sessione;mano=dati.mano;errore=dati.errore||'';
          }catch{errore='Salvataggio non leggibile.';}
          gioca();
        },
        avvisoSalvataggio:()=>errore,
        esci:(alMenu=false)=>{
          if(prova)return prova.indietro();
          errore='';
          if(!w.boccetteSalva()||errore)return errore||'Completa la decisione prima di uscire.';
          attivo=false;
          if(alMenu)gioca();else riepilogo();
        },
        ricomincia:()=>{
          if(prova)return apriTavolo(null,prova);
          const prima=mano;
          mano=null;conserva();
          if(errore){mano=prima;return errore;}
          attivo=false;
          tavolo();
        },
        messaggio:()=>mano?.accosto?'Ripartirai dall’accosto in corso.':mano?.turno?.decision?'Ripartirai dalla scelta in sospeso.':mano?.turno?'Ripartirai dall’ultimo turno salvato.':
          mano?'Ripartirai dall’acchito della mano attuale.':'Restano i set conclusi.'
      });
      if(prova){
        w.addEventListener('boccette-esito-prova',e=>queueMicrotask(()=>{
          if(frame.isConnected)prova.fine(e.detail);
        }),{once:true});
        doc.querySelector('.setupStart').click();
        w.dispatchEvent(new w.CustomEvent('boccette-esercizio',{detail:prova.piano}));
        return;
      }
      if(mano)w.boccetteRipresa=()=>validaMano(sessione,mano);
      w.boccetteInterruzione=tipo=>{
        if(!attivo||!frame.isConnected||!mano||mano.interruzione===tipo)return;
        mano={...mano,interruzione:tipo};
        conserva();
      };
      w.addEventListener('boccette-shot-started',()=>w.boccetteInterruzione('lancio'));
      w.addEventListener('boccette-mano',e=>{
        if(!attivo||!frame.isConnected)return;
        try{
          mano=validaMano(sessione,{...e.detail,v:1,numero:q.numero,gara:q.gara.id});
          conserva();
        }catch{errore='Mano non registrata. Resta disponibile il salvataggio precedente.';}
      });
      w.addEventListener('boccette-set-finished',e=>{
        if(!attivo||!frame.isConnected)return;
        const {red,white,winner,first,target}=e.detail;
        if(target!==sessione.punti)return;
        sessione=registraSet(sessione,{numero:q.numero,rosso:red,bianco:white,coloreA:first,vincente:winner});
        const punteggi=first==='red'?[red,white]:[white,red];
        ultimo=q.partecipanti.map((p,i)=>p.nome+' '+punteggi[i]).join(' / ');
        attivo=false;
        mano=null;conserva(true);
        riepilogo();
      },{once:true});
      doc.querySelector('.setupStart').click();
      const nuovaApertura=!w.boccetteRipresa;
      delete w.boccetteRipresa;
      if(nuovaApertura)w.boccetteSalva();
    };
    pagina.replaceChildren(attesa,frame);
  }
  function regolamento(){
    const articoli=window.BoccetteArticoli;
    const indice=schermata('REGOLAMENTO');
    function pdf(pagina=1){
      const a=testo(crea('a','comando'),'PDF UFFICIALE 2024-25','double');
      a.href='https://www.uisp.it/ferrara/aree/biliardo/files/REG.%20DI%20GIOCO%20BILIARDO%20BOCCETTE%20ALL%E2%80%99ITALIANA%202024-25.pdf#page='+pagina;
      a.target='_blank';a.rel='noopener';
      return a;
    }
    indice.append(pdf(),scritta('Guida ai falli','conferma','double'));
    const temi=[
      ['ACCHITO',/^2:/],
      ['BOCCIATA',/^3\./],
      ['LANCIO E CONTATTI',/^4\.[A-F]$/],
      ['TURNI E MEZZERIA',/^4\.[G-K]$/],
      ['BUCHE E BIRILLI',/^4\.[L-Q]$/],
      ['VANTAGGIO',/^(Vantaggio|Art\. 4)/],
      ['COPPIE E TEMPI',/^(9|10)\./]
    ];
    for(const [nome,filtro] of temi){
      const voci=Object.entries(articoli).filter(([id])=>filtro.test(id));
      indice.append(pulsante(nome,()=>{
        const body=schermata(nome,regolamento);
        for(const [id,[,spiegazione]] of voci){
          const titolo=id.startsWith('2:')?'ART. 2':/^\d/.test(id)?'ART. '+id:id.toUpperCase();
          body.append(scritta(titolo,'riga titoloRegola','double'),scritta(spiegazione,'riga'));
        }
        body.append(pdf(voci[0][1][0]));
      }));
    }
  }
  return {gioca,impostazioni,regolamento,esci(){
    schermata('ESCI').append(scritta('Chiudi la scheda del browser per uscire.'));
  }};
}
