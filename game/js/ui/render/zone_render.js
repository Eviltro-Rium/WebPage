/* Table area rendering: discard top, attack/defend zones, judgment reveal,
 * error hints and the game-over dialog. */
(function (global) {
    const GameUI = global.GameUI;
    if (!GameUI) {
        console.error('[UI zones] GameUI must be loaded first');
        return;
    }
    const schedule = (fn, ms) => {
        const runtime = global.FurryGame && global.FurryGame.CombatRuntime;
        return runtime ? runtime.schedule(null, fn, ms) : setTimeout(fn, ms);
    };
    Object.assign(GameUI.prototype, {
        // 预览使用独立节点，不能作为已打出的牌参与飞行、弃牌或判定。
        _renderCardPreview(card) {
            const s = this.state;
            const screen = this.gameScreen;
            if (!screen || !screen.querySelector) return;
            const defending = s.phase === 'PLAYER_DEFEND';
            const allowed = card && (defending || s.phase === 'PLAYER_PLAY') && s.onlineCanAct !== false
                && !s.pendingBlackPlay && !s.needColorChoice && !s.pendingDialog && !s.busy
                && !this._isConsumingEvents
                && !(defending ? s.defCard || s.unblockDefend : s.atkCard)
                && (s.selectedReserveIndex != null || s.legalHand?.[s.selectedCard] !== false);
            const preview = allowed && screen.querySelector((defending ? '.defend-zone' : '.attack-zone') + ' .card-preview');
            for (const node of screen.querySelectorAll('.card-preview:not([hidden])')) {
                if (node === preview) continue;
                node.hidden = true;
                node.replaceChildren();
                delete node.dataset.key;
            }
            if (!preview) return;
            const who = card.borrowedMonsterName || this._combatDisplayName(s.player.name);
            const options = s.isAdventure ? this._adventureSkillDescOpts('player', card) : null;
            const skill = this._resolveHandSkillDesc(who, card, defending, options);
            // 只预估角色已有的纯减伤公式，不在 UI 里模拟出牌或预判随机效果。
            const incoming = s.pendingAttack?.damage ?? s.pendingDefenseDamage;
            const character = global.CharacterRegistry?.get(who);
            const remaining = defending && incoming > 0 && card.isNumberCard
                ? character?.damageAfterDefense?.(card.value, incoming, s.player) : null;
            const estimate = Number.isFinite(remaining) && remaining < incoming
                ? '预计格挡 ' + (incoming - remaining) + ' 点' : '效果预览';
            const key = JSON.stringify([card, skill, estimate]);
            if (preview.dataset.key === key) return;
            const text = document.createElement('div');
            const title = document.createElement('strong');
            title.textContent = estimate;
            text.appendChild(title);
            appendParsedSegments(text, parseSegments(skill || '无额外效果', ''));
            const [w, h] = currentZoneCardSize();
            preview.replaceChildren(renderCard(card, w, h, false), text);
            preview.dataset.key = key;
            preview.hidden = false;
        },

        _renderDiscardTop() {
            const s = this.state;
            const container = document.getElementById('discard-top');
            container.innerHTML = '';
            if (s.discardTop) {
                const cv = renderCard(s.discardTop, 60, 86, false);
                cv.classList.add('disabled'); cv.style.cursor = 'default';
                container.appendChild(cv);
            } else {
                container.innerHTML = '<span style="color:rgba(255,255,255,0.5);font-size:0.7rem">空</span>';
            }
        },

        _renderZones() {
            const s = this.state;
            const round = this.gameScreen?.querySelector?.('.round-info');
            if (round) {
                const attacker = this._stateAttackerKey(s);
                const name = attacker === 'player' ? '你' : this._fighterLabel(s[attacker]?.name);
                round.textContent = '第 ' + s.turn + ' 回合　' + name + '进攻';
                const attackTitle = this.gameScreen.querySelector('.attack-zone .zone-title');
                const damage = s.pendingAttack?.damage ?? s.pendingDefenseDamage;
                attackTitle.textContent = s.phase === 'PLAYER_DEFEND' && damage > 0 ? '进攻 · ' + damage + ' 点伤害' : '进攻';
            }
            const atkContainer = document.getElementById('atk-cards');
            const defContainer = document.getElementById('def-cards');

            // A black card remains selected in the hand while its color is
            // being chosen.  Hide any legacy/stale zone copy during that
            // transient state; the confirmed play event is the only point at
            // which the card should enter the table and animate.
            const pendingAttack = s.pendingBlackPlay && s.pendingBlackPlay.mode === 'attack';
            const pendingDefense = s.pendingBlackPlay && s.pendingBlackPlay.mode === 'defend';
            const visibleAtkCard = pendingAttack ? null : s.atkCard;
            const visibleDefCard = pendingDefense ? null : s.defCard;
            if (pendingAttack) this._hideZoneDesc('atk-desc');
            if (pendingDefense) this._hideZoneDesc('def-desc');
            const atkKey = visibleAtkCard ? JSON.stringify(visibleAtkCard) : 'empty';
            const defKey = visibleDefCard ? JSON.stringify(visibleDefCard) : 'empty';
            if (atkContainer.dataset.cardKey !== atkKey && visibleAtkCard) {
                atkContainer.innerHTML = '';
                const [zw, zh] = currentZoneCardSize();
                const cv = renderCard(visibleAtkCard, zw, zh, false, { isNpc: !!(s.isAdventure && s.atkOwner && s.atkOwner !== 'player') });
                cv.classList.add('zone-card');
                atkContainer.appendChild(cv);
                atkContainer.dataset.cardKey = atkKey;
                const atkOwner = s.atkOwner || s.activeAttacker || 'player';
                this._showCardSkillDesc('atk-desc', visibleAtkCard, atkOwner, false);
            } else if (atkContainer.dataset.cardKey !== 'empty' && !visibleAtkCard) {
                atkContainer.innerHTML = '<span style="color:rgba(255,255,255,0.5);font-size:0.7rem">等待出牌</span>';
                atkContainer.dataset.cardKey = 'empty';
                this._hideZoneDesc('atk-desc');
            }

            if (defContainer.dataset.cardKey !== defKey && visibleDefCard) {
                defContainer.innerHTML = '';
                const [zw, zh] = currentZoneCardSize();
                const cv = renderCard(visibleDefCard, zw, zh, false, { isNpc: !!(s.isAdventure && s.defOwner && s.defOwner !== 'player') });
                cv.classList.add('zone-card');
                defContainer.appendChild(cv);
                defContainer.dataset.cardKey = defKey;
                const defOwner = s.defOwner || (s.atkOwner === 'player' || s.activeAttacker === 'player'
                    ? (s.is1v2 ? (s.attackTarget || 'ai') : 'ai')
                    : 'player');
                this._showCardSkillDesc('def-desc', visibleDefCard, defOwner, true);
            } else if (defContainer.dataset.cardKey !== 'empty' && !visibleDefCard) {
                defContainer.innerHTML = '<span style="color:rgba(255,255,255,0.5);font-size:0.7rem">等待防御</span>';
                defContainer.dataset.cardKey = 'empty';
                this._hideZoneDesc('def-desc');
            }
        },

        _renderReveal() {
            const box = document.getElementById('reveal-cards');
            if (!box) return;
            // The state returned by the engine already contains the result of the
            // whole defense resolution.  Do not let that final snapshot paint a
            // judgment card while its preceding defense-card event is still being
            // animated; the reveal event itself owns the judgment area meanwhile.
            if (this._isConsumingEvents || (this.state.events||[]).some(evt=>evt.type==='reveal'||evt.type==='judgmentEnd')) return;
            const cards = this.state.revealCards || [];
            const pendingLoot = this.state.pendingDiceControl && this.state.pendingDiceControl.purpose === 'trophyDrop';
            // 牌面仍在场时，快照中的旧骰子结果不应使判定牌和说明重新渲染。
            // 结算后的快照可能还留着上轮骰值，空桌时不重新画回。
            const active = this.state.pendingDiceControl || this._clearedDiceKey !== JSON.stringify(this.state.diceRoll);
            const dice = active && !cards.length && !pendingLoot && this.state.diceRoll && this.state.diceRoll.purpose !== 'trophyDrop' ? this.state.diceRoll : null;
            this._judgmentCards=cards;
            const key = JSON.stringify({ cards, dice });
            if (box.dataset.cardKey === key) return;
            box.innerHTML = '';
            this._hideZoneDesc('reveal-desc');
            box.classList.toggle('reveal-multi', !dice && cards.length > 1);
            if (dice && Number.isFinite(Number(dice.value))) {
                const outcome = dice.outcome || this._inferD12Outcome(dice.desc, dice.value);
                this._paintD12(box, dice.value, { outcome });
                if (!this.state.pendingDiceControl) this._showZoneDesc('reveal-desc', this._diceCaption(dice.desc, dice.value, outcome));
            } else {

                const cw = cards.length > 1 ? 52 : 60;
                const ch = cards.length > 1 ? 74 : 86;
                for (const card of cards) {
                    const cv = renderCard(card, cw, ch, false);
                    cv.dataset.cardId=cardId(card);
                    cv.classList.add('revealed-card'); box.appendChild(cv);
                }
                if (cards.length) this._showZoneDesc('reveal-desc', cards.length > 1 ? '双方亮牌判定' : '翻牌判定');
            }
            box.dataset.cardKey = key;
        },

        // Use the same full-width combat sheet as other player decisions.
        _renderDiceControl() {
            const zone = document.getElementById('reveal-cards')?.closest('.reveal-zone');
            let panel = document.getElementById('dice-control-dialog');
            const pending = this.state && this.state.pendingDiceControl;
            const isLoot = pending && pending.purpose === 'trophyDrop';
            if (!pending || (!zone && !isLoot)) {
                if (panel) panel.remove();
                this._trophyControlEvent = null;
                return;
            }
            const mode = pending.mode || 'remote';
            const playerHp = this.state && this.state.player ? Number(this.state.player.hp) : 0;
            const key = pending.presentedThrough + ':' + pending.diceIndex + ':' + mode + ':' + pending.value + (mode === 'magician' ? ':' + playerHp : '');
            if (panel && panel.dataset.key === key && !!panel.closest('.trophy-settle-sheet') === !!isLoot) return;
            if (panel) panel.remove();
            panel = document.createElement('div');
            panel.id = 'dice-control-dialog';
            if (isLoot) {
                // The saved presentation restores monster rules and roll progress
                // even after the pending event has already been acknowledged.
                const evt = Object.assign({}, this._trophyControlEvent || {}, pending.presentation || {}, {
                    purpose: 'trophyDrop', value: pending.value, roll: pending.value, awaitControl: true
                });
                const overlay = this._showTrophySettlement(evt, true);
                panel.className = 'trophy-dice-control';
                overlay.querySelector('.trophy-settle-sheet').appendChild(panel);
            } else {
                panel.className = 'dialog-overlay dialog-sheet-overlay';
                document.body.appendChild(panel);
            }
            panel.dataset.key = key;
            const boxClass = isLoot ? 'dice-choice-box trophy-dice-choice' : 'dialog-box dialog-bottom-sheet dice-choice-box';
            const previewFace = value => {
                const box = zone?.querySelector('#reveal-cards');
                if (!isLoot && box?.querySelector('.d12-die')) this._paintD12(box, value);
            };
            const currentFace = Math.max(1, Math.min(12, Number(pending.value) || 1));
            let submitting = false;

            if (mode === 'special' || mode === 'twin') {
                const choices = mode === 'twin'
                    ? [[String(currentFace), { second: false }], [String(pending.secondFace), { second: true }]]
                    : [['不使用', { special: 'keep' }], ...pending.options.map(special => {
                        const label = global.AdventureRegistry.getItem(special).displayName;
                        return [label + (special === 'YinYangDie' ? ' → ' + (13 - currentFace) : special === 'TwinDice' ? ' · 二选一' : ' · 重投'), { special }];
                    })];
                panel.innerHTML = '<div class="' + boxClass + '"><h3>' + (mode === 'twin' ? '双子骰子 · 选择点数' : '当前 ' + currentFace + ' 点') + '</h3><div class="dice-magician-actions"></div></div>';
                const actions = panel.querySelector('.dice-magician-actions');
                for (const [title, payload] of choices) {
                    const button = document.createElement('button');
                    button.className = 'magician-option';
                    button.textContent = title;
                    button.onclick = async () => {
                        if (submitting || this._isHandlingAction || this._isConsumingEvents) return;
                        submitting = true;
                        try { await this._apiAction('chooseDiceControl', payload); }
                        finally { submitting = false; }
                    };
                    actions.appendChild(button);
                }
                return;
            }
            if (mode === 'magician') {
                const canPayHp = playerHp > 3;
                const canMinus = currentFace > 1 && canPayHp;
                const canPlus = currentFace < 12 && canPayHp;
                const hpNote = canPayHp ? '调整一次，消耗 3 点生命' : '生命不足，无法调整';
                const icon = typeof global.gameAssetUrl === 'function' ? global.gameAssetUrl('icons/items_icons/magician.webp') : '../icons/items_icons/magician.webp';
                panel.innerHTML = '<div class="' + boxClass + ' magician-choice">' +
                    '<div class="magician-choice-head"><img src="' + icon + '" alt="" width="32" height="32"><div><h3>魔术师</h3><p>' + hpNote + '</p></div></div>' +
                    '<div class="dice-magician-actions" role="group" aria-label="调整骰面">' +
                    '<button type="button" class="magician-option" data-adjust="-1"' + (canMinus ? '' : ' disabled aria-disabled="true"') +
                    '><b>−1</b><small>' + (canMinus ? '改为 ' + (currentFace - 1) : canPayHp ? '已到下限' : '生命不足') + '</small></button>' +
                    '<button type="button" class="magician-option magician-keep" data-keep><b>保留</b><small>不消耗生命</small></button>' +
                    '<button type="button" class="magician-option" data-adjust="1"' + (canPlus ? '' : ' disabled aria-disabled="true"') +
                    '><b>+1</b><small>' + (canPlus ? '改为 ' + (currentFace + 1) : canPayHp ? '已到上限' : '生命不足') + '</small></button>' +
                    '</div></div>';
                const submitAdjust = async (adjust) => {
                    if (submitting || this._isHandlingAction || this._isConsumingEvents) return;
                    if (adjust !== 0) {
                        const next = currentFace + adjust;
                        if (next < 1 || next > 12) return;
                    }
                    submitting = true;
                    if (adjust !== 0) previewFace(currentFace + adjust);
                    panel.querySelectorAll('button').forEach(button => button.disabled = true);
                    try {
                        await this._apiAction('chooseDiceControl', { adjust });
                    } finally {
                        submitting = false;
                        if (panel.isConnected) panel.querySelectorAll('button').forEach(button => {
                            button.disabled = button.getAttribute('aria-disabled') === 'true';
                        });
                    }
                };
                panel.querySelector('[data-keep]').onclick = () => submitAdjust(0);
                panel.querySelectorAll('[data-adjust]').forEach(button => {
                    button.onclick = () => submitAdjust(Number(button.dataset.adjust));
                });
                return;
            }

            panel.innerHTML = '<div class="' + boxClass + '"><h3>遥控骰子</h3>' +
                '<p>当前骰面：' + currentFace + '。选择新骰面会消耗 1 个遥控骰子。</p>' +
                '<div class="dice-face-grid" aria-label="选择骰面">' +
                Array.from({length:12},(_,i)=>{
                    const face = i + 1;
                    const same = face === currentFace;
                    return '<button type="button" data-face="'+face+'"'+(same?' disabled aria-disabled="true" class="dice-face-current"':'')+
                        ' aria-label="'+(same?'当前骰面 '+face+'（不可选）':'改为 '+face)+'">'+face+'</button>';
                }).join('') +
                '</div><button type="button" class="choice-row choice-secondary" data-keep>保留 ' + currentFace + ' · 不使用</button></div>';
            const submit = async (use,value) => {
                // Wait for event playback to release the action lock before submitting.
                if (submitting || this._isHandlingAction || this._isConsumingEvents) return;
                if (use && Number(value) === currentFace) return;
                submitting = true;
                if (use) previewFace(value);
                panel.querySelectorAll('button').forEach(button => button.disabled = true);
                try {
                    await this._apiAction('chooseDiceControl',{use,value});
                } finally {
                    submitting = false;
                    if (panel.isConnected) {
                        panel.querySelectorAll('button').forEach(button => {
                            const face = Number(button.dataset.face);
                            button.disabled = Number.isFinite(face) && face === currentFace;
                        });
                    }
                }
            };
            panel.querySelector('[data-keep]').onclick = () => submit(false);
            panel.querySelectorAll('[data-face]').forEach(button => {
                button.onclick = () => submit(true,Number(button.dataset.face));
            });
        },

        showError(msg) {
            const el = document.getElementById('error-hint');
            if (!el) return;
            el.textContent = msg; schedule(() => { el.textContent = ''; }, 2000);
        },

        _showGameOver() {
            const close = typeof this.onGameOverClose === 'function'
                ? action => this.onGameOverClose(action)
                : async () => {
                    await this._sessionDispatch('restart');
                    this.state = null; this._prevState = null;
                    if (this._pollInterval) clearInterval(this._pollInterval);
                    this.gameScreen.classList.remove('active');
                    this.selectScreen.classList.add('active');
                    this._selectedPlayerChar = null; this._selectedAIChar = null;
                    this._buildSelectScreen();
                };
            this.dialogs.showGameOver(this.state, close);
        }
    });
})(window);
