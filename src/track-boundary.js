import {yeonggwangOuterExtra,yeonggwangLandmarks} from './yeonggwang-scenery.js?v=47';
import {monzaBarrier,monzaRunoff,sectionValue} from './tracks/monza-environment.js';

export function runoffSurface(course,distance,offset,halfWidth,curbWidth=0,position){
  const lateral=Math.abs(offset);
  if(lateral<=halfWidth+curbWidth+.12)return 'track';
  if(course.pavedApron&&(lateral<=halfWidth+1.55||position&&course.pavedApron.contains(position.x,position.z)))return 'asphalt';
  const station=((distance%course.length)+course.length)%course.length;
  const side=Math.sign(offset);
  if(course.environmentType==='yeonggwang'&&side===1){
    const index=Math.floor(station/course.length*course.points.length),{A,B,D}=yeonggwangLandmarks(course);
    if((index>=B+24&&index<D)&&lateral<=halfWidth+yeonggwangOuterExtra(course,index)+.12)return 'asphalt';
  }
  if(course.environmentType==='monza'){
    let surface='grass';
    // Asphalt may overlap a gravel ribbon in the Monza scenery.
    for(const [material,runSide,anchors] of monzaRunoff){
      if(runSide!==side||station<anchors[0][0]||station>anchors.at(-1)[0])continue;
      const [inner,outer]=sectionValue(anchors,station);
      if(lateral>=inner&&lateral<=Math.min(outer,monzaBarrier(course,station,side)-.30)){
        if(material==='asphalt')return material;
        surface=material;
      }
    }
    return surface;
  }
  if(course.environmentConfig.runoff){
    let surface='grass';
    for(const [material,runSide,anchors] of course.environmentConfig.runoff){
      if(runSide!==side||station<anchors[0][0]||station>anchors.at(-1)[0])continue;
      const [inner,outer]=sectionValue(anchors,station);
      if(lateral>=inner&&lateral<=outer){
        if(material==='asphalt')return material;
        surface=material;
      }
    }
    if(course.escapeRoads){
      const p=course.points[Math.floor(station/course.length*course.points.length)];
      const x=p.x+p.dz*offset,z=p.z-p.dx*offset;
      for(const [width,path] of course.escapeRoads)for(let i=1;i<path.length;i++){
        const [a,b]=path[i-1],[c,d]=path[i],dx=c-a,dz=d-b;
        const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
        if(Math.hypot(x-a-t*dx,z-b-t*dz)<=width/2)return 'asphalt';
      }
    }
    return surface;
  }
  if(course.environmentType==='spa'){
    if(course.environmentConfig.gravel.some(([from,to,runSide,outer])=>
      side===runSide&&station>=from&&station<=to&&lateral>=halfWidth+1.56&&lateral<=outer+halfWidth-course.width/2))return 'gravel';
    if(lateral<=halfWidth+2.35&&course.environmentConfig.paintedVerge.some(([from,to,runSide])=>
      side===runSide&&station>=from&&station<=to))return 'asphalt';
  }else if(course.environmentType==='scud_signature'||course.environmentType==='proving_ground'){
    const section=station/course.length*course.points.length;
    const [from,to,runSide,outer]=course.environmentConfig.rails[0];
    if(side===runSide&&section>=from&&section<=to&&
      lateral>=halfWidth+1.57&&lateral<=outer-.28)return 'gravel';
    if(course.environmentType==='scud_signature'&&lateral>=halfWidth+1.55&&lateral<=7.2&&
      course.environmentConfig.tires.some(([start,end,runoffSide])=>
        side===runoffSide&&station>=start&&station<=end))return 'asphalt';
  }
  return 'grass';
}

export function runoffGrip(surface){
  switch(surface){
    case 'gravel': return .48;
    case 'grass': return .63;
    case 'asphalt': return .93;
    default:return 1;
  }
}

// Speed-dependent rolling resistance. Near walking speed the car can drive out.
export function runoffDeceleration(surface,speed){
  const excess=Math.max(0,speed-3);
  switch(surface){
    case 'gravel': return .65+Math.min(29,excess*1.05);
    case 'grass': return .45+Math.min(22,excess*.78);
    case 'asphalt': return .3+Math.min(13,excess*.49);
    default:return 0;
  }
}
