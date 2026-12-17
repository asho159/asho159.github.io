import {buildings, roads, green, coast, sea, piers, steps, pools} from './tracks/monaco-map.js?v=111';
import {elevationGrid, elevationSamples} from './tracks/monaco-elevation.js?v=110';

const SEA_LEVEL=-1.12;
const toward=(a,b,t)=>a+(b-a)*t;
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const smooth=(from,to,n)=>{const t=clamp((n-from)/(to-from),0,1);return t*t*(3-2*t);};
const roofs=[0x9d6f59,0x7f827e,0x71828a,0xb1a590,0x8d7666,0x4e615d,0xb1ae9e,0x79736a];
const landmarks={
  casino:{height:17.6,style:5,anchor:[-325.5,203]},
  paris:{height:23,style:5,anchor:[-280.9,186.2]},
  opera:{height:16,style:5},
  fairmont:{height:17,style:6,anchor:[-463,296],tunnelDeck:true},
  star:{height:22,style:6,tunnelDeck:true},
  rascasse:{height:7.1,style:0,anchor:[62.9,-530.4]},
  devote:{height:9,style:4,anchor:[239,12]},
  beau:{style:3},
  ermanno:{style:3},
  mirabeau:{style:3},
  yachtClub:{height:18.5,style:6},
};

function polygonContains(polygon,x,z){
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [ax,az]=polygon[i],[bx,bz]=polygon[j];
    if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
  }
  return inside;
}

function polygonBounds(points){
  const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
  const west=Math.min(...xs),east=Math.max(...xs),south=Math.min(...zs),north=Math.max(...zs);
  return {x:(west+east)/2,z:(south+north)/2,w:east-west,d:north-south};
}

function roadHeights(course){
  const sections=new Map(),step=48,n=course.points.length;
  for(const [points,width,closed] of [[course.points,course.width/2,true],[course.pitLane.points,course.pitLane.width/2,false]]){
    for(let i=0;i<points.length-(closed?0:1);i+=closed?2:3){
      const a=points[i],b=points[Math.min(i+(closed?2:3),points.length-1)];
      const span=Math.hypot(b.x-a.x,b.z-a.z);
      if(span<.01)continue;
      const road={a,b,span,width:a.halfWidth??width,station:i*course.length/n,main:closed};
      for(let u=Math.floor((Math.min(a.x,b.x)-100)/step);u<=Math.floor((Math.max(a.x,b.x)+100)/step);u++)
        for(let v=Math.floor((Math.min(a.z,b.z)-100)/step);v<=Math.floor((Math.max(a.z,b.z)+100)/step);v++){
          const key=u+','+v;
          if(!sections.has(key))sections.set(key,[]);
          sections.get(key).push(road);
        }
    }
  }
  return (x,z)=>{
    let distance=Infinity,best=null;
    for(const {a,b,span,width,station,main} of sections.get(Math.floor(x/step)+','+Math.floor(z/step))??[]){
      const dx=b.x-a.x,dz=b.z-a.z;
      const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(span*span),0,1);
      const gap=(x-a.x-dx*t)**2+(z-a.z-dz*t)**2;
      if(gap>=distance)continue;
      distance=gap;best={height:toward(a.y,b.y,t),width,station:station+t*span,main};
    }
    return best?{...best,distance:Math.sqrt(distance)}:null;
  };
}

export function monacoTerrain(course){
  const [x0,z0,cell,cols,demRows]=elevationGrid;
  const bytes=Uint8Array.from(atob(elevationSamples),byte=>byte.charCodeAt(0));
  const view=new DataView(bytes.buffer);
  const nearestRoad=roadHeights(course);
  function mappedHeight(x,z){
    const u=clamp((x-x0)/cell,0,cols-1),v=clamp((z-z0)/cell,0,demRows-1);
    const a=Math.min(cols-2,Math.floor(u)),b=Math.min(demRows-2,Math.floor(v));
    const ix=(b*cols+a)*2;
    return toward(toward(view.getInt16(ix,true),view.getInt16(ix+2,true),u-a),
      toward(view.getInt16(ix+cols*2,true),view.getInt16(ix+cols*2+2,true),u-a),v-b)*.5;
  }
  const isWater=(x,z)=>polygonContains(sea,x,z);
  function landHeight(x,z){
    const road=nearestRoad(x,z);
    const survey=Math.max(SEA_LEVEL+.52,mappedHeight(x,z));
    if(!road||road.distance>96)return survey;
    const flat=road.height-.14;
    return toward(flat,survey,smooth(road.width+2,86,road.distance));
  }
  function elevation(x,z){
    if(isWater(x,z)){
      const road=nearestRoad(x,z);
      if(!road||road.distance>road.width+3)return Math.min(SEA_LEVEL-1.65,mappedHeight(x,z));
    }
    return landHeight(x,z);
  }
  const originX=-2250,originZ=-1512,step=18,columns=208,rows=219;
  return {originX,originZ,step,columns,rows,landHeight,elevation,isWater,nearestRoad,
    refineNearPavement(x,z){const road=nearestRoad(x,z);return Boolean(road&&road.distance<32);},
    vertex:(i,j)=>elevation(originX+i*step,originZ+j*step)};
}

