// Stato esclusivamente grafico. Non scrive mai sugli oggetti del motore.
window.BoccetteBallRender=(()=>{
  const states=new Map();
  function state(id){
    if(!states.has(id))states.set(id,{q:[1,0,0,0],hit:null});
    return states.get(id);
  }
  function advance(balls,dt){
    const ids=new Set(balls.map(b=>b.id));
    for(const id of states.keys())if(!ids.has(id))states.delete(id);
    for(const b of balls){
      if(!b.inPlay||b.burned)continue;
      const s=state(b.id);
      // Le convenzioni degli assi sono quelle del motore sul piano.
      const x=Number(b.omegaX)||0,y=Number(b.omegaY)||0,z=Number(b.omega)||0;
      const speed=Math.hypot(x,y,z);
      if(!Number.isFinite(speed)||speed<1e-8)continue;
      const h=speed*dt/2,k=Math.sin(h)/speed,a=Math.cos(h);
      const [w,i,j,l]=s.q,u=x*k,v=y*k,t=z*k;
      const q=[a*w-u*i-v*j-t*l,a*i+u*w+v*l-t*j,a*j-u*l+v*w+t*i,a*l+u*j-v*i+t*w];
      const n=Math.hypot(...q)||1;s.q=q.map(c=>c/n);
    }
  }
  function impact(a,b,previous){
    if(!a||!b)return;
    const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;
    const av=previous?.get(a.id)||a,bv=previous?.get(b.id)||b;
    const speed=Math.max(0,((av.vx||0)-(bv.vx||0))*dx/d+((av.vy||0)-(bv.vy||0))*dy/d);
    const now=performance.now();
    for(const [ball,sign] of [[a,1],[b,-1]]){
      const s=state(ball.id);
      s.hit={at:now,dx:sign*dx/d,dy:sign*dy/d,strength:Math.min(1,Math.max(.15,speed/3))};
    }
  }
  function rotate(q,p){
    const [w,x,y,z]=q,[a,b,c]=p;
    const tx=2*(y*c-z*b),ty=2*(z*a-x*c),tz=2*(x*b-y*a);
    return [a+w*tx+y*tz-z*ty,b+w*ty+z*tx-x*tz,c+w*tz+x*ty-y*tx];
  }
  // Piccole variazioni del materiale ruotano con la superficie. La luce resta fissa.
  const flecks=Array.from({length:42},(_,i)=>{
    const z=1-2*(i+.5)/42,angle=i*2.39996323,r=Math.sqrt(1-z*z);
    return [r*Math.cos(angle),r*Math.sin(angle),z];
  });
  function surface(ctx,b,p,r){
    const s=state(b.id);
    ctx.save();ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.clip();
    for(const point of flecks){
      const [x,y,z]=rotate(s.q,point);
      if(z<=.10)continue;
      ctx.fillStyle='rgba(55,32,14,'+(.065*z)+')';
      ctx.beginPath();ctx.ellipse(p.x+x*r*.94,p.y-y*r*.94,r*.055*z,r*.055,0,0,Math.PI*2);ctx.fill();
    }
    // Riflessi diffusi e bordo in ombra danno volume alla sfera.
    const rim=ctx.createRadialGradient(p.x-r*.18,p.y-r*.22,r*.52,p.x,p.y,r);
    rim.addColorStop(0,'rgba(22,16,10,0)');rim.addColorStop(.8,'rgba(22,16,10,.06)');
    rim.addColorStop(1,'rgba(15,12,8,.35)');
    ctx.fillStyle=rim;ctx.fillRect(p.x-r,p.y-r,2*r,2*r);
    const soft=ctx.createRadialGradient(p.x-r*.32,p.y-r*.40,0,p.x-r*.32,p.y-r*.40,r*.72);
    soft.addColorStop(0,'rgba(255,255,242,.21)');soft.addColorStop(1,'rgba(255,255,242,0)');
    ctx.fillStyle=soft;ctx.fillRect(p.x-r,p.y-r,2*r,2*r);
    // Riflesso largo del panno sul bordo inferiore.
    const bounce=ctx.createRadialGradient(p.x,p.y+r*.92,0,p.x,p.y+r*.92,r*.73);
    bounce.addColorStop(0,'rgba(100,160,91,.19)');bounce.addColorStop(1,'rgba(100,160,91,0)');
    ctx.fillStyle=bounce;ctx.fillRect(p.x-r,p.y-r,2*r,2*r);ctx.restore();
  }
  function contact(ctx,b,p,r){
    const hit=state(b.id).hit;if(!hit)return;
    const age=(performance.now()-hit.at)/95;
    if(age<0||age>=1)return;
    const opacity=(1-age)*hit.strength*.22;
    // Ombra di contatto molto breve sul lato dell'urto.
    ctx.save();ctx.fillStyle='rgba(32,18,8,'+opacity+')';
    ctx.beginPath();ctx.ellipse(p.x+hit.dx*r*.85,p.y-hit.dy*r*.85,r*.20,r*.13,0,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  return {advance,impact,surface,contact};
})();
