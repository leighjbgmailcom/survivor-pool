// Private goals: a calendar of days met and missed. Only the signed-in owner ever receives these.
let goals=[],gid=null,gedit=null,gday=null,gmon=null;
const dt=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(Date.UTC(a,b-1,c))},plus=(s,k)=>new Date(+dt(s)+k*864e5).toISOString().slice(0,10),gap=(a,b)=>Math.round((dt(b)-dt(a))/864e5);
const say1=(s,o)=>dt(s).toLocaleDateString('en-CA',{timeZone:'UTC',...o}),longDay=s=>say1(s,{weekday:'long',month:'long',day:'numeric'}),shortDay=s=>say1(s,{month:'long',day:'numeric'});
const days=k=>`${k} day${k===1?'':'s'}`,gtoday=()=>board.today,theGoal=()=>goals.find(g=>g.id===gid);
const dryish=s=>/\bdry\b|alcohol|sober|booze|(quit|stop|no) drinking/i.test(s);
function stats(g){
  const T=gtoday(),D=new Map(g.days.map(d=>[d.day,d])),met=g.days.filter(d=>d.met).length,miss=g.days.length-met,left=Math.max(0,g.target-met),now=D.get(T);
  let back=0;g.days.forEach((d,i)=>{if(d.met&&i&&!g.days[i-1].met)back++});
  let streak=0;for(let d=now?T:plus(T,-1);D.get(d)?.met;d=plus(d,-1))streak++;
  const next=g.start>T?g.start:now?plus(T,1):T,avail=g.until?Math.max(0,gap(next,g.until)+1):0,lastPast=g.until&&g.until<T?plus(g.until,1):T;
  let blank=0;if(g.kind==='daily'&&left)for(let d=g.start;d<lastPast;d=plus(d,1))if(!D.has(d))blank++;
  return{T,D,met,miss,left,now,back,streak,avail,blank,done:!left,soon:g.start>T,finish:g.kind==='daily'&&left?plus(next,left-1):null,over:!!g.until&&g.until<T,short:!!g.until&&left>avail,due:!!left&&g.start<=T&&!now&&!(g.until&&g.until<T)}}
// What to say depends on the last day marked. A miss never takes away days already met.
function word(g,s){
  const L=g.days,last=L[L.length-1],prev=L[L.length-2],daily=g.kind==='daily';
  if(s.done)return`You did it: ${days(s.met)} met.${s.miss&&daily?` You missed ${days(s.miss)} along the way and finished anyway.`:''}`;
  if(s.soon)return`Starts ${longDay(g.start)}.`;
  if(!last)return'Mark your first day when you\'re ready. Today is the only one to think about.';
  if(!last.met)return daily?`Missed days happen, and there's room for them here. ${s.met?`Your ${s.met===1?'good day still counts':`${s.met} good days still count`}, and the`:'The'} finish moves to ${shortDay(s.finish)}. Your next good day is your comeback.`:s.short?'That one got away. You can give yourself more time below.':`That's fine. There's still room: ${s.left} to go in ${days(s.avail)}.`;
  if(prev&&!prev.met)return'You came back after a miss. That\'s how goals get finished.';
  if(s.met===1)return'First one done. You\'ve started.';
  if(s.left<=3)return`So close. Only ${s.left} to go.`;
  if(s.streak&&s.streak%7===0)return`${s.streak===7?'A full week':`${s.streak/7} full weeks`} in a row.`;
  if(s.met===Math.ceil(g.target/2))return'Halfway there.';
  return[`${s.met} down, ${s.left} to go.`,`That's ${Math.round(s.met/g.target*100)}% of the way.`,`${s.met} good days so far. Every one counts.`][s.met%3]}
