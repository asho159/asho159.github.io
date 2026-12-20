import * as T from './three.module.js';
import {decoratePit} from './pit-scenery.js';

export function arrivalProgress(seconds) {
  const t=Math.max(0,Math.min(1,seconds/3.4));
  return 1-Math.pow(1-t,3);
}

// Presentation only: never advances race physics or changes the saved car setup.
export function createPitArrival(scene,car,camera) {
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const pit=new T.Group();pit.name='SCUD arrival pit';pit.visible=false;
  scene.add(pit);
  const materials=[];
  function box(w,h,d,x,y,z,color,glow=false){
    const material=glow?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,roughness:.72});
    materials.push(material);
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),material);
    mesh.position.set(x,y,z);mesh.receiveShadow=!glow;pit.add(mesh);return mesh;
  }
  const garage=decoratePit(pit);garage.setDoor(1);
  const tvCanvas=document.createElement('canvas');tvCanvas.width=1024;tvCanvas.height=576;
  const tvContext=tvCanvas.getContext('2d'),tvTexture=new T.CanvasTexture(tvCanvas);tvTexture.colorSpace=T.SRGBColorSpace;
  // Large lounge TV: angled slightly toward the car so the driver can see it
  // after a small head/camera turn.  The old chair and detached viewing pose
  // made the rider appear outside the car in the garage presentation.
  const tvWidth=2.45,tvHeight=tvWidth*9/16,tvX=-2.7,tvY=.70+tvHeight/2,tvZ=-.25,tvYaw=Math.PI/2-.20;
  const tv=new T.Mesh(new T.PlaneGeometry(tvWidth,tvHeight),new T.MeshBasicMaterial({map:tvTexture,toneMapped:false}));
  tv.position.set(tvX,tvY,tvZ);tv.rotation.y=tvYaw;pit.add(tv);
  const tvFrame=box(tvWidth+.12,tvHeight+.12,.10,tvX-.06*Math.sin(tvYaw),tvY,tvZ-.06*Math.cos(tvYaw),0x101217);tvFrame.rotation.y=tvYaw;
  const tableTop=box(2.85,.12,1.12,tvX-.02,.48,tvZ,0x25282e);tableTop.rotation.y=tvYaw;
  for(const offset of [-1.1,1.1]){
    const x=tvX-.02+offset*Math.cos(tvYaw),z=tvZ-offset*Math.sin(tvYaw);
    for(const depth of [-.43,.43]){
      const leg=box(.07,.42,.07,x+depth*Math.sin(tvYaw),.24,z+depth*Math.cos(tvYaw),0x171a1e);
      leg.rotation.y=tvYaw;
    }
    const foot=box(.07,.06,.93,x,.055,z,0x171a1e);
    foot.rotation.y=tvYaw;
  }
  for(const offset of [-.82,.82]){
    const x=tvX+offset*Math.cos(tvYaw),z=tvZ-offset*Math.sin(tvYaw);
    const stand=box(.08,.16,.08,x,.62,z,0x171a1e);stand.rotation.y=tvYaw;
    const foot=box(.32,.035,.60,x,.5575,z,0x171a1e);foot.rotation.y=tvYaw;
  }
  const video=document.createElement('video');video.muted=true;video.loop=true;video.playsInline=true;
  video.src='/garage-video.mp4';video.preload='none';
  const soundtrack=new Audio('/garage-audio.mp3');soundtrack.preload='metadata';soundtrack.volume=.4;soundtrack.muted=true;
  const muteButton=document.getElementById('tv-mute');
  function syncVolume(){muteButton.textContent=soundtrack.muted?'TV 소리 켜기':'TV 음소거';muteButton.setAttribute('aria-pressed',String(soundtrack.muted));}
  function playSound(){video.muted=soundtrack.muted;video.volume=soundtrack.volume;video.play().catch(()=>{});}
  muteButton.onclick=()=>{soundtrack.muted=!soundtrack.muted;syncVolume();playSound();};
  document.getElementById('tv-volume').oninput=e=>{soundtrack.volume=Number(e.target.value)/100;soundtrack.muted=soundtrack.volume===0;syncVolume();playSound();};
  video.addEventListener('pause',()=>soundtrack.pause());
  video.addEventListener('waiting',()=>soundtrack.pause());
  video.addEventListener('playing',()=>{video.muted=soundtrack.muted;video.volume=soundtrack.volume;});
  video.addEventListener('timeupdate',()=>{if(!soundtrack.muted&&Math.abs(soundtrack.currentTime-video.currentTime)>.3)soundtrack.currentTime=video.currentTime;});
  function updateTV(){
    if(pit.visible&&video.paused)video.play().catch(()=>{});
    tvContext.fillStyle='#111c29';tvContext.fillRect(0,0,1024,576);
    if(video.readyState>=2)tvContext.drawImage(video,0,0,1024,576);
    tvTexture.needsUpdate=true;
  }
  // Compact hydraulic lift for the service animation.
  const lift=new T.Group();lift.name='SCUD hydraulic lift';lift.visible=false;scene.add(lift);
  const liftMat=new T.MeshStandardMaterial({color:0x687783,metalness:.7,roughness:.35});
  // The platform must sit below the chassis, between the four wheels.
  const liftTop=new T.Mesh(new T.BoxGeometry(.46,.05,1.05),liftMat);
  liftTop.position.set(0,.065,0);liftTop.castShadow=true;lift.add(liftTop);
  const piston=new T.Mesh(new T.CylinderGeometry(.10,.14,1,16),liftMat);
  piston.position.y=.03;piston.scale.y=.04;lift.add(piston);
  const serviceCrew=new T.Group();serviceCrew.name='SCUD pit stop crew';serviceCrew.visible=false;scene.add(serviceCrew);
  // Articulated pit crew with helmets, visors, suits, boots and wheel-gun operators.
  const crew=[];
  const suitMat=new T.MeshStandardMaterial({color:0x181b21,roughness:.88});
  const redMat=new T.MeshStandardMaterial({color:0xbd2938,roughness:.77});
  const darkMat=new T.MeshStandardMaterial({color:0x0a0d12,roughness:.62});
  const whiteMat=new T.MeshStandardMaterial({color:0xc4cbd1,roughness:.4});
  const visorMat=new T.MeshStandardMaterial({color:0x131a22,metalness:.42,roughness:.2});
  function part(parent,geometry,material,x,y,z){
    const mesh=new T.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.castShadow=true;parent.add(mesh);return mesh;
  }
  for(const x of [-2.35,-1.55,1.55,2.35]){
    const person=new T.Group();person.position.set(x,.02,-1.1+Math.abs(x)*.18);
    person.rotation.y=x<0?-.65:.65;
    const torso=part(person,new T.CylinderGeometry(.17,.125,.42,12),suitMat,0,.59,0);
    torso.scale.z=.8;
    part(person,new T.BoxGeometry(.035,.34,.025),redMat,-.135,.59,.055);
    part(person,new T.BoxGeometry(.035,.34,.025),redMat,.135,.59,.055);
    part(person,new T.BoxGeometry(.17,.055,.04),whiteMat,0,.68,.105);
    part(person,new T.BoxGeometry(.014,.27,.015),whiteMat,0,.54,.11);
    part(person,new T.BoxGeometry(.28,.05,.20),darkMat,0,.43,0);
    const helmet=part(person,new T.SphereGeometry(.133,20,16),darkMat,0,.92,0);
    helmet.scale.set(.90,1.07,1);
    const face=part(person,new T.SphereGeometry(.105,18,10),visorMat,0,.93,.085);face.scale.set(1,.43,.42);
    part(person,new T.BoxGeometry(.16,.04,.038),darkMat,0,.86,.12);
    part(person,new T.BoxGeometry(.11,.015,.022),redMat,0,.995,.104);
    person.userData.legs=[];person.userData.arms=[];
    for(const side of [-1,1]){
      const leg=new T.Group();leg.position.set(side*.09,.4,0);
      part(leg,new T.CapsuleGeometry(.055,.09,4,8),suitMat,0,-.10,0);
      part(leg,new T.BoxGeometry(.025,.16,.025),redMat,side*.04,-.10,.04);
      const knee=new T.Group();knee.position.y=-.20;leg.add(knee);
      part(knee,new T.CapsuleGeometry(.05,.09,4,8),suitMat,0,-.09,0);
      part(knee,new T.BoxGeometry(.11,.07,.18),darkMat,0,-.17,.035);
      person.userData.legs.push({hip:leg,knee});
      person.add(leg);
      const arm=new T.Group();arm.position.set(side*.19,.72,0);
      part(arm,new T.CapsuleGeometry(.045,.10,4,8),suitMat,0,-.09,0);
      part(arm,new T.BoxGeometry(.03,.14,.035),redMat,side*.02,-.09,.025);
      const elbow=new T.Group();elbow.position.y=-.18;arm.add(elbow);
      part(elbow,new T.CapsuleGeometry(.04,.09,4,8),suitMat,0,-.09,0);
      part(elbow,new T.BoxGeometry(.065,.065,.075),darkMat,0,-.18,0);
      person.userData.arms.push({shoulder:arm,elbow});
      person.add(arm);
      if(side===1)person.userData.arm=arm;
    }
    const gun=part(person.userData.arms[1].elbow,new T.BoxGeometry(.08,.075,.18),darkMat,0,-.18,.07);
    part(gun,new T.CylinderGeometry(.02,.02,.10,8),whiteMat,0,0,.12).rotation.x=Math.PI/2;
    const carriedCover=new T.Group();carriedCover.position.set(0,.53,.25);carriedCover.visible=false;
    const carriedCloth=part(carriedCover,new T.CylinderGeometry(.22,.22,.18,24),darkMat,0,0,0);
    carriedCloth.rotation.z=Math.PI/2;
    const carriedSeam=part(carriedCover,new T.TorusGeometry(.21,.008,6,24),redMat,.094,0,0);
    carriedSeam.rotation.y=Math.PI/2;
    person.add(carriedCover);
    person.userData={...person.userData,gun,carriedCover,phase:crew.length*.85,baseX:x};
    serviceCrew.add(person);crew.push(person);
  }
  // Physical replacement tyres, staged beside each mechanic and moved to the
  // four wheel hubs. The real wheel meshes are hidden only during the swap.
  const serviceTyres=[];
  const inspectionCovers=[];
  const coverFabric=new T.MeshStandardMaterial({color:0x111317,roughness:.98});
  const coverTrim=new T.MeshStandardMaterial({color:0xbc263b,roughness:.72});
  const brakeMat=new T.MeshStandardMaterial({color:0x555b60,metalness:.82,roughness:.32});
  const softMat=new T.MeshStandardMaterial({color:0xf2d426,roughness:.52});
  car.updateMatrixWorld(true);
  for(const wheel of car.userData.wheelSpins||[]){
    const cover=new T.Group();cover.name='Inspection tyre cover';
    const cloth=part(cover,new T.CylinderGeometry(.224,.224,.2,32),coverFabric,0,0,0);
    cloth.rotation.z=Math.PI/2;
    for(const sideX of [-.103,.103]){
      const seam=part(cover,new T.TorusGeometry(.212,.008,6,32),coverTrim,sideX,0,0);
      seam.rotation.y=Math.PI/2;
    }
    cover.visible=false;wheel.add(cover);inspectionCovers.push(cover);
    const hub=car.worldToLocal(wheel.getWorldPosition(new T.Vector3()));
    const side=Math.sign(hub.x)||1;
    const tyre=(accent)=>{
      const group=new T.Group();
      const rubber=part(group,new T.CylinderGeometry(.218,.218,.18,28),darkMat,0,0,0);
      rubber.rotation.z=Math.PI/2;
      const rim=part(group,new T.CylinderGeometry(.105,.105,.185,20),whiteMat,0,0,0);
      rim.rotation.z=Math.PI/2;
      const stripe=part(group,new T.TorusGeometry(.205,.009,6,28),accent,side*.094,0,0);
      stripe.rotation.y=Math.PI/2;
      serviceCrew.add(group);group.visible=false;
      return group;
    };
    const brake=new T.Group();
    const disc=part(brake,new T.CylinderGeometry(.13,.13,.035,24),brakeMat,0,0,0);disc.rotation.z=Math.PI/2;
    part(brake,new T.BoxGeometry(.047,.075,.052),redMat,side*.03,.11,0);
    brake.position.copy(hub);brake.visible=false;serviceCrew.add(brake);
    serviceTyres.push({wheel,hub,side,old:tyre(whiteMat),fresh:tyre(softMat),brake});
  }
  const signalCanvas=document.createElement('canvas');signalCanvas.width=256;signalCanvas.height=256;
  const signalTexture=new T.CanvasTexture(signalCanvas);
  const signal=new T.Group();signal.position.set(0,0,-2.2);serviceCrew.add(signal);
  part(signal,new T.CylinderGeometry(.018,.018,1.5,8),darkMat,0,1.25,0);
  const signalFace=part(signal,new T.PlaneGeometry(.55,.4),new T.MeshBasicMaterial({map:signalTexture,side:T.DoubleSide}),0,2,0);
  signalFace.rotation.y=Math.PI;
  const sparks=Array.from({length:16},()=>{
    const mesh=part(serviceCrew,new T.SphereGeometry(.012,5,4),new T.MeshBasicMaterial({color:0xffb62d,transparent:true}),0,0,0);
    mesh.visible=false;return mesh;
  });
  for(const x of [-2.1,2.1]){
    box(.055,.008,22,x,.002,-6,0xf0e8d7,true);
    for(const z of [-9,-5,-1,3])box(.08,.04,2.3,x*1.6,3.1,z,0xdcecff,true);
  }
  for(const z of [-1.6,1.7])box(4.25,.012,.075,0,.008,z,0xed3044,true);
  for(const x of [-.85,.85])box(.08,.012,1.3,x,.009,.6,0xed3044,true);
  const board=document.createElement('canvas');board.width=1024;board.height=160;
  const ctx=board.getContext('2d');ctx.fillStyle='#15191f';ctx.fillRect(0,0,1024,160);
  ctx.fillStyle='#ffffff';ctx.font='bold 68px sans-serif';ctx.fillText('SCUD  /  PIT 05',55,103);
  const map=new T.CanvasTexture(board);map.colorSpace=T.SRGBColorSpace;
  const sign=new T.Mesh(new T.PlaneGeometry(4.7,.74),new T.MeshBasicMaterial({map}));
  sign.position.set(0,3.65,-4.3);pit.add(sign);

  const overlay=document.createElement('section');overlay.className='pit-arrival';overlay.hidden=true;
  overlay.setAttribute('aria-label','피트 진입 연출');
  overlay.innerHTML='<div class="pit-arrival-heading"><span>SCUD MOTORSPORT / GARAGE 05</span><h2>WELCOME TO<br>THE PIT.</h2><p>레이스를 위한 모든 준비가 시작되는 곳.</p></div><div class="pit-arrival-footer"><div><span class="pit-live-dot"></span><strong role="status">PIT ENTRY · 차고 진입 중</strong></div><button type="button">건너뛰기 <span aria-hidden="true">↗</span></button></div>';
  document.body.append(overlay);
  const status=overlay.querySelector('strong'),button=overlay.querySelector('button');
  let started=false,done=false,serviceMode=false,serviceTime=0,raceServiceActive=false,raceServiceTime=0,elapsed=0,previous=0,oldBackground=scene.background,oldFocus;
  let departing=false,departureTime=0,onDepart=null,closing=false,closeTime=0,closeHeight=0,coversAppliedOnClose=false;
  const garageBackground=new T.Color(0x91a5b8);
  const origin=car.position.clone(),rotation=car.quaternion.clone();
  const spins=(car.userData.wheelSpins||[]).map(w=>[w,w.rotation.x]);
  function finish(){
    if(departing){completeDeparture();return;}
    if(done)return;done=true;pit.visible=true;overlay.hidden=true;
    const stage=document.getElementById('stage');
    const from=stage.getBoundingClientRect();
    document.body.classList.remove('pit-entering');
    const to=stage.getBoundingClientRect();
    if(started&&!reduced.matches){
      document.body.classList.add('pit-resizing');
      const frame=rect=>({position:'fixed',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',zIndex:40});
      const animation=stage.animate([frame(from),frame(to)],{duration:650,easing:'cubic-bezier(.22,1,.36,1)'});
      const release=()=>document.body.classList.remove('pit-resizing');
      animation.onfinish=release;animation.oncancel=release;
    }
    car.position.copy(origin);car.quaternion.copy(rotation);scene.background=garageBackground;
    garage.setDoor(0);
    document.body.classList.add('pit-garage');
    for(const [wheel,angle] of spins)wheel.rotation.x=angle;
    car.userData.setBrakeLight?.(false);
    for(const id of ['workspace','inspect','run','multi-nav','rank-nav'])document.getElementById(id)?.removeAttribute('inert');
    if(document.activeElement===button)oldFocus?.focus();
  }
  function completeDeparture(){
    departing=false;pit.visible=false;overlay.hidden=true;
    document.body.classList.remove('pit-entering','pit-garage');
    scene.background=oldBackground;car.position.copy(origin);car.quaternion.copy(rotation);
    for(const [wheel,angle] of spins)wheel.rotation.x=angle;
    car.userData.setBrakeLight?.(false);
    for(const id of ['workspace','inspect','run','multi-nav','rank-nav'])document.getElementById(id)?.removeAttribute('inert');
    const callback=onDepart;onDepart=null;callback?.();
  }
  function onKey(e){if((!done||departing)&&started&&e.key==='Escape'){e.preventDefault();finish();}}
  document.addEventListener('keydown',onKey);button.onclick=finish;
  return {
    get inspecting(){return serviceMode;},
    openService(){
      if(closing)return true;
      if(serviceMode){
        closing=true;closeTime=0;closeHeight=car.position.y-origin.y;
        coversAppliedOnClose=serviceTime>=3.8;
        document.getElementById('garage-service').disabled=true;
        return true;
      }
      finish();
      serviceMode=!serviceMode;
      serviceTime=0;
      if(serviceMode){
        done=true;started=true;pit.visible=true;serviceCrew.visible=true;lift.visible=true;
        scene.background=garageBackground;garage.setDoor(0);
        car.position.copy(origin);car.quaternion.copy(rotation);
      } else {
        car.position.copy(origin);
        serviceCrew.visible=false;lift.visible=false;
      }
      return serviceMode;
    },
    service(state){
      if(serviceMode)return;
      const active=Boolean(state?.pitReady&&state?.pit&&Math.abs(state.velocity||0)<1.5);
      raceServiceTime=active?raceServiceTime:0;
      raceServiceActive=active;
      serviceCrew.visible=active;
      lift.visible=false;
      if(active){
        serviceCrew.position.copy(car.position);
        serviceCrew.quaternion.copy(car.quaternion);
      }
    },
    depart(callback,label='TIME ATTACK'){
      if(departing)return;
      serviceMode=false;closing=false;closeTime=0;
      document.getElementById('garage-service').disabled=false;
      for(const {wheel,old,fresh,brake} of serviceTyres){wheel.visible=true;old.visible=false;fresh.visible=false;brake.visible=false;}
      serviceCrew.visible=false;lift.visible=false;car.position.copy(origin);
      finish();
      departing=true;departureTime=0;onDepart=callback;
      oldFocus=document.activeElement;
      overlay.querySelector('h2').innerHTML='LEAVING<br>THE PIT.';
      overlay.querySelector('p').textContent=label==='MULTIPLAYER'?'로컬 멀티 출발 연출 미리보기':'피트 출구에서 서킷으로. 이제 당신의 차례입니다.';
      status.textContent=label+' · 피트 출발';overlay.style.opacity='1';
      overlay.hidden=false;pit.visible=true;document.body.classList.add('pit-entering');
      for(const id of ['workspace','inspect','run','multi-nav','rank-nav'])document.getElementById(id)?.setAttribute('inert','');
      button.focus({preventScroll:true});
      if(reduced.matches)completeDeparture();
    },
    update(dt,driving){
      if(!driving)updateTV();else video.pause();
      if(serviceMode)serviceTime+=dt;
      if(driving&&raceServiceActive)raceServiceTime+=dt;
      if(closing)closeTime+=dt;
      // During garage arrival, the crew starts service as soon as the car
      // reaches the marks instead of waiting for a race-session pit state.
      const arrivalService=false;
      serviceCrew.visible=driving&&raceServiceActive||serviceMode&&!departing;
      lift.visible=!driving&&!departing;
      car.updateMatrixWorld(true);
      const serviceClock=driving?raceServiceTime:serviceTime;
      for(const [i,{wheel,hub,side,old,fresh,brake}] of serviceTyres.entries()){
        const t=serviceClock-i*.12,active=driving&&raceServiceActive;
        const removing=active&&t>=2.6&&t<4.4;
        wheel.visible=!removing;
        brake.visible=removing;
        old.visible=active&&t>=2.6&&t<5.3;
        fresh.visible=active&&t<4.4;
        const pull=T.MathUtils.smoothstep(t,2.6,3.4);
        old.position.set(hub.x+side*(.10+.95*pull),hub.y,hub.z);
        const fit=T.MathUtils.smoothstep(t,3.15,4.3);
        fresh.position.set(hub.x+side*1.35*(1-fit),hub.y,hub.z);
      }
      inspectionCovers.forEach(cover=>{
        const amount=serviceMode?T.MathUtils.smoothstep(serviceTime,3.8,4.5)*(closing?1-T.MathUtils.smoothstep(closeTime,1.65,2.15):1):0;
        cover.visible=amount>.001;
        cover.scale.setScalar(Math.max(.001,amount));
      });
      const signalActive=driving&&raceServiceActive;
      const go=serviceClock>=4.9;
      signal.visible=signalActive&&!closing;
      signal.position.y=go?T.MathUtils.smoothstep(serviceClock,4.9,5.4)*.55:0;
      const signalCtx=signalCanvas.getContext('2d');
      signalCtx.fillStyle=go?'#168848':'#a82032';signalCtx.fillRect(0,0,256,256);
      signalCtx.fillStyle='#fff';signalCtx.font='bold 90px sans-serif';signalCtx.textAlign='center';
      signalCtx.fillText(go?'GO':'STOP',128,156);signalTexture.needsUpdate=true;
      const sparking=signalActive&&(serviceClock>=1.8&&serviceClock<2.8||serviceClock>=3.9&&serviceClock<4.9);
      sparks.forEach((spark,i)=>{
        spark.visible=sparking;
        if(!sparking)return;
        const hub=serviceTyres[i%serviceTyres.length]?.hub;
        if(!hub)return;
        const phase=(serviceClock*8+i*.618)%1;
        spark.position.set(hub.x+Math.sin(i*9.3)*phase*.35,hub.y+Math.cos(i*5.1)*phase*.2-.35*phase*phase,hub.z+Math.sin(i*3.7)*phase*.35);
        spark.material.opacity=1-phase;
      });
      if(arrivalService){
        serviceCrew.position.copy(car.position);
        serviceCrew.quaternion.copy(car.quaternion);
      }
      const liftHeight=closing?closeHeight*(1-T.MathUtils.smoothstep(closeTime,3.55,4.55)):
        serviceMode?.42*T.MathUtils.smoothstep(serviceTime,1,2):
        raceServiceActive?.16*(T.MathUtils.smoothstep(raceServiceTime,.7,1.5)-T.MathUtils.smoothstep(raceServiceTime,6,6.8)):0;
      liftTop.position.y=.065+liftHeight;
      piston.scale.y=.04+liftHeight;piston.position.y=(.04+liftHeight)/2;
      lift.visible=driving?raceServiceActive:serviceMode&&!departing;
      lift.position.copy(serviceMode?origin:car.position);
      lift.quaternion.copy(serviceMode?rotation:car.quaternion);
      if(serviceMode){
        car.position.copy(origin);car.position.y+=liftHeight;
        serviceCrew.position.copy(origin);serviceCrew.quaternion.copy(rotation);
        document.getElementById('service-status').textContent=closing?(closeTime<2?'정비사 접근 중':closeTime<4.2?'보호커버 제거 중':closeTime<6.2?'리프트 하강 중':closeTime<9?'드라이버 복귀 중':'드라이버 탑승 중'):serviceTime<2?'정비사 접근 중':serviceTime<4?'리프트 상승 중':serviceTime<7?'차량 점검 중':serviceTime<12?'타이어 보호커버 장착 중':'점검 완료 · 드라이버 휴식 중';
      }else document.getElementById('service-status').textContent='차고 · 점검 대기';
      if(closing)document.getElementById('service-status').textContent=closeTime<1.2?'정비사가 바퀴로 이동 중':closeTime<2.2?'타이어 커버 회수 중':closeTime<3.55?'정비사가 커버를 들고 복귀 중':'리프트 하강 중';
      for(const person of crew){
        const phase=person.userData.phase;
        const t=driving?Math.max(0,raceServiceTime-phase*.18):serviceMode&&!closing?Math.max(0,serviceTime-2-phase*.12):0;
        const approach=closing?T.MathUtils.smoothstep(closeTime,0,1.2):T.MathUtils.smoothstep(t,0,1.2);
        const retreat=closing?T.MathUtils.smoothstep(closeTime,2.3,3.5):T.MathUtils.smoothstep(t,driving?5.4:4.5,driving?6.4:5.5);
        const walking=closing?closeTime<1.2||closeTime>2.3&&closeTime<3.5:t<1.2||t>(driving?5.4:4.5)&&t<(driving?6.4:5.5);
        const cycle=t*8;
        const crouch=closing?T.MathUtils.smoothstep(closeTime,1,1.5)*(1-T.MathUtils.smoothstep(closeTime,2,2.5)):T.MathUtils.smoothstep(t,1.4,1.8)*(1-T.MathUtils.smoothstep(t,driving?4.9:3.7,driving?5.4:4.3));
        const working=t>=1.8&&t<2.8||t>=3.9&&t<4.9;
        person.rotation.z=0;
        person.rotation.x=crouch*.16;
        person.position.y=.02-crouch*.09+.008*Math.sin(t*7+phase)+(walking?.012*Math.abs(Math.sin(cycle)):0);
        person.userData.legs.forEach(({hip,knee},i)=>{
          hip.rotation.x=walking?.36*Math.sin(cycle+i*Math.PI):-crouch*.65;
          knee.rotation.x=walking?Math.max(0,-Math.sin(cycle+i*Math.PI))*.5:crouch*1.25;
        });
        person.userData.arms.forEach(({shoulder,elbow},i)=>{
          shoulder.rotation.x=walking?-.28*Math.sin(cycle+i*Math.PI):-.65*crouch;
          shoulder.rotation.z=0;
          elbow.rotation.x=-.2-crouch*.8+(working?.13*Math.sin(t*45+phase):0);
        });
        if(person===crew[3]&&t>=4.9)person.userData.arm.rotation.z=-1.35*T.MathUtils.smoothstep(t,4.9,5.4);
        person.userData.gun.visible=working&&driving&&raceServiceActive;
        person.userData.carriedCover.visible=closing&&coversAppliedOnClose&&closeTime>=2.05&&closeTime<4.8;
        const side=Math.sign(person.userData.baseX);
        const wheelZ=Math.abs(person.userData.baseX)>2?-.765:.765;
        const standbyX=Math.abs(person.userData.baseX)>2?2.25:1.55;
        const standbyZ=Math.abs(person.userData.baseX)>2?2.55:1.75;
        person.position.x=side*(standbyX+(1-standbyX)*approach*(1-retreat));
        person.position.z=standbyZ+(wheelZ-standbyZ)*approach*(1-retreat);
        person.rotation.y=-side*Math.PI/2+retreat*side*Math.PI;
      }
      if(serviceMode){
        if(closing&&closeTime>=4.8){
          serviceMode=false;closing=false;car.position.copy(origin);
          document.getElementById('garage-service').disabled=false;
          document.dispatchEvent(new Event('garage-service-complete'));
        }
      }
      if(departing){
        departureTime+=dt;
        garage.setDoor(T.MathUtils.smoothstep(departureTime,0,2));
        const reverse=T.MathUtils.smoothstep(departureTime,2.25,5.5);
        const turn=T.MathUtils.smoothstep(departureTime,5.5,7.3);
        const forward=T.MathUtils.smoothstep(departureTime,7.3,9.2);
        car.position.set(origin.x+turn*2,origin.y,origin.z-reverse*8-forward*10);
        car.quaternion.copy(rotation);car.rotateY(turn*Math.PI);
        for(const [wheel,angle] of spins)wheel.rotation.x=angle+(-reverse*8+forward*10)/.205;
        status.textContent=departureTime<2.25?'PIT DOOR · 셔터 여는 중':departureTime<5.5?'REVERSING · 후진 출차 중':'PIT EXIT · 트랙으로 이동';
        camera.position.set(3.8+turn*4,1.8,5.8-reverse*6);camera.lookAt(car.position.x,.5,car.position.z);
        overlay.style.opacity=String(1-T.MathUtils.smoothstep(departureTime,8.5,9.2));
        if(departureTime>=9.2)completeDeparture();
        return;
      }
      if(done){
        pit.visible=!driving;
        if(!driving)garage.setDoor(0);
        document.body.classList.toggle('pit-garage',!driving);
        scene.background=driving?oldBackground:garageBackground;
        return;
      }
      if(driving){finish();pit.visible=false;scene.background=oldBackground;return;}
      if(reduced.matches){finish();return;}
      // Let the existing guest/sign-in flow complete before the arrival starts.
      if(document.querySelector('dialog[open]'))return;
      if(!started){
        started=true;oldFocus=document.activeElement;oldBackground=scene.background;
        origin.copy(car.position);rotation.copy(car.quaternion);
        scene.background=garageBackground;pit.visible=true;overlay.hidden=false;
        document.body.classList.add('pit-entering');
        for(const id of ['workspace','inspect','run','multi-nav','rank-nav'])document.getElementById(id)?.setAttribute('inert','');
        button.focus({preventScroll:true});
      }
      elapsed+=dt;
      garage.setDoor(1-T.MathUtils.smoothstep(elapsed,3.8,6.4));
      const progress=arrivalProgress(elapsed),z=-8*(1-progress);
      car.position.set(origin.x,origin.y,origin.z+z);
      for(const [wheel,angle] of spins)wheel.rotation.x=angle+(z+8)/.205;
      car.userData.setBrakeLight?.(elapsed>2.1&&elapsed<4.2);
      if(elapsed>=3.4&&previous<3.4)status.textContent='PIT DOOR · 정차 완료, 셔터 닫는 중';
      previous=elapsed;
      // Blend back to the viewer camera in the last second.
      const blend=T.MathUtils.smoothstep(elapsed,6.4,7.3);
      const targetPosition=camera.position.clone(),targetRotation=camera.quaternion.clone();
      camera.position.set(0,1.15,5.8);camera.lookAt(0,.5,Math.max(-2,z*.3));
      camera.position.lerp(targetPosition,blend);camera.quaternion.slerp(targetRotation,blend);
      overlay.style.opacity=String(1-blend);
      if(elapsed>=7.3)finish();
    }
  };
}
