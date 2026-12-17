// The wall impulse acts on the velocity at the contact point, including yaw.
export function monacoWallImpact(hit,vx,vz,yawRate){
  const speed=Math.hypot(vx,vz);
  const normalSpeed=vx*hit.nx+vz*hit.nz;
  const arm=hit.contactZ*hit.nx-hit.contactX*hit.nz;
  const inward=Math.max(0,-normalSpeed);
  const closing=Math.max(0,-normalSpeed-arm*yawRate);
  const incidence=speed?Math.min(1,inward/speed):0;
  const bounce=Math.min(4.8,inward*.20*Math.max(0,(incidence-.12)/.88));
  const tangentGrip=1-Math.min(.66,.09+.40*incidence+.009*closing);
  const normalOut=bounce+Math.max(0,normalSpeed);
  const x=(vx-normalSpeed*hit.nx)*tangentGrip+normalOut*hit.nx;
  const z=(vz-normalSpeed*hit.nz)*tangentGrip+normalOut*hit.nz;
  const length=Math.hypot(x,z);
  const spin=Math.max(-2.3,Math.min(2.3,yawRate*.30+arm*closing*.24));
  return {x:length?x/length:0,z:length?z/length:0,speed:Math.min(length,speed),spin,inward:closing,
    time:closing>1?(incidence>.32?.48:.33):.12};
}

export function carryMonacoWallMotion(motion,dx,dz,dt){
  if(!motion?.time)return {dx,dz,spin:0,locked:false};
  const weight=Math.min(1,motion.time/.27);
  const travel=Math.hypot(dx,dz);
  const reboundTravel=Math.min(travel,motion.speed*dt);
  const spin=motion.spin*weight*dt;
  motion.time=Math.max(0,motion.time-dt);
  motion.spin*=Math.exp(-5.2*dt);
  return {
    dx:dx*(1-weight)+motion.x*reboundTravel*weight,
    dz:dz*(1-weight)+motion.z*reboundTravel*weight,
    spin,locked:weight===1,
  };
}
