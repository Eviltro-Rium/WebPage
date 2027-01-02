'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { loadInto, gameRoot } = require('./_load');
const dom = new JSDOM('<div hidden><div id="controls"></div></div><section><div id="adv-hand-zone"></div></section>', { runScripts: 'outside-only' });
const w = dom.window;
loadInto(dom.getInternalVMContext(), ['characters', 'ai', 'combat', 'adventure_content', 'adventure_runtime']);
w.eval(fs.readFileSync(path.join(gameRoot, 'js/ui/hand_discard_picker.js'), 'utf8'));
const runtime = w.FurryGame.CombatRuntime;
test.afterEach(() => runtime.resetRandomSource());
const card = (v, color = 'RED') => w.FurryGame.Card.number(color, v);

function adventure(consumables = [], accessories = [], map = [[0, 10, 1, 4, 1]]) {
  const e = new w.AdventureEngine();
  e.start(new w.AdventureMap(map), 'Ryan', { consumables, accessories, trophyWhiteCards: ['BurnTrophy'] });
  return e;
}

function battle(items = [], accessories = []) {
  const e = new w.AdventureBattleEngine();
  e.later = () => {};
  e.startAdventure({ player: 'Ryan', opponent: 'CastleWolf', scene: 'castle', testMode: true,
    discardTop: card(3, 'BLUE'), playerPile: { deck: [card(2)], hand: [card(1), card(4)], discard: [], handLimit: 5 } });
  e._adventureEngine = adventure(items, accessories);
  e.s.phase = 'PLAYER_PLAY';
  e.s.busy = false;
  return e;
}

test('地图黑曜石确认条不进入隐藏战斗区，升级后可进入献祭房', () => {
  const eng = adventure(['Obsidian']);
  const ui = Object.create(w.AdventureUI.prototype);
  const zone = w.document.querySelector('#adv-hand-zone');
  Object.assign(ui, { eng, container: w.document.body, _toast() {}, render() { this._syncPendingHandDiscard(); } });
  const hand = eng.s.playerPile.hand;
  zone.replaceChildren(...hand.map(() => w.document.createElement('button')));
  eng.move(0, 1);
  eng.useConsumable(0);
  assert.equal(eng.enterCurrent().ok, false);
  ui.render();
  const i = hand.findIndex(c => c.trophyWhite);
  zone.children[i].click();
  const confirm = w.document.querySelector('section #hand-discard-confirm');
  assert.equal(confirm.disabled, false);
  confirm.click();
  assert.ok(hand[i].trophyBlack);
  assert.equal(eng.s.pendingHandDiscard, null);
  eng.enterCurrent();
  assert.equal(eng.s.phase, w.AdventurePhase.SACRIFICE);
  assert.ok(eng._canSacrifice());
});

test('折叠梯跨越未清怪物，存档保留入口，刷新券不扣金币', () => {
  const e = adventure(['FoldingLadder', 'RefreshCoupon']);
  assert.equal(e.canMoveTo(0, 3), false);
  assert.ok(e.useConsumable(0, { r: 0, c: 3 }).ok);
  e.s.currency.gold = 0;
  assert.ok(e.useConsumable(0, { slotType: 'shop', slot: 0 }).ok);
  assert.equal(e.s.currency.gold, 0);
  e.leaveShop();
  const save = JSON.parse(JSON.stringify(e.exportSave()));
  const next = new w.AdventureEngine();
  next.restoreFromSave(save, new w.AdventureMap(save.mapLayout));
  assert.ok(next.canMoveTo(0, 4));
});

test('万能钥匙、寻宝地图、传送门只在成功时消耗', () => {
  const e = adventure(['MasterKey', 'TreasureMap', 'Portal'], [], [[0, 3]]);
  assert.equal(e.useConsumable(0).ok, false);
  e.move(0, 1);
  assert.ok(e.useConsumable(0).ok);
  assert.ok(e.enterCurrent().ok);
  e.currentRoom().rewardClaimed = true;
  e.s.phase = w.AdventurePhase.MAP;
  assert.ok(e.useConsumable(0).ok);
  assert.equal(e.currentRoom().rewardClaimed, false);
  assert.ok(e.useConsumable(0, { nextMap: new w.AdventureMap([[0, 1]]), stageOptions: { stage: 2 } }).ok);
  assert.equal(e.s.stage, 2);
});

