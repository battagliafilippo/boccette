"use strict";
window.mirinoBoccette=function(game,canvas){
  let worker,version=0,requested=-1,data=null,failed=false,font;
  const screen=p=>game.screen(p.x,p.y);
  import("./v03.mjs").then(m=>{font=m.disegno;window.boccetteNeedsPaint=true;});
  // Solo il risultato per la revisione corrente è una previsione confermata.
  // Il puntamento aggiorna invece il contatto a ogni frame, senza attendere il worker.
  let active=null,visible=null,scene=null,live=null;
  function change(){version++;data=null;live=null;}
  function clear(){
    change();
    if(active)worker.postMessage({cancel:true});
    active=visible=scene=null;
  }
  function frame(b){
    if(live)return live;
    const job=game.preview(version);
    if(!job)return null;
    scene??=game.contactScene();
    return live={job,contact:window.puntamentoBoccette(scene,b,job)};
  }
  function request(){
    if(failed||requested===version||!["easy","medium"].includes(game.level))return;
    const b=game.zone()?.ball;
    if(!b)return;
    const current=frame(b);
    if(!current)return;
    // Un solo calcolo pendente. Se il dito cambia bersaglio interrompi il
    // lavoro superato senza accumulare una coda di simulazioni.
    if(active&&performance.now()-active.start<(active.key===current.contact.key?110:32))return;
    if(!worker){
      try{worker=new Worker("./bar-sport/previsione.js");}
      catch{failed=true;window.boccetteNeedsPaint=true;return;}
      worker.onmessage=({data:result})=>{
        if(result.id!==active?.id||result.partial)return;
        const job=active;active=null;
        if(result.id===version)data=result;
        // Mai scambiare sullo schermo risultati in ritardo di un altro tiro.
        const exact=result.id===version;
        const close=live&&job.key===live.contact.key&&Math.abs(job.angle-game.angle)<.35&&
          Math.abs(job.power-game.power)<.012&&!visible;
        if((exact||close)&&!result.error&&result.points.length&&job.level===game.level){
          visible={path:result,...job};
        }
        if(exact&&result.error)visible=null;
        window.boccetteNeedsPaint=true;
      };
      worker.onerror=()=>{failed=true;window.boccetteNeedsPaint=true;};
    }
    const {job,contact}=current;
    active={id:version,angle:job.angle,power:job.power,level:job.level,
      key:contact.key,start:performance.now(),blue:contact.blue};
    worker.postMessage(job);requested=version;
  }
  const bound=(v,r,m)=>Math.max(r,Math.min(m-r,v));
  const inside=(x,y,r)=>({x:bound(x,r,1.27),y:bound(y,r,2.54)});
  // Raccordo esclusivamente visivo con l'ultima coda compatibile. Le
  // coordinate originali del worker e le decisioni di tiro restano intatte.
  function coda(path,b,end){
    const first=path.impacts[0];
    if(!first)return null;
    const dx=first.x-b.x,dy=first.y-b.y,l2=dx*dx+dy*dy;
    if(l2<1e-12)return null;
    const tx=end.x-first.x,ty=end.y-first.y;
    const move=p=>{
      const t=Math.max(0,Math.min(1,((p.x-b.x)*dx+(p.y-b.y)*dy)/l2));
      return inside(p.x+t*tx,p.y+t*ty,b.r);
    };
    return {points:path.points.map(move),impacts:path.impacts.map(move),stop:path.stop&&move(path.stop)};
  }
  function uscita(blue,trace){
    const path=trace?.path.pallino,prev=trace?.blue;
    if(path&&prev){
      const c=prev.ux*blue.ux+prev.uy*blue.uy,s=prev.ux*blue.uy-prev.uy*blue.ux;
      const move=p=>{
        const x=p.x-blue.x,y=p.y-blue.y;
        return inside(blue.x+c*x-s*y,blue.y+s*x+c*y,blue.r);
      };
      return {points:path.points.map(move),impacts:path.impacts.map(move),stop:path.stop&&move(path.stop),r:blue.r};
    }
    // Direzione del pallino in attesa del calcolo completo.
    const limit=(v,u,max)=>u>0?(max-blue.r-v)/u:u<0?(blue.r-v)/u:Infinity;
    const d=Math.min(.25,limit(blue.x,blue.ux,1.27),limit(blue.y,blue.uy,2.54));
    const tip={x:blue.x+blue.ux*d,y:blue.y+blue.uy*d};
    return {points:[blue,tip],impacts:[],r:blue.r};
  }
  function percorso(b){
    if(game.level==="hard"){
      const a=game.angle*Math.PI/180;
      return {points:[b,inside(b.x+.20*Math.sin(a),b.y+.20*Math.cos(a),b.r)],impacts:[]};
    }
    if(data&&!data.error)return data;
    const current=frame(b);
    if(!current)return null;
    const {end,key,hit,blue}=current.contact;
    const trace=visible?.key===key&&visible.level===game.level?visible:null;
    const path=(trace&&hit&&coda(trace.path,b,end))||{points:[b,end],impacts:hit?[end]:[]};
    if(key==='stop')path.stop=end;
    if(blue)path.pallino=uscita(blue,trace);
    else if(trace?.path.pallino&&!trace.blue)path.pallino=trace.path.pallino;
    return path;
  }
  function circle(ctx,p,r,fill=false){
    ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);
    if(fill)ctx.fill();else ctx.stroke();
  }
  function draw(ctx,b){
    if(game.level==="champion")return;
    const path=percorso(b);
    if(!path)return;
    ctx.save();ctx.lineWidth=1.25;ctx.strokeStyle=ctx.fillStyle="#fff";ctx.setLineDash([]);
    ctx.lineJoin="round";ctx.lineCap="round";
    const markers=[],clip=new Path2D();
    clip.rect(0,0,canvas.clientWidth,canvas.clientHeight);
    ctx.beginPath();
    function line(track,r){
      if(!track?.points.length)return;
      const start=screen(track.points[0]);ctx.moveTo(start.x,start.y);
      for(let i=1;i<track.points.length;i++){
        const p=screen(track.points[i]);ctx.lineTo(p.x,p.y);
      }
      function marker(pt,stop){
        const p=screen(pt),radius=r*window.BoccetteTableView.sizeAt(pt.x,pt.y);
        const same=markers.find(m=>Math.hypot(m.p.x-p.x,m.p.y-p.y)<1);
        if(same){if(stop)same.stop=true;return;}
        clip.moveTo(p.x+radius,p.y);clip.arc(p.x,p.y,radius,0,Math.PI*2,true);
        markers.push({p,radius,stop});
      }
      for(const pt of track.impacts)marker(pt,false);
      if(track.stop)marker(track.stop,true);
    }
    line(path,b.r);
    if(path.pallino)line(path.pallino,path.pallino.r);
    ctx.save();ctx.clip(clip);ctx.stroke();ctx.restore();
    for(const {p,radius,stop} of markers){
      circle(ctx,p,radius);
      if(stop)circle(ctx,p,Math.max(1.35,radius*.18),true);
    }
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
