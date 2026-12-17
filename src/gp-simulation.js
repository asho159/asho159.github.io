import {monacoWallImpact,carryMonacoWallMotion} from './monaco-wall-physics.js?v=42';
import {QUALIFYING_LENGTH,qualifyingOrder,qualifyCut,qualifyingGrid,limitsViolated} from './gp-qualifying.js';
import {FORMULA_SHIFT_SPEEDS as gearSpeeds} from './SteeringWheelLED.js?v=90';
import {createRaceControl} from './gp-race-control.js?v=86';
import {guardrails} from './guardrails.js?v=47';
import {createMonzaEscape,breakEscapeBlocks} from './monza-escape.js?v=86';
import {beginEscapeReview,updateEscapeReview,profileTravelTime,classifiedTime} from './gp-escape-rules.js?v=79';
import {runoffDeceleration,runoffGrip,runoffSurface} from './track-boundary.js?v=93';
import {nearestPit} from './pit-lane.js?v=25';
import {brakeCapacity} from './gp-brakes.js?v=77';
import {buildPitRoute, GP_TEAMS, PIT_COMPOUNDS, PIT_STOP_SECONDS, pitRequired, strategyCompound, teamPitBoxes} from './gp-pit.js?v=26';
import {createTrackEnvironment} from './track-environment.js?v=100';
import {createTires, FORMULA_TIRE_SETUP, updateTires} from './tires.js?v=80';
import {CALIBRATED_LINES} from './gp-calibrated-lines.js?v=93';
import {DEFAULT_LINE,DEFAULT_TRAFFIC,GP_TUNING} from './gp-tuning.js?v=78';
import {aeroFor, createEnergy, ENERGY_CAPACITY, DRS_ZONES, drsDetectionAllowed, engineAcceleration,
  inDRSZone, selectBoost, updateEnergy, updateWake, wakeStrength} from './gp-power-unit.js?v=103';
import {angleDelta, buildRacingLine, clamp, mix, wrap} from './gp-racing-line.js?v=27';

// Pace, braking, overtaking, tire care, consistency, aggression, defense and wet skill.
const DRIVER_STATS={
  FER:[98,97,95,92,98,.77,.76,.96],
  KIM:[96,99,98,88,94,.87,.73,.78],
  NOV:[95,93,94,98,97,.65,.92,.69],
  ITO:[92,96,93,91,95,.61,.79,.86],
  CHO:[94,94,99,86,91,.94,.91,.89],
  ROJ:[93,92,95,94,93,.74,.88,.65],
  MAR:[91,90,89,99,96,.60,.83,.74],
  HAN:[95,98,97,90,94,.85,.82,.82],
  PAT:[90,91,92,93,92,.66,.68,.60],
  SEN:[92,95,96,89,90,.90,.73,.95],
};
const RATINGS=Object.fromEntries(Object.entries(DRIVER_STATS).map(([code,stats])=>{
  const [pace,braking,passing,tireCare,consistency,aggression,defense,wet]=stats;
  const care=.56+(tireCare-86)*.031,repeatability=.70+(consistency-90)*.034;
  return [code,{
    pace:.982+(pace-90)*.0045,braking:.74+(braking-90)*.023,
    passing:.72+(passing-89)*.023,tireCare:care,consistency:repeatability,
    aggression,defense,wet,energyManagement:.35*care+.65*repeatability,
  }];
}));
const START_LIGHTS=4.75;
const STEP=1/60;
const TIMING_SPACING=5;
const TIMING_ORIGIN=-80; // Before the last grid slot at -78 m.
const WHEELBASE=3.33;
const HALF_LENGTH=2.59,HALF_WIDTH=1.09; // The 5.18 × 2.18 m Formula GP GLB.
const SIDE_CLEARANCE=2*HALF_WIDTH+.32;
const LENGTH_CLEARANCE=2*HALF_LENGTH+.35;

function lateralGrip(weather,skill){
  if(weather==='light-rain')return .78+.07*skill;
  if(weather==='heavy-rain')return .58+.12*skill;
  return weather==='cloudy'?.97:1;
}

function paceProfile(line,rating,performance,weather,tuning){
  const {spacing,gripCurvature}=line;
  const grip=lateralGrip(weather,rating.wet),top=106;
  const speeds=Float32Array.from(gripCurvature,(k,i)=>{
    const bank=9.81*line.banks[i]*Math.sign(line.signedCurvature[i]);
    const grade=line.grades[i];
    const crest=clamp((line.grades[(i+5)%gripCurvature.length]-grade)/(5*spacing),-.005,.004);
    return Math.min(top,Math.sqrt((14.2*grip*rating.pace*(tuning.cornerPace??1)*(1+line.paceDelta[i])+bank)/
      Math.max(.001,k-.0030*performance.downforce*grip-Math.min(0,crest)*.35)));
  });
  // Brake along the approach, using each driver's ability and the available grip.
  const accuracy=.69+.13*rating.braking;
  for(let i=speeds.length*2-1;i>=0;i--){
    const at=i%speeds.length;
    const next=speeds[(at+1)%speeds.length];
    const lateral=gripCurvature[at]*next*next;
    const capacity=16.3*grip+.0034*performance.downforce*next*next*grip*grip;
    const reserve=Math.sqrt(Math.max(.48,1-.54*(lateral/capacity)**2));
    const brake=brakeCapacity(next,grip,{combined:reserve,downforce:.0034*performance.downforce*next**2,brakeScale:performance.brakes})*accuracy*tuning.brakeScale*(1+line.brakeDelta[at]);
    speeds[at]=Math.min(speeds[at],Math.sqrt(next**2+2*Math.max(4,brake+9.81*line.grades[at])*spacing));
  }
  return speeds;
}

function place(line,driver,distance,offset){
  const point=line.sample(distance);
  Object.assign(driver,{distance,offset,x:point.x+point.dz*offset,y:point.y,
    z:point.z-point.dx*offset,yaw:Math.atan2(point.dx,point.dz),steer:0});
}

function separatingImpulse(a,b,result){
  const ax=Math.sin(a.next.yaw),az=Math.cos(a.next.yaw);
  const bx=Math.sin(b.next.yaw),bz=Math.cos(b.next.yaw);
  const x=b.next.x-a.next.x,z=b.next.z-a.next.z;
  const parallel=Math.abs(ax*bx+az*bz),cross=Math.abs(ax*bz-az*bx);
  const length=HALF_LENGTH+.023,width=HALF_WIDTH+.023;
  const longRadius=length*(1+parallel)+width*cross;
  const sideRadius=width*(1+parallel)+length*cross;
  const f0=x*ax+z*az,f1=x*bx+z*bz,s0=x*az-z*ax,s1=x*bz-z*bx;
  const l0=longRadius-Math.abs(f0),l1=longRadius-Math.abs(f1);
  const w0=sideRadius-Math.abs(s0),w1=sideRadius-Math.abs(s1);
  const depth=Math.min(l0,l1,w0,w1);
  if(depth<=0)return false;
  if(depth===l0){result.x=ax*Math.sign(f0||1);result.z=az*Math.sign(f0||1);}
  else if(depth===l1){result.x=bx*Math.sign(f1||1);result.z=bz*Math.sign(f1||1);}
  else if(depth===w0){result.x=az*Math.sign(s0||1);result.z=-ax*Math.sign(s0||1);}
  else{result.x=bz*Math.sign(s1||1);result.z=-bx*Math.sign(s1||1);}
  result.depth=depth+.002;
  return true;
}

function pitAdvance(speed,acceleration,time,ceiling){
  speed=Math.min(speed,ceiling);
  if(Math.abs(acceleration)<.01)return speed*time;
  const terminal=acceleration>0?ceiling:0;
  const accelerating=Math.min(time,(terminal-speed)/acceleration);
  return (speed+.5*acceleration*accelerating)*accelerating+terminal*(time-accelerating);
}

function pitPose(route,distance,index){
  const point=route.sample(distance,index);
  const before=route.sample(distance-.5,index),after=route.sample(distance+.5,index);
  return {...point,yaw:Math.atan2(after.x-before.x,after.z-before.z)};
}

function pitOverlap(a,b,lengthMargin,widthMargin){
  const ax=Math.sin(a.yaw),az=Math.cos(a.yaw),bx=Math.sin(b.yaw),bz=Math.cos(b.yaw);
  const parallel=Math.abs(ax*bx+az*bz),cross=Math.abs(ax*bz-az*bx);
  const length=HALF_LENGTH+lengthMargin,width=HALF_WIDTH+widthMargin;
  const forward=length*(1+parallel)+width*cross,across=width*(1+parallel)+length*cross;
  const x=b.x-a.x,z=b.z-a.z;
  return Math.abs(x*ax+z*az)<forward&&Math.abs(x*bx+z*bz)<forward&&
    Math.abs(x*az-z*ax)<across&&Math.abs(x*bz-z*bx)<across;
}

function migratedPitWeather(saved,pitLane){
  const previous=saved?.pitWater;
  if(!previous?.length||!pitLane)return saved;
  const oldCells=previous.length/3,newCells=Math.max(4,Math.ceil(pitLane.length/36));
  if(oldCells===newCells)return saved;
  const pitWater=Array.from({length:newCells*3},(_,i)=>{
    const at=clamp((Math.floor(i/3)+.5)*oldCells/newCells-.5,0,oldCells-1);
    const cell=Math.floor(at),lane=i%3;
    return mix(previous[cell*3+lane],previous[Math.min(cell+1,oldCells-1)*3+lane],at-cell);
  });
  return {...saved,pitWater};
}

