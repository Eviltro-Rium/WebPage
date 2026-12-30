const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gameRoot = path.resolve(__dirname, '..');
const { expand } = require('./_load');
const context = vm.createContext({
  console,
  Math,
  JSON,
  Date,
  Image: class Image {
    constructor() {
      this.complete = true;
      this.naturalWidth = 1;
    }
  },
  setTimeout: () => 1,
  clearTimeout: () => {},
  performance: { now: () => 0 }
});
context.window = context;

const sources = expand(['characters', 'ai', 'combat', 'adventure_content']).concat([
  'adventure/js/map/map.js',
  'adventure/js/deck/adventure_deck.js',
  'adventure/js/deck/npc_strategy.js',
  'adventure/js/engine/adventure_engine.js',
  'adventure/js/engine/shop.js',
  'adventure/js/engine/rewards.js',
  'adventure/js/engine/inventory.js',
  'adventure/js/engine/combat_result.js',
  'adventure/js/battle/battle_engine.js',
  'adventure/js/battle/adventure_battle_items.js',
  'js/ui/ui_core.js',
  'adventure/js/battle/adventure_battle_controller.js'
]);

for (const relative of sources) {
  const file = path.join(gameRoot, relative);
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
}

const { AdventureBattleEngine, CharacterRegistry, AdventureEngine } = context;

function bindChallenge(target = 'ai') {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({player:'Ryan',opponent1:'CastleWolf',opponent2:'CastleWolf',stage:1,
    playerPile:{deck:[],hand:[number(1)],discard:[],handLimit:5}});
  engine._adventureEngine = {s:{consumables:[{name:'Bind'},{name:'Bind'}]}, snapshot(){return this.s;}};
  engine.s.lordPlayerTargetIdx = target === 'ai2' ? 1 : 0;
  engine.s.attackTarget = target;
  engine.events = [];
  return engine;
}

for (const target of ['ai', 'ai2']) {
  test('Bind only skips the current challenge opponent once: ' + target, () => {
    const engine = bindChallenge(target);
    const other = target === 'ai' ? 'ai2' : 'ai';
    engine.useAdventureCombatItem(0);
    assert.equal(engine.s[target].bindMark, true);
    assert.ok(!engine.s[other].bindMark);
    engine.useAdventureCombatItem(0);
    assert.equal(engine._adventureEngine.s.consumables.length, 1, 'one use per player turn');
    engine.dispatch('doEndTurn');
    assert.equal(engine.s.phase, 'PLAYER_PLAY');
    assert.equal(engine.s.activeAttacker, 'player');
    assert.equal(engine.s[target].bindMark, false);
    assert.equal(engine.s.bindUsedThisTurn, false);
    engine.dispatch('doEndTurn');
    assert.equal(engine.s.activeAttacker, target, 'the mark does not skip twice');
    engine.endAi1v2();
    assert.equal(engine.s.attackTarget, other, 'normal opponent rotation resumes');
  });
}

test('Bind resolves the second challenge opponent even with no attack card selected', () => {
  const engine = bindChallenge('ai2');
  engine.s.attackTarget = null;
  engine.useAdventureCombatItem(0);
  assert.equal(engine.s.ai2.bindMark, true);
  assert.ok(!engine.s.ai.bindMark);
});

test('Bind survives saving and does not skip an unmarked challenge opponent', () => {
  const engine = bindChallenge('ai2');
  engine.useAdventureCombatItem(0);
  engine.s.lordPlayerTargetIdx = 0;
  engine.s.attackTarget = 'ai';
  const saved = JSON.parse(JSON.stringify({s:engine.s,piles:engine.piles,events:[],ver:engine.ver,tableTopOwner:engine.tableTopOwner}));
  const restored = new AdventureBattleEngine();
  restored.restoreSession(saved, engine._adventureEngine, false);
  restored.later = () => {};
  restored.dispatch('doEndTurn');
  assert.equal(restored.s.activeAttacker, 'ai');
  assert.equal(restored.s.ai2.bindMark, true);
  restored.endAi1v2();
  assert.equal(restored.s.bindUsedThisTurn, false);
  restored.dispatch('doEndTurn');
  assert.equal(restored.s.phase, 'PLAYER_PLAY');
  assert.equal(restored.s.ai2.bindMark, false);
});

test('Bind can chain on extra turns and does not transfer from a defeated opponent', () => {
  const engine = bindChallenge();
  engine.useAdventureCombatItem(0);
  engine.dispatch('doEndTurn');
  engine.useAdventureCombatItem(0);
  assert.equal(engine._adventureEngine.s.consumables.length, 0);
  engine.dispatch('doEndTurn');
  assert.equal(engine.s.phase, 'PLAYER_PLAY');
  engine.s.ai.bindMark = true;
  engine.s.ai.hp = 0;
  engine.s.ai.alive = false;
  engine.s.eliminatedHandled.ai = true;
  engine.s.trophyDropHandled.ai = true;
  engine.dispatch('doEndTurn');
  assert.equal(engine.s.activeAttacker, 'ai2');
  assert.ok(!engine.s.ai2.bindMark);
});

test('Bind preserves the ordinary single-opponent extra attack', () => {
  const engine = start();
  engine.later = () => {};
  engine._adventureEngine = {s:{consumables:[{name:'Bind'}]}, snapshot(){return this.s;}};
  engine.useAdventureCombatItem(0);
  engine.startAITurn();
  assert.equal(engine.s.phase, 'PLAYER_PLAY');
  assert.equal(engine.s.ai.bindMark, false);
  engine.startAITurn();
  assert.equal(engine.s.phase, 'AI_TURN');
});

function number(value, color = 'RED', white = false) {
  return {
    value,
    color: white ? 'WHITE' : color,
    drawTwo: false,
    drawThree: false,
    potion: false,
    purify: false,
    superPurify: false,
    swapHand: false,
    shuffleToDeck: false,
    isBlack: false,
    isWhite: white,
    isNumberCard: true,
    isItemCard: false
  };
}

function black() {
  return {
    value: -1,
    color: 'BLACK',
    drawTwo: false,
    drawThree: false,
    potion: false,
    purify: false,
    superPurify: false,
    swapHand: false,
    shuffleToDeck: false,
    isBlack: true,
    isWhite: false,
    isNumberCard: false,
    isItemCard: true
  };
}

function start(pileOverrides = {}, top = number(2), topOwner = 'player') {
  const engine = new AdventureBattleEngine();
  const playerPile = Object.assign({
    deck: [number(4, 'BLUE'), number(5, 'GREEN')],
    hand: [number(1, 'YELLOW'), number(3, 'RED')],
    discard: [number(6, 'BLUE')],
    handLimit: 5
  }, pileOverrides);
  engine.startAdventure({
    player: 'Ryan',
    opponent: 'CastleWolf',
    playerState: { hp: 73, maxHp: 80, burn: 1, guard: 2 },
    playerPile,
    discardTop: top,
    discardTopOwner: topOwner
  });
  return engine;
}

function startLeon(pileOverrides = {}, top = number(1, 'RED'), topOwner = 'player') {
  const engine = new AdventureBattleEngine();
  const playerPile = Object.assign({
    deck: [number(4, 'BLUE'), number(5, 'GREEN')],
    hand: [number(1, 'YELLOW')],
    discard: [],
    handLimit: 5
  }, pileOverrides);
  engine.startAdventure({
    player: 'Leon',
    opponent: 'CastleWolf',
    playerState: { hp: 80, maxHp: 90 },
    playerPile,
    discardTop: top,
    discardTopOwner: topOwner
  });
  return engine;
}

test('Leon attack 1 applies burn after skip-defense attack resolves', () => {
  const engine = startLeon();
  let deferred = null;
  engine.later = (fn) => { deferred = fn; };

  engine.dispatch('selectCard', { index: 0 });
  engine.dispatch('doPlay');

  assert.equal(engine.s.ai.burn||0, 0, 'burn waits for the hit');
  if(!engine.pendingSettlement){
    engine.dispatch('resolveAttackModChoice',{unblock:true});
  }
  assert.ok(engine.pendingSettlement);
  engine.acknowledgeEvents(engine.ver);
  assert.equal(engine.s.ai.burn, 2);
});

test('GhostFire applies five burn stacks in adventure combat', () => {
  const engine = start({ hand: [number(2, 'YELLOW')] }, number(2, 'RED'));
  engine._adventureEngine = {
    snapshot: () => ({ consumables: [{ name: 'GhostFire', displayName: '鬼火', combatUse: 'burn', burnAmount: 3 }] }),
    s: { consumables: ['GhostFire'] }
  };
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.busy = false;

  engine.useAdventureCombatItem(0);
  assert.equal(engine.s.ai.burn, 5);
});

test('adventure opponent is registered for the ordinary 1v1 character and AI interfaces', () => {
  const wolf = CharacterRegistry.get('CastleWolf');
  assert.ok(wolf);
  assert.equal(wolf.adventureNpc, true);
  assert.ok(context.AIRegistry.get('CastleWolf'));
});

test('Chameleon zero deals 4 base damage and keeps cumulative stage upgrades', () => {
  for (const stage of [1, 2, 3, 4]) {
    const engine = new AdventureBattleEngine();
    engine.later = () => {};
    engine.startAdventure({ player: 'Ryan', opponent: 'CastleChameleon', stage,
      playerPile: { deck: [], hand: [], discard: [], handLimit: 5 } });
    const card = number(0, 'WHITE', true);
    const damage = stage >= 3 ? 5 : 4;
    assert.equal(engine.effect('CastleChameleon', 0, card, engine.s.ai, engine.s.player).d, damage);
    const text = context.AdventureMonsterBridge.getAdventureNpcSkillDesc('CastleChameleon', card, false, { stage });
    assert.ok(text.includes(damage + '🗡️'), text);
  }
});

test('Scarab stage upgrades accumulate without leaking across opponents or a restored battle', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({
    player: 'Ryan', opponent1: 'DesertScarab', opponent2: 'DesertScarab',
    stage: 1, opponent1Stage: 1, opponent2Stage: 4,
    discardTop: number(2), playerPile: { deck: [], hand: [], discard: [], handLimit: 5 }
  });
  const restored = new AdventureBattleEngine();
  restored.later = () => {};
  restored.restoreSession({ s: engine.s, piles: engine.piles, events: [], ver: engine.ver }, null, false);
  for (const battle of [engine, restored]) {
    for (const [key, stage, hp, damage, counter] of [['ai', 1, 18, 3, 0], ['ai2', 4, 24, 4, 1]]) {
      const opponent = battle.s[key];
      const card = number(2, 'WHITE', true);
      assert.equal(opponent.encounterStage, stage);
      assert.equal(opponent.maxHp, hp);
      assert.equal(battle.effect('DesertScarab', 2, card, opponent, battle.s.player).d, damage);
      let countered = 0;
      const result = CharacterRegistry.get('DesertScarab').defend(battle, 'DesertScarab', 2, 8, card,
        opponent, battle.s.player, key, 'RED', { counter: (_, amount) => { countered += amount; } });
      assert.equal(result.remaining, 5);
      assert.equal(countered, counter);
      const text = context.AdventureMonsterBridge.getAdventureNpcSkillDesc('DesertScarab', card, true, { stage });
      assert.equal(text.includes('反击'), counter > 0);
    }
  }
});

test('first strike swaps the NPC and its stage together', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({
    player: 'Ryan', opponent1: 'DesertScarab', opponent2: 'ForestDeer',
    stage: 2, opponent1Stage: 4, opponent2Stage: 2, discardTop: number(2),
    playerPile: { deck: [], hand: [], discard: [], handLimit: 5 }
  });
  assert.equal(engine.s.ai.name, 'ForestDeer');
  assert.equal(engine.s.ai.encounterStage, 2);
  assert.equal(engine.s.ai2.name, 'DesertScarab');
  assert.equal(engine.s.ai2.encounterStage, 4);
});

test('Ryan attack 4 waits for a single chosen status and resumes the attack in both modes', () => {
  for (const challenge of [false, true]) {
    const engine = new AdventureBattleEngine();
    engine.later = () => {};
    const opts = { player: 'Ryan', opponent: 'CastleWolf', opponent1: 'CastleWolf', opponent2: 'CastleFox',
      discardTop: number(1), playerPile: { deck: [number(5)], hand: [number(4)], discard: [], handLimit: 5 } };
    if (challenge) engine.startAdventure1v2(opts);
    else engine.startAdventure(opts);
    engine.s.player.guard = 2;
    engine.s.player.burn = 2;
    engine.s.selectedCard = 0;
    engine.play();
    assert.equal(engine.s.pendingDialog, 'purify');
    assert.equal(engine.h.player.length, 1, 'the draw happens once');
    assert.equal(engine.s.player.burn, 2);
    engine.choosePurify({ kind: 'guard' });
    assert.equal(engine.s.player.guard, 1);
    assert.equal(engine.s.player.burn, 2);
    assert.equal(engine.s.pendingDialog, null);
    assert.equal(engine.s.pendingAttack.damage, 4);
  }
});

test('CastleCrow stage 4 adds a layer of flying without changing the two-point block', () => {
  const engine = new AdventureBattleEngine();
  engine.startAdventure({ player: 'Ryan', opponent: 'CastleCrow', stage: 4,
    discardTop: number(2), playerPile: { deck: [], hand: [], discard: [], handLimit: 5 } });
  const mod = CharacterRegistry.get('CastleCrow');
  const defend = value => mod.defend(engine, 'CastleCrow', value, 9, number(value, 'WHITE', true),
    engine.s.ai, engine.s.player, 'ai', 'RED', { clearDebuffs: target => engine.clearDebuffs(target) });
  assert.equal(defend(0).remaining, 9);
  assert.equal(engine.s.ai.fly, 0);
  assert.equal(defend(1).remaining, 7);
  assert.equal(engine.s.ai.fly, 1);
  engine.s.ai.burn = 2;
  engine.rememberAttackDebuffs('ai');
  engine.s.pendingSkillStatuses = [{ target: 'ai', id: 'burn', polarity: 'debuff' }];
  assert.equal(defend(2).remaining, 0);
  assert.equal(engine.s.ai.fly, 2);
  assert.equal(engine.s.ai.burn, 0);
  assert.equal(engine.s.pendingSkillStatuses.length, 0);
});

test('NPC decks include two white 5 pass cards with no skill effect', () => {
  const deck = context.AdventureDeck.makeNpcDeck();
  const fives = deck.filter(c => c.isNumberCard && c.isWhite && c.value === 5);
  assert.equal(fives.length, 2);
  assert.ok(fives.every(c => c.npcCard));
  assert.equal(deck.filter(c => c.isNumberCard && c.isWhite && c.value === 0).length, 2);

  const bossDeck = context.AdventureDeck.makeNpcDeck({ whiteZeros: 2 });
  assert.equal(bossDeck.filter(c => c.isNumberCard && c.isWhite && c.value === 5).length, 2);
  assert.equal(bossDeck.filter(c => c.isNumberCard && c.isWhite && c.value === 0).length, 2);
  const drawTwos = deck.filter(c => c.drawTwo && c.npcCard);
  assert.equal(drawTwos.length, 2);
  assert.ok(drawTwos.every(c => c.isItemCard && c.isWhite));
  assert.equal(deck.length, 28);
  const deckKind = c => (c.magic || c.magicColor === 'purple' ? 'purple'
    : (c.greenMagic || c.magicColor === 'green' ? 'green' : (c.drawTwo ? 'drawTwo' : String(c.value))));
  assert.deepEqual(Array.from(deck, deckKind).sort(),
    Array.from(bossDeck, deckKind).sort());

  const engine = new AdventureBattleEngine();
  engine.startAdventure({
    player: 'Ryan',
    opponent: 'ForestRafflesia',
    stage: 1,
    playerPile: { deck: [number(4, 'BLUE')], hand: [number(1, 'YELLOW')], discard: [], handLimit: 5 },
    discardTop: number(2, 'RED'),
    discardTopOwner: 'player'
  });
  const white5 = number(5, 'WHITE', true);
  const rAtk = engine.effect('ForestRafflesia', 5, white5, engine.s.ai, engine.s.player);
  assert.equal(rAtk.d, 0);
  const rDef = context.CharacterRegistry.get('ForestRafflesia').defend(
    engine, 'ForestRafflesia', 5, 5, white5,
    engine.s.ai, engine.s.player, 'ai', 'RED',
    { heal: () => {}, hurt: () => {}, poison: () => {}, bleed: () => {}, clearDebuffs: () => {}, draw: () => {} }
  );
  assert.equal(rDef.remaining, 5);
  assert.match(rDef.desc, /无防御效果/);

  const x = engine.aiContext({ incomingDamage: 4 });
  assert.equal(engine.aiDefendLegal(white5, engine.s.discardTop, x), true);

  const wolf = start({ hand: [number(2, 'RED')] }, number(2, 'RED'));
  assert.equal(wolf.aiDefendLegal(white5, wolf.s.discardTop, wolf.aiContext({})), false);
});

