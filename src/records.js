const key=id=>'scud-driving-lab:records:'+id;
const read=k=>{try{return JSON.parse(localStorage.getItem(k));}catch{return null;}};
const blank=()=>({lap:null,sectors:[null,null,null],compounds:{},legacySectors:null});
const timed=time=>Number.isFinite(time)&&time>0;

export function createRecords(){
  const cache=new Map();
  function get(id,official=false){
    if(cache.has(id))return cache.get(id);
    const persisted=read(key(id));
    const record=persisted&&Array.isArray(persisted.sectors)&&persisted.compounds?persisted:blank();
    if(!persisted){
      const prefix='scud-driving-lab:v50:';
      const splits=read(prefix+'best-lap:'+id),sectors=read(prefix+'best-sectors:'+id);
      if(Array.isArray(splits)&&timed(splits[2]))record.lap={time:splits[2],splits:official?null:splits};
      if(Array.isArray(sectors)){
        if(official)record.legacySectors=sectors;
        else record.sectors=record.sectors.map((_,i)=>timed(sectors[i])?{time:sectors[i]}:null);
      }
    }
    cache.set(id,record);
    return record;
  }
  function save(id,record){
    cache.set(id,record);
    try{localStorage.setItem(key(id),JSON.stringify(record));}catch{}
  }
  function reset(id,scope,official){
    const record=get(id,official);
    if(scope==='lap'||scope==='all'){record.lap=null;record.compounds={};}
    if(scope==='sector'||scope==='all'){record.sectors=[null,null,null];record.legacySectors=null;}
    save(id,record);
  }
  return {get,save,reset};
}
