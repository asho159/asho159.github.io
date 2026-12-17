export function makeSoftShadowMaterial(T){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d'),fade=ctx.createRadialGradient(32,32,2,32,32,31);
  fade.addColorStop(0,'rgba(13,16,21,.53)');
  fade.addColorStop(.59,'rgba(13,16,21,.39)');
  fade.addColorStop(1,'rgba(13,16,21,0)');
  ctx.fillStyle=fade;
  ctx.fillRect(0,0,64,64);
  return new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false});
}

// Sample the receiving surface, independently of the chassis and camera.
// The reference elevation keeps the decal on its own road under a bridge.
export function makeGroundShadow(T,material,width,length,centerZ=0){
  const columns=3,rows=5;
  const positions=new Float32Array((columns+1)*(rows+1)*3),uv=[],triangles=[];
  for(let row=0;row<=rows;row++)for(let col=0;col<=columns;col++){
    uv.push(col/columns,1-row/rows);
    if(col===columns||row===rows)continue;
    const i=row*(columns+1)+col,next=i+columns+1;
    triangles.push(i,next,i+1,i+1,next,next+1);
  }
  const geometry=new T.BufferGeometry();
  const position=new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',position);
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(triangles);
  geometry.boundingSphere=new T.Sphere(new T.Vector3(),length+width);
  const mesh=new T.Mesh(geometry,material.clone());
  mesh.name='Road contact shadow';
  mesh.visible=false;
  mesh.renderOrder=-7;
  let drawn=false,previousHeight,previousDirection,previousStrength,previousYaw;
  return {mesh,update(target,heightAt,direction,strength){
    mesh.visible=target.visible&&strength>0&&Boolean(heightAt);
    if(!mesh.visible)return;
    const {x,y,z}=target.position,yaw=target.rotation.y;
    if(previousHeight===heightAt&&previousDirection===direction&&previousStrength===strength&&
      Math.abs(yaw-previousYaw)<.003&&mesh.position.distanceToSquared(target.position)<.0016){
      mesh.visible=drawn;
      return;
    }
    previousHeight=heightAt;previousDirection=direction;previousStrength=strength;previousYaw=yaw;
    const dx=Math.sin(yaw),dz=Math.cos(yaw);
    // Low sun stretches the shadow down-sun. Overcast and night leave contact only.
    const cast=.33*strength/Math.max(2,direction[1]);
    const sx=-direction[0]*cast,sz=-direction[2]*cast;
    mesh.position.set(x,y,z);
    let found=false;
    for(let row=0;row<=rows;row++)for(let col=0;col<=columns;col++){
      const u=(col/columns-.5)*width,v=(row/rows-.5)*length+centerZ;
      const wx=u*dz+v*dx+sx*(.5+row/rows),wz=-u*dx+v*dz+sz*(.5+row/rows);
      const surface=heightAt(x+wx,z+wz,y);
      found||=surface!==undefined;
      // Uncovered vertices go below the visible ground at the edge of a deck.
      position.setXYZ(row*(columns+1)+col,wx,(surface??y-.34)-y+.007,wz);
    }
    mesh.visible=drawn=found;
    position.needsUpdate=true;
  }};
}
