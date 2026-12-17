import * as T from './three.module.js';
import {TIMES,WEATHER} from './weather.js?v=67';

// Panoramic light rig. The bright cards have real radiance above white so that
// polished metal, clearcoat, and rough carbon reflect them at different widths.
function makeSoftboxes(renderer,outdoor=false){
  const width=outdoor?256:512,height=width/2,data=new Float32Array(width*height*4);
  const cards=(outdoor?[]:[
    [-.52,.67,.53,.57,.23,7.4,[1,.97,.93]],
    [.67,.53,-.52,.70,.15,5.8,[.88,.93,1]],
    [-.72,.20,-.66,.52,.075,3.5,[.86,.92,1]],
    [.35,.91,.22,.50,.24,2.2,[1,1,1]],
    [-.51,.22,-.84,.95,.046,5.4,[.91,.96,1]],
    [.98,.12,.18,.048,.58,3.8,[1,.97,.94]]
  ]).map(([x,y,z,w,h,power,tint])=>{
    const d=new T.Vector3(x,y,z).normalize(),r=new T.Vector3().crossVectors(new T.Vector3(0,1,0),d).normalize();
    return {d,r,u:new T.Vector3().crossVectors(d,r),w,h,power,tint};
  });
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const a=((i+.5)/width-.5)*2*Math.PI,b=((j+.5)/height-.5)*Math.PI;
    const y=Math.sin(b),x=Math.cos(b)*Math.cos(a),z=Math.cos(b)*Math.sin(a);
    const base=.065+.31*Math.max(y,0)+.39*T.MathUtils.smoothstep(-y,.045,.54),k=(j*width+i)*4;
    data[k]=base*.97;data[k+1]=base;data[k+2]=base*1.04;data[k+3]=1;
    if(outdoor){
      // Filter a small static sky, hill and asphalt panorama once, without
      // rendering six dynamic cube faces every frame on tablets.
      const ridge=.055+.036*Math.cos(6*a)+.016*Math.cos(21*a);
      const sky=y>ridge,cloud=.11*Math.sin(a*5+b*11)*Math.cos(b*19-a*4);
      const l=sky?1.5-.64*y+cloud:y>-.05?.105:.18-.12*y;
      data[k]=l*(sky?1-.55*y:1);data[k+1]=l*(sky?1-.24*y:1.02);data[k+2]=l*(sky?1.16:.95);
    }
    for(const {d,r,u,w,h,power,tint} of cards){
      const facing=x*d.x+y*d.y+z*d.z;if(facing<.55)continue;
      const hDist=Math.abs((x*r.x+y*r.y+z*r.z)/facing)/w;
      const vDist=Math.abs((x*u.x+y*u.y+z*u.z)/facing)/h;
      const weight=T.MathUtils.smoothstep(1.09-Math.max(hDist,vDist),0,.20)*power;
      for(let c=0;c<3;c++)data[k+c]+=weight*tint[c];
    }
  }
  const texture=new T.DataTexture(Uint16Array.from(data,T.DataUtils.toHalfFloat),width,height,T.RGBAFormat,T.HalfFloatType);
  texture.mapping=T.EquirectangularReflectionMapping;texture.needsUpdate=true;
  const pmrem=new T.PMREMGenerator(renderer),map=pmrem.fromEquirectangular(texture);
  texture.dispose();pmrem.dispose();return map;
}

