// 只在本机播放。浏览器不支持音频、禁止存储或拒绝播放时，游戏仍可继续。
(function (global) {
  const game = global.FurryGame || (global.FurryGame = {});
  const Audio = global.AudioContext || global.webkitAudioContext;
  const doc = global.document;
  if (!doc?.addEventListener || !Audio) return;
  const key = 'furryTrial.sound';
  const buffers = new Map(), lastPlayed = new Map(), active = new Set();
  let context, master, resuming, pending, volume = 45, muted = false;
  try {
    const saved = JSON.parse(global.localStorage.getItem(key));
    if (saved && Number.isInteger(saved.volume) && saved.volume > 0 && saved.volume <= 100) {
      volume = saved.volume;
      muted = saved.muted === true;
    }
  } catch (_) { /* file:// 和隐私模式允许仅在本页保存。 */ }

  function unlock() {
    if (muted || doc.hidden) return;
    try {
      if (!context) {
        context = new Audio();
        master = context.createGain();
        master.gain.value = volume / 100;
        master.connect(context.destination);
      }
      if (context.state !== 'running' && !resuming) {
        const request = context.resume().catch(() => {});
        resuming = request;
        request.then(() => {
          if (resuming !== request) return;
          resuming = null;
          const cue = pending;
          pending = null;
          if (cue && context.state === 'running' && performance.now() - cue.time < 180) play(cue.name);
        });
      }
    } catch (_) { /* 下次操作再尝试。 */ }
  }

  function silence() {
    resuming = null;
    pending = null;
    for (const source of active) {
      try { source.stop(); } catch (_) { /* 已结束 */ }
    }
    active.clear();
    lastPlayed.clear();
  }

  function play(name) {
    if (!master || muted || doc.hidden) return;
    if (context.state !== 'running') {
      // 首次触摸后，部分浏览器会稍晚才完成解锁。过期的提示音不补播。
      if (resuming) pending = { name, time: performance.now() };
      return;
    }
    const now = context.currentTime;
    if (now - (lastPlayed.get(name) ?? -1) < (name === 'draw' ? 0.15 : 0.065)) return;
    try {
      let buffer = buffers.get(name);
      if (!buffer) {
        const data = game.SoundBank.synthesize(name);
        if (!data) return;
        buffer = context.createBuffer(1, data.length, game.SoundBank.rate);
        buffer.getChannelData(0).set(data);
        buffers.set(name, buffer);
      }
      // 只保留最近的四个声音，避免追赶在线事件时堆叠过多音尾。
      if (active.size >= 4) {
        const oldest = active.values().next().value;
        oldest.stop();
        active.delete(oldest);
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(master);
      source.onended = () => { active.delete(source); source.disconnect(); };
      source.start();
      active.add(source);
      lastPlayed.set(name, now);
    } catch (_) { /* 音效不能打断事件播放。 */ }
  }

  function syncControls() {
    for (const row of doc.querySelectorAll('.sound-controls')) {
      const button = row.querySelector('button');
      button.textContent = muted ? '🔇 已静音' : '🔊 音效';
      button.setAttribute('aria-pressed', String(!muted));
      row.querySelector('input').value = muted ? 0 : volume;
      row.querySelector('output').textContent = (muted ? 0 : volume) + '%';
    }
  }

  function setVolume(value) {
    muted = value === 0;
    if (muted) silence();
    else {
      volume = value;
      unlock();
    }
    if (master) master.gain.value = muted ? 0 : volume / 100;
    try { global.localStorage.setItem(key, JSON.stringify({ volume, muted })); } catch (_) {}
    syncControls();
  }

  function mount(host) {
    if (!host || host.querySelector('.sound-controls')) return;
    const row = doc.createElement('div');
    row.className = 'sound-controls';
    row.innerHTML = '<button type="button" aria-label="游戏音效"></button>' +
      '<input type="range" min="0" max="100" step="1" aria-label="音效音量"><output></output>';
    row.querySelector('button').addEventListener('click', () => {
      setVolume(muted ? volume : 0);
      play('select');
    });
    const slider = row.querySelector('input');
    slider.addEventListener('input', () => setVolume(Number(slider.value)));
    slider.addEventListener('change', () => play('select'));
    host.insertBefore(row, host.querySelector('.game-menu-btn'));
    syncControls();
  }

  // 首次手势解锁。只对界面操作作轻提示，战斗与交易由各自的播放/成功分支触发。
  doc.addEventListener('pointerup', unlock, true);
  doc.addEventListener('keydown', unlock, true);
  doc.addEventListener('click', event => {
    if (!event.isTrusted) return;
    unlock();
    const el = event.target.closest?.('button, .char-card, .adv-char-pick, .online-char, #player-hand .card-canvas');
    if (!el || el.disabled || el.closest('.sound-controls, .disabled')) return;
    if (el.matches('.char-card, .adv-char-pick, .online-char, .card-canvas, .home-mode-btn')) play('select');
    else if (el.matches('.start-btn, #adv-start, .home-cta, .home-online-btn')) play('confirm');
    else if (el.matches('.game-menu-close, .back-to-mode-btn, .game-menu-cancel, [data-trophy-discard]')) play('cancel');
    else if (el.matches('.menu-btn, .skill-book-btn, .home-secondary-btn, .history-btn, .log-toggle, .adv-combat-item, .ctrl-btn, .online-btn')) play('click');
  }, true);
  doc.addEventListener('visibilitychange', () => {
    if (!context) return;
    if (!doc.hidden) return unlock();
    silence();
    context.suspend().catch(() => {});
  });
  global.addEventListener('pagehide', silence);
  game.Sound = { play, mount };
})(window);
