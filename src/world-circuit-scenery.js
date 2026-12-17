import {nearestClearSite} from './structure-clearance.js';
import {westFromEast} from './tracks/world-circuits.js?v=107';

// Footprints digitized against the aerial views, in the reference image's
// 380 × 310 coordinate system. Height and façade details are approximations.
const SITES={
  bahrain:{
    structures:[[121,143,10,112,9,0,'pit'],[102,140,12,100,14,0,'stand'],[122,233,17,12,22,0,'tower'],[181,46,27,12,7,12,'hall']],
    roads:[[[72,20],[71,150],[75,235]],[[311,5],[306,177],[302,302]]],
    lands:[['sand',[[145,83],[196,77],[226,91],[174,127],[148,141]]],['sand',[[203,201],[239,231],[283,228],[299,168],[277,139]]]],
  },
  suzuka:{
    structures:[[283,166,40,9,9,39,'pit'],[299,140,44,9,15,39,'stand'],[240,204,35,12,12,-12,'hall'],[103,146,31,12,7,11,'hall']],
    roads:[[[247,211],[321,198],[348,164],[357,112],[332,58]]],
    lands:[['forest',[[7,14],[92,17],[110,67],[64,95],[4,99]]],['forest',[[126,46],[185,39],[228,59],[205,95],[157,102]]],['forest',[[35,169],[103,164],[122,193],[88,254],[25,247]]]],
  },
  imola:{
    structures:[[235,96,58,8,11,-5,'pit'],[247,117,47,5,13,-5,'stand'],[151,118,21,13,8,13,'hall'],[284,81,25,13,11,-7,'hall']],
    roads:[[[181,80],[232,78],[288,78],[352,54]],[[5,191],[73,169],[115,142]]],
    lands:[['forest',[[14,212],[75,213],[135,248],[102,291],[18,278]]],['forest',[[57,146],[118,128],[147,168],[127,197],[68,183]]]],
  },
  monaco:{
    structures:[[127,139,29,10,22,-16,'city'],[163,120,25,16,25,10,'city'],[173,136,23,10,18,-18,'city'],[242,117,24,15,29,-20,'city'],[270,33,22,14,27,23,'city'],[203,70,21,15,24,-30,'city'],[67,171,18,23,18,-5,'city'],[66,221,17,26,19,-6,'city']],
    roads:[[[61,121],[122,103],[170,86],[220,65]],[[23,253],[64,263],[114,282],[143,291]]],
    lands:[['water',[[113,165],[159,158],[230,149],[280,142],[292,119],[316,122],[365,76],[377,78],[377,306],[234,305],[298,239],[252,226],[207,240],[123,239],[108,218]]]],
  },
  silverstone:{
    structures:[[122,182,6,38,9,30,'pit'],[233,45,53,7,8,0,'hall'],[235,21,52,6,13,0,'stand'],
      [117,169,32,6,11,-25,'stand'],[277,204,34,8,11,-40,'hall']],
    roads:[[[42,20],[68,94],[101,156],[64,218],[94,271]],[[337,100],[337,157],[309,232],[260,288]]],
    lands:[['forest',[[283,0],[372,0],[373,83],[338,86],[297,54]]],['field',[[21,227],[62,202],[86,254],[61,282],[21,278]]]],
  },
  singapore:{
    // Keep the garage footprint within the straight before the final bends.
    structures:[[306,116,9,86,11,1,'pit'],[335,163,8,83,15,-3,'stand'],[195,98,27,21,31,0,'city'],[147,84,18,23,43,-18,'city'],[25,193,15,21,43,-20,'city'],[158,259,14,10,37,-14,'city'],[178,259,14,10,37,-14,'city'],[198,259,14,10,37,-14,'city']],
    roads:[[[264,3],[267,87],[268,208],[247,305]],[[310,116],[340,105],[374,89]]],
    lands:[['water',[[340,16],[380,10],[380,309],[260,307],[274,227],[356,216],[354,118]]],['water',[[115,219],[153,210],[219,213],[253,229],[246,305],[108,305]]]],
  },
  abuDhabi:{
    structures:[[188,179,64,8,11,-7,'pit'],[181,156,65,8,16,-7,'stand'],[204,252,35,11,19,22,'hall'],[231,149,18,30,12,0,'stand']],
    roads:[[[96,0],[86,87],[81,149],[56,249]],[[263,35],[258,92],[265,168],[278,275]]],
    lands:[['water',[[260,49],[294,43],[316,74],[288,93],[285,143],[305,194],[312,267],[290,311],[265,303],[273,264],[263,220],[254,167],[252,95]]],['water',[[178,193],[213,188],[233,184],[233,219],[219,234],[194,221]]]],
  },
};

function aerialProjection(course){
  const {extent,origin}=course.worldScenery;
  const [west,south,east,north]=extent;
  const measureX=(east-west)*111319*Math.cos(origin[1]*Math.PI/180)/380;
  const measureZ=(north-south)*111132/310;
  const project=([u,v])=>[westFromEast((west-origin[0])*111319*Math.cos(origin[1]*Math.PI/180)+u*measureX),
    (north-origin[1])*111132-v*measureZ];
  return {project,measureX,measureZ};
}

function contains(points,x,z){
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [ax,az]=points[i],[bx,bz]=points[j];
    if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
  }
  return inside;
}

