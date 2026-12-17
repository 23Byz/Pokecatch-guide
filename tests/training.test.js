const test = require("node:test");
const assert = require("node:assert/strict");
global.window = global;
global.POKECATCH_MODEL = require("../model-data.js");
const engine = require("../sim-engine.js");
require("../dex-data.js");
require("../guide-models.js");
require("../training-planner.js");
const guide = global.GuideModels;
const T = global.POKECATCH_TRAINING;
const regions = global.POKECATCH_DEX_DATA.regions;

test("owned collection includes team, daycare (pension) and underground slots without uid duplicates", () => {
  const save = {
    mons: [
      { uid: "a", id: 25, level: 50, rank: 1 },
      { uid: "b", id: 6, level: 100, rank: 5 }
    ],
    team: ["b"],
    pension: { mons: [{ mon: { uid: "p", id: 149, level: 80, rank: 2, shiny: true } }], eggs: [] },
    under: {
      slots: [
        { mons: [{ uid: "u", id: 448, level: 70, rank: 1 }, { uid: "a", id: 25, level: 50, rank: 1 }] }
      ]
    },
    dex: { 25: {}, 6: {}, 149: { shiny: 1 }, 448: {} }
  };
  const owned = guide.allOwnedMons(save);
  assert.deepEqual(owned.map((m) => m.id), [25, 6, 149, 448]);
  const col = guide.collection(save, regions);
  assert.equal(col.mons.length, 4);
  assert.ok(col.ownedById.has(149), "pension mon should count as owned");
  assert.ok(col.ownedById.has(448), "underground slot mon should count as owned");
  assert.ok(col.ownedById.get(6).maxLevel === 100);
});

test("potential candidates max out owned mons and prefer owned shiny ceiling", () => {
  const mons = [
    { uid: "a", id: 6, level: 80, rank: 2, shiny: false },
    { uid: "b", id: 6, level: 40, rank: 4, shiny: true, shinyBonus: 0.1 },
    { uid: "c", id: 25, level: 100, rank: 5, shiny: false }
  ];
  const cands = T.potentialCandidates(mons, { info: (id) => engine.monInfo(id), nameOf: (id) => `m${id}` });
  assert.equal(cands.length, 2);
  const c6 = cands.find((c) => c.id === 6);
  assert.equal(c6.spec.level, 100);
  assert.equal(c6.spec.rank, 5);
  assert.equal(c6.spec.shiny, true);
  assert.equal(c6.spec.shinyBonus, 0.1);
  assert.equal(c6.spec.tastePct, 0.2);
  assert.equal(c6.spec.tasteStat, "spa");
  assert.equal(c6.current.level, 40, "training target is the shiny individual");
  assert.equal(c6.current.rank, 4);
  assert.equal(c6.current.count, 2);
  assert.equal(c6.current.normalBest.level, 80);
  const c25 = cands.find((c) => c.id === 25);
  assert.equal(c25.spec.tasteStat, "atk");
  assert.equal(c25.current.level, 100);
});

test("gem needs consume shared inventory once and price missing gems by tier", () => {
  assert.equal(T.gemsNeededFrom(0), 15);
  assert.equal(T.gemsNeededFrom(2), 12);
  assert.equal(T.gemsNeededFrom(5), 0);
  const recs = [
    { id: 6, types: ["fire", "flying"], gemTier: 2, current: { rank: 3 } },
    { id: 9, types: ["water"], gemTier: 2, current: { rank: 2 } }
  ];
  const sum = T.summarizeGemNeeds(recs, { "fire:2": 4, "flying:2": 2, "water:2": 5 });
  assert.deepEqual(sum.perMon[6], { tier: 2, need: 9, covered: 6, missing: 3, price: 3 * 340 });
  assert.deepEqual(sum.perMon[9], { tier: 2, need: 12, covered: 5, missing: 7, price: 7 * 340 });
  assert.deepEqual(sum.total, { need: 21, covered: 11, missing: 10, price: 10 * 340 });
});

