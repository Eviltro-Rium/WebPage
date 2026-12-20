const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({
  console,
  Math,
  JSON,
  Date,
  Image: class Image {},
  setTimeout: fn => { fn(); return 1; },
  clearTimeout: () => {},
  performance: { now: () => 0 },
  document: {
    getElementById: () => null,
    createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, addEventListener() {} }),
    body: { appendChild() {} }
  }
});
context.window = context;
context.document.defaultView = context;

const uiDir = path.resolve(__dirname, '..', 'js', 'ui');
const uiFiles = ['ui_core.js',
  'render/particles.js', 'render/home_screen.js', 'render/combat_screen.js',
  'render/status_render.js', 'render/hand_render.js', 'render/adventure_bar.js',
  'render/zone_render.js',
  'feedback.js', 'renderer.js', 'events.js', 'controls.js'];
for (const name of uiFiles) {
  const file = path.join(uiDir, name);
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
}

function feedbackHarness() {
  const ui = Object.create(context.GameUI.prototype);
  const floating = [];
  const hits = [];
  ui.state = { player: {}, ai: {}, ai2: {} };
  ui.playFloatingText = (...args) => floating.push(args);
  ui._playHitFeedback = (...args) => hits.push(args);
  ui._updateHpBar = () => {};
  ui._updateBuffs = () => {};
  ui.shakeScreen = () => {};
  ui.burstParticles = () => {};
  return { ui, floating, hits };
}

test('连续飘字按目标分列，过期回调不会删除新飘字', () => {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<div id="ai-hp-section"></div><div id="ai2-hp-section"></div>', { runScripts: 'outside-only' });
  try {
    const w = dom.window, pending = [];
    w.setTimeout = fn => pending.push(fn);
    for (const file of ['ui_core.js', 'feedback.js']) w.eval(fs.readFileSync(path.join(uiDir, file), 'utf8'));
    const ui = Object.create(w.GameUI.prototype);
    ui.state = { ai: {}, ai2: {} };
    ui._floatingTextLanes = { ai: [], ai2: [] };
    ui.playFloatingText('', '', 'ai');
    assert.equal(w.document.querySelector('.floating-stack'), null);
    for (let i = 1; i <= 7; i++) ui.playFloatingText('🗡️' + i, '#ff4444', 'ai');
    ui.playFloatingText('[苏醒]❤️10', '#86efac', 'ai2');
    const first = w.document.querySelector('#ai-hp-section .floating-stack.split');
    assert.equal(first.childElementCount, 6);
    assert.equal(first.firstElementChild.textContent, '🗡️2');
    assert.equal(w.document.querySelector('#ai2-hp-section .ft-value').textContent, '❤️10');
    pending.shift()();
    assert.equal(first.childElementCount, 6);
    pending.forEach(fn => fn());
    assert.equal(w.document.querySelector('.floating-stack'), null);
  } finally { dom.window.close(); }
});

test('战斗音效跟随有效伤害与治疗，零点结算保持安静', async () => {
  const { ui } = feedbackHarness();
  const sounds = [];
  const original = context.FurryGame;
  context.FurryGame = { ...original, Sound: { play(name) { sounds.push(name); } } };
  try {
    await ui._playEvents([
      { type: 'hit', target: 'player', amount: 0 },
      { type: 'hit', target: 'ai', amount: 3 },
      { type: 'hurt', target: 'player', amount: 8 },
      { type: 'burnSettle', target: 'ai', amount: 1 },
      { type: 'heal', target: 'player', amount: 2 }
    ], true);
    assert.deepEqual(sounds, ['hit', 'heavy', 'burn', 'heal']);
  } finally { context.FurryGame = original; }
});

test('plain monster damage uses a hit event and displays concise damage text', async () => {
  const { ui, floating, hits } = feedbackHarness();

  await ui._playEvents([{ type: 'hit', desc: '受到4点伤害', who: 'enemy', amount: 4 }], true);

  assert.deepEqual(floating, [['🗡️4', '#ff4444', 'ai']]);
  assert.deepEqual(hits, [['ai', 4]]);
});

test('legacy plain player damage displays concise text and still plays hit feedback', async () => {
  const { ui, floating, hits } = feedbackHarness();

  await ui._playEvents([{ type: 'hurt', desc: '-3[伤害]', who: 'player', amount: 3 }], true);

  assert.deepEqual(floating, [['🗡️3', '#ff4444', 'player']]);
  assert.deepEqual(hits, [['player', 3]]);
});

test('status damage keeps its semantic floating text', async () => {
  const { ui, floating, hits } = feedbackHarness();

  await ui._playEvents([{ type: 'hurt', desc: '-2[流血]', who: 'enemy', amount: 2, bleed: true }], true);

  assert.deepEqual(floating, [['[流血]🗡️2', '#cc2222', 'ai']]);
  assert.deepEqual(hits, [['ai', 2]]);
});

