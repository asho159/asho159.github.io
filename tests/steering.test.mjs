import {test} from 'node:test';
import assert from 'node:assert/strict';
import {driverSetup,stepSteering as legacySteering} from '../src/vehicle.js';
import {stepSteering,STEERING_ASSIST} from '../src/steering-pacejka.js';
import {createTires} from '../src/tires-pacejka.js';
import {solve} from '../src/pacejka.js';

const dt=1/60, setup=driverSetup(65), grip=9.81*1.7;
const step=(angle,input,speed,assist='MEDIUM',motion=null)=>
  stepSteering(angle,input,speed,grip,dt,false,setup.yawResponse,assist,motion,setup.frontWeight);
function settled(input,speed,assist,motion){
  let angle=0;
  for(let i=0;i<240;i++)angle=step(angle,input,speed,assist,motion);
  return angle;
}

test('speed-dependent steering lock, fine inputs, rate limiting and neutral return',()=>{
  const speeds=[5,9,11,13,15,17,21];
  const angles=speeds.map(v=>Math.abs(settled(1,v)));
  assert.ok(Math.abs(angles[0]-.588)<1e-6);
  for(let i=1;i<angles.length;i++)assert.ok(angles[i]<=angles[i-1]+1e-10);
  assert.ok(angles.at(-1)<.06);
  assert.ok(Math.abs(settled(.25,21))<angles.at(-1)*.1);
  let angle=settled(1,21);
  const next=step(angle,-1,21);
  assert.ok(next>angle&&next<0);
  for(let i=0;i<180;i++)angle=step(angle,0,21);
  assert.equal(angle,0);
});
test('oversteer correction is limited, symmetric and adjustable',()=>{
  const motion={yaw:1.4,side:-4};
  const levels=Object.keys(STEERING_ASSIST).map(mode=>settled(-.35,18,mode,motion));
  assert.ok(levels[0]>levels[1]&&levels[1]>levels[2]&&levels[2]>levels[3]);
  assert.ok(Math.abs(levels[3]-levels[0])<=.1);
  assert.ok(Math.abs(settled(.35,18,'HIGH',{yaw:-1.4,side:4})+levels[3])<1e-8);
  assert.equal(settled(0,18,'HIGH',{yaw:0,side:0}),0);
});
test('Pacejka response stays stable on straight, fast bend, hairpin and alternating S turns',()=>{
  for(const [speed,commands] of [[21,[0]],[19,[.65]],[5,[1]],[11,[.65,-.65,.65,-.65]]]){
    const tires=createTires('MEDIUM',setup,70,70);
    let angle=0;
    for(const input of commands){
      for(let i=0;i<180;i++){
        angle=step(angle,input,speed,'MEDIUM',tires.motion);
        solve(tires,setup,speed,angle,0,0,1,0,1,dt);
        assert.ok(Number.isFinite(tires.motion.yaw)&&Math.abs(tires.motion.yaw)<5);
        for(const w of tires.wheels){
          assert.ok(Number.isFinite(w.Fy)&&Number.isFinite(w.slipAngle));
          assert.ok(w.Fy*w.slipAngle>=-1e-9);
        }
      }
      if(input)assert.ok(tires.motion.yaw*input<0);
      else assert.equal(tires.motion.yaw,0);
    }
    for(let i=0;i<240;i++){
      angle=step(angle,0,speed,'MEDIUM',tires.motion);
      solve(tires,setup,speed,angle,0,0,1,0,1,dt);
    }
    assert.ok(Math.abs(tires.motion.yaw)<.01);
  }
});

test('restored steering retains original full low-speed lock and speed limiting',()=>{
  const settledLegacy=(input,speed)=>{
    let angle=0;
    for(let i=0;i<240;i++)angle=legacySteering(angle,input,speed,11.2,dt);
    return angle;
  };
  assert.ok(Math.abs(settledLegacy(1,9)+.588)<1e-8);
  assert.ok(Math.abs(settledLegacy(1,25))<.04);
  assert.equal(settledLegacy(0,20),0);
});
