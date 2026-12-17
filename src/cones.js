// Broad phase is shared with the server. Query the same car footprint at each physics tick.
export function coneField(points,impact){
  const cells=new Map(),down=new Set();
  const key=(x,z)=>x*65536+z;
  points.forEach(({x,z},i)=>{
    for(let a=Math.floor((x-1.7)/4);a<=Math.floor((x+1.7)/4);a++)
      for(let b=Math.floor((z-1.7)/4);b<=Math.floor((z+1.7)/4);b++){
        const k=key(a,b);
        if(!cells.has(k))cells.set(k,[]);
        cells.get(k).push(i);
      }
  });
  return {reset(){down.clear()},touch(x,z,h,speed){
    const nearby=cells.get(key(Math.floor(x/4),Math.floor(z/4)));
    if(!nearby)return 0;
    let hits=0;
    const s=Math.sin(h),c=Math.cos(h);
    for(const i of nearby){
      if(down.has(i))continue;
      const dx=points[i].x-x,dz=points[i].z-z;
      const side=dx*c-dz*s,along=dx*s+dz*c;
      // Narrow central shell and two exposed pairs of wheels.
      const gap=Math.min(Math.hypot(Math.max(0,Math.abs(side)-.31),Math.max(0,Math.abs(along)-1.30)),
        Math.hypot(Math.max(0,Math.abs(Math.abs(side)-.54)-.085),Math.max(0,Math.abs(Math.abs(along)-.765)-.203)));
      if(gap>.15)continue;
      down.add(i);hits++;
      impact?.(i,h+(speed<0?Math.PI:0)+Math.sign(side)*(.19+.93*Math.min(1,Math.abs(side)/(.28+Math.abs(along))))*Math.sign(speed||1),Math.abs(speed));
    }
    return hits;
  }};
}
export function addCones(T,group,points){
  const parts=[new T.BoxGeometry(.30,.044,.30).translate(0,.022,0),new T.CylinderGeometry(.035,.14,.34,10).translate(0,.197,0),new T.CylinderGeometry(.065,.083,.065,10).translate(0,.24,0)];
  const mat=new T.MeshStandardMaterial({roughness:.74}),dummy=new T.Object3D(),active=new Map();
  const meshes=parts.map((g,j)=>{
    const m=new T.InstancedMesh(g,mat,points.length);
    points.forEach((p,i)=>m.setColorAt(i,new T.Color(j===2?0xf3f2e9:p.side<0?0x2a57a0:0xf6c535)));
    m.frustumCulled=false;group.add(m);return m;
  });
  function place(i,x,y,z,h=0,tilt=0){
    dummy.position.set(x,y,z);dummy.rotation.set(tilt,h,0,'YXZ');dummy.updateMatrix();
    for(const m of meshes){m.setMatrixAt(i,dummy.matrix);m.instanceMatrix.needsUpdate=true;}
  }
  points.forEach((p,i)=>place(i,p.x,0,p.z));
  const field=coneField(points,(i,h,v)=>active.set(i,{h,v:Math.min(24,v),t:0}));
  group.userData.cones={reset(){
    for(const i of active.keys())place(i,points[i].x,0,points[i].z);
    active.clear();field.reset();
  },step(dt,x,z,h,v){
    const hits=field.touch(x,z,h,v);
    active.forEach((b,i)=>{
      if(b.t>2)return;
      const t=b.t+=dt,a=Math.min(1,t*(2.8+.29*b.v)),r=b.h+.42*a;
      const tilt=1.82*Math.sin(a*Math.PI/2)-.19*Math.abs(Math.sin(12*(t-a/(2.8+.29*b.v))))*Math.exp(-2*t);
      const distance=(.09+.158*b.v)*(1-Math.exp(-3.6*t));
      const lift=.15*Math.sin(tilt)+.043*Math.max(0,-Math.cos(tilt))+.047*b.v*Math.abs(Math.sin(8*t))*Math.exp(-3.7*t);
      place(i,points[i].x+Math.sin(b.h)*distance,lift,points[i].z+Math.cos(b.h)*distance,r,tilt);
    });
    return hits;
  }};
}
