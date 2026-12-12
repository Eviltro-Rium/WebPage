/* 用 node game/scripts/draw-title.js 重绘标题画面。静态页面只读取 PNG。 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const W = 480, H = 270;
const pixels = Buffer.alloc(W * H * 3);
let seed = 12333;
function rand(n) {
  seed = seed * 16807 % 2147483647;
  return Math.floor(seed / 2147483647 * n);
}
function mix(a, b, t) {
  const blend = shift => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
  return blend(16) << 16 | blend(8) << 8 | blend(0);
}
function dot(x, y, color) {
  x = Math.floor(x);
  y = Math.floor(y);
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  pixels.writeUIntBE(color, (y * W + x) * 3, 3);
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

// 夜幕、流星与月海。暖光只沿地平线和月亮周围扩散。
const sky = [0x141538, 0x252456, 0x404085, 0x7355a3, 0xc571ae, 0xfb938d, 0xffca89, 0xffebae];
for (let y = 0; y < 190; y++) {
  for (let x = 0; x < W; x++) {
    const r = Math.hypot(x - 338, y - 81);
    const v = Math.min(6.99, Math.floor((y + rand(3)) / 3) * 3 / 23);
    const base = mix(sky[Math.floor(v)], sky[Math.ceil(v)], v % 1);
    const halo = Math.max(0, 1 - r / 115);
    dot(x, y, mix(base, 0xffb37c, Math.floor(halo * halo * 22) / 22));
  }
}
for (let i = 0; i < 320; i++) {
  const x = rand(W), y = rand(121);
  const c = [0x8783ce, 0xd0b6e5, 0xffffda, 0xffcd99][rand(4)];
  if (i % 13 === 0) {
    box(x - 1, y, 3, 1, c);
    box(x, y - 2, 1, 5, c);
    dot(x, y, 0xfffbd7);
  } else dot(x, y, c);
}
for (const [x,y] of [[242,56],[412,42],[199,25]]) {
  for (let i = 0; i < 23; i++) dot(x + i, y - i * 0.48, mix(0xffefcc, 0x535092, i / 23));
  box(x, y, 2, 2, 0xfff4d8);
}
oval(338, 81, 40, 40, 0xffc883);
oval(338, 81, 39, 39, 0xffe29e);
oval(338, 80, 38, 38, 0xfff4c1);
for (let i = 0; i < 58; i++) {
  const x = rand(64) - 32, y = rand(64) - 32;
  if (x*x + y*y < 1030 && (x < -8 || y > 0)) oval(338+x, 81+y, 1+rand(5), 1+rand(3), 0xffebaf);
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
for (const [x, y, size] of [[42,68,29],[212,89,17],[267,74,11],[458,77,24],[407,89,12]]) {
  cloud(x, y, size, 0x8755a3, 0xde7ead);
}
for (const [x, y, size] of [[92,124,29],[247,113,24],[309,102,12],[441,114,22]]) {
  cloud(x, y, size, 0xe987a4, 0xffb89c);
}

// 从远峰到河谷。用短横线给受光坡面和水波加亮。
function ridge(level, amp, color, light) {
  let dy = 0;
  for (let x = 0; x < W; x++) {
    dy = dy * 0.94 + (rand(3) - 1) * 0.79;
    const slope = Math.sin(x * 0.069 + level) + 0.46 * Math.sin(x * 0.149 + level) + 0.22 * Math.cos(x * 0.37);
    const y = Math.round(level + dy + amp * slope);
    box(x, y, 1, 186 - y, color);
    if (Math.cos(x * 0.069 + level) < 0) {
      box(x, y, 1, rand(6) + 2, light);
      for (let j = 0; j < 3; j++) box(x, y + rand(11), rand(4), 1, light);
    }
  }
}
ridge(135, 13, 0xa65f9b, 0xdd80a1);
ridge(151, 9, 0x694d91, 0x9762a0);
ridge(169, 6, 0x444077, 0x765498);
for (let y = 178; y < 242; y++) {
  const t = (y - 178) / 64;
  const tile = mix(0xc47fac, 0x334787, t);
  box(0, y, W, 1, tile);
  for (let i = 0; i < 60; i++) {
    const x = rand(W);
    const shine = Math.abs(x - 327 + t * 32) < rand(36);
    box(x, y, rand(11) + 1, 1, shine ? mix(0xffde96, 0xeb76a3, t) : mix(tile, 0x7f64ae, rand(8) / 10));
  }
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
for (let x = 0; x < W; x++) {
  const bank = 178 + Math.abs(x - 315) * 0.29 + 2 * Math.sin(x * 0.12) + rand(2);
  box(x, 175, 1, bank - 175, 0x393666);
  pine(x, bank - 1, rand(11)+3, 0x363466, 0x51417b);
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
tower(363, 141, 7, 39, 23);
tower(388, 139, 5, 42, 21);
tower(375, 138, 9, 51, 28, true);
tower(381, 143, 8, 31, 16);
tower(357, 144, 5, 25, 16, true);
tower(397, 143, 5, 29, 17);
tower(376, 148, 22, 17, 0);
tower(348, 149, 5, 23, 14);
tower(404, 148, 5, 20, 12);
tower(370, 147, 8, 23, 0);
box(365, 137, 11, 12, ink);
oval(370, 137, 5, 5, ink);
oval(370, 138, 4, 4, 0xff984c);
box(366, 138, 9, 10, 0xffc460);
box(367, 139, 7, 9, 0xffefad);

// 断崖、城门下的山道和河岸的树林。
for (let x = 328; x < W; x++) {
  const top = Math.round(143 + Math.max(0, 353 - x) * 1.18 + rand(3) - (x > 413 ? (x - 414) * 0.43 : 0));
  const bottom = Math.round(183 + Math.sin(x * 0.19) + (x-328)*0.12);
  box(x, top, 1, bottom-top, 0x292452);
  for (let y = top; y < bottom-3; y += 5) {
    box(x, y, 1+rand(4), rand(6), [0x4f3767,0x403263,0x312756][rand(3)]);
  }
  if (x > 409 || x < 345) pine(x, top+3, rand(15)+3, 0x23214a, 0x423668);
}
for (let i = 0; i < 36; i++) {
  const x = Math.round(370 - i * 0.69 + Math.sin(i * 0.24)*6);
  box(x - 5, 144+i, 9, 1, i%3 ? 0xb06774 : 0x72476b);
  box(x - 4, 144+i, 3+rand(4), 1, 0xffb464);
}
for (let x = 0; x < W; x++) {
  if (x > 288 && x < 378) continue;
  const bank = Math.round(196 + Math.sin(x*0.08)*4 + Math.abs(x-330)*0.11);
  box(x, bank-17, 1, 19, 0x181d43);
  pine(x, bank, rand(19)+8, 0x212450, 0x2f3161);
}
for (let i = 0; i < 52; i++) {
  const x = rand(2) ? rand(270) : 391+rand(90);
  pine(x, 230, rand(41) + 18 + Math.max(0,x-410)*0.7, 0x111839, 0x1f2c53);
}
for (let i = 0; i < 12; i++) {
  pine(rand(94), 238, 98+rand(99), 0x101433, 0x1a2247);
  pine(455+rand(28), 224, 76+rand(69), 0x111535, 0x213157);
}
for (let x = 0; x < W; x++) {
  const ledge = 9 * Math.exp(-(((x - 315) / 22) ** 2));
  const y = Math.round(228 + Math.sin(x*0.027)*9 + Math.sin(x*0.09)*2 + rand(3) - ledge - Math.max(0,x-359)*0.22);
  box(x, y, 1, H-y, 0x10132d);
  box(x, y-1, 1, rand(10)+3, 0x23405a);
  box(x, y, 1, rand(4)+1, 0x378074);
  if (rand(3)) stroke(x, y+1, rand(6)-3, -rand(7), 0x4d9990);
  if (rand(3) === 0) dot(x, y-rand(5), 0xffce81);
  for (let i = 0; i < 4; i++) {
    const j = rand(24)+3;
    box(x, y+j, rand(4)+1, rand(3)+1, j > 12 ? 0x171932 : 0x172845);
  }
}
for (let i = 0; i < 95; i++) {
  const x = rand(W), y = 229+rand(36);
  stroke(x, y, -3, -3, 0x275063);
  stroke(x, y, 2, -4, 0x1c3650);
  if (i % 3) box(x+2, y-5, 2, 2, [0xff8b73,0xfabd76,0xad83e7][rand(3)]);
}
for (let i = 0; i < 85; i++) {
  const x = rand(W), y = 144 + rand(88);
  if (rand(5) === 0) {
    oval(x, y, 2, 2, 0x855566);
    box(x, y-1, 1, 3, 0xffb957);
    box(x-1, y, 3, 1, 0xffb957);
  }
  dot(x, y, 0xfff395);
}

// 蓝白熊猫旅行者背对镜头，围巾向左飘动。
const navy = 0x121332, blue = 0x25479b, edge = 0x589ce5;
const ice = 0x9ac9ed, white = 0xe4f5ff, gold = 0xffda79;
oval(315, 230, 19, 3, 0x10152f);
for (const x of [306,318]) {
  box(x, 219, 8, 11, navy);
  box(x+1, 221, 6, 6, blue);
  box(x, 226, 10, 4, navy);
  box(x+2, 226, 6, 1, edge);
}
oval(316, 213, 13, 12, navy);
oval(316, 213, 11, 10, ice);
oval(325, 213, 5, 8, navy);
oval(325, 213, 4, 6, blue);
oval(327, 214, 2, 4, edge);
oval(304, 214, 5, 8, navy);
oval(304, 214, 4, 6, blue);
// 先画两耳，再由头部遮住耳根，避免耳朵与头顶的白毛互相穿插。
for (const x of [305,328]) {
  oval(x, 180, 6, 6, navy);
  oval(x, 180, 5, 5, blue);
  oval(x+1, 178, 4, 3, edge);
  oval(x-1, 181, 4, 4, blue);
}
oval(317, 192, 17, 15, navy);
oval(317, 192, 16, 14, ice);
oval(318, 191, 15, 12, white);
// 连续的外轮廓和发根阴影，发梢与围巾一起向左吹。
const tuft = [
  '       ######',
  '  #######wwww###',
  '   #wwwwwwwwwwww###',
  '    #iwwwwwwwwwwwww#',
  '   #iiwwwwwwwwwwwwww#',
  '  #iiwwwwwwwwwwwwwwww#',
  '  iiwwwwwwwwwwwwwwwwww',
  '  iwwwwwwwwwwwwwwwwwww',
];
const fur = { '#': navy, w: white, i: ice };
tuft.forEach((row, y) => {
  for (let x = 0; x < row.length; x++) {
    if (row[x] !== ' ') dot(305 + x, 175 + y, fur[row[x]]);
  }
});
oval(331, 192, 3, 5, blue);
box(332, 190, 2, 4, navy);
dot(333, 190, white);
box(331, 196, 5, 3, white);
box(335, 195, 2, 2, navy);
for (let i = 0; i < 26; i++) {
  const y = 203 + Math.round(Math.sin(i/4)*2);
  box(303+i, y, 1, 6, navy);
  box(303+i, y+1, 1, 4, 0xbc2645);
  box(303+i, y+1, 1, 2, 0xff6046);
}
for (let i = 0; i < 36; i++) {
  const y = 203 - Math.round(Math.sin(i/5.5)*4 + i*0.15);
  box(306-i, y, 1, i > 28 ? 36-i : 8, 0x761d49);
  box(306-i, y, 1, i > 28 ? (36-i)/2 : 5, 0xe43549);
  dot(306-i, y, 0xff914d);
}
box(305, 207, 17, 15, navy);
box(306, 208, 15, 13, 0x874046);
box(307, 208, 13, 6, 0xc5764a);
box(307, 208, 13, 1, gold);
box(306, 214, 15, 1, 0x552e43);
box(312, 212, 3, 5, gold);
box(313, 213, 1, 2, 0x824049);
oval(311, 222, 4, 3, navy);
oval(311, 221, 3, 2, white);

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
const lines = Buffer.alloc((W*3+1)*H);
for (let y = 0; y < H; y++) pixels.copy(lines, y*(W*3+1)+1, y*W*3, (y+1)*W*3);
fs.writeFileSync(path.join(__dirname, '../backgrounds/Trail.png'), Buffer.concat([
  Buffer.from('89504e470d0a1a0a','hex'),
  chunk('IHDR', Buffer.concat([uint(W), uint(H), Buffer.from([8,2,0,0,0])])),
  chunk('IDAT', zlib.deflateSync(lines)),
  chunk('IEND', Buffer.alloc(0))
]));
