import {clamp} from './gp-racing-line.js';

export const GP_GRAPHICS=[
  {dpr:.85,trees:.53,spray:0,shadows:false},
  {dpr:1.15,trees:.82,spray:4,shadows:false},
  {dpr:1.45,trees:1,spray:8,shadows:true},
  {dpr:1.85,trees:1.30,spray:16,shadows:true},
];

export function createCockpitWheel(T){
  const wheel=new T.Group();
  const carbon=new T.MeshStandardMaterial({color:0x16181a,roughness:.47});
  const screen=new T.MeshBasicMaterial({color:0x123d47});
  const button=new T.MeshBasicMaterial({color:0xc48c32});
  const shape=new T.Shape();
  shape.moveTo(-.13,-.057);shape.lineTo(.13,-.057);shape.lineTo(.137,.034);
  shape.lineTo(.092,.062);shape.lineTo(-.092,.062);shape.lineTo(-.137,.034);shape.closePath();
  wheel.add(new T.Mesh(new T.ExtrudeGeometry(shape,{depth:.025,bevelEnabled:false}),carbon));
  const display=new T.Mesh(new T.PlaneGeometry(.083,.037),screen);
  display.rotation.y=Math.PI;display.position.set(0,.023,-.001);wheel.add(display);
  for(const x of [-.095,.095]){
    const grip=new T.Mesh(new T.CapsuleGeometry(.022,.082,3,6),carbon);
    grip.position.set(x*1.29,-.009,.006);wheel.add(grip);
    const dial=new T.Mesh(new T.CircleGeometry(.009,8),button);
    dial.rotation.y=Math.PI;dial.position.set(x,.02,-.001);wheel.add(dial);
  }
  wheel.position.set(0,.679,.247);
  wheel.rotation.x=-.41;
  return wheel;
}

export function suspensionPose(sim,driver,distance,offset){
  const front=sim.sample(distance+1.65),rear=sim.sample(distance-1.65);
  const left=sim.line.curb(distance+1.65,offset+.85)+sim.line.curb(distance-1.65,offset+.85);
  const right=sim.line.curb(distance+1.65,offset-.85)+sim.line.curb(distance-1.65,offset-.85);
  const vibration=(left+right)*Math.sin(driver.travel*6.8)*.061;
  const pitch=-Math.atan2(front.y-rear.y,3.3)-clamp(driver.accel*.0009,-.018,.018);
  const roll=-sim.line.bank(distance)-clamp(driver.speed**2*Math.tan(driver.steer)*.000048,-.024,.024)+(left-right)*.19;
  return {pitch,roll,lift:(left+right)*.19+vibration,vibration};
}
