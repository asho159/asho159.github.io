import {ranking} from './ranking.js';
import {bindControls} from './touch-controls.js';
import {createStandby} from './standby.js';
import {createRenderBudget,drawingRatio} from './render-budget.js';
import {GP_GRAPHICS} from './gp-visuals.js';
import {createFormulaTimeAttack} from './formula-time-attack.js?v=47';
import {DRIVING_ORBIT,adjustOrbit,dragOnboardView,applyOnboardView,labelDrivingCamera,nextDrivingCamera,placeOrbit} from './driving-camera.js?v=28';
import {circuitCategory,circuitName} from './tracks/circuit-catalog.js?v=93';
import {wheelRotationMark,wheelSpinAngle} from './wheel-spin.js?v=84';
import {COMPOUNDS, temperatureStatus} from './tires.js?v=23';
import {createDriveAudio, DEFAULT_AUDIO} from './drive-audio.js';
import * as T from './three.module.js';
import {SoftwareRenderer} from './software.js?v=yg5';
import {loadCar} from './load-car.js?v=yg5';
import {createRace} from './race.js?v=yg3';
import {createCourses} from './tracks/registry.js?v=yg2';
import {setupStudio} from './studio.js?v=yg5';
import {addFinishes} from './finishes.js?v=yg5';
import {wheelSteering, GP_MAX_SPEED, MAX_SPEED_KPH} from './vehicle.js?v=17';
import {createScudDriver} from './scud-driver.js?v=yg4';
import {createRain,createSky} from './weather.js?v=67';

const $=id=>document.getElementById(id);
const gameSurfaces='.top, #workspace, #track-dialog, #ref-dialog, #settings-dialog, .race-dialog';
for(const type of ['selectstart','contextmenu','dragstart']){
  document.addEventListener(type,event=>{
    if(event.target.closest?.(gameSurfaces))event.preventDefault();
  },{capture:true});
}
let canvas=$('view');
const workspace=$('workspace'),weatherChoice=$('weather');
const touchDisplay=matchMedia('(any-pointer: coarse)').matches||navigator.maxTouchPoints>0;
const rain=createRain($('rain'));
let renderer;
try{
  renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,logarithmicDepthBuffer:true,
    powerPreference:'high-performance'});
}catch{
  // A failed WebGL context can leave the original canvas unavailable to Canvas 2D.
  const fallback=canvas.cloneNode(false);
  canvas.replaceWith(fallback);canvas=fallback;
  renderer=new SoftwareRenderer({canvas});
}
const gpu=!!renderer.isWebGLRenderer;
const maxAnisotropy=gpu?renderer.capabilities.getMaxAnisotropy():1;
const renderBudget=createRenderBudget(touchDisplay);
let appliedRatio=0,bufferWidth=0,bufferHeight=0,lastRatioChange=0;
const scene=new T.Scene();
const camera=new T.PerspectiveCamera(33,1,.035,120);
const car=await loadCar();scene.add(car);
const liveryDialog=$('livery-dialog'),liveryBg=$('livery-bg'),liveryText=$('livery-text'),liveryInk=$('livery-ink');
const liveryCanvas=$('livery-canvas'),liveryCtx=liveryCanvas.getContext('2d');
const LIVERY_KEY='scud-front-livery';
let liveryTexture;
function updateLiveryTexture(){
  liveryTexture?.dispose();liveryTexture=new T.CanvasTexture(liveryCanvas);liveryTexture.colorSpace=T.SRGBColorSpace;liveryTexture.needsUpdate=true;
  car.traverse(object=>{if(!object.isMesh)return;for(const material of [].concat(object.material||[])){const name=String(material?.name||'').toLowerCase();if(/carbon crown|carbon port|carbon starboard|scud enclosure lid/.test(name)){material.map=liveryTexture;material.color.set(0xffffff);material.needsUpdate=true;}}});
}
function applyLivery({bg, text, ink}){
  liveryCtx.fillStyle=bg;liveryCtx.fillRect(0,0,liveryCanvas.width,liveryCanvas.height);
  liveryCtx.fillStyle=ink;liveryCtx.font='700 72px Arial';liveryCtx.textAlign='center';liveryCtx.textBaseline='middle';liveryCtx.fillText(text||'',320,180);
  updateLiveryTexture();
  car.traverse(object=>{
    if(!object.isMesh)return;
    const materials=[].concat(object.material||[]);
    for(const material of materials){
      if(!material||!material.color)return;
      // Tint the livery/paint materials while leaving carbon, tyres, glass and metal hardware intact.
      const name=String(material.name||'').toLowerCase();
      if(!/(carbon crown|carbon port|carbon starboard|scud enclosure lid)/.test(name))return;
      material.map=liveryTexture;material.needsUpdate=true;material.color.set(0xffffff);
    }
  });
  liveryBg.value=bg;liveryText.value=text;liveryInk.value=ink;
  try{localStorage.setItem(LIVERY_KEY,JSON.stringify({bg,text,ink}));}catch{}
}
let savedLivery={bg:'#182126',text:'SCUD',ink:'#f4f1e8'};
try{savedLivery={...savedLivery,...JSON.parse(localStorage.getItem(LIVERY_KEY)||'{}')};}catch{}
applyLivery(savedLivery);
$('livery-open').onclick=()=>liveryDialog.showModal();
$('livery-close').onclick=()=>liveryDialog.close();
$('livery-apply').onclick=()=>applyLivery({bg:liveryBg.value,text:liveryText.value,ink:liveryInk.value});
$('livery-reset').onclick=()=>applyLivery({bg:'#182126',text:'SCUD',ink:'#f4f1e8'});
$('livery-bg').oninput=()=>applyLivery({bg:liveryBg.value,text:liveryText.value,ink:liveryInk.value});
$('livery-ink').oninput=()=>applyLivery({bg:liveryBg.value,text:liveryText.value,ink:liveryInk.value});
for(const button of document.querySelectorAll('[data-draw]'))button.onclick=()=>drawMode=button.dataset.draw;
let drawMode='brush',drawing=false,startX=0,startY=0;
const point=e=>{const r=liveryCanvas.getBoundingClientRect();return [(e.clientX-r.left)*liveryCanvas.width/r.width,(e.clientY-r.top)*liveryCanvas.height/r.height]};
liveryCanvas.addEventListener('pointerdown',e=>{drawing=true;[startX,startY]=point(e);liveryCanvas.setPointerCapture(e.pointerId);});
liveryCanvas.addEventListener('pointermove',e=>{if(!drawing)return;const [x,y]=point(e);liveryCtx.strokeStyle=$('draw-color').value;liveryCtx.fillStyle=$('draw-color').value;liveryCtx.lineWidth=12;liveryCtx.lineCap='round';if(drawMode==='brush'){liveryCtx.beginPath();liveryCtx.moveTo(startX,startY);liveryCtx.lineTo(x,y);liveryCtx.stroke();startX=x;startY=y;}});
liveryCanvas.addEventListener('pointerup',e=>{if(!drawing)return;drawing=false;const [x,y]=point(e);if(drawMode==='rect')liveryCtx.fillRect(startX,startY,x-startX,y-startY);if(drawMode==='circle'){const r=Math.hypot(x-startX,y-startY);liveryCtx.beginPath();liveryCtx.arc(startX,startY,r,0,Math.PI*2);liveryCtx.fill();}updateLiveryTexture();});
$('draw-clear').onclick=()=>applyLivery({bg:liveryBg.value,text:'',ink:liveryInk.value});
$('livery-image').addEventListener('change',event=>{
  const file=event.target.files?.[0];if(!file)return;
  const image=new Image();image.onload=()=>{
    const scale=Math.min(300/image.width,260/image.height,1),w=image.width*scale,h=image.height*scale;
    liveryCtx.drawImage(image,(640-w)/2,(360-h)/2,w,h);updateLiveryTexture();URL.revokeObjectURL(image.src);
  };image.src=URL.createObjectURL(file);
});
const driver=await createScudDriver(car);
addFinishes(car,maxAnisotropy);
const studio=setupStudio(scene,renderer,car);
const race=createRace(T,scene,car,ranking);
const timeAttackCourses=createCourses(T,['track07-yeonggwang-2026']);
let selectedCourse=timeAttackCourses[0],activeMap,isMonza=false,isSpa=false,isSpielberg=false,isWorldCircuit=false,isMonaco=false;
const clamp=T.MathUtils.clamp;
const poses={iso:[.60,.235],front:[0,.002],rear:[Math.PI,.002],left:[Math.PI/2,.002],right:[-Math.PI/2,.002],top:[0,Math.PI/2-.0001],cockpit:[Math.PI,.44]};
let pose='iso',yaw=poses.iso[0],pitch=poses.iso[1],zoom=1,driving=false;
const timeAttackOrbit={...DRIVING_ORBIT};
const onboardView={yaw:0,pitch:0};
let lastLookTap=null;
function centerOnboardView(){
  onboardView.yaw=0;
  onboardView.pitch=0;
  lastLookTap=null;
}
let timeAttackCamera='orbit',formulaAttack=null;
let taDRS=false,taERS=false;
const taWeather=$('ta-live-weather');
const ultraQuality=3,ultraGraphics=GP_GRAPHICS[ultraQuality];
const taDRSButton=$('ta-drs'),taERSButton=$('ta-ers');
taWeather.onchange=()=>(formulaAttack??race).setWeather(taWeather.value);
taDRSButton.onclick=()=>{
  if(!taDRSButton.disabled)taDRS=!taDRS;
};
taERSButton.onclick=()=>{taERS=!taERS;};
function adjustTimeAttackOrbit(dx,dy,zoom){
  if(formulaAttack)formulaAttack.adjustOrbit(dx,dy,zoom);
  else adjustOrbit(timeAttackOrbit,dx,dy,zoom);
}
const viewButtons=[...document.querySelectorAll('[data-v]')];
function mark(button,active){button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));}

