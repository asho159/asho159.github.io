import {BackSide, DoubleSide, RepeatWrapping, Matrix3, Matrix4, Color, Vector3} from './three.module.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const linearByte = x => 255 * (x < .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055);
const textures = new WeakMap();
const VERTEX = 11;

function textureLevels(texture) {
  const img = texture?.image;
  if (!img || !(img.naturalWidth || img.width)) return null;
  const previous=textures.get(img);
  const version=img.getContext?texture.version:0;
  if(previous?.version===version)return previous.levels;
  const levels = [];
  let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  try {
    let source = img;
    do {
      const canvas = document.createElement('canvas');
      canvas.width=w; canvas.height=h;
      const ctx = canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(source,0,0,w,h);
      levels.push({w,h,p:ctx.getImageData(0,0,w,h).data});
      if(img.getContext&&!texture.generateMipmaps||w===1&&h===1)break;
      source=canvas; w=Math.max(1,w>>1); h=Math.max(1,h>>1);
    } while(true);
  } catch {return null;}
  textures.set(img,{version,levels});
  return levels;
}

// Each vertex carries view-space coordinates, projected coordinates, 1/z,
// UV, diffuse and highlight terms. Clipping happens before perspective division.
export class SoftwareRenderer {
  constructor(options) {
    this.canvas=options.canvas||options;
    this.ctx=this.canvas.getContext('2d',{alpha:true});
    this.shadowMap={}; this.ratio=1;
    this.vertices=new Float64Array(0);
    this.matrix=new Matrix4(); this.normal=new Matrix3();
    this.instance=new Matrix4();this.world=new Matrix4();
    this.sun=new Vector3();this.sky=new Vector3();this.fill=new Vector3();this.rim=new Vector3();
    this.color=new Color();this.tint=new Color();
  }
  setPixelRatio(ratio){this.ratio=Math.min(ratio,1.55);}
  getPixelRatio(){return this.ratio;}
  setSize(w,h){
    this.canvas.width=Math.floor(w*this.ratio);this.canvas.height=Math.floor(h*this.ratio);
    this.surface=null;
  }
  setAnimationLoop(fn){
    let prev=-100;
    const run=t=>{if(t-prev>=15){prev=t;fn(t);}requestAnimationFrame(run);};
    requestAnimationFrame(run);
  }
  project(a,i) {
    const d=1/a[i+2];
    a[i+3]=this.cx+a[i]*this.fx*d;
    a[i+4]=this.cy-a[i+1]*this.fy*d;
    a[i+5]=d;
  }
  // Clip one triangle crossing the near plane. Most geometry takes the fast path.
  clipTriangle(a,ia,ib,ic,style) {
    const near=this.camera.near,clipped=[];
    const ids=[ia,ib,ic];
    let prev=ic;
    for(const cur of ids){
      const inPrev=a[prev+2]>=near,inCur=a[cur+2]>=near;
      if(inPrev!==inCur){
        const t=(near-a[prev+2])/(a[cur+2]-a[prev+2]);
        const v=new Float64Array(VERTEX);
        for(let j=0;j<VERTEX;j++)v[j]=a[prev+j]+(a[cur+j]-a[prev+j])*t;
        this.project(v,0);clipped.push(v);
      }
      if(inCur)clipped.push(a.subarray(cur,cur+VERTEX));
      prev=cur;
    }
    for(let i=1;i+1<clipped.length;i++){
      this.raster(clipped[0],0,clipped[i],0,clipped[i+1],0,style);
    }
  }
  raster(a,A,b,B,c,C,s) {
    const ax=a[A+3],ay=a[A+4],bx=b[B+3],by=b[B+4],cx=c[C+3],cy=c[C+4];
    const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
    if(Math.abs(area)<.015 || (s.side!==DoubleSide && (s.side===BackSide?area<0:area>0)))return;
    const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)),x1=Math.min(this.w-1,Math.floor(Math.max(ax,bx,cx)-.5));
    const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)),y1=Math.min(this.h-1,Math.floor(Math.max(ay,by,cy)-.5));
    if(x0>x1||y0>y1)return;
    const inverse=1/area, dAx=(by-cy)*inverse,dAy=(cx-bx)*inverse,dBx=(cy-ay)*inverse,dBy=(ax-cx)*inverse;
    let rowA=((by-cy)*(x0+.5-cx)+(cx-bx)*(y0+.5-cy))*inverse;
    let rowB=((cy-ay)*(x0+.5-cx)+(ax-cx)*(y0+.5-cy))*inverse;
    const z1=a[A+5],z2=b[B+5],z3=c[C+5], dz1=z1-z3,dz2=z2-z3;
    const u1=a[A+6]*z1,u2=b[B+6]*z2,u3=c[C+6]*z3;
    const v1=a[A+7]*z1,v2=b[B+7]*z2,v3=c[C+7]*z3;
    const l1=a[A+8],l2=b[B+8],l3=c[C+8],s1=a[A+9],s2=b[B+9],s3=c[C+9];
    let tex=null,footprint=null;
    if(s.detail&&s.levels?.length>1&&y1-y0>=3){
      const du1=u1-u3,du2=u2-u3,dv1=v1-v3,dv2=v2-v3;
      const base=s.levels[0];
      // The texel footprint on a grazing road changes along the triangle.
      // Sample it once per row using the perspective-correct gradients.
      footprint=[dAx*dz1+dBx*dz2,dAy*dz1+dBy*dz2,
        dAx*du1+dBx*du2,dAy*du1+dBy*du2,dAx*dv1+dBx*dv2,dAy*dv1+dBy*dv2,
        base.w,base.h];
      tex=base;
    }else if(s.levels){
      const base=s.levels[0];
      const uvArea=Math.abs((a[A+6]-c[C+6])*(b[B+7]-c[C+7])-(a[A+7]-c[C+7])*(b[B+6]-c[C+6]));
      const lod=clamp(Math.floor(Math.log2(Math.sqrt(base.w*base.h*uvArea/Math.abs(area))||1)) ,0,s.levels.length-1);
      tex=s.levels[lod];
    }
    const fog=s.fog;
    const distant=fog&&Math.min(z1,z2,z3)<fog.inverseNear;
    const data=this.pixels,depth=this.depth;
    const wireWidth=.8,farInverse=1/this.camera.far;
    const edgeA=wireWidth*Math.hypot(dAx,dAy),edgeB=wireWidth*Math.hypot(dBx,dBy),edgeC=wireWidth*Math.hypot(dAx+dBx,dAy+dBy);
    for(let y=y0;y<=y1;y++,rowA+=dAy,rowB+=dBy){
      if(footprint){
        const [zx,zy,ux,uy,vx,vy,tw,th]=footprint;
        // Find the covered interval at this scanline before sampling its midpoint.
        let left=0,right=x1-x0;
        if(dAx>0)left=Math.max(left,-rowA/dAx);else if(dAx<0)right=Math.min(right,-rowA/dAx);
        if(dBx>0)left=Math.max(left,-rowB/dBx);else if(dBx<0)right=Math.min(right,-rowB/dBx);
        const wc=1-rowA-rowB,step=-dAx-dBx;
        if(step>0)left=Math.max(left,-wc/step);else if(step<0)right=Math.min(right,-wc/step);
        if(left>right)continue;
        const mid=(left+right)*.5,ma=rowA+mid*dAx,mb=rowB+mid*dBx;
        const inv=z3+ma*dz1+mb*dz2;
        const u=(u3+ma*(u1-u3)+mb*(u2-u3))/inv,v=(v3+ma*(v1-v3)+mb*(v2-v3))/inv;
        const ax=(ux-u*zx)*tw,ay=(vx-v*zx)*th;
        const bx=(uy-u*zy)*tw,by=(vy-v*zy)*th;
        const majorSquared=Math.max(ax*ax+ay*ay,bx*bx+by*by);
        // Keep more detail across a grazing surface while filtering along it.
        const minorSquared=(ax*by-ay*bx)**2/Math.max(1e-8,majorSquared);
        const texelsSquared=(s.detail==='wire'?majorSquared:Math.max(minorSquared,majorSquared*.32))/(inv*inv);
        const lod=clamp(Math.round(.5*Math.log2(Math.max(1,texelsSquared))),0,s.levels.length-1);
        tex=s.levels[lod];
      }
      let wa=rowA,wb=rowB;
      for(let x=x0,i=y*this.w+x0;x<=x1;x++,i++,wa+=dAx,wb+=dBx){
        const wc=1-wa-wb;
        if(wa<-.000002||wb<-.000002||wc<-.000002)continue;
        if(s.wire&&wa>edgeA&&wb>edgeB&&wc>edgeC)continue;
        const z=z3+wa*dz1+wb*dz2;
        if(z<farInverse||s.test&&z<depth[i]*(1-1e-7))continue;
        let alpha=s.alpha,r=s.r,g=s.g,bl=s.b;
        if(tex){
          const rawU=(u3+wa*(u1-u3)+wb*(u2-u3))/z,rawV=(v3+wa*(v1-v3)+wb*(v2-v3))/z;
          const u=(s.repeatS?rawU-Math.floor(rawU):clamp(rawU,0,1))*(tex.w-1);
          const v=(s.repeatT?rawV-Math.floor(rawV):clamp(rawV,0,1))*(tex.h-1);
          const xtex=u|0,ytex=v|0,k=(ytex*tex.w+xtex)*4;
          const k1=k+4*(xtex+1<tex.w),k2=k+4*tex.w*(ytex+1<tex.h),k3=k2+k1-k;
          const du=u-xtex,dv=v-ytex,aa=(1-du)*(1-dv),ab=du*(1-dv),ac=(1-du)*dv,ad=du*dv;
          const p=tex.p;
          alpha*=(p[k+3]*aa+p[k1+3]*ab+p[k2+3]*ac+p[k3+3]*ad)/255;
          if(alpha<s.cutout||alpha<.008)continue;
          if(s.cutout>0&&!s.blend)alpha=1;
          r*= (p[k]*aa+p[k1]*ab+p[k2]*ac+p[k3]*ad)/255;
          g*= (p[k+1]*aa+p[k1+1]*ab+p[k2+1]*ac+p[k3+1]*ad)/255;
          bl*=(p[k+2]*aa+p[k1+2]*ab+p[k2+2]*ac+p[k3+2]*ad)/255;
        }
        const lighting=l3+wa*(l1-l3)+wb*(l2-l3), spec=s3+wa*(s1-s3)+wb*(s2-s3);
        r=r*lighting+spec;g=g*lighting+spec;bl=bl*lighting+spec*1.03;
        if(distant&&z<fog.inverseNear){
          const haze=clamp((1/z-fog.near)*fog.scale,0,1);
          const amount=haze*haze*(3-2*haze);
          r+=(fog.r-r)*amount;g+=(fog.g-g)*amount;bl+=(fog.b-bl)*amount;
        }
        const oi=i*4;
        if(alpha>=.995){data[oi]=r;data[oi+1]=g;data[oi+2]=bl;data[oi+3]=255;}
        else{
          const back=(1-alpha)*data[oi+3]/255,combined=back+alpha;
          data[oi]=(r*alpha+data[oi]*back)/combined;
          data[oi+1]=(g*alpha+data[oi+1]*back)/combined;
          data[oi+2]=(bl*alpha+data[oi+2]*back)/combined;
          data[oi+3]=255*combined;
        }
        if(s.write)depth[i]=z;
      }
    }
  }
  lines(o,view){
    const g=o.geometry,p=g.attributes.position.array,m=view.elements,c=o.material;
    const {near,far}=this.camera;
    const tint=new Color(0xb4bec3);
    const base=c.color||tint;
    const channel=[linearByte(base.r),linearByte(base.g),linearByte(base.b)];
    for(let j=0;j<p.length;j+=6){
      const pair=[];
      for(const k of [j,j+3]){
        const x=p[k],y=p[k+1],z=p[k+2];
        pair.push([m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],-(m[2]*x+m[6]*y+m[10]*z+m[14])]);
      }
      let [a,b]=pair;if(a[2]<near&&b[2]<near)continue;
      if(a[2]<near||b[2]<near){
        const q=a[2]<near?a:b,r=q===a?b:a,t=(near-q[2])/(r[2]-q[2]);
        q[0]+=(r[0]-q[0])*t;q[1]+=(r[1]-q[1])*t;q[2]=near;
      }
      const sx=this.cx+this.fx*a[0]/a[2],sy=this.cy-this.fy*a[1]/a[2];
      const dx=this.cx+this.fx*b[0]/b[2]-sx,dy=this.cy-this.fy*b[1]/b[2]-sy;
      let lo=0,hi=1;
      for(const [origin,d,max] of [[sx,dx,this.w],[sy,dy,this.h]]){
        if(!d){if(origin<0||origin>max)hi=-1;continue;}
        const t0=-origin/d,t1=(max-origin)/d;
        lo=Math.max(lo,Math.min(t0,t1));hi=Math.min(hi,Math.max(t0,t1));
      }
      if(lo>hi)continue;
      const vertical=Math.abs(dy)>Math.abs(dx),steps=Math.max(1,Math.ceil((hi-lo)*Math.max(Math.abs(dx),Math.abs(dy))));
      let col=channel;
      if(g.attributes.color){
        const ca=g.attributes.color.array;
        col=[linearByte(ca[j]),linearByte(ca[j+1]),linearByte(ca[j+2])];
      }
      for(let n=0;n<=steps;n++){
        const t=lo+(hi-lo)*n/steps,x=sx+t*dx,y=sy+t*dy,iz=(1-t)/a[2]+t/b[2];
        const frac=vertical?x-Math.floor(x):y-Math.floor(y);
        for(let k=0;k<2;k++){
          const px=Math.floor(x)+(vertical?k:0),py=Math.floor(y)+(vertical?0:k);
          if(px<0||py<0||px>=this.w||py>=this.h)continue;
          const i=py*this.w+px;if(iz<this.depth[i]||iz<1/far)continue;
          const opacity=(k?frac:1-frac)*(c.opacity??1)*.62*Math.min(1,6*iz);
          const d=i*4,back=(1-opacity)*this.pixels[d+3]/255,combined=opacity+back;
          if(combined<.002)continue;
          for(let h=0;h<3;h++)this.pixels[d+h]=(col[h]*opacity+this.pixels[d+h]*back)/combined;
          this.pixels[d+3]=combined*255;
        }
      }
    }
  }
  drawMesh(o,world,color){
    const g=o.geometry,m=o.material;
    if(!g||!m||!m.visible||m.isShadowMaterial||Array.isArray(m))return;
    if(m.map&&!m.map.image)return;
    const view=this.matrix.multiplyMatrices(this.camera.matrixWorldInverse,world);
    if(o.isLineSegments){this.lines(o,view);return;}
    const {near,far}=this.camera;
    if(!g.boundingSphere)g.computeBoundingSphere();
    const e=view.elements,sp=g.boundingSphere,center=sp.center;
    const z=-(e[2]*center.x+e[6]*center.y+e[10]*center.z+e[14]);
    const radius=sp.radius*world.getMaxScaleOnAxis();
    if(z+radius<near||z-radius>far)return;
    const x=e[0]*center.x+e[4]*center.y+e[8]*center.z+e[12],y=e[1]*center.x+e[5]*center.y+e[9]*center.z+e[13];
    if(Math.abs(x)>(z+radius)*this.cx/this.fx+radius||Math.abs(y)>(z+radius)*this.cy/this.fy+radius)return;
    const pos=g.attributes.position.array,norm=g.attributes.normal?.array,uv=g.attributes.uv?.array,idx=g.index?.array;
    const count=g.attributes.position.count;
    if(this.vertices.length<count*VERTEX)this.vertices=new Float64Array(count*VERTEX);
    const a=this.vertices,n=this.normal.getNormalMatrix(view).elements;
    const ambient=this.weatherAmbient??1,direct=this.weatherSun??1;
    const metal=m.metalness||0,rough=m.roughness??1, basic=m.isMeshBasicMaterial;
    const surface=m.userData.gcsSurface,shade=surface&&m.vertexColors&&g.attributes.color;
    const colorM=this.color.copy(m.color||this.tint.set(0xffffff));if(color)colorM.multiply(color);
    const style={r:linearByte(colorM.r),g:linearByte(colorM.g),b:linearByte(colorM.b),
      levels:textureLevels(m.map),detail:m.map?.userData.roadDetail,alpha:m.opacity??1,test:m.depthTest!==false,write:m.depthWrite!==false,
      repeatS:m.map?.wrapS===RepeatWrapping,repeatT:m.map?.wrapT===RepeatWrapping,
      wire:m.wireframe,side:m.side,cutout:m.alphaTest||0,blend:m.transparent,fog:m.fog!==false?this.fog:null};
    for(let i=0;i<count;i++){
      const j=i*3,k=i*VERTEX,px=pos[j],py=pos[j+1],pz=pos[j+2];
      a[k]=e[0]*px+e[4]*py+e[8]*pz+e[12];a[k+1]=e[1]*px+e[5]*py+e[9]*pz+e[13];
      a[k+2]=-(e[2]*px+e[6]*py+e[10]*pz+e[14]);
      if(a[k+2]>=near)this.project(a,k);
      if(uv){a[k+6]=uv[i*2];a[k+7]=m.map?.flipY===false?uv[i*2+1]:1-uv[i*2+1];}
      let light=1,highlight=0;
      if(norm&&!basic){
        const nx=norm[j],ny=norm[j+1],nz=norm[j+2];
        let X=n[0]*nx+n[3]*ny+n[6]*nz,Y=n[1]*nx+n[4]*ny+n[7]*nz,Z=n[2]*nx+n[5]*ny+n[8]*nz;
        const normScale=1/(Math.sqrt(X*X+Y*Y+Z*Z)||1);X*=normScale;Y*=normScale;Z*=normScale;
        if(m.side===DoubleSide&&-X*a[k]-Y*a[k+1]+Z*a[k+2]<0){X=-X;Y=-Y;Z=-Z;}
        const sun=Math.max(0,X*this.sun.x+Y*this.sun.y+Z*this.sun.z);
        const hemi=.5+.5*(X*this.sky.x+Y*this.sky.y+Z*this.sky.z);
        light=(.40+.36*hemi)*ambient+.38*sun*direct;
        // Reflected studio panels make satin alloy and soft rubber pick up
        // different highlights as the camera travels around the actual mesh.
        const vx=-a[k],vy=-a[k+1],vz=a[k+2];
        const iv=1/(Math.sqrt(vx*vx+vy*vy+vz*vz)||1);
        const facing=Math.max(0,(X*vx+Y*vy+Z*vz)*iv);
        const rx=2*facing*X-vx*iv,ry=2*facing*Y-vy*iv,rz=2*facing*Z-vz*iv;
        const reflected=rx*this.sky.x+ry*this.sky.y+rz*this.sky.z;
        const key=Math.max(0,rx*this.fill.x+ry*this.fill.y+rz*this.fill.z);
        const rim=Math.max(0,rx*this.rim.x+ry*this.rim.y+rz*this.rim.z);
        const gloss=1-rough,edge=(1-facing)*(1-facing)*(1-facing);
        const broad=key*key*key;const trim=rim*rim*rim*rim;
        const env=.23+.68*Math.max(0,reflected)+.54*broad+trim*.39;
        light*=(1-metal*.51);
        highlight=metal*(9+env*75)+(5+gloss*27+edge*24)*(broad*.76+trim*.59)+edge*(3+gloss*9);
        if(surface){
          const strip=Math.max(0,1-Math.abs(reflected-.23)*8);
          const glint=broad**6+trim**5;
          if(surface==='carbon'){
            light*=1.16;
            highlight+=5+glint*52+edge*30+strip*strip*21;
          }else if(surface==='visor'){
            const pane=rx*this.fill.x+ry*this.fill.y+rz*this.fill.z-.67*reflected;
            const streak=Math.max(0,1-Math.abs(Math.abs(pane)-.52)*12);
            light=(.30+.32*Math.max(0,1+reflected))*ambient;
            highlight=5+Math.abs(reflected)*48+strip*76+glint*140+edge*68+streak*streak*117;
          }else if(surface==='rim'){
            highlight=5+env*21+glint*82+edge*20+strip*19;
          }else if(surface==='alloy'){
            highlight+=glint*68+strip*27+edge*29+Math.max(0,-reflected)*116;
          }else if(surface==='tread'){
            highlight+=hemi*7+9*edge+glint*6;
          }else if(surface==='pearl'){
            highlight+=glint*50+strip*21;
          }
          if(shade){
            const ao=shade.getX(i);
            light*=Math.sqrt(ao);highlight*=ao;
          }
        }
        if(m.emissive?.r>0)light+=.18*(m.emissiveIntensity??1);
      }
      a[k+8]=light;a[k+9]=highlight*(ambient+direct)*.5;
    }
    const size=idx?.length??count,col=g.attributes.color,cr=style.r,cg=style.g,cb=style.b;
    for(let j=0;j<size;j+=3){
      const ia=idx?idx[j]:j,ib=idx?idx[j+1]:j+1,ic=idx?idx[j+2]:j+2;
      const A=ia*VERTEX,B=ib*VERTEX,C=ic*VERTEX;
      if(col&&m.vertexColors&&!shade){
        style.r=cr*linearByte(col.getX(ia))/255;style.g=cg*linearByte(col.getY(ia))/255;style.b=cb*linearByte(col.getZ(ia))/255;
      }
      if(Math.min(a[A+2],a[B+2],a[C+2])>far)continue;
      if(a[A+2]>=near&&a[B+2]>=near&&a[C+2]>=near)this.raster(a,A,a,B,a,C,style);
      else if(a[A+2]>=near||a[B+2]>=near||a[C+2]>=near)this.clipTriangle(a,A,B,C,style);
    }
  }
  render(scene,camera){
    const ctx=this.ctx,w=this.canvas.width,h=this.canvas.height;
    if(!ctx||!w||!h)return;
    camera.updateMatrixWorld();scene.updateMatrixWorld();
    const driving=scene.getObjectByName('Testing circuit')?.visible;
    const items=[];let state='';
    scene.traverseVisible(o=>{
      if(!o.isMesh&&!o.isLineSegments)return;
      items.push(o);state+=o.id+'-'+Number(!!o.material?.wireframe)+'-'+Number(!!o.material?.map?.image)+' ';
    });
    const stamp=[w,h,...camera.matrixWorld.elements,...camera.projectionMatrix.elements,state,scene.background?.uuid||scene.background?.getHex?.(),scene.fog?.far,this.weatherAmbient,this.weatherSun,this.weatherDirection].join(',');
    if(!driving&&stamp===this.last){
      if(!scene.getObjectByName('SCUD paddock driver')?.visible)return;
      const now=performance.now();
      if(now-this.lastIdle<80)return;
      this.lastIdle=now;
    }
    this.last=stamp;
    if(!this.surface||this.surface.width!==w||this.surface.height!==h){
      this.surface=ctx.createImageData(w,h);
      this.depth=new Float32Array(w*h);
    }
    this.w=w;this.h=h;this.cx=w/2;this.cy=h/2;
    this.fx=w/2*camera.projectionMatrix.elements[0];this.fy=h/2*camera.projectionMatrix.elements[5];
    this.pixels=this.surface.data;this.pixels.fill(0);this.depth.fill(0);
    if(scene.background?.isColor){
      const clr=scene.background.getHex(),r=clr>>16,g=(clr>>8)&255,b=clr&255;
      new Uint32Array(this.pixels.buffer).fill((255<<24)|(b<<16)|(g<<8)|r);
    }
    this.camera=camera;
    const fog=scene.fog;
    this.fog=fog?.isFog?{
      near:fog.near,inverseNear:1/fog.near,scale:1/(fog.far-fog.near),
      r:linearByte(fog.color.r),g:linearByte(fog.color.g),b:linearByte(fog.color.b),
    }:null;
    if(this.weatherDirection)this.sun.fromArray(this.weatherDirection).normalize();
    else if(this.fog)this.sun.set(-.46,.79,.49);
    else this.sun.set(-.42,.78,.46);
    this.sun.transformDirection(camera.matrixWorldInverse);
    this.fill.set(-.52,.67,.53).transformDirection(camera.matrixWorldInverse);
    this.rim.set(.67,.53,-.52).transformDirection(camera.matrixWorldInverse);
    this.sky.set(0,1,0).transformDirection(camera.matrixWorldInverse);
    items.sort((a,b)=>Number(!!a.material?.transparent)-Number(!!b.material?.transparent)||a.renderOrder-b.renderOrder);
    for(const o of items){
      if(o.isInstancedMesh){
        for(let i=0;i<o.count;i++){
          o.getMatrixAt(i,this.instance);if(o.instanceColor)o.getColorAt(i,this.tint);
          this.drawMesh(o,this.world.multiplyMatrices(o.matrixWorld,this.instance),o.instanceColor?this.tint:null);
        }
      }else this.drawMesh(o,o.matrixWorld,null);
    }
    ctx.putImageData(this.surface,0,0);
  }
}
