/* Status and HP transitions shared by every battle mode. */
(function (global) {
    const root = global.FurryGame || (global.FurryGame = {});
    const kinds = root.CombatEvents && root.CombatEvents.DamageKinds || {
        NORMAL: 'normal', BLEED: 'bleed', POISON: 'poison', DRAIN: 'drain'
    };
    const eventTypes = root.CombatEvents && root.CombatEvents.Types || { HURT: 'hurt', HIT: 'hit', HEAL: 'heal', BUFF: 'buff', BLEED_SETTLE: 'bleedSettle' };
    const registry = root.StatusRegistry;
    const service = root.StatusService;
    const setStatus = (entity, id, value) => service ? service.set(entity, id, value) : null;
    const addStatus = (entity, id, amount) => service ? service.add(entity, id, amount) : null;
    const removeStatus = (entity, id, amount) => service ? service.remove(entity, id, amount) : null;

    const targetKey = (engine, entity) => {
        if (entity === engine.s.player) return 'player';
        if (engine.s.ai2 && entity === engine.s.ai2) return 'ai2';
        return 'ai';
    };

    const EngineStatus = {
        targetKey,

        hurt(engine, entity, amount, kind = false, opts = {}) {
            const damage = root.EngineDamage && root.EngineDamage.reduceUnblockable
                ? root.EngineDamage.reduceUnblockable(engine, entity, amount, opts)
                : Math.max(0, Number(amount) || 0);
            const hpBefore = entity.hp;
            entity.hp = Math.max(0, entity.hp - damage);
            entity.alive = entity.hp > 0;
            if (engine.name(entity) === 'Serenity') {
                if (entity.hp < 25) { if (service) setStatus(entity, 'bloodthirst', true); else entity.bloodthirst = true; }
            }
            if (damage <= 0 || opts.silent) return;

            const target = targetKey(engine, entity);
            const isBleed = kind === 'bleed' || kind === true;
            const isPoison = kind === 'poison';
            const isDrain = kind === 'drain';
            const isThorns = kind === 'thorns';
            if (isBleed || isPoison || isDrain || isThorns) {
                const damageKind = isDrain ? kinds.DRAIN : isBleed ? kinds.BLEED : isPoison ? kinds.POISON : (kinds.THORNS || 'thorns');
                const text = isDrain ? '吸血' : isBleed ? '流血' : isPoison ? '中毒' : '荆棘';
                engine.emit(eventTypes.HURT || 'hurt', `[${text}]🗡️${damage}`, null, {
                    who: target, target, amount: damage, hpBefore, hpAfter: entity.hp, kind: damageKind,
                    damageSource: root.EngineDamage && root.EngineDamage.isBuffDamage(Object.assign({kind}, opts)) ? 'buff' : (opts.damageSource || 'attack'),
                    bleed: isBleed, drain: isDrain, poison: isPoison, thorns: isThorns,
                    // Special attacks may keep their own consolidated feedback
                    // (for example, life steal shows one heal float only).
                    suppressFloat: !!(opts && opts.suppressFloat)
                });
                return;
            }
            engine.emit(eventTypes.HIT || 'hit', `受到${damage}点伤害`, null, {
                who: target, target, amount: damage, hpBefore, hpAfter: entity.hp, kind: kinds.NORMAL,
                damageSource: root.EngineDamage && root.EngineDamage.isBuffDamage(Object.assign({kind}, opts)) ? 'buff' : (opts.damageSource || 'attack')
            });
        },

        settleBleed(engine, entity, stacks) {
            const count = Math.max(0, Number(stacks) || 0);
            if ((entity.bleed || 0) <= 0 || count <= 0) return;
            const hpBefore = entity.hp;
            this.hurt(engine, entity, count, true, { silent: true });
            if (service) removeStatus(entity, 'bleed', 1); else entity.bleed--;
            const target = targetKey(engine, entity);
            engine.emit(eventTypes.BLEED_SETTLE || 'bleedSettle', `[流血]🗡️${count}，层数-1`, null, {
                who: target, target, amount: count, hpBefore, hpAfter: entity.hp, kind: kinds.BLEED
            });
        },

        heal(engine, entity, amount, kind = 'heal') {
            if (amount <= 0) return;
            const before = entity.hp;
            entity.hp = Math.min(entity.maxHp, entity.hp + amount);
            const actual = entity.hp - before;
            if (engine.name(entity) === 'Serenity') {
                if (before < 25 || entity.hp < 25) { if (service) setStatus(entity, 'bloodthirst', true); else entity.bloodthirst = true; }
            }
            const target = targetKey(engine, entity);
            const healTag = kind === 'wake' ? '苏醒' : kind === 'drain' ? '吸血' : kind === 'passive' ? '被动' : kind === 'lush' ? '茂盛' : kind === 'rest' ? '休憩' : '';
            const desc = (healTag ? `[${healTag}]` : '') + `❤️${actual}`;
            engine.emit(eventTypes.HEAL || 'heal', desc, null, { who: target, target, amount: actual, hpBefore: before, hpAfter: entity.hp, kind });
            if (kind !== 'drain' && kind !== 'wake' && engine.name(entity) === 'Serenity' && !entity.bloodthirst) {
                const passiveBefore = entity.hp;
                entity.hp = Math.min(entity.maxHp, entity.hp + 1);
                if (entity.hp > passiveBefore) engine.emit(eventTypes.HEAL || 'heal', '[被动]❤️1', null, { who: target, target, amount: entity.hp-passiveBefore, hpBefore: passiveBefore, hpAfter: entity.hp, kind: 'passive' });
            }
        },

        freeze(engine, entity, opts) {
            if (entity?.gasMask) return;
            if (engine.name(entity) === 'Serenity') return;
            const mod = typeof engine._getAdventureMod === 'function'
                ? engine._getAdventureMod(engine.name(entity)) : null;
            if (mod && mod.immuneFreeze) return;
            if (service) setStatus(entity, 'freeze', true); else entity.frozen = true;
            if (!opts || opts.silent !== true) {
                const target = targetKey(engine, entity);
                engine.emit(eventTypes.BUFF || 'buff', '[冷冻]', null, { who: target, target, kind: 'freeze', stacks: 1 });
            }
        },

        blind(engine, entity, opts) {
            if (entity?.gasMask) return;
            if (!entity) return;
            if (service) setStatus(entity, 'blind', 1); else entity.blind = 1;
            if (!opts || opts.silent !== true) {
                const target = targetKey(engine, entity);
                engine.emit(eventTypes.BUFF || 'buff', '[致盲]', null, { who: target, target, kind: 'blind', stacks: 1 });
            }
        },

        burn(engine, entity, amount, opts) {
            if (entity?.gasMask) return;
            if (amount <= 0) return;
            if (service) addStatus(entity, 'burn', amount); else entity.burn = Math.min(5, entity.burn + amount);
            if (!opts || opts.silent !== true) {
                const target = targetKey(engine, entity);
                engine.emit(eventTypes.BUFF || 'buff', `+${amount}[灼伤]`, null, { who: target, target, kind: 'burn', stacks: entity.burn });
            }
        },

        bleed(engine, entity, amount, opts) {
            if (entity?.gasMask) return;
            if (amount <= 0) return;
            if (service) addStatus(entity, 'bleed', amount); else entity.bleed = Math.min(3, entity.bleed + amount);
            if (!opts || opts.silent !== true) {
                const target = targetKey(engine, entity);
                engine.emit(eventTypes.BUFF || 'buff', `${amount > 1 ? amount : ''}[流血]`, null, { who: target, target, kind: 'bleed', stacks: entity.bleed });
            }
        },

        addGuard(engine, entity, amount, opts) {
            if (!entity || amount <= 0) return 0;
            const before = entity.guard || 0;
            if (service) addStatus(entity, 'guard', amount); else entity.guard = Math.min(5, before + amount);
            const added = (entity.guard || 0) - before;
            if (added > 0 && (!opts || opts.silent !== true)) {
                const target = targetKey(engine, entity);
                engine.emit(eventTypes.BUFF || 'buff', `+${added}[守护]`, null, {
                    who: target, target, kind: 'guard', stacks: entity.guard
                });
            }
            return added;
        },

        harden(engine, entity, amount, opts = {}) {
            opts = opts || {};
            if (!entity || amount <= 0) return 0;
            const before = service ? registry.amount(entity, 'harden') : (Number(entity.harden) || 0);
            if (service) addStatus(entity, 'harden', amount);
            else entity.harden = Math.min(2, before + amount);
            const added = (Number(entity.harden) || 0) - before;
            if (added > 0 && opts.silent !== true) {
                const target = targetKey(engine, entity);
                engine.emit(eventTypes.BUFF || 'buff', '+' + added + '[硬化]', null, {
                    who: target, target, kind: 'harden', stacks: entity.harden
                });
            }
            return added;
        },

        poison(engine, entity, amount, opts) {
            amount = Math.max(0, Number(amount) || 0);
            if (!entity || amount <= 0) return 0;
            const before = Number(entity.poison) || 0;
            if (service) addStatus(entity, 'poison', amount); else entity.poison = Math.min(2, (entity.poison || 0) + amount);
            const added = (Number(entity.poison) || 0) - before;
            if (added > 0 && (!opts || opts.silent !== true)) {
                const target = targetKey(engine, entity);
                engine.emit(eventTypes.BUFF || 'buff', `+${added}[中毒]`, null, { who: target, target, kind: 'poison', stacks: entity.poison, amount: added });
            }
            return added;
        },

        /** Max successful thorns fires per attack turn (attacker with thorns). */
        THORNS_TRIGGERS_PER_ATTACK_TURN: 2,
        _clearThornsTriggersLeft(entity) {
            if (!entity) return;
            entity.thornsTriggersLeft = 0;
        },
        /** Reset remaining fires when an attack turn starts (only if entity has thorns). */
        resetThornsTriggersForAttackTurn(entity) {
            if (!entity) return;
            if ((entity.thorns || 0) > 0) {
                entity.thornsTriggersLeft = EngineStatus.THORNS_TRIGGERS_PER_ATTACK_TURN;
            } else {
                entity.thornsTriggersLeft = 0;
            }
        },
        thorns(engine, entity, amount, opts) {
            if (!entity || amount <= 0) return;
            const before = entity.thorns || 0;
            if (service) addStatus(entity, 'thorns', amount);
            else entity.thorns = Math.min(1, before + amount);
            const added = Math.max(0, (entity.thorns || 0) - before);
            // Newly gained mid-turn: grant a full remaining budget for this attack turn.
            if (added > 0 && (before <= 0 || entity.thornsTriggersLeft == null)) {
                entity.thornsTriggersLeft = EngineStatus.THORNS_TRIGGERS_PER_ATTACK_TURN;
            }
            if (added > 0 && (!opts || opts.silent !== true)) {
                const target = targetKey(engine, entity);
                engine.emit(eventTypes.BUFF || 'buff', `+${added}[荆棘]`, null, {
                    who: target, target, kind: 'thorns', stacks: entity.thorns || 0
                });
            }
        },
        applyAttackSkillThorns(engine, entity) {
            if (!entity || !entity.alive || !(entity.thorns > 0)) return false;
            // Belt-and-suspenders if gained without going through thorns()/turnStart.
            if (entity.thornsTriggersLeft == null) {
                entity.thornsTriggersLeft = EngineStatus.THORNS_TRIGGERS_PER_ATTACK_TURN;
            }
            if (entity.thornsTriggersLeft <= 0) return false;
            entity.thornsTriggersLeft -= 1;
            engine.hurt(entity, 1, 'thorns');
            const who = targetKey(engine, entity);
            const label = who === 'player' ? '玩家' : (entity.name || 'AI');
            engine.emit(eventTypes.DESC || 'desc', label + '因[荆棘]受到1点独立伤害');
            return true;
        },
        sandblind(engine, entity, amount, opts) {
            if (!entity || amount <= 0) return;
            const before = entity.sandblind || 0;
            if (service) addStatus(entity, 'sandblind', amount);
            else entity.sandblind = Math.min(6, before + amount);
            const added = Math.max(0, (entity.sandblind || 0) - before);
            if (added > 0 && (!opts || opts.silent !== true)) {
                const target = targetKey(engine, entity);
                engine.emit(eventTypes.BUFF || 'buff', `+${added}[沙盲]`, null, {
                    who: target, target, kind: 'sandblind', stacks: entity.sandblind || 0
                });
            }
        },
        /** Returns true when the attack skill misses. Pass spends 1 stack; fail spends 2. */
        resolveSandblindOnAttackSkill(engine, entity) {
            if (!entity || !entity.alive) return false;
            const stacks = Math.max(0, Number(entity.sandblind) || 0);
            if (stacks <= 0) return false;
            const who = targetKey(engine, entity);
            const label = who === 'player' ? '玩家' : (entity.name || 'AI');
            const threshold = Math.min(12, stacks * 2);
            const roll = typeof engine.rollD12 === 'function'
                ? engine.rollD12('沙盲判定', { who })
                : 1 + Math.floor(Math.random() * 12);
            const failed = roll <= threshold;
            const spent = Math.min(stacks, failed ? 2 : 1);
            if (service) removeStatus(entity, 'sandblind', spent);
            else entity.sandblind = Math.max(0, stacks - spent);
            engine.emit(eventTypes.BUFF || 'buff', `-${spent}[沙盲]`, null, {
                who, target: who, kind: 'sandblind', stacks: entity.sandblind || 0
            });
            engine.emit(eventTypes.DESC || 'desc',
                label + (failed
                    ? `[沙盲]判定失败（${roll}≤${threshold}），技能落空，跳过防御`
                    : `[沙盲]判定通过（${roll}>${threshold}）`));
            return failed;
        },
        parasite(engine, entity, amount, opts) {
            if (!entity || amount <= 0) return;
            const before = entity.parasite || 0;
            if (service) service.add(entity, 'parasite', amount);
            else entity.parasite = Math.min(1, before + amount);
            const added = Math.max(0, (entity.parasite || 0) - before);
            const target = targetKey(engine, entity);
            if (added > 0 && (!opts || opts.silent !== true)) {
                engine.emit(eventTypes.BUFF || 'buff', `+${added}[寄生]`, null, {
                    who: target, target, kind: 'parasite', stacks: entity.parasite || 0
                });
            }
        },
        // engine is optional for older direct callers; when given, a single
        // floating text is emitted only if at least one status was removed.
        clearDebuffs(entity, engine) {
            if (!entity) return [];
            let removed;
            if (service) {
                removed = service.clearGroup(entity, 'debuff', 'all') || [];
                if (!(entity.thorns > 0)) entity.thornsTriggersLeft = 0;
            } else {
                removed = ['burn', 'bleed', 'poison', 'frozen', 'bomb', 'blind', 'iceSeal', 'hypothermia', 'thorns', 'sandblind', 'scorch']
                    .filter(key => entity[key]);
                entity.burn = 0; entity.bleed = 0; entity.poison = 0;
                entity.frozen = false; entity.bomb = 0; entity.blind = 0; entity.iceSeal = 0;
                entity.hypothermia = 0; entity.thorns = 0; entity.thornsTriggersLeft = 0; entity.sandblind = 0; entity.scorch = false;
            }
            EngineStatus._emitGroupClear(engine, entity, removed, 'clearDebuffs', '清除负面状态');
            return removed;
        },
        clearPositiveBuffs(entity, engine) {
            if (!entity) return [];
            let removed;
            if (service) {
                removed = service.clearGroup(entity, 'buff', 'all') || [];
            } else {
                removed = ['guard', 'fly', 'harden', 'crit', 'lush', 'parasite', 'diving', 'chaos_red', 'chaos_yellow', 'chaos_blue', 'chaos_green']
                    .filter(key => entity[key]);
                entity.guard = 0; entity.fly = 0; entity.crit = 0; entity.lush = 0;
                entity.harden = 0; entity.parasite = 0;
                entity.diving = false;
                entity.chaos_red = false; entity.chaos_yellow = false;
                entity.chaos_blue = false; entity.chaos_green = false;
            }
            EngineStatus._emitGroupClear(engine, entity, removed, 'clearBuffs', '清除正面状态');
            return removed;
        },
        _emitGroupClear(engine, entity, removed, kind, text) {
            if (!engine || typeof engine.emit !== 'function' || !engine.s || !removed || !removed.length) return;
            const target = targetKey(engine, entity);
            engine.emit(eventTypes.BUFF || 'buff', text, null, {
                who: target, target, kind, removed: removed.slice()
            });
        },
        clean(entity, all = false, kind = null) {
            if (!entity) return;
            if (service) {
                if (all) {
                    service.clearAll(entity);
                    entity.thornsTriggersLeft = 0;
                    return;
                }
                if (kind && service.clear(entity, kind)) {
                    if (kind === 'thorns' || !(entity.thorns > 0)) entity.thornsTriggersLeft = 0;
                    return;
                }
            }
            if (all) {
                entity.burn = 0; entity.bleed = 0; entity.poison = 0; entity.frozen = false;
                entity.bomb = 0; entity.blind = 0; entity.iceSeal = 0; entity.hypothermia = 0;
                entity.thorns = 0; entity.thornsTriggersLeft = 0; entity.sandblind = 0;
                entity.guard = 0; entity.fly = 0; entity.lush = 0; entity.crit = 0; entity.parasite = 0;
                entity.diving = false;
                entity.scorch = false;
                entity.chaos_red = false; entity.chaos_yellow = false;
                entity.chaos_blue = false; entity.chaos_green = false;
                return;
            }
            if (kind === 'burn' && entity.burn) entity.burn--;
            else if (kind === 'bleed' && entity.bleed) entity.bleed--;
            else if (kind === 'poison' && entity.poison) entity.poison--;
            else if (kind === 'thorns') { entity.thorns = 0; entity.thornsTriggersLeft = 0; }
            else if (kind === 'sandblind' && entity.sandblind) entity.sandblind--;
            else if (kind === 'freeze') entity.frozen = false;
            else if (kind === 'bomb') entity.bomb = 0;
            else if (kind === 'blind') entity.blind = 0;
            else if (kind === 'iceSeal' && entity.iceSeal) entity.iceSeal--;
            else if (kind === 'hypothermia' && entity.hypothermia) entity.hypothermia = 0;
            else if (kind === 'diving') entity.diving = false;
            else if (kind === 'scorch') entity.scorch = false;
            else if (kind === 'bloodthirst') { /* permanent mark */ }
            else if (kind === 'bind') { /* expires through its gameplay rule */ }
            else if (kind === 'guard' && entity.guard) entity.guard--;
            else if (kind === 'fly' && entity.fly) entity.fly--;
            else if (kind === 'lush' && entity.lush) entity.lush--;
            else if (kind === 'crit' && entity.crit) entity.crit--;
            else if (kind === 'parasite' && entity.parasite) entity.parasite--;
            else if (entity.burn) entity.burn--;
            else if (entity.bleed) entity.bleed--;
            else if (entity.poison) entity.poison--;
            else if (entity.bomb) entity.bomb = 0;
            else entity.frozen = false;
        },

        /**
         * Shared life-steal hit: optional fly/guard reduction, then hurt(kind=drain)
         * and heal attacker for HP actually lost. Defense-phase prompts are
         * bypassed by callers, while guard/fly can still reduce the hit.
         */
        drainAttack(engine, attacker, target, amount, opts = {}) {
            if (!attacker || !target) return 0;
            let remaining = Math.max(0, Number(amount) || 0);
            if (remaining <= 0) return 0;
            const hitOptions = Object.assign({type: 'drain', isDrain: true}, opts);
            remaining = root.EngineDamage && root.EngineDamage.reduceUnblockable
                ? root.EngineDamage.reduceUnblockable(engine, target, remaining, hitOptions) : remaining;
            hitOptions.hardenHandled = true;
            if (root.EngineDamage ? root.EngineDamage.canAvoid(opts) : opts.allowAvoidance !== false) {
                if (opts.forceDrainAvoidance && typeof engine.applyDrainAvoidance === 'function') {
                    remaining = engine.applyDrainAvoidance(target, remaining);
                } else if (typeof engine.applyDefenderAvoidance === 'function') {
                    remaining = engine.applyDefenderAvoidance(target, remaining);
                }
            }
            const before = target.hp;
            this.hurt(engine, target, remaining, 'drain', hitOptions);
            const taken = Math.max(0, before - target.hp);
            if (taken > 0) this.heal(engine, attacker, taken, 'drain');
            return taken;
        }
    };

    root.EngineStatus = Object.freeze(EngineStatus);
})(window);