const standby=createStandby(T,scene,car);
let showDriver=true;
function syncViewerDriver(){
  const inside=pose==='cockpit',occupied=showDriver;
  document.querySelector('.model-title').hidden=inside;
  driver.setView(inside,false,occupied);
  mark($('occupant'),occupied);
  $('occupant').textContent=occupied?'DRIVER ON':'DRIVER OFF';
}
$('occupant').onclick=()=>{
  showDriver=!showDriver;
  syncViewerDriver();
};
function select(name){
  pose=name;
  if(!driving)syncViewerDriver();
  for(const button of viewButtons)mark(button,button.dataset.v===name);
}
const cameraSwitch=$('race-camera');
function selectTimeAttackCamera(mode){
  timeAttackCamera=mode;touches.clear();lastLookTap=null;
  driver.setView(mode==='onboard',driving&&!formulaAttack);
  labelDrivingCamera(cameraSwitch,mode);
  canvas.classList.toggle('driver-view',driving&&mode==='tcam');
}
cameraSwitch.onclick=()=>{
  if(driving)selectTimeAttackCamera(nextDrivingCamera(timeAttackCamera));
};
for(const button of viewButtons)button.onclick=()=>{[yaw,pitch]=poses[button.dataset.v];zoom=1;select(button.dataset.v);};
studio.showGrid(true);
select('iso');
driver.reset({velocity:0,heading:0,steerAngle:0,sessionTime:0});

function info(open){workspace.classList.toggle('info-open',open);$('info-toggle').setAttribute('aria-expanded',String(open));$('info-toggle').textContent=open?'정보 닫기':'차량 정보';}
$('info-toggle').onclick=()=>info(!workspace.classList.contains('info-open'));
const multiDialog=$('multi-dialog'),multiPlayers=$('multi-players'),multiName=$('multi-name'),multiRoom=$('multi-room');
const multiId=crypto.randomUUID(),multiChannel='scud-multiplayer-room';let multiRoomState=null,multiReady=false,multiHost=false;
const multiBus='BroadcastChannel' in window?new BroadcastChannel(multiChannel):null;
function multiRender(){
  const players=multiRoomState?.players??[];multiPlayers.innerHTML=players.map(p=>`<li>${p.name}${p.ready?' · 준비 완료':''}${p.id===multiRoomState.host?' · 방장':''}</li>`).join('');
  $('multi-ready').disabled=!multiRoomState;$('multi-start').disabled=!multiHost||players.length<1||!players.every(p=>p.ready);
}
function multiSend(message){multiBus?.postMessage(message);}
function multiReceive(message){
  if(!multiRoomState||message.room!==multiRoomState.code)return;
  if(message.type==='join'&&multiHost&&multiRoomState.players.length<8){multiRoomState.players.push({id:message.id,name:message.name,ready:false});multiSend({type:'state',room:multiRoomState.code,state:multiRoomState});}
  if(message.type==='state'){multiRoomState=message.state;multiReady=multiRoomState.players.find(p=>p.id===multiId)?.ready??false;multiRender();}
  if(message.type==='ready'&&multiHost){const p=multiRoomState.players.find(p=>p.id===message.id);if(p)p.ready=message.ready;multiSend({type:'state',room:multiRoomState.code,state:multiRoomState});}
  if(message.type==='start'){alert('멀티플레이 카운트다운을 시작합니다. 실제 주행 동기화는 다음 단계에서 연결됩니다.');}
}
multiBus?.addEventListener('message',e=>multiReceive(e.data));
$('multi-nav').onclick=()=>multiDialog.showModal();$('multi-close').onclick=()=>multiDialog.close();
$('multi-create').onclick=()=>{const code=(multiRoom.value||Math.random().toString(36).slice(2,8)).toUpperCase();multiRoom.value=code;multiHost=true;multiRoomState={code,host:multiId,players:[{id:multiId,name:multiName.value||'PLAYER',ready:false}]};multiRender();multiSend({type:'state',room:code,state:multiRoomState});};
$('multi-join').onclick=()=>{const code=multiRoom.value.trim().toUpperCase();if(!code)return;multiHost=false;multiRoomState={code,host:null,players:[]};multiSend({type:'join',room:code,id:multiId,name:multiName.value||'PLAYER'});multiRender();};
$('multi-ready').onclick=()=>{multiReady=!multiReady;const p=multiRoomState?.players.find(p=>p.id===multiId);if(p)p.ready=multiReady;multiSend({type:'ready',room:multiRoomState.code,id:multiId,ready:multiReady});multiRender();};
$('multi-start').onclick=()=>multiSend({type:'start',room:multiRoomState.code});
const dialog=$('ref-dialog');
$('reference').onclick=()=>{dialog.showModal();};
$('close-ref').onclick=()=>dialog.close();
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});

