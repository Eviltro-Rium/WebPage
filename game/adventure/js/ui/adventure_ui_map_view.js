(function (global) {
  const ROOM_LABEL = {
    start: '起点', normal: '普通', elite: '精英', boss: 'Boss', item: '奖励',
    shop: '商店', blacksmith: '铁匠铺', challenge: '挑战', sacrifice: '献祭', glitch: '故障'
  };

  // 房间只向右、向下各画一次路，地图外的格子留给纸面的墨绘。
  function addTrails(cell, model, occupied) {
    const { r, c } = model;
    if (occupied.has(r + ',' + (c+1))) cell.classList.add('trail-east');
    if (occupied.has((r+1) + ',' + c)) cell.classList.add('trail-south');
  }

  function syncRoomState(cell, model) {
    for (const state of ['visited', 'cleared', 'current', 'reachable']) {
      cell.classList.toggle(state, !!model[state]);
    }
    cell.classList.toggle('reward-claimed', !!model.rewardClaimed);
    cell.classList.toggle('has-loot', !!model.hasLoot);
    cell.classList.toggle('door-unlocked', !!model.doorUnlocked);
    cell.classList.toggle('has-door-cost', !!(model.doorLocked && (model.doorCost?.length || model.entryGold > 0)));
    cell.title = model.title || '';
    if (model.current) cell.setAttribute('aria-current', 'location');
    else cell.removeAttribute('aria-current');
  }

  class AdventureUIMapViewMethods {
    _syncRoomLootIcon(cell, model) {
      let icon = cell.querySelector('.adv-cell-loot-icon');
      cell.classList.toggle('has-merchant', !!model.hasMerchant);
      if (!model.lootIcon) { if (icon) icon.remove(); return; }
      if (!icon) { icon = document.createElement('img'); cell.appendChild(icon); }
      icon.className = 'adv-cell-loot-icon' + (model.hasMerchant ? ' adv-cell-merchant-icon' : '');
      if (icon.getAttribute('src') !== model.lootIcon) icon.setAttribute('src', model.lootIcon);
      icon.alt = model.hasMerchant ? '流浪商人，可交易' : '待领奖励';
    }

    _buildHeader(snap) {
      const h = document.createElement('div');
      h.className = 'adventure-header';
      const sceneLabel = { castle: '城堡', desert: '沙漠', forest: '森林', ocean: '冻洋', volcano: '火山' }[snap.scene] || '未知';
      const stageLabel = '第' + ['一', '二', '三', '四'][((snap.stage || 1) - 1) % 4] + '层';
      h.innerHTML =
        '<div class="adv-title">地牢冒险 · ' + sceneLabel + ' · ' + stageLabel + '</div>' +
        '<div class="adv-phase">阶段：<span class="adv-phase-tag">' + (snap.phaseLabel || snap.phase) + '</span></div>';
      return h;
    }
    _buildMap(snap) {
      const model = snap && snap.mapViewModel;
      const board = document.createElement('div');
      board.className = 'adventure-board';
      if (!model) return board;
      const paper = document.createElement('div');
      paper.className = 'adv-map-paper';
      paper.style.gridTemplateColumns = 'repeat(' + model.cols + ', minmax(0, 1fr))';
      board.style.setProperty('--adv-map-cols', String(model.cols));
      board.style.setProperty('--adv-map-rows', String(model.rows));
      board.appendChild(paper);
      const occupied = new Set(model.cells.filter(m => ROOM_LABEL[m.type]).map(m => m.r + ',' + m.c));
      const blanks = model.cells.filter(m => m.type === 'empty');
      const compass = blanks.find(m => !m.r && m.c === model.cols - 1) || blanks[0];
      const artwork = new Map();
      if (compass) artwork.set(compass, 'map-compass');
      for (const blank of blanks) {
        if (artwork.size >= 4) break;
        const nearby = [...artwork.keys()].some(m => Math.abs(m.r - blank.r) + Math.abs(m.c - blank.c) < 3);
        if (!nearby) artwork.set(blank, artwork.size % 2 ? 'map-peaks' : 'map-grove');
      }
      for (const cellModel of model.cells) {
        const label = ROOM_LABEL[cellModel.type];
        const cell = document.createElement(label ? 'button' : 'div');
        cell.className = 'adv-cell room-' + (label ? cellModel.type : 'empty');
        if (label) {
          addTrails(cell, cellModel, occupied);
          cell.dataset.mapCell = '1';
          let html = '<img class="adv-room-icon" src="map-art/' + cellModel.type + '.png" alt="">' +
            '<span class="adv-room-name">' + label + '</span>';
          if (cellModel.doorLocked && cellModel.doorCost && cellModel.doorCost.length) {
            html += '<div class="adv-door-cost" title="开门需要：' + cellModel.doorCost.map(item => item.label).join(' + ') + '">';
            cellModel.doorCost.forEach(item => {
              html += '<img class="adv-door-cost-icon" src="' + item.icon + '" alt="' + item.label + '">';
            });
            html += '</div>';
          } else if (cellModel.doorLocked && cellModel.entryGold > 0) {
            const goldIcon = (global.AdventureCurrency && global.AdventureCurrency.GOLD_ICON) ||
              '../icons/adventure_ui_icons/coin.webp';
            html += '<div class="adv-door-cost" title="进入需要：' + cellModel.entryGold + '金币">';
            html += '<img class="adv-door-cost-icon" src="' + goldIcon + '" alt="金币">';
            if (cellModel.entryGold > 1) html += '×' + cellModel.entryGold;
            html += '</div>';
          }
          cell.innerHTML = html;
          this._syncRoomLootIcon(cell, cellModel);
          syncRoomState(cell, cellModel);
        } else {
          cell.setAttribute('aria-hidden', 'true');
          if (artwork.has(cellModel)) cell.classList.add(artwork.get(cellModel));
        }
        cell.dataset.r = String(cellModel.r);
        cell.dataset.c = String(cellModel.c);
        paper.appendChild(cell);
      }
      const legend = document.createElement('div');
      legend.className = 'adv-map-legend';
      legend.innerHTML = '<span>当前位置</span><span>可前往</span><span>已探索</span>';
      board.appendChild(legend);
      return board;
    }
    _syncMapCells(board, model) {
      if (!board || !model) return false;
      const byKey = new Map();
      model.cells.forEach(cell => byKey.set(cell.r + ',' + cell.c, cell));
      const nodes = board.querySelectorAll('.adv-cell[data-r][data-c]');
      if (!nodes.length || nodes.length !== model.cells.length) return false;
      nodes.forEach(cell => {
        const key = cell.dataset.r + ',' + cell.dataset.c;
        const cellModel = byKey.get(key);
        if (!cellModel || cellModel.type === 'empty') return;
        syncRoomState(cell, cellModel);
        this._syncRoomLootIcon(cell, cellModel);
      });
      return true;
    }
  }

  if (!global.AdventureUI) throw new Error('adventure_ui_map_view.js requires AdventureUI');
  Object.getOwnPropertyNames(AdventureUIMapViewMethods.prototype)
    .filter(name => name !== 'constructor')
    .forEach(name => Object.defineProperty(global.AdventureUI.prototype, name,
      Object.getOwnPropertyDescriptor(AdventureUIMapViewMethods.prototype, name)));
})(window);
