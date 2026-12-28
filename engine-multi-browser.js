"use strict";
// Il motore multiplo gestisce anche acchito e accosto di spareggio.
window.makeMultiPreviewEngine=function(isOrdinary,tableSpec){
  const legacy=window.BoccettePoolModule.makeEngine();
  let balls=[],pins=[],active=false,shotId=null,elapsed=0,history=[],counter=0,table=null,recent=[],shotPath=null,shotBallId=null;
  function record(type,details,time){
    if(!shotId)return;
    const sequence=history.length+1;
    history.push({type,...details,timeSeconds:Number.isFinite(time)?time:elapsed,
      shotId,sequence,eventId:shotId+"-event-"+sequence});
  }
  const player=owner=>owner==="self"?"player-self":owner==="opponent"?"player-opponent":null;
  function ordered(){
    return history.slice().sort((a,b)=>a.timeSeconds-b.timeSeconds||a.sequence-b.sequence)
      .map((e,i)=>({...e,sequence:i+1,eventId:shotId+"-event-"+(i+1)}));
  }
  function step(dt){
    if(!active)return legacy.step(dt);
    const firstNew=history.length;
    for(const b of balls){
      if(!Number.isFinite(b.z))b.z=b.r;
      if(!Number.isFinite(b.vz))b.vz=0;
    }
    const result=window.BoccetteMultiModule.simulateMulti(balls,pins,table,dt,
      {step:.001,simultaneous:true,maxEvents:5000,
        onFloor(b,time){if(b.id===shotBallId&&shotPath.firstClothTime===null)shotPath.firstClothTime=elapsed+time;},
        onMotion(b,from,to,time,duration){if(b.id===shotBallId){
          shotPath.maxCenterYM=Math.max(shotPath.maxCenterYM,from,to);
          if(to+b.r<=table.lengthM/2&&from+b.r>table.lengthM/2){
            const fraction=(table.lengthM/2-b.r-from)/(to-from);
            shotPath.contacts4N.push({type:"lower",timeSeconds:elapsed+time+duration*fraction});
          }
        }},
        onRail(b,id,time){if(b.id===shotBallId){
          shotPath.contacts4N.push({type:id.startsWith("jaw-side-")&&id.endsWith("-upper")?"jaw":id==="top"?"upper_rail":"other_rail",timeSeconds:elapsed+time});
        }},
        onContact(a,b,time){if(a.id===shotBallId||b.id===shotBallId){
          const target=a.id===shotBallId?b:a;
          const t=elapsed+time;
          if(!shotPath.contactFrames.length||Math.abs(shotPath.contactFrames.at(-1).timeSeconds-t)>1e-8){
            shotPath.contactFrames.push({timeSeconds:t,positions:balls.filter(b=>b.inPlay!==false).sort((a,b)=>a.id.localeCompare(b.id))
              .map(b=>({id:b.id,positionM:{x:b.x,y:b.y}}))});
          }
          if(shotPath.firstObjectTime===null)shotPath.firstObjectTime=elapsed+time;
          shotPath.contacts.push({objectId:target.id,positionM:{x:target.x,y:target.y},timeSeconds:elapsed+time});
          const mid=table.lengthM/2;
          shotPath.contacts4N.push({type:target.y-target.r>mid?"upper_object":target.y+target.r<=mid?"lower_object":"other_object",timeSeconds:t});
        }}
      });
    for(const e of result.events){
      const t=elapsed+e.time;
      if(e.type==="balls"){
        const [aId,bId]=e.id.split("|");record("collision",{aId,bId},t);
      }else if(e.type==="pin"){
        record("collision",{aId:e.ballId,bId:e.id},t);
        const p=pins.find(p=>p.id===e.id),b=balls.find(b=>b.id===e.ballId);
        if(p&&b){if(e.fallen===p.id&&!p.causeType||p.standing&&!p.causeObject){
          p.causeObject=b.id;p.causeType="ball";p.causeOwner=b.owner;p.causeTimeSeconds=t;
        }
          p.motionObject=b.id;p.motionType="ball";p.motionOwner=b.owner;}
      }else if(e.type==="pins"){
        const [aId,bId]=e.id.split("|");record("collision",{aId,bId},t);
        if(e.fallen){
          const fallen=pins.find(p=>p.id===e.fallen);
          if(fallen){fallen.causeType="pin";fallen.causeObject=fallen.causeObject|| (fallen.id===aId?bId:aId);}
        }
      }else if(e.type==="rail"){
        record("rail_contact",{objectId:e.ballId,railId:e.id,faceId:e.id,...(e.positionM?{positionM:e.positionM}:{})},t);
        if(e.ballId===shotBallId)shotPath.rails.push(e.id);
      }
      else if(e.type==="floor")record("table_contact",{objectId:e.ballId},t);
      else if(e.type==="pocket"||e.type==="exit"){
        record(e.type==="pocket"?"pocketed":"out_of_field",{objectId:e.ballId,
          ...(e.type==="pocket"?{holeId:e.id}:{})},t);
      }else if(e.type==="pinSupportFall"){
        // La caduta è registrata insieme agli altri birilli.
      }else if(e.type==="pocketed"||e.type==="out_of_field"){
        record(e.type,{objectId:e.pinId,...(e.type==="pocketed"?{holeId:e.holeId}:{})},t);
      }
      if(e.fallen){
        const p=pins.find(p=>p.id===e.fallen);
        if(p){p.causeTimeSeconds=t;record("pin_fallen",{pinId:p.id,causedByObjectId:p.causeObject||null,
          causeType:p.causeType,causeOwnerPlayerId:player(p.causeOwner)},t);}
      }
      if(e.type==="pocket"||e.type==="exit"){
        const b=balls.find(b=>b.id===e.ballId);
        if(b){b.vx=0;b.vy=0;b.vz=0;b.pocketedAt=performance.now();}
      }
    }
    const kind=id=>pins.some(p=>p.id===id)?"birillo":balls.find(b=>b.id===id)?.key==="blue"?"pallino":"boccia";
    recent=history.slice(firstNew);
    for(const e of recent)if(e.type==="collision"){
      e.aKind=kind(e.aId);e.bKind=kind(e.bId);
    }
    elapsed+=dt;
  }
  return {
    isMulti(){return active;},
    reset(b,p){balls=b;pins=p;active=false;shotId=null;elapsed=0;history=[];recent=[];table=null;shotPath=null;shotBallId=null;legacy.reset(b,p);},
    launch(id,vx,vy,spin,roll,elevation){
      active=isOrdinary();
      if(!active)return legacy.launch(id,vx,vy,spin,roll,elevation);
      const b=balls.find(b=>b.id===id);if(!b)return false;
      shotId="multi-shot-"+(++counter);elapsed=0;history=[];recent=[];table=tableSpec();
      shotBallId=id;shotPath={maxCenterYM:b.y,radiusM:b.r,contacts:[],contactFrames:[],rails:[],contacts4N:[],
        firstClothTime:(elevation||0)>0?null:0,firstObjectTime:null};
      b.z=b.r;b.vz=Math.hypot(vx,vy)*Math.tan((elevation||0)*Math.PI/180);
      // Convenzione del piano: il punto inferiore della boccia ha velocità
      // nulla quando omegaX = -vy/r e omegaY = vx/r.
      const factor=Number.isFinite(roll)?roll:1;
      b.omega=Number.isFinite(spin)?spin:0;
      b.omegaX=-vy/b.r*factor;
      b.omegaY=vx/b.r*factor;
      return true;
    },
    step,sync(b,p){if(!active)legacy.sync(b,p);},
    drainEvents(){return active?{collisions:[],pockets:[],outOfField:[],tableContacts:[]}:legacy.drainEvents();},
    recordEvent(type,details,t){return active?record(type,details,t):legacy.recordEvent(type,details,t);},
    getShotId(){return active?shotId:legacy.getShotId();},
    getCurrentTime(){return active?elapsed:legacy.getCurrentTime();},
    getShotEvents(){return active?ordered():legacy.getShotEvents();},
    getRecentEvents(){return recent;},
    getShotReport(objects,awards,foul){
      if(!active)return legacy.getShotReport(objects,awards,foul);
      const events=ordered(),sequence=events.length+1;
      events.push({type:"shot_settled",shotId,sequence,eventId:shotId+"-event-"+sequence,
        timeSeconds:elapsed,simulationDurationSeconds:elapsed,objects});
      return {shotId,events,shotPath,finalObjects:objects,pointAwards:awards||[],foul:foul||null};
    },
    isSettled(){return active?balls.every(b=>b.inPlay===false||Math.hypot(b.vx,b.vy)<.005&&
      Math.abs(b.vz||0)<.005&&b.z<=b.r+1e-6)&&pins.every(p=>p.offTable||Math.hypot(p.vx,p.vy)<.005):legacy.isSettled(balls,pins);},
    getClosestApproach(...args){return active?null:legacy.getClosestApproach(...args);},
    getExactContacts(){return active?[]:legacy.getExactContacts();},
    disableBall(id){if(!active)legacy.disableBall(id);}
  };
};
