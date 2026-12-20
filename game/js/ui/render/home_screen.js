/* Home / character-select screen rendering. */
(function (global) {
    const GameUI = global.GameUI;
    if (!GameUI) {
        console.error('[UI home] GameUI must be loaded first');
        return;
    }
    Object.assign(GameUI.prototype, {
        _buildSelectScreen() {
            // Adventure NPCs are registered in CharacterRegistry so the shared
            // the battle controller can use them, but they must never be selectable as
            // player characters.  Check both the marker and the adventure
            // registries because HTTP character lists may omit custom fields.
            const chars = (this.characters || []).filter(ch => {
                if (ch && ch.adventureNpc) return false;
                const name = ch && ch.name;
                return !(window.AdventureRegistry && name &&
                    (window.AdventureRegistry.getMonster(name) || window.AdventureRegistry.getBoss(name)));
            });
            const charColors = { Ryan: '#e74c3c', Leon: '#3498db', Chan: '#2ecc71',
                Saiki: '#9b59b6', Blaze: '#e67e22', Serenity: '#1abc9c', Moze: '#7f8c8d', Knight: '#8e44ad', Vixraps: '#c0392b' };
            const charAvatar = { Ryan: 'avatars/Ryan.webp', Leon: 'avatars/Leon.webp', Chan: 'avatars/Chan.webp', Saiki: 'avatars/Saiki.webp', Blaze: 'avatars/Blaze.webp', Serenity: 'avatars/Serenity.webp', Moze: 'avatars/Moze.webp', Knight: 'avatars/Knight.webp', Otto: 'avatars/Otto.webp', Vixraps: 'avatars/Vixraps.webp', Fenric: 'avatars/Fenric.webp', RedFlag: 'avatars/RedFlag.webp' };

            let html = `<div class="home-shell${this._modeChosen ? ' home-shell-select' : ''}">`;
            html += `<header class="home-hero"><h1 class="game-title">Furry <span>Trial</span></h1>`;
            const mode = this._isAdventure ? '地牢冒险' : this._isLord ? '领主模式' : this._is1v2 ? '1v2 双雄' : '1v1 单挑';
            html += `<p class="home-tagline">${this._modeChosen ? mode + ' · 选择角色' : '回合制卡牌冒险'}</p></header>`;

            if (!this._modeChosen) {
                html += `<div class="home-panel home-panel-menu">`;
                html += `<button class="home-cta home-cta-adventure${this._isAdventure?' active':''}" id="adventure-start-btn" type="button">`;
                html += `<span class="home-cta-icon"><img src="${gameAssetUrl('icons/ui_icons/battle.webp')}" alt=""></span>`;
                html += `<span class="home-cta-copy"><span class="home-cta-label">开始冒险</span><span class="home-cta-hint">探索地牢，收集战利品</span></span></button>`;
                html += `<button class="home-online-btn" id="online-start-btn" type="button"><span class="home-cta-icon"><img src="${gameAssetUrl('icons/items_icons/crystal_ball.webp')}" alt=""></span><span><strong>在线对决</strong><small>创建或加入好友房间 · 测试中</small></span></button>`;
                html += `<div class="home-section-label">单机对战</div>`;
                html += `<div class="home-mode-grid"><button class="home-mode-btn" id="mode-1v1" type="button"><span class="home-mode-name">1v1</span><span class="home-mode-desc">单挑</span></button>`;
                html += `<button class="home-mode-btn" id="mode-1v2" type="button"><span class="home-mode-name">1v2</span><span class="home-mode-desc">双雄</span></button>`;
                html += `<button class="home-mode-btn" id="mode-lord" type="button"><span class="home-mode-name">领主</span><span class="home-mode-desc">模式</span></button></div>`;
                html += `<div class="home-secondary-row">`;
                html += `<button class="home-secondary-btn rules-entry-btn" id="rules-entry-btn" type="button"><span class="home-secondary-icon" aria-hidden="true"><img src="${gameAssetUrl('icons/items_icons/magic_book.webp')}" alt=""></span><span>规则介绍</span></button>`;
                html += `<button class="home-secondary-btn codex-entry-btn" id="codex-entry-btn" type="button"><span class="home-secondary-icon" aria-hidden="true"><img src="${gameAssetUrl('icons/items_icons/card_master.webp')}" alt=""></span><span>图鉴</span></button>`;
                html += `</div></div></div>`;
                const dom=window.FurryGame&&window.FurryGame.RenderDOM;
                if(dom)dom.replacePreservingImages(this.selectScreen,html);else this.selectScreen.innerHTML=html;
                global.FurryGame?.Sound?.mount(this.selectScreen.querySelector('.home-panel-menu'));
                const m1 = document.getElementById('mode-1v1');
                const m2 = document.getElementById('mode-1v2');
                const mL = document.getElementById('mode-lord');
                if (m1) m1.addEventListener('click', () => { this._is1v2 = false; this._isLord = false; this._isAdventure = false; this._modeChosen = true; this._resetSelection(); this._buildSelectScreen(); });
                if (m2) m2.addEventListener('click', () => { this._is1v2 = true; this._isLord = false; this._isAdventure = false; this._modeChosen = true; this._resetSelection(); this._buildSelectScreen(); });
                if (mL) mL.addEventListener('click', () => { this._is1v2 = false; this._isLord = true; this._isAdventure = false; this._modeChosen = true; this._resetSelection(); this._buildSelectScreen(); });
                const advBtn = document.getElementById('adventure-start-btn');
                if (advBtn) advBtn.addEventListener('click', () => { this._is1v2 = false; this._isLord = false; this._isAdventure = true; this._modeChosen = true; this._resetSelection(); this._buildSelectScreen(); });
                const onlineBtn = document.getElementById('online-start-btn');
                if (onlineBtn) onlineBtn.addEventListener('click', () => { window.location.href = 'online_game/index.html'; });
                const rulesBtn0 = document.getElementById('rules-entry-btn');
                if (rulesBtn0) rulesBtn0.addEventListener('click', () => {
                    if (window.RulesPage) { window.RulesPage.build(); this.selectScreen.classList.remove('active'); document.getElementById('rules-screen').classList.add('active'); }
                });
                const codexBtn0 = document.getElementById('codex-entry-btn');
                if (codexBtn0) codexBtn0.addEventListener('click', () => {
                    if (window.AdventureCodex) { window.AdventureCodex.show(document.getElementById('char-detail-screen')); this.selectScreen.classList.remove('active'); }
                });
                return;
            }

            html += `<div class="home-panel home-panel-select">`;
            html += `<button class="back-to-mode-btn" id="back-to-mode" type="button"><span aria-hidden="true">←</span> 返回模式选择</button>`;
            if (this._isAdventure) {
                html += `<div class="game-subtitle home-assign-status" id="assign-status">选择主角</div>`;
            } else {
                html += `<div class="assign-bar home-assign-bar"><button class="assign-btn active" id="assign-player" style="--ac:#3b82f6" type="button">玩家</button><button class="assign-btn" id="assign-bot1" style="--ac:#ef4444" type="button">Bot1</button>${(this._is1v2||this._isLord)?'<button class="assign-btn" id="assign-bot2" style="--ac:#a855f7" type="button">Bot2</button>':''}</div>`;
                html += `<div class="game-subtitle home-assign-status" id="assign-status">点击角色分配给 玩家</div>`;
            }
            html += `<div class="select-section"><div class="char-grid" id="char-grid">`;
            for (const ch of chars) {
                const avatar = charAvatar[ch.name];
                const iconHtml = avatar ? `<img class="char-avatar" src="${gameAssetUrl(avatar)}" alt="${ch.name}">` : `<div class="char-icon" style="background:${charColors[ch.name] || '#888'}">${ch.name[0]}</div>`;
                html += `<button type="button" class="char-card" data-name="${ch.name}">${iconHtml}<span class="char-name">${ch.name}</span><span class="char-type">${ch.type}</span><span class="char-hp">HP ${ch.hp}</span><span class="char-passive">${ch.passive}</span><span class="char-role-label"></span></button>`;
            }
            html += `</div></div>`;
            html += `<button class="start-btn home-start-btn" id="start-btn" type="button" disabled><span class="home-start-shine" aria-hidden="true"></span>开始游戏</button>`;
            if (this._isAdventure) {
                html += `<button class="start-btn home-test-btn" id="adventure-test-btn" type="button" disabled>进入测试</button>`;
            }
            html += `</div></div>`;

            const dom = window.FurryGame && window.FurryGame.RenderDOM;
            if (dom) dom.replacePreservingImages(this.selectScreen, html);
            else this.selectScreen.innerHTML = html;

            const updateAssignBtns = () => {
                const ap = document.getElementById('assign-player');
                const b1 = document.getElementById('assign-bot1');
                const b2 = document.getElementById('assign-bot2');
                [ap, b1, b2].forEach((btn, index) => {
                    if (!btn) return;
                    const active = this._assignMode === index + 1;
                    btn.classList.toggle('active', active);
                    btn.setAttribute('aria-pressed', String(active));
                });
                const labels = { 1: '玩家', 2: 'Bot1', 3: 'Bot2' };
                const status = document.getElementById('assign-status');
                if (status && !this._isAdventure) status.textContent = '点击角色分配给 ' + labels[this._assignMode];
            };

            const updateCardStyles = () => {
                this.selectScreen.querySelectorAll('.char-card').forEach(el => {
                    const name = el.dataset.name;
                    const isPlayer = this._selectedPlayerChar === name;
                    const isBot = this._selectedAIChar === name;
                    const isBot2 = this._selectedAI2Char === name;
                    el.classList.remove('role-player', 'role-bot', 'role-bot2');
                    if (isPlayer) el.classList.add('role-player');
                    if (isBot) el.classList.add('role-bot');
                    if (isBot2) el.classList.add('role-bot2');
                    const label = el.querySelector('.char-role-label');
                    const parts = [];
                    if (isPlayer) parts.push('玩家');
                    if (isBot) parts.push('Bot1');
                    if (isBot2) parts.push('Bot2');
                    label.textContent = parts.join(' & ');
                    el.setAttribute('aria-pressed', String(parts.length > 0));
                });
            };

            const checkReady = () => {
                const ready = this._isAdventure ? !!this._selectedPlayerChar : (this._selectedPlayerChar && this._selectedAIChar && (!(this._is1v2||this._isLord) || this._selectedAI2Char));
                document.getElementById('start-btn').disabled = !ready;
                const testBtn = document.getElementById('adventure-test-btn');
                if (testBtn) testBtn.disabled = !ready;
                if (ready && !this._isAdventure) {
                    const s = this._selectedPlayerChar + ' (玩家)  vs  ' + this._selectedAIChar + ' (Bot1)';
                    document.getElementById('assign-status').textContent = (this._is1v2||this._isLord) ? s + ' & ' + this._selectedAI2Char + ' (Bot2)' : s;
                }
            };

            updateAssignBtns();
            updateCardStyles();
            const apBtn = document.getElementById('assign-player');
            if (apBtn) apBtn.addEventListener('click', () => { this._assignMode = 1; updateAssignBtns(); });
            const b1Btn = document.getElementById('assign-bot1');
            if (b1Btn) b1Btn.addEventListener('click', () => { this._assignMode = 2; updateAssignBtns(); });
            const b2Btn = document.getElementById('assign-bot2');
            if (b2Btn) b2Btn.addEventListener('click', () => { this._assignMode = 3; updateAssignBtns(); });

            this.selectScreen.querySelectorAll('.char-card').forEach(el => {
                el.addEventListener('click', () => {
                    const name = el.dataset.name;
                    if (this._isAdventure) {
                        this._selectedPlayerChar = name;
                    } else if (this._assignMode === 1) this._selectedPlayerChar = name;
                    else if (this._assignMode === 2) this._selectedAIChar = name;
                    else if (this._assignMode === 3) this._selectedAI2Char = name;
                    updateCardStyles();
                    checkReady();
                });
            });

            document.getElementById('start-btn').addEventListener('click', () => {
                if (this._isAdventure) {
                    if (this._selectedPlayerChar) window.location.href = 'adventure/adventure.html?char=' + encodeURIComponent(this._selectedPlayerChar);
                    return;
                }
                console.log('[Start] isLord:', this._isLord, 'is1v2:', this._is1v2, 'player:', this._selectedPlayerChar, 'ai:', this._selectedAIChar, 'ai2:', this._selectedAI2Char);
                if (this._isLord) {
                    if (this._selectedPlayerChar && this._selectedAIChar && this._selectedAI2Char) { console.log('[Start] calling _startGameLord, exists:', !!this._startGameLord); this._startGameLord ? this._startGameLord() : this._startGame1v2(); }
                } else if (this._is1v2) {
                    if (this._selectedPlayerChar && this._selectedAIChar && this._selectedAI2Char) this._startGame1v2 ? this._startGame1v2() : this._startGame();
                } else {
                    if (this._selectedPlayerChar && this._selectedAIChar) this._startGame();
                }
            });
            const testBtn = document.getElementById('adventure-test-btn');
            if (testBtn) testBtn.addEventListener('click', () => {
                if (this._isAdventure && this._selectedPlayerChar) {
                    window.location.href = 'adventure/adventure.html?char=' + encodeURIComponent(this._selectedPlayerChar) + '&test=1';
                }
            });
            const mode1v1Btn = document.getElementById('mode-1v1');
            const mode1v2Btn = document.getElementById('mode-1v2');
            if (mode1v1Btn) mode1v1Btn.addEventListener('click', () => { this._is1v2 = false; this._isLord = false; this._isAdventure = false; this._resetSelection(); this._buildSelectScreen(); });
            if (mode1v2Btn) mode1v2Btn.addEventListener('click', () => { this._is1v2 = true; this._isLord = false; this._isAdventure = false; this._resetSelection(); this._buildSelectScreen(); });
            const modeLordBtn = document.getElementById('mode-lord');
            if (modeLordBtn) modeLordBtn.addEventListener('click', () => { this._is1v2 = false; this._isLord = true; this._isAdventure = false; this._resetSelection(); this._buildSelectScreen(); });
            const backBtn = document.getElementById('back-to-mode');
            if (backBtn) backBtn.addEventListener('click', () => { this._modeChosen = false; this._isAdventure = false; this._buildSelectScreen(); });

            const adventureBtn = document.getElementById('adventure-start-btn');
            if (adventureBtn) adventureBtn.addEventListener('click', () => {
                this._is1v2 = false; this._isLord = false; this._isAdventure = true; this._resetSelection(); this._buildSelectScreen();
            });

            // 屏幕断点变化（移动/桌面切换、设备旋转）时重绘，避免卡牌尺寸与CSS不一致
            if (typeof window !== 'undefined' && window.matchMedia && !this._layoutMediaQuery) {
                const mq = window.matchMedia('(max-width: 768px)');
                this._layoutMediaQuery=mq;
                const onChange = () => {
                    // 清掉 handRenderKey / zone cardKey 让下次 updateDisplay 强制重渲染
                    const ph = document.getElementById('player-hand');
                    if (ph) delete ph.dataset.handRenderKey;
                    const atk = document.getElementById('atk-cards');
                    if (atk) delete atk.dataset.cardKey;
                    const def = document.getElementById('def-cards');
                    if (def) delete def.dataset.cardKey;
                    if (this.state) this.updateDisplay();
                };
                if (mq.addEventListener) mq.addEventListener('change', onChange);
                else if (mq.addListener) mq.addListener(onChange);
                // Card dimensions depend on the breakpoint, not every toolbar/keyboard resize.
            }
        },

        _resetSelection() {
            this._assignMode = 1;
            this._selectedPlayerChar = null;
            this._selectedAIChar = null;
            this._selectedAI2Char = null;
        }
    });
})(window);