test('重置按钮允许打出不匹配的彩色牌，保留实体牌并触发进攻', () => {
  const e = battle(['TiboResetButton']);
  const p = e.piles.player;
  const total = () => p.deck.length + p.hand.length + p.discard.length;
  const before = total();
  e.useAdventureCombatItem(0);
  e.s.selectedCards = [0];
  e.confirmDiscard();
  assert.equal(e.s.discardTop.value, 1);
  assert.equal(total(), before);
  assert.equal(e.s.atkOwner, 'player');
  assert.ok(e.s.pendingAttack);
});

test('剪刀恢复跨牌堆的上一个牌顶', () => {
  const e = battle(['Scissors']);
  e.setDiscardTop(card(2), 'player');
  e.setDiscardTop(card(5), 'ai');
  e.useAdventureCombatItem(0);
  assert.equal(e.s.discardTop.value, 2);
  assert.equal(e.tableTopOwner, 'player');
});

test('蓄电可取消，确认后不受泡泡清除，攻击只加一次', () => {
  const e = battle(['ChargedBattery', 'SoapBubble']);
  e.useAdventureCombatItem(0);
  e.cancelDiscard();
  assert.equal(e._adventureEngine.s.consumables.length, 2);
  e.useAdventureCombatItem(0);
  e.s.selectedCards = [0];
  e.confirmDiscard();
  e.s.phase = 'PLAYER_PLAY';
  e.s.busy = false;
  e.useAdventureCombatItem(0);
  assert.ok(e.s.charged);
  e.s.atkOwner = 'player';
  e.gateAdventureAttackMod(card(2), 3);
  assert.equal(e.s.pendingAttack.damage, 9);
  assert.equal(e.s.charged, false);
});

test('逆转按层恢复、针剂受上限约束、防毒面具拦截新增负面状态', () => {
  const e = battle(['ReversalPotion', 'StrongInjection', 'GasMask']);
  const p = e.s.player;
  Object.assign(p, { hp: 10, burn: 5, poison: 2, guard: 4 });
  e.useAdventureCombatItem(0);
  assert.equal(p.hp, 15);
  assert.equal(p.burn + p.poison, 0);
  e.useAdventureCombatItem(0, { status: 'guard' });
  assert.equal(p.guard, 5);
  e.useAdventureCombatItem(0);
  e.burn(p, 2);
  e.poison(p, 1);
  e.blind(p);
  assert.equal(p.burn + p.poison + Number(p.blind), 0);
});

test('壁垒和反伤刺甲在最终伤害阶段生效', () => {
  const e = battle(['TemporaryBarrier'], ['ThornArmor']);
  const s = e.s;
  Object.assign(s, { phase: 'PLAYER_DEFEND', atkCard: card(4), atkOwner: 'ai', pendingAttack: { damage: 6 } });
  const hp = s.player.hp, enemy = s.ai.hp;
  e.useAdventureCombatItem(0);
  e.settlePreparedHit(s.ai, s.player, { damage: 6, bleed: 0 });
  assert.equal(s.player.hp, hp - 2);
  assert.equal(s.ai.hp, enemy - 1);
});

test('双子骰子在选择及回放期间只消耗一次', () => {
  const e = battle(['TwinDice']);
  Object.assign(e.s, { phase: 'GUARD_CHOICE', pendingGuardDamage: 5, pendingAttack: { damage: 5 }, atkOwner: 'ai', atkCard: card(4) });
  e.s.player.fly = 1;
  runtime.setRandomSource(() => 0.1);
  e.dispatch('chooseFly');
  assert.equal(e.s.pendingDiceControl.mode, 'special');
  e.dispatch('chooseDiceControl', { special: 'TwinDice' });
  assert.equal(e.s.pendingDiceControl.mode, 'twin');
  e.dispatch('chooseDiceControl', { second: true });
  assert.equal(e.s.pendingDiceControl, null);
  assert.equal(e._adventureEngine.s.consumables.length, 0);
});

