/**
 * 冒险图鉴文案 —— 与 adventure/guide/castle.md、forest.md、ocean.md 对齐。
 * AdventureStageGuide: Stage 强化
 * AdventureMonsterNotes: 出现条件 / 被动 / 特殊说明
 */
(function () {
  window.AdventureStageGuide = {
  "VolcanoSalamander": [
    { "stage": "2", "text": "生命上限 +6（24）" },
    { "stage": "3", "text": "进攻技能伤害 +1" },
    { "stage": "4", "text": "防御格挡 +1" }
  ],
  "VolcanoCrab": [
    { "stage": "2", "text": "生命上限 +5（25）" },
    { "stage": "3", "text": "进攻技能伤害 +1" },
    { "stage": "4", "text": "防御格挡 +1" }
  ],
  "VolcanoAshWolf": [
    { "stage": "2", "text": "生命上限 +6（24）" },
    { "stage": "3", "text": "进攻技能伤害 +1" },
    { "stage": "4", "text": "防御额外施加[炙热]" }
  ],
  "VolcanoObsidianBoar": [
    { "stage": "2", "text": "生命上限 +5（25）" },
    { "stage": "3", "text": "进攻技能伤害 < 3 时变为不可防御" },
    { "stage": "4", "text": "防御格挡 +1" }
  ],
  "VolcanoCinderBadger": [
    { "stage": "2", "text": "生命上限 +6（24）" },
    { "stage": "3", "text": "进攻技能伤害 +1" },
    { "stage": "4", "text": "防御格挡 +1" }
  ],
  "VolcanoObsidianArmadillo": [
    { "stage": "4", "text": "防御改为格挡对手攻击牌面点数🛡️" }
  ],
  "VolcanoBasaltCentipede": [
    { "stage": "4", "text": "防御反击 +1，格挡 +1" }
  ],
  "VolcanoMagmaSlug": [
    { "stage": "2", "text": "生命上限 +5（25）" },
    { "stage": "3", "text": "进攻技能伤害 +1" },
    { "stage": "4", "text": "牌库顶判定由怪物点数 > 玩家改为 ≥ 玩家" }
  ],
  "VolcanoSulfurWeasel": [
    { "stage": "3", "text": "自身有[硬化]时，进攻 1/2 变为不可防御" },
    { "stage": "4", "text": "防御额外施加 1 层[灼伤]（累计 2 层）" }
  ],
  "VolcanoFlameLion": [
    { "stage": "2", "text": "生命上限 +10（40）" },
    { "stage": "3", "text": "进攻伤害 +1" },
    { "stage": "4", "text": "防御格挡 +1（变为 4🛡️）；0 牌额外施加 2 层[灼伤]" }
  ],
  "VolcanoMagmaRhino": [
    { "stage": "2", "text": "生命上限 +5（40）" },
    { "stage": "3", "text": "进攻伤害 +1" },
    { "stage": "4", "text": "防御 0 固定反击 2🗡️" }
  ],
  "VolcanoCinderPhoenix": [
    { "stage": "4", "text": "防御额外回复2点生命，防御1、2反击伤害+1" }
  ],
  "FrozenMammoth": [
    { "stage": "2", "text": "生命上限 +5（40）" },
    { "stage": "3", "text": "所有进攻伤害 +1" },
    { "stage": "4", "text": "防御额外回复1点生命" }
  ],
  "CastleGhost": [
    {
      "stage": "4",
      "text": "防御骰投出 1-6 即可触发免疫"
    }
  ],
  "CastleFirefly": [
    {
      "stage": "2",
      "text": "生命上限 +5（20）"
    },
    {
      "stage": "3",
      "text": "所有进攻伤害 +1"
    },
    {
      "stage": "4",
      "text": "格挡量改为1加玩家当前消耗道具数"
    }
  ],
  "CastleWolf": [
    {
      "stage": "2",
      "text": "生命上限 +6（24）"
    },
    {
      "stage": "3",
      "text": "所有伤害 +1"
    },
    {
      "stage": "4",
      "text": "格挡 +1"
    }
  ],
  "CastleFox": [
    {
      "stage": "2",
      "text": "生命上限 +5（20）"
    },
    {
      "stage": "3",
      "text": "1/2 牌伤害 +1"
    },
    {
      "stage": "4",
      "text": "恢复生命改为 3 点"
    }
  ],
  "CastleBear": [
    {
      "stage": "2",
      "text": "生命上限 +5（25）"
    },
    {
      "stage": "3",
      "text": "1/2 牌伤害 +1，3/4 牌伤害 +2"
    },
    {
      "stage": "4",
      "text": "防御时增加 **反击 1 点** 伤害"
    }
  ],
  "CastleTiger": [
    {
      "stage": "2",
      "text": "生命上限 +6（24）"
    },
    {
      "stage": "3",
      "text": "1/2 牌伤害变为 **不可防御**"
    },
    {
      "stage": "4",
      "text": "反击伤害 +1"
    }
  ],
  "CastleCrow": [
    {
      "stage": "2",
      "text": "生命上限 +5（23）"
    },
    {
      "stage": "3",
      "text": "所有伤害 +1"
    },
    {
      "stage": "4",
      "text": "打出 1/2 牌防御时获得 1 层[飞翔]"
    }
  ],
  "CastleBat": [
    {
      "stage": "4",
      "text": "格挡 +1（至多 3 点）"
    }
  ],
  "DungeonGoblin": [
    {
      "stage": "4",
      "text": "防御额外恢复 1 点，反击 +1"
    }
  ],
  "CastleChameleon": [
    {
      "stage": "2",
      "text": "生命上限 +5（40）"
    },
    {
      "stage": "3",
      "text": "进攻伤害 +1"
    },
    {
      "stage": "4",
      "text": "防御 1/2 恢复生命 +1（变为 3）"
    }
  ],
  "CastleEagle": [
    {
      "stage": "2",
      "text": "生命上限 +10（40）"
    },
    {
      "stage": "3",
      "text": "所有伤害 +1"
    },
    {
      "stage": "4",
      "text": "反击伤害 +1"
    }
  ],
  "CastleGargoyle": [
    {
      "stage": "4",
      "text": "防御 1/2 牌额外反击 **1** 点伤害"
    }
  ],
  "ForestMonkey": [
    {
      "stage": "2",
      "text": "生命上限 +5（20）"
    },
    {
      "stage": "3",
      "text": "所有伤害 +1"
    },
    {
      "stage": "4",
      "text": "防御恢复 +1"
    }
  ],
  "ForestDeer": [
    {
      "stage": "2",
      "text": "生命上限 +6（24）"
    },
    {
      "stage": "3",
      "text": "所有伤害 +1"
    },
    {
      "stage": "4",
      "text": "格挡 +1"
    }
  ],
  "ForestLeech": [
    {
      "stage": "2",
      "text": "生命上限 +5（20）"
    },
    {
      "stage": "3",
      "text": "进攻伤害 / 吸血 +1"
    },
    {
      "stage": "4",
      "text": "防御恢复 +1"
    }
  ],
  "ForestCrocodile": [
    {
      "stage": "2",
      "text": "生命上限 +6（24）"
    },
    {
      "stage": "3",
      "text": "所有伤害 +1"
    },
    {
      "stage": "4",
      "text": "防御额外施加 1 层[流血]"
    }
  ],
  "ForestDendrobatidFrog": [{"stage": "4", "text": "防御恢复2❤️"}],
  "ForestLadybug": [
    {
      "stage": "2",
      "text": "生命上限 +5（20）"
    },
    {
      "stage": "3",
      "text": "所有伤害 +1"
    },
    {
      "stage": "4",
      "text": "格挡 +1"
    }
  ],
  "ForestCapybara": [{"stage": "4", "text": "将超过1点的伤害降低为1点"}],
  "ForestRafflesia": [
    {
      "stage": "2",
      "text": "生命上限 +5（20）"
    },
    {
      "stage": "3",
      "text": "全体友方恢复 +1"
    },
    {
      "stage": "4",
      "text": "防御恢复 +1"
    }
  ],
  "ForestPiranha": [{"stage": "4", "text": "防御恢复1❤️，额外施加1层[流血]"}],
  "ForestPanda": [
    {
      "stage": "2",
      "text": "生命上限 +5（40）"
    },
    {
      "stage": "3",
      "text": "进攻伤害 +1"
    },
    {
      "stage": "4",
      "text": "格挡 +1"
    }
  ],
  "ForestPython": [
    {
      "stage": "2",
      "text": "生命上限 +10（40）"
    },
    {
      "stage": "3",
      "text": "进攻 1/2/0 伤害 +1（3/4 倍率不变）"
    },
    {
      "stage": "4",
      "text": "防御额外恢复1❤️"
    }
  ],
  "ForestDryad": [{"stage": "4", "text": "防御额外反击1🗡️"}],
  "FrozenOceanLynx": [
    {
      "stage": "2",
      "text": "生命上限 +6（24）"
    },
    {
      "stage": "3",
      "text": "所有伤害 +1"
    },
    {
      "stage": "4",
      "text": "格挡与反击各 +1"
    }
  ],
  "FrozenWhale": [
    {
      "stage": "2",
      "text": "生命上限 +5（25）"
    },
    {
      "stage": "3",
      "text": "所有进攻伤害 +1"
    },
    {
      "stage": "4",
      "text": "防御反击 +1"
    }
  ],
  "FrozenOceanShark": [
    {
      "stage": "4",
      "text": "防御时额外防御 2🛡️"
    }
  ],
  "FrozenOceanSeal": [
    {
      "stage": "2",
      "text": "生命上限 +6（24）"
    },
    {
      "stage": "3",
      "text": "所有进攻施加[冷冻]"
    },
    {
      "stage": "4",
      "text": "防御2免疫所有伤害（仍反击相同点伤害）"
    }
  ],
  "FrozenPolarBear": [
    {
      "stage": "2",
      "text": "生命上限 +5（25）"
    },
    {
      "stage": "3",
      "text": "3/4 进攻流血改为 2 层"
    },
    {
      "stage": "4",
      "text": "格挡 +1"
    }
  ],
  "FrozenOrca": [
    {
      "stage": "2",
      "text": "生命上限 +5（40）"
    },
    {
      "stage": "3",
      "text": "所有进攻伤害 +1"
    },
    {
      "stage": "4",
      "text": "防御 0 额外免疫所有伤害（仍反击相同伤害）"
    }
  ],
  "DesertBison": [
    {
      "stage": "2",
      "text": "生命上限 +5（25）"
    },
    {
      "stage": "3",
      "text": "进攻 1/2：先施加[流血]，再造成 3×[流血]层数伤害"
    },
    {
      "stage": "4",
      "text": "防御施加[流血]层数 +1，反击伤害 +1"
    }
  ],
  "DesertCamel": [{"stage": "4", "text": "防御 1/2 额外施加1层[荆棘]"}],
  "DesertLizard": [{"stage": "4", "text": "防御1、2格挡+1，额外反击1点伤害"}],
  "DesertSandworm": [
    {
      "stage": "2",
      "text": "生命上限 +5（25）"
    },
    {
      "stage": "3",
      "text": "进攻技能伤害 +1"
    },
    {
      "stage": "4",
      "text": "防御额外恢复 2 生命"
    }
  ],
  "DesertScarab": [
    {
      "stage": "2",
      "text": "生命上限 +6（24）"
    },
    {
      "stage": "3",
      "text": "进攻技能伤害 +1"
    },
    {
      "stage": "4",
      "text": "防御额外反击 1点伤害"
    }
  ],
  "DesertScorpion": [
    {
      "stage": "2",
      "text": "生命上限 +5（20）"
    },
    {
      "stage": "3",
      "text": "进攻技能伤害 +1"
    },
    {
      "stage": "4",
      "text": "防御额外吸取1点生命"
    }
  ],
  "DesertViper": [
    { "stage": "2", "text": "生命上限 +5（25）" },
    { "stage": "3", "text": "进攻 3/4 吸取 +1" },
    { "stage": "4", "text": "防御施加[中毒]层数 +1" }
  ],
  "DesertAntlion": [{"stage": "4", "text": "防御额外反击2点[伤害]"}],
  "DesertVulture": [
    {
      "stage": "2",
      "text": "生命上限 +5（25）"
    },
    {
      "stage": "3",
      "text": "进攻技能伤害 +1"
    },
    {
      "stage": "4",
      "text": "防御反击 +1"
    }
  ],
  "Anubis": [{"stage": "4", "text": "防御恢复 +1"}],
  "DesertHyena": [
    {
      "stage": "2",
      "text": "生命上限 +5（40）"
    },
    {
      "stage": "3",
      "text": "进攻技能牌为🟡时不可防御（不消耗暴击）"
    },
    {
      "stage": "4",
      "text": "防御恢复 1❤️"
    }
  ],
  "DesertSobek": [
    {
      "stage": "2",
      "text": "生命上限 +10（40）"
    },
    {
      "stage": "3",
      "text": "所有进攻伤害 +1"
    },
    {
      "stage": "4",
      "text": "防御技能牌指定为🟢时额外获得[茂盛]"
    }
  ],
  "FrozenOceanSnowyOwl": [
    {
      "stage": "2",
      "text": "生命上限 +5（25）"
    },
    {
      "stage": "3",
      "text": "所有伤害 +1"
    },
    {
      "stage": "4",
      "text": "格挡 +1"
    }
  ],
  "FrozenOceanSamoyed": [
    {
      "stage": "2",
      "text": "生命上限 +6（24）"
    },
    {
      "stage": "3",
      "text": "进攻 1/2 变为不可防御"
    },
    {
      "stage": "4",
      "text": "防御回复量提高到2点生命"
    }
  ],
  "FrozenOceanTubeWorm": [
    {
      "stage": "4",
      "text": "防御额外反击2点伤害"
    }
  ],
  "FrozenOceanOctopus": [{ "stage": "4", "text": "防御1/2回复量提高到3点生命" }],
  "FrozenKraken": [{ "stage": "4", "text": "防御时额外回复1点生命" }]
};
  window.AdventureMonsterNotes = {
  "VolcanoFlameLion": [],
  "VolcanoMagmaRhino": [],
  "VolcanoCinderBadger": [
    { "title": "被动", "lines": ["免疫[中毒]造成的伤害，但仍可被施加并保留[中毒]标记"] }
  ],
  "VolcanoObsidianArmadillo": [
    { "title": "出现条件", "lines": ["从 Stage 2 开始有几率出现"] }
  ],
  "VolcanoBasaltCentipede": [
    { "title": "被动", "lines": ["手牌上限为 3 张"] }
  ],
  "VolcanoMagmaSlug": [
    { "title": "防御判定", "lines": ["怪物和玩家分别翻开各自牌库顶1张牌；仅显示点数进行判定，判定后卡牌放回各自牌库顶。无点数牌按0点。"] }
  ],
  "VolcanoSulfurWeasel": [
    { "title": "出现条件", "lines": ["从 Stage 2 开始有几率出现"] }
  ],
  "VolcanoCinderPhoenix": [
    {
      "title": "出现条件",
      "lines": [
        "仅在 Stage 3/4 Boss 池中出现"
      ]
    },
    {
      "title": "被动",
      "lines": [
        "进攻开始之前，若自身没有任何[飞翔]，获得 1 层[飞翔]",
        "第一次生命值降至0时，恢复至15❤️，手牌补至4张；手牌上限仍为3"
      ]
    }
  ],
  "FrozenMammoth": [],
  "CastleGhost": [
    { "title": "出现条件", "lines": ["第3、4层精英房"] },
    { "title": "进攻3、4", "lines": ["只看出牌后剩下的手牌。恰好剩1张魔法牌时按0点算，造成5点伤害。"] }
  ],
  "CastleFirefly": [{ "title": "防御1、2", "lines": ["只计算玩家携带的消耗道具，不计配饰、手牌或空格。道具数除以2后向上取整。"] }],
  "CastleWolf": [],
  "CastleFox": [],
  "CastleBear": [],
  "CastleTiger": [
    {
      "title": "被动",
      "lines": [
        "先手攻击：战斗开始时虎先行进攻，玩家不补起始手牌"
      ]
    }
  ],
  "CastleCrow": [],
  "CastleBat": [],
  "DungeonGoblin": [
    {
      "title": "出现条件",
      "lines": [
        "仅从 Stage 2 开始出现"
      ]
    },
    {
      "title": "被动",
      "lines": [
        "哥布林在进攻阶段打出数字 **1** 卡牌时触发：",
        "**Stage 3/4**：玩家损失 **2** 金币"
      ]
    }
  ],
  "CastleChameleon": [
    {
      "title": "中毒（新负面）",
      "lines": [
        "堆叠上限 **2**",
        "持有中毒时，**进攻回合开始前**受到等同于中毒层数的伤害",
        "层数不随时间自然减少（持续），可用净化移除"
      ]
    },
    {
      "title": "击败奖励",
      "lines": [
        "战胜 Boss 后进入下一层时玩家额外恢复 **10** 点生命"
      ]
    }
  ],
  "CastleEagle": [
    {
      "title": "被动",
      "lines": [
        "Boss **进攻开始之前**，对玩家施加 **1** 层流血。"
      ]
    },
    {
      "title": "飞翔（正面 buff）",
      "lines": [
        "上限 **2** 层",
        "被攻击时花费 **1** 层尝试躲避伤害，成功率 **1/2**",
        "失败后可再花费 1 层继续尝试",
        "与守护用于同一次伤害时 **只能二选一**",
        "只能躲避伤害，**不能**躲避本次攻击附带的 buff（道具闪避可以）",
        "怪物持有飞翔时，受到攻击会优先尝试飞翔躲避，再考虑守护"
      ]
    }
  ],
  "CastleGargoyle": [
    {
      "title": "出现条件",
      "lines": [
        "仅在 Stage 3/4 Boss 池中出现"
      ]
    }
  ],
  "ForestMonkey": [],
  "ForestDeer": [
    {
      "title": "被动",
      "lines": [
        "先手攻击：战斗开始时先行进攻，玩家不补起始手牌"
      ]
    },
    {
      "title": "茂盛",
      "lines": [
        "[茂盛]：正面 buff，每有 1 层[茂盛]，进攻开始前恢复 1 点生命，上限 2 层"
      ]
    }
  ],
  "ForestLeech": [
    {
      "title": "寄生",
      "lines": [
        "[寄生]：正面 buff，上限 1。在自己进攻开始前，吸取对手 **1** 点生命（不可减免）"
      ]
    }
  ],
  "ForestCrocodile": [],
  "ForestDendrobatidFrog": [{"title":"出现条件","lines":["仅在 Stage 3/4 精英房出现"]}],
  "ForestLadybug": [
    {
      "title": "被动",
      "lines": [
        "开局获得1层[茂盛]"
      ]
    }
  ],
  "ForestCapybara": [
    {
      "title": "被动",
      "lines": [
        "手牌上限为 3 张"
      ]
    }
  ],
  "ForestRafflesia": [
    {
      "title": "被动",
      "lines": [
        "无进攻阶段，手牌上限为 3 张。每回合自动跳过进攻，跳过后玩家获得 1 层[中毒]。可用 3/4/5 牌防御（白 5 无效果）。"
      ]
    }
  ],
  "ForestPiranha": [
    {
      "title": "出现条件",
      "lines": [
        "仅在 Stage 3/4 精英房出现"
      ]
    }
  ],
  "ForestPanda": [],
  "ForestPython": [{ "title": "进攻3、4和0", "lines": ["先施加[中毒]，再按玩家的总层数计伤，最多算2层。第3层起，0牌在乘算后再加1点伤害。"] }],
  "ForestDryad": [
    {
      "title": "出现条件",
      "lines": [
        "仅从 Stage 2 开始出现"
      ]
    }
  ],
  "FrozenOceanLynx": [
    {
      "title": "冰封",
      "lines": [
        "[冰封]：负面 buff，上限 3。下次补牌时少补 1 张，随后移除 1 层"
      ]
    }
  ],
  "FrozenOceanShark": [
    {
      "title": "出现条件",
      "lines": [
        "精英房遭遇（Stage 3 起）"
      ]
    }
  ],
  "FrozenWhale": [{ "title": "进攻3、4", "lines": ["伤害也会击中怪物队友，但只有玩家会在防御结束后被施加[失温]。"] }],
  "FrozenOceanSeal": [
    {
      "title": "抽牌展示",
      "lines": [
        "进攻1、2翻开怪物牌库顶牌。数字牌造成点数加2的伤害，魔法牌不造成伤害。",
        "数字牌放入怪物弃牌库，魔法牌收入手牌。防御2按[守护]和[飞翔]结算前的伤害反击。"
      ]
    }
  ],
  "FrozenPolarBear": [
    {
      "title": "状态总层数",
      "lines": [
        "进攻1、2按玩家的正负状态层数之和造成伤害。",
        "计入灼伤、冷冻、流血、中毒、致盲、冰封、守护、飞翔、暴击、茂盛、寄生、定时炸弹、失温、潜水、嗜血和各色混沌。"
      ]
    }
  ],
  "FrozenOrca": [{ "title": "0牌", "lines": ["进攻先施加[流血]，再按玩家的[流血]层数计算，最多算3层。防御按[守护]和[飞翔]结算前的伤害反击。"] }],
  "DesertBison": [],
  "DesertCamel": [
    {
      "title": "被动",
      "lines": [
        "先手攻击：战斗开始时骆驼先行进攻，玩家不补起始手牌"
      ]
    }
  ],
  "DesertLizard": [{"title":"被动","lines":["防御打出0时立即脱离战斗，无奖励，房间标记已探索"]}],
  "DesertSandworm": [],
  "DesertScarab": [],
  "DesertScorpion": [],
  "DesertViper": [],
  "DesertAntlion": [{ "title": "出现条件", "lines": ["仅从 Stage 3 开始出现在精英房"] }],
  "DesertVulture": [],
  "Anubis": [
    {
      "title": "出现条件",
      "lines": [
        "仅从 Stage 3 开始出现"
      ]
    }
  ],
  "DesertHyena": [
    {
      "title": "被动",
      "lines": [
        "进入防御阶段时掷一次骰子，确定[嘲弄]颜色。本阶段该色进攻无效，怪物开始进攻时清除印记。",
        "骰点1至3为红，4至6为黄，7至9为蓝，10至12为绿。牌面底色标出失效颜色。"
      ]
    }
  ],
  "DesertSobek": [
    {
      "title": "被动",
      "lines": [
        "受到致命伤害时，若有[茂盛]，触发[丰饶]，清空自身状态并复活至10点生命。重新获得[茂盛]后可再次触发。"
      ]
    }
  ],
  "FrozenOceanSnowyOwl": [],
  "FrozenOceanSamoyed": [
    {
      "title": "被动",
      "lines": [
        "免疫[失温]与[冷冻]。进攻3、4时若玩家没有手牌，跳过弃牌步骤，伤害不变。"
      ]
    }
  ],
  "FrozenOceanTubeWorm": [
    { "title": "出现条件", "lines": ["第3、4层精英房"] },
    {
      "title": "被动",
      "lines": [
        "手牌上限为 3 张"
      ]
    }
  ],
  "FrozenOceanOctopus": [
    { "title": "进攻1、2", "lines": ["翻开玩家牌库顶牌。彩色牌放回玩家牌库底，黑牌和白牌放入玩家弃牌库。"] }
  ],
  "FrozenKraken": [
    { "title": "出现条件", "lines": ["第3、4层首领房"] },
    { "title": "进攻1、2", "lines": ["翻开玩家牌库顶牌。彩色数字牌按点数计伤，黑白牌和无点数牌按0点算。", "伤害大于0时放回牌库底；为0时弃掉判定牌，跳过防御，克拉肯获得[潜水]并对玩家施加[冰封]。"] },
    { "title": "0牌", "lines": ["进攻按自身清除的负面状态层数加伤。防御按[守护]和[飞翔]结算前的伤害反击，再由玩家自选弃牌。"] }
  ]
};
})();
