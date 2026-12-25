const sb=supabase.createClient('https://ujpphhjkdvzmtorojywc.supabase.co','sb_publishable_r2baz6WrDXBIG_PTUc2SuA_lInVZ6oQ');
const $=s=>document.querySelector(s), app=$('#app'), dlg=$('#dlg');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const date=s=>new Date(s+'T12:00'), today=()=>iso(new Date());
const say=t=>$('#msg').textContent=t;
let uid,db={activities:[],logs:[],queue:[]},view='today',day=today(),busy;
const save=()=>{try{localStorage.setItem('stk:'+uid,JSON.stringify(db))}catch{say('Device storage is full. Stay online until synced.')}};

function apply({t,table,row}){
  const a=db[table], i=a.findIndex(x=>x.id===row.id);
  if(t==='delete'){if(i>=0)a.splice(i,1); if(table==='activities')db.logs=db.logs.filter(l=>l.activity_id!==row.id)}
  else i>=0?a[i]=row:a.push(row);
}
function change(t,table,row){const op={t,table,row};apply(op);db.queue.push(op);save();render();sync()}
async function fetchAll(table){
  let out=[];
  for(let f=0;;f+=1000){const{data,error}=await sb.from(table).select('*').order('id').range(f,f+999);if(error)throw error;out.push(...data);if(data.length<1000)return out}
}
function sync(pull){
  return busy=(busy||Promise.resolve()).then(async()=>{
    if(!uid)return;
    if(!navigator.onLine)return say(`Offline. ${db.queue.length} change(s) saved on this device.`);
    const who=uid;
    while(db.queue.length){
      const{t,table,row}=db.queue[0];
      const{error}=t==='delete'?await sb.from(table).delete().eq('id',row.id):await sb.from(table).upsert(row);
      if(error)throw error; if(uid!==who)return; db.queue.shift();save();
    }
    if(pull){const[a,l]=await Promise.all([fetchAll('activities'),fetchAll('logs')]);if(uid!==who)return;db.activities=a;db.logs=l;db.queue.forEach(apply);save();render()}
    say('Synced');
  }).catch(e=>say('Not synced: '+e.message));
}

// Streak engine: always recalculated from logs and the rule in force on each day
const ruleOn=(a,d)=>[...a.rules].reverse().find(r=>r.from<=d);
function status(a,d,logs){
  const r=ruleOn(a,d); if(!r)return'';
  const e=logs.get(d)||[], sum=e.filter(x=>x.kind==='log').reduce((s,x)=>s+Number(x.value),0);
  if(e.some(x=>x.kind==='skip'))return'skip';
  if(!r.days.includes(date(d).getDay()))return'';
  if(r.mode==='max')return sum>r.target?'miss':d<today()?'ok':'';
  return sum>=r.target?'ok':sum>0?'part':d<today()?'miss':'';
}
function stats(a){
  const logs=new Map();db.logs.filter(l=>l.activity_id===a.id).forEach(l=>logs.set(l.day,[...(logs.get(l.day)||[]),l]));
  let cur=0,best=0,ok=0,due=0;
  for(const d=date(a.rules[0].from);iso(d)<=today();d.setDate(d.getDate()+1)){
    const k=iso(d),s=status(a,k,logs);
    if(s==='ok'){cur++;ok++;due++;best=Math.max(best,cur)}
    else if(s==='miss'||(s==='part'&&k<today())){cur=0;due++}
  }
  return{logs,cur,best,rate:due?Math.round(ok/due*100):0};
}
const blocks=(a,logs,n)=>Array.from({length:n},(_,i)=>{const d=new Date();d.setDate(d.getDate()-n+1+i);const k=iso(d),s=status(a,k,logs);return`<i class="${s}" title="${k} ${s}"></i>`}).join('');