function meshWriter(T){
  const positions=[],uv=[],colors=[],indices=[];
  const tint=new T.Color();
  function face(vertices,source,color=0xffffff,triangles=[0,1,2,2,1,3]){
    const start=positions.length/3;
    tint.setHex(color);
    for(let i=0;i<vertices.length;i++){
      positions.push(...vertices[i]);
      uv.push(...source[i]);
      colors.push(tint.r,tint.g,tint.b);
    }
    for(const index of triangles)indices.push(start+index);
  }
  function slab(polygon,height,color,scale=.11){
    const shape=polygon.map(([x,z])=>new T.Vector2(x,z));
    // Use a consistent winding so the roof's face points upwards.
    const triangles=T.ShapeUtils.triangulateShape(shape,[]).flatMap(([a,b,c])=>[a,c,b]);
    if(triangles.length)face(polygon.map(([x,z])=>[x,typeof height==='number'?height:height(x,z),z]),
      polygon.map(([x,z])=>[x*scale,z*scale]),color,triangles);
  }
  function mesh(material,name){
    if(!indices.length)return null;
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const result=new T.Mesh(geometry,material);
    result.name=name;result.receiveShadow=true;
    return result;
  }
  return {face,slab,mesh};
}

function footprintBlocked(polygon,bounds,bottom,top,course,blocked){
  for(let i=0;i<polygon.length;i++){
    const [ax,az]=polygon[i],[bx,bz]=polygon[(i+1)%polygon.length];
    const span=Math.hypot(bx-ax,bz-az);
    if(span>.1&&blocked((ax+bx)/2,(az+bz)/2,.14,span,Math.atan2(bx-ax,bz-az),bottom,top))return true;
  }
  for(const points of [course.points,course.pitLane.points]){
    if(points.some(p=>p.y+3.5>=bottom&&p.y-.65<=top&&Math.abs(p.x-bounds.x)<=bounds.w/2&&
      Math.abs(p.z-bounds.z)<=bounds.d/2&&polygonContains(polygon,p.x,p.z)))return true;
  }
  return false;
}

function buildingGeometry(walls,solids,polygon,base,top,style,far){
  const roofColor=roofs[style];
  const [tileX,tileY]=[(style%4)*.25,Math.floor(style/4)*.5];
  const u0=tileX+.003,u1=tileX+.247,vTop=1-tileY-.006,vBottom=1-tileY-.494;
  const outer=polygon.reduce((sum,[x,z],i)=>{const [nx,nz]=polygon[(i+1)%polygon.length];return sum+x*nz-z*nx;},0)>0;
  for(let i=0;i<polygon.length;i++){
    const [ax,az]=polygon[i],[bx,bz]=polygon[(i+1)%polygon.length];
    const width=Math.hypot(bx-ax,bz-az),height=top-base;
    const cols=far?1:Math.max(1,Math.round(width/12));
    const rows=far?1:Math.max(1,Math.round(height/12));
    for(let col=0;col<cols;col++)for(let row=0;row<rows;row++){
      const a=col/cols,b=(col+1)/cols,y=base+height*row/rows,h=base+height*(row+1)/rows;
      const right=toward(u0,u1,far?1:clamp(Math.round(width/(cols*2.9))/4,.25,1));
      const up=toward(vBottom,vTop,far?1:clamp(Math.round(height/(rows*3.0))/4,.25,1));
      walls.face([[toward(ax,bx,a),y,toward(az,bz,a)],[toward(ax,bx,b),y,toward(az,bz,b)],
        [toward(ax,bx,a),h,toward(az,bz,a)],[toward(ax,bx,b),h,toward(az,bz,b)]],
        [[u0,vBottom],[right,vBottom],[u0,up],[right,up]],0xffffff,outer?[0,2,1,2,3,1]:[0,1,2,2,1,3]);
    }
  }
  solids?.slab(polygon,top,roofColor);
}

function coastlineWalls(walls,relief){
  coast.slice(0,-1).forEach(([ax,az],index)=>{
    const [bx,bz]=coast[index+1];
    const height=(x,z)=>Math.min(8,Math.max(-.18,relief.landHeight(x,z)));
    walls.face([[ax,SEA_LEVEL-.45,az],[bx,SEA_LEVEL-.45,bz],[ax,height(ax,az),az],[bx,height(bx,bz),bz]],
      [[0,0],[1,0],[0,1],[1,1]],0xa49c86);
  });
}

