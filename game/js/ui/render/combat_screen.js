/* Battle screen scaffolding: layout build, master updateDisplay pass and
 * state-diff animations. */
(function (global) {
    const GameUI = global.GameUI;
    if (!GameUI) {
        console.error('[UI combat screen] GameUI must be loaded first');
        return;
    }
    Object.assign(GameUI.prototype, {
        _buildGameScreen(dual = false) {
            const s = this.state || {};
            const screen = this.gameScreen;
            const watch = screen.classList.contains('watch-screen');
            const title = s.isOnline ? '在线对决' : s.isAdventure ? '冒险' : s.isLord ? '领主' : dual ? '双雄' : '';
            const fighter = (key, label) => `
                <div class="hp-section ${key === 'ai2' ? 'ai2-hp-section' : ''}" id="${key}-hp-section">
                    <img class="hp-avatar" id="${key}-avatar" alt="">
                    <span class="hp-name" id="${key}-name">${label}</span>
                    <span class="attacker-indicator">进攻方</span>
                    <span class="defender-indicator">防守方</span>
                    <div class="hp-bar-outer"><div class="hp-bar-inner" id="${key}-hp-bar"></div>
                        <span class="hp-text" id="${key}-hp-text"></span></div>
                    <div class="buff-icons" id="${key}-buffs"></div>
                    ${key === 'player' ? '<div class="player-passive"></div>' : `
                    <div class="ai-hands-stack"><div class="ai-hand-zone" data-owner="${key}">
                        <div class="zone-title">${label}</div><div class="ai-hand-row" id="${key}-hand"></div>
                    </div></div>`}
                </div>`;
            const zone = (kind, id, label, empty) => `
                <div class="${kind}-zone">
                    <div class="zone-title">${label}</div>
                    <div class="zone-cards" id="${id}-cards"><span>${empty}</span></div>
                    <div class="zone-desc" id="${id}-desc"></div>
                    <div class="card-preview" hidden></div>
                </div>`;
            screen.innerHTML = `
                <div class="top-bar">
                    <h1 class="game-title">Furry Trial ${title}</h1>
                    <span class="turn-info" id="turn-info">回合 1</span>
                    <span class="phase-info" id="phase-info">出牌阶段</span>
                    <div class="deck-area" id="deck-area">
                        <canvas id="deck-icon" width="40" height="52"></canvas>
                        <span class="deck-info" id="deck-info">牌堆 0</span>
                    </div>
                    <div class="npc-deck-info" id="npc-deck-info" style="display:none"></div>
                    <div class="hud-side-tools">
                        <button type="button" class="history-btn" aria-label="战斗记录">记录</button>
                        <button class="skill-book-btn" id="skill-book-btn" type="button" aria-label="角色技能" title="角色技能">📖</button>
                        <button class="menu-btn" id="menu-btn" type="button" aria-label="菜单">☰</button>
                    </div>
                </div>
                <div class="battle-layout">
                    <div class="battle-field">
                        <div class="opponents${dual ? ' dual' : ''}">
                            ${fighter('ai', dual ? '对手I' : '对手')}
                            ${dual ? fighter('ai2', '对手II') : ''}
                        </div>
                        <div class="ai-area">
                            <div class="play-zone"><div class="play-zone-row">
                                ${zone('attack', 'atk', '进攻', '等待出牌')}
                                ${zone('defend', 'def', '防御', '等待防御')}
                            </div></div>
                        </div>
                        ${s.isLord ? '<div class="lord-turn-hint" id="lord-turn-hint" style="display:none"></div>' : dual ? `
                        <div class="dual-dice-inline" id="dual-dice-inline" style="display:none">
                            <div class="lord-dice-label">骰子索敌</div>
                            <div class="lord-dice" id="dual-dice-num">?</div>
                            <div class="lord-dice-result" id="dual-dice-result"></div>
                        </div>` : ''}
                        ${fighter('player', '你')}
                        <div class="error-hint" id="error-hint"></div>
                        <div class="adventure-info-bar" id="adventure-info-bar" style="display:none"></div>
                        <div class="adventure-item-bar" id="adventure-item-bar" style="display:none"></div>
                        <div class="player-hand-zone"><div class="zone-title">你的手牌</div>
                            <div class="player-hand-layout">
                                <div class="hand-row" id="player-hand"></div>
                                <div class="reserve-zone" id="player-reserve" hidden></div>
                            </div>
                        </div>
                        <div class="controls" id="controls"></div>
                        <div class="action-desc" id="action-desc"></div>
                    </div>
                    <aside class="battle-side">
                        <div class="reveal-zone">
                            <div class="zone-title">判定</div>
                            <div class="reveal-card-area" id="reveal-cards"></div>
                            <div class="reveal-desc" id="reveal-desc"></div>
                            <div class="round-info"></div>
                        </div>
                        <div class="discard-zone">
                            <div class="zone-title">弃牌库顶</div>
                            <div class="discard-card-area" id="discard-top"></div>
                        </div>
                        ${watch ? '' : `
                        <section class="battle-log">
                            <div class="log-heading">
                                <button type="button" class="log-toggle" aria-expanded="true" aria-controls="battle-log-list">战斗记录</button>
                                <button type="button" class="history-btn">查看全部</button>
                            </div>
                            <ol id="battle-log-list"></ol>
                        </section>
                        <dialog class="history-dialog" aria-label="战斗记录">
                            <div class="log-heading">战斗记录 · 最近 60 条<form method="dialog"><button>关闭</button></form></div>
                            <ol></ol>
                        </dialog>`}
                    </aside>
                </div>`;
            this._battleLog = screen.querySelector('.battle-log ol');
            if (!watch) {
                const toggle = screen.querySelector('.log-toggle');
                toggle.onclick = () => {
                    this._battleLog.hidden = !this._battleLog.hidden;
                    toggle.setAttribute('aria-expanded', String(!this._battleLog.hidden));
                };
                const dialog = screen.querySelector('.history-dialog');
                screen.querySelectorAll('.history-btn').forEach(btn => btn.onclick = () => {
                    dialog.querySelector('ol').replaceChildren(...Array.from(this._battleLog.children, entry => entry.cloneNode(true)));
                    dialog.showModal();
                    dialog.querySelector('ol').scrollTop = 0;
                });
                const passive = global.CharacterRegistry?.get(s.player?.name)?.passive;
                if (passive) screen.querySelector('.player-passive').textContent = '被动　' + passive;
            }
            if (typeof this._bindMenuButton === 'function') this._bindMenuButton();
        },

        _fighterLabel(name) {
            const key = String(name || '').replace(/^AI\d*\s+/, '');
            const registry = global.AdventureRegistry;
            const npc = registry && (registry.getMonster(key) || registry.getBoss(key));
            return npc?.kind || key;
        },

        updateDisplay() {
            const s = this.state;
            if (!s || !s.player) return;
            const prev = this._prevState;
            if (prev && prev.phase !== s.phase) this._selectedCombatItem = null;

            const discardCount = s.discard != null
                ? s.discard
                : (s.discardBottomCount != null ? Number(s.discardBottomCount) + (s.discardTop ? 1 : 0) : 0);
            document.getElementById('deck-info').textContent = `牌堆: ${s.deck} | 弃牌库: ${discardCount}`;
            this._drawDeckIcon(s.deck);
            document.getElementById('turn-info').textContent = `回合 ${s.turn}`;
            let phaseText = s.phase === 'AI_DEFEND' && s.defenseSkipped ? '跳过防御' : (PHASE_NAMES[s.phase] || s.phase);
            if (s.isAdventure || s.isOnline) phaseText = String(phaseText).replace(/AI2/g, '敌人2').replace(/AI/g, '敌人');
            const phaseEl = document.getElementById('phase-info');
            phaseEl.textContent = phaseText;
            const phaseKind = /DEFEND|GUARD/.test(s.phase) ? 'defend'
                : (/JUDG|SETTLE|END|LOOT/.test(s.phase) ? 'settle' : 'attack');
            if (phaseEl.dataset.phaseKind !== phaseKind) phaseEl.dataset.phaseKind = phaseKind;

            this._updateHpBar('player', s.player);
            this._updateHpBar('ai', s.ai);
            this._updateBuffs('player', s.player);
            this._updateBuffs('ai', s.ai);
            const playerCharacter = this._combatDisplayName(s.player.name);
            const opponentCharacter = this._fighterLabel(s.ai.name);
            document.getElementById('player-name').textContent = s.isOnline && s.onlineNickname
                ? `${s.onlineAvatar || ''} ${s.onlineNickname} · ${playerCharacter}` : playerCharacter;
            document.getElementById('ai-name').textContent = s.isOnline && s.onlineOpponentNickname
                ? `${s.onlineOpponentAvatar || ''} ${s.onlineOpponentNickname} · ${opponentCharacter}` : opponentCharacter;
            this._updateAvatar('player', s.player.name);
            this._updateAvatar('ai', s.ai.name);
            const activeAttacker = this._stateAttackerKey ? this._stateAttackerKey(s) : (s.activeAttacker || (['AI_TURN', 'PLAYER_DEFEND', 'GUARD_CHOICE'].includes(s.phase) ? 'ai' : 'player'));
            this._updateAttackerIndicator(activeAttacker);

            const skipStateDiffAnimations = !!this._skipStateDiffAnimations;
            this._skipStateDiffAnimations = false;
            if (prev) this._detectAndPlayAnimations(prev, s, { skipEventBacked: skipStateDiffAnimations });

            // Event playback owns the hand DOM until its flight finishes.
            // A remote/local snapshot may arrive in the meantime; do not paint
            // the final hand early or the drawn card will flash twice.
            if (!this._handRenderingLocked()) {
                this._renderPlayerHand();
                this._renderAIHand();
            }
            this._renderDiscardTop();
            this._renderZones();
            this._renderReveal();
            this._renderDiceControl();
            this._renderControls();
            if (typeof this._syncPendingHandDiscard === 'function') this._syncPendingHandDiscard();
            this._updateAdventureInfo(s);
            this._renderAdventureItemBar(s);
            this._updateAdventureNpcLabels(s);

            const canShowDecisionDialog = s.onlineCanAct !== false;
            if (this.dialogs && typeof this.dialogs.syncCombatDialog === 'function') {
                this.dialogs.syncCombatDialog(s.pendingDialog, canShowDecisionDialog, s.phase);
            }
            this._syncOpponentCardChoice(s);
            if (canShowDecisionDialog && s.pendingDialog === 'foresee') this.dialogs.showForeseeDialog(s.pendingForesee);
            else if (canShowDecisionDialog && s.pendingDialog === 'purify') {
                this.dialogs.showPurifyChoice(s.player, picked => {
                    if (picked && picked.done) return this._apiAction('choosePurify', { done: true });
                    const kind = picked && picked.kind ? picked.kind : picked;
                    if (typeof kind !== 'string') return Promise.resolve();
                    return this._apiAction('choosePurify', { kind });
                });
            } else if (canShowDecisionDialog && s.pendingDialog === 'superPurify') {
                const targets = [{ key: 'player', label: '自己', ch: s.player }];
                if (s.ai && s.ai.alive) targets.push({ key: 'ai', label: s.ai.name + ' (对手)', ch: s.ai });
                if (s.is1v2 && s.ai2 && s.ai2.alive) targets.push({ key: 'ai2', label: s.ai2.name + ' (对手)', ch: s.ai2 });
                this.dialogs.showSuperPurifyChoice(targets, target => this._apiAction('chooseSuperPurifyTarget', { target }));
            } else if (canShowDecisionDialog && !this._isConsumingEvents && s.pendingDialog === 'guard') {
                this.dialogs.showGuardChoice(s.player, s.pendingGuardDamage, choice => {
                    if (choice && typeof choice === 'object') {
                        if (choice.action === 'fly') return this._apiAction('chooseFly');
                        if (choice.action === 'guard') return this._apiAction('chooseGuard', { stacks: choice.stacks });
                        return this._apiAction('chooseGuard', { stacks: 0 });
                    }
                    return this._apiAction('chooseGuard', { stacks: choice });
                });
            } else if (canShowDecisionDialog && !this._isConsumingEvents && s.pendingDialog === 'flyRetry') {
                this.dialogs.showFlyRetryChoice(s.player, s.pendingGuardDamage, choice => {
                    if (choice && choice.action === 'guard') return this._apiAction('chooseGuard', { stacks: choice.stacks });
                    if (choice && choice.action === 'none') return this._apiAction('chooseFlyContinue', { again: false, skipGuard: true });
                    return this._apiAction('chooseFlyContinue', { again: true });
                });
            } else if (canShowDecisionDialog && s.pendingDialog === 'purifyCrystal') {
                const oppKey = s.is1v2 ? (s.attackTarget || 'ai') : 'ai';
                const opponent = s[oppKey];
                this.dialogs.showPurifyChoice(s.player, picked =>
                    this._apiAction('choosePurifyCrystal', { choice: picked }),
                    { opponent, allowOpponent: true });
            } else if (canShowDecisionDialog && s.pendingDialog === 'mozeSeven') {
                const targets = [{ key: 'player', label: '自己（清除负面）', ch: s.player }];
                if (s.ai && s.ai.alive) targets.push({ key: 'ai', label: (s.ai.name || '对手') + '（清除正面）', ch: s.ai });
                this.dialogs.showSuperPurifyChoice(targets, target => this._apiAction('chooseMozeSeven', { choice: { target } }), 'Moze 7牌 · 选择目标');
            } else if (canShowDecisionDialog && s.pendingDialog === 'trophyPurify') {
                const pending = s.pendingTrophyPurify || {};
                const oppKey = pending.targetKey || s.attackTarget || 'ai';
                const opponent = s[oppKey] && s[oppKey].alive ? s[oppKey] : (s.ai && s.ai.alive ? s.ai : null);
                this.dialogs.collectPurifyChoices(s.player, Math.max(1, Number(pending.count) || 1), choices => {
                    if (!choices.length) return this._apiAction('chooseTrophyPurify', { done: true });
                    return this._apiAction('chooseTrophyPurify', { choices });
                }, { opponent });
            }

            if (s.phase === 'ATTACK_MOD_CHOICE') this._ensureAttackModChoicePrompt(s);
            else { this._attackModPromptOpen = false; this._attackModActive = false; }

            if (s.phase === 'GAME_OVER') this._showGameOver();
            this._prevState = s;
        },

        _detectAndPlayAnimations(prev, curr, options = {}) {
            // Draw fly-ins are owned exclusively by 'draw' events. Speculative
            // detection here raced with hand re-render and caused duplicate cards.
            this._animatedPlayerDraws = 0;
            const skipEventBacked = !!options.skipEventBacked;

            if (curr.player && prev.player) {
                // Adventure also needs state-diff floats when no event batch covered the gain
                // (events still take priority via skipEventBacked).
                if (!skipEventBacked && curr.player.guard > prev.player.guard) this.playFloatingText(`+${curr.player.guard - prev.player.guard}[守护]`, '#00bcd4', 'player');
                if (!skipEventBacked && (curr.player.fly || 0) > (prev.player.fly || 0)) this.playFloatingText(`+${(curr.player.fly || 0) - (prev.player.fly || 0)}[飞翔]`, '#a5b4fc', 'player');
                if (!skipEventBacked && (curr.player.crit || 0) > (prev.player.crit || 0)) this.playFloatingText(`+${(curr.player.crit || 0) - (prev.player.crit || 0)}[暴击]`, '#fbbf24', 'player');
                if (!skipEventBacked && (curr.player.lush || 0) > (prev.player.lush || 0)) this.playFloatingText(`+${(curr.player.lush || 0) - (prev.player.lush || 0)}[茂盛]`, '#4ade80', 'player');
                if (!skipEventBacked && (curr.player.parasite || 0) > (prev.player.parasite || 0)) this.playFloatingText(`+${(curr.player.parasite || 0) - (prev.player.parasite || 0)}[寄生]`, '#86efac', 'player');
                if (curr.player.bloodthirst && !prev.player.bloodthirst) this.playFloatingText('[嗜血触发]', '#ff315f', 'player');
                if (!curr.player.bloodthirst && prev.player.bloodthirst) this.playFloatingText('[退出嗜血]', '#f5b6c5', 'player');
                if (!skipEventBacked && curr.player.chaos_red && !prev.player.chaos_red) this.playFloatingText('[混沌-红]', '#ff4444', 'player');
                if (!skipEventBacked && curr.player.chaos_yellow && !prev.player.chaos_yellow) this.playFloatingText('[混沌-黄]', '#ffcc00', 'player');
                if (!skipEventBacked && curr.player.chaos_blue && !prev.player.chaos_blue) this.playFloatingText('[混沌-蓝]', '#4488ff', 'player');
                if (!skipEventBacked && curr.player.chaos_green && !prev.player.chaos_green) this.playFloatingText('[混沌-绿]', '#44cc44', 'player');
                const playerChaosReset = (prev.player.chaos_red && !curr.player.chaos_red)
                    || (prev.player.chaos_yellow && !curr.player.chaos_yellow)
                    || (prev.player.chaos_blue && !curr.player.chaos_blue)
                    || (prev.player.chaos_green && !curr.player.chaos_green);
                if (!skipEventBacked && playerChaosReset) this.playFloatingText('[混沌重制]', '#c084fc', 'player');
            }
            if (curr.ai && prev.ai) {
                if (!skipEventBacked && curr.ai.guard > prev.ai.guard) this.playFloatingText(`+${curr.ai.guard - prev.ai.guard}[守护]`, '#00bcd4', 'ai');
                if (!skipEventBacked && (curr.ai.fly || 0) > (prev.ai.fly || 0)) this.playFloatingText(`+${(curr.ai.fly || 0) - (prev.ai.fly || 0)}[飞翔]`, '#a5b4fc', 'ai');
                if (!skipEventBacked && (curr.ai.crit || 0) > (prev.ai.crit || 0)) this.playFloatingText(`+${(curr.ai.crit || 0) - (prev.ai.crit || 0)}[暴击]`, '#fbbf24', 'ai');
                if (!skipEventBacked && (curr.ai.lush || 0) > (prev.ai.lush || 0)) this.playFloatingText(`+${(curr.ai.lush || 0) - (prev.ai.lush || 0)}[茂盛]`, '#4ade80', 'ai');
                if (!skipEventBacked && (curr.ai.parasite || 0) > (prev.ai.parasite || 0)) this.playFloatingText(`+${(curr.ai.parasite || 0) - (prev.ai.parasite || 0)}[寄生]`, '#86efac', 'ai');
                if (curr.ai.bloodthirst && !prev.ai.bloodthirst) this.playFloatingText('[嗜血触发]', '#ff315f', 'ai');
                if (!curr.ai.bloodthirst && prev.ai.bloodthirst) this.playFloatingText('[退出嗜血]', '#f5b6c5', 'ai');
                if (!skipEventBacked && curr.ai.chaos_red && !prev.ai.chaos_red) this.playFloatingText('[混沌-红]', '#ff4444', 'ai');
                if (!skipEventBacked && curr.ai.chaos_yellow && !prev.ai.chaos_yellow) this.playFloatingText('[混沌-黄]', '#ffcc00', 'ai');
                if (!skipEventBacked && curr.ai.chaos_blue && !prev.ai.chaos_blue) this.playFloatingText('[混沌-蓝]', '#4488ff', 'ai');
                if (!skipEventBacked && curr.ai.chaos_green && !prev.ai.chaos_green) this.playFloatingText('[混沌-绿]', '#44cc44', 'ai');
                const aiChaosReset = (prev.ai.chaos_red && !curr.ai.chaos_red)
                    || (prev.ai.chaos_yellow && !curr.ai.chaos_yellow)
                    || (prev.ai.chaos_blue && !curr.ai.chaos_blue)
                    || (prev.ai.chaos_green && !curr.ai.chaos_green);
                if (!skipEventBacked && aiChaosReset) this.playFloatingText('[混沌重制]', '#c084fc', 'ai');
            }
        }
    });
})(window);
