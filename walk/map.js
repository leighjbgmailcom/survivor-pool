// Map of the route, and the distances between stops.
const $=i=>document.getElementById(i),PER=1312,esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),n=x=>Math.round(x).toLocaleString('en-CA');
const stops=[['Port Dalhousie','St. Catharines',0],['Charles Daley Park','Lincoln',7],['Grimsby Pumphouse','Grimsby',27],['Confederation Park','Hamilton',45],['Spencer Smith Park','Burlington',56],['Oakville Museum','Oakville',77],['Mississauga waterfront','Mississauga',97],['Harbourfront Centre','Toronto',123],['Princess Margaret Cancer Centre','610 University Avenue, Toronto',126]];
const END=126,K=525,P=(a,b)=>[(a+80)*.7266*K+8,(43.737-b)*K],path=a=>a.map((p,i)=>(i?'L':'M')+P(...p).map(v=>v.toFixed(1)).join(' ')).join('');
// shoreline, simplified, then each leg of the route as points between two stops
const lake=[[-79,43.262],[-79.07,43.262],[-79.14,43.25],[-79.2,43.236],[-79.222,43.243],[-79.235,43.222],[-79.265,43.21],[-79.31,43.196],[-79.375,43.19],[-79.45,43.195],[-79.56,43.209],[-79.625,43.228],[-79.71,43.243],[-79.752,43.257],[-79.787,43.287],[-79.789,43.318],[-79.75,43.35],[-79.7,43.392],[-79.658,43.437],[-79.606,43.512],[-79.577,43.546],[-79.537,43.581],[-79.48,43.609],[-79.463,43.631],[-79.415,43.628],[-79.38,43.635],[-79.344,43.634],[-79.31,43.658],[-79.235,43.705],[-79.17,43.755],[-79,43.84]];
const harbour=[[-79.805,43.302],[-79.835,43.31],[-79.885,43.284],[-79.855,43.272],[-79.806,43.281]];
const legs=[[[-79.268,43.2],[-79.31,43.184],[-79.357,43.178]],[[-79.357,43.178],[-79.45,43.184],[-79.56,43.198]],[[-79.56,43.198],[-79.635,43.217],[-79.752,43.246]],[[-79.752,43.246],[-79.796,43.285],[-79.799,43.322]],[[-79.799,43.322],[-79.712,43.395],[-79.668,43.441]],[[-79.668,43.441],[-79.617,43.514],[-79.587,43.551]],[[-79.587,43.551],[-79.543,43.59],[-79.489,43.616],[-79.471,43.639],[-79.415,43.637],[-79.382,43.643]],[[-79.382,43.643],[-79.3905,43.66]]];
const isles=[[-79.402,43.628],[-79.385,43.615],[-79.362,43.613],[-79.35,43.624],[-79.366,43.626],[-79.384,43.629]];
// Curves through the same points, so the shore and the road bend the way they do on a chart.
const curve=(a,closed)=>{const m=a.length,g=i=>closed?a[(i+m)%m]:a[Math.max(0,Math.min(m-1,i))],o=[];for(let i=0;i<(closed?m:m-1);i++){const[p,q,r,s]=[g(i-1),g(i),g(i+1),g(i+2)];for(let t=0;t<1;t+=.125)o.push([0,1].map(k=>.5*(2*q[k]+(r[k]-p[k])*t+(2*p[k]-5*q[k]+4*r[k]-s[k])*t*t+(3*q[k]-p[k]-3*r[k]+s[k])*t*t*t)))}if(!closed)o.push(a[m-1]);return o};
const shore=curve(lake),bay=curve(harbour,true),isle=curve(isles,true);
{const road=curve([...legs.map(l=>l.slice(0,-1)).flat(),legs[7][1]]);let i=0;legs.forEach((l,k)=>{const c=(l.length-1)*8;legs[k]=road.slice(i,i+c+1);i+=c})}
const labels=[[-18,24,'start','St. Catharines'],[0,-20,'middle','Lincoln','w'],[0,20,'middle','Grimsby'],[-4,20,'middle','Hamilton'],[-10,-4,'end','Burlington'],[-10,0,'end','Oakville'],[-10,0,'end','Mississauga'],[14,26,'start','Harbourfront','w'],[-10,-4,'end','Princess Margaret']];
const at=km=>{ // route drawn so far, and where the flame stands
  let i=0;while(i<legs.length-1&&km>=stops[i+1][2])i++;
  const pts=legs.slice(0,i).flat(),L=legs[i],d=L.slice(1).map((p,j)=>{const a=P(...L[j]),b=P(...p);return Math.hypot(a[0]-b[0],a[1]-b[1])});
  let t=Math.min(1,(km-stops[i][2])/(stops[i+1][2]-stops[i][2]))*d.reduce((a,b)=>a+b,0),j=0;
  pts.push(L[0]);while(j<d.length-1&&t>d[j]){t-=d[j++];pts.push(L[j])}
  const f=Math.min(1,t/d[j]),p=[L[j][0]+(L[j+1][0]-L[j][0])*f,L[j][1]+(L[j+1][1]-L[j][1])*f];pts.push(p);return{pts,p}};
