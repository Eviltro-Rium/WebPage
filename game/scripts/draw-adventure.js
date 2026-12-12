/* 从仓库根目录运行 node game/scripts/draw-adventure.js。游戏只加载生成的 PNG。 */
'use strict';
const { createCanvas } = require('./pixel-art');
const { sin, cos, round, abs, floor, max, min, hypot } = Math;

// 色阶、远山、反光和前景的像素尺度与标题画一致。坐标按 480 × 270 设计。
function landscape(seed) {
  const art = createCanvas(seed);
  const { W, H, dot, box, oval, stroke, rand, mix } = art;
  const pick = palette => palette[rand(palette.length)];
  function poly(color, ...points) {
    const ys = points.map(p => p[1]);
    for (let y = max(0, min(...ys)); y < min(H, max(...ys)); y++) {
      const hits = [];
      let [a, b] = points[points.length - 1];
      for (const [x, h] of points) {
        if ((h > y) !== (b > y)) hits.push(round(x + (a - x) * (y - h) / (b - h)));
        a = x;
        b = h;
      }
      hits.sort((x, other) => x - other);
      for (let i = 0; i < hits.length; i += 2) box(hits[i], y, hits[i+1]-hits[i]+1, 1, color);
    }
  }
  function sky(height, colors, glowX, glowY, light) {
    for (let y = 0; y < height; y++) {
      const t = floor(y / 3) * 3 / height * (colors.length - 1);
      const base = mix(colors[floor(t)], colors[floor(t) + 1], t % 1);
      for (let x = 0; x < W; x++) {
        const halo = max(0, 1 - hypot(x-glowX, y-glowY) / 158);
        dot(x, y, mix(base, light, floor(halo * halo * 54) / 60));
      }
    }
  }
  function spark(x, y, color, size = 1) {
    box(x-size, y, 2*size+1, 1, color);
    box(x, y-size-1, 1, 2*size+3, color);
    dot(x, y, 0xfff8db);
  }
  function stars(count, h) {
    for (let i = 0; i < count; i++) {
      const x = rand(W), y = rand(h);
      if (i % 21) dot(x, y, pick([0x9c94d5, 0xffd1c4, 0xb4e6ff, 0xfff8df]));
      else spark(x, y, 0xcecefa);
    }
  }
  function ridge(y, amp, shadow, light) {
    let jitter = 0;
    for (let x = 0; x < W; x++) {
      jitter = jitter * 0.92 + rand(3) - 1;
      const phase = x * 0.055 + y;
      const top = round(y + jitter + amp * (sin(phase) + 0.34*cos(x*0.16+y) + 0.1*sin(x*0.37)));
      box(x, top, 1, H-top, shadow);
      if (cos(phase) < -0.1) {
        box(x, top, 1, 2+rand(5), light);
        for (let k = 0; k < 4; k++) box(x, top+rand(13), 1+rand(4), 1, light);
      }
    }
  }
  function water(y0, far, near, reflection, glint) {
    for (let y = y0; y < H; y++) {
      const t = (y-y0)/(H-y0);
      const base = mix(far, near, floor(t*24)/24);
      box(0, y, W, 1, base);
      for (let j = 0; j < 57; j++) {
        const x = rand(W), shine = abs(x-reflection) < rand(40) + 10*t;
        const light = shine ? mix(glint, far, t*0.8) : mix(base, far, rand(6)/10);
        box(x, y, 1+rand(6+floor(12*t)), 1, rand(4) ? light : mix(base, near, 0.32));
      }
    }
  }
  function rock(x, y, w, h, [base, face, edge]) {
    const a = [x-w, y], b = [x-round(w*0.6), y-round(h*0.75)];
    const c = [x+round(w*0.2), y-h], d = [x+w, y], e = [x+round(w*0.5), y-round(h*0.65)];
    poly(base, a, b, c, e, d);
    poly(face, a, b, c, [x-round(w*0.3), y-round(h*0.38)]);
    stroke(...b, c[0]-b[0], c[1]-b[1], edge);
  }
  return { ...art, pick, poly, sky, spark, stars, ridge, water, rock };
}

