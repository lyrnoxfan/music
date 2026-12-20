// Browser-facing flow with a small fake audio device; real rendering is covered separately.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');
function audioDevice() {
  const node = extra => Object.assign({ connect() {}, disconnect() {}, gain: { value: 0, cancelScheduledValues() {}, setTargetAtTime() {} }, pan: { value: 0 }, stop() {}, start() {} }, extra);
  return class {
    constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; this.started = 0; }
    resume() { return Promise.resolve(); } close() { this.state = 'closed'; return Promise.resolve(); }
    createGain() { return node(); } createDynamicsCompressor() { return node({ threshold: {}, knee: {}, ratio: {} }); }
    createAnalyser() { return node({ fftSize: 256, getByteTimeDomainData(a) { a.fill(128); } }); }
    createStereoPanner() { return node(); } createBuffer() { return { copyToChannel() {} }; }
    createBufferSource() { return node({ playbackRate: { value: 1 }, start: () => { this.started++; } }); }
  };
}
test('三步生成，立即播放，可暂停、换心情并保存', { timeout: 8000 }, async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), { url: 'https://song.test/', runScripts: 'outside-only', pretendToBeVisual: true }), w = dom.window;
  w.AudioContext = audioDevice(); w.HTMLCanvasElement.prototype.getContext = () => ({ setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} });
  Object.defineProperty(w.HTMLCanvasElement.prototype, 'clientWidth', { get() { return 600; } }); Object.defineProperty(w.HTMLCanvasElement.prototype, 'clientHeight', { get() { return 52; } });
  const bytes = new Uint8Array(44 + 4000); w.fetch = async () => ({ ok: true, arrayBuffer: async () => bytes.buffer.slice(0) });
  for (const file of ['samples/manifest.js', 'blocks/themes.js', 'blocks/composer.js', 'blocks/player.js', 'blocks/app.js']) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), dom.getInternalVMContext());
  const $ = id => w.document.getElementById(id), wait = () => new Promise(r => setTimeout(r, 60));
  assert.equal($('moods').children.length, 5); assert.equal($('rhythms').children.length, 3);
  assert.equal(w.document.documentElement.dataset.ready, 'true'); assert.equal($('generate').disabled, false);
  $('moods').children[1].click(); assert.equal(w.songDiagnostics().mood, 'rain');
  $('rhythms').children[1].click(); assert.equal(w.songDiagnostics().rhythm, 'swing');
  $('generate').click(); await wait();
  assert.equal(w.songDiagnostics().playing, true, 'generate starts playback'); assert.ok($('track-title').textContent.length > 1);
  assert.equal($('play').textContent, 'Ⅱ'); assert.match($('track-meta').textContent, /BPM/); assert.ok($('seek').disabled === false);
  $('play').click(); await wait(); assert.equal(w.songDiagnostics().playing, false); assert.equal($('play').textContent, '▶');
  $('play').click(); await wait(); assert.equal(w.songDiagnostics().playing, true);
  $('moods').children[2].click(); $('generate').click(); await wait(); assert.equal(w.songDiagnostics().mood, 'night'); assert.equal(w.songDiagnostics().playing, true);
  w.URL.createObjectURL = () => 'blob:test'; w.URL.revokeObjectURL = () => {}; let name; w.HTMLAnchorElement.prototype.click = function () { name = this.download; };
  $('save').click(); assert.match(name, /\.json$/);
  $('play').click(); await wait(); w.close();
});
