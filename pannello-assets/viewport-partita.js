// Allinea la partita all'area effettivamente visibile dopo la tastiera mobile.
(() => {
  const root=document.documentElement;
  let frame=0,lastHeight=0,lastTop=-1;
  function apply(){
    frame=0;
    const host=window.frameElement;
    if(host){
      const css=host.ownerDocument.defaultView.getComputedStyle(host);
      for(const lato of ['top','right','bottom','left']){
        const nome='--v06-safe-'+lato;
        const valore=css.getPropertyValue(nome).trim();
        if(valore&&root.style.getPropertyValue(nome)!==valore)root.style.setProperty(nome,valore);
      }
    }
    const vv=window.visualViewport;
    const height=Math.round(vv?.height||document.documentElement.clientHeight||window.innerHeight);
    const top=Math.max(0,Math.round(vv?.offsetTop||0));
    if(height<100||(height===lastHeight&&top===lastTop))return;
    lastHeight=height;lastTop=top;
    root.style.setProperty('--match-height',height+'px');
    root.style.setProperty('--match-top',top+'px');
    window.dispatchEvent(new Event('resize'));
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(apply);}
  function reset(){
    window.scrollTo(0,0);schedule();
    // Safari può aggiornare il viewport dopo la chiusura della tastiera.
    setTimeout(()=>{window.scrollTo(0,0);schedule();},350);
  }
  window.addEventListener('resize',schedule);
  window.visualViewport?.addEventListener('resize',schedule);
  window.visualViewport?.addEventListener('scroll',schedule);
  window.addEventListener('boccette-match-started',reset);
  schedule();
})();
