import * as T from './three.module.js';

// Neutral surface microstructure. Logos and paint stay on their photographic maps.
function surfaceTexture(kind){
  const c=document.createElement('canvas');c.width=512;c.height=256;
  const ctx=c.getContext('2d'),img=ctx.createImageData(c.width,c.height);
  let seed=kind==='rubber'?20630:16530;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const row=new Float32Array(c.height);for(let y=0;y<c.height;y++)row[y]=random()-.5;
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
    const k=(y*c.width+x)*4,n=random()-.5;
    const band=Math.sin(x*Math.PI/256*3+y*Math.PI/128*2),soft=Math.sin(y*Math.PI/128*5+band);
    // The crimped foil over the roll hoop catches light in short irregular ridges.
    const l=kind==='foil'?204+51*n+20*Math.sin((x+y*2)*Math.PI/8+band)+row[y]*19:
      kind==='rubber'?212+n*44+row[y]*14+6*band+6*soft+(random()>.989?-59:0):233+n*11+row[y]*28+2*band+3*soft;
    img.data[k]=l;img.data[k+1]=l;img.data[k+2]=l+(kind==='rubber'?0:2);img.data[k+3]=255;
  }
  ctx.putImageData(img,0,0);
  if(kind==='rubber'){
    ctx.lineWidth=.7;ctx.strokeStyle='rgba(153,152,148,.27)';
    for(let i=0;i<115;i++){const x=random()*512,y=random()*256;ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+4,y-1,x+9+random()*19,y-2-random()*3);ctx.stroke();}
  }
  const tex=new T.CanvasTexture(c);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  return tex;
}

// Keep the painted UVs, woven normal maps, baked shading and rigged meshes.
function finish(original,metal,rubber,foil,anisotropy){
  if(!original.isMeshStandardMaterial)return original;
  const name=original.name;
  let m=original,kind='trim';
  const carbon=/^Carbon (crown|port|starboard)$/.test(name);
  const pearl=name==='Pearl white helmet',visor=name==='Smoked mirrored visor';
  if(carbon||visor||pearl){
    m=new T.MeshPhysicalMaterial();
    T.MeshStandardMaterial.prototype.copy.call(m,original);
    m.defines={STANDARD:'',PHYSICAL:''};
    m.clearcoat=visor?.84:pearl?.63:.38;
    m.clearcoatRoughness=visor?.075:pearl?.16:.21;
    if(carbon){
      kind='carbon';m.roughness=.36;m.metalness=.13;
      m.normalScale.multiplyScalar(1.08);
      m.clearcoatRoughness=.25;
    }else if(visor){
      kind='visor';m.color.setHex(0x385577);m.roughness=.095;m.metalness=.79;m.envMapIntensity=1.42;
    }else{
      kind='pearl';m.roughness=.225;m.metalness=.105;
    }
  }else if(name.includes('dry rubber')){
    kind='tread';m.map=m.bumpMap=rubber;m.bumpScale=.00038;
    m.roughness=.68;m.color.setHex(0x424143);
  }else if(name==='Aluminized insulating wrap'){
    kind='foil';m.map=m.bumpMap=foil;m.bumpScale=.00115;
    m.roughness=.31;m.metalness=.7;
  }else if(name==='SCUD enclosure lid'){
    m.metalness=.04;m.roughness=.54;
  }else if(name==='Wheel | machined aluminium'){
    kind='alloy';m.map=m.bumpMap=metal;m.bumpScale=.00008;
    m.roughness=.235;m.metalness=.83;
  }else if(name==='Wheel | satin black paint'){
    kind='rim';m.roughness=.26;m.metalness=.58;
  }else if(!m.map&&/aluminium|Aluminized|fastener steel|mill steel/i.test(name)){
    kind='alloy';m.map=m.bumpMap=metal;m.bumpScale=.00014;
    m.roughness=/wrap|Polished/.test(name)?.22:.38;m.metalness=.77;
  }
  m.userData.gcsSurface=kind;
  for(const tex of [m.map,m.normalMap]){
    if(tex?.generateMipmaps)tex.anisotropy=Math.min(anisotropy,tex===metal||tex===rubber||tex===foil?4:8);
  }
  return m;
}

export function addFinishes(car,anisotropy=1){
  const metal=surfaceTexture('metal'),rubber=surfaceTexture('rubber'),foil=surfaceTexture('foil');
  // A single mipmapped twill repeat for both poses. Distant cloth resolves to flat navy.
  const texels=new Uint8Array(64*64*4);
  for(let i=0;i<4096;i++){
    const y=i>>6,x=i%64,v=(((x+y)%4<2)?141:115)+((x-y)&1)*6;
    texels.set([v,v,v,255],4*i);
  }
  const cloth=new T.DataTexture(texels,64,64);
  cloth.generateMipmaps=true;cloth.minFilter=T.LinearMipmapLinearFilter;cloth.magFilter=T.LinearFilter;
  cloth.wrapS=cloth.wrapT=T.RepeatWrapping;cloth.repeat.set(3,2);cloth.needsUpdate=true;
  const finished=new Map();
  car.traverse(o=>{
    if(!o.isMesh)return;
    const m=o.material;
    if(!finished.has(m))finished.set(m,finish(m,metal,rubber,foil,anisotropy));
    o.material=finished.get(m);
    if(['SCUD navy','Graphite Nomex','Navy rib knit'].includes(m.name)){
      o.material.bumpMap=cloth;o.material.bumpScale=.00024;
    }else if(o.material.map!==metal&&o.material.map!==foil)return;
    // The thin folded panels use metre-scale brushed UVs even on the reverse.
    const p=o.geometry.attributes.position,n=o.geometry.attributes.normal,uv=[];
    for(let i=0;i<p.count;i++){
      const ax=Math.abs(n.getX(i)),ay=Math.abs(n.getY(i)),az=Math.abs(n.getZ(i));
      if(ax>=ay&&ax>=az)uv.push(p.getZ(i)*3,p.getY(i)*4);
      else if(ay>=az)uv.push(p.getZ(i)*3,p.getX(i)*4);
      else uv.push(p.getX(i)*3,p.getY(i)*4);
    }
    o.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  });
}
