const API='https://itfmjwykuvvamjiqxfgz.supabase.co',KEY='sb_publishable_SIsFzteaEe2GiINgEsRQJw_vTxT67hp';
const HOME=location.origin+location.pathname;
const store={get:k=>{try{return localStorage.getItem('walk.'+k)}catch{return null}},set:(k,v)=>{try{v==null?localStorage.removeItem('walk.'+k):localStorage.setItem('walk.'+k,v)}catch{}}};
let gopen=false,board=null,me=null,session=store.get('session'),edit=null,shown=8,picked=null,pendingToken=null,joinCode=store.get('join');

const say=(t,...btns)=>{$('msg').textContent=t;for(const[l,f]of btns){const b=document.createElement('button');b.textContent=l;b.onclick=f;$('msg').append(b)}};
const see=()=>$('panel').scrollIntoView({block:'start',behavior:'smooth'});
async function post(path,body){
  let r;try{r=await fetch(API+path,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify(body)})}catch{throw Error("You seem to be offline. Check your connection and try again.")}
  const t=await r.text();let d=null;try{d=t?JSON.parse(t):null}catch{}
  if(!r.ok){const e=Error(d?.code==='P0001'||d?.ok===false?d.message:"Something went wrong. Please try again.");if(d?.message==='SIGNED_OUT'||d?.out){e.out=true;e.message='Please sign in again.'}throw e}
  return d}
const rpc=(f,a={})=>post('/rest/v1/rpc/walk_'+f,a),mine=(f,a={})=>rpc(f,{p_session:session,...a});
const gone=()=>{session=null;me=null;store.set('session',null);render()};
// runs one action at a time, then refreshes everything
let busy=false;
async function act(fn,done){if(busy)return;busy=true;document.body.setAttribute('aria-busy','true');
  try{await fn();await load();if(done)say(done)}catch(e){if(e.out)gone();say(e.message)}finally{busy=false;document.body.removeAttribute('aria-busy')}}
async function load(){const[b,m]=await Promise.all([rpc('board'),session?mine('me').catch(e=>{if(e.out){session=null;store.set('session',null);return null}throw e}):null]);board=b;me=m;render()}

const nice=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c).toLocaleDateString('en-CA',{weekday:'short',month:'short',day:'numeric'})};
// Donation links. The server checks them too; this keeps anything but a plain https address off the page.
const safe=u=>{try{const x=new URL(u);return x.protocol==='https:'&&!x.username&&!x.password?x:null}catch{return null}};
const gift=(u,who)=>{const x=safe(u);return x?`<a href="${esc(x.href)}" rel="noopener nofollow">Donate to ${esc(who)} at ${esc(x.hostname.replace(/^www\./,''))}</a>`:''};
// The demo plays pretend teams in place of the real ones. Nothing in it is saved.
let demo=null;const shownBoard=()=>demo?demo.board:board,shownMe=()=>demo?null:me;
const plays=[['Harbour Hikers','Bo',14200],['Night Shift','Priya',18600],['The Pacers','Marc',11800],['Harbour Hikers','Dana',21500],['Night Shift','Sam',16400],['Lake Loop','Joy',24300],['The Pacers','Lee',27900],['Harbour Hikers','Bo',19800],['Lake Loop','Kim',22700],['Night Shift','Priya',26100],['The Pacers','Marc',31200],['Harbour Hikers','Ray',33400],['Lake Loop','Joy',18900],['Night Shift','Ana',35700],['The Pacers','Lee',29600],['Harbour Hikers','Dana',38100],['Night Shift','Sam',34200],['Lake Loop','Kim',27500],['Harbour Hikers','Bo',38332]];
const tell=t=>$('feed').textContent='Demo: '+t;
function startDemo(){clearTimeout(demo?.timer);demo={i:0,paused:false,seen:new Set,board:{teams:[]},view:demo?demo.view:view};view='all';shut();move(1,0,0);$('demo').hidden=false;$('play').hidden=true;$('pause').textContent='Pause';
  tell('pretend teams are about to start walking.');render();scrollTo({top:0,behavior:'smooth'});demo.timer=setTimeout(stepDemo,2000)}
