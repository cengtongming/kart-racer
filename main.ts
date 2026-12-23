// @ts-nocheck
/**
 * Turbo Kart GP — Sunset Circuit
 * main.ts — game logic (TypeScript source of the script embedded in index.html).
 *
 * A complete, original, offline pseudo-3D kart racer: 3 laps, 8 racers
 * (player + 7 AI rivals), drift boost, boost pads, star coins, HUD,
 * countdown start, results table and procedural sunset scenery.
 * No external assets, no network requests. Open index.html in a desktop
 * browser to play; this file is the same logic in TypeScript form.
 * Controls: Arrows / WASD drive, SHIFT or SPACE drift, P pause, M mute,
 * ENTER start / restart.
 *
 * Author: 曾通铭
 * License: MIT (see LICENSE)
 */

"use strict";
/* ============================================================
   Turbo Kart GP — Sunset Circuit
   A complete, original, offline pseudo-3D kart racer.
   Single file, no external assets, no network requests.
   Controls: Arrows / WASD drive, SHIFT or SPACE drift,
             P pause, M mute, ENTER start / restart.
   ============================================================ */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const params = new URLSearchParams(location.search);

/* ---------------- helpers ---------------- */
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const lerp  = (a,b,t)=>a+(b-a)*t;
const easeInOut = (a,b,t)=>a+(b-a)*(-Math.cos(t*Math.PI)/2+0.5);
const overlap = (x1,w1,x2,w2,p=1)=>{ const h1=w1*p/2,h2=w2*p/2; return !(x1+h1<x2-h2||x1-h1>x2+h2); };
function fmtTime(t){ if(t==null||!isFinite(t)) return "--:--.---";
  const m=Math.floor(t/60), s=t-m*60;
  return m+":"+(s<10?"0":"")+s.toFixed(3); }
function roundRect(x,y,w,h,r){ ctx.beginPath();
  ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }

/* ---------------- track definition ---------------- */
const SEG_LEN = 200, RUMBLE = 3, LANES = 3, ROAD_W = 2100;
const CAM_H = 1050, CAM_DEPTH = 0.84, DRAW_DIST = 170, FOG_DENSITY = 5;
const PLAYER_Z = CAM_H * CAM_DEPTH;
const MAX_SPEED = SEG_LEN * 62;               // units per second
const CENTRIFUGAL = 0.31;
const TOTAL_LAPS = 3;
let segments = [], trackLength = 0;

function lastY(){ return segments.length ? segments[segments.length-1].p2.world.y : 0; }
function addSegment(curve, y){
  const n = segments.length;
  segments.push({
    index:n, curve:curve,
    p1:{ world:{x:0,y:lastY(),z:n*SEG_LEN},     camera:{}, screen:{} },
    p2:{ world:{x:0,y:y,      z:(n+1)*SEG_LEN}, camera:{}, screen:{} },
    sprites:[], cars:[], pad:null, coin:null,
    color: Math.floor(n/RUMBLE)%2,
    fog:0, clip:0, looped:false
  });
}
function addRoad(enter, hold, leave, curve, dy){
  const startY = lastY(), endY = startY + dy*SEG_LEN, total = enter+hold+leave;
  for(let n=0;n<enter;n++) addSegment(easeInOut(0,curve,n/enter), easeInOut(startY,endY,n/total));
  for(let n=0;n<hold;n++)  addSegment(curve, easeInOut(startY,endY,(enter+n)/total));
  for(let n=0;n<leave;n++) addSegment(easeInOut(curve,0,n/leave), easeInOut(startY,endY,(enter+hold+n)/total));
}
function addStraight(n=25){ addRoad(n,n,n,0,0); }
function addCurve(n=30,curve=2,dy=0){ addRoad(n,n,n,curve,dy); }
function addHill(n=30,dy=20){ addRoad(n,n,n,0,dy); }
function addSCurves(){
  addRoad(25,25,25,-2, 8); addRoad(25,25,25, 3,-6);
  addRoad(25,25,25, 2,10); addRoad(25,25,25,-3,-8);
  addRoad(25,25,25,-2, 4); addRoad(25,25,25, 1,-4);
}
function buildTrack(){
  segments = [];
  addStraight(25);
  addCurve(30, 2, 10);
  addHill(30, 24);
  addCurve(35,-3,-14);
  addSCurves();
  addCurve(30, 4, 6);
  addHill(25,-30);
  addCurve(40,-4, 12);
  addStraight(20);
  addCurve(30, 3,-10);
  addHill(35, 34);
  addCurve(35,-2,-22);
  addSCurves();
  addCurve(45, 5, 0);
  addHill(25,-18);
  addCurve(30,-3, 8);
  addStraight(30);
  // flatten the finish so the loop joins smoothly
  const target = 0, n = segments.length;
  for(let i=0;i<25;i++){
    const s = segments[n-25+i];
    const y = lerp(s.p1.world.y, target, (i+1)/25);
    s.p2.world.y = y;
    if(segments[n-24+i]) segments[n-24+i].p1.world.y = y;
  }
  trackLength = segments.length * SEG_LEN;

  // roadside sprites (procedurally drawn: pines, palms, signs, lamps, billboards)
  const kinds = ['pine','pine','palm','lamp','sign','pine','billboard','rock'];
  for(let i=10;i<segments.length;i++){
    const s = segments[i];
    if(i%4===0) s.sprites.push({kind:kinds[(i*7)%kinds.length], offset:-1.55-((i*13)%10)/14});
    if(i%5===2) s.sprites.push({kind:kinds[(i*11+3)%kinds.length], offset: 1.55+((i*17)%10)/14});
    if(i%23===0) s.sprites.push({kind:'billboard', offset:-2.35});
    if(i%29===0) s.sprites.push({kind:'billboard', offset: 2.35});
  }
  // boost pads + coins
  for(let i=40;i<segments.length-10;i+=47){
    segments[i].pad = { offset: ((i*7)%3-1)*0.55, takenLap:-1 };
  }
  for(let i=30;i<segments.length-10;i+=61){
    if(i%47!==40) segments[i].coin = { offset: Math.sin(i*0.7)*0.6, takenLap:-1 };
  }
  // start/finish gantry markers
  segments[2].gantry = true;
}
function findSegment(z){
  return segments[Math.floor(z/SEG_LEN) % segments.length];
}

/* ---------------- racers ---------------- */
const RIVALS = [
  {name:'BLAZE',  color:'#ff4757', skill:0.952},
  {name:'NOVA',   color:'#5352ed', skill:0.942},
  {name:'PIPER',  color:'#2ed573', skill:0.933},
  {name:'ORBIT',  color:'#ffa502', skill:0.906},
  {name:'VEX',    color:'#eccc68', skill:0.915},
  {name:'MILO',   color:'#1e90ff', skill:0.924},
  {name:'ZARA',   color:'#ff6b81', skill:0.897},
];
let player, cars, state, stateTime, raceTime, lapStart, bestLap, lastLap;
let countdown, particles, message, messageTime, muted=false, paused=false;
let finishOrder;

function resetRace(){
  buildTrack();
  player = { dist:0, x:0.35, speed:0, lap:1, coins:0, boost:0, drift:0,
             drifting:false, steer:0, finished:false, finishTime:null, offroad:false };
  cars = RIVALS.map((r,i)=>({
    name:r.name, color:r.color, skill:r.skill,
    dist: (i+1)*620 + (i%2)*380,          // grid ahead of the player
    offset: (i%2===0? -0.45:0.45) + (i-3)*0.06,
    speed:0, wobble: Math.random()*10, finished:false, finishTime:null, lap:1
  }));
  state = 'title'; stateTime = 0; raceTime = 0; lapStart = 0;
  bestLap = null; lastLap = null; countdown = 3.999;
  particles = []; message = ''; messageTime = 0; finishOrder = [];
  paused = false;
}
function startCountdown(){ state='countdown'; countdown=3.999; raceTime=0; lapStart=0; }
function rankOf(dist){ let r=1; for(const c of cars) if(c.dist>dist) r++; return r; }

