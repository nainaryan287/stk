const sb=supabase.createClient('https://ujpphhjkdvzmtorojywc.supabase.co','sb_publishable_r2baz6WrDXBIG_PTUc2SuA_lInVZ6oQ');
const $=s=>document.querySelector(s), app=$('#app'), dlg=$('#dlg');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const date=s=>new Date(s+'T12:00'), today=()=>iso(new Date());
const say=t=>$('#msg').textContent=t;
let uid,db={activities:[],logs:[],journal:[],queue:[]},view='today',day=today(),busy;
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
    for(let i=0;i<db.queue.length;){
      const{t,table,row}=db.queue[i];
      const{error}=t==='delete'?await sb.from(table).delete().eq('id',row.id):await sb.from(table).upsert(row);
      if(error&&((table==='journal'&&missing(error))||(row.note&&error.code==='PGRST204'))){i++;continue}
      if(error)throw error; if(uid!==who)return; db.queue.splice(i,1);save();
    }
    if(pull){const[a,l]=await Promise.all([fetchAll('activities'),fetchAll('logs')]);if(uid!==who)return;let n=db.journal,note='';try{n=await fetchAll('journal')}catch(e){if(!missing(e))throw e;note=' Run schema2.sql to sync the journal.'}
      db.activities=a;db.logs=l;db.journal=n;db.queue.forEach(apply);save();if(document.activeElement?.id!=='note')render()}
    say(db.queue.length?'Some changes are waiting: run schema2.sql and schema3.sql':'Synced');
  }).catch(e=>say('Not synced: '+e.message));
}

// Streak engine: always recalculated from logs and the rule in force on each day
const ruleOn=(a,d)=>[...a.rules].reverse().find(r=>r.from<=d);
const sched=(r,d)=>r.end&&d>r.end?false:r.every>1?Math.round((date(d)-date(r.anchor))/864e5)%r.every===0:r.days.includes(date(d).getDay());
const missing=e=>['PGRST205','42P01'].includes(e.code);
let month=today().slice(0,7),draft='';
const quota=r=>r.per&&r.per!=='day';
function status(a,d,logs){
  const r=ruleOn(a,d); if(!r)return'';
  const e=logs.get(d)||[], sum=r.items?.length?new Set(e.filter(x=>r.items.includes(x.note)).map(x=>x.note)).size:e.filter(x=>x.kind==='log').reduce((s,x)=>s+Number(x.value),0);
  if(e.some(x=>x.kind==='skip'))return'skip';
  if(!sched(r,d))return'';
  if(r.mode==='max')return sum>r.target?'miss':d<today()?'ok':'';
  return sum>=r.target?'ok':sum>0?'part':d<today()&&!quota(r)?'miss':'';
}
function stats(a){
  const logs=new Map();let total=0;
  db.logs.filter(l=>l.activity_id===a.id).forEach(l=>{logs.set(l.day,[...(logs.get(l.day)||[]),l]);if(l.kind==='log')total+=Number(l.value)});
  let cur=0,best=0,ok=0,due=0,g=null;const used={};
  const hit=()=>{cur++;ok++;due++;best=Math.max(best,cur)},fail=()=>{cur=0;due++};
  // Quota periods: rest days lower the requirement; the open period never breaks a streak
  const close=open=>{if(!g)return;const need=Math.min(g.times,g.avail-g.skips);if(open){if(g.done>=g.times)hit()}else if(need>0)g.done>=need?hit():fail();g=null};
  for(const d=date(a.rules[0].from);iso(d)<=today();d.setDate(d.getDate()+1)){
    const k=iso(d),r=ruleOn(a,k),s=status(a,k,logs);
    if(quota(r)){
      const m=new Date(d);m.setDate(m.getDate()-(m.getDay()+6)%7);
      const key=r.per+(r.per==='week'?iso(m):k.slice(0,7));
      if(g&&g.key!==key)close();
      g=g||{key,done:0,avail:0,skips:0};g.times=r.times;
      if(sched(r,k)){g.avail++;if(s==='skip')g.skips++}
      if(s==='ok')g.done++;
      continue;
    }
    close();
    if(s==='ok')hit();
    else if(s==='miss'||(s==='part'&&k<today())){const m=k.slice(0,7);if((used[m]||0)<(r.freeze||0))used[m]=(used[m]||0)+1;else fail()}
  }
  close(true);
  const r=a.rules.at(-1);
  return{logs,cur,best,rate:due?Math.round(ok/due*100):0,unit:quota(r)?r.per:'day',freeze:Math.max(0,(r.freeze||0)-(used[today().slice(0,7)]||0)),total:Math.round(total*10)/10};
}
const blocks=(a,logs,n)=>Array.from({length:n},(_,i)=>{const d=new Date();d.setDate(d.getDate()-n+1+i);const k=iso(d),s=status(a,k,logs);return`<i class="${s}" title="${k} ${s}"></i>`}).join('');

