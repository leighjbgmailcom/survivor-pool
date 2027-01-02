const API='https://itfmjwykuvvamjiqxfgz.supabase.co',KEY='sb_publishable_SIsFzteaEe2GiINgEsRQJw_vTxT67hp';
const HOME=location.origin+location.pathname;
const store={get:k=>{try{return localStorage.getItem('walk.'+k)}catch{return null}},set:(k,v)=>{try{v==null?localStorage.removeItem('walk.'+k):localStorage.setItem('walk.'+k,v)}catch{}}};
let gopen=false,board=null,me=null,session=store.get('session'),edit=null,shown=8,team=null,apart=false,pendingToken=null,joinCode=store.get('join');

// Messages float over everything. Plain ones fade, ones with a choice stay until answered.
let fade=0;
const say=(t,...btns)=>{clearTimeout(fade);$('toast').hidden=!t;$('msg').textContent=t;for(const[l,f]of btns){const b=document.createElement('button');b.textContent=l;b.onclick=f;$('msg').append(document.createElement('br'),b)}if(t&&!btns.length)fade=setTimeout(()=>say(''),t.length>70?14000:6000)};
$('hush').onclick=()=>say('');
// The menu and its screens. The phone's Back button or gesture steps back through them.
let pages=[];
function showPage(focus){const p=pages[pages.length-1];$('sheet').hidden=!p;$('home').inert=!!p;document.body.style.overflow=p?'hidden':'';drawTabs();if(!p)return;
  for(const s of document.querySelectorAll('.page')){s.hidden=s.dataset.p!==p;if(!s.hidden)$('sheett').textContent=s.dataset.t}$('back').style.visibility=pages.length>1?'':'hidden';if(focus){$('sheetb').scrollTop=0;$('sheett').focus()}}
const teamLink=(id,ap)=>`${HOME}#team=${id}${ap?'&apart=1':''}`,here=()=>team?teamLink(team,apart):HOME,now=()=>({pages,team,apart});
const go=p=>{if(pages[pages.length-1]===p)return;pages=[...pages,p];history.pushState(now(),'',here());showPage(true)};
// The home page shows every team. A team's own page shows it together or apart, and has its own address to share.
const fresh=()=>{halt();loose(false);shut();move(1,0,0);if(board){render();if(current())fly()}};
function openTeam(id){if(team===id)return;team=id;apart=false;history.pushState({...now(),from:true},'',here());fresh();scrollTo(0,0);$('h1').focus({preventScroll:true})}
function allTeams(){if(history.state?.from)return history.back();team=null;apart=false;history.replaceState(now(),'',here());fresh();scrollTo(0,0)}
function setApart(v){if(apart===v)return;apart=v;history.replaceState({...history.state,...now()},'',here());fresh()}
// Closing the screens rewinds the phone's Back history, then does whatever comes next.
let after=null;const leave=next=>{const d=pages.length;pages=[];showPage();if(d){after=next||null;history.go(-d)}else next?.()},home=()=>leave();
function drawTabs(){const p=pages[0],on=p?(p==='goals'||p==='menu'?p:null):!current()?'map':isMine(current())?'team':null;for(const b of $('tabs').querySelectorAll('[data-tab]'))b.dataset.tab===on?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')}
const tabs={map:()=>{if(team)allTeams();else scrollTo({top:0,behavior:'smooth'})},
  team:()=>{if(me?.team)return team===me.team.id?scrollTo({top:0,behavior:'smooth'}):openTeam(me.team.id);if(!me){go('signin');return say('Sign in to see your team.')}if(team)allTeams();setTimeout(()=>{$('noteam').scrollIntoView({block:'center'});$('tname').focus({preventScroll:true})},150)},
  goals:()=>{if(me)return go('goals');go('signin');say('Sign in to keep private goals.')},menu:()=>go('menu')};
$('tabs').onclick=e=>{const k=e.target.closest('button')?.dataset.tab;if(!k)return;if(pages.length===1&&pages[0]===k)return home();leave(tabs[k])};
addEventListener('popstate',e=>{const next=after;after=null;if(!e.state)return;const was=team+apart;({pages=[],team=null,apart=false}=e.state);if(was!==team+apart){fresh();scrollTo(0,0)}showPage(true);next?.()});
addEventListener('keydown',e=>{if(e.key==='Escape'){if(demo)endTour();else if(pages.length)home()}});
$('back').onclick=()=>history.back();$('shut').onclick=$('shade').onclick=home;
const app=navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
async function post(path,body){
  let r;try{r=await fetch(API+path,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify(body)})}catch{throw Error("You seem to be offline. Check your connection and try again.")}
  const t=await r.text();let d=null;try{d=t?JSON.parse(t):null}catch{}
  if(!r.ok){const e=Error(d?.code==='P0001'||d?.ok===false?d.message:"Something went wrong. Please try again.");if(d?.message==='SIGNED_OUT'||d?.out){e.out=true;e.message='Please sign in again.'}throw e}
  return d}
