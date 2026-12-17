// The traced coordinates use the 1200 × 834 view of the supplied satellite image.
// Register the bridge crossing, infield and eastern turning pad to the existing site.
import {createRoadClearance} from './structure-clearance.js';
import {yeonggwangPoint} from './tracks/yeonggwang.js?v=47';

const registered=([east,south])=>yeonggwangPoint([
  1.070258*east-.261343*south-440.113,
  .070478*east+.981864*south+408.934,
]);

const researchFootprints=[
  {name:'North research building',height:7.4,roof:0xd7dcd8,outline:[[381,323],[414,318],[426,297],[404,280],[418,263],[488,318],[460,350],[381,352]]},
  {name:'Engineering laboratory',height:7.0,roof:0xc0c7c3,outline:[[183,489],[311,342],[354,377],[319,425],[301,411],[211,509]]},
  {name:'Test and development building',height:6.4,roof:0xc5c6b8,outline:[[218,494],[305,497],[338,486],[346,476],[340,455],[422,404],[464,437],[350,513],[315,529],[219,529]]},
  {name:'West test workshops',height:7.2,roof:0x778784,outline:[[58,626],[88,637],[218,523],[180,487],[155,508],[179,534],[97,596],[80,584]]},
  {name:'Regional research center',height:8.2,roof:0xd7d9d3,outline:[[212,590],[239,551],[410,555],[422,601],[352,611],[286,607],[245,633],[215,617]]},
];

const trainingPads=[
  [[676,355],[715,321],[738,325],[741,362],[728,382],[686,378]],
  [[744,309],[765,295],[785,307],[797,355],[790,409],[770,431],[749,412]],
  [[670,382],[700,394],[711,414],[701,428],[663,426],[656,409]],
  [[652,464],[668,449],[698,465],[707,507],[669,521],[647,501]],
  [[724,478],[753,466],[786,489],[809,510],[800,528],[742,526]],
  [[797,525],[820,515],[844,547],[841,574],[814,598],[791,590],[817,566],[818,549]],
];

