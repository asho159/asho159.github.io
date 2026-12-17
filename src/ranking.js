const el=id=>document.getElementById(id);
const club=el('club'),board=el('board'),pass=el('club-pass'),nameBox=el('club-name');
const loginBox=el('club-login'),personalPass=el('club-personal-pass');
let user=null,choice='',step=0,invite='',kg=65,serial=0,status='',guestRequested=false;
try{choice=localStorage.getItem('scud-mode')}catch{}
async function request(path,data){
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),15000);
  let r;
  try{r=await fetch('/api/'+path,{signal:abort.signal,cache:'no-store',...data&&{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}})}
  finally{clearTimeout(timer)}
  const result=await r.json();
  if(!r.ok)throw Error(result.error||'연결 실패');
  return result;
}
function clearFields(){
  pass.value=nameBox.value=loginBox.value=personalPass.value=invite='';
}
function select(mode){
  choice=mode;status='';syncMode();
  try{localStorage.setItem('scud-mode',mode)}catch{}
  clearFields();
  if(club.open)club.close();
  if(board.open)showBoard(kg);
}
function screen(n){
  step=n;
  el('club-title').textContent=['플레이 방식 선택','회원 로그인','신규 회원 인증','개인 계정 만들기','기존 기록 연동'][n];
  el('club-help').textContent=[
    '회원은 영광 서킷 랭킹에 기록을 올릴 수 있어요.',
    '개인 아이디와 비밀번호를 입력하세요.',
    '동아리 공용 비밀번호를 입력하세요.',
    '아이디 3~24자 · 비밀번호 8자 이상 · 닉네임 2~14자',
    '기존 닉네임 '+(user?.nickname??'')+'과 랩 기록을 그대로 연결합니다. 개인 아이디와 비밀번호를 설정하세요.'
  ][n];
  el('club-error').textContent='';
  el('member').textContent=['MEMBER','로그인','확인','회원 가입','기록 연동'][n];
  pass.hidden=n!==2;nameBox.hidden=n!==3;
  loginBox.hidden=personalPass.hidden=![1,3,4].includes(n);
  personalPass.autocomplete=n===1?'current-password':'new-password';
  el('club-register').hidden=n!==1;
  el('club-back').hidden=!n;
  el('guest').textContent=user?'로그아웃 / GUEST':'GUEST';
  if(!club.open)club.showModal();
  if(n)(n===2?pass:loginBox).focus();
}
club.oncancel=e=>{if(!choice){e.preventDefault();return}clearFields()};
el('club-back').onclick=()=>{
  clearFields();
  if(step===2||step===3){screen(1);return}
  if(choice)club.close();else screen(0);
};
el('club-register').onclick=()=>{clearFields();screen(2)};
async function enterGuest(){
  try{
    if(user)await request('guest',{});
    user=null;select('guest');
  }catch(e){el('club-error').textContent=e.message;el('rank-note').textContent=e.message}
}
el('guest').onclick=async()=>{
  guestRequested=true;
  if(!user)select('guest');
  await ready;
  if(user)await enterGuest();
  guestRequested=false;
};
el('club-form').onsubmit=async e=>{
  e.preventDefault();
  await ready;
  if(!step)return screen(user?.legacy?4:1);
  const buttons=club.querySelectorAll('button');
  buttons.forEach(b=>b.disabled=true);
  try{
    let res;
    if(step===1)res=await request('login',{login:loginBox.value,password:personalPass.value});
    else if(step===2)res=await request('access',{password:pass.value});
    else res=await request('join',{invite,nickname:nameBox.value,login:loginBox.value,password:personalPass.value});
    if(res.user){
      user=res.user;
      if(user.legacy){choice='member';syncMode();screen(4)}
      else select('member');
    }else{invite=res.invite;screen(3)}
  }catch(e){el('club-error').textContent=e.message}
  finally{pass.value=personalPass.value='';buttons.forEach(b=>b.disabled=false)}
};
function syncMode(){
  el('rank-mode').textContent=choice==='member'&&user?user.nickname+' · 자동 등록':'GUEST · 열람 전용';
}
if(!choice)screen(0);
const ready=request('me').then(async r=>{
  user=r.user;
  if(user&&(guestRequested||choice==='guest'&&user.legacy)){await request('guest',{});user=null}
  else if(user){
    choice='member';
    if(user.legacy)screen(4);
    else select('member');
  }else if(choice==='member'){choice='';screen(0)}
}).catch(()=>{status='회원 인증 연결 실패 · 게스트로 주행합니다.'}).finally(syncMode);
const member=()=>choice==='member'&&user;
const time=ms=>Math.floor(ms/60000)+':'+(ms%60000/1000).toFixed(3).padStart(6,'0');
async function showBoard(weight){
  kg=weight;const current=++serial;
  if(!board.open)board.showModal();
  for(const b of board.querySelectorAll('[data-kg]'))b.setAttribute('aria-pressed',Number(b.dataset.kg)===kg);
  const list=el('rank-rows'),note=el('rank-note'),mine=el('my-place');
  list.replaceChildren();mine.textContent='불러오는 중…';note.textContent='';
  await ready;
  if(serial!==current)return;
  el('account').textContent=member()?(user.legacy?'기록 연동':'로그아웃'):'회원 로그인';
  try{
    const {rows}=await request('leaders?kg='+kg);
    if(serial!==current)return;
    const own=rows.find(r=>r.mine);
    mine.textContent=member()?user.nickname+' · '+(own?own.place+'위 · '+time(own.ms):'기록 없음'):'GUEST · 열람 전용';
    for(const r of rows){
      if(r.place>100&&!member())continue;
      const row=list.insertRow();
      if(r.mine&&member())row.className='mine';
      for(const cell of [r.place,r.nickname,time(r.ms),'+'+(r.penalty/1000)+'s',new Date(r.stamp+32400000).toISOString().slice(2,10).replaceAll('-','.')])row.insertCell().textContent=cell;
    }
    note.textContent=[member()?status:'',rows.length?'페널티 포함 · 한국 시간 기준':(member()?'아직 기록이 없어요. 유효 랩을 완주하면 자동으로 등록됩니다.':'아직 기록이 없어요. 회원으로 전환하면 다음 유효 랩부터 등록됩니다.')].filter(Boolean).join(' · ');
  }catch{if(serial===current)mine.textContent='랭킹을 불러오지 못했어요. 새로고침을 눌러 주세요.'}
}
el('board-open').onclick=()=>showBoard(Number(el('driver-weight').value));
el('rank-records').onclick=el('board-open').onclick;
el('board-refresh').onclick=()=>showBoard(kg);
el('board-close').onclick=()=>board.close();
board.querySelectorAll('[data-kg]').forEach(b=>b.onclick=()=>showBoard(Number(b.dataset.kg)));
el('account').onclick=async()=>{
  await ready;
  if(!member())return screen(1);
  if(user.legacy)return screen(4);
  await enterGuest();
};
export const ranking={
  start(weight){
    if(choice!=='member')return;
    return {weight,trace:[],ticket:ready.then(()=>member()?request('start?kg='+weight,{}):null).catch(()=>null)};
  },
  skip(run,reason){
    if(!run||!member())return;
    status='랭킹 미등록 · '+reason;
    if(board.open)showBoard(kg);
  },
  async finish(run){
    const ticket=await run.ticket;
    if(!ticket){status='서버 연결 실패 · 기기 내 기록만 저장';if(board.open)showBoard(kg);return}
    try{
      const result=await request('finish?kg='+run.weight,{id:ticket.id,trace:run.trace});
      status=run.weight+' kg · '+time(result.ms)+(result.updated?' · 개인 최고 기록 등록':' · 기존 최고 기록 유지');
    }catch(e){status=e.message.startsWith('주행 검증 실패')?e.message+' · 랭킹 미등록':e.message==='회원 인증이 필요해요.'?'회원 인증 만료 · 재로그인 필요':'등록 상태를 확인하지 못했어요. 새로고침해 주세요.'}
    if(board.open)showBoard(kg);
  }
};