for (const challenge of [false, true]) {
  test(`adventure AI defends with magic first, then the highest legal number even without an effect (${challenge ? 'challenge' : 'normal'})`, () => {
    const top = number(2, 'RED');
    const white = Array.from({length: 6}, (_, value) => number(value, 'WHITE', true));
    const purple = context.AdventureDeck.item('WHITE', 'magic');
    const green = context.AdventureDeck.item('WHITE', 'greenMagic');

    function choose(opponent, cards) {
      const engine = new AdventureBattleEngine();
      engine.later = () => {};
      const options = { player: 'Ryan', stage: 3, discardTop: top,
        playerPile: { deck: [], hand: [], discard: [], handLimit: 5 } };
      if (challenge) {
        engine.startAdventure1v2({ ...options, opponent1: 'CastleWolf', opponent2: opponent });
        engine.h.ai2.splice(0, engine.h.ai2.length, ...cards);
        return engine._chooseAIDefend1v2('ai2', engine.s.discardTop, 5);
      }
      engine.startAdventure({ ...options, opponent });
      engine.h.ai.splice(0, engine.h.ai.length, ...cards);
      return engine.chooseAIDefend(engine.s.discardTop, 5);
    }

    for (const opponent of ['CastleWolf', 'CastleCrow', 'DesertScorpion', 'DesertLizard', 'FrozenKraken']) {
      assert.equal(choose(opponent, white.slice(3)), null);
      for (const value of [0, 1, 2]) {
        assert.equal(choose(opponent, [...white.slice(0, value + 1), ...white.slice(3)]), white[value]);
      }
    }
    for (let value = 0; value <= 5; value++) {
      assert.equal(choose('ForestRafflesia', white.slice(0, value + 1)), white[value]);
    }
    assert.equal(choose('CastleWolf', [...white, green, purple]), purple);
    assert.equal(choose('ForestRafflesia', [...white, green]), green);
    assert.equal(choose('ForestRafflesia', [...white, green, purple]), purple);
  });
}

test('all ordinary NPC zero/five and boss five have no attack or defense effects at every stage', () => {
  const registry = context.AdventureRegistry;
  for (const mod of [...registry.allMonsters(), ...registry.allBosses()]) {
    if (mod.fiveSkill) continue; // Final enemy has an explicitly documented 5 skill.
    const values = registry.getBoss(mod.name) ? [5] : (mod.defendEscape ? [5] : [0, 5]);
    assert.equal(mod.whiteZeros, 1);
    for (const stage of [1, 2, 3, 4]) {
      const engine = new AdventureBattleEngine();
      engine.later = () => {};
      engine.startAdventure({player:'Ryan',opponent:mod.name,stage,
        playerPile:{deck:[],hand:[number(1)],discard:[],handLimit:5}});
      const definition = context.CharacterRegistry.get(mod.name);
      for (const value of values) {
        const card = number(value, 'WHITE', true);
        const before = JSON.stringify([engine.s.player, engine.s.ai, engine.h, engine.events]);
        const attack = engine.effect(mod.name, value, card, engine.s.ai, engine.s.player);
        assert.equal(attack.d, 0, mod.name + ' attack ' + value + ' stage ' + stage);
        assert.ok(!attack.skip && !attack.unblock);
        engine.s.atkCard = card;
        assert.equal(definition.damageAtSettlement(engine, value, engine.s.ai, engine.s.player), 0);
        const defense = definition.defend(engine, mod.name, value, 9, card, engine.s.ai, engine.s.player,
          'ai', 'RED', {});
        assert.equal(defense.remaining, 9);
        engine.s.defCard = card;
        assert.equal(definition.damageAfterDefense(value, 9, engine.s.ai, engine), 9);
        assert.equal(JSON.stringify([engine.s.player, engine.s.ai, engine.h, engine.events]), before,
          mod.name + ' must not change health/status/cards/events');
        const describe = context.AdventureMonsterBridge.getAdventureNpcSkillDesc;
        assert.match(describe(mod.name, card, false, {stage}), /无进攻效果/);
        assert.match(describe(mod.name, card, true, {stage}), /无防御效果/);
      }
    }
    context.AdventureMonsterBridge.registerMonsterChar(mod);
    context.AdventureMonsterBridge.registerMonsterAI(mod);
  }
});

test('adventure battle controller detects the exported shared 1v1 UI', () => {
  assert.equal(typeof context.GameUI, 'function');
  assert.equal(typeof context.AnimLayer, 'function');
  assert.equal(context.AdventureBattleController.isAvailable(), true);
});

test('black cards pause for a color choice before resolving in adventure combat', () => {
  const engine = start({ hand: [black()] });
  engine.dispatch('selectCard', { index: 0 });

  const pending = engine.dispatch('doPlay');
  assert.equal(pending.needColorChoice, true);
  assert.equal(pending.pendingDialog, 'color');
  assert.equal(pending.playerHand.length, 1);
  assert.equal(pending.atkCard, null, 'black card must not be painted into attack zone before color selection');
  assert.equal(pending.events.filter(event => event.type === 'playerPlay').length, 0, 'color staging must not emit a play animation');

  const resolved = engine.dispatch('chooseColor', { color: 'GREEN' });
  assert.equal(resolved.needColorChoice, false);
  assert.equal(resolved.pendingDialog, null);
  assert.equal(resolved.discardTop.chosenColor, 'GREEN');
  assert.equal(resolved.playerHand.length, 0);
  assert.equal(resolved.events.filter(event => event.type === 'playerPlay').length, 1, 'confirmed black card emits one play animation');
});

test('Chan 5 in adventure discards the selected NPC card without swapping piles', () => {
  const engine = new AdventureBattleEngine();
  const playerAttack = number(5, 'RED');
  const npcCard = number(4, 'BLUE');
  engine.startAdventure({
    player: 'Chan',
    opponent: 'CastleWolf',
    playerPile: {
      deck: [number(2, 'GREEN')],
      hand: [playerAttack],
      discard: [],
      handLimit: 5
    },
    discardTop: number(3, 'RED'),
    discardTopOwner: 'player'
  });

  // Isolate the skill transition from the startup refill/passive draw.
  engine.h.player.splice(0, engine.h.player.length, playerAttack);
  engine.h.ai.splice(0, engine.h.ai.length, npcCard);
  engine.piles.ai.discard.splice(0, engine.piles.ai.discard.length);
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.busy = false;
  engine.s.selectedCard = 0;

  const pending = engine.dispatch('doPlay');
  assert.equal(pending.phase, 'OPPONENT_CARD_CHOICE');
  engine.dispatch('chooseAICard', { index: 0 });
  engine.dispatch('doOpponentCardConfirm');

  assert.equal(engine.h.ai.length, 0);
  assert.equal(engine.h.player.some(card => card.value === npcCard.value), false);
  assert.equal(engine.piles.ai.discard.some(card => card.value === npcCard.value), true);
  assert.equal(engine.piles.player.discard.some(card => card.value === npcCard.value), false);
});

test('battle startup preserves the player pile and gives the NPC its own two-card hand', () => {
  const engine = start();
  assert.deepEqual(Array.from(engine.h.player, card => card.value), [1, 3]);
  assert.deepEqual(Array.from(engine.piles.player.deck, card => card.value), [4, 5]);
  // discardTop is mirrored as the newest card in the owner's discard pile.
  assert.deepEqual(Array.from(engine.piles.player.discard, card => card.value), [6, 2]);
  assert.equal(engine.h.ai.length, 2);
  // NPC deck: 白0×2 + 白1~2各6 + 白3~4各4 + 白5×2 + 白双抽×2 + 紫/绿魔法 = 28，开局后剩 26。
  assert.equal(engine.piles.ai.deck.length, 26);
  assert.equal(engine.s.player.hp, 74);
  assert.equal(engine.s.player.burn, 1);
  assert.equal(engine.s.player.guard, 2);
});

test('player and NPC refill only from their own discard piles', () => {
  const engine = start({ deck: [], hand: [], discard: [number(7, 'GREEN')] });
  engine.piles.ai.deck.splice(0, engine.piles.ai.deck.length);
  engine.piles.ai.hand.splice(0, engine.piles.ai.hand.length);
  engine.piles.ai.discard.splice(0, engine.piles.ai.discard.length, number(2, 'WHITE', true));

  engine.draw('player', 1);
  assert.equal(engine.h.player[0].value, 7);
  assert.equal(engine.piles.ai.discard.length, 1);

  engine.draw('ai', 1);
  assert.equal(engine.h.ai[0].value, 2);
  // Active table top stays in the owner's discard while the rest is reshuffled.
  assert.equal(engine.piles.player.discard.length, 1);
  assert.equal(engine.piles.player.discard[0].value, 2);
});

test('shared table top returns to the previous card owner discard pile', () => {
  const engine = start();
  const playerDiscardBefore = engine.piles.player.discard.length;

  engine.s.atkOwner = 'ai';
  engine.setDiscardTop(number(3, 'WHITE', true));
  // New top goes to the AI discard; the previous player top was already there.
  assert.equal(engine.piles.player.discard.length, playerDiscardBefore);
  assert.equal(engine.piles.ai.discard.length, 1);
  assert.equal(engine.tableTopOwner, 'ai');

  engine.s.atkOwner = 'player';
  engine.setDiscardTop(number(4, 'GREEN'));
  assert.equal(engine.piles.ai.discard.length, 1);
  assert.equal(engine.piles.ai.discard[0].value, 3);
  assert.equal(engine.tableTopOwner, 'player');
});

test('room completion persists player resources and fully resets NPC cards', () => {
  const engine = start();
  const playerHand = Array.from(engine.h.player, card => card.value);
  const totalNpcCards = engine.piles.ai.deck.length + engine.piles.ai.hand.length + engine.piles.ai.discard.length;

  engine.s.atkOwner = 'ai';
  engine.setDiscardTop(engine.h.ai.splice(0, 1)[0]);
  const result = engine.finishAdventureBattle();

  assert.deepEqual(Array.from(result.playerPile.hand, card => card.value), playerHand);
  assert.equal(result.playerState.hp, 74);
  assert.equal(result.playerState.burn, 1);
  assert.equal(result.discardTop, null);
  assert.equal(result.npcResetCount, totalNpcCards);
  assert.equal(engine.piles.ai.hand.length, 0);
  assert.equal(engine.piles.ai.discard.length, 0);
  assert.equal(engine.piles.ai.deck.length, totalNpcCards);
});

test('the next room keeps the exact player hand, deck and discard snapshot', () => {
  const first = start();
  first.s.atkOwner = 'player';
  first.setDiscardTop(number(7, 'BLUE'));
  const saved = first.finishAdventureBattle();

  const second = new AdventureBattleEngine();
  second.startAdventure({
    player: 'Ryan',
    opponent: 'CastleFox',
    playerState: saved.playerState,
    playerPile: saved.playerPile,
    discardTop: saved.discardTop,
    discardTopOwner: saved.discardTopOwner
  });

  assert.deepEqual(
    Array.from(second.h.player, card => card.value),
    Array.from(saved.playerPile.hand, card => card.value)
  );
  // A new shared top is drawn from the persistent player deck at room start
  // and appended to the player discard (deck was [4,5], pop yields 5).
  assert.equal(second.piles.player.deck.length, saved.playerPile.deck.length - 1);
  assert.deepEqual(
    Array.from(second.piles.player.discard, card => card.value),
    Array.from(saved.playerPile.discard, card => card.value).concat([5])
  );
  assert.equal(second.tableTopOwner, 'player');
});

test('VibeCloak negates opponent first-strike opening', () => {
  const eng = new AdventureBattleEngine();
  eng._adventureEngine = {
    hasAccessory(name) { return name === 'VibeCloak'; },
    accessoryCount(name) { return name === 'VibeCloak' ? 1 : 0; }
  };
  eng.startAdventure({
    player: 'Ryan',
    opponent: 'CastleTiger',
    playerPile: {
      deck: [number(4, 'BLUE'), number(5, 'GREEN')],
      hand: [number(1, 'YELLOW')],
      discard: [],
      handLimit: 5
    },
    discardTop: number(2, 'RED'),
    discardTopOwner: 'player'
  });
  assert.equal(eng.s.phase, 'PLAYER_PLAY');
  assert.notEqual(eng.s.skipOpeningPlayerFill, true);
  assert.ok(eng.events.some(e => e.type === 'desc' && /氛围斗篷/.test(e.desc)));
});

test('first-strike monsters still open on AI turn without VibeCloak', () => {
  const eng = new AdventureBattleEngine();
  eng._adventureEngine = { hasAccessory() { return false; }, accessoryCount() { return 0; } };
  eng.startAdventure({
    player: 'Ryan',
    opponent: 'CastleTiger',
    playerPile: {
      deck: [number(4, 'BLUE')],
      hand: [number(1, 'YELLOW')],
      discard: [],
      handLimit: 5
    },
    discardTop: number(2, 'RED'),
    discardTopOwner: 'player'
  });
  assert.equal(eng.s.phase, 'AI_TURN');
  assert.equal(eng.s.skipOpeningPlayerFill, true);
});

test('adventure attack mod waits until damage is confirmed after Otto 4 judge', () => {
  const engine = new AdventureBattleEngine();
  engine.startAdventure({
    player: 'Otto',
    opponent: 'CastleWolf',
    playerState: { hp: 70, maxHp: 80 },
    playerPile: {
      deck: [number(4, 'BLUE')],
      hand: [number(4, 'RED'), number(4, 'YELLOW')],
      discard: [],
      handLimit: 5
    },
    discardTop: number(2),
    discardTopOwner: 'player'
  });

  engine.dispatch('selectCard', { index: 0 });
  const afterPlay = engine.dispatch('doPlay');
  assert.equal(afterPlay.phase, 'SAIKI_SIX_JUDGE');
  assert.notEqual(afterPlay.phase, 'ATTACK_MOD_CHOICE');

  engine.dispatch('selectCard', { index: 0 });
  const afterJudge = engine.dispatch('doSaikiSixConfirm');
  assert.equal(afterJudge.phase, 'ATTACK_MOD_CHOICE');
  assert.equal(afterJudge.pendingAttack.damage, 6);

  const resolved = engine.dispatch('resolveAttackModChoice', { bonus: 2 });
  assert.equal(resolved.pendingAttack.damage, 8);
  assert.equal(resolved.phase, 'AI_DEFEND');
});

test('adventure attack mod appears after immediate damage skills without pre-play prompt', () => {
  const engine = start({ hand: [number(2, 'YELLOW')] }, number(2, 'RED'));
  engine.dispatch('selectCard', { index: 0 });
  const afterPlay = engine.dispatch('doPlay');
  assert.equal(afterPlay.phase, 'ATTACK_MOD_CHOICE');
  assert.ok(afterPlay.pendingAttack.damage > 0);
  const resolved = engine.dispatch('resolveAttackModChoice', { bonus: 0 });
  assert.equal(resolved.phase, 'AI_DEFEND');
});

test('dodge consumable voids npc attack only in defend phase', () => {
  const engine = start({ hand: [number(2, 'YELLOW')] }, number(2, 'RED'));
  engine._adventureEngine = {
    snapshot: () => ({ consumables: [{ name: 'Dodge', displayName: '闪避' }] }),
    s: { consumables: [{ name: 'Dodge', displayName: '闪避' }] }
  };

  // Offence phase: dodge cannot be used
  const blocked = engine.useAdventureCombatItem(0);
  assert.equal(blocked.phase, 'PLAYER_PLAY');
  assert.equal(engine._adventureEngine.s.consumables.length, 1);

  engine.s.phase = 'PLAYER_DEFEND';
  engine.s.busy = false;
  engine.s.pendingAttack = { damage: 5, unblock: false };
  engine.s.attackDebuffSnapshot = { owner: 'player', burn: 0, bleed: 0, frozen: false };
  engine.s.player.burn = 2;
  engine.s.player.hp = 70;

  const dodged = engine.useAdventureCombatItem(0);
  assert.equal(engine._adventureEngine.s.consumables.length, 0);
  assert.equal(engine.s.player.burn, 0);
  assert.equal(engine.s.player.hp, 70);
  assert.equal(dodged.phase, 'AI_TURN');
  assert.equal(engine.pendingSettlement && engine.pendingSettlement.kind, 'AI_ATTACK');
  assert.equal(engine.pendingSettlement.damage, 0);
});

test('1v2 skip-defense kill with empty event queue settles without freezing', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({
    player: 'Leon',
    opponent1: 'CastleWolf',
    opponent2: 'CastleWolf',
    stage: 2,
    playerState: { hp: 50, maxHp: 80 },
    playerPile: {
      deck: [],
      hand: [number(4, 'RED')],
      discard: [],
      handLimit: 5
    }
  });

  const hpBefore = engine.s.player.hp;
  engine.s.attackTarget = 'ai';
  engine.s.ai.hp = 4;
  engine.events = [];
  engine.s.pendingAttackMod = { card: number(4, 'RED'), skip: true, unblock: false, delay: 0 };
  engine.s.pendingAttack = { damage: 5, unblock: false };
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.busy = false;

  engine.continueAfterAttackMod();

  assert.equal(engine.s.ai.alive, false);
  assert.equal(engine.pendingSettlement, null);
  assert.equal(engine.s.player.hp, hpBefore + 3);
  assert.ok(engine.s.ai2.alive);
  assert.ok(engine.s.phase === 'AI2_TURN' || engine.s.phase === 'AI_TURN');
  assert.ok(engine.s.busy);
});

test('Otto 5 HP branch enters NPC defense in challenge room', () => {
  const engine = new AdventureBattleEngine();
  engine.startAdventure1v2({
    player: 'Otto',
    opponent1: 'CastleWolf',
    opponent2: 'CastleBear',
    stage: 1,
    playerState:{hp:40,maxHp:80},
    discardTop: number(1, 'RED'),
    playerPile: {
      deck: [number(2, 'BLUE'), number(3, 'GREEN')],
      hand: [number(5, 'RED')],
      discard: [],
      handLimit: 5
    }
  });
  engine.later = () => assert.fail('zero-delay NPC defense must not use the shared combat timer');
  engine.h.ai.splice(0, engine.h.ai.length, number(2), number(5));
  engine.h.ai2.splice(0, engine.h.ai2.length);
  engine.s.attackTarget = 'ai';

  engine.dispatch('selectCard', { index: 0 });
  const pending = engine.dispatch('doPlay');
  assert.equal(pending.phase, 'ATTACK_MOD_CHOICE');
  assert.equal(pending.pendingAttack.damage, 5);

  const after = engine.dispatch('resolveAttackModChoice', { bonus: 0 });
  assert.equal(after.phase, 'AI_DEFEND');
  assert.ok(engine.s.pendingAIDefense,'defense is saved until the attack prelude is acknowledged');
  assert.equal(engine.h.ai.length,2,'NPC hand stays intact while the player attack animates');
  engine.acknowledgeEvents(engine.ver);
  assert.equal(engine.h.ai.length, 1, 'NPC should spend its legal defense card');
  assert.equal(engine.pendingSettlement && engine.pendingSettlement.kind, 'PLAYER_ATTACK');
  assert.ok(engine.events.some(event => event.type === 'aiDefend'));
});

