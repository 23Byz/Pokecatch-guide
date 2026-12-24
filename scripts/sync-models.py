"""Read public numerical settings without executing remote JavaScript."""
import hashlib, json, re, sys
from pathlib import Path
from subprocess import check_output

site = 'https://pokecatch-online.app/'
root = Path(__file__).resolve().parents[1]
def read(name, url):
    if len(sys.argv) > 1:
        return (Path(sys.argv[1]) / name).read_bytes()
    return check_output(['curl','--fail','--silent','--show-error','--max-time','45',url])

boot = read('boot.js', site+'boot.js').decode()
build = re.search(r'window.BUILD="(\w+)"', boot)[1]
key = re.search(r'/bundle/app\.([0-9a-f]+)\.js', boot)[1]
url = site+f'bundle/app.{key}.js'
raw = read('app.js', url)
digest = hashlib.sha256(raw).hexdigest()
if not digest.startswith(key):
    raise ValueError('Client digest mismatch')
s = raw.decode()
version = re.search(r'CHANGELOG=\[\{date:"([\d-]+)",title:"[^"]*?v([\d.]+)', s)
data = dict(version=version[2], date=version[1], build=build, source=url, sha256=digest)
config = s.split('.CONFIG={SAVE_KEY:', 1)[1].split('.TYPE_CHART=', 1)[0]
groups = {
    'combat': 'CAPTURE_BONUS CAPTURE_MAX LEGENDARY_CAPTURE_RATE SHINY_RATE SHINY_STAT_BONUS LEVEL_GAP CRIT_CHANCE CRIT_MULT HP_BOOST HP_LEVEL_MAX HP_LEVEL_SCALE OFFLINE_XP_MULT OFFLINE_ITEM_RATE BUFF_MIN BUFF_STACK',
    'SHINY_DEX': 'MAX STEPS', 'PENSION': 'EGG_MIN HATCH_MIN SHINY_RATE SHINY_PARENT_RATE SHINY_BERRY_MULT',
    'ROAMING': 'CATCH MIN_LEVEL STAY_MIN', 'TOWER': 'LEVEL_START LEVEL_STEP LEVEL_MAX SIZE BP_FLOOR BP_BOSS BOSS_EVERY OVER_PT',
    'TASTES': 'MAX CAP LIKE0 DIS0', 'CANDY_RUN': 'TEAM SIZE RANK_FROM RANK_EVERY OVER_AFTER CAMP STARTS STEP K K2 OVER_PAY SB_N SB_AT SB_EVERY SB_SLOW SB_SLOW_EVERY SKIP_PAY SB_DAY',
    'LEGEND_ZONE': 'COUNTER RAGE WILD', 'ELITE': 'OVER FREEZE_MS LEGENDS', 'MEGA_CHAPTER': 'GEM SHINY HP EVENT',
    'UNDERGROUND': 'TEAM PER_DAY PER_BOUGHT SLOT_BUY FLOORS LOOT_MULT LV0 STEP OVER CAMP GUARD_EVERY GUARD_MULT START_FLOORS RANK_MAX RANK_STAT GEM_PRICE GEM_FUSE GEM_FUSE_TOP OFFER_HOURS',
    'BLOC_BOSS': 'TEAM RIPOSTE_S HIT_S SPECIAL_S SPECIAL_X BOSS_S SPREAD_X LIKE BST HP_K TEAM_K BOSS_K',
    'WORLDBOSS': 'TEAM SHIELD_DAYS CAPTURE_H PER_DAY RUN_S REF RUN_EXP MIN_S MAX_S DPS SPREAD CATCH',
    'RAID': 'MINE ALLIES CATCH PITY CATCH_LEVEL WEATHER_BOOST', 'ONLINE_TRADE': 'LEVEL HOURS FEE QUEST SHINY_FEE',
    'HORDE': 'CHANCE SIZE HP RIPOSTE', 'SOULS': 'rate need', 'CELLS': 'rate need',
    'LEAGUE_TRAINERS': 'money moneyWon reward', 'GYM_TRAINERS': 'damage',
    'MARKET': 'TAX BUYS SHINY_BUYS', 'EVENT': 'ANNOUNCE_MIN OPEN_MIN',
}
for group, names in groups.items():
    chunk = config if group == 'combat' else config.split(','+group+':{',1)[1]
    data[group] = {}
    for name in names.split():
        val = re.search(r'(?:^|[,{])'+name+r':(\[[\de.,]+\]|[\de./]+)(?=[,}])', chunk)[1]
        if val.startswith('['):
            number = json.loads(val)
        else:
            parts = val.split('/')
            numerator = float(parts[0])
            denominator = float(parts[1]) if len(parts)>1 else 1
            # The client uses `1/0` for "no daily cap" (CANDY_RUN.SB_DAY in v0.6.252).
            number = numerator / denominator if denominator else (float('inf') if numerator else 0)
            if number != float('inf') and number.is_integer():
                number = int(number)
        data[group][name] = number
