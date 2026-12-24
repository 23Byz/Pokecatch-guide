const test = require("node:test");
const assert = require("node:assert/strict");
const model = global.POKECATCH_MODEL = require("../model-data.js");
const engine = require("../sim-engine.js");
require("../guide-models.js");
const guide = global.GuideModels;
global.window = global;
require("../dex-data.js");
require("../data.js");
require("../edison-data.js");
require("../edison-extra-data.js");
const regions = global.POKECATCH_DEX_DATA.regions;
const guideData = global.POKECATCH_GUIDE_DATA;
const edisonData = global.POKECATCH_EDISON_DATA;
const extraData = global.POKECATCH_EDISON_EXTRA;

test("client snapshot covers all six generations, forms, status and multi-hit metadata", () => {
  assert.equal(model.build,"9e78ef7b17");
  assert.equal(model.version,"0.6.313");
  assert.equal(model.mega.length,50);
  assert.equal(model.mega.filter(id=>engine.monInfo(id).l).length,8);
  for(let id=1;id<=721;id++) assert.ok(engine.hasMon(id));
  assert.deepEqual(engine.getMove("toxic").st,["poison",75]);
  assert.equal(engine.getMove("pin-missile").bp,25);
  assert.equal(engine.getMove("explosion").bl,true);
});

test("same-species copies remain separate and non-Mega forms count toward species", () => {
  const mons = [{id:25,uid:"a",level:100,rank:1},{id:25,uid:"b",level:5,rank:5,shiny:true,taste:{h:"spa"}}];
  const save = guide.collection({mons,dex:{72001:{},70061:{shiny:1}}},regions);
  assert.equal(save.ownedById.get(25).best.uid,"a");
  assert.equal(save.ownedById.get(25).bestTaste,null);
  assert.equal(save.mons[1].shinyBonus,0);
  assert.equal(save.shinyProgress.kanto.n,1);
  assert.ok(save.dexOwnedSet.has(720));
  assert.ok(!save.dexOwnedSet.has(6));
  const all = Object.fromEntries(Array.from({length:721},(_,i)=>[i+1,{shiny:1}]));
  assert.equal(guide.collection({mons,dex:all},regions).mons[1].shinyBonus,.2);
});

test("ordinary single-hit damage uses floor operations and exponential level scaling", () => {
  const args={atkBase:134,atkLv:99,hpBase:100,rank:1,shinyBonus:.02,taste:1.2,power:85,defLv:100,defBase:70,isStab:true,eff:2};
  assert.deepEqual(guide.damage(args),{calcHp:984,effAtkStat:380,defStat:145,lvDiffMult:1/1.06,minDmg:450,maxDmg:530,critMin:675,critMax:795});
  assert.equal(guide.damage({...args,eff:0}).maxDmg,0);
});

test("Paris day seed, Candy Factory camps and rank thresholds", () => {
  assert.deepEqual(guide.candyFloor("2026-12-12","water",49,721),[321,260,211,73,211,594]);
  assert.deepEqual(guide.candyFloor("2026-12-12","water",50,721),[]);
  assert.equal(guide.candyStats(61).rank,1);
  assert.deepEqual(guide.candyStats(81),{level:100,rank:5,statMult:1.04});
  for (const cap of [386,493,649,721]) for(const type of ["fairy","dragon","normal","ice"]) {
    const ids=guide.candyFloor("2026-12-13",type,49,cap);
    assert.equal(ids.length,6);
    assert.ok(ids.every(id=>engine.monInfo(id).t.includes(type) && !model.legend.includes(id)));
  }
});

test("raid pity, battle tower, shield and normal boss aura", () => {
  assert.match(guide.forecast('raid',150)[0],/100%/);
  assert.doesNotMatch(guide.forecast('raid',149)[0],/100%/);
  assert.match(guide.forecast('world',1300)[0],/78,000/);
  assert.match(guide.forecast('tower',80)[0],/阶数池 7/);
  const boss = (tier, rank) => engine.simulateBossSquad(144,tier,[{id:6,level:100,rank}],2).bossHp;
  assert.ok(boss(0,1)>boss(0,0));
  assert.equal(boss(1,1),boss(1,0));
});