test('Otto 5 challenge defense continues after an NPC magic bridge without replacing the defense timer', () => {
  const engine = new AdventureBattleEngine();
  engine.startAdventure1v2({
    player: 'Otto',
    opponent1: 'CastleWolf',
    opponent2: 'CastleBear',
    stage: 1,
    playerState:{hp:40,maxHp:80},
    discardTop: number(1, 'RED'),
    playerPile: {
      deck: [number(2, 'BLUE'), number(3, 'GREEN')],
      hand: [number(5, 'RED')],
      discard: [],
      handLimit: 5
    }
  });
  engine.later = () => assert.fail('NPC defense continuation must not use the shared combat timer');
  const magic = context.AdventureDeck.item('WHITE', 'greenMagic', { npcCard: true });
  engine.h.ai.splice(0, engine.h.ai.length, magic, number(2));
  engine.h.ai2.splice(0, engine.h.ai2.length);
  engine.s.attackTarget = 'ai';

  engine.dispatch('selectCard', { index: 0 });
  engine.dispatch('doPlay');
  engine.dispatch('resolveAttackModChoice', { bonus: 0 });
  engine.acknowledgeEvents(engine.ver);

  assert.ok(engine.s.pendingAIBridge, 'magic defense should request another defense card');
  const bridgeEventId = engine.s.pendingAIBridge.afterEventId;
  engine.acknowledgeEvents(bridgeEventId);

  assert.equal(engine.s.defCard.value, 2);
  assert.equal(engine.h.ai.length, 0);
  assert.equal(engine.pendingSettlement && engine.pendingSettlement.kind, 'PLAYER_ATTACK');
  assert.ok(engine.events.some(event => event.type === 'aiDefend' && event.card && event.card.value === 2));
});

test('Otto 5 keeps HP/8 in challenge rooms and makes small hits unblockable', () => {
  const otto = CharacterRegistry.get('Otto');
  const emitted = [];
  const hurtCalls = [];
  const eng = { s: { is1v2: true, isAdventure: true }, emit: (...args) => emitted.push(args) };
  const helpers = {
    burn() {}, bleed() {}, guard() {}, heal() {}, draw() {}, clearDebuffs() {},
    hurt(...args) { hurtCalls.push(args); }
  };

  const fullHealth = { hp: 80, crit: 0 };
  const normal = otto.effect(eng, 5, number(5), fullHealth, {}, 'player', helpers);
  assert.equal(normal.d, 10);
  assert.equal(normal.unblock, false);

  const lowHealth = { hp: 24, crit: 0 };
  const small = otto.effect(eng, 5, number(5), lowHealth, {}, 'player', helpers);
  assert.equal(small.d, 3);
  assert.equal(small.unblock, true);
  assert.equal(hurtCalls.length, 0);
  assert.equal(emitted.length, 0);

  const classicDuo = otto.effect(
    { s: { is1v2: true, isAdventure: false }, emit() {} },
    5,
    number(5),
    { hp: 160, crit: 0 },
    {},
    'player',
    helpers
  );
  assert.equal(classicDuo.d, 10, 'classic 1v2 doubles HP and scales Otto 5 by /16');
});

test('restored Knight attack resumes the surviving snowy owl defense after the octopus is eliminated', () => {
  const engine = new AdventureBattleEngine();
  engine.startAdventure1v2({
    player:'Knight', opponent1:'FrozenOceanSnowyOwl', opponent2:'FrozenOceanOctopus', stage:1,
    discardTop:number(2,'BLUE'), playerPile:{deck:[],hand:[number(5,'BLUE')],discard:[],handLimit:5}
  });
  engine.s.ai2.hp=0;engine.s.ai2.alive=false;
  engine.s.eliminatedHandled.ai2=true;engine.s.trophyDropHandled.ai2=true;
  engine.h.ai.splice(0,engine.h.ai.length,number(5,'BLUE',true),number(1,'BLUE',true));
  Object.assign(engine.s,{phase:'AI_DEFEND',busy:true,attackTarget:'ai',atkOwner:'player',atkCard:number(2,'BLUE'),
    pendingAttack:{damage:3},defCard:null,defOwner:null});
  engine.events=[];engine.pendingSettlement=null;
  const saved=JSON.parse(JSON.stringify({s:engine.s,piles:engine.piles,events:[],ver:engine.ver,tableTopOwner:engine.tableTopOwner}));
  const restored=new AdventureBattleEngine();
  restored.restoreSession(saved);
  assert.equal(restored.s.defOwner,'ai');
  assert.equal(restored.s.defCard.value,1,'surviving owl spends its legal white defense card');
  assert.ok(restored.pendingSettlement,'remaining damage is ready for event-confirmed settlement');
  assert.equal(restored.h.ai.length,1);
});

test('Knight blue 2 and PurifyCrystal preserve a resumable defense against either challenge survivor', () => {
  for(const target of ['ai','ai2']) {
    const engine=new AdventureBattleEngine();
    engine.startAdventure1v2({player:'Knight',opponent1:target==='ai'?'FrozenOceanSnowyOwl':'FrozenOceanOctopus',
      opponent2:target==='ai2'?'FrozenOceanSnowyOwl':'FrozenOceanOctopus',stage:1,discardTop:number(2,'BLUE'),
      playerPile:{deck:[],hand:[number(2,'BLUE'),number(5,'BLUE')],discard:[],handLimit:5}});
    const dead=target==='ai'?'ai2':'ai';
    engine.s[dead].hp=0;engine.s[dead].alive=false;engine.s.eliminatedHandled[dead]=true;engine.s.trophyDropHandled[dead]=true;
    engine.h[target].splice(0,engine.h[target].length,number(5,'BLUE',true),number(1,'BLUE',true));
    engine.s[target].burn=2;engine.s.player.hypothermia=1;
    const adventure={s:{consumables:[],accessories:['PurifyCrystal']},hasAccessory:name=>name==='PurifyCrystal',accessoryCount:name=>name==='PurifyCrystal'?1:0};
    engine._adventureEngine=adventure;
    engine.events=[];
    engine.dispatch('selectCard',{index:0});engine.dispatch('doPlay');
    engine.dispatch('resolveAttackModChoice',{bonus:0});
    assert.equal(engine.s.phase,'PURIFY_CRYSTAL_CHOICE');
    engine.dispatch('choosePurifyCrystal',{choice:{who:'opp',kind:'burn'}});
    assert.equal(engine.s.phase,'AI_DEFEND');
    assert.ok(engine.s.pendingAIDefense);
    assert.equal(engine.s.defCard,null,'defense waits for the attack and accessory animations');
    const saved=JSON.parse(JSON.stringify({s:engine.s,piles:engine.piles,events:engine.events,ver:engine.ver,tableTopOwner:engine.tableTopOwner}));
    const restored=new AdventureBattleEngine();restored.restoreSession(saved,adventure);
    const through=restored.ver;
    restored.acknowledgeEvents(through-1);
    assert.equal(restored.h[target].length,2,'partial acknowledgments do not advance defense');
    restored.acknowledgeEvents(through);
    assert.equal(restored.s.defOwner,target);assert.equal(restored.s.defCard.value,1);
    assert.equal(restored.h[target].length,1);assert.ok(restored.pendingSettlement);
    restored.acknowledgeEvents(through);
    assert.equal(restored.h[target].length,1,'duplicate acknowledgments never play another card');
  }
});

test('Otto attack 0 no longer causes self damage', () => {
  const otto = CharacterRegistry.get('Otto');
  const hurtCalls = [];
  const eng = { s: { is1v2: true }, emit() {} };
  const actor = { hp: 100, crit: 2 };
  const result = otto.effect(eng, 0, number(0), actor, {}, 'player', {
    burn() {}, bleed() {}, guard() {}, heal() {}, draw() {}, clearDebuffs() {},
    hurt(...args) { hurtCalls.push(args); }
  });

  assert.equal(result.d, 10);
  assert.equal(hurtCalls.length, 0);
  assert.equal(actor.hp, 100);
});

test('adventure 1v2 keeps one shared NPC pile isolated from the player pile', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({
    player: 'Leon',
    opponent1: 'CastleWolf',
    opponent2: 'CastleBear',
    stage: 1,
    playerPile: { deck: [], hand: [], discard: [], handLimit: 5 }
  });

  assert.equal(engine.piles.ai.deck, engine.piles.ai2.deck);
  assert.equal(engine.piles.ai.discard, engine.piles.ai2.discard);
  assert.notEqual(engine.piles.player.deck, engine.piles.ai.deck);
  assert.notEqual(engine.piles.player.discard, engine.piles.ai.discard);

  const npcCards = [
    ...engine.piles.ai.deck,
    ...engine.piles.ai.discard,
    ...engine.h.ai,
    ...engine.h.ai2
  ];
  assert.equal(npcCards.filter(card => card.greenMagic).length, 1);

  // Even if the phase fields still point at an NPC, an explicit player
  // shuffle must only consume the player's discard pile.
  engine.s.defOwner = 'ai';
  engine.s.atkOwner = 'ai2';
  const playerCard = number(9, 'RED');
  const npcCard = context.AdventureDeck.item('WHITE', 'greenMagic');
  engine.piles.player.deck = [];
  engine.deck = engine.piles.player.deck;
  engine.piles.player.discard = [playerCard];
  engine.discardBottom = engine.piles.player.discard;
  engine.piles.ai.discard.push(npcCard);
  engine.useItem1v2(
    context.AdventureDeck.item('BLACK', 'shuffle'),
    engine.s.player,
    engine.s.ai,
    'player'
  );
  assert.equal(engine.piles.player.discard.length, 0);
  assert.equal(engine.piles.ai.discard.includes(npcCard), true);
  assert.equal(engine.piles.player.deck.includes(playerCard), true);

  engine.draw('player', 1);
  assert.equal(engine.h.player.some(card => card.greenMagic), false);

  // The shared NPC discard can be refilled through either NPC owner, but it
  // must remain the same pile and never become a player draw source.
  engine._shuffleDiscardIntoDeck('ai2');
  assert.equal(engine.piles.ai.discard.length, 0);
  assert.equal(engine.piles.ai.deck.includes(npcCard), true);
  assert.equal(engine.piles.ai.deck, engine.piles.ai2.deck);

  // A batch draw also observes the <3-card threshold between cards.
  engine.h.ai.length = 0;
  engine.h.ai2.length = 0;
  engine.piles.ai.deck.splice(0, engine.piles.ai.deck.length,
    number(1, 'RED'), number(2, 'RED'), number(3, 'RED'));
  engine.piles.ai.discard.splice(0, engine.piles.ai.discard.length, npcCard);
  engine.draw('ai2', 2);
  assert.equal(engine.piles.ai.discard.length, 0);
  assert.equal(engine.h.ai2.length, 2);
});

test('MagicTransfer moves one buff layer from player to opponent', () => {
  const engine = startLeon();
  engine._adventureEngine = {
    snapshot: () => ({ consumables: [{ name: 'MagicTransfer', displayName: '魔法转移' }] }),
    s: { consumables: ['MagicTransfer'] }
  };
  engine.s.player.burn = 2;
  engine.s.ai.burn = 0;
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.busy = false;

  engine.useAdventureCombatItem(0, 'burn');
  assert.equal(engine.s.player.burn, 1);
  assert.equal(engine.s.ai.burn, 1);
  assert.equal(engine._adventureEngine.s.consumables.length, 0);
});

test('PurifyWater uses player-chosen debuff kinds in combat', () => {
  const advEngine = new context.AdventureEngine();
  advEngine.s = { consumables: ['PurifyWater2'] };
  advEngine.snapshot = () => ({
    consumables: [{ name: 'PurifyWater2', displayName: '净化之水Ⅱ' }]
  });
  const engine = start({ hand: [number(2, 'YELLOW')] }, number(2, 'RED'));
  engine._adventureEngine = advEngine;
  engine.s.player.burn = 2;
  engine.s.player.bleed = 1;
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.busy = false;

  engine.useAdventureCombatItem(0, ['bleed', 'burn', 'burn']);
  assert.equal(engine.s.player.burn, 0);
  assert.equal(engine.s.player.bleed, 0);
  assert.equal(advEngine.s.consumables.length, 0);
});

test('adventure NPC uses guard after defending against player attack', () => {
  const engine = start({ hand: [number(4, 'RED')] }, number(2, 'RED'));
  engine.s.ai.guard = 2;
  engine.s.ai.hp = 20;
  engine.s.attackTarget = 'ai';
  engine.pendingSettlement = { kind: 'PLAYER_ATTACK', damage: 3, bleed: 0, afterEventId: 0 };
  engine.events = [];

  engine.acknowledgeEvents(0);

  assert.equal(engine.s.ai.guard, 0);
  assert.equal(engine.s.ai.hp, 19);
  assert.ok(engine.events.some(e => (e.desc || '').includes('守护')));
});

test('lord mode NPC uses guard after defending in 1v2', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({
    player: 'Leon',
    opponent1: 'CastleBear',
    opponent2: 'CastleWolf',
    stage: 1,
    playerPile: { deck: [], hand: [number(4, 'RED')], discard: [], handLimit: 5 }
  });
  engine.s.ai.guard = 2;
  engine.s.ai.hp = 20;
  engine.s.attackTarget = 'ai';
  engine.pendingSettlement = { kind: 'PLAYER_ATTACK', damage: 3, bleed: 0, afterEventId: 0 };
  engine.events = [];

  engine.acknowledgeEvents(0);

  assert.equal(engine.s.ai.guard, 0);
  assert.equal(engine.s.ai.hp, 19);
});

test('FlameFist triggers for Moze 2 defense in adventure 1v2', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({
    player: 'Moze',
    opponent1: 'CastleWolf',
    opponent2: 'CastleWolf',
    stage: 1,
    playerPile: { deck: [], hand: [number(2, 'RED')], discard: [], handLimit: 5 },
    discardTop: number(2, 'RED'),
    discardTopOwner: 'player'
  });
  engine._adventureEngine = {
    s: { accessories: ['FlameFist'] },
    hasAccessory(name) { return name === 'FlameFist'; },
    accessoryCount(name) { return name === 'FlameFist' ? 1 : 0; }
  };
  engine.s.phase = 'PLAYER_DEFEND';
  engine.s.pendingAttack = { damage: 4, unblock: false };
  engine.s.atkOwner = 'ai';
  engine.s.currentAITarget = 0;
  engine.s.selectedCard = 0;

  engine.defend1v2();

  assert.equal(engine.s.ai.burn, 1);
});

for (const defenseValue of [1, 2]) {
  test(`FlameFist ${defenseValue === 2 ? 'triggers on a counter' : 'does not trigger on a non-counter defense'} even if the attacker has guard`, () => {
    const engine = new AdventureBattleEngine();
    engine.later = () => {};
    engine.startAdventure1v2({player:'Moze', opponent1:'CastleWolf', opponent2:'CastleWolf', stage:1,
      playerPile:{deck:[], hand:[number(defenseValue, 'RED')], discard:[], handLimit:5},
      discardTop:number(defenseValue, 'RED'), discardTopOwner:'player'});
    engine._adventureEngine = {hasAccessory:name => name === 'FlameFist', accessoryCount:() => 2};
    engine.s.phase = 'PLAYER_DEFEND';
    engine.s.pendingAttack = {damage:4, unblock:false};
    engine.s.atkOwner = 'ai2'; engine.s.currentAITarget = 1; engine.s.selectedCard = 0;
    engine.s.ai2.guard = 5;
    engine.defend1v2();
    assert.equal(engine.s.ai2.burn, defenseValue === 2 ? 2 : 0);
    assert.equal(engine.s.ai.burn, 0);
  });
}

for (const value of [0, 2]) {
  test(`FreezeLaser ${value === 0 ? 'freezes on a non-damaging skill' : 'does not freeze on a damaging skill'} in a challenge`, () => {
    const engine = new AdventureBattleEngine();
    engine.later = () => {};
    engine.startAdventure1v2({player:'Serenity', opponent1:'CastleWolf', opponent2:'CastleWolf', stage:1,
      playerPile:{deck:[], hand:[number(value, 'RED')], discard:[], handLimit:5},
      discardTop:number(value, 'RED'), discardTopOwner:'player'});
    engine._adventureEngine = {hasAccessory:name => name === 'FreezeLaser', accessoryCount:() => 1};
    engine.s.phase = 'PLAYER_PLAY'; engine.s.busy = false;
    engine.s.lordPlayerTargetIdx = 1; engine.s.selectedCard = 0;
    engine.dispatch('doPlay');
    assert.equal(!!engine.s.ai.frozen, false);
    assert.equal(!!engine.s.ai2.frozen, value === 0);
  });
}

test('FreezeLaser ignores a missed skill and damage outside a skill', () => {
  const engine = start();
  engine._adventureEngine = {hasAccessory:name => name === 'FreezeLaser', accessoryCount:() => 1};
  engine.s.atkOwner = 'player'; engine.s.atkCard = number(0);
  engine._freezeLaserSkillMissed = true;
  engine.gateAdventureAttackMod(engine.s.atkCard, 0, true, false);
  assert.equal(!!engine.s.ai.frozen, false);
  engine.hurt(engine.s.ai, 1, false);
  assert.equal(!!engine.s.ai.frozen, false);
});

