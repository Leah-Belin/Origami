// The lily. Its folds are worked out here rather than by folder.js, because they
// need squash folds. It gives app.js the same things as the paper in viewer.js.
function Lily(stage){
  // ==========================================================================
  // Geometry-only vector helpers (plain {x,y,z} objects, not THREE.Vector3).
  // The solver below works entirely in plain objects so it matches, term for
  // term, the version already validated numerically outside the browser.
  // ==========================================================================
  function vsub(a,b){ return {x:a.x-b.x,y:a.y-b.y,z:a.z-b.z}; }
  function vadd(a,b){ return {x:a.x+b.x,y:a.y+b.y,z:a.z+b.z}; }
  function vscale(a,s){ return {x:a.x*s,y:a.y*s,z:a.z*s}; }
  function vdot(a,b){ return a.x*b.x+a.y*b.y+a.z*b.z; }
  function vcross(a,b){ return {x:a.y*b.z-a.z*b.y, y:a.z*b.x-a.x*b.z, z:a.x*b.y-a.y*b.x}; }
  function vlen(a){ return Math.sqrt(vdot(a,a)); }
  function vnorm(a){ const l=vlen(a)||1; return {x:a.x/l,y:a.y/l,z:a.z/l}; }
  function dist(a,b){ return vlen(vsub(a,b)); }
  function rotateAroundAxisAtOrigin(v, axisDir, angleRad){
    const axis = vnorm(axisDir);
    const cosA = Math.cos(angleRad), sinA = Math.sin(angleRad);
    const t1 = vscale(v, cosA);
    const t2 = vscale(vcross(axis, v), sinA);
    const t3 = vscale(axis, vdot(axis, v) * (1 - cosA));
    return vadd(vadd(t1, t2), t3);
  }
  // General-purpose primitive: given 3 anchor points and known distances
  // from each to an unknown 4th point, solve for it exactly (closed form —
  // no iteration, no convergence risk). Picks whichever of the two mirror
  // solutions is closer to `hint` (the previous frame's position), so an
  // animated sequence tracks the same continuous branch throughout.
  function trilaterate(p1, d1, p2, d2, p3, d3, hint){
    const ex = vnorm(vsub(p2, p1));
    const p13 = vsub(p3, p1);
    const i = vdot(ex, p13);
    const ey = vnorm(vsub(p13, vscale(ex, i)));
    const ez = vcross(ex, ey);
    const d = dist(p1, p2);
    const j = vdot(ey, p13);
    const x = (d1*d1 - d2*d2 + d*d) / (2*d);
    const y = (d1*d1 - d3*d3 + i*i + j*j - 2*i*x) / (2*j);
    const zSq = Math.max(0, d1*d1 - x*x - y*y);
    const z = Math.sqrt(zSq);
    const base = vadd(p1, vadd(vscale(ex, x), vscale(ey, y)));
    const solA = vadd(base, vscale(ez, z));
    const solB = vsub(base, vscale(ez, z));
    return dist(solA, hint) <= dist(solB, hint) ? solA : solB;
  }

  // ==========================================================================
  // Geometry: same 9 named points as the formula-based Flower base page.
  // ==========================================================================
  const OUTER = ['A','N','B','E','C','S','D','W'];
  // Where the bisector creases cross the sheet's raw edge: one point per
  // half-edge, named for its two ends (e.g. 'DW'). Folding edge Ctr–corner
  // onto Ctr–midpoint creases along the bisector of that angle, and the
  // angle-bisector theorem puts the crossing at |Ctr–mid| : |Ctr–corner|
  // along the raw edge — about 0.41 of the way from midpoint to corner.
  const CORNERS = ['A','B','C','D'];
  const EDGE_PTS = {};
  OUTER.forEach((a,i)=>{
    const b = OUTER[(i+1)%OUTER.length];
    const corner = CORNERS.includes(a) ? a : b, mid = corner===a ? b : a;
    EDGE_PTS[corner+mid] = { corner, mid, t: 1/(1+Math.SQRT2) };
  });
  const EDGE_NAMES = Object.keys(EDGE_PTS);
  // Further points where the kite creases meet, each a fixed fraction of the
  // way from one known point to another. Folding a kite's lower edges to its
  // center line creases along the bisector at its tip, which crosses the
  // earlier crease at the point equally far from all 3 sides of that half of
  // the flap. For the half named n:
  //   i+n  that shared point, on the crease Ctr–n
  //   h+n  where the new crease runs off the raw edge on the lower ply
  //   g+n  where the raw edge bends when the tip is folded back down
  //   f+c  the halfway point of the line Ctr–corner, where the tip hinges
  const SUB = {};
  EDGE_NAMES.forEach(n=>{
    SUB['i'+n] = { a:'Ctr', b:n, t:Math.SQRT1_2 };
    SUB['g'+n] = { a:EDGE_PTS[n].mid, b:n, t:Math.SQRT1_2 };
    SUB['h'+n] = { a:EDGE_PTS[n].mid, b:n, t:Math.SQRT2-1 };
  });
  CORNERS.forEach(c=>{ SUB['f'+c] = { a:'Ctr', b:c, t:0.5 }; });
  const SUB_NAMES = Object.keys(SUB);
  const ALL = ['Ctr', ...OUTER, ...EDGE_NAMES, ...SUB_NAMES];
  // While the panels around them are still flat, these just ride along.
  function placeSubPoints(points){
    SUB_NAMES.forEach(k=>{
      const { a, b, t } = SUB[k];
      points[k] = vadd(points[a], vscale(vsub(points[b], points[a]), t));
    });
  }
  // The paper: 7 triangles per half-flap, all meeting at its i point. `ply`
  // says which side of the crease Ctr–n a triangle is on.
  const PANELS = [];
  OUTER.forEach((a,k)=>{
    const b = OUTER[(k+1)%OUTER.length], n = EDGE_PTS[a+b] ? a+b : b+a;
    const { corner:c, mid:m } = EDGE_PTS[n], i='i'+n, g='g'+n, h='h'+n, f='f'+c;
    [['tip','Ctr',i,f],['tip',f,i,c],['tip',i,n,c],
     ['rest','Ctr',m,i],['rest',i,m,h],['rest',i,h,g],['rest',i,g,n]].forEach(([ply,...pts])=>{
      if(a===m) pts.reverse();
      PANELS.push({ pts, ply, half:n });
    });
  });
  // Until a crease bends the raw edge there, its crossing point just rides
  // along on the straight edge.
  function placeEdgePoints(points){
    EDGE_NAMES.forEach(n=>{
      const { corner, mid, t } = EDGE_PTS[n];
      points[n] = vadd(points[mid], vscale(vsub(points[corner], points[mid]), t));
    });
  }
  const FLAT = {
    Ctr:{x:0,y:0,z:0},
    A:{x:-50,y:0,z:-50}, B:{x:50,y:0,z:-50}, C:{x:50,y:0,z:50}, D:{x:-50,y:0,z:50},
    N:{x:0,y:0,z:-50}, E:{x:50,y:0,z:0}, S:{x:0,y:0,z:50}, W:{x:-50,y:0,z:0},
  };
  placeEdgePoints(FLAT);
  placeSubPoints(FLAT);
  const FLIPPED_FLAT = {};
  ALL.forEach(n=>{ const p=FLAT[n]; FLIPPED_FLAT[n] = {x:-p.x, y:p.y, z:p.z}; });

  const MERGE_PT = {x:0, y:25, z:0};
  const R = 50/Math.SQRT2;
  // Only used to sanity-check the solver's own discovered collapse shape
  // in the debug footer below — not fed into the solver itself.
  const COLLAPSED_REFERENCE = {
    Ctr:{x:0,y:-25,z:0}, N:MERGE_PT, E:MERGE_PT, S:MERGE_PT, W:MERGE_PT,
    A:{x:-R,y:25,z:-R}, B:{x:R,y:25,z:-R}, C:{x:R,y:25,z:R}, D:{x:-R,y:25,z:R},
  };

  // ==========================================================================
  // The solver: every one of the paper's real (unstretchable) edges becomes
  // a fixed-length constraint. That alone makes each of the 8 triangular
  // panels individually rigid (3 fixed side lengths fully determine a flat
  // triangle) — no separate flatness/angle constraint is needed.
  // ==========================================================================
  const constraints = [];
  OUTER.forEach(n => constraints.push(['Ctr', n, dist(FLAT.Ctr, FLAT[n])]));
  for(let i=0;i<OUTER.length;i++){
    const a = OUTER[i], b = OUTER[(i+1)%OUTER.length];
    constraints.push([a, b, dist(FLAT[a], FLAT[b])]);
  }
  // What must never stretch: every side of every triangle of the paper.
  const RIGID_EDGES = [];
  PANELS.forEach(({pts})=>pts.forEach((a,k)=>{
    const b = pts[(k+1)%3];
    if(!RIGID_EDGES.some(e=>e.includes(a) && e.includes(b))) RIGID_EDGES.push([a, b, dist(FLAT[a], FLAT[b])]);
  }));
  const restLen = {};
  constraints.forEach(([a,b,r])=>{ restLen[a+'|'+b]=r; restLen[b+'|'+a]=r; });
  function neighborsOf(name){
    const idx = OUTER.indexOf(name);
    return [OUTER[(idx-1+OUTER.length)%OUTER.length], OUTER[(idx+1)%OUTER.length]];
  }

  // Iterative constraint relaxation (Gauss-Seidel projection) — used only
  // for the genuinely coupled, underdetermined collapse (4 driven points,
  // 5 mutually-dependent free points with no single point having 3 known
  // neighbors up front). Warm-started from the previous frame each call.
  function relax(points, pinnedSet, iterations, extraConstraints){
    const allConstraints = extraConstraints ? constraints.concat(extraConstraints) : constraints;
    for(let iter=0; iter<iterations; iter++){
      for(const [ni,nj,rest] of allConstraints){
        const pi = points[ni], pj = points[nj];
        const delta = vsub(pj,pi);
        const d = vlen(delta);
        if(d<1e-9) continue;
        const diff = (d-rest)/d;
        const iP = pinnedSet.has(ni), jP = pinnedSet.has(nj);
        if(iP && jP) continue;
        if(iP) points[nj] = vsub(pj, vscale(delta, diff));
        else if(jP) points[ni] = vadd(pi, vscale(delta, diff));
        else { points[ni] = vadd(pi, vscale(delta, 0.5*diff)); points[nj] = vsub(pj, vscale(delta, 0.5*diff)); }
      }
    }
  }

  // Rotates the absolute point v about the line through `pivot` in
  // direction `axisDir` — a no-op shift for every existing step (their
  // crease always passes through the world origin, i.e. pivot=(0,0,0)),
  // but needed once a step's own Ctr isn't at the origin (a fold starting
  // from an already-collapsed/pressed pose rather than FLAT).
  function rotateAroundAxisAt(v, pivot, axisDir, angleRad){
    return vadd(pivot, rotateAroundAxisAtOrigin(vsub(v, pivot), axisDir, angleRad));
  }

  function axisForStep(step){
    if(step._axis) return step._axis;
    const ref = step.ref || FLAT;
    const a = ref[step.crease[0]], b = ref[step.crease[1]];
    const axisDir = vsub(b, a);
    const probe = rotateAroundAxisAt(ref[step.moving[0]], ref.Ctr, axisDir, 0.05);
    const out = probe.y < ref[step.moving[0]].y ? vscale(axisDir, -1) : axisDir;
    step._axis = out;
    return out;
  }

  // "Bring this outer edge onto the center line": folds the flap whose folded edge is
  // `step.bring` over to its center line. The crease is the bisector of the
  // angle between them, through both plies at once, so the only thing that
  // moves is the part of the flap beyond the crease — its corner — turning
  // rigidly about the crease toward the front (+z).
  // Stops just short of 180° so the flap rests on the paper beneath it
  // instead of occupying the same plane.
  const CLOSED = 178*Math.PI/180;
  function creasesOf(step){ return EDGE_NAMES.filter(n => EDGE_PTS[n].corner===step.bring[1]); }
  function edgeFoldFrame(step, p, points){
    const ref = step.ref, corner = step.bring[1];
    const [c1, c2] = creasesOf(step);
    let axis = vsub(vscale(vadd(ref[c1], ref[c2]), 0.5), ref.Ctr);
    if(rotateAroundAxisAt(ref[corner], ref.Ctr, axis, 0.05).z < ref[corner].z) axis = vscale(axis, -1);
    ALL.forEach(n => points[n] = {...ref[n]});
    points[corner] = rotateAroundAxisAt(ref[corner], ref.Ctr, axis, p*CLOSED);
    step.turned = { corner, axis, angle: p*CLOSED };
  }

  // The 2 crossing points of a flap (the one lying lower and the one lying
  // higher), and the center line they swing about, signed so that a positive
  // angle lifts toward the front (+z).
  function flapGeometry(ref, corner){
    const [low, high] = EDGE_NAMES.filter(n=>EDGE_PTS[n].corner===corner).sort((a,b)=>ref[a].z-ref[b].z);
    const mids = vscale(vadd(ref[EDGE_PTS[low].mid], ref[EDGE_PTS[high].mid]), 0.5);
    const along = vsub(mids, ref.Ctr);
    let axis = vscale(along, 1/dist(mids, ref.Ctr));
    if(rotateAroundAxisAt(ref[high], ref.Ctr, axis, 0.05).z < ref[high].z) axis = vscale(axis, -1);
    return { low, high, axis, along, tipLength: dist(FLAT.Ctr, FLAT[corner]) };
  }

  // How far `name` can swing over the center line before it comes to rest on
  // the topmost layer already lying on the other side.
  const LAYER_GAP = 0.35;
  function swingAngle(ref, name, axis){
    const rel = vsub(ref[name], ref.Ctr);
    const foot = vadd(ref.Ctr, vscale(axis, vdot(rel, axis)));
    const radius = dist(ref[name], foot);
    const side = Math.sign(ref[name].x - foot.x);
    const under = EDGE_NAMES.filter(n => n!==name && Math.sign(ref[n].x - foot.x) === -side);
    const restZ = Math.max(...under.map(n => ref[n].z)) + LAYER_GAP;
    return Math.PI - Math.asin((ref[name].z - foot.z)/radius) - Math.asin((restZ - foot.z)/radius);
  }

  // "Turn this page": the upper half of a squashed kite turns over the center
  // line onto its other half, uncovering the flap beneath. The tip settles
  // onto the center line, where the page can turn about it without bending.
  function pageFrame(step, p, points){
    const ref = step.ref, corner = step.page;
    const { high, axis, along, tipLength } = flapGeometry(ref, corner);
    const angle = p*swingAngle(ref, high, axis);
    const onLine = vadd(ref.Ctr, vscale(along, tipLength/Math.hypot(along.x, along.y, along.z)));
    const settle = Math.min(1, p*6);
    ALL.forEach(n => points[n] = {...ref[n]});
    points[high] = rotateAroundAxisAt(ref[high], ref.Ctr, axis, angle);
    points[corner] = vadd(ref[corner], vscale(vsub(onLine, ref[corner]), settle));
    step.paging = { high, axis, angle, settle };
  }

  // "Squash this flap": opens the flap at `step.squash` and flattens it into
  // a kite. The ply lying against the model keeps its inner half where it is.
  // The upper ply's inner half swings over the center line to the other side.
  // The flap's corner follows, because it is tied to both creases: at every
  // moment it is the mirror image of the center line in the plane through
  // those 2 creases. So the old outer edge comes down exactly onto the center
  // line, with no solving and nothing stretched.
  // Stops just short of flat so the kite rests on the paper beneath it.
  function squashFrame(step, p, points){
    const ref = step.ref, corner = step.squash;
    const { low, high, axis, along, tipLength } = flapGeometry(ref, corner);
    const landed = swingAngle(ref, low, axis);
    const lowDir = vsub(ref[low], ref.Ctr);
    function pose(angle){
      const swung = rotateAroundAxisAt(ref[low], ref.Ctr, axis, angle);
      // Normal of the plane through both creases, written so that it is still
      // well defined at angle 0, where the creases lie on top of each other.
      const chord = rotateAroundAxisAtOrigin(vcross(axis, lowDir), axis, angle/2);
      const n = vcross(lowDir, chord);
      const m = vscale(along, tipLength/Math.hypot(along.x, along.y, along.z));
      const k = 2*vdot(m, n)/vdot(n, n);
      return { swung, tip: vadd(ref.Ctr, vsub(m, vscale(n, k))) };
    }
    const start = pose(0), now = pose(p*landed);
    // The pressed base's plies sit a hair apart; fade that out as they open.
    const gap = Math.max(0, 1-p);
    ALL.forEach(n => points[n] = {...ref[n]});
    points[high] = vadd(now.swung, vscale(vsub(ref[high], start.swung), gap));
    const tip = vadd(now.tip, vscale(vsub(ref[corner], start.tip), gap));
    // Resting on layers leaves the tip standing a little proud; over the last
    // stretch it settles to one layer above the center line. Both spots are
    // the same distance from each crease, so this doesn't stretch the paper.
    const onLine = vadd(ref.Ctr, vscale(along, tipLength/Math.hypot(along.x, along.y, along.z)));
    const settled = vadd(onLine, {x:0, y:0, z:LAYER_GAP});
    points[corner] = vadd(tip, vscale(vsub(settled, tip), Math.pow(p, 60)));
    step.progress = p;
  }

  // ---- Kite folds -----------------------------------------------------------
  // From the first kite fold on, the model at rest is a flat stack, so its
  // pose follows from 2 facts: which half-flaps lie on each side, back to
  // front, and what has been done to each flap (`petal`: 'up' or 'down').
  const EDGE_RUN = 50*(Math.SQRT2-1), INSET = 50-25*Math.SQRT2, HINGE = 25*Math.SQRT2;
  function kiteRest(stack, ctr){
    // All the layers fan out from the closed point, so a layer's height grows in
    // proportion to the distance from it. That keeps them in the same order
    // everywhere. `z` is the height at the raw edge; `extra` is added on top.
    const at = (x,down,z,extra=0)=>({ x:ctr.x+x, y:ctr.y+down, z:ctr.z+z*down/50+extra });
    const weight = n => stack.petal[EDGE_PTS[n].corner] ? 0.36 : 0.16;
    const sides = [[stack.left,-1],[stack.right,1]].map(([halves,sx])=>({ halves, sx, sum:halves.reduce((t,n)=>t+weight(n),0) }));
    const thick = Math.max(sides[0].sum, sides[1].sum);
    const [l0, r0] = [EDGE_PTS[stack.left[0]], EDGE_PTS[stack.right[0]]];
    const z = {}, pts = { Ctr:{...ctr} };
    sides.forEach(({halves,sum})=>{
      let joint = l0.corner===r0.corner ? l0.corner : l0.mid, h = -thick/2;
      z[joint] = h;
      halves.forEach(n=>{
        h += weight(n)*thick/sum;
        joint = joint===EDGE_PTS[n].corner ? EDGE_PTS[n].mid : EDGE_PTS[n].corner;
        z[joint] = h;
      });
    });
    CORNERS.forEach(c=>{
      const up = stack.petal[c]==='up';
      pts[c] = up ? at(0, 0, z[c], 0.5) : at(0, 50*Math.SQRT2, z[c]);
      pts['f'+c] = at(0, HINGE, z[c]);
    });
    ['N','E','S','W'].forEach(m=>{ pts[m] = at(0, 50, z[m]); });
    sides.forEach(({halves,sx})=>halves.forEach(n=>{
      const { corner:c, mid:m } = EDGE_PTS[n], state = stack.petal[c], fold = (z[m]+z[c])/2, d = z[c]-z[m];
      if(!state){
        pts[n] = at(sx*EDGE_RUN, 50, fold);
        ['i','g','h'].forEach(k=>{ const q=SUB[k+n]; pts[k+n] = vadd(pts[q.a], vscale(vsub(pts[q.b], pts[q.a]), q.t)); });
        return;
      }
      const up = state==='up';
      pts['i'+n] = at(sx*INSET, HINGE, fold);
      pts['g'+n] = up ? at(0, HINGE, z[c], 0.4) : at(0, HINGE, z[m]+0.5*d);
      pts['h'+n] = at(0, 50-EDGE_RUN*(Math.SQRT2-1), up ? z[m]+0.6*(d+0.4) : z[m]+0.25*d);
      pts[n] = up ? at(0, 50-EDGE_RUN, z[c], 0.45) : at(0, 50*Math.SQRT2-(50-EDGE_RUN), z[m]+0.72*d);
    }));
    return pts;
  }

  // Turns v about a line, in whichever direction first lifts `v` toward the
  // front (+z).
  function liftAbout(v, pivot, axis, angle){
    const up = rotateAroundAxisAt(v, pivot, axis, 0.01).z >= rotateAroundAxisAt(v, pivot, axis, -0.01).z;
    return rotateAroundAxisAt(v, pivot, axis, up ? angle : -angle);
  }

  // The motion itself, starting exactly from the flat stack `from`. Returns
  // only the points that move.
  const KITE_MOVES = {
    // Both lower edges of the kite come in to its center line, each turning
    // about the line from the tip to its i point, through both plies.
    crease(step, from, p){
      const out = {}, c = step.flap, angle = p*177.5*Math.PI/180;
      step.over = {};
      EDGE_NAMES.filter(n=>EDGE_PTS[n].corner===c).forEach(n=>{
        const axis = vsub(from['i'+n], from[c]);
        const probe = rotateAroundAxisAt(from[n], from[c], axis, 0.01).z >= from[n].z ? 1 : -1;
        const turn = q => rotateAroundAxisAt(q, from[c], axis, probe*angle);
        out[n] = turn(from[n]);
        out['g'+n] = turn(from['g'+n]);
        // The lower ply's crease wraps around the upper one, so the part that
        // turns has its own copy of this point.
        step.over['h'+n] = turn(from['h'+n]);
      });
      return out;
    },
    // The tip lifts and turns over to the closed point. The lower ply folds
    // in along the line from the raw edge's midpoint to i, and the raw edge's
    // n point follows: it has to stay 45° from both its neighbors at i.
    petal(step, from, p){
      const out = {}, c = step.flap, angle = p*Math.PI;
      const slope = (from[c].z-from.Ctr.z)/(from[c].y-from.Ctr.y);
      const squeeze = 1 - 0.85*Math.sin(Math.PI*p);
      const near = q => { const front = from.Ctr.z+slope*(q.y-from.Ctr.y); return { x:q.x, y:q.y, z:front+(q.z-front)*squeeze }; };
      out['f'+c] = near(from['f'+c]);
      out[c] = liftAbout(near(from[c]), out['f'+c], {x:1,y:0,z:0}, angle);
      EDGE_NAMES.filter(n=>EDGE_PTS[n].corner===c).forEach(n=>{
        const m = EDGE_PTS[n].mid, i = near(from['i'+n]);
        out[m] = near(from[m]);
        out['i'+n] = i;
        const h = out['h'+n] = liftAbout(near(from['h'+n]), out[m], vsub(i, out[m]), angle);
        const toTip = vnorm(vsub(out[c], i)), toH = vnorm(vsub(h, i));
        const cosHalf = Math.sqrt((1+Math.min(1, vdot(toTip, toH)))/2);
        const along = Math.min(1, Math.SQRT1_2/cosHalf);
        const outward = vscale(vnorm(vcross(toTip, toH)), Math.sign(i.x-from.Ctr.x)*-1);
        const dir = vadd(vscale(vnorm(vadd(toTip, toH)), along), vscale(outward, Math.sqrt(1-along*along)));
        out[n] = vadd(i, vscale(dir, dist(FLAT['i'+n], FLAT[n])));
        out['g'+n] = vscale(vadd(h, out[n]), 0.5);
      });
      return out;
    },
    // The tip folds back down about the line through both i points.
    down(step, from, p){
      const out = {}, c = step.flap, halves = EDGE_NAMES.filter(n=>EDGE_PTS[n].corner===c);
      const f = from['f'+c], pivot = { x:f.x, y:f.y, z:(f.z+from['g'+halves[0]].z)/2 };
      const way = rotateAroundAxisAt(from[c], pivot, {x:1,y:0,z:0}, 0.05).z > from[c].z ? 1 : -1;
      const squeeze = 1 - 0.9*Math.sin(Math.PI*p);
      const near = q => ({ x:q.x, y:q.y, z:pivot.z+(q.z-pivot.z)*squeeze });
      halves.forEach(n=>{ out['i'+n] = near(from['i'+n]); });
      [c, 'f'+c, ...halves, ...halves.map(n=>'g'+n)].forEach(k=>{
        out[k] = rotateAroundAxisAt(near(from[k]), pivot, {x:1,y:0,z:0}, way*p*Math.PI);
      });
      return out;
    },
    // The top 2 half-flaps on the left turn over to the right together.
    page(step, from, p){
      const out = {}, halves = step.before.left.slice(-2);
      const inner = EDGE_PTS[halves[0]], outer = EDGE_PTS[halves[1]];
      const mid = vscale(vadd(from[inner.corner], from[outer.corner]), 0.5);
      const axis = vsub({ x:from.Ctr.x, y:mid.y, z:mid.z }, from.Ctr);
      const squeeze = 1 - 0.75*Math.sin(Math.PI*p);
      const names = new Set([inner.corner, 'f'+inner.corner, outer.corner, 'f'+outer.corner, inner.mid]);
      halves.forEach(n=>[n,'i'+n,'g'+n,'h'+n].forEach(k=>names.add(k)));
      names.forEach(k=>{
        const q = from[k], wing = Math.abs(q.x-from.Ctr.x) > 1;
        const line = from.Ctr.z + axis.z*(q.y-from.Ctr.y)/axis.y;
        const start = wing ? q : { x:q.x, y:q.y, z:line+(q.z-line)*squeeze };
        out[k] = rotateAroundAxisAt(start, from.Ctr, axis, p*Math.PI);
      });
      return out;
    },
  };

  function kiteFrame(step, p, points){
    const from = kiteRest(step.before, step.ref.Ctr), to = kiteRest(step.after, step.ref.Ctr);
    const move = KITE_MOVES[step.kite];
    // At the very start of a squash the 2 plies lie on top of each other, which
    // says nothing about which way they will part; begin just after that.
    const begin = step.kite==='petal' ? 0.002 : 0;
    const now = move(step, from, Math.max(p, begin)), over = step.over;
    const end = move(step, from, 1);
    step.over = over;
    const first = begin ? move(step, from, begin) : from;
    // Small corrections, all within the thickness of the stack: from wherever
    // the model really was at the start, and onto the finished stack at the end.
    const fade = step.settled ? 0 : Math.pow(1-p, 3);
    const land = step.kite==='crease' ? 0 : Math.pow(p, { petal:12, down:6, page:1 }[step.kite]);
    ALL.forEach(k=>{
      let q = now[k] || from[k];
      if(first[k] && now[k]) q = vadd(q, vscale(vsub(from[k], first[k]), Math.pow(1-p, 8)));
      q = vadd(q, vscale(vsub(to[k], end[k] || from[k]), land));
      points[k] = vadd(q, vscale(vsub(step.ref[k], from[k]), fade));
    });
    if(p===1) step.settled = true;
  }

  // ---- The lily -------------------------------------------------------------
  // From here on each half-flap keeps its own set of points, because the next
  // creases cut through all of its layers. Narrowing folds along the line from
  // the closed point that halves the angle between a kite's side and its
  // center line. Seen in the flat stack that is one straight line; on the
  // paper it zigzags around the i point, crossing 6 earlier creases:
  //   q  on i–corner    r  on i–n    s  on i–g
  //   u  on i–h         t  on i–mid  w  on i–f
  // A trailing 2 marks the copy belonging to the part that folds over, and j is
  // i on that part's inner layer: a hair behind, so the 2 never share a depth.
  const FOLD_TAN = Math.tan(Math.PI/16), CURLS = 20;
  const DOWN_SPOTS = { Ctr:[0,0], c:[0,2*HINGE], f:[0,HINGE], i:[INSET,HINGE], n:[0,2*HINGE-50+EDGE_RUN], g:[0,HINGE],
                       h:[0,50-EDGE_RUN*(Math.SQRT2-1)], m:[0,50] };
  const CUTS = {};
  [['q','c'],['r','n'],['s','g'],['u','h'],['t','m'],['w','f']].forEach(([k,b])=>{
    const past = v => v[0]-FOLD_TAN*v[1], a = past(DOWN_SPOTS.i), t = a/(a-past(DOWN_SPOTS[b]));
    CUTS[k] = { b, t };
    DOWN_SPOTS[k] = [0,1].map(j=>DOWN_SPOTS.i[j]+(DOWN_SPOTS[b][j]-DOWN_SPOTS.i[j])*t);
  });
  // Above the height of q the petal is only its front and the 2 strips folded
  // in behind it, and it can curl: a = center crease, b = side, z = raw edge.
  const CURL_FROM = DOWN_SPOTS.q[1], CURL_LEN = 2*HINGE-CURL_FROM;
  const onCurl = j => ({
    a:[0, CURL_FROM+CURL_LEN*j/CURLS],
    b:[DOWN_SPOTS.q[0]*(1-j/CURLS), CURL_FROM+CURL_LEN*j/CURLS],
  });
  const Z0 = (CURL_FROM-DOWN_SPOTS.n[1])/(2*HINGE-DOWN_SPOTS.n[1]);
  const LILY_TRIS = [['Ctr','j','w2'],['w2','j','q2'],['Ctr','w','f'],['f','w','b0'],['f','b0','a0'],
    ['i','r2','q2'],['r','n','z0'],['r','z0','b0'],
    ['Ctr','t2','i'],['Ctr','m','t'],['i','t2','u2'],['t','m','h'],['t','h','u'],
    ['i','u2','s2'],['u','h','g'],['u','g','s'],['i','s2','r2'],['s','g','n'],['s','n','r']];
  for(let j=0;j<CURLS;j++) ['a','z'].forEach(k=>LILY_TRIS.push([k+j,'b'+j,'b'+(j+1)], [k+j,'b'+(j+1),k+(j+1)]));
  // Where each of those points is on the unfolded sheet.
  const mix = (a,b,t) => vadd(a, vscale(vsub(b,a), t));
  const LILY_SHEET = {};
  EDGE_NAMES.forEach(n=>{
    const { corner:c, mid:m } = EDGE_PTS[n];
    const P = { Ctr:FLAT.Ctr, c:FLAT[c], m:FLAT[m], n:FLAT[n], f:FLAT['f'+c], i:FLAT['i'+n], g:FLAT['g'+n], h:FLAT['h'+n] };
    Object.keys(CUTS).forEach(k=>{ P[k] = P[k+'2'] = mix(P.i, P[CUTS[k].b], CUTS[k].t); });
    P.j = P.i;
    for(let j=0;j<=CURLS;j++){
      const up = CURL_FROM/(2*HINGE), t = j/CURLS;
      P['a'+j] = mix(FLAT.Ctr, P.c, up+(1-up)*t);
      P['b'+j] = mix(P.q, P.c, t);
      P['z'+j] = mix(P.n, P.c, Z0+(1-Z0)*t);
    }
    LILY_SHEET[n] = P;
  });
  // Every triangle faces the same way on the sheet, so white stays inside.
  const facing = ([a,b,c]) => Math.sign(vcross(vsub(b,a), vsub(c,a)).y);
  const SHEET_FACING = facing(PANELS[0].pts.map(k=>FLAT[k]));
  const LILY_PANELS = EDGE_NAMES.flatMap(half=>LILY_TRIS.map(t=>({
    half, pts: facing(t.map(k=>LILY_SHEET[half][k]))===SHEET_FACING ? t : [...t].reverse(),
  })));
  const LILY_EDGES = LILY_PANELS.flatMap(({half,pts})=>pts.map((a,k)=>{
    const b = pts[(k+1)%3];
    return { half, a, b, len:dist(LILY_SHEET[half][a], LILY_SHEET[half][b]) };
  }));

  // One half-flap's points in the flat stack; its side is folded over by
  // `turn` (0 = not yet, 1 = flat on the center line).
  function lilyFlat(stack, ctr, turnOf){
    const rest = kiteRest(stack, ctr), out = {};
    // On an outer face the 2 folded sides stop a hair short of each other;
    // between pages they are pressed completely flat.
    const ends = side => [EDGE_PTS[side[0]].corner, EDGE_PTS[side[side.length-1]].corner];
    const outside = ends(stack.left).filter((c,k)=>c===ends(stack.right)[k]);
    [...stack.left, ...stack.right].forEach(n=>{
      const { corner:c, mid:m } = EDGE_PTS[n], turn = turnOf(c);
      const P = { Ctr:rest.Ctr, c:rest[c], m:rest[m], n:rest[n], f:rest['f'+c], i:rest['i'+n], g:rest['g'+n], h:rest['h'+n] };
      Object.keys(CUTS).forEach(k=>{ P[k] = P[k+'2'] = mix(P.i, P[CUTS[k].b], CUTS[k].t); });
      for(let j=0;j<=CURLS;j++){
        const up = CURL_FROM/(2*HINGE), t = j/CURLS;
        P['a'+j] = mix(P.Ctr, P.c, up+(1-up)*t);
        P['b'+j] = mix(P.q, P.c, t);
        P['z'+j] = mix(P.n, P.c, Z0+(1-Z0)*t);
      }
      if(turn){
        const side = Math.sign(P.i.x-ctr.x), toCorner = Math.sign(rest[c].z-rest[m].z);
        const axis = vnorm({ x:side*FOLD_TAN*50, y:50, z:rest[c].z-ctr.z });
        ['i', ...Object.keys(CUTS).map(k=>k+'2')].forEach(k=>{
          P[k] = rotateAroundAxisAt(P[k], ctr, axis, -side*toCorner*turn*(outside.includes(c) ? 177 : 180)*Math.PI/180);
        });
      }
      P.j = P.i;
      out[n] = P;
    });
    return out;
  }

  // Opening the flower bends many creases at once, so it is solved: find the
  // points that keep every side of every triangle at its true length. The
  // flower has the same shape 8 times over (mirrored), so one half-flap in its
  // own 45° wedge is enough, and staying inside the wedge keeps it clear of
  // its neighbors. x points out along the petal, y up, z toward the wedge's
  // other side.
  const deg = Math.PI/180, OPEN_FROM = 0.5, OPEN_TO = 12, PETAL_FLAT_AT = OPEN_TO, STRIP_GAP = 0.22;
  const SOLVED = ['i','s','u','t','g','h'];
  const LENGTHS = ['Ctr i','i q','i r','i s','r s','i u','s u','i t','u t','Ctr t','Ctr m','t m','m h','h u','t h','h g','g s','u g','g n','s n','r g'].map(e=>{
    const [a,b] = e.split(' '), S = LILY_SHEET.BN;
    return [a, b, dist(S[a], S[b])];
  });
  // The petal itself: leaning out by `lean`, still creased down its middle
  // until it flattens, then curled outward by `curl`.
  function petalPose(lean, curl){
    const spread = (22.5 + 67.5*Math.min(1, (lean/deg-OPEN_FROM)/(PETAL_FLAT_AT-OPEN_FROM)))*deg;
    const along = { x:Math.sin(lean), y:Math.cos(lean), z:0 }, out = { x:Math.cos(lean), y:-Math.sin(lean), z:0 };
    const wide = vadd(vscale(out, Math.cos(spread)), { x:0, y:0, z:Math.sin(spread) });
    const inward = vcross(wide, along);
    const put = (k,gap=0) => { const [x,y] = DOWN_SPOTS[k]; return vadd(vadd(vscale(along,y), vscale(wide,x)), vscale(inward,gap)); };
    const P = { Ctr:put('Ctr'), f:put('f'), w:put('w'), q:put('q'), r:put('r'), n:put('n',STRIP_GAP) };
    let center = vscale(along, CURL_FROM);
    for(let j=0;j<=CURLS;j++){
      const turned = t => curl*(0.38*Math.min(1,t/0.2)+0.62*Math.pow(t,1.2)), here = turned(j/CURLS);
      const back = vadd(vscale(inward, Math.cos(here)), vscale(along, Math.sin(here)));
      P['a'+j] = center;
      P['b'+j] = vadd(center, vscale(wide, onCurl(j).b[0]));
      P['z'+j] = vadd(center, vscale(back, STRIP_GAP*(1-j/CURLS)));
      const step = turned((j+0.5)/CURLS);
      center = vadd(center, vscale(vsub(vscale(along, Math.cos(step)), vscale(inward, Math.sin(step))), CURL_LEN/CURLS));
    }
    return { P, along, wide, inward };
  }
  function unpackHalf(v, P){
    const Q = {...P};
    SOLVED.forEach((k,j)=>{ Q[k] = { x:v[3*j], y:v[3*j+1], z:v[3*j+2] }; });
    Q.m = { x:v[18]*Math.SQRT1_2, y:v[19], z:v[18]*Math.SQRT1_2 };
    return Q;
  }
  // How far a guess is from being right: wrong lengths first, then (gently)
  // points outside the wedge or layers in the wrong order.
  function lilyMisfit(v, pose){
    const Q = unpackHalf(v, pose.P), r = LENGTHS.map(([a,b,len])=>dist(Q[a],Q[b])-len);
    const line = vnorm(pose.P.q), side = vnorm(vsub(pose.wide, vscale(line, vdot(pose.wide,line))));
    SOLVED.forEach(k=>{
      if(k!=='i') r.push(2*Math.min(0, Q[k].z-0.05));
      r.push(2*Math.min(0, (Q[k].x-Q[k].z)*Math.SQRT1_2-0.05));
    });
    r.push(2*Math.min(0, v[18]));
    ['t','u','s'].forEach(k=>r.push(0.002*vdot(Q[k],pose.inward), 0.002*vdot(Q[k],side)));
    ['g','h','m'].forEach(k=>r.push(0.5*Math.min(0, vdot(Q[k],pose.inward)-0.3)));
    r.push(0.5*Math.min(0, -vdot(Q.i,pose.inward)-0.6));
    return r;
  }
  // Solves a small set of linear equations by elimination.
  function solveLinear(A, b){
    const n = b.length;
    for(let i=0;i<n;i++){
      let best = i;
      for(let r=i+1;r<n;r++) if(Math.abs(A[r][i])>Math.abs(A[best][i])) best = r;
      [A[i],A[best]] = [A[best],A[i]]; [b[i],b[best]] = [b[best],b[i]];
      for(let r=i+1;r<n;r++){
        const k = A[r][i]/A[i][i];
        if(!k) continue;
        for(let c=i;c<n;c++) A[r][c] -= k*A[i][c];
        b[r] -= k*b[i];
      }
    }
    const x = new Array(n);
    for(let i=n-1;i>=0;i--){
      let sum = b[i];
      for(let c=i+1;c<n;c++) sum -= A[i][c]*x[c];
      x[i] = sum/A[i][i];
    }
    return x;
  }
  // Least squares (Levenberg–Marquardt): nudges the guess `v` until the misfit
  // stops shrinking. Knows nothing about origami.
  function leastSquares(v, misfit){
    const sq = r => r.reduce((t,e)=>t+e*e, 0);
    let damp = 1e-3, r = misfit(v), err = sq(r);
    for(let round=0; round<60 && err>1e-13; round++){
      const J = v.map((_,j)=>{ const w=[...v]; w[j]+=1e-6; return misfit(w).map((e,k)=>(e-r[k])/1e-6); });
      const A = J.map((a,i)=>J.map((b,j)=>a.reduce((t,e,k)=>t+e*b[k],0) + (i===j?damp:0)));
      const move = solveLinear(A, J.map(a=>-a.reduce((t,e,k)=>t+e*r[k],0)));
      const next = v.map((e,j)=>e+move[j]), nr = misfit(next), ne = sq(nr);
      if(ne<err){
        const done = (err-ne)/err < 1e-7;
        v = next; r = nr; err = ne; damp = Math.max(1e-9, damp/4);
        if(done) break;
      } else { damp *= 6; if(damp>1e6) break; }
    }
    return v;
  }
  // The whole opening, solved once in half-degree steps, each starting from
  // the one before, then looked up.
  let openings = null;
  function solveOpenings(){
    const first = petalPose(OPEN_FROM*deg, 0), { along, wide, inward } = first;
    const at = ([x,y],gap) => vadd(vadd(vscale(along,y), vscale(wide,x)), vscale(inward,gap)), F = DOWN_SPOTS;
    const line = vnorm(first.P.q), side = at(F.i,0);
    const guess = { i:vadd(vsub(vscale(line, 2*vdot(side,line)), side), vscale(inward,-0.6)),
      s:at(F.s,0.1), u:at(F.u,0.1), t:at(F.t,0.1), g:at(F.g,0.3), h:at(F.h,0.4) };
    let v = [...SOLVED.flatMap(k=>[guess[k].x,guess[k].y,guess[k].z]), 0.4, 50];
    openings = [];
    for(let a=OPEN_FROM; a<=OPEN_TO+1e-9; a+=0.5){
      const pose = petalPose(a*deg, 0);
      v = leastSquares(v, w=>lilyMisfit(w, pose));
      openings.push(v);
    }
  }
  function openHalf(leanDeg, curl){
    if(!openings) solveOpenings();
    const spot = Math.min(openings.length-1, (leanDeg-OPEN_FROM)/0.5), k = Math.min(openings.length-2, Math.floor(spot));
    const v = openings[k].map((e,j)=>e+(openings[k+1][j]-e)*(spot-k));
    const { P, inward } = petalPose(leanDeg*deg, curl), Q = unpackHalf(v, P);
    Q.q = Q.b0; Q.c = Q['a'+CURLS];
    Object.keys(CUTS).forEach(name=>{ Q[name+'2'] = Q[name]; });
    // Paper has thickness: at the fold, the lower layer wraps around the petal's
    // edge, so its folded part lies outside the petal and the rest inside it.
    const atDepth = (q,low,high) => { const d = vdot(q,inward); return vadd(q, vscale(inward, Math.max(low, Math.min(high,d))-d)); };
    Q.t2 = atDepth(Q.t,-9,-0.15); Q.r2 = atDepth(Q.r,-9,-0.06); Q.j = vadd(Q.i, vscale(inward,0.3));
    Q.r = atDepth(Q.r,0.05,9); Q.s = atDepth(Q.s,0.08,9); Q.u = atDepth(Q.u,0.12,9); Q.t = atDepth(Q.t,0.18,9);
    return Q;
  }

  // Which way round each half-flap ends up once the layers are spread evenly:
  // the direction its page points, and which side of it the petal is on.
  function pageAngles(stack){
    const out = {};
    ['right','left'].forEach(sideName=>stack[sideName].forEach((n,k)=>{
      const right = sideName==='right', to = (-67.5+45*k)*deg;
      const cornerInFront = k%2===1; // the frontmost pair shares a corner
      out[n] = { from: right ? 0 : Math.PI, to: right ? to : Math.PI-to, toCorner: (right ? 1 : -1)*(cornerInFront ? 1 : -1) };
    }));
    return out;
  }
  // The full flower from one solved half-flap.
  function lilyRound(stack, ctr, half){
    const angles = pageAngles(stack), out = {};
    Object.keys(angles).forEach(n=>{
      const { to, toCorner } = angles[n], petal = to+toCorner*22.5*deg;
      const ox = Math.cos(petal), oz = Math.sin(petal), sx = Math.sin(petal)*toCorner, sz = -Math.cos(petal)*toCorner;
      out[n] = {};
      Object.keys(half).forEach(k=>{ const q = half[k]; out[n][k] = { x:ctr.x+q.x*ox+q.z*sx, y:ctr.y+q.y, z:ctr.z+q.x*oz+q.z*sz }; });
    });
    return out;
  }

  const LILY_MOVES = {
    narrow(step, p, ctr){ return lilyFlat(step.before, ctr, c=>c===step.flap ? p : step.before.narrow[c] ? 1 : 0); },
    // Whole pages turn about the center line, landing on the finished stack.
    page(step, p, ctr){ return lilyTurn(step, p, ctr, new Set(step.before.left.slice(-2))); },
    turn(step, p, ctr){ return lilyTurn(step, p, ctr, null); },
    // All 8 pages swing around the center line until they are evenly spaced.
    fan(step, p, ctr){
      const flat = lilyFlat(step.before, ctr, ()=>1), round = lilyRound(step.before, ctr, openHalf(OPEN_FROM, 0));
      const angles = pageAngles(step.before), out = {};
      Object.keys(angles).forEach(n=>{
        const { from, to } = angles[n], swing = (to-from)*p;
        const spin = (q,a) => rotateAroundAxisAt(q, ctr, {x:0,y:1,z:0}, -a);
        out[n] = {};
        Object.keys(flat[n]).forEach(k=>{
          out[n][k] = spin(mix(flat[n][k], spin(round[n][k], from-to), p), swing);
        });
      });
      return out;
    },
    open(step, p, ctr){ return lilyRound(step.before, ctr, openHalf(OPEN_FROM+(OPEN_TO-OPEN_FROM)*p, 0)); },
    curl(step, p, ctr){ return lilyRound(step.before, ctr, openHalf(OPEN_TO, 130*deg*p)); },
  };
  function lilyTurn(step, p, ctr, pages){
    const done = c => step.before.narrow[c] ? 1 : 0;
    const from = lilyFlat(step.before, ctr, done), to = lilyFlat(step.after, ctr, done);
    const axis = { x:0, y:2*HINGE, z:0 };
    if(pages) pages.forEach(n=>{ axis.z += (from[n].c.z-ctr.z)/2; });
    Object.keys(from).forEach(n=>{
      if(pages && !pages.has(n)){
        Object.keys(from[n]).forEach(k=>{ from[n][k] = mix(from[n][k], to[n][k], p); });
        return;
      }
      Object.keys(from[n]).forEach(k=>{
        const turn = a => rotateAroundAxisAt(from[n][k], ctr, axis, a);
        from[n][k] = vadd(turn(p*Math.PI), vscale(vsub(to[n][k], turn(Math.PI)), p));
      });
    });
    return from;
  }
  let lilyPose = null;

  function frameForStep(step, p, points){
    if(step.lily){ lilyPose = LILY_MOVES[step.lily](step, p, step.ref.Ctr); return; }
    lilyPose = null;
    if(step.kite){ kiteFrame(step, p, points); return; }
    basicFrame(step, p, points);
    if(step.type!=='turn') placeSubPoints(points);
  }

  function basicFrame(step, p, points){
    if(step.squash){ squashFrame(step, p, points); return; }
    if(step.page){ pageFrame(step, p, points); return; }
    if(step.bring){ edgeFoldFrame(step, p, points); return; }
    if(step.type==='turn'){
      ALL.forEach(n => points[n] = rotateAroundAxisAt(step.ref[n], step.ref.Ctr, {x:0,y:1,z:0}, p*Math.PI));
      return;
    }
    pbdFrameForStep(step, p, points);
    placeEdgePoints(points);
    step.progress = p;
  }

  // Computes this step's point positions at completion-fraction p, given
  // the CURRENT persistent particle state (so free points warm-start from
  // wherever they last settled, not from scratch every frame).
  //
  //  - 'flip': the whole sheet turns together as one rigid body — every
  //    point's position is fully known, nothing to discover.
  //  - 'collapse': N/E/S/W are driven to the merge point; Ctr and the 4
  //    corners are genuinely free and solved by iterative relaxation.
  //  - 'fold': the crease points and everything NOT in `moving` are pinned
  //    at their current (unmoving) position. Exactly one of the moving
  //    points (`drive`) follows a known rotation; the other one or two
  //    moving points each have exactly 3 now-known neighbors (Ctr + their
  //    two ring neighbors), so they're solved by exact trilateration —
  //    no iteration, no convergence risk.
  function pbdFrameForStep(step, p, particles){
    if(step.type==='flip'){
      const angleRad = p*Math.PI;
      const axis = {x:0,y:0,z:1};
      const from = step.from || FLAT;
      ALL.forEach(n => particles[n] = rotateAroundAxisAtOrigin(from[n], axis, angleRad));
      return;
    }
    if(step.type==='collapse'){
      const pc = Math.min(p, 0.98);
      const driven = ['N','E','S','W'];
      driven.forEach(n => particles[n] = vadd(FLAT[n], vscale(vsub(MERGE_PT, FLAT[n]), pc)));
      relax(particles, new Set(driven), 40);
      return;
    }
    if(step.type==='press'){
      // Push the top corners down onto the bottom corners they're already
      // above (A meets D, B meets C) — modeled as two temporary "closing"
      // constraints whose target distance shrinks to 0, not by pinning any
      // point in place. Every point, Ctr and the merged N/E/S/W included,
      // stays fully free and settles wherever rigidity actually puts it —
      // nothing is told where to go except that those 2 pairs must meet.
      //
      // This constraint set has more than one valid resting shape (rigidity
      // alone doesn't pick one), and letting the solver freely rediscover
      // the WHOLE configuration at each frame is unstable specifically for
      // N/E/S/W: the collapse already left them almost coincident (barely
      // separated near one point), so which side each sits on is only
      // weakly encoded in the numbers, and Gauss-Seidel doesn't reliably
      // preserve that weak signal through many iterations — it can tip
      // into a locally twisted arrangement (E and W, or N and S, briefly
      // swapping sides) where panels flash their wrong face before
      // untwisting again by the end. Ctr and the 4 corners never show this
      // (they stay well-separated the whole time), so only N/E/S/W are
      // driven directly here — shrinking their already-known arrangement
      // around its own center down to that single point — while Ctr and
      // the corners are the only points actually left for relax() to
      // discover, on a problem that was never ambiguous for them.
      const pc = Math.min(p, 0.98);
      const ref = step.ref || COLLAPSED_REFERENCE;
      const refCentroid = vscale(vadd(vadd(ref.N, ref.E), vadd(ref.S, ref.W)), 0.25);
      const shrink = 1 - pc;
      ['Ctr','A','B','C','D'].forEach(n => particles[n] = {...ref[n]});
      ['N','E','S','W'].forEach(n => particles[n] = vadd(refCentroid, vscale(vsub(ref[n], refCentroid), shrink)));
      const adRest = dist(ref.A, ref.D) * (1 - pc);
      const bcRest = dist(ref.B, ref.C) * (1 - pc);
      relax(particles, new Set(['N','E','S','W']), 200, [['A','D',adRest], ['B','C',bcRest]]);
      return;
    }
    const ref = step.ref || FLAT;
    const angleRad = p*Math.PI;
    const axisDir = axisForStep(step);
    particles.Ctr = {...ref.Ctr};
    OUTER.forEach(n=>{ if(!step.moving.includes(n)) particles[n] = {...ref[n]}; });
    particles[step.drive] = rotateAroundAxisAt(ref[step.drive], ref.Ctr, axisDir, angleRad);
    const free = step.moving.filter(n=>n!==step.drive);
    free.forEach(name=>{
      const [nb1, nb2] = neighborsOf(name);
      const anchors = ['Ctr', nb1, nb2];
      const [a1,a2,a3] = anchors;
      particles[name] = trilaterate(
        particles[a1], restLen[name+'|'+a1],
        particles[a2], restLen[name+'|'+a2],
        particles[a3], restLen[name+'|'+a3],
        particles[name] || ref[name]
      );
    });
  }

  // ---- Steps: same instructional content as the formula-based page, plus
  // a `drive` field on each 'fold' step naming the one point the solver is
  // told to move directly (the point exactly on the axis perpendicular to
  // the crease) — the rest of that step's moving points are discovered.
  const STEPS = [
    { type:'fold', crease:['W','E'], moving:['N','A','B'], drive:'N', label:'Fold top down', instruction:'Start with the white side up. Fold the top edge down to the bottom edge.' },
    { type:'unfold', label:'Unfold', instruction:'Unfold.' },
    { type:'fold', crease:['N','S'], moving:['E','B','C'], drive:'E', label:'Fold right side', instruction:'Fold the right edge over to the left edge.' },
    { type:'unfold', label:'Unfold', instruction:'Unfold.' },
    { type:'flip', from:FLAT, label:'Flip over', instruction:'Turn the paper over.' },
    { type:'fold', crease:['A','C'], moving:['B','N','E'], ref:FLIPPED_FLAT, drive:'B', label:'Fold top-left', instruction:'Fold the top left corner down to the bottom right corner.' },
    { type:'unfold', label:'Unfold', instruction:'Unfold.' },
    { type:'fold', crease:['B','D'], moving:['A','N','W'], ref:FLIPPED_FLAT, drive:'A', label:'Fold top-right', instruction:'Fold the top right corner down to the bottom left corner.' },
    { type:'unfold', label:'Unfold', instruction:'Unfold. Now you have all four creases.' },
    { type:'flip', from:FLIPPED_FLAT, label:'Flip back', instruction:'Turn the paper back over.' },
    { type:'collapse', label:'Collapse base', instruction:'Bring the middles of all four edges together. The four corners stick out like a star.' },
    { type:'press', needsRef:true, label:'Press flat', instruction:'Fold the top two corners down onto the bottom two, and press the model flat.' },
    { type:'fold', bring:['Ctr','D'], needsRef:true, label:'Crease front left', instruction:'Fold the front-left flap’s slanted outer edge over to the center line. The crease starts at the closed point and splits that angle in half; the tip lands on the center line, past the edge of the paper.' },
    { type:'unfold', label:'Unfold', instruction:'Unfold. The crease stays.' },
    { type:'fold', bring:['Ctr','C'], needsRef:true, label:'Crease front right', instruction:'Same fold on the front-right flap: slanted outer edge over to the center line.' },
    { type:'unfold', label:'Unfold', instruction:'Unfold.' },
    { type:'turn', needsRef:true, label:'Turn over', instruction:'Turn the whole model over, left to right, to reach the two flaps on the back.' },
    { type:'fold', bring:['Ctr','B'], needsRef:true, label:'Crease back left', instruction:'Same fold on this side’s left flap: slanted outer edge over to the center line.' },
    { type:'unfold', label:'Unfold', instruction:'Unfold.' },
    { type:'fold', bring:['Ctr','A'], needsRef:true, label:'Crease back right', instruction:'And the last flap: slanted outer edge over to the center line.' },
    { type:'unfold', label:'Unfold', instruction:'Unfold. All 4 flaps are creased.' },
    { type:'squash', squash:'A', needsRef:true, label:'Squash 1st flap', instruction:'Lift the right flap, open it up, and flatten it. The creases you just made become the two sides of a kite, and the flap’s old outer edge comes down onto the center line.' },
    { type:'page', page:'A', needsRef:true, label:'Turn page', instruction:'Turn the left half of the kite over to the right, like the page of a book. That uncovers the left flap.' },
    { type:'squash', squash:'B', needsRef:true, label:'Squash 2nd flap', instruction:'Squash the left flap the same way: lift it, open it, and flatten it into a kite.' },
    { type:'turn', needsRef:true, label:'Turn over', instruction:'Turn the whole model over, left to right. The last two flaps are on this side.' },
    { type:'squash', squash:'C', needsRef:true, label:'Squash 3rd flap', instruction:'Lift the right flap, open it, and flatten it into a kite.' },
    { type:'page', page:'C', needsRef:true, label:'Turn page', instruction:'Turn the left half of this kite over to the right to uncover the last flap.' },
    { type:'squash', squash:'D', needsRef:true, label:'Squash 4th flap', instruction:'Squash the last flap the same way.' },
    { type:'fold', kite:'crease', flap:'D', needsRef:true, label:'Crease 1st kite', instruction:'Fold both lower edges of the kite in to the center line. Fold through both layers.' },
    { type:'unfold', label:'Unfold', instruction:'Unfold. You’ve made two new creases that meet at the tip.' },
    { type:'petal', kite:'petal', flap:'D', needsRef:true, label:'Squash 1st kite', instruction:'Lift the tip and bring it all the way up to the closed point. The sides fold in along the creases, and the raw edges meet down the middle. Press flat.' },
    { type:'fold', kite:'down', flap:'D', needsRef:true, label:'Fold tip down', instruction:'Fold the tip back down. The kite is now a long diamond.' },
    { type:'turn', needsRef:true, label:'Turn over', instruction:'Turn the whole model over. There’s another kite on this side.' },
    { type:'fold', kite:'crease', flap:'B', needsRef:true, label:'Crease 2nd kite', instruction:'Same again on the second kite: both lower edges in to the center line.' },
    { type:'unfold', label:'Unfold', instruction:'Unfold.' },
    { type:'petal', kite:'petal', flap:'B', needsRef:true, label:'Squash 2nd kite', instruction:'Lift the tip up to the closed point, let the sides fold in, and press flat.' },
    { type:'fold', kite:'down', flap:'B', needsRef:true, label:'Fold tip down', instruction:'Fold the tip back down.' },
    { type:'page', kite:'page', needsRef:true, label:'Turn page', instruction:'Turn the top two layers on the left over to the right, like the page of a book. That uncovers a kite that hasn’t been folded yet.' },
    { type:'fold', kite:'crease', flap:'C', needsRef:true, label:'Crease 3rd kite', instruction:'Same again on the third kite: both lower edges in to the center line.' },
    { type:'unfold', label:'Unfold', instruction:'Unfold.' },
    { type:'petal', kite:'petal', flap:'C', needsRef:true, label:'Squash 3rd kite', instruction:'Lift the tip up to the closed point, let the sides fold in, and press flat.' },
    { type:'fold', kite:'down', flap:'C', needsRef:true, label:'Fold tip down', instruction:'Fold the tip back down.' },
    { type:'turn', needsRef:true, label:'Turn over', instruction:'Turn the whole model over.' },
    { type:'page', kite:'page', needsRef:true, label:'Turn page', instruction:'Turn the top two layers on the left over to the right to uncover the last kite.' },
    { type:'fold', kite:'crease', flap:'A', needsRef:true, label:'Crease 4th kite', instruction:'Same again on the last kite: both lower edges in to the center line.' },
    { type:'unfold', label:'Unfold', instruction:'Unfold.' },
    { type:'petal', kite:'petal', flap:'A', needsRef:true, label:'Squash 4th kite', instruction:'Lift the tip up to the closed point, let the sides fold in, and press flat.' },
    { type:'fold', kite:'down', flap:'A', needsRef:true, label:'Fold tip down', instruction:'Fold the tip back down.' },
    { type:'fold', lily:'narrow', flap:'A', needsRef:true, label:'Narrow 1st side', instruction:'Now make the stem thinner. Fold the left and right corners in to the center line. The creases start at the closed point.' },
    { type:'turn', lily:'turn', needsRef:true, label:'Turn over', instruction:'Turn the whole model over.' },
    { type:'fold', lily:'narrow', flap:'C', needsRef:true, label:'Narrow 2nd side', instruction:'Fold both corners in to the center line on this side too.' },
    { type:'page', lily:'page', needsRef:true, label:'Turn page', instruction:'Turn the top two layers on the left over to the right to uncover a side that is still wide.' },
    { type:'fold', lily:'narrow', flap:'D', needsRef:true, label:'Narrow 3rd side', instruction:'Fold both corners in to the center line.' },
    { type:'turn', lily:'turn', needsRef:true, label:'Turn over', instruction:'Turn the whole model over.' },
    { type:'page', lily:'page', needsRef:true, label:'Turn page', instruction:'Turn the top two layers on the left over to the right to uncover the last side.' },
    { type:'fold', lily:'narrow', flap:'B', needsRef:true, label:'Narrow 4th side', instruction:'Fold both corners in to the center line. The folding is done; now it becomes a flower.' },
    { type:'shape', lily:'fan', needsRef:true, label:'Spread layers', instruction:'Hold the closed point and spread the layers out evenly, so there is a petal on each of the four sides.' },
    { type:'shape', lily:'open', needsRef:true, label:'Open petals', instruction:'Gently pull the four petals outward. The stem opens a little and each petal flattens.' },
    { type:'shape', lily:'curl', needsRef:true, label:'Curl petals', instruction:'Curl each petal outward and down. Rolling it around a pencil works well.' },
  ];

  // Work out the stack before and after every step from the first kite fold on.
  const KITE_START = STEPS.findIndex(s=>s.kite);
  STEPS.slice(KITE_START).reduce((before, step)=>{
    const after = { left:[...before.left], right:[...before.right], petal:{...before.petal} };
    if(step.type==='turn'){ after.left = [...before.right].reverse(); after.right = [...before.left].reverse(); }
    if((step.kite || step.lily)==='page') after.right.push(...after.left.splice(-2).reverse());
    if(step.kite==='petal') after.petal[step.flap] = 'up';
    if(step.kite==='down') after.petal[step.flap] = 'down';
    after.narrow = {...before.narrow};
    if(step.lily==='narrow') after.narrow[step.flap] = true;
    step.before = before; step.after = after;
    return after;
  }, { left:['BN','AN','AW','DW'], right:['BE','CE','CS','DS'], petal:{}, narrow:{} }); // as the 4 squash folds leave it
  const LILY_START = STEPS.findIndex(s=>s.lily);

  // ==========================================================================
  // Drawing
  // ==========================================================================
  const root = new THREE.Group();
  stage.group.add(root);
  // Every line that can be drawn. `key` names the crease it belongs to, and it
  // only shows once that crease has been folded; raw edges have no key.
  const LINES = [];
  OUTER.filter(n=>!CORNERS.includes(n)).forEach(m=>LINES.push({ a:'Ctr', b:m, key:m }));
  CORNERS.forEach(c=>LINES.push({ a:'Ctr', b:'f'+c, key:c, ridge:c }, { a:'f'+c, b:c, key:c, ridge:c }));
  EDGE_NAMES.forEach(n=>{
    const { corner:c, mid:m } = EDGE_PTS[n], i='i'+n, g='g'+n, h='h'+n;
    LINES.push({ a:'Ctr', b:i, key:n }, { a:i, b:n, key:n });
    LINES.push({ a:c, b:i, key:'edge'+c }, { a:i, b:h, key:'edge'+c });
    LINES.push({ a:m, b:i, key:'petal'+c }, { a:'f'+c, b:i, key:'petal'+c }, { a:g, b:i, key:'down'+c });
    LINES.push({ a:m, b:h }, { a:h, b:g }, { a:g, b:n }, { a:n, b:c });
  });

  // The same creases for the lily, cut where the new one crosses them.
  const LILY_LINES = EDGE_NAMES.flatMap(half=>{
    const c = EDGE_PTS[half].corner, list = ['Ctr m','Ctr f','f a0','Ctr i','i r2','r n','i q2','i u2','u h','i t2','t m','i w2','w f','i s2','s g','m h','h g','g n','n z0'];
    for(let j=0;j<CURLS;j++) ['a','b','z'].forEach(k=>list.push(`${k}${j} ${k}${j+1}`));
    const fold = ['Ctr w','w b0','Ctr t','t u','u s','s r','r b0'];
    return [...list, ...fold].map(e=>{ const [a,b] = e.split(' '); return { half, a, b, narrow: fold.includes(e) ? c : null }; });
  });

  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(Math.max(PANELS.length, LILY_PANELS.length) * 3 * 3);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  root.add(new THREE.Mesh(geometry, stage.paper({ flatShading:true })));
  const linePositions = new Float32Array(Math.max(LINES.length, LILY_LINES.length) * 6);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const lineMat = new THREE.LineBasicMaterial({ color: 0x20242A, transparent:true, opacity:0.4 });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  root.add(lines);
  lines.frustumCulled = root.children[0].frustumCulled = false;

  // `lift` is display-only: a folded flap can land exactly coplanar with
  // the static half underneath it (the physics is correct — the paper
  // really is two flat layers in the same place), and without help the
  // GPU's depth test resolves that tie arbitrarily, pixel by pixel. This
  // nudges the currently-folding points up in world space so the moving
  // flap reliably draws on top, the way it would in real, non-zero-thickness
  // paper. It never touches `particles`, so the solver keeps working with
  // exact positions.
  // Real paper only shows a crease once you've actually folded it there —
  // a blank sheet has none. `crease`-driven fold steps (the flat-sheet
  // creases, before the collapse) each name the 2 OUTER points their fold
  // axis runs through; once that fold has happened at least once (folded,
  // even if since unfolded — a crease doesn't un-happen), the Ctr–point
  // spoke to each of them is drawn from then on. Steps without a plain
  // `crease` (collapse, press, flip) don't add to this — they reuse
  // creases already made, rather than scoring new ones with a simple
  // 2-point line. Ring/boundary edges are the sheet's own physical edge,
  // not a crease, so those always draw.
  function madeCreasePoints(uptoIndex, activeStep){
    const set = new Set();
    const made = STEPS.slice(0, uptoIndex);
    if(activeStep) made.push(activeStep);
    made.forEach(s=>{
      if(s.kite){ if(s.flap) set.add({crease:'edge', petal:'petal', down:'down'}[s.kite]+s.flap); }
      else if(s.bring) creasesOf(s).forEach(n=>set.add(n));
      else if(s.crease) s.crease.forEach(n=>set.add(n));
    });
    return set;
  }

  // Each flap of the pressed base is 2 plies in (almost exactly) the same
  // plane, so nothing in the exact positions says which one is on top.
  // Display-only paper thickness: at the crossing point, each ply sits
  // slightly to its own outer side. On a flap that's folding, the offset
  // turns with it, which is what puts the other ply on top once it's over.
  const PLY = 0.1;
  function plyOffsets(frame, activeStep){
    const out = {}, press = STEPS.findIndex(s=>s.type==='press');
    if(stepIndex > KITE_START || (stepIndex===KITE_START && activeStep)) return out;
    if(stepIndex < press || (stepIndex===press && !activeStep)) return out;
    const amount = PLY * (activeStep && activeStep.type==='press' ? activeStep.progress : 1);
    const current = activeStep || STEPS[stepIndex-1];
    // A squashed flap's 2 plies lie side by side, so they need no spacing.
    const spacing = {}, paged = new Set(STEPS.slice(0, stepIndex).filter(s=>s.page).map(s=>s.page));
    STEPS.slice(0, stepIndex).forEach(s=>{ if(s.squash) spacing[s.squash] = 0; });
    if(activeStep && activeStep.squash) spacing[activeStep.squash] = 1 - activeStep.progress;
    CORNERS.forEach(corner=>{
      const room = amount * (corner in spacing ? spacing[corner] : 1);
      // A kite closed like a book has 2 panels folded together at each of its
      // creases. Whichever of the corner and the edge midpoint lies higher at
      // the center line tells which of the 2 panels is on top.
      const paging = activeStep && activeStep.page===corner ? activeStep.paging : null;
      if(paging || paged.has(corner)){
        EDGE_NAMES.filter(n=>EDGE_PTS[n].corner===corner).forEach(n=>{
          let up;
          if(paging) up = rotateAroundAxisAtOrigin({x:0, y:0, z:PLY*paging.settle}, paging.axis, n===paging.high ? paging.angle : 0);
          else {
            const mid = frame[EDGE_PTS[n].mid];
            const tipZ = frame.Ctr.z + (frame[corner].z-frame.Ctr.z)*Math.SQRT1_2;
            up = {x:0, y:0, z: tipZ > mid.z ? PLY : -PLY};
          }
          out[n] = { tip: up, rest: vscale(up, -1) };
        });
        return;
      }
      const pair = EDGE_NAMES.filter(n=>EDGE_PTS[n].corner===corner).sort((a,b)=>frame[a].z-frame[b].z);
      const turned = current.turned && current.turned.corner===corner ? current.turned : null;
      pair.forEach((n,i)=>{
        const rest = {x:0, y:0, z: i ? room : -room};
        out[n] = { rest, tip: turned ? rotateAroundAxisAtOrigin(rest, turned.axis, turned.angle) : rest };
      });
    });
    return out;
  }

  function applyLily(activeStep){
    let v = 0;
    LILY_PANELS.forEach(({half,pts})=>pts.forEach(k=>{ const p = lilyPose[half][k]; positions[v++]=p.x; positions[v++]=p.y; positions[v++]=p.z; }));
    geometry.setDrawRange(0, v/3);
    geometry.attributes.position.needsUpdate = true;
    geometry.computeVertexNormals();
    const narrow = (activeStep || STEPS[stepIndex-1]).after.narrow;
    v = 0;
    LILY_LINES.forEach(line=>{
      const shown = !line.narrow || narrow[line.narrow];
      [line.a, shown ? line.b : line.a].forEach(k=>{ const p = lilyPose[line.half][k]; linePositions[v++]=p.x; linePositions[v++]=p.y; linePositions[v++]=p.z; });
    });
    lineGeo.setDrawRange(0, v/3);
    lineGeo.attributes.position.needsUpdate = true;
  }

  function applyFrame(frame, lift, activeStep){
    if(lilyPose){ applyLily(activeStep); return; }
    geometry.setDrawRange(0, PANELS.length*3);
    lineGeo.setDrawRange(0, LINES.length*2);
    const liftPts = lift && lift.points, liftAmt = lift ? lift.amount : 0;
    // A crossing point rides on its raw edge, so it lifts in proportion to
    // that edge's two ends — otherwise the edge would dip through the paper.
    function liftShare(name){
      const e = EDGE_PTS[name], q = SUB[name];
      if(e) return liftShare(e.mid)*(1-e.t) + liftShare(e.corner)*e.t;
      if(q) return liftShare(q.a)*(1-q.t) + liftShare(q.b)*q.t;
      return liftPts && liftPts.has(name) ? 1 : 0;
    }
    function liftedY(name, p){ return p.y + liftAmt*liftShare(name); }
    const ply = plyOffsets(frame, activeStep);
    // Points along a creased edge share its spacing in proportion.
    function spacing(name, side){
      if(ply[name]) return ply[name][side];
      const q = SUB[name];
      return q && ply[q.b] ? vscale(ply[q.b][side], q.t) : null;
    }
    const over = (activeStep || STEPS[stepIndex-1] || {}).over;
    let vi = 0;
    PANELS.forEach(({pts, ply:side, half})=>{
      const turning = over && pts.includes('g'+half);
      pts.forEach(name=>{
        let p = turning && over[name] || frame[name];
        const gap = spacing(name, side);
        if(gap) p = vadd(p, gap);
        positions[vi*3]=p.x; positions[vi*3+1]=liftedY(name,p); positions[vi*3+2]=p.z;
        vi++;
      });
    });
    geometry.attributes.position.needsUpdate = true;
    geometry.computeVertexNormals();
    const creased = madeCreasePoints(stepIndex, activeStep);
    const openKites = new Set();
    [...STEPS.slice(0, stepIndex), ...(activeStep ? [activeStep] : [])].forEach(s=>{
      if(s.squash && (s!==activeStep || s.progress > 0.95)) openKites.add(s.squash);
      if(s.page) openKites.delete(s.page);
      if(s.kite) openKites.clear();
    });
    LINES.forEach((line,i)=>{
      const shown = !line.key || creased.has(line.key);
      [line.a, shown ? line.b : line.a].forEach((name,k)=>{
        let p = frame[name];
        const gap = spacing(name, 'rest');
        if(gap) p = vadd(p, gap);
        // An open kite's center crease lies in the shallow valley between its
        // 2 halves; raise it a hair to the outside so they don't hide it.
        if(openKites.has(line.ridge)){
          const mid = EDGE_NAMES.find(n=>EDGE_PTS[n].corner===line.ridge);
          const outward = Math.sign(frame[line.ridge].z - frame[EDGE_PTS[mid].mid].z);
          p = vadd(p, {x:0, y:0, z: outward*(name==='Ctr' ? 0.05 : name===line.ridge ? 0.15 : 0.1)});
        }
        const at = (i*2+k)*3;
        linePositions[at]=p.x; linePositions[at+1]=liftedY(name,p); linePositions[at+2]=p.z;
      });
    });
    lineGeo.attributes.position.needsUpdate = true;
  }

  // Whichever fold most recently completed (if any) determines whether
  // anything needs lifting in the current, settled/resting state.
  function currentLift(){
    if(stepIndex>0 && STEPS[stepIndex-1].moving){
      return { points: new Set(STEPS[stepIndex-1].moving), amount: 0.3 };
    }
    return null;
  }

  // 'press' re-derives each frame from this step's real starting pose (see
  // pbdFrameForStep), not an idealized constant — using one that doesn't
  // match can be a mirror image (same edge lengths, opposite chirality),
  // which would flip every panel's visible face with no folding motion to
  // justify it.
  function captureStepRef(step, fromParticles){
    const ref = {};
    ALL.forEach(n => ref[n] = {...fromParticles[n]});
    step.ref = ref;
    delete step._axis;
    step.settled = false;
  }

  // ==========================================================================
  // Showing any step, at any moment
  // ==========================================================================
  let stepIndex = 0;
  const particles = {};
  ALL.forEach(n => { particles[n] = {...FLAT[n]}; });
  // The paper as every step finds it. The solver carries on from where the paper
  // was, so these are worked out once, in order, and kept.
  const found = [];
  const keep = () => found.push({ points:Object.fromEntries(ALL.map(n => [n, {...particles[n]}])), pose:lilyPose });
  const put = n => { ALL.forEach(name => { particles[name] = {...found[n].points[name]}; }); lilyPose = found[n].pose; };
  keep();
  STEPS.forEach((step,i) => {
    if(step.type==='unfold'){ frameForStep(STEPS[i-1], 0, particles); if(!STEPS[i-1].kite) put(i-1); keep(); return; }
    if(step.needsRef) captureStepRef(step, particles);
    if(step.kite || step.lily) frameForStep(step, 1, particles);
    else for(let f=1; f<=24; f++) frameForStep(step, f/24, particles);
    keep();
  });
  let last = { n:-1, p:0 };
  function draw(n, p){
    if(n < 0) n = p = 0;
    const back = STEPS[n].type==='unfold', step = back ? STEPS[n-1] : STEPS[n];
    if(p >= 1){ // at rest
      put(back ? n-1 : n); if(step.needsRef) captureStepRef(step, particles);
      frameForStep(step, back ? 0 : 1, particles); // steps note where their layers ended up
      stepIndex = n+1; put(n+1); last = { n:-1, p:0 };
      applyFrame(particles, currentLift());
    } else {
      stepIndex = n;
      // Going on from the last moment drawn, in small moves, keeps the solver on course.
      if(last.n!==n || p < last.p){ put(back ? n-1 : n); if(step.needsRef) captureStepRef(step, particles); if(back) frameForStep(step, 1, particles); put(n); last = { n, p:0 }; }
      for(let left = Math.ceil((p-last.p)*24), from = last.p, i = 1; i <= Math.max(1,left); i++){ const q = from+(p-from)*i/Math.max(1,left); frameForStep(step, back ? 1-q : q, particles); }
      last = { n, p };
      applyFrame(particles, step.moving ? { points:new Set(step.moving), amount:(back ? 1-p : p)*0.3 } : null, step);
    }
    stage.changed();
  }
  function stretch(){
    let most = 0;
    if(lilyPose) LILY_EDGES.forEach(({half,a,b,len}) => { most = Math.max(most, Math.abs(dist(lilyPose[half][a], lilyPose[half][b]) - len)); });
    else RIGID_EDGES.forEach(([a,b,rest]) => { most = Math.max(most, Math.abs(dist(particles[a], particles[b]) - rest)); });
    return most;
  }
  const plan = STEPS.map(s => ({ label:s.label, text:s.instruction, move:s.type, length:/collapse|press|squash|petal|shape/.test(s.type) ? 2000 : 1200 }));
  return { root, plan, draw, ready:() => true, hurry:() => Promise.resolve(), get stretch(){ return stretch(); } };
}
