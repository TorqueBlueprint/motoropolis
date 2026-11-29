#!/usr/bin/env python3
"""Motoropolis Online - Season 1 economy simulator (proposal tool, touches no live data).

Reads docs/economy_s1_draft.json, simulates N players who all start at 0 TC with one junior job and a salary
claimable once per played day, and writes:
  docs/econ_s1_balance.png   balance percentiles over time (60-day mark + long run)
  docs/econ_s1_flows.png     money sources vs sinks per active player per day
  docs/econ_s1_goals.png     share of players that reached each goal, by day
  docs/econ_s1_tiers.png     career tier mix over time
  docs/econ_s1_results.json  the numbers quoted in docs/ECONOMY_S1.md

Usage: python3 tools/econ_sim.py [--players N] [--days D] [--no-plots] [--table]
  --table prints the computed car price list (markdown) and exits.
"""
import argparse, json, math, os, random, statistics as st

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = json.load(open(os.path.join(ROOT, 'docs', 'economy_s1_draft.json')))
K = CFG['scales']['K_ASSET']


def nice(v):
    """round a game price to a tidy number"""
    if v < 2000: s = 50
    elif v < 20000: s = 100
    elif v < 100000: s = 500
    elif v < 1000000: s = 5000
    else: s = 25000
    return int(round(v / s) * s)


def game_price(real):
    hc = CFG['scales'].get('hyper_compress')
    if hc and real > hc['above_real']:
        return nice(K * hc['above_real'] * (real / hc['above_real']) ** hc['exponent'])
    return nice(real * K)


CARS = {m['glb']: dict(m, game=game_price(m['real_usd'])) for m in CFG['cars']['models']}
CLS_MULT = lambda real: 1 if real < 40000 else 1.25 if real < 100000 else 1.7 if real < 300000 else 2.6 if real < 1000000 else 4
FUEL_MULT = {'entry': 1.0, 'mid': 1.15, 'upper': 1.5, 'super': 2.1, 'hyper': 2.6, 'classic': 1.3, 'used': 1.1, 'fleet': 1.0}
UR = CFG['cars']['used_rules']
TAX = CFG['tax']
SV = CFG['services']
HS = CFG['housing']
TIERS = CFG['careers']['tiers']
FAMS = CFG['careers']['families']


def income_tax(g):
    t, lo = 0.0, 0
    for hi, r in TAX['income_brackets']:
        if g > lo: t += (min(g, hi) - lo) * r
        lo = hi
    return round(t)


def salary(fam, tier):
    return int(5 * round(fam['junior'] * TIERS[tier - 1]['mult'] / 5))


def car_value(c):
    """NPC buy-back value of an owned car (state dict)"""
    m = CARS[c['glb']]
    if m['cls'] == 'classic':
        f = max(UR['floor_classic'], 1 - UR['per_1000km_classic'] * c['km'] / 1000)
    else:
        f = max(UR['floor_modern'], (1 - UR['first_resale_drop']) - UR['per_1000km_modern'] * c['km'] / 1000)
    return int(c['paid'] * f * UR['npc_buyback'])


def reg_fee(p):
    return max(TAX['car_registration_min'], round(p * TAX['car_registration_pct']))


SINKS = ['income tax', 'food & drink', 'rent', 'car purchase (net of trade-in)', 'registration', 'road tax & insurance',
         'fuel', 'repairs', 'wash & inspection', 'clothes & custom', 'property buy + tax']

# goals in the order the doc talks about them
GOALS = ['first used car', 'first rented flat', 'new mid-range car', '1-bed flat', 'upper car (M3 / Hellcat / M5)',
         'senior', 'manager', 'CEO', 'supercar (911 / R8 / Urus / Huracán)', 'hypercar (auction)', 'own a house']
MID = ['rwd24', 'hothatch', 'offroad']
UPPER = ['challenger', 'sport3', 'sportsaloon']
SUPER = ['rearturbo', 'midv10', 'urus', 'huracan']
FIRST = ['miata', 'sedan98']
COSMETIC = [p for _, p in CFG['clothing']['items']] + [p for _, p in CFG['clothing']['car_custom']]


