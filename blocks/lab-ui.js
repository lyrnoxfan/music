(() => {
  'use strict';
  const $ = id => document.getElementById(id), KEY = 'one-song.sketch.v3';
  const random = () => crypto.getRandomValues(new Uint32Array(1))[0];
  let state = Lab.initial(), player = null, playhead = -1, drawing = null;
  try { const saved = localStorage.getItem(KEY); if (saved) state = Lab.validate(JSON.parse(saved)); } catch {}
  const voice = id => Lab.VOICES.find(v => v.id === id);
  const tint = hex => { const n = parseInt(hex.slice(1), 16); return `rgb(${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map(c => Math.round(c + (255 - c) * .18)).join(',')})`; };
  const tone = id => tint(AudioEngine.patches[id].color);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };
  const status = text => { $('lab-status').textContent = text; };

  function drawLane(canvas, part) {
    const ratio = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight, { top, bottom, rest } = Lab.PAD;
    if (canvas.width !== Math.round(w * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
    const g = canvas.getContext('2d'), list = Lab.scaleNotes(part.id), color = tone(part.id), on = part.on;
    const X = i => (i + .5) / Lab.STEPS * w, Y = n => n === null ? h - rest / 2 - 2 : top + (1 - list.indexOf(n) / (list.length - 1)) * (h - bottom);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#1a2338'); sky.addColorStop(1, '#101726'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.lineWidth = 1;
    for (let i = 0; i < 4; i++) { const y = Math.round(top + i / 3 * (h - bottom)) + .5; g.strokeStyle = '#ffffff10'; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let i = 0; i <= Lab.STEPS; i++) { const x = Math.round(i / Lab.STEPS * w) + .5; g.strokeStyle = i % 4 ? '#ffffff0a' : '#ffffff2c'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h - rest); g.stroke(); }
    g.fillStyle = '#ffffff0f'; g.fillRect(0, h - rest, w, rest);
    g.font = '10px system-ui'; g.textBaseline = 'middle'; g.textAlign = 'center';
    for (let i = 0; i < Lab.STEPS; i++) { g.fillStyle = i % 4 ? '#ffffff42' : '#ffffffa0'; g.fillText(String(i + 1), X(i), h - rest / 2); }
    g.textAlign = 'left'; g.fillStyle = '#ffffff70'; g.fillText('高', 8, top - 4); g.fillText('留白', 8, h - rest - 9);
    g.beginPath(); part.notes.forEach((n, i) => i ? g.lineTo(X(i), Y(n)) : g.moveTo(X(i), Y(n)));
    g.lineJoin = g.lineCap = 'round';
    if (on) { g.shadowColor = color; g.shadowBlur = 12; }
    g.strokeStyle = on ? color : '#ffffff36'; g.lineWidth = 3; g.stroke(); g.shadowBlur = 0;
    part.notes.forEach((n, i) => {
      g.beginPath(); g.arc(X(i), Y(n), n === null ? 2.5 : 4.5, 0, 6.2832);
      g.fillStyle = on ? (n === null ? '#ffffff66' : '#fff') : '#ffffff36'; g.fill();
      if (on && n !== null) { g.lineWidth = 2; g.strokeStyle = color; g.stroke(); }
    });
    if (playhead >= 0) { const x = X(playhead), beam = g.createLinearGradient(x - 14, 0, x + 14, 0); beam.addColorStop(0, '#ffffff00'); beam.addColorStop(.5, '#ffffff5c'); beam.addColorStop(1, '#ffffff00'); g.fillStyle = beam; g.fillRect(x - 14, 0, 28, h); }
  }
  function redraw() { document.querySelectorAll('.pitch-line').forEach((c, i) => { if (state.parts[i]) drawLane(c, state.parts[i]); }); }
  function point(event, part, canvas, readout) {
    const r = canvas.getBoundingClientRect(), step = Math.max(0, Math.min(15, Math.floor((event.clientX - r.left) / r.width * 16)));
    const note = Lab.pitchAt(part.id, event.clientY - r.top, r.height);
    part.notes[step] = note; readout.textContent = `第 ${step + 1} 拍 · ${Lab.noteName(note)}`; drawLane(canvas, part);
  }
  function button(text, label, action, cls) { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.setAttribute('aria-label', label); b.title = label; b.className = cls; b.onclick = action; return b; }
  function closePickers() { document.querySelectorAll('.picker.open').forEach(p => p.classList.remove('open')); }
  function card(part) {
    const el = document.createElement('article');
    el.className = 'instrument' + (part.on ? '' : ' muted'); el.style.setProperty('--tone', tone(part.id));
    const head = document.createElement('header');
    const swatch = document.createElement('i'); swatch.className = 'swatch';
    const nth = Lab.ordinal(state, part), total = state.parts.filter(p => p.id === part.id).length;
    const nameButton = button('', `更换乐器，当前 ${voice(part.id).name}`, e => { e.stopPropagation(); closePickers(); picker.classList.toggle('open'); }, 'voice-btn');
    nameButton.innerHTML = `<strong>${voice(part.id).name}</strong><span>${total > 1 ? ' · 第 ' + nth + ' 件' : voice(part.id).family === 'lead' ? '旋律' : voice(part.id).family === 'harmony' ? '和声' : '低音'}</span>`;
    const picker = document.createElement('div'); picker.className = 'picker';
    for (const [family, label] of Lab.FAMILIES) {
      const group = document.createElement('div'); group.className = 'picker-group';
      const title = document.createElement('h4'); title.textContent = label; group.append(title);
      const grid = document.createElement('div'); grid.className = 'picker-grid';
      Lab.VOICES.filter(v => v.family === family).forEach(v => {
        const item = button(v.name, `换成${v.name}`, () => { closePickers(); if (v.id === part.id) { status(`${v.name}已经在用了。`); return; } const from = part.id; part.id = v.id; part.notes = Lab.remap(part.notes, from, v.id); save(); render(); status(`已换成${v.name}，线的形状保持不变。`); }, 'picker-item' + (v.id === part.id ? ' current' : ''));
        if (v.id === part.id) item.setAttribute('aria-pressed', 'true');
        grid.append(item);
      });
      group.append(grid); picker.append(group);
    }
    const reroll = button('🎲', '只重画' + voice(part.id).name + '这一条线', () => { part.notes = Lab.randomLine(part.id, random()); save(); render(); status(`${voice(part.id).name}换了一条新线。`); }, 'reroll');
    const toggle = button('', (part.on ? '关闭' : '开启') + voice(part.id).name, () => { part.on = !part.on; save(); render(); }, 'toggle'); toggle.textContent = part.on ? '出声' : '静音'; toggle.setAttribute('aria-pressed', String(part.on));
    const remove = button('×', '移除' + voice(part.id).name, () => { stop(); state.parts.splice(state.parts.indexOf(part), 1); save(); render(); }, 'remove'); remove.disabled = state.parts.length === 1;
    head.append(swatch, nameButton, picker, reroll, toggle, remove);
    const lane = document.createElement('div'), canvas = document.createElement('canvas'), readout = document.createElement('output');
    lane.className = 'lane'; canvas.className = 'pitch-line'; canvas.setAttribute('aria-label', voice(part.id).name + '的音高线，上下拖动改变音高，拖到最底部留白');
    readout.className = 'readout'; readout.textContent = '拖动画线';
    canvas.addEventListener('pointerdown', e => { drawing = { canvas }; canvas.setPointerCapture(e.pointerId); point(e, part, canvas, readout); });
    canvas.addEventListener('pointermove', e => { if (drawing?.canvas === canvas) point(e, part, canvas, readout); });
    canvas.addEventListener('pointerup', () => { drawing = null; save(); status(`已修改${voice(part.id).name}的线。播放时可以继续画。`); });
    canvas.addEventListener('pointercancel', () => { drawing = null; save(); });
    lane.append(canvas, readout); el.append(head, lane);
    return el;
  }
  function render() {
    $('instruments').replaceChildren(...state.parts.map(card));
    $('add-instrument').textContent = '＋ 再加一件乐器';
    $('lab-count').textContent = `${state.parts.length} 件乐器 · ${state.parts.filter(p => p.on).length} 件在合奏`;
    $('lab-tempo').value = state.bpm; $('lab-bpm').textContent = state.bpm;
    redraw();
  }
  function playState() { const playing = !!player?.playing; $('lab-play').textContent = playing ? '■ 停止' : '▶ 播放合奏'; $('lab-play').classList.toggle('on', playing); }
  function stop() { if (player) { player.stop(); player = null; } playhead = -1; playState(); redraw(); }
  async function toggle() {
    if (player?.playing) { stop(); status('已停止。'); return; }
    if (!state.parts.some(p => p.on && p.notes.some(n => n !== null))) { status('先打开一件乐器，并给它的线上画出音高。'); return; }
    window.dispatchEvent(new Event('demo:pause')); stop();
    try {
      status('正在准备音色…');
      player = Lab.player(state, id => fetch('samples/' + id + '.wav'), step => { playhead = step; redraw(); }, () => { player = null; playhead = -1; playState(); redraw(); });
      await player.play(); playState(); status('正在循环合奏。拖动任何一条线，下一遍就会用上新的音高。');
    } catch (e) { stop(); status(e.message || '声音没有启动，请再试一次。'); }
  }
  $('lab-play').onclick = toggle;
  $('lab-random').onclick = () => { Lab.randomize(state, random()); save(); render(); status('每件乐器都换了一条新线。点「播放合奏」听听看。'); };
  $('add-instrument').onclick = () => { stop(); const id = Lab.add(state); if (id) { save(); render(); status(`已加入${voice(id).name}。同一种乐器可以加多件，一起叠加更厚。`); } };
  $('lab-tempo').oninput = e => { state.bpm = +e.target.value; $('lab-bpm').textContent = state.bpm; save(); };
  document.querySelectorAll('[data-mode]').forEach(tab => tab.onclick = () => {
    const lab = tab.dataset.mode === 'lab'; $('demo-view').hidden = lab; $('lab-view').hidden = !lab;
    document.querySelectorAll('[data-mode]').forEach(t => t.setAttribute('aria-pressed', String(t === tab)));
    if (lab) { window.dispatchEvent(new Event('demo:pause')); render(); } else stop();
  });
  document.addEventListener('click', () => closePickers());
  window.addEventListener('lab:stop', stop);
  window.addEventListener('resize', () => { if (!$('lab-view').hidden) redraw(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && player?.playing) stop(); });
  render();
  window.labDiagnostics = () => ({ parts: state.parts.map(p => ({ id: p.id, on: p.on, notes: p.notes.slice() })), bpm: state.bpm, playing: !!player?.playing });
})();