/* ---------------- input ---------------- */
const keys = {};
addEventListener('keydown', e=>{
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
  keys[e.key.toLowerCase()] = true;
  if(e.key==='Enter'){
    if(state==='title') startCountdown();
    else if(state==='finished'){ resetRace(); startCountdown(); }
  }
  if(e.key.toLowerCase()==='p' && (state==='race'||state==='countdown')) paused=!paused;
  if(e.key.toLowerCase()==='m') muted=!muted;
  initAudio();
});
addEventListener('keyup', e=>{ keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('pointerdown', ()=>{
  initAudio();
  if(state==='title') startCountdown();
  else if(state==='finished'){ resetRace(); startCountdown(); }
});
const keyLeft  = ()=>keys['arrowleft']||keys['a'];
const keyRight = ()=>keys['arrowright']||keys['d'];
const keyUp    = ()=>keys['arrowup']||keys['w'];
const keyDown  = ()=>keys['arrowdown']||keys['s'];
const keyDrift = ()=>keys['shift']||keys[' '];

/* ---------------- tiny synth audio (offline) ---------------- */
let AC=null, engineOsc=null, engineGain=null;
function initAudio(){
  if(AC || params.has('demo')) return;
  try{
    AC = new (window.AudioContext||window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineOsc.type='sawtooth';
    engineGain = AC.createGain(); engineGain.gain.value=0;
    const f = AC.createBiquadFilter(); f.type='lowpass'; f.frequency.value=900;
    engineOsc.connect(f).connect(engineGain).connect(AC.destination);
    engineOsc.start();
  }catch(e){ AC=null; }
}
function beep(freq,dur=0.12,type='square',vol=0.08){
  if(!AC||muted) return;
  const o=AC.createOscillator(), g=AC.createGain();
  o.type=type; o.frequency.value=freq;
  g.gain.setValueAtTime(vol,AC.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001,AC.currentTime+dur);
  o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime+dur);
}

/* ---------------- simulation ---------------- */
function update(dt){
  stateTime += dt;
  if(messageTime>0) messageTime-=dt;
  updateParticles(dt);
  if(paused) return;

  if(state==='countdown'){
    const before = Math.ceil(countdown);
    countdown -= dt;
    const after = Math.ceil(countdown);
    if(after!==before && after>=1) beep(440,0.15);
    if(countdown<=0){ state='race'; message='GO!'; messageTime=0.9; beep(880,0.35,'square',0.12); }
    updateCars(dt, true);
    return;
  }
  if(state!=='race') { if(engineGain) engineGain.gain.value=0; return; }

  raceTime += dt;
  const seg = findSegment(player.dist + PLAYER_Z);
  const speedPct = player.speed/MAX_SPEED;
  const dx = dt*2.1*Math.max(0.25,speedPct);

  // --- steering (or autopilot in demo mode) ---
  let steer = 0, throttle = keyUp(), brake = keyDown(), driftKey = keyDrift();
  if(keyLeft()) steer -= 1;
  if(keyRight()) steer += 1;
  if(params.has('demo')){
    throttle = true; brake = false;
    const targetX = clamp(-seg.curve*0.16, -0.55, 0.55);
    steer = clamp((targetX-player.x)*2.2, -1, 1);
    driftKey = Math.abs(seg.curve)>2.6 && speedPct>0.72;
    if(player.boost<=0 && Math.abs(seg.curve)<0.6 && Math.random()<dt*0.25) player.boost=0.9;
  }
  player.steer = lerp(player.steer, steer, Math.min(1,dt*10));

  const wasDrifting = player.drifting;
  player.drifting = driftKey && Math.abs(steer)>0.15 && speedPct>0.42;
  if(player.drifting){
    player.drift = Math.min(1.6, player.drift + dt);
    player.x += steer*dx*1.55;
    if(Math.random()<0.85) spawnSmoke();
  } else {
    player.x += steer*dx;
    if(wasDrifting && player.drift>0.45){
      player.boost = Math.max(player.boost, 0.55 + player.drift*0.55);
      message='DRIFT BOOST!'; messageTime=0.8; beep(990,0.18,'sawtooth',0.07);
    }
    player.drift = 0;
  }
  player.x -= dx*speedPct*seg.curve*CENTRIFUGAL;      // centrifugal push
  player.x = clamp(player.x,-2.4,2.4);
  player.offroad = Math.abs(player.x)>1.02;

  // --- longitudinal ---
  const boosting = player.boost>0;
  if(boosting){ player.boost-=dt; if(Math.random()<0.9) spawnFlame(); }
  const topSpeed = MAX_SPEED*(boosting?1.32:1)*(player.offroad?0.42:1);
  if(throttle) player.speed += MAX_SPEED*0.42*dt*(boosting?1.5:1);
  else         player.speed -= MAX_SPEED*0.16*dt;
  if(brake)    player.speed -= MAX_SPEED*0.85*dt;
  if(player.drifting) player.speed -= MAX_SPEED*0.10*dt;
  if(player.speed>topSpeed) player.speed = Math.max(topSpeed, player.speed-MAX_SPEED*0.55*dt);
  player.speed = clamp(player.speed,0,MAX_SPEED*1.35);

  const prevDist = player.dist;
  player.dist += player.speed*dt;

  // --- lap counting ---
  const prevLap = Math.floor(prevDist/trackLength), newLap = Math.floor(player.dist/trackLength);
  if(newLap>prevLap){
    lastLap = raceTime-lapStart; lapStart = raceTime;
    if(bestLap==null||lastLap<bestLap) bestLap=lastLap;
    player.lap = newLap+1;
    if(newLap>=TOTAL_LAPS && !player.finished){
      player.finished=true; player.finishTime=raceTime;
      finishOrder.push({name:'YOU', color:'#ff2e4d', time:raceTime});
      state='finished'; stateTime=0; spawnConfetti();
      beep(784,0.2); setTimeout(()=>beep(988,0.2),160); setTimeout(()=>beep(1319,0.4),320);
    } else {
      message = player.lap===TOTAL_LAPS ? 'FINAL LAP!' : 'LAP '+player.lap;
      messageTime=1.4; beep(660,0.15);
    }
  }

  // --- pickups on the player's segment ---
  const pSeg = findSegment(player.dist+PLAYER_Z);
  if(pSeg.pad && pSeg.pad.takenLap!==player.lap && overlap(player.x,0.55,pSeg.pad.offset,0.55,1)){
    pSeg.pad.takenLap = player.lap; player.boost = Math.max(player.boost,1.15);
    message='BOOST PAD!'; messageTime=0.8; beep(1180,0.16,'sawtooth',0.07);
  }
  if(pSeg.coin && pSeg.coin.takenLap!==player.lap && overlap(player.x,0.42,pSeg.coin.offset,0.3,1)){
    pSeg.coin.takenLap = player.lap; player.coins++;
    spawnSparkle(); beep(1568,0.09,'sine',0.06);
  }

  updateCars(dt,false);

  // --- collision with rivals ---
  for(const c of cars){
    if(Math.abs(c.dist-player.dist)<SEG_LEN*0.9 && overlap(player.x,0.62,c.offset,0.62,0.85)){
      if(player.speed>c.speed){ player.speed=c.speed*0.94; player.x += (player.x<c.offset?-1:1)*dt*1.6; spawnSparks(); beep(140,0.1,'square',0.06); }
    }
  }
  if(engineOsc && !muted){
    engineOsc.frequency.value = 55 + speedPct*165 + (boosting?28:0);
    engineGain.gain.value = state==='race' ? 0.018+speedPct*0.02 : 0;
  } else if(engineGain) engineGain.gain.value=0;
}

function updateCars(dt, grid){
  for(const c of cars){
    const seg = findSegment(c.dist+PLAYER_Z);
    // rivals slow for sharp curves, rubber-band very gently
    let target = MAX_SPEED*c.skill*(1-Math.min(0.34,Math.abs(seg.curve)*0.055));
    const gap = c.dist-player.dist;
    if(state==='race'){ if(gap>26000) target*=0.965; else if(gap<-9000) target*=1.03; }
    if(grid) target = 0;
    c.speed += clamp(target-c.speed, -MAX_SPEED*0.7*dt, MAX_SPEED*0.30*dt);
    c.dist += c.speed*dt;
    c.wobble += dt;
    // racing line: lean into curves, avoid stacking
    let want = clamp(-seg.curve*0.13,-0.55,0.55) + Math.sin(c.wobble*0.7)*0.14;
    for(const o of cars) if(o!==c && Math.abs(o.dist-c.dist)<700 && Math.abs(o.offset-c.offset)<0.5)
      want += (c.offset<o.offset?-0.5:0.5);
    c.offset = lerp(c.offset, clamp(want,-0.8,0.8), Math.min(1,dt*1.4));
    c.lap = Math.floor(c.dist/trackLength)+1;
    if(!c.finished && c.dist>=trackLength*TOTAL_LAPS){
      c.finished=true; c.finishTime=raceTime;
      finishOrder.push({name:c.name,color:c.color,time:raceTime});
    }
  }
}

/* ---------------- particles ---------------- */
function spawnSmoke(){ particles.push({kind:'smoke',x:W/2+(Math.random()-0.5)*150,y:H-92,vx:(Math.random()-0.5)*60-player.steer*130,vy:-40-Math.random()*50,life:0.7,t:0,r:12+Math.random()*16}); }
function spawnFlame(){ particles.push({kind:'flame',x:W/2+(Math.random()<0.5?-46:46),y:H-58,vx:(Math.random()-0.5)*40,vy:190+Math.random()*120,life:0.28,t:0,r:11+Math.random()*9}); }
function spawnSparks(){ for(let i=0;i<10;i++) particles.push({kind:'spark',x:W/2+(Math.random()-0.5)*170,y:H-110,vx:(Math.random()-0.5)*420,vy:-Math.random()*260,life:0.4,t:0,r:2.5}); }
function spawnSparkle(){ for(let i=0;i<14;i++) particles.push({kind:'coin',x:W/2+(Math.random()-0.5)*120,y:H-150,vx:(Math.random()-0.5)*260,vy:-120-Math.random()*180,life:0.6,t:0,r:4}); }
function spawnConfetti(){ for(let i=0;i<170;i++) particles.push({kind:'confetti',x:Math.random()*W,y:-20-Math.random()*H*0.5,vx:(Math.random()-0.5)*90,vy:130+Math.random()*190,life:3.4,t:0,r:4+Math.random()*5,hue:Math.random()*360,rot:Math.random()*6}); }
function updateParticles(dt){
  for(const p of particles){ p.t+=dt; p.x+=p.vx*dt; p.y+=p.vy*dt;
    if(p.kind==='spark'||p.kind==='coin') p.vy+=620*dt;
    if(p.kind==='confetti'){ p.vx+=Math.sin(p.t*5+p.rot)*26*dt; p.rot+=dt*4; } }
  particles = particles.filter(p=>p.t<p.life);
}
function drawParticles(){
  for(const p of particles){
    const a = 1-p.t/p.life;
    if(p.kind==='smoke'){ ctx.fillStyle=`rgba(235,238,255,${0.34*a})`;
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r+p.t*46,0,7); ctx.fill(); }
    else if(p.kind==='flame'){ const g=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,p.r*2.2);
      g.addColorStop(0,`rgba(255,240,170,${0.95*a})`); g.addColorStop(0.45,`rgba(255,140,40,${0.8*a})`);
      g.addColorStop(1,'rgba(255,60,20,0)'); ctx.fillStyle=g;
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r*2.2,0,7); ctx.fill(); }
    else if(p.kind==='confetti'){ ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.rot);
      ctx.fillStyle=`hsla(${p.hue},92%,62%,${a})`; ctx.fillRect(-p.r,-p.r*0.55,p.r*2,p.r*1.1); ctx.restore(); }
    else { ctx.fillStyle=p.kind==='coin'?`rgba(255,214,64,${a})`:`rgba(255,190,80,${a})`;
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,7); ctx.fill(); }
  }
}

