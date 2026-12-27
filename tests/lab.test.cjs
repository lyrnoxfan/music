const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const Lab = require('../blocks/lab.js'), A = require('../blocks/player.js'), { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');
test('每件乐器有独立音高序列，底部留白，音高吸附到五声音阶', () => {
  const state = Lab.initial(); assert.equal(state.parts.length, 2);
  const other = state.parts[1].notes.join(); state.parts[0].notes[0] = Lab.pitchAt('flute', 10, 180);
  assert.notEqual(state.parts[0].notes[0], 64); assert.equal(state.parts[1].notes.join(), other);
  assert.equal(Lab.pitchAt('flute', 165, 180), null);
  assert.ok(Lab.scaleNotes('flute').every(n => [0, 2, 4, 7, 9].includes(n % 12)));
  assert.deepEqual(Lab.validate(JSON.parse(JSON.stringify(state))), state);
});
test('乐器可以无限添加并重复，最多受工程文件的安全上限约束', () => {
  const state = Lab.initial();
  for (const v of Lab.VOICES) if (!state.parts.some(p => p.id === v.id)) Lab.add(state);
  assert.equal(state.parts.length, 81);
  // Beyond the palette, instruments repeat, spread evenly across the least-used ones.
  Lab.add(state); Lab.add(state); Lab.add(state);
  assert.equal(state.parts.length, 84);
  const counts = {}; state.parts.forEach(p => { counts[p.id] = (counts[p.id] || 0) + 1; });
  assert.ok(Object.values(counts).some(n => n > 1), 'repeated instruments appear');
  assert.deepEqual(Lab.validate(JSON.parse(JSON.stringify(state))), state);
  // The only ceiling is a safety limit far above any usable arrangement.
  const huge = JSON.parse(JSON.stringify(state)); huge.parts = Array.from({ length: 129 }, (_, i) => ({ id: 'flute', on: true, notes: Lab.defaultNotes('flute') }));
  assert.throws(() => Lab.validate(huge));
});
test('随机线可复现、落在音阶内、有音也有留白，相邻两拍不会乱跳', () => {
  assert.equal(Lab.VOICES.length, 81);
  for (const v of Lab.VOICES) for (const seed of [1, 2, 3, 19731]) {
    const line = Lab.randomLine(v.id, seed), allowed = Lab.scaleNotes(v.id), at = line.map(n => n === null ? null : allowed.indexOf(n));
    assert.deepEqual(line, Lab.randomLine(v.id, seed)); assert.equal(line.length, Lab.DEFAULT_STEPS);
    assert.ok(line.every(n => n === null || allowed.includes(n))); assert.ok(line.some(n => n !== null));
    const maxStep = Math.max(4, Math.ceil(allowed.length * .3));
    for (let i = 1; i < line.length; i++) if (at[i] !== null && at[i - 1] !== null) assert.ok(Math.abs(at[i] - at[i - 1]) <= maxStep, `${v.id} jumps at ${i}`);
  }
  assert.notDeepEqual(Lab.randomLine('flute', 1), Lab.randomLine('flute', 2));
});
test('一键随机重画所有线；换乐器时线的形状保持不变', () => {
  const state = Lab.initial(), before = state.parts.map(p => p.notes.join());
  Lab.randomize(state, 42); assert.notDeepEqual(state.parts.map(p => p.notes.join()), before); assert.deepEqual(state.parts.map(p => p.notes.join()), Lab.randomize(Lab.initial(), 42).parts.map(p => p.notes.join()));
  const moved = Lab.remap(state.parts[0].notes, 'flute', 'cello'), a = Lab.scaleNotes('flute'), b = Lab.scaleNotes('cello');
  moved.forEach((n, i) => {
    const old = state.parts[0].notes[i];
    assert.equal(n === null, old === null);
    if (n !== null) assert.equal(b.indexOf(n), Math.round(a.indexOf(old) / (a.length - 1) * (b.length - 1)));
  });
});
test('所有乐器的音域内采样都存在', () => {
  const missing = [];
  for (const v of Lab.VOICES) for (const n of Lab.scaleNotes(v.id)) if (!fs.existsSync(path.join(root, 'samples', A.sampleId(v.id, n) + '.wav'))) missing.push(v.id + n);
  assert.deepEqual(missing, []);
});
test('内嵌乐器面板、无限添加重复乐器、分别编辑与合奏', { timeout: 8000 }, async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), { url: 'https://lab.test/', runScripts: 'outside-only', pretendToBeVisual: true }), w = dom.window;
  const node = extra => Object.assign({ connect() {}, disconnect() {}, gain: { value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {} }, pan: { value: 0 }, stop() {}, start() {} }, extra);
  w.AudioContext = class { constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; } resume() { return Promise.resolve(); } createGain() { return node(); } createDynamicsCompressor() { return node({ threshold: {}, ratio: {} }); } createStereoPanner() { return node(); } createBuffer() { return { copyToChannel() {}, duration: 1 }; } createBufferSource() { return node({ playbackRate: {} }); } };
  w.HTMLCanvasElement.prototype.getContext = () => ({ setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, stroke() {}, arc() {}, fill() {}, fillText() {}, closePath() {}, save() {}, restore() {}, setLineDash() {}, createLinearGradient: () => ({ addColorStop() {} }) });
  w.HTMLCanvasElement.prototype.setPointerCapture = () => {};
  Object.defineProperty(w.HTMLCanvasElement.prototype, 'clientWidth', { get() { return 600; } }); Object.defineProperty(w.HTMLCanvasElement.prototype, 'clientHeight', { get() { return 180; } });
  w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 180 });
  const bytes = new Uint8Array(4044); w.fetch = async () => ({ ok: true, arrayBuffer: async () => bytes.buffer.slice(0) });
  for (const f of ['samples/manifest.js', 'blocks/themes.js', 'blocks/composer.js', 'blocks/player.js', 'blocks/app.js', 'blocks/lab.js', 'blocks/lab-ui.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), dom.getInternalVMContext());
  const $ = id => w.document.getElementById(id), wait = () => new Promise(r => setTimeout(r, 60));
  const cards = () => [...w.document.querySelectorAll('.instrument')], lanes = () => [...w.document.querySelectorAll('.pitch-line')], state = () => w.labDiagnostics().parts;
  const ev = (type, y = 12) => new w.MouseEvent(type, { clientX: 5, clientY: y, bubbles: true });
  try {
    w.document.querySelector('[data-mode="lab"]').click(); assert.equal($('lab-view').hidden, false); assert.equal(cards().length, 2);
    assert.equal($('lab-count').textContent, '2 件乐器 · 2 件在合奏');
    // Drawing on one card leaves the other alone.
    const other = state()[1].notes.join();
    lanes()[0].dispatchEvent(ev('pointerdown')); lanes()[0].dispatchEvent(ev('pointerup'));
    assert.equal(state()[0].notes[0], Lab.scaleNotes('flute').at(-1)); assert.equal(state()[1].notes.join(), other);
    assert.match(cards()[0].querySelector('.readout').textContent, /^第 1 格 · /);
    // The inline picker offers every instrument and switches the part without a <select>.
    assert.equal(w.document.querySelectorAll('select').length, 0);
    cards()[0].querySelector('.voice-btn').click();
    const picker = cards()[0].querySelector('.picker'); assert.equal(picker.classList.contains('open'), true);
    assert.equal(picker.querySelectorAll('.picker-item').length, 81);
    picker.querySelectorAll('.picker-item')[3].click();
    assert.equal(state()[0].id, Lab.VOICES[3].id); assert.equal(picker.classList.contains('open'), false);
    // One click redraws every line; the dice on a card redraws only that one.
    const drawn = state().map(p => p.notes.join()); $('lab-random').click();
    assert.notDeepEqual(state().map(p => p.notes.join()), drawn); assert.ok(state().every(p => p.notes.some(n => n !== null)));
    const afterAll = state().map(p => p.notes.join()); cards()[1].querySelector('.reroll').click();
    assert.notEqual(state()[1].notes.join(), afterAll[1]); assert.equal(state()[0].notes.join(), afterAll[0]);
    $('lab-size').value = 500;
    $('lab-size').dispatchEvent(new w.Event('change'));
    cards()[0].querySelector('.reroll').click();
    assert.equal(state()[0].notes.length, 64);
    assert.equal(Lab.validate(JSON.parse(w.localStorage.getItem('one-song.sketch.v3'))).steps, 64);
    // The add button stays enabled however many instruments there are.
    for (let i = 0; i < 30; i++) $('add-instrument').click();
    assert.equal(state().length, 32); assert.equal(cards().length, 32);
    assert.equal($('add-instrument').disabled, false); assert.match($('lab-count').textContent, /^32 件乐器/);
    // Play and stop.
    $('lab-play').click(); await wait(); assert.equal(w.labDiagnostics().playing, true);
    $('lab-play').click(); await wait(); assert.equal(w.labDiagnostics().playing, false);
    w.document.querySelector('[data-mode="demo"]').click(); assert.equal($('lab-view').hidden, true);
  } finally { if (w.labDiagnostics().playing) $('lab-play').click(); w.close(); }
});

