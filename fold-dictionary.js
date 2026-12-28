// The fold dictionary: runs of folds that many models share, such as the
// waterbomb base, kept as finished lists so nobody has to work them out again.
//
// An entry holds real folds, in the format of folder.js:
//   steps    the folds
//   before   the folds that lead up to them in the model they come from
//   place    where they can be used:
//     'sheet'  from the open, flat sheet, whichever way it is turned
//     'flap'   on any flap of the same shape. The first fold says where: from
//              which point to which point. Turned, mirrored and resized to fit.
//     'front'  on the front of the model exactly as it lies
const FoldDictionary = (() => {
  const { go, then, undo, add, sub, mul, len, placed, flipped, hull, HERE } = Folder;
  const TIP = 50*Math.SQRT2, SIDE = 25*Math.SQRT2;

  // ---- The entries every copy of the app starts with ----
  const fold = (from, to, label, text, more={}) => ({ move:'fold', bring:[[from,to]], label, text, ...more });
  const unfold = { move:'unfold', label:'Unfold', text:'Unfold. The crease stays.' };
  const over = { move:'turnOver', label:'Turn over', text:'Turn the paper over.' };
  const diamond = { move:'rotate', degrees:45, label:'Turn to a diamond', text:'Turn the sheet so a corner points down.' };
  const diagonals = [
    fold([-50,50], [50,-50], 'Corner to corner', 'Fold one corner over to the opposite corner.'), unfold,
    fold([50,50], [-50,-50], 'Other corners', 'Fold the other 2 corners together the same way.'), unfold];
  const halves = [
    fold([0,50], [0,-50], 'Fold in half', 'Fold the top edge down to the bottom edge.'), unfold,
    fold([50,0], [-50,0], 'Fold the other way', 'Fold one side edge over to the other side edge.'), unfold];
  const waterbomb = [...diagonals, over, fold([0,50], [0,-50], 'Fold in half', 'Fold the top edge down to the bottom edge.'), unfold, over,
    { move:'collapse', base:'triangle', outside:'back', label:'Collapse', text:'Push the 2 sides in along the creases and bring the top down, so the paper closes into a triangle.' }];
  const square = [...halves, over, ...diagonals, over,
    { move:'collapse', base:'square', outside:'back', label:'Collapse', text:'Bring all 4 corners together at the bottom, so the paper closes into a small square.' }];
  const petal = [
    { move:'fold', bring:[[[-SIDE,-SIDE],[0,50-TIP]], [[SIDE,-SIDE],[0,50-TIP]]], label:'Crease the sides', text:'Fold both side corners of the front flap in to the center line.' },
    unfold,
    { move:'liftPoint', label:'Lift the front', text:'Lift the front corner all the way up. The sides fold in along your creases. Press flat.' }];
  const BUILT_IN = [
    { name:'Waterbomb base', place:'sheet', steps:waterbomb, before:[],
      look:'The open square is creased corner to corner both ways and in half once, then collapses into a triangle with 2 flaps on each side. Also called a triangle base or balloon base.' },
    { name:'Square base', place:'sheet', steps:square, before:[],
      look:'The open square is creased in half both ways and corner to corner both ways, then collapses into a small square standing on a corner, with all 4 corners of the sheet at the bottom. Also called a preliminary base.' },
    { name:'Petal fold', place:'front', steps:petal, before:square,
      look:'On the front of a square base: both side corners are creased in to the center line, then the bottom corner lifts all the way up into a long, narrow diamond. Use it again after turning over for the back.' },
    { name:'Bird base', place:'sheet', steps:[...square, ...petal, over, ...petal], before:[],
      look:'A square base with a petal fold on the front and on the back: a long, narrow diamond with 2 loose points at the bottom and one on each face at the top. The start of the crane.' },
    { name:'Kite base', place:'sheet', stance:'diamond', before:[diamond], steps:[
        fold([TIP,0], [0,100-TIP], 'Side to the middle', 'Fold one lower edge in to the center line.'),
        fold([-TIP,0], [0,100-TIP], 'Other side', 'Fold the other lower edge in to the center line.')],
      look:'The sheet stands as a diamond and the 2 edges beside one corner fold in to the center line, like an ice cream cone. The narrow point ends up at the bottom.' },
    { name:'Cupboard base', place:'sheet', stance:'square', before:[], steps:[
        fold([50,0], [-50,0], 'Fold in half', 'Fold the sheet in half, side to side.'), unfold,
        fold([-50,0], [0,0], 'Side to the middle', 'Fold one side edge in to the center crease.'),
        fold([50,0], [0,0], 'Other side', 'Fold the other side edge in to the center crease.')],
      look:'The left and right edges of the square fold in to meet at the center line, like cupboard doors. Also called a gate fold.' },
    { name:'Blintz base', place:'sheet', before:[], steps:[...diagonals,
        ...[[-50,50],[50,50],[50,-50],[-50,-50]].map((c,i) => fold(c, [0,0], i ? 'Next corner in' : 'Corner to the center', i ? 'Fold the next corner in to the center.' : 'Fold one corner in to the center.'))],
      look:'All 4 corners of the square fold in to the center, giving a smaller square with 4 flaps on it.' },
    { name:'Pocket flap', place:'flap', before:waterbomb, steps:[
        fold([50,-50], [0,0], 'Point up', 'Fold the loose bottom point of this flap up to the top.'),
        fold([25,-25], [0,-25], 'Corner in', 'Fold the side corner in to the center line.'),
        fold([0.5,-0.6], [0.5,-24.4], 'Tip down', 'Fold the small loose tip down.'),
        { move:'fold', bring:[creased([12.5,-12.5], [0,-25], [1,-13.5])], layers:2, pocket:true, label:'Tuck in', text:'Tuck the small flap into the pocket beside it.' }],
      look:'On one flap of a waterbomb base: the bottom point goes up to the top, the side corner folds in to the center line, the small loose tip folds down and tucks into the pocket. The classic waterbomb does this on all 4 flaps.' },
  ];
  // A fold along the line through 2 points, moving the paper at `part`.
  function creased(a, b, part){ return [part, go(Folder.mirrorIn({ p:a, d:Folder.unit(sub(b,a)) }), part)]; }

  // ---- What each fold of a planned model moves: the outline before and after ----
  function moved(step){
    if(step.move==='squash' || step.move==='reverse'){
      const parts = step.end.map(piece => ({ poly:piece.poly, to:piece.at, from:step.before.find(old => Folder.inside(old.poly, mul(piece.poly.reduce(add), 1/piece.poly.length))).at })).filter(p => p.to.some((v,i) => Math.abs(v-p.from[i]) > 1e-3));
      return { from:hull(parts.flatMap(({poly,from}) => poly.map(p => go(from,p)))), to:hull(parts.flatMap(({poly,to}) => poly.map(p => go(to,p)))) };
    }
    if(step.move!=='fold') return null;
    const to = new Map(step.end.map(piece => [piece.poly, piece.at]));
    const parts = step.creased.filter(piece => to.get(piece.poly).some((v,i) => Math.abs(v-piece.at[i]) > 1e-3));
    return { from:hull(parts.flatMap(placed)), to:hull(parts.flatMap(({poly}) => poly.map(p => go(to.get(poly), p)))) };
  }
  const near = (p, list) => list.some(q => len(sub(p,q)) < 0.8);
  const sameOutline = (a, b, T) => { const m = a.map(p => go(T,p)); return m.every(p => near(p,b)) && b.every(p => near(p,m)); };
  const sameMove = (a, b, T) => sameOutline(a.from, b.from, T) && sameOutline(a.to, b.to, T);

  // ---- Fitting an entry to the paper ----
  // The map that takes a to c and b to d without changing any shape.
  function fit([a,b], [c,d], mirror){
    if(mirror) return then([1,0,0,-1,0,0], fit([[a[0],-a[1]],[b[0],-b[1]]], [c,d], false));
    const u = sub(b,a), v = sub(d,c), n = u[0]*u[0]+u[1]*u[1], re = (u[0]*v[0]+u[1]*v[1])/n, im = (u[0]*v[1]-u[1]*v[0])/n;
    return [re, -im, im, re, c[0]-(re*a[0]-im*a[1]), c[1]-(im*a[0]+re*a[1])];
  }
  const FLIP = [-1,0,0,1,0,0];
  // How the fit itself changes when the model is turned or closes up.
  function carry(T, step){
    if(step.move==='turnOver') return then(then(FLIP,T),FLIP);
    if(step.move==='rotate'){ const R = Folder.turnBy(-step.degrees*Math.PI/180); return then(then(undo(R),T),R); }
    if(step.move==='collapse') return HERE; // always ends in the same spot
    return T;
  }
  const swapSides = text => text.replace(/\b(left|right)\b(?! (?:angle|side up))/gi, w => {
    const other = w.toLowerCase()==='left' ? 'right' : 'left';
    return w[0]===w[0].toUpperCase() ? other[0].toUpperCase()+other.slice(1) : other;
  });
  function fitted(steps, T){
    return steps.map(step => {
      const out = { ...step };
      if(step.bring) out.bring = step.bring.map(pair => pair.map(p => go(T,p)));
      if(step.crease) out.crease = step.crease.map(p => go(T,p));
      ['part','hinge'].forEach(k => { if(step[k]) out[k] = go(T,step[k]); });
      if(go(T,[1,0])[0] < go(T,[0,0])[0]-1e-6){ out.label = swapSides(step.label); out.text = swapSides(step.text); }
      T = carry(T, step);
      return out;
    });
  }

  const isPoint = p => Array.isArray(p) && p.length===2 && p.every(v => typeof v==='number' && isFinite(v) && Math.abs(v) < 500);
  function onFlap(entry, spot, state){
    // Points read off a picture are a little off: use the corner that is meant.
    const corners = state.flatMap(placed), snap = p => { const best = corners.reduce((a,b) => len(sub(b,p)) < len(sub(a,p)) ? b : a); return len(sub(best,p)) < 2.5 ? best : p; };
    const from = snap(spot.from), to = snap(spot.to);
    if(len(sub(from,to)) < 0.5) throw new Error('`from` and `to` are the same place');
    let why = '';
    for(const mirror of [false,true]){
      const steps = fitted(entry.steps, fit(entry.steps[0].bring[0], [from,to], mirror)), plan = Folder.plan(steps, { partial:true, from:state });
      if(plan.problem){ why = why || plan.problem.message; continue; }
      let T = fit(entry.steps[0].bring[0], [from,to], mirror);
      const odd = plan.findIndex((step,i) => { const ok = !entry.moved[i] || sameMove(entry.moved[i], moved(step), T); T = carry(T, step); return !ok; });
      if(odd < 0) return steps;
      why = `its fold ${odd+1} would move paper of a different shape`;
    }
    throw new Error(`"${entry.name}" doesn't fit there: ${why}. Check \`from\` and \`to\`, or write these folds out one by one`);
  }
  function onSheet(entry, outside, state){
    if(state.some(piece => piece.at.some((v,i) => Math.abs(v-state[0].at[i]) > (i<4 ? 1e-3 : 0.05)))) throw new Error(`"${entry.name}" starts from the open, flat sheet`);
    const first = [];
    if(outside && (outside==='white') !== flipped(state[0].at)) first.push(over);
    const at = first.length ? Folder.plan(first, { from:state })[0].end[0].at : state[0].at;
    const angle = Math.atan2(at[2],at[0])*180/Math.PI, home = entry.stance==='diamond' ? 45 : 0;
    let off = ((angle-home)%90+90)%90; if(off > 45.01) off -= 90;
    if(entry.stance && Math.abs(off) > 1){
      first.push(entry.stance==='diamond' ? { ...diamond, degrees:off } : { move:'rotate', degrees:off, label:'Turn the sheet', text:'Turn the sheet so its edges are straight up and down.' });
      off = 0;
    }
    return [...first, ...fitted(entry.steps, Folder.turnBy(off*Math.PI/180))];
  }

  // The folds of an entry, fitted to the paper as it is now.
  function use(name, { places=[], outside } = {}, state){
    const entry = find(name);
    if(!entry) throw new Error(`There is no pattern called "${String(name).slice(0,60)}". The patterns are: ${entries.map(e => e.name).join(', ')}`);
    state = state || [{ poly:['BL','BR','TR','TL'].map(n => Folder.SHEET[n]), at:HERE }];
    if(entry.place!=='flap'){
      const steps = entry.place==='sheet' ? onSheet(entry, outside, state) : entry.steps, plan = Folder.plan(steps, { partial:true, from:state });
      if(plan.problem) throw new Error(`"${entry.name}" can't be folded here: ${plan.problem.message}`);
      return steps;
    }
    if(!places.length || !places.every(s => s && isPoint(s.from) && isPoint(s.to))) throw new Error(`"${entry.name}" needs \`places\`: for each flap, where its first fold goes, as {"from":[x,y],"to":[x,y]}`);
    const out = [];
    for(const spot of places){
      const steps = onFlap(entry, spot, state), plan = Folder.plan(steps, { from:state });
      out.push(...steps); state = plan[plan.length-1].end;
    }
    return out;
  }

  // ---- The list ----
  const key = name => String(name||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
  const entries = [], find = name => entries.find(e => key(e.name)===key(name));
  const KEEP = { fold:['bring','behind','layers','pocket'], unfold:[], turnOver:[], rotate:['degrees'], collapse:['base','outside'], liftPoint:[], squash:['bring','hinge'], reverse:['crease','part','outside'], blow:[], skip:[] };
  const words = (value, most) => String(value==null ? '' : value).replace(/\s+/g,' ').trim().slice(0, most);
  // Only what the engine needs, so a saved list can't bring in anything else.
  function clean(steps){
    if(!Array.isArray(steps) || steps.length > 300) throw new Error('That is not a list of folds');
    return steps.map(step => {
      const keep = KEEP[step && step.move];
      if(!keep) throw new Error('A pattern can’t use that kind of fold');
      if((step.move==='fold' || step.move==='squash') && !(Array.isArray(step.bring) && step.bring.length && step.bring.every(pair => Array.isArray(pair) && pair.length===2 && pair.every(isPoint)))) throw new Error('A fold needs a start and an end');
      if(step.move==='squash' && step.hinge!==undefined && !isPoint(step.hinge)) throw new Error('A squash fold needs its hinge as a point');
      if(step.move==='reverse' && !(Array.isArray(step.crease) && step.crease.length===2 && step.crease.every(isPoint) && isPoint(step.part))) throw new Error('A reverse fold needs a crease and the part that moves');
      const out = { move:step.move, label:words(step.label,40), text:words(step.text,300) };
      keep.forEach(k => { if(step[k]!==undefined) out[k] = step[k]; });
      return out;
    });
  }
  // Adds an entry after folding it once to see that it works.
  function put(entry, more={}){
    const name = words(entry.name, 40);
    if(!key(name)) throw new Error('The pattern needs a name');
    if(find(name)) throw new Error(`There is already a pattern called “${find(name).name}”`);
    if(!['sheet','flap','front'].includes(entry.place)) throw new Error('That pattern has no place to go');
    const before = clean(entry.before||[]), steps = clean(entry.steps), whole = Folder.plan([...before, ...steps]);
    if(!steps.length || (entry.place==='flap' && steps[0].move!=='fold')) throw new Error('That pattern has no first fold');
    const added = { name, place:entry.place, stance:entry.stance, look:words(entry.look,400), before, steps, moved:whole.slice(before.length).map(moved), ...more };
    entries.push(added);
    return added;
  }
  const remove = name => { const i = entries.findIndex(e => !e.builtIn && key(e.name)===key(name)); if(i >= 0) entries.splice(i,1); };
  BUILT_IN.forEach(entry => put(entry, { builtIn:true }));

  // What Claude is told about the entries.
  const round = p => `[${p.map(v => Math.round(v*10)/10+0).join(',')}]`;
  const forReader = () => entries.map(e => `- "${e.name}" (${e.steps.length} folds; ${e.place==='sheet' ? 'from the open sheet' : e.place==='front' ? 'on the front, as the model lies' : `on a flap, needs "places"; in its own model the first fold went from ${round(e.steps[0].bring[0][0])} to ${round(e.steps[0].bring[0][1])}`}): ${e.look}`).join('\n');

  // ---- Finding new entries in a finished model, by comparing shapes ----
  const options = s => [s.layers||1, !!(s.behind && s.behind[0]), !!s.pocket, (s.bring||[]).length].join();
  function study(steps){ return Folder.plan(steps, { partial:true }).map((step,i) => ({ step:steps[i], move:step.move, moved:moved(step), known:!!steps[i].pattern })); }
  // Are these 2 steps the same, seen through T? Returns the map for the next step.
  function same(a, b, T, anywhere){
    if(a.move!==b.move) return null;
    if(a.move==='fold' || a.move==='squash' || a.move==='reverse') return options(a.step)===options(b.step) && sameMove(a.moved, b.moved, T) ? T : null;
    if(a.move==='unfold' || a.move==='turnOver') return carry(T, a.step);
    if(anywhere || !['rotate','collapse','liftPoint'].includes(a.move)) return null;
    if(a.move==='collapse' && (a.step.base!==b.step.base || a.step.outside!==b.step.outside)) return null;
    if(a.move==='rotate' && Math.abs(a.step.degrees-b.step.degrees) > 1) return null;
    return carry(T, a.step);
  }
  function run(A, i, B, j, T, anywhere){
    let n = 0;
    while(i+n < A.length && j+n < B.length && (T = same(A[i+n], B[j+n], T, anywhere))) n++;
    return n;
  }
  // How many steps from A[i] match B[j] on some other flap.
  function longest(A, i, B, j){
    if(A[i].move!=='fold' || B[j].move!=='fold' || options(A[i].step)!==options(B[j].step)) return 0;
    const a = A[i].moved.from, b = B[j].moved.from;
    let best = 0;
    if(a.length===b.length) b.forEach((_,k) => [1,-1].forEach(way => {
      best = Math.max(best, run(A, i, B, j, fit([a[0],a[1]], [b[k], b[(k+way+b.length)%b.length]], way < 0), true));
    }));
    return best;
  }
  // A run worth a name: it holds together by itself and isn't just creasing.
  function whole(A, i, n){
    let open = 0, folds = 0;
    for(let k=i; k<i+n; k++){
      if(A[k].move==='unfold'){ if(--open < 0) return false; }
      else if(A[k].move==='fold'){ open++; folds++; }
      else { if(A[k].move==='squash' || A[k].move==='reverse') folds++; open = 0; }
    }
    return folds >= 3 && A[i+n-1].move!=='turnOver' && !(A[i+n] && A[i+n].move==='unfold');
  }

  // Runs of folds in a model that repeat, or that also appear in `others`
  // ([{ title, steps }]), and aren't in the dictionary yet. Best first.
  function suggest(steps, others=[], most=3){
    const A = study(steps), found = [];
    entries.forEach(entry => {
      const E = entry.steps.map((step,k) => ({ step, move:step.move, moved:entry.moved[k] }));
      A.forEach((_,i) => {
        const n = entry.place==='flap' ? longest(E, 0, A, i) : run(E, 0, A, i, HERE, false);
        if(n===E.length) for(let k=i; k<i+n; k++) A[k].known = true;
      });
    });
    const models = [{ title:null, list:A }, ...others.map(o => { try { return { title:o.title, list:study(clean(o.steps)) }; } catch(error){ return null; } }).filter(m => m && !(m.list.length===A.length && run(A, 0, m.list, 0, HERE, false)===A.length))];
    // The same beginning as another model.
    models.slice(1).forEach(m => {
      for(let n = run(A, 0, m.list, 0, HERE, false); n >= 4; n--){
        if(n < A.length && whole(A, 0, n) && A.slice(0,n).filter(a => !a.known).length >= 4) found.push({ place:'sheet', start:0, length:n, count:2, titles:[m.title], score:n });
      }
    });
    // The same folds on another flap, here or in another model.
    A.forEach((a,i) => {
      if(a.known || a.move!=='fold') return;
      let free = 0;
      while(i+free < A.length && !A[i+free].known) free++;
      const matches = models.map((m,s) => ({ ...m, at:m.list.map((_,j) => (s || j>i) ? Math.min(free, longest(A, i, m.list, j)) : 0) }));
      const lengths = new Set(matches.flatMap(m => m.at).flatMap(n => Array.from({ length:n }, (_,k) => k+1)));
      lengths.forEach(n => {
        if(n < 3 || !whole(A, i, n)) return;
        const starts = [i], titles = [];
        matches.forEach((m,s) => {
          let next = s ? 0 : i+n, here = 0;
          m.at.forEach((v,j) => { if(v >= n && j >= next){ here++; next = j+n; if(!s) starts.push(j); } });
          if(s && here) titles.push(m.title);
        });
        const count = starts.length+titles.length;
        if(count > 1) found.push({ place:'flap', start:i, length:n, count, starts, titles, score:(count-1)*n });
      });
    });
    const taken = new Set(), out = [];
    found.sort((a,b) => b.score-a.score || b.length-a.length || a.start-b.start).forEach(f => {
      const covers = (f.starts||[f.start]).flatMap(s => Array.from({ length:f.length }, (_,k) => s+k));
      if(out.length >= most || covers.some(k => taken.has(k))) return;
      covers.forEach(k => taken.add(k));
      out.push({ place:f.place, start:f.start, length:f.length, count:f.count, titles:f.titles, before:clean(steps.slice(0,f.start)), steps:clean(steps.slice(f.start, f.start+f.length)) });
    });
    return out;
  }

  return { use, find, put, remove, clean, suggest, forReader, get entries(){ return entries; } };
})();
if(typeof module !== 'undefined') module.exports = FoldDictionary;
