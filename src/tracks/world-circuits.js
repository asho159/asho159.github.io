import {CIRCUIT_DATA} from './world-circuit-data.js';
import {MONACO_CENTRELINE,MONACO_WIDTHS,MONACO_TURNS,MONACO_KERBS,MONACO_DRS,
  MONACO_SECTORS,MONACO_PIT,MONACO_TUNNEL,MONACO_PORTIER_COVER,monacoRoadHeight} from './monaco-course.js?v=27';

// The geographic data is east/north. The game uses +Z forward, +Y up and
// screen-right towards -X when facing north. Reflect east consistently for
// the route, aerial scenery and explicitly surveyed pit-lane points.
export const westFromEast=east=>-east;

// FIA detection and activation offsets are projected against the corresponding
// turns on each sampled centreline. Ends are placed at the braking approach.
// The event drawings and source coordinate licensing are in WORLD-CIRCUIT-SOURCES.txt.
const specifications=[
  {type:'bahrain',name:'BAHRAIN',number:7,length:5412,width:14,control:5243,grid:263,
    sector:[1803,4012],pit:[-1,-380,565],drs:[[692,997,1512],[2638,2820,3438],[4808,5298,715]],desert:true},
  {type:'suzuka',name:'SUZUKA',number:8,length:5807,width:12,control:5570,grid:325,
    sector:[2161,4721],pit:[-1,-296,575],drs:[[5085,5707,833]]},
  {type:'imola',name:'IMOLA',number:9,length:4909,width:11.5,control:4652,grid:199,
    sector:[1813,3415],pit:[-1,-330,630],drs:[[4000,20,910]]},
  // Monaco’s start and control share the same cross-section on Boulevard Albert Ier.
  {type:'monaco',name:'MONACO',number:10,length:3337,width:9.5,control:0,grid:0,
    sector:MONACO_SECTORS,pit:[-1,-355,268],drs:[MONACO_DRS],street:true},
  {type:'silverstone',name:'SILVERSTONE',number:11,length:5891,width:13,control:3032,grid:94,
    sector:[1924,4261],pit:[-1,-438,520],drs:[[881,1294,1991],[3759,4211,5035]]},
  {type:'singapore',name:'SINGAPORE',number:12,length:4927,width:11,control:4794,grid:107,reverse:true,
    sector:[1628,3464],pit:[1,-160,475],
    drs:[[741,1050,1770],[2954,3165,3610],[2954,3754,4317],[4527,4865,407]],street:true},
  {type:'abuDhabi',name:'ABU DHABI',number:13,length:5281,width:13,control:5164,grid:111,
    sector:[1180,3487],pit:[-1,-93,672],drs:[[1150,1735,2600],[2779,2941,3570]],desert:true},
];

// The FIA pit map places the limiter before the tunnel and the merge
// on the left beyond Turn 2. Covered ramp levels are estimated from the
// elevation of the surface deck; the drawing does not give tunnel grades.
const abuDhabiPit={
  side:-1,width:9.2,limit:80,policedGates:true,
  path:[[-210,6.5],[-164,13.1],[-90,16],[-32,16],[94,16],[158,16],
    [203,0,203,11.5,-3.2],[232,0,231.8,16,-5.7],[257,0,251.2,31,-8.15],
    [281,0,253,55,-8.35],[309,0,244,82,-7.6],[335,0,246,108,-6.8],
    [369,0,243,144,-3.5],[419,0,235,192,-.72],[465,-10],[515,-9],[555,0]],
  lines:[-202,-162,0,203,369,555],box:12,start:79,garageRange:[-93,118],
  tunnel:[252,314],
};

// The Wing pit lane bypasses the final corners rather than following the
// old National pit straight. The absolute points are in the aerial datum.
const silverstonePit={
  side:-1,width:9.2,limit:80,policedGates:true,
  path:[[-438,6.5],[-323,0,-442.4,-1371.6],[-190,0,-514.3,-1279.7],
    [-100,0,-536.1,-1216.6],[-38,0,-507.4,-1166.5],[95,0,-434.2,-1058.9],
    [300,0,-327.9,-885.7],[364,0,-284,-851.7],[428,0,-225.3,-849.3],[520,6.5]],
  lines:[-420,-180,0,285,364,520],box:80,start:94,garageRange:[-45,220],
};

const lineProfiles={
  bahrain:{apexDelay:.8,widthScale:.64,brakeScale:.84,preview:.45},
  suzuka:{apexDelay:.8,widthScale:.64,brakeScale:.84,preview:.45},
  imola:{apexDelay:1.3,widthScale:.60,brakeScale:.77,preview:.47},
  monaco:{apexDelay:1.1,widthScale:.51,brakeScale:.79,preview:.49},
  silverstone:{apexDelay:.8,widthScale:.64,brakeScale:.84,preview:.45},
  singapore:{apexDelay:1.3,widthScale:.60,brakeScale:.77,preview:.47},
  abuDhabi:{apexDelay:.8,widthScale:.64,brakeScale:.84,preview:.45},
};

function projectPit(layout,stationShift){
  return {...layout,
    path:layout.path.map(([station,offset,x,z,y])=>[station+stationShift,offset,x===undefined?x:westFromEast(x),z,y]),
    lines:layout.lines.map((station,index)=>index===2?0:station+stationShift),box:layout.box+stationShift,
    garageRange:layout.garageRange?.map(station=>station+stationShift),
    tunnel:layout.tunnel?.map(station=>station+stationShift),
  };
}