def simulate(n, days, seed, collect=True):
    rnd = random.Random(seed)
    arch = CFG['sim']['archetypes']
    P = []
    for i in range(n):
        a = rnd.choices(arch, [x['share'] for x in arch])[0]
        f = rnd.choices(FAMS, [x['share'] for x in FAMS])[0]
        P.append(dict(a=a['name'], pp=a['play_p'] * rnd.uniform(.9, 1.05), fam=f, tier=0, dw=0, xp=0, last=-99, bal=0,
                      car=None, rent=None, unpaid=0, owned_house=None, goals={}, carfirst=rnd.random() < .5,
                      mid=rnd.choice(MID), upper=rnd.choice(UPPER), sup=rnd.choice(SUPER), next_insp=None,
                      thrift=rnd.uniform(.6, 1.4)))
    fam_n = {f['id']: sum(1 for p in P if p['fam']['id'] == f['id']) for f in FAMS}
    seats = {(f['id'], t['tier']): math.ceil(t['seat_share'] * fam_n[f['id']]) for f in FAMS for t in TIERS}
    rent_day = HS['rent_day']
    buy = HS['buy']
    hist = dict(p10=[], p50=[], p90=[], p99=[], mean=[], active=[], src=[], sinks={k: [] for k in SINKS},
                tiers=[[] for _ in TIERS], goals={g: {a['name']: [] for a in arch} for g in GOALS}, supply=[])
    units = {m['glb']: m['units_s1'] for m in CARS.values() if m.get('units_s1')}
    nA = {a['name']: sum(1 for p in P if p['a'] == a['name']) for a in arch}

    for d in range(days):
        src = 0
        sk = {k: 0 for k in SINKS}

        def pay(p, amt, k):
            amt = max(0, int(round(amt)))
            take = min(amt, p['bal'])
            p['bal'] -= take
            sk[k] += take
            return take == amt

        active = 0
        for p in P:
            plays = rnd.random() < p['pp']
            # weekly bills (charged whether or not you play)
            if d % 7 == 6:
                if p['rent'] and rent_day[p['rent']] > 0:
                    if pay(p, 7 * rent_day[p['rent']], 'rent'): p['unpaid'] = 0
                    else:
                        p['unpaid'] += 1
                        if p['unpaid'] >= 2: p['rent'] = None; p['unpaid'] = 0  # evicted, deposit kept
                if p['car']:
                    v = CARS[p['car']['glb']]['game']
                    pay(p, max(TAX['road_tax_insurance_week_min'], v * TAX['road_tax_insurance_week_pct']), 'road tax & insurance')
                if p['owned_house']:
                    pay(p, buy[p['owned_house']][1] * TAX['property_tax_week_pct'], 'property buy + tax')
            if not plays:
                if p['tier'] and d - p['last'] >= CFG['careers']['inactive_days_job_loss']: p['tier'] = 0; p['dw'] = 0  # job lost
                continue
            active += 1
            if p['tier'] == 0: p['tier'] = 1  # apply for a junior job (always a free junior seat)
            g = salary(p['fam'], p['tier'])
            tx = income_tax(g)
            p['bal'] += g; src += g
            pay(p, tx, 'income tax')
            p['dw'] += 1; p['last'] = d
            p['xp'] += CFG['careers']['xp_per_day'] + rnd.randint(0, CFG['careers']['xp_shift_bonus_max'])
            pay(p, CFG['needs']['daily_basket_sim'] * rnd.uniform(.8, 1.25), 'food & drink')
            if p['car']:
                m = CARS[p['car']['glb']]
                p['car']['km'] += rnd.uniform(25, 60)
                pay(p, SV['sim_daily']['fuel_l_per_play_day'] * SV['fuel_per_l'] * FUEL_MULT[m['cls']] * rnd.uniform(.7, 1.3), 'fuel')
                age = 2.0 if p['car'].get('rough') else 1.5 if m['cls'] in ('classic', 'used') else 1.0
                if rnd.random() < SV['sim_daily']['fault_prob_per_play_day'] * age:
                    pay(p, rnd.expovariate(1 / SV['sim_daily']['fault_mean_cost_cls1']) * CLS_MULT(m['real_usd']), 'repairs')
                if rnd.random() < SV['sim_daily']['wash_prob']: pay(p, rnd.choice([6, 6, 12, 24]), 'wash & inspection')
                if d >= p['next_insp']: pay(p, 18, 'wash & inspection'); p['next_insp'] = d + SV['inspection']['every_days']
            # --- spending decisions ---
            net_day = g - tx
            buf = CFG['sim']['cash_buffer_days'] * (CFG['needs']['daily_basket_sim'] + (rent_day[p['rent']] if p['rent'] else 0) + 8)
            G = p['goals']

            def buy_car(glb, cond=1.0):
                m = CARS[glb]
                price = int(m['game'] * cond)
                trade = car_value(p['car']) if p['car'] else 0
                need = price + reg_fee(price) - trade + buf
                if p['bal'] >= need:
                    pay(p, price - trade, 'car purchase (net of trade-in)')
                    pay(p, reg_fee(price), 'registration')
                    p['car'] = dict(glb=glb, km=0, paid=price, rough=cond < .7)
                    p['next_insp'] = d + SV['inspection']['every_days']
                    return True
                return False

            def rent(level):
                move_in = 14 * rent_day[level]
                old_dep = 7 * rent_day[p['rent']] if p['rent'] else 0
                if p['bal'] >= move_in - old_dep + buf:
                    p['bal'] += old_dep
                    pay(p, move_in, 'rent')  # deposit + first week (deposit tracked as a sink; refunded on move)
                    p['rent'] = level
                    return True
                return False

            order = ['car', 'flat'] if p['carfirst'] else ['flat', 'car']
            for step in order:
                if step == 'car' and 'first used car' not in G and not p['car']:
                    if buy_car(min(FIRST, key=lambda x: CARS[x]['game']), UR['condition']['Rough']): G['first used car'] = d
                    break
                if step == 'flat' and 'first rented flat' not in G:
                    if rent('Studio'): G['first rented flat'] = d
                    break
            else:
                pass
            if 'first used car' in G and 'first rented flat' in G:
                if 'new mid-range car' not in G:
                    if buy_car(p['mid']): G['new mid-range car'] = d
                elif '1-bed flat' not in G:
                    if net_day >= 140 and rent('1-bed flat'): G['1-bed flat'] = d
                elif 'upper car (M3 / Hellcat / M5)' not in G:
                    if buy_car(p['upper']): G['upper car (M3 / Hellcat / M5)'] = d
                elif 'supercar (911 / R8 / Urus / Huracán)' not in G:
                    if net_day >= 300 and p['rent'] != '2-bed flat + garage' and p['bal'] > 3000: rent('2-bed flat + garage')
                    if buy_car(p['sup']): G['supercar (911 / R8 / Urus / Huracán)'] = d
                elif 'hypercar (auction)' not in G and any(units.values()):
                    # cheapest hypercar still available; auction hammer = reserve (game price) + 8% fee
                    glb = min((g_ for g_, u in units.items() if u > 0), key=lambda g_: CARS[g_]['game'])
                    fee = CARS[glb]['game'] * TAX['auction_fee_pct']
                    if p['bal'] >= CARS[glb]['game'] + fee + reg_fee(CARS[glb]['game']) - car_value(p['car']) + buf:
                        pay(p, fee, 'registration')
                        if buy_car(glb): units[glb] -= 1; G['hypercar (auction)'] = d
                elif 'own a house' not in G:
                    h = 'House + 2-car garage'
                    if p['bal'] >= buy[h][1] * 1.02 + buf:
                        pay(p, buy[h][1] * 1.02, 'property buy + tax'); p['owned_house'] = h; p['rent'] = None; G['own a house'] = d
            # cosmetics: small, frequent, scaled to what you have spare
            if rnd.random() < .10 * p['thrift'] and p['bal'] > 2 * buf + 300:
                spare = (p['bal'] - buf) * .08
                opts = [c for c in COSMETIC if c <= spare]
                if opts: pay(p, rnd.choice(opts[-6:]), 'clothes & custom')
        # promotions (needs a free seat; the most XP first)
        for f in FAMS:
            for t in TIERS[1:]:
                tid = t['tier']
                held = sum(1 for p in P if p['fam'] is f and p['tier'] >= tid)
                free = seats[(f['id'], tid)] - held
                if free <= 0: continue
                el = [p for p in P if p['fam'] is f and p['tier'] == tid - 1 and p['dw'] >= t['days'] and p['xp'] >= t['xp'] and p['last'] == d]
                el.sort(key=lambda p: -p['xp'])
                for p in el[:free]:
                    p['tier'] = tid
                    p['goals'].setdefault({2: 'senior', 3: 'manager', 4: 'CEO'}[tid], d)
        if collect:
            b = sorted(p['bal'] for p in P)
            q = lambda x: b[min(len(b) - 1, int(x * len(b)))]
            hist['p10'].append(q(.1)); hist['p50'].append(q(.5)); hist['p90'].append(q(.9)); hist['p99'].append(q(.99))
            hist['mean'].append(sum(b) / len(b)); hist['active'].append(active)
            hist['supply'].append(sum(b))
            hist['src'].append(src / max(1, active))
            for k in SINKS: hist['sinks'][k].append(sk[k] / max(1, active))
            for i, t in enumerate(TIERS): hist['tiers'][i].append(sum(1 for p in P if p['tier'] == t['tier']) / n)
            for gname in GOALS:
                for a in arch:
                    hist['goals'][gname][a['name']].append(sum(1 for p in P if p['a'] == a['name'] and gname in p['goals']) / nA[a['name']])
    return P, hist


