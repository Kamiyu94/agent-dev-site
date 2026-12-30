// Isometric office and its hooded residents, drawn as smooth vector shapes.
// All coordinates are in a 420 x 280 scene and scale to any canvas size.
export const W = 420;
export const H = 280;
const ORIGIN_X = 204;
const ORIGIN_Y = 78;
const HALF_W = 18;
const HALF_H = 9;
const WALL = 60;

// Keep the first four seats fixed when the outer rows open up.
export const DESKS = [
  [2.6,3.25], [2.6,6.55], [5.45,3.25], [5.45,6.55],
  [2.6,1.15], [2.6,8.75], [5.45,1.15], [5.45,8.75]
].map(([gx,gy],id)=>({id,label:'座位 '+(id+1),gx,gy,seatGx:gx-0.45,seatGy:gy}));

// One cushion each, so everyone who rests has a place to sit.
export const LOUNGE_SPOTS = [
  [7.8,2.75], [7.8,6.75], [7.8,4.75], [7.8,8.75],
  [9.25,1.95], [9.25,7.8], [9.25,3.85], [9.25,5.8]
].map(([gx,gy])=>({gx,gy}));

export const desksFor = count => DESKS.slice(0,count > 4 ? DESKS.length : 4);

// The same polyline works in either direction, even if status changes mid-walk.
const routes = DESKS.map(({seatGx:x,seatGy:y},i)=>{
  const {gx,gy} = LOUNGE_SPOTS[i];
  const points = [[x,y],[x-0.76,y],[x-0.76,4.85],[6.52,4.85],[6.52,gy],[gx,gy]];
  const lengths = points.slice(1).map(([u,v],j)=>Math.hypot(u-points[j][0],v-points[j][1]));
  return {points,lengths,total:lengths.reduce((a,b)=>a+b,0)};
});

// Put someone straight where their status says they are, without the walk.
export function placeAgent(a) {
  const {points,total} = routes[a.deskIdx];
  a.distance = a.status === 'idle' ? total : 0;
  [a.gx,a.gy] = a.status === 'idle' ? points.at(-1) : points[0];
  a.walk = null;
}

// Grid units per frame at 30 fps.
const STROLL = 0.055;
const JOG = STROLL*2;

export function moveAgent(a) {
  const prevX = a.gx, prevY = a.gy;
  const {points,lengths,total} = routes[a.deskIdx];
  const target = a.status === 'idle' ? total : 0;
  const current = a.distance ?? (a.gx >= 7 ? total : 0);
  // Live sessions jog back to work, about 5 seconds from the farthest cushion.
  const pace = a.observed && target===0 ? JOG : STROLL;
  a.distance = Math.abs(target-current)<=pace ? target : current+Math.sign(target-current)*pace;
  let remaining = a.distance;
  for (let i=0;i<lengths.length;i++) {
    if (remaining <= lengths[i] || i===lengths.length-1) {
      const [x,y] = points[i], [u,v] = points[i+1];
      const ratio = remaining/lengths[i];
      a.gx = x+(u-x)*ratio;
      a.gy = y+(v-y)*ratio;
      break;
    }
    remaining -= lengths[i];
  }
  const dx = a.gx-prevX, dy = a.gy-prevY;
  const arrived = a.distance===target;
  if (arrived) a.walk = null;
  else {
    // Keep one orientation on the frame that crosses a corner.
    const alongX = Math.abs(dx)>=Math.abs(dy);
    const phase = (a.walk?.phase ?? 0) + Math.abs(a.distance-current)*2*Math.PI/0.76;
    a.walk = {right:alongX ? dx>0 : dy<0, away:alongX ? dx<0 : dy<0, phase};
  }
  return arrived;
}

export function iso(gx, gy, gz = 0) {
  return {x: ORIGIN_X + (gx - gy) * HALF_W, y: ORIGIN_Y + (gx + gy) * HALF_H - gz};
}

const INK = '#3a3557';
const TAU = Math.PI*2;

// Each tool has its own costume, so you can tell who is who at a glance.
const LOOKS = {
  cat:   {main:'#f7a968', shade:'#e08748', belly:'#ffe9d2', hair:'#7b4a33', inner:'#ffc9b8'},
  bear:  {main:'#86aeea', shade:'#5f88cc', belly:'#e3eeff', hair:'#39365a', inner:'#c9ddff'},
  bunny: {main:'#cdb8f4', shade:'#a58cda', belly:'#f5efff', hair:'#6a4a7a', inner:'#ffc6d9'},
  frog:  {main:'#93d3a2', shade:'#66b07b', belly:'#eafbe6', hair:'#4c4038', inner:'#ffffff'},
  chick: {main:'#ffdb6e', shade:'#eab23f', belly:'#fff6d8', hair:'#8a5a34', inner:'#ff9d5c'}
};
const SCARVES = ['#ef6a7a','#142356','#38b2a3','#ffbf00','#8f6bd8','#f08a3c','#3f8fd6','#5da84f'];

export function lookOf(a) {
  const name = `${a.name} ${a.model}`.toLowerCase();
  const kind = /claude/.test(name) ? 'cat' : /codex/.test(name) ? 'bear' : /gemini/.test(name) ? 'bunny' : /gpt/.test(name) ? 'frog' : 'chick';
  return {kind,...LOOKS[kind],scarf:SCARVES[(a.deskIdx || 0) % SCARVES.length]};
}

function shape(c, fill, path, line = INK, width = 0.8) {
  c.beginPath();
  path();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (line) { c.strokeStyle = line; c.lineWidth = width; c.stroke(); }
}
const oval = (c,fill,x,y,rx,ry,line,width,rot=0)=>shape(c,fill,()=>c.ellipse(x,y,rx,ry,rot,0,TAU),line,width);
const pill = (c,fill,x,y,w,h,r,line,width)=>shape(c,fill,()=>c.roundRect(x,y,w,h,r),line,width);
function limb(c,color,width,...pts) {
  for (const [col,w] of [[INK,width+1.5],[color,width]]) {
    c.beginPath();
    c.moveTo(...pts[0]);
    if (pts.length===3) c.quadraticCurveTo(...pts[1],...pts[2]);
    else c.lineTo(...pts[1]);
    c.strokeStyle = col;
    c.lineWidth = w;
    c.stroke();
  }
}

