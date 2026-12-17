// Keep geometry, view distance and texture filtering independent of resolution.
// Long windows and discrete steps prevent framebuffer reallocations every frame.
export function createRenderBudget(touch=false){
  let scale=1,average=1/60,samples=0,last=0;
  return {
    sample(now,seconds,active=true){
      if(!active||seconds<=0||seconds>.12){samples=0;last=now;return scale;}
      average+=(seconds-average)*.035;samples++;
      if(now-last<2000||samples<30)return scale;
      last=now;samples=0;
      if(average>1/42)scale=Math.max(touch?.65:.75,Math.round((scale-.1)*100)/100);
      else if(average<1/58)scale=Math.min(1.25,Math.round((scale+.05)*100)/100);
      return scale;
    },
    reset(){average=1/60;samples=0;last=0;},
    get scale(){return scale;}
  };
}
export function drawingRatio(width,height,dpr,cap,pixels,scale=1){
  if(!(width>0&&height>0))return 1;
  return Math.max(.5,Math.min(dpr||1,cap,Math.sqrt(pixels*scale/(width*height))));
}
