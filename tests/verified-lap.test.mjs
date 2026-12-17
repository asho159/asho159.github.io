import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as T from '../src/three.module.js';
import {createCourses} from '../src/tracks/registry.js';
import {yeonggwangConePositions} from '../src/yeonggwang-scenery.js';
import {verify} from '../worker/verify.js';
// Use the game physics, collision rails, timing, input and vehicle. Skip only static scenery and spray.
const hooks=registerHooks({load(url,context,next){
  if(url.includes('/src/circuit.js?'))return {shortCircuit:true,format:'module',source:`
    import {addCones} from './cones.js';
    import {yeonggwangConePositions} from './yeonggwang-scenery.js';
    export const CURB_OUTSIDE=.64,disposeCircuit=()=>{},updateCircuitScenery=()=>{};
    export function buildCircuit(T,c){
      const g=new T.Group();
      g.userData={curbSides:[],kerbSegments:[[],[]],runoffHeight:()=>0};
      addCones(T,g,yeonggwangConePositions(c));return g;
    }`};
  if(url.includes('/src/wet-visuals.js?'))return {shortCircuit:true,format:'module',source:'export const createSpray=()=>null'};
  return next(url,context);
}});
const {createRace}=await import('../src/race.js');
hooks.deregister();
const c=createCourses(T,['track07-yeonggwang-2026'])[0],cones=yeonggwangConePositions(c);
for(const target of [5,9])test('grid and flying lap pass server replay at target '+target+' m/s',()=>{
  const car=new T.Group(),runs=[];
  const race=createRace(T,new T.Scene(),car,{start:()=>({trace:[]}),finish:r=>runs.push(r)});
  race.start(c,65,'MEDIUM',{weather:'clear'});
  const s=race.state;
  let i=894;
  for(let frame=0;frame<22000&&runs.length<2;frame++){
    const p=c.points[(i+4)%900];
    const shift=runs.length===1?3.85*Math.exp(-(((i+4-852)/13)**2)):0;
    const x=p.x+shift*p.dz-car.position.x,z=p.z-shift*p.dx-car.position.z;
    const turn=(x*Math.cos(s.heading)-z*Math.sin(s.heading))*3.06/(x*x+z*z);
    let a=0,b=1;
    for(let k=0;k<12;k++){
      const t=(a+b)/2;
      if((.25*t+.75*t**3)*.588<Math.atan(Math.abs(turn)))a=t;else b=t;
    }
    race.update(1/60,{steer:-Math.sign(turn)*a,gas:s.velocity<target?1:0});
    i=Math.round(s.progress*900);
    if(s.invalid)assert.fail('invalid lap at '+i);
  }
  assert.equal(runs.length,2);
  assert.ok(s.lastPenalty>=5);
  for(const run of runs){
    const score=verify({points:c.points,cones,start:c.startPosition},run.trace,65,400000);
    assert.equal(score?.penalty,run===runs[0]?0:s.lastPenalty*1000);
    assert.equal(score?.ms,score?.penalty+Math.round(run.trace.length/4*1000/60));
  }
});
test('identical fixed-step acceleration at phone, tablet and desktop frame cadences',()=>{
  function run(rate){
    const car=new T.Group(),race=createRace(T,new T.Scene(),car);
    race.start(c,54,'MEDIUM',{weather:'clear'});
    for(let i=0;i<rate*3;i++)race.update(1/rate,{gas:1});
    return [race.state.velocity,car.position.x,car.position.z];
  }
  const expected=run(60);
  for(const rate of [30,90,120,144])assert.deepEqual(run(rate),expected);
});

// A full-speed flying lap starts one simulation step after the previous finish.
import {stepSteering} from '../src/vehicle.js';
test('realistic-speed consecutive laps register on the server',async()=>{
  const speedProfile=c.points.map((_,i)=>{
    const a=c.points[(i+897)%900],b=c.points[(i+3)%900];
    const curvature=Math.abs(Math.atan2(a.dz*b.dx-a.dx*b.dz,a.dx*b.dx+a.dz*b.dz))/5.48;
    return Math.min(21.1,Math.sqrt(9.5/Math.max(curvature,.0001)));
  });
  for(let rep=0;rep<2;rep++)for(let i=899;i>=0;i--)
    speedProfile[i]=Math.min(speedProfile[i],Math.sqrt(speedProfile[(i+1)%900]**2+2*7*.914));
  const car=new T.Group(),runs=[];
  const race=createRace(T,new T.Scene(),car,{start:()=>({trace:[]}),finish:r=>runs.push(r)});
  race.start(c,65,'MEDIUM',{weather:'clear'});
  const s=race.state;
  let i=894;
  for(let frame=0;frame<10000&&runs.length<2;frame++){
    const p=c.points[(i+Math.round(3+s.velocity*.24))%900];
    const x=p.x-car.position.x,z=p.z-car.position.z;
    const turn=(x*Math.cos(s.heading)-z*Math.sin(s.heading))*3.06/(x*x+z*z);
    const v=s.velocity;
    const lock=Math.abs(stepSteering(0,1,v,11.2*s.tires.grip*1.1,1,false,s.setup.yawResponse));
    let a=0,b=1;
    for(let k=0;k<12;k++){
      const t=(a+b)/2;
      if((.25*t+.75*t**3)*lock<Math.atan(Math.abs(turn)))a=t;else b=t;
    }
    const target=speedProfile[(i+3)%900];
    race.update(1/60,{steer:-Math.sign(turn)*a,gas:Math.max(0,Math.min(1,(target-v)*1.5)),brake:Math.max(0,Math.min(1,(v-target)*.6))});
    i=Math.round(s.progress*900)%900;
    assert.ok(!s.invalid);
  }
  assert.equal(runs.length,2);
  const second=runs[1].trace,origin=c.points[0];
  const along=(second[1]-origin.x)*origin.dx+(second[2]-origin.z)*origin.dz;
  assert.ok(along>.45,'reproduce rejection at the old start-line threshold');
  for(const run of runs)assert.ok(verify({points:c.points,cones,start:c.startPosition},run.trace,65,400000));

  // Submit both laps through the same authenticated API and database used in production.
  const {localDB}=await import('../scripts/local-db.mjs'),{default:worker}=await import('../dist/server/index.js');
  const env={DB:localDB(),CLUB_PASSWORD:crypto.randomUUID()},site='https://example.org';
  async function call(path,body,cookie=''){
    const r=await worker.fetch(new Request(site+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:site,'Content-Type':'application/json',Cookie:cookie},body:body?JSON.stringify(body):undefined}),env);
    return {status:r.status,cookie:r.headers.get('Set-Cookie')?.split(';')[0],...await r.json()};
  }
  const {invite}=await call('access',{password:env.CLUB_PASSWORD});
  const {cookie}=await call('join',{invite,login:'flying_test',nickname:'FlyingTest',password:'local-test-password'});
  assert.ok(cookie);
  for(const run of runs){
    const {id}=await call('start?kg=65',{},cookie);
    env.DB.db.prepare('UPDATE runs SET started=started-120000 WHERE id=?').run(id);
    const result=await call('finish?kg=65',{id,trace:run.trace},cookie);
    assert.equal(result.status,200,result.error);
    assert.equal(result.updated,true);
  }
  const {rows}=await call('leaders?kg=65',null,cookie);
  assert.equal(rows[0].ms,Math.round(second.length/4*1000/60));
  assert.equal(rows[0].mine,1);
  const bad=second.slice();bad[1]+=2*origin.dx;bad[2]+=2*origin.dz;
  assert.equal(verify({points:c.points,cones,start:c.startPosition},bad,65,400000),undefined);
});
