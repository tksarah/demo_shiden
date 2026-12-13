// The show clock chooses drawings. The ambient clock is continuous across
// idle, a new live record, and the next record in a queue.
const clamp = n => Math.max(0, Math.min(n, 1));
const mix = (a,b,u) => a+(b-a)*u;
function ease(n) {
  const u=clamp(n);
  return u*u*(3-2*u);
}
function pulse(t,a,peak,b) {
  return t<peak ? ease((t-a)/(peak-a)) : 1-ease((t-peak)/(b-peak));
}
export const FLOOR=738;

// Tracks use world coordinates. Each switch has four distinct drawings.
// Keep network and wallet events authoritative even if a frame is skipped.
const steps=[
  ['prepare',1.32,1.84,'idle','craft'],
  ['cast',8.68,9.16,'craft','send'],
  ['follow',14.68,15.26,'send','watch']
];
const rewarded=[
  ...steps,
  ['delight',29,29.52,'watch','joy'],
  ['gather',35.94,36.58,'joy','wallet'],
  ['rise',41.75,42.4,'wallet','idle']
];
const unrewarded=[...steps,['relax',29,29.57,'watch','idle']];
const standing={
  idle:[392,565], craft:[363,565], send:[366,554],
  watch:[374,565], joy:[380,563], wallet:[392,493]
};

function sequenceAt(t,hasReward,reduced) {
  if (reduced) {
    const pose=t<1.6?'idle':t<9?'craft':t<15?'send':t<29?'watch':
      !hasReward?'idle':t<36?'joy':t<42?'wallet':'idle';
    return {pose,x:standing[pose][0],h:standing[pose][1]};
  }
  let pose='idle';
  for (const [name,start,end,from,to] of hasReward?rewarded:unrewarded) {
    if (t<start) break;
    if (t<end) {
      const progress=(t-start)/(end-start);
      const u=mix(progress,ease(progress),.28);
      const index=Math.round(5*u)-1;
      const transitioning=index>=0 && index<4;
      return {
        pose:u<.5?from:to,
        sheet:transitioning?name:null, index:transitioning?index:null,
        x:mix(standing[from][0],standing[to][0],ease(u)),
        h:mix(standing[from][1],standing[to][1],ease(u))
      };
    }
    pose=to;
  }
  return {pose,x:standing[pose][0],h:standing[pose][1]};
}

// Ankle compression and a short flight with a single apex. The hair trails
// the lift and settles after the boots have touched down.
function jumpAt(t) {
  const bend=pulse(t,32.04,32.25,32.43);
  const land=pulse(t,33.02,33.19,33.43);
  const flight=clamp((t-32.4)/.72);
  const arc=4*flight*(1-flight);
  const index=t<32.14?0:t<32.33?1:t<32.49?2:t<33.01?3:t<33.13?2:t<33.27?1:0;
  return {index,bend,land,arc};
}

export function magiAt(t,ambient,hasReward=true,reduced=false) {
  const m=sequenceAt(t,hasReward,reduced);
  m.y=FLOOR;
  m.angle=0;
  m.blink=0;
  m.wind=0;
  m.lift=0;
  if (reduced) return m;

  if (m.pose==='idle' && !m.sheet) {
    // Blink only while the corresponding open-eyed drawing is visible.
    const eyeTime=ambient%13.7;
    for(const at of [2.8,7.15,7.51,12.1]){
      const elapsed=eyeTime-at;
      m.blink=Math.max(m.blink,ease(elapsed/.065)*(1-ease((elapsed-.105)/.11)));
    }
    m.wind=t<1.6?1-ease((t-1.05)/.33):ease((t-(hasReward?42.29:29.46))/.54);
    m.blink*=m.wind;
  }
  const lift=pulse(t,1.1,1.37,1.98);
  const cast=pulse(t,8.25,8.81,9.11);
  const throwArm=pulse(t,8.84,9.19,10.06);
  const gather=pulse(t,14.5,15.14,15.91);
  const breathe=ease((t-1.75)/.52)*(1-ease((t-7.95)/.6));
  const waiting=ease((t-15.3)/.7)*(1-ease((t-24)/1.15));
  const nod=pulse(t,24.92,25.32,26.13);
  m.angle=-.88*lift+.48*breathe*Math.sin(t*1.85)-1.74*cast+1.61*throwArm
    -.93*gather+.85*waiting*Math.sin((t-15.3)*1.38)+1.2*nod;
  m.h-=4*lift+5.5*cast+2.4*nod;
  if (m.pose!=='idle') m.wind=.5+.5*throwArm+.15*gather;
  if (hasReward && t>=32.04 && t<33.43) {
    const {index,bend,land,arc}=jumpAt(t);
    m.sheet='jump';
    m.index=index;
    m.h=563-26*bend-19*land-39*arc;
    m.lift=58*arc;
    m.y-=m.lift;
    m.angle+=1.25*arc-.6*land;
  }
  if (hasReward) {
    const reach=pulse(t,36.23,39.69,41.16);
    m.angle+=1.55*reach-.45*pulse(t,41.76,42.05,42.36);
    m.h-=6*reach;
  }
  return m;
}

// The palms and the descending fingertips have different paths. Follow
// them through the individual drawings instead of jumping to a bag arc.
export function palmAt(t,m,reduced=false) {
  if(reduced) return [327,395];
  const lift=m.lift;
  if(t<36){
    const bend=pulse(t,32.04,32.25,32.56)+pulse(t,32.96,33.19,33.43);
    return [327+lift*.06-bend*4,395-lift+(563-m.h)*.56+22*bend+lift*.29];
  }
  const points=[
    [36,327,395],[36.07,328,413],[36.19,501,531],
    [36.32,559,575],[36.45,583,627],[36.58,575,627]
  ];
  for(let i=1;i<points.length;i++) {
    const [a,x,y]=points[i-1], [b,x2,y2]=points[i];
    if(t<=b){
      const q=(t-a)/(b-a);
      return [mix(x,x2,q),mix(y,y2,q)];
    }
  }
  return [575,627];
}

export function depositAt(t,m,reduced=false){
  if(reduced) return [610,692];
  if(t<=36.58) return palmAt(t,m);
  const reach=ease((t-36.58)/2.35);
  const drop=clamp((t-38.93)/1.07);
  return [575+8*reach+27*ease(drop),627+10*reach+55*drop*drop];
}

export function upcomingSheets(t,hasReward){
  if(t<1.84)return ['prepare','cast'];
  if(t<9.16)return ['cast','follow'];
  if(t<15.26)return ['follow',hasReward?'delight':'relax'];
  if(!hasReward)return t<29.57?['relax','prepare']:['prepare','cast'];
  if(t<29.52)return ['delight','jump'];
  if(t<33.43)return ['jump','gather'];
  if(t<36.58)return ['gather','rise'];
  return ['rise','prepare'];
}
