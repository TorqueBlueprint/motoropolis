/* Motoropolis Online: items, inventory, shops and car parts (docs/ONLINE_ITEMS.md, phase 1).
   Injected by tools/build_online.py as a classic <script> after walk.js; needs.js (Food / Drink bars) follows it.
   Every item is a row on the server (Supabase): this file only reads the player's own rows through my_items() and asks
   the SECURITY DEFINER RPCs to change them (buy_item, move_item, consume_item, fit_part_diy, remove_part, use_on_car,
   repair_part_npc, record_drive). The catalogue comes from src/data/online/items.json (inlined at build time; the
   server table item_catalog decides prices). ?mock=1 runs the same screens against a small local copy of the rules.
   Where you are decides what you can do: shops inside the Supermarket / gas station shop / Auto Parts store, the
   fridge, garage and DIY parts at home, NPC repairs at the Repair Shop; pocket and trunk anywhere.
   MTPItems.carNumbers(glb, parts) / MTPItems.dragRun(glb, parts) give a car's tuned numbers for the drag strip.
   Prices in TC. No subscriber numbers here. */
(function () {
  'use strict';
  var SB_URL = 'https://bxjitnmvmjbampgyrsxf.supabase.co';
  var qs = new URLSearchParams(location.search);
  var MOCK = qs.get('mock') === '1';
  var CAT = /*@@ITEMS@@*/null;
  var RIMS = /*@@RIMS@@*/null;   /* src/data/online/rims.json: tyre price per rim size, rim size per car */
  if (!RIMS || !RIMS.price) RIMS = {price: {'17': 48}, cars: {}};
  if (!CAT || !CAT.items) CAT = {slots: [], items: []};
  var BY = {};
  CAT.items.forEach(function (c) { BY[c.id] = c; });
  var SLOTS = CAT.slots;
  var SLOT_NAMES = {intake: 'Intake', exhaust: 'Exhaust', ecu: 'ECU', turbo: 'Turbo', tyres: 'Tyres', wheels: 'Wheels', brakes: 'Brakes',
    suspension: 'Suspension', clutch: 'Clutch', gearbox: 'Gearbox', weight: 'Weight', nitrous: 'Nitrous'};
  var LOCS = {pocket: 'Pocket', fridge: 'Fridge', garage: 'Garage shelves', trunk: 'Trunk', wardrobe: 'Wardrobe'};
  var SHOPS = {market: 'Supermarket', bomba: 'Gas station shop', pecas: 'Auto Parts store'};
  var ENGINE = {intake: 1, exhaust: 1, ecu: 1, turbo: 1, nitrous: 1};

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(cls, text, fn, dis) { var b = el('button', cls, text); b.type = 'button'; if (dis) b.disabled = true; b.addEventListener('click', fn); return b; }
  function tc(n) { return (Number(n) || 0).toLocaleString('en-US') + ' TC'; }
  function kgTxt(k) { return Math.round(k).toLocaleString('en-US') + ' kg / ' + Math.round(k * 2.20462).toLocaleString('en-US') + ' lb'; }
  function online() { return window.MTPOnline || null; }
  function walk() { return window.MTPWalk || null; }
  function carName(glb) {
    var M = window.__ONCAR && window.__ONCAR.MODELS;
    if (M) { for (var i = 0; i < M.length; i++) if (M[i].glb === glb) return M[i].n; }
    return glb;
  }
  /* the city script's drag physics (build_online.py exposes it as window.__ONCAR on this page) */
  function drag() { return window.__ONCAR && window.__ONCAR.DRAG || null; }
  function spec(glb) { var G = drag(); return G && G.SPEC ? G.SPEC[glb] || null : null; }

  // ------------------------------------------------------------------ car numbers (same rules as public.car_tune)
  function condK(c) { return c >= 40 ? 1 : c <= 0 ? 0 : c / 40; }
  /* parts: [{item_id, condition, uses}] fitted on the car. Returns multipliers and the tuned figures:
     power (x, capped at 1.60), kg_delta, grip (x), shift (shift-time x), nitrous (+x for nitrous_s s per shot). */
  function carNumbers(glb, parts) {
    var s = spec(glb) || {}, asp = s.asp || 'NA', pm = 1, kgd = 0, gr = 1, sh = 1, nit = 0, nits = 0, has = {};
    (parts || []).forEach(function (p) { var c = BY[p.item_id]; if (c && c.slot) has[c.slot] = true; });
    (parts || []).forEach(function (p) {
      var c = BY[p.item_id]; if (!c) return;
      var e = c.effects || {}, k = condK(p.condition == null ? 100 : +p.condition);
      if (e.power) pm *= 1 + e.power * k;
      if ((asp === 'T' || asp === 'S') && e.power_turbo) pm *= 1 + e.power_turbo * k;
      if (asp === 'NA' && e.power_na) pm *= 1 + e.power_na * k;
      if (e.power_extra && has.intake && has.exhaust) pm *= 1 + e.power_extra * k;
      if (e.kg) kgd += e.kg * k;
      if (e.grip) gr *= 1 + (e.grip - 1) * k;
      if (e.shift) sh *= 1 - (1 - e.shift) * k;
      if (e.nitrous && (p.uses == null || p.uses > 0)) { nit = e.nitrous * k; nits = e.nitrous_s || 6; }
    });
    pm = Math.min(1.6, pm);
    return {glb: glb, asp: asp, power: pm, kg_delta: kgd, grip: gr, shift: sh, nitrous: nit, nitrous_s: nits,
      stock_hp: s.hp || null, hp: s.hp ? Math.round(s.hp * pm) : null, stock_kg: s.kg || null, kg: s.kg ? Math.round(s.kg + kgd) : null};
  }
  /* quarter mile with the drag strip's own integrator (DRAG.run in src/js/sim/drag.js). Lighter car = more power per
     kg: the run takes power x m0 / m1 (exact while power-limited; traction scales with mass, so grip is unchanged).
     Nitrous is not in the run (DRAG.run has no timed boost): numbers.nitrous / nitrous_s are returned for the strip. */
  function dragRun(glb, parts) {
    var DRAG = drag(); if (!DRAG || !DRAG.run) return null;
    var s = spec(glb); if (!s) return null;
    var n = carNumbers(glb, parts), m0 = s.kg + 80, m1 = m0 + n.kg_delta;
    var o = {glb: glb, tune: 'stock', power: n.power * m0 / m1, grip: n.grip, shiftK: n.shift};
    try { var a = DRAG.run({glb: glb, tune: 'stock'}), b = DRAG.run(o); return {stock: {et: a.et, vt: a.vt}, tuned: {et: b.et, vt: b.vt}, opts: o, numbers: n}; } catch (e) { return null; }
  }

  // ------------------------------------------------------------------ state
  var D = {loaded: false, loading: false, err: '', needs: null, balance: 0, storage: {pocket: 10, trunk: 6}, items: [], cars: [], at: 0};
  function itemsAt(loc, car) { return D.items.filter(function (i) { return i.location === loc && (car == null ? !i.car_id : i.car_id === car); }); }
  function findItem(id) { for (var i = 0; i < D.items.length; i++) if (D.items[i].id === id) return D.items[i]; return null; }
  function carParts(car) {
    var out = [];
    Object.keys(car.parts || {}).forEach(function (slot) { var it = findItem(car.parts[slot]); if (it) out.push(it); });
    return out;
  }
  function hasToolbox() { return D.items.some(function (i) { return i.item_id === 'toolbox' && (i.location === 'garage' || i.location === 'trunk'); }); }
  function where() { var w = walk(); return w && w.active && w.active() && w.where ? w.where() : null; }
  function atHome() { return where() === 'home'; }
  function shopHere() { var p = where(); return SHOPS[p] ? p : null; }

  // ------------------------------------------------------------------ server
  function rpc(fn, args) {
    if (MOCK) return new Promise(function (res, rej) { setTimeout(function () { try { res(MK[fn](args || {})); } catch (e) { rej(e); } }, 120); });
    var o = online(), st = o && o.get();
    if (!st || !st.token) return Promise.reject(new Error('Sign in first.'));
    return fetch(SB_URL + '/rest/v1/rpc/' + fn, {method: 'POST', headers: {apikey: o.key, Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json'}, body: JSON.stringify(args || {})})
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
          if (!r.ok) throw new Error(j && (j.message || j.error) || ('Server error ' + r.status));
          return j;
        });
      });
  }
  function load() {
    var o = online(), st = o && o.get();
    if (!st || !(st.mock || st.user)) { D.loaded = false; return Promise.resolve(false); }
    if (!MOCK && !st.token) return Promise.resolve(false);
    D.loading = true;
    return rpc('my_items').then(function (j) {
      D.loading = false; D.loaded = true; D.err = '';
      D.needs = j.needs; D.at = Date.now(); D.balance = j.balance; D.storage = j.storage || D.storage;
      D.items = j.items || []; D.cars = j.cars || [];
      emit(); return true;
    }).catch(function (e) { D.loading = false; D.err = e.message || String(e); emit(); return false; });
  }
  var subs = [];
  function emit() {
    subs.forEach(function (f) { try { f(D); } catch (e) { /* ignore */ } });
    if (ov && !ov.hidden) draw();
    var o = online(); if (o && o.render) o.render();
  }
  function act(fn, args, okText) {
    if (busy) return Promise.resolve(null);
    busy = true; note('Working…', ''); draw();
    var placeErr = function (e) { return /^(Go inside|Go home|Bring the car)/.test(e && e.message || ''); };
    return rpc(fn, args).catch(function (e) {
      /* the server reads the saved place (save_position, rate-limited): save it now and try once more */
      var w = walk();
      if (!placeErr(e) || !w || !w.syncPlace || !w.active()) throw e;
      note('Checking where you are…', '');
      return w.syncPlace().then(function () { return rpc(fn, args); });
    }).then(function (res) {
      busy = false;
      if (res && res.balance != null) D.balance = res.balance;
      if (res && res.needs) { D.needs = res.needs; D.at = Date.now(); }
      note(typeof okText === 'function' ? okText(res) : okText, 'ok');
      var o = online(); if (o && o.refresh && !MOCK) o.refresh();
      return load().then(function () { return res; });
    }).catch(function (e) { busy = false; note(e.message || String(e), 'err'); draw(); return null; });
  }

  // ------------------------------------------------------------------ mock server (?mock=1): the same rules, locally
  var MK = (function () {
    var bal = function () { var o = online(); return o ? o.get().balance : 0; };
    var spend = function (n, ref) { var o = online(); if (bal() < n) throw new Error('Not enough TC: this costs ' + n + ' TC and you have ' + bal() + ' TC.'); if (o && o.mockSpend) o.mockSpend(n, ref); };
    var nid = 1, id = function () { return 'm' + (nid++); };
    var S = {needs: {food: 62, drink: 31, boost: 0, boost_until: null}, storage: {pocket: 10, fridge: 12, garage: 20, wardrobe: 30, trunk: 6, shelves: 0},
      items: [], cars: [{id: 'car1', glb: 'wrxsti', rim: 19, usage: {km: 412, runs: 37, oil_km_left: 640}, parts: {}}]};
    var add0 = function (item_id, qty, loc, car, cond, uses) {
      var r = {id: id(), item_id: item_id, qty: qty, uses: uses != null ? uses : (BY[item_id].uses || 1), location: loc, car_id: car || null, condition: cond == null ? 100 : cond};
      S.items.push(r); return r;
    };
    add0('sandwich', 1, 'pocket'); add0('water', 2, 'pocket');
    add0('cola', 3, 'fridge'); add0('pizza', 1, 'fridge', null, 100, 2); add0('ready_meal', 2, 'fridge'); add0('fruit', 4, 'fridge');
    add0('toolbox', 1, 'garage'); add0('intake_cai', 1, 'garage'); add0('tyres_sport', 1, 'garage').size = 19; add0('service_kit', 2, 'garage'); add0('engine_oil', 1, 'garage');
    add0('energy_drink', 2, 'trunk', 'car1');
    [['exhaust_catback', 88], ['ecu_stage1', 34], ['tyres_street', 61], ['battery_light', 95]].forEach(function (p) {
      var r = add0(p[0], 1, 'installed', 'car1', p[1]); S.cars[0].parts[BY[p[0]].slot] = r.id; if (BY[p[0]].slot === 'tyres') r.size = 19;
    });
    var json = function () {
      var n = S.needs, b = n.boost_until && n.boost_until > Date.now() ? n.boost : 0, lo = Math.min(n.food, n.drink);
      return {food: +n.food.toFixed(2), drink: +n.drink.toFixed(2), boost: b, energy: Math.min(100, lo + b), slow: lo < 25, can_work: lo >= 10};
    };
    var get = function (iid) { var r = S.items.filter(function (i) { return i.id === iid; })[0]; if (!r) throw new Error('Item not found.'); return r; };
    var car = function (cid) { var c = S.cars.filter(function (x) { return x.id === cid; })[0]; if (!c) throw new Error('That car is not yours.'); return c; };
    var locOk = function (kind, loc) {
      return loc === 'pocket' || loc === 'fridge' ? (kind === 'food' || kind === 'drink') : loc === 'garage' ? (kind === 'part' || kind === 'tool')
        : loc === 'trunk' ? kind !== 'furniture' : loc === 'wardrobe' ? (kind === 'clothing' || kind === 'collectible') : false;
    };
    var cap = function (loc, cid) { return loc === 'trunk' ? (cid ? 6 : 0) : loc === 'garage' ? S.storage.garage : S.storage[loc] || 0; };
    var used = function (loc, cid) { return S.items.filter(function (i) { return i.location === loc && (i.car_id || null) === (cid || null); }).length; };
    var add = function (item_id, qty, loc, cid) {
      var c = BY[item_id], left = qty;
      if (!locOk(c.kind, loc)) throw new Error(c.name + " can't go in your " + (LOCS[loc] || loc).toLowerCase() + '.');
      if (!cap(loc, cid)) throw new Error("You don't have a " + (LOCS[loc] || loc).toLowerCase() + ' yet.');
      S.items.forEach(function (r) {
        if (left > 0 && r.item_id === item_id && r.location === loc && (r.car_id || null) === (cid || null) && r.qty < (c.stack || 1) && r.uses === (c.uses || 1) && r.condition === 100) {
          var n = Math.min(left, (c.stack || 1) - r.qty); r.qty += n; left -= n;
        }
      });
      while (left > 0) {
        if (used(loc, cid) >= cap(loc, cid)) throw new Error('No room in your ' + (LOCS[loc] || loc).toLowerCase() + ' (' + cap(loc, cid) + ' slots).');
        var n2 = Math.min(left, c.stack || 1); add0(item_id, n2, loc, cid); left -= n2;
      }
    };
    var takeOne = function (r) {
      if (r.uses > 1) r.uses--; else if (r.qty > 1) { r.qty--; r.uses = BY[r.item_id].uses || 1; } else S.items.splice(S.items.indexOf(r), 1);
    };
    var tune = function (cid) { var c = car(cid); return carNumbers(c.glb, Object.keys(c.parts).map(function (s) { return get(c.parts[s]); })); };
    var home = function () { if (!S.storage.garage) throw new Error('You need a home with a garage to fit parts yourself.'); if (!S.items.some(function (i) { return i.item_id === 'toolbox' && (i.location === 'garage' || i.location === 'trunk'); })) throw new Error('You need a basic toolbox (Auto Parts store) in your garage or trunk.'); };
    /* demo: follow econ.js's demo player (econ.js, same page): its home sizes the storage, its cars are the cars here
       (the demo's pre-fitted parts move to its first car) */
    var syncEcon = function () {
      var ec = window.MTPEcon && window.MTPEcon.state && window.MTPEcon.state();
      if (!ec || !ec.ready) return;
      var h = ec.home && (ec.houses || []).filter(function (x) { return x.code === ec.home.house_code; })[0];
      if (h) {
        S.storage.fridge = h.fridge || 0; S.storage.wardrobe = h.wardrobe || 0;
        S.storage.garage = (h.shelves || 0) ? h.shelves + S.storage.shelves * 10 : 0;
      }
      var mine = (ec.mine || []).map(function (c) { return {id: 'e' + c.id, glb: c.glb}; });
      if (!mine.length) return;
      if (S.cars.length === 1 && S.cars[0].id === 'car1') {
        var c0 = S.cars[0], m0 = mine[0];
        S.items.forEach(function (i) { if (i.car_id === 'car1') i.car_id = m0.id; if (i.size && i.location === 'installed') i.size = RIMS.cars[m0.glb] || 17; });
        S.items.forEach(function (i) { if (i.size && i.location !== 'installed') i.size = RIMS.cars[m0.glb] || 17; });
        c0.id = m0.id; c0.glb = m0.glb; c0.rim = RIMS.cars[m0.glb] || 17;
      }
      var have = {}; S.cars.forEach(function (c) { have[c.id] = c; });
      S.cars = mine.map(function (m) { return have[m.id] || {id: m.id, glb: m.glb, rim: RIMS.cars[m.glb] || 17, usage: {km: 0, runs: 0, oil_km_left: 0}, parts: {}}; });
    };
    return {
      my_items: function () { syncEcon(); return {needs: json(), balance: bal(), storage: JSON.parse(JSON.stringify(S.storage)), items: JSON.parse(JSON.stringify(S.items)), cars: JSON.parse(JSON.stringify(S.cars))}; },
      tick_needs: function (a) { var s = Math.min(75, a._s || 0); S.needs.food = Math.max(0, S.needs.food - s / 360); S.needs.drink = Math.max(0, S.needs.drink - s / 240); return json(); },
      buy_item: function (a) {
        var c = BY[a.p_item], q = a.p_qty || 1;
        if (!c || c.on_sale === false) throw new Error('That item is not for sale.');
        if (q < 1 || q > 10) throw new Error('Buy 1 to 10 at a time.');
        if (a.p_dest === 'trunk') car(a.p_car);
        var snap = JSON.stringify(S.items), price = c.price;
        try {
          if (c.slot === 'tyres') {
            if (!a.p_for_car) throw new Error('Pick the car the tyres are for (sets come in its rim size).');
            var fc = car(a.p_for_car), rim = rimOf(fc); price = tyreSet(c, rim);
            for (var k = 0; k < q; k++) {
              if (used(a.p_dest, a.p_car) >= cap(a.p_dest, a.p_car)) throw new Error('No room in your ' + (LOCS[a.p_dest] || a.p_dest).toLowerCase() + '.');
              add0(c.id, 1, a.p_dest, a.p_car).size = rim;
            }
            spend(price * q, 'item:' + c.id + 'x' + q);
            return {item: c.id, qty: q, paid: price * q, balance: bal(), rim: rim};
          }
          if (c.effects && c.effects.grant) Object.keys(c.effects.grant).forEach(function (k) { add(k, c.effects.grant[k] * q, a.p_dest, a.p_car); });
          else add(a.p_item, q, a.p_dest, a.p_car);
          spend(c.price * q, 'item:' + c.id + 'x' + q);
        } catch (e) { S.items = JSON.parse(snap); throw e; }
        return {item: c.id, qty: q, paid: c.price * q, balance: bal()};
      },
      move_item: function (a) {
        var r = get(a.p_item), c = BY[r.item_id], n = a.p_qty || r.qty;
        if (r.location === 'installed') throw new Error('That item is fitted: take it off first.');
        if (!locOk(c.kind, a.p_to)) throw new Error(c.name + " can't go in your " + (LOCS[a.p_to] || a.p_to).toLowerCase() + '.');
        if (r.location === a.p_to && (r.car_id || null) === (a.p_car || null)) throw new Error('It is already there.');
        if (n === r.qty && ((c.stack || 1) === 1 || r.uses !== (c.uses || 1) || r.condition < 100)) {
          if (!cap(a.p_to, a.p_car)) throw new Error("You don't have a " + (LOCS[a.p_to] || a.p_to).toLowerCase() + ' yet.');
          if (used(a.p_to, a.p_car) >= cap(a.p_to, a.p_car)) throw new Error('No room in your ' + (LOCS[a.p_to] || a.p_to).toLowerCase() + '.');
          r.location = a.p_to; r.car_id = a.p_car || null;
        } else {
          var snap = JSON.stringify(S.items);
          try { if (n === r.qty) S.items.splice(S.items.indexOf(r), 1); else r.qty -= n; add(r.item_id, n, a.p_to, a.p_car); } catch (e) { S.items = JSON.parse(snap); throw e; }
        }
        return {moved: n, to: a.p_to};
      },
      consume_item: function (a) {
        var r = get(a.p_item), c = BY[r.item_id], e = c.effects || {};
        if (c.kind === 'food' || c.kind === 'drink') {
          if (e.home && r.location !== 'fridge') throw new Error('A ready meal needs a microwave: have it at home, from your fridge.');
          S.needs.food = Math.min(100, S.needs.food + (e.food || 0)); S.needs.drink = Math.min(100, S.needs.drink + (e.drink || 0));
          if (e.energy) { var b0 = S.needs.boost_until > Date.now() ? S.needs.boost : 0; S.needs.boost = Math.min(50, b0 + e.energy); S.needs.boost_until = Date.now() + 18e5; }
        } else if (e.garage_slots) {
          if (S.storage.shelves >= 4) throw new Error('Your garage has room for 4 extra shelves at most.');
          S.storage.shelves++; S.storage.garage += e.garage_slots;
        } else throw new Error("You can't use " + c.name + ' like that.');
        takeOne(r); return {needs: json(), item: r.item_id};
      },
      fit_part_diy: function (a) {
        var cr = car(a.p_car); home();
        var r = get(a.p_item), c = BY[r.item_id];
        if (c.kind !== 'part') throw new Error(c.name + ' is not a car part.');
        if (c.fit !== 'diy') throw new Error(c.name + ' has to be fitted by a mechanic at the Repair Shop.');
        if (c.slot === 'tyres' && r.size !== rimOf(cr)) throw new Error('These tyres are R' + (r.size || '?') + ' and this car needs R' + rimOf(cr) + '.');
        var old = cr.parts[c.slot];
        if (old) { var o = get(old); o.location = r.location; o.car_id = r.location === 'trunk' ? cr.id : null; }
        r.location = 'installed'; r.car_id = cr.id; cr.parts[c.slot] = r.id; return tune(cr.id);
      },
      remove_part: function (a) {
        var cr = car(a.p_car); home();
        var pid = cr.parts[a.p_slot]; if (!pid) throw new Error('That slot has the stock part.');
        var r = get(pid), nd = used('garage') < cap('garage') ? 'garage' : used('trunk', cr.id) < 6 ? 'trunk' : null;
        if (!nd) throw new Error('No room on your garage shelves or in the trunk.');
        delete cr.parts[a.p_slot]; r.location = nd; r.car_id = nd === 'trunk' ? cr.id : null; return tune(cr.id);
      },
      use_on_car: function (a) {
        var cr = car(a.p_car), r = get(a.p_item), c = BY[r.item_id], e = c.effects || {};
        if (e.oil_km) cr.usage.oil_km_left = e.oil_km;
        else if (e.service) {
          var pid = cr.parts[a.p_slot]; if (!pid) throw new Error('That slot has the stock part.');
          var p = get(pid), pc = BY[p.item_id];
          if (pc.fit !== 'diy' || pc.slot === 'tyres') throw new Error(pc.name + " can't be serviced at home.");
          if (p.condition >= 100) throw new Error(pc.name + ' is already at 100%.');
          p.condition = Math.min(100, p.condition + e.service);
        } else throw new Error("You can't use " + c.name + ' on a car.');
        takeOne(r); return tune(cr.id);
      },
      repair_part_npc: function (a) {
        var cr = car(a.p_car), pid = cr.parts[a.p_slot]; if (!pid) throw new Error('That slot has the stock part.');
        var p = get(pid), c = BY[p.item_id];
        if (c.slot === 'tyres') throw new Error("Tyres can't be repaired, only replaced.");
        if (p.condition >= 100) throw new Error(c.name + ' is already at 100%.');
        var cost = repairCost(c); spend(cost, 'repair:' + c.id); p.condition = 100;
        return {paid: cost, balance: bal(), tune: tune(cr.id)};
      },
      record_drive: function (a) {
        var cr = car(a.p_car), km = Math.max(0, Math.min(50, +a.p_km || 0)), runs = Math.max(0, Math.min(10, a.p_runs | 0)), oil = cr.usage.oil_km_left || 0;
        Object.keys(cr.parts).forEach(function (s) {
          var p = get(cr.parts[s]), c = BY[p.item_id], ek = ENGINE[s] ? km - .5 * Math.min(km, oil) : km, er = ENGINE[s] && oil > 0 ? runs * .5 : runs;
          p.condition = Math.max(0, +(p.condition - (ek / 150 + er * .5) * (c.wear || 1)).toFixed(2));
        });
        cr.usage.km += km; cr.usage.runs += runs; cr.usage.oil_km_left = Math.max(0, oil - km);
        return {km: km, runs: runs, shots: 0};
      },
      _state: S
    };
  })();
  /* tyres: a set is made for one rim size; price = 4 x one tyre of that size x the tyre's multiplier */
  function rimOf(car) { return car && car.rim ? +car.rim : (car && RIMS.cars[car.glb]) || 17; }
  function tyreSet(c, rim) { return Math.round(4 * (RIMS.price[String(rim)] || RIMS.price['17'] || 48) * ((c.effects && c.effects.tyre_mult) || 1)); }
  function repairCost(c) { return Math.ceil(c.price * .3 + Math.max(c.labour_h || 0, .25) * 90); }

  // ------------------------------------------------------------------ text
  function effText(c) {
    var e = c.effects || {}, t = [];
    if (e.grant) Object.keys(e.grant).forEach(function (k) { t.push(e.grant[k] + ' × ' + (BY[k] ? BY[k].name.split(' 0.5')[0].toLowerCase() : k)); });
    if (e.food) t.push('+' + e.food + ' Food');
    if (e.drink) t.push('+' + e.drink + ' Drink');
    if (e.energy) t.push('+' + e.energy + ' Energy now');
    if (c.uses > 1 && c.kind === 'food') t.push(c.uses + ' portions');
    if (e.home) t.push('needs a microwave: eat it at home');
    if (e.power) t.push('+' + Math.round(e.power * 100) + '% power');
    if (e.power_turbo) t.push('+' + Math.round(e.power_turbo * 100) + '% power on turbo cars, +' + Math.round(e.power_na * 100) + '% NA');
    if (e.power_extra) t.push('+' + Math.round(e.power_extra * 100) + '% more (needs intake + exhaust)');
    if (e.kg) t.push(e.kg + ' kg / ' + Math.round(e.kg * 2.20462) + ' lb');
    if (e.grip) t.push(e.grip === 1 ? 'grip 1.00 (fresh street rubber)' : 'grip ×' + e.grip.toFixed(2) + (e.corner && e.corner < 1 ? ' at launch, worse cornering' : ''));
    if (e.shift) t.push('shifts ' + Math.round((1 - e.shift) * 100) + '% faster');
    if (e.stop) t.push('stops ' + Math.round((1 - e.stop) * 100) + '% shorter');
    if (e.nitrous) t.push('+' + Math.round(e.nitrous * 100) + '% power for ' + e.nitrous_s + ' s per shot');
    if (e.toolbox) t.push('needed to fit parts yourself');
    if (e.garage_slots) t.push('+' + e.garage_slots + ' garage slots');
    if (e.oil_km) t.push('halves engine-part wear for 1,000 km / 620 mi');
    if (e.service) t.push('+' + e.service + '% condition on a bolt-on part');
    if (e.refill) t.push('+1 nitrous shot');
    if (c.wear && c.wear > 1) t.push('wears ' + c.wear + '× faster');
    if (c.fits === 'turbo') t.push('turbo cars only');
    if (c.fits === 'na') t.push('NA cars only');
    return t.join(' · ');
  }
  var ICONS = {
    drink: '<path d="M9 2h6v3l1.5 2.5V21a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1V7.5L9 5z" fill="currentColor" opacity=".9"/><rect x="8.5" y="11" width="7" height="5" rx="1" fill="#0d2650" opacity=".45"/>',
    food: '<path d="M3 13c0-4 4-7 9-7s9 3 9 7z" fill="currentColor"/><rect x="3" y="14" width="18" height="3" rx="1.2" fill="currentColor" opacity=".7"/><rect x="4" y="18" width="16" height="2.5" rx="1.2" fill="currentColor"/>',
    part: '<path d="M12 2.5l2 2.6 3.2-.6.8 3.2 3 1.4-1.3 3 1.3 3-3 1.4-.8 3.2-3.2-.6-2 2.6-2-2.6-3.2.6-.8-3.2-3-1.4 1.3-3-1.3-3 3-1.4.8-3.2 3.2.6z" fill="currentColor"/><circle cx="12" cy="12" r="3.5" fill="#0d2650"/>',
    tyres: '<circle cx="12" cy="12" r="9.5" fill="currentColor"/><circle cx="12" cy="12" r="5" fill="#0d2650"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
    tool: '<path d="M14.7 3.3a5 5 0 0 0-6.3 6.3L3 15a2.1 2.1 0 0 0 3 3l5.4-5.4a5 5 0 0 0 6.3-6.3l-3 3-2.6-.4-.4-2.6z" fill="currentColor"/>'
  };
  function icon(c) {
    var k = c.slot === 'tyres' ? 'tyres' : c.kind === 'part' ? 'part' : c.kind === 'drink' ? 'drink' : c.kind === 'food' ? 'food' : 'tool';
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '26'); s.setAttribute('height', '26'); s.setAttribute('aria-hidden', 'true');
    s.setAttribute('class', 'iv-ic iv-ic-' + k); s.innerHTML = ICONS[k]; return s;
  }
  function condBar(c) {
    var w = el('div', 'iv-cond' + (c < 40 ? ' low' : c < 70 ? ' mid' : '')), b = el('i');
    b.style.width = Math.max(0, Math.min(100, c)) + '%'; w.append(b, el('span', null, Math.round(c) + '%'));
    w.setAttribute('role', 'img'); w.setAttribute('aria-label', 'Condition ' + Math.round(c) + ' percent'); return w;
  }

  // ------------------------------------------------------------------ inventory overlay
  var ov, dlg, tabsEl, bodyEl, msgEl, balEl, needsEl, tab = 'pocket', busy = false, held = false;
  function note(t, kind) { if (!msgEl) return; msgEl.hidden = !t; msgEl.textContent = t || ''; msgEl.className = 'iv-msg' + (kind ? ' ' + kind : ''); }
  function build() {
    var css = el('style'); css.id = 'iv-css'; css.textContent = CSS; document.head.appendChild(css);
    ov = el('div', 'iv-ov'); ov.hidden = true;
    dlg = el('div', 'iv-dlg'); dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-labelledby', 'ivTitle');
    var head = el('div', 'iv-head'), h = el('h2', null, 'Inventory'); h.id = 'ivTitle';
    balEl = el('b', 'iv-bal', '');
    var x = btn('iv-x', '', close); x.setAttribute('aria-label', 'Close');
    x.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    head.append(h, balEl, x);
    needsEl = el('div', 'iv-needs');
    tabsEl = el('div', 'iv-tabs'); tabsEl.setAttribute('role', 'tablist');
    msgEl = el('p', 'iv-msg'); msgEl.hidden = true; msgEl.setAttribute('aria-live', 'polite');
    bodyEl = el('div', 'iv-body');
    dlg.append(head, needsEl, tabsEl, msgEl, bodyEl); ov.append(dlg);
    ov.addEventListener('pointerdown', function (e) { e.stopPropagation(); if (e.target === ov) close(); });
    ov.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } e.stopPropagation(); });
    ov.addEventListener('keyup', function (e) { e.stopPropagation(); });
    document.body.appendChild(ov);
    window.addEventListener('keydown', function (e) {
      var w = walk(); if (!w || !w.active() || (w.paused && w.paused())) return;
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.code === 'KeyI') { e.preventDefault(); open(); }
      else if (e.code === 'KeyF' && placeTab()) { e.preventDefault(); open(placeTab()); }
    });
  }
  function placeTab() { var p = where(); return SHOPS[p] ? 'shop' : p === 'home' ? 'fridge' : p === 'oficina' ? 'repair' : null; }
  function open(t) {
    if (!ov) return;
    var o = online(), st = o && o.get();
    if (!st || !(st.mock || st.user)) { if (o) o.openPanel(); return; }
    tab = t || tab || 'pocket';
    var w = walk(); if (w && w.active() && w.hold) { w.hold(true); held = true; }
    ov.hidden = false; note(''); draw();
    if (!D.loaded || Date.now() - D.at > 20000) load();
    setTimeout(function () { var f = dlg.querySelector('.iv-tab[aria-selected="true"]') || dlg.querySelector('button'); if (f) f.focus({preventScroll: true}); }, 0);
  }
  function close() {
    if (!ov || ov.hidden) return;
    ov.hidden = true;
    var w = walk(); if (held && w && w.hold) w.hold(false); held = false;
  }

  function tabsFor() {
    var t = [['pocket', 'Pocket']], p = where();
    D.cars.forEach(function (c, i) { t.push(['trunk:' + c.id, D.cars.length > 1 ? 'Trunk ' + (i + 1) : 'Trunk']); });
    if (D.storage.fridge > 0) t.push(['fridge', 'Fridge']);
    if (D.storage.garage > 0) t.push(['garage', 'Garage']);
    if (SHOPS[p]) t.unshift(['shop', SHOPS[p]]);
    if (p === 'oficina') t.unshift(['repair', 'Repair Shop']);
    return t;
  }
  function draw() {
    if (!ov || ov.hidden) return;
    var o = online(), st = o && o.get();
    balEl.textContent = tc(MOCK && st ? st.balance : D.balance);
    drawNeeds(needsEl, true);
    var tabs = tabsFor(), keys = tabs.map(function (x) { return x[0]; });
    if (keys.indexOf(tab) < 0) tab = keys[0];
    tabsEl.textContent = '';
    tabs.forEach(function (x) {
      var b = btn('iv-tab', x[1], function () { tab = x[0]; note(''); draw(); });
      b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(tab === x[0])); tabsEl.append(b);
    });
    bodyEl.textContent = '';
    if (!D.loaded) { bodyEl.append(el('p', 'iv-empty', D.err ? 'Could not load your items. ' + D.err : 'Loading your items…')); return; }
    if (tab === 'shop') drawShop(shopHere());
    else if (tab === 'repair') drawRepair();
    else if (tab === 'garage') { drawPlace('garage', null); drawCars(); }
    else if (tab.indexOf('trunk:') === 0) drawPlace('trunk', tab.slice(6));
    else drawPlace(tab, null);
  }
  /* Food / Drink / Energy bars (also used by needs.js in the walking HUD and the account panel) */
  function drawNeeds(box, wide) {
    box.textContent = '';
    var n = window.MTPNeeds ? MTPNeeds.view() : D.needs;
    if (!n) return;
    [['food', 'Food'], ['drink', 'Drink'], ['energy', 'Energy']].forEach(function (k) {
      var v = Math.max(0, Math.min(100, +n[k[0]] || 0)), row = el('div', 'iv-need iv-need-' + k[0] + (v < 10 ? ' crit' : v < 25 ? ' low' : ''));
      var bar = el('span', 'iv-nbar'), fill = el('i'); fill.style.width = v + '%'; bar.append(fill);
      row.append(el('span', 'iv-nlab', k[1]), bar, el('b', null, String(Math.round(v))));
      row.setAttribute('role', 'meter'); row.setAttribute('aria-label', k[1]); row.setAttribute('aria-valuemin', '0'); row.setAttribute('aria-valuemax', '100'); row.setAttribute('aria-valuenow', String(Math.round(v)));
      box.append(row);
    });
    if (wide) {
      var lo = Math.min(+n.food || 0, +n.drink || 0);
      if (lo < 10) box.append(el('p', 'iv-nwarn crit', 'Below 10: you can\'t start a shift until you eat or drink.'));
      else if (lo < 25) box.append(el('p', 'iv-nwarn', 'Below 25: you walk 20% slower. Eat or drink something.'));
    }
  }
  function placeNote(loc) {
    if ((loc === 'fridge' || loc === 'garage') && !atHome()) return 'You are away from home: you can look, but go home to use your ' + (loc === 'fridge' ? 'fridge' : 'garage') + '.';
    return '';
  }
  function moveTargets(it, c) {
    var t = [], home = atHome();
    var ok = function (loc) { return loc === 'pocket' || loc === 'fridge' ? (c.kind === 'food' || c.kind === 'drink') : loc === 'garage' ? (c.kind === 'part' || c.kind === 'tool') : loc === 'trunk' ? c.kind !== 'furniture' : false; };
    if (ok('pocket') && it.location !== 'pocket') t.push(['pocket', null, 'Pocket']);
    D.cars.forEach(function (car, i) { if (ok('trunk') && !(it.location === 'trunk' && it.car_id === car.id)) t.push(['trunk', car.id, D.cars.length > 1 ? 'Trunk ' + (i + 1) : 'Trunk']); });
    if (home && D.storage.fridge > 0 && ok('fridge') && it.location !== 'fridge') t.push(['fridge', null, 'Fridge']);
    if (home && D.storage.garage > 0 && ok('garage') && it.location !== 'garage') t.push(['garage', null, 'Garage']);
    return t;
  }
  function drawPlace(loc, car) {
    var list = itemsAt(loc, car), cap = loc === 'trunk' ? 6 : D.storage[loc] || 0, home = atHome();
    var sec = el('div', 'iv-sec');
    var hd = el('div', 'iv-sechd');
    var carObj = car ? D.cars.filter(function (c) { return c.id === car; })[0] : null;
    hd.append(el('h3', null, loc === 'trunk' ? 'Trunk · ' + carName(carObj ? carObj.glb : '') : LOCS[loc]), el('small', null, list.length + ' of ' + cap + ' slots'));
    sec.append(hd);
    var pn = placeNote(loc); if (pn) sec.append(el('p', 'iv-hint', pn));
    if (loc === 'pocket' && !list.length) sec.append(el('p', 'iv-hint', 'Your pocket is empty. Buy food and drink at the Supermarket or the gas station shop.'));
    var grid = el('div', 'iv-grid');
    var away = (loc === 'fridge' || loc === 'garage') && !home;
    list.forEach(function (it) {
      var c = BY[it.item_id] || {name: it.item_id, kind: 'tool'}, cell = el('div', 'iv-cell');
      var top = el('div', 'iv-ctop'); top.append(icon(c));
      var tx = el('div', 'iv-ctx'); tx.append(el('b', null, c.name));
      var sub = (it.size ? 'R' + it.size + ' · ' : '') + (it.qty > 1 ? '× ' + it.qty : '') + (c.uses > 1 && c.kind === 'food' ? (it.qty > 1 ? ' · ' : '') + it.uses + ' of ' + c.uses + ' portions left' : '');
      if (sub) tx.append(el('small', null, sub));
      tx.append(el('small', 'iv-eff', effText(c)));
      top.append(tx); cell.append(top);
      if (c.kind === 'part') cell.append(condBar(+it.condition));
      var acts = el('div', 'iv-acts');
      if ((c.kind === 'food' || c.kind === 'drink') && !away) {
        var cant = c.effects && c.effects.home && loc !== 'fridge';
        acts.append(btn('iv-b iv-go', c.kind === 'food' ? 'Eat' : 'Drink', function () { act('consume_item', {p_item: it.id}, (c.kind === 'food' ? 'You ate: ' : 'You drank: ') + c.name + '.'); }, busy || cant));
      }
      if (c.effects && c.effects.garage_slots && loc === 'garage' && home) acts.append(btn('iv-b iv-go', 'Put up', function () { act('consume_item', {p_item: it.id}, 'Shelf up: +10 garage slots.'); }, busy));
      if (c.kind === 'part' && c.fit === 'diy' && home && (loc === 'garage' || loc === 'trunk')) {
        D.cars.forEach(function (cr, i) {
          if (loc === 'trunk' && it.car_id !== cr.id) return;
          if (c.slot === 'tyres' && it.size !== rimOf(cr)) return;
          acts.append(btn('iv-b iv-go', D.cars.length > 1 ? 'Fit to car ' + (i + 1) : 'Fit to car', function () { fit(it, cr); }, busy));
        });
      }
      var mt = away ? [] : moveTargets(it, c);
      if (mt.length) {
        var sel = el('select', 'iv-sel'); sel.setAttribute('aria-label', 'Move ' + c.name + ' to');
        sel.append(new Option('Move to…', ''));
        mt.forEach(function (m, i) { sel.append(new Option(m[2], String(i))); });
        sel.disabled = busy;
        sel.addEventListener('change', function () {
          var m = mt[+sel.value]; if (!m) return;
          act('move_item', {p_item: it.id, p_to: m[0], p_car: m[1], p_qty: null}, c.name + ' moved to your ' + m[2].toLowerCase() + '.');
        });
        acts.append(sel);
      }
      if (acts.childNodes.length) cell.append(acts);
      grid.append(cell);
    });
    for (var k = list.length; k < cap; k++) grid.append(el('div', 'iv-cell iv-free', 'Empty'));
    sec.append(grid); bodyEl.append(sec);
  }
  function fit(it, cr) {
    if (!hasToolbox()) { note('You need a basic toolbox (Auto Parts store, 25 TC) in your garage or trunk.', 'err'); return; }
    var c = BY[it.item_id];
    act('fit_part_diy', {p_item: it.id, p_car: cr.id}, c.name + ' fitted to your ' + carName(cr.glb) + '.');
  }

  // ------------------------------------------------------------------ garage: cars and their slots
  function fmtEt(t) { return t >= 99 ? '–' : t.toFixed(2) + ' s'; }
  function drawCars() {
    var home = atHome(), sec = el('div', 'iv-sec');
    var hd = el('div', 'iv-sechd'); hd.append(el('h3', null, 'Your cars'));
    if (!hasToolbox()) hd.append(el('small', 'iv-warn', 'No toolbox: buy one at the Auto Parts store'));
    sec.append(hd);
    if (!D.cars.length) { sec.append(el('p', 'iv-hint', 'No car yet. Cars are sold at the dealership; parts you buy wait on the garage shelves.')); bodyEl.append(sec); return; }
    D.cars.forEach(function (cr) {
      var parts = carParts(cr), card = el('div', 'iv-car');
      var n = carNumbers(cr.glb, parts), dr = dragRun(cr.glb, parts);
      var h = el('div', 'iv-carhd'); h.append(el('h4', null, carName(cr.glb)));
      if (cr.usage) h.append(el('small', null, Math.round(cr.usage.km).toLocaleString('en-US') + ' km / ' + Math.round(cr.usage.km * .621371).toLocaleString('en-US') + ' mi · ' + (cr.usage.runs || 0) + ' drag runs'));
      card.append(h);
      var stats = el('dl', 'iv-stats');
      var stat = function (k, a, b) { var d = el('div'); d.append(el('dt', null, k), el('dd', null, a)); if (b) d.lastChild.append(el('small', null, b)); stats.append(d); };
      if (n.stock_hp) stat('Power', n.hp + ' hp', n.hp !== n.stock_hp ? 'stock ' + n.stock_hp + ' hp (+' + Math.round((n.power - 1) * 100) + '%)' : 'stock');
      if (n.stock_kg) stat('Weight', kgTxt(n.kg), n.kg_delta ? (n.kg_delta > 0 ? '+' : '') + Math.round(n.kg_delta) + ' kg' : 'stock');
      stat('Grip', '×' + n.grip.toFixed(2), n.shift !== 1 ? 'shifts ×' + n.shift.toFixed(2) : '');
      if (dr) stat('1/4 mile', fmtEt(dr.tuned.et), 'stock ' + fmtEt(dr.stock.et));
      card.append(stats);
      if (n.power >= 1.6) card.append(el('p', 'iv-hint', 'Power gains are capped at +60% over stock.'));
      var ul = el('ul', 'iv-slots');
      var kits = D.items.filter(function (i) { return i.item_id === 'service_kit' && (i.location === 'garage' || (i.location === 'trunk' && i.car_id === cr.id)); });
      SLOTS.forEach(function (slot) {
        var pid = cr.parts && cr.parts[slot], it = pid ? findItem(pid) : null, c = it ? BY[it.item_id] : null;
        var li = el('li', 'iv-slot' + (it && +it.condition < 40 ? ' warn' : ''));
        var nm = el('div', 'iv-slotn'); nm.append(el('span', 'iv-slotk', SLOT_NAMES[slot] || slot), el('b', null, c ? c.name : 'Stock'));
        if (it && +it.condition < 40) nm.append(el('small', 'iv-warn', +it.condition <= 0 ? 'Worn out: no effect until repaired or replaced' : 'Worn: the gain is shrinking'));
        li.append(nm);
        if (it) {
          li.append(condBar(+it.condition));
          var a = el('div', 'iv-acts');
          if (home && c.fit === 'diy') a.append(btn('iv-b', 'Remove', function () { act('remove_part', {p_car: cr.id, p_slot: slot}, c.name + ' taken off and put on the shelves.'); }, busy));
          if (home && c.fit === 'diy' && slot !== 'tyres' && kits.length && +it.condition < 100) a.append(btn('iv-b', 'Service +50%', function () { act('use_on_car', {p_item: kits[0].id, p_car: cr.id, p_slot: slot}, c.name + ' serviced.'); }, busy));
          if (a.childNodes.length) li.append(a);
        } else li.append(el('span', 'iv-stock', 'never wears'));
        ul.append(li);
      });
      card.append(ul);
      var oil = D.items.filter(function (i) { return i.item_id === 'engine_oil' && (i.location === 'garage' || (i.location === 'trunk' && i.car_id === cr.id)); })[0];
      var ol = el('div', 'iv-oil'), left = cr.usage ? +cr.usage.oil_km_left || 0 : 0;
      ol.append(el('span', null, left > 0 ? 'Fresh oil: ' + Math.round(left) + ' km / ' + Math.round(left * .621371) + ' mi left at half engine wear' : 'No fresh oil: engine parts wear at the normal rate'));
      if (home && oil) ol.append(btn('iv-b', 'Change oil', function () { act('use_on_car', {p_item: oil.id, p_car: cr.id, p_slot: null}, 'Oil changed: engine parts wear at half rate for 1,000 km / 620 mi.'); }, busy));
      card.append(ol);
      sec.append(card);
    });
    bodyEl.append(sec);
  }

  // ------------------------------------------------------------------ Repair Shop (NPC mechanic)
  function drawRepair() {
    var sec = el('div', 'iv-sec');
    sec.append(el('h3', null, 'Repair Shop · parts'), el('p', 'iv-hint', 'The mechanic brings a fitted part back to 100% for 30% of its price plus labour at 90 TC/h. Tyres can\'t be repaired, only replaced.'));
    var any = false;
    D.cars.forEach(function (cr) {
      carParts(cr).forEach(function (it) {
        var c = BY[it.item_id]; if (!c || +it.condition >= 100) return;
        any = true;
        var row = el('div', 'iv-row');
        var tx = el('div', 'iv-ctx'); tx.append(el('b', null, c.name), el('small', null, carName(cr.glb) + ' · ' + SLOT_NAMES[c.slot]));
        row.append(icon(c), tx, condBar(+it.condition));
        if (c.slot === 'tyres') row.append(el('span', 'iv-stock', 'replace only'));
        else row.append(btn('iv-b iv-go', 'Repair · ' + tc(repairCost(c)), function () { act('repair_part_npc', {p_car: cr.id, p_slot: c.slot}, function (r) { return c.name + ' repaired to 100% (' + tc(r && r.paid) + ').'; }); }, busy));
        sec.append(row);
      });
    });
    if (!any) sec.append(el('p', 'iv-empty', D.cars.length ? 'All your fitted parts are at 100%.' : 'No car to repair yet.'));
    bodyEl.append(sec);
  }

  // ------------------------------------------------------------------ shops
  var buyQty = {}, buyFor = {};
  function destsFor(c) {
    var d = [], food = c.kind === 'food' || c.kind === 'drink';
    if (food) d.push(['pocket', null, 'Pocket']);
    D.cars.forEach(function (cr, i) { d.push(['trunk', cr.id, D.cars.length > 1 ? 'Trunk ' + (i + 1) : 'Trunk']); });
    if (food && D.storage.fridge > 0) d.push(['fridge', null, 'Fridge (take home)']);
    if (!food && D.storage.garage > 0) d.push(['garage', null, 'Garage (take home)']);
    return d;
  }
  function drawShop(shop) {
    var sec = el('div', 'iv-sec');
    var list = CAT.items.filter(function (c) { return (c.shop || []).indexOf(shop) >= 0; });
    sec.append(el('h3', null, SHOPS[shop] || 'Shop'));
    if (shop === 'pecas') sec.append(el('p', 'iv-hint', 'Bolt-on parts: fit them yourself in your home garage with a toolbox. Advanced parts are fitted by a mechanic: coming right after launch.'));
    else sec.append(el('p', 'iv-hint', 'Pocket: 4 slots, up to 10 of a kind per slot. Eat and drink from your pocket or trunk anywhere.'));
    var groups = shop === 'pecas' ? [['Bolt-on parts (DIY)', function (c) { return c.kind === 'part' && c.fit === 'diy'; }], ['Tools and garage', function (c) { return c.kind === 'tool'; }], ['Advanced parts (mechanic)', function (c) { return c.kind === 'part' && c.fit === 'mechanic'; }]]
      : [['Drinks', function (c) { return c.kind === 'drink'; }], ['Food', function (c) { return c.kind === 'food'; }], ['Car care', function (c) { return c.kind === 'tool'; }]];
    groups.forEach(function (g) {
      var items = list.filter(g[1]); if (!items.length) return;
      sec.append(el('h4', 'iv-grp', g[0]));
      items.forEach(function (c) {
        var row = el('div', 'iv-row iv-shoprow' + (c.on_sale === false ? ' off' : ''));
        var tx = el('div', 'iv-ctx'); tx.append(el('b', null, c.name), el('small', 'iv-eff', effText(c)));
        var tyre = c.slot === 'tyres', fi = Math.min(buyFor[c.id] || 0, Math.max(0, D.cars.length - 1)), forCar = tyre ? D.cars[fi] : null;
        var unit = tyre && forCar ? tyreSet(c, rimOf(forCar)) : c.price;
        var price = el('span', 'iv-price', (tyre && !forCar ? 'from ' : '') + tc(unit));
        if (tyre) row.classList.add('iv-wide');
        row.append(icon(c), tx, price);
        if (c.on_sale === false) { row.append(el('span', 'iv-stock', 'Mechanic fit · ' + c.labour_h + ' h · after launch')); sec.append(row); return; }
        var ctl = el('div', 'iv-buy'), q = buyQty[c.id] || 1, dests = destsFor(c);
        var qn = el('span', 'iv-qty', String(q));
        var minus = btn('iv-b iv-sq', '−', function () { buyQty[c.id] = Math.max(1, q - 1); draw(); }, q <= 1 || busy); minus.setAttribute('aria-label', 'One less');
        var plus = btn('iv-b iv-sq', '+', function () { buyQty[c.id] = Math.min(10, q + 1); draw(); }, q >= 10 || busy); plus.setAttribute('aria-label', 'One more');
        var sel = el('select', 'iv-sel'); sel.setAttribute('aria-label', 'Where it goes');
        dests.forEach(function (d, i) { sel.append(new Option(d[2], String(i))); });
        var fsel = null;
        if (tyre) {
          fsel = el('select', 'iv-sel iv-for'); fsel.setAttribute('aria-label', 'Which car the tyres are for');
          D.cars.forEach(function (cr, i) { fsel.append(new Option('For ' + carName(cr.glb).split(' ').slice(0, 3).join(' ') + ' · R' + rimOf(cr), String(i))); });
          fsel.value = String(fi);
          fsel.addEventListener('change', function () { buyFor[c.id] = +fsel.value; draw(); });
        }
        var b = btn('iv-b iv-go', 'Buy · ' + tc(unit * q), function () {
          var d = dests[+sel.value]; if (!d) return;
          act('buy_item', {p_item: c.id, p_qty: q, p_dest: d[0], p_car: d[1], p_for_car: forCar ? forCar.id : null}, function (r) { return 'Bought ' + (q > 1 ? q + ' × ' : '') + c.name + ' for ' + tc(r && r.paid) + ' → ' + d[2].replace(' (take home)', '').toLowerCase() + '.'; });
        }, busy || !dests.length || (tyre && !forCar));
        if (!dests.length) { sel.disabled = true; sel.append(new Option(c.kind === 'part' || c.kind === 'tool' ? 'Needs a garage or a car' : 'No room', '')); }
        if (tyre && !forCar) { row.append(el('span', 'iv-stock', 'Tyres are sized for a car: buy a car first')); sec.append(row); return; }
        ctl.append(minus, qn, plus); if (fsel) ctl.append(fsel); ctl.append(sel, b); row.append(ctl);
        sec.append(row);
      });
    });
    bodyEl.append(sec);
  }

  // ------------------------------------------------------------------ account panel section (online.js calls this)
  function panel() {
    var o = online(), st = o && o.get();
    if (!st || !(st.mock || st.user)) return null;
    if (!D.loaded && !D.loading && !D.err) load();
    var sec = el('div', 'on-sec iv-psec');
    sec.append(el('h3', null, 'Food & drink'));
    var nb = el('div', 'iv-needs iv-pneeds'); drawNeeds(nb, true);
    if (!nb.childNodes.length) nb.append(el('p', 'iv-empty', D.err ? 'Could not load your items.' : 'Loading…'));
    sec.append(nb);
    var pocket = itemsAt('pocket', null).map(function (i) { return (i.qty > 1 ? i.qty + ' × ' : '') + (BY[i.item_id] ? BY[i.item_id].name : i.item_id); });
    sec.append(el('p', null, pocket.length ? 'In your pocket: ' + pocket.join(', ') + '.' : 'Your pocket is empty.'));
    sec.append(btn('on-btn iv-pbtn', 'Open inventory', function () { var x = document.getElementById('onClose'); if (x) x.click(); open('pocket'); }));
    return sec;
  }

  var CSS = [
    '.iv-ov{position:fixed;inset:0;z-index:90;display:grid;place-items:center;padding:16px;background:rgba(5,12,26,.55);font:15px/1.4 var(--body,"Barlow",sans-serif);color:#fff;box-sizing:border-box}',
    '.iv-ov[hidden]{display:none}',
    '.iv-dlg{width:min(760px,100%);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);display:flex;flex-direction:column;gap:10px;box-sizing:border-box;padding:14px 16px 16px;border-radius:16px;background:#0d2650;border:1px solid rgba(140,190,255,.4);box-shadow:0 18px 50px rgba(0,0,0,.5);overflow:hidden}',
    '.iv-head{display:flex;align-items:center;gap:12px}',
    '.iv-head,.iv-needs,.iv-tabs,.iv-msg{flex:none}',
    '.iv-head h2{margin:0;flex:1;font:800 24px/1 var(--display,"Barlow Condensed",sans-serif);letter-spacing:.03em;text-transform:uppercase}',
    '.iv-bal{font:700 18px/1 var(--mono,monospace);color:#ffd34d;white-space:nowrap}',
    '.iv-x{width:44px;height:44px;border:0;border-radius:10px;background:transparent;color:#b8cdea;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none}',
    '.iv-x:hover{background:rgba(255,255,255,.08)}',
    '.iv-needs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px 14px}',
    '.iv-need{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:8px;min-width:0}',
    '.iv-nlab{font:700 12px/1 var(--display,sans-serif);letter-spacing:.1em;text-transform:uppercase;color:#b8cdea;width:52px}',
    '.iv-nbar{height:10px;border-radius:6px;background:rgba(255,255,255,.12);overflow:hidden}',
    '.iv-nbar i{display:block;height:100%;border-radius:6px;background:#5cc98a}',
    '.iv-need-drink .iv-nbar i{background:#4db3ff}',
    '.iv-need-energy .iv-nbar i{background:#ffd34d}',
    '.iv-need.low .iv-nbar i{background:#ff9a3d}',
    '.iv-need.crit .iv-nbar i{background:#ff5b4f}',
    '.iv-need b{font:700 14px/1 var(--mono,monospace);min-width:24px;text-align:right}',
    '.iv-nwarn{grid-column:1/-1;margin:0;padding:6px 10px;border-radius:8px;background:rgba(255,154,61,.16);color:#ffd9b3;font-size:13.5px}',
    '.iv-nwarn.crit{background:rgba(255,91,79,.18);color:#ffd2cd}',
    '.iv-tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;scrollbar-width:thin}',
    '.iv-tab{flex:none;min-height:40px;border:1px solid rgba(140,190,255,.3);border-radius:10px;padding:0 14px;background:rgba(255,255,255,.05);color:#d6e4f6;font:800 14px/1 var(--display,sans-serif);letter-spacing:.06em;text-transform:uppercase;cursor:pointer}',
    '.iv-tab[aria-selected="true"]{background:#ffd34d;border-color:#ffd34d;color:#1b1d22}',
    '.iv-msg{margin:0;padding:8px 12px;border-radius:10px;font-size:14px;background:rgba(255,211,77,.14);border:1px solid rgba(255,211,77,.45);color:#ffe9a8}',
    '.iv-msg.err{background:rgba(232,50,42,.16);border-color:rgba(255,120,110,.55);color:#ffd2cd}',
    '.iv-msg.ok{background:rgba(92,201,138,.15);border-color:rgba(92,201,138,.5);color:#c9f5d9}',
    '.iv-body{overflow:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:14px;min-height:120px}',
    '.iv-sec{display:flex;flex-direction:column;gap:8px}',
    '.iv-sec h3{margin:0;font:800 16px/1.1 var(--display,sans-serif);letter-spacing:.08em;text-transform:uppercase;color:#ffc089}',
    '.iv-sechd{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap}',
    '.iv-sechd small{color:#9fb6d8;font-size:13px}',
    '.iv-grp{margin:6px 0 0;font:700 13px/1 var(--display,sans-serif);letter-spacing:.12em;text-transform:uppercase;color:#b8cdea}',
    '.iv-hint{margin:0;color:#cfdcf0;font-size:13.5px}',
    '.iv-empty{margin:0;color:#9fb6d8;font-size:14px}',
    '.iv-warn{color:#ffb38a!important;font-weight:600}',
    '.iv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}',
    '.iv-cell{display:flex;flex-direction:column;gap:6px;min-width:0;padding:9px 10px;border-radius:12px;background:rgba(255,255,255,.06);border:1px solid rgba(140,190,255,.22)}',
    '.iv-free{align-items:center;justify-content:center;min-height:64px;border-style:dashed;background:transparent;color:#5f7aa3;font-size:13px}',
    '.iv-ctop{display:flex;gap:9px;align-items:flex-start}',
    '.iv-ctx{flex:1;min-width:0}',
    '.iv-ctx b{display:block;font:700 15.5px/1.2 var(--display,sans-serif);letter-spacing:.02em;overflow-wrap:anywhere}',
    '.iv-ctx small{display:block;color:#b8cdea;font-size:12.5px;line-height:1.35}',
    '.iv-ctx small.iv-eff{color:#9be3b6}',
    '.iv-ic{flex:none;margin-top:1px}',
    '.iv-ic-drink{color:#4db3ff}.iv-ic-food{color:#ffb36b}.iv-ic-part{color:#c9d6ea}.iv-ic-tyres{color:#8a96a8}.iv-ic-tool{color:#ffd34d}',
    '.iv-acts{display:flex;flex-wrap:wrap;gap:6px;align-items:center}',
    '.iv-b{min-height:36px;border:0;border-radius:8px;padding:0 12px;background:#2b4b7c;color:#fff;font:800 13.5px/1 var(--display,sans-serif);letter-spacing:.06em;text-transform:uppercase;cursor:pointer;white-space:nowrap}',
    '.iv-go{background:#ff7a1a;color:#1a1205}',
    '.iv-b[disabled]{opacity:.45;cursor:default}',
    '.iv-sq{width:36px;padding:0;font-size:18px}',
    '.iv-sel{min-height:36px;max-width:100%;border-radius:8px;border:1px solid #2b4b7c;background:#0a1e3e;color:#fff;padding:0 8px;font:600 14px/1 var(--body,sans-serif)}',
    '.iv-b:focus-visible,.iv-tab:focus-visible,.iv-x:focus-visible,.iv-sel:focus-visible,.iv-pbtn:focus-visible{outline:2px solid #fff;outline-offset:2px}',
    '.iv-cond{position:relative;height:16px;border-radius:6px;background:rgba(255,255,255,.1);overflow:hidden;min-width:90px}',
    '.iv-cond i{position:absolute;left:0;top:0;bottom:0;background:#5cc98a}',
    '.iv-cond.mid i{background:#ffd34d}.iv-cond.low i{background:#ff5b4f}',
    '.iv-cond span{position:relative;display:block;text-align:center;font:700 11.5px/16px var(--mono,monospace);color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.6)}',
    '.iv-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:9px 10px;border-radius:12px;background:rgba(255,255,255,.05)}',
    '.iv-row .iv-ctx{flex:1 1 200px}',
    '.iv-row .iv-cond{flex:0 0 110px}',
    '.iv-shoprow{display:grid;grid-template-columns:26px minmax(0,1fr) auto auto;flex-wrap:nowrap}',
    '.iv-shoprow .iv-sel{width:150px}',
    '.iv-shoprow.iv-wide .iv-buy{grid-column:2/-1;justify-content:flex-end}',
    '.iv-shoprow .iv-for{width:auto;max-width:260px}',
    '.iv-shoprow.off{opacity:.62}',
    '.iv-price{font:700 15px/1 var(--mono,monospace);color:#ffd34d;white-space:nowrap}',
    '.iv-buy{display:flex;align-items:center;gap:6px;flex-wrap:nowrap;margin-left:auto}',
    '.iv-qty{min-width:22px;text-align:center;font:700 15px/1 var(--mono,monospace)}',
    '.iv-stock{color:#9fb6d8;font-size:12.5px;white-space:nowrap}',
    '.iv-car{display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(140,190,255,.25)}',
    '.iv-carhd{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap}',
    '.iv-carhd h4{margin:0;font:800 19px/1.1 var(--display,sans-serif);letter-spacing:.02em}',
    '.iv-carhd small{color:#9fb6d8;font-size:12.5px}',
    '.iv-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0}',
    '.iv-stats div{background:rgba(255,255,255,.06);border-radius:10px;padding:7px 9px;min-width:0}',
    '.iv-stats dt{font:700 11px/1 var(--display,sans-serif);letter-spacing:.12em;text-transform:uppercase;color:#b8cdea}',
    '.iv-stats dd{margin:4px 0 0;font:700 16px/1.15 var(--mono,monospace);color:#fff;overflow-wrap:anywhere}',
    '.iv-stats dd small{display:block;font:500 11.5px/1.3 var(--body,sans-serif);color:#9fb6d8}',
    '.iv-slots{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}',
    '.iv-slot{display:grid;grid-template-columns:minmax(0,1fr) 120px auto;align-items:center;gap:10px;padding:6px 8px;border-radius:9px;background:rgba(255,255,255,.04)}',
    '.iv-slot.warn{background:rgba(255,91,79,.12);box-shadow:inset 3px 0 0 #ff5b4f}',
    '.iv-slotn{min-width:0}',
    '.iv-slotk{display:inline-block;width:100px;font:700 11.5px/1 var(--display,sans-serif);letter-spacing:.1em;text-transform:uppercase;color:#9fb6d8}',
    '.iv-slotn b{font:700 14.5px/1.2 var(--display,sans-serif);letter-spacing:.02em}',
    '.iv-slotn small{display:block;font-size:12px}',
    '.iv-oil{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;font-size:13.5px;color:#cfdcf0}',
    '.iv-psec .iv-needs{grid-template-columns:1fr}',
    '.iv-psec>p{margin:0;font-size:13.5px;color:#cfdcf0}',
    '.iv-pbtn{width:100%;background:#2b4b7c;color:#fff}',
    '@media (max-width:640px){.iv-ov{padding:0;place-items:end stretch}.iv-dlg{width:100%;max-height:92vh;max-height:92dvh;border-radius:18px 18px 0 0;padding:12px 14px calc(14px + env(safe-area-inset-bottom,0px))}',
    '.iv-shoprow{grid-template-columns:26px minmax(0,1fr) auto}.iv-shoprow .iv-buy,.iv-shoprow>.iv-stock{grid-column:1/-1}.iv-shoprow .iv-sel{flex:1;width:auto}.iv-needs{grid-template-columns:1fr}.iv-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.iv-slot{grid-template-columns:minmax(0,1fr) 92px}.iv-slot .iv-acts{grid-column:1/-1}.iv-slotk{display:block;width:auto;margin-bottom:2px}.iv-grid{grid-template-columns:1fr}.iv-buy{margin-left:0;width:100%}}'
  ].join('\n');

  // ------------------------------------------------------------------ boot
  var lastTok = null;
  function watch() {
    var o = online(), st = o && o.get(), k = st ? (st.mock ? 'mock:' + st.user : st.token ? 'u' : '') : '';
    if (k !== lastTok) { lastTok = k; if (st && (st.mock || st.token)) load(); else { D.loaded = false; D.items = []; D.cars = []; D.needs = null; emit(); } }
  }
  /* catalogue prices from the server win over the inlined copy (the server decides what things cost) */
  function serverCatalog() {
    if (MOCK) return;
    var o = online(); if (!o) return;
    fetch(SB_URL + '/rest/v1/item_catalog?select=id,price_tc,on_sale', {headers: {apikey: o.key}}).then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) { (rows || []).forEach(function (r) { var c = BY[r.id]; if (c) { c.price = r.price_tc; c.on_sale = r.on_sale; } }); draw(); }).catch(function () {});
  }
  function boot() { build(); watch(); setInterval(watch, 1500); serverCatalog(); }
  window.MTPItems = {
    state: function () { return D; }, load: load, open: open, close: close, isOpen: function () { return !!ov && !ov.hidden; },
    panel: panel, drawNeeds: drawNeeds, on: function (f) { subs.push(f); }, placeTab: placeTab,
    catalog: function () { return CAT; }, carNumbers: carNumbers, dragRun: dragRun, repairCost: repairCost,
    /* drives and drag runs wear the fitted parts (server-capped); the driving / drag code calls this */
    recordDrive: function (carId, km, runs, shots) { return rpc('record_drive', {p_car: carId, p_km: km, p_runs: runs | 0, p_shots: shots | 0}).then(function (r) { load(); return r; }); },
    rpc: rpc, mock: MOCK ? MK : null
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
