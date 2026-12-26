// Keeps patterns that people add to the fold dictionary, and the folds of
// models that were marked as right. They are stored with the page on claude.ai;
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
  async function saveModel(title, steps){
    await ready;
    if(!db) throw { code:'nowhere' };
    const folds = JSON.stringify(FoldDictionary.clean(steps));
    await db.doc(`models/${slug(title)||'model'}-${code(folds)}`).set({ title, folds, saved:new Date().toISOString() });
  }
  // The latest models that were marked as right.
  async function models(){
    await ready;
    if(!db) return [];
    const saved = await within(db.collection('models').orderBy('saved','desc').limit(40).get(), 10000);
    return saved.docs.flatMap(doc => { try { const d = doc.data(); return [{ title:String(d.title), steps:JSON.parse(d.folds) }]; } catch(error){ return []; } });
  }
  // What went wrong with the latest reading, so it can be looked into. Holds the
  // reason and the timing only, nothing from the sheet.
  async function report(trouble){
    if(db && canSave) await db.doc('trouble/latest').set({ ...trouble, when:new Date().toISOString() }).catch(() => {});
  }
  const why = error => error instanceof Error ? error.message : ({
    nowhere:'Saving only works when Fold Along is opened from Claude.', slow:'That’s taking too long. Try again in a moment.',
    invalid_argument:'Only the owner and editors of this page can add to it.', quota_exceeded:'The storage for this page is full.',
  })[error && error.code] || 'That couldn’t be saved. Try again in a moment.';

  return { ready, savePattern, removePattern, saveModel, models, report, why, get canSave(){ return canSave; }, get failed(){ return failed; } };
})();
