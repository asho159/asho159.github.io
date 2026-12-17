import {SafetyCarLights} from './SafetyCarLights.js?v=90';
// Original GT safety car with a closed cabin, four wheels and a roof lightbar.
export function createSafetyCar(T){
  const root=new T.Group();
  root.name='GP Safety Car';
  const chassis=new T.MeshStandardMaterial({color:0xc71928,metalness:.57,roughness:.31});
  const trim=new T.MeshStandardMaterial({color:0x151820,roughness:.68});
  const glass=new T.MeshStandardMaterial({color:0x233241,metalness:.38,roughness:.16});
  const alloy=new T.MeshStandardMaterial({color:0x9da7b5,metalness:.78,roughness:.34});
  const head=new T.MeshStandardMaterial({color:0xa8adbb});
  const tail=new T.MeshStandardMaterial({color:0x731225});
  const off=new T.MeshStandardMaterial({color:0x67401f,roughness:.35});
  const box=new T.BoxGeometry(1,1,1),tire=new T.CylinderGeometry(.34,.34,.25,16);
  const rim=new T.CylinderGeometry(.21,.21,.257,12);
  function part(geometry,material,x,y,z,w,h,d){
    const mesh=new T.Mesh(geometry,material);
    mesh.position.set(x,y,z);mesh.scale.set(w,h,d);root.add(mesh);
    return mesh;
  }
  part(box,chassis,0,.56,0,1.92,.47,4.46);
  part(box,chassis,0,.71,1.68,1.78,.32,1.02);
  part(box,chassis,0,.66,-1.81,1.84,.30,.82);
  part(box,trim,0,.35,0,1.82,.15,4.51);
  part(box,glass,0,.99,-.30,1.53,.46,1.85);
  part(box,chassis,0,1.23,-.34,1.45,.08,1.19);
  part(box,trim,0,.90,-2,1.83,.08,.19);
  for(const side of [-1,1]){
    for(const z of [-1.42,1.38]){
      const suffix=side>0?'L':'R';
      const pivot=new T.Group(),spin=new T.Group();
      pivot.name=(z>0?'SteerFront':'Rear')+suffix;
      spin.name='Spin'+(z>0?'Front':'Rear')+suffix;
      pivot.position.set(.93*side,.34,z);
      root.add(pivot);pivot.add(spin);
      const tireMesh=part(tire,trim,0,0,0,1,1,1);
      const rimMesh=part(rim,alloy,.007*side,0,0,1,1,1);
      tireMesh.rotation.z=rimMesh.rotation.z=Math.PI/2;
      spin.add(tireMesh,rimMesh);
    }
    part(box,head,side*.67,.70,2.21,.39,.11,.05).name='Headlight_'+(side>0?'L':'R');
    part(box,tail,side*.65,.73,-2.23,.44,.09,.05).name='Taillight_'+(side>0?'L':'R');
    part(box,chassis,side*.90,1.02,.28,.22,.10,.17);
  }
  part(box,trim,0,1.30,-.35,1,.09,.24);
  for(const side of [-1,1])for(let i=1;i<=3;i++){
    const lamp=part(box,off,side*(.09+.14*(i-1)),1.37,-.35,.12,.09,.21);
    lamp.name='LightBar_Amber_'+(side>0?'L':'R')+i;
  }
  const lights=new SafetyCarLights(root,{radius:.34});
  let previousTime=null,previousYaw=0;
  root.visible=false;
  return {
    root,
    update(car,time){
      root.visible=car?.x!=null;
      if(!root.visible){previousTime=null;return;}
      root.position.set(car.x,car.y+.025,car.z);
      root.rotation.y=car.yaw;
      const mode=car.lights?'deployed':'inThisLap';
      if(lights.mode!==mode)lights.setMode(mode);
      const dt=previousTime===null?0:Math.max(0,time-previousTime);
      const speed=car.stage==='parked'?0:car.speed;
      const yawDelta=Math.atan2(Math.sin(car.yaw-previousYaw),Math.cos(car.yaw-previousYaw));
      const steer=dt>0&&speed>1?Math.max(-.5,Math.min(.5,Math.atan(2.8*yawDelta/(dt*speed)))):0;
      lights.update(dt,{speed,steer});
      previousTime=time;previousYaw=car.yaw;
    },
    dispose(){
      for(const geometry of [box,tire,rim])geometry.dispose();
      for(const material of [...Object.values(lights.m),chassis,trim,glass,alloy,head,tail,off])material.dispose();
    },
  };
}
