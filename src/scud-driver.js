import {readAssets} from "./game-assets.js";
import * as T from './three.module.js';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {deinterleaveGeometry} from './vendor/utils/BufferGeometryUtils.js';
import {onboardFov} from './driving-camera.js?v=21';

const {clamp}=T.MathUtils;
const UP=new T.Vector3(0,1,0),AXLE=new T.Vector3(0,0,1);

function viewParts(car,root,body,helmet,dashboard){
  const loose=car.getObjectByName('LooseHarness');
  return (inside,driving,occupied)=>{
    root.visible=occupied;
    if(loose)loose.visible=!occupied;
    // Keep the articulated limbs on the controls. The neck and shell would
    // otherwise enclose the lens when looking down in the viewer.
    helmet.visible=body.visible=!inside;
    dashboard.show(inside&&driving);
  };
}

// A curved decal follows the visor instead of floating in front of the helmet.
function visorLettering(){
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=64;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#131922';ctx.fillRect(0,0,512,64);
  ctx.fillStyle='#edf2f5';ctx.font='italic bold 46px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText('HJC MOTORSPORTS',256,33,345);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

function createDashboard(car){
  let glass;
  car.traverse(object=>{
    if(/^Recessed.display.glass/i.test(object.name))glass=object;
  });
  const canvas=document.createElement('canvas');
  canvas.width=256;canvas.height=160;
  const ctx=canvas.getContext('2d');
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
  const screen=new T.Mesh(new T.PlaneGeometry(.127,.080),
    new T.MeshBasicMaterial({map:texture,toneMapped:false}));
  screen.name='Live cockpit speed display';
  screen.rotation.y=Math.PI;
  if(glass){
    screen.position.z=-.0026;glass.add(screen);
  }else{
    screen.position.set(0,.425,.309);screen.scale.setScalar(.91);
    car.add(screen);
  }
  screen.visible=false;
  let last=-1;
  return {
    show(active){screen.visible=active;},
    update(velocity){
      const speed=Math.round(Math.abs(velocity)*3.6);
      if(speed===last)return;
      last=speed;
      ctx.fillStyle='#102126';ctx.fillRect(0,0,256,160);
      ctx.textAlign='center';ctx.fillStyle='#9bedd7';ctx.font='bold 84px monospace';
      ctx.fillText(String(speed),128,101);
      ctx.font='bold 23px sans-serif';ctx.fillText('km/h',128,136);
      texture.needsUpdate=true;
    }
  };
}

function createFallbackDriver(car){
  const root=new T.Group(),body=new T.Group(),helmet=new T.Group();
  root.name='SCUD seated driver';helmet.name='White HJC reference helmet';
  car.add(root);root.add(body,helmet);
  const dashboard=createDashboard(car);
  const paint=(color,roughness=.74,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const suit=paint(0x252831),suitPanel=paint(0x343b47),red=paint(0x971d31),rubber=paint(0x14171c);
  const strap=paint(0x8e2836,.85),metal=paint(0x89939a,.41,.52),white=paint(0xecf1f5,.25,.12),blue=paint(0x153571,.52);
  const ivory=paint(0xe0e6ee,.67);
  const ball=new T.SphereGeometry(1,10,7),box=new T.BoxGeometry(1,1,1);
  const sleeve=new T.CylinderGeometry(.83,1,1,9,1),limb=new T.CylinderGeometry(.70,1,1,9,1);
  function piece(parent,geo,material,x=0,y=0,z=0){
    const mesh=new T.Mesh(geo,material);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }
  function oval(parent,material,x,y,z,w,h,d,geometry=ball){
    const mesh=piece(parent,geometry,material,x,y,z);mesh.scale.set(w,h,d);return mesh;
  }
  function block(parent,material,x,y,z,w,h,d){
    const mesh=piece(parent,box,material,x,y,z);mesh.scale.set(w,h,d);return mesh;
  }
  const delta=new T.Vector3();
  function link(mesh,a,b,rx,rz=rx){
    delta.subVectors(b,a);
    const length=Math.max(.001,delta.length());
    mesh.position.copy(a).lerp(b,.5);
    mesh.quaternion.setFromUnitVectors(UP,delta.multiplyScalar(1/length));
    mesh.scale.set(rx,length,rz);
  }
  oval(body,suit,0,.385,-.194,.136,.202,.083).rotation.x=-.33;
  oval(body,suitPanel,0,.460,-.187,.151,.092,.070).rotation.x=-.22;
  oval(body,suit,0,.224,-.121,.129,.078,.104);
  oval(body,rubber,0,.579,-.181,.061,.053,.065);
  const anchor=new T.Vector3(),end=new T.Vector3();
  for(const side of [-1,1]){
    link(piece(body,box,strap),anchor.set(side*.099,.533,-.176),end.set(side*.042,.266,-.057),.033,.016);
    link(piece(body,box,strap),anchor.set(side*.122,.243,-.126),end.set(side*.028,.257,-.047),.039,.016);
    block(body,metal,side*.081,.444,-.129,.036,.021,.012).rotation.z=side*.22;
    block(body,red,side*.113,.474,-.114,.055,.022,.009);
  }
  oval(body,metal,0,.259,-.039,.035,.029,.012);
  oval(body,rubber,0,.259,-.027,.025,.020,.005);

  // White full-face shell, mirrored blue-black visor, HJC brow strip and chin vents.
  const shellGeometry=new T.SphereGeometry(1,28,17);
  oval(helmet,white,0,0,0,.113,.132,.123,shellGeometry);
  oval(helmet,white,0,-.058,.046,.104,.069,.094,shellGeometry);
  const visorMaterial=paint(0xffffff,.23,.72);
  visorMaterial.vertexColors=true;
  const visorShade=new T.Color();
  function curvedFront(phiMax,bottom,top,zLift,mat,shaded=false){
    const pos=[],uv=[],indices=[],colors=[],n=28,m=shaded?8:2;
    for(let row=0;row<=m;row++)for(let col=0;col<=n;col++){
      const u=col/n,v=row/m,phi=(u*2-1)*phiMax;
      const y=T.MathUtils.lerp(bottom,top,v)+(1-Math.cos(phi))*.023;
      const r=Math.sqrt(Math.max(.001,1-(y/.136)**2));
      pos.push(Math.sin(phi)*r*.121,y,Math.cos(phi)*r*.145+zLift);
      uv.push(u,v);
      if(shaded){
        const reflection=.08+.21*Math.exp(-((u-.25)**2)/.006)+.13*Math.exp(-((u-.62)**2)/.004)+.08*v;
        visorShade.setRGB(reflection*.72,reflection*.89,reflection);
        colors.push(visorShade.r,visorShade.g,visorShade.b);
      }
      if(row&&col){const i=pos.length/3-1;indices.push(i-n-2,i-n-1,i,i-n-2,i,i-1);}
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    if(shaded)geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geo.setIndex(indices);geo.computeVertexNormals();
    return piece(helmet,geo,mat);
  }
  curvedFront(1.30,-.067,.041,.002,rubber);
  curvedFront(1.26,-.059,.024,.004,visorMaterial,true);
  const brow=new T.MeshBasicMaterial({map:visorLettering()});
  curvedFront(1.10,.026,.042,.006,brow);
  const badge=block(helmet,blue,0,.073,.107,.043,.031,.004);badge.rotation.x=-.59;
  for(const side of [-1,1]){
    const glyph=block(helmet,ivory,side*.010,.073,.110,.005,.015,.004);
    glyph.rotation.set(-.59,0,-side*.31);
    for(let i=0;i<3;i++){
      const vent=oval(helmet,rubber,side*(.049+i*.011),-.096+i*.005,.119-i*.006,.0027,.008,.0027);
      vent.rotation.z=side*.43;
    }
    for(let i=0;i<2;i++){
      const inlet=oval(helmet,i?white:ivory,side*(.054+i*.014),.078-i*.017,.085+i*.001,.016,.004,.004);
      inlet.rotation.set(-.45,side*.40,side*.46);
    }
    oval(helmet,metal,side*.114,-.003,.048,.005,.009,.009);
  }

  let wheel;
  car.traverse(object=>{
    if(/^butterfly/i.test(object.name))wheel??=object;
  });
  const wheelBase=wheel?.quaternion.clone(),wheelTurn=new T.Quaternion(),wheelParent=new T.Matrix4();
  if(wheel){
    wheel.parent.updateWorldMatrix(true,false);
    wheelParent.copy(car.matrixWorld).invert().multiply(wheel.parent.matrixWorld);
  }
  const eyes=new T.Vector3(),look=new T.Vector3(),cameraUp=new T.Vector3();
  const limbs=[-1,1].map(side=>{
    const upper=piece(root,sleeve,suit),forearm=piece(root,sleeve,suitPanel),elbow=oval(root,suit,0,0,0,.038,.038,.038);
    const glove=new T.Group();root.add(glove);
    oval(glove,rubber,0,0,-.011,.030,.046,.022);
    oval(glove,red,0,0,-.027,.025,.032,.009);
    oval(glove,rubber,-side*.022,-.012,.006,.012,.022,.012);
    const thigh=piece(root,limb,suit),shin=piece(root,limb,suitPanel),knee=oval(root,suit,0,0,0,.041,.045,.041);
    const pedal=new T.Group();pedal.name=side===-1?'Throttle pedal':'Brake pedal';
    pedal.position.set(side*.078,.135,.592);
    root.add(pedal);block(pedal,metal,0,.034,0,.052,.085,.011);
    for(const y of [.013,.030,.047,.064])block(pedal,rubber,0,y,-.007,.042,.004,.003);
    const shoe=new T.Group();root.add(shoe);
    oval(shoe,rubber,0,.008,.022,.037,.020,.081);
    oval(shoe,suitPanel,0,.027,.012,.034,.027,.072);
    block(shoe,red,0,.045,.014,.047,.007,.028);
    return {side,upper,forearm,elbow,glove,thigh,shin,knee,pedal,shoe};
  });
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  let fore=0,sway=0,load=0,sideLoad=0,gas=0,brake=0,previousVelocity=0,previousHeading=0;
  let driverView=false;
  const display=viewParts(car,root,body,helmet,dashboard);
  function setView(active,driving=false,occupied=true){
    driverView=active;
    display(active,driving,occupied);
  }
  function pose(state,input,dt){
    const speed=Math.abs(state.velocity);
    if(driverView)dashboard.update(state.velocity);
    const blend=1-Math.exp(-dt*7);
    if(dt>0){
      const yaw=Math.atan2(Math.sin(state.heading-previousHeading),Math.cos(state.heading-previousHeading));
      load+=(clamp((state.velocity-previousVelocity)/dt/9.81,-1.5,1.5)-load)*blend;
      sideLoad+=(clamp(speed*yaw/dt/9.81,-1.5,1.5)-sideLoad)*blend;
    }
    previousVelocity=state.velocity;previousHeading=state.heading;
    gas+=((Number(input.gas)||0)-gas)*blend;brake+=((Number(input.brake)||0)-brake)*blend;
    sway=-sideLoad*.014;fore=-load*.014;
    body.position.set(sway*.68,0,fore*.52);
    body.rotation.set(load*.018,0,-sideLoad*.036);
    const road=state.onCurb?1.9:state.offroad?1.45:1;
    const shiver=clamp(speed/18,0,1.2)*road*.004;
    const vibration=(Math.sin(state.sessionTime*53)*.65+Math.sin(state.sessionTime*81)*.35)*shiver;
    helmet.position.set(sway,.704+vibration,-.155+fore);
    helmet.rotation.set(load*.020,-sideLoad*.027,-sideLoad*.033);
    const angle=clamp(-4*state.steerAngle,-1.18,1.18);
    wheelTurn.setFromAxisAngle(AXLE,angle);
    if(wheel)wheel.quaternion.copy(wheelBase).multiply(wheelTurn);
    for(const l of limbs){
      const {side}=l;
      a.set(side*.108,.454,-.203).applyEuler(body.rotation).add(body.position);
      b.set(side*.150,.321,-.053+fore*.45);
      c.set(side*(wheel?.name.startsWith('butterfly ')? .116:.131),.006,-.013);
      if(wheel){
        c.applyQuaternion(wheel.quaternion).add(wheel.position).applyMatrix4(wheelParent);
        l.glove.quaternion.copy(wheel.quaternion);
      }else{
        c.applyQuaternion(wheelTurn).add(anchor.set(0,.365,.196));
        l.glove.quaternion.copy(wheelTurn);
      }
      l.glove.position.copy(c);l.elbow.position.copy(b);
      link(l.upper,a,b,.043,.039);
      link(l.forearm,b,c,.035,.032);

      const travel=side===-1?gas:brake;
      l.pedal.rotation.x=travel*.34;
      l.shoe.position.set(side*.078,.149-travel*.008,.483+travel*.025);
      l.shoe.rotation.x=-.19+travel*.31;
      a.set(side*.073,.230,-.119+fore*.34);
      b.set(side*.103,.261-travel*.013,.150);
      c.copy(l.shoe.position).add(end.set(0,.041,-.041));
      l.knee.position.copy(b);
      link(l.thigh,a,b,.057,.047);
      link(l.shin,b,c,.041,.036);
    }
  }
  function reset(state){
    fore=sway=load=sideLoad=gas=brake=0;
    pose(state,{},0);
  }
  function updateCamera(camera,mode,aspect){
    if(mode==='tcam'){
      eyes.set(.082+body.position.x,1.17+(helmet.position.y-.704)*.28,-.315+body.position.z);
      look.set(.008,-.39,2.85).add(eyes);
      cameraUp.set(0,1,0);
    }else{
      eyes.set(sway,helmet.position.y+.032,-.107+fore);
      look.set(-sideLoad*.026,-.331-load*.014,.944).add(eyes);
      cameraUp.set(-sideLoad*.017,1,0);
    }
    camera.position.copy(eyes.applyQuaternion(car.quaternion).add(car.position));
    camera.up.copy(cameraUp.applyQuaternion(car.quaternion));
    camera.lookAt(look.applyQuaternion(car.quaternion).add(car.position));
    camera.up.set(0,1,0);
    return onboardFov(mode,aspect);
  }
  return {setView,pose,reset,updateCamera,get driverView(){return driverView;}};
}


export async function createScudDriver(car){
  try{
    const {scene}=await new GLTFLoader().parseAsync((await readAssets('driver'))[0],'');
    return attachScudDriver(car,scene);
  }catch(error){
    console.warn('SCUD driver GLB unavailable; using the built-in driver.',error);
    return createFallbackDriver(car);
  }
}

// The GLB uses metre-scale rigid sections and named articulation pivots.
// A two-bone solve keeps both wrists and ankles attached to their controls.
export function attachScudDriver(car,root){
  const get=name=>{
    const node=root.children.find(object=>object.userData.name===name||object.name===name);
    if(!node)throw new Error('Missing driver joint: '+name);
    return node;
  };
  const body=get('Body'),helmet=get('Helmet');
  get('Paddock').visible=false;
  const limbs=[[-1,'L'],[1,'R']].map(([side,suffix])=>({
    side,...Object.fromEntries(['Upper','Forearm','Elbow','Glove','Thigh','Shin','Knee','Shoe','Pedal']
      .map(name=>[name.toLowerCase(),get(name+'.'+suffix)]))
  }));
  root.name='SCUD articulated driver GLB';
  root.traverse(object=>{
    if(object.isMesh){
      deinterleaveGeometry(object.geometry);
      object.castShadow=true;
    }
  });
  car.add(root);
  const dashboard=createDashboard(car);
  // The GLB carries the brow UV directly on the visor curvature.
  helmet.traverse(o=>{
    if(o.material?.name==='HJC brow'){
      const map=visorLettering();map.flipY=false;
      o.material=new T.MeshBasicMaterial({map,name:'HJC brow'});
    }
  });
  let wheel;
  car.traverse(object=>{if(/^butterfly/i.test(object.name))wheel??=object;});
  const wheelBase=wheel?.quaternion.clone(),wheelTurn=new T.Quaternion();
  const wheelParent=new T.Matrix4(),wheelMatrix=new T.Matrix4(),gripRotation=new T.Quaternion();
  const sleeveFrame=new T.Matrix4(),outward=new T.Vector3(),forward=new T.Vector3();
  const scale=new T.Vector3(),translation=new T.Vector3(),delta=new T.Vector3();
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),hint=new T.Vector3();
  const axis=new T.Vector3(),bend=new T.Vector3(),offset=new T.Vector3();
  const eyes=new T.Vector3(),look=new T.Vector3(),cameraUp=new T.Vector3();
  if(wheel){
    wheel.parent.updateWorldMatrix(true,false);
    wheelParent.copy(car.matrixWorld).invert().multiply(wheel.parent.matrixWorld);
  }
  function link(node,start,end){
    delta.subVectors(end,start);
    const length=Math.max(.001,delta.length());
    node.position.copy(start).lerp(end,.5);
    node.quaternion.setFromUnitVectors(UP,delta.multiplyScalar(1/length));
    node.scale.set(1,length,1);
  }
  function solve(start,end,guide,upper,lower,joint){
    axis.subVectors(end,start);
    const dist=Math.max(.001,axis.length());
    axis.multiplyScalar(1/dist);
    // Keep a small bend even at the end of the reachable arc.
    const reach=clamp(dist,Math.abs(upper-lower)+.001,upper+lower-.001);
    const along=(upper*upper-lower*lower+reach*reach)/(2*reach);
    const height=Math.sqrt(Math.max(0,upper*upper-along*along));
    bend.subVectors(guide,start);
    bend.addScaledVector(axis,-bend.dot(axis));
    if(bend.lengthSq()<1e-8)bend.set(0,1,0).addScaledVector(axis,-axis.y);
    bend.normalize();
    joint.copy(start).addScaledVector(axis,along*dist/reach).addScaledVector(bend,height);
  }
  let glance=0,fore=0,sway=0,load=0,sideLoad=0,gas=0,brake=0,impact=0,impactSide=0,lastImpact=-1;
  let previousVelocity=0,previousHeading=0,driverView=false;
  const display=viewParts(car,root,body,helmet,dashboard);
  function setView(active,driving=false,occupied=true){
    driverView=active;
    display(active,driving,occupied);
  }
  function pose(state,input,dt){
    const speed=Math.abs(state.velocity);
    if(driverView)dashboard.update(state.velocity);
    const blend=1-Math.exp(-dt*8);
    if(dt>0){
      const yaw=Math.atan2(Math.sin(state.heading-previousHeading),Math.cos(state.heading-previousHeading));
      load+=(clamp((state.velocity-previousVelocity)/dt/9.81,-1.7,1.3)-load)*blend;
      sideLoad+=(clamp(speed*yaw/dt/9.81,-1.7,1.7)-sideLoad)*blend;
      if(state.driverImpact&&state.driverImpact.time!==lastImpact){
        lastImpact=state.driverImpact.time;
        impact=Math.max(impact,clamp(state.driverImpact.strength/12,0,1));
        impactSide=clamp(state.driverImpact.side,-1,1);
      }
      impact*=Math.exp(-dt*8);
    }
    previousVelocity=state.velocity;previousHeading=state.heading;
    gas+=((Number(input.gas)||0)-gas)*blend;brake+=((Number(input.brake)||0)-brake)*blend;
    sway=clamp(-sideLoad*.010+impactSide*impact*.012,-.026,.026);
    fore=clamp(-load*.012+impact*.022,-.022,.035);
    body.position.set(sway*.48,0,fore*.42);
    body.rotation.set(load*.016-impact*.025,0,-sideLoad*.023);
    const shiver=clamp(speed/18,0,1.2)*(state.onCurb?1.9:state.offroad?1.45:1)*.003;
    const vibration=(Math.sin(state.sessionTime*53)*.65+Math.sin(state.sessionTime*81)*.35)*shiver;
    helmet.position.set(sway,.704+vibration,-.155+fore);
    // A relaxed chin angle and a small, damped look into the turn.
    glance+=(clamp(state.steerAngle*.38,-.14,.14)*clamp(speed/6,0,1)-glance)*blend;
    helmet.rotation.set(.075+load*.025-impact*.075,glance-sideLoad*.024,-sideLoad*.035-impactSide*impact*.032);

    const angle=clamp(-4*state.steerAngle,-1.18,1.18);
    wheelTurn.setFromAxisAngle(AXLE,angle);
    if(wheel){
      wheel.quaternion.copy(wheelBase).multiply(wheelTurn);
      wheelMatrix.compose(wheel.position,wheel.quaternion,wheel.scale).premultiply(wheelParent);
    }else{
      wheelMatrix.compose(translation.set(0,.365,.196),wheelTurn,scale.set(1,1,1));
    }
    wheelMatrix.decompose(translation,gripRotation,scale);
    for(const l of limbs){
      const {side}=l;
      // Scapular reach follows the raised hand without shifting the grip.
      const reach=Math.max(0,side*Math.sin(angle));
      a.set(side*(.126-.008*reach),.485+.012*reach,-.192+.018*reach).applyEuler(body.rotation).add(body.position);
      // Glove fingers wrap the outer yoke; the hand anchor uses the exact wheel transform.
      const gripWidth=/^Butterfly.yoke/i.test(wheel?.userData.name??wheel?.name??'') ? .130 : .119;
      l.glove.position.set(side*gripWidth,0,0).applyMatrix4(wheelMatrix);
      l.glove.quaternion.copy(gripRotation);
      c.copy(l.glove.position).add(offset.set(0,-.036,-.054).applyQuaternion(gripRotation));
      // The lower elbow moves outward as the wrist comes down over the knee.
      const tuck=clamp((.405-l.glove.position.y)/.105,0,1);
      hint.set(side*(.151+.038*tuck+.006*reach),.291+.042*tuck+.016*reach,-.035);
      solve(a,c,hint,.225,.225,b);
      l.elbow.position.copy(b);
      link(l.upper,a,b);link(l.forearm,b,c);
      l.forearm.rotateY(angle*.34);
      // Orient the sleeve transfers outwards even when the elbow points down.
      delta.subVectors(b,a).normalize();
      outward.set(delta.y,-delta.x,0).normalize();
      forward.crossVectors(outward,delta);
      l.upper.quaternion.setFromRotationMatrix(sleeveFrame.makeBasis(outward,delta,forward));
      l.upper.rotateY(angle*.12);

      const travel=side===-1?gas:brake;
      l.pedal.position.set(side*.078,.117,.592);
      l.pedal.rotation.set(travel*.31,0,0);
      // Toe lies against the pedal face; the heel and knee follow the pivot.
      l.shoe.rotation.set(-.12+travel*.07,0,0);
      l.shoe.position.copy(l.pedal.position).add(offset.set(0,.066,-.021).applyEuler(l.pedal.rotation));
      l.shoe.position.sub(offset.set(0,.012,.100).applyEuler(l.shoe.rotation));
      a.set(side*.073,.222,-.062+body.position.z*.4);
      c.copy(l.shoe.position).add(offset.set(0,.033,-.025).applyEuler(l.shoe.rotation));
      // Keep the knees above the rolled seat lip and either side of the column.
      hint.set(side*.116,.211,.20);
      solve(a,c,hint,.269,.266,b);
      b.x=side*clamp(side*b.x,.081,.091);
      b.y=clamp(b.y,.197,.201);
      l.knee.position.copy(b);
      link(l.thigh,a,b);link(l.shin,b,c);
    }
  }
  function reset(state){
    glance=fore=sway=load=sideLoad=gas=brake=impact=impactSide=0;lastImpact=state.driverImpact?.time??-1;
    pose(state,{},0);
  }
  function updateCamera(camera,mode,aspect){
    if(mode==='tcam'){
      eyes.set(.082+body.position.x,1.17+(helmet.position.y-.704)*.28,-.315+body.position.z);
      look.set(.008,-.39,2.85).add(eyes);cameraUp.set(0,1,0);
    }else{
      eyes.set(sway,helmet.position.y+.032,-.107+fore);
      look.set(-sideLoad*.026,-.331-load*.014,.944).add(eyes);
      cameraUp.set(-sideLoad*.017,1,0);
    }
    camera.position.copy(eyes.applyQuaternion(car.quaternion).add(car.position));
    camera.up.copy(cameraUp.applyQuaternion(car.quaternion));
    camera.lookAt(look.applyQuaternion(car.quaternion).add(car.position));
    camera.up.set(0,1,0);
    return onboardFov(mode,aspect);
  }
  return {setView,pose,reset,updateCamera,get driverView(){return driverView;}};
}