/* ---------------- rendering ---------------- */
function project(p, camX, camY, camZ){
  p.camera.x = (p.world.x||0)-camX; p.camera.y = p.world.y-camY; p.camera.z = p.world.z-camZ;
  p.screen.scale = CAM_DEPTH/Math.max(1,p.camera.z);
  p.screen.x = Math.round(W/2 + p.screen.scale*p.camera.x*W/2);
  p.screen.y = Math.round(H/2 - p.screen.scale*p.camera.y*H/2);
  p.screen.w = Math.round(p.screen.scale*ROAD_W*W/2);
}
function poly(x1,y1,x2,y2,x3,y3,x4,y4,color){
  ctx.fillStyle=color; ctx.beginPath();
  ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.lineTo(x3,y3); ctx.lineTo(x4,y4);
  ctx.closePath(); ctx.fill();
}
function drawSegment(x,y,w, x2,y2,w2, alt, isStart){
  const r1=w/7.5, r2=w2/7.5, l1=w/38, l2=w2/38;
  // ground (sunset meadow, alternating bands)
  ctx.fillStyle = alt? '#177a4c':'#1c8a56';
  ctx.fillRect(0,y2,W,y-y2);
  // rumble strips
  poly(x-w-r1,y, x-w,y, x2-w2,y2, x2-w2-r2,y2, alt?'#f4f6ff':'#e8263c');
  poly(x+w+r1,y, x+w,y, x2+w2,y2, x2+w2+r2,y2, alt?'#f4f6ff':'#e8263c');
  // asphalt with subtle two-tone
  poly(x-w,y, x+w,y, x2+w2,y2, x2-w2,y2, alt?'#3a3f52':'#343949');
  // start/finish checker band
  if(isStart){
    const cols=12;
    for(let i=0;i<cols;i++){
      const t1=i/cols,t2=(i+1)/cols;
      poly(lerp(x-w,x+w,t1),y, lerp(x-w,x+w,t2),y,
           lerp(x2-w2,x2+w2,t2),y2, lerp(x2-w2,x2+w2,t1),y2,
           i%2? '#14141c':'#f8f8ff');
    }
    return;
  }
  // lane markers
  if(alt){
    for(let lane=1;lane<LANES;lane++){
      const lx1=x-w+2*w*lane/LANES, lx2=x2-w2+2*w2*lane/LANES;
      poly(lx1-l1/2,y, lx1+l1/2,y, lx2+l2/2,y2, lx2-l2/2,y2, 'rgba(240,244,255,0.85)');
    }
  }
}
function drawSky(playerSeg, skyShift){
  const g=ctx.createLinearGradient(0,0,0,H*0.62);
  g.addColorStop(0,'#2a1a6e'); g.addColorStop(0.42,'#7b2d8b');
  g.addColorStop(0.72,'#e8527a'); g.addColorStop(1,'#ffb35c');
  ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
  // sun with glow
  const sunX=W*0.72-skyShift*0.4, sunY=H*0.40;
  const sg=ctx.createRadialGradient(sunX,sunY,10,sunX,sunY,240);
  sg.addColorStop(0,'rgba(255,236,180,0.95)'); sg.addColorStop(0.25,'rgba(255,190,110,0.55)');
  sg.addColorStop(1,'rgba(255,150,90,0)');
  ctx.fillStyle=sg; ctx.fillRect(sunX-260,sunY-260,520,520);
  ctx.fillStyle='#fff3c4'; ctx.beginPath(); ctx.arc(sunX,sunY,52,0,7); ctx.fill();
  ctx.fillStyle='rgba(255,170,90,0.85)';
  for(let i=0;i<4;i++) ctx.fillRect(sunX-54,sunY+8+i*13,108,4+i*1.6); // retro sun stripes
  // clouds
  ctx.fillStyle='rgba(255,205,220,0.5)';
  for(let i=0;i<7;i++){
    const cx=((i*331 - skyShift*0.25)%(W+320)+(W+320))%(W+320)-160;
    const cy=44+(i*53)%150, s=0.7+(i%3)*0.35;
    ctx.beginPath();
    ctx.ellipse(cx,cy,74*s,17*s,0,0,7); ctx.ellipse(cx+44*s,cy+6*s,52*s,13*s,0,0,7);
    ctx.ellipse(cx-48*s,cy+7*s,46*s,12*s,0,0,7); ctx.fill();
  }
  // mountain layers (parallax)
  drawMountains(H*0.545, 120, '#4a2472', skyShift*0.55, 0.011, 3.1);
  drawMountains(H*0.575, 84,  '#33165c', skyShift*0.9,  0.017, 7.7);
  // distant city silhouette + lit windows
  ctx.fillStyle='#241040';
  const base=H*0.585;
  for(let i=0;i<26;i++){
    const bw=34+(i*37)%46, bh=26+(i*61)%86;
    const bx=((i*97 - skyShift*1.25)%(W+140)+(W+140))%(W+140)-70;
    ctx.fillRect(bx,base-bh,bw,bh);
    ctx.fillStyle='rgba(255,214,120,0.85)';
    for(let wy=0;wy<bh-12;wy+=13) for(let wx=5;wx<bw-6;wx+=11)
      if((i*31+wy+wx)%3===0) ctx.fillRect(bx+wx,base-bh+7+wy,4,6);
    ctx.fillStyle='#241040';
  }
  ctx.fillRect(0,base,W,H-base);
}
function drawMountains(base,amp,color,shift,freq,seed){
  ctx.fillStyle=color; ctx.beginPath(); ctx.moveTo(0,base);
  for(let x=0;x<=W;x+=16){
    const y=base-amp*(0.45+0.32*Math.sin((x+shift)*freq+seed)+0.23*Math.sin((x+shift)*freq*2.7+seed*2));
    ctx.lineTo(x,y);
  }
  ctx.lineTo(W,base); ctx.closePath(); ctx.fill();
}