const plan=(g,s)=>s.done?'Finished':s.soon?`Starts ${shortDay(g.start)}`:g.kind==='daily'?`On track to finish ${shortDay(s.finish)}`:s.over?`The finish date was ${shortDay(g.until)}`:s.short?`Not enough days left before ${shortDay(g.until)}`:`${s.left} to go by ${shortDay(g.until)}, with ${days(s.avail)} left`;
const yes=g=>g.kind==='daily'?'Met it':'Did it',no=g=>g.kind==='daily'?'Missed it':'Not today';
const bar=(g,s)=>`<div class="bar"><div style="width:${Math.min(100,s.met/g.target*100)}%"></div></div>`;
function drawGoals(){
  const inn=!!me&&!!board,S=inn?goals.map(g=>[g,stats(g)]):[],due=S.filter(x=>x[1].due).length;
  $('goalb').hidden=!!demo||!!current();$('goalb').textContent=!S.length?'Set a private goal':due?`My goals: ${due} to mark`:'My goals';$('quick').hidden=$('goalb').hidden&&$('mineb').hidden;
  if(!inn)return;
  const card=([g,s])=>`<li><button class="gname" data-open="${esc(g.id)}"><b>${esc(g.name)}</b><span>${s.met} of ${g.target}</span></button>${bar(g,s)}<p class="small">${esc(plan(g,s))}${s.streak>1?`. ${s.streak} days in a row`:''}.</p>${s.due?`<div class="btns two"><button class="yes" data-met="${esc(g.id)}">${yes(g)}</button><button data-miss="${esc(g.id)}">${no(g)}</button></div>`:s.now&&!s.done?`<p class="small"><b>Today: ${s.now.met?'met':'missed'}</b></p>`:''}</li>`;
  const on=S.filter(x=>!x[1].done),off=S.filter(x=>x[1].done);
  $('glist').innerHTML=on.map(card).join('');$('gdone').innerHTML=off.map(card).join('');$('gdoneh').hidden=!off.length;$('gnone').hidden=!!S.length;drawGoal()}
function drawGoal(){
  const g=theGoal();$('ghere').hidden=!g;$('ggone').hidden=!!g;if(!g)return;const s=stats(g),T=s.T;
  if(!gday||gday<g.start||gday>T||(g.until&&gday>g.until))gday=s.soon?null:g.until&&g.until<T?g.until:T;gmon??=(gday||g.start).slice(0,7);
  $('gt').textContent=g.name;$('gnum').textContent=s.met;$('gof').textContent=`of ${days(g.target)}`;$('gbar').innerHTML=bar(g,s);$('gword').textContent=word(g,s);
  const facts=[plan(g,s)];if(s.streak>1)facts.push(`${s.streak} days in a row`);if(s.back)facts.push(`${s.back} comeback${s.back===1?'':'s'}`);if(s.blank)facts.push(`${days(s.blank)} not marked yet`);$('gfacts').innerHTML=facts.map(f=>`<li>${esc(f)}</li>`).join('');
  $('gcare').hidden=!dryish(g.name)||s.done;$('gmore').hidden=s.done||!(s.short||s.over);
  const f=gmon+'-01',lead=dt(f).getUTCDay(),len=new Date(Date.UTC(+gmon.slice(0,4),+gmon.slice(5),0)).getUTCDate();let h='<i></i>'.repeat(lead);
  for(let k=0;k<len;k++){const d=plus(f,k),m=s.D.get(d),off=d<g.start||d>T||(g.until&&d>g.until),goal=d===(s.finish||(!s.done&&g.until));
    h+=`<button data-day="${d}" class="${m?m.met?'met':'miss':''}${d===T?' now':''}${goal?' end':''}" aria-pressed="${d===gday}" ${off?'disabled':''} aria-label="${longDay(d)}${m?m.met?', met':', missed':''}${goal?', finish day':''}">${k+1}<span aria-hidden="true">${m?m.met?'✓':'×':goal?'★':''}</span></button>`}
  $('gcal').innerHTML=h;$('gmonth').textContent=say1(f,{month:'long',year:'numeric'});$('gprev').disabled=gmon<=g.start.slice(0,7);const e=[T,s.finish||'',g.until||''].sort().pop();$('gnext').disabled=gmon>=e.slice(0,7);
  $('gdaybox').hidden=!gday;if(!gday)return;const m=s.D.get(gday);$('gdayh').textContent=(gday===T?'Today, ':'')+longDay(gday);
  $('gyes').textContent=yes(g);$('gno').textContent=no(g);$('gyes').setAttribute('aria-pressed',!!m?.met);$('gno').setAttribute('aria-pressed',!!m&&!m.met);$('gclear').hidden=!m;
  $('gnotes').hidden=!m;$('gnotel').textContent=m&&!m.met&&g.kind==='daily'?'What got in the way, and what will you try next time?':'Note to yourself';
  const key=gid+gday+(m?.note||'');if($('gnote').dataset.key!==key){$('gnote').dataset.key=key;$('gnote').value=m?.note||''}}