test("all underground themes and league regions accept a squad", () => {
  const squad=[149,248,289].map(id=>({id,level:100,rank:2}));
  for(const key of Object.keys(engine.LEAGUES)) assert.ok(engine.simulateLeagueSquad(key,1,squad,1).valid);
  for(const theme of ["flooded","volcanic","crystal","shadowy","ancient","tunnels"]) {
    const result=engine.simulateUndergroundSquad(theme,squad,1,{fromFloor:25});
    assert.ok(result.valid && Number.isFinite(result.shardEq));
  }
});

test("compressed v2 saves restore individual and dex fields", () => {
  const packed = {fmt:2, mz:{r:["kalos"], m:[["uid1",650,100,0,0,null,null,{shiny:true,rank:3}]],dx:1},dex:{650:[1,0,1,1]}};
  const save = guide.unpack(packed);
  assert.equal(save.mons[0].reg,"kalos");
  assert.equal(save.mons[0].rank,3);
  assert.equal(save.mons[0].shiny,true);
  assert.equal(guide.collection(save,regions).shinyProgress.kalos.n,1);
});

test("current rarity, mixed type inventory and Supreme restrictions", () => {
  assert.equal(Object.keys(model.tiers).length,771);
  assert.equal(Object.values(model.tiers).filter(t=>t===4).length,8);
  for (const id of [65,94,130,181,208,229,306,125,466,124,226]) assert.equal(model.tiers[id],2);
  for (const id of [302,303]) assert.equal(model.tiers[id],1);
  const cost = guide.budget(130,2,5,{"water:2":4,"flying:2":6,"fire:2":2,"water:1":3});
  assert.deepEqual([cost.need,cost.have,cost.missing,cost.price],[12,10,2,680]);
  assert.equal(guide.budget(71501,0,5).price,null);
});

test("ordinary encounter rates never substitute for special catches", () => {
  assert.equal(guide.capture(1),45*.6/255);
  assert.equal(guide.capture(1,"golden-razz-berry"),45*.6/255*1.5);
  assert.equal(guide.capture(144),null);
  assert.equal(guide.acquisition(656, String).weather,"雨天");
  assert.equal(guide.acquisition(651,String).from,650);
});

test("all Mega and Primal candidates have form-specific stats, attacks and names", () => {
  const roster = guide.megaRoster();
  assert.deepEqual(roster.map(m => m.id), model.mega);
  assert.equal(roster.filter(m => m.tier === "传说").length, 8);
  for (const mon of roster) {
    assert.equal(mon.base.length, 6);
    assert.ok(mon.base.every(v => v > 0));
    assert.ok(mon.moves.length > 0);
    for (const [type,stat,power,name,key] of mon.moves) {
      assert.ok(type && ["atk","spa"].includes(stat) && power > 0);
      assert.notEqual(name,key);
      assert.ok(!model.blocked.includes(key));
    }
  }
});

test("Charizard, Mega X and Mega Y use distinct battle stats and typings", () => {
  const stats = [6,70061,70062].map(id => engine.computeStats({id,level:100}));
  assert.deepEqual(stats.map(m => m.atk),[173,265,213]);
  assert.deepEqual(stats.map(m => m.spa),[223,265,323]);
  assert.deepEqual(engine.monInfo(70061).t,["fire","dragon"]);
  assert.deepEqual(engine.monInfo(70062).t,["fire","flying"]);
  const save = guide.collection({mons:[6,70061,70062].map(id=>({id,uid:String(id),rank:2,level:95}))},regions);
  assert.equal(save.ownedById.size,3);
  assert.equal(engine.computeStats(save.ownedById.get(70062).best).spa,406);
});

test("v0.6.313 snapshot: unchanged tiers, extended candy config and unlimited sugar", () => {
  assert.equal(model.date,"2026-12-23");
  assert.equal(model.source,"https://pokecatch-online.app/bundle/app.ed54d3cde5.js");
  assert.equal(model.CANDY_RUN.SB_DAY,Infinity);
  assert.equal(model.CANDY_RUN.SB_SLOW,30);
  assert.equal(model.CANDY_RUN.SKIP_PAY,10);
  assert.match(guide.forecast("candy",100)[1],/无每日上限/);
  for (const id of [716,717,718,719,720,721]) assert.equal(model.tiers[id],3);
  assert.equal(model.tiers[652],2);
  assert.equal(model.tiers[130],2);
});

