// Works out how the crane's body opens when its wings are pulled apart, and
// writes the result to crane-puff.js. Run it again after changing the folds:
//
//   node tools/puff.js
//
// Folding flat needs only straight creases, but here the paper curves. So half
// the sheet (the other half mirrors it) becomes a mesh, and for each moment we
// look for the shape that best satisfies, in order of importance:
//   - every mesh line keeps its length (paper doesn't stretch)
//   - layers don't pass through each other
//   - the paper would rather be flat, and creases would rather stay folded
//   - the middles of the wings follow the pull
const fs = require('fs'), path = require('path');
const F = require('../folder.js'), CRANE = require('../crane.js');

const MESH = 5.5;             // longest mesh line, on a sheet 100 wide
const OPEN = 36*Math.PI/180;  // how far each side of the body leans out
const DROOP = 0.05;           // how far the wings point down, in radians
const MOMENTS = +process.argv[2] || 10, ROUNDS = 25;
const FOLD_Y = -3.2, ROOT_Y = -20.7; // the wing fold, and where the wing joins the body
const LENGTH = 1, CONTACT = 2, STUCK = 3, PULL = 0.05, FLAT = 0.1, WING_FLAT = 2, NEAR_WING_FLAT = 0.2, CREASE = 0.01, CLEARANCE = 0.05;

// ---- The crane just before this step ----
const wings = CRANE.findIndex(step => step.label === 'Open the wings');
const plan = F.plan(CRANE.slice(0, wings+1)), pieces = plan[wings].creased, height = F.heights(pieces);
const wingAngle = CRANE[wings].angle*Math.PI/180;
const layer = pieces.map((_,k) => height[k]/F.GAP);
const middle = poly => F.mul(poly.reduce(F.add), 1/poly.length);
const half = pieces.map((_,k) => k).filter(k => { const c = middle(pieces[k].poly); return c[0]+c[1] > 0; });
const isWing = pieces.map(piece => F.go(piece.at, middle(piece.poly))[1] > FOLD_Y && Math.abs(layer[pieces.indexOf(piece)]) > 10);
// The neck and tail stay pressed flat.
const isPoint = pieces.map(piece => {
  const at = F.placed(piece);
  return at.every(p => Math.abs(p[0]) > 8.9 || Math.abs(p[1]+21.9) < 0.1) && at.some(p => Math.abs(p[0]) > 15);
});

// So do the two layers of each wing, all the way down to the body.
const isRoot = pieces.map((piece,k) => !isWing[k] && Math.abs(layer[k]) > 10 && Math.abs(layer[k]) < 12
  && F.placed(piece).every(p => p[1] > ROOT_Y-0.1) && F.placed(piece).filter(p => Math.abs(p[1]-FOLD_Y) < 0.1).length > 1);