const pos=i=>P(...(i<legs.length?legs[i][0]:legs[7][1]));
const svg=$('map'),W=374,H=322,ZMAX=24;
svg.innerHTML=`<defs><linearGradient id="water" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#6c78bb"/><stop offset=".55" stop-color="#4a7fbd"/><stop offset="1" stop-color="#3a8dc4"/></linearGradient><clipPath id="wet"><path d="${path(shore)}Z"/></clipPath></defs><g id="geo"><path d="${path(shore)}Z" fill="url(#water)"/><g clip-path="url(#wet)">${[54,34,16].map(w=>`<path class="deep" style="--w:${w}px" d="${path(shore)}"/>`).join('')}</g><path d="${path(bay)}Z" fill="#5f79bb"/><path d="${path(isle)}Z" fill="var(--land)"/><path class="rd" d="${path(legs.flat())}"/><g id="done"></g></g><g id="ticks"></g>`+stops.map((s,i)=>{const l=labels[i];return`<g class="pin" data-i="${i}"><circle class="dot" r="4.5" fill="var(--paper)" stroke="var(--ink)" stroke-width="2"/><text class="${l[4]||''}" x="${l[0]}" y="${l[1]}" text-anchor="${l[2]}">${l[3]}</text></g>`}).join('')+`<text id="lk" class="w" text-anchor="middle" >Lake Ontario</text><g id="flames"></g><g id="tags"></g>`;
const hues=['#c4512f','#6d3f95','#1f6aa5','#a8447c','#8a6100','#2c7a6b','#4b55a0','#7d3030','#4a5568','#a34d12'];
const spot=steps=>{const km=steps/PER,trips=Math.floor(km/END),on=km-trips*END,home=trips>0&&on<.05;return{trips,home,here:home?END:on}};
// Map position: a point p on the map shows at p*z+(x,y). Flames and labels keep their size at every zoom.
const cam={z:1,x:0,y:0},flames=new Map,show=p=>[p[0]*cam.z+cam.x,p[1]*cam.z+cam.y];
function setFlames(list){ // list: {k,color,letter,km,name,steps}, leader first
  const keep=new Set;
  for(const f of list){keep.add(f.k);let o=flames.get(f.k);
    if(!o){const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.setAttribute('class','fl');g.innerHTML='<path d="M0 1C-10-1-12-11-7-18C-6-14-4-13-3-13C-5-21 0-27 4-31C3-24 11-20 11-10C11-3 6 1 0 1Z" stroke="#fff" stroke-width="2"/><path d="M1-2C-4-3-4-9 1-14C1-10 6-9 5-5C5-3 3-2 1-2Z" fill="#ffd95e"/><text x="0" y="-5"></text>';flames.set(f.k,o={g})}
    const[body,core,txt]=o.g.children;body.setAttribute('fill',f.color);core.style.display=f.letter?'none':'';txt.textContent=f.letter;
    o.p=P(...at(f.km).p);o.f=f;$('flames').prepend(o.g)}
  for(const[k,o]of flames)if(!keep.has(k)){o.g.remove();flames.delete(k)}
  svg.classList.remove('live');paint(true)}