/* ---- procedural roadside sprites ---- */
function drawSprite(kind, x, y, s){           // s ≈ pixels per world-unit scale factor
  const u = s; if(u<0.6) return;
  ctx.save(); ctx.translate(x,y);
  if(kind==='pine'){
    ctx.fillStyle='#5b3a22'; ctx.fillRect(-3*u,-26*u,6*u,26*u);
    const greens=['#0e6b45','#12875a','#17a56b'];
    for(let i=0;i<3;i++){ const w=(64-i*15)*u, top=-(118-i*30)*u, bot=-(38+i*24)*u;
      ctx.fillStyle=greens[i]; ctx.beginPath();
      ctx.moveTo(0,top); ctx.lineTo(w/2,bot); ctx.lineTo(-w/2,bot); ctx.closePath(); ctx.fill(); }
  } else if(kind==='palm'){
    ctx.strokeStyle='#7a4a26'; ctx.lineWidth=7*u; ctx.beginPath();
    ctx.moveTo(0,0); ctx.quadraticCurveTo(10*u,-60*u,26*u,-104*u); ctx.stroke();
    ctx.strokeStyle='#159a5c'; ctx.lineWidth=5*u;
    for(let i=0;i<6;i++){ const a=-0.25-i*0.5;
      ctx.beginPath(); ctx.moveTo(26*u,-104*u);
      ctx.quadraticCurveTo(26*u+Math.cos(a)*52*u,-104*u+Math.sin(a)*34*u-14*u,
                           26*u+Math.cos(a)*82*u,-104*u+Math.sin(a)*52*u+16*u); ctx.stroke(); }
  } else if(kind==='lamp'){
    ctx.fillStyle='#2c2f3d'; ctx.fillRect(-2.4*u,-118*u,4.8*u,118*u);
    ctx.fillRect(-2.4*u,-118*u,30*u,4.5*u);
    const g=ctx.createRadialGradient(28*u,-112*u,1,28*u,-112*u,30*u);
    g.addColorStop(0,'rgba(255,240,190,0.95)'); g.addColorStop(1,'rgba(255,210,120,0)');
    ctx.fillStyle=g; ctx.beginPath(); ctx.arc(28*u,-112*u,30*u,0,7); ctx.fill();
    ctx.fillStyle='#fff2c0'; ctx.beginPath(); ctx.arc(28*u,-112*u,5.5*u,0,7); ctx.fill();
  } else if(kind==='sign'){
    ctx.fillStyle='#3a3f52'; ctx.fillRect(-2*u,-64*u,4*u,64*u);
    ctx.fillStyle='#1463d8'; roundRect(-30*u,-104*u,60*u,42*u,5*u); ctx.fill();
    ctx.strokeStyle='#fff'; ctx.lineWidth=2.4*u; roundRect(-27*u,-101*u,54*u,36*u,4*u); ctx.stroke();
    ctx.fillStyle='#fff'; ctx.beginPath();
    ctx.moveTo(-13*u,-83*u); ctx.lineTo(8*u,-83*u); ctx.lineTo(8*u,-93*u);
    ctx.lineTo(20*u,-83*u); ctx.lineTo(8*u,-73*u); ctx.lineTo(8*u,-79*u);
    ctx.lineTo(-13*u,-79*u); ctx.closePath(); ctx.fill();
  } else if(kind==='rock'){
    ctx.fillStyle='#6d7285'; ctx.beginPath();
    ctx.moveTo(-30*u,0); ctx.lineTo(-18*u,-30*u); ctx.lineTo(4*u,-44*u);
    ctx.lineTo(28*u,-22*u); ctx.lineTo(34*u,0); ctx.closePath(); ctx.fill();
    ctx.fillStyle='rgba(255,255,255,0.20)'; ctx.beginPath();
    ctx.moveTo(-18*u,-30*u); ctx.lineTo(4*u,-44*u); ctx.lineTo(10*u,-20*u);
    ctx.lineTo(-8*u,-14*u); ctx.closePath(); ctx.fill();
  } else if(kind==='billboard'){
    ctx.fillStyle='#2c2f3d'; ctx.fillRect(-4*u,-70*u,8*u,70*u);
    const g=ctx.createLinearGradient(0,-168*u,0,-70*u);
    g.addColorStop(0,'#ff2e63'); g.addColorStop(1,'#7b2d8b');
    ctx.fillStyle=g; roundRect(-86*u,-168*u,172*u,98*u,8*u); ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,0.9)'; ctx.lineWidth=3*u;
    roundRect(-86*u,-168*u,172*u,98*u,8*u); ctx.stroke();
    ctx.fillStyle='#fff'; ctx.textAlign='center';
    ctx.font=`900 ${34*u}px "Segoe UI",Arial,sans-serif`;
    ctx.fillText('TURBO',0,-122*u);
    ctx.font=`800 ${25*u}px "Segoe UI",Arial,sans-serif`;
    ctx.fillStyle='#ffe45e'; ctx.fillText('KART GP',0,-90*u);
  }
  ctx.restore();
}

/* ---- kart drawing (player + rivals share the painter) ---- */
function shade(hex,f){ const n=parseInt(hex.slice(1),16);
  const r=clamp(((n>>16)&255)*f,0,255)|0, g=clamp(((n>>8)&255)*f,0,255)|0, b=clamp((n&255)*f,0,255)|0;
  return `rgb(${r},${g},${b})`; }
