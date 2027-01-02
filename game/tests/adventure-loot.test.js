const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ctx = vm.createContext({});
ctx.window = ctx;
const scenes = ['castle', 'forest', 'ocean', 'desert', 'volcano'];
for (const file of ['content/registry', ...scenes.map(scene => 'monsters/' + scene), 'engine/loot']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../adventure/js', file + '.js'), 'utf8'), ctx);
}
const loot = ctx.AdventureLoot;

// 独立列出各面期望，普通与精英从 5 点开始，Boss 从 1 点开始。
const castle = {
  CastleFirefly: ['ben*2 cao*2', '-', 'Fly', 'Fly', 'Fly'],
  CastleWolf: ['ben*2 cao*2', 'Guard', 'Guard', 'Guard', 'Guard'],
  CastleFox: ['ben*2 huo*2', 'Piercing', 'Piercing', 'Piercing', 'Piercing'],
  CastleBear: ['ben*2 cao*2', 'Guard', 'Guard', 'Piercing', 'Piercing'],
  CastleTiger: ['huo*2 shui*2', 'Piercing', 'Piercing', 'Piercing', 'Piercing'],
  CastleCrow: ['ben*2 shui*2', '-', 'Fly', 'Fly', 'Fly'],
  CastleBat: ['ben*2 cao*2', '-', 'Piercing', 'Fly'],
  CastleGhost: ['ben*2 cao*2', 'Fly', 'Fly', 'Fly'],
  DungeonGoblin: ['-', 'Guard SmallPotion', 'Guard SmallPotion', 'Guard SmallPotion'],
  CastleChameleon: ['Poison', 'Poison', 'Poison', 'Poison', 'Guard', 'Guard', 'cao*2', 'cao*2', 'wuneng*2'],
  CastleEagle: ['Crit', 'Crit', 'Crit', 'Fly', 'Fly', 'Fly', 'ben*2', 'ben*2', 'shui*2'],
  CastleGargoyle: ['Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'wuneng*2', 'wuneng*2', 'wuneng*2']
};
const desert = {
  DesertBison: ['ben*2 huo*2', 'Piercing', 'Piercing', 'Crit', 'Crit'],
  DesertSandworm: ['ben*2 cao*2', 'Sandblind', 'Sandblind', 'Parasite', 'Parasite'],
  DesertScarab: ['Crit', 'Crit', 'Fly', 'Fly', 'wuneng*2'],
  DesertScorpion: ['ben*2 cao*2', 'Poison', 'Poison', 'Thorns', 'Thorns'],
  DesertViper: ['ben*2 cao*2', 'Poison', 'Poison', 'Poison', 'Poison'],
  DesertVulture: ['ben*2 huo*2', 'Fly', 'Fly', 'Sandblind', 'Sandblind'],
  DesertLizard: ['Sandblind', 'Sandblind', 'Quicksand', 'Quicksand'],
  DesertAntlion: ['ben*2 huo*2', 'Quicksand', 'Thorns', 'Thorns'],
  DesertCamel: ['ben*2 cao*2', 'Sandblind', 'Sandblind', 'Thorns'],
  DesertSobek: ['Lush', 'Lush', 'Lush', 'Lush', 'Crit', 'Piercing', 'ben*2 cao', 'ben*2 cao', 'ben*2 cao'],
  DesertHyena: ['Piercing', 'Piercing', 'Piercing', 'Crit', 'Crit', 'Thorns', 'ben*2 cao', 'ben*2 cao', 'ben*2 cao'],
  Anubis: ['Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'wuneng*2', 'wuneng*2', 'wuneng*2']
};
const forest = {
  ForestMonkey: ['ben*2 cao*2', 'Lush', 'Lush', 'Lush', 'Lush'],
  ForestDeer: ['ben*2 cao*2', 'Lush', 'Lush', 'Guard', 'Guard'],
  ForestLeech: ['cao*2 shui*2', 'Parasite', 'Parasite', 'Piercing', 'Piercing'],
  ForestCrocodile: ['ben*2 shui*2', 'Piercing', 'Piercing', 'Piercing', 'Piercing'],
  ForestLadybug: ['ben*2 cao*2', '-', 'Lush', 'Lush', 'Lush'],
  ForestRafflesia: ['ben*2 cao*2', 'Lush', 'Lush', 'Poison', 'Poison'],
  ForestDendrobatidFrog: ['cao*2 shui*2', '-', 'Poison', 'Poison'],
  ForestCapybara: ['cao*2 shui*2', 'cao*2 shui*2', 'Guard', 'Guard'],
  ForestPiranha: ['huo*2 shui*2', 'Piercing', 'Piercing', 'Piercing'],
  ForestPanda: ['Lush', 'Lush', 'Lush', 'Lush', 'Guard', 'Guard', 'cao*2', 'cao*2', 'wuneng*2'],
  ForestPython: ['Poison', 'Poison', 'Poison', 'Poison', 'Poison', 'Poison', 'ben*2 cao', 'ben*2 cao', 'ben*2 cao'],
  ForestDryad: ['Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'wuneng*2', 'wuneng*2', 'wuneng*2']
};
const ocean = {
  FrozenOceanLynx: ['ben*2 shui*2', 'Freeze', 'Freeze', 'IceSeal', 'IceSeal'],
  FrozenWhale: ['ben*2 shui*2', 'Diving', 'Diving', 'Hypothermia', 'Hypothermia'],
  FrozenOceanSeal: ['huo*2 shui*2', 'Freeze', 'Freeze', 'Freeze', 'wuneng*2'],
  FrozenPolarBear: ['cao*2 shui*2', 'Piercing', 'Piercing', 'Hypothermia', 'Hypothermia'],
  FrozenOceanSnowyOwl: ['ben*2 shui*2', 'Fly', 'Fly', 'Fly', 'Fly'],
  FrozenOceanSamoyed: ['cao*2 shui*2', 'Freeze', 'Freeze', 'IceSeal', 'IceSeal'],
  FrozenOceanOctopus: ['ben*2 shui*2', 'Diving', 'IceSeal', 'IceSeal'],
  FrozenOceanShark: ['ben*2 shui*2', 'Piercing', 'Piercing', 'Piercing'],
  FrozenOceanTubeWorm: ['huo*2 shui*2', 'Burn', 'Burn', 'Diving'],
  FrozenOrca: ['Hypothermia', 'Hypothermia', 'Hypothermia', 'Piercing', 'Piercing', 'Diving', 'shui*2', 'shui*2', 'wuneng*2'],
  FrozenMammoth: ['Hypothermia', 'Hypothermia', 'Hypothermia', 'Guard', 'Guard', 'Piercing', 'ben*2 shui', 'ben*2 shui', 'ben*2 shui'],
  FrozenKraken: ['Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'wuneng*2', 'wuneng*2', 'wuneng*2']
};
const volcano = {
  VolcanoSalamander: ['cao*2 huo*2', 'Burn', 'Burn', 'Scorch', 'Scorch'],
  VolcanoCrab: ['huo*2 shui*2', 'MagmaVein', 'MagmaVein', 'MagmaVein', 'Guard'],
  VolcanoAshWolf: ['ben*2 huo*2', 'Burn', 'Burn', 'Burn', 'Burn'],
  VolcanoObsidianBoar: ['ben*2 huo*2', 'Burn', 'Burn', 'Burn', 'Piercing'],
  VolcanoCinderBadger: ['ben*2 huo*2', '-', 'Guard', 'Burn', 'Poison'],
  VolcanoMagmaSlug: ['cao*2 huo*2', 'Guard', 'Guard', 'Sandblind', 'Sandblind'],
  VolcanoBasaltCentipede: ['cao*2 huo*2', 'Burn', 'Poison', 'Poison'],
  VolcanoObsidianArmadillo: ['ben*2 huo*2', 'Guard', 'Scorch', 'Scorch'],
  VolcanoSulfurWeasel: ['ben*2 huo*2', 'Burn', 'Burn', 'Burn'],
  VolcanoFlameLion: ['Burn', 'Burn', 'MagmaVein', 'MagmaVein', 'Scorch', 'Scorch', 'huo*2', 'huo*2', 'wuneng*2'],
  VolcanoMagmaRhino: ['MagmaVein', 'MagmaVein', 'MagmaVein', 'Piercing', 'Piercing', 'Guard', 'ben*2 huo', 'ben*2 huo', 'ben*2 huo'],
  VolcanoCinderPhoenix: ['Fly', 'Fly', 'Fly', 'Scorch', 'Scorch', 'Burn', 'wuneng*2', 'wuneng*2', 'wuneng*2']
};
const exclusive = { castle, desert, forest, ocean, volcano };
function contents({ tokens, drops }) {
  const result = Object.entries(tokens).map(([type, n]) => n === 1 ? type : type + '*' + n);
  for (const card of drops) {
    assert.match(card, /Trophy$/);
    result.push(card.slice(0, -6));
  }
  return result.sort().join(' ') || '-';
}
for (const [rank, pool, rolls] of [
  ['normal', ctx.AdventureMonsterPool, 1],
  ['elite', ctx.AdventureElitePool, 2],
  ['boss', ctx.AdventureBossPool, 3]
]) {
  for (const scene of scenes) {
    const monsters = new Set(Object.values(pool[scene] || {}).flat());
    for (const name of monsters) test(scene + ' / ' + name + ' 全部 12 面和展示一致', () => {
      const rule = loot.getDropRule(name);
      assert.equal(rule.scene, scene);
      assert.equal(rule.rank, rank);
      assert.equal(rule.rollCount, rolls);
      const start = rank === 'boss' ? [] : ['huo*2', 'shui*2', 'cao*2', 'ben*2'];
      const end = rank === 'normal' ? ['wuneng'] : rank === 'elite' ? ['wuneng', 'DrawTwo'] : ['DrawTwo'];
      const middle = exclusive[scene][name];
      const faces = [...start, ...middle, ...end, 'SmallPotion', 'PurifyWater'];
      assert.equal(faces.length, 12);
      const table = loot.getDropTable(name);
      faces.forEach((value, i) => {
        const rows = table.filter(row => row.first <= i+1 && row.last >= i+1);
        assert.equal(rows.length, 1);
        const result = loot.rollMonsterDrop(scene, name, () => (i + 0.5) / 12);
        assert.equal(result.roll, i+1);
        assert.equal(contents(result), value, name + ' roll ' + (i+1));
        assert.equal(contents(rows[0]), value);
      });
    });
  }
}
