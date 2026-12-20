const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const M = require('../blocks/music.js'), E = require('../blocks/engine.js');
const root = path.join(__dirname, '..');
const raw = id => E.pcm(fs.readFileSync(path.join(root, 'samples', id + '.wav')));
const seeds = mood => Array.from({ length: 60 }, (_, i) => M.makeSong(mood, (Math.imul(i + 1, 2654435761) >>> 0)));

test('同一组数字得到同一首歌，工程可完整往返', () => {
  for (const mood of Object.keys(M.MOODS)) for (const song of seeds(mood).slice(0, 12)) {
    assert.deepEqual(M.makeSong(mood, song.seed), song);
    assert.deepEqual(M.validate(JSON.parse(JSON.stringify(song))), song);
  }
  assert.notDeepEqual(M.makeSong('rain', 1).blocks, M.makeSong('rain', 2).blocks);
});
test('旋律达到原曲的和声与留白水平，末音落回主音', () => {
  for (const mood of Object.keys(M.MOODS)) {
    let all = 0, beat = 0, rest = 0, cells = 0, n = 0;
    for (const song of seeds(mood)) for (const b of song.blocks) {
      const lead = b.tracks[0].notes, last = lead.findLastIndex(Boolean);
      assert.ok(lead.every(c => !c || (Number.isInteger(c.n) && c.n >= 36 && c.n <= 86)));
      if (last < 0) { assert.equal(b.role, 'break'); continue; }
      assert.equal(lead[last].n % 12, song.tonic % 12, `${mood} ${b.role}`);
      const q = M.chordToneRate(b, song); all += q.all; beat += q.beat; rest += lead.filter(c => !c).length; cells += M.STEPS; n++;
    }
    assert.ok(all / n >= .6, `${mood} 和弦音 ${(all / n).toFixed(2)}`); // workshop melodies: 67%
    assert.ok(beat / n >= .7, `${mood} 强拍和弦音 ${(beat / n).toFixed(2)}`); // workshop: 73%
    assert.ok(rest / cells >= .5 && rest / cells <= .75, `${mood} 留空 ${(rest / cells).toFixed(2)}`); // workshop: 58%
  }
});
test('伴奏的每个音都属于当前小节的和弦', () => {
  for (const mood of Object.keys(M.MOODS)) for (const song of seeds(mood).slice(0, 20)) for (const b of song.blocks) {
    const chords = M.chords(b, song);
    for (const ti of [1, 3, 4, 5]) b.tracks[ti].notes.forEach((c, i) => {
      if (!c) return;
      const ch = chords[Math.floor(i / 16)];
      assert.ok([0, ch.third, 7].includes((((c.n - ch.root) % 12) + 12) % 12), `${mood} ${M.TRACKS[ti].id}`);
    });
    for (const ti of [6, 7, 8]) assert.ok(b.tracks[ti].notes.every(c => !c || c.n === 36));
  }
});
test('角色决定织体：间奏无旋律无鼓，副歌鼓组齐全，尾音是主音长音', () => {
  const song = M.makeSong('sunny', 77);
  const by = role => song.blocks.find(b => b.role === role) || M.makeBlock(song, role, 5);
  const has = (b, ti) => b.tracks[ti].notes.some(Boolean);
  assert.equal(has(by('break'), 0), false); assert.equal(has(by('break'), 6), false);
  assert.equal(has(by('chorus'), 6), true); assert.equal(has(by('chorus'), 7), true);
  assert.equal(has(by('intro'), 6) && has(by('intro'), 7), false);
  const outro = by('outro'), last = outro.tracks[0].notes.findLastIndex(Boolean);
  assert.ok(last >= 112 && outro.tracks[0].notes[last].n % 12 === song.tonic % 12);
  assert.equal(outro.tracks[6].notes.slice(96).some(Boolean), false);
});
test('损坏的工程文件会被拒绝', () => {
  const song = M.makeSong('rain', 3);
  for (const damage of [s => { s.format = 'x'; }, s => { s.mood = 'nope'; }, s => { s.bpm = 0; }, s => { s.blocks = []; }, s => { s.blocks[0].tracks[0].notes[0] = { n: 999, v: 1 }; }, s => { s.blocks[0].tracks[0].notes[0] = { n: 60, v: 7 }; }, s => { s.blocks[0].role = 'solo'; }]) {
    const copy = JSON.parse(JSON.stringify(song)); damage(copy); assert.throws(() => M.validate(copy));
  }
  assert.deepEqual(M.validate(JSON.parse(JSON.stringify(song))), song);
});
test('采样库完整且互不重复，每个音高都能找到采样', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'samples', 'manifest.json')));
  assert.equal(manifest.sampleCount, manifest.uniqueSamples);
  for (const id of ['felt-60', 'bass-36', 'hat-36']) assert.ok(manifest.files.some(f => f.id === id));
  for (const [patch, lo, hi] of [['felt', 48, 86], ['bass', 36, 58], ['hat', 36, 36]]) for (let n = lo; n <= hi; n++) assert.ok(Math.abs(n - E.rootOf(patch, n)) <= 1, `${patch} ${n}`);
});
test('WAV 与 MIDI 导出可渲染', async () => {
  const song = M.makeSong('lift', 19731), get = id => Promise.resolve(raw(id));
  const wav = await E.Mix.wav(song, get), v = new DataView(wav.buffer), n = (wav.length - 44) / 2;
  assert.equal(v.getUint32(24, true), 44100); assert.equal(v.getUint16(22, true), 2);
  let peak = 0, energy = 0; for (let i = 0; i < n; i++) { const a = Math.abs(v.getInt16(44 + i * 2, true)) / 32767; peak = Math.max(peak, a); energy += a * a; }
  assert.ok(peak > .89 && peak <= .91, 'peak ' + peak); assert.ok(energy / n > .004, 'too quiet');
  const midi = E.Mix.midi(song); assert.equal([...midi.slice(0, 4)].join(','), '77,84,104,100');
  assert.ok([...midi].includes(153) && [...midi].includes(137), 'note on / off present');
});
