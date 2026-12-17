import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../src/three.module.js';
import {createCourses} from '../src/tracks/registry.js';
import {yeonggwangSafety,yeonggwangLandmarks,yeonggwangOuterExtra,yeonggwangRearGridIndex,yeonggwangConePositions} from '../src/yeonggwang-scenery.js';
import {guardrails} from '../src/guardrails.js';
import {monacoWallImpact,carryMonacoWallMotion} from '../src/monaco-wall-physics.js';
import {nearestPit} from '../src/pit-lane.js';
const c=createCourses(T,['track07-yeonggwang-2026'])[0];
test('physical roadside collision rails rebound and retain pit clearance',()=>{
  const sections=yeonggwangSafety(c).filter(r=>r.metal);
  const rail=guardrails(c);
  assert.ok(sections.length>430);
  for(const side of [-1,1]){
    const sideRails=sections.filter(r=>r.side===side);
    assert.ok(sideRails.length>200);
    for(const r of sideRails.filter((_,i)=>i%22===5)){
      const outward={x:r.dz*side,z:-r.dx*side};
      const start={x:r.x-outward.x*2,z:r.z-outward.z*2};
      const end={x:r.x+outward.x*2,z:r.z+outward.z*2};
      const contact=rail.vehicleCollision(start.x,start.z,end.x,end.z,0,r.yaw,.625,1.3,r.yaw);
      assert.ok(contact,'must catch body contact');
      assert.ok(contact.nx*outward.x+contact.nz*outward.z<-.65);
      const response=monacoWallImpact(contact,outward.x*15,outward.z*15,0);
      assert.ok(response.speed<15&&response.speed>0);
      assert.ok(response.x*outward.x+response.z*outward.z<0);
      const carried=carryMonacoWallMotion(response,outward.x*.3,outward.z*.3,.02);
      assert.ok(carried.dx*outward.x+carried.dz*outward.z<=0);
      assert.ok(nearestPit(c.pitLane,r.x,r.z).distance>=c.pitLane.width/2+.45);
    }
  }
});
test('grid spawns behind control line and points along the course',()=>{
  const first=c.gridSlots[0],p=c.points[0];
  assert.ok((first.x-p.x)*p.dx+(first.z-p.z)*p.dz<0);
  assert.ok(Math.sin(first.heading)*p.dx+Math.cos(first.heading)*p.dz>.9);
});

test('Omega perimeter does not follow the tight timed route; unused road lane is outside race boundaries',()=>{
  const all=yeonggwangSafety(c),metal=all.filter(r=>r.metal),{A,B,C}=yeonggwangLandmarks(c);
  assert.equal(guardrails(c).paths.length,0,'no duplicate synthetic boundary rails');
  const outside=metal.filter(r=>r.side===1);
  for(let i=0;i<outside.length-1;i++){
    const a=outside[i].b,b=outside[(i+1)%outside.length].a;
    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.001,'outer rail continuity');
  }
  assert.ok(metal.filter(r=>r.zone==='omega-perimeter').length>50);
  assert.ok(all.some(r=>r.zone==='omega-closure'));
  assert.ok(yeonggwangOuterExtra(c,Math.floor((B+C)/2))>5);
  for(const rail of all){
    for(const p of c.points){
      const t=Math.max(0,Math.min(1,((p.x-rail.a.x)*rail.dx+(p.z-rail.a.z)*rail.dz)/rail.span));
      const distance=Math.hypot(p.x-rail.a.x-rail.dx*t*rail.span,p.z-rail.a.z-rail.dz*t*rail.span);
      assert.ok(distance>c.width/2+.15,'rail must remain outside the racing corridor');
    }
  }
});

test('B to C guardrails sit immediately outside both cone rows without covering them',()=>{
  const {B,C}=yeonggwangLandmarks(c),rails=yeonggwangSafety(c);
  for(const side of [-1,1]){
    const row=rails.filter(r=>r.metal&&r.side===side&&r.zone===(side===1?'return-outer':'return-inner'));
    for(let i=B;i<=C;i+=2){
      const p=c.points[i],offset=side*(c.width/2+.35);
      const x=p.x+p.dz*offset,z=p.z-p.dx*offset;
      const distance=Math.min(...row.map(r=>{
        const t=Math.max(0,Math.min(r.span,(x-r.a.x)*r.dx+(z-r.a.z)*r.dz));
        return Math.hypot(x-r.a.x-r.dx*t,z-r.a.z-r.dz*t);
      }));
      assert.ok(distance>=.21&&distance<=.42,`cone clearance ${i} ${side}: ${distance}`);
    }
  }
});

