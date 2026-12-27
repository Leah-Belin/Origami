// Shows a model planned by folder.js: draws the paper in 3D and runs the
// buttons, step list and paper colors on the page. Returns `load`, to show
// another model instead (without showing its first `skip` steps), and `pictures`, one small image with every step.
function showModel(steps, finished){
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = {};
  ['stepCount','badge','instruction','foldBtn','playBtn','stageCaption','stepsNav','swatches','debugNote','stage','dragHint'].forEach(id => { el[id] = document.getElementById(id); });
  let plan = [], start = [];

  // How each kind of move is described on the page.
  const KINDS = {
    fold:       { button:'Fold →',       badge:'Fold',      style:'valley',   caption:'one straight crease' },
    unfold:     { button:'Unfold →',     badge:'Unfold',    style:'done',     caption:'the creases stay' },
    turnOver:   { button:'Turn over →',  badge:'Turn over', style:'done',     caption:'the whole model turns, nothing folds' },
    rotate:     { button:'Turn →',       badge:'Turn',      style:'done',     caption:'the model turns on the table, nothing folds' },
    collapse:   { button:'Collapse →',   badge:'Collapse',  style:'collapse', caption:'several creases fold at the same time', slow:true },
    blow:       { button:'Blow →',       badge:'Blow',      style:'collapse', caption:'air fills the space inside, and the paper curves until it can lie flat again', slow:true, length:3200, turn:38 },
    skip:       { button:'Next →',       badge:'Not shown', style:'done',     caption:'the app can’t fold this step yet, so the paper stays as it is' },
    squareBase: { button:'Collapse →',   badge:'Collapse',  style:'collapse', caption:'several creases fold at the same time', slow:true },
    liftPoint:  { button:'Lift →',       badge:'Lift',      style:'collapse', caption:'the sides fold in as the point goes up', slow:true },
    pull:       { button:'Pull →',       badge:'Pull',      style:'collapse', caption:'the fold rolls through the paper', slow:true },
    bend:       { button:'Pull →',       badge:'Pull',      style:'collapse', caption:'the paper curves, so the body fills out', slow:true },
    tuck:       { button:'Push in →',    badge:'Push in',   style:'collapse', caption:'the tip folds inside itself', slow:true },
  };

  // ---- Scene ----
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(46, 1, 50, 500);
  camera.position.set(100, 55, 115);
  camera.lookAt(0, 0, 0);
  const renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true });
  el.stage.appendChild(renderer.domElement);
  const group = new THREE.Group(), root = new THREE.Group();
  group.add(root); scene.add(group);
  const FACING = Math.atan2(100, 115); // turned toward the camera
  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  [[100,150,100,0.7],[-100,-50,-100,0.35]].forEach(([x,y,z,power]) => { const light = new THREE.DirectionalLight(0xffffff, power); light.position.set(x,y,z); scene.add(light); });

  const colors = { uFront:{ value:new THREE.Color(0.949,0.933,0.890) }, uBack:{ value:new THREE.Color() } };
  const paper = new THREE.MeshStandardMaterial({ side:THREE.DoubleSide, roughness:0.85, metalness:0.05, polygonOffset:true, polygonOffsetFactor:0, polygonOffsetUnits:4 });
  // The paper is white on the side that starts face up, and colored on the other.
  paper.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, colors);
    shader.fragmentShader = 'uniform vec3 uFront;\nuniform vec3 uBack;\n' + shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n diffuseColor.rgb = gl_FrontFacing ? uFront : uBack;');
  };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), paper);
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
      step.view = { from, to:later ? from : middleOf(step.frame(1), step.closest), angle0:angle, angle1:angle+(step.turn||(KINDS[step.move]||{}).turn||0)*Math.PI/180 };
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
  prepare(steps);
  let shown = null;
  function show(index, p){
    const step = plan[index], pieces = step ? step.frame(p) : start;
    const travels = step && (step.move==='pull' || step.move==='tuck');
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
    el.debugNote.innerHTML = `<b>Paper check:</b> biggest stretch right now is ${stretch.toFixed(3)} on a sheet 100 wide (${step && (step.move==='bend' || step.move==='blow' && p < 1) ? 'curved paper is worked out approximately, so it is close to 0' : 'it should stay at 0'}).`;
  }

  function resize(){
    const w = el.stage.clientWidth, h = el.stage.clientHeight;
    if(!w || !h) return;
    renderer.setSize(w, h, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, 2));
    camera.aspect = w/h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(el.stage);
  resize();

  // ---- Drag or arrow keys to rotate, always relative to the camera ----
  const UP = new THREE.Vector3(0,1,0), RIGHT = new THREE.Vector3(), LIMIT = Math.PI/2-0.08, turn = new THREE.Quaternion(), up = new THREE.Vector3();
  camera.updateMatrixWorld(true);
  camera.matrixWorld.extractBasis(RIGHT, new THREE.Vector3(), new THREE.Vector3());
  const AWAY = new THREE.Vector3().crossVectors(RIGHT, UP);
  const pitch = () => { up.copy(UP).applyQuaternion(group.quaternion); return Math.atan2(up.dot(AWAY), up.dot(UP)); };
  function orbit(yaw, tilt){
    group.quaternion.premultiply(turn.setFromAxisAngle(UP, yaw));
    const allowed = Math.max(-LIMIT, Math.min(LIMIT, pitch()+tilt))-pitch();
    group.quaternion.premultiply(turn.setFromAxisAngle(RIGHT, allowed));
  }
  let last = null, dragging = false;
  el.stage.addEventListener('pointerdown', e => { last = [e.clientX,e.clientY]; dragging = false; el.stage.setPointerCapture(e.pointerId); });
  el.stage.addEventListener('pointermove', e => {
    if(!last) return;
    const dx = e.clientX-last[0], dy = e.clientY-last[1];
    if(!dragging && Math.hypot(dx,dy) < 4) return;
    if(dragging) orbit(dx*0.008, dy*0.008);
    dragging = true; last = [e.clientX,e.clientY];
    el.stage.classList.add('grabbing'); el.dragHint.classList.add('is-hidden');
  });
  ['pointerup','pointercancel','pointerleave'].forEach(name => el.stage.addEventListener(name, () => { last = null; el.stage.classList.remove('grabbing'); }));
  el.stage.addEventListener('keydown', e => {
    const way = { ArrowLeft:[-0.12,0], ArrowRight:[0.12,0], ArrowUp:[0,-0.12], ArrowDown:[0,0.12] }[e.key];
    if(!way) return;
    e.preventDefault(); el.dragHint.classList.add('is-hidden'); orbit(...way);
  });
  (function loop(){ renderer.render(scene, camera); requestAnimationFrame(loop); })();

  // ---- Paper color ----
  const COLORS = [['Red','#C1442D'],['Orange','#D97A34'],['Yellow','#D9B23C'],['Green','#4C8C6B'],['Blue','#3B6FA0'],['Purple','#7A5A9E'],['Pink','#C97B94'],['Black','#2B2E33']];
  const COLOR_KEY = 'foldalong-paper-color';
  function setColor(hex, save){
    colors.uBack.value.setRGB(...[1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255));
    el.swatches.querySelectorAll('.swatch').forEach(b => { b.classList.toggle('active', b.dataset.hex===hex); b.setAttribute('aria-pressed', b.dataset.hex===hex); });
    if(save) try { localStorage.setItem(COLOR_KEY, hex); } catch(e){}
  }
  el.swatches.innerHTML = COLORS.map(([name,hex]) => `<button type="button" class="swatch" data-hex="${hex}" style="background:${hex}" aria-label="${name} paper"></button>`).join('');
  el.swatches.addEventListener('click', e => { const b = e.target.closest('.swatch'); if(b) setColor(b.dataset.hex, true); });
  let saved = null;
  try { saved = localStorage.getItem(COLOR_KEY); } catch(e){}
  setColor(COLORS.some(([,hex]) => hex===saved) ? saved : COLORS[0][1]);

  // ---- Steps ----
  let at = 0, animating = false, playing = false, run = 0;
  const setOff = off => [el.foldBtn, el.playBtn].forEach(b => b.setAttribute('aria-disabled', off && !(b===el.playBtn && playing)));
  function panel(){
    const step = plan[at], kind = step ? KINDS[step.move] : { button:'Replay', badge:'Done', style:'done', caption:finished.caption };
    el.stepCount.textContent = step ? `Step ${at+1} of ${plan.length}` : 'Complete';
    el.instruction.textContent = step ? step.text : finished.done;
    el.foldBtn.textContent = kind.button;
    el.badge.textContent = kind.badge; el.badge.className = 'badge '+kind.style;
    el.stageCaption.textContent = kind.caption;
    el.stepsNav.replaceChildren(...plan.map((s,i) => {
      const chip = document.createElement('button');
      chip.type = 'button'; chip.className = 'step-chip'+(i<at ? ' done' : i===at ? ' current' : '');
      chip.dataset.step = i; chip.textContent = s.label; chip.setAttribute('aria-label', `Jump to step ${i+1}: ${s.label}`);
      return chip;
    }));
    if(finished.onStep) finished.onStep(step || null, at);
  }
  // Shows a step as finished, once its shape is known.
  let hop = 0;
  async function goTo(n){
    const mine = ++hop;
    if(waits(n)){ el.instruction.textContent = 'Working out how the paper fills with air…'; await getReady(true); if(mine!==hop) return; }
    jump(n);
  }
  function jump(n){ hop++; at = n; if(n) show(n-1, 1); else show(-1, 0); panel(); }
  async function advance(){
    if(!animating && at<plan.length && waits(at+1)){
      animating = true; setOff(true); el.stageCaption.textContent = 'working out how the paper fills with air…';
      const mine = plan; await getReady(true); animating = false; setOff(false);
      if(mine!==plan) return;
    }
    return new Promise(resolve => {
      if(animating || at>=plan.length){ resolve(); return; }
      animating = true; setOff(true);
      const began = performance.now(), length = reducedMotion ? 1 : KINDS[plan[at].move].length || (KINDS[plan[at].move].slow ? 1800 : 1000);
      (function frame(){
        const t = Math.min(1, (performance.now()-began)/length);
        show(at, t<0.5 ? 2*t*t : 1-Math.pow(-2*t+2,2)/2);
        if(t<1){ requestAnimationFrame(frame); return; }
        at++; animating = false; setOff(false); panel(); resolve();
      })();
    });
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function stop(){ playing = false; run++; el.playBtn.textContent = '▶ Play all'; }
  el.foldBtn.addEventListener('click', () => { if(animating) return; stop(); if(at>=plan.length) jump(0); else advance(); });
  el.playBtn.addEventListener('click', async () => {
    if(playing){ stop(); return; }
    if(animating) return;
    if(at>=plan.length){ jump(0); await wait(200); }
    playing = true; el.playBtn.textContent = '❚❚ Pause';
    const mine = ++run;
    while(playing && mine===run && at<plan.length){ await advance(); if(mine===run) await wait(reducedMotion ? 50 : 450); }
    if(mine===run) stop();
  });
  el.stepsNav.addEventListener('click', e => { const chip = e.target.closest('.step-chip'); if(!chip || animating) return; stop(); goTo(parseInt(chip.dataset.step,10)); });

  jump(0); getReady();
  function load(list, end, skip=0){
    stop();
    finished = end || finished;
    prepare(list, skip); jump(0); getReady();
    return plan;
  }
  // Every step as it ends up, numbered, seen straight on.
  function pictures(size=210){
    const across = Math.min(6, Math.max(1, plan.length)), sheet = document.createElement('canvas'), pen = sheet.getContext('2d');
    sheet.width = across*size; sheet.height = Math.max(1, Math.ceil(plan.length/across))*size;
    pen.fillStyle = '#DAD5C7'; pen.fillRect(0, 0, sheet.width, sheet.height);
    pen.fillStyle = '#20242A'; pen.font = '600 18px sans-serif';
    const was = { at:camera.position.clone(), turn:group.quaternion.clone(), aspect:camera.aspect };
    group.quaternion.identity(); camera.position.set(0, 0, 162); camera.lookAt(0, 0, 0); camera.aspect = 1; camera.updateProjectionMatrix();
    renderer.setSize(size*2, size*2, false);
    plan.forEach((step,i) => {
      show(i, 1); root.rotation.y = 0;
      renderer.render(scene, camera);
      const x = i%across*size, y = Math.floor(i/across)*size;
      pen.drawImage(renderer.domElement, x, y, size, size);
      pen.fillText(i+1, x+8, y+22);
    });
    camera.position.copy(was.at); camera.lookAt(0, 0, 0); camera.aspect = was.aspect; camera.updateProjectionMatrix();
    group.quaternion.copy(was.turn);
    resize(); jump(at);
    return sheet;
  }
  window.__model = { get plan(){ return plan; }, show, group, render:() => renderer.render(scene, camera), pieces:() => shown };
  return { load, pictures, jump };
}
