import {SteeringWheelLED} from './SteeringWheelLED.js?v=92';
import {wheelRotationMark} from './wheel-spin.js?v=84';
import {FORMULA_COMPOUNDS} from './tires.js?v=80';
import {createCockpitWheel} from './gp-visuals.js';
import {RELEASE_VERSION} from './release.js?v=54';
import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {deinterleaveGeometry} from './vendor/utils/BufferGeometryUtils.js';

const MODELS={standard:'SCUD_Formula_GP.glb',cobalt:'SCUD_Formula_GP_Cobalt.glb'};
const CORNERS=['FrontLeft','FrontRight','RearLeft','RearRight'];
const pendingAssets=new Map();

export function loadFormulaAsset(variant='standard'){
  if(pendingAssets.has(variant))return pendingAssets.get(variant);
  const url=new URL('./car-assets/'+MODELS[variant]+'?v='+RELEASE_VERSION,import.meta.url).href;
  const pending=new GLTFLoader().loadAsync(url).then(({scene})=>{
    for(const corner of CORNERS){
      const pivot=scene.getObjectByName('Steer'+corner);
      const spin=scene.getObjectByName('Spin'+corner);
      if(!pivot||spin?.parent!==pivot)throw new Error('Missing formula wheel assembly: '+corner);
    }
    if(!scene.getObjectByName('DRSFlap'))throw new Error('Missing Formula GP DRS flap');
    scene.traverse(object=>{if(object.isMesh)deinterleaveGeometry(object.geometry);});
    return scene;
  }).catch(error=>{
    pendingAssets.delete(variant);
    throw error;
  });
  pendingAssets.set(variant,pending);
  return pending;
}