test('lord mode player discard ends turn with correct alternating AI attacker', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({
    player: 'Leon',
    opponent1: 'CastleWolf',
    opponent2: 'CastleWolf',
    stage: 1,
    playerPile: {
      deck: [],
      hand: [number(2, 'RED'), number(3, 'BLUE')],
      discard: [],
      handLimit: 5
    }
  });

  engine.s.lordPlayerTargetIdx = 1;
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.hasPlayedThisTurn = false;
  engine.s.busy = false;

  engine.dispatch('doEnterDiscard');
  engine.dispatch('selectCard', { index: 0 });
  engine.dispatch('doConfirmDiscard');

  assert.equal(engine.s.activeAttacker, 'ai2');
  assert.equal(engine.s.phase, 'AI2_TURN');
  assert.equal(engine.s.currentAITarget, 1);
});

test('challenge targeted trophy cards apply to the selected NPC2 target', () => {
  const runtime = context.FurryGame && context.FurryGame.CombatRuntime;
  const targeted = [
    ['BurnTrophy', 'burn', 1],
    ['PiercingTrophy', 'bleed', 1],
    ['FreezeTrophy', 'frozen', true],
    ['PoisonTrophy', 'poison', 1],
    ['TimeBombTrophy', 'bomb', 5],
    ['SandblindTrophy', 'sandblind', 2]
  ];

  try {
    // Challenge rooms use the lord adapter's alternating target selector.
    // Start this turn on NPC2 so a stale/default NPC1 target cannot pass.
    for (const [name, field, expected] of targeted) {
      const engine = new AdventureBattleEngine();
      engine.later = () => {};
      engine.startAdventure1v2({
        player: 'Ryan',
        opponent1: 'CastleWolf',
        opponent2: 'CastleBear',
        stage: 1,
        discardTop: number(2, 'RED'),
        playerPile: {
          deck: [number(3, 'BLUE')],
          hand: [context.AdventureDeck.trophyWhite(name)],
          discard: [],
          handLimit: 5
        }
      });
      engine.h.ai = [number(2, 'RED')];
      engine.h.ai2 = [number(2, 'RED')];
      engine.s.lordPlayerTargetIdx = 1;
      engine.s.phase = 'PLAYER_PLAY';
      engine.s.busy = false;
      engine.select(0);
      engine.dispatch('doPlay');

      assert.equal(engine.s.ai[field] || false, false, `${name} must not affect NPC1`);
      assert.equal(engine.s.ai2[field], expected, `${name} should affect NPC2`);
    }

    const disarm = new AdventureBattleEngine();
    disarm.later = () => {};
    disarm.startAdventure1v2({
      player: 'Ryan', opponent1: 'CastleWolf', opponent2: 'CastleBear', stage: 1,
      discardTop: number(2, 'RED'),
      playerPile: {
        deck: [number(3, 'BLUE')],
        hand: [context.AdventureDeck.trophyWhite('DisarmTrophy')],
        discard: [], handLimit: 5
      }
    });
    disarm.h.ai = [number(2, 'RED')];
    disarm.h.ai2 = [number(2, 'RED')];
    disarm.s.lordPlayerTargetIdx = 1;
    disarm.s.phase = 'PLAYER_PLAY';
    disarm.s.busy = false;
    disarm.select(0);
    disarm.dispatch('doPlay');
    assert.equal(disarm.s.pendingTrophyDisarm.targetKey, 'ai2', 'Disarm should open the NPC2 hand picker');

    runtime.setRandomSource(() => 0.99);
    const roulette = new AdventureBattleEngine();
    roulette.later = () => {};
    roulette.startAdventure1v2({
      player: 'Ryan', opponent1: 'CastleWolf', opponent2: 'CastleBear', stage: 1,
      discardTop: number(2, 'RED'),
      playerPile: {
        deck: [number(3, 'BLUE')],
        hand: [context.AdventureDeck.trophyWhite('RussianRouletteTrophy')],
        discard: [], handLimit: 5
      }
    });
    roulette.h.ai = [number(2, 'RED')];
    roulette.h.ai2 = [number(2, 'RED')];
    roulette.s.lordPlayerTargetIdx = 1;
    roulette.s.phase = 'PLAYER_PLAY';
    roulette.s.busy = false;
    const aiHp = roulette.s.ai.hp;
    const ai2Hp = roulette.s.ai2.hp;
    roulette.select(0);
    roulette.dispatch('doPlay');
    assert.equal(roulette.s.ai.hp, aiHp, 'Russian roulette must not damage NPC1');
    assert.equal(roulette.s.ai2.hp, ai2Hp - 10, 'Russian roulette must damage the selected NPC2 on a hit roll');
  } finally {
    runtime.resetRandomSource();
  }
});

test('challenge AI2 ends its turn after its hand is exhausted', () => {
  const engine = new AdventureBattleEngine();
  const callbacks = [];
  engine.later = fn => { callbacks.push(fn); };
  engine.startAdventure1v2({
    player: 'Leon',
    opponent1: 'CastleWolf',
    opponent2: 'CastleBear',
    stage: 1,
    playerPile: { deck: [], hand: [number(2, 'RED')], discard: [], handLimit: 5 }
  });

  engine.later = fn => { callbacks.push(fn); };
  engine.s.currentAITarget = 1;
  engine.s.phase = 'AI2_TURN';
  engine.s.busy = true;
  engine.s.aiTurnStarted = true;
  engine.s.aiHasPlayed = true;
  engine.h.ai2.splice(0, engine.h.ai2.length);
  engine.aiTurn1v2();
  assert.equal(callbacks.length, 0);
  assert.equal(engine.s.phase, 'PLAYER_PLAY');
  assert.equal(engine.s.activeAttacker, 'player');
  assert.equal(engine.s.busy, false);
});

test('ArmorBreakSpear makes defensible attack unblockable via attack mod choice', () => {
  const engine = startLeon();
  engine.s.pendingAttack = { damage: 4, unblock: false };
  engine.s.pendingAttackMod = { card: number(4, 'RED'), skip: false, unblock: false, delay: 0 };
  engine.s.phase = 'ATTACK_MOD_CHOICE';
  engine.s.busy = false;

  engine.dispatch('resolveAttackModChoice', { bonus: 0, unblock: true });

  assert.equal(engine.s.pendingAttackMod, null);
  assert.equal(engine.s.phase, 'PLAYER_PLAY', 'empty event batch settles synchronously');
  assert.equal(engine.s.pendingAttack, null);
});

test('Otto crit is optional via shared attack-buff dialog and skipped when already unblockable', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure({
    player: 'Otto',
    opponent: 'CastleWolf',
    playerState: { hp: 100, maxHp: 100, crit: 1 },
    playerPile: { deck: [], hand: [number(1, 'RED')], discard: [], handLimit: 5 },
    discardTop: number(1, 'RED'),
    discardTopOwner: 'player'
  });
  // AttackBuffs offers crit before adventure item mods.
  engine.s.player.crit = 1;
  engine.gateAdventureAttackMod(number(1, 'RED'), 5, false, false);
  assert.ok(['CRIT_CHOICE', 'ATTACK_BUFF_CHOICE'].includes(engine.s.phase));
  assert.equal(engine.s.player.crit, 1);

  engine.dispatch('resolveAttackBuffChoice', { buff: null });
  assert.equal(engine.s.phase, 'ATTACK_MOD_CHOICE');
  assert.equal(engine.s.player.crit, 1);
  assert.equal(engine.s.pendingAttack.unblock, false);
  engine.dispatch('resolveAttackModChoice', { bonus: 0 });
  assert.equal(engine.s.phase, 'AI_DEFEND');

  engine.s.player.crit = 1;
  engine.gateAdventureAttackMod(number(1, 'RED'), 5, false, false);
  engine.dispatch('resolveAttackBuffChoice', { buff: 'crit' });
  assert.equal(engine.s.player.crit, 0);
  assert.equal(engine.s.pendingAttack.unblock, true);
  assert.equal(engine.s.defenseSkipped, true);
  assert.equal(engine.s.phase, 'AI_DEFEND');

  // Already unblockable attacks cannot spend crit.
  engine.s.player.crit = 1;
  engine.gateAdventureAttackMod(number(1, 'RED'), 5, false, true);
  assert.notEqual(engine.s.phase, 'CRIT_CHOICE');
  assert.notEqual(engine.s.phase, 'ATTACK_BUFF_CHOICE');
  assert.equal(engine.s.player.crit, 1);
  assert.equal(engine.s.pendingAttack.unblock, true);
});

function startVs(opponent, pileOverrides = {}, top = number(2), topOwner = 'player') {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  const playerPile = Object.assign({
    deck: [number(4, 'BLUE'), number(5, 'GREEN')],
    hand: [number(1, 'YELLOW'), number(3, 'RED')],
    discard: [number(6, 'BLUE')],
    handLimit: 5
  }, pileOverrides);
  engine.startAdventure({
    player: 'Ryan',
    opponent,
    playerState: { hp: 73, maxHp: 80 },
    playerPile,
    discardTop: top,
    discardTopOwner: topOwner
  });
  return engine;
}

test('Dryad attack 4 with no debuffs still opens defense and continues the turn', () => {
  const engine = startVs('ForestDryad');
  const callbacks = [];
  engine.later = fn => { callbacks.push(fn); };
  engine.h.ai = [number(4)];
  engine.s.phase = 'AI_TURN';
  engine.s.aiTurnStarted = true;
  engine.s.busy = true;
  engine.aiTurn();
  assert.equal(engine.s.phase, 'PLAYER_DEFEND');
  assert.equal(engine.s.pendingTransferDebuffsFrom, 'ai');
  engine.dispatch('doSkipDefend');
  engine.acknowledgeEvents(engine.ver);
  assert.equal(engine.s.pendingTransferDebuffsFrom, null);
  assert.equal(engine.pendingSettlement, null);
  assert.ok(callbacks.length, 'the next AI action is scheduled after settlement');
  while (callbacks.length && engine.s.phase !== 'PLAYER_PLAY') callbacks.shift()();
  assert.equal(engine.s.phase, 'PLAYER_PLAY');
});

test('Dryad attack 4 opens defense, transfers debuffs after damage and continues the turn', () => {
  const engine = startVs('ForestDryad');
  const callbacks = [];
  engine.later = fn => { callbacks.push(fn); };
  engine.h.ai = [number(4)];
  engine.s.phase = 'AI_TURN';
  engine.s.aiTurnStarted = true;
  engine.s.busy = true;
  Object.assign(engine.s.ai, { burn: 2, poison: 1, iceSeal: 2, hypnosis: true, hypnosisArmed: true, guard: 1 });
  engine.s.player.burn = 4;
  const hp = engine.s.player.hp;

  engine.aiTurn();
  assert.equal(engine.s.phase, 'PLAYER_DEFEND');
  assert.equal(engine.s.ai.burn, 2);
  assert.equal(engine.s.player.iceSeal, 0);
  engine.dispatch('doSkipDefend');
  engine.acknowledgeEvents(engine.ver);
  assert.equal(engine.s.player.hp, hp - 4);
  assert.equal(engine.s.player.burn, 5);
  assert.equal(engine.s.player.poison, 1);
  assert.equal(engine.s.player.iceSeal, 2);
  assert.equal(engine.s.player.hypnosis, true);
  assert.equal(engine.s.ai.burn, 0);
  assert.equal(engine.s.ai.hypnosisArmed, false);
  assert.equal(engine.s.ai.guard, 1);
  assert.equal(engine.pendingSettlement, null);
  assert.equal(engine.s.pendingSkillStatuses.length, 0);
  assert.ok(callbacks.length, 'the next AI action is scheduled after settlement');
  while (callbacks.length && engine.s.phase !== 'PLAYER_PLAY') callbacks.shift()();
  assert.equal(engine.s.phase, 'PLAYER_PLAY');
});

function incomingPoisonRestore() {
  return {
    target: 'player',
    after: { bleed: 0, burn: 0, poison: 1, frozen: false },
    before: { bleed: 0, burn: 0, poison: 0, frozen: false }
  };
}

test('boss room equally picks castle bosses and locks the name', () => {
  const eng = new AdventureEngine();
  eng.s = { scene: 'castle' };
  const origRandom = Math.random;
  try {
    Math.random = () => 0;
    assert.equal(eng._pickBossName({}), 'CastleChameleon');
    Math.random = () => 0.5;
    assert.equal(eng._pickBossName({}), 'CastleEagle');
    assert.equal(eng._pickBossName({ bossName: 'CastleEagle' }), 'CastleEagle');
  } finally {
    Math.random = origRandom;
  }

  const room = { type: 'boss' };
  Math.random = () => 0.5;
  try {
    const name = eng._pickBossName(room);
    room.bossName = name;
    Math.random = () => 0;
    assert.equal(eng._pickBossName(room), name);
  } finally {
    Math.random = origRandom;
  }
});

test('CastleEagle attack and defend skills', () => {
  const engine = startVs('CastleEagle');
  assert.equal(engine.s.ai.maxHp, 30);

  engine.s.player.bleed = 0;
  engine.turnStart('ai');
  assert.equal(engine.s.player.bleed, 1);

  const atk1 = engine.effect('CastleEagle', 1, number(1, 'RED'), engine.s.ai, engine.s.player);
  assert.equal(atk1.d, 4);
  assert.equal(atk1.unblock, false);

  const atk2 = engine.effect('CastleEagle', 2, number(2, 'RED'), engine.s.ai, engine.s.player);
  assert.equal(atk2.d, 6);

  const atk3 = engine.effect('CastleEagle', 3, number(3, 'RED'), engine.s.ai, engine.s.player);
  assert.equal(atk3.d, 3);
  assert.equal(atk3.unblock, true);

  engine.s.player.guard = 2;
  engine.s.player.fly = 1;
  engine.s.player.crit = 1;
  const atk4 = engine.effect('CastleEagle', 4, number(4, 'RED'), engine.s.ai, engine.s.player);
  assert.equal(atk4.d, 3);
  assert.equal(atk4.unblock, true);
  assert.equal(engine.s.player.guard, 2, 'buff clear is delayed until defense ends');
  engine.s.atkOwner='ai'; engine.s.atkCard=number(4,'RED'); engine.s.pendingAttack={damage:atk4.d};
  engine.prepareAttackSettlement(atk4.d,'player');
  assert.equal(engine.s.player.guard, 0);
  assert.equal(engine.s.player.fly, 0);
  assert.equal(engine.s.player.crit, 0);

  engine.s.ai.fly = 0;
  const atk0 = engine.effect('CastleEagle', 0, number(0, 'RED', true), engine.s.ai, engine.s.player);
  assert.equal(atk0.d, 3);
  assert.equal(engine.s.ai.fly, 0);
  assert.equal(engine.s.ai.crit, 0);
  engine.s.atkCard=number(0,'RED',true);engine.s.pendingAttack={damage:atk0.d};
  engine.prepareAttackSettlement(atk0.d,'player');
  assert.equal(engine.s.ai.fly, 2);
  assert.equal(engine.s.ai.crit, 2);

  const helpers = {
    heal: () => {},
    hurt: () => {},
    poison: () => {}
  };
  const mod = CharacterRegistry.get('CastleEagle');
  const def2 = mod.defend(engine, 'CastleEagle', 2, 5, number(2, 'RED'), engine.s.ai, engine.s.player, 'ai', 'RED', helpers);
  assert.equal(def2.remaining, 5);
  assert.ok((def2.desc || '').includes('反击'));

  const def0 = mod.defend(engine, 'CastleEagle', 0, 9, number(0, 'RED', true), engine.s.ai, engine.s.player, 'ai', 'RED', helpers);
  assert.equal(def0.remaining, 0);
});

test('NPC spends fly before guard and keeps retrying at 50%', () => {
  const engine = startVs('CastleEagle');
  engine.s.ai.fly = 2;
  engine.s.ai.guard = 3;
  engine.s.ai.hp = 20;
  engine.s.attackTarget = 'ai';
  engine.events = [];
  engine.ver = 0;
  const origRandom = Math.random;
  try {
    Math.random = () => 0.9;
    engine.pendingSettlement = { kind: 'PLAYER_ATTACK', damage: 4, bleed: 0, afterEventId: 0 };
    engine.acknowledgeEvents(0);
    assert.equal(engine.s.ai.fly, 0);
    assert.equal(engine.s.ai.guard, 0);
    assert.equal(engine.s.ai.hp, 19);
  } finally {
    Math.random = origRandom;
  }
});

test('player fly dodge succeeds at 1/2 and can retry after a miss', () => {
  const engine = startVs('CastleEagle');
  engine.later = () => {};
  const origRandom = Math.random;
  try {
    engine.s.player.fly = 2;
    engine.s.player.guard = 3;
    engine.s.pendingGuardDamage = 4;
    engine.s.pendingGuardBleed = 0;
    engine.s.defCard = null;
    engine.events = [{ id: 1 }];
    engine.ver = 1;
    Math.random = () => 0.9;
    engine.chooseFly();
    assert.equal(engine.s.player.fly, 1);
    assert.equal(engine.s.pendingDialog, 'flyRetry');
    assert.equal(engine.s.player.guard, 3);

    Math.random = () => 0.1;
    engine.chooseFlyContinue(true);
    assert.equal(engine.s.player.fly, 0);
    assert.equal(engine.pendingSettlement.damage, 0);
    assert.equal(engine.s.player.guard, 3);
  } finally {
    Math.random = origRandom;
  }
});