const rpc=(f,a={})=>post('/rest/v1/rpc/walk_'+f,a),mine=(f,a={})=>rpc(f,{p_session:session,...a});
const gone=()=>{session=null;me=null;goals=[];store.set('session',null);render()};
// runs one action at a time, then refreshes everything
let busy=false;
async function act(fn,done){if(busy)return;busy=true;document.body.setAttribute('aria-busy','true');
  try{await fn();await load();if(done)say(done)}catch(e){if(e.out)gone();say(e.message)}finally{busy=false;document.body.removeAttribute('aria-busy')}}
async function load(){const[b,m,gl]=await Promise.all([rpc('board'),session?mine('me').catch(e=>{if(e.out){session=null;store.set('session',null);return null}throw e}):null,session?mine('goals').catch(()=>null):null]);board=b;me=m;goals=m?gl||goals:[];render()}

const nice=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c).toLocaleDateString('en-CA',{weekday:'short',month:'short',day:'numeric'})};
// Donation links. The server checks them too; this keeps anything but a plain https address off the page.
const safe=u=>{try{const x=new URL(u);return x.protocol==='https:'&&!x.username&&!x.password?x:null}catch{return null}};
const gift=(u,who)=>{const x=safe(u);return x?`<a href="${esc(x.href)}" rel="noopener nofollow">Donate to ${esc(who)} at ${esc(x.hostname.replace(/^www\./,''))}</a>`:''};
// The walkthrough in tour.js shows pretend teams in place of the real ones. Nothing in it is saved.
let demo=null;const shownBoard=()=>demo?demo.board:board,shownMe=()=>demo?null:me;
// On your own team's page you see every walker. Everyone else sees only the walkers who agreed to be shown.
const first=s=>[...s.trim()][0]?.toUpperCase()||'',kms=x=>(x/PER).toFixed(1),many=(k,w)=>`${k} ${w}${k===1?'':'s'}`;
const colour=(b,id)=>hues[b.teams.map(t=>t.id).sort().indexOf(id)%hues.length];
const current=()=>demo?demo.board.teams.find(t=>t.id===demo.cur)||null:board?.teams.find(t=>t.id===team)||null,isMine=t=>!!t&&shownMe()?.team?.id===t.id,walkersOf=t=>isMine(t)?me.team.members:t.shown||[];
function drawMap(){
  const board=shownBoard(),cur=current(),mine=isMine(cur),split0=demo?!!demo.apart:apart,teams=board.teams.map(t=>({...t,k:t.id,color:colour(board,t.id),letter:first(t.name),...spot(t.steps)}));
  const one=cur&&teams.find(x=>x.id===cur.id),who=cur?walkersOf(cur):[],split=!!cur&&split0&&who.length>0;
  $('h1').textContent=cur?cur.name:'Walk to Princess Margaret';$('allb').hidden=!cur;$('views').hidden=!cur||!!demo;$('v-together').setAttribute('aria-pressed',!split0);$('v-apart').setAttribute('aria-pressed',split0);
  let list=teams;if(split){const names=who.map(m=>m.name).sort(),seen={};list=who.map(m=>{const i=names.indexOf(m.name)+(seen[m.name]=(seen[m.name]??-1)+1);return{...m,k:'w'+i,color:hues[i%hues.length],letter:first(m.name),...spot(m.steps)}}).sort((a,b)=>b.steps-a.steps)}
  const solo=cur&&!split?one:list.length<2?list[0]:null,T=one||solo,total=T?T.steps:teams.reduce((a,x)=>a+x.steps,0),far=solo?solo.here:Math.max(...list.map(x=>x.trips?END:x.here),0);
  if(solo||!list.length){const t=solo,here=t?t.here:0;$('done').innerHTML=t?.steps?trail(here,t.color):'';setFlames([t?{...t,km:here}:{k:'',color:'var(--fire)',letter:'',km:0,name:'Waiting for the first team',steps:0}])}
  else{$('done').innerHTML=[...list].sort((a,b)=>b.here-a.here).map(x=>x.steps?trail(x.here,x.color):'').join('');setFlames(list.map(x=>({...x,km:x.here})))}
  // One progress card: how far, how many steps, what's next.
  const single=!!T||!list.length,here=T?T.here:0,nx=stops.find(s=>s[2]>here);
  $('dist').textContent=single?here.toFixed(1):kms(total);$('of').textContent=single?`km of ${END}`:`km by ${teams.length} teams`;$('steps').textContent=`${n(total)} steps`;$('track').hidden=!single;$('fill').style.width=Math.min(100,here/END*100)+'%';
  $('next').innerHTML=!single?`<b>${esc(list[0].name)}</b> leads with ${kms(list[0].steps)} km.`:!T?'The first team sets out from Port Dalhousie.':T.home?`<b>${esc(T.name)} made it to Princess Margaret.</b> The next walk starts another trip.`:`Next stop: <b>${esc(nx[0])}</b>, ${(nx[2]-here).toFixed(1)} km away. That's about ${n((nx[2]-here)*PER)} steps.${T.trips?` Trips finished: ${T.trips}.`:''}`;
  if(cur&&split0)$('next').innerHTML=split?'Tap a flame to see whose it is and how far they\'ve walked.':`Nobody on ${esc(cur.name)} has chosen to be shown apart yet, so this is the whole team together.`;
  drawTeam(cur,mine,who);drawTabs();
  const g=cur&&one?gift(one.give,one.name):'';$('support').hidden=!g;if(g){$('support').href=safe(one.give).href;$('support').textContent=`Donate to ${one.name} at ${safe(one.give).hostname.replace(/^www\./,'')}`}
  document.querySelectorAll('.dot').forEach((c,i)=>c.setAttribute('fill',total&&far>=stops[i][2]?(solo?solo.color:'var(--ink)'):'var(--paper)'));
  $('stops').innerHTML=stops.map(s=>`<li class="${total&&far>=s[2]?'hit':''}"><i></i><div><b>${s[0]}</b><span>${s[1]}</span></div><div class="r"><b>${s[2]} km</b><span>${n(s[2]*PER)} steps</span></div></li>`).join('')}
