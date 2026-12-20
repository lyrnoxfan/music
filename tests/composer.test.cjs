const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const S = require('../blocks/composer.js'), A = require('../blocks/player.js'), T = require('../blocks/themes.js');
const root = path.join(__dirname, '..'), raw = id => A.decode(fs.readFileSync(path.join(root, 'samples', id + '.wav')));
const songs = () => S.MOODS.flatMap(m => S.RHYTHMS.map((r, i) => S.create(m.id, r.id, 19731 + i * 7919)));

test('所有心情和节奏生成确定的完整作品，可保存后重新打开', () => {
  for (const song of songs()) {
    assert.deepEqual(S.create(song.mood, song.rhythm, song.seed), song);
    assert.deepEqual(S.validate(JSON.parse(JSON.stringify(song))), song);
    assert.ok(S.duration(song) > 35 && S.duration(song) < 130);
    assert.equal(S.render(song).length, 6);
  }
  assert.notDeepEqual(S.create('sunny', 'gentle', 1), S.create('sunny', 'gentle', 2));
});

test('旋律保留完整手写音型，所有伴奏音都在当前和弦里', () => {
  for (const song of songs()) for (let at = 0; at < S.PHRASES; at++) {
    const part = S.section(song, at), theme = T[at === 3 || at === 5 ? song.bridge : song.theme], delta = song.tonic - theme.tonic;
    assert.ok(part.lead.notes.some(Boolean));
    part.lead.notes.forEach((cell, i) => { if (cell) assert.ok(Number.isInteger(cell.n) && cell.n >= 36 && cell.n <= 86); });
    if (at !== 2 && at !== 5) {
      const source = at % 2 ? theme.answer : theme.question, expected = source.map((n, i) => n ? i : null).filter(Number.isInteger);
      assert.equal(part.lead.notes.filter(Boolean).length, expected.length);
    }
    for (const role of ['harmony', 'answer', 'bass', 'pad']) part[role].notes.forEach((cell, i) => {
      if (!cell) return;
      const bar = Math.floor(i / 16), sourceBar = (at % 2 ? 4 : 0) + bar, root = theme.roots[sourceBar] + delta, third = theme.minor[sourceBar] ? 3 : 4;
      if (at === 5 && i >= 48) return;
      assert.ok([0, third, 7].includes((((cell.n - root) % 12) + 12) % 12), `${role} ${cell.n}`);
    });
    for (const role of ['kick', 'snare', 'hat']) assert.ok(part[role].notes.every(c => !c || c.n === 36));
  }
});

test('开头克制，高潮鼓组齐全，尾声停在主音', () => {
  for (const song of songs()) {
    const sections = S.render(song), last = sections[5].lead.notes.findLastIndex(Boolean);
    assert.equal(sections[5].lead.notes[last].n % 12, ((song.tonic % 12) + 12) % 12);
    assert.equal(last, 48);
    assert.equal(sections[0].kick.notes.some(Boolean), false);
    assert.ok(sections[4].kick.notes.some(Boolean)); assert.ok(sections[4].snare.notes.some(Boolean));
    assert.equal(sections[5].kick.notes.some(Boolean), false);
  }
});

test('所有采样都存在，WAV 导出有声且峰值受控', async () => {
  for (const song of songs()) for (const id of A.used(song)) assert.ok(fs.existsSync(path.join(root, 'samples', id + '.wav')), id);
  const song = S.create('rain', 'swing', 19731), wav = await A.wav(song, id => Promise.resolve(raw(id))), v = new DataView(wav.buffer);
  assert.equal(v.getUint16(22, true), 2); assert.equal(v.getUint32(24, true), 44100);
  let peak = 0, energy = 0; for (let i = 0; i < (wav.length - 44) / 2; i++) { const x = Math.abs(v.getInt16(44 + i * 2, true)) / 32767; peak = Math.max(peak, x); energy += x * x; }
  assert.ok(peak >= .91 && peak <= .93, 'peak ' + peak); assert.ok(energy > 100);
});

test('损坏的曲谱被拒绝', () => {
  for (const mutate of [s => { s.mood = 'x'; }, s => { s.bpm = 999; }, s => { s.voices.lead = 'nope'; }, s => { s.title = 'x'.repeat(100); }]) { const s = S.create('sunny', 'gentle', 7); mutate(s); assert.throws(() => S.validate(s)); }
});
