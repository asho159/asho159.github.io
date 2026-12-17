import {clamp,mix} from './gp-racing-line.js?v=93';
import {nearestPit} from './pit-lane.js?v=25';

export const GP_TEAMS=[
  {name:'Scuderia Rosso',short:'ROS',logo:'R',color:'#fa3853',accent:'#f9e9ee',drivers:['KIM','ROJ'],
    stats:{power:99,downforce:96,efficiency:98,braking:97,tireCare:94}},
  {name:'Velocity Racing',short:'VEL',logo:'V',color:'#1588ff',accent:'#d7ecff',drivers:['SEN','ITO'],
    stats:{power:98,downforce:97,efficiency:99,braking:95,tireCare:96}},
  {name:'Phoenix Racing',short:'PHX',logo:'P',color:'#f58426',accent:'#fff5db',drivers:['MAR','PAT'],
    stats:{power:96,downforce:98,efficiency:95,braking:96,tireCare:99}},
  {name:'Apex Motorsport',short:'APX',logo:'A',color:'#15c8a5',accent:'#d7fff7',drivers:['CHO','NOV'],
    stats:{power:97,downforce:99,efficiency:96,braking:98,tireCare:98}},
  {name:'Zenith Motorsport',short:'ZEN',logo:'Z',color:'#a67cfc',accent:'#eee4ff',drivers:['FER','HAN'],
    stats:{power:95,downforce:95,efficiency:97,braking:99,tireCare:93}},
].map(team=>({
  ...team,
  performance:{
    power:1+.008*(team.stats.power-97),
    downforce:1+.012*(team.stats.downforce-97),
    drag:1-.010*(team.stats.efficiency-97),
    brakes:1+.009*(team.stats.braking-97),
    tireWear:1-.018*(team.stats.tireCare-96),
  },
}));

// The service lane has one 5.18 × 2.18 m car per team, plus a teammate queue.
const BAY_APPROACH=19, BAY_EXIT=18, BAY_OUT=4, QUEUE_DISTANCE=7.7;
const smooth=t=>t*t*(3-2*t);

export function teamPitBoxes(lane){
  if(!lane)return [];
  const step=lane.length/(lane.points.length-1);
  const [firstGate,lastGate]=lane.garageRange??[lane.speedStart,lane.speedEnd];
  const first=firstGate.index+Math.ceil((BAY_APPROACH+3)/step);
  const last=lastGate.index-Math.ceil((BAY_EXIT+9)/step);
  const spacing=Math.min(Math.floor(46/step),Math.floor((last-first)/(GP_TEAMS.length-1)));
  const start=Math.round((first+last-(GP_TEAMS.length-1)*spacing)/2);
  return GP_TEAMS.map((team,i)=>{
    const center=lane.points[start+i*spacing];
    const shift=(lane.sharedApron?lane.garageSide:lane.side)*(lane.width/2-1.42);
    return {...center,x:center.x+center.dz*shift,z:center.z-center.dx*shift,shift,team};
  });
}

export function grandPrixPitSpeedZone(lane,monza){
  if(lane.policedGates)return {start:lane.speedStart,end:lane.speedEnd};
  const boxes=teamPitBoxes(lane),step=lane.length/(lane.points.length-1);
  return {
    start:lane.points[boxes[0].index-Math.round(18/step)],
    end:monza?lane.points[boxes.at(-1).index+Math.round(9/step)]:lane.speedEnd,
  };
}

export const PIT_STOP_SECONDS=2.5;
export const PIT_COMPOUNDS=['SOFT','MEDIUM','HARD','INTERMEDIATE','WET'];
export const pitRequired=laps=>laps>=5;

function join(points,from,to,samples){
  const span=Math.hypot(to.x-from.x,to.z-from.z);
  for(let i=1;i<=samples;i++){
    const t=i/samples,one=1-t,blend=t*t*(3-2*t);
    points.push({
      x:mix(from.x,to.x,blend)+t*one*span*(one*from.dx-t*to.dx),
      z:mix(from.z,to.z,blend)+t*one*span*(one*from.dz-t*to.dz),
      y:mix(from.y??0,to.y??0,blend),
    });
  }
}

