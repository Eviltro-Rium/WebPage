function uiFrame(fn) { const frames=window.FurryGame&&window.FurryGame.RenderFrames;return frames?frames.frame(fn):requestAnimationFrame(fn); }
function uiCancelFrame(id) {const frames=window.FurryGame&&window.FurryGame.RenderFrames;if(frames)frames.cancel(id);else cancelAnimationFrame(id);}
/* Core UI bootstrap: shared constants, card helpers, animations and the
 * GameUI class skeleton. Rendering mixins live in ui/render/*.js and are
 * assigned onto GameUI.prototype after this file loads. */
const CARD_W = 70, CARD_H = 100;
const uiSchedule = (fn, ms, owner = null, channel = 'ui') => {
    const runtime = window.FurryGame && window.FurryGame.CombatRuntime;
    return runtime ? runtime.schedule(owner, fn, ms, channel) : setTimeout(fn, ms);
};
// 仅调整本机表现，战斗结算、决策和网络计时不受影响。
const combatPlayback = (() => {
    const key = 'furryTrial.combatPlayback';
    const labels = ['慢', '较慢', '标准', '较快', '快'];
    let level = 2;
    const valid = n => Number.isInteger(n) && n >= 0 && n < labels.length;
    try {
        const saved = Number(window.localStorage.getItem(key) ?? NaN);
        if (valid(saved)) level = saved;
    } catch (_) {}
    return {
        labels,
        get level() { return level; },
        setLevel(n) {
            if (!valid(n)) return;
            level = n;
            try { window.localStorage.setItem(key, String(n)); } catch (_) {}
        },
        motion: ms => Math.round(ms * [1.5, 1.25, 1, 0.8, 0.6][level]),
        pause: ms => Math.max(60, Math.round(ms * [1.6, 1.3, 1, 0.6, 0.22][level])),
        reading: (normal, fast) => Math.round([normal * 1.5, normal * 1.25, normal, (normal + fast) / 2, fast][level])
    };
})();
(window.FurryGame ||= {}).CombatPlayback = combatPlayback;

const CARD_W_MOBILE = 52, CARD_H_MOBILE = 74;
const CARD_ZONE_W_MOBILE = 52, CARD_ZONE_H_MOBILE = 74;
function isMobileLayout() {
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 768px)').matches;
}
function currentCardSize() {
    return isMobileLayout() ? [CARD_W_MOBILE, CARD_H_MOBILE] : [CARD_W, CARD_H];
}
function currentZoneCardSize() {
    return isMobileLayout() ? [CARD_ZONE_W_MOBILE, CARD_ZONE_H_MOBILE] : [CARD_W, CARD_H];
}
const CARD_COLORS = window.CardStyle ? window.CardStyle.CARD_COLORS : {
    RED: { fill: '#E31837', dark: '#B51228', ink: '#E31837' },
    YELLOW: { fill: '#FFCD00', dark: '#D4A900', ink: '#1A1A1A' },
    BLUE: { fill: '#0072BB', dark: '#005A94', ink: '#0072BB' },
    GREEN: { fill: '#00A651', dark: '#008542', ink: '#00A651' },
    BLACK: { fill: '#1A1A1A', dark: '#000000', ink: '#FFFFFF' },
    WHITE: { fill: '#F0F0F0', dark: '#D0D0D0', ink: '#333333' }
};

const GAME_ASSET_ROOT = (() => {
    if (typeof document === 'undefined' || !document.currentScript || !document.currentScript.src) return '';
    return new URL('../../', document.currentScript.src).href;
})();
function gameAssetUrl(path) {
    const url = GAME_ASSET_ROOT ? new URL(path, GAME_ASSET_ROOT).href : path;
    return /icons\/npc_icons\/[^?]+\.webp/.test(path)
        ? url + (url.includes('?') ? '&' : '?') + 'portraitRev=20261027' : url;
}
window.gameAssetUrl = gameAssetUrl;