const mini=(c,l)=>`<svg class="mini" viewBox="-15 -34 30 38" aria-hidden="true"><path d="M0 1C-10-1-12-11-7-18C-6-14-4-13-3-13C-5-21 0-27 4-31C3-24 11-20 11-10C11-3 6 1 0 1Z" fill="${c}"/><text x="0" y="-5">${esc(l)}</text></svg>`;
// Sharing opens the phone's own email or share screen, so nothing goes out until the person sends it.
const mail=(subject,body)=>`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g,'\r\n'))}`;
function viewNote(t,mine,apart){const so=`So far: ${n(t.steps)} steps, ${kms(t.steps)} km.`,us=mine?'us':'them';return{title:`${t.name} on the walk to Princess Margaret`,text:`${t.name} is walking from St. Catharines to Princess Margaret Cancer Centre on a map of Lake Ontario. ${so}\n\n${apart?`See how far each of ${us} has walked:`:`See ${us} together on the map:`}`,url:teamLink(t.id,apart)}}
function inviteNote(t){return{title:`Walk with ${t.name}`,text:`You're invited to join ${t.name} on a team step challenge, from St. Catharines to Princess Margaret Cancer Centre. Your steps move the team along the map.\n\nStart your own team instead: ${HOME}#start\n\nJoin ${t.name}:`,url:`${HOME}#join=${me.team.code}`}}
async function send(x){try{if(navigator.share)return await navigator.share(x)}catch(e){if(e.name==='AbortError')return}
  try{await navigator.clipboard.writeText(x.url);say('Link copied. Paste it into a message.')}catch{say(`Copy this link: ${x.url}`)}}
