const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const gameRoot = path.resolve(__dirname, '..');
const { expand } = require('./_load');
const context = vm.createContext({
  console,
  Math,
  JSON,
  Date,
  Image: class Image {
    constructor() {
      this.complete = true;
      this.naturalWidth = 1;
    }
  },
  setTimeout: () => 1,
  clearTimeout: () => {},
  performance: { now: () => 0 }
});
context.window = context;

for (const relative of expand(['characters', 'ai', 'combat', 'adventure_content']).concat([
  'adventure/js/engine/loot.js'
])) {
  vm.runInContext(fs.readFileSync(path.join(gameRoot, relative), 'utf8'), context, { filename: relative });
}

const g = context.AdventureMonsterBridge.getAdventureNpcSkillDesc;
const card = (v) => ({ value: v, isNumberCard: true, isItemCard: false });

const cases = [
  ['ForestPiranha', 2, false, '流血'],
  ['ForestLeech', 3, false, '不可防御'],
  ['FrozenOceanSamoyed', 2, false, '手牌'],
  ['FrozenOceanSamoyed', 4, false, '弃掉'],
  ['FrozenOceanSeal', 2, true, '相同点'],
  ['ForestDendrobatidFrog', 1, false, '中毒'],
  ['CastleFox', 4, false, '手牌'],
  ['ForestPython', 2, false, '中毒'],
  ['ForestPython', 3, false, '先施加'],
  ['ForestPython', 0, false, '不可防御'],
  ['CastleGhost', 4, false, '正好剩1张'],
  ['ForestDryad', 0, true, '免疫本次伤害和负面状态'],
  ['ForestPanda', 0, true, '清除自身负面状态，免疫本次伤害和负面状态'],
  ['FrozenOceanSeal', 1, false, '点数+2🗡️'],
  ['CastleFirefly', 5, true, '无防御效果'],
  ['CastleFirefly', 2, true, '道具'],
  ['FrozenWhale', 4, false, '所有其他角色']
];

test('adventure skill desc matches guide formulas', () => {
  for (const [name, v, def, needle] of cases) {
    const d = g(name, card(v), def, { stage: 1, playerHandSize: 0, attackerHandSize: 0 });
    assert.ok(d.includes(needle), name + ' ' + (def ? 'D' : 'A') + v + ' missing ' + needle + ': ' + d);
  }
});

test('逐层检查所有注册怪物的进攻、防御与图鉴强化', () => {
  const registry = context.AdventureRegistry;
  const monsters = [...registry.allMonsters(), ...registry.allBosses()];
  for (const monster of monsters) {
    const notes = context.AdventureStageGuide[monster.name] || [];
    for (const stage of [1, 2, 3, 4]) {
      const staged = context.AdventureMonsterBridge.applyStageMods(monster, stage);
      if (stage === 2 && staged.hp !== monster.hp) {
        const hpNote = notes.find(row => Number(row.stage) === stage);
        assert.ok(hpNote?.text.includes('（' + staged.hp + '）'), monster.name);
      }
      for (const value of [0, 1, 2, 3, 4, 5]) {
        for (const defend of [false, true]) {
          const text = g(monster.name, card(value), defend, { stage });
          const label = [monster.name, stage, value, defend ? '防御' : '进攻'].join(' ');
          assert.ok(text, label);
          assert.doesNotMatch(text, /undefined|NaN|buff|debuff|判定牌放回原牌库|守护.飞翔结算前/i, label);
        }
      }
    }
  }
  assert.match(g('VolcanoCinderPhoenix', card(1), true, { stage: 4 }), /反击3.*回2/);
  assert.doesNotMatch(g('VolcanoCinderPhoenix', card(1), true, { stage: 3 }), /回2/);
});
