/**
 * 怪物注册桥接 —— 把冒险模式怪物注册到 1v1 的 CharacterRegistry 和 AIRegistry，
 * 使 1v1 引擎和 UI 可以直接用于冒险模式战斗。
 */
(function () {
  const random = () => window.FurryGame && window.FurryGame.CombatRuntime
    ? window.FurryGame.CombatRuntime.random() : Math.random();
  const CR = window.CharacterRegistry;
  const AR = window.AIRegistry;
  const AdvR = window.AdventureRegistry;
  if (!CR || !AR || !AdvR) return;

  function isPassNumber(mod, card) {
    return !!(card && card.isNumberCard &&
      (card.value === 5 && !mod.fiveSkill || (card.value === 0 && !AdvR.getBoss(mod.name))));
  }

  function attackTiming(mod, v) {
    if (typeof mod.attackEffectTiming === 'function') return mod.attackEffectTiming(v);
    // 按各场景技能文案标注先于伤害的效果。
    const before = mod.name === 'ForestLadybug' && v >= 3 && v <= 4 ||
      mod.name === 'FrozenKraken' && v === 0 ||
      mod.name === 'ForestPython' && (v === 0 || v >= 3 && v <= 4) ||
      mod.name === 'FrozenOrca' && v === 0 ||
      mod.name === 'DesertSobek' && v === 0 ||
      mod.name === 'ForestPanda' && v === 0 ||
      mod.name === 'ForestDryad' && (v === 0 || v >= 1 && v <= 2) ||
      mod.name === 'CastleEagle' && (v === 0 || v >= 3 && v <= 4) ||
      mod.name === 'CastleGargoyle' && v >= 1 && v <= 4;
    return before ? 'beforeDamage' : 'afterDamage';
  }

  function cleanseableDebuffStacks(entity) {
    const registry = window.FurryGame.StatusRegistry;
    return registry.debuffs.reduce((sum, status) =>
      sum + (status.cleanse === 'never' ? 0 : registry.amount(entity, status.id)), 0);
  }

  function applyStageMods(mod, stage) {
    if (!mod || !mod.stageMods) return mod;
    let result = mod;
    for (let s = 1; s <= stage; s++) {
      if (typeof mod.stageMods[s] !== 'function') continue;
      const overrides = mod.stageMods[s](result);
      result = Object.assign({}, result, overrides);
    }
    return result;
  }

  // attackDrawSelf 兼容布尔与数字返回值：true → 1 张，数字 → 对应张数。
  function attackDrawCount(result) {
    if (result === true) return 1;
    return Math.max(0, Math.floor(Number(result) || 0));
  }

  // 统一的 buff 获得入口：寄生走引擎 parasite()，茂盛走 StatusService（上限以 status_registry 为准），
  // 飘字只显示实际加上的层数（满层时不再假装 +N）。
  function _statusWho(eng, ent) {
    if (eng && typeof eng._who === 'function') return eng._who(ent);
    const s = eng && eng.s;
    return s && ent === s.player ? 'player' : (s && ent === s.ai2 ? 'ai2' : 'ai');
  }
  function _gainLush(eng, ent, amount) {
    if (!ent || !(amount > 0)) return 0;
    const before = ent.lush || 0;
    const service = (window.FurryGame && window.FurryGame.StatusService) || window.StatusService;
    if (service && typeof service.add === 'function') service.add(ent, 'lush', amount);
    else ent.lush = Math.min(2, before + amount);
    const added = Math.max(0, (ent.lush || 0) - before);
    if (added > 0 && eng && typeof eng.emit === 'function') {
      const who = _statusWho(eng, ent);
      eng.emit('buff', '+' + added + '[茂盛]', null, { who, target: who, kind: 'lush', stacks: ent.lush || 0 });
    }
    return added;
  }
  function _gainParasite(eng, ent, amount) {
    if (!ent || !(amount > 0)) return 0;
    const before = ent.parasite || 0;
    if (eng && typeof eng.parasite === 'function') eng.parasite(ent, amount);
    else {
      ent.parasite = Math.min(1, before + amount);
      if (ent.parasite > before && eng && typeof eng.emit === 'function') {
        const who = _statusWho(eng, ent);
        eng.emit('buff', '+1[寄生]', null, { who, target: who, kind: 'parasite', stacks: ent.parasite });
      }
    }
    return Math.max(0, (ent.parasite || 0) - before);
  }

  function buildMonsterChar(mod) {
    return {
      name: mod.name,
      hp: mod.hp || 30,
      type: mod.kind || '怪物',
      passive: mod.passive || '冒险模式怪物',
      adventureNpc: true,
      init() {
        return {
          guard: 0,
          fly: 0,
          lush: Math.max(0, Number(mod.initialLush) || 0),
          crit: 0
        };
      },
      turnStart(eng, x, w) {
        if (w !== 'ai' && w !== 'ai2') return;
        // Shared Engine.turnStart settles lush once for every participant.
        if (typeof mod.attackTurnStart === 'function') mod.attackTurnStart(eng, x, w);
      },
      attackEffectTiming(v) {
        return attackTiming(mod, v);
      },
      damageAtSettlement(eng, v, a, t, attackerBeforeEffects, formula) {
        const active = mod; // Do not replace the staged definition with the raw registry entry.
        const card = eng.s.atkCard;
        if (isPassNumber(mod, card)) return 0;
        // Card/dice judgment damage is locked to its revealed result, not rolled again.
        if (!card || typeof active.attackDamage !== 'function') return null;
        if (active.attackRevealDraw?.(card) || active.attackOctopusJudge?.(card) ||
            active.attackKrakenJudge?.(card) || active.attackHyenaJudge?.(card)) return null;
        if (active.attackKrakenPurge?.(card)) return 3 + cleanseableDebuffStacks(attackerBeforeEffects || a);
        const owner = eng._who(a), hand=eng.h[owner] || [];
        const total = window.FurryGame.StatusRegistry.all.reduce((sum,def) => sum+window.FurryGame.StatusRegistry.amount(t,def.id),0);
        const positiveStacks = (ent) => !ent ? 0 :
          (ent.guard || 0) + (ent.fly || 0) + (ent.crit || 0) + (ent.lush || 0) + (ent.parasite || 0) +
          (ent.diving ? 1 : 0) + (ent.bloodthirst ? 1 : 0) +
          (ent.chaos_red ? 1 : 0) + (ent.chaos_yellow ? 1 : 0) + (ent.chaos_blue ? 1 : 0) + (ent.chaos_green ? 1 : 0);
        // 四个按手牌计伤的分支均为每张 1 点。旧快照的预估伤害已保存该张数。
        const playerHandSize = formula?.targetHandSize ?? formula?.preview ?? (eng.h[eng._who(t)] || []).length;
        const ctx = {playerHandSize,attackerHandSize:hand.length,attackerHand:hand,
          playerBleed:t.bleed||0,playerPoison:t.poison||0,playerBurn:t.burn||0,attackerLush:a.lush||0,playerBuffTotal:total,
          playerPositiveBuffStacks: positiveStacks(t)};
        const drain = typeof active.attackDrain==='function' ? Number(active.attackDrain(card,ctx)) || 0 : 0;
        const damage=Number(active.attackDamage(card,ctx)) || 0;
        return damage > 0 ? damage : drain > 0 ? drain : damage;
      },
      damageAfterDefense(v, damage, defender, eng) {
        const active = mod, card = eng.s.defCard;
        if (isPassNumber(mod, card)) return damage;
        // Recompute arithmetic only: never repeat dice, counters or status gains.
        if (typeof active.defendImmune==='function' && active.defendImmune(card)) return 0;
        if (typeof active.defendSplit==='function' && active.defendSplit(card)) return Math.ceil(damage/2);
        if (typeof active.defendBlock==='function') return Math.max(0,damage-(active.defendBlock(card,damage,defender,eng)||0));
        return null;
      },
      effect(eng, v, c, a, t, owner, helpers) {
        const { heal, guard, fly, bleed, poison, clearPositiveBuffs, draw } = helpers;
        let d = 0, skip = false, unblock = false, drain = 0;
        // 冻洋蓝鲸专属效果：仅当攻击方是 FrozenWhale NPC 时触发
        const isFrozenWhale = a && (a === eng.s.ai || a === eng.s.ai2) && eng.name && eng.name(a) === 'FrozenWhale'
          || (c && c.borrowedMonster && c.borrowedMonsterName === 'FrozenWhale');

        if (c && (c.magic || c.greenMagic || c.magicColor)) {
          heal(a, AdvR.getBoss(mod.name) ? 5 : 3);
          if (c.greenMagic || c.magicColor === 'green') {
            if (typeof eng.clearDebuffs === 'function') eng.clearDebuffs(a);
          } else if (clearPositiveBuffs) clearPositiveBuffs(t);
          return { d: 0, skip: false, unblock: false };
        }

        // 普通怪物的 0 和多数怪物的 5 为轮空牌。
        if (isPassNumber(mod, c)) {
          return { d: 0, skip: false, unblock: false };
        }
        if (typeof mod.attackSkill === 'function') return mod.attackSkill(eng, c, a, t, owner, helpers);

        const attackerKey = a === eng.s.ai2 ? 'ai2' : (a === eng.s.ai ? 'ai' : 'player');
        const buffTotal = (ent) =>
          (ent.burn || 0) + (ent.bleed || 0) + (ent.poison || 0) + (ent.blind || 0) + (ent.iceSeal || 0) +
          (ent.guard || 0) + (ent.fly || 0) + (ent.parasite || 0) + (ent.bomb || 0) + (ent.hypothermia || 0) +
          (ent.crit || 0) + (ent.lush || 0) + (ent.frozen ? 1 : 0) + (ent.diving ? 1 : 0) + (ent.bloodthirst ? 1 : 0) +
          (ent.chaos_red ? 1 : 0) + (ent.chaos_yellow ? 1 : 0) + (ent.chaos_blue ? 1 : 0) + (ent.chaos_green ? 1 : 0);
        // Positive stacks only (match clearPositiveBuffs + bloodthirst). Used by DesertSobek 0.
        const positiveBuffStacks = (ent) => {
          if (!ent) return 0;
          return (ent.guard || 0) + (ent.fly || 0) + (ent.crit || 0) + (ent.lush || 0) + (ent.parasite || 0) +
            (ent.diving ? 1 : 0) + (ent.bloodthirst ? 1 : 0) +
            (ent.chaos_red ? 1 : 0) + (ent.chaos_yellow ? 1 : 0) + (ent.chaos_blue ? 1 : 0) + (ent.chaos_green ? 1 : 0);
        };
        // DesertSobek 0: apply mutual lush BEFORE damage so the new lush counts.
        let lushAppliedEarly = false;
        if (typeof mod.attackLushTarget === 'function') {
          const selfLush = typeof mod.attackLush === 'function' ? (Number(mod.attackLush(c)) || 0) : 0;
          const targetLush = Number(mod.attackLushTarget(c)) || 0;
          if (selfLush > 0) {
            _gainLush(eng, a, selfLush);
            lushAppliedEarly = true;
          }
          if (targetLush > 0) {
            _gainLush(eng, t, targetLush);
            lushAppliedEarly = true;
          }
        }
        // beforeDamage poison/bleed: apply onto target BEFORE damage so preview matches settlement
        // (captureAttackSkill queues + rolls back; commit beforeDamage then live recalc).
        let poisonAppliedEarly = false;
        let bleedAppliedEarly = false;
        const effectTiming = attackTiming(mod, v);
        if (effectTiming === 'beforeDamage') {
          if (typeof mod.attackPoison === 'function') {
            const p = Math.max(0, Number(mod.attackPoison(c)) || 0);
            if (p > 0) {
              if (typeof eng.poison === 'function') eng.poison(t, p, { silent: true });
              else if (poison) poison(p);
              else t.poison = Math.min(2, (t.poison || 0) + p);
              poisonAppliedEarly = true;
            }
          }
          if (typeof mod.attackBleed === 'function') {
            const b = Math.max(0, Number(mod.attackBleed(c)) || 0);
            if (b > 0) {
              if (typeof eng.bleed === 'function') eng.bleed(t, b, { silent: true });
              else if (bleed) bleed(b);
              else t.bleed = Math.min(3, (t.bleed || 0) + b);
              bleedAppliedEarly = true;
            }
          }
        }
        const ctx = {
          playerHandSize: (eng.h[_statusWho(eng, t)] || []).length,
          attackerHandSize: eng.h[attackerKey] ? eng.h[attackerKey].length : 0,
          attackerHand: eng.h[attackerKey] || [],
          playerBleed: (t.bleed || 0), playerPoison: (t.poison || 0), playerBurn: (t.burn || 0), attackerLush: (a.lush || 0),
          playerBuffTotal: buffTotal(t),
          playerPositiveBuffStacks: positiveBuffStacks(t)
        };
        if (typeof mod.attackDamage === 'function') {
          d = mod.attackDamage(c, ctx);
        } else {
          d = v;
        }
        // Stash so late attackLush can skip if already applied early.
        ctx._lushAppliedEarly = lushAppliedEarly;
        // 冻洋海豹专属：进攻1/2/3从牌堆抽一张牌展示，造成对应数字伤害
        if (typeof mod.attackRevealDraw === 'function' && mod.attackRevealDraw(c)) {
          const pile = eng.piles && eng.piles[attackerKey];
          if (pile) {
            if (typeof eng._refillPile === 'function') eng._refillPile(attackerKey);
            if (pile.deck.length) {
              const drawn = pile.deck.pop();
              eng.emit('reveal', a.name + '从牌堆抽出' + eng.cardText(drawn) + '展示', drawn, { who: attackerKey, from: 'deck', shortDesc: drawn.isItemCard ? '道具入手 · 无伤害' : '按翻牌点数计算伤害' });
              if (drawn.isItemCard) {
                pile.hand.push(drawn);
                d = 0;
                eng.emit('desc', eng.cardText(drawn) + '加入' + a.name + '手牌');
              } else {
                const revealBonus = typeof mod.attackRevealDrawBonus === 'function' ? (Number(mod.attackRevealDrawBonus()) || 0) : 0;
                d = drawn.value + revealBonus;
                pile.discard.push(drawn);
                eng.emit('desc', a.name + '造成' + d + '点伤害，' + eng.cardText(drawn) + '放入弃牌堆');
              }
            }
          }
        }
        // 冻洋章鱼专属：进攻1/2/3抽取玩家牌库一张牌判定；普通颜色3点伤害并放回玩家牌库底，黑/白牌（含战利白卡）5点伤害并置入玩家弃牌堆
        if (typeof mod.attackOctopusJudge === 'function' && mod.attackOctopusJudge(c)) {
          const pp = eng.piles && eng.piles.player;
          if (pp) {
            if (typeof eng._refillPile === 'function') eng._refillPile('player');
            if (pp.deck.length) {
              const drawn = pp.deck.pop();
              const isBW = !!(drawn.isBlack || drawn.isWhite || drawn.trophyWhite || !drawn.isNumberCard);
              if (typeof mod.attackOctopusJudgeDamage === 'function') d = mod.attackOctopusJudgeDamage(isBW);
              else d = isBW ? 5 : 3;
              eng.emit('reveal', a.name + '抽取玩家牌库' + eng.cardText(drawn) + '判定', drawn, { who: 'player', from: 'deck', shortDesc: '判定伤害 ' + d + (isBW ? ' · 弃牌' : ' · 放回库底') });
              if (isBW) {
                pp.discard.push(drawn);
                eng.emit('desc', eng.cardText(drawn) + '为黑/白牌，造成' + d + '点伤害并置入玩家弃牌堆');
              } else {
                pp.deck.unshift(drawn);
                eng.emit('desc', eng.cardText(drawn) + '为普通颜色，造成' + d + '点伤害并放回玩家牌库底');
              }
            }
          }
        }
        // 克拉肯专属：进攻1/2/3抽取玩家牌库一张牌判定；彩色牌造成对应数字伤害，黑白牌不造成伤害；伤害为0走弃牌库分支（跳过防御、潜水、冰封），伤害>0走回牌库分支
        if (typeof mod.attackKrakenJudge === 'function' && mod.attackKrakenJudge(c)) {
          const pp = eng.piles && eng.piles.player;
          if (pp) {
            if (typeof eng._refillPile === 'function') eng._refillPile('player');
            if (pp.deck.length) {
              const drawn = pp.deck.pop();
              const isColorNumber = !!(drawn.isNumberCard && !drawn.isBlack && !drawn.isWhite && !drawn.trophyWhite);
              const judgeDmg = isColorNumber ? Math.max(0, Number(drawn.value) || 0) : 0;
              eng.emit('reveal', a.name + '抽取玩家牌库' + eng.cardText(drawn) + '判定', drawn, { who: 'player', from: 'deck', shortDesc: judgeDmg ? '判定伤害 ' + judgeDmg + ' · 放回库底' : '无伤害 · 跳过防御' });
              if (judgeDmg === 0) {
                d = 0;
                unblock = true;
                pp.discard.push(drawn);
                eng.emit('desc', eng.cardText(drawn) + '伤害为0，置入玩家弃牌堆并跳过防御');
                if (!a.diving) {
                  a.diving = true;
                  const diveWho = attackerKey === 'ai2' ? 'ai2' : (attackerKey === 'ai' ? 'ai' : 'player');
                  eng.emit('buff', '[潜水]', null, { who: diveWho, kind: 'diving', stacks: 1 });
                }
                if (typeof eng.iceSeal === 'function') eng.iceSeal(t);
                else t.iceSeal = Math.min(3, (t.iceSeal || 0) + 1);
              } else {
                d = judgeDmg;
                pp.deck.unshift(drawn);
                eng.emit('desc', eng.cardText(drawn) + '造成' + d + '点伤害并放回玩家牌库底');
              }
            }
          }
        }
        // 克拉肯专属0牌：施加1层失温，清除自身所有负面效果，造成3+清除层数点伤害
        if (typeof mod.attackKrakenPurge === 'function' && mod.attackKrakenPurge(c)) {
          if (typeof eng.hypothermia === 'function') eng.hypothermia(t, 1);
          else t.hypothermia = Math.min(2, (t.hypothermia || 0) + 1);
          const cleared = cleanseableDebuffStacks(a);
          if (typeof eng.clearDebuffs === 'function') eng.clearDebuffs(a);
          d = 3 + cleared;
        }
        // 沙漠鬣狗专属0牌：翻开玩家牌库顶判定，始终置入玩家弃牌堆；
        // 数字牌 value>0 → 点数×2 伤害；否则施加2层流血+[荆棘]并抽1张（伤害0跳过防御）
        if (typeof mod.attackHyenaJudge === 'function' && mod.attackHyenaJudge(c)) {
          const pp = eng.piles && eng.piles.player;
          if (pp) {
            if (typeof eng._refillPile === 'function') eng._refillPile('player');
            if (pp.deck.length) {
              const drawn = pp.deck.pop();
              pp.discard.push(drawn);
              const numVal = (drawn.isNumberCard && !drawn.isItemCard) ? Math.max(0, Number(drawn.value) || 0) : 0;
              eng.emit('reveal', a.name + '翻开玩家牌库' + eng.cardText(drawn) + '判定', drawn, { who: 'player', from: 'deck', shortDesc: numVal ? '点数翻倍 · 判定伤害 ' + numVal * 2 : '流血 2 · 荆棘 · 抽 1 张' });
              if (drawn.isNumberCard && !drawn.isItemCard && numVal > 0) {
                d = numVal * 2;
                eng.emit('desc', eng.cardText(drawn) + '为数字牌，造成' + d + '点伤害并置入玩家弃牌堆');
              } else {
                d = 0;
                eng.emit('desc', eng.cardText(drawn) + '未造成伤害，置入玩家弃牌堆；施加2层[流血]、[荆棘]并抽1张牌');
                if (typeof eng.bleed === 'function') eng.bleed(t, 2, { silent: true });
                else t.bleed = Math.min(3, (t.bleed || 0) + 2);
                if (typeof eng.thorns === 'function') eng.thorns(t, 1, { silent: true });
                else t.thorns = Math.min(1, (t.thorns || 0) + 1);
                if (draw) draw(owner, 1, true);
                else eng.draw(owner, 1, true);
              }
            } else {
              d = 0;
              eng.emit('desc', a.name + '玩家牌库为空，判定未造成伤害');
            }
          }
        }
        if (typeof mod.attackUnblockable === 'function') {
          unblock = mod.attackUnblockable(c);
        }
        // 伤害低于阈值时不可防御（克拉肯0牌常驻<5；stage3 起全牌适用）
        if (!unblock && typeof mod.attackUnblockableBelow === 'function') {
          const belowThreshold = Number(mod.attackUnblockableBelow(c)) || 0;
          if (belowThreshold > 0 && d > 0 && d < belowThreshold) unblock = true;
        }
        // 条件不可防御：目标有指定 buff 时不可防御（沙虫沙盲/蝎子中毒）
        if (!unblock && typeof mod.attackUnblockableIfBuff === 'function' && mod.attackUnblockableIfBuff(c, t)) {
          unblock = true;
        }
        if (!unblock && typeof mod.attackUnblockableIfSelfBuff === 'function' && mod.attackUnblockableIfSelfBuff(c, a)) {
          unblock = true;
        }
        let aoeTargets = null;
        let aoeDamage = 0;
        let hypothermiaTarget = null;
        let hypothermiaAmount = 0;
        if (isFrozenWhale && typeof mod.attackAoEOtherChars === 'function') {
          const aoeDmg = mod.attackAoEOtherChars(c);
          if (aoeDmg > 0) {
            // AOE deferred to settleAIAttack; only fire when there are OTHER characters to hit.
            // In 1v1 adventure, FrozenWhale is the only enemy → no one else to AOE.
            const atkKey = a === eng.s.ai2 ? 'ai2' : (a === eng.s.ai ? 'ai' : 'player');
            const victims = typeof eng._allKeysExcept === 'function' ? eng._allKeysExcept(atkKey) : [];
            if (victims.length > 0) {
              aoeTargets = victims;
              aoeDamage = aoeDmg;
              if (eng.s && eng.s.pendingAttack) {
                eng.s.pendingAttack.aoeTargets = victims;
                eng.s.pendingAttack.aoeDamage = aoeDmg;
              }
            }
          }
        }
        // 延迟失温：防御结束后施加给被攻击目标（默认先伤害后施加；显式 beforeDamage 时走统一状态队列）
        // 同时写回返回值，供 AI 在 effect 之后创建 pendingAttack 时带上字段。
        if (typeof mod.attackHypothermia === 'function') {
          const hyAmt = mod.attackHypothermia(c);
          if (hyAmt > 0) {
            if (effectTiming === 'beforeDamage') {
              // Unified skill capture defers this operation until after defense, before damage.
              eng.hypothermia(t, hyAmt);
            } else {
              hypothermiaTarget = t === eng.s.ai2 ? 'ai2' : (t === eng.s.ai ? 'ai' : 'player');
              hypothermiaAmount = hyAmt;
              if (eng.s && eng.s.pendingAttack) {
                eng.s.pendingAttack.hypothermiaTarget = hypothermiaTarget;
                eng.s.pendingAttack.hypothermiaAmount = hyAmt;
              }
            }
          }
        }
        if (typeof mod.attackGuard === 'function') {
          const g = mod.attackGuard(c);
          if (g > 0 && guard) guard(g);
        }
        if (typeof mod.attackFly === 'function') {
          const f = mod.attackFly(c);
          if (f > 0) {
            if (fly) fly(f);
            else a.fly = Math.min(2, (a.fly || 0) + f);
          }
        }
        // 进攻获得寄生（上限1，沙虫4/5/6）
        if (typeof mod.attackParasite === 'function') {
          const p = mod.attackParasite(c);
          if (p > 0) {
            _gainParasite(eng, a, p);
          }
        }
        if (typeof mod.attackClearPositive === 'function' && mod.attackClearPositive(c)) {
          if (clearPositiveBuffs) clearPositiveBuffs(t);
          else {
            t.guard = 0;
            t.fly = 0;
            t.lush = 0;
            t.crit = 0;
            t.chaos_red = false;
            t.chaos_yellow = false;
            t.chaos_blue = false;
            t.chaos_green = false;
          }
        }
        if (typeof mod.attackBleed === 'function' && !bleedAppliedEarly) {
          const b = mod.attackBleed(c);
          if (b > 0 && bleed) bleed(b);
        }
        if (typeof mod.attackBurn === 'function') {
          const burnAmt = Math.max(0, Number(mod.attackBurn(c)) || 0);
          if (burnAmt > 0) {
            if (typeof eng.burn === 'function') eng.burn(t, burnAmt, { silent: true });
            else t.burn = Math.min(5, (t.burn || 0) + burnAmt);
          }
        }
        if (typeof mod.attackScorch === 'function' && mod.attackScorch(c)) {
          if (typeof eng.setScorch === 'function') eng.setScorch(t, true, { silent: true });
          else {
            const service = window.FurryGame && window.FurryGame.StatusService;
            if (service) service.set(t, 'scorch', 1);
            else t.scorch = true;
          }
        }
        // 炎鬃狮 0 先施加炙热；这次灼伤结算因此不减少层数。
        if (typeof mod.attackBurnSettle === 'function' && mod.attackBurnSettle(c) && (t.burn || 0) > 0) {
          if (typeof eng.settleBurn === 'function') eng.settleBurn(t);
        }
        if (typeof mod.attackPoison === 'function' && !poisonAppliedEarly) {
          const p = mod.attackPoison(c);
          if (p > 0 && poison) poison(p);
        }
        if (typeof mod.attackBlind === 'function' && mod.attackBlind(c)) {
          // Apply silently; attack debuffs are deferred until defense settles.
          // Emitting [致盲] here would flash the icon and then vanish on defer.
          if (typeof eng.blind === 'function') eng.blind(t, { silent: true });
          else t.blind = 1;
        }
        if (typeof mod.attackFreeze === 'function' && mod.attackFreeze(c)) {
          if (typeof eng.freeze === 'function') eng.freeze(t, { silent: true });
          else t.frozen = true;
        }
        if (typeof mod.attackIceSeal === 'function' && mod.attackIceSeal(c)) {
          if (typeof eng.iceSeal === 'function') eng.iceSeal(t, { silent: true });
          else t.iceSeal = Math.min(3, (t.iceSeal || 0) + 1);
        }
        // 沙漠骆驼：进攻1/2/3施加沙盲（层数，与攻击debuff一致延迟到防御结算后）
        if (typeof mod.attackSandblind === 'function') {
          const sb = Math.max(0, Number(mod.attackSandblind(c)) || 0);
          if (sb > 0) {
            if (typeof eng.sandblind === 'function') eng.sandblind(t, sb, { silent: true });
            else t.sandblind = Math.min(6, (t.sandblind || 0) + sb);
          }
        }
        if(typeof mod.attackQuicksand === 'function'){
          const sb = Math.max(0, Number(mod.attackQuicksand(c)) || 0);
          if (sb > 0) {
            if (typeof eng.quicksand === 'function') eng.quicksand(t, sb, { silent: true });
            else t.quicksand = Math.min(6, (t.quicksand || 0) + sb);
          }
        }
        // 沙漠骆驼：进攻4/5/6施加荆棘（上限1，延迟到防御结算后）
        if (typeof mod.attackThorns === 'function') {
          const th = Math.max(0, Number(mod.attackThorns(c)) || 0);
          if (th > 0) {
            if (typeof eng.thorns === 'function') eng.thorns(t, th, { silent: true });
            else t.thorns = Math.min(1, (t.thorns || 0) + th);
          }
        }
        // 圣甲虫：进攻1/2/3按技能牌颜色施加不同 buff
        if (typeof mod.attackColorBuff === 'function') {
          const cb = mod.attackColorBuff(c);
          if (cb) {
            if (cb.burn) {
              if (typeof eng.burn === 'function') eng.burn(t, cb.burn, { silent: true });
              else t.burn = Math.min(5, (t.burn || 0) + cb.burn);
            }
            if (cb.thorns) {
              if (typeof eng.thorns === 'function') eng.thorns(t, cb.thorns, { silent: true });
              else t.thorns = Math.min(1, (t.thorns || 0) + cb.thorns);
            }
            if (cb.iceSeal && typeof eng.iceSeal === 'function') eng.iceSeal(t, cb.iceSeal, { silent: true });
            if (cb.poison && poison) poison(cb.poison);
          }
        }
        // Life steal: unblockable card defense; fly/guard still reduce the amount,
        // and heal syncs to HP actually lost at settlement (pendingAttack.isDrain).
        if (typeof mod.attackDrain === 'function') {
          drain = Math.max(0, Number(mod.attackDrain(c, ctx)) || 0);
          if (drain > 0) {
            if (!(d > 0)) d = drain;
            unblock = true;
          }
        } else if (typeof mod.attackHeal === 'function') {
          const h = mod.attackHeal(c, ctx);
          if (h > 0) {
            if (d > 0 && typeof eng.queueAttackRecovery === 'function') eng.queueAttackRecovery(a, h);
            else heal(a, h);
          }
        }
        if (typeof mod.attackLush === 'function' && !(ctx && ctx._lushAppliedEarly)) {
          const l = mod.attackLush(c);
          if (l > 0) {
            _gainLush(eng, a, l);
          }
        }
        // 自伤：调用 attackSelfHurt(card, ctx) 返回自伤数字，bridge 通过 hurt(attacker, n) 应用
        // 结算顺序：在主要 buff（守护/飞翔/流血/中毒/冷冻/冰封/buff 清除/茂盛）结算之后、
        // 吸血/治疗之前执行；不绕过防守方防御；不与 buff 共享任何减免
        if (typeof mod.attackSelfHurt === 'function') {
          const selfAmt = Math.max(0, Number(mod.attackSelfHurt(c, ctx)) || 0);
          if (selfAmt > 0) {
            const who = owner === 'player' ? 'player' : (owner === 'ai2' ? 'ai2' : 'ai');
            eng.hurt(a, selfAmt);
            eng.emit('desc', a.name + '自伤' + selfAmt + '点');
          }
        }
        // 冻洋蓝鲸专属：获得潜水（上限1）
        if (typeof mod.attackGainDiving === 'function' && mod.attackGainDiving(c)) {
          if (!a.diving) {
            a.diving = true;
            const who = owner === 'player' ? 'player' : (owner === 'ai2' ? 'ai2' : 'ai');
            eng.emit('buff', '[潜水]', null, { who, kind: 'diving', stacks: 1 });
          }
        }
        // 进攻清除自身所有负面状态（阿努比斯0牌）
        if (typeof mod.attackClearSelfDebuffs === 'function' && mod.attackClearSelfDebuffs(c)) {
          if (typeof eng.clearDebuffs === 'function') eng.clearDebuffs(a);
          else { a.burn = 0; a.bleed = 0; a.poison = 0; a.frozen = false; }
          eng.emit('desc', a.name + '清除自身所有负面状态');
        }
        // 进攻抽牌：返回 true 视为1张，返回数字为抽取张数（蟒蛇条件抽1张、石像鬼0牌抽1张、阿努比斯0牌抽2张）
        // 玩家可以抹除本次技能时，抽牌和夺取道具也须等防御选择完成。
        const erasable = d > 0 && t === eng.s.player && eng._adventureEngine?.s?.consumables?.includes('Eraser');
        const deferInventory = (method, amount) => {
          (eng.s.pendingSkillStatuses ||= []).push({ target: attackerKey, method, args: [amount], timing: 'beforeDamage' });
        };
        if (typeof mod.attackDrawSelf === 'function') {
          const drawSelfAmt = attackDrawCount(mod.attackDrawSelf(c, ctx));
          if (erasable && drawSelfAmt > 0) deferInventory('drawAfterDefenseChoice', drawSelfAmt);
          else if (drawSelfAmt > 0) {
            if (draw) draw(owner, drawSelfAmt, true);
            else eng.draw(owner, drawSelfAmt, true);
            eng.emit('desc', a.name + '抽取' + drawSelfAmt + '张牌');
          }
        }
        if (typeof mod.attackStealItem === 'function' && mod.attackStealItem(c) && !(eng.s && eng.s.borrowedMonsterSkill)) {
          const advEng = eng._adventureEngine;
          if (erasable) deferInventory('stealAfterDefenseChoice', 1);
          else if (advEng && advEng.s && Array.isArray(advEng.s.consumables) && advEng.s.consumables.length > 0) {
            const idx = Math.floor(random() * advEng.s.consumables.length);
            const stolen = advEng.s.consumables.splice(idx, 1)[0];
            const def = window.AdventureRegistry && window.AdventureRegistry.getItem(stolen);
            eng.emit('desc', '玩家被夺走道具：' + (def ? def.displayName : stolen));
          }
        }
        if (typeof mod.attackTransferDebuff === 'function' && mod.attackTransferDebuff(c)) {
          // 预览阶段不能真的移动状态。伤害结算后再按「魔法转移」逐层搬运。
          eng.s.pendingTransferDebuffsFrom = attackerKey;
        }
        if (typeof mod.attackClearAllBuffs === 'function' && mod.attackClearAllBuffs(c)) {
          for (const x of [a, t]) {
            if (typeof eng.clearDebuffs === 'function') eng.clearDebuffs(x);
            else { x.burn = 0; x.bleed = 0; x.poison = 0; x.frozen = false; }
            if (typeof eng.clearPositiveBuffs === 'function') eng.clearPositiveBuffs(x);
            else { x.guard = 0; x.fly = 0; x.crit = 0; x.chaos_red = false; x.chaos_yellow = false; x.chaos_blue = false; x.chaos_green = false; }
            x.lush = 0;
          }
          eng.emit('desc', '清除双方所有buff');
        }
        // 冻洋北极熊：进攻1/2/3 伤害>4且有暴击时消耗1层使攻击不可防御（暴击通用设定）
        if (typeof mod.attackUseCrit === 'function' && mod.attackUseCrit(c) && !(eng.s.attackBuffAtRelease && eng.s.attackBuffAtRelease.magma > 0) && (a.crit || 0) > 0 && d > 4) {
          a.crit--;
          unblock = true;
          const who = owner === 'player' ? 'player' : (owner === 'ai2' ? 'ai2' : 'ai');
          eng.emit('buff', '-1[暴击]', null, { who, kind: 'crit', stacks: a.crit });
          eng.emit('desc', a.name + '消耗1层暴击使攻击不可防御');
        }
        // 冻洋北极熊：进攻4/5/6 获得1层暴击（上限2）
        if (typeof mod.attackGainCrit === 'function') {
          const gc = mod.attackGainCrit(c);
          if (gc > 0) {
            a.crit = Math.min(2, (a.crit || 0) + gc);
            const who = owner === 'player' ? 'player' : (owner === 'ai2' ? 'ai2' : 'ai');
            eng.emit('buff', '+' + gc + '[暴击]', null, { who, kind: 'crit', stacks: a.crit });
          }
        }

        if (typeof mod.attackGainMagma === 'function') {
          const amount = Math.max(0, Number(mod.attackGainMagma(c)) || 0);
          if (amount > 0) eng.magmaVein(a, amount);
        }
        if (typeof mod.attackHarden === 'function') {
          const amount = Math.max(0, Number(mod.attackHarden(c)) || 0);
          if (amount > 0 && typeof eng.harden === 'function') eng.harden(a, amount);
        }
        const settleTargetBurn = typeof mod.attackBurnSettle === 'function' && !!mod.attackBurnSettle(c);
        return {
          d, skip, unblock, drain, isDrain: drain > 0, aoeTargets, aoeDamage,
          hypothermiaTarget, hypothermiaAmount,
          immediateBuffs: settleTargetBurn,
          settleTargetBurn
        };
      },

      defend(eng, n, v, d, c, defender, opponent, owner, inheritedColor, helpers) {
        const { heal, hurt, poison, bleed, clearDebuffs, draw } = helpers;
        const counterHit = helpers.counter || ((target, amount) => { if (hurt) hurt(target, amount); });

        if (c && (c.magic || c.greenMagic || c.magicColor)) {
          const magicHp = AdvR.getBoss(mod.name) ? 5 : 3;
          heal(defender, magicHp);
          if (c.greenMagic || c.magicColor === 'green') {
            if (eng && typeof eng.clearDebuffs === 'function') eng.clearDebuffs(defender);
            return { remaining: d, desc: '绿魔法防御：恢复' + magicHp + '生命，清除自身负面状态' };
          }
          if (eng && typeof eng.clearPositiveBuffs === 'function') eng.clearPositiveBuffs(opponent);
          return { remaining: d, desc: '紫魔法防御：恢复' + magicHp + '生命，清除玩家正面buff' };
        }

        if (typeof mod.defendEscape === 'function' && mod.defendEscape(c) && owner !== 'player') {
          if (typeof eng.escapeAdventureOpponent === 'function') eng.escapeAdventureOpponent(owner);
          return { remaining: 0, desc: '日光鬣蜥脱离战斗，房间已探索，无奖励' };
        }

        // 保留各怪物显式声明的例外，其余按轮空处理。
        if (isPassNumber(mod, c)) {
          return { remaining: d, desc: '无防御效果' };
        }
        if (typeof mod.defendSkill === 'function') return mod.defendSkill(eng, c, d, defender, opponent, owner, helpers);

        // 克拉肯0牌：反击后玩家选择1张手牌弃掉（弃牌选择在本次防御结算后打开）
        if (typeof mod.defendPlayerDiscard === 'function' && mod.defendPlayerDiscard(c)
          && opponent && eng.s && opponent === eng.s.player) {
          if (opponent.alive && eng.h && (eng.h.player || []).length) {
            eng.s.pendingKrakenDefendDiscard = true;
            eng.emit('desc', '防御0：反击后请选择1张手牌弃掉');
          } else {
            eng.emit('desc', '防御0：无手牌可弃');
          }
        }

        const poisonAmt = typeof mod.defendPoison === 'function' ? (mod.defendPoison(c) || 0) : 0;
        const applyPoison = () => {
          if (poisonAmt > 0 && poison) poison(opponent, poisonAmt);
        };
        const bleedAmt = typeof mod.defendBleed === 'function' ? (mod.defendBleed(c) || 0) : 0;
        const applyBleed = () => {
          if (bleedAmt > 0 && bleed) bleed(opponent, bleedAmt);
        };
        const hypothermiaAmt = typeof mod.defendHypothermia === 'function' ? (mod.defendHypothermia(c) || 0) : 0;
        const applyHypothermia = () => {
          if (hypothermiaAmt > 0 && typeof eng.hypothermia === 'function') {
            eng.hypothermia(opponent, hypothermiaAmt);
          }
        };
        const thornsAmt = typeof mod.defendThorns === 'function' ? (mod.defendThorns(c) || 0) : 0;
        const applyThorns = () => {
          if (thornsAmt > 0) {
            if (typeof eng.thorns === 'function') eng.thorns(opponent, thornsAmt);
            else opponent.thorns = Math.min(1, (opponent.thorns || 0) + thornsAmt);
          }
        };
        const sandblindDefAmt = typeof mod.defendSandblind === 'function' ? (mod.defendSandblind(c) || 0) : 0;
        const applySandblind = () => {
          if (sandblindDefAmt > 0) {
            if (typeof eng.sandblind === 'function') eng.sandblind(opponent, sandblindDefAmt);
            else opponent.sandblind = Math.min(6, (opponent.sandblind || 0) + sandblindDefAmt);
          }
        };
        const poisonDrainConfig = typeof mod.defendPoisonDrain === 'function' ? mod.defendPoisonDrain(c) : null;
        const applyPoisonDrain = () => {
          if (poisonDrainConfig && poisonDrainConfig.poison > 0 && poison) {
            poison(opponent, poisonDrainConfig.poison);
            const poisonStacks = opponent.poison || 0;
            const drainAmount = poisonStacks + (poisonDrainConfig.drain || 0);
            // 吸取 = 对进攻方造成伤害并按实际扣血回复，走统一吸血方法（与 Knight/Serenity 防御吸血一致）
            if (drainAmount > 0) {
              if (eng && typeof eng.drainAttack === 'function') {
                eng.drainAttack(defender, opponent, drainAmount, { forceDrainAvoidance: true });
              } else {
                heal(defender, drainAmount);
              }
            }
          }
        };
        const clearSelfDebuffs = typeof mod.defendClearDebuffs === 'function' ? !!mod.defendClearDebuffs(c) : false;
        const applyClearSelfDebuffs = () => {
          if (clearSelfDebuffs && clearDebuffs) clearDebuffs(defender);
        };
        const clearSelfDebuffsDesc = clearSelfDebuffs ? '，清除自身所有负面状态' : '';
        const suffix = () =>
          (poisonAmt ? '，施加' + poisonAmt + '层中毒' : '') +
          (bleedAmt ? '，施加' + bleedAmt + '层流血' : '') +
          (hypothermiaAmt ? '，施加' + hypothermiaAmt + '层[失温]' : '') +
          (thornsAmt ? '，施加' + thornsAmt + '层荆棘' : '');
        if (typeof mod.defendRollImmune === 'function' && mod.defendRollImmune(c, eng, defender, d, owner)) {
          eng.cancelAttackDebuffs?.(owner, false);
          return { remaining: 0, desc: '12面骰判定成功，免疫所有伤害和buff' };
        }
        const drawSelfAmt = typeof mod.defendDrawSelf === 'function' ? (mod.defendDrawSelf(c) || 0) : 0;
        const applyDrawSelf = () => {
          if (drawSelfAmt > 0) {
            if (draw) draw(owner, drawSelfAmt, true);
            else eng.draw(owner, drawSelfAmt, true);
          }
        };
        const drawSelfDesc = drawSelfAmt > 0 ? '，抽取' + drawSelfAmt + '张牌' : '';

        const guardAmt = typeof mod.defendGuard === 'function' ? (mod.defendGuard(c) || 0) : 0;
        const applyGuard = () => {
          if (guardAmt > 0) {
            if (typeof eng.addGuard === 'function') eng.addGuard(defender, guardAmt);
            else {
              defender.guard = Math.min(5, (defender.guard || 0) + guardAmt);
              const who = owner === 'player' ? 'player' : (owner === 'ai2' ? 'ai2' : 'ai');
              eng.emit('buff', '+' + guardAmt + '[守护]', null, { who, kind: 'guard', stacks: defender.guard });
            }
          }
        };
        const guardDesc = guardAmt > 0 ? '，获得' + guardAmt + '层守护' : '';

        const allLushAmt = typeof mod.defendAllLush === 'function' ? (mod.defendAllLush(c) || 0) : 0;
        const applyAllLush = () => {
          if (allLushAmt > 0) {
            const targets = [eng.s.ai];
            if (eng.s.is1v2 && eng.s.ai2 && eng.s.ai2.alive) targets.push(eng.s.ai2);
            for (const t of targets) {
              if (!t.alive) continue;
              _gainLush(eng, t, allLushAmt);
            }
          }
        };
        const allLushDesc = allLushAmt > 0 ? '，全体友方获得' + allLushAmt + '层茂盛' : '';

        const allHealAmt = typeof mod.defendAllHeal === 'function' ? (mod.defendAllHeal(c) || 0) : 0;
        const applyAllHeal = () => {
          if (allHealAmt > 0) {
            const targets = [eng.s.ai];
            if (eng.s.is1v2 && eng.s.ai2 && eng.s.ai2.alive) targets.push(eng.s.ai2);
            for (const t of targets) {
              if (!t.alive) continue;
              heal(t, allHealAmt);
            }
          }
        };
        const allHealDesc = allHealAmt > 0 ? '，全体友方恢复' + allHealAmt + '点生命' : '';

        const gainDiving = typeof mod.defendGainDiving === 'function' && !!mod.defendGainDiving(c);
        const applyDiving = () => {
          if (!gainDiving || defender.diving) return;
          if (typeof eng.setDiving === 'function') eng.setDiving(defender, true);
          else {
            defender.diving = true;
            const who = owner === 'player' ? 'player' : (owner === 'ai2' ? 'ai2' : 'ai');
            eng.emit('buff', '[潜水]', null, { who, kind: 'diving', stacks: 1 });
          }
        };
        const divingDesc = gainDiving ? '，获得[潜水]' : '';

        const gainCritAmt = typeof mod.defendGainCrit === 'function' ? Math.max(0, Number(mod.defendGainCrit(c)) || 0) : 0;
        const applyGainCrit = () => {
          if (gainCritAmt <= 0) return;
          defender.crit = Math.min(2, (defender.crit || 0) + gainCritAmt);
          const who = owner === 'player' ? 'player' : (owner === 'ai2' ? 'ai2' : 'ai');
          eng.emit('buff', '+' + gainCritAmt + '[暴击]', null, { who, kind: 'crit', stacks: defender.crit });
        };
        const gainCritDesc = gainCritAmt > 0 ? '，获得' + gainCritAmt + '层[暴击]' : '';

        const flyAmt = typeof mod.defendFly === 'function' ? Math.max(0, Number(mod.defendFly(c)) || 0) : 0;
        const applyFly = () => {
          if (flyAmt <= 0) return;
          defender.fly = Math.min(2, (defender.fly || 0) + flyAmt);
          const who = owner === 'player' ? 'player' : (owner === 'ai2' ? 'ai2' : 'ai');
          eng.emit('buff', '+' + flyAmt + '[飞翔]', null, { who, kind: 'fly', stacks: defender.fly });
        };
        const flyDesc = flyAmt > 0 ? '，获得' + flyAmt + '层[飞翔]' : '';

        const magmaAmt = typeof mod.defendGainMagma === 'function' ? Math.max(0, Number(mod.defendGainMagma(c)) || 0) : 0;
        const applyDefendMagma = () => {
          if (magmaAmt <= 0) return;
          if (typeof eng.magmaVein === 'function') eng.magmaVein(defender, magmaAmt);
        };
        const magmaDesc = magmaAmt > 0 ? '，获得[熔脉]' : '';

        const immuneHealAmt = typeof mod.defendHeal === 'function' ? Math.max(0, Number(mod.defendHeal(c)) || 0) : 0;
        const applyImmuneHeal = () => {
          if (immuneHealAmt > 0) heal(defender, immuneHealAmt);
        };
        const immuneHealDesc = immuneHealAmt > 0 ? '，恢复' + immuneHealAmt + '点生命' : '';

        const applyFireEffects = () => {
          const amount = typeof mod.defendBurn === 'function' ? Math.max(0, Number(mod.defendBurn(c)) || 0) : 0;
          if (amount > 0) eng.burn(opponent, amount);
          if (typeof mod.defendBurnSettle === 'function' && mod.defendBurnSettle(c)) eng.settleBurn(opponent);
          if (typeof mod.defendScorch === 'function' && mod.defendScorch(c)) {
            const service = window.FurryGame.StatusService;
            const before = service.amount(opponent, 'scorch');
            service.set(opponent, 'scorch', 1);
            if (!before) {
              const who = eng._who(opponent);
              eng.emit('buff', '[炙热]', null, { who, target: who, kind: 'scorch', stacks: 1 });
            }
          }
        };
        const applyAllExtras = () => { applyGuard(); applyFly(); applyDefendMagma(); applyAllLush(); applyAllHeal(); applyDiving(); applyGainCrit(); applyFireEffects(); };
        const allExtrasDesc = guardDesc + flyDesc + magmaDesc + allLushDesc + allHealDesc + divingDesc + gainCritDesc;

        const lushAmt = typeof mod.defendLush === 'function' ? (mod.defendLush(c) || 0) : 0;
        const applyLush = () => {
          if (lushAmt > 0) {
            _gainLush(eng, defender, lushAmt);
          }
        };
        const lushDesc = lushAmt > 0 ? '，获得' + lushAmt + '层茂盛' : '';

        if (typeof mod.defendImmune === 'function' && mod.defendImmune(c)) {
          if (mod.defendImmuneBuff?.(c)) {
            eng.cancelAttackDebuffs?.(owner, false);
            if (clearDebuffs) clearDebuffs(defender);
          }
          let counterDesc = '';
          if (typeof mod.defendCounter === 'function') {
            const counter = mod.defendCounter(c, d, defender, opponent, eng);
            if (counter > 0) {
              counterHit(opponent, counter);
              counterDesc = '，反击' + counter + '点伤害';
            }
          }
          applyClearSelfDebuffs();
          applyImmuneHeal();
          applyLush();
          applyPoison(); applyBleed(); applyHypothermia(); applyThorns(); applySandblind(); applyPoisonDrain();applyDrawSelf(); applyAllExtras();
          const clearText = (typeof mod.defendImmuneBuff === 'function' && mod.defendImmuneBuff(c))
            ? '，免疫buff，清除自身所有debuff'
            : '';
          return { remaining: 0, desc: '免疫所有伤害' + counterDesc + clearText + immuneHealDesc + lushDesc + suffix() + clearSelfDebuffsDesc + drawSelfDesc + allExtrasDesc };
        }

        const deckCompare = typeof mod.defendDeckCompare === 'function' ? mod.defendDeckCompare(c) : null;
        if (deckCompare && eng.piles && typeof eng._refillPile === 'function') {
          const npcOwner = owner === 'ai2' ? 'ai2' : 'ai';
          const npcPile = eng.piles[npcOwner] || eng.piles.ai;
          const playerPile = eng.piles.player;
          eng._refillPile(npcOwner);
          eng._refillPile('player');
          if (typeof applySandblind === 'function') applySandblind();
          const npcCard = npcPile && npcPile.deck.length ? npcPile.deck[npcPile.deck.length - 1] : null;
          const playerCard = playerPile && playerPile.deck.length ? playerPile.deck[playerPile.deck.length - 1] : null;
          const face = card => card && card.isNumberCard ? Math.max(0, Number(card.value) || 0) : 0;
          const npcValue = face(npcCard);
          const playerValue = face(playerCard);
          const succeeds = deckCompare.operator === '>=' ? npcValue >= playerValue : npcValue > playerValue;
          const label = card => card ? eng.cardText(card) : '无牌（按0点）';
          if (typeof eng.emit === 'function') {
            eng.emit('reveal',
              '熔岩蛞蝓牌库判定：怪物 ' + label(npcCard) + '（' + npcValue + '） / 玩家 ' + label(playerCard) + '（' + playerValue + '）；牌留在各自牌库顶',
              npcCard || playerCard,
              { who: npcOwner, from: 'deck', cards: [npcCard, playerCard].filter(Boolean), revealOwners: [npcOwner, 'player'],
                shortDesc: '怪物 ' + npcValue + ' / 玩家 ' + playerValue + (succeeds ? ' · 免疫伤害' : ' · 不减伤') });
          }
          const operation = deckCompare.operator === '>=' ? '≥' : '>';
          return {
            remaining: succeeds ? 0 : d,
            desc: '牌库顶判定：怪物' + npcValue + operation + '玩家' + playerValue
              + (succeeds ? '，免疫本次伤害' : '，不减免伤害') + '；两张判定牌放回各自牌库'
          };
        }

        const parasiteAmt = typeof mod.defendParasite === 'function' ? (mod.defendParasite(c) || 0) : 0;
        const applyParasite = () => {
          if (parasiteAmt > 0) {
            _gainParasite(eng, defender, parasiteAmt);
          }
        };
        const parasiteDesc = parasiteAmt > 0 ? '，获得' + parasiteAmt + '层寄生' : '';
        const applyLushAndParasite = () => { applyLush(); applyParasite(); };
        const lushParasiteDesc = lushDesc + parasiteDesc;


        if (typeof mod.defendSplit === 'function' && mod.defendSplit(c)) {
          const split = Math.ceil(d / 2);
          if (hurt) hurt(opponent, split);
          applyClearSelfDebuffs();
          applyImmuneHeal();
          applyPoison(); applyBleed(); applyHypothermia(); applyThorns(); applySandblind(); applyPoisonDrain();applyDrawSelf(); applyLushAndParasite(); applyAllExtras();
          return {
            remaining: split,
            desc: '均摊伤害，双方各受' + split + '点' + immuneHealDesc + suffix() + clearSelfDebuffsDesc + drawSelfDesc + lushParasiteDesc + allExtrasDesc
          };
        }

        if (typeof mod.defendHeal === 'function') {
          const healAmt = mod.defendHeal(c);
          if (healAmt > 0) {
            heal(defender, healAmt);
            if (typeof mod.defendBlock === 'function') {
              const block = mod.defendBlock(c, d, defender, eng);
              if (block > 0) {
                const remaining = Math.max(0, d - block);
                applyPoison(); applyBleed(); applyHypothermia(); applyThorns(); applySandblind(); applyPoisonDrain();applyLushAndParasite(); applyAllExtras();
                return {
                  remaining,
                  desc: '恢复' + healAmt + '生命，格挡' + block + '点' + suffix() + lushParasiteDesc + allExtrasDesc
                };
              }
            }
            applyClearSelfDebuffs();
            applyPoison(); applyBleed(); applyHypothermia(); applyThorns(); applySandblind(); applyPoisonDrain();applyLushAndParasite(); applyAllExtras();
            let remaining = d;
            const descParts = ['恢复' + healAmt + '生命'];
            if (typeof mod.defendCounter === 'function') {
              const counter = mod.defendCounter(c, d, defender, opponent, eng);
              if (counter > 0) {
                counterHit(opponent, counter);
                descParts.push('反击' + counter + '点伤害');
              }
            }
            return {
              remaining,
              desc: descParts.join('，') + suffix() + clearSelfDebuffsDesc + lushParasiteDesc + allExtrasDesc
            };
          }
        }

        const hasBlock = typeof mod.defendBlock === 'function';
        const hasCounter = typeof mod.defendCounter === 'function';
        if (hasBlock || hasCounter) {
          let remaining = d;
          const descParts = [];
          if (hasBlock) {
            const block = mod.defendBlock(c, d, defender, eng);
            if (block > 0) {
              remaining = Math.max(0, d - block);
              descParts.push('格挡' + block + '点');
            }
          }
          if (hasCounter) {
            const counter = mod.defendCounter(c, d, defender, opponent, eng);
            if (counter > 0) {
              counterHit(opponent, counter);
              descParts.push('反击' + counter + '点伤害');
            }
          }
          if (descParts.length) {
            applyClearSelfDebuffs();
            applyPoison(); applyBleed(); applyHypothermia(); applyThorns(); applySandblind(); applyPoisonDrain();applyDrawSelf(); applyLushAndParasite(); applyAllExtras();
            return {
              remaining: hasBlock ? remaining : d,
              desc: descParts.join('，') + suffix() + clearSelfDebuffsDesc + drawSelfDesc + lushParasiteDesc + allExtrasDesc
            };
          }
        }

        applyClearSelfDebuffs();
        applyPoison(); applyBleed(); applyHypothermia(); applyThorns(); applySandblind(); applyPoisonDrain();applyDrawSelf(); applyLushAndParasite(); applyAllExtras();
        if (typeof mod.defendBurnSettle === 'function' && mod.defendBurnSettle(c)) return { remaining: d, desc: '施加灼伤并结算' + allExtrasDesc };
        if (v === 1) return { remaining: Math.max(0, d - Math.ceil(d / 2)), desc: '1牌防御' + suffix() + clearSelfDebuffsDesc + drawSelfDesc + lushParasiteDesc + allExtrasDesc };
        return { remaining: d, desc: '直接承受' + suffix() + clearSelfDebuffsDesc + drawSelfDesc + lushParasiteDesc + allExtrasDesc };
      }
    };
  }

  function registerMonsterChar(mod) {
    const raw = AdvR.getMonster(mod.name) || AdvR.getBoss(mod.name);
    if (mod === raw) registerStagedMonster(mod);
    else CR.register(buildMonsterChar(mod));
  }

  function registerStagedMonster(mod) {
    const definitions = new Map();
    const atStage = stage => {
      const level = Math.max(1, Math.min(4, Math.trunc(Number(stage) || 1)));
      if (!definitions.has(level)) definitions.set(level, buildMonsterChar(applyStageMods(mod, level)));
      return definitions.get(level);
    };
    const base = buildMonsterChar(mod);
    const attackingStage = (eng, card, attacker) =>
      (card?.borrowedFrom && eng.s?.[card.borrowedFrom]?.encounterStage) || attacker?.encounterStage;

    CR.register(Object.assign(base, {
      atStage,
      turnStart(eng, actor, owner) {
        return atStage(actor.encounterStage).turnStart(eng, actor, owner);
      },
      attackEffectTiming(value, eng, attacker) {
        return atStage(attackingStage(eng, eng.s?.atkCard, attacker)).attackEffectTiming(value, eng);
      },
      damageAtSettlement(eng, value, attacker, target, attackerBeforeEffects, formula) {
        return atStage(attackingStage(eng, eng.s?.atkCard, attacker))
          .damageAtSettlement(eng, value, attacker, target, attackerBeforeEffects, formula);
      },
      damageAfterDefense(value, damage, defender, eng) {
        return atStage(defender.encounterStage).damageAfterDefense(value, damage, defender, eng);
      },
      effect(eng, value, card, attacker, ...args) {
        return atStage(attackingStage(eng, card, attacker)).effect(eng, value, card, attacker, ...args);
      },
      defend(eng, name, value, damage, card, defender, ...args) {
        return atStage(defender.encounterStage).defend(eng, name, value, damage, card, defender, ...args);
      }
    }));
  }

  function registerMonsterAI(mod) {
    AR.register({
      name: mod.name,

      attackScore(eng, v, c, x) {
        if (c && (c.magic || c.magicColor === 'purple')) return 100;
        if (c && (c.greenMagic || c.magicColor === 'green')) return 90;
        if (!c || !c.isNumberCard) return null;
        return v * 10 + 20;
      },

      defendScore(eng, v, c, top, x) {
        if (c && (c.magic || c.magicColor === 'purple')) return 100;
        if (c && (c.greenMagic || c.magicColor === 'green')) return 90;
        if (!c || !c.isNumberCard) return null;
        if (v < 0 || v > (mod.canDefendHigh ? 5 : 2)) return null;
        return v * 10 + 30 + (x.lethal ? 50 : 0);
      },

      keepScore(eng, c, x) {
        if (!c || !c.isNumberCard) return null;
        return c.value * 5;
      },

      skip() { return false; },
      specialEffect() { return null; }
    });
  }

  AdvR.allMonsters().forEach(mod => {
    registerStagedMonster(mod);
    registerMonsterAI(mod);
  });

  AdvR.allBosses().forEach(mod => {
    registerStagedMonster(mod);
    registerMonsterAI(mod);
  });

  // 技能面板/图鉴文案精简（与主角技能同一套写法）：伤害→🗡️、生命→❤️、格挡→🛡️、抽牌→🃏，
  // 只施加/获得1层时省略「1层」，「（向上取整）」统一由面板底部图例说明。
  // 规则词（不可防御、跳过防御、相同点伤害等）保持原样。
  function compactSkillText(text) {
    if (typeof text !== 'string' || !text) return text;
    return text
      .replace(/（向上取整）/g, '')
      .replace(/向上取整\(([^)]*)\)/g, '($1)')
      .replace(/格挡(至多)?([^，；：（]*?)点伤害/g, '格挡$1$2🛡️')
      .replace(/额外格挡(\d+)点/g, '额外格挡$1🛡️')
      .replace(/(?<!相同)点\[伤害\]/g, '🗡️')
      .replace(/(?<!相同)点伤害/g, '🗡️')
      .replace(/(^|[，；：、])造成([^，；：]*?🗡️)/g, '$1$2')
      .replace(/吸取([^，；：（]*?)点\[?生命\]?/g, '吸$1❤️')
      .replace(/恢复(\d+)点?\[?生命\]?/g, '回$1❤️')
      .replace(/抽取?(\d+)张(?:牌|🃏)/g, '抽$1🃏')
      .replace(/(施加|获得)1层/g, '$1');
  }

  function getAdventureNpcSkillDesc(charName, card, isDefend, opts = {}) {
    return compactSkillText(getAdventureNpcSkillDescRaw(charName, card, isDefend, opts));
  }

  function getAdventureNpcSkillDescRaw(charName, card, isDefend, opts = {}) {
    if (!card) return '';
    if (card.isItemCard) {
      if (card.magic || card.greenMagic || card.magicColor) {
        const isBoss = !!(AdvR.getBoss(String(charName || '').replace(/^AI\d*\s+/, '')));
        return card.greenMagic || card.magicColor === 'green'
          ? '恢复' + (isBoss ? 5 : 3) + '[生命]，清除自身所有负面状态，可继续出牌'
          : '恢复' + (isBoss ? 5 : 3) + '[生命]，清除玩家正面状态，可继续出牌';
      }
      if (typeof window.getItemDesc === 'function') {
        return window.getItemDesc(card) || '';
      }
      return '';
    }
    const name = String(charName || '').replace(/^AI\d*\s+/, '');
    let mod = AdvR.getMonster(name) || AdvR.getBoss(name);
    if (!mod) {
      return typeof window.getSkillDesc === 'function'
        ? (window.getSkillDesc(name, card, isDefend, { isAdventure: true }) || '')
        : '';
    }
    if (opts.stage) mod = applyStageMods(mod, opts.stage);
    if (isDefend && typeof mod.defendEscape === 'function' && mod.defendEscape(card)) return '立即逃离，无奖励';
    if (isPassNumber(mod, card)) {
      return isDefend ? '无防御效果' : '无进攻效果';
    }
    if (typeof mod.skillDescription === 'function') return mod.skillDescription(card, isDefend, opts);

    if (isDefend) {
    // FrozenOrca defend copy (ocean.md). Attack copy lives in the attack branch below.
    if (mod.name === 'FrozenOrca' && card.isNumberCard) {
      const v = card.value;
      if (v === 5) return '无防御效果';
      if (v >= 1 && v <= 2) {
        return '施加1层[流血]，格挡半数伤害（向上取整）';
      }
      if (v === 0) {
        const immune = typeof mod.defendImmune === 'function' && mod.defendImmune(card);
        return immune
          ? '免疫所有伤害，反击相同点伤害，清除自身所有负面状态'
          : '反击相同点伤害，清除自身所有负面状态';
      }
      return '无防御效果';
    }
    // DesertHyena defend: half counter 1/2/3; 0 counters 6 + crit + player discard (desert.md).
    if (mod.name === 'DesertHyena' && card.isNumberCard) {
      const v = card.value;
      if (v >= 1 && v <= 2) {
        const heal = typeof mod.defendHeal === 'function' ? (mod.defendHeal(card) || 0) : 0;
        return '反击一半伤害（向上取整）' + (heal > 0 ? '，恢复' + heal + '点生命' : '');
      }
      if (v === 0) {
        const heal = typeof mod.defendHeal === 'function' ? (mod.defendHeal(card) || 0) : 0;
        return '反击6点伤害，获得[暴击]，玩家弃1🃏'
          + (heal > 0 ? '，恢复' + heal + '点生命' : '');
      }
      return '无防御效果';
    }
    // Anubis defend copy (desert.md): keep doc order (clear first, then counter on 0).
    if (mod.name === 'Anubis' && card.isNumberCard) {
      const v = card.value;
      if (v >= 1 && v <= 2) {
        const heal = typeof mod.defendHeal === 'function' ? mod.defendHeal(card) : 0;
        return '反击3点伤害，恢复' + heal + '点生命';
      }
      if (v === 0) return '清除自身所有负面状态，反击相同点伤害';
      return '无防御效果';
    }
    // DesertSobek defend (desert.md): heal 1/2/3; immune 0 + conditional lush counter.
    if (mod.name === 'DesertSobek' && card.isNumberCard) {
      const v = card.value;
      const lushText = Number(opts.stage) >= 4 ? '；🟢额外获得[茂盛]' : '';
      if (v >= 1 && v <= 2) {
        const heal = typeof mod.defendHeal === 'function' ? (mod.defendHeal(card) || 0) : 3;
        return '恢复' + heal + '点生命' + lushText;
      }
      if (v === 0) return '免疫所有伤害；有[茂盛]则消耗1层反击3点伤害' + lushText;
      return '无防御效果';
    }
    // DesertBison defend: counter card value + bleed (desert.md).
    if (mod.name === 'DesertBison' && card.isNumberCard) {
      const v = card.value;
      if (v >= 1 && v <= 2) {
        const bleed = (Number(opts.stage) || 1) >= 4 ? 2 : 1;
        const counter = (Number(opts.stage) || 1) >= 4 ? 3 : 2;
        return '反击' + counter + '点伤害，施加' + bleed + '层[流血]';
      }
      return '无防御效果';
    }
    let parts = [];
      if (typeof mod.defendImmune === 'function' && mod.defendImmune(card)) {
        if (typeof mod.defendImmuneBuff === 'function' && mod.defendImmuneBuff(card)) {
          if (mod.name === 'ForestPanda' || mod.name === 'CastleCrow') {
            parts.push('清除自身负面状态，免疫本次伤害和负面状态');
          } else {
            parts.push('免疫本次伤害和负面状态');
          }
        } else {
          parts.push('免疫所有伤害');
        }
      }
      if (typeof mod.defendRollImmune === 'function' && mod.defendRollImmune(card)) {
        parts.push(mod.name === 'CastleGhost'
          ? (opts.stage >= 4 ? '投12面骰，1-6免疫伤害和状态' : '投12面骰，1-4免疫伤害和状态')
          : '投12面骰判定免疫伤害和状态');
      }
      if (typeof mod.defendHeal === 'function') {
        const healAmt = mod.defendHeal(card);
        if (healAmt > 0) parts.push('恢复' + healAmt + '点生命');
      }
      if (typeof mod.defendPoison === 'function') {
        const p = mod.defendPoison(card);
        if (p > 0) parts.push('施加' + p + '层[中毒]');
      }
      if (typeof mod.defendBleed === 'function') {
        const b = mod.defendBleed(card);
        if (b > 0) parts.push('施加' + b + '层[流血]');
      }
      if (typeof mod.defendHypothermia === 'function') {
        const h = mod.defendHypothermia(card);
        if (h > 0) parts.push('施加' + h + '层[失温]');
      }
      if (typeof mod.defendThorns === 'function') {
        const th = mod.defendThorns(card);
        if (th > 0) parts.push('施加' + th + '层[荆棘]');
      }
      if (typeof mod.defendSandblind === 'function') {
        const sb = mod.defendSandblind(card);
        if (sb > 0) parts.push('施加' + sb + '层[沙盲]');
      }
      if (typeof mod.defendPoisonDrain === 'function') {
        const pd = mod.defendPoisonDrain(card);
        if (pd && pd.poison > 0) {
          const extra = pd.drain > 0 ? '，额外吸取' + pd.drain + '点生命' : '';
          parts.push('施加' + pd.poison + '层[中毒]并按层数吸取生命' + extra);
        }
      }
      if (typeof mod.defendBlock === 'function') {
        if (mod.name === 'CastleFirefly') {
          const v = card && card.value;
          if (v >= 1 && v <= 2) {
            parts.push((opts.stage >= 4 ? '格挡1+玩家道具数🛡️' : '格挡1+玩家道具数÷2🛡️'));
          }
        } else if (mod.name === 'ForestPanda') {
          const base = Math.max(0, Number(mod.defendBlock(card, 8, { lush: 0 })) || 0);
          const withLush = Math.max(0, Number(mod.defendBlock(card, 8, { lush: 2 })) || 0);
          if (base > 0 || withLush > 0) {
            if (withLush > base) {
              parts.push('格挡' + base + '点伤害（有2层[茂盛]时额外格挡' + (withLush - base) + '点）');
            } else {
              parts.push('格挡' + base + '点伤害');
            }
          }
        } else {
          const b8 = mod.defendBlock(card, 8);
          const b4 = mod.defendBlock(card, 4);
          if (b8 > 0 || b4 > 0) {
            const rem8 = 8 - b8, rem4 = 4 - b4;
            if (rem8 === rem4 && rem8 < 8) parts.push('将伤害降低为' + rem8 + '点');
            else if (b8 === b4) {
              const capStyle = (mod.name === 'CastleBat' || mod.name === 'ForestDeer' || mod.name === 'ForestLadybug' || mod.name === 'FrozenOceanLynx' || mod.name === 'FrozenOceanTubeWorm' || mod.name === 'DesertLizard' || mod.name === 'DesertViper');
              parts.push((capStyle ? '格挡至多' : '格挡') + b8 + '点伤害');
            }
            else if (b8 === Math.ceil(8 / 2) && b4 === Math.ceil(4 / 2)) parts.push('格挡半数伤害（向上取整）');
            else if (b8 === Math.floor(8 / 2) && b4 === Math.floor(4 / 2)) parts.push('格挡半数伤害');
            else parts.push('格挡' + b8 + '点伤害');
          }
        }
      }
      if (typeof mod.defendCounter === 'function') {
        if (mod.name === 'FrozenOceanLynx') {
          const amt = mod.defendCounter(card, 8, null, { frozen: true });
          if (amt > 0) parts.push('若对手有[冷冻]，反击' + amt + '点伤害');
        } else {
          const c8 = mod.defendCounter(card, 8);
          const c4 = mod.defendCounter(card, 4);
          if (c8 > 0 || c4 > 0) {
            if (c8 === 8 && c4 === 4) parts.push('反击相同点伤害');
            else if (c8 !== c4 && c8 === Math.ceil(8 / 2) && c4 === Math.ceil(4 / 2)) parts.push('反击一半伤害（向上取整）');
            else parts.push('反击' + c8 + '点伤害');
          }
        }
      }
      if (typeof mod.defendPlayerDiscard === 'function' && mod.defendPlayerDiscard(card)) {
        parts.push('玩家选择1张手牌弃掉');
      }
      if (typeof mod.defendClearDebuffs === 'function' && mod.defendClearDebuffs(card)) {
        parts.push('清除自身所有负面状态');
      }
      if (typeof mod.defendGuard === 'function') {
        const g = mod.defendGuard(card);
        if (g > 0) parts.push('获得' + g + '层[守护]');
      }
      if (typeof mod.defendAllLush === 'function') {
        const al = mod.defendAllLush(card);
        if (al > 0) parts.push('全体友方获得' + al + '层[茂盛]');
      }
      if (typeof mod.defendLush === 'function') {
        const l = mod.defendLush(card);
        if (l > 0) parts.push('获得' + l + '层[茂盛]');
      }
      if (typeof mod.defendParasite === 'function') {
        const p = mod.defendParasite(card);
        if (p > 0) parts.push('获得' + p + '层[寄生]');
      }
      if (typeof mod.defendAllHeal === 'function') {
        const ah = mod.defendAllHeal(card);
        if (ah > 0) parts.push('全体友方恢复' + ah + '点生命');
      }
      if (typeof mod.defendDrawSelf === 'function') {
        const dd = mod.defendDrawSelf(card);
        if (dd > 0) parts.push('抽取' + dd + '张牌');
      }
      if (typeof mod.defendGainDiving === 'function' && mod.defendGainDiving(card)) {
        parts.push('获得[潜水]');
      }
      if (typeof mod.defendGainCrit === 'function') {
        const gc = Math.max(0, Number(mod.defendGainCrit(card)) || 0);
        if (gc > 0) parts.push('获得' + gc + '层[暴击]');
      }
      if (typeof mod.defendFly === 'function') {
        const f = Math.max(0, Number(mod.defendFly(card)) || 0);
        if (f > 0) parts.push('获得' + f + '层[飞翔]');
      }
      if (typeof mod.defendGainMagma === 'function') {
        const mAmt = Math.max(0, Number(mod.defendGainMagma(card)) || 0);
        if (mAmt > 0) parts.push('获得[熔脉]');
      }
      if (typeof mod.defendBurn === 'function') {
        const db = Math.max(0, Number(mod.defendBurn(card)) || 0);
        if (db > 0) parts.push('施加' + db + '层[灼伤]');
      }
      if (typeof mod.defendScorch === 'function' && mod.defendScorch(card)) {
        parts.push('施加[炙热]');
      }
      if (typeof mod.defendSplit === 'function' && mod.defendSplit(card)) {
        parts.push('与玩家均摊伤害（向上取整）');
      }
      return parts.length ? parts.join('，') : '无防御效果';
    }

    const ctx = {
      playerHandSize: Number(opts.playerHandSize) || 0,
      attackerHandSize: Number(opts.attackerHandSize) || 0,
      attackerHand: Array.isArray(opts.attackerHand) ? opts.attackerHand : [],
      playerPoison: Number(opts.playerPoison) || 0,
      attackerLush: opts.attackerLush == null ? (Number(mod.initialLush) || 0) : (Number(opts.attackerLush) || 0)
    };
    if (typeof mod.attackSkipEffect === 'function') {
      return mod.attackSkipDescription || '跳过进攻阶段';
    }
    // Keep ForestLadybug attack copy aligned with adventure/guide/forest.md
    // (formula for 1-3, lush-then-damage for 4-6; no live stack substitution).
    if (mod.name === 'ForestLadybug' && card.isNumberCard) {
      const v = card.value;
      const stageBonus = (Number(opts.stage) || 1) >= 3 ? 1 : 0;
      if (v >= 1 && v <= 2) {
        return '吸取' + (1 + stageBonus) + '+[茂盛]层数点[生命]（不可防御）';
      }
      if (v >= 3 && v <= 4) {
        return '获得1层[茂盛]，造成' + (4 + stageBonus) + '点[伤害]';
      }
      return '无进攻效果';
    }
    // CastleBat 4/5/6: drain scales with player bleed (castle.md).
    if (mod.name === 'CastleBat' && card.isNumberCard && card.value >= 3 && card.value <= 4) {
      return '吸取3+玩家[流血]层数点[生命]（不可防御）';
    }
    // FrozenWhale: AoE on 3/4, diving on 1/2, deferred hypothermia (ocean.md).
    if (mod.name === 'FrozenWhale' && card.isNumberCard) {
      const v = card.value;
      const stageBonus = (Number(opts.stage) || 1) >= 3 ? 1 : 0;
      if (v >= 1 && v <= 2) {
        return '造成' + (2 + stageBonus) + '点[伤害]，获得[潜水]';
      }
      if (v >= 3 && v <= 4) {
        return '所有其他角色各受' + (4 + stageBonus) + '点[伤害]（不可防御），防御后对玩家施加[失温]';
      }
      return '无进攻效果';
    }
    // ForestPython: poison-scaled formulas + conditional draw (forest.md).
    if (mod.name === 'ForestPython' && card.isNumberCard) {
      const v = card.value;
      const stageBonus = (Number(opts.stage) || 1) >= 3 ? 1 : 0;
      if (v >= 1 && v <= 2) {
        return '造成' + (2 + stageBonus) + '🗡️；玩家恰有1层[中毒]时，自身抽1🃏';
      }
      if (v >= 3 && v <= 4) {
        return '先施加[中毒]，再造成[中毒]层数×3🗡️';
      }
      if (v === 0) {
        return stageBonus
          ? '先施加[中毒]，再造成[中毒]层数×3+1🗡️（不可防御）'
          : '先施加[中毒]，再造成[中毒]层数×3🗡️（不可防御）';
      }
      return '无进攻效果';
    }
    // 幽魂进攻3、4展示出牌后的条件，不按当前手牌数提前判定。
    if (mod.name === 'CastleGhost' && card.isNumberCard && card.value >= 3 && card.value <= 4) {
      return '出牌后正好剩1张时，5+余牌点数🗡️；否则空过';
    }
    // CastleFox / FrozenOceanSamoyed: hand-size damage as formula (not live count).
    if ((mod.name === 'CastleFox' || mod.name === 'FrozenOceanSamoyed') && card.isNumberCard) {
      const v = card.value;
      const stage = Number(opts.stage) || 1;
      if (mod.name === 'CastleFox') {
        if (v >= 1 && v <= 2) {
          const dmg = v + 1 + (stage >= 3 ? 1 : 0);
          return '造成' + dmg + '点[伤害]（不可防御）';
        }
        if (v >= 3 && v <= 4) return '玩家防御前手牌数🗡️';
        return '无进攻效果';
      }
      if (v >= 1 && v <= 2) {
        return '玩家防御前手牌数🗡️' + (stage >= 3 ? '（不可防御）' : '');
      }
      if (v >= 3 && v <= 4) {
        return '造成5点[伤害]；玩家自选弃掉1🃏再防御';
      }
      return '无进攻效果';
    }
    // ForestDendrobatidFrog 3/4: poison-scaled formula.
    if (mod.name === 'ForestDendrobatidFrog' && card.isNumberCard && card.value >= 3 && card.value <= 4) {
      return '造成4+玩家[中毒]层数点[伤害]';
    }
    // ForestPiranha 1/2: bleed×2 formula (forest.md / SKILL_DATA).
    if (mod.name === 'ForestPiranha' && card.isNumberCard && card.value >= 1 && card.value <= 2) {
      return '造成玩家[流血]层数×2点[伤害]';
    }
    // FrozenOrca: diving + deferred hypothermia on 1/2/3, bleed on 4/5/6,
    // bleed-scaled damage on 0 (ocean.md). Defend copy is in the isDefend branch.
    if (mod.name === 'FrozenOrca' && card.isNumberCard) {
      const v = card.value;
      const stageBonus = (Number(opts.stage) || 1) >= 3 ? 1 : 0;
      if (v >= 1 && v <= 2) {
        return '造成' + (3 + stageBonus) + '点[伤害]，获得[潜水]，防御结束后施加1层[失温]';
      }
      if (v >= 3 && v <= 4) {
        return '造成' + (5 + stageBonus) + '点[伤害]，施加1层[流血]';
      }
      if (v === 0) {
        const base = 2 + stageBonus;
        return '先施加[流血]，再造成' + base + '+2×[流血]层数🗡️';
      }
      return '无进攻效果';
    }
    // FrozenPolarBear: buff-total damage on 1/2/3, crit+bleed on 4/5/6.
    if (mod.name === 'FrozenPolarBear' && card.isNumberCard) {
      const v = card.value;
      const stage3 = (Number(opts.stage) || 1) >= 3;
      if (v >= 1 && v <= 2) {
        return '造成玩家正负状态总层数点[伤害]';
      }
      if (v >= 3 && v <= 4) {
        const bleed = stage3 ? 2 : 1;
        return '造成4点[伤害]，获得1层[暴击]，施加' + bleed + '层[流血]';
      }
      return '无进攻效果';
    }
    // FrozenOceanOctopus: player-deck judgment on 1/2, diving on 3/4 (ocean.md).
    if (mod.name === 'FrozenOceanOctopus' && card.isNumberCard) {
      const v = card.value;
      if (v >= 1 && v <= 2) {
        return '玩家牌库顶判定，彩色4🗡️，黑白5🗡️';
      }
      if (v >= 3 && v <= 4) {
        return '造成6点[伤害]，获得[潜水]';
      }
      return '无进攻效果';
    }
    // FrozenKraken: player-deck judgment on 1/2, hand-size + crit + hypothermia on 3/4,
    // purge burst on 0 (ocean.md). Weak damage (<5) is unblockable (0 always, all cards stage3+).
    if (mod.name === 'FrozenKraken' && card.isNumberCard) {
      const v = card.value;
      if (v >= 1 && v <= 2) {
        return '玩家牌库顶判定，彩色按对应数字攻击；黑白算0🗡️，零伤跳过防御、获[潜水]并施加[冰封]';
      }
      if (v >= 3 && v <= 4) {
        return '玩家防御前手牌数🗡️，获得[暴击]，施加1层[失温]';
      }
      if (v === 0) {
        return '施加1层[失温]，清除自身负面状态，3+清除层数🗡️（不足5不可防御）';
      }
      return '无进攻效果';
    }
    // DesertSandworm: sandblind-conditional unblock on 1/2/3, parasite on 4/5/6 (desert.md).
    if (mod.name === 'DesertSandworm' && card.isNumberCard) {
      const v = card.value;
      const stageBonus = (Number(opts.stage) || 1) >= 3 ? 1 : 0;
      if (v >= 1 && v <= 2) {
        return '造成' + (4 + stageBonus) + '点[伤害]，若目标有[沙盲]则不可防御';
      }
      if (v >= 3 && v <= 4) {
        return '造成' + (5 + stageBonus) + '点[伤害]，获得[寄生]';
      }
      return '无进攻效果';
    }
    // DesertScarab: color-based buff on 1/2/3, fly on 4/5/6 (desert.md).
    if (mod.name === 'DesertScarab' && card.isNumberCard) {
      const v = card.value;
      if (v >= 1 && v <= 2) {
        return '造成' + mod.attackDamage(card, ctx) + '点[伤害]，按牌色施加：🔴→2层[灼伤]、🟡→[荆棘]、🔵→[冰封]、🟢→[中毒]';
      }
      if (v >= 3 && v <= 4) {
        return '造成' + mod.attackDamage(card, ctx) + '点[伤害]，获得1层[飞翔]';
      }
      return '无进攻效果';
    }
    // DesertScorpion: poison-conditional unblock on 1/2/3, unblockable thorns+poison on 4/5/6 (desert.md).
    if (mod.name === 'DesertScorpion' && card.isNumberCard) {
      const v = card.value;
      const stageBonus = (Number(opts.stage) || 1) >= 3 ? 1 : 0;
      if (v >= 1 && v <= 2) {
        return '造成' + (3 + stageBonus) + '点[伤害]，若目标有[中毒]则不可防御';
      }
      if (v >= 3 && v <= 4) {
        return '造成' + (2 + stageBonus) + '点[伤害]（不可防御），施加1层[荆棘]，施加1层[中毒]';
      }
      return '无进攻效果';
    }
    // DesertViper: poison on 1/2/3, poison-scaled drain on 4/5/6 (desert.md).
    if (mod.name === 'DesertViper' && card.isNumberCard) {
      const v = card.value;
      const stageBonus = (Number(opts.stage) || 1) >= 3 ? 1 : 0;
      if (v >= 1 && v <= 2) {
        return '造成3点[伤害]，施加1层[中毒]';
      }
      if (v >= 3 && v <= 4) {
        return '吸取' + (2 + stageBonus) + '+玩家[中毒]层数点生命（不可防御）';
      }
      return '无进攻效果';
    }
    // Conditional quicksand attack must be stated explicitly, not rendered as
    // unconditional damage by the generic description generator.
    if (mod.name === 'DesertAntlion' && card.isNumberCard) {
      const v = card.value;
      if (v >= 1 && v <= 2) {
        return '造成' + mod.attackDamage(card, ctx) + '点[伤害]，目标有[流沙]时不可防御';
      }
      if (v >= 3 && v <= 4) {
        return '造成' + mod.attackDamage(card, ctx) + '点[伤害]，施加1层[流沙]';
      }
      return '无进攻效果';
    }
    // DesertHyena: bleed-scaled 1/2/3, hand-size+bleed+crit 4/5/6, deck judge 0 (desert.md).
    if (mod.name === 'DesertHyena' && card.isNumberCard) {
      const v = card.value;
      const yellow = Object.assign({}, card, { color: 'YELLOW', chosenColor: 'YELLOW' });
      const yellowNote = mod.attackUnblockable?.(yellow) ? '（🟡不可防御）' : '';
      if (v >= 1 && v <= 2) {
        return '造成3+[流血]层数点[伤害]' + yellowNote;
      }
      if (v >= 3 && v <= 4) {
        return '施加1层[流血]，获得[暴击]，玩家防御前手牌数🗡️' + yellowNote;
      }
      if (v === 0) {
        return '翻开牌库顶1🃏：非零数字牌→点数×2点[伤害]' + yellowNote + '；否则2层[流血]+[荆棘]，抽1🃏';
      }
      return '无进攻效果';
    }
    // Anubis: color-based effect on 1/2/3, yellow-unblockable 4/5/6, self-restore 0 (desert.md).
    if (mod.name === 'Anubis' && card.isNumberCard) {
      const v = card.value;
      if (v >= 1 && v <= 2) {
        return '造成' + 4 + '点[伤害]，按牌色：🔴施加2层[灼伤]、🟡施加[流沙]、🔵施加[失温]、🟢获得[茂盛]';
      }
      if (v >= 3 && v <= 4) {
        return '造成' + 6 + '点[伤害]，若技能牌为🟡则不可防御';
      }
      if (v === 0) {
        return '恢复3点[生命]，清除自身所有负面状态，抽取2张牌';
      }
      return '无进攻效果';
    }
    // DesertSobek: bleed 1/2/3, color lush/crit 4/5/6, mutual lush + positive-scaled 0 (desert.md).
    if (mod.name === 'DesertSobek' && card.isNumberCard) {
      const v = card.value;
      const stageBonus = (Number(opts.stage) || 1) >= 3 ? 1 : 0;
      if (v >= 1 && v <= 2) {
        return '造成' + (4 + stageBonus) + '点[伤害]，施加1层[流血]';
      }
      if (v >= 3 && v <= 4) {
        return '造成' + (6 + stageBonus) + '点[伤害]；🟢获得[茂盛]、🟡获得[暴击]';
      }
      if (v === 0) {
        const bonus = mod.attackDamage(card, { playerPositiveBuffStacks: 1 }) - 3;
        return '双方获得[茂盛]，玩家每层正面状态→3🗡️' + (bonus > 0 ? '，总伤害+' + bonus : '') + '（≤3不可防御）';
      }
      return '无进攻效果';
    }
    // DesertBison attack: bleed before 2×/3× bleed-stack damage (desert.md).
    if (mod.name === 'DesertBison' && card.isNumberCard) {
      const v = card.value;
      const mult = (Number(opts.stage) || 1) >= 3 ? 3 : 2;
      if (v >= 1 && v <= 2) {
        return '施加1层[流血]，造成' + mult + '×[流血]层数点[伤害]';
      }
      if (v >= 3 && v <= 4) {
        return '造成2点[伤害]（不可防御），施加1层[流血]，获得1层[暴击]';
      }
      return '无进攻效果';
    }
    // DesertVulture: yellow-conditional sandblind/fly on 1/2/3, clear positive on 4/5/6 (desert.md).
    if (mod.name === 'DesertVulture' && card.isNumberCard) {
      const v = card.value;
      const stageBonus = (Number(opts.stage) || 1) >= 3 ? 1 : 0;
      if (v >= 1 && v <= 2) {
        return '造成' + (3 + stageBonus) + '点[伤害]，若技能牌为🟡施加2层[沙盲]，否则获得[飞翔]';
      }
      if (v >= 3 && v <= 4) {
        return '造成' + (5 + stageBonus) + '点[伤害]，清除玩家正面状态';
      }
      return '无进攻效果';
    }
    let parts = [];
    let dmg = 0;
    let scaleDmgDesc = null;
    if (typeof mod.attackRevealDraw === 'function' && mod.attackRevealDraw(card)) {
      const bonus = mod.attackRevealDrawBonus?.() || 0;
      parts.push('翻自身牌库顶，数字牌造成点数' + (bonus ? '+' + bonus : '') + '🗡️，魔法牌收入手牌');
    }
    const drainAmount = typeof mod.attackDrain === 'function'
      ? Math.max(0, Number(mod.attackDrain(card, ctx)) || 0)
      : 0;
    if (typeof mod.attackDamage === 'function') {
      const ctxBleed0 = Object.assign({}, ctx, { playerBleed: 0, playerPoison: 0, playerHandSize: 0 });
      const ctxBleed1 = Object.assign({}, ctx, { playerBleed: 1, playerPoison: 0, playerHandSize: 0 });
      const ctxPoison1 = Object.assign({}, ctx, { playerBleed: 0, playerPoison: 1, playerHandSize: 0 });
      const ctxHand1 = Object.assign({}, ctx, { playerBleed: 0, playerPoison: 0, playerHandSize: 1 });
      dmg = mod.attackDamage(card, ctxBleed0) || 0;
      const dmgBleed1 = mod.attackDamage(card, ctxBleed1) || 0;
      const dmgPoison1 = mod.attackDamage(card, ctxPoison1) || 0;
      const dmgHand1 = mod.attackDamage(card, ctxHand1) || 0;
      if (dmg !== dmgBleed1) {
        const per = dmgBleed1 - dmg;
        scaleDmgDesc = (dmg > 0 ? '造成' + dmg + '+' : '造成') + '玩家[流血]层数' + (per === 1 ? '' : '×' + per) + '点[伤害]';
      } else if (dmg !== dmgPoison1) {
        const per = dmgPoison1 - dmg;
        scaleDmgDesc = (dmg > 0 ? '造成' + dmg + '+' : '造成') + '玩家[中毒]层数' + (per === 1 ? '' : '×' + per) + '点[伤害]';
      } else if (dmg !== dmgHand1) {
        scaleDmgDesc = '玩家防御前手牌数🗡️';
      }
    } else if (card.isNumberCard) dmg = card.value || 0;
    if (scaleDmgDesc) {
      let line = scaleDmgDesc;
      if (typeof mod.attackUnblockable === 'function' && mod.attackUnblockable(card)) line += '（不可防御）';
      else if (typeof mod.attackUnblockableIfSelfBuff === 'function' && mod.attackUnblockableIfSelfBuff(card, { magmaVein: 1 })) line += '（自身有[熔脉]时不可防御）';
      parts.push(line);
    } else if (dmg > 0 && !drainAmount) {
      let line = '造成' + dmg + '点伤害';
      if (typeof mod.attackUnblockable === 'function' && mod.attackUnblockable(card)) {
        line += '（不可防御）';
      } else if (typeof mod.attackUnblockableIfSelfBuff === 'function' && mod.attackUnblockableIfSelfBuff(card, { magmaVein: 1 })) {
        line += '（自身有[熔脉]时不可防御）';
      }
      parts.push(line);
    }
    if (typeof mod.attackLush === 'function') {
      const l = mod.attackLush(card);
      if (l > 0) parts.push('获得' + l + '层[茂盛]');
    }
    if (typeof mod.attackGuard === 'function') {
      const g = mod.attackGuard(card);
      if (g > 0) parts.push('获得' + g + '层[守护]');
    }
    if (typeof mod.attackFly === 'function') {
      const f = mod.attackFly(card);
      if (f > 0) parts.push('获得' + f + '层[飞翔]');
    }
    if (typeof mod.attackGainCrit === 'function') {
      const gc = mod.attackGainCrit(card);
      if (gc > 0) parts.push('获得' + gc + '层[暴击]');
    }
    if (typeof mod.attackClearPositive === 'function' && mod.attackClearPositive(card)) {
      parts.push('清除玩家正面状态');
    }
    if (typeof mod.attackBleed === 'function') {
      const b = mod.attackBleed(card);
      if (b > 0) parts.push('施加' + b + '层[流血]');
    }
    if (typeof mod.attackSandblind === 'function') {
      const sb = mod.attackSandblind(card);
      if (sb > 0) parts.push('施加' + sb + '层[沙盲]');
    }
    if (typeof mod.attackQuicksand === 'function') {
      const q = mod.attackQuicksand(card);
      if (q > 0) parts.push('施加' + q + '层[流沙]');
    }
    if (typeof mod.attackThorns === 'function') {
      const th = mod.attackThorns(card);
      if (th > 0) parts.push('施加' + th + '层[荆棘]');
    }
    if (typeof mod.attackBurn === 'function') {
      const b = mod.attackBurn(card);
      if (b > 0) parts.push('施加' + b + '层[灼伤]');
    }
    if (typeof mod.attackBurnSettle === 'function' && mod.attackBurnSettle(card)) {
      parts.push('进行一次[灼伤]结算');
    }
    if (typeof mod.attackScorch === 'function' && mod.attackScorch(card)) {
      parts.push('施加[炙热]');
    }
    if (typeof mod.attackGainMagma === 'function') {
      const magma = Math.max(0, Number(mod.attackGainMagma(card)) || 0);
      if (magma > 0) parts.push('获得[熔脉]');
    }
    if (typeof mod.attackHarden === 'function') {
      const harden = Math.max(0, Number(mod.attackHarden(card)) || 0);
      if (harden > 0) parts.push('获得' + harden + '层[硬化]');
    }
    if (typeof mod.attackPoison === 'function') {
      const p = mod.attackPoison(card);
      if (p > 0) parts.push('施加' + p + '层[中毒]');
    }
    if (typeof mod.attackHypothermia === 'function') {
      const h = mod.attackHypothermia(card);
      if (h > 0) parts.push('施加' + h + '层[失温]');
    }
    if (typeof mod.attackBlind === 'function' && mod.attackBlind(card)) {
      parts.push('施加1层[致盲]');
    }
    if (typeof mod.attackFreeze === 'function' && mod.attackFreeze(card)) {
      parts.push('施加[冷冻]');
    }
    if (typeof mod.attackIceSeal === 'function' && mod.attackIceSeal(card)) {
      parts.push('施加[冰封]');
    }
    if (typeof mod.attackDrain === 'function') {
      const h = mod.attackDrain(card, ctx);
      if (h > 0) {
        // Drain is always unblockable by number defense (combat sets unblock=true).
        parts.push('吸取' + h + '点生命（不可防御）');
      }
    } else if (typeof mod.attackHeal === 'function') {
      const h = mod.attackHeal(card, ctx);
      if (h > 0) parts.push('恢复' + h + '点生命');
    }
    if (typeof mod.attackDiscardBeforeDefend === 'function' && mod.attackDiscardBeforeDefend(card)) {
      parts.push('玩家自选弃掉1🃏再防御');
    }
    if (typeof mod.attackStealItem === 'function' && mod.attackStealItem(card)) {
      parts.push('玩家随机丢失1个道具');
    }
    if (typeof mod.attackClearSelfDebuffs === 'function' && mod.attackClearSelfDebuffs(card)) {
      parts.push('清除自身所有负面状态');
    }
    if (typeof mod.attackDrawSelf === 'function') {
      // Describe conditional draws as a formula when they depend on poison stacks.
      const draw0 = attackDrawCount(mod.attackDrawSelf(card, Object.assign({}, ctx, { playerPoison: 0 })));
      const draw2 = attackDrawCount(mod.attackDrawSelf(card, Object.assign({}, ctx, { playerPoison: 2 })));
      const drawNow = attackDrawCount(mod.attackDrawSelf(card, ctx));
      if (draw2 && !draw0) {
        parts.push('玩家有=2层[中毒]时额外抽取' + draw2 + '张牌');
      } else if (drawNow > 0) {
        parts.push('抽取' + drawNow + '张牌');
      }
    }
    if (typeof mod.attackTransferDebuff === 'function' && mod.attackTransferDebuff(card)) {
      parts.push('将自身负面状态转给对手');
    }
    if (typeof mod.attackClearAllBuffs === 'function' && mod.attackClearAllBuffs(card)) {
      parts.push('清除双方正负状态');
    }
    return parts.length ? parts.join('，') : '无进攻效果';
  }

  window.AdventureMonsterBridge = {
    registerMonsterChar,
    registerMonsterAI,
    applyStageMods,
    getAdventureNpcSkillDesc,
    compactSkillText
  };
})();
