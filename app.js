// The app: the wall of models, the folding screen, and adding a sheet.
{
const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const make = (tag, text='', more={}) => Object.assign(document.createElement(tag), { textContent:text }, more);
const wait = ms => new Promise(done => setTimeout(done, ms));
const plain = text => String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
let hush;
function say(text){ $('say').textContent = text; $('say').hidden = false; clearTimeout(hush); hush = setTimeout(() => { $('say').hidden = true; }, 5000); }

// ---- Colors ----
const PAPERS = [['Red','#C1442D'],['Orange','#D97A34'],['Yellow','#D9B23C'],['Green','#4C8C6B'],['Blue','#3B6FA0'],['Purple','#7A5A9E'],['Pink','#C97B94'],['Black','#2B2E33']];
// The table and the paper each new model gets, in turn.
const LOOKS = [['#a9d5f2','#C1442D'],['#d6c6f7','#3B6FA0'],['#ffc49c','#7A5A9E'],['#f7b9cb','#4C8C6B'],['#c6e28f','#D97A34'],['#9fe0dc','#C97B94']];

// ---- What this browser remembers: how far you got, and the paper you chose ----
const NOTES = 'foldalong-progress';
let notes = {};
try { notes = JSON.parse(localStorage.getItem(NOTES)) || {}; } catch(error){}
function remember(key, what){ notes[key] = { ...notes[key], ...what }; try { localStorage.setItem(NOTES, JSON.stringify(notes)); } catch(error){} }

// ---- Models ----
const OWN = [
  { key:'crane', title:'Crane', field:'#f7c93b', color:'#3B6FA0', pic:'crane.png', done:'You folded a crane!', load:() => ({ paper:folded(), plan:folded().load(CRANE) }) },
  { key:'lily', title:'Lily', field:'#bfe3d0', color:'#C97B94', pic:'lily.png', done:'You folded a lily!', load:() => ({ paper:lily(), plan:lily().plan }) },
];
const stage = Stage($('stage')), papers = {};
const folded = () => papers.folded = papers.folded || Paper(stage), lily = () => papers.lily = papers.lily || Lily(stage);
let saved = [], loaded = false, broken = false;
function fromLibrary(entry){
  const [field, color] = LOOKS[(entry.look||0)%LOOKS.length];
  return { key:'m-'+entry.id, entry, title:entry.title, field, color, get pic(){ return entry.pic; }, done:`You folded the ${entry.title}!`,
    async load(){ const got = await FoldStore.open(entry); Object.assign(this, { lines:got.lines, note:got.note, steps:got.steps }); return { paper:folded(), plan:folded().load(got.steps) }; } };
}
const fromPattern = (pattern, i) => ({ key:'fold', pattern, title:pattern.name, field:LOOKS[i%LOOKS.length][0], color:LOOKS[i%LOOKS.length][1], from:'folds', done:`That’s the ${pattern.name.toLowerCase()}.`, hint:pattern.look,
  load:() => ({ paper:folded(), plan:folded().load([...pattern.before, ...pattern.steps], pattern.before.length) }) });

// ---- Getting around ----
const VIEWS = ['home','fold','sheet','folds'];
const view = name => { VIEWS.forEach(v => { $(v).hidden = v!==name; }); closePops(); scrollTo(0, 0); };
let next = null; // what to open, when the address alone doesn't say
function visit(where, model){ next = model || null; if(location.hash.slice(1)===where) route(); else location.hash = where; }
function route(){
  const where = location.hash.slice(1), model = next; next = null;
  settle(); run++; now = null;
  if(model){ open(model); return; }
  if(where==='add'){ view('sheet'); askForSheet(); return; }
  if(where==='folds'){ known(); return; }
  const own = OWN.find(m => m.key===where), entry = saved.find(m => 'm-'+m.id===where);
  if(own || entry){ open(own || fromLibrary(entry)); return; }
  if(/^m-/.test(where) && !loaded && !broken){ view('home'); wall(); return; } // opens once the library is here
  if(where) history.replaceState(null, '', location.pathname+location.search);
  view('home'); wall(); pictures();
}
addEventListener('hashchange', route);

// ---- The wall ----
function wall(){
  const words = plain($('search').value).split(/\s+/).filter(Boolean), all = [...saved.map(fromLibrary), ...OWN];
  $('search').hidden = all.length < 9;
  const found = all.filter(m => words.every(w => plain(m.title).includes(w)));
  $('wall').replaceChildren(...found.map(tile), addTile());
  const text = broken ? 'Your own models couldn’t be reached. Reload the page to try again.' : !loaded && window.claude ? 'Getting your models…' : words.length && !found.length ? 'No model by that name.' : '';
  $('wallNote').textContent = text; $('wallNote').hidden = !text;
}
function tile(model){
  const button = make('button', '', { className:'tile', type:'button' }), words = make('span'), note = notes[model.key] || {}, entry = model.entry;
  button.style.background = model.field; button.dataset.key = model.key;
  if(model.pic) button.append(make('img', '', { src:model.pic, alt:'' }));
  else button.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 200 160" aria-hidden="true"><path fill="${model.color}" d="M100 25l55 55-55 55-55-55z"/><path fill="#f2eee3" d="M100 25l55 55h-110z"/></svg>`);
  words.append(make('b', model.title));
  if(note.at){
    const bar = make('span', '', { className:'left' }), done = make('i');
    done.style.width = Math.round(note.at/note.count*100)+'%'; bar.append(done);
    words.append(`Carry on from step ${note.at+1}`, bar);
  } else if(entry && entry.end==='early') words.append(`${entry.count} steps so far`);
  else if(note.finished) words.append('You’ve folded this one');
  button.append(words);
  button.addEventListener('click', () => visit(model.key));
  return button;
}
function addTile(){
  const button = make('button', '', { className:'tile add', type:'button' });
  button.innerHTML = '<svg viewBox="0 0 200 160" aria-hidden="true"><path fill="#fff" d="M45 10h85l25 25v115H45z"/><path fill="#c9cde6" d="M130 10v25h25z"/><path d="M100 55v50M75 80h50" stroke="#e0452c" stroke-width="11" stroke-linecap="round"/></svg>';
  const words = make('span'); words.append(make('b', reading ? 'Reading your sheet…' : 'Add a sheet')); button.append(words);
  button.addEventListener('click', () => visit('add'));
  return button;
}
$('search').addEventListener('input', wall);
// Draws the finished model for any tile that has no picture yet, while the wall is open.
let drawing = false;
async function pictures(){
  if(drawing) return;
  drawing = true;
  const mine = run;
  try {
    await wait(600);
    for(const entry of saved.filter(m => !m.pic)){
      if(mine!==run) break;
      try {
        const { steps } = await FoldStore.open(entry);
        if(mine!==run) break;
        const paper = folded(), plan = paper.load(steps);
        await paper.hurry();
        if(mine!==run || !plan.length) break;
        await photograph(fromLibrary(entry), paper, plan);
        wall();
      } catch(error){ console.warn('No picture for', entry.id, error); }
    }
  } finally { drawing = false; }
  if(mine!==run && !$('home').hidden) pictures();
}
async function photograph(model, paper, plan){
  stage.lay(paper.root); stage.color(model.color); paper.draw(plan.length-1, 1);
  const pic = stage.picture();
  if(pic) await FoldStore.change(model.entry, { pic }).catch(error => console.warn(error));
}

// ---- The folding screen ----
// `now` is what is on the table: the model, its steps, and where you are.
let now = null, run = 0; // a new `run` stops whatever was moving
async function open(model){
  const mine = ++run;
  view('fold'); $('fold').style.setProperty('--field', model.field);
  $('leaveName').textContent = model.from==='folds' ? 'All folds' : 'All models';
  $('stage').style.visibility = 'hidden'; $('words').textContent = `Unfolding ${model.title}…`; $('count').textContent = '';
  ['go','ask','off','aside'].forEach(id => { $(id).hidden = id!=='go'; }); ['back','again','next','play','slide'].forEach(id => { $(id).disabled = true; });
  tools(model);
  let got;
  try { got = await model.load(); }
  catch(error){ console.error(error); if(mine===run){ say(`${model.title} couldn’t be opened. Try again in a moment.`); visit(''); } return; }
  if(mine!==run) return;
  now = { model, ...got, at:0, value:0, playing:false, asking:!!model.check, sorry:false };
  stage.lay(now.paper.root); stage.straighten(); paint((notes[model.key]||{}).paper || model.color);
  $('slide').max = now.plan.length; $('stage').style.visibility = ''; ['again','next','play','slide'].forEach(id => { $(id).disabled = false; });
  window.__now = now;
  if(!now.plan.length){ say('There are no folds in this one yet.'); visit(''); return; }
  if(model.check) playAll(.5); else step(Math.min((notes[model.key]||{}).at||0, now.plan.length));
}
// Remembers where you were, on the way out.
function settle(){
  if(!now || now.model.check || now.model.pattern || !now.plan.length) return;
  const { model, at, plan } = now, end = at>=plan.length;
  remember(model.key, { at:end ? 0 : at, count:plan.length, ...(end ? { finished:true } : {}) });
}
addEventListener('pagehide', settle);

function draw(value){ // 3.5 is halfway through the fourth fold
  now.value = value;
  const n = Math.min(now.plan.length-1, Math.floor(value));
  now.paper.draw(n, Math.min(1, value-n)); $('slide').value = value;
}
function words(){
  const { plan, at, model } = now, end = at>=plan.length, step = plan[at];
  $('words').textContent = end ? (model.check || model.entry && model.entry.end==='early' ? 'That’s the last fold it found.' : model.done) : step.text;
  $('count').textContent = end ? 'Finished' : `${at+1} of ${plan.length}`;
  $('slide').setAttribute('aria-valuetext', $('count').textContent);
  const aside = !end && step.move==='skip' ? 'The app can’t show this fold yet, so the paper stays as it was.' : model.check && model.note ? model.note : model.pattern && !at ? model.hint : '';
  $('aside').textContent = aside; $('aside').hidden = !aside;
  $('back').disabled = !at; $('next').textContent = end ? (model.from==='folds' ? 'All folds' : 'All models') : at===plan.length-1 ? 'Finish' : 'Next';
  $('play').textContent = now.playing ? '❚❚ Pause' : '▶ Play all';
  // A model nobody has checked asks once you've seen it to the end.
  const ask = model.check || end && model.entry && !model.entry.checked && FoldStore.canSave;
  $('off').hidden = !now.sorry; $('ask').hidden = !ask || now.sorry; $('go').hidden = !!ask || now.sorry;
  if(ask) question();
}
async function ready(n, mine){
  if(!now.paper.ready(n)){ $('count').textContent = 'One moment'; await now.paper.hurry(); }
  return mine===run;
}
function move(from, to, length, mine){
  return new Promise(done => {
    const began = performance.now();
    (function frame(){
      if(mine!==run) return done(false);
      const t = calm ? 1 : Math.min(1, (performance.now()-began)/length);
      draw(from+(to-from)*(t<.5 ? 2*t*t : 1-Math.pow(-2*t+2,2)/2));
      if(t<1) requestAnimationFrame(frame); else done(true);
    })();
  });
}
// Arriving at a step shows its words, waits a moment, then folds it.
async function step(n){
  const mine = ++run, { plan } = now;
  now.playing = false; now.at = Math.max(0, Math.min(plan.length, n)); words();
  if(!await ready(Math.min(now.at, plan.length-1), mine)) return;
  words(); draw(now.at);
  if(now.at>=plan.length){ finished(); return; }
  await wait(calm ? 0 : 450);
  if(mine===run) move(now.at, now.at+1, plan[now.at].length, mine);
}
// Goes through every fold from here, or from the start once it's finished.
async function playAll(pace=1){
  const mine = ++run, { plan } = now;
  if(now.value>=plan.length) now.value = 0;
  now.playing = true;
  for(let n=Math.floor(now.value); n<plan.length; n++){
    now.at = n; words();
    if(!await ready(n, mine)) return;
    words();
    if(now.value<=n){ draw(n); await wait(calm ? 500 : 400*pace); if(mine!==run) return; }
    if(!await move(now.value, n+1, plan[n].length*.85*pace*(n+1-now.value), mine)) return;
    await wait(200*pace); if(mine!==run) return;
  }
  now.playing = false; now.at = plan.length; words(); finished();
}
function finished(){ if(now.model.entry && !now.model.entry.pic) photograph(now.model, now.paper, now.plan).then(() => { if(now){ paint((notes[now.model.key]||{}).paper || now.model.color); draw(now.value); } }); }
$('next').addEventListener('click', () => { if(!now) return; if(now.at>=now.plan.length) leave(); else step(now.at+1); });
$('back').addEventListener('click', () => { if(now) step(now.at-1); });
$('again').addEventListener('click', () => { if(now) step(now.at>=now.plan.length ? now.at-1 : now.at); });
$('play').addEventListener('click', () => { if(!now) return; if(now.playing){ run++; now.playing = false; words(); } else playAll(); });
$('slide').addEventListener('input', async e => {
  if(!now) return;
  const mine = ++run, value = +e.target.value, { plan } = now;
  now.playing = false; now.at = Math.min(plan.length, Math.floor(value)); words();
  if(!await ready(Math.min(plan.length-1, now.at), mine)) return;
  draw(value); words(); if(now.at>=plan.length) finished();
});
const leave = () => visit(now && now.model.from || '');
$('leave').addEventListener('click', leave);

// ---- The buttons over the table ----
const POPS = [['paperBtn','swatches'],['moreBtn','morePop']];
function closePops(but){ POPS.forEach(([button,pop]) => { if(pop!==but){ $(pop).hidden = true; $(button).setAttribute('aria-expanded', false); } }); }
POPS.forEach(([button,pop]) => $(button).addEventListener('click', () => { closePops(pop); $(pop).hidden = !$(pop).hidden; $(button).setAttribute('aria-expanded', !$(pop).hidden); }));
document.addEventListener('pointerdown', e => { if(!e.target.closest('.menu')) closePops(); });
document.addEventListener('keydown', e => { if(e.key==='Escape') closePops(); });
$('swatches').append(...PAPERS.map(([name,hex]) => {
  const b = make('button', '', { type:'button', className:'swatch', ariaLabel:name+' paper' });
  b.style.background = hex; b.dataset.hex = hex;
  b.addEventListener('click', () => { paint(hex); if(now && !now.model.pattern) remember(now.model.key, { paper:hex }); closePops(); });
  return b;
}));
function paint(hex){ stage.color(hex); $('paperBtn').style.setProperty('--paper', hex); $('swatches').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.hex===hex)); }
let sure = false;
function tools(model){
  sure = false;
  const mine = model.entry && FoldStore.canSave, added = model.pattern && !model.pattern.builtIn && FoldStore.canSave;
  $('more').hidden = !mine && !added;
  $('nameRow').hidden = $('renameBtn').hidden = $('mendBtn').hidden = !mine;
  $('modelName').value = model.title; $('removeBtn').textContent = 'Remove';
  const picture = model.check && last && last.picture; // the sheet itself, to compare with
  $('sheetBtn').hidden = !picture; if(picture) $('sheetPic').src = picture;
  peek(false);
}
const peek = on => { $('sheetPic').hidden = !on; $('sheetBtn').setAttribute('aria-pressed', on); };
$('sheetBtn').addEventListener('click', () => peek($('sheetPic').hidden));
$('renameBtn').addEventListener('click', async () => {
  const title = $('modelName').value.trim().slice(0,60);
  if(!title || !now) return;
  const { model } = now;
  try { await FoldStore.change(model.entry, { title }); model.title = title; model.done = `You folded the ${title}!`; if(now) words(); closePops(); say(`It’s called ${title} now.`); }
  catch(error){ console.error(error); say(FoldStore.why(error)); }
});
$('mendBtn').addEventListener('click', () => mend(now.model));
$('removeBtn').addEventListener('click', async () => {
  const { model } = now;
  if(!sure){ sure = true; $('removeBtn').textContent = model.entry ? `Really remove ${model.title}? Reading its sheet again uses Claude.` : `Really remove ${model.title}?`; return; }
  try {
    if(model.entry){ await FoldStore.removeModel(model.entry); delete notes[model.key]; if(last && FoldStore.sameSheet(last.print, model.entry.print)) forget(); now = null; }
    else await FoldStore.removePattern(model.pattern);
    visit(model.from || ''); say(`${model.title} is gone.`);
  } catch(error){ console.error(error); sure = false; $('removeBtn').textContent = 'Couldn’t remove it. Try again?'; }
});