function detailLandmark({T,group,makeBatch,lit,lettering},name,polygon,base,top,bounds,blocked){
  const batch=makeBatch(T,group);
  const decor=landmarks[name];
  const b=(color,x,y,z,w,h,d,yaw=0,material)=>batch.box(color,x,y,z,w,h,d,yaw,material);
  const cone=new T.CylinderGeometry(.2,1,1,9);
  const dome=new T.SphereGeometry(1,12,6,0,Math.PI*2,0,Math.PI/2);
  const drum=new T.CylinderGeometry(1,1,1,10);
  const ring=bounds;
  const proposals=polygon.map(([ax,az],i)=>{
    const [bx,bz]=polygon[(i+1)%polygon.length];
    const l=Math.hypot(bx-ax,bz-az),x=(ax+bx)/2,z=(az+bz)/2;
    const vx=(bx-ax)/l,vz=(bz-az)/l;
    const sign=polygonContains(polygon,x-vz*.45,z+vx*.45)?-1:1;
    return {x,z,vx,vz,nx:-vz*sign,nz:vx*sign,l,angle:Math.atan2(-vz,vx)};
  }).filter(edge=>edge.l>6);
  const anchor=decor.anchor;
  const ordered=proposals.slice().sort((a,c)=>anchor?Math.hypot(a.x-anchor[0],a.z-anchor[1])-
    Math.hypot(c.x-anchor[0],c.z-anchor[1]):c.l-a.l);
  const front=ordered[0];
  function facade(edge,color,level,depth,h,full=.98){
    const {x,z,nx,nz,angle,l}=edge;
    const px=x+nx*depth*.35,pz=z+nz*depth*.35;
    if(!blocked(px,pz,l*full,depth,angle,level-h/2,level+h/2))
      b(color,px,level,pz,l*full,h,depth,angle);
  }
  if(name==='casino'||name==='paris'||name==='opera'){
    for(const edge of proposals){
      facade(edge,0xdac7aa,base+.85,.38,.66);
      facade(edge,0xf1ddba,top-1.4,.75,.27);
      facade(edge,0xc3baac,top-.13,.64,.52);
    }
  }
  if((name==='casino'||name==='paris'||name==='devote'||name==='rascasse')&&front){
    const {x,z,vx,vz,nx,nz,angle,l}=front;
    const stone=name==='rascasse'?0xe2af7f:0xe3cfaa;
    const roof=name==='rascasse'?0x844f3b:0x486063;
    const width=Math.min(l*.85,name==='rascasse'?16:21);
    if(!blocked(x+nx*1.1,z+nz*1.1,width,2.5,angle,base,base+4.3)){
      for(let i=0;i<3;i++)b(0xbbad9b,x+nx*(.7+i*.36),base+.15-i*.10,z+nz*(.7+i*.36),width,.23,1.55,angle);
      b(roof,x+nx*1.06,base+3.65,z+nz*1.06,width, .36,2.3,angle);
      for(let offset=-width*.43;offset<=width*.44;offset+=width*.216)
        batch.unit(drum,stone,x+vx*offset+nx*1.65,base+1.63,z+vz*offset+nz*1.65,.22,3.22,.22);
      const signs={casino:'CASINO DE MONTE-CARLO',paris:'HÔTEL DE PARIS',rascasse:'LA RASCASSE'};
      if(signs[name]){
        const board=new T.Mesh(new T.PlaneGeometry(width*.76,.61),
          lettering(T,signs[name],{width:512,height:72,background:name==='rascasse'?'#532c23':'#253b39',accent:'#e6c995'}));
        board.position.set(x+nx*2.3,base+3.66,z+nz*2.3);board.rotation.y=Math.atan2(nx,nz);group.add(board);
      }
    }
    if(name==='casino'){
      const cx=x-nx*10,cz=z-nz*10;
      if(polygonContains(polygon,cx,cz)){
        batch.unit(drum,0xc8b797,cx,top+1.28,cz,6.3,2.52,6.3);
        batch.unit(dome,0x516a60,cx,top+2.52,cz,6.3,5.1,6.3);
      }
    }
    if(name!=='rascasse'){
      const spacing=width*.32;
      for(const side of name==='devote'?[0]:[-1,1]){
        const cx=x+side*vx*spacing-nx*4.2,cz=z+side*vz*spacing-nz*4.2;
        const radius=name==='casino'?3.5:name==='paris'?2.65:1.85;
        if(!polygonContains(polygon,cx,cz))continue;
        batch.unit(drum,stone,cx,top+1.42,cz,radius,2.85,radius);
        batch.unit(dome,roof,cx,top+2.85,cz,radius,name==='devote'?2.8:3.9,radius);
        batch.unit(cone,0x6c7767,cx,top+6.7,cz,.19,1.8,.19);
      }
    }else if(polygonContains(polygon,ring.x,ring.z)){
      batch.unit(cone,roof,ring.x,top+1.23,ring.z,ring.w*.42,2.5,ring.d*.42,angle);
    }
  }
  if(['fairmont','star','beau','ermanno','mirabeau','yachtClub'].includes(name)){
    const light=name==='fairmont'?0xebe7dd:0xd7cfc3;
    const span=name==='mirabeau'||name==='ermanno'?5.9:3.15;
    for(const edge of proposals){
      if(edge.l<9)continue;
      for(let level=base+2.9;level<top;level+=span){
        facade(edge,light,level,1.10,.19);
        facade(edge,0x6f8183,level+.51,.72,.44,.94);
      }
      facade(edge,light,top+.19,1.42,.55);
    }
    if(name==='fairmont'){
      const label=lettering(T,'FAIRMONT MONTE-CARLO',{width:512,height:76,background:'#28343a',accent:'#e8ddba'});
      if(front){
        const {x,z,nx,nz,l}=front;
        const board=new T.Mesh(new T.PlaneGeometry(Math.min(l*.8,14),.88),label);
        board.position.set(x+nx*.36,top-1.36,z+nz*.36);board.rotation.y=Math.atan2(nx,nz);group.add(board);
      }
      const pool=[-493,293];
      b(0xe7e1d2,pool[0],top+.26,pool[1],25,.5,13,-.53);
      b(0x55a8ae,pool[0],top+.54,pool[1],20,.10,9,-.53);
    }
    if(name==='yachtClub'){
      const avenue=polygon.reduce((longest,a,i)=>{
        const b=polygon[(i+1)%polygon.length],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
        return length>longest.length?{length,angle:Math.atan2(a[1]-b[1],b[0]-a[0])}:longest;
      },{length:0,angle:0});
      const angle=avenue.angle;
      for(const [level,length,width] of [[1,86,11],[4,70,10],[7,49,8]]){
        b(0xf2f0e6,ring.x,top+level,ring.z,length,.38,width,angle);
        b(0x708d9d,ring.x,top+level+.54,ring.z,length*.96,1,width*.68,angle);
      }
    }
  }
  if(lit&&front&&anchor){
    for(const direction of [-1,1]){
      const x=front.x+front.nx*.31+front.vx*front.l*.36*direction;
      const z=front.z+front.nz*.31+front.vz*front.l*.36*direction;
      b(0xffdc9c,x,base+3,z,.21,.38,.21,0,lit);
    }
  }
  batch.finish();
}