export function buildPitRoute(course,line,teamBox=null){
  const lane=course.pitLane;
  if(!lane)return null;
  const first=lane.first*line.spacing,last=lane.last*line.spacing;
  const start=first-(lane.sharedApron?course.pitApproachDistance??100:100);
  const end=last+(lane.sharedApron?course.pitMergeDistance??105:105);
  const mainStart=line.sample(start),mainEnd=line.sample(end);
  const points=[mainStart];
  join(points,mainStart,lane.points[0],64);
  const laneStart=points.length-1;
  const step=lane.length/(lane.points.length-1);
  const bayIndex=teamBox?.index;
  for(let i=1;i<lane.points.length;i++){
    const p=lane.points[i];
    const distance=(i-bayIndex)*step;
    const blend=teamBox?clamp(Math.min((distance+BAY_APPROACH)/(BAY_APPROACH-6),
      (BAY_EXIT-distance)/(BAY_EXIT-BAY_OUT)),0,1):0;
    const shift=teamBox?teamBox.shift*smooth(blend):0;
    points.push({x:p.x+p.dz*shift,y:p.y,z:p.z-p.dx*shift});
  }
  join(points,lane.points.at(-1),mainEnd,70);
  const lengths=new Float64Array(points.length);
  for(let i=1;i<points.length;i++)lengths[i]=lengths[i-1]+Math.hypot(
    points[i].x-points[i-1].x,points[i].z-points[i-1].z);
  const length=lengths.at(-1);
  const at=gate=>lengths[laneStart+gate.index];
  const timing=at(lane.timing);
  const box=teamBox?at(teamBox):null;
  const atBayOffset=offset=>lengths[laneStart+Math.round(bayIndex+offset/step)];
  const bay=teamBox?{
    approach:atBayOffset(-BAY_APPROACH),
    queue:atBayOffset(-QUEUE_DISTANCE), mergeStart:atBayOffset(BAY_OUT),
    mergeEnd:atBayOffset(BAY_EXIT), mergeIndex:bayIndex+BAY_EXIT/step,
  }:null;
  const entry=at(lane.entry),merge=at(lane.merge);
  const speedZone=grandPrixPitSpeedZone(lane,course.environmentType==='monza');
  function sample(distance,hint){
    const s=clamp(distance,0,length);
    let i=Math.min(points.length-2,hint);
    while(i<points.length-2&&s>lengths[i+1])i++;
    while(i>0&&s<lengths[i])i--;
    const a=points[i],b=points[i+1],span=lengths[i+1]-lengths[i],t=(s-lengths[i])/span;
    return {x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),z:mix(a.z,b.z,t),grade:(b.y-a.y)/span};
  }
  function project(x,z,state,wide=false){
    const projection=nearestPit({points},x,z,wide?0:Math.max(0,state.index-6),wide?points.length-1:Math.min(points.length-1,state.index+12));
    const index=Math.min(points.length-2,Math.floor(projection.index));
    const distance=mix(lengths[index],lengths[Math.min(index+1,points.length-1)],projection.index-index);
    // Continue the projected progress through the final tangent for a seamless merge.
    const endPoint=points.at(-1);
    const beyond=distance>=length-.05?Math.max(0,(x-endPoint.x)*mainEnd.dx+(z-endPoint.z)*mainEnd.dz):0;
    return {...projection,index,distance:distance+beyond};
  }
  return {
    start,end,length,timing,box,bay,entry,merge,laneStart:lengths[laneStart],speedStart:at(speedZone.start),speedEnd:at(speedZone.end),
    laneIndex:index=>index-laneStart,
    limit:lane.limit/3.6,width:lane.width,sample,project,
    fraction:s=>clamp((s-lengths[laneStart])/(merge-lengths[laneStart]),0,1),
    mainDistance:s=>s<timing?start*(1-s/timing):end*(s-timing)/(length-timing),
  };
}

export function strategyCompound(driver,wetness,rain,remainingLaps){
  const preference=.055*(driver.rating.wet-.76)+.035*Math.sin(driver.number*2.3);
  const wetThreshold=(rain>.68?.54:.62)+preference-(driver.compound==='WET'?.07:0);
  if(wetness>wetThreshold)return 'WET';
  const interThreshold=.29+preference+(rain<.06?.025:0)-(driver.compound==='INTERMEDIATE'?.065:0);
  if(wetness>interThreshold)return 'INTERMEDIATE';
  if(remainingLaps>5&&driver.rating.tireCare<.84)return 'HARD';
  return remainingLaps<2.8&&driver.rating.tireCare>.72?'SOFT':'MEDIUM';
}
