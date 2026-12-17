import {roadBank} from './gp-surface.js';

export function createSpray(T,scene,cars,perCar,gpu){
  if(!gpu||!perCar)return null;
  const positions=new Float32Array(cars.size*perCar*3);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
  const opacity=new Float32Array(cars.size*perCar);
  geometry.setAttribute('strengthAt',new T.BufferAttribute(opacity,1).setUsage(T.DynamicDrawUsage));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{pixel:{value:Math.min(globalThis.devicePixelRatio??1,2)}},
    vertexShader:`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float pixel;
      attribute float strengthAt;
      varying float fade;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        #include <logdepthbuf_vertex>
        gl_PointSize=clamp(460.*pixel/max(1.,-p.z),2.,42.);
        fade=strengthAt*(1.-smoothstep(28.,145.,-p.z));
      }`,
    fragmentShader:`
      #include <logdepthbuf_pars_fragment>
      varying float fade;
      void main(){
        vec2 uv=gl_PointCoord*2.-1.;
        float a=exp(-dot(uv,uv)*4.7)*fade;
        #include <logdepthbuf_fragment>
        gl_FragColor=vec4(.79,.86,.91,a);
      }`,
  });
  const mist=new T.Points(geometry,material);
  mist.frustumCulled=false;
  scene.add(mist);
  return {
    update(time,camera,own){
      let i=0;
      for(const [driver,{root}] of cars){
        const {dx,dz}=driver.path;
        const water=driver.surface?.waterDepth??0;
        const visible=water>.045&&driver!==own&&driver.speed>12&&camera.distanceToSquared(root.position)<145**2;
        for(let j=0;j<perCar;j++){
          const age=(time*(1.38+j%3*.13)+j/perCar)%1;
          const trail=2.3+driver.speed*.29*age;
          const spread=(j%2?1:-1)*(.76+age*.97)+Math.sin(j*7.9+time*3)*age*.47;
          opacity[i/3]=Math.min(.49,water*.31)*Math.min(1,driver.speed/48);
          positions[i++]=root.position.x-dx*trail+dz*spread;
          positions[i++]=visible?root.position.y+.23+age*.94+Math.sin(j*7.3)*age*.21:-500;
          positions[i++]=root.position.z-dz*trail-dx*spread;
        }
      }
      geometry.attributes.position.needsUpdate=true;
      geometry.attributes.strengthAt.needsUpdate=true;
    },
    dispose(){scene.remove(mist);geometry.dispose();material.dispose();},
  };
}

function dryingRibbon(T,group,course,line){
  const count=Math.ceil(course.length/5);
  const positions=[],rawColors=[],indices=[],offsets=[];
  for(let i=0;i<=count;i++){
    const distance=i/count*course.length,p=line.sample(distance),center=line.offset(distance);
    offsets.push([center,p.halfWidth]);
    for(const margin of [-1.22,-.61,.61,1.22]){
      const lateral=center+margin;
      positions.push(p.x+p.dz*lateral,p.y+.018-line.bank(distance)*lateral,p.z-p.dx*lateral);
      rawColors.push(.24,.25,.27,0);
    }
    if(i<count)for(let j=0;j<3;j++){
      const a=i*4+j,b=a+4;
      indices.push(a,b,a+1,a+1,b,b+1);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  const colors=new T.Float32BufferAttribute(rawColors,4).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('color',colors);geo.setIndex(indices);
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    side:T.DoubleSide}));
  group.add(mesh);
  return {mesh,colors,offsets,count};
}

export function addWetSurface(T,group,course,asphalt,environment,gpu,line){
  const surfaces=[];
  if(gpu){
    const rows=[[course.points,course.width/2,false]];
    if(course.pitLane)rows.push([course.pitLane.points,course.pitLane.width/2,true]);
    const shape=new T.CircleGeometry(1,12);
    const water=new T.MeshStandardMaterial({color:0x5b7185,roughness:.085,metalness:.62,
      envMapIntensity:1.6,transparent:true,opacity:.56,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3});
    for(const [points,half,pit] of rows){
      const stride=Math.max(4,Math.round(points.length/(pit?20:140)));
      const patches=[];
      for(let i=2;i<points.length-2;i+=stride){
        const point=points[i],width=point.halfWidth??half;
        const bank=pit?0:roadBank(course,i/points.length*course.length);
        const before=points[i-1],after=points[i+1];
        const grade=((after.y??0)-(before.y??0))/Math.max(.01,Math.hypot(after.x-before.x,after.z-before.z));
        const offset=width*(.39+.28*Math.sin(i*2.147))*Math.sign(Math.cos(i*1.73));
        patches.push({point,fraction:i/(pit?points.length-1:points.length),offset,width,bank,grade});
      }
      const mesh=new T.InstancedMesh(shape,water,patches.length);
      const bounds=new T.Box3().setFromPoints(patches.map(({point,offset})=>
        new T.Vector3(point.x+point.dz*offset,point.y??0,point.z-point.dx*offset)));
      mesh.boundingSphere=bounds.isEmpty()?new T.Sphere():bounds.expandByScalar(5).getBoundingSphere(new T.Sphere());
      group.add(mesh);
      surfaces.push({mesh,patches,pit});
    }
  }
  const dummy=new T.Object3D(),sample={};
  const across=new T.Vector3(),along=new T.Vector3(),normal=new T.Vector3(),basis=new T.Matrix4();
  const ribbon=gpu&&line?dryingRibbon(T,group,course,line):null;
  let then=-1;
  return elapsed=>{
    if(elapsed<then+.55)return;
    then=elapsed;
    const {wetness}=environment.state;
    asphalt.roughness=.94-wetness*.85;
    asphalt.metalness=wetness*.29;
    asphalt.envMapIntensity=1+wetness*.75;
    asphalt.color.setScalar(1-wetness*.32);
    if(ribbon){
      const {mesh,colors,offsets,count}=ribbon;
      mesh.visible=wetness>.065;
      if(mesh.visible){
        for(let i=0;i<offsets.length;i++){
          const [center,width]=offsets[i],fraction=(i%count)/count;
          const middle=environment.sample(fraction,center,width,false,sample).wetness;
          const edge=environment.sample(fraction,center>=0?-width*.85:width*.85,width,false,sample).wetness;
          const alpha=Math.max(0,Math.min(.48,(edge-middle)*2.4));
          colors.setW(i*4+1,alpha);colors.setW(i*4+2,alpha);
        }
        colors.needsUpdate=true;
      }
    }
    for(const {mesh,patches,pit} of surfaces){
      mesh.visible=wetness>.15;
      if(!mesh.visible)continue;
      for(const [i,{point,fraction,offset,width,bank,grade}] of patches.entries()){
        const {waterDepth}=environment.sample(fraction,offset,width,pit,sample);
        const size=Math.max(0,waterDepth-.52);
        dummy.position.set(point.x+point.dz*offset,(point.y??0)+(pit?.036:.020)-bank*offset,point.z-point.dx*offset);
        across.set(point.dz,-bank,-point.dx).normalize();
        along.set(-point.dx,-grade,-point.dz);
        along.addScaledVector(across,-along.dot(across)).normalize();
        normal.crossVectors(across,along);
        dummy.quaternion.setFromRotationMatrix(basis.makeBasis(across,along,normal));
        dummy.scale.set(.92*size,2.7*size,1);
        dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate=true;
    }
  };
}