test('fly dodge does not cancel incoming attack buffs; dodge does', () => {
  const engine = startVs('CastleWolf');
  engine.later = () => {};
  const origRandom = Math.random;
  try {
    engine.s.player.fly = 1;
    engine.s.player.poison = 0;
    engine.s.player.hp = 70;
    engine.s.pendingGuardDamage = 4;
    engine.s.pendingGuardBleed = 0;
    engine.s.pendingBuffRestore = incomingPoisonRestore();
    engine.events = [];
    engine.ver = 0;
    Math.random = () => 0.1;
    engine.chooseFly();
    engine.acknowledgeEvents(engine.ver);
    assert.equal(engine.s.player.hp, 70);
    assert.equal(engine.s.player.poison, 1);
  } finally {
    Math.random = origRandom;
  }

  const dodgeEngine = startVs('CastleWolf');
  dodgeEngine.later = () => {};
  dodgeEngine._adventureEngine = {
    snapshot: () => ({ consumables: [{ name: 'Dodge', displayName: '闪避' }] }),
    s: { consumables: ['Dodge'] }
  };
  dodgeEngine.s.phase = 'PLAYER_DEFEND';
  dodgeEngine.s.busy = false;
  dodgeEngine.s.pendingAttack = { damage: 5, unblock: false };
  dodgeEngine.s.player.poison = 0;
  dodgeEngine.s.player.hp = 70;
  dodgeEngine.s.pendingBuffRestore = incomingPoisonRestore();
  dodgeEngine.s.attackDebuffSnapshot = { owner: 'player', burn: 0, bleed: 0, poison: 0, frozen: false };
  dodgeEngine.events = [];
  dodgeEngine.ver = 0;
  dodgeEngine.useAdventureCombatItem(0);
  assert.equal(dodgeEngine.s.player.hp, 70);
  assert.equal(dodgeEngine.s.player.poison, 0);
});

test('MagicTransfer can pull an NPC buff onto the player', () => {
  const engine = startLeon();
  engine._adventureEngine = {
    snapshot: () => ({ consumables: [{ name: 'MagicTransfer', displayName: '魔法转移' }] }),
    s: { consumables: ['MagicTransfer'] }
  };
  engine.s.player.guard = 0;
  engine.s.ai.guard = 2;
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.busy = false;

  engine.useAdventureCombatItem(0, { from: 'opp', kind: 'guard' });
  assert.equal(engine.s.ai.guard, 1);
  assert.equal(engine.s.player.guard, 1);
  assert.equal(engine._adventureEngine.s.consumables.length, 0);
});

test('Disarm trophy discards a selected NPC card and draws for the player', () => {
  const engine = startLeon();
  const trophy = context.AdventureDeck.trophyWhite('DisarmTrophy');
  engine.h.player = [trophy];
  engine.s.playerHand = engine.h.player;
  engine.h.ai = [number(4, 'RED'), number(2, 'BLUE')];
  engine.s.discardTop = number(1, 'RED');
  engine.s.phase = 'PLAYER_PLAY';
  engine.select(0);
  engine.play();
  assert.equal(engine.s.pendingDialog, 'trophyDisarm');
  assert.equal(engine.s.pendingTrophyDisarm.resumePhase, 'PLAYER_PLAY');
  engine.dispatch('chooseTrophyDisarm', { target: 'ai', index: 1 });
  assert.equal(engine.h.ai.length, 1);
  assert.equal(engine.s.pendingDialog, null);
  assert.equal(engine.s.phase, 'PLAYER_PLAY');
});

test('Disarm trophy is legal on defend and resumes PLAYER_DEFEND after choose', () => {
  const engine = startLeon();
  const trophy = context.AdventureDeck.trophyWhite('DisarmTrophy');
  engine.h.player = [trophy];
  engine.s.playerHand = engine.h.player;
  engine.h.ai = [number(4, 'RED'), number(2, 'BLUE')];
  engine.s.discardTop = number(1, 'RED');
  engine.s.atkCard = number(5, 'RED');
  engine.s.pendingAttack = { damage: 5 };
  engine.s.phase = 'PLAYER_DEFEND';
  engine.s.busy = false;
  assert.equal(engine.legal(trophy, true), true, 'disarm should be legal on defend');
  const legalHand = engine._computeLegalHand();
  assert.equal(legalHand[0], true, 'legalHand should allow disarm on defend');
  engine.select(0);
  engine.defend();
  assert.equal(engine.s.pendingDialog, 'trophyDisarm');
  assert.equal(engine.s.phase, 'TROPHY_DISARM_CHOICE');
  assert.equal(engine.s.pendingTrophyDisarm.resumePhase, 'PLAYER_DEFEND');
  assert.equal(engine.s.pendingAttack.damage, 5, 'pending attack must survive disarm choice');
  engine.dispatch('chooseTrophyDisarm', { target: 'ai', index: 0 });
  assert.equal(engine.h.ai.length, 1);
  assert.equal(engine.s.pendingDialog, null);
  assert.equal(engine.s.phase, 'PLAYER_DEFEND', 'after choose from defend, stay in defend');
  assert.equal(engine.s.pendingAttack.damage, 5);
});

test('Chameleon Paint borrows an NPC card with source metadata', () => {
  const engine = startLeon();
  engine._adventureEngine = {
    snapshot: () => ({ consumables: [{ name: 'ChameleonPaint', displayName: '变色龙颜料' }] }),
    s: { consumables: ['ChameleonPaint'] }
  };
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.busy = false;
  engine.h.ai = [number(2, 'RED')];
  engine.events = [];
  engine.useAdventureCombatItem(0, { target: 'ai', index: 0 });
  assert.equal(engine.h.player.at(-1).borrowedFrom, 'ai');
  assert.equal(engine.h.player.at(-1).borrowedMonster, true);
  assert.equal(engine._adventureEngine.s.consumables.length, 0);
  const transfer = engine.events.find(evt => evt.type === 'cardTransfer');
  assert.equal(transfer.fromOwner, 'ai');
  assert.equal(transfer.handIndex, 0);
  assert.equal(transfer.card.borrowedMonster, true);
});

test('Chameleon Paint borrowing from the other challenge NPC does not change attackTarget', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({
    player: 'Leon', opponent1: 'CastleWolf', opponent2: 'CastleBear', stage: 1,
    playerPile: { deck: [], hand: [], discard: [], handLimit: 5 },
    discardTop: number(1, 'RED')
  });
  engine._adventureEngine = {
    snapshot: () => ({ consumables: [{ name: 'ChameleonPaint' }] }),
    s: { consumables: ['ChameleonPaint'] }
  };
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.busy = false;
  engine.s.attackTarget = 'ai';
  engine.s.lordPlayerTargetIdx = 0;
  engine.h.ai = [number(3, 'RED')];
  engine.h.ai2 = [number(2, 'BLUE'), number(4, 'YELLOW')];
  engine.useAdventureCombatItem(0, { target: 'ai2', index: 1 });
  assert.equal(engine.s.attackTarget, 'ai');
  assert.equal(engine.s.lordPlayerTargetIdx, 0);
  assert.equal(engine.h.player.at(-1).borrowedFrom, 'ai2');
});

test('Chameleon Paint emits the source and selected hand index for the second challenge opponent', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({player:'Leon', opponent1:'CastleWolf', opponent2:'CastleWolf', stage:1,
    playerPile:{deck:[], hand:[], discard:[], handLimit:5}, discardTop:number(1, 'RED')});
  engine._adventureEngine = {snapshot:() => ({consumables:[{name:'ChameleonPaint'}]}), s:{consumables:['ChameleonPaint']}};
  engine.s.phase = 'PLAYER_PLAY'; engine.s.busy = false;
  engine.h.ai2 = [number(1, 'RED'), number(2, 'BLUE')];
  engine.events = [];
  engine.useAdventureCombatItem(0, {target:'ai2', index:1});
  const transfer = engine.events.find(evt => evt.type === 'cardTransfer');
  assert.equal(transfer.fromOwner, 'ai2');
  assert.equal(transfer.handIndex, 1);
  assert.equal(transfer.card.value, 2);
  assert.equal(engine.h.ai2.length, 1);
  assert.equal(engine.h.player.at(-1).borrowedFrom, 'ai2');
});

test('borrowed NPC number card resolves NPC attack skill against its owner', () => {
  const engine = startLeon();
  const borrowed = number(2, 'RED');
  borrowed.borrowedMonster = true;
  borrowed.borrowedFrom = 'ai';
  borrowed.borrowedMonsterName = 'CastleWolf';
  engine.h.player = [borrowed];
  engine.h.ai = [];
  engine.s.discardTop = number(1, 'RED');
  engine.s.phase = 'PLAYER_PLAY';
  engine.select(0);
  engine.play();
  assert.equal(engine.s.pendingAttack.damage, 4);
  assert.equal(engine.s.phase, 'ATTACK_MOD_CHOICE');
});

test('borrowed monster skill restores challenge attackTarget after the attack ends', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({
    player: 'Ryan', opponent1: 'CastleWolf', opponent2: 'CastleWolf', stage: 1,
    playerPile: { deck: [], hand: [], discard: [], handLimit: 5 },
    discardTop: number(1, 'RED')
  });
  const borrowed = number(2, 'RED');
  borrowed.borrowedMonster = true;
  borrowed.borrowedFrom = 'ai2';
  borrowed.borrowedMonsterName = 'CastleWolf';
  engine.s.attackTarget = 'ai';
  engine.s.lordPlayerTargetIdx = 0;
  engine.s.atkOwner = 'player';
  engine.s.phase = 'PLAYER_PLAY';
  engine.h.player = [borrowed];
  engine.playBorrowedMonsterCard(borrowed);
  assert.equal(engine.s.attackTarget, 'ai2');
  engine.afterAttack();
  assert.equal(engine.s.attackTarget, 'ai');
});

test('borrowed FrozenWhale white 4 in 1v2 applies AoE damage to all opponents', () => {
  const engine = new AdventureBattleEngine();
  engine.start1v2('Ryan', 'FrozenWhale', 'FrozenOceanLynx');
  const before = { whale: engine.s.ai.hp, lynx: engine.s.ai2.hp };
  const borrowed = number(4, 'BLUE');
  borrowed.isWhite = true;
  borrowed.chosenColor = 'BLUE';
  borrowed.color = 'WHITE';
  borrowed.borrowedMonster = true;
  borrowed.borrowedFrom = 'ai';
  borrowed.borrowedMonsterName = 'FrozenWhale';
  engine.h.player = [borrowed];
  engine.s.attackTarget = 'ai';
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.selectedCard = 0;
  engine.play1v2();
  assert.equal(engine.s.pendingAttack.damage, 4);
  assert.equal(engine.s.pendingAttack.aoeTargets.length, 2);
  assert.equal(engine.s.pendingAttack.aoeTargets[0], 'ai');
  assert.equal(engine.s.pendingAttack.aoeTargets[1], 'ai2');
  assert.equal(engine.s.pendingAttack.aoeDamage, 4);
  engine.pendingSettlement = {
    kind: 'PLAYER_ATTACK', damage: 4, bleed: 0, isDrain: false, afterEventId: engine.ver
  };
  engine.acknowledgeEvents(engine.ver);
  assert.equal(engine.s.ai.hp, before.whale - 4, 'whale takes regular damage');
  assert.equal(engine.s.ai2.hp, before.lynx - 4, 'lynx takes AoE damage');
});

test('borrowed FrozenWhale 4 in 1v2 applies AOE to non-main opponent', () => {
  const engine = new AdventureBattleEngine();
  engine.startAdventure1v2({
    player: 'Ryan',
    opponent1: 'FrozenWhale',
    opponent2: 'FrozenOceanLynx',
    playerPile: { deck: [], hand: [], discard: [], handLimit: 5 },
    discardTop: number(1, 'RED'),
    discardTopOwner: 'player'
  });
  const before = { whale: engine.s.ai.hp, lynx: engine.s.ai2.hp };
  const borrowed = number(4, 'BLUE');
  borrowed.isWhite = true;
  borrowed.chosenColor = 'BLUE';
  borrowed.color = 'WHITE';
  borrowed.borrowedMonster = true;
  borrowed.borrowedFrom = 'ai';
  borrowed.borrowedMonsterName = 'FrozenWhale';
  engine.h.player = [borrowed];
  engine.s.attackTarget = 'ai';
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.selectedCard = 0;
  engine.s.busy = false;
  engine.play1v2();
  assert.equal(engine.s.pendingAttack.damage, 4);
  assert.equal(engine.s.pendingAttack.aoeTargets.length, 2);
  engine.pendingSettlement = {
    kind: 'PLAYER_ATTACK', damage: 4, bleed: 0, isDrain: false, afterEventId: engine.ver
  };
  engine.acknowledgeEvents(engine.ver);
  assert.equal(engine.s.ai.hp, before.whale - 4, 'whale takes regular damage');
  assert.equal(engine.s.ai2.hp, before.lynx - 4, 'lynx takes AoE damage');
});

test('borrowed FrozenWhale 4 in 1v1 applies direct damage only', () => {
  const engine = new AdventureBattleEngine();
  engine.startAdventure({
    player: 'Ryan',
    opponent: 'FrozenWhale',
    playerPile: { deck: [], hand: [], discard: [], handLimit: 5 },
    discardTop: number(1, 'RED'),
    discardTopOwner: 'player'
  });
  const before = engine.s.ai.hp;
  const borrowed = number(4, 'BLUE');
  borrowed.isWhite = true;
  borrowed.chosenColor = 'BLUE';
  borrowed.color = 'WHITE';
  borrowed.borrowedMonster = true;
  borrowed.borrowedFrom = 'ai';
  borrowed.borrowedMonsterName = 'FrozenWhale';
  engine.h.player = [borrowed];
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.selectedCard = 0;
  engine.s.busy = false;
  engine.play();
  assert.equal(engine.s.pendingAttack.damage, 4);
  engine.pendingSettlement = {
    kind: 'PLAYER_ATTACK', damage: 4, bleed: 0, isDrain: false, afterEventId: engine.ver
  };
  engine.acknowledgeEvents(engine.ver);
  assert.equal(engine.s.ai.hp, before - 4, 'whale takes direct damage');
});

test('borrowed FrozenWhale white 4 applies hypothermia to the target, not self', () => {
  const engine = new AdventureBattleEngine();
  engine.startAdventure({
    player: 'Ryan',
    opponent: 'FrozenWhale',
    playerPile: { deck: [], hand: [], discard: [], handLimit: 5 },
    discardTop: number(1, 'RED'),
    discardTopOwner: 'player'
  });
  const borrowed = number(4, 'BLUE');
  borrowed.isWhite = true;
  borrowed.chosenColor = 'BLUE';
  borrowed.color = 'WHITE';
  borrowed.borrowedMonster = true;
  borrowed.borrowedFrom = 'ai';
  borrowed.borrowedMonsterName = 'FrozenWhale';
  engine.h.player = [borrowed];
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.selectedCard = 0;
  engine.s.busy = false;
  engine.play();
  assert.equal(engine.s.pendingAttack.hypothermiaTarget, 'ai', 'hypothermia lands on the target');
  assert.equal(engine.s.pendingAttack.hypothermiaAmount, 1);
  assert.ok(!(engine.s.player.hypothermia > 0), 'player must not gain hypothermia');
});

test('PurifyWater can clear an opponent buff', () => {
  const advEngine = new AdventureEngine();
  advEngine.s = { consumables: ['PurifyWater1'] };
  advEngine.snapshot = () => ({
    consumables: [{ name: 'PurifyWater1', displayName: '净化之水' }]
  });
  const engine = start({ hand: [number(2, 'YELLOW')] }, number(2, 'RED'));
  engine._adventureEngine = advEngine;
  engine.s.player.burn = 0;
  engine.s.ai.burn = 2;
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.busy = false;

  engine.useAdventureCombatItem(0, [{ who: 'opp', kind: 'burn' }]);
  assert.equal(engine.s.ai.burn, 1);
  assert.equal(engine.s.player.burn, 0);
  assert.equal(advEngine.s.consumables.length, 0);
});

function startChan(pileOverrides = {}, top = number(3, 'RED')) {
  const engine = new AdventureBattleEngine();
  const playerPile = Object.assign({
    deck: [number(4, 'BLUE'), number(5, 'GREEN'), number(6, 'YELLOW')],
    hand: [number(3, 'RED'), number(1, 'YELLOW')],
    discard: [],
    handLimit: 5
  }, pileOverrides);
  engine.startAdventure({
    player: 'Chan',
    opponent: 'CastleWolf',
    playerState: { hp: 40, maxHp: 80 },
    playerPile,
    discardTop: top,
    discardTopOwner: 'player'
  });
  return engine;
}

test('Chan defense 2 heals from the revealed card and keeps remaining damage finite', () => {
  const engine = startChan();
  engine.s.phase = 'PLAYER_DEFEND';
  engine.s.busy = false;
  engine.s.pendingAttack = { damage: 8, unblock: false };
  engine.s.atkCard = number(2, 'RED');
  engine.s.atkOwner = 'ai';
  engine.s.discardTop = number(2, 'RED');
  engine.h.player.push(number(2, 'RED'));
  engine.s.selectedCard = engine.h.player.length - 1;
  engine.piles.player.deck.push(number(4, 'BLUE'));
  const hp = engine.s.player.hp;

  engine.defend();

  assert.equal(engine.s.phase === 'GAME_OVER', false);
  assert.equal(engine.s.player.alive, true);
  assert.ok(engine.pendingSettlement, 'defense should defer remaining damage');
  assert.equal(Number.isFinite(engine.pendingSettlement.damage), true);
  assert.equal(engine.pendingSettlement.damage, 8);
  assert.equal(engine.s.player.hp, hp + 2);
  assert.equal(engine.h.player.some(card => card.value === 4 && card.color === 'BLUE'), true);
});

test('Chan passive draws one extra card when entering a room', () => {
  const engine = startChan({
    deck: [number(7, 'GREEN'), number(5, 'BLUE')],
    hand: [number(1, 'YELLOW'), number(2, 'RED')]
  });
  assert.equal(engine.h.player.length, 3);
  const draws = engine.events.filter(evt => evt.type === 'draw' && evt.who === 'player');
  assert.equal(draws.length, 1);
  assert.equal(draws[0].count, 1);
});

