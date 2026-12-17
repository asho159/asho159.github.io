import {createMonzaEscape,MONZA_ESCAPE_BLOCKS} from './monza-escape.js?v=86';
import {monzaBarrier,monzaRunoff,monzaStands,monzaPosts,sectionValue} from './tracks/monza-environment.js';

export function monzaRelief(points){
  // Keep the surveyed game road fixed. The low park embankments are scenery.
  const route=points.filter((_,i)=>i%5===0);
  return {elevation(x,z){
    let distance=Infinity;
    for(const p of route)distance=Math.min(distance,(p.x-x)**2+(p.z-z)**2);
    const fade=Math.min(1,Math.max(0,(Math.sqrt(distance)-48)/90));
    const roll=.65*Math.sin(x*.009+z*.006)+.45*Math.sin(z*.017-x*.012);
    const bank=2.1*Math.exp(-(((x+560)/150)**2+((z-840)/260)**2));
    return -.06+fade*fade*(roll+bank);
  }};
}

export function buildMonzaScenery({T,group,batch,course,surface,lettering,ribbon,aggregate,concrete,gravel,relief,quality,createBatch}){
  const {points,length}=course,count=points.length,spacing=length/count;
  const at=distance=>points[(Math.round(distance/spacing)%count+count)%count];
  const pos=(p,o)=>[p.x+p.dz*o,p.z-p.dx*o];
  const ground=(x,z)=>relief.elevation(x,z);
  const asphalt=new T.MeshStandardMaterial({map:aggregate,color:0x777b7d,roughness:.96});
  const historic=new T.MeshStandardMaterial({map:concrete,color:0x868175,roughness:.96,side:T.DoubleSide});
  const earth=new T.MeshStandardMaterial({color:0x697450,roughness:1,vertexColors:false,side:T.DoubleSide});
  const paint=new T.MeshStandardMaterial({color:0xe0aa2b,roughness:.92});
  const occupied=[],details=[];
  function boxAt(batch,p,o,along,y,w,h,d,color){
    const [x,z]=pos(p,o);
    batch.box(color,x+p.dx*along,y,z+p.dz*along,w,h,d,Math.atan2(p.dx,p.dz));
  }

  for(const [kind,side,anchors] of monzaRunoff){
    const first=Math.floor(anchors[0][0]/spacing),last=Math.ceil(anchors.at(-1)[0]/spacing);
    ribbon(kind==='gravel'?gravel:asphalt,{from:first,to:last,left:0,right:1,meterUV:3.5,
      y:kind==='gravel'?-.022:-.015,offsetAt:(i,o)=>{
        const [inside,outside]=sectionValue(anchors,i*spacing);
        const desired=side*(inside+(outside-inside)*(side>0?o:1-o));
        return side*Math.min(Math.abs(desired),monzaBarrier(course,i*spacing,side)-.30)-o;
      }});
  }
  // The first chicane keeps a straight asphalt channel around staggered blocks.
  const escapes=[
    createMonzaEscape(course).pavement.map(p=>[p.x,p.z]),
    [[-637,1318],[-655,1321],[-680,1325],[-696,1339],[-712,1356],[-731,1371],[-742,1390]],
  ];
  function road(path,width,material,y=-.012){
    const vertices=[],uv=[],idx=[];
    for(const [i,[x,z]] of path.entries()){
      const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)];
      const nx=b[1]-a[1],nz=a[0]-b[0],norm=Math.hypot(nx,nz);
      for(const side of [-1,1]){
        const px=x+side*width/2*nx/norm,pz=z+side*width/2*nz/norm;
        vertices.push(px,Math.max(ground(px,pz),-.053)+y,pz);uv.push(px/4,pz/4);
      }
      if(i){const k=i*2;idx.push(k-2,k,k-1,k-1,k,k+1);}
    }
    const mesh=surface(T,vertices,idx,uv,material);
    group.add(mesh);
    return mesh;
  }
  const escapePavement=escapes.map((path,i)=>road(path,i===0?12:5.5,asphalt,.044));
  const escape=createMonzaEscape(course);
  const foamGeometry=new T.BoxGeometry(1,1,1);
  const foamMaterial=new T.MeshStandardMaterial({color:0xf3f0dc,roughness:.96});
  const foamTop=new T.MeshStandardMaterial({color:0xf3cb21,roughness:.91});
  const foam=MONZA_ESCAPE_BLOCKS.map(block=>{
    const intact=new T.Group();
    intact.position.set(block.x,0,block.z);
    for(const [material,y,height] of [[foamMaterial,block.height/2,block.height],[foamTop,block.height,.07]]){
      const mesh=new T.Mesh(foamGeometry,material);
      mesh.position.y=y;
      mesh.scale.set(block.width,height,block.depth);
      intact.add(mesh);
    }
    group.add(intact);
    const fragments=Array.from({length:7},(_,index)=>{
      const mesh=new T.Mesh(foamGeometry,index%3===0?foamTop:foamMaterial);
      mesh.scale.set(.17+(index%3)*.13,.12+(index%2)*.09,.22+(index%4)*.07);
      mesh.visible=false;
      group.add(mesh);
      return mesh;
    });
    return {intact,fragments,block};
  });
  group.userData.updateEscapeBlocks=(hits,time)=>{
    for(const [row,{intact,fragments,block}] of foam.entries()){
      const broken=hits[row]!=null;
      intact.visible=!broken;
      const t=broken?Math.max(0,time-hits[row]):0;
      for(const [i,fragment] of fragments.entries()){
        fragment.visible=broken&&t<3;
        if(!fragment.visible)continue;
        const drift=Math.min(t,1.2),side=i-3;
        const height=Math.max(.075,.22+(2.2+i%3)*t-4.9*t*t);
        fragment.position.set(block.x+side*.72+side*drift*.74,height,block.z+drift*(2.1+i*.43));
        fragment.rotation.set(drift*(i+3),drift*side,drift*(4-i));
      }
    }
  };
  road(escape.points.map(p=>[p.x,p.z]),.16,paint,.059);
  for(let i=0;i<escape.points.length;i+=3){
    const p=escape.points[i],q=escape.points[Math.min(i+3,escape.points.length-1)];
    const yaw=Math.atan2(q.x-p.x,q.z-p.z);
    for(const side of [-1,1]){
      const x=8+side*6,z=p.z;
      // Low painted edge kerbs leave the entry and final merge unobstructed.
      if(p.z>622&&p.z<711)batch.box(i%2?0xf2ede0:0xe34239,x,.065,z,.34,.09,2.8,yaw);
    }
    occupied.push([p.x,p.z,8,8]);
  }
  road([[-663,1324],[-681,1328],[-698,1342],[-715,1359],[-731,1373]],.12,paint,.051);
  batch.box(0xf8c33b,-703,.43,1349,.15,.86,.15);
  for(const [path,w] of [
    [[[-156,275],[-100,242],[-56,220],[-45,151],[-48,64],[-55,-72],[-58,-220],[-79,-382],[-123,-506],[-179,-603]],6.5],
    [[[-258,-421],[-226,-397],[-190,-294],[-134,-224],[-58,-220]],5],
    [[[-980,1458],[-916,1452],[-842,1416],[-763,1379],[-700,1341]],4.5],
    [[[48,-335],[55,-236],[66,-116],[68,64],[77,205],[67,294]],5],
    [[[-332,468],[-413,541],[-478,592],[-566,628],[-649,639]],4.5],
  ]){
    road(path,w,asphalt,.027);
    for(let i=1;i<path.length;i++){
      const [ax,az]=path[i-1],[bx,bz]=path[i];
      const steps=Math.ceil(Math.hypot(bx-ax,bz-az)/17);
      for(let j=0;j<steps;j++)occupied.push([ax+(bx-ax)*j/steps,az+(bz-az)*j/steps,w/2+2,w/2+2]);
    }
  }

  // The preserved ring runs alongside the main straight and crosses the GP route.
  const oval=[];
  const radius=311,east=19,west=east-2*radius,north=414,south=-461,cx=east-radius;
  for(let i=0;i<=24;i++)oval.push([east,south+(north-south)*i/24,0,1,0]);
  for(let i=1;i<=56;i++){
    const a=Math.PI*i/56;
    oval.push([cx+radius*Math.cos(a),north+radius*Math.sin(a),-Math.sin(a),Math.cos(a),Math.sin(a)**.65]);
  }
  for(let i=1;i<=24;i++)oval.push([west,north-(north-south)*i/24,0,-1,0]);
  for(let i=1;i<=56;i++){
    const a=Math.PI+Math.PI*i/56;
    oval.push([cx+radius*Math.cos(a),south+radius*Math.sin(a),-Math.sin(a),Math.cos(a),Math.abs(Math.sin(a))**.65]);
  }
  function bankPoint(p,offset){
    const [x,z,dx,dz,bank]=p;
    return [x+dz*offset,.055+bank*(7.4+Math.max(0,offset+3.8)**1.45*.27),z-dx*offset];
  }
  for(let first=0;first<oval.length-1;first+=12){
    const end=Math.min(first+12,oval.length-1),v=[],uv=[],idx=[],soil=[],soilUV=[];
    const segment=new T.Group();group.add(segment);
    const supports=createBatch(T,segment);
    for(let i=first;i<=end;i++){
      const p=oval[i],outer=bankPoint(p,4.4),inner=bankPoint(p,-4.4);
      for(const offset of [-4.4,-1.7,1.3,4.4]){
        const [x,y,z]=bankPoint(p,offset);v.push(x,y,z);uv.push(x/5,z/5);
      }
      const [x,z,,,bank]=p;
      const [ox,oy,oz]=outer,[ix,iy,iz]=inner;
      soil.push(ix,iy,iz,ox,oy,oz,ox,ground(ox,oz),oz,ix,ground(ix,iz),iz);
      for(let j=0;j<4;j++)soilUV.push(i/4,j);
      occupied.push([x,z,7,7]);
      if(i===end)continue;
      let clearance=Infinity;
      for(let k=0;k<count;k+=4)clearance=Math.min(clearance,(x-points[k].x)**2+(z-points[k].z)**2);
      if(bank>.22&&clearance>14**2){
        supports.box(0x928c7b,ox,oy/2,oz,.48,oy,.74);
      }
      const next=bankPoint(oval[i+1],4.32);
      if(bank>.10)supports.tube(0x908c83,ox,oy+.32,oz,next[0],next[1]+.32,next[2],.075);
      const k=(i-first)*4;
      for(let j=0;j<3;j++)idx.push(k+j,k+j+4,k+j+1,k+j+1,k+j+4,k+j+5);
    }
    const skirt=[];
    for(let i=first;i<end;i++){
      const [x,z,,,bank]=oval[i],next=oval[i+1];
      if(bank<.16||points.some((p,j)=>j%3===0&&
          (Math.min((p.x-x)**2+(p.z-z)**2,(p.x-next[0])**2+(p.z-next[1])**2)<21**2)))continue;
      const k=(i-first)*4;
      for(const j of [1,3]){
        const a=k+j,b=k+(j+1)%4,c=a+4,d=b+4;
        skirt.push(a,b,c,b,d,c);
      }
    }
    segment.add(surface(T,v,idx,uv,historic));
    if(skirt.length)segment.add(surface(T,soil,skirt,soilUV,earth));
    supports.finish();
  }

  for(const [distance,side,offset,span,rows,roof] of monzaStands){
    const p=at(distance),[x,z]=pos(p,side*offset),y=Math.max(-.06,ground(x,z));
    const radius=quality>=2?245:quality===1?185:130;
    const near=new T.Group(),far=new T.Group(),seat=createBatch(T,near),outline=createBatch(T,far);
    const face=(o,s,h,w,ht,d,c)=>boxAt(seat,p,side*(offset+o),s,h+y,w,ht,d,c);
    const palette=[0x657079,0xa7a9a4,0x8b4143,0x4b555c];
    for(let row=0;row<rows;row++){
      const height=.35+row*.39;
      face(row*.87,0,height/2,.94,height,span,0xa0a09a);
      for(let block=-2;block<=2;block++){
        face(row*.87,block*span/5,height+.17,.46,.26,span/5-.8,palette[(row+block+6)%4]);
      }
    }
    if(roof){
      face(rows*.41,0,rows*.39+2.9,rows*.9+3,.23,span+2,0xc1c1ba);
      for(let i=-3;i<=3;i++)face(rows*.89-1,i*span/7,(rows*.39+2.9)/2,.25,rows*.39+2.9,.25,0x70787d);
    }
    boxAt(outline,p,side*(offset+rows*.42),0,y+rows*.21,rows*.9,rows*.42,span,0x898f8e);
    if(roof)boxAt(outline,p,side*(offset+rows*.41),0,y+rows*.39+2.9,rows*.9+3,.23,span+2,0xc1c1ba);
    seat.finish();outline.finish();near.visible=false;group.add(near,far);
    details.push({mesh:near,far,x,z,radius});
    occupied.push([x,z,22+Math.abs(p.dx)*span*.52,18+Math.abs(p.dz)*span*.52]);
  }

  const pit=course.pitLane;
  if(pit){
    const front=Math.min(...pit.points.map(p=>p.x))-pit.width/2-.9;
    const minZ=pit.speedStart.z+20,maxZ=pit.speedEnd.z-22,span=maxZ-minZ,mid=(maxZ+minZ)/2;
    batch.box(0xaeb5b4,front-6,3.1,mid,11.8,6.2,span);
    batch.box(0x52666e,front-.10,5.25,mid,.18,1.55,span-.6);
    batch.box(0xe2e0d5,front-6,6.38,mid,13,.30,span+1.1);
    for(let z=minZ+4;z<maxZ;z+=7.85){
      batch.box(0x242b2d,front+.015,1.55,z,.12,3.1,5.55);
      batch.box(0x2c6b52,front+.09,3.25,z,.12,.25,5.70);
      batch.box(0xc4c6bc,front+.05,5.25,z-3.2,.14,1.58,.11);
    }
    batch.box(0x4d5050,front-32,-.034,mid,38,.040,span+28);
    for(let i=0;i<8;i++){
      const z=mid+(i-3.5)*22;
      batch.box(0xdddcd1,front-37,2.0,z,13,4,10.8);
      batch.box(0x888d90,front-37,4.15,z,14,.30,12);
      batch.box(0x626a70,front-25,1.62,z,2.7,3.25,11);
    }
    const podiumZ=-5;
    batch.box(0xb6bab8,front+2,5.7,podiumZ,8.5,.35,10.8);
    batch.box(0x263a3d,front-.7,7.19,podiumZ,.27,2.7,10.8);
    batch.box(0x787c80,front+5.6,6.28,podiumZ,.14,.95,10.8);
    const podium=new T.Mesh(new T.PlaneGeometry(8.5,1.45),
      lettering(T,'MONZA  /  PODIO',{width:384,height:96,background:'#263a3d',accent:'#b53a39'}));
    podium.position.set(front-.53,7.38,podiumZ);podium.rotation.y=Math.PI/2;group.add(podium);
    occupied.push([front-28,mid,29,span/2+18]);
  }
  const adMaterials=new Map();
  function board(p,side,offset,w,h,y,label,color){
    if(!adMaterials.has(label))adMaterials.set(label,lettering(T,label,{width:384,height:84,background:color,accent:'#d7d9ca'}));
    const [x,z]=pos(p,side*offset);
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),adMaterials.get(label));
    mesh.position.set(x,y,z);
    mesh.rotation.y=Math.atan2(p.dx,p.dz)-side*Math.PI/2;
    group.add(mesh);
  }
  for(const [station,side,id] of monzaPosts){
    const p=at(station),edge=monzaBarrier(course,station,side);
    boxAt(batch,p,side*(edge+2),0,1.03,2.2,2.03,2.5,0xc6c8c1);
    boxAt(batch,p,side*(edge+2),0,2.13,2.6,.24,2.83,0x313a38);
    boxAt(batch,p,side*(edge+.61),0,1.43,.27,1.04,1.33,0xe46b2c);
    board(p,side,edge+.82,1.08,.51,1.82,id,'#343634');
  }
  for(const [from,to,side,label,color] of [
    [40,219,1,'MONZA','#b0a331'],[960,1130,1,'PARCO DI MONZA','#307858'],
    [1738,1790,-1,'AUTODROMO','#356251'],[2170,2220,1,'MONZA','#415164'],
    [3510,3590,-1,'ITALIA','#366a54'],[3885,3985,-1,'AUTODROMO','#2e5a51'],
    [4780,4830,1,'MONZA','#756827'],[5260,5350,1,'PARCO DI MONZA','#37634c'],
  ])for(let d=from;d<=to;d+=21){
    board(at(d),side,monzaBarrier(course,d,side)-.25,17,1.10,1.12,label,color);
  }
  return {occupied,details,escapePavement};
}
