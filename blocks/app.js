(() => {
  'use strict';
  const $ = id => document.getElementById(id), random = () => crypto.getRandomValues(new Uint32Array(1))[0];
  let mood = 'sunny', rhythm = 'gentle', song = null, player = null, generation = 0, frame = null;
  const patch = id => AudioEngine.patches[id]?.name || id;
  const time = seconds => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  const status = text => { $('status').textContent = text; };
  const moodOf = () => Song.MOODS.find(m => m.id === mood);
  function selected(id, items, current, choose) {
    $(id).replaceChildren(...items.map(item => {
      const button = document.createElement('button'); button.dataset.value = item.id; button.setAttribute('aria-pressed', String(item.id === current));
      if (id === 'moods') { button.className = 'mood'; button.style.setProperty('--color', item.color); button.innerHTML = `<i></i><strong>${item.name}</strong><small>${item.text}</small>`; }
      else button.textContent = item.name;
      button.onclick = () => choose(item.id); return button;
    }));
  }
  function choices() {
    selected('moods', Song.MOODS, mood, id => { mood = id; choices(); if (song && song.mood !== id) status('心情已选好。点「再作一首」，听听新的旋律。'); });
    selected('rhythms', Song.RHYTHMS, rhythm, id => { rhythm = id; choices(); if (song && song.rhythm !== id) status('节奏已选好。点「再作一首」开始。'); });
  }
  function showSong() {
    document.title = song.title + ' · 一曲';
    $('track-title').textContent = song.title; $('track-meta').textContent = `${Song.instrumentNames(song).map(patch).join(' · ')} · ${song.bpm} BPM`;
    $('duration').textContent = time(Song.duration(song)); $('play').disabled = false; $('seek').disabled = false; $('download').disabled = false; $('save').disabled = false;
    $('cover').style.background = `linear-gradient(135deg, ${moodOf().color}, ${moodOf().color}bb)`; $('generate').innerHTML = '<span>✦</span> 再作一首';
  }
  function playState() {
    const playing = !!(player && player.playing); $('play').textContent = playing ? 'Ⅱ' : '▶'; $('play').setAttribute('aria-label', playing ? '暂停' : '播放'); $('player').classList.toggle('playing', playing);
    cancelAnimationFrame(frame); frame = null; if (playing) tick(); else drawWave();
  }
  function tick() {
    if (!player) return;
    $('elapsed').textContent = time(player.elapsed); $('seek').value = Math.min(1000, Math.round(player.elapsed / player.duration * 1000)); drawWave();
    if (player.playing) frame = requestAnimationFrame(tick);
  }
  function drawWave() {
    const c = $('wave'), ratio = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * ratio)) { c.width = Math.round(w * ratio); c.height = Math.round(h * ratio); }
    const g = c.getContext('2d'); g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, w, h);
    const data = new Uint8Array(128); data.fill(128); if (player) player.analyser.getByteTimeDomainData(data);
    g.beginPath(); g.strokeStyle = '#9c9582'; g.lineWidth = 1.5;
    data.forEach((v, i) => { const x = i / 127 * w, y = v / 255 * h; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
  }
  async function generate() {
    window.dispatchEvent(new Event('lab:stop'));
    const ticket = ++generation; if (player) player.dispose();
    song = Song.create(mood, rhythm, random()); showSong(); $('generate').disabled = true; $('play').disabled = true; status('正在把乐句和乐器放在一起…');
    try {
      player = AudioEngine.create(song, id => fetch('samples/' + id + '.wav'), { onEnd: message => { playState(); $('elapsed').textContent = time(player.duration); $('seek').value = 1000; status(message || '播放完毕。再听一次，或者再作一首。'); }, onError: status });
      await player.prepare(); if (ticket !== generation) return;
      await player.play(); playState(); status('正在播放。拖动进度条，或点左侧暂停。');
      try { localStorage.setItem('one-song.last', JSON.stringify(song)); } catch {}
    } catch (e) { status(e.message || '声音没有启动，请再点一次播放。'); $('play').disabled = false; }
    finally { if (ticket === generation) { $('generate').disabled = false; $('play').disabled = false; } }
  }
  $('generate').onclick = generate;
  $('play').onclick = async () => { if (!player) return; window.dispatchEvent(new Event('lab:stop')); try { await player.play(); playState(); status(player.playing ? '正在播放。' : '已暂停。'); } catch { status('声音没有启动，请再点一次播放。'); } };
  $('seek').oninput = () => { if (player) $('elapsed').textContent = time(player.duration * $('seek').value / 1000); };
  $('seek').onchange = () => { if (player) { player.seek($('seek').value / 1000); tick(); playState(); } };
  function download(blob, name) { const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
  $('save').onclick = () => { if (song) { download(new Blob([JSON.stringify(song)], { type: 'application/json' }), song.title + '.json'); status('曲谱已保存，包含这次的主题和配器。'); } };
  $('download').onclick = async () => {
    if (!song) return; const button = $('download'); button.disabled = true; status('正在把这首歌混成音频…');
    try { const bytes = await AudioEngine.wav(song, async id => AudioEngine.decode(new Uint8Array(await (await fetch('samples/' + id + '.wav')).arrayBuffer()))); download(new Blob([bytes], { type: 'audio/wav' }), song.title + '.wav'); status('WAV 音频已下载。'); }
    catch { status('导出没有完成，请再试一次。'); }
    finally { button.disabled = false; }
  };
  window.addEventListener('resize', drawWave);
  document.addEventListener('visibilitychange', () => { if (document.hidden && player?.playing) { player.pause(); playState(); status('页面进入后台，已暂停。'); } });
  window.addEventListener('keydown', e => { if (e.code === 'Space' && !$('demo-view').hidden && !e.target.matches('button,input')) { e.preventDefault(); if (player) $('play').click(); } });
  window.addEventListener('demo:pause', () => { if (player?.playing) { player.pause(); playState(); } });
  try { const saved = localStorage.getItem('one-song.last'); if (saved) { song = Song.validate(JSON.parse(saved)); mood = song.mood; rhythm = song.rhythm; showSong(); status('上一次的曲子还在。点播放继续听。'); } } catch {}
  choices(); drawWave(); document.documentElement.dataset.ready = 'true';
  window.songDiagnostics = () => ({ mood, rhythm, title: song?.title, playing: !!player?.playing, duration: song && Song.duration(song), ready: true });
})();
