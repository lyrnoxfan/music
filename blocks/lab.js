const Lab = (() => {
  const A = typeof AudioEngine === 'undefined' ? require('./player.js') : AudioEngine;
  const STEPS = 16;
  const VOICES = [
    { id: 'flute', name: '长笛', range: [60, 84] },
    { id: 'felt', name: '钢琴', range: [48, 76] },
    { id: 'wood', name: '木琴', range: [55, 81] },
    { id: 'nylon', name: '吉他', range: [45, 72] },
    { id: 'cello', name: '大提琴', range: [36, 60] },
    { id: 'strings', name: '弦乐', range: [48, 76] },
  ];
  const DEFAULTS = {
    flute: [64, 67, 69, 67, 64, 62, 60, 62, 64, 67, 69, 72, 69, 67, 64, 60],
    felt: [48, 55, 60, 64, 55, 60, 64, 67, 45, 52, 57, 60, 55, 60, 64, 67],
    wood: [67, null, 69, null, 72, null, 69, null, 67, null, 64, null, 62, null, 60, null],
    nylon: [48, 55, 60, 55, 52, 57, 60, 57, 45, 52, 57, 52, 48, 55, 60, 55],
    cello: [36, null, 43, null, 48, 43, 36, null, 45, null, 52, null, 43, 36, 43, null],
    strings: [60, 60, 64, 64, 67, 67, 64, 64, 57, 57, 60, 60, 55, 55, 60, 60],
  };
  const SCALE = [0, 2, 4, 7, 9]; // C major pentatonic: drawing stays consonant.
  const voice = id => VOICES.find(v => v.id === id);
  function notes(id) { return DEFAULTS[id].slice(); }
  function initial() { return { bpm: 88, parts: [{ id: 'flute', on: true, notes: notes('flute') }, { id: 'felt', on: true, notes: notes('felt') }] }; }
  function add(state) {
    const next = VOICES.find(v => !state.parts.some(p => p.id === v.id));
    if (!next || state.parts.length >= 4) return undefined;
    state.parts.push({ id: next.id, on: true, notes: notes(next.id) });
    return next.id;
  }
  function scaleNotes(id) {
    const [low, high] = voice(id).range, list = [];
    for (let n = low; n <= high; n++) if (SCALE.includes(n % 12)) list.push(n);
    return list;
  }
  function pitchAt(id, y, height) {
    if (y >= height - 25) return null;
    const list = scaleNotes(id), level = Math.max(0, Math.min(1, 1 - (y - 10) / (height - 40)));
    return list[Math.round(level * (list.length - 1))];
  }
  function used(state) {
    const ids = new Set();
    for (const p of state.parts) if (p.on) for (const n of p.notes) if (n !== null) ids.add(A.sampleId(p.id, n));
    return [...ids];
  }
  function validate(raw) {
    if (!raw || !Number.isInteger(raw.bpm) || raw.bpm < 60 || raw.bpm > 130 || !Array.isArray(raw.parts) || !raw.parts.length || raw.parts.length > 4) throw Error('草稿格式不正确');
    return { bpm: raw.bpm, parts: raw.parts.map(p => {
      if (!p || !voice(p.id) || typeof p.on !== 'boolean' || !Array.isArray(p.notes) || p.notes.length !== STEPS || p.notes.some(n => n !== null && (!Number.isInteger(n) || n < 24 || n > 96))) throw Error('草稿音符不正确');
      return { id: p.id, on: p.on, notes: p.notes.slice() };
    }) };
  }

  function player(state, fetcher, onStep, onEnd) {
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    const master = ctx.createGain(), compressor = ctx.createDynamicsCompressor();
    master.gain.value = .9; compressor.threshold.value = -12; compressor.ratio.value = 4; master.connect(compressor); compressor.connect(ctx.destination);
    const cache = new Map(), active = new Set();
    let playing = false, epoch = 0, timer = null, start = 0, next = 0;
    async function load(id) {
      if (!cache.has(id)) cache.set(id, fetcher(id).then(async r => {
        if (!r.ok) throw Error('音色加载失败');
        const pcm = A.decode(new Uint8Array(await r.arrayBuffer())), buffer = ctx.createBuffer(1, pcm.length, 22050); buffer.copyToChannel(pcm, 0); return buffer;
      }).catch(e => { cache.delete(id); throw e; }));
      return cache.get(id);
    }
    function schedule(ticket) {
      if (!playing || ticket !== epoch) return;
      const step = 60 / state.bpm;
      while (next < STEPS && start + next * step < ctx.currentTime + .22) {
        const i = next++, at = start + i * step;
        state.parts.forEach((part, index) => {
          const n = part.notes[i]; if (!part.on || n === null) return;
          const id = A.sampleId(part.id, n); load(id).then(buffer => {
            if (!playing || ticket !== epoch || ctx.currentTime > at + .1) return;
            // The instrument sample is passed directly; pitch is relative to its sampled root.
            const source = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
            source.buffer = buffer; source.playbackRate.value = 2 ** ((n - A.rootOf(part.id, n)) / 12);
            gain.gain.value = part.id === 'flute' || part.id === 'strings' ? .28 : .4; pan.pan.value = (index - 1.5) * .16;
            source.connect(gain); gain.connect(pan); pan.connect(master);
            const item = { source, gain }; active.add(item); source.onended = () => { active.delete(item); source.disconnect(); gain.disconnect(); pan.disconnect(); };
            source.start(Math.max(at, ctx.currentTime)); source.stop(at + step * 1.4);
          }).catch(() => {});
        });
        setTimeout(() => { if (playing && ticket === epoch) onStep(i); }, Math.max(0, (at - ctx.currentTime) * 1000));
      }
      // The sketch loops, so a line can be redrawn while it is sounding.
      if (next >= STEPS) { start += STEPS * step; next = 0; }
    }
    async function play() {
      await ctx.resume(); await Promise.all(used(state).map(load));
      playing = true; const ticket = ++epoch; start = ctx.currentTime + .08; next = 0;
      timer = setInterval(() => schedule(ticket), 25); schedule(ticket);
    }
    function stop() {
      playing = false; epoch++; clearInterval(timer);
      for (const item of active) { try { item.gain.gain.setTargetAtTime(0, ctx.currentTime, .01); item.source.stop(ctx.currentTime + .06); } catch {} }
      active.clear(); onStep(-1); onEnd?.();
    }
    return { play, stop, ctx, get playing() { return playing; } };
  }
  return { STEPS, VOICES, DEFAULTS, initial, add, scaleNotes, pitchAt, used, validate, player };
})();
if (typeof module !== 'undefined') module.exports = Lab;
