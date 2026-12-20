import {monacoKerb,kerbElevation} from './monaco-safety.js';
import {buildMonacoBarriers} from './monaco-barriers.js?v=43';
import {buildMonacoScenery,buildMonacoTunnel,monacoTerrain} from './monaco-scenery.js?v=43';
import {buildWorldScenery,worldTerrain} from './world-circuit-scenery.js?v=107';
import {createRoadClearance} from './structure-clearance.js';
import {buildYeonggwangScenery,yeonggwangElevation,yeonggwangWoodland,yeonggwangSceneryIndex,yeonggwangLandmarks,yeonggwangOuterExtra} from './yeonggwang-scenery.js?v=47';
import {lowerGroundUnderRoad} from './track-ground.js?v=43';
import {guardrails,monacoPitWall} from './guardrails.js?v=47';
import {buildRunoffHeight,buildGroundMeshHeight} from './time-attack-ground.js?v=43';
import {createMonzaEscape} from './monza-escape.js?v=86';
import {grandPrixPitSpeedZone,teamPitBoxes} from './gp-pit.js?v=26';
import {addWetSurface} from './wet-visuals.js?v=43';
import {roadBank,curbProfile} from './gp-surface.js';
import {buildVegetation,SEASONS} from './vegetation.js?v=44';
import {nearestPit} from './pit-lane.js?v=25';
import {buildCanalScenery} from './canal-scenery.js';
import {createSpaTerrain} from './tracks/spa-terrain.js';
import {buildMonzaScenery,monzaRelief} from './monza-scenery.js?v=96';
import {monzaBarrier,monzaTireWalls,sectionValue} from './tracks/monza-environment.js';
import {createSpielbergTerrain,spielbergWoodland} from './tracks/red-bull-ring-terrain.js';
import {addSpielbergMountainTerrain,buildSpielbergScenery} from './red-bull-ring-scenery.js?v=96';

