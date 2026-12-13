import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ShowEngine,LOOP_MS,DEMO_REWARD} from '../dist/engine.js';
import {magiAt,upcomingSheets,palmAt,depositAt,FLOOR} from '../dist/magi-motion.js';
import {originals,sheets} from '../dist/magi-frames.js';
import {SheetCache,STAGE} from '../dist/magi-canvas.js';
import {buildWorld} from '../dist/world.js';

function timeline(fps=60,hasReward=true,reduced=false){
  return Array.from({length:45*fps+1},(_,i)=>magiAt(i/fps,10+i/fps,hasReward,reduced));
}

test('all 32 drawings have transparent WebP assets and disjoint source rectangles',()=>{
  assert.equal(Object.keys(sheets).length,8);
  for(const [name,frames] of Object.entries(sheets)){
    const raw=readFileSync(new URL('../dist/assets/motion/'+name+'.webp',import.meta.url));
    assert.equal(raw.toString('ascii',8,16),'WEBPVP8X');
    assert.ok(raw[20]&16);
    const width=raw.readUIntLE(24,3)+1,height=raw.readUIntLE(27,3)+1;
    assert.equal(frames.length,4);
    for(const [i,[x,y,w,h,ax,ay]] of frames.entries()){
      assert.ok(x>=0&&x+w<=width&&y>=0&&y+h<=height,name);
      assert.ok(ax>0&&ax<w&&ay>0&&ay<=h,name);
      for(const [u,v,b,c] of frames.slice(0,i)){
        assert.ok(x+w<=u||u+b<=x||y+h<=v||v+c<=y,name);
      }
    }
  }
});

test('the same steps play at 30, 60 and 120 Hz independently of missed frames',()=>{
  for(const fps of [30,60,120]){
    const seq=timeline(fps);
    const names=[];
    for(const [i,m] of seq.entries()){
      if(!m.sheet)continue;
      assert.ok(upcomingSheets(i/fps,true).includes(m.sheet));
      if(names.at(-1)!==m.sheet)names.push(m.sheet);
    }
    assert.deepEqual(names,['prepare','cast','follow','delight','jump','gather','rise']);
    for(const name of names){
      const indices=seq.filter(m=>m.sheet===name).map(m=>m.index);
      assert.deepEqual(indices.filter((x,i)=>!i||x!==indices[i-1]),
        name==='jump'?[0,1,2,3,2,1,0]:[0,1,2,3]);
    }
    for(const t of [0,1.5,9,15,25,29,32.5,36,42,45]){
      assert.deepEqual(seq[t*fps],magiAt(t,10+t));
    }
  }
});

test('zero reward uses a quiet return without a jump or purse sequence',()=>{
  const seq=timeline(60,false);
  assert.deepEqual([...new Set(seq.filter(m=>m.sheet==='relax').map(m=>m.index))],[0,1,2,3]);
  assert.ok(seq.every(m=>!['wallet','joy'].includes(m.pose)&&m.lift===0));
  assert.ok(seq.slice(30*60).every(m=>m.pose==='idle'&&!m.sheet));
  assert.ok(upcomingSheets(27,false).includes('relax'));
});

test('each rotated drawing fits on the character canvas, with a stable floor',()=>{
  for(const reward of [true,false]){
    const seq=timeline(120,reward);
    for(const [i,m] of seq.entries()){
      const [, ,w,h,ax,ay]=m.sheet?sheets[m.sheet][m.index]:originals[m.pose];
      const rad=m.angle*Math.PI/180, scale=m.h/ay;
      for(const x of [-ax,w-ax])for(const y of [-ay,h-ay]){
        const left=m.x+(x*Math.cos(rad)-y*Math.sin(rad))*scale;
        const top=m.y+(x*Math.sin(rad)+y*Math.cos(rad))*scale;
        assert.ok(left>=0&&left<=STAGE.width&&top>=STAGE.top&&top<=STAGE.top+STAGE.height,
          m.pose+' '+i/120+' '+left+' '+top);
      }
      if(i/120<=32.4||i/120>=33.12||!reward)assert.equal(m.y,FLOOR);
    }
  }
});

