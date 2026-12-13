import {originals,sheets} from './magi-frames.js';
import {magiAt,upcomingSheets} from './magi-motion.js';

export const STAGE={top:126,width:762,height:662};
const root=new URL('./assets/',import.meta.url);
async function loadImage(file) {
  const img=new Image();
  img.decoding='async';
  img.src=new URL(file,root).href;
  await img.decode();
  return img;
}
export async function loadMagi() {
  const entries=Object.keys(originals).map(k=>[k,'magi-'+k+'.png']);
  entries.push(['blink','magi-idle-blink.png'],['hair','magi-hair-drift.svg'],['cape','magi-cape-drift.svg']);
  return Object.fromEntries(await Promise.all(entries.map(async ([key,file])=>[key,await loadImage(file)])));
}
function surface(w,h) {
  const el=document.createElement('canvas');
  el.width=w;
  el.height=h;
  return el.getContext('2d');
}

// Only the current and next sequence are decoded. A slow or missing optional
// atlas must never block live polling or prevent the six main drawings from playing.
export class SheetCache {
  constructor(decode=loadImage) {
    this.decode=decode;
    this.slots=new Map();
    this.current='';
  }
  warm(pair) {
    const key=pair.join('/');
    if(this.current===key) return;
    this.current=key;
    for(const name of this.slots.keys()) if(!pair.includes(name)) this.slots.delete(name);
    for(const name of pair) {
      if(this.slots.has(name)) continue;
      const slot={};
      this.slots.set(name,slot);
      slot.loaded=this.decode('motion/'+name+'.webp')
        .then(img=>{slot.image=img;})
        .catch(()=>{slot.failed=true;});
    }
  }
  get(name) { return this.slots.get(name)?.image; }
}

// A part is cropped once at the display resolution. Only this small region
// swings around its root. The fixed layer is the exact complementary mask.
// [mask, bounds in the source drawing, pivot x/y, swing in radians, phase]
const parts={
  idle:[
    ['hair',[100,430,395,591],386,480,.050,0],
    ['hair',[787,435,416,650],860,500,.046,1.4],
    ['cape',[196,747,295,418],391,795,.063,2.1],
    ['cape',[744,745,335,437],833,800,.059,3.4]
  ],
  // In the action drawings only the loose ends trail the main gesture.
  craft:[[null,[13,510,247,366],230,583,.039,.4],[null,[985,516,268,343],1028,557,.038,2.2]],
  send:[[null,[24,409,312,380],302,502,.055,1.1]],
  watch:[[null,[27,649,277,424],273,673,.034,.7],[null,[906,690,232,403],916,721,.028,1.65]],
  joy:[[null,[60,566,249,327],289,587,.046,.5],[null,[946,536,292,335],964,575,.048,1.3]],
  wallet:[[null,[37,531,260,380],255,574,.035,1.6]]
};

function eyelids(blink,size) {
  const eyes=surface(size,size);
  eyes.scale(size/1254,size/1254);
  for(const [x,y,w,h] of [[545,371,62,47],[672,329,56,46]]) {
    eyes.save();
    eyes.translate(x,y);
    eyes.rotate(-24*Math.PI/180);
    eyes.scale(w,h);
    const gradient=eyes.createRadialGradient(0,0,0,0,0,1);
    gradient.addColorStop(0,'white');
    gradient.addColorStop(.78,'white');
    gradient.addColorStop(1,'transparent');
    eyes.fillStyle=gradient;
    eyes.fillRect(-1,-1,2,2);
    eyes.restore();
  }
  eyes.globalCompositeOperation='source-in';
  eyes.drawImage(blink,0,0);
  return eyes.canvas;
}