// ---- Does it fold like the sheet? ----
function question(){
  const { model } = now, n = now.plan.length, r = model.check;
  const [text, no, yes] = r && r.problem ? [`It got stuck after step ${n}. Another try may get further.`, 'Leave it', 'Try again']
    : model.entry && model.entry.end==='early' || r && r.end==='early' ? [`These are the first ${n} steps, but the sheet has more.`, 'Stop here for now', 'Keep going']
    : [r && r.end==='blocked' ? 'The rest needs a fold the app can’t show yet. Does this part fold like your sheet?' : 'Does it fold like your sheet?', 'Something’s off', 'Yes, keep it'];
  $('question').textContent = text; $('askNo').textContent = no; $('askYes').textContent = yes;
}
$('askYes').addEventListener('click', () => {
  if(!now) return;
  const { model } = now, r = model.check;
  if(r && r.problem || (r ? r.end : model.entry.end)==='early') mend(model, true); else approve(model);
});
$('askNo').addEventListener('click', () => {
  if(!now) return;
  if($('askNo').textContent!=='Something’s off'){ leave(); return; }
  if(!haveSheet(now.model)){ mend(now.model); return; }
  run++; now.playing = false; now.sorry = true; words(); $('note').focus();
});
$('offNo').addEventListener('click', () => { now.sorry = false; words(); });
$('offYes').addEventListener('click', () => mend(now.model, true, $('note').value));
let busy = false;
async function approve(model){
  if(busy) return;
  busy = true;
  try {
    const r = model.check || {}, entry = model.entry;
    const { entry:kept } = await FoldStore.keep({ id:entry && entry.id, title:model.title, steps:r.steps || model.steps, lines:r.list || model.lines, note:r.note || model.note || '', print:r.print || entry.print, checked:true, end:r.end || entry.end, seconds:r.seconds, tries:r.tries });
    saved = await FoldStore.library();
    if(model.check) remember('m-'+kept.id, { at:0 });
    if(last){ last.kept = true; keepLast(); }
    now = null; visit(''); say(`${kept.title} is on your wall.`);
  } catch(error){ console.error(error); say(FoldStore.why(error)); }
  busy = false;
}