test('Chan passive and refill emit a single player draw when a new attack turn starts', () => {
  const engine = startChan({
    deck: [number(4, 'BLUE'), number(5, 'GREEN'), number(6, 'YELLOW'), number(7, 'RED')],
    hand: [number(1, 'YELLOW'), number(2, 'RED')]
  });
  const before = engine.h.player.length;
  engine.events = [];
  engine.ver = 0;
  engine.endAi();
  const draws = engine.events.filter(evt => evt.type === 'draw' && evt.who === 'player');
  assert.equal(draws.length, 1);
  assert.equal(engine.h.player.length, before + draws[0].count);
  assert.ok(draws[0].count >= 1);
});

test('FrozenOrca stage4 attack 1/2/3 applies deferred hypothermia after defense', () => {
  const engine = new AdventureBattleEngine();
  engine.startAdventure({
    player: 'Ryan',
    opponent: 'FrozenOrca',
    stage: 4,
    opponentStage: 4,
    playerState: { hp: 80, maxHp: 80 },
    playerPile: {
      deck: [number(4, 'BLUE'), number(5, 'GREEN')],
      hand: [number(1, 'YELLOW')],
      discard: [],
      handLimit: 5
    },
    discardTop: number(2, 'RED'),
    discardTopOwner: 'player'
  });
  engine.later = () => {};
  engine.h.ai = [number(2, 'RED')];
  engine.s.player.hypothermia = 0;
  engine.s.phase = 'AI_TURN';
  engine.s.busy = true;
  engine.s.aiTurnStarted = true;
  engine.s.aiHasPlayed = false;
  engine.aiTurn();
  assert.equal(engine.s.phase, 'PLAYER_DEFEND');
  assert.equal(engine.s.pendingAttack.hypothermiaTarget, 'player');
  assert.equal(engine.s.pendingAttack.hypothermiaAmount, 1);
  engine.defend(true);
  const through = engine.ver;
  engine.acknowledgeEvents(through);
  assert.equal(engine.s.player.hypothermia, 1, 'stage4 orca 1/2/3 should apply 1 hypothermia after defend settles');
});

test('Furnace discards a color card and grants matching trophy white', () => {
  const advEngine = new AdventureEngine();
  advEngine.s = { consumables: ['Furnace'], trophyWhiteCards: [] };
  advEngine.snapshot = () => ({
    consumables: [{ name: 'Furnace', displayName: '熔炉' }]
  });
  const engine = start({
    hand: [number(3, 'RED'), black(), number(0, 'WHITE', true)]
  });
  engine._adventureEngine = advEngine;
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.busy = false;
  engine.s.trophyDrops = [];

  const reject = engine.useAdventureCombatItem(0, { index: 1 });
  assert.equal(advEngine.s.consumables.length, 1, 'black card must not consume furnace');

  engine.useAdventureCombatItem(0, { index: 0 });
  assert.equal(advEngine.s.consumables.length, 0);
  assert.deepEqual(advEngine.s.trophyWhiteCards, ['ScorchTrophy']);
  assert.equal(engine.h.player.some(c => c.trophyWhite && c.trophyName === 'ScorchTrophy'), true);
  assert.equal(engine.h.player.some(c => c.color === 'RED' && c.value === 3), false);
  assert.equal(engine.h.player.some(c => c.isBlack), true);
});

test('Furnace yellow/blue/green map to sandblind/diving/lush trophies', () => {
  const cases = [
    ['YELLOW', 'SandblindTrophy'],
    ['BLUE', 'DivingTrophy'],
    ['GREEN', 'LushTrophy']
  ];
  for (const [color, trophy] of cases) {
    const advEngine = new AdventureEngine();
    advEngine.s = { consumables: ['Furnace'], trophyWhiteCards: [] };
    advEngine.snapshot = () => ({
      consumables: [{ name: 'Furnace', displayName: '熔炉' }]
    });
    const engine = start({ hand: [number(2, color)] });
    engine._adventureEngine = advEngine;
    engine.s.phase = 'PLAYER_PLAY';
    engine.s.busy = false;
    engine.s.trophyDrops = [];
    engine.useAdventureCombatItem(0, { index: 0 });
    assert.deepEqual(advEngine.s.trophyWhiteCards, [trophy], color + ' should grant ' + trophy);
    assert.equal(engine.h.player.some(c => c.trophyName === trophy), true);
  }
});


for (const opponent of ['FrozenKraken', 'CastleWolf']) {
  for (const testMode of [false, true]) {
    test('adventure hypnosis promotes after '+opponent+' attacks (testMode='+testMode+')', () => {
      const engine = new AdventureBattleEngine();
      engine.startAdventure({
        player: 'Vixraps', opponent, testMode, stage: 2,
        playerPile: { deck: [number(4)], hand: [number(2)], discard: [], handLimit: 5 }
      });
      if (opponent === 'FrozenKraken') assert.equal(engine.s.ai.maxHp, 40);
      engine.later = () => {};
      engine.applyHypnosis(engine.s.ai);
      assert.ok(engine.s.ai.hypnosis, 'application keeps hypnosis during the first defense');
      assert.ok(!engine.s.ai.sleep);
      engine.startAITurn();
      engine.turnStart('ai');
      assert.ok(engine.s.ai.hypnosis, 'own attack starts without sleeping');
      engine.s.aiTurnStarted = true;
      engine.endAi();
      assert.equal(engine.s.phase, 'PLAYER_PLAY');
      assert.equal(engine.s.pendingHypnosisPromote, null);
      assert.equal(engine.s.ai.hypnosis, false);
      assert.equal(engine.s.ai.sleep, true, 'sleep begins before the next player attack');
      assert.equal(engine.events.filter(evt => evt.type === 'buff' && evt.kind === 'sleep').length, 1);
      engine.s.ai.hp = 20;
      engine.startAITurn();
      engine.turnStart('ai');
      assert.equal(engine.s.ai.sleep, false);
      assert.equal(engine.s.ai.hp, Math.min(30, engine.s.ai.maxHp), 'wakes only at its next attack start');
    });
  }
}

test('adventure hypnosis cleansed before NPC attack ends does not become sleep', () => {
  const engine = start();
  engine.applyHypnosis(engine.s.ai);
  engine.clearDebuffs(engine.s.ai);
  engine.endAi();
  assert.ok(!engine.s.ai.hypnosis);
  assert.ok(!engine.s.ai.sleep);
});

test('adventure challenge promotes only the NPC whose attack ended', () => {
  const engine = new AdventureBattleEngine();
  engine.startAdventure1v2({
    player: 'Vixraps', opponent1: 'CastleWolf', opponent2: 'CastleFox', testMode: true,
    playerPile: { deck: [number(4)], hand: [number(2)], discard: [], handLimit: 5 }
  });
  engine.later = () => {};
  engine.applyHypnosis(engine.s.ai);
  engine.applyHypnosis(engine.s.ai2);
  engine.startAITurn();
  engine.turnStart('ai');
  engine.endAi1v2();
  assert.ok(engine.s.ai2.hypnosis, 'second NPC has not attacked yet');
  engine.startAITurn();
  engine.turnStart('ai2');
  assert.equal(engine.s.ai.sleep, true);
  assert.ok(engine.s.ai2.hypnosis);
  assert.ok(!engine.s.ai2.sleep, 'second NPC has not finished its attack');
  engine.endAi1v2();
  assert.equal(engine.s.ai2.sleep, true);
});

test('challenge heals 3 only when the first enemy falls, not the second', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({
    player: 'Leon',
    opponent1: 'CastleWolf',
    opponent2: 'CastleBear',
    stage: 1,
    playerPile: { deck: [1, 2, 3, 4, 5, 6].map(v => number(v)), hand: [number(2)], discard: [], handLimit: 5 }
  });
  engine.s.player.hp = 20;
  engine.hurt(engine.s.ai, 999);
  assert.equal(engine._checkDeath1v2(), false);
  assert.equal(engine.s.player.hp, 23);
  const handAfterFirst = engine.h.player.length;
  engine.hurt(engine.s.ai2, 999);
  assert.equal(engine._checkDeath1v2(), true);
  assert.equal(engine.s.player.hp, 23);
  assert.equal(engine.h.player.length, handAfterFirst);
});


test('lush heals player and both challenge NPCs exactly once with one lush event', () => {
  const engine = new AdventureBattleEngine();
  engine.startAdventure1v2({
    player: 'Leon', opponent1: 'ForestLadybug', opponent2: 'CastleWolf', testMode: true,
    playerPile: { deck: [number(4)], hand: [number(2)], discard: [], handLimit: 5 }
  });
  engine.later = () => {};
  for (const who of ['player', 'ai', 'ai2']) {
    const entity = engine.s[who];
    for (const stacks of [1, 2]) {
      entity.hp = entity.maxHp - 10;
      entity.lush = stacks;
      engine.events = [];
      const before = entity.hp;
      engine.turnStart(who);
      assert.equal(entity.hp, before + stacks, who + ' heals once');
      const heals = engine.events.filter(e => e.type === 'heal' && e.who === who);
      assert.equal(heals.length, 1, who + ' emits one heal');
      assert.equal(heals[0].kind, 'lush');
      assert.equal(heals[0].amount, stacks);
      assert.equal(heals[0].desc, '[茂盛]❤️' + stacks);
      assert.equal(entity.lush, stacks, 'persistent lush is not consumed');
    }
    entity.hp = entity.maxHp - 1;
    entity.lush = 2;
    engine.events = [];
    engine.turnStart(who);
    assert.equal(entity.hp, entity.maxHp);
    const heals = engine.events.filter(e => e.type === 'heal' && e.who === who);
    assert.equal(heals.length, 1);
    assert.equal(heals[0].amount, 1, 'heal reports actual HP restored');
  }
});

test('Otto white 5 with no follow-up number card keeps chosen color, animates, and deals 0', () => {
  const engine = new AdventureBattleEngine();
  engine.startAdventure({
    player: 'Otto',
    opponent: 'CastleWolf',
    playerState: { hp: 80, maxHp: 100 },
    playerPile: { deck: [number(4, 'BLUE')], hand: [number(5, 'WHITE', true)], discard: [], handLimit: 5 },
    discardTop: number(2, 'GREEN'),
    discardTopOwner: 'player'
  });
  engine.h.player = [number(5, 'WHITE', true)];
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.busy = false;
  const aiHp = engine.s.ai.hp;
  const before = engine.events.length;
  engine.s.selectedCard = 0;
  engine.play();
  assert.equal(engine.s.discardTop.chosenColor, 'GREEN');
  assert.ok(engine.events.slice(before).some(e => e.type === 'playerPlay'), 'player play animation event emitted');
  assert.equal(engine.s.ai.hp, aiHp);
});

test('Otto 3 gains crit after defense and cannot spend it on its own 5 damage hit', () => {
  const engine = new AdventureBattleEngine();
  engine.startAdventure({
    player: 'Otto', opponent: 'CastleWolf',
    playerState: { hp: 80, maxHp: 100 },
    playerPile: { deck: [number(4, 'BLUE')], hand: [number(3, 'RED')], discard: [], handLimit: 5 },
    discardTop: number(2, 'RED'), discardTopOwner: 'player'
  });
  engine.h.player = [number(3, 'RED')];
  engine.s.player.crit = 0;
  engine.later = () => {};
  engine.s.phase = 'PLAYER_PLAY'; engine.s.busy = false;
  const hp = engine.s.player.hp;
  engine.s.selectedCard = 0;
  engine.play();
  assert.equal(engine.s.player.hp, hp, 'no self damage');
  assert.equal(engine.s.pendingAttack.damage, 5);
  assert.equal(engine.s.player.crit, 0);
  assert.ok(!engine.s.pendingAttackBuffChoice, 'fresh crit is not offered before defense');
  assert.equal(engine.s.pendingAttack.unblock, false);
  engine.h.ai.length = 0;
  engine.aiDefend(engine.s.atkCard, 5);
  assert.equal(engine.s.player.crit, 1);
});

test('challenge room second kill gives no passive +3 heal', () => {
  const engine = new AdventureBattleEngine();
  engine.s = { is1v2: true, isAdventure: true, player: { name: 'Ryan', hp: 50, maxHp: 100, alive: true }, ai: { name: 'CastleWolf', alive: false }, ai2: { name: 'CastleWolf', alive: true }, eliminatedHandled: { ai: false, ai2: false } };
  engine.events = [];
  const proto = Object.getPrototypeOf(Object.getPrototypeOf(engine));
  proto._on1v2OpponentEliminated.call(engine, 'ai');
  assert.equal(engine.s.player.hp, 53);
  engine.s.ai2.alive = false;
  proto._on1v2OpponentEliminated.call(engine, 'ai2');
  assert.equal(engine.s.player.hp, 53);
});
test('a won Boss drop is distributed to the hand, collection and restored map save exactly once', t => {
  const oldLoot=context.AdventureLoot,oldSave=context.AdventureSave;
  for (const source of ['adventure/js/engine/loot.js','adventure/js/save/adventure_save.js']) {
    vm.runInContext(fs.readFileSync(path.join(gameRoot,source),'utf8'),context,{filename:source});
  }
  const runtime=context.FurryGame.CombatRuntime;
  t.after(()=>{context.AdventureLoot=oldLoot;context.AdventureSave=oldSave;runtime.resetRandomSource();});
  const map=new context.AdventureMap([[0,2]]),adv=new AdventureEngine();
  adv.start(map,'Ryan',{scene:'desert',stage:1});adv.move(0,1);
  const baseTotal=adv.s.playerPile.deck.length+adv.s.playerPile.hand.length+adv.s.playerPile.discard.length;
  adv.s.combat={enemy:'CastleChameleon',kind:'boss'};
  const engine=new AdventureBattleEngine();engine._adventureEngine=adv;
  engine.startAdventure({player:'Ryan',opponent:'CastleChameleon',scene:'desert',stage:1,
    playerState:adv.s.player,playerPile:adv.s.playerPile});
  engine.later=()=>{};runtime.setRandomSource(()=>0);
  const hand=engine.h.player.length;engine.s.ai.hp=0;engine.s.ai.alive=false;engine.check();
  assert.equal(engine.h.player.length,hand+3);
  const result=engine.finishAdventureBattle();
  adv.applyBattleResult(result);adv.applyBattleResult(result);
  assert.equal(adv.s.trophyWhiteCards.filter(name=>name==='PoisonTrophy').length,3);
  assert.equal(adv.s.playerPile.hand.filter(c=>c.trophyName==='PoisonTrophy').length,3);
  assert.equal(adv.s.playerPile.deck.length+adv.s.playerPile.hand.length+adv.s.playerPile.discard.length,baseTotal+3);
  adv.onCombatEnd('win');
  const save=context.AdventureSave.serialize(adv),restored=new AdventureEngine();
  restored.restoreFromSave(save,context.AdventureMap.fromGrid(save.mapLayout));
  assert.equal(restored.s.playerPile.hand.filter(c=>c.trophyName==='PoisonTrophy').length,3);
  assert.equal(restored.s.trophyWhiteCards.filter(name=>name==='PoisonTrophy').length,3);
});

test('GarbageRecycle opens attack mod even when confirmed damage is zero', () => {
  const engine = start({ hand: [number(4, 'BLUE')] });
  engine._adventureEngine = { s: { consumables: [{ name: 'GarbageRecycle' }] } };
  const card = number(4, 'BLUE');
  card.uid = 'garbage-zero';
  engine.gateAdventureAttackMod(card, 0, true, false);
  assert.equal(engine.s.phase, 'ATTACK_MOD_CHOICE');
  assert.equal(engine.s.pendingAttack.damage, 0);
});

test('GarbageRecycle returns the played attack card after settlement', () => {
  const engine = start();
  const card = number(2, 'YELLOW');
  card.uid = 'garbage-return';
  engine.discardBottom.push(Object.assign({}, card));
  engine.s.pendingAttack = { damage: 2, recycleAttackCard: Object.assign({}, card) };
  engine.s.atkOwner = 'player';
  const before = engine.h.player.length;
  engine.afterAttack();
  assert.equal(engine.h.player.length, before + 1);
  assert.ok(engine.h.player.some(c => c.uid === 'garbage-return'));
  assert.equal(engine.discardBottom.some(c => c.uid === 'garbage-return'), false);
});

test('GarbageRecycle restores discard top when the attack card was table top', () => {
  const previous = number(1, 'RED');
  previous.uid = 'prev-top';
  const card = number(2, 'YELLOW');
  card.uid = 'garbage-return';
  const engine = start({ discard: [Object.assign({}, previous)] }, Object.assign({}, previous));
  engine.piles.player.discard.push(Object.assign({}, card));
  engine.s.discardTop = Object.assign({}, card);
  engine.s.pendingAttack = {
    damage: 2,
    recycleAttackCard: Object.assign({}, card),
    discardTopBeforeAttack: Object.assign({}, previous)
  };
  engine.s.atkOwner = 'player';
  engine.afterAttack();
  assert.ok(engine.h.player.some(c => c.uid === 'garbage-return'));
  assert.equal(engine.s.discardTop.uid, 'prev-top');
  assert.equal(engine.piles.player.discard.length, 1);
});

test('GarbageRecycle emits attackRecycle for UI flight back to hand', () => {
  const engine = start();
  const card = number(3, 'BLUE');
  card.uid = 'garbage-flight';
  engine.s.pendingAttack = { damage: 1, recycleAttackCard: Object.assign({}, card), discardTopBeforeAttack: null };
  engine.s.atkOwner = 'player';
  engine.piles.player.discard.push(Object.assign({}, card));
  engine.s.discardTop = Object.assign({}, card);
  engine.afterAttack();
  const evt = engine.events.find(e => e.type === 'attackRecycle');
  assert.ok(evt);
  assert.equal(evt.card.uid, 'garbage-flight');
});