export function createGrandPrixSimulation(course,laps,weather,random=Math.random,{carCount=10,playerControls=null,flyingStart=false,tuning,season,time:timeOfDay,snapshot=null,qualifying=false,gridOrder=null,timeAttackCompound=null}={}){
  if(!Number.isInteger(laps)||laps<1||laps>60)throw new RangeError('Select between 1 and 60 laps');
  if(qualifying&&carCount!==10)throw new RangeError('Qualifying needs the full grid');
  if(flyingStart&&carCount!==1)throw new RangeError('Flying start requires exactly one car');
  const timeAttack=flyingStart&&PIT_COMPOUNDS.includes(timeAttackCompound);
  const distanceGatedDRS=!qualifying&&!timeAttack;
  const persisted=GP_TUNING[course.trackId];
  const linePlan={...DEFAULT_LINE,...(tuning?.line??CALIBRATED_LINES[course.trackId]??persisted?.line??course.lineProfile)};
  const traffic={...DEFAULT_TRAFFIC,...(tuning?.traffic??persisted?.traffic)};
  const wetPlan={...linePlan,brakeScale:linePlan.brakeScale*1.03,preview:linePlan.preview-.025};
  const line=buildRacingLine(course,linePlan),{length}=course;
  const geometryVersion=course.geometryVersion??1;
  const savedGeometry=snapshot?.geometryVersion??1;
  const reflectedSave=Boolean(course.worldScenery&&snapshot&&savedGeometry<3&&geometryVersion>=3);
  const revisedMonaco=Boolean(course.environmentType==='monaco'&&snapshot&&savedGeometry<4&&geometryVersion===4);
  const newAlignment=reflectedSave||revisedMonaco;
  const savedEnvironment=revisedMonaco?migratedPitWeather(snapshot.environment,course.pitLane):snapshot?.environment;
  const modes=['clear','rain','mixed','after-rain'];
  const raceWeather=modes.includes(weather)?weather:null;
  const environment=createTrackEnvironment(course,{weather,season,time:timeOfDay,raceWeather,
    raceDuration:qualifying?QUALIFYING_LENGTH.reduce((sum,t)=>sum+t,0):length*laps/52,random,snapshot:savedEnvironment});
  const escapeRoute=createMonzaEscape(course);
  const rails=guardrails(course);
  const escapeBlockHits=snapshot?.escapeBlockHits?.slice()??[null,null,null,null];
  const pitRoute=buildPitRoute(course,line);
  const pitLane=course.pitLane,boxes=teamPitBoxes(pitLane);
  const teamRoutes=new Map(boxes.map(box=>[box.team,buildPitRoute(course,line,box)]));
  const garageFor=new Map(boxes.map(box=>[box.team,box]));
  const entryOffset=pitLane?pitLane.first*line.spacing+(pitLane.entry.index/(pitLane.points.length-1))*pitLane.length:0;
  const mandatory=Boolean(pitRoute&&!flyingStart&&!qualifying&&pitRequired(laps));
  const climate=environment.state;
  const spa=course.environmentType==='spa',monza=course.environmentType==='monza',monaco=course.environmentType==='monaco';
  let player=null;
  let profileWeather=snapshot?.profileWeather??(climate.wetness>.64?'heavy-rain':climate.wetness>.28?'light-rain':climate.weather);
  let pacePlan=profileWeather.endsWith('rain')?wetPlan:linePlan;
  const neutral={steer:0,gas:false,brake:false,drs:false,overtake:false};
  const drsWeather=()=>climate.wetness>.27?'light-rain':climate.weather;
  const drsZones=course.drs??DRS_ZONES[course.trackId]??[];
  const drsLayout=JSON.stringify(drsZones);
  const gridStart=course.gridStartDistance??0;
  const endurance=!qualifying&&laps>10;
  const queueQualifying=qualifying&&Boolean(course.worldScenery?.street);
  const caution={distance:0,until:0};
  const underCaution=(zone,time)=>time<caution.until&&inDRSZone(caution.distance,zone,length);
  const grid=GP_TEAMS.flatMap((team,index)=>team.drivers.map((code,slot)=>({
    team,code,number:index*2+slot+1,lot:random(),
  }))).sort((a,b)=>a.lot-b.lot);
  if(Array.isArray(gridOrder)){
    const positions=new Map(gridOrder.map((number,index)=>[number,index]));
    grid.sort((a,b)=>(positions.get(a.number)??Infinity)-(positions.get(b.number)??Infinity));
  }
  const savedGrid=snapshot?new Map(snapshot.drivers.map((driver,index)=>[driver.number,index])):null;
  if(savedGrid){
    if(savedGrid.size!==carCount||grid.filter(driver=>savedGrid.has(driver.number)).length!==carCount){
      throw new Error('Invalid saved race grid');
    }
    grid.sort((a,b)=>(savedGrid.get(a.number)??Infinity)-(savedGrid.get(b.number)??Infinity));
  }
  function makeDriver(driver,index){
    const rating=RATINGS[driver.code],gridOffset=(index%2?1:-1)*2.65;
    const compound=timeAttack?timeAttackCompound:climate.wetness>.57?'WET':climate.wetness>.30?'INTERMEDIATE':laps>=8&&rating.tireCare<.80?'HARD':
      laps<=3&&rating.tireCare>.78?'SOFT':'MEDIUM';
    const state={
      team:driver.team,number:driver.number,code:driver.code,rating,profile:paceProfile(line,rating,driver.team.performance,profileWeather,pacePlan),gridOffset,
      grip:lateralGrip(profileWeather,rating.wet),speed:0,accel:0,draft:0,dirtyAir:0,wear:0,
      fuel:endurance?8+(course.worldScenery?.street?20:0)+length*.00045*laps:5+length*.00136*laps,gear:1,shiftUntil:0,surface:{},compound,tires:createTires(compound,FORMULA_TIRE_SETUP,climate.track),
      input:{...neutral},controlBlend:0,tireSetup:{...FORMULA_TIRE_SETUP},timingLap:flyingStart||gridStart>0?0:-1,
      launch:.10+random()*.29,decisionAt:random()*.23,commitUntil:0,contactUntil:0,
      recoveryOffset:0,lastDefense:null,energy:createEnergy(),
      drsCrossings:drsZones.map(()=>null),drsByZone:drsZones.map(()=>null),
      drsEligible:false,drsActive:false,drsWing:0,trafficAhead:null,
      escape:null,escapeReview:null,penaltySeconds:0,penalties:[],trackLength:length,
      pit:null,pitOrder:null,pitStops:0,pitHistory:[],dsq:false,lastPitLap:-4,
      tactic:'grid',rival:null,tacticalOffset:0,front:null,gap:Infinity,
      lapStart:flyingStart||gridStart>0?0:null,bestLap:null,finish:null,travel:0,path:{},next:{},projection:{},previous:null,
      sectors:[],bestSectors:[null,null,null],lastSplit:flyingStart||gridStart>0?0:null,splitIndex:0,splits:[],
    };
    place(line,state,flyingStart?0:gridStart-6-index*8,flyingStart?line.offset(0):gridOffset);
    if(flyingStart){state.tactic='line';state.speed=line.interpolate(state.profile,0)*.94;state.launch=0;}
    if(timeAttack){
      place(line,state,-6,0);
      Object.assign(state,{speed:0,controlBlend:1,timingLap:-1,lapStart:null,lastSplit:null,
        attackLapValid:true,attackLastLap:null,attackLapCompound:compound});
    }
    state.lastTimingMark=Math.floor((state.distance-TIMING_ORIGIN)/TIMING_SPACING);
    state.passageTimes=[];
    return state;
  }
  const drivers=grid.slice(0,carCount).map(makeDriver);
  if(timeAttack)player=drivers[0];
  let elapsed=flyingStart?START_LIGHTS:0,remaining=0,finishers=0;
  const splitDistances=[...(course.sectorDistances??[length/3,length*2/3]),length];
  const raceDistance=length*laps;
  const control=createRaceControl(length,pitRoute,line,newAlignment?null:snapshot?.raceControl);
  const flag=control.state;
  if(newAlignment)flag.suspended=snapshot.raceControl?.suspended??0;
  const qualification=qualifying?structuredClone(snapshot?.qualification??{
    part:0,start:0,done:false,penalties:{},results:[],
  }):null;
  const deadline=()=>qualification.start+QUALIFYING_LENGTH[qualification.part];
  const qTime=()=>Math.max(0,deadline()-raceClock());
  const inactive=d=>d.qual?.phase==='ELIMINATED';
  const retiredObstacle=d=>d.retired&&!d.recovered;
  const hasTraffic=d=>!inactive(d)&&(!d.retired||retiredObstacle(d));
  const raceClock=()=>Math.max(0,raceTime()-flag.suspended);
  const redSlot=d=>flag.flag==='red'?flag.slots[d.number]:null;
  const redField=()=>flag.order.map(number=>drivers.find(d=>d.number===number)).filter(d=>d&&d.finish===null);

  function redProcedure(time,dt){
    const field=redField();
    if(!field.length){control.clear(time);return;}
    if(flag.phase==='pit-in'){
      if(course.worldScenery&&flag.reason==='트랙이 막힌 사고'){
        for(const d of field){
          if(!d.pit&&d.speed<1&&flag.blocked[d.number]&&(flag.stopped[d.number]??0)>25){
            retire(d,time,'트랙 차단 사고 · 회수');
          }
        }
      }
      for(const [index,d] of field.entries()){
        const slot=redSlot(d);
        if(d.retired)continue;
        const previous=field.slice(0,index).findLast(driver=>!driver.retired);
        const canQueue=!previous||previous.pit?.anchor===redSlot(previous).anchor;
        if(d.pit){
          d.pit.manual=false;
          if(slot.anchor===d.pit.anchor&&(!canQueue||d.pit.distance>slot.stop+1.4)){
            slot.anchor+=length;
          }
          slot.parked=d.pit.anchor===slot.anchor&&d.pit.distance>=slot.stop-1.4&&d.speed<.47;
          continue;
        }
        if(d.escape||d.distance<slot.anchor+pitRoute.start)continue;
        // A car which cannot enter in order keeps moving and takes the next opening.
        if(!canQueue||d.distance>slot.anchor+pitRoute.start+10){
          slot.anchor+=length;
          continue;
        }
        if(d.pitOrder){
          slot.pendingCompound=d.pitOrder.compound;
          slot.pendingAutomatic=d.pitOrder.automatic;
        }
        beginPit(d,{compound:null,anchor:slot.anchor,automatic:false},false);
      }
      if(field.every(d=>d.retired||redSlot(d).parked)){flag.phase='stopped';flag.holdTime=0;}
    }
    if(flag.phase==='stopped'&&flag.release===-1){
      flag.phase='outlap';
      for(const [index,d] of field.entries()){
        const slot=redSlot(d);
        slot.releasedAt=time+index*.80;
        slot.grid=d.pit.anchor+length+gridStart-6-index*8;
        slot.gridOffset=(index%2?1:-1)*2.65;
        slot.parked=false;
      }
    }
    if(flag.phase==='outlap'&&field.every(d=>redSlot(d).onGrid)){
      flag.phase='lights';flag.release=time+START_LIGHTS;
    }
    if(flag.phase==='lights'&&time>=flag.release){
      for(const d of field){
        const slot=redSlot(d);
        const target=Math.max(0,d.timingLap)*length+gridStart-6-flag.order.indexOf(d.number)*8;
        d.distance=target;
        d.previous.distance=target;
        d.gridOffset=slot.gridOffset;
        d.lastTimingMark=Math.floor((target-TIMING_ORIGIN)/TIMING_SPACING);
        d.lapStart=d.lastSplit=d.timingLap>=0?raceClock():null;
        if(qualifying){
          d.qual.phase='OUT LAP';
          d.qual.line=(Math.floor(target/length)+1)*length;
          d.lapStart=d.lastSplit=null;
        }
        d.splits=[];d.splitIndex=0;d.drsByZone.fill(null);d.drsCrossings.fill(null);
        if(d.escapeReview&&!d.escapeReview.resolved)d.escapeReview.resolved=true;
        if(slot.pendingCompound!==undefined){
          d.pitOrder=null;
          requestPit(d,slot.pendingCompound,slot.pendingAutomatic);
        }
        d.launch=time+.11+(d.number%5)*.037;
        setTactic(d,'grid',time);
      }
      control.clear(time,flag.manual);
      flag.stopped={};
      flag.restartGrace=time+12;
      flag.wetTime=0;
      return;
    }
    flag.suspended+=dt;
  }

  function noPassingTarget(d,cap){
    if(!control.restricted(d.distance)||d.pit||d.escape)return cap;
    let target=cap;
    for(const other of drivers){
      if(other===d||other.finish!==null||other.pit||other.escape||redSlot(other)?.onGrid)continue;
      const gap=control.circular(other.distance,d.distance);
      if(gap<=0||gap>120)continue;
      if(flag.flag==='red'&&flag.order.indexOf(other.number)>flag.order.indexOf(d.number))continue;
      if(flag.flag==='sc'&&flag.car.returnRequested||flag.flag==='red'&&flag.phase==='outlap'){
        target=Math.min(target,control.restartHeadway(other.speed,gap));
        continue;
      }
      const spacing=flag.flag==='sc'?12:flag.flag==='red'?11:8;
      target=Math.min(target,Math.max(0,other.speed+(gap-spacing)*.80),
        Math.sqrt(other.speed**2+12*Math.max(0,gap-spacing)));
    }
    return target;
  }
  const raceTime=()=>Math.max(0,elapsed-START_LIGHTS);
  const gapTo=(a,b)=>wrap(b.distance-a.distance+length*.5,length)-length*.5;
  const guide=(d,distance)=>line.offset(distance)*(1-.29*climate.wetness)*
    (.81+.19*d.rating.consistency);

  function sharesRoad(a,b){
    if(a.escape||b.escape){
      const separate=d=>d.escape&&d.escape.distance<escapeRoute.length-7;
      if(Boolean(separate(a))!==Boolean(separate(b)))return false;
    }
    const separate=d=>d.pit&&d.pit.distance>d.pit.route.entry+18&&d.pit.distance<d.pit.route.merge-12;
    return Boolean(separate(a))===Boolean(separate(b));
  }

  function nextPitLap(d){
    if(!pitRoute||d.finish!==null||d.pit)return null;
    const anchor=Math.ceil((d.distance-pitRoute.start+.2)/length)*length;
    return anchor>0&&(qualifying||anchor<raceDistance)?anchor:null;
  }

  function requestPit(d,compound,automatic=false){
    if(compound!==null&&!PIT_COMPOUNDS.includes(compound))return false;
    const anchor=d.pitOrder?.anchor??nextPitLap(d);
    if(anchor===null||d.pit)return false;
    d.pitOrder={compound,anchor,automatic};
    return true;
  }

  function planPit(d){
    if(!pitRoute||d.finish!==null||d.pit)return;
    if(qualifying&&d.qual.phase==='IN LAP'&&!d.pitOrder&&d!==player){
      requestPit(d,qualifyingCompound(),true);
    }
    if(!qualifying&&d.pitOrder===null&&d!==player&&d.timingLap>=0){
      const lap=d.timingLap+1,remaining=laps-lap;
      const baseLap=endurance?Math.round(laps*(.33+(d.number%5)*.025)):laps===5?2+d.number%3:3+d.number%5;
      const trafficPressure=d.gap<21&&d.front&&d.speed+1>d.front.speed;
      const preferredLap=clamp(baseLap+(trafficPressure&&d.wear>.08?-1:d.gap>90&&d.wear<.10?1:0),2,laps-1);
      const compound=strategyCompound(d,climate.wetness,climate.rain,remaining);
      const rainClass=name=>name==='WET'?2:name==='INTERMEDIATE'?1:0;
      const changeWet=rainClass(compound)!==rainClass(d.compound);
      const retry=lap-d.lastPitLap>=2;
      const due=mandatory&&!d.pitStops&&lap>=preferredLap;
      const anchor=due?nextPitLap(d):null;
      const doubleStack=due&&drivers.some(other=>other!==d&&other.team===d.team&&
        (other.pit??other.pitOrder)?.anchor===anchor&&Math.abs(other.distance-d.distance)<210);
      if(remaining>0&&((due&&(!doubleStack||remaining===1))||
        (retry&&changeWet&&(!mandatory||lap>=2||climate.wetness>.57))||
        (retry&&d.wear>.47&&remaining>=2))){
        // Reassess the weather at entry. A small per-driver difference spreads the queue.
        requestPit(d,compound,true);
      }
    }
    const order=d.pitOrder;
    if(d===player||order===null||d.distance<order.anchor+pitRoute.start)return;
    if(d.distance>order.anchor+entryOffset+10){
      d.pitOrder=null;
      requestPit(d,order.compound,order.automatic);
      return;
    }
    if(order.automatic&&order.compound!==null)order.compound=qualifying?qualifyingCompound():
      strategyCompound(d,climate.wetness,climate.rain,laps-d.timingLap-1);
    beginPit(d,order,false,Math.max(0,d.distance-order.anchor-pitRoute.start));
  }

  function inCoveredPit(pit){
    const tunnel=pitLane?.tunnel;
    if(!pit||!tunnel)return false;
    const station=pit.route.laneIndex(pit.index);
    return station>=tunnel[0].index-27&&station<=tunnel[1].index+45;
  }

  function beginPit(d,order,manual,distance){
    if(d.qual?.phase==='FLYING LAP'){
      d.qual.deleted++;d.qual.phase='IN LAP';d.lapStart=d.lastSplit=null;
    }
    const route=order.compound===null?pitRoute:teamRoutes.get(d.team);
    const hit=route.project(d.x,d.z,{index:0},true);
    d.pit={...order,route,manual,index:hit.index,distance:Math.max(hit.distance,distance??0),
      service:0,done:false,grade:0,stacked:false};
    d.pitOrder=null;
    setTactic(d,'pit',raceTime());
  }

  function manualEntryWindow(d){
    if(!pitLane||d!==player||d.pit)return null;
    const anchor=Math.round(d.distance/length)*length;
    const relative=d.distance-anchor;
    return relative>=entryOffset-85&&relative<=entryOffset+32?anchor:null;
  }

  function detectManualEntry(d){
    const anchor=manualEntryWindow(d);
    if(anchor===null)return;
    const gate=pitLane.entry,{next}=d;
    const along=(x,z)=>(x-gate.x)*gate.dx+(z-gate.z)*gate.dz;
    const across=(next.x-gate.x)*gate.dz-(next.z-gate.z)*gate.dx;
    const facing=Math.sin(next.yaw)*gate.dx+Math.cos(next.yaw)*gate.dz;
    if(along(d.x,d.z)>=0||along(next.x,next.z)<0||Math.abs(across)>pitLane.width/2-.40||facing<.5)return;
    const main=line.sample(d.distance);
    const towardPit=pitLane.side*((next.x-main.x)*main.dz-(next.z-main.z)*main.dx);
    if(towardPit<main.halfWidth-.5)return;
    const order=d.pitOrder??{compound:null};
    beginPit(d,{...order,anchor},true);
  }

  function boxOccupied(d){
    const p=d.pit,box=p.route.box;
    return drivers.some(other=>other!==d&&other.team===d.team&&other.pit?.route===p.route&&
      other.pit.anchor===p.anchor&&other.pit.distance>p.distance+.4&&
      other.pit.distance>=box-7&&other.pit.distance<box+7.5);
  }

  function pitBayBlocked(d){
    const p=d.pit,{route}=p,bay=route.bay;
    const nearby=drivers.filter(other=>{
      if(other===d||!other.pit||other.pit.anchor!==p.anchor)return false;
      const traffic=other.pit,otherBay=traffic.route.bay;
      if(otherBay&&traffic.distance>=otherBay.approach&&!traffic.done&&other.speed<.43)return false;
      // A car already crossing keeps priority. For simultaneous departures,
      // give the already downstream car first use of any shared space.
      if(otherBay&&traffic.done&&traffic.distance<otherBay.mergeStart&&traffic.distance<p.distance)return false;
      return Math.hypot(other.x-d.x,other.z-d.z)<Math.max(32,other.speed*4+22);
    });
    if(!nearby.length)return false;
    // Predict swept clearance until the rear has cleared the diagonal exit.
    // The margins include the distance traveled between prediction samples.
    for(let t=0;t<=4;t+=.16){
      const progress=p.distance+pitAdvance(d.speed,3.5,t,9);
      if(progress>bay.mergeEnd+LENGTH_CLEARANCE)break;
      const a=pitPose(route,progress,p.index);
      for(const other of nearby){
        const q=other.pit,otherBay=q.route.bay;
        const leaving=otherBay&&q.done&&q.distance<otherBay.mergeEnd;
        const cap=leaving?Math.max(other.speed,9):Math.max(other.speed,q.route.limit);
        const acceleration=leaving?3.5:clamp(other.accel,-4,3);
        let predicted=q.distance+pitAdvance(other.speed,acceleration,t,cap);
        if(otherBay&&!q.done)predicted=Math.min(predicted,otherBay.queue>q.distance&&boxOccupied(other)?otherBay.queue:q.route.box);
        const b=t===0?{x:other.x,z:other.z,yaw:other.yaw}:pitPose(q.route,predicted,q.index);
        if(pitOverlap(a,b,1.15+.25*t,.28))return true;
      }
    }
    return false;
  }

  function pitTarget(d,look){
    const p=d.pit,s=p.distance,route=p.route;
    const slot=redSlot(d);
    const localLook=route.bay&&s>=route.bay.approach-look&&s<=route.bay.mergeEnd?Math.min(look,5.6):look;
    let point=route.sample(s+localLook,p.index);
    const limit=route.limit;
    const released=monza&&s>=route.speedEnd;
    let speed=s<route.speedEnd
      ?Math.min(44,Math.sqrt((limit-.65)**2+2*7*Math.max(0,route.speedStart-s-16)))
      :released?Infinity:Math.min(42,limit+3+(s-route.speedEnd)*.12);
    const monacoExit=course.environmentType==='monaco'&&s>=route.speedEnd-20;
    if(monacoExit||route.tunnel&&s+65>=route.tunnel[0]&&s<route.tunnel[1]+35){
      for(let ahead=0;ahead<=54;ahead+=6){
        const a=route.sample(s+ahead-4,p.index),b=route.sample(s+ahead,p.index),c=route.sample(s+ahead+4,p.index);
        const turn=angleDelta(Math.atan2(a.x-b.x,a.z-b.z),Math.atan2(b.x-c.x,b.z-c.z));
        const cornerSpeed=Math.sqrt(10/Math.max(.003,Math.abs(turn)/8));
        speed=Math.min(speed,Math.sqrt(cornerSpeed**2+12*Math.max(0,ahead-5)));
      }
    }
    if(d.qual?.phase==='PIT'&&raceClock()<d.qual.releaseAt)speed=0;
    if(p.compound!==null&&!p.done){
      const waiting=boxOccupied(d);
      p.stacked||=waiting&&s>=route.box-11;
      const toBox=(waiting?route.bay.queue:route.box)-s;
      speed=p.service>0||toBox<.32?0:Math.min(speed,
        Math.max(.5,Math.sqrt(2*4.2*Math.max(0,toBox-.48*d.speed))),toBox*1.35);
    }
    const bay=route.bay;
    if(bay&&!released&&s>bay.approach-19&&s<bay.mergeEnd){
      speed=Math.min(speed,Math.sqrt(9**2+2*6*Math.max(0,bay.approach-s-3)));
    }
    if(bay&&p.done&&s<bay.mergeStart&&pitBayBlocked(d)){
      const hold=bay.mergeStart-1.2;
      point=route.sample(Math.min(s+localLook,hold),p.index);
      speed=Math.min(speed,Math.max(0,(hold-s)*1.4));
    }
    const onThroughLane=pit=>!pit.route.bay||pit.distance<pit.route.bay.approach||
      pit.distance>pit.route.bay.mergeEnd;
    const sin=Math.sin(d.yaw),cos=Math.cos(d.yaw);
    for(const other of drivers){
      const traffic=other.pit;
      if(other===d||!hasTraffic(other)||!traffic||traffic.anchor!==p.anchor)continue;
      const dx=other.x-d.x,dz=other.z-d.z;
      const sharedLine=traffic.route===route||(onThroughLane(traffic)&&onThroughLane(p));
      const gap=sharedLine?traffic.distance-s:dx*sin+dz*cos;
      const side=Math.abs(dx*cos-dz*sin);
      const mergingAhead=traffic.done&&traffic.route.bay&&traffic.distance>=traffic.route.bay.mergeStart&&
        traffic.distance<traffic.route.bay.mergeEnd+3&&gap<22&&side<SIDE_CLEARANCE+.85;
      if(gap>0&&gap<85&&(sharedLine||mergingAhead||side<SIDE_CLEARANCE-.18)){
        const headway=7.4+.24*d.speed;
        const follow=Math.max(0,other.speed+(gap-headway)*1.20);
        const brake=Math.sqrt(other.speed**2+2*5.5*Math.max(0,gap-headway));
        speed=Math.min(speed,follow,brake);
      }
    }
    if(slot)speed=Math.min(speed,27);
    if(slot&&p.anchor===slot.anchor&&flag.phase!=='outlap'){
      const toStop=Math.max(0,slot.stop-s);
      speed=Math.min(speed,toStop<.36?0:Math.sqrt(8*toStop),toStop*1.25);
    }
    if(slot&&flag.phase==='outlap'&&raceTime()<slot.releasedAt)speed=0;
    if(s>route.merge-12&&s<route.length-11){
      const joinAt=p.anchor+route.end;
      const blocked=drivers.some(other=>{
        if(other===d||other.pit||other.retired||inactive(other))return false;
        const gap=control.circular(other.distance,joinAt);
        const margin=monacoExit?13+other.speed*.75:route.tunnel?7+Math.max(0,other.speed-5)*1.25:19+other.speed*1.5;
        return gap>-margin&&gap<12;
      });
      if(blocked){
        const hold=route.length-(monacoExit?14:17);
        // Once crossing the merge, continue predictably and let shared collision handling yield.
        if(!monacoExit||s<hold+.7)speed=Math.min(speed,Math.max(0,(hold-s)*1.35));
      }
    }
    return {point,speed:Math.min(speed,d.outLapSpeed??Infinity),released};
  }

  function updatePit(d,dt){
    const p=d.pit,route=p.route;
    const hit=route.project(d.next.x,d.next.z,p);
    p.distance=Math.max(p.distance,hit.distance);p.index=hit.index;
    p.grade=route.sample(p.distance,p.index).grade;
    if(p.distance>=route.speedStart&&p.distance<route.speedEnd){
      p.peakLimitedSpeed=Math.max(p.peakLimitedSpeed??0,d.next.speed*3.6);
    }
    const box=garageFor.get(d.team);
    const inBox=p.compound!==null&&Math.abs(p.distance-route.box)<1.4&&
      Math.hypot(d.next.x-box.x,d.next.z-box.z)<1.4&&!boxOccupied(d);
    if(p.compound!==null&&!p.done&&inBox&&d.next.speed<.43){
      p.service+=dt;
      if(p.service+1e-9>=PIT_STOP_SECONDS){
        p.done=true;
        if(d.qual?.sets)fitQualifyingTires(d,p.compound);
        else{
          d.compound=p.compound;
          d.tires=createTires(d.compound,d.tireSetup,climate.track);
        }
        if(monza)d.firstChicaneOutLap=p.anchor;
        if(qualifying){
          d.fuel=qualifyingFuel();
          d.energy=createEnergy();
          d.qual.phase='PIT';
          d.qual.releaseAt=raceClock()+4+(d.number%5)*1.8;
          d.drsByZone.fill(null);
        }
        d.pitStops++;
        d.lastPitLap=d.timingLap+1;
        d.pitHistory.push({compound:d.compound,time:raceTime(),duration:PIT_STOP_SECONDS,lap:d.lastPitLap,
          box:d.team.name,x:d.next.x,z:d.next.z,stacked:p.stacked});
      }
    }else if(!p.done)p.service=0;
    const distance=p.anchor+route.mainDistance(p.distance);
    const offset=(d.next.x-hit.x)*hit.dz-(d.next.z-hit.z)*hit.dx;
    if(p.distance>=route.length){
      if(qualifying){
        d.qual.phase='OUT LAP';
        d.qual.line=(Math.floor(distance/length)+1)*length;
      }
      d.lastPitSpeed=p.peakLimitedSpeed??0;
      d.pit=null;d.controlBlend=0;
      if(p.compound!==null&&!p.done)requestPit(d,p.compound,p.automatic);
      setTactic(d,'return',raceTime(),0,null,1.2);
      return line.project(d.next.x,d.next.z,distance,d.projection);
    }
    return {distance,offset,y:hit.y};
  }

  function setTactic(d,tactic,time,offset=0,rival=null,duration=0){
    d.tactic=tactic;d.tacticalOffset=offset;d.rival=rival;d.commitUntil=time+duration;
    d.urgentPass=false;
  }

  function laneTarget(d,distance,time=elapsed-START_LIGHTS){
    const ideal=guide(d,distance);
    if(time<d.contactUntil)return d.recoveryOffset;
    if(qualifying&&d.qual.yieldTo!==null)return d.qual.yieldTo;
    if(d.tactic==='grid')return ideal*.40+d.gridOffset;
    if(d.tactic==='attack'||d.tactic==='defend'||d.tactic==='retreat'||d.tactic==='crossover')return d.tacticalOffset;
    return ideal;
  }

  function scanFront(d){
    d.front=null;d.gap=Infinity;d.chaser=null;d.rearGap=Infinity;
    d.trafficAhead=null;
    let closest=Infinity,wake=0;
    for(const other of drivers){
      if(d===other||other.retired||inactive(other)||!sharesRoad(d,other))continue;
      const gap=gapTo(d,other);
      const lateral=Math.abs(d.offset-other.offset);
      if(gap>0&&gap<closest&&other.finish===null){d.trafficAhead=other;closest=gap;}
      if(gap>0&&gap<122&&other.finish===null){
        const contribution=wakeStrength(gap,lateral,d.speed,other.speed,2*HALF_LENGTH);
        // The nearest aligned cars provide most of the wake. Upstream wakes overlap.
        wake=1-(1-wake)*(1-contribution);
      }
      if(gap>0&&gap<d.gap&&lateral<2.64){d.front=other;d.gap=gap;}
      if(gap<0&&-gap<d.rearGap&&lateral<3.15){d.chaser=other;d.rearGap=-gap;}
    }
    return wake;
  }

  function drsZoneFor(d,time){
    d.drsEligible=false;
    if(d.pit||d.finish!==null||d.retired||d.escape||d.reversing)return null;
    const blocked=control.restricted(d.distance)||
      (drsWeather()!=='clear'&&drsWeather()!=='cloudy');
    for(const [index,zone] of drsZones.entries()){
      const inZone=inDRSZone(d.distance,zone,length);
      let permit=d.drsByZone[index];
      if(!distanceGatedDRS){
        if(!inZone)continue;
        const distance=d.distance-wrap(d.distance-zone.start,length);
        const start=Math.round((distance-zone.start)/length)*length+zone.start;
        if(permit?.distance!==start)permit=d.drsByZone[index]={distance:start,closed:false,opened:false};
      }
      if(!permit||permit.closed)continue;
      const since=d.distance-permit.distance;
      const span=wrap(zone.end-(distanceGatedDRS?zone.detect:zone.start),length);
      if(since<0||since>=span)continue;
      if(blocked||underCaution(zone,time)){
        if(permit.opened)permit.closed=true;
        continue;
      }
      d.drsEligible=true;
      if(inZone){permit.end=permit.distance+span;return permit;}
    }
    return null;
  }

  function recordDRSCrossings(from,dt){
    if(!distanceGatedDRS)return;
    for(const [index,zone] of drsZones.entries()){
      const crossed=[];
      for(const d of drivers){
        if(d.finish!==null||d.retired||d.pit||d.previous.inPit||d.escape||d.reversing)continue;
        const before=d.previous.distance;
        const lap=Math.floor((before-zone.detect)/length)+1;
        const distance=lap*length+zone.detect;
        if(d.distance<distance||d.drsCrossings[index]?.lap===lap)continue;
        const time=from-START_LIGHTS+dt*(distance-before)/(d.distance-before);
        crossed.push({d,distance,lap,time});
      }
      crossed.sort((a,b)=>a.time-b.time);
      for(const entry of crossed){
        const {d,distance,lap,time}=entry;
        let interval=Infinity;
        for(const other of drivers){
          const passage=other.drsCrossings[index];
          if(other===d||other.finish!==null||other.retired||other.pit||!passage)continue;
          const delta=time-passage.time;
          if(delta>=0)interval=Math.min(delta,interval);
        }
        d.drsCrossings[index]={lap,time};
        const deployment=distance+wrap(zone.start-zone.detect,length);
        d.drsByZone[index]=drsDetectionAllowed(interval,deployment,length,drsWeather(),
          underCaution(zone,time)||control.restricted(distance))
          ?{distance,closed:false,opened:false}:null;
      }
    }
  }

  function openLane(d,offset,front,time){
    for(const other of drivers){
      if(other===d||other===front||!sharesRoad(d,other))continue;
      const gap=gapTo(d,other);
      if(gap<-27||gap>97)continue;
      const future=gap+(other.speed-d.speed)*time+clamp(other.accel-d.accel,-9,9)*time*time*.35;
      if(Math.max(gap,future)<-8||Math.min(gap,future)>24)continue;
      if(Math.min(Math.abs(other.offset-offset),Math.abs(laneTarget(other,other.distance+other.speed*time)-offset))<SIDE_CLEARANCE)return false;
    }
    return true;
  }

  function passAroundSlowCar(d,front,time){
    const brakingUnexpectedly=front.accel<-7&&front.speed+5<front.freeSpeed;
    const stalled=front.speed+12<Math.min(front.freeSpeed,d.speed);
    if(!brakingUnexpectedly&&!stalled)return false;
    if(d.speed<13||d.gap<LENGTH_CLEARANCE||d.gap>Math.min(80,d.speed*1.55)||d.tires.aquaplane>.28)return false;
    const ahead=drivers.filter(other=>other!==d&&sharesRoad(d,other)&&
      Math.abs(gapTo(d,other))<Math.max(90,other.speed*2.8));
    const frontAt=front.distance+Math.max(0,front.speed*.55);
    const frontOffset=laneTarget(front,frontAt);
    const usable=line.sample(d.distance+Math.min(45,d.speed)).halfWidth-HALF_WIDTH-.55;
    const lateralAccel=clamp(d.grip*11,4,11);
    const candidates=[-1,1].map(side=>clamp(frontOffset+side*(SIDE_CLEARANCE+.80),-usable,usable))
      .sort((a,b)=>Math.abs(a-d.offset)-Math.abs(b-d.offset));
    for(const target of candidates){
      if(Math.abs(target-frontOffset)<SIDE_CLEARANCE+.21)continue;
      const shiftTime=Math.max(.55,Math.sqrt(6*Math.abs(target-d.offset)/lateralAccel));
      const duration=clamp((d.gap+LENGTH_CLEARANCE+4)/Math.max(6,d.speed-front.speed),shiftTime+.20,2.8);
      let safe=true;
      for(let t=.12;t<=duration+.10&&safe;t+=.12){
        const travel=pitAdvance(d.speed,clamp(d.accel,-3,2),t,Math.max(4,d.freeSpeed,d.speed));
        const at=d.distance+travel;
        const phase=clamp(t/shiftTime,0,1);
        const offset=mix(d.offset,target,phase**2*(3-2*phase));
        const curvature=line.interpolate(line.gripCurvature,at);
        if(Math.abs(offset)+HALF_WIDTH+.45>line.sample(at).halfWidth||
          curvature*d.speed**2>lateralAccel+(1-phase)*3){
          safe=false;break;
        }
        for(const other of ahead){
          const reach=pitAdvance(other.speed,clamp(other.accel,-13,4),t,Math.max(4,other.speed+8));
          const gap=gapTo(d,other)+reach-travel;
          if(Math.abs(gap)>LENGTH_CLEARANCE+1.3+Math.abs(d.speed-other.speed)*.06)continue;
          const predicted=laneTarget(other,other.distance+reach);
          const drift=clamp((predicted-other.offset)*t/.85,-2.4*t,2.4*t);
          if(Math.abs(offset-other.offset-drift)<SIDE_CLEARANCE+.20){safe=false;break;}
        }
      }
      if(!safe)continue;
      setTactic(d,'attack',time,target,front,duration+.8);
      d.urgentPass=true;
      d.attemptRival=front;d.attemptSide=Math.sign(target-frontOffset);d.retryAt=time+2.6;
      return true;
    }
    return false;
  }

  function chooseAttack(d,front,time,proactive=false){
    const speedDelta=d.speed-front.speed;
    const gapTrend=pacePlan===wetPlan?clamp(front.accel-d.accel,-4,4)*.24:Math.min(0,front.accel)*.18;
    const projectedGap=d.gap+gapTrend;
    const powerAdvantage=(d.drsEligible?1.5:0)+(d.energy.battery>1_100_000?1.05:0)+d.draft*1.45;
    const closing=Math.max(3.1,speedDelta+2.4+4.4*d.rating.passing+powerAdvantage);
    const duration=clamp((projectedGap+10)/closing,1.65,5);
    const distanceNeeded=(d.speed+2)*duration*(1+.30*d.surface.wetness+.55*d.tires.aquaplane);
    const straight=line.straight(d.distance);
    const corner=line.corner(d.distance+d.speed*1.10)??line.approach(d.distance+d.speed*.75);
    const toTurn=corner?corner.turnIn-wrap(d.distance,length):Infinity;
    const canOutbrake=corner&&toTurn<d.speed*1.55&&corner.curvature<.036&&d.gap<21&&
      d.rating.braking>.79&&d.speed>front.speed+.75&&d.grip>.75;
    const exitSpeed=corner?line.interpolate(d.profile,corner.apex):d.speed;
    const brakeRoom=Math.max(0,d.speed**2-exitSpeed**2)/(2*brakeCapacity(d.speed,d.grip,{mass:805+d.fuel,downforce:.0034*d.team.performance.downforce*d.speed**2,brakeScale:d.team.performance.brakes}));
    const lateEntry=proactive&&corner&&toTurn>brakeRoom+9&&toTurn<d.speed*1.85&&
      d.gap<29&&d.rating.braking>.83&&d.grip>.83&&corner.curvature<.04;
    if(straight<Math.max(42,distanceNeeded*(d.drsEligible?.63:.72))&&!canOutbrake&&!lateEntry)return false;
    if(d.tires.aquaplane>.23||d.surface.waterDepth>.8&&d.compound!=='WET')return false;
    const targetDistance=d.distance+Math.min(90,d.speed*1.25);
    const width=line.sample(targetDistance).halfWidth;
    const available=(proactive?Math.min(width,line.sample(d.distance+d.speed*.55).halfWidth):width)-HALF_WIDTH-.48;
    const frontTarget=laneTarget(front,front.distance+front.speed*1.10);
    const preferred=corner?.side??(frontTarget>0?-1:1);
    let best=null;
    for(const side of [preferred,-preferred]){
      const target=clamp(frontTarget+side*(SIDE_CLEARANCE+(spa?1.19:.96)),-available,available);
      if(Math.abs(target-frontTarget)<SIDE_CLEARANCE+.33||!openLane(d,target,front,1.2))continue;
      if(proactive&&!openLane(d,target,front,Math.min(2.25,duration)))continue;
      const repeat=d.attemptRival===front&&d.attemptSide===side&&time<d.retryAt+4;
      const score=Math.abs(target-d.offset)*.70+Math.abs(target-guide(d,targetDistance))*.35+
        (corner&&side!==corner.side?.55:0)+(proactive&&repeat?1.5:0);
      if(!best||score<best.score)best={score,target,side};
    }
    if(!best)return false;
    setTactic(d,'attack',time,best.target,front,duration*traffic.commit+.92);
    d.attemptRival=front;d.attemptSide=best.side;d.retryAt=time+(spa?(proactive?4.2:7):(proactive?3.3:6.1));
    return true;
  }

  function decide(d,time){
    if(time<d.contactUntil)return;
    const front=d.front;
    const approachingPit=d.pitOrder&&d.pitOrder.anchor+pitRoute.start-d.distance<130;
    if(d.finish===null&&!approachingPit&&front&&d.tactic!=='attack'&&d.tactic!=='retreat'&&
      d.tactic!=='grid'&&passAroundSlowCar(d,front,time))return;
    if(time<d.decisionAt)return;
    d.decisionAt=time+.19+(1-d.rating.consistency)*.14;
    if(d.finish!==null){if(d.tactic!=='yield')setTactic(d,'yield',time);return;}
    if(d.tactic!=='crossover'&&d.crossoverCorner&&Math.abs(wrap(d.distance-d.crossoverCorner.exit+length*.5,length)-length*.5)>330)d.crossoverCorner=null;
    if(d.lastDefense&&Math.abs(wrap(d.distance-d.lastDefense.exit+length*.5,length)-length*.5)>320)d.lastDefense=null;
    if(d.tactic==='grid'){
      if(d.distance>48+d.number*2&&openLane(d,guide(d,d.distance+36),null,1.05))setTactic(d,'return',time,0,null,.9);
      else if(d.distance<65)return;
    }
    if(d.tactic==='crossover'||d.tactic==='defend')setTactic(d,'return',time,0,null,1.1);
    if(d.tactic==='attack'){
      const gap=gapTo(d,d.rival);
      if(gap<-(LENGTH_CLEARANCE+3)&&gap>-85){
        const next=d.front;
        if(next&&next!==d.rival&&d.gap>9&&d.gap<31&&d.speed-next.speed>4&&
          d.grip>.84&&line.straight(d.distance)>140&&chooseAttack(d,next,time,true))return;
        if(openLane(d,guide(d,d.distance+42),null,.8))setTactic(d,'return',time,0,null,1.25);
      }else if((time>d.commitUntil&&(gap>10||gap<-LENGTH_CLEARANCE-1))||gap>70||d.rival.finish!==null){
        if(openLane(d,guide(d,d.distance+33),null,.85))setTactic(d,'return',time,0,null,1.05);
        else setTactic(d,'retreat',time,d.tacticalOffset,d.rival,1.1);
      }else if(time>d.commitUntil+1.8&&gap>-LENGTH_CLEARANCE-1){
        setTactic(d,'retreat',time,d.tacticalOffset,d.rival,2.2);
      }
      return;
    }
    if(d.tactic==='retreat'){
      const gap=gapTo(d,d.rival);
      if(gap>9||gap<-10||time>d.commitUntil){
        if(openLane(d,guide(d,d.distance+33),null,.68))setTactic(d,'return',time,0,null,1.25);
      }
      return;
    }
    if(d.tactic==='return'){
      if(time<d.commitUntil||Math.abs(d.offset-guide(d,d.distance))>1.0&&time<d.commitUntil+1.3)return;
      setTactic(d,'line',time);
    }
    if(d.front&&(d.attemptRival!==d.front||time>=d.retryAt)&&d.gap>5.8&&d.gap<(spa?23:22)+(spa?27:25)*d.rating.aggression+(d.drsEligible?13:0)&&d.speed>20&&
      d.speed-d.front.speed>(d.drsEligible?-3.8:-1.55)&&(d.freeSpeed>d.front.speed+1.1||(d.draft>.31||d.drsEligible||d.energy.overtake)&&d.speed>52)&&chooseAttack(d,d.front,time))return;
    if(!approachingPit&&front&&(d.attemptRival!==front||time>=d.retryAt)&&d.gap>10&&d.gap<66&&d.speed>28&&d.grip>(spa?.80:.78)){
      const closing=d.speed-front.speed;
      const brakeGap=LENGTH_CLEARANCE+3+Math.max(0,d.speed**2-front.speed**2)/(2*brakeCapacity(d.speed,d.grip,{mass:805+d.fuel,downforce:.0034*d.team.performance.downforce*d.speed**2,brakeScale:d.team.performance.brakes}));
      if(closing>3.4&&d.gap<brakeGap+closing*(spa?3.6:3.9)&&chooseAttack(d,front,time,true))return;
    }

  }

  function planEscape(d,time){
    if(!escapeRoute||d.pit||d.finish!==null)return;
    const anchor=Math.floor(d.distance/length)*length,local=d.distance-anchor;
    if(local>=550&&local<escapeRoute.end&&(!d.escapeReview||d.escapeReview.anchor!==anchor)){
      const entry=Math.max(anchor+550,d.distance);
      d.escapeReview=beginEscapeReview(d,drivers,time,entry,
        profileTravelTime(line,d.profile,entry,anchor+escapeRoute.end,d.grip));
      d.escapeReview.anchor=anchor;
    }
    const onEscape=escapeRoute.contains(d.x,d.z);
    const outside=Math.abs(d.offset)>line.sample(d.distance).halfWidth+.8;
    const turnSpeed=line.interpolate(d.profile,anchor+635);
    const stopping=Math.max(0,d.speed**2-turnSpeed**2)/(2*brakeCapacity(d.speed,d.grip,{
      mass:805+d.fuel,downforce:.0034*d.team.performance.downforce*d.speed**2,brakeScale:d.team.performance.brakes}));
    const missed=d!==player&&local>=585&&local<622&&stopping>Math.max(8,625-local)*1.12&&
      Math.abs(angleDelta(Math.atan2(line.sample(anchor+600).dx,line.sample(anchor+600).dz),d.yaw))<.48;
    if(!d.escape&&onEscape&&(missed||outside&&local>618&&local<escapeRoute.end-8)){
      const entryRouteDistance=escapeRoute.project(d.x,d.z).distance;
      d.escape={anchor,distance:entryRouteDistance,entryDistance:d.distance,entryRouteDistance};
      if(d.escapeReview)d.escapeReview.used=true;
      setTactic(d,'escape',time);
    }
    if(d.escape&&d.escapeReview)d.escapeReview.used=true;
  }

  function escapeTarget(d){
    const route=escapeRoute,state=d.escape;
    const look=clamp(3+d.speed*.24,3.8,8);
    const point=route.sample(state.distance+look);
    let speed=state.distance<118?8.2:Math.min(30,9+(state.distance-118)*.30);
    // Decelerate on the straight approach using the same actual brake capacity.
    const toBlocks=Math.max(0,31-state.distance);
    speed=Math.sqrt(speed**2+2*28*toBlocks);
    if(state.distance>route.length-55){
      const conflict=drivers.some(other=>{
        if(other===d||other.escape||other.pit||other.finish!==null||
          Math.hypot(other.x-d.x,other.z-d.z)>190)return false;
        for(let t=0;t<=3.2;t+=.16){
          const at=state.distance+pitAdvance(d.speed,3,t,Math.max(d.speed,20));
          const p=route.sample(at);
          const mainDistance=other.distance+other.speed*t+.5*clamp(other.accel,-8,3)*t*t;
          const q=line.sample(mainDistance),offset=laneTarget(other,mainDistance);
          const predicted={x:q.x+q.dz*offset,z:q.z-q.dx*offset,yaw:Math.atan2(q.dx,q.dz)};
          if(pitOverlap({...p,yaw:Math.atan2(p.dx,p.dz)},predicted,.9,.30))return true;
        }
        return false;
      });
      if(conflict)speed=Math.min(speed,Math.max(0,(route.length-31-state.distance)*1.3));
    }
    return {point,speed};
  }

  function advanceEscape(d,dt){
    const p=d.escape,hit=escapeRoute.project(d.next.x,d.next.z);
    p.distance+=clamp(hit.distance-p.distance,-d.next.travel*1.5,d.next.travel*1.5);
    const fraction=clamp((p.distance-p.entryRouteDistance)/Math.max(1,escapeRoute.length-p.entryRouteDistance),0,1);
    const distance=p.entryDistance+(p.anchor+escapeRoute.end-p.entryDistance)*fraction;
    const main=line.sample(distance);
    if(p.distance>=escapeRoute.length-1.0&&Math.hypot(d.next.x-main.x,d.next.z-main.z)<main.halfWidth-1){
      d.escape=null;
      setTactic(d,'return',raceTime(),0,null,1.5);
      return line.project(d.next.x,d.next.z,distance,d.projection);
    }
    return {distance,offset:(d.next.x-main.x)*main.dz-(d.next.z-main.z)*main.dx,y:main.y};
  }

  function reviewEscape(d,time){
    const review=d.escapeReview;
    if(!review||review.resolved)return;
    const exit=review.anchor+escapeRoute.end;
    if(!review.used){
      if(d.distance>=exit)d.escapeReview=null;
      return;
    }
    if(d.distance<exit||d.escape)return;
    review.rejoined??=time;
    const reference=profileTravelTime(line,d.profile,exit,d.distance,d.grip);
    updateEscapeReview(d,drivers,time,reference,d.finish!==null);
  }

  function drive(d,time,dt){
    const {next}=d;
    next.reversing=false;
    const slot=redSlot(d);
    if(d.retired||inactive(d)||slot?.onGrid||slot?.parked&&flag.phase!=='outlap'){
      d.drsEligible=d.drsActive=false;
      d.drsWing=Math.max(0,d.drsWing-dt/.085);
      Object.assign(next,{x:d.x,z:d.z,yaw:d.yaw,speed:0,travel:0,steer:0,accel:0,touch:null,lateral:0,slip:0,downforce:0});
      return;
    }
    const road=line.sample(d.distance);
    const pitting=Boolean(d.pit),escaping=Boolean(d.escape);
    const roadYaw=Math.atan2(road.dx,road.dz),yawError=angleDelta(roadYaw,d.yaw);
    const outer=HALF_WIDTH*Math.abs(Math.cos(yawError))+HALF_LENGTH*Math.abs(Math.sin(yawError));
    const curb=line.curb(d.distance,d.offset+Math.sign(d.offset)*.9);
    const curbWidth=line.curbWidth(d.distance,Math.sign(d.offset));
    const pitEntry=!pitting&&manualEntryWindow(d)!==null&&d.offset*pitLane.side>road.halfWidth-1.7;
    const terrain=pitting||pitEntry||escapeRoute?.contains(d.x,d.z)
      ?'track':runoffSurface(course,d.distance,d.offset,road.halfWidth,curbWidth);
    const runoffDrag=runoffDeceleration(terrain,d.speed);
    const margin=road.halfWidth-outer-Math.abs(d.offset);
    const outward=Math.sin(yawError)*Math.sign(d.offset)*d.speed;
    const verge=!pitting&&!escaping&&margin<1.10&&outward>.3;
    const look=verge?clamp(4+d.speed*.14,5,12):clamp(4.7+d.speed*.22*(pacePlan.steerPreview??1),5,23);
    const pitPlan=pitting?pitTarget(d,Math.min(look,17)):null;
    const escapePlan=escaping?escapeTarget(d):null;
    const ahead=line.sample(d.distance+look);
    const approachAnchor=slot?.anchor??(d!==player?d.pitOrder?.anchor:undefined);
    const pitApproach=!pitting&&approachAnchor!==undefined&&(!slot||flag.phase==='pit-in')
      ?approachAnchor+pitRoute.start-d.distance:Infinity;
    const gridAhead=slot?.grid!=null&&!pitting&&slot.grid-d.distance<110;
    const edge=ahead.halfWidth-(verge?2.28:1.44);
    let targetOffset=clamp(laneTarget(d,d.distance+look),-edge,edge);
    for(const other of drivers){
      if(d===other||other.retired||!sharesRoad(d,other))continue;
      const gap=gapTo(d,other);
      if(gap>12||gap<-8)continue;
      const lateral=other.offset-d.offset;
      if(Math.abs(lateral)<2||Math.abs(lateral)>4.4)continue;
      if(lateral>0&&targetOffset>d.offset)targetOffset=Math.max(d.offset,Math.min(targetOffset,other.offset-SIDE_CLEARANCE));
      if(lateral<0&&targetOffset<d.offset)targetOffset=Math.min(d.offset,Math.max(targetOffset,other.offset+SIDE_CLEARANCE));
    }
    targetOffset=clamp(targetOffset,-edge,edge);
    if(verge)targetOffset=mix(targetOffset,0,.60);
    if(pitApproach<105)targetOffset*=clamp((pitApproach-35)/70,0,1);
    if(gridAhead)targetOffset=mix(targetOffset,slot.gridOffset,clamp(1-(slot.grid-d.distance-15)/85,0,1));
    const tx=(escapePlan?.point.x??pitPlan?.point.x??ahead.x+ahead.dz*targetOffset)-d.x;
    const tz=(escapePlan?.point.z??pitPlan?.point.z??ahead.z-ahead.dx*targetOffset)-d.z;
    const error=angleDelta(d.yaw,Math.atan2(tx,tz));
    const aiSteer=clamp(Math.atan2(2*WHEELBASE*Math.sin(error),Math.max(4,Math.hypot(tx,tz))),-.45,.45);
    const manual=slot||pitting&&!d.pit.manual?0:d.controlBlend,input=d.input;
    // Positive input means right, which decreases yaw in the car coordinate system.
    const manualSteer=-input.steer*clamp(Math.atan(WHEELBASE*24/Math.max(165,d.speed**2)),.021,.44)*1.27;
    const steerCommand=mix(aiSteer,manualSteer,manual);
    const response=9+3*mix(d.rating.consistency,.85,manual);
    const steer=d.steer+clamp((steerCommand-d.steer)*(1-Math.exp(-response*dt)),-1.42*dt,1.42*dt);
    const curve=Math.tan(steer)/WHEELBASE;
    const cornerGrip=d.grip*(1-(pitting?0:.52*curb))*runoffGrip(terrain);
    const aero=aeroFor(d.speed,d.draft,d.drsWing,d.dirtyAir,d.team.performance.drag);
    const downforce=.0034*d.team.performance.downforce*d.speed*d.speed*cornerGrip*(1-aero.downforceLoss);
    const bankAssist=pitting?0:9.81*line.bank(d.distance)*Math.sign(curve);
    const lateralLimit=(16.3+downforce)*cornerGrip+bankAssist;
    const availableCurve=lateralLimit/Math.max(1,d.speed*d.speed);
    const yawRate=d.speed*clamp(curve,-availableCurve,availableCurve);
    const aiRecovery=d!==player&&d.barrier?.stalled>=1.3&&
      Math.floor((d.barrier.stalled-1.3)/2.5)%2===0;
    const reverseHeld=!pitting&&!escaping&&(aiRecovery||d===player&&manual>.95&&
      (!control.restricted(d.distance)||d.barrier?.stalled>0)&&input.brake&&!input.gas);
    d.reverseHold=reverseHeld&&(d.speed<=.03||d.reversing)?(d.reverseHold??0)+dt:0;
    if(d.reversing||d.reverseHold>=.38||aiRecovery){
      const movingBack=reverseHeld&&(d.reversing||d.reverseHold>=.38||aiRecovery);
      const speed=clamp(d.speed+(movingBack?2.65*(aiRecovery?1:Number(input.brake)):-8)*dt,0,3);
      const travel=(d.speed+speed)*.5*dt;
      const reverseCurve=aiRecovery?clamp(yawError*.25+Math.sign(d.offset)*.07,-.13,.13):curve;
      const yaw=d.yaw-travel*clamp(reverseCurve,-availableCurve,availableCurve);
      const heading=(yaw+d.yaw)*.5;
      d.drsActive=false;
      d.drsWing=Math.max(0,d.drsWing-dt/.085);
      d.energy.overtake=false;
      d.energy.power=0;
      Object.assign(next,{x:d.x-Math.sin(heading)*travel,z:d.z-Math.cos(heading)*travel,
        yaw,speed,travel,steer,accel:0,touch:null,lateral:0,slip:0,downforce,reversing:true});
      return;
    }
    const mass=805+d.fuel;
    const gripDemand=Math.abs(yawRate*d.speed)/Math.max(lateralLimit,1);
    const gripReserve=Math.sqrt(Math.max(.30,1-.66*gripDemand**2));
    const maxBrake=brakeCapacity(d.speed,cornerGrip,{mass,downforce,combined:gripReserve,heat:d.energy.brakeHeat,brakeScale:d.team.performance.brakes});
    const motor=engineAcceleration(mass,d.speed,d.team.performance.power,gripReserve)*Math.min(1,d.grip+.14)*(time<d.shiftUntil?.88:1);
    let target=d.freeSpeed;
    if(d.tactic!=='line'&&d.tactic!=='return'&&line.corner(d.distance+look))target*=.94;
    // Leave extra steering grip while running a wet alternative line.
    const catching=d.gap<48||d.rearGap<19;
    if(traffic.cornerReserve&&d.grip<.89&&catching){
      const curvature=line.interpolate(line.gripCurvature,d.distance+look);
      target*=1-traffic.cornerReserve*clamp((curvature-.003)*127,0,1);
    }
    if(d.finish!==null)target=Math.min(target,42);
    if(d.tactic==='retreat')target=Math.min(target,Math.max(8,d.rival.speed-4));
    const lateralOverrun=Math.max(0,Math.abs(d.offset)-(road.halfWidth-2.15));
    if(lateralOverrun>0&&!escaping)target*=clamp(1-lateralOverrun*.27,.42,1);
    if(verge)target=Math.min(target,Math.max(7,d.speed-outward*1.8));
    const narrow=Math.max(line.interpolate(line.gripCurvature,d.distance),
      line.interpolate(line.gripCurvature,d.distance+Math.min(40,look*2)))>.022;
    const plannedCurvature=line.interpolate(line.gripCurvature,d.distance+look*.55);
    const steeringCurvature=Math.abs(curve);
    const effectiveCurvature=Math.min(steeringCurvature,Math.max(steeringCurvature*.83,plannedCurvature));
    const slipSpeed=Math.sqrt(lateralLimit/Math.max(.001,effectiveCurvature));
    target=Math.min(target,Math.max(9,slipSpeed*1.16));
    let emergency=false;
    const straight=line.straight(d.distance);
    for(const other of drivers){
      if(d===other||!hasTraffic(other)||redSlot(other)?.onGrid||!sharesRoad(d,other))continue;
      const gap=gapTo(d,other);
      if(gap<=0||gap>105)continue;
      const lateral=Math.abs(other.offset-d.offset);
      const otherTarget=laneTarget(other,other.distance+look);
      const mergeConflict=Math.abs(otherTarget-targetOffset)<SIDE_CLEARANCE+.15;
      const racingSide=d.tactic==='attack'&&d.rival===other&&
        Math.abs(otherTarget-targetOffset)>SIDE_CLEARANCE+.10;
      const localClearance=racingSide?SIDE_CLEARANCE-.10:SIDE_CLEARANCE+(narrow?.7:.1);
      const separatingLaterally=Math.abs(targetOffset-other.offset)>lateral+.65;
      const predictedSeparation=Math.abs((d.offset+Math.sin(yawError)*d.speed*.44)-other.offset);
      const canClearBeforeBraking=gap>14+Math.max(0,d.speed-other.speed)*.85&&
        lateral>(d.surface.wetness>.40?1.80:1.48)&&predictedSeparation>localClearance&&separatingLaterally&&!narrow;
      if(racingSide&&d.urgentPass){
        const clearIn=.79*Math.sqrt(6*Math.abs(targetOffset-d.offset)/clamp(d.grip*11,4,11));
        const approach=Math.max(0,d.speed-other.speed)*clearIn+
          .5*clamp(d.accel-other.accel,0,13)*clearIn**2;
        if(gap>LENGTH_CLEARANCE+1.6+approach)continue;
      }
      if(racingSide&&(lateral>SIDE_CLEARANCE-.16||canClearBeforeBraking||
        spa&&gap>17&&lateral>1.75&&separatingLaterally))continue;
      if(lateral>=localClearance&&(!mergeConflict||gap>25||lateral>4.6))continue;
      const clearGap=gap-LENGTH_CLEARANCE-(narrow?1.25:0);
      if(clearGap<.5&&lateral>2.35&&!narrow)continue;
      const horizon=.25+.20*(1-d.rating.aggression)+(1-d.grip)*.33;
      const straightClosing=straight>165&&d.surface.wetness<.37&&other.accel>-.8;
      const buffer=flag.flag==='sc'&&flag.car.returnRequested?Math.max(.85,other.speed*.68-LENGTH_CLEARANCE):3.2+d.speed*horizon*traffic.follow*(straightClosing?(spa?.64:.98):1);
      const followSpeed=Math.max(Math.min(2,other.speed),other.speed+(clearGap-buffer)*.96+Math.min(0,other.accel)*.24);
      const safeBrake=Math.sqrt(Math.max(0,other.speed**2+2*Math.max(7,maxBrake*.71)*Math.max(0,clearGap-1.0)));
      target=Math.min(target,followSpeed,safeBrake);
      emergency ||= clearGap<3.2&&d.speed>other.speed+.65;
    }
    if(escapePlan)target=escapePlan.speed;
    if(pitPlan)target=pitPlan.released?pitPlan.speed:Math.min(pitPlan.speed,Math.max(4,slipSpeed));
    else if(pitApproach<230){
      target=Math.min(target,Math.sqrt(44**2+2*7*Math.max(0,pitApproach)));
      if(pitApproach<105)for(const other of drivers){
        if(other===d||(other.pit??other.pitOrder)?.anchor!==approachAnchor)continue;
        const dx=other.x-d.x,dz=other.z-d.z;
        const gap=dx*road.dx+dz*road.dz;
        if(gap>0&&gap<65){
          target=Math.min(target,Math.sqrt(other.speed**2+11*Math.max(0,gap-8-.26*d.speed)));
        }
      }
    }
    const review=d.escapeReview;
    if(d!==player&&review?.rejoined!==null&&!review?.resolved&&review?.used){
      const returned=review.returnPositions??[];
      if(review.timeCredit>0||returned.length){
        target=Math.min(target,Math.max(8,d.freeSpeed*.60));
      }
    }
    const flagSpeed=pitting||escaping?Infinity:control.speed(d);
    const controlledSpeed=noPassingTarget(d,flagSpeed);
    target=Math.min(target,controlledSpeed);
    if(gridAhead){
      const toGrid=Math.max(0,slot.grid-d.distance);
      target=Math.min(target,toGrid<.27?0:Math.sqrt(9*toGrid),toGrid*1.35);
    }
    const slope=9.81*(d.pit?.grade??line.grade(d.distance));
    const recoveringSpeed=!pitting&&target>d.speed&&pacePlan===wetPlan&&d.grip>.83&&line.straight(d.distance)>72;
    const responseRate=recoveringSpeed?2.58:2.4;
    const automatic=clamp((target-d.speed)*responseRate,-maxBrake,23);
    const pedal=clamp((Number(input.gas)||0)-(Number(input.brake)||0),-1,1);
    let manualPedal=mix(-aero.drag,pedal<0?-maxBrake:23,Math.abs(pedal));
    if(pitting&&d.pit.manual){
      const route=d.pit.route,s=d.pit.distance;
      if(s<route.speedEnd){
        const ceiling=Math.sqrt((route.limit-.65)**2+2*7*Math.max(0,route.speedStart-s-16));
        manualPedal=Math.min(manualPedal,(ceiling-d.speed)*3);
      }
      if(d.pit.compound!==null&&!d.pit.done&&boxOccupied(d))manualPedal=Math.min(manualPedal,(pitPlan.speed-d.speed)*3);
    }
    if(Number.isFinite(controlledSpeed)){
      const excess=d.speed-flagSpeed;
      if(!slot&&d.finish===null&&(excess>5||flag.flag==='vsc'&&d.vscDelta<-.4)&&time>=(d.flagSpeedGrace??Infinity)){
        control.penalty(d,flag.flag==='vsc'?'VSC 델타 미준수':'플래그 감속 규정 위반',raceClock());
        d.flagSpeedGrace=time+8;
        if(flag.flag==='vsc')d.vscDelta=0;
      }
      d.flagSpeedGrace??=time+4;
      if(flag.flag==='vsc'){
        d.vscDelta=clamp((d.vscDelta??0)+dt*(1-d.speed/Math.max(5,flagSpeed)),-8,25);
      }
      manualPedal=Math.min(manualPedal,(controlledSpeed-d.speed)*3);
    }else delete d.flagSpeedGrace;
    if(flag.flag!=='vsc')d.vscDelta=0;
    const requested=d.pit?.service>0&&!d.pit.done?-maxBrake:mix(automatic,manualPedal,manual)-slope;
    const permit=drsZoneFor(d,time);
    const braking=(manual>.5?input.brake:requested<-.32)||emergency&&manual<.5;
    if(braking&&permit?.opened){
      permit.closed=true;
      d.drsEligible=false;
    }
    const deployDRS=manual>=.5?input.drs:permit?.opened||requested>.25&&d.speed>27;
    d.drsActive=Boolean(permit&&!permit.closed&&!braking&&deployDRS);
    if(d.drsActive)permit.opened=true;
    d.drsWing=clamp(d.drsWing+(d.drsActive?dt/.105:-dt/.085),0,1);
    const {drag}=aeroFor(d.speed,d.draft,d.drsWing,d.dirtyAir,d.team.performance.drag);
    const gapAhead=d.trafficAhead?gapTo(d,d.trafficAhead):Infinity;
    const attack=d.tactic==='attack'&&d.rival&&gapTo(d,d.rival)>-LENGTH_CLEARANCE-3;
    const chase=d.tactic==='line'&&gapAhead>14&&gapAhead<96&&
      (d.draft>.10||d.drsEligible||d.speed+4<(d.trafficAhead?.speed??0)+8);
    const defense=d.chaser&&d.rearGap>7&&d.rearGap<58&&
      (d.chaser.drsActive||d.chaser.speed>d.speed+.8)&&d.rating.defense>.70;
    const remainingLaps=Math.max(0,(raceDistance-d.distance)/length);
    const clearStraight=remainingLaps<1.2&&gapAhead>125&&straight>250&&d.energy.battery>(pacePlan===wetPlan?1_550_000:1_900_000);
    const finalStraight=remainingLaps*length<=straight&&remainingLaps*length>90;
    const opportunity=(!qualifying||d.qual.phase==='FLYING LAP')&&!pitting&&!escaping&&d.finish===null&&!braking&&requested>motor-drag-slope+.12&&
      (qualifying||attack||chase||defense||d.drsActive||clearStraight||finalStraight);
    let boostPower;
    if(control.restricted(d.distance)){
      d.energy.overtake=false;
      boostPower=0;
    }else if(manual>.5){
      d.energy.overtake=!pitting&&!escaping&&input.overtake&&!braking&&input.gas&&d.energy.battery>0;
      boostPower=d.energy.overtake?120_000:0;
    }else{
      const boostStraight=d.drsActive?Math.max(straight,Math.min(300,permit.end-d.distance)):straight;
      boostPower=selectBoost(d.energy,{time,straight:boostStraight,speed:d.speed,opportunity,contact:d.contactUntil,
        management:d.rating.energyManagement*Math.min(1.3,.62+remainingLaps*.16),
        passing:d.rating.passing,aggression:d.rating.aggression,drs:d.drsActive});
    }
    const electric=updateEnergy(d.energy,{time,distance:d.distance,length,speed:d.speed,mass,motor,drag,slope,
      requested,launch:d.launch,boostPower,wake:d.draft,dt});
    const power=qualifying&&d.fuel<=0?0:motor+Math.max(0,electric);
    const demand=time<d.launch?0:Math.min(requested+Math.min(0,electric),power-drag-slope)-runoffDrag;
    const jerk=emergency?115:demand<d.accel?112:24;
    const accel=d.accel+clamp(demand-d.accel,-jerk*dt,jerk*dt);
    const speed=Math.max(0,d.speed+accel*dt);
    const travel=(d.speed+speed)*.5*dt;
    const yaw=d.yaw+yawRate*dt,heading=(yaw+d.yaw)*.5;
    Object.assign(next,{x:d.x+Math.sin(heading)*travel,z:d.z+Math.cos(heading)*travel,
      yaw,speed,travel,steer,accel,touch:null,lateral:yawRate*d.speed,slip:clamp((Math.abs(curve)-availableCurve)*d.speed**2/20,0,1),downforce});
    if(!monaco&&(d.pit?.manual||d.pit&&pitLane.tunnel)){
      const {route,distance}=d.pit;
      const index=clamp(route.laneIndex(d.pit.index),0,pitLane.points.length-1);
      const limited=d.pit.manual&&distance>=route.speedStart&&distance<route.speedEnd;
      const underpass=inCoveredPit(d.pit);
      if(limited||underpass){
        const surface=nearestPit(pitLane,next.x,next.z,Math.max(0,index-18),Math.min(pitLane.points.length-1,index+18));
        const lateral=(next.x-surface.x)*surface.dz-(next.z-surface.z)*surface.dx;
        const excess=Math.abs(lateral)-(pitLane.width/2-HALF_WIDTH-.13);
        if(excess>0){
          next.x-=Math.sign(lateral)*excess*surface.dz;
          next.z+=Math.sign(lateral)*excess*surface.dx;
          next.travel=Math.hypot(next.x-d.x,next.z-d.z);
          next.speed=Math.min(next.speed,next.travel/dt);
        }
      }
    }
    if(escapeRoute&&breakEscapeBlocks(escapeBlockHits,next.x,next.z,next.yaw,HALF_LENGTH,HALF_WIDTH,time)){
      next.speed*=.78;
      next.accel=-Math.min(80,(d.speed-next.speed)/dt);
    }
  }

  const impulse={x:0,z:0,depth:0};

  function resolveContacts(time){
    for(let pass=0;pass<12;pass++){
      let changed=false;
      for(let i=0;i<drivers.length;i++)for(let j=i+1;j<drivers.length;j++){
        const a=drivers[i],b=drivers[j];
        if(!hasTraffic(a)||!hasTraffic(b)||a.retired&&b.retired)continue;
        if(Math.abs(a.y-b.y)>2.1||(a.x-b.x)**2+(a.z-b.z)**2>9**2||!separatingImpulse(a,b,impulse))continue;
        const foreA=impulse.x*Math.sin(a.yaw)+impulse.z*Math.cos(a.yaw);
        const foreB=impulse.x*Math.sin(b.yaw)+impulse.z*Math.cos(b.yaw);
        const front=foreA+foreB;
        // Let the leading car carry most of its forward momentum in nose-to-tail
        // contact. In a side contact both cars absorb part of the lateral impulse.
        const weightA=a.retired?0:b.retired?1:Math.abs(front)>.95?(front>0?.94:.06):.50;
        const push=impulse.depth;
        a.next.x-=impulse.x*push*weightA;a.next.z-=impulse.z*push*weightA;
        b.next.x+=impulse.x*push*(1-weightA);b.next.z+=impulse.z*push*(1-weightA);
        a.next.touch=b;b.next.touch=a;
        if(Math.abs(front)<=.95){
          const lateral=impulse.x*Math.cos(a.yaw)-impulse.z*Math.sin(a.yaw);
          for(const [driver,direction] of [[a,-Math.sign(lateral)],[b,Math.sign(lateral)]]){
            if(driver.retired)continue;
            const edge=line.sample(driver.distance).halfWidth-1.65;
            driver.contactUntil=time+.30;
            driver.recoveryOffset=clamp(driver.offset+direction*1.1,-edge,edge);
          }
        }
        changed=true;
      }
      if(!changed)break;
    }
  }

  function syncPath(d){
    const point=line.sample(d.distance);
    Object.assign(d.path,{x:d.x,y:d.y,z:d.z,dx:Math.sin(d.yaw),dz:Math.cos(d.yaw),halfWidth:point.halfWidth});
  }

  for(const driver of drivers){
    syncPath(driver);
    driver.previous={x:driver.x,y:driver.y,z:driver.z,yaw:driver.yaw,distance:driver.distance,travel:0};
  }

  // Encode object references by identity. Profiles, team definitions and routes
  // are rebuilt from the same track; telemetry and fixed-step state are saved.
  function retire(d,time,reason){
    const impactSpeed=d.barrier?.impactSpeed??0;
    d.retired=true;d.retireReason=reason;d.retiredAt=time;d.recovered=false;
    d.finish=raceClock();d.speed=0;d.accel=0;d.pitOrder=null;d.drsActive=false;
    d.energy.overtake=false;d.energy.power=0;d.barrier=null;
    finishers++;
    if(d===player)player=null;
    const road=line.sample(d.distance);
    const onRoad=!d.pit&&Math.abs(d.offset)<road.halfWidth+HALF_WIDTH;
    const crossing=drivers.some(other=>other!==d&&other.finish===null&&
      Math.abs(gapTo(d,other))<65&&Math.abs(d.offset-other.offset)<3.1);
    const obstruction=onRoad&&drivers.some(other=>other!==d&&retiredObstacle(other)&&Math.abs(gapTo(d,other))<13);
    const nearRoad=Math.abs(d.offset)<road.halfWidth+10;
    const severity=obstruction?4:onRoad&&crossing||nearRoad&&impactSpeed>43?3:
      onRoad||nearRoad&&impactSpeed>24?2:1;
    if(!flyingStart)control.incident(d.distance,time,reason,severity);
    if(finishers===drivers.length&&!qualifying)d.recovered=true;
  }

  function inspectBarrier(d,time,dt){
    const b=d.barrier;
    if(!b)return;
    const moved=Math.hypot(d.x-b.x,d.z-b.z);
    if(moved>5.2||time-b.last>2.8&&d.speed>3.2){d.barrier=null;return;}
    if(d.speed<2.6){
      const heading=Math.atan2(line.sample(d.distance).dx,line.sample(d.distance).dz);
      // An impact is only persistent if the car is still next to the barrier.
      const nearby=time-b.last<1.1||rails.collision(d.x,d.z,d.x+Math.sin(d.yaw)*1.85,d.z+Math.cos(d.yaw)*1.85)||
        rails.collision(d.x,d.z,d.x+Math.cos(heading)*Math.sign(d.offset)*1.65,d.z-Math.sin(heading)*Math.sign(d.offset)*1.65);
      if(nearby)b.stalled+=dt;
      else b.stalled=Math.max(0,b.stalled-dt);
    }else b.stalled=Math.max(0,b.stalled-dt*2);
    if(b.stalled>=9)retire(d,time,'가드레일 충돌 · 자력 탈출 불가');
    else if(time-b.last>12&&b.stalled<.1)d.barrier=null;
  }

  function recoverRetirements(time){
    for(const d of drivers){
      if(!retiredObstacle(d))continue;
      const safe=flag.flag==='red'||!drivers.some(other=>other!==d&&other.finish===null&&!other.pit&&
        Math.abs(gapTo(d,other))<Math.max(13,other.speed*1.8)&&other.speed>9);
      if(safe&&time-d.retiredAt>=4||drivers.every(other=>other.finish!==null))d.recovered=true;
    }
  }

  const qualifyingCompound=()=>climate.wetness>.58?'WET':climate.wetness>.27?'INTERMEDIATE':'SOFT';
  const qualifyingFuel=()=>course.worldScenery?7+length*.0031:4+length*.0017;
  function fitQualifyingTires(d,compound){
    const {sets}=d.qual;
    if(d.tires)sets[d.compound].push(d.tires);
    const available=sets[compound];
    // A new set is allocated once in each session. Later stops reuse the
    // least worn available set, retaining its wear and temperature.
    const index=available.findIndex(set=>set===null);
    if(index!==-1){
      available.splice(index,1);
      d.tires=createTires(compound,d.tireSetup,climate.track);
    }else{
      const life=set=>set.wheels.reduce((sum,wheel)=>sum+wheel.life,0);
      const best=available.reduce((choice,set,i)=>life(set)>life(available[choice])?i:choice,0);
      [d.tires]=available.splice(best,1);
    }
    d.compound=compound;
  }
  function prepareQualification(d,index,second){
    const seed=index;
    const carry=d.qual?{compound:d.compound,tires:d.tires}:null;
    const snapshot=makeDriver(grid.find(item=>item.number===d.number),index);
    for(const key of Object.keys(d))if(key!=='qual')delete d[key];
    delete d.wallMotion;
    Object.assign(d,snapshot);
    const tyre=qualifyingCompound();
    d.fuel=qualifyingFuel();
    d.timingLap=0;d.lapStart=null;d.lastSplit=null;
    d.qual={seed,phase:'PIT',releaseAt:qualification.start+6+index*5.4,
      line:length,valid:true,bestAt:null,bestSplits:[],deleted:0,yieldTo:null,outRank:0,
      sets:Object.fromEntries(PIT_COMPOUNDS.map(compound=>[compound,[null]]))};
    if(carry)d.qual.sets[carry.compound].push(carry.tires);
    d.tires=null;
    fitQualifyingTires(d,tyre);
    // Stage an outbound queue on narrow street pit lanes. Parked cars in
    // team bays would block the through lane during a simultaneous release.
    const route=queueQualifying?pitRoute:teamRoutes.get(d.team);
    const distance=queueQualifying?route.speedEnd-12-index*10:second?route.bay.queue:route.box;
    const pose=pitPose(route,distance,0);
    Object.assign(d,{x:pose.x,y:pose.y,z:pose.z,yaw:pose.yaw,distance:route.mainDistance(distance),offset:0,tactic:'pit'});
    const hit=route.project(d.x,d.z,{index:0},true);
    d.pit={anchor:0,compound:queueQualifying?null:tyre,route,manual:false,index:hit.index,distance,
      service:0,done:true,grade:pose.grade,stacked:false};
    syncPath(d);
    d.previous={x:d.x,y:d.y,z:d.z,yaw:d.yaw,distance:d.distance,travel:0};
  }

  function stageQualification(field){
    const staged=new Set();
    field.forEach((driver,index)=>{
      prepareQualification(driver,index,staged.has(driver.team));
      staged.add(driver.team);
    });
  }

  function finishQualificationRound(){
    const part=qualification.part;
    const field=qualifyingOrder(drivers).filter(d=>!inactive(d));
    qualification.results.push(field.map(d=>({number:d.number,time:d.bestLap,sectors:d.qual.bestSplits.slice(),deleted:d.qual.deleted})));
    player=null;
    if(part===2){
      qualification.done=true;
      for(const d of field)d.speed=0;
      return;
    }
    const {out,advance}=qualifyCut(drivers,part);
    out.forEach((d,i)=>{
      d.qual.outRank=field.length-out.length+i+1;
      d.qual.phase='ELIMINATED';d.finish=raceClock();d.speed=0;d.pit=null;d.pitOrder=null;
    });
    qualification.part++;
    qualification.start=raceClock();
    control.clear(raceTime(),flag.manual);
    flag.incidents=[];flag.stopped={};flag.blocked={};flag.restartGrace=raceTime()+12;
    stageQualification(advance);
    finishers=drivers.filter(d=>d.finish!==null).length;
  }

  function timeQualifyingLap(d,before,crossingAt){
    const q=d.qual;
    if(d.pit)return;
    if(q.phase==='FLYING LAP'){
      if(d.escape||limitsViolated(d,line.sample(d.distance)))q.valid=false;
      if(d.next.reversing||d.distance<=before)return;
      while(d.splitIndex<3){
        const gate=q.line-length+splitDistances[d.splitIndex];
        if(d.distance<gate)break;
        const crossing=crossingAt(gate);
        d.splits.push(crossing-d.lastSplit);
        d.lastSplit=crossing;
        d.splitIndex++;
      }
      if(d.distance<q.line)return;
      const crossing=crossingAt(q.line),lap=crossing-d.lapStart;
      if(q.valid&&d.splits.length===3){
        d.sectors.push(d.splits.slice());
        d.splits.forEach((sector,index)=>d.bestSectors[index]=Math.min(d.bestSectors[index]??Infinity,sector));
        if(d.bestLap===null||lap<d.bestLap){
          d.bestLap=lap;q.bestAt=crossing;q.bestSplits=d.splits.slice();
        }
      }else q.deleted++;
      q.phase='IN LAP';
      d.timingLap++;
      d.lapStart=null;
      return;
    }
    if(q.phase==='OUT LAP'&&before<q.line&&d.distance>=q.line){
      const crossing=crossingAt(q.line);
      if(crossing<=deadline()){
        q.phase='FLYING LAP';q.valid=!d.escape&&!limitsViolated(d,line.sample(d.distance));
        q.line+=length;q.yieldTo=null;
        d.lapStart=d.lastSplit=crossing;
        d.splits=[];d.splitIndex=0;
      }else q.phase='IN LAP';
    }
  }

  function yieldInQualifying(d){
    const q=d.qual;
    q.yieldTo=null;
    if(d===player||d.pit||d.escape||q.phase==='FLYING LAP')return;
    const flyer=drivers.find(other=>other!==d&&other.finish===null&&other.qual.phase==='FLYING LAP'&&!other.pit&&
      gapTo(d,other)<0&&gapTo(d,other)>-155);
    if(!flyer)return;
    const qSide=Math.sign(line.offset(flyer.distance+75))||1;
    q.yieldTo=-qSide*Math.max(1,line.sample(d.distance).halfWidth-1.7);
  }

  const driverRefs=['rival','front','chaser','trafficAhead','attemptRival'];
  const cornerRefs=['crossoverCorner','lastDefense'];
  if(qualification&&!snapshot){
    stageQualification(drivers);
    flag.restartGrace=90;
  }
  if(snapshot){
    ({elapsed,remaining}=snapshot);
    Object.assign(caution,snapshot.caution);
    const byNumber=new Map(drivers.map(driver=>[driver.number,driver]));
    for(const [index,driver] of drivers.entries()){
      const {pit,passageTimes,next,...saved}=snapshot.drivers[index];
      const initialDistance=driver.distance,initialOffset=driver.offset;
      Object.assign(driver,structuredClone(saved));
      if(snapshot.drsLayout!==drsLayout){
        driver.drsCrossings=drsZones.map(()=>null);
        driver.drsByZone=drsZones.map(()=>null);
        driver.drsEligible=driver.drsActive=false;
        driver.drsWing=0;
      }
      for(const stop of driver.pitHistory)stop.box=driver.team.name;
      for(const key of driverRefs)driver[key]=byNumber.get(saved[key])??null;
      for(const key of cornerRefs)driver[key]=line.corners[saved[key]]??null;
      driver.next={...next,touch:byNumber.get(next.touch)??null};
      driver.gap=saved.gap??Infinity;
      driver.rearGap=saved.rearGap??Infinity;
      driver.passageTimes=new Array(snapshot.firstMark);
      for(const value of passageTimes)driver.passageTimes.push(value??undefined);
      if(pit)driver.pit={...pit,route:pit.compound===null?pitRoute:teamRoutes.get(driver.team)};
      if(newAlignment){
        if(driver.pit&&driver.finish===null){
          const p=driver.pit,route=p.route,oldDistance=driver.distance-p.anchor;
          p.distance=p.service>0&&!p.done&&route.box!==null?route.box:p.stacked&&route.bay?route.bay.queue:
            oldDistance<0?route.timing*clamp(1-oldDistance/route.start,0,1):
              route.timing+(route.length-route.timing)*clamp(oldDistance/route.end,0,1);
          if(p.done&&route.bay)p.distance=Math.max(p.distance,route.bay.mergeStart);
          const approximate=route.sample(p.distance,0);
          p.index=route.project(approximate.x,approximate.z,{index:0},true).index;
          const pose=pitPose(route,p.distance,p.index);
          Object.assign(p,{grade:pose.grade,stacked:false});
          Object.assign(driver,{x:pose.x,y:pose.y,z:pose.z,yaw:pose.yaw,offset:0,distance:p.anchor+route.mainDistance(p.distance)});
        }else{
          const distance=elapsed<=START_LIGHTS?initialDistance:driver.distance;
          const width=line.sample(distance).halfWidth-HALF_WIDTH-.12;
          place(line,driver,distance,elapsed<=START_LIGHTS?initialOffset:clamp(reflectedSave?-driver.offset:driver.offset,-width,width));
        }
        if(driver.qual?.phase==='FLYING LAP')driver.qual.valid=false;
        driver.tacticalOffset=driver.offset;
        driver.lastDefense=driver.crossoverCorner=null;
        Object.assign(driver.previous??={},{x:driver.x,y:driver.y,z:driver.z,yaw:driver.yaw,distance:driver.distance});
        syncPath(driver);
      }else if((snapshot.geometryVersion??1)!==geometryVersion&&driver.finish===null){
        if(driver.pit){
          const p=driver.pit,route=p.route;
          const oldDistance=driver.distance-p.anchor;
          const projected=route.project(driver.x,driver.z,{index:0},true);
          const distance=route.sample(projected.distance,projected.index);
          const far=Math.hypot(driver.x-distance.x,driver.z-distance.z)>route.width/2;
          if(far&&course.controlShift){
            p.distance=p.service>0&&!p.done?route.box:Math.min(p.done?route.speedEnd-10:route.box??route.timing,
              route.speedStart+3+18*((driver.number-1)%5));
          }else if(far){
            p.distance=oldDistance<0?route.timing*(1-oldDistance/route.start):
              route.timing+(route.length-route.timing)*clamp(oldDistance/route.end,0,1);
          }else p.distance=projected.distance;
          const pose=pitPose(route,p.distance,0);
          p.index=route.project(pose.x,pose.z,{index:0},true).index;
          p.grade=pose.grade;
          Object.assign(driver,{x:pose.x,y:pose.y,z:pose.z,yaw:pose.yaw,offset:0});
          driver.distance=p.anchor+route.mainDistance(p.distance);
        }else if(course.controlShift){
          const estimate=driver.distance+length-course.controlShift;
          const nearest=line.project(driver.x,driver.z,estimate,{});
          Object.assign(driver,nearest);
        }
        if(course.controlShift){
          const lap=Math.floor(driver.distance/length);
          if(driver.qual){
            Object.assign(driver.qual,{phase:driver.pit?'PIT':'OUT LAP',valid:true,line:(lap+1)*length});
          }else driver.distance-=Math.max(0,lap-driver.timingLap)*length;
          driver.lapStart=driver.lastSplit=null;
          driver.lastTimingMark=Math.floor((driver.distance-TIMING_ORIGIN)/TIMING_SPACING);
          driver.passageTimes=[];
          driver.splits=[];driver.splitIndex=0;
        }
        Object.assign(driver.previous,{x:driver.x,y:driver.y,z:driver.z,yaw:driver.yaw,distance:driver.distance});
        syncPath(driver);
      }
      if(driver.retired&&driver.retiredAt===undefined){
        driver.recovered=true;
        driver.retireReason='트랙 위 사고';
      }
    }
    if(newAlignment&&snapshot.raceControl?.manual){
      const savedFlag=snapshot.raceControl;
      control.deploy(savedFlag.flag,raceTime(),drivers,savedFlag.reason,true,savedFlag.zone);
    }
    finishers=drivers.filter(driver=>driver.finish!==null).length;
    player=byNumber.get(snapshot.player)??null;
    if(player)Object.assign(player.input,neutral);
  }

  function step(dt){
    const from=elapsed;
    elapsed+=dt;
    if(elapsed<=START_LIGHTS)return;
    const time=raceTime();
    environment.update(dt);
    if(!flyingStart){
      control.update(time,dt,drivers,climate,escapeBlockHits);
      recoverRetirements(time);
    }
    const rollingLeader=control.rollingLeader(drivers);
    if(flag.flag==='red'){
      if(qualifying)for(const d of drivers)if(d.qual.phase==='FLYING LAP')d.qual.valid=false;
      redProcedure(time,dt);
    }else for(const d of drivers)planPit(d);
    const planningWeather=climate.wetness>.64?'heavy-rain':climate.wetness>.28?'light-rain':climate.weather;
    if(planningWeather!==profileWeather){
      profileWeather=planningWeather;
      pacePlan=profileWeather.endsWith('rain')?wetPlan:linePlan;
      for(const d of drivers)d.profile=paceProfile(line,d.rating,d.team.performance,profileWeather,pacePlan);
    }
    for(const d of drivers){
      d.controlBlend=clamp(d.controlBlend+(d===player?1:-1)*dt*2.4,0,1);
      const inPit=d.pit&&d.pit.distance>=d.pit.route.entry&&d.pit.distance<d.pit.route.merge;
      environment.sample(inPit?d.pit.route.fraction(d.pit.distance):wrap(d.distance,length)/length,
        d.offset,inPit?pitRoute.width/2:d.path.halfWidth,Boolean(inPit),d.surface);
      const skill=1-(1-d.rating.wet)*d.surface.wetness*.08;
      d.grip=clamp(d.tires.grip*skill,.24,1.05);
      updateWake(d,scanFront(d),dt);
      if(qualifying&&!inactive(d)&&!d.retired)yieldInQualifying(d);
      drsZoneFor(d,time);
      const inTurn=Math.max(line.interpolate(line.gripCurvature,d.distance),line.interpolate(line.gripCurvature,d.distance+25));
      const inCorner=clamp(inTurn*130,0,1);
      const brakingBias=(d.rating.braking-.84)*18;
      const wetMargin=d.surface.wetness*(d.compound==='WET'?13:d.compound==='INTERMEDIATE'?25:58);
      const planned=line.interpolate(d.profile,d.distance-brakingBias+wetMargin);
      const preview=line.interpolate(d.profile,d.distance-brakingBias+wetMargin+Math.min(22,d.speed*(pacePlan.brakePreview??.23)));
      const remainingLaps=Math.max(0,(raceDistance-d.distance)/length);
      const tireBudget=laps>=6?clamp(remainingLaps*.14,0,1)*d.rating.tireCare:0;
      const thermalPressure=clamp((d.tires.wheels[0].temperature-d.tires.compound.optimum-4)/30,0,1);
      const cornerLoss=d.wear*.17+.25*d.tires.aquaplane+
        d.dirtyAir*.25*clamp((d.speed-28)/39,0,1)+tireBudget*(.011+.038*thermalPressure);
      d.freeSpeed=mix(planned,Math.min(planned,preview),pacePlan.preview)*(1-cornerLoss*inCorner);
      if(qualifying&&d.qual.phase!=='FLYING LAP'&&!d.pit){
        d.freeSpeed=Math.min(d.freeSpeed*(d.qual.yieldTo===null?.86:.69),d.qual.yieldTo===null?69:46);
      }
      delete d.outLapSpeed;
      if(d.firstChicaneOutLap!==undefined&&(!d.pit||d.pit.distance>=d.pit.route.speedEnd)){
        const station=d.distance-d.firstChicaneOutLap;
        if(station>=735)delete d.firstChicaneOutLap;
        else if(station>=300){
          const temperature=d.tires.wheels.reduce((sum,wheel)=>sum+wheel.temperature,0)/4;
          const cold=clamp((d.tires.compound.optimum-temperature-6)/40,0,.48);
          const reserve=clamp(d.grip/lateralGrip(profileWeather,d.rating.wet),.40,1);
          const grip=reserve*(1-cold*.38);
          const ahead=Math.min(30,8+d.speed*(.15+cold*.24));
          const chicane=line.interpolate(d.profile,d.distance+ahead)*Math.sqrt(grip)*.88;
          // Fade the reserve away as the car straightens out after the second apex.
          const blend=clamp((735-station)/65,0,1);
          d.outLapSpeed=mix(d.freeSpeed,Math.min(d.freeSpeed,chicane),blend);
          d.freeSpeed=d.outLapSpeed;
        }
      }
    }
    for(const d of drivers)if(!d.retired&&(!redSlot(d)?.parked))planEscape(d,time);
    for(const d of drivers)if(d!==player&&!d.pit&&!d.escape&&!d.retired){
      if(qualifying&&d.qual.phase!=='FLYING LAP'||control.restricted(d.distance)||d.firstChicaneOutLap!==undefined)setTactic(d,'line',time);
      else decide(d,time);
    }
    const flagPairs=[];
    if(flag.flag!=='green'&&flag.flag!=='red')for(const d of drivers){
      if(d.finish!==null||d.pit||d.escape||!control.restricted(d.distance))continue;
      const ahead=drivers.filter(other=>other!==d&&!other.pit&&!other.escape&&other.finish===null&&
        control.circular(other.distance,d.distance)>0&&control.circular(other.distance,d.distance)<15);
      if(ahead.length)flagPairs.push({d,ahead});
    }
    for(const d of drivers){drive(d,time,dt);if(flag.flag!=='red'&&!d.next.reversing)detectManualEntry(d);}
    if(monaco)for(const d of drivers){
      if(!d.wallMotion?.time||d.retired||inactive(d))continue;
      const {next}=d,motion=carryMonacoWallMotion(d.wallMotion,next.x-d.x,next.z-d.z,dt);
      next.x=d.x+motion.dx;next.z=d.z+motion.dz;next.yaw+=motion.spin;
      next.travel=Math.hypot(motion.dx,motion.dz);
      if(motion.locked)next.speed=Math.min(next.speed,d.wallMotion.speed);
    }
    resolveContacts(time);
    for(const d of drivers){
      const {next}=d;
      const impact=!monaco&&inCoveredPit(d.pit)?null:
        rails.vehicleCollision(d.x,d.z,next.x,next.z,d.y,d.yaw,HALF_WIDTH,HALF_LENGTH,next.yaw);
      if(!impact)continue;
      const response=monaco?monacoWallImpact(impact,(next.x-d.x)/dt,(next.z-d.z)/dt,(next.yaw-d.yaw)/dt):null;
      const severity=response?.inward??d.speed;
      if(!d.retired&&!inactive(d)&&(d.speed>1.2||d.barrier)){
        d.barrier??={x:d.x,z:d.z,last:time,stalled:0,impactSpeed:0};
        d.barrier.last=time;
        d.barrier.impactSpeed=Math.max(d.barrier.impactSpeed??0,severity);
      }
      next.x=impact.x;
      next.z=impact.z;
      next.travel=Math.hypot(next.x-d.x,next.z-d.z);
      if(response){
        d.wallMotion=response;
        next.yaw=impact.yaw;
        next.speed=Math.min(next.speed,response.speed);
        next.accel=Math.max(-24,Math.min(next.accel,(next.speed-d.speed)/dt));
      }else{
        next.speed*=.30;
        next.accel=Math.min(next.accel,-8);
      }
      if(!flyingStart&&flag.flag==='green'&&severity>39)control.incident(d.distance,time,'가드레일 충돌',2);
    }
    for(const d of drivers){
      if(d.retired||inactive(d))continue;
      const {next}=d,before=d.distance;
      Object.assign(d.previous,{x:d.x,y:d.y,z:d.z,yaw:d.yaw,distance:d.distance,travel:d.travel,inPit:Boolean(d.pit)});
      const location=d.pit?updatePit(d,dt):d.escape?advanceEscape(d,dt):line.project(next.x,next.z,d.distance+(next.reversing?-next.travel:next.travel),d.projection);
      d.distance=location.distance;d.offset=location.offset;d.y=location.y;
      if(!d.pit&&!d.escape){
        const verge=Math.abs(location.offset)-line.sample(location.distance).halfWidth;
        if(verge>.72){
          const ground=rails.groundHeight(next.x,next.z);
          if(ground!==undefined&&Math.abs(ground-d.y)<2.1)d.y=mix(d.y,ground,clamp((verge-.72)/2,0,1));
        }
      }
      d.x=next.x;d.z=next.z;d.yaw=next.yaw;d.steer=next.steer;
      const hitAhead=next.touch&&gapTo(d,next.touch)>1.5;
      const impactSpeed=hitAhead?Math.max(0,((next.x-d.previous.x)*Math.sin(d.yaw)+
        (next.z-d.previous.z)*Math.cos(d.yaw))/dt):next.speed;
      if(hitAhead&&next.speed-impactSpeed>4){
        caution.distance=d.distance;
        caution.until=time+2.5;
        if(!flyingStart&&next.speed-impactSpeed>14)
          control.incident(d.distance,time,'차량 충돌',next.speed-impactSpeed>27?3:1);
      }
      d.speed=hitAhead?Math.min(next.speed,impactSpeed+.45):next.speed;
      d.accel=hitAhead?Math.min(-2,next.accel):next.accel;
      if(next.reversing&&next.touch)d.speed=0;
      d.reversing=next.reversing&&d.speed>0;
      d.travel+=(next.reversing?-1:1)*Math.hypot(d.x-d.previous.x,d.z-d.previous.z);
      d.fuel=Math.max(0,d.fuel-(.019+d.speed*.00032+Math.max(0,d.accel)*.0017)*(endurance?.48:1)*dt);
      const previousGear=d.gear;
      if(next.reversing)d.gear=1;
      else if(d.gear<8&&d.speed>gearSpeeds[d.gear-1]){
        d.gear++;
        d.shiftUntil=time+.055;
      }else if(d.gear>1&&d.speed<gearSpeeds[d.gear-2]-3)d.gear--;
      if(d.gear!==previousGear&&!next.reversing)d.shiftStarted=time;
      d.tireSetup.mass=805+d.fuel;
      const tireCare=mix(d.rating.tireCare,.76,d.controlBlend);
      d.tireSetup.wearRate=d.team.performance.tireWear*(1.13-.21*tireCare);
      updateTires(d.tires,d.tireSetup,{speed:d.speed,longitudinal:d.accel,lateral:next.lateral,slip:next.slip,
        projection:1,wetness:d.surface.wetness,waterDepth:d.surface.waterDepth,wake:d.draft,
        ambientTemperature:climate.air,roadTemperature:climate.track,aeroLoad:next.downforce*d.tireSetup.mass},dt);
      d.wear=1-d.tires.wheels.reduce((sum,wheel)=>sum+wheel.life,0)/4;
      const inPit=d.pit&&d.pit.distance>=d.pit.route.entry&&d.pit.distance<d.pit.route.merge;
      environment.pass(inPit?d.pit.route.fraction(d.pit.distance):wrap(d.distance,length)/length,
        d.offset,inPit?pitRoute.width/2:d.path.halfWidth,next.travel,Boolean(inPit));
      const slot=redSlot(d);
      if(slot&&flag.phase==='outlap'&&!d.pit&&slot.grid-d.distance<.68&&d.speed<.8){
        slot.onGrid=true;d.speed=0;
      }
      syncPath(d);
      inspectBarrier(d,time,dt);
      if(flag.flag==='red'||d.finish!==null)continue;
      const crossingAt=distance=>from+dt*(distance-before)/(d.distance-before)-START_LIGHTS-flag.suspended;
      if(qualifying){
        timeQualifyingLap(d,before,crossingAt);
        continue;
      }
      if(timeAttack&&(d.pit||d.escape||limitsViolated(d,d.path)))d.attackLapValid=false;
      if(next.reversing||d.distance<=before)continue;
      const base=d.timingLap*length;
      const timingLine=base+length;
      const split=base+splitDistances[d.splitIndex];
      // Record first passage at shared track positions, even across the start line.
      // The index increases across laps, so a lapped car cannot match the wrong lap.
      const lastMark=Math.floor((Math.min(d.distance,raceDistance)-TIMING_ORIGIN)/TIMING_SPACING);
      for(let mark=d.lastTimingMark+1;!timeAttack&&mark<=lastMark;mark++){
        d.passageTimes[mark]=crossingAt(TIMING_ORIGIN+mark*TIMING_SPACING);
      }
      d.lastTimingMark=Math.max(d.lastTimingMark,lastMark);
      if(d.lastSplit!==null&&split>before&&d.distance>=split){
        const crossing=crossingAt(split),duration=crossing-d.lastSplit;
        d.splits.push(duration);
        d.bestSectors[d.splitIndex]=Math.min(d.bestSectors[d.splitIndex]??Infinity,duration);
        d.lastSplit=crossing;
        d.splitIndex++;
      }
      if(d.distance<timingLine)continue;
      const crossing=crossingAt(timingLine);
      if(timeAttack&&d.lapStart!==null){
        const valid=d.attackLapValid&&d.splits.length===splitDistances.length;
        d.attackLastLap={time:crossing-d.lapStart,sectors:d.splits,valid,compound:d.attackLapCompound};
        if(valid)d.bestLap=Math.min(d.bestLap??Infinity,d.attackLastLap.time);
      }else if(d.lapStart!==null){
        d.bestLap=Math.min(d.bestLap??Infinity,crossing-d.lapStart);
      }
      if(d.splits.length===splitDistances.length)d.sectors.push(d.splits);
      d.timingLap++;
      d.lapStart=d.lastSplit=crossing;
      d.splits=[];d.splitIndex=0;
      if(timeAttack){
        d.attackLapValid=!d.pit&&!d.escape&&!limitsViolated(d,d.path);
        d.attackLapCompound=d.compound;
      }
      if(timingLine>=raceDistance-1e-6){
        d.finish=crossing;d.dsq=mandatory&&d.pitStops===0;finishers++;
        if(d===player)player=null;
      }
    }
    for(const {d,ahead} of flagPairs){
      if(d.pit||d.escape||time<(d.noPassPenaltyUntil??0))continue;
      if(ahead.some(other=>!other.pit&&!other.escape&&control.circular(d.distance,other.distance)>.12)){
        control.penalty(d,flag.flag==='vsc'?'VSC 중 추월':'플래그 구간 추월',raceClock());
        d.noPassPenaltyUntil=time+5;
      }
    }
    control.completeRollingRestart(rollingLeader,time);
    if(flag.flag!=='red'){
      if(escapeRoute&&!qualifying&&!timeAttack)for(const d of drivers)reviewEscape(d,time);
      if(flag.flag==='green'||flag.flag==='yellow')recordDRSCrossings(from,dt);
      if(qualifying&&raceClock()>=deadline()&&
        drivers.every(d=>d.finish!==null||d.qual.phase!=='FLYING LAP'))finishQualificationRound();
    }
  }

  return {
    drivers,laps,line,sample:line.sample,environment,mandatory,boxes,escapeBlockHits,raceControl:flag,
    declareFlag(name,driver){
      if(this.complete)return false;
      return control.deploy(name,raceTime(),drivers,'수동 발령',true,driver?.distance);
    },
    snapshot(){
      const live=drivers.filter(driver=>driver.finish===null);
      const marks=(live.length?live:drivers).map(driver=>driver.lastTimingMark);
      const firstMark=Math.max(0,Math.min(...marks),Math.max(...marks)-Math.ceil(2*length/TIMING_SPACING));
      return {
        elapsed,remaining,profileWeather,firstMark,drsLayout,geometryVersion,player:player?.number??null,
        qualification:qualification?structuredClone(qualification):undefined,
        caution:{...caution},environment:environment.snapshot(),escapeBlockHits:escapeBlockHits.slice(),raceControl:structuredClone(flag),
        drivers:drivers.map(driver=>{
          const {team,rating,profile,pit,passageTimes,next,...state}=driver;
          for(const key of driverRefs)state[key]=driver[key]?.number??null;
          for(const key of cornerRefs)state[key]=line.corners.indexOf(driver[key]);
          state.gap=Number.isFinite(driver.gap)?driver.gap:null;
          state.rearGap=Number.isFinite(driver.rearGap)?driver.rearGap:null;
          const pitState=pit?{...pit}:null;
          if(pitState)delete pitState.route;
          return structuredClone({...state,pit:pitState,passageTimes:passageTimes.slice(firstMark),
            next:{...next,touch:next.touch?.number??null}});
        }),
      };
    },
    requestPit(driver,compound){
      if(this.complete||!drivers.includes(driver)||driver.finish!==null)return false;
      if(flag.flag==='red'){
        if(flag.phase!=='stopped'||!PIT_COMPOUNDS.includes(compound))return false;
        if(driver.qual?.sets)fitQualifyingTires(driver,compound);
        else{
          driver.compound=compound;
          driver.tires=createTires(compound,driver.tireSetup,climate.track);
        }
        driver.wear=1-driver.tires.wheels.reduce((sum,wheel)=>sum+wheel.life,0)/4;
        return true;
      }
      return requestPit(driver,compound);
    },
    canRequestPit(driver){return !this.complete&&drivers.includes(driver)&&(flag.flag==='red'?flag.phase==='stopped'&&!driver.retired:!driver.pit&&(driver.pitOrder!==null||nextPitLap(driver)!==null));},
    cancelPit(driver){
      if(!drivers.includes(driver)||driver.pit||driver.pitOrder===null)return false;
      driver.pitOrder=null;
      return true;
    },
    get player(){return player;},
    takeControl(driver){
      if(this.complete||!drivers.includes(driver)||driver.finish!==null)return false;
      if(player===driver)return true;
      player=driver;
      Object.assign(driver.input,neutral);
      return true;
    },
    returnToAI(){if(player?.pit)player.pit.manual=false;player=null;},
    setPlayerInput(input){if(player)Object.assign(player.input,input);},
    get elapsed(){return raceTime();},
    get sessionTime(){return elapsed;},
    get sceneStarting(){return !qualifying&&elapsed<=START_LIGHTS||flag.phase==='lights';},
    get raceClock(){return raceClock();},
    get redLights(){return flag.phase==='lights'?Math.min(5,1+Math.floor((START_LIGHTS+raceTime()-flag.release)/.78)):!qualifying&&elapsed<START_LIGHTS?Math.min(5,1+Math.floor(elapsed/.78)):0;},
    get complete(){return qualification?.done??(finishers===drivers.length);},
    qualification,
    qualifyingTime(){return qualification?qTime():0;},
    qualifyingGrid(){return qualification?qualifyingGrid(qualifyingOrder(drivers).map(d=>d.number),qualification.penalties):null;},
    setGridPenalty(number,places){
      if(!qualification?.done||!drivers.some(d=>d.number===number)||!Number.isInteger(places)||places<0||places>20)return false;
      qualification.penalties[number]=places;
      return true;
    },
    get alpha(){return finishers===drivers.length?1:Math.min(1,remaining/STEP);},
    telemetry(driver,behind){
      return {
        slipstream:driver.draft,dirtyAir:driver.dirtyAir,
        overtake:driver.energy.overtake&&driver.energy.power>0,
        battery:driver.energy.battery/ENERGY_CAPACITY,power:driver.energy.power/1000,
        drs:driver.drsActive?'active':driver.drsEligible?'ready':'off',
        gap:this.gapBehind(driver,behind),
        deltaSpeed:behind&&!driver.dsq&&!behind.dsq?(behind.speed-driver.speed)*3.6:null,
      };
    },
    gapBehind(driver,behind){
      return behind&&!driver.dsq&&!behind.dsq?this.interval(behind,driver):null;
    },
    interval(driver,ahead){
      if(driver.finish!==null&&ahead.finish!==null)return classifiedTime(driver)-classifiedTime(ahead);
      const mark=Math.min(driver.lastTimingMark,ahead.lastTimingMark);
      const interval=driver.passageTimes[mark]-ahead.passageTimes[mark];
      // A change of position between timing marks has no measured interval yet.
      return interval>=0?interval:null;
    },
    classifiedTime,
    standings(){return qualifying?qualifyingOrder(drivers):[...drivers].sort((a,b)=>{
      if(Boolean(a.retired)!==Boolean(b.retired))return Number(Boolean(a.retired))-Number(Boolean(b.retired));
      if(flag.flag==='red'&&a.finish===null&&b.finish===null)return flag.order.indexOf(a.number)-flag.order.indexOf(b.number);
      if(a.dsq!==b.dsq)return Number(a.dsq)-Number(b.dsq);
      if(a.finish!==null||b.finish!==null)return classifiedTime(a)-classifiedTime(b);
      return b.distance-a.distance;
    });},
    update(dt,untilPart=null){
      if(player&&playerControls)Object.assign(player.input,playerControls.read(dt));
      remaining+=dt;
      while(remaining>=STEP&&!this.complete&&(untilPart===null||qualification?.part===untilPart)){
        step(STEP);remaining-=STEP;
      }
      if(untilPart!==null&&qualification?.part!==untilPart)remaining%=STEP;
    },
    lap(driver){return Math.min(laps,Math.max(1,(flag.flag==='red'?driver.timingLap:Math.floor(driver.distance/length))+1));},
  };
}
