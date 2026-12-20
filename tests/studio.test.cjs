// DOM flow test. Needs jsdom:  npm install --no-save jsdom   (or set JSDOM_PATH=/path/to/node_modules)
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { try { ({ JSDOM } = require(path.join(process.env.JSDOM_PATH || '', 'jsdom'))); } catch { JSDOM = null; } }
const root = path.join(__dirname, '..'), M = require('../blocks/music.js');
const open = () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), { url: 'https://song.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, ctx = dom.getInternalVMContext();
  Object.defineProperty(w.HTMLCanvasElement.prototype, 'clientWidth', { get() { return 600; } });
  Object.defineProperty(w.HTMLCanvasElement.prototype, 'clientHeight', { get() { return 230; } });
  w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 230 });
  w.HTMLCanvasElement.prototype.getContext = () => ({ setTransform() {}, clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillText() {}, setLineDash() {} });
  w.HTMLCanvasElement.prototype.setPointerCapture = () => {};
  for (const f of ['samples/manifest.js', 'blocks/music.js', 'blocks/engine.js', 'blocks/app.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  return { w, el: id => w.document.getElementById(id), click: id => w.document.getElementById(id).click(), saved: () => JSON.parse(w.localStorage.getItem('draw-a-song.v1')), ctx };
};

test('界面流程：乐器开关、曲线编辑、换心情、工程读写', { skip: !JSDOM && '未安装 jsdom' }, async () => {
  const { w, el, click, saved, ctx } = open();
  assert.equal(w.document.documentElement.dataset.ready, 'true');
  const chips = id => [...el(id).querySelectorAll('button')];
  assert.equal(chips('moods').length, 5); assert.equal(chips('rhythms').length, 4); assert.equal(chips('shapes').length, 5);
  assert.equal(el('groups').querySelectorAll('button').length, 81, 'every instrument is offered');
  assert.deepEqual(saved().parts.map(p => p.id), M.DEFAULT_PARTS);
  // Turning an instrument on adds it with a line of its own; turning it off keeps the line.
  const violin = [...el('groups').querySelectorAll('button')].find(b => b.textContent === '小提琴');
  violin.click(); assert.equal(saved().parts.length, 7); assert.ok(saved().parts.some(p => p.id === 'violin' && p.on && p.curve.length === 48));
  assert.ok([...el('legend').children].some(b => b.textContent === '小提琴'));
  violin.click(); assert.equal(saved().parts.find(p => p.id === 'violin').on, false); assert.equal(saved().parts.length, 7);
  // A shape applies to the instrument selected in the legend.
  [...el('legend').children].find(b => b.textContent === '钢琴').click(); assert.equal(el('activeName').textContent, '钢琴');
  chips('shapes').find(b => b.textContent === '波浪').click();
  const piano = saved().parts.find(p => p.id === 'piano'); assert.notEqual(piano.curve.join(), M.part(saved(), 'piano', 1).curve.join());
  // Dragging on the stage redraws the line of the selected instrument only.
  const before = saved().parts.map(p => p.curve.join());
  const canvas = el('curve'), ev = type => new w.MouseEvent(type, { clientX: 300, clientY: 200, bubbles: true });
  canvas.dispatchEvent(ev('pointerdown')); canvas.dispatchEvent(ev('pointerup'));
  const after = saved().parts.map(p => p.curve.join());
  assert.notEqual(after[0], before[0]); assert.deepEqual(after.slice(1), before.slice(1));
  // A new mood keeps the instruments and their lines.
  chips('moods').find(b => b.textContent === '夜航').click();
  assert.equal(saved().mood, 'night'); assert.deepEqual(saved().parts.map(p => p.curve.join()), after);
  const previous = JSON.stringify(saved().sections); click('again');
  assert.deepEqual(saved().parts.map(p => p.curve.join()), after); assert.notEqual(JSON.stringify(saved().sections), previous);
  click('reset'); assert.deepEqual(saved().parts.map(p => p.id), M.DEFAULT_PARTS);
  // Files: project round trip, rejection of damaged files, MIDI header.
  let blob; const read = b => new Promise(r => { const fr = new w.FileReader(); fr.onload = () => r(fr.result); fr.readAsText(b); });
  w.URL.createObjectURL = b => (blob = b, 'blob:x'); w.URL.revokeObjectURL = () => {}; w.HTMLAnchorElement.prototype.click = () => {};
  click('export-project'); const good = JSON.parse(await read(blob)); M.validate(good);
  await el('project-file').onchange({ target: { files: [{ size: 10, text: async () => JSON.stringify(good) }] } }); assert.deepEqual(saved(), good);
  await el('project-file').onchange({ target: { files: [{ size: 10, text: async () => '{"format":"nope"}' }] } }); assert.deepEqual(saved(), good); assert.match(el('status').textContent, /未能打开/);
  click('export-midi'); assert.match(await read(blob), /^MThd/);
  // Without Web Audio the page explains why instead of failing silently.
  click('play'); await new Promise(r => setTimeout(r, 20)); assert.match(el('status').textContent, /不支持 Web Audio/);
  w.close();
});