test('同音连格合成一个长音，不逐格重触发', async () => {
  const created = [];
  const node = extra => Object.assign({ connect() {}, disconnect() {}, gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} }, pan: { value: 0 }, stop() {}, start() {} }, extra);
  class FakeCtx { constructor() { this.currentTime = 0; this.destination = {}; this.state = 'running'; } resume() { return Promise.resolve(); } createGain() { return node(); } createDynamicsCompressor() { return node({ threshold: {}, ratio: {} }); } createStereoPanner() { return node(); } createBuffer() { return { copyToChannel() {}, duration: 5 }; } createBufferSource() { const n = node({ playbackRate: { value: 1 } }); created.push(n); return n; } }
  const previous = globalThis.window; globalThis.window = { AudioContext: FakeCtx };
  try {
    const state = { bpm: 60, steps: 16, parts: [{ id: 'flute', on: true, notes: [64, 64, 64, null, null, null, null, null, null, null, null, null, null, null, null, null] }] };
    const p = Lab.player(state, async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(44 + 400) }), () => {}, () => {});
    await p.play(); await new Promise(r => setTimeout(r, 20));
    assert.equal(created.length, 1, 'the three equal steps start one note, not three');
    p.stop();
  } finally { globalThis.window = previous; }
});

test('长度可变：默认 32 格，可以一直延长', () => {
  const st = Lab.initial(); assert.equal(st.steps, 32); assert.equal(st.parts[0].notes.length, 32);
  Lab.grow(st, 16); assert.equal(st.steps, 48); assert.ok(st.parts.every(p => p.notes.length === 48));
  assert.equal(Lab.validate(JSON.parse(JSON.stringify(st))).steps, 48);
  st.parts[0].notes[47] = Lab.scaleNotes(st.parts[0].id)[0]; Lab.validate(st);
  assert.throws(() => Lab.validate({ ...st, steps: 9999 }));
  const empty = { bpm: 88, steps: 32, parts: [{ id: 'flute', on: true, notes: Array(32).fill(null) }] }; assert.equal(Lab.validate(empty).steps, 32);
});