const timers=()=>{try{return JSON.parse(localStorage.getItem('stk:t:'+uid))||{}}catch{return{}}};
const clock=t=>{const s=Math.floor((Date.now()-t)/1000);return`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`};
setInterval(()=>document.querySelectorAll('[data-since]').forEach(x=>x.textContent='Stop '+clock(+x.dataset.since)),1000);
function ask(title){
  dlg.innerHTML=`<form method="dialog"><h2>${esc(title)}</h2><div class="row"><input class="grow" name="v" type="number" min="0" step="any" inputmode="decimal" required autofocus></div><div class="row"><button class="main" value="ok">Add entry</button><button value="x" formnovalidate>Cancel</button></div></form>`;
  dlg.returnValue='';dlg.showModal();
  return new Promise(res=>dlg.onclose=()=>res(dlg.returnValue==='ok'?Number(dlg.querySelector('input').value):null));
}
function insights(){
  const week=Array.from({length:7},()=>[0,0]),month=[0,0],list=db.activities.filter(a=>!a.archived),info=list.map(a=>[a,stats(a)]);
  for(const[a,s]of info)for(let i=0;i<365;i++){
    const d=new Date();d.setDate(d.getDate()-i);const k=iso(d),r=ruleOn(a,k);if(!r||quota(r))continue;
    const v=status(a,k,s.logs),ok=v==='ok';if(!ok&&v!=='miss'&&!(v==='part'&&i))continue;
    week[d.getDay()][0]+=ok;week[d.getDay()][1]++;if(i<30){month[0]+=ok;month[1]++}
  }
  const pct=([o,n])=>n?Math.round(o/n*100):0,bar=(name,v)=>`<div><small>${name}: ${v}</small></div>`;
  return`<article><h2>Last 30 days</h2><div class="num" style="text-align:left">${month[1]?pct(month)+'%':'No data'}</div><small>Daily activities completed</small></article>
  <article><h2>By weekday, past year</h2>${['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].map((n,i)=>bar(n,week[i][1]?pct(week[i])+'%':'no data')+`<progress max="100" value="${pct(week[i])}"></progress>`).join('')}</article>
  ${info.map(([a,s])=>{const w=Array(12).fill(0);for(const[k,l]of s.logs){const i=Math.floor((date(today())-date(k))/6048e5);if(i>=0&&i<12)w[11-i]+=l.filter(x=>x.kind==='log').reduce((n,x)=>n+Number(x.value),0)}const m=Math.max(...w,1);return`<article><h2>${esc(a.name)}</h2><small>Last 12 weeks, ${esc(a.unit)}</small><div class="chart">${w.map(v=>`<b style="height:${v/m*100}%" title="${v}"></b>`).join('')}</div></article>`}).join('')}
  <article><h2>All-time totals</h2>${info.map(([a,s])=>bar(esc(a.name),`${s.total} ${esc(a.unit)}, best ${s.best} ${s.unit}s`)).join('')||'<small>Add an activity to see totals.</small>'}</article>`;
}
function calendar(){
  const first=date(month+'-01'),n=new Date(first.getFullYear(),first.getMonth()+1,0).getDate(),info=db.activities.filter(a=>!a.archived).map(a=>[a,stats(a).logs]);
  let cells='<span></span>'.repeat((first.getDay()+6)%7);
  for(let i=1;i<=n;i++){
    const k=`${month}-${String(i).padStart(2,'0')}`;let ok=0,due=0;
    for(const[a,l]of info){const r=ruleOn(a,k);if(!r)continue;const v=status(a,k,l);if(v==='ok'){ok++;due++}else if(v!=='skip'&&!quota(r)&&sched(r,k))due++}
    const c=k>today()||!due?'':ok===due?'ok':ok?'part':k<today()?'miss':'';
    cells+=`<button data-date="${k}" class="${c}" ${k>today()?'disabled':''}>${i}${db.journal.some(x=>x.day===k)?' •':''}</button>`;
  }
  return`<article><div class="row"><button data-month="-1">‹</button><h2 class="grow" style="text-align:center">${first.toLocaleDateString(undefined,{month:'long',year:'numeric'})}</h2><button data-month="1">›</button></div><div class="cal">${['M','T','W','T','F','S','S'].map(x=>`<small>${x}</small>`).join('')}${cells}</div></article>`;
}
function journal(){
  const list=[...db.journal].sort((a,b)=>b.day.localeCompare(a.day)||b.created_at.localeCompare(a.created_at)).slice(0,50);
  return`<article><textarea id="note" maxlength="5000" placeholder="Write about this day">${esc(draft)}</textarea><button class="main" data-do="note">Save entry</button></article>`+list.map(x=>`<article><small>${date(x.day).toLocaleDateString()}</small><p style="white-space:pre-wrap">${esc(x.body)}</p><button data-note="${x.id}">Delete</button></article>`).join('');
}
function perfect(info){
  let cur=0,best=0;const first=info.map(([a])=>a.rules[0].from).sort()[0];
  if(first)for(const d=date(first);iso(d)<=today();d.setDate(d.getDate()+1)){
    const k=iso(d),v=info.filter(([a])=>{const r=ruleOn(a,k);return r&&!quota(r)&&sched(r,k)}).map(([a,s])=>status(a,k,s.logs)).filter(x=>x!=='skip');
    if(!v.length)continue;
    if(v.every(x=>x==='ok'))best=Math.max(best,++cur);else if(k<today())cur=0;
  }
  return{cur,best};
}
function badges(info){
  const best=Math.max(0,...info.filter(([,s])=>s.unit==='day').map(([,s])=>s.best)),n=db.logs.filter(l=>l.kind==='log').length;
  const all=[...[7,30,100,365].map(x=>[`${x}-day streak`,best>=x]),...[10,100,1000].map(x=>[`${x} entries logged`,n>=x])];
  const p=perfect(info);
  return`<article><h2>Perfect days</h2><div class="num" style="text-align:left">${p.cur}</div><small>Current streak with every daily activity done. Best ${p.best}.</small></article><article><h2>Achievements</h2>${all.map(([t,y])=>`<div class="row" style="opacity:${y?1:.35}"><span class="grow">${t}</span><small>${y?'Earned':'Locked'}</small></div>`).join('')}</article>`;
}
function restDays(from,to){
  if(!from||!to||to<from||(date(to)-date(from))/864e5>90)return say('Choose a range of up to 90 days.');
  for(const a of db.activities.filter(a=>!a.archived))for(const d=date(from);iso(d)<=to;d.setDate(d.getDate()+1)){
    const k=iso(d);if(k<a.rules[0].from||db.logs.some(l=>l.activity_id===a.id&&l.day===k&&l.kind==='skip'))continue;
    const op={t:'upsert',table:'logs',row:{id:crypto.randomUUID(),user_id:uid,activity_id:a.id,day:k,kind:'skip',value:0,created_at:new Date().toISOString()}};apply(op);db.queue.push(op);
  }
  save();render();sync();
}
setInterval(async()=>{
  if(!uid||window.Notification?.permission!=='granted')return;
  const k=today(),now=new Date().toTimeString().slice(0,5),reg=await navigator.serviceWorker.ready;
  for(const a of db.activities.filter(a=>!a.archived)){
    const r=ruleOn(a,k),key=`stk:n:${a.id}:${k}`;if(!r?.remind||now<r.remind||!sched(r,k)||localStorage.getItem(key))continue;
    if(['ok','skip'].includes(status(a,k,stats(a).logs)))continue;
    localStorage.setItem(key,1);reg.showNotification('STK',{body:`${a.name} is still open today.`,icon:'icon.svg',tag:key});
  }
},60000);
function accent(v){
  const s=document.documentElement.style;
  if(!v){s.removeProperty('--blue');s.removeProperty('--on');return}
  const[h,sat]=v,l=Math.max(.58,1-sat/2),a=Math.min(l,1-l),f=n=>{const k=(n+h/30)%12;return l-a*Math.max(-1,Math.min(k-3,9-k,1))};
  s.setProperty('--blue',`hsl(${h} 100% ${l*100}%)`);
  s.setProperty('--on',.2126*f(0)+.7152*f(8)+.0722*f(4)>.55?'#000':'#fff');
}
try{accent(JSON.parse(localStorage.getItem('stk:accent')))}catch{}
if($('.brand'))$('.brand').textContent='STK v7';
const focusKey=()=>'stk:f:'+uid,focus=()=>{try{return JSON.parse(localStorage.getItem(focusKey()))}catch{return null}};
function tick(){
  const f=uid&&focus();if(!f)return;const left=Math.ceil((f.end-Date.now())/1000);
  if(left>0){const b=$('[data-end]');if(b)b.textContent=`Cancel ${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`;return}
  localStorage.removeItem(focusKey());
  if(db.activities.some(a=>a.id===f.id)){change('upsert','logs',{id:crypto.randomUUID(),user_id:uid,activity_id:f.id,day:f.day,kind:'log',value:f.min,created_at:new Date().toISOString()});say('Focus session complete')}
}
setInterval(tick,1000);
function render(){
  if(!uid)return;
  let done=0,due=0;const t=timers();
  const cards=db.activities.filter(a=>view==='archive'?a.archived:!a.archived).sort((a,b)=>(b.rules.at(-1).pin||0)-(a.rules.at(-1).pin||0)).map(a=>{
    const s=stats(a),r=ruleOn(a,day)||a.rules[0],e=s.logs.get(day)||[],sum=Math.round(e.filter(x=>x.kind==='log').reduce((n,x)=>n+Number(x.value),0)*10)/10,early=day<a.rules[0].from,st=status(a,day,s.logs),max=r.mode==='max';
    if(!early&&st!=='skip'&&sched(r,day)){due++;if(st==='ok')done++}
    const p=r.target?Math.min(100,sum/r.target*100):sum?100:0,c=max&&sum>r.target?'var(--red)':'var(--green)';
    const timer=day===today()&&!max&&/^min/i.test(a.unit||'');
    return`<article data-id="${a.id}"><div class="row"><div class="ring" style="--p:${p};--c:${c}"></div><div class="grow"><h2>${esc(a.name)}</h2><small>${a.category?esc(a.category)+', ':''}${sum} of ${max?'max ':''}${r.target} ${esc(a.unit)}</small></div><div class="num">${s.cur}<small>${s.unit} streak</small></div></div>
    <div class="${view==='history'?'heat':'stack'}">${blocks(a,s.logs,view==='history'?364:14)}</div>
    <small>Best ${s.best} ${s.unit}s. Consistency ${s.rate}%.${quota(r)?` Aim: ${r.times} days per ${r.per}.`:r.freeze?` Freezes left this month: ${s.freeze}.`:''}</small>${a.rules.at(-1).goal?`<div><small>Goal: ${s.total} of ${a.rules.at(-1).goal} ${esc(a.unit)}</small><progress max="${a.rules.at(-1).goal}" value="${s.total}"></progress></div>`:''}${r.end?`<div><small>Challenge ends ${r.end}${today()>r.end?', finished':''}</small></div>`:''}${r.items?.length&&!early?`<div class="row act">${r.items.map((n,i)=>`<button data-item="${i}" class="${e.some(x=>x.note===n)?'main':''}">${esc(n)}</button>`).join('')}</div>`:''}<div class="row act">
    ${early?'<small class="grow">Not started on this date.</small>':`${r.items?.length?'':`<button class="main" data-do="log">${r.target==1&&!max?'Mark done':'Add entry'}</button>`}${t[a.id]?`<button data-do="timer" data-since="${t[a.id]}">Stop ${clock(t[a.id])}</button>`:timer?'<button data-do="timer">Start timer</button>':''}${timer?focus()?.id===a.id?'<button data-do="focus" data-end>Cancel</button>':'<button data-do="focus">Focus</button>':''}<button data-do="skip">${e.some(x=>x.kind==='skip')?'Remove rest':'Rest day'}</button>${e.length?'<button data-do="undo">Undo</button>':''}`}
    <button data-do="edit">Edit</button></div></article>`}).join('');
  const title=view==='history'?'History':view==='insights'?'Insights':view==='calendar'?'Calendar':view==='journal'?'Journal':view==='archive'?'Archive':day===today()?'Today':date(day).toLocaleDateString(undefined,{day:'numeric',month:'long'});
  app.innerHTML=`<header><div><small>${date(day).toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'})}</small><h1>${title}</h1>${view==='today'&&due?`<small>${done} of ${due} complete</small>`:''}</div><input type="date" id="day" aria-label="Date" value="${day}" max="${today()}"><button data-do="more">More</button></header>`+
  (view==='insights'?insights()+badges(db.activities.filter(a=>!a.archived).map(a=>[a,stats(a)])):view==='calendar'?calendar():view==='journal'?journal():cards||`<article><h2>Nothing here yet</h2><small>${view==='archive'?'Archived activities appear here.':'Choose New to add your first activity.'}</small></article>`)+
  `<nav>${['today','calendar','journal','insights'].map(v=>`<button data-view="${v}" class="${v===view?'on':''}">${v[0].toUpperCase()+v.slice(1)}</button>`).join('')}<button class="main" data-do="new">New</button></nav>`;
}
function edit(a){
  const r=a?a.rules.at(-1):{mode:'min',target:1,days:[0,1,2,3,4,5,6]};
  dlg.innerHTML=`<form method="dialog"><h2>${a?'Edit':'New'} activity</h2>
  <div class="row"><input name="name" class="grow" placeholder="Name" required maxlength="80" value="${esc(a?.name)}"></div>
  <div class="row"><input name="category" class="grow" placeholder="Category" value="${esc(a?.category)}"><input name="unit" size="8" placeholder="Unit (e.g. min)" value="${esc(a?.unit)}"></div>
  <div class="row"><select name="mode"><option value="min">At least</option><option value="max" ${r.mode==='max'?'selected':''}>At most</option></select><input name="target" type="number" min="0" step="any" required value="${r.target}"></div>
  <div class="row">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((n,i)=>`<label><input type="checkbox" name="d" value="${i}" ${r.days.includes(i)?'checked':''}>${n}</label>`).join('')}</div>
  <div class="row"><select name="per">${[['day','Every scheduled day'],['week','Days per week'],['month','Days per month']].map(([v,n])=>`<option value="${v}" ${(r.per||'day')===v?'selected':''}>${n}</option>`).join('')}</select><label>Days needed <input name="times" type="number" min="1" max="31" value="${r.times||3}" style="width:80px"></label></div>
  <textarea name="items" placeholder="Checklist items, one per line (optional)">${esc((r.items||[]).join('\n'))}</textarea>
  <div class="row"><label>Challenge end date (optional) <input type="date" name="end" value="${r.end||''}"></label></div>
  <div class="row"><label>Repeat every <input name="every" type="number" min="1" max="365" value="${r.every||1}" style="width:80px"> days</label><label>Remind at <input name="remind" type="time" value="${r.remind||''}"></label></div><small>Above 1 day, the repeat interval replaces the weekdays.</small>
  <div class="row"><label>Freezes per month <input name="freeze" type="number" min="0" max="10" value="${r.freeze||0}" style="width:80px"></label><label>Total goal <input name="goal" type="number" min="0" step="any" value="${r.goal||''}" style="width:110px"></label></div>
  <small>“Days needed” applies to weekly and monthly aims. Freezes apply to daily ones.</small>
  ${a?'<small>Target and schedule changes apply from today.</small>':`<div class="row"><label>Starts <input type="date" name="from" value="${today()}" max="${today()}" required></label></div>`}
  <div class="row"><button class="main" value="ok">Save activity</button><button value="x" formnovalidate>Cancel</button>${a?`<button value="arc">${a.archived?'Restore':'Archive'}</button><button value="del">Delete</button><button value="top">Pin to top</button>`:''}</div></form>`;
  dlg.returnValue='';
  dlg.onclose=()=>{const v=dlg.returnValue,f=new FormData(dlg.querySelector('form'));
    if(v==='del'&&confirm('Delete this activity and all its history?'))change('delete','activities',a);
    if(v==='top')change('upsert','activities',{...a,rules:a.rules.map((x,i)=>i===a.rules.length-1?{...x,pin:Date.now()}:x)});
    if(v==='arc')change('upsert','activities',{...a,archived:!a.archived});
    if(v!=='ok')return;
    const from=a?today():f.get('from'),rule={from,mode:f.get('mode'),target:Number(f.get('target')),days:f.getAll('d').map(Number),per:f.get('per'),times:Math.min(Number(f.get('times'))||1,f.get('per')==='week'?7:31),freeze:Number(f.get('freeze'))||0,goal:Number(f.get('goal'))||0,remind:f.get('remind'),every:Number(f.get('every'))||1};
    const old=a?.rules.at(-1);const items=[...new Set(f.get('items').split('\n').map(x=>x.trim()).filter(Boolean))];if(items.length)Object.assign(rule,{items,target:items.length,mode:'min'});
    Object.assign(rule,{end:f.get('end'),pin:old?.pin||0});rule.anchor=old?.every===rule.every&&old.anchor||from;
    change('upsert','activities',{id:a?.id||crypto.randomUUID(),user_id:uid,name:f.get('name'),emoji:a?.emoji||'',category:f.get('category'),unit:f.get('unit'),archived:a?.archived||false,rules:[...(a?.rules.filter(x=>x.from<from)||[]),rule]});
  };dlg.showModal();
}
function download(name,text,type){const u=URL.createObjectURL(new Blob([text],{type}));Object.assign(document.createElement('a'),{href:u,download:name}).click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
async function excel(){
  if(!window.XLSX){say('Preparing Excel file…');const ok=await new Promise(res=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';s.onload=()=>res(true);s.onerror=()=>{s.remove();res(false)};document.head.append(s)});if(!ok)return say('Excel export needs internet the first time.')}
  const name=id=>db.activities.find(a=>a.id===id)?.name,book=XLSX.utils.book_new();
  const add=(n,rows)=>XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(rows),n);
  add('Entries',db.logs.map(l=>({date:l.day,activity:name(l.activity_id),type:l.kind,value:Number(l.value),item:l.note||''})));
  add('Activities',db.activities.map(a=>{const s=stats(a);return{name:a.name,category:a.category,current:s.cur,best:s.best,consistency:s.rate,total:s.total}}));
  add('Journal',db.journal.map(x=>({date:x.day,entry:x.body})));
  XLSX.writeFile(book,`stk-${today()}.xlsx`);say('Excel file saved');
}
async function restore(file){
  try{
    const x=JSON.parse(await file.text());if(!Array.isArray(x.activities)||!Array.isArray(x.logs))throw Error('This is not an STK backup.');
    if(!navigator.onLine)throw Error('Connect to the internet to restore.');
    say('Restoring…');
    for(const table of['activities','logs','journal'].filter(t=>x[t]?.length))for(let i=0;i<x[table].length;i+=500){const{error}=await sb.from(table).upsert(x[table].slice(i,i+500).map(row=>({...row,user_id:uid})));if(error)throw error}
    await sync(true);say('Backup restored');
  }catch(e){say('Restore failed: '+e.message)}
}
function account(){
  dlg.innerHTML=`<form method="dialog"><h2>More</h2><div class="row"><button value="hist">Year history</button><button value="bell">Turn on reminders</button><button value="arch">Archived activities</button><button value="exp">Export JSON backup</button><button value="xls">Export Excel</button><button value="csv">Export CSV</button><button value="sync">Sync now</button><button value="out">Sign out</button><button value="x">Close</button></div><div class="row"><label>Vacation or sick from <input type="date" name="vf"></label><label>to <input type="date" name="vt"></label><button value="vac">Add rest days</button></div><div class="row"><div id="wheel" role="img" aria-label="Accent colour wheel"></div><div><small>Accent colour</small><br><button type="button" id="plain">Default blue</button></div></div><div class="row"><button value="pdf">Print or save PDF report</button></div><small>Reminders only arrive while STK is open.</small><div class="row"><label>Restore from backup <input type="file" accept=".json"></label></div></form>`;
  dlg.returnValue='';
  const w=dlg.querySelector('#wheel'),pick=e=>{const b=w.getBoundingClientRect(),x=e.clientX-b.left-b.width/2,y=e.clientY-b.top-b.height/2,v=[Math.round((Math.atan2(x,-y)*180/Math.PI+360)%360),Math.min(1,Math.hypot(x,y)/(b.width/2||1))];accent(v);localStorage.setItem('stk:accent',JSON.stringify(v))};
  w.onpointerdown=e=>{w.setPointerCapture?.(e.pointerId);pick(e)};w.onpointermove=e=>{if(e.buttons)pick(e)};
  dlg.querySelector('#plain').onclick=()=>{localStorage.removeItem('stk:accent');accent()};
  dlg.querySelector('[type=file]').onchange=e=>{const f=e.target.files[0];if(f&&confirm('Restore this backup? Entries with the same ID are overwritten.')){dlg.close();restore(f)}};
  dlg.onclose=async()=>{const v=dlg.returnValue;
    const f=dlg.querySelector('form');
    if(v==='vac')restDays(f.vf.value,f.vt.value);
    if(v==='hist'){view='history';render()}
    if(v==='bell')say(window.Notification?await Notification.requestPermission()==='granted'?'Reminders on':'Notifications are blocked.':'Notifications are not supported here.');
    if(v==='pdf'){view='insights';render();setTimeout(()=>print(),200)}
    if(v==='arch'){view='archive';render()}
    if(v==='exp')download(`stk-backup-${today()}.json`,JSON.stringify({activities:db.activities,logs:db.logs,journal:db.journal},null,2),'application/json');
    if(v==='csv'){const q=s=>`"${String(s??'').replace(/^[=+\-@]/,"'$&").replace(/"/g,'""')}"`;
      download(`stk-${today()}.csv`,['date,activity,type,value,unit',...db.logs.map(l=>{const a=db.activities.find(x=>x.id===l.activity_id);return[l.day,a?.name,l.kind,l.value,a?.unit].map(q).join(',')})].join('\n'),'text/csv')}
    if(v==='xls')excel();
    if(v==='sync')sync(true);
    if(v==='out')await sb.auth.signOut({scope:'local'});
  };dlg.showModal();
}
app.onclick=async e=>{
  const b=e.target.closest('button');if(!b||!uid)return;
  if(b.dataset.view){view=b.dataset.view;return render()}
  if(b.dataset.date){day=b.dataset.date;view='today';return render()}
  if(b.dataset.month){const d=date(month+'-15');d.setMonth(d.getMonth()+Number(b.dataset.month));month=iso(d).slice(0,7);return render()}
  if(b.dataset.note){if(confirm('Delete this entry?'))change('delete','journal',{id:b.dataset.note});return}
  if(b.dataset.do==='note'){const body=draft.trim();if(!body)return say('Write something first.');draft='';return change('upsert','journal',{id:crypto.randomUUID(),user_id:uid,day,body,created_at:new Date().toISOString()})}
  const a=db.activities.find(x=>x.id===b.closest('article')?.dataset.id),k=b.dataset.do;
  if(k==='new')return edit();if(k==='more')return account();if(!k&&!b.dataset.item)return;if(k==='edit')return edit(a);
  if(k==='timer'){const t=timers(),s=t[a.id];if(s)delete t[a.id];else t[a.id]=Date.now();try{localStorage.setItem('stk:t:'+uid,JSON.stringify(t))}catch{return say('Timer needs device storage.')}
    if(s)change('upsert','logs',{id:crypto.randomUUID(),user_id:uid,activity_id:a.id,day:iso(new Date(s)),kind:'log',value:Math.round((Date.now()-s)/6000)/10,created_at:new Date().toISOString()});else render();return}
  if(k==='focus'){const f=focus();if(f?.id===a.id){localStorage.removeItem(focusKey());return render()}
    if(f)return say('Another focus session is running.');
    const min=await ask('Focus for how many minutes?');if(!(min>0))return;
    localStorage.setItem(focusKey(),JSON.stringify({id:a.id,min,day:today(),end:Date.now()+min*6e4}));render();return tick()}
  if(b.dataset.item){const name=ruleOn(a,day).items[b.dataset.item],hit=db.logs.find(l=>l.activity_id===a.id&&l.day===day&&l.note===name);
    return hit?change('delete','logs',hit):change('upsert','logs',{id:crypto.randomUUID(),user_id:uid,activity_id:a.id,day,kind:'log',value:1,note:name,created_at:new Date().toISOString()})}
  const es=db.logs.filter(l=>l.activity_id===a.id&&l.day===day).sort((x,y)=>(x.created_at||'').localeCompare(y.created_at||''));
  const add=(kind,value)=>change('upsert','logs',{id:crypto.randomUUID(),user_id:uid,activity_id:a.id,day,kind,value,created_at:new Date().toISOString()});
  if(k==='undo')return change('delete','logs',es.at(-1));
  if(k==='skip'){const s=es.find(x=>x.kind==='skip');return s?change('delete','logs',s):add('skip',0)}
  const r=ruleOn(a,day);let v=1;
  if(!(r.target==1&&r.mode==='min')){v=await ask(`Add ${a.unit||'amount'} to ${a.name}`);if(v===null)return}
  add('log',v);
};
app.oninput=e=>{if(e.target.id==='note')draft=e.target.value};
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
  uid=id;db={activities:[],logs:[],journal:[],queue:[]};
  try{db=JSON.parse(localStorage.getItem('stk:'+id))||db}catch{}
  db.journal=db.journal||[];draft='';say('Syncing…');render();sync(true);
}));
addEventListener('online',()=>sync(true));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync(true)});
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js',{updateViaCache:'none'});
