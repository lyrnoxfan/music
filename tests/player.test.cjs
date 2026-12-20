// The scheduler is driven against a fake AudioContext: no device, real timing.
const test = require('node:test'), assert = require('node:assert/strict');
const M = require('../blocks/music.js'), E = require('../blocks/engine.js');
const wait = ms => new Promise(r => setTimeout(r, ms));

function fakeAudio() {
  const ctx = { currentTime: 0, destination: {}, starts: [] };
  const node = extra => Object.assign({ connect() {}, disconnect() {}, gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} } }, extra);
  ctx.createGain = () => node(); ctx.createDynamicsCompressor = () => node({ threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 } });
  ctx.createAnalyser = () => node({ fftSize: 0, getByteTimeDomainData(a) { a.fill(128); }, getFloatTimeDomainData(a) { a.fill(0); } });
  ctx.createStereoPanner = () => node({ pan: { value: 0 } });
  ctx.createBufferSource = () => { const n = node({ buffer: null, start(when) { ctx.starts.push(when); } }); return n; };
  return ctx;
}
async function run(project, loop, from) {
  const ctx = fakeAudio(), asked = [];
  const player = E.player(ctx, id => { asked.push(id); return Promise.resolve({ length: 100 }); }, () => project, () => {});
  player.setLoop(loop, 16, 32); await player.start(from);
  for (let i = 0; i < 30; i++) { ctx.currentTime += .2; await wait(28); }
  const count = ctx.starts.length; player.stop(); const after = ctx.starts.length;
  for (let i = 0; i < 4; i++) { ctx.currentTime += .05; await wait(28); }
  return { times: ctx.starts.slice(0, count), asked, silenced: ctx.starts.length === after };
}

test('整首播放：音符落在十六分音符网格上，停止后不再发声', async () => {
  const song = M.makeSong('rain', 19731), unit = 60 / song.bpm / 4, r = await run(song, 'song', 0);
  assert.ok(r.times.length > 40, 'voices ' + r.times.length);
  const origin = Math.min(...r.times);
  for (const t of r.times) assert.ok(Math.abs((t - origin) / unit - Math.round((t - origin) / unit)) < 1e-6, 'off grid ' + t);
  assert.ok(r.silenced);
  assert.ok(r.asked.every(id => /^[\w]+-\d+$/.test(id)));
});
test('单小节循环只请求这一小节用到的采样', async () => {
  const song = M.makeSong('rain', 19731), whole = await run(song, 'song', 0);
  const expected = new Set(); song.blocks[0].tracks.forEach(t => t.notes.slice(16, 32).forEach(c => { if (c) expected.add(E.sampleId(t.patch, c.n)); }));
  const bar = await run(song, 'bar', 16);
  assert.ok(bar.times.length > 30, 'bar voices ' + bar.times.length);
  for (const id of bar.asked) assert.ok(expected.has(id), 'unexpected ' + id);
  assert.ok(new Set(bar.asked).size >= 4, 'a bar uses several instruments');
  // The bar has fewer notes than were requested, so it came round more than once.
  const notesInBar = [...expected].length && song.blocks[0].tracks.reduce((n, t) => n + t.notes.slice(16, 32).filter(Boolean).length, 0);
  assert.ok(bar.asked.length > notesInBar * 1.5, `looped: ${bar.asked.length} requests for ${notesInBar} notes`);
});
