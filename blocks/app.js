(() => {
  'use strict';
  const $ = id => document.getElementById(id), random = () => crypto.getRandomValues(new Uint32Array(1))[0];
  let mood = 'sunny', rhythm = 'gentle', song = null, player = null, generation = 0, frame = null;
  const patch = id => AudioEngine.patches[id]?.name || id;
  const time = seconds => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  const status = text => { $('status').textContent = text; };
  const moodOf = () => Song.MOODS.find(m => m.id === song.mood);
  const symbols = {
    sunny: '<circle cx="12" cy="12" r="5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
    rain: '<path d="M6 14a4 4 0 0 1 0-8 6 6 0 0 1 11 1 3.5 3.5 0 0 1 1 7ZM8 17l-1 3m6-3-2 5m7-5-1 3"/>',
    night: '<path d="M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12ZM17 2v7m-3.5-3.5h7"/>',
    float: '<path d="M10 3Q10 12 2 13q8 1 8 9 1-8 8-9-7-1-8-10ZM19 2v6m-3-3h6"/>',
    slow: '<path d="M2 8q5-5 10 0t10 0M2 13q5-5 10 0t10 0M2 18q5-5 10 0t10 0"/>'
  };
  function selected(id, items, current, choose) {
    $(id).replaceChildren(...items.map(item => {
      const button = document.createElement('button'); button.dataset.value = item.id; button.setAttribute('aria-pressed', String(item.id === current));
      if (id === 'moods') { button.className = 'mood'; button.style.setProperty('--color', item.color); button.innerHTML = `<i><svg aria-hidden="true" viewBox="0 0 24 24">${symbols[item.id]}</svg></i><strong>${item.name}</strong><small>${item.text}</small>`; }
      else button.textContent = item.name;
      button.onclick = () => {
        choose(item.id);
        $(id).querySelector('[aria-pressed=true]').focus({ preventScroll: true });
      }; return button;
    }));
  }
  function choices() {
    document.documentElement.style.setProperty('--mood', Song.MOODS.find(m => m.id === mood).color);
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
    if (!scrubbing) {
      $('elapsed').textContent = time(Math.min(player.elapsed, player.duration));
      $('seek').value = Math.min(1000, Math.round(player.elapsed / player.duration * 1000));
    }
    drawWave();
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
  let pending = false;
  function controls() {
    $('generate').disabled = pending;
    $('play').disabled = pending || !song;
    $('seek').disabled = pending || !song;
  }
  function pauseDemo() {
    if (!pending && !player?.playing) return;
    generation++;
    pending = false;
    player?.pause();
    controls();
    playState();
    status('已暂停。');
  }
  async function start() {
    if (!song || pending) return;
    window.dispatchEvent(new Event('lab:stop'));
    const ticket = ++generation;
    pending = true;
    controls();
    status('正在准备音色…');
    try {
      if (!player) {
        player = AudioEngine.create(song, id => fetch('samples/' + id + '.wav'), {
          onEnd(message) {
            if (!message) return;
            playState();
            $('elapsed').textContent = time(player.duration);
            $('seek').value = 1000;
            status('播放完毕。再听一次，或者再作一首。');
          },
          onError: status
        });
        player.seek($('seek').value / 1000);
      }
      await player.prepare();
      if (ticket !== generation) return;
      await player.play();
      if (ticket !== generation) return;
      playState();
      status('正在播放。拖动进度条，或点左侧暂停。');
      try { localStorage.setItem('one-song.last', JSON.stringify(song)); } catch {}
    } catch (e) {
      if (ticket === generation) status(e.message || '声音没有启动，请再点一次播放。');
    } finally {
      if (ticket === generation) {
        pending = false;
        controls();
      }
    }
  }
  $('generate').onclick = () => {
    player?.dispose();
    player = null;
    scrubbing = false;
    song = Song.create(mood, rhythm, random());
    $('elapsed').textContent = '00:00';
    $('seek').value = 0;
    showSong();
    playState();
    start();
  };
  $('play').onclick = () => player?.playing ? pauseDemo() : start();
  let scrubbing = false;
  $('seek').oninput = () => {
    scrubbing = true;
    $('elapsed').textContent = time(Song.duration(song) * $('seek').value / 1000);
  };
  $('seek').onchange = () => {
    scrubbing = false;
    player?.seek($('seek').value / 1000);
    $('elapsed').textContent = time(Song.duration(song) * $('seek').value / 1000);
    playState();
  };
  function download(blob, name) { const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
  $('save').onclick = () => { if (song) { download(new Blob([JSON.stringify(song)], { type: 'application/json' }), song.title + '.json'); status('曲谱已保存，包含这次的主题和配器。'); } };
  $('download').onclick = async () => {
    if (!song) return; const button = $('download'); button.disabled = true; status('正在把这首歌混成音频…');
    const current = song, cache = new Map();
    async function sample(id) {
      if (!cache.has(id)) {
        const response = await fetch('samples/' + id + '.wav');
        if (!response.ok) throw Error('音色加载失败');
        cache.set(id, AudioEngine.decode(new Uint8Array(await response.arrayBuffer())));
      }
      return cache.get(id);
    }
    try {
      const bytes = await AudioEngine.wav(current, sample);
      download(new Blob([bytes], { type: 'audio/wav' }), current.title + '.wav');
      if (song === current) status('WAV 音频已下载。');
    } catch {
      if (song === current) status('导出没有完成，请再试一次。');
    } finally {
      if (song === current) button.disabled = false;
    }
  };
  window.addEventListener('resize', drawWave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseDemo(); });
  window.addEventListener('keydown', e => { if (e.code === 'Space' && !$('demo-view').hidden && !e.target.matches('button,input')) { e.preventDefault(); if (!e.repeat && song) $('play').click(); } });
  window.addEventListener('demo:pause', pauseDemo);
  try { const saved = localStorage.getItem('one-song.last'); if (saved) { song = Song.validate(JSON.parse(saved)); mood = song.mood; rhythm = song.rhythm; showSong(); status('上一次的曲子还在。点播放继续听。'); } } catch {}
  choices(); drawWave(); document.documentElement.dataset.ready = 'true';
  window.songDiagnostics = () => ({ mood, rhythm, title: song?.title, playing: !!player?.playing, duration: song && Song.duration(song), ready: true });
})();
