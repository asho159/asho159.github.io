import {addCones} from './cones.js';
import {CatmullRomCurve3,Vector3} from './three.module.js';
import {buildYeonggwangCampus} from './yeonggwang-campus.js?v=47';
import {createRoadClearance} from './structure-clearance.js';
import {nearestPit} from './pit-lane.js?v=15';
import {yeonggwangPoint} from './tracks/yeonggwang.js?v=47';

const safetyCache=new WeakMap(),landmarkCache=new WeakMap();
export function yeonggwangLandmarks(course){
  if(!landmarkCache.has(course))landmarkCache.set(course,Object.fromEntries(course.landmarks.map(([name,u,v])=>{
    const [x,z]=yeonggwangPoint([u,v]);
    return [name,course.points.reduce((best,p,i)=>(p.x-x)**2+(p.z-z)**2<
      (course.points[best].x-x)**2+(course.points[best].z-z)**2?i:best,0)];
  })));
  return landmarkCache.get(course);
}
export function yeonggwangOuterExtra(course,i){
  const {A,B,C,D}=yeonggwangLandmarks(course);
  if(i<=A)return .68;
  if(i>=B&&i<=C)return 5.53;
  if(i>C&&i<D)return .68+4.85*(1-smooth(C+20,D-8,i));
  return .68;
}
// The final row lies 22.5 m before the finish on the shared grid stationing.
export function yeonggwangRearGridIndex(course){
  const {firstRow,spacing,rows}=course.startingGrid;
  return Math.ceil(course.points.length*(1-(firstRow+spacing*(rows-1))/course.length));
}
const referenceLength=893.66770841672;
export function yeonggwangSceneryIndex(course,fraction){
  const station=referenceLength*fraction;
  // Keep the existing scenery stations on both sides of the revised A entry.
  const throughA=Math.max(0,Math.min(1,(station-75)/102));
  const previousLength=906.7328322910295;
  const oldStation=station+(previousLength-referenceLength)*throughA;
  const throughD=Math.max(0,Math.min(1,(oldStation-803)/(previousLength-803)));
  const straightLength=894.9858174396971;
  const straightStation=oldStation+(straightLength-previousLength)*throughD;
  // The revised lower Omega arc and B hook join the unchanged return straight.
  const throughB=Math.max(0,Math.min(1,(straightStation-290)/110));
  return Math.round((straightStation+(course.length-straightLength)*throughB)/course.length*course.points.length);
}
export function yeonggwangSafety(course){
  if(safetyCache.has(course))return safetyCache.get(course);
  const blocked=createRoadClearance(course);
  const {points,width}=course;
  const sections=[];
  // The aerial sequence shows breaks in the movable wall around the turning pad.
  for(const [from,to,side] of [[.184,.208,-1],[.224,.263,-1],[.278,.313,-1],[.361,.392,1]]){
    const edge=q=>{
      const offset=side*(width/2+2);
      return {x:q.x+q.dz*offset,z:q.z-q.dx*offset,y:0};
    };
    const first=yeonggwangSceneryIndex(course,from),last=yeonggwangSceneryIndex(course,to);
    for(let i=first;i+2<=last;i+=2){
      const a=edge(points[i]),b=edge(points[i+2]);
      const x=(a.x+b.x)/2,z=(a.z+b.z)/2,dx=b.x-a.x,dz=b.z-a.z;
      const span=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
      if(blocked(x,z,.62,span,yaw,0,.66))continue;
      sections.push({a,b,x,z,yaw,span,side,dx:dx/span,dz:dz/span});
    }
  }
  // The event course is marked by cones on the open pad. The permanent
  // steel rails follow the physical road, which also has an unused lane.
  const {A,B,C,D}=yeonggwangLandmarks(course);
  const n=points.length,join=B,rearGrid=yeonggwangRearGridIndex(course);
  const edge=(i,side,extra)=>{
    const q=points[(i+n)%n],offset=side*((q.halfWidth??width/2)+extra);
    return {x:q.x+q.dz*offset,z:q.z-q.dx*offset,y:q.y??0};
  };
  const addMetal=(a,b,side,zone,fromIndex=null,toIndex=null)=>{
    const x=(a.x+b.x)/2,z=(a.z+b.z)/2,dx=b.x-a.x,dz=b.z-a.z;
    const span=Math.hypot(dx,dz);
    if(span<.03)return;
    if(course.pitLane&&[a,b,{x,z}].some(q=>
      nearestPit(course.pitLane,q.x,q.z).distance<course.pitLane.width/2+.45))return;
    sections.push({a,b,x,z,yaw:Math.atan2(dx,dz),span,side,dx:dx/span,dz:dz/span,metal:true,zone,fromIndex,toIndex});
  };
  const sampleRail=(from,to,side,extra,zone)=>{
    for(let i=from;i<to;i+=2){
      const j=Math.min(i+2,to);
      addMetal(edge(i,side,extra(i)),edge(j,side,extra(j)),side,zone,i,j);
    }
  };
  // Keep the S bends through the back row of the grid cone-only.
  // The rails resume at the grid and follow the existing return road.
  const outside=i=>{
    const index=(i+n)%n;
    // Follow the yellow cone line closely from the Omega exit through the footbridge.
    // Preserve the existing outer-road pavement behind the moved guardrail.
    if(index>=B&&index<=C)return .68;
    return yeonggwangOuterExtra(course,index);
  };
  sampleRail(rearGrid,A+n,1,outside,'approach-outer');
  const outline=[[640,960],[636,987],[624,1018],[603,1046],
    [578,1070],[551,1088],[522,1097],[498,1094]].map(yeonggwangPoint);
  const a=edge(A,1,outside(A)),b=edge(join,1,outside(join));
  const curve=new CatmullRomCurve3([a,...outline.map(([x,z])=>({x,z,y:0})),b]
    .map(p=>new Vector3(p.x,p.y,p.z)),false,'centripetal');
  const count=Math.ceil(curve.getLength()/1.8);
  for(let i=0;i<count;i++)addMetal(curve.getPointAt(i/count),curve.getPointAt((i+1)/count),1,'omega-perimeter');
  sampleRail(join,C,1,outside,'return-outer');

  // Keep the Omega pad open, but place the inside rail alongside the blue
  // cone line on the return road. The service entrance beyond C stays open.
  sampleRail(rearGrid,n+A-24,-1,i=>.68+2.4*smooth(n+A-42,n+A-24,i),'approach-inner');
  sampleRail(B,C,-1,()=>.68,'return-inner');
  // Orange/white blocks at the Omega entrance divert traffic off the
  // unused outer roadway. Keep their two ends entirely clear of the timed line.
  const closure=[[613,977],[625,984],[633,985]].map(yeonggwangPoint);
  for(let k=0;k<closure.length-1;k++){
    const [ax,az]=closure[k],[bx,bz]=closure[k+1];
    const count=Math.ceil(Math.hypot(bx-ax,bz-az)/1.6);
    for(let i=0;i<count;i++){
      const p={x:ax+(bx-ax)*i/count,z:az+(bz-az)*i/count,y:0};
      const q={x:ax+(bx-ax)*(i+1)/count,z:az+(bz-az)*(i+1)/count,y:0};
      const x=(p.x+q.x)/2,z=(p.z+q.z)/2,dx=q.x-p.x,dz=q.z-p.z,span=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
      if(blocked(x,z,.6,span,yaw,0,.66))continue;
      sections.push({a:p,b:q,x,z,span,yaw,side:1,dx:dx/span,dz:dz/span,zone:'omega-closure'});
    }
  }
  safetyCache.set(course,sections);
  return sections;
}