export function worldTerrain(course){
  const points=course.points.filter((_,i)=>i%7===0);
  function landHeight(x,z){
    let distance=Infinity,height=0;
    for(const p of points){
      const gap=(p.x-x)**2+(p.z-z)**2;
      if(gap<distance){distance=gap;height=p.y;}
    }
    // Give the road, runoff and boundary mesh clearance over the terrain.
    const shade=Math.sin(x*.014+z*.015)*Math.cos(z*.009);
    return height-1.8+Math.min(1,Math.sqrt(distance)/170)*shade*2.6;
  }
  const {project}=aerialProjection(course);
  const water=SITES[course.environmentType].lands.filter(([name])=>name==='water').map(([,polygon])=>{
    const shore=polygon.map(project);
    return {shore,height:Math.min(...shore.map(([x,z])=>landHeight(x,z)))-.22};
  });
  const heightAtWater=(x,z)=>water.find(({shore})=>contains(shore,x,z))?.height;
  function elevation(x,z){
    const sea=heightAtWater(x,z);
    return sea===undefined?landHeight(x,z):Math.min(landHeight(x,z),sea-3);
  }
  const xs=points.map(p=>p.x),zs=points.map(p=>p.z),step=19;
  const originX=Math.min(...xs)-550,originZ=Math.min(...zs)-550;
  const columns=Math.ceil((Math.max(...xs)-originX+550)/step),rows=Math.ceil((Math.max(...zs)-originZ+550)/step);
  return {originX,originZ,step,columns,rows,elevation,landHeight,
    vertex:(i,j)=>elevation(originX+i*step,originZ+j*step)};
}

export function buildWorldScenery(T,group,course,batch,surface,textures,relief,roadBlocked){
  const {project,measureX,measureZ}=aerialProjection(course);
  const site=SITES[course.environmentType];
  const occupied=[];
  const palette={pit:[0xbac0be,0x69757c],stand:[0x738ea3,0xc9ceca],
    city:[0xc3baba,0x6c777c],hall:[0xe0ded4,0x82999b],tower:[0xbdad98,0xf1e9d8]};
  for(const [u,v,width,depth,height,angle,kind] of site.structures){
    const [originalX,originalZ]=project([u,v]),w=width*measureX,d=depth*measureZ;
    // Some existing GP garages cover aerial footprints. Keep separate scenery
    // clear of the shared road/garage geometry.
    if(course.points.some(p=>Math.hypot(p.x-originalX,p.z-originalZ)<course.width/2+Math.min(w,d)/2+1))continue;
    const yaw=-angle*Math.PI/180;
    const standExtension=kind==='stand'?4.3:0;
    const sitePosition=nearestClearSite(originalX,originalZ,(x,z)=>{
      const base=relief.elevation(x,z);
      if(relief.landHeight(x,z)-base>1&&
        (x!==originalX||z!==originalZ))return false;
      return !roadBlocked(x+Math.sin(yaw)*standExtension/2,z+Math.cos(yaw)*standExtension/2,
        w+.5,d+.5+standExtension,yaw,base,base+height+.7);
    });
    if(!sitePosition)continue;
    const [x,z]=sitePosition,base=relief.elevation(x,z);
    const [walls,roof]=palette[kind];
    occupied.push([x,z,w/2+5,d/2+5]);
    batch.box(walls,x,base+height/2,z,w,height,d,yaw);
    batch.box(roof,x,base+height+.35,z,w+.45,.7,d+.45,yaw);
    const trim=kind==='city'?0x6f838b:0x425762;
    for(let level=3;level<height-1;level+=3.4){
      for(const side of [-1,1]){
        const off=side*(d/2+.12);
        batch.box(trim,x+Math.sin(yaw)*off,base+level,z+Math.cos(yaw)*off,w*.88,.84,.16,yaw);
      }
    }
    if(kind==='stand')for(let step=0;step<5;step++){
      const off=d/2+step*.92;
      batch.box(step%2?0x8b9ca6:0xd1d0c8,x+Math.sin(yaw)*off,
        base+height*.62-step*.83,z+Math.cos(yaw)*off,w,.64,1.1,yaw);
    }
  }
  const asphalt=new T.MeshStandardMaterial({map:textures.aggregate,color:0x777b7e,roughness:1,side:T.DoubleSide});
  const water=new T.MeshStandardMaterial({color:0x245660,roughness:.42,side:T.DoubleSide});
  const forest=new T.MeshStandardMaterial({map:textures.verge,color:0x475f3c,roughness:1,side:T.DoubleSide});
  const sand=new T.MeshStandardMaterial({map:textures.verge,color:0xc9b687,roughness:1,side:T.DoubleSide});
  const field=new T.MeshStandardMaterial({map:textures.verge,color:0x7a8955,roughness:1,side:T.DoubleSide});
  const materials={water,forest,sand,field};
  function area(path,material,raise){
    const points=path.map(project),shape=points.map(([x,z])=>new T.Vector2(x,z));
    const sea=Math.min(...points.map(([x,z])=>relief.landHeight(x,z)))-.22;
    const vertices=points.flatMap(([x,z])=>[x,material===water?sea:relief.elevation(x,z)+raise,z]);
    const uv=points.flatMap(([x,z])=>[x*.12,z*.12]);
    const mesh=surface(T,vertices,T.ShapeUtils.triangulateShape(shape,[]).flat(),uv,material);
    if(material!==water)mesh.name='Mapped land';
    group.add(mesh);
  }
  for(const [name,path] of site.lands)area(path,materials[name],.12);
  for(const path of site.roads)for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
    const x=Math.sin(angle)*1.1,z=-Math.cos(angle)*1.1;
    area([[a[0]+x,a[1]+z],[b[0]+x,b[1]+z],[b[0]-x,b[1]-z],[a[0]-x,a[1]-z]],asphalt,.18);
  }
  return occupied;
}
