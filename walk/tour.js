// The walkthrough. It plays on the real map with pretend walkers, and saves nothing.
const still=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
let tick=0;const rest=()=>{clearInterval(tick);tick=0};
const crew=(id,name,steps,walkers=3,shown=[])=>({id,name,steps,walkers,shown,give:null});
// Walks every team or walker in `to` up to its total, a stride at a time.
function stride(from,to,draw,secs=3){rest();const N=still()?1:Math.round(secs*4);let k=0;const step=()=>{k++;draw(from.map((a,i)=>Math.round(a+(to[i]-a)*k/N)));if(k>=N)rest()};if(N===1)return step();tick=setInterval(step,250)}
const play=(board,cur,apart)=>{demo.board={teams:board};demo.cur=cur;demo.apart=apart;render()};
const bigNum=(s,t='your team')=>`<p class="tnum"><b>${(s/PER).toFixed(1)} km</b><span>${n(s)} steps, ${t}</span></p>`;
const scenes=[
  ['Every step moves you','Count the steps you already take. Your flame follows a real 126 km route around Lake Ontario to Princess Margaret.',()=>{play([crew('a','You',0,1)],'a');$('tv').innerHTML=bigNum(0,'you');stride([0],[17000],([a])=>{play([crew('a','You',a,1)],'a');$('tv').innerHTML=bigNum(a,'you')})}],
  ['Walk as a team','Invite friends and everyone\'s steps add up. See the team as one flame, or apart, with a flame for each walker.',()=>{const W=['You','Priya','Sam'];stride([17000,0,0],[24000,61000,38000],v=>{play([crew('a','Courage',v.reduce((x,y)=>x+y),3,W.map((name,i)=>({name,steps:v[i]})))],'a',true);$('tv').innerHTML=bigNum(v.reduce((x,y)=>x+y))})}],
  ['Keep each other going','Other teams walk the same road. Share your map by email or text, and see who reaches the next stop first.',()=>{const T=[['a','Courage'],['b','Harbour Hikers'],['c','Night Shift']];stride([60000,52000,30000],[118000,126000,79000],v=>{const t=T.map(([id,nm],i)=>crew(id,nm,v[i]));play(t,null);$('tv').innerHTML='<ol class="tlist">'+[...t].sort((a,b)=>b.steps-a.steps).map(x=>`<li>${mini(colour(demo.board,x.id),first(x.name))}<b>${x.name}</b><span>${kms(x.steps)} km</span></li>`).join('')+'</ol>'})}],
  ['Keep a goal of your own','A dry month, 12 workouts, whatever you choose. Only you see it. Miss a day and the finish moves back one day, and your good days still count.',()=>{play([crew('a','Courage',118000)],'a');const M=[1,1,1,1,0,1,1,1,1,1,1,1,1];stride([0],[13],([k])=>{const miss=k>4;$('tv').innerHTML='<div class="cal tcal">'+Array.from({length:14},(_,i)=>{const on=i<k,end=i===(miss?13:12);return`<span class="${on?M[i]?'met':'miss':end?'end':''}">${on?M[i]?'✓':'×':end?'★':i+1}</span>`}).join('')+'</div>'},3.25)}],
  ['Then you get there','All it takes is showing up most days. Ready to start making way?',()=>stride([118000],[END*PER],([a])=>{play([crew('a','Courage',a)],'a');$('tv').innerHTML=bigNum(a)},2.5)]];
function scene(i){rest();demo.i=i;const[t,p,run]=scenes[i],last=i===scenes.length-1;halt();loose(false);shut();move(1,0,0);
  $('tt').textContent=t;$('tp').textContent=p;$('tv').innerHTML='';$('tdots').innerHTML=scenes.map((_,k)=>`<i class="${k===i?'on':''}"></i>`).join('');
  $('tb').hidden=!i;$('tx').textContent=last?'Look around':'Skip';$('tx').hidden=last&&!!me;$('tn').textContent=last?me?'Done':'Join in':'Next';run();$('tt').focus({preventScroll:true})}
function startTour(){demo={board:{teams:[]},i:0};say('');scrollTo(0,0);$('tour').hidden=false;document.body.classList.add('touring');$('home').inert=$('tabs').inert=true;scene(0)}
function endTour(){rest();demo=null;$('tour').hidden=true;document.body.classList.remove('touring');$('home').inert=$('tabs').inert=false;fresh()}
$('tx').onclick=endTour;$('tb').onclick=()=>scene(demo.i-1);$('tn').onclick=()=>{if(demo.i<scenes.length-1)return scene(demo.i+1);endTour();if(!me)go('signin')};
