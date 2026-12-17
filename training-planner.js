// 定向培养（Targeted Training）：只基于存档已有宝可梦，按“升满后最高胜率”给出搭配与培养缺口。
// 纯函数模块，不访问网络；页面与测试共用。
(function (root) {
  "use strict";
  const MODEL = root.POKECATCH_MODEL || {};
  const MEGA = new Set(MODEL.mega || []);
  const TIER_NAMES = ["普通", "罕见", "稀有", "传说", "至尊"];
  const APART_PAIRS = [
    [64601, 644], // 暗黑酋雷姆 <-> 捷克罗姆
    [64602, 643]  // 焰白酋雷姆 <-> 莱希拉姆
  ];
  const CANDY_GROUPS = [
    [282, 475], [112, 464], [221, 473], [356, 477],
    [134, 135, 136, 196, 197, 470, 471], [106, 107, 237], [80, 199]
  ];
  const CANDY_MAP = new Map();
  CANDY_GROUPS.forEach((grp, idx) => grp.forEach((id) => CANDY_MAP.set(id, `fam_${idx}`)));

  function baseOf(id) {
    const n = Number(id) || 0;
    if (n >= 90000) return 25;
    if (MEGA.has(n) || MODEL.megaStats?.[n]) return Math.floor((n - 70000) / 10);
    return n > 1000 ? Math.floor(n / 100) : n;
  }
  function candyFamily(id) {
    const base = baseOf(id);
    return CANDY_MAP.get(base) || `base_${base}`;
  }
  const clampLevel = (v) => Math.max(1, Math.min(100, Math.floor(Number(v) || 1)));
  const clampRank = (v) => Math.max(0, Math.min(5, Math.floor(Number(v) || 0)));

  // 与页面 isLegalTeamMember 一致：唯一 Mega、同种/糖果家族去重、互斥对、排除目标本体。
  function makeIsLegal(bossBaseId) {
    return (chosen, cand) => {
      if (chosen.some((m) => m.id === cand.id)) return false;
      if ((MEGA.has(cand.id) || MODEL.megaStats?.[cand.id]) && chosen.some((m) => MEGA.has(m.id) || MODEL.megaStats?.[m.id])) return false;
      const cb = baseOf(cand.id);
      if (bossBaseId && cb === bossBaseId) return false;
      const cf = candyFamily(cand.id);
      for (const m of chosen) {
        if (baseOf(m.id) === cb) return false;
        if (candyFamily(m.id) === cf) return false;
        for (const [a, b] of APART_PAIRS) {
          if ((m.id === a && cand.id === b) || (m.id === b && cand.id === a)) return false;
        }
      }
      return true;
    };
  }

  function currentScore(m) {
    const lv = clampLevel(m.level);
    const rk = clampRank(m.rank);
    const s = m.shiny ? 1 + Math.max(0, Math.min(0.2, Number(m.shinyBonus ?? 0.1))) : 1;
    return (lv + 2.5) * s * Math.pow(1.15, rk);
  }

  // 每种已拥有形态只保留一个“升满后上限最高、且最便宜”的个体：
  // 有异色优先用异色（上限 +10%~20%），同异色状态优先等级/阶数更高、加成更高的个体。
  function potentialCandidates(mons, opts = {}) {
    const infoOf = opts.info || (() => null);
    const nameOf = opts.nameOf || ((id) => `#${id}`);
    const groups = new Map();
    for (const raw of mons || []) {
      if (!raw || raw.id == null) continue;
      const id = Number(raw.id);
      if (!Number.isFinite(id)) continue;
      if (!infoOf(id)) continue;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(raw);
    }
    const out = [];
    for (const [id, list] of groups) {
      const info = infoOf(id);
      if (!info || !info.b) continue;
      const shinies = list.filter((m) => m.shiny);
      const normals = list.filter((m) => !m.shiny);
      const pool = shinies.length ? shinies : list;
      const pick = pool.slice().sort((a, b) =>
        (Number(b.shinyBonus) || 0) - (Number(a.shinyBonus) || 0) ||
        clampLevel(b.level) - clampLevel(a.level) ||
        clampRank(b.rank) - clampRank(a.rank)
      )[0];
      const bestNow = list.slice().sort((a, b) => currentScore(b) - currentScore(a))[0];
      const normalBest = normals.length
        ? normals.slice().sort((a, b) => currentScore(b) - currentScore(a))[0]
        : null;
      const shiny = Boolean(pick.shiny);
      const shinyBonus = shiny ? Math.max(0, Math.min(0.2, Number(pick.shinyBonus ?? 0.1))) : 0;
      const mainStat = info.b[1] >= info.b[3] ? "atk" : "spa";
      const target = { level: 100, rank: 5, shiny, shinyBonus, tastePct: 0.2, tasteStat: mainStat };
      out.push({
        id,
        name: nameOf(id),
        tier: info.l ? "传说" : (MEGA.has(id) ? "Mega" : "常规"),
        types: info.t || [],
        base: info.b,
        isMega: MEGA.has(id) || Boolean(MODEL.megaStats?.[id]),
        isLegend: Boolean(info.l),
        gemTier: MODEL.tiers?.[id] ?? MODEL.tiers?.[baseOf(id)] ?? 1,
        spec: { id, ...target },
        target,
        current: {
          pickUid: pick.uid ?? null,
          level: clampLevel(pick.level),
          rank: clampRank(pick.rank),
          shiny,
          shinyBonus,
          count: list.length,
          hasShiny: shinies.length > 0,
          maxLevel: Math.max(...list.map((m) => clampLevel(m.level))),
          maxRank: Math.max(...list.map((m) => clampRank(m.rank))),
          bestLevel: clampLevel(bestNow.level),
          bestRank: clampRank(bestNow.rank),
          bestShiny: Boolean(bestNow.shiny),
          normalBest: normalBest
            ? { level: clampLevel(normalBest.level), rank: clampRank(normalBest.rank) }
            : null
        },
        // 平铺字段，便于直接传给 sim-engine / 测试
        level: 100,
        rank: 5,
        shiny,
        shinyBonus,
        tastePct: 0.2,
        tasteStat: mainStat
      });
    }
    out.sort((a, b) => baseOf(a.id) - baseOf(b.id) || a.id - b.id);
    return out;
  }

  // 从当前阶数升到 R5 所需宝石数（R0→R5 共 15 颗）。
  function gemsNeededFrom(rank) {
    const r = clampRank(rank);
    return (5 * 6 - r * (r + 1)) / 2;
  }

  // 汇总推荐阵容的升阶缺口：按类型/阶级从库存里逐只扣减，避免同一颗宝石被多只重复计入。
  function summarizeGemNeeds(records, gems) {
    const pool = {};
    for (const [k, v] of Object.entries(gems || {})) pool[k] = Math.max(0, Number(v) || 0);
    const priceTable = MODEL.UNDERGROUND?.GEM_PRICE || [100, 170, 340, 1000, 5000];
    const perMon = {};
    const byTier = {};
    let totalNeed = 0, totalCovered = 0, totalMissing = 0, totalPrice = 0;
    for (const rec of records || []) {
      const tier = rec.gemTier ?? 1;
      const need = gemsNeededFrom(rec.current?.rank ?? 0);
      let remain = need, covered = 0;
      for (const type of rec.types || []) {
        const key = `${type}:${tier}`;
        if (remain <= 0) break;
        const take = Math.min(remain, pool[key] || 0);
        if (take > 0) {
          pool[key] -= take;
          remain -= take;
          covered += take;
        }
      }
      const missing = Math.max(0, need - covered);
      const unit = priceTable[tier] ?? 0;
      const price = tier === 4 ? 0 : missing * unit;
      perMon[rec.id] = { tier, need, covered, missing, price };
      if (!byTier[tier]) byTier[tier] = { tier, name: TIER_NAMES[tier] || `T${tier}`, unit, need: 0, covered: 0, missing: 0, price: 0 };
      byTier[tier].need += need;
      byTier[tier].covered += covered;
      byTier[tier].missing += missing;
      byTier[tier].price += price;
      totalNeed += need;
      totalCovered += covered;
      totalMissing += missing;
      totalPrice += price;
    }
    return {
      perMon,
      byTier: Object.values(byTier).sort((a, b) => a.tier - b.tier),
      total: { need: totalNeed, covered: totalCovered, missing: totalMissing, price: totalPrice }
    };
  }

  root.POKECATCH_TRAINING = {
    TIER_NAMES,
    baseOf,
    candyFamily,
    makeIsLegal,
    potentialCandidates,
    gemsNeededFrom,
    summarizeGemNeeds
  };
})(typeof window !== "undefined" ? window : globalThis);