function castle() {
  const { W, H, rand, box, dot, stroke, oval, tint, sky, spark, stars, cloud, ridge, pine, tower, water, rock, save } = landscape(121);
  sky(185, [0x101332, 0x27265d, 0x4e5098, 0x9975ba, 0xef96ad], 78, 71, 0x97caff);
  stars(290, 116);
  oval(78, 72, 31, 31, 0x99c5f1);
  oval(78, 72, 30, 30, 0xfff7da);
  for (let i = 0; i < 37; i++) {
    const dx = rand(50)-25, dy = rand(50)-25;
    if (hypot(dx, dy) < 24 && dx+dy > -5) oval(78+dx, 72+dy, rand(4)+1, rand(3)+1, 0xffe6bf);
  }
  for (const [x,y,r] of [[0,49,22],[167,66,22],[446,40,25],[292,42,13],[118,96,23],[27,101,13],[392,97,35]]) {
    cloud(x,y,r,0x505091,0xbda5de);
  }
  for (const [x,y] of [[64,62],[86,69],[99,58],[186,84],[170,92]]) {
    stroke(x-4,y-2,4,2,0x252043);
    stroke(x,y,3,-3,0x252043);
    box(x-1,y,2,2,0x252043);
  }
  ridge(134, 15, 0x60528d, 0x9978b6);
  ridge(154, 10, 0x343967, 0x6363a0);
  for (let x = 0; x < W; x += 3) pine(x,181,14+rand(19),0x262650,0x453e77);
  water(177,0x635898,0x171b43,78,0xfccaca);

  // 多重城墙向中央门楼收拢，照亮水面上的石桥。
  for (const [x,w,h,r] of [[259,9,65,38],[335,10,67,37],[295,13,87,43],[278,10,56,28],[317,10,62,26],
    [237,8,50,24],[358,9,46,24],[297,43,32,0],[264,8,41,21],[326,7,44,24]]) {
    tower(x,154,w,h,r,x === 295 || x === 237 || x === 358);
  }
  tower(294,161,19,38,0);
  for (let x = 187; x < 408; x++) {
    const top = round(146 + max(0, abs(x-296)-57)*0.81 + rand(4));
    box(x, top, 1, 189-top, 0x1c1b40);
    for (let j = top; j < 182; j += 5) box(x,j,1+rand(5),rand(6),0x383065);
    if (abs(x-296)>65) pine(x,top+4,12+rand(27),0x151934,0x323461);
  }
  oval(294,144,11,11,0x171530);
  oval(294,144,8,9,0xf58451);
  box(286,144,17,13,0xffbd62);
  box(288,145,13,11,0xfff2a0);
  let row = 0, rowEnd = 156;
  for (let y = 156; y < H; y++) {
    const t = (y-156)/114, x = round(294-70*t), w = round(9+145*t*t+18*t);
    const lit = abs(1-t)*0.7;
    box(x-w,y,2*w,1,0x1d1b42);
    if (y === rowEnd) {
      row++;
      rowEnd += 2+round(t*8);
    } else {
      const step = 4+floor(t*25);
      for (let j = -w + 1 + (row%2)*floor(step/2); j < w; j+=step) {
        const c = abs(j+w*0.16) < w*lit ? [0xffb060,0xf18a5c,0xd77160] : [0x514575,0x665182,0x413561];
        box(x+j,y,min(w-j,step-1),1,c[rand(3)]);
      }
    }
    for (const d of [-1,1]) box(x+d*w-2,y,4,1,0xb88194);
  }
  for (let x = 0; x < W; x++) {
    const dist = min(x, W-x);
    if (dist > 122) continue;
    const y = round(194+dist*0.58 + sin(x*0.07)*6 + rand(4));
    box(x,y,1,H-y,0x10122d);
    if (dist < 78 && !rand(4)) pine(x,y,32+rand(48),0x171934,0x292755);
    if (!rand(4)) rock(x,y+rand(24),rand(14)+4,rand(17)+4,[0x13132c,0x2e2950,0x685487]);
  }
  for (const [x,y,s] of [[300,165,1],[278,165,1],[201,215,2],[315,215,2],[131,244,3],[349,244,3]]) {
    const h = y-20*s;
    for (let dx = -8*s; dx <= 8*s; dx++) {
      for (let dy = -8*s; dy <= 8*s; dy++) {
        const f = max(0, 1-hypot(dx,dy)/(8*s));
        tint(x+dx,h+3*s+dy,0xff9a4f,f*f*0.65);
      }
    }
    box(x-3*s,y-s,6*s,2*s,0x28203d);
    box(x-s,y-17*s,2*s,17*s,0x15112f);
    box(x-s*3,h-s,6*s,8*s,0x1c1530);
    box(x-s*2,h,4*s,6*s,0xed6952);
    box(x-s,h+s,2*s,4*s,0xffe985);
    for (let k = 0; k < 5*s; k++) box(x-k,h-6*s+k,2*k+1,1,0x17142f);
    spark(x,h+3*s,0xffc65b);
    for (let k = 0; k < 11; k++) dot(x-8*s+rand(16*s),h-7*s+rand(17*s),0xf6a160);
  }
  save('Castle');
}

