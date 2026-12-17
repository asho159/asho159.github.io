const clamp=(value,low=0,high=1)=>Math.min(high,Math.max(low,value));
const seasonTemp={spring:16,summer:26,autumn:13,winter:4};
const light={morning:[-3,.56],afternoon:[2,1],sunset:[-2,.26],night:[-8,0]};
const conditions={clear:[1,0,0],cloudy:[.38,0,-2],'light-rain':[.21,.43,-4],'heavy-rain':[.06,.90,-6]};
const climate={monza:2,spa:-3,redBullRing:-4,canal:0,bahrain:5,suzuka:-1,imola:-1,monaco:2,silverstone:-5,singapore:4,abuDhabi:6};

export function createTrackEnvironment(course,{weather='clear',season='summer',time='afternoon',raceWeather=null,raceDuration=0,random=Math.random,snapshot=null}={}){
  const [shift,sun]=light[time]??light.afternoon;
  const base=(seasonTemp[season]??26)+shift+(climate[course.environmentType]??0);
  const targets=()=>{const [cloud,rain,delta]=conditions[state.weather];const air=base+delta;
    return [air,air+sun*cloud*21-3*rain-(sun===0?2:0),rain];};
  const initial=raceWeather==='rain'?'heavy-rain':conditions[weather]?weather:'clear';
  const state={weather:initial,air:0,track:0,rain:0,wetness:0,cloud:1-conditions[initial][0]};
  const schedule=[];
  if(raceWeather==='mixed'){
    const start=raceDuration*(.15+random()*.15);
    const duration=raceDuration*(.25+random()*.14);
    schedule.push([start-raceDuration*.045,'cloudy'],[start,'light-rain'],
      [start+duration*.33,'heavy-rain'],[start+duration*.74,'light-rain'],
      [start+duration,'cloudy'],[start+duration+raceDuration*.065,'clear']);
  }
  let nextStage=0;
  [state.air,state.track,state.rain]=targets();
  const build=(points,size,pit)=>{
    const count=Math.max(4,Math.ceil(size/36));
    const drainage=Float32Array.from({length:count},(_,i)=>{
      const at=Math.floor(i*points.length/count);
      const point=points[at],ahead=points[Math.min(points.length-1,at+3)];
      const slope=Math.abs((point.y??0)-(ahead.y??0))/Math.max(1,Math.hypot(point.x-ahead.x,point.z-ahead.z));
      return .36+clamp(slope*7)*.55+.16*Math.sin(i*1.73)+Number(pit)*.10;
    });
    const water=Float32Array.from({length:count*3},(_,i)=>clamp((raceWeather==='after-rain'?.82:state.rain)*(1.23-drainage[Math.floor(i/3)]*.43)));
    return {count,water,drainage};
  };
  const main=build(course.points,course.length,false);
  const pit=course.pitLane?build(course.pitLane.points,course.pitLane.length,true):null;
  const cell=(field,fraction)=>Math.min(field.count-1,Math.floor(clamp(fraction)*field.count));
  const lane=(offset,width)=>clamp(1+offset/Math.max(.25,width)*1.55,0,2);
  let pending=0,elapsed=0;
  const precipitation=state.weather;
  let scheduled=initial,manualWeather=null;
  const reaverage=()=>{let sum=0;for(const wet of main.water)sum+=wet;state.wetness=sum/main.water.length;};
  reaverage();
  if(snapshot){
    const {state:weatherState,mainWater,pitWater}=snapshot;
    if(mainWater.length!==main.water.length||pit&&pitWater?.length!==pit.water.length||
      !Object.hasOwn(conditions,weatherState.weather))throw new Error('Invalid saved track conditions');
    Object.assign(state,weatherState);
    main.water.set(mainWater);
    if(pit)pit.water.set(pitWater);
    ({elapsed,pending,scheduled,manualWeather,nextStage}=snapshot);
    schedule.splice(0,schedule.length,...snapshot.schedule);
  }
  return {
    snapshot(){
      return {state:{...state},mainWater:Array.from(main.water),pitWater:pit?Array.from(pit.water):null,
        elapsed,pending,scheduled,manualWeather,nextStage,schedule:schedule.map(stage=>[...stage])};
    },
    state,
    setWeather(next){
      if(next!=='auto'&&!Object.hasOwn(conditions,next))return;
      manualWeather=next==='auto'?null:next;
      state.weather=manualWeather??scheduled;
    },
    update(dt){
      elapsed+=dt;pending+=dt;
      if(pending<.25)return;
      // Light showers pass naturally. A heavy-rain session keeps its preset.
      while(nextStage<schedule.length&&elapsed>=schedule[nextStage][0])scheduled=schedule[nextStage++][1];
      if(!raceWeather&&precipitation==='light-rain')scheduled=elapsed%380<160?'light-rain':'cloudy';
      state.weather=manualWeather??scheduled;
      const [air,track,rain]=targets();
      state.air+=(air-state.air)*(1-Math.exp(-pending/105));
      state.track+=(track-state.track)*(1-Math.exp(-pending/64));
      state.rain+=(rain-state.rain)*(1-Math.exp(-pending/14));
      state.cloud+=(1-conditions[state.weather][0]-state.cloud)*(1-Math.exp(-pending/9));
      const evaporation=.0011+Math.max(0,state.air)*.000045+Math.max(0,state.track)*.000050+(raceWeather?sun*(1-state.cloud)*.0015:0);
      for(const field of [main,pit]){
        if(!field)continue;
        for(let i=0;i<field.water.length;i++){
          const water=field.water[i],drain=field.drainage[Math.floor(i/3)]+(i%3===1?0:.07);
          field.water[i]=clamp(water+pending*(state.rain*.024*(1-water)-
            water*(evaporation+drain*.014*(.33+water))));
        }
      }
      pending=0;reaverage();
    },
    sample(fraction,offset=0,width=5,inPit=false,out={}){
      const field=inPit&&pit?pit:main;
      const at=clamp(fraction)*field.count;
      const row=cell(field,fraction),next=inPit?Math.min(row+1,field.count-1):(row+1)%field.count;
      const t=clamp(at-row);
      const across=lane(offset,width),column=Math.floor(across),other=Math.min(2,column+1),side=across-column;
      const a=field.water[row*3+column]*(1-side)+field.water[row*3+other]*side;
      const b=field.water[next*3+column]*(1-side)+field.water[next*3+other]*side;
      const wetness=a*(1-t)+b*t;
      const drainage=field.drainage[row]*(1-t)+field.drainage[next]*t;
      out.wetness=wetness;
      out.waterDepth=Math.max(0,wetness-.29)*(.7+(1-drainage)*2.9)*(1+Math.abs(offset/Math.max(1,width))*.32);
      return out;
    },
    pass(fraction,offset,width,travel,inPit=false){
      const field=inPit&&pit?pit:main;
      const row=cell(field,fraction),next=inPit?Math.min(row+1,field.count-1):(row+1)%field.count;
      const column=lane(offset,width),nearest=Math.floor(column);
      const amount=clamp(travel*(raceWeather?.00165:.00054),0,.004)*(1-.52*state.rain);
      const along=raceWeather?clamp(fraction*field.count-row):0;
      for(let i=nearest;i<=Math.min(2,nearest+1);i++){
        const loss=amount*(1-Math.abs(column-i));
        field.water[row*3+i]*=1-loss*(1-along);
        if(along>0)field.water[next*3+i]*=1-loss*along;
      }
    },
  };
}

export function waterGrip(compound,speed,wetness,depth){
  const threshold=compound.drainage/Math.sqrt(Math.max(.20,depth));
  const aquaplane=clamp((speed-threshold)/(threshold*.52))*clamp(depth/.7);
  const contact=1+(compound.wetGrip-1)*clamp(wetness)**.83;
  return {grip:contact*(1-.64*aquaplane),aquaplane};
}
