// Blows air into a folded model. Nothing here knows about any one model:
//   1. find the closed space between the layers
//   2. the paper around that space is the skin; every other layer lies against
//      the skin and moves with it
//   3. fill the space little by little, and each time look for the shape where
//      the paper keeps its size, its flat parts stay flat and its creases turn
// Folding flat needs only straight creases, but on the way to a cube the paper
// has to curve, so those moments are worked out approximately.
const Blow = (() => {
  const F = typeof Folder !== 'undefined' ? Folder : require('./folder.js');
  const { sub, add, mul, dot, cross, len, unit, mid, go, undo, sideOf } = F;
  const MESH = 5, MOMENTS = 12, GUIDE = 0.06, CLOSE = 2e-3;
  const near = (a,b) => Math.abs(a[0]-b[0]) < CLOSE && Math.abs(a[1]-b[1]) < CLOSE;
  const spotKey = p => Math.round(p[0]*100+0.137)+','+Math.round(p[1]*100+0.137); // the shift keeps halves from landing on either side
  const center = poly => mul(poly.reduce(add), 1/poly.length);

  // ---- 1. The closed space ----
  // Looks straight through the model at many places. Between 2 neighboring
  // layers there is a gap; air gets from a gap here to one next door unless
  // paper is in the way, or both are the inside of a fold.
  function space(pieces){
    const flat = pieces.map(F.placed), all = flat.flat(), low = [0,1].map(i => Math.min(...all.map(p => p[i]))), high = [0,1].map(i => Math.max(...all.map(p => p[i])));
    const step = Math.max(high[0]-low[0], high[1]-low[1])/44, wide = Math.ceil((high[0]-low[0])/step)+2, tall = Math.ceil((high[1]-low[1])/step)+2;
    const seams = F.joints(pieces).map(j => ({ a:j.a, b:j.b, from:go(pieces[j.a].at,j.from), to:go(pieces[j.a].at,j.to), folded:F.flipped(pieces[j.a].at)!==F.flipped(pieces[j.b].at) }));
    const spots = [];
    for(let y=0; y<tall; y++) for(let x=0; x<wide; x++){
      const p = [low[0]+(x-0.63)*step, low[1]+(y-0.59)*step];
      spots.push({ p, stack:pieces.map((_,k) => k).filter(k => F.inside(flat[k], p)) });
    }
    const first = []; let count = 0;
    spots.forEach((s,i) => { first[i] = count; count += s.stack.length+1; });
    const home = Array.from({ length:count }, (_,i) => i), find = i => home[i]===i ? i : (home[i] = find(home[i]));
    const crosses = (s, p, q) => {
      const d = sub(q,p), e = sub(s.to,s.from), w = cross(d,e);
      if(Math.abs(w) < 1e-9) return -1;
      const t = cross(sub(s.from,p),e)/w, u = cross(sub(s.from,p),d)/w;
      return t >= 0 && t <= 1 && u > -1e-3 && u < 1.001 ? t : -1;
    };
    // From one spot to the next, stopping between any 2 edges on the way.
    const walk = (i, j) => {
      const p = spots[i].p, d = sub(spots[j].p,p), at = seams.map(s => crosses(s, p, spots[j].p)).filter(t => t >= 0).sort((a,b) => a-b);
      let last = i;
      at.slice(1).forEach((t,n) => {
        if(t-at[n] < 1e-4) return;
        const q = add(p, mul(d,(t+at[n])/2)), stack = pieces.map((_,k) => k).filter(k => F.inside(flat[k], q));
        spots.push({ p:q, stack }); first.push(home.length);
        for(let g=0; g<=stack.length; g++) home.push(home.length);
        meet(last, spots.length-1); last = spots.length-1;
      });
      meet(last, j);
    };
    const meet = (i, j) => {
      const A = spots[i], B = spots[j];
      if(!A.stack.length && !B.stack.length){ home[find(first[i])] = find(first[j]); return; }
      const cut = seams.filter(s => crosses(s, A.p, B.p) >= 0), same = [];
      A.stack.forEach((k,n) => {
        const m = B.stack.indexOf(k);
        if(m >= 0) same.push([n,m]);
        else cut.filter(s => !s.folded).forEach(s => { const other = s.a===k ? s.b : s.b===k ? s.a : -1, o = B.stack.indexOf(other); if(o >= 0) same.push([n,o]); });
      });
      const shut = stack => cut.filter(s => s.folded).map(s => [stack.indexOf(s.a), stack.indexOf(s.b)].sort((x,y) => x-y)).filter(([x]) => x >= 0);
      const shutA = shut(A.stack), shutB = shut(B.stack), open = (g, list) => !list.some(([x,y]) => g > x && g <= y);
      for(let g=0; g<=A.stack.length; g++) if(open(g,shutA)) for(let h=0; h<=B.stack.length; h++){
        if(open(h,shutB) && same.every(([n,m]) => (n < g) === (m < h))) home[find(first[i]+g)] = find(first[j]+h);
      }
    };
    const grid = spots.length;
    for(let i=0; i<grid; i++){ if(i%wide < wide-1) walk(i, i+1); if(i+wide < grid) walk(i, i+wide); }
    spots.length = grid;
    // The largest space that isn't open to the outside.
    const outside = find(first[0]), sizes = new Map();
    spots.forEach((s,i) => { const here = new Set(); for(let g=1; g<s.stack.length; g++) here.add(find(first[i]+g)); here.delete(outside); here.forEach(r => sizes.set(r, (sizes.get(r)||0)+1)); });
    const best = [...sizes].sort((a,b) => b[1]-a[1])[0], covered = spots.filter(s => s.stack.length).length;
    if(!best || best[1] < covered*0.25) throw new Error('There is no closed space in the model to blow into');
    const isSpace = (i,g) => find(first[i]+g)===best[0];
    // The skin, and which part of it every other layer lies against.
    const skin = new Map(), votes = pieces.map(() => new Map());
    spots.forEach((s,i) => { for(let g=1; g<s.stack.length; g++) if(isSpace(i,g)){
      [[s.stack[g-1],1],[s.stack[g],-1]].forEach(([k,side]) => { skin.set(k, (skin.get(k)||0)+side); }); // side: where the air is
    } });
    spots.forEach((s,i) => s.stack.forEach((k,n) => {
      if(skin.has(k)) return;
      for(const way of [-1,1]) for(let m=n; ; m+=way){
        const gap = way < 0 ? m : m+1;
        if(gap < 1 || gap >= s.stack.length || isSpace(i,gap)) break;
        const next = s.stack[m+way];
        if(skin.has(next)){ votes[k].set(next, (votes[k].get(next)||0)+1/Math.abs(m+way-n)); break; }
      }
    }));
    return { flat, skin, host:votes.map(v => v.size ? [...v].sort((a,b) => b[1]-a[1])[0][0] : -1) };
  }

  // A pointed end can't stay pointed when air comes in: its tip is pressed flat
  // along the line between the corners next to it. Creases that line.
  function creaseTips(pieces, found){
    let ring = F.hull([...found.skin.keys()].flatMap(k => found.flat[k]));
    ring = ring.filter((p,i) => { const a = sub(p, ring[(i+ring.length-1)%ring.length]), b = sub(ring[(i+1)%ring.length], p); return Math.abs(cross(unit(a),unit(b))) > 0.02; });
    const n = ring.length, lines = [];
    ring.forEach((p,i) => {
      const a = ring[(i+n-1)%n], b = ring[(i+1)%n], angle = Math.acos(dot(unit(sub(a,p)), unit(sub(b,p))))*180/Math.PI;
      if(n > 4 && angle < 100) lines.push({ p:a, d:unit(sub(b,a)), tip:p });
    });
    let out = pieces;
    lines.forEach(line => { out = out.flatMap(piece => {
      const at = F.placed(piece), back = undo(piece.at), parts = [1,-1].map(s => F.clip(at, line, s)).filter(Boolean);
      return parts.length < 2 ? [piece] : parts.map(poly => ({ ...piece, poly:poly.map(q => go(back,q)) }));
    }); });
    return { pieces:out, lines };
  }

  // ---- 2. The skin as a mesh ----
  function mesh(pieces, found, lines){
    const { flat, skin, host } = found, ids = [...skin.keys()];
    const marks = []; // corners of any part of the skin, where they lie
    ids.forEach(k => flat[k].forEach(p => { if(!marks.some(q => near(p,q))) marks.push(p); }));
    let tris = [];
    ids.forEach(k => {
      const poly = flat[k], ring = [];
      poly.forEach((a,i) => {
        const b = poly[(i+1)%poly.length], size = len(sub(b,a));
        if(size < CLOSE) return;
        const u = unit(sub(b,a));
        marks.map(q => ({ q, along:dot(sub(q,a),u), off:Math.abs(cross(u,sub(q,a))) })).filter(e => e.off < CLOSE && e.along > -CLOSE && e.along < size-CLOSE)
          .sort((x,y) => x.along-y.along).forEach(e => { if(!ring.some(r => near(r,e.q))) ring.push(e.q); });
      });
      if(ring.length===3) tris.push({ k, at:ring });
      else { const c = center(poly); ring.forEach((a,i) => tris.push({ k, at:[c, a, ring[(i+1)%ring.length]] })); }
    });
    // Halve the longest lines, in every layer at once, so the layers keep matching.
    for(;;){
      let longest = MESH+1e-6, line = null;
      tris.forEach(({at}) => at.forEach((a,i) => { const b = at[(i+1)%3], d = len(sub(b,a)); if(d > longest){ longest = d+1e-6; line = [a,b]; } }));
      if(!line) break;
      const m = mid(...line);
      tris = tris.flatMap(t => {
        const i = [0,1,2].find(i => { const a = t.at[i], b = t.at[(i+1)%3]; return near(a,line[0]) && near(b,line[1]) || near(a,line[1]) && near(b,line[0]); });
        if(i===undefined) return [t];
        const a = t.at[i], b = t.at[(i+1)%3], c = t.at[(i+2)%3];
        return [{ k:t.k, at:[a,m,c] }, { k:t.k, at:[m,b,c] }];
      });
    }
    // Corners are the same point when the paper joins them, directly or through
    // a layer that lies against the skin.
    const nodes = new Map(), list = [], home = [], find = i => home[i]===i ? i : (home[i] = find(home[i]));
    const node = (k,p) => { const key = k+':'+spotKey(p); if(!nodes.has(key)){ nodes.set(key, list.length); home.push(list.length); list.push({ k, p, q:go(undo(pieces[k].at), p) }); } return nodes.get(key); };
    tris.forEach(t => { t.ids = t.at.map(p => node(t.k,p)); });
    const onSheet = new Map();
    list.forEach((n,i) => { const key = spotKey(n.q); if(onSheet.has(key)) home[find(i)] = find(onSheet.get(key)); else onSheet.set(key, i); });
    list.forEach((n,i) => host.forEach((h,k) => {
      if(h < 0 || skin.has(k) || !F.inside(pieces[k].poly, n.q) || !near(go(pieces[k].at,n.q), n.p)) return;
      const other = nodes.get(h+':'+spotKey(n.p));
      if(other !== undefined) home[find(i)] = find(other);
    }));
    const number = new Map(), points = [];
    list.forEach((n,i) => { const r = find(i); if(!number.has(r)){ number.set(r, points.length); points.push(n.p); } });
    tris.forEach(t => {
      t.v = t.ids.map(i => number.get(find(i)));
      // Turned so that the air is behind the triangle.
      const up = Math.sign(cross(sub(t.at[1],t.at[0]), sub(t.at[2],t.at[0]))), air = Math.sign(skin.get(t.k));
      if(up*air > 0){ t.v = [t.v[0],t.v[2],t.v[1]]; t.at = [t.at[0],t.at[2],t.at[1]]; }
    });
    // Across each line: does the paper lie flat there, or can it turn?
    const edges = new Map();
    tris.forEach((t,n) => t.v.forEach((a,i) => { const b = t.v[(i+1)%3], key = Math.min(a,b)+','+Math.max(a,b); if(!edges.has(key)) edges.set(key, []); edges.get(key).push({ n, c:t.v[(i+2)%3], at:[t.at[i],t.at[(i+1)%3],t.at[(i+2)%3]] }); }));
    const open = [...edges.values()].filter(e => e.length!==2).length;
    const lengths = [], bends = [];
    edges.forEach((sides, key) => {
      const [a,b] = key.split(',').map(Number), [p,q,c] = sides[0].at;
      lengths.push([a,b,len(sub(p,q))]);
      if(sides.length!==2) return;
      const [m,n] = sides.map(s => tris[s.n].k), d = sides[1].at[2], whole = cross(sub(q,p),sub(c,p));
      const h = cross(sub(d,p),sub(c,p))/whole, g = cross(sub(q,p),sub(d,p))/whole; // d = p + h(q-p) + g(c-p)
      const [i,j] = near(points[a],p) ? [a,b] : [b,a], tip = lines.some(l => Math.abs(sideOf(l,p)) < CLOSE && Math.abs(sideOf(l,q)) < CLOSE);
      if(g > 0 || tip) return; // a fold, or a new crease: turns freely
      const size = len(sub(p,q));
      bends.push({ at:[i,j,sides[0].c,sides[1].c], share:[-(1-h-g),-h,-g,1], weight:(m===n ? 1 : 0.6)*Math.sqrt(size/Math.max(0.5, Math.abs(whole)/size)) });
    });
    return { tris, points, lengths, bends, open };
  }

  // ---- 3. Filling it ----
  function solver({ tris, points, lengths, bends }, FLAT){
    const count = points.length, size = 3*count, LENGTH = 1;
    const volume = x => { let v = 0; for(const { v:[a,b,c] } of tris){ const A = 3*a, B = 3*b, C = 3*c;
      v += x[A]*(x[B+1]*x[C+2]-x[B+2]*x[C+1]) - x[A+1]*(x[B]*x[C+2]-x[B+2]*x[C]) + x[A+2]*(x[B]*x[C+1]-x[B+1]*x[C]); } return v/6; };
    const swell = x => { const g = new Float64Array(size); for(const { v } of tris) for(let i=0;i<3;i++){ const A = 3*v[i], B = 3*v[(i+1)%3], C = 3*v[(i+2)%3];
      g[A] += (x[B+1]*x[C+2]-x[B+2]*x[C+1])/6; g[A+1] += (x[B+2]*x[C]-x[B]*x[C+2])/6; g[A+2] += (x[B]*x[C+1]-x[B+1]*x[C])/6; } return g; };
    const L = lengths.length, B = bends.length;
    const cost = (x, aim, force, goal) => {
      let sum = 0;
      if(goal) for(let i=0;i<size;i++){ const d = (x[i]-goal[i])*GUIDE; sum += d*d; }
      for(const [a,b,s] of lengths){ const d = Math.hypot(x[3*a]-x[3*b], x[3*a+1]-x[3*b+1], x[3*a+2]-x[3*b+2])-s; sum += d*d*LENGTH/Math.max(s,0.5); }
      for(const { at, share, weight } of bends) for(let c=0;c<3;c++){ const o = share[0]*x[3*at[0]+c]+share[1]*x[3*at[1]+c]+share[2]*x[3*at[2]+c]+share[3]*x[3*at[3]+c]; sum += o*o*weight*weight*FLAT*FLAT; }
      if(force){ const d = (volume(x)-aim)*force; sum += d*d; }
      return sum;
    };
    return function* settle(x, aim, force, rounds, goal){
      let caution = 1e-3, now = cost(x,aim,force,goal), slow = 0;
      for(let round=0; round<rounds && slow<3; round++){
        yield; // so a page can keep moving meanwhile
        // Every wish as a row: treat it as linear, solve, repeat.
        const dir = new Float64Array(3*L), pull = new Float64Array(size), scale = new Float64Array(size);
        lengths.forEach(([a,b,s],n) => {
          const d = [0,1,2].map(c => x[3*a+c]-x[3*b+c]), l = Math.hypot(...d) || 1e-9, w = Math.sqrt(LENGTH/Math.max(s,0.5)), off = (l-s)*w;
          for(let c=0;c<3;c++){ const v = d[c]/l*w; dir[3*n+c] = v; pull[3*a+c] -= v*off; pull[3*b+c] += v*off; scale[3*a+c] += v*v; scale[3*b+c] += v*v; }
        });
        for(const { at, share, weight } of bends){ const w = weight*FLAT; for(let c=0;c<3;c++){ let o = 0; for(let j=0;j<4;j++) o += share[j]*x[3*at[j]+c]; for(let j=0;j<4;j++){ pull[3*at[j]+c] -= share[j]*o*w*w; scale[3*at[j]+c] += share[j]*share[j]*w*w; } } }
        if(goal) for(let i=0;i<size;i++){ pull[i] -= (x[i]-goal[i])*GUIDE*GUIDE; scale[i] += GUIDE*GUIDE; }
        let g = null;
        if(force){ g = swell(x); const off = (volume(x)-aim)*force; for(let i=0;i<size;i++){ g[i] *= force; pull[i] -= g[i]*off; scale[i] += g[i]*g[i]; } }
        const times = (d, out) => {
          out.fill(0);
          for(let n=0;n<L;n++){ const a = 3*lengths[n][0], b = 3*lengths[n][1], m = 3*n, s = dir[m]*(d[a]-d[b])+dir[m+1]*(d[a+1]-d[b+1])+dir[m+2]*(d[a+2]-d[b+2]); for(let c=0;c<3;c++){ out[a+c] += dir[m+c]*s; out[b+c] -= dir[m+c]*s; } }
          for(let n=0;n<B;n++){ const { at, share, weight } = bends[n], w = weight*weight*FLAT*FLAT; for(let c=0;c<3;c++){ const o = w*(share[0]*d[3*at[0]+c]+share[1]*d[3*at[1]+c]+share[2]*d[3*at[2]+c]+share[3]*d[3*at[3]+c]); for(let j=0;j<4;j++) out[3*at[j]+c] += share[j]*o; } }
          if(goal) for(let i=0;i<size;i++) out[i] += d[i]*GUIDE*GUIDE;
          if(g){ let s = 0; for(let i=0;i<size;i++) s += g[i]*d[i]; for(let i=0;i<size;i++) out[i] += g[i]*s; }
        };
        let better = false;
        for(let attempt=0; attempt<6 && !better; attempt++){
          const step = new Float64Array(size), r = pull.slice(), damp = scale.map(v => caution*(v+0.05)), quick = scale.map((v,i) => 1/(v+damp[i]+1e-9));
          const z = r.map((v,i) => v*quick[i]), d = z.slice(), Ad = new Float64Array(size);
          let left = 0; for(let i=0;i<size;i++) left += r[i]*z[i];
          const start = left;
          for(let k=0; k<250 && left>start*1e-7; k++){
            if(k%20===19) yield;
            times(d, Ad);
            let bottom = 0; for(let i=0;i<size;i++){ Ad[i] += d[i]*damp[i]; bottom += d[i]*Ad[i]; }
            const by = left/bottom; let next = 0;
            for(let i=0;i<size;i++){ step[i] += by*d[i]; r[i] -= by*Ad[i]; z[i] = r[i]*quick[i]; next += r[i]*z[i]; }
            for(let i=0;i<size;i++) d[i] = z[i]+d[i]*next/left;
            left = next;
          }
          let most = 0; for(let i=0;i<size;i++) most = Math.max(most, Math.abs(step[i]));
          const by = Math.min(1, 4/most), tried = x.map((v,i) => v+step[i]*by), then = cost(tried,aim,force,goal);
          if(then < now){ better = true; slow = (now-then) < now*3e-3 ? slow+1 : 0; x = tried; now = then; caution = Math.max(1e-7, caution/5); }
          else caution = Math.max(caution,1e-6)*8;
        }
        if(!better || now < 1e-9) break;
      }
      return { x, cost:now, volume:volume(x) };
    };
  }
  const stretchOf = (lengths, x) => lengths.map(([a,b,s]) => Math.abs(Math.hypot(...[0,1,2].map(c => x[3*a+c]-x[3*b+c]))-s)).sort((a,b) => a-b);

  // Turns and slides a shape to lie as much as possible like another one.
  function align(x, like){
    const n = x.length/3, a = [0,0,0], b = [0,0,0], H = [[0,0,0],[0,0,0],[0,0,0]];
    for(let i=0;i<n;i++) for(let c=0;c<3;c++){ a[c] += x[3*i+c]/n; b[c] += like[3*i+c]/n; }
    for(let i=0;i<n;i++) for(let r=0;r<3;r++) for(let c=0;c<3;c++) H[r][c] += (x[3*i+r]-a[r])*(like[3*i+c]-b[c]);
    const [[A,B,C],[D,E,G],[I,J,K]] = H, N = [[A+E+K,G-J,I-C,B-D],[G-J,A-E-K,B+D,I+C],[I-C,B+D,E-A-K,G+J],[B-D,I+C,G+J,K-A-E]];
    const lift = N.flat().reduce((sum,v) => sum+Math.abs(v), 0) || 1;
    let q = [1,0.01,0.01,0.01];
    for(let k=0;k<400;k++){ const p = N.map((row,i) => row.reduce((sum,v,j) => sum+v*q[j], q[i]*lift*0.1)), l = Math.hypot(...p); q = p.map(v => v/l); }
    const [w,u,v,z] = q, R = [[1-2*(v*v+z*z),2*(u*v-w*z),2*(u*z+w*v)],[2*(u*v+w*z),1-2*(u*u+z*z),2*(v*z-w*u)],[2*(u*z-w*v),2*(v*z+w*u),1-2*(u*u+v*v)]];
    return x.map((_,m) => { const c = m%3, i = m-c; return b[c]+R[c][0]*(x[i]-a[0])+R[c][1]*(x[i+1]-a[1])+R[c][2]*(x[i+2]-a[2]); });
  }

  // The whole job: from a flat model to one full of air.
  // Gives control back now and then; call `work` to do it in one go.
  function* working(before){
    const { pieces, lines } = creaseTips(before, space(before));
    const found = space(pieces), net = mesh(pieces, found, lines), count = net.points.length;
    // The layers start pressed together, a hair apart.
    const start = new Float64Array(3*count), seen = new Float64Array(count), order = [...found.skin.keys()].sort((a,b) => a-b);
    net.points.forEach((p,i) => { start[3*i] = p[0]; start[3*i+1] = p[1]; });
    net.tris.forEach(t => t.v.forEach(i => { start[3*i+2] += (order.indexOf(t.k)/(order.length-1)-0.5)*0.4; seen[i]++; }));
    seen.forEach((n,i) => { start[3*i+2] /= n; });
    // Pump it up well past full, then let go: it comes to rest where nothing
    // has to bend or stretch. That is the finished shape.
    const pump = solver(net, 0.3), size = net.tris.reduce((sum,t) => sum+Math.abs(cross(sub(t.at[1],t.at[0]),sub(t.at[2],t.at[0])))/2, 0), most = Math.pow(size/6, 1.5);
    let s = { x:start };
    for(const part of [0.25,0.6,1,1.6]) s = yield* pump(s.x, most*part, part > 1 ? 1e-3 : 3e-3, 15);
    s = yield* pump(s.x, 0, 0, 40);
    const end = align(s.x, start), full = s.volume;
    // The way there: each moment starts from the one before and is drawn gently
    // toward its place on the way, while the paper keeps its size.
    const guide = solver(net, 0.12), moments = [start];
    let x = start;
    for(let m=1; m<MOMENTS; m++){
      const p = m/MOMENTS, goal = start.map((v,i) => v+(end[i]-v)*p);
      x = (yield* guide(x.map((v,i) => v+(goal[i]-v)*0.5), 0, 0, 12, goal)).x;
      moments.push(x);
    }
    moments.push(end);
    return { pieces, found, net, moments, full };
  }

  // Pieces in space at any moment: `frame(p)` as folder.js wants it.
  function show({ pieces, found, net, moments }){
    const { skin, host, flat } = found, height = F.heights(pieces), last = moments.length-1;
    const byPiece = new Map([...skin.keys()].map(k => [k, net.tris.filter(t => t.k===k)]));
    const shares = ([a,b,c], p) => { const whole = cross(sub(b,a),sub(c,a)), v = cross(sub(p,a),sub(c,a))/whole, w = cross(sub(b,a),sub(p,a))/whole; return [1-v-w,v,w]; };
    const upright = (k, list) => { const back = undo(pieces[k].at), q = list.map(p => go(back,p)); return cross(sub(q[1],q[0]),sub(q[2],q[0])) > 0 ? list : [list[0],list[2],list[1]]; };
    // Every layer is cut along the mesh of the skin it lies on, so it bends with it.
    const patches = pieces.map((piece,k) => {
      const on = skin.has(k) ? k : host[k], under = byPiece.get(on) || [], corners = [];
      const put = (t, p) => corners.push({ t, share:shares(t.at,p) });
      under.forEach(t => {
        if(on===k){ upright(k, t.at).forEach(p => put(t,p)); return; }
        let poly = flat[k];
        const turn = Math.sign(cross(sub(t.at[1],t.at[0]),sub(t.at[2],t.at[0])));
        for(let i=0; i<3 && poly; i++) poly = F.clip(poly, { p:t.at[i], d:unit(sub(t.at[(i+1)%3],t.at[i])) }, turn);
        if(poly) for(let i=1; i<poly.length-1; i++) upright(k, [poly[0],poly[i],poly[i+1]]).forEach(p => put(t,p));
      });
      // The outline, with a stop wherever the skin can bend.
      const ring = flat[k].flatMap((a,i) => {
        const b = flat[k][(i+1)%flat[k].length], d = sub(b,a), stops = new Set([0]);
        if(len(d) < CLOSE) return [];
        under.forEach(t => t.at.forEach((c,j) => {
          const e = sub(t.at[(j+1)%3],c), w = cross(d,e);
          if(Math.abs(w) < 1e-7) return;
          const at = cross(sub(c,a),e)/w, along = cross(sub(c,a),d)/w;
          if(at > 1e-3 && at < 1-1e-3 && along > -1e-3 && along < 1.001) stops.add(Math.round(at*1e4)/1e4);
        }));
        return [...stops].sort((x,y) => x-y).map(t => add(a, mul(d,t)));
      });
      const back = undo(piece.at);
      return { k, on, under, corners, poly:ring.map(p => go(back,p)), lift:on===k ? 0 : Math.abs(height[k]-height[on]), spots:new Map() };
    });
    const place = p => { // smooth movement through the known moments
      const t = p*last, k = Math.min(last-1, Math.floor(t)), u = t-k, [z,a,b,c] = [k-1,k,k+1,k+2].map(n => moments[n]);
      return a.map((v,i) => { const d = b[i]-v, before = z ? (b[i]-z[i])/2 : d, after = c ? (c[i]-v)/2 : d; return v+u*(before+u*(3*d-2*before-after+u*(before+after-2*d))); });
    };
    const frame = p => {
      if(p < 1e-4) return pieces.map((piece,k) => ({ poly:patches[k].poly, to:F.inSpace(piece, height[k]) }));
      const pressed = 1-0.65*Math.min(1,p*4); // the air presses the layers together
      const x = place(Math.min(1,p)), at = i => [x[3*i],x[3*i+1],x[3*i+2]], out = new Map();
      byPiece.forEach((tris,k) => { // which way is out, at every point of the skin
        const n = new Map();
        tris.forEach(({ v }) => {
          const [a,b,c] = v.map(at), u = b.map((s,i) => s-a[i]), w = c.map((s,i) => s-a[i]), m = [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]];
          v.forEach(i => { const s = n.get(i) || [0,0,0]; n.set(i, s.map((q,j) => q+m[j])); });
        });
        n.forEach((s,i) => { const l = Math.hypot(...s) || 1; n.set(i, s.map(q => q/l)); });
        out.set(k, n);
      });
      return patches.map(patch => {
        const n = out.get(patch.on);
        const spot = ({ t, share }) => {
          const pos = [0,0,0], normal = [0,0,0];
          t.v.forEach((i,j) => { const m = n.get(i); for(let c=0;c<3;c++){ normal[c] += share[j]*m[c]; pos[c] += share[j]*(x[3*i+c]+m[c]*patch.lift*pressed); } });
          return { at:pos, normal };
        };
        const mesh = [];
        for(let i=0; i<patch.corners.length; i+=3){
          const tri = patch.corners.slice(i,i+3).map(spot), [a,b,c] = tri.map(s => s.at), u = b.map((s,j) => s-a[j]), w = c.map((s,j) => s-a[j]);
          const facing = (u[1]*w[2]-u[2]*w[1])*tri[0].normal[0]+(u[2]*w[0]-u[0]*w[2])*tri[0].normal[1]+(u[0]*w[1]-u[1]*w[0])*tri[0].normal[2];
          mesh.push(facing < 0 ? tri.map(s => ({ at:s.at, normal:s.normal.map(v => -v) })) : tri);
        }
        const to = q => {
          const key = q[0].toFixed(4)+','+q[1].toFixed(4);
          if(!patch.spots.has(key)){
            const w = go(pieces[patch.k].at, q);
            let best = null;
            patch.under.forEach(t => { const share = shares(t.at,w), low = Math.min(...share); if(!best || low > best.low) best = { t, share, low }; });
            patch.spots.set(key, best);
          }
          return spot(patch.spots.get(key)).at;
        };
        return { poly:patch.poly, to, mesh };
      });
    };
    return { frame };
  }

  function work(before){
    const job = working(before);
    for(;;){ const { done, value } = job.next(); if(done) return value; }
  }

  return { working, show, space, creaseTips, mesh, solver, align, work, stretchOf, MOMENTS };
})();
if(typeof module !== 'undefined') module.exports = Blow;
