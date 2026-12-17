import {monacoKerb,kerbElevation} from './monaco-safety.js';
import {roadBank,curbHeight} from './gp-surface.js';
import {DEFAULT_LINE} from './gp-tuning.js';

// Distances are measured on the circuit centerline. Lateral offsets are positive
// to the driver's right, matching the track builder's road ribbons.
export const clamp=(value,low,high)=>Math.min(high,Math.max(low,value));
export const mix=(a,b,t)=>a+(b-a)*t;
export const wrap=(value,length)=>((value%length)+length)%length;
export const angleDelta=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));

const smooth=t=>{
  t=clamp(t,0,1);
  return t*t*(3-2*t);
};

// Linked high-speed bends use one set of guide points across the complex.
const SPA_FLOW=[
  [[814,0],[865,-.55],[912,2.3],[966,.55],[1022,-2.6],[1086,-1.05],[1154,2.35],[1250,0]],
  [[3550,-.2],[3629,-2.2],[3700,2.8],[3790,1.08],[3910,2.8],[4020,-1.9],[4140,0]],
  [[5600,0],[5700,-1.9],[5790,2.4],[5880,.8],[6040,2.55],[6150,-2.1],[6240,-1.3],[6310,0]],
];

function guideOffset(nodes,distance){
  const i=nodes.findIndex(([at])=>at>=distance)-1;
  if(i<0)return 0;
  const [a,x]=nodes[i],[b,y]=nodes[i+1],t=(distance-a)/(b-a);
  const [before,u]=nodes[Math.max(0,i-1)],[after,v]=nodes[Math.min(nodes.length-1,i+2)];
  const left=i===0?0:(y-u)/(b-before)*(b-a);
  const right=i===nodes.length-2?0:(v-x)/(after-a)*(b-a);
  return mix(x,y,smooth(t))+t*(1-t)*((1-t)*left-t*right);
}

function curvatureAt(points,index,reach){
  const a=points[wrap(index-reach,points.length)],b=points[index],c=points[(index+reach)%points.length];
  const x0=b.x-a.x,z0=b.z-a.z,x1=c.x-b.x,z1=c.z-b.z;
  return 2*(x1*z0-x0*z1)/Math.max(1,Math.hypot(x0,z0)*Math.hypot(x1,z1)*Math.hypot(c.x-a.x,c.z-a.z));
}