function stepDemo(){const[team,who,steps]=plays[demo.i],T=demo.board.teams;let t=T.find(x=>x.name===team),isNew=!t;if(!t)T.push(t={id:'demo'+T.length,name:team,steps:0,walkers:0});
  const k=team+who,joined=!demo.seen.has(k);if(joined){demo.seen.add(k);t.walkers++}const a=t.steps/PER,b=(t.steps+=steps)/PER,hit=stops.filter(s=>s[2]>a&&s[2]<=b).pop();T.sort((x,y)=>y.steps-x.steps);
  tell(`${who} ${isNew?`started ${team} and`:joined?`joined ${team} and`:`(${team})`} added ${n(steps)} steps.${hit?` ${team} reached ${hit[0]}${hit[2]===END?' first!':'.'}`:''}`);render();
  if(++demo.i<plays.length)demo.timer=setTimeout(stepDemo,2600);else $('pause').textContent='Play again'}
function endDemo(){clearTimeout(demo.timer);view=demo.view;demo=null;shut();move(1,0,0);$('demo').hidden=true;$('play').hidden=false;render()}
// Views: every team, one team, or each of your own teammates. Only teammates ever see walkers' names.
let view=store.get('view')||'all';
const first=s=>[...s.trim()][0]?.toUpperCase()||'',kms=x=>(x/PER).toFixed(1);
function setView(v){if(v==='one'&&view==='all'&&opened)picked=opened;shut();view=v;if(!demo)store.set('view',v);drawMap();if(v==='one'&&cam.z>1)centre([...flames.values()][0].p,cam.z)}
function drawMap(){
  const board=shownBoard(),me=shownMe();
  const order=board.teams.map(t=>t.id).sort(),teams=board.teams.map(t=>({...t,k:t.id,color:hues[order.indexOf(t.id)%hues.length],letter:first(t.name),...spot(t.steps)})),can=!!me?.team,v=view==='mine'&&!can?'all':view;
  const one=teams.find(x=>x.id===picked)||teams.find(x=>x.id===me?.team?.id)||teams[0];
  $('who').innerHTML=teams.length?teams.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join(''):'<option>No teams yet</option>';if(one)$('who').value=one.id;
  for(const x of['all','one','mine'])$('v-'+x).setAttribute('aria-pressed',v===x);$('v-mine').hidden=!can;$('views').classList.toggle('two',!can);$('whol').hidden=v!=='one';
  let list=teams;if(v==='mine'){const names=[...me.team.members].map(m=>m.name).sort(),seen={};list=me.team.members.map(m=>{const i=names.indexOf(m.name)+(seen[m.name]=(seen[m.name]??-1)+1);return{...m,k:'w'+i,color:hues[i%hues.length],letter:first(m.name),...spot(m.steps)}}).sort((a,b)=>b.steps-a.steps)}
  const solo=v==='one'||list.length<2?(v==='one'?one:list[0]):null,total=solo?solo.steps:list.reduce((a,x)=>a+x.steps,0),far=solo?solo.here:Math.max(...list.map(x=>x.trips?END:x.here),0);
  $('steps').textContent=n(total);
  if(solo||!list.length){const t=solo,here=t?t.here:0,c=t?.color||'var(--fire)';$('done').innerHTML=total?trail(here,c):'';setFlames([t?{...t,km:here}:{k:'',color:c,letter:'',km:0,name:'Waiting for the first team',steps:0}]);
    const nx=stops.find(s=>s[2]>here);$('of').textContent=t?.trips?`steps. The route is about 165,000 (126 km), and ${t.name} has finished it ${t.trips===1?'once':t.trips===2?'twice':t.trips+' times'}.`:'of about 165,000 steps (126 km)';
    $('next').textContent=!t?'The flame is waiting at Port Dalhousie for its first team.':!total?`${t.name} is at the start in Port Dalhousie.`:t.home?`${t.name} has arrived at Princess Margaret. The next walk starts another trip.`:`${t.name} is ${here.toFixed(1)} km along${t.trips?' on this trip':''}. ${nx[0]} is ${(nx[2]-here).toFixed(1)} km away, about ${n((nx[2]-here)*PER)} steps.`}
  else{$('done').innerHTML=[...list].sort((a,b)=>b.here-a.here).map(x=>x.steps?trail(x.here,x.color):'').join('');setFlames(list.map(x=>({...x,km:x.here})));
    $('of').textContent=v==='mine'?`steps in all. Each of your ${list.length} walkers is shown at their own distance.`:`steps in all, by ${list.length} teams`;
    $('next').textContent=`${total?`${list[0].name} leads with ${kms(list[0].steps)} km${list[1].steps?`, then ${list[1].name} with ${kms(list[1].steps)} km`:''}.`:'Everyone is at the start in Port Dalhousie.'} Tap a flame to see whose it is, their steps and distance.`}
  const here=far,g=v==='one'&&one?gift(one.give,one.name):'';$('support').hidden=!g;if(g){$('support').href=safe(one.give).href;$('support').textContent=`Donate to ${one.name} at ${safe(one.give).hostname.replace(/^www\./,'')}`}
  document.querySelectorAll('.dot').forEach((c,i)=>c.setAttribute('fill',total&&far>=stops[i][2]?(solo?solo.color:'var(--ink)'):'var(--paper)'));
  $('stops').innerHTML=stops.map(s=>`<li class="${total&&here>=s[2]?'hit':''}"><i></i><div><b>${s[0]}</b><span>${s[1]}</span></div><div class="r"><b>${s[2]} km</b><span>${n(s[2]*PER)} steps</span></div></li>`).join('')}
