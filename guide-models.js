// Local projections. The source and fingerprint are in model-data.js.
(function (root) {
  "use strict";
  const M = root.POKECATCH_MODEL;
  const mega = new Set(M.mega);
  const excluded = new Set([...M.legend, ...M.ONLINE_TRADE.QUEST]);
  const baseOf = id => mega.has(id) ? Math.floor((id - 70000) / 10) : id > 1000 ? Math.floor(id / 100) : id;
  // Read only fields needed by the guide. Keep unknown fields in the original export.
  function unpack(raw) {
    if (raw?.fmt !== 2 || !Array.isArray(raw.mz?.m)) return raw;
    const { m, r, dx } = raw.mz;
    const mons = m.map(row => {
      if (!Array.isArray(row)) return row;
      const [uid,id,level,xp,region,,,extra] = row;
      return {uid,id,level,xp,reg:r?.[region],shiny:false,...extra};
    });
    const dex = Object.fromEntries(Object.entries(raw.dex || {}).map(([id, value]) =>
      [id, dx === 1 && Array.isArray(value) ? {caught:value[0], shiny:value[3]} : value]));
    return {...raw,mons,dex};
  }

  const tierName = ["普通","罕见","稀有","传说","至尊"];
  function budget(id, from, to, gems = {}) {
    const tier = M.tiers[id] ?? M.tiers[baseOf(id)];
    const types = root.POKECATCH_SIM_ENGINE.monInfo(id)?.t || [];
    const have = types.reduce((n,t)=>n + Math.max(0,Number(gems[t+":"+tier]) || 0),0);
    const need = (to*(to+1) - from*(from+1))/2;
    const missing = Math.max(0,need-have);
    return {tier,types,have,need,missing,price:tier===4 ? null : missing*M.UNDERGROUND.GEM_PRICE[tier]};
  }

  function capture(id, berry) {
    if (!M.capture[id] || M.legend.includes(id)) return null;
    const rate = Math.min(M.combat.CAPTURE_MAX, M.capture[id]*M.combat.CAPTURE_BONUS/255);
    return rate*(M.berries[berry] || 1);
  }

  // 存档里“确实拥有”的宝可梦：仓库/队伍 (save.mons) + 培育屋 + 地下探索派出。
  // 按 uid 去重，避免同一只被重复计算（fmt 2 压缩格式下这些字段仍在最外层）。
  function allOwnedMons(save) {
    const out = [];
    const seenUid = new Set();
    const push = (raw) => {
      if (!raw || raw.id == null) return;
      if (raw.uid != null) {
        if (seenUid.has(raw.uid)) return;
        seenUid.add(raw.uid);
      }
      out.push(raw);
    };
    for (const m of save?.mons || []) push(m);
    for (const entry of save?.pension?.mons || []) push(entry?.mon || entry);
    for (const slot of save?.under?.slots || []) {
      for (const m of slot?.mons || []) push(m);
    }
    return out;
  }

  function collection(save, regions) {
    const dexOwnedSet = new Set(), shinyIds = new Set(), shinyProgress = {}, ownedById = new Map();
    for (const [key, entry] of Object.entries(save.dex || {})) {
      const id = Number(key);
      if (!entry || !Number.isInteger(id)) continue;
      dexOwnedSet.add(id);
      // Specials and Unown letters aren't members of FORMS.LIST.
      if (id >= 90000 || (id > 20100 && id < 20128)) continue;
      if (!mega.has(id)) dexOwnedSet.add(baseOf(id));
      if (entry.shiny) shinyIds.add(baseOf(id));
    }
    const { MAX, STEPS } = M.SHINY_DEX;
    for (const r of regions) {
      let n = 0, total = 0;
      for (let id = r.start; id <= r.end; id++) {
        if (excluded.has(id)) continue;
        total++;
        if (shinyIds.has(id)) n++;
      }
      const step = Math.floor(n * STEPS / total);
      shinyProgress[r.id] = { n, total, bonus: step * (MAX / STEPS),
        next: step === STEPS ? 0 : Math.ceil((step+1)*total/STEPS) - n };
    }
    const mons = allOwnedMons(save).map(raw => {
      const id = Number(raw.id), base = baseOf(id);
      const region = regions.find(r => base >= r.start && base <= r.end);
      const shinyBonus = raw.shiny ? (region && raw.uid ? shinyProgress[region.id].bonus : M.combat.SHINY_STAT_BONUS) : 0;
      const level = Math.max(1, Math.min(100, Math.floor(+raw.level || 1)));
      const rank = Math.max(0, Math.min(5, Math.floor(+raw.rank || 0)));
      const mon = { ...raw, id, level, rank, shinyBonus };
      const prev = ownedById.get(id);
      // Rank copies by effective level, keeping every field from one individual.
      const score = (level + 2.5) * (1 + shinyBonus) * M.UNDERGROUND.RANK_STAT ** rank;
      const best = prev && prev.score >= score ? prev.best : mon;
      ownedById.set(id, { best, score: Math.max(prev?.score || 0, score), count: (prev?.count || 0)+1,
        maxLevel: Math.max(prev?.maxLevel || 0, level), maxRank: Math.max(prev?.maxRank || 0, rank),
        hasShiny: !!(raw.shiny || prev?.hasShiny), bestTaste: best.taste || null });
      return mon;
    });
    return { dexOwnedSet, shinyProgress, mons, ownedById };
  }

  function acquisition(id, name) {
    const path = M.evolves[id];
    if (path) return {type: 'evo', from: path[0], method: name(path[0])+' (#'+path[0]+') 达到 Lv.'+path[1]+'，检查进化开关与地区限制'};
    if (M.legend.includes(id)) {
      const roam = [243,244,245,380,381,481,641,642].includes(id);
      return {type:roam?'roam':'legendary', map:roam?'地区游走':'特殊获取',time:'查看游戏图鉴的解锁条件'};
    }
    if ([696,698].includes(id)) return {type:'fossil',map:'卡洛斯 · 地下探险',weather:'不限',time:'化石复活'};
    const wild = {650:['2 号道路','不限','白天'],653:['白檀森林','晴天','不限'],656:['3 号道路','雨天','不限']}[id];
    if (wild) return {type:'wild',map:'卡洛斯 · '+wild[0],weather:wild[1],time:wild[2]};
    const route = M.routes[id];
    if (!route) return;
    const [region, place, when] = route;
    const weather = {rain:'雨天',storm:'雷暴',sun:'晴天',sand:'沙暴',snow:'雪天',ash:'灰烬',blizzard:'暴风雪',fog:'雾天'};
    const timing = {day:'白天',night:'夜晚',spring:'春季',summer:'夏季',autumn:'秋季',winter:'冬季'};
    return {type:'wild',map:region+' · '+place,weather:weather[when] || '基础分布',time:timing[when] || '见游戏图鉴'};
  }

  function damage({ atkLv, atkBase, hpBase, defLv, defBase, rank, shinyBonus, taste, power, isStab, isNight, isLegZone, eff }) {
    const c = M.combat;
    const mult = (1+shinyBonus) * M.UNDERGROUND.RANK_STAT ** rank;
    const hp = Math.floor((Math.floor(2*hpBase*atkLv/100)+atkLv+10)*mult);
    const calcHp = Math.floor(hp * Math.min(c.HP_LEVEL_MAX, 1+c.HP_LEVEL_SCALE*atkLv/100) * (isLegZone ? 1 : c.HP_BOOST));
    const effAtkStat = Math.floor((Math.floor(2*atkBase*atkLv/100)+5)*mult*taste);
    const defStat = Math.floor(2*defBase*defLv/100)+5;
    const lvDiffMult = c.LEVEL_GAP ** (atkLv-defLv);
    const hit = ((2*atkLv/5+2)*power*effAtkStat/defStat/50+2)*(isStab?1.5:1)*(isNight?1.1:1)*eff*lvDiffMult;
    const range = x => eff === 0 ? [0,0] : [Math.max(1,Math.floor(x*.85)),Math.max(1,Math.ceil(x)-1)];
    const [minDmg,maxDmg] = range(hit), [critMin,critMax] = range(hit*c.CRIT_MULT);
    return {calcHp,effAtkStat,defStat,lvDiffMult,minDmg,maxDmg,critMin,critMax};
  }

  function modeNote(mode, save) {
    const u = M.UNDERGROUND, b = M.BLOC_BOSS;
    const runs = u.PER_DAY + u.PER_BOUGHT.slice(0, save?.underExtra || 0).reduce((a,b)=>a+b,0);
    const notes = {
      boss:'普通神兽会按队伍养成调整强度。精英战中，超过目标阶的部分只计 10%。精英 V 通关后开放“异色”挑战：沿用精英 V 减伤档位，Boss 为异色（全属性 +10%）并乘客户端 ELITE_CHROMA 倍率，战胜后每球 1% 捕获、无树果与保底。旧测方案用于选队，主卡显示本地模拟。',
      mraid:'传说超级团体战每周二（巴黎时间）更新一只，8 只传说 Mega / 原始回归循环。名单与轮换取自公开客户端 MEGA_RAID.BOSSES，并可由公共每日快照的 mega 字段校正。阶段按精英 I–V 估算，实际以服务器为准。',
      cave:(save ? '按存档每天可派 '+runs+' 趟。' : '每天基础 8 趟，增购槽位后依次为 9、10、10 趟。')+' 每 10 层遇守卫。历史队伍的碎片估值仅供比较。',
      candy:'今日属性由服务器下发，可在顶栏手选。每 5 层休整，每 10 层得 5 颗神奇糖，50 层到达每日上限。下方为历史阵容与推层估算。',
      league:'每区连续挑战多位训练家。按候选阵容抽样模拟，先看胜率最低的一战。理论闪光按 +10% 估计，存档按地区图鉴计算。',
      world:'破盾用较高的攻击端计算，闪光固定加 10%。每天最多 3 次，实际护盾进度与加成以服务器为准。',
      train:'定向培养：只用你存档中已有的宝可梦（仓库与队伍、培育屋、地下探索派出），按目标把每只拉到 Lv.100 · R5 · 主攻口味 +20% 后，求解最高胜率的 6 人队，并列出每只还差的等级、升阶宝石与金币。只使用你实际拥有的形态，不假设未拥有的 Mega 或异色。',
      bloc:'限时 '+b.RIPOSTE_S+' 秒，普攻约每 '+b.HIT_S+' 秒一次，特殊攻击每 '+b.SPECIAL_S+' 秒一次。首领每 '+b.BOSS_S+' 秒出手。'
    };
    document.getElementById('mode-note').textContent = notes[mode] || '';
  }

  function candyFloor(day, type, floor, cap) {
    if (floor % M.CANDY_RUN.CAMP === 0) return [];
    const engine = root.POKECATCH_SIM_ENGINE;
    const pool = [];
    for (let id=1; id<=cap; id++) {
      if (M.baby.includes(id) || M.legend.includes(id)) continue;
      if (engine.monInfo(id)?.t.includes(type)) pool.push(id);
    }
    const final = pool.filter(id => !(M.next[id] <= cap));
    const pick = final.length >= M.CANDY_RUN.TEAM ? final : pool;
    if (!pick.length) return cap < 493 ? candyFloor(day,type,floor,493) : [];
    // FNV-1a of the Paris day and floor seeds the game's Park–Miller draw.
    let hash = 2166136261;
    for (const ch of `candy|${day}|${floor}`) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
    let seed = (hash >>> 0) % 2147483647 || 1;
    return Array.from({length:M.CANDY_RUN.TEAM}, () => {
      seed = (seed * 16807) % 2147483647;
      return pick[Math.floor(seed / 2147483647 * pick.length)];
    });
  }
  function candyStats(n) {
    const c = M.CANDY_RUN;
    const rank = Math.max(0, Math.min(5,1+Math.floor((n-c.RANK_FROM)/c.RANK_EVERY)));
    return {level:Math.min(100,Math.floor(80+(n-1)*20/55)),rank,statMult:1+c.OVER_AFTER*Math.max(0,n-80)};
  }

  function forecast(mode, n) {
    const r = M.RAID, t = M.TOWER, c = M.CANDY_RUN, w = M.WORLDBOSS;
    switch (mode) {
      case 'raid':
        return ['累计捕获率 '+(n>=r.PITY?'100':(100*(1-(1-r.CATCH)**n)).toFixed(2))+'%',
          '从零开始，假设同日同区连续投球。每次成功率 1%，连续失败 149 次后下一球保底。跨日重置，特殊活动另算。'];
      case 'tower': {
        const boss = n%t.BOSS_EVERY===0;
        const level = Math.min(t.LEVEL_MAX,Math.floor(t.LEVEL_START+(n-1)*t.LEVEL_STEP));
        const points = n<=35 ? 0 : Math.floor(n<=65?(n-35)/10:n<=85?3+(n-65)*3/20:6+(n-85)*9/75)+(boss?2:0);
        return ['Lv.'+level+' · '+(boss?'首领':'常规')+'层 · 队伍阶数池 '+points,
          '敌方阶数平均分配，每只最多 R5。等级落后超过 10 级会退场，建议至少 Lv.'+Math.max(1,level-10)+'。每 10 层遇首领。'];
      }
      case 'candy': {
        const {level,rank,statMult} = candyStats(n);
        const label = n%c.CAMP ? 'Lv.'+level+' · R'+rank+' · 面板 ×'+statMult.toFixed(2) : '休整营地 · 恢复队伍';
        const dailyCap = c.SB_DAY ?? Infinity; // v0.6.252: client config uses 1/0, i.e. no daily cap
        const earned = Math.min(dailyCap,Math.floor(n/c.SB_EVERY)*c.SB_N);
        const sugar = dailyCap === Infinity
          ? '从第 1 层开始，v0.6.252 起神奇糖无每日上限，至此累计可得 '+earned+' 颗。'
          : '从第 1 层开始，至此累计可得 '+earned+' / '+dailyCap+' 颗神奇糖。';
        return [label, sugar+'第 61 层首次遇到 R1，第 81 层起在 R5 之上每层再加 4%。'];
      }
      case 'world': {
        const seconds = Math.min(w.MAX_S,Math.max(w.MIN_S,w.RUN_S*(n/w.REF)**w.RUN_EXP));
        return [seconds.toFixed(1)+' 秒 · 预计 '+Math.round(n*w.DPS*seconds).toLocaleString('zh-CN')+' 护盾伤害',
          '按六只宝可梦各自较高的物攻或特攻相加。未计服务器增益，单次伤害上下浮动 10%，结算按个体取整。'];
      }
      case 'egg':
        return ['至少一次异色 '+(100*(1-(1-M.PENSION.SHINY_RATE)**n)).toFixed(2)+'%',
          '按普通亲代计算。换成异色亲代（不含百变怪）后为 '+(100*(1-(1-M.PENSION.SHINY_PARENT_RATE)**n)).toFixed(2)+'%。靛莓果可再将单次概率翻倍。'];
      case 'mega':
        return ['至少一次掉石 '+(100*(1-(1-M.MEGA_CHAPTER.GEM)**n)).toFixed(2)+'%',
          '按满足条件的天气 Mega 遭遇胜场计算，每次 3%。传说 Mega 团本另计，巴黎时间周二开放，通关卡洛斯且持有本体后挑战，首领以服务器为准。'];
    }
  }
  function mount() {
    const box = document.getElementById('forecast'), select = box.querySelector('select'), input = box.querySelector('input');
    const fields = {raid:['累计投球次数',100,150],tower:['目标层数',80,1000],candy:['目标层数',50,1000],world:['全队攻击合计',1300,100000],egg:['孵蛋数量',100,100000],mega:['有效胜场',20,10000]};
    function render() {
      if (!input.checkValidity()) {
        box.querySelector('output').textContent = '请输入 1 到 '+input.max+' 之间的整数';
        box.querySelector('p').textContent = '';
        return;
      }
      const [title, desc] = forecast(select.value, Number(input.value));
      box.querySelector('output').textContent = title;
      box.querySelector('p').textContent = desc;
    }
    function change() {
      const [label, value, max] = fields[select.value];
      box.querySelector('label').textContent = label;
      input.max = max;
      input.value = value;
      render();
    }
    select.addEventListener('change',change);
    input.addEventListener('input',render);
    change();
  }
  function megaRoster() {
    const engine = root.POKECATCH_SIM_ENGINE;
    return M.mega.map(id => {
      const { b, t, l } = engine.monInfo(id);
      const moves = engine.buildMovePool(id, 100).dmg.map(m =>
        [m.t, m.c === 'p' ? 'atk' : 'spa', m.bp, M.moveNames[m.key] || m.key, m.key]);
      const score = ([type, stat, power]) => power * b[stat === 'atk' ? 1 : 3] * (t.includes(type) ? 1.5 : 1);
      moves.sort((a,b) => score(b) - score(a));
      return { id, tier:l ? '传说' : 'Mega', types:t, base:b, moves };
    });
  }

  // Optimizer candidate entries for all 50 Mega / Primal forms (moves as [type, cat, power, label]).
  function optimizerMegaRoster() {
    return megaRoster().map(m => ({
      id: m.id, tier: m.tier, types: m.types, base: m.base,
      moves: m.moves.slice(0, 6).map(([type, cat, bp, name]) => [type, cat, bp, name])
    })).filter(m => m.moves.length);
  }

  root.GuideModels = {megaRoster, optimizerMegaRoster, unpack, tierName, budget, capture, collection, allOwnedMons, damage, acquisition, forecast, modeNote, candyFloor, candyStats};
  if (typeof document !== 'undefined') mount();
})(typeof window !== 'undefined' ? window : globalThis);