const keyboard=new Set(),touches=new Map();
const keyMap={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'gas',KeyW:'gas',ArrowDown:'brake',KeyS:'brake',ShiftLeft:'overtake',ShiftRight:'overtake'};
const controls=bindControls(document,()=>driving&&!paused);
let touchInput={steer:0,gas:0,brake:0};
const driveAudio=createDriveAudio();
function resetDriveGears(){
  driveAudio.resetGears(selectedCourse.grandPrixPerformance?GP_MAX_SPEED*3.6:selectedCourse.speedKph??MAX_SPEED_KPH);
}
const settingsDialog=$('settings-dialog'), audioMute=$('audio-mute');
const tireHud=$('tire-hud'), tireToggle=$('show-tire-hud'), tireChoice=$('tire-compound');
const audioSliders=[...$('volume-controls').querySelectorAll('input')];
const tireReadings=Array.from($('tire-readings').querySelectorAll('[data-wheel]'),tile=>({
  tile,wheel:Number(tile.dataset.wheel),temperature:tile.querySelector('.tire-temperature'),
  life:tile.querySelector('.tire-life'),gauge:tile.querySelector('progress'),
}));
const stripeMaterial=new T.MeshBasicMaterial({color:COMPOUNDS.MEDIUM.color,side:T.DoubleSide});
// Leave the photo-mapped lettering above the inner bead unobstructed.
const stripeGeometry=new T.RingGeometry(.123,.127,48);
const spinMarkerGeometry=wheelRotationMark(T,.155,.176);
const spinMarkerMaterial=new T.MeshBasicMaterial({color:0xf3eee4,side:T.DoubleSide});
for(const wheel of car.userData.wheelSpins){
  const stripe=new T.Mesh(stripeGeometry,stripeMaterial);
  stripe.rotation.y=Math.PI/2;
  stripe.position.x=Math.sign(wheel.parent.position.x)*.079;
  const marker=new T.Mesh(spinMarkerGeometry,spinMarkerMaterial);
  marker.rotation.y=Math.PI/2;
  marker.position.x=Math.sign(wheel.parent.position.x)*.082;
  wheel.add(stripe,marker);
}
let paused=false;
function syncSettings(){
  const settings=driveAudio.settings;
  for(const slider of audioSliders){
    slider.value=String(Math.round(settings[slider.dataset.channel]*100));
    slider.previousElementSibling.querySelector('output').textContent=slider.value+'%';
  }
  audioMute.setAttribute('aria-pressed',String(settings.muted));
  audioMute.textContent=settings.muted?'음소거 해제':'음소거';
}
for(const slider of audioSliders)slider.oninput=()=>{
  driveAudio.setPreferences({[slider.dataset.channel]:Number(slider.value)/100});
  syncSettings();
};
audioMute.onclick=()=>{
  driveAudio.setPreferences({muted:!driveAudio.settings.muted});
  syncSettings();
};
$('audio-reset').onclick=()=>{driveAudio.setPreferences(DEFAULT_AUDIO);syncSettings();};
try { tireToggle.checked=localStorage.getItem('scud-tire-hud')!=='off'; } catch {}
tireHud.hidden=!tireToggle.checked;
tireToggle.onchange=()=>{
  tireHud.hidden=!tireToggle.checked;
  try { localStorage.setItem('scud-tire-hud',tireToggle.checked?'on':'off'); } catch {}
};
function openSettings(){
  if(settingsDialog.open)return;
  clearInput();
  paused=driving;
  if(paused)driveAudio.setActive(false);
  $('settings-title').textContent=paused?'일시정지':'설정';
  $('restart-lap').hidden=!paused;
  $('restart-lap').textContent=formulaAttack?'세션 다시 시작':'랩 다시 시작';
  $('restart-lap').disabled=paused&&(formulaAttack??race).state.serviceRemaining>0;
  $('close-settings').textContent=paused?'계속 주행':'닫기';
  syncSettings();
  settingsDialog.showModal();
}
$('pre-race-settings').onclick=$('pause-race').onclick=openSettings;
$('restart-lap').onclick=()=>{
  showPitTires(false);
  if(formulaAttack){
    formulaAttack.restart();taWeather.value='auto';taDRS=taERS=false;clearInput();
    settingsDialog.close();updateRaceHUD();
  }else if(race.restartLap()){
    resetDriveGears();
    resetTimeAttackCamera();
    settingsDialog.close();
    updateRaceHUD();
  }
};
$('close-settings').onclick=()=>{if(paused)driveAudio.unlock();settingsDialog.close();};
settingsDialog.addEventListener('close',()=>{
  if(!paused)return;
  clearInput();
  previous=performance.now();
  paused=false;
  driveAudio.setActive(driving&&!document.hidden);
});
function inputHeld(action){
  return keyboardHas(action)?1:touchInput[action]||0;
}
function turnInput(){
  return Number(keyboardHas('right'))-Number(keyboardHas('left'))||touchInput.steer;
}
function keyboardHas(action){
  for(const code of keyboard)if(keyMap[code]===action)return true;
  return false;
}
function clearInput(){
  keyboard.clear();controls.reset();touchInput=controls.read(0);touches.clear();
}
function setSessionScenery(course,weather='clear',time='afternoon'){
  const active=Boolean(course);
  isMonza=course?.environmentType==='monza';
  isSpielberg=course?.environmentType==='redBullRing';
  isSpa=course?.environmentType==='spa';
  isWorldCircuit=Boolean(course?.worldScenery);
  isMonaco=course?.environmentType==='monaco';
  $('monaco-credits').hidden=!isMonaco;
  const horizon=createSky(T,workspace,weather,time);
  workspace.dataset.weather=weather;
  workspace.dataset.time=time;
  rain.setWeather(weather,time);
  camera.far=!active?120:isSpielberg?(gpu?5700:3400):isMonaco?(gpu?2300:1550):(isMonza||isSpa)&&!gpu?800:1200;
  camera.updateProjectionMatrix();
  workspace.classList.toggle('monza-racing',isMonza||isSpa);
  workspace.classList.toggle('racing',active);
  renderBudget.reset();lastRatioChange=0;appliedRatio=0;
  studio.setRace(active,isMonza||isSpa||isSpielberg||isWorldCircuit,isSpa||isSpielberg||isWorldCircuit,weather,time,horizon,undefined,isSpielberg?3.6:isMonaco?1.6:1);
}
function syncModeButtons(){
  for(const [button,active] of [[$('inspect'),!driving],[$('run'),driving]]){
    button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));
  }
  $('run').textContent=driving?'주행 설정':'타임 어택';
  canvas.setAttribute('aria-label',driving?'타임 어택 3D 주행':'GCS-30 3D 차량. 드래그하면 회전합니다.');
}
function switchMode(active,asset=null){
  if(active===driving)return;
  clearInput();info(false);
  showDriveDetails(false);
  showPitTires(false);
  centerOnboardView();
  driving=active;
  const preset=active?weatherChoice.value:'clear';
  const weather=preset==='mixed'||preset==='after-rain'?'clear':preset;
  const time='afternoon';
  driveAudio.setActive(active);
  if(active){
    resetDriveGears();
    const visuals={...ultraGraphics,quality:ultraQuality,night:time==='night',wet:weather.endsWith('rain')||preset==='after-rain',
      weather,time,gpu,maxAnisotropy,season:'autumn',raceWeather:preset==='mixed'||preset==='after-rain'?preset:null};
    if(asset)formulaAttack=createFormulaTimeAttack(T,scene,selectedCourse,tireChoice.value,visuals,asset);
    else race.start(selectedCourse,Number(driverWeight.value),tireChoice.value,visuals);
    taWeather.value='auto';taDRS=taERS=false;
    car.visible=!formulaAttack;
    $('ta-formula-controls').hidden=!formulaAttack;
    resetTimeAttackCamera();
    selectTimeAttackCamera('orbit');
    if(!formulaAttack)stripeMaterial.color.setHex(race.state.tires.compound.color);
    $('tire-hud-compound').textContent=tireChoice.value;
    activeMap=makeMap(selectedCourse.points,minimap,true,selectedCourse.pitLane,selectedCourse.noOvertaking,selectedCourse.sectorDistances?.map(m=>m/selectedCourse.length));
    $('track-name').textContent=selectedCourse.name+(formulaAttack?' · FORMULA GP':'');
  }else{
    if(formulaAttack){formulaAttack.stop();formulaAttack=null;}
    else race.stop();
    car.visible=true;
    $('ta-formula-controls').hidden=true;
    driver.reset({velocity:0,heading:0,steerAngle:0,sessionTime:0});
    car.userData.setBrakeLight?.(false);
    selectTimeAttackCamera('orbit');syncViewerDriver();
    car.userData.frontPivots.forEach(p=>p.rotation.y=0);car.userData.wheelSpins.forEach(p=>p.rotation.x=0);
  }
  setSessionScenery(active?selectedCourse:null,weather,time);

  if(gpu)renderer.shadowMap.enabled=!active||ultraGraphics.shadows;
  $('drive').hidden=$('hud').hidden=!active;
  syncModeButtons();
  $('notice').textContent='';
  if(active)updateRaceHUD();
}
const driverWeight=$('driver-weight');
try {
  if(localStorage.getItem('scud-driver-kg')==='54')driverWeight.value='54';
} catch {}
driverWeight.onchange=()=>{
  try {localStorage.setItem('scud-driver-kg',driverWeight.value);} catch {}
};
const driveDetails=$('drive-details');
function showDriveDetails(open){
  driveDetails.setAttribute('aria-expanded',String(open));
  driveDetails.closest('.telemetry').classList.toggle('details-open',open);
}
driveDetails.onclick=()=>showDriveDetails(driveDetails.getAttribute('aria-expanded')!=='true');
const pitTires=$('pit-tires'),pitCancel=$('pit-tires-cancel');
function showPitTires(open){
  if(open)showDriveDetails(false);
  pitTires.hidden=!open;
  $('notice').hidden=open;
  $('open-pit').setAttribute('aria-expanded',String(open));
}
$('open-pit').onclick=()=>{
  if(!driving||formulaAttack&&!formulaAttack.state.pitReady)return;
  pitCancel.hidden=formulaAttack?!formulaAttack.state.canCancelPit:!race.state.nextCompound;
  showPitTires(pitTires.hidden);
};
for(const button of pitTires.querySelectorAll('[data-pit-tire]')){
  button.onclick=()=>{
    const tire=button.dataset.pitTire;
    const reserved=formulaAttack?formulaAttack.requestPit(tire):race.requestPitCompound(tire);
    if(reserved)showPitTires(false);
  };
}
pitCancel.onclick=()=>{
  const cancelled=formulaAttack?formulaAttack.cancelPit():race.cancelPitRequest();
  if(cancelled)showPitTires(false);
};
$('pit-tires-close').onclick=()=>showPitTires(false);
const recordsDialog=$('records-dialog'),resetDialog=$('reset-dialog');
let resetScope;
function renderRecords(){
  const {trackId,sectorDistances,name}=selectedCourse;
  const result=race.bestRecord(trackId,Boolean(sectorDistances));
  $('records-title').textContent=name+' 기록';
  const list=$('record-list');
  list.replaceChildren();
  function row(label,record){
    const dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=label;
    const details=[record?.compound].filter(Boolean);
    dd.textContent=lapTime(record?.time)+(details.length?' · '+details.join(' · '):'');
    list.append(dt,dd);
  }
  row('Fastest Lap',result.lap);
  result.sectors.forEach((sector,i)=>row('S'+(i+1)+' 최고',sector));
}
$('open-records').onclick=()=>{renderRecords();recordsDialog.showModal();};
$('close-records').onclick=()=>recordsDialog.close();
for(const button of recordsDialog.querySelectorAll('[data-reset]')){
  button.onclick=()=>{
    resetScope=button.dataset.reset;
    $('reset-message').textContent=button.textContent+'을 진행할까요?';
    resetDialog.showModal();
  };
}
$('cancel-reset').onclick=()=>resetDialog.close();
$('confirm-reset').onclick=()=>{
  race.resetRecords(selectedCourse,resetScope==='track'?'all':resetScope);
  resetDialog.close();
  renderRecords();
  updateTrackRecords();
};
const trackDialog=$('track-dialog'),trackCards=$('track-cards');
function selectTrack(course) {
  selectedCourse=course;
  updateTrackRecords();
  for(const card of trackCards.querySelectorAll('.track-card')){
    const selected=card.dataset.trackId===course.trackId;
    card.classList.toggle('active',selected);
    const button=card.querySelector('button');
    button.textContent=selected?'선택됨':'선택';
    button.setAttribute('aria-pressed',String(selected));
  }
}
function updateTrackRecords(){
  for(const card of trackCards.querySelectorAll('.track-card')){
    const course=timeAttackCourses.find(item=>item.trackId===card.dataset.trackId);
    const best=race.bestRecord(course.trackId,Boolean(course.sectorDistances)).lap;
    card.querySelector('[data-stat="best"]').textContent=lapTime(best?.time)+(best?.compound?' · '+best.compound:'');
  }
}
function showTracks() {
  switchMode(false);
  updateTrackRecords();
  trackDialog.showModal();
}
$('start').onclick=$('run').onclick=showTracks;
$('inspect').onclick=()=>switchMode(false);
$('rank-nav').onclick=()=>{
  if(driving){clearInput();paused=true;driveAudio.setActive(false)}
  $('board-open').click();
};
$('board').addEventListener('close',()=>{
  if(!driving||!paused||settingsDialog.open)return;
  clearInput();previous=performance.now();paused=false;
  driveAudio.setActive(!document.hidden);
});
$('close-tracks').onclick=()=>trackDialog.close();
$('start-race').onclick=()=>{
  driveAudio.unlock();
  trackDialog.close();
  switchMode(true);
  $('run').focus();
};
studio.setRace(false);
window.addEventListener('keydown',e=>{
  if(!driving||paused||e.defaultPrevented||e.target.closest?.('select, dialog[open]'))return;
  if(e.code==='KeyE'&&formulaAttack&&!e.repeat){e.preventDefault();taDRSButton.click();return;}
  if(!keyMap[e.code]||!formulaAttack&&keyMap[e.code]==='overtake')return;
  e.preventDefault();keyboard.add(e.code);
});
window.addEventListener('keyup',e=>{keyboard.delete(e.code);});
window.addEventListener('blur',clearInput);
window.addEventListener('pagehide',clearInput);
function pinchDistance(){const [a,b]=touches.values();return b?Math.hypot(a.x-b.x,a.y-b.y):0;}
function zoomViewer(factor){
  if(Number.isFinite(factor)&&factor>0)zoom=clamp(zoom*factor,.45,2.5);
}
const isLookingOnboard=()=>driving&&timeAttackCamera==='onboard';
canvas.onpointerdown=e=>{
  if(e.button!==0)return;
  if(!isLookingOnboard()&&(driving&&timeAttackCamera!=='orbit'))return;
  if(isLookingOnboard()&&touches.size)return;
  canvas.setPointerCapture?.(e.pointerId);
  touches.set(e.pointerId,{x:e.clientX,y:e.clientY,travel:0,downAt:e.timeStamp});
};
canvas.onpointermove=e=>{
  const last=touches.get(e.pointerId);if(!last)return;
  const before=pinchDistance(),dx=e.clientX-last.x,dy=e.clientY-last.y;
  last.x=e.clientX;last.y=e.clientY;
  if(isLookingOnboard()){
    last.travel+=Math.hypot(dx,dy);
    dragOnboardView(onboardView,dx,dy);
    return;
  }
  if(touches.size>1){
    if(touches.size===2&&before>12){
      const factor=before/Math.max(12,pinchDistance());
      if(driving)adjustTimeAttackOrbit(0,0,factor);
      else zoomViewer(factor);
    }
    return;
  }
  if(driving)adjustTimeAttackOrbit(dx,dy);
  else if(Math.abs(dx)+Math.abs(dy)>0){yaw-=dx*.008;pitch=clamp(pitch+dy*.006,-1.54,1.54);select('');}
};
const releaseViewPointer=e=>touches.delete(e.pointerId);
canvas.onpointerup=e=>{
  const pointer=touches.get(e.pointerId);
  releaseViewPointer(e);
  if(!pointer||!isLookingOnboard()||e.pointerType!=='touch')return;
  if(pointer.travel>10||e.timeStamp-pointer.downAt>280){
    lastLookTap=null;
    return;
  }
  if(lastLookTap&&e.timeStamp-lastLookTap.time<320&&
    Math.hypot(e.clientX-lastLookTap.x,e.clientY-lastLookTap.y)<30){
    centerOnboardView();
  }else lastLookTap={x:e.clientX,y:e.clientY,time:e.timeStamp};
};
canvas.onpointercancel=releaseViewPointer;
canvas.onlostpointercapture=releaseViewPointer;
canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  if(driving&&timeAttackCamera==='orbit')adjustTimeAttackOrbit(0,0,Math.exp(clamp(e.deltaY,-150,150)*.002));
  else if(!driving&&!e.ctrlKey)zoomViewer(Math.exp(clamp(e.deltaY,-150,150)*.002));
},{passive:false});
function resetTimeAttackCamera(){
  if(formulaAttack){formulaAttack.resetOrbit();return;}
  Object.assign(timeAttackOrbit,DRIVING_ORBIT);
  driver.reset(race.state);
}
canvas.ondblclick=()=>{
  if(isLookingOnboard()){centerOnboardView();return;}
  if(driving){if(timeAttackCamera==='orbit')resetTimeAttackCamera();}
  else{[yaw,pitch]=poses.iso;select('iso');zoom=1;}
};
for(const type of ['gesturestart','gesturechange']){
  // Safari can start page magnification from two separate touch controls.
  $('stage').addEventListener(type,e=>{if(driving||e.target===canvas)e.preventDefault();},{passive:false});
}
document.addEventListener('touchmove',e=>{if(driving&&!paused&&e.cancelable)e.preventDefault();},{passive:false});

