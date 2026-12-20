/* Playback and export. The mixer chain and levels are the workshop's own:
 * per-voice gain = track volume x velocity x .47, master .63, then a gentle compressor.
 * `Mix` is pure and runs in Node as well, so exports can be checked outside a browser. */
const Engine = (() => {
  const M = typeof Music === 'undefined' ? require('./music.js') : Music;
  const RATE = 22050, VELOCITY = [.53, 1, 1.38], LOOKAHEAD = .22, TICK = 25;
  // Sampled roots: melodic patches from C3, bass from C2, every other semitone.
  const LOW = { bass: 36 }, HIGH = { bass: 58 };
  const rootOf = (patch, n) => {
    if (M.DRUMS.includes(patch)) return 36;
    const low = LOW[patch] ?? 48, high = HIGH[patch] ?? 86, near = n + (n % 2 ? 1 : 0);
    return Math.min(high, Math.max(low, near));
  };
  const sampleId = (patch, n) => patch + '-' + rootOf(patch, n);
  function used(project) {
    const set = new Set();
    for (const b of project.blocks) b.tracks.forEach(t => t.notes.forEach(c => { if (c) set.add(sampleId(t.patch, c.n)); }));
    return [...set];
  }

  /* Sample source: inline base64 nodes in the offline edition, WAV files otherwise. */
  function loader(fetchImpl, decode) {
    const cache = new Map();
    const load = id => {
      if (!cache.has(id)) cache.set(id, (async () => {
        const node = typeof document !== 'undefined' && document.getElementById('s-' + id);
        let bytes;
        if (node) {
          const binary = atob(node.textContent.trim()); bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        } else {
          const res = await fetchImpl('samples/' + id + '.wav');
          if (!res.ok) throw Error('找不到音色采样 ' + id);
          bytes = new Uint8Array(await res.arrayBuffer());
        }
        return decode(bytes);
      })().catch(err => { cache.delete(id); throw err; }));
      return cache.get(id);
    };
    return { load, cache };
  }
  const pcm = bytes => {
    const data = new Float32Array((bytes.length - 44) / 2);
    for (let i = 0; i < data.length; i++) { const n = bytes[44 + 2 * i] + 256 * bytes[45 + 2 * i]; data[i] = (n >= 32768 ? n - 65536 : n) / 32768; }
    return data;
  };

  const Mix = {
    rate: 44100,
    /* Interleaved 16-bit stereo WAV of the whole song, normalised to a .9 peak. */
    async wav(project, get) {
      const step = 60 / project.bpm / 4, span = M.STEPS * step, ratio = RATE / this.rate;
      const length = Math.ceil((span * project.blocks.length + 3) * this.rate), L = new Float32Array(length), R = new Float32Array(length);
      for (const [b, block] of project.blocks.entries()) for (const [ti, t] of block.tracks.entries()) {
        if (t.mute) continue;
        const pan = M.TRACKS[ti].pan, gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
        for (let i = 0; i < M.STEPS; i++) {
          const cell = t.notes[i]; if (!cell) continue;
          const data = await get(sampleId(t.patch, cell.n)), rate = 2 ** ((cell.n - rootOf(t.patch, cell.n)) / 12);
          const offset = Math.round((b * span + i * step) * this.rate), gain = t.volume * VELOCITY[cell.v] * .296;
          const count = Math.min(length - offset, Math.ceil(data.length / ratio / rate));
          for (let j = 0; j < count; j++) {
            const x = j * ratio * rate, k = Math.floor(x);
            if (k + 1 >= data.length) break;
            const v = (data[k] * (1 - (x - k)) + data[k + 1] * (x - k)) * gain;
            L[offset + j] += v * gl; R[offset + j] += v * gr;
          }
        }
      }
      let peak = 0; for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
      const gain = peak ? .9 / peak : 1, out = new Uint8Array(44 + length * 4), v = new DataView(out.buffer);
      const str = (i, s) => out.set(new TextEncoder().encode(s), i);
      str(0, 'RIFF'); v.setUint32(4, 36 + length * 4, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
      v.setUint32(24, this.rate, true); v.setUint32(28, this.rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, length * 4, true);
      for (let i = 0; i < length; i++) { v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i] * gain)) * 32767, true); v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i] * gain)) * 32767, true); }
      return out;
    },
    /* Standard MIDI File, format 0: 480 ticks per beat, drums on channel 10. */
    midi(project) {
      const PROGRAM = { felt: 0, wood: 13, glass: 9, pluck: 24, bass: 32, air: 19 }, KEY = { kick: 36, snare: 38, hat: 42 };
      const tick = (b, i) => (b * M.STEPS + i) * 120, events = [], tempo = Math.round(60e6 / project.bpm);
      events.push({ t: 0, msg: [255, 81, 3, tempo >> 16 & 255, tempo >> 8 & 255, tempo & 255] });
      project.blocks.forEach((b, bi) => b.tracks.forEach((t, ti) => {
        if (t.mute) return;
        const drum = M.DRUMS.includes(t.patch), ch = drum ? 9 : ti, steps = [];
        t.notes.forEach((c, i) => { if (c) steps.push(i); });
        events.push({ t: tick(bi, 0), msg: [192 | ch, drum ? 0 : PROGRAM[t.patch]] });
        steps.forEach((i, k) => {
          const hold = k + 1 < steps.length && steps[k + 1] - i <= 8 ? steps[k + 1] - i : 4, key = drum ? KEY[t.patch] : t.notes[i].n;
          events.push({ t: tick(bi, i), msg: [144 | ch, key, [60, 92, 120][t.notes[i].v]] }, { t: tick(bi, i) + hold * 120, msg: [128 | ch, key, 0] });
        });
      }));
      events.sort((x, y) => x.t - y.t);
      const vlq = n => { const b = [n & 127]; while (n >>= 7) b.unshift((n & 127) | 128); return b; };
      let last = 0; const data = [];
      for (const e of events) { data.push(...vlq(e.t - last), ...e.msg); last = e.t; }
      data.push(0, 255, 47, 0);
      const n = data.length;
      return new Uint8Array([77, 84, 104, 100, 0, 0, 0, 6, 77, 84, 114, 107, n >> 24 & 255, n >> 16 & 255, n >> 8 & 255, n & 255, ...data]);
    },
  };

  /* Live player. `project()` is read at every step, so grid edits join on the next pass. */
  function player(ctx, load, project, onStep) {
    const master = ctx.createGain(); master.gain.value = 1.5; // .63 x 2.4: measured song peaks then stay below .7
    const compressor = ctx.createDynamicsCompressor(); compressor.threshold.value = -10; compressor.knee.value = 8; compressor.ratio.value = 5;
    const analyser = ctx.createAnalyser(); analyser.fftSize = 256;
    master.connect(compressor); compressor.connect(analyser); analyser.connect(ctx.destination);
    let bus = null, playing = false, timer = null, epoch = 0, nextStep = 0, nextTime = 0, loop = 'song', range = [0, 1];
    const active = new Set(), inflight = new Set();
    const total = () => project().blocks.length * M.STEPS;
    function buses() {
      if (bus) bus.forEach(n => n.disconnect());
      bus = project().blocks[0].tracks.map((t, i) => { const g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; g.connect(p || master); if (p) { p.pan.value = M.TRACKS[i].pan || 0; p.connect(master); } return [g, p].filter(Boolean); });
    }
    function play(buffer, when, gain, i) {
      const node = ctx.createBufferSource(), g = ctx.createGain(); node.buffer = buffer; g.gain.value = gain * .47; node.connect(g); g.connect(bus[i][0]); node.start(Math.max(when, ctx.currentTime)); active.add(g); node.onended = () => { node.disconnect(); g.disconnect(); active.delete(g); };
    }
    function schedule() {
      const p = project(), steps = total(), dur = 60 / p.bpm / 4;
      while (nextTime < ctx.currentTime + LOOKAHEAD) {
        const step = nextStep, time = nextTime, ticket = epoch, block = Math.floor(step / M.STEPS), local = step % M.STEPS;
        if (loop === 'bar' && (local < range[0] || local >= range[1])) { /* skip outside the looped bar */ }
        else p.blocks[block] && p.blocks[block].tracks.forEach((t, i) => {
          const cell = t.notes[local]; if (!cell || t.mute) return;
          load(sampleId(t.patch, cell.n)).then(buf => { if (playing && ticket === epoch && ctx.currentTime < time + .09) play(buf, time, t.volume * VELOCITY[cell.v], i); }).catch(() => {});
        });
        setTimeout(() => { if (playing && ticket === epoch) onStep(step); }, Math.max(0, (time - ctx.currentTime) * 1000));
        nextTime += dur; nextStep++;
        if (loop === 'bar' && nextStep % M.STEPS >= range[1]) nextStep = nextStep - nextStep % M.STEPS + range[0];
        if (loop === 'block' && nextStep % M.STEPS === 0) nextStep -= M.STEPS;
        if (loop === 'song' && nextStep >= steps) { stop('播放完毕'); return; }
      }
    }
    function pause() {
      playing = false; epoch++; clearInterval(timer); timer = null;
      for (const g of active) { try { g.gain.setValueAtTime(g.gain.value, ctx.currentTime); g.gain.linearRampToValueAtTime(0, ctx.currentTime + .05); } catch (e) {} }
      for (const g of active) setTimeout(() => g.disconnect(), 80); active.clear();
    }
    function stop(message) { pause(); nextStep = 0; onStep(-1, message); }
    async function start(from) {
      if (playing) { pause(); return false; }
      const ticket = ++epoch; buses();
      nextStep = from; nextTime = ctx.currentTime + .12; playing = true; schedule(); timer = setInterval(schedule, TICK); return true;
    }
    function setLoop(mode, a, b) { loop = mode; range = [a, b]; }
    function setVolumes() { if (bus) project().blocks[0].tracks.forEach((t, i) => bus[i] && (bus[i][0].gain.value = t.volume)); }
    function wave(data) { analyser.getByteTimeDomainData(data); }
    function samplePeak() { const v = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(v); return v.reduce((m, x) => Math.max(m, Math.abs(x)), 0); }
    return { start, stop, pause, setLoop, setVolumes, samplePeak, wave, get playing() { return playing; }, get step() { return nextStep; } };
  }
  return { RATE, VELOCITY, sampleId, rootOf, used, loader, pcm, Mix, player };
})();
if (typeof module !== 'undefined') module.exports = Engine;
