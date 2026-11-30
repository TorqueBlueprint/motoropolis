# Motoropolis Online: items, inventory and needs (Season 1 design)

> Status: design approved in principle by the owner (30 Nov 2026). Branch `wip-items`, Online only, not on main until approved.
> Prices use the S1 economy (docs/ECONOMY_S1.md on wip-prices): currency TC, junior pay about 100 TC per day.

## 1. Owner decisions

| Question | Decision |
|---|---|
| Wear | **Car parts wear, slowly** (owner: not so fast that players can't do anything). **Clothes and furniture never wear.** |
| Who fits parts | **Bolt-on parts: anyone, in their own garage. Advanced parts (real mechanical work): only a mechanic.** A player mechanic is paid for the labour; an NPC mechanic at the Repair Shop is the fallback, at a higher price. |
| Food and drink | **Two bars, Food and Drink.** Players need to carry food and drink in their inventory; eating and drinking keeps energy up. |

## 2. Core rule: every item is a real thing in a real place

Each item instance has an owner, a location and a state. Nothing exists only on the client.

| Location | Holds | Starting size |
|---|---|---|
| `fridge` (home) | food, drink | 12 slots |
| `garage` (home) | car parts, tools, tyres | 20 slots, shelves can be upgraded |
| `wardrobe` (home) | clothes, accessories | 30 slots |
| `trunk` (owned car) | anything small, carried around | 6 slots |
| `pocket` (player) | food, drink, phone-sized items | 10 slots (was 4; owner test 1 Dec, migration 20261201000400) |
| `installed` (a car) | fitted parts, one per car slot | per car |
| `market` | listed for sale (locked) | - |

Players without a house start with `pocket` only; a rented room gives a small fridge (6) and no garage.
Stackable items (drinks, food, oil) stack up to 10 per slot.

## 3. Item catalogue (data, not code)

One central table `item_catalog` (mirrored in `src/data/online/items.json`). Adding an item = adding a row.

Fields: `id`, `name`, `kind` (food, drink, part, tool, clothing, furniture, collectible), `slot` (for parts: intake, exhaust, ecu, turbo, tyres, brakes, suspension, clutch, gearbox, wheels, weight, nitrous), `fit` (`diy` or `mechanic`), `labour_h` (mechanic hours), `stack`, `price_tc`, `effects` (json), `fits` (car classes or `any`), `shop` (where it is sold), `rarity`.

### 3.1 Starter list (about 30 items)

Prices: food and drink at the daily-life scale (50% of real), performance parts at the asset scale (10% of real, like cars).

**Food and drink (Supermarket, Gas station shop)**

| Item | Food | Drink | Price |
|---|---|---|---|
| Water bottle 0.5 L / 17 oz | - | +25 | 1 TC |
| Cola can 330 ml / 11 oz | - | +20 (+5 energy now) | 1 TC |
| Coffee | - | +10 (+15 energy now) | 1 TC |
| Energy drink | - | +15 (+25 energy now) | 2 TC |
| Sandwich | +30 | - | 3 TC |
| Burger meal | +55 | +15 | 5 TC |
| Pizza (whole, 4 portions) | +35 each | - | 8 TC |
| Fruit | +15 | +5 | 1 TC |
| Ready meal (microwave, needs a house) | +60 | - | 4 TC |
| Pack of 6 water bottles | 6 × water | | 4 TC |

**Bolt-on parts, DIY in the garage (Auto Parts store)**

| Item | Slot | Effect (applied in the drag sim) | Price |
|---|---|---|---|
| Cold-air intake | intake | +2% power | 45 TC |
| Cat-back exhaust | exhaust | +3% power, louder | 120 TC |
| ECU tune stage 1 | ecu | +8% power on turbo cars, +3% NA | 70 TC |
| Lightweight wheels | wheels | -15 kg / 33 lb | 180 TC |
| Street tyres | tyres | grip 1.00 | 4 × S1 tyre price for the car's rim (R15 31 … R20 120 TC each) |
| Sport tyres | tyres | grip 1.08 | ×1.6 |
| Drag radials | tyres | grip 1.20 launch, worse cornering | ×2.2 |
| Uprated brake pads | brakes | shorter stops | 25 TC |
| Battery delete / lightweight battery | weight | -8 kg / 18 lb | 40 TC |

**Advanced parts, mechanic only (Auto Parts store, fitted at the Repair Shop)**

| Item | Slot | Labour | Effect | Price |
|---|---|---|---|---|
| Turbo upgrade (turbo cars) | turbo | 5 h | +18% power, more lag | 450 TC |
| Turbo kit (NA cars) | turbo | 8 h | +35% power, adds lag | 600 TC |
| ECU tune stage 2 (needs intake + exhaust) | ecu | 1.5 h | +12% on top of stage 1 | 110 TC |
| Coilovers | suspension | 4 h | better launch and handling | 150 TC |
| Performance clutch | clutch | 5 h | holds more torque, faster shifts | 90 TC |
| Short-shift / sequential gearbox | gearbox | 7 h | faster shifts | 400 TC |
| Nitrous kit (+ 1 refill) | nitrous | 3 h | +20% power for 6 s per refill | 160 TC; refill 12 TC |

Labour: a player mechanic sets their own price within 40–90 TC/h; the NPC mechanic charges 90 TC/h. The labour goes to the player mechanic's wallet (game keeps a 5% fee).

**Tools and garage**

| Item | Use | Price |
|---|---|---|
| Basic toolbox | needed for any DIY fit | 25 TC |
| Garage shelf | +10 garage slots | 60 TC |
| Engine oil 5 L / 1.3 gal | oil change: slows engine-part wear by half for 1,000 km / 620 mi | 15 TC |
| Service kit | +50% condition on a bolt-on part, DIY | 15 TC |

**Clothing (Clothing shop, later)**: tops, trousers, shoes, caps, jackets, 5–60 TC. Cosmetic only.

Collectibles (events, milestones) and furniture come later (section 8).

## 4. Food, Drink and Energy

* Two bars, **Food** and **Drink**, 0–100. **Energy** is derived: the lower of the two, plus short boosts from coffee and energy drinks.
* The bars drop only while the player is in the city or on a shift, not while offline, so casual players are not punished for days away:
  * Food: -1 every 6 min online, -15 per shift.
  * Drink: -1 every 4 min online, -20 per shift.
* Below 25 in either bar: walk speed -20% and a warning. **Below 10: you cannot start a shift** until you eat or drink.
* Eating and drinking: open the fridge at home, or use items from your pocket or trunk anywhere. Shops can also sell for immediate use.
* New players start with 1 sandwich and 2 water bottles in their pocket.
* Daily cost of staying fed: about 6–10 TC, so under 10% of a junior's pay. It is a habit and a sink, not a grind.

## 5. Cars and parts

* Each owned car has slots (intake, exhaust, ecu, turbo, tyres, brakes, suspension, clutch, gearbox, wheels, weight, nitrous). One part per slot.
* **Look at the car:** the garage shows the car with a parts panel; each slot shows the fitted part or the stock part.
* **DIY fit:** in your garage, with a basic toolbox, drag a bolt-on part from the garage shelf to the slot. Removing returns it to the garage.
* **Mechanic fit:** take the car to the Repair Shop and create a work order with the part. A player mechanic on shift accepts it, does a short timed job (real time = labour hours ÷ 6, e.g. a 5 h turbo job takes 50 min) and is paid. If no player accepts within 15 min, the NPC mechanic does it at the NPC rate.
* Fitted parts change the car's numbers (power, weight, grip, shift time). The **drag strip** uses them, so a tuned WRX beats a stock one. Rules: power gains multiply, capped at +60% over stock; stage 2 requires stage 1, intake and exhaust.
* Parts stay with the car when the car is sold, or can be removed first.
* **Wear (owner decision: car parts wear, slowly; clothes do not).**
  * Every fitted part has a condition from 100% to 0%. It drops with use, never with time offline:
    * driving: -1% per 150 km / 93 mi;
    * drag runs: -0.5% per run (nitrous: -1% per shot);
    * tyres wear 3× faster than other parts; drag radials 5×.
  * A regular player (about 30 km / 19 mi and 10 runs per play day) loses about 5–7% a day, so a part lasts **2–3 weeks of play** (tyres about a week).
  * 100–40%: full effect. Below 40% the gain shrinks in step with the condition and the garage shows a warning. At 0% the part stops giving anything (the car runs as stock) but never strands the player.
  * **Repair** at the Repair Shop (mechanic, player or NPC) brings a part back to 100% for 30% of its price plus labour (tyres can't be repaired, only replaced). Bolt-on parts can also be serviced at home with a service kit (15 TC, +50%).
  * Stock parts don't wear (a car can always drive).

## 6. Money flow

* **Earn:** salary, labour as a mechanic, commissions in shops (salespeople), selling items and cars on the market, drag races with prizes, scrapping cars at the junkyard (used parts).
* **Spend:** food and drink, fuel, parts, labour, clothing, garage shelves, house rent, market fees.
* **Sinks** (to fight inflation): part repairs and replacement tyres, food and drink, fuel, a **5% market fee**, the 5% labour fee, NPC labour, nitrous refills, and later cosmetics and furniture.

## 7. Market (phase 2)

* Players list an item from garage, wardrobe or fridge with a price; the item is locked in `market` until sold or withdrawn.
* Buying moves the item to the buyer's garage (or fridge/wardrobe by kind) and the money to the seller, minus 5%.
* Price history per item (median of the last 20 sales) is shown on the listing.
* Junkyard: scrapping a car gives 1–3 random used parts from that car's slots (stock or fitted).

## 8. Later

Collectibles from events (Christmas, races, city milestones), auctions for rare items, furniture for houses, weekly drag events with prizes, shop ownership for managers/CEOs.

## 9. Server rules (Supabase)

All changes through security-definer RPCs; the client never writes item rows.

* Tables: `item_catalog`, `items` (instance: id, owner, item_id, qty, location, car_id, created_at), `player_needs` (food, drink, updated_at), `car_parts` (car_id, slot, item instance), `work_orders`, `market_listings`, `item_ledger` (append-only: buy, sell, eat, fit, remove, list, withdraw, scrap, grant).
* RPCs: `buy_item`, `move_item`, `consume_item`, `fit_part_diy`, `remove_part`, `create_work_order`, `accept_work_order`, `complete_work_order`, `list_item`, `buy_listing`, `withdraw_listing`, `tick_needs`.
* `tick_needs` computes decay from `updated_at` and time online on the server, never from client numbers.
* Every money change also goes into the existing `ledger` (new kinds: `purchase_item`, `labour`, `market_sale`, `market_fee`).
* Rate limits as in `save_position`.

## 10. Phases

1. **For launch (12 Dec):** catalogue, inventory (pocket, fridge, garage, trunk), Supermarket and Auto Parts shops, Food and Drink bars, DIY bolt-on parts, parts changing the car's numbers.
2. **Right after:** mechanic work orders (player and NPC), market between players, junkyard used parts.
3. **Later:** clothing shop, collectibles, auctions, furniture, race prizes.

## 11. Phase 1 implementation (branch `wip-items`)

**Migrations (apply in this order, after the phase 1 migrations and after wip-econ's 000100-000199 if present):**

1. `supabase/migrations/20261201000200_items_core.sql`: tables, RLS, helpers, RPCs, triggers.
2. `supabase/migrations/20261201000201_items_catalog.sql`: catalogue + car aspiration. Generated by `python3 tools/items_seed.py` from `src/data/online/items.json` and `src/data/cars/drag_specs.json`.
3. `supabase/migrations/20261201000202_items_backfill.sql`: storage, needs and the starter pack for players who already exist.

**Tables:** `item_catalog`, `item_car_specs`, `items` (instances; location pocket / fridge / garage / trunk / wardrobe / installed / market; `condition` and `uses` per instance), `car_parts` (car, slot, item), `car_usage` (km, runs, oil cover, daily caps), `player_needs`, `player_storage` (fridge / garage / wardrobe sizes, shelf bonus), `item_ledger` (append-only). The browser can only SELECT its own rows.

**RPCs (signed-in players):** `my_items()`, `tick_needs()`, `buy_item(item, qty, dest, car)`, `move_item(item, to, car, qty)`, `consume_item(item)` (eat, drink, put up a shelf), `fit_part_diy(item, car)`, `remove_part(car, slot)`, `use_on_car(item, car, slot)` (engine oil, service kit, nitrous refill), `repair_part_npc(car, slot)`, `record_drive(car, km, runs, shots)`, `car_tune(car)`.

**Hooks for the other branches:**
* `player_cars` (wip-econ): created here only if missing, as `(id, owner, glb, created_at)`.
* Homes (wip-econ): call `public.items_set_home(user, fridge, garage, wardrobe)` when a player rents or buys a home (no home = pocket only).
* Shifts: a BEFORE INSERT trigger on `salary_claims` refuses the claim when Food or Drink is below 10 and takes the shift cost (-15 / -20). A future `start_shift()` can call `public.needs_shift_gate(uid, true)` instead.
* Online time: an AFTER trigger on `player_state` (position saves) credits up to 30 s per save; `tick_needs()` up to 75 s per call. Offline time is never credited.
* Ledger kinds: the check is rebuilt as the union of the existing kinds and `purchase_item`, `service`, `labour`, `market_sale`, `market_fee`.
* Drag strip / driving: `MTPItems.carNumbers(glb, parts)`, `MTPItems.dragRun(glb, parts)` and `MTPItems.recordDrive(carId, km, runs, shots)` in `src/online/items.js`.

**Owner follow-ups (30 Nov):**
* Lightweight wheels have their own `wheels` slot (12 slots); the battery keeps `weight`.
* NPC repair labour is at least 0.25 h.
* The server checks the place: shop purchases only inside one of the item's shops (`player_state.place` = market / bomba / pecas), fridge / garage / wardrobe moves, eating from the fridge, shelves, DIY fitting, removing and car care only at `home`, NPC repairs only at `oficina` (`public.items_place`). The saved place counts when saved in the last 30 s, or while the player is still online (heartbeat or position save in the last 90 s). The client saves the place and retries once when the server says "Go inside / Go home".
* Tyre sets are sized for a car: price = 4 × the tyre price for its rim (`src/data/online/rims.json`, table `item_rims`, `item_car_specs.rim`) × 1 / 1.6 / 2.2; a set only fits cars with that rim (`items.size`). `buy_item` takes `p_for_car` for tyres.
* Every player starts in a basic rented room with a small garage and fridge: wip-econ calls `items_set_home(uid, 6, 10, 10)`.

**Client:** `src/online/items.js` (inventory overlay, Supermarket / gas station / Auto Parts shops, garage parts panel, Repair Shop, car numbers) and `src/online/needs.js` (Food / Drink HUD, heartbeat, walk speed). `walk.js` exposes `where()`, `hold()`, `toast()`, `paused()` and asks `MTPNeeds.walkMul()`.