const mark=(id,day,met,note=null)=>act(()=>mine('goal_mark',{p_goal:id,p_day:day,p_met:met,p_note:note}));
function openGoal(id){gid=id;gday=gmon=null;drawGoal();go('goal')}
function goalForm(g){gedit=g?.id||null;const f=document.querySelector('[data-p=goalform]');f.dataset.t=g?'Change goal':'New goal';$('gpick').hidden=!!g;$('gsave').textContent=g?'Save changes':'Start this goal';
  fill(g||{name:'',kind:'daily',target:30,start:gtoday()});go('goalform')}
function fill(g){$('gname').value=g.name;$('gkind').value=g.kind;$('gtarget').value=g.target;$('gstart').value=g.start;$('guntil').value=g.until||plus(g.start,29);shape()}
function shape(){const c=$('gkind').value==='count';$('guntill').hidden=!c;$('guntil').required=c;$('gkindp').textContent=c?'Days off are fine, as long as you reach your number by the finish date.':'If you miss a day, your finish moves back a day. The days you met still count.';$('gcare2').hidden=!dryish($('gname').value)}
$('gkind').onchange=$('gname').oninput=shape;
$('gpick').onclick=e=>{const k=e.target.dataset.pick,T=gtoday();if(!k)return;fill({dry:{name:'Dry month',kind:'daily',target:30,start:T},work:{name:'Work out',kind:'count',target:12,start:T,until:plus(T,29)},read:{name:'Read every day',kind:'daily',target:21,start:T},own:{name:'',kind:'daily',target:30,start:T}}[k]);if(k==='own')$('gname').focus()};
$('gform').onsubmit=e=>{e.preventDefault();let ok=false;const was=gedit;act(async()=>{await mine('goal_save',{p_id:was,p_name:$('gname').value,p_kind:$('gkind').value,p_target:Math.round(Number($('gtarget').value)),p_start:$('gstart').value||null,p_until:$('guntil').value||null});ok=true}).then(()=>{if(!ok)return;gmon=null;history.back();say(was?'Goal saved.':'Your goal is set. Mark each day as you go.')})};
$('goalb').onclick=()=>{if(me)return go('goals');go('signin');say('Sign in to keep private goals.')};
$('gnew').onclick=()=>goalForm();$('gchange').onclick=()=>goalForm(theGoal());
$('glist').onclick=$('gdone').onclick=e=>{const d=e.target.closest('button')?.dataset;if(!d)return;if(d.open)return openGoal(d.open);const id=d.met||d.miss;mark(id,gtoday(),!!d.met).then(()=>{const g=goals.find(x=>x.id===id),s=g&&stats(g);if(s?.now)say(word(g,s))})};
$('gcal').onclick=e=>{const d=e.target.closest('button')?.dataset.day;if(!d)return;gday=d;drawGoal();$('gcal').querySelector(`[data-day="${d}"]`)?.focus()};
const turn=k=>{const d=dt(gmon+'-01');d.setUTCMonth(d.getUTCMonth()+k);gmon=d.toISOString().slice(0,7);drawGoal()};$('gprev').onclick=()=>turn(-1);$('gnext').onclick=()=>turn(1);
const markHere=met=>{const id=gid,d=gday;mark(id,d,met).then(()=>{const g=goals.find(x=>x.id===id),L=g?.days[g.days.length-1];if(L?.day===d&&L.met===met)say(word(g,stats(g)))})};$('gyes').onclick=()=>markHere(true);$('gno').onclick=()=>markHere(false);$('gclear').onclick=()=>mark(gid,gday,null);
$('gnotes').onsubmit=e=>{e.preventDefault();const m=stats(theGoal()).D.get(gday),t=$('gnote').value;if(m)act(()=>mine('goal_mark',{p_goal:gid,p_day:gday,p_met:m.met,p_note:t}),'Note saved.')};
$('gmore').onclick=()=>{const g=theGoal(),s=stats(g),from=g.until>s.T?g.until:s.T,enough=plus(s.now?plus(s.T,1):s.T,s.left-1),until=[plus(from,7),enough].sort().pop();act(()=>mine('goal_save',{p_id:g.id,p_name:g.name,p_kind:g.kind,p_target:g.target,p_start:g.start,p_until:until}),`You now have until ${shortDay(until)}.`)};
$('gdelete').onclick=()=>{const id=gid;say(`Delete this goal and its calendar? This can't be undone.`,['Delete goal',()=>act(()=>mine('goal_delete',{p_goal:id}),'Goal deleted.').then(()=>{if(!goals.some(g=>g.id===id)&&pages[pages.length-1]==='goal')history.back()})],['Cancel',()=>say('')])};
