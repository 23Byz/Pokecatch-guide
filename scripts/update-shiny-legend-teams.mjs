// Compute recommended 6-mon teams for the post-Elite-V shiny legendary challenge
// (tier 6 in sim-engine.js) and store them in edison-extra-data.js bossVariants["6"].
//
// Usage: node scripts/update-shiny-legend-teams.mjs
//
// Rules modelled from public client v0.6.252:
//   - Chroma battle unlocks after clearing Elite V (tier 5).
//   - Enemy is shiny (+10% to all stats) and uses ELITE_CHROMA[boss] = [hp, power]
//     on top of the Elite V HP/power multipliers; same Elite V resist/hurt tier.
//   - After victory, each Ultra Ball has a 1% capture chance, with no berry bonus
//     and no pity counter (capture is outside the team simulation).
// Two stored variants per boss:
//   - 稳刷推荐: Lv.100 R5, +20% main-stat taste, non-legendary members may be shiny
//   - 零闪方案: Lv.100 R5, +20% main-stat taste, no shiny members
// Legality mirrors the page: 1 Mega/team, unique base species & candy family,
// TEAM_APART pairs (Reshiram/White Kyurem, Zekrom/Black Kyurem), boss species excluded.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const model = require(path.join(root, 'model-data.js'));
const engine = require(path.join(root, 'sim-engine.js'));

const data = {};
new Function('window', fs.readFileSync(path.join(root, 'data.js'), 'utf8'))(data);
const guideData = data.POKECATCH_GUIDE_DATA;

const extra = {};
new Function('window', fs.readFileSync(path.join(root, 'edison-extra-data.js'), 'utf8'))(extra);
const EXTRA = extra.POKECATCH_EDISON_EXTRA;

const edisonSandbox = {};
new Function('window', fs.readFileSync(path.join(root, 'edison-data.js'), 'utf8'))(edisonSandbox);
const monoDex = edisonSandbox.POKECATCH_EDISON_DATA.monDex || {};

const gmSandbox = { POKECATCH_MODEL: model, POKECATCH_SIM_ENGINE: engine };
new Function('window', fs.readFileSync(path.join(root, 'guide-models.js'), 'utf8'))(gmSandbox);
const megaRoster = gmSandbox.GuideModels.optimizerMegaRoster();

const megaSet = new Set(model.mega.map(Number));
const baseOf = (id) => (megaSet.has(id) ? Math.floor((id - 70000) / 10) : id >= 1000 ? Math.floor(id / 100) : id);
const TEAM_APART = [[64601, 644], [64602, 643]];
const CANDY_FAMILY_GROUPS = [
  [282, 475], [112, 464], [221, 473], [356, 477],
  [134, 135, 136, 196, 197, 470, 471], [106, 107, 237], [80, 199],
];
const familyMap = new Map();
CANDY_FAMILY_GROUPS.forEach((grp, idx) => grp.forEach((id) => familyMap.set(id, idx)));
const isApart = (a, b) => TEAM_APART.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
const sameFamily = (a, b) => {
  const fa = familyMap.get(baseOf(a));
  const fb = familyMap.get(baseOf(b));
  return fa !== undefined && fa === fb;
};
const isLegalForBoss = (bossBaseId) => (team, cand) => {
  const cb = baseOf(cand.id);
  if (cb === bossBaseId) return false;
  for (const t of team) {
    if (baseOf(t.id) === cb) return false;
    if (isApart(t.id, cand.id)) return false;
    if (sameFamily(t.id, cand.id)) return false;
  }
  return true;
};

const nameOf = (id, rosterEntry) => rosterEntry?.name || EXTRA.pokeMeta?.[id]?.n || `#${id}`;
const candidates = [];
const seen = new Set();
const addCandidate = (entry) => {
  if (!entry || !entry.id || seen.has(entry.id)) return;
  if (!Array.isArray(entry.base) || entry.base.length < 6 || !engine.hasMon(entry.id)) return;
  seen.add(entry.id);
  candidates.push(entry);
};
for (const m of guideData.optimizerRoster || []) {
  addCandidate({ id: m.id, name: m.name, tier: m.tier || '常规', base: m.base });
}
// Also use every resolved monDex entry that carries a legal move list; these can be
// resolved back by app.js resolveEdisonMon() (monDex fallback with moves).
for (const [idStr, v] of Object.entries(monoDex)) {
  const id = Number(idStr);
  if (!v || !Array.isArray(v.m) || !v.m.length || !Array.isArray(v.b) || !Array.isArray(v.t)) continue;
  addCandidate({ id, name: v.n || nameOf(id), tier: v.r || '常规', base: v.b });
}
for (const m of megaRoster) {
  addCandidate({ id: m.id, name: nameOf(m.id), tier: m.tier === '传说' ? '传说' : 'Mega', base: m.base });
}

