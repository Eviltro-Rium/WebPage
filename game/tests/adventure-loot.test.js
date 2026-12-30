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
  CastleFirefly: ['ben*2', '-', 'Fly', 'Fly', 'Fly'],
  CastleWolf: ['ben*2', 'Guard', 'Guard', 'Guard', 'Guard'],
  CastleFox: ['ben huo', 'Piercing', 'Piercing', 'Piercing', 'Piercing'],
  CastleBear: ['ben cao', 'Guard', 'Guard', 'Piercing', 'Piercing'],
  CastleTiger: ['huo shui', 'Piercing', 'Piercing', 'Piercing', 'Piercing'],
  CastleCrow: ['ben shui', '-', 'Fly', 'Fly', 'Fly'],
  CastleBat: ['ben*2', '-', 'Piercing', 'Fly'],
  CastleGhost: ['ben*2', 'Fly', 'Fly', 'Fly'],
  DungeonGoblin: ['-', 'Guard SmallPotion', 'Guard SmallPotion', 'Guard SmallPotion'],
  CastleChameleon: ['Poison', 'Poison', 'Poison', 'Poison', 'Guard', 'Guard', 'cao*2', 'cao*2', 'wuneng'],
  CastleEagle: ['Crit', 'Crit', 'Crit', 'Fly', 'Fly', 'Fly', 'ben', 'ben', 'shui'],
  CastleGargoyle: ['Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'wuneng', 'wuneng', 'wuneng']
};
const desert = {
  DesertBison: ['ben huo', 'Piercing', 'Piercing', 'Crit', 'Crit'],
  DesertSandworm: ['cao*2', 'Sandblind', 'Sandblind', 'Parasite', 'Parasite'],
  DesertScarab: ['Crit', 'Crit', 'Fly', 'Fly', 'wuneng'],
  DesertScorpion: ['ben cao', 'Poison', 'Poison', 'Thorns', 'Thorns'],
  DesertViper: ['cao*2', 'Poison', 'Poison', 'Poison', 'Poison'],
  DesertVulture: ['ben huo', 'Fly', 'Fly', 'Sandblind', 'Sandblind'],
  DesertLizard: ['Sandblind', 'Sandblind', 'Quicksand', 'Quicksand'],
  DesertAntlion: ['ben huo', 'Quicksand', 'Thorns', 'Thorns'],
  DesertCamel: ['ben cao', 'Sandblind', 'Sandblind', 'Thorns'],
  DesertSobek: ['Lush', 'Lush', 'Lush', 'Lush', 'Crit', 'Piercing', 'ben cao', 'ben cao', 'ben cao'],
  DesertHyena: ['Piercing', 'Piercing', 'Piercing', 'Crit', 'Crit', 'Thorns', 'ben cao', 'ben cao', 'ben cao'],
  Anubis: ['Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'wuneng', 'wuneng', 'wuneng']
};
const forest = {
  ForestMonkey: ['cao*2', 'Lush', 'Lush', 'Lush', 'Lush'],
  ForestDeer: ['ben cao', 'Lush', 'Lush', 'Guard', 'Guard'],
  ForestLeech: ['cao shui', 'Parasite', 'Parasite', 'Piercing', 'Piercing'],
  ForestCrocodile: ['ben shui', 'Piercing', 'Piercing', 'Piercing', 'Piercing'],
  ForestLadybug: ['ben*2', '-', 'Lush', 'Lush', 'Lush'],
  ForestRafflesia: ['cao*2', 'Lush', 'Lush', 'Poison', 'Poison'],
  ForestDendrobatidFrog: ['cao shui', '-', 'Poison', 'Poison'],
  ForestCapybara: ['cao shui', 'cao shui', 'Guard', 'Guard'],
  ForestPiranha: ['huo shui', 'Piercing', 'Piercing', 'Piercing'],
  ForestPanda: ['Lush', 'Lush', 'Lush', 'Lush', 'Guard', 'Guard', 'cao*2', 'cao*2', 'wuneng'],
  ForestPython: ['Poison', 'Poison', 'Poison', 'Poison', 'Poison', 'Poison', 'ben cao', 'ben cao', 'ben cao'],
  ForestDryad: ['Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'wuneng', 'wuneng', 'wuneng']
};
const ocean = {
  FrozenOceanLynx: ['ben shui', 'Freeze', 'Freeze', 'IceSeal', 'IceSeal'],
  FrozenWhale: ['shui*2', 'Diving', 'Diving', 'Hypothermia', 'Hypothermia'],
  FrozenOceanSeal: ['huo shui', 'Freeze', 'Freeze', 'Freeze', 'wuneng'],
  FrozenPolarBear: ['cao shui', 'Piercing', 'Piercing', 'Hypothermia', 'Hypothermia'],
  FrozenOceanSnowyOwl: ['ben shui', 'Fly', 'Fly', 'Fly', 'Fly'],
  FrozenOceanSamoyed: ['cao shui', 'Freeze', 'Freeze', 'IceSeal', 'IceSeal'],
  FrozenOceanOctopus: ['shui*2', 'Diving', 'IceSeal', 'IceSeal'],
  FrozenOceanShark: ['shui*2', 'Piercing', 'Piercing', 'Piercing'],
  FrozenOceanTubeWorm: ['huo shui', 'Burn', 'Burn', 'Diving'],
  FrozenOrca: ['Hypothermia', 'Hypothermia', 'Hypothermia', 'Piercing', 'Piercing', 'Diving', 'shui*2', 'shui*2', 'wuneng'],
  FrozenMammoth: ['Hypothermia', 'Hypothermia', 'Hypothermia', 'Guard', 'Guard', 'Piercing', 'ben shui', 'ben shui', 'ben shui'],
  FrozenKraken: ['Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'Zero', 'wuneng', 'wuneng', 'wuneng']
};
const volcano = {
  VolcanoSalamander: ['cao huo', 'Burn', 'Burn', 'Scorch', 'Scorch'],
  VolcanoCrab: ['huo shui', 'MagmaVein', 'MagmaVein', 'MagmaVein', 'Guard'],
  VolcanoAshWolf: ['huo*2', 'Burn', 'Burn', 'Burn', 'Burn'],
  VolcanoObsidianBoar: ['ben huo', 'Burn', 'Burn', 'Burn', 'Piercing'],
  VolcanoCinderBadger: ['ben*2', '-', 'Guard', 'Burn', 'Poison'],
  VolcanoMagmaSlug: ['cao huo', 'Guard', 'Guard', 'Sandblind', 'Sandblind'],
  VolcanoBasaltCentipede: ['cao huo', 'Burn', 'Poison', 'Poison'],
  VolcanoObsidianArmadillo: ['ben huo', 'Guard', 'Scorch', 'Scorch'],
  VolcanoSulfurWeasel: ['huo*2', 'Burn', 'Burn', 'Burn'],
  VolcanoFlameLion: ['Burn', 'Burn', 'MagmaVein', 'MagmaVein', 'Scorch', 'Scorch', 'huo*2', 'huo*2', 'wuneng'],
  VolcanoMagmaRhino: ['MagmaVein', 'MagmaVein', 'MagmaVein', 'Piercing', 'Piercing', 'Guard', 'ben huo', 'ben huo', 'ben huo'],
  VolcanoCinderPhoenix: ['Fly', 'Fly', 'Fly', 'Scorch', 'Scorch', 'Burn', 'wuneng', 'wuneng', 'wuneng']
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
      const start = rank === 'boss' ? [] : ['huo', 'shui', 'cao', 'ben'];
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