for (const [mode, priorOwner] of [['normal','player'],['normal','ai'],['challenge','ai2']]) {
  test('GarbageRecycle restores the exact previous top and owner after defense: ' + mode + ' / ' + priorOwner, () => {
    const engine = mode === 'normal' ? start() : new AdventureBattleEngine();
    if (mode === 'challenge') engine.startAdventure1v2({
      player:'Ryan',opponent1:'CastleWolf',opponent2:'CastleWolf',stage:1,
      playerPile:{deck:[number(4)],hand:[number(1)],discard:[],handLimit:5}
    });
    engine.later=()=>{};
    const previous=number(1,'WHITE',true);previous.uid='recycle-previous';previous.chosenColor='GREEN';
    const played=number(2,'YELLOW');played.uid='recycle-played';
    const sameFace=number(2,'YELLOW');sameFace.uid='recycle-other';
    const defense=number(3,'WHITE',true);defense.uid='recycle-defense';
    engine.setDiscardTop(previous,priorOwner);
    engine._rememberDiscardTopBeforePlayerAttack();
    engine.setDiscardTop(played,'player');
    engine.piles.player.discard.push(sameFace);
    engine.setDiscardTop(defense,'ai');
    const playerTotal=engine.piles.player.deck.length+engine.piles.player.hand.length+engine.piles.player.discard.length;
    const npcTotal=engine.piles.ai.deck.length+engine.piles.ai.discard.length+engine.piles.ai.hand.length+(engine.piles.ai2?engine.piles.ai2.hand.length:0);
    engine.s.atkOwner='player';
    engine.s.pendingAttack={damage:2};
    engine.s.pendingAttackMod={card:played,skip:true,unblock:false,delay:0};
    engine.s.phase='ATTACK_MOD_CHOICE';
    engine.events.push({id:9000,type:'desc'});
    engine.resolveAttackModChoice({recycle:true});
    engine.afterAttack();
    assert.equal(engine.h.player.at(-1).uid,'recycle-played');
    assert(engine.piles.player.discard.some(card=>card.uid==='recycle-other'));
    assert(engine.piles.ai.discard.some(card=>card.uid==='recycle-defense'));
    assert.equal(engine.s.discardTop.uid,'recycle-previous');
    assert.equal(engine.s.discardTop.chosenColor,'GREEN');
    assert.equal(engine.s.discardTopOwner,priorOwner);
    assert.equal(engine.tableTopOwner,priorOwner);
    assert.equal(engine._pile(priorOwner).discard.at(-1).uid,'recycle-previous');
    assert.equal(engine.piles.player.deck.length+engine.piles.player.hand.length+engine.piles.player.discard.length,playerTotal);
    assert.equal(engine.piles.ai.deck.length+engine.piles.ai.discard.length+engine.piles.ai.hand.length+(engine.piles.ai2?engine.piles.ai2.hand.length:0),npcTotal);
  });
}

test('GarbageRecycle restores a previous top shuffled into its owner deck without creating cards', () => {
  const previous=number(1,'BLUE');previous.uid='recycle-prior-in-deck';
  const played=number(2,'YELLOW');played.uid='recycle-shuffled-attack';
  const engine=start({discard:[previous]},previous,'player');
  engine._rememberDiscardTopBeforePlayerAttack();
  engine.setDiscardTop(played,'player');
  const index=engine.piles.player.discard.findIndex(card=>card.uid===previous.uid);
  engine.piles.player.deck.push(engine.piles.player.discard.splice(index,1)[0]);
  engine.s.atkOwner='player';
  engine.s.pendingAttack={damage:2,recycleAttackCard:played,discardTopBeforeAttack:previous,discardTopBeforeAttackOwner:'player'};
  const count=engine.piles.player.deck.length+engine.piles.player.discard.length+engine.piles.player.hand.length;
  engine.afterAttack();
  assert.equal(engine.s.discardTop.uid,previous.uid);
  assert.equal(engine.piles.player.discard.at(-1).uid,previous.uid);
  assert.equal(engine.piles.player.deck.length+engine.piles.player.discard.length+engine.piles.player.hand.length,count);
});

test('Chan 5 offers GarbageRecycle after the no-damage reorder completes', () => {
  const engine=start();
  engine.later=()=>{};
  engine._adventureEngine={s:{consumables:[{name:'GarbageRecycle'}]}};
  engine.s.atkCard=number(5,'BLUE');
  engine.startChanFive();
  const order=engine.s.chanFiveCards.map((_,index)=>index).join(',');
  engine.finishChanFive(order);
  assert.equal(engine.s.phase,'ATTACK_MOD_CHOICE');
  assert.equal(engine.s.pendingAttack.damage,0);
});

test('Chan 5 keeps the original settlement timing outside adventure mode', () => {
  const engine=new context.Engine(),delays=[];
  engine.start('Chan','Ryan');
  engine.later=(callback,delay)=>delays.push(delay);
  engine.s.atkCard=number(5,'BLUE');
  engine.startChanFive();
  engine.finishChanFive(engine.s.chanFiveCards.map((_,index)=>index).join(','));
  assert.equal(engine.s.phase,'AI_DEFEND');
  assert(delays.includes(1700));
});

test('GarbageRecycle never synthesizes a card when the physical attack card cannot be found', () => {
  const engine=start();
  const missing=number(2,'YELLOW');missing.uid='missing-attack';
  engine.s.atkOwner='player';
  engine.s.discardTop=Object.assign({},missing);
  engine.s.pendingAttack={damage:2,recycleAttackCard:missing,discardTopBeforeAttack:null};
  const before=engine.h.player.length;
  engine.afterAttack();
  assert.equal(engine.h.player.length,before);
  assert(!engine.events.some(event=>event.type==='attackRecycle'));
});

test('GarbageRecycle rejects the choice if the physical attack card is missing', () => {
  const engine=start();
  const missing=number(2,'YELLOW');missing.uid='missing-attack';
  engine.s.phase='ATTACK_MOD_CHOICE';
  engine.s.pendingAttackMod={card:missing};
  engine.s.pendingAttack={damage:2};
  assert.throws(()=>engine.resolveAttackModChoice({recycle:true}),/进攻牌已不在玩家牌库中/);
});

for (const zeroKind of ['number', 'trophy']) {
  for (const targetIndex of [0, 1]) {
    test('Blaze ' + zeroKind + ' zero damages both challenge opponents when targeting ' + targetIndex, () => {
      const engine = new AdventureBattleEngine();
      engine.later = () => {};
      const zero = zeroKind === 'trophy' ? context.AdventureDeck.trophyWhite('ZeroTrophy') : number(0, 'WHITE', true);
      engine.startAdventure1v2({
        player: 'Blaze', opponent1: 'CastleFox', opponent2: 'CastleFox', stage: 1,
        playerPile: {deck: [number(4)], hand: [zero], discard: [], handLimit: 5},
        discardTop: number(1, 'RED')
      });
      for (const key of ['ai', 'ai2']) Object.assign(engine.s[key], {hp:20,maxHp:20,alive:true,guard:0,fly:0,harden:0,diving:false,burn:0});
      engine.s.phase = 'PLAYER_PLAY'; engine.s.busy = false;
      engine.s.lordPlayerTargetIdx = targetIndex; engine.s.selectedCard = 0;
      engine.events = [];
      engine.dispatch('doPlay');
      if (engine.s.phase === 'ATTACK_MOD_CHOICE') engine.dispatch('resolveAttackModChoice', {bonus:0});
      for (let i=0; i<6 && (engine.pendingSettlement || engine.s.pendingAIDefense); i++) engine.acknowledgeEvents(engine.ver);
      assert.equal(engine.s.ai.hp,15,'opponent I receives the AOE exactly once');
      assert.equal(engine.s.ai2.hp,15,'opponent II receives the AOE exactly once');
      assert.equal(engine.s.ai.burn,2); assert.equal(engine.s.ai2.burn,2);
      assert.equal(engine.s.player.hp,65,'the caster is excluded');
    });
  }
}

test('Blaze trophy zero still hits the other challenge opponent when the target is defeated', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({
    player: 'Blaze', opponent1: 'CastleFox', opponent2: 'CastleFox', stage: 1,
    playerPile: {deck: [number(4)], hand: [context.AdventureDeck.trophyWhite('ZeroTrophy')], discard: [], handLimit: 5},
    discardTop: number(1, 'RED')
  });
  for (const key of ['ai', 'ai2']) Object.assign(engine.s[key], {hp:20,maxHp:20,alive:true,guard:0,fly:0,harden:0,diving:false,burn:0});
  engine.s.ai.hp = 3;
  engine.s.phase = 'PLAYER_PLAY'; engine.s.busy = false;
  engine.s.lordPlayerTargetIdx = 0; engine.s.selectedCard = 0;
  engine.events = [];
  engine.dispatch('doPlay');
  if (engine.s.phase === 'ATTACK_MOD_CHOICE') engine.dispatch('resolveAttackModChoice', {bonus:0});
  for (let i=0; i<6 && (engine.pendingSettlement || engine.s.pendingAIDefense); i++) engine.acknowledgeEvents(engine.ver);
  assert.equal(engine.s.ai.hp, 0);
  assert.equal(engine.s.ai2.hp, 15);
  assert.equal(engine.s.ai2.burn, 2);
});

function magazineBattle(hand = [number(2, 'RED')]) {
  const engine = start({deck:[], hand, discard:[], handLimit:5}, number(2, 'RED'));
  engine.later = () => {};
  const adv = {s:{consumables:['Magazine'], accessories:[], magazineReserve:[]},
    snapshot() { return {consumables:this.s.consumables.map(name => ({name})), accessories:[]}; },
    hasAccessory() { return false; },
    applyBattleResult(result) {
      if (Array.isArray(result.magazineReserve)) this.s.magazineReserve = JSON.parse(JSON.stringify(result.magazineReserve));
    }};
  engine._adventureEngine = adv;
  engine.s.phase = 'PLAYER_PLAY'; engine.s.busy = false;
  return engine;
}

function storeMagazine(engine, index = 0) {
  engine.dispatch('useAdventureCombatItem', {itemIndex:0});
  engine.dispatch('selectCard', {index});
  engine.dispatch('doConfirmDiscard');
}

test('Magazine costs five and stores a card outside the hand without consuming on cancel', () => {
  const def = context.AdventureRegistry.getItem('Magazine');
  assert.equal(def.price, 5);
  const engine = magazineBattle();
  engine.dispatch('useAdventureCombatItem', {itemIndex:0});
  engine.dispatch('doCancelDiscard');
  assert.equal(engine._adventureEngine.s.consumables.length, 1);
  storeMagazine(engine);
  assert.equal(engine.h.player.length, 0);
  assert.equal(engine.s.reserveCards.length, 1);
  assert.equal(engine._adventureEngine.s.consumables.length, 0);
  assert.equal(engine.state().playerHand.length, 0);
  assert.equal(engine.state().reserveCards.length, 1);
});

test('Magazine cannot fill reserve beyond three cards', () => {
  const engine = magazineBattle();
  engine._adventureEngine.s.consumables = ['Magazine', 'Magazine', 'Magazine', 'Magazine'];
  for (let i = 0; i < 3; i++) {
    engine.h.player.push(number(i + 1, 'RED'));
    engine.dispatch('useAdventureCombatItem', { itemIndex: 0 });
    engine.dispatch('selectCard', { index: engine.h.player.length - 1 });
    engine.dispatch('doConfirmDiscard');
  }
  assert.equal(engine.s.reserveCards.length, 3);
  engine.h.player.push(number(9, 'RED'));
  engine.dispatch('useAdventureCombatItem', { itemIndex: 0 });
  assert.equal(engine._adventureEngine.s.consumables.length, 1);
  assert.equal(engine.s.reserveCards.length, 3);
});

test('Magazine reserve card can be played with no normal cards in hand', () => {
  const engine = magazineBattle();
  storeMagazine(engine);
  engine.dispatch('selectReserveCard', {index:0});
  engine.dispatch('doPlay');
  assert.equal(engine.s.reserveCards.length, 0);
  assert.equal(engine.h.player.length, 0);
  assert.equal(engine.s.atkCard.value, 2);
});

test('Magazine reserve is excluded from forced discard and persists after combat', () => {
  const engine = magazineBattle();
  storeMagazine(engine);
  engine.s.pendingSerenitySixDiscard = true;
  assert.equal(engine._openSerenitySixDiscardIfPending(), false);
  assert.equal(engine.s.reserveCards.length, 1);
  const result = engine.finishAdventureBattle();
  assert.equal(result.playerPile.hand.length, 0);
  assert.equal(result.magazineReserve.length, 1);
  assert.equal(result.magazineReserve[0].value, 2);
});

test('Magazine reserve black card waits for color without entering the hand', () => {
  const engine = magazineBattle([black()]);
  storeMagazine(engine);
  engine.dispatch('selectReserveCard', {index:0});
  engine.dispatch('doPlay');
  assert.equal(engine.s.needColorChoice, true);
  assert.equal(engine.h.player.length, 0);
  assert.equal(engine.s.reserveCards.length, 1);
  engine.dispatch('chooseColor', {color:'BLUE'});
  assert.equal(engine.s.reserveCards.length, 0);
  assert.equal(engine.h.player.length, 0);
  assert.equal(engine.s.discardTop.chosenColor, 'BLUE');
});

test('Magazine reserve can be used for defense', () => {
  const engine = magazineBattle([number(1, 'RED')]);
  storeMagazine(engine);
  engine.s.phase = 'PLAYER_DEFEND';
  engine.s.pendingAttack = {damage:4, unblock:false};
  engine.s.atkOwner = 'ai'; engine.s.atkCard = number(1, 'RED');
  engine.dispatch('selectReserveCard', {index:0});
  engine.dispatch('doDefend');
  assert.equal(engine.s.reserveCards.length, 0);
  assert.equal(engine.h.player.length, 0);
  assert.equal(engine.s.defCard.value, 1);
});

test('Magazine reserve survives battle end on the adventure run without entering hand', () => {
  const engine = magazineBattle([number(9, 'RED')]);
  storeMagazine(engine);
  const adv = engine._adventureEngine;
  const snapshot = JSON.parse(JSON.stringify({s:engine.s, piles:engine.piles, h:engine.h, events:engine.events, ver:engine.ver, tableTopOwner:engine.tableTopOwner}));
  const restored = new AdventureBattleEngine();
  restored._adventureEngine = adv;
  restored.restoreSession(snapshot, adv, false);
  assert.equal(restored.s.reserveCards.length, 1);
  for (let i = 0; i < 5; i++) restored.h.player.push(number(i + 1, 'BLUE'));
  const result = restored.finishAdventureBattle();
  assert.equal(result.playerPile.hand.length, 5);
  assert.deepEqual(result.magazineReserve.map(c => c.value), [9]);
  adv.applyBattleResult(result);
  assert.deepEqual(adv.s.magazineReserve.map(c => c.value), [9]);
  assert.equal(result.playerPile.discard.some(c => c.value === 9 && c.color === 'RED'), false);
});

test('Magazine reserve card can attack the selected opponent in a challenge room', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure1v2({player:'Ryan', opponent1:'CastleWolf', opponent2:'CastleWolf', stage:1,
    playerPile:{deck:[], hand:[number(2, 'RED')], discard:[], handLimit:5},
    discardTop:number(2, 'RED'), discardTopOwner:'player'});
  engine._adventureEngine = {s:{consumables:['Magazine'], accessories:[]},
    snapshot() {return {consumables:this.s.consumables.map(name => ({name})), accessories:[]};},
    hasAccessory() {return false;}};
  engine.s.phase = 'PLAYER_PLAY'; engine.s.busy = false; engine.s.lordPlayerTargetIdx = 1;
  storeMagazine(engine);
  engine.dispatch('selectReserveCard', {index:0});
  engine.dispatch('doPlay');
  assert.equal(engine.s.reserveCards.length, 0);
  assert.equal(engine.s.attackTarget, 'ai2');
  assert.equal(engine.s.atkCard.value, 2);
});

test('DesertLizard defense zero escapes immediately with no hit or trophy rolls', () => {
  const engine = new AdventureBattleEngine(); engine.later=()=>{};
  engine.startAdventure({player:'Ryan', opponent:'DesertLizard',stage:3,
    playerPile:{deck:[],hand:[number(2,'RED')],discard:[],handLimit:5},discardTop:number(2,'RED')});
  engine.h.ai.splice(0,engine.h.ai.length,number(0,'WHITE',true));
  const hp=engine.s.ai.hp;
  engine.s.phase='PLAYER_PLAY';engine.s.busy=false;engine.s.selectedCard=0;
  engine.events=[];
  engine.dispatch('doPlay');
  if(engine.s.phase==='ATTACK_MOD_CHOICE')engine.dispatch('resolveAttackModChoice',{bonus:0});
  for(let i=0;i<6 && engine.s.phase!=='GAME_OVER';i++)engine.acknowledgeEvents(engine.ver);
  assert.equal(engine.s.opponentEscaped,'ai', JSON.stringify({phase:engine.s.phase, events:engine.events,pending:engine.s.pendingAIDefense}));
  assert.equal(engine.s.phase,'GAME_OVER');
  assert.equal(engine.s.ai.hp,hp);
  assert.equal(engine.pendingSettlement,null);
  assert.equal(engine.s.trophyRolls.length,0);
  engine.finishAdventureBattle();
  assert.equal(engine.s.trophyRolls.length,0);
});

