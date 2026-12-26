// The "Your sheet" page: takes the picture, asks Claude to read it, and shows
// the folds as they come in.
(function(){
  const $ = id => document.getElementById(id), SAVED = 'foldalong-sheet';
  let sheet = null, print = '', model = null, viewer = null, stopper = null, sample = null;

  const say = (text, bad=false) => { $('status').textContent = text; $('status').classList.toggle('bad', bad); };
  const off = (button, value) => button.setAttribute('aria-disabled', value);
  function buttons(){
    const busy = !!stopper;
    off($('readBtn'), busy || !sheet || !sample); off($('fixBtn'), busy || !sheet || !sample);
    $('stopBtn').hidden = !busy;
    $('file').disabled = busy;
    $('readBtn').textContent = model ? 'Read it again' : 'Read this sheet';
  }

  // ---- Claude is only there when the page is opened inside Claude ----
  function noClaude(){
    if(window.claude) return say('Claude isn’t available right now, so new sheets can’t be read. Reload the page to try again.', true);
    say('This copy of Fold Along can’t read sheets or open your library. ', true);
    $('status').append(FoldStore.homeLink(), '.');
  }
  const ready = (async () => {
    const found = window.claude && window.claude.use ? await window.claude.use('sample').catch(() => null) : null;
    const limits = found ? await found.limits().catch(() => null) : null;
    if(limits && limits.images) sample = found;
    else noClaude();
    buttons();
  })();

  // ---- Folds that are right can teach the dictionary ----
  const node = (tag, text, more={}) => Object.assign(document.createElement(tag), { textContent:text||'' }, more);
  function askRight(){
    $('approve').hidden = !FoldStore.canSave || !model || !!model.problem || !model.steps.length;
    $('fixBtn').textContent = model && model.unfinished ? 'Keep going' : 'Check and fix';
    $('modelName').value = (model && model.title) || '';
    $('rightBtn').hidden = $('nameLabel').hidden = false; $('rightBtn').textContent = model && model.checked ? 'Save again' : model && model.unfinished ? 'It’s all here, and it’s right' : 'This is right'; $('rightNote').hidden = true; $('found').replaceChildren();
  }
  const rightNote = (text, bad=false) => { $('rightNote').textContent = text; $('rightNote').hidden = false; $('rightNote').classList.toggle('bad', bad); };
  $('rightBtn').addEventListener('click', async () => {
    if(!model || stopper || $('rightBtn').getAttribute('aria-disabled')==='true') return;
    const mine = model;
    off($('rightBtn'), true); rightNote('Looking for folds that repeat…');
    try {
      const others = await FoldStore.models();
      const title = $('modelName').value.trim() || mine.title || 'Untitled';
      await FoldStore.keep({ ...mine, title, lines:mine.list, print, checked:true });
      if(model!==mine) return;
      mine.title = title; mine.checked = mine.saved = true; mine.unfinished = false; if(mine.end==='early') mine.end = 'last'; $('fixBtn').textContent = 'Check and fix'; $('title').textContent = title; save();
      const found = FoldDictionary.suggest(mine.steps, others);
      $('rightBtn').hidden = $('nameLabel').hidden = true;
      rightNote(`“${title}” is in the library for good. ${found.length ? 'These folds look worth a name:' : 'There’s nothing new for the dictionary in this one.'}`);
      $('found').replaceChildren(...found.map(card));
    } catch(error){ console.error(error); if(model===mine) rightNote(FoldStore.why(error), true); }
    finally { off($('rightBtn'), false); }
  });
  let cards = 0;
  function card(run){
    const box = node('div', '', { className:'found' }), about = node('p'), n = ++cards;
    const where = run.titles.length ? ` and in ${run.titles.map(t => `“${t}”`).join(', ')}` : '', here = run.count-run.titles.length;
    about.append(node('b', `Steps ${run.start+1} to ${run.start+run.length}`), run.place==='sheet' ? `: the same beginning as ${run.titles.map(t => `“${t}”`).join(', ')}.` : ` ${here > 1 ? `happen ${here} times here` : 'are here'}${where}.`, ` ${run.steps.map(s => s.label).join(', ')}.`);
    const name = node('input', '', { id:`foundName${n}`, maxLength:40, autocomplete:'off' }), look = node('input', '', { id:`foundLook${n}`, maxLength:300, autocomplete:'off' });
    const nameLabel = node('label', 'Name'), lookLabel = node('label', 'How to spot it on a sheet (optional)'), row = node('div', '', { className:'controls' }), result = node('p', '', { hidden:true });
    nameLabel.append(name); lookLabel.append(look); result.setAttribute('role','status');
    const watch = node('button', 'Show me', { type:'button' }), add = node('button', 'Add to dictionary', { type:'button', className:'primary' });
    watch.addEventListener('click', () => { viewer.jump(run.start); $('stage').scrollIntoView({ block:'center', behavior:'smooth' }); });
    add.addEventListener('click', async () => {
      if(add.getAttribute('aria-disabled')==='true') return;
      const tell = (text, bad) => { result.textContent = text; result.hidden = false; result.classList.toggle('bad', !!bad); };
      if(!name.value.trim()){ tell('Give it a name first.', true); name.focus(); return; }
      off(add, true); tell('Saving…');
      try {
        const added = await FoldStore.savePattern({ name:name.value, look:look.value.trim() || `${run.steps.map(s => s.label).join(', ')}. It starts like this: ${run.steps[0].text}`, place:run.place, before:run.before, steps:run.steps });
        nameLabel.remove(); lookLabel.remove(); add.remove();
        tell(`Added as “${added.name}”. Claude can use it from the next sheet on.`);
      } catch(error){ console.error(error); tell(FoldStore.why(error), true); off(add, false); }
    });
    row.append(add, watch); box.append(about, nameLabel, lookLabel, row, result);
    return box;
  }

  // ---- The picture ----
  async function choose(file){
    if(!file || stopper) return;
    try {
      const picture = await createImageBitmap(file), scale = Math.min(1, 1600/Math.max(picture.width, picture.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(picture.width*scale); canvas.height = Math.round(picture.height*scale);
      const pen = canvas.getContext('2d');
      pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
      sheet = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.92));
      print = FoldStore.printOf(canvas);
      showSheet(canvas.toDataURL('image/jpeg', 0.7));
      if(!sample) say('Getting Claude ready…');
      model = null; $('result').hidden = true; $('title').textContent = 'Fold your own sheet';
      await ready;
      say('Looking in your library…');
      const mine = sheet, known = await FoldStore.library().then(all => all.find(m => FoldStore.sameSheet(m.print, print))).catch(() => null);
      if(sheet!==mine) return;
      if(known) try { await openSaved(known, mine); buttons(); return; } catch(error){ console.error(error); }
      if(sample) say('This one is new. Reading it can take several minutes, and uses your Claude account.');
      else noClaude();
    } catch(error){ say('That file couldn’t be opened as a picture. Try a PNG or JPG.', true); }
    buttons();
  }
  function showSheet(address){ $('preview').src = address; $('preview').hidden = false; $('dropText').hidden = true; }
  $('file').addEventListener('change', e => { choose(e.target.files[0]); e.target.value = ''; });
  ['dragenter','dragover'].forEach(n => $('drop').addEventListener(n, e => { e.preventDefault(); $('drop').classList.add('over'); }));
  ['dragleave','drop'].forEach(n => $('drop').addEventListener(n, e => { e.preventDefault(); $('drop').classList.remove('over'); }));
  $('drop').addEventListener('drop', e => choose(e.dataTransfer.files[0]));
  document.addEventListener('paste', e => { const file = [...(e.clipboardData ? e.clipboardData.files : [])][0]; if(file) choose(file); });

  // ---- The folds ----
  function show(steps, title){
    $('result').hidden = false;
    const end = { done:title ? `That’s the end of ${title}.` : 'That’s the last step.', caption:'end of the folds so far' };
    if(!viewer) viewer = showModel(steps, end); else viewer.load(steps, end);
  }
  function finish(result, how=''){
    model = result;
    $('title').textContent = result.title || 'Your sheet';
    show(result.steps, result.title);
    result.unfinished = result.end==='early' && !result.problem;
    const missing = result.steps.filter(s => s.move==='skip').length, parts = how ? [how] : [result.unfinished && !result.problem ? `Found ${result.steps.length} steps so far, but this isn’t the whole sheet yet. Press “Keep going” below to carry on.` : `Found ${result.steps.length} steps.`];
    const used = new Map();
    result.list.slice(0, result.lines).forEach(line => { const entry = line && line.name && FoldDictionary.find(line.name); if(entry) used.set(entry.name, (used.get(entry.name)||0)+(entry.place==='flap' && Array.isArray(line.places) ? line.places.length : 1)); });
    if(used.size) parts.push(`From the dictionary: ${[...used].map(([name,n]) => n > 1 ? `${name} (${n} times)` : name).join(', ')}.`);
    if(missing) parts.push(`${missing} of them ${missing===1 ? 'is a kind' : 'are kinds'} of fold the app can’t show yet.`);
    if(result.end==='blocked') parts.push('The rest of the sheet depends on a fold the app can’t show yet, so it stops there.');
    if(result.problem) parts.push(`It got stuck after step ${result.steps.length}. “Check and fix” below may get further.`);
    if(result.note) parts.push(result.note);
    say(parts.join(' '), !!result.problem);
    askRight();
    save(); keep(result);
  }
  // Every complete reading goes in the library by itself, so it is never paid
  // for twice. It is marked as not checked until somebody says it's right.
  async function keep(result){
    if(result.problem || result.saved) return;
    await FoldStore.ready;
    if(!FoldStore.canSave) return;
    try {
      const { kept } = await FoldStore.keep({ ...result, lines:result.list, print, checked:false });
      if(model!==result) return;
      if(kept){ result.saved = true; save(); }
      if(!stopper) $('status').append(kept ? (result.unfinished ? ' What it has so far is kept in your library.' : ' It’s kept in your library.') : ' Your library still has the fuller or checked version of this sheet.');
    } catch(error){ console.error(error); if(model===result && !stopper) $('status').append(` It couldn’t be added to the library: ${FoldStore.why(error)}`); }
  }
  // Opens a sheet that was read before. Costs nothing.
  async function openSaved(entry, mine){
    const { steps, lines, note } = await FoldStore.open(entry);
    if(sheet!==mine) return;
    finish({ title:entry.title, note, list:lines, lines:lines.length, steps, problem:null, saved:true, checked:!!entry.checked, end:entry.end },
      entry.end==='early' ? `This sheet was started but not finished: it has ${steps.length} steps so far. Press “Keep going” below and Claude will carry on from there.`
        : `You already have this sheet, so it opened from your library without using Claude. It has ${steps.length} steps.`);
  }
  const save = () => { try { localStorage.setItem(SAVED, JSON.stringify({ title:model.title, note:model.note, list:model.list, end:model.end, checked:!!model.checked, saved:!!model.saved, seconds:model.seconds||0, tries:model.tries||0, picture:$('preview').src })); } catch(error){} };

  const TROUBLE = {
    not_granted:'Claude wasn’t allowed to read the sheet. Reload the page to be asked again.', sampling_disabled:'Claude isn’t available for this account.',
    rate_limited:'Claude is busy or you’ve reached a usage limit. Try again later.', session_expired:'Please sign in to Claude again.',
    image_rejected:'Claude couldn’t open that picture. Try a PNG or JPG.', refused:'Claude declined to read this picture.',
    nothing_read:'Claude couldn’t find folds in this picture. A larger, sharper picture may help.',
  };
  // Every message says why, so a problem can be tracked down.
  function trouble(error, time, any){
    const code = (error && error.code) || (error && error.message) || 'unknown';
    if(error && TROUBLE[error.code]) return TROUBLE[error.code];
    return `${any ? 'Claude was cut off.' : error && error.code==='upstream_error' ? 'Claude was cut off before it could test any folds. Please try again.' : 'Claude couldn’t read the sheet.'} (Reason: ${code}, after ${time}.)`;
  }
  async function read(earlier){
    if(stopper || !sheet || !sample) return;
    stopper = new AbortController(); buttons();
    const began = Date.now();
    let tries = 0, latest = null;
    const clock = setInterval(tell, 1000);
    const clockText = () => { const s = Math.floor((Date.now()-began)/1000); return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`; };
    const report = error => FoldStore.report({ code:String((error && error.code)||'page_error'), message:String((error && error.message)||'').slice(0,500), time:clockText(), tries, lines:latest ? latest.lines : 0, correcting:!!earlier });
    function tell(){
      const time = clockText();
      say(!tries ? `Claude is studying the sheet… ${time}` : `Try ${tries}: ${latest.lines} of ${latest.list.length} steps fold. Claude is checking them against the sheet… ${time}`);
    }
    tell(); $('approve').hidden = true;
    try {
      await FoldStore.ready;
      const result = await SheetReader.read(sample, { sheet, earlier, signal:stopper.signal, onTry:attempt => { tries++; latest = attempt; show(attempt.steps, ''); tell(); } });
      clearInterval(clock); finish({ ...result, end:result.failure ? 'early' : result.end, seconds:Math.round((Date.now()-began)/1000), tries });
      if(result.failure && result.failure.code!=='cancelled'){ say(`${$('status').textContent} ${trouble(result.failure, clockText(), true)}`, true); report(result.failure); }
      $('note').value = '';
    } catch(error){
      clearInterval(clock);
      if(model){ show(model.steps, model.title); askRight(); }
      if(error && error.code==='cancelled') say('Stopped.');
      else { say(trouble(error, clockText(), false), true); report(error); console.error(error); }
    }
    stopper = null; buttons();
  }
  $('readBtn').addEventListener('click', () => read());
  $('stopBtn').addEventListener('click', () => { if(stopper) stopper.abort(); });
  $('fixBtn').addEventListener('click', async () => {
    if(!model || stopper) return;
    const pictures = await new Promise(done => viewer.pictures().toBlob(done, 'image/png'));
    read({ list:model.list, pictures, note:$('note').value, unfinished:model.unfinished });
    $('status').scrollIntoView({ block:'center', behavior:'smooth' });
  });

  // ---- Pick up where you left off ----
  (async () => {
    try {
      const old = JSON.parse(localStorage.getItem(SAVED));
      if(!old || !Array.isArray(old.list) || !String(old.picture).startsWith('data:image/')) return;
      await FoldStore.ready; // the list may use patterns that were added
      if(sheet || stopper) return;
      const again = SheetReader.test(old.list);
      if(!again.steps.length) return;
      showSheet(old.picture);
      await $('preview').decode().catch(() => {});
      print = FoldStore.printOf($('preview'));
      const bits = atob(old.picture.split(',')[1]);
      sheet = new Blob([Uint8Array.from(bits, c => c.charCodeAt(0))], { type:'image/jpeg' });
      finish({ title:String(old.title||''), note:String(old.note||''), list:old.list, end:old.end || (old.checked ? 'last' : 'early'), checked:!!old.checked, saved:!!old.saved, seconds:+old.seconds||0, tries:+old.tries||0, lines:again.lines, steps:again.steps, problem:again.problem });
      buttons();
    } catch(error){}
  })();
  buttons();
})();
