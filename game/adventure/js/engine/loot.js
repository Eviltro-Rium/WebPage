/** 战利品 D12。通用面优先，专属面只填空位，未配置的点数无奖励。 */
(function () {
  const reward = (tokens = {}, ...drops) => Object.freeze({
    tokens: Object.freeze(tokens), drops: Object.freeze(drops)
  });
  const cards = (...names) => reward({}, ...names);
  const none = reward();
  const ordinary = {
    1: reward({ huo: 2 }), 2: reward({ shui: 2 }),
    3: reward({ cao: 2 }), 4: reward({ ben: 2 })
  };
  const potions = { 11: cards('SmallPotionTrophy'), 12: cards('PurifyWaterTrophy') };
  const wild = reward({ wuneng: 1 });
  const exclusiveWild = reward({ wuneng: 2 });
  const doubleDraw = cards('DrawTwoTrophy');
  const COMMON = {
    normal: { rolls: 1, faces: { ...ordinary, 10: wild, ...potions } },
    elite:  { rolls: 2, faces: { ...ordinary, 9: wild, 10: doubleDraw, ...potions } },
    boss:   { rolls: 3, faces: { 10: doubleDraw, ...potions } }
  };

  // 闭区间。例如 { 5: reward({ ben: 1, huo: 1 }), ...range(6, 9, cards('FlyTrophy')) }。
  // 一面可同时掉多张牌，或用 reward({ ben: 1 }, 'GuardTrophy') 同发兽元和牌。
  function range(first, last, value) {
    const faces = {};
    for (let i = first; i <= last; i++) faces[i] = value;
    return faces;
  }

  const twoOrigin = reward({ ben: 4 });
  const fly = cards('FlyTrophy');
  const bleed = cards('PiercingTrophy');
  const guard = cards('GuardTrophy');
  const crit = cards('CritTrophy');
  const poison = cards('PoisonTrophy');
  const sandblind = cards('SandblindTrophy');
  const quicksand = cards('QuicksandTrophy');
  const thorns = cards('ThornsTrophy');
  const originFire = reward({ ben: 2, huo: 2 });
  const originGrass = reward({ ben: 2, cao: 2 });
  const originWater = reward({ ben: 2, shui: 2 });
  const grassWater = reward({ cao: 2, shui: 2 });
  const waterFire = reward({ shui: 2, huo: 2 });
  const fireGrass = reward({ huo: 2, cao: 2 });
  const twoWater = reward({ shui: 4 });
  const twoFire = reward({ huo: 4 });
  const lush = cards('LushTrophy');
  const parasite = cards('ParasiteTrophy');
  const freeze = cards('FreezeTrophy');
  const seal = cards('IceSealTrophy');
  const dive = cards('DivingTrophy');
  const cold = cards('HypothermiaTrophy');
  const burn = cards('BurnTrophy');
  const scorch = cards('ScorchTrophy');
  const magma = cards('MagmaVeinTrophy');
  const zero = cards('ZeroTrophy');
  const twoGrass = reward({ cao: 4 });
  // Boss 专属骰面的普通兽元至多三个，三个时保留两种类型。
  const bossGrass = reward({ cao: 2 });
  const bossOrigin = reward({ ben: 2 });
  const bossWater = reward({ shui: 2 });
  const bossFire = reward({ huo: 2 });
  const bossOriginGrass = reward({ ben: 2, cao: 1 });
  const bossOriginWater = reward({ ben: 2, shui: 1 });
  const bossOriginFire = reward({ ben: 2, huo: 1 });
  // 专属表显式标注级别，单独读取掉落配置时也能正确区分三种通用面。
  const normal = faces => ({ rank: 'normal', faces });
  const elite = faces => ({ rank: 'elite', faces });
  const boss = faces => ({ rank: 'boss', faces });
  const SCENE_RULES = {
    castle: {
      CastleFirefly: normal({ 5: originGrass, ...range(7, 9, fly) }),
      CastleWolf: normal({ 5: originGrass, ...range(6, 9, guard) }),
      CastleFox: normal({ 5: originFire, ...range(6, 9, bleed) }),
      CastleBear: normal({ 5: originGrass, ...range(6, 7, guard), ...range(8, 9, bleed) }),
      CastleTiger: normal({ 5: waterFire, ...range(6, 9, bleed) }),
      CastleCrow: normal({ 5: originWater, ...range(7, 9, fly) }),
      CastleBat: elite({ 5: twoOrigin, 7: bleed, 8: fly }),
      CastleGhost: elite({ 5: twoOrigin, ...range(6, 8, fly) }),
      DungeonGoblin: elite(range(6, 8, cards('SmallPotionTrophy', 'GuardTrophy'))),
      CastleChameleon: boss({
        ...range(1, 4, cards('PoisonTrophy')), ...range(5, 6, guard),
        ...range(7, 8, bossGrass), 9: exclusiveWild
      }),
      CastleEagle: boss({
        ...range(1, 3, cards('CritTrophy')), ...range(4, 6, fly),
        ...range(7, 8, bossOrigin), 9: bossWater
      }),
      CastleGargoyle: boss({ ...range(1, 6, zero), ...range(7, 9, exclusiveWild) })
    },
    desert: {
      DesertBison: normal({ 5: originFire, ...range(6, 7, bleed), ...range(8, 9, crit) }),
      DesertSandworm: normal({ 5: originGrass, ...range(6, 7, sandblind), ...range(8, 9, parasite) }),
      DesertScarab: normal({ ...range(5, 6, crit), ...range(7, 8, fly), 9: exclusiveWild }),
      DesertScorpion: normal({ 5: originGrass, ...range(6, 7, poison), ...range(8, 9, thorns) }),
      DesertViper: normal({ 5: originGrass, ...range(6, 9, poison) }),
      DesertVulture: normal({ 5: originFire, ...range(6, 7, fly), ...range(8, 9, sandblind) }),
      DesertLizard: elite({ ...range(5, 6, sandblind), ...range(7, 8, quicksand) }),
      DesertAntlion: elite({ 5: originFire, 6: quicksand, ...range(7, 8, thorns) }),
      DesertCamel: elite({ 5: originGrass, ...range(6, 7, sandblind), 8: thorns }),
      DesertSobek: boss({ ...range(1, 4, lush), 5: crit, 6: bleed, ...range(7, 9, bossOriginGrass) }),
      DesertHyena: boss({ ...range(1, 3, bleed), ...range(4, 5, crit), 6: thorns, ...range(7, 9, bossOriginGrass) }),
      Anubis: boss({ ...range(1, 6, zero), ...range(7, 9, exclusiveWild) })
    },
    forest: {
      ForestMonkey: normal({ 5: originGrass, ...range(6, 9, lush) }),
      ForestDeer: normal({ 5: originGrass, ...range(6, 7, lush), ...range(8, 9, guard) }),
      ForestLeech: normal({ 5: grassWater, ...range(6, 7, parasite), ...range(8, 9, bleed) }),
      ForestCrocodile: normal({ 5: originWater, ...range(6, 9, bleed) }),
      ForestLadybug: normal({ 5: originGrass, ...range(7, 9, lush) }),
      ForestRafflesia: normal({ 5: originGrass, ...range(6, 7, lush), ...range(8, 9, poison) }),
      ForestDendrobatidFrog: elite({ 5: grassWater, ...range(7, 8, poison) }),
      ForestCapybara: elite({ ...range(5, 6, grassWater), ...range(7, 8, guard) }),
      ForestPiranha: elite({ 5: waterFire, ...range(6, 8, bleed) }),
      ForestPanda: boss({ ...range(1, 4, lush), ...range(5, 6, guard), ...range(7, 8, bossGrass), 9: exclusiveWild }),
      ForestPython: boss({ ...range(1, 6, poison), ...range(7, 9, bossOriginGrass) }),
      ForestDryad: boss({ ...range(1, 6, zero), ...range(7, 9, exclusiveWild) })
    },
    ocean: {
      FrozenOceanLynx: normal({ 5: originWater, ...range(6, 7, freeze), ...range(8, 9, seal) }),
      FrozenWhale: normal({ 5: originWater, ...range(6, 7, dive), ...range(8, 9, cold) }),
      FrozenOceanSeal: normal({ 5: waterFire, ...range(6, 8, freeze), 9: exclusiveWild }),
      FrozenPolarBear: normal({ 5: grassWater, ...range(6, 7, bleed), ...range(8, 9, cold) }),
      FrozenOceanSnowyOwl: normal({ 5: originWater, ...range(6, 9, fly) }),
      FrozenOceanSamoyed: normal({ 5: grassWater, ...range(6, 7, freeze), ...range(8, 9, seal) }),
      FrozenOceanOctopus: elite({ 5: twoWater, 6: dive, ...range(7, 8, seal) }),
      FrozenOceanShark: elite({ 5: twoWater, ...range(6, 8, bleed) }),
      FrozenOceanTubeWorm: elite({ 5: waterFire, ...range(6, 7, burn), 8: dive }),
      FrozenOrca: boss({ ...range(1, 3, cold), ...range(4, 5, bleed), 6: dive, ...range(7, 8, bossWater), 9: exclusiveWild }),
      FrozenMammoth: boss({ ...range(1, 3, cold), ...range(4, 5, guard), 6: bleed, ...range(7, 9, bossOriginWater) }),
      FrozenKraken: boss({ ...range(1, 6, zero), ...range(7, 9, exclusiveWild) })
    },
    volcano: {
      VolcanoSalamander: normal({ 5: fireGrass, ...range(6, 7, burn), ...range(8, 9, scorch) }),
      VolcanoCrab: normal({ 5: waterFire, ...range(6, 8, magma), 9: guard }),
      VolcanoAshWolf: normal({ 5: originFire, ...range(6, 9, burn) }),
      VolcanoObsidianBoar: normal({ 5: originFire, ...range(6, 8, burn), 9: bleed }),
      VolcanoCinderBadger: normal({ 5: originFire, 7: guard, 8: burn, 9: poison }),
      VolcanoMagmaSlug: normal({ 5: fireGrass, ...range(6, 7, guard), ...range(8, 9, sandblind) }),
      VolcanoBasaltCentipede: elite({ 5: fireGrass, 6: burn, ...range(7, 8, poison) }),
      VolcanoObsidianArmadillo: elite({ 5: originFire, 6: guard, ...range(7, 8, scorch) }),
      VolcanoSulfurWeasel: elite({ 5: twoFire, ...range(6, 8, burn) }),
      VolcanoFlameLion: boss({ ...range(1, 2, burn), ...range(3, 4, magma), ...range(5, 6, scorch), ...range(7, 8, bossFire), 9: exclusiveWild }),
      VolcanoMagmaRhino: boss({ ...range(1, 3, magma), ...range(4, 5, bleed), 6: guard, ...range(7, 9, bossOriginFire) }),
      VolcanoCinderPhoenix: boss({ ...range(1, 3, fly), ...range(4, 5, scorch), 6: burn, ...range(7, 9, exclusiveWild) })
    }
  };

  const TROPHY_TAGS = Object.freeze({
    BurnTrophy: "灼伤", PiercingTrophy: "流血", FreezeTrophy: "冰冻",
    IceSealTrophy: "冰封", HypothermiaTrophy: "失温",
    DivingTrophy: "潜水", ScorchTrophy: "炙热", LushTrophy: "茂盛",
    PoisonTrophy: "中毒", ParasiteTrophy: "寄生", ThornsTrophy: "荆棘", SandblindTrophy: "沙盲", QuicksandTrophy: "流沙", GuardTrophy: "守护",
    DisarmTrophy: "缴械", ZeroTrophy: "0技能", TimeBombTrophy: "定时炸弹",
    SmallPotionTrophy: "小药剂", CritTrophy: "暴击", MagmaVeinTrophy: "熔脉",
    FlyTrophy: "飞翔", RussianRouletteTrophy: "俄罗斯赌盘",
    PurifyWaterTrophy: "净化之水", RiotTrophy: "暴乱", DrawTwoTrophy: "双抽"
  });

  function normalizeScene(scene) {
    const value = String(scene || '').trim().toLowerCase();
    if (value === 'castle' || value === '城堡' || value === 'castle_scene') return 'castle';
    if (value === 'forest' || value === '森林' || value === 'forest_scene') return 'forest';
    if (value === 'ocean' || value === '冻洋' || value === 'ocean_scene') return 'ocean';
    if (value === 'desert' || value === '沙漠' || value === 'desert_scene') return 'desert';
    if (value === 'volcano' || value === '火山' || value === 'volcano_scene') return 'volcano';
    return value;
  }

  function rollD12(randomFn) {
    const source = typeof randomFn === 'function' ? randomFn : () => window.FurryGame.CombatRuntime.random();
    return Math.floor(Math.max(0, Math.min(0.999999999, Number(source()) || 0)) * 12) + 1;
  }

  function inPool(pool, name) {
    return !!pool && Object.values(pool).flat().includes(name);
  }

  function isEliteMonster(name) {
    return getDropRule(name)?.rank === 'elite';
  }

  // 未填写专属表的怪物从实际怪物池识别。故障房可能遇到其他场景的怪物。
  function poolRank(scene, name) {
    if (inPool(window.AdventureBossPool?.[scene], name)) return 'boss';
    if (inPool(window.AdventureElitePool?.[scene], name)) return 'elite';
    if (inPool(window.AdventureMonsterPool?.[scene], name)) return 'normal';
    return null;
  }

  function getDropRule(monsterName) {
    if (!monsterName) return null;
    for (const [scene, rules] of Object.entries(SCENE_RULES)) {
      const entry = rules[monsterName];
      const rank = entry?.rank || poolRank(scene, monsterName);
      if (!rank) continue;
      const common = COMMON[rank];
      const rule = { ...entry?.faces, ...common.faces };
      return { scene, rank, rollCount: common.rolls, rule };
    }
    return null;
  }

  function tableFor(rule) {
    const rows = [];
    for (let face = 1; face <= 12; face++) {
      const value = rule[face] || none;
      const previous = rows[rows.length - 1];
      if (previous && previous.drops === value.drops && previous.tokens === value.tokens) {
        previous.last = face;
      } else {
        rows.push({ first: face, last: face, ...value });
      }
    }
    return rows;
  }

  function getDropTable(monsterName) {
    const found = getDropRule(monsterName);
    return found ? tableFor(found.rule) : [];
  }

  function formatDropSummary(rule) {
    if (!rule) return '';
    const labels = window.AdventureCurrency?.BEAST_LABEL ||
      { ben: '本兽元', cao: '草兽元', shui: '水兽元', huo: '火兽元', wuneng: '万能兽元' };
    return tableFor(rule).map(({ first, last, drops, tokens }) => {
      const rewards = Object.entries(tokens).map(([type, count]) => labels[type] + '×' + count);
      for (const name of drops) rewards.push('[' + (TROPHY_TAGS[name] || name) + ']战利白卡');
      return (first === last ? first : first + '–' + last) + '点 ' + (rewards.join('、') || '无掉落');
    }).join('；');
  }

  function describeMonsterDrop(monsterName) {
    const found = getDropRule(monsterName);
    return found ? '击败后投掷' + found.rollCount + '次12面骰。' + formatDropSummary(found.rule) : '';
  }

  function rollMonsterDrop(scene, monsterName, randomFn, selectedRoll) {
    const found = getDropRule(monsterName);
    const key = normalizeScene(scene);
    if (!found || found.scene !== key) return { scene: key, monsterName, roll: null, ...none, summary: '' };
    const roll = Number.isInteger(selectedRoll) && selectedRoll >= 1 && selectedRoll <= 12
      ? selectedRoll : rollD12(randomFn);
    return { scene: key, monsterName, roll, ...(found.rule[roll] || none), summary: formatDropSummary(found.rule) };
  }

  window.AdventureLoot = Object.freeze({
    SCENE_RULES, TROPHY_TAGS, normalizeScene, rollD12, formatDropSummary,
    getDropRule, getDropTable, describeMonsterDrop, rollMonsterDrop, isEliteMonster
  });
})();