test("training burden ranks closer-to-max mons lower and refine only swaps on equal/higher win rate", () => {
  const mk = (id, level, rank, isLegend = false) => ({
    id, isLegend, gemTier: 2, types: ["fire"],
    spec: { id, level: 100, rank: 5, shiny: false, shinyBonus: 0, tastePct: 0.2, tasteStat: "atk" },
    current: { level, rank, shiny: false, shinyBonus: 0, count: 1 }
  });
  const low = mk(1, 60, 1);
  const ready = mk(2, 100, 5);
  const rest = [3, 4, 5, 6].map((id) => mk(id, 100, 5));
  assert.ok(T.trainingBurden(low) > T.trainingBurden(ready));
  assert.equal(T.trainingBurden(ready), 0);
  const candidates = [low, ready, ...rest];
  let mode = "equal";
  const engine = {
    simulateBossSquad(bossId, tier, specs) {
      const hasReady = specs.some((s) => s.id === 2);
      if (mode === "equal") return { winRate: 100, avgTurns: hasReady ? 8.5 : 8, avgKOs: 0.5, valid: true };
      return { winRate: hasReady ? 90 : 100, avgTurns: 8, avgKOs: 0.5, valid: true };
    }
  };
  const r1 = T.refineTeamForProgress({
    engine, bossId: 1, tier: 5, isLegal: () => true, maxLeg: 1,
    team: [low, ...rest], sim: { winRate: 100, avgTurns: 8, avgKOs: 0.5, valid: true }, candidates
  });
  assert.deepEqual(r1.team.map((r) => r.id), [2, 3, 4, 5, 6]);
  assert.equal(r1.sim.winRate, 100);
  assert.equal(r1.swapped.length, 1);
  mode = "lower";
  const r2 = T.refineTeamForProgress({
    engine, bossId: 1, tier: 5, isLegal: () => true, maxLeg: 1,
    team: [low, ...rest], sim: { winRate: 100, avgTurns: 8, avgKOs: 0.5, valid: true }, candidates
  });
  assert.deepEqual(r2.team.map((r) => r.id), [1, 3, 4, 5, 6]);
  assert.equal(r2.swapped.length, 0);
});

test("targeted training squad uses maxed owned mons only and obeys team legality", () => {
  const ids = [718, 248, 445, 376, 306, 462, 589, 212, 94, 68, 534, 141, 565, 635, 149, 448, 130, 6, 9, 143];
  const owned = ids.map((id, i) => ({
    uid: `x${i}`, id, level: 70 + (i % 20), rank: i % 4, shiny: i === 0, shinyBonus: i === 0 ? 0.1 : 0
  }));
  const cands = T.potentialCandidates(owned, { info: (id) => engine.monInfo(id), nameOf: (id) => `m${id}` });
  const bossId = 64602; // 焰白酋雷姆
  const isLegal = T.makeIsLegal(T.baseOf(bossId));
  const res = engine.optimizeBossSquad(bossId, 6, cands.map((c) => c.spec), { maxLeg: 1, isLegal });
  assert.ok(res.squad.length > 0 && res.squad.length <= 6);
  assert.ok(res.squad.every((sp) => sp.level === 100 && sp.rank === 5 && sp.tastePct === 0.2));
  assert.ok(res.squad.every((sp) => T.baseOf(sp.id) !== 646), "boss species/form must be excluded");
  assert.ok(res.squad.filter((sp) => engine.monInfo(sp.id).l).length <= 1, "elite/chroma restricts legends to 1");
  const bases = res.squad.map((sp) => T.baseOf(sp.id));
  assert.equal(new Set(bases).size, bases.length, "no duplicate species");
  assert.ok(res.sim.winRate >= 0 && res.sim.winRate <= 100);
  // 已拥有的 64602 本体不能作为僚机（同种排除）
  const withBoss = owned.concat([{ uid: "b", id: 64602, level: 100, rank: 5 }]);
  const cands2 = T.potentialCandidates(withBoss, { info: (id) => engine.monInfo(id), nameOf: (id) => `m${id}` });
  const res2 = engine.optimizeBossSquad(bossId, 6, cands2.map((c) => c.spec), { maxLeg: 1, isLegal });
  assert.ok(res2.squad.every((sp) => T.baseOf(sp.id) !== 646));
});
