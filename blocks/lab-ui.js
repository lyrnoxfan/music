(() => {
  'use strict';
  const $ = id => document.getElementById(id), KEY = 'one-song.sketch.v1';
  let state = Lab.initial(), player = null, playhead = -1, drawing = null;
  try { const saved = localStorage.getItem(KEY); if (saved) state = Lab.validate(JSON.parse(saved)); } catch {}
  const voice = id => Lab.VOICES.find(v => v.id === id);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };
  const status = text => { $('lab-status').textContent = text; };

  function drawLane(canvas, part) {
    const ratio = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight, rest = h - 25;
    if (canvas.width !== Math.round(w * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
    const g = canvas.getContext('2d'), color = AudioEngine.patches[part.id].color || '#3156d9';
    g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, w, h); g.fillStyle = '#17233a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffffff16'; g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = 12 + i / 4 * (h - 52); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let i = 0; i < 4; i++) { const x = i / 4 * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, rest); g.stroke(); }
    g.fillStyle = '#ffffff09'; g.fillRect(0, rest, w, h - rest);
    g.font = '10px system-ui'; g.fillStyle = '#ffffff70'; g.fillText('高', 8, 16); g.fillText('留白', 8, h - 8);
    const X = i => (i + .5) / Lab.STEPS * w, Y = n => n === null ? rest + 10 : 10 + (1 - Lab.scaleNotes(part.id).indexOf(n) / (Lab.scaleNotes(part.id).length - 1)) * (h - 40);
    g.beginPath(); part.notes.forEach((n, i) => i ? g.lineTo(X(i), Y(n)) : g.moveTo(X(i), Y(n)));
    g.strokeStyle = part.on ? color : '#ffffff30'; g.lineWidth = 3; g.lineJoin = 'round'; g.stroke();
    part.notes.forEach((n, i) => { g.beginPath(); g.arc(X(i), Y(n), 3.5, 0, Math.PI * 2); g.fillStyle = part.on ? color : '#ffffff30'; g.fill(); });
    if (playhead >= 0) { const x = (playhead + .5) / Lab.STEPS * w; g.fillStyle = '#ffffff70'; g.fillRect(x - 1, 0, 2, h); }
  }
  function point(event, part, canvas) {
    const r = canvas.getBoundingClientRect(), step = Math.max(0, Math.min(15, Math.floor((event.clientX - r.left) / r.width * 16)));
    part.notes[step] = Lab.pitchAt(part.id, event.clientY - r.top, r.height); drawLane(canvas, part);
  }
  function render() {
    $('instruments').replaceChildren(...state.parts.map((part, index) => {
      const card = document.createElement('article'); card.className = 'instrument' + (part.on ? '' : ' muted');
      const head = document.createElement('div'); head.className = 'instrument-head';
      const select = document.createElement('select'); select.setAttribute('aria-label', '选择第 ' + (index + 1) + ' 件乐器');
      Lab.VOICES.forEach(v => { const option = new Option(v.name, v.id); option.disabled = v.id !== part.id && state.parts.some(p => p.id === v.id); select.add(option); }); select.value = part.id;
      select.onchange = () => { stop(); part.id = select.value; part.notes = Lab.DEFAULTS[part.id].slice(); save(); render(); status('已换成' + voice(part.id).name + '，画一条新线试试。'); };
      const mute = document.createElement('button'); mute.textContent = part.on ? '已开启' : '已关闭'; mute.setAttribute('aria-pressed', String(part.on)); mute.setAttribute('aria-label', (part.on ? '关闭' : '开启') + voice(part.id).name);
      mute.onclick = () => { part.on = !part.on; save(); render(); };
      const remove = document.createElement('button'); remove.textContent = '×'; remove.setAttribute('aria-label', '移除' + voice(part.id).name); remove.disabled = state.parts.length === 1;
      remove.onclick = () => { stop(); state.parts.splice(index, 1); save(); render(); };
      head.append(select, mute, remove);
      const canvas = document.createElement('canvas'); canvas.className = 'pitch-line'; canvas.dataset.part = part.id; canvas.setAttribute('aria-label', voice(part.id).name + '音高曲线，上下拖动改变音高');
      canvas.addEventListener('pointerdown', e => { drawing = { part, canvas }; canvas.setPointerCapture(e.pointerId); point(e, part, canvas); });
      canvas.addEventListener('pointermove', e => { if (drawing?.canvas === canvas) point(e, part, canvas); });
      canvas.addEventListener('pointerup', () => { drawing = null; save(); status('已修改' + voice(part.id).name + '。播放时可以继续画。'); });
      canvas.addEventListener('pointercancel', () => { drawing = null; save(); });
      card.append(head, canvas); return card;
    }));
    $('add-instrument').disabled = state.parts.length >= 4;
    $('lab-tempo').value = state.bpm; $('lab-bpm').textContent = state.bpm;
    document.querySelectorAll('.pitch-line').forEach(c => drawLane(c, state.parts.find(p => p.id === c.dataset.part)));
  }
  function playState() { const playing = !!player?.playing; $('lab-play').textContent = playing ? '■ 停止' : '▶ 播放合奏'; }
  function stop() { if (player) { player.stop(); player = null; } playhead = -1; playState(); render(); }
  async function toggle() {
    if (player?.playing) { stop(); status('已停止。'); return; }
    if (!state.parts.some(p => p.on && p.notes.some(n => n !== null))) { status('先打开一件乐器，并给它的线上画出音高。'); return; }
    window.dispatchEvent(new Event('demo:pause')); stop();
    try {
      status('正在准备音色…'); player = Lab.player(state, id => fetch('samples/' + id + '.wav'), step => { playhead = step; document.querySelectorAll('.pitch-line').forEach(c => drawLane(c, state.parts.find(p => p.id === c.dataset.part))); }, () => { player = null; playState(); });
      await player.play(); playState(); status('正在循环合奏。拖动任何一条线，下一遍就会用上新的音高。');
    } catch (e) { stop(); status(e.message || '声音没有启动，请再试一次。'); }
  }
  $('lab-play').onclick = toggle;
  $('add-instrument').onclick = () => { stop(); const id = Lab.add(state); if (id) { save(); render(); status('已加入' + voice(id).name + '。'); } };
  $('lab-tempo').oninput = e => { state.bpm = +e.target.value; $('lab-bpm').textContent = state.bpm; save(); };
  document.querySelectorAll('[data-mode]').forEach(button => button.onclick = () => {
    const lab = button.dataset.mode === 'lab'; $('demo-view').hidden = lab; $('lab-view').hidden = !lab;
    document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    if (lab) { window.dispatchEvent(new Event('demo:pause')); render(); } else stop();
  });
  window.addEventListener('lab:stop', stop);
  window.addEventListener('resize', () => { if (!$('lab-view').hidden) render(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && player?.playing) stop(); });
  render(); window.labDiagnostics = () => ({ parts: state.parts.map(p => ({ id: p.id, on: p.on, notes: p.notes.slice() })), bpm: state.bpm, playing: !!player?.playing });
})();