let opened=null;const wide=new Map,ruler=(t,c)=>{const k=c+t;if(!wide.has(k)){const e=document.createElementNS('http://www.w3.org/2000/svg','text');e.setAttribute('class',c);e.textContent=t;$('tags').append(e);const w=e.getComputedTextLength();e.remove();if(!w)return t.length*6.5;wide.set(k,w)}return wide.get(k)};
function paint(fresh){
  const{z,x,y}=cam;svg.style.setProperty('--z',z);$('geo').setAttribute('transform',`translate(${x} ${y}) scale(${z})`);
  svg.classList.toggle('in',z>1);svg.classList.toggle('near',z>2);$('zall').hidden=z===1;$('zout').disabled=z===1;$('zin').disabled=z>=ZMAX;
  document.querySelectorAll('.pin').forEach((g,i)=>{const[u,v]=show(pos(i));g.setAttribute('transform',`translate(${u} ${v})`);const l=labels[i],low=l[1]<0&&l[2]==='middle'&&[...flames.values()].some(o=>{const f=show(o.p);return Math.abs(f[0]-u)<46&&Math.abs(f[1]-v)<34});g.lastChild.setAttribute('y',low?22:l[1]);g.lastChild.classList.toggle('w',!low&&l[4]==='w')});
  const[a,b]=show([268,185]);$('lk').setAttribute('x',a);$('lk').setAttribute('y',b);
  // kilometre marks appear as there is room for them
  const gap=z>=7?1:z>=2.5?5:0,T=[];if(gap)for(let k=gap;k<END;k+=gap){const[u,v]=show(P(...at(k).p));if(u>0&&u<W&&v>0&&v<H&&!stops.some((s,i)=>{const q=show(pos(i));return Math.hypot(q[0]-u,q[1]-v)<40}))T.push(`<circle cx="${u}" cy="${v}" r="2.5" fill="var(--ink)"/><text x="${u}" y="${v+14}" text-anchor="middle">${k} km</text>`)}
  $('ticks').innerHTML=T.join('');
  const box=[],out=[],wires=[],spots=[...flames.values()].map(o=>show(o.p));
  for(const o of flames.values()){const[u,v]=show(o.p);o.at=[u,v];o.g.style.transform=`translate(${u}px,${v}px)`;
    if(o.f.k!==opened||u<-4||u>W+4||v<0||v>H+20)continue;if($('flames').lastChild!==o.g)$('flames').append(o.g);
    const nm=o.f.name,st=`${n(o.f.steps)} steps, ${(o.f.steps/PER).toFixed(1)} km`,w=Math.max(ruler(nm,''),ruler(st,'s'))+14,h=38,c=[[u+14,v-32],[u-14-w,v-32],[u-w/2,v-36-h],[u-w/2,v+8]];
    for(const d of[38,76,114])c.push([u+20,v-32-d],[u-20-w,v-32-d],[u+20,v-32+d],[u-20-w,v-32+d]);
    const fits=c.filter(([l,t])=>l>=2&&t>=2&&l+w<=W-2&&t+h<=H-2&&box.every(e=>l>e[0]+e[2]+3||l+w+3<e[0]||t>e[1]+e[3]+3||t+h+3<e[1]));
    const q=fits.find(([l,t])=>spots.every(([a,b])=>a+12<l||a-12>l+w||b<t||b-32>t+h))||fits[0];if(!q)continue;const[l,t]=q;box.push([l,t,w,h]);
    wires.push(`<line x1="${u}" y1="${v-12}" x2="${Math.max(l,Math.min(u,l+w))}" y2="${Math.max(t,Math.min(v-12,t+h))}" stroke="${o.f.color}" stroke-width="2"/>`);
    out.push(`<rect x="${l}" y="${t}" width="${w}" height="${h}" rx="9" stroke="${o.f.color}"/><text x="${l+7}" y="${t+16}">${esc(nm)}</text><text class="s" x="${l+7}" y="${t+30}">${st}</text>`)}
  $('tags').innerHTML=wires.join('')+out.join('');if(fresh){$('tags').classList.remove('fresh');void svg.getBoundingClientRect();$('tags').classList.add('fresh')}}
