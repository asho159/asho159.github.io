const G=9.81;
const BASE_TORQUE_ACCEL=42;

export function brakeCapacity(speed,grip,{mass=805,downforce=.0034*speed**2,combined=1,heat=0,brakeScale=1}={}){
  const torque=BASE_TORQUE_ACCEL*1.30*805/mass*brakeScale;
  const normalLoad=G+downforce;
  const loadTransfer=0.30*Math.min(torque,2.05*grip*normalLoad)/(3.33*G);
  const frontShare=Math.min(.88,.46+loadTransfer);
  const tireLimit=2.05*grip*normalLoad*(1-.13*Math.abs(2*frontShare-1));
  const fade=Math.min(.30,Math.max(0,heat-24)*.004);
  return Math.min(torque,tireLimit)*combined*(1-fade);
}
