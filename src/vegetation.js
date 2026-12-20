import {nearestPit} from './pit-lane.js?v=93';

export const SEASONS={
  spring:{ground:0xc9ee9b,foliage:[0x9fc34e,0x36583f,0xb1cf71,0x8fb94e],density:3,flower:0xffc8d4},
  summer:{ground:0xffffff,foliage:[0x527d37,0x36583f,0x658940,0x527940],density:4},
  autumn:{ground:0xe5bd79,foliage:[0xdf9732,0x3c6046,0xbc5531,0xcc9c46],density:3,litter:0xc38040},
  winter:{ground:0xceb79a,foliage:[0x806447,0x3a5846,0x826748,0x8a785b],density:0},
};

function randomSeed(seed){
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}

function bareTexture(T){
  const canvas=document.createElement('canvas');
  canvas.width=128;canvas.height=128;
  const ctx=canvas.getContext('2d');
  const random=randomSeed(466);
  ctx.lineCap='round';
  function limb(x,y,length,angle,thickness,level){
    const ex=x+Math.sin(angle)*length,ey=y-Math.cos(angle)*length;
    ctx.strokeStyle=level>2?'#605246':'#736153';
    ctx.lineWidth=thickness;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(ex,ey);ctx.stroke();
    if(!level)return;
    for(const side of [-1,1]){
      const start=.60+.32*random();
      limb(x+(ex-x)*start,y+(ey-y)*start,length*(.59+random()*.14),
        angle+side*(.38+random()*.42),thickness*.50,level-1);
    }
    limb(ex,ey,length*.59,angle*.78+(random()-.5)*.18,thickness*.56,level-1);
  }
  limb(63,126,57,.04,9,3);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  return map;
}