function drawTeam(t,mine,who){
  for(const x of['teambox','acts','ownbox'])$(x).hidden=true;$('visitor').hidden=!!t;$('sortl').hidden=shownBoard().teams.length<2;$('noteam').hidden=!me||!!me.team||!!t||!!demo;$('welcome').hidden=!!me||!!t||!!demo;if(!t||demo)return;
  const names=who.map(m=>m.name).sort(),ms=[...who].sort((a,b)=>b.steps-a.steps),top=Math.max(1,ms[0]?.steps||0),hid=t.walkers-ms.length,agreed=mine?who.filter(m=>m.shown).length:0;
  $('teambox').hidden=!mine&&!(apart&&ms.length);$('teamsum').textContent=many(t.walkers,'walker');const seen={};
  $('members').innerHTML=who.map(m=>({...m,i:names.indexOf(m.name)+(seen[m.name]=(seen[m.name]??-1)+1)})).sort((a,b)=>b.steps-a.steps).map(m=>`<li class="person">${mini(hues[m.i%hues.length],first(m.name))}<div><div class="row"><b>${esc(m.name)}${m.me?' (you)':''}</b><span>${kms(m.steps)} km</span></div><div class="bar"><div style="width:${m.steps/top*100}%"></div></div><small>${n(m.steps)} steps</small></div></li>`).join('');
  $('unseen').hidden=mine||hid<1;$('unseen').textContent=`${many(hid,'walker')} ${hid===1?"isn't":"aren't"} shown by name.`;if(!mine)$('syncline').hidden=true;
  $('acts').hidden=false;$('inviteb').hidden=!mine;$('apartbox').hidden=!mine&&!ms.length;
  $('sharep').textContent=!mine?'The link shows the walkers who agreed to be seen.':`Outside your team, people see only the walkers who agree. So far that's ${agreed} of ${who.length}.`;
  $('okl').hidden=!mine;$('okme').checked=!!me?.shown;for(const[id,ap]of[['mailv',false],['maila',true]]){const x=viewNote(t,mine,ap);$(id).href=mail(x.title,`${x.text}\n${x.url}`)}
  if(mine){const v=inviteNote(t);$('invitep').textContent=`They can join ${t.name}, or start a team of their own.`;$('maili').href=mail(v.title,`${v.text}\n${v.url}`)}
  $('ownbox').hidden=!!me?.team;$('ownp').textContent=`To join ${t.name}, ask them for an invitation. Or start a team of your own.`}
