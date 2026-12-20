const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const Lab = require('../blocks/lab.js'), { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');
test('每件乐器有独立音高序列，底部留白，音高吸附到五声音阶', () => {
  const state = Lab.initial(); assert.equal(state.parts.length, 2);
  const other = state.parts[1].notes.join(); state.parts[0].notes[0] = Lab.pitchAt('flute', 10, 170);
  assert.notEqual(state.parts[0].notes[0], 64); assert.equal(state.parts[1].notes.join(), other);
  assert.equal(Lab.pitchAt('flute', 160, 170), null);
  assert.ok(Lab.scaleNotes('flute').every(n => [0, 2, 4, 7, 9].includes(n % 12)));
  assert.ok(Lab.add(state)); assert.ok(Lab.add(state)); assert.equal(state.parts.length, 4); assert.equal(Lab.add(state), undefined);
  assert.deepEqual(Lab.validate(JSON.parse(JSON.stringify(state))), state);
});
test('独立曲线画布、添加乐器、分别编辑与合奏', { timeout: 8000 }, async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), { url: 'https://lab.test/', runScripts: 'outside-only', pretendToBeVisual: true }), w = dom.window;
  const node = extra => Object.assign({ connect() {}, disconnect() {}, gain: { value: 0, setTargetAtTime() {} }, pan: { value: 0 }, stop() {}, start() {} }, extra);
  w.AudioContext = class { constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; } resume() { return Promise.resolve(); } createGain() { return node(); } createDynamicsCompressor() { return node({ threshold: {}, ratio: {} }); } createStereoPanner() { return node(); } createBuffer() { return { copyToChannel() {} }; } createBufferSource() { return node({ playbackRate: {} }); } };
  const context = () => ({ setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {}, fillText() {} });
  w.HTMLCanvasElement.prototype.getContext = context; w.HTMLCanvasElement.prototype.setPointerCapture = () => {};
  Object.defineProperty(w.HTMLCanvasElement.prototype, 'clientWidth', { get() { return 600; } }); Object.defineProperty(w.HTMLCanvasElement.prototype, 'clientHeight', { get() { return 170; } });
  w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 170 });
  const bytes = new Uint8Array(4044); w.fetch = async () => ({ ok: true, arrayBuffer: async () => bytes.buffer.slice(0) });
  for (const f of ['samples/manifest.js', 'blocks/themes.js', 'blocks/composer.js', 'blocks/player.js', 'blocks/app.js', 'blocks/lab.js', 'blocks/lab-ui.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), dom.getInternalVMContext());
  const $ = id => w.document.getElementById(id), wait = () => new Promise(r => setTimeout(r, 60));
  try {
    w.document.querySelector('[data-mode="lab"]').click(); assert.equal($('lab-view').hidden, false); assert.equal($('demo-view').hidden, true);
    const canvases = () => [...w.document.querySelectorAll('.pitch-line')]; assert.equal(canvases().length, 2); assert.notEqual(canvases()[0].dataset.part, canvases()[1].dataset.part);
    const before = w.labDiagnostics().parts[1].notes.join(), ev = type => new w.MouseEvent(type, { clientX: 20, clientY: 12, bubbles: true });
    canvases()[0].dispatchEvent(ev('pointerdown')); canvases()[0].dispatchEvent(ev('pointerup'));
    assert.equal(w.labDiagnostics().parts[0].notes[0], Lab.scaleNotes('flute').at(-1)); assert.equal(w.labDiagnostics().parts[1].notes.join(), before);
    $('add-instrument').click(); assert.equal(canvases().length, 3); assert.equal(w.labDiagnostics().parts.length, 3);
    $('lab-play').click(); await wait(); assert.equal(w.labDiagnostics().playing, true);
    $('lab-play').click(); await wait(); assert.equal(w.labDiagnostics().playing, false);
    w.document.querySelector('[data-mode="demo"]').click(); assert.equal($('lab-view').hidden, true);
  } finally { if (w.labDiagnostics().playing) $('lab-play').click(); w.close(); }
});