function render(){
  const inn=!!me,ask=!!pendingToken;
  $('confirm').hidden=!ask;$('out').hidden=inn||ask;$('in').hidden=!inn||ask;$('mine').hidden=!inn;$('wipe').hidden=!inn;
  if(shownBoard()){const board=shownBoard(),me=shownMe();drawMap();
    const avg=$('sort').value==='avg',v=t=>avg?(t.walkers?t.steps/t.walkers:0):t.steps,list=[...board.teams].sort((a,b)=>v(b)-v(a)||a.name.localeCompare(b.name)),top=Math.max(1,...list.map(v));
    $('board').innerHTML=list.length?list.map((t,i)=>`<li><div class="row"><b>${i+1}. ${esc(t.name)}${t.id===me?.team?.id?' (your team)':''}</b><span class="r">${n(v(t))} ${avg?'each':'steps'}</span></div><div class="bar"><div style="width:${v(t)/top*100}%"></div></div><small>${t.walkers} ${t.walkers===1?'walker':'walkers'}, ${(t.steps/PER).toFixed(1)} km</small>${gift(t.give,t.name)}${(t.supporters||[]).map(x=>gift(x.url,x.name)).join('')}${me?.organizer?`<button data-rm="${esc(t.id)}">Remove team</button>`:''}</li>`).join(''):'<li>No teams yet. Start the first one above.</li>'}
  if(!inn)return;
  $('hello').textContent=`${me.name}, ${n(me.steps)} steps so far`;$('noteam').hidden=!!me.team;$('teambox').hidden=!me.team;
  if(me.team){const ms=[...me.team.members].sort((a,b)=>b.steps-a.steps),top=Math.max(1,ms[0].steps);
    $('teamh').textContent=me.team.name;$('link').value=`${HOME}#join=${me.team.code}`;
    $('members').innerHTML=ms.map(m=>`<li><div class="row"><b>${esc(m.name)}${m.me?' (you)':''}</b><span class="r">${n(m.steps)} steps</span></div><div class="bar"><div style="width:${m.steps/top*100}%"></div></div></li>`).join('')}
  const walks=[...me.entries,...me.synced.map(x=>({...x,auto:true}))].sort((a,b)=>b.day.localeCompare(a.day)||!!b.auto-!!a.auto);
  $('list').innerHTML=walks.length?walks.slice(0,shown).map(e=>e.auto?`<li><div><b>${n(e.steps)} steps</b><small>${esc(nice(e.day))}</small></div><em>Google Health</em></li>`:`<li><div><b>${n(e.steps)} steps</b><small>${esc(nice(e.day))}</small></div><button data-e="${esc(e.id)}">Edit</button><button data-d="${esc(e.id)}">Delete</button></li>`).join(''):'<li>Your walks will be listed here.</li>';
  $('more').hidden=walks.length<=shown;drawGoogle();
  $('tform').hidden=!me.captain;for(const[g,f,st,rm]of[[me.give,'gurl','gstate','grm'],[me.team?.give,'turl','tstate','trm']]){if(document.activeElement!==$(f)&&!$(f).dataset.typed)$(f).value=g?.url||'';$(st).textContent=!g?'':g.ok?'This link is live.':"Waiting for the organizer to check it. It isn't public yet.";$(rm).hidden=!g}
  $('check').hidden=!me.check?.length;$('pending').innerHTML=(me.check||[]).map(c=>`<li><b>${esc(c.who)}</b><br>${safe(c.url)?`<a href="${esc(safe(c.url).href)}" rel="noopener nofollow">${esc(c.url)}</a>`:esc(c.url)}<div class="btns"><button data-ok="${esc(c.id)}">Approve</button><button data-no="${esc(c.id)}" class="plain">Remove</button></div></li>`).join('')}