export function buildYeonggwangCampus({T,group,course,batch,makeBatch,surface,aggregate,blocked,elevation,road,concrete,grass}){
  const occupied=[],details=[];
  const tree=new T.IcosahedronGeometry(1,1);
  const lot=new T.MeshStandardMaterial({map:aggregate,color:0x929493,roughness:.96,side:T.DoubleSide});
  const wall=new T.MeshStandardMaterial({color:0xd2d5cf,roughness:.88,side:T.DoubleSide});
  const colors=new Map();
  const roofFor=color=>{
    if(!colors.has(color))colors.set(color,new T.MeshStandardMaterial({color,roughness:.92,side:T.DoubleSide}));
    return colors.get(color);
  };
  const markings=new T.Group(),hidden=new T.Group();
  hidden.visible=false;
  group.add(markings,hidden);
  const parking=makeBatch(T,markings);
  const clearGround=(x,z,lift)=>{
    if(blocked(x,z,.12,.12,0,-.1,.12)||course.pavedApron.contains(x,z))return -.037;
    return elevation(x,z)+lift;
  };
  const pit=course.pitLane;
  // Preserve the original paved approach from the track split through the limit line.
  const pitApproach=pit&&createRoadClearance({points:[],pitLane:{
    points:pit.points.slice(0,pit.entry.index+4),width:pit.width+12,
  }});
  const overlapsFootprint=(points,check)=>{
    const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
    const left=Math.min(...xs),right=Math.max(...xs),near=Math.min(...zs),far=Math.max(...zs);
    return check((left+right)/2,(near+far)/2,right-left,far-near,0,-.1,.2);
  };
  function area(name,outline,material,lift=.027){
    const points=outline.map(registered),positions=[],uv=[],indices=[];
    const split=(a,b,c)=>{
      if(Math.max(Math.hypot(a[0]-b[0],a[1]-b[1]),Math.hypot(b[0]-c[0],b[1]-c[1]),
        Math.hypot(c[0]-a[0],c[1]-a[1]))>12){
        const mid=(p,q)=>[(p[0]+q[0])/2,(p[1]+q[1])/2];
        const ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);
        split(a,ab,ca);split(ab,b,bc);split(ca,bc,c);split(ab,bc,ca);
        return;
      }
      const triangle=[a,b,c];
      if(pitApproach&&overlapsFootprint(triangle,pitApproach))return;
      const i=positions.length/3,overlap=overlapsFootprint(triangle,blocked);
      for(const [x,z] of triangle){
        positions.push(x,overlap?Math.min(-.037,clearGround(x,z,lift)):clearGround(x,z,lift),z);
        uv.push(x/6,z/6);
      }
      indices.push(i,i+1,i+2);
    };
    for(const [a,b,c] of T.ShapeUtils.triangulateShape(points.map(([x,z])=>new T.Vector2(x,z)),[])){
      split(points[a],points[b],points[c]);
    }
    const mesh=surface(T,positions,indices,uv,material);
    mesh.name=name;group.add(mesh);
  }
  function lane(name,center,width,material=road,lift=.035){
    const points=center.map(registered);
    // Smooth the traced curves while retaining the visible entry and exit positions.
    const curve=new T.CatmullRomCurve3(points.map(([x,z])=>new T.Vector3(x,0,z)));
    const count=Math.max(2,Math.ceil(curve.getLength()/3.2));
    const sections=Array.from({length:count+1},(_,i)=>{
      const p=curve.getPointAt(i/count),dir=curve.getTangentAt(i/count);
      return [-1,1].map(side=>[p.x+side*dir.z*width/2,p.z-side*dir.x*width/2]);
    });
    const overlaps=sections.slice(1).map((section,i)=>overlapsFootprint(sections[i].concat(section),blocked));
    const positions=[],uv=[],indices=[];
    for(const [i,section] of sections.entries()){
      for(const [x,z] of section){
        const height=clearGround(x,z,lift);
        positions.push(x,overlaps[i-1]||overlaps[i]?Math.min(-.037,height):height,z);
        uv.push(x/6,z/6);
      }
      const k=i*2;
      if(i<count)indices.push(k,k+2,k+1,k+1,k+2,k+3);
    }
    const mesh=surface(T,positions,indices,uv,material);
    mesh.name=name;group.add(mesh);
  }
  function roundabout(name,center,radius,width){
    const rim=Array.from({length:25},(_,i)=>[center[0]+Math.cos(i*Math.PI/12)*radius,center[1]+Math.sin(i*Math.PI/12)*radius]);
    lane(name,rim,width);
    area(name+' island',rim.slice(0,-1).map(([x,y])=>[center[0]+(x-center[0])*.63,center[1]+(y-center[1])*.63]),grass,.053);
    const [x,z]=registered(center);
    occupied.push([x,z,radius*.29,radius*.29]);
  }

  area('West research and parking campus',[[45,645],[379,241],[486,280],[508,398],[488,655],[431,673]],lot);
  area('Paddock and test court',[[648,358],[725,294],[802,316],[812,458],[845,529],[830,588],[713,587],[657,529],[633,441]],lot);
  area('Eastern vehicle proving ground',[[796,125],[862,128],[998,280],[1101,417],[1100,476],[1074,533],
    [1038,568],[948,584],[839,577],[812,514],[786,444],[807,343],[809,238]],lot,.030);
  for(const [i,outline] of trainingPads.entries())area('Concrete training pad '+(i+1),outline,concrete,.044);
  lane('Research campus approach',[[462,689],[469,631],[471,541],[477,414],[479,378],[460,358],[421,359]],6.9);
  lane('Western central straight',[[583,616],[562,589],[560,492],[563,410],[566,307],[567,236],[563,193],[545,173],[514,176]],6.3);
  lane('Eastern central straight',[[600,597],[601,548],[603,450],[604,367],[607,286],[611,240],[608,224],[597,228],[586,255]],5.0);
  lane('Link from footbridge to the test court',[[737,211],[755,222],[765,243],[740,267],[704,280],[673,286]],6.4);
  lane('Infield test loop',[[764,247],[736,278],[691,297],[661,332],[645,383],[638,456],[647,524],
    [681,563],[740,589],[808,590],[844,565],[841,532],[815,481]],6.3);
  lane('Southern proving-ground access',[[552,654],[596,661],[722,659],[868,651],[1000,651],[1063,643],[1090,630]],8.0);
  lane('Jeongicharo frontage',[[6,679],[160,688],[349,690],[547,700],[743,705],[946,710],[1192,727]],12.0);
  const water=new T.MeshStandardMaterial({color:0x465d56,roughness:.68,side:T.DoubleSide});
  lane('Drainage channel',[[1209,710],[1200,606],[1190,447],[1181,349],[1144,263],
    [1061,170],[967,42]],6.5,water,.016);

  roundabout('North bridge roundabout',[781,226],16,4.2);
  roundabout('Infield testing roundabout',[722,437],25,5.2);
  roundabout('Southwest roundabout',[586,614],19,5.0);
  roundabout('Southeast roundabout',[1060,629],18,5.0);

  for(const {name,height,roof,outline} of researchFootprints){
    const points=outline.map(registered);
    const x=points.reduce((sum,p)=>sum+p[0],0)/points.length;
    const z=points.reduce((sum,p)=>sum+p[1],0)/points.length;
    const width=2*Math.max(...points.map(p=>Math.abs(p[0]-x)));
    const depth=2*Math.max(...points.map(p=>Math.abs(p[1]-z)));
    const bottom=Math.min(...points.map(([px,pz])=>elevation(px,pz)))-.25;
    const top=Math.max(...points.map(([px,pz])=>elevation(px,pz)))+height;
    if(blocked(x,z,width,depth,0,bottom,top+.4))continue;
    occupied.push([x,z,width/2+2,depth/2+2]);
    const uv=points.flatMap(([px,pz])=>[px/6,pz/6]);
    const triangles=T.ShapeUtils.triangulateShape(points.map(([px,pz])=>new T.Vector2(px,pz)),[]).flat();
    const deck=surface(T,points.flatMap(([px,pz])=>[px,top,pz]),triangles,uv,roofFor(roof));
    deck.name=name+' roof';group.add(deck);
    const positions=[],wallUv=[],indices=[];
    for(let i=0;i<points.length;i++){
      const [ax,az]=points[i],[bx,bz]=points[(i+1)%points.length];
      const k=positions.length/3,length=Math.hypot(bx-ax,bz-az),yaw=Math.atan2(bx-ax,bz-az);
      positions.push(ax,bottom,az,bx,bottom,bz,ax,top,az,bx,top,bz);
      wallUv.push(0,0,1,0,0,1,1,1);indices.push(k,k+1,k+2,k+1,k+3,k+2);
      for(let offset=3.25;offset<length-2;offset+=4.6){
        const u=offset/length,px=ax+(bx-ax)*u,pz=az+(bz-az)*u;
        for(const dy of [2.25,4.75])parking.box(0x607982,px,top-dy,pz,.14,.94,2.55,yaw);
      }
    }
    const facade=surface(T,positions,indices,wallUv,wall);facade.name=name+' walls';group.add(facade);
  }

  const carColors=[0xe3e3de,0x415057,0xa0abae,0xc9c9bb,0x42514e];
  for(const [start,end,amount] of [
    [[244,642],[415,657],16],[[227,539],[313,539],8],[[354,516],[444,521],9],
    [[352,546],[446,547],8],[[429,380],[471,385],5],[[742,553],[792,551],5],
  ]){
    const [ax,az]=registered(start),[bx,bz]=registered(end),span=Math.hypot(bx-ax,bz-az);
    const yaw=Math.atan2(az-bz,bx-ax);
    for(let i=0;i<amount;i++){
      const u=(i+.5)/amount,x=ax+u*(bx-ax),z=az+u*(bz-az);
      if(blocked(x,z,2.8,5.2,yaw,0,1.55))continue;
      const y=elevation(x,z);
      const lineX=x+Math.cos(yaw)*span/(2*amount),lineZ=z-Math.sin(yaw)*span/(2*amount);
      parking.box(0xe2e1cd,lineX,y+.055,lineZ,.085,.012,4.7,yaw);
      if(i%5===2)continue;
      batch.box(carColors[i%carColors.length],x,y+.64,z,1.79,.64,4.46,yaw);
      batch.box(0x3a4c55,x,y+1.12,z,1.53,.43,2.55,yaw);
      batch.box(carColors[i%carColors.length],x,y+1.36,z,1.54,.10,2.39,yaw);
    }
  }
  for(const line of [[[58,668],[444,684],23],[[598,674],[1036,674],19],[[1169,427],[1192,652],9]]){
    const [a,b,n]=line;
    for(let i=0;i<n;i++){
      const frac=(i+.5)/n,[x,z]=registered(a.map((v,j)=>v+frac*(b[j]-v)));
      if(blocked(x,z,3.4,3.4,0,0,5))continue;
      const y=elevation(x,z);
      occupied.push([x,z,2.0,2.0]);
      batch.box(0x776a54,x,y+1.32,z,.17,2.65,.17);
      batch.unit(tree,treeColors[i%3],x,y+3.18,z,1.48,1.66,1.38,i*.52);
    }
  }

  parking.finish();
  const [x,z]=registered([380,450]);
  details.push({mesh:markings,far:hidden,x,z,radius:185});
  return {occupied,details};
}
const treeColors=[0x557548,0x617e48,0x45663c];
