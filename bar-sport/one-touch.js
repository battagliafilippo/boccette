"use strict";
// Un solo puntatore proprietario. Il motore conserva angolo, potenza ed effetto.
window.installaOneTouch=function(canvas,game){
  const view=window.BoccetteTableView,guide=window.mirinoBoccette(game,canvas);
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  let g=null,hold,feedback,until=0;
  const dirty=()=>{window.boccetteNeedsPaint=true;};
  const notify=s=>{feedback=s;until=performance.now()+600;dirty();};
  function point(e){
    const r=g.rect;
    return {x:(e.clientX-r.left)*canvas.clientWidth/r.width,y:(e.clientY-r.top)*canvas.clientHeight/r.height};
  }
  function place(p){
    const z=game.zone(),w=view.unproject(p.x,p.y);
    if(!z||!w||w.y>1.27||w.y<0||!game.position(w.x,z.minY===z.maxY?z.minY:w.y,false)){
      notify("PUNTO NON VALIDO");return;
    }
    feedback=null;g.moved=true;
  }
  function current(){
    return g&&game.zone()?.ball===g.ball&&game.available();
  }
  function start(e){
    if(g||!e.isPrimary||e.button!==0||!game.available())return;
    const z=game.zone();
    if(!z)return;
    const b=z.ball,center=game.screen(b.x,b.y),rect=canvas.getBoundingClientRect();
    canvas.setPointerCapture(e.pointerId);e.preventDefault();
    feedback=null;
    g={id:e.pointerId,rect,center,ball:b,origin:{x:b.x,y:b.y},startAngle:game.angle,
      raw:0,dx:0,dy:0,edge:0,side:0,prev:performance.now()};
    g.start=g.p=point(e);
    const r=b.r*view.sizeAt(b.x,b.y);
    if(Math.hypot(center.x-g.p.x,center.y-g.p.y)>Math.max(17,r+6)){
      g.phase="position";place(g.p);return;
    }
    g.phase="hold";
    hold=setTimeout(()=>{
      if(!current())return cancel();
      g.phase="spin";g.spin=game.effect;g.radius=clamp(canvas.clientWidth*.17,40,70);
      dirty();
    },440);
  }
  function adjust(angle,power){
    const a=clamp(angle,-90,90);
    g.raw=clamp(power,0,1);
    const value=g.raw>0?Math.max(.015,g.raw):0;
    if(a!==game.angle||value!==game.power){
      game.aim(a,value);guide.change();dirty();
    }
  }
  function disarm(){
    if(g.phase!=="cancel")notify("ANNULLATO");
    g.phase="cancel";g.auto=false;g.edge=g.side=0;
    adjust(game.angle,0);
  }
  // Il guadagno dipende dalla distanza percorsa, mai dalla frequenza degli eventi.
  // Al cambio di verso si torna alla regolazione fine.
  function delta(axis,d){
    if(!d)return 0;
    const old=g[axis]*d>0?Math.abs(g[axis]):0;
    g[axis]=Math.sign(d)*(old+Math.abs(d));
    const a=axis==="dx",span=a?36:48;
    const gain=x=>{
      const fine=a ? .01 : .001,full=a ? .85 : .0055;
      const u=Math.max(0,x-3);
      return x*fine+(full-fine)*(u<=span?u*u/(2*span):u-span/2);
    };
    return Math.sign(d)*(gain(Math.abs(g[axis]))-gain(old));
  }
  function move(e){
    if(!g||e.pointerId!==g.id)return;
    if(!current())return cancel();
    const p=point(e),now=performance.now();
    if(g.phase==="position"){
      if(p.x!==g.p.x||p.y!==g.p.y)place(p);
      g.p=p;return;
    }
    if(g.phase==="spin"){
      const k=Math.min(g.radius*.82,Math.max(14,canvas.clientHeight-g.start.y-3),Math.max(14,g.start.x-3),Math.max(14,canvas.clientWidth-g.start.x-3));
      let x=game.effect.x+(p.x-g.start.x)/k,y=game.effect.y-(p.y-g.start.y)/k;
      const n=Math.hypot(x,y);
      g.spin=n<.075?{x:0,y:0}:{x:x/Math.max(1,n),y:y/Math.max(1,n)};
      g.p=p;dirty();return;
    }
    if(g.phase==="hold"){
      if(Math.hypot(p.x-g.start.x,p.y-g.start.y)<4)return;
      clearTimeout(hold);g.phase="aim";dirty();
    }
    let dx=p.x-g.p.x,dy=p.y-g.p.y;
    if(dx===0&&dy===0)return;
    g.p=p;
    if(p.y<g.center.y-18){disarm();return;}
    if(g.phase==="cancel"){
      if(p.y<g.center.y-3||dy<=0)return;
      dy=Math.min(dy,p.y-g.center.y+3);
      if(dy<3){g.p={x:p.x,y:p.y-dy};return;}
      g.phase="aim";feedback=null;g.dx=g.dy=0;g.rearmed=true;
    }
    if(Math.abs(dx)<Math.abs(dy)*.055)dx=0;
    if(Math.abs(dy)<Math.abs(dx)*.055)dy=0;
    const a=game.angle-delta("dx",dx);
    let power=g.raw+delta("dy",dy);
    if((power<=1e-8||dy<0&&!g.auto&&p.y<=g.start.y)&&g.raw>0){disarm();return;}
    if(!g.raw&&!g.rearmed){
      const dyStart=p.y-g.start.y;
      power=dyStart>=4&&dy>0?Math.max(power,.004):0;
    }
    adjust(a,power);
    const near=p.y>=canvas.clientHeight-Math.max(18,canvas.clientHeight*.045);
    if(!near||dy<0)g.edge=0;
    else if(dy>0&&g.raw&&!g.edge)g.edge=now+180;
    const side=p.x<12?1:p.x>canvas.clientWidth-12?-1:0;
    if(!side||dx*side>0)g.side=0;
    else if(!g.side&&dx){g.side=side;g.sideAt=now+230;}
  }
  function tick(now){
    if(feedback&&now>until){feedback=null;dirty();}
    if(!g)return;
    if(g.phase==="aim"){
      const dt=clamp(now-g.prev,0,40);
      if(g.side&&now>g.sideAt)adjust(game.angle+g.side*dt*.066,g.raw);
      if(g.edge&&now>g.edge){
        // Il limite di 40 ms della mira rallentava la carica sui browser con pochi frame.
        // Conta solo il tempo trascorso nella zona attiva, mai quello di una sospensione.
        const elapsed=now-Math.max(g.prev,g.edge);
        if(elapsed>0&&!document.hidden){
          g.auto=true;adjust(game.angle,g.raw+Math.min(elapsed,500)*.00048);
        }
      }
      if(game.power>0)guide.request();
    }
    g.prev=now;
  }
  function finish(ok){
    const s=g;
    if(!s)return false;
    g=null;clearTimeout(hold);guide.clear();dirty();
    if(canvas.hasPointerCapture(s.id))canvas.releasePointerCapture(s.id);
    if(s.phase==="position"){
      if(s.moved&&game.zone()?.ball===s.ball){
        const p=ok?s.ball:s.origin;game.position(p.x,p.y,ok);
      }
    }else if(ok&&s.phase==="spin"){
      game.effectSet(s.spin.x,s.spin.y);notify(s.spin.x||s.spin.y?"EFFETTO":"CENTRO");
    }else if(ok&&s.phase==="aim"&&game.power>0){
      feedback=null;game.fire();
    }else{
      if(s.phase==="aim"||s.phase==="cancel")notify("ANNULLATO");
      game.aim(ok?game.angle:s.startAngle,0);
    }
    return true;
  }
  function cancel(){return finish(false);}
  canvas.style.touchAction="none";
  canvas.style.webkitTouchCallout="none";
  canvas.style.webkitUserSelect="none";
  // Blocca il trascinamento nativo solo per contatti iniziati sul panno.
  // La rotella e le pagine di pausa devono restare scorrevoli.
  canvas.addEventListener("touchmove",e=>{
    if(e.cancelable)e.preventDefault();
  },{passive:false});
  canvas.addEventListener("contextmenu",e=>e.preventDefault());
  canvas.addEventListener("pointerdown",start);
  canvas.addEventListener("pointermove",move);
  canvas.addEventListener("pointerup",e=>{
    if(g?.id!==e.pointerId)return;
    move(e);finish(Boolean(current()));
  });
  for(const name of ["pointercancel","lostpointercapture"])
    canvas.addEventListener(name,e=>{if(g?.id===e.pointerId)cancel();});
  window.addEventListener("pointerdown",e=>{if(g&&e.pointerId!==g.id)cancel();},true);
  for(const name of ["blur","pagehide","orientationchange","resize"])window.addEventListener(name,cancel);
  document.addEventListener("visibilitychange",cancel);
  document.addEventListener("freeze",cancel);
  return {cancel,tick,get phase(){return g?.phase||"idle";},
    draw(ctx){if(g?.phase==="aim"&&game.power)guide.draw(ctx,g.ball);},
    overlay(ctx){guide.overlay(ctx,g,feedback);},
    inspect(){
      const b=game.zone()?.ball;
      return {phase:g?.phase||"idle",angle:game.angle,power:game.power,effect:game.effect,
        ball:b&&{...game.screen(b.x,b.y),id:b.id,r:view.sizeAt(b.x,b.y)*b.r},
        level:game.level,preview:guide.result()};
    }
  };
};
