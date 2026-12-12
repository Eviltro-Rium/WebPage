// 透明画布与 draw-adventure.js 的 480 × 270 底图共用坐标和居中裁切。
(function () {
  const { sin, cos, PI, round, abs } = Math;
  const W = 480, H = 270;
  let canvas, ctx, paint, frame = null, last = null, time = 0;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  function pixel(x, y, color, alpha, width = 1, height = 1) {
    if (alpha <= 0) return;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = color;
    ctx.fillRect(round(x), round(y), width, height);
  }

  function glow(x, y, radius, color, intensity) {
    const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, color);
    light.addColorStop(1, 'transparent');
    pixel(x - radius, y - radius, light, intensity, radius * 2, radius * 2);
  }

  // 各层相位只取决于编号和可见时长，不消耗游戏随机数。
  function stars(t, skyHeight) {
    for (let i = 0; i < 54; i++) {
      const x = (i * 137 + 23) % W, y = (i * i * 13 + i * 7 + 5) % skyHeight;
      const light = (0.5 + 0.5 * sin(i * 51 + t * (1.1 + i % 5 * 0.24))) ** 5;
      pixel(x, y, '#fffdf3', light);
      if (i % 3 === 0) {
        pixel(x - 1, y, '#d1eaff', light * 0.66, 3);
        pixel(x, y - 1, '#d1eaff', light * 0.66, 1, 3);
      }
    }
  }

  function ripples(t, x, y, width, height, color) {
    for (let i = 0; i < 42; i++) {
      const wave = t * (1.5 + i % 4 * 0.5) + i * 21;
      const dx = (i * 71 % width) + 3 * sin(wave);
      pixel(x + dx, y + (i * 31 % height), color, 0.7 * sin(wave), 1 + i % 6);
    }
  }

  const lamps = [[131, 193, 3], [349, 193, 3], [201, 181, 2], [315, 181, 2], [300, 148, 1], [278, 148, 1]];
  function castle(t) {
    stars(t, 57);
    // 远处的蝙蝠掠过月亮后离开画面，每只翅膀略有错拍。
    for (let i = 0; i < 4; i++) {
      const x = (t * 23 + 15) % 610 - 20 - i * 12;
      const y = 76 + 16 * sin(x / 60) + 3 * sin(x / 9 + i) - (i % 3) * 6;
      const wing = round(sin(t * 10 + i * 4));
      pixel(x - 1, y, '#211e42', 0.96, 3);
      for (const side of [-1, 1]) {
        pixel(x + side * 2, y + wing, '#211e42', 0.96);
        pixel(x + side * 3, y + wing * 2, '#211e42', 0.88);
      }
    }
    // 流星从城堡左侧的星空划过，尾迹逐像素淡出。
    const pass = (t + 4) % 13;
    if (pass < 1.6) {
      for (let i = 0; i < 24; i++) {
        pixel(216 - pass * 78 + i, pass * 37 - i * 0.48, '#e2f4ff', (1 - i / 24) * sin(pass * PI / 1.6));
      }
    }
    for (const [x, y, size] of lamps) {
      const flame = 0.54 + 0.21 * sin(3 * t + x) + 0.12 * cos(7 * t + y + x);
      glow(x, y, size * 8, '#ff9736', flame);
      pixel(x - 1, y - size, '#fffee2', flame, 2, 2 * size);
    }
    ripples(t, 88, 178, 29, 61, '#ffe7be');
    ripples(t, 359, 192, 30, 45, '#b1b8ef');
  }

  function forest(t) {
    // 两级瀑布的水线与下游反光。
    for (const [x, y, w, h] of [[215, 173, 51, 9], [226, 199, 42, 10]]) {
      for (let i = 0; i < 18; i++) {
        const dy = (i * 7 + t * (12 + i % 5)) % h;
        pixel(x + i * 19 % w, y + dy, '#f5fff1', 0.8, 1, 3);
      }
    }
    ripples(t, 231, 214, 29, 51, '#e0ffe0');
    for (let i = 0; i < 36; i++) {
      const x = 12 + i * 139 % 455 + 10 * sin(t * 0.67 + i);
      const y = 60 + i * 53 % 192 + 7 * cos(t * 0.9 + i * 9);
      const light = 0.5 + 0.5 * sin(t * (1.2 + i % 3 * 0.4) + i * 13);
      if (light > 0.1) glow(x, y, 6, '#caff54', light * 0.48);
      pixel(x, y, '#ffff91', light, i % 4 ? 1 : 2);
    }
    for (let i = 0; i < 12; i++) {
      const y = (i * 83 + t * (8 + i % 5)) % H;
      const x = 18 + i * 109 % 431 + 12 * sin(y * 0.09 + i);
      pixel(x, y, '#93cc49', 0.84, 3);
      pixel(x + 1, y + round(sin(y * 0.25)), '#e3ec76', 0.86, 2);
    }
  }

  function desert(t) {
    glow(346, 76, 65, '#fff28c', 0.23 + 0.1 * sin(t * 1.3));
    // 阵风沿沙丘掠过，远处移动较慢，近处夹带短沙线。
    for (let i = 0; i < 9; i++) {
      const speed = 19 + i * 5;
      const x = (i * 173 + t * speed) % 620 - 85;
      const y = 145 + i * 14 + 5 * sin(0.036 * x + i);
      const gust = 0.34 + 0.23 * sin(t * 1.7 + i * 11);
      for (let j = 0; j < 22; j++) {
        const dx = j * 37 % 89;
        const dy = 3 * sin(dx * 0.08 + t + i) + j * 13 % 9;
        pixel(x + dx, y + dy, '#ffe494', gust, j % 5 ? 1 : 4 + i);
      }
    }
    // 小沙旋沿地平线移动，越接近地面越窄。
    const cx = (t * 11 + 132) % 550 - 35;
    for (let i = 0; i < 64; i++) {
      const h = (t * 10 + i * 17) % 35;
      const drift = sin(t * 1.6 - h * 0.08) * h * 0.2;
      const dx = cos(i * 19 + 5 * t) * (2 + h * 0.36);
      pixel(cx + drift + dx, 192 - h, '#ffecb0', 0.55 * (1 - h / 35), 1 + i % 4);
    }
  }

  function ocean(t) {
    // 沿底图极光帘幕移动亮带，山尖处收短，保留雪峰的轮廓。
    for (let x = 0; x < W; x += 2) {
      const edge = 71 + 29 * sin(x * 0.018) + 10 * cos(x * 0.044) + 4 * sin(x * 0.115);
      const y = Math.min(edge, 45 + abs(x - 65) * 1.5, 65 + abs(x - 431) * 1.5);
      const light = (0.5 + 0.5 * sin(x * 0.066 - t * 0.9 + sin(x * 0.12 + t))) ** 2;
      for (let k = 0; k < 10; k++) {
        pixel(x, y - 4 * k - 4, '#69ffe1', 0.36 * light * (1 - k / 10) ** 2, 2, 4);
      }
    }
    stars(t, 40);
    ripples(t, 296, 142, 41, 72, '#f0ffff');
    for (let i = 0; i < 85; i++) {
      const depth = i % 4 + 1;
      const y = (i * 73 + t * (4 + 3 * depth)) % H;
      const x = (i * 137 + t * depth * 2 + 5 * sin(y / 16 + i) + W) % W;
      pixel(x, y, '#f6ffff', 0.25 + 0.16 * depth, i % 8 === 3 ? 2 : 1);
    }
  }

  function volcano(t) {
    glow(309, 64, 43, '#ff8618', 0.47 + 0.2 * sin(3 * t));
    // 火山口的喷溅有独立初速和重力，浮灰则随热流上升。
    for (let i = 0; i < 46; i++) {
      const age = (t + i * 0.79) % 2;
      const vx = i * 29 % 46 - 23, vy = 55 + i * 13 % 38;
      const y = 64 - vy * age + 46 * age * age;
      if (y > 64) continue;
      pixel(309 + vx * age, y, '#fff194', 1 - age / 2, 1, 2);
    }
    for (let i = 0; i < 65; i++) {
      const rise = (i * 83 + t * (12 + i % 19)) % H;
      const x = i * 139 % W + 7 * sin(rise / 19 + i) + rise * 0.06;
      const heat = (1 - rise / H) * (0.72 + 0.28 * sin(5 * t + i));
      if (i % 6 === 0) glow(x, H - rise, 5, '#ff4f0d', heat);
      pixel(x, H - rise, i % 3 ? '#ff8e1e' : '#ffed73', heat, 1, 1 + i % 2);
    }
    // 与底图熔岩河道的中心线同步。
    for (let i = 0; i < 48; i++) {
      const y = 186 + (t * 12 + i * 37) % 84;
      const x = 293 + 47 * sin(y / 16) + (i % 9 - 4) * (1 + (y - 178) * 0.07);
      pixel(x, y, '#fff27e', 0.66, 2 + i % 6);
    }
  }

  const scenes = { Castle: castle, Forest: forest, Desert: desert, Frozen_Ocean: ocean, Volcano: volcano };

  function tick(now) {
    if (last === null || now - last >= 1000 / 15 - 1) {
      if (last !== null) time += Math.min(150, now - last) / 1000;
      last = now;
      ctx.clearRect(0, 0, W, H);
      paint(time);
    }
    frame = window.requestAnimationFrame(tick);
  }

  function sync() {
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = last = null;
    ctx.clearRect(0, 0, W, H);
    if (!document.hidden && !reduced?.matches) frame = window.requestAnimationFrame(tick);
  }

  function stop() {
    if (!ctx) return;
    if (frame !== null) window.cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', sync);
    reduced?.removeEventListener?.('change', sync);
    canvas.remove();
    canvas = ctx = frame = last = null;
  }

  function show(host, name) {
    if (!window.requestAnimationFrame) return;
    if (ctx && canvas.parentNode !== host) stop();
    if (!ctx) {
      canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      ctx = canvas.getContext('2d');
      if (!ctx) return;
      host.appendChild(canvas);
      document.addEventListener('visibilitychange', sync);
      reduced?.addEventListener?.('change', sync);
    }
    paint = scenes[name] || castle;
    time = 0;
    sync();
  }

  window.AdventureSceneMotion = { show, stop };
})();
