# Motoropolis Online: Season 1 price and salary review (PROPOSAL)

> **Status: draft, partly approved (see §12). Nothing here is live.** No data file, migration or database row was changed.
> **Currency: TorqueCoins, written `1,250 TC`** (amount, then TC). Real-world reference prices stay in US dollars (`$`).
> Source of truth for the numbers: `docs/economy_s1_draft.json`. Simulator: `tools/econ_sim.py`, which writes `docs/econ_s1_*.png`, `docs/econ_s1_results.json` and `docs/econ_s1_sensitivity.md`.
> Branch: `wip-prices`. Last run: 3,000 players, 60 days plus a 180-day long run (and a 365-day check for hypercars), seed 7. Re-run after the owner decisions (TC, compressed hypercars, hypercar auctions added to the sim).

---

## 0. Summary

* **Two-scale rule.** Assets (cars, houses) cost **10% of the real-world price** (`K_ASSET = 0.10`). Daily life (food, fuel, services, rent, clothes) costs **50% of the real price** (`K_LIFE = 0.5`). Salaries are close to K_LIFE × real wages. That makes cars about 5× cheaper relative to pay than in real life, which is how the game compresses progression. Car-to-car price ratios stay realistic: a Huracán costs 8.4× a GR86, as it does in real life.
* **Salaries.** A junior earns 90–130 TC a day depending on the job family. The ladder is Junior ×1, Senior ×1.6, Manager ×2.6, CEO ×4.5, so a CEO earns 405–560 TC gross. Promotion needs days worked, XP and a free seat.
* **Pacing for a player who plays every day** (simulated medians):

| Goal | Daily player | Regular (plays ~70% of days) | Casual (~35% of days) |
|---|---|---|---|
| Studio flat rented | **day 8** | day 14 | day 24 |
| First used car (rough MX-5 NA / E39, 780 TC) | **day 14** | day 19 | day 45 |
| Senior promotion | day 11 | day 13 | rarely |
| New mid-range car (GR86 / Golf R class / pickup, 3.1k–5.2k TC) | **day 52** | day 87 | not in 180 days |
| Upper car (M3 / Hellcat / M5, 7.2k–11k TC) | day 104 | 18% by day 180 | no |
| Supercar (911 / R8 / Urus / Huracán, 16k–26k TC) | 18% by day 180 (earliest day 99, median day 152); **managers and CEOs only** | ~0% | no |
| Hypercar (SVJ, 599 GTO, P1, Venom, AMG ONE, F40; compressed prices) | auction-only, 13 units per season, 51.5k–95.5k TC; **none sold within 180 days**. In a 365-day run the first sale comes on day 246, and by day 360 CEOs have bought 5 SVJ, 3 599 GTO and 2 P1 | | |

* **Economy health.** At day 180 sinks remove **81%** of all salary paid (73% at day 60). The mean wallet grows only about 15 TC a day by day 180. Idle money sits with top earners who are saving for supercars and houses, so the late-game sinks in §7 matter.

---

## 1. Inventory: everything with a price or money flow today

### 1.1 Offline city (cosmetic NPC simulation, no real economy)

| Where | What | Values today |
|---|---|---|
| `src/data/cars/models.json` | `price` per model (33 models) | $14,900 (1998 German sedan) to $2,700,000 (AMG ONE). Mixed basis: some MSRP, some collector value, some placeholder. |
| `src/js/sim/state.js` | NPC car price | `model.price × rand(0.95–1.08)`, rounded to $100 |
| `src/js/sim/services.js` | `stats.money` (shop revenue) | + fault cost `c` from `faults.json` / `inspections.json` on each repair; dealership sale is logged only |
| `src/data/cars/faults.json` | 15 faults, cost `c` | $25 (flat tyre) to $900 (head gasket) |
| `src/data/cars/inspections.json` | 5 inspection faults | $35 to $290 |
| `bomba.js`, `buildings/exteriors.js`, `map2d/background.js`, `interiors/_life.js` | fuel price signs / receipts | Regular **$3.49/gal**, diesel **$3.89/gal**; receipt = (100 − fuel%) × 0.13 gal × $3.49 |
| `interiors/home.js` | home-garage cars | any model with price ≤ $90,000 |
| `interiors/stand.js` (main) | "FOR SALE · $price" tag | the NPC car price |

**Only on branches** (`origin/city-v2`, `origin/wip-accounts`, `origin/wip-shop`; not on `main`): `src/js/sim/shopjobs.js` and `src/js/sim/dealer.js`. All amounts there are in **TC** (Torque Coins), display only, nothing saved:

