/**
 * Adventure battle controller
 *
 * Owns the browser lifecycle around AdventureBattleEngine: session recovery,
 * persistence, UI mounting and settlement hand-off.  It deliberately contains
 * no combat rules; all card, turn and damage decisions live in the canonical
 * AdventureBattleEngine.
 */
(function () {
  let gameUI = null;
  let battleEngine = null;
  let onComplete = null;
  let prevDisplay = null;
  let completing = false;
  // Explicit menu exit abandons the run.  Keep this separate from normal
  // navigation so pagehide/instrumented callbacks cannot save it again.
  let abandonRequested = false;
  const normalBattleApi = window.furryBattle;
  const GAME_HOME_URL = '../index.html';
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const schedule = (fn, ms) => {
    const runtime = window.FurryGame && window.FurryGame.CombatRuntime;
    return runtime ? runtime.schedule(null, fn, ms) : setTimeout(fn, ms);
  };

  function saveCombatSession(engine) {
    if (abandonRequested || completing || !engine || engine !== battleEngine) return false;
    const player = engine && engine.s && engine.s.player;
    if (engine && !engine.testMode && engine.s && engine.s.phase === 'GAME_OVER' &&
        player && (player.alive === false || Number(player.hp) <= 0)) {
      invalidateAdventureProgress();
      return false;
    }
    const session = window.AdventureBattleSession;
    const saved = session && typeof session.save === 'function' ? session.save(engine) : false;
    // Combat item/gold/HP changes live on the adventure engine. Persist them
    // with the fight snapshot so a refresh cannot restore spent consumables.
    if (engine && engine._adventureEngine) {
      if (typeof engine._syncMagazineReserveToAdventure === 'function') engine._syncMagazineReserveToAdventure();
      saveAdventureProgress(engine._adventureEngine);
    }
    return saved;
  }

  // Combat sessions persist in localStorage with the adventure save's
  // activeCombat lock so a page refresh cannot rewind a cleared fight back
  // to a free rematch on the same room.
  function saveAdventureProgress(engine) {
    if (abandonRequested || !engine || engine.testMode || !engine.s) return false;
    if (engine.s.phase === 'ADVENTURE_GAME_OVER') {
      invalidateAdventureProgress();
      return false;
    }
    const save = window.AdventureSave;
    if (!save || typeof save.save !== 'function') return false;
    if (typeof save.isSafePhase === 'function' && !save.isSafePhase(engine.s.phase)) return false;
    return save.save(engine);
  }

  function loadCombatSession() {
    const session = window.AdventureBattleSession;
    return session && typeof session.load === 'function' ? session.load() : null;
  }

  function clearCombatSession() {
    const session = window.AdventureBattleSession;
    if (session && typeof session.clear === 'function') session.clear();
  }

  function invalidateAdventureProgress() {
    abandonRequested = true;
    clearCombatSession();
    try {
      if (window.AdventureSave && typeof window.AdventureSave.clear === 'function') {
        window.AdventureSave.clear();
      }
    } catch (_) { /* ignore storage errors while leaving */ }
  }

  function abandonAdventure() {
    disposeBattlePresentation();
    invalidateAdventureProgress();
    battleEngine = null;
    completing = false;
  }

  function instrumentBattlePersistence(engine) {
    if (!engine || typeof engine.later !== 'function') return;
    const originalLater = engine.later;
    engine.later = function (fn, ms) {
      return originalLater.call(this, () => {
        if (this !== battleEngine) return;
        try { return fn(); }
        finally { saveCombatSession(this); }
      }, ms);
    };
  }

  function goToGameHome() {
    window.location.href = GAME_HOME_URL;
  }

  function localApi(engine) {
    return {
      dispatch(method, params) {
        if (engine !== battleEngine) return null;
        try {
          const result = engine.dispatch(method, params || {});
          saveCombatSession(engine);
          return result;
        } catch (error) {
          saveCombatSession(engine);
          throw error;
        }
      },
      getState() { return engine === battleEngine ? engine.state() : null; },
      acknowledgeEvents(throughId) { return this.dispatch('clearEvents', { throughId }); },
      confirmTrophyPresentation(ids) {
        if (engine !== battleEngine || abandonRequested || completing) return;
        const confirmed = engine._confirmedTrophyEvents ||= new Set();
        for (const evt of engine.events) {
          if (ids.includes(evt.id) && (evt.type === 'trophyDrop' ||
              evt.type === 'diceRoll' && evt.purpose === 'trophyDrop' && !evt.awaitControl)) {
            confirmed.add(evt.id);
          }
        }
        saveCombatSession(engine);
      }
    };
  }

  function restoreNormalBattleApi() {
    if (normalBattleApi) window.furryBattle = normalBattleApi;
    if (window.Bridge) Bridge._mode = 'local';
  }

  function setAdventureMapMenuVisible(visible) {
    const bar = document.getElementById('adv-menu-bar');
    if (bar) {
      bar.hidden = !visible;
      bar.style.display = '';
    }
    const home = document.getElementById('adv-home-btn');
    if (home && visible) home.hidden = true;
    if (!visible && window.GameSideMenu) window.GameSideMenu.close(document.getElementById('game-menu-overlay'));
  }

  function disposeBattlePresentation() {
    // 旧动作可能还停在 await；标记失效，防止恢复后重绘新房间或确认新引擎的事件。
    if (gameUI) {
      gameUI._disposed = true;
      if (gameUI._pollInterval) clearInterval(gameUI._pollInterval);
      gameUI._pollInterval = null;
    }
    if (battleEngine) {
      const runtime = window.FurryGame && window.FurryGame.CombatRuntime;
      if (runtime) runtime.cancel(battleEngine, 'engine');
      clearTimeout(battleEngine.timer);
      battleEngine.timer = null;
      battleEngine._deferredLootTimer = null;
    }
  }

  function leaveBattleToMap(finalState, persistentState, playerWon) {
    disposeBattlePresentation();
    if (gameUI) {
      if (typeof gameUI._clearTrophySettlement === 'function') gameUI._clearTrophySettlement();
      if (typeof gameUI._hideTooltip === 'function') gameUI._hideTooltip();
      if (gameUI.gameScreen) gameUI.gameScreen.classList.remove('active');
      gameUI._is1v2 = false;
    } else {
      const tip = document.getElementById('card-tooltip');
      if (tip) tip.remove();
    }
    const gc = document.getElementById('game-container');
    if (gc) gc.style.display = 'none';
    setAdventureMapMenuVisible(true);
    restoreNormalBattleApi();

    const callback = onComplete;
    onComplete = null;
    clearCombatSession();
    battleEngine = null;
    completing = false;

    if (!playerWon) {
      goToGameHome();
      return;
    }

    const adventureContainer = document.getElementById('adventure-container');
    if (adventureContainer && prevDisplay !== null) adventureContainer.style.display = prevDisplay;
    if (callback) callback('win', finalState, persistentState, { settled: true });
  }

  function leaveBattleRewind(finalState, persistentState, leaveOptions) {
    disposeBattlePresentation();
    if (gameUI) {
      if (typeof gameUI._hideTooltip === 'function') gameUI._hideTooltip();
      if (gameUI.gameScreen) gameUI.gameScreen.classList.remove('active');
      gameUI._is1v2 = false;
      if (gameUI._pollInterval) {
        clearInterval(gameUI._pollInterval);
        gameUI._pollInterval = null;
      }
    } else {
      const tip = document.getElementById('card-tooltip');
      if (tip) tip.remove();
    }
    document.querySelectorAll('.dialog-overlay').forEach(node => node.remove());
    const gc = document.getElementById('game-container');
    if (gc) gc.style.display = 'none';
    setAdventureMapMenuVisible(true);
    restoreNormalBattleApi();

    const adventureContainer = document.getElementById('adventure-container');
    if (adventureContainer && prevDisplay !== null) adventureContainer.style.display = prevDisplay;

    const callback = onComplete;
    onComplete = null;
    clearCombatSession();
    battleEngine = null;
    completing = false;
    if (callback) {
      callback('rewind', finalState, persistentState, Object.assign(
        { settled: true, rewind: true },
        leaveOptions && leaveOptions.test ? { test: true } : {}
      ));
    }
  }

  function abortCombatRewind() {
    if (!battleEngine || completing) return false;
    completing = true;
    const finalState = typeof battleEngine.state === 'function' ? battleEngine.state() : null;
    const persistentState = battleEngine.finishAdventureBattle();
    const advEng = battleEngine._adventureEngine;
    if (battleEngine.testMode) {
      // 测试模式：直接结束测试并回到结果页，不走房间回溯。
      leaveBattleRewind(finalState, persistentState, { test: true });
      return true;
    }
    if (advEng && typeof advEng.rewindCurrentRoomCombat === 'function') {
      advEng.rewindCurrentRoomCombat(persistentState);
      saveAdventureProgress(advEng);
    }
    leaveBattleRewind(finalState, persistentState);
    return true;
  }

  function leaveTestBattle(finalState, persistentState, playerWon) {
    disposeBattlePresentation();
    if (gameUI) {
      if (typeof gameUI._clearTrophySettlement === 'function') gameUI._clearTrophySettlement();
      if (typeof gameUI._hideTooltip === 'function') gameUI._hideTooltip();
      if (gameUI.gameScreen) gameUI.gameScreen.classList.remove('active');
      gameUI._is1v2 = false;
    } else {
      const tip = document.getElementById('card-tooltip');
      if (tip) tip.remove();
    }
    const gc = document.getElementById('game-container');
    if (gc) gc.style.display = 'none';
    setAdventureMapMenuVisible(true);
    restoreNormalBattleApi();
    const adventureContainer = document.getElementById('adventure-container');
    if (adventureContainer && prevDisplay !== null) adventureContainer.style.display = prevDisplay;
    const callback = onComplete;
    onComplete = null;
    clearCombatSession();
    battleEngine = null;
    completing = false;
    if (callback) callback(playerWon ? 'win' : 'lose', finalState, persistentState, { test: true, settled: true });
  }

  function itemLabel(name) {
    const def = window.AdventureRegistry && window.AdventureRegistry.getItem(name);
    if (!def) return name;
    if (def.icon) {
      return '<span class="adv-settle-item">' +
        '<img src="' + def.icon + '" class="adv-settle-icon" alt="">' +
        def.displayName + '</span>';
    }
    return def.displayName;
  }

  function showAccessoryFullDialog(message) {
    if (document.getElementById('adv-accessory-full-dialog')) return;
    const overlay = document.createElement('div');
    overlay.id = 'adv-accessory-full-dialog';
    overlay.className = 'dialog-overlay';
    overlay.innerHTML = '<div class="dialog-box" style="max-width:360px">' +
      '<div class="dialog-title">无法拾取</div>' +
      '<div class="dialog-body" style="color:rgba(255,255,255,0.85);font-size:0.85rem;margin-bottom:12px">' + (message || '配饰已达上限') + '</div>' +
      '<div class="dialog-buttons" style="display:flex;gap:8px;justify-content:flex-end">' +
      '<button class="adv-btn adv-btn-primary" id="adv-af-ok">确定</button>' +
      '</div></div>';
    document.body.appendChild(overlay);
    const close = () => overlay.remove();
    overlay.querySelector('#adv-af-ok').addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  }

  function bindSettleEvents(overlay, eng, leave) {
    overlay._settlementContext = { eng, leave };
    if (overlay._settlementBound) return;
    overlay._settlementBound = true;
    overlay.addEventListener('click', async event => {
      const button = event.target.closest && event.target.closest('button');
      if (!button || !overlay.contains(button) || button.disabled) return;
      const { eng, leave } = overlay._settlementContext;
      const refresh = () => {
        saveAdventureProgress(eng);
        if (eng.s.phase === window.AdventurePhase.MAP) leave();
        else renderSettlement(overlay, eng, leave);
      };
      if (button.hasAttribute('data-beast-slot')) {
        eng.toggleBeastSlot(Number(button.getAttribute('data-beast-slot')));
        saveAdventureProgress(eng);
        renderSettlement(overlay, eng, leave);
      } else if (button.hasAttribute('data-beast-discard')) {
        eng.discardBeastToken(button.getAttribute('data-beast-discard'));
        refresh();
      } else if (button.hasAttribute('data-trophy-discard')) {
        const name = button.closest('.adv-trophy-pack-row').querySelector('.adv-trophy-name').textContent;
        const result = eng.discardTrophyWhiteCard(Number(button.getAttribute('data-trophy-discard')));
        if (result.ok) refresh();
        const notice = overlay.querySelector('.adv-trophy-discard-notice');
        if (notice) notice.textContent = result.ok ? '已丢弃「' + name + '」' : result.message || '无法丢弃这张卡';
      } else if (button.hasAttribute('data-item-discard')) {
        eng.discardConsumable(Number(button.getAttribute('data-item-discard')));
        refresh();
      } else if (button.id === 'adv-settle-merchant-buy') {
        const buy = typeof eng.buyMerchantAccessory === 'function' ? eng.buyMerchantAccessory() : { ok: false, message: '流浪商人暂不可用' };
        if (buy?.ok) window.FurryGame?.Sound?.play('coin');
        if (!buy || !buy.ok) {
          saveAdventureProgress(eng);
          const reasonText = { gold: '金币不足', sold: '商品已售出' };
          renderSettlement(overlay, eng, leave, (buy && (buy.message || reasonText[buy.reason])) || '无法购买：配饰互斥或已达上限');
          return;
        }
        refresh();
      } else if (button.id === 'adv-settle-claim') {
        if (!eng.claimCombatReward()) {
          if (eng._lastRewardError && eng._lastRewardError.reason === 'accessoryFull') {
            saveAdventureProgress(eng);
            renderSettlement(overlay, eng, leave, eng._lastRewardError.message);
          }
          return;
        }
        refresh();
      } else if (button.id === 'adv-settle-defer') {
        if (eng.deferCombatReward()) refresh();
      } else if (button.id === 'adv-settle-next') {
        const current = eng.snapshot();
        if (current.stage >= 4) {
          if (!eng.awakenFinalEnemy()) return;
          clearCombatSession();
          saveAdventureProgress(eng);
          leave();
          return;
        }
        const pending = current.pendingCombatReward;
        if (pending && pending.stage === 'basic' && !pending.applied && pending.roomType === 'boss') {
          if (!eng.deferCombatReward()) return;
        }
        // 进入下一层：与 AdventureUI._advanceStage 一致，enterNextStage 后选下一层地图并
        // continueTo 推进 stage，否则 phase 停留在 CLEAR，leave 后仍渲染当前层地图
        eng.enterNextStage();
        const nextStage = (eng.s.stage || 1) + 1;
        if (nextStage <= 4 && window.AdventureUI && typeof window.AdventureUI.selectStageMap === 'function' && window.AdventureMap) {
          try {
            const chosen = window.AdventureUI.selectStageMap(nextStage, eng.s.usedScenes || [eng.s.scene]);
            const map = (window.AdventureMapData && window.AdventureMapData[chosen.mapName])
              ? window.AdventureMap.fromCsvText(window.AdventureMapData[chosen.mapName])
              : await window.AdventureMap.fromCsvUrl(chosen.mapUrl);
            eng.continueTo(map, { stage: chosen.stage, scene: chosen.scene, mapName: chosen.mapName });
          } catch (e) { /* 地图加载失败时保留 CLEAR 状态 */ }
        }
        saveAdventureProgress(eng);
        leave();
      } else if (button.id === 'adv-settle-map') {
        const current = eng.snapshot(), pending = current.pendingCombatReward;
        if (current.phase === window.AdventurePhase.COMBAT_SETTLE && pending &&
            pending.stage === 'basic' && !pending.applied && pending.roomType === 'boss') {
          if (!eng.deferCombatReward()) return;
        }
        eng.returnToMap();
        saveAdventureProgress(eng);
        leave();
      } else if (button.id === 'adv-settle-victory-home') {
        abandonAdventure();
        goToGameHome();
      } else if (button.id === 'adv-settle-return') {
        abandonAdventure();
        goToGameHome();
      }
    });
  }

  function beastAutoRewardHtml(beast, AC) {
    if (!beast || !beast.offered) return '';
    const rows = [];
    for (const key in beast.offered) {
      if (!beast.offered[key]) continue;
      const label = AC.BEAST_LABEL[key] || key;
      const icon = AC.BEAST_ICON[key]
        ? '<img src="' + AC.BEAST_ICON[key] + '" class="adv-settle-icon" alt="' + label + '">'
        : '';
      rows.push('<div class="adv-settle-row">' + icon + label + ' ×' + beast.offered[key] + '</div>');
    }
    return rows.join('');
  }

  function merchantPrice(basic, def) {
    if (basic && Number.isFinite(Number(basic.price))) return Number(basic.price);
    return (def && def.price) || 15;
  }

  function basicRewardHtml(pending, AC) {
    const basic = pending && pending.basic;
    if (!basic) return '<div class="adv-settle-row">基础奖励：无</div>';
    if (basic.kind === 'none') {
      return '<div class="adv-settle-row">基础奖励：无奖励</div>';
    }
    if (basic.kind === 'gold') {
      const goldIcon = AC && AC.GOLD_ICON ? '<img src="' + AC.GOLD_ICON + '" class="adv-settle-icon" alt="金币">' : '';
      return '<div class="adv-settle-row">' + goldIcon + '金币 ×' + basic.gold + '</div>';
    }
    if (basic.kind === 'items') {
      const list = Array.isArray(basic.items) ? basic.items : [];
      if (!list.length) return '<div class="adv-settle-row">道具：无</div>';
      return list.map(n => '<div class="adv-settle-row">道具：' + itemLabel(n) + '</div>').join('');
    }
    if (basic.kind === 'item') {
      return '<div class="adv-settle-row">道具：' + itemLabel(basic.item) + '</div>';
    }
    if (basic.kind === 'accessory') {
      const name = basic.accessory || basic.item;
      const def = window.AdventureRegistry && window.AdventureRegistry.getItem(name);
      const icon = def && def.icon ? '<img src="' + def.icon + '" class="adv-settle-icon" alt="">' : '';
      return '<div class="adv-settle-row">' + icon + '配饰：' + (def ? def.displayName : name) + '</div>';
    }
    if (basic.kind === 'merchant') {
      const name = basic.accessory || basic.item;
      const def = window.AdventureRegistry && window.AdventureRegistry.getItem(name);
      if (!def) return '<div class="adv-settle-row">流浪商人：已离开</div>';
      const price = merchantPrice(basic, def);
      const icon = def.icon ? '<img src="' + def.icon + '" class="adv-settle-icon" alt="">' : '';
      const sold = basic.sold ? '<span class="adv-merchant-sold">已购买</span>' : '<span class="adv-merchant-price">' + price + ' 金币</span>';
      return '<div class="adv-settle-row adv-merchant-intro"><img src="../icons/adventure_ui_icons/wandering_merchant.webp" class="adv-merchant-portrait" alt="流浪商人" width="64" height="64">流浪商人路过，出售 1 件配饰：</div>' +
        '<div class="adv-settle-row adv-merchant-offer" title="' + String(def.description || '').replace(/"/g, '&quot;') + '">' + icon +
        '<span class="adv-merchant-name">' + def.displayName + '</span>' + sold + '</div>' +
        (def.description ? '<div class="adv-settle-row adv-merchant-desc">' + def.description + '</div>' : '') +
        (!basic.sold ? '<div class="adv-settle-row adv-merchant-desc">未购买的商品会留在本房间，可稍后返回交易。</div>' : '');
    }
    if (basic.kind === 'beast') {
      const label = AC.BEAST_LABEL[basic.beastType] || basic.beastType;
      const icon = AC.BEAST_ICON[basic.beastType]
        ? '<img src="' + AC.BEAST_ICON[basic.beastType] + '" class="adv-settle-icon" alt="' + label + '">'
        : '';
      return '<div class="adv-settle-row">' + icon + '兽元：' + label + ' ×1</div>';
    }
    return '<div class="adv-settle-row">基础奖励：无</div>';
  }

  function bonusRewardHtml(pending, AC) {
    const bonus = pending && pending.bonus;
    if (!bonus) return '<div class="adv-settle-row">无奖励</div>';
    if (bonus.kind === 'gold') {
      const goldIcon = AC && AC.GOLD_ICON ? '<img src="' + AC.GOLD_ICON + '" class="adv-settle-icon" alt="金币">' : '';
      return '<div class="adv-settle-row">' + goldIcon + '金币 ×' + bonus.gold + '</div>';
    }
    if (bonus.kind === 'items' || bonus.kind === 'item') {
      const list = bonus.items || (bonus.item ? [bonus.item] : []);
      if (!list.length) return '<div class="adv-settle-row">道具：无</div>';
      return list.map(n => '<div class="adv-settle-row">道具：' + itemLabel(n) + '</div>').join('');
    }
    if (bonus.kind === 'accessory') {
      const name = bonus.accessory || bonus.item;
      const def = window.AdventureRegistry && window.AdventureRegistry.getItem(name);
      const icon = def && def.icon ? '<img src="' + def.icon + '" class="adv-settle-icon" alt="">' : '';
      return '<div class="adv-settle-row">' + icon + '配饰：' + (def ? def.displayName : name) + '</div>';
    }
    return '<div class="adv-settle-row">无奖励</div>';
  }

  function trophyCardPlaceholder(name, black, width, height) {
    return '<span class="adv-scene-trophy-card" data-trophy-card="' + name + '" data-trophy-black="' + (black ? '1' : '0') + '"' +
      ' data-trophy-card-width="' + width + '" data-trophy-card-height="' + height + '"></span>';
  }

  function mountSettleTrophyCards(root) {
    if (!root || !window.renderCard || !window.AdventureDeck) return;
    root.querySelectorAll('.adv-settle-sidebar [data-trophy-card], .adv-trophy-pack-list [data-trophy-card]').forEach(slot => {
      const card = window.AdventureDeck.trophyWhite(slot.getAttribute('data-trophy-card'));
      if (!card) return;
      if (slot.getAttribute('data-trophy-black') === '1') window.AdventureDeck.upgradeTrophy(card);
      const width = Number(slot.getAttribute('data-trophy-card-width')) || 36;
      const height = Number(slot.getAttribute('data-trophy-card-height')) || 52;
      const canvas = window.renderCard(card, width, height, false);
      canvas.classList.add('adv-scene-trophy-card-canvas', 'adv-sidebar-icon');
      canvas.dataset.renderKey = ['trophy', card.trophyName, card.trophyBlack ? 'black' : 'white', width, height, window.CardStyle && window.CardStyle.iconRevision || 0].join(':');
      slot.replaceWith(canvas);
    });
  }

  function sidebarTrophyItemHtml(item) {
    const tip = String(item.description || '').replace(/"/g, '&quot;');
    const label = item.displayName + (item.count > 1 ? ' ×' + item.count : '');
    return '<div class="adv-sidebar-item adv-sidebar-trophy-item" title="' + tip + '">' +
      trophyCardPlaceholder(item.name, !!item.trophyBlack, 36, 52) +
      '<span class="adv-sidebar-item-name">' + label + '</span></div>';
  }

  function buildSidebarHtml(snap) {
    const cards = snap.trophyWhiteCards || [];
    let html = '<div class="adv-settle-sidebar" tabindex="0" role="region" aria-label="当前持有的战利白卡">';
    html += '<div class="adv-sidebar-title">当前持有</div>';
    html += '<div class="adv-sidebar-section">';
    html += '<div class="adv-sidebar-subtitle">战利白卡 (' + cards.length + '/' + (snap.trophyBackpackMax || 15) + ')</div>';
    if (!cards.length) {
      html += '<div class="adv-sidebar-empty">暂无战利白卡</div>';
    } else {
      const grouped = {};
      const order = [];
      cards.forEach(it => {
        if (!it || !it.name) return;
        const key = it.name + (it.trophyBlack ? ':black' : ':white');
        if (!grouped[key]) {
          grouped[key] = { item: it, count: 0 };
          order.push(key);
        }
        grouped[key].count++;
      });
      order.forEach(key => {
        const g = grouped[key];
        html += sidebarTrophyItemHtml(Object.assign({}, g.item, { count: g.count }));
      });
    }
    html += '</div>';
    html += '</div>';
    return html;
  }

  function renderSettlement(overlay, eng, leave, errorMsg) {
    const snap = eng.snapshot();
    const AC = window.AdventureCurrency;
    const Phase = window.AdventurePhase;
    const playerWon = snap.phase !== Phase.GAME_OVER;
    const adventureWon = snap.phase === Phase.CLEAR && snap.stage >= 4;
    const pending = snap.pendingCombatReward;
    const nextLabel = snap.stage >= 4 ? '唤醒堕落 Ryan' : '进入下一层';

    let html = '<div class="game-over-box adv-settle-wrapper dialog-bottom-sheet">';
    html += '<h2>' + (adventureWon ? '冒险胜利!' : playerWon ? '胜利!' : '败北...') + '</h2>';
    html += '<div class="adv-settle-content"><div class="adv-settle-box">';
    if (adventureWon) {
      html += '<div class="winner-text">' + (snap.finalEnemyAwakened ? '堕落 Ryan 已被击败，冒险完成！' : '已通关全部四层，冒险完成！') + '</div>' +
        '<button id="adv-settle-victory-home">返回游戏主页</button>';
    } else if (!playerWon) {
      html += '<div class="winner-text">冒险失败</div>' +
        '<button id="adv-settle-return">返回主页</button>';
    } else {
      html += '<div class="adv-settle-rewards">';

      if (errorMsg) {
        html += '<div class="adv-settle-section-title">无法拾取</div>';
        html += '<div class="adv-settle-row" style="color:#fb7185">' + errorMsg + '</div>';
        html += '</div>';
        html += '<div class="adv-settle-actions">' +
          '<button id="adv-settle-defer" class="adv-settle-secondary">留在房间</button>' +
          '</div>';
      } else if (snap.phase === Phase.COMBAT_SETTLE && pending && pending.stage === 'basic') {
        const isBoss = pending.roomType === 'boss';
        html += '<div class="adv-settle-section-title">' + (isBoss ? 'Boss奖励' : '基础奖励') + '</div>';
        html += basicRewardHtml(pending, AC);
        html += '</div>';
        const merchant = pending.basic && pending.basic.kind === 'merchant' ? pending.basic : null;
        if (merchant && !isBoss) {
          const mdef = window.AdventureRegistry && window.AdventureRegistry.getItem(merchant.accessory || merchant.item);
          const price = merchantPrice(merchant, mdef);
          const gold = snap.currency ? snap.currency.gold : 0;
          const canBuy = !!mdef && !merchant.sold && gold >= price;
          const buyLabel = merchant.sold ? '已购买' : (gold >= price ? '购买（' + price + ' 金币）' : '金币不足（' + gold + '/' + price + '）');
          html += '<div class="adv-settle-actions">' +
            '<button id="adv-settle-merchant-buy"' + (canBuy ? '' : ' disabled') + '>' + buyLabel + '</button>' +
            '<button id="adv-settle-claim" class="adv-settle-secondary">' + (merchant.sold ? '继续' : '不买，继续') + '</button>' +
            '</div>';
        } else
        html += '<div class="adv-settle-actions">' +
          '<button id="adv-settle-claim">领取</button>' +
          (isBoss
            ? '<button id="adv-settle-map" class="adv-settle-secondary">返回地图（奖励留在房间）</button><button id="adv-settle-next" class="adv-settle-secondary">' + nextLabel + '</button>'
            : '<button id="adv-settle-defer" class="adv-settle-secondary">留在房间</button>') +
          '</div>';
      } else if (snap.phase === Phase.COMBAT_SETTLE && pending && pending.stage === 'boss-exit') {
        html += '<div class="adv-settle-section-title">Boss已战胜</div>';
        html += '<div class="adv-settle-row">已按Boss掉落规则独立投掷3次战利品骰，所得白卡已加入手牌。' + (snap.stage >= 4 ? '唤醒堕落 Ryan，完成最后的战斗。' : '选择返回地图，或进入下一层。') + '</div>';
        html += '</div>';
        html += '<div class="adv-settle-actions">' +
          '<button id="adv-settle-map">返回地图</button>' +
          '<button id="adv-settle-next" class="adv-settle-secondary">' + nextLabel + '</button>' +
          '</div>';
      } else if (snap.phase === Phase.COMBAT_SETTLE && pending && pending.stage === 'bonus') {
        html += '<div class="adv-settle-section-title">挑战房奖励</div>';
        html += bonusRewardHtml(pending, AC);
        html += '</div>';
        html += '<div class="adv-settle-actions">' +
          '<button id="adv-settle-claim">领取</button>' +
          '</div>';
      } else if (snap.phase === Phase.BEAST_CHOICE && snap.beastReward) {
        const br = snap.beastReward;
        const selection = br.selection || [];
        const pickCount = br.pickCount || 2;
        const slots = br.slots || [];
        const atPickLimit = selection.length >= pickCount;
        html += '<div class="adv-beast-panel-title">兽元结算（选' + pickCount + '个）</div>';
        html += '<div class="adv-beast-grid">';
        slots.forEach(slot => {
          const isSelected = !!slot.selected;
          const isMaxed = atPickLimit && !isSelected;
          html += '<button class="adv-beast-cell' + (isSelected ? ' selected' : '') + (isMaxed ? ' maxed' : '') + '" data-beast-slot="' + slot.index + '" title="' + AC.BEAST_LABEL[slot.type] + '">' +
            '<img src="' + AC.BEAST_ICON[slot.type] + '" class="adv-beast-cell-icon" alt="' + AC.BEAST_LABEL[slot.type] + '">' +
            '<span class="adv-beast-cell-label">' + AC.BEAST_LABEL[slot.type] + '</span>' +
          '</button>';
        });
        html += '</div>';
        const selText = selection.length
          ? selection.map(k => '<img src="' + AC.BEAST_ICON[k] + '" class="adv-beast-sel-icon" alt="' + AC.BEAST_LABEL[k] + '">').join(' ')
          : '（未选）';
        html += '<div class="adv-beast-selection">已选：' + selText + ' (' + selection.length + '/' + pickCount + ')</div>';
        html += '</div>';
        html += '<button id="adv-settle-claim"' + (selection.length >= pickCount ? '' : ' disabled') + '>领取并返回</button>';
      } else if (snap.phase === Phase.BEAST_DISCARD) {
        const t = snap.currency.tokens;
        const types = (AC.ALL_BEAST_TYPES || []).filter(k => t[k] > 0);
        html += '<div class="adv-beast-panel-title">兽元超过上限，请舍弃 ' + snap.pendingDiscard + ' 个</div>';
        html += '<div class="adv-beast-offered">';
        types.forEach(k => {
          html += '<button class="adv-beast-pick adv-beast-' + k + '" data-beast-discard="' + k + '" title="' + AC.BEAST_LABEL[k] + '">' +
            '<img src="' + AC.BEAST_ICON[k] + '" class="adv-beast-pick-icon" alt="' + AC.BEAST_LABEL[k] + '">' +
            '<span class="adv-beast-pick-count">×' + t[k] + '</span></button>';
        });
        html += '</div></div>';
      } else if (snap.phase === Phase.ITEM_DISCARD) {
        html += '<div class="adv-settle-section-title">道具槽超过上限</div>';
        html += '<div class="adv-settle-row">请舍弃 ' + snap.pendingItemDiscard + ' 个道具（保留 ' + (snap.consumableSlots || 6) + ' 个）</div>';
        html += '<div class="adv-item-discard-grid">';
        (snap.consumables || []).forEach((item, index) => {
          const icon = item.icon ? '<img src="' + item.icon + '" class="adv-sidebar-icon" alt="">' : '';
          html += '<button class="adv-beast-pick adv-item-discard-slot" data-item-discard="' + index + '" title="丢弃 ' + item.displayName + '">' + icon + '<span>' + item.displayName + '</span><small>丢弃</small></button>';
        });
        html += '</div></div>';
      } else if (snap.phase === Phase.TROPHY_DISCARD) {
        html += '<div class="adv-settle-section-title">战利卡背包超过上限</div>';
        html += '<div class="adv-settle-row">还需丢弃 ' + snap.pendingTrophyDiscard + ' 张战利卡（保留 ' + (snap.trophyBackpackMax || 15) + ' 张）</div>';
        html += '<div class="adv-trophy-discard-notice" role="status"></div>';
        html += '<div class="adv-trophy-pack-list">';
        (snap.trophyWhiteCards || []).forEach(card => {
          const art = trophyCardPlaceholder(card.name, !!card.trophyBlack, 36, 52);
          html += '<div class="adv-trophy-pack-row"><div class="adv-trophy-pack-card">' + art +
            '<span class="adv-trophy-name">' + card.displayName + '</span></div>' +
            '<button class="adv-beast-pick adv-trophy-pack-discard" data-trophy-discard="' + card.index + '">丢弃</button></div>';
        });
        html += '</div></div>';
      } else if (snap.phase === Phase.COMBAT_SETTLE && pending && pending.stage === 'beast' && pending.beast && pending.beast.auto) {
        html += '<div class="adv-settle-section-title">兽元结算</div>';
        html += beastAutoRewardHtml(pending.beast, AC);
        html += '</div>';
        html += '<button id="adv-settle-claim">领取并返回</button>';
      } else {
        html += '</div>';
        html += '<button id="adv-settle-claim">领取并返回</button>';
      }
    }
    html += '</div>';
    html += buildSidebarHtml(snap);
    html += '</div></div>';
    const dom = window.FurryGame && window.FurryGame.RenderDOM;
    if (dom) dom.patchMarkup(overlay, html);
    else overlay.innerHTML = html;
    mountSettleTrophyCards(overlay);
    bindSettleEvents(overlay, eng, leave);
  }


  function showAdventureSettlement(eng, finalState, persistentState, playerWon) {
    if (playerWon === false) invalidateAdventureProgress();
    if (gameUI && typeof gameUI._hideTooltip === 'function') gameUI._hideTooltip();
    else {
      const tip = document.getElementById('card-tooltip');
      if (tip) tip.remove();
    }
    const existing = document.getElementById('adv-settle-overlay');
    const overlay = existing || document.createElement('div');
    overlay.id = 'adv-settle-overlay';
    overlay.className = 'game-over-overlay dialog-sheet-overlay';
    if (!existing) document.body.appendChild(overlay);

    const leave = () => {
      overlay.remove();
      leaveBattleToMap(finalState, persistentState, playerWon);
    };
    renderSettlement(overlay, eng, leave);
  }

  // Rebuild the settlement overlay after a full page reload.  The adventure
  // engine is restored from localStorage by AdventureUI; unlike a combat
  // session there is no live battle engine to resume here.
  function resumeSettlement(eng, callback) {
    if (!eng || !eng.s) return false;
    const Phase = window.AdventurePhase || {};
    const resumable = [Phase.COMBAT_SETTLE, Phase.BEAST_CHOICE, Phase.BEAST_DISCARD, Phase.ITEM_DISCARD, Phase.TROPHY_DISCARD];
    const adventureWon = eng.s.phase === Phase.CLEAR && eng.s.stage >= 4;
    if (!adventureWon && resumable.indexOf(eng.s.phase) < 0) return false;
    if (adventureWon) clearCombatSession();
    onComplete = typeof callback === 'function' ? callback : null;
    battleEngine = null;
    completing = false;
    abandonRequested = false;
    saveAdventureProgress(eng);
    showAdventureSettlement(eng, null, null, true);
    return true;
  }

  function ensureGameUI() {
    if (gameUI && !gameUI._disposed) return gameUI;
    gameUI = new GameUI();
    gameUI.selectScreen = document.getElementById('select-screen');
    gameUI.gameScreen = document.getElementById('game-screen');
    gameUI._initParticles();
    gameUI._floatingTextLanes = { player: [], ai: [], ai2: [] };
    gameUI.anim = new AnimLayer();
    gameUI.onBattleExit = async function () {
      abandonAdventure();
      goToGameHome();
    };
    gameUI.getBattleMenuExtraItems = function () {
      if (window.AdventureMenuActions && typeof window.AdventureMenuActions.extraItems === 'function') {
        return window.AdventureMenuActions.extraItems() || [];
      }
      return [];
    };

    gameUI._showGameOver = function () {
      if (completing || !battleEngine) return;
      // A refreshed GAME_OVER snapshot may still contain unplayed dice/loot events.
      if (this._isConsumingEvents || this._eventPlaybackDepth > 0 ||
          (typeof this._hasPendingLootPresentation === 'function' && this._hasPendingLootPresentation()) ||
          battleEngine.s.pendingDiceControl || battleEngine.events.length ||
          battleEngine.pendingSettlement ||
          (battleEngine.s.queuedCounterHits && battleEngine.s.queuedCounterHits.length)) return;
      completing = true;
      const finalState = this.state;
      const playerWon = !!(finalState.player && finalState.player.alive);
      const persistentState = battleEngine.finishAdventureBattle();
      // Old sessions can generate their missing loot during the finish fallback.
      // Present that queue before saving resources or opening the settlement.
      if (battleEngine.events.length) {
        completing = false;
        this.state = battleEngine.state();
        saveCombatSession(battleEngine);
        return;
      }
      if (!finalState.opponentEscaped) window.FurryGame?.Sound?.play(playerWon ? 'win' : 'lose');
      const advEng = battleEngine._adventureEngine;
      if (this._pollInterval) {
        clearInterval(this._pollInterval);
        this._pollInterval = null;
      }
      document.querySelectorAll('.dialog-overlay').forEach(node => node.remove());

      if (battleEngine.testMode) {
        schedule(() => leaveTestBattle(finalState, persistentState, playerWon), 420);
        return;
      }

      if (advEng) {
        advEng.applyBattleResult(persistentState);
        advEng.onCombatEnd(finalState.opponentEscaped ? 'escape' : playerWon ? 'win' : 'lose');
        // Keep the winning battle checkpoint until the map records the
        // cleared room and pending rewards. Pagehide must not recreate it.
        if (playerWon && saveAdventureProgress(advEng)) clearCombatSession();
        if (finalState.opponentEscaped) {
          schedule(() => leaveBattleToMap(finalState, persistentState, true), 180);
          return;
        }
        const completedRoom = typeof advEng.currentRoom === 'function' ? advEng.currentRoom() : null;
        if (playerWon && advEng.s.phase === window.AdventurePhase.MAP &&
            completedRoom && completedRoom.type === window.RoomType.GLITCH) {
          schedule(() => leaveBattleToMap(finalState, persistentState, true), 180);
          return;
        }
        showAdventureSettlement(advEng, finalState, persistentState, playerWon);
        return;
      }

      schedule(() => {
        leaveBattleToMap(finalState, persistentState, playerWon);
      }, 420);
    };

    return gameUI;
  }

  async function startCombat(playerName, monsterName, callback, initialState = {}) {
    if (!window.AdventureBattleEngine) throw new Error('冒险战斗适配器未加载');
    abandonRequested = false;
    onComplete = callback;
    completing = false;

    const adventureContainer = document.getElementById('adventure-container');
    prevDisplay = adventureContainer.style.display;
    adventureContainer.style.display = 'none';
    document.getElementById('game-container').style.display = '';
    setAdventureMapMenuVisible(false);

    const ui = ensureGameUI();
    battleEngine = new window.AdventureBattleEngine();
    instrumentBattlePersistence(battleEngine);
    if (initialState.adventureEngine) battleEngine._adventureEngine = initialState.adventureEngine;
    if (initialState.adventureCurrency) battleEngine.adventureCurrency = initialState.adventureCurrency;
    window.furryBattle = localApi(battleEngine);
    ui.session = window.furryBattle;
    if (window.Bridge) Bridge._mode = 'local';

    let result;
    try {
      result = initialState.resumeBattle
        ? battleEngine.restoreSession(initialState.resumeBattle, initialState.adventureEngine)
        : battleEngine.startAdventure({
          player: playerName,
          opponent: monsterName,
          stage: initialState.stage || 1,
          opponentStage: initialState.opponentStage || null,
          scene: initialState.scene || null,
          testMode: !!initialState.testMode,
          playerState: initialState.playerState || initialState,
          playerPile: initialState.playerPile || null,
          discardTop: initialState.discardTop || null,
          discardTopOwner: initialState.discardTopOwner || null
        });
    } catch (error) {
      restoreNormalBattleApi();
      battleEngine = null;
      document.getElementById('game-container').style.display = 'none';
      adventureContainer.style.display = prevDisplay;
      setAdventureMapMenuVisible(true);
      onComplete = null;
      throw error;
    }

    ui.state = result;
    ui._prevState = null;
    ui._lastAnimatedAIDefenseKey = null;
    ui._animatedPlayerDraws = 0;
    ui.gameScreen.classList.add('active');
    ui._buildGameScreen();

    battleEngine.s.revealAIHand = true;
    ui.state = battleEngine.state();
    saveCombatSession(battleEngine);
    ui.updateDisplay();
    // Resumed fights already spent their opening queue; only animate leftover
    // pending events so acknowledgeEvents does not double-fire settlement.
    if (!initialState.resumeBattle && typeof ui._playOpeningEvents === 'function') {
      await ui._playOpeningEvents();
    } else if (initialState.resumeBattle && ui.state && ui.state.events && ui.state.events.length &&
               typeof ui._consumeEvents === 'function') {
      await ui._consumeEvents(ui.state.events);
      const fresh = battleEngine.state();
      if (fresh) ui.state = fresh;
      ui.updateDisplay();
    }
    ui._startPolling();
    return result;
  }

  async function startCombat1v2(playerName, monsterName1, monsterName2, callback, initialState = {}) {
    if (!window.AdventureBattleEngine) throw new Error('冒险战斗适配器未加载');
    abandonRequested = false;
    onComplete = callback;
    completing = false;

    const adventureContainer = document.getElementById('adventure-container');
    prevDisplay = adventureContainer.style.display;
    adventureContainer.style.display = 'none';
    document.getElementById('game-container').style.display = '';
    setAdventureMapMenuVisible(false);

    const ui = ensureGameUI();
    battleEngine = new window.AdventureBattleEngine();
    instrumentBattlePersistence(battleEngine);
    if (initialState.adventureEngine) battleEngine._adventureEngine = initialState.adventureEngine;
    if (initialState.adventureCurrency) battleEngine.adventureCurrency = initialState.adventureCurrency;
    window.furryBattle = localApi(battleEngine);
    ui.session = window.furryBattle;
    if (window.Bridge) Bridge._mode = 'local';

    let result;
    try {
      result = initialState.resumeBattle
        ? battleEngine.restoreSession(initialState.resumeBattle, initialState.adventureEngine)
        : battleEngine.startAdventure1v2({
          player: playerName,
          opponent1: monsterName1,
          opponent2: monsterName2,
          stage: initialState.stage || 1,
          opponent1Stage: initialState.opponent1Stage || null,
          opponent2Stage: initialState.opponent2Stage || null,
          scene: initialState.scene || null,
          testMode: !!initialState.testMode,
          playerState: initialState.playerState || initialState,
          playerPile: initialState.playerPile || null,
          discardTop: initialState.discardTop || null,
          discardTopOwner: initialState.discardTopOwner || null
        });
    } catch (error) {
      restoreNormalBattleApi();
      battleEngine = null;
      document.getElementById('game-container').style.display = 'none';
      adventureContainer.style.display = prevDisplay;
      setAdventureMapMenuVisible(true);
      onComplete = null;
      throw error;
    }

    ui.state = result;
    ui._prevState = null;
    ui._lastAnimatedAIDefenseKey = null;
    ui._animatedPlayerDraws = 0;
    ui._is1v2 = true;
    ui.gameScreen.classList.add('active');
    ui._buildGameScreen1v2();

    battleEngine.s.revealAIHand = true;
    ui.state = battleEngine.state();
    saveCombatSession(battleEngine);
    ui.updateDisplay();
    if (!initialState.resumeBattle && typeof ui._playOpeningEvents === 'function') {
      await ui._playOpeningEvents();
    } else if (initialState.resumeBattle && ui.state && ui.state.events && ui.state.events.length &&
               typeof ui._consumeEvents === 'function') {
      await ui._consumeEvents(ui.state.events);
      const fresh = battleEngine.state();
      if (fresh) ui.state = fresh;
      ui.updateDisplay();
    }
    ui._startPolling();
    return result;
  }

  function syncPlayerState() {
    if (!battleEngine || !battleEngine.s) return null;
    return battleEngine.finishAdventureBattle();
  }

  if (typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', () => saveCombatSession(battleEngine));
  }

  window.AdventureBattleController = {
    startCombat,
    startCombat1v2,
    syncPlayerState,
    isAvailable() {
      return !!window.GameUI && !!window.Bridge && !!window.AdventureBattleEngine;
    },
    activeEngine() { return battleEngine; },
    loadCombatSession,
    clearCombatSession,
    abandonAdventure,
    abortCombatRewind,
    resumeSettlement
  };
})();
