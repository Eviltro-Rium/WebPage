(function (global) {
  const canSteal = (eng, key) => eng?.hasAccessory?.('BanditMask') && !eng.currentRoom()?.theftAttempts?.[eng.s.phase === global.AdventurePhase.SHOP ? 'shop' : key];
  const AC = global.AdventureCurrency;
  const REFRESH_COST = global.AdventureEngineConstants?.SHOP_REFRESH_COST ?? 2;
  const BUFF_ICON_DIR = '../icons/buff_icons/';
  const runtime = global.FurryGame && global.FurryGame.CombatRuntime;
  const schedule = (fn, ms) => runtime ? runtime.schedule(null, fn, ms) : setTimeout(fn, ms);

  class AdventureUIPanelViewMethods {
    _stashedLootIconSrc(loot) {
      if (!loot) return null;
      if (loot.kind === 'merchant') return loot.sold ? null : '../icons/adventure_ui_icons/wandering_merchant.webp';
      if (loot.kind === 'gold') return AC.GOLD_ICON;
      if (loot.kind === 'beast') return AC.BEAST_ICON[loot.beastType] || null;
      if (loot.kind === 'accessory') {
        const def = window.AdventureRegistry && window.AdventureRegistry.getItem(loot.accessory || loot.item);
        return def && def.icon ? def.icon : null;
      }
      if (loot.kind === 'items') {
        const first = loot.items && loot.items[0];
        const def = first && window.AdventureRegistry && window.AdventureRegistry.getItem(first);
        return def && def.icon ? def.icon : null;
      }
      if (loot.kind === 'item') {
        const def = window.AdventureRegistry && window.AdventureRegistry.getItem(loot.item);
        return def && def.icon ? def.icon : null;
      }
      return null;
    }
    
    _stashedLootLabel(loot) {
      if (!loot) return '';
      if (loot.kind === 'merchant') return '流浪商人 · ' + (loot.sold ? '已售出' : '可交易');
      if (loot.kind === 'gold') return loot.gold + ' 金币';
      if (loot.kind === 'beast') return (AC.BEAST_LABEL[loot.beastType] || loot.beastType) + ' ×1';
      if (loot.kind === 'accessory') {
        const def = window.AdventureRegistry && window.AdventureRegistry.getItem(loot.accessory || loot.item);
        return '配饰：' + (def ? def.displayName : (loot.accessory || loot.item));
      }
      if (loot.kind === 'items') {
        const list = loot.items || [];
        const names = list.map(n => {
          const def = window.AdventureRegistry && window.AdventureRegistry.getItem(n);
          return def ? def.displayName : n;
        });
        return names.length ? ('道具：' + names.join('、')) : '道具';
      }
      if (loot.kind === 'item') {
        const def = window.AdventureRegistry && window.AdventureRegistry.getItem(loot.item);
        return def ? def.displayName : loot.item;
      }
      return '无';
    }
    
    _trophyCardMarkup(name, width = 54, height = 78, black = false) {
      return '<span class="adv-scene-trophy-card" data-trophy-card="' + name + '" data-trophy-black="' + (black ? '1' : '0') + '" data-trophy-card-width="' + width + '" data-trophy-card-height="' + height + '"></span>';
    }
    
    _mountTrophyCards(root) {
      if (!root || !window.renderCard || !window.AdventureDeck) return;
      root.querySelectorAll('[data-trophy-card]').forEach(slot => {
        const card = window.AdventureDeck.trophyWhite(slot.getAttribute('data-trophy-card'));
        if (slot.getAttribute('data-trophy-black') === '1') window.AdventureDeck.upgradeTrophy(card);
        const width = Number(slot.getAttribute('data-trophy-card-width')) || 54;
        const height = Number(slot.getAttribute('data-trophy-card-height')) || 78;
        const canvas = window.renderCard(card, width, height, false);
        canvas.classList.add('adv-scene-trophy-card-canvas');
        canvas.dataset.renderKey = ['trophy', card.trophyName, card.trophyBlack ? 'black' : 'white', width, height, window.CardStyle && window.CardStyle.iconRevision || 0].join(':');
        slot.replaceWith(canvas);
      });
    }
    
    _roomRewardRowHtml(loot) {
      if (!loot) return '<div class="adv-settle-row">无奖励</div>';
      if (loot.kind === 'gold') {
        return '<div class="adv-settle-row"><img src="' + AC.GOLD_ICON + '" class="adv-settle-icon" alt="金币">金币 ×' + loot.gold + '</div>';
      }
      if (loot.kind === 'accessory') {
        const def = window.AdventureRegistry && window.AdventureRegistry.getItem(loot.accessory || loot.item);
        const icon = def && def.icon ? '<img src="' + def.icon + '" class="adv-settle-icon" alt="">' : '';
        return '<div class="adv-settle-row">' + icon + '配饰：' + (def ? def.displayName : loot.accessory) + '</div>';
      }
      if (loot.kind === 'items' || loot.kind === 'item') {
        const list = loot.items || (loot.item ? [loot.item] : []);
        if (!list.length) return '<div class="adv-settle-row">道具：无</div>';
        return list.map(n => {
          const def = window.AdventureRegistry && window.AdventureRegistry.getItem(n);
          const isTrophy = def && def.kind === 'trophyWhite';
          const icon = isTrophy ? this._trophyCardMarkup(n, 48, 70) : (def && def.icon ? '<img src="' + def.icon + '" class="adv-settle-icon" alt="">' : '');
          return '<div class="adv-settle-row' + (isTrophy ? ' adv-settle-trophy-row' : '') + '">' + icon + (isTrophy ? '战利白卡：' : '道具：') + (def ? def.displayName : n) + '</div>';
        }).join('');
      }
      return '<div class="adv-settle-row">' + this._stashedLootLabel(loot) + '</div>';
    }
    
    _buildMerchantPage(snap) {
      const page = document.createElement('section');
      page.className = 'adv-reward-page adv-merchant-page';
      const offer = snap.roomInfo.stashedLoot;
      const def = window.AdventureRegistry.getItem(offer.accessory || offer.item);
      const price = Number.isFinite(offer.price) ? offer.price : 15;
      const check = def ? this.eng._canAddItem(def.name) : { ok: false, message: '商品暂不可用' };
      const canBuy = !!def && !offer.sold && check.ok && snap.currency.gold >= price;
      const hint = offer.sold ? '商品已售出' : !check.ok ? check.message
        : snap.currency.gold < price ? '金币不足，稍后可以再来。' : '商人会在本房间等候，离开后仍可返回交易。';
      page.innerHTML = '<div class="adv-merchant-heading"><img src="../icons/adventure_ui_icons/wandering_merchant.webp" alt="流浪商人" width="64" height="64"><div><h2>流浪商人</h2><p>出售一件配饰</p></div></div>' +
        (def ? '<div class="adv-merchant-product"><img src="' + def.icon + '" alt=""><div><h3>' + def.displayName + '</h3><p>' + def.description + '</p><strong class="adv-merchant-price">' + this._goldPriceHtml(price) + '</strong></div></div>' : '') +
        '<p class="adv-merchant-hint" role="status">' + hint + '</p>' +
        '<div class="adv-shop-page-actions"><button class="adv-btn adv-btn-primary" id="adv-merchant-buy"' + (canBuy ? '' : ' disabled') + '>购买</button>' +
        (canSteal(this.eng, 'merchant') && !offer.sold ? '<button class="adv-btn" data-steal="merchant">顺走</button>' : '') +
        '<button class="adv-btn" id="adv-merchant-leave">稍后再来</button></div>';
      return page;
    }

    _buildRewardPage(snap) {
      const page = document.createElement('div');
      page.className = 'adv-reward-page';
      const loot = snap.pendingRoomReward;
      const isStashed = !!(snap.roomInfo && snap.roomInfo.stashedLoot);
      page.innerHTML =
        '<div class="adv-reward-page-title">奖励房间</div>' +
        '<div class="adv-settle-section-title">' + (isStashed ? '待领奖励' : '本次奖励') + '</div>' +
        '<div class="adv-settle-rewards">' + this._roomRewardRowHtml(loot) + '</div>' +
        '<div class="adv-shop-page-actions">' +
          '<button class="adv-btn adv-btn-primary" id="adv-room-claim">领取</button>' +
          '<button class="adv-btn" id="adv-room-defer">留在房间</button>' +
        '</div>';
      this._mountTrophyCards(page);
      return page;
    }
    
    _roomStatusMarkup(snap) {
      if (!snap || !snap.roomInfo) return '';
      const ri = snap.roomInfo;
      const merchant = !!(ri.stashedLoot && ri.stashedLoot.kind === 'merchant');
      let roomStatus = '';
      if (ri.cleared) roomStatus += '已清除 ';
      if (ri.stashedLoot) roomStatus += merchant ? '商人可交易 ' : '有待领奖励 ';
      else if (ri.rewardClaimed) roomStatus += '奖励已领 ';
      let html = '';
      if (roomStatus) html += '<div class="adv-room-status">' + roomStatus + '</div>';
      if (ri.stashedLoot && snap.phase === window.AdventurePhase.REWARD && !snap.pendingRoomReward) {
        html += '<div class="adv-stashed-loot">' + (merchant ? '' : '待领：') + this._stashedLootLabel(ri.stashedLoot) + '</div>';
      }
      return html;
    }

    _buildSidebar(snap) {
      const side = document.createElement('div');
      side.className = 'adventure-sidebar';
      const p = snap.player;
      const hpPct = Math.round(100 * p.hp / p.maxHp);
    
      let html = '<div class="adv-player-row"><div class="adv-card">' +
        '<div class="adv-char-name">' + p.name + '<span class="adv-char-type">' + p.type + '</span></div>' +
        '<div class="adv-hp-bar"><div class="adv-hp-fill" style="width:' + hpPct + '%"></div><span class="adv-hp-text">' + p.hp + '/' + p.maxHp + '</span></div>' +
        this._buildBuffBar(snap) +
        '<div class="adv-currency"><img src="' + AC.GOLD_ICON + '" class="adv-gold-icon" alt="金币"><b>' + snap.currency.gold + '</b></div>' +
        (snap.accessories?.some(a => a.name === 'MoneyPower') ? '<button class="adv-btn" data-money-power>钞能力 · 1金币恢复1生命</button>' : '') +
        this._buildBeastTokenDisplay(snap) +
        '<button type="button" class="adv-inventory-toggle" aria-expanded="' + !!this._inventoryExpanded + '" aria-controls="adv-inventory-content">背包 · 道具 / 配饰 / 战利卡 <span aria-hidden="true">⌄</span></button>' +
        '<div class="adv-inventory-content" id="adv-inventory-content">' +
        this._buildItemPanel(snap) +
        this._buildTrophyBackpack(snap) +
        this._buildAccessoryPanel(snap) + '</div>';
    
      if (snap.playerPile) {
        const totalCount = Number(snap.playerPile.totalCount) ||
          snap.playerPile.deckCount + snap.playerPile.handCount + snap.playerPile.discardCount;
        html += '<div class="adv-deck-info" title="牌库、手牌与弃牌库合计为玩家当前全部牌张">' +
          '牌库' + snap.playerPile.deckCount +
          ' | 手牌' + snap.playerPile.handCount +
          ' | 弃牌' + snap.playerPile.discardCount +
          ' <span class="adv-deck-total">（合计' + totalCount + '）</span></div>';
        html += '<div class="adv-hand-zone" id="adv-hand-zone"></div>';
      }
      html += '</div></div>';
    
      html += this._roomStatusMarkup(snap);
    
    
      html += '<div class="adv-actions">' + this._buildActions(snap) + '</div>';
      side.innerHTML = html;
    
      const handZone = side.querySelector('#adv-hand-zone');
      if (handZone && snap.playerPile && snap.playerPile.hand) {
        const cw = window.CARD_W || 70, ch = window.CARD_H || 100;
        const revision = window.CardStyle && window.CardStyle.iconRevision || 0;
        snap.playerPile.hand.forEach((card, index) => {
          const cv = window.renderCard(card, cw, ch, false);
          cv.classList.add('disabled');
          cv.dataset.index = String(index);
          cv.dataset.renderKey = ['map-hand', index, JSON.stringify(card), cw, ch, revision].join(':');
          handZone.appendChild(cv);
        });
        if (this._handDiscardPickerInst && this._handDiscardPickerInst.isActive()) {
          this._handDiscardPickerInst.bindHand(handZone);
        }
      }
    
      return side;
    }
    
    _buildBuffBar(snap) {
      const b = snap.player.buffs;
      if (!b) return '';
      const items = [];
      const icon = (kind, label) => '<img class="adv-buff-icon" src="' + BUFF_ICON_DIR + kind + '.webp" alt="' + label + '">';
      if (b.burn > 0)      items.push('<span class="adv-buff adv-buff-burn" title="灼伤">' + icon('burn', '灼伤') + '×' + b.burn + '</span>');
      if (b.bleed > 0)     items.push('<span class="adv-buff adv-buff-bleed" title="流血">' + icon('bleed', '流血') + '×' + b.bleed + '</span>');
      if (b.poison > 0)    items.push('<span class="adv-buff adv-buff-poison" title="中毒">' + icon('poison', '中毒') + '×' + b.poison + '</span>');
      if (b.thorns > 0)    items.push('<span class="adv-buff adv-buff-thorns" title="荆棘">' + icon('thorns', '荆棘') + '×' + b.thorns + '</span>');
      if (b.sandblind > 0) items.push('<span class="adv-buff adv-buff-sandblind" title="沙盲">' + icon('sandblind', '沙盲') + '×' + b.sandblind + '</span>');
      if (b.quicksand > 0) items.push('<span class="adv-buff adv-buff-sandblind" title="流沙：手牌上限-1">' + icon('quicksand', '流沙') + '</span>');
      if (b.frozen)        items.push('<span class="adv-buff adv-buff-frozen" title="冷冻">' + icon('freeze', '冷冻') + '</span>');
      if (b.scorch)        items.push('<span class="adv-buff" title="炙热">' + icon('scorch', '炙热') + '</span>');
      if (b.iceSeal > 0)   items.push('<span class="adv-buff" title="冰封">' + icon('ice_seal', '冰封') + '×' + b.iceSeal + '</span>');
      if (b.guard > 0)     items.push('<span class="adv-buff adv-buff-guard" title="守护">' + icon('guard', '守护') + '×' + b.guard + '</span>');
      if (b.fly > 0)       items.push('<span class="adv-buff adv-buff-fly" title="飞翔">' + icon('fly', '飞翔') + '×' + b.fly + '</span>');
      if (b.harden > 0)    items.push('<span class="adv-buff adv-buff-guard" title="硬化：每层减免1点不可防御伤害">' + icon('harden', '硬化') + '×' + b.harden + '</span>');
      if (b.crit > 0)      items.push('<span class="adv-buff" title="暴击">' + icon('crit', '暴击') + '×' + b.crit + '</span>');
      if (b.magmaVein > 0) items.push('<span class="adv-buff adv-buff-magma" title="熔脉">' + icon('magma_vein', '熔脉') + (b.magmaVein > 1 ? '×' + b.magmaVein : '') + '</span>');
      if (b.chaos_red)     items.push('<span class="adv-buff adv-buff-chaos-red" title="混沌·红">' + icon('chaos_red', '混沌·红') + '</span>');
      if (b.chaos_yellow)  items.push('<span class="adv-buff adv-buff-chaos-yellow" title="混沌·黄">' + icon('chaos_yellow', '混沌·黄') + '</span>');
      if (b.chaos_blue)    items.push('<span class="adv-buff adv-buff-chaos-blue" title="混沌·蓝">' + icon('chaos_blue', '混沌·蓝') + '</span>');
      if (b.chaos_green)   items.push('<span class="adv-buff adv-buff-chaos-green" title="混沌·绿">' + icon('chaos_green', '混沌·绿') + '</span>');
      if (b.bloodthirst)   items.push('<span class="adv-buff adv-buff-bloodthirst" title="嗜血">' + icon('blood_thirsty', '嗜血') + '</span>');
      if (b.tauntMark || b.taunt) {
        const mc = String(b.mockAttackColor || b.tauntColor || '').toUpperCase();
        const colorTip = ({ RED: '🔴', YELLOW: '🟡', BLUE: '🔵', GREEN: '🟢' })[mc] || '';
        const cls = 'adv-buff adv-buff-taunt' + (mc ? ' adv-buff-taunt-' + mc.toLowerCase() : '');
        items.push('<span class="' + cls + '" title="嘲弄' + (colorTip ? '·' + colorTip : '') + '">' + icon('mock', '嘲弄') + '</span>');
      }
      if (b.bindMark) items.push('<span class="adv-buff" title="捆缚">' + icon('binding', '捆缚') + '</span>');
      if (!items.length) return '';
      return '<div class="adv-buff-bar">' + items.join('') + '</div>';
    }
    
    _buildBeastTokenDisplay(snap) {
      const t = snap.currency.tokens;
      const total = snap.currency.totalBeast;
      const max = snap.currency.maxBeast;
      const types = AC.ALL_BEAST_TYPES;
      const items = types.map(k =>
        '<span class="adv-beast-token adv-beast-' + k + '" title="' + AC.BEAST_LABEL[k] + '">' +
        '<img src="' + AC.BEAST_ICON[k] + '" class="adv-beast-icon" alt="' + AC.BEAST_LABEL[k] + '">' +
        '<span class="adv-beast-count">×' + t[k] + '</span></span>'
      );
      return '<div class="adv-beast-bar">' +
        '<span class="adv-beast-total">' + total + '/' + max + '</span>' +
        items.join('') +
      '</div>';
    }
    
    _buildItemPanel(snap) {
      let html = '';
    
      const consumables = snap.consumables || [];
      const slots = snap.consumableSlots || 6;
      const onMap = !this._isCombatPhase(snap.phase);
      const cells = [];
      for (let i = 0; i < slots; i++) {
        const item = consumables[i];
        if (item) {
          const scene = item.useScene || 'combat';
          const canUse = snap.phase !== window.AdventurePhase.GLITCH && (onMap
            ? (scene === 'map' || scene === 'both')
            : (scene === 'combat' || scene === 'both'));
          const useBtn = canUse
            ? '<button class="adv-item-use-btn" data-use-index="' + i + '">使用</button>'
            : '<div class="adv-item-scene-hint">' + (snap.phase === window.AdventurePhase.GLITCH ? '事件结束后使用' : scene === 'combat' ? '仅对战可用' : '仅地图可用') + '</div>';
          const tip = item.displayName + ' — ' + item.description;
          const icon = item.icon
            ? '<img class="adv-item-icon" src="' + item.icon + '" alt="' + item.displayName + '">'
            : '';
          cells.push('<div class="adv-item-slot filled" title="' + tip + '">' +
            icon +
            '<div class="adv-item-name">' + item.displayName + '</div>' +
            useBtn + '</div>');
        } else {
          cells.push('<div class="adv-item-slot empty"></div>');
        }
      }
      html += '<div class="adv-item-section"><div class="adv-item-title">道具 (' + consumables.length + '/' + slots + ')</div><div class="adv-item-grid">' + cells.join('') + '</div></div>';
    
      return html;
    }
    
    _buildItemDiscardPage(snap) {
      const page = document.createElement('div');
      page.className = 'adv-reward-page';
      const items = snap.consumables || [];
      let html = '<div class="adv-reward-page-title">道具槽超过上限</div>';
      html += '<div class="adv-settle-section-title">请舍弃 ' + snap.pendingItemDiscard + ' 个道具（保留 ' + (snap.consumableSlots || 6) + ' 个）</div>';
      html += '<div class="adv-item-grid adv-item-discard-grid">';
      items.forEach((item, index) => {
        const icon = item.icon ? '<img class="adv-item-icon" src="' + item.icon + '" alt="' + item.displayName + '">' : '';
        html += '<button type="button" class="adv-item-slot filled adv-item-discard-slot" data-item-discard="' + index + '" title="丢弃 ' + item.displayName + '">' + icon + '<div class="adv-item-name">' + item.displayName + '</div><span class="adv-item-discard-label">丢弃</span></button>';
      });
      html += '</div>';
      page.innerHTML = html;
      return page;
    }
    
    _buildBossRewardPage(snap) {
      const page = document.createElement('div');
      page.className = 'adv-reward-page adv-boss-reward-page';
      const pending = snap.pendingCombatReward;
      const loot = pending && pending.stage === 'basic' && !pending.applied
        ? pending.basic
        : (snap.roomInfo && snap.roomInfo.stashedLoot);
      const hasLoot = !!loot && loot.kind !== 'none';
      page.innerHTML =
        '<div class="adv-reward-page-title">Boss战结算</div>' +
        '<div class="adv-settle-section-title">' + (hasLoot ? 'Boss奖励' : 'Boss已战胜') + '</div>' +
        '<div class="adv-settle-rewards">' + (hasLoot ? this._roomRewardRowHtml(loot) : '<div class="adv-settle-row">' + (snap.stage >= 4 ? '场景Boss已战胜，可唤醒堕落 Ryan 开始最终战' : '奖励已领取，可前往下一层') + '</div>') + '</div>' +
        '<div class="adv-shop-page-actions">' +
          (hasLoot ? '<button class="adv-btn adv-btn-primary" id="adv-boss-claim">领取奖励</button>' : '') +
          '<button class="adv-btn" id="adv-boss-return-map">返回地图</button>' +
          '<button class="adv-btn adv-btn-primary" id="adv-next-stage">' + (snap.stage >= 4 ? '唤醒堕落 Ryan' : '进入下一层') + '</button>' +
        '</div>';
      this._mountTrophyCards(page);
      return page;
    }
    
    _buildTrophyBackpack(snap) {
      const cards = snap.trophyWhiteCards || [];
      return '<div class="adv-trophy-backpack-section">' +
        '<button type="button" class="adv-trophy-backpack-btn" id="adv-trophy-pack" title="查看和丢弃已获得的战利白卡">' +
        '<span class="adv-trophy-backpack-icon">◇</span><span>战利卡背包</span><b>' + cards.length + '/' + (snap.trophyBackpackMax || 15) + '</b></button></div>';
    }

    _buildTrophyDiscardPage(snap) {
      const page = document.createElement('div');
      page.className = 'adv-reward-page';
      const cards = snap.trophyWhiteCards || [];
      const max = snap.trophyBackpackMax || 15;
      let html = '<div class="adv-reward-page-title">战利卡背包超过上限</div>';
      html += '<div class="adv-settle-section-title">请丢弃 ' + (snap.pendingTrophyDiscard || 0) + ' 张战利卡（保留 ' + max + ' 张）</div>';
      html += '<div class="adv-trophy-pack-list">';
      cards.forEach(card => {
        const art = this._trophyCardMarkup(card.name, 46, 68, !!card.trophyBlack);
        html += '<div class="adv-trophy-pack-row"><div class="adv-trophy-pack-card">' + art +
          '<div><b>' + card.displayName + '</b><small>' + (card.description || '') + '</small></div></div>' +
          '<button type="button" class="adv-btn adv-trophy-pack-discard" data-trophy-discard="' + card.index + '">丢弃</button></div>';
      });
      html += '</div>';
      page.innerHTML = html;
      this._mountTrophyCards(page);
      return page;
    }
    
    _buildAccessoryPanel(snap) {
      const accessories = snap.accessories || [];
      if (!accessories.length) return '';
      const grouped = {};
      const order = [];
      for (const item of accessories) {
        const key = item && item.name;
        if (!key) continue;
        if (!grouped[key]) { grouped[key] = { item, count: 0 }; order.push(key); }
        grouped[key].count++;
      }
      if (!order.length) return '';
      const icons = order.map(name => {
        const g = grouped[name];
        const item = g.item;
        const tip = item.displayName + (g.count > 1 ? ' ×' + g.count : '') + ' — ' + (item.description || '');
        const icon = item.icon
          ? '<img class="adv-acc-col-icon" src="' + item.icon + '" alt="' + item.displayName + '">'
          : '<span class="adv-acc-col-noicon">' + (item.displayName || '?').charAt(0) + '</span>';
        const badge = g.count > 1 ? '<span class="adv-acc-col-stack">×' + g.count + '</span>' : '';
        return '<div class="adv-acc-col-slot" data-accessory-name="' + name + '" title="' + tip.replace(/"/g, '&quot;') + '">' + icon + badge + '</div>';
      });
      return '<div class="adv-acc-panel">' +
        '<div class="adv-acc-panel-label">配饰</div>' +
        '<div class="adv-acc-row">' + icons.join('') + '</div>' +
        '</div>';
    }
    
    _isCombatPhase(phase) {
      const Phase = window.AdventurePhase;
      return phase === Phase.COMBAT || phase === Phase.PLAYER_PLAY ||
        phase === Phase.PLAYER_DEFEND || phase === Phase.NPC_TURN;
    }
    
    _buildShopPage(snap) {
      const page = document.createElement('div');
      page.className = 'adv-shop-page';
      const slots = (snap.roomInfo && snap.roomInfo.shopSlots) || [null, null, null, null, null, null];
      const selected = snap.shopSelectedSlot;
    
      let slotsHtml = '';
      for (let i = 0; i < 6; i++) {
        const item = slots[i];
        const isSel = selected === i;
        const isBeastSlot = i === 3 || i === 4;
        const isAccessorySlot = i === 5;
        let slotCls = '';
        if (isBeastSlot) slotCls += ' adv-shop-slot-beast';
        if (isAccessorySlot) slotCls += ' adv-shop-slot-accessory';
        const tag = isBeastSlot ? '兽元' : (isAccessorySlot ? '配饰' : '道具');
        const bodyStart = '<div class="adv-shop-slot' + (item ? ' filled' : ' empty') + slotCls + (isSel ? ' selected' : '') + '" data-shop-slot="' + i + '">' +
          '<button type="button" class="adv-shop-slot-body" title="' + (item && item.description ? String(item.description).replace(/"/g, '&quot;') : '') + '">';
        if (item) {
          const icon = item.icon ? '<img class="adv-shop-slot-icon" src="' + item.icon + '" alt="">' : '';
          slotsHtml += bodyStart +
            '<div class="adv-offer-heading">' + icon + '<div>' +
            '<div class="adv-shop-slot-tag">' + tag + '</div>' +
            '<div class="adv-shop-slot-name">' + item.displayName + '</div></div></div>' +
            '<div class="adv-shop-slot-desc">' + (item.description || '') + '</div>' +
            '</button>' + this._shopSlotActions(i, snap, slots) + '</div>';
        } else {
          slotsHtml += bodyStart +
            '<div class="adv-shop-slot-tag">' + tag + '</div>' +
            '<div class="adv-shop-slot-empty-label">已售罄</div>' +
            (isBeastSlot ? '' : '<div class="adv-shop-slot-hint">刷新可补货</div>') +
            '</button>' + this._shopSlotActions(i, snap, slots) + '</div>';
        }
      }
    
      const canBuy = selected != null && slots[selected];
    
      page.innerHTML =
        this._shopkeeperHeader('商店', 'shopkeeper.webp', { id: 'adv-leave-shop', label: '离开商店' }) +
        '<div class="adv-shop-slots">' + slotsHtml + '</div>' +
        this._mobileOfferDescription(canBuy ? slots[selected] : null) +
        '<div class="adv-shop-page-hint">兽元不可刷新。战利白卡可从怪物掉落或铁匠铺获得。</div>';
      this._mountTrophyCards(page);
      return page;
    }
    
    _goldPriceHtml(amount) {
      const n = Math.max(0, Number(amount) || 0);
      return '<span class="adv-gold-price-token" title="金币">' +
        '<img class="adv-gold-price-icon" src="' + AC.GOLD_ICON + '" alt="金币">' +
        '<span class="adv-gold-price-count">' + n + '</span>' +
        '</span>';
    }

    _shopSlotActions(index, snap, slots) {
      const gold = snap.currency.gold;
      const isBeastSlot = index === 3 || index === 4;
      const item = slots[index];
      const price = item ? (item.price || 0) : 0;
      const canBuy = !!item && gold >= price;
      const buyInner = item ? ('购买' + this._goldPriceHtml(price)) : '购买';
      let html = '<div class="adv-slot-actions">' +
        '<button type="button" class="adv-btn adv-slot-buy" data-shop-buy="' + index + '"' + (canBuy ? '' : ' disabled') + '>' + buyInner + '</button>';
      if (item && canSteal(this.eng, index)) html += '<button class="adv-btn" data-steal="' + index + '">顺走</button>';
      if (!isBeastSlot) {
        html += this._offerRefreshButton('data-shop-refresh', index, gold);
      }
      return html + '</div>';
    }

    _offerRefreshButton(attr, index, gold) {
      const type = attr === 'data-shop-refresh' ? 'shop' : attr.includes('trophy') ? 'trophy' : 'forge';
      const coupon = this.eng?.s?.consumables?.includes('RefreshCoupon')
        ? '<button class="adv-btn" data-coupon="' + type + '" data-slot="' + index + '">用券</button>' : '';
      const label = '刷新此商品，消耗' + REFRESH_COST + '金币';
      return coupon + '<button type="button" class="adv-btn adv-slot-refresh" ' + attr + '="' + index +
        '" title="' + label + '" aria-label="' + label + '"' + (gold >= REFRESH_COST ? '' : ' disabled') + '>刷新</button>';
    }

    _blacksmithSlotActions(index, snap, slots, isTrophy) {
      const gold = snap.currency.gold;
      const item = isTrophy ? ((snap.roomInfo && snap.roomInfo.blacksmithTrophies) || [])[index] : slots[index];
      const canPay = isTrophy
        ? (snap.blacksmithCanPay && (Array.isArray(snap.blacksmithCanPay.trophies)
          ? snap.blacksmithCanPay.trophies[index] : index === 0 && snap.blacksmithCanPay.trophy))
        : !!(snap.blacksmithCanPay && snap.blacksmithCanPay.slots[index]);
      const tradeLabel = isTrophy ? '锻造' : '兑换';
      const tradeAttr = isTrophy ? 'data-blacksmith-trophy-trade' : 'data-blacksmith-trade';
      const refreshAttr = isTrophy ? 'data-blacksmith-trophy-refresh' : 'data-blacksmith-refresh';
      const canTrade = !!item && canPay;
      return '<div class="adv-slot-actions">' +
        '<button type="button" class="adv-btn adv-slot-trade" ' + tradeAttr + '="' + index + '"' + (canTrade ? '' : ' disabled') + '>' + tradeLabel + '</button>' +
        this._offerRefreshButton(refreshAttr, index, gold) +
        '</div>';
    }

    _beastCostIconsHtml(beastCost) {
      if (!Array.isArray(beastCost) || !beastCost.length) return '';
      const counts = Object.create(null);
      for (const k of beastCost) counts[k] = (counts[k] || 0) + 1;
      return Object.keys(counts).map(k => {
        const n = counts[k];
        const label = AC.BEAST_LABEL[k] || k;
        const countHtml = n > 1 ? '<span class="adv-trade-cost-count">×' + n + '</span>' : '';
        return '<span class="adv-trade-cost-token" title="' + label + (n > 1 ? ' ×' + n : '') + '">' +
          '<img class="adv-trade-cost-icon" src="' + (AC.BEAST_ICON[k] || '') + '" alt="' + label + '">' +
          countHtml + '</span>';
      }).join('');
    }
    
    _buildBlacksmithPage(snap) {
      const page = document.createElement('div');
      page.className = 'adv-shop-page adv-blacksmith-page';
      const slots = (snap.roomInfo && snap.roomInfo.blacksmithSlots) || [null, null, null];
      const selected = snap.blacksmithSelectedSlot;
    
      const trophies = (snap.roomInfo && snap.roomInfo.blacksmithTrophies) || [snap.roomInfo && snap.roomInfo.blacksmithTrophy, null, null];
      const trophyIndex = this._blacksmithTrophySlotIndex(selected);
      const offer = (item, index, isTrophy) => {
        const isSel = isTrophy ? trophyIndex === index : selected === index;
        const attr = isTrophy ? 'data-blacksmith-trophy' : 'data-blacksmith-slot';
        const classes = 'adv-shop-slot adv-blacksmith-slot ' + (isTrophy ? 'adv-shop-slot-trophy' : 'adv-shop-slot-accessory') +
          (item ? ' filled' : ' empty') + (isSel ? ' selected' : '');
        const art = item && (isTrophy ? this._trophyCardMarkup(item.name, 54, 78) :
          item.icon ? '<img class="adv-shop-slot-icon" src="' + item.icon + '" alt="">' : '');
        const body = '<button type="button" class="adv-shop-slot-body" title="' + (item && item.description ? String(item.description).replace(/"/g, '&quot;') : '') + '">' +
          '<div class="adv-offer-heading"><div class="adv-blacksmith-art">' + (art || '') + '</div><div>' +
          '<div class="adv-shop-slot-name">' + (item ? item.displayName : '已售罄') + '</div>' +
          (item ? '<div class="adv-shop-slot-trade">' + this._beastCostIconsHtml(item.beastCost) + '</div>' : '') +
          '</div></div><div class="adv-shop-slot-desc">' + (item ? item.description || '' : '刷新可补货') + '</div>' +
          '</button>';
        return '<div class="' + classes + '" ' + attr + '="' + index + '">' + body +
          this._blacksmithSlotActions(index, snap, slots, isTrophy) + '</div>';
      };
      const slotsHtml = Array.from({length:3}, (_, i) => offer(slots[i], i, false)).join('');
      const trophyHtml = Array.from({length:3}, (_, i) => offer(trophies[i], i, true)).join('');
      const accessories = snap.accessories || [];
      let recycleHtml = '<div class="adv-recycle-section"><div class="adv-recycle-title">配饰回收 · 每件10金币</div>';
      if (accessories.length) {
        recycleHtml += '<div class="adv-recycle-list">';
        const seen = {};
        for (let i = 0; i < accessories.length; i++) {
          const acc = accessories[i];
          if (seen[acc.name] !== undefined) continue;
          seen[acc.name] = i;
          let count = 0;
          for (let j = 0; j < accessories.length; j++) if (accessories[j].name === acc.name) count++;
          recycleHtml += '<button type="button" class="adv-recycle-slot" data-recycle-index="' + i + '" title="' + (acc.description || '') + '">' +
            (acc.icon ? '<img class="adv-shop-slot-icon" src="' + acc.icon + '" alt="">' : '') +
            '<div class="adv-shop-slot-name">' + acc.displayName + (count > 1 ? ' ×' + count : '') + '</div>' +
            '</button>';
        }
        recycleHtml += '</div>';
      } else {
        recycleHtml += '<div class="adv-recycle-empty">无可回收配饰</div>';
      }
      recycleHtml += '</div>';
    
      const isTrophySelected = trophyIndex >= 0;

      page.innerHTML =
        this._shopkeeperHeader('铁匠铺', 'blacksmith.webp', { id: 'adv-leave-blacksmith', label: '离开铁匠铺' }) +
        '<section class="adv-blacksmith-stall"><div class="adv-blacksmith-stall-title">配饰兑换</div><div class="adv-shop-slots adv-blacksmith-slots">' + slotsHtml + '</div></section>' +
        '<section class="adv-blacksmith-stall adv-blacksmith-trophy-stall"><div class="adv-blacksmith-stall-title">白卡锻造</div><div class="adv-shop-slots adv-blacksmith-slots">' + trophyHtml + '</div></section>' +
        this._mobileOfferDescription(isTrophySelected ? trophies[trophyIndex] : slots[selected]) +
        recycleHtml;
      this._mountTrophyCards(page);
      return page;
    }
    
    _shopkeeperHeader(title, icon, leave) {
      const subtitle = '<div class="adv-refresh-cost">每次刷新' + this._goldPriceHtml(REFRESH_COST) + '</div>';
      const header =
        '<div class="adv-shopkeeper-header">' +
        '<img class="adv-shopkeeper-portrait" src="../icons/npc_icons/' + icon + '" alt="' + title + '" width="64" height="64">' +
        '<div class="adv-shopkeeper-heading"><div class="adv-shop-page-title">' + title + '</div>' +
        subtitle + '</div></div>';
      if (!leave || !leave.id) return header;
      return '<div class="adv-shop-page-top">' + header +
        '<button type="button" class="adv-btn adv-shop-page-leave" id="' + leave.id + '">' + leave.label + '</button>' +
        '</div>';
    }

    _mobileOfferDescription(item) {
      const text = document.createElement('div');
      text.className = 'adv-mobile-offer-description';
      text.setAttribute('role', 'status');
      text.textContent = item ? item.displayName + '：' + (item.description || '无额外效果') : '选择商品，查看说明与交易费用';
      return text.outerHTML;
    }

    _buildActions(snap) {
      const Phase = window.AdventurePhase;
      const T = window.RoomType;
      let btns = '';
    
      if (snap.phase === Phase.MAP) {
        const ri = snap.roomInfo;
        const needItemDoor = ri && ri.type === T.ITEM && !ri.doorUnlocked;
        const itemClaimed = ri && ri.type === T.ITEM && ri.rewardClaimed && !ri.stashedLoot;
        const needBlacksmithDoor = ri && ri.type === T.BLACKSMITH && !ri.doorUnlocked && (ri.entryGold || 0) > 0;
        const hasMerchant = ri && ri.stashedLoot && ri.stashedLoot.kind === 'merchant' && !ri.stashedLoot.sold;
        if (itemClaimed) {
          btns += '<button class="adv-btn" id="adv-enter" disabled>本层奖励已领</button>';
        } else {
          btns += '<button class="adv-btn adv-btn-primary" id="adv-enter">' +
            (hasMerchant ? '与商人交易' : needItemDoor ? '开启房门' : needBlacksmithDoor ? ('支付' + ri.entryGold + '金币进入') : '进入房间') + '</button>';
        }
        if (needItemDoor) {
          btns += '<div class="adv-door-hint">开门需要' + AC.REWARD_DOOR_LABEL + '</div>';
        } else if (needBlacksmithDoor) {
          btns += '<div class="adv-door-hint">进入需 ' + ri.entryGold + ' 金币（第' + ['一', '二', '三', '四'][(snap.stage || 1) - 1] + '层）</div>';
        }
      } else if (snap.phase === Phase.REWARD) {
        const ri = snap.roomInfo;
        if (ri && ri.stashedLoot && ri.stashedLoot.kind === 'merchant') {
          btns += '<div class="adv-action-hint">请在流浪商人处交易</div>';
        } else if (snap.pendingRoomReward) {
          btns += '<div class="adv-action-hint">请在奖励页操作</div>';
        } else if (ri && ri.stashedLoot && ri.type !== T.BOSS) {
          btns += '<button class="adv-btn adv-btn-primary" id="adv-reward">领取保留奖励</button>';
          btns += '<button class="adv-btn" id="adv-skip-reward">稍后再领</button>';
        }
      } else if (snap.phase === Phase.SHOP) {
        btns += '<div class="adv-action-hint">请在商店页操作</div>';
      } else if (snap.phase === Phase.BLACKSMITH) {
        btns += '<div class="adv-action-hint">请在铁匠铺页操作</div>';
      } else if (snap.phase === Phase.SACRIFICE) {
        btns += '<div class="adv-action-hint">请在献祭祭坛操作</div>';
      } else if (snap.phase === Phase.GLITCH) {
        btns += '<div class="adv-action-hint">请在故障事件页操作</div>';
      } else if (snap.phase === Phase.CLEAR) {
        btns += '<div class="adv-clear-hint">' + (snap.stage >= 4 ? '冒险胜利！' : '本层通关！') + '</div>';
        if (snap.stage < 4) btns += '<button class="adv-btn adv-btn-primary" id="adv-next-stage">进入下一层</button>';
      } else if (snap.phase === Phase.GAME_OVER) {
        btns += '<div class="adv-gameover-hint">冒险失败</div>';
      }
    
      return btns;
    }
    
    _buildLog(logEntries = []) {
      const box = document.createElement('div');
      box.className = 'adventure-log';
      box.id = 'adventure-log-box';
      if (!this.logVisible) box.style.display = 'none';
      box.innerHTML = '<div class="adv-log-title">日志</div><div class="adv-log-list" id="adv-log-list"></div>';
      const list = box.querySelector('#adv-log-list');
      (logEntries || []).slice(-12).forEach(entry => {
        const line = document.createElement('div');
        line.className = 'adv-log-line';
        line.textContent = entry.msg;
        list.appendChild(line);
      });
      list.scrollTop = list.scrollHeight;
      return box;
    }
    _buildBeastDiscardPage(snap) {
      const page = document.createElement('div');
      page.className = 'adv-reward-page';
      const AC = window.AdventureCurrency;
      const t = snap.currency.tokens;
      const types = (AC.ALL_BEAST_TYPES || []).filter(k => t[k] > 0);
      let html = '<div class="adv-reward-page-title">兽元超过上限</div>';
      html += '<div class="adv-settle-section-title">请舍弃 ' + snap.pendingDiscard + ' 个兽元</div>';
      html += '<div class="adv-beast-offered">';
      types.forEach(k => {
        html += '<button class="adv-beast-pick adv-beast-' + k + '" data-beast-discard="' + k + '" title="' + AC.BEAST_LABEL[k] + '">' +
          '<img src="' + AC.BEAST_ICON[k] + '" class="adv-beast-pick-icon" alt="' + AC.BEAST_LABEL[k] + '">' +
          '<span class="adv-beast-pick-count">×' + t[k] + '</span></button>';
      });
      html += '</div>';
      page.innerHTML = html;
      return page;
    }
  }

  if (!global.AdventureUI) throw new Error('adventure_ui_panels.js requires AdventureUI');
  Object.getOwnPropertyNames(AdventureUIPanelViewMethods.prototype)
    .filter(name => name !== 'constructor')
    .forEach(name => Object.defineProperty(global.AdventureUI.prototype, name,
      Object.getOwnPropertyDescriptor(AdventureUIPanelViewMethods.prototype, name)));
})(window);