const TAG_COLORS = {
    '[生命]': '#86efac', '[伤害]': '#fda4af', '[灼伤]': '#fdba74',
    '[冷冻]': '#93c5fd', '[流血]': '#fb7185', '[吸血]': '#86efac', '[牌]': '#c4b5fd',
    '[战斗]': '#fcd34d', '[交换]': '#c4b5fd', '[洗入]': '#c4b5fd',
    '[净化]': '#ddd6fe', '[解冻]': '#bae6fd',
    '[红]': '#fda4af', '[黄]': '#fde047', '[蓝]': '#93c5fd',
    '[绿]': '#86efac', '[白]': '#f8fafc', '[黑]': '#cbd5e1',
    '[守护]': '#67e8f9', '[飞翔]': '#a5b4fc', '[硬化]': '#cbd5e1', '[致盲]': '#c4b5fd',
    '[中毒]': '#a3e635', '[中毒层数]': '#a3e635',
    '[茂盛]': '#4ade80',
    '[寄生]': '#c084fc',       // 紫色
    '[暴击]': '#facc15',       // 黄色
    '[荆棘]': '#facc15',
    '[沙盲]': '#d6b07c',
    '[流沙]': '#d6b07c',
    '[催眠]': '#f472b6',       // 粉色
    '[沉睡]': '#c084fc',       // 紫色
    '[嗜血]': '#fb7185',       // 红色
    '[捆缚]': '#34d399',       // 绿色
    '[冰封]': '#7dd3fc',
    '[失温]': '#60a5fa',       // 蓝色
    '[潜水]': '#38bdf8',
    '[炙热]': '#fb923c',
    '[灼伤层数]': '#fdba74', '[流血层数]': '#fb7185',
    '[定时炸弹]': '#fb923c', '[炸弹]': '#fb923c', '[束缚]': '#22c55e',
    '[自然之盾]': '#86efac', '[战利白卡]': '#fbbf24', '[道具]': '#fbbf24',
    '[混沌]': '#c084fc', '[混沌·红]': '#f87171', '[混沌·黄]': '#fde047',
    '[混沌·蓝]': '#60a5fa', '[混沌·绿]': '#4ade80',
    '[混沌-红]': '#f87171', '[混沌-黄]': '#fde047', '[混沌-蓝]': '#60a5fa', '[混沌-绿]': '#4ade80',
    '[混沌红]': '#f87171', '[混沌黄]': '#fde047', '[混沌蓝]': '#60a5fa', '[混沌绿]': '#4ade80',
    '[清除混沌红]': '#fca5a5', '[清除混沌黄]': '#fef08a', '[清除混沌蓝]': '#93c5fd', '[清除混沌绿]': '#86efac',
    '[混沌重制]': '#c084fc'
};

const PHASE_NAMES = {
    PLAYER_PLAY: '出牌阶段', PLAYER_DISCARD: '弃牌阶段', LEON_ZERO_DISCARD: '选择对手弃牌', REDFLAG_REDRAW_CHOICE: '防御前换牌',
    PLAYER_DEFEND: '防御阶段', ATTACK_MOD_CHOICE: '攻击修正', CRIT_CHOICE: '暴击选择', PLAYER_FIVE_CHOICE: '选择5效果',
    PLAYER_SEVEN_CHOICE: '处理抽取牌', SAIKI_THREE_CHOICE: '处理抽取牌', OPPONENT_CARD_CHOICE: '选择对手手牌',
    SAIKI_SIX_JUDGE: '判定选择', AI_TURN: 'AI回合', AI2_TURN: 'AI2回合',
    AI_DEFEND: 'AI防御中', CHAN_FIVE_REORDER: '排列牌库顶', GUARD_CHOICE: '选择守护', TARGET_CHOICE: '选择目标', PURIFY_CRYSTAL_CHOICE: '净化水晶', TROPHY_DISARM_CHOICE: '缴械选择', TROPHY_PURIFY_CHOICE: '净化选择', DICE_CHOICE: '选择骰面', GAME_OVER: '游戏结束'
};

function cardLabel(card) {
    if (!card) return '';
    if (card.isItemCard) {
        if (card.isBlack) return '黑牌';
        if (card.isWhite) return '白牌';
        return '道具';
    }
    return card.value + '牌';
}

function renderCard(card, w, h, selected, opts) {
    return window.CardStyle && window.CardStyle.renderCard
        ? window.CardStyle.renderCard(card, w, h, selected, opts)
        : document.createElement('canvas');
}

// Kept for older call sites; NPC-white identity is painted by CardStyle now.
function markNpcWhiteCard(canvas, card, isNpc = false) {
    return canvas;
}
window.markNpcWhiteCard = markNpcWhiteCard;

function renderCardBack(w, h) {
    if (window.CardStyle && window.CardStyle.renderCardBack) return window.CardStyle.renderCardBack(w, h);
    return document.createElement('canvas');
}

function roundRect(ctx, x, y, w, h, r) {
    if (window.CardStyle && window.CardStyle.roundRect) return window.CardStyle.roundRect(ctx, x, y, w, h, r);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}

