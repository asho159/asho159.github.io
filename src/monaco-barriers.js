import {monacoBarrierStyle} from './monaco-safety.js';

export function buildMonacoBarriers({T,group,course,paths,makeBatch,surface,railMetal,meshFence,details}){
  const concrete=new T.MeshStandardMaterial({color:0xcfcdc3,roughness:.94,side:T.DoubleSide});
  const dark=new T.MeshStandardMaterial({color:0x343638,roughness:.95,side:T.DoubleSide});
  const tecpro=new T.MeshStandardMaterial({color:0xbc302d,roughness:.83,side:T.DoubleSide});
  const rail=[[.06,.16],[.13,.02],[.23,0],[.30,.073],[.39,.02],[.49,0],
    [.56,.075],[.67,.02],[.76,0],[.85,.13],[.85,.27]];
  const block=[[-.09,.18],[.10,0],[.91,.10],[1.03,.23],[1.03,.44]];
  const modules=[[-.07,.06],[.10,0],[.96,0],[1.07,.14],[1.07,.62]];
  const fence=[[.82,.30],[2.34,.30],[2.83,.00]];
  const tyre=new T.TorusGeometry(.205,.093,6,12);
  tyre.rotateX(Math.PI/2);
  const tyreBacking=[[.0,.32],[.10,.18],[.73,.18],[.85,.35],[.85,.45]];
  const styles={armco:[rail,railMetal],concrete:[block,concrete],tecpro:[modules,tecpro],tyres:[tyreBacking,dark]};
  // The front face is anchored to the same segments used by swept collision.
  function ribbon(path,profile,material,parent){
    const positions=[],indices=[],uv=[];
    let along=0;
    for(const [i,p] of path.entries()){
      if(i)along+=Math.hypot(p.x-path[i-1].x,p.z-path[i-1].z);
      for(const [height,back] of profile){
        positions.push(p.x+p.nx*back,p.y+height,p.z+p.nz*back);
        uv.push(along/2.4,height/1.5);
      }
      if(i)for(let j=0;j<profile.length-1;j++){
        const a=(i-1)*profile.length+j,b=a+profile.length;
        indices.push(a,b,a+1,a+1,b,b+1);
      }
    }
    const mesh=surface(T,positions,indices,uv,material);
    mesh.castShadow=false;mesh.receiveShadow=true;parent.add(mesh);
  }
  const {points,length}=course,turns=course.environmentConfig.corners;
  function locate(p){
    let best=Infinity,index=0;
    for(let i=0;i<points.length;i++){
      const q=points[i],d=(p.x-q.x)**2+(p.z-q.z)**2+(p.y-q.y)**2*3;
      if(d<best){best=d;index=i;}
    }
    const q=points[index];
    const side=Math.sign((p.x-q.x)*q.dz-(p.z-q.z)*q.dx);
    return monacoBarrierStyle(index*length/points.length,side,turns);
  }
  for(const path of paths){
    for(let first=0;first<path.length-1;first+=48){
      const section=path.slice(first,first+49),near=new T.Group(),far=new T.Group();
      near.name='Monaco barrier detail';far.name='Monaco barrier distance mesh';
      const batch=makeBatch(T,near);
      ribbon(section,fence,meshFence,near);
      let start=0;
      const kinds=section.slice(0,-1).map(locate);
      for(let i=1;i<=kinds.length;i++){
        if(kinds[i]===kinds[start])continue;
        const kind=kinds[start], [profile,material]=styles[kind];
        const run=section.slice(start,i+1);
        ribbon(run,profile,material,near);
        const simple=[profile[0],profile[2],...profile.slice(-2)];
        ribbon(run,simple,material,far);
        start=i;
      }
      for(let i=0;i<section.length-1;i++){
        const a=section[i],b=section[i+1],yaw=Math.atan2(b.x-a.x,b.z-a.z),kind=kinds[i];
        if(i%2===0){
          batch.box(0x828789,a.x+a.nx*.34,a.y+1.14,a.z+a.nz*.34,.065,2.32,.08,yaw,batch.metal);
          batch.box(0x7c8183,a.x+a.nx*.24,a.y+.40,a.z+a.nz*.24,.13,.80,.16,yaw,batch.metal);
        }
        if(kind==='tecpro'){
          batch.box(0x792422,a.x+a.nx*.21,a.y+.48,a.z+a.nz*.21,.10,.93,.06,yaw);
        }else if(kind==='tyres'){
          for(let row=0;row<3;row++)batch.unit(tyre,0x26282b,a.x+a.nx*.26,a.y+.12+row*.225,a.z+a.nz*.26,.86,1.13,.86);
        }
      }
      batch.finish();group.add(near,far);far.visible=false;
      const p=section[Math.floor(section.length/2)];
      details.push({mesh:near,far,x:p.x,z:p.z,radius:155});
    }
  }
}
