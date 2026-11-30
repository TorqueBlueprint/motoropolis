/* Motoropolis Online, Season 1 economy (TorqueCoins, TC): dealership and used lot, garage, homes (rent / buy),
   career ladder card and the wallet with its history. Injected by tools/build_online.py after online.js.
   Every price and every money change lives on the server (Supabase RPCs buy_car, sell_car, rent_house, buy_house,
   leave_home, sell_house, claim_salary; migrations 20261201000100-000103). This file only reads the player's own
   rows and the public catalogs, and shows them. ?mock=1 uses the local copy below and saves nothing.
   It talks to online.js through window.MTPOnline.core (supabase client, state, refresh, say). */
(function () {
  'use strict';
  /* drag-strip specs per model, filled in by the build: {glb: [hp, kg, drive, aspiration, top km/h]} */
  var SPEC = /*@@SPECS@@*/null;
  var PALETTE = ['#d93a2f', '#2f6fd9', '#f2f2ee', '#22252b', '#9aa3ad', '#e8b931', '#2e8b57', '#7a3fb0', '#e8742a', '#5a6b7d', '#b5272d', '#3fa7c4', '#c9c3b5'];
  var PNAMES = ['Red', 'Blue', 'White', 'Black', 'Silver', 'Yellow', 'Green', 'Purple', 'Orange', 'Slate', 'Crimson', 'Sky blue', 'Sand'];
  var COND = {New: 1, Concours: 1.15, Good: 1, Fair: 0.8, Rough: 0.65};
  var COND_NOTE = {New: 'Brand new from the dealership', Concours: 'Collector grade, like new', Good: 'Ready to drive', Fair: 'Some wear and tear', Rough: 'Cheap, but breaks down more often'};
  var CLS = {classic: 'Classic', used: 'Used', entry: 'Entry', mid: 'Mid-range', upper: 'Upper', super: 'Supercar', hyper: 'Hypercar', fleet: 'Fleet'};
  var KIND = {salary: 'Salary', signup: 'Welcome bonus', adjust: 'Adjustment', purchase: 'Purchase', car: 'Car bought', car_sale: 'Car sold to the dealer',
    fee: 'Registration + plates', rent: 'Rent', deposit: 'Rent deposit', refund: 'Deposit refund', house: 'Home bought', house_sale: 'Home sold',
    tax: 'Tax', purchase_item: 'Shop', labour: 'Labour', market_sale: 'Market sale', market_fee: 'Market fee'};
  var TIERS = ['', 'Junior', 'Senior', 'Manager', 'CEO'];

  /* demo copy of the server catalogs (?mock=1 only; the real numbers come from car_catalog / house_catalog) */
  var MOCK_CARS = [
    ['miata', 'Mazda MX-5 Miata (NA)', '1989 Japanese roadster 1.6 (MX-5 NA)', 1200, 'used', 'classic', 0, 0], ['sedan98', 'BMW 323i (E46)', '1998 German sedan (E39 5 Series class)', 1200, 'used', 'used', 0, 0],
    ['rwd24', 'Subaru BRZ (ZD8)', 'Japanese RWD coupe 2.4 (GR86 / BRZ)', 3100, 'new', 'entry', 0, 1], ['wrxsti', '2018 Japanese AWD turbo sedan 2.5', '2018 Japanese AWD turbo sedan 2.5 (WRX STI)', 3000, 'used', 'used', 0, 1],
    ['ae86', 'Toyota Sprinter Trueno (AE86)', '1983 Japanese hatchback 1.6 (AE86)', 3500, 'used', 'classic', 0, 0], ['evo9', 'Mitsubishi Lancer Evolution IX', '2006 Japanese rally sedan AWD (Evo IX)', 4000, 'used', 'used', 0, 1],
    ['hothatch', 'Honda Civic Type R (FL5)', 'Hot hatch 2.0 turbo (Golf R / Type R class)', 4500, 'new', 'mid', 0, 1], ['offroad', 'Ford Ranger Raptor', 'Off-road pickup V6 (Tacoma TRD Pro class)', 5200, 'new', 'mid', 0, 1],
    ['r32', 'Nissan Skyline GT-R (R32)', '1989 Japanese AWD coupe 2.6 (Skyline GT-R R32)', 6000, 'used', 'classic', 0, 1], ['viper', 'Dodge Viper RT/10', '1992 American V10 roadster (Viper RT/10)', 6000, 'used', 'classic', 0, 0],
    ['challenger', 'Dodge Challenger SRT Super Stock', '2020 American muscle coupe (Hellcat class)', 7200, 'new', 'upper', 0, 1], ['fastback65', '1965 Ford Mustang Fastback', '1965 American fastback V8 (Mustang K-code)', 7500, 'used', 'classic', 0, 1],
    ['sport3', 'BMW M3 (G80)', 'German sport sedan 3.0 (M3 class)', 7800, 'new', 'upper', 0, 1], ['mach1', 'Ford Mustang Mach 1', '1969 Mustang Mach 1 (428 CJ)', 9000, 'used', 'classic', 0, 0],
    ['coupe85', 'BMW M3 (E30)', '1985 German coupe 2.3 (E30 M3 class)', 9500, 'used', 'classic', 0, 1], ['sportsaloon', 'Porsche Panamera Sport Turismo', 'Sport saloon 4-door (M5 / E63 class)', 11000, 'new', 'upper', 0, 1],
    ['jgt98', 'Toyota Supra Turbo (A80)', '1998 Japanese GT 3.0 turbo (Supra Mk4 Turbo)', 11000, 'used', 'classic', 0, 1], ['charger', '1970 Dodge Charger R/T (blown)', '1970 American muscle car V8 supercharged', 13000, 'used', 'classic', 0, 0],
    ['v8sport', 'Chevrolet Corvette Sting Ray (C2)', '1963 American coupe V8 (split-window class)', 15000, 'used', 'classic', 0, 1], ['saloon90', 'Mercedes-Benz 190E 2.5-16 Evo II', '1990 Evo sedan 2.5 (190E Evo class)', 15000, 'used', 'classic', 0, 1],
    ['rearturbo', 'Porsche 911 GT2 (997)', 'German rear-engine turbo coupe (911 class)', 16000, 'new', 'super', 0, 1], ['etype', 'Jaguar E-Type V12 Roadster (S3)', '1961 British roadster (E-Type S1)', 16000, 'used', 'classic', 0, 0],
    ['midv10', 'Audi R8 V10 performance', 'Mid-engine supercar V10 (R8 V10 class)', 21000, 'new', 'super', 0, 1], ['awd99', 'Nissan Skyline GT-R (R34)', '1999 Japanese AWD coupe (Skyline GT-R R34)', 22000, 'used', 'classic', 0, 1],
    ['urus', 'Lamborghini Urus', 'Italian super SUV V8 (Urus)', 24000, 'new', 'super', 0, 0], ['huracan', 'Lamborghini Huracán', 'Lamborghini Huracán', 26000, 'new', 'super', 0, 0],
    ['svj', 'Lamborghini Aventador SVJ', 'Italian V12 supercar (Aventador SVJ)', 51500, 'auction', 'hyper', 5, 0], ['gt12', 'Ferrari 599 GTB Fiorano', 'Italian GT V12 (599 GTO)', 59000, 'auction', 'hyper', 3, 1],
    ['p1', 'McLaren P1', 'British hybrid hypercar (P1)', 76000, 'auction', 'hyper', 2, 0], ['venom', 'Hennessey Venom F5', 'American twin-turbo V8 hypercar (Venom F5)', 84000, 'auction', 'hyper', 1, 1],
    ['amgone', 'Mercedes-AMG ONE', 'German F1-engine hypercar (AMG ONE)', 92000, 'auction', 'hyper', 1, 0], ['f40', 'Ferrari F40', '1987 Italian twin-turbo supercar (F40)', 95500, 'auction', 'hyper', 1, 0]
  ];
  var MOCK_HOUSES = [['shared_room', 'Shared room', 10, null, 0], ['studio', 'Studio', 20, 11500, 1], ['flat1', '1-bed flat', 35, 21500, 1], ['flat2', '2-bed flat + garage', 60, 35000, 2],
    ['house', 'House + 2-car garage', 110, 60000, 2], ['villa', 'Villa + 4-car garage', null, 150000, 4], ['penthouse', 'Penthouse', 250, 250000, 3]];

  var E = {ready: false, offline: false, cars: [], houses: [], lot: [], mine: [], home: null, ledger: [], events: [], emp: null,
    cfg: {car_registration_pct: 0.03, car_registration_min: 40, street_parking_spots: 1, rent_deposit_days: 7, npc_buyback: 0.7, first_resale_drop: 0.15, house_buyback: 0.7},
    tab: 'new', busy: false, mockSeq: 1};

  function core() { return window.MTPOnline && window.MTPOnline.core || null; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function n0(n) { return (Number(n) || 0).toLocaleString('en-US'); }
  function tc(n) { n = Math.round(Number(n) || 0); return (n < 0 ? '-' : '') + Math.abs(n).toLocaleString('en-US') + ' TC'; }
  function kmmi(km) { km = Number(km) || 0; return n0(Math.round(km)) + ' km / ' + n0(Math.round(km * 0.621371)) + ' mi'; }
  function kglb(kg) { return n0(kg) + ' kg / ' + n0(Math.round(kg * 2.20462)) + ' lb'; }
  function kmhmph(v) { return n0(v) + ' km/h / ' + n0(Math.round(v * 0.621371)) + ' mph'; }
  function lisbonToday() {
    var f = new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit'});
    return f.format(new Date());
  }
  function fmtDate(iso) { try { return new Date(iso).toLocaleString('en-GB', {timeZone: 'Europe/Lisbon', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}); } catch (e) { return ''; } }
  function errText(e) {
    var m = (e && (e.message || e.error_description || e.error)) || String(e || 'Something went wrong');
    return m.charAt(0).toUpperCase() + m.slice(1) + (/[.!?]$/.test(m) ? '' : '.');
  }
  function S() { var c = core(); return c ? c.S : {}; }
  function isMock() { var c = core(); return !!(c && c.mock); }
  function signedIn() { return !!S().user; }
  function balance() { return Number(S().balance) || 0; }
  function carBy(glb) { for (var i = 0; i < E.cars.length; i++) if (E.cars[i].glb === glb) return E.cars[i]; return null; }
  function houseBy(code) { for (var i = 0; i < E.houses.length; i++) if (E.houses[i].code === code) return E.houses[i]; return null; }
  function regFee(price) { return Math.max(E.cfg.car_registration_min, Math.round(price * E.cfg.car_registration_pct)); }
  function job() { var c = core(), s = S(); return c && s.job ? c.jobByCode(s.job.job_code) : null; }
  function myPay() { var j = job(); return j ? j.daily_salary : 0; }
  function daysHint(total) {
    var p = myPay(), base = p || 100, d = Math.ceil(total / base);
    return '≈ ' + n0(d) + ' day' + (d === 1 ? '' : 's') + (p ? ' of your pay (' + tc(p) + '/day)' : ' of junior pay (~100 TC/day)');
  }
  function carLimit() { var h = E.home && houseBy(E.home.house_code); return (E.cfg.street_parking_spots || 1) + (h ? h.garage_slots : 0); }
  function specLine(glb) {
    var s = SPEC && SPEC[glb]; if (!s) return '';
    return n0(s[0]) + ' hp · ' + kglb(s[1]) + ' · ' + s[2] + (s[3] === 'T' ? ' · Turbo' : s[3] === 'S' ? ' · Supercharged' : '') + ' · top ' + kmhmph(s[4]);
  }

  /* ------------------------------------------------------------------ mock data */
  function mockInit() {
    if (E.mockDone) return; E.mockDone = true;
    E.cars = MOCK_CARS.map(function (r, i) { return {glb: r[0], name: r[1], ref_label: r[2], price: r[3], sale: r[4], cls: r[5], units_s1: r[6] || null, paintable: !!r[7], sort: i}; });
    E.houses = MOCK_HOUSES.map(function (r, i) { return {code: r[0], name: r[1], rent_day: r[2], buy_price: r[3], garage_slots: r[4], sort: i}; });
    var day = lisbonToday(), h = 0; for (var i = 0; i < day.length; i++) h = (h * 31 + day.charCodeAt(i)) >>> 0;
    E.lot = [];
    E.cars.filter(function (c) { return c.sale === 'used'; }).forEach(function (c, k) {
      ['Concours', 'Good', 'Fair', 'Rough'].forEach(function (cond, j) {
        var r = ((h ^ ((k + 1) * 2654435761) ^ ((j + 1) * 40503)) >>> 0) % 100;
        if (r < 40 || ((c.glb === 'miata' || c.glb === 'sedan98') && cond === 'Rough')) E.lot.push({glb: c.glb, name: c.name, condition: cond, price: Math.round(c.price * COND[cond]), ref_price: c.price, paintable: c.paintable, cls: c.cls});
      });
    });
    E.lot.sort(function (a, b) { return a.price - b.price; });
    E.mine = []; E.home = null; E.events = []; E.ready = true;
    var s = S();
    if (s.user && s.profile && s.profile.yt_title) { /* the "linked" demo player: a few days in, a rented studio and a rough first car */
      E.home = {house_code: 'studio', tenure: 'rent', deposit: 140, paid_through: day, since: new Date(Date.now() - 2 * 864e5).toISOString()};
      E.mine = [{id: 1, glb: 'miata', name: 'Mazda MX-5 Miata (NA)', colour: null, condition: 'Rough', km: 412, price_paid: 780, fee_paid: 40, bought_at: new Date(Date.now() - 864e5).toISOString(), sell_value: 546}];
      E.emp = {job_code: s.job && s.job.job_code, days_worked: 8, xp: 800, last_claim: day};
      var now = Date.now(), add = [[-140, 'deposit', 'deposit:studio', 2.2], [-20, 'rent', 'studio:d..d', 2.19], [-780, 'car', 'car:1:miata', 1.3], [-40, 'fee', 'registration:1:miata', 1.29],
        [-20, 'rent', 'studio:d..d', 1.01], [130, 'salary', 'oficina.mechanic:d', 4], [130, 'salary', 'oficina.mechanic:d', 5], [130, 'salary', 'oficina.mechanic:d', 6],
        [130, 'salary', 'oficina.mechanic:d', 7], [130, 'salary', 'oficina.mechanic:d', 8],
        [130, 'salary', 'oficina.mechanic:d', 9], [130, 'salary', 'oficina.mechanic:d', 10], [130, 'salary', 'oficina.mechanic:d', 11]];
      add.forEach(function (r) { s.ledger.push({amount: r[0], kind: r[1], ref: r[2], created_at: new Date(now - r[3] * 864e5).toISOString()}); });
      s.ledger.sort(function (x, y) { return Date.parse(y.created_at) - Date.parse(x.created_at); });
      s.balance = s.ledger.reduce(function (t, r) { return t + r.amount; }, 0);
    }
  }
  function mockLedger(amount, kind, ref) {
    var s = S(); s.balance = balance() + amount;
    s.ledger.unshift({amount: amount, kind: kind, ref: ref, created_at: new Date().toISOString()});
    E.ledger.unshift({amount: amount, kind: kind, ref: ref, created_at: new Date().toISOString()});
  }
  function mockBuyback(c) {
    var cat = carBy(c.glb), f;
    if (cat && cat.cls === 'classic') f = Math.max(0.7, 1 - 0.005 * c.km / 1000);
    else f = Math.max(0.45, (c.condition === 'New' ? 1 - E.cfg.first_resale_drop : 1) - 0.01 * c.km / 1000);
    return Math.max(1, Math.floor(c.price_paid * f * E.cfg.npc_buyback));
  }
  /* called by online.js after a demo salary claim: rent for the day */
  function onMockClaim() {
    if (!E.home || E.home.tenure !== 'rent') return '';
    var h = houseBy(E.home.house_code), day = lisbonToday();
    if (!h || E.home.paid_through === day || balance() < h.rent_day) return '';
    mockLedger(-h.rent_day, 'rent', h.code + ':' + day); E.home.paid_through = day;
    return ' Rent: -' + tc(h.rent_day) + '.';
  }

  /* ------------------------------------------------------------------ server */
  function load() {
    var c = core();
    if (!c) return Promise.resolve();
    if (c.mock) { mockInit(); E.ledger = (S().ledger || []).slice(); paint(); return Promise.resolve(); }
    if (!S().user) { E.ready = false; E.mine = []; E.home = null; E.ledger = []; paint(); return Promise.resolve(); }
    var sb = c.sb();
    return Promise.all([
      E.cars.length ? null : sb.from('car_catalog').select('*').order('sort'),
      E.houses.length ? null : sb.from('house_catalog').select('*').order('sort'),
      E.cfgDone ? null : sb.from('econ_config').select('key,value'),
      sb.rpc('used_lot'),
      sb.rpc('my_cars'),
      sb.from('player_homes').select('*').maybeSingle(),
      sb.from('ledger').select('amount,kind,ref,created_at').order('created_at', {ascending: false}).order('id', {ascending: false}).limit(60),
      sb.from('econ_events').select('kind,detail,created_at').order('created_at', {ascending: false}).limit(5),
      sb.from('employment').select('job_code,since,days_worked,xp,last_claim,tier_since').maybeSingle()
    ]).then(function (r) {
      var bad = r.filter(function (x) { return x && x.error; })[0];
      if (bad) throw bad.error;
      if (r[0]) E.cars = r[0].data || [];
      if (r[1]) E.houses = r[1].data || [];
      if (r[2]) { (r[2].data || []).forEach(function (q) { E.cfg[q.key] = Number(q.value); }); E.cfgDone = true; }
      E.lot = r[3].data || []; E.mine = r[4].data || []; E.home = r[5].data || null; E.ledger = r[6].data || [];
      E.events = r[7].data || []; E.emp = r[8].data || null; E.ready = true; E.offline = false;
    }).catch(function () { E.offline = true; E.ready = false; }).then(paint);
  }
  function act(rpc, args, okText, mockFn) {
    if (E.busy) return;
    var c = core(); if (!c) return;
    if (!signedIn()) { msg('Sign in first.', 'err'); return; }
    if (c.mock) { var t = mockFn(); c.render(); paint(); if (t) msg(t + ' (Demo: nothing is saved.)', 'ok'); return; }
    E.busy = true; paint(); msg('Working…', '');
    c.sb().rpc(rpc, args).then(function (res) {
      if (res.error) throw res.error;
      E.busy = false; msg(okText(res.data || {}), 'ok');
      return c.refresh();
    }).catch(function (e) { E.busy = false; msg(errText(e), 'err'); paint(); return c.refresh(); });
  }

  /* ------------------------------------------------------------------ actions */
  function buyCar(car, cond, colour, price) {
    var fee = regFee(price);
    act('buy_car', {p_glb: car.glb, p_condition: cond, p_colour: colour || null}, function (d) {
      return 'You bought the ' + car.name + ' for ' + tc((d.price || price) + (d.fee || fee)) + '. It is in your garage.';
    }, function () {
      if (balance() < price + fee) { msg('Not enough TC: this car costs ' + tc(price + fee) + ' with registration, you have ' + tc(balance()) + '.', 'err'); return ''; }
      if (E.mine.length >= carLimit()) { msg('No room for another car (' + E.mine.length + ' of ' + carLimit() + ' spaces used).', 'err'); return ''; }
      var id = 100 + E.mockSeq++;
      mockLedger(-price, 'car', 'car:' + id + ':' + car.glb); mockLedger(-fee, 'fee', 'registration:' + id);
      var c = {id: id, glb: car.glb, name: car.name, colour: car.paintable ? colour : null, condition: cond, km: 0, price_paid: price, fee_paid: fee, bought_at: new Date().toISOString()};
      c.sell_value = mockBuyback(c); E.mine.push(c); E.tab = 'garage';
      return 'You bought the ' + car.name + ' for ' + tc(price + fee) + '. It is in your garage.';
    });
  }
  function sellCar(c) {
    act('sell_car', {p_car_id: c.id}, function (d) { return 'Sold the ' + c.name + ' to the dealer for ' + tc(d.amount) + '.'; }, function () {
      mockLedger(c.sell_value, 'car_sale', 'car:' + c.id + ':' + c.glb); E.mine = E.mine.filter(function (q) { return q !== c; });
      return 'Sold the ' + c.name + ' to the dealer for ' + tc(c.sell_value) + '.';
    });
  }
  function rentHouse(h) {
    var dep = h.rent_day * E.cfg.rent_deposit_days;
    act('rent_house', {p_code: h.code}, function () { return 'Welcome home! You rent the ' + h.name + '. Rent is collected with your daily salary.'; }, function () {
      var back = E.home && E.home.tenure === 'rent' ? E.home.deposit : 0;
      if (balance() + back < dep + h.rent_day) { msg('Not enough TC: moving in costs ' + tc(dep + h.rent_day) + '.', 'err'); return ''; }
      if (back) mockLedger(back, 'refund', 'deposit');
      mockLedger(-dep, 'deposit', 'deposit:' + h.code); mockLedger(-h.rent_day, 'rent', h.code);
      E.home = {house_code: h.code, tenure: 'rent', deposit: dep, paid_through: lisbonToday(), since: new Date().toISOString()};
      return 'Welcome home! You rent the ' + h.name + '.';
    });
  }
  function buyHouse(h) {
    act('buy_house', {p_code: h.code}, function () { return 'The ' + h.name + ' is yours. No more rent!'; }, function () {
      var back = E.home && E.home.tenure === 'rent' ? E.home.deposit : 0;
      if (balance() + back < h.buy_price) { msg('Not enough TC: this home costs ' + tc(h.buy_price) + '.', 'err'); return ''; }
      if (back) mockLedger(back, 'refund', 'deposit');
      mockLedger(-h.buy_price, 'house', 'home:' + h.code);
      E.home = {house_code: h.code, tenure: 'own', price_paid: h.buy_price, since: new Date().toISOString()};
      return 'The ' + h.name + ' is yours. No more rent!';
    });
  }
  function leaveHome() {
    act('leave_home', {}, function (d) { return 'You moved out. Deposit back: ' + tc(d.refund) + '.'; }, function () {
      var d = E.home.deposit; mockLedger(d, 'refund', 'deposit'); E.home = null; return 'You moved out. Deposit back: ' + tc(d) + '.';
    });
  }
  function sellHouse() {
    var v = Math.floor((E.home.price_paid || 0) * E.cfg.house_buyback);
    act('sell_house', {}, function (d) { return 'You sold your home to the city for ' + tc(d.amount) + '.'; }, function () {
      mockLedger(v, 'house_sale', 'home'); E.home = null; return 'You sold your home to the city for ' + tc(v) + '.';
    });
  }

  /* ------------------------------------------------------------------ dialog */
  var D = null;
  function build() {
    if (D) return;
    D = {};
    D.root = el('div', 'ec-dlg'); D.root.hidden = true; D.root.setAttribute('role', 'dialog'); D.root.setAttribute('aria-modal', 'true'); D.root.setAttribute('aria-labelledby', 'ecTitle');
    var box = el('div', 'ec-box'), head = el('div', 'ec-head');
    D.title = el('h2', null, 'Motoropolis'); D.title.id = 'ecTitle';
    D.bal = el('b', 'ec-bal');
    var x = el('button', 'ec-x'); x.type = 'button'; x.setAttribute('aria-label', 'Close');
    x.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    x.addEventListener('click', close);
    head.append(D.title, D.bal, x);
    D.tabs = el('div', 'ec-tabs'); D.tabs.setAttribute('role', 'tablist');
    [['new', 'Dealership'], ['used', 'Used lot'], ['garage', 'Garage'], ['home', 'Homes'], ['wallet', 'Wallet']].forEach(function (t) {
      var b = el('button', 'ec-tab', t[1]); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.tab = t[0];
      b.addEventListener('click', function () { E.tab = t[0]; msg(''); paint(); D.body.scrollTop = 0; });
      D.tabs.append(b);
    });
    D.msg = el('p', 'ec-msg'); D.msg.hidden = true; D.msg.setAttribute('aria-live', 'polite');
    D.body = el('div', 'ec-body');
    box.append(head, D.tabs, D.msg, D.body); D.root.append(box);
    D.root.addEventListener('click', function (e) { if (e.target === D.root) close(); });
    D.root.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (D.ask && !D.ask.hidden) hideAsk(); else close(); } });
    /* confirm sheet */
    D.ask = el('div', 'ec-ask'); D.ask.hidden = true; D.ask.setAttribute('role', 'alertdialog'); D.ask.setAttribute('aria-modal', 'true');
    box.append(D.ask);
    document.body.append(D.root);
    /* the in-room shortcut (dealership / home), shown while inside those rooms in 3D */
    D.ctx = el('button', 'ec-ctx'); D.ctx.type = 'button'; D.ctx.hidden = true;
    D.ctx.addEventListener('click', function (e) { e.stopPropagation(); ctxOpen(); });
    D.ctx.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    document.body.append(D.ctx);
  }
  function msg(t, kind) {
    if (!D) return;
    if (!t) { D.msg.hidden = true; D.msg.textContent = ''; return; }
    D.msg.hidden = false; D.msg.textContent = t; D.msg.className = 'ec-msg' + (kind ? ' ' + kind : '');
  }
  function open(tab) {
    build(); if (tab) E.tab = tab;
    var c = core(); if (c && c.closePanel) c.closePanel();
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) { /* ignore */ } }
    D.root.hidden = false; msg(''); paint();
    if (!signedIn()) msg(isMock() ? 'Demo: sign in first (top right) to buy anything.' : 'Sign in with Google to buy cars and homes.', '');
    else if (E.offline) msg('The shops are not open yet: the Season 1 economy is still being set up. Check back soon!', 'err');
    var t = D.tabs.querySelector('[aria-selected="true"]'); if (t) t.focus({preventScroll: true});
  }
  function close() { if (D) { D.root.hidden = true; hideAsk(); } }
  function hideAsk() { if (D && D.ask) { D.ask.hidden = true; D.ask.textContent = ''; } }

  /* confirm: o = {title, rows: [[label, value]], total, hint, note, colours: bool, ok, go(colour)} */
  function ask(o) {
    build(); D.ask.textContent = '';
    var card = el('div', 'ec-askc');
    card.append(el('h3', null, o.title));
    if (o.sub) card.append(el('p', 'ec-sub', o.sub));
    var colour = o.colours ? PALETTE[0] : null;
    if (o.colours) {
      var lab = el('p', 'ec-lab', 'Paint colour'), sw = el('div', 'ec-sw'); sw.setAttribute('role', 'radiogroup'); sw.setAttribute('aria-label', 'Paint colour');
      PALETTE.forEach(function (hex, i) {
        var b = el('button', 'ec-swb'); b.type = 'button'; b.style.background = hex; b.setAttribute('role', 'radio');
        b.setAttribute('aria-label', PNAMES[i]); b.title = PNAMES[i]; b.setAttribute('aria-checked', String(i === 0));
        b.addEventListener('click', function () { colour = hex; sw.querySelectorAll('.ec-swb').forEach(function (q) { q.setAttribute('aria-checked', String(q === b)); }); });
        sw.append(b);
      });
      card.append(lab, sw);
    }
    var dl = el('dl', 'ec-rows');
    (o.rows || []).forEach(function (r) { dl.append(el('dt', null, r[0]), el('dd', r[2] || null, r[1])); });
    if (o.total != null) { dl.append(el('dt', 'ec-tot', o.totalLabel || 'Total'), el('dd', 'ec-tot', tc(o.total))); }
    card.append(dl);
    if (o.hint) card.append(el('p', 'ec-hint', o.hint));
    var after = o.total != null && o.total > 0 ? balance() - o.total : null;
    if (after != null) card.append(el('p', 'ec-after' + (after < 0 ? ' neg' : ''), after < 0 ? 'You need ' + tc(-after) + ' more.' : 'Balance after: ' + tc(after)));
    if (o.note) card.append(el('p', 'ec-note', o.note));
    var row = el('div', 'ec-row'), no = el('button', 'ec-cancel', 'Cancel'), go = el('button', 'ec-go', o.ok || 'Confirm');
    no.type = go.type = 'button';
    go.disabled = (after != null && after < 0) || !signedIn();
    no.addEventListener('click', hideAsk);
    go.addEventListener('click', function () { hideAsk(); o.go(colour); });
    row.append(no, go); card.append(row);
    D.ask.append(card); D.ask.hidden = false; go.disabled ? no.focus() : go.focus();
  }

  function badge(text, cls) { return el('span', 'ec-badge' + (cls ? ' ' + cls : ''), text); }
  function carIcon(colour) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 64 28'); s.setAttribute('width', '64'); s.setAttribute('height', '28'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'ec-car');
    s.innerHTML = '<path d="M4 20c0-4 2-6 8-7l9-6c3-2 6-3 10-3h7c4 0 7 2 10 5l4 4c6 1 8 3 8 7v2H4z" fill="' + (colour || '#9aa3ad') + '" stroke="rgba(0,0,0,.35)"/><path d="M24 9h10v5H18zM37 9h4c2 0 4 2 5 5h-9z" fill="#bfe0ff" opacity=".8"/><circle cx="16" cy="22" r="5" fill="#1b1d22"/><circle cx="48" cy="22" r="5" fill="#1b1d22"/><circle cx="16" cy="22" r="2" fill="#9aa3ad"/><circle cx="48" cy="22" r="2" fill="#9aa3ad"/>';
    return s;
  }
  function carRow(name, sub, spec, badges, price, priceSub, btnText, btnFn, disabled, colour) {
    var li = el('li', 'ec-item'), ic = carIcon(colour), t = el('div', 'ec-it');
    var nm = el('b', null, name); t.append(nm);
    if (badges && badges.length) { var bs = el('span', 'ec-bs'); badges.forEach(function (b) { bs.append(b); }); t.append(bs); }
    if (sub) t.append(el('small', null, sub));
    if (spec) t.append(el('small', 'ec-spec', spec));
    var pr = el('div', 'ec-pr'); pr.append(el('b', null, price)); if (priceSub) pr.append(el('small', null, priceSub));
    var b = el('button', 'ec-buy', btnText); b.type = 'button'; b.disabled = !!disabled || E.busy;
    b.setAttribute('aria-label', btnText + ' ' + name); b.addEventListener('click', btnFn);
    pr.append(b);
    li.append(ic, t, pr); return li;
  }

  function paint() {
    if (!D || D.root.hidden) { paintCtx(); return; }
    var c = core();
    D.bal.textContent = signedIn() ? tc(balance()) : '';
    D.tabs.querySelectorAll('.ec-tab').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === E.tab)); b.tabIndex = b.dataset.tab === E.tab ? 0 : -1; });
    D.title.textContent = {new: 'Dealership', used: 'Used car lot', garage: 'My garage', home: 'Homes', wallet: 'Wallet'}[E.tab];
    D.body.textContent = '';
    if (!c) return;
    if (!E.ready && !isMock()) {
      D.body.append(el('p', 'ec-empty', E.offline ? 'The shops open soon.' : signedIn() ? 'Loading…' : 'Sign in to see the shops.'));
      if (!signedIn() || E.offline) return;
    }
    ({new: paintNew, used: paintUsed, garage: paintGarage, home: paintHomes, wallet: paintWallet})[E.tab]();
  }
  function intro(t) { D.body.append(el('p', 'ec-intro', t)); }
  function paintNew() {
    intro('New cars at the Season 1 price. Registration + plates (3%, min 40 TC) is added to every purchase. No loans: pay in full.');
    var ul = el('ul', 'ec-list');
    E.cars.filter(function (c) { return c.sale === 'new'; }).forEach(function (car) {
      var fee = regFee(car.price), tot = car.price + fee;
      ul.append(carRow(car.name, car.ref_label && car.ref_label !== car.name ? 'Priced as: ' + car.ref_label : '', specLine(car.glb), [badge(CLS[car.cls] || car.cls)],
        tc(car.price), '+ ' + tc(fee) + ' reg. · ' + daysHint(tot), 'Buy', function () { askBuy(car, 'New', car.price); }, false, car.paintable ? null : '#c9c3b5'));
    });
    D.body.append(ul);
    D.body.append(el('h3', 'ec-h3', 'City auctions · later this season'));
    intro('Hypercars are sold only at city auctions, in numbered units. Reserve prices:');
    var ua = el('ul', 'ec-list');
    E.cars.filter(function (c) { return c.sale === 'auction'; }).forEach(function (car) {
      ua.append(carRow(car.name, (car.units_s1 || 1) + (car.units_s1 === 1 ? ' unit' : ' units') + ' in Season 1', specLine(car.glb), [badge('Auction', 'hot')],
        tc(car.price), daysHint(car.price), 'Soon', function () {}, true));
    });
    D.body.append(ua);
  }
  function paintUsed() {
    intro('Today\'s used lot (' + lisbonToday() + ', Lisbon). The stock changes every day and is the same for everyone. Price = list price × condition.');
    var ul = el('ul', 'ec-list');
    E.lot.forEach(function (u) {
      var car = carBy(u.glb) || {glb: u.glb, name: u.name, ref_label: '', paintable: u.paintable, cls: u.cls};
      var fee = regFee(u.price);
      ul.append(carRow(car.name, COND_NOTE[u.condition] + ' · list ' + tc(u.ref_price), specLine(u.glb),
        [badge(u.condition, 'c-' + u.condition.toLowerCase()), badge(CLS[car.cls] || car.cls)],
        tc(u.price), '+ ' + tc(fee) + ' reg. · ' + daysHint(u.price + fee), 'Buy', function () { askBuy(car, u.condition, u.price); }));
    });
    if (!E.lot.length) ul.append(el('li', 'ec-empty', 'The lot is empty today.'));
    D.body.append(ul);
  }
  function askBuy(car, cond, price) {
    var fee = regFee(price), lim = carLimit();
    var note = E.mine.length >= lim ? 'Your garage is full (' + E.mine.length + ' of ' + lim + ' spaces). Sell a car or move to a home with a bigger garage first.' : null;
    ask({title: 'Buy the ' + car.name + '?', sub: cond === 'New' ? 'New, from the dealership' : cond + ' condition, from the used lot',
      colours: car.paintable && signedIn(), rows: [['Price', tc(price)], ['Registration + plates', tc(fee)]], total: price + fee,
      hint: daysHint(price + fee) + '.', note: note || (car.paintable ? null : 'This model keeps its factory paint.'), ok: 'Buy for ' + tc(price + fee),
      go: function (colour) { if (note) { msg(note, 'err'); return; } buyCar(car, cond, colour, price); }});
  }
  function paintGarage() {
    var lim = carLimit();
    intro('Cars you own: ' + E.mine.length + ' of ' + lim + ' spaces (' + (E.home ? 'your home\'s garage + ' : '') + E.cfg.street_parking_spots + ' street spot). The dealer buys any car back at its fair used value.');
    var ul = el('ul', 'ec-list');
    E.mine.forEach(function (c) {
      ul.append(carRow(c.name, (c.condition === 'New' ? 'Bought new' : 'Bought used (' + c.condition + ')') + ' for ' + tc(c.price_paid) + ' · ' + kmmi(c.km), specLine(c.glb),
        [badge(c.condition, 'c-' + String(c.condition).toLowerCase())], tc(c.sell_value), 'dealer offer', 'Sell', function () {
          ask({title: 'Sell the ' + c.name + '?', sub: 'The dealer pays its fair used value.', rows: [['You paid', tc(c.price_paid)], ['Dealer offer', tc(c.sell_value), 'pos']],
            note: 'The car leaves your garage for good.', ok: 'Sell for ' + tc(c.sell_value), go: function () { sellCar(c); }});
        }, false, c.colour || '#c9c3b5'));
    });
    if (!E.mine.length) {
      ul.append(el('li', 'ec-empty', 'No cars yet. The cheapest first car is on the used lot (from 780 TC + registration).'));
    }
    D.body.append(ul);
    var b = el('button', 'ec-more', 'Go to the dealership'); b.type = 'button'; b.addEventListener('click', function () { E.tab = E.mine.length ? 'new' : 'used'; paint(); });
    D.body.append(b);
  }
  function paintHomes() {
    var cur = E.home && houseBy(E.home.house_code);
    var box = el('div', 'ec-cur');
    if (cur) {
      box.append(el('h3', null, (E.home.tenure === 'own' ? 'You own: ' : 'You rent: ') + cur.name));
      if (E.home.tenure === 'rent') {
        box.append(el('p', null, tc(cur.rent_day) + ' a day, collected with your daily salary (also for days you do not play). Deposit held: ' + tc(E.home.deposit) + '. Paid through ' + (E.home.paid_through || '–') + '.'));
        var lv = el('button', 'ec-link', 'Move out (deposit back)'); lv.type = 'button';
        lv.addEventListener('click', function () { ask({title: 'Move out of the ' + cur.name + '?', rows: [['Deposit back', tc(E.home.deposit), 'pos']], note: 'Any rent still owed comes out of the deposit.', ok: 'Move out', go: leaveHome}); });
        box.append(lv);
      } else {
        var v = Math.floor((E.home.price_paid || 0) * E.cfg.house_buyback);
        box.append(el('p', null, 'No rent. Garage: ' + cur.garage_slots + ' car' + (cur.garage_slots === 1 ? '' : 's') + '.'));
        var sl = el('button', 'ec-link', 'Sell to the city (' + tc(v) + ')'); sl.type = 'button';
        sl.addEventListener('click', function () { ask({title: 'Sell the ' + cur.name + '?', rows: [['You paid', tc(E.home.price_paid)], ['City pays', tc(v), 'pos']], ok: 'Sell for ' + tc(v), go: sellHouse}); });
        box.append(sl);
      }
    } else {
      box.append(el('h3', null, 'No home yet'), el('p', null, 'You sleep at the shelter. Rent a room or a flat to get a garage space and a place of your own.'));
    }
    D.body.append(box);
    var ul = el('ul', 'ec-list');
    E.houses.forEach(function (h) {
      var li = el('li', 'ec-item ec-house'), t = el('div', 'ec-it');
      t.append(el('b', null, h.name));
      t.append(el('small', null, 'Garage: ' + (h.garage_slots ? h.garage_slots + ' car' + (h.garage_slots === 1 ? '' : 's') : 'none') + ' · you may own ' + (h.garage_slots + E.cfg.street_parking_spots) + ' car' + (h.garage_slots + E.cfg.street_parking_spots === 1 ? '' : 's')));
      var pr = el('div', 'ec-pr ec-pr2'), mine = E.home && E.home.house_code === h.code;
      if (h.rent_day != null) {
        var dep = h.rent_day * E.cfg.rent_deposit_days;
        pr.append(el('b', null, tc(h.rent_day) + '/day'), el('small', null, 'move-in ' + tc(dep + h.rent_day)));
        var rb = el('button', 'ec-buy', mine && E.home.tenure === 'rent' ? 'Yours' : 'Rent'); rb.type = 'button';
        rb.disabled = E.busy || mine || (E.home && E.home.tenure === 'own');
        rb.setAttribute('aria-label', 'Rent the ' + h.name);
        rb.addEventListener('click', function () {
          var back = E.home && E.home.tenure === 'rent' ? E.home.deposit : 0, rows = [['Deposit (' + E.cfg.rent_deposit_days + ' days, refundable)', tc(dep)], ['First day', tc(h.rent_day)]];
          if (back) rows.push(['Old deposit back', '+' + tc(back), 'pos']);
          ask({title: 'Rent the ' + h.name + '?', rows: rows, total: dep + h.rent_day - back, hint: 'Then ' + tc(h.rent_day) + ' a day (' + Math.round(h.rent_day / (myPay() || 100) * 100) + '% of ' + (myPay() ? 'your pay' : 'junior pay') + '). 14 unpaid days = eviction, deposit kept.', ok: 'Rent', go: function () { rentHouse(h); }});
        });
        pr.append(rb);
      }
      if (h.buy_price != null) {
        pr.append(el('b', 'ec-buyp', tc(h.buy_price)), el('small', null, daysHint(h.buy_price)));
        var bb = el('button', 'ec-buy ec-buy2', mine && E.home.tenure === 'own' ? 'Yours' : 'Buy'); bb.type = 'button';
        bb.disabled = E.busy || (mine && E.home.tenure === 'own') || (E.home && E.home.tenure === 'own');
        bb.setAttribute('aria-label', 'Buy the ' + h.name);
        bb.addEventListener('click', function () {
          var back = E.home && E.home.tenure === 'rent' ? E.home.deposit : 0, rows = [['Price', tc(h.buy_price)]];
          if (back) rows.push(['Your rent deposit back', '+' + tc(back), 'pos']);
          ask({title: 'Buy the ' + h.name + '?', rows: rows, total: h.buy_price - back, hint: daysHint(h.buy_price) + '. No rent while you own it.', ok: 'Buy', go: function () { buyHouse(h); }});
        });
        pr.append(bb);
      }
      li.append(t, pr); ul.append(li);
    });
    D.body.append(ul);
  }
  function ledgerLabel(r) {
    var ref = String(r.ref || ''), k = KIND[r.kind] || 'Other', p;
    if (r.kind === 'salary') { var c = core(); return 'Salary · ' + (c ? c.jobLabel(ref.split(':')[0]) : ''); }
    if (r.kind === 'car' || r.kind === 'car_sale' || r.kind === 'fee') { p = ref.split(':'); var car = carBy(p[2]); return k + (car ? ' · ' + car.name : ''); }
    if (r.kind === 'rent' || r.kind === 'deposit' || r.kind === 'house' || r.kind === 'house_sale' || r.kind === 'refund') {
      p = ref.replace(/^(deposit|home):/, '').split(':')[0]; var h = houseBy(p); var rng = ref.split(':')[1] || '';
      var days = /\.\./.test(rng) ? rng.split('..') : null, nd = days ? Math.round((Date.parse(days[1]) - Date.parse(days[0])) / 864e5) + 1 : 0;
      return k + (h ? ' · ' + h.name : '') + (nd > 1 ? ' · ' + nd + ' days' : '');
    }
    return k;
  }
  function paintWallet() {
    var sum = el('div', 'ec-wsum'), inn = 0, out = 0;
    E.ledger.forEach(function (r) { if (r.amount > 0) inn += r.amount; else out -= r.amount; });
    var a = el('div', 'ec-wc'); a.append(el('small', null, 'Balance'), el('b', 'ec-wbal', tc(balance())));
    var b = el('div', 'ec-wc'); b.append(el('small', null, 'In (last ' + E.ledger.length + ')'), el('b', 'pos', '+' + tc(inn)));
    var c = el('div', 'ec-wc'); c.append(el('small', null, 'Out (last ' + E.ledger.length + ')'), el('b', 'neg', '-' + tc(out)));
    sum.append(a, b, c); D.body.append(sum);
    var p = myPay(), h = E.home && E.home.tenure === 'rent' && houseBy(E.home.house_code);
    if (p) intro('Daily: +' + tc(p) + ' salary' + (h ? ', -' + tc(h.rent_day) + ' rent' : '') + '. Everything you earn and spend is recorded here and can never be edited.');
    var ul = el('ul', 'ec-led');
    E.ledger.forEach(function (r) {
      var li = el('li'), sp = el('span');
      sp.append(document.createTextNode(ledgerLabel(r)), el('small', null, fmtDate(r.created_at)));
      li.append(sp, el('b', r.amount < 0 ? 'neg' : 'pos', (r.amount > 0 ? '+' : '') + tc(r.amount))); ul.append(li);
    });
    if (!E.ledger.length) ul.append(el('li', 'ec-empty', 'Nothing yet. Your first salary will show up here.'));
    D.body.append(ul);
  }

  /* ------------------------------------------------------------------ account panel (called from online.js render) */
  function panel(body) {
    var c = core(); if (!c || !signedIn()) return;
    var s = S(), j = job();
    var wrap = el('div', 'ec-pan');
    if (j) {
      var e = E.emp || {}, days = e.days_worked || 0, all = (s.jobs || []).filter(function (q) { return q.business === j.business && q.tier === j.tier + 1; })[0];
      var card = el('div', 'ec-career');
      var top = el('div', 'ec-ctop'); top.append(el('b', null, TIERS[j.tier] || 'Tier ' + j.tier), el('span', null, n0(days) + ' day' + (days === 1 ? '' : 's') + ' worked'));
      card.append(top);
      var bar = el('div', 'ec-bar'), fill = el('i');
      if (all) {
        var need = all.min_days || [0, 0, 10, 35, 70][all.tier] || 0, pct = Math.min(100, Math.round(days / Math.max(1, need) * 100));
        fill.style.width = pct + '%'; bar.append(fill); bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-valuenow', String(pct)); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100');
        bar.setAttribute('aria-label', 'Progress to ' + all.title);
        var free = Math.max(0, all.seats - (all.taken || 0));
        card.append(bar, el('small', null, 'Next: ' + all.title + ' · ' + tc(all.daily_salary) + '/day · at ' + need + ' days · ' + (free ? free + ' of ' + all.seats + ' seats free' : 'all seats taken')));
      } else {
        fill.style.width = '100%'; bar.append(fill); card.append(bar, el('small', null, 'Top of the ladder. Miss 3 days in a row and the seat goes to the next player.'));
      }
      if (j.tier >= 3) card.append(el('small', 'ec-warn', 'Managers and CEOs lose the post after 3 missed days. Collect every day.'));
      wrap.append(card);
    }
    var ev = E.events[0];
    if (ev && Date.now() - Date.parse(ev.created_at) < 3 * 864e5) {
      var d = ev.detail || {}, t = ev.kind === 'promoted' ? 'Promoted to ' + d.title + '!' : ev.kind === 'demoted' ? 'You lost your ' + (d.from_title || 'post') + ' after ' + d.missed_days + ' missed days. Now: ' + d.title + '.'
        : ev.kind === 'job_lost' ? 'You lost your ' + (d.from_title || 'job') + ' after ' + d.missed_days + ' missed days.' : ev.kind === 'evicted' ? 'You were evicted: ' + d.owed_days + ' days of rent unpaid.'
        : ev.kind === 'rent_owed' ? 'Rent owed: ' + d.owed_days + ' day' + (d.owed_days === 1 ? '' : 's') + '. It is collected with your next salary.' : '';
      if (t) wrap.append(el('p', 'ec-event ' + (ev.kind === 'promoted' ? 'ok' : 'err'), t));
    }
    var g = el('div', 'ec-quick');
    var h = E.home && houseBy(E.home.house_code);
    [['new', 'Dealership', 'Buy a car'], ['garage', 'Garage', E.mine.length + ' of ' + carLimit() + ' spaces'],
      ['home', 'Home', h ? (E.home.tenure === 'own' ? 'Own: ' : 'Rent: ') + h.name : 'No home yet'], ['wallet', 'Wallet', 'History']].forEach(function (q) {
      var b = el('button', 'ec-qb'); b.type = 'button'; b.append(el('b', null, q[1]), el('small', null, q[2]));
      b.addEventListener('click', function () { open(q[0]); }); g.append(b);
    });
    wrap.append(g);
    body.append(wrap);
  }
  function claimText(d) {
    if (!d) return 'Salary collected.';
    if (d.lost_job) return 'You lost your post after ' + d.missed_days + ' missed days. Apply for a new job.';
    var t = 'Salary collected: +' + tc(d.amount) + '.';
    if (d.rent && d.rent.rent_paid) t += ' Rent: -' + tc(d.rent.rent_paid) + (d.rent.rent_days > 1 ? ' (' + d.rent.rent_days + ' days)' : '') + '.';
    if (d.rent && d.rent.owed_days) t += ' Rent still owed: ' + d.rent.owed_days + ' day' + (d.rent.owed_days === 1 ? '' : 's') + '.';
    if (d.promoted) t += ' Promoted to ' + d.promoted.title + ' (' + tc(d.promoted.pay) + '/day)!';
    return t;
  }

  /* ------------------------------------------------------------------ 3D: the dealership room and the home garage */
  function roomKey() {
    var r = window.__ONR3, on = r && r.__on;
    return on && on.curKey ? on.curKey() : null;
  }
  var ctxKey = null;
  function paintCtx() {
    if (!D) build();
    var k = roomKey(), show = (signedIn() || isMock()) && (k === 'stand' || (k === 'home' && signedIn()));
    if (!show) { D.ctx.hidden = true; ctxKey = null; return; }
    if (k !== ctxKey) {
      ctxKey = k; D.ctx.textContent = '';
      var walking = window.MTPWalk && window.MTPWalk.active && window.MTPWalk.active();
      if (walking && !(window.matchMedia && matchMedia('(pointer:coarse)').matches)) D.ctx.append(el('kbd', null, 'B'));
      D.ctx.append(document.createTextNode(k === 'stand' ? 'Showroom · buy a car' : 'My garage'));
    }
    D.ctx.hidden = !D.root.hidden;
  }
  function ctxOpen() { var k = roomKey(); open(k === 'home' ? 'garage' : E.mine.length || balance() >= 3100 ? 'new' : 'used'); }
  /* the car shown in the home garage (build_online.py hooks home.js): the newest owned car, once the player has a home */
  function homeCar() {
    if (!E.home || !E.mine.length) return null;
    var c = E.mine[E.mine.length - 1];
    return {glb: c.glb, colour: c.colour, key: c.id + ':' + c.glb + ':' + (c.colour || '')};
  }

  function boot() {
    build();
    setInterval(paintCtx, 500);
    window.addEventListener('keydown', function (e) {
      if (e.code !== 'KeyB' || e.repeat || !D || D.ctx.hidden) return;
      var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      e.preventDefault(); ctxOpen();
    });
  }
  window.MTPEcon = {load: load, panel: panel, open: open, close: close, label: ledgerLabel, claimText: claimText, onMockClaim: onMockClaim,
    homeCar: homeCar, money: tc, state: function () { return E; }};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
