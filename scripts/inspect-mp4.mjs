import fs from 'node:fs';
const f=fs.openSync(process.argv[2],'r');
function scan(a,b){while(a+8<=b){const h=Buffer.alloc(16);fs.readSync(f,h,0,16,a);let n=h.readUInt32BE(0),off=8;const t=h.toString('ascii',4,8);if(n===1){n=Number(h.readBigUInt64BE(8));off=16;}if(!n)n=b-a;if(n<off)break;if(['moov','trak','mdia','minf','stbl'].includes(t))scan(a+off,a+n);if(['hdlr','stsd'].includes(t)){const v=Buffer.alloc(Math.min(n-off,100));fs.readSync(f,v,0,v.length,a+off);console.log(t,v.toString('ascii').replace(/[^a-zA-Z0-9 ]/g,'.'));}a+=n;}}
scan(0,fs.fstatSync(f).size);fs.closeSync(f);
