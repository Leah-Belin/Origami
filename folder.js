// A general paper folder. A model is a square sheet plus a list of steps such
// as "bring this point to that point"; everything else is worked out here: the
// crease, which layers move with it, how the sheet is cut into flat pieces, and
// which piece ends up on top of which.
//
// A state is a list of pieces, back to front. Each piece is a convex polygon on
// the unfolded sheet (`poly`) and a map `at` that says where it lies in the
// plane. Maps only ever turn, slide or mirror, so the paper cannot stretch.
const Folder = (() => {
  const EPS = 1e-6, NEAR = 1e-4, GAP = 0.025;

  // ---- Plane geometry ----
  const sub = (a,b) => [a[0]-b[0], a[1]-b[1]], add = (a,b) => [a[0]+b[0], a[1]+b[1]];
  const mul = (a,s) => [a[0]*s, a[1]*s], dot = (a,b) => a[0]*b[0]+a[1]*b[1], cross = (a,b) => a[0]*b[1]-a[1]*b[0];
  const len = a => Math.hypot(a[0], a[1]), unit = a => mul(a, 1/len(a)), mid = (a,b) => mul(add(a,b), 0.5);
  // A map is [a,b,c,d,x,y]: (px,py) goes to (a·px+b·py+x, c·px+d·py+y).
  const HERE = [1,0,0,1,0,0];
  const go = (m,p) => [m[0]*p[0]+m[1]*p[1]+m[4], m[2]*p[0]+m[3]*p[1]+m[5]];
  const then = (m,n) => { // first m, then n
    const o = go(n, [m[4],m[5]]);
    return [n[0]*m[0]+n[1]*m[2], n[0]*m[1]+n[1]*m[3], n[2]*m[0]+n[3]*m[2], n[2]*m[1]+n[3]*m[3], o[0], o[1]];
  };
  const undo = m => { // the inverse of a turn, slide or mirror
    const [a,b,c,d,x,y] = m;
    return [a, c, b, d, -(a*x+c*y), -(b*x+d*y)];
  };
  const flipped = m => m[0]*m[3]-m[1]*m[2] < 0;
  const turnBy = angle => [Math.cos(angle), -Math.sin(angle), Math.sin(angle), Math.cos(angle), 0, 0];
  // A line is a point on it and a unit direction.
  const mirrorIn = ({p,d}) => {
    const a = 2*d[0]*d[0]-1, b = 2*d[0]*d[1], o = sub(p, [a*p[0]+b*p[1], b*p[0]-a*p[1]]);
    return [a, b, b, -a, o[0], o[1]];
  };
  const sideOf = (line, q) => cross(line.d, sub(q, line.p));
  // Folding a onto b creases along the line halfway between them.
  const creaseFor = ([a,b]) => { const d = unit(sub(b,a)); return { p:mid(a,b), d:[-d[1],d[0]] }; };

  const area = poly => { let s = 0; poly.forEach((p,i) => { s += cross(p, poly[(i+1)%poly.length]); }); return s/2; };
  // The outline around a set of points, counterclockwise.
  function hull(points){
    // Rounded first: points that differ by a hair would sort in the wrong order.
    const list = points.map(p => p.map(v => Math.round(v*1000)/1000)).sort((a,b) => a[0]-b[0] || a[1]-b[1]), turn = (a,b,c) => cross(sub(b,a), sub(c,a));
    const side = way => way.reduce((out,p) => { while(out.length>1 && turn(out[out.length-2], out[out.length-1], p) <= 0.3) out.pop(); out.push(p); return out; }, []).slice(0,-1);
    return [...side(list), ...side([...list].reverse())];
  }
  // The part of a convex polygon on the side of a line where `sign` points.
  function clip(poly, line, sign){
    const out = [];
    poly.forEach((a,i) => {
      const b = poly[(i+1)%poly.length], sa = sign*sideOf(line,a), sb = sign*sideOf(line,b);
      if(sa > -NEAR) out.push(a);
      if((sa > NEAR && sb < -NEAR) || (sa < -NEAR && sb > NEAR)) out.push(add(a, mul(sub(b,a), sa/(sa-sb))));
    });
    return out.length > 2 && Math.abs(area(out)) > 1e-3 ? out : null;
  }
  function overlap(p, q){
    const turn = Math.sign(area(q));
    let poly = p;
    for(let i=0; i<q.length && poly; i++){
      const a = q[i], b = q[(i+1)%q.length];
      if(len(sub(b,a)) < EPS) continue;
      poly = clip(poly, { p:a, d:unit(sub(b,a)) }, turn);
    }
    return !!poly && Math.abs(area(poly)) > 0.02;
  }
  const inside = (poly, q) => {
    const turn = Math.sign(area(poly));
    return poly.every((a,i) => turn*cross(sub(poly[(i+1)%poly.length],a), sub(q,a)) > -NEAR);
  };
  const placed = piece => piece.poly.map(p => go(piece.at, p));

  // ---- Which pieces are joined, and along which stretch of crease ----
  function joints(pieces){
    const lines = new Map(), out = [];
    pieces.forEach((piece,k) => piece.poly.forEach((a,i) => {
      const b = piece.poly[(i+1)%piece.poly.length];
      if(len(sub(b,a)) < 1e-3) return;
      let d = unit(sub(b,a));
      if(d[0] < -1e-5 || (Math.abs(d[0]) < 1e-5 && d[1] < 0)) d = mul(d,-1);
      const key = [d[0],d[1],cross(d,a)/20].map(v => Math.round(v*400));
      const edge = { k, d, from:Math.min(dot(d,a),dot(d,b)), to:Math.max(dot(d,a),dot(d,b)), off:cross(d,a) };
      // Neighboring keys too, so rounding never separates 2 sides of a crease.
      for(let x=-1;x<2;x++) for(let y=-1;y<2;y++) for(let z=-1;z<2;z++){
        (lines.get([key[0]+x,key[1]+y,key[2]+z].join()) || []).forEach(e => {
          const from = Math.max(e.from, edge.from), to = Math.min(e.to, edge.to);
          if(e.k === k || to-from < 1e-3 || Math.abs(cross(e.d,d)) > 1e-4 || Math.abs(e.off-edge.off) > 1e-3) return;
          const point = t => add(mul(d,t), mul([-d[1],d[0]], edge.off));
          out.push({ a:e.k, b:k, from:point(from), to:point(to) });
        });
      }
      const own = key.join();
      if(!lines.has(own)) lines.set(own, []);
      lines.get(own).push(edge);
    }));
    return out;
  }

  // How high each piece rests: at least one paper thickness above whatever it
  // covers. Pieces that lie flat side by side, with only an unfolded crease
  // between them, are one sheet and stay level with each other.
  function heights(pieces){
    const flat = pieces.map(placed), box = flat.map(poly => {
      const x = poly.map(p=>p[0]), y = poly.map(p=>p[1]);
      return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
    });
    const above = [];
    pieces.forEach((_,i) => {
      for(let j=0;j<i;j++){
        if(box[i][0]>=box[j][1] || box[j][0]>=box[i][1] || box[i][2]>=box[j][3] || box[j][2]>=box[i][3]) continue;
        if(overlap(flat[i], flat[j])) above.push([j,i]);
      }
    });
    const sheet = pieces.map((_,k) => k), find = k => sheet[k]===k ? k : (sheet[k] = find(sheet[k]));
    joints(pieces).forEach(({a,b}) => {
      if(pieces[a].at.every((v,i) => Math.abs(v-pieces[b].at[i]) < (i<4 ? 1e-4 : 1e-2))) sheet[find(a)] = find(b);
    });
    const settle = level => {
      const z = pieces.map(() => 0);
      for(let round=0; round<=pieces.length; round++){
        let moved = false;
        above.forEach(([low,high]) => { const a = level(low), b = level(high); if(z[b] < z[a]+GAP-1e-9){ z[b] = z[a]+GAP; moved = true; } });
        if(!moved) return pieces.map((_,k) => z[level(k)]);
      }
      return null; // a sheet passes both over and under another
    };
    const z = settle(find) || settle(k => k), middle = Math.max(...z)/2;
    return z.map(h => h-middle);
  }

  // Places where flat paper would have to pass through itself: a layer that
  // runs through a fold, or 2 folds that are caught in each other. Each is a
  // pair of pieces that are joined, and what is in their way.
  function clashes(pieces){
    const flat = pieces.map(placed), out = [], lines = [];
    joints(pieces).forEach(({a,b,from,to}) => {
      if(a > b) [a,b] = [b,a];
      const p = go(pieces[a].at,from), q = go(pieces[a].at,to);
      let d = unit(sub(q,p));
      if(d[0] < -1e-6 || (Math.abs(d[0]) < 1e-6 && d[1] < 0)) d = mul(d,-1);
      const line = { p, d }, side = k => Math.sign(flat[k].reduce((s,v) => s+sideOf(line,v), 0));
      lines.push({ a, b, line, sa:side(a), sb:side(b), low:Math.min(dot(d,p),dot(d,q)), high:Math.max(dot(d,p),dot(d,q)) });
    });
    const LONG = 0.05; // shorter overlaps are only corners that touch
    lines.forEach((j,n) => {
      const { a, b, line, low, high } = j, along = v => dot(line.d,v);
      for(let c=a+1; c<b; c++){
        // How much of the crease lies in the inside of this layer.
        const off = flat[c].map(v => sideOf(line,v));
        if(Math.min(...off) > -0.02 || Math.max(...off) < 0.02) continue;
        const cut = [];
        off.forEach((s,i) => { const e = (i+1)%off.length, t = off[e]; if((s > 0) !== (t > 0)) cut.push(along(add(flat[c][i], mul(sub(flat[c][e],flat[c][i]), s/(s-t))))); });
        if(cut.length > 1 && Math.min(high, Math.max(...cut))-Math.max(low, Math.min(...cut)) > LONG) out.push([a,b,c]);
      }
      for(let m=n+1; m<lines.length; m++){
        const k = lines[m];
        if(Math.abs(cross(line.d,k.line.d)) > 1e-4 || Math.abs(sideOf(line,k.line.p)) > 0.01 || Math.min(high,k.high)-Math.max(low,k.low) < LONG) continue;
        if(new Set([a,b,k.a,k.b]).size < 4) continue;
        const folded = j.sa===j.sb, other = k.sa===k.sb, between = (x,f) => x > f.a && x < f.b;
        let bad = false;
        if(folded && other) bad = j.sa===k.sa && between(k.a,j)!==between(k.b,j);
        else if(folded) bad = between(k.sa===j.sa ? k.a : k.b, j);
        else if(other) bad = between(j.sa===k.sa ? a : b, k);
        else { const x = k.sa===j.sa ? k.a : k.b, y = k.sa===j.sa ? k.b : k.a; bad = (x > a)!==(y > b); }
        if(bad) out.push([a,b,k.a,k.b]);
      }
    });
    return out;
  }

  // Takes the frontmost (or backmost) layer at `grab`, cuts it along the line,
  // and gathers everything still attached to it on that side. `layers` can ask
  // for more: the first few layers there, or 'all'.
  function lift(pieces, line, grab, toward, behind, layers=1){
    const sign = Math.sign(sideOf(line, grab));
    const start = add(grab, mul(unit(sub(toward, grab)), 0.4));
    const cut = pieces.map(piece => {
      const poly = placed(piece), near = clip(poly, line, sign), far = clip(poly, line, -sign), back = undo(piece.at);
      return { near: near && near.map(p => go(back,p)), far: far && far.map(p => go(back,p)) };
    });
    const nearPieces = pieces.map((piece,k) => ({ ...piece, poly:cut[k].near || [] }));
    const links = pieces.map(() => []);
    joints(nearPieces).forEach(({a,b,from,to}) => {
      // Two pieces joined only along the crease itself don't pull each other.
      const at = go(pieces[a].at, mid(from,to));
      if(Math.abs(sideOf(line,at)) < 1e-3 && Math.abs(sideOf(line,go(pieces[a].at,from))) < 1e-3) return;
      links[a].push(b); links[b].push(a);
    });
    const order = pieces.map((_,k) => k);
    if(!behind) order.reverse();
    const there = order.filter(k => cut[k].near && inside(placed(nearPieces[k]), start));
    if(!there.length) throw new Error('No paper to fold at '+grab.map(v => Math.round(v*10)/10+0));
    const queue = layers==='all' ? order.filter(k => cut[k].near) : there.slice(0, layers), moving = new Set(queue);
    while(queue.length) links[queue.pop()].forEach(k => { if(!moving.has(k)){ moving.add(k); queue.push(k); } });
    return { moving, cut };
  }

  // ---- Steps. Each returns { end, frame(p) } from a starting state. ----
  // `frame` gives pieces in space: each has `poly` and a function sheet → 3D.
  const inSpace = (piece, z) => p => { const q = go(piece.at,p); return [q[0], q[1], z]; };
  function rest(pieces){
    const z = heights(pieces);
    return pieces.map((piece,k) => ({ poly:piece.poly, to:inSpace(piece, z[k]) }));
  }
  const smooth = (a,b,t) => a+(b-a)*t;

  const middle = poly => mul(poly.reduce(add), 1/poly.length);

  // One or more folds made at the same time, e.g. both sides to the middle.
  function fold(pieces, step){
    let now = pieces.map((piece,k) => ({ ...piece, group:-1, was:k }));
    const groups = step.bring.map((pair,g) => {
      const line = creaseFor(pair), behind = !!(step.behind && step.behind[g]);
      const { moving, cut } = lift(now, line, pair[0], pair[1], behind, step.layers);
      now = now.flatMap((piece,k) => {
        if(!moving.has(k)) return [piece];
        const parts = [{ ...piece, poly:cut[k].near, group:g }];
        if(cut[k].far) parts.unshift({ ...piece, poly:cut[k].far });
        return parts;
      });
      return { line, behind, side:Math.sign(sideOf(line, pair[0])) };
    });
    // Folded layers land in reverse order on the outside of the stack.
    let end = now.filter(piece => piece.group < 0);
    groups.forEach(({line, behind}, g) => {
      const turned = now.filter(piece => piece.group===g).reverse().map(piece => ({ ...piece, at:then(piece.at, mirrorIn(line)) }));
      if(step.pocket){ // slips in under the layer that is on the outside there
        const spot = middle(placed(turned.reduce((a,b) => Math.abs(area(a.poly)) > Math.abs(area(b.poly)) ? a : b)));
        const covers = end.map((piece,k) => k).filter(k => inside(placed(end[k]), spot));
        if(covers.length < 2) throw new Error('There is no pocket to tuck into there');
        // The outermost slot that is open on this side. If none is, the outermost.
        const slots = (behind ? covers : [...covers].reverse()).slice(0,-1).map(cover => { const at = behind ? cover+1 : cover; return [...end.slice(0,at), ...turned, ...end.slice(at)]; });
        end = slots.find(order => !clashes(order).length) || slots[0];
      } else end = behind ? [...turned, ...end] : [...end, ...turned];
    });
    const resting = heights(pieces), z0 = now.map(piece => resting[piece.was]), endZ = heights(end), z1 = now.map(piece => endZ[end.findIndex(e => e.poly===piece.poly)]);
    const share = (step.angle || 180)/180;
    groups.forEach((group,g) => {
      const turning = z0.filter((_,k) => now[k].group===g);
      group.pivot = group.behind ? Math.min(...turning)-GAP/2 : Math.max(...turning)+GAP/2;
    });
    const frame = p => now.map((piece,k) => {
      if(piece.group < 0) return { poly:piece.poly, to:inSpace(piece, smooth(z0[k], z1[k], p*share)) };
      const { line, behind, side, pivot } = groups[piece.group], angle = p*share*Math.PI;
      const n = [-line.d[1], line.d[0]], c = Math.cos(angle), s = Math.sin(angle);
      const settle = (z1[k]-(2*pivot-z0[k]))*p*share, out = behind ? -1 : 1;
      return { poly:piece.poly, to: q => {
        const w = go(piece.at,q), far = dot(sub(w,line.p), n), along = add(w, mul(n,-far)), up = z0[k]-pivot-settle;
        const lean = side*far*s*out + up*c, across = far*c - side*up*s*out;
        return [along[0]+n[0]*across, along[1]+n[1]*across, pivot+lean];
      } };
    });
    const tidy = ({ group, was, ...piece }) => piece;
    // Undoes this fold on paper that has since been creased into more pieces.
    const undoFor = later => {
      const from = later.map(piece => now.findIndex(old => inside(old.poly, middle(piece.poly))));
      const order = later.map((_,k) => k).sort((a,b) => from[a]-from[b]);
      return {
        end: order.map(k => ({ ...later[k], at:now[from[k]].at })),
        frame: p => { const at = frame(1-p); return order.map(k => ({ poly:later[k].poly, to:at[from[k]].to })); },
      };
    };
    return { end:end.map(tidy), frame, creased: now.map(tidy), undoFor };
  }

  function turnOver(pieces){
    const over = [-1,0,0,1,0,0];
    const end = [...pieces].reverse().map(piece => ({ ...piece, at:then(piece.at, over) }));
    const z0 = heights(pieces), z1 = heights(end).reverse();
    return { end, frame: p => pieces.map((piece,k) => {
      const z = smooth(z0[k], -z1[k], p);
      const c = Math.cos(p*Math.PI), s = Math.sin(p*Math.PI);
      return { poly:piece.poly, to: q => { const w = go(piece.at,q); return [w[0]*c+z*s, w[1], z*c-w[0]*s]; } };
    }) };
  }

  // Turns the model on the table, clockwise.
  function rotate(pieces, { degrees }){
    const z = heights(pieces), by = p => turnBy(-degrees*p*Math.PI/180);
    const at = p => pieces.map(piece => ({ ...piece, at:then(piece.at, by(p)) }));
    return { end:at(1), frame: p => at(p).map((piece,k) => ({ poly:piece.poly, to:inSpace(piece, z[k]) })) };
  }

  // Moves that bend several creases at once are described by where a few named
  // points of the sheet go. Between them the paper stays in flat triangles.
  //   points   name → place on the sheet
  //   faces    triangles of those names, back to front as they end up
  //   motion   p → name → place in space
  function together(pieces, { points, faces, motion }){
    const tris = faces.map(names => names.map(n => points[n]));
    const cut = pieces.flatMap((piece,k) => {
      const home = tris.map((tri,f) => ({ f, poly:shared(piece.poly, tri) })).filter(e => e.poly);
      if(!home.length) return [{ ...piece, was:k, face:-1 }];
      return home.map(({f,poly}) => ({ ...piece, poly, was:k, face:f }));
    });
    const flat = motion(1);
    const end = [...cut.filter(e => e.face<0), ...cut.filter(e => e.face>=0).sort((a,b) => a.face-b.face)].map(e => {
      if(e.face<0) return e;
      return { ...e, at:mapFrom(tris[e.face], faces[e.face].map(n => flat[n])) };
    });
    const resting = heights(pieces), z0 = cut.map(e => resting[e.was]), endZ = heights(end), z1 = cut.map(e => endZ[end.findIndex(x => x.poly===e.poly)]);
    const frame = p => {
      const place = motion(p);
      return cut.map((e,k) => {
        const z = smooth(z0[k], z1[k], p);
        if(e.face<0) return { poly:e.poly, to:inSpace(e, z) };
        const [a,b,c] = tris[e.face], [A,B,C] = faces[e.face].map(n => place[n]), whole = cross(sub(b,a), sub(c,a));
        return { poly:e.poly, to: q => {
          const v = cross(sub(q,a), sub(c,a))/whole, w = cross(sub(b,a), sub(q,a))/whole;
          return [0,1,2].map(i => A[i]+(B[i]-A[i])*v+(C[i]-A[i])*w + (i===2 ? z : 0));
        } };
      });
    };
    return { end: end.map(({was, face, ...piece}) => piece), frame };
  }
  function shared(poly, tri){
    const turn = Math.sign(area(tri));
    let out = poly;
    for(let i=0; i<3 && out; i++) out = clip(out, { p:tri[i], d:unit(sub(tri[(i+1)%3],tri[i])) }, turn);
    return out && Math.abs(area(out)) > 0.02 ? out : null;
  }
  // The turn, slide or mirror that takes one flat triangle onto another.
  function mapFrom([a,b,c], [A,B,C]){
    const u = unit(sub(b,a)), U = unit(sub(B,A)), same = Math.sign(cross(sub(b,a),sub(c,a)))===Math.sign(cross(sub(B,A),sub(C,A))) ? 1 : -1;
    const v = [-u[1],u[0]], V = mul([-U[1],U[0]], same);
    const m = [U[0]*u[0]+V[0]*v[0], U[0]*u[1]+V[0]*v[1], U[1]*u[0]+V[1]*v[0], U[1]*u[1]+V[1]*v[1], 0, 0], o = sub(A, go(m,a));
    return [m[0], m[1], m[2], m[3], o[0], o[1]];
  }

  // ---- Moves in space for `together` ----
  const SHEET = { Ctr:[0,0], TL:[-50,50], TR:[50,50], BR:[50,-50], BL:[-50,-50], T:[0,50], R:[50,0], B:[0,-50], L:[-50,0] };
  const v3 = {
    sub:(a,b) => a.map((v,i) => v-b[i]), add:(a,b) => a.map((v,i) => v+b[i]), mul:(a,s) => a.map(v => v*s),
    dot:(a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2], len:a => Math.hypot(...a), unit:a => a.map(v => v/Math.hypot(...a)),
    cross:(a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]],
  };
  // The direction that makes the same angle (given by its cosine) with both u
  // and v, on the side where `outward` points.
  function between(u, v, cosine, outward){
    const middle = v3.unit(v3.add(u,v)), along = Math.min(1, cosine/v3.dot(middle,u));
    let n = v3.cross(u,v);
    if(v3.len(n) < 1e-6) n = v3.sub(outward, v3.mul(middle, v3.dot(outward,middle))); // u and v together
    n = v3.unit(n);
    if(v3.dot(n,outward) < 0) n = v3.mul(n,-1);
    return v3.add(v3.mul(middle, along), v3.mul(n, Math.sqrt(1-along*along)));
  }
  const locate = (pieces, q) => go(pieces.find(piece => inside(piece.poly, q)).at, q);

  // From the triangle, both side corners go inside to the bottom one: all 4
  // corners end up together. The layers have to part for that, then close.
  function squareBase(pieces){
    const spin = p => turnBy((p-1)*Math.PI/4), half = Math.SQRT1_2;
    const motion = p => {
      const part = 38*Math.PI/180*Math.sin(Math.PI*p), side = Math.PI/2*(1-p*p*(3-2*p));
      const TR = [0,-Math.cos(part),Math.sin(part)], BL = [0,-Math.cos(part),-Math.sin(part)];
      const TL = [-Math.sin(side),-Math.cos(side),0], BR = [Math.sin(side),-Math.cos(side),0];
      const left = [-1,0,0], right = [1,0,0], way = { TR, BL, TL, BR,
        T:between(TL,TR,half,left), L:between(TL,BL,half,left), R:between(BR,TR,half,right), B:between(BR,BL,half,right) };
      const out = { Ctr:[0,0,0] };
      Object.keys(way).forEach(n => { const v = v3.mul(way[n], len(SHEET[n])), w = go(spin(p),v); out[n] = [w[0],w[1],v[2]]; });
      return out;
    };
    return together(pieces, { points:SHEET, motion, faces:[
      ['Ctr','L','BL'], ['Ctr','B','BL'], ['Ctr','L','TL'], ['Ctr','B','BR'],
      ['Ctr','T','TL'], ['Ctr','R','BR'], ['Ctr','T','TR'], ['Ctr','R','TR']] });
  }

  // From an open sheet to one of the 2 standard bases. 4 points of the edge come
  // together at the bottom: its corners (square base) or the middles of its
  // sides (triangle base). First the top half folds over, then the sides go in.
  function collapse(pieces, { base, outside='back' }){
    const one = pieces[0].at;
    if(pieces.some(piece => piece.at.some((v,i) => Math.abs(v-one[i]) > (i<4 ? 1e-3 : 0.05)))) throw new Error('The sheet has to be open and flat to collapse it');
    const flat = undo(one), center = go(one,[0,0]), near = outside==='back' ? 1 : -1;
    // The meeting point nearest the bottom goes straight down.
    const meets = base==='square' ? [SHEET.TL,SHEET.TR,SHEET.BR,SHEET.BL] : [SHEET.T,SHEET.R,SHEET.B,SHEET.L];
    const directions = meets.map(q => { const d = sub(go(one,q), center); return Math.atan2(d[0], -d[1]); }); // 0 is down
    const lean = directions.reduce((a,b) => Math.abs(b) < Math.abs(a)-1e-6 ? b : a);
    const far = way => { const m = Math.max(Math.abs(way[0]), Math.abs(way[1])); return mul(way, 50/m); };
    const names = ['K','KR','SR','FR','F','FL','SL','KL'], points = { C:[0,0] }, size = {}; // counterclockwise from the bottom
    names.forEach((n,i) => {
      const turn = lean+i*Math.PI/4, way = [Math.sin(turn), -Math.cos(turn)], q = sub(go(flat, add(center,way)), [0,0]);
      points[n] = far(q); size[n] = len(points[n]);
    });
    const half = Math.SQRT1_2, left = [-1,0,0], right = [1,0,0];
    const motion = p => {
      const first = Math.min(1, p/0.45), second = Math.max(0, (p-0.45)/0.55), ease = second*second*(3-2*second);
      const over = Math.PI*first, part = 38*Math.PI/180*Math.sin(Math.PI*second), side = Math.PI/2*(1-ease);
      const F = second ? [0,-Math.cos(part),Math.sin(part)*near] : [0,Math.cos(over),Math.sin(over)*near];
      const K = [0,-Math.cos(part),-Math.sin(part)*near];
      const SL = [-Math.sin(side),-Math.cos(side),0], SR = [Math.sin(side),-Math.cos(side),0];
      const mix = (a,b,out) => second ? between(a,b,half,out) : v3.unit(v3.add(a,b));
      const way = { F, K, SL, SR, FL:mix(SL,F,left), KL:mix(SL,K,left), FR:mix(SR,F,right), KR:mix(SR,K,right) };
      const spin = lean*(1-first), out = { C:[center[0],center[1],0] };
      names.forEach(n => {
        const v = v3.mul(way[n], size[n]), w = go(turnBy(spin), v);
        out[n] = [center[0]+w[0], center[1]+w[1], v[2]];
      });
      return out;
    };
    const faces = [['C','KL','K'],['C','KR','K'],['C','KL','SL'],['C','KR','SR'],['C','FL','SL'],['C','FR','SR'],['C','FL','F'],['C','FR','F']];
    return together(pieces, { points, motion, faces:near>0 ? faces : faces.reverse() });
  }

  // The front point lifts and turns up while the sides fold in along the
  // creases already made, until their raw edges meet on the center line.
  function liftPoint(pieces, { point, sides, under } = {}){
    if(!point){ // work out which corner is in front
      const ring = ['TL','T','TR','R','BR','B','BL','L'], front = pieces[pieces.length-1], i = ring.findIndex(n => n.length===2 && front.poly.some(q => len(sub(q,SHEET[n])) < 1e-2));
      const next = k => ring[(i+k+8)%8], place = n => locate(pieces, SHEET[n]), top = place('Ctr'), tips = i<0 ? [] : [next(-2),next(0),next(2)].map(place);
      if(i<0 || Math.abs(top[0]) > 0.1 || tips.some(q => len(sub(q, add(top,[0,-50*Math.SQRT2]))) > 0.1)) throw new Error('Lifting a point needs a square base with its open end at the bottom');
      point = ring[i]; sides = [next(-1),next(1)]; under = [next(-2),next(2)];
    }
    const share = 2-Math.SQRT2; // where the side creases cross the folded edge
    const points = { Ctr:SHEET.Ctr, X:SHEET[point] };
    [0,1].forEach(i => { points['Y'+i]=SHEET[under[i]]; points['W'+i]=SHEET[sides[i]]; points['P'+i]=mul(SHEET[sides[i]], share); });
    const start = {};
    Object.keys(points).forEach(n => { start[n] = [...locate(pieces, points[n]), 0]; });
    const motion = p => {
      const t = Math.max(p, 0.002), out = { ...start }, hinge = start.P0, angle = t*Math.PI;
      const drop = start.X[1]-hinge[1];
      out.X = [start.X[0], hinge[1]+drop*Math.cos(angle), -drop*Math.sin(angle)];
      [0,1].forEach(i => {
        const P = start['P'+i], u = v3.unit(v3.sub(out.X,P)), v = v3.unit(v3.sub(start['Y'+i],P));
        const dir = between(u, v, Math.cos(67.5*Math.PI/180), [Math.sign(P[0]),0,0]);
        out['W'+i] = v3.add(P, v3.mul(dir, len(sub(points['W'+i],points['P'+i]))));
      });
      return out;
    };
    return together(pieces, { points, motion, faces:[
      ['Ctr','P0','Y0'], ['Ctr','P1','Y1'], ['Ctr','P0','P1'], ['X','P0','P1'],
      ['Y0','P0','W0'], ['Y1','P1','W1'], ['X','P0','W0'], ['X','P1','W1']] });
  }

  // Everything joined to a corner of the sheet without crossing `line`.
  function reach(pieces, corner, line){
    const links = pieces.map(() => []);
    joints(pieces).forEach(({a,b,from,to}) => {
      const p = go(pieces[a].at,from), q = go(pieces[a].at,to);
      if(Math.abs(sideOf(line,p)) < 1e-3 && Math.abs(sideOf(line,q)) < 1e-3) return;
      links[a].push(b); links[b].push(a);
    });
    const found = new Set(pieces.map((_,k) => k).filter(k => pieces[k].poly.some(p => len(sub(p,SHEET[corner])) < 1e-3)));
    const queue = [...found];
    while(queue.length) links[queue.pop()].forEach(k => { if(!found.has(k)){ found.add(k); queue.push(k); } });
    return found;
  }
  const heading = degrees => [Math.sin(degrees*Math.PI/180), Math.cos(degrees*Math.PI/180)]; // 0 is up

  // A point that was folded straight up is pulled out to the side. Its fold
  // rolls through the paper as it goes, so at every moment it is flat paper
  // folded along a straight line.
  function pull(pieces, moves){
    const swings = moves.map(({ corner, fold:pair, to }) => {
      const line = creaseFor(pair), group = reach(pieces, corner, line), back = mirrorIn(line), home = {};
      joints(pieces).forEach(({a,b}) => {
        if(group.has(a) && !group.has(b)) home[a] = b;
        if(group.has(b) && !group.has(a)) home[b] = a;
      });
      return { line, group, back, home, to };
    });
    const at = p => {
      const extra = pieces.map(() => []), slots = pieces.map(piece => [piece]);
      swings.forEach(({ line, group, back, home, to }) => {
        const dir = heading(to*p), d = unit(add(dir,[0,-1]).map(v => v)), now = { p:line.p, d: to*p ? d : [Math.sign(to)||1,0] };
        const low = Math.sign(sideOf(now, add(line.p,[0,-1])));
        group.forEach(k => {
          const down = then(pieces[k].at, back), un = undo(down), poly = pieces[k].poly.map(q => go(down,q));
          const stay = clip(poly, now, -low), swung = clip(poly, now, low);
          slots[k] = swung ? [{ ...pieces[k], poly:swung.map(q => go(un,q)), at:then(down, mirrorIn(now)), key:k+'up' }] : [];
          if(stay) extra[home[k] === undefined ? k : home[k]].push({ ...pieces[k], poly:stay.map(q => go(un,q)), at:down, key:k+'stay' });
        });
      });
      return slots.flatMap((list,k) => [...list.map(e => ({ key:k+'', ...e })), ...extra[k]]);
    };
    return sliding(pieces, at, key => parseInt(key,10));
  }

  // The tip of a point is pushed inside itself, between its 2 halves. The fold
  // starts at the very tip and rolls down to where it ends up.
  function tuck(pieces, { corner, fold:pair, size, from, to }){
    const tip = locate(pieces, SHEET[corner]), dir = heading(from), point = heading(to);
    const group = reach(pieces, corner, { p:creaseFor(pair).p, d:unit(add(dir,[0,-1])) });
    const across = unit(add(dir, point)), front = [], rear = [];
    const spine = { p:[0,0], d:unit(SHEET[corner]) }, mean = poly => mul(poly.reduce(add), 1/poly.length);
    const order = [...group].sort((a,b) => a-b), last = Math.sign(sideOf(spine, mean(pieces[order[order.length-1]].poly)));
    const at = p => {
      const line = { p:add(tip, mul(dir,-size*Math.max(p,1e-3))), d:across }, tipSide = Math.sign(sideOf(line,tip));
      const out = [], inner = [];
      let gap = 0;
      pieces.forEach((piece,k) => {
        const poly = placed(piece), un = undo(piece.at);
        const near = group.has(k) && clip(poly, line, tipSide), far = near ? clip(poly, line, -tipSide) : poly;
        if(far) out.push({ ...piece, poly:far.map(q => go(un,q)), key:k+'' });
        if(!near) return;
        const isFront = Math.sign(sideOf(spine, mean(piece.poly)))===last;
        inner.push({ isFront, e:{ ...piece, poly:near.map(q => go(un,q)), at:then(piece.at, mirrorIn(line)), key:k+'tip' } });
        if(!isFront) gap = out.length;
      });
      const pick = side => inner.filter(e => e.isFront===side).map(e => e.e).reverse();
      out.splice(gap, 0, ...pick(false), ...pick(true));
      return out;
    };
    return sliding(pieces, at, key => parseInt(key,10));
  }
  // ---- Folds that open a flap: 2 halves joined along a folded edge ----
  // What is joined to a piece, going only over creases that `passes` allows.
  function attached(pieces, links, start, passes){
    const found = new Set([start]), queue = [start];
    while(queue.length){
      const k = queue.pop();
      links.forEach(({a,b,p,q}) => { const o = a===k ? b : b===k ? a : -1; if(o >= 0 && !found.has(o) && passes(p,q)){ found.add(o); queue.push(o); } });
    }
    return found;
  }
  const linked = pieces => joints(pieces).map(({a,b,from,to}) => ({ a, b, p:go(pieces[a].at,from), q:go(pieces[a].at,to) }));
  const alongLine = (line,p,q) => Math.abs(sideOf(line,p)) < 0.02 && Math.abs(sideOf(line,q)) < 0.02;
  const cutBy = (piece, line) => [1,-1].map(sign => { const part = clip(placed(piece), line, sign), un = undo(piece.at); return part && part.map(q => go(un,q)); });
  const spotOf = p => `[${p.map(v => Math.round(v*10)/10+0).join(', ')}]`;

  // Reverse fold. The end of a flap turns over `crease` and the folded edge along
  // it turns inside out: the end goes in between the 2 halves of the flap, or
  // wraps around them. Which of the 2 is possible depends only on the angle of
  // the crease, so `outside` is just what to try first. The crease rolls in from
  // the tip, so at every moment it is flat paper with a straight reverse fold.
  function reverseFold(pieces, { crease, part, outside=false }){
    const line = { p:crease[0], d:unit(sub(crease[1],crease[0])) }, sign = Math.sign(sideOf(line,part));
    if(Math.abs(sideOf(line,part)) < 0.1) throw new Error('`part` has to be beside the crease, on the paper that moves');
    const near = pieces.map(piece => { const [one,two] = cutBy(piece,line); return { ...piece, poly:(sign > 0 ? one : two) || [] }; });
    // `part` is often a tip that several flaps share. The one meant is the
    // frontmost on the side it goes to, so look around the tip from there.
    const lands = go(mirrorIn(line), part), way = sub(lands,part), step = Math.min(1, len(way)/4), starts = [];
    for(let i=0; i<=90; i++) for(const s of i ? [1,-1] : [1]){
      const spot = add(part, mul(unit(go(turnBy(s*i*Math.PI/90), way)), step)), there = near.map((_,k) => k).filter(k => near[k].poly.length && inside(placed(near[k]), spot));
      if(there.length && !starts.includes(there[there.length-1])) starts.push(there[there.length-1]);
    }
    if(!starts.length) throw new Error('No paper to fold at '+spotOf(part));
    const links = linked(near), tried = new Set();
    let problem = null;
    for(const start of starts){
      if(tried.has(start)) continue;
      const group = attached(near, links, start, (p,q) => !alongLine(line,p,q));
      group.forEach(k => tried.add(k));
      try { return reverseGroup(pieces, near, group, line, sign, outside); } catch(error){ problem = problem || error; }
    }
    throw problem;
  }
  function reverseGroup(pieces, near, group, line, sign, outside){
    const order = [...group].sort((a,b) => a-b), size = Math.max(...order.flatMap(k => placed(near[k]).map(q => sign*sideOf(line,q))));
    const normal = mul([-line.d[1],line.d[0]], sign), before = clashes(pieces).length;
    // Everything below `split` belongs to the back half of the flap.
    const made = (split, out, wide) => p => {
      const now = { p:add(line.p, mul(normal, size*(1-Math.max(p,2e-3)))), d:line.d }, stay = [], back = [], front = [];
      let low = 0, high = 0, first = -1;
      pieces.forEach((piece,k) => {
        const [one,two] = group.has(k) ? cutBy(piece,now) : [null,null], tip = sign > 0 ? one : two, rest = group.has(k) ? (sign > 0 ? two : one) : piece.poly;
        if(k===split) low = stay.length;
        if(rest) { if(group.has(k)){ if(first < 0) first = stay.length; high = stay.length+1; } stay.push({ ...piece, poly:rest, key:k+'' }); }
        if(tip) (k < split ? back : front).unshift({ ...piece, poly:tip, at:then(piece.at, mirrorIn(now)), key:k+'tip' });
      });
      if(!out) return [...stay.slice(0,low), ...back, ...front, ...stay.slice(low)];
      if(wide) return [...back, ...stay, ...front];
      return [...stay.slice(0,Math.max(0,first)), ...back, ...stay.slice(Math.max(0,first),high), ...front, ...stay.slice(high)];
    };
    const half = order.length/2, ways = [];
    for(let i=1; i<order.length; i++) for(const split of new Set([order[i], order[i-1]+1])) [[false,false],[true,false],[true,true]].forEach(([out,wide]) => ways.push({ at:made(split,out,wide), off:Math.abs(i-half)+(out===!!outside ? 0 : 1000) }));
    ways.sort((a,b) => a.off-b.off);
    const good = ways.find(({at}) => clashes(at(1)).length <= before && clashes(at(0.5)).length <= before);
    if(!good) throw new Error(order.length < 2 ? 'A reverse fold needs a flap with a folded edge, and there is only 1 layer there' : 'This flap can’t be turned inside out there: it is held shut, or the crease is in the wrong place');
    // The layers are stacked anew at every moment: the turned end is upside down
    // from the start, so its old order would show its inside.
    const frame = p => { if(p < 1e-4) return rest(pieces); const now = good.at(p), z = heights(now); return now.map((piece,k) => ({ poly:piece.poly, to:inSpace(piece, z[k]) })); };
    return { end:good.at(1).map(({key, ...piece}) => piece), frame };
  }

  // Squash fold. A flap is opened and pressed flat, so the folded edge that was
  // on its side lands on a new line. `bring` says where a point of that edge
  // goes. The edge turns about the point where it meets the line it lands on.
  //
  // From that point 4 creases go out: the hinge the flap swings on, the folded
  // edge, and a new crease in each half. The paper between them stays flat, so
  // the shape at every moment follows from how far the flap has swung.
  function squash(pieces, { bring:[[from,to]], hinge }){
    const links = linked(pieces), over = creaseFor([from,to]), tries = [], before = clashes(pieces).length;
    let why = `There is no folded edge at ${spotOf(from)}`;
    links.forEach(({a,b,p,q}) => {
      if(flipped(pieces[a].at)===flipped(pieces[b].at)) return; // not folded
      const d = unit(sub(q,p)), edge = { p, d };
      if(Math.abs(sideOf(edge,from)) > 0.3 || dot(sub(from,p),d) < -0.3 || dot(sub(from,q),d) > 0.3) return;
      const slope = cross(d, over.d);
      if(Math.abs(slope) < 1e-3) return;
      const V = add(p, mul(d, cross(sub(over.p,p), over.d)/slope));
      if(!tries.some(t => len(sub(t.V,V)) < 0.1 && Math.max(t.a,t.b)===Math.max(a,b))) tries.push({ a:Math.min(a,b), b:Math.max(a,b), V, edge });
    });
    tries.sort((x,y) => y.b-x.b);
    for(const { a:rear, b:front, V, edge } of tries){
      const arm = sub(from,V), spin = turnBy(-Math.atan2(arm[1],arm[0])), local = then([1,0,0,1,-V[0],-V[1]], spin), out = undo(local);
      // From here on V is the origin and the folded edge runs along +x.
      const inward = Math.sign(middle(placed(pieces[front]).map(p => go(local,p)))[1]); // the side the flap is on
      const angleOf = p => { const w = go(local,p); return Math.atan2(w[1]*inward, w[0]); };
      const land = angleOf(to), swing = hinge ? angleOf(hinge) : land;
      if(len(arm) < 0.5 || land < 0.02 || swing < 0.02){ why = 'The folded edge has to land on the side where its flap is'; continue; }
      const ray = angle => ({ p:V, d:sub(go(out,[Math.cos(angle),Math.sin(angle)*inward]), V) });
      const H = ray(swing), rearCrease = land/2, frontCrease = swing-land/2;
      if(frontCrease < 0.02){ why = 'The flap can’t swing far enough to land there'; continue; }
      const F = ray(frontCrease), B = ray(rearCrease), flapSide = line => Math.sign(sideOf(line,from));
      const onEdge = (p,q) => alongLine(edge,p,q);
      const portion = (line, start) => {
        const near = pieces.map(piece => { const [one,two] = cutBy(piece,line); return { ...piece, poly:(flapSide(line) > 0 ? one : two) || [] }; });
        if(!near[start].poly.length) return null;
        return attached(near, linked(near), start, (p,q) => !alongLine(line,p,q) && !onEdge(p,q));
      };
      const fore = portion(H,front), aft = portion(B,rear);
      if(!fore || !aft || [...aft].some(k => fore.has(k))){ why = 'The 2 halves of that flap are joined on another side, so it can’t open'; continue; }
      const flip = [H,F,B].map(mirrorIn), turnsF = then(flip[1],flip[0]), cut = []; // parts: 0 still, 1 front half by the hinge, 2 front half by the edge, 3 rear half by the edge
      pieces.forEach((piece,k) => {
        const add1 = (poly, part) => poly && cut.push({ ...piece, poly, was:k, part });
        const split = (poly, line) => { const [one,two] = cutBy({ ...piece, poly }, line); return flapSide(line) > 0 ? [one,two] : [two,one]; };
        if(fore.has(k)){
          const [flap,rest] = split(piece.poly,H); add1(rest,0);
          if(flap){ const [by,off] = split(flap,F); add1(off,1); add1(by,2); }
        } else if(aft.has(k)){ const [by,off] = split(piece.poly,B); add1(off,0); add1(by,3); }
        else add1(piece.poly,0);
      });
      const lying = cut.filter(e => !e.part).map(e => ({ was:e.was, poly:placed(e) }));
      if(cut.some(e => e.part && lying.some(s => s.was > e.was && overlap(s.poly, placed(e))))){ why = 'Another layer lies on top of that flap, so it can’t open'; continue; }
      const at = [e => e.at, e => then(e.at,flip[0]), e => then(e.at,turnsF), e => then(e.at,flip[2])];
      const landed = cut.filter(e => e.part).map(e => ({ ...e, at:at[e.part](e), from:e })), pick = part => landed.filter(e => e.part===part);
      const stay = cut.filter(e => !e.part).map(e => ({ ...e, from:e })), top = [...pick(1).reverse(), ...pick(2), ...pick(3).reverse()];
      const last = Math.max(...stay.map((e,i) => fore.has(e.was) || aft.has(e.was) ? i : -1))+1;
      const end = [[...stay.slice(0,last), ...top, ...stay.slice(last)], [...stay, ...top]].find(order => clashes(order).length <= before);
      if(!end){ why = 'Opened there, the flap would have to pass through other paper'; continue; }

      // ---- The way there ----
      const z0 = heights(pieces), endZ = heights(end), rises = cut.map(e => [z0[e.was], endZ[end.findIndex(x => x.from===e)]]);
      const mean = part => [0,1].map(i => { const v = rises.filter((_,k) => cut[k].part===part).map(r => r[i]); return v.length ? v.reduce((a,b) => a+b)/v.length : 0; }), means = [0,1,2,3].map(mean);
      const flat3 = (angle,x=1) => [Math.cos(angle)*x, Math.sin(angle)*x, 0], hingeWay = flat3(swing);
      // The frame of directions a flat part has: along one of its creases, across it, and up.
      const basis = (u, w) => { const n = v3.unit(v3.cross(u,w)); return [u, v3.cross(n,u), n]; };
      const through = (from3, to3, v) => { const c = from3.map(axis => v3.dot(axis,v)); return [0,1,2].map(i => c[0]*to3[0][i]+c[1]*to3[1][i]+c[2]*to3[2][i]); };
      const around = (v, axis, angle) => { const c = Math.cos(angle), s = Math.sin(angle), x = v3.cross(axis,v), d = v3.dot(axis,v)*(1-c); return v.map((q,i) => q*c+x[i]*s+axis[i]*d); };
      const frame = p => {
        if(p < 1e-4) return rest(pieces);
        const turned = Math.PI*Math.min(1,p), f0 = flat3(frontCrease), b0 = flat3(rearCrease), r0 = [1,0,0];
        // Lifted toward the viewer, whichever way round the flap lies.
        const lift = v => around(v, hingeWay, -turned), f = lift(f0);
        // The folded edge keeps its angle to both creases.
        const cf = Math.cos(frontCrease), cb = Math.cos(rearCrease), g = v3.dot(f,b0), under = 1-g*g;
        let r;
        if(under < 1e-9) r = r0; else {
          const x = (cf-g*cb)/under, y = (cb-g*cf)/under, base = v3.add(v3.mul(f,x), v3.mul(b0,y)), n = v3.unit(v3.cross(f,b0));
          const off = Math.sqrt(Math.max(0, 1-v3.dot(base,base))), two = [1,-1].map(s => v3.add(base, v3.mul(n,s*off)));
          // It comes from its old place, so it is the one further from the hinge line's side.
          r = two[0][2] >= two[1][2] ? two[0] : two[1];
        }
        const move = [v => v, lift, v => through(basis(r0,f0), basis(r,f), v), v => through(basis(r0,b0), basis(r,b0), v)];
        return cut.map((e,k) => {
          const [low,high] = rises[k], [m0,m1] = means[e.part];
          if(!e.part) return { poly:e.poly, to:inSpace(e, smooth(low,high,p)) };
          const up = move[e.part]([0,0,1]), ends = e.part===2 ? 1 : -1, own = smooth(low-m0, ends*(high-m1), p), whole = smooth(m0,m1,p);
          return { poly:e.poly, to: q => {
            const w = go(local, go(e.at,q)), v = move[e.part]([w[0], w[1]*inward, 0]), s = [v[0]+up[0]*own, (v[1]+up[1]*own)*inward, v[2]+up[2]*own+whole], xy = go(out,[s[0],s[1]]);
            return [xy[0], xy[1], s[2]];
          } };
        });
      };
      const tidy = ({ was, part, from, ...piece }) => piece;
      return { end:end.map(tidy), frame };
    }
    throw new Error(why);
  }

  // Frames for moves whose crease travels: the pieces are cut anew each time.
  function sliding(pieces, at, source){
    const end = at(1), z0 = heights(pieces), endZ = heights(end), z1 = {};
    end.forEach((piece,k) => { z1[piece.key] = endZ[k]; });
    const frame = p => p < 1e-4 ? rest(pieces) : at(p).map(piece => {
      const before = z0[source(piece.key)], after = piece.key in z1 ? z1[piece.key] : before;
      return { poly:piece.poly, to:inSpace(piece, smooth(before, after, p)) };
    });
    return { end: end.map(({key, ...piece}) => piece), frame };
  }

  // Paper that curves. Flat folds can't describe it, so the shape comes from a
  // file (made by tools/puff.js): a fine mesh of half the sheet and where its
  // points are at several moments. The other half mirrors it.
  function bend(pieces, { shape }){
    const { points, parts, moments } = shape, count = points.length, last = moments.length-1;
    const sheet = [...points, ...points.map(([x,y]) => [-y,-x])];
    const all = [...parts, ...parts.map(part => ({ up:-part.up, height:-part.height, tris:part.tris.map(([a,b,c]) => [a+count,c+count,b+count]) }))];
    const patches = all.map(({ tris, up, height }) => ({ tris, up, height, poly:outline(tris).map(i => sheet[i]), ids:[...new Set(tris.flat())], spots:new WeakMap() }));
    // Smooth movement through the known moments.
    const place = (i, p) => {
      const own = i%count, t = p*last, k = Math.min(last-1, Math.floor(t)), u = t-k;
      const out = [0,1,2].map(c => {
        const at = n => moments[n][own*3+c]/100, a = at(k), b = at(k+1);
        const before = k>0 ? (b-at(k-1))/2 : b-a, after = k+2<=last ? (at(k+2)-a)/2 : b-a;
        return a + u*(before + u*(3*(b-a)-2*before-after + u*(before+after-2*(b-a))));
      });
      if(i>=count) out[2] = -out[2];
      return out;
    };
    // Where a point of the sheet lies in the mesh, remembered for next time.
    const spot = (patch, q) => {
      let best = patch.spots.get(q);
      if(best) return best;
      patch.tris.forEach(tri => {
        const [a,b,c] = tri.map(i => sheet[i]), whole = cross(sub(b,a), sub(c,a));
        const v = cross(sub(q,a), sub(c,a))/whole, w = cross(sub(b,a), sub(q,a))/whole, low = Math.min(v, w, 1-v-w);
        if(!best || low > best.low) best = { tri, share:[1-v-w,v,w], low };
      });
      patch.spots.set(q, best);
      return best;
    };
    const frame = p => {
      const at = sheet.map((_,i) => place(i,p));
      return patches.map(patch => {
        const normal = {}, pos = {};
        patch.ids.forEach(i => { normal[i] = [0,0,0]; });
        patch.tris.forEach(([a,b,c]) => {
          const n = v3.cross(v3.sub(at[b],at[a]), v3.sub(at[c],at[a]));
          [a,b,c].forEach(i => { normal[i] = v3.add(normal[i], n); });
        });
        // Layers sit a paper's thickness apart, along the way the paper faces.
        patch.ids.forEach(i => { normal[i] = v3.unit(normal[i]); pos[i] = v3.add(at[i], v3.mul(normal[i], patch.up*patch.height)); });
        const to = q => { const { tri, share } = spot(patch,q); return [0,1,2].map(c => share[0]*pos[tri[0]][c]+share[1]*pos[tri[1]][c]+share[2]*pos[tri[2]][c]); };
        return { poly:patch.poly, to, mesh:patch.tris.map(tri => tri.map(i => ({ at:pos[i], normal:normal[i] }))) };
      });
    };
    return { end:pieces, frame };
  }
  // The points around the edge of a patch of triangles, in order.
  function outline(tris){
    const next = new Map(), inner = new Set(tris.flatMap(([a,b,c]) => [a+','+b, b+','+c, c+','+a]));
    tris.forEach(([a,b,c]) => [[a,b],[b,c],[c,a]].forEach(([m,n]) => { if(!inner.has(n+','+m)) next.set(m,n); }));
    const ring = [next.keys().next().value];
    while(next.get(ring[ring.length-1]) !== ring[0]) ring.push(next.get(ring[ring.length-1]));
    return ring;
  }

  // Air into a closed space. Finding the space is quick; the shape takes a few
  // seconds, so it is worked out when first needed, or bit by bit: call
  // `work()` until it says true.
  const air = () => typeof Blow !== 'undefined' ? Blow : require('./blow.js');
  function blow(pieces){
    const found = air().space(pieces), end = air().creaseTips(pieces, found).pieces.map(piece => ({ ...piece }));
    let job = null, shown = null;
    const work = () => {
      if(shown) return true;
      job = job || air().working(pieces);
      const { done, value } = job.next();
      if(done) shown = air().show(value);
      return done;
    };
    const frame = p => { if(p < 1e-4) return rest(pieces); while(!work()); return shown.frame(p); };
    end.full = frame;
    return { end, frame, work, ready:() => !!shown };
  }
  // A model full of air can still be turned, but not folded.
  function whenFull(pieces, step){
    const shape = pieces.full, end = [...pieces], turned = by => p => { const m = by(p); return shape(1).map(piece => ({ ...piece, to:q => m(piece.to(q)), mesh:piece.mesh && piece.mesh.map(tri => tri.map(s => ({ at:m(s.at), normal:m(s.normal) }))) })); };
    const about = (i,j,angle) => p => { const c = Math.cos(angle*p), s = Math.sin(angle*p); return v => { const w = [...v]; w[i] = v[i]*c+v[j]*s; w[j] = v[j]*c-v[i]*s; return w; }; };
    const frame = step.move==='skip' ? () => shape(1) : step.move==='turnOver' ? turned(about(0,2,Math.PI)) : step.move==='rotate' ? turned(about(0,1,step.degrees*Math.PI/180)) : null;
    if(!frame) throw new Error('The model is full of air now, so it can’t be folded flat any more');
    end.full = () => frame(1);
    return { end, frame };
  }
  // Lists written before the app could blow air in say so in a step it couldn't
  // show. Those can be folded now.
  function withAir(steps){
    const i = steps.findIndex(s => s.move==='skip' && /\b(blow|inflat|puff)/i.test(s.label+' '+s.text));
    if(i < 0) return steps;
    const text = String(steps[i].text||'').replace(/[^.!?]*\b(can.?t|cannot|not able to|isn.?t able to)\b[^.!?]*[.!?]?/gi,'').trim();
    const now = steps.map((s,k) => k===i ? { ...s, move:'blow', text:text || 'Blow gently into the hole. The model fills with air.' } : s), made = plan(now.slice(0,i+1), { partial:true });
    return made.problem ? steps : now;
  }

  const MOVES = {
    blow,
    fold, turnOver, rotate, collapse, squareBase, bend,
    // A step this can't fold: the paper stays as it is and the page says so.
    skip: pieces => ({ end:pieces, frame:() => rest(pieces) }),
    liftPoint: (pieces, step) => liftPoint(pieces, step),
    pull: (pieces, step) => pull(pieces, step.points),
    tuck, reverse:reverseFold, squash,
  };
  // Works out a whole model. Each step gets `before`, `after` and `frame`.
  // An unfold puts the paper back, but keeps the creases that were made.
  // With `partial`, a step that can't be folded ends the list instead of
  // failing; the reason is on the result as `problem`. `from` is the paper to
  // start with, if it isn't a flat sheet.
  function plan(steps, { partial=false, from=null } = {}){
    const corners = ['BL','BR','TR','TL'].map(n => SHEET[n]), out = [];
    let state = from || [{ poly:corners, at:HERE }], open = []; // folds that can still be undone
    for(const step of steps){
      let made;
      try {
        if(step.move==='unfold' && !state.full){
          if(!open.length) throw new Error('There is no fold right before this to undo');
          made = open.pop().undoFor(state);
        } else {
          if(!MOVES[step.move]) throw new Error('Unknown move '+step.move);
          made = state.full ? whenFull(state, step) : MOVES[step.move](state, step);
          open = step.move==='fold' && !step.angle ? [...open, made] : [];
        }
      } catch(error){
        if(!partial) throw error;
        out.problem = { step:out.length, message:error.message };
        break;
      }
      out.push({ ...step, before:state, ...made });
      state = made.end;
    }
    return out;
  }

  return { plan, area, hull, SHEET, HERE, GAP, sub, add, mul, dot, cross, len, unit, mid, go, then, undo, flipped, turnBy, mirrorIn, sideOf, creaseFor, clip, inside, placed,
    joints, clashes, heights, lift, rest, withAir, fold, turnOver, together, inSpace, smooth };
})();
if(typeof module !== 'undefined') module.exports = Folder;
