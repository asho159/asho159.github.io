// Signed distances refer to the game's existing control line. FIA drawings
// establish the order and placement on the GP routes, not survey coordinates.
const LAYOUTS={
  track01:{side:1,width:7.5,limit:40,path:[[-46,4],[-32,7],[-19,10],[21,10],[42,4]],lines:[-38,-23,0,25,31,42],box:11},
  track02:{side:-1,width:7.5,limit:40,path:[[-49,4],[-32,7],[-18,10],[29,10],[50,4]],lines:[-40,-22,0,30,37,50],box:13},
  track03:{side:-1,width:10,limit:80,path:[[-321,5.7],[-238,10],[-143,13],[-87,12.3],[68,12.8],[141,16],[214,16],[305,12],[424,6]],lines:[-295,-121,0,115,156,424],box:35,start:68},
  track04:{side:-1,width:9,limit:80,path:[[-233,6.2],[-188,10],[-132,13],[-55,12.5],[70,12.5],[105,12.8],
    [138,0,-11,131,7.1],[164,0,-34,147,6.7],[202,0,-61,148,5.0],[252,0,-84,132,2.8],
    [343,0,-104,110,.1],[389,0,-118,95,-1.0],[416,4.8]],lines:[-215,-117,0,85,106,416],box:32,start:49},
  'track05-canal-loop':{side:1,width:7.5,limit:40,path:[[-23,4.9],[-13,8],[-3,11],[63,11],[99,5.1]],
    lines:[-17,-5,0,66,79,99],box:28},
};

export function createPitLane(T,course){
  const layout=course.pitLayout??LAYOUTS[course.trackId];
  if(!layout)return null;
  const {side,garageSide=side,width,limit,path,lines}=layout;
  const n=course.points.length;
  const index=m=>Math.round(m/course.length*n);
  const mainAt=m=>course.points[(index(m)+n)%n];
  const controls=path.map(([m,offset,x,z,y])=>{
    const p=mainAt(m);
    if(layout.sharedApron&&course.environmentType==='monaco'){
      // The painted apron follows the right-hand side of the public road.
      const [from,to]=layout.sharedApron;
      if(m>=from&&m<=to){
        const q=nearestPit({points:course.points},x,z);
        const t=Math.min(1,(m-from)/25,(to-m)/20);
        const outer=Math.min(3.5,(course.points[Math.round(q.index)].halfWidth??4.5)-1.05);
        const blend=t*t*(3-2*t);
        return new T.Vector3(x+(q.x-q.dz*outer-x)*blend,q.y,z+(q.z+q.dx*outer-z)*blend);
      }
      if(m===lines[5])return new T.Vector3(p.x-p.dz*.46,p.y,p.z+p.dx*.46);
    }
    return new T.Vector3(x??p.x+p.dz*side*offset,y??p.y??0,z??p.z-p.dx*side*offset);
  });
  const curve=new T.CatmullRomCurve3(controls);
  const length=curve.getLength();
  const count=Math.ceil(length/1.25);
  const points=Array.from({length:count+1},(_,i)=>{
    const {x,y,z}=curve.getPointAt(i/count);
    const {x:dx,z:dz}=curve.getTangentAt(i/count).setY(0).normalize();
    return {x,y,z,dx,dz,index:i};
  });
  function at(m){
    const next=path.findIndex(([distance])=>distance>=m);
    if(next<=0)return next===0?points[0]:points.at(-1);
    const from=path[next-1][0],to=path[next][0];
    const p=curve.getPoint((next-1+(m-from)/(to-from))/(path.length-1));
    return points[Math.round(nearestPit({points},p.x,p.z).index)];
  }
  const [approach,speedStart,timing,speedEnd,exit,merge]=lines.map(at);
  const entryAtSpeedLine=Boolean(layout.entryAtSpeedLine);
  let entry=approach;
  if(entryAtSpeedLine){
    // The white entry marking stops where the pit mouth overlaps the main road.
    const main={points:course.points};
    let trim=0;
    for(;trim<width;trim+=.10){
      const offset=-side*(width/2-trim);
      if(nearestPit(main,speedStart.x+speedStart.dz*offset,speedStart.z-speedStart.dx*offset).distance>=course.width/2+.14)break;
    }
    const shift=side*trim/2;
    entry={...speedStart,x:speedStart.x+speedStart.dz*shift,z:speedStart.z-speedStart.dx*shift,halfWidth:(width-trim)/2};
  }
  const boxAt=at(layout.box),boxOffset=garageSide*width*.255;
  const box={...boxAt,x:boxAt.x+boxAt.dz*boxOffset,z:boxAt.z-boxAt.dx*boxOffset};
  const garageRange=layout.garageRange?.map(at);
  const tunnel=layout.tunnel?.map(at);
  const bypassesControl=Boolean(layout.bypassesControl);
  function nearestMain(q){
    let best=Infinity,at=0;
    for(const [i,p] of course.points.entries()){
      const distance=(p.x-q.x)**2+(p.z-q.z)**2;
      if(distance<best){best=distance;at=i;}
    }
    return at;
  }
  const first=bypassesControl?nearestMain(points[0]):index(path[0][0]);
  const last=bypassesControl?nearestMain(merge):index(path.at(-1)[0]);
  return {garageRange,tunnel,garageSide,sharedApron:layout.sharedApron?.map(at),policedGates:layout.policedGates,bypassesControl,first,last,side,limit,points,width,box,
    approach,entry,entryAtSpeedLine,speedStart,timing,speedEnd,exit,merge,start:mainAt(layout.start??3),control:mainAt(0),
    safety1:bypassesControl?course.points[first]:mainAt(layout.safetyDistances?.[0]??lines[0]),
    safety2:bypassesControl?course.points[last]:mainAt(layout.safetyDistances?.[1]??(lines[5]+(course.grandPrixPerformance?9:3))),length};
}

export function nearestPit(lane,x,z,from=0,to=lane.points.length-1){
  let nearest=null;
  for(let i=from;i<to;i++){
    const a=lane.points[i],b=lane.points[i+1];
    const dx=b.x-a.x,dz=b.z-a.z;
    const length=Math.hypot(dx,dz);
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(length*length)));
    const px=a.x+dx*t,pz=a.z+dz*t;
    const distance=Math.hypot(x-px,z-pz);
    if(!nearest||distance<nearest.distance)nearest={x:px,y:a.y+(b.y-a.y)*t,z:pz,dx:dx/length,dz:dz/length,index:i+t,distance};
  }
  return nearest;
}
