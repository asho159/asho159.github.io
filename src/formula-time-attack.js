import {createGrandPrix} from './grand-prix.js?v=47';
import {createRecords} from './records.js';

export const formulaRecordKey=id=>id+'-formula';
const records=createRecords();

export function formulaRecords(course){
  return records.get(formulaRecordKey(course.trackId),true);
}

export function resetFormulaRecords(course,scope){
  records.reset(formulaRecordKey(course.trackId),scope,true);
}

export function createFormulaTimeAttack(T,scene,course,compound,visuals,asset){
  const record=formulaRecords(course);
  let session,driver,seenLap,lastSectors,finished,reference,last;
  function restart(){
    session?.dispose();
    session=createGrandPrix(T,scene,course,5,visuals.raceWeather??visuals.weather,{
      ...visuals,timeAttackCompound:compound,flyingStart:true,carCount:1,gridOrder:[1],
    },asset);
    [driver]=session.sim.drivers;
    seenLap=last=finished=null;
    lastSectors=[];
    reference=record.lap?.splits??null;
  }
  restart();
  function sectors(times){
    return times.map((time,i)=>{
      const previous=record.sectors[i]?.time??null;
      return {time,previous,pace:previous===null?'':time<previous?'ahead':'behind'};
    });
  }
  function updateRecords(){
    const lap=driver.attackLastLap;
    if(!lap||seenLap===lap)return;
    seenLap=lap;
    lastSectors=sectors(lap.sectors);
    if(lap.valid){
      last=lap.time;
      const splits=lap.sectors.map((time,i)=>lap.sectors.slice(0,i+1).reduce((sum,duration)=>sum+duration,0));
      const result={time:lap.time,splits,compound:lap.compound};
      finished={splits,reference,eligible:true};
      lastSectors.forEach(({time},i)=>{
        if(time<(record.sectors[i]?.time??Infinity))record.sectors[i]={time,compound:lap.compound};
      });
      if(lap.time<(record.compounds[lap.compound]?.time??Infinity))record.compounds[lap.compound]=result;
      if(lap.time<(record.lap?.time??Infinity))record.lap=result;
      records.save(formulaRecordKey(course.trackId),record);
    }else finished=null;
    reference=record.lap?.splits??null;
  }
  return {
    restart,
    stop(){session.dispose();},
    update(dt,input){
      session.sim.setPlayerInput(input);
      session.update(dt);
      updateRecords();
    },
    updateCamera(camera,mode,aspect){return session.updateCamera(camera,driver,mode,aspect);},
    updateScenery(position,mode){session.updateScenery(position,driver,mode);},
    target(){return session.target(driver);},
    adjustOrbit(...args){session.adjustOrbit(...args);},
    resetOrbit(){session.resetOrbit();},
    requestPit(next){return session.sim.requestPit(driver,next);},
    cancelPit(){return session.sim.cancelPit(driver);},
    setWeather(next){session.sim.environment.setWeather(next);},
    get state(){
      const {sim}=session,complete=sim.complete;
      const time=complete?driver.finish:sim.raceClock;
      const current=driver.lapStart===null?0:time-(complete&&driver.attackLastLap?driver.lapStart-driver.attackLastLap.time:driver.lapStart);
      const pending=driver.pit?.done?null:driver.pit?.compound??driver.pitOrder?.compound;
      const telemetry=sim.telemetry(driver);
      return {complete,lap:Math.min(sim.laps,Math.max(1,driver.timingLap+1)),current,last,best:record.lap?.time,
        speed:driver.speed*3.6,velocity:driver.speed,steerAngle:driver.steer,environment:sim.environment.state,
        surface:driver.surface,tires:driver.tires,compound:driver.compound,invalid:!driver.attackLapValid,offroad:false,
        splits:driver.splits.map((_,i)=>driver.splits.slice(0,i+1).reduce((sum,t)=>sum+t,0)),
        sectors:sectors(driver.splits),lastSectors,sectorReference:record.sectors.map(s=>s?.time),
        sectorCurrent:driver.lastSplit===null?0:time-driver.lastSplit,
        finishedSplits:finished,referenceSplits:reference,pit:driver.pit,pitLap:Boolean(driver.pit),
        pitLimit:course.pitLane?.limit,pitLimiter:driver.pit&&driver.pit.distance>=driver.pit.route.speedStart&&driver.pit.distance<driver.pit.route.speedEnd,
        pitReady:sim.canRequestPit(driver),pending,canCancelPit:Boolean(driver.pitOrder),
        serviceRemaining:driver.pit?.service>0&&!driver.pit.done?Math.max(0,2.5-driver.pit.service):0,
        ...telemetry,
      };
    },
  };
}