function descToEmoji(text) {
    if (text == null) return text;
    let s = String(text);
    s = s.replace(/(格挡(?:至多)?|抵消|减免)(\d+(?:\.\d+)?|½|¼)点?\[伤害\]/g, '$1$2🛡️');
    s = s.replace(/(格挡(?:至多)?|抵消|减免)(\d+(?:\.\d+)?|½|¼)点伤害/g, '$1$2🛡️');
    s = s.replace(/(\d+(?:\.\d+)?|½|¼)点?\[伤害\]/g, '$1🗡️');
    s = s.replace(/\[伤害\]/g, '🗡️');
    s = s.replace(/(\d+(?:\.\d+)?|½|¼)点?\[生命\]/g, '$1❤️');
    s = s.replace(/\[生命\]/g, '❤️');
    s = s.replace(/(\d+)点伤害/g, '$1🗡️');
    s = s.replace(/(\d+)点生命/g, '$1❤️');
    s = s.replace(/恢复(\d+)点(?!伤)/g, '恢复$1❤️');
    s = s.replace(/自伤(\d+)点/g, '自伤$1🗡️');
    return s;
}
window.descToEmoji = descToEmoji;

/** Put mutually exclusive skill branches on their own lines for display. */
function formatSkillDescBranches(text) {
    if (typeof text !== 'string' || !text) return text;
    if (!/(?:→|否则|时|[🔴🟡🔵🟢⚪⚫]|；(?:有|若|对手))/.test(text)) return text;
    return text
        .replace(/：(?=[^；\n]{0,48}(?:→|[🔴🟡🔵🟢⚪⚫]))/g, '：\n')
        .replace(/；/g, '\n')
        .replace(/、(?=[🔴🟡🔵🟢⚪⚫])/g, '\n')
        .replace(/，(?=否则|若)/g, '\n');
}
window.formatSkillDescBranches = formatSkillDescBranches;

function parseSegments(text, defaultColor) {
    text = formatSkillDescBranches(descToEmoji(text));
    const segs = [];
    let i = 0;
    const HP_LOSS = '#ff4444';
    const HP_GAIN = '#86efac';
    while (i < text.length) {
        if (text[i] === '\n') {
            segs.push({ text: '\n', break: true, color: null });
            i += 1;
            continue;
        }
        // Buff / heal floats: keep the numeric HP delta as a dedicated colored segment.
        // Unified HP floats: 🗡️n = HP loss, ❤️n = HP gain (e.g. [灼伤]🗡️3, [吸血]❤️3).
        const unified = text.slice(i).match(/^(🗡️|❤️)\d+(?:\.\d+)?/);
        if (unified) {
            segs.push({ text: unified[0], color: unified[1] === '🗡️' ? HP_LOSS : HP_GAIN });
            i += unified[0].length;
            continue;
        }
        const hp = text.slice(i).match(/^([+-]\d+)(?:❤️|🗡️)/);
        if (hp) {
            segs.push({ text: hp[0], color: hp[1][0] === '-' ? HP_LOSS : HP_GAIN });
            i += hp[0].length;
            continue;
        }
        if (text[i] === '[') {
            const end = text.indexOf(']', i);
            if (end >= 0) {
                const tag = text.substring(i, end + 1);
                segs.push({ text: tag, color: TAG_COLORS[tag] || defaultColor });
                i = end + 1;
                continue;
            }
        }
        let j = i + 1;
        while (j < text.length) {
            if (text[j] === '[' || text[j] === '\n') break;
            if ((text[j] === '+' || text[j] === '-') && /^\d+❤️/.test(text.slice(j + 1))) break;
            if (/^(?:🗡️|❤️)\d/.test(text.slice(j))) break;
            j++;
        }
        segs.push({ text: text.slice(i, j), color: defaultColor });
        i = j;
    }
    return segs;
}

function skillSegmentsToHtml(segs) {
    return (segs || []).map(sg => {
        if (sg.break) return '<br>';
        return sg.color ? '<span style="color:' + sg.color + '">' + sg.text + '</span>' : sg.text;
    }).join('');
}

function appendParsedSegments(el, segs) {
    if (!el) return;
    for (const seg of segs || []) {
        if (seg.break) {
            el.appendChild(document.createElement('br'));
            continue;
        }
        const span = document.createElement('span');
        span.textContent = seg.text;
        if (seg.color) span.style.color = seg.color;
        el.appendChild(span);
    }
}
window.parseSegments = parseSegments;
window.skillSegmentsToHtml = skillSegmentsToHtml;
window.appendParsedSegments = appendParsedSegments;

