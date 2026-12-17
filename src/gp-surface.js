// Approximate camber matched to this game's surveyed centerline.
const SPA_CAMBER=[
  [207,306,-.025],[865,955,.046],[955,1080,-.063],[1080,1200,.023],
  [2240,2397,-.017],[2844,3020,-.038],[3625,3965,.041],
  [4315,4595,.027],[4780,5140,-.022],[5690,6140,.028],[6585,6720,-.018],
];
export function roadBank(course,distance){
  if(course.environmentType!=='spa')return 0;
  let bank=0;
  for(const [start,end,angle] of SPA_CAMBER){
    const blend=Math.max(0,Math.min(1,(distance-start)/22,(end-distance)/22));
    bank+=angle*blend*blend*(3-2*blend);
  }
  return bank;
}

export const curbProfile=[[0,.006],[.13,.033],[.40,.073],[.59,.061],[.64,.007]];

export function curbHeight(offset){
  for(let i=1;i<curbProfile.length;i++){
    const [to,high]=curbProfile[i], [from,low]=curbProfile[i-1];
    if(offset>=from&&offset<to)return low+(high-low)*(offset-from)/(to-from);
  }
  return 0;
}
