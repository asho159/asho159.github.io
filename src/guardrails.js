import {yeonggwangSafety} from './yeonggwang-scenery.js?v=47';
import {monzaBarrier,sectionValue} from './tracks/monza-environment.js';
import {createSpielbergTerrain} from './tracks/red-bull-ring-terrain.js';
import {createMonzaEscape} from './monza-escape.js?v=79';

import {createRoadClearance} from './structure-clearance.js';

const layouts=new WeakMap();
const cellSize=16;

// Pit rail and concrete footing share their footprint with the visible meshes.
export function monacoPitWall(course){
  const pit=course.pitLane,{points,width,side}=pit;
  const blocked=createRoadClearance({...course,pitLane:null});
  const from=pit.speedStart.index,to=from+3*Math.floor((pit.speedEnd.index-from)/3);
  const offset=-side*(width/2+.16);
  const railExcluded=(x,z,i)=>{
    const p=points[i];
    return blocked(x,z,.8,4,Math.atan2(p.dx,p.dz),p.y,p.y+2.4);
  };
  const footings=[];
  for(let i=from;i<to;i+=4){
    const a=points[i],b=points[Math.min(i+4,to)];
    const x=(a.x+b.x)/2+a.dz*offset,z=(a.z+b.z)/2-a.dx*offset,y=(a.y+b.y)/2;
    const yaw=Math.atan2(a.dx,a.dz),span=Math.hypot(a.x-b.x,a.z-b.z);
    if(!blocked(x,z,.22,span,yaw,a.y,a.y+.48))footings.push({x,y,z,dx:a.dx,dz:a.dz,yaw,span});
  }
  return {from,to,offset,railExcluded,footings};
}

