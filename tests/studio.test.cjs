// DOM flow test. Needs jsdom:  npm install --no-save jsdom   (or set JSDOM_PATH=/path/to/node_modules)
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { try { ({ JSDOM } = require(path.join(process.env.JSDOM_PATH || '', 'jsdom'))); } catch { JSDOM = null; } }
const root = path.join(__dirname, '..');
const open = () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), { url: 'https://studio.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.HTMLCanvasElement.prototype.getContext = () => ({ clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} });
  for (const f of ['music', 'engine', 'app']) vm.runInContext(fs.readFileSync(path.join(root, 'blocks', f + '.js'), 'utf8'), dom.getInternalVMContext());
  return { w, el: id => w.document.getElementById(id), click: id => w.document.getElementById(id).click(), saved: () => JSON.parse(w.localStorage.getItem('echo-blocks-project')) };
};

test('界面流程：编辑、撤销、段落编排、工程读写', { skip: !JSDOM && '未安装 jsdom' }, async () => {
  const { w, el, click, saved } = open();
  assert.equal(w.document.documentElement.dataset.ready, 'true');
  assert.ok(saved().blocks.length >= 5);
  const cell = () => el('grid').querySelector('.steps button');
  const leadBefore = JSON.stringify(saved().blocks[0].tracks[0].notes);
  cell().click(); assert.notEqual(JSON.stringify(saved().blocks[0].tracks[0].notes), leadBefore);
  click('undo'); assert.equal(JSON.stringify(saved().blocks[0].tracks[0].notes), leadBefore);
  click('redo'); assert.notEqual(JSON.stringify(saved().blocks[0].tracks[0].notes), leadBefore);
  // Every block keeps nine tracks of sixteen-step bars.
  el('blocks').children[1].querySelector('button').click(); assert.equal(el('blocks').children[1].querySelector('button').getAttribute('aria-pressed'), 'true');
  const figures = saved().blocks[1].tracks[0].notes.map(c => c && c.n % 2).join();
  click('reharm'); assert.equal(el('undo').disabled, false); assert.equal(saved().blocks[1].tracks[0].notes.length, 128);
  const rhythm = JSON.stringify(saved().blocks[1].tracks[0].notes.map(c => c && c.v)); const prog = JSON.stringify(saved().blocks[1].prog); click('reharm'); assert.notEqual(JSON.stringify(saved().blocks[1].prog), prog); assert.equal(JSON.stringify(saved().blocks[1].tracks[0].notes.map(c => c && c.v)), rhythm, '换和弦保留旋律的节奏');
  el('palette').children[2].click(); assert.equal(saved().blocks.length, 7); assert.equal(saved().blocks[2].role, 'chorus');
  el('blocks').children[2].querySelectorAll('.tools button')[1].click(); assert.equal(saved().blocks[1].role, 'chorus');
  el('blocks').children[6].querySelectorAll('.tools button')[3].click(); assert.equal(saved().blocks.length, 6);
  while (saved().blocks.length > 1) el('blocks').children[1].querySelectorAll('.tools button')[3].click();
  assert.equal(saved().blocks.length, 1); assert.ok(el('palette').children[0].disabled === false);
  el('tempo').value = '140'; el('tempo').onchange({ target: el('tempo') }); assert.equal(saved().bpm, 140);
  el('tempo').value = '999'; el('tempo').onchange({ target: el('tempo') }); assert.equal(saved().bpm, 180);
  click('clear-bar'); assert.ok(saved().blocks[0].tracks.every(t => t.notes.slice(0, 16).every(c => c === null)));
  // Project round trip through export and import, and rejection of damaged files.
  const read = (b, how) => new Promise(r => { const fr = new w.FileReader(); fr.onload = () => r(fr.result); fr['readAs' + how](b); });
  let blob; w.URL.createObjectURL = b => (blob = b, 'blob:x'); w.URL.revokeObjectURL = () => {}; w.HTMLAnchorElement.prototype.click = () => {};
  click('export-project'); assert.equal(blob.type, 'application/json');
  const good = JSON.parse(await read(blob, 'Text')); require('../blocks/music.js').validate(good);
  await el('project-file').onchange({ target: { files: [{ size: 10, text: async () => JSON.stringify(good) }] } }); assert.deepEqual(saved(), good);
  await el('project-file').onchange({ target: { files: [{ size: 10, text: async () => '{"format":"nope"}' }] } }); assert.deepEqual(saved(), good);
  click('export-midi'); assert.equal(blob.type, 'audio/midi'); assert.equal([...new Uint8Array(await read(blob, 'ArrayBuffer'))].slice(0, 4).join(','), '77,84,104,100');
  el('moods').children[3].click(); assert.equal(saved().mood, 'lift'); assert.equal(el('undo').disabled, false);
  click('undo'); assert.equal(saved().mood, good.mood);
  click('record'); assert.equal(el('record').getAttribute('aria-pressed'), 'true');
  assert.equal(el('grid').querySelectorAll('.track').length, 9); assert.equal(el('grid').querySelectorAll('.step').length, 144);
  w.close();
});

test('单文件版不联网也能解码出与源文件一致的采样', { skip: !JSDOM && '未安装 jsdom' }, async () => {
  const { execFileSync } = require('node:child_process'), os = require('node:os');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'echo-')), 'echo-blocks.html');
  execFileSync(process.execPath, [path.join(root, 'tools/offline.cjs'), file]);
  const html = fs.readFileSync(file, 'utf8');
  assert.ok(!/src="\.?\//.test(html) && !/href="\.?\//.test(html), 'no external references');
  const dom = new JSDOM(html, { url: 'file:///echo-blocks.html', runScripts: 'outside-only', pretendToBeVisual: true }), w = dom.window;
  w.HTMLCanvasElement.prototype.getContext = () => ({ clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} });
  const ctx = dom.getInternalVMContext();
  for (const s of w.document.querySelectorAll('script:not([type])')) vm.runInContext(s.textContent, ctx);
  const decoded = await vm.runInContext("Engine.loader(() => Promise.reject(Error('联网了')), Engine.pcm).load('felt-60')", ctx);
  assert.deepEqual([...decoded.slice(0, 2000)], [...require('../blocks/engine.js').pcm(fs.readFileSync(path.join(root, 'samples/felt-60.wav'))).slice(0, 2000)]);
  assert.equal(decoded.length, 46305);
  assert.equal(w.document.documentElement.dataset.ready, 'true');
  w.close(); fs.rmSync(path.dirname(file), { recursive: true, force: true });
});
