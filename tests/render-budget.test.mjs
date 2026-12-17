import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRenderBudget,drawingRatio} from '../src/render-budget.js';
test('sustained slow frames reduce pixel load, while a single stall does not thrash it',()=>{
  const budget=createRenderBudget(true);
  budget.sample(100,.09);
  assert.equal(budget.scale,1);
  for(let i=1;i<500;i++)budget.sample(i*34,.034);
  assert.ok(budget.scale<1&&budget.scale>=.65);
  const slow=budget.scale;
  budget.sample(20000,5);
  assert.equal(budget.scale,slow);
  for(let i=0;i<1500;i++)budget.sample(21000+i*16, .016);
  assert.ok(budget.scale>slow&&budget.scale<=1.25);
});
test('phone, tablet and desktop buffers respect pixel and device limits after rotation',()=>{
  for(const [w,h,dpr] of [[390,844,3],[844,390,3],[1024,1366,2],[1366,1024,2],[1920,1080,1],[3840,2160,2]]){
    const r=drawingRatio(w,h,dpr,1.85,2800000);
    assert.ok(r<=dpr&&r<=1.85);
    assert.ok(w*h*r*r<=2800001);
    assert.equal(r,drawingRatio(h,w,dpr,1.85,2800000));
  }
});