export function yeonggwangConePositions(course){
  const pit=course.pitLane;
  const junctions=[pit?.points[0],pit?.merge].filter(Boolean);
  const positions=[], rails=yeonggwangSafety(course).filter(r=>r.metal);
  const n=course.points.length;
  for(let i=5;i<course.points.length;i++){
    const fraction=i/course.points.length;
    if(i%(fraction>.10&&fraction<.469?4:8))continue;
    const index=yeonggwangSceneryIndex(course,fraction)%n;
    const q=course.points[index];
    for(const side of [-1,1]){
      const offset=side*(course.width/2+.35),x=q.x+q.dz*offset,z=q.z-q.dx*offset;
      if(junctions.some(p=>(p.x-x)**2+(p.z-z)**2<5**2))continue;
      if(pit){
        const entrance=nearestPit(pit,x,z,0,pit.speedStart.index+7);
        const outlet=nearestPit(pit,x,z,pit.exit.index,pit.merge.index);
        if(Math.min(entrance.distance,outlet.distance)<=pit.width/2+.22)continue;
      }
      if(fraction>.019&&fraction<.103&&side<0)continue;
      // Remove cones on the same side wherever a physical guardrail
      // replaces the event boundary. Keep the open Omega pad and S bends.
      if(rails.some(r=>{
        if(r.side!==side)return false;
        if(r.fromIndex!==null&&[index,index+n].some(j=>j>=r.fromIndex&&j<=r.toIndex))return true;
        const t=Math.max(0,Math.min(r.span,(x-r.a.x)*r.dx+(z-r.a.z)*r.dz));
        return Math.hypot(x-r.a.x-r.dx*t,z-r.a.z-r.dz*t)<.65;
      }))continue;
      positions.push({x,z,side,index});
    }
  }
  return positions;
}

