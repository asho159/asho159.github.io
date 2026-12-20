import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as T from '../src/three.module.js';
import {createCourses} from '../src/tracks/registry.js';

// Exercise real race physics without browser-only scenery and spray.
const hooks=registerHooks({load(url,context,next){
  if(url.includes('/src/circuit.js?'))return {shortCircuit:true,format:'module',source:`
    export const CURB_OUTSIDE=.64,disposeCircuit=()=>{},updateCircuitScenery=()=>{};
    export function buildCircuit(T){
      const g=new T.Group();
      g.userData={curbSides:[],kerbSegments:[[],[]],runoffHeight:()=>0};return g;
    }`};
  if(url.includes('/src/wet-visuals.js?'))return {shortCircuit:true,format:'module',source:'export const createSpray=()=>null'};
  return next(url,context);
}});
const {createRace}=await import('../src/race.js');
hooks.deregister();
const ids=['track07-yeonggwang-2026','scud-harbor-sprint','scud-ridge-flow'];
const courses=createCourses(T,ids);

test('integrated time attack retains all three selectable courses',()=>{
  assert.deepEqual(courses.map(c=>c.trackId),ids);
});

for(const course of courses)test(`${course.trackId}: starts, accelerates and restarts without invalid physics`,()=>{
  const car=new T.Group();
  let onlineStarts=0;
  const race=createRace(T,new T.Scene(),car,{start(){onlineStarts++;return {trace:[]};}});
  race.start(course,65,'MEDIUM',{weather:'clear'});
  for(let i=0;i<60;i++)race.update(1/60,{gas:1});
  assert.ok(race.state.velocity>0);
  assert.ok([car.position.x,car.position.z,race.state.heading].every(Number.isFinite));
  if(course.trackId!=='track07-yeonggwang-2026')assert.equal(onlineStarts,0,'fictional courses must not submit Yeonggwang laps');
  race.state.serviceRemaining=8.5;
  race.update(1/60,{gas:1});
  assert.equal(race.state.velocity,0,'service must hold the car even with throttle');
  assert.ok(race.state.serviceRemaining<8.5);
  assert.equal(race.restartLap(),true);
  assert.equal(race.state.serviceRemaining,0,'restart clears service hold');
  for(let i=0;i<60;i++)race.update(1/60,{gas:1});
  assert.ok(race.state.velocity>0,'car can drive after restart');
  race.stop();
});