function forest() {
  const { W, H, rand, pick, box, dot, stroke, oval, sky, water, spark, rock, tint, save } = landscape(324);
  sky(210, [0x1e665c,0x59b68f,0xb5e89d,0x54ad88,0x153e57], 273, 94, 0xfff299);
  // 林冠由背光和向光的枝叶簇交叠而成，保留中间透光的天窗。
  function leaves(x,y,r,palette) {
    const [deep,mid,rim] = palette;
    oval(x,y,r,round(r*0.6),deep);
    for (let j = 0; j < r; j++) {
      const dx = rand(r*2)-r, dy = -round((1-abs(dx/r))*r*0.38)-rand(6);
      const w = 3+rand(8);
      oval(x+dx,y+dy,w,round(w*0.6),mid);
      if (j%2) box(x+dx,y+dy-round(w*0.6),rand(6)+1,2,rim);
      if (!rand(3)) box(x+dx,y+dy+rand(r),2,2,mid);
    }
    for (let j = 0; j < r; j++) {
      const dx = rand(r*2)-r, v = y-round((1-abs(dx/r))*r*0.38)-rand(10);
      box(x+dx,v,1+rand(5),1,rim);
    }
  }
  const back = [0x317366,0x519961,0x98c65b], moss = [0x102f41,0x20604f,0x62a857];
  for (let x = 0; x < W; x+= 9+rand(14)) {
    const w = rand(6)+2;
    const c = abs(x-270) < 63 ? 0x92cc85 : 0x427f65;
    box(x,0,w,171,c);
    stroke(x,87,18-rand(36),-21,c);
    leaves(x,140+rand(30),18,back);
  }
  for (const d of [-1,1]) {
    for (let k = 0; k < 5; k++) {
      const x = 240+d*(65+rand(155));
      for (let y = 0; y < 173; y++) {
        const w = round(5+11*(y/173)**5);
        const u = x+round(4*sin(y/37)+d*0.14*y);
        box(u-w,y,2*w,1,0x1b4f50);
        box(u-w,y,w,1,0x296354);
        dot(u-d*w,y,0x7cad65);
      }
      leaves(x,30+rand(40),36,back);
    }
  }
  for (let i = 0; i < 22; i++) {
    const x = rand(W);
    leaves(x,181+rand(14),rand(29)+12,moss);
    leaves(x,round(3+abs(x-267)*0.25),rand(31)+23,back);
  }
  water(174,0x6bd8b8,0x14264e,260,0xfff5a0);
  for (let i = 0; i < 3; i++) {
    const x = 228 + i*9, y = 171+i*13;
    for (let j = -18-i*6; j <= 21+i*5; j++) {
      const length = 5+rand(8);
      box(x+j,y,1,length,pick([0x4dacc0,0x69ddca,0xa5f3cf]));
      box(x+j,y,1,1+rand(3),0xfffdc4);
      box(x+j,y+length,rand(5),2,0xc3f7cf);
    }
  }
  // 两岸的根系和垂藤从暗部框住溪水。
  for (const d of [-1,1]) {
    const side = n => d < 0 ? n : W-1-n;
    for (let n = 0; n < 201; n++) {
      const x = side(n), y = round(216-0.18*n + 5*sin(x/21) + rand(4));
      box(x,y,1,H-y,0x0e2135);
      if (n%7 === 0) rock(x,y+rand(18),rand(25)+5,10+rand(19),[0x102737,0x1e4851,0x6daa66]);
    }
    for (let k = 0; k < 3; k++) {
      const offset = k*46 + (d > 0 ? 11 : -6);
      for (let y = 0; y < 220-k*13; y++) {
        const w = round(38-k*10 + 38*(y/219)**8);
        const x = side(round(offset+22*cos(y/52+k)+20+11*sin(y/32+d)));
        box(x-w,y,2*w,1,0x0e2032);
        for (let j = -w+2; j < w; j+=6) {
          box(x+j,y,2+rand(3),1,pick([0x132c38,0x20353c,0x193043]));
        }
        box(x-d*(w-3),y,4,1,0x325149);
        if (rand(4)) dot(x-d*w,y,0x81a551);
        if (y%15 === 0 && y>85) leaves(x-d*w,y,6+rand(11),moss);
      }
    }
    for (let n = 0; n < 170; n+=8) {
      const x = side(n), y = round(179+rand(69));
      leaves(x,y,11+rand(14),moss);
    }
    for (let n = 0; n < 205; n+=9) {
      const x = side(n), y = round(221+sin(n/25+d)*12+rand(21));
      rock(x,y,rand(24)+8,rand(21)+7,[0x0c1a31,0x18404a,0x478366]);
    }
    for (let i = 0; i < 31; i++) {
      const x = side(rand(210)), h = 45+rand(94);
      for (let y = 0; y < h; y++) {
        const u = x+round(2*cos(y/11));
        dot(u,y,0x142e39);
        if (!rand(10)) stroke(u,y,rand(2)?2:-2,3,0x548346);
      }
    }
    for (let n = 0; n < 239; n+=12) {
      const y = round(65-0.32*n+rand(25));
      leaves(side(n),y,25+rand(17),moss);
      leaves(side(n),y-33,29+rand(15),[0x0a1b31,0x103637,0x235548]);
    }
    for (let n = 0; n < 187; n+=3) {
      const x = side(n), y = 258+rand(15);
      for (let k = 0; k < 7; k++) stroke(x,y,rand(20)-10,-rand(23),pick([0x0e172e,0x112838,0x1c4145]));
    }
    const caps = d < 0 ? [[26,213,9],[42,216,6],[91,240,11],[76,243,5],[147,207,4]] : [[18,247,6],[65,217,11],[84,221,7],[116,185,5]];
    for (const [n,y,r] of caps) {
      const x = side(n);
      box(x-1,y-r,3,r,0xffcd8d);
      oval(x,y-r,r,round(r/2),0xb32f61);
      oval(x-1,y-r-2,r-1,round(r/2),0xfa695c);
      box(x-3,y-r-4,3,2,0xffeb99);
    }
  }
  // 天窗投下斜向的光柱，落在瀑布和溪岸上。
  for (const [x,w] of [[229,7],[248,21],[270,5],[298,12],[311,4]]) {
    for (let y = 28; y < 212; y++) {
      for (let i = 0; i < w; i++) tint(x+i-round(y*0.43),y,0xfff893,0.19*sin((y-28)/59));
    }
  }
  // 岩岸向水面伸出，打破两侧平直的倒影边界。
  for (const [x,y,w] of [[202,252,17],[288,248,20],[268,266,12],[184,273,28]]) {
    rock(x,y,w,round(w*0.56),[0x0d1d32,0x1d3b48,0x57876b]);
    box(x-w,y,2*w,1,0x548d95);
  }
  for (const [x,y] of [[236,254],[224,248],[251,239],[245,262]]) {
    oval(x,y,5,2,0x1b5954);
    oval(x,y-1,5,1,0x72b55e);
    box(x+1,y-2,3,1,0xcce177);
  }
  for (let i = 0; i < 160; i++) {
    const x = rand(W), y = 65+rand(186);
    if (i%9) dot(x,y,0xffe474);
    else spark(x,y,0xeaff8e);
  }
  save('Forest');
}

