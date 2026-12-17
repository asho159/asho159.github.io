// SCUD only. Hoosier 16.0×7.5-10 R20 estimates, not a measured tire fit.
// x/y = [B,C,E]. D = mux/muy * Fz at reference conditions.
// Input units: slip ratio as a fraction, slip angle in rad, load in N.
export const R20={
  diameterMM:411.48,massKg:3.63,coldPSI:12,reference:550,stiffnessNmm:120,
  x:[12,1.65,.10],y:[12,1.40,-.50],mux:1.65,muy:1.70,
  minC:60,maxC:80,
  // Calibration assumptions for the wheel assembly and operating conditions.
  load:.085,bias:.69,rimInertia:.052,tireInertiaFactor:.78,
  pressureStiffness:.55,pressureLoss:.008,airResponseSeconds:65,
  heatFalloff:.0045,wearLoss:.15,heatScale:.64,thermalResponse:.40,
  crossX:4,crossY:4,
  get radius(){return this.diameterMM/2000},
  // Tire mass is already included in chassis mass. Add rotation only.
  get inertia(){return this.rimInertia+this.tireInertiaFactor*this.massKg*this.radius**2}
};
export function condition(w,compound,dt){
  // Constant-volume air, gauge pressure converted to absolute PSI.
  const atm=14.696;
  w.airC+=(w.temperature-w.airC)*dt/(R20.airResponseSeconds+dt);
  w.pressurePSI=(atm+w.coldPSI)*(273.15+w.airC)/(273.15+w.initialC)-atm;
  const error=w.pressurePSI-R20.coldPSI;
  w.stiffnessNmm=R20.stiffnessNmm*Math.max(.5,1+R20.pressureStiffness*error/R20.coldPSI);
  const outside=Math.max(R20.minC-w.temperature,w.temperature-R20.maxC,0);
  w.mu=compound.grip*(1-Math.min(.32,R20.heatFalloff*outside))*
    (1-R20.wearLoss*(1-w.life))*(1-Math.min(.25,R20.pressureLoss*error**2));
}
