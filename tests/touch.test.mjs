import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindControls} from '../src/touch-controls.js';
import {createGrandPrixSimulation} from '../src/gp-simulation.js';
import {createCourses} from '../src/tracks/registry.js';
import * as T from '../src/three.module.js';

function pad(size){
  const fields={'gas-mode':{value:'DRAG'},'brake-mode':{value:'DRAG'},'steer-mode':{value:'BUTTON'},'steer-gain':{value:'100'},'gain-label':{}};
  const buttons=Object.fromEntries(['left','right','drag','wheel','brake','gas'].map(key=>[key,{
    dataset:{key},setAttribute(){},style:{setProperty(){}},classList:{toggle(){}},output:{},
    querySelector(){return this.output;},setPointerCapture(id){this.capture=id;},
    getBoundingClientRect(){return {top:0,left:0,width:size,height:size};}
  }]));
  const doc={getElementById:id=>fields[id],querySelectorAll:()=>Object.values(buttons)};
  const controls=bindControls(doc,()=>true);
  function fire(name,type,id,x=0,y=0){
    const b=buttons[name];
    b['on'+type]({pointerId:id,clientX:x*size,clientY:y*size,button:0,preventDefault(){}});
    if(type==='pointerdown')assert.equal(b.capture,id);
  }
  function select(value){fields['steer-mode'].value=value;fields['steer-mode'].onchange();}
  return {controls,fire,select,fields,buttons};
}
for(const size of [72,100,144]){
  test('three concurrent touches, capture, recenter, wheel wrap at '+size+'px',()=>{
    const {controls,fire,select,buttons}=pad(size);
    fire('left','pointerdown',1);
    assert.equal(controls.read(.1).steer,-1);
    fire('left','pointerup',1);
    assert.ok(controls.read(.05).steer<0);
    assert.equal(controls.read(.2).steer,0);
    select('DRAG');
    fire('drag','pointerdown',1,.5,.5);fire('drag','pointermove',1,.7,.5);
    for(const [k,i,y] of [['gas',2,-1],['brake',3,.1]]){
      fire(k,'pointerdown',i,.5,.5);fire(k,'pointermove',i,1.5,y);
    }
    const v=controls.read(.01);
    assert.ok(Math.abs(v.steer-.5)<1e-5&&v.gas===1&&Math.abs(v.brake-.5)<1e-5);
    assert.equal(buttons.brake.output.textContent,'50%');
    fire('gas','pointercancel',2);fire('brake','lostpointercapture',3);fire('drag','pointerup',1);
    assert.deepEqual(controls.read(.2),{steer:0,gas:0,brake:0});
    select('STEERING WHEEL');
    fire('wheel','pointerdown',1,0,.51);fire('wheel','pointermove',1,0,.49);
    assert.ok(Math.abs(controls.read(.016).steer)<.03);
    fire('wheel','pointermove',1,.5,0);
    assert.ok(controls.read(.016).steer>.6);
    fire('wheel','pointerup',1);assert.equal(controls.read(.2).steer,0);
  });
}
test('steering preferences survive reload',t=>{
  let stored;
  globalThis.localStorage={getItem:()=>stored,setItem:(_,v)=>stored=v};
  t.after(()=>delete globalThis.localStorage);
  const {select,fields}=pad(110);
  fields['steer-gain'].value='135';select('DRAG');
  const next=pad(110);
  assert.equal(next.fields['steer-mode'].value,'DRAG');
  assert.equal(next.fields['gain-label'].textContent,'135%');
});
test('shared input drives a manual Grand Prix car alongside AI',()=>{
  const {controls,fire,select}=pad(100);
  const course=createCourses(T,['track03'])[0];
  const sim=createGrandPrixSimulation(course,3,'clear',()=>.4,{carCount:2,playerControls:controls});
  sim.takeControl(sim.drivers[0]);
  select('DRAG');
  fire('gas','pointerdown',2,.5,.8);fire('gas','pointermove',2,.5,.4);
  for(let i=0;i<360;i++)sim.update(1/60);
  assert.ok(sim.player.speed>0);
  assert.equal(sim.player.input.gas,.5);
  fire('drag','pointerdown',1,.5,.5);fire('drag','pointermove',1,.6,.5);
  fire('brake','pointerdown',3,.5,.8);fire('brake','pointermove',3,.5,.2);
  sim.update(.02);
  assert.ok(sim.player.input.steer>.24&&sim.player.input.brake>.74);
  controls.reset();sim.update(.02);
  assert.equal(sim.player.input.brake,0);
});
test('independent pedal modes persist and release cleanly during steering',t=>{
  let stored;
  globalThis.localStorage={getItem:()=>stored,setItem:(_,v)=>stored=v};
  t.after(()=>delete globalThis.localStorage);
  for(const gas of ['BUTTON','DRAG'])for(const brake of ['DRAG','BUTTON']){
    const {fields}=pad(80);
    fields['gas-mode'].value=gas;fields['brake-mode'].value=brake;
    fields['gas-mode'].onchange();
    const {controls,fire,buttons}=pad(80);
    fire('right','pointerdown',1);
    for(const [name,mode,id] of [['gas',gas,2],['brake',brake,3]]){
      assert.equal(buttons[name].dataset.mode,mode);
      fire(name,'pointerdown',id,.5,.8);
      assert.equal(controls.read(0)[name],mode==='BUTTON'?1:0);
      fire(name,'pointermove',id,2,.4);
      assert.equal(buttons[name].output.textContent,mode==='BUTTON'?'100%':'50%');
    }
    assert.deepEqual(controls.read(.1),{steer:1,gas:gas==='BUTTON'?1:.5,brake:brake==='BUTTON'?1:.5});
    fire('gas','pointerup',2);fire('brake','pointercancel',3);
    assert.deepEqual(controls.read(.1),{steer:1,gas:0,brake:0});
  }
});
