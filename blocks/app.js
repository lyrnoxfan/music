(() => {
  'use strict';
  const M = Music, E = Engine, $ = id => document.getElementById(id), KEY = 'echo-blocks-project';
  const CLIP = (b, song) => M.chords(b, song);
  const random = () => crypto.getRandomValues(new Uint32Array(1))[0];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const PITCH = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const noteName = n => PITCH[n % 12] + (Math.floor(n / 12) - 1);
  const patchById = Object.fromEntries(M.PATCHES.map(p => [p.id, p]));
  const download = (blob, name) => { const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); };
  const status = s => { $('status').textContent = s; };

  let project, sel = 0, bar = 0, loopMode = 'song', selected = [67, 69, 72, 71, 50, 60, 36, 36, 36], newVelocity = 1;
  let past = [], future = [], recording = false, recordStamp = 0;
  try { const saved = localStorage.getItem(KEY); project = saved ? M.validate(JSON.parse(saved)) : M.makeSong('rain', 19731); } catch { project = M.makeSong('rain', 19731); }
  let audio = null, play = null, loader = null, raf = null, follow = true, stepStamp = null;
  let buffers = new Map();

  /* ---------- state ---------- */
  const block = () => project.blocks[sel];
  const snapshot = () => JSON.stringify([project, sel, bar]);
  function remember() { past.push(snapshot()); if (past.length > 40) past.shift(); future = []; }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(project)); } catch (e) {} }
  function change(fn, redraw = true) { remember(); fn(); persist(); if (redraw) draw(); }
    function travel(from, to) { if (!from.length) return; stop(); to.push(snapshot()); [project, sel, bar] = JSON.parse(from.pop()); sel = clamp(sel, 0, project.blocks.length - 1); bar = clamp(bar, 0, 7); persist(); draw(); }
  function install(next, message) { stop(); remember(); project = next; sel = bar = 0; $('saveName').value = next.title; persist(); draw(); status(message); }

  /* ---------- drawing ---------- */
  function renderMoods() {
    $('moods').replaceChildren(...Object.entries(M.MOODS).map(([id, m], i) => {
      const el = document.createElement('button'); el.className = 'piece'; el.style.setProperty('--mood', m.color); el.setAttribute('aria-pressed', String(project.mood === id));
      el.innerHTML = `<span class="dot"></span><span class="number">0${i + 1} / ${m.bpm[0]}–${m.bpm[1]} BPM</span><strong>${m.name}</strong><span class="description">${m.text}</span><span class="meta">点击生成一首这一心情的新曲</span>`;
      el.onclick = () => install(M.makeSong(id, random()), `已生成「${m.name}」心情的新曲。点击播放，或直接改格子。`);
      return el;
    }));
  }
  function renderPalette() {
    $('palette').replaceChildren(...Object.entries(M.ROLES).map(([role, [name, , color]]) => {
      const el = document.createElement('button'); el.style.setProperty('--role', color); el.textContent = '＋ ' + name; el.disabled = project.blocks.length >= 16;
      el.title = '在选中的段落后面插入一段' + name;
      el.onclick = () => { const at = sel + 1; change(() => { project.blocks.splice(at, 0, M.makeBlock(project, role, random())); sel = at; bar = 0; }); };
      return el;
    }));
  }
  function renderBlocks() {
    $('blocks').replaceChildren(...project.blocks.map((b, i) => {
      const el = document.createElement('div'); el.className = 'block' + (b.playing ? ' playing' : ''); el.style.setProperty('--role', M.ROLES[b.role][2]);
      const head = document.createElement('button'); head.style.cssText = 'all:unset;cursor:pointer;display:flex;flex-direction:column;gap:6px;flex:1';
      head.setAttribute('aria-pressed', String(i === sel)); head.setAttribute('aria-label', `选中第 ${i + 1} 段 ${M.ROLES[b.role][0]}`);
      const names = CLIP(b, project).map(c => c.name).join(' · ');
      head.innerHTML = `<span class="number">0${i + 1}</span><strong>${M.ROLES[b.role][0]}</strong><span class="chords">${names}</span>`;
      head.onclick = () => { sel = i; bar = 0; follow = false; draw(); };
      const tools = document.createElement('div'); tools.className = 'tools';
      const tool = (label, title, fn) => { const t = document.createElement('button'); t.textContent = label; t.title = title; t.setAttribute('aria-label', title); t.onclick = fn; return t; };
      tools.append(
        tool('换', '换掉这一段', () => { sel = i; regenerate(); }),
        tool('↑', '把这一段前移', () => { if (i) change(() => { project.blocks.splice(i - 1, 0, project.blocks.splice(i, 1)[0]); sel = i - 1; }); }),
        tool('↓', '把这一段后移', () => { if (i < project.blocks.length - 1) change(() => { project.blocks.splice(i + 1, 0, project.blocks.splice(i, 1)[0]); sel = i + 1; }); }),
        tool('×', '移除这一段', () => { if (project.blocks.length > 1) change(() => { project.blocks.splice(i, 1); sel = Math.min(sel, project.blocks.length - 1); }); else status('至少保留一段。'); }));
      el.append(head, tools);
      return el;
    }));
    Array.from($('blocks').children).forEach((el, i) => {
      el.draggable = true; el.ondragstart = e => e.dataTransfer.setData('text/block', String(i)); el.ondragover = e => e.preventDefault();
      el.ondrop = e => { e.preventDefault(); const n = +e.dataTransfer.getData('text/block'); if (Number.isInteger(n) && n !== i) change(() => { project.blocks.splice(i, 0, project.blocks.splice(n, 1)[0]); sel = i; }); };
    });
  }
  function renderBars() {
    const holder = $('bars'); holder.replaceChildren();
    const span = document.createElement('span'); span.className = 'small muted'; span.textContent = '小节 / 和弦'; holder.append(span);
    CLIP(block(), project).forEach((c, i) => {
      const el = document.createElement('button'); el.setAttribute('aria-label', `查看第 ${i + 1} 小节，和弦 ${c.name}`); el.setAttribute('aria-pressed', String(i === bar));
      el.innerHTML = `<span>${String(i + 1).padStart(2, '0')}</span><span class="chord">${c.name}</span>`;
      el.onclick = () => { bar = i; renderGrid(); renderBars(); }; holder.append(el);
    });
  }
  function renderGrid() {
    const grid = $('grid'); grid.replaceChildren();
    const head = document.createElement('div'); head.className = 'beat-head';
    head.innerHTML = '<span class="muted small">音轨 / 音高 / 音量</span>' + Array.from({ length: 16 }, (_, s) => `<span>${s % 4 === 0 ? s / 4 + 1 : '·'}</span>`).join('');
    grid.append(head);
    const tracks = block().tracks, drums = M.DRUMS;
    tracks.forEach((track, i) => {
      const patch = patchById[track.patch];
      const row = document.createElement('div'); row.className = 'track'; row.style.setProperty('--track', patch.color);
      const cfg = document.createElement('div'); cfg.className = 'track-config';
      const name = document.createElement('span'); name.className = 'track-name'; name.innerHTML = `<i class="swatch"></i>${String(i + 1).padStart(2, '0')} ${M.TRACKS[i].name}`; cfg.append(name);
      const mute = document.createElement('button'); mute.className = 'mute'; mute.textContent = track.mute ? '静音中' : '静音'; mute.setAttribute('aria-pressed', String(track.mute)); mute.setAttribute('aria-label', `音轨${i + 1}静音`);
      mute.onclick = () => change(() => { track.mute = !track.mute; }, false); cfg.append(mute);
      const options = document.createElement('div'); options.className = 'track-options';
      const ps = document.createElement('select'); ps.setAttribute('aria-label', `音轨${i + 1}音色`); for (const p of M.PATCHES) ps.append(new Option(p.name, p.id)); ps.value = track.patch;
      ps.onchange = e => change(() => { track.patch = e.target.value; if (drums.includes(track.patch)) track.notes = track.notes.map(c => c && { n: 36, v: c.v }); }); options.append(ps);
      const ns = document.createElement('select'); ns.setAttribute('aria-label', `音轨${i + 1}新音高`); for (let n = 36; n <= 86; n++) ns.append(new Option(noteName(n), String(n)));
      ns.value = String(selected[i]); ns.disabled = drums.includes(track.patch); ns.onchange = e => { selected[i] = +e.target.value; }; options.append(ns);
      const vol = document.createElement('input'); vol.type = 'range'; vol.min = 0; vol.max = 100; vol.value = Math.round(track.volume * 100); vol.setAttribute('aria-label', `音轨${i + 1}音量`);
      vol.onchange = () => change(() => { track.volume = +vol.value / 100; play && play.setVolumes(); }, false); options.append(vol);
      cfg.append(options); row.append(cfg);
      const steps = document.createElement('div'); steps.className = 'steps';
      for (let s = 0; s < 16; s++) {
        const data = track.notes[bar * 16 + s], btn = document.createElement('button');
        btn.className = 'step' + (data ? ' on' : '') + (s % 4 === 0 ? ' down' : ''); btn.dataset.step = s; btn.dataset.track = i;
        if (data) { btn.dataset.v = data.v; btn.style.setProperty('--v', (data.v + 1) / 3); }
        btn.setAttribute('aria-pressed', String(!!data)); btn.setAttribute('aria-label', `音轨${i + 1}，第 ${s + 1} 格，${data ? noteName(data.n) + '，' + ['轻', '中', '重'][data.v] : '空'}`);
        btn.textContent = data && !drums.includes(track.patch) ? noteName(data.n) : data ? '•' : '';
        btn.onclick = e => {
          const pos = bar * 16 + s, old = track.notes[pos];
          change(() => { track.notes[pos] = e.shiftKey && old ? { ...old, v: (old.v + 1) % 3 } : old ? null : { n: drums.includes(track.patch) ? 36 : selected[i], v: newVelocity }; }, false);
          renderGrid(); renderBlocks();
          const cell = track.notes[pos]; if (cell && !(play && play.playing)) audition(track.patch, cell.n, cell.v, track.volume, false);
        };
        steps.append(btn);
      }
      row.append(steps); grid.append(row);
    });
    $('undo').disabled = !past.length; $('redo').disabled = !future.length;
  }
  function draw() {
    renderMoods(); renderPalette(); renderBlocks(); renderBars(); renderGrid(); renderHead();
  }
  function renderHead() {
    const mood = M.MOODS[project.mood], key = PITCH[project.tonic % 12];
    $('studio-title').textContent = project.title || '未命名'; $('saveName').value = project.title || '未命名';
    $('tempo').value = project.bpm; $('loop').value = loopMode;
    $('song-detail').textContent = `${mood.name} · ${key} 调 · ${project.bpm} BPM · ${project.blocks.length} 段 · 每段 8 小节`;
    $('again').textContent = `换一首「${mood.name}」`;
  }

  /* ---------- editing ---------- */
  function regenerate(reharm) {
    const b = block(); change(() => {
      if (reharm) { const pool = M.MOODS[project.mood].progs, at = pool.findIndex(p => JSON.stringify(p) === JSON.stringify(b.prog)); b.prog = pool[(at + 1) % pool.length]; }
      else b.seed = random();
      b.tracks = M.renderTracks(b, project);
    });
    status(reharm ? '已换掉这一段的和弦，旋律音型保持不变。' : '已换掉这一段。可撤销。');
  }
  $('again').onclick = () => install(M.makeSong(project.mood, random()), '已换一首新曲。上一首可以撤销找回。');
  $('regen').onclick = () => regenerate(false);
  $('reharm').onclick = () => regenerate(true);
  $('clear-block').onclick = () => { const b = block(); change(() => b.tracks.forEach(t => t.notes.fill(null))); status('已清空本段的所有音。可撤销。'); };
  $('clear-bar').onclick = () => { const b = block(); change(() => b.tracks.forEach(t => t.notes.fill(null, bar * 16, bar * 16 + 16))); status('这一小节已清空。可撤销。'); };
  $('restore').onclick = () => { const b = block(); change(() => { b.tracks = M.renderTracks(b, project); }); status('已恢复本段原样。可撤销。'); };
  $('undo').onclick = () => { travel(past, future); status('已撤销上一步。'); };
  $('redo').onclick = () => { travel(future, past); status('已重做。'); };
  $('tempo').onchange = e => { const n = clamp(Math.round(+e.target.value || 88), 48, 180); change(() => { project.bpm = n; }, false); e.target.value = n; renderHead(); };
  $('loop').onchange = e => { loopMode = e.target.value; if (play) play.setLoop(loopMode, bar * 16, bar * 16 + 16); };

  /* ---------- audio ---------- */
  const current = () => project;
  async function startAudio() {
    if (!audio) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) throw Error('这个浏览器不支持 Web Audio。乐谱仍可编辑与保存。');
      audio = new AC({ latencyHint: 'interactive' });
      // Samples stay at their native rate: PCM is decoded once, then wrapped in an AudioBuffer.
      const pcm = E.loader((url, opts) => fetch(url, opts), E.pcm); buffers = new Map();
      loader = { load: async id => { if (buffers.has(id)) return buffers.get(id); const data = await pcm.load(id), buf = audio.createBuffer(1, data.length, E.RATE); buf.copyToChannel(data, 0); buffers.set(id, buf); return buf; }, cache: pcm.cache };
      play = E.player(audio, id => loader.load(id), current, onStep);
    }
    if (audio.state === 'suspended') await Promise.race([audio.resume(), new Promise((_, reject) => setTimeout(() => reject(Error('声音设备没有响应。请检查系统声音后重试；乐谱仍可编辑与保存。')), 5000))]);
    if (audio.state !== 'running') throw Error('声音未能启动，请再次点击播放。');
  }
  async function warm() { status('正在准备音色…'); await Promise.all(E.used(project).map(id => loader.load(id))); }
  
  function onStep(step, message) {
    if (step < 0) { status(message || '已停止。'); $('play').textContent = '播放'; $('play').setAttribute('aria-pressed', 'false'); document.querySelectorAll('.block').forEach(el => el.classList.remove('playing')); drawIdle(); return; }
    const b = Math.floor(step / M.STEPS), local = step % M.STEPS;
    $('position').textContent = `${String(b + 1).padStart(2, '0')} : ${String(local % 16 + 1).padStart(2, '0')}`;
    document.querySelectorAll('.block').forEach((el, i) => el.classList.toggle('playing', i === b));
    if (follow && b !== sel) { sel = b; bar = Math.floor(local / 16); renderBlocks(); renderBars(); renderGrid(); }
    if (b === sel) {
      if (loopMode !== 'bar' && Math.floor(local / 16) !== bar) { bar = Math.floor(local / 16); renderBars(); renderGrid(); }
      document.querySelectorAll('.step.playhead').forEach(el => el.classList.remove('playhead'));
      document.querySelectorAll(`.step[data-step="${local % 16}"]`).forEach(el => el.classList.add('playhead'));
    }
    stepStamp = { step, at: audio.currentTime };
    drawScope();
  }
  async function toggle() {
    if (play && play.playing) { play.pause(); $('play').textContent = '继续'; $('play').setAttribute('aria-pressed', 'false'); status('已暂停。再按播放会从当前位置继续。'); drawIdle(); return; }
    follow = true; const el = $('play'); el.disabled = true;
    try { await startAudio(); await warm(); if (audio.state !== 'running') throw Error('声音未能启动。'); play.setLoop(loopMode, bar * 16, bar * 16 + 16); await play.start(loopMode === 'bar' ? sel * M.STEPS + bar * 16 : loopMode === 'block' ? sel * M.STEPS : play.step || 0); el.textContent = '暂停'; el.setAttribute('aria-pressed', 'true'); status('正在播放。点格子可改编，空格暂停，Esc 停止。'); }
    catch (e) { stop(); status(e.message); }
    finally { el.disabled = false; }
  }
  function stop() { if (play) play.stop(); $('play').textContent = '播放'; $('play').setAttribute('aria-pressed', 'false'); $('position').textContent = '01 : 01'; document.querySelectorAll('.playing,.playhead').forEach(el => el.classList.remove('playing', 'playhead')); }
  $('play').onclick = toggle; $('stop').onclick = () => { stop(); status('已停止。下次从头开始。'); };
  let last = 0;
  function drawScope() {
    cancelAnimationFrame(raf);
    const frame = t => { raf = null; if (t - last > 32) { last = t; const c = $('scope'), x = c.getContext('2d'), data = new Uint8Array(128); data.fill(128); if (play) play.wave(data); x.clearRect(0, 0, c.width, c.height); x.strokeStyle = '#cbd7b8'; x.lineWidth = 1.5; x.beginPath(); data.forEach((n, i) => { const px = i / 127 * c.width, py = n / 255 * c.height; i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.stroke(); } raf = play && play.playing && !document.hidden ? requestAnimationFrame(frame) : null; };
    raf = requestAnimationFrame(frame);
  }
  function drawIdle() { cancelAnimationFrame(raf); raf = null; const c = $('scope'), x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); x.strokeStyle = '#a7c397'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, c.height / 2); x.lineTo(c.width, c.height / 2); x.stroke(); }
  async function audition(patch, n, v, vol = .7, record = true) {
    if (recording && play && play.playing && record) recordNote(patch, n, v);
    try { await startAudio(); const buf = await loader.load(E.sampleId(patch, n)); const node = audio.createBufferSource(), g = audio.createGain(); node.buffer = buf; g.gain.value = vol * E.VELOCITY[v] * .47 * 1.5; node.connect(g); g.connect(audio.destination); node.onended = () => { node.disconnect(); g.disconnect(); }; node.start(); drawScope(); } catch (e) { status(e.message); }
  }
  // A played key lands on the nearest sixteenth of whatever bar is sounding.
  function recordNote(patch, n, v) {
    if (!stepStamp || !play || !play.playing) return;
    const step = stepStamp.step + Math.round((audio.currentTime - stepStamp.at) / (60 / project.bpm / 4)), b = Math.floor(step / M.STEPS);
    if (!project.blocks[b] || step < 0) return;
    if (Date.now() - recordStamp > 1500) { remember(); recordStamp = Date.now(); }
    const lead = project.blocks[b].tracks[0]; lead.patch = patch; lead.notes[step % M.STEPS] = { n, v };
    persist(); if (b === sel) renderGrid(); renderBlocks();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stop(); status('页面进入后台，已停止播放。'); } });

  /* ---------- keyboard ---------- */
  const keyMap = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12 };
  function keyboard() {
    const holder = $('keyboard'); holder.replaceChildren(); const base = +$('octave').value, whites = [0, 2, 4, 5, 7, 9, 11, 12].filter(n => base + n <= 86);
    const width = 100 / whites.length;
    whites.forEach((off, i) => { const n = base + off, el = document.createElement('button'); el.className = 'white'; el.dataset.n = n; el.style.left = i * width + '%'; el.style.width = width + '%'; el.setAttribute('aria-label', noteName(n)); el.innerHTML = `<span>${noteName(n)}</span>`; holder.append(el); });
    const blacks = [[1, 0], [3, 1], [6, 3], [8, 4], [10, 5]];
    for (const [off, pos] of blacks) { if (base + off > 86) continue; const el = document.createElement('button'); el.className = 'black'; el.dataset.n = base + off; el.style.left = `calc(${(pos + 1) * width}% - ${width * .3}%)`; el.style.width = width * .6 + '%'; el.setAttribute('aria-label', noteName(base + off)); holder.append(el); }
    holder.querySelectorAll('button').forEach(el => {
      el.onpointerdown = e => { e.preventDefault(); el.classList.add('pressed'); el.setPointerCapture(e.pointerId); audition($('live-patch').value, +el.dataset.n, +$('live-velocity').value, .8); };
      el.onpointerup = el.onpointercancel = () => el.classList.remove('pressed');
      el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); audition($('live-patch').value, +el.dataset.n, +$('live-velocity').value, .8); } };
    });
  }
  window.addEventListener('keydown', e => {
    if (e.target.matches('input,select,textarea,button') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) toggle(); }
    else if (e.key === 'Escape') { stop(); }
    else if (keyMap[e.key.toLowerCase()] !== undefined && !e.repeat) { const n = +$('octave').value + keyMap[e.key.toLowerCase()]; if (n <= 86) { audition($('live-patch').value, n, +$('live-velocity').value, .8); document.querySelectorAll(`[data-n="${n}"]`).forEach(el => el.classList.add('pressed')); } }
  });
  window.addEventListener('keyup', () => document.querySelectorAll('.pressed').forEach(el => el.classList.remove('pressed')));
  $('record').onclick = () => { recording = !recording; $('record').textContent = '跟弹录入：' + (recording ? '开' : '关'); $('record').setAttribute('aria-pressed', String(recording)); if (recording) status('跟弹录入已打开：播放时弹下的音会写进正在播放段落的旋律轨。'); };

  /* ---------- files ---------- */
  $('export-project').onclick = () => { project.title = $('saveName').value.trim().slice(0, 60) || '未命名'; persist(); download(new Blob([JSON.stringify(project)], { type: 'application/json' }), project.title + '.echo-blocks.json'); status('已导出工程文件。导入它可以继续修改，不包含音色库。'); };
  $('import-project').onclick = () => $('project-file').click();
  $('project-file').onchange = async e => { const f = e.target.files[0]; try { if (!f) return; if (f.size > 4000000) throw Error('工程不能超过 4 MB。'); install(M.validate(JSON.parse(await f.text())), `已读入「${project.title}」。你可以继续修改。`); } catch (err) { status('未能读取工程：' + err.message); } e.target.value = ''; };
  $('saveName').onchange = e => change(() => { project.title = e.target.value.trim().slice(0, 60) || '未命名'; });
  $('export-wav').onclick = async () => {
    const el = $('export-wav'); el.disabled = true; stop();
    try {
      status('正在混音整首歌曲…');
      const snap = JSON.parse(JSON.stringify(project));
      // The mix reads the raw PCM at its native rate, independent of the live audio context.
      const bytes = await E.Mix.wav(snap, async id => E.pcm(new Uint8Array(await (await fetch('samples/' + id + '.wav')).arrayBuffer())));
      download(new Blob([bytes], { type: 'audio/wav' }), snap.title + '.wav');
      status('整首混音已导出为 44.1 kHz 立体声 WAV。工程仍保留在页面中。');
    } catch (e) { status('混音未完成：' + e.message + '。你仍可以导出工程。'); }
    finally { el.disabled = false; }
  };
  $('export-midi').onclick = () => { download(new Blob([E.Mix.midi(project)], { type: 'audio/midi' }), project.title + '.midi'); status('已导出 MIDI，可以带进任何编曲软件。'); };
  $('octave').onchange = keyboard;

  /* ---------- boot ---------- */
  for (const p of M.PATCHES.filter(p => !M.DRUMS.includes(p.id))) $('live-patch').append(new Option(p.name, p.id));
  for (let n = 48; n <= 74; n += 12) $('octave').append(new Option('C' + (n / 12 - 1), String(n)));
  $('octave').value = '60';
  $('patch-list').replaceChildren(...M.PATCHES.map(p => { const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); d.style.setProperty('--track', p.color); dt.textContent = p.name; dd.textContent = p.text; d.append(dt, dd); return d; }));
  $('bank-info').textContent = '9 种音色 · 115 个采样 · 22.05 kHz / 16-bit 单声道';
  
  persist(); draw(); keyboard(); drawIdle();
  document.documentElement.dataset.ready = 'true';
  window.echoDiagnostics = () => ({ audioState: audio ? audio.state : 'not-started', playing: !!(play && play.playing), sel, bar, blocks: project.blocks.length, samples: loader ? loader.cache.size : 0, ready: true });
})();