function drawKart(x, y, w, color, opts={}){
  const h=w*0.62, tilt=opts.tilt||0, bounce=opts.bounce||0;
  ctx.save(); ctx.translate(x,y+bounce); ctx.rotate(tilt*0.045);
  // shadow
  ctx.fillStyle='rgba(8,4,20,0.42)';
  ctx.beginPath(); ctx.ellipse(0,-h*0.015,w*0.54,h*0.10,0,0,7); ctx.fill();
  // rear wheels
  for(const s of [-1,1]){
    ctx.fillStyle='#15151d';
    roundRect(s*w*0.40-w*0.085,-h*0.34,w*0.17,h*0.34,w*0.05); ctx.fill();
    ctx.fillStyle='#2e3142';
    roundRect(s*w*0.40-w*0.055,-h*0.30,w*0.11,h*0.26,w*0.04); ctx.fill();
    ctx.fillStyle='#c8ccd8';
    ctx.beginPath(); ctx.arc(s*w*0.40,-h*0.13,w*0.038,0,7); ctx.fill();
    // front wheels peeking out
    ctx.fillStyle='#1b1b25';
    roundRect(s*w*0.34-w*0.055,-h*0.52,w*0.11,h*0.20,w*0.04); ctx.fill();
  }
  // rear wing
  ctx.fillStyle=shade(color,0.72);
  roundRect(-w*0.34,-h*0.66,w*0.68,h*0.10,w*0.04); ctx.fill();
  ctx.fillStyle='rgba(255,255,255,0.85)';
  ctx.font=`900 ${Math.max(6,h*0.105)}px Arial`; ctx.textAlign='center';
  if(w>90) ctx.fillText(opts.label||'KART',0,-h*0.582);
  ctx.fillStyle='#22242f';
  ctx.fillRect(-w*0.18,-h*0.56,w*0.05,h*0.12); ctx.fillRect(w*0.13,-h*0.56,w*0.05,h*0.12);
  // body
  const bg=ctx.createLinearGradient(0,-h*0.72,0,0);
  bg.addColorStop(0,shade(color,1.22)); bg.addColorStop(0.55,color); bg.addColorStop(1,shade(color,0.66));
  ctx.fillStyle=bg; ctx.beginPath();
  ctx.moveTo(-w*0.40,-h*0.06);
  ctx.quadraticCurveTo(-w*0.44,-h*0.46,-w*0.30,-h*0.56);
  ctx.lineTo(-w*0.17,-h*0.62); ctx.lineTo(w*0.17,-h*0.62); ctx.lineTo(w*0.30,-h*0.56);
  ctx.quadraticCurveTo(w*0.44,-h*0.46,w*0.40,-h*0.06);
  ctx.quadraticCurveTo(0,h*0.05,-w*0.40,-h*0.06); ctx.closePath(); ctx.fill();
  // side pods + stripe
  ctx.fillStyle=shade(color,0.8);
  roundRect(-w*0.43,-h*0.30,w*0.17,h*0.20,w*0.05); ctx.fill();
  roundRect( w*0.26,-h*0.30,w*0.17,h*0.20,w*0.05); ctx.fill();
  ctx.fillStyle='rgba(255,255,255,0.92)';
  ctx.beginPath(); ctx.moveTo(-w*0.055,-h*0.62); ctx.lineTo(w*0.055,-h*0.62);
  ctx.lineTo(w*0.085,-h*0.10); ctx.lineTo(-w*0.085,-h*0.10); ctx.closePath(); ctx.fill();
  // exhausts
  for(const s of [-1,1]){
    ctx.fillStyle='#3c4052'; ctx.beginPath(); ctx.arc(s*w*0.17,-h*0.13,w*0.045,0,7); ctx.fill();
    ctx.fillStyle='#0c0c12'; ctx.beginPath(); ctx.arc(s*w*0.17,-h*0.13,w*0.028,0,7); ctx.fill();
  }
  // seat + driver suit
  ctx.fillStyle='#23232f';
  roundRect(-w*0.155,-h*0.72,w*0.31,h*0.30,w*0.08); ctx.fill();
  ctx.fillStyle=shade(color,0.92);
  ctx.beginPath(); ctx.ellipse(0,-h*0.57,w*0.125,h*0.17,0,0,7); ctx.fill();
  // arms to wheel
  ctx.strokeStyle=shade(color,0.85); ctx.lineWidth=w*0.042; ctx.lineCap='round';
  ctx.beginPath(); ctx.moveTo(-w*0.105,-h*0.62); ctx.lineTo(-w*0.185,-h*0.50); ctx.stroke();
  ctx.beginPath(); ctx.moveTo( w*0.105,-h*0.62); ctx.lineTo( w*0.185,-h*0.50); ctx.stroke();
  // helmet
  const hg=ctx.createRadialGradient(-w*0.04,-h*0.88,w*0.02,0,-h*0.80,w*0.16);
  hg.addColorStop(0,'#ffffff'); hg.addColorStop(0.35,shade(color,1.15)); hg.addColorStop(1,shade(color,0.7));
  ctx.fillStyle=hg; ctx.beginPath(); ctx.arc(0,-h*0.80,w*0.132,0,7); ctx.fill();
  ctx.fillStyle='rgba(255,255,255,0.92)';          // rear helmet panel + stripe
  ctx.beginPath(); ctx.ellipse(0,-h*0.79,w*0.084,h*0.092,0,0,7); ctx.fill();
  ctx.fillStyle=shade(color,0.85);
  ctx.beginPath(); ctx.ellipse(0,-h*0.79,w*0.066,h*0.074,0,0,7); ctx.fill();
  ctx.fillStyle='#fff'; ctx.font=`900 ${Math.max(7,h*0.13)}px Arial`; ctx.textAlign='center';
  if(w>70) ctx.fillText(opts.number||'7',0,-h*0.748);
  ctx.fillStyle='#fff';
  ctx.fillRect(-w*0.022,-h*0.935,w*0.044,h*0.075);
  ctx.restore();
}

