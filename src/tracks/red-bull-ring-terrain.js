import {terrainNear,terrainFar,woods} from './red-bull-ring-data.js';

const cache=new WeakMap();
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const smooth=t=>t*t*(3-2*t);
const dataGrid=([originX,originZ,columns,rows,step,heights])=>{
  const vertex=(i,j)=>heights[j*columns+i]*.1;
  return {
    originX,originZ,columns,rows,step,vertex,
    elevation(x,z){
      const u=clamp((x-originX)/step,0,columns-1),v=clamp((z-originZ)/step,0,rows-1);
      const i=Math.min(Math.floor(u),columns-2),j=Math.min(Math.floor(v),rows-2),a=u-i,b=v-j;
      return (1-b)*((1-a)*vertex(i,j)+a*vertex(i+1,j))+b*((1-a)*vertex(i,j+1)+a*vertex(i+1,j+1));
    },
  };
};
export const distantSpielberg=dataGrid(terrainFar);
const near=dataGrid(terrainNear);

const forests=woods.map(path=>{
  const xs=path.map(p=>p[0]),zs=path.map(p=>p[1]);
  return {path,x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)};
});
export function spielbergWoodland(x,z){
  for(const {path,x0,x1,z0,z1} of forests){
    if(x<x0||x>x1||z<z0||z>z1)continue;
    let inside=false;
    for(let i=0,j=path.length-1;i<path.length;j=i++){
      const [a,b]=path[i],[c,d]=path[j];
      if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)inside=!inside;
    }
    if(inside)return true;
  }
  return false;
}

export function createSpielbergTerrain(course){
  if(cache.has(course))return cache.get(course);
  const span=24,cells=new Map();
  const key=(x,z)=>Math.floor(x/span)+','+Math.floor(z/span);
  function add(points,width){
    for(let i=0;i<points.length-1;i++){
      const a=points[i],b=points[i+1];
      const item={a,b,width:width??a.halfWidth};
      const minX=Math.floor((Math.min(a.x,b.x)-48)/span),maxX=Math.floor((Math.max(a.x,b.x)+48)/span);
      const minZ=Math.floor((Math.min(a.z,b.z)-48)/span),maxZ=Math.floor((Math.max(a.z,b.z)+48)/span);
      for(let x=minX;x<=maxX;x++)for(let z=minZ;z<=maxZ;z++){
        const cell=x+','+z;
        if(!cells.has(cell))cells.set(cell,[]);
        cells.get(cell).push(item);
      }
    }
  }
  add([...course.points,course.points[0]]);
  if(course.pitLane)add(course.pitLane.points,course.pitLane.width/2);
  function elevation(x,z){
    const survey=near.elevation(x,z);
    let nearest=Infinity,height=survey,limit=0;
    for(const {a,b,width} of cells.get(key(x,z))??[]){
      const dx=b.x-a.x,dz=b.z-a.z;
      const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz),0,1);
      const gap=(x-a.x-dx*t)**2+(z-a.z-dz*t)**2;
      if(gap>=nearest)continue;
      nearest=gap;height=a.y+(b.y-a.y)*t;limit=width;
    }
    const blend=smooth(clamp((Math.sqrt(nearest)-limit-2)/36,0,1));
    return height-.18+(survey-height+.18)*blend;
  }
  const result={...near,elevation,vertex:(i,j)=>elevation(near.originX+i*near.step,near.originZ+j*near.step)};
  cache.set(course,result);
  return result;
}
