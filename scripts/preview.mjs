import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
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
 const buf=[];for await(const b of req)buf.push(b);
 const url=(req.headers.origin||'http://'+req.headers.host)+req.url;
 const r=await worker.fetch(new Request(url,{method:req.method,headers:req.headers,body:buf.length?Buffer.concat(buf):undefined}),env);
 res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port,'0.0.0.0',()=>console.log('Local: http://localhost:'+port));