function render(){
  if(!uid)return;
  const list=db.activities.filter(a=>view==='archive'?a.archived:!a.archived);
  app.innerHTML=`<div class="row"><label>Date <input type="date" id="day" value="${day}" max="${today()}"></label></div>`+
  (list.map(a=>{const s=stats(a),r=ruleOn(a,day)||a.rules[0],e=s.logs.get(day)||[],sum=e.filter(x=>x.kind==='log').reduce((n,x)=>n+Number(x.value),0),early=day<a.rules[0].from;
    return`<article data-id="${a.id}"><div class="row"><div class="grow"><h2>${esc(a.emoji)} ${esc(a.name)}</h2><small>${esc(a.category)} ${r.mode==='max'?'at most':'target'} ${r.target} ${esc(a.unit)}. Logged ${sum}.</small></div><div class="n">${s.cur}🔥</div></div>
    <div class="${view==='history'?'heat':'stack'}">${blocks(a,s.logs,view==='history'?364:14)}</div>
    <small>Longest ${s.best} days, ${s.rate}% consistency</small><div class="row">
    ${early?'<small>Not started on this date.</small>':`<button class="main" data-do="log">${r.target==1&&r.mode==='min'?'Mark done':'Add entry'}</button><button data-do="skip">${e.some(x=>x.kind==='skip')?'Remove rest day':'Rest day'}</button>${e.length?'<button data-do="undo">Undo last</button>':''}`}
    <button data-do="edit">Edit</button></div></article>`}).join('')||`<article>No activities here yet. Choose “New activity” to start your first stack.</article>`)+
  `<nav>${['today','history','archive'].map(v=>`<button data-view="${v}" class="${v===view?'main':''}">${v[0].toUpperCase()+v.slice(1)}</button>`).join('')}<button data-do="new">New activity</button><button data-do="more">Account</button></nav>`;
}

