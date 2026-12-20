// 离线生成地图的木纹、纸纹和体素棋子。运行 node game/scripts/draw-map.js。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { savePNG, mix } = require('./pixel-art');
const dir = path.join(__dirname, '../adventure/map-art');
fs.mkdirSync(dir, { recursive: true });

function texture(name, n, sample) {
  const pixels = Buffer.alloc(n * n * 3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    pixels.writeUIntBE(sample(x, y), (y * n + x) * 3, 3);
  }
  savePNG(path.join(dir, name + '.png'), n, n, pixels);
}

let seed = 724;
const noise = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const { sin, cos, abs, min, max } = Math;
texture('oak', 384, (x, y) => {
  const v = y % 64;
  if (v < 2) return 0x2b1721;
  if (v === 2) return 0x9d5b39;
  const u = x * Math.PI / 192 + Math.floor(y / 64) * 17;
  const rings = Math.hypot(26 * sin(u / 2), v - 35);
  const grain = y * 1.12 + 3 * sin(u + y / 30) + sin(2 * u) + 6 * Math.exp(-rings / 10);
  const band = sin(grain) + .55 * cos(3 * grain) + .7 * cos(rings * 1.8);
  return mix(0x311824, 0xb76739, .42 + .084 * band + .13 * noise() - .15 * (v / 64) ** 6);
});

texture('vellum', 384, (x, y) => {
  const edge = min(x, 383 - x, y, 383 - y);
  const field = sin(x / 33 + cos(y / 27)) + cos(y / 30 + sin(x / 27)) + .15 * sin((x + y) / 10);
  const contour = abs(field * 6 - Math.round(field * 6)) < .054;
  const stain = .36 * Math.exp(-edge / 12) + .025 * field + (contour ? .068 : 0);
  return mix(0xffebbc, 0x9b4b1d, min(1, .1 + stain + .093 * noise()));
});

// x 向右，z 朝向观者，y 向上。按体素深度绘制可见面，遮蔽接缝略暗。
const grid = new Map();
const key = (x, y, z) => x + 64 * (y + 64 * z);
function box(x, y, z, w, h, d, color) {
  for (let i = x; i < x+w; i++) for (let j = y; j < y+h; j++) for (let k = z; k < z+d; k++) {
    grid.set(key(i,j,k), { x:i, y:j, z:k, color });
  }
}

function render(name) {
  const size = 144;
  const pixels = Buffer.alloc(size * size * 4);
  const X = [5, 2], Y = [0, -5], Z = [-3, 3];
  function face(x, y, [a,b], [c,d], color) {
    const det = a*d - b*c;
    for (let j = min(0,b,d); j < max(0,b,d,b+d); j++) {
      for (let i = min(0,a,c); i < max(0,a,c); i++) {
        const u = ((i+.5)*d - (j+.5)*c) / det;
        const v = ((j+.5)*a - (i+.5)*b) / det;
        if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
        if (x+i < 1 || x+i >= size-1 || y+j < 1 || y+j >= size-1) throw Error(name + ' 超出画布');
        pixels.writeUInt32BE(color * 256 + 255, 4 * ((y+j) * size + x+i));
      }
    }
  }
  const depth = p => p.x + p.y + p.z;
  for (const { x,y,z,color } of [...grid.values()].sort((a,b) => depth(a)-depth(b))) {
    const px = 56 + 5*x - 3*z, py = 66 + 2*x + 3*z - 5*y;
    const has = (dx,dy,dz) => grid.has(key(x+dx,y+dy,z+dz));
    const shade = t => mix(color, 0x21152e, t + noise() * .054);
    if (!has(0,1,0)) {
      const top = has(-1,1,0) || has(0,1,-1) ? shade(.22) : mix(color, 0xfff6d0, .18 + noise()*.08);
      face(px, py-5, X, Z, top);
    }
    if (!has(0,0,1)) face(px-3, py+3, X, Y, shade(has(0,1,1) ? .31 : .06));
    if (!has(1,0,0)) face(px+5, py+2, Z, Y, shade(has(1,1,0) ? .53 : .37));
  }
  // 只描外轮廓，保留相邻体素间的连续色块。
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i+3] !== 255) continue;
    for (const off of [-4,4,-size*4,size*4]) {
      if (!pixels[i+off+3]) pixels.writeUInt32BE(0x301c2bee, i+off);
    }
  }
  savePNG(path.join(dir, name + '.png'), size, size, pixels, true);
  grid.clear();
}

const ink = 0x251933, gold = 0xffb632, light = 0xffefb0, wood = 0x955134;
const stone = 0x817b9e, steel = 0xbac9e0, red = 0xe33945, grass = 0x7bb34a;
function base(top = grass, side = wood) {
  box(1,0,1,14,1,14,side);
  box(1,1,1,14,1,14,top);
  for (const [x,z] of [[2,4],[13,3],[4,12],[12,13]]) box(x,1,z,2,1,1,mix(top,light,.27));
}
function flag(x,y,z) {
  box(x,y,z,1,7,1,wood);
  box(x,y+7,z,1,1,1,gold);
  box(x+1,y+4,z,4,3,1,red);
  box(x+5,y+4,z,1,1,1,red);
  box(x+5,y+6,z,1,1,1,red);
}

