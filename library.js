// The library page: every model that was read from a sheet, by name.
(function(){
  const $ = id => document.getElementById(id);
  const OWN = [{ title:'Crane', count:31, href:'index.html' }, { title:'Lily', count:59, href:'lily.html' }]; // these have their own pages
  let viewer = null, current = null, sure = false, all = [], loaded = false, wanted = 0;
  const plain = text => String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');

  function list(){
    const words = plain($('search').value).split(/\s+/).filter(Boolean), found = [...all, ...OWN].filter(m => words.every(w => plain(m.title).includes(w)));
    $('entries').replaceChildren(...found.map(m => {
      const item = document.createElement(m.href ? 'a' : 'button'), small = document.createElement('small');
      small.textContent = `${m.count} steps${m.href || m.checked ? '' : m.end==='early' ? ' so far, not finished' : ', not checked yet'}`;
      item.append(m.title, small);
      if(m.href) item.href = m.href;
      else { item.type = 'button'; item.setAttribute('aria-pressed', !!current && m.id===current.id); item.addEventListener('click', () => pick(m)); }
      return item;
    }));
    if(loaded) $('state').textContent = !found.length ? 'No model by that name.' : all.length ? '' : 'No sheets have been read yet. The first one you read will show up here.';
  }
  async function pick(entry){
    const mine = ++wanted;
    $('state').textContent = `Opening ${entry.title}…`;
    try {
      const { steps, note } = await FoldStore.open(entry);
      if(mine!==wanted) return;
      const missing = steps.filter(s => s.move==='skip').length;
      current = entry; sure = false;
      $('name').textContent = entry.title;
      $('about').textContent = [entry.checked ? 'Checked against its sheet.' : entry.end==='early' ? 'Claude stopped before the end of this sheet. To finish it, choose its picture on the Your sheet page and press “Keep going”.' : 'Read by Claude, not checked by anyone yet. To check it, open its picture on the Your sheet page.',
        missing ? `${missing} of its steps ${missing===1 ? 'is a kind' : 'are kinds'} of fold the app can’t show yet.` : '', note].filter(Boolean).join(' ');
      $('removeBtn').hidden = !FoldStore.canSave; $('removeBtn').textContent = 'Remove from library';
      $('result').hidden = false;
      const end = { done:`You’ve folded ${entry.title}.`, caption:'the last step' };
      if(!viewer) viewer = showModel(steps, end); else viewer.load(steps, end);
      history.replaceState(null, '', '#m-'+entry.id);
      list();
    } catch(error){ console.error(error); if(mine===wanted) $('state').textContent = `${entry.title} couldn’t be opened. Try again in a moment.`; }
  }
  $('search').addEventListener('input', list);
  $('removeBtn').addEventListener('click', async () => {
    if(!sure){ sure = true; $('removeBtn').textContent = `Really remove “${current.title}”? Reading it again uses Claude.`; return; }
    try { await FoldStore.removeModel(current); current = null; $('result').hidden = true; history.replaceState(null, '', location.pathname); list(); }
    catch(error){ sure = false; $('removeBtn').textContent = 'Couldn’t remove it. Try again?'; }
  });
  const linked = () => all.find(m => '#m-'+m.id===location.hash);
  addEventListener('hashchange', () => { const m = linked(); if(m && m!==current) pick(m); });
  list();
  FoldStore.library().then(models => {
    all = models; loaded = true; list();
    if(!window.claude) $('state').replaceChildren('This copy of Fold Along can’t open the sheets you’ve read. ', FoldStore.homeLink(), '.');
    const m = linked(); if(m) pick(m);
  }).catch(() => { $('state').textContent = 'The library couldn’t be reached. Reload the page to try again.'; });
})();
