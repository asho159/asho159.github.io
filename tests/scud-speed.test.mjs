import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scudTopSpeedKph,driverSetup,driveForce,resistanceForce,MASS_KG} from '../src/vehicle.js';

test('65 kg retains 76 km/h, 54 kg reaches a slightly higher equilibrium (77 displayed)',()=>{
  function simulate(kg){
    const {mass}=driverSetup(kg);
    let speed=0;
    for(let i=0;i<120*60;i++){
      const net=driveForce(speed,false,scudTopSpeedKph(kg))+(mass-MASS_KG)*.57-resistanceForce(speed,1,false,mass);
      speed+=net/mass/60;
    }
    return speed*3.6;
  }
  assert.equal(scudTopSpeedKph(65),76);
  assert.ok(Math.abs(simulate(65)-76)<.01);
  const light=simulate(54);
  assert.ok(light>76.5&&light<77);
  assert.equal(Math.round(light),77);
});

test('driver changes never change the 40 km/h pit limit',()=>{
  for(const kg of [54,65]){
    const {mass}=driverSetup(kg);
    let speed=0;
    for(let i=0;i<600;i++){
      const net=driveForce(speed,false,scudTopSpeedKph(kg))+(mass-MASS_KG)*.57-resistanceForce(speed,1,false,mass);
      speed+=Math.min(net,mass*Math.max(-6.2,2.3*(40/3.6-speed)))/mass/60;
    }
    assert.ok(Math.abs(speed*3.6-40)<.01);
  }
});