export function guardrails(course){
  if(layouts.has(course))return layouts.get(course);
  const {points,length,pitLane}=course,spacing=length/points.length;
  const monza=course.environmentType==='monza',spa=course.environmentType==='spa',monaco=course.environmentType==='monaco';
  const route=createMonzaEscape(course);
  const terrain=course.environmentType==='redBullRing'?createSpielbergTerrain(course):null;
  const grid=new Map();
  const key=(x,z)=>x+','+z;
  const resolution=1.5,rows=new Map(),closest=new Map();
  const elevation=(x,z)=>rows.get(z)?.get(x);
  function paint(node,radius,side=0){
    const x0=Math.ceil((node.x-radius)/resolution),x1=Math.floor((node.x+radius)/resolution);
    const z0=Math.ceil((node.z-radius)/resolution),z1=Math.floor((node.z+radius)/resolution);
    for(let z=z0;z<=z1;z++){
      let row=rows.get(z);
      if(!row)rows.set(z,row=new Map());
      for(let x=x0;x<=x1;x++){
        const dx=x*resolution-node.x,dz=z*resolution-node.z;
        if(dx*dx+dz*dz>radius*radius||side&&(dx*node.dz-dz*node.dx)*side<-1.5)continue;
        const id=key(x,z),distance=dx*dx+dz*dz;
        if(distance>=(closest.get(id)??Infinity))continue;
        closest.set(id,distance);
        row.set(x,terrain?terrain.elevation(x*resolution,z*resolution)+.04:node.y??0);
      }
    }
  }
  for(const [i,p] of points.entries()){
    const width=p.halfWidth??course.width/2;
    for(const side of [-1,1]){
      let radius=monza?monzaBarrier(course,i*spacing,side):width+(monaco?2.4:6);
      if(monaco&&side===1&&i*spacing>740&&i*spacing<850)radius-=.65*Math.sin(Math.PI*(i*spacing-740)/110);
      if(spa)for(const [from,to,runSide,outer] of course.environmentConfig.gravel){
        if(side!==runSide)continue;
        const blend=Math.max(0,1-Math.max(0,from-i*spacing,i*spacing-to)/32);
        radius=Math.max(radius,width+6+(outer+2-course.width/2-6)*blend);
      }
      for(const [,runSide,anchors] of course.environmentConfig.runoff??[]){
        const station=i*spacing;
        if(side!==runSide||station<anchors[0][0]-20||station>anchors.at(-1)[0]+20)continue;
        const transition=Math.max(0,1-Math.max(0,anchors[0][0]-station,station-anchors.at(-1)[0])/20);
        const [,outer]=sectionValue(anchors,Math.max(anchors[0][0],Math.min(station,anchors.at(-1)[0])));
        radius=Math.max(radius,width+6+(outer+2-width-6)*transition);
      }
      paint(p,radius,side);
    }
  }
  const apron=course.pavedApron;
  if(apron){
    const xs=apron.points.map(p=>p[0]),zs=apron.points.map(p=>p[1]);
    for(let x=Math.ceil(Math.min(...xs)/resolution);x<=Math.floor(Math.max(...xs)/resolution);x++){
      for(let z=Math.ceil(Math.min(...zs)/resolution);z<=Math.floor(Math.max(...zs)/resolution);z++){
        if(apron.contains(x*resolution,z*resolution))paint({x:x*resolution,z:z*resolution},0);
      }
    }
  }
  if(pitLane)for(const p of pitLane.points){
    if(pitLane.tunnel&&p.index>=pitLane.tunnel[0].index&&p.index<=pitLane.tunnel[1].index)continue;
    paint(p,pitLane.width/2+(monaco?2:3.5));
  }
  if(route)for(const p of route.points)paint(p,8.8);
  for(const [width,points] of course.escapeRoads??[])for(let i=1;i<points.length;i++){
    const [ax,az]=points[i-1],[bx,bz]=points[i];
    const steps=Math.max(1,Math.ceil(Math.hypot(bx-ax,bz-az)/1.5));
    for(let n=0;n<=steps;n++){
      paint({x:ax+(bx-ax)*n/steps,z:az+(bz-az)*n/steps},width/2+1.8);
    }
  }
  // Trace the boundary of the joined track, runoff, pit lane and escape road.
  const links=new Map(),vertices=new Map();
  const vertex=(x,z,y)=>{
    const id=key(x,z);
    if(!vertices.has(id))vertices.set(id,{x:x*resolution*.5,y,z:z*resolution*.5});
    return id;
  };
  function link(a,b){
    if(!links.has(a))links.set(a,new Set());
    if(!links.has(b))links.set(b,new Set());
    links.get(a).add(b);links.get(b).add(a);
  }
  const visited=new Set();
  for(const [z,row] of rows)for(const x of row.keys())for(const dz of [-1,0])for(const dx of [-1,0]){
    const a=x+dx,b=z+dz,id=key(a,b);
    if(visited.has(id))continue;
    visited.add(id);
    const levels=[elevation(a,b),elevation(a+1,b),elevation(a+1,b+1),elevation(a,b+1)];
    const inside=levels.map(y=>y!==undefined),edges=[];
    for(const [i,[vx,vz]] of [[1,0],[2,1],[1,2],[0,1]].entries()){
      if(inside[i]!==inside[(i+1)%4])edges.push(vertex(a*2+vx,b*2+vz,levels[i]??levels[(i+1)%4]));
    }
    if(edges.length===2)link(edges[0],edges[1]);
    if(edges.length===4){
      const order=inside[0]?[0,3,1,2]:[0,1,2,3];
      link(edges[order[0]],edges[order[1]]);link(edges[order[2]],edges[order[3]]);
    }
  }
  const paths=[];
  function addCollisionPath(path){
    if(monaco)for(let i=0;i<path.length;i++){
      const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)],p=path[i];
      const span=Math.hypot(b.x-a.x,b.z-a.z)||1;
      let nx=(b.z-a.z)/span,nz=-(b.x-a.x)/span;
      const inside=(sign)=>elevation(Math.round((p.x+nx*sign*1.2)/resolution),Math.round((p.z+nz*sign*1.2)/resolution))!==undefined;
      if(inside(1)&&!inside(-1)){nx=-nx;nz=-nz;}
      p.nx=nx;p.nz=nz;
    }
    for(let i=0;i<path.length-1;i++){
      const a=path[i],b=path[i+1],size=Math.hypot(b.x-a.x,b.z-a.z);
      if(size<.001)continue;
      a.dx=(b.x-a.x)/size;a.dz=(b.z-a.z)/size;
      const segment={a,b};
      for(let x=Math.floor(Math.min(a.x,b.x)/cellSize);x<=Math.floor(Math.max(a.x,b.x)/cellSize);x++){
        for(let z=Math.floor(Math.min(a.z,b.z)/cellSize);z<=Math.floor(Math.max(a.z,b.z)/cellSize);z++){
          const id=key(x,z);
          if(!grid.has(id))grid.set(id,[]);
          grid.get(id).push(segment);
        }
      }
    }
  }
  for(const [start,neighbors] of links){
    if(!neighbors.size)continue;
    const path=[];
    let at=start;
    do{
      path.push(vertices.get(at));
      const next=links.get(at).values().next().value;
      if(!next)break;
      links.get(at).delete(next);links.get(next).delete(at);
      at=next;
    }while(at!==start);
    if(path.length<16)continue;
    const smooth=path.map((p,i)=>{
      const a=path[(i+path.length-2)%path.length],b=path[(i+2)%path.length];
      return {x:(a.x+2*p.x+b.x)/4,y:(a.y+2*p.y+b.y)/4,z:(a.z+2*p.z+b.z)/4};
    });
    const reduced=smooth.filter((_,i)=>i%3===0);
    reduced.push(reduced[0]);
    // Yeonggwang has explicit physical rails; the raster is retained only for ground support.
    if(course.environmentType!=='yeonggwang'){addCollisionPath(reduced);paths.push(reduced);}
  }
  if(course.environmentType==='yeonggwang'){
    for(const {a,b} of yeonggwangSafety(course))addCollisionPath([a,b]);
  }
  if(monaco&&pitLane){
    const {from,to,offset,railExcluded,footings}=monacoPitWall(course);
    const railAt=(p,lateral)=>({x:p.x+p.dz*lateral,y:p.y,z:p.z-p.dx*lateral});
    for(let i=from;i<to;i+=3){
      const a=railAt(pitLane.points[i],offset);
      if(railExcluded(a.x,a.z,i))continue;
      const b=railAt(pitLane.points[i+3],offset);
      // The front and rear flanges have different offsets.
      const face=offset+pitLane.side*.14;
      const c=railAt(pitLane.points[i],face),d=railAt(pitLane.points[i+3],face);
      addCollisionPath([a,b,d,c,a]);
    }
    for(const {x,y,z,dx,dz,span} of footings){
      const corner=(side,end)=>({x:x+dz*side+dx*end,y,z:z-dx*side+dz*end});
      const a=corner(-.11,-span/2);
      addCollisionPath([a,corner(.11,-span/2),corner(.11,span/2),corner(-.11,span/2),a]);
    }
    if(pitLane.tunnel)for(const side of [-1,1]){
      const [entry,exit]=pitLane.tunnel;
      addCollisionPath(pitLane.points.slice(entry.index,exit.index+1).map(p=>railAt(p,side*pitLane.width/2)));
    }
  }
  const deck=course.roadBridge??course.roadTunnel;
  if(deck){
    const from=Math.round(deck[0]/spacing),to=Math.round(deck[1]/spacing);
    for(const side of [-1,1]){
      const path=points.slice(from,to+1).map(point=>{
        const offset=side*(course.roadTunnel?point.halfWidth+1.03:point.halfWidth+.3);
        return {x:point.x+point.dz*offset,y:point.y,z:point.z-point.dx*offset};
      });
      addCollisionPath(path);
      if(course.roadBridge)paths.push(path);
    }
  }
  function collision(x,z,nextX,nextZ,height){
    const dx=nextX-x,dz=nextZ-z;
    let hit=null;
    for(let gx=Math.floor(Math.min(x,nextX)/cellSize);gx<=Math.floor(Math.max(x,nextX)/cellSize);gx++){
      for(let gz=Math.floor(Math.min(z,nextZ)/cellSize);gz<=Math.floor(Math.max(z,nextZ)/cellSize);gz++){
        for(const {a,b} of grid.get(key(gx,gz))??[]){
          const sx=b.x-a.x,sz=b.z-a.z,det=dx*sz-dz*sx;
          if(Math.abs(det)<1e-8)continue;
          const px=a.x-x,pz=a.z-z,t=(px*sz-pz*sx)/det,u=(px*dz-pz*dx)/det;
          if(t<0||t>1||u<0||u>1||hit&&t>=hit.t)continue;
          if(height!==undefined&&Math.abs(height-a.y-(b.y-a.y)*u)>2.1)continue;
          const retreat=Math.max(0,t-.10/Math.hypot(dx,dz));
          const span=Math.hypot(sx,sz),side=Math.sign(dx*sz-dz*sx);
          hit={t,x:x+dx*retreat,z:z+dz*retreat,nx:-sz*side/span,nz:sx*side/span};
        }
      }
    }
    return hit;
  }
  function vehicleCollision(x,z,nextX,nextZ,height,yaw,halfWidth,halfLength,nextYaw=yaw){
    if(!monaco&&course.environmentType!=='yeonggwang')return collision(x,z,nextX,nextZ,height);
    const sin=Math.sin(yaw),cos=Math.cos(yaw),nextSin=Math.sin(nextYaw),nextCos=Math.cos(nextYaw);
    const dx=nextX-x,dz=nextZ-z,dyaw=nextYaw-yaw;
    if(Math.hypot(dx,dz)<1e-8&&Math.abs(dyaw)<1e-8)return null;
    let hit=null;
    function consider(t,nx,nz,contactX,contactZ,travel){
      const arm=Math.abs(contactZ*nx-contactX*nz);
      if(hit&&(t>hit.t+.0001||Math.abs(t-hit.t)<=.0001&&arm>=hit.arm))return;
      const fraction=Math.max(0,t-.055/Math.max(.055,travel));
      hit={t,nx,nz,arm,contactX,contactZ,yaw:yaw+dyaw*fraction,
        x:x+dx*fraction+nx*.006,z:z+dz*fraction+nz*.006};
    }
    // Corner/edge sweeps detect contact with the face of a barrier.
    for(const side of [0,-halfWidth,halfWidth])for(const end of [0,halfLength,-halfLength]){
      const ax=side*cos+end*sin,az=end*cos-side*sin;
      const bx=side*nextCos+end*nextSin,bz=end*nextCos-side*nextSin;
      const point=collision(x+ax,z+az,nextX+bx,nextZ+bz,height);
      if(!point)continue;
      consider(point.t,point.nx,point.nz,ax+(bx-ax)*point.t,az+(bz-az)*point.t,Math.hypot(dx+bx-ax,dz+bz-az));
    }
    // Sweeping barrier endpoints into the box also catches short segments that
    // slip between the vehicle's probes, including exposed wall ends.
    const reach=Math.hypot(halfWidth,halfLength);
    const seen=new Set(),endpoints=new Set();
    for(let gx=Math.floor((Math.min(x,nextX)-reach)/cellSize);gx<=Math.floor((Math.max(x,nextX)+reach)/cellSize);gx++){
      for(let gz=Math.floor((Math.min(z,nextZ)-reach)/cellSize);gz<=Math.floor((Math.max(z,nextZ)+reach)/cellSize);gz++){
        for(const segment of grid.get(key(gx,gz))??[]){
          if(seen.has(segment))continue;
          seen.add(segment);
          for(const p of [segment.a,segment.b]){
            if(endpoints.has(p)||Math.abs(height-p.y)>2.1)continue;
            endpoints.add(p);
            const ax=p.x-x,az=p.z-z,bx=p.x-nextX,bz=p.z-nextZ;
            const lateral=ax*cos-az*sin,forward=ax*sin+az*cos;
            const dSide=bx*nextCos-bz*nextSin-lateral,dEnd=bx*nextSin+bz*nextCos-forward;
            if(Math.abs(lateral)<=halfWidth&&Math.abs(forward)<=halfLength)continue;
            let entry=0,exit=1,sideNormal=0,endNormal=0;
            for(const [coordinate,delta,extent,isSide] of [[lateral,dSide,halfWidth,true],[forward,dEnd,halfLength,false]]){
              if(Math.abs(delta)<1e-8){
                if(Math.abs(coordinate)>extent)exit=-1;
                continue;
              }
              const sign=Math.sign(delta);
              const inAt=(-sign*extent-coordinate)/delta,outAt=(sign*extent-coordinate)/delta;
              if(inAt>entry){entry=inAt;sideNormal=isSide?sign:0;endNormal=isSide?0:sign;}
              exit=Math.min(exit,outAt);
            }
            if(entry>exit||hit&&entry>hit.t+.0001)continue;
            const angle=yaw+dyaw*entry;
            const nx=sideNormal*Math.cos(angle)+endNormal*Math.sin(angle);
            const nz=endNormal*Math.cos(angle)-sideNormal*Math.sin(angle);
            consider(entry,nx,nz,ax-dx*entry,az-dz*entry,Math.hypot(dSide,dEnd));
          }
        }
      }
    }
    return hit;
  }
  function groundVertex(x,z){
    const exact=elevation(x,z);
    if(exact!==undefined)return exact-.10;
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
      const nearby=elevation(x+dx,z+dz);
      if(nearby!==undefined)return nearby-.10;
    }
    return undefined;
  }
  function groundHeight(x,z){
    const u=x/resolution,v=z/resolution,a=Math.floor(u),b=Math.floor(v);
    const h00=groundVertex(a,b),h10=groundVertex(a+1,b),h01=groundVertex(a,b+1),h11=groundVertex(a+1,b+1);
    if([h00,h10,h01,h11].some(y=>y===undefined))return undefined;
    const fx=u-a,fz=v-b;
    return fx+fz<=1?h00+fx*(h10-h00)+fz*(h01-h00):h11+(1-fx)*(h01-h11)+(1-fz)*(h10-h11);
  }
  function* groundTiles(){
    const chunks=new Map();
    for(const [z,row] of rows)for(const x of row.keys()){
      const chunk=key(Math.floor(x/32),Math.floor(z/32));
      if(!chunks.has(chunk))chunks.set(chunk,[]);
      chunks.get(chunk).push([x,z]);
    }
    for(const [id,cells] of chunks){
      // Cover the smoothed collision boundary, including the raster's half-cell edge.
      const included=new Set();
      for(const [x,z] of cells)for(const dx of [-1,0])for(const dz of [-1,0])included.add(key(x+dx,z+dz));
      const positions=[],indices=[],uv=[],vertices=new Map();
      const vertex=(x,z)=>{
        const id=key(x,z);
        if(vertices.has(id))return vertices.get(id);
        const index=positions.length/3;
        positions.push(x*resolution,groundVertex(x,z),z*resolution);
        uv.push(x*resolution/9,z*resolution/9);vertices.set(id,index);
        return index;
      };
      for(const cell of included){
        const [x,z]=cell.split(',').map(Number);
        const [cx,cz]=id.split(',').map(Number);
        const owner=rows.get(z)?.has(x)?[x,z]:rows.get(z)?.has(x+1)?[x+1,z]:
          rows.get(z+1)?.has(x)?[x,z+1]:[x+1,z+1];
        if(Math.floor(owner[0]/32)!==cx||Math.floor(owner[1]/32)!==cz)continue;
        const a=vertex(x,z),b=vertex(x,z+1),c=vertex(x+1,z),d=vertex(x+1,z+1);
        indices.push(a,b,c,c,b,d);
      }
      yield {positions,indices,uv};
    }
  }
  const result={paths,collision,vehicleCollision,groundHeight,groundTiles};
  layouts.set(course,result);
  return result;
}
