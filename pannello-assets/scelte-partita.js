(() => {
  const selectors=['#acchitoFaultChoice','#advantageChoice','#openingColorPanel','#resolutionErrorPanel','#jawReviewPanel'];
  const selector=selectors.join(',');
  const dialog=document.createElement('dialog');
  dialog.className='decisionDialog';dialog.setAttribute('aria-label','Scelta di gioco');
  dialog.innerHTML='<div class="decisionFrame"><div class="decisionHeader"><span class="decisionSignal" aria-hidden="true"></span><strong>Scelta di gioco</strong></div><div class="decisionContent"></div></div>';
  document.body.append(dialog);
  const content=dialog.querySelector('.decisionContent');
  dialog.addEventListener('cancel',e=>e.preventDefault());
  let current=null, scheduled=false;
  function refresh(){
    scheduled=false;
    const panels=[...document.querySelectorAll(selector)];
    for(const panel of panels)if(panel.parentElement!==content)content.append(panel);
    const visible=panels.filter(p=>!p.hidden);
    // Una sola decisione alla volta. Le altre restano disponibili in ordine.
    current=visible.includes(current)?current:visible[0]||null;
    for(const panel of panels)panel.classList.toggle('decisionCurrent',panel===current);
    if(current&&!dialog.open){
      dialog.showModal();
      current.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
    }else if(!current&&dialog.open)dialog.close();
  }
  function queue(){if(!scheduled){scheduled=true;queueMicrotask(refresh);}}
  const observer=new MutationObserver(records=>{
    if(records.some(r=>r.type==='attributes'&&r.target.matches(selector)||
      r.type==='childList'&&[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches(selector)||n.querySelector(selector)))))queue();
  });
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
  refresh();
})();