function render(){
  const inn=!!me,ask=!!pendingToken;
  $('confirm').hidden=!ask;$('out').hidden=ask;$('mainl').textContent=inn&&!ask?'Add walk':ask?'Finish':'Join';$('how').hidden=inn;drawMenu();
  if(inn)drawGoogle();
  if(shownBoard()){const board=shownBoard(),me=shownMe();drawMap();
    const avg=$('sort').value==='avg',v=t=>avg?(t.walkers?t.steps/t.walkers:0):t.steps,list=[...board.teams].sort((a,b)=>v(b)-v(a)||a.name.localeCompare(b.name)),top=Math.max(1,...list.map(v));
    const cards=list.length?list.map((t,i)=>`<li><button class="person" data-see="${esc(t.id)}">${mini(colour(board,t.id),first(t.name))}<div><div class="row"><b>${esc(t.name)}</b><span>${avg?`${n(v(t))} steps each`:`${kms(t.steps)} km`}</span></div><div class="bar"><div style="width:${v(t)/top*100}%"></div></div><small>${t.id===me?.team?.id?'Your team, ':''}${many(t.walkers,'walker')}, ${n(t.steps)} steps</small></div></button>${gift(t.give,t.name)}${me?.organizer?`<button class="plain" data-rm="${esc(t.id)}">Remove team</button>`:''}</li>`).join(''):'<li>No teams yet. Be the first to start one.</li>';document.querySelectorAll('.board').forEach(b=>b.innerHTML=cards)}
  drawGoals();
  if(!inn)return;
  $('whoami').textContent=`Signed in as ${me.email}`;if(document.activeElement!==$('mynew'))$('mynew').value=me.name;
  if(me.team){$('trename').hidden=!me.captain;if(document.activeElement!==$('tnew'))$('tnew').value=me.team.name;$('link').value=`${HOME}#join=${me.team.code}`}
  const walks=[...me.entries,...me.synced.map(x=>({...x,auto:true}))].sort((a,b)=>b.day.localeCompare(a.day)||!!b.auto-!!a.auto);
  $('list').innerHTML=walks.length?walks.slice(0,shown).map(e=>e.auto?`<li><div><b>${n(e.steps)} steps</b><small>${esc(nice(e.day))}</small></div><em>Google Health</em></li>`:`<li><div><b>${n(e.steps)} steps</b><small>${esc(nice(e.day))}</small></div><button data-e="${esc(e.id)}">Edit</button><button data-d="${esc(e.id)}">Delete</button></li>`).join(''):'<li>Your walks will be listed here.</li>';
  $('more').hidden=walks.length<=shown;
  $('tform').hidden=!me.captain;$('notcap').hidden=me.captain||!me.team;for(const[g,f,st,rm]of[[me.team?.give,'turl','tstate','trm']]){if(document.activeElement!==$(f)&&!$(f).dataset.typed)$(f).value=g?.url||'';$(st).textContent=!g?'':g.ok?'This link is live.':"Waiting for the organizer to check it. It isn't public yet.";$(rm).hidden=!g}
  $('check').hidden=!me.check?.length;$('pending').innerHTML=(me.check||[]).map(c=>`<li><b>${esc(c.who)}</b><br>${safe(c.url)?`<a href="${esc(safe(c.url).href)}" rel="noopener nofollow">${esc(c.url)}</a>`:esc(c.url)}<div class="btns"><button data-ok="${esc(c.id)}">Approve</button><button data-no="${esc(c.id)}" class="plain">Remove</button></div></li>`).join('')}
const clock=t=>new Date(t).toLocaleString('en-CA',{weekday:'short',hour:'numeric',minute:'2-digit',hour12:true}).replace(/\.$/,'');
function drawMenu(){const g=me?.google,c=me?.check?.length,L=me?[['walks','My walks',`${n(me.steps)} steps`],['sync','Automatic steps',!g?'Not connected':g.problem==='reconnect'?'Needs reconnecting':'On',g?.problem==='reconnect'],['team','Team settings',me.team?.name||''],['gives','Team donation link',c?`${c} to check`:'',c]]:[['signin','Sign in or join']];
  L.push(['stops','Stops along the lake'],['give','Give to the campaign'],['how','How it works']);if(me)L.push(['account','My account',me.name]);L.push(['about','About and privacy']);
  $('items').innerHTML=L.filter(x=>x[0]!=='team'||me.team).map(([k,l,note='',hot])=>`<button data-go="${k}">${l}<span${hot?' class="hot"':''}>${esc(note)}</span></button>`).join('');$('dot').hidden=!L.some(x=>x[3])}