function ears(c, look, back) {
  const {kind,main,inner} = look;
  for (const s of [-1,1]) {
    if (kind==='cat') {
      shape(c,main,()=>{c.moveTo(s*9.4,-25);c.quadraticCurveTo(s*10.6,-33,s*8.8,-34.4);c.quadraticCurveTo(s*5.6,-33.4,s*2.6,-30)});
      if (!back) shape(c,inner,()=>{c.moveTo(s*8.4,-28);c.lineTo(s*8.3,-32.2);c.lineTo(s*5.2,-30.3);c.closePath()},null);
    } else if (kind==='bear') {
      oval(c,main,s*7.6,-29.6,3.5,3.4);
      if (!back) oval(c,inner,s*7.7,-29.6,1.8,1.7,null);
    } else if (kind==='bunny') {
      oval(c,main,s*4.6,-35.2,2.7,7.2,INK,0.8,s*0.16);
      if (!back) oval(c,inner,s*4.6,-35,1.2,4.8,null,0,s*0.16);
    } else if (kind==='frog') {
      oval(c,main,s*5.6,-30.4,3.4,3.3);
      if (!back) { oval(c,'#fff',s*5.7,-30.7,2,2,null); oval(c,INK,s*5.7+0.4,-30.5,1.05,1.2,null); }
    }
  }
  if (kind==='chick') shape(c,look.shade,()=>{
    c.moveTo(-1.6,-30); c.quadraticCurveTo(-4.5,-34,-1.8,-35); c.quadraticCurveTo(-0.6,-34.8,0,-33);
    c.quadraticCurveTo(1,-37,3,-35.6); c.quadraticCurveTo(4,-33,1.6,-30);
  });
}

function face(c, look, mood, t) {
  const eyes = mood==='sleep' ? 'closed' : mood==='error' ? 'dizzy' : mood==='happy' ? 'smile' : (t % 118 < 5 ? 'closed' : 'open');
  oval(c,'#ffe3cc',0.9,-20,7.9,6.7,look.shade,0.9);
  // Fringe
  c.save();
  c.beginPath(); c.ellipse(0.9,-20,7.5,6.3,0,0,TAU); c.clip();
  shape(c,look.hair,()=>{
    c.moveTo(-9,-28); c.lineTo(10,-28); c.lineTo(9.4,-20.8);
    c.quadraticCurveTo(7.6,-21.4,6.9,-23.4); c.quadraticCurveTo(5,-21.8,2.6,-22.1);
    c.quadraticCurveTo(1.6,-22.7,1.4,-24); c.quadraticCurveTo(-1,-21.6,-4.6,-21.5); c.quadraticCurveTo(-6.2,-20.6,-7.4,-18); c.lineTo(-9,-18);
  },null);
  c.restore();
  const up = mood==='think' ? -0.7 : 0;
  for (const x of [-2.3,4.3]) {
    if (eyes==='open') {
      oval(c,'#2d2946',x,-18.7+up,1.25,1.65,null);
      oval(c,'#fff',x+0.45,-19.4+up,0.5,0.55,null);
    } else if (eyes==='dizzy') {
      shape(c,null,()=>{c.moveTo(x-1.2,-19.9);c.lineTo(x+1.2,-17.5);c.moveTo(x+1.2,-19.9);c.lineTo(x-1.2,-17.5)},'#2d2946',0.8);
    } else {
      const k = eyes==='smile' ? -1 : 1;
      shape(c,null,()=>{c.moveTo(x-1.5,-18.5);c.quadraticCurveTo(x,-18.5+k*1.7,x+1.5,-18.5)},'#2d2946',0.8);
    }
  }
  oval(c,'#ff9fa8aa',-4.3,-16.5,1.5,0.9,null);
  oval(c,'#ff9fa8aa',6.2,-16.5,1.5,0.9,null);
  if (mood==='ask') oval(c,'#b8475c',1,-15.6,1,1.2,null);
  else if (mood==='sleep') oval(c,'#c9636f',1,-15.8,0.7,0.6,null);
  else if (mood==='error') shape(c,null,()=>{c.moveTo(-0.4,-15);c.quadraticCurveTo(0.3,-16.2,1,-15.3);c.quadraticCurveTo(1.7,-14.6,2.4,-15.6)},'#8c3f52',0.7);
  else shape(c,null,()=>{c.moveTo(-0.2,-16.2);c.quadraticCurveTo(1,-14.8,2.2,-16.2)},'#8c3f52',0.7);
}

function head(c, look, mood, t, back) {
  ears(c,look,back);
  oval(c,look.main,0,-21.6,10.6,9.4);
  c.save();
  c.beginPath(); c.ellipse(0,-21.6,10.2,9,0,0,TAU); c.clip();
  oval(c,'#ffffff44',-3.5,-28.5,5,2.6,null);
  if (look.kind==='cat') for (const x of [-2.6,0,2.6]) pill(c,look.shade,x-0.6,-31,1.2,back?6:3.3,0.6,null);
  c.restore();
  if (!back) face(c,look,mood,t);
}

function mug(c,x,y,t) {
  pill(c,'#fff',x-1.7,y-3,3.4,3.4,0.8,INK,0.6);
  shape(c,null,()=>c.arc(x+2,y-1.4,0.9,-1.4,1.4),INK,0.6);
  for (const k of [0,1]) {
    const p = ((t+k*22)%44)/44;
    shape(c,null,()=>{c.moveTo(x-0.5+k,y-4-p*5);c.quadraticCurveTo(x+0.8+k,y-5-p*5,x-0.3+k,y-6.2-p*5)},`rgba(150,140,170,${0.6*(1-p)})`,0.6);
  }
}

