// Development source only. The release build substitutes the pack reader.
export const groups={
  car:{0:'car-assets/gcs30.glb'},
  driver:{0:'car-assets/scud-driver.glb'},
  audio:Object.fromEntries(['acceleration','top_speed_loop','deceleration','air','road']
    .map(s=>['SCUD_'+s,'audio/SCUD_'+s+'.wav'])),
  fallback:Object.fromEntries(['detail-entry.jpg','detail-rear.jpg','front-wheel.png',
    'rear-wheel.png','chin.jpg','open-cowl-face.jpg','open-cowl-left.jpg',
    'open-cowl-right.jpg','open-cowl-top.jpg'].map(s=>[s,'car-assets/'+s]))
};
export async function readAssets(group){
  return Object.fromEntries(await Promise.all(Object.entries(groups[group]).map(async ([id,file])=>{
    const r=await fetch(new URL(file,import.meta.url));
    if(!r.ok)throw Error('Asset unavailable');
    return [id,await r.arrayBuffer()];
  })));
}