// Bake soft contact into a car-local plane. Each wheel has a narrow contact
// patch, its own penumbra, and a wider ambient shadow under the chassis.
function makeContact(software){
  const extentX=2.75,extentZ=4,centerZ=.27;
  const c=document.createElement('canvas');c.width=320;c.height=466;
  const ctx=c.getContext('2d');
  ctx.scale(c.width/extentX,c.height/extentZ);
  ctx.translate(extentX/2,extentZ/2-centerZ);
  function ellipse(x,z,rx,rz,a){
    ctx.save();ctx.translate(x,z);ctx.scale(rx,rz);
    const g=ctx.createRadialGradient(0,0,.02,0,0,1);
    g.addColorStop(0,'rgba(22,22,29,'+a+')');g.addColorStop(.45,'rgba(26,26,34,'+a*.72+')');g.addColorStop(.78,'rgba(26,26,34,'+a*.21+')');g.addColorStop(1,'rgba(26,26,34,0)');
    ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  // The Canvas renderer skips ShadowMaterial. Project a soft key-light
  // silhouette separately so a long sunset shadow can't move the tyre marks.
  if(software){
    for(const z of [-.765,.765])for(const s of [-1,1]){
      ellipse(s*.541+.114,z-.14,.25,.34,.45);
    }
    ellipse(.18,.54,.53,1.25,.44);ellipse(.21,-.65,.52,.72,.50);
    ellipse(.37,-.93,.39,.48,.33);
  }
  ellipse(.025,.24,1.08,1.84,.28);ellipse(.01,.12,.64,1.50,.48);
  ellipse(0,.85,.43,.86,.58);ellipse(0,-.58,.45,.54,.54);
  ellipse(0,.25,.39,1.38,.54);
  for(const z of [-.765,.765])for(const s of [-1,1]){
    ellipse(s*.541,z,.24,.32,.43);
    ellipse(s*.541,z,.152,.16,.78);
    ellipse(s*.541,z,.115,.054,.95);
  }
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
  const shadow=new T.Mesh(new T.PlaneGeometry(extentX,extentZ),new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false}));
  shadow.name='Tyre and chassis contact';shadow.rotation.x=-Math.PI/2;
  shadow.position.set(0,.003,centerZ);shadow.renderOrder=-8;
  return shadow;
}

function makeGrid(){
  const group=new T.Group(),v=[],rgb=[];
  const R=3.15,step=.25,segments=36,base=new T.Color(0x9296a2);
  function line(x0,z0,x1,z1){
    for(let i=0;i<segments;i++){
      const a=i/segments,b=(i+1)/segments;
      const x=x0+(x1-x0)*a,z=z0+(z1-z0)*a;
      const xx=x0+(x1-x0)*b,zz=z0+(z1-z0)*b;
      if(Math.hypot((x+xx)/2,(z+zz)/2)>R)continue;
      v.push(x,-.005,z,xx,-.005,zz);rgb.push(base.r,base.g,base.b,base.r,base.g,base.b);
    }
  }
  for(let i=-12;i<=12;i++){line(i*step,-R,i*step,R);line(-R,i*step,R,i*step);}
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  const m=new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.23,depthWrite:false,toneMapped:false});
  const grid=new T.LineSegments(g,m);grid.renderOrder=-10;group.add(grid);return group;
}