data['casinoBets'] = [int(x) for x in re.findall(r'bet:(\d+)',config.split('CASINOS:[')[1].split('ONLINE_TRADE:')[0])]
data['berries'] = {name:float(value) for name,value in re.findall(r'"([a-z-]+-berry)":\{[^{}]+?mult:([.0-9]+)',config.split('BUFF_BERRIES:{')[1].split('UNDERGROUND:{')[0])}
dex = s.split('.POKEDEX=[',1)[1].split('.EVOLUTIONS=',1)[0]
flags = re.findall(r'\{id:(\d+),name:"[^"]+",key:.*?legendary:!(\d),mythical:!(\d)',dex)
if len(flags)!=721:
    raise ValueError(f'Check dex schema: {len(flags)}')
data['legend'] = [int(i) for i,l,m in flags if '0' in (l,m)]
data['mega'] = [int(i) for i in re.findall(r'id:(\d+),tag:',s.split('KALOS={megas:[')[1].split('],forms:')[0]) if 70000<=int(i)<90000]
if len(data['mega'])!=50:
    raise ValueError('Check Mega list')
evolutions = s.split('.EVOLUTIONS={',1)[1].split('},a.',1)[0]
data['baby'] = [int(row.split(',',1)[0]) for row in dex.split('{id:')[1:] if 'baby:!0' in row]
data['evolves'] = {}
data['next'] = {}
for base, options in re.findall(r'(\d+):\[({to:\d+[^\]]*)\]', evolutions):
    if int(base) <= 721 and int(base) not in (137,233):
        data['next'][base] = min(map(int,re.findall(r'to:(\d+)',options)))
    for target, level in re.findall(r'{to:(\d+),level:(\d+)}', options):
        if int(target)<=721 and int(base)<=721 and int(base) not in (137,233):
            data['evolves'][target] = [int(base),int(level)]
if len(data['evolves']) < 200:
    raise ValueError('Review evolution table')
# Only take literal move properties. Never evaluate the client.
def object_literal(text):
    return json.loads(re.sub(r'([{,])([\w-]+):', r'\1"\2":', text))

moves = s.split('.MOVES={',1)[1].split('},a.',1)[0]
power = {name:int(p) for name,p in re.findall(r'"?([\w-]+)"?:\{name:"[^"]*",type:"[^"]*",power:(\d+),',moves)}
multi = object_literal(re.search(r'MULTI_HIT:(\{[^{}]+\})',config)[1])
data['multi'] = {name:[hits,power[name]] for name,hits in multi.items() if name in power}
data['blocked'] = json.loads(re.search(r'MOVE_BLACKLIST:(\[[^\]]+\])',config)[1])
status = s.split('.STATUS=function()',1)[1]
effects = object_literal(re.search(r'const \w+=(\{ember:[^{}]+\})',status)[1])
signature = set(json.loads(re.search(r'new Set\((\["spore"[^\]]*\])',status)[1]))
data['effects'] = {k:[kind,min(chance,75 if k in signature or not power.get(k) else 30)] for k,(kind,chance) in effects.items()}
if len(data['effects']) < 70 or len(data['multi']) < 20:
    raise ValueError('Check move settings')
# Rates and tiers are derived from the best habitat weight, lineage and stat totals.
from functools import lru_cache

def numeric_object(body):
    return object_literal(re.sub(r'([:,\[])\.', r'\g<1>0.', body))

# LegendZones 精英档位倍率 (ELITE_ADJ: 每 Boss 5 档 [hp, power]) 与异色倍率 (ELITE_CHROMA: [hp, power]).
# 异色挑战在精英 V 基础上再乘异色倍率，且 Boss 为异色（全属性 +10%）.
# v0.6.313 起这两个常量由压缩变量对象直接挂到 LegendZones 导出，不再有 Z=/De= 字段；
# 通过导出名找到对应变量名后再做括号配对提取，避免构建改名导致失配。
def object_at(text, name):
    idx = text.find(',' + name + '={')
    if idx < 0:
        idx = text.find(';' + name + '={')
    if idx < 0:
        raise ValueError(f'Check {name} object definition')
    start = text.index('{', idx)
    depth = 0
    for pos in range(start, len(text)):
        ch = text[pos]
        if ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                return text[start:pos + 1]
    raise ValueError(f'Check {name} object end')

elite_names = re.search(r'ELITE_ADJ:([\w$]+),ELITE_CHROMA:([\w$]+)', s)
if not elite_names:
    raise ValueError('Check ELITE_ADJ / ELITE_CHROMA exports')
data['ELITE_ADJ'] = numeric_object(object_at(s, elite_names[1]))
data['ELITE_CHROMA'] = numeric_object(object_at(s, elite_names[2]))
if len(data['ELITE_CHROMA']) < 55 or len(data['ELITE_ADJ']) < 55:
    raise ValueError('Check ELITE_CHROMA entries')

def get_stats(row):
    values = re.search(r'stats:\{hp:(\d+),atk:(\d+),def:(\d+),spa:(\d+),spd:(\d+),spe:(\d+)\}', row)
    return sum(map(int, values.groups()))