test('burn settle float uses damage sword marker', async () => {
  const { ui, floating } = feedbackHarness();

  await ui._playEvents([{ type: 'burnSettle', desc: '-3[灼伤]，-1[灼伤层数]', who: 'player', amount: 3 }], true);

  assert.deepEqual(floating, [['[灼伤]🗡️3，层数-1', '#ff8800', 'player']]);
});

test('skill description branches are split onto separate lines', () => {
  const serenity = context.parseSegments('3点[伤害]；嗜血时改为5点[伤害]', '');
  assert.equal(serenity.filter(seg => seg.break).length, 1);
  assert.equal(context.skillSegmentsToHtml(serenity).includes('<br>'), true);
  const ryan = context.parseSegments('3点[伤害]，恢复1点[生命]', '');
  assert.equal(ryan.some(seg => seg.break), false);
  const colors = context.formatSkillDescBranches('造成3点[伤害]，按技能牌颜色：🔴施加2层[灼伤]、🟡施加[流沙]、🔵施加[失温]、🟢获得[茂盛]');
  assert.equal(colors, '造成3点[伤害]，按技能牌颜色：\n🔴施加2层[灼伤]\n🟡施加[流沙]\n🔵施加[失温]\n🟢获得[茂盛]');
  const fork = context.formatSkillDescBranches('造成3点[伤害]，若技能牌为🟡施加2层[沙盲]，否则获得[飞翔]');
  assert.equal(fork, '造成3点[伤害]\n若技能牌为🟡施加2层[沙盲]\n否则获得[飞翔]');
});

test('parseSegments colors -n❤️ red while keeping status tag color', () => {
  const segs = JSON.parse(JSON.stringify(context.parseSegments('-3❤️[灼伤]，-1[灼伤层数]', '#ff8800')));
  assert.deepEqual(segs, [
    { text: '-3❤️', color: '#ff4444' },
    { text: '[灼伤]', color: '#fdba74' },
    { text: '，-1', color: '#ff8800' },
    { text: '[灼伤层数]', color: '#fdba74' }
  ]);
});

test('second monster target field receives feedback in its own UI lane', async () => {
  const { ui, floating, hits } = feedbackHarness();

  await ui._playEvents([{ type: 'hit', desc: '受到5点伤害', target: 'ai2', amount: 5 }], true);

  assert.deepEqual(floating, [['🗡️5', '#ff4444', 'ai2']]);
  assert.deepEqual(hits, [['ai2', 5]]);
});


test('all HP loss floats use a sword while healing keeps hearts', async () => {
  for (const target of ['player', 'ai', 'ai2']) {
    for (const type of ['hit', 'hurt', 'burnSettle', 'bleedSettle', 'poisonSettle', 'bombExplode', 'buffSettle']) {
      const { ui, floating, hits } = feedbackHarness();
      await ui._playEvents([{ type, target, amount: 2, kind: type === 'hurt' ? 'thorns' : undefined }], true);
      assert.equal(floating.length, 1, type + '/' + target);
      assert.match(floating[0][0], /^(?:\[[^\]]+\])?🗡️2(?:$|，|（)/, type + '/' + target);
      assert.equal(floating[0][2], target);
      assert.equal(hits.length, 1, type + '/' + target + ' hit feedback plays once');
      assert.equal(hits[0][0], target);
      assert.equal(hits[0][1], 2);
    }
  }
  const { ui, floating } = feedbackHarness();
  await ui._playEvents([
    { type:'heal', target:'player', amount:10, desc:'[苏醒]❤️10', kind:'wake' },
    { type:'heal', target:'player', amount:4, kind:'heal' },
    { type:'heal', target:'player', amount:3, kind:'drain' },
    { type:'heal', target:'player', amount:1, kind:'passive' },
    { type:'heal', target:'player', amount:3, kind:'rest' }
  ],true);
  assert.deepEqual(floating.map(f => f[0]), ['[苏醒]❤️10', '❤️4', '[吸血]❤️3', '[被动]❤️1', '[休憩]❤️3']);
  const segments = JSON.parse(JSON.stringify(context.parseSegments('[灼伤]🗡️3', '#ff8800')));
  assert.deepEqual(segments, [{text:'[灼伤]',color:'#fdba74'},{text:'🗡️3',color:'#ff4444'}]);
  const heal = JSON.parse(JSON.stringify(context.parseSegments('[吸血]❤️3', '#e040fb')));
  assert.equal(heal[1].text, '❤️3');
  assert.equal(heal[1].color, '#86efac');
});
