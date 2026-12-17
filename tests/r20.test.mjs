import {test} from 'node:test';
import assert from 'node:assert/strict';
import {R20,condition} from '../src/hoosier-r20.js';
import {magic,solve} from '../src/pacejka.js';
import {createTires,updateTires,temperatureStatus,FORMULA_TIRE_SETUP} from '../src/tires-pacejka.js';
import {driverSetup} from '../src/vehicle.js';
const dt=1/60,setup=driverSetup(65);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);
test('R20 reference fit, thermal window and stiffness in SI units',()=>{
  const t=createTires('MEDIUM',setup,70,70),w=t.wheels[0];
  assert.equal(R20.massKg,3.63);assert.equal(R20.reference,550);
  close(R20.radius,.20574);close(w.pressurePSI,12);close(w.stiffnessNmm,120);
  close(w.mu,1);
  close(550*R20.mux*magic(.1,R20.x),907.5*Math.sin(1.65*Math.atan(1.2-.1*(1.2-Math.atan(1.2)))));
  close(550*R20.muy*magic(-.08,R20.y),-935*Math.sin(1.4*Math.atan(.96+.5*(.96-Math.atan(.96)))));
  solve(t,setup,10,0,0,0,1,0,1,dt);
  close(w.loadedRadius,.20574-w.load/120000);
  for(const temp of [60,70,80]){
    w.temperature=temp;condition(w,t.compound,0);close(w.mu,1);
    assert.equal(temperatureStatus(temp,t.compound),'ready');
  }
  for(const temp of [30,100]){
    w.temperature=temp;condition(w,t.compound,0);assert.ok(w.mu<1);
  }
  w.temperature=70;w.life=.5;condition(w,t.compound,0);assert.ok(w.mu<1);
  w.life=1;w.airC=85;condition(w,t.compound,0);
  assert.ok(w.mu<1&&w.pressurePSI>12&&w.stiffnessNmm>120);
  assert.equal(createTires('MEDIUM',FORMULA_TIRE_SETUP,40).wheels[0].pressurePSI,undefined);
});
test('single load scaling and friction ellipse at combined slip',()=>{
  const t=createTires('MEDIUM',setup,70,70);
  let peak=0;
  for(let i=0;i<1200;i++){
    solve(t,setup,15,.12*Math.sin(i/33),2600*Math.cos(i/52),0,.93,0,1,dt);
    for(const w of t.wheels){
      const D=.93*w.load*Math.min(1.18,Math.max(.78,(w.load/550)**-.085));
      const x=magic(w.slipRatio,R20.x)/Math.hypot(1,4*w.slipAngle);
      const y=magic(w.slipAngle,R20.y)/Math.hypot(1,4*w.slipRatio);
      const bound=Math.max(1,Math.hypot(x,y));
      close(w.Fx,1.65*D*x/bound);close(w.Fy,1.7*D*y/bound);
      const ratio=Math.hypot(w.Fx/(1.65*D),w.Fy/(1.7*D));
      assert.ok(ratio<=1.000001);
      peak=Math.max(peak,ratio);
    }
  }
  assert.ok(peak>.99);
});
test('R20 fixed-step solver and heat budget over 60 simulated seconds',ctx=>{
  const t=createTires('MEDIUM',setup,45,25);
  const contact={speed:16,projection:1,ambientTemperature:25,roadTemperature:45};
  const start=performance.now();
  for(let i=0;i<3600;i++){
    const m=solve(t,setup,16,.04*Math.sin(i/80),750,0,1,0,1,dt);
    contact.longitudinal=m.accel;contact.lateral=m.ay;contact.slip=m.slip;
    updateTires(t,setup,contact,dt);
  }
  ctx.diagnostic(((performance.now()-start)/3600).toFixed(4)+' ms/tick, CPU only');
  assert.ok(t.wheels.every(w=>Number.isFinite(w.rotation)&&w.pressurePSI>12&&w.life<1));
});
