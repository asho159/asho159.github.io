import {R20,condition} from './hoosier-r20.js';
import {waterGrip} from './track-environment.js';
import {GRAVITY, WHEELBASE} from './vehicle.js';

const r20Optimum=(R20.minC+R20.maxC)/2;
const baseCompounds = {
  SOFT:   {color:0xed424e, grip:1.075,optimum:r20Optimum,heat:1.13, cooling:.98, wear:1.48, wetGrip:.56, drainage:23},
  MEDIUM: {color:0xf4c74b, grip:1,optimum:r20Optimum,heat:1, cooling:1,    wear:1,    wetGrip:.61, drainage:24},
  HARD:   {color:0xeceff2, grip:.94,optimum:r20Optimum,heat:.86, cooling:.91,  wear:.58,  wetGrip:.64, drainage:25},
  INTERMEDIATE:{color:0x56c769,grip:.955,optimum:r20Optimum,heat:1.10,cooling:1.07,wear:1.15,wetGrip:.85,drainage:34,dryWear:.48},
  WET:    {color:0x489fff, grip:.89,optimum:r20Optimum,heat:1.21, cooling:1.12, wear:1.3,  wetGrip:.98, drainage:43,dryWear:1},
};
export const FORMULA_COMPOUNDS={
  SOFT:{...baseCompounds.SOFT,grip:1.025,optimum:96,drainage:46},
  MEDIUM:{...baseCompounds.MEDIUM,optimum:91,drainage:48},
  HARD:{...baseCompounds.HARD,grip:.975,optimum:88,drainage:49},
  INTERMEDIATE:{color:0x56c769,grip:.982,optimum:78,heat:1.10,cooling:1.06,wear:1.16,wetGrip:.86,drainage:64,dryWear:.55},
  WET:{...baseCompounds.WET,grip:.91,optimum:69,drainage:78,wetGrip:.96},
};
export const FORMULA_TIRE_SETUP={mass:805,frontWeight:.46,cgHeight:.30,wheelbase:3.33,halfTrack:.854,formula:true};
export const COMPOUNDS=Object.fromEntries(Object.entries(baseCompounds).map(([key,spec])=>
  [key,{...spec,r20:true}]));
const AMBIENT=23;
const HALF_TRACK=.541;
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));

export function createTires(name,setup,roadTemperature,ambientTemperature=AMBIENT){
  const compounds=setup.formula?FORMULA_COMPOUNDS:COMPOUNDS;
  const compound=Object.hasOwn(compounds,name)?compounds[name]:compounds.MEDIUM;
  const road=roadTemperature??ambientTemperature;
  // SCUD starts on tires at ambient temperature, tempered by the road.
  const startTemperature=setup.formula
    ? compound.optimum*.78+(roadTemperature??compound.optimum)*.22
    : ambientTemperature+(road-ambientTemperature)*.20;
  // Order matches the model: rear L/R, front L/R.
  const wheels=Array.from({length:4},(_,i)=>({
    temperature:startTemperature,life:1,
    load:setup.mass*GRAVITY*(i<2?1-setup.frontWeight:setup.frontWeight)/2,
  }));
  if(!setup.formula)for(const w of wheels){
    w.initialC=w.airC=startTemperature;
    w.coldPSI=setup.coldPSI??R20.coldPSI;
    w.rotation=0;
    condition(w,compound,0);
  }
  return {compound,wheels,grip:wheels[0].mu??compound.grip,aquaplane:0};
}

export function temperatureStatus(temp,compound){
  if(compound.r20)return temp<R20.minC?'cold':temp<=R20.maxC?'ready':temp<=R20.maxC+10?'warm':'hot';
  if(temp<compound.optimum-14)return 'cold';
  if(temp<=compound.optimum+9)return 'ready';
  return temp<=compound.optimum+18?'warm':'hot';
}