function render(){
  const baseSeg = findSegment(player.dist);
  const basePct = (player.dist%SEG_LEN)/SEG_LEN;
  const playerSeg = findSegment(player.dist+PLAYER_Z);
  const playerPct = ((player.dist+PLAYER_Z)%SEG_LEN)/SEG_LEN;
  const playerY = lerp(playerSeg.p1.world.y, playerSeg.p2.world.y, playerPct);
  const maxY = H;
  let x=0, dx=-(baseSeg.curve*basePct);

  drawSky(playerSeg, player.dist*0.004 + player.x*30);

  // assign rival cars to segments for this frame
  for(const s of segments) s.cars.length=0;
  for(const c of cars){
    const rel = ((c.dist-player.dist)%trackLength+trackLength)%trackLength;
    if(rel < DRAW_DIST*SEG_LEN) findSegment(c.dist).cars.push(c);
    c.rel = rel;
  }

  // road pass (near -> far, tracking clip)
  let clipY = maxY;
  const drawn = [];
  for(let n=0;n<DRAW_DIST;n++){
    const seg = segments[(baseSeg.index+n)%segments.length];
    seg.looped = seg.index < baseSeg.index;
    seg.fog = Math.exp(-FOG_DENSITY*(n/DRAW_DIST)*(n/DRAW_DIST)*2.2);
    seg.clip = clipY;
    const camZ = player.dist - (seg.looped? trackLength:0);
    project(seg.p1, player.x*ROAD_W - x,      playerY+CAM_H, camZ);
    project(seg.p2, player.x*ROAD_W - x - dx, playerY+CAM_H, camZ);
    x += dx; dx += seg.curve;
    if(seg.p1.camera.z<=CAM_DEPTH || seg.p2.screen.y>=seg.p1.screen.y || seg.p2.screen.y>=clipY) continue;
    const isStart = seg.index<3;
    drawSegment(seg.p1.screen.x,seg.p1.screen.y,seg.p1.screen.w,
                seg.p2.screen.x,seg.p2.screen.y,seg.p2.screen.w,
                seg.color===1, isStart);
    // boost pad / coin painted on the asphalt
    if(seg.pad && seg.pad.takenLap!==player.lap){
      const px=seg.p1.screen.x+seg.pad.offset*seg.p1.screen.w, pw=seg.p1.screen.w*0.34;
      const px2=seg.p2.screen.x+seg.pad.offset*seg.p2.screen.w, pw2=seg.p2.screen.w*0.34;
      poly(px-pw,seg.p1.screen.y, px+pw,seg.p1.screen.y, px2+pw2,seg.p2.screen.y, px2-pw2,seg.p2.screen.y,'rgba(0,229,255,0.75)');
      poly(px-pw*0.45,seg.p1.screen.y, px+pw*0.45,seg.p1.screen.y, px2+pw2*0.45,seg.p2.screen.y, px2-pw2*0.45,seg.p2.screen.y,'rgba(230,255,255,0.9)');
    }
    drawn.push(seg);
    clipY = seg.p1.screen.y;
  }
  // sprite + car pass (far -> near)
  for(let n=drawn.length-1;n>=0;n--){
    const seg = drawn[n];
    const scale = seg.p1.screen.scale;
    for(const sp of seg.sprites){
      const sx = seg.p1.screen.x + scale*sp.offset*ROAD_W*W/2;
      const sy = seg.p1.screen.y;
      if(sy>seg.clip+40) continue;
      ctx.save(); ctx.beginPath(); ctx.rect(0,0,W,seg.clip); ctx.clip();
      drawSprite(sp.kind, sx, sy, scale*W*2.05);
      ctx.restore();
    }
    if(seg.gantry){
      const gx=seg.p1.screen.x, gy=seg.p1.screen.y, gw=seg.p1.screen.w, u=scale*W*1.55;
      ctx.save(); ctx.beginPath(); ctx.rect(0,0,W,seg.clip); ctx.clip();
      ctx.fillStyle='#22242f';
      ctx.fillRect(gx-gw*1.28,gy-190*u,10*u,190*u);
      ctx.fillRect(gx+gw*1.28-10*u,gy-190*u,10*u,190*u);
      ctx.fillStyle='#17102e'; roundRect(gx-gw*1.34,gy-232*u,gw*2.68,52*u,8*u); ctx.fill();
      ctx.strokeStyle='#ffe45e'; ctx.lineWidth=Math.max(1,3*u);
      roundRect(gx-gw*1.34,gy-232*u,gw*2.68,52*u,8*u); ctx.stroke();
      ctx.fillStyle='#fff'; ctx.textAlign='center';
      ctx.font=`900 ${34*u}px "Segoe UI",Arial`;
      if(u>0.25) ctx.fillText('🏁 SUNSET CIRCUIT', gx, gy-196*u);
      ctx.restore();
    }
    if(seg.coin && seg.coin.takenLap!==player.lap){
      const cx=seg.p1.screen.x+seg.coin.offset*seg.p1.screen.w;
      const cy=seg.p1.screen.y-scale*W*26;
      const r=Math.max(1.5,scale*W*15)*(0.75+0.25*Math.sin(stateTime*6+seg.index));
      if(cy<seg.clip){
        const g=ctx.createRadialGradient(cx-r*0.3,cy-r*0.3,r*0.1,cx,cy,r);
        g.addColorStop(0,'#fff6c8'); g.addColorStop(0.6,'#ffd740'); g.addColorStop(1,'#e89b00');
        ctx.fillStyle=g; ctx.beginPath(); ctx.arc(cx,cy,r,0,7); ctx.fill();
        ctx.strokeStyle='rgba(160,100,0,0.8)'; ctx.lineWidth=Math.max(1,r*0.14); ctx.stroke();
        ctx.fillStyle='#a86e00'; ctx.textAlign='center';
        ctx.font=`900 ${r*1.25}px Arial`; if(r>6) ctx.fillText('★',cx,cy+r*0.44);
      }
    }
    for(const c of (state==='title'?[]:seg.cars)){
      const pct = ((c.dist%SEG_LEN)/SEG_LEN);
      const cScale = lerp(seg.p1.screen.scale, seg.p2.screen.scale, pct);
      const cx = lerp(seg.p1.screen.x, seg.p2.screen.x, pct) + cScale*c.offset*ROAD_W*W/2;
      const cy = lerp(seg.p1.screen.y, seg.p2.screen.y, pct);
      const cw = cScale*ROAD_W*W/2*0.58;
      if(cy>seg.clip+6 || cw<4) continue;
      ctx.save(); ctx.beginPath(); ctx.rect(0,0,W,seg.clip+4); ctx.clip();
      drawKart(cx, cy, clamp(cw,4,340), c.color,
               {label:c.name, number:String(cars.indexOf(c)+2), bounce:Math.sin(stateTime*22+c.wobble*9)*Math.min(2,cw*0.008)});
      ctx.restore();
      if(cw>46){ // name plate
        ctx.font='700 13px "Segoe UI",Arial'; ctx.textAlign='center';
        const tw=ctx.measureText(c.name).width+16;
        ctx.fillStyle='rgba(12,8,28,0.62)';
        roundRect(cx-tw/2, cy-cw*0.72-24, tw, 19, 9); ctx.fill();
        ctx.fillStyle='#fff'; ctx.fillText(c.name,cx,cy-cw*0.72-10);
      }
    }
    // fog
    if(seg.fog<0.98){
      ctx.fillStyle=`rgba(238,140,120,${(1-seg.fog)*0.34})`;
      ctx.fillRect(0,seg.p2.screen.y,W,seg.p1.screen.y-seg.p2.screen.y);
    }
  }

  // speed lines while boosting
  if(player.boost>0 && state==='race'){
    ctx.strokeStyle='rgba(255,255,255,0.35)'; ctx.lineWidth=3;
    for(let i=0;i<14;i++){
      const a=Math.random()*Math.PI*2, r1=240+Math.random()*260;
      const cx=W/2+Math.cos(a)*r1*1.5, cy=H*0.62+Math.sin(a)*r1*0.42;
      ctx.beginPath(); ctx.moveTo(cx,cy);
      ctx.lineTo(cx+Math.cos(a)*70,cy+Math.sin(a)*36); ctx.stroke();
    }
    const vg=ctx.createRadialGradient(W/2,H/2,H*0.42,W/2,H/2,H*0.85);
    vg.addColorStop(0,'rgba(0,229,255,0)'); vg.addColorStop(1,'rgba(0,180,255,0.20)');
    ctx.fillStyle=vg; ctx.fillRect(0,0,W,H);
  }

  drawParticles();

  // player kart
  const speedPct = player.speed/MAX_SPEED;
  const bounce = Math.sin(stateTime*26)*speedPct*2.2 + (player.offroad?Math.sin(stateTime*47)*3.4:0);
  drawKart(W/2 + player.steer*14, H-10, 292, '#ff2e4d',
           {label:'YOU', tilt:player.steer, bounce});

  drawHUD();
  if(state==='title') drawTitle();
  if(state==='countdown') drawCountdown();
  if(state==='finished') drawFinish();
  if(paused) drawCentered('PAUSED','Press P to resume');
  if(messageTime>0 && state==='race'){
    ctx.save(); ctx.globalAlpha=clamp(messageTime*2.2,0,1);
    ctx.font='900 54px "Segoe UI",Arial'; ctx.textAlign='center';
    ctx.lineWidth=9; ctx.strokeStyle='rgba(20,8,40,0.85)';
    ctx.strokeText(message,W/2,H*0.30);
    ctx.fillStyle='#ffe45e'; ctx.fillText(message,W/2,H*0.30);
    ctx.restore();
  }
}