function cardId(card) {
    return `${card.uid || ''}_${card.color}_${card.value}_${card.isBlack}_${card.isWhite}_${card.potion}_${card.magic}_${card.greenMagic}_${card.magicColor || ''}_${card.purify}_${card.superPurify}_${card.swapHand}_${card.shuffleToDeck}_${card.drawTwo}_${card.drawThree}_${!!card.trophyWhite}_${card.trophyName || ''}`;
}

// Rendering cache key: unlike cardId/cardMatchKey, chosenColor is included
// because it changes the visible face of black/white cards.
function cardVisualKey(card) {
    return card ? `${cardId(card)}_${card.chosenColor || ''}_${!!card.npcCard}_${!!card.borrowedMonster}` : '';
}

/** 匹配用手牌身份（忽略 chosenColor，避免 AI 出牌染色后找不到源牌） */
function cardMatchKey(card) {
    if (!card) return '';
    return `${card.uid || ''}_${card.color}_${card.value}_${!!card.isBlack}_${!!card.isWhite}_${!!card.potion}_${!!card.magic}_${!!card.greenMagic}_${card.magicColor || ''}_${!!card.purify}_${!!card.superPurify}_${!!card.swapHand}_${!!card.shuffleToDeck}_${!!card.drawTwo}_${!!card.drawThree}_${!!card.trophyWhite}_${card.trophyName || ''}`;
}

function animEaseInOut(t) {
    return 0.5 - Math.cos(Math.PI * Math.max(0, Math.min(1, t))) / 2;
}

function animSmoothstep(t) {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
}

class AnimLayer {
    constructor() { this.animating = false; }

    flyCard(card, fromEl, toEl, duration, arcHeight, owner = 'player') {
        return new Promise(resolve => {
            const fromRect = fromEl.getBoundingClientRect();
            const toRect = toEl.getBoundingClientRect();
            const flyEl = document.createElement('div');
            flyEl.className = 'fly-card';
            const cv = renderCard(card, CARD_W, CARD_H, false, { isNpc: !!(this.state && this.state.isAdventure && owner && owner !== 'player') });
            cv.style.pointerEvents = 'none';
            flyEl.appendChild(cv);
            document.body.appendChild(flyEl);

            const sx = fromRect.left + fromRect.width / 2 - CARD_W / 2;
            const sy = fromRect.top + fromRect.height / 2 - CARD_H / 2;
            const ex = toRect.left + toRect.width / 2 - CARD_W / 2;
            const ey = toRect.top + toRect.height / 2 - CARD_H / 2;
            const dur = combatPlayback.motion(duration || 400);
            const arc = arcHeight || 60;
            const start = performance.now();

            const tick = (now) => {
                const t = Math.min(1, (now - start) / dur);
                const ease = animEaseInOut(t);
                const x = sx + (ex - sx) * ease;
                const y = sy + (ey - sy) * ease - Math.sin(ease * Math.PI) * arc;
                const scale = 1 + 0.15 * Math.sin(ease * Math.PI);
                const rot = (ex - sx) * 0.0003 * Math.sin(ease * Math.PI);
                flyEl.style.transform = `translate(${x}px, ${y}px) scale(${scale}) rotate(${rot}rad)`;
                flyEl.style.opacity = t < 0.1 ? t / 0.1 : 1;
                if (t < 1) uiFrame(tick);
                else { flyEl.remove(); resolve(); }
            };
            uiFrame(tick);
        });
    }

    flyCardBack(fromEl, toEl, duration, arcHeight, endOffsetX = 0, endOffsetY = 0) {
        return new Promise(resolve => {
            const fromRect = fromEl.getBoundingClientRect();
            const toRect = toEl.getBoundingClientRect();
            const flyEl = document.createElement('div');
            flyEl.className = 'fly-card';
            const cv = renderCardBack(CARD_W, CARD_H);
            cv.style.pointerEvents = 'none';
            flyEl.appendChild(cv);
            document.body.appendChild(flyEl);

            const sx = fromRect.left + fromRect.width / 2 - CARD_W / 2;
            const sy = fromRect.top + fromRect.height / 2 - CARD_H / 2;
            const ex = toRect.left + toRect.width / 2 - CARD_W / 2 + endOffsetX;
            const ey = toRect.top + toRect.height / 2 - CARD_H / 2 + endOffsetY;
            const dur = combatPlayback.motion(duration || 400);
            const arc = arcHeight || 60;
            const start = performance.now();

            const tick = (now) => {
                const t = Math.min(1, (now - start) / dur);
                const ease = animEaseInOut(t);
                const x = sx + (ex - sx) * ease;
                const y = sy + (ey - sy) * ease - Math.sin(ease * Math.PI) * arc;
                const scale = 1 + 0.15 * Math.sin(ease * Math.PI);
                flyEl.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
                flyEl.style.opacity = t < 0.08 ? t / 0.08 : t > 0.94 ? (1 - t) / 0.06 : 1;
                if (t < 1) uiFrame(tick);
                else { flyEl.remove(); resolve(); }
            };
            uiFrame(tick);
        });
    }