const focus=new T.Vector3(),arm=new T.Vector3();
function updateTimeAttackOrbit(aspect){
  focus.copy(car.position);focus.y+=.40;
  placeOrbit(camera,focus,race.state.heading,timeAttackOrbit,aspect,.57);
  camera.position.y=Math.max(camera.position.y,race.cameraGround(camera.position.x,camera.position.z)+.24);
  camera.lookAt(focus);
}
const axisCtx=$('axis').getContext('2d'),axes=[[1,0,0,'X','#9e3345'],[0,1,0,'Y','#527255'],[0,0,1,'Z','#3e618e']];
let lastAxis='';
function drawAxis(){
  const sig=yaw+','+pitch;if(sig===lastAxis)return;lastAxis=sig;
  const e=camera.matrixWorld.elements,ctx=axisCtx;ctx.clearRect(0,0,144,144);ctx.lineCap='round';ctx.font='bold 22px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
  const ends=axes.map(([x,y,z,label,color])=>({x:x*e[0]+y*e[1]+z*e[2],y:-(x*e[4]+y*e[5]+z*e[6]),z:x*e[8]+y*e[9]+z*e[10],label,color})).sort((a,b)=>a.z-b.z);
  for(const a of ends){const x=71+44*a.x,y=76+44*a.y;ctx.strokeStyle=ctx.fillStyle=a.color;ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(71,76);ctx.lineTo(x,y);ctx.stroke();ctx.fillText(a.label,71+59*a.x,76+59*a.y);}
  ctx.fillStyle='#484951';ctx.beginPath();ctx.arc(71,76,5,0,7);ctx.fill();
}

