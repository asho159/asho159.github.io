import {createHash} from 'node:crypto';

// Repeat the asset ID in the least significant mantissa bits of normals.
// Positions, UVs, indices, the editing master and the wheel rig stay intact.
export function markModel(input,role){
  const glb=Buffer.from(input);
  const offset=20+glb.readUInt32LE(12);
  if(glb.toString('ascii',0,4)!=='glTF'||glb.toString('ascii',offset+4,offset+8)!=='BIN\0')
    throw Error('Expected a self-contained model');
  const doc=JSON.parse(glb.toString('utf8',20,offset));
  const id='SCUD-YG-'+role+'-'+createHash('sha256').update(input).digest('hex').slice(0,16);
  doc.asset.copyright='© 2026 SCUD • GCS-30';
  doc.asset.extras={...doc.asset.extras,scudId:id};
  const signature=Buffer.from(id);
  const normals=new Set(doc.meshes.flatMap(m=>m.primitives.map(p=>p.attributes.NORMAL)));
  let bits=0;
  for(const index of normals){
    if(index===undefined)continue;
    const a=doc.accessors[index],view=doc.bufferViews[a.bufferView];
    if(a.componentType!==5126||a.type!=='VEC3'||a.sparse||view.buffer!==0)throw Error('Unsupported normals');
    const start=offset+8+(view.byteOffset||0)+(a.byteOffset||0);
    for(let i=0;i<a.count;i++){
      const base=start+i*(view.byteStride||12);
      for(let j=base;j<base+12;j+=4){
        if(Math.abs(glb.readFloatLE(j))<.01)continue;
        const bit=signature[(bits>>3)%signature.length]>>(bits%8)&1;
        glb[j]=(glb[j]&254)|bit;
        bits++;
      }
    }
  }
  if(bits<signature.length*16)throw Error('Insufficient watermark capacity');
  const json=Buffer.from(JSON.stringify(doc)),pad=Buffer.alloc((4-json.length%4)%4,32);
  const result=Buffer.concat([glb.subarray(0,20),json,pad,glb.subarray(offset)]);
  result.writeUInt32LE(result.length,8);
  result.writeUInt32LE(json.length+pad.length,12);
  return result;
}
