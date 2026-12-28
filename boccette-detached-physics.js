(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BoccetteDetachedPhysics = api;
}(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function create(options) {
    options = options || {};
    var pinPhysics = options.pinPhysics;
    function advanceFlight(ball, dt) {
      var radius=ball.r,gravity=Number.isFinite(options.gravity)?options.gravity:9.81;
      var restitution=Number.isFinite(options.flightRestitution)?options.flightRestitution:0.20;
      var settleSpeed=Number.isFinite(options.flightSettleSpeed)?options.flightSettleSpeed:0.20;
      if(!Number.isFinite(ball.z))ball.z=radius;
      if(!Number.isFinite(ball.vz))ball.vz=0;
      if(ball.z<radius){ball.z=radius;ball.vz=0;}
      var wasAirborne=ball.z>radius+1e-7||Math.abs(ball.vz)>0.005;
      if(!wasAirborne){ball.z=radius;ball.vz=0;return {wasAirborne:false,airborne:false,airTime:0,groundTime:dt,impactTime:null,landed:false,bounced:false};}
      var height=Math.max(0,ball.z-radius);
      var hitTime=(ball.vz+Math.sqrt(ball.vz*ball.vz+2*gravity*height))/gravity;
      if(hitTime>dt||hitTime<0){
        ball.z+=ball.vz*dt-0.5*gravity*dt*dt;ball.vz-=gravity*dt;
        return {wasAirborne:true,airborne:true,airTime:dt,groundTime:0,impactTime:null,landed:false,bounced:false};
      }
      hitTime=Math.max(0,hitTime);
      var impactSpeed=Math.max(0,-(ball.vz-gravity*hitTime)),remaining=dt-hitTime;
      ball.z=radius;
      if(impactSpeed<settleSpeed){
        ball.vz=0;
        return {wasAirborne:true,airborne:false,airTime:hitTime,groundTime:remaining,impactTime:hitTime,landed:true,bounced:false,impactSpeed:impactSpeed};
      }
      ball.vz=impactSpeed*restitution;
      ball.z=radius+ball.vz*remaining-0.5*gravity*remaining*remaining;
      ball.vz-=gravity*remaining;
      if(ball.z<=radius){ball.z=radius;ball.vz=0;}
      return {wasAirborne:true,airborne:ball.z>radius+1e-7||ball.vz>0.005,
        airTime:dt,groundTime:0,impactTime:hitTime,landed:true,bounced:true,impactSpeed:impactSpeed};
    }
    function clearsRail(ball, railHeight) {
      return Number.isFinite(ball.z)&&Number.isFinite(ball.r)&&ball.z-ball.r>railHeight+1e-6;
    }
    function airborneExit(ball,dt,table,railHeight) {
      var r=ball.r,z=Number.isFinite(ball.z)?ball.z:r,vz=ball.vz||0,g=Number.isFinite(options.gravity)?options.gravity:9.81;
      var edges=[{edge:"left",axis:"x",limit:-r,sign:-1},{edge:"right",axis:"x",limit:table.widthM+r,sign:1},
        {edge:"bottom",axis:"y",limit:-r,sign:-1},{edge:"top",axis:"y",limit:table.lengthM+r,sign:1}];
      var first=null;
      edges.forEach(function(e){
        var velocity=e.axis==="x"?ball.vx:ball.vy;
        if(velocity*e.sign<=1e-9)return;
        var t=(e.limit-ball[e.axis])/velocity;
        if(t<0||t>dt||first&&t>=first.time)return;
        var height=z+vz*t-0.5*g*t*t;
        if(height<r-1e-7)return;
        first={time:t,edge:e.edge,x:ball.x+ball.vx*t,y:ball.y+ball.vy*t,z:height};
      });
      return first;
    }
    // Find the first rail face reached during the airborne part of a step.
    function airborneRailContact(ball, dt, table, pockets, railHeight) {
      var r=ball.r,z=Number.isFinite(ball.z)?ball.z:r,vz=ball.vz||0,g=Number.isFinite(options.gravity)?options.gravity:9.81;
      if(z<=r+1e-6&&vz<=0.005)return null;
      var landing=(vz+Math.sqrt(vz*vz+2*g*Math.max(0,z-r)))/g;
      var edges=[{id:"sinistra",edge:"left",axis:"x",limit:r,nx:1,ny:0},
        {id:"destra",edge:"right",axis:"x",limit:table.widthM-r,nx:-1,ny:0},
        {id:"bassa",edge:"bottom",axis:"y",limit:r,nx:0,ny:1},
        {id:"alta",edge:"top",axis:"y",limit:table.lengthM-r,nx:0,ny:-1}];
      var earliest=null;
      edges.forEach(function(edge){
        var velocity=edge.axis==="x"?ball.vx:ball.vy;
        if(velocity*(edge.nx||edge.ny)>=-1e-9)return;
        var t=(edge.limit-ball[edge.axis])/velocity;
        if(t < -1e-9 || t>dt || t>landing || earliest&&t>=earliest.time)return;
        t=Math.max(0,t);
        var x=ball.x+ball.vx*t,y=ball.y+ball.vy*t,height=z+vz*t-0.5*g*t*t;
        if(clearsRail({z:height,r:r},railHeight))return;
        // Aiming through an opening leaves the rail face open, as on the cloth.
        var speed2=ball.vx*ball.vx+ball.vy*ball.vy;
        var opening=(pockets||[]).some(function(h){
          if(!h.edges||h.edges.indexOf(edge.edge)<0)return false;
          var along=edge.axis==="x"?y:x,center=edge.axis==="x"?h.y:h.x;
          var closest=((h.x-x)*ball.vx+(h.y-y)*ball.vy)/speed2;
          return Math.abs(along-center)<=h.radius+r&&closest>=0&&
            Math.hypot(x+ball.vx*closest-h.x,y+ball.vy*closest-h.y)<=Math.max(0,h.radius-r);
        });
        if(!opening)earliest={time:t,x:x,y:y,z:height,id:edge.id,edge:edge.edge,nx:edge.nx,ny:edge.ny};
      });
      return earliest;
    }
    function findPocketAtLanding(ball, pockets) {
      if(!ball||!Number.isFinite(ball.x)||!Number.isFinite(ball.y)||!Number.isFinite(ball.r))return null;
      for(var i=0;i<(pockets||[]).length;i++){
        var hole=pockets[i],captureRadius=Math.max(0,(Number(hole.radius)||0)-ball.r);
        if(Math.hypot(ball.x-hole.x,ball.y-hole.y)<=captureRadius)return hole;
      }
      return null;
    }
    function resolveBallImpact3D(a,b,restitution) {
      var az=Number.isFinite(a.z)?a.z:a.r,bz=Number.isFinite(b.z)?b.z:b.r;
      var dx=b.x-a.x,dy=b.y-a.y,dz=bz-az,distance=Math.hypot(dx,dy,dz),minimum=a.r+b.r;
      if(distance>=minimum)return null;
      if(distance<1e-10){dx=1;dy=0;dz=0;distance=1;}
      var nx=dx/distance,ny=dy/distance,nz=dz/distance,overlap=minimum-distance;
      var invA=1/a.m,invB=1/b.m,invSum=invA+invB;
      a.x-=nx*overlap*invA/invSum;a.y-=ny*overlap*invA/invSum;a.z=az-nz*overlap*invA/invSum;
      b.x+=nx*overlap*invB/invSum;b.y+=ny*overlap*invB/invSum;b.z=bz+nz*overlap*invB/invSum;
      var relative=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny+((b.vz||0)-(a.vz||0))*nz;
      if(relative>=0)return null;
      var impulse=-(1+(Number.isFinite(restitution)?restitution:options.restitution))*relative/invSum;
      a.vx-=impulse*nx*invA;a.vy-=impulse*ny*invA;a.vz=(a.vz||0)-impulse*nz*invA;
      b.vx+=impulse*nx*invB;b.vy+=impulse*ny*invB;b.vz=(b.vz||0)+impulse*nz*invB;
      return {impulse:impulse,normal:{x:nx,y:ny,z:nz},closingSpeed:-relative};
    }
    function resolveBallPin3D(ball,pin,nowMs,nowSeconds) {
      if(!ball.inPlay||pin.offTable)return null;
      var radius=pinPhysics.collisionRadius(pin,options.defaultFallenRadius);
      var height=pin.standing?options.pinHeight:options.fallenPinHeight;
      if(!Number.isFinite(height))height=pin.standing?0.020:0.010;
      var dx=ball.x-pin.x,dy=ball.y-pin.y,horizontal=Math.hypot(dx,dy);
      var radialDistance=Math.min(horizontal,radius),ux=horizontal>1e-10?dx/horizontal:0,uy=horizontal>1e-10?dy/horizontal:0;
      var closestX=pin.x+ux*radialDistance,closestY=pin.y+uy*radialDistance;
      var ballZ=Number.isFinite(ball.z)?ball.z:ball.r;
      var closestZ=Math.max(0,Math.min(ballZ,height));
      var nx=ball.x-closestX,ny=ball.y-closestY,nz=ballZ-closestZ,distance=Math.hypot(nx,ny,nz);
      if(distance>=ball.r)return null;
      if(distance<1e-10){nx=0;ny=0;nz=1;distance=1;}
      nx/=distance;ny/=distance;nz/=distance;
      var horizontalNormal=Math.hypot(nx,ny),normal2d=horizontalNormal>1e-10?{x:nx/horizontalNormal,y:ny/horizontalNormal}:{x:1,y:0};
      var event={normal:normal2d,normal3d:{x:nx,y:ny,z:nz},ballCenterHeightM:closestZ+nz*ball.r,
        ballCenterPositionM:{x:closestX+nx*ball.r,y:closestY+ny*ball.r},
        incomingVelocityA:{x:ball.vx,y:ball.vy},incomingVelocityB:{x:pin.vx,y:pin.vy},
        incomingVelocityAZ:ball.vz||0,incomingVelocityBZ:0,
        incomingNormalSpeedMs:-((ball.vx-pin.vx)*nx+(ball.vy-pin.vy)*ny+(ball.vz||0)*nz),timeSeconds:nowSeconds};
      var impact=pinPhysics.applyBallContact(ball,pin,event,true,{restitution:options.pinRestitution,
        fallSpeed:options.pinFallSpeed,defaultFallenRadius:options.defaultFallenRadius,nowMs:nowMs});
      if(!impact.applied)return null;
      if(impact.fallen){pin.causeOwner=ball.owner||"neutral";pin.causeObject=ball.id;pin.causeType="ball";pin.causeTimeSeconds=nowSeconds;}
      return impact;
    }
    function advanceOnCloth(ball, dt) {
      var r = ball.r, m = ball.m;
      var slipX = ball.vx - r * ball.omegaY;
      var slipY = ball.vy + r * ball.omegaX;
      var slip = Math.hypot(slipX, slipY);
      if (slip > 0.0005) {
        var jStop = m * slip / 3.5;
        var jLimit = options.slideFriction * m * options.gravity * dt;
        var j = Math.min(jStop, jLimit);
        var jx = -j * slipX / slip, jy = -j * slipY / slip;
        ball.vx += jx / m; ball.vy += jy / m;
        ball.omegaX += 2.5 * jy / (m * r); ball.omegaY -= 2.5 * jx / (m * r);
        if (j >= jStop - 1e-10) {
          ball.omegaX = -ball.vy / r; ball.omegaY = ball.vx / r;
          applyRollingResistance(ball, Math.max(0, dt - j / (options.slideFriction * m * options.gravity)));
        }
      } else {
        ball.omegaX = -ball.vy / r; ball.omegaY = ball.vx / r;
        applyRollingResistance(ball, dt);
      }
      ball.x += ball.vx * dt; ball.y += ball.vy * dt;
    }
    function applyRollingResistance(ball, dt) {
      var speed = Math.hypot(ball.vx, ball.vy);
      if (!speed || !dt) return;
      var next = Math.max(0, speed - options.rollResistance * options.gravity * dt), factor = next / speed;
      ball.vx *= factor; ball.vy *= factor;
      ball.omegaX = -ball.vy / ball.r; ball.omegaY = ball.vx / ball.r;
      if (!next) ball.omegaX = ball.omegaY = 0;
    }
    function resolveBallImpact(a, b, nx, ny) {
      var relNormal = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (relNormal >= 0) return null;
      var impulse = -(1 + options.restitution) * relNormal / (1 / a.m + 1 / b.m);
      a.vx -= impulse * nx / a.m; a.vy -= impulse * ny / a.m;
      b.vx += impulse * nx / b.m; b.vy += impulse * ny / b.m;
      var tx = -ny, ty = nx, invIa = 2.5 / (a.m * a.r * a.r), invIb = 2.5 / (b.m * b.r * b.r);
      var relContactX = (b.vx + b.omega * ny * b.r) - (a.vx - a.omega * ny * a.r);
      var relContactY = (b.vy - b.omega * nx * b.r) - (a.vy + a.omega * nx * a.r);
      var relContactZ = -b.r * (b.omegaX * ny - b.omegaY * nx) - a.r * (a.omegaX * ny - a.omegaY * nx);
      var invTangent = 1 / a.m + 1 / b.m + a.r * a.r * invIa + b.r * b.r * invIb;
      var invSpin = a.r * a.r * invIa + b.r * b.r * invIb;
      var jt = -(relContactX * tx + relContactY * ty) / invTangent, jz = -relContactZ / invSpin;
      var max = options.tangentFriction * impulse, magnitude = Math.hypot(jt, jz);
      if (magnitude > max) { var clamp = max / magnitude; jt *= clamp; jz *= clamp; }
      a.vx -= jt * tx / a.m; a.vy -= jt * ty / a.m;
      b.vx += jt * tx / b.m; b.vy += jt * ty / b.m;
      a.omega -= a.r * jt * invIa; b.omega -= b.r * jt * invIb;
      a.omegaX += a.r * jz * tx * invIa; a.omegaY += a.r * jz * ty * invIa;
      b.omegaX += b.r * jz * tx * invIb; b.omegaY += b.r * jz * ty * invIb;
      return { impulse: impulse, tangentImpulse: jt, verticalTangentImpulse: jz };
    }
    function resolveStandingPin(ball, pin, nowMs, nowSeconds) {
      if (!ball.inPlay || !pin.standing) return null;
      var dx = ball.x - pin.x, dy = ball.y - pin.y, distance = Math.hypot(dx, dy), min = ball.r + pin.r;
      if (distance > min + 1e-12) return null;
      if (distance < 1e-8) { dx = 1; dy = 0; distance = 1; }
      var nx = dx / distance, ny = dy / distance, closing = ball.vx * nx + ball.vy * ny;
      if (closing >= 0) return null;
      ball.x += nx * (min - distance); ball.y += ny * (min - distance);
      var speed = -closing, fallen = pinPhysics.shouldFall(speed, options.pinFallSpeed);
      if (fallen) {
        pinPhysics.markFallen(pin, speed, { fallSpeed: options.pinFallSpeed, nowMs: nowMs, direction: Math.atan2(ball.vy, ball.vx) });
        pin.standing = false;
        pin.causeOwner = ball.owner || "neutral"; pin.causeObject = ball.id; pin.causeType = "ball"; pin.causeTimeSeconds = nowSeconds;
        pin.vx = ball.vx * 0.40; pin.vy = ball.vy * 0.40; ball.vx *= 0.97; ball.vy *= 0.97;
      } else {
        var impulse = -(1 + options.pinRestitution) * closing * ball.m;
        ball.vx += impulse * nx / ball.m; ball.vy += impulse * ny / ball.m;
      }
      return { speed: speed, fallen: fallen };
    }
    function resolveFallenPinBall(ball, pin, defaultFallenRadius) {
      if (!ball.inPlay || pin.standing) return null;
      var dx = ball.x - pin.x, dy = ball.y - pin.y, distance = Math.hypot(dx, dy);
      var min = ball.r + pinPhysics.collisionRadius(pin, defaultFallenRadius);
      if (distance > min + 1e-12) return null;
      if (distance < 1e-8) { dx = 1; dy = 0; distance = 1; }
      var nx = dx / distance, ny = dy / distance, relative = (ball.vx - pin.vx) * nx + (ball.vy - pin.vy) * ny;
      if (relative >= 0) return null;
      var invBall = 1 / ball.m, invPin = 1 / pin.m, overlap = min - distance, correction = overlap / (invBall + invPin);
      ball.x += nx * correction * invBall; ball.y += ny * correction * invBall;
      pin.x -= nx * correction * invPin; pin.y -= ny * correction * invPin;
      var impulse = -(1 + 0.20) * relative / (invBall + invPin);
      ball.vx += impulse * nx * invBall; ball.vy += impulse * ny * invBall;
      pin.vx -= impulse * nx * invPin; pin.vy -= impulse * ny * invPin;
      return { impulse: impulse, normal: { x: nx, y: ny } };
    }
    function resolveRail(ball, nx, ny) {
      var normalSpeed = ball.vx * nx + ball.vy * ny;
      if (normalSpeed >= 0) return null;
      var normalImpulse = -(1 + options.railRestitution) * ball.m * normalSpeed;
      ball.vx += normalImpulse * nx / ball.m; ball.vy += normalImpulse * ny / ball.m;
      var tx = -ny, ty = nx, invI = 2.5 / (ball.m * ball.r * ball.r);
      var tangent = ball.vx * tx + ball.vy * ty - ball.omega * ball.r;
      var spin = -ball.r * (ball.omegaX * ny - ball.omegaY * nx);
      var jt = -tangent / (1 / ball.m + ball.r * ball.r * invI), jz = -spin / (ball.r * ball.r * invI);
      var max = options.railFriction * normalImpulse, magnitude = Math.hypot(jt, jz);
      if (magnitude > max) { var clamp = max / magnitude; jt *= clamp; jz *= clamp; }
      ball.vx += jt * tx / ball.m; ball.vy += jt * ty / ball.m;
      ball.omega -= ball.r * jt * invI;
      ball.omegaX += ball.r * jz * tx * invI; ball.omegaY += ball.r * jz * ty * invI;
      return { normalImpulse: normalImpulse, tangentImpulse: jt, verticalTangentImpulse: jz };
    }
    return { advanceOnCloth: advanceOnCloth, advanceFlight: advanceFlight, clearsRail: clearsRail, airborneExit: airborneExit, airborneRailContact: airborneRailContact, findPocketAtLanding: findPocketAtLanding, applyRollingResistance: applyRollingResistance,
      resolveBallImpact: resolveBallImpact, resolveBallImpact3D: resolveBallImpact3D, resolveBallPin3D: resolveBallPin3D, resolveStandingPin: resolveStandingPin,
      resolveFallenPinBall: resolveFallenPinBall, resolveRail: resolveRail };
  }
  return { create: create };
}));