export function makeRig(images,pose,height) {
  const img=images[pose],scale=height/img.naturalHeight;
  const width=Math.round(img.naturalWidth*scale);
  const still=surface(width,height);
  still.imageSmoothingQuality='high';
  still.drawImage(img,0,0,width,height);
  const clean=surface(width,height);
  clean.drawImage(still.canvas,0,0);
  still.globalCompositeOperation='destination-out';
  if(pose==='idle') {
    // The remainder is (1-hair)*(1-cape). The two added layers have
    // opacity hair*(1-cape) and cape so the soft edges sum to one.
    still.drawImage(images.hair,0,0,width,height);
    still.drawImage(images.cape,0,0,width,height);
  }
  const pieces=parts[pose].map(([kind,bounds,px,py,swing,delay])=>{
    const [x,y,w,h]=bounds.map(n=>Math.round(n*scale));
    const mask=surface(w,h);
    if(kind) {
      mask.drawImage(images[kind],-x,-y,width,height);
      if(kind==='hair'){
        mask.globalCompositeOperation='destination-out';
        mask.drawImage(images.cape,-x,-y,width,height);
      }
    } else {
      mask.save();
      mask.scale(w/2,h/2);
      const edge=mask.createRadialGradient(1,1,.22,1,1,1);
      edge.addColorStop(0,'white');
      edge.addColorStop(1,'transparent');
      mask.fillStyle=edge;
      mask.fillRect(0,0,2,2);
      mask.restore();
    }
    if(!kind) still.drawImage(mask.canvas,x,y);
    return {x,y,w,h,px:px*scale-x,py:py*scale-y,
      swing,delay,kind,mask:mask.canvas,work:surface(w,h)};
  });
  const result=surface(width,height);
  const blinkLayer=pose==='idle'?eyelids(images.blink,width):null;
  return (time,wind,blink)=>{
    if(!wind && !blink) return clean.canvas;
    result.clearRect(0,0,width,height);
    result.drawImage(still.canvas,0,0);
    result.globalCompositeOperation='lighter';
    for(const p of pieces) {
      const {work,x,y,w,h,px,py,delay}=p;
      const phase=time*(p.kind==='cape'?1.37:1.1)+delay;
      const angle=wind*p.swing*(.72*Math.sin(phase)+.28*Math.sin(phase*1.78-.5));
      work.clearRect(0,0,w,h);
      work.save();
      work.translate(px,py);
      work.rotate(angle);
      work.translate(-px,-py);
      work.drawImage(clean.canvas,-x,-y);
      work.restore();
      work.globalCompositeOperation='destination-in';
      work.drawImage(p.mask,0,0);
      work.globalCompositeOperation='source-over';
      result.drawImage(work.canvas,x,y);
    }
    result.globalCompositeOperation='source-over';
    if(blinkLayer && blink>0) {
      result.globalAlpha=blink;
      result.drawImage(blinkLayer,0,0);
      result.globalAlpha=1;
    }
    return result.canvas;
  };
}

// The canvas sits in the same SVG plane as the previous character, between
// the floor and the particles/coins. No layout reads in the animation loop.
export class MagiPainter {
  constructor(canvas,images) {
    this.images=images;
    this.canvas=canvas;
    this.ctx=canvas.getContext('2d');
    this.cache=new SheetCache();
    this.rigs=new Map();
    this.resize(1);
  }
  resize(scale) {
    const factor=Math.max(.35, Math.min(1.75,scale));
    const width=Math.round(STAGE.width*factor);
    if (this.canvas.width===width && this.factor) return;
    this.factor=width/STAGE.width;
    this.canvas.width=width;
    this.canvas.height=Math.round(STAGE.height*this.factor);
    this.rigs.clear();
    this.lastStill=null;
  }
  rig(pose){
    let draw=this.rigs.get(pose);
    if(!draw) {
      // A full set of offscreen canvases is expensive on high DPI screens.
      // Keep idle ready for the next loop, plus the current action.
      if(pose!=='idle'){
        for(const key of this.rigs.keys()) if(key!=='idle') this.rigs.delete(key);
      }
      draw=makeRig(this.images,pose,Math.round(570*this.factor));
      this.rigs.set(pose,draw);
    }
    return draw;
  }
  draw(t,ambient,hasReward,reduced){
    const m=magiAt(t,ambient,hasReward,reduced);
    if(!reduced) this.cache.warm(upcomingSheets(t,hasReward));
    if(reduced && this.lastStill===m.pose) return m;
    this.lastStill=reduced?m.pose:null;
    const sheet=m.sheet && this.cache.get(m.sheet);
    const [sx,sy,w,h,ax,ay]=sheet?sheets[m.sheet][m.index]:originals[m.pose];
    const scale=m.h/ay;
    const ctx=this.ctx;
    ctx.clearRect(0,0,this.canvas.width,this.canvas.height);
    ctx.save();
    ctx.scale(this.factor,this.factor);
    ctx.translate(m.x,m.y-STAGE.top);
    ctx.rotate(m.angle*Math.PI/180);
    const left=-ax*scale,top=-m.h;
    if(sheet) {
      ctx.drawImage(sheet,sx,sy,w,h,left,top,w*scale,h*scale);
    } else {
      const frame=this.rig(m.pose)(ambient,m.wind,m.blink);
      ctx.drawImage(frame,left,top,w*scale,h*scale);
    }
    ctx.restore();
    return m;
  }
}
