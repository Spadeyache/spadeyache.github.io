{
const $=i=>document.getElementById(i),sky=$('sky'),cv=$('snow'),c=cv.getContext('2d');
const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
const FONT='"Playfair Display","Shippori Mincho",Georgia,serif';

// Name <-> link ending. "Mary Ann" = #Mary-Ann, "Jean-Luc" = #Jean--Luc, other scripts = #u-<hex codes>
const enc=n=>/^[A-Za-z0-9 -]+$/.test(n)?n.replace(/-/g,'--').replace(/ +/g,'-'):'u-'+[...n].map(x=>x.codePointAt(0).toString(16)).join('-');
const dec=h=>{
  if(/^u(-[0-9a-f]{1,6})+$/.test(h))try{return String.fromCodePoint(...h.slice(2).split('-').map(x=>parseInt(x,16)))}catch{return ''}
  try{h=decodeURIComponent(h)}catch{}
  return h.replace(/--/g,'\0').replace(/-/g,' ').replace(/\0/g,'-');
};

let W,H,name='',dots=[],air=[],t0=0;
const mouse={x:-999,y:-999,vx:0,vy:0};
const rnd=(a,b)=>a+Math.random()*(b-a);

const flake=document.createElement('canvas');flake.width=flake.height=32;
{const f=flake.getContext('2d'),g=f.createRadialGradient(16,16,0,16,16,16);
g.addColorStop(0,'#fff');g.addColorStop(.55,'rgba(255,255,255,.95)');g.addColorStop(1,'rgba(255,255,255,0)');f.fillStyle=g;f.fillRect(0,0,32,32)}

function size(el){const d=Math.min(devicePixelRatio||1,2);el.width=W*d;el.height=H*d;const x=el.getContext('2d');x.setTransform(d,0,0,d,0,0);return x}

function paintSky(){
  const x=size(sky);let seed=7;const r=()=>(seed=seed*16807%2147483647)/2147483647;
  let g=x.createLinearGradient(0,0,0,H);g.addColorStop(0,'#071f24');g.addColorStop(.6,'#15494b');g.addColorStop(.85,'#4c8580');
  x.fillStyle=g;x.fillRect(0,0,W,H);
  const ridge=(y,a,k,p)=>X=>y+Math.sin(X/W*k+p)*a+Math.sin(X/W*k*2.3+p*2)*a*.35;
  const hill=(f,top,bot)=>{const q=x.createLinearGradient(0,H*.72,0,H);q.addColorStop(0,top);q.addColorStop(1,bot);x.fillStyle=q;x.beginPath();x.moveTo(0,H);for(let X=0;X<=W+8;X+=8)x.lineTo(X,f(X));x.lineTo(W+8,H);x.fill()};
  const pine=(X,Y,h,col,snow)=>{
    x.fillStyle=col;x.fillRect(X-h*.025,Y-h*.1,h*.05,h*.13);
    for(let i=0;i<4;i++){const top=Y-h+i*h*.2,b=top+h*.34,w=h*(.13+i*.065);
      x.fillStyle=col;x.beginPath();x.moveTo(X,top);x.quadraticCurveTo(X+w*.35,b-h*.08,X+w,b);x.quadraticCurveTo(X,b+h*.05,X-w,b);x.quadraticCurveTo(X-w*.35,b-h*.08,X,top);x.fill();
      x.fillStyle=snow;x.beginPath();x.moveTo(X,top);x.quadraticCurveTo(X-w*.35,b-h*.08,X-w,b);x.quadraticCurveTo(X-w*.45,b-h*.03,X-w*.3,b-h*.05);x.quadraticCurveTo(X-w*.1,b-h*.14,X,top);x.fill()}
  };
  const u=Math.min(H,W*1.3);
  const a=ridge(H*.8,H*.02,5,1),b=ridge(H*.86,H*.022,4,3.4),d=ridge(H*.94,H*.018,3,.4);
  for(let X=0;X<W;X+=u*.035)pine(X+r()*u*.02,a(X)+4,u*(.05+r()*.05),'#2c6463','#6d9f9a');
  hill(a,'#8fb9b3','#6b9a96');
  for(let X=-10;X<W+20;X+=u*.1){const m=Math.abs(X/W-.5);if(r()<.35+m)pine(X+r()*u*.05,b(X)+6,u*(.09+r()*.07+m*.06),'#174547','#a9cdc7')}
  hill(b,'#c9e0db','#93bcb6');
  // cabin with a lit window
  const cx=W*.68,cy=b(cx)+u*.028,s=u*.05;
  x.fillStyle='#5b2a2a';x.fillRect(cx-s,cy-s*.9,s*2,s*.95);
  x.fillStyle='#fff';x.beginPath();x.moveTo(cx-s*1.3,cy-s*.8);x.quadraticCurveTo(cx-s*.4,cy-s*1.6,cx,cy-s*1.8);x.quadraticCurveTo(cx+s*.4,cy-s*1.6,cx+s*1.3,cy-s*.8);x.fill();
  x.fillStyle='#ffd9a0';x.fillRect(cx-s*.62,cy-s*.62,s*.45,s*.4);x.fillStyle='#d9493a';x.fillRect(cx+s*.2,cy-s*.65,s*.42,s*.7);
  for(const [p,h] of [[.03,.3],[.13,.2],[.9,.22],[.985,.34]])pine(W*p,d(W*p)+10,u*h,'#0a3033','#e4f1ee');
  hill(d,'#f4faf8','#cfe3df');
}

function points(){
  const o=document.createElement('canvas');o.width=W;o.height=H;const x=o.getContext('2d',{willReadFrequently:true});
  const text=name||'Merry Christmas',words=text.split(' '),max=Math.min(W-40,1080),room=H*.34;
  const fit=ls=>{x.font=`700 100px ${FONT}`;const w=Math.max(...ls.map(l=>x.measureText(l).width));return Math.min(max/w*100,room/(ls.length*1.1),230)};
  let best=[text];for(let i=1;i<words.length;i++){const l=[words.slice(0,i).join(' '),words.slice(i).join(' ')];if(fit(l)>fit(best))best=l}
  const fs=fit(best);x.font=`700 ${fs}px ${FONT}`;x.textAlign='center';x.textBaseline='middle';x.fillStyle='#fff';
  best.forEach((l,i)=>x.fillText(l,W/2,H*.33+(i-(best.length-1)/2)*fs*1.1));
  const px=x.getImageData(0,0,o.width,o.height).data,all=[];let step=Math.max(2,fs/42);
  for(let Y=0;Y<H;Y+=step)for(let X=0;X<W;X+=step)if(px[(Math.floor(Y)*o.width+Math.floor(X))*4+3]>110)all.push([X+rnd(-.3,.3)*step,Y+rnd(-.3,.3)*step]);
  for(let i=all.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[all[i],all[j]]=[all[j],all[i]]}
  const n=Math.min(all.length,4500);
  return all.slice(0,n).map(([X,Y])=>({X,Y,r:step*rnd(.65,1.05)*Math.sqrt(all.length/n)}));
}

function build(replay){
  W=innerWidth;H=innerHeight;if(!W||!H)return;
  paintSky();size(cv);
  dots=points().map(p=>({...p,x:still||!replay?p.X:rnd(-20,W+20),y:still||!replay?p.Y:rnd(-H*.9,H*.75),vx:0,vy:0,fall:rnd(.8,2.2),ph:rnd(0,6.3),wait:replay?rnd(1300,3600):0}));
  air=Array.from({length:Math.round(Math.min(220,W*H/5200))},()=>({x:rnd(0,W),y:rnd(0,H),r:rnd(1,3.4),ph:rnd(0,6.3)}));
  t0=performance.now();if(still)draw(t0,0);
}

function draw(t,k){
  c.clearRect(0,0,W,H);
  const age=t-t0,R=Math.max(60,Math.min(W,H)*.13);
  c.globalAlpha=.7;
  for(const f of air){f.y+=f.r*.42*k;f.x+=Math.sin(t/1700+f.ph)*.35*k;if(f.y>H+5){f.y=-5;f.x=rnd(0,W)}c.drawImage(flake,f.x-f.r,f.y-f.r,f.r*2,f.r*2)}
  c.globalAlpha=1;
  const drag=Math.pow(.9,k);
  for(const p of dots){
    if(k){
      if(age<p.wait){p.y+=p.fall*k;p.x+=Math.sin(t/900+p.ph)*.5*k;if(p.y>H)p.y=-5}
      else{
        const ease=Math.min(1,(age-p.wait)/1500);
        p.vx+=((p.X+Math.sin(t/1400+p.ph)*.7-p.x)*.006*ease)*k;
        p.vy+=((p.Y+Math.cos(t/1600+p.ph)*.7-p.y)*.006*ease)*k;
        const dx=p.x-mouse.x,dy=p.y-mouse.y,q=dx*dx+dy*dy;
        if(q<R*R){const l=Math.sqrt(q)||1,f=(1-l/R)*k;p.vx+=(dx/l*2.2+mouse.vx*.12+rnd(-.6,.6))*f;p.vy+=(dy/l*2.2+mouse.vy*.12+rnd(-.6,.6))*f}
        p.vx*=drag;p.vy*=drag;p.x+=p.vx*k;p.y+=p.vy*k;
      }
    }
    c.drawImage(flake,p.x-p.r,p.y-p.r,p.r*2,p.r*2);
  }
  mouse.vx*=.85;mouse.vy*=.85;
}

let last=0;
function loop(t){draw(t,Math.min(3,(t-last)/16.7));last=t;requestAnimationFrame(loop)}

const move=e=>{if(mouse.x>-900){mouse.vx=Math.max(-40,Math.min(40,e.clientX-mouse.x));mouse.vy=Math.max(-40,Math.min(40,e.clientY-mouse.y))}mouse.x=e.clientX;mouse.y=e.clientY};
const away=()=>{mouse.x=mouse.y=-999};
cv.addEventListener('pointermove',move);
cv.addEventListener('pointerleave',away);
cv.addEventListener('pointercancel',away);
cv.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')away()});
cv.addEventListener('pointerdown',e=>{move(e);if(still)return;
  for(const p of dots){const dx=p.x-e.clientX,dy=p.y-e.clientY,l=Math.hypot(dx,dy)||1,f=26*Math.exp(-l/(W*.22));p.vx+=dx/l*f+rnd(-2,2);p.vy+=dy/l*f+rnd(-2,2)}});

async function route(){
  const h=location.hash.slice(1),mk=h==='make';
  $('make').hidden=!mk;if(mk)return list();
  name=dec(h).trim().slice(0,40);
  $('who').textContent=name||'Merry Christmas';$('greet').hidden=!name;
  const s=name||'Merry Christmas';
  await Promise.race([Promise.all([document.fonts.load('700 80px "Playfair Display"',s),document.fonts.load('800 80px "Shippori Mincho"',s)]).catch(()=>{}),new Promise(r=>setTimeout(r,2500))]);
  build(true);
}

function list(){
  const base=location.origin+'/christmas';
  $('out').replaceChildren(...$('names').value.split('\n').map(s=>s.trim()).filter(Boolean).map(n=>{
    const li=document.createElement('li'),s=document.createElement('span'),b=document.createElement('button'),url=base+'#'+enc(n);
    s.textContent=n+': '+url;b.textContent='Copy';b.setAttribute('aria-label','Copy link for '+n);
    b.onclick=()=>navigator.clipboard.writeText(url).then(()=>b.textContent='Copied',()=>b.textContent='Select it');
    li.append(s,b);return li}));
}
for(const i of['names']){try{const v=localStorage.getItem('card-'+i);if(v!==null)$(i).value=v}catch{}
  $(i).addEventListener('input',()=>{try{localStorage.setItem('card-'+i,$(i).value)}catch{}list()})}

let rs;addEventListener('resize',()=>{clearTimeout(rs);rs=setTimeout(()=>build(false),150)});
addEventListener('hashchange',route);
route();if(!still)requestAnimationFrame(loop);
}