function drawGoogle(){const g=me.google;$('gbox').hidden=!gopen&&!g;const again=g?.problem==='reconnect';
  $('gon').hidden=!!g&&!again;$('gon').textContent=again?'Connect again':'Connect Google Health';$('gsync').hidden=!g||again;$('goff').hidden=!g;$('ghelp').hidden=!!g&&!again;
  $('gtext').textContent=!g?'Connect the free Google Health app and your daily steps are added for you, several times a day. We read only your daily step totals, to move your team on the map. Your teammates see your total.':again?'Google needs you to connect again before more steps can be added. The steps already counted are safe.':g.synced_at?`Connected. Last updated ${new Date(g.synced_at).toLocaleString('en-CA',{weekday:'short',hour:'numeric',minute:'2-digit',hour12:true}).replace(/\.$/,'')}.${g.problem?' The latest update didn\'t go through, and we\'ll keep trying.':''}`:'Connected. Waiting for your first steps.'}
const goog=async(action,more={})=>{const r=await post('/functions/v1/walk-google',{action,session,...more});if(!r.ok)throw Error(r.message);return r};
function mode(id){edit=id;$('save').textContent=id?'Save change':'Add walk';$('cancel').hidden=!id;if(!id){$('amount').value='';$('date').value=''}}

$('signin').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const b=e.submitter||$('signin').querySelector('button');b.disabled=true;say('Sending your link…');
  try{const r=await post('/functions/v1/walk-signin',{email:$('email').value,name:$('nm').value,join:joinCode});
    say(r.ok?`Check ${$('email').value.trim()} for your sign-in link. It works for one hour. Look in junk if you don't see it.`:r.message)}catch(x){say(x.message)}
  b.disabled=false;busy=false};
$('finish').onclick=()=>act(async()=>{const t=pendingToken;pendingToken=null;
  try{session=(await rpc('redeem',{p_token:t})).session}catch(e){render();throw e}store.set('session',session);
  if(joinCode){const c=joinCode,m=await mine('me');if(!m.team)await mine('team_join',{p_code:c});else if(m.team.code!==c){await load();return offer(c)}joinCode=null;store.set('join',null)}},"You're signed in.");