// mood: type, think, ask, error, lost, rest, sleep, walk
export function drawBuddy(c, look, x, y, mood, t = 0, walk = null) {
  const back = !!walk?.away, flip = walk ? !walk.right : false;
  c.save();
  c.translate(x,y);
  c.lineCap = c.lineJoin = 'round';
  if (flip) c.scale(-1,1);
  const {main,shade,belly,scarf,kind} = look;
  const seated = mood==='rest' || mood==='sleep';
  const swing = walk ? Math.sin(walk.phase) : 0;
  const breath = Math.sin(t*(mood==='sleep' ? 0.05 : 0.09))*0.35;
  let bob = walk ? Math.abs(Math.cos(walk.phase))*1.5 : breath;

  // Tail
  if (kind==='cat') limb(c,main,2,[-5,-4],[-11,-3+Math.sin(t*0.08)],[-10.5,-10+Math.sin(t*0.08)*1.6]);
  else if (kind==='bunny') oval(c,'#fff',-6.4,-4.5,2.3,2.2);
  else if (kind!=='frog') oval(c,shade,-6,-4.8,1.8,1.7);

  if (seated) {
    for (const s of [-1,1]) { limb(c,shade,3.6,[s*2.8,-3],[s*4.4+1,0.2]); oval(c,belly,s*4.6+1.4,0.2,1.7,2); }
  } else for (const s of [-1,1]) {
    const step = swing*s*3.2, lift = walk ? Math.max(0,Math.cos(walk.phase)*s)*1.8 : 0;
    limb(c,shade,3.4,[s*2.6,-5],[s*2.6+step,-1.2-lift]);
  }
  c.translate(0,-bob);
  if (back) limb(c,shade,2.8,[5,-10],[6.2-swing*2.4,-5.6]);
  else limb(c,shade,2.8,[-5,-10],[-6.2+swing*2.4,-5.6]);
  shape(c,main,()=>{
    c.moveTo(-4.6,-13.5); c.bezierCurveTo(-7.8,-8,-7.4,-2,-4.4,-1.8); c.lineTo(4.4,-1.8); c.bezierCurveTo(7.4,-2,7.8,-8,4.6,-13.5); c.closePath();
  });
  if (!back) oval(c,belly,0.9,-6.4,3.9,4.1,null);

  // Arms tell the story: typing, chin on hand, hand up, holding cocoa.
  if (walk) limb(c,main,2.8,[back?-5:5,-10],[(back?-6.2:6.2)-swing*(back?-2.4:2.4),-5.6]);
  else if (mood==='type') {
    const a = Math.sin(t*0.9)*1, b = Math.cos(t*0.9)*1;
    limb(c,main,2.8,[-4.6,-10],[-1.5,-6],[3.2,-7.2+a]);
    limb(c,main,2.8,[4.9,-10],[7,-7.6],[8.2,-8.4+b]);
  } else if (mood==='ask') {
    limb(c,main,2.8,[4.6,-10.5],[12,-13],[12.6,-22+Math.sin(t*0.25)*1.6]);
    oval(c,'#ffe3cc',12.6,-23.6+Math.sin(t*0.25)*1.6,1.7,1.7);
  } else if (mood==='rest') {
    limb(c,main,2.8,[-4.6,-10],[-3,-6],[0.2,-7]);
    limb(c,main,2.8,[4.9,-10],[6.4,-6.6],[3.4,-7]);
    mug(c,1.8,-6.6,t);
  } else {
    limb(c,main,2.8,[-4.8,-10],[-5.4,-6.2]);
    limb(c,main,2.8,[4.9,-10],[5.8,-6.2]);
  }

  c.save();
  const tilt = mood==='sleep' ? 0.16+Math.sin(t*0.05)*0.03 : mood==='think' ? -0.09 : mood==='error' ? Math.sin(t*0.12)*0.05 : 0;
  c.translate(0,-13); c.rotate(tilt); c.translate(0,13+(mood==='sleep' ? 1 : 0));
  pill(c,scarf,-5.6,-14.6,11.2,3.4,1.7);
  if (!back) pill(c,scarf,-4.4,-12.6,2.7,4.8,1.1);
  head(c,look,mood,t,back);
  if (mood==='think') limb(c,main,2.6,[6.6,-9.5],[7,-14.2]);
  c.restore();
  c.restore();
}

// A face for the list on the right.
export function drawAvatar(canvas, look, mood) {
  const c = canvas.getContext('2d');
  c.setTransform(canvas.width/30,0,0,canvas.width/30,0,0);
  c.clearRect(0,0,30,30);
  c.lineCap = c.lineJoin = 'round';
  c.translate(15,look.kind==='bunny' ? 40.5 : 39.5);
  if (look.kind==='bunny') c.scale(0.88,0.88);
  head(c,look,mood,60,false);
}

