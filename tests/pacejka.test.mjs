import {test} from 'node:test';
import assert from 'node:assert/strict';
import {solve,estimates,magic} from '../src/pacejka.js';
import {driverSetup,driveForce,resistanceForce,scudTopSpeedKph} from '../src/vehicle.js';
import {createTires,updateTires} from '../src/tires-pacejka.js';
import * as T from '../src/three.module.js';
import {createCourses} from '../src/tracks/registry.js';
import {createGrandPrixSimulation} from '../src/gp-simulation.js';
const dt=1/60;
function rig(kg=65,wetness=0,name='MEDIUM'){
  const a=driverSetup(kg),t=createTires(name,a,49,49);
  return {a,t,step(v,steer=0,force=0,external=0){
    const m=solve(t,a,v,steer,force,external,1,0,1,dt);
    updateTires(t,a,{speed:v,projection:1,longitudinal:m.accel,lateral:m.ay,slip:m.slip,wetness,waterDepth:wetness,ambientTemperature:30,roadTemperature:45},dt);
    assert.ok(Math.abs(t.wheels.reduce((s,w)=>s+w.load,0)-9.81*a.mass)<1e-7);
    assert.ok(t.wheels.every(w=>w.load>0&&Number.isFinite(w.Fx+w.Fy+w.omega+w.slipAngle+w.slipRatio)));
    return m;
  }};
}
test('standstill, acceleration and equilibrium with unchanged SCUD motor',()=>{
  for(const kg of [54,65]){
    const {step,a,t}=rig(kg),max=scudTopSpeedKph(kg);
    let v=0;
    for(let i=0;i<100;i++)assert.equal(step(0,.56).accel,0);
    for(let i=0;i<2400;i++){
      const m=step(v,0,driveForce(v,false,max)+kg*.57,-resistanceForce(v,1,false,a.mass));
      v+=m.accel*dt;
      if(i===60)assert.ok(v>4&&t.wheels[0].load>t.wheels[2].load);
    }
    assert.ok(Math.abs(v*3.6-max)<.01);
  }
});
test('hard braking, lock, rain, wet compound and release',()=>{
  function stop(wet,name){
    let v=20,d=0,lock=false;
    const {step,t}=rig(65,wet,name);
    step(v);
    for(let i=0;i<500&&v>.035;i++){
      d+=dt*v;
      v+=step(v,0,-230*11.5,-130).accel*dt;
      if(t.wheels.some(w=>w.slipRatio<-.98))lock=true;
    }
    assert.ok(v<.035);
    if(wet&&name==='MEDIUM')assert.ok(lock);
    for(let i=0;i<60;i++)step(10);
    assert.ok(t.wheels.every(w=>Math.abs(w.slipRatio)<.001));
    return d;
  }
  const dry=stop(0,'MEDIUM'),rain=stop(1,'MEDIUM'),wet=stop(1,'WET');
  assert.ok(dry<rain&&wet<rain);
});
test('constant speed circle, mirrored transfer, combined slip and recovery',()=>{
  for(const dir of [-1,1]){
    const {t,step}=rig();
    let m;
    for(let i=0;i<180;i++)m=step(14,dir*.06);
    assert.ok(Math.abs(m.yaw-dir*.55)<.05);
    assert.ok((t.wheels[1].load-t.wheels[0].load)*dir>0);
    const y=Math.abs(t.wheels[0].Fy)+Math.abs(t.wheels[1].Fy);
    step(14,dir*.06,4000);
    assert.ok(Math.abs(t.wheels[0].Fy)+Math.abs(t.wheels[1].Fy)<y);
    assert.ok(t.wheels[0].slipRatio>.12);
    for(let i=0;i<120;i++)step(14);
    assert.ok(Math.abs(m.side)<.01&&Math.abs(m.yaw)<.01);
  }
  assert.notEqual(magic(.05,estimates.scud.x),magic(.05,estimates.formula.x));
});
test('F1 Monza autonomous drivers accelerate, brake and finish on fixed ticks',()=>{
  const c=createCourses(T,['track03'])[0];
  const g=createGrandPrixSimulation(c,1,'clear',()=>.52,{carCount:2});
  let peak=0,min=0;
  for(let i=0;i<1800&&!g.complete;i++){
    g.update(.1);
    for(const d of g.drivers){
      peak=Math.max(peak,d.speed);min=Math.min(min,d.accel);
      if(d.speed>5)assert.ok(d.tires.wheels.every(w=>Number.isFinite(w.load+w.temperature+w.life)&&w.load>0));
    }
  }
  assert.ok(g.complete&&peak>70&&min<-12);
});
