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
  // A rhythm is three drum tiers: quiet, moving and full. The curve picks the tier for each bar.
  const RHYTHMS = {
    soft: { name: '轻拍', text: '只有细镲和零星的底鼓', offbeat: false, tiers: [[0], [0, 8], [0, 8, 14]], snare: [[], [], [12]] },
    walk: { name: '漫步', text: '底鼓走一三拍，沙鼓轻轻应和', offbeat: false, tiers: [[0, 8], [0, 8], [0, 6, 8, 14]], snare: [[], [12], [4, 12]] },
    dance: { name: '舞曲', text: '四拍底鼓，适合跟着点头', offbeat: false, tiers: [[0, 8], [0, 4, 8, 12], [0, 4, 8, 12]], snare: [[], [4, 12], [4, 12]] },
    swing: { name: '摇摆', text: '反拍细镲，脚步带一点切分', offbeat: true, tiers: [[0, 10], [0, 6, 10], [0, 6, 8, 14]], snare: [[], [4], [4, 12]] },
  };
  // Ready-made shapes for the energy line, as a function of the position across the song (0..1).
  const SHAPES = {
    hill: ['山峦', '慢慢起来，再落回去', x => .2 + .7 * Math.sin(Math.PI * x) ** 1.2],
    climb: ['爬坡', '一路向前，到结尾最热闹', x => .12 + .82 * x ** .8],
    wave: ['波浪', '起来又下去，像海浪', x => .45 + .4 * Math.sin(Math.PI * 3 * x - Math.PI / 2)],
    calm: ['平静', '几乎不起伏，适合当作背景', x => .36 + .06 * Math.sin(Math.PI * 2 * x)],
    tale: ['讲故事', '安静地说，热闹地答', x => .3 + .5 * Math.sin(Math.PI * x) + .18 * Math.sin(Math.PI * 7 * x)],
  };
  const SECTIONS = 6;
  const tier = e => e < .35 ? 0 : e < .7 ? 1 : 2;
  const roleFor = e => e < .3 ? 'intro' : e < .6 ? 'verse' : 'chorus';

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

  /* Lead line: one-bar figures recombined; the curve decides where it sings and where it rests. */
  function leadLine(mood, chords, seed, lift, e, ending) {
    const r = rng(seed), scale = mood.scale, tonic = chords[0].root, out = [];
    const len = scale.length, pc = tonic % 12, base = 48 + pc, center = 67;
    const toMidi = d => 12 * Math.floor(d / len) + scale[((d % len) + len) % len] + base;
    // Scale index of a note; a note outside the scale maps to the index just below it.
    const toIndex = n => { const oct = Math.floor((n - base) / 12), off = ((n - base) % 12 + 12) % 12; let pos = 0; for (let i = 0; i < len && scale[i] <= off; i++) pos = i; return oct * len + pos; };
    const isTone = (n, ch) => [0, ch.third, 7].includes((((n - ch.root) % 12) + 12) % 12);
    const tones = ch => { const t = []; for (let n = 52; n <= 84; n++) if (isTone(n, ch)) t.push(n); return t; };
    // Nearest candidate to a target. `avoid` is skipped unless it is the only candidate.
    const nearest = (list, target, avoid = -1) => list.reduce((a, b) => {
      if (b === avoid) return a;
      if (a === avoid || a === null) return b;
      const da = Math.abs(a - target), db = Math.abs(b - target);
      return db < da || (db === da && target >= a && b > a) ? b : a;
    }, null);
    const tonics = []; for (let x = 57; x <= 86; x++) if (x % 12 === pc) tonics.push(x);
    const pool = POOLS[Object.keys(MOODS).find(k => MOODS[k] === mood)].flatMap(k => LICKS[k]);
    const cadences = pool.filter(l => l[0].length >= 3 && l[0][l[0].length - 1] <= 12 && l[0][l[0].length - 1] >= 8);
    const figure = list => pick(r, list), first = figure(pool), second = figure(pool.filter(l => l !== first));
    const cadence = figure(cadences), home = figure(cadences.filter(l => l !== cadence)), third = figure(pool.filter(l => l !== first && l !== second));
    // Rise of each bar, in steps of two semitones around the centre; the last bar falls home.
    const bars = [[first, 0], [second, 2], [first, 1], [cadence, 0], [second, 1], [third, 3], [first, 4], [home, -1]];
    bars.forEach(([lick, rise], bar) => {
      if (e[bar] < .15) return;
      const ch = chords[bar], [steps, intervals] = lick, thin = e[bar] < .35;
      if (ending && bar === 7) { out[7 * BAR] = { n: nearest(tonics, center - 7 + lift * 2), v: 2 }; return; }
      let n = nearest(tones(ch), center + rise * 2 + lift * 2), lastStep = -16;
      steps.forEach((k, i) => {
        if (thin && k % 4) return;
        if (i) n = toMidi(toIndex(n) + intervals[i]);
        // Every beat is a chord tone: a figure that lands beside the chord is nudged onto it.
        if (k % 4 === 0 && !isTone(n, ch)) {
          const d = toIndex(n), beside = [d - 1, d + 1, d - 2, d + 2].map(toMidi).filter(x => isTone(x, ch));
          if (beside.length) n = nearest(beside, n);
        }
        if (bar === 7 && i === steps.length - 1) n = nearest(tonics, n);
        while (n < 57) n += 12;
        while (n > 86) n -= 12;
        out[bar * BAR + k] = { n, v: k % 8 === 0 ? 2 : k % 4 ? 1 : 0 };
        lastStep = k;
      });
    });
    return out;
  }

  const BARS = SECTIONS * 8;
  const BANK = typeof SampleBank !== 'undefined' ? SampleBank : require('../samples/manifest.js');
  const VOLUME = { lead: .8, harmony: .4, bass: .62, drum: .5 }, PAN = { lead: .05, harmony: -.25, bass: 0, drum: .2 };
  const DEFAULT_PARTS = ['piano', 'flute', 'bass', 'drumkick', 'drumsnare', 'drumhat'];
  const DEFAULT_CURVE = { lead: 'hill', harmony: 'calm', bass: null, drum: 'hill' };
  const hash = text => [...text].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0) | 0, 7) >>> 0;
  const patchOf = id => BANK.patches.find(p => p.id === id);
  // Drums that sound at their own pitch; the timpani is tuned to the chord.
  const FIXED = id => id !== 'drumtimpani';

  /* What every part plays in one section. The melody and chords come from the section;
   * how much each instrument plays comes from its own curve. */
  function render(song, at) {
    const mood = MOODS[song.mood], sec = song.sections[at], chords = chordsOf(mood, sec.prog, song.tonic);
    const rhythm = RHYTHMS[song.rhythm], ending = at === song.sections.length - 1;
    let leads = 0;
    return song.parts.map(part => {
      const patch = patchOf(part.id);
      if (!patch || !part.on) return null;
      const e = part.curve.slice(at * 8, at * 8 + 8), notes = Array(STEPS).fill(null), r = rng(sec.seed ^ hash(part.id));
      const add = (bar, k, n, v) => { if (n >= 36 && n <= 86) notes[bar * BAR + k] = { n, v }; };
      if (patch.role === 'lead') {
        // The first melody instrument sings the line; later ones double it an octave away on the beats.
        const mean = e.reduce((x, y) => x + y, 0) / 8, lead = leadLine(mood, chords, sec.seed, Math.round(mean * 4), e, ending), shift = leads++ ? (part.id.length % 2 ? 12 : -12) : 0;
        lead.forEach((cell, i) => {
          if (!cell || (shift && i % 4)) return;
          let n = cell.n + shift; while (n < 57 || n > 86) n += n < 57 ? 12 : -12;
          notes[i] = { n, v: shift ? Math.min(cell.v, 1) : cell.v };
        });
        return { patch: part.id, volume: VOLUME.lead, pan: PAN.lead, notes };
      }
      for (let bar = 0; bar < 8; bar++) {
        const energy = e[bar], level = tier(energy), ch = chords[bar], a = bar * BAR, R = ch.root, t = ch.third, quiet = energy < .12;
        const top = R + 31 <= 84 ? R + 24 : R + 12, oct = n => n + 12 <= 84 ? n + 12 : n;
        const arp = [R + 12, R + 19, R + 12 + t, R + 24];
        if (patch.role === 'harmony') {
          if (quiet) { add(bar, 0, R + 12, 0); continue; }
          if (patch.sustained) {
            const beats = level === 0 ? [0] : level === 1 ? [0, 8] : [0, 4, 8, 12];
            beats.forEach((k, i) => [0, t, 7].forEach(iv => add(bar, k, R + 12 + iv, i ? 0 : 1)));
            if (level === 2) add(bar, 6, top, 0);
          } else {
            const steps = level === 0 ? [0, 6, 10] : level === 1 ? [0, 3, 6, 10, 14] : [0, 2, 4, 6, 8, 10, 12, 14];
            steps.forEach((k, i) => add(bar, k, level === 2 && i % 2 ? oct(arp[(i + bar) % 4]) : arp[(i + bar) % 4], i % 2 ? 0 : 1));
          }
        } else if (patch.role === 'bass') {
          const steps = quiet ? [[0, 0, 0]] : level === 0 ? [[0, 0, 1]] : level === 1 ? [[0, 0, 1], [8, 7, 0]] : [[0, 0, 1], [8, 7, 0], [12, 0, 0]];
          steps.forEach(([k, iv, v]) => add(bar, k, R + iv + (level === 2 && k === 12 ? 12 : 0), v));
        } else switch (part.id) {
          case 'drumkick': case 'kick': rhythm.tiers[level].forEach(k => add(bar, k, 36, k === 0 ? 2 : 1)); break;
          case 'drumsnare': case 'snare': case 'drumclap': rhythm.snare[level].forEach(k => add(bar, k, 36, k === 12 && bar % 2 ? 2 : 1)); break;
          case 'drumhat': case 'hat': (quiet ? [4, 12] : energy < .45 || rhythm.offbeat ? [2, 6, 10, 14] : [2, 4, 6, 8, 10, 12, 14]).forEach(k => add(bar, k, 36, k % 4 === 2 ? 0 : r() < .25 ? 2 : 1)); break;
          case 'drumshaker': (level < 1 ? [] : level === 1 ? [2, 6, 10, 14] : [2, 3, 6, 7, 10, 11, 14, 15]).forEach(k => add(bar, k, 36, k % 2 ? 0 : 1)); break;
          case 'drumopenhat': if (level === 2 || level === 1 && bar % 2) add(bar, 14, 36, 0); break;
          case 'drumlowtom': case 'drumhitom': if (level === 2 && bar % 2) [12, 13, 14, 15].forEach(k => add(bar, k, 36, k % 2 ? 0 : 1)); break;
          case 'drumcrash': if (level === 2 && (bar === 0 || tier(e[bar - 1]) < 2 || bar % 4 === 0)) add(bar, 0, 36, 1); break;
          case 'drumride': if (level === 2) [0, 4, 8, 12].forEach(k => add(bar, k, 36, 0)); break;
          case 'drumtamb': case 'drumcowbell': if (level >= 1) (level === 1 ? [4, 12] : [2, 6, 10, 14]).forEach(k => add(bar, k, 36, 0)); break;
          case 'drumtimpani': if (level >= 1 && bar % 4 === 0) add(bar, 0, Math.max(36, R), 2); break;
          default: if (!quiet) [0, 8].forEach(k => add(bar, k, 36, k ? 0 : 1));
        }
        if (ending && bar === 7 && patch.role !== 'drum') {
          for (let k = 0; k < 16; k++) notes[7 * BAR + k] = null;
          [0, t, 7].forEach((iv, i) => add(7, i, R + 12 + iv, 1));
        }
      }
      return { patch: part.id, volume: VOLUME[patch.role], pan: PAN[patch.role], notes };
    });
  }

  /* Shape of a part across the whole song: one energy per bar. */
  function curveFor(shape, bars, seed) {
    const f = SHAPES[shape] ? shape : 'hill', r = rng(seed ^ 0x51ed270b), noise = Array.from({ length: 6 }, () => r() * 2 - 1);
    return Array.from({ length: bars }, (_, i) => {
      const x = (i + .5) / bars, v = SHAPES[f][2](x) + (f === 'tale' ? noise[Math.floor(x * 6)] * .12 : 0);
      return Math.round(clamp(v, .02, .98) * 100) / 100;
    });
  }
  function part(song, id, seed) {
    const role = patchOf(id).role, curve = DEFAULT_CURVE[role] ? curveFor(DEFAULT_CURVE[role], BARS, seed) : Array.from({ length: BARS }, (_, i) => +(.5 + .08 * Math.sin(i / BARS * Math.PI * 2)).toFixed(2));
    return { id, on: true, curve };
  }
  function makeSong(mood, seed, rhythm) {
    const key = MOODS[mood] ? mood : 'rain', m = MOODS[key], r = rng(seed);
    const song = { format: 'line-song', version: 1, title: m.name, mood: key, tonic: pick(r, m.tonics), bpm: m.bpm[0] + Math.floor(r() * (m.bpm[1] - m.bpm[0] + 1)), seed: seed >>> 0, rhythm: RHYTHMS[rhythm] ? rhythm : 'walk', parts: [], sections: [] };
    song.sections = Array.from({ length: SECTIONS }, (_, i) => ({ seed: (seed + i * 7919 + 13) >>> 0, prog: pick(rng((seed + i * 7919 + 13) >>> 0 ^ 0x9e3779b9), m.progs) }));
    song.parts = DEFAULT_PARTS.map(id => part(song, id, seed));
    return song;
  }
  /* A new melody and chord set for the same instruments and lines. */
  function reseed(song, seed) {
    const next = { ...song, seed: seed >>> 0 };
    next.sections = song.sections.map((s, i) => ({ seed: (seed + i * 7919 + 13) >>> 0, prog: pick(rng((seed + i * 7919 + 13) >>> 0 ^ 0x9e3779b9), MOODS[song.mood].progs) }));
    return next;
  }
  const chords = (song, at) => chordsOf(MOODS[song.mood], song.sections[at].prog, song.tonic);
  /* Share of melody notes that belong to the sounding chord, the workshop's own measure of a line that holds together. */
  function chordToneRate(song, at = 0) {
    const cs = chords(song, at), lead = render(song, at).find(p => p && patchOf(p.patch).role === 'lead');
    if (!lead) return null;
    let notes = 0, tones = 0, strong = 0, strongTones = 0;
    lead.notes.forEach((cell, i) => {
      if (!cell) return;
      const ch = cs[Math.floor(i / BAR)], is = [0, ch.third, 7].includes((((cell.n - ch.root) % 12) + 12) % 12);
      notes++; tones += is; if (i % 4 === 0) { strong++; strongTones += is; }
    });
    return { notes, tones, strong, strongTones, all: notes ? tones / notes : 0, beat: strong ? strongTones / strong : 0 };
  }

  const uint = v => Number.isInteger(v) && v >= 0 && v <= 4294967295;
  const round2 = v => Math.round(v * 100) / 100;
  function validate(raw) {
    const bad = () => { throw Error('这不是有效的「画一首歌」工程'); };
    const ids = new Set(BANK.patches.map(p => p.id)), curveOk = c => Array.isArray(c) && c.length === BARS && c.every(v => typeof v === 'number' && v >= 0 && v <= 1);
    if (!raw || raw.format !== 'line-song' || raw.version !== 1 || !Object.hasOwn(MOODS, raw.mood) || !Object.hasOwn(RHYTHMS, raw.rhythm) || !uint(raw.seed) || !Number.isFinite(raw.bpm) || raw.bpm < 48 || raw.bpm > 180) bad();
    if (!MOODS[raw.mood].tonics.includes(raw.tonic) || typeof raw.title !== 'string' || raw.title.length > 60 || !Array.isArray(raw.sections) || raw.sections.length !== SECTIONS || !Array.isArray(raw.parts) || raw.parts.length > 12) bad();
    const song = { format: 'line-song', version: 1, title: raw.title, mood: raw.mood, tonic: raw.tonic, bpm: Math.round(raw.bpm), seed: raw.seed, rhythm: raw.rhythm, parts: [], sections: [] };
    for (const p of raw.parts) {
      if (!p || !ids.has(p.id) || typeof p.on !== 'boolean' || !curveOk(p.curve)) bad();
      song.parts.push({ id: p.id, on: p.on, curve: p.curve.map(round2) });
    }
    for (const s of raw.sections) {
      if (!s || !uint(s.seed) || !Array.isArray(s.prog) || s.prog.length !== 4 || !MOODS[raw.mood].progs.some(q => JSON.stringify(q) === JSON.stringify(s.prog))) bad();
      song.sections.push({ seed: s.seed, prog: s.prog.map(p => [p[0], p[1]]) });
    }
    return song;
  }
  return { STEPS, BAR, BARS, SECTIONS, PATCHES: BANK.patches, VOLUME, PAN, ROLES, MOODS, RHYTHMS, SHAPES, DEFAULT_PARTS, tier, roleFor, curveFor, rng, clamp, noteName, chordsOf, chords, chordName, render, part, makeSong, reseed, chordToneRate, validate };
})();
if (typeof module !== 'undefined') module.exports = Music;