    async drawCards(count, isPlayer, targetEl) {
        const srcEl = document.getElementById('deck-area') || document.querySelector('.top-bar') || document.body;
        const timerOwner = {};
        const promises = Array.from({ length: Math.max(0, count) }, (_, i) => new Promise(resolve => {
            const spread = Math.min(24, 72 / Math.max(1, count - 1));
            const offsetX = (i - (count - 1) / 2) * spread;
            uiSchedule(() => resolve(this.flyCardBack(srcEl, targetEl, 440, isPlayer ? 58 : 44, offsetX, isPlayer ? 2 : -2)), combatPlayback.motion(i * 82), timerOwner, `draw-card-${i}`);
        }));
        await Promise.all(promises);
    }

    popInCard(card, targetEl) {
        return new Promise(resolve => {
            const rect = targetEl.getBoundingClientRect();
            const el = document.createElement('div');
            el.className = 'fly-card';
            const cv = renderCard(card, CARD_W, CARD_H, false);
            cv.style.pointerEvents = 'none';
            el.appendChild(cv);
            document.body.appendChild(el);

            const cx = rect.left + rect.width / 2 - CARD_W / 2;
            const cy = rect.top + rect.height / 2 - CARD_H / 2;
            const dur = combatPlayback.motion(300);
            const start = performance.now();
            const tick = (now) => {
                const t = Math.min(1, (now - start) / dur);
                const ease = animEaseInOut(t);
                const scale = 0.3 + 0.7 * ease;
                const opacity = ease;
                el.style.transform = `translate(${cx}px, ${cy}px) scale(${scale})`;
                el.style.opacity = opacity;
                if (t < 1) uiFrame(tick);
                else { el.remove(); resolve(); }
            };
            uiFrame(tick);
        });
    }

    discardCard(card, fromEl, toEl, faceUp = true, opts = {}) {
        return new Promise(resolve => {
            if (!fromEl || !toEl) { resolve(); return; }
            const landsOnTop = opts.landsOnTop === true;
            const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const discardZone = toEl.closest('.discard-zone') || toEl;
            if (reducedMotion) {
                if (landsOnTop) {
                    discardZone.classList.add('discard-impact');
                    uiSchedule(() => discardZone.classList.remove('discard-impact'), 180, this, 'discard-impact');
                }
                if (fromEl.classList && fromEl.classList.contains('card-canvas')) fromEl.remove();
                resolve();
                return;
            }

            const fromRect = fromEl.getBoundingClientRect();
            const toRect = toEl.getBoundingClientRect();
            const width = CARD_W - 8;
            const height = CARD_H - 12;
            const flyEl = document.createElement('div');
            flyEl.className = 'fly-card discard-fly-card';
            flyEl.appendChild(faceUp ? renderCard(card, width, height, false) : renderCardBack(width, height));
            document.body.appendChild(flyEl);

            const fanCount = Math.max(1, Number(opts.fanCount) || 1);
            const fanIndex = Math.max(0, Number(opts.fanIndex) || 0);
            const spread = fanCount > 1 ? Math.min(26, 84 / (fanCount - 1)) : 0;
            const fanX = (fanIndex - (fanCount - 1) / 2) * spread;
            const sx = fromRect.left + fromRect.width / 2 - width / 2 + fanX;
            const sy = fromRect.top + fromRect.height / 2 - height / 2;
            // Cards going to the discard-bottom must not look like they replace the shared top.
            const ex = toRect.left + toRect.width / 2 - width / 2 + (landsOnTop ? 0 : 18) + fanX * 0.35;
            const ey = toRect.top + toRect.height / 2 - height / 2 + (landsOnTop ? 6 : 28);
            const distance = Math.hypot(ex - sx, ey - sy);
            const arc = Math.max(40, Math.min(100, distance * 0.22));
            const turn = ex >= sx ? 1 : -1;
            const duration = combatPlayback.motion(landsOnTop ? 560 : 500);
            const start = performance.now();

            if (fromEl.classList && fromEl.classList.contains('card-canvas')) {
                fromEl.remove();
            }
            if (landsOnTop) discardZone.classList.add('discard-catching');

            const tick = now => {
                const t = Math.min(1, (now - start) / duration);
                const flightT = Math.min(1, t / 0.8);
                const ease = animEaseInOut(flightT);
                const x = sx + (ex - sx) * ease;
                const y = sy + (ey - sy) * ease - Math.sin(ease * Math.PI) * arc;
                const settle = animSmoothstep((t - 0.78) / 0.22);
                const scale = 1 + Math.sin(ease * Math.PI) * 0.08 - settle * (landsOnTop ? 0.2 : 0.28);
                const rotate = turn * (Math.sin(ease * Math.PI) * 5 + settle * 5);
                flyEl.style.transform = `translate(${x}px, ${y + settle * (landsOnTop ? 10 : 16)}px) scale(${scale}) rotate(${rotate}deg)`;
                flyEl.style.opacity = t < 0.08 ? t / 0.08 : (t > 0.96 ? (1 - t) / 0.04 : 1);
                if (t < 1) {
                    uiFrame(tick);
                    return;
                }
                flyEl.remove();
                if (landsOnTop) {
                    discardZone.classList.remove('discard-catching');
                    discardZone.classList.add('discard-impact');
                    uiSchedule(() => discardZone.classList.remove('discard-impact'), 260, this, 'discard-impact');
                }
                resolve();
            };
            uiFrame(tick);
        });
    }

