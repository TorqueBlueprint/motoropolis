/* Motoropolis Online: other players in the city (multiplayer presence).
   Injected by tools/build_online.py as the fourth classic <script>, after walk.js. Active only while the player walks
   ("Enter the city"). Network: Supabase Realtime, PRIVATE channels (RLS on realtime.messages, migration
   20261201000300_players_realtime.sql), no database write per step:
     mtp:lobby          presence only -> the "N players online" pill (players walking now, never subscribers)
     mtp:city           broadcast 'm' (position) + presence (who is here) for everyone in the city
     mtp:in:<type>      the same inside one interior ('mtp:in:home:<cx>_<cz>' for a house: its 40 m door cell)
   Sending: ~5 Hz while moving, a 1 Hz heartbeat while standing; others are dropped after 10 s of silence or when their
   presence leaves. Receiving: every payload is checked (uuid sender, finite numbers inside the city bounds), at most
   ~12 updates/s per player, drawn 120 ms in the past and interpolated between snapshots.
   Avatars: the MID civil people (p_young_man_civil / p_young_woman_civil by a hash of the user id) built by the city's
   own personJob(), so people_anim.js gives them the Mixamo idle/walk/run blend from their measured ground speed and the
   same HD swap as the city's people. At most 40 drawn, nearest first. Name tag = the linked YouTube channel title from
   the server (player_tags RPC), never the Google account name; sanitised, max 24 characters, drawn on a canvas.
   ?mock=1: no network. Tabs of the same browser see each other (BroadcastChannel) and &bots=N (default 4, max 40)
   adds fake players walking around the central plaza. */