test("three gem pools include Kalos, Mega forms and follow team rules", () => {
  const megaIds = new Set(model.mega);
  const isMegaId = id => megaIds.has(id);
  const baseOf = id => isMegaId(id) ? Math.floor((id - 70000) / 10) : id >= 1000 ? Math.floor(id / 100) : id;
  const tierOf = id => isMegaId(id) ? model.tiers[id] : model.tiers[baseOf(id)];
  const poolTiers = { legendary:[3], rare:[2], common:[1,0] };
  const supremeMegas = [71501,71502,73801,73811,73821,73831,73841,77191];
  const megaName = n => /^(超级|原始)/.test(n);
  const megaAltCount = { legendary:0, rare:0, common:0 };
  for (const pool of ["legendary","rare","common"]) {
    const rows = guideData.generalRankUp[pool];
    assert.equal(rows.length,18);
    for (const row of rows) {
      if (!row.id) { assert.equal(row.avg,null); continue; }
      assert.ok(engine.hasMon(row.id),`${pool}/${row.typeId} unknown id ${row.id}`);
      assert.ok(poolTiers[pool].includes(tierOf(row.id)),`${pool}/${row.typeId} ${row.id} has tier ${tierOf(row.id)}`);
      assert.ok(engine.monInfo(row.id).t.includes(row.typeId),`${pool}/${row.typeId} ${row.id} type mismatch`);
      assert.ok(!row.name.startsWith("#"),`${pool}/${row.typeId} missing name for ${row.id}`);
      assert.equal(row.mega,isMegaId(row.id));
      assert.ok(!supremeMegas.includes(row.id),`至尊 Mega ${row.id} must stay outside the three shop pools`);
      if (row.mega) {
        const alts = row.alt.split(" / ").filter(Boolean);
        assert.ok(!alts.includes(row.name),`${pool}/${row.typeId} alt repeats main`);
        assert.match(row.reason,/占队伍唯一 Mega 位/);
        assert.match(row.reason,/已扣 4 分/);
      }
      // Other species' Mega forms are allowed (and expected) among alts.
      for (const altName of row.alt.split(" / ").filter(Boolean)) {
        if (megaName(altName)) {
          assert.notEqual(altName,row.name,`${pool}/${row.typeId} alt repeats main Mega name`);
          megaAltCount[pool]++;
        }
      }
      // TEAM_APART: main and alt options must never be an official incompatible pair.
      const apart = [["焰白酋雷姆","莱希拉姆"],["暗黑酋雷姆","捷克罗姆"],["莱希拉姆","焰白酋雷姆"],["捷克罗姆","暗黑酋雷姆"]];
      for (const [a,b] of apart) if (row.name === a) assert.ok(!row.alt.split(" / ").includes(b),`${pool}/${row.typeId} alt contains TEAM_APART partner ${b}`);
    }
  }
  const row = (pool,type) => guideData.generalRankUp[pool].find(r => r.typeId === type);
  assert.ok(megaAltCount.rare > 0,"rare pool alts should include other species' Mega forms");
  assert.ok(megaAltCount.common > 0,"common pool alts should include other species' Mega forms");
  assert.match(row("rare","water").alt,/超级巨沼怪/);
  assert.match(row("rare","dark").alt,/超级暴鲤龙/);
  assert.match(row("common","fighting").alt,/超级长耳兔/);
  const waterAlts = row("rare","water").alt.split(" / ");
  assert.ok(!waterAlts.includes("暴鲤龙"),"Mega main must not list its own base form in alts");
  assert.ok(!(waterAlts.includes("巨沼怪") && waterAlts.includes("超级巨沼怪")),"base and its own Mega must not both appear in alts");
  // Base main with its own Mega in the same pool records it for the "可 Mega" tag instead of an alt slot.
  for (const type of ["rock","dark"]) {
    const tyranitar = row("rare",type);
    assert.equal(tyranitar.name,"班基拉斯");
    assert.deepEqual(tyranitar.ownMega,{ id:72481, name:"超级班基拉斯", score:92.5 });
    assert.ok(tyranitar.ownMega.score < tyranitar.avg);
    assert.ok(!tyranitar.alt.includes("超级班基拉斯"));
  }
  for (const pool of ["legendary","rare","common"]) {
    for (const r of guideData.generalRankUp[pool]) {
      if (r.mega || !r.id) assert.equal(r.ownMega || null,null);
    }
  }
  assert.equal(row("legendary","fairy").name,"哲尔尼亚斯");
  assert.equal(row("legendary","dark").name,"伊裴尔塔尔");
  assert.match(row("legendary","ground").alt,/基格尔德/);
  assert.equal(row("rare","water").name,"超级暴鲤龙");
  assert.equal(row("rare","water").mega,true);
  assert.equal(row("rare","grass").name,"超级妙蛙花");
  assert.match(row("rare","grass").alt,/布里卡隆/);
  assert.match(row("rare","psychic").alt,/妖火红狐/);
  assert.match(row("rare","fairy").alt,/花洁夫人/);
  assert.match(row("rare","fairy").alt,/仙子伊布/);
  assert.equal(row("common","fighting").name,"霸道熊猫");
  assert.equal(row("common","water").name,"超级呆壳兽");
  assert.equal(row("common","fairy").name,"超级七夕青鸟");
  const text = JSON.stringify(guideData.generalRankUp);
  for (const name of ["哲尔尼亚斯","伊裴尔塔尔","基格尔德","蒂安希","胡帕","波尔凯尼恩"]) assert.ok(text.includes(name),name);
  const byType = guideData.generalRankUp.byType;
  assert.equal(byType.length,18);
  assert.ok(byType.find(r => r.typeId === "fairy").leg.includes("哲尔尼亚斯"));
  assert.equal(byType.find(r => r.typeId === "poison").leg,"—");
  for (const pool of ["legendary","rare","common"]) {
    const top = edisonData.rankPools[pool];
    assert.equal(top.length,20);
    if (pool !== "rare") assert.ok(top.some(x => baseOf(x.id) >= 650),`${pool} rankPools should include Kalos species`);
    assert.ok(top.every(x => poolTiers[pool].includes(tierOf(x.id)) && !supremeMegas.includes(x.id)));
    if (pool !== "legendary") assert.ok(top.some(x => x.mega),"rare/common rankPools should include Mega forms");
  }
  const p2d = guideData.priority2D;
  assert.equal(p2d.version,"v0.6.313");
  for (const key of ["shinyTop5","tasteTop5","rankTop5"]) {
    assert.equal(p2d[key].length,5);
    assert.ok(p2d[key].every(x => x.name && x.score && x.note));
  }
  assert.ok(p2d.shinyTop5.every(x => !megaName(x.name)));
});

