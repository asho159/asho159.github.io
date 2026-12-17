const green=0x25ff58, red=0xff203c, purple=0xc040ff;
const blue=0x339cff, white=0xffffff, amber=0xffcd28;
const barColors=[green,red,purple];
const centerOrder=[7,6,8,5,9,4,10,3,11,2,12,1,13,0,14];
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
const flash=(time,hz)=>Math.floor(time*hz*2)%2===0;

export const FORMULA_SHIFT_SPEEDS=[21,33,44,56,67,78,89];

export function steeringWheelFrame(state,{pattern='linear',shiftRpm=12100,shiftRpmByGear={},limiter=13200,launchRpm=8500}={}){
  const {time,rpm,gear,pit,launch,shiftAge,drsReady,drsOpen}=state;
  const bar=Array(15).fill(0);
  let status1=drsOpen||drsReady&&flash(time,4)?green:0, status2=0, label=drsOpen?'DRS':'';
  const threshold=shiftRpmByGear[gear]??shiftRpm;
  const fill=(count,color)=>{
    for(let i=0;i<count;i++)bar[pattern==='center'?centerOrder[i]:i]=color??barColors[Math.floor(i/5)];
  };
  if(time<1.2){
    fill(Math.max(0,Math.round(15*(1-Math.abs(time/.6-1)))));
    status2=blue;
    label='IGNITION';
  }else if(pit){
    for(let i=0;i<15;i++)if((i<7)===flash(time,4))bar[i]=amber;
    label='PIT';
  }else if(launch){
    if(rpm<launchRpm-400)fill(clamp(Math.round(15*rpm/launchRpm),1,14),red);
    else if(rpm<=launchRpm+400)fill(15,green);
    else if(flash(time,8))fill(15,blue);
    status2=white;
    label='LAUNCH';
  }else if(shiftAge>=0&&shiftAge<.080){
    status1=status2=0;
  }else if(rpm>=limiter){
    if(flash(time,16))fill(15,red);
    label='LIMIT';
  }else if(rpm>=threshold){
    if(flash(time,8))fill(15,purple);
  }else fill(clamp(Math.floor((rpm-6400)/Math.max(1,threshold-6400)*16),0,15));
  return {bar,status1,status2,label};
}

// The drivetrain uses per-gear shift speeds. Map road speed within that gear
// to engine RPM, with clutch slip while launching from the grid.
export function formulaRPM(driver,launch,manual){
  if(driver.reversing)return 4200+driver.speed*400;
  const gear=driver.gear;
  const upper=FORMULA_SHIFT_SPEEDS[gear-1]??100;
  const lower=gear===1?0:FORMULA_SHIFT_SPEEDS[gear-2]-3;
  const fraction=clamp((driver.speed-lower)/(upper-lower),0,1.35);
  if(launch)return manual?(driver.input.gas?9300:6700):8500;
  return Math.round((gear===1?4400:8200)+(gear===1?8100:4300)*fraction);
}

// Adapted from the supplied SCUD SteeringWheelLED.js.
export class SteeringWheelLED {
  constructor(T,car,options={}){
    this.o=options;
    this.wheel=car.getObjectByName('SteeringWheel');
    const get=name=>{
      const mesh=car.getObjectByName(name);
      if(!mesh?.material)return null;
      mesh.material=mesh.material.clone();
      return mesh.material;
    };
    this.shift=Array.from({length:15},(_,i)=>get('ShiftLED_'+String(i+1).padStart(2,'0')));
    this.L=[1,2,3].map(i=>get('StatusLED_L'+i));
    this.R=[1,2,3].map(i=>get('StatusLED_R'+i));
    const display=car.getObjectByName('SteeringDisplay');
    if(display&&typeof document!=='undefined'){
      this.cv=document.createElement('canvas');
      this.cv.width=256;this.cv.height=128;
      this.ctx=this.cv.getContext('2d');
      this.tex=new T.CanvasTexture(this.cv);
      this.tex.colorSpace=T.SRGBColorSpace;
      display.geometry.computeBoundingBox();
      const {min,max}=display.geometry.boundingBox;
      this.panel=new T.Mesh(new T.PlaneGeometry((max.x-min.x)*.94,(max.y-min.y)*.90),new T.MeshBasicMaterial({map:this.tex}));
      this.panel.rotation.y=Math.PI;
      this.panel.position.set((min.x+max.x)/2,(min.y+max.y)/2,min.z-.0006);
      display.add(this.panel);
    }
    this.key='';
  }
  setSteer(angle){
    // The cockpit views the wheel along +Z, so its roll opposes the front axle yaw.
    if(this.wheel)this.wheel.rotation.z=clamp(-angle*2.35,-1.75,1.75);
  }
  _set(material,color){
    if(!material)return;
    material.color.setHex(color||0x181b22);
    material.emissive.setHex(color);
    material.emissiveIntensity=color?1.25:0;
  }
  update(state,showDisplay){
    const {bar,status1,status2,label}=steeringWheelFrame(state,this.o);
    bar.forEach((color,i)=>this._set(this.shift[i],color));
    for(const group of [this.L,this.R]){
      this._set(group[0],status1);this._set(group[1],status2);
    }
    if(this.ctx&&showDisplay)this._disp(state.gear,state.rpm,label);
  }
  _disp(g,rpm,msg){const k=`${g}|${Math.round(rpm/100)}|${msg}`;if(k===this.key)return;this.key=k;
    const c=this.ctx;c.fillStyle='#000';c.fillRect(0,0,256,128);c.textBaseline='middle';
    c.fillStyle='#fff';c.font='bold 84px monospace';c.textAlign='center';c.fillText(g===0?'N':g<0?'R':String(g),128,50);
    c.font='bold 22px monospace';c.textAlign='left';c.fillStyle='#0f4';c.fillText(String(Math.round(rpm)),8,112);
    c.textAlign='right';c.fillStyle=msg==='DRS'?'#0f4':'#fc0';c.fillText(msg,248,112);this.tex.needsUpdate=true;}
  dispose(){
    for(const material of [...this.shift,...this.L,...this.R])material?.dispose();
    this.panel?.geometry.dispose();
    this.panel?.material.dispose();
    this.tex?.dispose();
  }
}
