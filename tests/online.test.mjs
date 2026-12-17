import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../src/three.module.js';
import {createCourses} from '../src/tracks/registry.js';
import {coneField,addCones} from '../src/cones.js';
import {localDB} from '../scripts/local-db.mjs';
import worker from '../dist/server/index.js';
const c=createCourses(T,['track07-yeonggwang-2026'])[0];
test('individual cone contacts, independent impulses and sector restoration',()=>{
  const pts=[{x:.54,z:.76,side:1},{x:-.54,z:.76,side:-1}];
  const root=new T.Group();addCones(T,root,pts);
  const m=new T.Matrix4(),cones=root.userData.cones;
  assert.equal(cones.step(.016,0,0,0,15),2);
  assert.equal(cones.step(.016,0,0,0,15),0);
  root.children[0].getMatrixAt(0,m);assert.ok(m.elements[12]>.54);
  cones.reset();root.children[0].getMatrixAt(0,m);assert.ok(Math.abs(m.elements[12]-.54)<.00001);
  assert.equal(cones.step(.016,0,0,0,2),2);
  const f=coneField(pts);assert.equal(f.touch(5,5,0,0),0);
});
function trace(steps){
 const path=[],curve=new T.CatmullRomCurve3(c.points.map(p=>new T.Vector3(p.x,0,p.z)),true);
 let h=c.startHeading;
 for(let i=1;i<=steps*900;i++){
  const t=i/(steps*900),p=curve.getPoint(t),q=curve.getTangent(t),delta=Math.atan2(q.x,q.z)-h;
  h+=Math.atan2(Math.sin(delta),Math.cos(delta));
  path.push(1/60,p.x,p.z,h);
 }
 return path;
}
test('SQLite migration, access, unique member, trusted timing, single use, PB and board split',async()=>{
 const env={DB:localDB(),CLUB_PASSWORD:crypto.randomUUID()},origin='https://example.org';
 async function call(path,body,cookie=''){
  const r=await worker.fetch(new Request(origin+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:body?JSON.stringify(body):undefined}),env);
  return {status:r.status,cookie:r.headers.get('Set-Cookie')?.split(';')[0],...await r.json()};
 }
 assert.equal((await call('start?kg=54',{})).status,401);
 assert.equal((await call('access',{password:'bad'})).status,403);
 assert.equal((await call('join',{nickname:'NoInvite',login:'no_invite',password:'personal-test-password'})).status,409);
 const invite=async()=>(await call('access',{password:env.CLUB_PASSWORD})).invite;
 const password='personal-test-password',one=await call('join',{nickname:'SCuD',login:'my_scud',password,invite:await invite()});
 assert.ok(one.user.id&&one.cookie);
 assert.equal((await call('join',{nickname:'scud',login:'other',password,invite:await invite()})).status,409);
 assert.equal((await call('me',null,one.cookie)).user.nickname,'SCuD');
 async function lap(path){
   const {id}=await call('start?kg=54',{},one.cookie);
   env.DB.db.prepare('UPDATE runs SET started=started-300000 WHERE id=?').run(id);
   // Simulate the next lap starting before upload completes.
   assert.ok((await call('start?kg=54',{},one.cookie)).id);
   const send=()=>call('finish?kg=54',{id,trace:path,ms:1,penalty:0},one.cookie);
   const result=await send();assert.equal((await send()).status,422);return result;
 }
 assert.equal((await lap([1,2,3])).status,422);
 const fake=trace(12);fake[401]=12345;assert.equal((await lap(fake)).status,422);
 const pb=await lap(trace(12));assert.equal(pb.ms,180000);
 assert.equal((await lap(trace(13))).updated,false);
 assert.equal((await call('leaders?kg=54')).rows[0].ms,180000);
 assert.equal((await call('leaders?kg=65')).rows.length,0);
 await call('guest',{},one.cookie);
 assert.equal((await call('start?kg=54',{},one.cookie)).status,401);
 assert.equal((await call('me',null,one.cookie)).user,null);
 const two=await call('login',{login:'MY_SCUD',password});
 assert.equal(two.user.id,one.user.id);
 assert.ok(two.cookie&&two.cookie!==one.cookie);
 assert.equal((await call('me',null,two.cookie)).user.nickname,'SCuD');
 assert.equal((await call('leaders?kg=54',null,two.cookie)).rows[0].mine,1);
 assert.equal((await call('login',{login:'my_scud',password:'incorrect password'})).status,401);
 assert.equal((await call('join',{nickname:'Someone',login:'MY_SCUD',password,invite:await invite()})).status,409);
 const stored=env.DB.db.prepare('SELECT * FROM credentials WHERE member=?').get(one.user.id);
 assert.ok(stored.password_hash!==password&&stored.salt);

});
test('TOP 100 plus own position beyond cutoff, ties ordered by first posted',async()=>{
 const env={DB:localDB()},db=env.DB.db,origin='https://example.org',session=crypto.randomUUID()+crypto.randomUUID();
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(session))).toString('hex');
 for(let i=0;i<103;i++){
   db.prepare('INSERT INTO members VALUES(?,?,?,?,?)').run(String(i),'회원'+i,String(i),i===102?hash:String(i),1);
   db.prepare('INSERT INTO leaders VALUES(?,?,?,?,?)').run(c.trackId+':GCS-30:65',String(i),50000,5000,i);
 }
 const rows=async cookie=>(await (await worker.fetch(new Request(origin+'/api/leaders?kg=65',{headers:{cookie}}),env)).json()).rows;
 const guest=await rows(''),member=await rows('__Host-scud='+session);
 assert.equal(guest.length,100);assert.equal(member.length,101);assert.equal(member.at(-1).place,103);
 assert.equal(member.at(-1).mine,1);assert.equal(guest[0].nickname,'회원0');
});

test('legacy browser account links by authenticated cookie, retaining member ID and leaderboard',async()=>{
 const env={DB:localDB(),CLUB_PASSWORD:'test-club-password'},db=env.DB.db,origin='https://example.org';
 const raw=crypto.randomUUID()+crypto.randomUUID();
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))).toString('hex');
 const legacy='__Host-scud='+raw;
 db.prepare('INSERT INTO members VALUES(?,?,?,?,?)').run('old-id','OldDriver','olddriver','guest-'+hash,1);
 db.prepare('INSERT INTO leaders VALUES(?,?,?,?,?)').run(c.trackId+':GCS-30:65','old-id',50000,5000,1);
 async function call(path,body,cookie=''){
   const r=await worker.fetch(new Request(origin+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:body?JSON.stringify(body):undefined}),env);
   return {status:r.status,cookie:r.headers.get('Set-Cookie')?.split(';')[0],...await r.json()};
 }
 const access=await call('access',{password:env.CLUB_PASSWORD},legacy);
 assert.equal(access.user.id,'old-id');assert.equal(access.user.legacy,1);
 const linked=await call('join',{login:'old_driver',password:'new-personal-password',nickname:'ignored'},legacy);
 assert.equal(linked.user.id,'old-id');assert.equal(linked.user.nickname,'OldDriver');
 assert.equal((await call('me',null,legacy)).user,null);
 const second=await call('login',{login:'old_driver',password:'new-personal-password'});
 assert.equal(second.user.id,'old-id');
 const rows=(await call('leaders?kg=65',null,second.cookie)).rows;
 assert.equal(rows[0].ms,50000);assert.equal(rows[0].mine,1);
 await call('guest',{},linked.cookie);
 assert.equal((await call('me',null,linked.cookie)).user,null);
 assert.equal((await call('me',null,second.cookie)).user.id,'old-id');
});
