// The table everything is folded on: one 3D view with light, paper colors, and
// turning by dragging or with the arrow keys. `papers` (viewer.js, lily.js)
// put their model on it.
function Stage(box){
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(46, 1, 50, 500);
  camera.position.set(100, 55, 115); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
  const renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true });
  box.appendChild(renderer.domElement);
  const group = new THREE.Group();
  scene.add(group, new THREE.AmbientLight(0xffffff, 0.7));
  [[100,150,100,0.7],[-100,-50,-100,0.35]].forEach(([x,y,z,power]) => { const light = new THREE.DirectionalLight(0xffffff, power); light.position.set(x,y,z); scene.add(light); });

  // ---- Paper ----
  // White on the side that starts face up, and colored on the other.
  const colors = { uFront:{ value:new THREE.Color(0.949,0.933,0.890) }, uBack:{ value:new THREE.Color() } };
  function paper(more){
    const material = new THREE.MeshStandardMaterial({ side:THREE.DoubleSide, roughness:0.85, metalness:0.05, ...more });
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, colors);
      shader.fragmentShader = 'uniform vec3 uFront;\nuniform vec3 uBack;\n' + shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n diffuseColor.rgb = gl_FrontFacing ? uFront : uBack;');
    };
    return material;
  }
  const color = hex => { colors.uBack.value.setRGB(...[1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255)); dirty = true; };

  // ---- Drawing, only when something changed ----
  let dirty = true, awake = false;
  (function loop(){ if(dirty && awake){ dirty = false; renderer.render(scene, camera); } requestAnimationFrame(loop); })();
  function fit(w, h){
    camera.aspect = w/h;
    camera.fov = w<h ? 2*Math.atan(Math.tan(23*Math.PI/180)*1.06*h/w)*180/Math.PI : 46; // a tall screen still shows the whole sheet
    camera.updateProjectionMatrix();
  }
  function resize(){
    const w = box.clientWidth, h = box.clientHeight;
    awake = !!(w && h);
    if(!awake) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, 2)); renderer.setSize(w, h, false);
    fit(w, h); dirty = false; renderer.render(scene, camera);
  }
  new ResizeObserver(resize).observe(box);

  // ---- Turning, always relative to the camera ----
  const UP = new THREE.Vector3(0,1,0), RIGHT = new THREE.Vector3(), LIMIT = Math.PI/2-0.08, turn = new THREE.Quaternion(), up = new THREE.Vector3();
  camera.matrixWorld.extractBasis(RIGHT, new THREE.Vector3(), new THREE.Vector3());
  const AWAY = new THREE.Vector3().crossVectors(RIGHT, UP);
  const pitch = () => { up.copy(UP).applyQuaternion(group.quaternion); return Math.atan2(up.dot(AWAY), up.dot(UP)); };
  function orbit(yaw, tilt){
    group.quaternion.premultiply(turn.setFromAxisAngle(UP, yaw));
    const allowed = Math.max(-LIMIT, Math.min(LIMIT, pitch()+tilt))-pitch();
    group.quaternion.premultiply(turn.setFromAxisAngle(RIGHT, allowed));
    dirty = true;
  }
  let last = null, dragging = false;
  box.addEventListener('pointerdown', e => { last = [e.clientX,e.clientY]; dragging = false; box.setPointerCapture(e.pointerId); });
  box.addEventListener('pointermove', e => {
    if(!last) return;
    const dx = e.clientX-last[0], dy = e.clientY-last[1];
    if(!dragging && Math.hypot(dx,dy) < 4) return;
    if(dragging) orbit(dx*0.008, dy*0.008);
    dragging = true; last = [e.clientX,e.clientY]; box.classList.add('grabbing');
  });
  ['pointerup','pointercancel','pointerleave'].forEach(name => box.addEventListener(name, () => { last = null; box.classList.remove('grabbing'); }));
  box.addEventListener('keydown', e => {
    const way = { ArrowLeft:[-0.12,0], ArrowRight:[0.12,0], ArrowUp:[0,-0.12], ArrowDown:[0,0.12] }[e.key];
    if(way){ e.preventDefault(); orbit(...way); }
  });

  // ---- Pictures ----
  // Draws `each` in turn at `size` and hands the canvas over, then puts the view back.
  function shoot(size, straight, each){
    const at = camera.position.clone(), way = group.quaternion.clone();
    group.quaternion.identity();
    if(straight) camera.position.set(0, 0, 162);
    camera.lookAt(0, 0, 0); fit(1, 1);
    renderer.setPixelRatio(1); renderer.setSize(size, size, false);
    each(() => { renderer.render(scene, camera); return renderer.domElement; });
    camera.position.copy(at); camera.lookAt(0, 0, 0); group.quaternion.copy(way);
    resize();
  }
  // The model as it is now, cut out, for its tile on the wall.
  function picture(){
    const size = 640, pad = document.createElement('canvas'), pen = pad.getContext('2d', { willReadFrequently:true });
    pad.width = pad.height = size;
    shoot(size, false, take => pen.drawImage(take(), 0, 0));
    const px = pen.getImageData(0, 0, size, size).data;
    let l = size, t = size, r = -1, b = -1;
    for(let y=0;y<size;y++) for(let x=0;x<size;x++) if(px[4*(y*size+x)+3] > 8){ l = Math.min(l,x); r = Math.max(r,x); t = Math.min(t,y); b = Math.max(b,y); }
    if(r < 0) return '';
    const w = r-l+1, h = b-t+1, scale = Math.min(1, 360/Math.max(w,h)), out = document.createElement('canvas');
    out.width = Math.round(w*scale); out.height = Math.round(h*scale);
    const ink = out.getContext('2d'); ink.imageSmoothingQuality = 'high';
    ink.drawImage(pad, l, t, w, h, 0, 0, out.width, out.height);
    return out.toDataURL('image/webp', 0.9);
  }
  // Only one paper lies on the table at a time.
  const lay = one => { group.children.forEach(c => { c.visible = c===one; }); dirty = true; };
  return { group, paper, color, lay, shoot, picture, changed:() => { dirty = true; }, straighten:() => { group.quaternion.identity(); dirty = true; } };
}
if(typeof module !== 'undefined') module.exports = Stage;
