// 原创短音效。按需生成单声道采样，音色与节奏只依赖采样位置。
(function (global) {
  const game = global.FurryGame || (global.FurryGame = {});
  const rate = 24000;
  const tau = Math.PI * 2;

  // 所有起点和时长均用秒，频率用 Hz。短起音和尾部淡出避免爆音。
  function synthesize(name) {
    const score = scores[name];
    if (!score) return null;
    const voices = [];
    let length = 0;
    function note(wave, at, duration, hz, amplitude, endHz = hz) {
      const start = Math.round(at * rate);
      const size = Math.round(duration * rate);
      voices.push({ wave, start, size, hz, amplitude, endHz });
      length = Math.max(length, start + size);
    }
    score(note);
    const samples = new Float32Array(length);
    // 独立的固定噪声序列，不能消耗牌堆或骰子的随机数。
    let seed = 12345;
    for (const { wave, start, size, hz, amplitude, endHz } of voices) {
      let phase = 0, low = 0, previous = 0;
      for (let i = 0; i < size; i++) {
        const tail = 1 - i / size;
        const frequency = endHz + (hz - endHz) * tail ** 3;
        phase = (phase + frequency / rate) % 1;
        let value;
        if (wave === 'paper' || wave === 'noise') {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          const white = seed / 2147483648 - 1;
          low += (white - low) * Math.min(1, tau * frequency / rate);
          value = wave === 'paper' ? (low - previous) * 1.7 : low;
          previous = low;
        } else if (wave === 'triangle') {
          value = 1 - 4 * Math.abs(phase - 0.5);
        } else {
          // 用少量奇次谐波合成柔和的方波，给旋律保留像素感。
          value = Math.sin(tau * phase);
          if (wave === 'chip') value += 0.26 * Math.sin(tau * phase * 3) + 0.12 * Math.sin(tau * phase * 5);
        }
        samples[start + i] += value * amplitude * Math.min(1, i / 48) * tail * tail;
      }
    }
    return samples;
  }

  function melody(frequencies, step, length, level) {
    return note => frequencies.forEach((hz, i) => {
      note('chip', step * i, length, hz, level);
      note('triangle', step * i, length * 0.8, hz / 2, level * 0.45);
    });
  }

  const scores = {
    click: n => n('triangle', 0, 0.058, 690, 0.19, 465),
    tick(n) {
      n('paper', 0, 0.018, 2700, 0.065, 460);
      n('triangle', 0.002, 0.031, 1180, 0.094, 430);
    },
    select: melody([523, 784], 0.038, 0.10, 0.14),
    cancel: melody([587, 392], 0.045, 0.09, 0.12),
    confirm: melody([523, 659, 988], 0.058, 0.18, 0.16),
    draw(n) {
      n('paper', 0, 0.13, 2800, 0.20, 650);
      n('paper', 0.052, 0.095, 1900, 0.12, 440);
    },
    play(n) {
      n('paper', 0, 0.11, 1400, 0.24, 3200);
      n('triangle', 0.074, 0.10, 315, 0.32, 100);
      n('noise', 0.074, 0.064, 2950, 0.17, 750);
    },
    discard(n) {
      n('paper', 0, 0.16, 1960, 0.17, 320);
      n('triangle', 0.06, 0.11, 315, 0.15, 152);
    },
    guard(n) {
      n('noise', 0, 0.075, 3200, 0.25, 720);
      n('triangle', 0, 0.19, 392, 0.26, 378);
      n('sine', 0.008, 0.32, 1012, 0.12);
    },
    reveal: melody([659, 988], 0.067, 0.24, 0.17),
    dice(n) {
      [0, 0.049, 0.108, 0.181, 0.277, 0.41].forEach((at, i) => {
        n('noise', at, 0.037, 2800, 0.24, 930);
        n('triangle', at, 0.06, [810, 554, 650, 493, 738, 424][i], 0.18, 270);
      });
    },
    hit(n) {
      n('noise', 0, 0.12, 3100, 0.33, 350);
      n('triangle', 0, 0.17, 216, 0.38, 66);
    },
    heavy(n) {
      n('paper', 0, 0.092, 2600, 0.24, 600);
      n('noise', 0.035, 0.26, 2500, 0.39, 160);
      n('chip', 0.035, 0.32, 185, 0.42, 49);
    },
    burn(n) {
      n('noise', 0, 0.32, 1300, 0.42, 170);
      n('paper', 0.08, 0.08, 3000, 0.16, 320);
      n('paper', 0.16, 0.09, 2250, 0.14, 470);
    },
    poison(n) {
      n('sine', 0, 0.13, 240, 0.22, 580);
      n('sine', 0.09, 0.19, 204, 0.20, 380);
    },
    heal: melody([523, 659, 784, 1047], 0.064, 0.27, 0.15),
    item: melody([440, 880, 659], 0.052, 0.17, 0.14),
    step(n) {
      n('noise', 0, 0.08, 960, 0.30, 320);
      n('triangle', 0.072, 0.09, 212, 0.19, 103);
    },
    coin(n) {
      n('sine', 0, 0.11, 988, 0.19);
      n('sine', 0.071, 0.34, 1319, 0.18);
      n('sine', 0.071, 0.14, 2690, 0.045);
    },
    forge(n) {
      [0, 0.23].forEach(at => {
        n('noise', at, 0.09, 3400, 0.27, 610);
        n('triangle', at, 0.12, 230, 0.28, 104);
        n('sine', at, 0.44, 880, 0.15);
        n('sine', at, 0.27, 1930, 0.06);
      });
    },
    loot: melody([659, 784, 988, 1319], 0.079, 0.29, 0.15),
    win: melody([392, 523, 659, 784, 1047], 0.111, 0.48, 0.18),
    lose: melody([392, 370, 294, 196], 0.165, 0.52, 0.17)
  };

  game.SoundBank = { rate, synthesize };
})(window);
