/**
 * Pixel-framed card rendering for battle UI and adventure screens.
 */
(function () {
  const CARD_COLORS = {
    RED:    { fill: '#E5383B', dark: '#B91C1C', soft: '#FEE2E2', ink: '#7F1D1D' },
    YELLOW: { fill: '#FACC15', dark: '#CA8A04', soft: '#FEF3C7', ink: '#713F12' },
    BLUE:   { fill: '#2563EB', dark: '#1D4ED8', soft: '#DBEAFE', ink: '#1E3A8A' },
    GREEN:  { fill: '#16A34A', dark: '#15803D', soft: '#DCFCE7', ink: '#14532D' },
    BLACK:  { fill: '#2A2D34', dark: '#181A1F', soft: '#E7E9ED', ink: '#F8FAFC' },
    WHITE:  { fill: '#F5F0DF', dark: '#DFD3B5', soft: '#FFFCF2', ink: '#403A2E' }
  };

  const COLOR_SHORT = { RED: '红', YELLOW: '黄', BLUE: '蓝', GREEN: '绿' };
  const CARD_CORNER = 6;
  const RIM = 4;
  const ITEM_META = {
    shuffle:      { aria: '洗牌', fallback: '↻' },
    draw_two:     { aria: '抽二', fallback: '+2' },
    draw_three:   { aria: '抽三', fallback: '+3' },
    super_purify: { aria: '超级净化', fallback: '✦+' },
    purify:       { aria: '净化', fallback: '✦' },
    foresee:      { aria: '预知', fallback: '◉' },
    potion:       { aria: '药剂', fallback: '+' },
    magic:        { aria: '紫魔法', fallback: '✦' },
    green_magic:  { aria: '绿魔法', fallback: '✦' },
    swap:         { aria: '换牌', fallback: '⇄' },
    wild:         { aria: '指定颜色', fallback: '◆' },
    trophyWhite:  { aria: '灼伤战利白卡', fallback: '♨' }
  };
  const ASSET_ROOT = (() => {
    if (typeof document === 'undefined' || !document.currentScript || !document.currentScript.src) return '';
    return new URL('../../', document.currentScript.src).href;
  })();

  function cardAssetUrl(path) {
    if (typeof window.gameAssetUrl === 'function') return window.gameAssetUrl(path);
    return ASSET_ROOT ? new URL(path, ASSET_ROOT).href : path;
  }

  const ICON_PATHS = {
    black: cardAssetUrl('icons/card_icons/color_palette.webp'),
    foresee: cardAssetUrl('icons/card_icons/foresee.webp'),
    potion: cardAssetUrl('icons/card_icons/potion.webp'),
    magic: cardAssetUrl('icons/card_icons/purple_magic.webp'),
    green_magic: cardAssetUrl('icons/card_icons/green_magic.webp'),
    draw_three: cardAssetUrl('icons/card_icons/draw_cards.webp'),
    purify: cardAssetUrl('icons/card_icons/purify.webp'),
    super_purify: cardAssetUrl('icons/card_icons/super_purify.webp'),
    swap: cardAssetUrl('icons/card_icons/swap_cards.webp'),
    shuffle: cardAssetUrl('icons/card_icons/shuffle.webp'),
    trophyWhite: cardAssetUrl('icons/buff_icons/burn.webp'),
    trophy_BurnTrophy: cardAssetUrl('icons/buff_icons/burn.webp'),
    trophy_PiercingTrophy: cardAssetUrl('icons/buff_icons/bleed.webp'),
    trophy_FreezeTrophy: cardAssetUrl('icons/buff_icons/freeze.webp'),
    trophy_IceSealTrophy: cardAssetUrl('icons/buff_icons/ice_seal.webp'),
    trophy_HypothermiaTrophy: cardAssetUrl('icons/buff_icons/hypothermia.webp'),
    trophy_TimeBombTrophy: cardAssetUrl('icons/buff_icons/time_bomb.webp'),
    trophy_RussianRouletteTrophy: cardAssetUrl('icons/card_icons/Russian_roulette.webp'),
    trophy_FlyTrophy: cardAssetUrl('icons/buff_icons/fly.webp'),
    trophy_CritTrophy: cardAssetUrl('icons/buff_icons/crit.webp'),
    trophy_MagmaVeinTrophy: cardAssetUrl('icons/buff_icons/magma_vein.webp'),
    trophy_DivingTrophy: cardAssetUrl('icons/buff_icons/diving.webp'),
    trophy_ScorchTrophy: cardAssetUrl('icons/buff_icons/scorch.webp'),
    trophy_LushTrophy: cardAssetUrl('icons/buff_icons/lush.webp'),
    trophy_PoisonTrophy: cardAssetUrl('icons/buff_icons/poison.webp'),
    trophy_ParasiteTrophy: cardAssetUrl('icons/buff_icons/parasite.webp'),
    trophy_ThornsTrophy: cardAssetUrl('icons/buff_icons/thorns.webp'),
    trophy_SandblindTrophy: cardAssetUrl('icons/buff_icons/sandblind.webp'),
    trophy_QuicksandTrophy: cardAssetUrl('icons/buff_icons/quicksand.webp'),
    trophy_GuardTrophy: cardAssetUrl('icons/buff_icons/guard.webp'),
    trophy_DisarmTrophy: cardAssetUrl('icons/card_icons/disarm.webp'),
    trophy_ZeroTrophy: cardAssetUrl('icons/card_icons/zero.webp'),
    trophy_RiotTrophy: cardAssetUrl('icons/card_icons/riot.png'),
    trophy_DrawTwoTrophy: cardAssetUrl('icons/card_icons/draw_cards.webp'),
    trophy_VampireTrophy: cardAssetUrl('icons/card_icons/suck_blood.webp'),
    trophy_GreenMagicTrophy: cardAssetUrl('icons/card_icons/green_magic.webp'),
    trophy_PurpleMagicTrophy: cardAssetUrl('icons/card_icons/purple_magic.webp'),
    trophy_SmallPotionTrophy: cardAssetUrl('icons/buff_icons/small_potion.webp'),
    trophy_PurifyWaterTrophy: cardAssetUrl('icons/buff_icons/purify_water.webp')
  };

  const faceCache = new Map(), backCache = new Map();
  const CACHE_LIMIT=128;
  let iconRevision=0;
  function remember(cache,key,canvas){
    // Cache our own bitmap: callers may draw on the returned canvas.
    const bitmap=document.createElement('canvas');bitmap.width=canvas.width;bitmap.height=canvas.height;
    bitmap.getContext('2d').drawImage(canvas,0,0);cache.set(key,bitmap);
    if(cache.size>CACHE_LIMIT)cache.delete(cache.keys().next().value);
  }
  // 卡牌仍按 CSS 像素布局，高分屏使用更大的绘图缓冲区。
  function cardPixelRatio() {
    return Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  }

  function createCardCanvas(w, h, ratio) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    return canvas;
  }

  function cached(cache, key, w, h, ratio, selected, label) {
    const face = cache.get(key);
    if (!face) return null;
    cache.delete(key);
    cache.set(key, face);
    const canvas = createCardCanvas(w, h, ratio);
    canvas.className = selected ? 'card-canvas selected' : cache === backCache ? 'card-back-canvas' : 'card-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    if (selected) canvas.setAttribute('aria-selected', 'true');
    canvas.getContext('2d').drawImage(face, 0, 0);
    return canvas;
  }
  const iconCache = {}, byUrl=new Map();
  const iconLoadPromises=Object.keys(ICON_PATHS).map(name=>{
    const url=ICON_PATHS[name];let entry=byUrl.get(url);
    if(!entry){const img=new Image();img.decoding='async';const ready=new Promise(resolve=>{
      img.onload=async()=>{if(img.decode)try{await img.decode();}catch(error){}iconRevision++;faceCache.clear();resolve();};
      img.onerror=()=>resolve();img.src=url;
    });entry={img,ready};byUrl.set(url,entry);}
    iconCache[name]=entry.img;return entry.ready;
  });

  function loadIcon(name) {
    return iconCache[name] || null;
  }

  function iconForCard(card) {
    const kind = itemKind(card);
    if (card.trophyWhite) return loadIcon('trophy_' + (card.trophyName || 'BurnTrophy')) || loadIcon('trophyWhite');
    return loadIcon(iconForKind(kind));
  }

  function normalizeCard(raw) {
    const c = raw || {};
    const isItemCard = c.isItemCard != null ? c.isItemCard : !!(
      c.foresee || c.potion || c.magic || c.greenMagic || c.magicColor || c.purify || c.superPurify || c.drawTwo || c.drawThree || c.swapHand || c.shuffleToDeck
      || c.trophyWhite
    );
    const isNumberCard = c.isNumberCard != null ? c.isNumberCard : (
      !isItemCard && typeof c.value === 'number' && c.value >= 0 && !c.isBlack
    );
    return Object.assign({}, c, { isItemCard, isNumberCard });
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function pixelFrame(ctx, x, y, w, h, corner) {
    const half = Math.max(1, Math.floor(corner / 2));
    const right = x + w, bottom = y + h;
    ctx.beginPath();
    ctx.moveTo(x + corner, y);
    ctx.lineTo(right - corner, y);
    ctx.lineTo(right - corner, y + half);
    ctx.lineTo(right - half, y + half);
    ctx.lineTo(right - half, y + corner);
    ctx.lineTo(right, y + corner);
    ctx.lineTo(right, bottom - corner);
    ctx.lineTo(right - half, bottom - corner);
    ctx.lineTo(right - half, bottom - half);
    ctx.lineTo(right - corner, bottom - half);
    ctx.lineTo(right - corner, bottom);
    ctx.lineTo(x + corner, bottom);
    ctx.lineTo(x + corner, bottom - half);
    ctx.lineTo(x + half, bottom - half);
    ctx.lineTo(x + half, bottom - corner);
    ctx.lineTo(x, bottom - corner);
    ctx.lineTo(x, y + corner);
    ctx.lineTo(x + half, y + corner);
    ctx.lineTo(x + half, y + half);
    ctx.lineTo(x + corner, y + half);
    ctx.closePath();
  }

  const digitPixels = [
    '111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
    '111100111001111', '111100111101111', '111001010010010', '111101111101111', '111101111001111'
  ];

  function drawDigit(ctx, pixels, x, y, size, inverted = false) {
    const column = Math.round(x), row = Math.round(y);
    for (let i = 0; i < pixels.length; i++) {
      if (pixels[i] !== '1') continue;
      const index = inverted ? pixels.length - i - 1 : i;
      ctx.fillRect(column + (index % 3) * size, row + Math.floor(index / 3) * size, size, size);
    }
  }

  function itemKind(card) {
    if (card.trophyWhite) return 'trophyWhite';
    if (card.shuffleToDeck) return 'shuffle';
    if (card.drawTwo) return 'draw_two';
    if (card.superPurify) return 'super_purify';
    if (card.purify) return 'purify';
    if (card.foresee) return 'foresee';
    if (card.potion) return 'potion';
    if (card.greenMagic || card.magicColor === 'green') return 'green_magic';
    if (card.magic || card.magicColor === 'purple') return 'magic';
    if (card.drawThree) return 'draw_three';
    if (card.swapHand) return 'swap';
    return 'wild';
  }

  function iconForKind(kind) {
    if (kind === 'draw_two') return 'draw_three';
    if (kind === 'wild') return 'black';
    return kind;
  }

  function isNpcWhiteCard(card, opts) {
    if (!card || card.trophyWhite) return false;
    if (!(card.isWhite || card.color === 'WHITE')) return false;
    return !!(opts && opts.isNpc)
      || !!(card.npcCard || card.borrowedMonster || card.source === 'npc');
  }

  function isWhiteFace(card) {
    return !!(card && !card.isBlack && !card.trophyBlack && (card.isWhite || card.color === 'WHITE' || card.trophyWhite));
  }

  function trophyKind(card) {
    if (!card.trophyWhite) return '';
    const def = window.AdventureRegistry && card.trophyName
      ? window.AdventureRegistry.getItem(card.trophyName) : null;
    const kind = def ? def.trophyKind : card.trophyKind;
    return ['drop', 'forge', 'both'].includes(kind) ? kind : '';
  }

  function drawTrophyBadge(g, w, kind) {
    const size = Math.max(9, Math.round(w * 0.18));
    const inset = Math.max(3, Math.round(w * 0.055));
    const x = kind === 'drop' ? inset : w - inset - size;
    const y = inset;
    const cx = x + size / 2;
    const px = n => Math.round(x + size * n);
    const py = n => Math.round(y + size * n);
    g.save();
    g.fillStyle = kind === 'drop' ? '#0F766E' : '#B45309';
    pixelFrame(g, x, y, size, size, Math.max(2, Math.floor(size * 0.25)));
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.88)';
    g.lineWidth = Math.max(1, Math.round(size * 0.06));
    g.stroke();
    g.fillStyle = '#FFFFFF';
    g.strokeStyle = '#FFFFFF';
    g.lineWidth = Math.max(1.2, size * 0.11);
    g.lineCap = 'square';
    g.lineJoin = 'miter';
    if (kind === 'drop') {
      // Solid pixel download mark: short stem plus a filled chevron.
      const stemW = Math.max(2, Math.round(size * 0.18));
      g.fillRect(Math.round(cx - stemW / 2), Math.round(y + size * 0.2), stemW, Math.max(2, Math.round(size * 0.34)));
      g.beginPath();
      g.moveTo(Math.round(cx), Math.round(y + size * 0.8));
      g.lineTo(Math.round(cx - size * 0.28), Math.round(y + size * 0.5));
      g.lineTo(Math.round(cx + size * 0.28), Math.round(y + size * 0.5));
      g.closePath();
      g.fill();
    } else {
      g.beginPath();
      g.moveTo(px(0.51), py(0.43)); g.lineTo(px(0.28), py(0.76));
      g.stroke();
      g.beginPath();
      g.moveTo(px(0.42), py(0.2)); g.lineTo(px(0.79), py(0.45));
      g.lineTo(px(0.68), py(0.61)); g.lineTo(px(0.31), py(0.36));
      g.closePath();
      g.fill();
    }
    g.restore();
  }

  function cardDescription(card, opts) {
    const color = { RED: '红色', YELLOW: '黄色', BLUE: '蓝色', GREEN: '绿色', BLACK: '黑色', WHITE: '白色' }[card.color] || '';
    const trophy = card.trophyWhite && typeof window !== 'undefined' && window.AdventureRegistry && card.trophyName
      ? window.AdventureRegistry.getItem(card.trophyName) : null;
    const content = card.isNumberCard ? `${card.value}点数字牌` : (trophy ? trophy.displayName.replace('白卡', card.trophyBlack ? '黑卡' : '白卡') : ITEM_META[itemKind(card)].aria + '牌');
    const chosen = card.chosenColor && COLOR_SHORT[card.chosenColor] ? `，指定${COLOR_SHORT[card.chosenColor]}色` : '';
    const npc = isNpcWhiteCard(card, opts) ? '（怪物）' : '';
    const source = { drop: '，获取途径：怪物掉落', forge: '，获取途径：铁匠锻造', both: '，获取途径：怪物掉落、铁匠锻造' }[trophyKind(card)] || '';
    return color + content + chosen + npc + source;
  }

  function renderCard(card, w, h, selected, opts) {
    card = normalizeCard(card);
    const sourceKind = trophyKind(card);
    const ratio = cardPixelRatio();
    const label=cardDescription(card,opts), cacheKey=[w,h,ratio,card.color,card.value,card.chosenColor||'',card.isBlack,card.isWhite,card.isNumberCard,itemKind(card),card.trophyName||'',sourceKind,isNpcWhiteCard(card,opts),iconRevision].join('|');
    const hit=cached(faceCache,cacheKey,w,h,ratio,selected,label);if(hit){if(sourceKind)hit.setAttribute('title',label);return hit;}
    const c = createCardCanvas(w, h, ratio);
    c.className = 'card-canvas' + (selected ? ' selected' : '');
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', cardDescription(card, opts));
    if (sourceKind) c.setAttribute('title', label);
    if (selected) c.setAttribute('aria-selected', 'true');
    const g = c.getContext('2d');
    if (ratio !== 1) g.scale(c.width / w, c.height / h);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    const r = Math.min(CARD_CORNER, Math.floor(w * 0.16));
    const npcWhite = isNpcWhiteCard(card, opts);
    const col = CARD_COLORS[card.color] || CARD_COLORS.BLACK;
    const hasChosen = !!(card.chosenColor && (card.isBlack || isWhiteFace(card)));
    const chosenCol = hasChosen ? CARD_COLORS[card.chosenColor] : null;
    const surfaceCol = isWhiteFace(card) ? CARD_COLORS.WHITE : col;
    const isBlack = card.color === 'BLACK' || card.isBlack;
    const isLight = card.color === 'WHITE' || card.isWhite || card.color === 'YELLOW';
    const isSurfaceLight = isLight;

    g.save();
    pixelFrame(g, 0.5, 0.5, w - 1, h - 1, r);
    g.clip();

    g.fillStyle = surfaceCol.fill;
    g.fillRect(0, 0, w, h);
    if (isBlack) {
      g.fillStyle = 'rgba(255,255,255,0.06)';
      for (let py = 6; py < h - 6; py += 8) {
        for (let px = (py % 16 === 6 ? 6 : 10); px < w - 6; px += 8) {
          g.fillRect(px, py, 2, 2);
        }
      }
    } else if (card.trophyWhite) {
      g.fillStyle = 'rgba(215,183,108,0.12)';
      for (let py = 8; py < h - 8; py += 10) {
        for (let px = (py % 20 === 8 ? 8 : 13); px < w - 8; px += 10) {
          g.fillRect(px, py, 2, 2);
        }
      }
    }
    g.fillStyle = surfaceCol.dark;
    g.fillRect(0, h - 5, w, 5);
    g.fillRect(w - 4, 0, 4, h);
    g.fillStyle = 'rgba(255,255,255,0.24)';
    g.fillRect(0, 0, w, 3);
    g.fillRect(0, 0, 2, h - 5);

    // Monster whites: pixel purple bracket marks plus a compact pixel monster badge at bottom-right.
    if (npcWhite) {
      const purple = '#8B5CF6';
      const arm = Math.max(6, Math.round(w * 0.2));
      const inset = Math.max(3, Math.round(w * 0.08));
      const lw = Math.max(2, Math.round(w * 0.045));
      g.save();
      g.strokeStyle = purple;
      g.lineCap = 'square';
      g.lineJoin = 'miter';
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(w - inset, inset + arm);
      g.lineTo(w - inset, inset);
      g.lineTo(w - inset - arm, inset);
      g.stroke();
      g.beginPath();
      g.moveTo(inset, h - inset - arm);
      g.lineTo(inset, h - inset);
      g.lineTo(inset + arm, h - inset);
      g.stroke();
      const badgeSize = Math.max(10, Math.round(w * 0.24));
      const bx = w - inset - badgeSize;
      const by = h - inset - badgeSize;
      const badgeX = bx + badgeSize / 2;
      const badgeY = by + badgeSize / 2;
      g.fillStyle = '#1E1138';
      g.strokeStyle = '#C4B5FD';
      g.lineWidth = Math.max(1, Math.round(w * 0.024));
      pixelFrame(g, bx, by, badgeSize, badgeSize, Math.max(2, Math.floor(badgeSize * 0.25)));
      g.fill();
      g.stroke();
      // Pixel monster ears + mask silhouette.
      const unit = Math.max(1, Math.floor(badgeSize / 8));
      const mx = Math.round(badgeX - unit * 2.5);
      const my = Math.round(badgeY - unit * 2.5);
      g.fillStyle = purple;
      g.fillRect(mx, my, unit, unit * 4);
      g.fillRect(mx + unit * 4, my, unit, unit * 4);
      g.fillRect(mx + unit, my + unit, unit * 3, unit * 4);
      g.fillStyle = '#FCFBF7';
      g.fillRect(mx + unit, my + unit * 2, unit, unit);
      g.fillRect(mx + unit * 3, my + unit * 2, unit, unit);
      g.fillRect(mx + unit * 2, my + unit * 4, unit, unit);
      g.restore();
    }

    g.restore();

    g.strokeStyle = 'rgba(14,18,24,0.48)'; g.lineWidth = 1;
    pixelFrame(g, 0.5, 0.5, w - 1, h - 1, r); g.stroke();
    g.strokeStyle = isSurfaceLight ? 'rgba(255,255,255,0.74)' : 'rgba(255,255,255,0.28)';
    g.lineWidth = 1;
    pixelFrame(g, 3, 3, w - 6, h - 6, Math.max(2, r - 2)); g.stroke();

    if (card.trophyWhite) {
      g.strokeStyle = '#D7B76C';
      g.lineWidth = Math.max(1, Math.round(w * 0.02));
      pixelFrame(g, 2, 2, w - 4, h - 4, r);
      g.stroke();
      if (w >= 48) {
        const px = 6, py = h - 9;
        g.fillStyle = '#F4DF9A';
        g.fillRect(px, py, 2, 2);
        if (!npcWhite) g.fillRect(w - px - 2, py, 2, 2);
      }
    }

    const centerX = w * 0.5;
    const centerY = h * 0.5;
    const ovalRX = w * 0.42;
    const ovalRY = h * 0.19;
    const ovalAngle = -Math.PI / 4;

    if (hasChosen) {
      g.fillStyle = chosenCol.fill;
    } else if (isBlack) {
      g.fillStyle = '#444959';
    } else if (isWhiteFace(card)) {
      g.save();
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = 'rgba(0,0,0,0.62)';
      g.beginPath();
      g.ellipse(centerX, centerY, ovalRX, ovalRY, ovalAngle, 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.fillStyle = 'rgba(255,255,255,0.16)';
    } else {
      g.fillStyle = col.soft;
    }
    g.beginPath();
    g.ellipse(centerX, centerY, ovalRX, ovalRY, ovalAngle, 0, Math.PI * 2);
    g.fill();
    const whiteFace = isWhiteFace(card);
    // Subtle outer shadow ring + inner pearl highlight for gem-like depth.
    g.strokeStyle = 'rgba(15,23,42,0.10)';
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(centerX, centerY, ovalRX + 0.6, ovalRY + 0.6, ovalAngle, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = isBlack
      ? 'rgba(255,255,255,0.20)'
      : whiteFace
        ? (hasChosen ? chosenCol.fill : 'rgba(255,255,255,0.72)')
        : 'rgba(30,35,42,0.12)';
    g.lineWidth = whiteFace && hasChosen ? Math.max(1.4, w * 0.022) : 1;
    g.beginPath();
    g.ellipse(centerX, centerY, ovalRX - 0.5, ovalRY - 0.5, ovalAngle, 0, Math.PI * 2);
    g.stroke();

    if (whiteFace && !hasChosen) {
      g.strokeStyle = 'rgba(255,255,255,0.42)';
      g.lineWidth = 0.8;
      g.beginPath();
      g.ellipse(centerX, centerY, Math.max(2, ovalRX - 2), Math.max(2, ovalRY - 2), ovalAngle, 0, Math.PI * 2);
      g.stroke();
    }

    if (card.isNumberCard) {
      const pixels = digitPixels[card.value];
      const mainSize = Math.max(2, Math.round(Math.min(w * 0.1, h * 0.058)));
      // 角标以整像素绘制，缩略牌保留边距。
      const cornerSize = w >= 106 ? 3 : w >= 52 ? 2 : 1;
      if (pixels) {
        const x = centerX - 1.5 * mainSize;
        const y = centerY - 2.5 * mainSize;
        g.fillStyle = isBlack || (hasChosen && chosenCol === CARD_COLORS.BLUE) ? '#FFF9FF' : col.ink;
        drawDigit(g, pixels, x, y, mainSize);

        g.fillStyle = isSurfaceLight ? col.ink : '#FFF9FF';
        drawDigit(g, pixels, RIM + 3, RIM + 2, cornerSize);
        if (!npcWhite && w >= 46) {
          drawDigit(g, pixels, w - RIM - 3 - 3 * cornerSize, h - RIM - 2 - 5 * cornerSize, cornerSize, true);
        }
      } else {
        g.font = `700 ${mainSize * 5}px "Inter", "Segoe UI", sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = isBlack ? '#FFF9FF' : col.ink;
        g.fillText(String(card.value), centerX, centerY);
      }
    } else {
      const kind = itemKind(card);
      const meta = ITEM_META[kind];
      const icon = iconForCard(card);
      const isBwItem = card.isBlack || card.isWhite;
      const iconSize = Math.min(w * 0.5, ovalRY * 1.4);
      const iconY = centerY - iconSize / 2;

      if (icon && icon.complete && icon.naturalWidth) {
        g.save();
        g.globalAlpha = card.trophyWhite ? 0.94 : isBlack ? 0.92 : 0.84;
        g.drawImage(icon, centerX - iconSize / 2, iconY, iconSize, iconSize);
        g.restore();
      } else {
        g.font = `700 ${Math.max(12, w * 0.25)}px "Trial Pixel", "Inter", monospace`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = isBlack ? '#F7F8FA' : col.ink;
        g.fillText(meta.fallback, centerX, centerY);
      }

      const isDraw = kind === 'draw_two' || kind === 'draw_three';
      const cornerMark = isBwItem && !isDraw ? '◆' : meta.fallback;
      g.font = `700 ${Math.max(7, w * 0.14)}px "Trial Pixel", "Inter", monospace`;
      g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillStyle = isSurfaceLight ? 'rgba(35,39,46,0.78)' : 'rgba(255,255,255,0.88)';
      if (!sourceKind) g.fillText(cornerMark, RIM + 3, RIM + 3);
    }

    if (sourceKind === 'drop' || sourceKind === 'both') drawTrophyBadge(g, w, 'drop');
    if (sourceKind === 'forge' || sourceKind === 'both') drawTrophyBadge(g, w, 'forge');

    remember(faceCache,cacheKey,c);
    return c;
  }

  function renderCardBack(w, h) {
    const ratio = cardPixelRatio();
    const cacheKey = [w, h, ratio].join('|');
    const hit = cached(backCache, cacheKey, w, h, ratio, false, '卡牌背面');
    if (hit) return hit;
    const c = createCardCanvas(w, h, ratio);
    c.className = 'card-back-canvas';
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', '卡牌背面');
    const g = c.getContext('2d');
    if (ratio !== 1) g.scale(c.width / w, c.height / h);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    const r = Math.min(CARD_CORNER, Math.floor(w * 0.16));

    g.save();
    pixelFrame(g, 0.5, 0.5, w - 1, h - 1, r);
    g.clip();

    g.fillStyle = '#35264D';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(207, 178, 237, 0.08)';
    for (let py = 8; py < h - 8; py += 6) {
      for (let px = (py % 12 === 8 ? 8 : 11); px < w - 8; px += 6) {
        g.fillRect(px, py, 2, 2);
      }
    }
    g.restore();

    g.strokeStyle = '#191124';
    g.lineWidth = 2;
    pixelFrame(g, 0.5, 0.5, w - 1, h - 1, r);
    g.stroke();
    g.strokeStyle = '#8D75AA';
    g.lineWidth = 1;
    pixelFrame(g, 4, 4, w - 8, h - 8, Math.max(2, r - 2));
    g.stroke();
    if (w >= 44) {
      g.fillStyle = '#CFB2ED';
      const rv = 7;
      g.fillRect(rv, rv, 2, 2);
      g.fillRect(w - rv - 2, rv, 2, 2);
      g.fillRect(rv, h - rv - 2, 2, 2);
      g.fillRect(w - rv - 2, h - rv - 2, 2, 2);
    }

    // 牌背中央的晶石与冒险地图的方格使用同一套阶梯轮廓。
    const block = Math.max(1, Math.floor(w / 14));
    const x = Math.round((w - block) / 2);
    const y = Math.round((h - block * 7) / 2);
    for (let row = 0; row < 7; row++) {
      const wings = Math.min(row, 6 - row);
      g.fillStyle = row < 4 ? '#CFB2ED' : '#9472BD';
      g.fillRect(x - wings * block, y + row * block, (2 * wings + 1) * block, block);
    }
    g.fillStyle = '#F6E2FE';
    g.fillRect(x, y + 2 * block, block, block);

    remember(backCache,cacheKey,c);
    return c;
  }

  window.CardStyle = {
    CARD_COLORS,
    COLOR_SHORT,
    get iconRevision() {return iconRevision;},
    normalizeCard,
    isNpcWhiteCard,
    isWhiteFace,
    renderCard,
    renderCardBack,
    roundRect,
    cardIconsReady: Promise.all(iconLoadPromises)
  };
  window.renderCard = renderCard;
  window.renderCardBack = renderCardBack;
  window.cardIconsReady = window.CardStyle.cardIconsReady;
})();