let due=0;
// Tapping a flame opens its details. Where flames overlap, each further tap shows the next one, then closes.
let pile=[],spot0=[0,0];const shut=()=>{opened=null;pile=[]};
function move(z,x,y){cam.z=Math.max(1,Math.min(ZMAX,z));if(cam.z<1.02)cam.z=1;cam.x=Math.min(0,Math.max(W*(1-cam.z),x));cam.y=Math.min(0,Math.max(H*(1-cam.z),y));svg.classList.add('live');if(!due)due=requestAnimationFrame(()=>{due=0;paint()})}
const zoomAt=(f,u,v)=>{const z=Math.max(1,Math.min(ZMAX,cam.z*f)),q=z/cam.z;move(z,u-(u-cam.x)*q,v-(v-cam.y)*q)};
const centre=(p,z)=>move(z,W/2-p[0]*z,H*.6-p[1]*z);
// Glides from the whole map to the flames, keeping the stops just before and after them in sight.
// Until the person takes hold of the map, one finger still scrolls the page past it.
let flight=0;const halt=()=>{clearTimeout(flight);cancelAnimationFrame(flight);flight=0},loose=on=>svg.classList.toggle('auto',on);
function fly(){halt();move(1,0,0);const F=[...flames.values()];if(!F.length)return;
  const ks=F.map(o=>o.f.km),lo=Math.min(...ks),hi=Math.max(...ks),a=stops.filter(s=>s[2]<=lo).pop(),b=stops.find(s=>s[2]>hi)||stops[stops.length-1],pts=[...F.map(o=>o.p),P(...at(a[2]).p),P(...at(b[2]).p)];
  const X=pts.map(p=>p[0]),Y=pts.map(p=>p[1]),x0=Math.min(...X),x1=Math.max(...X),y0=Math.min(...Y),y1=Math.max(...Y),z=Math.min(8,(W-175)/Math.max(1,x1-x0),(H-130)/Math.max(1,y1-y0));if(z<1.2)return;
  const ex=Math.min(0,Math.max(W*(1-z),W/2-(x0+x1)/2*z)),ey=Math.min(0,Math.max(H*(1-z),H*.62-(y0+y1)/2*z)),to=t=>{const s=Math.pow(z,t),q=(s-1)/(z-1);move(s,ex*q,ey*q)};loose(true);
  if(matchMedia('(prefers-reduced-motion:reduce)').matches)return to(1);
  flight=setTimeout(()=>{let t0=0;const step=t=>{t0||=t;const u=Math.min(1,(t-t0)/1800);to(u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2);flight=u<1?requestAnimationFrame(step):0};flight=requestAnimationFrame(step)},900)}
