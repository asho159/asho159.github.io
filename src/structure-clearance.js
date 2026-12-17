// Use the same edge positions and triangles as the road mesh. A long rotated
// building can intersect a bend with its centre well outside the track.
export function createRoadClearance(course){
  const sections=[];
  function add(points,halfWidth,closed){
    const edges=points.map(point=>{
      const half=(closed?point.halfWidth??halfWidth:halfWidth)+.75;
      return [-half,half].map(offset=>[point.x+point.dz*offset,point.z-point.dx*offset]);
    });
    for(let i=0;i<edges.length-(closed?0:1);i++){
      const j=(i+1)%edges.length;
      const [a,b]=edges[i],[c,d]=edges[j];
      const xs=[a[0],b[0],c[0],d[0]],zs=[a[1],b[1],c[1],d[1]];
      const ya=points[i].y??0,yb=points[j].y??0;
      sections.push({minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs),
        bottom:Math.min(ya,yb)-.65,top:Math.max(ya,yb)+3.5,triangles:[[a,c,b],[b,c,d]]});
    }
  }
  add(course.points,course.width/2,true);
  if(course.pitLane)add(course.pitLane.points,course.pitLane.width/2,false);

  return function blocked(x,z,width,depth,yaw,bottom,top){
    const cosine=Math.cos(yaw),sine=Math.sin(yaw),halfWidth=width/2,halfDepth=depth/2;
    const reachX=Math.abs(cosine)*halfWidth+Math.abs(sine)*halfDepth;
    const reachZ=Math.abs(sine)*halfWidth+Math.abs(cosine)*halfDepth;
    return sections.some(section=>{
      if(x+reachX<section.minX||x-reachX>section.maxX||z+reachZ<section.minZ||
        z-reachZ>section.maxZ||bottom>section.top||top<section.bottom)return false;
      return section.triangles.some(triangle=>{
        const local=triangle.map(([px,pz])=>[(px-x)*cosine-(pz-z)*sine,(px-x)*sine+(pz-z)*cosine]);
        return intersectsRectangle(local,halfWidth,halfDepth);
      });
    });
  };
}

function intersectsRectangle(triangle,halfWidth,halfDepth){
  const axes=[[1,0],[0,1]];
  for(let i=0;i<triangle.length;i++){
    const [x,z]=triangle[i],[nextX,nextZ]=triangle[(i+1)%triangle.length];
    axes.push([nextZ-z,x-nextX]);
  }
  return axes.every(([x,z])=>{
    const projections=triangle.map(([px,pz])=>px*x+pz*z);
    const reach=Math.abs(x)*halfWidth+Math.abs(z)*halfDepth;
    return Math.min(...projections)<=reach&&Math.max(...projections)>=-reach;
  });
}

export function nearestClearSite(x,z,accepts){
  if(accepts(x,z))return [x,z];
  for(let radius=1;radius<=48;radius++){
    for(let direction=0;direction<24;direction++){
      const angle=direction*Math.PI/12;
      const px=x+Math.cos(angle)*radius,pz=z+Math.sin(angle)*radius;
      if(accepts(px,pz))return [px,pz];
    }
  }
  return null;
}