export function buildYeonggwangScenery({T,group,course,batch,makeBatch,aggregate,surface,lettering}){
  const blocked=createRoadClearance(course);
  const details=[];
  const paved=new T.MeshStandardMaterial({map:aggregate,color:0x898b8b,roughness:.95,side:T.DoubleSide});
  const concrete=new T.MeshStandardMaterial({color:0xc6c6b5,roughness:.96,side:T.DoubleSide});
  const grass=new T.MeshStandardMaterial({color:0x78835d,roughness:1,side:T.DoubleSide});
  function polygon(pixels,y,material,name){
    const points=pixels.map(yeonggwangPoint);
    const indices=T.ShapeUtils.triangulateShape(points.map(([x,z])=>new T.Vector2(x,z)),[]).flat();
    const mesh=surface(T,points.flatMap(([x,z])=>[x,y,z]),indices,
      points.flatMap(([x,z])=>[x/5,z/5]),material);
    mesh.name=name;group.add(mesh);
    return mesh;
  }
  const points=course.pavedApron.points;
  const indices=T.ShapeUtils.triangulateShape(points.map(([x,z])=>new T.Vector2(x,z)),[]).flat();
  const apron=surface(T,points.flatMap(([x,z])=>[x,-.021,z]),indices,
    points.flatMap(([x,z])=>[x/5,z/5]),paved);
  apron.name='2026 event paved apron';group.add(apron);
  const occupied=[];
  // Service-road throat beneath the footbridge and the painted separation island.
  polygon([[109,674],[120,657],[142,642],[153,623],[151,612],[137,627],
    [119,640],[110,644]],-.009,paved,'Bridge service-road junction');
  const gore=[[112,652],[121,650],[129,643],[137,636]];
  for(let i=0;i<gore.length;i++){
    const [u,v]=gore[i],a=yeonggwangPoint([u,v]),b=yeonggwangPoint([u+12-i*2,v+5]);
    const [dx,dz]=[b[0]-a[0],b[1]-a[1]];
    batch.box(0xece9da,(a[0]+b[0])/2,.009,(a[1]+b[1])/2,
      Math.hypot(dx,dz),.011,.09,-Math.atan2(dz,dx));
  }
  // Align the wider aerial view to the event plan using the roundabouts
  // and the utility buildings beside the C crossing.
  const aerialScale=.505;
  function aerialPoint([u,v]){
    const du=u-636.67,dv=v-587;
    return [209.67-.0566*du-1.4026*dv,712.33+1.4026*du-.0566*dv];
  }
  function aerialArea(points,material,name){
    const mesh=polygon(points.map(aerialPoint),-.033,material,name);
    const positions=mesh.geometry.attributes.position;
    for(let i=0;i<positions.count;i++)positions.setY(i,
      yeonggwangElevation(positions.getX(i),positions.getZ(i))+.026);
    mesh.geometry.computeVertexNormals();
  }
  const yard=new T.MeshStandardMaterial({map:aggregate,color:0xa3a59e,roughness:1,side:T.DoubleSide});
  const road=new T.MeshStandardMaterial({map:aggregate,color:0x737777,roughness:.97,side:T.DoubleSide});
  const campus=buildYeonggwangCampus({T,group,course,batch,makeBatch,surface,aggregate,blocked,
    elevation:yeonggwangElevation,road,concrete,grass});
  occupied.push(...campus.occupied);
  details.push(...campus.details);
  aerialArea([[1009,289],[1302,285],[1331,905],[1022,905]],yard,'Industrial yards');
  for(const [outline,color] of [
    [[[161,318],[403,223],[371,280],[313,351],[188,402]],0x657b47],
    [[[323,127],[546,103],[484,206],[419,250],[147,311]],0x8a8a53],
    [[[464,231],[550,156],[708,109],[662,142],[567,187],[501,253]],0x728359],
    [[[512,259],[566,195],[655,176],[601,231],[541,283]],0x969553],
    [[[189,405],[307,354],[270,411],[170,444]],0x7f864b],
    [[[219,288],[357,231],[329,258],[202,312]],0x929052],
  ]){
    const material=new T.MeshStandardMaterial({color,roughness:1,side:T.DoubleSide});
    aerialArea(outline,material,'Farmland parcel');
  }

  function building(position,width,depth,height,angle,wall,roof){
    const [x,z]=yeonggwangPoint(position);
    const yaw=-Math.PI/2+.0404-angle;
    const base=yeonggwangElevation(x,z);
    if(blocked(x,z,width+1,depth+1,yaw,base,base+height))return;
    const cornerRadius=Math.hypot(width,depth)/2;
    occupied.push([x,z,cornerRadius,cornerRadius]);
    const lowest=Math.min(...[-1,1].flatMap(side=>[-1,1].map(end=>yeonggwangElevation(
      x+Math.cos(yaw)*side*width/2+Math.sin(yaw)*end*depth/2,
      z-Math.sin(yaw)*side*width/2+Math.cos(yaw)*end*depth/2))));
    const foundation=Math.max(.12,base-lowest+.18);
    batch.box(0xabaaa0,x,base-foundation/2,z,width,foundation,depth,yaw);
    batch.box(wall,x,base+height/2,z,width,height,depth,yaw);
    batch.box(roof,x,base+height+.15,z,width+.65,.30,depth+.65,yaw);
    const local=(offset,face)=>[x+Math.cos(yaw)*offset+Math.sin(yaw)*face,z-Math.sin(yaw)*offset+Math.cos(yaw)*face];
    const [doorX,doorZ]=local(0,depth/2+.10);
    batch.box(0x83928e,doorX,base+1.19,doorZ,Math.min(width*.32,4.4),2.34,.18,yaw);
    if(width>25){
      batch.box(roof,x,base+height+.59,z,width*.61,.65,depth*.66,yaw);
      batch.box(0xb1babe,x,base+height+.94,z,width*.63,.17,depth*.68,yaw);
    }
    const near=course.points.some(q=>(q.x-x)**2+(q.z-z)**2<130**2);
    if(!near)return;
    for(const side of [-1,1]){
      for(let offset=-width/2+2.6;offset<width/2-1.5;offset+=4.2){
        const face=side*(depth/2+.045),wx=x+Math.cos(yaw)*offset+Math.sin(yaw)*face;
        const wz=z-Math.sin(yaw)*offset+Math.cos(yaw)*face;
        batch.box(0x788789,wx,base+height*.70,wz,2.7,1.08,.13,yaw);
        if(height>6)batch.box(0x8b9899,wx,base+height*.35,wz,2.7,.87,.13,yaw);
      }
    }
  }
  // Blue-roof industrial buildings outside the bounds of the newer site view.
  for(const [u,v,w,d,h,angle,wall,roof] of [
    [1161,806,262,120,9,-.06,0xd1d6d4,0x4e7f91],
    [1177,413,217,124,10,-.02,0xc6ccca,0x376582],
    [1345,808,92,109,8,-.03,0xc5ccc8,0x65797f],
    [1461,409,87,81,8,-.03,0xbcc6c1,0x476c81],
  ])building(aerialPoint([u,v]),w*aerialScale,d*aerialScale,h,angle,wall,roof);

  // The infield utility sheds and pedestrian deck are visible along C.
  for(const [u,v,w,d] of [[199,563,14,5],[201,578,15,4.5],[202,591,11,4.5]]){
    building([u,v],w,d,3.0,-Math.PI/2,0xd7d9d3,0xc2c9c4);
  }
  const [bridgeX,bridgeZ]=yeonggwangPoint([94,619]);
  const [bridgeAX,bridgeAZ]=yeonggwangPoint([27,605]);
  const [bridgeBX,bridgeBZ]=yeonggwangPoint([161,633]);
  const bridgeAngle=Math.atan2(bridgeBX-bridgeAX,bridgeBZ-bridgeAZ);
  const bridgeLength=Math.hypot(bridgeBX-bridgeAX,bridgeBZ-bridgeAZ);
  batch.box(0xc7c3b7,bridgeX,4.67,bridgeZ,5.7,.54,bridgeLength,bridgeAngle);
  batch.box(0x9e5047,bridgeX,5.00,bridgeZ,5.45,.15,bridgeLength,bridgeAngle);
  for(const side of [-1,1]){
    const cross=2.66*side;
    for(const height of [5.32,5.63,5.95]){
      batch.box(0xb0b7b7,bridgeX+Math.cos(bridgeAngle)*cross,height,
        bridgeZ-Math.sin(bridgeAngle)*cross,.055,.055,bridgeLength,bridgeAngle);
    }
    for(let along=-bridgeLength/2+.3;along<bridgeLength/2;along+=2.1){
      const x=bridgeX+Math.cos(bridgeAngle)*cross+Math.sin(bridgeAngle)*along;
      const z=bridgeZ-Math.sin(bridgeAngle)*cross+Math.cos(bridgeAngle)*along;
      batch.box(0x9ca6a6,x,5.52,z,.08,.92,.08,bridgeAngle);
    }
  }
  for(const position of [[62,612],[148,630]]){
    const [x,z]=yeonggwangPoint(position);
    if(blocked(x,z,5.0,1.2,bridgeAngle,0,4.4))continue;
    batch.box(0xc2c1b6,x,2.24,z,5.0,4.5,1.2,bridgeAngle);
    occupied.push([x,z,3,3]);
  }
  polygon([[93,835],[115,838],[124,692],[133,638],[126,613],[103,608],[109,652],[99,696]],
    -.012,road,'Road beneath the red footbridge');

  // The pit complex occupies the paved infield beside the training roundabout.
  const [paddockX,paddockZ]=yeonggwangPoint([228,822]);
  const nearPaddock=new T.Group(),farPaddock=new T.Group();
  farPaddock.visible=false;group.add(nearPaddock,farPaddock);
  const equipment=makeBatch(T,nearPaddock);
  const canopy=new T.CylinderGeometry(.14,Math.SQRT1_2,1,4,1,false,Math.PI/4);
  const wheel=new T.CylinderGeometry(.32,.32,.22,10);
  for(const [u,v,yaw] of [[225,763,.1],[248,782,.1],[263,810,.08],[268,834,.08],
    [268,953,-.17],[245,973,-.17],[166,878,.04],[163,906,.04]]){
    const [x,z]=yeonggwangPoint([u,v]);
    if(blocked(x,z,5.8,5.8,yaw,0,4.2))continue;
    occupied.push([x,z,4,4]);
    batch.box(0xd8dbd6,x,2.43,z,5.5,.20,5.5,yaw);
    batch.unit(canopy,0xf4f3eb,x,3.00,z,5.6,1.02,5.6,yaw);
    for(const across of [-2.52,2.52])for(const along of [-2.52,2.52]){
      const px=x+Math.cos(yaw)*across+Math.sin(yaw)*along;
      const pz=z-Math.sin(yaw)*across+Math.cos(yaw)*along;
      batch.box(0x818d91,px,1.18,pz,.075,2.36,.075,yaw);
    }
    equipment.box(0x555b5c,x-.85,.76,z,1.80,.14,.73,yaw);
    equipment.box(0x586778,x+.87,.36,z+.90,.85,.72,.55,yaw);
    for(let layer=0;layer<3;layer++)equipment.unit(wheel,0x292c2e,x+1.58,.12+layer*.23,z-1.52,1,1,1);
  }
  const cars=[[182,769,.17,0xdadcda],[185,789,.17,0x333b42],[189,810,.17,0xb6b9b6],
    [253,911,1.42,0xdce0dd],[249,924,1.42,0x70818b],[206,963,-.15,0xf3eee4],
    [193,951,-.15,0xcbb28f],[231,702,-.08,0xf2f1e9]];
  for(const [u,v,yaw,color] of cars){
    const [x,z]=yeonggwangPoint([u,v]);
    if(blocked(x,z,2.3,5.1,yaw,0,2.3))continue;
    occupied.push([x,z,2.8,2.8]);
    batch.box(color,x,.57,z,1.81,.69,4.63,yaw);
    batch.box(0x36474f,x,1.12,z,1.61,.48,2.63,yaw);
    batch.box(color,x,1.37,z,1.54,.11,2.49,yaw);
    for(const side of [-1,1])for(const end of [-1,1]){
      const wx=x+Math.cos(yaw)*side*.91+Math.sin(yaw)*end*1.45;
      const wz=z-Math.sin(yaw)*side*.91+Math.cos(yaw)*end*1.45;
      equipment.box(0x292f32,wx,.31,wz,.23,.58,.57,yaw);
    }
  }
  equipment.finish();
  details.push({mesh:nearPaddock,far:farPaddock,x:paddockX,z:paddockZ,radius:110});
  occupied.push([-2,31,72,114],[-98,43,26,103]);

  for(const [i,{x,z,yaw,span,side,dx,dz,metal}] of yeonggwangSafety(course).entries()){
    if(metal){
      const px=x+dz*side*.09,pz=z-dx*side*.09;
      // Two corrugated galvanized beams, their inner face coincident with the collision line.
      for(const y of [.32,.70]){
        batch.box(0x7b858d,px,y,pz,.18,.27,span+.015,yaw,batch.metal);
        batch.box(0xb7c1c8,px-dz*side*.045,y+.095,pz+dx*side*.045,.09,.055,span+.015,yaw,batch.metal);
        batch.box(0x626e77,px-dz*side*.045,y-.095,pz+dx*side*.045,.09,.055,span+.015,yaw,batch.metal);
      }
      batch.box(0x79848a,x+dz*side*.20,.49,z-dx*side*.20,.12,.98,.16,yaw,batch.metal);
      continue;
    }
    const px=x+dz*side*.22,pz=z-dx*side*.22;
    const color=i%5===0?0xf0782a:0xf3eee3;
    batch.box(color,px,.13,pz,.52,.26,span+.025,yaw);
    batch.box(color,px,.40,pz,.35,.29,span+.025,yaw);
    batch.box(0x2d3331,px,.04,pz,.54,.08,span+.025,yaw);
  }
  const skidMaterial=new T.MeshStandardMaterial({color:0x242726,transparent:true,opacity:.25,
    side:T.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  const skidVerts=[],skidUV=[],skidIndices=[];
  // Overlapping practice arcs visible on the open asphalt outside the timed line.
  for(const [u,v,radius,angle] of [[558,1018,8.5,.35],[591,981,7.1,.75],[550,980,10,1.35],
    [499,898,9.8,.18],[468,886,10.2,.48],[478,943,6.7,.83]]){
    const [x,z]=yeonggwangPoint([u,v]);
    for(const spread of [-.51,.51]){
      for(let i=0;i<38;i++){
        const a=angle+i*.102,b=angle+(i+1)*.102,rad=radius+spread;
        const k=skidVerts.length/3;
        const vertices=[[a,rad],[a,rad+.19],[b,rad],[b,rad+.19]]
          .map(([theta,r])=>[x+Math.cos(theta)*r,z+Math.sin(theta)*r]);
        if(!vertices.every(([px,pz])=>course.pavedApron.contains(px,pz)))continue;
        for(const [px,pz] of vertices){skidVerts.push(px,.017,pz);skidUV.push(0,0);}
        skidIndices.push(k,k+2,k+1,k+1,k+2,k+3);
      }
    }
  }
  const skids=surface(T,skidVerts,skidIndices,skidUV,skidMaterial);
  skids.name='Yeonggwang skid-pad tire arcs';group.add(skids);

  addCones(T,group,yeonggwangConePositions(course));
  const q=course.points[0],yaw=Math.atan2(q.dx,q.dz),half=course.width/2+1.12;
  const arch=[[-half,0],[-half,2.9],[-half+.28,3.63],[-half+.95,4.05],
    [half-.95,4.05],[half-.28,3.63],[half,2.9],[half,0]];
  for(let i=1;i<arch.length;i++){
    const [a,ay]=arch[i-1],[b,by]=arch[i];
    batch.tube(i===1||i===7?0x2446a0:0x46a9a4,
      q.x+q.dz*a,ay,q.z-q.dx*a,q.x+q.dz*b,by,q.z-q.dx*b,.34,batch.matte);
  }
  const sign=new T.Mesh(new T.PlaneGeometry(half*2-1.6,.52),
    lettering(T,'2026 SMART E-MOBILITY',{width:640,height:72,background:'#174985',accent:'#a9cf6f'}));
  sign.position.set(q.x-q.dx*.35,4.07,q.z-q.dz*.35);sign.rotation.y=yaw+Math.PI;group.add(sign);
  for(let i=0;i<6;i++){
    const [x,z]=yeonggwangPoint([155+i*14,558+i*.9]);
    if(blocked(x,z,1.1,1.1,0,0,4.2))continue;
    batch.box(0xbfc7c8,x,2.09,z,.055,4.18,.055);
    batch.box(i%2?0xe8eded:0x2b64a2,x+.34,3.61,z,.66,1.08,.045);
  }
  return {apron,occupied,details};
}

const slopes=[
  [-235,-58,103,156,28],[-221,118,94,116,22],[-98,-221,126,106,23],
  [40,-308,125,130,31],[207,-236,135,150,26],[308,-30,105,220,19],
  [22,470,142,84,43],[161,440,126,89,46],[283,394,104,114,36],
];
const smooth=(low,high,value)=>{
  const t=Math.max(0,Math.min(1,(value-low)/(high-low)));
  return t*t*(3-2*t);
};

export function yeonggwangElevation(x,z){
  const outside=Math.max(-174-x,x-124,-116-z,z-330);
  const blend=smooth(0,43,outside);
  if(!blend)return -.06;
  let hill=0;
  for(const [cx,cz,width,depth,height] of slopes){
    const spread=((x-cx)/width)**2+((z-cz)/depth)**2;
    hill=Math.max(hill,height*Math.exp(-spread*2.4));
  }
  // The campus yard and the fields beside the drainage channel sit on level terraces.
  const campus=smooth(-290,-247,x)*(1-smooth(-100,-78,x))*smooth(-46,-12,z)*(1-smooth(180,225,z));
  const fields=smooth(106,147,x)*(1-smooth(295,355,x))*smooth(-333,-293,z)*(1-smooth(113,151,z));
  return -.06+blend*(1-Math.max(campus,fields))*(hill+(Math.sin(x*.039+z*.023)+Math.cos(z*.039-x*.017))*1.4);
}

export function yeonggwangWoodland(x,z){
  if(Math.abs(x)>518||Math.abs(z)>518)return false;
  const forestSide=x<-153&&(z<-16||x<-240)||x<-92&&z<-101;
  const scatteredTrees=z<-48&&(Math.sin(z*.11+x*.04)>.57);
  return forestSide||scatteredTrees;
}
