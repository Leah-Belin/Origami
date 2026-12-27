// Keeps patterns that people add to the fold dictionary, and the library of
// models that were read from sheets. They are stored with the page on claude.ai;
// anywhere else there is only the dictionary the app comes with.
const FoldStore = (() => {
  let db = null, canSave = false, failed = false;
  const within = (promise, ms) => Promise.race([promise, new Promise((_,no) => setTimeout(() => no({ code:'slow' }), ms))]);
  const capability = name => window.claude && window.claude.use ? within(window.claude.use(name), 10000).catch(() => null) : Promise.resolve(null);
  // The same name or the same folds always give the same place to store them.
  function code(text){ let h = 5381; for(const c of text) h = (h*33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); }
  const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60);

  const ready = (async () => {
    const [store, user] = await Promise.all([capability('db'), capability('user')]);
    if(!store) return;
    db = store;
    // Only the owner and editors may add. The store refuses everyone else.
    canSave = !user || (await within(user.canEdit(), 10000).catch(() => null)) !== false;
    try {
      const saved = await within(db.collection('patterns').get(), 10000);
      saved.docs.forEach(doc => {
        try { const d = doc.data(); FoldDictionary.put({ name:d.name, look:d.look, place:d.place, before:JSON.parse(d.before), steps:JSON.parse(d.steps) }, { id:doc.id }); }
        catch(error){ console.warn('Skipped a saved pattern:', error.message); }
      });
    } catch(error){ console.warn('Saved patterns could not be loaded', error); failed = true; }
  })();

  async function savePattern(entry){
    await ready;
    if(!db) throw { code:'nowhere' };
    const added = FoldDictionary.put(entry); // checks the name and folds it once
    try {
      const id = `${slug(added.name)||'pattern'}-${code(added.name.toLowerCase())}`;
      await db.doc('patterns/'+id).set({ name:added.name, look:added.look, place:added.place, before:JSON.stringify(added.before), steps:JSON.stringify(added.steps), saved:new Date().toISOString() });
      added.id = id;
      return added;
    } catch(error){ FoldDictionary.remove(added.name); throw error; }
  }
  async function removePattern(entry){
    await db.doc('patterns/'+entry.id).delete();
    FoldDictionary.remove(entry.name);
  }

  // ---- The library: models that were read, kept for good ----
  // `models/<id>` is the short entry for the list: title, number of steps, what
  // its sheet looks like (`print`) and whether a person has checked it.
  // `folds/<id>` holds the folds. They are written out in full, so a change to
  // the dictionary never changes a saved model.
  let list = null;
  function library(){
    return list = list || (async () => {
      await ready;
      if(!db) return [];
      const saved = await within(db.collection('models').orderBy('saved','desc').limit(1000).get(), 10000);
      return saved.docs.map(doc => { const d = doc.data(); return { ...d, id:doc.id, end:d.end || (d.checked ? 'last' : 'early') }; }).filter(m => m.title && (m.checked || canSave));
    })().catch(error => { list = null; throw error; });
  }
  async function open(entry){
    const saved = await within(db.doc('folds/'+entry.id).get(), 10000), d = saved.exists ? saved.data() : entry; // the first entries kept their folds inside
    const kept = FoldDictionary.clean(JSON.parse(d.folds)), steps = Folder.withAir(kept);
    // A note about a step the app couldn't show then is out of date once it can.
    const note = String(d.note||''), now = steps===kept ? note : note.split(/(?<=[.!?])\s+/).filter(s => !/\b(skip|can.?t show|inflat|blow)/i.test(s)).join(' ');
    return { steps, lines:d.lines ? JSON.parse(d.lines) : [], note:now };
  }
  // Keeps a model. The same sheet replaces its earlier reading, except that a
  // reading nobody checked never replaces one that somebody did.
  async function keep({ id:known, title, steps, lines=[], note='', print='', checked=false, seconds=0, tries=0, end='early' }){
    await ready;
    if(!db) throw { code:'nowhere' };
    if(!canSave) throw { code:'invalid_argument' };
    const all = await library(), folds = JSON.stringify(FoldDictionary.clean(steps)), same = code(folds);
    const old = known && all.find(m => m.id===known) || all.find(m => sameSheet(m.print, print)) || all.find(m => m.same===same);
    title = String(title||'').trim().slice(0,60) || 'Untitled';
    if(checked) end = end==='blocked' ? end : 'last';
    // A reading that stopped early is kept too, so nothing is lost, but it never replaces a fuller one.
    const worse = old && !checked && (old.checked || end==='early' && (old.end!=='early' || steps.length < old.count));
    if(old && !checked && (worse || old.same===same && old.end===end)) return { entry:old, kept:old.same===same };
    const id = old ? old.id : `${slug(title)||'model'}-${code(folds+print)}`, saved = new Date().toISOString();
    const entry = { title, count:steps.length, same, print, checked, end, saved, missing:steps.filter(s => s.move==='skip').length, seconds:seconds || (old && old.seconds) || 0, tries:tries || (old && old.tries) || 0,
      look:old ? old.look||0 : all.length, pic:old && old.same===same && old.pic || '' };
    await db.doc('folds/'+id).set({ title, folds, lines:JSON.stringify(lines), note, checked, saved });
    await db.doc('models/'+id).set(entry);
    if(old) all.splice(all.indexOf(old),1);
    all.unshift({ ...entry, id });
    return { entry:all[0], kept:true };
  }
  // Changes what the wall shows for a model: its name or its picture.
  async function change(entry, what){
    const all = await library(), { id, ...now } = entry, next = { ...now, ...what };
    Object.assign(entry, what); // a visitor sees the change too, but only for now
    const mine = all.find(m => m.id===id); if(mine) Object.assign(mine, what);
    if(!db || !canSave) return;
    await db.doc('models/'+id).set(next);
    if(what.title){ const saved = await within(db.doc('folds/'+id).get(), 10000); if(saved.exists) await db.doc('folds/'+id).set({ ...saved.data(), title:what.title }); }
  }
  async function removeModel(entry){
    await db.doc('models/'+entry.id).delete();
    await db.doc('folds/'+entry.id).delete();
    const all = await library();
    all.splice(all.findIndex(m => m.id===entry.id),1);
  }
  // The latest checked models, to compare a new one with.
  async function models(){
    await ready;
    if(!db) return [];
    const saved = await within(db.collection('folds').where('checked','==',true).orderBy('saved','desc').limit(40).get(), 10000);
    return saved.docs.flatMap(doc => { try { const d = doc.data(); return [{ title:String(d.title), steps:JSON.parse(d.folds) }]; } catch(error){ return []; } });
  }

  // ---- Knowing a sheet again ----
  // A tiny, blurred copy: 24 by 24 shades of gray, and the shape of the page.
  // Enough to recognize the same picture, far too little to read it.
  const SIDE = 24, FINE = 10;
  function printOf(picture){
    const small = document.createElement('canvas'), n = SIDE*FINE;
    small.width = small.height = n;
    const pen = small.getContext('2d', { willReadFrequently:true });
    pen.imageSmoothingQuality = 'high';
    pen.fillStyle = '#fff'; pen.fillRect(0, 0, n, n); pen.drawImage(picture, 0, 0, n, n);
    const px = pen.getImageData(0, 0, n, n).data, sums = new Array(SIDE*SIDE).fill(0);
    for(let y=0; y<n; y++) for(let x=0; x<n; x++){ const i = 4*(y*n+x); sums[Math.floor(y/FINE)*SIDE+Math.floor(x/FINE)] += px[i]*0.3+px[i+1]*0.59+px[i+2]*0.11; }
    const wide = (picture.naturalWidth||picture.width)/(picture.naturalHeight||picture.height);
    return wide.toFixed(3)+':'+sums.map(v => Math.min(255, Math.round(v/FINE/FINE)).toString(16).padStart(2,'0')).join('');
  }
  function sameSheet(a, b){
    if(!a || !b) return false;
    const [wa,pa] = a.split(':'), [wb,pb] = b.split(':');
    if(Math.abs(Math.log(wa/wb)) > 0.03 || !pa || pa.length!==pb.length) return false;
    return likeness(pa, pb) > 0.93; // resaved copies score over 0.99, different sheets under 0.75
  }
  function likeness(a, b){
    const read = s => s.match(/../g).map(h => parseInt(h,16)), A = read(a), B = read(b), mean = v => v.reduce((x,y) => x+y)/v.length, ma = mean(A), mb = mean(B);
    let ab = 0, aa = 0, bb = 0;
    A.forEach((v,i) => { ab += (v-ma)*(B[i]-mb); aa += (v-ma)**2; bb += (B[i]-mb)**2; });
    return aa && bb ? ab/Math.sqrt(aa*bb) : 0;
  }
  // What went wrong with the latest reading, so it can be looked into. Holds the
  // reason and the timing only, nothing from the sheet.
  async function report(trouble){
    if(db && canSave) await db.doc('trouble/latest').set({ ...trouble, when:new Date().toISOString() }).catch(() => {});
  }
  // The copy on GitHub can't reach Claude or the library. This leads to the one that can.
  const HOME = 'https://claude.ai/artifact/1XhqgjMgs6dBcUhFzwfYnD';
  const homeLink = () => Object.assign(document.createElement('a'), { href:HOME, textContent:'Open Fold Along in Claude' });
  const why = error => error instanceof Error ? error.message : ({
    nowhere:'Saving only works when Fold Along is opened from Claude.', slow:'That’s taking too long. Try again in a moment.',
    invalid_argument:'Only the owner and editors of this page can add to it.', quota_exceeded:'The storage for this page is full.',
  })[error && error.code] || 'That couldn’t be saved. Try again in a moment.';

  return { ready, savePattern, removePattern, library, open, keep, change, removeModel, models, printOf, sameSheet, likeness, report, homeLink, why, get canSave(){ return canSave; }, get failed(){ return failed; } };
})();