base();
for (let i=0; i<6; i++) {
  box(2+i,2+i*2,4,12-i*2,2,8,i===5 ? wood : 0xffa73a);
  if (i<4) box(4+i,2+i*2,11,8-i*2,2,1,ink);
}
flag(8,12,7);
render('start');

function monster(elite) {
  const skin = elite ? 0xe74647 : 0x62bd51;
  base(elite ? 0x944349 : grass);
  for (const x of [3,10]) {
    box(x,2,8,3,2,5,ink);
    box(x,3,8,3,1,4,skin);
    box(x-1,9,6,5,3,4,elite ? gold : 0xa4dd62);
    box(x,11,6,3,elite ? 4 : 2,3,light);
    if (elite) box(x===3 ? 2 : 12,15,6,2,2,2,light);
  }
  box(2,4,3,12,7,9,skin);
  box(3,11,4,10,1,7,skin);
  box(4,5,12,8,1,1,ink);
  for (const x of [4,10]) {
    box(x,7,12,2,3,1,ink);
    box(x,9,12,1,1,1,elite ? gold : light);
    box(x,5,13,1,2,1,light);
    if (elite) box(x-1,10,12,4,1,1,ink);
  }
  if (elite) {
    box(6,11,8,4,3,4,gold);
    box(7,11,12,2,2,1,red);
  }
}
monster(false);
render('normal');
monster(true);
render('elite');

base(stone, ink);
box(3,2,4,10,7,7,stone);
box(6,2,11,4,5,1,ink);
box(7,7,11,2,1,1,gold);
for (const x of [1,10]) {
  box(x,2,6,5,9,6,0x655980);
  box(x+2,6,12,1,3,1,gold);
  for (let i=0;i<3;i++) box(x+i,11+2*i,6+i,5-2*i,2,6-2*i,red);
}
box(5,8,3,6,6,5,0x443957);
for (let x=5;x<11;x+=2) box(x,14,3,1,2,5,stone);
flag(7,12,8);
render('boss');

base();
box(2,2,4,12,8,8,0xb15227);
for (const y of [2,6,9]) box(2,y,4,12,1,8,gold);
for (const x of [3,11]) box(x,2,4,2,8,8,gold);
box(2,10,5,12,1,6,gold);
box(3,11,6,10,1,4,0xea7725);
box(6,5,12,4,4,1,light);
box(7,6,13,2,2,1,ink);
render('item');

base();
box(2,2,3,12,3,10,wood);
box(3,5,4,10,1,8,light);
for (const x of [2,13]) box(x,5,5,1,6,7,wood);
for (let x=1; x<15; x+=2) {
  const stripe = (x%4===1) ? red : light;
  box(x,12,2,2,1,5,stripe);
  box(x,11,7,2,1,3,stripe);
  box(x,10,10,2,1,3,stripe);
  box(x,8,12,2,2,1,stripe);
}
for (let x=4;x<=11;x+=3) box(x,6,10,2,1,2,x===4 ? red : x===7 ? grass : gold);
render('shop');

base(stone,ink);
box(4,2,4,8,2,8,ink);
box(6,4,5,4,4,6,0x404163);
box(3,7,4,9,2,8,ink);
box(1,9,4,13,2,8,0x41415b);
box(1,11,4,13,1,8,steel);
box(0,10,6,2,2,4,steel);
box(8,12,6,5,3,4,red);
box(9,14,6,3,3,3,0xff7924);
box(10,16,6,1,3,2,gold);
box(9,12,10,2,3,1,gold);
render('blacksmith');

base(0x7254ac,ink);
for (let side=0;side<2;side++) {
  const z = side ? 10 : 6;
  for (let i=0; i<14; i++) {
    const x = side ? 14-i : i+1;
    box(x,2+i,z,2,2,2,i<4 ? wood : steel);
    if (i>4) box(x,2+i,z+2,1,1,1,light);
  }
  for (let i=-2; i<=2; i++) box((side ? 11 : 4)+i,5+(side ? i : -i),z,2,2,3,gold);
}
render('challenge');

base(0x59406e,ink);
for (let i=0; i<3; i++) box(2+i,2+2*i,2+i,12-2*i,2,12-2*i,i===1 ? gold : 0x5a4268);
for (const x of [2,12]) for (const z of [2,12]) {
  box(x,2,z,2,5,2,light);
  box(x,7,z,1,2,1,0xff6a22);
}
for (let i=0; i<5; i++) box(7-i,9+i,7,2+i*2,1,3,red);
box(3,14,7,4,2,3,red);
box(9,14,7,4,2,3,red);
render('sacrifice');

base(0x40386c,ink);
for (let i=0; i<3; i++) box(4+i%2*2,4+i*4,4,8,3,8,[0x14ccd9,0xaa36db,0x2df6eb][i]);
for (const [x,y,z] of [[1,9,7],[12,14,5],[8,17,10],[3,5,13],[12,7,12]]) box(x,y,z,2,2,2,0xff48b7);
box(7,12,12,3,2,1,light);
box(9,10,12,2,2,1,light);
box(8,8,12,2,2,1,light);
box(8,5,12,2,2,1,light);
render('glitch');