    swapHands(playerEl, opponentEl, playerCards, opponentCount) {
        return new Promise(resolve => {
            if (!playerEl || !opponentEl) { resolve(); return; }
            const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            if (reducedMotion) { resolve(); return; }

            const playerRect = playerEl.getBoundingClientRect();
            const opponentRect = opponentEl.getBoundingClientRect();
            const playerSet = (playerCards || []).slice(0, 7);
            const opponentTotal = Math.min(7, Math.max(0, opponentCount || 0));
            const ghosts = [];
            const width = Math.max(36, Math.min(48, CARD_W - 10));
            const height = Math.round(width * 1.43);

            const pointFor = (rect, index, total) => {
                const spacing = Math.min(30, Math.max(12, (rect.width - width) / Math.max(1, total - 1)));
                const totalWidth = width + spacing * Math.max(0, total - 1);
                return {
                    x: rect.left + rect.width / 2 - totalWidth / 2 + index * spacing,
                    y: rect.top + rect.height / 2 - height / 2
                };
            };

            const addGhost = (card, faceUp, fromRect, toRect, index, total, direction) => {
                const el = document.createElement('div');
                el.className = 'fly-card swap-fly-card';
                el.appendChild(faceUp ? renderCard(card, width, height, false) : renderCardBack(width, height));
                document.body.appendChild(el);
                ghosts.push({
                    el,
                    start: pointFor(fromRect, index, total),
                    end: pointFor(toRect, index, total),
                    direction,
                    delay: combatPlayback.motion(index * 34)
                });
            };

            playerSet.forEach((card, index) => addGhost(card, true, playerRect, opponentRect, index, playerSet.length, -1));
            for (let i = 0; i < opponentTotal; i++) {
                addGhost(null, false, opponentRect, playerRect, i, opponentTotal, 1);
            }
            if (!ghosts.length) { resolve(); return; }

            playerEl.classList.add('hand-swap-active');
            opponentEl.classList.add('hand-swap-active');
            const dx = opponentRect.left - playerRect.left;
            const dy = opponentRect.top - playerRect.top;
            const distance = Math.max(1, Math.hypot(dx, dy));
            const normalX = -dy / distance;
            const normalY = dx / distance;
            const arc = Math.max(42, Math.min(104, distance * 0.18));
            const flight = combatPlayback.motion(650);
            const duration = flight + Math.max(...ghosts.map(ghost => ghost.delay));
            const start = performance.now();

            const tick = now => {
                let done = true;
                for (const ghost of ghosts) {
                    const t = Math.max(0, Math.min(1, (now - start - ghost.delay) / flight));
                    if (t < 1) done = false;
                    const ease = 0.5 - Math.cos(t * Math.PI) / 2;
                    const curve = Math.sin(ease * Math.PI) * arc * ghost.direction;
                    const x = ghost.start.x + (ghost.end.x - ghost.start.x) * ease + normalX * curve;
                    const y = ghost.start.y + (ghost.end.y - ghost.start.y) * ease + normalY * curve;
                    const scale = 0.9 + Math.sin(ease * Math.PI) * 0.16;
                    const rotate = ghost.direction * Math.sin(ease * Math.PI) * 10;
                    ghost.el.style.transform = `translate(${x}px, ${y}px) scale(${scale}) rotate(${rotate}deg)`;
                    ghost.el.style.opacity = t < 0.08 ? t / 0.08 : t > 0.9 ? (1 - t) / 0.1 : 1;
                }
                if (!done && now - start < duration + 80) {
                    uiFrame(tick);
                    return;
                }
                ghosts.forEach(ghost => ghost.el.remove());
                playerEl.classList.remove('hand-swap-active');
                opponentEl.classList.remove('hand-swap-active');
                resolve();
            };
            uiFrame(tick);
        });
    }
}

