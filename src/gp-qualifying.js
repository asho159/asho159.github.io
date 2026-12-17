export const QUALIFYING_LENGTH=[18*60,15*60,12*60];
const ELIMINATION=[2,2,0];

const timeOf=d=>d.bestLap??Infinity;
export function qualifyingOrder(drivers){
  return [...drivers].sort((a,b)=>
    (a.qual.outRank??0)-(b.qual.outRank??0)||
    timeOf(a)-timeOf(b)||
    (a.qual.bestAt??Infinity)-(b.qual.bestAt??Infinity)||
    a.qual.seed-b.qual.seed);
}

export function qualifyCut(drivers,part){
  const field=qualifyingOrder(drivers).filter(d=>!d.qual.outRank);
  const cut=ELIMINATION[part];
  return {advance:field.slice(0,field.length-cut),out:field.slice(field.length-cut)};
}

// Assign penalized drivers temporary positions. Equal targets are resolved
// in qualifying order, then the remaining drivers fill the vacant positions.
export function qualifyingGrid(classification,penalties={}){
  const total=classification.length;
  const penalized=[],clean=[],back=[];
  classification.forEach((number,index)=>{
    const penalty=Math.max(0,Math.floor(Number(penalties[number])||0));
    if(penalty>15)back.push(number);
    else if(penalty)penalized.push({number,target:index+penalty,index});
    else clean.push(number);
  });
  penalized.sort((a,b)=>a.target-b.target||a.index-b.index);
  const grid=new Array(total-back.length);
  let last=grid.length;
  for(const {number,target} of penalized.reverse()){
    last=Math.min(last-1,target);
    grid[last]=number;
  }
  for(let i=0;i<grid.length;i++)if(grid[i]===undefined)grid[i]=clean.shift();
  return grid.concat(back);
}

export function limitsViolated(driver,point){
  const error=driver.yaw-Math.atan2(point.dx,point.dz);
  const inward=Math.abs(Math.cos(error))*.91+Math.abs(Math.sin(error))*1.67;
  return Math.abs(driver.offset)>point.halfWidth+.062+inward;
}
