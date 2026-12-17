import {verify} from './verify.js';
import track from './track.json';
const reply=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store',...headers}});
const fail=(error,status=400)=>reply({error},status);
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
const token=()=>crypto.randomUUID()+crypto.randomUUID();
const SESSION_SECONDS=34560000;
const encoder=new TextEncoder();
async function passwordHash(password,salt){
  const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(salt),iterations:100000},key,256);
  return Array.from(new Uint8Array(bits),b=>b.toString(16).padStart(2,'0')).join('');
}
function sameHash(a,b){
  if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
  let difference=0;
  for(let i=0;i<a.length;i++)difference|=a.charCodeAt(i)^b.charCodeAt(i);
  return difference===0;
}
const normalizeLogin=value=>typeof value==='string'?value.trim().normalize('NFKC').toLowerCase():'';
const validLogin=value=>/^[a-z0-9_]{3,24}$/.test(value);
const validPassword=value=>typeof value==='string'&&value.length>=8&&value.length<=128;

const cookie=(value,age)=>({'Set-Cookie':'__Host-scud='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age});
async function api(req,env,url){
  const path=url.pathname.slice(5),now=Date.now();
  const db=(sql,...params)=>env.DB.prepare(sql).bind(...params);
  const session=req.headers.get('cookie')?.match(/(?:^|;\s*)__Host-scud=([a-f0-9-]{72})(?:;|$)/)?.[1];
  const hash=session?await digest(session):'';
  const user=hash?await db(
    'SELECT m.id,m.nickname,0 AS legacy FROM sessions s JOIN members m ON m.id=s.member WHERE s.token=? AND s.expires>? UNION ALL SELECT m.id,m.nickname,1 AS legacy FROM members m WHERE m.token=? AND NOT EXISTS(SELECT 1 FROM credentials c WHERE c.member=m.id) LIMIT 1',
    hash,now,hash).first():null;
  const kg=Number(url.searchParams.get('kg')),board=track.id+':GCS-30:'+kg;
  if(req.method==='GET'&&path==='me')return reply({user:user??null});
  if(req.method==='GET'&&path==='leaders'&&[54,65].includes(kg)){
    const sql='WITH ranked AS (SELECT row_number() OVER (ORDER BY ms,stamp,member) AS place,nickname,ms,penalty,stamp,member=? AS mine FROM leaders JOIN members ON member=members.id WHERE board=?) SELECT * FROM ranked WHERE place<=100 OR mine ORDER BY place';
    return reply({rows:(await db(sql,user?.id??'',board).all()).results});
  }
  if(req.method!=='POST'||req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')!=='application/json')return fail('잘못된 요청',403);
  const max=path==='finish'?3200000:1024;
  if(Number(req.headers.get('content-length'))>max)return fail('용량 초과',413);
  let body;
  try{const raw=await req.text();if(raw.length>max)throw Error();body=JSON.parse(raw);if(!body)throw Error()}catch{return fail('입력 오류')}
  if(['access','join','login'].includes(path)){
    const key=await digest((req.headers.get('CF-Connecting-IP')||'local')+':'+Math.floor(now/600000));
    const limit=await db('INSERT INTO attempts VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count',key,now+600000).first();
    if(limit.count>60)return fail('잠시 후 다시 시도해 주세요.',429);
    await db('DELETE FROM attempts WHERE expires<?',now).run();
    if(path==='access'){
      if(!env.CLUB_PASSWORD||typeof body.password!=='string'||!sameHash(await digest(body.password),await digest(env.CLUB_PASSWORD)))return fail('동아리 비밀번호를 확인해 주세요.',403);
      if(user)return reply({user});
      if(hash){
        const restored=await db('UPDATE members SET token=? WHERE token=? AND NOT EXISTS(SELECT 1 FROM credentials c WHERE c.member=members.id) RETURNING id,nickname,1 AS legacy',hash,'guest-'+hash).first();
        if(restored)return reply({user:restored});
      }
      const invite=token();
      await env.DB.batch([db("DELETE FROM runs WHERE member='invite' AND started<?",now-300000),db('INSERT INTO runs VALUES (?,?,?,?)',await digest(invite),'invite','join',now)]);
      return reply({invite});
    }
    if(path==='login'){
      const login=normalizeLogin(body.login);
      if(!validLogin(login)||!validPassword(body.password))return fail('아이디 또는 비밀번호를 확인해 주세요.',401);
      const account=await db('SELECT m.id,m.nickname,c.salt,c.password_hash FROM credentials c JOIN members m ON m.id=c.member WHERE c.login=?',login).first();
      // Unknown accounts perform the same hash work to reduce timing differences.
      const candidate=await passwordHash(body.password,account?.salt??'unknown-account-salt');
      if(!account||!sameHash(candidate,account.password_hash))return fail('아이디 또는 비밀번호를 확인해 주세요.',401);
      const secret=token();
      await env.DB.batch([db('DELETE FROM sessions WHERE expires<?',now),db('INSERT INTO sessions VALUES (?,?,?)',await digest(secret),account.id,now+SESSION_SECONDS*1000)]);
      return reply({user:{id:account.id,nickname:account.nickname,legacy:0}},200,cookie(secret,SESSION_SECONDS));
    }
    if(user&&!user.legacy)return fail('이미 개인 계정으로 로그인했습니다.',409);
    const login=normalizeLogin(body.login);
    if(!validLogin(login))return fail('아이디는 영문, 숫자, 밑줄 3~24자입니다.');
    if(!validPassword(body.password))return fail('개인 비밀번호는 8~128자입니다.');
    const nickname=user?.nickname??(typeof body.nickname==='string'?body.nickname.trim().normalize('NFKC'):'');
    if(!/^[가-힣A-Za-z0-9_]{2,14}$/.test(nickname))return fail('닉네임은 한글, 영문, 숫자, 밑줄 2~14자입니다.');
    const salt=token(),pwHash=await passwordHash(body.password,salt),secret=token(),sessionHash=await digest(secret);
    const id=user?.id??crypto.randomUUID();
    const commands=[];
    if(!user){
      const invite=await digest(String(body.invite));
      commands.push(db("INSERT OR IGNORE INTO members(id,nickname,normalized,token,created) SELECT ?,?,?,?,? FROM runs WHERE id=? AND member='invite' AND started>? AND NOT EXISTS(SELECT 1 FROM credentials WHERE login=?)",id,nickname,nickname.toLowerCase(),await digest(token()),now,invite,now-300000,login));
      commands.push(db("DELETE FROM runs WHERE id=? AND member='invite' AND EXISTS(SELECT 1 FROM members WHERE id=?)",invite,id));
    }
    commands.push(db('INSERT OR IGNORE INTO credentials(member,login,salt,password_hash) SELECT id,?,?,? FROM members WHERE id=?'+(user?' AND token=?':''),login,salt,pwHash,id,...(user?[hash]:[])));
    commands.push(db('INSERT INTO sessions(token,member,expires) SELECT ?,member,? FROM credentials WHERE member=? AND salt=? RETURNING token',sessionHash,now+SESSION_SECONDS*1000,id,salt));
    const results=await env.DB.batch(commands);
    if(!results.at(-1).results?.length)return fail('이미 사용 중인 아이디·닉네임이거나 인증 시간이 지났어요.',409);
    return reply({user:{id,nickname,legacy:0}},200,cookie(secret,SESSION_SECONDS));
  }
  if(path==='guest'){
    if(user?.legacy){
      await env.DB.batch([db('UPDATE members SET token=? WHERE token=?','guest-'+hash,hash),db('DELETE FROM runs WHERE member=?',user.id)]);
      return reply({ok:true}); // Retain the legacy recovery cookie until the account is linked.
    }
    if(hash)await db('DELETE FROM sessions WHERE token=?',hash).run();
    return reply({ok:true},200,cookie('',0));
  }
  if(!user)return fail('회원 인증이 필요해요.',401);
  if(![54,65].includes(kg))return fail('드라이버를 확인해 주세요.');
  if(path==='start'){
    const id=crypto.randomUUID();
    await env.DB.batch([db('DELETE FROM attempts WHERE expires<?',now),// A new lap may reach the server before the previous trace upload.
      db('DELETE FROM runs WHERE started<?',now-3600000),
      db('DELETE FROM runs WHERE member=? AND id NOT IN (SELECT id FROM runs WHERE member=? ORDER BY rowid DESC LIMIT 2)',user.id,user.id),db('INSERT INTO runs VALUES (?,?,?,?)',id,user.id,board,now)]);
    return reply({id});
  }
  if(path==='finish'){
    const run=await db('DELETE FROM runs WHERE id=? AND member=? AND board=? RETURNING started',String(body.id),user.id,board).first();
    let reason='랩 인증 만료 또는 누락';
    const result=run&&now-run.started<3600000&&verify(track,body.trace,kg,now-run.started,value=>{reason=value});
    if(!result)return fail('주행 검증 실패 · '+reason,422);
    const updated=await db('INSERT INTO leaders VALUES (?,?,?,?,?) ON CONFLICT(board,member) DO UPDATE SET ms=excluded.ms,penalty=excluded.penalty,stamp=excluded.stamp WHERE excluded.ms<leaders.ms RETURNING ms',board,user.id,result.ms,result.penalty,now).first();
    return reply({...result,updated:!!updated});
  }
  return fail('경로 오류',404);
}
export default {async fetch(req,env){
  const url=new URL(req.url);
  if(url.pathname==="/"||url.pathname==="/index.html")return new Response(__HOME__,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-cache"}});
  if(!url.pathname.startsWith("/api/"))return env.ASSETS.fetch(req);
  try{return await api(req,env,url)}catch(e){console.error('SCUD API',url.pathname,e.name);return fail('서버 연결을 확인해 주세요.',503)}
}};
