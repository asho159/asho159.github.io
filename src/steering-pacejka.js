import {WHEELBASE} from './vehicle.js';
// Optional steering aid for the Pacejka solver (inactive in the legacy driving model).
const MECHANICAL_LOCK = 0.588; // about ±34 degrees at parking speed

export const STEERING_ASSIST = Object.freeze({OFF:0, LOW:.33, MEDIUM:.67, HIGH:1});
const clampSteer = (value, limit) => Math.max(-limit, Math.min(limit, value));

export function stepSteering(current, input, velocity, surfaceGrip, dt, grandPrix = false, yawResponse = 1, assist = 'MEDIUM', motion = null, frontWeight = .45) {
  const speed = Math.abs(velocity);
  const normalized = clampSteer(Number(input) || 0, 1);
  const strength = STEERING_ASSIST[assist] ?? STEERING_ASSIST.MEDIUM;
  const blendStart = grandPrix ? 16 : 9;
  const blendRange = grandPrix ? 25 : 8;
  const t = Math.max(0, Math.min(1, (speed - blendStart) / blendRange));
  const highSpeed = t*t*(3-2*t);
  // Retain full parking lock and soften small commands progressively at speed.
  const linear = .25 - highSpeed * (.10 + .07 * strength);
  const command = linear * normalized + (1-linear) * normalized ** 3;
  const gripAngle = Math.atan(WHEELBASE * Math.max(0, surfaceGrip) / Math.max(1, speed ** 2));
  const gripLock = Math.max(.008, Math.min(MECHANICAL_LOCK, gripAngle));
  const lock = 1 / ((1-highSpeed)/MECHANICAL_LOCK + highSpeed/gripLock);
  let target = -command * lock;
  // Rear contact-patch sideslip must oppose the yaw before correcting oversteer.
  // Limit correction and fade in with speed, excess yaw and rear slip.
  if (strength && motion && velocity > 9 && Number.isFinite(motion.yaw) && Number.isFinite(motion.side)) {
    const rearSlip = Math.atan2(motion.side - motion.yaw * frontWeight * WHEELBASE, velocity);
    const commandedYaw = velocity * Math.tan(target) / WHEELBASE;
    const excessYaw = Math.sign(motion.yaw) * (motion.yaw - commandedYaw);
    if (rearSlip * motion.yaw < 0 && excessYaw > .14) {
      const correction = clampSteer(rearSlip * .48, .09) * strength;
      const activation = Math.min(1, Math.max(0, (Math.abs(rearSlip)-.085)/.15), (excessYaw-.14)/.45, (velocity-9)/4);
      target = clampSteer(target + correction * activation, lock);
    }
  }
  const releasing = normalized === 0;
  const response = (18 - (7 + 3 * strength) * highSpeed + (releasing ? 3 : 0)) * yawResponse;
  const maxRate = (4.8 - (3.1 + .45 * strength) * highSpeed) * yawResponse;
  const desiredChange = (target - current) * (1 - Math.exp(-response * dt));
  const next = clampSteer(current + clampSteer(desiredChange, maxRate * dt), MECHANICAL_LOCK);
  return releasing && target === 0 && Math.abs(next) < .0001 ? 0 : next;
}