(function () {
  'use strict';
  var SB_URL = 'https://bxjitnmvmjbampgyrsxf.supabase.co';
  var SB_LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
  var qs = new URLSearchParams(location.search);
  var MOCK = qs.get('mock') === '1';
  var BOTS = MOCK ? Math.max(0, Math.min(40, qs.get('bots') == null ? 4 : (parseInt(qs.get('bots'), 10) || 0))) : 0;
  var BOUNDS = {x0: -560, x1: 1250, z0: -700, z1: 700, y0: -100, y1: 400};
  var MODELS = ['p_young_man_civil', 'p_young_woman_civil'];
  var MAX_DRAWN = 40, MAX_PEERS = 200, BUF = 120, DROP_MS = 10000, SEND_MOVE = 200, SEND_IDLE = 1000, MIN_GAP = 80;
  var TAG_FAR = 45;   /* metres: name tags further away are hidden */
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  var TOPIC = /^mtp:(lobby|city|in:[a-z_]{1,24}(:-?[0-9]{1,4}_-?[0-9]{1,4})?)$/;

  var me = {id: null, tag: '', q: 0};
  var peers = new Map();
  var area = null, net = null, lobby = null, count = 0, root = null, rootScene = null;
  var lastSend = 0, lastSent = null, prevPose = null, mySpeed = 0, areaSince = 0, sortT = 0, budget = {t: 0, n: 0};
  var pill = null, frameAt = 0, timer = 0;

  function online() { return window.MTPOnline || null; }
  function walk() { return window.MTPWalk || null; }
  function R3() { return window.__ONR3 || null; }
  function fin(v) { return typeof v === 'number' && isFinite(v); }
  function now() { return performance.now(); }

  /* ------------------------------------------------------------------ sanitising */
  function cleanTag(t) {
    if (typeof t !== 'string') return '';
    t = t.normalize ? t.normalize('NFC') : t;
    /* control characters, bidi overrides, zero-width marks and angle brackets out; spaces collapsed */
    t = t.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>]/g, '').replace(/\s+/g, ' ').trim();
    var a = Array.from(t);
    return a.length > 24 ? a.slice(0, 23).join('').trim() + '…' : t;
  }
  function hashId(id) { var h = 2166136261; for (var i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function inBounds(x, y, z) { return x >= BOUNDS.x0 && x <= BOUNDS.x1 && z >= BOUNDS.z0 && z <= BOUNDS.z1 && y >= BOUNDS.y0 && y <= BOUNDS.y1; }
  /* a position message: {i: user id, x, y, z, r: yaw, s: speed, q: sequence} */
  function validMsg(m) {
    if (!m || typeof m !== 'object' || typeof m.i !== 'string' || !UUID.test(m.i) || m.i === me.id) return false;
    if (!fin(m.x) || !fin(m.y) || !fin(m.z) || !fin(m.r) || !inBounds(m.x, m.y, m.z)) return false;
    if (m.s != null && (!fin(m.s) || m.s < 0 || m.s > 60)) return false;
    if (m.q != null && (!fin(m.q) || m.q < 0)) return false;
    return true;
  }

  /* ------------------------------------------------------------------ identity */
  function jwtSub(tok) {
    try { var p = tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(atob(p + '==='.slice((p.length + 3) % 4))).sub || null; } catch (e) { return null; }
  }
  function uuid4() {
    if (crypto.randomUUID) return crypto.randomUUID();
    var a = new Uint8Array(16); crypto.getRandomValues(a); a[6] = (a[6] & 15) | 64; a[8] = (a[8] & 63) | 128;
    var h = Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function whoAmI() {
    var o = online(), st = o && o.get();
    if (!st) return Promise.resolve(false);
    if (st.mock) {
      var id = null; try { id = sessionStorage.getItem('mtp-pl-mock-id'); } catch (e) { /* ignore */ }
      if (!id || !UUID.test(id)) { id = uuid4(); try { sessionStorage.setItem('mtp-pl-mock-id', id); } catch (e) { /* ignore */ } }
      me.id = id; me.tag = 'Demo Driver ' + id.slice(0, 4).toUpperCase(); return Promise.resolve(true);
    }
    if (!st.token) return Promise.resolve(false);
    var uid = jwtSub(st.token); if (!uid || !UUID.test(uid)) return Promise.resolve(false);
    return fetch(SB_URL + '/rest/v1/profiles?select=yt_title&id=eq.' + uid, {headers: {apikey: o.key, Authorization: 'Bearer ' + st.token}})
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) { me.tag = cleanTag(rows && rows[0] && rows[0].yt_title) || 'Resident'; me.id = uid; return true; })
      .catch(function () { me.tag = 'Resident'; me.id = uid; return true; });
  }

  /* ------------------------------------------------------------------ transports
     open(topic, handlers) -> {send(payload), close()}; handlers: msg(payload), roster({id: claimedTag}) */
  var RT = {p: null, c: null, tok: null};
  function rtClient() {
    if (RT.p) return RT.p;
    RT.p = import(SB_LIB).then(function (m) {
      var o = online();
      var c = new m.RealtimeClient(SB_URL.replace(/^http/, 'ws') + '/realtime/v1', {params: {apikey: o.key, eventsPerSecond: 20}});
      RT.c = c; RT.tok = o.get().token; c.setAuth(RT.tok); return c;
    });
    RT.p.catch(function () { RT.p = null; });
    return RT.p;
  }
  function rtAuth() { /* the session token is refreshed by online.js: hand the new one to Realtime */
    var o = online(), t = o && o.get().token;
    if (RT.c && t && t !== RT.tok) { RT.tok = t; try { RT.c.setAuth(t); } catch (e) { /* ignore */ } }
  }
  function rtOpen(topic, h) {
    var ch = null, dead = false, joined = false;
    rtClient().then(function (c) {
      if (dead) return;
      ch = c.channel(topic, {config: {private: true, broadcast: {self: false, ack: false}, presence: {key: me.id}}});
      if (h.msg) ch.on('broadcast', {event: 'm'}, function (e) { h.msg(e && e.payload); });
      ch.on('presence', {event: 'sync'}, function () {
        var st = ch.presenceState(), out = {};
        Object.keys(st).forEach(function (k) { var a = st[k], m = a && a[0]; out[k] = m && typeof m.t === 'string' ? m.t : ''; });
        h.roster(out);
      });
      ch.subscribe(function (status) {
        if (status === 'SUBSCRIBED') { joined = true; ch.track(h.msg ? {t: me.tag} : {}); }
        else if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && !joined && h.fail) h.fail(status);
      });
    }).catch(function (e) { if (h.fail) h.fail(e); });
    return {
      send: function (p) { if (ch && joined) ch.send({type: 'broadcast', event: 'm', payload: p}); },
      close: function () { dead = true; if (ch && RT.c) { try { RT.c.removeChannel(ch); } catch (e) { /* ignore */ } } ch = null; }
    };
  }
  /* ?mock=1: tabs of this browser talk over BroadcastChannel (a 2-tab test with no server); bots walk the plaza */
  function mockOpen(topic, h) {
    var bc = null, seen = {}, dead = false;
    try { bc = new BroadcastChannel('mtp-pl-mock|' + topic); } catch (e) { bc = null; }
    var roster = function () { var o = {}, t = Date.now(); Object.keys(seen).forEach(function (k) { if (t - seen[k].t < 6000) o[k] = seen[k].tag; else delete seen[k]; }); bots.roster(topic, o); h.roster(o); };
    if (bc) bc.onmessage = function (e) {
      var d = e.data; if (!d || dead) return;
      if (d.k === 'hi' && typeof d.id === 'string') { seen[d.id] = {t: Date.now(), tag: String(d.tag || '')}; }
      else if (d.k === 'bye' && typeof d.id === 'string') { delete seen[d.id]; roster(); }
      else if (d.k === 'm' && h.msg) h.msg(d.p);
    };
    var hi = function () { if (bc && !dead) bc.postMessage({k: 'hi', id: me.id, tag: h.msg ? me.tag : ''}); roster(); };
    hi(); var iv = setInterval(hi, 2000);
    var b = h.msg ? bots.join(topic, h) : null;
    return {
      send: function (p) { if (bc && !dead) bc.postMessage({k: 'm', p: p}); },
      close: function () { dead = true; clearInterval(iv); if (b) b.stop(); if (bc) { try { bc.postMessage({k: 'bye', id: me.id}); bc.close(); } catch (e) { /* ignore */ } } }
    };
  }
  /* fake players: walk/run/stop on circles and figure-eights on the plaza just south of the central roundabout (city channel only). Bot 3 sends a
     hostile name and bot 4 a few broken payloads (NaN, out of the city) to exercise the checks. */
  var bots = {
    list: [],
    roster: function (topic, o) { if (topic === 'mtp:city') bots.list.forEach(function (b) { o[b.id] = b.tag; }); },
    join: function (topic, h) {
      if (topic !== 'mtp:city' || !BOTS) return null;
      var ON = R3() && R3().__on, C = ON && ON.CITY, Q = (C && C.P0) || {x: 0, z: 0, rb: 10}, P0 = {x: Q.x, z: Q.z + (Q.rb || 10) + 14};
      var names = ['Turbo Tina', 'DieselDave', 'Mika R.', '<img src=x onerror=alert(1)>', 'GT Garage Official Channel Name Way Too Long', 'Kart Kid', 'NightDrift', 'Ana Motors'];
      bots.list = [];
      for (var i = 0; i < BOTS; i++) {
        var s = hashId('bot' + i);
        bots.list.push({id: '00000000-0000-4000-8000-' + ('000000000000' + (i + 1).toString(16)).slice(-12), tag: names[i % names.length] + (i >= names.length ? ' ' + (i + 1) : ''),
          r: 4 + (i % 5) * 2.2, dir: i % 2 ? -1 : 1, a: (s % 628) / 100, fig: i % 3 === 2, run: i % 4 === 1,
          stopEvery: 9 + (s % 6), q: 0, last: 0, x: NaN, z: 0, yaw: 0, y: 0, sp: 0});
      }
      var t0 = now(), prev = now();
      var iv = setInterval(function () {
        var tm = now(), t = (tm - t0) / 1000, dt = Math.min(1, (tm - prev) / 1000); prev = tm;
        bots.list.forEach(function (b, k) {
          var stopped = t % b.stopEvery > b.stopEvery - 2.5;
          /* 1.6 m/s walking, 4.5 m/s running, along the path (the figure-eight is about 1.5x longer per radian) */
          if (!stopped) b.a += b.dir * (b.run ? 4.5 : 1.6) / (b.r * (b.fig ? 1.6 : 1)) * dt;
          var x, z;
          if (b.fig) { x = P0.x + Math.sin(b.a) * b.r * 1.5; z = P0.z + Math.sin(b.a * 2) * b.r * .6; }
          else { x = P0.x + Math.cos(b.a) * b.r; z = P0.z + Math.sin(b.a) * b.r; }
          var dx = x - b.x, dz = z - b.z, sp = isFinite(b.x) && dt > 0 ? Math.hypot(dx, dz) / dt : 0;
          if (sp > .05) b.yaw = Math.atan2(-dx, -dz);
          b.x = x; b.z = z; b.sp = sp;
          var gy = C && ON.WORLD && C.gy ? C.gy(x, z) : 0; b.y = fin(gy) ? gy : 0;
          if (tm - b.last < (sp > .05 ? SEND_MOVE : SEND_IDLE)) return;
          b.last = tm;
          var p = {i: b.id, x: +b.x.toFixed(2), y: +b.y.toFixed(2), z: +b.z.toFixed(2), r: +b.yaw.toFixed(3), s: +sp.toFixed(2), q: ++b.q};
          if (k === 4 && b.q % 7 === 0) h.msg({i: b.id, x: NaN, y: 0, z: 0, r: 0, q: b.q});
          if (k === 4 && b.q % 11 === 0) h.msg({i: b.id, x: 99999, y: 0, z: 0, r: 0, q: b.q});
          if (k === 4 && b.q % 13 === 0) h.msg({i: 'not-a-uuid', x: b.x, y: 0, z: b.z, r: 0, q: b.q});
          h.msg(p);
        });
      }, 100);
      return {stop: function () { clearInterval(iv); }};
    }
  };
  function openNet(topic, h) { if (!TOPIC.test(topic)) return null; return MOCK ? mockOpen(topic, h) : rtOpen(topic, h); }

  /* ------------------------------------------------------------------ name tags from the server */
  var TAGS = {queue: {}, busy: false, broken: false, at: 0};
  function tagQueue(id) { if (!MOCK && !TAGS.broken) TAGS.queue[id] = 1; }
  function tagFetch() {
    if (MOCK || TAGS.busy || TAGS.broken) return;
    var ids = Object.keys(TAGS.queue).slice(0, 64); if (!ids.length) return;
    var o = online(), st = o && o.get(); if (!st || !st.token) return;
    if (now() - TAGS.at < 1500) return;
    TAGS.busy = true; TAGS.at = now();
    fetch(SB_URL + '/rest/v1/rpc/player_tags', {method: 'POST', headers: {apikey: o.key, Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json'}, body: JSON.stringify({p_ids: ids})})
      .then(function (r) { if (r.status === 404) { TAGS.broken = true; return []; } return r.ok ? r.json() : []; })
      .then(function (rows) {
        ids.forEach(function (id) { delete TAGS.queue[id]; });
        (Array.isArray(rows) ? rows : []).forEach(function (row) { var p = row && peers.get(row.id); if (p) setTag(p, cleanTag(row.tag) || 'Resident', true); });
        if (TAGS.broken) peers.forEach(function (p) { if (!p.tagOk && p.claim) setTag(p, p.claim, false); });
      })
      .catch(function () { /* try again later */ })
      .then(function () { TAGS.busy = false; });
  }

  /* ------------------------------------------------------------------ peers */
  function peer(id) {
    var p = peers.get(id);
    if (p) return p;
    if (peers.size >= MAX_PEERS) return null;
    p = {id: id, snaps: [], heard: now(), lq: -1, lastIn: 0, tag: '', tagOk: false, claim: '', o: null, g: null, spr: null, loading: false, dist: 1e9, want: false};
    peers.set(id, p); tagQueue(id);
    return p;
  }
  function dropPeer(p) {
    peers.delete(p.id);
    if (p.o && p.o.parent) p.o.parent.remove(p.o);   /* people_anim.js releases the animation 3 s after it leaves the scene */
    if (p.spr) { p.spr.material.map.dispose(); p.spr.material.dispose(); }
    p.o = p.g = p.spr = null;
  }
  function clearPeers() { peers.forEach(dropPeer); peers.clear(); }
  function onMsg(m) {
    var t = now();
    if (t - budget.t > 1000) { budget.t = t; budget.n = 0; }
    if (++budget.n > 600) return;                      /* global cap on processed updates per second */
    if (!validMsg(m)) return;
    var p = peer(m.i); if (!p) return;
    if (m.q != null) { if (m.q <= p.lq && p.lq - m.q < 5000) return; p.lq = m.q; }
    if (t - p.lastIn < MIN_GAP) return;               /* per-player rate limit (~12/s) */
    p.lastIn = t; p.heard = t;
    var s = {t: t, x: m.x, y: m.y, z: m.z, r: m.r};
    var L = p.snaps[p.snaps.length - 1], k = area && area.k || 1;
    if (L && Math.hypot(s.x - L.x, s.z - L.z) > 40 * k) p.snaps.length = 0;   /* a teleport: no sliding across the map */
    p.snaps.push(s); if (p.snaps.length > 24) p.snaps.splice(0, p.snaps.length - 24);
  }
  function onRoster(o) {
    var ids = {};
    Object.keys(o).forEach(function (id) {
      if (!UUID.test(id) || id === me.id) return; ids[id] = 1;
      var p = peers.get(id); if (!p) return;
      p.claim = cleanTag(o[id]); if (!p.tagOk && (MOCK || TAGS.broken)) setTag(p, p.claim || 'Resident', false);
    });
    /* presence left: gone at once (no waiting for the 10 s silence) */
    peers.forEach(function (p) { if (!ids[p.id] && now() - p.heard > 1500) dropPeer(p); });
  }
  function onLobby(o) { var n = 0; Object.keys(o).forEach(function (id) { if (UUID.test(id) && id !== me.id) n++; }); count = n + 1 + (MOCK ? bots.list.length : 0); showPill(); }

  /* ------------------------------------------------------------------ avatars */
  function sceneNow() {
    var r = R3(); if (!r) return null;
    if (area && area.place) { var c = r.__on.cur && r.__on.cur(); return r.mode() === 'in' && c && c.scene ? c.scene : null; }
    return r.mode() === 'in' ? null : r.scene;
  }
  function ensureRoot(T) {
    var sc = sceneNow(); if (!sc) return false;
    if (!root) { root = new T.Group(); root.name = 'mtpPlayers'; root.userData.noHit = true; }
    if (root.parent !== sc) { if (root.parent) root.parent.remove(root); sc.add(root); rootScene = sc; }
    return true;
  }
  function makeAvatar(p) {
    var r = R3(), pl = r && r.__pl, T = r && r.__on && r.__on.T;
    if (!pl || !pl.job || !pl.person || !pl.ok() || !T || p.loading || p.o) return;
    p.loading = true;
    var key = MODELS[hashId(p.id) % MODELS.length];
    pl.job(key).then(function (src) {
      p.loading = false;
      if (!peers.has(p.id) || p.o) return;
      var g = pl.person(src, key);
      var o = new T.Group(); o.name = 'player'; o.userData.noHit = true; o.add(g); o.visible = false;
      p.o = o; p.g = g;
      if (p.tag) { p.spr = tagSprite(T, p.tag); o.add(p.spr); }
      if (root) root.add(o);
    }).catch(function () { p.loading = false; });
  }
  function setTag(p, tag, ok) {
    if (!tag || (p.tag === tag && p.tagOk === ok)) return;
    p.tag = tag; p.tagOk = ok;
    var r = R3(), T = r && r.__on && r.__on.T;
    if (!p.o || !T) return;
    if (p.spr) { p.o.remove(p.spr); p.spr.material.map.dispose(); p.spr.material.dispose(); }
    p.spr = tagSprite(T, tag); p.o.add(p.spr);
  }
  /* text drawn with fillText on a canvas: nothing a player sends ever becomes HTML */
  function tagSprite(T, text) {
    var c = document.createElement('canvas'), x = c.getContext('2d'), F = '700 34px "Barlow", "Segoe UI", sans-serif';
    x.font = F; var w = Math.min(500, Math.ceil(x.measureText(text).width) + 36);
    c.width = w; c.height = 54;
    x.font = F; x.fillStyle = 'rgba(10,26,52,.78)';
    var rr = 14; x.beginPath(); x.moveTo(rr, 0); x.arcTo(w, 0, w, 54, rr); x.arcTo(w, 54, 0, 54, rr); x.arcTo(0, 54, 0, 0, rr); x.arcTo(0, 0, w, 0, rr); x.closePath(); x.fill();
    x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, 29);
    var tex = new T.CanvasTexture(c);
    if (T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
    tex.minFilter = T.LinearFilter; tex.generateMipmaps = false;
    var m = new T.SpriteMaterial({map: tex, transparent: true, depthWrite: false, fog: false});
    var s = new T.Sprite(m); var h = .3; s.scale.set(h * w / 54, h, 1); s.position.y = 2.12; s.renderOrder = 5; s.userData.noHit = true;
    return s;
  }

  /* interpolated position at render time t (BUF ms in the past) */
  function sample(p, t) {
    var S = p.snaps, n = S.length; if (!n) return null;
    if (t <= S[0].t) return S[0];
    for (var i = n - 1; i > 0; i--) {
      var a = S[i - 1], b = S[i];
      if (t >= a.t && t <= b.t) {
        var u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1, dr = b.r - a.r;
        dr = Math.atan2(Math.sin(dr), Math.cos(dr));
        return {x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, r: a.r + dr * u};
      }
    }
    return S[n - 1];
  }

  /* every frame, from the city's placeCam (before people_anim's tick and the render) */
  function frame() {
    var t = now(); if (t - frameAt < 4) return;
    var gap = t - frameAt; frameAt = t;
    if (gap > 2000 && gap < 6e5) peers.forEach(function (p) { p.heard += gap; });   /* our own tab stalled or was hidden: not their silence */
    if (!area || !area.live) return;
    var r = R3(), T = r && r.__on && r.__on.T; if (!T || !ensureRoot(T)) return;
    var pose = walk().pose(), k = area.k = pose ? pose.k : 1;
    var rt = t - BUF, doSort = t - sortT > 250;
    if (doSort) sortT = t;
    var cand = [];
    peers.forEach(function (p) {
      if (t - p.heard > DROP_MS) { dropPeer(p); return; }
      var s = sample(p, rt); if (!s) return;
      p.cur = s;
      if (doSort) { p.dist = pose ? Math.hypot(s.x - pose.x, s.z - pose.z) / k : 0; cand.push(p); }
    });
    if (doSort) {
      cand.sort(function (a, b) { return a.dist - b.dist; });
      cand.forEach(function (p, i) { p.want = i < MAX_DRAWN; if (p.want && !p.o) makeAvatar(p); });
    }
    peers.forEach(function (p) {
      if (!p.o) return;
      if (p.o.parent !== root) root.add(p.o);
      var s = p.cur, on = !!(p.want && s);
      p.o.visible = on; if (!on) return;
      p.o.position.set(s.x, s.y, s.z);
      p.o.rotation.y = s.r + Math.PI;            /* the models face +z; yaw 0 looks down -z */
      if (p.o.scale.x !== k) p.o.scale.setScalar(k);
      if (p.spr) p.spr.visible = p.dist < TAG_FAR;
    });
  }

  /* ------------------------------------------------------------------ sending + area changes (10 Hz timer) */
  function areaOf(pose) {
    if (!pose) return null;
    var r = R3(); if (!r) return null;
    var inMode = r.mode() === 'in';
    if (!!pose.place !== inMode) return 'wait';     /* fading in or out of a building */
    if (!pose.place) return 'mtp:city';
    if (!/^[a-z_]{1,24}$/.test(pose.place)) return null;
    if (pose.place === 'home') {
      var d = pose.door || {x: 0, z: 0};
      return 'mtp:in:home:' + Math.floor(d.x / 40) + '_' + Math.floor(d.z / 40);
    }
    return 'mtp:in:' + pose.place;
  }
  function setArea(topic, pose) {
    if (area && area.topic === topic) return;
    if (net) { net.close(); net = null; }
    clearPeers(); lastSent = null; prevPose = null;
    if (root && root.parent) root.parent.remove(root);
    area = null;
    if (!topic || topic === 'wait') return;
    area = {topic: topic, place: pose.place || null, k: pose.k || 1, live: true};
    areaSince = now();
    net = openNet(topic, {msg: onMsg, roster: onRoster, fail: function (e) { if (!MOCK) console.warn('players: could not join', topic, e); }});
  }
  function tick() {
    var w = walk(), pose = w && w.active() ? w.pose() : null;
    if (!pose || !me.id) { if (area || lobby) leaveAll(); return; }
    if (!lobby) lobby = openNet('mtp:lobby', {roster: onLobby});
    var topic = areaOf(pose);
    if (topic !== 'wait') setArea(topic, pose);
    if (!MOCK) { rtAuth(); tagFetch(); }
    if (!area || !net || now() - areaSince < 700) return;  /* let the spawn spot settle after entering a room */
    var t = now();
    if (prevPose) { var dt = (t - prevPose.t) / 1000; if (dt > 0) { var v = Math.hypot(pose.x - prevPose.x, pose.z - prevPose.z) / dt / (pose.k || 1); mySpeed += (v - mySpeed) * Math.min(1, dt / .25); } }
    prevPose = {t: t, x: pose.x, z: pose.z};
    var moved = !lastSent || Math.hypot(pose.x - lastSent.x, pose.z - lastSent.z) > .02 * pose.k || Math.abs(pose.y - lastSent.y) > .02 * pose.k
      || Math.abs(Math.atan2(Math.sin(pose.yaw - lastSent.r), Math.cos(pose.yaw - lastSent.r))) > .03;
    if (t - lastSend < (moved ? SEND_MOVE : SEND_IDLE)) return;
    if (!inBounds(pose.x, pose.y, pose.z) || !fin(pose.yaw)) return;
    lastSend = t;
    var yaw = Math.atan2(Math.sin(pose.yaw), Math.cos(pose.yaw));
    var m = {i: me.id, x: +pose.x.toFixed(2), y: +pose.y.toFixed(2), z: +pose.z.toFixed(2), r: +yaw.toFixed(3), s: +Math.max(0, mySpeed).toFixed(2), q: ++me.q};
    lastSent = {x: pose.x, y: pose.y, z: pose.z, r: pose.yaw};
    net.send(m);
  }
  function leaveAll() {
    if (net) { net.close(); net = null; }
    if (lobby) { lobby.close(); lobby = null; }
    clearPeers(); area = null; count = 0; showPill();
    if (root && root.parent) root.parent.remove(root);
  }

  /* ------------------------------------------------------------------ HUD pill: players walking now (not subscribers) */
  function showPill() {
    if (!pill) {
      var L = document.getElementById('fpLayer'); if (!L) return;
      var css = document.createElement('style'); css.id = 'mtp-players-css';
      css.textContent = '.pl-pill{position:absolute;left:max(16px,env(safe-area-inset-left));top:calc(max(12px,env(safe-area-inset-top)) + 70px);display:flex;align-items:center;gap:7px;padding:6px 11px;border-radius:999px;background:rgba(10,26,52,.82);box-shadow:0 6px 18px rgba(0,0,0,.3);font:700 13px/1 var(--body,"Barlow",sans-serif);color:#d6e4f6;pointer-events:none;white-space:nowrap}'
        + '.pl-pill i{width:8px;height:8px;border-radius:50%;background:#5cc98a;box-shadow:0 0 0 3px rgba(92,201,138,.25)}.pl-pill[hidden]{display:none}';
      document.head.appendChild(css);
      pill = document.createElement('div'); pill.className = 'pl-pill'; pill.hidden = true;
      pill.append(document.createElement('i'), document.createElement('span'));
      L.appendChild(pill);
    }
    pill.hidden = !count;
    pill.lastChild.textContent = count === 1 ? '1 player online' : count + ' players online';
  }

  /* ------------------------------------------------------------------ boot */
  function hook() {
    var FP = window.__ONFP; if (!FP || FP.__pl) return !!FP;
    var orig = FP.place;
    FP.place = function (camera, mode, cam) { try { frame(); } catch (e) { /* never break the city's frame */ } return orig.call(this, camera, mode, cam); };
    FP.__pl = true; return true;
  }
  var idTries = 0;
  function boot() {
    if (!hook()) { if (++idTries < 100) setTimeout(boot, 200); return; }
    timer = setInterval(function () {
      var w = walk();
      if (w && w.active() && !me.id && !me.pending) {
        me.pending = true;
        whoAmI().then(function (ok) { me.pending = false; if (!ok) me.id = null; }, function () { me.pending = false; });
      }
      try { tick(); } catch (e) { /* keep ticking */ }
    }, 100);
    var o = online();
    window.addEventListener('pagehide', function () { leaveAll(); });
    if (o && !MOCK) setInterval(function () { var st = o.get(); if (!st.user && me.id) { leaveAll(); me.id = null; } }, 2000);
  }
  window.MTPPlayers = {count: function () { return count; },
    _dbg: /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? {peers: peers, me: me, area: function () { return area; }, valid: validMsg, clean: cleanTag, msg: onMsg} : null};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
