const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

function setup(t, audio = true) {
  const dom = new JSDOM('<main></main><aside></aside>', {
    url: 'https://example.test/game/', runScripts: 'outside-only', pretendToBeVisual: true
  });
  t.after(() => dom.window.close());
  const w = dom.window, started = [], contexts = [];
  if (audio) w.AudioContext = class {
    constructor() { this.currentTime = 0; this.state = 'suspended'; contexts.push(this); }
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
    createGain() { return { gain: {}, connect() {} }; }
    createBuffer(channels, size) { return { getChannelData: () => new Float32Array(size) }; }
    createBufferSource() {
      return {
        connect() {}, disconnect() {}, start() { started.push(this); },
        stop() { this.stopped = true; this.onended(); }
      };
    }
  };
  for (const file of ['synth.js', 'sound.js']) {
    w.eval(fs.readFileSync(path.join(__dirname, '../js/audio', file), 'utf8'));
  }
  return { w, doc: w.document, started, contexts, sound: w.FurryGame.Sound };
}

test('音效采样可重复、首尾淡出且无削波，不依赖浏览器音频设备', t => {
  const { w, sound } = setup(t, false);
  assert.equal(sound, undefined);
  const bank = w.FurryGame.SoundBank;
  for (const name of 'click select cancel confirm draw play discard guard reveal dice hit heavy burn poison heal item step coin forge loot win lose'.split(' ')) {
    const data = bank.synthesize(name);
    assert.ok(data.length < bank.rate * 1.1, name);
    assert.ok(data.some(v => Math.abs(v) > 0.05), name);
    assert.ok(data.every(v => Math.abs(v) < 1), name);
    assert.ok(Math.abs(data[0]) < 0.001 && Math.abs(data.at(-1)) < 0.001, name);
    assert.deepEqual(data, bank.synthesize(name), name);
  }
});

test('手牌选中声短于 40 毫秒，峰值低于角色选中声', t => {
  const { w } = setup(t, false);
  const { synthesize, rate } = w.FurryGame.SoundBank;
  const tick = synthesize('tick');
  const peak = data => Math.max(...data.map(Math.abs));
  assert.ok(tick.length < 0.04 * rate);
  assert.ok(peak(tick) > 0.01 && peak(tick) < peak(synthesize('select')));
});

test('首次操作才解锁，同音限频、复用采样并限制重叠，后台停止且不补播', t => {
  const { w, doc, sound, started, contexts } = setup(t);
  sound.play('draw');
  assert.equal(contexts.length, 0);
  doc.dispatchEvent(new w.Event('pointerup'));
  sound.play('draw');
  sound.play('draw');
  assert.equal(started.length, 1);
  contexts[0].currentTime = 0.2;
  sound.play('draw');
  assert.equal(started[0].buffer, started[1].buffer);
  for (const name of ['heal', 'guard', 'coin']) sound.play(name);
  assert.equal(started.filter(s => !s.stopped).length, 4);
  for (const hidden of [true, false]) {
    Object.defineProperty(doc, 'hidden', { configurable: true, value: hidden });
    doc.dispatchEvent(new w.Event('visibilitychange'));
    if (hidden) sound.play('hit');
    assert.equal(contexts[0].state, hidden ? 'suspended' : 'running');
  }
  assert.ok(started.every(s => s.stopped));
  assert.equal(started.length, 5);
});

test('首页和菜单共享音量，静音会中止当前声音，再开启恢复上次音量', t => {
  const { doc, w, sound, started } = setup(t);
  sound.mount(doc.querySelector('main'));
  sound.mount(doc.querySelector('aside'));
  const slider = doc.querySelector('main input');
  slider.value = 31;
  slider.dispatchEvent(new w.Event('input'));
  assert.equal(doc.querySelector('aside input').value, '31');
  sound.play('loot');
  doc.querySelector('aside button').click();
  assert.ok(started[0].stopped);
  sound.play('win');
  assert.equal(started.length, 1);
  assert.equal(slider.value, '0');
  assert.deepEqual(JSON.parse(w.localStorage.getItem('furryTrial.sound')), { volume: 31, muted: true });
  doc.querySelector('main button').click();
  assert.equal(slider.value, '31');
});

test('浏览器拒绝解锁时不阻塞出牌，下一次操作可恢复且不补播旧音效', async t => {
  const { doc, w, sound, started } = setup(t);
  const resume = w.AudioContext.prototype.resume;
  w.AudioContext.prototype.resume = async () => { throw new Error('NotAllowedError'); };
  doc.dispatchEvent(new w.Event('pointerup'));
  sound.play('play');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(started.length, 0);
  w.AudioContext.prototype.resume = resume;
  doc.dispatchEvent(new w.Event('pointerup'));
  sound.play('guard');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(started.length, 1);
});