test('同音重弹开关：开启后相邻同音每格都重新发音', async () => {
  const created = [];
  const node = extra => Object.assign({ connect() {}, disconnect() {}, gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} }, pan: { value: 0 }, stop() {}, start() {} }, extra);
  class FakeCtx { constructor() { this.currentTime = 0; this.destination = {}; this.state = 'running'; } resume() { return Promise.resolve(); } createGain() { return node(); } createDynamicsCompressor() { return node({ threshold: {}, ratio: {} }); } createStereoPanner() { return node(); } createBuffer() { return { copyToChannel() {}, duration: 1 }; } createBufferSource() { created.push(1); return node({ playbackRate: { value: 1 } }); } }
  const previous = globalThis.window; globalThis.window = { AudioContext: FakeCtx };
  try {
    const state = { bpm: 60, steps: 16, retrigger: true, parts: [{ id: 'flute', on: true, notes: [64, 64, null, null, null, null, null, null, null, null, null, null, null, null, null, null] }] };
    const p = Lab.player(state, async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(44 + 400) }), () => {}, () => {});
    try {
      await p.play(); await new Promise(r => setTimeout(r, 20));
      assert.equal(created.length, 1);
      p.ctx.currentTime = .4; await new Promise(r => setTimeout(r, 60));
      assert.equal(created.length, 2, 'both equal steps start separately when 同音重弹 is on');
    } finally { p.stop(); }
  } finally { globalThis.window = previous; }
});

test('同音连奏的长音超过采样时长：循环采样中段，不重触发', async () => {
  const sources = [];
  const node = extra => Object.assign({ connect() {}, disconnect() {}, gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} }, pan: { value: 0 }, stop() {}, start() {} }, extra);
  class FakeCtx { constructor() { this.currentTime = 0; this.destination = {}; this.state = 'running'; } resume() { return Promise.resolve(); } createGain() { return node(); } createDynamicsCompressor() { return node({ threshold: {}, ratio: {} }); } createStereoPanner() { return node(); } createBuffer() { return { copyToChannel() {}, duration: 1 }; } createBufferSource() { const n = node({ playbackRate: { value: 1 } }); sources.push(n); return n; } }
  const previous = globalThis.window; globalThis.window = { AudioContext: FakeCtx };
  try {
    const state = { bpm: 60, steps: 16, parts: [{ id: 'flute', on: true, notes: [64, 64, 64, 64, 64, 64, 64, 64, null, null, null, null, null, null, null, null] }] };
    const p = Lab.player(state, async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(44 + 400) }), () => {}, () => {});
    try { await p.play(); await new Promise(r => setTimeout(r, 20)); } finally { p.stop(); }
    assert.equal(sources.length, 1, 'still ONE sound for the whole run (no retrigger)');
    assert.equal(sources[0].loop, true, 'the long hold loops the sample middle instead of re-attacking');
  } finally { globalThis.window = previous; }
});