function drawGoogle(){const g=me.google;$('gbox').hidden=!gopen&&!g;$('gwait').hidden=gopen||!!g;$('ghome').hidden=!app||!!g;
  $('syncline').hidden=!gopen&&!g;$('syncline').textContent=!g?'Add my steps automatically':g.problem==='reconnect'?'Google needs you to connect again':g.synced_at?`Steps updated ${clock(g.synced_at)}`:'Waiting for your first steps';const again=g?.problem==='reconnect';
  $('gon').hidden=!!g&&!again;$('gon').textContent=again?'Connect again':'Connect Google Health';$('gsync').hidden=!g||again;$('goff').hidden=!g;$('ghelp').hidden=!!g&&!again;
  $('gtext').textContent=!g?'Connect the free Google Health app and your daily steps are added for you, several times a day. We read only your daily step totals, to move your team on the map. Your teammates see your total.':again?'Google needs you to connect again before more steps can be added. The steps already counted are safe.':g.synced_at?`Connected. Last updated ${clock(g.synced_at)}.${g.problem?' The latest update didn\'t go through, and we\'ll keep trying.':''}`:'Connected. Waiting for your first steps.'}
const goog=async(action,more={})=>{const r=await post('/functions/v1/walk-google',{action,session,...more});if(!r.ok)throw Error(r.message);return r};
function mode(id){edit=id;$('save').textContent=id?'Save change':'Add walk';$('cancel').hidden=!id;if(!id){$('amount').value='';$('date').value=''}}

$('signin').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const b=e.submitter||$('signin').querySelector('button');b.disabled=true;say('Sending your link…');
  try{const r=await post('/functions/v1/walk-signin',{email:$('email').value,name:$('nm').value,join:joinCode});
    say(r.ok?`Check ${$('email').value.trim()} for your sign-in link. It works for one hour. Look in junk if you don't see it.`:r.message)}catch(x){say(x.message)}
  b.disabled=false;busy=false};
$('finish').onclick=()=>act(async()=>{const t=pendingToken;pendingToken=null;
  try{session=(await rpc('redeem',{p_token:t})).session}catch(e){render();throw e}store.set('session',session);
  if(joinCode){const c=joinCode,m=await mine('me');if(!m.team)await mine('team_join',{p_code:c});else if(m.team.code!==c){await load();home();return offer(c)}joinCode=null;store.set('join',null)}home()},"You're signed in.");
async function offer(c){const t=await rpc('team_info',{p_code:c});joinCode=null;store.set('join',null);if(!t||t.name===me?.team?.name)return;
  say(`Switch from ${me.team.name} to ${t.name}? Your steps move with you.`,['Switch team',()=>act(()=>mine('team_join',{p_code:c}),`You're on ${t.name} now.`)],['Stay',()=>say('')])}
$('create').onsubmit=e=>{e.preventDefault();act(async()=>{await mine('team_create',{p_name:$('tname').value});$('tname').value=''},'Your team is ready. Invite people from this page.').then(()=>{if(me?.team)openTeam(me.team.id)})};
$('join').onsubmit=e=>{e.preventDefault();act(()=>mine('team_join',{p_code:$('code').value.trim().replace(/^.*join=/,'')}),"You're on the team.")};
$('log').onsubmit=e=>{e.preventDefault();const v=Number($('amount').value.replace(/[,\s]/g,'')),s=Math.round($('unit').value==='km'?v*PER:v);
  if(!(s>=1&&s<=100000))return say('Enter between 1 and 100,000 steps (about 76 km).');store.set('unit',$('unit').value);
  act(async()=>{await mine('log',{p_steps:s,p_day:$('date').value||null,p_id:edit});mode(null);home()},`Saved ${n(s)} steps.`)};
$('cancel').onclick=()=>{mode(null);history.back()};
$('list').onclick=e=>{const b=e.target.closest('button');if(!b)return;const r=me.entries.find(x=>x.id===(b.dataset.e||b.dataset.d));if(!r)return;
  if(b.dataset.e){mode(r.id);$('unit').value='steps';$('amount').value=r.steps;$('date').value=r.day;return go('add')}
  act(async()=>{await mine('delete_entry',{p_id:r.id});if(edit===r.id)mode(null)}).then(()=>{if(me&&!me.entries.some(x=>x.id===r.id)){say(`Deleted ${n(r.steps)} steps.`,['Undo',()=>act(()=>mine('log',{p_steps:r.steps,p_day:r.day}),'Walk restored.')])}})};
