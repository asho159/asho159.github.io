import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {markModel} from '../scripts/watermark.mjs';
import {unpack} from '../scripts/pack-reader.js';

test('SCUD markers survive metadata removal and preserve vertex positions',async()=>{
  for(const role of ['car','driver']){
    const input=await readFile('src/car-assets/'+(role==='car'?'gcs30':'scud-driver')+'.glb');
    const model=markModel(input,role);
    const offset=20+model.readUInt32LE(12);
    const json=JSON.parse(model.subarray(20,offset));
    assert.equal(model.readUInt32LE(8),model.length);
    const id=json.asset.extras.scudId;
    assert.ok(id.startsWith('SCUD-YG-'+role+'-'));
    const marker=Buffer.alloc(id.length);
    const before=input.subarray(28+input.readUInt32LE(12)),after=model.subarray(offset+8);
    const positions=new Set(),normals=new Set();
    for(const mesh of json.meshes)for(const p of mesh.primitives){
      positions.add(p.attributes.POSITION);normals.add(p.attributes.NORMAL);
    }
    for(const i of positions){
      const v=json.bufferViews[json.accessors[i].bufferView],s=v.byteOffset||0;
      assert.ok(before.subarray(s,s+v.byteLength).equals(after.subarray(s,s+v.byteLength)));
    }
    let bits=0;
    for(const index of normals){
      if(index===undefined)continue;
      const a=json.accessors[index],v=json.bufferViews[a.bufferView];
      for(let i=0;i<a.count;i++){
        const base=(v.byteOffset||0)+(a.byteOffset||0)+i*(v.byteStride||12);
        for(let p=base;p<base+12;p+=4){
          assert.ok(Math.abs(after.readFloatLE(p)-before.readFloatLE(p))<=1.2e-7);
          if(Math.abs(after.readFloatLE(p))<.01||bits>=marker.length*8)continue;
          marker[bits>>3]|=(after[p]&1)<<(bits%8);
          bits++;
        }
      }
    }
    assert.equal(marker.toString(),id);
  }
});

test('release contains one script, no editable model, loose audio, source maps or source JS',async()=>{
  const files=await readdir('out',{recursive:true});
  assert.equal(files.filter(f=>f.endsWith('.js')).length,1);
  assert.ok(!files.some(f=>/\.(glb|blend|map|wav|mjs|py|zip|ts|json)$/i.test(f)));
  const html=await readFile('out/index.html','utf8');
  assert.ok(html.includes('무단 복제 및 재배포 금지'));
  const js=await readFile('out/'+files.find(f=>f.endsWith('.js')),'utf8');
  const packs=files.filter(f=>f.endsWith('.bin'));
  assert.equal(packs.length,4);
  for(const path of packs){
    assert.ok(js.includes(path));
    const file=await readFile('out/'+path);
    assert.ok(!['glTF','RIFF'].includes(file.toString('ascii',0,4)));
    await assert.rejects(unpack(file,new Uint8Array(32)),{name:'OperationError'});
  }
});