export function setupStudio(scene,renderer,car){
  let trackMap;
  const surfaces=new Map();
  if(renderer.isWebGLRenderer){
    renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
    scene.environment=makeSoftboxes(renderer).texture;
    trackMap=makeSoftboxes(renderer,true).texture;
  }
  scene.environmentIntensity=.77;
  const hemi=new T.HemisphereLight(0xf5f6ff,0xaaa39b,1.05);
  const sun=new T.DirectionalLight(0xfff3e5,2.35),rim=new T.DirectionalLight(0xe4eaff,1.02);
  sun.position.set(-3.4,6,4);rim.position.set(3.4,3,-3);scene.add(hemi,sun,sun.target,rim);
  sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-3.1,right:3.1,top:3.1,bottom:-3.1,near:.2,far:16});sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias=-.00016;sun.shadow.normalBias=.002;
  car.traverse(o=>{
    if(!o.isMesh)return;
    const m=o.material;
    o.castShadow=!m.transparent;
    if(m.isMeshStandardMaterial){
      o.receiveShadow=!m.transparent;
      if(trackMap)surfaces.set(m,m.envMapIntensity);
    }
  });
  const floor=new T.Mesh(new T.PlaneGeometry(28,28),new T.ShadowMaterial({opacity:.27,depthWrite:false}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-.009;floor.receiveShadow=true;floor.renderOrder=-12;
  const grid=makeGrid(),contact=makeContact(false),anchor=new T.Group();anchor.add(contact);scene.add(grid,floor,anchor);
  const studioContact=renderer.isWebGLRenderer?null:makeContact(true);
  if(studioContact)anchor.add(studioContact);
  grid.visible=false;
  const fog=new T.Fog(0xb9cad0,135,625);
  let inRace=false,showGrid=false,onGrade=false,direction=TIMES.afternoon.direction;
  const lightOffset=new T.Vector3(),shadowRight=new T.Vector3(),shadowUp=new T.Vector3();
  const worldUp=new T.Vector3(0,1,0);
  return {
    showGrid(value){showGrid=value;grid.visible=!inRace&&value;},
    setRace(active,grandPrix=false,elevated=false,weather='clear',time='afternoon',horizon,blend,horizonScale=1){
      const preset=blend?.preset??WEATHER[weather],hour=TIMES[time],night=time==='night';
      onGrade=active&&elevated;
      direction=active?hour.direction:TIMES.afternoon.direction;
      inRace=active;grid.visible=!active&&showGrid;floor.visible=!active;
      sun.castShadow=!active||!night&&(blend?true:preset.sun>.3);
      sun.shadow.intensity=active&&blend?.cloud!==undefined?1-blend.cloud*.84:1;
      fog.color.copy(horizon??fog.color);
      const visibility=preset.visibility*(night?.78:1);
      fog.near=(grandPrix?165:135)*visibility*(weather==='clear'?(blend?1+.30*(1-blend.cloud):1.30):1);
      fog.far=(grandPrix?930:625)*visibility*horizonScale;
      scene.fog=active?fog:null;
      scene.environmentIntensity=active?preset.reflection*(night?.42:hour.ambient):.77;
      contact.material.opacity=active?preset.shadow*(night?.86:1):1;
      if(studioContact){studioContact.visible=!active;contact.visible=active;}
      for(const [material,strength] of surfaces){
        material.envMap=active?trackMap:scene.environment;
        material.envMapIntensity=strength*scene.environmentIntensity;
      }
      hemi.color.setHex(active&&night?0xb4cbfb:active?0xe4efff:0xf5f6ff);
      hemi.groundColor.setHex(active&&night?0x7f879a:active?0xa3a18c:0xaaa39b);
      sun.color.setHex(active?(weather==='clear'||night?hour.color:0xe3edff):0xfff3e5);
      if(active&&!night&&blend)sun.color.setHex(hour.color).lerp(new T.Color(0xe3edff),blend.cloud);
      hemi.intensity=active?Math.max(night?.56:0,preset.ambient*hour.ambient):1.05;
      sun.intensity=active?Math.max(night?.13:0,preset.sun*hour.sun):2.35;
      rim.intensity=active?preset.rim*(night?.48:hour.ambient):1.02;
      if(!renderer.isWebGLRenderer){
        renderer.weatherAmbient=active?hemi.intensity/WEATHER.clear.ambient:1;
        renderer.weatherSun=active?sun.intensity/WEATHER.clear.sun:1;
        renderer.weatherDirection=active?direction:null;
      }
      sun.shadow.normalBias=active?.006:.002;
      const shadowSpan=active?(time==='morning'||time==='sunset'?6.3:4.35):1.97;
      Object.assign(sun.shadow.camera,{left:-shadowSpan,right:shadowSpan,top:shadowSpan,bottom:-shadowSpan});
      sun.shadow.camera.updateProjectionMatrix();
    },
    follow(target=car){
      anchor.visible=target===car;
      anchor.position.copy(target.position);anchor.rotation.copy(target.rotation);
      if(inRace)anchor.position.y=onGrade?target.position.y+.012:Math.max(.03,target.position.y+.012);
      const elevation=onGrade?target.position.y:0;
      const [x,y,z]=direction;
      const focus=sun.target.position.set(target.position.x,.22+elevation,target.position.z);
      lightOffset.set(x,y-.22,z);
      if(inRace&&renderer.isWebGLRenderer&&sun.castShadow){
        const texel=2*sun.shadow.camera.right/sun.shadow.mapSize.x;
        shadowRight.crossVectors(worldUp,lightOffset).normalize();
        shadowUp.crossVectors(lightOffset,shadowRight).normalize();
        // Snap in light space so high-speed camera motion does not shift the shadow texel grid.
        for(const axis of [shadowRight,shadowUp]){
          const position=focus.dot(axis);
          focus.addScaledVector(axis,Math.round(position/texel)*texel-position);
        }
      }
      sun.position.copy(focus).add(lightOffset);
    }
  };
}
