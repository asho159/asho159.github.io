import {monacoWallImpact,carryMonacoWallMotion} from './monaco-wall-physics.js?v=42';
import {stoppedInScudBox,serviceScudAtBox,scoredTime} from './scud-service.js?v=23';
import {guardrails} from './guardrails.js?v=47';
import {createMonzaEscape,breakEscapeBlocks} from './monza-escape.js?v=86';
import {createTrackEnvironment} from './track-environment.js?v=19';
import {createSpray} from './wet-visuals.js?v=43';
import {COMPOUNDS, createTires, updateTires} from './tires.js?v=23';
import {runoffDeceleration,runoffGrip,runoffSurface} from './track-boundary.js?v=6';
import {buildCircuit, disposeCircuit, updateCircuitScenery, CURB_OUTSIDE} from './circuit.js?v=47';
import {createRecords} from './records.js';
import {roadBank} from './gp-surface.js';
import {kerbContact,triangleHeight} from './time-attack-ground.js?v=43';
import {nearestPit} from './pit-lane.js?v=25';
import {MASS_KG, GRAVITY, WHEELBASE, DEFAULT_DRIVER_KG, driverSetup, scudTopSpeedKph, driveForce, grandPrixAeroLoad, resistanceForce, stepSteering, wheelSteering} from './vehicle.js?v=17';
const HALF_TRACK=.541;
const HALF_TREAD=.064;
const EDGE_LINE_HALF_WIDTH=.062;
const GATE_MARGIN=Math.hypot(WHEELBASE/2,HALF_TRACK)+HALF_TREAD+CURB_OUTSIDE;

