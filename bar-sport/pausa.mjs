import {render} from './v03.mjs';

// La serie apre un documento di gioco distinto. Gli input del banco rimangono
// gli unici proprietari dei valori e degli eventi letti dal motore.
export function installaPausa(w,{prova,esci,ricomincia,messaggio,scarta,avvisoSalvataggio}){
  const doc=w.document;
  const cerca=s=>doc.querySelector(s);
  const menu=cerca('.matchMenu:not(.matchSetup):not(.ruleDialog)');
  const regola=cerca('.ruleDialog'),scelta=cerca('.decisionDialog'),avviso=cerca('.ruleNotice');
  const crea=(tag,cls='')=>Object.assign(doc.createElement(tag),{className:cls});
  const osserva=(el,fn,opts={childList:true,subtree:true})=>new w.MutationObserver(fn).observe(el,opts);
  const apertura=(el,fn)=>osserva(el,()=>{if(el.open)fn();},{attributes:true,attributeFilter:['open']});
  const testo=(el,s,stile='regular')=>{
    render(el,s,stile);
    return el;
  };
  const cambia=(el,value,evento='change')=>{
    if(el.type==='checkbox')el.checked=value;
    else el.value=value;
    el.dispatchEvent(new w.Event(evento,{bubbles:true}));
  };
  const annullaCarica=()=>w.boccetteAnnullaTocco?.();
  w.TeleRotella.renderNumber=(host,s)=>render(host,s,'double');
  let sospesa=false;
  w.boccetteInPausa=()=>sospesa||doc.hidden||menu.open||regola.open;
  const tiroInCorso=()=>w.boccetteTiroInCorso()||cerca('#newMatch').disabled;
  for(const el of [menu,scelta,regola,avviso])el.classList.add('tvPartita');
  menu.querySelector('.menuContents').hidden=true;
  menu.querySelector('.menuHeading').hidden=true;
  const pagina=crea('div','tvPagina');
  menu.append(pagina);
  let indietro=null,tornaStorico=false;
  function apri(titolo,ritorno=null){
    indietro=ritorno;
    menu.setAttribute('aria-label',titolo);
    const h=testo(crea('h2'),titolo,'mosaic');
    pagina.replaceChildren(h);
    menu.scrollTop=0;
    h.tabIndex=-1;
    h.focus({preventScroll:true});
  }
  function nota(s){
    const p=testo(crea('p'),s);
    pagina.append(p);
    return p;
  }
  function azione(nome,fn,disabilitato=false){
    const b=testo(crea('button'),nome,'double');
    b.type='button';
    b.disabled=disabilitato;
    b.addEventListener('click',fn);
    pagina.append(b);
    return b;
  }
  function torna(){azione('INDIETRO',indietro);}
  let daFreccia=false;
  function freccia(){
    if(menu.open)return;
    daFreccia=true;menu.showModal();
  }
  const back=crea('button','hudBack');
  back.type='button';
  back.setAttribute('aria-label','Indietro');
  back.innerHTML='<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24"><path d="M20 12H4M11 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  back.addEventListener('click',freccia);
  cerca('.matchTopDock').prepend(back);
  const viaScelta=testo(crea('button'),'INDIETRO','double');
  viaScelta.type='button';viaScelta.hidden=true;
  viaScelta.addEventListener('click',freccia);
  scelta.querySelector('.decisionFrame').append(viaScelta);

  function esegui(fn){
    if(tiroInCorso())return;
    const errore=fn();
    if(errore){
      apri('AVVISO',uscita);
      nota(errore).classList.add('tvErrore');
      azione('RIPRENDI',()=>menu.close());
      azione('RIPROVA',()=>esegui(fn));
      if(!prova&&avvisoSalvataggio()){
        azione('ESCI SENZA SALVARE',()=>{
          apri('USCIRE?',uscita);
          nota('Perderai i progressi non salvati in questa scheda. Resterà l’ultima copia disponibile.');
          azione('ANNULLA',uscita);
          azione('CONFERMA',scarta);
        });
      }
      azione('INDIETRO',uscita);
    }
  }
  function uscita(){
    apri(prova?'PROVA':'PARTITA');
    azione('RIPRENDI',()=>menu.close());
    const id=scelta.querySelector('.decisionCurrent')?.id;
    if(scelta.open&&['advantageChoice','jawReviewPanel','resolutionErrorPanel'].includes(id)){
      nota(id==='resolutionErrorPanel'?'Ripristina il tiro prima di salvare. Nessun punto assegnato.':
        'Completa la scelta prima di salvare o ricominciare il set.');
      return;
    }
    const occupato=tiroInCorso();
    if(occupato)nota('Riprendi e attendi la fine del tiro.');
    else if(!prova)nota('Per tornare al tavolo scegli Gioca e poi Riprendi serie.');
    if(prova)azione('ESCI DALLA PROVA',()=>lascia(uscita),occupato);
    else azione('SALVA ED ESCI',()=>esegui(()=>esci(true)),occupato);
    azione(prova?'RIPETI PROVA':'RICOMINCIA SET',()=>{
      apri(prova?'RIPETI PROVA?':'RICOMINCIA SET?',uscita);
      nota(prova?'Perderai il tentativo in corso.':'Perderai i punti e i tiri del set in corso. I set conclusi restano salvati.');
      azione('ANNULLA',uscita);
      azione('CONFERMA',()=>esegui(ricomincia));
    },occupato);
  }
  function lascia(tornaA){
    apri(prova?'LASCIA LA PROVA?':'LASCIA IL SET?',tornaA);
    nota(prova?'Il tentativo in corso verrà scartato.':messaggio());
    azione('ANNULLA',tornaA);
    azione('CONFERMA',()=>esegui(()=>esci()));
  }
  function principale(){
    apri('PAUSA');
    azione('RIPRENDI',()=>menu.close());
    if(!prova&&avvisoSalvataggio())nota(avvisoSalvataggio()).classList.add('tvErrore');
    azione('IMPOSTAZIONI',preferenze);
    azione('VISUALE',visuale);
    if(cerca('#pairsEnabled').checked)azione('COPPIA',coppia);
    azione('STORICO FALLI',storico);
    const inCorso=tiroInCorso();
    if(inCorso)nota('Per uscire riprendi e attendi la fine del tiro.');
    azione(prova?'ESCI DALLA PROVA':'LASCIA IL SET',()=>lascia(principale),inCorso);
  }
  function visuale(){
    apri('VISUALE',principale);
    const mostra=()=>bottoni.forEach(([b,originale])=>b.setAttribute('aria-pressed',originale.getAttribute('aria-pressed')));
    const bottoni=[...doc.querySelectorAll('.cameraChoice [data-view]')].map(originale=>
      [azione(originale.textContent.toUpperCase(),()=>{originale.click();mostra();}),originale]);
    mostra();torna();
  }
  function preferenze(){
    apri('IMPOSTAZIONI',principale);
    const difficolta=cerca('#gameDifficulty');
    const mira=azione('',()=>{
      cambia(difficolta,difficolta.options[(difficolta.selectedIndex+1)%difficolta.length].value);
      aggiorna();
    });
    for(const [id,nome] of [['showPreviousPower','ULTIMA POTENZA']]){
      const el=cerca('#'+id),etichetta=()=>nome+(el.checked?' SÌ':' NO');
      const b=azione(etichetta(),()=>{cambia(el,!el.checked);testo(b,etichetta(),'double');});
    }
    function aggiorna(){
      testo(mira,'MIRA '+difficolta.selectedOptions[0].text.toUpperCase(),'double');
    }
    aggiorna();
    azione('COME SI TIRA',()=>{
      apri('ONE TOUCH',preferenze);
      nota('Tocca il panno per spostare la boccia. Trascinala dal centro verso il basso per caricare, poi lascia per tirare.');
      nota('Sposta il dito a sinistra per mirare a destra e viceversa. Sul bordo in basso la carica continua.');
      nota('Per annullare torna a zero o passa sopra la boccia. Per dare effetto tienila premuta da ferma, sposta il punto e lascia.');
      nota('Principiante mostra il percorso di boccia e pallino. Medio segue la boccia fino al primo urto e il pallino se colpito direttamente. Esperto mostra la direzione. Campione non dà aiuti.');
      torna();
    });
    if(!cerca('#launchElevationField').hidden){
      azione('ALZATA '+cerca('#launchElevationRange').value+'°',alzata,tiroInCorso());
    }
    const confronto=cerca('#gameSettings a');
    if(confronto){
      const link=confronto.cloneNode(false);
      link.className='tvLink';
      pagina.append(testo(link,'CONFRONTA EFFETTI','double'));
    }
    torna();
  }
  function alzata(){
    apri('ALZATA',preferenze);
    const input=cerca('#launchElevationRange'),ruota=crea('tele-rotella');
    for(const k of ['min','max','value'])ruota.setAttribute(k,input[k]);
    ruota.setAttribute('aria-label','Alzata in gradi');
    pagina.append(ruota);
    const limiti=nota('Gradi da '+input.min+' a '+input.max);
    limiti.setAttribute('aria-live','polite');
    const ok=azione('APPLICA',()=>{
      if(!ruota.checkValidity())return;
      cambia(input,ruota.value,'input');preferenze();
    });
    const valida=()=>{
      ok.disabled=!ruota.checkValidity();
      limiti.classList.toggle('tvErrore',ok.disabled);
    };
    for(const tipo of ['input','change'])ruota.addEventListener(tipo,valida);
    torna();
  }
  function coppia(){
    apri('COPPIA',principale);
    const elenco=cerca('#pairsPlayer'),eccesso=cerca('#pairsExcess');
    nota('Compagno al tiro');
    for(const opzione of elenco.options){
      const b=azione(opzione.text,()=>{cambia(elenco,opzione.value);coppia();},elenco.disabled||opzione.disabled);
      b.setAttribute('aria-pressed',String(opzione.selected));
    }
    nota(cerca('#pairsStatus').textContent);
    azione('BOCCIA IN ECCESSO',()=>{menu.close();eccesso.click();},eccesso.disabled);
    torna();
  }
  function storico(){
    apri('STORICO FALLI',principale);
    const elenco=menu.querySelector('.menuContents > details:last-child > div');
    const righe=elenco.querySelectorAll('button');
    if(!righe.length)nota('Nessun fallo registrato.');
    for(const riga of righe)azione(riga.textContent.toUpperCase(),()=>{tornaStorico=true;riga.click();});
    torna();
  }
  // Al cambio di app il documento può essere congelato senza altri frame.
  // Salva solo il confine valido. Il tiro in movimento rimane fermo in memoria.
  let preparazioneModificata=false;
  for(const tipo of ['pointerdown','keydown','input','change'])
    doc.addEventListener(tipo,e=>{
      if(e.target.closest?.('#board,#launchElevationRange,#pairsPlayer'))
        preparazioneModificata=true;
    },true);
  w.addEventListener('boccette-shot-started',()=>{preparazioneModificata=false;});
  function sospendi(){
    if(sospesa||!w.frameElement?.isConnected||cerca('.matchSetup')?.open)return;
    sospesa=true;
    annullaCarica();
    if(!prova&&preparazioneModificata&&!tiroInCorso()&&w.boccetteSalva()&&!avvisoSalvataggio())
      preparazioneModificata=false;
  }
  function rientra(){
    if(!sospesa||doc.hidden)return;
    sospesa=false;
    if(!menu.open&&!regola.open&&!scelta.open)menu.showModal();
  }
  doc.addEventListener('visibilitychange',()=>doc.hidden?sospendi():rientra());
  w.addEventListener('pagehide',sospendi);
  w.addEventListener('pageshow',rientra);
  doc.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.defaultPrevented||menu.open||regola.open||scelta.open||cerca('dialog[open]'))return;
    e.preventDefault();
    if(!annullaCarica())menu.showModal();
  });
  scelta.addEventListener('cancel',()=>{if(!viaScelta.hidden)freccia();});
  menu.addEventListener('cancel',e=>{
    if(indietro){e.preventDefault();indietro();}
  });
  let avvertimento='';
  w.boccetteAvviso=msg=>{
    avvertimento=msg;
    if(!menu.open)menu.showModal();
    else avverti();
  };
  function avverti(){
    apri('AVVISO',principale);
    nota(avvertimento);avvertimento='';
    azione('CONTINUA',principale);
  }
  apertura(menu,()=>{
    annullaCarica();
    if(avvertimento)avverti();
    else if(daFreccia){daFreccia=false;uscita();}
    else if(tornaStorico){tornaStorico=false;storico();}
    else principale();
  });
  regola.addEventListener('close',()=>{if(tornaStorico&&!menu.open)menu.showModal();});
  apertura(regola,()=>{annullaCarica();regola.scrollTop=0;});

  // Conserva pulsanti, identificativi, ordine e gestori delle decisioni originali.
  // Il motore riscrive il testo quando cambia l'articolo o la parte interessata.
  function aggiornaTesti(root){
    for(const el of root.querySelectorAll('strong,button,p,.label,a.rulePdf')){
      if(el.querySelector('.tt,a')||!el.textContent.trim())continue;
      const titolo=el.closest('.menuHeading,.decisionHeader')&&el.matches('strong');
      const comando=el.matches('button,a');
      let s=el.textContent.trim();
      if(el.matches('#acchitoFaultChoice strong')){
        const posizioni={'center-high':'centrale alta','center-low':'centrale bassa',high:'alta',low:'bassa'};
        s=s.replace(/penitenza ((?:center-)?(?:high|low))\b/g,(_,id)=>'penitenza '+posizioni[id]);
      }
      if(el.matches('#resolutionErrorPanel button'))s='RIPRISTINA TIRO';
      if(el.matches('a.rulePdf')){
        el.setAttribute('aria-label',s);
        s='PDF 2024-25';
      }
      if(el.matches('.ruleOpen')){
        el.setAttribute('aria-label',s);
        const codici=s.split(' · Leggi')[0].replace(/^Fallo /,'');
        s=codici.length<=12?'FALLO '+codici+' / LEGGI':'FALLI / LEGGI';
      }
      testo(el,titolo||comando?s.toUpperCase():s,titolo?'mosaic':comando?'double':'regular');
    }
  }
  const titoli={
    openingColorPanel:'SCEGLI COLORE',acchitoFaultChoice:'ACCHITO',
    advantageChoice:'VANTAGGIO',resolutionErrorPanel:'TIRO SOSPESO',jawReviewPanel:'ESITO TIRO'
  };
  function titoloScelta(){
    const id=scelta.querySelector('.decisionCurrent')?.id;
    const h=scelta.querySelector('.decisionHeader strong');
    viaScelta.hidden=prova||!Object.hasOwn(titoli,id);
    if(id==='jawReviewPanel')w.boccetteInterruzione?.('revisione');
    const titolo=titoli[id]||'SCELTA DI GIOCO';
    if(h.textContent!==titolo){
      testo(h,titolo,'mosaic');
      h.tabIndex=-1;
      if(scelta.open&&!menu.open){h.focus({preventScroll:true});scelta.scrollTop=0;}
    }
  }
  osserva(scelta,titoloScelta,{subtree:true,attributes:true,attributeFilter:['class']});
  regola.setAttribute('aria-label','Regolamento');
  for(const el of [scelta,regola,avviso]){
    aggiornaTesti(el);
    osserva(el,()=>aggiornaTesti(el));
  }
}