// ---- Mesh: triangles that share their corners with every neighbor ----
const points = [], CLOSE = 2e-3;
const pointAt = q => {
  const found = points.findIndex(p => F.len(F.sub(p,q)) < CLOSE);
  if(found >= 0) return found;
  points.push([q[0],q[1]]);
  return points.length-1;
};
half.forEach(k => pieces[k].poly.forEach(pointAt));
let tris = []; // [a, b, c, piece]
half.forEach(k => {
  const poly = pieces[k].poly, ring = [];
  poly.forEach((a,i) => {
    const b = poly[(i+1)%poly.length], size = F.len(F.sub(b,a));
    if(size < CLOSE) return;
    const u = F.unit(F.sub(b,a));
    points.map((q,n) => ({ n, along:F.dot(F.sub(q,a),u), off:Math.abs(F.cross(u,F.sub(q,a))) }))
      .filter(e => e.off < CLOSE && e.along > -CLOSE && e.along < size-CLOSE).sort((x,y) => x.along-y.along)
      .forEach(e => { if(!ring.includes(e.n)) ring.push(e.n); });
  });
  if(ring.length === 3){ tris.push([...ring,k]); return; }
  const c = pointAt(middle(poly));
  ring.forEach((a,i) => tris.push([c, a, ring[(i+1)%ring.length], k]));
});
const apart = (a,b) => F.len(F.sub(points[a],points[b]));
for(;;){ // halve the longest line until all are short enough
  let longest = MESH, line = null;
  tris.forEach(t => { for(let i=0;i<3;i++){ const d = apart(t[i],t[(i+1)%3]); if(d > longest+1e-6){ longest = d; line = [t[i],t[(i+1)%3]]; } } });
  if(!line) break;
  points.push(F.mid(points[line[0]], points[line[1]]));
  const m = points.length-1;
  tris = tris.flatMap(t => {
    const i = [0,1,2].find(i => line.includes(t[i]) && line.includes(t[(i+1)%3]));
    if(i === undefined) return [t];
    const a = t[i], b = t[(i+1)%3], c = t[(i+2)%3];
    return [[a,m,c,t[3]], [m,b,c,t[3]]];
  });
}
const count = points.length;
const flat = [], owners = points.map(() => new Set());
tris.forEach(t => [0,1,2].forEach(i => { flat[t[i]] = F.go(pieces[t[3]].at, points[t[i]]); owners[t[i]].add(t[3]); }));
const onMirror = points.map(p => Math.abs(p[0]+p[1]) < CLOSE);
const facing = tris.map(t => Math.sign(F.cross(F.sub(flat[t[1]],flat[t[0]]), F.sub(flat[t[2]],flat[t[0]]))));

// ---- Where everything starts: layers pressed together, wings folded out ----
const start = new Float64Array(3*count);
for(let i=0;i<count;i++){
  const [x,y] = flat[i], out = y-FOLD_Y;
  start.set([...owners[i]].some(k => isWing[k]) ? [x, FOLD_Y+out*Math.cos(wingAngle), -out*Math.sin(wingAngle)] : [x,y,0], 3*i);
}

// ---- What the paper wants ----
const lines = new Map();
tris.forEach((t,n) => { for(let i=0;i<3;i++){ const a = t[i], b = t[(i+1)%3], key = Math.min(a,b)+','+Math.max(a,b); if(!lines.has(key)) lines.set(key, []); lines.get(key).push([n, t[(i+2)%3]]); } });
const lengths = [...lines.keys()].map(key => { const [a,b] = key.split(',').map(Number); return [a, b, apart(a,b)]; });
// Across each line, the 4th corner has a place it would lie if nothing bent.
const bends = [];
lines.forEach((sides, key) => {
  if(sides.length < 2) return;
  const [a,b] = key.split(',').map(Number), c = sides[0][1], d = sides[1][1], one = tris[sides[0][0]][3], two = tris[sides[1][0]][3];
  const whole = F.cross(F.sub(flat[b],flat[a]), F.sub(flat[c],flat[a]));
  if(Math.abs(whole) < 1e-6) return;
  const v = F.cross(F.sub(flat[d],flat[a]), F.sub(flat[c],flat[a]))/whole, g = F.cross(F.sub(flat[b],flat[a]), F.sub(flat[d],flat[a]))/whole;
  const folded = g > 0, smooth = one===two || !folded, size = apart(a,b);
  const opens = folded && [a,b].every(i => Math.abs(flat[i][1]-ROOT_Y) < 0.1); // the wing root swings freely
  const outer = flat[a][1]+flat[b][1] > -41 && [...owners[a]].some(k => Math.abs(layer[k]) > 9);
  const stiff = !smooth ? (opens ? 0 : CREASE) : isWing[one] && isWing[two] ? WING_FLAT : outer ? NEAR_WING_FLAT : FLAT;
  if(stiff) bends.push({ at:[a,b,c,d], share:[-(1-v-g), -v, -g, 1], weight:stiff*Math.sqrt(size/Math.max(1, Math.abs(whole)/size)) });
});
// Which points lie just above or below which triangles.
const pairs = [];
for(let i=0;i<count;i++){
  const mine = [...owners[i]].map(k => layer[k]), low = Math.min(...mine), high = Math.max(...mine);
  let above = Infinity, below = -Infinity;
  tris.forEach((t,n) => {
    if(owners[i].has(t[3]) || t.slice(0,3).includes(i)) return;
    const [a,b,c] = [0,1,2].map(j => flat[t[j]]), whole = F.cross(F.sub(b,a),F.sub(c,a));
    if(Math.abs(whole) < 1e-4) return;
    const q = F.sub(flat[i],a), g = F.cross(q,F.sub(c,a))/whole, h = F.cross(F.sub(b,a),q)/whole;
    if(Math.min(g, h, 1-g-h) < -0.25) return;
    const z = layer[t[3]], k = [...owners[i]], both = test => test[t[3]] && k.some(o => test[o]);
    const stuck = (both(isWing) || both(isRoot) || (both(isPoint) && !isWing[t[3]]));
    if(z > high+0.1 && z <= above+1.1){ pairs.push([i, n, -1, stuck]); above = Math.min(above, z); }
    else if(z < low-0.1 && z >= below-1.1){ pairs.push([i, n, 1, stuck]); below = Math.max(below, z); }
  });
}
const pulled = points.map((_,i) => i).filter(i => flat[i][1] > FOLD_Y-0.1 && Math.abs(flat[i][0]) < 8 && [...owners[i]].some(k => Math.abs(layer[k]) > 9));