// ---- The sheet in hand ----
// The latest sheet stays in this browser, so a reading can be fixed or finished.
const LAST = 'foldalong-sheet';
let last = null; // { picture, print, title, note, list, end, kept }
const keepLast = () => { try { localStorage.setItem(LAST, JSON.stringify(last)); } catch(error){} };
const forget = () => { last = null; try { localStorage.removeItem(LAST); } catch(error){} };
const remembered = (async () => {
  try {
    const old = JSON.parse(localStorage.getItem(LAST));
    if(!old || !String(old.picture).startsWith('data:image/')) return;
    if(!old.print){ const image = new Image(); image.src = old.picture; await image.decode(); old.print = FoldStore.printOf(image); }
    if(!last) last = { ...old, kept:old.kept || !!old.saved };
  } catch(error){}
})();
const haveSheet = model => !!last && FoldStore.sameSheet(last.print, model.check ? model.check.print : model.entry.print);
const blob = address => new Blob([Uint8Array.from(atob(address.split(',')[1]), c => c.charCodeAt(0))], { type:'image/jpeg' });

// Has Claude fix or finish a model. Without `go`, or without its sheet, it asks first.
let mending = null;
async function mend(model, go, note=''){
  await remembered;
  if(!haveSheet(model)){ mending = model; visit('add'); return; }
  const list = model.check ? model.check.list : model.lines, end = model.check ? model.check.end : model.entry.end;
  if(!go){ visit('checking', checked({ title:model.title, note:model.note||'', list, steps:model.steps, end, print:last.print, problem:null }, model.entry)); return; }
  if(!await claude()){ say(await noClaude()); return; }
  const steps = now && now.model===model ? now.paper : null;
  const pictures = steps && steps.pictures ? await new Promise(done => steps.pictures().toBlob(done, 'image/png')) : null;
  $('note').value = '';
  read({ list, pictures, note, unfinished:end==='early' && !(model.check && model.check.problem) });
}

