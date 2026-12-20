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
  let garageNumber=0;
  const facadeMaterial=new T.MeshStandardMaterial({map:aggregate,roughness:.91});
  const glazingMaterial=new T.MeshStandardMaterial({roughness:.22,metalness:.45});
  const wheel=new T.CylinderGeometry(.32,.32,.22,10);
  for(const [u,v,yaw] of [[225,763,.1],[248,782,.1],[263,810,.08],[268,834,.08],
    [268,953,-.17],[245,973,-.17],[166,878,.04],[163,906,.04]]){
    const [x,z]=yeonggwangPoint([u,v]);
    if(blocked(x,z,5.8,5.8,yaw,0,4.2))continue;
    occupied.push([x,z,4,4]);
    garageNumber++;
    const part=(color,a,y,b,w,h,d,material)=>batch.box(color,x+Math.cos(yaw)*a+Math.sin(yaw)*b,y,z-Math.sin(yaw)*a+Math.cos(yaw)*b,w,h,d,yaw,material);
    // Replace temporary white tents with permanent numbered, unbranded garage bays.
    part(0xc7c6bf,0,3,0,5.5,6,5.5,facadeMaterial);
    part(0x747a7b,0,.16,0,5.6,.32,5.6);
    part(0x192731,0,1.5,2.77,4.65,2.8,.08);
    for(let slat=0;slat<13;slat++)part(slat%3?0x858b8c:0x7c8385,0,.2+slat*.20,2.84,4.55,.16,.08,batch.metal);
    for(const a of [-2.48,2.48])part(0x263641,a,1.55,2.85,.16,3.1,.18);
    part(0x963344,0,3.22,2.83,5.5,.16,.14);
    part(0x15252c,0,4.65,2.78,5.15,1.8,.1);
    for(let window=0;window<4;window++){
      const a=-1.92+window*1.28;
      part(window%2?0x526872:0x405764,a,4.65,2.85,1.17,1.58,.07,glazingMaterial);
      part(0xa7acad,a-.62,4.65,2.96,.055,1.8,.15,batch.metal);
      part(0x71818a,a,5.25,2.9,1.12,.045,.02);
    }
    for(const y of [3.78,5.52])part(0xa4aaac,0,y,2.96,5.25,.08,.22,batch.metal);
    part(0x7e878b,0,3.72,3.02,5.35,.09,.45,batch.metal);
    part(0x243541,0,6.12,0,5.75,.24,5.75);
    part(0xcbd3d8,0,3,3.05,5.6,.12,.5);
    // Construction-scale details: panel joints, rainwater goods, coping and service access.
    for(const side of [-1,1]){
      for(let along=-2;along<=2;along+=1)part(0x939b9b,side*2.76,3.1,along,.025,5.5,.025);
      for(const y of [1.9,3.8])part(0x9ca2a1,side*2.76,y,0,.025,.035,5.4);
      part(0x657078,side*2.64,2.9,2.97,.085,5.8,.09,batch.metal);
      part(0xbfc3c2,side*2.73,6.30,0,.13,.16,5.6,batch.metal);
    }
    part(0x929c9f,0,6.24,2.84,5.6,.16,.22,batch.metal);
    part(0x39454c,2.79,1.2,-1.5,.06,2.2,.92);
    part(0xc4cbcd,2.84,1.15,-1.18,.05,.18,.04,batch.metal);
    part(0x454f55,0,2.78,3.02,.75,.12,.18);
    part(0xe3dfcb,0,2.75,3.13,.59,.045,.05);
    part(0x9da5a6,-1.2,6.48,-.8,1.2,.55,1);
    for(let vent=0;vent<7;vent++)part(0x56636a,-1.2,6.3+vent*.055,-.285,1.04,.025,.025);
    const plate=new T.Mesh(new T.PlaneGeometry(3.8,.55),lettering(T,'GARAGE '+String(garageNumber).padStart(2,'0'),{width:512,height:80,background:'#152530',accent:'#e63b51'}));
    plate.position.set(x+Math.sin(yaw)*2.94,3.7,z+Math.cos(yaw)*2.94);plate.rotation.y=yaw;group.add(plate);
    if(garageNumber===1){
      part(0xc4cbd0,0,8,0,3.5,3.6,3.5);
      for(const face of [-1,1])part(0x234454,0,8.5,face*1.79,3.25,1.8,.08);
      part(0x263642,0,10,0,4.1,.25,4.1);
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
  // Distant urban circuit backdrop: the timed road remains untouched; only the horizon is dressed.
  const skyline=[[-145,-58,16,8,18],[-123,-49,22,10,25],[-97,-43,13,7,14],[-70,-38,26,9,31],
    [82,-44,18,8,21],[108,-51,25,10,28],[140,-46,15,8,17],[168,-63,30,12,34]];
  const facadeColors=[0xb8b2a7,0xc6c0b7,0xa59f96,0xd0c9bd,0x9eaaa8];
  for(const [x,z,w,d,h] of skyline){
    const base=yeonggwangElevation(x,z);
    if(blocked(x,z,w,d,0,base,base+h))continue;
    batch.box(facadeColors[Math.abs(Math.round(x))%facadeColors.length],x,base+h/2,z,w,h,d);
    batch.box(0x6e7477,x,base+h+.12,z,w+.24,.24,d+.24);
    for(let floor=0;floor<Math.floor(h/3);floor++)for(let bay=0;bay<Math.max(2,Math.floor(w/4));bay++){
      const wx=x-w/2+1.2+bay*3.5;
      batch.box(floor%3===0?0x263e4c:0x53646a,wx,base+1.15+floor*3,z-d/2-.035,.75,1.25,.04);
    }
  }
  // Green hillside layers behind the temporary grandstand soften the building silhouette.
  for(const [x,z,scale] of [[-170,-105,1.25],[-105,-118,1.05],[-35,-128,.8],[70,-120,1.15],[155,-132,1.35]]){
    const hill=new T.Mesh(new T.SphereGeometry(1,18,8),new T.MeshStandardMaterial({color:0x63765f,roughness:1}));
    hill.position.set(x,yeonggwangElevation(x,z)+scale*2.1,z);hill.scale.set(32*scale,9*scale,18*scale);group.add(hill);
    details.push({mesh:hill,far:hill,x,z,radius:260});
  }
  // Street lamps and overhead utility lines make the venue read as a real city circuit.
  for(let i=0;i<14;i++){
    const x=-155+i*24,z=-31-(i%3)*4,base=yeonggwangElevation(x,z);
    if(blocked(x,z,.7,.7,0,base,base+8))continue;
    batch.tube(0x4d5960,x,base+3.2,z,x,base+6.4,z,.055,batch.metal);
    batch.tube(0x4d5960,x,base+6.4,z,x+1.3,base+6.4,z,.04,batch.metal);
    batch.box(0xe7d6a4,x+.85,base+6.35,z,.34,.10,.10);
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
  // Formula-style venue dressing only. Road samples, gates, rails and physics remain unchanged.
  const center=course.points.reduce((v,p)=>({x:v.x+p.x/course.points.length,z:v.z+p.z/course.points.length}),{x:0,z:0});
  for(let station=0;station<12;station++){
    const p=course.points[Math.floor((station+.25)*course.points.length/12)];
    const side=(p.x-center.x)*p.dz-(p.z-center.z)*p.dx>=0?1:-1;
    const yaw=Math.atan2(p.dx,p.dz),across=(p.halfWidth??course.width/2)+22;
    const x=p.x+p.dz*side*across,z=p.z-p.dx*side*across;
    const base=yeonggwangElevation(x,z);
    if(blocked(x,z,13,28,yaw,base,base+10)||occupied.some(([ox,oz,rx,rz])=>Math.hypot(x-ox,z-oz)<Math.max(rx,rz)+17))continue;
    occupied.push([x,z,17,17]);
    const place=(color,a,h,b,w,height,depth)=>batch.box(color,x+p.dz*a+p.dx*b,base+h,z-p.dx*a+p.dz*b,w,height,depth,yaw);
    if(station%3!==0){
      // Tiered seats, cantilever roof and open support columns, facing the track.
      for(let tier=0;tier<7;tier++){
        place(0x89959a,side*tier*1.05,.35+tier*.62,0,1.1,.35,26);
        for(let seat=0;seat<24;seat++){
          if((seat+tier*7+station)%13===0)continue;
          const color=[0xb83242,0x2d7097,0xe6c257,0xd7d7d1,0x476f52][(seat*3+tier+station)%5];
          place(color,side*tier*1.05,.90+tier*.62,-11.5+seat,.46,.53,.44);
          place(0xd1aa87,side*tier*1.05,1.27+tier*.62,-11.5+seat,.27,.27,.25);
        }
      }
      for(const b of [-12,0,12])place(0x394954,side*6,3.7,b,.2,7.4,.2);
      place(station%2?0x364957:0xb83342,side*2.5,8.1,0,11,.22,28);
      place(0xe3e5e0,side*2.5,7.84,-13.9,11,.17,.12);
      for(const b of [-12,12])place(0x9ba7aa,-side*6,1.45,b,.10,2.9,.10);
      // A raised race-video board anchors each spectator cluster from a distance.
      const screen=new T.Mesh(new T.PlaneGeometry(5.8,3.3),lettering(T,'SCUD  LIVE  /  05',
        {width:512,height:256,background:'#172330',accent:'#bf3346'}));
      screen.position.set(x+p.dz*side*8,base+9.8,z-p.dx*side*8);
      screen.rotation.y=yaw-side*Math.PI/2;group.add(screen);
      for(const b of [-2.4,2.4])place(0x56646a,side*8,5.1,b,.16,10.2,.16);
    }else{
      // Hospitality / team suites with dark glazing and a continuous red fascia.
      place(0xbcc4cb,0,2.6,0,9,5.2,23);
      place(0x293e4d,-side*4.55,3.6,0,.06,1.8,21);
      place(0xaf293c,-side*4.6,2.3,0,.08,.35,23);
      place(0x253542,0,5.35,0,10,.22,24);
      for(let bay=-9;bay<=9;bay+=3)place(0x586874,-side*4.56,1,bay,.08,1.8,2.5);
    }
    const ad=new T.Mesh(new T.PlaneGeometry(18,1.2),lettering(T,'SCUD  /  RACING EXPERIENCE',{width:1024,height:96,background:'#172630',accent:'#e2354d'}));
    ad.position.set(x-p.dz*side*7,base+1.5,z+p.dx*side*7);ad.rotation.y=yaw-side*Math.PI/2;group.add(ad);
    for(const b of [-12,12]){
      place(0x65727c,-side*7,5,b,.14,10,.14);
      place(0xd4dce0,-side*7,10,b,1.5,.35,.5);
    }
  }
  // Track operations fill the open infield without introducing another team identity.
  const openSites=[[-34,48,1.0],[-58,74,-.2],[72,62,.35],[91,102,-.15],[38,-36,.1]];
  let postNo=0;
  for(const [u,v,yaw] of openSites){
    const [x,z]=yeonggwangPoint([u+636,v+610]),base=yeonggwangElevation(x,z);
    if(blocked(x,z,9,11,yaw,base,base+4))continue;
    occupied.push([x,z,7,8]);postNo++;
    const local=(a,b)=>[x+Math.cos(yaw)*a+Math.sin(yaw)*b,z-Math.sin(yaw)*a+Math.cos(yaw)*b];
    const add=(color,a,y,b,w,h,d,mat)=>{const [px,pz]=local(a,b);return batch.box(color,px,base+y,pz,w,h,d,yaw,mat);};
    // Low service shed with roof overhang, roll-up door and side ventilation.
    add(0xb8b8ae,0,1.4,0,8,2.8,6,facadeMaterial);add(0x333f46,0,.95,3.05,3.2,1.75,.09,glazingMaterial);
    add(0x9d343f,0,2.92,0,8,.18,6,batch.metal);add(0x5d696f,0,3.1,0,8,.16,6,batch.metal);
    add(0x283640,0,1.1,3.12,2.2,2.05,.12,batch.metal);
    for(const b of [-2.3,-1.3,-.3,.7,1.7])add(0xc2c8c7,0,1.15,b,.045,1.9,.03,batch.metal);
    const shedPlate=new T.Mesh(new T.PlaneGeometry(2.7,.4),lettering(T,'SERVICE '+String(postNo).padStart(2,'0'),{width:512,height:64,background:'#263842',accent:'#e13b4e'}));
    const [sx,sz]=local(0,3.14);shedPlate.position.set(sx,base+2.35,sz);shedPlate.rotation.y=yaw;group.add(shedPlate);
    // Marshal post, stacked tyre protection and a small event flag.
    add(0x69777c,-4,1.1,0,.12,2.2,.12,batch.metal);add(0xd7d9d4,-4,2.25,0,.7,.55,.08);
    for(let i=0;i<5;i++)add(0x22262a,3.9,.34+i*.27,2.3,.68,.22,.68);
    add(0xe3d8bf,3.9,2.35,2.3,.06,2.1,.06,batch.metal);
    add(0xe33b4d,3.9,3.1,2.3,1.15,.62,.035);
    add(0xf3eee0,3.9,3.1,1.9,.72,.62,.035);
    for(const b of [-3.5,3.5]){add(0x7d8a91,b,.9,-2.8,.09,1.8,.09,batch.metal);add(0xb9c0c2,b,1.75,-2.8,7.2,.08,.08,batch.metal);}
  }
  // Small original paddock offices and support halls fill the open perimeter.
  // Each footprint is checked against the road and existing venue structures.
  const venueCenter=course.points.reduce((v,p)=>({x:v.x+p.x/course.points.length,z:v.z+p.z/course.points.length}),{x:0,z:0});
  for(let i=0;i<18;i++){
    const p=course.points[Math.floor((i+.35)*course.points.length/18)];
    const side=(p.x-venueCenter.x)*p.dz-(p.z-venueCenter.z)*p.dx>=0?1:-1;
    const yaw=Math.atan2(p.dx,p.dz),distance=(p.halfWidth??course.width/2)+52+(i%3)*8;
    const x=p.x+p.dz*side*distance,z=p.z-p.dx*side*distance;
    const base=yeonggwangElevation(x,z),w=i%3===0?18:12,d=i%3===0?12:9,h=i%4===0?8:5.5;
    if(blocked(x,z,w+4,d+4,yaw,base,base+h+1)||occupied.some(([ox,oz,rx,rz])=>Math.hypot(x-ox,z-oz)<Math.max(rx,rz)+20))continue;
    occupied.push([x,z,Math.hypot(w,d)/2+2,Math.hypot(w,d)/2+2]);
    const local=(a,b,y,color,ww,hh,dd)=>batch.box(color,x+Math.cos(yaw)*a+Math.sin(yaw)*b,base+y,z-Math.sin(yaw)*a+Math.cos(yaw)*b,ww,hh,dd,yaw);
    local(0,0,h/2,0xc3c9c7,w,h,d);
    local(0,0,h+.18,0x34444e,w+.9,.36,d+.9);
    local(0,d/2+.07,h*.42,0x243b48,w*.82,h*.56,.12);
    for(let col=1;col<5;col++)local(-w/2+w*col/5,d/2+.16,h*.42,0xa7b5b9,.09,h*.6,.12);
    local(0,d/2+.23,h*.76,0xb73547,w*.86,.16,.22);
    for(const a of [-w/2+.65,w/2-.65])local(a,d/2+.48,h/2,0x5b6d75,.13,h,.13);
    local(0,-d/2-.2,h*.38,0x697c83,w*.58,h*.37,.14);
    if(i%3===0){
      local(-w*.24,0,h+1.02,0x3b4f57,2.2,1.75,2.2);
      local(-w*.24,0,h+2.0,0xa7b2b3,2.55,.18,2.55);
    }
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
  // Keep the track clear, but fill the outer hills with overlapping woodland bands.
  const forestSide=x<-153&&(z<-16||x<-240)||x<-92&&z<-101;
  const valley=(z<-48||x>150)&&Math.sin(z*.047+x*.031)>.18;
  const ridge=Math.sin(x*.021-z*.017)>.42&&Math.abs(x)>175;
  return forestSide||valley||ridge;
}
