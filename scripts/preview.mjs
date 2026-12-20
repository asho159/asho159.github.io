import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {localDB} from './local-db.mjs';
import worker from '../dist/server/index.js';
const types={html:'text/html',js:'text/javascript',css:'text/css',jpg:'image/jpeg',png:'image/png',woff2:'font/woff2',webp:'image/webp'};
const env={DB:localDB(),CLUB_PASSWORD:process.env.CLUB_PASSWORD||crypto.randomUUID(),ASSETS:{async fetch(req){
 const path=new URL(req.url).pathname;
 try{return new Response(await readFile('out'+(path==='/'?'/index.html':path)),{headers:{'Content-Type':types[path.split('.').pop()]||'application/octet-stream'}})}
 catch{return new Response(null,{status:404})}
}}};
const port=Number(process.env.PORT||process.argv[process.argv.indexOf('--port')+1])||5173;
createServer(async(req,res)=>{
 if(['/garage-video.mp4','/garage-audio.mp3'].includes(req.url?.split('?')[0])){
  const audio=req.url.split('?')[0]==='/garage-audio.mp3';
  const file=audio?process.env.SCUD_AUDIO:(process.env.SCUD_VIDEO||join(homedir(),'Downloads','SCUD.mp4'));
  if(!file){res.writeHead(404);res.end();return;}
  try{
   const {size}=await stat(file),range=req.headers.range;
   let start=0,end=size-1;
   if(range){
    const match=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(!match||(!match[1]&&!match[2])){res.writeHead(416,{'Content-Range':`bytes */${size}`});res.end();return;}
    if(!match[1])start=Math.max(0,size-Number(match[2]));
    else{start=Number(match[1]);if(match[2])end=Math.min(end,Number(match[2]));}
    if(start>end||start>=size){res.writeHead(416,{'Content-Range':`bytes */${size}`});res.end();return;}
   }
   res.writeHead(range?206:200,{'Content-Type':audio?'audio/mpeg':'video/mp4','Accept-Ranges':'bytes','Content-Length':end-start+1,...(range?{'Content-Range':`bytes ${start}-${end}/${size}`}:{})});
   if(req.method==='HEAD'){res.end();return;}
   const stream=createReadStream(file,{start,end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
  }catch{res.writeHead(404);res.end();}return;
 }
 const buf=[];for await(const b of req)buf.push(b);
 const url=(req.headers.origin||'http://'+req.headers.host)+req.url;
 const r=await worker.fetch(new Request(url,{method:req.method,headers:req.headers,body:buf.length?Buffer.concat(buf):undefined}),env);
 res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port,'0.0.0.0',()=>console.log('Local: http://localhost:'+port));