// ---- Claude, asked for only when there's something to read ----
let sample = null;
async function claude(){
  if(sample) return sample;
  const found = window.claude && window.claude.use ? await window.claude.use('sample').catch(() => null) : null;
  const limits = found ? await found.limits().catch(() => null) : null;
  if(limits && limits.images) sample = found;
  return sample;
}
const noClaude = async () => window.claude ? 'Claude isn’t available right now. Reload the page to try again.' : 'Reading a sheet needs Fold Along opened in Claude.';

// ---- Adding a sheet ----
let waiting = null, comparing = false, reading = null; // a chosen picture; a reading under way
function sheet({ title, text, photo, busy=false, file='', read='', art=false }){
  $('sheetTitle').textContent = title; $('sheetText').textContent = text;
  $('sheetArt').style.display = art ? '' : 'none'; $('photo').hidden = !photo; if(photo) $('photo').src = photo;
  $('busy').hidden = $('stopBtn').hidden = !busy;
  $('fileLabel').hidden = !file; $('fileText').textContent = file; $('fileLabel').classList.toggle('two', !!read);
  $('readBtn').hidden = !read; $('readBtn').textContent = read;
}
async function askForSheet(){
  const model = mending; mending = null; waiting = null; comparing = !!model;
  if(reading){ sheet({ title:'Reading your sheet', text:reading.text, photo:last.picture, busy:true }); return; }
  sheet({ art:true, file:'Take or choose a photo', title:model ? `Find the sheet for ${model.title}` : 'Got a folding sheet?',
    text:model ? 'Choose its photo again, to compare the folds with it.' : 'Take a photo of it, and it becomes a model you can fold along with. It then stays on your wall. Clear, printed diagrams work best.' });
  await remembered;
  if(!window.claude){ $('sheetText').replaceChildren('This copy of Fold Along can’t read sheets. ', FoldStore.homeLink(), '.'); $('fileLabel').hidden = true; return; }
  // A reading that got stuck isn't on the wall, but it isn't lost either.
  if(!model && last && last.list && !last.kept && !reading && location.hash==='#add'){ sheet({ title:'Carry on with your last sheet?', text:'It got stuck partway. You can look at what it found, or choose another sheet.', photo:last.picture, file:'Choose another photo', read:'Look at it' }); waiting = 'last'; }
}
async function choose(file){
  if(!file || reading) return;
  let picture, print;
  try {
    const image = await createImageBitmap(file), scale = Math.min(1, 1600/Math.max(image.width, image.height)), canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width*scale); canvas.height = Math.round(image.height*scale);
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height); pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    picture = canvas.toDataURL('image/jpeg', 0.85); print = FoldStore.printOf(canvas);
  } catch(error){ sheet({ art:true, title:'That didn’t open', text:'It has to be a picture. Try a PNG or JPG.', file:'Choose another photo' }); return; }
  const mine = waiting = { picture, print };
  sheet({ title:'Looking on your wall…', text:'', photo:picture });
  const all = await FoldStore.library().catch(() => []), entry = all.find(m => FoldStore.sameSheet(m.print, print));
  if(waiting!==mine) return;
  if(entry) try {
    const got = await FoldStore.open(entry);
    last = { picture, print, title:entry.title, note:got.note, list:got.lines, end:entry.end, kept:true }; keepLast();
    say('You already have this one, so it opened without using Claude.');
    if(entry.checked && !comparing){ visit('m-'+entry.id); return; }
    visit('checking', checked({ title:entry.title, note:got.note, list:got.lines, steps:got.steps, end:entry.end, print, problem:null }, entry)); return;
  } catch(error){ console.error(error); }
  if(await claude()){ if(waiting===mine) sheet({ title:'Is this the right sheet?', text:'Reading it uses a little of your Claude allowance, just this once. It can take a few minutes.', photo:picture, file:'Choose another photo', read:'Read it' }); }
  else if(waiting===mine) sheet({ title:'Claude isn’t here right now', text:await noClaude(), photo:picture, file:'Choose another photo' });
}
$('file').addEventListener('change', e => { choose(e.target.files[0]); e.target.value = ''; });
$('sheet').addEventListener('dragover', e => e.preventDefault());
$('sheet').addEventListener('drop', e => { e.preventDefault(); choose(e.dataTransfer.files[0]); });
document.addEventListener('paste', e => { const file = [...(e.clipboardData ? e.clipboardData.files : [])][0]; if(file && !$('sheet').hidden) choose(file); });
$('readBtn').addEventListener('click', () => {
  if(!waiting) return;
  if(waiting==='last'){ const again = SheetReader.test(last.list); visit('checking', checked({ ...last, steps:again.steps, problem:again.problem })); return; }
  last = { ...waiting, title:'', note:'', list:null, end:'early', kept:true }; read();
});
$('stopBtn').addEventListener('click', () => { if(reading) reading.stop.abort(); });

