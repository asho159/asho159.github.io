import {clamp,wrap} from './gp-racing-line.js';

const ICE_MAX=600_000; // Calibrated for the SCUD Formula GP.
export const MGU_K_MAX=120_000;
export const ENERGY_CAPACITY=4_000_000;
export const LAP_DEPLOY_LIMIT=4_000_000;
export const LAP_RECOVERY_LIMIT=2_000_000;

// FIA 2025 detection/activation offsets mapped to the game's corner landmarks.
// The final metres of each zone are also gated by driver braking.
export const DRS_ZONES={
  track03:[
    {detect:2569-95,start:2569+170,end:3625},
    {detect:4938+20,start:12,end:611},
  ],
  track04:[
    {detect:918-240,start:1148+305,end:2250},
    {detect:6623-160,start:6686+30,end:201},
  ],
};

export function wakeStrength(gap,lateral,speed,aheadSpeed,carLength){
  const separation=Math.max(0,gap-carLength);
  if(gap<=0||separation>=115)return 0;
  const spread=1.45+separation*.026;
  const distanceFade=(1-separation/115)**1.55;
  return distanceFade*Math.exp(-1.9*(lateral/spread)**2)*
    clamp((Math.min(speed,aheadSpeed)-19)/55,0,1);
}

export function updateWake(driver,wake,dt){
  // The race model resolves both a rapid wake entry and a gradual exit.
  const response=wake>driver.draft?5:2.35;
  driver.draft+=(wake-driver.draft)*(1-Math.exp(-response*dt));
  driver.dirtyAir=driver.draft*.18;
}

export function inDRSZone(distance,zone,length){
  return wrap(distance-zone.start,length)<wrap(zone.end-zone.start,length);
}

export function drsDetectionAllowed(gap,completedDistance,length,weather,caution){
  return completedDistance>=length&&gap>=0&&gap<=1&&
    (weather==='clear'||weather==='cloudy')&&!caution;
}

export function aeroFor(speed,draft,wing,downforceLoss,dragScale=1){
  return {
    drag:.000265*dragScale*speed**2*(1-.34*draft)*(1-.27*wing)+.15,
    downforceLoss:1-(1-downforceLoss)*(1-.23*wing),
  };
}

export function createEnergy(){
  return {battery:ENERGY_CAPACITY*.80,lapUsed:0,lapRecovered:0,lap:0,power:0,overtake:false,
    readyAt:0,until:0,tireHeat:0,brakeHeat:0};
}

export function engineAcceleration(mass,speed,powerScale,gripReserve){
  const rollingTorque=11.6*(805/mass)*powerScale*clamp(1-speed/122,.22,1);
  return Math.min(rollingTorque,ICE_MAX*powerScale/(mass*Math.max(1,speed)))*gripReserve;
}

export function updateEnergy(energy,{time,distance,length,speed,mass,motor,drag,slope,requested,
    launch,boostPower,wake,dt}){
  const lap=Math.max(0,Math.floor(distance/length));
  if(lap>energy.lap){
    energy.lap=lap;
    energy.lapUsed=energy.lapRecovered=0;
  }
  const canMove=time>=launch&&speed>12;
  const braking=canMove&&requested<-1.4;
  // Approximate the transmission keeping the coupled crank in its operating band.
  const shaftSpeed=Math.min(12_000*Math.PI/30,12*speed);
  const torqueLimit=200*shaftSpeed*.95;
  const available=Math.max(0,Math.min(MGU_K_MAX,torqueLimit,
    energy.battery/dt,(LAP_DEPLOY_LIMIT-energy.lapUsed)/dt));
  const pedaling=canMove&&!braking&&requested>motor-drag-slope+.12;
  const normalPower=clamp((speed-23)*2200,0,36_000);
  const tractionPower=Math.max(0,((requested+drag+slope)-motor)*mass*speed);
  const delivered=pedaling?Math.min(available,tractionPower,boostPower||normalPower):0;
  const harvestRequest=braking?-requested*mass*speed*.23:
    canMove&&requested<.25&&requested>-.9&&speed>34?18_000:0;
  const recovered=Math.max(0,Math.min(MGU_K_MAX,torqueLimit,harvestRequest,
    (ENERGY_CAPACITY-energy.battery)/dt,(LAP_RECOVERY_LIMIT-energy.lapRecovered)/dt));
  energy.battery=clamp(energy.battery+(recovered-delivered)*dt,0,ENERGY_CAPACITY);
  energy.lapUsed+=delivered*dt;
  energy.lapRecovered+=recovered*dt;
  energy.power=delivered-recovered;
  const cooling=5+speed*.12;
  energy.brakeHeat=clamp(energy.brakeHeat+dt*(Math.max(0,-requested-2)*.72*(speed/55)-
    energy.brakeHeat*.013*cooling*(1-.55*wake)),0,100);
  energy.tireHeat=clamp(energy.tireHeat+dt*((Math.abs(requested)*.09+speed*.012)-
    energy.tireHeat*.014*cooling*(1-.46*wake)),0,100);
  // During braking the recovery replaces friction braking. On lift it adds drag.
  return (delivered-(braking?0:recovered))/(mass*Math.max(12,speed));
}

export function selectBoost(energy,{time,straight,speed,opportunity,contact,management,passing,aggression,drs=false}){
  const reserve=drs?260_000:450_000+management*620_000;
  const usable=Math.min(energy.battery-reserve,LAP_DEPLOY_LIMIT-energy.lapUsed);
  const feasible=opportunity&&contact<=time&&speed>25&&straight>speed*(drs?.55:.85)+30&&usable>80_000;
  if(energy.overtake&&(!feasible||time>=energy.until)){
    energy.overtake=false;
    energy.readyAt=time+1.3+management*2;
  }
  if(!energy.overtake&&feasible&&(time>=energy.readyAt||drs)&&straight>speed*(drs?.72:1.75-management*.5)+40){
    energy.overtake=true;
    energy.until=time+2.4+1.75*passing+1.25*aggression;
  }
  return energy.overtake?Math.min(MGU_K_MAX,usable/.85):0;
}
