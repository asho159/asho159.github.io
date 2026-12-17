const clamp=(n,min=-1,max=1)=>Math.min(max,Math.max(min,n));
const key='scud.controls.v1';
export function bindControls(doc,enabled){
  const get=id=>doc.getElementById(id), mode=get('steer-mode'),gain=get('steer-gain');
  const buttons=[...doc.querySelectorAll('#drive button[data-key]')];
  const pedals={gas:get('gas-mode'),brake:get('brake-mode')};
  const active=new Map();
  let steering=0,sensitivity=1;
  try{
    const stored=JSON.parse(localStorage.getItem(key));
    if(['BUTTON','DRAG','STEERING WHEEL'].includes(stored?.mode))mode.value=stored.mode;
    for(const name of Object.keys(pedals)){
      if(stored?.[name]==='BUTTON')pedals[name].value='BUTTON';
    }
    if(Number.isFinite(stored?.gain))gain.value=clamp(stored.gain,50,150);
  }catch{}
  function value(name){
    let n=0;
    for(const p of active.values())if(p.name===name)n=Math.max(n,p.value);
    return n;
  }
  function paint(){
    for(const b of buttons){
      const name=b.dataset.key;
      if(name==='gas'||name==='brake'){
        const percent=Math.round(value(name)*100)+'%';
        b.style.setProperty('--level',percent);
        b.querySelector('output').textContent=percent;
      }else if(name==='wheel'||name==='drag'){
        b.style.setProperty('--turn',steering);
      }else b.classList.toggle('held',!!value(name));
    }
  }
  function reset(){active.clear();steering=0;paint();}
  function configure(){
    reset();
    sensitivity=Number(gain.value)/100;
    get('gain-label').textContent=gain.value+'%';
    for(const b of buttons){
      const name=b.dataset.key;
      if(pedals[name]){
        const button=pedals[name].value==='BUTTON';
        b.dataset.mode=pedals[name].value;
        const label=name==='gas'?'가속':'브레이크';
        b.setAttribute('aria-label',label+(button?', 누르는 동안 100%':', 위로 드래그')+(name==='brake'?', 정차 후 유지하면 후진':''));
        continue;
      }
      b.hidden=mode.value!==({drag:'DRAG',wheel:'STEERING WHEEL'}[name]||'BUTTON');
    }
    try{localStorage.setItem(key,JSON.stringify({mode:mode.value,gain:Number(gain.value),gas:pedals.gas.value,brake:pedals.brake.value}));}catch{}
  }
  pedals.gas.onchange=pedals.brake.onchange=mode.onchange=gain.oninput=configure;
  configure();
  function sample(dt){
    const prev=steering;
    const analog=[...active.values()].find(p=>p.name==='wheel'||p.name==='drag');
    const direction=value('right')-value('left');
    if(analog)steering=analog.value;
    else if(direction)steering=direction*Math.min(1,Math.max(0,direction*steering)+dt*14*sensitivity);
    else steering=Math.sign(steering)*Math.max(0,Math.abs(steering)-dt*7)||0;
    if(prev!==steering)paint();
    return steering;
  }
  for(const b of buttons){
    const name=b.dataset.key;
    b.onpointerdown=e=>{
      if(!enabled()||e.button!==0||b.hidden)return;
      e.preventDefault();
      if([...active.values()].some(p=>p.name===name))return;
      const {left,top,width,height}=b.getBoundingClientRect();
      const cx=left+width/2,cy=top+height/2;
      b.setPointerCapture(e.pointerId);
      active.set(e.pointerId,{name,x:e.clientX,y:e.clientY,cx,cy,width,height,
        angle:Math.atan2(e.clientY-cy,e.clientX-cx),value:name==='left'||name==='right'||b.dataset.mode==='BUTTON'?1:0});
      paint();
    };
    b.onpointermove=e=>{
      const p=active.get(e.pointerId);
      if(!p||p.name!==name)return;
      e.preventDefault();
      if(name==='drag')p.value=clamp((e.clientX-p.x)*sensitivity/(p.width*.4));
      if(name==='wheel'){
        const x=e.clientX-p.cx,y=e.clientY-p.cy;
        if(Math.hypot(x,y)<p.width*.09){p.angle=null;return;}
        const a=Math.atan2(y,x),delta=p.angle===null?0:a-p.angle;
        p.value=clamp(p.value+Math.atan2(Math.sin(delta),Math.cos(delta))*sensitivity/(Math.PI*.75));
        p.angle=a;
      }
      if(b.dataset.mode==='DRAG')p.value=clamp((p.y-e.clientY)/(p.height*.8),0,1);
      sample(0);paint();
    };
    b.onpointercancel=b.onpointerup=b.onlostpointercapture=e=>{
      if(active.delete(e.pointerId))paint();
    };
  }
  function read(dt){
    return {steer:sample(dt),gas:value('gas'),brake:value('brake')};
  }
  return {read,reset};
}
