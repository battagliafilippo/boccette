(() => {
  const content=document.querySelector('.content'), stage=document.getElementById('tableRegion'),
    scores=document.getElementById('scoreRegion'),
    settings=document.getElementById('gameSettings'), camera=document.querySelector('.cameraChoice');
  if(!content||!stage||!scores||!settings||!camera)return;
  document.body.classList.add('matchScreen');
  const header=document.createElement('header');
  header.className='matchHUD';
  header.setAttribute('aria-label','Segnapunti elettronico');
  header.innerHTML=`
    <div class="scoreWindows">
      <img class="scoreEmblem" src="./pannello-assets/logo-segnapunti.jpg" alt="Logo Boccette">
      <div class="hudPlayer hudRed">
        <div class="hudIdentity"><span class="hudName">Rosso</span><i class="turnLamp" aria-label="Turno attivo"></i></div>
        <div class="ledWindow"><div id="hudRedScore" class="ledScore" aria-label="Punti rosso">0</div><div class="awardFlash ledScore" aria-hidden="true"></div></div>
        <div class="remainingDots" aria-label="Bocce residue"></div>
      </div>
      <div class="hudPlayer hudWhite">
        <div class="hudIdentity"><span class="hudName">Bianco</span><i class="turnLamp" aria-label="Turno attivo"></i></div>
        <div class="ledWindow"><div id="hudWhiteScore" class="ledScore" aria-label="Punti bianco">0</div><div class="awardFlash ledScore" aria-hidden="true"></div></div>
        <div class="remainingDots" aria-label="Bocce residue"></div>
      </div>
    </div>
    <button type="button" class="hudMenu" aria-label="Menu partita">⚙</button>`;
  const topDock=document.createElement('div');topDock.className='matchTopDock';
  content.prepend(topDock);topDock.append(header);
  const slot=document.createElement('div');slot.className='playScene';
  stage.before(slot);slot.append(stage);
  const menuButton=header.querySelector('.hudMenu');topDock.append(menuButton);
  const dialog=document.createElement('dialog');dialog.className='matchMenu';
  dialog.innerHTML='<div class="menuHeading"><strong>Menu partita</strong><button type="button" class="menuClose">Chiudi</button></div><div class="menuContents"></div>';
  document.body.append(dialog);
  const contents=dialog.querySelector('.menuContents');
  scores.hidden=true;
  contents.append(scores);
  const pairPanel=document.getElementById('pairsPanel');
  const pairToggle=document.getElementById('pairsEnabled');
  if(pairPanel&&pairToggle){
    contents.append(pairPanel);
    pairToggle.closest('label').hidden=true;
    const updatePairMenu=()=>{pairPanel.hidden=!pairToggle.checked;};
    pairToggle.addEventListener('change',updatePairMenu);updatePairMenu();
  }
  const names=document.createElement('fieldset');
  names.className='playerNames';names.innerHTML='<legend>Giocatori</legend><label>Giocatore 1 <input id="nameRed" type="text" maxlength="18" placeholder="Giocatore 1" autocapitalize="words" autocomplete="off" spellcheck="false" enterkeyhint="next"></label><label>Giocatore 2 <input id="nameWhite" type="text" maxlength="18" placeholder="Giocatore 2" autocapitalize="words" autocomplete="off" spellcheck="false" enterkeyhint="done"></label>';
  for(const input of names.querySelectorAll('input')){
    let previousValue='';
    input.addEventListener('focus',()=>{previousValue=input.value;input.value='';});
    input.addEventListener('blur',()=>{
      if(!input.value.trim()&&previousValue){input.value=previousValue;input.dispatchEvent(new Event('input',{bubbles:true}));}
    });
    input.addEventListener('keydown',e=>{
      if(e.key!=='Enter'||e.isComposing)return;
      e.preventDefault();
      if(input.id==='nameRed'&&!cpuMode)names.querySelector('#nameWhite').focus();else input.blur();
    });
  }
  const cpuMode=new URLSearchParams(location.search).get('cpu')==='1';
  if(cpuMode){
    const cpuName=names.querySelector('#nameWhite');
    cpuName.value='CPU';cpuName.disabled=true;
  }
  let colorsByPlayer=null;
  const playerName=id=>{
    const first=id==='player-self',value=names.querySelector(first?'#nameRed':'#nameWhite').value.trim();
    return value||(first?'Giocatore 1':'Giocatore 2');
  };
  window.boccettePlayerName=playerName;
  const nameMeasure=document.createElement('canvas').getContext('2d');
  function fitNames(){
    const labels=[...header.querySelectorAll('.hudName')];
    const available=Math.min(...labels.map(el=>el.parentElement.clientWidth-24));
    if(available<=0||!nameMeasure)return;
    const maxSize=Math.min(16,Math.max(10,innerWidth*.03));
    const measure=(s,size)=>{nameMeasure.font='italic 700 '+size+'px system-ui, sans-serif';return nameMeasure.measureText(s).width;};
    const full=labels.map(el=>el.dataset.fullName||el.textContent);
    let size=maxSize;
    while(size>10&&full.some(s=>measure(s,size)>available))size=Math.max(10,size-.5);
    labels.forEach((el,i)=>{
      let text=full[i];
      if(measure(text,size)>available){
        const words=text.split(/\s+/);
        if(words.length>1){const last=words.pop();text=words.join(' ')+' '+last[0]+'.';}
        if(measure(text,size)>available){
          const chars=Array.from(text);
          while(chars.length>1&&measure(chars.join('')+'…',size)>available)chars.pop();
          text=chars.join('')+'…';
        }
      }
      el.style.fontSize=size+'px';el.textContent=text;el.setAttribute('aria-label',full[i]);el.title=full[i];
    });
  }
  function syncNames(){
    for(const [color,key,index] of [['Red','red',0],['White','white',1]]){
      const swapped=colorsByPlayer?.['player-opponent']==='red';
      const id=index===(swapped?1:0)?'player-self':'player-opponent';
      const player=header.querySelector('.hud'+color);
      player.dataset.ballColor=colorsByPlayer?.[id]||key;
      const label=header.querySelector('.hud'+color+' .hudName');
      // Il primo ridimensionamento del tavolo può arrivare dopo l'assegnazione.
      const nome=playerName(id);
      label.dataset.fullName=nome;label.title=nome;label.setAttribute('aria-label',nome);
      label.textContent=nome;
    }
    fitNames();
  }
  const nameObserver=new ResizeObserver(fitNames);
  header.querySelectorAll('.hudIdentity').forEach(el=>nameObserver.observe(el));
  window.addEventListener('boccette-player-colors',e=>{colorsByPlayer=e.detail;syncNames();});
  settings.open=true;
  contents.append(camera,settings);
  const restart=document.createElement('button');
  restart.type='button';restart.className='menuRestart';restart.textContent='Nuova partita';
  contents.append(restart);
  const open=()=>{if(!dialog.open&&started)dialog.showModal();};
  menuButton.addEventListener('click',open);
  dialog.querySelector('.menuClose').addEventListener('click',()=>dialog.close());
  names.addEventListener('input',syncNames);
  syncNames();
  const setup=document.createElement('dialog');setup.className='matchMenu matchSetup';
  setup.innerHTML='<div class="menuHeading"><strong>Preparazione partita</strong><button type="button" class="setupBack">Chiudi</button></div><div class="menuContents"></div>';
  document.body.append(setup);
  const setupContents=setup.querySelector('.menuContents');
  const target=document.getElementById('matchTarget');
  const pairs=document.getElementById('pairsEnabled');
  const setupRules=document.createElement('fieldset');
  setupRules.innerHTML='<legend>Regole partita</legend><label>Punti per vincere <input type="number" min="1" step="1" inputmode="numeric" class="setupTarget" placeholder="Senza soglia"></label><label><input type="checkbox" class="setupPairs"> Partita a coppie</label>';
  const targetEdit=setupRules.querySelector('.setupTarget'),pairsEdit=setupRules.querySelector('.setupPairs');
  const cpuLevel=cpuMode?document.createElement('select'):null;
  if(cpuMode){
    pairsEdit.disabled=true;
    pairsEdit.closest('label').hidden=true;
    const label=document.createElement('label');
    label.textContent='Difficoltà della CPU';
    cpuLevel.className='cpuLevel';
    ['Principiante','Intermedio','Avanzato','Esperto'].forEach((name,i)=>{
      cpuLevel.add(new Option(name,String(i+1)));
    });
    cpuLevel.value='4';
    label.append(cpuLevel);setupRules.append(label);
  }
  const setupView=document.createElement('div');setupView.className='setupView';
  const setupSettings=document.createElement('div');setupSettings.className='setupSettings';
  const start=document.createElement('button');start.type='button';start.className='setupStart';start.textContent='Inizia partita';
  setupContents.append(names,setupRules,setupView,setupSettings,start);
  // Gli stessi controlli mantengono i collegamenti originali al motore.
  let started=false,committed=false,previous=null;
  function prepare(){
    committed=false;
    previous={red:names.querySelector('#nameRed').value,white:names.querySelector('#nameWhite').value,view:stage.dataset.camera,
      fields:[...settings.querySelectorAll('select,input[type="checkbox"]')].map(el=>[el,el.type==='checkbox'?el.checked:el.value])};
    if(cpuMode)previous.cpuLevel=cpuLevel.value;
    targetEdit.value=target.value;pairsEdit.checked=cpuMode?false:pairs.checked;
    setupView.append(camera);setupSettings.append(settings);settings.open=true;
    setup.querySelector('.setupBack').hidden=!started;
    setup.showModal();
  }
  function restore(){
    if(!committed&&previous){
      if(cpuMode)cpuLevel.value=previous.cpuLevel;
      for(const [color,value] of [['Red',previous.red],['White',previous.white]]){
        const input=names.querySelector('#name'+color);input.value=value;input.dispatchEvent(new Event('input'));
      }
      camera.querySelector('[data-view="'+previous.view+'"]')?.click();
      for(const [el,value] of previous.fields){
        if(el.type==='checkbox')el.checked=value;else el.value=value;
        el.dispatchEvent(new Event('change',{bubbles:true}));
      }
    }
    contents.insertBefore(camera,restart);
    contents.insertBefore(settings,restart);
  }
  setup.addEventListener('close',restore);
  setup.querySelector('.setupBack').addEventListener('click',()=>setup.close());
  setup.addEventListener('cancel',e=>{if(!started)e.preventDefault();});
  restart.addEventListener('click',()=>{
    if(document.getElementById('newMatch').disabled)return;
    dialog.close();prepare();
  });
  start.addEventListener('click',()=>{
    if(!targetEdit.reportValidity())return;
    if(started&&!window.confirm('Iniziare una nuova partita? Il punteggio attuale verrà azzerato.'))return;
    target.value=targetEdit.value;target.dispatchEvent(new Event('input',{bubbles:true}));
    document.activeElement?.blur();
    committed=true;started=true;setup.close();document.getElementById('newMatch').click();
    // Il cambio di formazione è ammesso in apertura, dopo il reset della mano precedente.
    if(pairs.checked!==pairsEdit.checked)pairs.click();
    window.dispatchEvent(new Event('boccette-match-started'));
  });
  // Il primo avvio presenta la configurazione prima di accedere al tavolo.
  prepare();
  if(location.hash==='#gameSettings'){
    const first=settings.querySelector('#gameDifficulty');
    first.focus({preventScroll:true});
    first.scrollIntoView({block:'center'});
  }
  // Matrice LED a punti, con gli stessi caratteri per entrambi i giocatori.
  const glyphs={
    '0':['11111','10001','10001','10001','10001','10001','11111'],
    '1':['00100','01100','00100','00100','00100','00100','01110'],
    '2':['11111','00001','00001','11111','10000','10000','11111'],
    '3':['11111','00001','00001','11111','00001','00001','11111'],
    '4':['10001','10001','10001','11111','00001','00001','00001'],
    '5':['11111','10000','10000','11111','00001','00001','11111'],
    '6':['11111','10000','10000','11111','10001','10001','11111'],
    '7':['11111','00001','00001','00010','00100','00100','00100'],
    '8':['11111','10001','10001','11111','10001','10001','11111'],
    '9':['11111','10001','10001','11111','00001','00001','11111'],
    '-':['00000','00000','00000','11111','00000','00000','00000']
  };
  function led(el,value,compact=false){
    const text=compact?String(value):String(value).padStart(3,'0');el.setAttribute('aria-label','Punti '+value);
    el.innerHTML=[...text].map(d=>{
      const rows=glyphs[d]||glyphs['0'];let dots='';
      rows.forEach((row,y)=>[...row].forEach((v,x)=>{
        dots+='<circle class="'+(v==='1'?'lit':'dim')+'" cx="'+(3+x*6)+'" cy="'+(3+y*6)+'" r="2.05"/>';
      }));
      return '<svg viewBox="0 0 30 42" aria-hidden="true">'+dots+'</svg>';
    }).join('');
  }
  const state={};
  for(const color of ['Red','White']){
    const el=header.querySelector('#hud'+color+'Score'),flash=el.nextElementSibling;
    state[color]={shown:0,target:0,timer:null,el,flash};led(el,0);
  }
  // I totali ripresi non sono punti appena guadagnati.
  window.addEventListener('boccette-totali-ripresi',()=>{
    for(const color of ['Red','White']){
      const s=state[color];
      clearTimeout(s.timer);s.timer=null;
      s.target=s.shown=Number(document.getElementById('matchScore'+color).textContent);
      s.flash.classList.remove('flashing');led(s.el,s.shown);
    }
  });
  function score(color,value){
    const s=state[color];if(!Number.isFinite(value)||value===s.target)return;
    const previous=s.target;s.target=value;
    clearTimeout(s.timer);
    if(value<=s.shown||value<previous||value===0){
      s.shown=value;s.flash.classList.remove('flashing');led(s.el,value);return;
    }
    const delta=value-previous;
    s.shown=value;
    led(s.el,value);
    led(s.flash,delta);s.flash.classList.remove('flashing');
    void s.flash.offsetWidth;s.flash.classList.add('flashing');
    s.timer=setTimeout(()=>{
      s.shown=s.target;led(s.el,s.shown);s.flash.classList.remove('flashing');s.timer=null;
    },2600);
  }
  function sync(){
    for(const color of ['Red','White']){
      const source=document.getElementById('matchScore'+color);
      if(source)score(color,Number(source.textContent));
    }
    const turn=document.getElementById('turnIndicator')?.textContent||'';
    for(const [color,label] of [['Red','Rosso'],['White','Bianco']]){
      const player=header.querySelector('.hud'+color),active=turn.includes('· '+label);
      player.classList.toggle('isTurn',active);
      player.querySelector('.turnLamp').hidden=!active;
    }
  }
  for(const id of ['matchScoreRed','matchScoreWhite','turnIndicator']){
    const el=document.getElementById(id);if(el)new MutationObserver(sync).observe(el,{childList:true,subtree:true,characterData:true});
  }
  function reserves(e){
    for(const [color,count] of [['Red',e.detail.self],['White',e.detail.opponent]]){
      const dots=header.querySelector('.hud'+color+' .remainingDots');
      const n=Math.max(0,Math.min(4,Number(count)||0));
      if(dots.dataset.count===String(n))continue;
      dots.dataset.count=String(n);dots.setAttribute('aria-label','Bocce da giocare: '+n);
      dots.innerHTML=Array.from({length:n},()=>'<i class="remaining" aria-hidden="true"></i>').join('');
    }
  }
  window.addEventListener('boccette-reserves',reserves);
  reserves({detail:{self:4,opponent:4}});
  sync();
  let fitFrame=0,lastWidth=-1,lastCamera='';
  function fit(){
    const camera=stage.dataset.camera;
    const ratio=camera==='circolo'?738/837:700/1300;
    const css=getComputedStyle(content),box=content.getBoundingClientRect();
    const w=box.width-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
    const h=box.height-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom);
    const top=Math.min(w,(h-header.getBoundingClientRect().height)*ratio);
    // Affianca solo quando si guadagna superficie e restano almeno 320 px
    // al gruppo segnapunti con i due pulsanti speculari e 8 px di distanza.
    const side=Math.min(w-328,h*ratio);
    const affiancato=w>h&&side>top&&side>0;
    const width=Math.max(1,affiancato?side:top);
    if(affiancato){
      const dock=Math.min(Math.max(390,width+96),w-width-8);
      content.style.setProperty('--dock-width',dock+'px');
    }
    content.toggleAttribute('data-affiancato',affiancato);
    if(width===lastWidth&&camera===lastCamera)return;
    lastWidth=width;lastCamera=camera;
    stage.style.width=width+'px';
    header.style.width='min('+width+'px, calc(100% - 96px))';
    content.style.setProperty('--table-width',width+'px');
    cancelAnimationFrame(fitFrame);
    fitFrame=requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
  }
  const dimensioni=new ResizeObserver(fit);
  dimensioni.observe(content);
  dimensioni.observe(header);
  new MutationObserver(fit).observe(stage,{attributes:true,attributeFilter:['data-camera']});
  fit();
})();
