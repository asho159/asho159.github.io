import {R20} from '../src/hoosier-r20.js';
import {COMPOUNDS} from '../src/tires.js';
import {coneField} from '../src/cones.js';
import {scudTopSpeedKph} from '../src/vehicle.js';
export function verify({points,cones,start},trace,kg,wall,onFailure){
  const reject=reason=>{onFailure?.(reason);return undefined;};
  if(!Array.isArray(trace)||trace.length<4000||trace.length%4||trace.length>144000)return reject('기록 길이 또는 형식 오류');
  const field=coneField(cones),limit=scudTopSpeedKph(kg)/3.6+.45,n=points.length;
  let index=0,sector=0,seconds=0,hits=0,x=trace[1],z=trace[2],prev=trace[3],window=0,length=0,lastSpeed;
  const origin=points[0];
  const grid=Math.hypot(x-start[0],z-start[2])<.65;
  if(!grid&&Math.hypot(x-origin.x,z-origin.z)>5.5)return reject('출발 위치 불일치');
  if(grid){lastSpeed=0;index=-6}
  else {
    // The crossing step closes the previous lap. Its successor supplies the
    // first sample of the flying lap, up to two fixed steps past the line.
    const forward=(x-origin.x)*origin.dx+(z-origin.z)*origin.dz;
    if(forward<-.45||forward>2*limit/60+.002)return reject('출발선 통과 위치 불일치');
  }
  let sx=x,sz=z,lastX,lastZ;
  for(let i=0;i<trace.length;i+=4){
    const dt=trace[i],nx=trace[i+1],nz=trace[i+2],h=trace[i+3];
    if(!(dt>0&&dt<=.016667)||!Number.isFinite(dt)||!Number.isFinite(nx)||!Number.isFinite(nz)||!Number.isFinite(h)||Math.abs(h)>10000)return reject('주행 데이터 형식 오류');
    const dx=nx-x,dz=nz-z,d=Math.hypot(dx,dz);
    if(d>limit*dt+.001||Math.abs(h-prev)>dt*4.5+.0001)return reject('속도 또는 회전 검증 실패');
    // In a drift the yaw rate no longer measures lateral acceleration.
    // Check changes in the world velocity vector independently of body yaw.
    window+=dt;length+=d;
    if(window>=.24){
      const speed=length/window;
      if(lastSpeed!=null&&speed>lastSpeed+window*11.6+.25)return reject('가속 검증 실패');
      const vx=(nx-sx)/window,vz=(nz-sz)/window;
      if(lastX!=null&&Math.hypot(vx-lastX,vz-lastZ)>window*9.81*R20.muy*COMPOUNDS.SOFT.grip+(speed<4?1:.35))return reject('차량 움직임 검증 실패');
      sx=nx;sz=nz;lastX=vx;lastZ=vz;lastSpeed=speed;length=window=0;
    }
    seconds+=dt;
    let best=Infinity,next=index;
    for(let j=index-2;j<=index+2;j++){
      const p=points[(j+n)%n],dist=(nx-p.x)**2+(nz-p.z)**2;
      if(dist<best){best=dist;next=j;}
    }
    if(best>5.65**2||next< -18||next>n+2)return reject('트랙 경로 검증 실패');
    index=next;
    hits+=field.touch(nx,nz,h,0);
    const gate=points[Math.round((sector+1)*n/3)%n];
    if((x-gate.x)*gate.dx+(z-gate.z)*gate.dz<0&&(nx-gate.x)*gate.dx+(nz-gate.z)*gate.dz>=0&&Math.abs(index-(sector+1)*n/3)<9){
      field.reset();sector++;
      if(sector===3&&i!==trace.length-4)return reject('완주 시점 불일치');
    }
    x=nx;z=nz;prev=h;
  }
  const raw=Math.round(seconds*1000);
  if(sector!==3)return reject('섹터 또는 결승선 누락');
  if(raw<37000||raw>wall+1800||raw>600000)return reject('랩타임 검증 실패');
  return {ms:raw+hits*5000,penalty:hits*5000};
}
