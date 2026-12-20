const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const M = require('../blocks/music.js'), E = require('../blocks/engine.js');
const root = path.join(__dirname, '..'), bank = require('../samples/manifest.js');
const raw = id => E.pcm(fs.readFileSync(path.join(root, 'samples', id + '.wav')));
const songs = mood => Array.from({ length: 30 }, (_, i) => M.makeSong(mood, (Math.imul(i + 1, 2654435761) >>> 0), i % 2 ? 'dance' : 'walk'));
const flat = (song, id, value) => { const p = song.parts.find(x => x.id === id) || song.parts.push(M.part(song, id, 1)) && song.parts.at(-1); p.on = true; p.curve = p.curve.map(() => value); return p; };

test('同一组数字得到同一首歌，工程可完整往返，换旋律保留乐器', () => {
  for (const mood of Object.keys(M.MOODS)) for (const song of songs(mood).slice(0, 8)) {
    assert.deepEqual(M.makeSong(song.mood, song.seed, song.rhythm), song);
    assert.deepEqual(M.validate(JSON.parse(JSON.stringify(song))), song);
    const next = M.reseed(song, 99); assert.deepEqual(next.parts, song.parts); assert.notDeepEqual(next.sections, song.sections);
  }
});

test('旋律达到原曲的和声水平，每个整拍都落在和弦音上', () => {
  for (const mood of Object.keys(M.MOODS)) {
    let all = 0, beat = 0, n = 0;
    for (const song of songs(mood)) for (let at = 0; at < M.SECTIONS; at++) {
      const q = M.chordToneRate(song, at); if (!q) continue;
      all += q.all; beat += q.beat; n++;
      if (at === M.SECTIONS - 1) { const last = M.render(song, at).find(p => p && p.patch === 'flute').notes.findLastIndex(Boolean); assert.equal(M.render(song, at).find(p => p && p.patch === 'flute').notes[last].n % 12, song.tonic % 12); }
    }
    assert.ok(all / n >= .6, `${mood} 和弦音 ${(all / n).toFixed(2)}`);   // workshop melodies: 67%
    assert.ok(beat / n >= .95, `${mood} 强拍和弦音 ${(beat / n).toFixed(2)}`);
  }
});

test('每件乐器的音符都跟着自己的曲线走：线低音少，线高音多', () => {
  for (const patch of M.PATCHES) {
    const song = M.makeSong('rain', 19731, 'dance'), count = value => { flat(song, patch.id, value); return M.SECTIONS * 0 + Array.from({ length: M.SECTIONS }, (_, at) => M.render(song, at).find(p => p && p.patch === patch.id)).reduce((n, part) => n + part.notes.filter(Boolean).length, 0); };
    const low = count(.02), mid = count(.5), high = count(.96);
    assert.ok(low <= mid && mid <= high, `${patch.id}: ${low} ${mid} ${high}`);
    if (patch.role !== 'drum' || ['drumkick', 'drumhat', 'drumshaker', 'drumride'].includes(patch.id)) assert.ok(low < high, `${patch.id} does not follow its line: ${low} vs ${high}`);
  }
});

test('和声与低音乐器只弹当前小节的和弦音，打击乐音高固定', () => {
  for (const patch of M.PATCHES.filter(p => p.role !== 'lead')) {
    const song = M.makeSong('sunny', 77, 'walk'); flat(song, patch.id, .8);
    for (let at = 0; at < M.SECTIONS; at++) {
      const part = M.render(song, at).find(p => p && p.patch === patch.id), chords = M.chords(song, at);
      part.notes.forEach((c, i) => {
        if (!c) return;
        const ch = chords[Math.floor(i / 16)];
        if (patch.role === 'drum') assert.equal(c.n, patch.id === 'drumtimpani' ? Math.max(36, ch.root) : 36, `${patch.id} pitch`);
        else assert.ok([0, ch.third, 7].includes((((c.n - ch.root) % 12) + 12) % 12), `${patch.id} ${c.n} over ${ch.name}`);
      });
    }
  }
});

test('损坏的工程会被拒绝', () => {
  const song = M.makeSong('rain', 3, 'walk');
  for (const damage of [s => { s.format = 'x'; }, s => { s.mood = 'nope'; }, s => { s.bpm = 0; }, s => { s.parts = []; s.parts.push({ id: 'nope', on: true, curve: song.parts[0].curve }); }, s => { s.parts[0].curve[3] = 4; }, s => { s.parts[0].curve.pop(); }, s => { s.sections.pop(); }, s => { s.rhythm = 'x'; }]) {
    const copy = JSON.parse(JSON.stringify(song)); damage(copy); assert.throws(() => M.validate(copy));
  }
  assert.deepEqual(M.validate(JSON.parse(JSON.stringify(song))), song);
});

test('采样库完整：每件乐器的每个采样文件都在', () => {
  const ids = bank.files.map(f => f.id);
  assert.equal(new Set(ids).size, ids.length); assert.equal(bank.patches.length, 81);
  for (const patch of bank.patches) { assert.ok(patch.roots.length, patch.id); for (const r of patch.roots) assert.ok(ids.includes(patch.id + '-' + r), patch.id + '-' + r); }
  for (const id of ['flute', 'piano', 'drumkick', 'drumtimpani']) assert.equal(E.sampleId(id, 60), id + '-' + bank.patches.find(p => p.id === id).roots.reduce((a, b) => Math.abs(b - 60) < Math.abs(a - 60) ? b : a));
});

test('WAV 与 MIDI 可渲染', async () => {
  const song = M.makeSong('lift', 19731, 'dance'), get = id => Promise.resolve(raw(id));
  const wav = await E.Mix.wav(song, get), v = new DataView(wav.buffer), n = (wav.length - 44) / 2;
  assert.equal(v.getUint32(24, true), 44100); assert.equal(v.getUint16(22, true), 2);
  let peak = 0, energy = 0; for (let i = 0; i < n; i++) { const a = Math.abs(v.getInt16(44 + i * 2, true)) / 32767; peak = Math.max(peak, a); energy += a * a; }
  assert.ok(peak > .89 && peak <= .91, 'peak ' + peak); assert.ok(energy / n > .004, 'too quiet');
  const midi = E.Mix.midi(song); assert.equal([...midi.slice(0, 4)].join(','), '77,84,104,100');
  assert.ok([...midi].includes(153) && [...midi].includes(137), 'note on / off present');
  assert.ok(E.used(song).every(id => fs.existsSync(path.join(root, 'samples', id + '.wav'))));
});