test('S-bend to last grid row stays cone-only on both sides; main straight left has no extra road',()=>{
  const {A,C}=yeonggwangLandmarks(c),rear=yeonggwangRearGridIndex(c),rail=guardrails(c);
  assert.ok(Math.abs((c.points.length-rear)*c.length/c.points.length-22.5)<c.length/c.points.length);
  for(let i=C+4;i<rear-3;i+=3){
    const p=c.points[i];
    for(const side of [-1,1]){
      const x=p.x+p.dz*side*(c.width/2+2),z=p.z-p.dx*side*(c.width/2+2);
      assert.equal(rail.vehicleCollision(p.x,p.z,x,z,0,Math.atan2(p.dx,p.dz),.625,1.3),null,
        `unexpected physical rail at ${i} ${side}`);
    }
  }
  for(let i=0;i<=A;i++){
    const p=c.points[i],offset=c.width/2+2;
    assert.ok(yeonggwangOuterExtra(c,i)<1.55);
    assert.equal(c.pavedApron.contains(p.x+p.dz*offset,p.z-p.dx*offset),false,
      `remaining left apron at station ${i}`);
  }
});

test('cones are absent in front of metal rails but remain on cone-only sections',()=>{
  const cones=yeonggwangConePositions(c),rails=yeonggwangSafety(c).filter(r=>r.metal);
  const {A,B,C}=yeonggwangLandmarks(c),rear=yeonggwangRearGridIndex(c);
  for(const side of [-1,1]){
    const row=cones.filter(q=>q.side===side);
    assert.ok(row.filter(q=>q.index>C+4&&q.index<rear-4).length>10);
    assert.ok(row.filter(q=>q.index>A+28&&q.index<B-4).length>10);
    assert.equal(row.filter(q=>q.index>=B&&q.index<=C).length,0);
    for(const q of row){
      for(const r of rails.filter(r=>r.side===side)){
        const t=Math.max(0,Math.min(r.span,(q.x-r.a.x)*r.dx+(q.z-r.a.z)*r.dz));
        assert.ok(Math.hypot(q.x-r.a.x-r.dx*t,q.z-r.a.z-r.dz*t)>=.65);
        if(r.fromIndex!==null)assert.ok(![q.index,q.index+c.points.length].some(i=>i>=r.fromIndex&&i<=r.toIndex));
      }
    }
  }
});

test('S exit D, every starting grid row and the main straight share one tangent',()=>{
  const {D}=yeonggwangLandmarks(c),start=c.points[0],heading=Math.atan2(start.dx,start.dz);
  for(let i=D+1;i<c.points.length+25;i++){
    const p=c.points[i%c.points.length];
    assert.ok(Math.abs(p.x*start.dz-p.z*start.dx)<.002);
    assert.ok(Math.abs(Math.atan2(p.dx,p.dz)-heading)<.001);
    assert.equal(c.pavedApron.contains(p.x+p.dz*(c.width/2+2),p.z-p.dx*(c.width/2+2)),false);
  }
  for(const slot of c.gridSlots)assert.ok(Math.abs(slot.heading-heading)<.001);
  assert.ok(Math.abs((c.points.length-D)*c.length/c.points.length-65.6)<1.5);
});

test('Omega exit follows the reference lower arc and rounded B hook without folding the road',()=>{
  const {B}=yeonggwangLandmarks(c),sectorStart=Math.round(c.points.length/3);
  let minRadius=Infinity;
  for(let i=sectorStart;i<B;i++){
    const p=c.points[i-1],q=c.points[i+1];
    const angle=Math.atan2(q.dx*p.dz-q.dz*p.dx,q.dx*p.dx+q.dz*p.dz);
    minRadius=Math.min(minRadius,2*c.length/c.points.length/Math.max(1e-9,Math.abs(angle)));
  }
  assert.ok(minRadius>c.width/2+.5,'inside edge must not fold on itself');
  const arc=c.points.slice(sectorStart,B);
  assert.ok(arc.some(p=>p.dx>.9&&p.dz<-.01),'slight upward curl before the hook');
  assert.ok(arc.some(p=>p.dx<-.9&&p.dz>.01),'hook returns toward B');
  // The photographed B is to the left of the circular arc's centre.
  const ring=c.points.slice(170,sectorStart+1);
  const minX=Math.min(...ring.map(p=>p.x)),maxX=Math.max(...ring.map(p=>p.x));
  assert.ok(c.points[B].x<(minX+maxX)/2);
  assert.ok(c.length>860&&c.length<870);
  assert.equal(c.pitLane.limit,40);
});
