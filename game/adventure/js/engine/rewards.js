/* Adventure reward / beast-token settlement — mixed into AdventureEngine.prototype */
(function () {
  if (typeof AdventureEngine === 'undefined') return;
  const Phase = window.AdventurePhase || {};
  const C = window.AdventureEngineConstants || {};
  const SHOP_SLOT_COUNT = C.SHOP_SLOT_COUNT || 6;
  const SHOP_REFRESH_COST = C.SHOP_REFRESH_COST || 2;
  const SHOP_ACCESSORY_PRICE = C.SHOP_ACCESSORY_PRICE || 15;
  const CONSUMABLE_SLOT_COUNT = C.CONSUMABLE_SLOT_COUNT || 6;
  const TROPHY_BACKPACK_MAX = C.TROPHY_BACKPACK_MAX || 15;
  const random = () => window.FurryGame && window.FurryGame.CombatRuntime
    ? window.FurryGame.CombatRuntime.random() : Math.random();
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  Object.assign(AdventureEngine.prototype, {

    _prepareCombatSettlement(room) {
      if (room.type === window.RoomType.CHALLENGE) {
        return this._beginChallengeBonusReward(room);
      }
      if (room.type === window.RoomType.BOSS) {
        return this._beginBossReward(room);
      }
      const basic = this._rollBasicCombatReward();
      this.s.pendingCombatReward = {
        stage: 'basic',
        roomType: room.type,
        basic,
        applied: false
      };
      this.s.phase = Phase.COMBAT_SETTLE;
      this._log('基础奖励：' + this._basicLootText(basic));
      this.emit('basicReward', '战斗基础奖励', { basic });
    },
    _rollBasicCombatReward() {
      // 流浪商人×1，5–10金币各×1，道具×1权重3，道具×2权重2 → 合计 12
      const total = 12;
      let r = random() * total;
      if (r < 1) {
        const acc = this._rollAccessoryDrop();
        return acc ? { kind: 'merchant', accessory: acc, sold: false } : { kind: 'none' };
      }
      r -= 1;
      for (let gold = 5; gold <= 10; gold++) {
        if (r < 1) return { kind: 'gold', gold };
        r -= 1;
      }
      if (r < 3) {
        const item = this._rollItemDrop();
        return item ? { kind: 'item', item } : { kind: 'none' };
      }
      r -= 3;
      const a = this._rollItemDrop();
      const b = this._rollItemDrop();
      const items = [];
      if (a) items.push(a);
      if (b) items.push(b);
      return { kind: 'items', items };
    },
    _merchantPrice() {
      return this._applyShopDiscount(SHOP_ACCESSORY_PRICE);
    },
    /** 流浪商人：基础奖励阶段购买待售配饰（价=商店配饰价，优惠券减半） */
    buyMerchantAccessory(steal = false) {
      const pending = this.s && this.s.pendingCombatReward;
      const room = this.currentRoom();
      let offer = null;
      let fromStash = false;
      if (this.s && this.s.phase === Phase.COMBAT_SETTLE && pending && pending.stage === 'basic' && !pending.applied) {
        offer = pending.basic;
      } else if (this.s && this.s.phase === Phase.REWARD && room && room.stashedLoot && room.stashedLoot.kind === 'merchant') {
        offer = room.stashedLoot; // 回房：商人留在 rooms[].stashedLoot
        fromStash = true;
      }
      if (!offer || offer.kind !== 'merchant') return { ok: false, message: '当前没有流浪商人' };
      if (offer.sold) return { ok: false, reason: 'sold', message: '已购买' };
      const itemName = offer.accessory;
      const price = steal ? 0 : this._merchantPrice();
      const check = this._canAddItem(itemName);
      if (!check.ok) {
        this.emit('buyFail', check.message, { itemName, reason: check.reason, source: 'merchant' });
        return { ok: false, reason: check.reason, message: check.message };
      }
      if (steal) {
        const attempt = this._attemptTheft('merchant');
        if (!attempt.ok) return attempt;
      }
      if (!this.s.currency.spendGold(price)) {
        this.emit('buyFail', '金币不足', { itemName, price, gold: this.s.currency.gold, source: 'merchant' });
        return { ok: false, reason: 'gold', message: '金币不足（需要' + price + '）' };
      }
      if (!this.addItem(itemName)) {
        this.s.currency.addGold(price);
        return { ok: false, message: '无法获得配饰' };
      }
      offer.sold = true;
      if (fromStash) {
        this._clearStashedLoot(room);
        room.visited = true;
        this.s.phase = Phase.MAP;
      }
      const def = window.AdventureRegistry.getItem(itemName);
      this._log('流浪商人：购买配饰 ' + (def ? def.displayName : itemName) + '，花费 ' + price + ' 金币');
      this.emit('buy', '购买成功', { itemName, kind: 'accessory', price, source: 'merchant', gold: this.s.currency.gold });
      return { ok: true, price };
    },
    _beginBossReward(room) {
      // Boss loot is already rolled three times in the battle engine and added to the hand.
      room.stashedLoot = null;
      room.rewardClaimed = true;
      this._log('Boss 战利品骰已结算');
      return this._finishBossRewardSettlement(room);
    },
    _finishBossRewardSettlement(room) {
      this.s.pendingRoomReward = null;
      this.s.pendingCombatReward = {
        stage: 'boss-exit',
        roomType: window.RoomType.BOSS,
        trophyRolls: clone(this.s.lastTrophyRolls) || [],
        applied: true
      };
      return this._finishReward('boss-exit');
    },
    _basicLootText(loot) {
      if (!loot || loot.kind === 'none') return '无奖励';
      if (loot.kind === 'gold') return loot.gold + ' 金币';
      if (loot.kind === 'items') {
        const list = Array.isArray(loot.items) ? loot.items : [];
        if (!list.length) return '道具：无';
        const names = list.map(n => {
          const def = window.AdventureRegistry.getItem(n);
          return def ? def.displayName : n;
        });
        return '道具：' + names.join('、');
      }
      if (loot.kind === 'item') {
        const def = window.AdventureRegistry.getItem(loot.item);
        return '道具：' + (def ? def.displayName : loot.item);
      }
      if (loot.kind === 'accessory') {
        const name = loot.accessory || loot.item;
        const def = window.AdventureRegistry.getItem(name);
        return '配饰：' + (def ? def.displayName : name);
      }
      if (loot.kind === 'merchant') {
        const def = window.AdventureRegistry.getItem(loot.accessory);
        return '流浪商人：' + (def ? def.displayName : loot.accessory) + '（' + this._merchantPrice() + ' 金币）' + (loot.sold ? '·已购' : '');
      }
      if (loot.kind === 'beast') {
        return '兽元：' + (window.AdventureCurrency.BEAST_LABEL[loot.beastType] || loot.beastType) + ' ×1';
      }
      return '无奖励';
    },
    _applyBasicLoot(loot, opts = {}) {
      if (!loot || loot.kind === 'none') return { ok: true, empty: true };
      if (loot.kind === 'merchant') return { ok: true, empty: true }; // 购买走 buyMerchantAccessory；领取=离开商人
      if (loot.kind === 'gold') {
        this.s.currency.addGold(loot.gold);
        return { ok: true };
      }
      if (loot.kind === 'items' || loot.kind === 'item') {
        const list = loot.kind === 'item' ? [loot.item] : (Array.isArray(loot.items) ? loot.items : []);
        if (!list.length) return { ok: true, empty: true };
        const remaining = [];
        const granted = [];
        let blocked = null;
        // 先校验整份奖励，避免重试时重复发放已经入包的道具。
        const checks = list.map(name => this._canAddItem(name, { allowConsumableOverflow: true }));
        if (!opts.keepBlockedInRoom) {
          const failure = checks.find(check => !check.ok);
          if (failure) return failure;
        }
        for (let i = 0; i < list.length; i++) {
          const check = checks[i];
          if (!check.ok) {
            remaining.push(list[i]);
            if (!blocked) blocked = check;
          } else if (this.addItem(list[i], { allowConsumableOverflow: true })) {
            granted.push(list[i]);
          } else {
            remaining.push(list[i]);
            if (!blocked) blocked = this._canAddItem(list[i], { allowConsumableOverflow: true });
          }
        }
        if (!granted.length && blocked) return { ok: false, reason: blocked.reason, message: blocked.message };
        return {
          ok: true,
          itemOverflow: Math.max(0, this.s.consumables.length - CONSUMABLE_SLOT_COUNT),
          remaining: remaining.length ? { kind: 'items', items: remaining } : null,
          granted: { kind: 'items', items: granted },
          message: remaining.length ? blocked.message + '；未领取的道具已留在房间' : null
        };
      }
      if (loot.kind === 'accessory') {
        const name = loot.accessory || loot.item;
        if (!name) return { ok: true, empty: true };
        const check = this._canAddItem(name);
        if (!check.ok) return { ok: false, reason: check.reason, message: check.message };
        if (!this.addItem(name)) return { ok: false, reason: 'full' };
        return { ok: true };
      }
      if (loot.kind === 'beast') {
        const map = {};
        map[loot.beastType] = 1;
        this.s.currency.addTokens(map);
        return { ok: true, beastAdded: true };
      }
      return { ok: true, empty: true };
    },
    _stashBasicLoot(room, loot) {
      if (!room) return;
      if (!loot || loot.kind === 'none' || (loot.kind === 'merchant' && loot.sold)) {
        room.stashedLoot = null;
        room.rewardClaimed = true;
        return;
      }
      room.stashedLoot = this._cloneLoot(loot);
      room.rewardClaimed = false;
    },
    _clearStashedLoot(room) {
      if (!room) return;
      room.stashedLoot = null;
      room.rewardClaimed = true;
    },
    _beginItemDiscard(returnTo) {
      const overflow = Math.max(0, this.s.consumables.length - CONSUMABLE_SLOT_COUNT);
      if (!overflow) return false;
      this.s.pendingItemDiscard = overflow;
      this.s.itemDiscardReturn = returnTo || 'map';
      this.s.phase = Phase.ITEM_DISCARD;
      this._log('道具超过上限(' + CONSUMABLE_SLOT_COUNT + ')，需舍弃' + overflow + '个');
      this.emit('itemOverflow', '道具超上限，需舍弃' + overflow + '个', {
        overflow,
        total: this.s.consumables.length,
        max: CONSUMABLE_SLOT_COUNT,
        returnTo: this.s.itemDiscardReturn
      });
      return true;
    },
    _resumeAfterItemDiscard() {
      const returnTo = this.s.itemDiscardReturn;
      this.s.pendingItemDiscard = 0;
      this.s.itemDiscardReturn = null;
      this.s.phase = Phase.MAP;
      return this._finishReward(returnTo);
    },
    _beginTrophyDiscard(returnTo) {
      const count = (this.s.trophyWhiteCards || []).length;
      const overflow = Math.max(0, count - TROPHY_BACKPACK_MAX);
      if (!overflow) return false;
      if (this.s.phase === Phase.ITEM_DISCARD) {
        this.s.pendingTrophyDiscard = overflow;
        if (!this.s.trophyDiscardReturn) this.s.trophyDiscardReturn = returnTo || 'map';
        return false;
      }
      this.s.pendingTrophyDiscard = overflow;
      this.s.trophyDiscardReturn = returnTo || 'map';
      this.s.phase = Phase.TROPHY_DISCARD;
      this._log('战利卡超过上限(' + TROPHY_BACKPACK_MAX + ')，需丢弃' + overflow + '张');
      this.emit('trophyOverflow', '战利卡超上限，需丢弃' + overflow + '张', {
        overflow,
        total: count,
        max: TROPHY_BACKPACK_MAX,
        returnTo: this.s.trophyDiscardReturn
      });
      return true;
    },
    _resumeAfterTrophyDiscard() {
      const returnTo = this.s.trophyDiscardReturn;
      this.s.pendingTrophyDiscard = 0;
      this.s.trophyDiscardReturn = null;
      return this._finishReward(returnTo);
    },

    // 道具、战利卡、兽元按顺序处理超限。Boss 保留离场选项，其他房间直接回地图。
    _finishReward(returnTo = 'map') {
      if (this._beginItemDiscard(returnTo) || this._beginTrophyDiscard(returnTo)) return true;
      const bossExit = returnTo === 'boss-exit';
      if (!bossExit) this.s.pendingCombatReward = null;
      this.s.beastDiscardReturnPhase = bossExit ? Phase.COMBAT_SETTLE : Phase.MAP;
      this._checkBeastOverflow();
      return true;
    },
    claimRoomReward() {
      if (!this.s || this.s.phase !== Phase.REWARD) return false;
      const room = this.currentRoom();
      if (!room || room.type !== window.RoomType.ITEM) return false;
      const loot = this.s.pendingRoomReward || room.stashedLoot;
      if (!loot) return false;
      this._lastRewardNotice = null;
      const result = this._applyBasicLoot(loot, { keepBlockedInRoom: true });
      if (!result.ok) {
        this._lastRewardError = { reason: result.reason || 'full', message: result.message || '道具槽已满，无法领取该奖励' };
        this._log(this._lastRewardError.message);
        return false;
      }
      this._lastRewardError = null;
      if (result.remaining) this._stashBasicLoot(room, result.remaining);
      else this._clearStashedLoot(room);
      this.s.pendingRoomReward = null;
      room.visited = true;
      this._log('领取奖励房奖励：' + this._roomLootText(result.granted || loot));
      this._lastRewardNotice = result.message || null;
      if (result.message) this._log(result.message);
      this.emit('reward', '领取奖励房奖励', { loot: result.granted || loot, remaining: result.remaining || null });
      return this._finishReward();
    },
    deferRoomReward() {
      if (!this.s || this.s.phase !== Phase.REWARD) return false;
      const room = this.currentRoom();
      if (!room || room.type !== window.RoomType.ITEM) return false;
      const loot = this.s.pendingRoomReward;
      if (!loot) return false;
      this._stashBasicLoot(room, loot);
      this.s.pendingRoomReward = null;
      room.visited = true;
      this._log('奖励房奖励留在房间：' + this._roomLootText(loot));
      this.emit('rewardDefer', '奖励房奖励留在房间', { loot });
      this.s.phase = Phase.MAP;
      return true;
    }

    /** 领取战后奖励，处理背包超限 */,
    claimCombatReward() {
      if (!this.s) return false;
      const pending = this.s.pendingCombatReward;
      const room = this.currentRoom();

      if (this.s.phase !== Phase.COMBAT_SETTLE || !pending) return false;

      if (pending.stage === 'basic' && !pending.applied) {
        const result = this._applyBasicLoot(pending.basic);
        if (!result.ok) {
          this._lastRewardError = { reason: result.reason || 'full', message: result.message || '道具槽已满，无法领取该道具' };
          this._log(this._lastRewardError.message);
          return false;
        }
        this._lastRewardError = null;
        if (pending.basic && pending.basic.kind === 'merchant' && !pending.basic.sold) {
          this._stashBasicLoot(room, pending.basic);
        } else this._clearStashedLoot(room);
        pending.applied = true;
        this._log('领取基础奖励：' + this._basicLootText(pending.basic));
        this.emit('reward', '领取战斗基础奖励', { basic: pending.basic });
        if (room && room.type === window.RoomType.BOSS) return this._finishBossRewardSettlement(room);
        return this._finishReward();
      }

      if (pending.stage === 'bonus' && !pending.applied) {
        const result = this._applyBasicLoot(pending.bonus);
        if (!result.ok) {
          this._lastRewardError = { reason: result.reason || 'full', message: result.message || '道具槽已满，无法领取该奖励' };
          this._log(this._lastRewardError.message);
          return false;
        }
        this._lastRewardError = null;
        pending.applied = true;
        this._log('领取挑战房奖励：' + this._roomLootText(pending.bonus));
        this.emit('reward', '领取挑战房奖励', { bonus: pending.bonus });
        return this._finishReward();
      }
      return false;
    },

    deferCombatReward() {
      if (!this.s) return false;
      const pending = this.s.pendingCombatReward;
      if (this.s.phase !== Phase.COMBAT_SETTLE || !pending || pending.stage !== 'basic' || pending.applied) {
        return false;
      }
      const room = this.currentRoom();
      this._stashBasicLoot(room, pending.basic);
      pending.applied = true;
      this._log('基础奖励留在房间：' + this._basicLootText(pending.basic));
      this.emit('rewardDefer', '基础奖励留在房间', { basic: pending.basic });
      if (room && room.type === window.RoomType.BOSS) {
        return this._finishBossRewardSettlement(room);
      }
      return this._finishReward();
    },
    _beginChallengeBonusReward(room) {
      const bonus = this._rollChallengeBonusReward();
      this.s.pendingCombatReward = {
        stage: 'bonus',
        roomType: window.RoomType.CHALLENGE,
        bonus,
        applied: false
      };
      this.s.phase = Phase.COMBAT_SETTLE;
      this._log('挑战房奖励：' + this._roomLootText(bonus));
      this.emit('basicReward', '挑战房奖励', { basic: bonus });
      return true;
    },
    _resumeAfterBeastDiscard() {
      this.s.pendingDiscard = 0;
      this.s.phase = this.s.beastDiscardReturnPhase || Phase.MAP;
      this.s.beastDiscardReturnPhase = null;
    },
    _collectGoldReward(room) {
      const reward = room.reward || this._defaultReward(room);
      if (reward) {
        if (reward.currency) this.s.currency.addGold(reward.currency);
        if (reward.items) reward.items.forEach(it => this.addItem(it));
        if (reward.heal) {
          const before = this.s.player.hp;
          this.s.player.hp = Math.min(this.s.player.maxHp, before + reward.heal);
          this.queueMapRecovery({ heal: this.s.player.hp - before, hpBefore: before, label: '房间补给' });
        }
      }
      room.rewardClaimed = true;
      this._log('获得金币奖励' + (reward && reward.currency ? '：' + reward.currency + '金币' : '：无'));
      this.emit('reward', '获得金币奖励', { reward });
    },
    applyBattleResult(result) {
      if (!this.s || !result) return false;
      const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));

      if (result.playerState) {
        const saved = clone(result.playerState);
        Object.assign(this.s.player, saved);
        this.s.player.name = this.s.charMod.name;
        this.s.player.maxHp = Number(saved.maxHp || this.s.charMod.hp);
        this.s.player.hp = Math.max(0, Math.min(this.s.player.maxHp, Number(saved.hp)));
      }

      if (result.playerPile) {
        const pile = result.playerPile;
        if (!this.s.playerPile) {
          this.s.playerPile = new window.AdventureDeck.AdventurePile('player', [], pile.handLimit || 5);
        }
        this.s.playerPile.deck = clone(pile.deck || []);
        this.s.playerPile.hand = clone(pile.hand || []);
        this.s.playerPile.discard = clone(pile.discard || []);
        this.s.playerPile.handLimit = Number(pile.handLimit || 5);
        // Battle snapshot must not erase accessory bonuses (e.g. MagicBook +1).
        if (typeof this._syncHandLimit === 'function') this._syncHandLimit();
      }

      const savedTop = clone(result.discardTop || null);
      // Compatibility with battle results produced before the top became part
      // of the discard pile. New results already contain it, so never append a
      // second copy.
      if (savedTop && this.s.playerPile) {
        const discard = this.s.playerPile.discard;
        const last = discard[discard.length - 1];
        const same = last && last.color === savedTop.color &&
          last.value === savedTop.value && !!last.isItemCard === !!savedTop.isItemCard &&
          (last.trophyName || null) === (savedTop.trophyName || null);
        if (!same) discard.push(savedTop);
      }
      this.s.discardTop = new window.AdventureDeck.DiscardTop(savedTop);
      this.s.discardTopOwner = savedTop ? (result.discardTopOwner || 'player') : null;
      if (Array.isArray(result.magazineReserve)) {
        this.s.magazineReserve = clone(result.magazineReserve.slice(0, 3));
      }
      // Battle loot cards are inserted into the transient battle hand first.  On
      // persistence, reconcile the physical trophy cards with the collection
      // list so a refresh or repeated settlement cannot duplicate a drop.
      if (this.s.playerPile) {
        if (!Array.isArray(this.s.trophyWhiteCards)) this.s.trophyWhiteCards = [];
        const physical = Object.create(null);
        for (const list of [this.s.playerPile.deck, this.s.playerPile.hand, this.s.playerPile.discard]) {
          for (const card of (list || [])) {
            if (!card || !card.trophyWhite || !card.trophyName) continue;
            physical[card.trophyName] = (physical[card.trophyName] || 0) + 1;
          }
        }
        const known = Object.create(null);
        for (const name of this.s.trophyWhiteCards) known[name] = (known[name] || 0) + 1;
        for (const name of Object.keys(physical)) {
          const def = window.AdventureRegistry && window.AdventureRegistry.getItem(name);
          if (!def || def.kind !== 'trophyWhite') continue;
          while ((known[name] || 0) < physical[name]) {
            this.s.trophyWhiteCards.push(name);
            known[name] = (known[name] || 0) + 1;
          }
        }
      }
      // Older battle results could contain the physical table-top card twice.
      // Reuse the adventure-engine migration guard before exposing the map.
      if (typeof this._normalizePlayerPileCount === 'function') this._normalizePlayerPileCount();
      this.s.lastTrophyRolls = clone(result.trophyRolls) || [];
      if (result.lootTokenBalance) {
        Object.assign(this.s.currency.tokens, result.lootTokenBalance);
      }
      this.emit('combatResourcesSaved', '玩家手牌、牌库与弃牌库状态已保存', {
        deck: this.s.playerPile ? this.s.playerPile.deck.length : 0,
        hand: this.s.playerPile ? this.s.playerPile.hand.length : 0,
        discard: this.s.playerPile ? this.s.playerPile.discard.length : 0,
        npcResetCount: result.npcResetCount || 0,
        trophyDrops: Array.isArray(result.trophyDrops) ? result.trophyDrops.slice() : []
      });
      return true;
    },
    _checkBeastOverflow() {
      const overflow = this.s.currency.overflowAfter(0);
      if (overflow > 0) {
        this.s.pendingDiscard = overflow;
        this.s.phase = Phase.BEAST_DISCARD;
        this._log('兽元超过上限(' + this.s.currency.maxBeast + ')，需舍弃' + overflow + '个');
        this.emit('beastOverflow', '兽元超上限，需舍弃' + overflow + '个', { overflow, total: this.s.currency.totalBeastTokens(), max: this.s.currency.maxBeast });
      } else {
        this.s.phase = this.s.beastDiscardReturnPhase || Phase.MAP;
        this.s.beastDiscardReturnPhase = null;
      }
    },
    discardBeastToken(type) {
      if (this.s.phase !== Phase.BEAST_DISCARD) return false;
      if (!this.s.currency.removeOne(type)) return false;

      this.s.pendingDiscard--;
      this._log('舍弃1个' + window.AdventureCurrency.BEAST_LABEL[type] + '（剩余需舍弃' + this.s.pendingDiscard + '个）');
      this.emit('beastDiscard', '舍弃' + window.AdventureCurrency.BEAST_LABEL[type], { type, remaining: this.s.pendingDiscard });

      if (this.s.pendingDiscard <= 0) {
        this.s.pendingDiscard = 0;
        this._log('舍弃完成');
        this.emit('beastDiscardDone', '舍弃完成', {});
        this._resumeAfterBeastDiscard();
      }
      return true;
    },
    collectReward() {
      const room = this.currentRoom();
      if (!room) return null;

      if (room.type === window.RoomType.ITEM && (this.s.pendingRoomReward || room.stashedLoot)) {
        const loot = this._cloneLoot(this.s.pendingRoomReward || room.stashedLoot);
        return this.claimRoomReward() ? loot : null;
      }

      if (room.stashedLoot) {
        const loot = room.stashedLoot;
        if (loot.kind === 'merchant') {
          this._lastRewardError = { reason: 'merchant', message: '请与流浪商人交易，商品不会直接领取' };
          this.s.phase = Phase.REWARD;
          return null;
        }
        const result = this._applyBasicLoot(loot);
        if (!result.ok) {
          this._lastRewardError = { reason: result.reason || 'full', message: result.message || '道具槽已满，无法领取留在房间的道具' };
          this._log(this._lastRewardError.message);
          return null;
        }
        this._lastRewardError = null;
        this._clearStashedLoot(room);
        room.visited = true;
        this._log('领取房间内保留的奖励：' + this._basicLootText(loot));
        this.emit('reward', '领取保留奖励', { basic: loot });
        this._finishReward();
        return loot;
      }

      this._log('当前没有可领取的奖励');
      return null;
    },
    skipReward() {
      if (this.s.phase !== Phase.REWARD) return;
      const room = this.currentRoom();
      if (room && room.type === window.RoomType.ITEM && this.s.pendingRoomReward) {
        this.deferRoomReward();
        return;
      }
      if (room) room.visited = true;
      this._log(room && room.stashedLoot
        ? '暂不领取房间内奖励，返回地图'
        : '选择不领取奖励，返回地图');
      this.emit('skipReward', '跳过奖励', {
        roomType: room ? room.type : null,
        stashed: room ? room.stashedLoot : null
      });
      this.s.phase = Phase.MAP;
      this.s.pendingRoomReward = null;
    },
    enterNextStage() {
      const room = this.currentRoom();
      if (!room || room.type !== window.RoomType.BOSS || !room.cleared) return;
      if (this.s.stage >= 4) return this.s.finalEnemyDefeated ? this.completeAdventure() : this.awakenFinalEnemy();
      this.s.pendingCombatReward = null;
      this.s.phase = Phase.CLEAR;
      this.emit('stageClear', '进入下一层', {});
      this._log('进入下一层');
    },
    returnToMap() {
      if (!this.s || (this.s.phase === Phase.CLEAR && this.s.stage >= 4)) return false;
      this.s.pendingCombatReward = null;
      this.s.pendingDiscard = 0;
      this.s.pendingItemDiscard = 0;
      this.s.itemDiscardReturn = null;
      this.s.pendingTrophyDiscard = 0;
      this.s.trophyDiscardReturn = null;
      this.s.phase = Phase.MAP;
      this.emit('returnToMap', '返回地图', {});
      return true;
    },
    continueTo(map, opts = {}) {
      if (!this.s) return null;
      if (this.s.phase === Phase.CLEAR && this.s.stage >= 4) return this.s;
      const prevStage = this.s.stage || 1;
      this.s.map = map;
      if (opts.mapName) this.mapName = opts.mapName;
      this.s.activeCombat = null;
      this.s.pos = map.start ? { r: map.start.r, c: map.start.c } : null;
      this.s.combat = null;
      this.s.pendingDiscard = 0;
      this.s.pendingItemDiscard = 0;
      this.s.itemDiscardReturn = null;
      this.s.pendingCombatReward = null;
      this.s.pendingRoomReward = null;
      this.s.phase = Phase.MAP;
      if (opts.stage) this.s.stage = opts.stage;
      if (opts.scene) this.s.scene = opts.scene;
      this.s.usedScenes = Array.from(new Set([...(this.s.usedScenes || []), this.s.scene]));
      if (this.s.pos) {
        const room = map.get(this.s.pos.r, this.s.pos.c);
        if (room) room.visited = true;
      }
      this._log('进入新地图：' + (opts.scene || this.s.scene) + ' 第' + (opts.stage || this.s.stage) + '层');
      this.emit('continue', '进入新地图', { stage: this.s.stage, scene: this.s.scene });
      // Settle on the map, together with deferred accessories.
      if ((this.s.stage || 1) > prevStage && this.s.player) {
        this.s.pendingMapReturnEffects = Object.assign({}, this.s.pendingMapReturnEffects, { stageHeal: 10 });
      }
      return this.s;
    },
    _defaultReward(room) {
      return null;
    },
    _rewardText(reward) {
      const parts = [];
      if (reward.currency) parts.push(reward.currency + ' 金币');
      if (reward.items && reward.items.length) {
        const names = reward.items.map(n => {
          const def = window.AdventureRegistry.getItem(n);
          return def ? def.displayName : n;
        });
        parts.push(names.join('、'));
      }
      if (reward.heal) parts.push('恢复 ' + reward.heal + ' 生命');
      return '：' + (parts.length ? parts.join('，') : '无');
    }

    /* ===== 道具系统 ===== */
  });
})();
