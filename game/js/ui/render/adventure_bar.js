/* Adventure in-combat item bar: consumable slots, accessory stacks and item
 * use flows that need extra choice dialogs. */
(function (global) {
    const GameUI = global.GameUI;
    if (!GameUI) {
        console.error('[UI adventure bar] GameUI must be loaded first');
        return;
    }
    // An inventory projection avoids cloning the map, decks and event history.
    function combatInventory(engine, state) {
        const detail = name => {
            if (typeof name !== 'string') return name;
            const def = window.AdventureRegistry.getItem(name);
            return def ? Object.assign({ name }, def) : { name, displayName: name };
        };
        const raw = engine && engine.s;
        return raw ? {
            consumables: (raw.consumables || []).map(detail),
            accessories: (raw.accessories || []).map(detail),
            consumableSlots: 6
        } : {
            consumables: state.adventureConsumables || [],
            accessories: state.adventureAccessories || [],
            consumableSlots: state.adventureConsumableSlots || 6
        };
    }
    Object.assign(GameUI.prototype, {
        _canUseAdventureCombatItem(s, def) {
            if (!s || !s.isAdventure || !def) return false;
            if (def.diceOnly) return false;
            if (['chargedBattery', 'tiboResetButton'].includes(def.combatUse) && s.phase !== 'PLAYER_PLAY') return false;
            if (s.busy) return false;
            if (s.needColorChoice) return false;
            if (s.player && (s.player.blind || 0) > 0 && def.kind === 'consumable') return false;
            if (def.combatUse === 'attackMod') return false;
            const scene = def.useScene || 'combat';
            if (scene !== 'combat' && scene !== 'both') return false;
            if (def.combatUse === 'dodge' || def.defendOnly) {
                return s.phase === 'PLAYER_DEFEND' && !!s.pendingAttack;
            }
            if (def.combatUse === 'bind') {
                return s.phase === 'PLAYER_PLAY' && !s.bindUsedThisTurn;
            }
            if (def.combatUse === 'chameleonPaint') {
                return s.phase === 'PLAYER_PLAY';
            }
            // 仅在可选出牌/防御牌时（含不可防御跳过窗口）；其他子阶段不可用
            return s.phase === 'PLAYER_PLAY' || s.phase === 'PLAYER_DEFEND';
        },

        _showCardMasterChoice(onChoose) {
            if (document.getElementById('card-master-choice-dialog')) return;
            const overlay = document.createElement('div');
            overlay.id = 'card-master-choice-dialog';
            overlay.className = 'dialog-overlay';
            overlay.innerHTML = '<div class="dialog-box" style="max-width:360px">' +
                '<div class="dialog-title">卡牌大师</div>' +
                '<div class="dialog-body" style="color:rgba(255,255,255,0.8);font-size:0.85rem;margin-bottom:12px">选择一项效果</div>' +
                '<div class="dialog-buttons" style="display:flex;flex-direction:column;gap:6px">' +
                '<button class="ctrl-btn btn-play" id="cm-draw2" style="width:100%">抽取两张牌</button>' +
                '<button class="ctrl-btn btn-discard" id="cm-mulligan" style="width:100%">弃掉全部手牌并重抽同等数量</button>' +
                '<button class="ctrl-btn btn-skip" id="cm-cancel" style="width:100%">取消</button>' +
                '</div></div>';
            document.body.appendChild(overlay);
            const close = () => overlay.remove();
            overlay.querySelector('#cm-draw2').addEventListener('click', () => { close(); onChoose('draw2'); });
            overlay.querySelector('#cm-mulligan').addEventListener('click', () => { close(); onChoose('mulligan'); });
            overlay.querySelector('#cm-cancel').addEventListener('click', close);
            overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
        },


        _startHandDiscardPicker(opts) {
            if (typeof HandDiscardPicker !== 'function') {
                console.error('[UI] HandDiscardPicker missing');
                return;
            }
            if (!this._handDiscardPickerInst) this._handDiscardPickerInst = new HandDiscardPicker(this);
            this._handDiscardPickerInst.start(opts);
        },

        /** Combat: eat snapshot.pendingHandDiscard via HandDiscardPicker. */
        _syncPendingHandDiscard() {
            const s = this.state;
            const pending = s && s.pendingHandDiscard;
            if (!pending || s.phase !== 'PLAYER_DISCARD') {
                if (this._handDiscardPickerInst && this._handDiscardPickerInst.isActive()
                    && this._handDiscardPickerInst._active
                    && this._handDiscardPickerInst._active.source === 'combatPending') {
                    this._handDiscardPickerInst.cancel(true);
                }
                return;
            }
            const hand = Array.isArray(s.playerHand) ? s.playerHand : [];
            const allowed = Array.isArray(pending.legalIndices)
                ? pending.legalIndices.slice()
                : (Array.isArray(s.legalHand)
                    ? s.legalHand.map((ok, i) => (ok ? i : -1)).filter(i => i >= 0)
                    : hand.map((_, i) => i));
            const selected = Array.isArray(s.selectedCards) ? s.selectedCards.slice()
                : (Array.isArray(pending.selected) ? pending.selected.slice() : []);
            const self = this;
            if (this._handDiscardPickerInst && this._handDiscardPickerInst.isActive()
                && this._handDiscardPickerInst._active
                && this._handDiscardPickerInst._active.source === 'combatPending') {
                const a = this._handDiscardPickerInst._active;
                a.cards = hand.slice();
                a.allowed = new Set(allowed);
                a.max = Math.max(1, pending.count || 1);
                a.title = pending.hint || a.title;
                a.allowCancel = pending.cancelable !== false;
                a.selected = selected;
                this._handDiscardPickerInst._ensureBar();
                this._handDiscardPickerInst._refreshBar();
                this._handDiscardPickerInst.bindHand();
                return;
            }
            this._startHandDiscardPicker({
                cards: hand.slice(),
                allowedIndices: allowed,
                max: pending.count || 1,
                title: pending.hint || '选择要弃掉的手牌',
                allowCancel: pending.cancelable !== false,
                selected: selected,
                onToggle: async (index) => {
                    if (self._isHandlingAction || self._isSelectingCard) return;
                    self._isSelectingCard = true;
                    try {
                        const result = typeof self._sessionDispatch === 'function'
                            ? await self._sessionDispatch('selectCard', { index })
                            : await Bridge.call('selectCard', { index });
                        if (result && !result.error) {
                            self.state = result;
                            self.updateDisplay();
                        } else if (result && result.error) {
                            self.showError(result.error);
                            if (result.state) { self.state = result.state; self.updateDisplay(); }
                        }
                    } finally {
                        self._isSelectingCard = false;
                    }
                },
                onConfirm: () => { void self._apiAction('doConfirmDiscard'); },
                onCancel: () => { void self._apiAction('doCancelDiscard'); }
            });
            if (this._handDiscardPickerInst && this._handDiscardPickerInst._active) {
                this._handDiscardPickerInst._active.source = 'combatPending';
            }
        },

        // Render crystal-ball choices with the same real card canvas and drag
        // ordering interaction used by Chan 5.
        _showCrystalBallChoice(cards, onChoose, onCancel) {
            if (document.getElementById('crystal-ball-choice-dialog')) return;
            const overlay = document.createElement('div'); overlay.id = 'crystal-ball-choice-dialog'; overlay.className = 'dialog-overlay';
            const box = document.createElement('div'); box.className = 'dialog-box'; box.style.maxWidth = '520px';
            box.innerHTML = '<div class="dialog-title">水晶球</div><div class="dialog-body" style="color:rgba(255,255,255,0.85);font-size:0.85rem;margin-bottom:12px">拖拽排序，最左侧为牌库顶</div>';
            const row = document.createElement('div'); row.className = 'chan-five-row crystal-ball-row';
            const order = cards.map((_, i) => i);
            const refresh = () => { const nodes = new Map([...row.children].map(node => [Number(node.dataset.sortIndex), node])); order.forEach(i => { if (nodes.get(i)) row.appendChild(nodes.get(i)); }); };
            cards.forEach((card, index) => {
                const node = renderCard(card, CARD_W, CARD_H, false); node.classList.add('crystal-ball-sort-card'); node.draggable = true; node.dataset.sortIndex = String(index);
                node.addEventListener('dragstart', event => { event.dataTransfer.setData('text/plain', String(index)); node.classList.add('dragging'); });
                node.addEventListener('dragend', () => node.classList.remove('dragging'));
                node.addEventListener('dragover', event => { event.preventDefault(); node.classList.add('drag-target'); });
                node.addEventListener('dragleave', () => node.classList.remove('drag-target'));
                node.addEventListener('drop', event => { event.preventDefault(); node.classList.remove('drag-target'); const from = Number(event.dataTransfer.getData('text/plain')); const fromPos = order.indexOf(from); const toPos = order.indexOf(index); if (fromPos >= 0 && toPos >= 0 && fromPos !== toPos) { order.splice(fromPos, 1); order.splice(toPos, 0, from); refresh(); } });
                row.appendChild(node);
            });
            box.appendChild(row);
            const actions = document.createElement('div'); actions.className = 'dialog-buttons';
            const reset = document.createElement('button'); reset.className = 'ctrl-btn btn-skip'; reset.textContent = '重置'; reset.onclick = () => { order.splice(0, order.length, ...cards.map((_, i) => i)); refresh(); };
            const confirm = document.createElement('button'); confirm.className = 'ctrl-btn btn-play'; confirm.textContent = '确认放回'; confirm.onclick = () => { overlay.remove(); onChoose(order.slice()); };
            // No cancel: peek already spent; cancel would let the player re-open forever.
            actions.append(reset, confirm); box.appendChild(actions); overlay.appendChild(box); document.body.appendChild(overlay);
        },

        // Chaos Orb: peek NPC deck top 3. Click a card to toggle keep vs discard;
        // relative keep order is fixed (no reordering).
        _showChaosOrbChoice(cards, onChoose, onCancel) {
            if (document.getElementById('chaos-orb-choice-dialog')) return;
            const overlay = document.createElement('div');
            overlay.id = 'chaos-orb-choice-dialog';
            overlay.className = 'dialog-overlay';
            const box = document.createElement('div');
            box.className = 'dialog-box';
            box.style.maxWidth = '560px';
            box.innerHTML = '<div class="dialog-title">混沌球</div>' +
                '<div class="dialog-body" style="color:rgba(255,255,255,0.85);font-size:0.85rem;margin-bottom:12px">' +
                '左侧为NPC牌库顶。点击卡牌切换：放回牌库 / 进入弃牌堆（不可调序）</div>';
            const row = document.createElement('div');
            row.className = 'chan-five-row crystal-ball-row';
            row.style.gap = '12px';
            const discard = cards.map(() => false);
            const paint = (wrap, index) => {
                wrap.style.outline = discard[index] ? '2px solid #f87171' : '2px solid #34d399';
                wrap.style.outlineOffset = '2px';
                wrap.style.opacity = discard[index] ? '0.72' : '1';
                const tag = wrap.querySelector('.chaos-orb-tag');
                if (tag) tag.textContent = discard[index] ? '弃牌堆' : '放回牌库';
                tag.style.color = discard[index] ? '#fca5a5' : '#6ee7b7';
            };
            cards.forEach((card, index) => {
                const wrap = document.createElement('button');
                wrap.type = 'button';
                wrap.className = 'chaos-orb-card-wrap';
                wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:6px;background:transparent;border:0;padding:4px;cursor:pointer;';
                const node = typeof renderCard === 'function'
                    ? renderCard(card, 70, 100, false)
                    : (() => { const el = document.createElement('div'); el.textContent = String(card.value != null ? card.value : '?'); return el; })();
                const tag = document.createElement('div');
                tag.className = 'chaos-orb-tag';
                tag.style.cssText = 'font-size:0.75rem;font-weight:700;';
                wrap.append(node, tag);
                wrap.addEventListener('click', () => {
                    discard[index] = !discard[index];
                    paint(wrap, index);
                });
                paint(wrap, index);
                row.appendChild(wrap);
            });
            box.appendChild(row);
            const actions = document.createElement('div');
            actions.className = 'dialog-buttons';
            const confirm = document.createElement('button');
            confirm.className = 'ctrl-btn btn-play';
            confirm.textContent = '确认';
            confirm.onclick = () => { overlay.remove(); onChoose(discard.slice()); };
            const cancel = document.createElement('button');
            cancel.className = 'ctrl-btn btn-skip';
            cancel.textContent = '取消';
            cancel.onclick = () => { overlay.remove(); if (onCancel) onCancel(); };
            actions.append(confirm, cancel);
            box.appendChild(actions);
            overlay.appendChild(box);
            document.body.appendChild(overlay);
            overlay.addEventListener('click', event => {
                if (event.target === overlay) { overlay.remove(); if (onCancel) onCancel(); }
            });
        },

        _renderAdventureItemBar(s) {
            const bar = document.getElementById('adventure-item-bar');
            if (this._itemTipAnchor && (!bar || !s.isAdventure)) this._hideTooltip();
            if (!bar) return;
            this._syncAdventureActionLayout(s);
            const activeBattle = window.AdventureBattleController && window.AdventureBattleController.activeEngine
                ? window.AdventureBattleController.activeEngine() : null;
            const advEngine = activeBattle && activeBattle._adventureEngine;
            if (!s.isAdventure) { bar.style.display = 'none'; return; }
            const snap = combatInventory(advEngine, s);
            const consumables = snap.consumables || [];
            const slots = snap.consumableSlots || 6;
            bar.style.display = 'flex';
            const inAttackMod = s.phase === 'ATTACK_MOD_CHOICE';

            let html = '<div class="adv-item-bar-title">道具</div><div class="adv-combat-item-slots">';
            const prevItems = this._prevItemNames || (this._prevItemNames = []);
            // 物品消耗或移位时，不能把旧槽位的选中状态交给另一件道具。
            const idx = this._selectedCombatItem;
            if (idx != null && (!consumables[idx] || (prevItems[idx] && prevItems[idx] !== consumables[idx].name)
                || !this._canUseAdventureCombatItem(s, window.AdventureRegistry.getItem(consumables[idx].name)))) {
                this._selectedCombatItem = null;
                this._updateUseItemButton();
            }
            const currentItemNames = [];
            const itemOccurrences = new Map();
            for (let i = 0; i < slots; i++) {
                const item = consumables[i];
                if (!item) {
                    html += '<div class="adv-combat-item-slot empty" title="空道具槽"></div>';
                    continue;
                }
                const occurrence = itemOccurrences.get(item.name) || 0;
                itemOccurrences.set(item.name, occurrence + 1);
                const renderKey = item.name + ":" + occurrence;
                currentItemNames.push(item.name);
                const def = window.AdventureRegistry.getItem(item.name);
                const isAttackModItem = def && def.combatUse === 'attackMod';
                const canUse = this._canUseAdventureCombatItem(s, def);
                const selectable = inAttackMod && this._isAttackModSelectableIndex(i, s);
                const selected = selectable && this._attackModSelectedItem === i;
                const itemSelected = !inAttackMod && canUse && this._selectedCombatItem === i;
                const isNew = !prevItems.includes(item.name);
                let cls = 'adv-combat-item-slot filled adv-combat-item';
                if (selectable) cls += ' attack-mod-selectable';
                if (selected) cls += ' attack-mod-selected';
                if (itemSelected) cls += ' item-selected';
                if (!canUse && !selectable) cls += ' disabled';
                if (isNew) cls += ' icon-appear';
                let modBadge = '';
                if (isAttackModItem && def.attackModUnblock) modBadge = '<span class="adv-combat-item-bonus">破防</span>';
                else if (isAttackModItem && def.attackModEvilRoulette) modBadge = '<span class="adv-combat-item-bonus">赌盘</span>';
                else if (isAttackModItem && def.attackModBonus) modBadge = '<span class="adv-combat-item-bonus">+' + def.attackModBonus + '</span>';
                html += '<button type="button" class="' + cls + '" data-item-index="' + i + '" data-render-key="' + renderKey + '" aria-pressed="' + !!(selected || itemSelected) + '"' + ((!canUse && !selectable) ? ' disabled' : '') + '>' +
                    (item.icon ? '<img src="' + item.icon + '" alt="" draggable="false">' : '') +
                    '<span class="adv-combat-item-name">' + item.displayName + '</span>' +
                    modBadge +
                    '</button>';
            }
            html += '</div>';

            if (s.charged || s.player?.gasMask) {
                html += '<div class="adv-item-bar-title">' +
                    [s.charged && '蓄电 +6', s.player?.gasMask && '防毒'].filter(Boolean).join(' · ') + '</div>';
            }
            const accessories = snap.accessories || [];
            const prevAccs = this._prevAccNames || (this._prevAccNames = []);
            const currentAccNames = accessories.map(a => a.name);
            const accGrouped = {};
            const accOrder = [];
            accessories.forEach((item) => {
                if (!item || !item.name) return;
                if (!accGrouped[item.name]) { accGrouped[item.name] = { item, count: 0 }; accOrder.push(item.name); }
                accGrouped[item.name].count++;
            });
            html += '<div class="adv-combat-acc-section"><div class="adv-item-bar-title">配饰</div><div class="adv-combat-acc-slots">';
            if (accOrder.length) {
                accOrder.forEach((name) => {
                    const g = accGrouped[name];
                    const item = g.item;
                    const tip = item.displayName + (g.count > 1 ? ' ×' + g.count : '') + ' — ' + item.description;
                    const animCls = !prevAccs.includes(item.name) ? ' icon-appear' : '';
                    const badge = g.count > 1 ? '<span class="adv-combat-acc-stack">×' + g.count + '</span>' : '';
                    html += '<div class="adv-combat-acc-slot' + animCls + '" data-acc-name="' + item.name + '" title="' + tip.replace(/"/g, '&quot;') + '">' +
                        (item.icon ? '<img src="' + item.icon + '" alt="' + item.displayName + '">' : '') +
                        badge +
                        '</div>';
                });
            } else {
                html += '<div class="adv-combat-acc-slot empty" title="暂无配饰">—</div>';
            }
            html += '</div></div>';

            this._prevItemNames = currentItemNames;
            this._prevAccNames = currentAccNames;
            const dom = window.FurryGame && window.FurryGame.RenderDOM;
            if (dom) dom.patchMarkup(bar,html);
            else if (bar._renderMarkup !== html) {bar.innerHTML=html;bar._renderMarkup=html;}
            const anchor = this._itemTipAnchor;
            if (anchor && (!bar.contains(anchor) || anchor._renderRetirement)) this._hideTooltip();
            this._bindItemBarEvents(bar,consumables,s,inAttackMod);
        },

        _syncAdventureActionLayout(s) {
            const screen = this.gameScreen || document.getElementById("game-screen");
            if (!screen) return;
            const isAdventure = !!(s && s.isAdventure);
            screen.classList.toggle("adventure-combat-layout", isAdventure);
            let panel = screen.querySelector('.adventure-inventory-panel');
            if (!isAdventure) {
                if (panel) panel.hidden = true;
                return;
            }

            const hand = screen.querySelector(".player-hand-zone");
            const controls = screen.querySelector("#controls");
            const itemBar = screen.querySelector("#adventure-item-bar");
            if (!hand || !controls || !itemBar) return;

            // Keep equipment and currency together below the hand controls.
            if (hand.nextElementSibling !== controls) hand.after(controls);
            if (!panel) {
                panel = document.createElement('details');
                panel.className = 'adventure-inventory-panel';
                panel.setAttribute('aria-label', '道具、配饰与货币');
                const summary = document.createElement('summary');
                summary.textContent = '道具、配饰与货币';
                panel.appendChild(summary);
                panel.open = true;
            }
            if (s.phase === 'ATTACK_MOD_CHOICE') panel.open = true;
            panel.hidden = false;
            if (controls.nextElementSibling !== panel) controls.after(panel);
            if (itemBar.parentElement !== panel) panel.appendChild(itemBar);
            const currency = screen.querySelector('#adventure-info-bar');
            if (currency && itemBar.nextElementSibling !== currency) itemBar.after(currency);
        },

        _bindItemBarEvents(bar, consumables, s, inAttackMod) {
            bar.querySelectorAll('[data-acc-name]').forEach(btn => {
                const name = btn.dataset.accName;
                const whetstone = name === 'BloodWhetstone' && inAttackMod && this._isAttackModSelectableIndex(-1, s);
                const active = whetstone || name === 'MoneyPower' || (name === 'Arsonist' && !s.arsonistUsed);
                btn.classList.toggle('active-accessory', active);
                btn.classList.toggle('selected', whetstone && this._attackModSelectedItem === -1);
                btn.tabIndex = active ? 0 : -1;
                if (active) btn.setAttribute('role', 'button');
                else btn.removeAttribute('role');
                btn.onclick = !active ? null : () => {
                    if (this._isHandlingAction || this._isConsumingEvents) return;
                    if (whetstone) {
                        this._attackModSelectedItem = this._attackModSelectedItem === -1 ? null : -1;
                        this._renderAdventureItemBar(this.state);
                        const confirm = document.getElementById('btn-attack-mod-confirm');
                        if (confirm) confirm.disabled = this._attackModSelectedItem == null;
                    } else if (name === 'Arsonist') {
                        this._chooseItemEffect([['全场各受5点伤害', name]], () => this._apiAction('useActiveAccessory', { name }));
                    } else void this._apiAction('useActiveAccessory', { name });
                };
                btn.onkeydown = event => {
                    if (active && ['Enter', ' '].includes(event.key)) { event.preventDefault(); btn.click(); }
                };
            });
            bar.querySelectorAll('[data-item-index]').forEach(btn => {
                if (btn._renderRetirement) return;
                const entry = consumables[btn.dataset.itemIndex];
                if (!entry) return;
                const description = entry.description || window.AdventureRegistry.getItem(entry.name)?.description;
                const hide = () => {
                    if (this._itemTipAnchor !== btn) return;
                    this._hideTooltip();
                };
                btn.onmouseenter = btn.onfocus = () => {
                    if (!description || btn._renderRetirement || !this._showAnchoredTooltip) return;
                    this._hideTooltip();
                    this._itemTipAnchor = btn;
                    this._showAnchoredTooltip(btn, entry.displayName || entry.name, body => {
                        body.textContent = description;
                    });
                };
                btn.onmouseleave = btn.onblur = hide;
                btn.onclick = (event) => {
                    hide();
                    // 首次点击立即选中，键盘激活的 detail 为 0。双击的第二次 click 不反选。
                    if (event.detail > 1 || this._isHandlingAction || this._isConsumingEvents || btn.disabled || btn._renderRetirement) return;
                    const idx = parseInt(btn.getAttribute('data-item-index'), 10);
                    const item = consumables[idx];
                    const def = item && window.AdventureRegistry.getItem(item.name);
                    if (inAttackMod && def && def.combatUse === 'attackMod' && this._isAttackModSelectableIndex(idx, s)) {
                        this._attackModSelectedItem = (this._attackModSelectedItem === idx) ? null : idx;
                        this._renderAdventureItemBar(this.state);
                        const confirmBtn = document.getElementById('btn-attack-mod-confirm');
                        if (confirmBtn) confirmBtn.disabled = this._attackModSelectedItem == null;
                        return;
                    }
                    if (btn.classList.contains('disabled')) return;
                    this._selectedCombatItem = (this._selectedCombatItem === idx) ? null : idx;
                    this._renderAdventureItemBar(this.state);
                    this._updateUseItemButton();
                };
                btn.ondblclick = async (event) => {
                    event.preventDefault();
                    if (inAttackMod || this._isHandlingAction || this._isConsumingEvents || btn.disabled || btn._renderRetirement) return;
                    const idx = parseInt(btn.getAttribute('data-item-index'), 10);
                    const item = consumables[idx];
                    const def = item && window.AdventureRegistry.getItem(item.name);
                    if (btn.classList.contains('disabled') || (def && def.combatUse === 'attackMod')) return;
                    this._selectedCombatItem = idx;
                    await this._useSelectedCombatItem();
                };
            });
        },

        _updateUseItemButton() {
            const btn = document.getElementById('btn-use-item');
            if (!btn) return;
            const idx = this._selectedCombatItem;
            if (idx == null) { btn.disabled = true; btn.textContent = '使用道具'; return; }
            const advEngine = window.AdventureBattleController && window.AdventureBattleController.activeEngine && window.AdventureBattleController.activeEngine()._adventureEngine;
            const snap = combatInventory(advEngine, this.state || {});
            const item = snap && (snap.consumables || [])[idx];
            btn.disabled = false;
            btn.textContent = item ? '使用[' + item.displayName + ']' : '使用道具';
        },

        _chooseItemEffect(options, submit) {
            const overlay = document.createElement('div');
            overlay.className = 'dialog-overlay';
            overlay.innerHTML = '<div class="dialog-box"><div class="dialog-buttons"></div></div>';
            const buttons = overlay.querySelector('.dialog-buttons');
            for (const [label, choice] of [...options, ['取消', null]]) {
                const button = document.createElement('button');
                button.textContent = label;
                button.className = 'ctrl-btn';
                button.onclick = () => { overlay.remove(); if (choice != null) void submit(choice); };
                buttons.appendChild(button);
            }
            document.body.appendChild(overlay);
        },

        async _useSelectedCombatItem() {
            if (this._isHandlingAction || this._isConsumingEvents) return;
            const idx = this._selectedCombatItem;
            if (idx == null) return;
            const s = this.state;
            const advEngine = window.AdventureBattleController && window.AdventureBattleController.activeEngine && window.AdventureBattleController.activeEngine()._adventureEngine;
            if (!advEngine || !s) return;
            const snap = combatInventory(advEngine, s);
            const consumables = snap.consumables || [];
            const item = consumables[idx];
            const def = item && window.AdventureRegistry.getItem(item.name);
            if (!item || !def) { this._selectedCombatItem = null; return; }
            if (!this._canUseAdventureCombatItem(s, def)) return;
            const run = async (choice) => {
                if (this._isHandlingAction || this._isConsumingEvents) return false;
                this._isHandlingAction = true;
                try {
                    const payload = { itemIndex: idx };
                    if (choice != null) {
                        if (Array.isArray(choice)) payload.choices = choice;
                        else payload.choice = choice;
                    }
                    const result = await Bridge.call('useAdventureCombatItem', payload);
                    if (result && !result.error) {
                        this._prevState = this.state;
                        this.state = result;
                        if (result.events && result.events.length) {
                            await this._consumeEvents(result.events);
                        }
                        this.updateDisplay();
                        return true;
                    }
                    return false;
                } finally {
                    this._isHandlingAction = false;
                }
            };
            this._selectedCombatItem = null;
            this._renderAdventureItemBar(s);
            this._updateUseItemButton();
            if (def.combatUse === 'strongInjection') {
                const registry = window.FurryGame.StatusRegistry;
                const options = registry.all.filter(d => d.polarity === 'buff' && d.stack &&
                    registry.has(s.player, d.id) && registry.amount(s.player, d.id) < d.max);
                if (options.length) return this._chooseItemEffect(options.map(d => [d.label, { status: d.id }]), run);
            }
            if (def.combatUse === 'executionDagger' && s.is1v2) {
                const targets = ['ai', 'ai2'].filter(k => s[k]?.alive && s[k].hp <= 8 && !window.AdventureRegistry.getBoss(s[k].name));
                if (targets.length) return this._chooseItemEffect(targets.map(target => [s[target].name + ' · ' + s[target].hp, { target }]), run);
            }
            if (def.combatUse === 'cardMaster') {
                this._showCardMasterChoice(choice => { void run(choice); });
                return;
            }
            // discardTalisman / furnace: engine beginHandDiscard → PLAYER_DISCARD
            // (Vixraps-style hand select + controls confirm/cancel). No popup.
            if (def.combatUse === 'crystalBall') {
                const preview = await Bridge.call('useAdventureCombatItem', { itemIndex: idx });
                if (!preview || preview.error) return;
                this._prevState = this.state;
                this.state = preview;
                this.updateDisplay();
                if (Array.isArray(preview.crystalBallCards) && preview.crystalBallCards.length) {
                    this._showCrystalBallChoice(preview.crystalBallCards, order => { void run({ order }); });
                }
                return;
            }
            if (def.combatUse === 'chaosOrb') {
                const preview = await Bridge.call('useAdventureCombatItem', { itemIndex: idx });
                if (!preview || preview.error) return;
                this._prevState = this.state;
                this.state = preview;
                this.updateDisplay();
                if (Array.isArray(preview.chaosOrbCards) && preview.chaosOrbCards.length) {
                    this._showChaosOrbChoice(preview.chaosOrbCards, discard => { void run({ discard }); }, async () => {
                        const cleared = await Bridge.call('useAdventureCombatItem', { itemIndex: idx, choice: { cancel: true } });
                        if (cleared && !cleared.error) { this.state = cleared; this.updateDisplay(); }
                    });
                }
                return;
            }
            if (def.combatUse === 'purify') {
                const player = s.player;
                const oppKey = s.attackTarget || (s.activeAttacker === 'ai2' ? 'ai2' : 'ai');
                const opponent = s[oppKey] && s[oppKey].alive ? s[oppKey] : (s.ai && s.ai.alive ? s.ai : null);
                const hasBuff = ch => ch && ((ch.burn || 0) > 0 || (ch.bleed || 0) > 0 ||
                    (ch.poison || 0) > 0 || (ch.thorns || 0) > 0 || (ch.sandblind || 0) > 0 || (ch.blind || 0) > 0 || (ch.iceSeal || 0) > 0 || (ch.bomb || 0) > 0 || ch.frozen || (ch.guard || 0) > 0 || (ch.fly || 0) > 0 || (ch.lush || 0) > 0 || (ch.parasite || 0) > 0 || (ch.crit || 0) > 0);
                if (!hasBuff(player) && !hasBuff(opponent)) return;
                this.dialogs.collectPurifyChoices(player, def.purifyCount || 1, choices => {
                    if (!choices.length) return;
                    void run(choices);
                }, { opponent });
                return;
            }
            if (def.combatUse === 'buffTransfer') {
                const player = s.player;
                const oppKey = s.attackTarget || (s.activeAttacker === 'ai2' ? 'ai2' : 'ai');
                const opponent = s[oppKey] && s[oppKey].alive !== false ? s[oppKey] : (s.ai || null);
                const registry = window.FurryGame && window.FurryGame.StatusRegistry;
                const hasTransferable = ch => {
                    if (!ch) return false;
                    if (registry) return registry.list(ch, def => !!def.transferable).length > 0;
                    return (ch.burn || 0) > 0 || (ch.bleed || 0) > 0 || (ch.poison || 0) > 0 ||
                        ch.frozen || (ch.blind || 0) > 0 || (ch.bomb || 0) > 0 || (ch.iceSeal || 0) > 0 ||
                        (ch.hypothermia || 0) > 0 || ch.hypnosis || ch.sleep || (ch.thorns || 0) > 0 || (ch.sandblind || 0) > 0 ||
                        (ch.guard || 0) > 0 || (ch.fly || 0) > 0 || (ch.crit || 0) > 0 ||
                        (ch.lush || 0) > 0 || (ch.parasite || 0) > 0 || ch.diving || ch.scorch ||
                        ch.chaos_red || ch.chaos_yellow || ch.chaos_blue || ch.chaos_green;
                };
                if (!hasTransferable(player) && !hasTransferable(opponent)) return;
                this.dialogs.showBuffTransferChoice(player, choice => { void run(choice); }, { opponent });
                return;
            }
            if (def.combatUse === 'chameleonPaint') {
                const groups = this._opponentCardGroups(s);
                if (!groups.some(group => group.cards && group.cards.length)) return;
                this.dialogs.showOpponentCardChoice(groups, ([choice]) => run(choice), {
                    title: '变色龙颜料 · 选择要暂借的牌', confirmLabel: '确认暂借', cancelable: true
                });
                return;
            }
            await run(null);
        },

        _syncOpponentCardChoice(s) {
            if (!s || s.onlineCanAct === false || this._isConsumingEvents || !this.dialogs) return;
            if (s.pendingDialog === 'leonZeroDiscard' && s.pendingLeonZeroDiscard) {
                const { groups, count } = s.pendingLeonZeroDiscard;
                this.dialogs.showOpponentCardChoice(groups, cards => this._apiAction('chooseLeonZeroDiscard', { cards }), {
                    decision: 'leonZeroDiscard', title: 'Leon 0牌 · 选择对手弃牌', count, confirmLabel: '确认弃牌'
                });
            } else if (s.pendingDialog === 'trophyDisarm' && s.pendingTrophyDisarm) {
                this.dialogs.showOpponentCardChoice(this._opponentCardGroups(s, s.pendingTrophyDisarm.targetKey),
                    ([choice]) => this._apiAction('chooseTrophyDisarm', choice), {
                        decision: 'trophyDisarm', title: '缴械 · 选择要弃掉的手牌', confirmLabel: '确认弃牌'
                    });
            } else if (s.isAdventure && s.phase === 'OPPONENT_CARD_CHOICE' && s.pendingOpponentSkill) {
                const { name, value } = s.pendingOpponentSkill;
                const target = s.opponentHandTarget || s.attackTarget || 'ai';
                this.dialogs.showOpponentCardChoice(this._opponentCardGroups(s, target),
                    ([{index}]) => this._apiAction('doOpponentCardConfirm', { index }), {
                        decision: 'opponentSkill', title: name + ' ' + value + '牌 · 选择对手手牌'
                    });
            }
        },

        _opponentCardGroups(s, onlyKey) {
            if (!s) return [];
            const keys = onlyKey ? [onlyKey] : (s.is1v2 ? ['ai', 'ai2'] : ['ai']);
            return keys.filter(key => s[key] && s[key].alive !== false).map(key => ({
                key,
                label: s[key].name ? `${s[key].name} · 手牌` : key,
                cards: Array.isArray(s[key + 'Hand']) ? s[key + 'Hand'] : (key === 'ai' && Array.isArray(s.aiHand) ? s.aiHand : [])
            }));
        },

        _updateAdventureInfo(s) {
            const bar = document.getElementById('adventure-info-bar');
            if (!bar) return;
            if (!s.isAdventure) { bar.style.display = 'none'; return; }
            bar.style.display = 'flex';
            const AC = window.AdventureCurrency;
            let html = '';
            if (AC && AC.GOLD_ICON && s.adventureGold != null) {
                html += '<span class="adv-info-currency"><img src="' + AC.GOLD_ICON + '" class="adv-info-icon" alt="金币">' + s.adventureGold + '</span>';
            }
            if (AC && AC.BEAST_ICON && s.adventureBeastTokens) {
                const tokens = s.adventureBeastTokens;
                for (const k of AC.ALL_BEAST_TYPES) {
                    if (tokens[k] > 0) {
                        html += '<span class="adv-info-currency"><img src="' + AC.BEAST_ICON[k] + '" class="adv-info-icon" alt="' + (AC.BEAST_LABEL[k] || k) + '">' + tokens[k] + '</span>';
              }
            }
            }
            const dom = window.FurryGame && window.FurryGame.RenderDOM;
            if(dom)dom.patchMarkup(bar,html);else if(bar._renderMarkup!==html){bar.innerHTML=html;bar._renderMarkup=html;}

            const npcDeckInfo = document.getElementById('npc-deck-info');
            const hasNpcPile = s.isAdventure && (s.aiDeckCount != null || s.aiDiscardCount != null);
            const pileText = '怪物牌库: ' + (s.aiDeckCount != null ? s.aiDeckCount : 0) +
                ' | 怪物弃牌库: ' + (s.aiDiscardCount != null ? s.aiDiscardCount : 0);
            if (npcDeckInfo) {
                npcDeckInfo.style.display = hasNpcPile ? '' : 'none';
                npcDeckInfo.textContent = pileText;
            }
        }
    });
})(window);
