import {accessRoads,buildings,bull,escapes,fields,plazas,stands} from './tracks/red-bull-ring-data.js';
import {distantSpielberg} from './tracks/red-bull-ring-terrain.js';

export function addSpielbergMountainTerrain(T,group,near,tint,surface){
  const {originX,originZ,columns,rows,step,elevation}=distantSpielberg;
  const edgeX=near.originX+(near.columns-1)*near.step;
  const edgeZ=near.originZ+(near.rows-1)*near.step;
  const color=new T.Color(tint).lerp(new T.Color(0x486960),.63);
  const material=new T.MeshStandardMaterial({color,roughness:1,vertexColors:true});
  const inside=(x,z)=>x>near.originX&&x<edgeX&&z>near.originZ&&z<edgeZ;
  // Force the far grid to share the footprint boundary of the detailed tiles.
  const axis=(start,count,low,high)=>Array.from(new Set([low,high,
    ...Array.from({length:count},(_,i)=>start+i*step)])).sort((a,b)=>a-b);
  const xs=axis(originX,columns,near.originX,edgeX),zs=axis(originZ,rows,near.originZ,edgeZ);
  for(let i=0;i<xs.length-1;i+=8)for(let j=0;j<zs.length-1;j+=8){
    const positions=[],indices=[],uv=[],tints=[];
    for(let k=i;k<Math.min(i+8,xs.length-1);k++)for(let l=j;l<Math.min(j+8,zs.length-1);l++){
      if(inside((xs[k]+xs[k+1])/2,(zs[l]+zs[l+1])/2))continue;
      const at=positions.length/3;
      for(const [x,z] of [[xs[k],zs[l]],[xs[k],zs[l+1]],[xs[k+1],zs[l]],[xs[k+1],zs[l+1]]]){
        const distance=Math.max(0,near.originX-x,x-edgeX,near.originZ-z,z-edgeZ);
        const t=Math.min(1,distance/170);
        const h=elevation(x,z),y=distance<171?near.elevation(x,z)*(1-t)+h*t:h;
        const shade=.69+.22*Math.min(1,Math.max(0,(y+130)/625))+.055*Math.sin(x*.006+z*.007);
        positions.push(x,y-.24,z);tints.push(shade,shade,shade);
      }
      indices.push(at,at+1,at+2,at+2,at+1,at+3);
    }
    if(indices.length)group.add(surface(T,positions,indices,uv,material,tints));
  }
}

