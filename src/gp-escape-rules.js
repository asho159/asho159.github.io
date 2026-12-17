const TOLERANCE=.35;
export const ESCAPE_GRACE_SECONDS=5;

export function profileTravelTime(line,profile,from,to,grip=1){
  let time=0;
  for(let at=from;at<to;at+=2){
    const span=Math.min(2,to-at);
    time+=span/Math.max(5,line.interpolate(profile,at+span/2)*Math.min(1,Math.sqrt(grip)));
  }
  return time;
}

export function beginEscapeReview(driver,drivers,time,distance,reference){
  return {entryTime:time,entryDistance:distance,reference,timeCredit:0,used:false,rejoined:null,
    ahead:drivers.filter(other=>other!==driver&&!other.dsq&&other.distance>distance&&other.distance-distance<160)
      .map(other=>({number:other.number,lead:other.distance-distance})),resolved:false};
}

export function updateEscapeReview(driver,drivers,time,reference,finished=false){
  const review=driver.escapeReview;
  if(!review||review.resolved||review.rejoined===null)return;
  const gained=review.ahead.filter(saved=>{
    const other=drivers.find(d=>d.number===saved.number);
    return other&&!other.dsq&&driver.distance>other.distance;
  });
  const timeGain=review.reference+reference-(time-review.entryTime);
  review.timeCredit=Math.max(0,timeGain-TOLERANCE);
  review.returnPositions=gained.map(other=>other.number);
  if(timeGain<=TOLERANCE&&!gained.length){
    review.resolved=true;review.verdict='no-advantage';
  }else if(finished||time-review.rejoined>=ESCAPE_GRACE_SECONDS){
    driver.penaltySeconds+=5;
    driver.penalties.push({seconds:5,reason:'MONZA T1–T2 advantage',time,
      lap:Math.floor(review.entryDistance/driver.trackLength)+1,timeGain:Math.max(0,timeGain),
      positions:gained.map(other=>other.number)});
    review.resolved=true;review.verdict='penalty';
  }
}

export const classifiedTime=driver=>driver.finish===null?Infinity:driver.finish+(driver.penaltySeconds??0);
