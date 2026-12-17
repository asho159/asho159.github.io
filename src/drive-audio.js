import {readAssets} from "./game-assets.js";
// The loops retain the recorded GCS-30 tone. Wheel speed is used as a
// input to an audio-only gearbox.
const SAMPLES=[
  ['SCUD_acceleration',457],['SCUD_top_speed_loop',630],['SCUD_deceleration',633],
  ['SCUD_air',0],['SCUD_road',0],
];
const clamp=(x,min=0,max=1)=>Math.max(min,Math.min(max,x));

const UPSHIFT=[.16,.29,.43,.58,.74];
const DOWNSHIFT=[.115,.23,.36,.50,.65];
const MIN_GEAR_TIME=.5;
const SHIFT_DURATION=.20;

export function createGearbox(topKph){
  let gear=0,held=MIN_GEAR_TIME;
  return {
    update(speed,throttle,acceleration,dt){
      const progress=speed*3.6/topKph;
      const previous=gear;
      held+=dt;
      if(held>=MIN_GEAR_TIME){
        if(gear<5&&progress>=UPSHIFT[gear]+(throttle?0:.025)&&acceleration>.12)gear++;
        else if(gear>0&&progress<DOWNSHIFT[gear-1])gear--;
        if(gear!==previous)held=0;
      }
      const from=gear?DOWNSHIFT[gear-1]:0;
      const to=UPSHIFT[gear]??1;
      const rev=clamp((progress-from)/(to-from),0,1.1);
      // The EV recording keeps a speed-dependent tone, with a smaller shift
      // in pitch within each virtual gear.
      const base=374+174*Math.log1p(4*clamp(progress,0,1.15))/Math.log(5);
      return {gear:gear+1,shift:gear-previous,pitch:base+84*rev};
    },
  };
}

// Blend the tail into the head and loop from the end of the blend.
// The recorded loops keep playing through gear changes.
function prepareLoop(buffer){
  const overlap=Math.min(Math.round(buffer.sampleRate*.012),Math.floor(buffer.length/4));
  for(let channel=0;channel<buffer.numberOfChannels;channel++){
    const samples=buffer.getChannelData(channel);
    for(let i=0;i<overlap;i++){
      const t=i/overlap,index=samples.length-overlap+i;
      samples[index]=samples[index]*(1-t)+samples[i]*t;
    }
  }
  return overlap/buffer.sampleRate;
}

export const DEFAULT_AUDIO = {volume:.70,motor:1,air:.40,road:.60,muted:false};

export function createDriveAudio(){
  let context,master,loading,voices=[];
  let active=false,previousSpeed=null,acceleration=0,rumble=0,shiftElapsed=SHIFT_DURATION;
  let settings={...DEFAULT_AUDIO},gearbox=createGearbox(80);
  try {
    const saved=JSON.parse(localStorage.getItem('scud-drive-audio'));
    for(const key of ['volume','motor','air','road']){
      if(Number.isFinite(saved?.[key]))settings[key]=clamp(saved[key]);
    }
    settings.muted=saved?.muted===true;
  } catch {}
  function level(){
    if(master)master.gain.setTargetAtTime(active&&!settings.muted?settings.volume:0,context.currentTime,.035);
  }
  function setPreferences(changes){
    settings={...settings,...changes};
    level();
    try { localStorage.setItem('scud-drive-audio',JSON.stringify(settings)); } catch {}
  }
  function unlock(){
    const AudioContext=globalThis.AudioContext??globalThis.webkitAudioContext;
    if(!AudioContext)return;
    try {
      if(!context){
        context=new AudioContext();
        master=context.createGain();
        master.gain.value=0;
        master.connect(context.destination);
      }
      // Called directly in the user gesture, before any fetch or decode.
      if(context.state!=='running')context.resume().catch(()=>{});
      if(loading||voices.length)return;
      loading=readAssets("audio").then(files=>
        Promise.all(SAMPLES.map(([name])=>context.decodeAudioData(files[name])))
      ).then(buffers=>{
        voices=buffers.map(buffer=>{
          const gain=context.createGain(),source=context.createBufferSource();
          source.buffer=buffer;
          source.loop=true;
          source.loopStart=prepareLoop(buffer);
          gain.gain.value=0;
          source.connect(gain).connect(master);
          source.start(0,source.loopStart);
          return {source,gain};
        });
      }).catch(()=>{}).finally(()=>{loading=null;});
    } catch {}
  }
  function resetGears(topKph){
    gearbox=createGearbox(topKph);
    shiftElapsed=SHIFT_DURATION;
    previousSpeed=null;
    acceleration=0;
  }
  function setActive(value){
    active=value;
    previousSpeed=null;
    acceleration=0;
    rumble=0;
    level();
    if(!active){
      shiftElapsed=SHIFT_DURATION;
      for(const {gain} of voices)gain.gain.setTargetAtTime(0,context.currentTime,.045);
    }
  }
  function update(state,input,dt){
    if(!active||!voices.length||dt<=0)return;
    const speed=Math.abs(state.velocity);
    const measured=previousSpeed===null?0:(speed-previousSpeed)/dt;
    previousSpeed=speed;
    acceleration+=(clamp(measured,-20,10)-acceleration)*(1-Math.exp(-dt*8));

    const throttle=input.gas&&!input.brake;
    const build=throttle?clamp(.07+.11*acceleration,0,.34)*clamp((speed-1)/5):0;
    const fade=input.brake?clamp(speed/5):clamp((-acceleration-.8)/4);
    const lift=.34*fade*(1-build);
    const steady=1-build-lift;
    const moving=clamp(speed/5);
    const {pitch,shift}=gearbox.update(speed,throttle,acceleration,dt);
    // Shape one brief dip in the running motor sound per gear change.
    if(shift&&speed>1.8)shiftElapsed=0;
    shiftElapsed=Math.min(SHIFT_DURATION,shiftElapsed+dt);
    const shiftDip=.13*Math.sin(Math.PI*shiftElapsed/SHIFT_DURATION)**2;
    const motor=moving*(.49+(throttle?.10:0))*(1-shiftDip);
    const aero=clamp(speed/59,0,1.22);
    const tireLoad=clamp(Math.abs(state.steerAngle)*2+Number(Boolean(input.brake))*.35);
    rumble=(rumble+speed*dt/.34)%1;
    const surface=state.onCurb?.24+.105*Math.cos(rumble*2*Math.PI):state.offroad?.23:0;
    const gains=[motor*build,motor*steady,motor*lift,.24*aero*aero,
      moving*(.045+.1*aero+.13*tireLoad*aero+surface)];
    const now=context.currentTime;
    for(const [i,{source,gain}] of voices.entries()){
      const tone=SAMPLES[i][1];
      const rate=tone?clamp(pitch/tone,.56,1.83):.82+.27*aero;
      source.playbackRate.setTargetAtTime(rate,now,.10);
      gain.gain.setTargetAtTime(gains[i]*(tone?settings.motor:i===3?settings.air:settings.road),now,tone?.055:.11);
    }
  }
  return {unlock,setActive,setPreferences,resetGears,update,get settings(){return settings;}};
}