function buildCity(context){
  const {T,group,course,relief,roadBlocked,map,night,gpu,castShadow}=context;
  const atlas=map(night?'monaco-facades-night.webp':'monaco-facades.webp');
  atlas.minFilter=T.LinearMipmapLinearFilter;
  const facade=new T.MeshStandardMaterial({map:atlas,roughness:.81,vertexColors:true,
    ...(night?{emissive:0xb7a382,emissiveMap:atlas,emissiveIntensity:.32}:{})});
  const matte=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.91});
  const cells=new Map(),occupied=[],details=[],models=[];
  const [tunnelStart,tunnelEnd]=course.roadTunnel;
  const roofsAboveTunnel=course.points.filter((_,index)=>{
    const m=index*course.length/course.points.length;
    return m>=tunnelStart&&m<=tunnelEnd;
  });
  for(const [id,name,mappedHeight,style,polygon] of buildings){
    const bounds=polygonBounds(polygon);
    const {x,z,w,d}=bounds,landmark=landmarks[name],height=landmark?.height??mappedHeight;
    const terrainLevels=polygon.map(([x,z])=>relief.landHeight(x,z)).sort((a,b)=>a-b);
    let base=terrainLevels[Math.floor(terrainLevels.length*.27)]-.28;
    if(landmark?.tunnelDeck){
      // Preserve the open road volume below the surveyed hotel footprint.
      const covered=roofsAboveTunnel.filter(p=>Math.abs(p.x-x)<w/2+5&&Math.abs(p.z-z)<d/2+5);
      if(covered.length)base=Math.max(base,Math.max(...covered.map(p=>p.y))+5.13);
    }
    const top=base+height;
    if(footprintBlocked(polygon,bounds,base,top,course,roadBlocked))continue;
    const foot=terrainLevels[0]-1.10;
    const foundation=!landmark?.tunnelDeck&&base-foot>.43&&
      !footprintBlocked(polygon,bounds,foot,base,course,roadBlocked)?foot:null;
    const key=Math.floor(x/150)+','+Math.floor(z/150);
    if(!cells.has(key))cells.set(key,{buildings:[]});
    cells.get(key).buildings.push({polygon,base,top,foundation,style:landmark?.style??style});
    if(landmark)models.push({name,polygon,base,top,bounds});
    occupied.push([x,z,w/2,d/2]);
  }
  for(const {buildings} of cells.values()){
    const coveredByLOD=buildings.some(b=>b.polygon.some(([x,z])=>relief.nearestRoad(x,z)?.distance<80));
    const solid=meshWriter(T),facades=meshWriter(T);
    for(const {polygon,base,top,foundation,style} of buildings){
      if(foundation!==null)for(let i=0;i<polygon.length;i++){
        const [ax,az]=polygon[i],[bx,bz]=polygon[(i+1)%polygon.length];
        solid.face([[ax,foundation,az],[bx,foundation,bz],[ax,base,az],[bx,base,bz]],
          [[0,0],[1,0],[0,1],[1,1]],0x9a9283);
      }
      // Keep the same silhouette and window spacing at all distances along the circuit.
      buildingGeometry(facades,solid,polygon,base,top,style,!coveredByLOD);
    }
    const roof=solid.mesh(matte,'Monaco roof profiles');
    roof.castShadow=castShadow&&coveredByLOD;group.add(roof);
    const walls=facades.mesh(facade,'Monaco block façades');
    walls.castShadow=castShadow&&coveredByLOD;group.add(walls);
  }
  for(const {name,polygon,base,top,bounds} of models){
    const detail=new T.Group();detail.name=name+' architectural details';
    detailLandmark({...context,group:detail},name,polygon,base,top,bounds,roadBlocked);
    const proxy=new T.Group();proxy.visible=true;
    detail.visible=false;group.add(detail,proxy);
    details.push({mesh:detail,far:proxy,x:bounds.x,z:bounds.z,radius:gpu?315:215});
  }
  return {occupied,details,models};
}

