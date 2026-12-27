const AudioEngine = (() => {
  const S = typeof Song === 'undefined' ? require('./composer.js') : Song;
  const RATE = 22050;
  const bank = typeof SampleBank !== 'undefined' ? SampleBank : require('../samples/manifest.js');
  const patches = Object.fromEntries(bank.patches.map(p => [p.id, p]));
  const rootOf = (id, n) => patches[id].roots.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a);
  const sampleId = (id, n) => id + '-' + rootOf(id, n);
  function decode(bytes) {
    const out = new Float32Array((bytes.length - 44) / 2);
    for (let i = 0; i < out.length; i++) { const n = bytes[44 + i * 2] + bytes[45 + i * 2] * 256; out[i] = (n > 32767 ? n - 65536 : n) / 32768; }
    return out;
  }
  function used(song) {
    const ids = new Set();
    S.render(song).forEach(part => Object.values(part).forEach(track => track.notes.forEach(c => { if (c) ids.add(sampleId(track.patch, c.n)); })));
    return [...ids];
  }

  function sampleLoader(ctx, fetcher) {
    const cache = new Map();
    return function sample(id) {
      if (cache.has(id)) return cache.get(id);
      const promise = fetcher(id).then(async response => {
        if (!response.ok) throw Error('音色加载失败');
        const pcm = decode(new Uint8Array(await response.arrayBuffer())), buffer = ctx.createBuffer(1, pcm.length, RATE);
        buffer.copyToChannel(pcm, 0); return buffer;
      }).catch(error => {
        cache.delete(id);
        throw error;
      });
      cache.set(id, promise);
      return promise;
    };
  }

  function create(song, fetcher, hooks = {}) {
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    const master = ctx.createGain(), compressor = ctx.createDynamicsCompressor(), analyser = ctx.createAnalyser();
    master.gain.value = .95; compressor.threshold.value = -14; compressor.knee.value = 10; compressor.ratio.value = 4; analyser.fftSize = 256;
    master.connect(compressor); compressor.connect(analyser); analyser.connect(ctx.destination);
    const sample = sampleLoader(ctx, fetcher), active = new Set(), mix = S.render(song), step = 60 / song.bpm / 4;
    let playing = false, epoch = 0, timer = null, startAt = 0, elapsed = 0, next = 0;
    function silence() {
      for (const voice of active) { try { voice.gain.gain.cancelScheduledValues(ctx.currentTime); voice.gain.gain.setTargetAtTime(0, ctx.currentTime, .012); voice.source.stop(ctx.currentTime + .08); } catch {} }
      active.clear();
    }
    function voice(buffer, at, track, cell) {
      if (active.size >= 40) return;
      const source = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
      source.buffer = buffer; source.playbackRate.value = 2 ** ((cell.n - rootOf(track.patch, cell.n)) / 12);
      gain.gain.value = track.volume * [.55, 1, 1.35][cell.v] * .5; pan.pan.value = track.pan;
      source.connect(gain); gain.connect(pan); pan.connect(master);
      const item = { source, gain }; active.add(item); source.onended = () => { active.delete(item); source.disconnect(); gain.disconnect(); pan.disconnect(); };
      source.start(Math.max(at, ctx.currentTime));
    }
    function schedule(ticket) {
      if (!playing || ticket !== epoch) return;
      while (next < S.PHRASES * S.STEPS && startAt + next * step < ctx.currentTime + .22) {
        const section = Math.floor(next / S.STEPS), local = next % S.STEPS, at = startAt + next * step;
        for (const track of Object.values(mix[section])) {
          const cell = track.notes[local]; if (!cell) continue;
          sample(sampleId(track.patch, cell.n)).then(buffer => { if (playing && ticket === epoch && ctx.currentTime < at + .1) voice(buffer, at, track, cell); }).catch(e => hooks.onError?.(e.message));
        }
        next++;
      }
      if (next >= S.PHRASES * S.STEPS && ctx.currentTime >= startAt + S.PHRASES * S.STEPS * step + .8) stop('播放完毕');
    }
    async function prepare() { await ctx.resume(); await Promise.all(used(song).map(sample)); }
    function begin(ticket) {
      playing = true;
      if (elapsed >= S.duration(song)) elapsed = 0;
      startAt = ctx.currentTime + .08 - elapsed;
      next = Math.ceil(elapsed / step);
      timer = setInterval(() => schedule(ticket), 25);
      schedule(ticket);
    }
    async function play() {
      if (playing) { pause(); return false; }
      const ticket = ++epoch;
      await ctx.resume();
      if (ticket !== epoch) return false;
      begin(ticket);
      return true;
    }
    function pause() {
      epoch++;
      if (!playing) return;
      elapsed = Math.max(0, Math.min(S.duration(song), ctx.currentTime - startAt));
      playing = false;
      clearInterval(timer);
      silence();
    }
    function stop(message) { playing = false; epoch++; clearInterval(timer); silence(); elapsed = 0; hooks.onEnd?.(message); }
    function seek(fraction) { const was = playing; if (was) pause(); elapsed = clamp01(fraction) * S.duration(song); if (was && fraction < 1) begin(++epoch); return elapsed; }
    function dispose() { stop(); ctx.close(); }
    return { prepare, play, pause, stop, seek, dispose, ctx, analyser, get playing() { return playing; }, get elapsed() { return playing ? Math.max(0, ctx.currentTime - startAt) : elapsed; }, get duration() { return S.duration(song); } };
  }
  const clamp01 = n => Math.max(0, Math.min(1, n));

  /* Offline WAV mix, used by the download button and reproducible tests. */
  async function wav(song, get) {
    const rate = 44100, step = 60 / song.bpm / 4, length = Math.ceil((S.duration(song) + 2.5) * rate), L = new Float32Array(length), R = new Float32Array(length);
    for (const [i, section] of S.render(song).entries()) for (const track of Object.values(section)) for (let s = 0; s < S.STEPS; s++) {
      const cell = track.notes[s]; if (!cell) continue;
      const id = sampleId(track.patch, cell.n), data = await get(id), playback = 2 ** ((cell.n - rootOf(track.patch, cell.n)) / 12), offset = Math.round((i * S.STEPS + s) * step * rate);
      const gl = Math.cos((track.pan + 1) * Math.PI / 4), gr = Math.sin((track.pan + 1) * Math.PI / 4), gain = track.volume * [.55, 1, 1.35][cell.v] * .5;
      for (let j = 0; offset + j < length; j++) { const x = j * RATE / rate * playback, k = Math.floor(x); if (k + 1 >= data.length) break; const v = (data[k] + (data[k + 1] - data[k]) * (x - k)) * gain; L[offset + j] += v * gl; R[offset + j] += v * gr; }
    }
    let peak = 0; for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    const gain = peak ? .92 / peak : 1, bytes = new Uint8Array(44 + length * 4), v = new DataView(bytes.buffer), str = (at, text) => bytes.set(new TextEncoder().encode(text), at);
    str(0, 'RIFF'); v.setUint32(4, bytes.length - 8, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, length * 4, true);
    for (let i = 0; i < length; i++) { v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i] * gain)) * 32767, true); v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i] * gain)) * 32767, true); }
    return bytes;
  }
  return { sampleLoader, create, used, wav, decode, sampleId, rootOf, patches };
})();
if (typeof module !== 'undefined') module.exports = AudioEngine;
