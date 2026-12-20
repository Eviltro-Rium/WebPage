/* 标题画与冒险场景共用的离线像素画工具。每幅画使用独立种子。 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const W = 480, H = 270;

function mix(a, b, t) {
  const blend = shift => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
  return blend(16) << 16 | blend(8) << 8 | blend(0);
}

// 写入标准 RGB PNG，避免给静态站点增加运行时依赖。
function uint(value) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value >>> 0);
  return bytes;
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  let crc = -1;
  for (const byte of body) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return Buffer.concat([uint(data.length), body, uint(~crc)]);
}

function savePNG(file, width, height, pixels, alpha = false) {
  const stride = width * (alpha ? 4 : 3);
  const lines = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) pixels.copy(lines, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  fs.writeFileSync(file, Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([uint(width), uint(height), Buffer.from([8, alpha ? 6 : 2, 0, 0, 0])])),
    chunk('IDAT', zlib.deflateSync(lines)),
    chunk('IEND', Buffer.alloc(0))
  ]));
}

function createCanvas(seed) {
  const pixels = Buffer.alloc(W * H * 3);

  function rand(n) {
    seed = seed * 16807 % 2147483647;
    return Math.floor(seed / 2147483647 * n);
  }

  function dot(x, y, color) {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    pixels.writeUIntBE(color, (y * W + x) * 3, 3);
  }

  function tint(x, y, color, strength) {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const original = pixels.readUIntBE((y * W + x) * 3, 3);
    dot(x, y, mix(original, color, Math.min(1, Math.max(0, strength))));
  }
  function box(x, y, w, h, color) {
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) dot(x + i, y + j, color);
  }
  function oval(x, y, rx, ry, color) {
    for (let i = -ry; i <= ry; i++) {
      const span = Math.round(rx * Math.sqrt(1 - (i / ry) ** 2));
      box(x - span, y + i, 2 * span + 1, 1, color);
    }
  }
  function stroke(x, y, dx, dy, color) {
    const n = Math.max(Math.abs(dx), Math.abs(dy), 1);
    for (let i = 0; i <= n; i++) dot(x + i * dx / n, y + i * dy / n, color);
  }

  function cloud(x, y, size, base, lit) {
    for (let i = 0; i < size; i++) {
      const dx = rand(size * 4) - size * 2;
      const r = Math.ceil((size * 2 - Math.abs(dx)) * (3 + rand(6)) / 27) + 1;
      const top = y - rand(r);
      oval(x + dx, top - 1, r * 2, r, lit);
      oval(x + dx, top, r * 2 + 1, r, base);
    }
    box(x - size * 3, y + 2, size * 5, 2, base);
    box(x - size * 3 - 6, y + 6, size * 2, 1, lit);
  }

  function pine(x, y, h, dark, light) {
    box(x, y-h, 1, h, dark);
    for (let j = 2; j < h - 1; j++) {
      const w = Math.floor((j / 5 + 1) * (0.54 + (j % 6) / 10));
      box(x - w, y-h+j, w*2 + 1, 1, dark);
      if (rand(3)) box(x-w, y-h+j, rand(w+1), 1, light);
      if (rand(2)) dot(x+w+1, y-h+j+1, dark);
    }
  }

  // 山城。分面屋顶、砖墙、垛口和窗口分层绘制。
  const ink = 0x191939;
  function tower(x, y, w, h, roof, flag) {
    const l = x - w, top = y - h;
    box(l, top, w*2+1, h, ink);
    box(l+1, top+1, w*2-1, h-1, 0x463568);
    box(l+1, top+1, w-1, h-1, 0x805486);
    box(l, top+1, 1, h-1, 0xffac88);
    for (let i = 0; i < h; i++) {
      box(l + rand(w*2-1), top + rand(h), 2, 1, rand(2) ? 0x563872 : 0x674579);
    }
    for (let j = top + 4; j < y-4; j += 10) {
      for (let i = l+2; i <= x+w-3; i+=5) {
        box(i, j, 3, 5, ink);
        dot(i+1, j-1, ink);
        if (rand(4)) {
          box(i+1, j, 1, 4, 0xffaa58);
          box(i+1, j+1, 1, 2, 0xffed9d);
        }
      }
      box(l, j+6, w*2+1, 1, 0x332656);
    }
    if (roof) {
      for (let j = 0; j <= roof; j++) {
        const a = Math.round((w+3) * Math.pow(j/roof, 1.4));
        box(x-a, top-roof+j, a*2+1, 1, ink);
        box(x-a, top-roof+j, a, 1, 0x603e7d);
        if (a > 1) dot(x-a, top-roof+j, 0xff9873);
      }
      box(x-w-3, top+1, w*2+7, 2, ink);
    } else {
      for (let i = l; i <= x+w; i+=4) box(i, top-3, 2, 4, 0x463568);
    }
    if (flag) {
      const fy = top - roof - 11;
      box(x, fy, 1, 13, ink);
      dot(x, fy-1, 0xffde78);
      for (let i = 1; i < 16; i++) {
        const yy = fy + Math.round(Math.sin(i/2.6)*1.5);
        box(x+i, yy, 1, i < 9 ? 6 : 6 - (i-9)*0.7, 0xc32f58);
        box(x+i, yy, 1, 2, 0xff754a);
      }
    }
  }

  function save(name) {
    savePNG(path.join(__dirname, '../backgrounds/', name + '.png'), W, H, pixels);
  }
  return { W, H, rand, mix, dot, tint, box, oval, stroke, cloud, pine, tower, save };
}

module.exports = { createCanvas, savePNG, mix };
