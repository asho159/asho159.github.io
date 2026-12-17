import {roadBank} from './gp-surface.js';

// Project onto the continuous centerline, including the adjacent pit lane.
// The longitudinal grade stays intact while the runoff is level across it.
export function buildRunoffHeight(course){
  if(!course.elevation)return ()=>0;
  const cellSize=32;
  const key=(x,z)=>x+','+z;
  function index(points,closed,width){
    const cells=new Map(),count=closed?points.length:points.length-1;
    for(let i=0;i<count;i++){
      const a=points[i],b=points[(i+1)%points.length];
      const dx=b.x-a.x,dz=b.z-a.z,lengthSquared=dx*dx+dz*dz;
      if(!lengthSquared)continue;
      const bank=closed?roadBank(course,i*course.length/count):0;
      const endBank=closed?roadBank(course,((i+1)%count)*course.length/count):0;
      const widthA=a.halfWidth??width,widthB=b.halfWidth??width;
      const segment={a,b,dx,dz,lengthSquared,bank,endBank,widthA,widthB};
      const x0=Math.floor((Math.min(a.x,b.x)-70)/cellSize),x1=Math.floor((Math.max(a.x,b.x)+70)/cellSize);
      const z0=Math.floor((Math.min(a.z,b.z)-70)/cellSize),z1=Math.floor((Math.max(a.z,b.z)+70)/cellSize);
      for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
        const id=key(x,z);
        if(!cells.has(id))cells.set(id,[]);
        cells.get(id).push(segment);
      }
    }
    return cells;
  }
  const main=index(course.points,true,course.width/2);
  const lane=course.pitLane?index(course.pitLane.points,false,course.pitLane.width/2):null;
  function nearest(cells,id,x,z){
    let distance=Infinity,sample;
    for(const {a,b,dx,dz,lengthSquared,bank,endBank,widthA,widthB} of cells?.get(id)??[]){
      const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/lengthSquared));
      const px=a.x+dx*t,pz=a.z+dz*t;
      const gap=(x-px)**2+(z-pz)**2;
      if(gap>=distance)continue;
      distance=gap;
      const width=widthA+(widthB-widthA)*t;
      const offset=((x-px)*dz-(z-pz)*dx)/Math.sqrt(lengthSquared);
      const y=(a.y??0)+((b.y??0)-(a.y??0))*t
        -(bank+(endBank-bank)*t)*Math.max(-width,Math.min(width,offset));
      sample={x:px,z:pz,y,width,distance:gap};
    }
    return sample;
  }
  return (x,z)=>{
    const id=key(Math.floor(x/cellSize),Math.floor(z/cellSize));
    const road=nearest(main,id,x,z),pit=nearest(lane,id,x,z);
    if(!road||!pit)return (road??pit)?.y;
    const dx=pit.x-road.x,dz=pit.z-road.z,span=Math.hypot(dx,dz);
    const gap=span-road.width-pit.width;
    // Deck and underpass have separate contact surfaces.
    if(course.pitLane?.tunnel&&gap<.2&&road.y-pit.y>3)return road.y;
    if(gap<.2)return (road.distance<=pit.distance?road:pit).y;
    // Interpolate between separated pavement edges, so crossing the grass
    // between the main straight and a higher pit lane cannot create a step.
    const fromRoad=((x-road.x)*dx+(z-road.z)*dz)/span;
    const t=Math.max(0,Math.min(1,(fromRoad-road.width)/gap));
    return road.y+(pit.y-road.y)*t*t*(3-2*t);
  };
}

export function triangleHeight(x,z,ax,az,ay,bx,bz,by,cx,cz,cy){
  const ux=bx-ax,uz=bz-az,vx=cx-ax,vz=cz-az,px=x-ax,pz=z-az;
  const det=ux*vz-uz*vx;
  if(Math.abs(det)<1e-8)return null;
  const u=(px*vz-pz*vx)/det,v=(ux*pz-uz*px)/det;
  return u>=-1e-6&&v>=-1e-6&&u+v<=1.000001?ay+u*(by-ay)+v*(cy-ay):null;
}

export function kerbContact(section,x,z){
  if(!section)return null;
  const {positions,indices,start,end}=section;
  for(let i=start;i<end;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
    const y=triangleHeight(x,z,positions[a],positions[a+2],positions[a+1],
      positions[b],positions[b+2],positions[b+1],positions[c],positions[c+2],positions[c+1]);
    if(y!==null)return y;
  }
  return null;
}

// Contact uses the rendered triangles, including the vertices lowered to clear
// overlapping kerbs and asphalt. Bin ranges to keep per-wheel queries small.
export function buildGroundMeshHeight(meshes){
  const cells=new Map(),size=8;
  const key=(x,z)=>x+','+z;
  for(const {geometry} of meshes){
    const positions=geometry.attributes.position.array,indices=geometry.index.array;
    for(let start=0;start<indices.length;start+=3){
      const a=indices[start]*3,b=indices[start+1]*3,c=indices[start+2]*3;
      const xs=[positions[a],positions[b],positions[c]],zs=[positions[a+2],positions[b+2],positions[c+2]];
      const triangle={positions,indices,start,end:start+3};
      for(let x=Math.floor(Math.min(...xs)/size);x<=Math.floor(Math.max(...xs)/size);x++){
        for(let z=Math.floor(Math.min(...zs)/size);z<=Math.floor(Math.max(...zs)/size);z++){
          const id=key(x,z);
          if(!cells.has(id))cells.set(id,[]);
          cells.get(id).push(triangle);
        }
      }
    }
  }
  return (x,z,elevation)=>{
    let height;
    for(const triangle of cells.get(key(Math.floor(x/size),Math.floor(z/size)))??[]){
      const y=kerbContact(triangle,x,z);
      if(y===null)continue;
      const closer=Number.isFinite(elevation)?Math.abs(y-elevation)<Math.abs(height-elevation):y>height;
      if(height===undefined||closer)height=y;
    }
    return height;
  };
}
