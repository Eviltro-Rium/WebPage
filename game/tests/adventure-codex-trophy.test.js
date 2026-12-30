const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('path');
const test = require('node:test');
const { JSDOM } = require('jsdom');

function setup() {
  const dom = new JSDOM('<!DOCTYPE html><body><div id="char-detail-screen"></div><div id="select-screen" class="active"></div></body>', { runScripts: 'outside-only' });
  const w = dom.window;
  w.HTMLCanvasElement.prototype.getContext = function () {
    return {
      canvas: this,
      fillRect() {}, strokeRect() {}, clearRect() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
      quadraticCurveTo() {}, bezierCurveTo() {}, ellipse() {}, arc() {}, fill() {}, stroke() {},
      save() {}, restore() {}, translate() {}, scale() {},
      drawImage() {}, fillText() {}, strokeText() {},
      measureText: () => ({ width: 8 }),
      createLinearGradient() { return { addColorStop() {} }; },
      createRadialGradient() { return { addColorStop() {} }; },
      setTransform() {}, clip() {},
      globalCompositeOperation: 'source-over',
      fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: ''
    };
  };
  const root = path.resolve(__dirname, '..');
  for (const relative of [
    'adventure/js/content/registry.js',
    'adventure/js/items/item_defs.js',
    'js/ui/card_style.js',
    'js/ui/adventure_codex.js'
  ]) {
    w.eval(fs.readFileSync(path.join(root, relative), 'utf8'));
  }
  return { dom, w };
}

test('trophy codex groups drop/forge/both with real cards and shared rules', () => {
  const { dom, w } = setup();
  const screen = w.document.getElementById('char-detail-screen');
  w.AdventureCodex.show(screen);
  screen.querySelector('[data-cat="trophyWhite"]').click();

  const sections = [...screen.querySelectorAll('[data-trophy-kind]')];
  assert.deepEqual(sections.map(section => section.getAttribute('data-trophy-kind')), ['drop', 'forge', 'both']);
  assert.equal(screen.querySelector('.codex-trophy-columns'), null);
  assert.equal(screen.querySelector('.char-detail-avatar'), null, 'no circular icon frames');
  assert.ok(screen.querySelector('.codex-trophy-face'), 'renders a card canvas');
  assert.ok(sections[0].querySelector('[data-codex-trophy="BurnTrophy"]'));
  assert.ok(sections[1].querySelector('[data-codex-trophy="DisarmTrophy"]') || sections[1].querySelector('[data-codex-trophy="RiotTrophy"]'));
  assert.ok(sections[2].querySelector('[data-codex-trophy="SmallPotionTrophy"]'));
  assert.equal(screen.querySelectorAll('.codex-trophy-face').length, screen.querySelectorAll('.codex-trophy-entry').length * 2);
  assert.equal(screen.querySelector('.rules-title').textContent, '战利卡图鉴');
  const legend = [...screen.querySelectorAll('.codex-trophy-legend [data-badge]')];
  assert.deepEqual(legend.map(slot => slot.dataset.badge), ['drop', 'forge', 'drop', 'forge']);
  assert.ok(legend.every(slot => slot.querySelector('canvas')?.width === 22));
  assert.equal(screen.querySelector('.codex-trophy-intro-top').lastElementChild.textContent, '共 28 种');
  assert.equal(sections[0].querySelector('.codex-trophy-cost'), null, 'drop cards have no forge cost');
  for (const name of ['GreenMagicTrophy', 'PurpleMagicTrophy']) {
    const card = screen.querySelector('[data-codex-trophy="' + name + '"]').closest('article');
    assert.deepEqual([...card.querySelectorAll('.codex-trophy-play-rules span')].map(el => el.textContent), ['不抽牌', '可继续搭桥']);
    assert.ok(card.querySelector('.codex-trophy-cost'));
  }
  const burn = screen.querySelector('[data-codex-trophy="BurnTrophy"]').closest('article');
  assert.equal(burn.querySelector('.codex-trophy-name').textContent, '灼伤');
  assert.equal(burn.querySelector('.codex-trophy-effect').textContent, '对手 +1[灼伤]');
  assert.ok(burn.querySelector('[data-codex-variant="white"]'));
  assert.ok(burn.querySelector('[data-codex-variant="black"]'));
  assert.equal(burn.querySelectorAll('.codex-trophy-play-rules span').length, 2);
  const zero = screen.querySelector('[data-codex-trophy="ZeroTrophy"]').closest('article');
  assert.equal(zero.querySelector('.codex-trophy-effect').textContent, '释放当前阶段 0 技能');
  assert.ok(zero.querySelector('.codex-trophy-cost-label').textContent.includes('白卡锻造'));
  assert.equal(zero.querySelector('.is-exception').textContent, '不抽牌不继续搭桥');
  assert.equal(zero.querySelector('[data-beast="wuneng"]').textContent, '万能兽元×2');
  assert.doesNotMatch(screen.textContent, /堆叠上限|维持效果|无法防御蓝色|归零爆炸造成|每有1层/);
  for (const canvas of screen.querySelectorAll('.codex-trophy-face')) {
    assert.equal(canvas.width, 88);
    assert.equal(canvas.height, 128);
    assert.equal(canvas.style.width, '');
    assert.equal(canvas.style.height, '');
  }
  dom.window.close();
});