// The original tire stays in place as the base of the cuts. Raised tread
// bands leave openings with real depth between them.
function groovedTread(T,width,grooves,depth){
  const positions=[],indices=[];
  const count=64,edge=width-.003,slot=depth*1.35;
  for(let band=0;band<=grooves;band++){
    const start=positions.length/3;
    for(let i=0;i<=count;i++){
      const angle=i/count*2*Math.PI;
      const wave=Math.sin(angle*8)*width*.10;
      const left=band===0?-edge:-edge+2*edge*band/(grooves+1)+wave+slot/2;
      const right=band===grooves?edge:-edge+2*edge*(band+1)/(grooves+1)+wave-slot/2;
      for(const [x,r] of [[left,.361],[left,.361+depth],[right,.361+depth],[right,.361]]){
        positions.push(x,r*Math.cos(angle),r*Math.sin(angle));
      }
      if(i===0)continue;
      for(let j=0;j<3;j++){
        const k=start+(i-1)*4+j;
        indices.push(k,k+4,k+1,k+1,k+4,k+5);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}

export function createFormulaFleet(T,asset,{quality=1,gpu=false,wheelLED={},cobaltAsset=asset}={}){
  const liveries=new Map(),surfaces=new Map(),dashboards=[];
  const hasSteeringWheel=model=>Boolean(model.getObjectByName('SteeringWheel'));
  const wheelTemplate=hasSteeringWheel(asset)&&hasSteeringWheel(cobaltAsset)?null:createCockpitWheel(T);
  const blurGeometry=new T.RingGeometry(.067,.197,18);
  const blurMaterial=new T.MeshStandardMaterial({color:0x545961,metalness:.59,roughness:.46});
  const stripeGeometry=new T.RingGeometry(.280,.302,40);
  const markerGeometry=wheelRotationMark(T,.310,.337);
  const markerMaterial=new T.MeshBasicMaterial({color:0xefede5,side:T.DoubleSide});
  const stripeMaterials=Object.fromEntries(Object.entries(FORMULA_COMPOUNDS).map(([name,{color}])=>
    [name,new T.MeshBasicMaterial({color,side:T.DoubleSide})]));
  const treadMaterial=new T.MeshStandardMaterial({color:0x292b30,roughness:.96,side:T.DoubleSide});
  const treadGeometries=[.159,.197].map(width=>[
    groovedTread(T,width*.67,3,.0045),groovedTread(T,width*.67,4,.012),
  ]);
  const actuatorGeometry=new T.CylinderGeometry(1,1,1,8);
  const actuatorMaterial=new T.MeshStandardMaterial({color:0x30343a,metalness:.65,roughness:.34});
  const rodMaterial=new T.MeshStandardMaterial({color:0xc5c9cd,metalness:.85,roughness:.24});
  const hingeDirection=new T.Vector3(0,1,0);

  return {
    create(color,accent,variant='standard'){
      const model=variant==='cobalt'?cobaltAsset:asset;
      const liveryKey=JSON.stringify([variant,color,accent]);
      if(!liveries.has(liveryKey))liveries.set(liveryKey,new Map());
      const livery=liveries.get(liveryKey);
      const root=new T.Group(),body=model.clone();
      root.rotation.order='YXZ';body.rotation.order='YXZ';root.add(body);
      body.traverse(object=>{
        if(!object.isMesh)return;
        const name=object.material.name;
        object.castShadow=false;
        object.receiveShadow=gpu&&quality>=2&&!object.material.transparent;
        const paint=name==='Team paint'||name==='Team paint - Cobalt';
        const accentPaint=name==='Team accent'||name==='Team accent - Cyan';
        if(!paint&&!accentPaint){
          if(!surfaces.has(name)){
            const material=object.material.clone();
            if(name==='Carbon'){material.roughness=.38;material.metalness=.27;}
            if(name==='Rubber'){material.roughness=.92;material.envMapIntensity=.36;}
            if(name==='Machined alloy'){material.roughness=.29;material.metalness=.79;}
            surfaces.set(name,material);
          }
          object.material=surfaces.get(name);
          return;
        }
        if(!livery.has(name)){
          const material=object.material.clone();
          if(variant!=='cobalt'||model===asset){
            material.color.set(paint?color:accent);
            material.roughness=paint?.27:.36;
          }
          material.envMapIntensity=1.22;
          livery.set(name,material);
        }
        object.material=livery.get(name);
      });
      const wheels=CORNERS.map(corner=>({
        pivot:root.getObjectByName('Steer'+corner),
        spin:root.getObjectByName('Spin'+corner),
        front:corner.startsWith('Front'),
      }));
      // Keep the authored steering pivot and column tilt when the GLB includes the wheel.
      if(!hasSteeringWheel(model)){
        const steering=wheelTemplate.clone();
        steering.name='SteeringWheel';
        body.add(steering);
      }
      for(const wheel of wheels){
        wheel.spokes=[];
        wheel.spin.traverse(mesh=>{
          if(mesh.isMesh&&mesh.material.name==='Machined alloy')wheel.spokes.push(mesh);
        });
        const side=Math.sign(wheel.pivot.position.x);
        const stripe=new T.Mesh(stripeGeometry,stripeMaterials.MEDIUM);
        stripe.rotation.y=Math.PI/2;
        stripe.position.x=side*(wheel.front?.174:.212);
        const marker=new T.Mesh(markerGeometry,markerMaterial);
        marker.rotation.y=Math.PI/2;
        marker.position.x=side*(wheel.front?.180:.218);
        wheel.spin.add(stripe,marker);
        const treads=treadGeometries[wheel.front?0:1].map(geometry=>{
          const tread=new T.Mesh(geometry,treadMaterial);
          tread.visible=false;wheel.spin.add(tread);
          return tread;
        });
        wheel.setCompound=name=>{
          stripe.material=stripeMaterials[name]??stripeMaterials.MEDIUM;
          treads[0].visible=name==='INTERMEDIATE';
          treads[1].visible=name==='WET';
        };
        if(quality<1)continue;
        const blur=new T.Mesh(blurGeometry,blurMaterial);
        blur.rotation.y=side*Math.PI/2;blur.position.x=side*(wheel.front?.177:.214);
        blur.visible=false;wheel.pivot.add(blur);wheel.blur=blur;
      }
      const dashboard=new SteeringWheelLED(T,body,wheelLED);
      dashboards.push(dashboard);
      const flap=body.getObjectByName('DRSFlap');
      // Both supplied GLBs share the same section. The tip clearance and
      // stop were checked across that section against the 85 mm slot gauge.
      for(const part of flap.children)if(part.isMesh)part.scale.x*=.96;
      const barrel=new T.Mesh(actuatorGeometry,actuatorMaterial);
      const rod=new T.Mesh(actuatorGeometry,rodMaterial);
      body.add(barrel,rod);
      const fixedJoint=new T.Vector3(0,1.001,-1.964);
      const movingJoint=new T.Vector3(0,.014,.342);
      const joint=new T.Vector3(),stroke=new T.Vector3();
      let previousOpening=-1;
      function setDRS(opening){
        if(opening===previousOpening)return;
        previousOpening=opening;
        flap.rotation.x=-.1825*opening;
        joint.copy(movingJoint).applyEuler(flap.rotation).add(flap.position);
        stroke.subVectors(joint,fixedJoint);
        const length=stroke.length();
        stroke.divideScalar(length);
        barrel.quaternion.setFromUnitVectors(hingeDirection,stroke);
        rod.quaternion.copy(barrel.quaternion);
        const barrelLength=.059;
        barrel.position.copy(fixedJoint).addScaledVector(stroke,barrelLength/2);
        barrel.scale.set(.019,barrelLength,.019);
        rod.position.copy(fixedJoint).addScaledVector(stroke,(length+barrelLength-.009)/2);
        rod.scale.set(.008,length-barrelLength+.009,.008);
      }
      setDRS(0);
      return {root,body,wheels,dashboard,setDRS};
    },
    dispose(){
      for(const dashboard of dashboards)dashboard.dispose();
      blurGeometry.dispose();blurMaterial.dispose();
      stripeGeometry.dispose();markerGeometry.dispose();markerMaterial.dispose();treadMaterial.dispose();
      for(const material of Object.values(stripeMaterials))material.dispose();
      for(const geometry of treadGeometries.flat())geometry.dispose();
      wheelTemplate?.traverse(object=>{if(object.isMesh){object.geometry.dispose();object.material.dispose();}});
      for(const material of surfaces.values())material.dispose();
      actuatorGeometry.dispose();actuatorMaterial.dispose();rodMaterial.dispose();
      for(const livery of liveries.values())for(const material of livery.values())material.dispose();
    },
  };
}