export function createRace(T,scene,car,ranking) {
  let run=null;
  let rails,escapeRoute,course, track, points, gates, pitGateCount, sectorGates, setup, environment, spray;
  const surface={};
  const sprayCar={path:{dx:0,dz:1},speed:0,surface};
  const records=createRecords();
  let record,compoundName,seenGates,sectorRequirements,sectorInvalid,sessionSectors,previousSectorTime;
  let pitSegment=0, pitTimed=false;
  const escapeBlockHits=[null,null,null,null];
  let remainder=0;
  let active=false, moving=false, velocity=0, steer=0, heading=0;
  let wallMotion=null;
  let elapsed=0, closest=0, reverseHold=0, waitingForStart=false;
  let banks,visualSceneryScale=1;
  const state={speed:0,velocity:0,steerAngle:0,lap:1,current:0,last:null,best:null,offroad:false,invalid:false,progress:0,heading:0,roadGrade:0,onCurb:false,splits:[],referenceSplits:null,finishedSplits:null,sectorReference:[]};
  function findClosest() {
    let index=0,distance=Infinity;
    for(let i=0;i<points.length;i++){
      const p=points[i];
      const d=(car.position.x-p.x)**2+(car.position.z-p.z)**2;
      if(d<distance){index=i;distance=d;}
    }
    return {index,distance:Math.sqrt(distance)};
  }
  function findNearby() {
    const {x,z}=car.position;
    const count=points.length;
    let index=closest,distanceSquared=Infinity;
    for(let offset=-8;offset<=8;offset++){
      const candidate=(closest+offset+count)%count;
      const p=points[candidate];
      const d=(x-p.x)**2+(z-p.z)**2;
      if(d<distanceSquared){index=candidate;distanceSquared=d;}
    }
    if(distanceSquared>20**2) index=findClosest().index;
    const p=points[index];
    // Distance across the road is the component normal to the centerline.
    const lateral=Math.abs((x-p.x)*p.dz-(z-p.z)*p.dx);
    return {index,distance:lateral};
  }
  function roadHeight(x,z,trackLimit=false) {
    if(state.pit&&!trackLimit){
      const lane=course.pitLane;
      return nearestPit(lane,x,z,Math.max(0,pitSegment-3),Math.min(lane.points.length-1,pitSegment+4)).y+.024;
    }
    const count=points.length;
    const {curbSides,kerbSegments,runoffHeight}=track.userData;
    let road=null,kerb=null;
    for(let step=-3;step<=3;step++){
      const i=(closest+step+count)%count,j=(i+1)%count,a=points[i],b=points[j];
      if(!trackLimit&&curbSides[i]){
        kerb=Math.max(kerb??-Infinity,kerbContact(kerbSegments[0][i],x,z)??-Infinity,
          kerbContact(kerbSegments[1][i],x,z)??-Infinity);
      }
      const curb=trackLimit?curbSides[i]:0;
      const left=trackLimit?(curb&1?kerbSegments[0][i]?.width??CURB_OUTSIDE:EDGE_LINE_HALF_WIDTH):0;
      const right=trackLimit?(curb&2?kerbSegments[1][i]?.width??CURB_OUTSIDE:EDGE_LINE_HALF_WIDTH):0;
      const aw=a.halfWidth??course.width/2,bw=b.halfWidth??course.width/2;
      const ax=a.x-a.dz*(aw+left),az=a.z+a.dx*(aw+left);
      const bx=a.x+a.dz*(aw+right),bz=a.z-a.dx*(aw+right);
      const cx=b.x-b.dz*(bw+left),cz=b.z+b.dx*(bw+left);
      const dx=b.x+b.dz*(bw+right),dz=b.z-b.dx*(bw+right);
      // Use the same triangles as the asphalt, including on curved slopes.
      const ay=a.y??0,by=b.y??0;
      const aBank=banks[i],bBank=banks[j];
      const yLeftA=ay+aBank*(aw+left),yRightA=ay-aBank*(aw+right);
      const yLeftB=by+bBank*(bw+left),yRightB=by-bBank*(bw+right);
      const surface=triangleHeight(x,z,ax,az,yLeftA,cx,cz,yLeftB,bx,bz,yRightA)
        ??triangleHeight(x,z,bx,bz,yRightA,cx,cz,yLeftB,dx,dz,yRightB);
      if(surface!==null){
        if(trackLimit)return surface;
        road=Math.max(road??-Infinity,surface);
      }
    }
    if(trackLimit)return null;
    if(Number.isFinite(kerb))return Math.max(kerb,road??-Infinity);
    if(road!==null)return road;

    return runoffHeight(x,z)??points[closest].y??0;
  }
  function anyWheelOnTrack(){
    const {x,z}=car.position;
    const sin=Math.sin(heading),cos=Math.cos(heading);
    for(const axle of [-WHEELBASE/2,WHEELBASE/2])for(const side of [-HALF_TRACK,HALF_TRACK]){
      const wheelX=x+axle*sin+side*cos,wheelZ=z+axle*cos-side*sin;
      const yaw=heading+(axle>0?wheelSteering(steer,side):0);
      // Check across the tread, counting the painted boundary as track.
      for(const tread of [-HALF_TREAD,0,HALF_TREAD]){
        if(roadHeight(wheelX+tread*Math.cos(yaw),wheelZ-tread*Math.sin(yaw),true)!==null)return true;
      }
    }
    return false;
  }
  function followRoad() {
    const {x,z}=car.position;
    const sin=Math.sin(heading),cos=Math.cos(heading);
    const axle=WHEELBASE/2,halfTrack=HALF_TRACK;
    const rearX=x-sin*axle,rearZ=z-cos*axle,frontX=x+sin*axle,frontZ=z+cos*axle;
    const sideX=cos*halfTrack,sideZ=-sin*halfTrack;
    const rl=roadHeight(rearX+sideX,rearZ+sideZ),rr=roadHeight(rearX-sideX,rearZ-sideZ);
    const fl=roadHeight(frontX+sideX,frontZ+sideZ),fr=roadHeight(frontX-sideX,frontZ-sideZ);
    const front=(fl+fr)/2,rear=(rl+rr)/2;
    state.roadGrade=(front-rear)/WHEELBASE;
    const twist=Math.abs((fl-fr)-(rl-rr))/4;
    car.position.y=(front+rear)/2+course.startPosition[1]+twist;
    car.rotation.x=-Math.atan(state.roadGrade);
    car.rotation.z=Math.atan(((fl+rl)-(fr+rr))/(4*halfTrack));
  }
  function place() {
    const startBehind=course.timeAttackStartBehindLine??0;
    closest=startBehind?points.length-Math.round(startBehind*points.length/course.length):0;
    const p=points[closest];
    heading=course.startHeading??Math.atan2(p.dx,p.dz);
    if(startBehind)car.position.set(p.x,(p.y??0)+.018,p.z);
    else car.position.set(...course.startPosition);
    car.rotation.set(0,heading,0,'YXZ');
    remainder=0;velocity=0;steer=0;reverseHold=0;wallMotion=null;
    if(course.gridSlots)closest=findClosest().index;
    waitingForStart=Boolean(startBehind);
    Object.assign(state,{heading,offroad:false,onCurb:false,speed:0,velocity:0,steerAngle:0,roadGrade:0});
    followRoad();
  }
  function start(selectedCourse, driverKg, compound, visuals) {
    if(track)stop();
    run=null;state.penalty=0;state.penaltyUntil=0;state.lastPenalty=0;
    course=selectedCourse;visualSceneryScale=visuals.trees??1;
    rails=guardrails(course);
    escapeRoute=createMonzaEscape(course);
    setup=driverSetup(driverKg===54?54:65);
    environment=createTrackEnvironment(course,{...visuals,raceDuration:course.length*3/27});
    state.environment=environment.state;state.surface=surface;
    compoundName=Object.hasOwn(COMPOUNDS,compound)?compound:'MEDIUM';
    state.tires=createTires(compoundName,setup,environment.state.track,environment.state.air);
    Object.assign(state,{setup,driverKg:setup.kg,mass:setup.mass,nextCompound:null,servicedThisVisit:false,pitStops:0,raceTime:0});
    state.compound=compoundName;
    pitSegment=0;pitTimed=false;escapeBlockHits.fill(null);
    seenGates=new Set();
    sessionSectors=[Infinity,Infinity,Infinity];
    previousSectorTime=0;
    sectorInvalid=false;
    points=course.points;
    banks=Float32Array.from(points,(_,i)=>roadBank(course,i*course.length/points.length));
    const at=fraction=>points[Math.round(fraction*points.length)];
    const boundaries=course.sectorDistances?.map(m=>m/course.length)??[1/3,2/3];
    gates=course.checkpoints.map(at);
    // The Monaco pit branch leaves the main course before its last checkpoint.
    pitGateCount=course.pitLane?.sharedApron
      ?course.checkpoints.filter(fraction=>fraction<(points.length+course.pitLane.first)/points.length).length
      :gates.length;
    sectorGates=boundaries.map(at);
    sectorRequirements=[[],[],[]];
    for(const [i,fraction] of course.checkpoints.entries()){
      sectorRequirements[boundaries.filter(end=>fraction>=end).length].push(i);
    }
    track=buildCircuit(T,course,{...visuals,environment});
    spray=createSpray(T,scene,new Map([[sprayCar,{root:car}]]),visuals.spray??10,visuals.gpu);
    scene.add(track);
    active=true;moving=false;elapsed=0;
    record=records.get(course.trackId,Boolean(course.sectorDistances));
    Object.assign(state,{lap:1,current:0,last:null,best:record.lap?.time??null,invalid:false,progress:0,
      splits:[],referenceSplits:record.lap?(record.lap.splits??[null,null,record.lap.time]):null,finishedSplits:null,
      sectors:[],lastSectors:[],sectorCurrent:0,theoretical:null,pit:false,pitLap:false,lapKind:null,lastLapKind:null,pitViolation:null,pitApproach:false,
      pitLimiter:false,pitExitGreen:true,sessionTime:0,driverImpact:null,
      pitReady:false,pitLimit:course.pitLane?.limit??0,serviceRemaining:0});
    updateSectorReference();
    place();
  }
  function stop() {
    active=false;
    spray?.dispose();spray=null;
    if(track){
      scene.remove(track);
      disposeCircuit(track);
      track=null;
    }
    car.position.set(0,0,0);car.rotation.set(0,0,0,'XYZ');
  }
  function bestRecord(trackId,official){
    return records.get(trackId,official);
  }
  function bestTime(trackId,official) {
    return bestRecord(trackId,official).lap?.time??null;
  }
  function resetRecords(course,scope){
    records.reset(course.trackId,scope,Boolean(course.sectorDistances));
  }
  function updateSectorReference(){
    state.sectorReference=record.sectors.map(entry=>entry?.time??null);
    state.theoretical=state.sectorReference.every(Number.isFinite)
      ?state.sectorReference.reduce((sum,time)=>sum+time,0):null;
  }
  function crossGate(gate, previousX, previousZ, halfWidth) {
    const x=previousX-gate.x,z=previousZ-gate.z;
    const before=x*gate.dx+z*gate.dz;
    const after=(car.position.x-gate.x)*gate.dx+(car.position.z-gate.z)*gate.dz;
    if(before>=0||after<0)return false;
    const fraction=-before/(after-before);
    const crossX=x+(car.position.x-previousX)*fraction;
    const crossZ=z+(car.position.z-previousZ)*fraction;
    return Math.abs(crossX*gate.dz-crossZ*gate.dx)<=halfWidth;
  }
  function finishSector(index) {
    track.userData.cones?.reset();
    const time=elapsed-previousSectorTime;
    const previous=record.sectors[index]?.time??null;
    const valid=time>0&&!sectorInvalid&&sectorRequirements[index].every(gate=>seenGates.has(gate));
    let pace='invalid';
    if(valid){
      if(previous===null||time<previous){
        record.sectors[index]={time,compound:compoundName,driverKg:setup.kg};
        records.save(course.trackId,record);
        pace='fastest';
      }else pace=time<sessionSectors[index]?'ahead':'behind';
      sessionSectors[index]=Math.min(sessionSectors[index],time);
    }
    state.sectors.push({time,pace,previous});
    state.splits.push(elapsed);
    previousSectorTime=elapsed;
    sectorInvalid=state.pit;
    updateSectorReference();
  }
  function finishLap(viaPit=false) {
    state.finishedSplits=null;
    state.lastLapKind=state.lapKind;
    if(elapsed-state.penalty>3){
      const complete=state.sectors.length===2;
      if(complete)finishSector(2);
      state.lastSectors=state.sectors;
      const eligible=complete&&!state.invalid&&!state.pitLap&&seenGates.size===gates.length;
      if(complete){
        state.finishedSplits={splits:state.splits,reference:state.referenceSplits,eligible};
        state.lap++;
      }
      if(complete){state.last=elapsed;state.lastPenalty=state.penalty;}
      if(!eligible&&run){
        ranking.skip?.(run,state.pitLap?'피트 인랩 또는 아웃랩':state.invalid?'유효 랩 판정 실패':'섹터 또는 체크포인트 누락');
      }
      if(eligible){
        if(run)ranking.finish(run);
        const result={time:elapsed,penalty:state.penalty,splits:state.splits,compound:compoundName,driverKg:setup.kg};
        if(!record.lap||elapsed<record.lap.time){
          record.lap=result;
          records.save(course.trackId,record);
          state.best=elapsed;
          state.referenceSplits=result.splits;
        }
      }
    }
    clearLap(viaPit?'OUT LAP':null);
  }
  function clearLap(kind){
    elapsed=0;state.penalty=0;run=null;track.userData.cones?.reset();
    Object.assign(state,{invalid:false,pitViolation:null,lapKind:kind,pitLap:Boolean(kind),splits:[],sectors:[],
      current:0,sectorCurrent:0});
    seenGates.clear();sectorInvalid=state.pit;previousSectorTime=0;
  }
  function restartLap(){
    if(!active)return false;
    Object.assign(state,{pit:false,pitLimiter:false,pitReady:false,pitApproach:false,serviceRemaining:0,finishedSplits:null,progress:0});
    state.penaltyUntil=0;pitTimed=false;pitSegment=0;moving=false;
    clearLap(null);place();
    return true;
  }
  function setPitExitSignal(green){
    state.pitExitGreen=Boolean(green);
    track?.userData.pitSignal?.material.color.setHex(green?0x4afa76:0xff4346);
  }
  function violatePit(reason){
    state.invalid=true;sectorInvalid=true;
    state.pitViolation??=reason;
  }
  function cancelPitRequest(){
    if(!state.nextCompound)return false;
    state.nextCompound=null;
    return true;
  }
  function requestPitCompound(name){
    if(!active||!Object.hasOwn(COMPOUNDS,name))return false;
    state.nextCompound=name;
    return true;
  }
  function updatePit(near,halfWidth,lateral,previousX,previousZ){
    const lane=course.pitLane;
    const result={timed:false,suppressMain:state.pit};
    if(!lane)return result;
    state.pitApproach=false;
    const {x,z}=car.position;
    const n=points.length;
    const nearBranch=(near.index-lane.first+10+n)%n<=lane.last-lane.first+20;
    const closeToMonacoEntry=lane.sharedApron&&Math.hypot(x-lane.entry.x,z-lane.entry.z)<lane.width;
    const onPitSide=lateral*lane.side>=halfWidth-.8;
    if(!state.pit&&(!nearBranch||!lane.entryAtSpeedLine&&!onPitSide&&!closeToMonacoEntry))return result;
    const hit=state.pit
      ?nearestPit(lane,x,z,Math.max(0,pitSegment-10),Math.min(lane.points.length-1,pitSegment+11))
      :nearestPit(lane,x,z);
    if(!state.pit){
      const {entry}=lane;
      let entryGate;
      if(lane.entryAtSpeedLine){
        const pastLine=(x-entry.x)*entry.dx+(z-entry.z)*entry.dz>=0;
        state.pitApproach=!pastLine&&hit.index>0&&hit.index<=entry.index&&hit.distance<=lane.width/2;
        entryGate=Math.abs(hit.index-entry.index)<=3&&velocity>0&&
          crossGate(entry,previousX,previousZ,entry.halfWidth);
        if(!entryGate)return result;
      }else{
        const approach=hit.index>=entry.index-3&&hit.index<=entry.index+6;
        const forward=Math.sin(heading)*hit.dx+Math.cos(heading)*hit.dz;
        const main=points[near.index];
        const towardPit=lane.side*(Math.sin(heading)*main.dz-Math.cos(heading)*main.dx)>.28;
        const atPitMouth=onPitSide||closeToMonacoEntry&&towardPit;
        entryGate=approach&&atPitMouth&&velocity>0&&forward>.25&&crossGate(entry,previousX,previousZ,lane.width/2);
        const alongside=velocity>0&&forward>=-.10&&hit.index>=entry.index-3
          &&hit.index<lane.exit.index&&lateral*lane.side>halfWidth+.35;
        const pastEntry=(x-entry.x)*entry.dx+(z-entry.z)*entry.dz>=0;
        const reachedLane=alongside&&pastEntry&&hit.distance<=lane.width/2-.22;
        state.pitApproach=(approach||alongside&&hit.index<lane.speedStart.index)
          &&hit.distance<=lane.width/2+2.8;
        // The first pit line runs through the Antony Noghès junction. A car
        // entering along that junction may only fully leave the main road at the limiter line.
        if(closeToMonacoEntry&&reachedLane&&towardPit&&hit.index<=lane.speedStart.index+1)entryGate=true;
        if(!entryGate&&!reachedLane)return result;
      }

      state.servicedThisVisit=false;state.serviceRemaining=0;state.pit=true;state.pitLap=true;sectorInvalid=true;
      pitTimed=!lane.bypassesControl&&hit.index>lane.timing.index;
      state.lapKind=pitTimed?'OUT LAP':'IN LAP';
      state.pitLimiter=lane.entryAtSpeedLine||hit.index>=lane.speedStart.index&&hit.index<lane.speedEnd.index;
      if(!entryGate)violatePit('지정 출입구 이탈');
      result.suppressMain=true;
    }
    state.pitReady=false;
    pitSegment=Math.min(lane.points.length-2,Math.floor(hit.index));
    const crossed=gate=>crossGate(gate,previousX,previousZ,lane.width/2);
    const sharedApron=lane.sharedApron;
    const merging=sharedApron&&hit.index>=sharedApron[0].index&&hit.index<=lane.merge.index;
    const {speedStart,speedEnd,entry,exit,merge,box,timing}=lane;
    state.pitApproach=!state.pitLimiter&&hit.index<speedStart.index;
    const sideways=(x-hit.x)*hit.dz-(z-hit.z)*hit.dx;
    const yawOffset=Math.sin(heading)*hit.dz-Math.cos(heading)*hit.dx;
    const wheelReach=WHEELBASE/2*Math.abs(yawOffset)+
      (HALF_TRACK+HALF_TREAD)*Math.sqrt(Math.max(0,1-yawOffset*yawOffset));
    const forward=Math.sin(heading)*hit.dx+Math.cos(heading)*hit.dz;
    if(hit.index<entry.index-1||hit.index<speedEnd.index&&velocity>.55&&forward<-.35){
      violatePit('역주행');
      car.position.x=previousX;car.position.z=previousZ;
      velocity=0;
      return result;
    }
    const lineViolation=Math.abs(sideways)+wheelReach>lane.width/2+.075;
    if(lineViolation&&!merging)violatePit('피트 실선 침범');
    if(crossed(speedStart))state.pitLimiter=true;
    if(state.pitLimiter&&velocity*3.6>lane.limit+.25)violatePit('피트 과속');
    const pastEnd=hit.index>=speedEnd.index&&(x-speedEnd.x)*speedEnd.dx+(z-speedEnd.z)*speedEnd.dz>=0;
    if(crossed(speedEnd)||pastEnd)state.pitLimiter=false;
    if(!state.pitExitGreen&&crossed(exit)){
      violatePit('적색 출구 신호');
      car.position.x=previousX;car.position.z=previousZ;velocity=0;
      return result;
    }
    if(!lane.bypassesControl&&!pitTimed&&crossed(timing)){
      result.timed=true;pitTimed=true;
    }
    const crossedMerge=crossed(merge);
    const endDistance=(x-merge.x)*merge.dx+(z-merge.z)*merge.dz;
    // Use the paved merge as a fallback when a driver misses the timing gate aperture.
    const mergeWindow=lane.sharedApron?Math.ceil(course.pitMergeDistance*n/course.length):18;
    const inOutlet=hit.index>=speedEnd.index&&(near.index-lane.last+n+mergeWindow)%n<=2*mergeWindow;
    const rejoined=inOutlet&&near.distance<=halfWidth-.12&&anyWheelOnTrack();
    const pastMerge=hit.index>=merge.index-1&&endDistance>=0;
    const leftLane=!merging&&lineViolation&&hit.distance>lane.width/2+1.2;
    if(crossedMerge||pastMerge||rejoined||leftLane){
      if(!crossedMerge&&!pastMerge&&!rejoined)violatePit('지정 출입구 이탈');
      state.pit=false;state.pitReady=false;state.pitLimiter=false;state.pitApproach=false;
      return result;
    }
    state.pitReady=stoppedInScudBox(box,x,z,heading,velocity);
    if(state.pitReady){
      velocity=0;
      if(serviceScudAtBox(state,environment.state,true)){
        setup=state.setup;compoundName=state.compound;
        state.serviceRemaining=8.5;
        state.raceTime=scoredTime(state,state.sessionTime);
      }
    }
    return result;
  }
  function drive(dt,input) {
    state.sessionTime+=dt;
    const serviceHold=state.serviceRemaining>0;
    if(serviceHold)state.serviceRemaining=Math.max(0,state.serviceRemaining-dt);
    environment.update(dt);
    const lane=state.pit?course.pitLane:null;
    const point=lane?lane.points[pitSegment]:points[closest];
    const width=lane?lane.width/2:point.halfWidth??course.width/2;
    const offset=(car.position.x-point.x)*point.dz-(car.position.z-point.z)*point.dx;
    const fraction=lane?pitSegment/(lane.points.length-1):closest/points.length;
    environment.sample(fraction,offset,width,Boolean(lane),surface);
    state.raceTime=scoredTime(state,state.sessionTime);
    const curbWidth=track.userData.kerbSegments[offset<0?0:1][closest]?.width??0;
    const terrain=lane||state.pitApproach||escapeRoute?.contains(car.position.x,car.position.z)
      ?'track':runoffSurface(course,closest*course.length/points.length,offset,width,curbWidth,car.position);
    state.offroad=terrain!=='track';
    const previousX=car.position.x,previousZ=car.position.z;
    const demand=T.MathUtils.clamp(Number(input.steer)||0,-1,1);
    // Apply the wheel command directly; stepSteering handles steering response.
    const pedal=T.MathUtils.clamp((Number(input.gas)||0)-(Number(input.brake)||0),-1,1);
    const throttle=Math.max(0,pedal),brake=Math.max(0,-pedal);
    const oldVelocity=velocity;
    const speed=Math.abs(velocity);
    const gpOnAsphalt=course.grandPrixPerformance&&!state.offroad;
    const aeroLoad=gpOnAsphalt?grandPrixAeroLoad(speed):0;
    const slope=state.roadGrade;
    const groundProjection=1/Math.hypot(1,slope);
    const {mass,frontWeight,cgHeight,yawResponse}=setup;
    const gravityForce=-mass*GRAVITY*slope*groundProjection;
    const resistance=resistanceForce(speed,groundProjection,false,mass)+mass*runoffDeceleration(terrain,speed);
    // Balance rolling load at the mass-adjusted flat-road speed.
    const rollingTrim=(mass-MASS_KG)*.57;
    const driverForce=throttle?throttle*Math.min(
      driveForce(velocity,course.grandPrixPerformance,course.grandPrixPerformance?course.speedKph:scudTopSpeedKph(setup.kg,course.speedKph))+rollingTrim,
      mass*(state.offroad?7.5*runoffGrip(terrain):10*state.tires.grip*(1+aeroLoad*.23))):0;
    let force=gravityForce+driverForce-Math.sign(velocity)*resistance;
    const applyingBrake=brake&&!throttle;
    if(applyingBrake){
      const brakeDeceleration=state.offroad?9.6*runoffGrip(terrain):gpOnAsphalt?(16+5.5*aeroLoad)*groundProjection:11.5*groundProjection;
      if(velocity>0)force-=(state.offroad?mass:MASS_KG+DEFAULT_DRIVER_KG)*brake*brakeDeceleration*(state.offroad?1:state.tires.grip);
      else if(reverseHold>=.38){
        if(state.pit){force=0;violatePit('자력 후진');}
        else force-=mass*2.65*brake;
      }
      else if(velocity===0)force=0;
      if(velocity<=0)reverseHold+=dt;
      else reverseHold=0;
    }else reverseHold=0;
    if(velocity===0&&!applyingBrake){
      const standstillResistance=resistanceForce(0,groundProjection,false,mass)+mass*runoffDeceleration(terrain,0);
      force=Math.sign(force)*Math.max(0,Math.abs(force)-standstillResistance);
    }

    if(serviceHold||state.pitReady&&!throttle&&!brake)force=0;
    if(state.pitLimiter){
      const limit=state.pitLimit/3.6;
      force=Math.min(force,mass*Math.max(-6.2,2.3*(limit-velocity)));
    }
    velocity=serviceHold?0:Math.max(state.pit?0:-3,velocity+force/mass*dt);
    if(oldVelocity>0&&velocity<0)velocity=0;
    if(oldVelocity<0&&velocity>0&&!throttle)velocity=0;
    if(throttle||velocity>0)moving=true;
    // Bicycle-model yaw uses the same physical steering angle as the wheel meshes.
    const effectiveSpeed=(oldVelocity+velocity)*.5;
    const sideGrip=(11.2+9*aeroLoad)*runoffGrip(terrain)*groundProjection;
    // Longitudinal load transfer and tire load sensitivity affect turning grip.
    const frontLoad=T.MathUtils.clamp(frontWeight-(force-gravityForce)/mass*cgHeight/(WHEELBASE*GRAVITY),.17,.83);
    const balance=1.12-.09*Math.abs(2*frontLoad-1);
    const kerbGrip=course.environmentType==='monaco'&&state.onCurb?.96:1;
    const availableGrip=kerbGrip*sideGrip*(speed>2?1-.22*brake:1)*(state.offroad?1:balance*state.tires.grip);
    steer=stepSteering(steer,demand,effectiveSpeed,availableGrip,dt,course.grandPrixPerformance,yawResponse);
    const maxCurvature=availableGrip/Math.max(effectiveSpeed**2,1);
    const curvature=T.MathUtils.clamp(Math.tan(steer)/WHEELBASE,-maxCurvature,maxCurvature);
    const lateralAccel=effectiveSpeed**2*curvature;
    const slip=T.MathUtils.clamp((Math.abs(Math.tan(steer)/WHEELBASE)*effectiveSpeed**2-availableGrip)/25,0,1.25);
    updateTires(state.tires,setup,{
      speed,longitudinal:(velocity-oldVelocity)/dt,lateral:lateralAccel,slip,projection:groundProjection,
      wetness:surface.wetness,waterDepth:surface.waterDepth,aeroLoad:mass*GRAVITY*aeroLoad*.32,
      ambientTemperature:environment.state.air,roadTemperature:environment.state.track,
    },dt);
    const groundSpeed=effectiveSpeed*groundProjection;
    if(!state.offroad||lane)environment.pass(fraction,offset,width,Math.abs(groundSpeed)*dt,Boolean(lane));
    const deltaHeading=groundSpeed*curvature*dt;
    const midHeading=heading+deltaHeading*.5;
    let dx=Math.sin(midHeading)*groundSpeed*dt,dz=Math.cos(midHeading)*groundSpeed*dt;
    let nextHeading=heading+deltaHeading;
    const monaco=course.environmentType==='monaco';
    const solidWalls=monaco||course.environmentType==='yeonggwang';
    if(solidWalls){
      const motion=carryMonacoWallMotion(wallMotion,dx,dz,dt);
      dx=motion.dx;dz=motion.dz;nextHeading+=motion.spin;
      if(motion.locked)velocity=Math.sign(velocity)*Math.min(Math.abs(velocity),wallMotion.speed);
    }
    car.position.x+=dx;car.position.z+=dz;
    const tunnel=lane?.tunnel;
    const underpass=tunnel&&pitSegment>=tunnel[0].index-27&&pitSegment<=tunnel[1].index+45;
    const impact=solidWalls
      ?rails.vehicleCollision(previousX,previousZ,car.position.x,car.position.z,car.position.y,heading,.625,1.30,nextHeading)
      :underpass?null:rails.collision(previousX,previousZ,car.position.x,car.position.z,course.roadBridge||course.roadTunnel||tunnel?car.position.y:undefined);
    if(underpass&&!monaco){
      const surface=nearestPit(lane,car.position.x,car.position.z,Math.max(0,pitSegment-14),
        Math.min(lane.points.length-1,pitSegment+14));
      const side=(car.position.x-surface.x)*surface.dz-(car.position.z-surface.z)*surface.dx;
      const excess=Math.abs(side)-(lane.width/2-HALF_TRACK-HALF_TREAD);
      if(excess>0){
        car.position.x-=Math.sign(side)*surface.dz*excess;
        car.position.z+=Math.sign(side)*surface.dx*excess;
        velocity*=.58;
      }
    }
    if(impact){
      const beforeImpact=velocity;
      car.position.x=impact.x;
      car.position.z=impact.z;
      if(solidWalls){
        wallMotion=monacoWallImpact(impact,dx/dt,dz/dt,(nextHeading-heading)/dt);
        velocity=Math.sign(velocity||groundSpeed)*Math.min(Math.abs(velocity),wallMotion.speed);
        nextHeading=impact.yaw;
      }else velocity*=.30;
      // Read-only driver animation telemetry; collision response is unchanged.
      const strength=Math.abs(beforeImpact-velocity);
      if(strength>1)state.driverImpact={time:state.sessionTime,strength,side:Math.sign((impact.x-previousX)*Math.cos(heading)-(impact.z-previousZ)*Math.sin(heading))};
    }
    heading=nextHeading;
    car.rotation.y=heading;
    const near=course.widthProfile?findNearby():findClosest();
    closest=near.index;
    const halfWidth=points[closest].halfWidth??course.width/2;
    const roadPoint=points[closest];
    const lateral=(car.position.x-roadPoint.x)*roadPoint.dz-(car.position.z-roadPoint.z)*roadPoint.dx;
    const hasCurb=Boolean(track.userData.curbSides[closest]&(lateral<0?1:2));
    const actualCurb=track.userData.kerbSegments[lateral<0?0:1][closest]?.width??CURB_OUTSIDE;
    state.onCurb=hasCurb&&(monaco
      ?Math.abs(lateral)+HALF_TRACK>=halfWidth&&Math.abs(lateral)-HALF_TRACK<halfWidth+actualCurb
      :Math.abs(lateral)>halfWidth-.56&&Math.abs(lateral)<halfWidth+1.18);
    const pit=updatePit(near,halfWidth,lateral,previousX,previousZ);
    state.offroad=!state.pit&&!state.pitApproach&&!escapeRoute?.contains(car.position.x,car.position.z)&&
      runoffSurface(course,closest*course.length/points.length,lateral,halfWidth,hasCurb?actualCurb:0,car.position)!=='track';
    if(state.pit)state.onCurb=false;
    if(escapeRoute&&breakEscapeBlocks(escapeBlockHits,car.position.x,car.position.z,heading,
      WHEELBASE/2+.3,HALF_TRACK+HALF_TREAD,state.sessionTime))velocity*=.78;
    followRoad();
    const progress=closest/points.length;
    const hits=track.userData.cones?.step(dt,car.position.x,car.position.z,heading,velocity)??0;
    if(moving&&waitingForStart){
      const start=course.pitLane?.control??points[0];
      if(!pit.suppressMain&&crossGate(start,previousX,previousZ,start.halfWidth??course.width/2)){
        waitingForStart=false;
        clearLap(null);
      }
    }else if(moving){
      // Server replay currently validates only the Yeonggwang course.
      if(!elapsed&&course.trackId==='track07-yeonggwang-2026')run=ranking?.start(state.driverKg);
      if(run&&run.trace.length<=144000)run.trace.push(dt,car.position.x,car.position.z,heading);
      if(hits){
        state.penalty+=5*hits;
        state.penaltyUntil=state.sessionTime+2;
        elapsed+=5*hits;
      }
      elapsed+=dt;
      const outside=!state.pit&&(!course.pitLane?.entryAtSpeedLine||!state.pitApproach)&&near.distance>=halfWidth-1.4&&!anyWheelOnTrack();
      if(outside){state.invalid=true;sectorInvalid=true;}
      if(state.pit)sectorInvalid=true;
      const sector=state.splits.length,sectorGate=sectorGates[sector];
      for(const [i,gate] of gates.entries()){
        if(!seenGates.has(i)&&!state.pit&&crossGate(gate,previousX,previousZ,(gate.halfWidth??course.width/2)+GATE_MARGIN))seenGates.add(i);
      }
      if(sectorGate&&crossGate(sectorGate,previousX,previousZ,(sectorGate.halfWidth??course.width/2)+4))finishSector(sector);
      if(pit.timed){
        if(state.sectors.length===2&&gates.slice(0,pitGateCount).every((_,i)=>seenGates.has(i)))finishLap(true);
        else {clearLap('OUT LAP');violatePit('체크포인트 누락');}
      }else if(!pit.suppressMain&&crossGate(course.pitLane?.control??points[0],previousX,previousZ,course.width/2+4)){
        // Oscillating across a control line cannot restart a lap already in progress.
        if(state.sectors.length===2||progress<.02&&elapsed-state.penalty>course.length/Math.max(55,course.speedKph??80)*1.5&&seenGates.size>0)finishLap();
      }
    }
    Object.assign(state,{progress,heading,velocity,steerAngle:steer,speed:Math.abs(velocity)*3.6,current:elapsed,
      sectorCurrent:elapsed-previousSectorTime});
  }
  function updateWetScenery(cameraPosition){
    track?.userData.updateWetSurface?.(state.sessionTime);
    if(!spray)return;
    sprayCar.path.dx=Math.sin(heading);sprayCar.path.dz=Math.cos(heading);
    sprayCar.speed=Math.abs(velocity);
    spray.update(state.sessionTime,cameraPosition,null);
  }
  function update(dt,input={}) {
    if(!active||!Number.isFinite(dt)||dt<=0)return state;
    remainder+=Math.min(dt,0.25);
    while(remainder+1e-10>=1/60){remainder-=1/60;drive(1/60,input);}
    return state;
  }
  return {start,stop,update,setWeather(next){environment.setWeather(next);},cameraGround(x,z){return roadHeight(x,z);},updateScenery(position){updateCircuitScenery(track,position,visualSceneryScale);track?.userData.updateEscapeBlocks?.(escapeBlockHits,state.sessionTime);updateWetScenery(position);},bestTime,bestRecord,resetRecords,requestPitCompound,cancelPitRequest,restartLap,setPitExitSignal,get state(){return state;}};
}
