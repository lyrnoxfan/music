const Lab = (() => {
  const A = typeof AudioEngine === 'undefined' ? require('./player.js') : AudioEngine;
  const DEFAULT_STEPS = 32, MIN_STEPS = 4, MAX_STEPS = 1024, HARD_LIMIT = 128, SCALE = [0, 2, 4, 7, 9];
  const PAD = { top: 16, bottom: 50, rest: 26 }; // lane geometry, shared by drawing and hit-testing
  const FAMILIES = [['lead', '旋律'], ['harmony', '和声'], ['bass', '低音'], ['drum', '打击']];
  const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const noteName = n => n === null ? '留白' : NAMES[n % 12] + (Math.floor(n / 12) - 1);
  // All 81 instruments in the sample bank: the first 27 keep hand-picked ranges; the rest
  // get a range around their sampled roots (single-sample instruments stay near that root).
  const CURATED = [
    ['flute', '长笛', 'lead', [60, 84]], ['violin', '小提琴', 'lead'], ['altosax', '中音萨克斯', 'lead'], ['clarinet', '单簧管', 'lead'],
    ['harmonica', '口琴', 'lead'], ['panflute', '排箫', 'lead'], ['oboe', '双簧管', 'lead'], ['musicbox', '八音盒', 'lead'],
    ['vibraphone', '颤音琴', 'lead'], ['marimba', '马林巴', 'lead'], ['kalimba', '卡林巴', 'lead'],
    ['felt', '钢琴', 'harmony', [45, 76]], ['wood', '木琴', 'harmony', [55, 81]], ['glass', '玻璃钟', 'harmony', [60, 84]], ['rhodes', '电钢琴', 'harmony', [48, 76]],
    ['nylon', '吉他', 'harmony', [45, 72]], ['steel', '钢弦吉他', 'harmony'], ['harp', '竖琴', 'harmony'], ['strings', '弦乐', 'harmony', [48, 76]],
    ['choir', '人声', 'harmony'], ['churchorgan', '管风琴', 'harmony'], ['pluck', '拨弦', 'harmony', [48, 76]],
    ['upright', '低音提琴', 'bass', [36, 55]], ['fingbass', '电贝斯', 'bass'], ['synthbass1', '合成贝斯', 'bass'], ['cello', '大提琴', 'bass', [36, 60]], ['tuba', '大号', 'bass'],
  ];
  const VOICES = CURATED.map(([id, name, family, range]) => {
    const roots = A.patches[id].roots;
    return { id, name, family, range: range || [Math.max(36, roots[0] - 2), Math.min(86, roots[roots.length - 1] + 2)] };
  });
  {
    const seen = new Set(VOICES.map(v => v.id));
    for (const family of ['lead', 'harmony', 'bass', 'drum']) for (const p of Object.values(A.patches)) {
      if (p.role !== family || seen.has(p.id)) continue;
      seen.add(p.id);
      const roots = p.roots;
      VOICES.push({ id: p.id, name: p.name, family, range: family === 'drum' ? [roots[0], roots[0]] : [Math.max(24, roots[0] - 7), Math.min(98, roots[roots.length - 1] + 7)] });
    }
  }
  const voice = id => VOICES.find(v => v.id === id);
  function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

  // C major pentatonic: whatever is drawn stays consonant with everything else.
  function scaleNotes(id) {
    const v = voice(id);
    if (v.family === 'drum') return [v.range[0]]; // drums have one fixed sound, no pitch to draw
    const [low, high] = v.range, list = [];
    for (let n = low; n <= high; n++) if (SCALE.includes(n % 12)) list.push(n);
    return list;
  }
  const HAND = {
    flute: [64, 67, 69, 67, 64, 62, 60, 62, 64, 67, 69, 72, 69, 67, 64, 60],
    felt: [48, 55, 60, 64, 55, 60, 64, 67, 45, 52, 57, 60, 55, 60, 64, 67],
    wood: [67, null, 69, null, 72, null, 69, null, 67, null, 64, null, 62, null, 60, null],
    nylon: [48, 55, 60, 55, 52, 57, 60, 57, 45, 52, 57, 52, 48, 55, 60, 55],
    cello: [36, null, 43, null, 48, 43, 36, null, 45, null, 52, null, 43, 36, 43, null],
    strings: [60, 60, 64, 64, 67, 67, 64, 64, 57, 57, 60, 60, 55, 55, 60, 60],
  };
  function defaultNotes(id, steps = DEFAULT_STEPS) {
    if (HAND[id]) return Array.from({ length: steps }, (_, i) => HAND[id][i % HAND[id].length]);
    const list = scaleNotes(id), at = f => list[Math.round(f * (list.length - 1))], family = voice(id).family;
    if (family === 'drum') return Array.from({ length: steps }, (_, i) => i % 4 === 0 ? list[0] : null);
    if (family === 'lead') { const base = [.5, .58, .66, .58, .5, .42, .5, .58, .6, .7, .78, .7, .6, .5, .42, .34]; return Array.from({ length: steps }, (_, i) => i % 16 === 7 ? null : at(base[i % 16])); }
    if (family === 'harmony') return Array.from({ length: steps }, (_, i) => at(.3 + [0, .22, .36, .22][i % 4]));
    return Array.from({ length: steps }, (_, i) => i % 2 ? null : at(.45 + [0, .15, .1, .15][(i / 2) % 4]));
  }
  /* A hand-drawn looking line: a smooth curve through five random heights, with a few rests.
   * Melody instruments play most beats; harmony and bass instruments leave more space. */
  function randomLine(id, seed, steps = DEFAULT_STEPS) {
    const r = rng(seed), list = scaleNotes(id), top = list.length - 1;
    const anchors = Array.from({ length: 5 }, () => .12 + r() * .76), drift = (r() - .5) * .5, wobble = r() * .1, phase = r() * 6.2832;
    const gap = voice(id).family === 'lead' ? 0 : voice(id).family === 'harmony' ? 3 : 2;
    const line = Array.from({ length: steps }, (_, i) => {
      const x = i / (steps - 1) * 4, k = Math.min(3, Math.floor(x)), f = x - k, ease = f * f * (3 - 2 * f);
      const level = anchors[k] + (anchors[k + 1] - anchors[k]) * ease + drift * (i / (steps - 1) - .5) + Math.sin(i * .9 + phase) * wobble;
      const rest = gap ? i % gap === gap - 1 && r() < .65 : r() < .07;
      return rest ? null : list[Math.round(Math.max(0, Math.min(1, level)) * top)];
    });
    if (line.every(n => n === null)) line[0] = list[Math.round(top / 2)];
    return line;
  }
  /* Keep the shape of a line when its instrument changes. */
  function remap(notes, fromId, toId) {
    const a = scaleNotes(fromId), b = scaleNotes(toId);
    return notes.map(n => {
      if (n === null) return null;
      let index = a.indexOf(n);
      if (index < 0) index = a.reduce((best, x, i) => Math.abs(x - n) < Math.abs(a[best] - n) ? i : best, 0);
      if (a.length === 1) return b[Math.round((b.length - 1) / 2)]; // drum line -> middle of the new range
      return b[Math.round(index / (a.length - 1) * (b.length - 1))];
    });
  }
  function pitchAt(id, y, height) {
    if (y >= height - PAD.rest - 4) return null;
    const list = scaleNotes(id), level = Math.max(0, Math.min(1, 1 - (y - PAD.top) / (height - PAD.bottom)));
    return list[Math.round(level * (list.length - 1))];
  }

  function initial() { return { bpm: 88, steps: DEFAULT_STEPS, retrigger: false, parts: [{ id: 'flute', on: true, notes: defaultNotes('flute') }, { id: 'felt', on: true, notes: defaultNotes('felt') }] }; }
  // No practical ceiling on the user side: instruments can be added freely and can repeat.
  // The next instrument is the one used the fewest times, so repeated additions spread evenly.
  function add(state) {
    if (state.parts.length >= HARD_LIMIT) return undefined;
    const counts = new Map(VOICES.map(v => [v.id, 0]));
    for (const part of state.parts) counts.set(part.id, counts.get(part.id) + 1);
    const id = [...counts].sort((a, b) => a[1] - b[1])[0][0];
    state.parts.push({ id, on: true, notes: defaultNotes(id, state.steps || DEFAULT_STEPS) });
    return id;
  }
  /* 1-based number of a part among the parts sharing its instrument, for card labels. */
  function ordinal(state, part) {
    const same = state.parts.filter(p => p.id === part.id);
    if (same.length < 2) return 1;
    return same.indexOf(part) + 1;
  }
  function randomize(state, seed) { state.parts.forEach((p, i) => { p.notes = randomLine(p.id, (seed + i * 977) >>> 0, state.steps || DEFAULT_STEPS); }); return state; }
  function used(state) {
    const ids = new Set();
    for (const p of state.parts) if (p.on) for (const n of p.notes) if (n !== null) ids.add(A.sampleId(p.id, n));
    return [...ids];
  }
  /* The sketch has no fixed size: set any length, padding or trimming the lines at the end. */
  function resize(state, steps) {
    const next = Math.max(MIN_STEPS, Math.min(MAX_STEPS, Math.round(steps)));
    state.steps = next;
    state.parts.forEach(p => { while (p.notes.length < next) p.notes.push(null); p.notes.length = next; });
    return state;
  }
  function grow(state, by = 16) { return resize(state, (state.steps || DEFAULT_STEPS) + by); }
  function validate(raw) {
    if (!raw || !Number.isInteger(raw.bpm) || raw.bpm < 60 || raw.bpm > 130 || !Array.isArray(raw.parts) || !raw.parts.length || raw.parts.length > HARD_LIMIT) throw Error('草稿格式不正确');
    const steps = raw.steps === undefined ? (raw.parts[0]?.notes?.length ?? 0) : raw.steps;
    if (!Number.isInteger(steps) || steps < MIN_STEPS || steps > MAX_STEPS) throw Error('草稿长度不正确');
    return { bpm: raw.bpm, steps, retrigger: raw.retrigger === true, parts: raw.parts.map(p => {
      const v = p && voice(p.id), allowed = v ? scaleNotes(v.id) : [];
      if (!v || typeof p.on !== 'boolean' || !Array.isArray(p.notes) || p.notes.length !== steps || p.notes.some(n => n !== null && !allowed.includes(n))) throw Error('草稿音符不正确');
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
      const total = state.steps || DEFAULT_STEPS, step = 30 / state.bpm; // one cell = half a beat
      const retrigger = !!state.retrigger;
      while (next < total && start + next * step < ctx.currentTime + .22) {
        const i = next++, at = start + i * step;
        state.parts.forEach((part, index) => {
          const n = part.notes[i]; if (!part.on || n === null) return;
          // With 同音重弹 off, a run of the same note is held as ONE sound (only its first step starts).
          if (!retrigger && i > 0 && part.notes[i - 1] === n) return;
          let run = 1; if (!retrigger) while (i + run < total && part.notes[i + run] === n) run++;
          load(A.sampleId(part.id, n)).then(buffer => {
            if (!playing || ticket !== epoch || ctx.currentTime > at + .1) return;
            const rate = 2 ** ((n - A.rootOf(part.id, n)) / 12);
            const vol = voice(part.id).family === 'lead' ? .32 : .28;
            const natural = buffer.duration ? buffer.duration / rate : 1e9;
            const span = Math.max(step * .5, run * step);
            // A held note longer than its sample is tiled, so it never drops to silence.
            const chunk = Math.max(.05, Math.min(span, natural * .92));
            for (let off = 0; off < span - .01; off += chunk) {
              const t0 = Math.max(at + off, ctx.currentTime);
              // 同音重弹: let each note ring a little into the next one so the line stays connected.
              const hold = Math.min(chunk, span - off) + (retrigger ? Math.min(step * .45, natural * .25) : 0);
              const source = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
              source.buffer = buffer; source.playbackRate.value = rate;
              gain.gain.setValueAtTime(0, t0);
              gain.gain.linearRampToValueAtTime(vol, t0 + Math.min(.02, hold * .3));
              gain.gain.setValueAtTime(vol, t0 + Math.max(hold - .07, .022));
              gain.gain.linearRampToValueAtTime(0, t0 + hold + .05);
              pan.pan.value = (index % 5 - 2) * .14;
              source.connect(gain); gain.connect(pan); pan.connect(master);
              const item = { source, gain }; active.add(item); source.onended = () => { active.delete(item); source.disconnect(); gain.disconnect(); pan.disconnect(); };
              source.start(t0); source.stop(t0 + hold + .07);
            }
          }).catch(() => {});
        });
        setTimeout(() => { if (playing && ticket === epoch) onStep(i); }, Math.max(0, (at - ctx.currentTime) * 1000));
      }
      // The sketch loops, so a line can be redrawn while it is sounding.
      if (next >= total) { start += total * step; next = 0; }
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
  return { DEFAULT_STEPS, MIN_STEPS, MAX_STEPS, HARD_LIMIT, PAD, grow, resize, FAMILIES, VOICES, noteName, initial, add, ordinal, defaultNotes, randomLine, randomize, remap, scaleNotes, pitchAt, used, validate, player };
})();
if (typeof module !== 'undefined') module.exports = Lab;