rows = dex.split('{id:')[1:]
stats = {i:get_stats(row) for i,row in enumerate(rows,1)}
capture = {i:int(re.search(r'captureRate:(\d+)', row)[1]) for i,row in enumerate(rows,1)}
mega = {}
data["megaStats"] = {}
for row in s.split('KALOS={megas:[')[1].split('],forms:')[0].split('{base:')[1:]:
    key_id = re.search(r'id:(\d+),tag:',row)
    if key_id and int(key_id[1]) in data['mega']:
        data["megaStats"][key_id[1]] = {
            "b": list(numeric_object(row.split('stats:',1)[1].split('}',1)[0]+'}').values()),
            "t": json.loads(row.split('types:',1)[1].split(']',1)[0]+']')
        }
        mega[int(key_id[1])] = int(row.split(',')[0]), get_stats(row)
if len(mega)!=50:
    raise ValueError('Check Mega stats')
habitats = numeric_object(s.split('.HABITATS=',1)[1].split(',a.STATUS=',1)[0])
minimum = numeric_object(re.search(r'TIER_MIN:(\{[^}]+\})',config)[1])
for base, bst in mega.values():
    minimum[str(base)] = max(minimum.get(str(base),0), 1 + int(bst >= 600))
parent = {233:137,474:233}
children = {}
for base, options in re.findall(r'(\d+):\[({to:\d+[^\]]*)\]', evolutions):
    for target in map(int,re.findall(r'to:(\d+)',options)):
        if target<=721 and int(base)<=721 and int(base) not in (137,233):
            parent.setdefault(target,int(base))
            children.setdefault(int(base),[]).append(target)
def lineage(i):
    yield i
    while i in parent and parent[i] not in data['baby']:
        i = parent[i]
        yield i

best = {}
for key_name, habitat in habitats.items():
    base = habitat.get('base',{})
    for condition, patch in habitat.items():
        if condition=='lv' or condition.startswith('quest:'):
            continue
        weights = {**base,**patch}
        total = sum(weights.values())
        for num, w in weights.items():
            idx = int(num)
            if idx>1000:
                idx //= 100
            if w>0 and total>0 and 100*w/total > best.get(idx,(0,))[0]:
                best[idx] = (100*w/total, key_name, condition)

family = {}
for i in stats:
    root_id = list(lineage(i))[-1]
    family[root_id] = max(family.get(root_id,0),stats[i])

@lru_cache(None)
def tier(i):
    if i in data['legend']:
        return 3
    if i in data['baby']:
        return min([int(capture[i]<=120)+int(capture[i]<=45)] + [tier(j) for j in children.get(i,[])])
    line = list(lineage(i))
    frequency = max(best.get(j,(0,))[0] for j in line)
    power = max(stats[i],family[line[-1]]-100)
    score = (frequency<15)+(frequency<5)+(power>=400)+(power>=500)
    return max(minimum.get(str(i),0), max(0,score-1) if score<3 else 2,
               max(1,min(2,tier(line[1]))) if len(line)>1 else 0)

data['tiers'] = {i:tier(i) for i in stats}
for mid,(base,bst) in mega.items():
    data['tiers'][mid] = 4 if tier(base)==3 else max(tier(base),1+int(bst>=600))
data['capture'] = [0]+list(capture.values())
data['mapCount'] = len(habitats)
# Keep one lead per species, without shipping the game's maps or encounter tables.
langkey = re.search(r'/bundle/lang-zh-Hans\.([0-9a-f]+)\.js',boot)[1]
lang = read('zh.js', site+f'bundle/lang-zh-Hans.{langkey}.js')
if not hashlib.sha256(lang).hexdigest().startswith(langkey):
    raise ValueError('Language digest mismatch')
names = dict(re.findall(r'"([^"]{1,90})":"([^"]{1,100})"',lang.decode()))
moves = lang.decode().split('},moves:{',1)[1].split('}',1)[0]
data['moveNames'] = dict(re.findall(r'"?([a-z0-9-]+)"?:"([^"]+)"', moves))
data['routes'] = {}
for i,(_,place,condition) in best.items():
    if i not in stats or i in data['legend']:
        continue
    label,_,zone = place.partition('|')
    region = {'gsc':'城都','rse':'丰缘','dppt':'神奥','bw':'合众','xy':'卡洛斯'}.get(zone.split(':')[0],'关都')
    label = label.removeprefix('k2:')
    data['routes'][i] = [region,names.get(label,label),condition]

out = root / 'model-data.js'
lines = [json.dumps(k)+': '+json.dumps(v,ensure_ascii=False) for k,v in data.items()]
out.write_text('// Generated by scripts/sync-models.py. Review formulas before changing the pinned build.\n'
               '(function(root) {\n  const data = {\n    '+',\n    '.join(lines)+'\n  };\n'
               '  if (typeof module !== "undefined") module.exports = data;\n'
               '  else root.POKECATCH_MODEL = data;\n})(globalThis);\n')
print(data['version'], build, len(groups),len(data['effects']),len(data['multi']))
