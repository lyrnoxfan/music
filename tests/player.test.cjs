// The scheduler is driven against a fake AudioContext: no device, real timing.
const test = require('node:test'), assert = require('node:assert/strict');
const M = require('../blocks/music.js'), E = require('../blocks/engine.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
function fakeAudio() {
  const ctx = { currentTime: 0, destination: {}, starts: [] };
  const node = extra => Object.assign({ connect() {}, disconnect() {}, gain: { value: 0 }, pan: { value: 0 }, stop() {} }, extra);
  ctx.createGain = () => node(); ctx.createDynamicsCompressor = () => node({ threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 } });
  ctx.createAnalyser = () => node({ fftSize: 0, getByteTimeDomainData(a) { a.fill(128); } });
  ctx.createStereoPanner = () => node(); ctx.createBufferSource = () => node({ buffer: null, start(when) { ctx.starts.push(when); } });
  return ctx;
}
async function run(song, seconds) {
  const ctx = fakeAudio(), asked = [];
  const player = E.player(ctx, id => { asked.push(id); return Promise.resolve({ length: 100 }); }, () => song, () => {});
  await player.start(0);
  for (let i = 0; i < seconds * 5; i++) { ctx.currentTime += .2; await wait(28); }
  const count = ctx.starts.length; player.stop(); const after = ctx.starts.length;
  for (let i = 0; i < 3; i++) { ctx.currentTime += .2; await wait(28); }
  return { times: ctx.starts.slice(0, count), asked, silenced: ctx.starts.length === after };
}
test('音符落在十六分音符网格上，只请求这首歌用到的采样，停止后不再发声', async () => {
  const song = M.makeSong('rain', 19731, 'dance'), unit = 60 / song.bpm / 4, r = await run(song, 4);
  assert.ok(r.times.length > 20, 'voices ' + r.times.length);
  const origin = Math.min(...r.times);
  for (const t of r.times) assert.ok(Math.abs((t - origin) / unit - Math.round((t - origin) / unit)) < 1e-6, 'off grid ' + t);
  const allowed = new Set(E.used(song)); for (const id of r.asked) assert.ok(allowed.has(id), 'unexpected ' + id);
  assert.ok(r.silenced);
});
test('播放中拉低一件乐器的线，之后它就不再发声', async () => {
  const song = M.makeSong('rain', 19731, 'walk'), ctx = fakeAudio(), asked = [];
  const player = E.player(ctx, id => { asked.push(id); return Promise.resolve({ length: 100 }); }, () => song, () => {});
  try {
    await player.start(0);
    // The flute's line rises in the middle of the song, so give it time to get there.
    for (let i = 0; i < 25; i++) { ctx.currentTime += .2; await wait(28); }
    assert.ok(asked.some(id => id.startsWith('flute-')), 'the flute has played');
    const flute = song.parts.find(p => p.id === 'flute'); flute.curve = flute.curve.map(() => .02);
    // Notes already queued play out; from the next bar on, the flute stays silent.
    for (let i = 0; i < 3; i++) { ctx.currentTime += .2; await wait(28); }
    const before = asked.filter(id => id.startsWith('flute-')).length;
    for (let i = 0; i < 12; i++) { ctx.currentTime += .2; await wait(28); }
    assert.equal(asked.filter(id => id.startsWith('flute-')).length, before);
    assert.ok(asked.length > before, 'the other instruments keep playing');
  } finally { player.stop(); }
});
