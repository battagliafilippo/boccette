// Consultazione del regolamento senza modificare lo stato della partita.
(() => {
  const rules=window.BoccetteArticoli;
  const notice=document.createElement('div');
  notice.className='ruleNotice';notice.hidden=true;
  const button=document.createElement('button');
  button.type='button';button.className='ruleOpen';
  button.setAttribute('aria-haspopup','dialog');
  const dismiss=document.createElement('button');
  dismiss.type='button';dismiss.className='ruleDismiss';dismiss.textContent='×';
  dismiss.setAttribute('aria-label','Chiudi avviso del fallo');
  notice.append(button,dismiss);
  let timer=0, current=[], history=[];
  const dialog=document.createElement('dialog');
  dialog.className='matchMenu ruleDialog';
  dialog.innerHTML='<div class="menuHeading"><strong>Regolamento</strong><button type="button" class="menuClose">Chiudi</button></div><div class="ruleDetails"></div><p><a class="rulePdf" target="_blank" rel="noopener">Apri il regolamento ufficiale 2024–25</a></p>';
  document.body.append(dialog);
  const style=document.createElement('style');
  style.textContent=`
    .matchScreen .ruleNotice:not([hidden]){
      position:absolute;z-index:8;top:calc(100% + 5px);left:50%;transform:translateX(-50%);
      display:flex;align-items:center;width:max-content;max-width:95vw;
      border:1px solid #c09b5f;border-radius:8px;background:#282018;color:#ffe4ae;
      box-shadow:0 3px 8px #0008;overflow:hidden;
    }
    .ruleNotice[hidden]{display:none!important}
    .ruleNotice button{border:0;background:transparent;color:inherit;cursor:pointer}
    .ruleNotice .ruleOpen{font:600 14px/1.2 system-ui,sans-serif;padding:8px 10px;min-height:44px}
    .ruleNotice .ruleDismiss{font:24px/1 system-ui,sans-serif;min-width:44px;min-height:44px;border-left:1px solid #80613d}
    .ruleDialog .rulePdf{color:#ffe0a2;text-decoration:underline}
    .ruleDialog p{line-height:1.45}
  `;
  document.head.append(style);
  (document.querySelector('.matchScreen .matchTopDock')||document.body).append(notice);
  function hide(){clearTimeout(timer);notice.hidden=true;}
  function showDetails(articles){
    const details=dialog.querySelector('.ruleDetails');
    details.replaceChildren();
    articles.forEach(a=>{
      const p=document.createElement('p');
      const label=a.startsWith('2:')?'Articolo 2 · '+rules[a][1]:
        (a==='Vantaggio'?'Vantaggio':'Articolo '+a)+' — '+rules[a][1];
      p.textContent=label;details.append(p);
    });
    dialog.querySelector('.rulePdf').href='https://www.uisp.it/ferrara/aree/biliardo/files/REG.%20DI%20GIOCO%20BILIARDO%20BOCCETTE%20ALL%E2%80%99ITALIANA%202024-25.pdf#page='+rules[articles[0]][0];
    hide();if(!dialog.open)dialog.showModal();
  }
  dismiss.addEventListener('click',hide);
  dialog.querySelector('.menuClose').addEventListener('click',()=>dialog.close());
  button.addEventListener('click',()=>{if(current.length)showDetails(current);});
  const menu=document.querySelector('.matchMenu:not(.matchSetup) .menuContents');
  if(menu){
    const section=document.createElement('details'), summary=document.createElement('summary'), list=document.createElement('div');
    summary.textContent='Storico dei falli';section.append(summary,list);menu.append(section);
    function renderHistory(){
      list.replaceChildren();
      if(!history.length){const p=document.createElement('p');p.textContent='Nessun fallo registrato.';list.append(p);return;}
      history.forEach((articles,i)=>{
        const b=document.createElement('button');b.type='button';
        b.textContent=(history.length-i)+'. '+[...new Set(articles.map(a=>a.startsWith('2:')?'2':a))].join(', ')+' · Leggi';
        b.addEventListener('click',()=>{const parent=section.closest('dialog');if(parent?.open)parent.close();showDetails(articles);});
        list.append(b);
      });
    }
    renderHistory();
    window.addEventListener('boccette-foul-explained',()=>queueMicrotask(renderHistory));
    window.boccetteStorico=()=>history.slice(0,100);
    window.addEventListener('boccette-match-started',()=>{
      const righe=window.boccetteRipresa?.()?.falli||[];
      history=righe.map(r=>r.filter(a=>Object.hasOwn(rules,a))).filter(r=>r.length);
      hide();renderHistory();
    });
  }
  window.addEventListener('boccette-foul-explained',e=>{
    const articles=[...new Set(e.detail?.articles||[e.detail?.article])].filter(a=>rules[a]);
    if(!articles.length)return;
    current=articles;history.unshift(articles.slice());
    const labels=[...new Set(articles.map(a=>a.startsWith('2:')?'2':a))];
    button.textContent='Fallo '+labels.join(', ')+' · Leggi la regola';
    clearTimeout(timer);notice.hidden=false;
    timer=setTimeout(hide,4000);
  });
  window.addEventListener('boccette-shot-started',()=>{
    hide();
  });
})();
