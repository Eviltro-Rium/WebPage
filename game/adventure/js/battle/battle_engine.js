/**
 * AdventureBattleEngine
 *
 * Reuses the normal 1v1 combat state machine while replacing its shared deck
 * storage with two independent piles. The table still has one shared top card;
 * every played top card is written to its recorded owner's discard pile
 * immediately, so the table reference never creates an extra card.
 */
(function () {
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const MAGAZINE_RESERVE_MAX = 3;

  function normalizePile(owner, source, fallbackDeck, handLimit) {
    const pile = source || {};
    const normalized = {
      owner,
      deck: clone(Array.isArray(pile.deck) ? pile.deck : fallbackDeck || []),
      hand: clone(Array.isArray(pile.hand) ? pile.hand : []),
      discard: clone(Array.isArray(pile.discard) ? pile.discard : []),
      handLimit: Number.isFinite(Number(pile.handLimit)) ? Number(pile.handLimit) : handLimit
    };
    if (owner === 'player') window.AdventureDeck.extractForeignNpcCards(normalized);
    return normalized;
  }

  function resolveNpcPileSpec(name) {
    const raw = (window.AdventureRegistry &&
      (window.AdventureRegistry.getMonster(name) || window.AdventureRegistry.getBoss(name))) || null;
    return {
      handLimit: (raw && raw.handLimit) || 2
    };
  }

  function applyAdventureHandLimit(engine) {
    if (!engine || !engine.piles || !engine.piles.player) return;
    const adv = engine._adventureEngine;
    if (adv && typeof adv._syncHandLimit === 'function') {
      adv._syncHandLimit();
      if (adv.s && adv.s.playerPile) {
        engine.piles.player.handLimit = adv.s.playerPile.handLimit;
      }
    }
    if (engine.s) engine.s.handLimit = engine.piles.player.handLimit;
  }

  class AdventureBattleEngine extends window.Engine {
    constructor() {
      super();
      this.isAdventureBattle = true;
      this.testMode = false;
      this.piles = null;
      this.tableTopOwner = null;
    }

    _syncMagazineReserveToAdventure() {
      const adv = this._adventureEngine;
      if (!adv || !adv.s || !this.s) return;
      const cards = Array.isArray(this.s.reserveCards) ? this.s.reserveCards : [];
      adv.s.magazineReserve = clone(cards.slice(0, MAGAZINE_RESERVE_MAX));
    }

    _initMagazineReserve(config = {}) {
      const adv = this._adventureEngine;
      const fromAdv = adv && adv.s && adv.s.magazineReserve;
      const src = config.magazineReserve || config.reserveCards || fromAdv || [];
      this.s.reserveCards = clone(Array.isArray(src) ? src.slice(0, MAGAZINE_RESERVE_MAX) : []);
      window.AdventureDeck.extractForeignNpcCards(null, this.s.reserveCards);
    }

    restoreSession(snapshot, adventureEngine = null, resume = true) {
      const data = snapshot && (snapshot.battle || snapshot);
      if (!data || !data.s || !data.piles) throw new Error('战斗快照无效');
      this._adventureEngine = adventureEngine || null;
      this.testMode = !!data.testMode;
      const modeAdapter = window.FurryGame.EngineModes && window.FurryGame.EngineModes.adapters && window.FurryGame.EngineModes.adapters.adventure;
      if (!modeAdapter) throw new Error('Adventure mode adapter must load before battle_engine.js');
      this.s = modeAdapter.createState(clone(data.s));
      this.piles = clone(data.piles);
      this.events = clone(data.events) || [];
      this.ver = Number(data.ver) || 0;
      this.pendingSettlement = clone(data.pendingSettlement) || null;
      this.tableTopOwner = data.tableTopOwner || this.s.discardTopOwner || null;
      this.s.discardTopOwner = this.tableTopOwner;
      this._ensureStatuses();
      this._initTrophyLootState();
      if (Array.isArray(this.s.reserveCards) && this.s.reserveCards.length > MAGAZINE_RESERVE_MAX) {
        this.s.reserveCards.length = MAGAZINE_RESERVE_MAX;
      }
      // Migrate old battle snapshots where the table top lived outside the
      // discard pile. New snapshots already include it as the last discard.
      const oldTop = this.s.discardTop;
      const topOwner = this.tableTopOwner || 'player';
      const topPile = this.piles[topOwner === 'ai2' ? 'ai' : topOwner] || this.piles.player;
      const topDiscard = topPile && topPile.discard;
      if (oldTop && topDiscard && !this._sameCard(topDiscard[topDiscard.length - 1], oldTop)) {
        topDiscard.push(clone(oldTop));
      }
      this.deck = this.piles.player.deck;
      this.discardBottom = this.piles.player.discard;
      // JSON cloning splits h.* from piles.*.draw(). Adventure draw writes
      // into pile.hand while AI/UI read this.h; they must be the same arrays.
      this.h = {
        player: this.piles.player.hand,
        ai: this.piles.ai.hand
      };
      // 1v2 NPCs intentionally share one deck/discard pile. JSON cloning
      // breaks that reference, so restore it explicitly.
      if (this.piles.ai2) {
        this.piles.ai2.deck = this.piles.ai.deck;
        this.piles.ai2.discard = this.piles.ai.discard;
        this.h.ai2 = this.piles.ai2.hand;
      }
      const AD = window.AdventureDeck;
      const misplaced = AD.extractForeignNpcCards(this.piles.player, this.s.reserveCards);
      this.piles.ai.discard.push(...misplaced);
      if (this.tableTopOwner === 'player' && AD.isForeignNpcCard(this.s.discardTop)) {
        const top = this.s.discardTop;
        const index = this.piles.ai.discard.findIndex(card => card.uid && top.uid ? card.uid === top.uid : this._sameCard(card, top));
        const physical = index >= 0 ? this.piles.ai.discard.splice(index, 1)[0] : clone(top);
        this.piles.ai.discard.push(physical);
        this.tableTopOwner = this.s.discardTopOwner = 'ai';
      }
      // Battle snapshots carry the live inventory. Write it back onto the
      // adventure engine so a refresh cannot resurrect spent items from an
      // older map save. Must happen before state(), which re-mirrors inventory.
      if (this._adventureEngine && this._adventureEngine.s) {
        const names = list => Array.isArray(list)
          ? list.map(item => typeof item === 'string' ? item : item && item.name).filter(Boolean)
          : null;
        const consumables = names(this.s.adventureConsumables);
        if (consumables) this._adventureEngine.s.consumables = consumables;
        const accessories = names(this.s.adventureAccessories);
        if (accessories) this._adventureEngine.s.accessories = accessories;
        if (this._adventureEngine.s.currency && Number.isFinite(Number(this.s.adventureGold))) {
          this._adventureEngine.s.currency.gold = Number(this.s.adventureGold);
        }
      }
      // 旧快照没有单个对手的阶段，沿用当时保存的战斗层数。
      for (const opponent of [this.s.ai, this.s.ai2]) {
        if (opponent) opponent.encounterStage ||= this.s.adventureStage || 1;
      }
      this._invariantReady = true;
      this._invariantBaseline = null;
      this._checkInvariants('restoreSession');
      if (resume) {
        // Timers are not part of a JSON save. Recover the actual continuation
        // rather than leaving a restored AI_DEFEND screen waiting forever.
        this._deferredLootTimer = null;
        this._restoreAdventureDefense();
        this._resumeRestoredAITurn = ['AI_TURN', 'AI2_TURN'].includes(this.s.phase);
        if (!this.events.length && !this.s.pendingDiceControl) this.acknowledgeEvents(this.ver);
      }
      return this.state();
    }

    _restoreAdventureDefense() {
      if (!this.s || this.s.phase !== 'AI_DEFEND' || this.s.pendingAIDefense || this.pendingSettlement ||
          this.s.pendingAIBridge || this.s.pendingDiceControl || this.s.defCard ||
          !this.s.atkCard || this.s.atkOwner !== 'player' || !this.s.pendingAttack) return;
      const attack = this.s.pendingAttack;
      if (this.s.defenseSkipped || attack.unblock || !(attack.damage > 0)) {
        this.s.defenseSkipped = true;
        this.deferSettlement('PLAYER_ATTACK', Math.max(0, Number(attack.damage) || 0), 0);
        return;
      }
      this.s.pendingAIDefense = {
        card: clone(this.s.atkCard), damage: attack.damage, afterEventId: this.ver
      };
    }

    _hasUnconfirmedAdventureLoot() {
      return this.events.some(evt => evt.type === 'trophyDrop' || evt.type === 'diceRoll' && evt.purpose === 'trophyDrop');
    }

    later(fn, ms = 550) {
      // An enemy turn must not run underneath a first-kill loot confirmation.
      // Keep the same single-continuation semantics as the shared timer.
      this._deferredLootTimer = null;
      const run = () => {
        if (this._hasUnconfirmedAdventureLoot()) {
          this._deferredLootTimer = fn;
          return;
        }
        fn();
      };
      return super.later(run, ms);
    }

    acknowledgeEvents(through) {
      // Older/interrupted snapshots can retain AI_DEFEND without its queue.
      // Unblockable attacks need settlement, never a newly requested defense.
      this._restoreAdventureDefense();
      super.acknowledgeEvents(through);
      const pending = this.s.pendingAIDefense;
      if (pending && through >= pending.afterEventId && !this.s.pendingDiceControl) {
        this.s.pendingAIDefense = null;
        if (this.s.phase === 'AI_DEFEND' && this.s.player.alive && !this._allEnemiesDead()) {
          if (this.s.is1v2) this.runAIDefend1v2(pending.card, pending.damage);
          else this.aiDefend(pending.card, pending.damage);
        }
      }
      if (!this._hasUnconfirmedAdventureLoot() && !this.s.pendingDiceControl) {
        const next = this._deferredLootTimer;
        this._deferredLootTimer = null;
        if (next) this.later(next, 0);
        else if (this._resumeRestoredAITurn && !this.events.length && !this.pendingSettlement &&
            !this.s.pendingAIBridge && !this.s.pendingAIContinue) {
          this._resumeRestoredAITurn = false;
          if (['AI_TURN', 'AI2_TURN'].includes(this.s.phase)) {
            this.later(() => this.s.is1v2 ? this.aiTurn1v2() : this.aiTurn(), 0);
          }
        }
      }
      return this.state();
    }

    character(n, ai = false, definition = null) {
      // 冒险模式不给 NPC 加 "AI " 前缀
      const ch = super.character(n, false, definition);
      return ch;
    }

    _ensureStatuses() {
      const status = window.FurryGame && window.FurryGame.StatusService;
      if (!status || !this.s) return;
      ['player', 'ai', 'ai2'].forEach(key => {
        if (this.s[key]) status.ensure(this.s[key]);
      });
    }

    _initTrophyLootState() {
      if (!this.s) return;
      if (!Array.isArray(this.s.trophyDrops)) this.s.trophyDrops = [];
      if (!Array.isArray(this.s.trophyRolls)) this.s.trophyRolls = [];
      if (!this.s.trophyDropHandled || typeof this.s.trophyDropHandled !== 'object') {
        this.s.trophyDropHandled = {};
      }
      // Challenge rooms have exactly one player-hand refill opportunity: after
      // the first opponent is defeated. Older snapshots do not contain these
      // flags, so initialize them lazily without changing their other state.
      if (this.s.isAdventure && this.s.is1v2) {
        if (typeof this.s.challengeRefillAvailable !== 'boolean') this.s.challengeRefillAvailable = false;
        if (typeof this.s.challengeRefillUsed !== 'boolean') this.s.challengeRefillUsed = false;
      }
    }

    _resolveAdventureTrophyDrop(defeatedKey) {
      if (this.s && this.s.opponentEscaped) return null;
      if (!this.s || !this.s.isAdventure || !this.s.player || !this.s.player.alive) return null;
      this._initTrophyLootState();
      if (!defeatedKey || this.s.trophyDropHandled[defeatedKey]) return null;
      this.s.trophyDropHandled[defeatedKey] = true;
      const defeated = this.s[defeatedKey];
      const monsterName = defeated && defeated.name;
      const lootService = window.AdventureLoot;
      const found = lootService && lootService.getDropRule(monsterName);
      if (!found) return null;
      const dropSummary = lootService.formatDropSummary(found.rule);
      const label = monsterName || defeatedKey;
      const rollCount = found.rollCount;
      const battleContinues = !!(this.s.is1v2 && ['ai', 'ai2'].some(key => key !== defeatedKey && this.s[key] && this.s[key].alive));
      let lastLoot = null;
      for (let rollIndex = 1; rollIndex <= rollCount; rollIndex++) {
        // All rolls use the shared D12 boundary, including remote-dice replay.
        const roll = this.rollD12(dropSummary, {
          who: 'player', purpose: 'trophyDrop', monsterName: label, dropSummary, rollIndex, rollCount, battleContinues
        });
        // Rules belong to the defeated NPC, not the map (legacy/test encounters can differ).
        const loot = lootService.rollMonsterDrop(found.scene, monsterName, null, roll);
        if (!loot || loot.roll == null) continue;
        if (this.s.diceRoll) this.s.diceRoll.purpose = 'trophyDrop';
        lastLoot = loot;
        const drops = Array.isArray(loot.drops) ? loot.drops.slice() : [];
        if (drops.length && this.piles && this.piles.player && window.AdventureDeck) {
          for (const itemName of drops) {
            this.piles.player.hand.push(window.AdventureDeck.trophyWhite(itemName));
            this.s.trophyDrops.push(itemName);
          }
        }
        const tokens = loot.tokens;
        const hasTokens = Object.keys(tokens).length > 0;
        if (hasTokens) {
          // 与手牌一样在战斗快照内累积，改骰回放不提前修改地图。结算时写回余额，避免重复加算。
          const currency = this._adventureEngine?.s?.currency || this.adventureCurrency;
          const balance = this.s.lootTokenBalance ||= { ...currency?.tokens };
          for (const [type, count] of Object.entries(tokens)) balance[type] = (balance[type] || 0) + count;
        }
        this.s.trophyRolls.push({ monsterName: label, roll: loot.roll, rollIndex, rollCount, drops: drops.slice(), tokens });
        const diceEvent = [...this.events].reverse().find(evt => evt.type === 'diceRoll');
        if (diceEvent) {
          diceEvent.desc = dropSummary;
          diceEvent.outcome = drops.length || hasTokens ? 'success' : 'fail';
          diceEvent.tokens = tokens;
          diceEvent.drops = drops.slice();
        }
        this.emit('trophyDrop', '战利品结算', null, {
          who: 'player', monsterName: label, roll: loot.roll, drops: drops.slice(), tokens, rollIndex, rollCount, dropSummary, battleContinues
        });
        if (drops.length) {
          // Each successful roll legitimately creates new player-owned cards.
          this._invariantBaseline = null;
          this._checkInvariants('trophyDrop');
        }
      }
      return lastLoot;
    }

    check() {
      if (this.s && this.s.opponentEscaped) {
        clearTimeout(this.timer);
        this.pendingSettlement = null;
        this.s.pendingAIDefense = null;
        this.s.pendingAIContinue = null;
        this.s.pendingAIBridge = null;
        this.s.queuedCounterHits = [];
        this.s.phase = 'GAME_OVER';
        this.s.busy = false;
        return this.state();
      }
      const result = super.check();
      // Resolve drops in the same call that applies the final hit. This keeps
      // the reward in the player's hand before the map settlement screen.
      if (this.s && this.s.isAdventure && this.s.player && this.s.player.alive) {
        const defeated = this.s.is1v2 ? ['ai', 'ai2'] : ['ai'];
        defeated.forEach(key => {
          if (!this.s[key] || this.s[key].alive) return;
          // Challenge rooms reuse lord routing, whose check() does not run
          // the ordinary 1v2 elimination hook. Complete that hook here too.
          if (this.s.is1v2 && !(this.s.eliminatedHandled && this.s.eliminatedHandled[key])) this._on1v2OpponentEliminated(key);
          else this._resolveAdventureTrophyDrop(key);
        });
      }
      return this.state();
    }

    _createAdventureOpponent(name, stage) {
      const base = window.CharacterRegistry.get(name);
      const encounterStage = Math.max(1, Math.min(4, Math.trunc(Number(stage) || 1)));
      const opponent = this.character(name, true, base.atStage?.(encounterStage) || base);
      opponent.encounterStage = encounterStage;
      return opponent;
    }

    startAdventure(config = {}) {
      const playerName = config.player;
      const opponentName = config.opponent;
      const stage = config.stage || 1;
      this.testMode = !!config.testMode;
      if (!window.CharacterRegistry.get(playerName)) throw new Error('未知冒险角色：' + playerName);

      const oppStage = config.opponentStage || stage;
      if (!window.CharacterRegistry.get(opponentName)) throw new Error('未知冒险对手：' + opponentName);

      const modeAdapter = window.FurryGame.EngineModes && window.FurryGame.EngineModes.adapters && window.FurryGame.EngineModes.adapters.adventure;
      if (!modeAdapter) throw new Error('Adventure mode adapter must load before battle_engine.js');

      clearTimeout(this.timer);
      this.pendingSettlement = null;
      this.events = [];
      this.ver = 0;

      const AD = window.AdventureDeck;
      const aiSpec = resolveNpcPileSpec(opponentName);
      // Adventure owns a different pile topology, so create the session
      // directly through its adapter instead of bootstrapping a transient
      // shared 1v1 session and replacing it afterward.
      this.piles = modeAdapter.createPiles({
        player: normalizePile('player', config.playerPile, AD.makePlayerDeck(), 5),
        ai: normalizePile('ai', null, AD.makeNpcDeck(), aiSpec.handLimit)
      });

      this.s = modeAdapter.createState({
        phase: 'PLAYER_PLAY',
        player: this.character(playerName),
        ai: this.character(opponentName, true),
        handLimit: this.piles.player.handLimit,
        isAdventure: true,
        is1v2: false,
        isLord: false,
        activeAttacker: 'player'
      });

      this.h = {
        player: this.piles.player.hand,
        ai: this.piles.ai.hand
      };
      // Compatibility aliases for character skills that intentionally inspect
      // or reorder the player's deck (for example Chan value 5).
      this.deck = this.piles.player.deck;
      this.discardBottom = this.piles.player.discard;

      this.s.player = this.character(playerName);
      if (config.playerState) {
        Object.assign(this.s.player, clone(config.playerState));
        this.s.player.name = playerName;
        this.s.player.maxHp = Number(config.playerState.maxHp || this.s.player.maxHp);
        this.s.player.hp = Math.max(0, Math.min(this.s.player.maxHp, Number(config.playerState.hp)));
        this.s.player.alive = this.s.player.hp > 0;
      }
      this._ensureStatuses();
      this.s.ai = this._createAdventureOpponent(opponentName, oppStage);
      this.s.ai.name = opponentName;
      applyAdventureHandLimit(this);
      this.s.isAdventure = true;
      this.s.adventureStage = stage;
      this.s.adventureScene = config.scene || null;
      this.s.is1v2 = false;
      this.s.isLord = false;
      this.s.phase = 'PLAYER_PLAY';
      this.s.turn = 1;
      this.s.busy = false;
      this.s.activeAttacker = 'player';
      this.s.atkCard = null;
      this.s.atkOwner = null;
      this.s.defCard = null;
      this.s.defOwner = null;
      this.s.revealCards = [];
      this._initTrophyLootState();

      let top = clone(config.discardTop);
      let topOwner = config.discardTopOwner || null;
      if (!top) {
        top = this._drawInitialTableCard();
        topOwner = top ? 'player' : null;
      }
      if (top) {
        const discard = this.piles.player.discard;
        if (!this._sameCard(discard[discard.length - 1], top)) discard.push(clone(top));
      }
      this.s.discardTop = top;
      this.tableTopOwner = topOwner;
      this._initTrophyLootState();
      this.s.discardTopOwner = topOwner;

      // NPC resources are recreated for every room and never borrow cards from
      // the player's pile.
      this.draw('ai', this.piles.ai.handLimit, false);

      const monsterDef = window.AdventureRegistry.getMonster(opponentName) ||
        window.AdventureRegistry.getBoss(opponentName);
      if (this._monsterFirstStrikeActive(monsterDef)) {
        // First-strike rooms: no player opening refill/turnStart; go straight
        // into NPC attack → defend, then resume normal endAi refill flow.
        this.s.skipOpeningPlayerFill = true;
        this._tryEnergyShieldOnAttack();
        this.s.phase = 'AI_TURN';
        this.s.activeAttacker = 'ai';
        this.s.busy = true;
        this.emit('desc', '先攻：对手先行进攻，玩家不补起始手牌');
        this.later(() => this.startAITurn());
      } else {
        if (monsterDef && monsterDef.firstStrike && this._hasAccessory('VibeCloak')) {
          this._flashAccessory('VibeCloak');
          this.emit('desc', '氛围斗篷：对手先攻被动失效');
        }
        const openingHands = this.handCounts();
        this.silentDraws(function () { this.turnStart('player'); });
        this.emitDrawDiff(openingHands);
        this._tryEnergyShieldOnAttack();
      }
      this._initMagazineReserve(config);
      this._invariantReady = true;
      this._invariantBaseline = null;
      this._checkInvariants('startAdventure');
      return this.state();
    }

    startAdventure1v2(config = {}) {
      const playerName = config.player;
      let opponent1Name = config.opponent1;
      let opponent2Name = config.opponent2;
      const stage = config.stage || 1;
      this.testMode = !!config.testMode;
      if (!window.CharacterRegistry.get(playerName)) throw new Error('未知冒险角色：' + playerName);

      const _fs1 = this._monsterFirstStrikeActive(opponent1Name);
      const _fs2 = this._monsterFirstStrikeActive(opponent2Name);
      const hasFirstStrike = _fs1 || _fs2;
      const rawFs1 = !!(window.AdventureRegistry.getMonster(opponent1Name) ||
        window.AdventureRegistry.getBoss(opponent1Name))?.firstStrike;
      const rawFs2 = !!(window.AdventureRegistry.getMonster(opponent2Name) ||
        window.AdventureRegistry.getBoss(opponent2Name))?.firstStrike;
      const vibeCloakSuppressed = this._hasAccessory('VibeCloak') && (rawFs1 || rawFs2) && !hasFirstStrike;
      const opponents = [
        { name: opponent1Name, stage: config.opponent1Stage || stage },
        { name: opponent2Name, stage: config.opponent2Stage || stage }
      ];
      if (_fs2 && !_fs1) opponents.reverse();
      [opponent1Name, opponent2Name] = opponents.map(opponent => opponent.name);
      for (const opponent of opponents) {
        if (!window.CharacterRegistry.get(opponent.name)) throw new Error('未知冒险对手：' + opponent.name);
      }

      clearTimeout(this.timer);
      this.pendingSettlement = null;
      this.events = [];
      this.ver = 0;

      const modeAdapter = window.FurryGame.EngineModes && window.FurryGame.EngineModes.adapters && window.FurryGame.EngineModes.adapters.adventure;
      if (!modeAdapter) throw new Error('Adventure mode adapter must load before battle_engine.js');
      const AD = window.AdventureDeck;
      const aiSpec = resolveNpcPileSpec(opponent1Name);
      const ai2Spec = resolveNpcPileSpec(opponent2Name);
      const sharedNpcDeck = AD.makeNpcDeck();
      const sharedNpcDiscard = [];
      this.piles = modeAdapter.createPiles({
        player: normalizePile('player', config.playerPile, AD.makePlayerDeck(), 5),
        ai: { deck: sharedNpcDeck, hand: [], discard: sharedNpcDiscard, handLimit: aiSpec.handLimit },
        ai2: { deck: sharedNpcDeck, hand: [], discard: sharedNpcDiscard, handLimit: ai2Spec.handLimit }
      });

      this.h = {
        player: this.piles.player.hand,
        ai: this.piles.ai.hand,
        ai2: this.piles.ai2.hand
      };
      this.deck = this.piles.player.deck;
      this.discardBottom = this.piles.player.discard;

      let top = clone(config.discardTop);
      let topOwner = config.discardTopOwner || null;
      if (!top) {
        top = this._drawInitialTableCard();
        topOwner = top ? 'player' : null;
      }
      if (top) {
        const discard = this.piles.player.discard;
        if (!this._sameCard(discard[discard.length - 1], top)) discard.push(clone(top));
      }

      this.s = modeAdapter.createState({
        phase: 'PLAYER_PLAY', turn: 1, busy: false,
        selectedCard: -1, selectedCards: [], selectedAICard: -1,
        handLimit: this.piles.player.handLimit,
        forcedDiscard: false, hasPlayedThisTurn: false, hasPlayedBlackDefend: false,
        defenseSkipped: false, unblockDefend: false, attackModBonus: 0,
        aiTurnStarted: false, aiHasPlayed: false, pendingAIBridge: null,
        pendingAIContinue: null, pendingDefenseDamage: 0, pendingFiveChoice: false, fiveChoiceCard: null,
        pendingNumberJudge: null, mayDiscardAfterSkill: false, serenityHalfTarget: null,
        forceEndAITurn: false, activeAttacker: 'player',
        is1v2: true, isLord: true, isAdventure: true, adventureStage: stage, adventureScene: config.scene || null, needColorChoice: false,
        pendingDialog: null, discardTop: top, discardTopOwner: topOwner,
        player: this.character(playerName),
        ai: this._createAdventureOpponent(opponent1Name, opponents[0].stage),
        ai2: this._createAdventureOpponent(opponent2Name, opponents[1].stage),
        // attackTarget stays null until a real target roll; UI must not invent a default NPC1 defender.
        currentAITarget: 0, attackTarget: null, eliminatedHandled: { ai: false, ai2: false },
        atkCard: null, atkOwner: null, defCard: null, defOwner: null, revealCards: [], diceRoll: null,
        lordPlayerTargetIdx: 0,
        revealAIHand: true
      });

      this.s.ai.name = opponent1Name;
      this.s.ai2.name = opponent2Name;

      if (config.playerState) {
        Object.assign(this.s.player, clone(config.playerState));
        this.s.player.name = playerName;
        this.s.player.maxHp = Number(config.playerState.maxHp || this.s.player.maxHp);
        this.s.player.hp = Math.max(0, Math.min(this.s.player.maxHp, Number(config.playerState.hp)));
        this.s.player.alive = this.s.player.hp > 0;
      }

      this.tableTopOwner = topOwner;
      this._initTrophyLootState();
      applyAdventureHandLimit(this);


      this.draw('ai', this.piles.ai.handLimit, false);
      this.draw('ai2', this.piles.ai2.handLimit, false);

      if (hasFirstStrike) {
        this.s.skipOpeningPlayerFill = true;
        this._tryEnergyShieldOnAttack();
        this.s.phase = 'AI_TURN';
        this.s.activeAttacker = 'ai';
        this.s.busy = true;
        this.emit('desc', '先攻：对手先行进攻，玩家不补起始手牌');
        this.later(() => this.startAITurn());
      } else {
        if (vibeCloakSuppressed) {
          this._flashAccessory('VibeCloak');
          this.emit('desc', '氛围斗篷：对手先攻被动失效');
        }
        const openingHands = this.handCounts();
        this.silentDraws(function () { this.turnStart('player'); });
        this.emitDrawDiff(openingHands);
        this._tryEnergyShieldOnAttack();
      }

      this._initMagazineReserve(config);
      this._invariantReady = true;
      this._invariantBaseline = null;
      this._checkInvariants('startAdventure1v2');
      return this.state();
    }

    _pile(owner) {
      if (!this.piles) return null;
      if (owner === 'ai2') return this.piles.ai2 || null;
      if (owner === 'ai') return this.piles.ai;
      if (owner === 'player') return this.piles.player;
      // Never silently treat a missing/unknown owner as the player's pile.
      // A stale phase field must not be able to route an NPC draw or refill
      // into the persistent player deck.
      return null;
    }

    _sameCard(a, b) {
      if (!a || !b) return false;
      return a.color === b.color && a.value === b.value &&
        !!a.isItemCard === !!b.isItemCard &&
        // Older map snapshots did not serialize trophyName/magicColor. Treat
        // missing metadata as a wildcard so restoring those snapshots does
        // not append the physical table-top card a second time.
        (!a.trophyName || !b.trophyName || a.trophyName === b.trophyName) &&
        (!a.magicColor || !b.magicColor || a.magicColor === b.magicColor);
    }

    _on1v2OpponentEliminated(defeatedKey) {
      // A defeated monster's hand is no longer usable. Move those cards into
      // the shared NPC discard pile immediately; the active table top remains
      // untouched because it is tracked separately by tableTopOwner.
      if (this.s && this.s.is1v2 && this.piles &&
          !(this.s.eliminatedHandled && this.s.eliminatedHandled[defeatedKey])) {
        const defeatedPile = this._pile(defeatedKey);
        const sharedDiscard = this.piles.ai && this.piles.ai.discard;
        if (defeatedPile && sharedDiscard && defeatedPile.hand.length) {
          while (defeatedPile.hand.length) {
            const card = defeatedPile.hand.pop();
            const saved = clone(card);
            if (saved.isBlack || saved.isWhite) delete saved.chosenColor;
            sharedDiscard.push(saved);
          }
          this.emit('desc', (this.s[defeatedKey].name || '怪物') + '出局，手牌已放入怪物弃牌库');
        }
      }
      const result = super._on1v2OpponentEliminated(defeatedKey);
      // Ordinary/Boss victories do not refill the player. A challenge room
      // continues against the surviving NPC, and the next player-turn refill
      // still runs through fillHands1v2(true) like a normal round.
      if (this.s && this.s.isAdventure && this.s.is1v2 &&
          !this.s.challengeRefillAvailable &&
          ((this.s.ai && this.s.ai.alive) || (this.s.ai2 && this.s.ai2.alive))) {
        this.s.challengeRefillAvailable = true;
        this.emit('desc', '挑战房：第一名敌人已击败，回合补牌仍会进行');
      }
      // Finish defeat/heal feedback before the loot sheet opens.
      this._resolveAdventureTrophyDrop(defeatedKey);
      return result;
    }

    _syncNpcSharedPile() {
      if (!this.piles || !this.piles.ai || !this.piles.ai2) return;
      // Keep the 1v2 aliases intact after state restores or any code path that
      // replaces one of the pile arrays. Both monsters must draw from exactly
      // one deck and one discard pile.
      this.piles.ai2.deck = this.piles.ai.deck;
      this.piles.ai2.discard = this.piles.ai.discard;
    }

    _activeOwner(explicitOwner) {
      if (explicitOwner === 'player' || explicitOwner === 'ai' || explicitOwner === 'ai2') return explicitOwner;
      if (this.s) {
        for (const k of ['defOwner', 'atkOwner', 'activeAttacker']) {
          const v = this.s[k];
          if (v === 'player' || v === 'ai' || v === 'ai2') return v;
        }
      }
      return 'player';
    }

    _shuffle(array) {
      return window.AdventureDeck.shuffle(array);
    }

    _refillPile(owner) {
      if (owner === 'ai' || owner === 'ai2') this._syncNpcSharedPile();
      const pile = this._pile(owner);
      if (!pile || !pile.discard.length) return false;
      const lowNpcDeck = (owner === 'ai' || owner === 'ai2') && pile.deck.length < 3;
      if (pile.deck.length && !lowNpcDeck) return false;
      // The active table top is physically stored as the last discard card,
      // but it must stay on the table while the rest of the discard pile is
      // recycled. Temporarily hold it out of the shuffle and put it back.
      const topOwner = this.tableTopOwner || (this.s && this.s.discardTopOwner);
      const sharedNpc = (owner === 'ai' || owner === 'ai2') && (topOwner === 'ai' || topOwner === 'ai2');
      const last = pile.discard[pile.discard.length - 1];
      const activeTop = this.s && this.s.discardTop &&
        (topOwner === owner || sharedNpc) && this._sameCard(last, this.s.discardTop)
        ? pile.discard.pop()
        : null;
      if (!pile.discard.length) {
        if (activeTop) pile.discard.push(activeTop);
        return false;
      }
      // 用反向循环，因为 splice 会缩短数组长度，正向循环会跳过元素
      for (let i = pile.discard.length - 1; i >= 0; i--) {
        const card = pile.discard[i];
        if (card.isBlack || card.isWhite) delete card.chosenColor;
      }
      pile.deck.push(...pile.discard.splice(0, pile.discard.length));
      if (activeTop) pile.discard.push(activeTop);
      this._shuffle(pile.deck);
      this.emit('desc', lowNpcDeck
        ? 'NPC牌库少于3张，弃牌库已洗回NPC牌库'
        : (owner === 'player' ? '玩家' : 'NPC') + '牌库已空，各自弃牌库洗回牌堆');
      return true;
    }

    _drawInitialTableCard() {
      const pile = this._pile('player');
      if (!pile) return null;
      this._refillPile('player');
      const attempts = pile.deck.length;
      for (let i = 0; i < attempts; i++) {
        const card = pile.deck.pop();
        if (!card) return null;
        if (!card.isBlack && !card.isWhite) {
          pile.discard.push(card);
          return card;
        }
        pile.deck.unshift(card);
      }
      const fallback = pile.deck.pop() || null;
      if (fallback) pile.discard.push(fallback);
      return fallback;
    }

    draw(owner, count, animated = false) {
      const key = owner;
      if (key === 'ai' || key === 'ai2') this._syncNpcSharedPile();
      const pile = this._pile(key);
      if (!pile) return [];
      const cards = [];
      while (count-- > 0) {
        // The two monsters draw from one shared pile. Refill it before every
        // card when fewer than three cards remain, so a batch draw cannot
        // bypass the low-deck rule after its first card.
        this._refillPile(key);
        if (!pile.deck.length) break;
        const card = pile.deck.pop();
        pile.hand.push(card);
        cards.push(card);
      }
      if (animated && cards.length && !this._suppressDrawAnim) {
        this.emit('draw', `${key === 'player' ? '玩家' : 'NPC'}从自己的牌库抽${cards.length}张牌`, null, { who: key, count: cards.length });
      }
      this._checkInvariants('draw');
      return cards;
    }

    refillDeckIfNeeded(owner) {
      return this._refillPile(this._activeOwner(owner));
    }

    discardToBottom(card, owner) {
      if (!card) return;
      const targetOwner = card.borrowedFrom || (window.AdventureDeck.isForeignNpcCard(card) ? 'ai' : this._activeOwner(owner));
      const pile = this._pile(targetOwner);
      if (!pile) return;
      const saved = clone(card);
      if (saved.isBlack || saved.isWhite) delete saved.chosenColor;
      pile.discard.push(saved);
      this._checkInvariants('discard');
    }

    iceSeal(actor, options) {
      if (!actor?.gasMask) return super.iceSeal(actor, options);
    }

    applyHypnosis(actor, options) {
      if (!actor?.gasMask) return super.applyHypnosis(actor, options);
    }

    legal(card, defend = false) {
      return (!!card && !defend && this._resetCard === card) || super.legal(card, defend);
    }

    setDiscardTop(card, owner) {
      const nextOwner = card && card.borrowedFrom ? card.borrowedFrom : this._activeOwner(owner);
      if (this._skipNextDiscardTop) {
        // A black-card color choice temporarily returns the staged card to the
        // hand before resuming play. It is already in the discard pile from
        // the staging pass, so only refresh the table reference here.
        this._skipNextDiscardTop = false;
        this.s.discardTop = clone(card);
        this.tableTopOwner = nextOwner;
        this.s.discardTopOwner = nextOwner;
        this.s.diceRoll = null;
        this._checkInvariants('setDiscardTop');
        return;
      }
      if (this.s.discardTop) {
        this.s.previousTableCard = { card: clone(this.s.discardTop), owner: this.tableTopOwner || this.s.discardTopOwner };
      }
      const pile = this._pile(nextOwner);
      if (card && pile) {
        // The table top is also the newest card in its owner's discard pile.
        // Keep the chosen color on this active card; it is needed for legality
        // checks until another card replaces it.
        const saved = clone(card);
        pile.discard.push(saved);
        this.s.discardTop = clone(saved);
      } else {
        this.s.discardTop = null;
      }
      this.tableTopOwner = nextOwner;
      this.s.discardTopOwner = nextOwner;
      this.s.diceRoll = null;
      if (card && card.isBlack && nextOwner === 'player') {
        for (const key of ['ai', 'ai2']) {
          const opponent = this.s[key];
          if (!opponent || !opponent.alive) continue;
          const def = this._getAdventureMod(this.name(opponent));
          if (def && typeof def.onOpponentBlackCard === 'function') def.onOpponentBlackCard(this, opponent);
        }
      }
      const actor = this.s.defOwner || this.s.atkOwner;
      const bombOwner = actor === 'ai2' ? 'ai2' : actor === 'ai' ? 'ai' : null;
      if (bombOwner) this._markBombPlay(bombOwner);
      this._checkInvariants('setDiscardTop');
    }

    _shuffleDiscardIntoDeck(owner) {
      const key = this._activeOwner(owner);
      const pile = this._pile(key);
      if (!pile || !pile.discard.length) return;
      // 用反向循环，因为 splice 会缩短数组长度，正向循环会跳过元素
      for (let i = pile.discard.length - 1; i >= 0; i--) {
        const card = pile.discard[i];
        if (card.isBlack || card.isWhite) delete card.chosenColor;
      }
      pile.deck.push(...pile.discard.splice(0, pile.discard.length));
      this._shuffle(pile.deck);
      this._checkInvariants('shuffle');
    }

    reveal(desc, owner) {
      const key = this._activeOwner(owner);
      const pile = this._pile(key);
      if (!pile) return null;
      this._refillPile(key);
      const card = pile.deck.pop();
      if (!card) return null;
      this.s.revealCards = [clone(card)];
      this.emit('reveal', desc, card, { who: key, from: 'deck' });
      return card;
    }

    fillHands(isPlayerPhase) {
      // Adventure mode recycles an NPC discard pile as soon as its draw pile
      // drops below three cards.  Do this before calculating the hand refill,
      // so a full hand cannot postpone the recycle until a later draw.
      this._refillPile('ai');
      this.draw('player', this._drawNeedWithIceSeal('player', Math.max(0, this.getHandLimit('player') - this.h.player.length)), true);
      this.draw('ai', this._drawNeedWithIceSeal('ai', Math.max(0, this.getHandLimit('ai') - this.piles.ai.hand.length)), true);
      if (isPlayerPhase) this.emit('desc', '回合结束：玩家与NPC分别从自己的牌库补牌');
    }

    fillHands1v2(includePlayer = false) {
      if (this.s && this.s.isAdventure && this.piles) {
        // Both monsters share one NPC deck/discard pile.  Recycle it once at
        // the start of the refill phase, even when both hands are already at
        // their limits, so the low-deck rule is deterministic and visible.
        this._syncNpcSharedPile();
        this._refillPile('ai');
        if (includePlayer) {
          this.draw('player', this._drawNeedWithIceSeal('player', Math.max(0, this.getHandLimit('player') - this.h.player.length)), true);
          if (this.s.is1v2 && this.s.challengeRefillAvailable && !this.s.challengeRefillUsed) {
            this.s.challengeRefillUsed = true;
            this.s.challengeRefillAvailable = false;
          }
        }
        for (const key of ['ai', 'ai2']) {
          if (!this.s[key] || !this.s[key].alive) continue;
          const pile = this._pile(key);
          if (!pile) continue;
          this.draw(key, this._drawNeedWithIceSeal(key, Math.max(0, this.getHandLimit(key) - pile.hand.length)), true);
        }
        this.emit('desc', '冒险模式：存活NPC从共享牌库补牌');
        return;
      }
      return super.fillHands1v2(includePlayer);
    }

    fillAIHands1v2() {
      if (this.s && this.s.isAdventure && this.piles) {
        for (const key of ['ai', 'ai2']) {
          if (!this.s[key] || !this.s[key].alive) continue;
          const pile = this._pile(key);
          if (!pile) continue;
          while (pile.hand.length > this.getHandLimit(key)) {
            let worst = 0;
            for (let i = 1; i < pile.hand.length; i++) {
              if (pile.hand[i].value < pile.hand[worst].value) worst = i;
            }
            const card = pile.hand.splice(worst, 1)[0];
            this.discardWithEvent(card, key, { handIndex: worst, desc: this.s[key].name + '手牌超限，弃掉' + this.cardText(card) });
          }
          this.draw(key, Math.max(0, this.getHandLimit(key) - pile.hand.length), true);
        }
        this.emit('desc', '冒险模式：存活NPC按各自手牌上限补牌');
        return;
      }
      return super.fillAIHands1v2();
    }

    trimAI() {
      while (this.h.ai.length > this.getHandLimit('ai')) {
        const index = this.chooseAIDiscard(this.h.ai);
        const card = this.h.ai.splice(index, 1)[0];
        this.discardWithEvent(card, 'ai', { handIndex: index, desc: `NPC手牌超限，弃掉${this.cardText(card)}` });
      }
    }

    escapeAdventureOpponent(owner) {
      if (!this.s || !this.s.isAdventure || owner === 'player') return;
      this.s.opponentEscaped = owner;
      this.emit('desc', '日光鬣蜥脱离战斗，房间已探索，无奖励');
    }

    state() {
      if (this.s && this.piles) {
        this.s.isAdventure = true;
        this.s.discardTopOwner = this.tableTopOwner;
        this.s.playerDeckCount = this.piles.player.deck.length;
        this.s.playerDiscardCount = this.piles.player.discard.length;
        this.s.aiDeckCount = this.piles.ai.deck.length;
        this.s.aiDiscardCount = this.piles.ai.discard.length;
        this.s.aiHandCount = this.piles.ai.hand.length;
        this.s.aiHand = this.piles.ai.hand;
        if (this.piles.ai2) {
          this.s.ai2DeckCount = this.piles.ai2.deck.length;
          this.s.ai2DiscardCount = this.piles.ai2.discard.length;
          this.s.ai2HandCount = this.piles.ai2.hand.length;
          this.s.ai2Hand = this.piles.ai2.hand;
        }
        if (this.adventureCurrency) {
            this.s.adventureGold = this.adventureCurrency.gold || 0;
            this.s.adventureBeastTokens = Object.assign({}, this.adventureCurrency.tokens);
            this.s.adventureBeastTotal = this.adventureCurrency.totalBeastTokens ? this.adventureCurrency.totalBeastTokens() : 0;
        }
        // Mirror the persistent adventure inventory into the combat snapshot.
        // This keeps the 1v2 combat UI independent from the map sidebar and
        // also makes resource rendering resilient while a combat session is
        // being restored.
        let adventureSnapshot = null;
        if (this._adventureEngine) {
          if (typeof this._adventureEngine.snapshot === 'function') {
            adventureSnapshot = this._adventureEngine.snapshot();
          } else if (this._adventureEngine.s) {
            // Test battles can be restored from a lightweight engine state
            // object rather than the live map engine.
            const advState = this._adventureEngine.s;
            adventureSnapshot = {
              consumables: advState.consumables || [],
              accessories: advState.accessories || [],
              consumableSlots: advState.consumableSlots || 6,
              currency: advState.currency || null
            };
          }
        }
        if (adventureSnapshot) {
          this.s.adventureConsumables = adventureSnapshot.consumables || [];
          this.s.adventureAccessories = adventureSnapshot.accessories || [];
          this.s.adventureConsumableSlots = adventureSnapshot.consumableSlots || 6;
          if (adventureSnapshot.currency) {
            this.s.adventureGold = adventureSnapshot.currency.gold ?? this.s.adventureGold ?? 0;
            this.s.adventureBeastTokens = Object.assign({}, adventureSnapshot.currency.tokens || this.s.adventureBeastTokens || {});
          }
        }
        if (this.s.lootTokenBalance) {
          this.s.adventureBeastTokens = { ...this.s.lootTokenBalance };
          this.s.adventureBeastTotal = Object.values(this.s.lootTokenBalance).reduce((a, b) => a + b, 0);
        }
        this.s.demonPactAvailable = !!(this._hasAccessory('DemonPact') &&
          this.s.player.hp > 3 &&
          (this.s.phase === 'PLAYER_PLAY' || this.s.phase === 'PLAYER_DEFEND') &&
          !this.s.busy && !this.s.needColorChoice &&
          (this.s.phase === 'PLAYER_PLAY'
            ? this._demonPactPlayTurn !== this.s.turn
            : this._demonPactDefendAttack !== this.s.pendingAttack));
      }
      const view = super.state();
      view.reserveCards = (this.s && this.s.reserveCards) || [];
      view.legalReserve = view.reserveCards.map(card => {
        if (!this.s || this.s.needColorChoice || !['PLAYER_PLAY', 'PLAYER_DEFEND'].includes(this.s.phase)) return false;
        return !!this.legal(card, this.s.phase === 'PLAYER_DEFEND');
      });
      // In adventure mode the current table top is already part of the
      // player's physical discard pile, so do not add a virtual +1 here.
      if (this.piles && this.piles.player) {
        view.discard = this.piles.player.discard.length;
        view.discardBottomCount = this.piles.player.discard.length;
      }
      return view;
    }

    _settleTableTop() {
      if (!this.s || !this.s.discardTop) return;
      // The current top is already the last card in its owner's discard pile.
      // Only clear the table reference when the room ends; do not append it a
      // second time.
      this.s.discardTop = null;
      this.tableTopOwner = null;
      this.s.discardTopOwner = null;
    }

    finishAdventureBattle() {
      if (this.s?.pendingRedFlagJudgment) this.finishJudgmentPresentation();
      // 1v1 没有中途出局回调，胜利结算时补做一次唯一掉落判定；1v2
      // 的出局回调已即时处理，下面的兜底只会命中未处理的怪物。
      if (this.s && this.s.isAdventure && this.s.player && this.s.player.alive) {
        if (this.s.is1v2) {
          for (const key of ['ai', 'ai2']) {
            if (this.s[key] && !this.s[key].alive) this._resolveAdventureTrophyDrop(key);
          }
        } else if (this.s.ai && !this.s.ai.alive) {
          this._resolveAdventureTrophyDrop('ai');
        }
      }
      clearTimeout(this.timer);
      this._settleTableTop();
      this._syncMagazineReserveToAdventure();

      // A borrowed monster card never becomes part of the player's persistent
      // collection. If it was still in the hand/deck when the room ended,
      // return it to the monster's discard pile before resetting NPC cards.
      for (const list of [this.piles.player.deck, this.piles.player.hand, this.piles.player.discard]) {
        for (let i = list.length - 1; i >= 0; i--) {
          const card = list[i];
          if (!card || !card.borrowedFrom) continue;
          list.splice(i, 1);
          const owner = this._pile(card.borrowedFrom);
          if (owner) owner.discard.push(clone(card));
        }
      }

      const is1v2 = !!this.piles.ai2;
      const allHands = is1v2
        ? [...this.piles.ai.hand, ...this.piles.ai2.hand]
        : [...this.piles.ai.hand];
      const npcCards = [
        ...this.piles.ai.deck,
        ...allHands,
        ...this.piles.ai.discard
      ].map(card => {
        const saved = clone(card);
        if (saved.isBlack || saved.isWhite) delete saved.chosenColor;
        return saved;
      });
      this._shuffle(npcCards);
      this.piles.ai.deck.splice(0, this.piles.ai.deck.length, ...npcCards);
      this.piles.ai.hand.splice(0, this.piles.ai.hand.length);
      if (is1v2) this.piles.ai2.hand.splice(0, this.piles.ai2.hand.length);
      this.piles.ai.discard.splice(0, this.piles.ai.discard.length);

      delete this.s.player.gasMask;
      this._checkInvariants('finishAdventureBattle');
      return {
        defeatedMonsterNames: ['ai', 'ai2'].map(key => this.s[key])
          .filter(opponent => opponent && !opponent.alive).map(opponent => opponent.name),
        playerState: clone(this.s.player),
        playerPile: clone({
          deck: this.piles.player.deck,
          hand: this.piles.player.hand,
          discard: this.piles.player.discard,
          handLimit: this.piles.player.handLimit
        }),
        discardTop: null,
        discardTopOwner: null,
        npcResetCount: this.piles.ai.deck.length,
        trophyDrops: Array.isArray(this.s.trophyDrops) ? this.s.trophyDrops.slice() : [],
        trophyRolls: clone(this.s.trophyRolls) || [],
        lootTokenBalance: clone(this.s.lootTokenBalance) || null,
        magazineReserve: clone((this.s.reserveCards || []).slice(0, MAGAZINE_RESERVE_MAX))
      };
    }

   defend(skip = false) {
      this._flameFistTriggeredForDefense = false;
      return super.defend(skip);
    }

    // 1v2 的 dispatch 会直接调用 defend1v2，绕过上面的 defend 包装。
    defend1v2(skip = false) {
      this._flameFistTriggeredForDefense = false;
      return super.defend1v2(skip);
    }

    settlePreparedHit(attacker, target, pending) {
      const attack = this.s.pendingAttack;
      if (target === this.s.player && attack && !attack.erased) {
        if (attack.barrier) pending = { ...pending, damage: Math.min(2, pending.damage) };
        if (attacker?.alive && this.s.atkCard?.isNumberCard && !attack.thornCounter && this._hasAccessory('ThornArmor')) {
          attack.thornCounter = true;
          this._flashAccessory('ThornArmor');
          (this.s.queuedCounterHits ||= []).push({ attackerKey: 'player', targetKey: this._who(attacker), damage: 1 });
        }
      }
      return super.settlePreparedHit(attacker, target, pending);
    }

    counterAttack(attacker, target, damage, opts) {
      if (this.s && this.s.phase === 'PLAYER_DEFEND' && attacker === this.s.player && Number(damage) > 0) {
        this._tryFlameFistOnDefend(target);
      }
      return super.counterAttack(attacker, target, damage, opts);
    }

    _accessoryCount(name) {
      const eng = this._adventureEngine;
      return eng && typeof eng.accessoryCount === 'function' ? eng.accessoryCount(name) : 1;
    }

    useDemonPact() {
      if (!this.s || !this.s.isAdventure) return this.state();
      if (!this._hasAccessory('DemonPact')) return this.state();
      const phase = this.s.phase;
      if (phase !== 'PLAYER_PLAY' && phase !== 'PLAYER_DEFEND') {
        this.emit('desc', '恶魔契约只能在选牌阶段使用');
        return this.state();
      }
      if (phase === 'PLAYER_PLAY') {
        if (this._demonPactPlayTurn === this.s.turn) {
          this.emit('desc', '本回合已使用过恶魔契约');
          return this.state();
        }
      } else {
        if (this._demonPactDefendAttack === this.s.pendingAttack) {
          this.emit('desc', '本阶段已使用过恶魔契约');
          return this.state();
        }
      }
      if (this.s.player.hp <= 3) {
        this.emit('desc', '生命值不足3点，无法使用恶魔契约');
        return this.state();
      }
      if (phase === 'PLAYER_PLAY') {
        this._demonPactPlayTurn = this.s.turn;
      } else {
        this._demonPactDefendAttack = this.s.pendingAttack;
      }
      this._flashAccessory('DemonPact');
      this.hurt(this.s.player, 3);
      this.emit('desc', '恶魔契约：自伤3点生命');
      const drawn = this.draw('player', 1, true);
      if (drawn.length) this.emit('desc', '恶魔契约：抽取1张牌');
      else this.emit('desc', '恶魔契约：牌库已空，未能抽牌');
      this.check();
      return this.state();
    }

    _canUseBindNow() {
      if (!this.s || !this.s.isAdventure) return false;
      if (this.s.phase !== 'PLAYER_PLAY') return false;
      if (this.s.busy) return false;
      if (this.s.needColorChoice) return false;
      if (this.s.bindUsedThisTurn) return false;
      return true;
    }

    startAITurn() {
      if (this.s && this.s.isAdventure && this.s.is1v2) {
        const playerAlive = this.s.player && this.s.player.hp > 0;
        const npcAlive = (this.s.ai && this.s.ai.hp > 0) || (this.s.ai2 && this.s.ai2.hp > 0);
        if (!playerAlive || !npcAlive) {
          this.check();
          return this.state();
        }
      }
      const skipped = this._trySkipBoundOpponentTurn();
      if (skipped) return skipped;
      // Opening first-strike: refill NPC only; skip player hand fill and the
      // 1v2 opening burn tick that normally runs when ending a player turn.
      if (this.s && this.s.isAdventure && this.s.skipOpeningPlayerFill) {
        this.s.skipOpeningPlayerFill = false;
        if (this.s.is1v2) {
          this.fillHands1v2(false);
          this.check();
          if (this.s.phase === 'GAME_OVER') return this.state();
          this.s.currentAITarget = this.s.ai.alive ? 0 : 1;
          const key = this._curAI();
          this.s.phase = key === 'ai2' ? 'AI2_TURN' : 'AI_TURN';
          this.s.busy = true;
          this.s.activeAttacker = key;
          this.s.forceEndAITurn = false;
          this.s.pendingAIContinue = null;
          this.s.pendingAttack = null;
          this.s.atkCard = this.s.defCard = null;
          this.s.atkOwner = this.s.defOwner = null;
          this.s.selectedCards = [];
          this.s.aiTurnStarted = false;
          this.s.aiHasPlayed = false;
          this.s.attackTarget = null;
          this.later(() => this.aiTurn1v2());
          return this.check();
        }
        this.draw('ai', Math.max(0, this.getHandLimit('ai') - this.h.ai.length), true);
        this.s.phase = 'AI_TURN';
        this.s.busy = true;
        this.s.activeAttacker = 'ai';
        this.s.forceEndAITurn = false;
        this.s.pendingAIContinue = null;
        this.s.atkCard = this.s.defCard = null;
        this.s.atkOwner = this.s.defOwner = null;
        this.s.selectedCards = [];
        this.later(() => this.aiTurn());
        return this.check();
      }
      return super.startAITurn();
    }

    _lordStartNextAI() {
      const skipped = this._trySkipBoundOpponentTurn();
      return skipped || super._lordStartNextAI();
    }

    _trySkipBoundOpponentTurn() {
      // Challenge rooms alternate opponents using the lord turn order. The
      // visible attack target may have changed since the item was used.
      let nextOpponent = 'ai';
      if (this.s && this.s.is1v2) {
        nextOpponent = this.s.isLord && this.s.lordPlayerTargetIdx === 1 ? 'ai2' : 'ai';
        if (!this.s[nextOpponent] || !this.s[nextOpponent].alive) {
          nextOpponent = nextOpponent === 'ai' ? 'ai2' : 'ai';
        }
      }
      const bound = this.s && this.s[nextOpponent];
      if (this.s && this.s.isAdventure && bound && bound.alive && bound.bindMark) {
        const status = window.FurryGame && window.FurryGame.StatusService;
        if (status) status.set(bound, 'bind', false); else bound.bindMark = false;
        if (typeof this._clearAllAdventureDefendPhaseMocks === 'function') this._clearAllAdventureDefendPhaseMocks();
        this.s.pendingHypnosisPromote = 'player';
        this.s.phase = 'PLAYER_PLAY';
        this._energyShieldAppliedThisTurn = false;
        const hands = this.handCounts();
        this.silentDraws(function () {
          if (this.s.is1v2) this.fillHands1v2(true); else this.fillHands(true);
          if (this.s.isLord) this.settleBurn(this.s.player);
          this.turnStart('player');
          this._tryEnergyShieldOnAttack();
        });
        this.s.bindUsedThisTurn = false;
        this.s.phase = 'PLAYER_PLAY';
        this.s.busy = false;
        this.s.activeAttacker = 'player';
        this.s.hasPlayedThisTurn = false;
        this.s.pendingAttack = null;
        this.s.pendingAIContinue = null;
        this.s.pendingAIBridge = null;
        this.s.forceEndAITurn = false;
        this.s.atkCard = this.s.defCard = null;
        this.s.atkOwner = this.s.defOwner = null;
        this.s.aiTurnStarted = this.s.aiHasPlayed = false;
        this.s.turn++;
        this.emit('desc', '捆缚：跳过' + bound.name + '本次进攻，清除标记，玩家再进行一次进攻');
        this.emitDrawDiff(hands);
        return this.check();
      }
      return null;
    }

    _onAttackSkillRelease(actor) {
      const missed = super._onAttackSkillRelease(actor);
      if (actor === this.s.player) this._freezeLaserSkillMissed = missed;
      return missed;
    }

    _tryEnergyShieldOnAttack() {
      if (!this.s || !this.s.isAdventure) return;
      if (this.s.phase !== 'PLAYER_PLAY') return;
      if (this._energyShieldAppliedThisTurn) return;
      if (!this._hasAccessory('EnergyShield')) return;
      this._energyShieldAppliedThisTurn = true;
      const def = window.AdventureRegistry && window.AdventureRegistry.getItem('EnergyShield');
      const perShield = (def && def.onAttackStartGuard) || 1;
      const guard = perShield * this._accessoryCount('EnergyShield');
      this._flashAccessory('EnergyShield');
      this.addGuard(this.s.player, guard);
    }

    aiAttackScore(c, top) {
      const strat = window.AdventureNpcStrategy;
      if (this.s && this.s.isAdventure && strat && typeof strat.itemAttackScore === 'function') {
        const itemScore = strat.itemAttackScore(c);
        if (itemScore != null) return itemScore;
      }
      return super.aiAttackScore(c, top);
    }

    aiTurn() {
      const result = super.aiTurn();
      this._tryGoblinPassive();
      return result;
    }

    _tryGoblinPassive() {
      if (!this.s || !this.s.isAdventure) return;
      if (this.s.atkOwner !== 'ai' && this.s.atkOwner !== 'ai2') return;
      const c = this.s.atkCard;
      if (!c || !c.isNumberCard || c.value !== 1) return;
      const attacker = this.s[this.s.atkOwner] || this.s.ai;
      if (this.name(attacker) !== 'DungeonGoblin') return;
      const stage = attacker.encounterStage || this.s.adventureStage || 1;
      const advEngine = this._adventureEngine;
      if (!advEngine) return;
      if (stage >= 3) {
        const gold = advEngine.s.currency && advEngine.s.currency.gold;
        if (gold > 0) {
          const spent = Math.min(2, gold);
          advEngine.s.currency.gold -= spent;
          this.emit('desc', '城堡哥布林被动：玩家损失' + spent + '金币');
        }
      }
    }

    hurt(x, n, kind = false, opts = {}) {
      if (kind === 'poison' && x && this.s && this.s.isAdventure) {
        const registry = window.AdventureRegistry;
        const mod = registry && (registry.getMonster(this.name(x)) || registry.getBoss(this.name(x)));
        if (mod && mod.poisonImmune) {
          const last = this.events && this.events[this.events.length - 1];
          if (last && last.type === 'poisonSettle' && last.who === this._who(x)) {
            last.desc = '[中毒]免疫';
            last.amount = 0;
            last.hpAfter = last.hpBefore;
          }
          this.emit('desc', x.name + '免疫[中毒]伤害，中毒标记保留');
          return 0;
        }
      }
      // 保留 silent 等选项，避免流血结算在合并飘字之外又产生一条重复伤害事件。
      const beforeHp = x && Number(x.hp);
      super.hurt(x, n, kind, opts);
      this._tryRevivalCross(x, beforeHp);
      this._tryDesertSobekFertility(x, beforeHp);
      this._tryCinderPhoenixRevival(x, beforeHp);
    }

    _tryCinderPhoenixRevival(entity, beforeHp) {
      if (!this.s || !this.s.isAdventure || !entity || (entity !== this.s.ai && entity !== this.s.ai2)) return;
      if (this.name(entity) !== 'VolcanoCinderPhoenix' || !(beforeHp > 0) || entity.hp > 0 || entity.cinderPhoenixRevived) return;
      entity.cinderPhoenixRevived = true;
      const heal = Math.min(15, Number(entity.maxHp) || 15);
      this.heal(entity, heal, 'passive');
      entity.alive = entity.hp > 0;
      const owner = entity === this.s.ai2 ? 'ai2' : 'ai';
      const hand = this.h && this.h[owner] || [];
      const refill = Math.max(0, 4 - hand.length);
      if (refill) this.draw(owner, refill, true);
      this.emit('desc', '余烬凤凰第一次被击败后重燃：恢复至15❤️，手牌补至4张（手牌上限仍为3）');
    }

    _consumeAccessory(name) {
      const eng = this._adventureEngine;
      if (!eng || !eng.s || !Array.isArray(eng.s.accessories)) return false;
      const idx = eng.s.accessories.indexOf(name);
      if (idx < 0) return false;
      eng.s.accessories.splice(idx, 1);
      if (typeof eng._syncBeastCap === 'function') eng._syncBeastCap();
      if (typeof eng._syncHandLimit === 'function') eng._syncHandLimit();
      if (eng.s.playerPile && this.piles && this.piles.player) {
        this.piles.player.handLimit = eng.s.playerPile.handLimit;
        this.s.handLimit = eng.s.playerPile.handLimit;
      }
      if (window.AdventureSave && typeof window.AdventureSave.save === 'function') {
        window.AdventureSave.save(eng);
      }
      return true;
    }

    _tryRevivalCross(entity, beforeHp) {
      if (!this.s || !this.s.isAdventure) return;
      if (!entity || entity !== this.s.player) return;
      if (!(beforeHp > 0) || entity.hp > 0) return;
      if (!this._hasAccessory('RevivalCross')) return;
      const def = window.AdventureRegistry && window.AdventureRegistry.getItem('RevivalCross');
      const healAmt = Math.max(1, Number(def && def.onLethalHeal) || 10);
      this._flashAccessory('RevivalCross');
      this._consumeAccessory('RevivalCross');
      // Lethal damage already set hp to 0 / alive false; heal then re-mark alive.
      this.heal(entity, healAmt, 'passive');
      entity.alive = entity.hp > 0;
      this.emit('desc', '复活十字：恢复' + healAmt + '点生命，配饰损坏消失');
    }

    // DesertSobek 被动[丰饶]：致死时若有[茂盛]，清除所有 buff，血量回到 10。
    _tryDesertSobekFertility(entity, beforeHp) {
      if (!this.s || !this.s.isAdventure) return;
      if (!entity || (entity !== this.s.ai && entity !== this.s.ai2)) return;
      if (!(beforeHp > 0) || entity.hp > 0) return;
      if (this.name(entity) !== 'DesertSobek') return;
      if (!((entity.lush || 0) > 0)) return;
      if (typeof this.clearDebuffs === 'function') this.clearDebuffs(entity);
      if (typeof this.clearPositiveBuffs === 'function') this.clearPositiveBuffs(entity);
      else {
        entity.guard = 0; entity.fly = 0; entity.harden = 0; entity.crit = 0; entity.lush = 0;
        entity.parasite = 0; entity.diving = false;
        entity.chaos_red = false; entity.chaos_yellow = false;
        entity.chaos_blue = false; entity.chaos_green = false;
      }
      const reviveHp = Math.min(10, entity.maxHp || 10);
      entity.hp = reviveHp;
      entity.alive = true;
      const who = this._who ? this._who(entity) : (entity === this.s.ai2 ? 'ai2' : 'ai');
      this.emit('buff', '[丰饶]复活', null, { who, kind: 'fertility', stacks: 1 });
      this.emit('desc', '[丰饶]：清除所有buff，恢复至10点生命');
    }

    afterAttack() {
      if (this.s && this.s.is1v2 && Object.prototype.hasOwnProperty.call(this.s, '_restoreAttackTargetAfterBorrowedSkill')) {
        this.s.attackTarget = this.s._restoreAttackTargetAfterBorrowedSkill;
        delete this.s._restoreAttackTargetAfterBorrowedSkill;
      }
      this._freezeLaserAppliedThisAttack = false;
      this._freezeLaserSkillMissed = false;
      if (this.s) this.s.pendingPurifyCrystal = null;
      return super.afterAttack();
    }

    _returnBorrowedCardsFromHand() {
      if (!this.h || !Array.isArray(this.h.player)) return 0;
      let returned = 0;
      for (let i = this.h.player.length - 1; i >= 0; i--) {
        const card = this.h.player[i];
        if (!card || !card.borrowedFrom) continue;
        this.h.player.splice(i, 1);
        this.discardWithEvent(card, card.borrowedFrom, {
          from: 'hand', destination: 'npc-discard',
          desc: '进攻回合结束：借用的怪物牌归还' + (card.borrowedMonsterName || 'NPC') + '弃牌堆'
        });
        returned++;
      }
      return returned;
    }

    endTurn() {
      this._returnBorrowedCardsFromHand();
      return super.endTurn();
    }

    confirmDiscard() {
      const result = super.confirmDiscard();
      this._returnBorrowedCardsFromHand();
      return result;
    }

    playBorrowedMonsterCard(card) {
      const sourceKey = card.borrowedFrom || (this.s.is1v2 ? (this.s.attackTarget || 'ai') : 'ai');
      const monster = this.s[sourceKey];
      if (!monster || !monster.alive) return this.gateAdventureAttackMod(card, 0, true, false);
      const monsterName = card.borrowedMonsterName || this.name(monster);
      const mod = window.AdventureRegistry && (window.AdventureRegistry.getMonster(monsterName) || window.AdventureRegistry.getBoss(monsterName));
      if (this.s.is1v2) {
        this.s._restoreAttackTargetAfterBorrowedSkill = this.s.attackTarget;
        this.s.attackTarget = sourceKey;
      }
      this.s.borrowedMonsterSkill = true;
      this.s.pendingAttack = this.s.pendingAttack || {};
      this.rememberAttackDebuffs(sourceKey);
      const before = { bleed: monster.bleed || 0, burn: monster.burn || 0, poison: monster.poison || 0, frozen: !!monster.frozen, blind: monster.blind || 0, iceSeal: monster.iceSeal || 0, sandblind: monster.sandblind || 0, thorns: monster.thorns || 0, quicksand: monster.quicksand || 0 };
      try {
        if (mod && typeof mod.attackSkipEffect === 'function') {
          mod.attackSkipEffect(this, this.s.player, monster);
          this.emit('desc', '玩家借用' + monsterName + '技能：跳过防御');
          return this.gateAdventureAttackMod(card, 0, true, false);
        }
        const result = this.effect(monsterName, card.value, card, this.s.player, monster) || { d: 0, skip: false, unblock: false };
        this._deferAttackBuffs(sourceKey, before);
        if (result.immediateBuffs) this._restoreAttackBuffs();
        const damage = Number(result.d) || 0;
        this.emit('desc', '玩家借用' + monsterName + '技能：' + damage + '点伤害' + ((result.skip || result.unblock || damage <= 0) ? '，跳过防御' : ''), card);
        const _pa = this.s.pendingAttack || {};
        return this.gateAdventureAttackMod(card, damage, !!result.skip, !!result.unblock, 0, {
          isDrain: !!(result.isDrain || result.drain),
          aoeTargets: _pa.aoeTargets,
          aoeDamage: _pa.aoeDamage,
          hypothermiaTarget: _pa.hypothermiaTarget,
          hypothermiaAmount: _pa.hypothermiaAmount
        });
      } finally {
        this.s.borrowedMonsterSkill = false;
      }
    }

    gateAdventureAttackMod(card, damage, skip = false, unblock = false, delay = 0, opts = {}) {
      const skillDamage=damage;
      const attackOpts = Object.assign({}, opts, {skillDamage});
      const attackCard = this.s && this.s.atkCard;
      const isSkill = attackCard && (attackCard.isNumberCard || (attackCard.trophyWhite && attackCard.trophyEffect === 'zero'));
      const target = this.s && this.s[this.s.is1v2 ? (this.s.attackTarget || 'ai') : 'ai'];
      if (this.s && this.s.isAdventure && this.s.atkOwner === 'player' && isSkill && !this._freezeLaserSkillMissed && !(Number(damage) > 0) && !(Number(opts.aoeDamage) > 0) && target && target.alive && !this._freezeLaserAppliedThisAttack && this._hasAccessory('FreezeLaser')) {
        this._freezeLaserAppliedThisAttack = true;
        this._flashAccessory('FreezeLaser');
        this.freeze(target);
      }
      if (this.s.charged && damage > 0 && this.s.atkOwner === 'player') {
        this.s.charged = false;
        damage += 6;
        if (attackOpts.aoeDamage > 0) {
          attackOpts.aoeDamage += 6;
          attackOpts.aoeFlatBonus = (attackOpts.aoeFlatBonus || 0) + 6;
        }
        this.emit('desc', '蓄电：伤害+6');
      }
      if (this.s && this.s.isAdventure && damage > 0 && this._hasAccessory('JusticeHammer')) {
        const bonus = this._accessoryCount('JusticeHammer');
        damage += bonus;
        if (attackOpts.aoeDamage > 0) {
          attackOpts.aoeDamage += bonus;
          attackOpts.aoeFlatBonus = (Number(attackOpts.aoeFlatBonus) || 0) + bonus;
        }
        this._flashAccessory('JusticeHammer');
        this.emit('desc', '正义之锤：伤害+' + bonus);
      }
      return super.gateAdventureAttackMod(card, damage, skip, unblock, delay, attackOpts);
    }

    continueAfterAttackMod() {
      return super.continueAfterAttackMod();
    }

    _queueEnvenomedBladePoison(d, card) {
      if (!this.s || !this.s.isAdventure || this.s.atkOwner !== 'player' || !this._hasAccessory('EnvenomedBlade')) return;
      const attackCard = this.s.atkCard || card;
      if (!attackCard || !attackCard.isNumberCard || this.effective(attackCard) !== 'GREEN') return;

      const def = window.AdventureRegistry && window.AdventureRegistry.getItem('EnvenomedBlade');
      const threshold = Math.max(1, Number(def && def.greenAttackPoisonThreshold) || 4);
      const amount = Math.max(1, Number(def && def.onGreenAttackPoison) || 1) * this._accessoryCount('EnvenomedBlade');
      const primaryTarget = this.s.is1v2 ? (this.s.attackTarget || 'ai') : 'ai';
      const targets = new Set();
      if (Number(d) >= threshold && this.s[primaryTarget] && this.s[primaryTarget].alive) targets.add(primaryTarget);

      const attack = this.s.pendingAttack || {};
      if (Number(attack.aoeDamage) >= threshold && Array.isArray(attack.aoeTargets)) {
        for (const key of attack.aoeTargets) {
          if (key !== primaryTarget && this.s[key] && this.s[key].alive) targets.add(key);
        }
      }
      if (!targets.size) return;

      const effects = this.s.pendingSkillStatuses || (this.s.pendingSkillStatuses = []);
      for (const target of targets) {
        effects.push({ target, id: 'poison', method: 'poison', args: [amount], timing: 'afterDamage' });
      }
      this._flashAccessory('EnvenomedBlade');
      this.emit('desc', '淬毒之刃：对命中目标施加' + amount + '层[中毒]');
    }

    _finishAfterCritChoice(d, skip, unblock, card, delay) {
      this._queueEnvenomedBladePoison(d, card);
      if (this._shouldTriggerPurifyCrystal(card)) {
        this.s.pendingDialog = 'purifyCrystal';
        this.s.pendingPurifyCrystal = { damage: d, skip, unblock, card: card, delay };
        this.s.phase = 'PURIFY_CRYSTAL_CHOICE';
        this.s.busy = false;
        return this.check();
      }
      return this._proceedToDefend(d, skip, unblock, card, delay);
    }

    _proceedToDefend(d, skip, unblock, card, delay) {
      if (this._attackWantsDiscardBeforeDefend(card)) {
        const targetKey = this.s.is1v2 ? (this.s.attackTarget || 'ai') : 'ai';
        const hand = this.h[targetKey] || [];
        if (hand.length) {
          let index = this.chooseAIDiscard(hand);
          if (!Number.isInteger(index) || index < 0 || index >= hand.length) index = hand.length - 1;
          const discarded = hand.splice(index, 1)[0];
          if (discarded) {
            this.discardWithEvent(discarded, targetKey, {
              handIndex: index,
              desc: (this.s[targetKey] && this.s[targetKey].name || '对手') + '被强制弃掉' + this.cardText(discarded)
            });
          }
        }
      }
      if (this.s.is1v2) {
        if (d && !skip && !unblock) {
          this.s.phase = 'AI_DEFEND';
          this.s.busy = true;
          this.s.pendingAIDefense = { card: clone(card), damage: d, afterEventId: this.ver };
          if (!this.events.length) return this.acknowledgeEvents(this.ver);
        }
        else { this.s.phase = 'AI_DEFEND'; this.s.busy = true; this.deferSettlement('PLAYER_ATTACK', d, 0); }
        return this.check();
      }
      if (d && !skip && !unblock) {
        this.s.phase = 'AI_DEFEND'; this.s.busy = true;
        this.s.pendingAIDefense = { card: clone(card), damage: d, afterEventId: this.ver };
        if (!this.events.length) return this.acknowledgeEvents(this.ver);
      }
      else {
        this.s.phase = 'AI_DEFEND'; this.s.busy = true;
        this.deferSettlement('PLAYER_ATTACK', d, 0);
      }
      return this.check();
    }

    _shouldTriggerPurifyCrystal(card) {
      if (!this.s || !this.s.isAdventure) return false;
      const count = this._accessoryCount('PurifyCrystal');
      if (count <= 0 || !card) return false;
      const color = this.effective(card);
      if (color === 'BLUE') {}
      else if (color === 'GREEN' && count >= 2) {}
      else return false;
      const opponentKey = this.s.is1v2 ? (this.s.attackTarget || 'ai') : 'ai';
      const opponent = this.s[opponentKey];
      return this._hasPurifyableBuff(this.s.player) || this._hasPurifyableBuff(opponent);
    }

    _hasPurifyableBuff(ch) {
      if (!ch) return false;
      const registry = window.FurryGame && window.FurryGame.StatusRegistry;
      if (registry) return registry.list(ch, def => def.cleanse !== 'never').length > 0;
      return (ch.burn > 0) || (ch.bleed > 0) || ((ch.poison || 0) > 0) || ((ch.blind || 0) > 0) ||
             ((ch.bomb || 0) > 0) || !!ch.frozen || ((ch.iceSeal || 0) > 0) ||
             ((ch.hypothermia || 0) > 0) || (ch.guard > 0) || ((ch.fly || 0) > 0) ||
             ((ch.crit || 0) > 0) || ((ch.lush || 0) > 0) || ((ch.parasite || 0) > 0) ||
             ((ch.thorns || 0) > 0) || ((ch.sandblind || 0) > 0) || !!ch.diving || !!ch.chaos_red ||
             !!ch.chaos_yellow || !!ch.chaos_blue || !!ch.chaos_green;
    }

    choosePurifyCrystal(choice) {
      if (this.s.phase !== 'PURIFY_CRYSTAL_CHOICE' || !this.s.pendingPurifyCrystal) throw Error('当前没有待处理的净化水晶');
      const who = choice && choice.who;
      const kind = choice && choice.kind;
      const opponentKey = this.s.is1v2 ? (this.s.attackTarget || 'ai') : 'ai';
      const target = who === 'opp' ? this.s[opponentKey] : this.s.player;
      const targetLabel = who === 'opp' ? (this.s.is1v2 && opponentKey === 'ai2' ? 'AI2' : '对手') : '玩家';
      const kindLabel = { burn: '灼伤', freeze: '冷冻', bleed: '流血', poison: '中毒', thorns: '荆棘', sandblind: '沙盲', quicksand: '流沙', iceSeal: '冰封', bomb: '定时炸弹', blind: '致盲', hypothermia: '失温', guard: '守护', fly: '飞翔', harden: '硬化', crit: '暴击', lush: '茂盛', parasite: '寄生', diving: '潜水', scorch: '炙热', bloodthirst: '嗜血', bind: '捆缚', chaos_red: '混沌·红', chaos_yellow: '混沌·黄', chaos_blue: '混沌·蓝', chaos_green: '混沌·绿' }[kind] || 'buff';
      this._flashAccessory('PurifyCrystal');
      this.clean(target, false, kind);
      this.emit('desc', '净化水晶：清除' + targetLabel + '一层' + kindLabel);
      const pending = this.s.pendingPurifyCrystal;
      this.s.pendingDialog = null;
      this.s.pendingPurifyCrystal = null;
      if (typeof this._flushPendingKnightChaos === 'function') this._flushPendingKnightChaos();
      return this._proceedToDefend(pending.damage, pending.skip, pending.unblock, pending.card, pending.delay);
    }

    endAi1v2() {
      this.s.bindUsedThisTurn = false;
      return super.endAi1v2();
    }

    endAi() {
      this.finishJudgmentPresentation();
      this.trimAI();
      if (typeof this.settleBurn === 'function') this.settleBurn(this.s.ai);
      else if (this.s.ai.burn) {
        let dmg = this.s.ai.burn;
        const keep = !!this.s.ai.scorch;
        const status = window.FurryGame && window.FurryGame.StatusService;
        if (!keep) {
          if (status) status.remove(this.s.ai, 'burn', 1); else this.s.ai.burn--;
        }
        if (this.name(this.s.ai) !== 'Leon') {
          this.emit('burnSettle', keep ? `[灼伤]🗡️${dmg}（[炙热]不消退）` : `[灼伤]🗡️${dmg}，层数-1`, null, { who: 'ai', target: 'ai', amount: dmg, kind: 'burn', scorch: keep });
          this.s.ai.hp = Math.max(0, this.s.ai.hp - dmg);
          this.s.ai.alive = this.s.ai.hp > 0;
        }
      }
      this.s.turn++;
      this.s.phase = 'PLAYER_PLAY';
      this.s.busy = false;
      this.s.activeAttacker = 'player';
      this.s.pendingAttack = null;
      this.s.pendingAIBridge = null;
      this.s.pendingAIContinue = null;
      this.s.forceEndAITurn = false;
      this.s.attackDebuffSnapshot = null;
      this.s.atkCard = this.s.defCard = null;
      this.s.atkOwner = this.s.defOwner = null;
      this.s.revealCards = [];
      this._initTrophyLootState();
      this.s.hasPlayedThisTurn = false;
      this.s.aiTurnStarted = false;
      this.s.aiHasPlayed = false;
      this.s.bindUsedThisTurn = false;
      this._energyShieldAppliedThisTurn = false;
      // The NPC just finished attacking; turnStart consumes this phase marker.
      this.s.pendingHypnosisPromote = 'ai';
      const hands = this.handCounts();
      this.silentDraws(function () {
        this.fillHands(false);
        this.turnStart('player');
        this._tryEnergyShieldOnAttack();
      });
      this.emitDrawDiff(hands);
      this.check();
    }

    dispatch(method, params = {}) {
      if (method === 'selectAdventureBattle') return this.startAdventure(params);
      if (method === 'selectAdventureBattle1v2') return this.startAdventure1v2(params);
      if (method === 'finishAdventureBattle') return this.finishAdventureBattle();
      if (method === 'useActiveAccessory') return this.useActiveAccessory(params.name);
      if (method === 'resolveAttackModChoice' && params.bloodWhetstone) {
        if (!this._hasAccessory('BloodWhetstone') || this.s.player.hp <= 3 || this.s.phase !== 'ATTACK_MOD_CHOICE' ||
            !this.s.pendingAttackMod || !(this.s.pendingAttack?.damage > 0) || this.s.pendingAttack.attackModifier) throw Error('无法使用血色磨刀石');
        this.hurt(this.s.player, 3);
        this._flashAccessory('BloodWhetstone');
        return this.resolveAttackModChoice({ bonus: 5 });
      }
      if (method === 'useAdventureCombatItem') {
        const choice = params.choices != null ? params.choices : (params.choice || null);
        return this.useAdventureCombatItem(params.itemIndex || 0, choice);
      }
      if (method === 'selectReserveCard') {
        if (!this.s || this.s.busy || this.s.needColorChoice || !['PLAYER_PLAY','PLAYER_DEFEND'].includes(this.s.phase) || (this.s.phase === 'PLAYER_DEFEND' && this.s.unblockDefend)) throw Error('当前不能选择储备牌');
        const index = Number(params.index), cards = this.s.reserveCards || [];
        if (!Number.isInteger(index) || index < 0 || !cards[index] || !this.legal(cards[index], this.s.phase === 'PLAYER_DEFEND')) throw Error('该储备牌不能打出');
        this.s.selectedReserveIndex = this.s.selectedReserveIndex === index ? null : index;
        this.s.selectedCard = -1;
        this.s.selectedCards = [];
        return this.state();
      }
      if (method === 'selectCard' && this.s) this.s.selectedReserveIndex = null;
      if ((method === 'doPlay' || method === 'doDefend' || method === 'chooseColor' && this.s && this.s.pendingReserveColor) && this.s && this.s.selectedReserveIndex != null) {
        const index = this.s.selectedReserveIndex, cards = this.s.reserveCards || [], card = cards[index];
        if (!card || !['PLAYER_PLAY','PLAYER_DEFEND'].includes(this.s.phase)) throw Error('当前不能打出储备牌');
        if (method !== 'chooseColor' && card.isBlack && !card.chosenColor) {
          this.s.pendingReserveColor = true;
          this.s.needColorChoice = true;
          this.s.pendingDialog = 'color';
          return this.state();
        }
        if (method === 'chooseColor') {
          if (!['RED','YELLOW','BLUE','GREEN'].includes(params.color)) throw Error('请选择有效颜色');
          card.chosenColor = params.color;
          this.s.pendingReserveColor = false;
          this.s.needColorChoice = false;
          this.s.pendingDialog = null;
        }
        cards.splice(index, 1);
        this.h.player.push(card);
        this.s.selectedCard = this.h.player.length - 1;
        this.s.selectedReserveIndex = null;
        try {
          super.dispatch(this.s.phase === 'PLAYER_DEFEND' ? 'doDefend' : 'doPlay', {});
        } catch (error) {
          const handIndex = this.h.player.indexOf(card);
          if (handIndex >= 0) { this.h.player.splice(handIndex, 1); cards.splice(index, 0, card); }
          this.s.selectedCard = -1;
          throw error;
        }
        const handIndex = this.h.player.indexOf(card);
        if (handIndex >= 0) { this.h.player.splice(handIndex, 1); cards.splice(index, 0, card); this.s.selectedCard = -1; }
        this._syncMagazineReserveToAdventure();
        return this.state();
      }
      if (method === 'chooseTrophyDisarm') return this.chooseTrophyDisarm(params.target, params.index);
      if (method === 'chooseTrophyPurify') return this.chooseTrophyPurify(params);
      if (method === 'doEndTurn' && this.s && this.s.is1v2) this._returnBorrowedCardsFromHand();
      if (method === 'setAttackModBonus') { this.s.attackModBonus = params.bonus || 0; return this.state(); }
      if (method === 'choosePurifyCrystal') return this.choosePurifyCrystal(params.choice || params);
      if (method === 'useDemonPact') return this.useDemonPact();
      return super.dispatch(method, params);
    }
  }

  window.AdventureBattleEngine = AdventureBattleEngine;
})();
