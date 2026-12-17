const cellSize=12;
const clearance=.018;

function forEachTriangle(geometry,visit){
  const positions=geometry.attributes.position.array,index=geometry.index.array;
  for(let i=0;i<index.length;i+=3){
    const vertices=[index[i],index[i+1],index[i+2]];
    const points=vertices.map(vertex=>({x:positions[vertex*3],y:positions[vertex*3+1],z:positions[vertex*3+2]}));
    visit(points,vertices);
  }
}

function plane([a,b,c]){
  const dx=b.x-a.x,dz=b.z-a.z,ex=c.x-a.x,ez=c.z-a.z;
  const det=dx*ez-dz*ex;
  if(Math.abs(det)<1e-8)return null;
  return {a,dx:((b.y-a.y)*ez-(c.y-a.y)*dz)/det,
    dz:(dx*(c.y-a.y)-ex*(b.y-a.y))/det,sign:Math.sign(det)};
}

function bounds(points){
  const xs=points.map(p=>p.x),zs=points.map(p=>p.z);
  return {x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)};
}

function eachCell(box,visit){
  for(let x=Math.floor(box.x0/cellSize);x<=Math.floor(box.x1/cellSize);x++){
    for(let z=Math.floor(box.z0/cellSize);z<=Math.floor(box.z1/cellSize);z++)visit(x+','+z);
  }
}

function overlap(ground,road,sign){
  let polygon=ground;
  for(let i=0;i<3&&polygon.length;i++){
    const a=road[i],b=road[(i+1)%3];
    const edge=p=>sign*((b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x));
    const clipped=[];
    let previous=polygon.at(-1),before=edge(previous);
    for(const point of polygon){
      const after=edge(point);
      if((before>=0)!==(after>=0)){
        const t=before/(before-after);
        clipped.push({x:previous.x+(point.x-previous.x)*t,y:previous.y+(point.y-previous.y)*t,
          z:previous.z+(point.z-previous.z)*t});
      }
      if(after>=0)clipped.push(point);
      previous=point;before=after;
    }
    polygon=clipped;
  }
  return polygon;
}

// Keep the ground watertight. Lower intersecting ground faces in geometry so
// the WebGL and software renderers both preserve road and kerb visibility.
export function lowerGroundUnderRoad(groundMeshes,roadMeshes,{maxOverlap=Infinity}={}){
  const cells=new Map();
  for(const mesh of roadMeshes)forEachTriangle(mesh.geometry,points=>{
    const height=plane(points);
    if(!height)return;
    const box=bounds(points);
    const road={points,height,box,minimum:Math.min(...points.map(p=>p.y))};
    eachCell(box,key=>{
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key).push(road);
    });
  });
  // Terrain chunks and road ribbons may duplicate seam vertices.
  const loweringByMaterial=new Map();
  const vertexKey=(positions,index)=>positions.getX(index)+','+positions.getY(index)+','+positions.getZ(index);
  for(const {geometry,material} of groundMeshes){
    if(!loweringByMaterial.has(material))loweringByMaterial.set(material,new Map());
    const lowering=loweringByMaterial.get(material);
    const positions=geometry.attributes.position;
    forEachTriangle(geometry,(points,vertices)=>{
      const box=bounds(points);
      const highest=Math.max(...points.map(p=>p.y));
      let depth=0;
      eachCell(box,key=>{
        for(const road of cells.get(key)??[]){
          if(highest+clearance<=road.minimum||box.x1<road.box.x0||box.x0>road.box.x1||
            box.z1<road.box.z0||box.z0>road.box.z1)continue;
          const {a,dx,dz,sign}=road.height;
          for(const p of overlap(points,road.points,sign)){
            const roadY=a.y+dx*(p.x-a.x)+dz*(p.z-a.z);
            const overlapDepth=p.y-roadY;
            if(overlapDepth<=maxOverlap)depth=Math.max(depth,overlapDepth+clearance);
          }
        }
      });
      if(depth<=0)return;
      for(const vertex of vertices){
        const key=vertexKey(positions,vertex);
        lowering.set(key,Math.max(lowering.get(key)??0,depth+.001));
      }
    });
  }
  for(const {geometry,material} of groundMeshes){
    const lowering=loweringByMaterial.get(material);
    if(!lowering?.size)continue;
    const positions=geometry.attributes.position;
    let changed=false;
    for(let i=0;i<positions.count;i++){
      const depth=lowering.get(vertexKey(positions,i));
      if(!depth)continue;
      positions.setY(i,positions.getY(i)-depth);
      changed=true;
    }
    if(!changed)continue;
    positions.needsUpdate=true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
}
