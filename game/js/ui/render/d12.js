// 正十二面体由正二十面体对偶构造。每面固定编号，相对两面之和为 13。
(function (global) {
  const game = global.FurryGame || (global.FurryGame = {});
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = v => v.map(x => x / Math.hypot(...v));
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]
  ];
  const phi = (1 + Math.sqrt(5)) / 2;
  const axes = [[0, 1, phi], [0, -1, phi], [1, phi, 0], [-1, phi, 0], [phi, 0, 1], [-phi, 0, 1]];
  const normals = axes.concat(axes.slice().reverse().map(v => v.map(x => -x))).map(unit);
  const adjacent = (a, b) => dot(a, b) > 0.4 && dot(a, b) < 0.5;
  const faces = normals.map((normal, i) => {
    // 相邻三个面的法向量之和指向公共顶点，作为这个面的正上方。
    const a = normals.find(v => adjacent(normal, v));
    const b = normals.find(v => adjacent(normal, v) && adjacent(a, v));
    const vertex = unit(normal.map((x, j) => x + a[j] + b[j]));
    const distance = dot(vertex, normal);
    const down = unit(normal.map((x, j) => x * distance - vertex[j]));
    return { value: i + 1, normal, right: cross(down, normal), down, distance };
  });
  const radius = 94;
  const faceRadius = radius * Math.sqrt(1 - faces[0].distance ** 2);
  const corners = Array.from({ length: 5 }, (_, i) => {
    const angle = i * Math.PI * 2 / 5;
    return [Math.sin(angle) * faceRadius, -Math.cos(angle) * faceRadius];
  });
  const outline = corners.map(p => p.join(',')).join(' ');
  const light = unit([-0.5, -0.85, 0.65]);
  const colors = { success: 161, fail: 353 };

  // 在同一正交相机下旋转全部局部坐标轴，投影后数字与金边随面一起缩短。
  function pose(value, t) {
    const target = faces[value - 1];
    const left = 1 - t;
    const spin = left * left * Math.PI;
    const rocking = Math.sin(left * 34) * left * 0.42;
    const pitch = spin * 2.7 + 0.09 + rocking;
    const yaw = spin * 1.55 - 0.12;
    const roll = -spin * 0.85 + rocking;
    const cx = Math.cos(pitch), sx = Math.sin(pitch);
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cz = Math.cos(roll), sz = Math.sin(roll);
    function rotate(v) {
      const x = dot(v, target.right), y = dot(v, target.down), z = dot(v, target.normal);
      const y1 = y * cx - z * sx, z1 = y * sx + z * cx;
      const x2 = x * cy + z1 * sy;
      return [x2 * cz - y1 * sz, x2 * sz + y1 * cz, z1 * cy - x * sy];
    }
    return faces.map(face => {
      const n = rotate(face.normal);
      const [a, b] = rotate(face.right), [c, d] = rotate(face.down);
      const offset = radius * face.distance;
      return { value: face.value, n, matrix: [a, b, c, d, n[0] * offset, n[1] * offset] };
    });
  }

  function faceMarkup(value) {
    const size = value >= 10 ? 52 : 60;
    return `<g data-side="${value}">
      <polygon points="${outline}" stroke="#181229" stroke-width="4" stroke-linejoin="round"/>
      <polygon points="${outline}" transform="scale(.946)" fill="none" stroke="#ffce74" stroke-width="4" stroke-linejoin="round"/>
      <polygon points="${outline}" transform="scale(.858)" fill="none" stroke="#fff4b6" opacity=".43" stroke-width="1.7"/>
      <path d="M0 -46L44 -14L-27 37L-44 -14Z" fill="#fff" opacity=".06"/>
      <path d="M-5 -40 L0 -46 5 -40 0 -35Z" fill="#ffe8a3"/>
      <text x="0" y="${size * 0.34}" text-anchor="middle" font-size="${size}" font-family="monospace" font-weight="bold"
        fill="#fff8d6" stroke="#161329" stroke-width="5" paint-order="stroke">${value}</text>
      ${value === 6 || value === 9 ? '<path d="M-10 26H10" stroke="#fff8d6" stroke-width="3"/>' : ''}
    </g>`;
  }

  function create(host, value) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 200 200');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('d12-model');
    svg.innerHTML = '<ellipse cx="100" cy="183" rx="76" ry="12" fill="#090719" opacity=".52"/>' +
      '<g>' + faces.map(face => faceMarkup(face.value)).join('') + '</g>';
    host.appendChild(svg);
    const [shadow, body] = svg.children;
    return (progress, outcome) => {
      const projected = pose(value, progress);
      // 三段抛物线，碰地后弹跳高度和水平速度依次减小。
      const [start, end, height] = progress < 0.5 ? [0, 0.5, 34]
        : progress < 0.8 ? [0.5, 0.8, 13] : [0.8, 1, 4];
      const phase = (progress - start) / (end - start);
      const lift = height * 4 * phase * (1 - phase);
      const scale = 1 - lift / 260;
      const x = 100 - 33 * (1 - progress) ** 2;
      let bottom = 0;
      for (const { value: side, matrix, n } of projected) {
        const group = body.children[side - 1];
        group.style.display = n[2] > 0.001 ? '' : 'none';
        if (n[2] <= 0.001) continue;
        for (const [u, v] of corners) {
          bottom = Math.max(bottom, u * matrix[1] + v * matrix[3] + matrix[5]);
        }
        const lit = 0.5 + 0.5 * dot(light, n);
        const hue = colors[outcome] || 247;
        group.setAttribute('transform', 'matrix(' + matrix.join(' ') + ')');
        group.setAttribute('fill', `hsl(${hue}, 54%, ${10 + lit * 41}%)`);
        group.querySelector('text').style.opacity = Math.min(1, n[2] * 1.16);
      }
      shadow.setAttribute('cx', x);
      shadow.setAttribute('rx', 74 - lift);
      shadow.setAttribute('opacity', 0.54 - lift / 100);
      body.setAttribute('transform', `translate(${x} ${188 - bottom * scale - lift}) scale(${scale})`);
    };
  }

  function show(host, value, outcome, duration = 0, onLand) {
    if (!Number.isInteger(value) || value < 1 || value > 12) { onLand?.(); return; }
    const draw = create(host, value);
    if (!duration || !global.requestAnimationFrame || global.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      draw(1, outcome);
      onLand?.();
      return;
    }
    duration = game.CombatPlayback?.motion(duration) ?? duration;
    const start = global.performance.now();
    let frame;
    function animate(now) {
      if (!host.isConnected) return;
      draw(Math.min(1, Math.max(0, (now - start) / duration)));
      frame = global.requestAnimationFrame(animate);
    }
    draw(0);
    frame = global.requestAnimationFrame(animate);
    // 后台标签页可能暂停绘制，事件队列仍需在动画结束时继续。
    game.CombatRuntime.schedule(null, () => {
      global.cancelAnimationFrame(frame);
      draw(1, outcome);
      onLand?.();
    }, duration);
  }

  function showTheftResult(value, success) {
    return new Promise(resolve => {
      const overlay = document.createElement('div');
      overlay.className = 'dialog-overlay';
      overlay.innerHTML = '<div class="dialog-box"><div class="dialog-title">悍匪头套</div><div class="adv-glitch-die d12-die"></div><p class="theft-result" role="status">投掷中…</p><div class="dialog-buttons"><button class="ctrl-btn btn-play" disabled>确定</button></div></div>';
      document.body.appendChild(overlay);
      const button = overlay.querySelector('button');
      button.onclick = () => { overlay.remove(); resolve(); };
      game.Sound?.play('dice');
      show(overlay.querySelector('.d12-die'), value, success ? 'success' : 'fail', 800, () => {
        overlay.querySelector('.theft-result').textContent = '投出 ' + value + (success ? '，顺走成功' : '，未能顺走');
        button.disabled = false;
      });
    });
  }
  game.D12Model = { pose, show, showTheftResult };
})(window);