$('more').onclick=()=>{shown+=20;render()};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('link').value);$('copy').textContent='Copied';setTimeout(()=>$('copy').textContent='Copy invite link',2000)}catch{$('link').focus();$('link').select()}};
const sure=(t,l,f,d)=>{say(t,[l,()=>act(f,d)],['Cancel',()=>say('')])};
$('leave').onclick=()=>sure(`Leave ${me.team.name}? Your steps go with you, and a team with nobody left is removed.`,'Leave team',async()=>{await mine('team_leave');home()},"You've left the team.");
for(const b of document.querySelectorAll('.board'))b.onclick=e=>{const see=e.target.closest('[data-see]');if(see)return demo?0:openTeam(see.dataset.see);const id=e.target.dataset.rm,t=id&&board.teams.find(x=>x.id===id);if(t)sure(`Remove ${t.name}? Its walkers keep their accounts and steps.`,'Remove team',()=>mine('organizer_remove_team',{p_team:id}),'Team removed.')};
$('gon').onclick=async()=>{if(busy)return;busy=true;$('gon').disabled=true;try{location.href=(await goog('start')).url}catch(e){if(e.out)gone();say(e.message)}finally{busy=false;$('gon').disabled=false}};
$('gsync').onclick=()=>{let m='';act(async()=>{m=(await goog('sync')).message}).then(()=>{if(m)say(m)})};
$('goff').onclick=()=>{const go=wipe=>act(()=>goog('remove',{wipe}),wipe?'Disconnected, and the synced steps are deleted.':'Disconnected. Your counted steps stay.');say('Disconnect Google Health?',['Keep my steps',()=>go(false)],['Delete synced steps',()=>go(true)],['Cancel',()=>say('')])};
$('signout').onclick=()=>act(async()=>{await rpc('signout',{p_session:session});session=null;store.set('session',null);home()},"You're signed out.");
$('wipe').onclick=()=>sure('Delete your account, walks and goals? This can\'t be undone.','Delete everything',async()=>{if(me?.google)await goog('remove',{wipe:true}).catch(()=>{});await mine('account_delete');session=null;store.set('session',null);home()},'Your account, walks and goals are deleted.');
for(const[form,f,rm,team]of[['tform','turl','trm',true]]){
  $(f).oninput=()=>{$(f).dataset.typed=1};
  $(form).onsubmit=e=>{e.preventDefault();const url=$(f).value.trim();if(!safe(url))return say('Use the full address of the donation page, starting with https://.');let r;act(async()=>{r=await mine('give_set',{p_team:team,p_url:url});delete $(f).dataset.typed}).then(()=>{if(r)say(r.ok?'Your team\'s donation link is live.':'Saved. The organizer will check the link before it shows publicly.')})};
  $(rm).onclick=()=>act(async()=>{await mine('give_set',{p_team:team,p_url:''});delete $(f).dataset.typed},'Donation link removed.')}
