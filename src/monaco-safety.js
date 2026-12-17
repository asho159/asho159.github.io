// Stations use the existing 2025 circuit centreline and the FIA's turn numbering.
// Section dimensions are visual estimates. Open escape roads and pit gates retain their footprints.
const KERB_DIMENSIONS=[
  [.45,.060],[.50,.039],[.52,.065],[.52,.072],[.44,.054],
  [.49,.057],[.68,.090],[.55,.064],[.47,.050],[.61,.067],
  [.63,.073],[.58,.070],[.70,.094],[.46,.050],[.54,.064],
];
const PROFILE=[[0,0],[.19,.40],[.61,1],[.88,.77],[1,0]];
const clamp=(value,lo,hi)=>Math.min(hi,Math.max(lo,value));

const REMOVED_FLAT_KERBS=new Set([1,8,11]); // Casino, Tabac, and Piscine entry, FIA 2025 notes.
export function monacoKerb(course,index){
  if(REMOVED_FLAT_KERBS.has(index))return null;
  const range=course.environmentConfig.kerbs[index];
  const [width,height]=KERB_DIMENSIONS[index]??[.54,.062];
  const [start,end]=range.map(m=>Math.round(m*course.points.length/course.length));
  return {width,height,start,end,side:range[2],redWhite:Boolean(range[3]),profile:PROFILE};
}
export function kerbElevation(kerb,station,across){
  if(station<kerb.start||station>kerb.end||across<0||across>kerb.width)return 0;
  const fraction=across/kerb.width;
  const edge=PROFILE.findIndex(([offset])=>offset>=fraction);
  if(edge<=0)return 0;
  const [a,y0]=PROFILE[edge-1],[b,y1]=PROFILE[edge];
  // Four contact samples per centreline interval reproduce the moulded joints.
  const slice=Math.floor(station*4)/4;
  const level=s=>clamp(Math.min(s-kerb.start,kerb.end-s)/1.8,0,1)*
    (Math.round(s*4)%4===0?.81:1);
  const rise=level(slice)+(level(slice+.25)-level(slice))*clamp((station-slice)*4,0,1);
  return kerb.height*rise*(y0+(y1-y0)*(fraction-a)/(b-a));
}

export function monacoBarrierStyle(distance,side,turns){
  const outer=(turn,lead=15,tail=10)=>{
    const [,from,to,inner]=turns[turn-1];
    return side===-inner&&distance>=from-lead&&distance<=to+tail;
  };
  const within=(from,to)=>distance>=from&&distance<=to;
  if(side===1&&within(763,827))return 'armco'; // Massenet left-hand rail
  if(outer(4,0,0)||outer(10,25,-7)||outer(16,12,7))return 'tecpro';
  if(outer(5,13,-24))return 'tyres';
  if(within(0,183)||within(2340,2765)||within(3090,3337))return 'concrete';
  return 'armco';
}
