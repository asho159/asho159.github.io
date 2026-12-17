// 2025 FIA circuit and escape-road plans, Autodromo grandstand map and park aerials.
// Stationing and off-track dimensions are fitted to the existing game centerline.
export const monzaRunoff = [
  // material, side, [station, inner offset, outer offset] in metres
  ['asphalt', 1, [[571,6.4,6.4],[603,5.8,14],[651,5.8,27],[698,6.4,18],[726,6.7,28],[755,7,26],[789,7,7]]],
  ['gravel', 1, [[575,15,15],[606,14,32],[655,27,39],[700,18,30],[740,7,7]]],
  ['gravel', -1, [[656,6.1,6.1],[665,6.1,8.6],[696,6.6,9.1],[707,6.7,6.7]]],
  ['asphalt', -1, [[1765,6.6,6.6],[1806,6.3,15],[1850,6.2,24],[1912,6.5,18],[1948,7,7]]],
  ['gravel', -1, [[1781,13,13],[1811,15,26],[1852,24,34],[1909,19,31],[1941,10,10]]],
  ['gravel', -1, [[1848,6.4,6.4],[1856,6.3,8.8],[1888,6.3,8.8],[1896,6.4,6.4]]],
  ['gravel', 1, [[2144,6.8,6.8],[2191,7,21],[2245,7,37],[2290,7,30],[2336,8,8]]],
  ['gravel', 1, [[2480,7,7],[2528,7,21],[2574,7,37],[2610,7,28],[2661,8,8]]],
  ['asphalt', -1, [[3550,6.5,6.5],[3605,6.5,16],[3660,6.2,20],[3710,6.4,14],[3744,6.5,6.5]]],
  ['gravel', -1, [[3555,11,11],[3607,16,32],[3661,20,36],[3720,14,26],[3775,10,10]]],
  ['gravel', 1, [[3680,7,7],[3722,7,22],[3764,7,28],[3802,7,7]]],
  ['gravel', -1, [[3750,7,7],[3801,7,26],[3853,7,32],[3907,9,9]]],
  ['asphalt', 1, [[4768,7,7],[4802,6.7,11],[4878,7.1,14],[5002,7.1,13],[5120,7,7]]],
  ['gravel', 1, [[4775,9,9],[4810,11,26],[4885,14,43],[4980,13,47],[5050,11,36],[5137,7,7]]],
];

export const monzaTireWalls = [
  [590,682,1],[1800,1910,-1],[2191,2275,1],[2524,2610,1],[3600,3700,-1],[3820,3860,-1],[4840,5070,1],
];

export function monzaBarrierFace(distance,side){
  return monzaTireWalls.some(([from,to,wallSide])=>side===wallSide&&distance>=from&&distance<=to)?.92:.18;
}

export const monzaStands = [
  // Station, side, lateral offset, length, rows, roof
  [5760,1,33,72,11,true],[55,1,34,102,14,true],[158,1,33,64,10,true],
  [260,1,32,70,9,false],[528,1,29,54,8,false],[710,1,48,75,13,true],
  [775,-1,26,60,8,false],[1789,-1,37,47,7,false],[1905,-1,43,43,8,false],
  [2619,-1,25,40,7,false],[3524,-1,25,48,8,false],[3590,-1,43,52,10,false],
  [3909,-1,39,77,10,true],[3950,1,25,42,7,false],
  [4640,1,26,52,8,false],[4720,1,27,62,9,true],[4792,1,38,56,9,true],
  [4960,-1,26,56,8,false],[5215,-1,28,65,8,false],
];

export const monzaPosts = [
  [235,1,'0.4'],[596,1,'1'],[734,-1,'2'],[1055,1,'2.3'],[1500,-1,'3.2'],
  [1791,-1,'4'],[1953,-1,'5'],[2210,1,'5.1'],[2507,1,'6'],[2667,1,'6.2'],
  [3050,1,'7.2'],[3440,-1,'7.6'],[3610,-1,'8'],[3760,1,'8.2'],[3895,-1,'9'],
  [4410,1,'10'],[4810,1,'11'],[5110,1,'11.5'],[5490,1,'12'],
];

export function sectionValue(anchors,distance){
  for(let i=1;i<anchors.length;i++){
    const [end,inner,outer]=anchors[i];
    if(distance>end)continue;
    const [start,a,b]=anchors[i-1],t=Math.max(0,(distance-start)/(end-start));
    return [a+(inner-a)*t,b+(outer-b)*t];
  }
  return anchors.at(-1).slice(1);
}

function makeBarriers(course){
  const {points,length}=course,count=points.length;
  const spacing=length/count;
  const limits=[new Float32Array(count),new Float32Array(count)];
  for(const side of [-1,1]){
    const values=limits[Number(side>0)];
    for(const [i,p] of points.entries()){
      const distance=i*spacing;
      const a=points[(i+count-1)%count],b=points[(i+1)%count];
      const turn=Math.atan2(b.dx*a.dz-a.dx*b.dz,a.dx*b.dx+a.dz*b.dz);
      let target=side<0?13:15;
      for(const [,runSide,anchors] of monzaRunoff){
        if(runSide!==side||distance<anchors[0][0]-45||distance>anchors.at(-1)[0]+45)continue;
        const edge=sectionValue(anchors,distance)[1]+2.2;
        const blend=Math.max(0,Math.min(1,1+(distance-anchors[0][0])/45,1+(anchors.at(-1)[0]-distance)/45));
        target=Math.max(target,target+(edge-target)*blend);
      }
      if(turn*side>0)target=Math.min(target,Math.max(p.halfWidth+2.7,2*spacing/Math.abs(turn)*.82));
      values[i]=target;
    }
  }
  return limits;
}

const barriers=new WeakMap();
export function monzaBarrier(course,distance,side){
  if(!barriers.has(course))barriers.set(course,makeBarriers(course));
  const values=barriers.get(course)[Number(side>0)],count=values.length;
  const index=((distance%course.length+course.length)%course.length)/course.length*count;
  const i=Math.floor(index)%count,t=index-Math.floor(index);
  return values[i]+(values[(i+1)%count]-values[i])*t;
}
