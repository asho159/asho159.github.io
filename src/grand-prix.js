import {formulaRPM} from './SteeringWheelLED.js?v=92';
import {createSafetyCar} from './gp-safety-car.js?v=90';
import {wheelSpinAngle} from './wheel-spin.js?v=84';
import {buildCircuit, disposeCircuit, updateCircuitScenery} from './circuit.js?v=47';
import {createFormulaFleet} from './formula-car.js?v=47';
import {makeGroundShadow,makeSoftShadowMaterial} from './ground-shadow.js?v=43';
import {TIMES} from './weather.js?v=67';

import {createGrandPrixSimulation} from './gp-simulation.js?v=47';
import {clamp,mix} from './gp-racing-line.js?v=27';
import {createSpray} from './wet-visuals.js?v=43';
import {GP_GRAPHICS,suspensionPose} from './gp-visuals.js?v=64';
import {DRIVING_ORBIT,adjustOrbit,onboardFov,placeOrbit} from './driving-camera.js?v=112';

export function createGrandPrix(T,scene,course,laps,weather,visuals,formulaAsset,snapshot=null) {
  const sim=createGrandPrixSimulation(course,laps,weather,Math.random,{...visuals,snapshot:snapshot?.sim});
  const track=buildCircuit(T,course,{...visuals,spectator:true,line:sim.line,environment:sim.environment});
  const fleet=createFormulaFleet(T,formulaAsset,visuals);
  const cars=new Map(sim.drivers.map(driver=>[
    driver,fleet.create(driver.team.color,driver.team.accent,driver.team.short==='VEL'?'cobalt':'standard'),
  ]));
  const solo=Boolean(visuals.timeAttackCompound);
  const safetyCar=solo?null:createSafetyCar(T);
  const shadowMaterial=makeSoftShadowMaterial(T);
  const shadows=new Map(Array.from(cars.values(),({root})=>[root,makeGroundShadow(T,shadowMaterial,2.7,5.9)]));
  if(safetyCar)shadows.set(safetyCar.root,makeGroundShadow(T,shadowMaterial,2.45,5.1));
  const hour=TIMES[visuals.time]??TIMES.afternoon;
  if(safetyCar)scene.add(safetyCar.root);
  scene.add(track,...Array.from(cars.values(),car=>car.root),...Array.from(shadows.values(),shadow=>shadow.mesh));
  const focus=new T.Vector3(),forward=new T.Vector3(),mount=new T.Quaternion();
  const orbit={yaw:2.55,pitch:.34,radius:7.4,...snapshot?.orbit};
  const drivingOrbit={...DRIVING_ORBIT,...snapshot?.drivingOrbit};
  const orbitGround={};
  const spray=createSpray(T,scene,cars,GP_GRAPHICS[visuals.quality].spray,visuals.gpu);
  const lodScale=GP_GRAPHICS[visuals.quality].trees;

  let cameraDriver=null;
  function update(dt){
    sim.update(dt);
    safetyCar?.update(sim.raceControl.car,sim.elapsed);
    track.userData.updateEscapeBlocks?.(sim.escapeBlockHits,sim.elapsed);
    for(const [driver,{root,body,wheels,dashboard,setDRS}] of cars){
      root.visible=driver.qual?.phase!=='ELIMINATED'&&(!driver.retired||!driver.recovered);
      const {previous}=driver,alpha=sim.alpha;
      const distance=mix(previous.distance,driver.distance,alpha);
      const pose=driver.pit?{pitch:-Math.atan(driver.pit.grade),lift:0,roll:0,vibration:0}:
        suspensionPose(sim,driver,distance,driver.offset);
      root.position.set(mix(previous.x,driver.x,alpha),mix(previous.y,driver.y,alpha)+.025,mix(previous.z,driver.z,alpha));
      const bank=driver.pit?0:sim.line.bank(distance);
      root.rotation.set(pose.pitch*.74,mix(previous.yaw,driver.yaw,alpha),-bank);
      body.position.y=pose.lift;
      body.rotation.set(pose.pitch*.26,0,pose.roll+bank);
      for(const wheel of wheels){
        const {pivot,spin,front,blur,spokes}=wheel;
        if(front)pivot.rotation.y=driver.steer;
        const base=.36;
        const offset=driver.offset+pivot.position.x;
        const curb=driver.pit?0:sim.line.curb(distance+pivot.position.z,offset);
        pivot.position.y=base+curb-pose.lift+clamp(driver.accel*pivot.position.z*.00035,-.015,.015);
        spin.rotation.x=wheelSpinAngle(mix(previous.travel,driver.travel,alpha),base);
        if(wheel.compound!==driver.compound){
          wheel.setCompound(driver.compound);
          wheel.compound=driver.compound;
        }
        if(blur){
          blur.visible=driver.speed>38;
          for(const mesh of spokes)mesh.visible=!blur.visible;
        }
      }
      setDRS(driver.drsWing);
      dashboard.setSteer(driver.steer);
      const launch=sim.sceneStarting;
      const pit=driver.pit&&driver.pit.distance>=driver.pit.route.speedStart&&driver.pit.distance<driver.pit.route.speedEnd;
      dashboard.update({time:sim.sessionTime,rpm:formulaRPM(driver,launch,driver===sim.player),
        gear:driver.reversing?'R':driver.gear,pit,launch,shiftAge:sim.elapsed-(driver.shiftStarted??-1),
        drsReady:driver.drsEligible,drsOpen:driver.drsActive},cameraDriver===driver);
      body.userData.vibration=pose.vibration;
    }
  }
  update(0);

  return {
    sim,update,
    snapshot(){return {sim:sim.snapshot(),orbit:{...orbit},drivingOrbit:{...drivingOrbit}};},
    adjustOrbit(dx,dy,zoom=1){
      adjustOrbit(sim.player||solo?drivingOrbit:orbit,dx,dy,zoom);
    },
    resetOrbit(){
      if(sim.player||solo)Object.assign(drivingOrbit,DRIVING_ORBIT);
      else Object.assign(orbit,{yaw:2.55,pitch:.34,radius:7.4});
    },
    updateCamera(camera,driver,mode,aspect){
      cameraDriver=driver;
      const {root,body}=cars.get(driver);
      if(mode==='orbit'||sim.player&&mode==='chase'){
        const view=sim.player||solo?drivingOrbit:orbit;
        focus.copy(root.position);focus.y+=.51;
        const reach=placeOrbit(camera,focus,root.rotation.y,view,aspect);
        const estimatedDistance=driver.distance+Math.cos(view.yaw)*reach;
        if(driver.pit)camera.position.y=Math.max(camera.position.y,root.position.y+.32);
        else{
          sim.line.project(camera.position.x,camera.position.z,estimatedDistance,orbitGround);
          camera.position.y=Math.max(camera.position.y,orbitGround.y+.35);
        }
        camera.lookAt(focus);
        return 48;
      }
      forward.set(0,0,1).applyQuaternion(root.quaternion);
      if(mode==='tcam'){
        mount.copy(root.quaternion).multiply(body.quaternion);
        const tremor=body.userData.vibration??0;
        camera.position.set(.092,1.44+body.position.y+tremor*.28,-.61)
          .applyQuaternion(mount).add(root.position);
        focus.set(.02,-.23,5.3).applyQuaternion(mount).add(root.position);
        camera.up.set(0,1,0).applyQuaternion(mount);
        camera.lookAt(focus);
        camera.up.set(0,1,0);
        return onboardFov(mode,aspect);
      }
      if(mode==='onboard'){
        camera.position.set(0,1.17,-.36).applyQuaternion(root.quaternion).add(root.position);
        focus.copy(camera.position).addScaledVector(forward,18);
        focus.y-=1.4;
        camera.lookAt(focus);
        return onboardFov(mode,aspect);
      }
      const distance=Math.max(8.1,7.6/aspect);
      camera.position.set(0,2.8,-distance).applyQuaternion(root.quaternion).add(root.position);
      focus.copy(root.position).addScaledVector(forward,3.2);
      focus.y+=.75;
      camera.lookAt(focus);
      return 48;
    },
    target(driver){return cars.get(driver).root;},
    updateScenery(position,driver,cameraMode){
      updateCircuitScenery(track,position,lodScale);
      track.userData.updateWetSurface?.(sim.elapsed);
      track.userData.updateMonacoWater?.(sim.elapsed);
      spray?.update(sim.elapsed,position,cameraMode==='tcam'||cameraMode==='onboard'?driver:null);
      const cloud=Math.round(sim.environment.state.cloud*40)/40;
      const strength=hour===TIMES.night?0:Math.min(1,hour.sun*(1-cloud*.94));
      for(const [root,shadow] of shadows){
        const distance=position.distanceToSquared(root.position);
        if(distance>=145**2){shadow.mesh.visible=false;continue;}
        const fade=1-T.MathUtils.smoothstep(distance,95**2,145**2);
        shadow.mesh.material.opacity=(.48+.36*strength)*fade;
        shadow.update(root,track.userData.shadowHeight,hour.direction,strength+.01);
      }
    },
    dispose(){
      if(safetyCar)scene.remove(safetyCar.root);
      scene.remove(track,...Array.from(cars.values(),car=>car.root));
      for(const {mesh} of shadows.values()){scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();}
      shadowMaterial.map.dispose();shadowMaterial.dispose();
      spray?.dispose();disposeCircuit(track);fleet.dispose();safetyCar?.dispose();
    },
  };
}
