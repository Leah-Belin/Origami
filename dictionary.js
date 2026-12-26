// The dictionary page: pick a pattern and watch it fold.
(function(){
  const $ = id => document.getElementById(id);
  let viewer = null, current = null, sure = false;

  function list(){
    $('entries').replaceChildren(...FoldDictionary.entries.map(entry => {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = entry.name; button.setAttribute('aria-pressed', entry===current);
      button.addEventListener('click', () => pick(entry));
      return button;
    }));
  }
  function pick(entry){
    current = entry; sure = false;
    $('name').textContent = entry.name; $('look').textContent = entry.look;
    $('where').textContent = entry.place==='sheet' ? 'Starts from the open sheet.' : entry.place==='flap' ? 'Works on any flap of this shape: left, right, bigger or smaller. Shown on one flap here.' : 'Works on the front of the model. Shown here on the base it belongs to.';
    $('removeBtn').hidden = entry.builtIn || !FoldStore.canSave; $('removeBtn').textContent = 'Remove from dictionary';
    const steps = [...entry.before, ...entry.steps], end = { done:`That’s the ${entry.name.toLowerCase()}.`, caption:'the finished pattern' };
    if(!viewer) viewer = showModel([], end);
    viewer.load(steps, end, entry.before.length);
    list();
  }
  $('removeBtn').addEventListener('click', async () => {
    if(!sure){ sure = true; $('removeBtn').textContent = `Really remove “${current.name}”?`; return; }
    const entry = current;
    try { await FoldStore.removePattern(entry); pick(FoldDictionary.entries[0]); }
    catch(error){ sure = false; $('removeBtn').textContent = 'Couldn’t remove it. Try again?'; }
  });
  pick(FoldDictionary.entries[0]);
  FoldStore.ready.then(list);
})();
