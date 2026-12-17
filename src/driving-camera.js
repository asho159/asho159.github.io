const modes=['orbit','tcam','onboard'];
const labels={orbit:'ORBIT',tcam:'T-CAM',onboard:'온보드'};
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export const DRIVING_ORBIT={yaw:Math.PI,pitch:.238,radius:8.1};
export const nextDrivingCamera=mode=>modes[(modes.indexOf(mode)+1)%modes.length];
export const isDrivingCamera=mode=>modes.includes(mode);
export const onboardFov=(mode,aspect)=>aspect<1?79:mode==='tcam'?69:68;

export function labelDrivingCamera(button,mode){
  const label='시점 · '+labels[mode];
  button.textContent=label;
  button.setAttribute('aria-label',label+' · 다음 시점 '+labels[nextDrivingCamera(mode)]);
}

export function adjustOrbit(view,dx,dy,zoom=1){
  view.yaw=(view.yaw-dx*.008)%(2*Math.PI);
  view.pitch=clamp(view.pitch+dy*.006,.06,1.49);
  view.radius=clamp(view.radius*zoom,4.1,18);
}

export function placeOrbit(camera,focus,heading,view,aspect,scale=1){
  const azimuth=heading+view.yaw;
  const radius=view.radius*Math.max(1,.80/aspect)*scale;
  const reach=Math.cos(view.pitch)*radius;
  camera.position.set(focus.x+Math.sin(azimuth)*reach,
    focus.y+radius*Math.sin(view.pitch),focus.z+Math.cos(azimuth)*reach);
  return reach;
}

export function dragOnboardView(view,dx,dy){
  view.yaw=clamp(view.yaw-dx*.0048,-Math.PI*.39,Math.PI*.39);
  view.pitch=clamp(view.pitch-dy*.0044,-Math.PI*.17,Math.PI*.21);
}

export function applyOnboardView(camera,view){
  camera.rotateOnWorldAxis(camera.up,view.yaw);
  camera.rotateX(view.pitch);
}
