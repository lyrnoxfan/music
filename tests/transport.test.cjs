const test = require('node:test');
const assert = require('node:assert/strict');
const Lab = require('../blocks/lab.js');

// Drive the scheduler deterministically, keeping Web Audio time separate from wall time.
function setup(t, notes, retrigger = false, fetcher) {
  const sources = [];
  const node = () => ({ connect() {}, disconnect() {}, pan: {}, threshold: {}, ratio: {},
    gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} } });
  class Context {
    currentTime = 0;
    createGain = node;
    createDynamicsCompressor = node;
    createStereoPanner = node;
    resume() {}
    createBuffer(_, length, sampleRate) {
      const data = new Float32Array(length);
      return { length, sampleRate, duration: length / sampleRate,
        copyToChannel: pcm => data.set(pcm), getChannelData: () => data };
    }
    createBufferSource() {
      const source = { ...node(), playbackRate: {}, start(at) { this.at = at; }, stop(end) { this.end = end; } };
      sources.push(source);
      return source;
    }
  }
  const original = global.window;
  global.window = { AudioContext: Context };
  let schedule;
  t.mock.method(global, 'setInterval', callback => { schedule = callback; });
  const state = { steps: notes.length, bpm: 60, retrigger, parts: [{ id: 'flute', on: true, notes }] };
  const response = { ok: true, arrayBuffer: async () => new ArrayBuffer(44144) };
  const player = Lab.player(state, fetcher || (async () => response), () => {});
  t.after(() => { player.stop(); global.window = original; });
  async function advance(time) {
    player.ctx.currentTime = time;
    schedule();
    await new Promise(resolve => setImmediate(resolve));
  }
  return { player, state, sources, advance, response };
}

test('重弹在下一格前收音，不延长异音，不跨过休止符', async t => {
  const { player, sources, advance } = setup(t, [64, 64, 67, null], true);
  await player.play();
  for (const time of [.4, .9, 1.4]) await advance(time);
  assert.equal(sources.length, 3);
  assert.ok(Math.abs(sources[1].at - sources[0].end - .012) < 1e-6);
  assert.equal(sources[1].end, sources[2].at);
  assert.equal(sources[2].end, 1.58);
  assert.ok(sources.every(s => !s.loop));
});

test('循环首尾同音连奏，开关实时切换，静音及时截断', async t => {
  const { player, sources, state, advance } = setup(t, [64, 64, 64, 64]);
  await player.play();
  for (const time of [.4, .9, 1.4, 1.9]) await advance(time);
  assert.equal(sources.length, 1);
  state.retrigger = true;
  await advance(2.4);
  assert.equal(sources.length, 2);
  assert.ok(sources[0].end < sources[1].at);
  state.retrigger = false;
  await advance(2.9);
  assert.equal(sources.length, 2);
  state.parts[0].on = false;
  await advance(3.4);
  assert.equal(sources[1].end, 3.58);
});

test('调速以已排定的下一拍为准，不跳格或追赶旧拍', async t => {
  const { player, sources, state, advance } = setup(t, [64, 67, 69, 72]);
  await player.play();
  await advance(.4);
  state.bpm = 120;
  await advance(.9);
  await advance(1.2);
  assert.deepEqual(sources.map(s => s.at.toFixed(2)), ['0.08', '0.58', '1.08', '1.33']);
});

test('加载中按停止，音色返回后也不会开始播放', async t => {
  let finish;
  const { player, sources, response } = setup(t, [64, null, null, null], false,
    () => new Promise(resolve => { finish = resolve; }));
  const pending = player.play();
  await new Promise(resolve => setImmediate(resolve));
  player.stop();
  finish(response);
  await pending;
  assert.equal(player.playing, false);
  assert.equal(sources.length, 0);
});