function addHarbour(context,waterfront){
  const {T,group,relief,map,makeBatch,roadBlocked,night,gpu}=context;
  const ripple=map('canal-water.webp');
  ripple.wrapS=ripple.wrapT=T.RepeatWrapping;
  const water=new T.MeshStandardMaterial({map:ripple,vertexColors:true,roughness:.34,metalness:gpu?.29:.06,
    color:night?0x668c99:0xa2d3dc,side:T.DoubleSide,envMapIntensity:.75});
  const seaMesh=meshWriter(T);
  seaMesh.slab(sea,SEA_LEVEL,0x6795a4,.024);
  group.add(seaMesh.mesh(water,'Mediterranean and Port Hercule'));
  group.userData.updateMonacoWater=time=>{
    ripple.offset.set((time*.0019)%1,(time*.0031)%1);
  };
  const quay=meshWriter(T),pavedQuay=meshWriter(T);
  coastlineWalls(quay,relief);
  coast.slice(0,-1).forEach(([ax,az],index)=>{
    const [bx,bz]=coast[index+1],length=Math.hypot(bx-ax,bz-az);
    if(length<.24||az>95||az< -560)return;
    const nx=(bz-az)/length,nz=(ax-bx)/length,x=(ax+bx)/2,z=(az+bz)/2;
    const direction=relief.isWater(x+nx*2,z+nz*2)?-1:1;
    const dx=nx*direction*7.5,dz=nz*direction*7.5;
    if(relief.isWater(x+dx,z+dz))return;
    const corners=[[ax,az],[bx,bz],[ax+dx,az+dz],[bx+dx,bz+dz]];
    const vertices=corners.map(([x,z])=>[x,Math.max(-.26,Math.min(4.15,relief.landHeight(x,z)))+.11,z]);
    pavedQuay.face(vertices,corners.map(([x,z])=>[x*.22,z*.22]),0xb6b1a1);
  });
  const apron=pavedQuay.mesh(new T.MeshStandardMaterial({map:context.concrete,color:0xb0aaa0,
    vertexColors:true,roughness:.96,side:T.DoubleSide}),'Mapped land');
  if(apron)group.add(apron);
  const quays=new T.MeshStandardMaterial({vertexColors:true,roughness:.87,side:T.DoubleSide});
  const bath=new T.MeshStandardMaterial({vertexColors:true,roughness:.40,side:T.DoubleSide});
  const poolWater=meshWriter(T),pierBounds=[];
  for(const [id,polygon] of piers){
    const bounds=polygonBounds(polygon);
    if(!relief.isWater(bounds.x,bounds.z))continue;
    const top=id===94399434?.35:-.20;
    quay.slab(polygon,top,0xc4bba7);
    for(let i=0;i<polygon.length;i++){
      const [ax,az]=polygon[i],[bx,bz]=polygon[(i+1)%polygon.length];
      quay.face([[ax,SEA_LEVEL-.08,az],[bx,SEA_LEVEL-.08,bz],[ax,top,az],[bx,top,bz]],[[0,0],[1,0],[0,1],[1,1]],0x9c9687);
    }
    pierBounds.push({id,polygon,...bounds});
  }
  const batch=makeBatch(T,group);
  const clear=(x,z,w,d,a,y,h)=>!roadBlocked(x,z,w,d,a,y,y+h);
  for(const [id,polygon] of pools){
    if(id!==167625723)continue;
    const {x,z,w,d}=polygonBounds(polygon);
    const angle=-.178,deck=1.35;
    if(clear(x,z,w+3,d+4,angle,0,deck))
      batch.box(0xded7c8,x,deck-.18,z,23,.38,55,angle);
    poolWater.slab(polygon,deck+.065,0x319eb7);
    for(let lane=-8;lane<=8;lane+=2){
      const px=x+lane*Math.cos(angle),pz=z-lane*Math.sin(angle);
      batch.box(0xd1e8e4,px,deck+.071,pz,.065,.015,47,angle);
    }
    for(const side of [-1,1]){
      const px=x+side*11.5,pz=z+side*2;
      if(!clear(px,pz,1.5,46,angle,deck,1.5))continue;
      for(let k=-18;k<=18;k+=4.5){
        batch.box(0xb49e7d,px+k*Math.sin(angle),deck+.42,pz+k*Math.cos(angle),1.25,.20,2.58,angle);
      }
    }
  }
  const hull=new T.BoxGeometry(1,1,1);
  const vertex=hull.attributes.position;
  for(let i=0;i<vertex.count;i++){
    const bow=vertex.getZ(i)>.4;
    vertex.setX(i,vertex.getX(i)*(bow?.23:vertex.getY(i)<0?.62:1));
    if(bow)vertex.setY(i,vertex.getY(i)+.14);
  }
  hull.computeVertexNormals();
  const decks=new T.CylinderGeometry(.77,1,1,8),mast=new T.CylinderGeometry(1,1,1,5);
  const shade=new T.MeshBasicMaterial({transparent:true,opacity:.21,depthWrite:false,color:0x19323e});
  if(gpu&&waterfront.length){
    // Soft projected waterfront highlights follow the facades above the sea.
    // Clip every strip to the shoreline; no render-to-texture pass is needed.
    const reflections=meshWriter(T);
    for(const {polygon,top,base} of waterfront)for(let i=0;i<polygon.length;i++){
      const [ax,az]=polygon[i],[bx,bz]=polygon[(i+1)%polygon.length],span=Math.hypot(bx-ax,bz-az);
      if(span<5)continue;
      const nx=-(bz-az)/span,nz=(bx-ax)/span,x=(ax+bx)*.5,z=(az+bz)*.5;
      const sign=relief.isWater(x+nx*19,z+nz*19)?1:-1;
      const width=Math.min(26,(top-base)*.84);
      for(let band=0;band<3;band++){
        const near=19+band*width/3,far=near+width/3;
        const points=[[ax+nx*sign*near,az+nz*sign*near],[bx+nx*sign*near,bz+nz*sign*near],
          [ax+nx*sign*far,az+nz*sign*far],[bx+nx*sign*far,bz+nz*sign*far]];
        if(!points.every(([x,z])=>relief.isWater(x,z)))continue;
        reflections.face(points.map(([x,z])=>[x,SEA_LEVEL+.009,z]),points.map(([x,z])=>[x*.055,z*.17]),
          [0xd5cdbd,0x9fabaa,0x6f898a][band]);
      }
    }
    const sheen=reflections.mesh(new T.MeshBasicMaterial({map:ripple,vertexColors:true,color:0xaec3c0,
      transparent:true,opacity:night?.12:.19,depthWrite:false,side:T.DoubleSide}),'Waterfront reflections');
    if(sheen)group.add(sheen);
  }
  const boats=[];
  for(const {id,polygon,x,z,w,d} of pierBounds){
    if(x< -390||z>3||z< -471)continue;
    let edge=null,span=0;
    for(let i=0;i<polygon.length;i++){
      const a=polygon[i],b=polygon[(i+1)%polygon.length],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if(length>span){span=length;edge=[a,b];}
    }
    if(span<14||Math.max(w,d)>180)continue;
    const [a,b]=edge,dx=(b[0]-a[0])/span,dz=(b[1]-a[1])/span;
    for(const side of [-1,1])for(let along=9;along<span-3;along+=9.3){
      const length=18+(id%5)*3+(along>20?2:0),width=length*.195;
      const cx=a[0]+dx*along-dz*side*(length*.54+4.0);
      const cz=a[1]+dz*along+dx*side*(length*.54+4.0);
      if(![.14,.67,1].every(scale=>relief.isWater(cx+dz*side*length*(scale-.5),cz-dx*side*length*(scale-.5))))continue;
      if(boats.some(([x,z])=>Math.hypot(cx-x,cz-z)<Math.max(9,width+2))||
        pierBounds.some(({polygon})=>polygonContains(polygon,cx,cz)))continue;
      const angle=Math.atan2(-dz*side,dx*side);
      boats.push([cx,cz]);
      batch.box(0x19303e,cx+.24,SEA_LEVEL+.013,cz-.28,width*1.33,.013,length*1.07,angle,shade);
      batch.unit(hull,id%3?0xe9e8df:0xd4dadd,cx,SEA_LEVEL+.79,cz,width,1.91,length,angle);
      batch.unit(hull,0x696450,cx,SEA_LEVEL+1.72,cz,width*.79,.15,length*.87,angle);
      batch.unit(decks,0x567681,cx,SEA_LEVEL+2.35,cz,width*.39,1.28,length*.33,angle);
      batch.unit(decks,0xf2eee3,cx,SEA_LEVEL+3.07,cz,width*.42,.26,length*.36,angle);
      if(length>24){
        batch.unit(decks,0xf8f3e6,cx,SEA_LEVEL+3.67,cz,width*.30,.93,length*.25,angle);
        batch.unit(mast,0xccccba,cx,SEA_LEVEL+5.04,cz,.064,2.4,.064);
      }
    }
  }
  for(const point of [[2255,1,6],[2390,-1,7],[2645,1,7],[2747,1,5]]){
    const [station,side,banks]=point;
    const p=context.course.points[Math.round(station/context.course.length*context.course.points.length)];
    const yaw=Math.atan2(p.dz,-p.dx),width=station===2255?38:32;
    for(let row=0;row<banks;row++){
      const offset=side*(p.halfWidth+6.0+row*.94);
      const x=p.x+p.dz*offset,z=p.z-p.dx*offset,y=p.y+.31+row*.46;
      if(clear(x,z,width,.88,yaw,p.y,y+.22-p.y))
        batch.box(row%2?0x5e7489:0x70889d,x,y,z,width,.4,.86,yaw);
    }
  }
  batch.finish();
  const quayMesh=quay.mesh(quays,'Quay walls and gangways');
  if(quayMesh)group.add(quayMesh);
  const basin=poolWater.mesh(bath,'Stade Nautique Rainier III');
  if(basin)group.add(basin);
}