function panel(x,y,w,h){
  ctx.fillStyle='rgba(14,8,34,0.74)'; roundRect(x,y,w,h,14); ctx.fill();
  ctx.strokeStyle='rgba(255,255,255,0.22)'; ctx.lineWidth=1.4;
  roundRect(x,y,w,h,14); ctx.stroke();
}
function drawHUD(){
  if(state==='title'||state==='finished') return;
  const pos = rankOf(player.dist);
  // position + lap (top-left)
  panel(22,20,196,104);
  ctx.textAlign='left'; ctx.fillStyle='#9fd8ff';
  ctx.font='800 15px "Segoe UI",Arial'; ctx.fillText('POSITION',40,48);
  ctx.fillStyle='#fff'; ctx.font='900 52px "Segoe UI",Arial';
  ctx.fillText(pos+'',38,102);
  ctx.font='800 24px "Segoe UI",Arial'; ctx.fillStyle='#ffe45e';
  ctx.fillText('/ '+(cars.length+1),104,102);
  panel(22,136,196,58);
  ctx.fillStyle='#9fd8ff'; ctx.font='800 14px "Segoe UI",Arial';
  ctx.fillText('LAP',40,160);
  ctx.fillStyle='#fff'; ctx.font='900 30px "Segoe UI",Arial';
  ctx.fillText(Math.min(player.lap,TOTAL_LAPS)+' / '+TOTAL_LAPS,92,168);
  // times (top-right)
  panel(W-272,20,250,104);
  ctx.textAlign='left'; ctx.fillStyle='#9fd8ff'; ctx.font='800 14px "Segoe UI",Arial';
  ctx.fillText('TIME',W-250,46); ctx.fillText('LAST LAP',W-250,78); ctx.fillText('BEST LAP',W-250,110);
  ctx.fillStyle='#fff'; ctx.font='800 21px "Consolas",monospace'; ctx.textAlign='right';
  ctx.fillText(fmtTime(raceTime),W-42,47);
  ctx.fillText(fmtTime(lastLap),W-42,79);
  ctx.fillStyle='#7CFC9A'; ctx.fillText(fmtTime(bestLap),W-42,111);
  // coins
  panel(W-272,136,250,46);
  ctx.textAlign='left'; ctx.fillStyle='#ffd740'; ctx.font='900 24px Arial';
  ctx.fillText('★',W-250,168);
  ctx.fillStyle='#fff'; ctx.font='800 20px "Segoe UI",Arial';
  ctx.fillText(player.coins+' coins',W-218,168);
  // race progress bar (top-center)
  const bw=430, bx=W/2-bw/2, by=34;
  panel(bx-16,18,bw+32,52);
  ctx.fillStyle='rgba(255,255,255,0.18)'; roundRect(bx,by+14,bw,8,4); ctx.fill();
  const total=trackLength*TOTAL_LAPS;
  for(const c of cars){
    const px=bx+bw*clamp(c.dist/total,0,1);
    ctx.fillStyle=c.color; ctx.beginPath(); ctx.arc(px,by+18,6,0,7); ctx.fill();
    ctx.strokeStyle='#fff'; ctx.lineWidth=1.4; ctx.stroke();
  }
  const px=bx+bw*clamp(player.dist/total,0,1);
  ctx.fillStyle='#ff2e4d'; ctx.beginPath(); ctx.arc(px,by+18,8.5,0,7); ctx.fill();
  ctx.strokeStyle='#fff'; ctx.lineWidth=2.2; ctx.stroke();
  ctx.fillStyle='#fff'; ctx.font='900 10px Arial'; ctx.textAlign='center';
  ctx.fillText('YOU',px,by+9);
  // speedometer (bottom-right)
  const kmh=Math.round(player.speed/MAX_SPEED*186);
  const cx=W-128, cy=H-104, r=82;
  ctx.fillStyle='rgba(14,8,34,0.74)'; ctx.beginPath(); ctx.arc(cx,cy,r+12,0,7); ctx.fill();
  ctx.strokeStyle='rgba(255,255,255,0.22)'; ctx.lineWidth=1.4; ctx.stroke();
  const a0=Math.PI*0.78, a1=Math.PI*2.22;
  ctx.lineCap='round';
  ctx.strokeStyle='rgba(255,255,255,0.20)'; ctx.lineWidth=11;
  ctx.beginPath(); ctx.arc(cx,cy,r-12,a0,a1); ctx.stroke();
  const frac=clamp(kmh/240,0,1);
  const grad=ctx.createLinearGradient(cx-r,cy,cx+r,cy);
  grad.addColorStop(0,'#2ed573'); grad.addColorStop(0.6,'#ffe45e'); grad.addColorStop(1,'#ff2e4d');
  ctx.strokeStyle=grad;
  ctx.beginPath(); ctx.arc(cx,cy,r-12,a0,a0+(a1-a0)*frac); ctx.stroke();
  ctx.fillStyle='#fff'; ctx.textAlign='center';
  ctx.font='900 46px "Segoe UI",Arial'; ctx.fillText(kmh+'',cx,cy+14);
  ctx.font='800 14px "Segoe UI",Arial'; ctx.fillStyle='#9fd8ff';
  ctx.fillText('km/h',cx,cy+38);
  if(player.boost>0){ ctx.fillStyle='#00e5ff'; ctx.font='900 17px "Segoe UI",Arial';
    ctx.fillText('⚡ BOOST',cx,cy-r+4); }
  // drift charge (bottom-left)
  if(player.drifting||player.drift>0){
    panel(22,H-86,220,52);
    ctx.textAlign='left'; ctx.fillStyle='#9fd8ff'; ctx.font='800 13px "Segoe UI",Arial';
    ctx.fillText('DRIFT CHARGE',38,H-62);
    ctx.fillStyle='rgba(255,255,255,0.18)'; roundRect(38,H-54,188,12,6); ctx.fill();
    ctx.fillStyle=player.drift>0.45?'#00e5ff':'#ffe45e';
    roundRect(38,H-54,188*clamp(player.drift/1.2,0,1),12,6); ctx.fill();
  }
  // controls hint
  ctx.textAlign='center'; ctx.fillStyle='rgba(255,255,255,0.55)';
  ctx.font='600 14px "Segoe UI",Arial';
  ctx.fillText('↑/W accelerate · ↓/S brake · ←→/AD steer · SHIFT drift · P pause · M mute',W/2,H-14);
}
function drawCentered(big,small){
  ctx.fillStyle='rgba(10,4,26,0.55)'; ctx.fillRect(0,0,W,H);
  ctx.textAlign='center'; ctx.fillStyle='#fff';
  ctx.font='900 72px "Segoe UI",Arial'; ctx.fillText(big,W/2,H/2);
  ctx.font='600 22px "Segoe UI",Arial'; ctx.fillStyle='#cfe6ff';
  ctx.fillText(small,W/2,H/2+46);
}
function drawCountdown(){
  const n=Math.ceil(countdown);
  const frac=countdown-Math.floor(countdown);
  ctx.save(); ctx.textAlign='center';
  ctx.translate(W/2,H*0.38); const s=1+(1-frac)*0.25; ctx.scale(s,s);
  ctx.font='900 150px "Segoe UI",Arial';
  ctx.lineWidth=16; ctx.strokeStyle='rgba(20,8,40,0.85)';
  ctx.strokeText(n+'',0,0);
  ctx.fillStyle=n===1?'#7CFC9A':'#ffe45e'; ctx.fillText(n+'',0,0);
  ctx.restore();
  // start lights
  for(let i=0;i<3;i++){
    ctx.fillStyle= i<4-n ? '#ff2e4d':'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(W/2+(i-1)*64,H*0.16,21,0,7); ctx.fill();
    ctx.strokeStyle='rgba(0,0,0,0.5)'; ctx.lineWidth=3; ctx.stroke();
  }
}
function drawTitle(){
  ctx.fillStyle='rgba(12,4,30,0.34)'; ctx.fillRect(0,0,W,H);
  ctx.textAlign='center';
  const bob=Math.sin(stateTime*2.2)*5;
  ctx.font='900 104px "Segoe UI",Arial';
  ctx.lineWidth=18; ctx.strokeStyle='rgba(24,6,44,0.9)';
  ctx.strokeText('TURBO KART GP',W/2,168+bob);
  const g=ctx.createLinearGradient(0,84,0,176);
  g.addColorStop(0,'#fff6c8'); g.addColorStop(0.5,'#ffb35c'); g.addColorStop(1,'#ff2e63');
  ctx.fillStyle=g; ctx.fillText('TURBO KART GP',W/2,168+bob);
  ctx.font='800 30px "Segoe UI",Arial'; ctx.fillStyle='#cfe6ff';
  ctx.fillText('🌇  S U N S E T   C I R C U I T  🌇',W/2,218+bob);
  // info card
  panel(W/2-330,258,660,252);
  ctx.fillStyle='#fff'; ctx.font='700 23px "Segoe UI",Arial';
  const lines=[
    '🏁  3 laps · 8 racers · beat BLAZE, NOVA and friends!',
    '🕹️  Arrows / WASD — drive      SHIFT / SPACE — drift',
    '⚡  Hit cyan boost pads, drift to charge a boost',
    '★  Grab star coins      P — pause      M — mute',
  ];
  lines.forEach((l,i)=>ctx.fillText(l,W/2,312+i*44));
  ctx.fillStyle='#ffe45e'; ctx.font='900 25px "Segoe UI",Arial';
  ctx.fillText('Drift through corners, release for a turbo burst!',W/2,488);
  // pulsing start prompt
  const a=0.65+0.35*Math.sin(stateTime*5);
  ctx.save(); ctx.globalAlpha=a;
  ctx.font='900 40px "Segoe UI",Arial';
  ctx.lineWidth=9; ctx.strokeStyle='rgba(20,8,40,0.9)';
  ctx.fillStyle='rgba(12,6,30,0.72)'; roundRect(W/2-360,552,720,58,29); ctx.fill();
  ctx.strokeText('PRESS ENTER OR CLICK TO RACE',W/2,592);
  ctx.fillStyle='#7CFC9A'; ctx.fillText('PRESS ENTER OR CLICK TO RACE',W/2,592);
  ctx.restore();
}
function drawFinish(){
  ctx.fillStyle='rgba(10,4,26,0.44)'; ctx.fillRect(0,0,W,H);
  const pos=finishOrder.findIndex(f=>f.name==='YOU')+1;
  ctx.textAlign='center';
  ctx.font='900 84px "Segoe UI",Arial';
  ctx.lineWidth=15; ctx.strokeStyle='rgba(20,8,40,0.9)';
  const title=pos===1?'🏆 VICTORY!':'FINISH P'+pos;
  ctx.strokeText(title,W/2,128);
  const g=ctx.createLinearGradient(0,58,0,132);
  g.addColorStop(0,'#fff6c8'); g.addColorStop(1,'#ff9a3c');
  ctx.fillStyle=g; ctx.fillText(title,W/2,128);
  // results table (finished first, then estimated by distance)
  const rows=[...finishOrder];
  const rest=cars.filter(c=>!c.finished).sort((a,b)=>b.dist-a.dist)
    .map(c=>({name:c.name,color:c.color,
      time:raceTime+(trackLength*TOTAL_LAPS-c.dist)/Math.max(1,c.speed), est:true}));
  const all=[...rows,...rest];
  panel(W/2-300,162,600,64+all.length*44);
  ctx.font='800 17px "Segoe UI",Arial'; ctx.fillStyle='#9fd8ff'; ctx.textAlign='left';
  ctx.fillText('POS',W/2-262,200); ctx.fillText('RACER',W/2-196,200);
  ctx.textAlign='right'; ctx.fillText('TIME',W/2+262,200);
  all.forEach((r,i)=>{
    const y=240+i*44, mine=r.name==='YOU';
    if(mine){ ctx.fillStyle='rgba(255,228,94,0.20)';
      roundRect(W/2-282,y-29,564,40,10); ctx.fill(); }
    ctx.textAlign='left'; ctx.font='900 24px "Segoe UI",Arial';
    ctx.fillStyle=i===0?'#ffe45e':'#fff'; ctx.fillText((i+1)+'',W/2-258,y);
    ctx.fillStyle=r.color; ctx.beginPath(); ctx.arc(W/2-206,y-8,10,0,7); ctx.fill();
    ctx.strokeStyle='#fff'; ctx.lineWidth=1.6; ctx.stroke();
    ctx.fillStyle=mine?'#ffe45e':'#fff'; ctx.fillText(r.name,W/2-186,y);
    ctx.textAlign='right'; ctx.font='800 22px "Consolas",monospace';
    ctx.fillText(fmtTime(r.time)+(r.est?' ~':''),W/2+262,y);
  });
  ctx.textAlign='center'; ctx.fillStyle='#cfe6ff'; ctx.font='700 22px "Segoe UI",Arial';
  ctx.fillText('Best lap '+fmtTime(bestLap)+'   ·   ★ '+player.coins+' coins',W/2,196+all.length*44+58);
  const a=0.65+0.35*Math.sin(stateTime*5);
  ctx.save(); ctx.globalAlpha=a;
  ctx.font='900 34px "Segoe UI",Arial'; ctx.fillStyle='#7CFC9A';
  ctx.fillText('PRESS ENTER TO RACE AGAIN',W/2,H-52);
  ctx.restore();
}