export function updateTires(tires, setup, contact, dt){
  const {compound,wheels}=tires;
  const heatScale=setup.formula?1:R20.heatScale;
  const thermalResponse=setup.formula?1:R20.thermalResponse;
  const {
    speed,longitudinal,lateral,slip,projection,wetness=0,
    ambientTemperature=AMBIENT,roadTemperature=ambientTemperature+8,waterDepth=0,aeroLoad=0,wake=0,
  }=contact;
  const weight=setup.mass*GRAVITY*projection+aeroLoad;
  const front=clamp(setup.frontWeight-longitudinal*setup.cgHeight/((setup.wheelbase??WHEELBASE)*GRAVITY),.17,.83);
  const lateralTransfer=clamp(-lateral*setup.cgHeight/(2*(setup.halfTrack??HALF_TRACK)*GRAVITY),-.42,.42);
  const movement=clamp(speed/7,0,1);
  let grip=0;
  for(const [i,wheel] of wheels.entries()){
    const frontAxle=i>=2;
    const side=(i%2===0?-1:1);
    if(!tires.motion)wheel.load=weight*(frontAxle?front:1-front)*(.5+side*lateralTransfer);
    const loadRatio=wheel.load/(weight/4);
    // Drive torque is rear biased. Brake and corner loads are front biased.
    const longitudinalWork=longitudinal>=0
      ? longitudinal*(frontAxle?.26:1) : -longitudinal*(frontAxle?1:.67);
    const work=movement*(.1*longitudinalWork+.069*Math.abs(lateral)+.9*(tires.motion?wheel.scrub:slip));
    const thermalLoad=.48+.52*loadRatio;
    const rollingHeat=(setup.formula?.028:.055)*speed;
    const dryWet=(compound.dryWear??0)*(1-wetness);
    const heatIn=heatScale*compound.heat*(work*1.43+rollingHeat)*thermalLoad*(1+.62*dryWet);
    const airflow=(setup.formula?.00037:.00072)*speed*(frontAxle?1.05:.95);
    const excessHeat=Math.max(0,wheel.temperature-compound.optimum-6);
    const airCooling=(wheel.temperature-ambientTemperature)
      *compound.cooling*(.0085+airflow*(1-.24*wake)+.0010*excessHeat);
    const roadCooling=(wheel.temperature-roadTemperature)*(.003+.023*wetness)*movement;
    // In clean airflow a warm, lightly worked tire sheds tread heat on straights.
    const coasting=1-clamp(Math.abs(lateral)/5+Math.abs(longitudinal)/4,0,1);
    const straightCooling=setup.formula?0:coasting*speed*.0058*Math.max(0,wheel.temperature-compound.optimum+7);
    const rainCooling=setup.formula?0:wetness*.010*Math.max(0,wheel.temperature-ambientTemperature);
    // Integrate net heat gradually even when a tire is heavily loaded or sliding.
    const heatRate=clamp((heatIn-airCooling-roadCooling-straightCooling-rainCooling)*thermalResponse,-2.8,2.8);
    wheel.temperature=clamp(wheel.temperature+dt*heatRate,Math.min(ambientTemperature,roadTemperature),135);
    const hotWear=1+clamp((wheel.temperature-compound.optimum)/24,0,1.5);
    wheel.life=clamp(wheel.life-dt*movement*compound.wear*(setup.wearRate??1)*(setup.formula?.32:1)*hotWear*(1+2.1*dryWet)*(.000028+.00016*work*loadRatio),0,1);
    if(!setup.formula){
      condition(wheel,compound,dt);
      grip+=wheel.load/weight*wheel.mu;
      continue;
    }
    const heatLoss=clamp((Math.abs(wheel.temperature-compound.optimum)-9)/58,0,1)*.18;
    wheel.mu=compound.grip*(1-heatLoss-.15*(1-wheel.life));
    grip+=wheel.load/weight*(1-heatLoss-.15*(1-wheel.life))*clamp(1-.046*(loadRatio-1),.86,1.04);
  }
  const surface=waterGrip(compound,speed,wetness,waterDepth);
  for(const w of wheels)w.mu*=surface.grip;
  tires.aquaplane=surface.aquaplane;
  tires.grip=setup.formula?compound.grip*surface.grip*clamp(grip,.67,1.03):surface.grip*grip;
}