export const WORLD_CIRCUITS=specifications.map(({type,name,number,length,width,sector,pit,drs,street,desert,control,grid,reverse})=>{
  const {points,origin,extent,source}=CIRCUIT_DATA[type];
  const [side,entry,exit]=pit;
  const laneOffset=street?10.4:16;
  const directed=reverse?[points[0],...points.slice(1).reverse()]:points;
  const pitLayout=type==='abuDhabi'?projectPit(abuDhabiPit,117):type==='silverstone'?projectPit(silverstonePit,0):
    type==='monaco'?MONACO_PIT:{side,width:9.2,limit:80,
      path:[[entry,width*.5],[entry+48,laneOffset*.82],[grid-87,laneOffset],[grid-33,laneOffset],
        [grid+74,laneOffset],[exit-38,laneOffset*.9],[exit,width*.49]],
      lines:[entry+8,entry+(type==='suzuka'||type==='singapore'?63:48),0,exit-48,exit-27,exit],
      box:grid,garageRange:[grid-72,grid+78],policedGates:true};
  return {
    trackId:'world-'+type, number:String(number).padStart(2,'0'),name,
    lineProfile:lineProfiles[type],
    description:'2025 F1 · '+(street?'시가지 서킷':'그랑프리 서킷'),
    circuitInfo:{name,source:'https://github.com/bacinger/f1-circuits/blob/master/circuits/'+source+'.geojson'},
    available:true,category:'f1',environmentType:type,width,difficulty:street?5:4,elevation:true,grandPrixPerformance:true,
    worldScenery:{street:Boolean(street),desert:Boolean(desert),origin,extent},
    strictTiming:true,reportedLength:length,sampleCount:Math.ceil(length/3.25),
    controlPoints:type==='monaco'?MONACO_CENTRELINE:directed.map(([x,z,y])=>[westFromEast(x),z,y]),
    controlShift:control,geometryVersion:type==='monaco'?4:3,
    ...(type==='monaco'?{stationHeight:monacoRoadHeight,roadTunnel:MONACO_TUNNEL,timeAttackStartBehindLine:6,
      pitMergeDistance:10,portierCover:MONACO_PORTIER_COVER}:
      type==='abuDhabi'?{pitMergeDistance:38}:type==='suzuka'?{roadBridge:[4900,4953]}:{}),
    startPosition:[0,.018,0],startHeading:null,gridStartDistance:grid,
    sectorDistances:sector,checkpoints:[.14,.29,.45,.60,.79,.93],
    widthProfile:type==='monaco'?MONACO_WIDTHS:[[0,width],[length*.12,width-.5],[length*.43,width-.7],[length*.72,width+.5],[length,width]],
    drs:drs.map(([detect,start,end])=>({detect,start,end})),
    pitApproachDistance:type==='monaco'?18:type==='suzuka'?32:undefined,
    pitLayout:{...pitLayout,start:grid},
    environmentConfig:{corners:[],gravel:[],rails:[],paintedVerge:[],rubber:[],brakingZones:[]},
  };
});

// Sample the existing spline to locate turns and use their measured curvature
// for kerbs, braking zones, and the standard GP line optimizer.
export function worldCircuitEnvironment(track,points,length){
  if(track.environmentType==='monaco'){
    const corners=MONACO_TURNS.map(([name,from,to,side])=>[name,from,to,side]);
    return {...track.environmentConfig,corners,kerbs:MONACO_KERBS,
      rubber:MONACO_KERBS.map(([from,to,side])=>[from,to,side*.39]),
      // Outside escape pavement visible in the Sainte Dévote, Mirabeau and harbour footage.
      runoff:[
        ['asphalt',1,[[202,5.2,5.5],[211,5.1,11.1],[225,5.2,12],[241,5.3,5.5]]],
        ['asphalt',1,[[1120,4.4,4.6],[1129,4.4,8.8],[1145,4.5,9.6],[1158,4.6,4.8]]],
        ['asphalt',1,[[2103,4.5,4.7],[2120,4.5,8.7],[2143,4.5,9.6],[2150,4.6,4.8]]],
      ],brakingZones:[],
    };
  }
  const spacing=length/points.length;
  const pad=5;
  const runs=[];
  for(let i=pad;i<points.length-pad;i++){
    const a=points[i-pad],b=points[i+pad];
    const curvature=Math.atan2(a.dz*b.dx-a.dx*b.dz,a.dx*b.dx+a.dz*b.dz)/(pad*2*spacing);
    if(Math.abs(curvature)<.008)continue;
    const side=Math.sign(curvature),last=runs.at(-1);
    if(last&&last.side===side&&i-last.end<7)last.end=i;
    else runs.push({start:i,end:i,side});
  }
  const corners=runs.filter(run=>run.end-run.start>=3).map(({start,end,side},index)=>
    ['T'+(index+1),Math.max(0,start-2)*spacing,Math.min(points.length-1,end+2)*spacing,side]);
  const {worldScenery}=track;
  const rubber=corners.map(([,from,to,side])=>[from,to,side*.42]);
  const gravel=worldScenery.street?[]:corners.filter((_,index)=>index%2===0).map(([,from,to,side])=>
    [from,to,-side,track.width/2+(worldScenery.desert?13:16)]);
  const runoff=gravel.map(([from,to,side,outer])=>{
    const edge=track.width/2+1.55,fade=Math.min(12,(to-from)/3);
    return ['gravel',side,[[from,edge,edge+.6],[from+fade,edge,outer],[to-fade,edge,outer],[to,edge,edge+.6]]];
  });
  return {...track.environmentConfig,corners,rubber,gravel,runoff,brakingZones:corners.map(([,from])=>from).filter(from=>from>155)};
}