// zoom buttons aim at the walkers, so the first tap goes somewhere useful
const aim=f=>{halt();loose(false);const o=flames.get(opened)||[...flames.values()].find(o=>o.at[0]>0&&o.at[0]<W&&o.at[1]>0&&o.at[1]<H);if(f>1&&cam.z===1&&o)centre(o.p,f);else zoomAt(f,W/2,H/2)};
$('zin').onclick=()=>aim(2);$('zout').onclick=()=>aim(.5);$('zall').onclick=()=>{halt();loose(false);move(1,0,0);$('zin').focus({preventScroll:true})};
const where=e=>{const b=svg.getBoundingClientRect();return[(e.clientX-b.left)/b.width*W,(e.clientY-b.top)/b.height*H]};
const fingers=new Map;let drag=null,lastTap=0;
const grip=()=>{const a=[...fingers.values()];return a.length>1?{u:(a[0][0]+a[1][0])/2,v:(a[0][1]+a[1][1])/2,d:Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1])||1}:{u:a[0][0],v:a[0][1],d:0}};
const hold=()=>{const g=grip();drag={...g,cam:{...cam},moved:drag?.moved||fingers.size>1}};
svg.onpointerdown=e=>{if(e.button)return;halt();if(!fingers.size)drag=null;fingers.set(e.pointerId,where(e));if(fingers.size<3)hold();try{svg.setPointerCapture(e.pointerId)}catch{}};
svg.onpointermove=e=>{if(!fingers.has(e.pointerId)||!drag)return;fingers.set(e.pointerId,where(e));if(fingers.size>2)return;const g=grip(),c=drag.cam;
  if(!drag.moved&&(Math.hypot(g.u-drag.u,g.v-drag.v)<6||(e.pointerType==='touch'&&svg.classList.contains('auto')&&Math.abs(g.v-drag.v)>Math.abs(g.u-drag.u))))return;drag.moved=true;loose(false);
  const z=Math.max(1,Math.min(ZMAX,c.z*(drag.d&&g.d?g.d/drag.d:1))),q=z/c.z;if(z===1&&cam.z===1)return;move(z,g.u-(drag.u-c.x)*q,g.v-(drag.v-c.y)*q)};
const lift=(e,tap)=>{if(!fingers.delete(e.pointerId))return;if(fingers.size)return hold();const was=drag;drag=null;if(!tap||was?.moved)return;
  const[u,v]=where(e),near=[...flames.values()].filter(o=>Math.hypot(o.at[0]-u,o.at[1]-14-v)<20);
  if(near.length){lastTap=0;const again=opened!==null&&pile.includes(opened)&&Math.hypot(u-spot0[0],v-spot0[1])<12;
    if(again)opened=pile[pile.indexOf(opened)+1]??null;else{pile=near.sort((a,b)=>Math.hypot(a.at[0]-u,a.at[1]-14-v)-Math.hypot(b.at[0]-u,b.at[1]-14-v)).map(o=>o.f.k);opened=pile[0];spot0=[u,v]}return paint()}
  if(opened!==null){shut();paint()}
  if(Date.now()-lastTap<350){lastTap=0;loose(false);zoomAt(2,u,v)}else lastTap=Date.now()};
svg.onpointerup=e=>lift(e,true);svg.onpointercancel=e=>lift(e,false);
svg.addEventListener('touchmove',e=>{if(e.touches.length>1||(cam.z>1&&!svg.classList.contains('auto')))e.cancelable&&e.preventDefault()},{passive:false});
svg.addEventListener('gesturestart',e=>e.preventDefault());
svg.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();halt();loose(false);zoomAt(Math.exp(-e.deltaY*.01),...where(e))},{passive:false});
svg.onkeydown=e=>{const d={ArrowLeft:[50,0],ArrowRight:[-50,0],ArrowUp:[0,50],ArrowDown:[0,-50]}[e.key];if(e.key==='+'||e.key==='=')aim(2);else if(e.key==='-')aim(.5);else if(d&&cam.z>1)halt(),move(cam.z,cam.x+d[0],cam.y+d[1]);else return;e.preventDefault()};
const trail=(km,c)=>`<path d="${path(at(km).pts)}" stroke="${c}"/>`;
paint(); // place the town labels before the teams have loaded
