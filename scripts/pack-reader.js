import {gunzipSync} from 'fflate';

// Client-side wrapping limits casual copying and checks integrity. Anyone
// able to play also receives the decoding material. Access is enforced by Sites.
export async function unpack(bytes,key){
  const cryptoKey=await crypto.subtle.importKey('raw',Uint8Array.from(key),'AES-GCM',false,['decrypt']);
  const compressed=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},cryptoKey,bytes.subarray(12));
  const data=gunzipSync(new Uint8Array(compressed));
  const length=new DataView(data.buffer,data.byteOffset).getUint32(0,true);
  let pos=4+length;
  const entries=JSON.parse(new TextDecoder().decode(data.subarray(4,pos)));
  return Object.fromEntries(entries.map(([name,size])=>{
    const start=pos;
    pos+=size;
    return [name,data.slice(start,pos).buffer];
  }));
}

export async function readAssets(group){
  const [file,key]=__SCUD_PACKS__[group];
  const response=await fetch(new URL(file,import.meta.url));
  if(!response.ok)throw Error('SCUD asset unavailable');
  return unpack(new Uint8Array(await response.arrayBuffer()),key);
}