| System | Prices (TC) |
|---|---|
| Repair shop (`SHOP`) | labour **60 TC/h** × class (+35% per class step); parts per job (e.g. brake pads 48, disc 62, turbo 620, clutch kit 260); price class from car price: <40k ×1, <100k ×1.25, <300k ×1.7, <1M ×2.6, more ×4 |
| Tyre shop (`TYREJOBS`) | labour **52 TC/h**; tyres 62 (R15) to 240 (R20) each; valves 3, weights 2, recycling 3 |
| Car wash (`WASHJOBS`) | Basic **12**, Premium **24**, Full valet **48**; add-ons 2–5; large vehicle +4 |
| Inspection (`INSPJOBS`) | petrol **36**, diesel **42**, retest **12** |
| Dealership (`DEALJOBS`) | new = model price; used = 60–85% of price; discount 1.5–6% (0–2% at $1M+); registration 120, prep 180, protection 240–360, 3-year warranty 1.2% (min 450); trade-in 30–55%; finance 10–30% deposit, 36/48/60 months, 4.9–7.9% APR |

### 1.2 Online (real economy; Supabase `supabase/migrations/*.sql`)

* `wallets.balance bigint >= 0`, append-only `ledger` (kinds: `salary`, `signup`, `adjust`, `purchase`), `claim_salary()` once per Lisbon calendar day.
* `job_catalog`: **17 junior jobs (tier 1), $80–150/day placeholders**, with seats (posts × 5):
  Mechanic 150, Car Salesman 140, Inspector 130, Tow Truck Driver 125, Tire Technician 115, Assembly Worker 110, Taxi 105, Bus 105, Warehouse 100, Crusher 100, Wash 90, Fuel Attendant 90, Cashier 85, Supermarket Cashier 85, Garbage Collector 85, Parking 80, Newspaper Vendor 80.
* No signup bonus, no tiers 2–4, no taxes, no prices yet. `src/online/online.js` shows money as `$`.
* Roadmap (`docs/ONLINE_ROADMAP.md`): 2 Careers, 3 Needs, 4 House & PC, 5 Cars & Market, 6 Player businesses, 7 City & taxes, 8 Events.

**What changes in this proposal.** The Online gets its own price list (this doc). The offline city prices can stay cosmetic. One option: re-base `models.json` to the same *real reference* column so both cities agree on ratios. That is a later, separate change.

---

## 2. Assumptions