async function offer(c){const t=await rpc('team_info',{p_code:c});joinCode=null;store.set('join',null);if(!t||t.name===me?.team?.name)return;
  say(`Switch from ${me.team.name} to ${t.name}? Your steps move with you.`,['Switch team',()=>act(()=>mine('team_join',{p_code:c}),`You're on ${t.name} now.`)],['Stay',()=>say('')])}
$('create').onsubmit=e=>{e.preventDefault();act(async()=>{await mine('team_create',{p_name:$('tname').value});picked=null},'Your team is ready. Copy the invite link below to bring people in.')};
$('join').onsubmit=e=>{e.preventDefault();act(()=>mine('team_join',{p_code:$('code').value.trim().replace(/^.*join=/,'')}),"You're on the team.")};
$('log').onsubmit=e=>{e.preventDefault();const v=Number($('amount').value.replace(/[,\s]/g,'')),s=Math.round($('unit').value==='km'?v*PER:v);
  if(!(s>=1&&s<=100000))return say('Enter between 1 and 100,000 steps (about 76 km).');store.set('unit',$('unit').value);
  act(async()=>{await mine('log',{p_steps:s,p_day:$('date').value||null,p_id:edit});mode(null)},`Saved ${n(s)} steps.`)};
$('cancel').onclick=()=>{mode(null);say('')};
$('list').onclick=e=>{const b=e.target.closest('button');if(!b)return;const r=me.entries.find(x=>x.id===(b.dataset.e||b.dataset.d));if(!r)return;
  if(b.dataset.e){mode(r.id);$('unit').value='steps';$('amount').value=r.steps;$('date').value=r.day;say('Change the walk, then save it.');return see()}
  act(async()=>{await mine('delete_entry',{p_id:r.id});if(edit===r.id)mode(null)}).then(()=>{if(me&&!me.entries.some(x=>x.id===r.id)){say(`Deleted ${n(r.steps)} steps.`,['Undo',()=>act(()=>mine('log',{p_steps:r.steps,p_day:r.day}),'Walk restored.')]);see()}})};
$('more').onclick=()=>{shown+=20;render()};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('link').value);$('copy').textContent='Copied';setTimeout(()=>$('copy').textContent='Copy invite link',2000)}catch{$('link').focus();$('link').select()}};
const sure=(t,l,f,d)=>{say(t,[l,()=>act(f,d)],['Cancel',()=>say('')]);see()};
$('leave').onclick=()=>sure(`Leave ${me.team.name}? Your steps go with you, and a team with nobody left is removed.`,'Leave team',()=>mine('team_leave'),"You've left the team.");
$('board').onclick=e=>{const id=e.target.dataset.rm,t=id&&board.teams.find(x=>x.id===id);if(t)sure(`Remove ${t.name}? Its walkers keep their accounts and steps.`,'Remove team',()=>mine('organizer_remove_team',{p_team:id}),'Team removed.')};
$('gon').onclick=async()=>{if(busy)return;busy=true;$('gon').disabled=true;try{location.href=(await goog('start')).url}catch(e){if(e.out)gone();say(e.message);see()}finally{busy=false;$('gon').disabled=false}};
$('gsync').onclick=()=>{let m='';act(async()=>{m=(await goog('sync')).message}).then(()=>{if(m)say(m);see()})};
$('goff').onclick=()=>{const go=wipe=>act(()=>goog('remove',{wipe}),wipe?'Disconnected, and the synced steps are deleted.':'Disconnected. Your counted steps stay.');say('Disconnect Google Health?',['Keep my steps',()=>go(false)],['Delete synced steps',()=>go(true)],['Cancel',()=>say('')]);see()};
$('signout').onclick=()=>act(async()=>{await rpc('signout',{p_session:session});session=null;store.set('session',null)},"You're signed out.");
$('wipe').onclick=()=>sure('Delete your account and every walk you logged? This can\'t be undone.','Delete everything',async()=>{if(me?.google)await goog('remove',{wipe:true}).catch(()=>{});await mine('account_delete');session=null;store.set('session',null)},'Your account and walks are deleted.');
for(const[form,f,rm,team]of[['gform','gurl','grm',false],['tform','turl','trm',true]]){
  $(f).oninput=()=>{$(f).dataset.typed=1};
  $(form).onsubmit=e=>{e.preventDefault();const url=$(f).value.trim();if(!safe(url))return say('Use the full address of the donation page, starting with https://.'),see();let r;act(async()=>{r=await mine('give_set',{p_team:team,p_url:url});delete $(f).dataset.typed}).then(()=>{if(r)say(r.ok?'Your donation link is live.':'Saved. The organizer will check the link before it shows publicly.');see()})};
  $(rm).onclick=()=>act(async()=>{await mine('give_set',{p_team:team,p_url:''});delete $(f).dataset.typed},'Donation link removed.').then(see)}