function buildStreets(context){
  const {T,group,course,relief,roadBlocked,makeBatch,lit}=context;
  const asphalt=new T.MeshStandardMaterial({map:context.aggregate,color:0x767371,roughness:.94,
    side:T.DoubleSide,vertexColors:true});
  const stone=new T.MeshStandardMaterial({map:context.concrete,color:0xbeb6a5,roughness:.96,
    side:T.DoubleSide,vertexColors:true});
  const grass=new T.MeshStandardMaterial({map:context.verge,color:0x66804c,roughness:1,
    side:T.DoubleSide,vertexColors:true});
  const path=meshWriter(T),pavement=meshWriter(T),gardens=meshWriter(T);
  function roadSegment(writer,ax,az,bx,bz,aw,bw,raised,color){
    const len=Math.hypot(bx-ax,bz-az);
    if(len<.18)return;
    const nx=-(bz-az)/len,nz=(bx-ax)/len;
    const quad=[[ax+nx*aw,az+nz*aw],[bx+nx*bw,bz+nz*bw],[ax-nx*aw,az-nz*aw],[bx-nx*bw,bz-nz*bw]];
    const vertices=quad.map(([x,z])=>[x,relief.elevation(x,z)+raised,z]);
    if(vertices.some(([x,y,z])=>y<SEA_LEVEL+.25))return;
    const cx=(ax+bx)/2,cz=(az+bz)/2;
    if(roadBlocked(cx,cz,Math.max(aw,bw)*2,len,Math.atan2(bx-ax,bz-az),
      Math.min(...vertices.map(v=>v[1]))-.15,Math.max(...vertices.map(v=>v[1]))+.15))return;
    writer.face(vertices,quad.map(([x,z])=>[x*.18,z*.18]),color);
  }
  for(const [width,route] of roads){
    for(let i=0;i<route.length-1;i++){
      const [ax,az]=route[i],[bx,bz]=route[i+1];
      const length=Math.hypot(bx-ax,bz-az),count=Math.max(1,Math.ceil(length/8));
      for(let j=0;j<count;j++){
        const a=j/count,b=(j+1)/count;
        const x1=toward(ax,bx,a),x2=toward(ax,bx,b),z1=toward(az,bz,a),z2=toward(az,bz,b);
        roadSegment(pavement,x1,z1,x2,z2,width/2+.82,width/2+.82,.103,0xb8aa98);
        roadSegment(path,x1,z1,x2,z2,width/2,width/2,.134,0xd3ceca);
      }
    }
  }
  for(const [,polygon] of green)
    gardens.slab(polygon,(x,z)=>relief.landHeight(x,z)+.16,0xd6cfb2);
  const batch=makeBatch(T,group),treeTrunk=new T.CylinderGeometry(.76,1,1,6);
  const frond=new T.SphereGeometry(1,7,3);
  for(const [s,side] of [[217,-1],[274,1],[342,-1],[455,-1],[638,-1],[792,1],[871,-1],[931,1],[1248,1],[1274,1],
    [1427,-1],[2039,-1],[2270,1],[2350,1],[2470,-1],[2569,-1],[2666,1],[2975,1],[3145,-1],[3260,1]]){
    const p=course.points[Math.round(s/course.length*course.points.length)],offset=side*(p.halfWidth+3.13);
    const x=p.x+p.dz*offset,z=p.z-p.dx*offset,y=Math.max(p.y-.2,relief.elevation(x,z));
    if(relief.isWater(x,z)||roadBlocked(x,z,.8,.8,0,y,y+7))continue;
    const period=6.3;
    batch.unit(treeTrunk,0x414e51,x,y+period/2,z,.092,period,.092);
    batch.box(0x45525a,x-p.dz*side*.42,y+period,z+p.dx*side*.42,.92,.125,.24,Math.atan2(p.dx,p.dz));
    if(lit)batch.box(0xffdc9a,x-p.dz*side*.66,y+period-.075,z+p.dx*side*.66,.37,.062,.17,Math.atan2(p.dx,p.dz),lit);
  }
  const palms=[[-319,233,8],[-303,227,6.7],[-284,237,7.8],[-303,249,7.5],
    [-467,316,5.2],[-455,307,6.1],[-474,307,5.8],[149,-282,6.2],[144,-324,6.7],[192,-358,6.8]];
  for(const [x,z,h] of palms){
    const y=relief.landHeight(x,z);
    if(roadBlocked(x,z,2.6,2.6,0,y,y+h+1))continue;
    batch.unit(treeTrunk,0x746249,x,y+h/2,z,.26,h,.26);
    for(let f=0;f<7;f++){
      const angle=f*Math.PI*2/7;
      batch.unit(frond,f%2?0x4a6845:0x658452,x+Math.sin(angle)*.98,y+h+.14,z+Math.cos(angle)*.98,.34,.13,1.36,angle);
    }
  }
  // Roadside masonry and pavement follow the existing grades without
  // introducing a new driving surface or collision object.
  for(const [first,last,side] of [[239,570,-1],[629,803,-1],[1208,1263,-1],[1324,1380,1],[1949,2046,-1]]){
    const start=Math.round(first/course.length*course.points.length),end=Math.round(last/course.length*course.points.length);
    for(let i=start;i<end;i+=3){
      const a=course.points[i],b=course.points[Math.min(i+3,end)];
      const offset=side*(a.halfWidth+3.35),x=(a.x+b.x)*.5+a.dz*offset,z=(a.z+b.z)*.5-a.dx*offset;
      const low=(a.y+b.y)*.5-.18,len=Math.hypot(a.x-b.x,a.z-b.z),yaw=Math.atan2(b.x-a.x,b.z-a.z);
      const high=Math.max(low+1.02,Math.min(low+5.3,relief.landHeight(x+a.dz*side*8,z-a.dx*side*8)));
      if(roadBlocked(x,z,.72,len,yaw,low,high))continue;
      batch.box(0xa59d8c,x,(low+high)*.5,z,.57,high-low,len+.06,yaw);
      batch.box(0xc8beaa,x,high,z,.78,.18,len+.09,yaw);
      for(let level=low+.69;level<high-.15;level+=.72)
        batch.box(0x8e877b,x-a.dz*.28*side,level,z-a.dx*.28*side,.09,.075,len,yaw);
    }
  }
  const pit=course.pitLane;
  const from=pit.garageRange[0].index,to=pit.garageRange[1].index;
  for(let i=from;i<to;i+=8){
    const a=pit.points[i],b=pit.points[Math.min(i+8,to)],len=Math.hypot(b.x-a.x,b.z-a.z);
    const yaw=Math.atan2(b.x-a.x,b.z-a.z),y=(a.y+b.y)*.5,offset=pit.garageSide*(pit.width*.5+3.65);
    const x=(a.x+b.x)*.5+a.dz*offset,z=(a.z+b.z)*.5-a.dx*offset;
    if(roadBlocked(x,z,5.7,len,yaw,y,y+6.95))continue;
    batch.box(0x676d6b,x,y+1.57,z,5.15,3.15,len*.998,yaw);
    batch.box(0xd9d8cb,x,y+3.36,z,5.85,.44,len+.045,yaw);
    batch.box(0x76919b,x,y+5.13,z,5.35,2.78,len*.96,yaw);
    batch.box(0xe3e0d5,x,y+6.69,z,5.92,.37,len+.04,yaw);
    const direction=-pit.garageSide;
    for(const d of [-.31,.02,.35]){
      const bx=x+a.dz*direction*2.7+a.dx*len*d,bz=z-a.dx*direction*2.7+a.dz*len*d;
      batch.box(0xc2c4bd,bx,y+5.12,bz,.10,2.79,.18,yaw);
    }
  }
  for(const route of steps)for(let i=0;i<route.length-1;i++){
    const [ax,az]=route[i],[bx,bz]=route[i+1],length=Math.hypot(bx-ax,bz-az),count=Math.ceil(length/.67);
    const yaw=Math.atan2(bx-ax,bz-az),start=relief.landHeight(ax,az),finish=relief.landHeight(bx,bz);
    for(let n=0;n<count;n++){
      const t=(n+.5)/count,x=toward(ax,bx,t),z=toward(az,bz,t),y=toward(start,finish,t);
      if(!roadBlocked(x,z,1.75,length/count,yaw,y-.2,y+.15))batch.box(0xb6ac9b,x,y,z,1.75,.29,length/count+.03,yaw);
    }
  }
  batch.finish();
  for(const [writer,material,name] of [[path,asphalt,'Mapped city roads'],[pavement,stone,'Mapped sidewalks'],[gardens,grass,'Mapped gardens']]){
    const result=writer.mesh(material,'Mapped land');
    if(result){result.userData.feature=name;group.add(result);}
  }
}

