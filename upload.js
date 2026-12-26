// The "Your sheet" page: takes the picture, asks Claude to read it, and shows
// the folds as they come in.
(function(){
  const $ = id => document.getElementById(id), SAVED = 'foldalong-sheet';
  let sheet = null, model = null, viewer = null, stopper = null, sample = null;

  const say = (text, bad=false) => { $('status').textContent = text; $('status').classList.toggle('bad', bad); };
  const off = (button, value) => button.setAttribute('aria-disabled', value);
  function buttons(){
    const busy = !!stopper;
    off($('readBtn'), busy || !sheet || !sample); off($('fixBtn'), busy || !sheet || !sample);
    $('stopBtn').hidden = !busy;
    $('file').disabled = busy;
  }

  // ---- Claude is only there when the page is opened inside Claude ----
  const ready = (async () => {
    const found = window.claude && window.claude.use ? await window.claude.use('sample').catch(() => null) : null;
    const limits = found ? await found.limits().catch(() => null) : null;
    if(limits && limits.images) sample = found;
    else say('Reading a sheet needs Claude, which isn’t available here. Open Fold Along from Claude to use it.', true);
    buttons();
  })();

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
      showSheet(canvas.toDataURL('image/jpeg', 0.7));
      if(!sample) say('Getting Claude ready…');
      model = null; $('result').hidden = true; $('title').textContent = 'Fold your own sheet';
      await ready;
      if(sample) say('Ready. Reading can take several minutes, and uses your Claude account.');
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
  function finish(result){
    model = result;
    $('title').textContent = result.title || 'Your sheet';
    show(result.steps, result.title);
    const missing = result.steps.filter(s => s.move==='skip').length, parts = [`Found ${result.steps.length} steps.`];
    if(missing) parts.push(`${missing} of them ${missing===1 ? 'is a kind' : 'are kinds'} of fold the app can’t show yet.`);
    if(result.problem) parts.push(`It got stuck after step ${result.steps.length}. “Check and fix” below may get further.`);
    if(result.note) parts.push(result.note);
    say(parts.join(' '), !!result.problem);
    save();
  }
  const save = () => { try { localStorage.setItem(SAVED, JSON.stringify({ title:model.title, note:model.note, list:model.list, picture:$('preview').src })); } catch(error){} };

  const TROUBLE = {
    not_granted:'Claude wasn’t allowed to read the sheet. Reload the page to be asked again.', sampling_disabled:'Claude isn’t available for this account.',
    rate_limited:'Claude is busy or you’ve reached a usage limit. Try again later.', session_expired:'Please sign in to Claude again.',
    image_rejected:'Claude couldn’t open that picture. Try a PNG or JPG.', refused:'Claude declined to read this picture.',
    nothing_read:'Claude couldn’t find folds in this picture. A larger, sharper picture may help.',
  };
  async function read(earlier){
    if(stopper || !sheet || !sample) return;
    stopper = new AbortController(); buttons();
    const began = Date.now();
    let tries = 0, latest = null;
    const clock = setInterval(tell, 1000);
    function tell(){
      const s = Math.floor((Date.now()-began)/1000), time = `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
      say(!tries ? `Claude is studying the sheet… ${time}` : `Try ${tries}: ${latest.steps.length} of ${latest.list.length} steps fold. Claude is checking them against the sheet… ${time}`);
    }
    tell();
    try {
      const result = await SheetReader.read(sample, { sheet, earlier, signal:stopper.signal, onTry:attempt => { tries++; latest = attempt; show(attempt.steps, ''); tell(); } });
      clearInterval(clock); finish(result);
      if(result.failure && result.failure.code!=='cancelled') say(`${$('status').textContent} ${TROUBLE[result.failure.code] || 'Claude was interrupted, so this may be unfinished.'}`, true);
      $('note').value = '';
    } catch(error){
      clearInterval(clock);
      if(model) show(model.steps, model.title);
      if(error && error.code==='cancelled') say('Stopped.');
      else { say((error && TROUBLE[error.code]) || 'Something went wrong while reading. Please try again.', true); console.error(error); }
    }
    stopper = null; buttons();
  }
  $('readBtn').addEventListener('click', () => read());
  $('stopBtn').addEventListener('click', () => { if(stopper) stopper.abort(); });
  $('fixBtn').addEventListener('click', async () => {
    if(!model || stopper) return;
    const pictures = await new Promise(done => viewer.pictures().toBlob(done, 'image/png'));
    read({ list:model.list, pictures, note:$('note').value });
    $('status').scrollIntoView({ block:'center', behavior:'smooth' });
  });

  // ---- Pick up where you left off ----
  (async () => {
    try {
      const old = JSON.parse(localStorage.getItem(SAVED));
      if(!old || !Array.isArray(old.list) || !String(old.picture).startsWith('data:image/')) return;
      const again = SheetReader.test(old.list);
      if(!again.steps.length) return;
      showSheet(old.picture);
      const bits = atob(old.picture.split(',')[1]);
      sheet = new Blob([Uint8Array.from(bits, c => c.charCodeAt(0))], { type:'image/jpeg' });
      finish({ title:String(old.title||''), note:String(old.note||''), list:old.list, steps:again.steps, problem:again.problem });
      buttons();
    } catch(error){}
  })();
  buttons();
})();