const calcCost = (rank, shiny, tier, tasteMult) => {
  const gemCost = tier === '传说' ? 1000 : tier === '平民' ? 100 : 340;
  const shinyAdd = tier === '传说' ? 0 : (shiny ? 1 : 0);
  const tasteCount = tasteMult >= 1.19 ? 17 : tasteMult >= 1.09 ? 1 : 0;
  return 10 * rank * gemCost + 1200 * shinyAdd + (tasteCount === 0 ? 0 : 20 + 6 * (tasteCount - 1));
};

function buildVariant(bossId, bossBaseId, mode, tag) {
  const specs = candidates.map((c) => {
    const legend = c.tier === '传说';
    const shiny = mode === 'shiny' && !legend;
    const mainStat = c.base[1] >= c.base[3] ? 'atk' : 'spa';
    return {
      id: c.id, level: 100, rank: 5, shiny, shinyBonus: 0.1,
      tastePct: 0.2, tasteStat: mainStat,
      _c: c, _mainStat: mainStat,
    };
  });
  const res = engine.optimizeBossSquad(bossId, 6, specs, {
    maxLeg: 1,
    isLegal: isLegalForBoss(bossBaseId),
  });
  if (!res || !res.squad || !res.squad.length || !res.sim) return null;
  const squad = res.squad.map((sp) => {
    const c = sp._c;
    const legend = c.tier === '传说';
    const tasteZh = sp._mainStat === 'atk' ? '辣+20%' : '涩+20%';
    const shiny = mode === 'shiny' && !legend;
    const build = `${shiny ? '闪·' : ''}${tasteZh}·R5`;
    return { c, sp, legend, shiny, build, cost: calcCost(5, shiny, c.tier, 1.2) };
  });
  const ids = squad.map((x) => x.c.id);
  const names = squad.map((x) => x.c.name);
  const builds = squad.map((x) => x.build);
  const cost = squad.reduce((sum, x) => sum + x.cost, 0);
  const shinyCount = squad.filter((x) => x.shiny).length;
  const legCount = squad.filter((x) => x.legend).length;
  const tasteCount = squad.length;
  const summary = `全员 R5 满配 · 共 ${squad.length * 5} 阶宝石(${legCount * 5}传说阶) · ${shinyCount} 闪 · ${tasteCount} 口味(+20%) · ${legCount} 传说${res.sim.winRate >= 85 ? ' · 稳健' : ''}`;
  return {
    tier: 'R5',
    wr: Math.round(res.sim.winRate),
    turns: Number((res.sim.avgTurns || 0).toFixed(1)),
    cost,
    summary,
    tag,
    ids,
    names,
    builds,
  };
}

const bossIds = guideData.bossProfiles.map((b) => b.id).filter((id) => !megaSet.has(id));
const missing = [];
const report = [];
for (const bossId of bossIds) {
  const boss = guideData.bossProfiles.find((b) => b.id === bossId);
  if (!boss) { missing.push(bossId); continue; }
  const bossBaseId = baseOf(bossId);
  const variants = [];
  for (const [mode, tag] of [['shiny', '稳刷推荐'], ['noshiny', '零闪方案']]) {
    const v = buildVariant(bossId, bossBaseId, mode, tag);
    // Keep 稳刷推荐 always; only store the no-shiny plan when it is actually viable
    // (skipping sub-50% lineups avoids presenting a losing team as a recommendation).
    if (v && mode === 'noshiny' && v.wr < 50) continue;
    if (v) variants.push(v);
    else report.push(`  ! ${bossId} ${tag} no result`);
  }
  if (!variants.length) { missing.push(bossId); continue; }
  const minCost = Math.min(...variants.map((v) => v.cost));
  EXTRA.bossVariants[bossId] ||= {};
  EXTRA.bossVariants[bossId]['6'] = { minTier: 'R5 满配', minCost, variants };
  report.push(`${bossId} ${boss.name.split(' (')[0]}: ${variants.map((v) => `${v.tag} ${v.wr}%/${v.turns}回 ${v.ids.join(',')}`).join(' | ')}`);
}

// Stable minified write-back (same prefix/format as the source file).
fs.writeFileSync(path.join(root, 'edison-extra-data.js'), 'window.POKECATCH_EDISON_EXTRA = ' + JSON.stringify(EXTRA) + ';\n');
console.log(report.join('\n'));
console.log(`\nUpdated ${bossIds.length} bosses' tier-6 shiny variants. Missing: ${missing.length ? missing.join(',') : 'none'}`);