function desert() {
  const { W, H, rand, pick, dot, box, oval, poly, sky, cloud, stroke, rock, save } = landscape(761);
  sky(162,[0x66548e,0xce6d82,0xff9562,0xffcc6a,0xffed99],346,76,0xffda65);
  oval(346,76,33,33,0xffca67);
  oval(346,76,31,31,0xfff6b2);
  for (const [x,y,r] of [[65,38,38],[214,63,20],[392,81,13],[442,51,19],[277,88,13],[122,96,25]]) {
    cloud(x,y,r,0xe88267,0xffcb79);
  }
  // 风蚀红岩，顶部各层沉积岩向下逐渐展开。
  function mesa(x,base,w,h,colors) {
    const [shade,wall,sun] = colors;
    for (let y = 0; y < h; y++) {
      const t = y/h, tier = floor(t*9);
      const a = round(w*(0.34 + 0.04*tier + 0.55*t**6)+rand(2));
      const u = x+round(sin(tier)*2);
      box(u-a,base-h+y,a*2,1,tier%3===0 ? wall : shade);
      box(u,base-h+y,a,1,wall);
      box(u+a-3-rand(4),base-h+y,5,1,sun);
      if (tier%3===0 || !rand(12)) box(u+rand(a)-4,base-h+y,3+rand(5),1,sun);
    }
  }
  const far = [0xca665f,0xe98559,0xffb863], near = [0x673453,0x994251,0xd2634c];
  for (const [x,w,h] of [[32,57,83],[95,26,46],[129,13,30],[258,31,38],[293,12,25],[410,29,60],[457,27,50]]) mesa(x,156,w,h,far);
  for (const [x,y,h] of [[288,112,47],[216,78,76],[146,116,47]]) {
    poly(0xae5055,[x-h-8,160],[x,y],[x+h+12,160]);
    poly(0xf88a4e,[x,y],[x-14,160],[x+h+12,160]);
    poly(0xffc662,[x,y],[x-9,y+10],[x+10,y+10]);
    for (let i = 0; i < 48; i++) {
      const dy = 13+rand(h-14);
      box(x+rand(dy)-3,y+dy,rand(8)+1,1,0xe57548);
    }
  }
  for (let j = 0; j < 6; j++) {
    const [sun,shade] = [[0xffbf61,0xf99751],[0xffac58,0xe3724a],[0xffc86b,0xef834a],
      [0xf69c46,0xd66347],[0xe98148,0xa9434a],[0xd35e45,0x773248]][j];
    for (let x = 0; x < W; x++) {
      const phase = x*(0.022-0.002*j)+j*3.4;
      const y = round(144+j*18+sin(phase)*(5+3*j)+sin(phase*2+2)*4);
      box(x,y,1,H-y,shade);
      const depth = round((1+cos(phase))*11+rand(2));
      box(x,y,1,depth,sun);
      if (j && !rand(5)) box(x,y+rand(22),rand(9)+1,1,sun);
    }
  }
  mesa(0,208,75,151,near);
  mesa(51,190,27,75,near);
  mesa(467,187,31,92,near);
  for (let i = 0; i < 470; i++) {
    const x = rand(254)+121, y = 173+rand(94);
    box(x,y,rand(8)+1,1,pick([0xffbd64,0xd9693d,0xc6523b]));
  }
  // 被沙丘吞没的石门，左侧刻纹用绿松石嵌片。
  for (const [x,y,h] of [[391,175,57],[357,177,59],[328,183,32],[299,183,18],[107,202,70]]) {
    box(x-7,y-h,15,h,0x763046);
    box(x-5,y-h,8,h,0xbf5642);
    box(x-7,y-h,2,h,0xffb557);
    for (let i = 0; i < h-5; i+=10) {
      box(x-7,y-h+i,15,1,0x793444);
      box(x-3,y-h+i+3,4,3,i%20 ? 0x3b8077 : 0x913e3e);
      dot(x-2,y-h+i+2,0xfbbf6a);
    }
    box(x-10,y-h,21,5,0x873544);
    box(x-10,y-h,17,2,0xffaf54);
    box(x-10,y-5,21,7,0x8a3944);
  }
  box(345,108,58,10,0x813349);
  box(345,108,58,2,0xffc76c);
  box(345,110,53,5,0xbb5146);
  oval(374,112,4,4,0xffc45a);
  oval(374,112,2,2,0x42b7a1);
  for (const [x,y] of [[433,229],[73,231],[128,202],[283,186]]) {
    const s = y>220 ? 3 : 1;
    function arm(u,v,h) {
      box(u-2*s,v-h,4*s,h,0x243444);
      oval(u,v-h,2*s,2*s,0x243444);
      box(u-s,v-h,2*s,h,0x437053);
      box(u-2*s,v-h,s,h-1,0x98ac52);
      if (s > 1) {
        for (let k = 4; k < h; k+=7) {
          dot(u-2*s-1,v-k,0xffcc72);
          box(u,v-k,1,2,0x94a650);
          dot(u+2*s,v-k-2,0xe7894e);
        }
      }
    }
    arm(x,y,25*s);
    for (const d of [-1,1]) {
      const v = y-(10+d*3)*s;
      box(x+min(0,7*d*s),v,7*s,4*s,0x243444);
      arm(x+7*d*s,v+2*s,(9+d)*s);
    }
    oval(x+1,y-27*s,s+1,s,0xfc5261);
  }
  for (let x = 0; x < W; x++) {
    const y = round(258-abs(245-x)*0.22+8*sin(x/22));
    if (abs(236-x) < 98) continue;
    box(x,y,1,H-y,0x562440);
    if (!rand(4)) rock(x,y+rand(50),6+rand(19),rand(14)+6,[0x3a223b,0x82354a,0xdc674d]);
    if (!rand(7)) for (let k = 0; k < 7; k++) stroke(x,y,rand(19)-9,-rand(17),pick([0xb44d40,0xffae50,0x632640]));
  }
  save('Desert');
}