$('pending').onclick=e=>{const d=e.target.dataset,c=me.check.find(x=>x.id===(d.ok||d.no));if(c)act(()=>mine('organizer_link',{p_id:c.id,p_url:c.url,p_ok:!!d.ok}),d.ok?'Link approved. It\'s public now.':'Link removed.')};
$('items').onclick=e=>{const k=e.target.closest('button')?.dataset.go;if(k==='how')leave(startTour);else if(k)go(k)};
$('main').onclick=()=>leave(()=>{if(me&&!pendingToken){mode(null);go('add')}else go('signin')});$('syncline').onclick=()=>go('sync');
$('rename').onsubmit=e=>{e.preventDefault();const v=$('mynew').value;$('mynew').blur();act(()=>mine('rename',{p_name:v}),'Your name is saved.')};
$('trename').onsubmit=e=>{e.preventDefault();const v=$('tnew').value;$('tnew').blur();act(()=>mine('team_rename',{p_name:v}),'Your team has a new name.')};
$('pasted').onsubmit=e=>{e.preventDefault();const q=new URLSearchParams(($('paste').value.split('#')[1]||'').trim());if(!q.get('t'))return say('That isn\'t a sign-in link. Copy the whole link from the email.');$('paste').value='';if(q.get('join')){joinCode=q.get('join').toLowerCase();store.set('join',joinCode)}pendingToken=q.get('t');render()};
$('how').onclick=$('how2').onclick=()=>startTour();$('joinb').onclick=()=>go('signin');$('shareb').onclick=()=>go('share');$('inviteb').onclick=()=>go('invite');
$('allb').onclick=allTeams;$('v-together').onclick=()=>setApart(false);$('v-apart').onclick=()=>setApart(true);
for(const[id,ap]of[['sendv',false],['senda',true]])$(id).onclick=()=>{const t=current();if(t)send(viewNote(t,isMine(t),ap))};$('sendi').onclick=()=>{const t=current();if(isMine(t))send(inviteNote(t))};
$('okme').onchange=()=>{const on=$('okme').checked;act(()=>mine('show_me',{p_on:on}),on?'Anyone can now see your name and steps in the apart view.':'Only your team can see your name and steps now.').then(render)};
const ownTeam=()=>{joinCode=null;store.set('join',null);$('own').hidden=true;if(me?.team)return say(`You're on ${me.team.name}. To start a new team, leave it first under More, Team settings.`);if(me){if(team)allTeams();return setTimeout(()=>{$('noteam').scrollIntoView();$('tname').focus()},150)}
  $('invite').textContent='Sign in first, then name your team and invite people.';$('invite').hidden=false;go('signin')};
$('ownb').onclick=$('own').onclick=ownTeam;
$('sort').onchange=render;
$('unit').value=store.get('unit')||'steps';

async function readHash(){const h=new URLSearchParams(location.hash.slice(1));pages=[];showPage();team=h.get('team');apart=!!team&&h.has('apart');history.replaceState(now(),'',here());fresh();if(!h.has('t')&&!h.has('join'))return h.has('start');
  if(h.get('join')){joinCode=h.get('join').toLowerCase();store.set('join',joinCode)}pendingToken=h.get('t')}
async function backFromGoogle(){const q=new URLSearchParams(location.search);if(!q.has('state'))return;history.replaceState(now(),'',HOME);
  if(q.has('error'))return say('Google Health wasn\'t connected. You can try again any time.');if(!session)return say('Please sign in on this device, then connect Google Health again.');
  say('Finishing the connection with Google…');let m='';await act(async()=>{m=(await goog('finish',{code:q.get('code'),state:q.get('state')})).message});if(m)say(m)}
async function start(){const own=await readHash();try{await load()}catch(e){say(e.message);render()}
  if(current())fly();
  if(team&&board&&!current()){allTeams();say("That team isn't here anymore.")}
  post('/functions/v1/walk-google',{action:'check'}).then(r=>{gopen=!!r?.ok;$('gtease').hidden=!gopen;if(me)drawGoogle()}).catch(()=>{});
  await backFromGoogle();
  if(pendingToken)return go('signin');if(own)return ownTeam();
  if(joinCode&&me){if(me.team)await offer(joinCode).catch(()=>{});else{const c=joinCode;joinCode=null;store.set('join',null);act(()=>mine('team_join',{p_code:c}),"You're on the team.")}}
  else if(joinCode){const t=await rpc('team_info',{p_code:joinCode}).catch(()=>null);if(t){$('invite').textContent=`You've been invited to ${t.name}. Sign in and you'll be added to the team.`;$('invite').hidden=$('own').hidden=false;go('signin')}}
  if(!me)post('/functions/v1/walk-signin',{check:true}).then(r=>{if(r?.closed)say(r.message)}).catch(()=>{})}
addEventListener('hashchange',()=>{if(!history.state)start()}); // a link opened in this tab, not Back or Forward
setInterval(()=>{if(!document.hidden&&!busy&&!pendingToken)load().catch(()=>{})},60000);
start();
