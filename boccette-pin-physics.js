(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BoccettePinPhysics = api;
}(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function collisionRadius(pin, defaultFallenRadius) {
    return pin.standing ? pin.r : (pin.fallenRadius || defaultFallenRadius || pin.r * 2);
  }
  function shouldFall(impactSpeed, threshold) {
    return Number.isFinite(impactSpeed) && impactSpeed >= (Number.isFinite(threshold) ? threshold : 0.18);
  }
  function markFallen(pin, speed, options) {
    options = options || {};
    if (!pin.standing || !shouldFall(speed, options.fallSpeed)) return false;
    pin.standing = false;
    if (Number.isFinite(options.nowMs)) pin.fallenAt = options.nowMs;
    if (Number.isFinite(options.direction)) pin.fallDirection = options.direction;
    return true;
  }
  function timeOfImpact(a, b, dt, defaultFallenRadius) {
    var dx=b.x-a.x,dy=b.y-a.y,dvx=b.vx-a.vx,dvy=b.vy-a.vy;
    var radius=collisionRadius(a,defaultFallenRadius)+collisionRadius(b,defaultFallenRadius);
    var distanceSq=dx*dx+dy*dy,radiusSq=radius*radius;
    var distance=Math.sqrt(distanceSq)||1,nx=dx/distance,ny=dy/distance;
    var initialClosing=dvx*nx+dvy*ny;
    if(distanceSq<=radiusSq+1e-12)return initialClosing< -1e-9?{time:0,normal:{x:nx,y:ny}}:null;
    var speedSq=dvx*dvx+dvy*dvy;
    if(speedSq<=1e-14)return null;
    var linear=2*(dx*dvx+dy*dvy),constant=distanceSq-radiusSq;
    var discriminant=linear*linear-4*speedSq*constant;
    if(discriminant<0)return null;
    var time=(-linear-Math.sqrt(discriminant))/(2*speedSq);
    if(time< -1e-9||time>dt+1e-9)return null;
    time=Math.max(0,Math.min(dt,time));
    var contactX=dx+dvx*time,contactY=dy+dvy*time,contactDistance=Math.hypot(contactX,contactY)||1;
    var normal={x:contactX/contactDistance,y:contactY/contactDistance};
    if(dvx*normal.x+dvy*normal.y>=-1e-9)return null;
    return {time:time,normal:normal};
  }
  function resolvePinPair(a, b, contactNormal, options) {
    options=options||{};
    var defaultFallenRadius=options.defaultFallenRadius;
    var ra=collisionRadius(a,defaultFallenRadius),rb=collisionRadius(b,defaultFallenRadius);
    var dx=b.x-a.x,dy=b.y-a.y,dist=Math.hypot(dx,dy),minDist=ra+rb,nx,ny;
    if(contactNormal){
      nx=contactNormal.x;ny=contactNormal.y;
      var centerX=(a.x+b.x)/2,centerY=(a.y+b.y)/2;
      a.x=centerX-nx*minDist/2;a.y=centerY-ny*minDist/2;
      b.x=centerX+nx*minDist/2;b.y=centerY+ny*minDist/2;
    }else{
      if(dist>=minDist)return null;
      if(dist<1e-8){dx=1;dy=0;dist=1;}
      nx=dx/dist;ny=dy/dist;
    }
    var rel=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
    if(rel>=0)return null;
    var invA=1/a.m,invB=1/b.m,overlap=minDist-dist,correction=overlap/(invA+invB);
    a.x-=nx*correction*invA;a.y-=ny*correction*invA;
    b.x+=nx*correction*invB;b.y+=ny*correction*invB;
    var speed=-rel,j=-(1+(Number.isFinite(options.restitution)?options.restitution:0.20))*rel/(invA+invB);
    a.vx-=j*nx*invA;a.vy-=j*ny*invA;
    b.vx+=j*nx*invB;b.vy+=j*ny*invB;
    var newlyFallen=null,moving=null;
    if(a.standing&&!b.standing){newlyFallen=a;moving=b;}
    else if(b.standing&&!a.standing){newlyFallen=b;moving=a;}
    else if(a.standing&&b.standing&&Math.hypot(a.vx,a.vy)>Math.hypot(b.vx,b.vy)){newlyFallen=b;moving=a;}
    else if(a.standing&&b.standing&&Math.hypot(b.vx,b.vy)>Math.hypot(a.vx,a.vy)){newlyFallen=a;moving=b;}
    if(newlyFallen&&shouldFall(speed,options.fallSpeed)){
      newlyFallen.standing=false;
      if(Number.isFinite(options.nowMs))newlyFallen.fallenAt=options.nowMs;
      newlyFallen.fallDirection=Math.atan2(moving.vy,moving.vx);
      newlyFallen.causeOwner=moving.causeOwner||"neutral";
      newlyFallen.causeObject=moving.id||"birillo";
      newlyFallen.causeType="pin";
      newlyFallen.vx=moving.vx*0.45;newlyFallen.vy=moving.vy*0.45;
      moving.vx*=0.55;moving.vy*=0.55;
    }else newlyFallen=null;
    return {speed:speed,normal:{x:nx,y:ny},newlyFallen:newlyFallen,moving:moving};
  }
  function resolveEnginePinPair(a, b, event, options) {
    options=options||{};
    var approachA=null,approachB=null,moving=null,struck=null;
    if(event.normal&&event.velocityA&&event.velocityB){
      approachA=-(event.velocityA.x*event.normal.x+event.velocityA.y*event.normal.y);
      approachB=event.velocityB.x*event.normal.x+event.velocityB.y*event.normal.y;
      if(Math.abs(approachA-approachB)>0.0001)moving=approachA>approachB?a:b;
    }
    if(!moving)moving=Math.hypot(a.vx,a.vy)>=Math.hypot(b.vx,b.vy)?a:b;
    struck=moving===a?b:a;
    var speed=Number.isFinite(approachA)&&Number.isFinite(approachB)?Math.abs(approachA-approachB):Math.hypot(moving.vx-struck.vx,moving.vy-struck.vy);
    var newlyFallen=markFallen(struck,speed,{fallSpeed:options.fallSpeed,nowMs:options.nowMs,direction:Math.atan2(moving.vy,moving.vx)});
    return {moving:moving,struck:struck,speed:speed,newlyFallen:newlyFallen?struck:null};
  }
  function advance(pins, dt, options) {
    options=options||{};
    // A parità di istante usa gli ID per rendere stabile l’ordine dei contatti.
    var active=pins.filter(function(pin){return !pin.offTable;}).sort(function(a,b){return String(a.id).localeCompare(String(b.id));});
    var result={collisions:[],fallen:[]};
    if(!active.length||dt<=0)return result;
    var defaultFallenRadius=options.defaultFallenRadius;
    var fastest=active.reduce(function(speed,pin){return Math.max(speed,Math.hypot(pin.vx,pin.vy));},0);
    var smallestDiameter=active.reduce(function(size,pin){return Math.min(size,collisionRadius(pin,defaultFallenRadius)*2);},Infinity);
    var maxTravel=Math.max(0.001,smallestDiameter*0.2);
    var substeps=Math.max(1,Math.ceil(fastest*dt/maxTravel)),subDt=dt/substeps;
    for(var substep=0;substep<substeps;substep++){
      var remaining=subDt,impactCount=0,maxImpacts=Math.max(8,active.length*active.length*4);
      while(remaining>1e-9&&impactCount<maxImpacts){
        var earliest=null;
        for(var i=0;i<active.length;i++)for(var j=i+1;j<active.length;j++){
          var contact=timeOfImpact(active[i],active[j],remaining,defaultFallenRadius);
          if(contact&&(!earliest||contact.time<earliest.time))earliest={a:active[i],b:active[j],time:contact.time,normal:contact.normal};
        }
        if(!earliest){
          active.forEach(function(pin){pin.x+=pin.vx*remaining;pin.y+=pin.vy*remaining;});
          remaining=0;break;
        }
        if(earliest.time>0){
          active.forEach(function(pin){pin.x+=pin.vx*earliest.time;pin.y+=pin.vy*earliest.time;});
          remaining-=earliest.time;
        }
        var collision=resolvePinPair(earliest.a,earliest.b,earliest.normal,options);
        if(collision){result.collisions.push({a:earliest.a,b:earliest.b,speed:collision.speed});if(collision.newlyFallen)result.fallen.push(collision.newlyFallen);}
        impactCount++;
      }
      if(remaining>1e-9)active.forEach(function(pin){pin.x+=pin.vx*remaining;pin.y+=pin.vy*remaining;});
      active.forEach(function(pin){
        var speed=Math.hypot(pin.vx,pin.vy);
        if(speed<0.005){pin.vx=0;pin.vy=0;return;}
        var nextSpeed=Math.max(0,speed-(Number.isFinite(options.drag)?options.drag:1.2)*subDt);
        var factor=nextSpeed/speed;pin.vx*=factor;pin.vy*=factor;
        if(nextSpeed<0.005){pin.vx=0;pin.vy=0;}
      });
    }
    return result;
  }
  function ballContactKinematics(ball, pin, event, ballIsA) {
    var source=ballIsA?(event.incomingVelocityA||event.velocityA):(event.incomingVelocityB||event.velocityB);
    var vx=source&&Number.isFinite(source.x)?source.x:ball.vx;
    var vy=source&&Number.isFinite(source.y)?source.y:ball.vy;
    var vz=ballIsA?event.incomingVelocityAZ:event.incomingVelocityBZ;
    if(!Number.isFinite(vz))vz=Number.isFinite(ball.vz)?ball.vz:0;
    var pinSource=ballIsA?event.incomingVelocityB:event.incomingVelocityA;
    var pinVx=pinSource&&Number.isFinite(pinSource.x)?pinSource.x:pin.vx;
    var pinVy=pinSource&&Number.isFinite(pinSource.y)?pinSource.y:pin.vy;
    var nx,ny,nz=0;
    if(event.normal){
      var flip=event.exactEngineContact?!ballIsA:ballIsA;
      var sourceNormal=event.normal3d||event.normal;
      nx=flip?-sourceNormal.x:sourceNormal.x;ny=flip?-sourceNormal.y:sourceNormal.y;
      nz=flip?-((Number.isFinite(sourceNormal.z)?sourceNormal.z:0)):(Number.isFinite(sourceNormal.z)?sourceNormal.z:0);
    }else{
      var dx=pin.x-ball.x,dy=pin.y-ball.y,distance=Math.hypot(dx,dy)||1;nx=dx/distance;ny=dy/distance;
    }
    if(event.exactEngineContact&&Number.isFinite(event.incomingNormalSpeedMs)){
      var sampled=(vx-pinVx)*nx+(vy-pinVy)*ny;
      var correction=event.incomingNormalSpeedMs-sampled;vx+=nx*correction;vy+=ny*correction;
    }
    var horizontalClosing=(vx-pinVx)*nx+(vy-pinVy)*ny;
    var closingSpeed=event.normal3d&&Number.isFinite(event.incomingNormalSpeedMs)
      ? event.incomingNormalSpeedMs : horizontalClosing;
    return {vx:vx,vy:vy,vz:vz,pinVx:pinVx,pinVy:pinVy,nx:nx,ny:ny,nz:nz,
      horizontalNormalLength:Math.hypot(nx,ny),closingSpeed:closingSpeed};
  }
  function applyBallContact(ball, pin, event, ballIsA, options) {
    options=options||{};
    if(!ball||!pin||pin.offTable)return {applied:false,fallen:false};
    var kinematics=ballContactKinematics(ball,pin,event,ballIsA);
    var vx=kinematics.vx,vy=kinematics.vy,nx=kinematics.nx,ny=kinematics.ny,closing=kinematics.closingSpeed;
    if(closing<=0)return {applied:false,fallen:false,closingSpeed:closing};
    var wasStanding=pin.standing,radius=collisionRadius(pin,options.defaultFallenRadius);
    var restitution=wasStanding?(Number.isFinite(options.restitution)?options.restitution:0.15):0.20;
    var horizontalNormalSq=kinematics.nx*kinematics.nx+kinematics.ny*kinematics.ny;
    var impulse=(1+restitution)*closing/(1/ball.m+horizontalNormalSq/pin.m);
    if(Number.isFinite(event.ballCenterHeightM))ball.z=event.ballCenterHeightM;
    ball.vx=vx-impulse*nx/ball.m;ball.vy=vy-impulse*ny/ball.m;
    if(kinematics.nz)ball.vz=kinematics.vz-impulse*kinematics.nz/ball.m;
    pin.vx=kinematics.pinVx+impulse*nx/pin.m;pin.vy=kinematics.pinVy+impulse*ny/pin.m;
    if(event.ballCenterPositionM&&Number.isFinite(event.ballCenterPositionM.x)&&Number.isFinite(event.ballCenterPositionM.y)){
      ball.x=event.ballCenterPositionM.x;ball.y=event.ballCenterPositionM.y;
    }else{ball.x=pin.x-nx*(ball.r+radius+0.0002);ball.y=pin.y-ny*(ball.r+radius+0.0002);}
    var pinHorizontalSpeed=Math.hypot(pin.vx,pin.vy);
    var fell=wasStanding&&markFallen(pin,pinHorizontalSpeed,{fallSpeed:options.fallSpeed,nowMs:options.nowMs,direction:Math.atan2(pin.vy,pin.vx)});
    if(fell){pin.causeOwner=ball.owner||"neutral";pin.causeObject=ball.id;pin.causeType="ball";pin.causeTimeSeconds=event.timeSeconds;}
    else if(!wasStanding){pin.motionOwner=ball.owner||"neutral";pin.motionObject=ball.id;pin.motionType="ball";pin.motionTimeSeconds=event.timeSeconds;}
    return {applied:true,fallen:fell,closingSpeed:closing,
      horizontalImpactSpeed:closing*kinematics.horizontalNormalLength,pinHorizontalSpeed:pinHorizontalSpeed,impulse:impulse,
      horizontalNormalLength:kinematics.horizontalNormalLength,
      ballVelocityAfter:{x:ball.vx,y:ball.vy,z:ball.vz||0},
      pinVelocityAfter:{x:pin.vx,y:pin.vy},normal:{x:nx,y:ny,z:kinematics.nz}};
  }
  function classifyTrajectory(from, to, pin, pockets, table, defaultFallenRadius) {
    var dx=to.x-from.x,dy=to.y-from.y,len2=dx*dx+dy*dy,best=null;
    (pockets||[]).forEach(function(hole){
      var t=0;
      if(len2>1e-12)t=Math.max(0,Math.min(1,((hole.x-from.x)*dx+(hole.y-from.y)*dy)/len2));
      var point={x:from.x+dx*t,y:from.y+dy*t},distance=Math.hypot(point.x-hole.x,point.y-hole.y);
      var captureRadius=Math.max(0.0005,hole.radius-collisionRadius(pin,defaultFallenRadius));
      if(distance<=captureRadius&&(!best||distance<best.distance))best={type:"pocketed",holeId:hole.id,hole:hole,point:point,distance:distance};
    });
    if(best)return Object.assign({wasFallen:!pin.standing,pointsRemain:!pin.standing},best);
    table=table||{widthM:1.27,lengthM:2.54};
    if(to.x<0||to.x>table.widthM||to.y<0||to.y>table.lengthM)
      return {type:"out_of_field",holeId:null,position:{x:to.x,y:to.y},wasFallen:!pin.standing,pointsRemain:!pin.standing};
    return null;
  }
  function applyTerminalOutcome(pin, outcome) {
    if(!pin||!outcome)return null;
    pin.offTable=true;pin.finalOutcome=outcome.type;
    if(outcome.type==="pocketed"){
      pin.pocketedHoleId=outcome.holeId;
      if(outcome.point){pin.x=outcome.point.x;pin.y=outcome.point.y;}
    }else if(outcome.position){pin.x=outcome.position.x;pin.y=outcome.position.y;}
    pin.vx=0;pin.vy=0;
    return {type:outcome.type,wasFallen:!pin.standing,pointsRemain:!pin.standing,holeId:pin.pocketedHoleId||null};
  }
  return {
    collisionRadius:collisionRadius,
    shouldFall:shouldFall,
    markFallen:markFallen,
    ballContactKinematics:ballContactKinematics,
    timeOfImpact:timeOfImpact,
    resolvePinPair:resolvePinPair,
    resolveEnginePinPair:resolveEnginePinPair,
    advance:advance,
    applyBallContact:applyBallContact,
    classifyTrajectory:classifyTrajectory,
    applyTerminalOutcome:applyTerminalOutcome
  };
}));
