import {controlPoints,pitPath,escapes} from './red-bull-ring-data.js';

// Stations are metres from the finish/control line. Start is a separate
// transverse line farther up the pit straight.
const length=4318;
const corners=[
  ['T1 Niki Lauda',428,507,-1],['T2 Münzer',1074,1181,1],
  ['T3 Remus',1360,1430,-1],['T4 Rauch',2167,2259,-1],
  ['T5',2292,2432,-1],['T6',2639,2788,1],
  ['T7 Graz',2945,3080,1],['T8',3130,3278,-1],
  ['T9 Rindt',3750,3860,-1],['T10',3983,4093,-1],
];
const t1=455,t3=1394,t4=2202,t7=3055,t10=3999;
const drs=[
  {detect:t1-160,start:t1+102,end:t3},
  {detect:t3-40,start:t3+100,end:t4},
  {detect:t10-120,start:t10+106,end:t1},
];

// Lateral offsets from the mapped centreline. Tapered cross-sections follow
// the gravel fans and tarmac aprons visible in the operator's aerial plan.
const runoff=[
  ['asphalt',1,[[408,7.4,10],[446,7.4,38],[479,8.1,32],[512,7.6,13],[543,7.3,8.4]]],
  ['asphalt',1,[[1341,7.2,8.9],[1375,7.3,31],[1403,7.6,35],[1432,7.6,11]]],
  ['gravel',1,[[1390,20,37],[1437,8.2,31],[1515,7.9,13]]],
  ['gravel',1,[[2130,8.2,13],[2183,8.2,56],[2210,8.3,62],[2258,8.2,47],[2310,8.0,17]]],
  ['gravel',1,[[2300,8.2,13],[2410,8.0,53],[2516,7.9,55],[2585,7.8,29],[2610,7.7,12]]],
  ['gravel',-1,[[2641,8,13],[2684,7.9,35],[2736,8,52],[2777,8,51],[2834,8.1,23],[2897,8.2,11]]],
  ['gravel',-1,[[2988,8.2,12],[3030,8.1,32],[3074,8,47],[3141,8,36],[3180,8,18]]],
  ['gravel',1,[[3161,8.2,11],[3228,8.1,26],[3309,7.8,31],[3390,7.8,10]]],
  ['gravel',1,[[3755,8.2,12],[3807,8.2,35],[3847,8.1,50],[3896,8.1,32],[3940,7.9,15]]],
  ['asphalt',1,[[3954,7.7,9],[4006,7.8,27],[4045,7.9,42],[4081,8.1,39],[4120,7.8,19],[4147,7.7,9]]],
];

const gravel=runoff.filter(([material])=>material==='gravel').map(([,side,a])=>
  [a[0][0],a.at(-1)[0],side,Math.max(...a.map(([, ,outer])=>outer))]);

export const RED_BULL_RING={
  trackId:'track06-red-bull-ring',number:'06',name:'RED BULL RING',
  description:'슈필베르크 · 2025 F1 레이아웃',
  width:12.5,difficulty:4,available:true,reportedLength:length,sampleCount:1720,
  controlPoints,strictTiming:true,grandPrixPerformance:true,elevation:true,environmentType:'redBullRing',
  startPosition:[0,.018,0],startHeading:null,gridStartDistance:120.3,
  sectorDistances:[t3-170,t7-60],checkpoints:[.16,.35,.53,.76,.90],
  widthProfile:[[0,12.6],[401,12.6],[465,13],[525,12.2],[1250,12.2],[1382,13],
    [1450,12.6],[2100,12.4],[2202,13],[2345,12.2],[2630,12.1],[2740,13],
    [2860,12.2],[3100,12.5],[3460,12.1],[3790,12.6],[4020,13],[4150,12.6],[length,12.6]],
  pitLayout:{side:-1,width:10.2,limit:80,path:pitPath,lines:[-461,-219,0,338,439,598.6],
    box:142,start:120.3,garageRange:[-22,278],policedGates:true},
  drs,escapeRoads:escapes,
  environmentConfig:{
    corners,runoff,gravel,paintedVerge:[],rails:[],
    kerbs:[[442,479,-1],[478,551,1],[1100,1159,-1],[1370,1414,-1],[1412,1496,1],
      [2183,2230,-1],[2231,2301,1],[2345,2417,-1],[2674,2758,1],[2758,2840,-1],
      [2999,3054,1],[3052,3140,-1],[3170,3255,-1],[3249,3316,1],
      [3779,3831,-1],[3831,3909,1],[4010,4056,-1],[4055,4134,1]],
    rubber:[[360,476,.32],[1270,1400,.36],[2070,2210,.39],[2600,2740,-.54],[3910,4044,.35]],
    brakingZones:[t1,t3,t4,2734,t10],
  },
};