test('a defeated desert elite rolls twice and face ten grants DrawTwo each time', t => {
  const oldLoot=context.AdventureLoot;
  vm.runInContext(fs.readFileSync(path.join(gameRoot,'adventure/js/engine/loot.js'),'utf8'),context);
  const runtime=context.FurryGame.CombatRuntime;
  t.after(()=>{runtime.resetRandomSource();context.AdventureLoot=oldLoot;});
  const engine=new AdventureBattleEngine();engine.later=()=>{};
  engine.startAdventure({player:'Ryan',opponent:'DesertAntlion',stage:3,
    playerPile:{deck:[],hand:[],discard:[],handLimit:5}});
  engine.s.ai.hp=0;engine.s.ai.alive=false;
  runtime.setRandomSource(()=>9/12);
  engine._resolveAdventureTrophyDrop('ai');
  assert.equal(engine.s.trophyRolls.length,2);
  assert.deepEqual(Array.from(engine.s.trophyDrops),['DrawTwoTrophy','DrawTwoTrophy']);
  assert.equal(engine.h.player.filter(c=>c.trophyName==='DrawTwoTrophy').length,2);
  engine._resolveAdventureTrophyDrop('ai');
  assert.equal(engine.s.trophyRolls.length,2,'drop cannot be repeated');
});

for(const challenge of [false,true])test('reserve same color after trophy can play in '+(challenge?'challenge':'normal'),()=>{
 const engine=new AdventureBattleEngine();engine.later=()=>{};
 const trophy=context.AdventureDeck.trophyWhite('BurnTrophy');
 const red=number(2,'RED');
 const config={player:'Ryan',stage:1,playerPile:{deck:[],hand:[trophy,red],discard:[],handLimit:5},discardTop:number(1,'RED')};
 if(challenge)engine.startAdventure1v2({...config,opponent1:'CastleWolf',opponent2:'CastleWolf'});else engine.startAdventure({...config,opponent:'CastleWolf'});
 engine._adventureEngine={s:{consumables:['Magazine'],accessories:[]},snapshot(){return {consumables:this.s.consumables.map(name=>({name})),accessories:[]};},hasAccessory(){return false;}};
 engine.s.phase='PLAYER_PLAY';engine.s.busy=false;engine.events=[];
 engine.dispatch('useAdventureCombatItem',{itemIndex:0});engine.dispatch('selectCard',{index:1});engine.dispatch('doConfirmDiscard');
 engine.s.selectedCard=0;engine.dispatch('doPlay');
 assert.equal(engine.s.discardTop.chosenColor,'RED');assert.equal(engine.state().legalReserve[0],true);
 engine.dispatch('selectReserveCard',{index:0});engine.dispatch('doPlay');
 assert.equal(engine.s.reserveCards.length,0);assert.equal(engine.s.atkCard.value,2);
});

test('NPC chooses white draw two before green or purple magic when all are legal', () => {
  const engine = new AdventureBattleEngine();
  engine.later = () => {};
  engine.startAdventure({
    player: 'Ryan', opponent: 'VolcanoObsidianBoar', stage: 1,
    playerPile: { deck: [], hand: [], discard: [], handLimit: 5 },
    discardTop: number(1, 'RED')
  });
  const drawTwo = context.AdventureDeck.item('WHITE', 'drawTwo', { npcCard: true });
  const green = context.AdventureDeck.makeNpcDeck().find(c => c.magicColor === 'green');
  const purple = context.AdventureDeck.makeNpcDeck().find(c => c.magicColor === 'purple');
  const seven = number(7, 'WHITE', true);
  engine.h.ai.splice(0, engine.h.ai.length, seven, green, purple, drawTwo);
  const chosen = engine.chooseAIPlay(engine.s.discardTop);
  assert.equal(chosen, drawTwo);
  assert.equal(engine.aiAttackScore(drawTwo, engine.s.discardTop), 220);
  assert.ok(engine.aiAttackScore(green, engine.s.discardTop) < engine.aiAttackScore(drawTwo, engine.s.discardTop));
});

for(const challenge of [false,true]) for(const color of ['green','purple']) {
 test(`VolcanoObsidianBoar uses ${color} magic before white 7 in ${challenge?'challenge':'normal'} combat`,()=>{
  const engine=new AdventureBattleEngine();engine.later=()=>{};
  const cfg={player:'Ryan',stage:1,playerPile:{deck:[],hand:[],discard:[],handLimit:5},discardTop:number(1,'RED')};
  if(challenge)engine.startAdventure1v2({...cfg,opponent1:'CastleFox',opponent2:'VolcanoObsidianBoar'});else engine.startAdventure({...cfg,opponent:'VolcanoObsidianBoar'});
  const key=challenge?'ai2':'ai';
  const magic=context.AdventureDeck.makeNpcDeck().find(c=>c.magicColor===color);
  const seven=number(7,'WHITE',true);
  engine.h[key].splice(0,engine.h[key].length,seven,magic);
  const chosen=challenge?engine._chooseAIPlay1v2(key,engine.s.discardTop):engine.chooseAIPlay(engine.s.discardTop);
  assert.equal(chosen,magic);
 });
}

test('reserve remains playable after an unblockable attack ends and a matching trophy is on top',()=>{
 const engine=magazineBattle([number(2,'RED')]);storeMagazine(engine);
 const top=context.AdventureDeck.trophyWhite('BurnTrophy');top.chosenColor='RED';engine.s.discardTop=top;
 engine.s.phase='PLAYER_PLAY';engine.s.busy=false;engine.s.unblockDefend=true;
 assert.equal(engine.state().legalReserve[0],true);
 engine.dispatch('selectReserveCard',{index:0});
 engine.dispatch('doPlay');
 assert.equal(engine.s.reserveCards.length,0);assert.equal(engine.s.atkCard.value,2);
});

test('reserve remains unavailable while actually facing unblockable defense',()=>{
 const engine=magazineBattle([number(2,'RED')]);storeMagazine(engine);
 engine.s.phase='PLAYER_DEFEND';engine.s.busy=false;engine.s.unblockDefend=true;
 assert.throws(()=>engine.dispatch('selectReserveCard',{index:0}),/不能选择储备牌/);
});

test('VolcanoObsidianBoar actually plays green magic before seven and continues its turn',()=>{
 const e=new AdventureBattleEngine();const timers=[];e.later=fn=>timers.push(fn);
 e.startAdventure({player:'Ryan',opponent:'VolcanoObsidianBoar',stage:1,
  playerPile:{deck:[],hand:[],discard:[],handLimit:5},discardTop:number(1,'RED')});
 const seven=number(7,'WHITE',true),magic=context.AdventureDeck.makeNpcDeck().find(c=>c.magicColor==='green');
 e.h.ai.splice(0,e.h.ai.length,seven,magic);e.s.phase='AI_TURN';e.s.aiTurnStarted=true;e.s.aiHasPlayed=false;e.events=[];
 e.aiTurn();
 assert.equal(e.s.atkCard.magicColor,'green');assert.ok(e.s.pendingAIBridge);
 e.acknowledgeEvents(e.ver);
 assert.ok(timers.length);timers.shift()();
 assert.equal(e.s.atkCard.value,7);
});

for (const incoming of [3, 7]) {
  test(`NaturalShield blocks up to five of ${incoming} damage without granting or spending guard`, () => {
    const engine = start();
    engine._adventureEngine = {
      s:{consumables:['NaturalShield'],accessories:[]},
      snapshot() { return {consumables:this.s.consumables.map(name => ({name})),accessories:[]}; },
      hasAccessory() { return false; }
    };
    engine.s.phase='PLAYER_DEFEND';engine.s.busy=false;
    engine.s.player.guard=2;engine.s.pendingAttack={damage:incoming};engine.s.pendingDefenseDamage=incoming;
    engine.events=[];
    engine.useAdventureCombatItem(0);
    assert.equal(engine.s.pendingAttack.damage,Math.max(0,incoming-5));
    assert.equal(engine.s.pendingDefenseDamage,Math.max(0,incoming-5));
    assert.equal(engine.s.player.guard,2);
    assert.equal(engine._adventureEngine.s.consumables.length,0);
    assert.ok(!engine.events.some(event=>event.type==='buff'&&event.kind==='guard'));
  });
}

for (const [challenge, value, defend, expectedLoss, trophy] of [[false, 4, false, 3], [false, 1, false, 0], [true, 4, true, 1], [false, 4, false, 3, true]]) {
  test(`${trophy ? 'GuardTrophy' : 'NaturalShield'} survives magma settlement (challenge=${challenge}, card=${value}, defense=${defend})`, () => {
    const engine = new AdventureBattleEngine();
    engine.later = () => {};
    const options = {player:'Ryan', stage:1, testMode:true, discardTop:number(2,'RED'),
      playerPile:{deck:[],hand:[trophy ? context.AdventureDeck.trophyWhite('GuardTrophy') : number(1,'RED')],discard:[],handLimit:5}};
    const owner = challenge ? 'ai2' : 'ai';
    if (challenge) engine.startAdventure1v2({...options,opponent1:'CastleWolf',opponent2:'VolcanoSalamander'});
    else engine.startAdventure({...options,opponent:'VolcanoSalamander'});
    engine._adventureEngine = {
      s:{consumables:trophy ? [] : ['NaturalShield'],accessories:[]},
      snapshot() { return {consumables:this.s.consumables.map(name=>({name})),accessories:[]}; },
      hasAccessory() { return false; }
    };
    engine._invariantBaseline = null;
    engine.h[owner].splice(0, engine.h[owner].length, number(value,'WHITE',true));
    engine.s.currentAITarget = challenge ? 1 : 0;
    engine.s.phase = challenge ? 'AI2_TURN' : 'AI_TURN';
    engine.s.aiTurnStarted = true;
    engine.s[owner].magmaVein = 1;
    if (challenge) engine.aiTurn1v2();
    else engine.aiTurn();
    assert.equal(engine.s.phase,'PLAYER_DEFEND');
    assert.equal(engine.s.pendingAttack.attackModifier,'magmaVein');

    const hp = engine.s.player.hp;
    if (trophy) {
      engine.dispatch('selectCard',{index:0});
      engine.dispatch('doDefend');
    } else engine.dispatch('useAdventureCombatItem',{itemIndex:0});
    if (defend) engine.dispatch('selectCard',{index:0});
    engine.dispatch(defend ? 'doDefend' : 'doSkipDefend');
    engine.acknowledgeEvents(engine.ver);
    assert.equal(hp - engine.s.player.hp,expectedLoss);
  });
}

test('Saiki blue 1 with PurifyCrystal settles a skipped defense against the second volcano opponent', () => {
  const engine = new AdventureBattleEngine();engine.later=()=>{};
  engine.startAdventure1v2({player:'Saiki',opponent1:'VolcanoAshWolf',opponent2:'VolcanoSalamander',stage:1,
    testMode:true,discardTop:number(1,'BLUE'),playerPile:{deck:[],hand:[number(1,'BLUE'),number(6,'GREEN')],discard:[],handLimit:5}});
  engine._adventureEngine={s:{consumables:[],accessories:['EnergyShield','PurifyCrystal']},hasAccessory:name=>['EnergyShield','PurifyCrystal'].includes(name),accessoryCount:name=>['EnergyShield','PurifyCrystal'].includes(name)?1:0};
  engine.s.phase='PLAYER_PLAY';engine.s.busy=false;engine.s.lordPlayerTargetIdx=1;engine.s.player.hp=19;engine.s.player.burn=3;engine.s.player.scorch=true;
  engine.s.ai2.hp=3;engine.s.ai2.burn=3;engine.h.ai2.length=0;engine.events=[];engine._invariantBaseline=null;
  engine.dispatch('selectCard',{index:0});engine.dispatch('doPlay');
  if(engine.s.phase==='ATTACK_MOD_CHOICE')engine.dispatch('resolveAttackModChoice',{bonus:0});
  assert.equal(engine.s.phase,'PURIFY_CRYSTAL_CHOICE');
  for(let i=0;i<8&&engine.events.length;i++)engine.acknowledgeEvents(engine.ver);
  assert.equal(engine.s.phase,'PURIFY_CRYSTAL_CHOICE');
  assert.equal(engine.pendingSettlement,null);
  engine.dispatch('choosePurifyCrystal',{choice:{who:'self',kind:'burn'}});
  for(let i=0;i<8&&engine.events.length;i++)engine.acknowledgeEvents(engine.ver);
  assert.equal(engine.s.pendingPurifyCrystal,null);
  assert.equal(engine.s.pendingDialog,null);
  assert.equal(engine.pendingSettlement,null);
  assert.notEqual(engine.s.phase,'AI_DEFEND');
  assert.equal(engine.s.ai2.hp,1);
});

for (const mode of ['classic', '1v2', 'lord', 'adventure', 'challenge', 'reserve']) {
  for (const phase of ['PLAYER_PLAY', 'PLAYER_DEFEND']) {
    test(`cancel black color preserves card and combat state: ${mode} ${phase}`, () => {
      let engine;
      const card = black();
      if (mode === 'reserve') {
        engine = magazineBattle([card]);
        storeMagazine(engine);
      } else if (mode === 'adventure') {
        engine = start({hand:[card]});
      } else if (mode === 'challenge') {
        engine = bindChallenge();
        engine.h.player = [card];
      } else {
        engine = new context.Engine();
        engine.later = () => {};
        if (mode === 'classic') engine.start('Ryan', 'Leon');
        else if (mode === 'lord') engine.startLord('Ryan', 'Leon', 'Chan');
        else engine.start1v2('Ryan', 'Leon', 'Chan');
        engine.h.player = [card];
      }
      engine.later = () => {};
      engine.s.phase = phase;
      engine.s.busy = false;
      engine.s.atkOwner = phase === 'PLAYER_DEFEND' ? 'ai' : null;
      engine.s.atkCard = phase === 'PLAYER_DEFEND' ? number(1, 'RED') : null;
      engine.s.pendingAttack = phase === 'PLAYER_DEFEND' ? {damage:4, unblock:false} : null;
      engine.s.discardTop = number(1, 'RED');
      engine.dispatch(mode === 'reserve' ? 'selectReserveCard' : 'selectCard', {index:0});
      engine.dispatch(phase === 'PLAYER_DEFEND' ? 'doDefend' : 'doPlay');
      assert.equal(engine.s.needColorChoice, true);
      const preserved = () => JSON.stringify({h:engine.h, piles:engine.piles, reserve:engine.s.reserveCards,
        player:engine.s.player, ai:engine.s.ai, top:engine.s.discardTop,
        attack:engine.s.pendingAttack, atkCard:engine.s.atkCard, defCard:engine.s.defCard,
        played:engine.s.hasPlayedThisTurn, events:engine.events});
      const before = preserved();
      engine.dispatch('cancelColorChoice');
      assert.equal(engine.s.needColorChoice, false);
      assert.equal(engine.s.pendingDialog, null);
      assert.equal(engine.s.pendingBlackPlay, null);
      assert.equal(engine.s.pendingReserveColor, false);
      assert.equal(engine.s.selectedCard, -1);
      assert.equal(engine.s.selectedReserveIndex, null);
      assert.equal(engine.s.phase, phase);
      assert.equal(preserved(), before, 'cancel must not move cards, apply effects or emit play events');
      assert.throws(() => engine.dispatch('cancelColorChoice'), /当前没有可取消/);
      engine.dispatch(mode === 'reserve' ? 'selectReserveCard' : 'selectCard', {index:0});
      engine.dispatch(phase === 'PLAYER_DEFEND' ? 'doDefend' : 'doPlay');
      engine.dispatch('chooseColor', {color:'GREEN'});
      assert.equal(engine.s.needColorChoice, false);
      assert.equal(engine.s.discardTop.chosenColor, 'GREEN');
    });
  }
}

test('foresee keeps the adventure table top and puts chosen cards at the bottom', () => {
  const Card = context.FurryGame.Card;
  const seen = [0, 1, 2, 3, 4].map(v => Card.number('GREEN', v));
  const foresee = Card.item('RED', 'foresee');
  const engine = start({deck: seen.slice(), hand: [foresee], discard: []}, number(1, 'RED'));
  engine.later = () => {};
  engine.s.phase = 'PLAYER_PLAY';
  engine.s.selectedCard = 0;
  engine.dispatch('doPlay');
  assert.equal(engine.s.pendingDialog, 'foresee');
  const playedEvents = engine.state().events;
  assert.ok(playedEvents.some(event => event.type === 'itemEffect' && event.effect === 'foresee'));
  engine.dispatch('clearEvents', { throughId: playedEvents.at(-1).id });
  assert.equal(engine.state().events.length, 0, 'polling while choosing must not replay the card flight');
  assert.equal(engine.s.pendingDialog, 'foresee');
  assert.throws(() => engine.dispatch('doEndTurn'), /请先完成预知选择/);
  const displayed = engine.s.discardTop.uid;
  engine.dispatch('resolveForesee', { indices: [0, 2] });
  assert.equal(engine.piles.player.discard.at(-1).uid, displayed);
  assert.deepEqual(Array.from(engine.piles.player.deck, c => c.uid), [seen[0].uid, seen[1].uid, seen[3].uid]);
  assert.deepEqual(Array.from(engine.piles.player.discard.slice(0, 2), c => c.uid), [seen[2].uid, seen[4].uid]);
  assert.equal(engine.s.phase, 'PLAYER_PLAY');
});

test('foresee bridges a challenge defense and preserves the NPC deck', () => {
  const Card = context.FurryGame.Card;
  const engine = bindChallenge();
  const card = Card.item('RED', 'foresee');
  engine.piles.player.deck.splice(0, engine.piles.player.deck.length, Card.number('GREEN', 2), Card.number('BLUE', 3));
  engine.h.player.splice(0, engine.h.player.length, card, Card.number('RED', 1));
  engine.s.phase = 'PLAYER_DEFEND';
  engine.s.pendingAttack = { damage: 3 };
  engine.s.atkCard = Card.number('RED', 3);
  engine.s.discardTop = engine.s.atkCard;
  engine.s.selectedCard = 0;
  const npcCount = engine.piles.ai.deck.length;
  engine.dispatch('doDefend');
  assert.equal(engine.s.pendingDialog, 'foresee');
  engine.dispatch('resolveForesee', { indices: [1] });
  assert.equal(engine.s.phase, 'PLAYER_DEFEND');
  assert.equal(engine.piles.ai.deck.length, npcCount);
  assert.equal(engine.piles.player.deck.length, 1);
});