test('idle is registered, blink and breeze share the ambient clock through a loop',()=>{
  for(const ambient of [0,2.8,2.88,3.2,7.51,48.4]){
    const m=magiAt(0,ambient,false);
    assert.deepEqual([m.x,m.y,m.angle,m.h],[392,FLOOR,0,565]);
    assert.deepEqual(m,magiAt(45,ambient,true));
    assert.deepEqual(m,magiAt(0,ambient,true));
  }
  assert.equal(magiAt(0,2.88).blink,1);
  assert.equal(magiAt(0,3.2).blink,0);
  const world=buildWorld();
  assert.doesNotMatch(world,/feTurbulence|feDisplacementMap|idle-breeze/);
  assert.equal((world.match(/<canvas\b/g)||[]).length,1);
});

test('one takeoff, one apex, one landing and a continuous coin handoff',()=>{
  const m=t=>magiAt(t,t),p=t=>t<36?palmAt(t,m(t)):depositAt(t,m(t));
  assert.ok(m(32.25).h<m(32).h&&m(33.19).h<m(33.5).h);
  assert.equal(m(32.4).lift,0);
  assert.ok(Math.abs(m(32.76).lift-58)<.0001);
  assert.ok(m(33.12).lift<.0001);
  assert.ok(p(32.76)[1]<p(32)[1]);
  assert.deepEqual(p(36),palmAt(36,m(36)));
  assert.deepEqual(p(36.58),[575,627]);
  assert.deepEqual(p(40),[610,692]);
  let [x,y]=p(32);
  for(let i=32001;i<=40000;i++){
    const next=p(i/1000);
    assert.ok(Math.hypot(x-next[0],y-next[1])<2,'coin jumped at '+i);
    [x,y]=next;
  }
});

test('reduced motion selects original stills with no jump, flutter or blink',()=>{
  const seq=timeline(60,true,true);
  assert.ok(seq.every(m=>!m.sheet&&m.wind===0&&m.blink===0&&m.y===FLOOR&&m.angle===0));
  assert.deepEqual([...new Set(seq.map(m=>m.pose))],['idle','craft','send','watch','joy','wallet']);
  assert.deepEqual(depositAt(37,seq[37*60],true),[610,692]);
});

test('pause and consecutive 45 second screenings preserve timing and the single reward',()=>{
  const engine=new ShowEngine();
  assert.equal(LOOP_MS,45000);
  engine.advance(32760);
  const position=()=>magiAt(engine.elapsed/1000,engine.elapsed/1000);
  const frozen=position();
  engine.paused=true;
  engine.advance(120000);
  assert.deepEqual(position(),frozen);
  engine.paused=false;
  engine.advance(LOOP_MS-32760);
  assert.equal(position().pose,'idle');
  assert.equal(engine.stowedCount,1);
  assert.equal(engine.walletTotal,BigInt(DEMO_REWARD));
  engine.advance(LOOP_MS);
  assert.equal(engine.walletTotal,BigInt(DEMO_REWARD)*2n);
  assert.equal(engine.stowedCount,2);
});

test('only current and upcoming sheets stay in the cache and a failed decode is optional',async()=>{
  const calls=[];
  const cache=new SheetCache(async name=>{
    calls.push(name);
    if(name==='motion/cast.webp')throw Error('offline');
    return name;
  });
  for(const t of [0,0,.5,1.63,1.83])cache.warm(upcomingSheets(t,true));
  await Promise.all([...cache.slots.values()].map(s=>s.loaded));
  assert.equal(calls.length,2);
  assert.equal(cache.get('cast'),undefined);
  assert.equal(cache.get('prepare'),'motion/prepare.webp');
  cache.warm(upcomingSheets(2,true));
  assert.equal(calls.length,3);
  assert.equal(cache.get('prepare'),undefined);
  for(let i=0;i<450;i++){
    cache.warm(upcomingSheets(i/10,true));
    assert.ok(cache.slots.size<=2);
  }
});
