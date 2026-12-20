/* Playback and export. `Mix` is pure and runs in Node as well, so exports can be
 * checked outside a browser; `player` only needs an AudioContext and a sample loader. */
const Engine = (() => {
  const M = typeof Music === 'undefined' ? require('./music.js') : Music;
  const RATE = 22050, VELOCITY = [.53, 1, 1.38], LOOKAHEAD = .22, TICK = 25;
  const patches = Object.fromEntries(M.PATCHES.map(p => [p.id, p]));

  // Each instrument keeps a few sampled roots; a note plays the nearest one, shifted at most a few semitones.
  // Drums sound at their own pitch; the timpani is tuned to the note.
  function rootOf(id, n) {
    const roots = patches[id].roots;
    return id !== 'drumtimpani' && patches[id].role === 'drum' ? roots[0] : roots.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a);
  }
  const sampleId = (id, n) => id + '-' + rootOf(id, n);
  /* Every sample a song can ask for, for warming the cache before playback. */
  function used(song) {
    const set = new Set();
    for (let at = 0; at < M.SECTIONS; at++) for (const part of M.render(song, at)) if (part) part.notes.forEach(c => { if (c) set.add(sampleId(part.patch, c.n)); });
    return [...set];
  }

  /* Sample source: inline base64 nodes when present, WAV files otherwise. */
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
    async wav(song, get) {
      const step = 60 / song.bpm / 4, span = M.STEPS * step, ratio = RATE / this.rate;
      const length = Math.ceil((span * M.SECTIONS + 3) * this.rate), L = new Float32Array(length), R = new Float32Array(length);
      for (let at = 0; at < M.SECTIONS; at++) for (const part of M.render(song, at)) {
        const gl = Math.cos((part.pan + 1) * Math.PI / 4), gr = Math.sin((part.pan + 1) * Math.PI / 4);
        for (let i = 0; i < M.STEPS; i++) {
          const cell = part.notes[i]; if (!cell) continue;
          const data = await get(sampleId(part.patch, cell.n)), rate = 2 ** ((cell.n - rootOf(part.patch, cell.n)) / 12);
          const offset = Math.round((at * span + i * step) * this.rate), gain = part.volume * VELOCITY[cell.v] * .296;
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
    /* Standard MIDI File, format 0: 480 ticks per beat, one channel per instrument, drums on channel 10. */
    midi(song) {
      const tick = (b, i) => (b * M.STEPS + i) * 120, events = [], tempo = Math.round(60e6 / song.bpm);
      events.push({ t: 0, msg: [255, 81, 3, tempo >> 16 & 255, tempo >> 8 & 255, tempo & 255] });
      let channel = 0;
      for (const part of song.parts) {
        const patch = patches[part.id], drum = patch.role === 'drum', ch = drum ? 9 : channel++;
        events.push({ t: 0, msg: [192 | ch, drum ? 0 : patch.gm] });
        for (let at = 0; at < M.SECTIONS; at++) {
          const notes = M.render(song, at).find(p => p && p.patch === part.id); if (!notes) continue;
          const steps = []; notes.notes.forEach((c, i) => { if (c) steps.push(i); });
          steps.forEach((i, k) => {
            const hold = k + 1 < steps.length && steps[k + 1] - i <= 8 ? steps[k + 1] - i : 4, key = drum && part.id !== 'drumtimpani' ? patch.gm : notes.notes[i].n;
            events.push({ t: tick(at, i), msg: [144 | ch, key, [60, 92, 120][notes.notes[i].v]] }, { t: tick(at, i) + hold * 120, msg: [128 | ch, key, 0] });
          });
        }
      }
      events.sort((x, y) => x.t - y.t || (x.msg[0] & 240) - (y.msg[0] & 240));
      const vlq = n => { const b = [n & 127]; while (n >>= 7) b.unshift((n & 127) | 128); return b; };
      let last = 0; const data = [];
      for (const e of events) { data.push(...vlq(e.t - last), ...e.msg); last = e.t; }
      data.push(0, 255, 47, 0);
      const n = data.length;
      return new Uint8Array([77, 84, 104, 100, 0, 0, 0, 6, 77, 84, 114, 107, n >> 24 & 255, n >> 16 & 255, n >> 8 & 255, n & 255, ...data]);
    },
  };

  /* Live player. The song is read at every step, so a curve dragged while playing is heard on the next pass. */
  function player(ctx, load, song, onStep) {
    const master = ctx.createGain(); master.gain.value = 1.5;
    const compressor = ctx.createDynamicsCompressor(); compressor.threshold.value = -10; compressor.knee.value = 8; compressor.ratio.value = 5;
    const analyser = ctx.createAnalyser(); analyser.fftSize = 256;
    master.connect(compressor); compressor.connect(analyser); analyser.connect(ctx.destination);
    let playing = false, timer = null, epoch = 0, nextStep = 0, nextTime = 0, loop = 'song', buses = [];
    const active = new Set();
    // Parts are recomputed at every bar, so a curve dragged during playback is heard within a bar.
    let cached = null;
    const partsAt = (current, at, bar) => {
      if (!cached || cached.song !== current || cached.at !== at || cached.bar !== bar) cached = { song: current, at, bar, parts: M.render(current, at) };
      return cached.parts;
    };
    function rebuild(song) {
      if (buses.length === song.parts.length) return;
      buses.forEach(b => b.forEach(n => n.disconnect()));
      buses = song.parts.map(() => { const g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; g.connect(p || master); if (p) p.connect(master); return [g, p].filter(Boolean); });
    }
    function play(buffer, when, gain, i, pan) {
      const node = ctx.createBufferSource(), g = ctx.createGain(); node.buffer = buffer; g.gain.value = gain * .47; node.connect(g); g.connect(buses[i][0]);
      if (buses[i][1]) buses[i][1].pan.value = pan || 0;
      node.start(Math.max(when, ctx.currentTime)); active.add(node); node.onended = () => { node.disconnect(); g.disconnect(); active.delete(node); };
    }
    function schedule() {
      const current = song(), dur = 60 / current.bpm / 4, total = M.SECTIONS * M.STEPS;
      while (nextTime < ctx.currentTime + LOOKAHEAD) {
        const step = nextStep, time = nextTime, ticket = epoch, at = Math.floor(step / M.STEPS), local = step % M.STEPS;
        const parts = partsAt(current, at, Math.floor(local / 16));
        parts.forEach((part, i) => {
          const cell = part && part.notes[local]; if (!cell) return;
          load(sampleId(part.patch, cell.n)).then(buf => { if (playing && ticket === epoch && ctx.currentTime < time + .09) play(buf, time, part.volume * VELOCITY[cell.v], i, part.pan); }).catch(() => {});
        });
        setTimeout(() => { if (playing && ticket === epoch) onStep(step); }, Math.max(0, (time - ctx.currentTime) * 1000));
        nextTime += dur; nextStep++;
        if (nextStep >= total) { if (loop === 'song') { stop('播放完毕'); return; } nextStep = 0; }
      }
    }
    function pause() {
      playing = false; epoch++; clearInterval(timer); timer = null;
      // Notes still sounding are faded out over 40 ms.
      for (const node of active) { try { node.stop(ctx.currentTime + .05); } catch (e) {} }
      active.clear();
    }
    function stop(message) { pause(); nextStep = 0; onStep(-1, message); }
    async function start(from = 0) { rebuild(song()); nextStep = from; nextTime = ctx.currentTime + .12; playing = true; schedule(); timer = setInterval(schedule, TICK); }
    return { start, stop, pause, wave: data => analyser.getByteTimeDomainData(data), get playing() { return playing; }, get step() { return nextStep; } };
  }
  return { RATE, VELOCITY, sampleId, rootOf, used, loader, pcm, Mix, player };
})();
if (typeof module !== 'undefined') module.exports = Engine;