export function createIsoRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const backdrop = document.createElement('canvas');
  let backdropKey = '';
  let c = ctx;
  let night = false;

  const line = (a,b,color,width=0.8)=>shape(c,null,()=>{c.moveTo(a.x,a.y);c.lineTo(b.x,b.y)},color,width);
  const quad = (pts,fill,stroke=null,width)=>shape(c,fill,()=>{pts.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath()},stroke,width);
  function box(gx,gy,gz,sx,sy,hz,[top,left,right],stroke=INK) {
    const p = (a,b,z)=>iso(gx+a*sx,gy+b*sy,gz+z*hz);
    c.lineJoin = 'round';
    quad([p(0,1,1),p(1,1,1),p(1,1,0),p(0,1,0)],left,stroke);
    quad([p(1,1,1),p(1,0,1),p(1,0,0),p(1,1,0)],right,stroke);
    quad([p(0,0,1),p(1,0,1),p(1,1,1),p(0,1,1)],top,stroke);
  }
  // Draw flat artwork on a wall or the floor, in scene units.
  function onWall(side,g,z,paint) {
    const p = side==='left' ? iso(0,g,z) : iso(g,0,z);
    c.save();
    c.transform(1,side==='left' ? -0.5 : 0.5,0,1,p.x,p.y);
    paint();
    c.restore();
  }
  function onFloor(paint) {
    c.save();
    c.transform(HALF_W,HALF_H,-HALF_W,HALF_H,ORIGIN_X,ORIGIN_Y);
    paint();
    c.restore();
  }
  const shadow = (gx,gy,rx,ry)=>{const p=iso(gx,gy);oval(c,'#4a37602e',p.x,p.y,rx,ry,null)};
  const star = (x,y,r,color)=>shape(c,color,()=>{
    for (let i=0;i<10;i++) {
      const a = -Math.PI/2+i*Math.PI/5, q = i%2 ? r*0.48 : r;
      c.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q);
    }
    c.closePath();
  },null);

  function drawShell(minutes) {
    const sky = c.createLinearGradient(0,0,0,H);
    sky.addColorStop(0,night ? '#1b2450' : '#eaf1ff');
    sky.addColorStop(1,night ? '#2a2c5e' : '#fdf3e4');
    c.fillStyle = sky;
    c.fillRect(0,0,W,H);
    for (let i=0;i<26;i++) {
      const x = (i*67+13)%W, y = (i*43+9)%H;
      if (night) oval(c,'#ffffff55',x,y,0.7,0.7,null);
      else oval(c,'#ffffff99',x,y,1.6+i%3,1.6+i%3,null);
    }
    oval(c,night ? '#0c123055' : '#8d7aa333',204,262,172,15,null);

    // Floor slab
    quad([iso(0,10),iso(10,10),iso(10,10,-9),iso(0,10,-9)],'#d79d76',INK,1);
    quad([iso(10,10),iso(10,0),iso(10,0,-9),iso(10,10,-9)],'#bd8263',INK,1);
    quad([iso(0,0),iso(10,0),iso(10,10),iso(0,10)],'#f6d9b0');
    onFloor(()=>{
      // Planks with staggered joints
      for (let i=0;i<20;i++) for (let j=-1;j<4;j++) {
        const x = Math.max(0,j*2.4+(i%3)*0.8), end = Math.min(7,j*2.4+(i%3)*0.8+2.4);
        if (end<=x) continue;
        c.fillStyle = ['#f8ddb6','#f3d3a6','#f6d8ae','#f9e1be'][(i*3+j*5+8)%4];
        c.fillRect(x,i*0.5,end-x,0.5);
        c.fillStyle = '#d9ad7d66';
        c.fillRect(x,i*0.5,end-x,0.025);
        c.fillRect(x,i*0.5,0.025,0.5);
      }
      // Soft carpet in the lounge
      c.fillStyle = '#bfe3d4';
      c.fillRect(7,0,3,10);
      c.fillStyle = '#d3eee2';
      for (let i=0;i<30;i++) for (let j=0;j<9;j++) if ((i+j)%2) { c.beginPath(); c.arc(7.18+j/3,0.17+i/3,0.045,0,TAU); c.fill(); }
      c.fillStyle = '#fff6df';
      c.fillRect(6.95,0,0.1,10);
      pill(c,'#fff3dc',7.3,1.35,2.45,8.2,0.7,null);
      pill(c,null,7.42,1.47,2.21,7.96,0.6,'#f3bfa9',0.06);
      // Mat under the desks
      pill(c,'#dfe6fb',1.35,0.35,5.05,9.35,0.6,null);
      pill(c,null,1.5,0.5,4.75,9.05,0.5,'#b9c7f0',0.05);
      // Sunlight from the window
      if (!night) for (const y of [3.05,5.05]) { c.fillStyle='#fffbe05c'; c.beginPath(); c.moveTo(0,y); c.lineTo(0,y+1.6); c.lineTo(3.4,y+2.5); c.lineTo(3.4,y+0.9); c.fill(); }
    });

    // Walls
    const T=0.24;
    quad([iso(0,0,WALL),iso(0,10,WALL),iso(0,10),iso(0,0)],'#fff0e0');
    quad([iso(0,0,WALL),iso(10,0,WALL),iso(10,0),iso(0,0)],'#ffe6d6');
    onWall('left',10,WALL,()=>{ c.fillStyle='#ffdfcf88'; for (let i=0;i<15;i++) c.fillRect(i*12,0,6,WALL); });
    onWall('right',0,WALL,()=>{ c.fillStyle='#ffd8c888'; for (let i=0;i<15;i++) c.fillRect(i*12+3,0,6,WALL); });
    for (const [side,g,fill,edge] of [['left',10,'#fffaf2','#ecd3bd'],['right',0,'#fbeee2','#e2c5ae']]) onWall(side,g,15,()=>{
      c.fillStyle = fill; c.fillRect(0,0,180,15);
      c.fillStyle = edge; c.fillRect(0,0,180,1); c.fillRect(0,12.6,180,0.8);
      for (let i=1;i<15;i++) c.fillRect(i*12,2.4,0.6,9);
    });
    quad([iso(-T,-T,WALL),iso(10,-T,WALL),iso(10,0,WALL),iso(0,0,WALL),iso(0,10,WALL),iso(-T,10,WALL)],'#fffdf8',INK,0.9);
    quad([iso(-T,10,WALL),iso(0,10,WALL),iso(0,10),iso(-T,10)],'#ecd3bd',INK,0.9);
    quad([iso(10,-T,WALL),iso(10,0,WALL),iso(10,0),iso(10,-T)],'#dcbda6',INK,0.9);
    line(iso(0,0),iso(0,0,WALL),'#d8b49a',0.9);
    line(iso(0,0),iso(0,10),'#c9a488',0.8);
    line(iso(0,0),iso(10,0),'#c9a488',0.8);

    // Little gallery and notes
    onWall('left',9.55,46,()=>{
      pill(c,'#c98f62',0,0,28,21,2,INK,0.8);
      pill(c,'#fff8ea',1.8,1.8,24.4,17.4,1,null);
      [['#ffb3ba',4,4],['#ffe08a',11,3.6],['#b5dcff',18,4.2],['#c4edc0',4.4,11.4],['#dccbff',11.4,11],['#ffcfa1',18.4,11.6]].forEach(([col,x,y])=>{
        pill(c,col,x,y,5.4,5.4,0.6,null);
        c.fillStyle='#3a355755'; c.fillRect(x+1,y+2,3.4,0.5); c.fillRect(x+1,y+3.4,2.4,0.5);
        oval(c,'#ef6a7a',x+2.7,y+0.4,0.6,0.6,null);
      });
    });
    onWall('right',1.75,50,()=>{
      pill(c,'#142356',0,0,68,17,8.5,INK,0.9);
      pill(c,null,1.6,1.6,64.8,13.8,6.9,'#ffbf00',0.8);
      star(8.2,8.6,3,'#ffbf00');
      star(59.8,8.6,3,'#ffbf00');
      c.fillStyle='#fff'; c.font='900 7.2px "Arial Rounded MT Bold",system-ui,sans-serif';
      c.textAlign='center'; c.textBaseline='middle';
      c.fillText('AGENT DEV',34,9);
    });
    // The clock shows the real time.
    onWall('right',6.5,44,()=>{
      oval(c,'#ffbf00',0,0,8.2,8.2,INK,0.8);
      oval(c,'#fffdf6',0,0,6.6,6.6,null);
      for (let i=0;i<12;i++) oval(c,'#b9a9b8',Math.sin(i*TAU/12)*5.4,-Math.cos(i*TAU/12)*5.4,0.35,0.35,null);
      const hand=(turn,len,w)=>shape(c,null,()=>{c.moveTo(0,0);c.lineTo(Math.sin(turn*TAU)*len,-Math.cos(turn*TAU)*len)},'#142356',w);
      hand(minutes/720,3.4,1.2); hand(minutes/60,5,0.8);
      oval(c,'#ef6a7a',0,0,0.9,0.9,null);
    });
    // Shelf above the coffee bar
    onWall('right',7.5,35,()=>{
      pill(c,'#d79d76',0,0,38,2.6,1.2,INK,0.7);
      [['#86aeea',3],['#ef6a7a',11],['#93d3a2',19]].forEach(([col,x])=>{ pill(c,col,x,-5,5,5,1.2,INK,0.7); shape(c,null,()=>c.arc(x+5.6,-2.6,1.2,-1.4,1.4),INK,0.7); });
      pill(c,'#fff',28.5,-3.6,6,3.6,1,INK,0.7);
      for (const [x,y] of [[29.5,-5.6],[32,-7],[34.4,-5.4]]) oval(c,'#7cc08a',x,y,2,1.7,INK,0.6);
    });
    // Bunting
    onWall('right',0.15,57,()=>{
      shape(c,null,()=>{c.moveTo(0,0);c.quadraticCurveTo(44,10,88,0);c.quadraticCurveTo(132,10,174,0)},'#a5899a',0.6);
      const cols=['#ff9fa8','#ffd86b','#93d3c0','#9fbdf0','#cdb8f4'];
      for (let i=0;i<15;i++) {
        const x=6+i*11.6, u=(x%87)/87, y=u*(1-u)*20;
        shape(c,cols[i%5],()=>{c.moveTo(x-2.8,y);c.lineTo(x+2.8,y);c.lineTo(x,y+5);c.closePath()},null);
      }
    });
  }

  function drawWindow(t) {
    onWall('left',7.15,51,()=>{
      pill(c,'#fffdf8',-3,-3,86,37,3,INK,0.9);
      c.save();
      c.beginPath(); c.roundRect(0,0,80,31,1.5); c.clip();
      const g = c.createLinearGradient(0,0,0,31);
      g.addColorStop(0,night ? '#1c2560' : '#8fd0f7'); g.addColorStop(1,night ? '#5a4f9c' : '#e4f6ff');
      c.fillStyle = g; c.fillRect(0,0,80,31);
      if (night) {
        oval(c,'#fff1b8',53,8,4.6,4.6,null); oval(c,'#27306c',50.8,6.8,4.2,4.2,null);
        for (let i=0;i<12;i++) oval(c,`rgba(255,255,255,${0.45+0.45*Math.sin(t*0.05+i*2)})`,(i*19+5)%80,(i*7+3)%18,0.6,0.6,null);
      } else {
        oval(c,'#ffe27a',53,8,4.6,4.6,null);
        for (const [o,y,s] of [[0,8,1],[46,13,0.8]]) {
          const x = (o+t*0.02)%104-12;
          for (const [dx,dy,r] of [[0,0,3.4],[4,-1.6,4.2],[8.4,0,3.2],[4,1.2,3.6]]) oval(c,'#ffffffee',x+dx*s,y+dy*s,r*s,r*s*0.8,null);
        }
      }
      oval(c,night ? '#3a3f7e' : '#a9deb0',16,36,30,14,null);
      oval(c,night ? '#333772' : '#8ccf9a',62,38,34,16,null);
      [[8,14,9],[20,10,8],[31,16,10],[45,11,9],[57,15,8]].forEach(([x,h,w],i)=>{
        pill(c,night ? '#2a2d63' : ['#ffd7c4','#fff0c9','#d8e3ff'][i%3],x,31-h,w,h+2,1.4,null);
        for (let r=0;r<Math.floor(h/4);r++) for (const d of [1.8,w-3.4]) {
          c.fillStyle = night ? ((i+r+(d>3))%3 ? '#ffd86b' : '#4a4f94') : '#ffffffcc'; c.fillRect(x+d,33-h+r*4,1.6,1.8);
        }
      });
      c.restore();
      pill(c,null,0,0,80,31,1.5,INK,0.7);
      c.fillStyle='#fffdf8'; c.fillRect(39,0,2.4,31);
      // Curtains and sill
      for (const [x,s] of [[0,1],[80,-1]]) shape(c,'#ffb9b3',()=>{c.moveTo(x-s*2,-1);c.lineTo(x+s*13,-1);c.quadraticCurveTo(x+s*11,14,x+s*2,20);c.lineTo(x-s*2,20);c.closePath()},INK,0.7);
      pill(c,'#d79d76',-5,-4.6,90,2.6,1.3,INK,0.7);
      pill(c,'#fff6e6',-5,31.5,90,3.6,1.4,INK,0.7);
    });
  }

  function drawServer(t) {
    shadow(0.7,1.05,18,8);
    box(0.2,0.5,0,0.95,0.95,36,['#ffffff','#e6ecfb','#cdd8f3']);
    // Server buddy: a face plus lights that really blink.
    const p = iso(0.68,1.45,28);
    c.save(); c.transform(1,0.5,0,1,p.x,p.y);
    pill(c,'#142356',-6.4,-3.4,12.8,8.8,2.2,null);
    const blink = t%150<6;
    for (const x of [-2.6,2.6]) blink ? pill(c,'#8ff0d0',x-1,0,2,0.6,0.3,null) : oval(c,'#8ff0d0',x,0,0.95,1.3,null);
    shape(c,null,()=>{c.moveTo(-1.2,2.4);c.quadraticCurveTo(0,3.6,1.2,2.4)},'#8ff0d0',0.6);
    for (let i=0;i<3;i++) {
      pill(c,'#b9c7ea',-6,9+i*5,12,2.8,1.4,null);
      oval(c,Math.sin(t*0.13+i*2)>0 ? '#5fd49a' : '#ffbf00',-4.2,10.4+i*5,0.85,0.85,null);
    }
    c.restore();
  }

  function drawBar(t) {
    box(7.35,0.15,0,2.45,0.85,17,['#fff4e2','#e9a988','#d18f70']);
    onSide(7.35,1,0,()=>{ for (let i=0;i<5;i++) pill(c,'#f7c3a6',2.2+i*8.6,-14.4,6.6,11.6,1.4,null); });
    box(7.55,0.28,17,0.62,0.5,13,['#ff9d95','#ef6a7a','#d1505f']);
    const m = iso(7.86,0.78,24);
    c.save(); c.transform(1,0.5,0,1,m.x,m.y);
    pill(c,'#fff5e8',-3.8,-3.2,7.6,3.2,1.2,null);
    oval(c,'#5fd49a',2.2,-1.6,0.7,0.7,null);
    pill(c,'#7c2f3e',-3.2,1,6.4,5,1,null);
    c.restore();
    const cup = iso(8.52,0.62,17.4); mug(c,cup.x,cup.y,t);
    const jar = iso(9.0,0.55,17); pill(c,'#d9f0ffcc',jar.x-3.6,jar.y-9,7.2,9,2,INK,0.7); pill(c,'#ffbf00',jar.x-3.9,jar.y-10.6,7.8,2.4,1.1,INK,0.7);
    for (const [x,y,col] of [[-1.6,-2,'#ff9fa8'],[1.6,-2.2,'#9fbdf0'],[0,-4.6,'#ffd86b'],[-1.9,-5.4,'#93d3c0']]) oval(c,col,jar.x+x,jar.y+y,1.3,1.3,null);
    const cake = iso(9.5,0.6,17); oval(c,'#fff',cake.x,cake.y-0.4,5,2.2,INK,0.7); oval(c,'#ffe0a6',cake.x,cake.y-2.6,3.4,2.6,INK,0.7); oval(c,'#ef6a7a',cake.x,cake.y-5.4,1.2,1.2,INK,0.6);
  }
  function onSide(gx,gy,gz,paint) {
    const p = iso(gx,gy,gz);
    c.save(); c.transform(1,0.5,0,1,p.x,p.y); paint(); c.restore();
  }

  function drawPlant(gx,gy,t,color='#ef9f86') {
    shadow(gx,gy,9,4.4);
    const p = iso(gx,gy);
    c.save(); c.translate(p.x,p.y); c.lineCap=c.lineJoin='round';
    const sway = Math.sin(t*0.03+gx)*0.05;
    [[-0.95,15,'#6fbf86'],[0.95,15,'#6fbf86'],[-0.5,20,'#86cf97'],[0.5,20,'#7cc88e'],[0,23,'#9bdba6']].forEach(([a,len,col])=>{
      c.save(); c.translate(0,-8); c.rotate(a+sway);
      shape(c,col,()=>{c.moveTo(0,0);c.quadraticCurveTo(-5.4,-len*0.55,0,-len);c.quadraticCurveTo(5.4,-len*0.55,0,0)},INK,0.7);
      shape(c,null,()=>{c.moveTo(0,-2);c.lineTo(0,-len*0.7)},'#4f9a6a88',0.6);
      c.restore();
    });
    shape(c,color,()=>{c.moveTo(-6.4,-9);c.lineTo(6.4,-9);c.lineTo(4.8,0);c.quadraticCurveTo(0,2.4,-4.8,0);c.closePath()});
    pill(c,'#fff2e4',-7.2,-11,14.4,3.2,1.6);
    oval(c,INK,-1.9,-4.4,0.6,0.8,null); oval(c,INK,1.9,-4.4,0.6,0.8,null);
    shape(c,null,()=>{c.moveTo(-0.8,-3.2);c.quadraticCurveTo(0,-2.4,0.8,-3.2)},INK,0.5);
    c.restore();
  }

  function drawCushion(spot,i) {
    const p = iso(spot.gx,spot.gy);
    const [fill,hi] = [['#ffb3ba','#ffd3d6'],['#a9c8f5','#cfe1fb'],['#ffd98a','#ffebbd'],['#cdb8f4','#e5daFB']][i%4];
    oval(c,'#4a37602e',p.x,p.y+3.4,15,6.4,null);
    shape(c,fill,()=>{c.moveTo(p.x-13.6,p.y);c.bezierCurveTo(p.x-15,p.y-12,p.x-9,p.y-16,p.x-1,p.y-15);c.bezierCurveTo(p.x+9,p.y-15,p.x+15,p.y-9,p.x+13.6,p.y);c.bezierCurveTo(p.x+12,p.y+7,p.x-12,p.y+7,p.x-13.6,p.y)});
    oval(c,hi,p.x-1,p.y-3.4,9.4,4.4,null);
    shape(c,null,()=>{c.moveTo(p.x-9,p.y+2.6);c.quadraticCurveTo(p.x,p.y+6,p.x+9,p.y+2.6)},'#ffffff99',0.8);
  }

  function drawChair(desk,selected) {
    const {seatGx:x,seatGy:y} = desk;
    if (selected) onFloor(()=>{
      pill(c,'#ffbf0040',x-0.62,y-0.92,1.95,1.84,0.4,'#ffbf00',0.09);
    });
    shadow(x,y,9,4.6);
    const p = iso(x,y);
    pill(c,'#8f86ad',p.x-1.2,p.y-6,2.4,6,1,INK,0.7);
    oval(c,'#b7aed2',p.x,p.y,5.4,2.4,INK,0.7);
    shape(c,'#ffd0c2',()=>c.roundRect(p.x-10,p.y-21,14,17,5));
    oval(c,'#ffe2d8',p.x,p.y-6,8,3.8);
  }

  const GLOW = {coding:'#5cc8f5',thinking:'#b795f5',approval:'#ffbf00',error:'#f26d7a',unknown:'#aab0c6'};
  function drawDesk(desk,agent,t) {
    const {gx,gy} = desk;
    const atWork = agent && !agent.walk && agent.status!=='idle';
    shadow(gx+0.3,gy+0.1,19,9);
    for (const [a,b] of [[-0.02,0.58],[0.5,0.58],[0.5,-0.62]]) box(gx+a,gy+b,0,0.1,0.1,10,['#e9b98f','#d79d76','#bd8263']);
    box(gx-0.12,gy-0.72,10,0.8,1.46,2.6,['#ffeed6','#ecc198','#d9a77d']);

    // Laptop: the lid faces us, its star shows the current status.
    const col = atWork ? GLOW[agent.status] || GLOW.unknown : '#c4cbe0';
    const pulse = atWork ? 0.55+0.3*Math.sin(t*0.1) : 0;
    if (atWork) { const g=iso(gx+0.1,gy-0.1,20); oval(c,col+'3a',g.x,g.y,17,11,null); }
    quad([iso(gx+0.02,gy-0.48,13),iso(gx+0.42,gy-0.48,13),iso(gx+0.42,gy+0.28,13),iso(gx+0.02,gy+0.28,13)],'#dfe5f5',INK,0.7);
    quad([iso(gx+0.42,gy-0.48,13),iso(gx+0.42,gy+0.28,13),iso(gx+0.5,gy+0.28,22.5),iso(gx+0.5,gy-0.48,22.5)],'#f7f9ff',INK,0.8);
    const lid = iso(gx+0.46,gy-0.1,17.6);
    c.save(); c.transform(1,-0.5,0,1,lid.x,lid.y);
    if (atWork) oval(c,col+'66',0,0,3.4+pulse*2,3.4+pulse*2,null);
    star(0,0.2,2.9,col);
    c.restore();

    const m = iso(gx+0.42,gy+0.54,12.8);
    pill(c,SCARVES[desk.id],m.x-1.8,m.y-3.6,3.6,3.8,0.9,INK,0.6);
    const s = iso(gx+0.08,gy-0.62,12.8);
    pill(c,'#fff',s.x-1.9,s.y-2.6,3.8,2.8,0.8,INK,0.6);
    oval(c,'#7cc88e',s.x-1.2,s.y-4.2,1.6,1.9,INK,0.5); oval(c,'#9bdba6',s.x+1.2,s.y-4.4,1.6,1.9,INK,0.5);
  }

  function bubble(x,y,fill,stroke,paint) {
    shape(c,fill,()=>{c.roundRect(x-7,y-6,14,11,5)},stroke,0.9);
    oval(c,fill,x-6.4,y+7,1.5,1.3,stroke,0.8);
    paint();
  }
  function drawEffects(a,x,y,t,mood) {
    if (mood==='type') for (let i=0;i<3;i++) {
      const p = ((t*0.7+i*24+a.deskIdx*9)%72)/72;
      c.globalAlpha = Math.sin(p*Math.PI);
      star(x-14-i*2+Math.sin(p*5+i)*2,y-10-p*24,1.8,['#5cc8f5','#ffbf00','#ff9fa8'][i]);
      c.globalAlpha = 1;
    }
    if (mood==='think') bubble(x-17,y-30,'#fff','#b795f5',()=>{
      for (let i=0;i<3;i++) oval(c,'#9a74e8',x-21+i*4,y-30.5+Math.sin(t*0.14-i*0.9)*1.3,1.2,1.2,null);
    });
    if (mood==='ask') { const h=Math.abs(Math.sin(t*0.12))*2.5; bubble(x-17,y-31-h,'#ffbf00',INK,()=>{
      pill(c,'#142356',x-18,y-35.4-h,2,5.4,1,null); oval(c,'#142356',x-17,y-28.2-h,1.1,1.1,null);
    }); }
    if (mood==='error') {
      for (const [dx,dy,r] of [[-3.4,0,3],[0,-1.8,3.8],[3.8,0,3]]) oval(c,'#9a9fb8',x-16+dx,y-32+dy,r,r*0.85,null);
      for (let i=0;i<3;i++) { const p=((t+i*9)%27)/27; pill(c,'#6fb4ea',x-19.4+i*3.2,y-28+p*7,0.9,2.4,0.4,null); }
    }
    if (mood==='lost') bubble(x-17,y-30,'#eef0f7','#8c93ad',()=>{
      c.fillStyle='#5f6786'; c.font='900 8px system-ui,sans-serif'; c.textAlign='center'; c.textBaseline='middle'; c.fillText('?',x-17,y-30);
    });
    if (mood==='sleep') for (let i=0;i<3;i++) {
      const p = ((t*0.5+i*30)%90)/90;
      c.globalAlpha = Math.sin(p*Math.PI);
      c.fillStyle = night ? '#cfd8ff' : '#6d7fc4';
      c.font = `900 ${4+p*5}px system-ui,sans-serif`; c.textAlign='center';
      c.fillText('z',x+12+p*7+Math.sin(p*6)*1.5,y-24-p*18);
      c.globalAlpha = 1;
    }
  }
  function moodOf(a) {
    if (a.walk) return 'walk';
    if (a.status==='idle') return a.napping ? 'sleep' : 'rest';
    return {coding:'type',thinking:'think',approval:'ask',error:'error'}[a.status] || 'lost';
  }
  function drawAgent(a,t) {
    const mood = moodOf(a), p = iso(a.gx,a.gy);
    const lift = mood==='walk' ? 0 : a.status==='idle' ? 3.5 : 5;
    if (mood==='walk') shadow(a.gx,a.gy,8,3.6);
    if (mood==='lost') c.globalAlpha = 0.6;
    drawBuddy(c,lookOf(a),p.x,p.y-lift,mood,t+a.deskIdx*31,a.walk);
    c.globalAlpha = 1;
    drawEffects(a,p.x,p.y-lift,t,mood);
  }

  return {
    // Match the canvas to the real pixels on screen so lines stay crisp.
    resize() {
      const width = Math.min(2520,Math.round((canvas.clientWidth || W)*(window.devicePixelRatio || 1)));
      if (Math.abs(canvas.width-width)>1) { canvas.width = width; canvas.height = Math.round(width*H/W); }
    },
    render(agents, floaters, selectedId, tick, isNight = false) {
      this.resize();
      night = isNight;
      const scale = canvas.width/W, now = new Date();
      const minutes = now.getHours()*60+now.getMinutes();
      const key = [canvas.width,night,minutes].join();
      if (key !== backdropKey) {
        backdrop.width = canvas.width; backdrop.height = canvas.height;
        c = backdrop.getContext('2d');
        c.setTransform(scale,0,0,scale,0,0);
        c.lineCap = c.lineJoin = 'round';
        drawShell(minutes);
        c = ctx;
        backdropKey = key;
      }
      c.setTransform(1,0,0,1,0,0);
      c.drawImage(backdrop,0,0);
      c.setTransform(scale,0,0,scale,0,0);
      c.lineCap = c.lineJoin = 'round';
      drawWindow(tick);

      const items = [
        [1.2,()=>drawServer(tick)], [7.2,()=>drawBar(tick)],
        [9.7,()=>drawPlant(0.55,9.3,tick)], [6.9,()=>drawPlant(6.45,0.5,tick,'#9fbdf0')], [19,()=>drawPlant(9.55,9.55,tick,'#ffcf5c')]
      ];
      const seats = Math.max(0,...agents.map(a=>a.deskIdx+1));
      for (const d of desksFor(seats)) {
        const owner = agents.find(a=>a.deskIdx===d.id);
        items.push([d.seatGx+d.seatGy-0.15,()=>drawChair(d,owner && owner.id===selectedId)]);
        items.push([d.gx+d.gy+0.25,()=>drawDesk(d,owner,tick)]);
      }
      LOUNGE_SPOTS.forEach((s,i)=>{ if (i<4 || seats>4) items.push([s.gx+s.gy-0.1,()=>drawCushion(s,i)]); });
      for (const a of agents) items.push([a.gx+a.gy,()=>drawAgent(a,tick)]);
      items.sort((a,b)=>a[0]-b[0]);
      for (const [,paint] of items) paint();

      if (night) {
        c.globalCompositeOperation = 'multiply';
        c.fillStyle = '#9d9cd6';
        c.fillRect(0,0,W,H);
        c.globalCompositeOperation = 'screen';
        const lamp = (x,y,r,color)=>{ const g=c.createRadialGradient(x,y,0,x,y,r); g.addColorStop(0,color); g.addColorStop(1,'#0000'); c.fillStyle=g; c.fillRect(x-r,y-r,r*2,r*2); };
        const bar = iso(8.6,1,30); lamp(bar.x,bar.y,62,'#7a5a1e');
        for (const a of agents) if (!a.walk && a.status!=='idle') { const p=iso(a.gx+0.4,a.gy,18); lamp(p.x,p.y,34,{coding:'#1d5d7c',thinking:'#4b3486',approval:'#7a5a10',error:'#7a2632'}[a.status] || '#333a55'); }
        c.globalCompositeOperation = 'source-over';
      }

      for (const f of floaters) {
        c.globalAlpha = Math.min(1,f.life/16);
        c.font = '900 8px system-ui,sans-serif'; c.textAlign='center'; c.textBaseline='middle';
        const w = c.measureText(f.text).width+9;
        pill(c,'#142356',f.x-w/2,f.y-6,w,12,6,f.color,1);
        c.fillStyle = '#fff'; c.fillText(f.text,f.x,f.y+0.4);
        c.globalAlpha = 1;
      }
    }
  };
}
