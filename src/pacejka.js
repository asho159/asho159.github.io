import {R20} from './hoosier-r20.js';
// Estimated, not measured. B,C,E for slip ratio and angle (rad), peak D=mu*Fz.
// Refit separately to flat-track sweeps before treating telemetry as real data.
export const estimates={
  scud:R20,
  formula:{x:[15,1.7,.28],y:[16,1.42,-.35],mux:2.05,muy:1.72,load:.062,
    radius:.36,inertia:1.65,bias:.595,reference:2050}
};
const clip=(n,a,b)=>Math.min(b,Math.max(a,n));
export function magic(s,[B,C,E]){
  const u=B*s;
  return Math.sin(C*Math.atan(u-E*(u-Math.atan(u))));
}
// Sample ascending branch once. Invert the wheel torque equilibrium, then
// relax toward it. Beyond the peak integrate excess torque as wheel spin.
function inverseTable(p){
  const table=new Float64Array(101);
  let k=0;
  for(let j=1;j<=100;j++){
    while(k<.35&&magic(k,p.x)<j*.009999)k+=.00005;
    const lo=magic(k-.00005,p.x),hi=magic(k,p.x);
    table[j]=k-.00005+.00005*(j*.009999-lo)/(hi-lo);
  }
  return table;
}
const tables=new WeakMap();
export function clearMotion(t){
  t.motion=null;
  for(const w of t.wheels)w.slipRatio=0;
}
export function solve(t,setup,v,steer,request,external,road,aero,projection,dt,assist=false){
  const p=setup.coefficients??(setup.formula?estimates.formula:estimates.scud);
  if(!tables.has(p))tables.set(p,inverseTable(p));
  const table=tables.get(p);
  const {mass,frontWeight:f,cgHeight:h}=setup,L=setup.wheelbase??1.53,b=setup.halfTrack??.541;
  const m=t.motion??={side:0,yaw:0,ax:0,ay:0};
  const inertia=setup.formula?mass*1.79:77/setup.yawResponse;
  const freeRadius=p.radius,wheelInertia=p.inertia;
  const normal=mass*9.81*projection+aero;
  const curve=Math.tan(steer)/L;
  const start=v,sub=dt/2;
  let turn=0,sideTravel=0,slide=0;
  for(let step=0;step<2;step++){
    const front=clip(f-mass*m.ax*h/(L*normal),.06,.94);
    const roll=clip(mass*m.ay*h/(2*b*normal),-.47,.47);
    const brake=v>0&&request<0;
    const bias=assist?front:p.bias;
    let fx=0,fy=0,moment=0;
    for(let i=0;i<4;i++){
      const w=t.wheels[i],sign=i%2?-1:1,x=sign*b,z=(i>=2?1-f:-f)*L;
      const load=w.load=normal*(i>=2?front:1-front)*(.5-sign*roll);
      const peak=load*road*(w.mu??t.grip)*clip((load/p.reference)**-p.load,.78,1.18);
      const angle=i>=2?Math.atan2(L*curve,1-curve*x):0;
      const c=Math.cos(angle),s=Math.sin(angle);
      const u=v-m.yaw*x,a=m.side+m.yaw*z;
      const vx=u*c+a*s,vy=a*c-u*s;
      const speed=Math.max(2.6,Math.abs(vx));
      const alpha=w.slipAngle=-Math.atan2(vy,speed);
      const lateral=magic(alpha,p.y);
      const torque=request*.5*(brake?(i>=2?bias:1-bias):i>=2?0:1);
      const limit=p.mux*peak;
      const ratio=clip(torque/limit,-1,1);
      const index=Math.abs(ratio)*100,j=Math.min(99,Math.floor(index));
      let target=Math.sign(ratio)*(table[j]+(index-j)*(table[j+1]-table[j]));
      const prev=w.slipRatio??0;
      const radius=setup.formula?freeRadius:freeRadius-load/(1000*w.stiffnessNmm);
      const rate=sub*radius**2/(wheelInertia*speed);
      if(assist)target*=Math.sqrt(Math.max(.14,1-lateral*lateral));
      let k=prev+(target-prev)*Math.min(1,rate*limit*p.x[0]*p.x[1]);
      if(!assist&&Math.abs(torque)>limit){
        const postPeak=prev*ratio>=Math.abs(target);
        const reacted=postPeak?magic(prev,p.x):ratio;
        k=prev+(postPeak?0:clip(target-prev,-rate*limit,rate*limit))+rate*(torque-limit*reacted);
      }else if(Math.abs(prev)>table[100]&&Math.abs(prev)>Math.abs(target)){
        k=prev+clip(target-prev,-rate*limit*.7,rate*limit*.7);
      }
      k=w.slipRatio=clip(k,brake?-Math.min(1,Math.max(0,vx)/speed):-1,3);
      w.omega=(vx+k*speed)/radius;
      if(!setup.formula){
        w.loadedRadius=radius;
        w.rotation=(w.rotation??0)+w.omega*sub;
      }
      // Combined slip: reduce cross-axis stiffness, then bound by friction ellipse.
      const X=magic(k,p.x)/Math.hypot(1,(p.crossX??4)*alpha),Y=lateral/Math.hypot(1,(p.crossY??4)*k);
      const scale=peak/Math.max(1,Math.hypot(X,Y));
      w.Fx=p.mux*scale*X;w.Fy=p.muy*scale*Y;
      const longitudinal=w.Fx*c-w.Fy*s,transverse=w.Fy*c+w.Fx*s;
      fx+=longitudinal;fy+=transverse;moment+=z*transverse-x*longitudinal;
      w.scrub=Math.min(1.5,Math.abs(k)+Math.abs(alpha));
      slide+=w.scrub/8;
    }
    const blend=v<=0?0:clip((Math.hypot(v,m.side)-1.8)/3,0,1),r=v*curve;
    const ax=fx/mass,ay=fy/mass;
    m.ax+=(ax-m.ax)*.18;m.ay+=(ay-m.ay)*.18;
    const yaw=m.yaw+sub*moment/inertia;
    const side=m.side+sub*(ay-v*m.yaw);
    m.yaw=r+(yaw-r)*blend;
    m.side=r*f*L+(side-r*f*L)*blend;
    // Midpoint body rotation avoids adding kinetic energy during a slide.
    const next=v+(ax+external/mass+blend*m.yaw*(m.side+.5*sub*(v*m.yaw-ay)))*sub;
    v=brake&&next<0?0:next;
    if(brake&&v===0)request=0;
    turn+=m.yaw*sub;sideTravel+=m.side*sub;
  }
  m.accel=(v-start)/dt;m.turn=turn;m.travel=sideTravel;m.slip=slide;
  return m;
}