/* ---------------- main loop ---------------- */
resetRace();
// preview helpers for screenshots: ?demo=1&ff=seconds fast-forwards the race,
// ?screen=finish jumps to a results screen. Harmless in normal play.
if(params.has('demo')||params.has('screen')){
  startCountdown(); state='race'; countdown=0;
  const ff=parseFloat(params.get('ff')||'0');
  for(let t=0;t<ff;t+=1/60) update(1/60);
  if(params.get('screen')==='finish'){
    // fabricate a believable finish for the results screenshot
    player.dist=trackLength*TOTAL_LAPS; player.finished=true; player.lap=TOTAL_LAPS;
    raceTime=Math.max(raceTime,214.382); player.finishTime=raceTime;
    bestLap=68.914; lastLap=70.221; player.coins=Math.max(player.coins,17);
    finishOrder=[{name:'BLAZE',color:'#ff4757',time:raceTime-3.214},
                 {name:'YOU',color:'#ff2e4d',time:raceTime},
                 {name:'NOVA',color:'#5352ed',time:raceTime+2.870}];
    cars[0].finished=true; cars[1].finished=true;
    cars.forEach((c,i)=>{ if(!c.finished){ c.dist=trackLength*TOTAL_LAPS-(i+1)*5200; c.speed=MAX_SPEED*0.9; } });
    state='finished'; stateTime=0.4; spawnConfetti();
    for(let t=0;t<0.5;t+=1/60) updateParticles(1/60);
  }
  if(params.get('screen')==='title'){ resetRace(); }
}
let lastTs=performance.now(), acc=0;
function frame(ts){
  requestAnimationFrame(frame);
  let dt=(ts-lastTs)/1000; lastTs=ts;
  dt=Math.min(dt,0.1); acc+=dt;
  const step=1/60;
  while(acc>=step){ update(step); acc-=step; }
  render();
}
requestAnimationFrame(frame);

export {};
