/* Composition rules. Pure data in, tracks out: no DOM, no audio, testable in Node.
 *
 * A block is eight bars in 4/4, sixteen steps per bar, like one whole Echo Workshop piece.
 * Every accompaniment track is derived from the per-bar chord, so any block can follow any
 * other block in the same mood. The lead is generated under the same constraints the six
 * hand-written workshop melodies follow: strong beats are chord tones, weak steps move by
 * scale step, and more than half of the grid stays silent.
 */
const Music = (() => {
  const STEPS = 128, BAR = 16;
  const PATCHES = [
    ['felt', '毡音钢琴', '#426554', '木头般温暖的起音，尾音缓缓散开'], ['wood', '木片琴', '#a36547', '短促清楚，像落在桌面的小木珠'],
    ['glass', '玻璃钟', '#4e6c8b', '不完全谐和的金属泛音，留白时更好听'], ['pluck', '拨弦', '#75638a', '从亮到暗，低音与高音的衰减各不相同'],
    ['bass', '圆低音', '#536353', '柔软的低频，通常放在第一拍'], ['air', '风琴', '#8d6a73', '慢慢浮现的簧片声'],
    ['kick', '底鼓', '#6b6252', '打击乐，固定音高'], ['snare', '沙鼓', '#6b6252', '打击乐，固定音高'], ['hat', '细镲', '#6b6252', '打击乐，固定音高'],
  ].map(([id, name, color, text]) => ({ id, name, color, text }));
  const DRUMS = ['kick', 'snare', 'hat'];
  const TRACKS = [
    { id: 'lead', name: '旋律', patch: 'felt', volume: .78, pan: 0 },
    { id: 'arp', name: '琶音', patch: 'pluck', volume: .45, pan: -.35 },
    { id: 'wood', name: '应答', patch: 'wood', volume: .42, pan: .25 },
    { id: 'glass', name: '钟声', patch: 'glass', volume: .40, pan: .45 },
    { id: 'bass', name: '低音', patch: 'bass', volume: .58, pan: 0 },
    { id: 'pad', name: '铺底', patch: 'air', volume: .40, pan: -.1 },
    { id: 'kick', name: '底鼓', patch: 'kick', volume: .50, pan: 0 },
    { id: 'snare', name: '沙鼓', patch: 'snare', volume: .36, pan: .1 },
    { id: 'hat', name: '细镲', patch: 'hat', volume: .40, pan: .3 },
  ];
  const ROLES = {
    intro: ['前奏', '只有钟声、低音和几句试探的旋律', '#c9d3b8'],
    verse: ['主歌', '旋律开口，琶音与轻鼓点跟上来', '#e7c98f'],
    chorus: ['副歌', '旋律降八度叠一遍，鼓组全部进场', '#e6a58f'],
    break: ['间奏', '旋律休息，让应答和钟声对话', '#b9c8dd'],
    outro: ['尾声', '乐器依次退场，最后一个音落在主音', '#d3c3dd'],
  };
  const MOODS = {
    sunny: {
      name: '晴日散步', text: '大调，脚步轻快', scale: [0, 2, 4, 5, 7, 9, 11], bpm: [98, 116], lead: 'pluck', bell: 'glass',
      tonics: [48, 50, 43, 45], color: '#e2b34a',
      progs: [[[0, 0], [9, 1], [5, 0], [7, 0]], [[0, 0], [5, 0], [9, 1], [7, 0]], [[0, 0], [7, 0], [9, 1], [5, 0]], [[0, 0], [4, 1], [5, 0], [7, 0]]],
    },
    rain: {
      name: '雨走过去', text: '小调，毡琴绕着水洼走', scale: [0, 2, 3, 5, 7, 8, 10], bpm: [76, 92], lead: 'felt', bell: 'wood',
      tonics: [45, 43, 41, 38], color: '#6f8f7a',
      progs: [[[0, 1], [8, 0], [3, 0], [10, 0]], [[0, 1], [5, 1], [7, 1], [10, 0]], [[0, 1], [10, 0], [8, 0], [7, 1]], [[0, 1], [3, 0], [8, 0], [10, 0]]],
    },
    night: {
      name: '夜航', text: '五声，风管低声铺路', scale: [0, 2, 4, 7, 9], bpm: [66, 80], lead: 'air', bell: 'glass',
      tonics: [38, 41, 36, 43], color: '#5b6f93',
      progs: [[[0, 0], [5, 0], [7, 0], [0, 0]], [[0, 0], [7, 0], [5, 0], [0, 0]], [[0, 0], [5, 0], [0, 0], [7, 0]]],
    },
    lift: {
      name: '玻璃电梯', text: '利底亚，明亮的钟声悬在半空', scale: [0, 2, 4, 6, 7, 9, 11], bpm: [108, 124], lead: 'glass', bell: 'pluck',
      tonics: [48, 50, 45, 43], color: '#8fb2d9',
      progs: [[[0, 0], [2, 0], [9, 1], [7, 0]], [[0, 0], [7, 0], [2, 0], [9, 1]], [[0, 0], [9, 1], [2, 0], [4, 1]]],
    },
    slow: {
      name: '缓慢折返', text: '小调，木片琴绕一条不急着结束的路', scale: [0, 2, 3, 5, 7, 8, 10], bpm: [84, 96], lead: 'wood', bell: 'glass',
      tonics: [38, 41, 43, 45], color: '#9b8bb5',
      progs: [[[0, 1], [8, 1], [5, 0], [7, 1]], [[0, 1], [5, 1], [0, 1], [7, 1]], [[0, 1], [10, 0], [5, 1], [0, 1]]],
    },
  };
  // Onset patterns of one bar. The first twelve are the bar rhythms of the six workshop pieces.
  const RHYTHMS = [
    [0, 2, 4, 6, 8, 10, 12], [0, 2, 4, 8, 10, 12], [0, 3, 5, 7, 9, 12], [0, 4, 8, 11, 13],
    [0, 2, 4, 6, 7, 8, 10, 12], [0, 2, 4, 6, 8, 10, 11, 12], [0, 2, 3, 5, 6, 8, 10, 12, 14],
    [0, 4, 6, 8, 10, 12], [0, 2, 4, 7, 8, 10, 12], [0, 4, 8, 12, 14], [0, 2, 3, 5, 6, 8, 10, 12],
    [0, 2, 4, 6, 8, 9, 10, 12],
  ];
  const SPARSE = [[0, 4, 8, 12], [0, 8, 12], [0, 4, 8], [0, 10, 12], [0, 4, 10], [0, 8], [0, 6, 8], [0, 4, 6, 12], [0, 2, 8, 12]];
  const CADENCE = [[0, 4, 8, 12], [0, 2, 4, 8], [0, 4, 8], [0, 8, 12], [0, 4, 8, 10], [0, 2, 4, 6, 8]];
  const FORMS = [
    ['intro', 'verse', 'chorus', 'verse', 'chorus', 'outro'],
    ['intro', 'verse', 'chorus', 'break', 'chorus', 'outro'],
    ['intro', 'verse', 'break', 'chorus', 'chorus', 'outro'],
    ['intro', 'chorus', 'verse', 'chorus', 'break', 'outro'],
    ['intro', 'verse', 'verse', 'chorus', 'outro'],
  ];
  // One-bar figures: the onset steps and the scale-step intervals between consecutive notes.
  // They are read from the bar rhythms of the six workshop melodies, so every mood draws
  // on figures that are already known to sing; recombination makes the new lines.
  const LICKS = {
    rain: [[[0,2,3,5,6,8,10,12],[0,2,1,-1,-2,-1,1,-2]],[[0,2,4,6,8,9,10,12],[0,2,2,-2,-1,-1,-1,-1]],[[0,2,4,6,7,8,10,12,14],[0,2,3,-1,-1,-1,-2,-1,1]],[[0,2,4,6,8,10,11,12],[0,3,2,-1,-1,-3,1,-2]],[[0,2,4,6,8,10,12],[0,2,-1,-2,-2,-1,1]],[[0,2,4,6,8,10,11,12],[0,-2,-1,-2,1,1,1,-1]],[[0,2,4,6,8,10,12,14],[0,2,2,-1,-1,-2,-2,-1]],[[0,2,4,8,10,12],[0,2,1,-3,-1,4]]],
    sunny: [[[0,2,3,5,6,8,10,12,13,14],[0,2,2,-2,-1,-1,-2,-1,1,2]],[[0,2,3,5,6,8,10,12,14],[0,2,2,-1,-1,-2,-1,-2,2]],[[0,1,3,5,6,8,10,12,14],[0,2,3,-1,-1,-1,-2,-1,1]],[[0,2,4,6,7,8,10,12],[0,2,3,-1,-1,-1,-2,1]],[[0,2,3,5,6,8,10,12,14],[0,2,1,-1,-2,-1,-1,-2,-1]],[[0,2,4,6,8,10,12],[0,2,3,-1,-2,-2,-2]],[[0,2,4,6,7,8,10,12,14],[0,3,2,-1,-1,-1,-2,-2,-2]],[[0,2,4,8,9,10,12],[0,2,2,-2,-1,-1,0]],[[0,4,7,8,10,12],[0,2,-1,-1,-1,-2]],[[0,2,4,8,10,12,14],[0,2,3,-1,-2,-1,-1]],[[0,3,4,8,10,12],[0,2,1,-1,-2,-3]],[[0,4,8,10,12],[0,2,1,-1,-2]],[[0,2,4,8,10,12],[0,-2,-2,2,2,3]],[[0,4,6,8,10,12],[0,-1,-2,-2,2,2]],[[0,2,4,8,12],[0,-1,-1,-3,3]]],
    lift: [[[0,3,5,7,9,12],[0,3,1,-2,-1,-1]],[[0,3,5,7,9,12,14],[0,2,2,-1,-1,-1,-1]],[[0,2,4,6,8,10,12],[0,2,2,-1,-1,-1,-1]],[[0,2,4,8,10,12],[0,-2,-2,2,2,-1]],[[0,3,5,7,9,12],[0,-1,-1,-2,1,1]],[[0,3,5,7,9,12],[0,-2,-2,1,1,2]],[[0,2,4,6,8,10,12],[0,-3,-2,-2,1,1,2]],[[0,2,4,8,10,12],[0,2,2,-2,-2,-2]]],
    slow: [[[0,2,4,7,8,10,12],[0,2,2,-1,-1,-2,-1]],[[0,2,4,6,8,10,12,14],[0,2,3,-1,-2,-2,-1,1]],[[0,2,4,7,8,10,12],[0,2,2,-2,-1,-1,-1]],[[0,3,6,8,10,12,14],[0,2,2,-2,-1,-1,-1]]],
    night: [[[0,4,8,11,13],[0,2,1,1,-1]],[[0,4,7,9,12],[0,2,1,-1,-1]],[[0,4,8],[0,1,-3]],[[0,4,12],[0,-2,0]]],
  };
  const POOLS = { sunny: ['sunny', 'lift'], rain: ['rain', 'slow'], slow: ['rain', 'slow'], lift: ['lift', 'sunny'], night: ['night', 'rain'] };
  const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

  function rng(seed) {
    let s = seed >>> 0;
    return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  }
  const pick = (r, list) => list[Math.floor(r() * list.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const noteName = n => NAMES[n % 12] + (Math.floor(n / 12) - 1);
  const chordName = ([off, minor], tonic) => NAMES[(tonic + off) % 12] + (minor ? 'm' : '');
  const emptyTracks = () => TRACKS.map(t => ({ patch: t.patch, mute: false, volume: t.volume, notes: Array(STEPS).fill(null) }));
  const put = (track, step, n, v) => { if (step >= 0 && step < STEPS) track.notes[step] = { n, v: clamp(v | 0, 0, 2) }; };

  function chordsOf(mood, prog, tonic) {
    // Four bars, repeated; the last bar of the second half returns to the tonic chord.
    return [...prog, ...prog].map(([off, minor], i) => {
      let root = tonic + off;
      if (off >= 8) root -= 12;
      return { root, third: minor ? 3 : 4, name: chordName([off, minor], tonic), home: off === 0 && i >= 4 };
    });
  }

  /* Lead line: the rhythm is borrowed from the workshop melodies, the pitches follow the chords. */
  function leadLine(mood, chords, seed, role) {
    const r = rng(seed), scale = mood.scale, tonic = chords[0].root, out = [];
    if (role === 'break') return out;
    const len = scale.length, pc = tonic % 12, base = 48 + pc, center = 67;
    const toMidi = d => 12 * Math.floor(d / len) + scale[((d % len) + len) % len] + base;
    // Scale index of a note; a note outside the scale maps to the index just below it.
    const toIndex = n => { const oct = Math.floor((n - base) / 12), off = ((n - base) % 12 + 12) % 12; let pos = 0; for (let i = 0; i < len && scale[i] <= off; i++) pos = i; return oct * len + pos; };
    const isTone = (n, ch) => [0, ch.third, 7].includes((((n - ch.root) % 12) + 12) % 12);
    const tones = ch => { const t = []; for (let n = 52; n <= 84; n++) if (isTone(n, ch)) t.push(n); return t; };
    const nearest = (list, target) => list.reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a, list[0]);
    const tonics = []; for (let x = 57; x <= 86; x++) if (x % 12 === pc) tonics.push(x);
    const pool = POOLS[mood.name ? Object.keys(MOODS).find(k => MOODS[k] === mood) : 'rain'].flatMap(k => LICKS[k]);
    const cadences = pool.filter(l => l[0].length >= 3 && l[0][l[0].length - 1] <= 12 && l[0][l[0].length - 1] >= 8);
    const figure = list => pick(r, list), first = figure(pool), second = figure(pool.filter(l => l !== first));
    const cadence = figure(cadences), home = figure(cadences.filter(l => l !== cadence));
    const light = role === 'intro' || role === 'outro', lift = role === 'chorus' ? 1 : 0;
    const bars = [[first, 0], [second, 2], [first, 1], [cadence, 0], [second, 1], [figure(pool.filter(l => l !== first && l !== second)), 3], [first, 4], [home, -1]];
    bars.forEach(([lick, rise], bar) => {
      const ch = chords[bar], [steps, intervals] = lick;
      let n = nearest(tones(ch), center + (rise + lift) * 2), last = -1;
      steps.forEach((k, i) => {
        if (i) n = toMidi(toIndex(n) + intervals[i]);
        // Every beat is a chord tone: a figure that lands beside the chord is nudged onto it.
        if (k % 4 === 0 && !isTone(n, ch)) {
          const d = toIndex(n), beside = [d - 1, d + 1, d - 2, d + 2].map(toMidi).filter(x => isTone(x, ch));
          if (beside.length) n = nearest(beside, n);
        }
        if (bar === 7 && i === steps.length - 1) n = nearest(tonics, n);
        if (light && bar === 7) { if (i) return; n = nearest(tonics, center - 7); }
        else if (light && k % 4) return;
        // Out-of-range notes move by octaves, which keeps them inside the chord.
        while (n < 57) n += 12;
        while (n > 86) n -= 12;
        out[bar * BAR + k] = { n, v: k % 8 === 0 ? 2 : k % 4 ? 1 : 0 };
      });
    });
    return out;
  }

  /* Accompaniment figures, one bar at a time, all read from the chord. */
  function accompany(tracks, mood, chords, seed, role) {
    const r = rng(Math.imul(seed, 7919) ^ 0x5bd1e995), full = role === 'chorus', light = role === 'intro' || role === 'outro';
    for (let bar = 0; bar < 8; bar++) {
      const ch = chords[bar], a = bar * BAR, R = ch.root, t = ch.third;
      // Chord tones only: the answer figure stays below 84, so it picks the lower octave when needed.
      const top = R + 31 <= 84 ? R + 24 : R + 12, oct = n => n + 12 <= 84 ? n + 12 : n;
      const arpNotes = [R + 12, R + 19, R + 12 + t, R + 24];
      const arpSteps = light ? [0, 6, 10] : full ? [0, 2, 4, 6, 8, 10, 12, 14] : [0, 3, 6, 10, 14];
      if (role === 'outro' && bar === 7) arpSteps.splice(1);
      arpSteps.forEach((k, i) => put(tracks[1], a + k, full && i % 2 ? oct(arpNotes[(i + bar) % 4]) : arpNotes[(i + bar) % 4], i % 2 ? 0 : 1));
      if (!light || bar >= 4) [4, 12].forEach((k, i) => put(tracks[2], a + k, top + (i ? 7 : 0), bar % 2 ? 0 : 1));
      if (bar % 2 === (light ? 0 : 1)) [7, 15].forEach((k, i) => put(tracks[3], a + k, top + (i ? t : 7), 0));
      if (light) [3, 11].forEach((k, i) => put(tracks[3], a + k, top + (i ? 7 : t), 0));
      [0, 8].forEach((k, i) => put(tracks[4], a + k, R + (i ? 7 : 0), i ? 0 : 1));
      if (full && bar % 2) put(tracks[4], a + 12, R + 12, 0);
      if (!full || bar % 2 === 0) [0, 6, 10].forEach((k, i) => put(tracks[5], a + k, R + 12 + [0, t, 7][i], 0));
      // Only the verse and chorus carry a backbeat; the other roles keep a light hat.
      const driven = full || role === 'verse', kicks = full ? [0, 6, 8, 14] : driven ? [0, 8] : [];
      kicks.forEach(k => put(tracks[6], a + k, 36, k === 0 ? 2 : 1));
      if (full) [4, 12].forEach(k => put(tracks[7], a + k, 36, k === 12 && bar % 2 ? 2 : 1));
      const hats = !driven ? [4, 12] : full || mood.bpm[0] >= 100 ? [2, 4, 6, 8, 10, 12, 14] : [2, 6, 10, 14];
      hats.forEach(k => put(tracks[8], a + k, 36, k % 4 === 2 ? 0 : r() < .25 ? 2 : 1));
    }
    if (role === 'outro') for (const i of [6, 7, 8]) tracks[i].notes.fill(null, 6 * BAR);
    if (role === 'outro') {
      [0, chords[7].third, 7].forEach((iv, i) => put(tracks[5], 7 * BAR + i, chords[7].root + 12 + iv, 1));
      put(tracks[4], 7 * BAR, chords[7].root, 2);
      put(tracks[1], 7 * BAR, chords[7].root + 12, 1);
    }
  }

  function renderTracks(block, song) {
    const mood = MOODS[song.mood], chords = chordsOf(mood, block.prog, song.tonic), tracks = emptyTracks();
    accompany(tracks, mood, chords, block.seed, block.role);
    tracks[0].patch = mood.lead;
    tracks[1].patch = block.role === 'chorus' ? mood.lead === 'pluck' ? 'felt' : 'pluck' : 'pluck';
    tracks[3].patch = mood.bell;
    const lead = leadLine(mood, chords, block.seed, block.role);
    lead.forEach((cell, i) => { if (cell) put(tracks[0], i, cell.n, cell.v); });
    if (block.role === 'chorus') {
      // The melody returns an octave lower on the felt piano, on the strong beats only.
      tracks[2].patch = 'felt';
      lead.forEach((cell, i) => { if (cell && i % 8 === 0) put(tracks[2], i, cell.n - 12, 0); });
    }
    if (block.role === 'break') {
      for (let bar = 0; bar < 8; bar++) {
        const ch = chords[bar], top = ch.root + 31 <= 84 ? ch.root + 24 : ch.root + 12;
        (bar % 2 ? [3, 6, 11, 14] : [0, 4, 8, 12]).forEach((k, i) => put(tracks[2], bar * BAR + k, top + [0, ch.third, 7, ch.third][i], i === 0 ? 1 : 0));
      }
    }
    return tracks;
  }

  function makeBlock(song, role, seed) {
    const mood = MOODS[song.mood];
    const block = { role, seed: seed >>> 0, prog: pick(rng(seed ^ 0x9e3779b9), mood.progs), tracks: null };
    block.tracks = renderTracks(block, song);
    return block;
  }
  function makeSong(mood, seed) {
    const key = MOODS[mood] ? mood : 'rain', m = MOODS[key], r = rng(seed);
    const song = { format: 'echo-blocks', version: 1, title: '', mood: key, tonic: pick(r, m.tonics), bpm: m.bpm[0] + Math.floor(r() * (m.bpm[1] - m.bpm[0] + 1)), seed: seed >>> 0, blocks: [] };
    song.blocks = pick(r, FORMS).map((role, i) => makeBlock(song, role, (seed + i * 7919 + 13) >>> 0));
    song.title = m.name;
    return song;
  }
  function chords(block, song) { return chordsOf(MOODS[song.mood], block.prog, song.tonic); }
  /* Share of lead notes that belong to the sounding chord, the workshop's own measure of a line that holds together. */
  function chordToneRate(block, song) {
    const cs = chords(block, song), lead = block.tracks[0].notes;
    let notes = 0, tones = 0, strong = 0, strongTones = 0;
    lead.forEach((cell, i) => {
      if (!cell) return;
      const ch = cs[Math.floor(i / BAR)], iv = (((cell.n - ch.root) % 12) + 12) % 12, is = [0, ch.third, 7].includes(iv);
      notes++; tones += is; if (i % 4 === 0) { strong++; strongTones += is; }
    });
    return { notes, tones, strong, strongTones, all: notes ? tones / notes : 0, beat: strong ? strongTones / strong : 0 };
  }

  const uint = v => Number.isInteger(v) && v >= 0 && v <= 4294967295;
  function validate(raw) {
    const bad = () => { throw Error('这不是有效的拼曲台工程'); };
    if (!raw || raw.format !== 'echo-blocks' || raw.version !== 1 || !Object.hasOwn(MOODS, raw.mood) || !uint(raw.seed) || !Number.isFinite(raw.bpm) || raw.bpm < 48 || raw.bpm > 180) bad();
    const tonicOk = MOODS[raw.mood].tonics.includes(raw.tonic);
    if (!tonicOk || typeof raw.title !== 'string' || raw.title.length > 60 || !Array.isArray(raw.blocks) || !raw.blocks.length || raw.blocks.length > 16) bad();
    const song = { format: 'echo-blocks', version: 1, title: raw.title, mood: raw.mood, tonic: raw.tonic, bpm: Math.round(raw.bpm), seed: raw.seed, blocks: [] };
    for (const b of raw.blocks) {
      if (!b || !Object.hasOwn(ROLES, b.role) || !uint(b.seed) || !Array.isArray(b.prog) || b.prog.length !== 4) bad();
      const prog = b.prog.map(p => Array.isArray(p) && p.length === 2 && Number.isInteger(p[0]) && p[0] >= 0 && p[0] <= 11 && (p[1] === 0 || p[1] === 1) ? [p[0], p[1]] : bad());
      if (!MOODS[raw.mood].progs.some(q => JSON.stringify(q) === JSON.stringify(prog)) || !Array.isArray(b.tracks) || b.tracks.length !== TRACKS.length) bad();
      const tracks = b.tracks.map((t, i) => {
        if (!t || !PATCHES.some(p => p.id === t.patch) || typeof t.mute !== 'boolean' || !Number.isFinite(t.volume) || t.volume < 0 || t.volume > 1 || !Array.isArray(t.notes) || t.notes.length !== STEPS) bad();
        return { patch: t.patch, mute: t.mute, volume: t.volume, notes: t.notes.map(cell => {
          if (cell === null) return null;
          if (!cell || !Number.isInteger(cell.n) || cell.n < (DRUMS.includes(t.patch) ? 36 : 36) || cell.n > 86 || !Number.isInteger(cell.v) || cell.v < 0 || cell.v > 2) bad();
          return { n: DRUMS.includes(t.patch) ? 36 : cell.n, v: cell.v };
        }) };
      });
      song.blocks.push({ role: b.role, seed: b.seed, prog, tracks });
    }
    return song;
  }
  return { STEPS, BAR, PATCHES, DRUMS, TRACKS, ROLES, MOODS, RHYTHMS, FORMS, NAMES, rng, clamp, noteName, chordsOf, chords, chordName, renderTracks, makeBlock, makeSong, chordToneRate, validate, emptyTracks };
})();
if (typeof module !== 'undefined') module.exports = Music;