test("optimizer Mega roster exposes all 50 forms with legal move data", () => {
  const roster = guide.optimizerMegaRoster();
  assert.equal(roster.length,50);
  assert.deepEqual(roster.map(m=>m.id).sort((a,b)=>a-b), model.mega.slice().sort((a,b)=>a-b));
  assert.equal(roster.filter(m=>m.tier==="传说").length,8);
  for (const m of roster) {
    assert.ok(engine.hasMon(m.id),`missing Mega ${m.id}`);
    assert.ok(m.moves.length > 0 && m.moves.length <= 6);
    for (const mv of m.moves) assert.ok(mv.length === 4 && ["atk","spa"].includes(mv[1]) && mv[2] > 0 && typeof mv[3] === "string");
  }
});

test("underground optimizer enforces one Mega and TEAM_APART pairs", () => {
  const spec = id => ({id, level:100, rank:5});
  const p1 = engine.optimizeUndergroundSquad("flooded",[spec(64602),spec(643)],{fromFloor:150});
  assert.equal(p1.squad.length,1);
  assert.ok(!(p1.squad.some(x=>x.id===64602) && p1.squad.some(x=>x.id===643)));
  const p2 = engine.optimizeUndergroundSquad("flooded",[spec(64601),spec(644)],{fromFloor:150});
  assert.equal(p2.squad.length,1);
  const megas = engine.optimizeUndergroundSquad("flooded",[spec(71301),spec(70061),spec(70031)],{fromFloor:150});
  assert.ok(megas.squad.filter(x=>model.mega.includes(x.id)).length <= 1);
});

