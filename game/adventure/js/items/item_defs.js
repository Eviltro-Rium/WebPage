/**
 * 冒险模式 · 道具定义
 *
 * 一次性道具（consumable）：放入6槽，使用后消耗
 * 战利白卡（trophyWhite）：不占道具槽，进入玩家牌库循环抽取
 * 配饰（accessory）：受各自携带上限限制，获得后自动生效
 */

(function () {
  const R = window.AdventureRegistry;
  if (!R) return;

  const ICON = '../icons/items_icons/';

  /* ===== 一次性道具 ===== */

  R.registerItem({
    name: 'DiceController',
    displayName: '遥控骰子',
    kind: 'consumable',
    description: '每次12面骰判定时，可在底部弹出卡片中保留结果，或消耗此道具指定1–12的骰面（含敌方及掉落判定；致盲时不能使用；与魔术师配饰互斥）',
    icon: ICON + 'dice_controller.webp',
    useScene: 'combat',
    price: 4,
    combatUse: 'diceController',
    diceOnly: true
  });

  R.registerItem({
    name: 'PurifyWater1',
    displayName: '净化之水I',
    kind: 'consumable',
    description: '清除自身至多1个负面状态；对战中也可清除对手buff（含正面）',
    icon: ICON + 'purify_water.webp',
    useScene: 'both',
    price: 2,
    combatUse: 'purify',
    purifyCount: 1,
    needsChoice: true
  });

  R.registerItem({
    name: 'PurifyWater2',
    displayName: '净化之水II',
    kind: 'consumable',
    description: '清除自身至多3个负面状态；对战中也可清除对手buff（含正面）',
    icon: ICON + 'purify_water.webp',
    useScene: 'both',
    price: 4,
    combatUse: 'purify',
    purifyCount: 3,
    needsChoice: true
  });

  R.registerItem({
    name: 'FirstAidKit',
    displayName: '急救箱',
    kind: 'consumable',
    description: '恢复10点生命',
    icon: ICON + 'first_aid_kit.webp',
    useScene: 'both',
    price: 7,
    combatUse: 'heal',
    healAmount: 10
  });

  R.registerItem({
    name: 'GhostFire',
    displayName: '鬼火',
    kind: 'consumable',
    description: '对对手施加5层灼伤',
    icon: ICON + 'ghost_fire.webp',
    useScene: 'combat',
    price: 4,
    combatUse: 'burn',
    burnAmount: 5
  });

  R.registerItem({
    name: 'BurnTrophy',
    displayName: '灼伤战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '对手获得1层[灼伤]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/burn.webp',
    price: 5,
    combatUse: 'trophyBurn',
    trophyEffect: 'burn'
  });

  R.registerItem({
    name: 'PiercingTrophy',
    displayName: '流血战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '对手获得1层[流血]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/bleed.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyBleed',
    trophyEffect: 'bleed'
  });

  R.registerItem({
    name: 'FreezeTrophy',
    displayName: '冰冻战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '对手获得[冷冻]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/freeze.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyFreeze',
    trophyEffect: 'freeze'
  });

  R.registerItem({
    name: 'IceSealTrophy',
    displayName: '冰封战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '对手获得[冰封]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/ice_seal.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyIceSeal',
    trophyEffect: 'iceSeal'
  });

  R.registerItem({
    name: 'HypothermiaTrophy',
    displayName: '失温战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '对手获得1层[失温]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/hypothermia.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyHypothermia',
    trophyEffect: 'hypothermia'
  });

  R.registerItem({
    name: 'RussianRouletteTrophy',
    displayName: '俄罗斯赌盘',
    kind: 'trophyWhite',
    trophyKind: 'forge',
    description: '投掷12面骰：1–5，自身受到10点伤害；6–12，对手受到10点伤害。抽1张牌，可继续搭桥。',
    icon: '../icons/card_icons/Russian_roulette.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyRoulette',
    trophyEffect: 'roulette',
    beastTradeCost: ['huo', 'ben']
  });

  R.registerItem({
    name: 'FlyTrophy',
    displayName: '飞翔战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '自身获得1层[飞翔]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/fly.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyFly',
    trophyEffect: 'fly'
  });

  R.registerItem({
    name: 'DrawTwoTrophy',
    displayName: '双抽战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'both',
    description: '抽2张牌，可继续搭桥。',
    icon: '../icons/card_icons/draw_cards.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyDrawTwo',
    trophyEffect: 'drawTwo',
    beastTradeCost: ['wuneng']
  });

  R.registerItem({
    name: 'SmallPotionTrophy',
    displayName: '小药剂战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'both',
    description: '自身恢复2点生命。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/small_potion.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophySmallPotion',
    trophyEffect: 'smallPotion',
    healAmount: 2,
    beastTradeCost: ['cao', 'cao']
  });

  R.registerItem({
    name: 'CritTrophy',
    displayName: '暴击战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '自身获得1层[暴击]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/crit.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyCrit',
    trophyEffect: 'crit'
  });

  R.registerItem({
    name: 'MagmaVeinTrophy',
    displayName: '熔脉战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '自身获得1层[熔脉]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/magma_vein.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyMagmaVein',
    trophyEffect: 'magmaVein'
  });

  R.registerItem({
    name: 'DivingTrophy',
    displayName: '潜水战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '自身获得[潜水]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/diving.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyDiving',
    trophyEffect: 'diving'
  });

  R.registerItem({
    name: 'ScorchTrophy',
    displayName: '炙热战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '对手获得[炙热]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/scorch.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyScorch',
    trophyEffect: 'scorch'
  });

  R.registerItem({
    name: 'LushTrophy',
    displayName: '茂盛战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '自身获得1层[茂盛]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/lush.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyLush',
    trophyEffect: 'lush'
  });

  R.registerItem({
    name: 'PoisonTrophy',
    displayName: '中毒战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '对手获得1层[中毒]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/poison.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyPoison',
    trophyEffect: 'poison'
  });

  R.registerItem({
    name: 'ParasiteTrophy',
    displayName: '寄生战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '自身获得1层[寄生]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/parasite.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyParasite',
    trophyEffect: 'parasite'
  });
  R.registerItem({
    name: 'ThornsTrophy',
    displayName: '荆棘战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '对手获得[荆棘]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/thorns.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyThorns',
    trophyEffect: 'thorns'
  });
  R.registerItem({
    name: 'QuicksandTrophy',
    displayName: '流沙战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '对手获得[流沙]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/quicksand.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyQuicksand',
    trophyEffect: 'quicksand'
  });
  R.registerItem({
    name: 'SandblindTrophy',
    displayName: '沙盲战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '对手获得2层[沙盲]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/sandblind.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophySandblind',
    trophyEffect: 'sandblind',
    trophyStacks: 2
  });
  R.registerItem({
    name: 'AttackMod1',
    displayName: '攻击修正Ⅰ',
    kind: 'consumable',
    description: '本次进攻数值伤害 +1',
    icon: ICON + 'attack_mod.webp',
    useScene: 'combat',
    price: 1,
    combatUse: 'attackMod',
    attackModBonus: 1
  });

  R.registerItem({
    name: 'AttackMod2',
    displayName: '攻击修正Ⅱ',
    kind: 'consumable',
    description: '本次进攻数值伤害 +2',
    icon: ICON + 'attack_mod.webp',
    useScene: 'combat',
    price: 2,
    combatUse: 'attackMod',
    attackModBonus: 2
  });

  R.registerItem({
    name: 'AttackMod3',
    displayName: '攻击修正Ⅲ',
    kind: 'consumable',
    description: '本次进攻数值伤害 +3',
    icon: ICON + 'attack_mod.webp',
    useScene: 'combat',
    price: 3,
    combatUse: 'attackMod',
    attackModBonus: 3
  });

  R.registerItem({
    name: 'GarbageRecycle',
    displayName: '垃圾回收',
    kind: 'consumable',
    description: '技能结算完成后收回本次进攻牌，弃牌库顶恢复为出牌前的牌（可用于无数值伤害的技能，与攻击修正共用选择）',
    icon: ICON + 'garbage_collection.webp',
    useScene: 'combat',
    price: 6,
    combatUse: 'attackMod',
    attackModRecycle: true
  });

  R.registerItem({
    name: 'Piercing',
    displayName: '刺伤',
    kind: 'consumable',
    description: '对对手施加3层流血',
    icon: ICON + 'pierce.webp',
    useScene: 'combat',
    price: 4,
    combatUse: 'bleed',
    bleedAmount: 3
  });

  R.registerItem({
    name: 'FreezeItem',
    displayName: '冻结',
    kind: 'consumable',
    description: '对对手施加1层冷冻',
    icon: ICON + 'freeze.webp',
    useScene: 'combat',
    price: 3,
    combatUse: 'freeze'
  });

  R.registerItem({
    name: 'Vampire',
    displayName: '吸血',
    kind: 'consumable',
    description: '对对手造成至多5点伤害，并将实际造成的伤害转为自身生命恢复',
    icon: ICON + 'vampire.webp',
    useScene: 'combat',
    price: 7,
    combatUse: 'vampire',
    vampireAmount: 5
  });

  R.registerItem({
    name: 'GreenMagicTrophy',
    displayName: '绿魔法战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'forge',
    description: '恢复3点生命，清除自身可清除的负面状态。不抽牌，可继续搭桥。',
    icon: '../icons/card_icons/green_magic.webp',
    useScene: 'combat',
    trophyEffect: 'greenMagic',
    drawCount: 0,
    beastTradeCost: ['cao', 'ben']
  });

  R.registerItem({
    name: 'PurpleMagicTrophy',
    displayName: '紫魔法战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'forge',
    description: '恢复3点生命，清除当前对手可清除的正面状态。不抽牌，可继续搭桥。',
    icon: '../icons/card_icons/purple_magic.webp',
    useScene: 'combat',
    trophyEffect: 'purpleMagic',
    drawCount: 0,
    beastTradeCost: ['shui', 'huo']
  });

  R.registerItem({
    name: 'VampireTrophy',
    displayName: '吸血战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'forge',
    description: '吸取对手至多3点生命，按实际伤害恢复自身生命。抽1张牌，可继续搭桥。',
    icon: '../icons/card_icons/suck_blood.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyDrain',
    trophyEffect: 'drain',
    drainAmount: 3,
    beastTradeCost: ['cao', 'wuneng']
  });

  R.registerItem({
    name: 'LaserEye',
    displayName: '镭射眼',
    kind: 'consumable',
    description: '进攻或防御出牌阶段使用：对所有对手造成5点伤害',
    icon: '../icons/items_icons/laser_beam.webp',
    useScene: 'combat',
    price: 7,
    combatUse: 'laserEye',
    laserDamage: 5
  });

  R.registerItem({
    name: 'CrystalBall',
    displayName: '水晶球',
    kind: 'consumable',
    description: '查看自己牌库顶3张牌并调整顺序放回，然后抽取1张牌；地图、进攻和防御阶段均可使用',
    icon: ICON + 'crystal_ball.webp',
    useScene: 'both',
    price: 4,
    combatUse: 'crystalBall'
  });

  R.registerItem({
    name: 'ChaosOrb',
    displayName: '混沌球',
    kind: 'consumable',
    description: '查看NPC牌库顶3张牌：不可调序，可选择哪些放回牌库、哪些进入NPC弃牌堆',
    icon: ICON + 'chaos_orb.webp',
    useScene: 'combat',
    price: 4,
    combatUse: 'chaosOrb',
    needsChoice: true
  });

  R.registerItem({
    name: 'CardMaster',
    displayName: '卡牌大师',
    kind: 'consumable',
    description: '抽2张，或弃光手牌后重抽同等数量',
    icon: ICON + 'card_master.webp',
    useScene: 'both',
    price: 5,
    combatUse: 'cardMaster',
    needsChoice: true
  });

  R.registerItem({
    name: 'Obsidian',
    displayName: '黑曜石',
    kind: 'consumable',
    description: '选择手牌中一张战利白卡，升级为战利黑卡；原效果不变，打出时可指定颜色',
    icon: ICON + 'obsidian.webp',
    useScene: 'both',
    price: 5,
    combatUse: 'obsidian',
    needsChoice: true
  });

  R.registerItem({
    name: 'Magazine',
    displayName: '弹夹',
    kind: 'consumable',
    description: '选择1张手牌放入储备区（至多3张，满时不可再用）；储备牌不计入手牌，可正常打出，且不受弃手牌影响。整局冒险保留至游戏结束。',
    icon: ICON + 'magazine.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'magazine',
    needsChoice: true
  });

  R.registerItem({
    name: 'CardTalisman',
    displayName: '弃牌符',
    kind: 'consumable',
    description: '选择弃掉1张手牌，然后抽取2张牌',
    icon: ICON + 'card_talisman.webp',
    useScene: 'both',
    price: 3,
    combatUse: 'discardTalisman',
    needsChoice: true,
    discardThenDraw: 2
  });

  R.registerItem({
    name: 'Furnace',
    displayName: '熔炉',
    kind: 'consumable',
    description: '弃掉1张普通颜色手牌：红→炙热战利白卡，黄→沙盲战利白卡，蓝→潜水战利白卡，绿→茂盛战利白卡',
    icon: ICON + 'furnace.webp',
    useScene: 'both',
    price: 5,
    combatUse: 'furnace',
    needsChoice: true,
    furnaceByColor: {
      RED: 'ScorchTrophy',
      YELLOW: 'SandblindTrophy',
      BLUE: 'DivingTrophy',
      GREEN: 'LushTrophy'
    }
  });

  R.registerItem({
    name: 'Dodge',
    displayName: '闪避',
    kind: 'consumable',
    description: '防御出牌阶段使用，闪避本次NPC攻击并使其作废（不结算伤害，并撤销本轮攻击附带的负面状态）',
    icon: ICON + 'dodge.webp',
    useScene: 'combat',
    price: 7,
    combatUse: 'dodge',
    defendOnly: true
  });

  R.registerItem({
    name: 'RewindHourglass',
    displayName: '回溯沙漏',
    kind: 'consumable',
    description: '战斗中使用：立即退出当前房间，手牌补至上限；下次进入只会再次遭遇尚未击败的怪物（故障房事件不重置）',
    icon: ICON + 'hourglass.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'rewindHourglass'
  });

  R.registerItem({
    name: 'NaturalShield',
    displayName: '自然之盾',
    kind: 'consumable',
    description: '仅防御出牌阶段使用：格挡本次攻击至多5点伤害，不消耗守护层数',
    icon: ICON + 'nature_shield.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'naturalShield',
    defendOnly: true,
    shieldAmount: 5
  });

  R.registerItem({
    name: 'GuardTrophy',
    displayName: '守护战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'drop',
    description: '获得[守护]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/guard.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyGuard',
    trophyEffect: 'guard'
  });

  R.registerItem({
    name: 'DisarmTrophy',
    displayName: '缴械战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'forge',
    description: '选择对手1张手牌，将其弃掉。抽1张牌，可继续搭桥。',
    icon: '../icons/card_icons/disarm.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyDisarm',
    trophyEffect: 'disarm',
    beastTradeCost: ['shui', 'ben']
  });

  R.registerItem({
    name: 'RiotTrophy',
    displayName: '暴乱战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'forge',
    description: '对手所有负面状态层数翻倍（各不超过上限）；若有[定时炸弹]立即引爆；随后各触发一次[灼伤]/[流血]/[中毒]伤害结算（有层数时）。抽1张牌，可继续搭桥。',
    icon: '../icons/card_icons/riot.png',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyRiot',
    trophyEffect: 'riot',
    beastTradeCost: ['huo', 'shui']
  });

  R.registerItem({
    name: 'PurifyWaterTrophy',
    displayName: '净化之水战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'both',
    description: '选择自身或对手，清除至多1个可净化状态（含正面状态）。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/purify_water.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyPurify',
    trophyEffect: 'purify',
    purifyCount: 1,
    beastTradeCost: ['shui', 'ben']
  });

  R.registerItem({
    name: 'ZeroTrophy',
    displayName: '零技能战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'both',
    description: '释放角色当前阶段的0技能。不抽牌，不继续搭桥。',
    icon: '../icons/card_icons/zero.webp',
    useScene: 'combat',
    price: 6,
    combatUse: 'trophyZero',
    trophyEffect: 'zero',
    beastTradeCost: ['wuneng', 'wuneng']
  });

  R.registerItem({
    name: 'MagicTransfer',
    displayName: '魔法转移',
    kind: 'consumable',
    description: '选择自己或对手一层 buff 转移给另一方（嗜血/捆缚印记除外）',
    icon: ICON + 'magic_transfer.webp',
    useScene: 'combat',
    price: 3,
    combatUse: 'buffTransfer',
    needsChoice: true
  });

  R.registerItem({
    name: 'ChameleonPaint',
    displayName: '变色龙颜料',
    kind: 'consumable',
    description: '进攻出牌阶段使用：选择对手1张牌暂借入手牌，可按规则打出并释放该怪物技能',
    icon: ICON + 'chameleon_pigment.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'chameleonPaint',
    needsChoice: true
  });

  R.registerItem({
    name: 'ArmorBreakSpear',
    displayName: '破防之矛',
    kind: 'consumable',
    description: '可防御进攻变为不可防御（与攻击修正Ⅰ/Ⅱ/Ⅲ、邪恶赌盘共用选择，同一技能只能选用一种）',
    icon: ICON + 'armor_piercing_spear.webp',
    useScene: 'combat',
    price: 3,
    combatUse: 'attackMod',
    attackModUnblock: true
  });

  R.registerItem({
    name: 'EvilRoulette',
    displayName: '邪恶赌盘',
    kind: 'consumable',
    description: '攻击修正：投掷12面骰；1–8本次伤害翻倍，9–12伤害降为0并跳过防御（与其他攻击修正共用选择，同一技能只能选用一种）',
    icon: ICON + 'evil_wheel.webp',
    useScene: 'combat',
    price: 3,
    combatUse: 'attackMod',
    attackModEvilRoulette: true
  });

  /* ===== 配饰 ===== */

  R.registerItem({
    name: 'WisdomNecklace',
    displayName: '智慧项链',
    kind: 'accessory',
    description: '战斗胜利返回地图时从牌库补2张牌',
    icon: ICON + 'wisdom_necklace.webp',
    beastTradeCost: ['shui', 'shui', 'shui', 'ben', 'cao'],
    onCombatWinDraw: 2
  });

  R.registerItem({
    name: 'FlameFist',
    displayName: '火焰之拳',
    kind: 'accessory',
    description: '释放有反击伤害的防御技能时，对攻击者施加1层灼伤',
    icon: ICON + 'fire_gloves.webp',
    beastTradeCost: ['huo', 'huo', 'huo', 'huo', 'ben'],
    onDefendBurn: 1,
    maxStacks: 3
  });

  R.registerItem({
    name: 'BeastBag',
    displayName: '兽元袋',
    kind: 'accessory',
    description: '兽元上限+3',
    icon: ICON + 'beast_core_sack.webp',
    beastTradeCost: ['ben', 'ben', 'ben', 'cao', 'cao'],
    beastCapBonus: 3,
    maxStacks: 2
  });

  R.registerItem({
    name: 'LifeCore',
    displayName: '生命核心',
    kind: 'accessory',
    description: '战斗胜利返回地图时恢复3点生命',
    icon: ICON + 'core_of_life.webp',
    beastTradeCost: ['cao', 'cao', 'cao', 'shui', 'ben'],
    onCombatWinHeal: 3,
    maxStacks: 3
  });

  R.registerItem({
    name: 'FreezeLaser',
    displayName: '冷冻激光',
    kind: 'accessory',
    description: '释放没有伤害的攻击技能时，对当前目标施加冷冻',
    icon: ICON + 'freeze_laser.webp',
    beastTradeCost: ['shui', 'shui', 'shui', 'wuneng'],
    onNonDamageAttackFreeze: 1,
    maxStacks: 1
  });

  R.registerItem({
    name: 'EnergyShield',
    displayName: '能量盾',
    kind: 'accessory',
    description: '进攻开始前获得1层守护',
    icon: ICON + 'energy_shield.webp',
    beastTradeCost: ['cao', 'cao', 'cao', 'ben', 'ben'],
    onAttackStartGuard: 1,
    maxStacks: 2
  });

  R.registerItem({
    name: 'JusticeHammer',
    displayName: '正义之锤',
    kind: 'accessory',
    description: '所有有伤害的技能伤害+1',
    icon: ICON + 'justice_hammer.webp',
    beastTradeCost: ['huo', 'huo', 'shui', 'shui', 'ben'],
    onDamageBonus: 1,
    maxStacks: 1
  });

  R.registerItem({
    name: 'PurifyCrystal',
    displayName: '净化水晶',
    kind: 'accessory',
    description: '打出蓝牌时选择清除一个buff；叠加2个时绿牌也生效',
    icon: ICON + 'purify_crystal.webp',
    beastTradeCost: ['cao', 'cao', 'shui', 'shui', 'ben'],
    onPlayPurify: 1,
    maxStacks: 2
  });

  R.registerItem({
    name: 'DemonPact',
    displayName: '恶魔契约',
    kind: 'accessory',
    description: '选牌阶段可自伤3点生命抽1张牌（每阶段限1次）',
    icon: ICON + "demon's_contrast.webp",
    beastTradeCost: ['huo', 'shui', 'cao', 'wuneng'],
    maxStacks: 1
  });

  R.registerItem({
    name: 'RevivalCross',
    displayName: '复活十字',
    kind: 'accessory',
    description: '血条清零时立刻恢复10点生命，随后该配饰损坏消失',
    icon: ICON + 'revival_cross.webp',
    beastTradeCost: ['ben', 'ben', 'ben', 'wuneng'],
    price: 15,
    maxStacks: 1,
    onLethalHeal: 10,
    breaksOnTrigger: true
  });

  R.registerItem({
    name: 'Coupon',
    displayName: '优惠券',
    kind: 'accessory',
    description: '商店所有商品价格变为原来的1/2（向上取整）',
    icon: ICON + 'discount_coupon.webp',
    beastTradeCost: ['ben', 'wuneng', 'wuneng'],
    price: 15,
    maxStacks: 1,
    shopDiscount: 2
  });

  R.registerItem({
    name: 'MagicBook',
    displayName: '魔法书',
    kind: 'accessory',
    description: '手牌上限+1',
    icon: ICON + 'magic_book.webp',
    beastTradeCost: ['huo', 'shui', 'cao', 'ben', 'ben'],
    price: 15,
    maxStacks: 1,
    statBonus: { handLimitBonus: 1 }
  });


  R.registerItem({
    name: 'Magician',
    displayName: '魔术师',
    kind: 'accessory',
    description: '每次12面骰判定出结果后可将骰面±1（夹在1–12），每次调整消耗3点生命；与遥控骰子互斥，先遥控再魔术师（最多1个）',
    icon: ICON + 'magician.webp',
    beastTradeCost: ['shui', 'shui', 'ben', 'wuneng'],
    price: 15,
    maxStacks: 1,
    exclusiveWith: ['DiceController'],
    diceFaceAdjust: 1
  });

  R.registerItem({
    name: 'Magnet',
    displayName: '磁铁',
    kind: 'accessory',
    description: '效果待定，暂不生效',
    unavailable: true,
    icon: ICON + 'magnet.webp',
    beastTradeCost: ['cao', 'huo', 'huo', 'shui', 'shui'],
    price: 15,
    maxStacks: 1
  });

  R.registerItem({
    name: 'EnvenomedBlade',
    displayName: '淬毒之刃',
    kind: 'accessory',
    description: '进攻打出绿色卡牌且伤害达到4点时，对命中的对手施加1层[中毒]',
    icon: ICON + 'envenomed_blade.webp',
    beastTradeCost: ['cao', 'cao', 'cao', 'huo', 'huo'],
    price: 15,
    maxStacks: 1,
    greenAttackPoisonThreshold: 4,
    onGreenAttackPoison: 1
  });

  R.registerItem({
    name: 'VibeCloak',
    displayName: '氛围斗篷',
    kind: 'accessory',
    description: '对手[先手攻击]被动失效：战斗开始时正常补起始手牌，对手不抢先进攻',
    icon: ICON + 'vibe_cloak.webp',
    beastTradeCost: ['huo', 'huo', 'huo', 'cao', 'ben'],
    price: 15,
    maxStacks: 1,
    negatesMonsterFirstStrike: true
  });

  R.registerItem({
    name: 'Bind',
    displayName: '捆缚',
    kind: 'consumable',
    description: '进攻回合使用，仅捆缚当前对手；跳过其下一次进攻，玩家再进攻一次并清除标记',
    icon: ICON + 'binding.webp',
    useScene: 'combat',
    price: 8,
    combatUse: 'bind'
  });

  R.registerItem({
    name: 'TimeBombTrophy',
    displayName: '定时炸弹战利白卡',
    kind: 'trophyWhite',
    trophyKind: 'forge',
    description: '对手获得[定时炸弹]。抽1张牌，可继续搭桥。',
    icon: '../icons/buff_icons/time_bomb.webp',
    useScene: 'combat',
    price: 5,
    combatUse: 'trophyBomb',
    trophyEffect: 'bomb',
    beastTradeCost: ['cao', 'huo']
  });
  R.registerItem({
    name: 'TiboResetButton', displayName: 'Tibo的重置按钮', kind: 'consumable',
    description: '洗回弃牌，选一张彩色手牌打出并触发效果。', icon: ICON + 'tibo_reset_button.webp',
    price: 4, useScene: 'combat', combatUse: 'tiboResetButton'
  });

  R.registerItem({
    name: 'Scissors', displayName: '剪刀', kind: 'consumable',
    description: '移除弃牌顶，露出上一张牌。', icon: ICON + 'scissors.webp',
    price: 3, useScene: 'combat', combatUse: 'scissors'
  });

  R.registerItem({
    name: 'Eraser', displayName: '橡皮', kind: 'consumable',
    description: '防御时抹除本次敌方技能，跳过防御出牌。', icon: ICON + 'eraser.webp',
    price: 6, useScene: 'combat', combatUse: 'eraser', defendOnly: true
  });

  R.registerItem({
    name: 'TemporaryBarrier', displayName: '临时壁垒', kind: 'consumable',
    description: '防御时，本次攻击最多造成2点伤害。', icon: ICON + 'temporary_barrier.webp',
    price: 4, useScene: 'combat', combatUse: 'temporaryBarrier', defendOnly: true
  });

  R.registerItem({
    name: 'ExecutionDagger', displayName: '处决匕首', kind: 'consumable',
    description: '处决生命不超过8的非Boss敌人。', icon: ICON + 'execution_dagger.webp',
    price: 4, useScene: 'combat', combatUse: 'executionDagger'
  });

  R.registerItem({
    name: 'ChargedBattery', displayName: '蓄电池', kind: 'consumable',
    description: '本回合直接弃牌时蓄电，下次进攻伤害+6。蓄电不可净化。', icon: ICON + 'charged_battery.webp',
    price: 5, useScene: 'combat', combatUse: 'chargedBattery'
  });

  R.registerItem({
    name: 'GasMask', displayName: '防毒面具', kind: 'consumable',
    description: '本房间内免疫新施加的负面状态。', icon: ICON + 'gas_mask.webp',
    price: 4, useScene: 'combat', combatUse: 'gasMask'
  });

  R.registerItem({
    name: 'ReversalPotion', displayName: '逆转药剂', kind: 'consumable',
    description: '清除自身负面状态，每层恢复1点生命，最多5点。', icon: ICON + 'reversal_potion.webp',
    price: 5, useScene: 'combat', combatUse: 'reversalPotion'
  });

  R.registerItem({
    name: 'StrongInjection', displayName: '强效针剂', kind: 'consumable',
    description: '选择自身一种可叠加的增益，增加2层。', icon: ICON + 'strong_injection.webp',
    price: 3, useScene: 'combat', combatUse: 'strongInjection'
  });

  R.registerItem({
    name: 'SoapBubble', displayName: '肥皂泡', kind: 'consumable',
    description: '清除双方所有状态。', icon: ICON + 'soap_bubble.webp',
    price: 3, useScene: 'combat', combatUse: 'soapBubble'
  });

  R.registerItem({
    name: 'YinYangDie', displayName: '阴阳骰子', kind: 'consumable',
    description: '将骰面翻转为13减去当前点数。', icon: ICON + 'yin_yang_die.webp',
    price: 3, useScene: 'combat', combatUse: 'yinYangDie', diceOnly: true
  });

  R.registerItem({
    name: 'TwinDice', displayName: '双子骰子', kind: 'consumable',
    description: '投两枚D12，任选其一。', icon: ICON + 'twin_dice.webp',
    price: 3, useScene: 'combat', combatUse: 'twinDice', diceOnly: true
  });

  R.registerItem({
    name: 'CursedDie', displayName: '诅咒骰子', kind: 'consumable',
    description: '令敌方重投一次，必须接受新结果。', icon: ICON + 'cursed_die.webp',
    price: 2, useScene: 'combat', combatUse: 'cursedDie', diceOnly: true
  });

  R.registerItem({
    name: 'MasterKey', displayName: '万能钥匙', kind: 'consumable',
    description: '免费打开当前选中的奖励房或铁匠铺。', icon: ICON + 'master_key.webp',
    price: 3, useScene: 'map', mapUse: 'masterKey'
  });

  R.registerItem({
    name: 'FoldingLadder', displayName: '折叠梯', kind: 'consumable',
    description: '点击未探索的房间直接进入，照常支付门费。', icon: ICON + 'folding_ladder.webp',
    price: 3, useScene: 'map', mapUse: 'foldingLadder'
  });

  R.registerItem({
    name: 'TreasureMap', displayName: '寻宝地图', kind: 'consumable',
    description: '重置本层已领取的奖励房，保留开门状态。', icon: ICON + 'treasure_map.webp',
    price: 3, useScene: 'map', mapUse: 'treasureMap'
  });

  R.registerItem({
    name: 'Portal', displayName: '传送门', kind: 'consumable',
    description: '跳过本层，进入下一层。第4层不可用。', icon: ICON + 'portal.webp',
    price: 8, useScene: 'map', mapUse: 'portal'
  });

  R.registerItem({
    name: 'RefreshCoupon', displayName: '刷新券', kind: 'consumable',
    description: '在商店或铁匠铺选择一个摊位免费刷新。', icon: ICON + 'refresh_coupon.webp',
    price: 2, useScene: 'map', mapUse: 'refreshCoupon'
  });

  R.registerItem({
    name: 'LuckyDie', displayName: '幸运骰子', kind: 'accessory',
    description: '每次战利品骰可重投一次，必须接受新结果。', icon: ICON + 'lucky_die.webp',
    price: 15, maxStacks: 1, beastTradeCost: ['wuneng', 'shui', 'shui', 'huo']
  });

  R.registerItem({
    name: 'MoneyPower', displayName: '钞能力', kind: 'accessory',
    description: '花费1金币恢复1点生命。', icon: ICON + 'money_power.webp',
    price: 15, maxStacks: 1, beastTradeCost: ['wuneng', 'ben', 'huo', 'shui']
  });

  R.registerItem({
    name: 'BloodWhetstone', displayName: '血色磨刀石', kind: 'accessory',
    description: '攻击修正时消耗3点生命，本次伤害+5。', icon: ICON + 'blood_whetstone.webp',
    price: 15, maxStacks: 1, beastTradeCost: ['cao', 'cao', 'huo', 'huo', 'ben']
  });

  R.registerItem({
    name: 'Arsonist', displayName: '纵火狂', kind: 'accessory',
    description: '每场战斗一次，对全场角色各造成5点伤害。', icon: ICON + 'arsonist.webp',
    price: 15, maxStacks: 1, beastTradeCost: ['huo', 'huo', 'huo', 'wuneng']
  });

  R.registerItem({
    name: 'ThornArmor', displayName: '反伤刺甲', kind: 'accessory',
    description: '受到技能攻击时自动反击1点伤害。', icon: ICON + 'thorn_armor.webp',
    price: 15, maxStacks: 1, beastTradeCost: ['cao', 'cao', 'cao', 'huo', 'ben']
  });

  R.registerItem({
    name: 'BanditMask', displayName: '悍匪头套', kind: 'accessory',
    description: '对商品投D12，1或12时免费拿走，每件商品限试一次。', icon: ICON + 'bandit_mask.webp',
    price: 15, maxStacks: 1, beastTradeCost: ['cao', 'cao', 'huo', 'shui', 'ben']
  });
})();