export function buildMonacoScenery(context){
  const city=buildCity(context);
  addHarbour(context,city.models.filter(model=>['fairmont','star','yachtClub'].includes(model.name)));
  buildStreets(context);
  for(const [id,polygon] of pools)if(id===167625723){
    const {x,z,w,d}=polygonBounds(polygon);
    city.occupied.push([x,z,w/2+4,d/2+4]);
  }
  return city;
}

export function buildMonacoTunnel({T,group,course,makeBatch,concrete,castShadow,gpu}){
  const {points,length,roadTunnel,portierCover}=course;
  const [from,to]=roadTunnel.map(m=>Math.round(m/length*points.length));
  const walls=new T.MeshStandardMaterial({map:concrete,vertexColors:true,side:T.DoubleSide,roughness:.93});
  const fixtures=new T.MeshBasicMaterial({color:0xffffff,vertexColors:true,toneMapped:false,side:T.DoubleSide});
  const batch=makeBatch(T,group),height=4.65;
  const by=(p,offset,y)=>[p.x+p.dz*offset,p.y+y,p.z-p.dx*offset];
  const [portierEntry,portierExit]=portierCover.map(m=>Math.round(m/length*points.length));
  const deck=meshWriter(T);
  for(let i=portierEntry;i<portierExit;i++){
    const a=points[i],b=points[i+1],spanA=a.halfWidth+1.8,spanB=b.halfWidth+1.8;
    deck.face([by(a,-spanA,5.2),by(b,-spanB,5.2),by(a,spanA,5.2),by(b,spanB,5.2)],
      [[0,0],[0,1],[1,0],[1,1]],0x8d8b85);
  }
  const portierDeck=deck.mesh(walls,'Monaco Portier overpass');
  portierDeck.castShadow=castShadow;group.add(portierDeck);
  for(const i of [portierEntry,portierExit]){
    const p=points[i],yaw=Math.atan2(p.dx,p.dz),span=p.halfWidth+1.8;
    batch.box(0xa6a19b,p.x,p.y+5.62,p.z,span*2.12,.86,.9,yaw);
    for(const side of [-1,1]){
      const [x,y,z]=by(p,side*span,2.59);
      batch.box(0x92908b,x,y,z,.56,5.18,.96,yaw);
    }
  }
  for(let start=from;start<to;start+=20){
    const shell=meshWriter(T),lights=meshWriter(T),duct=meshWriter(T);
    const end=Math.min(start+20,to);
    for(let i=start;i<end;i++){
      const a=points[i],b=points[i+1],aw=a.halfWidth+1.03,bw=b.halfWidth+1.03;
      const shade=toward(.60,1,1-smooth(0,11,Math.min(i-from,to-i)));
      const tint=new T.Color(0x9f8b76).multiplyScalar(shade).getHex();
      const uv0=(i-from)*.54,uv1=uv0+.54;
      const strip=[[uv0,0],[uv1,0],[uv0,1],[uv1,1]];
      shell.face([by(a,-aw,height),by(b,-bw,height),by(a,aw,height),by(b,bw,height)],strip,tint);
      const oceanWindow=i>from+18&&i<to-24&&i%6!==0;
      for(const side of [-1,1]){
        const edges=side===1&&oceanWindow?[[.03,1.42],[3.72,height]]:[[.03,height]];
        for(const [low,high] of edges)
          shell.face([by(a,aw*side,low),by(b,bw*side,low),by(a,aw*side,high),by(b,bw*side,high)],strip,tint);
        const led=side*3.1;
        duct.face([by(a,led-.28,height-.03),by(b,led-.28,height-.03),
          by(a,led+.28,height-.03),by(b,led+.28,height-.03)],strip,0x61594d);
        if(i>from+2&&i<to-2)
          lights.face([by(a,led-.069,height-.052),by(b,led-.069,height-.052),
            by(a,led+.069,height-.052),by(b,led+.069,height-.052)],strip,0xffc76b);
      }
    }
    const concreteShell=shell.mesh(walls,'Monaco tunnel wall and ceiling');
    concreteShell.castShadow=castShadow;group.add(concreteShell);
    const trim=duct.mesh(walls,'Tunnel conduits'),light=lights.mesh(fixtures,'Tunnel amber light strips');
    if(trim)group.add(trim);
    if(light)group.add(light);
  }
  for(const i of [from,to]){
    const p=points[i],span=p.halfWidth+1.34,yaw=Math.atan2(p.dx,p.dz);
    batch.box(0xb9b2a3,p.x,p.y+height+.36,p.z,span*2.40,.74,1.9,yaw);
    for(const side of [-1,1]){
      const [x,y,z]=by(p,span*side,2.34);
      batch.box(0xb7ada0,x,y,z,.59,4.68,1.66,yaw);
    }
  }
  batch.finish();

  // Baked luminaire pools also give the software and low-detail views a gradual transition.
  const floor=meshWriter(T);
  for(let i=from;i<to;i++){
    const a=points[i],b=points[i+1],aw=a.halfWidth,bw=b.halfWidth;
    const v=(i-from)/(to-from),next=(i+1-from)/(to-from);
    floor.face([by(a,-aw,.007),by(b,-bw,.007),by(a,aw,.007),by(b,bw,.007)],[[0,v],[0,next],[1,v],[1,next]]);
  }
  const canvas=document.createElement('canvas');
  canvas.width=8;canvas.height=128;
  const paint=canvas.getContext('2d'),fade=paint.createLinearGradient(0,0,0,128);
  for(const [at,alpha] of [[0,0],[.1,.48],[.22,.89],[.77,.89],[.91,.51],[1,0]])
    fade.addColorStop(at,'rgba(135,84,37,'+alpha+')');
  paint.fillStyle=fade;paint.fillRect(0,0,8,128);
  const glow=new T.CanvasTexture(canvas);glow.colorSpace=T.SRGBColorSpace;
  const pool=floor.mesh(new T.MeshBasicMaterial({map:glow,transparent:true,
    opacity:gpu?.25:.43,depthWrite:false,side:T.DoubleSide}),'Tunnel warm road light');
  pool.renderOrder=2;group.add(pool);
}
