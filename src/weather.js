// Rendering presets only. Race and tire simulation do not consume these values.
export const WEATHER={
  clear:{fog:0xb9cad0,visibility:1,sun:2.55,ambient:1.28,rim:.42,reflection:.70,shadow:1,drops:0},
  cloudy:{fog:0xb1bbc1,visibility:.84,sun:1.12,ambient:1.35,rim:.36,reflection:.62,shadow:.82,drops:0},
  'light-rain':{fog:0x9faeb7,visibility:.58,sun:.63,ambient:1.15,rim:.29,reflection:.51,shadow:.69,drops:100},
  'heavy-rain':{fog:0x7d8e9a,visibility:.31,sun:.26,ambient:.85,rim:.19,reflection:.42,shadow:.56,drops:220},
};

export const TIMES={
  morning:{direction:[-7,3.15,-4.7],sun:1.03,ambient:.92,color:0xffe1b1,sky:0x82abc8,horizon:0xd4dce1,disc:'25% 25%'},
  afternoon:{direction:[-3.4,6,4],sun:1,ambient:1,color:0xffedd6,sky:0x6493bb,horizon:0xbed1d9,disc:'74% 15%'},
  sunset:{direction:[7.7,2.35,4],sun:.76,ambient:.77,color:0xffac71,sky:0x5e617e,horizon:0xefac79,disc:'76% 41%'},
  night:{direction:[5,4,-6],sun:.095,ambient:.57,color:0x83aef9,sky:0x10192c,horizon:0x3c4d6d,disc:'81% 24%'},
};

export function blendRaceWeather(T,cloud){
  const stops=[[0,WEATHER.clear],[.62,WEATHER.cloudy],[.79,WEATHER['light-rain']],[.94,WEATHER['heavy-rain']]];
  const index=stops.findIndex(([opacity])=>opacity>=cloud);
  const upper=index<0?stops.length-1:Math.max(1,index);
  const [lo,a]=stops[upper-1],[hi,b]=stops[upper];
  const t=T.MathUtils.clamp((cloud-lo)/(hi-lo),0,1);
  const result={fog:new T.Color(a.fog).lerp(new T.Color(b.fog),t).getHex()};
  for(const key of ['visibility','sun','ambient','rim','reflection','shadow'])result[key]=T.MathUtils.lerp(a[key],b[key],t);
  return result;
}

export function createSky(T,workspace,weather,time,blend){
  const hour=TIMES[time],preset=blend?.preset??WEATHER[weather];
  const night=time==='night',clear=weather==='clear';
  const cover=blend?.cloud??Number(!clear);
  const sky=new T.Color(hour.sky),horizon=new T.Color(hour.horizon);
  if(cover>0){
    const gray=new T.Color(preset.fog);
    sky.lerp(gray,(night?.085:time==='sunset'?.23:.38)*cover).multiplyScalar(1-(night?.32:.22)*cover);
    horizon.lerp(gray,(night?.13:time==='sunset'?.29:.70)*cover).multiplyScalar(night?1-.28*cover:1);
  }
  const cloud=horizon.clone().lerp(sky,.13+.32*cover);
  workspace.style.setProperty('--sky','#'+sky.getHexString());
  workspace.style.setProperty('--sky-horizon','#'+horizon.getHexString());
  workspace.style.setProperty('--cloud','#'+cloud.getHexString()+Math.round(194+51*cover).toString(16));
  workspace.style.setProperty('--disc-position',hour.disc);
  workspace.style.setProperty('--disc-color',night?'#dce6fb':time==='sunset'?'#ffce87':'#fff6d7');
  workspace.style.setProperty('--disc-glow',night?'#8998bd3d':time==='sunset'?'#ffa55a72':'#fff1cd55');
  workspace.style.setProperty('--show-disc',String(1-Math.min(1,cover*1.45)));
  return horizon;
}

export function createRain(canvas){
  const context=canvas.getContext('2d');
  const drops=Array.from({length:WEATHER['heavy-rain'].drops},()=>({
    x:Math.random(),y:Math.random(),scale:.65+Math.random()*.75,
  }));
  let count=0,lastFrame=0,night=false;

  function setWeather(weather,time){
    night=time==='night';
    count=context?WEATHER[weather]?.drops??0:0;
    canvas.hidden=count===0;
    lastFrame=0;
  }
  function draw(now,width,height,paused){
    if(!count)return;
    const scale=Math.min(1,480/height,850/width);
    const w=Math.round(width*scale),h=Math.round(height*scale);
    if(canvas.width!==w||canvas.height!==h){
      canvas.width=w;canvas.height=h;
      lastFrame=0;
    }
    if(lastFrame&&(paused||now-lastFrame<32))return;
    const dt=lastFrame?Math.min((now-lastFrame)/1000,.07):0;
    lastFrame=now;
    const heavy=count===WEATHER['heavy-rain'].drops;
    const slant=heavy?.31:.20;
    context.clearRect(0,0,w,h);
    context.strokeStyle=night?(heavy?'rgba(186,210,247,.44)':'rgba(183,210,246,.34)')
      :heavy?'rgba(222,239,249,.36)':'rgba(231,244,250,.34)';
    context.lineWidth=heavy?1.15:.85;
    context.beginPath();
    for(let i=0;i<count;i++){
      const drop=drops[i];
      const fall=dt*(heavy?2.05:1.50)*drop.scale;
      drop.y+=fall;
      drop.x+=fall*slant*h/w;
      if(drop.y>1.08){drop.y=-.08;drop.x=Math.random();}
      if(drop.x>1.05)drop.x=-.05;
      const x=drop.x*w,y=drop.y*h,length=Math.max(4,h*(heavy?.039:.027))*drop.scale;
      context.moveTo(x,y);
      context.lineTo(x-length*slant,y-length);
    }
    context.stroke();
  }
  canvas.hidden=true;
  return {setWeather,draw,setIntensity(value){
    if(!context)return;
    count=Math.min(drops.length,Math.round(value*drops.length/.90));
    canvas.hidden=count===0;
    if(!count)lastFrame=0;
  }};
}