$('pending').onclick=e=>{const d=e.target.dataset,c=me.check.find(x=>x.id===(d.ok||d.no));if(c)act(()=>mine('organizer_link',{p_id:c.id,p_url:c.url,p_ok:!!d.ok}),d.ok?'Link approved. It\'s public now.':'Link removed.').then(see)};
$('play').onclick=startDemo;$('end').onclick=endDemo;$('pause').onclick=()=>{if(demo.i>=plays.length)return startDemo();demo.paused=!demo.paused;$('pause').textContent=demo.paused?'Resume':'Pause';clearTimeout(demo.timer);if(!demo.paused)demo.timer=setTimeout(stepDemo,400)};
$('who').onchange=()=>{picked=$('who').value;shut();drawMap();if(cam.z>1)centre([...flames.values()][0].p,cam.z)};for(const v of['all','one','mine'])$('v-'+v).onclick=()=>shownBoard()&&setView(v);$('sort').onchange=render;
$('unit').value=store.get('unit')||'steps';

async function readHash(){const h=new URLSearchParams(location.hash.slice(1));if(!h.has('t')&&!h.has('join'))return;
  history.replaceState(null,'',HOME);if(h.get('join')){joinCode=h.get('join').toLowerCase();store.set('join',joinCode)}pendingToken=h.get('t')}
async function backFromGoogle(){const q=new URLSearchParams(location.search);if(!q.has('state'))return;history.replaceState(null,'',HOME);
  if(q.has('error'))return say('Google Health wasn\'t connected. You can try again any time.');if(!session)return say('Please sign in on this device, then connect Google Health again.');
  say('Finishing the connection with Google…');let m='';await act(async()=>{m=(await goog('finish',{code:q.get('code'),state:q.get('state')})).message});if(m)say(m);see()}
async function start(){await readHash();try{await load()}catch(e){say(e.message);render()}
  post('/functions/v1/walk-google',{action:'check'}).then(r=>{gopen=!!r?.ok;$('gtease').hidden=!gopen;if(me)drawGoogle()}).catch(()=>{});
  await backFromGoogle();
  if(pendingToken)return see();
  if(joinCode&&me){if(me.team)await offer(joinCode).catch(()=>{});else{const c=joinCode;joinCode=null;store.set('join',null);act(()=>mine('team_join',{p_code:c}),"You're on the team.")}see()}
  else if(joinCode){const t=await rpc('team_info',{p_code:joinCode}).catch(()=>null);if(t){$('invite').textContent=`You've been invited to ${t.name}. Sign in and you'll be added to the team.`;$('invite').hidden=false;see()}}
  if(!me)post('/functions/v1/walk-signin',{check:true}).then(r=>{if(r?.closed)say(r.message)}).catch(()=>{})}
addEventListener('hashchange',start);
setInterval(()=>{if(!document.hidden&&!busy&&!pendingToken)load().catch(()=>{})},60000);
start();