def goal_stats(P, days):
    out = {}
    for gname in GOALS:
        row = {}
        for a in [x['name'] for x in CFG['sim']['archetypes']] + ['All']:
            grp = [p for p in P if a == 'All' or p['a'] == a]
            ds = sorted(p['goals'][gname] + 1 for p in grp if gname in p['goals'])
            row[a] = dict(pct=round(100 * len(ds) / len(grp), 1), median_day=(ds[len(ds) // 2] if len(ds) * 2 >= len(grp) else None),
                          first_quartile_day=(ds[len(grp) // 4] if len(ds) * 4 > len(grp) else None))
        out[gname] = row
    return out


def plots(h60, h_long, D60, DL, outdir):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    ink, grid, cA, cB, cC, cD = '#1d2633', '#dfe3e8', '#2f6fd9', '#e8742a', '#2e9a5f', '#8a56c9'
    plt.rcParams.update({'font.size': 10, 'axes.edgecolor': '#9aa3ae', 'axes.labelcolor': ink, 'xtick.color': ink, 'ytick.color': ink,
                         'axes.spines.top': False, 'axes.spines.right': False, 'axes.grid': True, 'grid.color': grid, 'grid.linewidth': .7})
    # 1. balance percentiles
    fig, ax = plt.subplots(1, 2, figsize=(12, 4.2))
    for a, h, D, ttl in ((ax[0], h60, D60, f'First {D60} days'), (ax[1], h_long, DL, f'Long run ({DL} days)')):
        x = range(1, D + 1)
        a.fill_between(x, h['p10'], h['p90'], color=cA, alpha=.15, lw=0, label='p10-p90')
        a.plot(x, h['p50'], color=cA, lw=2, label='median')
        a.plot(x, h['mean'], color=cB, lw=1.6, ls='--', label='mean')
        a.plot(x, h['p90'], color=cA, lw=.8, alpha=.6)
        a.set_title(ttl, color=ink, loc='left', fontweight='bold'); a.set_xlabel('day'); a.set_ylabel('wallet balance (TC)')
        a.yaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(lambda v, _: f'{v:,.0f} TC'))
    ax[0].legend(frameon=False, loc='upper left')
    fig.suptitle('Wallet balance - all players (cash only, cars/houses not counted)', x=.01, ha='left', color=ink)
    fig.tight_layout(); fig.savefig(os.path.join(outdir, 'econ_s1_balance.png'), dpi=110); plt.close(fig)
    # 2. flows
    fig, ax = plt.subplots(figsize=(13, 4.6))
    x = list(range(1, DL + 1))
    sm = lambda v, w=7: [sum(v[max(0, i - w + 1):i + 1]) / len(v[max(0, i - w + 1):i + 1]) for i in range(len(v))]
    keys = [k for k in SINKS if sum(h_long['sinks'][k]) > 0]
    pal = ['#2f6fd9', '#e8742a', '#2e9a5f', '#c9483b', '#8a56c9', '#b88a1e', '#3fa7b5', '#7a8088', '#d36fa5', '#5b6fb5', '#9c7b52']
    ax.stackplot(x, *[sm(h_long['sinks'][k]) for k in keys], labels=keys, colors=pal[:len(keys)], alpha=.85)
    ax.plot(x, sm(h_long['src']), color=ink, lw=2.2, label='SOURCE: gross salary')
    ax.axvline(D60, color='#9aa3ae', ls=':', lw=1)
    ax.set_xlabel('day (7-day average)'); ax.set_ylabel('TC per active player per day')
    ax.set_title('Money sources vs sinks (stacked) - the gap between the line and the stack is net saving', loc='left', color=ink, fontweight='bold')
    ax.legend(frameon=False, fontsize=8, loc='upper left', bbox_to_anchor=(1.01, 1))
    fig.tight_layout(); fig.savefig(os.path.join(outdir, 'econ_s1_flows.png'), dpi=110); plt.close(fig)
    # 3. goals (all players, long run)
    fig, ax = plt.subplots(1, 3, figsize=(13, 4.2), sharey=True)
    gpal = dict(zip(GOALS, ['#2f6fd9', '#3fa7b5', '#2e9a5f', '#9fbf3b', '#e8742a', '#b0b8c2', '#7a8088', '#1d2633', '#c9483b', '#d4a017', '#8a56c9']))
    for a, arch in zip(ax, [x['name'] for x in CFG['sim']['archetypes']]):
        for gname in GOALS:
            if gname in ('senior', 'manager', 'CEO'): continue
            a.plot(x, [v * 100 for v in h_long['goals'][gname][arch]], color=gpal[gname], lw=1.8, label=gname)
        a.axvline(D60, color='#9aa3ae', ls=':', lw=1)
        a.set_title(f'{arch} players', loc='left', color=ink, fontweight='bold'); a.set_xlabel('day')
    ax[0].set_ylabel('% of players who reached it'); ax[0].legend(frameon=False, fontsize=7.5, loc='center right')
    fig.tight_layout(); fig.savefig(os.path.join(outdir, 'econ_s1_goals.png'), dpi=110); plt.close(fig)
    # 4. tiers
    fig, ax = plt.subplots(figsize=(8, 3.6))
    ax.stackplot(x, *[[v * 100 for v in h_long['tiers'][i]] for i in range(len(TIERS))], labels=[t['name'] for t in TIERS],
                 colors=['#b0c7ee', '#2f6fd9', '#e8742a', '#1d2633'])
    ax.axvline(D60, color='#9aa3ae', ls=':', lw=1)
    ax.set_ylim(0, 100); ax.set_ylabel('% of all players (gap = jobless)'); ax.set_xlabel('day')
    ax.set_title('Career tiers over time (seat-limited promotions)', loc='left', color=ink, fontweight='bold')
    ax.legend(frameon=False, loc='lower left', fontsize=8)
    fig.tight_layout(); fig.savefig(os.path.join(outdir, 'econ_s1_tiers.png'), dpi=110); plt.close(fig)


def car_table():
    rows = ['| Car | Real ref. | **S1 price** | Sold as | Fair used | Days of junior pay* |', '|---|---:|---:|---|---:|---:|']
    for m in sorted(CARS.values(), key=lambda m: m['game']):
        if m['sale'] == 'none': continue
        fair = int(m['game'] * UR['condition']['Fair'])
        rows.append(f"| {m['n']} | ${m['real_usd']:,} | **{m['game']:,} TC** | {m['sale']}{' (' + str(m['units_s1']) + ' units)' if m.get('units_s1') else ''} | {fair:,} TC | {m['game'] / 100:,.0f} |")
    return '\n'.join(rows)


def rebuild_cars():
    global CARS, K, TAX, SV, HS, TIERS, FAMS, UR
    K = CFG['scales']['K_ASSET']
    TAX, SV, HS, UR = CFG['tax'], CFG['services'], CFG['housing'], CFG['cars']['used_rules']
    TIERS, FAMS = CFG['careers']['tiers'], CFG['careers']['families']
    CARS = {m['glb']: dict(m, game=game_price(m['real_usd'])) for m in CFG['cars']['models']}


def sensitivity(n, days):
    """re-run with one knob changed at a time; daily-player medians + economy health"""
    import copy
    base = copy.deepcopy(CFG)
    scen = [('Proposal (base)', lambda c: None),
            ('Car/house prices +20% (K_ASSET 0.12)', lambda c: c['scales'].__setitem__('K_ASSET', 0.12)),
            ('Car/house prices -20% (K_ASSET 0.08)', lambda c: c['scales'].__setitem__('K_ASSET', 0.08)),
            ('All salaries +20%', lambda c: [f.__setitem__('junior', f['junior'] * 1.2) for f in c['careers']['families']]),
            ('Food +50% (24 TC/day)', lambda c: c['needs'].__setitem__('daily_basket_sim', 24)),
            ('No income tax', lambda c: c['tax'].__setitem__('income_brackets', [[1e9, 0.0]]))]
    rows = ['| Scenario | Daily: 1st car | Daily: flat | Daily: new mid car | Regular: new mid car | Supercar by day %d | Sink ratio | Mean balance day %d |' % (days, days),
            '|---|---:|---:|---:|---:|---:|---:|---:|']
    for name, fn in scen:
        CFG.clear(); CFG.update(copy.deepcopy(base)); fn(CFG); rebuild_cars()
        P, h = simulate(n, days, CFG['sim']['seed'])
        gs = goal_stats(P, days)
        tot_src = sum(h['src'][i] * h['active'][i] for i in range(days))
        tot_sk = sum(h['sinks'][k][i] * h['active'][i] for k in SINKS for i in range(days))
        md = lambda g, a: (f"day {gs[g][a]['median_day']}" if gs[g][a]['median_day'] else f"{gs[g][a]['pct']}% reach")
        rows.append(f"| {name} | {md('first used car', 'Daily')} | {md('first rented flat', 'Daily')} | {md('new mid-range car', 'Daily')} | {md('new mid-range car', 'Regular')} | "
                    f"{gs['supercar (911 / R8 / Urus / Huracán)']['All']['pct']}% | {tot_sk / tot_src:.2f} | {h['mean'][-1]:,.0f} TC |")
    CFG.clear(); CFG.update(base); rebuild_cars()
    return '\n'.join(rows)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--players', type=int, default=CFG['sim']['players'])
    ap.add_argument('--days', type=int, default=CFG['sim']['days'])
    ap.add_argument('--long', type=int, default=CFG['sim']['days_long'])
    ap.add_argument('--no-plots', action='store_true')
    ap.add_argument('--table', action='store_true')
    ap.add_argument('--sensitivity', action='store_true')
    a = ap.parse_args()
    if a.sensitivity:
        t = sensitivity(a.players, a.long)
        open(os.path.join(ROOT, 'docs', 'econ_s1_sensitivity.md'), 'w').write(t + '\n')
        print(t); return
    if a.table:
        print(car_table()); return
    seed = CFG['sim']['seed']
    PL, hl = simulate(a.players, a.long, seed)
    h60 = {k: (v[:a.days] if isinstance(v, list) else v) for k, v in hl.items()}
    P60, _ = simulate(a.players, a.days, seed, collect=False)
    # sanity: same seed + same days -> the first a.days of the long run equal the short run
    res = dict(players=a.players, days=a.days, days_long=a.long)
    for tag, P, D, h in (('d60', P60, a.days, h60), ('long', PL, a.long, hl)):
        tot_src = sum(hl['src'][i] * hl['active'][i] for i in range(D))
        tot_sk = {k: sum(hl['sinks'][k][i] * hl['active'][i] for i in range(D)) for k in SINKS}
        res[tag] = dict(
            balance=dict(p10=h['p10'][D - 1], median=h['p50'][D - 1], mean=round(h['mean'][D - 1]), p90=h['p90'][D - 1], p99=h['p99'][D - 1]),
            money_supply=round(hl['supply'][D - 1]), source_total=round(tot_src),
            sinks_total={k: round(v) for k, v in tot_sk.items()}, sink_ratio=round(sum(tot_sk.values()) / max(1, tot_src), 3),
            sink_ratio_last7=round(sum(sum(hl['sinks'][k][D - 7:D]) for k in SINKS) / max(1, sum(hl['src'][D - 7:D])), 3),
            mean_balance_growth_last7=round((hl['mean'][D - 1] - hl['mean'][D - 8]) / 7, 1),
            tiers={t['name']: round(100 * sum(1 for p in P if p['tier'] == t['tier']) / len(P), 1) for t in TIERS},
            goals=goal_stats(P, D))
    res['salaries'] = {f['name']: {t['name']: dict(gross=salary(f, t['tier']), tax=income_tax(salary(f, t['tier'])), net=salary(f, t['tier']) - income_tax(salary(f, t['tier'])))
                                   for t in TIERS} for f in FAMS}
    res['car_prices'] = {m['glb']: m['game'] for m in CARS.values()}
    out = os.path.join(ROOT, 'docs')
    json.dump(res, open(os.path.join(out, 'econ_s1_results.json'), 'w'), indent=1, ensure_ascii=False)
    if not a.no_plots: plots(h60, hl, a.days, a.long, out)
    # console summary
    for tag in ('d60', 'long'):
        r = res[tag]
        print(f"== {tag}: balance {r['balance']}  sink ratio {r['sink_ratio']} (last 7d {r['sink_ratio_last7']})  mean growth/day {r['mean_balance_growth_last7']}")
        print('   tiers', r['tiers'])
        for gname, row in r['goals'].items():
            print(f"   {gname:38s}", '  '.join(f"{k}: {v['pct']:5.1f}% med d{v['median_day']}" for k, v in row.items()))


if __name__ == '__main__':
    main()