// A finished reading, on the folding screen, with the question whether it's right.
function checked(result, entry){
  const [field, color] = LOOKS[((entry ? entry.look : saved.length)||0)%LOOKS.length];
  return { key:entry ? 'm-'+entry.id : 'checking', entry, title:entry ? entry.title : result.title || 'Your sheet', field, color, note:result.note, steps:result.steps, lines:result.list, check:result, load:() => ({ paper:folded(), plan:folded().load(result.steps) }) };
}
const TROUBLE = {
  not_granted:'Claude wasn’t allowed to read the sheet. Reload the page to be asked again.', sampling_disabled:'Claude isn’t available for this account.',
  rate_limited:'Claude is busy, or you’ve reached a usage limit. Try again later.', session_expired:'Please sign in to Claude again.',
  image_rejected:'Claude couldn’t open that picture. Try a PNG or JPG.', refused:'Claude declined to read this picture.',
  nothing_read:'Claude couldn’t find folds in this picture. A bigger, sharper photo may help.',
};
// Every message says why, so a problem can be tracked down.
const trouble = (error, time) => TROUBLE[error && error.code] || `Claude was cut off. Please try again. (Reason: ${(error && (error.code || error.message)) || 'unknown'}, after ${time}.)`;
async function read(earlier){
  if(reading || !sample) return;
  const mine = reading = { stop:new AbortController(), text:'Looking at the pictures' }, began = Date.now(), source = last;
  let tries = 0, found = 0;
  const clock = () => { const s = Math.floor((Date.now()-began)/1000); return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`; };
  const tell = () => { mine.text = `${found ? `Found ${found} folds so far, and checking them against the sheet` : 'Looking at the pictures'} · ${clock()}`; if(!$('sheet').hidden) $('sheetText').textContent = mine.text; };
  const report = error => FoldStore.report({ code:String((error && error.code)||'page_error'), message:String((error && error.message)||'').slice(0,500), time:clock(), tries, lines:found, correcting:!!earlier });
  visit('add'); tell(); const ticking = setInterval(tell, 1000);
  let result = null, failure = null;
  try {
    await FoldStore.ready;
    result = await SheetReader.read(sample, { sheet:blob(source.picture), earlier, signal:mine.stop.signal, onTry:attempt => { tries++; found = attempt.steps.length; tell(); } });
    failure = result.failure || null;
  } catch(error){ failure = error; }
  clearInterval(ticking); reading = null;
  const stopped = failure && failure.code==='cancelled', here = !$('sheet').hidden;
  if(failure && !stopped){ console.error(failure); report(failure); }
  if(!result || !result.steps.length){
    if(!here){ say(stopped ? 'Stopped.' : 'Your sheet couldn’t be read. Open “Add a sheet” to try again.'); wall(); }
    waiting = { picture:source.picture, print:source.print };
    sheet({ title:stopped ? 'Stopped' : 'That didn’t work', text:stopped ? 'Nothing was kept from this try.' : trouble(failure, clock()), photo:source.picture, file:'Choose another photo', read:'Try again' });
    return;
  }
  Object.assign(result, { print:source.print, end:failure ? 'early' : result.end, seconds:Math.round((Date.now()-began)/1000), tries, title:result.title || source.title });
  // Every reading goes on the wall by itself, so it's never paid for twice.
  let entry = null, kept = false;
  if(!result.problem && FoldStore.canSave) try {
    const got = await FoldStore.keep({ ...result, lines:result.list, checked:false });
    kept = true; if(got.kept) entry = got.entry; saved = await FoldStore.library();
  } catch(error){ console.error(error); say(`It couldn’t be put on your wall: ${FoldStore.why(error)}`); }
  Object.assign(last = source, { title:result.title, note:result.note, list:result.list, end:result.end, kept }); keepLast();
  if(here){ visit('checking', checked(result, entry)); if(failure && !stopped) say(trouble(failure, clock())); }
  else { say(entry ? `${entry.title} is ready, on your wall.` : 'Your sheet is ready. Open “Add a sheet” to look at it.'); if(!$('home').hidden){ wall(); pictures(); } }
}

// ---- Folds it already knows, and new ones worth a name ----
async function known(){
  view('folds'); const mine = run;
  const list = () => $('known').replaceChildren(...FoldDictionary.entries.map((pattern,i) => {
    const b = make('button', pattern.name, { type:'button' }); b.style.background = LOOKS[i%LOOKS.length][0];
    b.addEventListener('click', () => visit('known-fold', fromPattern(pattern, i))); return b;
  }));
  list(); $('found').replaceChildren();
  await FoldStore.ready; if(mine!==run) return;
  list(); if(!FoldStore.canSave) return;
  try {
    const all = await FoldStore.models(), seen = new Set(), cards = [];
    if(mine!==run) return;
    all.forEach((model,i) => FoldDictionary.suggest(model.steps, all.filter((_,k) => k!==i)).forEach(found => {
      const labels = found.steps.map(s => s.label).join(', ');
      if(cards.length < 3 && !seen.has(labels)){ seen.add(labels); cards.push(suggestion(found, model, labels, list)); }
    }));
    if(cards.length) $('found').replaceChildren(make('h2', 'These keep coming up'), ...cards);
  } catch(error){ console.warn(error); }
}
let cards = 0;
function suggestion(found, model, labels, list){
  const box = make('div'), n = ++cards, others = found.titles.filter(t => t!==model.title);
  const name = make('input', '', { id:`foundName${n}`, maxLength:40, autocomplete:'off' }), label = make('label', 'Give it a name, and it’s known from now on'), row = make('div', '', { className:'go two' }), result = make('p', '', { hidden:true });
  result.setAttribute('role','status'); label.append(name);
  const watch = make('button', 'Show me', { type:'button' }), add = make('button', 'Add it', { type:'button', className:'main' }), tell = text => { result.textContent = text; result.hidden = false; };
  watch.addEventListener('click', () => visit('known-fold', { key:'fold', pattern:{ builtIn:true }, title:'these folds', from:'folds', field:LOOKS[0][0], color:LOOKS[0][1], done:'Those are the folds.', hint:'', load:() => ({ paper:folded(), plan:folded().load(model.steps.slice(0, found.start+found.length), found.start) }) }));
  add.addEventListener('click', async () => {
    if(!name.value.trim()){ tell('Give it a name first.'); name.focus(); return; }
    add.disabled = true;
    try { const added = await FoldStore.savePattern({ name:name.value, look:`${labels}. It starts like this: ${found.steps[0].text}`, place:found.place, before:found.before, steps:found.steps }); label.remove(); row.remove(); tell(`${added.name} is known from now on.`); list(); }
    catch(error){ console.error(error); tell(FoldStore.why(error)); add.disabled = false; }
  });
  row.append(watch, add);
  box.append(make('p', `${labels}. In ${[model.title, ...others].join(', ')}.`), label, row, result);
  return box;
}

// ---- Start ----
route();
FoldStore.library().then(models => { saved = models; loaded = true; if($('home').hidden) return; if(/^#m-/.test(location.hash)) route(); else { wall(); pictures(); } })
  .catch(error => { console.error(error); broken = true; if(!$('home').hidden) route(); });
}