function ocean() {
  const { W, H, rand, pick, dot, box, oval, poly, tint, stroke, spark, sky, stars, ridge, water, save } = landscape(52);
  sky(157,[0x101536,0x222867,0x5554a0,0xb18bc5,0xffbfbe],326,104,0x50fbee);
  // 极光的帘幕由长短不一的竖向色阶构成。
  for (let x = 0; x < W; x++) {
    const wave = 71+29*sin(x*0.018)+10*cos(x*0.044)+4*sin(x*0.115);
    const strength = 0.53+0.25*sin(x*0.062)+0.17*sin(x*0.29)+rand(10)/65;
    for (let y = 0; y < wave; y++) {
      const t = max(0, 1-(wave-y)/70);
      tint(x,y,0x38edce,min(1,round(14*strength*t*t)/14)*min(1, y/42));
    }
  }
  stars(290,114);
  for (let y = 36; y <= 76; y++) {
    for (let x = 325; x <= 365; x++) {
      if (hypot(x-345,y-56) <= 20 && hypot(x-353,y-50) > 19) dot(x,y,0xecfffc);
    }
  }
  ridge(133,12,0x5663a4,0x99d5ee);
  water(137,0x85cde1,0x101d50,327,0xf0fffa);
  function iceberg(x,y,w,h) {
    const tip = [x,y-h], l = [x-w,y], r = [x+w,y];
    const left = [x-round(w*0.57),y-round(h*0.41)], right = [x+round(w*0.32),y-round(h*0.67)];
    const foot = [x+round(w*0.14),y];
    poly(0x3263ad,l,left,tip,right,r);
    poly(0xa2e4f7,tip,left,l,foot);
    poly(0x5eb4dc,tip,left,[x-round(w*0.36),y-round(h*0.26)],foot);
    poly(0x243b86,tip,foot,[x+round(w*0.55),y]);
    poly(0x527ec9,right,r,[x+round(w*0.6),y-round(h*0.16)]);
    poly(0xf7ffff,tip,left,[x-round(w*0.32),y-round(h*0.52)],
      [x-round(w*0.23),y-round(h*0.61)],[x-1,y-round(h*0.38)],right);
    for (let i = 0; i < 15; i++) {
      const v = 0.11+rand(58)/100;
      const u = x-round(w*v*0.86), top = y-h+round(v*h);
      const dx = round(w*v*(0.24+rand(6)/10));
      poly(pick([0xbbeffb,0xedfbff,0x84c9ee]),[u,top],[u+dx,top+rand(8)],[u-rand(10),top+rand(15)]);
      stroke(x+round(w*v*0.62),top,rand(4),rand(8),0x729fd5);
    }
    for (let i = 0; i < w*2; i++) {
      const dx = rand(w*2)-w, dy = rand(max(1,round(h*0.4*(1-abs(dx)/w))));
      stroke(x+dx,y-dy,rand(4)-2,rand(7),dx<0 ? 0xa1e7f8 : 0x4776cb);
    }
    for (let i = 0; i < w; i++) box(x+rand(w*2)-w,y+rand(8),rand(11)+1,1,0x8be6fa);
  }
  for (const spec of [[133,139,36,43],[65,141,61,96],[95,153,43,39],[4,162,48,60],[431,141,60,76],[378,151,44,32],[466,157,42,49]]) iceberg(...spec);
  // 浮冰的暗侧与顶面错开数行，突出冰层厚度。
  function floe(x,y,w,depth) {
    const pts = [[-1,0],[-0.55,-0.8],[0.14,-1],[0.82,-0.56],[1,0.2],[0.33,1],[-0.74,0.66]];
    for (const [dy,c] of [[6,0x203978],[4,0x358dcb],[0,0xc3f4ff],[-1,0x83d9ee]]) {
      poly(c,...pts.map(([a,b]) => [round(x+w*a),round(y+depth*b+dy)]));
    }
    for (let i = 0; i < w; i++) box(x+rand(w*1.4)-round(w*0.7),y-rand(depth),1+rand(9),1,0xc4f6ff);
  }
  for (let i = 0; i < 14; i++) floe(rand(W),154+rand(44),9+rand(21),rand(3)+2);
  floe(145,206,46,7);
  floe(333,228,68,11);
  floe(217,255,43,9);
  for (const [x,y,w] of [[0,218,109],[468,205,77],[33,268,108],[445,257,104]]) {
    floe(x,y,w,24);
    if (y === 205 || y === 268) continue;
    for (let j = 0; j < 9; j++) {
      const u = x+rand(w)-round(w/2), h = 9+rand(40), v = y-4+rand(9);
      const tip = [u+rand(20)-10,v-h];
      poly(0x1f468b,tip,[u-8,v],[u,v+4],[u+8,v]);
      poly(0x429dd2,tip,[u-8,v],[u,v+4]);
      poly(0x93ffff,tip,[u-8,v],[u-5,v-1]);
      stroke(...tip,u-tip[0],v+3-tip[1],0x66e0ed);
    }
  }
  for (let i = 0; i < 220; i++) {
    const x = rand(W), y = rand(H);
    if (i%24) dot(x,y,pick([0x94caef,0xffffff,0xc2eef8]));
    else spark(x,y,0xcbf9ff);
  }
  save('Frozen_Ocean');
}

