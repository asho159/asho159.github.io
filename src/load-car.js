import {GLTFLoader} from './vendor/loaders/GLTFLoader.js';
import {deinterleaveGeometry} from './vendor/utils/BufferGeometryUtils.js';

import {readAssets} from "./game-assets.js";
const CORNERS = ['RearLeft', 'RearRight', 'FrontLeft', 'FrontRight'];

async function loadAsset() {
  const {scene} = await new GLTFLoader().parseAsync((await readAssets('car'))[0],'');
  const pivots = [], spins = [];
  for (const corner of CORNERS) {
    const steer = scene.getObjectByName('Steer' + corner);
    const spin = scene.getObjectByName('Spin' + corner);
    if (!steer || spin?.parent !== steer) throw new Error('Missing GCS-30 wheel assembly: ' + corner);
    pivots.push(steer);
    spins.push(spin);
  }

  // The CPU renderer reads packed vertex arrays directly. GLB geometry is
  // normally packed already, but the renderer also accepts alternative exports.
  scene.traverse(object => {
    if (!object.isMesh) return;
    deinterleaveGeometry(object.geometry);
    for (const material of [].concat(object.material)) {
      if (material.map) material.map.anisotropy = 4;
    }
  });
  scene.name = 'GCS-30';
  scene.userData.frontPivots = pivots.slice(2);
  scene.userData.wheelSpins = spins;
  const light=scene.getObjectByName('Tail-lamp_emitter_cells')?.material;
  scene.userData.setBrakeLight=braking=>{
    if(light)light.emissiveIntensity=braking?3.4:1;
  };
  return scene;
}

export async function loadCar() {
  try {
    return await loadAsset();
  } catch (cause) {
    console.error('Could not load SCUD vehicle; using the local vehicle model.', cause);
    const {buildCar} = await import('./car.js?v=14');
    return buildCar(await readAssets('fallback'));
  }
}
