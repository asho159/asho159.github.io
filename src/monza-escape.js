// The four alternating polystyrene rows follow FIA Monza event notes 20.1.
// Coordinates are fitted to the game's existing 1:1 first-chicane centerline.
export const MONZA_ESCAPE_BLOCKS=Array.from({length:4},(_,i)=>({
  x:i%2?11:5,z:640+i*16,width:4.2,depth:.50,height:.44,
}));
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const routes=new WeakMap();

export function createMonzaEscape(course){
  if(course.environmentType!=='monza')return null;
  if(routes.has(course))return routes.get(course);
  const main=distance=>{
    const index=distance/course.length*course.points.length,i=Math.floor(index),t=index-i;
    const a=course.points[i],b=course.points[i+1];
    return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,y:a.y??0};
  };
  const start=600,end=810;
  const pavement=[main(start),{x:8,z:620},{x:8,z:704},{x:13,z:729},{x:15,z:750},main(end)];
  const controls=[main(start),...[ [8,620],[11,634],[11,640],[8,648],[5,656],
    [8,664],[11,672],[8,680],[5,688],[8,704],[13,729],[15,750] ].map(([x,z])=>({x,z,y:0})),main(end)];
  const points=[];
  for(let i=0;i<controls.length-1;i++){
    const a=controls[Math.max(0,i-1)],b=controls[i],c=controls[i+1],d=controls[Math.min(controls.length-1,i+2)];
    const count=Math.ceil(Math.hypot(c.x-b.x,c.z-b.z));
    for(let j=0;j<count;j++){
      const t=j/count,t2=t*t,t3=t2*t;
      const coordinate=key=>.5*(2*b[key]+(-a[key]+c[key])*t+
        (2*a[key]-5*b[key]+4*c[key]-d[key])*t2+(-a[key]+3*b[key]-3*c[key]+d[key])*t3);
      points.push({x:coordinate('x'),z:coordinate('z'),y:0});
    }
  }
  points.push(controls.at(-1));
  const lengths=[0];
  for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+Math.hypot(points[i].x-points[i-1].x,points[i].z-points[i-1].z));
  const length=lengths.at(-1);
  function sample(distance){
    const s=clamp(distance,0,length);
    let i=0;
    while(i<points.length-2&&lengths[i+1]<s)i++;
    const a=points[i],b=points[i+1],span=lengths[i+1]-lengths[i],t=(s-lengths[i])/span;
    return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,y:0,dx:(b.x-a.x)/span,dz:(b.z-a.z)/span};
  }
  function project(x,z){
    let best=Infinity,result=null;
    for(let i=0;i<points.length-1;i++){
      const a=points[i],b=points[i+1],dx=b.x-a.x,dz=b.z-a.z,span=lengths[i+1]-lengths[i];
      const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(span*span),0,1);
      const ex=x-a.x-dx*t,ez=z-a.z-dz*t,squared=ex*ex+ez*ez;
      if(squared<best){
        best=squared;
        result={distance:lengths[i]+span*t,offset:(ex*dz-ez*dx)/span,separation:Math.sqrt(squared)};
      }
    }
    return result;
  }
  // The bypass remains paved between the zigzag guide points.
  function contains(x,z,padding=0){
    if(z<599-padding||z>main(end).z+padding||x<1-padding||x>23+padding)return false;
    return pavement.slice(0,-1).some((a,i)=>{
      const b=pavement[i+1],dx=b.x-a.x,dz=b.z-a.z;
      const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz),0,1);
      return Math.hypot(x-a.x-dx*t,z-a.z-dz*t)<=6+padding;
    });
  }
  const route={start,end,length,points,pavement,sample,project,contains,
    mainDistance:s=>start+(end-start)*clamp(s/length,0,1)};
  routes.set(course,route);
  return route;
}

export function escapeBlockContacts(x,z,yaw,halfLength,halfWidth){
  if(z<635-halfLength||z>694+halfLength||x<-3||x>21)return 0;
  const across=Math.abs(Math.cos(yaw))*halfWidth+Math.abs(Math.sin(yaw))*halfLength;
  const along=Math.abs(Math.sin(yaw))*halfWidth+Math.abs(Math.cos(yaw))*halfLength;
  return MONZA_ESCAPE_BLOCKS.reduce((mask,block,index)=>mask|(
    Math.abs(x-block.x)<block.width/2+across&&Math.abs(z-block.z)<block.depth/2+along?1<<index:0),0);
}

export const escapeBlockHit=(...args)=>escapeBlockContacts(...args)!==0;

// The shared mask is represented by hit times so the renderer can also scatter debris.
export function breakEscapeBlocks(hits,x,z,yaw,halfLength,halfWidth,time){
  const contacts=escapeBlockContacts(x,z,yaw,halfLength,halfWidth);
  let broke=false;
  for(let i=0;i<MONZA_ESCAPE_BLOCKS.length;i++){
    if((contacts&(1<<i))&&hits[i]==null){
      hits[i]=time;
      broke=true;
    }
  }
  return broke;
}
