/*
 * Combat feedback adapter.
 *
 * This module owns presentation-only effects: target lane mapping, floating
 * text, hit flashes, screen shake and particles. Keeping these methods out of
 * This makes new combat events easier to add without touching card rendering
 * or turn controls.
 */
(function (global) {
    const GameUI = global.GameUI;
    if (!GameUI) {
        console.error('[UI feedback] GameUI must be loaded first');
        return;
    }
    const runtime = global.FurryGame && global.FurryGame.CombatRuntime;
    const motion = ms => global.FurryGame?.CombatPlayback?.motion(ms) ?? ms;
    const schedule = (fn, ms) => runtime ? runtime.schedule(null, fn, ms) : setTimeout(fn, ms);
    const random = () => runtime ? runtime.random() : Math.random();
    const hitPortraits = new Map();

    const proto = GameUI.prototype;

    proto._preloadHitPortrait = function (src) {
        if (!src) return null;
        if (hitPortraits.has(src)) return hitPortraits.get(src);
        const image = new Image();
        const entry = { image, ready: false, loaded: null };
        entry.loaded = new Promise(resolve => {
            image.onload = () => { entry.ready = true; resolve(true); };
            image.onerror = () => resolve(false);
        });
        hitPortraits.set(src, entry);
        image.src = src;
        return entry;
    };

    proto._playAvatarHit = function (side) {
        const avatar = document.getElementById(`${side}-avatar`);
        if (!avatar) return;
        const hit = {
            character: avatar.dataset.char,
            normalSrc: avatar.dataset.normalSrc || avatar.getAttribute('src'),
            hitSrc: avatar.dataset.hitSrc
        };
        avatar._avatarHit = hit;
        avatar.classList.remove('avatar-hit');
        void avatar.offsetWidth;
        avatar.classList.add('avatar-hit');

        const portrait = this._preloadHitPortrait(hit.hitSrc);
        const showExpression = () => {
            if (avatar._avatarHit !== hit || avatar.dataset.char !== hit.character || !avatar.isConnected) return;
            if (portrait.ready && avatar.dataset.hitSrc === hit.hitSrc) avatar.src = hit.hitSrc;
        };
        if (portrait) {
            if (portrait.ready) showExpression();
            else portrait.loaded.then(showExpression);
        }
        // Each avatar owns its token: an earlier hit cannot reset a later hit
        // or restore the old monster after a challenge-room target changes.
        schedule(() => {
            if (avatar._avatarHit !== hit) return;
            avatar._avatarHit = null;
            avatar.classList.remove('avatar-hit');
            if (hit.hitSrc && avatar.getAttribute('src') === hit.hitSrc &&
                avatar.dataset.char === hit.character && avatar.dataset.normalSrc === hit.normalSrc) {
                avatar.src = hit.normalSrc;
            }
        }, 380);
    };

    proto._eventSide = function (who) {
        if (who === 'player') return 'player';
        if (who === 'ai2') return 'ai2';
        if (who === 'enemy' || who === 'ai') return 'ai';
        return who || 'ai';
    };

    proto._eventTarget = function (event, fallback = 'player') {
        if (global.FurryGame && global.FurryGame.CombatEvents && typeof global.FurryGame.CombatEvents.targetOf === 'function') {
            return global.FurryGame.CombatEvents.targetOf(event, fallback);
        }
        return this._eventSide(event && (event.target || event.who) || fallback);
    };

    proto._playHitFeedback = function (side, amount, color = 'rgba(255,60,60,0.86)') {
        amount = Math.max(0, Number(amount) || 0);
        if (!amount) return;
        side = this._eventSide(side);
        this._playAvatarHit(side);

        const isPlayer = side === 'player';
        this.shakeScreen(isPlayer ? Math.min(amount * 2, 10) : Math.min(amount, 6), isPlayer ? 300 : 220);

        const hpSection = document.getElementById(`${side}-hp-section`);
        if (!hpSection) return;
        hpSection.classList.remove('combatant-hit');
        void hpSection.offsetWidth;
        hpSection.classList.add('combatant-hit');
        const token = {};
        hpSection._hitFeedback = token;
        schedule(() => {
            if (hpSection._hitFeedback !== token) return;
            hpSection._hitFeedback = null;
            hpSection.classList.remove('combatant-hit');
        }, 380);

        const avatar = document.getElementById(`${side}-avatar`);
        const rect = (avatar || hpSection).getBoundingClientRect();
        this.burstParticles(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
            color,
            Math.min(6, 3 + Math.ceil(amount / 4)),
            { hit: true, radius: Math.hypot(rect.width, rect.height) / 2 + 8, target: side }
        );
    };

    proto.playFloatingText = function (text, color, target) {
        if (!text || !String(text).trim()) return;
        target = target === 'player' || target === 'ai2' ? target : 'ai';
        const hpSection = document.getElementById(target + '-hp-section');
        if (!hpSection) return;
        // 飘字随血条移动，重新进入战斗时不复用旧节点。
        const active = this._floatingTextLanes[target];
        let stack = active[0]?.parentElement;
        if (stack?.parentElement !== hpSection) {
            active.length = 0;
            stack = document.createElement('div');
            stack.className = 'floating-stack';
            hpSection.appendChild(stack);
        }
        stack.classList.toggle('split', target !== 'player' && !!this.state?.ai2);

        const el = document.createElement('div');
        el.className = 'floating-text';
        el.dataset.target = target;
        const segs = parseSegments(text, color || '#f4edff');
        for (const seg of segs) {
            if (seg.break) {
                el.appendChild(document.createElement('br'));
                continue;
            }
            const span = document.createElement('span');
            span.className = 'ft-seg';
            if (/^(?:🗡️|❤️)\d/.test(seg.text)) span.classList.add('ft-value');
            span.textContent = seg.text;
            span.style.setProperty('--ft-color', seg.color);
            el.appendChild(span);
        }
        if (active.length >= 6) active.shift().remove();
        stack.appendChild(el);
        active.push(el);
        const lifetime = motion(1800);
        el.style.animationDuration = lifetime + 'ms';
        schedule(() => {
            el.remove();
            const index = active.indexOf(el);
            if (index !== -1) active.splice(index, 1);
            if (!stack.childElementCount) stack.remove();
        }, lifetime + 50);
    };

    proto.shakeScreen = function (intensity, duration) {
        if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const container = document.getElementById('game-container');
        if (!container) return;
        if (this._shakeTimer) uiCancelFrame(this._shakeTimer);
        const start = performance.now();
        const dur = motion(duration || 300);
        const int = intensity || 5;
        const tick = (now) => {
            const elapsed = now - start;
            if (elapsed >= dur) { container.style.transform = ''; this._shakeTimer = null; return; }
            const decay = 1 - elapsed / dur;
            const dx = (random() - 0.5) * 2 * int * decay;
            const dy = (random() - 0.5) * 2 * int * decay;
            container.style.transform = `translate(${dx}px, ${dy}px)`;
            this._shakeTimer = uiFrame(tick);
        };
        this._shakeTimer = uiFrame(tick);
    };

    proto._inferD12Outcome = function (desc, value) {
        const text = String(desc || '');
        const n = Number(value);
        if (!Number.isFinite(n)) return null;
        if (/飞翔/.test(text)) return n <= 6 ? 'success' : 'fail';
        if (/俄罗斯赌盘/.test(text)) return n >= 6 ? 'success' : 'fail';
        if (/成功/.test(text)) return 'success';
        if (/失败/.test(text)) return 'fail';
        return null;
    };

    proto._diceCaption = function (desc, value, outcome) {
        const label = String(desc || '骰子判定').replace(/[：:]\s*\d+(?:（[^）]*）)?\s*$/, '');
        const result = outcome || this._inferD12Outcome(desc, value);
        const suffix = result === 'success' ? '成功' : result === 'fail' ? '失败' : '';
        return label + ' · ' + value + '点' + (suffix && !label.includes(suffix) ? ' ' + suffix : '');
    };

    proto._paintD12 = function (box, value, { rolling = false, outcome } = {}) {
        const die = document.createElement('div');
        die.className = 'd12-die ' + (rolling ? 'd12-die-rolling' : 'd12-result-static');
        if (!rolling && (outcome === 'success' || outcome === 'fail')) {
            die.classList.add('d12-die-' + outcome);
        }
        die.setAttribute('aria-label', rolling ? '12面骰投掷中' : '12面骰结果 ' + value);
        die.setAttribute('role', 'img');
        const face = document.createElement('strong');
        face.className = 'd12-die-face';
        face.textContent = rolling ? '?' : String(value);
        die.appendChild(face);
        if (!rolling) global.FurryGame?.D12Model?.show(die, Number(value), outcome);
        box.replaceChildren(die);
        box.classList.remove('reveal-multi');
        box.dataset.cardKey = (rolling ? 'd12-animating:' : 'd12-landed:') + value;
        return die;
    };

    /** Spin a D12 in its presentation surface, then land on `value`. */
    proto._playD12Animation = function (value, options = {}) {
        const finalValue = Math.max(1, Math.min(12, Math.round(Number(value)) || 1));
        const box = options.target || document.getElementById('reveal-cards');
        if (!box) return Promise.resolve();

        const outcome = options.outcome || this._inferD12Outcome(options.desc, finalValue);
        const die = this._paintD12(box, finalValue, { rolling: true });
        const face = die.querySelector('.d12-die-face');

        return new Promise(resolve => {
            const land = () => {
                if (die.parentNode !== box) { resolve(); return; }
                die.classList.remove('d12-die-rolling');
                die.classList.add('d12-die-landed');
                if (outcome === 'success' || outcome === 'fail') die.classList.add('d12-die-' + outcome);
                face.textContent = String(finalValue);
                die.setAttribute('aria-label', '12面骰结果 ' + finalValue);
                box.dataset.cardKey = 'd12-landed:' + finalValue;
                schedule(resolve, options.fast ? 80 : motion(480));
            };
            const model = global.FurryGame?.D12Model;
            if (model) model.show(die, finalValue, outcome, options.fast ? 230 : 930, land);
            else land();
        });
    };

    // Lord-mode hook (d6-style). Falls back to the shared tumble presentation.
    proto._playDiceAnimation = function (roll) {
        return this._playD12Animation(roll);
    };

    proto.burstParticles = function (x, y, color, count, options = {}) {
        if (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const subtle = !!options.hit;
        const radius = subtle ? Math.max(0, Number(options.radius) || 0) : 0;
        if (subtle && ['player', 'ai', 'ai2'].includes(options.target)) {
            document.querySelectorAll(`.burst-particle[data-hit-target="${options.target}"]`).forEach(el => el.remove());
        }
        const particles = [];
        for (let i = 0; i < (count || 12); i++) {
            const angle = (Math.PI * 2 * i) / (count || 12) + (random() - 0.5) * 0.5;
            const speed = subtle ? 24 + random() * 24 : 40 + random() * 80;
            const size = subtle ? 1.5 + random() : 3 + random() * 4;
            const el = document.createElement('div');
            el.className = 'burst-particle';
            if (subtle) el.dataset.hitTarget = options.target || '';
            el.style.left = (x + Math.cos(angle) * radius - (subtle ? size / 2 : 0)) + 'px';
            el.style.top = (y + Math.sin(angle) * radius - (subtle ? size / 2 : 0)) + 'px';
            el.style.width = size + 'px'; el.style.height = size + 'px';
            el.style.background = color;
            el.style.opacity = subtle ? '0.5' : '1';
            el.style.boxShadow = `0 0 ${subtle ? 3 : size * 2}px ${color}`;
            document.body.appendChild(el);
            particles.push({ el, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1 });
        }
        const start = performance.now();
        const baseDuration = subtle ? 280 : 600;
        const dur = motion(baseDuration);
        const tick = (now) => {
            const dt = Math.min(1,(now - start) / dur);
            const seconds = dt * baseDuration / 1000;
            if (dt >= 1) { particles.forEach(p => p.el.remove()); return; }
            for (const p of particles) {
                const px=p.vx*seconds,py=p.vy*seconds+(subtle ? 0 : 60)*seconds*seconds;p.life=1-dt;
                p.el.style.opacity=p.life*(subtle ? 0.5 : 1);
                p.el.style.transform=`translate(${px}px, ${py}px) scale(${p.life})`;
            }
            uiFrame(tick);
        };
        uiFrame(tick);
    };

    /** Flash an equipped accessory icon in the combat item bar before its effect float. */
    proto._flashAccessorySlot = function (itemName) {
        const wait = ms => runtime ? runtime.wait(ms) : new Promise(resolve => setTimeout(resolve, ms));
        const bar = document.getElementById('adventure-item-bar');
        if (!bar || !itemName) return wait(motion(280));
        const slots = bar.querySelectorAll('.adv-combat-acc-slot[data-acc-name="' + itemName + '"]');
        if (!slots.length) return wait(motion(280));
        slots.forEach(el => {
            el.classList.remove('acc-trigger-flash');
            void el.offsetWidth;
            el.classList.add('acc-trigger-flash');
        });
        return wait(motion(480)).then(() => {
            slots.forEach(el => el.classList.remove('acc-trigger-flash'));
        });
    };
})(window);