const cross3 = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]], dot3 = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
// Every wish as one row: which numbers it involves, how strongly, and how far off it is.
function wishes(x, p, known){
  const rows = [], near = [], row = (at, by, off) => rows.push([at, by, off]);
  for(const [a,b,size] of lengths){
    const d = [0,1,2].map(c => x[3*a+c]-x[3*b+c]), now = Math.hypot(...d) || 1e-9, w = LENGTH/Math.sqrt(Math.max(size, 0.5));
    row([3*a,3*a+1,3*a+2,3*b,3*b+1,3*b+2], [...d.map(v => v/now*w), ...d.map(v => -v/now*w)], (now-size)*w);
  }
  for(const { at, share, weight } of bends) for(let c=0;c<3;c++){
    row(at.map(i => 3*i+c), share.map(v => v*weight), weight*at.reduce((sum,i,j) => sum+share[j]*x[3*i+c], 0));
  }
  for(let i=0;i<count;i++){
    const z = x[3*i+2];
    if(onMirror[i]) row([3*i+2], [1], z);
    else if(z > 0) row([3*i+2], [CONTACT], CONTACT*z);
  }
  for(const pair of known || pairs){
    const [i,n,side,stuck] = pair, t = tris[n], [A,B,C] = [0,1,2].map(j => [0,1,2].map(c => x[3*t[j]+c]));
    const u = B.map((v,c) => v-A[c]), w = C.map((v,c) => v-A[c]), d = [0,1,2].map(c => x[3*i+c]-A[c]), N = cross3(u,w), size = dot3(N,N);
    if(size < 1e-12) continue;
    const g = dot3(cross3(d,w),N)/size, h = dot3(cross3(u,d),N)/size, f = 1-g-h;
    if(!known && Math.min(f,g,h) < -0.02) continue;
    const up = N.map(v => v/Math.sqrt(size)*side*facing[n]), gap = dot3(d,up);
    if(!known){ if(!stuck && (gap > 2 || gap < -1.5)) continue; near.push(pair); }
    if(!stuck && gap > CLEARANCE) continue;
    const k = stuck ? STUCK : CONTACT;
    row([i,...t.slice(0,3)].flatMap(j => [3*j,3*j+1,3*j+2]), [1,-f,-g,-h].flatMap(s => up.map(v => v*s*k)), (gap-(stuck ? 0 : CLEARANCE))*k);
  }
  for(const i of pulled){
    const out = flat[i][1]-ROOT_Y, open = OPEN*p;
    const y = ROOT_Y*Math.cos(open)-out*Math.sin(DROOP), z = ROOT_Y*Math.sin(open)-out*Math.cos(DROOP);
    row([3*i], [PULL*0.3], PULL*0.3*(x[3*i]-flat[i][0]));
    row([3*i+1], [PULL], PULL*(x[3*i+1]-(start[3*i+1]+(y-start[3*i+1])*p)));
    row([3*i+2], [PULL], PULL*(x[3*i+2]-(start[3*i+2]+(z-start[3*i+2])*p)));
  }
  return { rows, near, cost:rows.reduce((sum,r) => sum+r[2]*r[2], 0) };
}
// Improves the shape step by step: treat the wishes as linear, solve, repeat.
function settle(x, p){
  const size = 3*count;
  let now = wishes(x,p), caution = 1e-3, slow = 0;
  for(let round=0; round<ROUNDS && slow<3; round++){
    const pull = new Float64Array(size), scale = new Float64Array(size);
    for(const [at,by,off] of now.rows) for(let j=0;j<at.length;j++){ pull[at[j]] -= by[j]*off; scale[at[j]] += by[j]*by[j]; }
    let better = false;
    for(let attempt=0; attempt<5 && !better; attempt++){
      const step = new Float64Array(size), r = pull.slice(), quick = scale.map(v => 1/(v*(1+caution)+caution*0.01+1e-9));
      const z = r.map((v,i) => v*quick[i]), d = z.slice(), first = r.reduce((sum,v,i) => sum+v*z[i], 0);
      let left = first;
      for(let k=0; k<500 && left>first*1e-9; k++){
        const Ad = new Float64Array(size);
        for(const [at,by] of now.rows){ let s = 0; for(let j=0;j<at.length;j++) s += by[j]*d[at[j]]; for(let j=0;j<at.length;j++) Ad[at[j]] += by[j]*s; }
        let bottom = 0;
        for(let i=0;i<size;i++){ Ad[i] += d[i]*(caution*scale[i]+caution*0.01); bottom += d[i]*Ad[i]; }
        const go = left/bottom;
        let next = 0;
        for(let i=0;i<size;i++){ step[i] += go*d[i]; r[i] -= go*Ad[i]; z[i] = r[i]*quick[i]; next += r[i]*z[i]; }
        for(let i=0;i<size;i++) d[i] = z[i]+d[i]*next/left;
        left = next;
      }
      const tried = x.map((v,i) => v+step[i]), cost = wishes(tried,p,now.near).cost;
      if(cost < now.cost){
        better = true;
        slow = (now.cost-cost)/now.cost < 2e-3 ? slow+1 : 0;
        x = tried; now = wishes(x,p); caution = Math.max(1e-6, caution/4);
      } else caution *= 6;
    }
    if(!better) break;
  }
  return x;
}

