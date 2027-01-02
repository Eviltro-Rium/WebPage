const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const root = path.resolve(__dirname, '..');

function setup(t, mode = 'remote') {
  const dom = new JSDOM('<body><div class="reveal-zone"><div id="reveal-cards">原判定内容</div></div></body>', {runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const w = dom.window, tasks = [], calls = [];
  w.GameUI = function() {};
  let random = 0;
  w.FurryGame = {CombatRuntime:{wait:async()=>{},schedule:(_owner,fn)=>tasks.push(fn),random:()=>((random++ % 11) + .5) / 12}};
  w.AdventureLoot = {getDropTable:()=>[]};
  for (const file of ['js/ui/renderer.js','js/ui/events.js','js/ui/render/d12.js','js/ui/feedback.js','js/ui/render/zone_render.js']) w.eval(fs.readFileSync(path.join(root,file),'utf8'));
  const ui = new w.GameUI();
  ui.state = {phase:'DICE_CHOICE', player:{hp:10}, events:[], pendingDiceControl:{
    purpose:'trophyDrop',mode,value:11,diceIndex:0,presentedThrough:5,
    presentation:{monsterName:'CastleWolf',rollIndex:2,rollCount:3,battleContinues:false}
  }};
  ui._apiAction = async (method,params) => {calls.push({method,params});return false;};
  return {ui,w,tasks,calls};
}

test('悍匪头套显示已结算骰面并等待玩家确认', async t => {
  const {w} = setup(t);
  const done = w.FurryGame.D12Model.showTheftResult(12, true);
  const overlay = w.document.querySelector('.dialog-overlay');
  assert.ok(overlay.querySelector('.d12-model'));
  assert.match(overlay.querySelector('.theft-result').textContent, /12.*成功/);
  assert.equal(overlay.querySelector('button').disabled, false);
  overlay.querySelector('button').click();
  await done;
  assert.equal(w.document.querySelector('.dialog-overlay'), null);
});

test('restored pending loot shows one settlement with its numeric result and remote controls, even without a judgment zone', async t => {
  const {ui,w,calls}=setup(t);
  w.document.querySelector('.reveal-zone').remove();
  ui._renderDiceControl();
  const overlay=w.document.getElementById('adv-settle-overlay');
  const control=w.document.getElementById('dice-control-dialog');
  assert.ok(overlay.contains(control));
  assert.equal(w.document.querySelectorAll('.dialog-overlay').length,0,'no second modal covers settlement');
  assert.equal(overlay.querySelector('.trophy-settle-die strong').textContent,'11');
  assert.match(overlay.querySelector('.trophy-settle-status').textContent,/第 2 \/ 3 次.*等待确认骰面/);
  assert.equal(overlay.querySelector('.trophy-settle-actions').hidden,true);
  assert.equal(control.querySelectorAll('[data-face]').length,12);
  assert.equal(control.querySelector('[data-face="11"]').disabled,true);
  ui._renderDiceControl();assert.equal(w.document.getElementById('dice-control-dialog'),control);
  control.querySelector('[data-face="7"]').click();
  control.querySelector('[data-face="8"]').click();
  await Promise.resolve();
  assert.equal(calls.length,1);assert.equal(calls[0].params.value,7);
});

test('magician adjustments stay in settlement, respect HP and face bounds, and permit retry after a rejected action', async t => {
  const {ui,w,calls}=setup(t,'magician');
  ui.state.pendingDiceControl.value=1;ui.state.player.hp=3;
  ui._renderDiceControl();
  let panel=w.document.getElementById('dice-control-dialog');
  assert.ok(panel.closest('.trophy-settle-sheet'));
  assert.equal(panel.querySelector('[data-adjust="-1"]').disabled,true);
  assert.equal(panel.querySelector('[data-adjust="1"]').disabled,true);
  panel.querySelector('[data-keep]').click();await Promise.resolve();
  assert.equal(calls[0].params.adjust,0);
  ui.state.player.hp=10;ui.state.pendingDiceControl.presentedThrough++;
  ui._renderDiceControl();panel=w.document.getElementById('dice-control-dialog');
  assert.equal(panel.querySelector('[data-adjust="-1"]').disabled,true);
  ui._isConsumingEvents=true;panel.querySelector('[data-adjust="1"]').click();
  assert.equal(calls.length,1,'early click during playback does not submit or latch the button');
  ui._isConsumingEvents=false;panel.querySelector('[data-adjust="1"]').click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls[1].params.adjust,1);
  assert.equal(panel.querySelector('[data-adjust="1"]').disabled,false);
});

test('magician presents one cost and one set of ordered controls without repeating the die result', t => {
  const {ui,w}=setup(t,'magician');
  ui._renderDiceControl();
  const panel=w.document.getElementById('dice-control-dialog');
  const buttons=[...panel.querySelector('.dice-magician-actions').children];
  assert.equal(buttons.length,3);
  assert.equal(buttons[0].dataset.adjust,'-1');
  assert.ok(buttons[1].hasAttribute('data-keep'));
  assert.equal(buttons[2].dataset.adjust,'1');
  assert.equal((panel.textContent.match(/消耗 3 点生命/g)||[]).length,1);
  assert.ok(!panel.textContent.includes('当前骰面'));
  assert.ok(!w.document.querySelector('.trophy-settle-status').textContent.includes('投出 11'));
  assert.equal(w.document.querySelectorAll('.trophy-settle-die strong').length,1);
  for(let i=0;i<10;i++)ui._renderDiceControl();
  assert.equal(w.document.getElementById('dice-control-dialog'),panel);
  assert.equal(w.document.querySelectorAll('.dice-magician-actions').length,1);
});

test('magician button availability refreshes when HP changes during the same roll', t => {
  const {ui,w}=setup(t,'magician');
  ui.state.pendingDiceControl.value=12;
  ui._renderDiceControl();
  assert.equal(w.document.querySelector('[data-adjust="-1"]').disabled,false);
  assert.equal(w.document.querySelector('[data-adjust="1"]').disabled,true);
  ui.state.player.hp=3;
  ui._renderDiceControl();
  assert.equal(w.document.querySelector('[data-adjust="-1"]').disabled,true);
  assert.equal(w.document.querySelector('[data-keep]').disabled,false);
  assert.equal(w.document.querySelectorAll('#adv-settle-overlay').length,1);
});

test('十二个骰面都有固定编号，相对面合计 13，落点始终朝向玩家', t => {
  const {w} = setup(t);
  for (let n = 1; n <= 12; n++) {
    const pose = w.FurryGame.D12Model.pose(n, 1);
    assert.equal(pose.length, 12);
    const front = pose.reduce((a, b) => a.n[2] > b.n[2] ? a : b);
    assert.equal(front.value, n);
    assert.ok(front.matrix[0] > 0.97 && front.matrix[3] > 0.97);
    const back = pose[12 - n];
    assert.ok(front.n.every((v, i) => Math.abs(v + back.n[i]) < 1e-8));
  }
});

test('D12 animation lands on the settlement surface without overwriting the judgment area', async t => {
  const {ui,w,tasks}=setup(t);
  let frame;
  w.requestAnimationFrame = fn => { frame = fn; return 1; };
  w.cancelAnimationFrame = () => { frame = null; };
  w.FurryGame.CombatRuntime.random = () => { throw Error('动画不能重新掷骰'); };
  ui._renderDiceControl();
  const target=w.document.querySelector('.trophy-settle-die');
  const animation=ui._playD12Animation(12,{target,fast:true});
  assert.equal(target.querySelectorAll('[data-side]').length, 12);
  const side = target.querySelector('[data-side="12"]');
  const first = side.parentNode.getAttribute('transform');
  frame(w.performance.now() + 90);
  assert.notEqual(side.parentNode.getAttribute('transform'), first);
  while(tasks.length)tasks.shift()();
  await animation;
  assert.equal(frame, null);
  assert.equal(side.style.display, '');
  assert.equal(side.querySelector('text').textContent, '12');
  assert.equal(target.querySelector('.d12-die-face').textContent,'12');
  assert.equal(w.document.getElementById('reveal-cards').textContent,'原判定内容');
});

test('减少动态效果时直接显示骰面，遥控改点同步更新立体模型', t => {
  const {ui,w,tasks} = setup(t);
  w.requestAnimationFrame = () => { throw Error('不应播放翻滚'); };
  w.matchMedia = () => ({ matches: true });
  ui.state.pendingDiceControl.purpose = 'fly';
  const box = w.document.getElementById('reveal-cards');
  ui._playD12Animation(11);
  while (tasks.length) tasks.shift()();
  ui._renderDiceControl();
  w.document.querySelector('[data-face="8"]').click();
  assert.equal(box.dataset.cardKey, 'd12-landed:8');
  assert.equal(box.querySelector('[data-side="8"]').style.display, '');
  assert.equal(box.querySelector('[data-side="5"]').style.display, 'none');
});

test('resolved loot replaces face editing with the final result and explicit reward confirmation', async t => {
  const {ui,w}=setup(t);
  ui._renderDiceControl();
  const overlay=w.document.getElementById('adv-settle-overlay');
  ui.state.pendingDiceControl=null;
  ui._showTrophySettlement({roll:7,drops:[]},true);
  ui._renderDiceControl();
  assert.equal(w.document.getElementById('adv-settle-overlay'),overlay);
  assert.equal(w.document.getElementById('dice-control-dialog'),null);
  assert.equal(overlay.querySelector('.trophy-settle-die strong').textContent,'7');
  const confirmation=ui._waitForTrophyConfirmation();
  overlay.querySelector('.trophy-settle-confirm').click();
  assert.equal(await confirmation,true);
});

test('changed dice faces update the result without replaying the tumble, including loot rolls',async t=>{
 for(const isLoot of [false,true]) for(const marker of ['controlled','replayed']) {
  const {ui,w}=setup(t);let animations=0,landed;
  ui.state.pendingDiceControl=null;ui.state.phase='PLAYER_PLAY';
  ui._showZoneDesc=()=>{};ui._playD12Animation=async()=>{animations++;};
  ui._waitForTrophyConfirmation=async()=>true;
  ui._finishTrophySettlement=async()=>{landed=w.document.querySelector('.trophy-settle-die strong').textContent;};
  ui.showError=message=>assert.fail(message);
  await ui._playEvents([{type:'diceRoll',value:7,originalValue:11,[marker]:true,...(isLoot?{purpose:'trophyDrop',drops:[]}:{} )}]);
  assert.equal(animations,0);
  assert.equal(isLoot?landed:w.document.querySelector('#reveal-cards strong').textContent,'7');
  await ui._playEvents([{type:'diceRoll',value:7}]);
  assert.equal(animations,1,'a genuine new roll still animates');
 }
});

test('keeping a loot roll reuses its result without a second landing animation', async t => {
  const {ui,w}=setup(t);
  const css=w.document.createElement('style');css.textContent=fs.readFileSync(path.join(root,'css/game.css'),'utf8');w.document.head.append(css);
  let spins=0;ui._playD12Animation=async()=>{spins++;};
  ui._apiAction=async(method,params)=>{
    assert.equal(method,'chooseDiceControl');assert.equal(params.use,false);
    ui.state.pendingDiceControl=null;
    ui._showTrophySettlement({roll:11,drops:[]},true);
    ui._renderDiceControl();
    return true;
  };
  ui._renderDiceControl();
  let face=w.document.querySelector('.trophy-settle-die .d12-die');
  assert.equal(face.querySelector('strong').textContent,'11');
  assert.equal(w.getComputedStyle(face).animation,'none');
  w.document.querySelector('#dice-control-dialog [data-keep]').click();await Promise.resolve();
  face=w.document.querySelector('.trophy-settle-die .d12-die');
  assert.equal(face.querySelector('strong').textContent,'11');
  assert.equal(w.getComputedStyle(face).animation,'none');
  assert.equal(spins,0);assert.equal(w.document.querySelector('.trophy-settle-actions').hidden,false);
});

test('a completed non-loot dice result stays still when the judgment area rerenders', t=>{
  const {ui,w}=setup(t);const css=w.document.createElement('style');css.textContent=fs.readFileSync(path.join(root,'css/game.css'),'utf8');w.document.head.append(css);
  ui.state={events:[],diceRoll:{value:8},pendingDiceControl:null,revealCards:[]};
  ui._renderReveal();
  const result=w.document.querySelector('#reveal-cards .d12-die');
  assert.equal(result.querySelector('strong').textContent,'8');assert.equal(w.getComputedStyle(result).animation,'none');
});
