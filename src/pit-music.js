// Original procedural pit-lane theme. No sampled or third-party music.
// The loop is intentionally generated in WebAudio so the game ships with no
// copyrighted recording or external music file.
export function createPitMusic(button){
  const AudioContext=globalThis.AudioContext||globalThis.webkitAudioContext;
  let context,master,timer,step=0,playing=false;
  const bass=[55,55,65.41,55,73.42,65.41,82.41,73.42];
  const lead=[220,0,261.63,293.66,329.63,293.66,261.63,220,246.94,293.66,329.63,392,329.63,293.66,261.63,220];
  const beatLength=.16;
  function tone(frequency,start,duration,type,volume,detune=0){
    if(!frequency)return;
    const oscillator=context.createOscillator(),gain=context.createGain();
    oscillator.type=type;oscillator.frequency.setValueAtTime(frequency,start);
    oscillator.detune.value=detune;
    gain.gain.setValueAtTime(.0001,start);
    gain.gain.exponentialRampToValueAtTime(volume,start+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
    oscillator.connect(gain).connect(master);
    oscillator.start(start);oscillator.stop(start+duration+.02);
  }
  function beat(){
    if(!playing)return;
    const now=context.currentTime+.025;
    const bar=step%16;
    tone(bass[bar%8],now,.14,'sawtooth',.075,-7);
    tone(bass[bar%8],now,.12,'sawtooth',.045,7);
    tone(lead[bar],now,.11,'square',.034);
    if(bar%4===0)tone(110,now,.075,'sine',.11);
    if(bar%2===1)tone(880,now,.025,'triangle',.018);
    if(bar===7||bar===15)tone(146.83,now,.06,'triangle',.04);
    step++;
  }
  async function toggle(){
    if(!AudioContext){button.disabled=true;return;}
    if(!context){
      context=new AudioContext();
      master=context.createGain();master.gain.value=.26;
      master.connect(context.destination);
    }
    if(playing){playing=false;clearInterval(timer);await context.suspend();}
    else{await context.resume();playing=true;beat();timer=setInterval(beat,beatLength*1000);}
    button.setAttribute('aria-pressed',String(playing));
    button.textContent=playing?'Ⅱ  음악 끄기':'▶  음악 재생';
  }
  button.addEventListener('click',toggle);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)toggle();});
}
