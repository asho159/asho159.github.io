import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as T from '../src/three.module.js';
import {createCourses} from '../src/tracks/registry.js';
import {createTrackEnvironment,waterGrip} from '../src/track-environment.js';
import {COMPOUNDS,FORMULA_COMPOUNDS,createTires,updateTires} from '../src/tires.js';
import {driverSetup} from '../src/vehicle.js';

const tracks=createCourses(T);
const monza=tracks.find(track=>track.environmentType==='monza');
const spa=tracks.find(track=>track.environmentType==='spa');
const run=(env,seconds)=>{for(let i=0;i<seconds*4;i++)env.update(.25);};

test('climate heats the asphalt and responds gradually when rain starts and stops',()=>{
  const summer=createTrackEnvironment(monza);
  const winter=createTrackEnvironment(spa,{season:'winter',time:'night'});
  assert.ok(summer.state.air-winter.state.air>20);
  assert.ok(summer.state.track>summer.state.air&&winter.state.track<winter.state.air);
  const temp=summer.state.track;
  summer.setWeather('heavy-rain');
  summer.update(.25);
  assert.ok(temp>summer.state.track&&temp-summer.state.track<.2);
  run(summer,150);
  const previous=summer.state.wetness;
  assert.ok(previous>.55);
  const onPit=summer.sample(.4,0,4,true).wetness;
  assert.ok(onPit>.5);
  for(let i=0;i<95;i++)summer.pass(.4,0,4,8,true);
  assert.ok(summer.sample(.4,0,4,true).wetness<onPit);
  summer.setWeather('cloudy');
  run(summer,245);
  assert.ok(summer.state.wetness<previous*.65);
  const showers=createTrackEnvironment(spa,{weather:'light-rain'});
  run(showers,220);
  assert.equal(showers.state.weather,'cloudy');
  assert.ok(showers.state.rain<.02);
});

test('four tires react to load and temperature; wet tread improves rain braking and resists aquaplaning',context=>{
  for(const [name,compounds,speed] of [['SCUD',COMPOUNDS,29],['F1',FORMULA_COMPOUNDS,75]]){
    const report={};
    for(const [key,compound] of Object.entries(compounds)){
      const dry=waterGrip(compound,speed,0,0),wet=waterGrip(compound,speed,.81,1.07);
      const braking=surface=>speed**2/(2*10*compound.grip*surface.grip);
      report[key]={dryGrip:+(compound.grip*dry.grip).toFixed(2),wetGrip:+(compound.grip*wet.grip).toFixed(2),
        dryBrake:+braking(dry).toFixed(1),wetBrake:+braking(wet).toFixed(1),aquaplane:wet.aquaplane};
    }
    assert.ok(report.WET.wetBrake<report.MEDIUM.wetBrake);
    assert.ok(report.WET.aquaplane<report.MEDIUM.aquaplane);
    assert.ok(report.WET.dryBrake>report.MEDIUM.dryBrake);
    context.diagnostic(name+' '+JSON.stringify(report));
  }
  const setup=driverSetup(65);
  const dry=createTires('WET',setup,35),rain=createTires('WET',setup,35);
  const contact={speed:24,longitudinal:5,lateral:8,slip:.48,projection:1,ambientTemperature:21,roadTemperature:35};
  for(let step=0;step<3600;step++){
    updateTires(dry,setup,contact,1/60);
    updateTires(rain,setup,{...contact,wetness:.78,waterDepth:.7},1/60);
  }
  assert.notEqual(dry.wheels[0].temperature,dry.wheels[1].temperature);
  assert.ok(dry.wheels[0].life<rain.wheels[0].life);
  assert.ok(dry.wheels[0].temperature>rain.wheels[0].temperature);
});
