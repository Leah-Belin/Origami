// Puts a list of folds on the stage. Folder.js works the folds out; this draws
// them. `load` shows a model (leaving out its first `skip` steps), `draw(n, p)`
// shows step n when it is p done, from 0 to 1.
function Paper(stage){
  const root = new THREE.Group();
  stage.group.add(root);
  let plan = [], start = [], stretched = 0;
  const FACING = Math.atan2(100, 115); // turned toward the camera
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), stage.paper({ polygonOffset:true, polygonOffsetFactor:0, polygonOffsetUnits:4 }));
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color:0x20242A, transparent:true, opacity:0.32 }));
  mesh.frustumCulled = lines.frustumCulled = false;
  root.add(mesh, lines);
  function fill(geometry, values, name='position'){
    let attribute = geometry.attributes[name];
    if(!attribute || attribute.array.length < values.length){
      geometry.dispose();
      attribute = new THREE.BufferAttribute(new Float32Array(Math.ceil(values.length*1.5/18)*18), 3);
      geometry.setAttribute(name, attribute);
    }
    attribute.array.set(values);
    attribute.needsUpdate = true;
    geometry.setDrawRange(0, values.length/3);
  }

  // Every piece, plus a sliver of paper around each fold that joins the layers.
  function draw(pieces, joints){
    const tris = [], normals = [], edges = [];
    const flat = (a,b,c) => { // one flat triangle
      const u = b.map((v,i) => v-a[i]), w = c.map((v,i) => v-a[i]);
      const n = [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]], size = Math.hypot(...n);
      if(size < 1e-9) return;
      tris.push(...a, ...b, ...c);
      for(let i=0;i<3;i++) normals.push(n[0]/size, n[1]/size, n[2]/size);
    };
    pieces.forEach(({poly,to,mesh}) => {
      const at = poly.map(to);
      if(mesh) mesh.forEach(tri => tri.forEach(corner => { tris.push(...corner.at); normals.push(...corner.normal); }));
      else for(let i=1;i<at.length-1;i++) flat(at[0], at[i], at[i+1]);
      at.forEach((p,i) => edges.push(...p, ...at[(i+1)%at.length]));
    });
    const less = (a,b) => a.map((v,i) => v-b[i]), dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2], half = (a,b) => a.map((v,i) => (v+b[i])/2);
    const folds = joints.map(({a,b,from,to}) => {
      const one = pieces[a], two = pieces[b], middle = one.poly.reduce(Folder.add).map(v => v/one.poly.length);
      const way = Folder.cross(Folder.sub(to,from), Folder.sub(middle,from)) > 0;
      const [s,e] = way ? [to,from] : [from,to], ends = [one.to(s), one.to(e), two.to(e), two.to(s)];
      const gap = Math.max(Math.hypot(...less(ends[0],ends[3])), Math.hypot(...less(ends[1],ends[2])));
      return gap < 1e-5 ? null : { one, two, ends, gap, low:half(ends[0],ends[1]), high:half(ends[3],ends[2]) };
    }).filter(Boolean).sort((a,b) => b.gap-a.gap);
    // A fold is round, so the outermost one at a crease wraps around any others
    // there. Drawn flat, it would let the other side of the paper show through.
    const outer = [];
    folds.forEach(fold => {
      const { one, two, ends:[p,q,r,t], gap, low, high } = fold, at = half(low,high);
      const wrapped = outer.some(o => {
        if(Math.abs(at[0]-o.at[0])+Math.abs(at[1]-o.at[1])+Math.abs(at[2]-o.at[2]) > o.reach) return false;
        const d = less(at,o.at), along = dot(d,o.along), rest = less(d, o.along.map(v => v*along)), up = dot(rest,o.up);
        return Math.abs(along) < o.size/2+1e-3 && Math.abs(up) < o.gap/2 && Math.hypot(...less(rest, o.up.map(v => v*up))) < 0.08;
      });
      if(wrapped){ flat(p,q,r); flat(p,r,t); return; }
      const line = less(q,p), size = Math.hypot(...line) || 1;
      outer.push({ at, gap, size, along:line.map(v => v/size), up:less(high,low).map(v => v/gap), reach:size+gap+0.2 });
      const out = [one,two].map(piece => { const c = less(at, piece.to(piece.poly.reduce(Folder.add).map(u => u/piece.poly.length))), l = Math.hypot(...c) || 1; return c.map(v => v/l); });
      const nose = half(...out).map(v => v*Math.min(0.12, gap*0.4)), bulge = (a,b,t) => a.map((v,c) => v+(b[c]-v)*t+nose[c]);
      const [P,Q,R,T] = [bulge(p,t,0.15), bulge(q,r,0.15), bulge(q,r,0.85), bulge(p,t,0.85)];
      [[p,q,Q,P],[P,Q,R,T],[T,R,r,t]].forEach(([a,b,c,d]) => { flat(a,b,c); flat(a,c,d); });
    });
    fill(mesh.geometry, tris); fill(mesh.geometry, normals, 'normal'); fill(lines.geometry, edges);
  }
  const middleOf = (pieces, closest=1.45) => {
    const low = [1e9,1e9], high = [-1e9,-1e9];
    pieces.forEach(({poly,to}) => poly.forEach(p => { const q = to(p); [0,1].forEach(i => { low[i]=Math.min(low[i],q[i]); high[i]=Math.max(high[i],q[i]); }); }));
    // Smaller models are shown closer up.
    const zoom = Math.max(0.86, Math.min(closest, 100/Math.max(high[0]-low[0], high[1]-low[1])));
    return [(low[0]+high[0])/2, (low[1]+high[1])/2, zoom];
  };
  // Where each step begins and ends: the middle of the model, its size on
  // screen, and which way it faces.
  function prepare(list, skip=0){
    const whole = Folder.plan(list, { partial:true });
    plan = whole.slice(skip);
    start = Folder.rest(plan.length ? plan[0].before : whole.length ? whole[whole.length-1].end : [{ poly:['BL','BR','TR','TL'].map(n => Folder.SHEET[n]), at:Folder.HERE }]);
    let angle = 0, from = middleOf(start);
    plan.forEach(step => {
      const later = step.work && !step.ready(); // its shape isn't known yet: see `getReady`
      step.view = { from, to:later ? from : middleOf(step.frame(1), step.closest), angle0:angle, angle1:angle+(step.turn||(step.move==='blow' ? 38 : 0))*Math.PI/180 };
      from = step.view.to; angle = step.view.angle1;
    });
  }
  // Some shapes take a few seconds to work out. That happens a little at a time
  // while the first folds are being watched, so the page never freezes.
  let job = null, hurry = false; // hurry: someone is waiting for it
  function getReady(now){
    hurry = !!now;
    const mine = plan, waiting = mine.filter(step => step.work && !step.ready());
    if(!waiting.length) return Promise.resolve();
    if(job && job.plan===mine) return job.done;
    const done = new Promise(resolve => (function some(){
      if(plan!==mine){ resolve(); return; }
      const until = performance.now()+(hurry ? 14 : 6); // most of the time stays free for the page
      while(waiting.length && performance.now() < until) try { if(waiting[0].work()) waiting.shift(); } catch(error){ console.error(error); waiting.shift(); }
      if(waiting.length){ setTimeout(some, hurry ? 0 : 8); return; }
      let from = null;
      mine.forEach(step => { if(from) step.view.from = from; if(step.work || from){ step.view.to = middleOf(step.frame(1), step.closest); from = step.view.to; } });
      resolve();
    })());
    job = { plan:mine, done };
    return done;
  }
  const waits = n => plan.slice(0, n).some(step => step.work && !step.ready());
  let shown = null;
  function show(index, p){
    const step = plan[index], pieces = step ? step.frame(p) : start;
    const travels = step && /^(pull|tuck|reverse)$/.test(step.move);
    if(step && !travels && (step.joints||{}).count!==pieces.length) step.joints = { count:pieces.length, list:Folder.joints(pieces) };
    const joints = step && !travels ? step.joints.list : Folder.joints(pieces);
    draw(pieces, joints);
    const v = step ? step.view : { from:middleOf(start), to:middleOf(start), angle0:0, angle1:0 }, mix = (a,b) => a+(b-a)*p;
    const center = [0,1,2].map(i => mix(v.from[i], v.to[i]));
    mesh.position.set(-center[0], -center[1], 0); lines.position.copy(mesh.position);
    root.scale.setScalar(center[2]);
    root.rotation.y = FACING + mix(v.angle0, v.angle1);
    shown = pieces;
    let stretch = 0;
    pieces.forEach(({poly,to}) => poly.forEach((a,i) => { const b = poly[(i+1)%poly.length], A = to(a), B = to(b); stretch = Math.max(stretch, Math.abs(Math.hypot(A[0]-B[0],A[1]-B[1],A[2]-B[2])-Math.hypot(a[0]-b[0],a[1]-b[1]))); }));
    stretched = stretch;
    stage.changed();
  }

  const SLOW = /^(collapse|squareBase|liftPoint|pull|bend|tuck|reverse|squash)$/;
  function load(list, skip=0){
    prepare(list, skip);
    plan.forEach(step => { step.length = step.move==='blow' ? 3200 : SLOW.test(step.move) ? 2000 : 1300; });
    getReady();
    return plan;
  }
  // Every step as it ends up, numbered, seen straight on. Claude compares these with the sheet.
  function pictures(size=210){
    const across = Math.min(6, Math.max(1, plan.length)), sheet = document.createElement('canvas'), pen = sheet.getContext('2d');
    sheet.width = across*size; sheet.height = Math.max(1, Math.ceil(plan.length/across))*size;
    pen.fillStyle = '#DAD5C7'; pen.fillRect(0, 0, sheet.width, sheet.height);
    pen.fillStyle = '#20242A'; pen.font = '600 18px sans-serif';
    stage.shoot(size*2, true, take => plan.forEach((step,i) => {
      show(i, 1); root.rotation.y = 0;
      const x = i%across*size, y = Math.floor(i/across)*size;
      pen.drawImage(take(), x, y, size, size);
      pen.fillText(i+1, x+8, y+22);
    }));
    return sheet;
  }
  return { root, load, pictures, draw:show, ready:n => !waits(n+1), hurry:() => getReady(true), get plan(){ return plan; }, get pieces(){ return shown; }, get stretch(){ return stretched; } };
}