export function buildSpielbergScenery({T,group,course,relief,aggregate,concrete,lettering,surface,makeBatch,season}){
  const occupied=[],details=[];
  const asphalt=new T.MeshStandardMaterial({map:aggregate,color:0x7b7e7b,roughness:.96,side:T.DoubleSide});
  const slab=new T.MeshStandardMaterial({map:concrete,color:0xa3a199,roughness:.91,side:T.DoubleSide});
  const field=new T.MeshStandardMaterial({color:season==='winter'?0x9a8868:season==='autumn'?0xa48649:0x637440,
    map:concrete,side:T.DoubleSide,roughness:1});
  function area(path,material){
    const vertices=path.map(([x,z])=>new T.Vector2(x,z));
    const indices=T.ShapeUtils.triangulateShape(vertices,[]).flat();
    const positions=path.flatMap(([x,z])=>[x,relief.elevation(x,z)+.07,z]);
    const uv=path.flatMap(([x,z])=>[x/12,z/12]);
    group.add(surface(T,positions,indices,uv,material));
  }
  function road(width,path){
    const positions=[],uv=[],triangles=[];
    for(const [i,[x,z]] of path.entries()){
      const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)];
      const dx=b[0]-a[0],dz=b[1]-a[1],scale=width/2/Math.max(.001,Math.hypot(dx,dz));
      for(const s of [-1,1]){
        const px=x+s*dz*scale,pz=z-s*dx*scale;
        positions.push(px,relief.elevation(px,pz)+.055,pz);uv.push(px/5,pz/5);
      }
      if(i>0){const a=i*2-2;triangles.push(a,a+2,a+1,a+1,a+2,a+3);}
    }
    const mesh=surface(T,positions,triangles,uv,asphalt);
    group.add(mesh);
    return mesh;
  }
  for(const vertices of fields)area(vertices,field);
  for(const [,vertices] of plazas)area(vertices,slab);
  for(const item of accessRoads)road(...item);
  const escapePavement=escapes.map(item=>road(...item));

  function structure(x,z,radius,name,build){
    const close=new T.Group(),far=new T.Group(),y=relief.elevation(x,z);
    const detailed=makeBatch(T,close),simple=makeBatch(T,far);
    close.position.set(x,y,z);far.position.copy(close.position);
    close.name=far.name=name;
    build(detailed,simple,close);
    detailed.finish();simple.finish();far.rotation.copy(close.rotation);group.add(close,far);
    details.push({mesh:close,far,x,z,radius});far.visible=false;
  }
  function sign(root,text,w,h,x,y,z,yaw){
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),lettering(T,text,{width:512,height:112,
      background:'#202934',accent:'#ec3050'}));
    mesh.position.set(x,y,z);mesh.rotation.y=yaw;root.add(mesh);
  }

  for(const [label,x,z,width,length,yaw,roof] of stands){
    const co=Math.cos(yaw),si=Math.sin(yaw);
    const p=course.points.reduce((best,q)=>
      (q.x-x)**2+(q.z-z)**2<(best.x-x)**2+(best.z-z)**2?q:best);
    const facing=Math.sign((p.x-x)*co-(p.z-z)*si)||1;
    const rows=roof?10:8,depth=Math.min(width,23),rise=roof?8:5.6;
    occupied.push([x,z,Math.abs(co*width/2)+Math.abs(si*length/2),Math.abs(si*width/2)+Math.abs(co*length/2)]);
    structure(x,z,roof?510:330,label,(near,far,root)=>{
      const box=(batch,shade,offset,y,d,w,h,l)=>batch.box(shade,offset*co+d*si,y,-offset*si+d*co,w,h,l,yaw);
      box(far,0x666e73,0,1.8,0,depth,4,length);
      if(roof)box(far,0x3a4651,0,rise+3,0,width,.8,length);
      for(let r=0;r<rows;r++){
        const t=r/rows,offset=facing*depth*(.5-t),y=.48+rise*t;
        box(near,r%2===0?0x879093:0x747d81,offset,y,0,depth/rows+.12,.55,length);
        for(let d=-length/2+4;d<length/2-2;d+=10){
          const color=label==='RED BULL'?0x394b68:0x435668;
          box(near,(r+Math.round(d/10))%6===0?0xb53540:color,offset,y+.36,d,.5,.28,8.3);
        }
      }
      if(roof){
        box(near,0x404c57,-facing*2,rise+3,0,width*.91,.62,length+1);
        for(let along=-length/2+3;along<length/2;along+=15){
          box(near,0xa7adb1,-facing*(width/2-1),(rise+3)/2,along,.42,rise+3,.46);
        }
      }
      sign(root,label,Math.min(length-5,32),2,facing*(depth/2+.22)*co,2.55,
        -facing*(depth/2+.22)*si,yaw+facing*Math.PI/2);
    });
  }
  for(const [label,x,z,width,length,yaw] of buildings){
    const wing=label==='RED BULL WING',pit=label==='PIT BUILDING';
    const height=wing?8:pit?7:6,co=Math.cos(yaw),si=Math.sin(yaw);
    occupied.push([x,z,Math.abs(co*width/2)+Math.abs(si*length/2),Math.abs(si*width/2)+Math.abs(co*length/2)]);
    structure(x,z,wing?470:400,label,(near,far,root)=>{
      const box=(batch,color,u,y,v,w,h,d)=>batch.box(color,u*co+v*si,y,-u*si+v*co,w,h,d,yaw);
      box(far,0x8c9193,0,height*.55,0,width,height,length);
      box(near,wing?0x4f626b:0xc3c6c5,0,height*.46,0,width,height*.92,length);
      if(wing){
        // The Welcome Center has two sloping roof planes above its glazed base.
        const roofRoot=new T.Group();roofRoot.rotation.y=yaw;root.add(roofRoot);
        for(const side of [-1,1]){
          const roof=new T.Mesh(new T.BoxGeometry(width*.65,.6,length*1.12),
            new T.MeshStandardMaterial({color:0xc1c8cb,metalness:.35,roughness:.45}));
          roof.position.set(side*width*.29,height+1.6,0);roof.rotation.z=side*.22;
          roofRoot.add(roof);
        }
      }else{
        box(near,pit?0xcdd0cf:0x53515a,0,height,0,width+.65,.40,length+.65);
        for(let along=-length/2+2;along<length/2;along+=pit?4.8:3){
          for(const side of [-1,1])box(near,0x3e565f,side*(width/2+.02),height*.71,along,.08,1.26,2.30);
        }
      }
      sign(root,label,Math.min(length*.9,22),wing?2.6:1.05,-(width/2+.15)*co,
        height*.89,(width/2+.15)*si,yaw-Math.PI/2);
    });
  }

  structure(bull[0],bull[1],385,'Der Bulle vom Spielberg',(near,far,root)=>{
    const steel=0x935343,horn=0x8a8a82,ring=0xa3a6aa;
    const lowBody=new T.IcosahedronGeometry(1,0),body=new T.IcosahedronGeometry(1,1);
    far.unit(lowBody,steel,0,7.4,0,6.1,3.1,2.5);
    far.unit(lowBody,steel,4.6,6.6,0,2.70,2.3,1.75);
    near.unit(body,steel,0,7.4,0,6.2,3.1,2.4);
    near.unit(body,0x864938,3.9,7.1,0,3.4,2.9,2.25);
    near.unit(body,steel,6.2,6.2,0,2.16,1.62,1.65);
    for(const side of [-1,1]){
      for(const f of [-1,1]){
        const x=f*3.8,z=side*1.4;
        near.tube(steel,x,7,z,x-f*.45,3.5,z+side*.50,.92);
        near.tube(steel,x-f*.45,3.5,z+side*.50,x+f*.3,.22,z+side*.83,.64);
        far.tube(steel,x,6.8,z,x,.18,z+side*.5,.72);
      }
      near.tube(horn,5.3,7.3,side*.85,5.8,8.3,side*2.7,.42);
      near.tube(horn,5.8,8.3,side*2.7,7.25,9.35,side*3.2,.23);
    }
    near.tube(steel,-4.8,8.6,.3,-6.7,7.2,.8,.35);
    near.tube(steel,-6.7,7.2,.8,-7.2,5.5,1.4,.24);
    for(const [batch,count] of [[near,28],[far,12]])for(let i=0;i<count;i++){
      const a=i/count*Math.PI,b=(i+1)/count*Math.PI;
      batch.tube(ring,-1,Math.sin(a)*16.3,Math.cos(a)*17.3,-1,Math.sin(b)*16.3,Math.cos(b)*17.3,.48);
    }
    root.rotation.y=.44;
  });
  occupied.push([bull[0],bull[1],22,22]);
  return {occupied,details,escapePavement};
}
