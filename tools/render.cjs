// Render a generated song to WAV without a browser.
//     node tools/render.cjs out.wav [mood: sunny|rain|night|lift|slow] [seed]
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..'), M = require(path.join(root, 'blocks/music.js')), E = require(path.join(root, 'blocks/engine.js'));
const [out, mood = 'rain', seed = '19731'] = process.argv.slice(2);
if (!out) { console.error('用法：node tools/render.cjs 输出.wav [心情] [数字种子]'); process.exit(1); }
const song = M.makeSong(mood, Number(seed) >>> 0);
E.Mix.wav(song, id => Promise.resolve(E.pcm(fs.readFileSync(path.join(root, 'samples', id + '.wav'))))).then(bytes => {
  fs.writeFileSync(out, bytes);
  console.log(`${M.MOODS[song.mood].name} · ${song.bpm} BPM · ${song.blocks.length} 段 -> ${out}`);
});
