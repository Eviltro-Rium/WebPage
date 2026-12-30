/**
 * Adventure map-scene consumable effects (outside live battle UI).
 * Combat-only items stay in combat_effects.js / AdventureBattleEngine.
 */
(function () {
  const handlers = Object.create(null);

  function register(combatUse, handler) {
    if (!combatUse || typeof handler !== 'function') return;
    handlers[combatUse] = handler;
  }

  function apply(engine, def, ctx) {
    const id = def && (def.combatUse || def.mapUse);
    const handler = id ? handlers[id] : null;
    if (!handler) return { ok: false, message: '该道具暂无可用效果' };
    const hpBefore = engine.s.player.hp;
    const result = handler(engine, def, ctx || {});
    if (result && result.ok && typeof engine.queueMapRecovery === 'function') {
      engine.queueMapRecovery({ heal: engine.s.player.hp - hpBefore, hpBefore,
        drawn: result.drawn || 0, label: def.displayName });
    }
    return result;
  }

  register('crystalBall', (eng, def, ctx) => {
    const pile = eng.s.playerPile;
    if (!pile) return { ok: false, message: '牌库尚未初始化' };
    // One-shot peek: first open stashes cards and consumes the item (via consumeNow).
    let order = Array.isArray(ctx.reorderOrder) ? ctx.reorderOrder.map(Number) : null;
    if (ctx.cancel && eng.s.pendingCrystalBall) {
      order = eng.s.pendingCrystalBall.cards.map((_, i) => i);
    }
    if (!order) {
      if (eng.s.pendingCrystalBall && eng.s.pendingCrystalBall.cards) {
        return {
          ok: false, needsChoice: true, pending: true,
          crystalBallCards: eng.s.pendingCrystalBall.cards,
          message: '请选择水晶球查看的牌的顺序'
        };
      }
      const count = Math.min(3, pile.deck.length);
      if (!count) return { ok: false, message: '牌库为空' };
      const cards = pile.deck.slice(pile.deck.length - count).reverse();
      eng.s.pendingCrystalBall = { cards: JSON.parse(JSON.stringify(cards)) };
      return {
        ok: false, needsChoice: true, pending: true, consumeNow: true,
        crystalBallCards: cards,
        message: '请选择水晶球查看的牌的顺序'
      };
    }
    const cards = (eng.s.pendingCrystalBall && eng.s.pendingCrystalBall.cards)
      ? eng.s.pendingCrystalBall.cards
      : pile.deck.slice(pile.deck.length - Math.min(3, pile.deck.length)).reverse();
    const count = cards.length;
    if (order.length !== count || new Set(order).size !== count || order.some(i => i < 0 || i >= count)) {
      return { ok: false, message: '水晶球顺序无效' };
    }
    pile.deck.splice(pile.deck.length - count, count);
    const arranged = order.map(i => cards[i]);
    for (let i = arranged.length - 1; i >= 0; i--) pile.deck.push(arranged[i]);
    eng.s.pendingCrystalBall = null;
    const drawn = pile.draw(1);
    return {
      ok: true,
      drawn: drawn.length,
      message: drawn.length
        ? '已调整牌库顶' + count + '张牌的顺序，并抽取1张牌'
        : '已调整牌库顶' + count + '张牌的顺序（牌库已空，未能抽牌）'
    };
  });

  register('heal', (eng, def, ctx) => {
    const player = ctx.player || eng.s.player;
    const amount = def.healAmount || 5;
    const before = player.hp;
    player.hp = Math.min(player.maxHp, player.hp + amount);
    return { ok: true, message: '恢复' + (player.hp - before) + '点生命' };
  });

  register('purify', (eng, def, ctx) => {
    const player = ctx.player || eng.s.player;
    const count = def.purifyCount || 1;
    if (!eng._hasPurifyableDebuff(player)) {
      return { ok: false, message: '当前没有可净化的负面状态' };
    }
    const choices = ctx.purifyChoices;
    if (!choices || !choices.length) {
      return { ok: false, needsPurifyChoice: true, purifyCount: count, message: '请选择要净化的负面状态' };
    }
    const removed = eng._applyPurifyChoices(player, choices.slice(0, count));
    if (!removed) return { ok: false, message: '无效的选择' };
    return { ok: true, message: '净化' + removed + '个负面状态' };
  });

  function combatOnly(eng, def, ctx) {
    const combat = ctx.combat || eng.s.combat;
    const enemy = combat && combat.enemy ? combat.enemy : null;
    if (!ctx.inCombat || !enemy) {
      return { ok: false, message: def.displayName + '只能在对战中使用' };
    }
    return { ok: false, message: '请在对战界面使用' + def.displayName };
  }

  ['burn', 'bleed', 'freeze', 'vampire', 'buffTransfer', 'attackMod', 'dodge', 'bind',
    'naturalShield', 'laserEye', 'chameleonPaint', 'chaosOrb'].forEach(id => register(id, combatOnly));

  register('cardMaster', (eng, def, ctx) => {
    const choice = ctx.cardMasterChoice;
    if (choice !== 'draw2' && choice !== 'mulligan') {
      return { ok: false, needsChoice: true, message: '请选择效果' };
    }
    const pile = eng.s.playerPile;
    if (!pile) return { ok: false, message: '牌库尚未初始化' };
    if (choice === 'draw2') {
      const drawn = pile.draw(2);
      return { ok: true, drawn: drawn.length, message: '抽取' + drawn.length + '张牌' };
    }
    const n = pile.hand.length;
    while (pile.hand.length) {
      const card = pile.hand.pop();
      pile.discardCard(card);
    }
    const redrawn = pile.draw(n);
    return { ok: true, drawn: redrawn.length, message: '弃掉' + n + '张并重抽' + redrawn.length + '张' };
  });

  register('obsidian', (eng, def, ctx) => {
    const index = Number(ctx.discardIndex);
    const hand = eng.s.playerPile && eng.s.playerPile.hand;
    const card = Number.isInteger(index) && hand && hand[index];
    if (!window.AdventureDeck.upgradeTrophy(card)) return { ok: false, message: '请选择手牌中的战利白卡' };
    return { ok: true, upgradedIndex: index, message: '战利白卡已升级为黑卡，效果不变，打出时可指定颜色' };
  });

  register('discardTalisman', (eng, def, ctx) => {
    const pile = eng.s.playerPile;
    if (!pile) return { ok: false, message: '牌库尚未初始化' };
    if (!pile.hand.length) return { ok: false, message: '手牌为空，无法使用弃牌符' };
    const raw = ctx.discardIndex != null ? ctx.discardIndex
      : (ctx.choice && ctx.choice.index != null ? ctx.choice.index : null);
    const index = Number(raw);
    if (!Number.isInteger(index) || index < 0 || index >= pile.hand.length) {
      return { ok: false, needsChoice: true, message: '请选择要弃掉的1张手牌' };
    }
    const card = pile.hand.splice(index, 1)[0];
    if (typeof pile.discardCard === 'function') pile.discardCard(card);
    else pile.discard.push(card);
    const drawAmt = Math.max(1, Number(def.discardThenDraw) || 2);
    const drawn = pile.draw(drawAmt);
    return { ok: true, drawn: drawn.length, message: '弃掉1张，抽取' + drawn.length + '张牌' };
  });

  function furnaceTrophyForCard(def, card) {
    if (!card || !card.isNumberCard || card.isItemCard || card.isBlack || card.isWhite) return null;
    const map = (def && def.furnaceByColor) || {
      RED: 'ScorchTrophy', YELLOW: 'SandblindTrophy', BLUE: 'DivingTrophy', GREEN: 'LushTrophy'
    };
    return map[card.color] || null;
  }

  register('furnace', (eng, def, ctx) => {
    const pile = eng.s.playerPile;
    if (!pile) return { ok: false, message: '牌库尚未初始化' };
    const eligible = pile.hand.filter(c => !!furnaceTrophyForCard(def, c));
    if (!eligible.length) {
      return { ok: false, message: '没有可熔炼的普通颜色手牌' };
    }
    const raw = ctx.discardIndex != null ? ctx.discardIndex
      : (ctx.choice && ctx.choice.index != null ? ctx.choice.index : null);
    if (raw == null || raw === '') {
      return { ok: false, needsChoice: true, message: '请选择要弃掉的1张普通颜色手牌' };
    }
    const index = Number(raw);
    if (!Number.isInteger(index) || index < 0 || index >= pile.hand.length) {
      return { ok: false, needsChoice: true, message: '请选择要弃掉的1张普通颜色手牌' };
    }
    const card = pile.hand[index];
    const trophyName = furnaceTrophyForCard(def, card);
    if (!trophyName) {
      return { ok: false, message: '只能弃掉红/黄/蓝/绿普通颜色牌' };
    }
    pile.hand.splice(index, 1);
    if (typeof pile.discardCard === 'function') pile.discardCard(card);
    else pile.discard.push(card);
    eng.addItem(trophyName);
    const trophyDef = window.AdventureRegistry && window.AdventureRegistry.getItem(trophyName);
    return {
      ok: true,
      message: '弃掉1张，获得' + ((trophyDef && trophyDef.displayName) || trophyName)
    };
  });

  register('masterKey', eng => {
    const room = eng.currentRoom();
    if (eng.s.phase !== window.AdventurePhase.MAP || !room || room.doorUnlocked ||
        ![window.RoomType.ITEM, window.RoomType.BLACKSMITH].includes(room.type)) {
      return { ok: false, message: '请先选中未开门的奖励房或铁匠铺' };
    }
    room.doorUnlocked = true;
    return { ok: true, message: '已免费开门' };
  });

  register('treasureMap', eng => {
    const rooms = eng.s.map.grid.flat().filter(room => room.type === window.RoomType.ITEM && room.rewardClaimed);
    if (!rooms.length) return { ok: false, message: '本层没有已领取的奖励房' };
    for (const room of rooms) {
      room.rewardClaimed = false;
      room.cleared = false;
      room.stashedLoot = null;
    }
    return { ok: true, message: '已重置奖励房' };
  });

  register('portal', (eng, def, ctx) => {
    if (eng.s.phase !== window.AdventurePhase.MAP || eng.s.stage >= 4) return { ok: false, message: '只能在前3层地图使用' };
    if (!ctx.nextMap) return { pending: true, message: '等待下一层地图' };
    eng.continueTo(ctx.nextMap, ctx.stageOptions);
    return { ok: true, message: '进入下一层' };
  });

  register('refreshCoupon', (eng, def, ctx) => {
    const methods = { shop: 'refreshShopSlot', forge: 'refreshBlacksmithSlot', trophy: 'refreshBlacksmithTrophy' };
    if (!Object.hasOwn(methods, ctx.slotType) || !Number.isInteger(ctx.slot)) {
      return { pending: true, message: '请在商店或铁匠铺点击「用券」' };
    }
    const result = eng[methods[ctx.slotType]](ctx.slot, def);
    if (result.ok) result.message = '已免费刷新';
    return result;
  });

  register('foldingLadder', (eng, def, { r, c }) => {
    const s = eng.s;
    if (s.phase !== window.AdventurePhase.MAP || s.activeCombat) return { ok: false, message: '请回到地图使用' };
    if (!Number.isInteger(r) || !Number.isInteger(c)) return { pending: true, message: '点击未探索的房间使用折叠梯，再点道具取消' };
    const room = s.map.get(r, c);
    if (!room?.isEnterable() || room.visited || room.cleared || room.ladderEntry || room.type === window.RoomType.START) {
      return { ok: false, message: '请选择未探索的房间' };
    }
    const previous = s.pos;
    s.pos = { r, c };
    room.ladderEntry = true;
    const result = eng.enterCurrent() || { ok: true };
    if (result.ok === false) {
      room.ladderEntry = false;
      if (result.needBeastChoice) s.pendingBeastPayment.context.ladder = { previous, r, c };
      else s.pos = previous;
    }
    return result;
  });

  window.AdventureMapEffects = Object.freeze({ register, apply, handlers });
})();