export function buildRacingLine(course,tuning=DEFAULT_LINE){
  const {length,points}=course,count=points.length,spacing=length/count;
  const indexAt=distance=>wrap(distance,length)/spacing;
  const reach=Math.round(9/spacing);
  const grades=Float32Array.from(points,(_,i)=>((points[(i+reach)%count].y??0)-(points[wrap(i-reach,count)].y??0))/(2*reach*spacing));
  const banks=Float32Array.from(points,(_,i)=>roadBank(course,i*spacing));
  const curbStarts=new Float32Array(count*2),curbEnds=new Float32Array(count*2);
  const centerCurvature=Float32Array.from(points,(_,i)=>curvatureAt(points,i,reach));
  const cornerAt=new Uint8Array(count),approachAt=new Uint8Array(count);
  const blend=new Float32Array(count),weights=new Float32Array(count);
  const paceDelta=new Float32Array(count),brakeDelta=new Float32Array(count);
  const corners=course.environmentConfig.corners.map(([name,entry,exit,side])=>{
    let peak=Math.round((entry+exit)*.5/spacing),best=0;
    for(let i=Math.round(entry/spacing);i<=Math.round(exit/spacing);i++){
      const curvature=centerCurvature[wrap(i,count)]*side;
      if(curvature>best){best=curvature;peak=i;}
    }
    const adjustment=tuning.corners?.[name];
    const apex=clamp(peak*spacing+(tuning.apexDelay+(adjustment?.apexDelay??0))*Math.min(1,(exit-entry)/80),entry,exit);
    const fast=best<.013;
    const turnIn=mix(entry,apex,fast?.12:.24);
    const trackOut=mix(apex,exit,.87)+Math.min(18,(exit-entry)*.16);
    const brake=turnIn-clamp(44+best*1250,50,155);
    return {name,side,entry,exit,apex,turnIn,trackOut,brake,curvature:best};
  });
  for(const [index,corner] of [...corners.entries()].reverse()){
    for(let i=Math.ceil(corner.brake/spacing);i<Math.ceil(corner.turnIn/spacing);i++){
      approachAt[wrap(i,count)]=index+1;
    }
  }
  for(const [index,corner] of corners.entries()){
    const {entry,exit,apex,turnIn,trackOut,side,curvature}=corner;
    const approach=turnIn-clamp((exit-entry)*.35,18,50);
    const depart=trackOut+clamp((exit-entry)*.35,19,52);
    const next=corners[index+1];
    const linked=next&&next.entry-exit<65&&next.side!==side;
    const adjustment=tuning.corners?.[corner.name];
    const wide=clamp(.61+curvature*4,.61,.83);
    const inside=clamp(.59+curvature*6,.60,.92)*(adjustment?.apex??1);
    const entryWidth=wide*(adjustment?.entry??1);
    const exitWidth=wide*(adjustment?.exit??1);
    for(let i=Math.floor(approach/spacing);i<=Math.ceil(depart/spacing);i++){
      const d=i*spacing,p=wrap(i,count);
      const weight=smooth((d-approach)/Math.max(1,turnIn-approach))*
        smooth((depart-d)/Math.max(1,depart-trackOut));
      const line=d<=apex?mix(-entryWidth,inside,smooth((d-turnIn)/Math.max(spacing,apex-turnIn)))
        :mix(inside,linked?inside*.34*(adjustment?.exit??1):-exitWidth,smooth((d-apex)/Math.max(spacing,trackOut-apex)));
      blend[p]+=line*side*weight;
      weights[p]+=weight;
      paceDelta[p]+=weight*((adjustment?.pace??1)-1);
      brakeDelta[p]+=weight*((adjustment?.braking??1)-1);
      if(d>=entry&&d<=exit)cornerAt[p]=index+1;
    }
  }
  for(const [entry,exit,side] of course.environmentConfig.kerbs??corners.map(c=>[c.entry,c.exit,c.side])){
    const first=Math.round(entry/spacing),last=Math.round(exit/spacing),lane=side>0?count:0;
    for(let i=first;i<=last;i++){curbStarts[lane+wrap(i,count)]=first;curbEnds[lane+wrap(i,count)]=last;}
  }
  // Fade into the straight profile and blend overlapping turns in a chicane.
  for(let i=0;i<count;i++){
    const total=Math.max(1,weights[i]);
    paceDelta[i]/=total;
    brakeDelta[i]/=total;
  }
  const anchors=Float32Array.from(points,(point,index)=>{
    // Fair the overlapping entry/exit arcs of chicanes before measuring curvature.
    let sum=0,total=0;
    for(let r=-reach;r<=reach;r++){
      const i=wrap(index+r,count),weight=reach+1-Math.abs(r);
      sum+=weight*blend[i]/Math.max(1,weights[i]);total+=weight;
    }
    const distance=index*spacing;
    const flow=course.environmentType==='spa'&&SPA_FLOW.find(nodes=>distance>=nodes[0][0]&&distance<=nodes.at(-1)[0]);
    const room=(point.halfWidth??course.width/2)-1.50;
    let base=sum/total*room;
    if(flow){
      base=guideOffset(flow,distance);
      if(tuning.corners)for(const corner of corners){
        const edit=tuning.corners[corner.name];
        if(!edit||distance<corner.entry-30||distance>corner.exit+35)continue;
        const before=distance<corner.apex;
        const phase=before?smooth((distance-corner.entry+30)/Math.max(1,corner.apex-corner.entry+30)):
          smooth((corner.exit+35-distance)/Math.max(1,corner.exit+35-corner.apex));
        const scale=mix((before?edit.entry:edit.exit)??1,edit.apex??1,phase);
        const shift=(edit.apexDelay??0)*phase;
        base+=(guideOffset(flow,distance-shift)*scale-guideOffset(flow,distance))*phase;
      }
    }
    return clamp(base*tuning.widthScale,-room,room);
  });
  // Locally minimize the bending of the world-space line while keeping the
  // optimization within a small tolerance of the corner entry/apex/exit plan.
  let offsets=anchors;
  for(let pass=0;pass<5;pass++){
    const p=points.map((point,i)=>({x:point.x+point.dz*offsets[i],z:point.z-point.dx*offsets[i]}));
    offsets=Float32Array.from(points,(point,i)=>{
      const a=p[wrap(i-reach,count)],b=p[(i+reach)%count];
      const chord=((a.x+b.x)*.5-point.x)*point.dz-((a.z+b.z)*.5-point.z)*point.dx;
      const edge=(point.halfWidth??course.width/2)-1.55;
      return clamp(mix(anchors[i],chord,.36),Math.max(-edge,anchors[i]-.44),Math.min(edge,anchors[i]+.44));
    });
  }
  const optimized=points.map((p,i)=>({x:p.x+p.dz*offsets[i],z:p.z-p.dx*offsets[i]}));
  const signedCurvature=Float32Array.from(points,(_,i)=>curvatureAt(optimized,i,reach));
  const gripCurvature=Float32Array.from(points,(_,i)=>{
    const ideal=Math.abs(signedCurvature[i]);
    return Math.max(ideal,Math.abs(centerCurvature[i])*.72);
  });
  const straightRemaining=new Float32Array(count);
  let straight=0;
  for(let i=2*count-1;i>=0;i--){
    const at=i%count;
    straight=cornerAt[at]||gripCurvature[at]>.006?0:Math.min(550,straight+spacing);
    straightRemaining[at]=straight;
  }
  function sample(distance){
    const index=indexAt(distance),i=Math.floor(index),t=index-i;
    const a=points[i%count],b=points[(i+1)%count];
    const x=mix(a.dx,b.dx,t),z=mix(a.dz,b.dz,t),norm=Math.hypot(x,z);
    return {x:mix(a.x,b.x,t),y:mix(a.y??0,b.y??0,t),z:mix(a.z,b.z,t),
      dx:x/norm,dz:z/norm,halfWidth:mix(a.halfWidth??course.width/2,b.halfWidth??course.width/2,t)};
  }

  function project(x,z,estimatedDistance,result){
    const index=Math.floor(estimatedDistance/spacing);
    let nearest=Infinity;
    for(let i=index-4;i<=index+4;i++){
      const a=points[wrap(i,count)],b=points[wrap(i+1,count)];
      const dx=b.x-a.x,dz=b.z-a.z;
      const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz),0,1);
      const ex=x-a.x-dx*t,ez=z-a.z-dz*t;
      const d=ex*ex+ez*ez;
      if(d>=nearest)continue;
      nearest=d;
      result.distance=(i+t)*spacing;
      result.offset=(ex*dz-ez*dx)/Math.hypot(dx,dz);
      result.y=mix(a.y??0,b.y??0,t)-result.offset*mix(banks[wrap(i,count)],banks[wrap(i+1,count)],t);
      result.width=mix(a.halfWidth??course.width/2,b.halfWidth??course.width/2,t);
    }
    return result;
  }
  function interpolate(values,distance){
    const index=indexAt(distance),i=Math.floor(index);
    return mix(values[i%count],values[(i+1)%count],index-i);
  }
  const monacoKerbs=course.environmentType==='monaco'
    ?course.environmentConfig.kerbs.map((_,i)=>monacoKerb(course,i)).filter(Boolean):null;
  return {
    corners,spacing,sample,project,paceDelta,brakeDelta,gripCurvature,signedCurvature,grades,banks,
    grade:distance=>interpolate(grades,distance),
    bank:distance=>interpolate(banks,distance),
    curbWidth(distance,side){
      if(!monacoKerbs)return corners[cornerAt[Math.floor(indexAt(distance))%count]-1]?.side===side?.64:0;
      const index=indexAt(distance);
      return monacoKerbs.find(k=>k.side===side&&index>=k.start&&index<=k.end)?.width??0;
    },
    curb(distance,offset){
      if(monacoKerbs){
        const index=indexAt(distance),i=Math.floor(index)%count,side=Math.sign(offset);
        const k=monacoKerbs.find(k=>k.side===side&&index>=k.start&&index<=k.end);
        const width=mix(points[i].halfWidth,points[(i+1)%count].halfWidth,index-i);
        return k?kerbElevation(k,index,Math.abs(offset)-width):0;
      }
      const index=indexAt(distance),i=Math.floor(index)%count,id=i+(offset>0?count:0);
      const c=corners[cornerAt[i]-1];
      if(!course.environmentConfig.kerbs&&(!c||offset*c.side<=0))return 0;
      const width=points[i].halfWidth??course.width/2;
      return curbHeight(Math.abs(offset)-width)*clamp(Math.min(index-curbStarts[id],curbEnds[id]-index)/2,0,1);
    },
    offset:distance=>interpolate(offsets,distance),
    corner:distance=>corners[cornerAt[Math.floor(indexAt(distance))%count]-1],
    approach:distance=>corners[approachAt[Math.floor(indexAt(distance))%count]-1],
    straight:distance=>straightRemaining[Math.floor(indexAt(distance))%count],
    interpolate,
  };
}
