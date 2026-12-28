"use strict";
window.mirinoBoccette=function(game,canvas){
  let worker,version=0,requested=-1,data=null,failed=false,font;
  const screen=p=>game.screen(p.x,p.y);
  import("./v03.mjs").then(m=>{font=m.disegno;window.boccetteNeedsPaint=true;});
  // La direzione dipende dal dito, gli urti e il punto di arresto solo dal motore.
  let extent=0,changedAt=0,active=false;
  function change(){
    version++;data=null;changedAt=performance.now();
    if(active){worker.postMessage({cancel:true});active=false;}
  }
  function clear(){change();extent=0;}
  function request(){
    if(failed||requested===version||!["easy","medium"].includes(game.level))return;
    if(!worker){
      try{worker=new Worker("./bar-sport/previsione.js");}
      catch{failed=true;window.boccetteNeedsPaint=true;return;}
      worker.onmessage=e=>{
        if(e.data.id!==version)return;
        active=!!e.data.partial;
        data=e.data;window.boccetteNeedsPaint=true;
      };
      worker.onerror=()=>{failed=true;window.boccetteNeedsPaint=true;};
    }
    // Accorpa i movimenti ravvicinati senza ritardare il disegno nel frame corrente.
    if(performance.now()-changedAt<32)return;
    const job=game.preview(version);
    if(job){worker.postMessage({...job,stream:true});active=true;}
    requested=version;
  }
  function circle(ctx,p,r,fill=false){
    ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);
    if(fill)ctx.fill();else ctx.stroke();
  }
  function draw(ctx,b){
    if(game.level==="champion")return;
    let path=data;
    const short=game.level==="hard";
    if(short||!path?.points.length||path.partial&&!path.impacts.length){
      const a=game.angle*Math.PI/180,x=Math.sin(a),y=Math.cos(a);
      // Solo direzione durante il calcolo, senza simulare rimbalzi o arresti.
      const length=short ? .20 : Math.max(.20,extent||.55);
      const d=Math.max(0,Math.min(length,y>0?(2.54-b.y-b.r)/y:Infinity,x>0?(1.27-b.x-b.r)/x:x<0?(b.r-b.x)/x:Infinity));
      path={points:[b,{x:b.x+x*d,y:b.y+y*d}],impacts:[]};
    }else{
      const end=path.impacts[0]||path.points.at(-1);
      extent=Math.hypot(end.x-b.x,end.y-b.y);
    }
    ctx.save();ctx.lineWidth=1.15;ctx.strokeStyle=ctx.fillStyle="#fff";ctx.setLineDash([]);
    ctx.beginPath();
    const pathClip=new Path2D();
    pathClip.rect(0,0,canvas.clientWidth,canvas.clientHeight);
    for(const pt of [...path.impacts,...(path.stop?[path.stop]:[])]){
      const p=screen(pt),r=b.r*window.BoccetteTableView.sizeAt(pt.x,pt.y);
      pathClip.moveTo(p.x+r,p.y);pathClip.arc(p.x,p.y,r,0,Math.PI*2,true);
    }
    ctx.save();ctx.clip(pathClip);
    for(const pt of path.points){const p=screen(pt);ctx.lineTo(p.x,p.y);}
    ctx.stroke();ctx.restore();
    function marker(pt){
      const p=screen(pt),r=b.r*window.BoccetteTableView.sizeAt(pt.x,pt.y);
      circle(ctx,p,r);
      if(pt===path.stop)circle(ctx,p,Math.max(1.35,r*.18),true);
    }
    path.impacts.forEach(marker);if(path.stop)marker(path.stop);
    ctx.restore();
  }
  const glyphs=new Map();
  function label(ctx,text,x,y,h,max){
    if(!font)return;
    if(!glyphs.has(text)){
      const box=font(text,"regular");
      if(glyphs.size>60)glyphs.clear();
      glyphs.set(text,{...box,path:new Path2D(box.d)});
    }
    const box=glyphs.get(text),k=Math.min(max/box.x,h/box.altezza);
    ctx.save();ctx.translate(x-k*box.x/2,y-k*(box.y+box.altezza/2));
    ctx.scale(k,k);ctx.fill(box.path);ctx.restore();
  }
  function overlay(ctx,g,msg){
    if(!g&&!msg)return;
    const w=canvas.clientWidth;
    ctx.save();
    if(g?.phase==="spin"){
      const r=g.radius,p={x:Math.max(r+4,Math.min(w-r-4,g.start.x)),y:Math.max(r+4,g.start.y-r-48)};
      const grad=ctx.createRadialGradient(p.x-r*.36,p.y-r*.5,0,p.x,p.y,r);
      grad.addColorStop(0,"#fffdf3");grad.addColorStop(.64,"#f1d49b");grad.addColorStop(1,"#926b35");
      ctx.fillStyle=grad;circle(ctx,p,r,true);
      ctx.strokeStyle="#59472e";ctx.lineWidth=1;circle(ctx,p,r*.58);
      ctx.beginPath();ctx.moveTo(p.x-r,p.y);ctx.lineTo(p.x+r,p.y);
      ctx.moveTo(p.x,p.y-r);ctx.lineTo(p.x,p.y+r);ctx.stroke();
      const dot={x:p.x+g.spin.x*r*.82,y:p.y-g.spin.y*r*.82};
      ctx.fillStyle="#ce0013";circle(ctx,dot,r*.14,true);
      ctx.fillStyle="#ffb5a0";circle(ctx,{x:dot.x-2,y:dot.y-2},1.7,true);
    }
    const charging=g?.phase==="aim"&&game.power>0;
    if(charging&&(failed||data?.error))msg="MIRA NON DISPONIBILE";
    if(g?.phase==="cancel")msg="ANNULLATO";
    if(msg||charging){
      const h=Math.min(22,Math.max(14,game.screen(.635,2.54).y*.74));
      const y=Math.max(h/2,game.screen(.635,2.54).y*.44);
      const width=Math.min(w*.61,280),left=(w-width)/2;
      ctx.fillStyle="#100f09";ctx.fillRect(left,y-h/2,width,h);
      if(msg){
        ctx.fillStyle="#ffe452";label(ctx,msg,w/2,y,h*.65,width-8);
      }else{
        const bar=width-Math.min(60,width*.36)-8;
        ctx.fillStyle="#1e3625";ctx.fillRect(left+4,y-h*.23,bar,h*.46);
        ctx.fillStyle="#aaff30";ctx.fillRect(left+4,y-h*.23,bar*game.power,h*.46);
        if(Number.isFinite(game.previous)){
          ctx.fillStyle="#ffcc41";ctx.fillRect(left+4+bar*game.previous,y-h*.32,1,h*.64);
        }
        ctx.fillStyle="#fff8da";
        label(ctx,(game.power*100).toFixed(1).replace(".",",")+"%",left+bar+6+(width-bar-8)/2,y,h*.65,width-bar-10);
      }
    }
    ctx.restore();
  }
  return {change,clear,request,draw,overlay,result:()=>data};
};