class GameUI {
    // Screen builders and render mixins live in ui/render/*.js; event
    // playback, controls and feedback live in events.js / controls.js /
    // renderer.js / feedback.js (loaded after this file). Keep GameUI here as
    // the shared state/bootstrap layer.

    constructor(options = {}) {
        this._shakeTimer = null;
        this.state = null;
        this._prevState = null;
        this.session = options.session || null;
        this.root = options.root || document;
        this.characters = null;
        this._pollInterval = null;
        this._selectedPlayerChar = null;
        this._selectedAIChar = null;
        this._selectedAI2Char = null;
        this._is1v2 = false;
        this._isLord = false;
        this._isAdventure = false;
        this._modeChosen = false;
        this._isPollingAI = false;
        this._isHandlingAction = false;
        this._isConsumingEvents = false;
        this._lastAnimatedAIDefenseKey = null;
        this._animatedPlayerDraws = 0;
        this._drawAnimationRemaining = null;
        this._animatingPlayerCardKey = '';
        // While an authoritative snapshot is being animated, hand rendering
        // is locked. Otherwise a draw/swap snapshot can paint the final cards
        // before the flight starts, then repaint them again at the end.
        this._handAnimationDepth = 0;
        this._handRenderQueued = false;
        this._npcHandFocusIndex = -1;
        this._selectedCombatItem = null;
        this._floatingTextLanes = { player: [], ai: [], ai2: [] };
        this.anim = new AnimLayer();
        this.dialogs = new DialogManager((method, params) => this._apiAction(method, params));
    }

    _beginHandAnimation() {
        this._handAnimationDepth = Math.max(0, Number(this._handAnimationDepth) || 0) + 1;
    }

    _endHandAnimation() {
        this._handAnimationDepth = Math.max(0, (Number(this._handAnimationDepth) || 0) - 1);
        if (this._handAnimationDepth === 0) this._handRenderQueued = false;
    }

    _handRenderingLocked() {
        if ((Number(this._handAnimationDepth) || 0) > 0) {
            this._handRenderQueued = true;
            return true;
        }
        return false;
    }

    setSession(session) {
        this.session = session || null;
        return this;
    }

    async _sessionDispatch(method, params = {}) {
        if (this.session && typeof this.session.dispatch === 'function') {
            return this.session.dispatch(method, params || {});
        }
        return Bridge.call(method, params || {});
    }

    async _sessionGetState() {
        if (this.session && typeof this.session.getState === 'function') return this.session.getState();
        return Bridge.getState();
    }

    async _sessionAcknowledgeEvents(throughId) {
        if (this.session && typeof this.session.acknowledgeEvents === 'function') {
            return this.session.acknowledgeEvents(throughId);
        }
        return Bridge.call('clearEvents', { throughId });
    }

    mountBattle(session, state, gameScreen) {
        this.setSession(session);
        window._gameUI = this;
        this.state = state || null;
        this._prevState = null;
        this._animatingPlayerCardKey = '';
        this._handAnimationDepth = 0;
        this._handRenderQueued = false;
        this.gameScreen = gameScreen || document.getElementById('game-screen');
        if (!this.gameScreen) throw new Error('战斗界面容器不存在');
        this._buildGameScreen();
        this.gameScreen.classList.add('active');
        this.updateDisplay();
        return this;
    }

