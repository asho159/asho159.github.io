export function wheelSpinAngle(travel, radius){
  return travel/radius;
}

// An asymmetric sidewall mark makes the angular motion readable even on slicks.
export function wheelRotationMark(T,inner,outer,angle=Math.PI*.48){
  return new T.RingGeometry(inner,outer,12,1,.24,angle);
}