export function buildVegetation({T,root,course,atlas,relief,season,occupied=[],gpu,forest=false,barrier=null,woodland=null}){
  const preset=SEASONS[season],points=course.points,pit=course.pitLane;
  const canal=course.environmentType==='canal',spa=course.environmentType==='spa';
  const gp=course.grandPrixPerformance;
  const random=randomSeed(819),clusters=new Map(),background=new Map(),planted=[];
  const spacing=course.length/points.length;
  const runoff=new Float32Array(points.length*2);
  for(const [from,to,side,extent] of [...course.environmentConfig.rails,...(course.environmentConfig.gravel??[])]){
    const scale=course.trackId==='track01'?1:1/spacing;
    for(let i=Math.max(0,Math.floor(from*scale)-3);i<=Math.min(points.length-1,Math.ceil(to*scale)+3);i++){
      const key=i*2+Number(side>0);
      runoff[key]=Math.max(runoff[key],extent+1);
    }
  }
  if(barrier)for(let i=0;i<points.length;i++)for(const side of [-1,1]){
    const key=i*2+Number(side>0);
    runoff[key]=Math.max(runoff[key],barrier(course,i*spacing,side)+1.3);
  }
  function plant(x,z,height,width,kind,angle,detail){
    const radius=width*.56;
    if(woodland&&!woodland(x,z)||relief?.isWater?.(x,z))return;
    if(canal&&x>26-radius-1&&x<44+radius+1)return;
    if(occupied.some(([bx,bz,w,d])=>Math.abs(x-bx)<w+radius&&Math.abs(z-bz)<d+radius))return;
    if(pit&&nearestPit(pit,x,z).distance<pit.width/2+radius+5)return;
    for(let i=0;i<points.length;i++){
      const p=points[i],dx=x-p.x,dz=z-p.z;
      const side=dx*p.dz-dz*p.dx,road=(p.halfWidth??course.width/2);
      const clearance=Math.max(road+(canal?3.5:6),runoff[i*2+Number(side>0)]);
      if(dx*dx+dz*dz<(clearance+radius)**2)return;
    }
    if(planted.some(t=>Math.abs(t.x-x)<2.8&&Math.abs(t.z-z)<2.8))return;
    const y=relief?relief.elevation(x,z)-.08:-.07;
    const tree={x,y,z,height,width,kind,angle};
    planted.push(tree);
    const bins=detail?clusters:background;
    const span=detail?60:154;
    const key=Math.floor(x/span)+','+Math.floor(z/span);
    if(!bins.has(key))bins.set(key,[]);
    bins.get(key).push(tree);
  }

  const rows=forest?[5,19,39,63,91]:gp?[5,24,47]:[3,15];
  for(const [row,extra] of rows.entries()){
    const stride=Math.max(1,Math.round((canal?24:barrier?22:forest?15:gp?17:13)/spacing));
    for(let i=Math.floor(stride*(row+1)/3);i<points.length;i+=stride){
      const p=points[i];
      const distance=Math.min(i,points.length-i)*spacing;
      for(const side of [-1,1]){
        if(barrier&&row>0&&((p.z<130&&p.z>-585&&p.x>-215&&side<0)||
          (p.z>960&&p.x>-610&&side>0))&&random()<.81)continue;
        const choice=random();
        const kind=choice<(canal?.12:.08)?3:choice<(woodland?.87:spa?.63:gp?.36:.42)?1:choice<.75?0:2;
        const height=kind===3?2.0+random()*2.1:(canal?5.1:gp?9:6)+random()*(canal?3:gp?8:5);
        const width=height*(kind===1?.58:kind===3?.82:kind===2?.69:.78);
        const angle=random()*Math.PI*2;
        const groundClear=Math.max((p.halfWidth??course.width/2)+(canal?4:7),runoff[i*2+Number(side>0)]);
        const frontage=gp&&(distance<(spa?155:175)||spa&&Math.abs(i*spacing-1047)<35);
        const offset=Math.max(groundClear+width*.56+(frontage?15:0),frontage?37:0)+extra+random()*6;
        const along=(random()-.5)*stride*spacing*.7;
        plant(p.x+p.dz*side*offset+p.dx*along,p.z-p.dx*side*offset+p.dz*along,
          height,width,kind,Math.atan2(p.dx,p.dz)+side*.8+(angle-Math.PI)*.17,row===0||!gp);
      }
    }
  }
  if(woodland){
    for(let x=-1050;x<520;x+=26)for(let z=-520;z<1040;z+=26){
      const px=x+random()*19,pz=z+random()*19;
      const evergreen=random()<.58, height=evergreen?8+random()*13:6+random()*10;
      const width=height*(evergreen?.48:.72);
      plant(px,pz,height,width,evergreen?1:(random()<.45?0:2),random()*2*Math.PI,false);
    }
  }
  // Quayside and street rows use the existing canal grid and building bounds.
  if(canal)for(const x of [6,20,51,69])for(let i=0;i<17;i++){
    const z=25+i*23+random()*4;
    plant(x,z,5+random()*3,3.0,i%5===0?3:i%2===0?2:0,random()*Math.PI*2,true);
  }
  // Open ground on the outer side of a pit junction, away from the garage row.
  if(pit)for(const i of [pit.entry.index,pit.merge.index]){
    const p=pit.points[i];
    const far=pit.side*(pit.width/2+(gp?25:13));
    for(const along of [-5,5,14]){
      plant(p.x+p.dz*far+p.dx*along,p.z-p.dx*far+p.dz*along,2.2,2.3,3,random()*Math.PI*2,true);
    }
  }

  const barkGeometry=new T.CylinderGeometry(.45,1,1,6);
  const crownGeometry=new T.IcosahedronGeometry(1,1),pineGeometry=new T.ConeGeometry(1,1,7);
  const leafGeometry=new T.PlaneGeometry(1,1);
  // Transform each canopy part once at course construction.
  const barkMaterial=new T.MeshStandardMaterial({roughness:1});
  const crownMaterial=new T.MeshStandardMaterial({roughness:1,flatShading:true});
  const farMaterial=new T.MeshBasicMaterial({map:atlas,alphaTest:.43,side:T.DoubleSide,vertexColors:true});
  const bareMaterial=season==='winter'
    ?new T.MeshBasicMaterial({map:bareTexture(T),alphaTest:.31,side:T.DoubleSide,vertexColors:true}):null;
  const litterMaterial=season==='autumn'?new T.MeshStandardMaterial({roughness:1,side:T.DoubleSide}):null;
  const transform=new T.Object3D(),up=new T.Vector3(0,1,0),axis=new T.Vector3();
  const color=new T.Color();
  const details=[];
  const lodRadius=gpu?(gp?72:65):55;
  function addPart(parts,x,y,z,sx,sy,sz,yaw,tint){
    transform.position.set(x,y,z);transform.rotation.set(0,yaw,0);
    transform.scale.set(sx,sy,sz);transform.updateMatrix();
    parts.push([transform.matrix.clone(),tint]);
  }
  function addBatch(geometry,material,parts,parent){
    if(!parts.length)return;
    const mesh=new T.InstancedMesh(geometry,material,parts.length);
    for(const [i,[matrix,tint]] of parts.entries()){
      mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color.setHex(tint));
    }
    mesh.computeBoundingSphere();
    parent.add(mesh);
  }
  function buildBillboards(trees,parent,isBare,crossed=false){
    const positions=[],uv=[],indices=[],tints=[];
    for(const tree of trees){
      const {x,y,z,angle,height,width,kind}=tree;
      if(Boolean(bareMaterial&&kind!==1)!==isBare)continue;
      const col=kind%2,row=kind>>1;
      const h=isBare?height*.97:height,w=width*(isBare?.91:1);

      const tint=isBare||season==='summer'?0xf3f3e8
        :kind===1?0xcbdac7:season==='autumn'?([0xffc65b,0xffffff,0xff7848,0xffb063][kind])
        :kind===2?0xf5ffda:0xecffd2;
      color.setHex(tint);
      for(let plane=0;plane<(crossed?2:1);plane++){
        const yaw=angle+plane*Math.PI/2;
        const dx=Math.cos(yaw)*w/2,dz=-Math.sin(yaw)*w/2;
        const k=positions.length/3;
        for(const [side,top] of [[-1,0],[1,0],[-1,1],[1,1]]){
          positions.push(x+side*dx,y+top*h,z+side*dz);
          if(isBare)uv.push((side+1)/2,top);
          else uv.push((col+.008+(side+1)*.492)/2,(1-row+.008+top*.984)/2);
          tints.push(color.r,color.g,color.b);
        }
        indices.push(k,k+1,k+2,k+2,k+1,k+3);
      }
    }
    if(!positions.length)return;
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setAttribute('color',new T.Float32BufferAttribute(tints,3));
    geo.setIndex(indices);geo.computeBoundingSphere();
    parent.add(new T.Mesh(geo,isBare?bareMaterial:farMaterial));
  }
  for(const trees of background.values()){
    buildBillboards(trees,root,false);
    if(bareMaterial)buildBillboards(trees,root,true);
  }
  for(const trees of clusters.values()){
    const near=new T.Group(),far=new T.Group();
    const wood=[],crowns=[],pines=[],litter=[];
    let xSum=0,zSum=0,count=0;
    for(const t of trees){
      const {x,y,z,height,width,kind,angle}=t;
      ++count;xSum+=x;zSum+=z;
      const evergreen=kind===1,shrub=kind===3;
      const bare=season==='winter'&&!evergreen;
      const branchCount=bare?9:shrub?3:4;
      for(let i=0;i<branchCount;i++){
        const fork=i?angle+i*2.39:angle;
        const start=i?height*(.26+(i%5)*.085):0;
        const end=i?height*(.57+(i%5)*.071):height*(bare?.88:.72);
        const reach=i?width*(i>5?.40:.29):0;
        axis.set(Math.cos(fork)*reach,end-start,Math.sin(fork)*reach);
        transform.position.set(x+axis.x/2,y+(start+end)/2,z+axis.z/2);
        const radius=height*(i?.009:.027);
        transform.scale.set(radius,axis.length(),radius);
        transform.quaternion.setFromUnitVectors(up,axis.normalize());
        transform.updateMatrix();
        wood.push([transform.matrix.clone(),kind===1?0x544536:0x665342]);
      }
      const tint=preset.foliage[kind];
      if(evergreen){
        for(let tier=0;tier<4;tier++){
          const radius=width*(.49-tier*.084);
          addPart(pines,x,y+height*(.40+tier*.147),z,radius,height*.43,radius,angle+tier*.47,tint);
        }
      }else if(!bare){
        const flowering=season==='spring'&&(kind===2||shrub)&&Math.sin(x*2.3+z)>.49;
        const lobes=shrub?preset.density:kind===2?Math.max(2,preset.density-1):preset.density;
        for(let i=0;i<lobes;i++){
          const spin=angle+i*2.39,h=(i?(.70+i*.056):.79)*height;
          const sway=i?width*.24:0;
          addPart(crowns,x+Math.cos(spin)*sway,y+h,z+Math.sin(spin)*sway,width*(i?.30:.37),
            height*(shrub?.29:.23),width*.31,spin,flowering&&i%2===0?preset.flower:tint);
        }
      }
      if(litterMaterial&&!evergreen)for(let i=0;i<13;i++){
        const a=angle+i*2.39,r=width*(.18+(i%7)*.047);
        const lx=x+Math.cos(a)*r,lz=z+Math.sin(a)*r;
        const ground=relief?relief.elevation(lx,lz):-.055;
        addPart(litter,lx,ground+.015,lz,.13,.075,1,a,i%3===0?0x9b5638:preset.litter);
        const leaf=litter.at(-1)[0];
        transform.rotation.set(-Math.PI/2,0,a);transform.updateMatrix();leaf.copy(transform.matrix);
      }
    }
    addBatch(barkGeometry,barkMaterial,wood,near);
    addBatch(crownGeometry,crownMaterial,crowns,near);
    addBatch(pineGeometry,crownMaterial,pines,near);
    if(litterMaterial)addBatch(leafGeometry,litterMaterial,litter,near);
    buildBillboards(trees,far,false,true);
    if(bareMaterial)buildBillboards(trees,far,true,true);
    near.visible=false;root.add(near,far);
    details.push({mesh:near,far,x:xSum/count,z:zSum/count,radius:lodRadius,hysteresis:gpu?12:9});
  }
  return details;
}
