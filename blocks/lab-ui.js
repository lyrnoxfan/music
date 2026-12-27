(() => {
  'use strict';
  const $ = id => document.getElementById(id), KEY = 'one-song.sketch.v3';
  const random = () => crypto.getRandomValues(new Uint32Array(1))[0];
  let state = Lab.initial(), player = null, playhead = -1, drawing = null, hover = null;
  try { const saved = localStorage.getItem(KEY); if (saved) state = Lab.validate(JSON.parse(saved)); } catch {}
  const voice = id => Lab.VOICES.find(v => v.id === id);
  const tone = id => AudioEngine.patches[id].color || '#3156d9';
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };
  const status = text => { $('lab-status').textContent = text; };
  const LEN_MIN = Lab.MIN_STEPS, LEN_MAX = Lab.MAX_STEPS;
  const sliderToLen = v => Math.round(LEN_MIN * Math.pow(LEN_MAX / LEN_MIN, v / 1000));
  const lenToSlider = n => Math.round(1000 * Math.log(Math.max(LEN_MIN, n) / LEN_MIN) / Math.log(LEN_MAX / LEN_MIN));

  function drawLane(canvas, part) {
    const ratio = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight, { top, bottom, rest } = Lab.PAD;
    if (canvas.width !== Math.round(w * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
    const g = canvas.getContext('2d'), list = Lab.scaleNotes(part.id), color = tone(part.id), on = part.on, single = list.length === 1;
    const N = part.notes.length || Lab.DEFAULT_STEPS, midY = top + (h - bottom) * .45;
    const X = i => (i + .5) / N * w, Y = n => n === null ? h - rest / 2 - 2 : single ? midY : top + (1 - list.indexOf(n) / (list.length - 1)) * (h - bottom);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.fillStyle = '#fbf9f0'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f3eedd'; g.fillRect(0, h - rest, w, rest);
    g.font = '10px system-ui'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#b2a992'; g.fillText(single ? '敲' : '高', 8, top - 4); g.fillText('留白', 8, h - rest - 9);
    g.lineJoin = g.lineCap = 'round';
    // No grid: one smooth curve for each stretch of sounding notes, rests leave gaps.
    const yAt = i => Y(part.notes[i]);
    for (let i0 = 0; i0 < N; ) {
      if (part.notes[i0] === null) { i0++; continue; }
      let i1 = i0; while (i1 + 1 < N && part.notes[i1 + 1] !== null) i1++;
      if (i0 === i1) { g.beginPath(); g.arc(X(i0), yAt(i0), 4, 0, 6.2832); g.fillStyle = on ? color : '#cdc7b5'; g.fill(); }
      else {
        const curve = () => { g.beginPath(); g.moveTo(X(i0), yAt(i0)); for (let k = i0 + 1; k <= i1; k++) { const xc = (X(k - 1) + X(k)) / 2, yc = (yAt(k - 1) + yAt(k)) / 2; g.quadraticCurveTo(X(k - 1), yAt(k - 1), xc, yc); } g.quadraticCurveTo(X(i1), yAt(i1), X(i1), yAt(i1)); };
        if (on) { g.save(); g.globalAlpha = .13; g.fillStyle = color; curve(); g.lineTo(X(i1), h - rest); g.lineTo(X(i0), h - rest); g.closePath(); g.fill(); g.restore(); }
        curve(); g.strokeStyle = on ? color : '#cdc7b5'; g.lineWidth = 3; g.stroke();
      }
      i0 = i1 + 1;
    }
    // Mark audible attacks, including each repeated note when enabled.
    if (on && w / N >= 6) {
      g.fillStyle = color;
      part.notes.forEach((note, i) => {
        if (note === null || (!state.retrigger && i && note === part.notes[i - 1])) return;
        g.beginPath();
        g.arc(X(i), Y(note), 3, 0, Math.PI * 2);
        g.fill();
      });
    }
    if (hover && hover.part === part && hover.i < N) {
      const hx = X(hover.i); g.save(); g.globalAlpha = .55; g.strokeStyle = on ? color : '#cdc7b5'; g.lineWidth = 1.5; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(hx, 4); g.lineTo(hx, h - rest); g.stroke(); g.restore();
      if (part.notes[hover.i] !== null) { g.beginPath(); g.arc(hx, yAt(hover.i), 6, 0, 6.2832); g.lineWidth = 2; g.strokeStyle = on ? color : '#cdc7b5'; g.stroke(); }
    }
    if (playhead >= 0) { const x = X(playhead); g.fillStyle = '#c9502b1c'; g.fillRect(x - 14, 0, 28, h); g.fillStyle = '#c9502b'; g.fillRect(x - 1, 0, 2, h); }
  }
  function redraw() { document.querySelectorAll('.pitch-line').forEach((c, i) => { if (state.parts[i]) drawLane(c, state.parts[i]); }); }
  function point(event, part, canvas, readout) {
    const r = canvas.getBoundingClientRect(), N = part.notes.length;
    const step = Math.max(0, Math.min(N - 1, Math.floor((event.clientX - r.left) / r.width * N)));
    const note = Lab.pitchAt(part.id, event.clientY - r.top, r.height);
    part.notes[step] = note; readout.textContent = `第 ${step + 1} 格 · ${Lab.noteName(note)}`; drawLane(canvas, part);
    return step;
  }
  function button(text, label, action, cls) { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.setAttribute('aria-label', label); b.title = label; b.className = cls; b.onclick = action; return b; }
  function closePickers() { document.querySelectorAll('.picker.open').forEach(p => {
    p.classList.remove('open');
    p.previousElementSibling.setAttribute('aria-expanded', 'false');
  }); }
  function card(part) {
    const el = document.createElement('article');
    el.className = 'instrument' + (part.on ? '' : ' muted'); el.style.setProperty('--tone', tone(part.id));
    const head = document.createElement('div'); head.className = 'instrument-head';
    const swatch = document.createElement('i'); swatch.className = 'swatch';
    const nth = Lab.ordinal(state, part), total = state.parts.filter(p => p.id === part.id).length;
    const nameButton = button('', `更换乐器，当前 ${voice(part.id).name}`, e => {
      e.stopPropagation();
      const open = picker.classList.contains('open');
      closePickers();
      if (open) return;
      if (!picker.childElementCount) populatePicker();
      picker.classList.add('open');
      nameButton.setAttribute('aria-expanded', 'true');
    }, 'voice-btn');
    nameButton.innerHTML = `<strong>${voice(part.id).name}</strong><span>${total > 1 ? ' · 第 ' + nth + ' 件' : Object.fromEntries(Lab.FAMILIES)[voice(part.id).family]}</span>`;
    const picker = document.createElement('div'); picker.className = 'picker';
    nameButton.setAttribute('aria-expanded', 'false');
    function populatePicker() {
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
    }
    const reroll = button('🎲', '只重画' + voice(part.id).name + '这一条线', () => { part.notes = Lab.randomLine(part.id, random(), state.steps); save(); render(); status(`${voice(part.id).name}换了一条新线。`); }, 'icon-btn reroll');
    const toggle = button('', (part.on ? '关闭' : '开启') + voice(part.id).name, () => { part.on = !part.on; save(); render(); }, 'icon-btn toggle'); toggle.textContent = part.on ? '出声' : '静音'; toggle.setAttribute('aria-pressed', String(part.on));
    const remove = button('×', '移除' + voice(part.id).name, () => { stop(); state.parts.splice(state.parts.indexOf(part), 1); save(); render(); }, 'icon-btn remove'); remove.disabled = state.parts.length === 1;
    head.append(swatch, nameButton, picker, reroll, toggle, remove);
    const lane = document.createElement('div'), canvas = document.createElement('canvas'), readout = document.createElement('output');
    lane.className = 'lane'; canvas.className = 'pitch-line'; canvas.setAttribute('aria-label', voice(part.id).name + '的音高线，上下拖动改变音高，拖到最底部留白');
    readout.className = 'readout'; readout.textContent = '拖动画线';
    canvas.addEventListener('pointerdown', e => { drawing = { canvas, last: point(e, part, canvas, readout) }; hover = { part, i: drawing.last }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (drawing?.canvas !== canvas) return;
      const step = point(e, part, canvas, readout), note = part.notes[step];
      // A fast stroke fills every column it crossed: no skipped holes.
      for (let i = Math.min(drawing.last, step); i <= Math.max(drawing.last, step); i++) part.notes[i] = note;
      drawing.last = step; hover = { part, i: step }; drawLane(canvas, part);
    });
    canvas.addEventListener('pointerleave', () => { if (!drawing) { hover = null; drawLane(canvas, part); } });
    canvas.addEventListener('pointerup', () => { drawing = null; hover = null; drawLane(canvas, part); save(); status(`已修改${voice(part.id).name}的线。播放时可以继续画。`); });
    canvas.addEventListener('pointercancel', () => { drawing = null; hover = null; drawLane(canvas, part); save(); });
    lane.append(canvas, readout); el.append(head, lane);
    return el;
  }
  function render() {
    $('instruments').replaceChildren(...state.parts.map(card));
    $('add-instrument').disabled = state.parts.length >= Lab.HARD_LIMIT;
    $('add-instrument').textContent = '＋ 再加一件乐器';
    $('lab-count').textContent = `${state.parts.length} 件乐器 · ${state.parts.filter(p => p.on).length} 件在合奏`;
    $('lab-tempo').value = state.bpm; $('lab-bpm').textContent = state.bpm;
    $('lab-length').textContent = state.steps || (state.parts[0]?.notes.length ?? 0);
    $('lab-size').value = String(lenToSlider(state.steps));
    showMode();
    redraw();
  }
  function showMode() {
    $('lab-retrigger').checked = state.retrigger;
    $('lab-articulation').textContent = state.retrigger ? '每格重新起音' : '连续同音合成长音';
  }
  function playState() {
    const button = $('lab-play');
    button.textContent = player?.playing ? '■ 停止' : player ? '取消加载' : '▶ 播放合奏';
    button.classList.toggle('on', !!player);
  }
  function stop() {
    player?.dispose();
    player = null;
    playhead = -1;
    playState();
    redraw();
  }
  async function toggle() {
    if (player) { stop(); status('已停止。'); return; }
    if (!state.parts.some(p => p.on && p.notes.some(n => n !== null))) { status('先打开一件乐器，并给它的线上画出音高。'); return; }
    window.dispatchEvent(new Event('demo:pause'));
    let current = null;
    try {
      status('正在准备音色…');
      current = Lab.player(state, id => fetch('samples/' + id + '.wav'), step => {
        playhead = step;
        redraw();
      }, null, status);
      player = current;
      playState();
      await current.play();
      if (current !== player) return;
      playState();
      status('正在循环合奏。播放时可以继续画线。');
    } catch (e) {
      if (current !== player) return;
      stop();
      status(e.message || '声音没有启动，请再试一次。');
    }
  }
  $('lab-play').onclick = toggle;
  $('lab-random').onclick = () => { Lab.randomize(state, random()); save(); render(); status('每件乐器都换了一条新线。点「播放合奏」听听看。'); };
  $('add-instrument').onclick = () => { stop(); const id = Lab.add(state); if (id) { save(); render(); status(`已加入${voice(id).name}。同一种乐器可以加多件，一起叠加更厚。`); } };
  $('lab-size').oninput = e => { $('lab-length').textContent = sliderToLen(+e.target.value); };
  $('lab-size').onchange = e => { Lab.resize(state, sliderToLen(+e.target.value)); save(); render(); status(`线路长度 ${state.steps} 格。`); };
  $('lab-retrigger').onchange = e => { state.retrigger = e.target.checked; showMode(); redraw(); save(); status(e.target.checked ? '同音重弹：相邻同音每格重新发音。' : '同音连奏：相邻同音合成一个长音。'); };
  $('lab-reset').onclick = () => { stop(); state = Lab.initial(); save(); render(); status('已恢复初始的两件乐器。'); };
  $('lab-tempo').oninput = e => { state.bpm = +e.target.value; $('lab-bpm').textContent = state.bpm; save(); };
  document.querySelectorAll('[data-mode]').forEach(tab => tab.onclick = () => {
    const lab = tab.dataset.mode === 'lab'; $('demo-view').hidden = lab; $('lab-view').hidden = !lab;
    document.querySelectorAll('[data-mode]').forEach(t => t.setAttribute('aria-pressed', String(t === tab)));
    try { localStorage.setItem('one-song.mode', lab ? 'lab' : 'demo'); } catch {}
    if (lab) { window.dispatchEvent(new Event('demo:pause')); render(); } else stop();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      document.querySelector('.picker.open')?.previousElementSibling.focus();
      closePickers();
    }
  });
  document.addEventListener('click', () => closePickers());
  window.addEventListener('keydown', e => { if (!e.repeat && e.code === 'Space' && !$('lab-view').hidden && !e.target.matches('input,textarea,select,button')) { e.preventDefault(); toggle(); } });
  window.addEventListener('lab:stop', stop);
  window.addEventListener('resize', () => { if (!$('lab-view').hidden) redraw(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && player) stop(); });
  render();
  try { if (localStorage.getItem('one-song.mode') === 'lab') document.querySelector('[data-mode="lab"]').click(); } catch {}
  window.labDiagnostics = () => ({ parts: state.parts.map(p => ({ id: p.id, on: p.on, notes: p.notes.slice() })), bpm: state.bpm, steps: state.steps, retrigger: state.retrigger, playing: !!player?.playing });
})();