1. **Season 1 = about 6 months** (launch 12 Dec 2026). Everyone starts at **0 TC** with no house, no car and one junior job. There is no signup bonus.
2. One salary claim per played day; a "play day" = log in and claim (later: do a shift).
3. Player mix: **35% Daily** (plays ~95% of days), **40% Regular** (~70%), **25% Casual** (~35%).
4. Job families are filled in proportion to seats: 30% skilled trades, 40% operators & drivers, 30% service & retail.
5. Needs (Phase 3) cost about **16 TC per played day** and freeze while offline. Rent and road tax are billed weekly, whether you play or not.
6. Players keep a cash buffer of ~5 days of costs and buy goals in order: (car or flat, 50/50) → new mid car → 1-bed flat → upper car → supercar → house. They also buy small cosmetics when they have spare money.
7. Car trade-ins go to the NPC dealer (70% buy-back), so the 30% loss is a sink. The player-to-player market is not simulated (it moves money between players and doesn't create any).
8. Prices are fixed by the city (NPC). There is **no CPI inflation** of NPC prices. Inflation risk = idle cash that would push up **player-to-player** prices (used market, auctions).

---

## 3. Salaries and careers

### 3.1 Families (junior base)

| Family | Jobs (S1 junior TC/day) | Old placeholder ($) |
|---|---|---|
| **A · Skilled trades** (125 TC) | Mechanic 130 · Inspector 125 · Tow Truck Driver 125 · Car Salesman 120 (+ commission in Phase 5) | 125–150 |
| **B · Operators & drivers** (105 TC) | Tire Technician 110 · Assembly Worker 105 · Taxi Driver 105 · Bus Driver 105 · Warehouse Worker 100 · Crusher Operator 100 | 100–115 |
| **C · Service & retail** (90 TC) | Wash Attendant 90 · Fuel Attendant 90 · Cashier 90 · Supermarket Cashier 90 · Garbage Collector 90 · Parking Attendant 85 · Newspaper Vendor 85 | 80–90 |

The spread is narrowed from 80–150 to 85–130. Seats are limited, so a 150 TC job would fill on day 1 and leave latecomers with 80 TC. Job choice still matters, by about 45%.

### 3.2 Ladder (family base × multiplier, rounded to 5 TC; net = after income tax §8)

| Tier | Mult. | Requirements | A gross / net | B gross / net | C gross / net | Seats (share of family) |
|---|---:|---|---:|---:|---:|---:|
| 1 Junior | ×1.0 | apply (always a seat) | 125 TC / 123 | 105 TC / 105 | 90 TC / 90 | all |
| 2 Senior | ×1.6 | **10 days worked + 1,200 XP** | 200 TC / 190 | 170 TC / 163 | 145 TC / 141 | 60% |
| 3 Manager | ×2.6 | **35 days + 4,500 XP** + free seat | 325 TC / 295 | 275 TC / 255 | 235 TC / 221 | 15% |
| 4 CEO | ×4.5 | **70 days + 9,000 XP** + free seat | 560 TC / 467 | 470 TC / 404 | 405 TC / 359 | 2% (≈1 per business) |

* **XP:** 100 per worked day + 0–60 shift bonus (Phase 2 shift mini-task). Manager and CEO seats go to the highest XP among eligible players.
* **Inactivity:** 7 days without a claim → job lost (back to junior applications). Proposal for managers and CEOs: if a manager or CEO doesn't claim for 3 days, the seat opens to the next eligible player.
* Example titles per business are in the JSON (`tier_titles`). Examples: Mechanic → Senior Mechanic → Workshop Manager → Workshop CEO. Garbage Collector → Garbage Truck Driver → Route Manager → Sanitation Director.
* Simulated (180 days): seniors at median day 11 (daily players), managers at day 35, CEOs at day 69. Final mix: 38% junior, 45% senior, 13% manager, 2% CEO.

![Career tiers](econ_s1_tiers.png)

---

## 4. Cars

### 4.1 New and collector price list (S1 price = real reference × 0.10, rounded)

"Days of junior pay" = price ÷ 100 TC.

| Car | Real ref. | **S1 price** | Sold as | Fair used | Days of junior pay |
|---|---:|---:|---|---:|---:|
| 1989 Japanese roadster 1.6 (MX-5 NA) | $12,000 | **1,200 TC** | used | 960 TC | 12 |
| 1998 German sedan (E39 5 Series class) | $12,000 | **1,200 TC** | used | 960 TC | 12 |
| 2018 Japanese AWD turbo sedan 2.5 (WRX STI) | $30,000 | **3,000 TC** | used | 2,400 TC | 30 |
| Japanese RWD coupe 2.4 (GR86 / BRZ) | $31,000 | **3,100 TC** | new | 2,480 TC | 31 |
| 1983 Japanese hatchback 1.6 (AE86) | $35,000 | **3,500 TC** | used | 2,800 TC | 35 |
| 2006 Japanese rally sedan AWD (Evo IX) | $40,000 | **4,000 TC** | used | 3,200 TC | 40 |
| Hot hatch 2.0 turbo (Golf R / Type R class) | $45,000 | **4,500 TC** | new | 3,600 TC | 45 |
| Off-road pickup V6 (Tacoma TRD Pro class) | $52,000 | **5,200 TC** | new | 4,160 TC | 52 |
| 1989 Japanese AWD coupe 2.6 (Skyline GT-R R32) | $60,000 | **6,000 TC** | used | 4,800 TC | 60 |
| 1992 American V10 roadster (Viper RT/10) | $60,000 | **6,000 TC** | used | 4,800 TC | 60 |
| 2020 American muscle coupe (Hellcat class) | $72,000 | **7,200 TC** | new | 5,760 TC | 72 |
| 1965 American fastback V8 (Mustang K-code) | $75,000 | **7,500 TC** | used | 6,000 TC | 75 |
| German sport sedan 3.0 (M3 class) | $78,000 | **7,800 TC** | new | 6,240 TC | 78 |
| 1969 Mustang Mach 1 (428 CJ) | $90,000 | **9,000 TC** | used | 7,200 TC | 90 |
| 1985 German coupe 2.3 (E30 M3 class) | $95,000 | **9,500 TC** | used | 7,600 TC | 95 |
| Sport saloon 4-door (M5 / E63 class) | $110,000 | **11,000 TC** | new | 8,800 TC | 110 |
| 1998 Japanese GT 3.0 turbo (Supra Mk4 Turbo) | $110,000 | **11,000 TC** | used | 8,800 TC | 110 |
| 1970 American muscle car V8 supercharged | $130,000 | **13,000 TC** | used | 10,400 TC | 130 |
| 1963 American coupe V8 (split-window class) | $150,000 | **15,000 TC** | used | 12,000 TC | 150 |
| 1990 Evo sedan 2.5 (190E Evo class) | $150,000 | **15,000 TC** | used | 12,000 TC | 150 |
| German rear-engine turbo coupe (911 class) | $160,000 | **16,000 TC** | new | 12,800 TC | 160 |
| 1961 British roadster (E-Type S1) | $160,000 | **16,000 TC** | used | 12,800 TC | 160 |
| Mid-engine supercar V10 (R8 V10 class) | $210,000 | **21,000 TC** | new | 16,800 TC | 210 |
| 1999 Japanese AWD coupe (Skyline GT-R R34) | $220,000 | **22,000 TC** | used | 17,600 TC | 220 |
| Italian super SUV V8 (Urus) | $240,000 | **24,000 TC** | new | 19,200 TC | 240 |
| Lamborghini Huracán | $260,000 | **26,000 TC** | new | 20,800 TC | 260 |
| Italian V12 supercar (Aventador SVJ) | $550,000 | **51,500 TC** | auction · 5 units | – | 515 |
| Italian GT V12 (599 GTO) | $800,000 | **59,000 TC** | auction · 3 units | – | 590 |
| British hybrid hypercar (P1) | $1,600,000 | **76,000 TC** | auction · 2 units | – | 760 |
| American twin-turbo V8 hypercar (Venom F5) | $2,100,000 | **84,000 TC** | auction · 1 unit | – | 840 |
| German F1-engine hypercar (AMG ONE) | $2,700,000 | **92,000 TC** | auction · 1 unit | – | 920 |
| 1987 Italian twin-turbo supercar (F40) | $3,000,000 | **95,500 TC** | auction · 1 unit | – | 955 |

The City taxi (fleet, real ~$30k) is not for sale. It is a job vehicle.

**Notes on the references.** Current models use about the MSRP of a comparable trim. Classics and collector cars use typical 2025–26 market value, which is why the Supra Mk4, R34 and F40 are far above their original MSRP. The model identities were inferred from the names, hp and weight in `drag_specs.json`. For example, `gt12` at 670 hp and 1,605 kg = 599 GTO, and `saloon90` ≈ 190E Evo. Please correct any that are wrong. `sedan98` is labelled "2.5", but its drag spec says 343 hp. Worth checking.

**Hypercars (APPROVED: compressed prices).** These are auction-only, with a fixed number of numbered units per season (sink + scarcity + video content). Above $500k real, prices are compressed: `game = 0.10 × 500,000 × (real / 500,000)^0.36`. Order and spacing are kept (SVJ 51.5k, 599 GTO 59k, P1 76k, Venom 84k, AMG ONE 92k, F40 95.5k TC), but the top is 3× cheaper than real ratios would give (F40 was 300k TC). Auctions open at the listed reserve price, plus the 8% fee and registration. A CEO saving ~350 TC/day needs ~150–270 days. The simulation sells none within 180 days; in a 365-day run the first sale comes on day 246, and 10 of the 13 units go to CEOs by day 360. Hypercars are a late-season and season-finale goal; Phase 6 business income will bring them forward.

### 4.2 Dealership rules (new cars)

* Price = S1 price, no haggling. Optional cosmetic "discount days" of up to 5% (shown in the dealer.js finance desk).
* **Registration + plates 3%** (min 40 TC), paid on every purchase, new or used (sink).
* Showroom stock rotates daily and is the same for everyone (`DEALJOBS.display`). New models in the `new` column can be ordered any day. Rotation only changes what is shown in 3D.
* **Finance: not in S1.** The `balance >= 0` invariant stays. Loans can come with the bank in Phase 4.
* Trade-in = NPC buy-back (below).

### 4.3 Used market rules

* **NPC used lot** price = S1 price × condition: **Concours ×1.15 · Good ×1.0 · Fair ×0.8 · Rough ×0.65**. Rough cars break down twice as often. Cheapest car on day 1: Rough MX-5 NA or E39 at **780 TC**.
* **NPC buy-back / trade-in** = what you paid × value factor × **0.70**.
  * Modern cars: −15% on first resale, −1% per 1,000 km / 620 mi driven in-game, floor 45%.
  * Classics (`cls: classic`): no age loss, only −0.5% per 1,000 km / 620 mi, floor 70%.
* **Player-to-player market (Phase 5):**
  * Free price within **50–150% of the S1 reference** for that condition (blocks money transfers between alts).
  * **5% seller fee** (sink).
  * 24 h listing minimum.
* **Auctions:** 8% fee (sink). Hypercars enter only through city auctions; resale goes through auctions too.

---

## 5. Car services (Phase 5)

| Service | S1 price | Notes |
|---|---|---|
| Fuel regular | **0.50 TC/L · 1.89 TC/gal** | was $3.49/gal sign (real × ~0.5) |
| Fuel diesel | **0.55 TC/L · 2.08 TC/gal** | was $3.89/gal |
| Fuel premium (supercars) | **0.60 TC/L · 2.27 TC/gal** | supercars burn ~2× |
| Repair labour | **30 TC/h** (× class: +35% per class step) | offline 60 TC/h × 0.5 |
| Tyre labour | **26 TC/h** | offline 52 TC/h × 0.5 |
| Tyres, each | R15 31 TC · R16 37 TC · R17 48 TC · R18 64 TC · R19 83 TC · R20 120 TC | + valve 2, TC weights, recycling 2 TC |
| Wash | Basic **6 TC** · Premium **12 TC** · Full valet **24 TC** · large vehicle +2 TC · add-ons 2 TC | |
| Inspection | petrol **18 TC** · diesel **21 TC** · retest 6 TC | every 30 days; late = 50 TC fine |
| Tow | **45 TC** (first 5 km / 3 mi) + 2 TC/km | |
| Parking | 1 TC/h · 6 TC/day · fine 30 TC | |

**Repair quotes** (parts × 0.5 × class + hours × rate). Classes by S1 car price: 1 <4k TC, 2 <10k TC, 3 <30k TC, 4 <100k TC, 5 above.

| Job | Labour h | Class 1 | Class 2 | Class 3 | Class 4 | Class 5 |
|---|---:|---:|---:|---:|---:|---:|
| Puncture | 0.5 | 20 TC | 25 TC | 30 TC | 45 TC | 60 TC |
| Four tyres | 1 | 230 TC | 280 TC | 375 TC | 560 TC | 855 TC |
| Brakes pads + discs | 1.6 | 140 TC | 170 TC | 215 TC | 315 TC | 470 TC |
| Check-engine (O2 + plugs) | 1 | 75 TC | 90 TC | 115 TC | 170 TC | 250 TC |
| Exhaust silencer | 1.4 | 125 TC | 150 TC | 195 TC | 285 TC | 425 TC |
| Shocks (pair) | 2.5 | 205 TC | 245 TC | 315 TC | 455 TC | 670 TC |
| Battery | 0.4 | 70 TC | 85 TC | 115 TC | 170 TC | 260 TC |
| Timing belt | 4.5 | 265 TC | 310 TC | 385 TC | 550 TC | 790 TC |
| Head gasket | 8 | 370 TC | 425 TC | 515 TC | 710 TC | 1,000 TC |
| Alternator | 2 | 175 TC | 210 TC | 275 TC | 400 TC | 590 TC |
| Starter motor | 1.5 | 140 TC | 165 TC | 215 TC | 310 TC | 460 TC |
| Clutch | 5 | 320 TC | 375 TC | 470 TC | 670 TC | 975 TC |
| Turbo rebuild | 4 | 470 TC | 570 TC | 745 TC | 1,100 TC | 1,645 TC |
| Radiator | 2 | 145 TC | 175 TC | 220 TC | 320 TC | 465 TC |
| Water pump | 2.5 | 135 TC | 155 TC | 195 TC | 270 TC | 390 TC |

A head gasket on a 780 TC beater costs ~4 days of junior pay. That is painful but fair, and it is why buying Rough is a gamble.

---

## 6. Food and drink (Phase 3)

A played day needs a basket of about **15–18 TC**. Needs freeze while you are offline.

| Item | Price | Item | Price |
|---|---:|---|---:|
| Water 0.5 L / 17 oz | 0.50 TC | Sandwich | 3 TC |
| Coffee | 1 TC | Hot dog | 2.50 TC |
| Soft drink can | 1 TC | Slice of pizza | 2 TC |
| Energy drink | 2 TC | Burger + fries | 6 TC |
| Fresh juice | 2.50 TC | Salad bowl | 5 TC |
| Staff canteen (fire station chili, etc.) | 3 TC | Diner meal | 8 TC |
| Groceries, 3 home meals (needs a home with a kitchen) | 9 TC | Restaurant dinner | 15 TC |

Groceries make renting worth it: 9 TC for 3 meals at home against ~16 TC eating out.

---

## 7. Housing, PC, clothing and customisation

### 7.1 Rent (Phase 4)

Rent is billed weekly. Move-in = 1 week deposit (refundable) + first week. Eviction after 2 unpaid weeks.

| Home | Rent/day | Move-in | Garage | Buy price (real ref.) |
|---|---:|---:|---:|---:|
| Shelter bed (free, poor rest) | 0 TC | – | 0 | – |
| Shared room | 10 TC | 140 TC | 0 | – |
| **Studio** | **20 TC** | **280 TC** | 1 | 11,500 TC ($115k) |
| 1-bed flat | 35 TC | 490 TC | 1 | 21,500 TC ($215k) |
| 2-bed flat + garage | 60 TC | 840 TC | 2 | 35,000 TC ($350k) |
| House + 2-car garage | 110 TC | 1,540 TC | 2 | 60,000 TC ($600k) |
| Villa + 4-car garage | – | – | 4 | 150,000 TC ($1.5M) |
| Penthouse | 250 TC | 3,500 TC | 3 | 250,000 TC ($2.5M) |

* Extra garage slot: 8 TC/day.
* Property tax: 0.15%/week of the buy price.
* Owning = no rent, more garage slots, decoration, no eviction. Prestige plus a large late sink.
* PC at home: Basic **120 TC** (job portal, bank). Gaming PC **450 TC** (orders with delivery, bank, stream deck).

Buy prices use the same ×0.10 as cars. Within 180 days nobody in the sim buys a house; houses are the late-season and multi-season sink.

### 7.2 Clothing shop (planned: jackets, caps, colours, accessories)

| Item | Price | Item | Price |
|---|---:|---|---:|
| Cap / beanie | 8 TC | Sneakers | 30 TC |
| T-shirt | 10 TC | Boots | 45 TC |
| Hoodie | 25 TC | Sunglasses | 15 TC |
| Work jacket | 30 TC | Watch | 60 TC |
| Bomber jacket | 45 TC | Gold chain | 250 TC |
| Leather jacket | 120 TC | Racing suit (drag) | 180 TC |
| Jeans / cargo | 20–22 TC | **Re-colour any item** | **5 TC** |
| Designer jacket | 600 TC | Luxury watch | 2,500 TC |
| **Season 1 limited jacket (numbered)** | **5,000 TC** | | |

### 7.3 Car customisation

* Respray solid 150, TC metallic / pearl 300 TC
* Wrap 450 TC
* Custom plate 250 TC
* Window tint 60 TC
* Wheels 400 TC; premium wheels 1,200 TC

The cheap items (re-colour 5, TC cap 8 TC) give everyone something to buy in week 1. The limited and luxury items, and the hypercar auctions, are the sinks for top earners.

---

## 8. Taxes and fees (Phase 7 introduces the Mayor's budget; S1 can start with these)

| Tax / fee | Rate | Where |
|---|---|---|
| **Income tax** (on each salary claim, marginal) | 0% up to 100 TC · 10% 100–250 TC · 20% 250–400 TC · 30% above | juniors pay ~0; CEO A pays 93 TC of 560 TC |
| Car registration + plates | 3% of price (min 40 TC) | every car purchase |
| Road tax + insurance | 0.25% of car price per week (min 5 TC) | Huracán 65 TC/week, beater 5 TC/week |
| Property tax | 0.15% of value per week | owned homes |
| Player market seller fee | 5% | Phase 5 |
| Auction fee | 8% | Phase 5 |
| Late inspection fine / parking fine | 50 TC / 30 TC | |

Taxes go to a **city treasury** (one ledger account). In Phase 7 it can fund roads and works, chosen by vote. Until then the money is removed from circulation (a sink).

---

## 9. Sources vs sinks

| Sources (money in) | Sinks (money out) |
|---|---|
| Daily salary (only source in S1 Phase 1–2) | Income tax |
| *Later:* drag prizes, daily missions, employee of the month, player businesses (Phase 6: profit = transfer from players + NPC customers, needs a cap) | Food & drink, rent, deposits kept on eviction |
| *Later:* Car Salesman commission (NPC sales) | NPC car purchases, 30% trade-in loss, registration |
| | Fuel, repairs, tyres, wash, inspection, tow, parking, fines |
| | Road tax/insurance, property tax |
| | Clothes, customisation, limited items |
| | Market fees (5%), auction fees (8%), hypercar auctions |

**Simulated sink mix over 180 days** (share of all money removed; total = 81% of all salary paid):

| Sink | Share |
|---|---:|
| Car purchases (net of trade-in) | 36% |
| Rent | 28% |
| Food & drink | 12% |
| Income tax | 6% |
| Clothes & customisation | 6% |
| Repairs | 5% |
| Fuel | 3% |
| Wash & inspection | 2% |
| Registration | 1.5% |
| Road tax & insurance | 1% |

---

## 10. Simulation (`tools/econ_sim.py`)

Run: `python3 tools/econ_sim.py` (plots + results), `--sensitivity`, `--table` (car list). Pure Python + matplotlib, reads only `docs/economy_s1_draft.json`.

### 10.1 Wallet balance (cash only; cars and homes not counted)

| | p10 | median | mean | p90 | p99 |
|---|---:|---:|---:|---:|---:|
| Day 60 | 265 TC | 1,296 TC | 1,715 TC | 3,780 TC | 4,975 TC |
| Day 180 | 559 TC | 2,966 TC | 4,107 TC | 9,283 TC | 18,923 TC |

![Balance](econ_s1_balance.png)

### 10.2 Sources vs sinks

The line is gross salary per active player. The stack is where it goes. Car purchases come in waves (first car ~day 14, mid car ~day 50, upper car ~day 100). Rent and food are the steady base.

![Flows](econ_s1_flows.png)

### 10.3 Goals reached

![Goals](econ_s1_goals.png)

### 10.4 Inflation risk

* **Sink ratio:** 0.73 at day 60, 0.81 at day 180 (last week 0.87). The target band is 0.75–0.9.
* **Mean balance growth:** +16 TC/day at day 60, +15 TC/day at day 180. That is low; most people are saving for a goal.
* **Where idle money builds up:** managers and CEOs (p99 ≈ 19k TC at day 180). They are the players who will set prices in the Phase 5 player market. The countermeasures are the ±50% price band, the 5% / 8% fees, weekly road tax on expensive cars, houses, and the limited-edition auctions. If p99 keeps climbing after day 120, add another sink. A Phase 6 business licence (e.g. 25k TC) would be the natural one. With compressed prices, the 13 hypercar auction units (51.5k–95.5k TC) start absorbing CEO savings from about day 246 (365-day run).
* **Risk to watch:** manager and CEO seats fill with the first daily players by about day 45, and late joiners can't get in. Mitigations: the 3-day inactivity rule for seats (§3.2), plus extra businesses and branches that open more seats (this matches the existing "second workshop" idea).

### 10.5 Sensitivity (one knob at a time, 3,000 players, 180 days)

| Scenario | Daily: 1st car | Daily: flat | Daily: new mid car | Regular: new mid car | Supercar by day 180 | Sink ratio | Mean balance day 180 |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Proposal (base)** | day 14 | day 8 | day 52 | day 87 | 6.2% | 0.81 | 4,107 TC |
| Car/house prices +20% (K_ASSET 0.12) | day 15 | day 8 | day 59 | day 99 | 2.9% | 0.80 | 4,317 TC |
| Car/house prices -20% (K_ASSET 0.08) | day 12 | day 8 | day 45 | day 74 | 10.9% | 0.82 | 3,973 TC |
| All salaries +20% | day 12 | day 8 | day 44 | day 75 | 11.1% | 0.81 | 4,883 TC |
| Food +50% (24 TC/day) | day 15 | day 10 | day 54 | day 93 | 5.1% | 0.82 | 3,933 TC |
| No income tax | day 13 | day 8 | day 50 | day 82 | 7.9% | 0.80 | 4,329 TC |

Supercar ownership is the most sensitive outcome. Salaries +20% or prices −20% almost double it, so "supercar = top career only" depends on keeping K at 0.10 and the ladder as proposed.

**Limitations.**
* Behaviour is scripted: no player market, no business income, no drag prizes.
* Needs are a flat basket.
* Deposits are counted as spent.
* Seat competition assumes players stay in their job family.

Treat the numbers as ±20%.

---

## 10b. Future income sources (to design later)

Each idea comes with a cap or a sink so it can be added without breaking the balance above. Rule of thumb: any new source must stay under ~25% of salary income for the median player, and the sink ratio must stay at or above 0.75.

1. **Collectible items / loot drops.** Items found on shifts or in the city (rare parts, vintage plates, Mayor memorabilia). Sold to NPC collectors at a fixed price, or on the player market (5% fee). Cap: daily drop limit, rarity tiers.
2. **Daily missions and streaks.** 3 missions a day (deliver parts, tow a car, wash 5 cars) for 10–40 TC each, plus a 7-day streak bonus. Cap: ~60 TC per day, and only while employed.
3. **Drag-race prizes and correct predictions** (Phase 8, already approved for the offline city). Entry fees fund most of the prize pool, and the house keeps 10%, so the net injection is small.
4. **Side gigs** (car flipping, detailing, parts runs). Buy a Rough car, repair it at the workshop and sell it on the player market. Profit comes from other players, minus repair costs, the 5% fee and registration. This is money moving between players, not new money.
5. **Employee of the month and city awards.** One award per business per month (e.g. 500 TC + a cosmetic badge). The total is fixed and small.
6. **Passive income from assets (Phase 4–6).** Rent out a spare garage slot or room to other players, or business dividends. Property tax and the 5% fee act as the brake.

## 11. Implementation notes (for after approval; not done)

* **Migration (new file, never edit old ones):**
  * Update tier-1 `daily_salary` values.
  * Add tiers 2–4 rows per business (seat counts from the shares).
  * Extend the `ledger.kind` check: `tax`, `rent`, `food`, `car`, `service`, `fee`, `refund`, `treasury`.
  * Add a `city_treasury` account.
* **`claim_salary()`:** compute income tax from the brackets and insert two ledger rows (salary +, tax −). Add XP and days worked to `employment`. Add `promote()` with seat checks under `for update`.
* **Price tables live server-side** (a `price_list` table seeded from `docs/economy_s1_draft.json`). Clients only display them, and every purchase is a SECURITY DEFINER function that reads the price itself.
* **Currency:** rename `$` to TC in the Online UI (`src/online/online.js` `money()`: format `1,250 TC`) when the economy ships.
* **Offline city:** optional re-base of `models.json` `price` to the same reference ratios. The offline city is cosmetic, so it is low priority.

---

## 12. What needs approval

Owner decisions so far are marked [x]. Everything else is still open.

- [x] **APPROVED** **Two-scale rule:** cars/houses = real × **0.10**; daily life = real × **0.5**.
- [ ] **Car list** (§4.1): the real references and model identities, especially `gt12` = 599 GTO, `saloon90` = 190E Evo, `sedan98` spec, and Mach 1 as a 1969 classic.
- [ ] **Which cars are new / used-only / auction-only**, and the **auction unit counts** (SVJ 5, 599 GTO 3, P1 2, Venom 1, AMG ONE 1, F40 1).
- [x] **APPROVED** **Hypercar pricing: compressed** (above $500k real, exponent 0.36; F40 95.5k TC). The real-ratio option (F40 300k TC) is rejected.
- [ ] **Used rules:** condition multipliers, 70% buy-back, depreciation, player-market ±50% band and 5% fee, auctions 8%.
- [ ] **Salary families and junior pay** (90 / 105 / 125 TC). Replaces $80–150 placeholders.
- [ ] **Ladder** ×1 / ×1.6 / ×2.6 / ×4.5, promotion requirements (10 / 35 / 70 days; 1.2k / 4.5k / 9k XP), seat shares (60% / 15% / 2%) and 7-day job loss. (**3-day seat release for managers/CEOs: APPROVED**)
- [ ] **Services:** fuel 0.50 TC/L (1.89 TC/gal), labour 30 TC/h, wash 6/12/24 TC, inspection 18/21 TC, tyres, tow, parking.
- [ ] **Food basket** ~16 TC/day; the item list.
- [ ] **Rent** (studio 20 TC/day, move-in = 2 weeks) and **buy prices** (×0.10: studio 11.5k TC to penthouse 250k TC).
- [ ] **Clothing and customisation** list, including the 5,000 TC numbered S1 jacket.
- [ ] **Taxes:** income brackets 0/10/20/30%, registration 3%, road tax 0.25%/week, property 0.15%/week. Treasury held until Phase 7.
- [x] **APPROVED** **No finance/loans in S1** (balance never negative).
- [x] **APPROVED** **Currency: TorqueCoins (TC)**, written `1,250 TC`. The Online UI (`online.js` `money()`) will need the matching change after approval.
