// Original fictional circuits. Coordinates and names were designed for this game;
// no real-world circuit geometry, map data, branding or third-party assets used.
export const HARBOR_SPRINT={
  trackId:'scud-harbor-sprint',selectionName:'SCUD · HARBOR SPRINT',
  name:'HARBOR SPRINT',number:'08',category:'scud',
  description:'항만 직선과 연속 헤어핀을 잇는 가상 코스',
  available:true,width:8.2,difficulty:3,sampleCount:640,
  controlPoints:[
    [0,0],[0,38],[0,85],[-10,117],[-35,132],[-68,125],
    [-88,102],[-86,75],[-68,62],[-48,57],[-41,37],
    [-59,19],[-89,6],[-109,-19],[-105,-52],[-81,-70],
    [-52,-68],[-25,-55],[-6,-31]
  ],
  startPosition:[0,.018,0],startHeading:null,
  checkpoints:[.18,.37,.58,.78],
  environmentType:'proving_ground',
  environmentConfig:{paddock:[15,15],gantry:[0,0,0],rails:[[80,135,-1,11]],curbs:[[35,105],[220,285]],rubber:[],brakingZones:[]},
};

export const RIDGE_FLOW={
  trackId:'scud-ridge-flow',selectionName:'SCUD · RIDGE FLOW',
  name:'RIDGE FLOW',number:'09',category:'scud',
  description:'긴 곡선과 기술적인 S 구간을 결합한 가상 코스',
  available:true,width:7.8,difficulty:4,sampleCount:720,
  controlPoints:[
    [0,0],[8,42],[30,80],[65,100],[98,95],[122,71],
    [126,39],[103,19],[78,15],[62,-3],[81,-27],
    [108,-50],[101,-75],[75,-87],[44,-77],[24,-54],
    [7,-48],[-19,-61],[-46,-48],[-52,-21],[-35,-2],[-12,-12]
  ],
  startPosition:[0,.018,0],startHeading:null,
  checkpoints:[.2,.4,.6,.8],
  environmentType:'proving_ground',
  environmentConfig:{paddock:[-20,18],gantry:[0,0,0],rails:[[100,175,-1,11]],curbs:[[50,120],[310,390]],rubber:[],brakingZones:[]},
};
