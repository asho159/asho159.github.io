// SCUD GCS-30: touch-wheel assisted bicycle-model steering.
// With +Z forward, a positive Three.js yaw turns toward the driver's left.
export const WHEELBASE = 1.53;
export const MAX_SPEED_KPH = 76;
export const MAX_SPEED = MAX_SPEED_KPH / 3.6;
export const MASS_KG = 165;
export const DEFAULT_DRIVER_KG = 65;
export const MIN_DRIVER_KG = 45;
export const MAX_DRIVER_KG = 110;

export function driverSetup(value = DEFAULT_DRIVER_KG) {
  const kg = Math.max(MIN_DRIVER_KG, Math.min(MAX_DRIVER_KG,
    Number.isFinite(value) ? Math.round(value) : DEFAULT_DRIVER_KG));
  const mass = MASS_KG + kg;
  // Approximate the seated driver's position relative to the bare chassis CG.
  const seatOffset = -.18;
  const frontWeight = .49 + kg * seatOffset / (mass * WHEELBASE);
  const cgHeight = (MASS_KG * .29 + kg * .49) / mass;
  const yawInertia = MASS_KG * .64 ** 2 + kg * .25 ** 2 + MASS_KG * kg / mass * seatOffset ** 2;
  return {kg, mass, frontWeight, cgHeight, yawResponse:77 / yawInertia};
}
export const GRAVITY = 9.81;
const ROLLING_COEFFICIENT = .57 / GRAVITY;
const AERO_FORCE_COEFFICIENT = .792; // N per (m/s)²
const FLAT_DRIVE_FORCE = MASS_KG * GRAVITY * ROLLING_COEFFICIENT
  + AERO_FORCE_COEFFICIENT * MAX_SPEED ** 2;

// Estimate flat-road top speed with equal steady tractive force at both
// driver weights. This changes rolling resistance, not motor power ratings.
export function scudTopSpeedKph(driverKg=DEFAULT_DRIVER_KG, referenceKph=MAX_SPEED_KPH) {
  const {kg}=driverSetup(driverKg);
  const rollingDifference=(DEFAULT_DRIVER_KG-kg)*GRAVITY*ROLLING_COEFFICIENT;
  return 3.6*Math.sqrt(Math.max(0,(referenceKph/3.6)**2+rollingDifference/AERO_FORCE_COEFFICIENT));
}

export function resistanceForce(speed, groundProjection, offroad, mass = MASS_KG) {
  const rolling = mass * GRAVITY * ROLLING_COEFFICIENT * groundProjection;
  const verge = offroad ? mass * (2.35 + Math.max(0, speed - 8) * .68) : 0;
  return rolling + AERO_FORCE_COEFFICIENT * speed ** 2 + verge;
}

// GP mode uses a boosted motor map with the same mass and road loads.
export const GP_MAX_SPEED = 240 / 3.6;
const GP_FLAT_DRIVE_FORCE = resistanceForce(GP_MAX_SPEED, 1, false);

// Approximate the extra dry-asphalt grip from aerodynamic load in GP mode.
export function grandPrixAeroLoad(speed) {
  return Math.min(1.25, (speed / GP_MAX_SPEED) ** 2);
}

export function driveForce(velocity, grandPrix = false, speedKph = MAX_SPEED_KPH) {
  const speed = Math.max(0, velocity);
  if (grandPrix) {
    if (speed > GP_MAX_SPEED) return GP_FLAT_DRIVE_FORCE * GP_MAX_SPEED / speed;
    const tractionLimited = resistanceForce(speed, 1, false) + MASS_KG * 9.5;
    const motorEnvelope = GP_FLAT_DRIVE_FORCE + MASS_KG * .38 * (GP_MAX_SPEED - speed);
    return Math.min(tractionLimited, motorEnvelope);
  }
  const cruiseSpeed = speedKph / 3.6;
  const cruiseForce = speedKph === MAX_SPEED_KPH ? FLAT_DRIVE_FORCE : resistanceForce(cruiseSpeed, 1, false);
  const motorLimit = Math.max(7.6, cruiseForce / MASS_KG + .059 * cruiseSpeed + .3);
  const available = MASS_KG * Math.max(0, motorLimit - .059 * speed);
  // Motor force balances flat-road drag at the target speed. Above it,
  // mechanical power stays finite, leaving gravity free to add speed.
  const envelope = speed > cruiseSpeed
    ? cruiseForce * cruiseSpeed / speed
    : cruiseForce + MASS_KG * (cruiseSpeed - speed) * 1.16;
  return Math.min(available, envelope);
}

const MECHANICAL_LOCK = 0.588; // about ±34 degrees at parking speed

export function stepSteering(current, input, velocity, surfaceGrip, dt, grandPrix = false, yawResponse = 1) {
  const speed = Math.abs(velocity);
  const normalized = Math.max(-1, Math.min(1, Number(input) || 0));
  const command = 0.25 * normalized + 0.75 * Math.pow(normalized, 3);
  const blendStart = grandPrix ? 22 : 13;
  const blendRange = grandPrix ? 18 : 10;
  const t = Math.max(0, Math.min(1, (speed - blendStart) / blendRange));
  const highSpeed = t*t*(3-2*t);
  const gripAngle = Math.atan(WHEELBASE * surfaceGrip / Math.max(1, speed ** 2));
  const lock = MECHANICAL_LOCK + (Math.min(MECHANICAL_LOCK, gripAngle) - MECHANICAL_LOCK) * highSpeed;
  const target = -command * lock;
  const reversing = current * target < 0;
  const releasing = normalized === 0;
  const response = (20 + 29 * highSpeed + (reversing ? 11 : releasing ? 7 : 0)) * yawResponse;
  const maxRate = (5.4 - 2.4 * highSpeed + (reversing || releasing ? 2 : 0)) * yawResponse;
  const desiredChange = (target - current) * (1 - Math.exp(-response * dt));
  const limitedChange = Math.max(-maxRate * dt, Math.min(maxRate * dt, desiredChange));
  return Math.max(-MECHANICAL_LOCK, Math.min(MECHANICAL_LOCK, current + limitedChange));
}

// Ackermann front-axle angles for the existing independent wheel pivots.
export function wheelSteering(centerAngle, wheelX) {
  const curvature = Math.tan(centerAngle) / WHEELBASE;
  return Math.atan2(WHEELBASE * curvature, 1 - curvature * wheelX);
}