const minimap=$('map');
function makeMap(route,canvas,rotate,pit,noOvertaking,boundaries=[1/3,2/3]) {
  const bounds=pit?route.concat(pit.points):route;
  const x=bounds.map(point=>point.x),z=bounds.map(point=>point.z);
  const xMin=Math.min(...x),xMax=Math.max(...x),zMin=Math.min(...z),zMax=Math.max(...z);
  const centerX=(xMin+xMax)/2,centerZ=(zMin+zMax)/2;
  const centerPixelX=canvas.width*(rotate?.33:.5),halfHeight=canvas.height/2;
  const radius=Math.max(...bounds.map(point=>Math.hypot(point.x-centerX,point.z-centerZ)));
  // Use a heading-independent scale on the live map so the whole route stays visible.
  const scale=rotate?(Math.min(centerPixelX,halfHeight)-24)/radius
    :Math.min((canvas.width-40)/(xMax-xMin),(canvas.height-32)/(zMax-zMin));
  const project=(x,z)=>[(centerX-x)*scale,(centerZ-z)*scale];
  const shape=new Path2D();
  let lastX,lastY;
  route.forEach((point,i)=>{
    const [x,y]=project(point.x,point.z);
    if(i===0)shape.moveTo(x,y);
    else{
      if(route.length>1200&&Math.hypot(x-lastX,y-lastY)<.6)return;
      shape.lineTo(x,y);
    }
    lastX=x;lastY=y;
  });
  shape.closePath();
  const limits=[0,...boundaries.map(f=>Math.round(f*route.length)),route.length];
  const sectors=limits.slice(0,-1).map((from,i)=>{
    const path=new Path2D();
    for(let j=from;j<=limits[i+1];j++){
      const q=route[j%route.length];
      path[j===from?'moveTo':'lineTo'](...project(q.x,q.z));
    }
    return path;
  });
  const start=route[0],[sx,sy]=project(start.x,start.z);
  let pitShape,box,entry,exit;
  if(pit){
    pitShape=new Path2D();
    for(const [i,p] of pit.points.entries())pitShape[i?'lineTo':'moveTo'](...project(p.x,p.z));
    box=project(pit.box.x,pit.box.z);
    entry=project(pit.entry.x,pit.entry.z);
    exit=project(pit.exit.x,pit.exit.z);
  }
  let noPassShape;
  if(noOvertaking){
    const [from,to]=noOvertaking;
    noPassShape=new Path2D();
    for(let i=from;i<=to;i++){
      const p=route[i];
      noPassShape[i===from?'moveTo':'lineTo'](...project(p.x,p.z));
    }
  }
  return {shape,sectors,pitShape,noPassShape,box,entry,exit,project,centerPixelX,halfHeight,startX:sx,startY:sy,startDX:start.dz,startDY:-start.dx};
}
function drawRoute(canvas,map,heading=0,position=null) {
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.save();ctx.translate(map.centerPixelX,map.halfHeight);ctx.rotate(heading);
  ctx.lineWidth=position?7:6;ctx.strokeStyle=position?'#bac0c7':'#d0d3db';ctx.lineJoin='round';ctx.stroke(map.shape);
  const sectorColors=['#ff4955','#459cff','#ffd13b'];
  map.sectors.forEach((sector,i)=>{ctx.strokeStyle=sectorColors[i];ctx.stroke(sector);});
  if(map.pitShape){
    ctx.strokeStyle='#ffd34f';ctx.lineWidth=position?3.5:1.8;ctx.stroke(map.pitShape);
    ctx.fillStyle='#ffd34f';ctx.fillRect(map.box[0]-2.5,map.box[1]-2.5,5,5);
    for(const [marker,color] of [[map.entry,'#ffa760'],[map.exit,'#5bea9b']]){
      ctx.fillStyle=color;ctx.beginPath();ctx.arc(...marker,2.4,0,Math.PI*2);ctx.fill();
    }
  }
  ctx.strokeStyle='#ff536d';ctx.lineWidth=position?2.6:4;ctx.beginPath();
  const dx=map.startDX*(position?5:9),dy=map.startDY*(position?5:9);
  ctx.moveTo(map.startX-dx,map.startY-dy);ctx.lineTo(map.startX+dx,map.startY+dy);ctx.stroke();
  if(position){
    ctx.translate(...map.project(position.x,position.z));ctx.rotate(-heading);
    ctx.beginPath();ctx.arc(0,0,19,0,Math.PI*2);
    ctx.fillStyle='#191b21e8';ctx.fill();
    ctx.strokeStyle='#ff8d9d';ctx.lineWidth=2.5;ctx.stroke();
    ctx.beginPath();ctx.moveTo(0,-16);ctx.lineTo(12,11);ctx.lineTo(0,6);ctx.lineTo(-12,11);ctx.closePath();
    ctx.fillStyle='#ff4e68';ctx.fill();
    ctx.strokeStyle='#fff';ctx.lineWidth=2.5;ctx.stroke();
  }
  ctx.restore();
}
for(const course of timeAttackCourses){
  const card=$('track-card-template').content.firstElementChild.cloneNode(true);
  card.dataset.trackId=course.trackId;
  card.dataset.category=circuitCategory(course);
  card.querySelector('.track-card-name').textContent=circuitName(course);
  card.querySelector('[data-stat="length"]').textContent=course.length.toFixed(1)+' m';
  const widths=course.widthProfile?.map(([,width])=>width);
  const roadWidth=widths?`${Math.min(...widths).toFixed(1)}–${Math.max(...widths).toFixed(1)}`:course.width.toFixed(1);
  card.querySelector('[data-stat="width"]').textContent=roadWidth+' m';
  card.querySelector('[data-stat="difficulty"]').textContent=course.difficulty+' / 5';
  if(course.environmentType==='redBullRing'||course.worldScenery){
    const credits=document.createElement('a');
    credits.href=course.environmentType==='monaco'?'./tracks/MONACO-SOURCES.txt':course.worldScenery?'./tracks/WORLD-CIRCUIT-SOURCES.txt':'./tracks/RED-BULL-RING-SOURCES.txt';credits.target='_blank';credits.rel='noopener';
    credits.textContent=course.worldScenery?'서킷 자료 출처':'© OpenStreetMap contributors · DEM';
    credits.className='circuit-credits';card.append(credits);
  }
  const button=card.querySelector('button');
  button.onclick=()=>selectTrack(course);
  button.setAttribute('aria-label',circuitName(course)+' 선택');
  const preview=card.querySelector('canvas');
  drawRoute(preview,makeMap(course.points,preview,false,course.pitLane,course.noOvertaking,course.sectorDistances?.map(m=>m/course.length)));
  trackCards.append(card);
}
selectTrack(selectedCourse);
function lapTime(s){
  if(!Number.isFinite(s))return '—';
  const ms=Math.max(0,Math.floor(s*1000));
  return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
}
const sectorTiles=[...document.querySelectorAll('.timing-sectors li')].map(tile=>({
  tile,delta:tile.querySelector('.sector-delta'),time:tile.querySelector('.sector-time'),
}));
function signedDelta(value){
  return (value<0?'−':'+')+Math.abs(value).toFixed(3);
}
function updateSectorHUD(state){
  const finished=state.finishedSplits&&!state.invalid&&state.current<2?state.finishedSplits:null;
  const splits=finished?.splits??state.splits;
  const reference=finished?finished.reference:state.referenceSplits;
  const lastSplit=splits.length-1;
  const delta=(finished?finished.eligible:!state.invalid&&!state.pitLap)&&Number.isFinite(splits[lastSplit])&&Number.isFinite(reference?.[lastSplit])
    ? splits[lastSplit]-reference[lastSplit]:null;
  const deltaText=$('lap-delta');
  deltaText.textContent=delta===null?'—':signedDelta(delta);
  deltaText.dataset.pace=delta===null?'':delta<0?'ahead':'behind';
  $('delta-label').textContent=finished?'결승선 · 최고 랩 대비':lastSplit<0?'최고 랩 대비':'S'+(lastSplit+1)+' · 최고 랩 대비';
  $('sector-current').textContent='S'+Math.min(3,state.sectors.length+1)+' '+lapTime(state.sectorCurrent);
  const display=finished?state.lastSectors:state.sectors;
  for(const [i,{tile,delta:sectorDelta,time}] of sectorTiles.entries()){
    const entry=display[i],prior=state.lastSectors[i];
    const difference=entry&&Number.isFinite(entry.previous)?entry.time-entry.previous:null;
    time.textContent=entry?entry.time.toFixed(2):'—';
    sectorDelta.textContent=difference===null?'—':signedDelta(difference);
    tile.querySelector('.sector-last').textContent='직전 '+(prior?prior.time.toFixed(2):'—');
    tile.querySelector('.sector-best').textContent='최고 '+(state.sectorReference[i]?.toFixed(2)??'—');
    tile.dataset.pace=entry?.pace??(i===state.sectors.length?'active':'');
  }
}
const conditionReadings={
  weather:$('drive-weather'),wetness:$('drive-wetness'),air:$('drive-air-temp'),
  track:$('drive-track-temp'),aquaplaning:$('drive-aquaplaning'),
};
function updateRaceHUD() {
  const s=(formulaAttack??race).state;
  const {air,track,weather,wetness}=s.environment;
  conditionReadings.weather.textContent=weather.replaceAll('-', ' ').toUpperCase();
  conditionReadings.wetness.textContent=Math.round((s.surface.wetness??wetness)*100)+'%';
  conditionReadings.air.textContent=Math.round(air)+'°C';
  conditionReadings.track.textContent=Math.round(track)+'°C';
  conditionReadings.aquaplaning.hidden=s.tires.aquaplane<=.14;
  if(workspace.dataset.weather!==s.environment.weather){
    const weather=s.environment.weather,time=workspace.dataset.time;
    workspace.dataset.weather=weather;
    const horizon=createSky(T,workspace,weather,time);
    rain.setWeather(weather,time);
    studio.setRace(true,isMonza||isSpa||isSpielberg||isWorldCircuit,isSpa||isSpielberg||isWorldCircuit,weather,time,horizon,undefined,isSpielberg?3.6:isMonaco?1.6:1);
  }
  $('clock').textContent=lapTime(s.current);
  updateSectorHUD(s);
  $('best').textContent=lapTime(s.best);
  $('last').textContent=lapTime(s.last);
  $('speed').textContent=Math.round(s.speed);
  if(!tireHud.hidden){
    const {compound,wheels}=s.tires;
    for(const reading of tireReadings){
      const {temperature,life}=wheels[reading.wheel];
      const heat=temperatureStatus(temperature,compound);
      const remaining=clamp(life*100,0,100);
      const temperatureLabel=Math.round(temperature)+'°C';
      const lifeLabel=Math.round(remaining)+'%';
      if(reading.tile.dataset.heat!==heat)reading.tile.dataset.heat=heat;
      if(reading.temperature.textContent!==temperatureLabel)reading.temperature.textContent=temperatureLabel;
      if(reading.life.textContent!==lifeLabel)reading.life.textContent=lifeLabel;
      if(reading.gauge.value!==remaining||!reading.gauge.hasAttribute('value'))reading.gauge.value=remaining;
    }
  }
  $('lap').textContent='LAP '+String(s.lap).padStart(2,'0');
  if(!formulaAttack)stripeMaterial.color.setHex(s.tires.compound.color);
  $('tire-hud-compound').textContent=s.compound;
  const pitButton=$('open-pit');
  const available=formulaAttack?s.pitReady:Boolean(selectedCourse.pitLane);
  if(!pitTires.hidden){
    if(!available)showPitTires(false);
    else pitCancel.hidden=formulaAttack?!s.canCancelPit:!s.nextCompound;
  }
  pitButton.hidden=formulaAttack?!s.pitReady:!selectedCourse.pitLane;
  pitButton.textContent=formulaAttack?(s.pending?'PIT · '+s.pending:'PIT STOP'):s.nextCompound?'PIT STOP · '+s.nextCompound:'PIT STOP';
  if(formulaAttack){
    const target=formulaAttack.target();
    drawRoute(minimap,activeMap,target.rotation.y,target.position);
    taDRSButton.disabled=s.complete||s.drs==='off';
    taERSButton.disabled=s.complete;
    if(taDRSButton.disabled)taDRS=false;
    mark(taDRSButton,s.drs==='active');
    taDRSButton.textContent=s.drs==='active'?'DRS OPEN':s.drs==='ready'?'DRS READY':'DRS';
    mark(taERSButton,taERS);
    $('ta-energy').textContent='ERS '+Math.round(s.battery*100)+'% · '+Math.round(s.power)+' kW';
    $('notice').textContent=s.complete?'세션 완료':s.serviceRemaining?'피트 정비 중':s.pitLimiter?'PIT LIMITER · '+s.pitLimit+' km/h':
      s.pending?'피트 예약 · '+s.pending:s.invalid?'LAP INVALID':'';
    return;
  }
  const pitStatus=s.pitReady?'교체 완료 · '+s.driverKg+' kg 드라이버 · 출차 가능':s.pit&&!s.pitExitGreen?'피트 출구 적색 신호'
    :s.pitLimiter?'PIT LIMITER · '+s.pitLimit+' km/h'
    :s.pitApproach?'피트 감속 · '+s.pitLimit+' km/h':null;
  const lapStatus=s.lapKind??(s.current<2?s.lastLapKind:null);
  const violation=s.pitViolation?'PIT VIOLATION · '+s.pitViolation
    :s.invalid?'LAP INVALID':null;
  $('notice').textContent=[s.penaltyUntil>s.sessionTime?'+5.000s PENALTY':null,violation,lapStatus,pitStatus,s.nextCompound?'피트 예약 · '+s.nextCompound:null,!violation&&!s.pit&&s.offroad?'코스 이탈':null]
    .filter(Boolean).join(' · ');
  drawRoute(minimap,activeMap,car.rotation.y,car.position);
}
let previous=performance.now(),lastHUD=-100,contextLost=false;
canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault();contextLost=true;clearInput();driveAudio.setActive(false);
});
canvas.addEventListener('webglcontextrestored',()=>{
  contextLost=false;previous=performance.now();
  driveAudio.setActive(driving&&!paused&&!document.hidden);
});
window.addEventListener('pageshow',()=>{clearInput();previous=performance.now();renderBudget.reset();});
document.addEventListener('visibilitychange',()=>{clearInput();previous=performance.now();renderBudget.reset();driveAudio.setActive(driving&&!paused&&!document.hidden&&!contextLost);});
window.addEventListener('pointerup',()=>{if(driving)driveAudio.unlock();},{passive:true});
function updateFormulaTimeAttack(wallTime,dt,aspect,now){
  if(!paused){
    const input={steer:turnInput(),
      gas:inputHeld('gas'),brake:inputHeld('brake'),drs:taDRS&&!inputHeld('brake'),overtake:taERS||inputHeld('overtake')};
    if(input.brake)taDRS=false;
    formulaAttack.update(Math.min(wallTime,1),input);
    driveAudio.update(formulaAttack.state,input,dt);
  }
  if(now-lastHUD>70){lastHUD=now;updateRaceHUD();}
  return formulaAttack.updateCamera(camera,timeAttackCamera,aspect);
}
function render(now){
  const elapsed=Math.max(0,(now-previous)/1000);previous=now;
  const wallTime=elapsed>1?0:elapsed;
  if(elapsed>1){clearInput();renderBudget.reset();}
  const dt=Math.min(wallTime,.25);
  if(document.hidden||contextLost)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  const nearRoad=driving&&timeAttackCamera!=='orbit';
  const still=!driving&&!touches.size;
  const basePixels=still?(gpu?2800000:1650000):gpu?(touchDisplay?(isMonaco?1450000:1050000):2800000):isMonaco?600000:460000;
  const renderScale=renderBudget.sample(now,wallTime,gpu&&driving&&!paused);
  const viewCap=still?(gpu?2:1.55):gpu?(touchDisplay?(nearRoad?1.52:1.35):(driving?ultraGraphics.dpr:2)):.95;
  const ratio=drawingRatio(w,h,devicePixelRatio,viewCap,basePixels,driving?renderScale:1);
  // Resize immediately on rotation; otherwise wait for a meaningful change.
  const resized=w!==bufferWidth||h!==bufferHeight;
  if(resized||!appliedRatio||(now-lastRatioChange>2000&&Math.abs(ratio-appliedRatio)>.035)){
    renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);
    appliedRatio=ratio;bufferWidth=w;bufferHeight=h;lastRatioChange=now;
  }
  const aspect=w/h;let fov=33;
  camera.up.set(0,1,0);
  if(driving&&!paused)touchInput=controls.read(dt);
  const standing=!driving&&!showDriver;
  standby.update(standing,now*.001);
  if(formulaAttack)fov=updateFormulaTimeAttack(wallTime,dt,aspect,now);
  else if(driving){
    const turn=turnInput();
    const input={steer:turn,gas:inputHeld('gas'),brake:inputHeld('brake')};
    // Consume elapsed foreground time even if a software-rendered frame is slow.
    let remaining=paused?0:wallTime;while(remaining>0){const step=Math.min(.25,remaining);race.update(step,input);remaining-=step;}
    const s=race.state;
    if(!paused)driveAudio.update(s,input,dt);
    for(const pivot of car.userData.frontPivots)pivot.rotation.y=wheelSteering(s.steerAngle,pivot.position.x);
    for(const p of car.userData.wheelSpins)p.rotation.x+=paused?0:wheelSpinAngle(s.velocity*dt,.205);
    if(!paused){
      car.userData.setBrakeLight?.(input.brake);
      driver.pose(s,input,dt);
    }
    if(timeAttackCamera==='orbit'){
      updateTimeAttackOrbit(aspect);
      fov=48;
    }else fov=driver.updateCamera(camera,timeAttackCamera,aspect);
    if(now-lastHUD>43){lastHUD=now;updateRaceHUD();}
  }else if(pose==='cockpit'){
    fov=clamp(2*Math.atan(.61/(2*.504*Math.min(aspect,1.25)))*180/Math.PI,48,89)*Math.sqrt(zoom);
    fov=clamp(fov,28,105);
    camera.position.set(0,.751,-.264);
    camera.lookAt(0,.389,.245);
  }else{
    const section=pose&&pose!=='iso';
    let radius;
    if(section){
      fov=6;
      const viewW=pose==='left'||pose==='right'?2.70:1.32;
      const viewH=pose==='top'?2.70:1.13;
      const fit=Math.max(viewW/(Math.max(.45,aspect)*.83),viewH/.76);
      radius=(fit/(2*Math.tan(fov*Math.PI/360))+.14)*zoom;
    }else{
      // A long-lens studio camera calibrated to the wheels, camera hoop and
      // nose corners in the supplied three-quarter reference plate.
      const side=Math.max(0,(Math.abs(Math.sin(yaw))-.435)/.565);
      const scale=Math.min(w*.84/(855+side*255),h*.78/(632+Math.max(0,Math.abs(Math.sin(pitch))-.2)*480));
      fov=2*Math.atan(h/(2*2461*scale))*180/Math.PI;
      radius=5.41*zoom;
    }
    focus.set(0,pose==='top'?.04:.45,.23);
    if(standing){
      focus.set(.32,pose==='top'?.04:.80,.19);
      const span=Math.max(3.15/aspect,pose==='top'?3.2:2.22+Math.abs(Math.sin(pitch))*.85);
      radius=Math.max(radius,(span/(2*Math.tan(fov*Math.PI/360))+.42)*zoom);
    }
    arm.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(radius);
    camera.position.copy(focus).add(arm);camera.lookAt(focus);
  }
  if(isLookingOnboard())applyOnboardView(camera,onboardView);
  // Keep the cockpit instruments in view while giving external driving cameras a tighter near plane.
  const near=!driving?.035:timeAttackCamera==='onboard'?.075:timeAttackCamera==='tcam'?.12:.24;
  if(camera.fov!==fov||camera.aspect!==aspect||camera.near!==near){
    Object.assign(camera,{fov,aspect,near});
    camera.updateProjectionMatrix();
  }
  studio.follow(formulaAttack?.target());camera.updateMatrixWorld();
  if(formulaAttack)formulaAttack.updateScenery(camera.position,timeAttackCamera);
  else if(driving)race.updateScenery(camera.position);
  else drawAxis();
  renderer.render(scene,camera);
  if(driving)rain.draw(now,w,h,paused);
}
renderer.setAnimationLoop(render);