function edit(a){
  const r=a?a.rules.at(-1):{mode:'min',target:1,days:[0,1,2,3,4,5,6]};
  dlg.innerHTML=`<form method="dialog"><h2>${a?'Edit':'New'} activity</h2>
  <div class="row"><input name="name" class="grow" placeholder="Name" required maxlength="80" value="${esc(a?.name)}"><input name="emoji" size="3" placeholder="🙂" value="${esc(a?.emoji)}"></div>
  <div class="row"><input name="category" class="grow" placeholder="Category" value="${esc(a?.category)}"><input name="unit" size="8" placeholder="Unit" value="${esc(a?.unit)}"></div>
  <div class="row"><select name="mode"><option value="min">At least</option><option value="max" ${r.mode==='max'?'selected':''}>At most</option></select><input name="target" type="number" min="0" step="any" required value="${r.target}"></div>
  <div class="row">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((n,i)=>`<label><input type="checkbox" name="d" value="${i}" ${r.days.includes(i)?'checked':''}>${n}</label>`).join('')}</div>
  ${a?'<small>Target and schedule changes apply from today.</small>':`<div class="row"><label>Starts <input type="date" name="from" value="${today()}" max="${today()}" required></label></div>`}
  <div class="row"><button class="main" value="ok">Save activity</button><button value="x" formnovalidate>Cancel</button>${a?`<button value="arc">${a.archived?'Restore':'Archive'}</button><button value="del">Delete</button>`:''}</div></form>`;
  dlg.returnValue='';
  dlg.onclose=()=>{const v=dlg.returnValue,f=new FormData(dlg.querySelector('form'));
    if(v==='del'&&confirm('Delete this activity and all its history?'))change('delete','activities',a);
    if(v==='arc')change('upsert','activities',{...a,archived:!a.archived});
    if(v!=='ok')return;
    const from=a?today():f.get('from'),rule={from,mode:f.get('mode'),target:Number(f.get('target')),days:f.getAll('d').map(Number)};
    change('upsert','activities',{id:a?.id||crypto.randomUUID(),user_id:uid,name:f.get('name'),emoji:f.get('emoji'),category:f.get('category'),unit:f.get('unit'),archived:a?.archived||false,rules:[...(a?.rules.filter(x=>x.from<from)||[]),rule]});
  };dlg.showModal();
}
function account(){
  dlg.innerHTML=`<form method="dialog"><h2>Account</h2><div class="row"><button value="exp">Export JSON backup</button><button value="sync">Sync now</button><button value="out">Sign out</button><button value="x">Close</button></div></form>`;
  dlg.returnValue='';
  dlg.onclose=async()=>{const v=dlg.returnValue;
    if(v==='exp'){const u=URL.createObjectURL(new Blob([JSON.stringify({activities:db.activities,logs:db.logs},null,2)],{type:'application/json'}));Object.assign(document.createElement('a'),{href:u,download:`stk-backup-${today()}.json`}).click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
    if(v==='sync')sync(true);
    if(v==='out')await sb.auth.signOut({scope:'local'});
  };dlg.showModal();
}
app.onclick=e=>{
  const b=e.target.closest('button');if(!b||!uid)return;
  if(b.dataset.view){view=b.dataset.view;return render()}
  const a=db.activities.find(x=>x.id===b.closest('article')?.dataset.id),k=b.dataset.do;
  if(k==='new')return edit();if(k==='more')return account();if(!k)return;if(k==='edit')return edit(a);
  const es=db.logs.filter(l=>l.activity_id===a.id&&l.day===day).sort((x,y)=>(x.created_at||'').localeCompare(y.created_at||''));
  const add=(kind,value)=>change('upsert','logs',{id:crypto.randomUUID(),user_id:uid,activity_id:a.id,day,kind,value,created_at:new Date().toISOString()});
  if(k==='undo')return change('delete','logs',es.at(-1));
  if(k==='skip'){const s=es.find(x=>x.kind==='skip');return s?change('delete','logs',s):add('skip',0)}
  const r=ruleOn(a,day);let v=1;
  if(!(r.target==1&&r.mode==='min')){const t=prompt(`Amount to add ${a.unit||''}`);if(t===null)return;v=Number(t);if(!t.trim()||!(v>=0))return say('Enter a number, 0 or higher.')}
  add('log',v);
};
app.onchange=e=>{if(e.target.id==='day'&&e.target.value){day=e.target.value;render()}};

function login(){
  app.innerHTML=`<article><h2>Sign in to STK</h2><form class="row"><input class="grow" name="email" type="email" placeholder="Email" required><input class="grow" name="password" type="password" placeholder="Password (8+ characters)" minlength="8"><button class="main" value="in">Sign in</button><button value="up">Create account</button><button value="reset" formnovalidate>Reset password</button></form></article>`;
  app.querySelector('form').onsubmit=async e=>{e.preventDefault();const v=e.submitter.value,c=Object.fromEntries(new FormData(e.target)),to=location.origin+location.pathname;
    if(!c.email||(v!=='reset'&&!c.password))return say('Enter your email and password.');
    say('Working…');
    const{data,error}=v==='in'?await sb.auth.signInWithPassword(c):v==='up'?await sb.auth.signUp({...c,options:{emailRedirectTo:to}}):await sb.auth.resetPasswordForEmail(c.email,{redirectTo:to});
    say(error?error.message:v==='reset'?'Check your email for a reset link.':v==='up'&&!data.session?'Check your email to confirm your account.':'');
  };
}
sb.auth.onAuthStateChange((ev,s)=>setTimeout(async()=>{
  if(ev==='PASSWORD_RECOVERY'){const p=prompt('New password (8+ characters)');if(p){const{error}=await sb.auth.updateUser({password:p});alert(error?error.message:'Password updated.')}}
  const id=s?.user.id;
  if(!id){uid=null;dlg.close();say('');return login()}
  if(id===uid)return;
  uid=id;db={activities:[],logs:[],queue:[]};
  try{db=JSON.parse(localStorage.getItem('stk:'+id))||db}catch{}
  say('Syncing…');render();sync(true);
}));
addEventListener('online',()=>sync(true));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync(true)});
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