// All static road geometry shares the sampling used by the timing gates.
function surface(T,positions,indices,uv,material,tints) {
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  if(uv.length)geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  if(tints)geo.setAttribute('color',new T.Float32BufferAttribute(tints,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const result=new T.Mesh(geo,material);
  result.receiveShadow=true;
  return result;
}

function ribbon(T,points,material,options) {
  const {left,right,y=.002,from=0,to=points.length,period=8,colorAt,offsetAt,widthBase,phase=from,gradeEdge,meterUV,crossCuts=1,skipSegment}=options;
  const positions=[],indices=[],uv=[],tints=colorAt?[]:null;
  for(let i=from;i<to;i++)if(!skipSegment?.(i))for(let row=0;row<crossCuts;row++){
    const k=positions.length/3,v=(i-phase)%period/period;
    const a=row/crossCuts,b=(row+1)/crossCuts;
    for(const [step,u,vv] of [[i,a,v],[i,b,v],[i+1,a,v+1/period],[i+1,b,v+1/period]]) {
      const offset=left+(right-left)*u;
      const p=points[step%points.length];
      const adjusted=widthBase?offset+Math.sign(offset)*(p.halfWidth-widthBase):offset;
      const shift=adjusted+(offsetAt?offsetAt(step,adjusted):0);
      const x=p.x+p.dz*shift,z=p.z-p.dx*shift;
      const height=gradeEdge?gradeEdge(p,x,z,offset,step,shift):p.y??0;
      positions.push(x,height+y-(p.bank??0)*shift,z);
      uv.push(meterUV?x/meterUV:u,meterUV?z/meterUV:vv);
      if(tints){const col=colorAt(x,z);tints.push(col.r,col.g,col.b);}
    }
    indices.push(k,k+2,k+1,k+1,k+2,k+3);
  }
  return surface(T,positions,indices,uv,material,tints);
}

export const CURB_OUTSIDE=.64;

function raisedCurb(T,points,material,from,to,side,half,variable,lightPaint=0xe9e5d9,kerb=null) {
  const pos=[],idx=[],uv=[],tints=[];
  const profile=kerb?.profile??curbProfile;
  const substeps=kerb?4:1;
  const shades=[new T.Color(0xb52b29),new T.Color(lightPaint)];
  const count=points.length;
  for(let slice=from*substeps;slice<to*substeps;slice++){
    const i=slice/substeps,color=shades[Math.floor((i-from)*(kerb?1.25:1))%2],base=pos.length/3;
    for(const j of [i,i+1/substeps]){
      const a=points[Math.floor(j)%count],b=points[(Math.floor(j)+1)%count],t=j%1;
      const p=kerb?Object.fromEntries(['x','y','z','dx','dz','halfWidth'].map(key=>[key,a[key]+(b[key]-a[key])*t])):a;
      const edge=variable?p.halfWidth:half;
      const taper=Math.min(1,(j-from)/2,(to-j)/2);
      for(const [offset,raise] of profile){
        const across=kerb?offset*kerb.width:offset;
        const lateral=side*(edge+across);
        const elevation=kerb?kerbElevation(kerb,j,across):raise*taper;
        pos.push(p.x+p.dz*lateral,(p.y??0)+elevation+.003-(p.bank??0)*lateral,p.z-p.dx*lateral);
        uv.push(offset/.58,(j-from)*.71);
        tints.push(color.r,color.g,color.b);
      }
    }
    for(let k=0;k<profile.length-1;k++){
      const a=base+k,b=a+profile.length;
      if(side>0)idx.push(a,b,a+1,a+1,b,b+1);
      else idx.push(a,a+1,b,a+1,b+1,b);
    }
  }
  return surface(T,pos,idx,uv,material,tints);
}

function makeBatch(T,root,castShadow=false) {
  const groups=new Map(),cube=new T.BoxGeometry(1,1,1),rod=new T.CylinderGeometry(1,1,1,8);
  const upright=new T.Vector3(0,1,0),delta=new T.Vector3(),transform=new T.Object3D();
  const matte=new T.MeshStandardMaterial({roughness:.83});
  const metal=new T.MeshStandardMaterial({roughness:.47,metalness:.32});
  function add(shape,color,material=matte) {
    transform.updateMatrix();
    if(!groups.has(shape))groups.set(shape,new Map());
    const byMat=groups.get(shape);
    if(!byMat.has(material))byMat.set(material,[]);
    byMat.get(material).push([transform.matrix.clone(),new T.Color(color)]);
  }
  function unit(shape,color,x,y,z,w,h,d,yaw=0,material=matte) {
    transform.position.set(x,y,z);transform.scale.set(w,h,d);
    transform.rotation.set(0,yaw,0);add(shape,color,material);
  }
  function box(color,x,y,z,w,h,d,yaw=0,material=matte){unit(cube,color,x,y,z,w,h,d,yaw,material);}
  function tube(color,ax,ay,az,bx,by,bz,r,material=metal) {
    delta.set(bx-ax,by-ay,bz-az);
    const length=delta.length();
    transform.position.set((ax+bx)/2,(ay+by)/2,(az+bz)/2);
    transform.scale.set(r,length,r);
    transform.quaternion.setFromUnitVectors(upright,delta.normalize());
    add(rod,color,material);
  }
  function finish() {
    for(const [geometry,byMat] of groups)for(const [material,items] of byMat) {
      const obj=new T.InstancedMesh(geometry,material,items.length);
      items.forEach(([matrix,color],i)=>{obj.setMatrixAt(i,matrix);obj.setColorAt(i,color);});
      obj.receiveShadow=true;
      obj.castShadow=castShadow&&!material.transparent;
      obj.computeBoundingSphere();
      root.add(obj);
    }
  }
  return {unit,box,tube,finish,metal,matte};
}

function terrain(T,group,tex,points,tint,elevation) {
  const pos=[],idx=[],uv=[],tints=[];
  const step=17,count=elevation?64:38,center=count/2;
  for(let i=0;i<count;i++)for(let j=0;j<count;j++){
    const k=pos.length/3;
    for(const [a,b] of [[0,0],[0,1],[1,0],[1,1]]) {
      const x=(i+a-center)*step, z=(j+b-center)*step;
      const tint=.82+.07*Math.sin(x*.023+z*.07)+.06*Math.sin(x*.074-z*.04);
      let height;
      if(elevation)height=elevation(x,z);
      else{
        const distance=Math.sqrt(points.reduce((closest,p)=>Math.min(closest,(p.x-x)**2+(p.z-z)**2),Infinity));
        height=-.055+T.MathUtils.smoothstep(distance,45,125)*(.7*Math.sin(x*.052)*Math.cos(z*.044)+.42*Math.cos((x+z)*.023));
      }
      pos.push(x,height,z);uv.push(a,b);tints.push(tint,tint,tint);
    }
    idx.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  group.add(surface(T,pos,idx,uv,new T.MeshStandardMaterial({map:tex,roughness:1,vertexColors:true,color:tint}),tints));
}

function woodlandBackdrop(T,group,map,signature,tint){
  const cx=signature?-48:32,cz=10,radius=315;
  const positions=[],indices=[],uv=[];
  const sections=64,tiles=4;
  for(let i=0;i<sections;i++){
    const k=positions.length/3,repeat=Math.floor(i/(sections/tiles));
    for(const [n,h,v] of [[i,-12,0],[i+1,-12,0],[i,48,1],[i+1,48,1]]){
      const theta=n*Math.PI*2/sections,u=(n-repeat*(sections/tiles))/(sections/tiles);
      positions.push(cx+radius*Math.sin(theta),h,cz+radius*Math.cos(theta));
      uv.push(repeat%2?1-u:u,v);
    }
    indices.push(k,k+2,k+1,k+1,k+2,k+3);
  }
  const hills=surface(T,positions,indices,uv,new T.MeshBasicMaterial({map,side:T.DoubleSide,alphaTest:.36,color:tint}));
  hills.receiveShadow=false;group.add(hills);
}

function trackRails(T,group,batch,points,first,last,side,offset,clampOffset,railMaterial,fenceMaterial,exclude=null,step=3,tiers=1) {
  const pos=[],idx=[],uv=[],wire=[],wireUV=[],wireIndices=[];
  // A rolled W-beam cross section, including distinct tilted flanges catching light.
  const section=tiers===1?[[.26,0],[.29,.07],[.38,.13],[.46,.035],[.55,.14],[.64,.07],[.67,0]]:
    [[.16,0],[.21,.09],[.29,.12],[.36,.02],[.43,.11],[.51,.09],[.55,0],
      [.60,.09],[.69,.13],[.76,.025],[.84,.12],[.92,.09],[.99,0]];
  for(let station=first;station<last+step;station+=step) {
    const i=Math.min(last,station);
    const p=points[i%points.length],lateral=clampOffset?clampOffset(i,side*offset):side*offset;
    const previous=points[Math.max(0,i-step)%points.length];
    const dx=p.dx??previous.dx,dz=p.dz??previous.dz;
    const x=p.x+dz*lateral,z=p.z-dx*lateral;
    for(const [y,inset] of section)pos.push(x-dz*side*inset,y+(p.y??0),z+dx*side*inset);
    const hidden=exclude?.(x,z,i);
    if(i<last&&!hidden) {
      const a=(i-first)/step*section.length;
      for(let s=0;s<section.length-1;s++) {
        const k=a+s,j=k+section.length;
        idx.push(k,k+1,j,j,k+1,j+1);
      }
    }
    const base=p.y??0,yaw=Math.atan2(dx,dz);
    if(!hidden)batch.box(0x788082,x,base+(tiers===1?.37:.52),z,.105,tiers===1?.75:1.04,.16,yaw,batch.metal);
    if(fenceMaterial){
      const fx=x+side*dz*.21,fz=z-side*dx*.21,k=wire.length/3;
      const u=(i-first)/step;
      wire.push(fx,base+.62,fz,fx,base+2.17,fz);
      wireUV.push(u,0,u,1);
      if(i<last&&!hidden)wireIndices.push(k,k+2,k+1,k+1,k+2,k+3);
      if(!hidden)batch.box(0x7c8281,fx,base+1.15,fz,.057,2.30,.065,yaw,batch.metal);
    }
  }
  group.add(surface(T,pos,idx,uv,railMaterial));
  if(wire.length)group.add(surface(T,wire,wireIndices,wireUV,fenceMaterial));
}

function roofGeometry(T) {
  const pos=[],indices=[],uv=[],sides=4,divisions=8,layers=8;
  for(let side=0;side<sides;side++){
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]],a=corners[side],b=corners[(side+1)%4];
    for(let level=0;level<=layers;level++)for(let s=0;s<=divisions;s++) {
      const t=s/divisions,r=.016+.984*level/layers;
      const envelope=Math.sin(Math.PI*t);
      const y=1-Math.pow(r,.47)-.084*envelope*Math.sin(Math.PI*r)-.045*envelope*r;
      const x=r*(a[0]*(1-t)+b[0]*t),z=r*(a[1]*(1-t)+b[1]*t);
      pos.push(x,y,z);uv.push(t,1-r);
      if(level<layers&&s<divisions){
        const k=pos.length/3-1;
        indices.push(k,k+1,k+divisions+1,k+1,k+divisions+2,k+divisions+1);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}

function lettering(T,text,{width=1024,height=128,background='#25353d',accent='#ca4939',logo=null}={}) {
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');ctx.fillStyle=background;ctx.fillRect(0,0,width,height);
  ctx.fillStyle=accent;ctx.fillRect(0,height*.91,width,height*.09);
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#faf8f1';
  ctx.font='italic 750 '+Math.floor(height*.55)+'px Arial, sans-serif';
  if(logo){
    const x=height*.51,y=height*.44;
    ctx.fillStyle=accent;
    ctx.beginPath();ctx.moveTo(x,y-height*.34);ctx.lineTo(x+height*.32,y-height*.17);
    ctx.lineTo(x+height*.27,y+height*.21);ctx.lineTo(x,y+height*.38);
    ctx.lineTo(x-height*.27,y+height*.21);ctx.lineTo(x-height*.32,y-height*.17);
    ctx.closePath();ctx.fill();
    ctx.fillStyle='#172032';ctx.fillText(logo,x,y+height*.015);
    ctx.fillStyle='#faf8f1';
  }
  ctx.fillText(text,logo?width*.60:width*.5,height*.49,logo?width*.72:width*.94);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return new T.MeshBasicMaterial({map});
}

function paddock(T,group,batch,asphalt,position,logo,lit) {
  const signs=['SCUD  MOTORSport','PADDOCK   02','ENGINEERING','PIT LANE','SCUD   /   EV'];
  const canopy=roofGeometry(T),fabric=new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.91});
  const [tentX,centerZ]=position;
  const facing=logo?-1:1;
  const staging=new T.Mesh(new T.PlaneGeometry(14,53),new T.MeshStandardMaterial({map:asphalt,color:0xa7aba9,roughness:.97}));
  staging.rotation.x=-Math.PI/2;staging.position.set(tentX,-.021,centerZ);group.add(staging);
  for(let i=0;i<5;i++){
    const z=centerZ-19.5+i*8.8,half=3.74;
    const colors=logo?[0x202127,0xa11229]:[0xfcf8e9,0xeae8de];
    batch.unit(canopy,colors[i%2],tentX,2.75,z,half,2.65,half,0,fabric);
    for(const dx of [-half,half])for(const dz of [-half,half]) {
      batch.tube(0x9a9e9a,tentX+dx,.02,z+dz,tentX+dx,2.78,z+dz,.042);
      batch.box(0x686a66,tentX+dx,.06,z+dz,.26,.12,.26);
    }
    for(const side of [-1,1]){
      batch.box(0xe4e3d6,tentX,2.62,z+half*side,half*2,.29,.045);
      batch.box(0xe4e3d6,tentX+half*side,2.62,z,.045,.29,half*2);
    }
    // Open front, canvas rear and pits inside the shade.
    batch.box(i%2?0x53606a:0x9aa6a3,tentX-facing*half,1.18,z,.045,2.24,half*1.94);
    batch.box(0xb0ada0,tentX-.9,.94,z,1.05,.11,3.7);
    for(const side of [-1,1]) {
      batch.box(0x646c68,tentX-.9,.44,z+side*1.55,.8,.88,.05);
      batch.tube(0x818885,tentX-half,.40,z+half*side,tentX-half*.42,2.64,z+half*side,.025);
      batch.box(0x35434b,tentX+1.4,.4,z+side*1.12,.6,.8,.69);
    }
    if(lit)batch.box(0xffdfa1,tentX+facing*2.3,2.57,z,.16,.045,4.5,0,lit);
    const panel=lettering(T,signs[i].toUpperCase(),{height:80,background:logo?'#242329':'#354e65',accent:logo?'#c91634':'#ccd6d0'});
    const sign=new T.Mesh(new T.PlaneGeometry(half*1.96,.37),panel);
    sign.position.set(tentX+facing*(half+.034),2.60,z);sign.rotation.y=facing*Math.PI/2;group.add(sign);
    if(logo){
      const banner=new T.Mesh(new T.PlaneGeometry(2,.583),logo);
      banner.position.set(tentX-facing*(half-.04),1.67,z);
      banner.rotation.y=facing*Math.PI/2;
      group.add(banner);
    }
  }
}

function gantry(T,group,batch,position,logo,title,x=5.65,pitSide=0,lit) {
  const [originX,originZ,heading,originY=0]=position;
  const h=4.25, steel=logo?0x202026:0x737f80;
  // The two configured gantries share the start line at the world origin.
  if(originX||originZ||heading||originY){
    const local=new T.Group();
    const localBatch=makeBatch(T,local);
    gantry(T,local,localBatch,[0,0,0],logo,title,x,pitSide,lit);
    localBatch.finish();
    local.position.set(originX,originY,originZ);local.rotation.y=heading;
    group.add(local);
    return;
  }
  for(const side of [-1,1]){
    for(const z of [-.29,.29])for(const edge of [-.29,.29]) {
      const px=side*x+edge;
      batch.tube(steel,px,-.02,z,px,h+.75,z,.048);
    }
    for(let n=0;n<7;n++) {
      const y=n*.70;
      batch.tube(steel,side*x-.29,y,-.29,side*x+.29,y+.70,-.29,.023);
      batch.tube(steel,side*x+.29,y,-.29,side*x-.29,y+.70,-.29,.023);
    }
    batch.box(0xb3b4aa,side*x,.16,0,1.02,.32,1.00);
  }
  for(const y of [h,h+.68])for(const z of [-.29,.29])
    batch.tube(steel,-x,y,z,x,y,z,.058);
  for(let n=0;n<16;n++) {
    const start=-x+n*2*x/16,end=start+2*x/16;
    for(const z of [-.29,.29])batch.tube(steel,start,h,z,end,h+.68,z,.024);
  }
  batch.box(logo?0x1c1d23:0x24333d,0,h+.45,0,9.9,.86,.50);
  const sign=logo
    ? lettering(T,'SCUD FLOW CIRCUIT',{width:768,background:'#202126',accent:'#df1937'})
    : lettering(T,title??'SCUD     /     TIME ATTACK');
  for(const side of [-1,1]){
    const face=new T.Mesh(new T.PlaneGeometry(logo?6.9:9.91,.86),sign);
    const facing=side<0?Math.PI:0;
    face.position.set(logo?side*1.41:0,h+.45,side*.32);face.rotation.y=facing;group.add(face);
    if(logo){
      const badge=new T.Mesh(new T.PlaneGeometry(2.45,.714),logo);
      badge.position.set(-side*3.5,h+.45,side*.32);badge.rotation.y=facing;group.add(badge);
    }
  }
  batch.box(0x222d33,0,h-.20,0,2.5,.41,.43);
  for(let i=0;i<5;i++)batch.box(0x74a07c,(i-2)*.44,h-.2,-.23,.24,.18,.06);

  for(let i=0;i<5;i++){
    const px=(logo?10:13)*(pitSide===1?-1:1),z=-35+i*20,h=8.8;
    batch.tube(0x96a2a5,px,0,z,px,h,z,.09);
    batch.tube(0x8c9a9f,px,h,z,px-1.4,h+.45,z,.07);
    batch.box(0x73818a,px-1.35,h+.43,z,.88,.16,.43);
    batch.box(lit?0xfff0c6:0xd2d8cb,px-1.35,h+.335,z,.69,.04,.35,0,lit);
  }
}

function monzaTerrain(T,group,texture,points,tint,park) {
  const step=125;
  const x=points.map(p=>p.x),z=points.map(p=>p.z);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  const grass=new T.MeshStandardMaterial({map:texture,roughness:1,vertexColors:true,color:tint});
  for(let i=Math.floor((Math.min(...x)-300)/step);i*step<Math.max(...x)+300;i++){
    for(let j=Math.floor((Math.min(...z)-300)/step);j*step<Math.max(...z)+300;j++){
      const pos=[],uv=[],tints=[];
      const subdiv=7;
      const idx=[];
      for(let a=0;a<=subdiv;a++)for(let b=0;b<=subdiv;b++){
        const px=(i+a/subdiv)*step,pz=(j+b/subdiv)*step;
        const shade=.87+.07*Math.sin(px*.012+pz*.008);
        pos.push(px,park.elevation(px,pz),pz);uv.push(px/12,pz/12);tints.push(shade,shade,shade);
        if(a<subdiv&&b<subdiv){
          const k=a*(subdiv+1)+b,next=k+subdiv+1;
          idx.push(k,k+1,next,next,k+1,next+1);
        }
      }
      group.add(surface(T,pos,idx,uv,grass,tints));
    }
  }
}

function buildSpaTerrain(T,group,texture,relief,points,tint) {
  const {originX,originZ,columns,rows,step,vertex,refineNearPavement}=relief;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  const material=new T.MeshStandardMaterial({map:texture,roughness:1,vertexColors:true,color:tint});
  const chunk=12;
  const subdivisions=4;
  const fineCells=new Map();
  function fine(x,z){
    if(x<0||z<0||x>=columns-1||z>=rows-1)return false;
    const id=z*(columns-1)+x;
    if(!fineCells.has(id))fineCells.set(id,refineNearPavement(originX+(x+.5)*step,originZ+(z+.5)*step));
    return fineCells.get(id);
  }
  for(let firstZ=0;firstZ<rows-1;firstZ+=chunk){
    for(let firstX=0;firstX<columns-1;firstX+=chunk){
      const cols=Math.min(chunk,columns-1-firstX),lines=Math.min(chunk,rows-1-firstZ);
      const pos=[],uv=[],idx=[],tints=[];
      function add(x,z){
        const i=firstX+x,j=firstZ+z;
        const px=originX+i*step,pz=originZ+j*step;
        const shade=.84+.075*Math.sin(px*.025+pz*.015);
        pos.push(px,vertex(i,j),pz);uv.push(px/16,pz/16);tints.push(shade,shade,shade);
      }
      const minX=originX+firstX*step,minZ=originZ+firstZ*step;
      const nearby=points.some(q=>q.x>minX-95&&q.x<minX+cols*step+95&&q.z>minZ-95&&q.z<minZ+lines*step+95);
      if(nearby&&refineNearPavement){
        const vertices=new Map();
        function at(x,z){
          const id=x+','+z;
          if(!vertices.has(id)){vertices.set(id,pos.length/3);add(x,z);}
          return vertices.get(id);
        }
        for(let z=0;z<lines;z++)for(let x=0;x<cols;x++){
          const i=firstX+x,j=firstZ+z;
          if(fine(i,j)){
            for(let r=0;r<subdivisions;r++)for(let c=0;c<subdivisions;c++){
              const a=at(x+c/subdivisions,z+r/subdivisions),b=at(x+c/subdivisions,z+(r+1)/subdivisions);
              const e=at(x+(c+1)/subdivisions,z+r/subdivisions),f=at(x+(c+1)/subdivisions,z+(r+1)/subdivisions);
              idx.push(a,b,e,e,b,f);
            }
          }else{
            const border=[];
            for(const [ox,oz,dx,dz,neighbor] of [
              [0,0,0,1,fine(i-1,j)],[0,1,1,0,fine(i,j+1)],
              [1,1,0,-1,fine(i+1,j)],[1,0,-1,0,fine(i,j-1)],
            ]){
              const steps=neighbor?subdivisions:1;
              for(let k=0;k<steps;k++)border.push(at(x+ox+dx*k/steps,z+oz+dz*k/steps));
            }
            if(border.length===4)idx.push(border[0],border[1],border[3],border[3],border[1],border[2]);
            else{
              const center=at(x+.5,z+.5);
              for(let k=0;k<border.length;k++)idx.push(center,border[k],border[(k+1)%border.length]);
            }
          }
        }
      }else if(nearby){
        for(let z=0;z<=lines;z++)for(let x=0;x<=cols;x++){
          add(x,z);
          if(x<cols&&z<lines){
            const k=z*(cols+1)+x,next=k+cols+1;
            idx.push(k,next,k+1,k+1,next,next+1);
          }
        }
      }else{
        // Keep the shared border vertices, while using fewer distant faces.
        add(Math.floor(cols/2),Math.floor(lines/2));
        for(let z=0;z<lines;z++)add(0,z);
        for(let x=0;x<cols;x++)add(x,lines);
        for(let z=lines;z>0;z--)add(cols,z);
        for(let x=cols;x>0;x--)add(x,0);
        const perimeter=2*(cols+lines);
        for(let i=1;i<=perimeter;i++)idx.push(0,i,1+i%perimeter);
      }
      group.add(surface(T,pos,idx,uv,material,tints));
    }
  }
}

function spaFacilities(T,group,batch,course,relief,lit,spectator=false,quality=1) {
  const p=course.points,n=p.length;
  const at=m=>p[(Math.round(m/course.length*n)+n)%n];
  // Main pit garages and covered stands occupy opposite sides of the front straight.
  for(const distance of Array.from({length:15},(_,i)=>-110+15*i)){
    const q=at(distance),yaw=Math.atan2(q.dx,q.dz);
    const x=q.x-q.dz*19,z=q.z+q.dx*19;
    const base=q.y-0.8;
    const ground=Math.min(base,relief.elevation(x,z));
    if(base-ground>.12)batch.box(0x686965,x+q.dz*2,(ground+base)/2,z-q.dx*2,14.85,base-ground+.15,15,yaw);
    batch.box(0x535859,x+q.dz*2,base+.28,z-q.dx*2,15,.55,15, yaw);
    batch.box(0xe6e5df,x-q.dz*3,base+2.4,z+q.dx*3,8,4.8,14.96,yaw);
    batch.box(0x323f45,x-q.dz*3,base+5.15,z+q.dx*3,8,1.18,14.96,yaw);
    batch.box(0xb33733,x-q.dz*3,base+5.8,z+q.dx*3,8.5,.24,15,yaw);
    for(const offset of [-4.7,0,4.7]){
      const fx=x+q.dz*1.02+q.dx*offset,fz=z-q.dx*1.02+q.dz*offset;
      batch.box(0x34383b,fx,base+1.7,fz,.10,3.4,3.65,yaw);
      batch.box(0x617d88,fx-q.dz*.002,base+5.16,fz+q.dx*.002,.13,.74,3.76,yaw,batch.metal);
      if(lit){
        batch.box(0xffeccb,fx+q.dz*.18,base+3.65,fz-q.dx*.18,.16,.085,3.60,yaw,lit);
        batch.box(0xa3c5e4,fx+q.dz*.08,base+5.16,fz-q.dx*.08,.07,.59,3.54,yaw,lit);
      }
      for(const y of [.7,1.35,2,2.65])batch.box(0x565b5c,fx+q.dz*.07,base+y,fz-q.dx*.07,.04,.034,3.59,yaw);
    }
  }
  for(const distance of [-63,-27,12,52,1047]){
    const q=at(distance),yaw=Math.atan2(q.dx,q.dz);
    const side=distance===1047?-1:1;
    const x=q.x+q.dz*side*18,z=q.z-q.dx*side*18;
    const ground=Math.max(q.y-.9,relief.elevation(x,z));
    for(let row=0;row<7;row++){
      const offset=row*.92*side,h=(row+1)*.37;
      const px=x+q.dz*offset,pz=z-q.dx*offset;
      batch.box(0x87898b,px,ground+h/2,pz,.94,h,31,yaw);
      batch.box(row%3===0?0xb43b36:0x5a636b,px,ground+h+.14,pz,.48,.26,29,yaw);
    }
    if(spectator&&quality>=2){
      // A single instanced batch holds the silhouettes behind the track fence.
      for(let row=0;row<7;row++)for(let seat=-14;seat<=14;seat++){
        const hash=(seat+17)*29+row*47+distance*3;
        if(Math.abs(hash)%7<2)continue;
        const lateral=row*.92*side,along=seat*.92;
        const px=x+q.dz*lateral+q.dx*along,pz=z-q.dx*lateral+q.dz*along;
        const color=[0xc3a57c,0xb64d40,0xd3d2c6,0x46536b,0x445947][Math.abs(hash)%5];
        batch.box(color,px,ground+(row+1)*.37+.38,pz,.24,.42,.29,yaw);
        batch.box(0xa58d7c,px,ground+(row+1)*.37+.64,pz,.13,.15,.14,yaw);
      }
    }
    batch.box(0xd1d3ce,x+q.dz*side*2.8,ground+5,z-q.dx*side*2.8,9,.23,33,yaw);
    for(const lengthwise of [-12,-6,0,6,12]){
      const dx=q.dx*lengthwise,dz=q.dz*lengthwise;
      batch.box(0xe0e2dc,x+q.dz*side*2.8+dx,ground+5.19,z-q.dx*side*2.8+dz,9.22,.15,.22,yaw,batch.metal);
      batch.tube(0x828989,x+dx,ground+4.86,z+dz,x+q.dz*side*6+dx,ground+3.63,z-q.dx*side*6+dz,.067);
    }
    for(const offset of [-15,0,15]){
      batch.box(0x686e73,x+q.dz*side*6+q.dx*offset,ground+2.5,z-q.dx*side*6+q.dz*offset,.25,5,.25,yaw);
    }
  }
  if(spectator){
    const panel=lettering(T,'SCUD MOTORSPORT',{width:768,height:112,background:'#aa2936',accent:'#efba40'});
    for(const [distance,side] of [[75,1],[850,-1],[1210,1],[2390,-1],[3820,-1],[5760,1],[6674,1]]){
      const q=at(distance),offset=side*(q.halfWidth+5.1);
      const x=q.x+q.dz*offset,z=q.z-q.dx*offset,y=q.y+1.32;
      const board=new T.Mesh(new T.PlaneGeometry(5.8,.86),panel);
      board.position.set(x,y,z);
      board.rotation.y=Math.atan2(q.dx,q.dz)+Math.PI;
      group.add(board);
      batch.box(0x686c6b,x,y-.64,z,.12,1.34,.15);
    }
  }
  gantry(T,group,batch,[0,0,0],null,'SPA-FRANCORCHAMPS',course.points[0].halfWidth+1.8,0,lit);
}

function yeonggwangPitEntryPaint(course){
  const pit=course.pitLane;
  const main={points:course.points};
  const insideMain=(p,offset)=>nearestPit(main,p.x+p.dz*offset,p.z-p.dx*offset).distance<course.width/2+.14;
  const inboard=-pit.side*(pit.width/2-.1);
  let split=pit.approach.index;
  while(split<pit.speedEnd.index&&insideMain(pit.points[split],inboard))split++;
  const overlapsEntrance=(p,offset)=>nearestPit(pit,p.x+p.dz*offset,p.z-p.dx*offset,0,split).distance<pit.width/2+.14;
  return {split,overlapsEntrance};
}

function tunnelShell(T,group,batch,points,from,to,width,roofHeight,lit,castShadow){
  const wall=new T.MeshStandardMaterial({color:0x707271,roughness:.86,side:T.DoubleSide});
  const roof=new T.MeshStandardMaterial({color:0x454748,roughness:.94,side:T.DoubleSide});
  const half=width/2;
  const sections=[];
  for(const side of [-1,1]){
    const pos=[],uv=[],idx=[];
    for(let i=from;i<=to;i++){
      const p=points[i],x=p.x+p.dz*half*side,z=p.z-p.dx*half*side;
      pos.push(x,p.y+.01,z,x,p.y+roofHeight,z);uv.push(i*.2,0,i*.2,1);
      const k=pos.length/3-4;
      if(k>=0)idx.push(k,k+1,k+2,k+1,k+3,k+2);
    }
    sections.push(surface(T,pos,idx,uv,wall));
  }
  sections.push(ribbon(T,points,roof,{left:-half,right:half,from,to,y:roofHeight}));
  for(const section of sections){section.name='Tunnel shell';section.castShadow=castShadow;group.add(section);}
  const lamp=lit??new T.MeshBasicMaterial({color:0xffedc9});
  for(let i=from+3;i<to;i+=8){
    const p=points[i],angle=Math.atan2(p.dx,p.dz);
    for(const side of [-1,1])batch.box(0xffedc9,p.x+p.dz*half*.68*side,p.y+roofHeight-.11,
      p.z-p.dx*half*.68*side,.22,.10,1.15,angle,lamp);
  }
}

function pitFacilities(T,group,batch,course,asphalt,roadSurface,relief,railMetal,meshFence,lit,spectator,roadMeshes,entryPaint,castShadow,mainPavement){
  const pit=course.pitLane;
  const {points,box,side,width,garageSide=side}=pit;
  const zone=spectator?grandPrixPitSpeedZone(pit,course.environmentType==='monza'):
    {start:pit.speedStart,end:pit.speedEnd};
  const paint=new T.MeshStandardMaterial({color:0xe9e8dd,roughness:.76});
  const monaco=course.environmentType==='monaco',yeonggwang=course.environmentType==='yeonggwang';
  const blocked=monaco?createRoadClearance({...course,pitLane:null}):null;
  const main={points:course.points};
  function pitPavementHeight(p,x,z){
    const road=nearestPit(main,x,z);
    const half=course.points[Math.round(road.index)].halfWidth??course.width/2;
    // The junction asphalt is flush. Keep the main deck on top where two ribbons overlap.
    const roadY=yeonggwang||!Number.isFinite(road.y)?0:road.y;
    if(road.distance>half+1.0||Math.abs(roadY-p.y)>1.4)return p.y;
    const blend=1-T.MathUtils.smoothstep(road.distance,half-.10,half+1);
    return T.MathUtils.lerp(p.y,roadY-.043,blend);
  }
  function nearestPaintHeight(p,x,z){
    const road=nearestPit(main,x,z),half=course.points[Math.round(road.index)].halfWidth;
    return road.distance<half&&Math.abs(road.y-p.y)<1.4?road.y-.031:p.y;
  }
  const tunnel=pit.tunnel?.map(point=>point.index);
  const pavementMaterial=yeonggwang?asphalt.clone():asphalt;
  if(yeonggwang)pavementMaterial.color.setHex(0x768387);
  const portions=tunnel?[[0,tunnel[0],true],[tunnel[0],tunnel[1],false],[tunnel[1],points.length-1,true]]:
    [[0,points.length-1,true]];
  for(const [from,to,open] of portions){
    const pavement=ribbon(T,points,pavementMaterial,{...roadSurface,left:-width/2,right:width/2,from,to,y:.025,crossCuts:4,gradeEdge:monaco||yeonggwang?pitPavementHeight:undefined});
    if(open)lowerGroundUnderRoad([pavement],mainPavement,{maxOverlap:.24});
    if(yeonggwang)pavement.name='Yeonggwang pit road';
    if(open)roadMeshes.push(pavement);
    group.add(pavement);
  }
  if(yeonggwang){
    for(const offset of [-width/2+.12,width/2-.12]){
      const edge=ribbon(T,points,paint,{left:offset-.073,right:offset+.073,y:.041,
        skipSegment:i=>{
          if(i===points.length-1)return true;
          const q=points[i],road=nearestPit(main,q.x+q.dz*offset,q.z-q.dx*offset);
          return road.distance<=(course.points[Math.round(road.index)].halfWidth??course.width/2)+.12;
        }});
      edge.name='Yeonggwang pit lane edge';
      group.add(edge);
    }
    const boxYaw=Math.atan2(box.dx,box.dz);
    for(const [across,along,w,d] of [[-1.1,0,.11,5.4],[1.1,0,.11,5.4],[0,-2.7,2.3,.11],[0,2.7,2.3,.11]]){
      batch.box(0xffce42,box.x+box.dz*across+box.dx*along,.048,
        box.z-box.dx*across+box.dz*along, w,.01,d,boxYaw);
    }
    batch.box(0xece9da,pit.entry.x,.048,pit.entry.z,(pit.entry.halfWidth??width/2)*2,
      .01,.18,Math.atan2(pit.entry.dx,pit.entry.dz));
    for(const [q,label] of [[pit.entry,'40'],[box,'DRIVER CHANGE'],[pit.exit,'PIT EXIT']]){
      const yaw=Math.atan2(q.dx,q.dz),offset=side*(width/2+.65);
      const x=q.x+q.dz*offset,z=q.z-q.dx*offset;
      batch.box(0x8d9896,x,.65,z,.09,1.3,.09);
      const face=new T.Mesh(new T.PlaneGeometry(label==='40'?.83:1.9,.65),
        lettering(T,label,{width:384,height:96,background:'#28436d',accent:'#ffce42'}));
      face.position.set(x,1.28,z);face.rotation.y=yaw+Math.PI;group.add(face);
      if(q===pit.exit){
        const light=new T.Mesh(new T.SphereGeometry(.105,8,6),new T.MeshBasicMaterial({color:0x4afa76}));
        light.position.set(x,1.82,z);group.add(light);group.userData.pitSignal=light;
      }
    }
    // SCUD service bay is attached to the actual stop box, outside the pit road.
    // The racing road, pit spline and timing gates remain untouched.
    const garageOffset=side*(width/2+5.6),garageYaw=Math.atan2(box.dx,box.dz);
    const garageAt=(across,along)=>[
      box.x+box.dz*(garageOffset+across)+box.dx*along,
      box.z-box.dx*(garageOffset+across)+box.dz*along,
    ];
    const garagePart=(color,across,along,height,w,h,d)=>{
      const [x,z]=garageAt(across,along);
      batch.box(color,x,(box.y??0)+height,z,w,h,d,garageYaw);
    };
    garagePart(0x333d46,0,0,.10,8.5,.20,12);
    garagePart(0xd3d8d7,side*3.8,0,2.4,.22,4.8,12);
    for(const along of [-5.8,5.8]){
      garagePart(0xb9c1c4,0,along,2.35,8.4,4.7,.24);
      garagePart(0x283843,-side*3.8,along,2.35,.22,4.7,.35);
    }
    garagePart(0x293741,0,0,4.85,9.3,.32,12.7);
    garagePart(0xc22d41,-side*3.9,0,4.25,.22,.48,12.4);
    // Open service frontage with visible cabinets, tools and tyre rack.
    for(const along of [-5.7,5.7])garagePart(0x59666e,-side*3.8,along,2.1,.24,4.2,.30);
    for(const along of [-3.4,0,3.4]){
      garagePart(0x9d2334,side*2.85,along,.75,1.1,1.5,1.8);
      for(const h of [.42,.77,1.12])garagePart(0xb4bec3,side*2.22,along,h,.06,.05,1.2);
    }
    for(const along of [-4.5,-3.3,-2.1])for(const level of [0,1]){
      garagePart(0x202327,side*1.45,along,.41+level*.53,.48,.42,.8);
    }
    const garageSign=new T.Mesh(new T.PlaneGeometry(10.5,1.2),
      lettering(T,'SCUD  MOTORSPORT  /  GARAGE 05',{width:1024,height:128,background:'#18242d',accent:'#c83248'}));
    const [signX,signZ]=garageAt(-side*4.05,0);
    garageSign.position.set(signX,(box.y??0)+3.55,signZ);
    garageSign.rotation.y=garageYaw-side*Math.PI/2;
    group.add(garageSign);
    // Two adjoining service bays make this a paddock building rather than a lone shed.
    for(const along of [12,24]){
      garagePart(0xd0d5d3,0,along,2.35,8.5,4.7,11.7);
      garagePart(0x303b44,0,along,4.84,9.3,.32,12.2);
      garagePart(0xb83245,-side*4.03,along,4.2,.23,.45,12.1);
      garagePart(0x1f2d38,-side*4.28,along,2.25,.15,3.0,9.4);
      for(let slat=0;slat<11;slat++)garagePart(slat%2?0x5c6a72:0x687781,
        -side*4.40,along,.86+slat*.26,.055,.11,9.2);
      const number=along===12?'06':'07';
      const plate=new T.Mesh(new T.PlaneGeometry(6.4,.75),
        lettering(T,'SCUD  /  GARAGE '+number,{width:512,height:80,background:'#1b2832',accent:'#c83248'}));
      const [px,pz]=garageAt(-side*4.52,along);
      plate.position.set(px,(box.y??0)+3.79,pz);
      plate.rotation.y=garageYaw-side*Math.PI/2;
      group.add(plate);
    }
    // Paved support court directly behind the SCUD garage row, with marked
    // parking and service vehicles. It sits on the non-racing side of the bay.
    garagePart(0x656c70,side*16.4,12,.015,14,.03,32);
    for(const lane of [-4,4])for(let along=-1;along<=25;along+=5.4){
      garagePart(0xe2e4df,side*16.4+lane-1.25,along,.043,.065,.018,4.5);
      if((Math.round(along)+lane)%4===0)continue;
      const color=[0xe3e5e2,0x9eacb5,0x253b49,0xc9bdb0,0xbe303f][(Math.round(along/5.4)+lane+20)%5];
      garagePart(color,side*16.4+lane,along,.43,1.65,.64,3.55);
      garagePart(0x34454e,side*16.4+lane,along,.83,1.42,.30,2.05);
      for(const axle of [-1.14,1.14])for(const wheelSide of [-.78,.78]){
        garagePart(0x25292c,side*16.4+lane+wheelSide,along+axle,.29,.20,.56,.40);
      }
    }
    for(const along of [-5.5,29.5])for(const lateral of [-7.4,7.4]){
      garagePart(0x879498,side*16.4+lateral,along,1.1,.08,2.2,.08);
    }
    return;
  }
  if(tunnel)tunnelShell(T,group,batch,points,...tunnel,width,3.5,lit,castShadow);
  if(relief&&!monaco){
    const concrete=new T.MeshStandardMaterial({color:0x727473,side:T.DoubleSide,roughness:.92});
    for(const side of [-1,1]){
      const positions=[],indices=[],uv=[];
      for(const p of points){
        const offset=side*width/2;
        const x=p.x+p.dz*offset,z=p.z-p.dx*offset;
        positions.push(x,p.y+.025,z,x,Math.min(p.y,relief.elevation(x,z))-.09,z);
        uv.push(0,0,0,1);
        const k=positions.length/3-4;
        if(k>=0)indices.push(k,k+2,k+1,k+1,k+2,k+3);
      }
      group.add(surface(T,positions,indices,uv,concrete));
    }
  }
  const markings={from:pit.approach.index,to:monaco?pit.sharedApron[1].index:pit.merge.index,y:.043};
  const inboard=-side*(width/2-.1);
  const inboardTaper=monaco?(i)=>T.MathUtils.smoothstep(i,pit.sharedApron[0].index-10,pit.sharedApron[0].index)*(1.67-inboard):undefined;
  group.add(ribbon(T,points,paint,{...markings,from:entryPaint?.split??markings.from,left:inboard-.06,right:inboard+.06,offsetAt:inboardTaper,
    ...(monaco?{gradeEdge:(p,x,z)=>Math.max(pitPavementHeight(p,x,z),nearestPaintHeight(p,x,z))}:{}),
  }));
  const outer=-inboard;
  const outerMark=pit.sharedApron?{...markings,to:pit.sharedApron[0].index}:markings;
  group.add(ribbon(T,points,paint,{...outerMark,left:outer-.06,right:outer+.06}));
  const divider=new T.MeshStandardMaterial({color:0xf4bf42,roughness:.76});
  group.add(ribbon(T,points,divider,{left:-.05,right:.05,from:pit.speedStart.index,to:pit.speedEnd.index,y:.044}));
  if(monaco){
    const {from,to,railExcluded,footings}=monacoPitWall(course);
    if(to>from)trackRails(T,group,batch,points,from,to,-side,width/2+.16,null,railMetal,meshFence,railExcluded);
    for(const {x,y,z,span,yaw} of footings)batch.box(0x818687,x,y+.24,z,.22,.48,span,yaw);
  }else{
    const from=pit.speedStart.index,to=from+3*Math.floor((pit.speedEnd.index-from)/3);
    if(to>from)trackRails(T,group,batch,points,from,to,-side,width/2+.16,null,railMetal,meshFence);
    for(let i=from;i<to;i+=4){
      const a=points[i],b=points[Math.min(i+4,to)];
      const x=(a.x+b.x)/2-a.dz*side*(width/2+.16),z=(a.z+b.z)/2+a.dx*side*(width/2+.16);
      batch.box(0x818687,x,(a.y+b.y)/2+.24,z,.22,.48,Math.hypot(a.x-b.x,a.z-b.z),Math.atan2(a.dx,a.dz));
    }
  }
  const entryMarkers=pit.entryAtSpeedLine?[pit.entry]:[pit.entry,zone.start];
  for(const marker of new Set([...entryMarkers,pit.timing,zone.end,pit.exit])){
    if(marker===pit.timing&&pit.bypassesControl)continue;
    const yaw=Math.atan2(marker.dx,marker.dz);
    if(marker===pit.timing){
      for(let col=0;col<20;col++)for(let row=0;row<2;row++){
        const across=((col+.5)/20-.5)*width,along=(row-.5)*.3;
        batch.box((col+row)%2?0xf0eee7:0x242729,marker.x+marker.dz*across+marker.dx*along,
          marker.y+.044,marker.z-marker.dx*across+marker.dz*along,width/20,.016,.3,yaw);
      }
    }else batch.box(0xf0eee7,marker.x,marker.y+.045,marker.z,(marker.halfWidth??width/2)*2,.018,.15,yaw);
  }
  if(spectator){
    for(const point of teamPitBoxes(pit)){
      const {team}=point,yaw=Math.atan2(point.dx,point.dz),color=Number.parseInt(team.color.slice(1),16);
      const marker=(lateral,forward,y,w,h,d,shade)=>{
        batch.box(shade,point.x+point.dz*lateral+point.dx*forward,point.y+y,
          point.z-point.dx*lateral+point.dz*forward,w,h,d,yaw);
      };
      for(const [lateral,forward,w,d] of [[-1.40,0,.11,6.8],[1.40,0,.11,6.8],[0,-3.4,2.9,.11],[0,3.4,2.9,.11]]){
        marker(lateral,forward,.059,w,.027,d,color);
      }
      // The garage facade and service markings share the exact stop center.
      const front=side*(width/2+.72)-point.shift;
      marker(front,0,1.41,.20,2.82,8.9,0x202632);
      marker(front,0,2.86,.31,.22,9.1,color);
      marker(front-side*.15,0,3.21,1.02,.16,9.25,0x373d44);
      for(const end of [-4.4,4.4])marker(front,end,1.45,.34,2.85,.22,color);
      const board=new T.Mesh(new T.PlaneGeometry(6.3,.72),lettering(T,team.name.toUpperCase(),
        {width:512,height:96,background:'#202632',accent:team.color,logo:team.logo}));
      const setback=front-side*.17;
      board.position.set(point.x+point.dz*setback,point.y+3.04,point.z-point.dx*setback);
      board.rotation.y=yaw-side*Math.PI/2;group.add(board);
      const bayLabel=new T.Mesh(new T.PlaneGeometry(2.65,.62),lettering(T,team.short,
        {width:256,height:64,background:'#202632',accent:team.color}));
      bayLabel.position.set(point.x+point.dx*3.92,point.y+.067,point.z+point.dz*3.92);
      bayLabel.rotation.set(-Math.PI/2,0,-yaw,'YXZ');
      group.add(bayLabel);
    }
  }else{
    const yaw=Math.atan2(box.dx,box.dz),y=box.y??0;
    const inBox=(x,z)=>[box.x+x*box.dz+z*box.dx,box.z-x*box.dx+z*box.dz];
    for(const [x,z,w,d] of [[-1.9,0,.12,7],[1.9,0,.12,7],[0,-3.5,3.9,.12],[0,3.5,3.9,.12]]){
      const [px,pz]=inBox(x,z);
      batch.box(0xffca36,px,y+.065,pz,w,.035,d,yaw);
    }
    const lanes=points[Math.max(pit.speedStart.index,box.index-7)];
    for(const [name,sideOffset] of [['FAST LANE',-side],['INNER LANE',side]]){
      const label=new T.Mesh(new T.PlaneGeometry(width*.40,.55),lettering(T,name,{width:384,background:'#45474b',accent:'#e3c15f'}));
      const across=sideOffset*width*.25;
      label.position.set(lanes.x+across*lanes.dz,lanes.y+.051,lanes.z-across*lanes.dx);
      label.rotation.set(-Math.PI/2,0,-Math.atan2(lanes.dx,lanes.dz),'YXZ');
      group.add(label);
    }
    let signX,signZ,signY;
    if(course.grandPrixPerformance){
      [signX,signZ]=inBox(garageSide*4.55,0);signY=y+2.7;
    }else{
      const [gx,gz]=inBox(side*9.7,0);
      batch.box(0x363b41,gx,y+1.65,gz,7,3.3,9,yaw);
      batch.box(0x7b8184,gx,y+3.32,gz,7.5,.24,9.5,yaw);
      const [doorX,doorZ]=inBox(side*6.19,0);
      batch.box(0x13171d,doorX,y+1.3,doorZ,.12,2.6,5.5,yaw);
      [signX,signZ]=inBox(side*6.10,0);signY=y+2.92;
      if(lit)batch.box(0xffe9ba,doorX-side*box.dz*.22,y+2.67,doorZ+side*box.dx*.22,.36,.085,5.4,yaw,lit);
    }
    const sign=new T.Mesh(new T.PlaneGeometry(4.4,.65),lettering(T,'SCUD PIT',{width:512}));
    sign.position.set(signX,signY,signZ);sign.rotation.y=yaw-garageSide*Math.PI/2;group.add(sign);
  }
  const speedSign=course.points[(course.points.length+pit.first-7)%course.points.length];
  const signs=[[speedSign,spectator?'PIT IN':'PIT  '+pit.limit]];
  if(!pit.entryAtSpeedLine)signs.push([pit.entry,'PIT IN']);
  signs.push([zone.start,String(pit.limit)],[zone.end,'LIMIT END'],[pit.exit,'PIT EXIT']);
  for(const [q,label] of signs){
    const offset=q===speedSign?(q.halfWidth??course.width/2)+2:width/2+.5;
    let x=q.x+q.dz*side*offset,z=q.z-q.dx*side*offset;
    const height=q.y??0,yaw=Math.atan2(q.dx,q.dz);
    if(blocked){
      for(let extra=0;extra<6&&blocked(x,z,2.3,.5,yaw,height,height+2.5);extra+=.5){
        x+=q.dz*side*.5;z-=q.dx*side*.5;
      }
      if(blocked(x,z,2.3,.5,yaw,height,height+2.5))continue;
    }
    const signalOnly=entryPaint&&q===pit.exit;
    batch.box(0x8e9495,x,height+(signalOnly?.95:.7),z,.1,signalOnly?1.9:1.4,.1);
    if(!signalOnly){
      const board=new T.Mesh(new T.PlaneGeometry(2.2,.69),lettering(T,label,{width:384,background:'#333632',accent:'#ffca36'}));
      board.position.set(x,height+1.4,z);board.rotation.y=Math.atan2(q.dx,q.dz)+Math.PI;group.add(board);
    }
    if(q===pit.exit){
      batch.box(0x14191c,x,height+2.06,z,.38,.72,.34);
      const light=new T.Mesh(new T.SphereGeometry(.115,10,8),new T.MeshBasicMaterial({color:0x4afa76}));
      light.position.set(x-q.dx*.18,height+2.07,z-q.dz*.18);
      group.add(light);
      group.userData.pitSignal=light;
    }
  }
}

function nightLighting(T,group,course,wet,gpu){
  const canvas=document.createElement('canvas');
  canvas.width=64;canvas.height=64;
  const ctx=canvas.getContext('2d');
  const gradient=ctx.createRadialGradient(32,32,1,32,32,32);
  gradient.addColorStop(0,'rgba(255,226,178,.88)');
  gradient.addColorStop(.42,'rgba(233,204,172,.29)');
  gradient.addColorStop(1,'rgba(226,199,161,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const groundLight=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false,opacity:.26});
  const sheen=wet?new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false,opacity:.36}):null;
  function pool(points,index,sampleMeters,width,lateral,y){
    const half=Math.max(2,Math.round(9/sampleMeters));
    const normalized=index<half?points.slice(-half).concat(points):points;
    const center=index<half?index+half:index;
    const options={from:center-half,to:center+half,period:2*half,y};
    group.add(ribbon(T,normalized,groundLight,{...options,left:lateral-width/2,right:lateral+width/2}));
    if(sheen)group.add(ribbon(T,normalized,sheen,{...options,y:y+.001,
      left:lateral-width*.12,right:lateral+width*.12}));
  }
  // Fixed fixtures cluster at the grid and garages. The rest of each circuit
  // uses low ambient light for visibility between lit areas.
  const points=course.points,n=points.length,step=course.length/n;
  const spa=course.environmentType==='spa';
  const offsets=course.grandPrixPerformance?(spa?[-75,-35,0,42,80,125,244]:[-45,-12,22,57,99,151]):[-30,-12,9,30,48];
  for(const distance of offsets){
    const i=(Math.round((distance+(course.gridStartDistance??0))/step)+n)%n;
    pool(points,i,step,course.width*1.22,(i%2?1:-1)*.8,.012);
  }
  const pit=course.pitLane;
  if(pit){
    const interval=course.grandPrixPerformance?19:11;
    for(let i=pit.speedStart.index+8;i<pit.speedEnd.index-7;i+=interval){
      pool(pit.points,i,1.25,pit.width*.95,pit.side*.9,.033);
    }
  }
  if(gpu){
    const grid=new T.PointLight(0xffe5bc,95,30);
    const p=points[Math.round((course.gridStartDistance??0)/step)];
    grid.position.set(p.x+p.dz*5,(p.y??0)+6,p.z-p.dx*5);
    group.add(grid);
    if(pit){
      const lamp=new T.PointLight(0xffe4c4,72,24);
      const p=pit.box;
      lamp.position.set(p.x+p.dz*pit.side*2.75,(p.y??0)+4,p.z-p.dx*pit.side*2.75);
      group.add(lamp);
    }
  }
}

export function buildCircuit(T,course,{night=false,wet=false,gpu=false,season='summer',spectator,line,quality=1,environment,maxAnisotropy=4}={}) {
  const group=new T.Group();group.name=course.name;
  const {width,environmentConfig:config}=course;
  const signature=course.environmentType==='scud_signature';
  const monza=course.environmentType==='monza';
  const spa=course.environmentType==='spa';
  const spielberg=course.environmentType==='redBullRing';
  const grandPrix=course.grandPrixPerformance;
  const canal=course.environmentType==='canal';
  const world=course.worldScenery,monaco=course.environmentType==='monaco';
  const roadBlocked=world?createRoadClearance(course):null;
  const castShadow=Boolean(world&&gpu);
  const yeonggwang=course.environmentType==='yeonggwang';
  const entryPaint=yeonggwang&&course.pitLane?yeonggwangPitEntryPaint(course):null;
  const lit=night?new T.MeshBasicMaterial({toneMapped:false,fog:true}):undefined;
  const meters=signature||grandPrix||canal;
  const loader=new T.TextureLoader();
  group.userData.ownedTextures=[];
  function map(file,filter=4) {
    const texture=loader.load(new URL('./track-assets/'+file,import.meta.url).href);
    texture.colorSpace=T.SRGBColorSpace;
    texture.minFilter=T.LinearMipmapLinearFilter;
    texture.anisotropy=gpu?Math.max(1,Math.min(filter,maxAnisotropy)):1;
    group.userData.ownedTextures.push(texture);
    return texture;
  }
  const aggregate=map(monaco||grandPrix&&quality>=1?'gp-asphalt.webp':'aggregate.jpg',16);
  const verge=map('verge.jpg',8),rubber=map('rubber.webp',8);
  const concrete=map('concrete.webp',8),stones=map('gravel.webp',8),wire=map('fence.png',8);
  for(const texture of [aggregate,concrete,rubber])texture.userData.roadDetail='surface';
  wire.userData.roadDetail='wire';
  for(const texture of [aggregate,concrete,stones,wire])texture.wrapS=texture.wrapT=T.RepeatWrapping;
  const n=course.points.length,half=width/2,batch=makeBatch(T,group);
  const leveledGround=spectator&&!monaco?null:buildRunoffHeight(course);
  const rails=guardrails(course);
  const p=spa?course.points.map((point,i)=>({...point,bank:roadBank(course,i*course.length/n)})):course.points;
  const railMetal=new T.MeshStandardMaterial({color:0xaeb8ba,roughness:.39,metalness:.48,side:T.DoubleSide});
  // The averaged alpha of a distant wire mip represents coverage. Keep it
  // instead of alternately discarding and drawing whole subpixel wires.
  const meshFence=new T.MeshStandardMaterial({map:wire,alphaTest:.05,transparent:true,depthWrite:false,
    forceSinglePass:true,roughness:.72,side:T.DoubleSide});
  const relief=spa?createSpaTerrain():spielberg?createSpielbergTerrain(course):monaco?monacoTerrain(course):world?worldTerrain(course):null;
  const tint=monaco?0x99947e:world?.desert?0xd6c39e:SEASONS[season].ground;
  const park=monza?monzaRelief(p):null;
  let occupied=[],facilityDetails=[];
  if(canal)occupied=buildCanalScenery(T,group,batch,course,map,lit,tint);
  else if(relief)buildSpaTerrain(T,group,monaco?concrete:verge,relief,p,tint);
  else if(park)monzaTerrain(T,group,verge,p,tint,park);
  else terrain(T,group,verge,p,tint,yeonggwang?yeonggwangElevation:undefined);
  const groundMeshes=canal?[]:group.children.slice();
  const roadMeshes=[],gravelMeshes=[],runoffPavement=[];
  if(yeonggwang){
    const scenery=buildYeonggwangScenery({T,group,course,batch,makeBatch,aggregate,surface,lettering});
    runoffPavement.push(scenery.apron);
    occupied.push(...scenery.occupied);
    facilityDetails.push(...scenery.details);
  }
  if(leveledGround){
    for(const {geometry} of groundMeshes){
      const positions=geometry.attributes.position;
      for(let i=0;i<positions.count;i++){
        const x=positions.getX(i),z=positions.getZ(i);
        if(rails.groundHeight(x,z)===undefined)continue;
        const height=leveledGround(x,z);
        if(height!==undefined)positions.setY(i,Math.min(positions.getY(i),height-.06));
      }
      geometry.computeVertexNormals();
    }
  }
  if(spielberg){
    addSpielbergMountainTerrain(T,group,relief,tint,surface);
    const first=group.children.length;
    const scenery=buildSpielbergScenery({T,group,course,relief,aggregate,concrete,lettering,surface,makeBatch,season});
    groundMeshes.push(...group.children.slice(first).filter(mesh=>mesh.isMesh&&
      (!leveledGround||!scenery.escapePavement.includes(mesh))));
    if(leveledGround)runoffPavement.push(...scenery.escapePavement);
    occupied.push(...scenery.occupied);
    facilityDetails=scenery.details;
  }
  const facilityBatch=(T,root)=>makeBatch(T,root,castShadow);
  if(monaco){
    const first=group.children.length;
    const scenery=buildMonacoScenery({T,group,course,relief,roadBlocked,map,aggregate,concrete,verge,
      makeBatch:facilityBatch,lettering,night,gpu,quality,castShadow,lit});
    occupied.push(...scenery.occupied);
    facilityDetails=scenery.details;
    groundMeshes.push(...group.children.slice(first).filter(mesh=>mesh.name==='Mapped land'||mesh.name==='Quay walls and gangways'));
  }else if(world){
    const architecture=makeBatch(T,group,castShadow);
    const first=group.children.length;
    occupied.push(...buildWorldScenery(T,group,course,architecture,surface,{aggregate,verge},relief,roadBlocked));
    architecture.finish();
    groundMeshes.push(...group.children.slice(first).filter(mesh=>mesh.name==='Mapped land'));
  }
  if(config.paddock)occupied.push([...config.paddock,9,29]);
  if(!grandPrix&&course.pitLane){
    const {box,side}=course.pitLane;
    occupied.push([box.x+box.dz*side*9.7,box.z-box.dx*side*9.7,6,6]);
  }
  if(!grandPrix&&!canal&&!yeonggwang)woodlandBackdrop(T,group,map('woodland.webp'),signature,tint);
  const sample=meters=>Math.round(meters/course.length*n);
  // Chunk longer ribbons to let both renderers reject distant sections.
  function addRibbon(material,options,collect){
    const {from=0,to=n}=options;
    const chunk=grandPrix?55:Math.max(1,to-from);
    for(let i=from;i<to;i+=chunk){
      const mesh=ribbon(T,p,material,{...options,from:i,to:Math.min(i+chunk,to),phase:from});
      collect?.push(mesh);
      group.add(mesh);
    }
  }
  const widthBase=grandPrix?half:undefined;
  function safeRunoffOffset(index,offset){
    const a=p[(index+n-1)%n],b=p[(index+1)%n];
    const turn=Math.atan2(b.dx*a.dz-a.dx*b.dz,a.dx*b.dx+a.dz*b.dz);
    const radius=2*course.length/n/Math.max(.0001,Math.abs(turn));
    if(turn*offset<=0)return offset;
    const innerLimit=yeonggwang?Math.max(half,radius*.92):Math.max(spa?5.2:7.2,radius*(spa?.77:.86));
    return Math.sign(offset)*Math.min(Math.abs(offset),innerLimit);
  }
  const asphalt=new T.MeshStandardMaterial({map:aggregate,bumpMap:aggregate,bumpScale:.017,roughness:spectator&&wet?.31:.94,metalness:spectator&&wet?.16:0,envMapIntensity:spectator&&wet?1.35:1,vertexColors:true});
  // Sample the same world-space grain and tint across the pit junctions.
  const roadTint=new T.Color();
  const roadSurface={meterUV:grandPrix?4.4:6.4,colorAt:(x,z)=>roadTint.setScalar(
    .65+.049*Math.sin(x*.055+z*.027)+.031*Math.sin(z*.11-x*.069))};
  addRibbon(asphalt,{...roadSurface,left:-half,right:half,widthBase},roadMeshes);
  const mainPavement=roadMeshes.slice();
  if(monaco)buildMonacoTunnel({T,group,course,makeBatch:facilityBatch,concrete,castShadow,gpu});
  else if(course.roadTunnel)tunnelShell(T,group,batch,p,...course.roadTunnel.map(sample),width+.5,4.65,lit,castShadow);
  if(course.roadBridge){
    const [from,to]=course.roadBridge.map(sample);
    const deck=new T.MeshStandardMaterial({color:0x7b7972,roughness:.91,side:T.DoubleSide});
    const soffit=ribbon(T,p,deck,{from,to,left:-half-.42,right:half+.42,widthBase,y:-.68});
    soffit.castShadow=castShadow;
    group.add(soffit);
    for(const side of [-1,1]){
      const positions=[],indices=[],uv=[];
      for(let i=from;i<=to;i++){
        const q=p[i],offset=side*(q.halfWidth+.42);
        const x=q.x+q.dz*offset,z=q.z-q.dx*offset;
        positions.push(x,q.y,z,x,q.y-.68,z);uv.push(i*.33,0,i*.33,1);
        const k=positions.length/3-4;if(k>=0)indices.push(k,k+2,k+1,k+1,k+2,k+3);
      }
      group.add(surface(T,positions,indices,uv,deck));
    }
  }
  if(spectator&&line){
    const rubbered=new T.MeshBasicMaterial({map:rubber,color:0x202326,
      transparent:true,opacity:wet?.25:.34,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
    rubber.wrapT=T.RepeatWrapping;
    for(const tire of [-.71,.71]){
      addRibbon(rubbered,{left:tire-.29,right:tire+.29,y:.006,period:48,
        offsetAt:i=>line.offset(i*line.spacing)});
    }
  }
  if(spa&&quality>=1){
    const drain=new T.MeshStandardMaterial({map:concrete,color:0x777e75,roughness:.83});
    for(const [name,from,to,side] of config.corners){
      if(!['La Source','Eau Rouge','Raidillon','Bruxelles','Bus Stop 1'].includes(name))continue;
      const outer=side*(half+1.24),inner=outer-side*.22;
      addRibbon(drain,{left:Math.min(inner,outer),right:Math.max(inner,outer),
        from:sample(from-9),to:sample(to+8),widthBase,y:.013,meterUV:1.2});
      if(quality>=2)for(let i=sample(from-8);i<sample(to+8);i+=2){
        const q=p[i],offset=side*(q.halfWidth+1.13);
        batch.box(0x424b47,q.x+q.dz*offset,(q.y??0)+.018-(q.bank??0)*offset,
          q.z-q.dx*offset,.22,.016,.36,Math.atan2(q.dx,q.dz),batch.metal);
      }
    }
  }
  if(course.noOvertaking){
    const [from,to]=course.noOvertaking;
    const greenLine=new T.MeshStandardMaterial({color:0xa0bd39,roughness:.9});
    for(const side of [-1,1]){
      const edge=side*(half-.32);
      addRibbon(greenLine,{left:edge-.10,right:edge+.10,from,to,y:.012});
    }
  }
  const shoulder=new T.MeshStandardMaterial({map:monaco?concrete:verge,color:monaco?0xaca49a:0xc7bea3,roughness:1});
  const white=new T.MeshStandardMaterial({color:0xece9da,roughness:.91});
  if(yeonggwang){
    // The bridge approach has a dashed lane divider and a blue guidance line.
    const from=yeonggwangSceneryIndex(course,.658),to=yeonggwangSceneryIndex(course,.806);
    const blue=new T.MeshStandardMaterial({color:0x4395bd,roughness:.86});
    addRibbon(blue,{left:-1.08,right:-.975,from,to,y:.010});
    const lane=course.pitLane;
    const inPitMouth=point=>lane&&(
      nearestPit(lane,point.x,point.z,0,lane.speedStart.index).distance<lane.width/2+.15||
      nearestPit(lane,point.x,point.z,lane.exit.index,lane.merge.index).distance<lane.width/2+.15);
    // The return road has a second paved lane outside the cone-defined
    // course, as seen before the S-bend. Keep the timing width unchanged.
    const {A,B,D}=yeonggwangLandmarks(course);
    const outerAt=i=>yeonggwangOuterExtra(course,i%n);
    const wideAt=i=>outerAt(i)>1.55;
    const skip=i=>!wideAt(i)&&!wideAt(i+1);
    const extraOffset=(i,offset)=>(offset-half)/(5.53)*(outerAt(i)-5.53);
    for(const [first,last] of [[B+24,D]]){
      addRibbon(asphalt,{...roadSurface,left:half,right:half+5.53,from:first,to:last,
        offsetAt:extraOffset,skipSegment:skip,y:-.007,meterUV:5},groundMeshes);
      addRibbon(white,{left:half+5.25,right:half+5.37,from:first,to:last,
        offsetAt:extraOffset,skipSegment:i=>outerAt(i)<2.5||outerAt(i+1)<2.5,y:.010});
      addRibbon(white,{left:half+.20,right:half+.31,from:first,to:last,
        skipSegment:i=>outerAt(i)<2.5||outerAt(i+1)<2.5,y:.011});
      addRibbon(white,{left:half+2.68,right:half+2.78,from:first,to:last,
        offsetAt:extraOffset,skipSegment:i=>outerAt(i)<3.5||outerAt(i+1)<3.5||i%8>=3,y:.010});
    }
    const centerline=ribbon(T,p,white,{
      left:-.055,right:.055,y:.010,from:2,to:n-2,
      skipSegment:i=>(i-2)%8>=3||inPitMouth(p[i])||inPitMouth(p[i+1]),
    });
    centerline.name='Yeonggwang dashed centerline';
    group.add(centerline);
  }
  const painted=new T.MeshStandardMaterial({map:concrete,bumpMap:concrete,bumpScale:.015,roughness:.89,vertexColors:true});
  const curbSides=group.userData.curbSides=new Int8Array(n);
  const kerbSegments=leveledGround?(group.userData.kerbSegments=[[],[]]):null;
  const pavedRunoff=signature?new T.MeshStandardMaterial({map:aggregate,color:0x76767a,roughness:1}):null;
  for(const side of [-1,1]) {
    const edge=side*half;
    const outer=edge+side*1.55;
    const shoulderSurface=yeonggwang?{
      ...roadSurface,offsetAt:(i,offset)=>Math.abs(offset)>half?safeRunoffOffset(i,offset)-offset:0,
    }:{};
    addRibbon(yeonggwang?asphalt:shoulder,{...shoulderSurface,left:Math.min(edge,outer),right:Math.max(edge,outer),y:-.014,period:3,widthBase},groundMeshes);
    const skipSegment=entryPaint&&side===course.pitLane.side?i=>
      entryPaint.overlapsEntrance(p[i],edge)||entryPaint.overlapsEntrance(p[(i+1)%n],edge):undefined;
    addRibbon(white,{left:edge-.062,right:edge+.062,y:.009,widthBase,skipSegment});
    // Outboard painted rumble strips only where the circuit turns.
    const curbSections=monaco?config.kerbs.map((_,i)=>monacoKerb(course,i))
      .filter(kerb=>kerb?.side===side).map(kerb=>[kerb.start,kerb.end,kerb]):config.kerbs?config.kerbs.filter(kerb=>kerb[2]===side).map(([from,to])=>[sample(from),sample(to)])
      : grandPrix?config.corners.filter(corner=>corner[3]===side).map(([,from,to])=>[sample(from),sample(to)])
      : yeonggwang||signature||canal?curbRanges(p,side,course.length,canal?.012:undefined):config.curbs;
    for(const [from,to,kerb] of curbSections) {
      if(to>from){
        for(let i=from;i<to;i++)curbSides[i%n]|=side<0?1:2;
        const curb=raisedCurb(T,p,painted,from,to,side,half,!!widthBase,spa||kerb&&!kerb.redWhite&&from*course.length/n>=2520&&from*course.length/n<2770?0xe9b638:undefined,kerb);
        if(kerbSegments){
          const positions=curb.geometry.attributes.position.array,indices=curb.geometry.index.array;
          const stride=(curbProfile.length-1)*6*(kerb?4:1);
          const segments=kerbSegments[side<0?0:1];
          for(let i=from;i<to;i++){
            const start=(i-from)*stride;
            segments[i%n]={positions,indices,start,end:start+stride,width:kerb?.width??CURB_OUTSIDE};
          }
        }
        roadMeshes.push(curb);
        group.add(curb);
      }
    }
  }

  if(park){
    // Flush exit strips and their white limits are separate from the raised kerbs.
    for(const [from,to,side] of [[640,660,1],[681,719,-1],[1894,1926,1],[2275,2322,1],
      [2584,2631,1],[3671,3701,-1],[3793,3848,-1],[4991,5095,1]]){
      const inner=side*(half+.08),outer=side*(half+.83);
      addRibbon(painted,{left:Math.min(inner,outer),right:Math.max(inner,outer),from:sample(from),
        to:sample(to),widthBase,y:.012,meterUV:2,colorAt:(x,z)=>{
          const stripe=Math.floor((x*.74+z*.68)*1.04);
          return roadTint.setHex(stripe%2===0?0xb73230:0xe8e6d9);
        }},roadMeshes);
      const lip=outer+side*.08;
      addRibbon(white,{left:Math.min(outer,lip),right:Math.max(outer,lip),from:sample(from),
        to:sample(to),widthBase,y:.014});
    }
  }

  if(signature)for(const [from,to,side] of config.tires){
    const pavement=ribbon(T,p,pavedRunoff,{left:Math.min(side*(half+1.55),side*7.2),right:Math.max(side*(half+1.55),side*7.2),from:sample(from),to:sample(to),y:-.024});
    if(leveledGround)runoffPavement.push(pavement);
    group.add(pavement);
  }

  if(relief){
    const grass=new T.MeshStandardMaterial({map:verge,color:new T.Color(0x85916b).multiply(new T.Color(tint)),roughness:1});
    for(const side of [-1,1]){
      // Keep the driving verge tied to the road height, then drop its edge to
      // the adjacent terrain. Tight inside turns taper before the offset folds.
      const inner=side*(half+1.56),outer=side*(half+3.3);
      const end=side*14;
      for(const [left,right] of [[inner,outer],[outer,end]]){
        addRibbon(grass,{left:Math.min(left,right),right:Math.max(left,right),widthBase,y:-.03,
          offsetAt:(i,o)=>safeRunoffOffset(i,o)-o,
          gradeEdge:(q,x,z,offset)=>leveledGround?leveledGround(x,z)??q.y:
            Math.abs(offset)>half+4?relief.elevation(x,z):q.y,
        },groundMeshes);
      }
    }
  }
  const gravel=new T.MeshStandardMaterial({map:stones,bumpMap:stones,bumpScale:.032,color:0xe2d1b8,roughness:1});
  function addGravel(options){
    if(!leveledGround){
      addRibbon(gravel,options,groundMeshes);
      return;
    }
    const {left,right,from=0,to=n,offsetAt,widthBase}=options;
    const smooth=t=>t*t*(3-2*t);
    const clamp01=t=>Math.max(0,Math.min(1,t));
    const spacing=course.length/n;
    addRibbon(gravel,{...options,crossCuts:6,y:-.004,
      gradeEdge:(q,x,z,offset,station,shift)=>{
        const baseline=leveledGround(x,z)??q.y??0;
        const native=relief?relief.elevation(x,z)-baseline:.21;
        const halfWidth=q.halfWidth??half;
        const edge=raw=>{
          const adjusted=widthBase?raw+Math.sign(raw)*(halfWidth-widthBase):raw;
          return adjusted+(offsetAt?.(station,adjusted)??0);
        };
        const span=Math.abs(edge(right)-edge(left));
        const limit=Math.min(.62,span*.09);
        const grade=Math.max(-limit,Math.min(limit,native));
        const across=(offset-left)/(right-left);
        const bankWeight=4*across*(1-across);
        const apron=smooth(clamp01((Math.abs(shift)-halfWidth-1.42)/2));
        const ends=smooth(clamp01(Math.min(station-from,to-station)*spacing/8));
        return baseline+grade*bankWeight*apron*ends+(q.bank??0)*shift;
      },
    },gravelMeshes);
  }
  if(spielberg||world){
    const runway=new T.MeshStandardMaterial({map:aggregate,color:0x858483,roughness:.93});
    const runoffPaint=new T.MeshStandardMaterial({map:concrete,vertexColors:true,roughness:.88});
    for(const [kind,side,anchors] of config.runoff){
      const from=sample(anchors[0][0]),to=sample(anchors.at(-1)[0]);
      const sideOffset=(index,ratio)=>{
        const [inner,outer]=sectionValue(anchors,index*course.length/n);
        return safeRunoffOffset(index,side*(inner+(outer-inner)*ratio));
      };
      const gradeEdge=(q,x,z)=>leveledGround?(leveledGround(x,z)??q.y):relief.elevation(x,z)+.25;
      const options={left:0,right:1,from,to,y:kind==='gravel'?-.013:.018,meterUV:3.1,
        offsetAt:(i,o)=>sideOffset(i,side>0?o:1-o)-o,gradeEdge};
      if(kind==='gravel')addGravel(options);
      else addRibbon(runway,options,leveledGround?runoffPavement:roadMeshes);
      const striped=kind==='asphalt'&&(from===sample(408)||from===sample(3954));
      if(striped){
        const colors=[0xb93037,0xe7e4d8,0xbe373d];
        colors.forEach((color,index)=>{
          const left=index/3,right=(index+1)/3;
          addRibbon(runoffPaint,{left,right,from:from+2,to:to-2,y:.028,meterUV:4,gradeEdge,
            offsetAt:(i,o)=>sideOffset(i,(.12+.82*(side>0?o:1-o)))-o,
            colorAt:()=>roadTint.setHex(color),
          });
        });
      }
    }
  }
  if(park){
    const scenery=buildMonzaScenery({T,group,batch,course,surface,lettering,ribbon:(material,options)=>material===gravel?addGravel(options):addRibbon(material,options,leveledGround?runoffPavement:roadMeshes),
      aggregate,concrete,gravel,relief:park,quality,createBatch:makeBatch});
    if(leveledGround)runoffPavement.push(...scenery.escapePavement);
    occupied.push(...scenery.occupied);
    facilityDetails=scenery.details;
  }
  // A consistent race-day spectator corridor on every selectable circuit.
  // All coordinates are derived from the sampled road tangent, never world axes.
  if(!yeonggwang){
  const crowd=[0xc8433d,0x3279a7,0xe7c35a,0xe4e2d4,0x65904d,0x333f57];
  const stage=(fraction,side)=>{
    const q=p[Math.floor(fraction*n)],yaw=Math.atan2(q.dx,q.dz),base=q.y??0;
    const at=(across,along)=>[q.x+q.dz*across+q.dx*along,q.z-q.dx*across+q.dz*along];
    const box=(color,across,along,up,w,h,d)=>{
      const [x,z]=at(across,along);batch.box(color,x,base+up,z,w,h,d,yaw);
    };
    const tube=(color,a,b,r)=>{
      const [ax,az]=at(a[0],a[1]),[bx,bz]=at(b[0],b[1]);
      batch.tube(color,ax,base+a[2],az,bx,base+b[2],bz,r);
    };
    return {q,yaw,base,at,box,tube,side};
  };
  const stands=[[.04,-1,28],[.16,1,42],[.25,1,35],[.40,-1,30],[.60,-1,40],[.75,1,32],[.89,-1,26]];
  for(const [fraction,side,length] of stands){
    const {box,tube}=stage(fraction,side),center=side*(half+28);
    box(0x616b70,center,0,1.35,16,2.7,length);
    for(let row=0;row<7;row++){
      const lane=center-side*(6.8-row*2.05),height=2.7+row*.72;
      box(0xb9bdb8,lane,0,height-.22,2.1,.28,length);
      for(let meter=-length/2+1;meter<length/2-1;meter+=1.35){
        const index=Math.floor((meter+length/2)*7+row*13);
        if(index%11===0)continue;
        const color=crowd[index%crowd.length];
        box(color,lane,meter,height+.29,.53,.72,.48);
        box(0xd6b195,lane,meter,height+.78,.29,.29,.28);
      }
    }
    for(const across of [center-side*8,center+side*8])for(const along of [-length/2,length/2]){
      tube(0x545f66,[across,along,.1],[across,along,7.8],.08);
    }
    box(0x343d43,center,0,8.15,18,.28,length+1);
    for(let meter=-length/2;meter<=length/2;meter+=3.5){
      tube(0x6d777b,[center-side*9,meter,1.2],[center-side*9,meter,4],.04);
    }
    // Small team tents and flagpoles behind the grandstand.
    for(let tent=-1;tent<=1;tent++){
      box(tent===0?0xb83840:0xd8dddb,center+side*16,tent*10,2.65,7,.26,7);
      for(const edge of [-3.1,3.1])for(const depth of [-3.1,3.1]){
        tube(0x858c8a,[center+side*16+edge,tent*10+depth,.1],[center+side*16+edge,tent*10+depth,2.65],.055);
      }
    }
    for(const meter of [-length/3,0,length/3]){
      tube(0x9da5a6,[center,meter,8.2],[center,meter,12.4],.055);
      box(meter===0?0xc33940:0xe7e7e1,center,meter+.55,11.8,.07,.78,1.1);
    }
  }
  // Mesh safety fence and sponsor barrier follow the same featured straight.
  const spectatorFencePanel=new T.PlaneGeometry(2.5,3.5);
  for(let i=0;i<72;i++){
    const fraction=.10+i*2.3/course.length;
    const {box,tube,side}=stage(fraction,1),edge=side*(half+7.4);
    box(i%6<2?0xb43742:i%6<4?0xe8e8e3:0x343a40,edge,0,.55,.7,1.1,2.3);
    {
      tube(0x9da7a7,[edge+side*.3,0,.05],[edge+side*.3,0,4.3],.045);
      tube(0x9da7a7,[edge+side*.3,0,4.3],[edge+side*.95,0,4.8],.04);
      const [fx,fz]=stage(fraction,1).at(edge+side*.3,1.1);
      const mesh=new T.Mesh(spectatorFencePanel,meshFence);
      mesh.position.set(fx,(stage(fraction,1).base)+2,fz);
      mesh.rotation.y=stage(fraction,1).yaw+Math.PI/2;
      group.add(mesh);
    }
  }
  const safetyTire=new T.TorusGeometry(.42,.16,5,9);
  const safetyTireMaterial=new T.MeshStandardMaterial({color:0x24272a,roughness:1});
  for(let i=0;i<24;i++){
    const {box,at,base}=stage(.44+i*.0018,-1),edge=-(half+8);
    const [tx,tz]=at(edge,0);
    for(let level=0;level<2;level++){
      const tire=new T.Mesh(safetyTire,safetyTireMaterial);
      tire.rotation.x=Math.PI/2;tire.position.set(tx,base+.38+level*.55,tz);group.add(tire);
    }
    if(i%4===0)box(0xe4e4df,edge-1,0,.6,.3,1.2,2.1);
  }
  // Pedestrian bridge, video board and staffed marshal post at the grandstand exit.
  {
    const {box,tube,at,base,yaw}=stage(.32,1);
    box(0x424d52,0,0,6.5,half*2+24,.5,3.3);
    for(const side of [-1,1]){
      tube(0x6f7c80,[side*(half+10),0,.1],[side*(half+10),0,6.5],.14);
      box(0x7d8586,side*(half+10),0,7.45,.14,1.4,3.3);
    }
    const sign=lettering(T,'SCUD  MOTORSPORT  /  TIME ATTACK',{width:1024,height:128,background:'#25303b',accent:'#bd3441'});
    const [sx,sz]=at(0,-1.8),board=new T.Mesh(new T.PlaneGeometry(half*2+20,2.2),sign);
    board.position.set(sx,base+7.5,sz);board.rotation.y=yaw+Math.PI;group.add(board);
    box(0x45525c,half+18,-13,3.7,2.7,7.4,2.7);
    const screen=lettering(T,'SCUD  LIVE  /  05',{width:512,height:256,background:'#151c24',accent:'#ca3444'});
    const [vx,vz]=at(half+18,-14.5),display=new T.Mesh(new T.PlaneGeometry(6,3),screen);
    display.position.set(vx,base+9,vz);display.rotation.y=yaw+Math.PI;group.add(display);
    box(0xd0d5d2,-half-13,11,2.2,3.5,.22,3.5);
    box(0xa35430,-half-13,11,1.1,3.2,2.2,3.2);
    for(const edge of [-1.5,1.5])tube(0x677278,[-half-13+edge,11,0],[-half-13+edge,11,2.4],.06);
  }
  }
  group.userData.trackDetails=[...facilityDetails,...buildVegetation({T,root:group,course,atlas:map('foliage.webp'),
    relief:relief??park??(yeonggwang?{elevation:yeonggwangElevation}:null),season,occupied,gpu,forest:yeonggwang||grandPrix&&quality>=1&&!world?.desert&&!world?.street,barrier:park?monzaBarrier:null,woodland:spielberg?spielbergWoodland:yeonggwang?yeonggwangWoodland:null})];
  if(!grandPrix&&!canal&&!yeonggwang){
    const [from,to,side,extent]=config.rails[0];
    const inside=side*(half+1.57),outside=side*(extent-.28);
    addGravel({left:Math.min(inside,outside),right:Math.max(inside,outside),from,to,y:-.025,meterUV:2.8});
  }
  if(grandPrix){
    const paintedVerge=new T.MeshStandardMaterial({map:aggregate,color:0x468764,roughness:.95});
    for(const [from,to,side] of config.paintedVerge){
      const edge=side*(half+.50),outer=side*(half+(spa?2.35:1.53));
      addRibbon(paintedVerge,{left:Math.min(edge,outer),right:Math.max(edge,outer),
        from:sample(from),to:sample(to),y:.004,widthBase},leveledGround?runoffPavement:groundMeshes);
    }
    for(const [from,to,side,extent] of park||spielberg||world?[]:config.gravel){
      const inner=side*(half+1.56),outer=side*extent;
      addGravel({
        left:Math.min(inner,outer),right:Math.max(inner,outer),
        from:sample(from),to:sample(to),y:-.027,period:3,widthBase,meterUV:3.2,
        offsetAt:(i,o)=>safeRunoffOffset(i,o)-o,
        gradeEdge:relief?(q,x,z,offset)=>leveledGround?leveledGround(x,z)??q.y:
          Math.abs(offset)>half+3.3?relief.elevation(x,z)+.08:q.y:undefined,
      });
    }
  }

  const tireMark=new T.MeshBasicMaterial({map:rubber,transparent:true,opacity:.52,depthWrite:false});
  for(const [first,last,drift] of config.rubber)for(const tire of [-.65,.65]){
    const from=meters?sample(first):first,to=meters?sample(last):last;
    group.add(ribbon(T,p,tireMark,{left:tire-.15,right:tire+.15,from,to,period:to-from,y:.022,offsetAt:i=>drift*Math.sin(Math.PI*(i-from)/(to-from))}));
  }

  const pit=course.pitLane;
  const start=p[0],heading=Math.atan2(start.dx,start.dz),startWidth=monaco?(start.halfWidth??half)*2:width;
  for(let row=0;row<2;row++)for(let col=0;col<18;col++) {
    const dx=((col+.5)/18-.5)*startWidth,dz=(row-.5)*startWidth/18;
    batch.box((row+col)%2?0xe6e4d8:0x262f32,start.x+dx*start.dz+dz*start.dx,.022+(start.y??0),start.z-dx*start.dx+dz*start.dz,startWidth/18,.014,startWidth/18,heading);
  }
  if(pit&&!pit.bypassesControl){
    for(const q of new Set([pit.start,pit.safety1,pit.safety2])){
      if(q===start)continue;
      batch.box(q===pit.start?0xf0eee7:0xf0c265,q.x,(q.y??0)+.026,q.z,(q.halfWidth??width/2)*2,.018,.12,Math.atan2(q.dx,q.dz));
    }
  }
  if(spielberg||world){
    const grid=p[sample(course.gridStartDistance)],yaw=Math.atan2(grid.dx,grid.dz);
    batch.box(0xf2eee5,grid.x,grid.y+.022,grid.z,grid.halfWidth*2,.016,.21,yaw);
    for(let i=0;i<10;i++){
      const q=p[(sample(course.gridStartDistance-6-i*8)+n)%n],lane=(i%2?1:-1)*2.65;
      for(const [across,along,w,d] of [[0,-2.4,3.2,.13],[-1.6,-1.69,.13,1.5],[1.6,-1.69,.13,1.5]]){
        const x=q.x+q.dz*(lane+across)+q.dx*along,z=q.z-q.dx*(lane+across)+q.dz*along;
        batch.box(0xe1ded3,x,q.y+.022,z,w,.016,d,Math.atan2(q.dx,q.dz));
      }
    }
    for(const [distance,label] of [...course.drs.map(z=>[z.start,'DRS']),...course.sectorDistances.map((d,i)=>[d,'S'+(i+1)])]){
      const q=p[sample(distance)],x=q.x+q.dz*(q.halfWidth+2),z=q.z-q.dx*(q.halfWidth+2);
      const board=new T.Mesh(new T.PlaneGeometry(1.45,.66),lettering(T,label,{width:192,height:96,background:'#283038',accent:'#65b382'}));
      board.position.set(x,q.y+1.26,z);board.rotation.y=Math.atan2(q.dx,q.dz)+Math.PI;group.add(board);
      batch.box(0xb6bbba,x,q.y+.56,z,.11,1.12,.11);
    }
  }
  for(const slot of course.gridSlots??[]){
    const dx=Math.sin(slot.heading),dz=Math.cos(slot.heading);
    const paint=(across,along,w,d)=>batch.box(0xece9da,
      slot.x+dz*across+dx*along,slot.y+.018,slot.z-dx*across+dz*along,w,.012,d,slot.heading);
    const direction=yeonggwang?-1:1;
    paint(0,direction*1.6,2.2,.10);
    for(const side of [-1,1])paint(side*1.05,direction*1.0,.10,1.2);
  }
  for(let i=0;!spa&&!canal&&!spielberg&&!yeonggwang&&!world&&i<7;i++) {
    const x=i%2?1.75:-1.75,z=-4-i*3.5;
    batch.box(0xd4d5ca,x,.019,z,1.8,.014,.085);
    for(const side of [-1,1])batch.box(0xd4d5ca,x+side*.855,.019,z-.41,.09,.014,.83);
  }
  const coneBody=new T.CylinderGeometry(.045,.19,.45,14),band=new T.CylinderGeometry(.091,.111,.066,14);
  for(let i=1;!grandPrix&&!canal&&!yeonggwang&&i<n;i+=8){
    const q=p[i];
    for(const side of [-1,1]){
      if(pit&&side===pit.side&&(i>=n+pit.first||i<=pit.last))continue;
      const shade=signature?0xef671f:side<0?0xe4b537:0x326c9b,x=q.x+q.dz*side*(half+.73),z=q.z-q.dx*side*(half+.73);
      batch.box(shade,x,.037,z,.49,.074,.49);
      batch.unit(coneBody,shade,x,.291,z,1,1,1);
      batch.unit(band,0xe8e8dc,x,.345,z,1,1,1);
    }
  }
  if(pit)pitFacilities(T,group,batch,course,asphalt,roadSurface,relief,railMetal,meshFence,lit,spectator,roadMeshes,entryPaint,castShadow,mainPavement);
  // An underlay tracks the same footprint as the safety barrier, including
  // pit branches and the Monza escape road. Keep the authored surfaces above it.
  const underlay=new T.MeshStandardMaterial({map:monaco?concrete:verge,color:tint,roughness:1});
  verge.wrapS=verge.wrapT=T.RepeatWrapping;
  roadMeshes.push(...runoffPavement);
  if(gravelMeshes.length)lowerGroundUnderRoad(gravelMeshes,roadMeshes);
  const shadowVerge=[];
  const shapedSurfaces=[...gravelMeshes,...runoffPavement];
  const shapedHeight=shapedSurfaces.length?buildGroundMeshHeight(shapedSurfaces):null;
  const runoffHeight=leveledGround?(x,z)=>shapedHeight?.(x,z)??leveledGround(x,z):null;
  group.userData.runoffHeight=runoffHeight;
  for(const mesh of gravelMeshes)mesh.name='Sloped gravel';
  for(const {positions,indices,uv} of rails.groundTiles()){
    if(runoffHeight)for(let i=0;i<positions.length;i+=3){
      const height=runoffHeight(positions[i],positions[i+2]);
      if(height!==undefined)positions[i+1]=height-.038;
    }
    const ground=surface(T,positions,indices,uv,underlay);
    ground.name='Runoff ground';
    groundMeshes.push(ground);
    if(monaco)shadowVerge.push(ground);
    group.add(ground);
  }
  lowerGroundUnderRoad(groundMeshes,gravelMeshes.length?[...roadMeshes,...gravelMeshes]:roadMeshes);
  if(monaco){
    const renderedVerge=buildGroundMeshHeight(shadowVerge);
    group.userData.runoffHeight=(x,z)=>renderedVerge(x,z,runoffHeight(x,z))??runoffHeight(x,z);
    group.userData.shadowHeight=buildGroundMeshHeight([...roadMeshes,...shadowVerge]);
  }
  if(monaco)buildMonacoBarriers({T,group,course,paths:rails.paths,makeBatch,surface,railMetal,meshFence,
    details:group.userData.trackDetails});
  for(const boundary of monaco?[]:rails.paths){
    const groundHeight=world?null:leveledGround??relief?.elevation;
    const path=groundHeight?boundary.map(point=>({...point,y:groundHeight(point.x,point.z)??point.y})):boundary;
    for(let i=0;i<path.length-1;i+=60){
      const posts=makeBatch(T,group);
      trackRails(T,group,posts,path,i,Math.min(i+60,path.length-1),1,0,null,
        railMetal,park||world?.street?meshFence:null,null,1,yeonggwang?2:1);
      posts.finish();
    }
  }

  if(park){
    const tire=new T.CylinderGeometry(.39,.39,.25,10);
    for(const [start,end,side] of monzaTireWalls){
      const stacks=makeBatch(T,group);
      for(let distance=start;distance<=end;distance+=1.08){
        const q=p[sample(distance)],offset=side*(monzaBarrier(course,sample(distance)*course.length/n,side)-.53);
        const x=q.x+q.dz*offset,z=q.z-q.dx*offset;
        if(createMonzaEscape(course).contains(x,z,3))continue;
        for(let row=0;row<3;row++)stacks.unit(tire,0x29292b,x,.12+row*.25,z,1,1,1);
      }
      stacks.finish();
    }
  }else if(grandPrix&&config.gravel.length){
    const tire=new T.CylinderGeometry(.39,.39,.22,12);
    const [first,last,side,extent]=config.gravel[0];
    const from=sample(first),to=sample(last);
    for(let i=from;i<to;i+=3){
      const q=p[i],offset=safeRunoffOffset(i,side*(extent+.58));
      if(Math.abs(offset)<q.halfWidth+3)continue;
      const x=q.x+q.dz*offset,z=q.z-q.dx*offset;
      const ground=relief?relief.elevation(x,z):0;
      for(let row=0;row<3;row++){
        batch.unit(tire,i%2===0?0x29292a:0x853635,x,ground+.11+row*.22,z,1,1,1);
      }
    }
  }
  const logo=signature?new T.MeshBasicMaterial({map:map('scud-wordmark.png'),alphaTest:.44,side:T.DoubleSide}):null;
  if(grandPrix){
    if(spa)spaFacilities(T,group,batch,course,relief,lit,true,quality);
    // Name boards face the driver on approach, outside the white line.
    const landmarkNames=spielberg?['T1 Niki Lauda','T3 Remus','T4 Rauch','T9 Rindt']:spa?['La Source','Eau Rouge','Pouhon 1','Blanchimont 1','Bus Stop 1']:
      ['Rettifilo 1','Roggia 1','Lesmo 1','Ascari 1','Parabolica'];
    for(const [name,from,,side] of config.corners){
      if(!landmarkNames.includes(name))continue;
      const q=p[sample(from-22)],offset=-side*(q.halfWidth+3.8);
      const x=q.x+q.dz*offset,z=q.z-q.dx*offset;
      const y=q.y??0,yaw=Math.atan2(q.dx,q.dz);
      const label=lettering(T,name.replace(/ 1$/,'').toUpperCase(),{
        width:512,height:100,background:spa?'#283937':'#233444',accent:spa?'#e4b339':'#449773'
      });
      const board=new T.Mesh(new T.PlaneGeometry(4.6,.9),label);
      board.position.set(x,y+1.65,z);board.rotation.y=yaw+Math.PI;group.add(board);
      for(const d of [-1.75,1.75])batch.box(0x737b7e,x+q.dz*d,y+.85,z-q.dx*d,.08,1.7,.08,yaw,batch.metal);
    }
    const markers=new Map();
    if(park){
      for(const [distance,sides] of [[611,[1]],[1819,[-1]],[2200,[1]],[2538,[1]],[3625,[-1]],[4830,[-1,1]]]){
        for(const lead of [150,100,50])for(const side of sides){
          const q=p[sample(distance-lead)],offset=side*(q.halfWidth+1.8);
          const x=q.x+q.dz*offset,z=q.z-q.dx*offset;
          batch.box(0xc7c7bf,x,.85,z,.08,1.7,.085);
          if(!markers.has(lead))markers.set(lead,lettering(T,String(lead),
            {width:128,height:80,background:'#292d2e',accent:'#e3e1d3'}));
          const board=new T.Mesh(new T.PlaneGeometry(1.24,.79),markers.get(lead));
          board.position.set(x,1.49,z);board.rotation.y=Math.atan2(q.dx,q.dz)+Math.PI;group.add(board);
        }
      }
    }else if(!monaco)for(const distance of config.brakingZones)for(const lead of [150,100,50,25]){
      const q=p[sample(distance-lead)],offset=q.halfWidth+3;
      const yaw=Math.atan2(q.dx,q.dz);
      const x=q.x+q.dz*offset,z=q.z-q.dx*offset;
      batch.box(0x555653,x,.75+(q.y??0),z,.09,1.5,.09);
      if(!markers.has(lead))markers.set(lead,lettering(T,String(lead),{width:128,height:80,background:'#333a3d',accent:'#5d9a73'}));
      const board=new T.Mesh(new T.PlaneGeometry(1.4,.83),markers.get(lead));
      board.position.set(x,1.45+(q.y??0),z);board.rotation.y=yaw+Math.PI;group.add(board);
    }
  }
  else if(!canal&&!yeonggwang)paddock(T,group,batch,aggregate,config.paddock,logo,lit);
  if(spielberg||world){
    const start=p[sample(course.gridStartDistance)];
    gantry(T,group,batch,[start.x,start.z,Math.atan2(start.dx,start.dz),start.y],null,course.name,half+1.8,pit?.side,lit);
  }else if(!spa&&!yeonggwang)gantry(T,group,batch,config.gantry,logo,monza?'MONZA  /  GP CIRCUIT':canal?'CANAL DISTRICT':null,monza||canal?half+1.8:undefined,pit?.side,lit);
  if(signature){
    const [x,z]=config.infieldLogo;
    const symbol=new T.MeshBasicMaterial({map:map('scud-symbol.png'),alphaTest:.44,side:T.DoubleSide});
    const emblem=new T.Mesh(new T.PlaneGeometry(23,5.68),symbol);
    emblem.rotation.x=-Math.PI/2;emblem.rotation.z=Math.PI/2;
    emblem.position.set(x,-.048,z);group.add(emblem);
    for(const distance of config.brakeBoards){
      const point=p[sample(distance)],offset=half+2.05;
      const x=point.x+point.dz*offset,z=point.z-point.dx*offset;
      const rotation=Math.atan2(point.dx,point.dz);
      batch.box(0x28292b,x,.48,z,.07,.96,.07);
      const label=lettering(T,String(config.hairpinEntry-distance),{width:128,height:96,background:'#272930',accent:'#e31836'});
      const board=new T.Mesh(new T.PlaneGeometry(.9,.66),label);
      board.position.set(x,1.16,z);
      board.rotation.y=rotation+Math.PI;
      group.add(board);
    }
    const tire=new T.CylinderGeometry(.38,.38,.22,12);
    for(const [from,to,side] of config.tires)for(let i=sample(from);i<sample(to);i++){
      const q=p[i],offset=side*7.7;
      for(let row=0;row<3;row++){
        const color=(Math.floor(i/5)+row)%2===0?0x271f22:0xab172c;
        batch.unit(tire,color,q.x+q.dz*offset,.12+row*.22,q.z-q.dx*offset,1,1,1);
      }
    }
  }
  if(night)nightLighting(T,group,course,wet,gpu);
  if(environment){
    group.userData.updateWetSurface=addWetSurface(T,group,course,asphalt,environment,gpu,spectator?line:null);
    group.userData.updateWetSurface(0);
  }
  batch.finish();
  return group;
}

function curbRanges(points,side,length,threshold=.027) {
  const ranges=[];
  let start=null;
  for(let i=0;i<=points.length;i++){
    const a=points[(i+points.length-2)%points.length],b=points[(i+2)%points.length];
    const angle=Math.atan2(b.dx*a.dz-a.dx*b.dz,a.dx*b.dx+a.dz*b.dz);
    const onCorner=i<points.length&&angle*side*points.length/(4*length)>threshold;
    if(onCorner&&start===null)start=i;
    if(!onCorner&&start!==null){
      if(i-start>=5)ranges.push([start,i]);
      start=null;
    }
  }
  return ranges;
}

export function updateCircuitScenery(track,cameraPosition,lodScale=1) {
  for(const detail of track?.userData.trackDetails??[]){
    const {mesh,far,x,z,radius}=detail;
    const limit=radius*lodScale;
    const margin=detail.near===undefined?0:detail.hysteresis??Math.min(36,limit*.12);
    const threshold=limit+(detail.near?margin:-margin);
    const near=(cameraPosition.x-x)**2+(cameraPosition.z-z)**2<threshold**2;
    if(near===detail.near)continue;
    detail.near=mesh.visible=near;
    far.visible=!near;
  }
}

export function disposeCircuit(group) {
  const geometries=new Set(),materials=new Set(),textures=new Set(group.userData.ownedTextures??[]);
  group.traverse(object=>{
    if(object.isInstancedMesh)object.dispose();
    if(object.geometry)geometries.add(object.geometry);
    if(object.material)for(const material of [object.material].flat())materials.add(material);
  });
  for(const material of materials){
    if(material.map)textures.add(material.map);
    if(material.bumpMap)textures.add(material.bumpMap);
    material.dispose();
  }
  for(const geometry of geometries)geometry.dispose();
  for(const texture of textures)texture.dispose();
}