function volcano() {
  const { W, H, rand, pick, box, oval, poly, tint, stroke, spark, sky, ridge, rock, save } = landscape(92);
  sky(198,[0x22162e,0x562040,0xb13448,0xf05a39,0xff9d44],306,92,0xffcc54);
  // 火山灰的底缘受熔岩映照。
  function ash(y,shade,rim) {
    const puffs = [];
    for (let x = -10; x < W+24; x+=6) {
      const h = y+round(12*sin(x/36)+8*cos(x/23))+rand(12);
      puffs.push([x,h,rand(11)+4]);
    }
    for (const [dy,c] of [[4,rim],[0,shade]]) {
      for (const [x,h,r] of puffs) {
        oval(x,h+dy,r+6,r,c);
        box(x-9,0,18,h+dy,c);
      }
    }
  }
  ash(65,0x972639,0xd93c2e);
  ash(45,0x701f3c,0x842437);
  ash(23,0x451b35,0x5d2138);
  ash(2,0x27142a,0x382039);
  ridge(147,23,0x9c303b,0xe04a32);
  ridge(172,19,0x581f37,0x9b2a3c);
  for (let y = 178; y < H; y++) {
    const x = 293+round(47*sin(y/16)), w = 7+floor((y-178)*0.4);
    box(0,y,W,1,0x341832);
    for (let i = 0; i < 65; i++) box(rand(W),y,rand(21),1,pick([0x7d2338,0x20172f,0x521c32]));
    box(x-w,y,w*2,1,0xf34a21);
    box(x-w+rand(8),y,w,1,0xff972e);
    for (let i = 0; i < 7; i++) box(x+rand(w*2)-w,y,rand(14),1,pick([0xc62824,0xffda53,0xff741b]));
  }
  // 每一条熔岩都沿火山锥的同一条山脊向下延伸。
  const streams = [-0.93,-0.67,-0.35,0.11,0.72];
  const base = 184, peak = 64, vent = 309;
  for (let y = peak; y <= base; y++) {
    const t = (y-peak)/(base-peak), w = round(14+116*t**1.65);
    const x = vent-round(23*t*t);
    box(x-w,y,2*w+1,1,0x401936);
    for (let j = -w; j < w; j++) {
      const p = j/w;
      const rib = cos(p*33+sin(y/13))+sin(p*13+cos(y/15))+rand(4)*0.18;
      if (rib < -0.15) tint(x+j,y,0x141329,0.7);
      if (rib > 1) tint(x+j,y,0x942238,0.58);
    }
    for (const p of streams) {
      const u = x+round(w*p+sin(y/4+p*9)*2+sin(y/11+p)*5*t)+rand(3);
      const width = p === -0.35 ? 2+round(t*5) : 1;
      if (p > 0 && t > 0.67 && !rand(3)) continue;
      box(u-3,y,width+6,1,0x9b2830);
      box(u-1,y,width+2,1,0xff4b1c);
      box(u,y,width,1,rand(3)?0xffaa29:0xffe464);
    }
  }
  for (let i = 0; i < 370; i++) {
    const dy = rand(55), x = vent+rand(26+dy)-13-floor(dy/2);
    stroke(x,64-dy,round((x-vent)*0.08),-rand(5),pick([0xff6921,0xffde55,0xe23725]));
  }
  oval(vent,64,17,3,0xff9a29);
  oval(vent,63,13,2,0xfff493);
  for (const d of [-1,1]) {
    const side = n => d === 1 ? n : W-1-n;
    for (let n = 0; n < 152; n+= 10+rand(30)) {
      const x = side(n), h = rand(68)+max(17,104-n), tip = [x+18*d,194-h];
      poly(0x20142d,[x-34,204],tip,[x+41,204]);
      poly(0x512039,[x+28*d,200],tip,[x,164],[x+9*d,193]);
      stroke(...tip,16*d,h,0xcb3d34);
      for (let i = 4; i < h; i+=3) {
        const u = tip[0]+round(d*i*16/h), v = tip[1]+i;
        const reach = min(floor((h-i)/2), round(1+i/h*9*(1+sin(i*0.27))));
        stroke(u,v,-d*reach,reach*2,0x7e2536);
        stroke(u,v,-d*round(reach/2),reach,0xa53037);
        if (i%4 === 0) box(u-1,v,3,1,0xff622d);
      }
    }
    for (let j = 0; j < 3; j++) {
      const y = 176+j*39, width = (d===1?190:98)+rand(23)+19*j;
      const lava = rand(width-52)+24;
      for (let i = 0; i < width; i++) {
        const x = side(i), v = round(y+4*sin(i/18)+rand(3)+max(0,i-width+27)*1.4);
        box(x,v,1,H-v,0x20122a);
        box(x,v,1,rand(16)+3,0x712038);
        box(x,v,1,rand(3)+1,0xfd5521);
        if (j !== (d===1 ? 1 : 0) && abs(i-lava) < (j ? 9 : 16)) {
          box(x,v,1,44,pick([0xe72c19,0xff7623,0xffaa28]));
          box(x,v,1,rand(15),0xffd442);
        } else if (rand(4)===0) rock(x,v+rand(25),4+rand(12),8+rand(22),[0x150f26,0x39172c,0xa82e33]);
      }
    }
  }
  for (let x = vent-79; x < vent+80; x++) {
    for (let y = 0; y < 145; y++) {
      const t = max(0, 1-hypot(x-vent, (y-peak)*0.8)/80);
      tint(x,y,0xff6114,0.72*t*t);
    }
  }
  oval(vent,63,12,2,0xfff493);
  for (let i = 0; i < 314; i++) {
    const x = rand(W), y = rand(H);
    if (i%19) stroke(x,y,rand(2),-rand(3),pick([0xffbf38,0xf15427,0xff8a1d]));
    else spark(x,y,0xff9424);
  }
  save('Volcano');
}

castle();
forest();
desert();
ocean();
volcano();
