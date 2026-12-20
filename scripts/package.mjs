import {build, transform} from 'esbuild';
import {readFile,writeFile,mkdir,rm,copyFile,readdir} from 'node:fs/promises';
import {createHash,randomBytes,createCipheriv} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {resolve,dirname,basename} from 'node:path';
import {groups} from '../src/game-assets.js';
import {markModel} from './watermark.mjs';
import {unpack} from './pack-reader.js';

const hash=data=>createHash('sha256').update(data).digest('hex').slice(0,18);
await rm('out',{force:true,recursive:true});
await mkdir('out');
async function emit(data,ext){
  const file=hash(data)+'.'+ext;
  await writeFile('out/'+file,data);
  return file;
}

// Separate fallback and audio from the initial model load. Never mirror dist.
const manifest={};
for(const [group,entries] of Object.entries(groups)){
  const chunks=[],sizes=[];
  for(const [id,path] of Object.entries(entries)){
    const src=await readFile('src/'+path);
    const payload=path.endsWith('.glb')?markModel(src,group):src;
    sizes.push([id,payload.length]);chunks.push(payload);
  }
  const header=Buffer.from(JSON.stringify(sizes)),length=Buffer.alloc(4);
  length.writeUInt32LE(header.length);
  const compressed=gzipSync(Buffer.concat([length,header,...chunks]),{level:9});
  const key=randomBytes(32),iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  const bytes=Buffer.concat([iv,cipher.update(compressed),cipher.final(),cipher.getAuthTag()]);
  manifest[group]=[await emit(bytes,'bin'),[...key]];
  const decoded=await unpack(bytes,key);
  for(const [i,[id]] of sizes.entries()){
    if(!chunks[i].equals(Buffer.from(decoded[id])))throw Error('Broken asset pack: '+group);
  }
}

// Leave unused circuits and the GP engine in the private development tree.
// Only these optional feature imports can be pruned in this single-course build.
const omitted=new Set(['formula-time-attack.js','monaco-scenery.js','world-circuit-scenery.js',
  'red-bull-ring-scenery.js','red-bull-ring-terrain.js','canal-scenery.js','monza-scenery.js']);
const {outputFiles,metafile}=await build({
  entryPoints:['src/app.js'],format:'esm',platform:'browser',target:'safari16',
  bundle:true,write:false,metafile:true,treeShaking:true,minify:true,sourcemap:false,
  legalComments:'none',banner:{js:'/*! © 2026 SCUD · GCS-30 | Third-party licenses: licenses.txt */'},
  define:{__YG_BUILD__:'true',__SCUD_PACKS__:JSON.stringify(manifest)},
  plugins:[{name:'yeonggwang-release',setup(b){
    b.onResolve({filter:/^\.\.?\//},({path,resolveDir})=>{
      const file=resolve(resolveDir,path.split('?')[0]);
      if(file===resolve('src/game-assets.js'))return {path:resolve('scripts/pack-reader.js')};
      if(omitted.has(basename(file)))return {path:file,namespace:'unused'};
      return file.replaceAll('\\','/').includes('/src/tracks/')?{path:file,sideEffects:false}:{path:file};
    });
    b.onLoad({filter:/.*/,namespace:'unused'},()=>({contents:'module.exports={}',loader:'js'}));
  }}]
});
const js=outputFiles[0].text;
if(/sourceMappingURL|\.glb\b|\.wav\b|\.blend["']/.test(js))throw Error('Loose asset path or source map');
for(const file of Object.keys(Object.values(metafile.outputs)[0].inputs)){
  if(/(monaco-map|red-bull-ring-data|gp-simulation|world-circuit-data|game-assets|pacejka|tires-pacejka|steering-pacejka|hoosier-r20)\.js$/.test(file))
    throw Error('Unexpected module '+file);
}
const bundle=await emit(js,'js');
const css=await emit((await transform(await readFile('src/style.css','utf8'),{loader:'css',minify:true})).code,'css');
const html=(await readFile('src/index.html','utf8'))
  .replace(/app\.js\?v=\w+/,bundle).replace(/style\.css\?v=\w+/,css)
  .replace('href="tracks/MONACO-SOURCES.txt"','');
if(!html.includes(bundle)||!html.includes(css))throw Error('Invalid game entry');
await writeFile('out/index.html',html);
await copyFile('node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2','out/archivo.woff2');
for(const path of ['car-assets/reference.jpg',...['scud-symbol.png','scud-icon.webp','scud-wordmark.png',
  'pit-asphalt.jpg','aggregate.jpg','concrete.webp','fence.png','foliage.webp','gravel.webp','rubber.webp','verge.jpg'].map(s=>'track-assets/'+s)]){
  await mkdir(dirname('out/'+path),{recursive:true});
  await copyFile('src/'+path,'out/'+path);
}
const notices=await Promise.all(['src/vendor/three-LICENSE.txt','node_modules/fflate/LICENSE','node_modules/@fontsource-variable/archivo/LICENSE'].map(p=>readFile(p,'utf8')));
await writeFile('out/licenses.txt','© 2026 SCUD · 무단 복제 및 재배포 금지\n\nThree.js\n'+notices[0]+'\nfflate\n'+notices[1]+'\nArchivo\n'+notices[2]);
console.log('SCUD web build',bundle,'/',(await readdir('out')).length,'entries');

// Worker only receives the timing geometry. Only opaque release packs go to the client.
const T=await import('../src/three.module.js');
const {createCourses}=await import('../src/tracks/registry.js');
const {yeonggwangConePositions}=await import('../src/yeonggwang-scenery.js');
const c=createCourses(T,['track07-yeonggwang-2026'])[0];
await rm('dist',{recursive:true,force:true});
await (await import('node:fs/promises')).cp('out','dist/client',{recursive:true});
await build({define:{__HOME__:JSON.stringify(html)},entryPoints:['worker/index.js'],outfile:'dist/server/index.js',format:'esm',platform:'neutral',bundle:true,
 plugins:[{name:'course',setup(b){
 b.onResolve({filter:/track\.json$/},()=>({path:'track',namespace:'scud'}));
 b.onLoad({filter:/.*/,namespace:'scud'},()=>({loader:'json',contents:JSON.stringify({id:c.trackId,start:c.startPosition,points:c.points,cones:yeonggwangConePositions(c)})}));
 }}]});
