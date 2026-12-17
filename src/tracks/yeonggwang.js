// Traced from the 2026 event drawing. The handbook shows the driver-change bypass inside A–B.
// Retain the site scale and the approach/return roads; the poster defines A–B.
const layoutScale=822.2581358302521/781.4475635864328;
const metersPerPixel=.36*layoutScale;
export const yeonggwangPoint=([u,v])=>[(u-461)*metersPerPixel,(v-704)*metersPerPixel];

// D and the start/finish lie on the same tangent shown on the SSK poster.
const straightPoint=v=>[461+(v-704)*89/121,v];
const route=[
  [461,704],straightPoint(764),[550,825],[589,885],
  // The poster shows a broad right arc into A, then a tighter inward hook.
  [602,904],[611,921],[615,938],[613,955],[604,972],
  [591,987],[574,1000],[555,1010],[548,1012],[541,1010],
  [536,1005],[534,998],[535,991],
  // Ease off the hook, then turn the other way around the Omega.
  [539,975],[544,954],[546,934],[541,909],[523,888],[500,868],[470,852],
  [443,846],[417,847],[392,855],[373,871],[359,893],[354,917],
  // Rectified SSK poster, sector 2: a round lower arc that flattens,
  // briefly curls upward and then hooks back toward B.
  [356,942],[360,954],[372,976],[390,996],[410,1010],
  [431,1020],[443,1023],[455,1022.5],[466,1027],[475,1035],
  [480,1045],[479,1055],[471,1065],[455,1074],[432,1082],[391,1086],[328,1095],[254,1101],[191,1100],
  [146,1090],[119,1070],[108,1034],[105,970],[104,894],
  [104,815],[104,739],[105,668],[114,608],
  [128,567],[148,542],[177,526],[208,519],[241,520],
  [272,529],[300,538],[322,536],[338,541],straightPoint(552),
  straightPoint(565),straightPoint(605),straightPoint(655),
].map(yeonggwangPoint);
const apronPoints=[
  [112,604],[121,557],[149,514],[202,486],[254,481],[300,487],
  // End the apron beneath the left edge of the main straight. Retain
  // the Omega turning pad and the infield/pit side of the paved area.
  [350,507],[365,540],[369.5,558.7],[469.5,697.7],[479,714],
  [492,730],[505,746],[519,764],[531,781],[544,798],[556,816],
  [568,834],[580,852],[591,870],[603,887],[615,906],[624,928],
  [625,944],[639,1008],[615,1053],
  [572,1086],[511,1103],[423,1109],[361,1104],
  [350,1074],[359,1034],[347,1000],[319,975],[310,928],
  [309,863],[309,793],[302,727],[291,671],[290,617],
  [277,575],[252,556],[216,554],[177,563],[150,586],
].map(yeonggwangPoint);

export const YEONGGWANG={
  trackId:'track07-yeonggwang-2026',
  selectionName:'영광 · YEONGGWANG',
  name:'YEONGGWANG 2026',
  number:'07',category:'scud',
  description:'2026 대회 도면 · A–B 오메가 존 · C–D S자',
  available:true,width:7.2*layoutScale,difficulty:4,sampleCount:900,strictTiming:true,
  controlPoints:route,startPosition:[0,.018,0],startHeading:null,
  startingGrid:{firstRow:6,spacing:5.5,rows:4},
  checkpoints:[.08,.17,.25,.33,.43,.55,.66,.77,.85,.94],
  environmentType:'yeonggwang',
  environmentConfig:{rails:[],kerbs:[],rubber:[]},
  landmarks:[
    ['A',615,938],['B',432,1082],['C',114,608],['D',...straightPoint(565)],
  ],
  pavedApron:{
    points:apronPoints,
    contains(x,z){
      let inside=false;
      for(let i=0,j=apronPoints.length-1;i<apronPoints.length;j=i++){
        const [ax,az]=apronPoints[i],[bx,bz]=apronPoints[j];
        if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
      }
      return inside;
    },
  },
  pitLayout:{
    side:-1,width:5,limit:40,bypassesControl:true,entryAtSpeedLine:true,
    path:[
      // The screenshot places the entry on the right of the returning Omega arc.
      [68,0,...yeonggwangPoint([541,909])],
      [73,0,...yeonggwangPoint([534,896])],
      [77,0,...yeonggwangPoint([529,883])],
      [83,0,...yeonggwangPoint([526,871])],
      [86,0,...yeonggwangPoint([517,848])],
      [89,0,...yeonggwangPoint([502,821])],
      [91,0,...yeonggwangPoint([488,802])],
      [99,0,...yeonggwangPoint([435,751])],
      [107,0,...yeonggwangPoint([387,721])],
      [115,0,...yeonggwangPoint([365,737])],
      [123,0,...yeonggwangPoint([363,775])],
      [131,0,...yeonggwangPoint([356,801])],
      [137,0,...yeonggwangPoint([339,827])],
      [143,0,...yeonggwangPoint([330,856])],
      [149,0,...yeonggwangPoint([332,880])],
      [155,0,...yeonggwangPoint([345,899])],
      [161,0,...yeonggwangPoint([354,917])],
      [167,0,...yeonggwangPoint([356,942])],
    ],
    lines:[77,83,107,123,149,167],box:107,
  },
};
