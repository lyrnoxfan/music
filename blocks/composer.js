/* Complete, composed phrases are the building blocks; randomness chooses the theme,
 * key, instrumentation and form. No individual melody note is randomly generated. */
const Song = (() => {
  const T = typeof SongThemes === 'undefined' ? require('./themes.js') : SongThemes;
  const STEPS = 64, PHRASES = 6, BARS = 24;
  const MOODS = [
    { id: 'sunny', name: '晴日', text: '轻快、明亮，像一阵风', color: '#f2c94c', tempo: 104, themes: [1, 2], lead: ['nylon', 'felt', 'vibraphone'], harmony: ['felt', 'nylon', 'rhodes'], bass: ['upright', 'fingbass'], titles: ['风经过窗边', '晴日来信', '拐过街角', '纸上的散步', '今天很轻', '云慢慢走'] },
    { id: 'rain', name: '雨后', text: '温柔、安静，留一点空白', color: '#78a6a0', tempo: 84, themes: [0, 4], lead: ['felt', 'wood', 'marimba'], harmony: ['nylon', 'felt', 'harp'], bass: ['upright', 'bass'], titles: ['雨停以前', '水洼里的光', '雨走过去', '窗上的雨滴', '慢下来的下午', '一把旧伞'] },
    { id: 'night', name: '星夜', text: '辽阔、松弛，适合入睡前', color: '#7e86c8', tempo: 76, themes: [5, 1], lead: ['flute', 'glass', 'felt'], harmony: ['warmpad', 'air', 'slowstrings'], bass: ['fingbass', 'bass'], titles: ['远处的灯', '夜航', '月光停泊', '星星醒来', '晚风很轻', '蓝色的夜'] },
    { id: 'float', name: '浮光', text: '清澈、轻盈，带一点幻想', color: '#82aee0', tempo: 108, themes: [3, 1], lead: ['glass', 'musicbox', 'celesta'], harmony: ['rhodes', 'felt', 'harp'], bass: ['synthbass1', 'fingbass'], titles: ['玻璃电梯', '光向上走', '漂浮的房间', '透明午后', '城市在云上', '一场清醒梦'] },
    { id: 'slow', name: '慢板', text: '温暖、克制，像未说完的话', color: '#c596a2', tempo: 70, themes: [2, 4], lead: ['felt', 'flute', 'cello'], harmony: ['harp', 'felt', 'warmpad'], bass: ['bass', 'upright'], titles: ['留一盏灯', '还没说完', '缓慢折返', '旧木椅', '晚一点回家', '灯下的信'] },
  ];
  const RHYTHMS = [
    { id: 'gentle', name: '轻柔', delta: -10, kick: [0, 8], snare: [12], hat: [2, 6, 10, 14] },
    { id: 'swing', name: '摇摆', delta: 0, kick: [0, 6, 10], snare: [4, 12], hat: [2, 4, 6, 10, 12, 14] },
    { id: 'dance', name: '跃动', delta: 12, kick: [0, 4, 8, 12], snare: [4, 12], hat: [2, 4, 6, 8, 10, 12, 14] },
  ];
  const ROLES = ['lead', 'harmony', 'answer', 'bass', 'pad', 'kick', 'snare', 'hat'];
  const PAN = { lead: 0, harmony: -.25, answer: .35, bass: 0, pad: -.08, kick: 0, snare: .08, hat: .25 };
  const VOLUME = { lead: .82, harmony: .42, answer: .3, bass: .62, pad: .34, kick: .48, snare: .34, hat: .30 };
  function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
  const pick = (r, list) => list[Math.floor(r() * list.length)];
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const fit = n => { while (n < 36) n += 12; while (n > 86) n -= 12; return n; };
  const moodOf = id => MOODS.find(m => m.id === id) || MOODS[0];
  const rhythmOf = id => RHYTHMS.find(r => r.id === id) || RHYTHMS[0];

  function create(moodId, rhythmId, seed) {
    const r = rng(seed >>> 0), mood = moodOf(moodId), rhythm = rhythmOf(rhythmId);
    const theme = pick(r, mood.themes), bridge = pick(r, mood.themes.filter(i => i !== theme));
    const tonic = T[theme].tonic + pick(r, [-2, 0, 0, 2]);
    return {
      format: 'one-song', version: 1, seed: seed >>> 0, mood: mood.id, rhythm: rhythm.id,
      bpm: clamp(mood.tempo + rhythm.delta + Math.floor(r() * 5) - 2, 56, 136), title: pick(r, mood.titles),
      theme, bridge, tonic, voices: {
        lead: pick(r, mood.lead), harmony: pick(r, mood.harmony), answer: mood.id === 'night' ? 'glass' : 'wood',
        bass: pick(r, mood.bass), pad: mood.id === 'night' ? 'slowstrings' : 'air', kick: 'drumkick', snare: 'drumsnare', hat: 'drumhat',
      },
    };
  }

  /* Six four-bar phrases: statement, answer, return, bridge, climax, coda. */
  function section(song, index) {
    const theme = T[index === 3 || index === 5 ? song.bridge : song.theme], half = index % 2 ? 'answer' : 'question';
    const start = index % 2 ? 4 : 0, delta = song.tonic - theme.tonic, out = {};
    for (const role of ROLES) out[role] = { patch: song.voices[role], volume: VOLUME[role], pan: PAN[role], notes: Array(STEPS).fill(null) };
    const put = (role, step, n, v) => { if (step >= 0 && step < STEPS) out[role].notes[step] = { n: fit(n), v }; };
    const energy = [.38, .58, .66, .46, .86, .42][index], rhythm = rhythmOf(song.rhythm);
    for (let bar = 0; bar < 4; bar++) {
      const sourceBar = start + bar, root = theme.roots[sourceBar] + delta, third = theme.minor[sourceBar] ? 3 : 4, at = bar * 16;
      for (let k = 0; k < 16; k++) {
        const n = theme[half][bar * 16 + k];
        if (n) put('lead', at + k, n + delta, k % 8 === 0 ? 2 : 1);
      }
      const arp = [root + 12, root + 19, root + 12 + third, root + 24];
      const arpSteps = energy < .45 ? [0, 6, 10] : energy > .8 ? [0, 2, 4, 6, 8, 10, 12, 14] : [0, 3, 6, 10, 14];
      arpSteps.forEach((k, i) => put('harmony', at + k, arp[(i + bar) % 4], i % 2 ? 0 : 1));
      [4, 12].forEach((k, i) => put('answer', at + k, root + 24 + (i ? 7 : 0), 0));
      if (bar % 2) [7, 15].forEach((k, i) => put('answer', at + k, root + 24 + (i ? third : 7), 0));
      [0, 8].forEach((k, i) => put('bass', at + k, root + (i ? 7 : 0), i ? 0 : 1));
      if (energy > .8) put('bass', at + 12, root + 12, 0);
      if (index !== 0 || bar >= 2) [0, 6, 10].forEach((k, i) => put('pad', at + k, root + 12 + [0, third, 7][i], 0));
      if (index !== 0 && index !== 5) {
        rhythm.kick.forEach(k => { if (energy > .45 || k === 0 || k === 8) put('kick', at + k, 36, k === 0 ? 2 : 1); });
        if (energy > .55) rhythm.snare.forEach(k => put('snare', at + k, 36, k === 12 ? 1 : 0));
        rhythm.hat.forEach(k => put('hat', at + k, 36, k % 4 === 2 ? 0 : 1));
      }
    }
    if (index === 2) {
      // The return leaves more space between the original melody notes.
      for (let k = 0; k < STEPS; k++) if (k % 4 && out.lead.notes[k] && k % 8 !== 0) out.lead.notes[k] = null;
    }
    if (index === 5) {
      // Coda: drums leave, and the final bar resolves to the tonic with one chord.
      for (const role of ['kick', 'snare', 'hat']) out[role].notes.fill(null);
      for (const role of ROLES) out[role].notes.fill(null, 48);
      const root = song.tonic, lastLead = out.lead.notes.findLastIndex(Boolean);
      if (lastLead >= 0) put('lead', lastLead, nearestTonic(out.lead.notes[lastLead].n, song.tonic), 1);
      put('lead', 48, nearestTonic(67, song.tonic), 2);
      put('bass', 48, root, 2);
      [0, theme.minor[7] ? 3 : 4, 7].forEach((iv, i) => put('pad', 48 + i, root + 12 + iv, 1));
      put('harmony', 48, root + 24, 1);
    }
    return out;
  }
  function nearestTonic(note, tonic) { const pc = ((tonic % 12) + 12) % 12; let best = null; for (let n = 48; n <= 86; n++) if (n % 12 === pc && (best === null || Math.abs(n - note) < Math.abs(best - note))) best = n; return best; }
  function render(song) { return Array.from({ length: PHRASES }, (_, i) => section(song, i)); }
  function duration(song) { return BARS * 4 * 60 / song.bpm; }
  function instrumentNames(song) { return ['lead', 'harmony', 'bass', 'pad'].map(r => song.voices[r]); }
  function validate(raw) {
    if (!raw || raw.format !== 'one-song' || raw.version !== 1 || !Number.isInteger(raw.seed) || raw.seed < 0 || raw.seed > 4294967295) throw Error('工程格式不正确');
    if (!MOODS.some(m => m.id === raw.mood) || !RHYTHMS.some(r => r.id === raw.rhythm) || !Number.isInteger(raw.bpm) || raw.bpm < 56 || raw.bpm > 136) throw Error('工程设置不正确');
    if (!moodOf(raw.mood).themes.includes(raw.theme) || !moodOf(raw.mood).themes.includes(raw.bridge) || !Number.isInteger(raw.tonic) || raw.tonic < 32 || raw.tonic > 55 || typeof raw.title !== 'string' || raw.title.length > 30) throw Error('工程乐谱不正确');
    const expected = create(raw.mood, raw.rhythm, raw.seed);
    for (const role of ROLES) if (!raw.voices || raw.voices[role] !== expected.voices[role]) throw Error('工程音色不匹配');
    return JSON.parse(JSON.stringify(raw));
  }
  return { MOODS, RHYTHMS, ROLES, STEPS, PHRASES, BARS, create, render, section, duration, instrumentNames, validate };
})();
if (typeof module !== 'undefined') module.exports = Song;
