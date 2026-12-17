import {clamp,wrap} from './gp-racing-line.js';

export const FLAGS={green:'GREEN FLAG',yellow:'YELLOW FLAG',vsc:'VIRTUAL SAFETY CAR',sc:'SAFETY CAR',red:'RED FLAG'};

export function createRaceControl(length,pit,line,saved){
  const state=saved?structuredClone(saved):{flag:'green',manual:false,phase:'',reason:'',zone:0,until:0,release:0,
    incidents:[],stopped:{},blocked:{},order:[],slots:{},car:null,wetTime:0,holdTime:0,suspended:0,noticeUntil:0};
  const circular=(a,b)=>wrap(a-b+length/2,length)-length/2;
  const active=d=>d.finish===null;
  const ordered=drivers=>drivers.filter(active).sort((a,b)=>b.distance-a.distance);
  function restricted(distance){
    if(state.flag==='yellow')return Math.abs(circular(distance,state.zone))<155;
    return state.flag!=='green';
  }
  function clear(time,manual=false){
    Object.assign(state,{flag:'green',manual,phase:'',reason:'정상 주행 재개',car:null,release:0,restartLine:undefined,noticeUntil:time+6});
  }
  function deploy(flag,time,drivers,reason,manual=false,zone){
    if(flag==='auto'){state.manual=false;return true;}
    if(!Object.hasOwn(FLAGS,flag))return false;
    const field=ordered(drivers);
    if(!field.length)return false;
    const lead=field[0];
    if(flag==='green'){
      if(state.flag==='green'){clear(time,manual);return true;}
      if(state.flag==='red'){
        state.release=-1;
        state.manual=manual;
        return true;
      }
      if(state.flag==='vsc'){
        if(state.phase!=='ending'){state.phase='ending';state.release=time+4;}
        state.manual=manual;
        return true;
      }
      if(state.flag==='sc'){
        state.car.returnRequested=true;
        state.manual=manual;
        return true;
      }
      clear(time,manual);return true;
    }
    if(state.flag==='red')return false;
    delete state.restartLine;
    Object.assign(state,{flag,manual,reason,zone:zone??lead.distance,until:time+12,release:0,phase:'',car:null});
    if(flag==='sc'){
      const anchor=Math.floor((lead.distance-pit.end)/length)*length;
      state.car={stage:'depart',anchor,pitDistance:pit.speedEnd,speed:0,distance:anchor+pit.end,lights:true};
    }
    if(flag==='red'){
      state.holdTime=0;
      state.phase='pit-in';
      state.order=field.map(d=>d.number);
      state.slots=Object.fromEntries(field.map((d,i)=>{
        const stop=Math.min(pit.merge-38,pit.speedEnd+35)-i*8.5;
        const passed=d.pit&&(d.pit.distance>stop+1.4||
          d.pit.done&&d.pit.route.box!==null&&d.pit.distance>d.pit.route.box+1);
        return [d.number,{
          anchor:d.pit?d.pit.anchor+(passed?length:0):Math.ceil((d.distance-pit.start+.5)/length)*length,
          stop,parked:false,grid:null,
        }];
      }));
    }
    return true;
  }
  function incident(distance,time,kind,severity){
    const found=state.incidents.find(item=>item.kind===kind&&Math.abs(circular(distance,item.distance))<45);
    if(found){found.until=time+9;found.severity=Math.max(found.severity,severity);return;}
    state.incidents.push({distance,until:time+9,kind,severity});
  }
  function update(time,dt,drivers,weather,foam){
    const field=ordered(drivers);
    if(!field.length)return;
    const heavy=weather.rain>.86&&weather.wetness>.63;
    state.wetTime=heavy?state.wetTime+dt:Math.max(0,state.wetTime-dt*3);
    state.incidents=state.incidents.filter(i=>i.until>time);
    const slowCars=field.filter(d=>!d.pit&&!d.escape&&d.speed<1.0);
    for(const d of field){
      const still=slowCars.includes(d);
      state.stopped[d.number]=still?(state.stopped[d.number]??0)+dt:0;
      if(state.flag!=='red'&&time>(state.restartGrace??10)&&state.stopped[d.number]>4)incident(d.distance,time,'트랙 위 정차 차량',2);
      if(state.flag!=='red'&&time>(state.restartGrace??10)&&state.stopped[d.number]>9&&slowCars.some(other=>other!==d&&state.stopped[other.number]>9&&
        Math.abs(circular(d.distance,other.distance))<13&&Math.abs(d.offset-other.offset)>2&&
        Math.abs(d.offset)<d.path.halfWidth&&Math.abs(other.offset)<other.path.halfWidth)){
        incident(d.distance,time,'트랙이 막힌 사고',4);
        state.blocked[d.number]=true;
      }
    }
    for(const hit of foam){
      if(hit!=null&&time>=hit&&time-hit<3){
        // Foam is in the escape lane. The cleanup timer is shared with the debris animation.
        if(!state.incidents.some(i=>i.kind==='대피로 장애물 잔해'))incident(660,time,'대피로 장애물 잔해',1);
      }
    }
    const worst=state.incidents.reduce((a,b)=>!a||b.severity>a.severity?b:a,null);
    const poorControl=field.filter(d=>!d.pit&&d.compound==='WET'&&d.tires.aquaplane>.40).length;
    const unsafeRain=state.wetTime>35&&weather.wetness>.73&&
      (poorControl>=Math.max(1,Math.ceil(field.length*.30))||state.flag==='red'&&state.reason.startsWith('강한 비'));
    const severity=unsafeRain?4:state.wetTime>16&&weather.wetness>.72&&poorControl>0?2:0;
    const level=Math.max(severity,worst?.severity??0);
    const rank=['green','yellow','vsc','sc','red'];
    if(!state.manual&&time>=(state.restartGrace??0)&&state.flag!=='red'&&level>rank.indexOf(state.flag)){
      deploy(rank[level],time,drivers,level===severity?'강한 비 · 시야 및 노면 상태':worst.kind,false,level===severity?undefined:worst.distance);
    }
    if(!state.manual&&level===0&&time>state.until&&['yellow','vsc','sc'].includes(state.flag)){
      if(state.flag!=='sc'||state.car.stage==='lead')deploy('green',time,drivers);
    }
    if(state.flag==='vsc'&&state.phase==='ending'&&time>=state.release)clear(time,state.manual);
    if(state.flag==='sc')updateSafetyCar(field,dt);
    if(state.flag==='red'&&state.phase==='stopped'&&!state.manual&&level===0){
      state.holdTime+=dt;
      if(state.holdTime>=7)state.release=-1;
    }
  }
  // Use a distance equivalent of 0.75 seconds, with room for stopped cars.
  function restartHeadway(aheadSpeed,gap){
    const spacing=clamp(aheadSpeed*.75,6.4,28);
    return Math.max(0,Math.min(aheadSpeed+(gap-spacing)*1.05,
      Math.sqrt(aheadSpeed**2+12*Math.max(0,gap-spacing))));
  }
  function updateSafetyCar(field,dt){
    const leader=field.find(d=>!d.pit&&!d.escape);
    const car=state.car;
    if(!leader)return;
    if(car.stage==='pit'||car.stage==='parked'){
      if(state.restartLine===undefined){
        state.restartLine=(Math.floor(leader.distance/length)+1)*length;
      }
      if(car.stage==='pit'&&car.pitDistance>=pit.merge)car.stage='parked';
      if(car.stage==='parked')return;
    }
    if(car.stage==='depart'||car.stage==='pit'){
      car.speed=Math.min(pit.limit,car.speed+3*dt);
      car.pitDistance+=car.speed*dt;
      const position=pit.sample(car.pitDistance,100),ahead=pit.sample(car.pitDistance+1,100);
      const back=pit.sample(car.pitDistance-1,100);
      Object.assign(car,{x:position.x,y:position.y,z:position.z,yaw:Math.atan2(ahead.x-back.x,ahead.z-back.z)});
      if(car.stage==='depart'&&car.pitDistance>=pit.length){
        car.stage='collect';car.distance=car.anchor+pit.end;
      }
      return;
    }
    const gap=circular(car.distance,leader.distance);
    if(car.stage==='collect'&&gap>=10&&gap<=85)car.stage='lead';
    const corner=line.interpolate(line.gripCurvature,car.distance+32);
    const pace=Math.min(car.stage==='collect'?(gap<0?53:26):car.returnRequested?28:32,Math.sqrt(7.8/Math.max(.001,corner)));
    car.speed+=clamp(pace-car.speed,-8*dt,3.8*dt);
    const previous=car.distance;
    car.distance+=car.speed*dt;
    const point=line.sample(car.distance);
    Object.assign(car,{x:point.x,y:point.y,z:point.z,yaw:Math.atan2(point.dx,point.dz)});
    if(car.stage==='lead'&&car.returnRequested){
      car.lights=false;
      const gate=Math.ceil((previous-pit.start)/length)*length+pit.start;
      const onRoad=field.filter(d=>!d.pit&&!d.escape).sort((a,b)=>circular(b.distance,leader.distance)-circular(a.distance,leader.distance));
      const packed=onRoad.every((d,i)=>!i||circular(onRoad[i-1].distance,d.distance)<=Math.max(10,onRoad[i-1].speed*1.02));
      if(gate<=car.distance&&packed){
        car.stage='pit';car.pitDistance=car.distance-gate;car.anchor=gate-pit.start;
      }
    }
  }
  function rollingLeader(drivers){
    if(state.flag!=='sc'||state.restartLine===undefined)return null;
    return ordered(drivers).find(d=>!d.pit&&!d.escape)??null;
  }
  function completeRollingRestart(leader,time){
    if(leader&&!leader.pit&&!leader.escape&&leader.previous.distance<state.restartLine&&leader.distance>=state.restartLine){
      clear(time,state.manual);
    }
  }
  function speed(driver){
    const {distance}=driver;
    if(!restricted(distance))return Infinity;
    if(state.flag==='red')return 27;
    if(state.flag==='vsc')return line.interpolate(driver.profile,distance+Math.min(16,driver.speed*.30))*.66;
    if(state.flag==='yellow')return 30;
    const car=state.car;
    if(car.stage==='pit'||car.stage==='parked')return 29;
    const gap=circular(car.distance,distance);
    if(car.stage==='lead'&&car.returnRequested&&gap>=0&&gap<180)return Math.min(31,restartHeadway(car.speed,gap));
    return car.stage==='lead'&&gap>=0&&gap<180
      ?Math.min(37,Math.max(0,car.speed+(gap-19)*.65)):car.stage==='collect'&&gap>=0&&gap<85?21:34;
  }
  function penalty(driver,reason,time){
    driver.penaltySeconds+=5;
    driver.penalties.push({seconds:5,reason,time,lap:driver.timingLap+1});
  }
  return {state,deploy,update,incident,restricted,speed,restartHeadway,rollingLeader,completeRollingRestart,penalty,clear,circular};
}
