import {createTires,COMPOUNDS} from './tires.js?v=23';
import {driverSetup} from './vehicle.js';

export const SCUD_PIT_SECONDS=90;

export function stoppedInScudBox(box,x,z,heading,velocity){
  const dx=x-box.x,dz=z-box.z;
  const forward=Math.sin(heading)*box.dx+Math.cos(heading)*box.dz;
  return Math.abs(velocity)<.05&&forward>.93&&Math.abs(dx*box.dz-dz*box.dx)<.8
    &&Math.abs(dx*box.dx+dz*box.dz)<2.2;
}
export function serviceScudAtBox(car, climate, stoppedInBox){
  if(!stoppedInBox || car.servicedThisVisit)return false;
  const setup=driverSetup(car.driverKg===54?65:54);
  const compound=Object.hasOwn(COMPOUNDS,car.nextCompound)?car.nextCompound:car.compound;
  Object.assign(car,{setup,driverKg:setup.kg,mass:setup.mass,compound,
    tires:createTires(compound,setup,climate.track,climate.air),nextCompound:null,
    servicedThisVisit:true,pitStops:car.pitStops+1});
  return true;
}
export function scoredTime(car,drivingSeconds){
  return drivingSeconds+SCUD_PIT_SECONDS*car.pitStops;
}
