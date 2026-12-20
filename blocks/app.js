(() => {
  'use strict';
  const M = Music, E = Engine, $ = id => document.getElementById(id), KEY = 'draw-a-song.v1';
  const patchOf = id => M.PATCHES.find(p => p.id === id), NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const GROUPS = [['lead', '旋律'], ['harmony', '和声'], ['bass', '低音'], ['drum', '打击']];
  const random = () => crypto.getRandomValues(new Uint32Array(1))[0];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const status = text => { $('status').textContent = text; };

  let song, active = 'flute', audio = null, play = null, loader = null, buffers = new Map();
  try { const saved = localStorage.getItem(KEY); song = saved ? M.validate(JSON.parse(saved)) : M.makeSong('rain', 19731, 'walk'); } catch { song = M.makeSong('rain', 19731, 'walk'); }
  const part = () => song.parts.find(p => p.id === active);
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(song)); } catch (e) {} };
  function change(fn) { fn(); persist(); draw(); }

  /* ---------- drawing ---------- */
  function chips(id, entries, current, pick) {
    $(id).replaceChildren(...entries.map(([value, label, color]) => {
      const el = document.createElement('button'); el.textContent = label; el.setAttribute('aria-pressed', String(value === current())); if (color) el.style.setProperty('--c', color);
      el.onclick = () => pick(value); return el;
    }));
  }
  function renderGroups() {
    $('groups').replaceChildren(...GROUPS.map(([role, name]) => {
      const row = document.createElement('div'); row.className = 'group';
      const head = document.createElement('h3'); head.textContent = name; row.append(head);
      for (const patch of M.PATCHES.filter(p => p.role === role)) {
        const on = song.parts.some(p => p.id === patch.id && p.on), el = document.createElement('button');
        el.textContent = patch.name; el.setAttribute('aria-pressed', String(on)); el.setAttribute('aria-label', (on ? '关闭' : '打开') + patch.name);
        el.title = on ? '点击关闭 ' + patch.name : '点击加入 ' + patch.name;
        el.onclick = () => {
          const existing = song.parts.find(p => p.id === patch.id);
          if (existing) change(() => { existing.on = !existing.on; });
          else if (song.parts.length >= 12) status('最多同时打开 12 件乐器。先关掉一件再试。');
          else change(() => { song.parts.push(M.part(song, patch.id, random())); });
          if (song.parts.some(p => p.id === patch.id && p.on)) { active = patch.id; draw(); }
        };
        row.append(el);
      }
      return row;
    }));
  }
  function renderLegend() {
    const on = song.parts.filter(p => p.on), known = on.some(p => p.id === active);
    if (!known) active = (on[0] || song.parts[0]).id;
    $('legend').replaceChildren(...on.map(p => {
      const el = document.createElement('button'); el.textContent = patchOf(p.id).name; el.setAttribute('aria-pressed', String(p.id === active)); el.setAttribute('aria-label', '编辑 ' + patchOf(p.id).name + ' 的线');
      el.onclick = () => { active = p.id; draw(); }; return el;
    }));
    $('activeName').textContent = patchOf(active).name;
  }
  const canvas = $('curve');
  function drawCurve() {
    const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const x = canvas.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
    const X = i => (i + .5) / M.BARS * w, Y = e => h - 14 - e * (h - 28);
    // Six eight-bar sections alternate in shade; two dashed lines mark the quiet and full levels.
    for (let s = 0; s < M.SECTIONS; s++) { x.fillStyle = s % 2 ? '#1d2c47' : '#17233a'; x.fillRect(s / M.SECTIONS * w, 0, w / M.SECTIONS + 1, h); }
    x.strokeStyle = '#ffffff2a'; x.setLineDash([4, 5]); x.lineWidth = 1;
    for (const e of [.35, .7]) { x.beginPath(); x.moveTo(0, Y(e)); x.lineTo(w, Y(e)); x.stroke(); }
    x.setLineDash([]);
    for (const p of song.parts) {
      if (!p.on) continue;
      const me = p.id === active, color = patchOf(p.id).color; x.lineJoin = 'round'; x.lineCap = 'round';
      x.beginPath(); p.curve.forEach((e, i) => i ? x.lineTo(X(i), Y(e)) : x.moveTo(X(i), Y(e)));
      if (me) { x.strokeStyle = color; x.lineWidth = 3.5; x.stroke(); x.strokeStyle = '#ffffffb0'; x.lineWidth = 1; x.stroke(); }
      else { x.strokeStyle = color + 'a0'; x.lineWidth = 2; x.stroke(); }
    }
    x.fillStyle = '#ffffffc0'; x.font = '12px system-ui'; x.fillText('热闹', 12, h - 22); x.fillText('安静', 12, h - 8);
  }
  function draw() {
    chips('moods', Object.entries(M.MOODS).map(([id, m]) => [id, m.name, m.color]), () => song.mood, id => {
      // A new mood keeps the instruments and their lines; melody, chords and key change.
      if (id === song.mood) return;
      const next = M.makeSong(id, random(), song.rhythm); change(() => { song = { ...next, parts: song.parts, title: next.title }; }); status(`换成「${M.MOODS[id].name}」：旋律和调性变了，乐器和线保持不变。`);
    });
    chips('rhythms', Object.entries(M.RHYTHMS).map(([id, r]) => [id, r.name, '#5b6fb0']), () => song.rhythm, id => change(() => { song.rhythm = id; }));
    chips('shapes', Object.entries(M.SHAPES).map(([id, [name]]) => [id, name, '#5b6fb0']), () => null, id => change(() => { part().curve = M.curveFor(id, M.BARS, random()); }));
    $('tempo').value = song.bpm; $('bpm').textContent = song.bpm + ' BPM';
    renderGroups(); renderLegend(); drawCurve();
  }

  /* ---------- the line ---------- */
  let stroke = false;
  function pointToBar(e) {
    const r = canvas.getBoundingClientRect(), bar = Math.round(clamp((e.clientX - r.left) / r.width, 0, 1) * M.BARS - .5), level = clamp(1 - (e.clientY - r.top - 14) / (r.height - 28), .02, .98);
    const curve = part().curve;
    for (let d = -2; d <= 2; d++) { const i = bar + d; if (curve[i] !== undefined) curve[i] = Math.round((curve[i] + (level - curve[i]) * (1 - Math.abs(d) / 3) * 100) / 100); }
  }
  canvas.addEventListener('pointerdown', e => { stroke = true; canvas.setPointerCapture(e.pointerId); change(() => pointToBar(e)); });
  canvas.addEventListener('pointermove', e => { if (stroke) { pointToBar(e); drawCurve(); } });
  canvas.addEventListener('pointerup', () => { if (stroke) { stroke = false; persist(); } });
  canvas.addEventListener('pointercancel', () => { stroke = false; persist(); });
  window.addEventListener('resize', drawCurve);
  $('tempo').oninput = e => { song.bpm = +e.target.value; $('bpm').textContent = song.bpm + ' BPM'; };
  $('tempo').onchange = () => change(() => {});
  $('again').onclick = () => { change(() => { song = M.reseed(song, random()); }); status('换了一首新的旋律。乐器和线没有变。'); };
  $('reset').onclick = () => { stop(); change(() => { song = M.makeSong(song.mood, random(), song.rhythm); }); status('已恢复默认的乐器和线。'); };

  /* ---------- audio ---------- */
  async function startAudio() {
    if (!audio) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) throw Error('这个浏览器不支持 Web Audio。');
      audio = new AC({ latencyHint: 'interactive' });
      const pcm = E.loader((url, opts) => fetch(url, opts), E.pcm);
      loader = { load: async id => { if (buffers.has(id)) return buffers.get(id); const data = await pcm.load(id), buf = audio.createBuffer(1, data.length, E.RATE); buf.copyToChannel(data, 0); buffers.set(id, buf); return buf; }, cache: pcm.cache };
      play = E.player(audio, id => loader.load(id), () => song, onStep);
    }
    if (audio.state === 'suspended') await Promise.race([audio.resume(), new Promise((_, reject) => setTimeout(() => reject(Error('声音设备没有响应。请检查系统声音后重试。')), 5000))]);
    if (audio.state !== 'running') throw Error('声音未能启动，请再次点击播放。');
  }
  async function onStep(step, message) {
    if (step < 0) { $('play').textContent = '播放'; $('play').setAttribute('aria-pressed', 'false'); drawCurve(); if (message) status(message); return; }
    $('play').textContent = '暂停'; $('play').setAttribute('aria-pressed', 'true');
    // A faint line shows the bar that is sounding.
    drawCurve(); const x = (Math.floor(step / 16) + .5) / M.BARS * canvas.clientWidth, g = canvas.getContext('2d'); g.fillStyle = '#ffffff60'; g.fillRect(x - 1, 0, 2, canvas.clientHeight);
  }
  async function toggle() {
    if (play && play.playing) { play.pause(); $('play').textContent = '继续'; $('play').setAttribute('aria-pressed', 'false'); status('已暂停。再按播放会从当前位置继续。'); return; }
    const el = $('play'); el.disabled = true;
    try { await startAudio(); status('正在准备音色…'); await Promise.all(E.used(song).map(id => loader.load(id))); play.start(play.step % (M.SECTIONS * M.STEPS)); }
    catch (e) { stop(); status(e.message); }
    finally { el.disabled = false; }
  }
  function stop() { if (play) play.stop(); $('play').textContent = '播放'; $('play').setAttribute('aria-pressed', 'false'); }
  $('play').onclick = toggle;
  $('stop').onclick = () => { stop(); status('已停止。'); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stop(); status('页面进入后台，已停止播放。'); } });

  /* ---------- files ---------- */
  const download = (blob, name) => { const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); };
  $('export-project').onclick = () => { persist(); download(new Blob([JSON.stringify(song)], { type: 'application/json' }), '画一首歌.json'); status('已导出工程文件。'); };
  $('import-project').onclick = () => $('project-file').click();
  $('project-file').onchange = async e => { const f = e.target.files[0]; try { if (!f) return; if (f.size > 2000000) throw Error('工程不能超过 2 MB。'); const next = M.validate(JSON.parse(await f.text())); stop(); change(() => { song = next; }); status('已打开工程。'); } catch (err) { status('未能打开：' + err.message); } e.target.value = ''; };
  $('export-midi').onclick = () => { download(new Blob([E.Mix.midi(song)], { type: 'audio/midi' }), '画一首歌.mid'); status('已导出 MIDI。'); };
  $('export-wav').onclick = async () => { const el = $('export-wav'); el.disabled = true; stop(); try { status('正在合成整首音频…'); const snap = JSON.parse(JSON.stringify(song)); const bytes = await E.Mix.wav(snap, async id => E.pcm(new Uint8Array(await (await fetch('samples/' + id + '.wav')).arrayBuffer()))); download(new Blob([bytes], { type: 'audio/wav' }), '画一首歌.wav'); status('音频已导出。'); } catch (e) { status('导出失败：' + e.message); } finally { el.disabled = false; } };
  window.addEventListener('keydown', e => { if (e.code === 'Space' && !e.target.matches('input,select,textarea,button')) { e.preventDefault(); toggle(); } if (e.key === 'Escape') stop(); });

  persist(); draw();
  document.documentElement.dataset.ready = 'true';
  window.songDiagnostics = () => ({ mood: song.mood, bpm: song.bpm, parts: song.parts.map(p => p.id + (p.on ? '' : '(off)')), active, playing: !!(play && play.playing), samples: loader ? loader.cache.size : 0 });
})();