test("weekly Tuesday legendary Mega Raid roster is available to the boss optimizer", () => {
  const raidIds = [71501,73801,73821,77191,71502,73841,73811,73831];
  assert.deepEqual(raidIds.map(id => guideData.bossProfiles.find(b => b.id === id)?.name.split(" (")[0]), [
    "超级超梦X","超级拉帝亚斯","原始盖欧卡","超级蒂安希","超级超梦Y","超级烈空坐","超级拉帝欧斯","原始固拉多"
  ]);
  for (const id of raidIds) {
    assert.equal(model.tiers[id],4);
    assert.equal(guideData.bossProfiles.find(b => b.id === id)?.gen,6);
    assert.ok(engine.hasBoss(id),`sim-engine should support raid boss ${id}`);
  }
});

test("shiny legendary (chroma) tier 6 uses ELITE_CHROMA multipliers on top of Elite V", () => {
  assert.deepEqual(model.ELITE_CHROMA[144],[0.83,1]);
  assert.deepEqual(model.ELITE_ADJ[144][4],[1,1.4]);
  assert.equal(model.ELITE_CHROMA[716],undefined); // Kalos legendaries fall back to [1,1]
  const specs = [250,409,369,72481,141,565].map(id => ({ id, level:100, rank:5, shiny:true, shinyBonus:0.1, tastePct:0.2, tasteStat: id===409||id===141||id===565 ? "atk" : "spa" }));
  const elite5 = engine.simulateBossSquad(144,5,specs,20);
  const chroma = engine.simulateBossSquad(144,6,specs,20);
  assert.ok(elite5.valid && chroma.valid);
  assert.ok(Math.abs(chroma.bossHp / elite5.bossHp - 1.1 * model.ELITE_CHROMA[144][0]) < 0.01,
    `tier 6 HP ${chroma.bossHp} vs Elite V ${elite5.bossHp}`);
  const s5 = engine.scoreMonForBoss(144,5,specs[0]);
  const s6 = engine.scoreMonForBoss(144,6,specs[0]);
  assert.ok(s6.survTurns < s5.survTurns && s6.value < s5.value);
  const opt = engine.optimizeBossSquad(144,6,specs,{ maxLeg:1 });
  assert.ok(opt.squad.length > 0 && opt.sim.valid);
});

test("all 67 legendary bosses store legal tier-6 shiny recommended squads", () => {
  const megaSet = new Set(model.mega);
  const baseOf = id => megaSet.has(id) ? Math.floor((id - 70000) / 10) : id >= 1000 ? Math.floor(id / 100) : id;
  const apart = [[64601,644],[64602,643]];
  const isApart = (a,b) => apart.some(([x,y]) => (a===x && b===y) || (a===y && b===x));
  let checked = 0;
  for (const [idStr,bv] of Object.entries(extraData.bossVariants)) {
    const bossId = Number(idStr);
    const t6 = bv["6"];
    assert.ok(t6 && Array.isArray(t6.variants) && t6.variants.length >= 1, `boss ${bossId} missing tier 6 variants`);
    assert.ok(t6.variants.some(v => v.tag === "稳刷推荐"), `boss ${bossId} missing 稳刷推荐`);
    assert.ok(t6.minCost > 0 && t6.minTier);
    for (const v of t6.variants) {
      assert.equal(v.ids.length,6);
      assert.equal(v.names.length,6);
      assert.equal(v.builds.length,6);
      assert.ok(Number.isFinite(v.wr) && v.wr >= 0 && v.wr <= 100);
      assert.ok(Number.isFinite(v.turns) && v.turns > 0);
      assert.ok(v.cost > 0);
      const bases = v.ids.map(baseOf);
      assert.equal(new Set(bases).size,6,`boss ${bossId}/${v.tag} duplicate base species`);
      assert.ok(!bases.includes(baseOf(bossId)),`boss ${bossId}/${v.tag} includes boss species`);
      assert.ok(v.ids.filter(id => megaSet.has(id)).length <= 1,`boss ${bossId}/${v.tag} has >1 Mega`);
      assert.ok(v.ids.filter(id => engine.monInfo(id).l).length <= 1,`boss ${bossId}/${v.tag} has >1 legendary`);
      for (let i=0;i<v.ids.length;i++) for (let j=i+1;j<v.ids.length;j++) {
        assert.ok(!isApart(v.ids[i],v.ids[j]),`boss ${bossId}/${v.tag} contains TEAM_APART pair`);
      }
      for (const mid of v.ids) assert.ok(engine.hasMon(mid),`boss ${bossId}/${v.tag} unknown mon ${mid}`);
    }
    checked++;
  }
  assert.equal(checked,67);
});