const moments = [start];
for(let m=1; m<=MOMENTS; m++){
  const x = settle(moments[m-1], m/MOMENTS);
  moments.push(x);
  const off = lengths.map(([a,b,size]) => Math.abs(Math.hypot(...[0,1,2].map(c => x[3*a+c]-x[3*b+c]))-size)).sort((a,b) => a-b);
  console.log(`moment ${m} of ${MOMENTS}: stretch average ${(off.reduce((a,b) => a+b)/off.length).toFixed(3)}, 95% under ${off[Math.floor(off.length*0.95)].toFixed(3)}, most ${off[off.length-1].toFixed(3)}`);
}

const parts = half.map(k => ({ up:F.flipped(pieces[k].at) ? -1 : 1, height:+height[k].toFixed(4), tris:tris.filter(t => t[3]===k).map(t => t.slice(0,3)) }));
const shape = { points:points.map(p => p.map(v => +v.toFixed(4))), parts, moments:moments.map(x => Array.from(x, v => Math.round(v*100))) };
fs.writeFileSync(process.argv[3] || path.join(__dirname,'..','crane-puff.js'),
  '// Made by tools/puff.js: the body of the crane opening up. Don\'t edit by hand.\n'
  + 'const CRANE_PUFF = ' + JSON.stringify(shape).replace(/("points"|"parts"|"moments")/g, '\n  $1') + ';\n'
  + "if(typeof module !== 'undefined') module.exports = CRANE_PUFF;\n");