test('阴阳骰子翻面，幸运骰子重投后不重复发奖', () => {
  const e = battle(['YinYangDie'], ['LuckyDie']);
  e.s.ai.hp = 0;
  e.s.ai.alive = false;
  runtime.setRandomSource(() => 0.1);
  e.check();
  assert.equal(e.s.pendingDiceControl.value, 2);
  e.dispatch('chooseDiceControl', { special: 'YinYangDie' });
  assert.equal(e.s.trophyRolls[0].roll, 11);
  assert.equal(e.s.trophyDrops.length, 1);
  assert.equal(e._adventureEngine.s.consumables.length, 0);
  const other = battle([], ['LuckyDie']);
  let rolls = 0;
  runtime.setRandomSource(() => rolls++ ? .99 : .1);
  other.s.ai.hp = 0;
  other.check();
  other.dispatch('chooseDiceControl', { special: 'LuckyDie' });
  assert.equal(other.s.pendingDiceControl, null);
  assert.equal(other.s.trophyRolls[0].roll, 12);
  assert.equal(other.s.trophyDrops.length, 1);
  runtime.resetRandomSource();
});

test('诅咒骰子只对敌方重投一次', () => {
  const e = battle(['CursedDie']);
  Object.assign(e.s, { phase: 'AI_DEFEND', busy: true, atkOwner: 'player', atkCard: card(4), pendingAttack: { damage: 5 } });
  e.s.ai.fly = 1;
  e.h.ai.length = 0;
  e.s.discardTop = card(4);
  e.s.discardTopOwner = e.tableTopOwner = 'player';
  e.piles.player.discard.push(e.s.discardTop);
  runtime.setRandomSource(() => .1);
  e.aiDefend(card(4), 5);
  if (e.pendingSettlement) e.acknowledgeEvents(e.ver);
  assert.equal(e.s.pendingDiceControl.who, 'ai');
  e.dispatch('chooseDiceControl', { special: 'CursedDie' });
  assert.equal(e.s.pendingDiceControl, null);
  assert.equal(e._adventureEngine.s.consumables.length, 0);
  runtime.resetRandomSource();
});

test('橡皮取消伤害与双方待结算的技能，处决匕首校验生命', () => {
  const e = battle(['Eraser']);
  Object.assign(e.s, { phase: 'PLAYER_DEFEND', atkOwner: 'ai', atkCard: card(4),
    pendingSkillStatuses: [{ id: 'burn', target: 'player', delta: 1 }, { id: 'guard', target: 'ai', delta: 1 }],
    pendingAttack: { damage: 4 } });
  e.useAdventureCombatItem(0);
  assert.equal(e.s.pendingSkillStatuses.length, 0);
  assert.equal(e.pendingSettlement.damage, 0);
  const d = battle(['ExecutionDagger']);
  d.s.ai.hp = 9;
  d.useAdventureCombatItem(0);
  assert.equal(d._adventureEngine.s.consumables.length, 1);
  d.s.ai.hp = 8;
  d.useAdventureCombatItem(0);
  assert.equal(d.s.ai.hp, 0);
});

test('钞能力和纵火狂不会重复消耗或触发', () => {
  const e = battle([], ['MoneyPower', 'Arsonist']);
  e._adventureEngine.s.currency.gold = 1;
  e.s.player.hp = 10;
  for (const name of ['MoneyPower', 'MoneyPower', 'Arsonist', 'Arsonist']) e.dispatch('useActiveAccessory', { name });
  assert.equal(e.s.player.hp, 6);
  assert.equal(e.s.adventureGold, 0);
  assert.equal(e.s.ai.hp, e.s.ai.maxHp - 5);
});

test('血色磨刀石扣生命并提高本次攻击伤害', () => {
  const e = battle([], ['BloodWhetstone']);
  const hp = e.s.player.hp;
  e.s.atkOwner = 'player';
  e.s.atkCard = card(2);
  e.gateAdventureAttackMod(e.s.atkCard, 3);
  e.dispatch('resolveAttackModChoice', { bloodWhetstone: true });
  assert.equal(e.s.player.hp, hp - 3);
  assert.equal(e.s.pendingAttack.damage, 8);
});

