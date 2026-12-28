"use strict";
// Lettura istantanea del primo contatto. Solo copie locali, nessun passo
// della partita. Il worker resta l'unica fonte degli arresti e dei rimbalzi.
window.puntamentoBoccette=function(scene,shot,job){
  const {firstTableEvent,resolveGroup}=BoccetteAimContacts;
  const a=job.angle*Math.PI/180,dir=job.direction||{x:Math.sin(a),y:Math.cos(a)};
  const ux=dir.x,uy=dir.y;
  const at=d=>({x:shot.x+ux*d,y:shot.y+uy*d,z:shot.r});
  const body={...shot,...at(0),vx:ux,vy:uy,vz:0};
  const obstacle=firstTableEvent({from:at(0),to:at(3),r:shot.r},scene.pins,scene.table);
  let length=obstacle?obstacle.t*3:3,target=null;
  for(const other of scene.balls){
    if(other.id===shot.id||!other.inPlay||other.burned)continue;
    const d=BoccetteMultiModule.sphereTime(body,{...other,z:other.r,vz:0},length);
    if(d!==null&&d<length){length=d;target=other;}
  }
  // Avanza lungo il solo tratto libero con la funzione di attrito del gioco
  // e i suoi stessi sottopassi. Non proiettare oltre un arresto anticipato.
  const b={...body,vx:ux*job.speed,vy:uy*job.speed,omega:job.sideSpin,
    omegaX:-uy*job.speed*job.rollSpinFactor/shot.r,omegaY:ux*job.speed*job.rollSpinFactor/shot.r};
  let d=0;
  if(job.power>0&&!job.elevation){
    for(let i=0;i<4800&&d<length;i++){
      if(Math.hypot(b.vx,b.vy)<.005)break;
      for(let t=0;t<job.dt-1e-12;){
        const dt=Math.min(.001,job.dt-t);
        d+=(b.vx*ux+b.vy*uy)*dt;
        if(d>=length)break;
        scene.advance(b,dt);t+=dt;
      }
    }
    if(d<length)return {end:at(d),key:'stop'};
  }
  const end=at(length);
  if(!target)return {end,key:obstacle?.type+':'+obstacle?.id,hit:obstacle?.type==='rail'||obstacle?.type==='pin'};
  const contact={end,key:'ball:'+target.id,hit:true};
  if(target.key==='blue'&&!job.elevation){
    Object.assign(b,end);
    const blue={...target,z:target.r,vz:0};
    resolveGroup([{type:'balls',id:b.id+'|'+blue.id,a:b,b:blue}],0);
    const speed=Math.hypot(blue.vx,blue.vy);
    if(speed>.005)contact.blue={x:blue.x,y:blue.y,r:blue.r,ux:blue.vx/speed,uy:blue.vy/speed};
  }
  return contact;
};