    async init() {
        window._gameUI = this;
        this.selectScreen = document.getElementById('select-screen');
        this.gameScreen = document.getElementById('game-screen');
        this._initParticles();
        try {
            this.characters = await Bridge.call('characters');
        } catch (e) {
            this.characters = [
                { name: 'Ryan', hp: 50, type: '法师', passive: '进攻回合开始前恢复1点生命' },
                { name: 'Leon', hp: 70, type: '法坦', passive: '免疫灼伤' },
                { name: 'Chan', hp: 60, type: '战士', passive: '进攻回合开始前抽1张牌' },
                { name: 'Saiki', hp: 60, type: '刺客', passive: '进攻打出有效黄色牌时，防御结算后施加1层流血' },
                { name: 'Blaze', hp: 65, type: '火法', passive: '有灼伤时1至7牌攻击伤害+1' },
                { name: 'Serenity', hp: 50, type: '刺客', passive: '免疫冷冻；生命低于25获得嗜血印记（永久、不可净化）；离房高于25则清除；无印记时恢复额外+1' },
                { name: 'Moze', hp: 80, type: '坦克', passive: '可消耗守护减免攻击与反击伤害（不含Buff伤害）' },
                { name: 'Knight', hp: 70, type: '法师', passive: '进攻前清除混沌；打出数字/白道具牌获得对应颜色混沌' },
                { name: 'Otto', hp: 80, type: '战士', passive: '进攻伤害>4时可消耗1层[暴击]使攻击不可防御' },
                { name: 'Vixraps', hp: 65, type: '法师', passive: '打出黑牌后须弃1张（无手牌可免），然后回复2生命并对对手施加1层灼伤' },
                { name: 'Fenric', hp: 65, type: '战士', passive: '受到的技能伤害超过7点时会截断为7点' },
                { name: 'RedFlag', hp: 60, type: '战士', passive: '对手因[失温]实际弃牌时，抽1张牌' },
            ];
        }
        this._buildSelectScreen();
    }

    async _startGame() {
        await this._sessionDispatch('selectMode', { mode1v2: this._is1v2 });
        const result = await this._sessionDispatch('selectCharacters', { player: this._selectedPlayerChar, ai: this._selectedAIChar });
        if (result.error) { this.showError(result.error); return; }
        this.state = result;
        this.selectScreen.classList.remove('active');
        this.gameScreen.classList.add('active');
        this._buildGameScreen();
        this.updateDisplay();
        await this._playOpeningEvents();
        this._startPolling();
    }

    _pendingDrawCount(who) {
        const events = (this.state && this.state.events) || [];
        return events
            .filter(evt => !this._consumedEventIds || !this._consumedEventIds.has(`id:${evt && evt.id}`))
            .reduce((sum, evt) => sum + this._handAdditionCount(evt, who), 0);
    }

    _hideTrailingCount(options, who) {
        if (options && Object.prototype.hasOwnProperty.call(options, 'hideTrailing')) {
            return Math.max(0, Number(options.hideTrailing) || 0);
        }
        // Final snapshots can be painted before their event playback starts.
        // Keep not-yet-flown additions hidden until the associated event lands.
        if (this._drawAnimationRemaining) return Math.max(0, Number(this._drawAnimationRemaining[who]) || 0);
        return this._pendingDrawCount(who);
    }

    _hidePendingDraws() {
        const playerDraws = this._pendingDrawCount('player');
        const aiDraws = this._pendingDrawCount('ai');
        const ai2Draws = this._pendingDrawCount('ai2');
        if (playerDraws) this._renderPlayerHand({ hideTrailing: playerDraws });
        if (this.state && this.state.is1v2 && this._renderAIHand1v2) {
            if (aiDraws) this._renderAIHand1v2({ hideTrailing: aiDraws, who: 'ai' });
            if (ai2Draws) this._renderAIHand1v2({ hideTrailing: ai2Draws, who: 'ai2' });
        } else if (aiDraws) {
            this._renderAIHand({ hideTrailing: aiDraws });
        }
    }

    async _playOpeningEvents() {
        const events = (this.state && this.state.events) || [];
        if (!events.length) return;
        this._hidePendingDraws();
        await this._consumeEvents(events);
        const fresh = await this._sessionGetState();
        if (fresh && !fresh.error) this.state = fresh;
        this.updateDisplay();
    }

    _startPolling() {
        if (this._pollInterval) clearInterval(this._pollInterval);
        this._pollInterval = setInterval(() => {
            // While a player action or event batch is in flight, never let the
            // poller re-enter _consumeEvents — that double-plays floats like
            // Mag Transfer's [流血] during the long desc wait.
            if (this._isPollingAI || this._isHandlingAction || this._isConsumingEvents) return;
            if (this.state && (this.state.phase === 'AI_TURN' || this.state.phase === 'AI_DEFEND' || this.state.phase === 'AI2_TURN' || this.state.busy || (this.state.events && this.state.events.length))) {
                // All AI state changes must pass through the event-aware poller.
                // A plain state refresh can consume a newer event version without
                // playing/acknowledging that event, leaving settlement waiting forever.
                this._pollAI();
            }
        }, 500);
    }
}

// Classic-script class declarations live in the global lexical scope, but are
// not exposed as properties on window. Adventure mode performs an explicit
// capability check before handing combat to the shared 1v1 UI, so export both
// classes deliberately.
window.AnimLayer = AnimLayer;
window.GameUI = GameUI;