test('悍匪头套每次进入商店只能尝试一件商品，离开后可重新尝试', () => {
  const e = adventure([], ['BanditMask'], [[0, 4]]);
  e.move(0, 1);
  e.enterCurrent();
  e.s.currency.gold = 0;
  e.rollD12 = () => 3;
  assert.equal(e.buyShopSlot(0, { steal: true }).ok, false);
  const restored = reload(e);
  restored.rollD12 = () => 12;
  assert.equal(restored.buyShopSlot(1, { steal: true }).ok, false, '刷新页面后不能再试');
  e.rollD12 = () => 12;
  assert.equal(e.buyShopSlot(0, { steal: true }).ok, false);
  assert.equal(e.buyShopSlot(1, { steal: true }).ok, false);
  e.s.currency.gold = 2;
  e.refreshShopSlot(1);
  assert.equal(e.buyShopSlot(1, { steal: true }).ok, false);
  e.leaveShop();
  e.enterCurrent();
  assert.ok(e.buyShopSlot(1, { steal: true }).ok);
  assert.equal(e.s.currency.gold, 0);
  assert.equal(e.s.consumables.length, 1);
});

function reload(e) {
  const data = JSON.parse(JSON.stringify(e.exportSave()));
  const next = new w.AdventureEngine();
  next.restoreFromSave(data, new w.AdventureMap(data.mapLayout));
  return next;
}

test('折叠梯需确认门费，取消不丢道具也不开路', () => {
  const e = adventure(['FoldingLadder'], [], [[0, 1, 3, 1]]);
  e.s.currency.addTokens({ ben: 2, huo: 1 });
  assert.ok(e.useConsumable(0, { r: 0, c: 2 }).needBeastChoice);
  e.cancelBeastPayment();
  assert.equal(e.s.pos.c, 0);
  assert.equal(e.canMoveTo(0, 2), false);
  assert.equal(e.s.consumables.length, 1);
  assert.ok(e.useConsumable(0, { r: 0, c: 2 }).needBeastChoice);
  assert.ok(e.confirmBeastPayment(0).ok);
  assert.equal(e.s.consumables.length, 0);
  assert.equal(e.s.currency.totalBeastTokens(), 1);
  assert.equal(e.currentRoom().ladderEntry, true);
});

test('故障事件双子骰子读档后仍为原两枚骰面', () => {
  const e = adventure(['TwinDice'], [], [[0, 7]]);
  e.move(0, 1);
  e.enterCurrent();
  runtime.setRandomSource(() => .1);
  e.rollGlitchEvent();
  runtime.setRandomSource(() => .99);
  assert.ok(e.useGlitchDie('TwinDice'));
  const next = reload(e);
  assert.equal(next.currentRoom().glitchEvent.roll, 2);
  assert.equal(next.currentRoom().glitchEvent.secondFace, 12);
  assert.equal(next.resolveGlitchEvent(), false);
  assert.ok(next.useGlitchDie('second'));
  assert.equal(next.currentRoom().glitchEvent.roll, 12);
  assert.equal(next.s.consumables.length, 0);
});

test('旧存档中的黑曜石选择不会阻塞献祭', () => {
  const e = adventure(['Obsidian']);
  e.move(0, 1);
  e.enterCurrent();
  const save = e.exportSave();
  save.pendingHandDiscard = { kind: 'obsidian', itemIndex: 0, itemName: 'Obsidian', cancelable: true };
  const next = new w.AdventureEngine();
  next.restoreFromSave(save, new w.AdventureMap(save.mapLayout));
  assert.ok(next._canSacrifice());
  assert.equal(next.s.consumables[0], 'Obsidian');
});

test('防毒面具不带入下个房间', () => {
  const e = battle(['GasMask']);
  e.useAdventureCombatItem(0);
  assert.ok(e.s.player.gasMask);
  assert.ok(!e.finishAdventureBattle().playerState.gasMask);
});
