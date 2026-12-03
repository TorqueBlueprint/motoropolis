/* Motoropolis Online, phase 1: Google sign-in + YouTube channel link, wallet, junior jobs, daily salary.
   Injected by tools/build_online.py as a second classic <script> after the city script.
   Sign-in runs on our own origin with Google Identity Services (GIS), so Google's screens name torqueblueprint.com
   and the OAuth client needs no redirect URI:
     step 1  GIS "Sign in with Google" button -> ID token (with a nonce) -> supabase signInWithIdToken
     step 2  "Link my YouTube channel" -> GIS token client popup (youtube.readonly) -> access token -> edge function
             link-youtube (reads the channel once). The access token is never stored.
   All money moves on the server (Supabase RPCs apply_job / claim_salary, edge function link-youtube);
   the page only reads the signed-in user's own rows (RLS). ?mock=1 renders the two-step UI with fake local data
   and makes no network calls (Google or Supabase); &mockstate=unlinked|expired|linked starts further along. */
(function () {
  'use strict';
  // ======================================================================================================
  // OWNER: the PUBLIC client id of the Google OAuth "Web application" client (ends in .apps.googleusercontent.com).
  // Not a secret. If this is left as 'GOOGLE_CLIENT_ID_HERE', the sign-in button says sign-in is not configured.
  var GOOGLE_CLIENT_ID = '71010951887-0e83cd2b3r39bn6qalee9c6irj882a45.apps.googleusercontent.com';
  // ======================================================================================================
  var SB_URL = 'https://bxjitnmvmjbampgyrsxf.supabase.co';
  // public anon key (safe in client code: Row Level Security decides what it can read; it cannot move money)
  var SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ4aml0bm12bWpiYW1wZ3lyc3hmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4ODI4ODcsImV4cCI6MjExMTQ1ODg4N30.n4Zp4aOWve9Vv-fndRAXEB-EvO4izIjpxVB6aMLA9lE';
  var SB_LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
  var YT_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
  var GIS_SRC = 'https://accounts.google.com/gsi/client';
  var CONFIGURED = GOOGLE_CLIENT_ID !== 'GOOGLE_CLIENT_ID_HERE' && /\.apps\.googleusercontent\.com$/.test(GOOGLE_CLIENT_ID);
  var qs = new URLSearchParams(location.search);
  var MOCK = qs.get('mock') === '1';
  var FREE = qs.get('tp') === '1';   /* TEST ONLY: guests can walk the city without signing in (walk.js) */
  var NOT_OPEN = 'Sign-in is not open yet: the Mayor is still setting it up. Check back soon!';
  var GIS_FAIL = 'Could not load Google sign-in. Check your connection (or an ad/script blocker) and reload the page.';

  var PLACES = {oficina: 'Repair shop', stand: 'Car dealership', inspecao: 'Inspection centre', reboques: 'Tow company',
    pneus: 'Tyre shop', fabrica: 'Car factory', taxi: 'Taxi rank', bus: 'Bus depot', pecas: 'Parts store',
    sucata: 'Scrapyard', lavagem: 'Car wash', bomba: 'Gas station', market: 'Supermarket', sanit: 'City sanitation',
    parque: 'Parking garage', news: 'Newspaper'};

  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function money(n) { n = Number(n) || 0; return (n < 0 ? '-' : '') + Math.abs(n).toLocaleString('en-US') + ' TC'; }   /* TorqueCoins */
  function lisbonParts(d) {
    var f = new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'});
    var o = {}; f.formatToParts(d || new Date()).forEach(function (p) { o[p.type] = p.value; }); return o;
  }
  function lisbonToday() { var p = lisbonParts(); return p.year + '-' + p.month + '-' + p.day; }
  function untilNextDay() {
    var p = lisbonParts(), s = 86400 - ((+p.hour) * 3600 + (+p.minute) * 60 + (+p.second));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h > 0 ? h + 'h ' + m + 'm' : Math.max(1, m) + 'm';
  }
  function fmtDate(iso) {
    try { return new Date(iso).toLocaleString('en-GB', {timeZone: 'Europe/Lisbon', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}); } catch (e) { return ''; }
  }
  function safeImg(url) { return typeof url === 'string' && /^https:\/\//.test(url) ? url : ''; }
  function initials(s) { return (String(s || '?').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2) || '?').toUpperCase(); }

  // ---------------------------------------------------------------- state
  var S = {ready: false, user: null, profile: null, balance: 0, job: null, ledger: [], claimedToday: false, jobs: [], busy: false, token: null};
  var sb = null;

  function mockState(mode) {
    var today = lisbonToday();
    S.jobs = [
      ['oficina.mechanic', 'oficina', 'Mechanic', 130, 30, 12], ['stand.salesman', 'stand', 'Car Salesman', 120, 10, 10],
      ['inspecao.inspector', 'inspecao', 'Inspector', 125, 10, 3], ['reboques.driver', 'reboques', 'Tow Truck Driver', 125, 15, 6],
      ['pneus.technician', 'pneus', 'Tire Technician', 110, 15, 2], ['lavagem.attendant', 'lavagem', 'Wash Attendant', 90, 10, 4],
      ['bomba.fuel', 'bomba', 'Fuel Attendant', 90, 5, 1], ['parque.attendant', 'parque', 'Parking Attendant', 85, 5, 0],
      ['oficina.senior', 'oficina', 'Senior Mechanic', 200, 18, 7, 2, 10], ['oficina.manager', 'oficina', 'Workshop Manager', 325, 5, 2, 3, 35],
      ['oficina.ceo', 'oficina', 'Workshop CEO', 560, 1, 0, 4, 70]
    ].map(function (r) { return {code: r[0], business: r[1], title: r[2], tier: r[6] || 1, daily_salary: r[3], seats: r[4], taken: r[5], min_days: r[7] || 0}; });
    S.ready = true; S.mockDay = today; S.claimedToday = false;
    if (mode !== 'unlinked' && mode !== 'expired' && mode !== 'linked') { S.user = null; S.profile = null; S.balance = 0; S.job = null; S.ledger = []; return; }
    S.user = {id: 'mock', email: 'demo.driver@example.com'};
    if (mode === 'unlinked') { S.profile = {yt_title: null, avatar_url: '', founder: false, yt_refreshed_at: null}; S.balance = 0; S.job = null; S.ledger = []; return; }
    S.profile = mode === 'expired' ? {yt_title: null, avatar_url: '', founder: false, yt_refreshed_at: new Date(Date.now() - 31 * 864e5).toISOString()}
      : {yt_title: 'Demo Driver', avatar_url: '', founder: false, yt_refreshed_at: new Date(Date.now() - 2 * 864e5).toISOString()};
    S.job = {job_code: 'oficina.mechanic', since: new Date(Date.now() - 3 * 864e5).toISOString()};
    S.ledger = [3, 2, 1].map(function (d) {
      var t = new Date(Date.now() - d * 864e5); return {amount: 130, kind: 'salary', ref: 'oficina.mechanic:' + t.toISOString().slice(0, 10), created_at: t.toISOString()};
    }).reverse();
    S.balance = 390;
  }
  function mockSignIn() {
    mockState('unlinked'); render(); openPanel();
    say('Demo: signed in as a new player (no Google window in demo mode). Step 2: link your YouTube channel.', 'ok');
  }

  // ---------------------------------------------------------------- Google Identity Services
  var G = {state: 'idle', raw: ''}; // idle | loading | ready | failed
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function newNonce() { // raw nonce goes to Supabase, its sha256 (hex) to Google; Supabase compares the two
    var a = new Uint8Array(32); crypto.getRandomValues(a); var raw = hex(a.buffer);
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)).then(function (h) { return {raw: raw, hashed: hex(h)}; });
  }
  function gisInit() { // a nonce is single use: called on load and again after every sign-in attempt
    return newNonce().then(function (n) {
      G.raw = n.raw;
      google.accounts.id.initialize({client_id: GOOGLE_CLIENT_ID, callback: onCredential, nonce: n.hashed,
        auto_select: false, cancel_on_tap_outside: true, context: 'signin', ux_mode: 'popup', itp_support: true});
    }); // no google.accounts.id.prompt(): no One Tap, sign-in only from the button
  }
  function loadGis() {
    if (MOCK || !CONFIGURED || G.state !== 'idle') return;
    G.state = 'loading';
    var s = document.createElement('script'); s.src = GIS_SRC; s.async = true; s.defer = true;
    s.onload = function () {
      if (!window.google || !google.accounts || !google.accounts.id || !window.crypto || !crypto.subtle) { G.state = 'failed'; render(); return; }
      gisInit().then(function () { G.state = 'ready'; render(); }, function () { G.state = 'failed'; render(); });
    };
    s.onerror = function () { G.state = 'failed'; render(); };
    document.head.appendChild(s);
  }

  // ---------------------------------------------------------------- UI
  var panel, body, msgEl, top;
  function say(text, kind) {
    if (!msgEl) return;
    if (!text) { msgEl.hidden = true; msgEl.textContent = ''; return; }
    msgEl.hidden = false; msgEl.textContent = text; msgEl.className = 'on-msg' + (kind ? ' ' + kind : '');
  }
  function openPanel() { panel.hidden = false; render(); var x = $('onClose'); if (x) x.focus({preventScroll: true}); }
  function closePanel() { panel.hidden = true; }

  function ytIcon() {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '22'); s.setAttribute('height', '22'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<rect x="1.5" y="5" width="21" height="14" rx="4" fill="currentColor"/><path d="m10 9 5 3-5 3z" fill="#fff"/>';
    return s;
  }
  function gIcon() {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 48 48'); s.setAttribute('width', '20'); s.setAttribute('height', '20'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>';
    return s;
  }
  // step 1: the official GIS button when it is loaded; otherwise a look-alike that explains what is wrong (or, in demo mode, fakes it)
  function signInButton(where) {
    var small = where === 'top' && window.matchMedia && matchMedia('(max-width:700px)').matches;
    var box = el('div', 'on-gsi' + (where === 'top' ? ' on-gsi-top' : ''));
    if (!MOCK && CONFIGURED && G.state === 'ready') {
      try {
        google.accounts.id.renderButton(box, {type: 'standard', theme: 'outline', size: small ? 'medium' : 'large',
          text: small ? 'signin' : 'signin_with', shape: 'rectangular', logo_alignment: 'left', locale: 'en',
          width: where === 'top' ? undefined : Math.max(200, Math.min(360, (window.innerWidth || 400) - 64))});
        return box;
      } catch (e) { G.state = 'failed'; }
    }
    var b = el('button', 'on-btn on-gbtn'); b.type = 'button';
    b.append(gIcon(), el('span', null, small ? 'Sign in' : 'Sign in with Google'));
    b.addEventListener('click', signIn);
    box.append(b); return box;
  }
  function linkButton(label) {
    var b = el('button', 'on-btn on-link-yt'); b.type = 'button'; b.id = 'onLinkYt';
    b.append(ytIcon(), el('span', null, label)); b.disabled = S.busy;
    b.addEventListener('click', linkYouTube); return b;
  }
  function avatar(cls, url, name) {
    var u = safeImg(url);
    if (u) { var i = el('img', cls); i.src = u; i.alt = ''; i.referrerPolicy = 'no-referrer'; i.width = 52; i.height = 52; return i; }
    var d = el('span', (cls ? cls + ' ' : '') + 'on-ini', initials(name)); d.setAttribute('aria-hidden', 'true'); return d;
  }
  function renderTop() {
    top.textContent = '';
    if (S.user) {
      var b = el('button', 'on-btn on-chip'); b.type = 'button'; b.setAttribute('aria-haspopup', 'dialog');
      b.setAttribute('aria-label', 'My account');
      var name = S.profile && (S.profile.yt_title || S.profile.display_name) || 'My account';
      b.append(avatar('', S.profile && S.profile.avatar_url, name), el('b', null, money(S.balance)));
      b.addEventListener('click', function () { panel.hidden ? openPanel() : closePanel(); });
      top.append(playButton('top'), b);
    } else { if (MOCK || FREE) top.append(playButton('top')); top.append(signInButton('top')); }
  }
  // on-foot play mode (walk.js): signed-in players, and everyone in demo mode (?mock=1)
  function playButton(where) {
    var b = el('button', 'on-btn on-play' + (where === 'top' ? ' on-play-top' : ''), where === 'top' ? 'Enter the city' : 'Enter the city on foot');
    b.type = 'button';
    b.addEventListener('click', function () { closePanel(); if (window.MTPWalk) window.MTPWalk.start(); });
    return b;
  }
  function jobByCode(c) { for (var i = 0; i < S.jobs.length; i++) if (S.jobs[i].code === c) return S.jobs[i]; return null; }
  function jobLabel(code) { var j = jobByCode(code); return j ? j.title : String(code || '').split('.').pop(); }

  function render() {
    renderTop();
    if (!body) return;
    body.textContent = '';
    if (!S.ready) { body.append(el('p', 'on-empty', 'Loading your account…')); return; }
    if (!S.user) {
      var sec = el('div', 'on-sec');
      sec.append(el('h3', null, 'Season 1 is open'), el('p', null, 'Everyone starts equal: 0 TC, no house, no job. Two quick steps to open your wallet:'));
      var s1 = el('div', 'on-step on-step-now');
      s1.append(el('span', 'on-stepn', '1'), el('div', 'on-stept'));
      s1.lastChild.append(el('b', null, 'Sign in with Google'), el('small', null, 'Creates your account. Google shares your name, email and picture.'));
      var s2 = el('div', 'on-step');
      s2.append(el('span', 'on-stepn', '2'), el('div', 'on-stept'));
      s2.lastChild.append(el('b', null, 'Link your YouTube channel'), el('small', null, 'After sign-in. Read-only: we read your channel name and picture once.'));
      sec.append(s1, signInButton('panel'), s2);
      var ol = el('ol', 'on-steps'); ol.start = 3;
      ['Pick a junior job in the city.', 'Collect your salary once a day.'].forEach(function (t) { ol.append(el('li', null, t)); });
      sec.append(ol); body.append(sec); return;
    }
    var p = S.profile || {}, name = p.yt_title || p.display_name || 'New resident';
    var me = el('div', 'on-me'), tx = el('div');
    var nb = el('b', null, name); if (p.founder) nb.append(el('span', 'on-badge', 'Founder'));
    var st = el('small', null, p.yt_title ? 'Season 1 resident' : 'YouTube channel not linked yet');
    if (p.yt_title) {
      var rf = el('button', 'on-link on-refresh', 'Refresh channel'); rf.type = 'button'; rf.disabled = S.busy;
      rf.title = 'Read your YouTube channel name and picture again'; rf.addEventListener('click', linkYouTube);
      st.append(document.createTextNode(' · '), rf);
    }
    tx.append(nb, st);
    me.append(avatar('', p.avatar_url, name), tx); body.append(me);
    if (!p.yt_title) { // step 2 (new account, or title/picture cleared by the 30-day rule)
      var lk = el('div', 'on-linkcard'), again = !!p.yt_refreshed_at;
      lk.append(el('h3', null, again ? 'Link your YouTube channel again' : 'Step 2 · Link your YouTube channel'),
        el('p', null, again ? 'Link your YouTube channel again to show your name. We remove your channel name and picture after 30 days without a refresh.'
          : 'Show your channel name and picture in the city. Google asks for read-only access ("View your YouTube account"); we read your channel once and do not keep the access token.'),
        linkButton(again ? 'Link my channel again' : 'Link my YouTube channel'));
      body.append(lk);
    }

    var grid = el('div', 'on-grid');
    var c1 = el('div', 'on-card'); c1.append(el('h3', null, 'Balance'), el('div', 'on-bal', money(S.balance)));
    var c2 = el('div', 'on-card'); c2.append(el('h3', null, 'Job'));
    var cur = S.job && jobByCode(S.job.job_code);
    if (S.job) {
      var jn = el('div', 'on-jobnow', jobLabel(S.job.job_code));
      jn.append(el('small', null, (cur ? (PLACES[cur.business] || cur.business) + ' · ' + money(cur.daily_salary) + '/day' : 'Junior')));
      c2.append(jn);
    } else c2.append(el('div', 'on-jobnow', 'Unemployed', null), el('small', 'on-empty', 'Find a job below'));
    grid.append(c1, c2); body.append(grid);

    var pay = el('button', 'on-btn on-pay'); pay.type = 'button'; pay.id = 'onPay';
    if (!S.job) { pay.disabled = true; pay.textContent = 'Get a job to earn a salary'; }
    else if (S.claimedToday) { pay.disabled = true; pay.textContent = 'Collected · next salary in ' + untilNextDay(); }
    else { pay.textContent = "Collect today's salary" + (cur ? ' · ' + money(cur.daily_salary) : ''); }
    if (S.busy) pay.disabled = true;
    pay.addEventListener('click', claim); body.append(pay);
    body.append(playButton('panel'));
    if (window.MTPEcon) window.MTPEcon.panel(body);   /* econ.js: career ladder, dealership, garage, home, wallet */
    if (window.MTPItems && window.MTPItems.panel) { var ip = window.MTPItems.panel(); if (ip) body.append(ip); } /* items.js: Food & drink, inventory */

    var js = el('div', 'on-sec');
    js.append(el('h3', null, S.job ? 'Junior jobs' : 'Unemployed — find a job'));
    js.append(el('p', null, S.job ? 'You can hold one job at a time. Quit yours to switch.' : 'Junior jobs are open to everyone. Pick one with a free seat.'));
    var ul = el('ul', 'on-jobs'), open = S.jobs.filter(function (j) { return j.tier === 1 && j.seats > 0; });
    open.forEach(function (j) {
      var free = Math.max(0, j.seats - (j.taken || 0)), li = el('li', 'on-job'), t = el('div', 'on-jt');
      t.append(el('b', null, j.title), el('small', null, (PLACES[j.business] || j.business) + ' · ' + (free ? free + ' of ' + j.seats + ' seats free' : 'Full')));
      var a = el('button', null, S.job && S.job.job_code === j.code ? 'Yours' : free ? 'Apply' : 'Full'); a.type = 'button';
      a.disabled = !!S.job || !free || S.busy;
      a.setAttribute('aria-label', 'Apply for ' + j.title);
      a.addEventListener('click', function () { apply(j.code); });
      li.append(t, el('span', 'on-sal', money(j.daily_salary) + '/day'), a); ul.append(li);
    });
    if (!open.length) ul.append(el('li', 'on-empty', 'No jobs listed right now.'));
    js.append(ul); body.append(js);

    var ls = el('div', 'on-sec'); ls.append(el('h3', null, 'History'));
    if (window.MTPEcon) { var wl = el('button', 'on-link', 'Full wallet history'); wl.type = 'button'; wl.addEventListener('click', function () { window.MTPEcon.open('wallet'); }); ls.append(wl); }
    var led = el('ul', 'on-led');
    S.ledger.slice(0, 10).forEach(function (r) {
      var li = el('li'), sp = el('span'), lbl = window.MTPEcon ? window.MTPEcon.label(r) : r.kind === 'salary' ? 'Salary · ' + jobLabel(String(r.ref || '').split(':')[0]) : r.kind === 'signup' ? 'Welcome bonus' : r.kind === 'purchase' ? 'Purchase' : 'Adjustment';
      sp.append(document.createTextNode(lbl), el('small', null, fmtDate(r.created_at)));
      li.append(sp, el('b', r.amount < 0 ? 'neg' : '', (r.amount > 0 ? '+' : '') + money(r.amount))); led.append(li);
    });
    if (!S.ledger.length) led.append(el('li', 'on-empty', 'Nothing yet. Your first salary will show up here.'));
    ls.append(led); body.append(ls);

    var ft = el('div', 'on-foot');
    if (S.job) { var q = el('button', 'on-link on-quit', 'Quit my job'); q.type = 'button'; q.disabled = S.busy; q.addEventListener('click', quit); ft.append(q); }
    else ft.append(el('span'));
    var so = el('button', 'on-link', 'Sign out'); so.type = 'button'; so.addEventListener('click', signOut); ft.append(so);
    body.append(ft);
  }

  // ---------------------------------------------------------------- server
  function errText(e) {
    var m = (e && (e.message || e.error_description || e.error)) || String(e || 'Something went wrong');
    return m.charAt(0).toUpperCase() + m.slice(1) + (/[.!?]$/.test(m) ? '' : '.');
  }
  function loadLib() {
    if (sb) return Promise.resolve(sb);
    return import(SB_LIB).then(function (m) {
      // no redirect any more (sign-in is an ID token from Google Identity Services), so nothing to read from the URL
      sb = m.createClient(SB_URL, SB_KEY, {auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: false}});
      return sb;
    });
  }
  function refresh() {
    if (MOCK) { if (window.MTPEcon) window.MTPEcon.load(); render(); return Promise.resolve(true); }
    if (!S.user) { S.ready = true; render(); return Promise.resolve(true); }
    return Promise.all([
      sb.from('profiles').select('*').maybeSingle(), // * so it works with or without yt_refreshed_at (migration 0004)
      sb.from('wallets').select('balance').maybeSingle(),
      sb.from('employment').select('job_code,since').maybeSingle(),
      sb.from('ledger').select('amount,kind,ref,created_at').order('created_at', {ascending: false}).order('id', {ascending: false}).limit(10),
      sb.from('salary_claims').select('day').eq('day', lisbonToday()).maybeSingle(),
      sb.from('job_catalog').select('*').gt('seats', 0).order('daily_salary', {ascending: false}).order('title')
    ]).then(function (r) {
      var bad = r.filter(function (x) { return x.error; })[0]; if (bad) throw bad.error;
      S.profile = r[0].data; S.balance = r[1].data ? r[1].data.balance : 0; S.job = r[2].data;
      S.ledger = r[3].data || []; S.claimedToday = !!r[4].data; S.jobs = r[5].data || []; S.ready = true; render(); return true;
    }).then(function (ok) {   /* then the economy rows (econ.js), and draw again with them */
      return ok && window.MTPEcon ? window.MTPEcon.load().then(function () { render(); return ok; }) : ok;
    }).catch(function (e) { S.ready = true; render(); say('Could not load your account. ' + errText(e), 'err'); return false; });
  }

  // the look-alike button (shown only when the GIS button can't be): demo sign-in, or a friendly reason
  function signIn() {
    if (MOCK) { mockSignIn(); return; }
    openPanel();
    if (!CONFIGURED) say(NOT_OPEN, 'err');
    else if (G.state === 'failed') say(GIS_FAIL, 'err');
    else { say('Google sign-in is still loading. Try again in a moment.', ''); loadGis(); }
  }
  // step 1 result: Google's ID token -> Supabase session
  function onCredential(resp) {
    var raw = G.raw;
    openPanel();
    if (!resp || !resp.credential) { say('Google sign-in did not finish. Try again.', 'err'); return; }
    say('Signing you in…', '');
    loadLib().then(function () {
      return sb.auth.signInWithIdToken({provider: 'google', token: resp.credential, nonce: raw});
    }).then(function (res) {
      if (res.error) throw res.error;
      S.user = res.data && res.data.user || null; S.token = res.data && res.data.session ? res.data.session.access_token : S.token;
      S.ready = false; render(); return refresh();
    }).then(function (ok) {
      if (ok && S.user) say(S.profile && S.profile.yt_title ? 'Welcome back, ' + S.profile.yt_title + '!' : 'Signed in. Step 2: link your YouTube channel to show your name in the city.', 'ok');
    }).catch(function (e) {
      var m = errText(e);
      say(/provider is not enabled|unsupported provider/i.test(m) ? NOT_OPEN : 'Sign-in failed. ' + m, 'err');
    }).then(function () { if (G.state === 'ready') gisInit().then(render, function () {}); });
  }
  // step 2: a separate user click opens Google's popup for youtube.readonly; the token goes straight to link-youtube
  function linkYouTube() {
    if (S.busy) return;
    if (MOCK) {
      if (!S.profile) return;
      S.profile.yt_title = 'Demo Driver'; S.profile.yt_refreshed_at = new Date().toISOString(); render();
      say('Demo: YouTube channel linked as "Demo Driver" (no Google window in demo mode).', 'ok'); return;
    }
    if (!S.user || !sb) return;
    if (G.state !== 'ready' || !google.accounts.oauth2) { say(!CONFIGURED ? NOT_OPEN : G.state === 'failed' ? GIS_FAIL : 'Google sign-in is still loading. Try again in a moment.', 'err'); loadGis(); return; }
    var cfg = {client_id: GOOGLE_CLIENT_ID, scope: YT_SCOPE, callback: onToken, error_callback: onTokenErr};
    if (S.user.email) cfg.hint = S.user.email;
    try {
      say('Opening Google… allow "View your YouTube account" to link your channel.', '');
      google.accounts.oauth2.initTokenClient(cfg).requestAccessToken({prompt: 'consent'}); // always show Google's permission screen
    } catch (e) { say('Could not open the Google window. ' + errText(e), 'err'); }
  }
  function onTokenErr(err) {
    var t = err && err.type;
    say(t === 'popup_failed_to_open' ? 'Your browser blocked the Google window. Allow pop-ups for this site and try again.'
      : t === 'popup_closed' ? 'The Google window was closed before finishing. Your channel is not linked yet.'
      : 'Could not open the Google window. ' + errText(err && (err.message || t)), 'err');
  }
  function onToken(resp) {
    if (!resp || resp.error || !resp.access_token) {
      say(resp && resp.error === 'access_denied' ? 'YouTube access was not granted, so your channel is not linked. You can try again any time.'
        : 'Could not link your channel. ' + errText(resp && (resp.error_description || resp.error)), 'err');
      return;
    }
    if (google.accounts.oauth2.hasGrantedAllScopes && !google.accounts.oauth2.hasGrantedAllScopes(resp, YT_SCOPE)) {
      say('Tick "View your YouTube account" on Google\'s screen so we can see which channel is yours.', 'err'); return;
    }
    var token = resp.access_token; // kept only in this closure for the one request below, never stored
    S.busy = true; render(); say('Linking your YouTube channel…', '');
    sb.functions.invoke('link-youtube', {body: {provider_token: token}}).then(function (res) {
      token = null;
      if (res.error) {
        var ctx = res.error.context;
        return (ctx && ctx.json ? ctx.json().catch(function () { return {}; }) : Promise.resolve({})).then(function (j) { throw new Error(j && j.error || res.error.message); });
      }
      S.busy = false;
      say('Welcome to Motoropolis Online, ' + (res.data && res.data.yt_title || 'driver') + '!', 'ok');
      return refresh();
    }).catch(function (e) { token = null; S.busy = false; render(); say('Your channel could not be linked. ' + errText(e), 'err'); });
  }
  function act(fn, okText) {
    if (S.busy) return; S.busy = true; render(); say('');
    return fn().then(function (res) {
      if (res && res.error) throw res.error;
      S.busy = false; if (okText) say(typeof okText === 'function' ? okText(res) : okText, 'ok'); return refresh();
    }).catch(function (e) { S.busy = false; render(); say(errText(e), 'err'); return refresh(); });
  }
  function apply(code) {
    var j = jobByCode(code);
    if (MOCK) {
      if (S.job || !j || j.taken >= j.seats) return;
      j.taken++; S.job = {job_code: code, since: new Date().toISOString()}; say('You are now a ' + j.title + '. Welcome aboard!', 'ok'); render(); return;
    }
    act(function () { return sb.rpc('apply_job', {p_code: code}); }, 'You are now a ' + (j ? j.title : 'junior') + '. Welcome aboard!');
  }
  function quit() {
    if (!confirm('Quit your job? Your seat goes to someone else.')) return;
    if (MOCK) { var j = jobByCode(S.job.job_code); if (j) j.taken = Math.max(0, j.taken - 1); S.job = null; say('You quit your job.', ''); render(); return; }
    act(function () { return sb.rpc('quit_job'); }, 'You quit your job.');
  }
  function claim() {
    if (!S.job || S.claimedToday) return;
    if (MOCK) {
      var j = jobByCode(S.job.job_code), pay = j ? j.daily_salary : 0;
      S.balance += pay; S.claimedToday = true;
      S.ledger.unshift({amount: pay, kind: 'salary', ref: S.job.job_code + ':' + lisbonToday(), created_at: new Date().toISOString()});
      var rentT = window.MTPEcon ? window.MTPEcon.onMockClaim() : '';
      say('Salary collected: +' + money(pay) + '.' + rentT + ' (Demo: nothing is saved.)', 'ok'); render(); return;
    }
    act(function () { return sb.rpc('claim_salary'); }, function (res) {
      return window.MTPEcon ? window.MTPEcon.claimText(res && res.data) : 'Salary collected: +' + money(res && res.data && res.data.amount) + '.';
    });
  }
  function signOut() {
    if (MOCK) { mockState('signedout'); render(); say('Demo: signed out.', ''); return; }
    try { if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect(); } catch (e) { /* ignore */ }
    if (window.MTPWalk && window.MTPWalk.active()) window.MTPWalk.stop();
    sb.auth.signOut().finally(function () { S.token = null; S.user = null; S.profile = null; S.balance = 0; S.job = null; S.ledger = []; render(); say('Signed out.', ''); });
  }

  // read-only view for walk.js (the HUD and the position saves); the token is the player's own session JWT
  window.MTPOnline = {
    key: SB_KEY,
    get: function () {
      return {mock: MOCK, user: !!S.user, token: S.token, balance: S.balance, balanceText: money(S.balance),
        job: S.job ? jobLabel(S.job.job_code) : null};
    },
    /* for econ.js (same page): the client, the state and the panel helpers; money still moves only in the RPCs */
    core: {sb: function () { return sb; }, S: S, mock: MOCK, refresh: function () { return refresh(); }, render: function () { render(); },
      say: function (t, k) { say(t, k); }, jobByCode: function (c) { return jobByCode(c); }, jobLabel: function (c) { return jobLabel(c); },
      closePanel: function () { if (panel) closePanel(); }},
    refresh: function () { return refresh(); },
    render: function () { if (panel && !panel.hidden) render(); },
    /* demo mode only (?mock=1): items.js takes the price of a purchase from the local demo wallet */
    mockSpend: function (n, ref) { if (!MOCK) return; S.balance -= n; S.ledger.unshift({amount: -n, kind: 'purchase_item', ref: ref, created_at: new Date().toISOString()}); render(); },
    openPanel: function () { if (panel) { openPanel(); if (!S.user) say(MOCK ? 'Demo: sign in first (or use Enter the city at the top).' : 'Sign in with Google to enter the city.', ''); } }
  };

  // ---------------------------------------------------------------- boot
  function boot() {
    panel = $('onPanel'); body = $('onBody'); msgEl = $('onMsg'); top = $('onTop');
    if (!panel || !top) return;
    $('onClose').addEventListener('click', closePanel);
    panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePanel(); });
    setInterval(function () { if (!panel.hidden && S.claimedToday) { var b = $('onPay'); if (b && b.disabled && S.job) b.textContent = 'Collected · next salary in ' + untilNextDay(); } if (S.claimedToday && S.mockDay && S.mockDay !== lisbonToday()) { S.claimedToday = false; S.mockDay = lisbonToday(); render(); } }, 30000);
    if (MOCK) { mockState(qs.get('mockstate')); if (window.MTPEcon) window.MTPEcon.load(); render(); openPanel(); say('Demo data (?mock=1): buttons work locally, nothing is saved, no Google window.', ''); return; }
    render();
    loadGis(); // needed for step 1 and for step 2 / "Refresh channel" of signed-in players
    loadLib().then(function () {
      var booted = false;
      sb.auth.onAuthStateChange(function (ev, session) {
        var was = S.user && S.user.id; S.user = session ? session.user : null; S.token = session ? session.access_token : null;
        if (booted && (S.user && S.user.id) !== was) setTimeout(refresh, 0);
      });
      return sb.auth.getSession().then(function (r) { booted = true; return r; });
    }).then(function (r) {
      var session = r && r.data && r.data.session;
      S.user = session ? session.user : null; S.token = session ? session.access_token : null;
      return refresh();
    }).catch(function (e) { S.ready = true; render(); say('Could not reach the Motoropolis servers. ' + errText(e), 'err'); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
