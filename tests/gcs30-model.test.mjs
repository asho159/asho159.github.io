import {createStandby} from '../src/standby.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../src/three.module.js';
import {loadCar} from '../src/load-car.js';
import {addFinishes} from '../src/finishes.js';
import {createScudDriver} from '../src/scud-driver.js';
import {wheelSteering} from '../src/vehicle.js';

// Exercise the actual GLBs, GLTFLoader and pose code. Skip pixel decoding in Node.
test('GCS-30 dimensions, steering, hands, pedals, light and camera visibility',async t=>{
  const fetchAsset=globalThis.fetch;
  const shim=(key,value)=>{
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
    globalThis[key]=value;
  };
  shim('self',globalThis);
  shim('createImageBitmap',async blob=>{
    assert.ok(blob.size>0);
    return {width:256,height:256,close(){}};
  });
  shim('document',{createElement:()=>({getContext:()=>({
    fillText(){},fillRect(){},createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData(){},beginPath(){},moveTo(){},quadraticCurveTo(){},stroke(){}
  })})});
  shim('ProgressEvent',class {constructor(type,data){Object.assign(this,data,{type});}});
  shim('fetch',async req=>{
    const url=new URL(req.url??req);
    if(url.protocol==='file:')return new Response(await readFile(url),{headers:{'content-type':'model/gltf-binary'}});
    assert.equal(url.protocol,'blob:');
    return fetchAsset(req);
  });
  const car=await loadCar();
  const size=new T.Box3().setFromObject(car,true).getSize(new T.Vector3());
  const {frontPivots,wheelSpins,setBrakeLight}=car.userData;
  assert.equal(Math.round(size.x*1000),1250);
  assert.equal(Math.round(size.z*1000),2600);
  assert.equal(wheelSpins.length,4);
  for(let i=0;i<2;i++){
    const front=frontPivots[i].getWorldPosition(new T.Vector3());
    const rear=wheelSpins[i].getWorldPosition(new T.Vector3());
    assert.equal(Math.round((front.z-rear.z)*1000),1530);
  }
  const light=car.getObjectByName('Tail-lamp_emitter_cells').material;
  const running=light.emissiveIntensity;
  setBrakeLight(true);
  assert.ok(light.emissiveIntensity>running && light.emissive.r>0);
  setBrakeLight(false);
  assert.equal(light.emissiveIntensity,running);
  const driver=await createScudDriver(car);
  addFinishes(car,16);
  const finish={};
  car.traverse(o=>{
    const type=o.material?.userData.gcsSurface;
    if(type)(finish[type]??=[]).push(o);
  });
  assert.equal(finish.tread.length,4);
  for(const tyre of finish.tread){
    const {position,uv,color}=tyre.geometry.attributes;
    assert.equal(uv.count,position.count);
    assert.equal(color.count,position.count);
    assert.ok(tyre.material.bumpMap);
  }
  assert.ok(finish.visor[0].material.clearcoat>.5);
  assert.ok(finish.visor[0].material.vertexColors && finish.visor[0].geometry.attributes.color);
  assert.equal(new Set(finish.carbon.map(o=>o.material.name)).size,3);
  for(const panel of finish.carbon){
    assert.ok(panel.material.clearcoat>0 && panel.material.vertexColors);
    assert.equal(panel.material.map.anisotropy,8);
    assert.ok(panel.material.normalMap);
    const ao=panel.geometry.attributes.color;
    assert.ok(Array.from({length:ao.count},(_,i)=>ao.getX(i)).some(v=>v<.99));
  }
  const root=car.getObjectByName('SCUD articulated driver GLB');
  assert.ok(root,'expected the exported driver, not the fallback');
  const find=name=>root.children.find(o=>o.userData.name===name);
  const standby=createStandby(T,new T.Scene(),car);
  for(const name of ['Paddock']){
    assert.equal(find(name).visible,false);
    const display=standby.root.getObjectByName(name);
    assert.ok(display.visible);
    assert.ok(display.children.some(node=>node.material?.map && node.geometry.attributes.uv));
    assert.equal(display.children[0].geometry,find(name).children[0].geometry);
  }
  assert.ok(standby.root.getObjectByName('Helmet').visible);
  driver.setView(false,false,false);
  for(let i=0;i<24;i++){
    standby.update(true,i*.4);
    const box=new T.Box3().setFromObject(standby.root,true);
    assert.ok(!root.visible&&standby.root.visible);
    assert.ok(box.min.x>.625&&Math.abs(box.min.y)<.01&&box.max.y>1.60&&box.max.y<1.90);
  }
  standby.update(false,12);
  driver.setView(false,true,true);
  assert.ok(root.visible&&!standby.root.visible);
  const brow=find('Helmet').children.find(o=>o.material?.name==='HJC brow');
  assert.ok(brow.geometry.attributes.uv && brow.material.map.flipY===false);
  const {position,uv}=brow.geometry.attributes;
  for(let i=0;i<position.count;i++){
    assert.ok(position.getX(i)*(uv.getX(i)-.5)>=-1e-7,"visor text reads left to right from the front");
  }
  assert.ok(finish.foil.length && finish.foil[0].material.bumpMap);
  assert.ok(find('Body').children.some(o=>o.geometry?.attributes.color));
  const harness=car.getObjectByName('LooseHarness');
  const screen=car.getObjectByName('Live cockpit speed display');
  let wheel;
  car.traverse(o=>{if(/^Butterfly.yoke/i.test(o.name))wheel??=o;});
  assert.ok(wheel && /Recessed.display.glass/i.test(screen.parent.name));
  driver.setView(true,false,false);
  assert.ok(harness.visible && !root.visible && !screen.visible);
  driver.setView(true,true);
  assert.ok(root.visible && !harness.visible && !find('Helmet').visible && !find('Body').visible && screen.visible);
  const camera=new T.PerspectiveCamera();
  const state={velocity:0,heading:0,steerAngle:0,sessionTime:0};
  driver.reset(state);
  for(const aspect of [4/3,1.55,16/9]){
    camera.aspect=aspect;
    camera.fov=driver.updateCamera(camera,'onboard',aspect);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    assert.ok(camera.getWorldDirection(new T.Vector3()).z>.9);
    for(const x of [-.063,.063])for(const y of [-.040,.040]){
      const corner=screen.localToWorld(new T.Vector3(x,y,0)).project(camera);
      assert.ok(Math.max(Math.abs(corner.x),Math.abs(corner.y),Math.abs(corner.z))<1);
    }
  }
  driver.setView(false,true);
  assert.ok(root.visible && find('Helmet').visible && find('Body').visible && !harness.visible && !screen.visible);
  car.updateMatrixWorld(true);
  // Four fingertips on the far side, palm on the near side, thumb in the lower opening.
  for(const suffix of ['L','R']){
    const glove=find('Glove.'+suffix);
    function surface(x,y,sign){
      const origin=glove.localToWorld(new T.Vector3(x,y,sign*.1));
      const ray=new T.Raycaster(origin,new T.Vector3(0,0,-sign).transformDirection(glove.matrixWorld));
      const hit=ray.intersectObject(glove,true)[0];
      return hit && glove.worldToLocal(hit.point).z*sign;
    }
    for(const y of [.030,.010,-.009,-.026]){
      const tip=surface(0,y,1);
      assert.ok(tip>.020 && tip<.036);
      assert.ok(surface(0,y,-1)>.035);
    }
    assert.ok(surface(suffix==='L'?.024:-.024,-.009,1)>.005);
  }
  const shoeStart=find('Shoe.L').position.z;
  for(const steer of [0,.12,.294,.588,-.12,-.294,-.588,0]){
    for(const pivot of frontPivots)pivot.rotation.y=wheelSteering(steer,pivot.position.x);
    for(let frame=0;frame<24;frame++){
      state.steerAngle=steer;
      state.velocity=steer<0?11:76/3.6;
      state.heading+=steer/60;
      state.sessionTime+=1/60;
      if(frame===21)state.driverImpact={time:state.sessionTime,strength:11,side:Math.sign(steer)};
      driver.pose(state,{gas:steer>=0,brake:steer<0},1/60);
      car.updateMatrixWorld(true);
      for(const [side,suffix] of [[-1,'L'],[1,'R']]){
        const grip=new T.Vector3(side*.13,0,0).applyMatrix4(wheel.matrixWorld);
        assert.ok(find('Glove.'+suffix).getWorldPosition(new T.Vector3()).distanceTo(grip)<1e-6);
        assert.ok(find('Glove.'+suffix).getWorldQuaternion(new T.Quaternion())
          .angleTo(wheel.getWorldQuaternion(new T.Quaternion()))<1e-5);
        const toe=find('Shoe.'+suffix).localToWorld(new T.Vector3(0,.012,.100));
        const pedal=find('Pedal.'+suffix).localToWorld(new T.Vector3(0,.066,-.021));
        assert.ok(toe.distanceTo(pedal)<1e-6);
      }
      for(const node of root.children)assert.ok(node.matrixWorld.elements.every(Number.isFinite));
    }
    if(Math.abs(steer)>.29)assert.ok(find('Helmet').rotation.y*steer>0);
    if(steer>0)assert.ok(find('Shoe.L').position.z>shoeStart+.01);
    if(steer<0)assert.ok(find('Shoe.R').position.z>shoeStart+.01);
  }
});
