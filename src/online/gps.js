/* Motoropolis Online: the player's address, the city map and the GPS (branch wip-online-fix1).
   Injected by tools/build_online.py after walk.js. Uses the hooks build_online.py adds on this page only:
   R3.__on (three, CITY with the road graph CITY.G, the buildings, door tests, isOpen), window.__ONHM (the home interior:
   which home to build) and window.__ONGOTO (rows added to the Go to menu).
   * Address: every Online player lives at a real door. The server keeps player_homes.addr_kind + addr_no (migration
     20261201000400): flats are in the Maple Grove apartment blocks 4+ (16 flats per block, floors 1-4, doors A-D),
     houses (House, Villa) are Maple Grove house plots. A "Home of <name>" sign stands at that door; walking up to it
     offers "Enter my home", which opens the player's own home (their newest car in the garage, fridge, parts).
   * Map (M or the Map button while walking): roads, buildings with names and icons, the player's position and heading.
     Click a place (or anywhere on the map) to set the destination: the route is A* on the road graph and is drawn on
     the big map, on the minimap and on the ground as arrows. Distance in m / ft, "You have arrived" at the end.
   * Go home sets the GPS to My home. Taxi home: a short ride home for 5 TC + 0.5 TC per 100 m of the route (server
     RPC taxi_home, ledger kind 'taxi').
   No subscriber numbers here. ?mock=1: the address comes from a hash of the demo player, the taxi takes demo TC. */
(function () {
  'use strict';
  var R3 = null, ON = null, T = null, C = null;
  var FPB = 16, RES_BLOCKS = 3;                 /* flats per block; blocks 1-3 are the channel residents' flats (home.js) */
  var M2FT = 3.28084;
  var ICON = {oficina: '🔧', market: '🛒', reboques: '🛻', bomba: '⛽', pneus: '🛞', lavagem: '🫧', inspecao: '📋', parque: '🅿️',
    pecas: '⚙️', stand: '🚗', sucata: '♻️', fabrica: '🏭', pista: '🏁', police: '🚓', court: '⚖️', news: '📰', park: '🌳',
    fire: '🚒', hosp: '🏥', mayor: '🏛️', train: '🚉', mall: '🛍️', stadium: '🏟️', arena: '🎤', air: '✈️', port: '⚓', home: '🏠', work: '💼', pin: '📍'};
  var QUICK = ['home', 'work', 'market', 'pecas', 'bomba', 'stand', 'oficina'];
  var G = {dest: null, route: null, along: 0, last: 0, arrived: false, mapOn: false, miniR: 160, sign: null, signKey: '', guide: null, guideAt: -1e9};

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function n0(n) { return Math.round(n).toLocaleString('en-US'); }
  function dist(m) {
    m = Math.max(0, m || 0);
    if (m >= 1000) return (m / 1000).toFixed(m >= 10000 ? 0 : 1) + ' km / ' + (m / 1609.34).toFixed(m >= 16093 ? 0 : 1) + ' mi';
    return n0(m) + ' m / ' + n0(m * M2FT) + ' ft';
  }
  function ready() {
    if (ON) return true;
    R3 = window.__ONR3 || null; ON = R3 && R3.__on || null;
    if (ON) { T = ON.T; C = ON.CITY; }
    return !!ON;
  }
  function walk() { return window.MTPWalk || null; }
  function walking() { var w = walk(); return !!(w && w.active && w.active()); }
  function core() { return window.MTPOnline && window.MTPOnline.core || null; }
  function S() { var c = core(); return c ? c.S : {}; }
  function econ() { return window.MTPEcon && window.MTPEcon.state ? window.MTPEcon.state() : null; }
  function gy(x, z) { return C && C.gy ? C.gy(x, z) : 0; }

  /* ------------------------------------------------------------------ the player's address */
  function hash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function myName() { var p = S().profile || {}; return p.yt_title || p.display_name || 'Player'; }
  function homeRow() { var e = econ(); return e && e.home || null; }
  /* {kind: 'flat' | 'house', no} from the server row; before the 000400 migration (or in the demo) from a hash of the id */
  function addr() {
    var h = homeRow(); if (!h) return null;
    var kind = h.addr_kind || (h.house_code === 'house' || h.house_code === 'villa' ? 'house' : 'flat');
    var no = h.addr_no != null ? +h.addr_no : hash((S().user && S().user.id) || 'demo') % (kind === 'house' ? 119 : 192);
    return {kind: kind, no: no};
  }
  function built() { return ON && ON.built ? ON.built() : {apart: 6, suburb: 119}; }
  /* the door in the city: {x, z (metres): where to stand, sx, sz: the sign, yaw: the way the door faces (the walk yaw
     that looks at the building), label, short, a (the address object home.js shows), id}.
     Flats: the Maple Grove apartment blocks after the residents' three; each block has 4 faces x 4 doors x 4 floors =
     64 flats (doors A-P: A-D south, E-H east, J-M north, N-R west). Houses: the Maple Grove house plots. */
  var DCache = {k: '', v: null}, FACES = [[0, 1], [1, 0], [0, -1], [-1, 0]], LET = 'ABCDEFGHJKLMNPQR';
  function door() {
    if (!ready()) return null;
    var a = addr(); if (!a) return null;
    var nb = built(), key = a.kind + a.no + '|' + nb.apart + '|' + nb.suburb;
    if (DCache.k === key) return DCache.v;
    DCache.k = key; DCache.v = mkDoor(a, nb); return DCache.v;
  }
  function mkDoor(a, nb) {
    var SA = C.slots.apart || [], S1 = C.slots.suburb || [];
    if (a.kind === 'flat') {
      var blocks = Math.min(SA.length, nb.apart) - RES_BLOCKS;
      if (blocks < 1) return null;
      var per = FPB * 4, bi = Math.floor(a.no / per) % blocks, rem = a.no % per, face = Math.floor(rem / FPB), r = rem % FPB;
      var b = RES_BLOCKS + bi, bx = SA[b][0], bz = SA[b][1], f = FACES[face], col = r % 4, off = (col - 1.5) * 2.4;
      var tx = -f[1], tz = f[0];   /* along the face */
      var fl = Math.floor(r / 4) + 1, dr = LET[face * 4 + col];
      var lbl = 'Flat ' + fl + dr + ', Maple Grove Court ' + (b + 1);
      return {x: bx + f[0] * 7 + tx * off, z: bz + f[1] * 7 + tz * off, sx: bx + f[0] * 6.1 + tx * off, sz: bz + f[1] * 6.1 + tz * off, yaw: Math.atan2(f[0], f[1]),
        id: 'flat:' + a.no, kind: 'flat', label: lbl, short: 'FLAT ' + fl + dr + ' · MAPLE GROVE COURT ' + (b + 1), a: {kind: 'online', lbl: 'FLAT ' + fl + dr + ' · MAPLE GROVE COURT ' + (b + 1)}};
    }
    var n = Math.min(S1.length, nb.suburb); if (n < 1) return null;
    var k = a.no % n, q = S1[k], ff = facing(q[0], q[1]);
    return {x: q[0] + ff.x * 5.2, z: q[1] + ff.z * 5.2, sx: q[0] + ff.x * 4, sz: q[1] + ff.z * 4, yaw: Math.atan2(ff.x, ff.z), id: 'house:' + a.no, kind: 'house',
      label: 'No. ' + (k + 1) + ' Maple Grove', short: 'No. ' + (k + 1) + ' MAPLE GROVE', a: {kind: 'online', lbl: 'No. ' + (k + 1) + ' MAPLE GROVE'}};
  }
  /* which way a house faces: towards the nearest road */
  function facing(x, z) {
    var best = 1e18, bx = 0, bz = 1;
    (C.roads || []).forEach(function (r) {
      for (var i = 1; i < r.P.length; i++) {
        var p = r.P[i - 1], q = r.P[i], dx = q[0] - p[0], dz = q[1] - p[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / l2));
        var px = p[0] + dx * t, pz = p[1] + dz * t, d = (px - x) * (px - x) + (pz - z) * (pz - z);
        if (d < best) { best = d; bx = px - x; bz = pz - z; }
      }
    });
    var l = Math.hypot(bx, bz) || 1; return {x: bx / l, z: bz / l};
  }
  /* home.js (hooked): what the player's own home shows. seed = the look of the room (colours, posters) */
  window.__ONME = function () {
    var d = door(), j = S().job && core() ? core().jobLabel(S().job.job_code) : null;
    return {name: myName(), a: d ? d.a : {kind: 'online', lbl: 'MAPLE GROVE'}, seed: 'online:' + ((S().user && S().user.id) || 'demo'), job: j || 'Looking for a job'};
  };
  function atMyDoor(x, z) { var d = door(); return !!(d && Math.hypot(x - d.x, z - d.z) < 3.2); }
  function wantOwn() { return !!(window.__ONHM && window.__ONHM.getWant() === '@me'); }
  function inOwnHome() { return !!(ready() && ON.curKey() === 'home' && wantOwn()); }

  /* the "Home of <name>" sign at the door (a board on two posts, both faces), rebuilt when the address or name changes */
  function signTick() {
    if (!ready() || !R3.scene) return;
    var d = door(), key = d ? d.id + '|' + myName() + '|' + Math.round(d.x) + ',' + Math.round(d.z) : '';
    if (key === G.signKey) return;
    G.signKey = key;
    if (G.sign) { R3.scene.remove(G.sign); G.sign.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); G.sign = null; }
    if (!d) return;
    var cv = document.createElement('canvas'); cv.width = 1024; cv.height = 320;
    var x = cv.getContext('2d');
    x.fillStyle = '#123a2a'; x.fillRect(0, 0, 1024, 320); x.strokeStyle = '#ffd34d'; x.lineWidth = 14; x.strokeRect(10, 10, 1004, 300);
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffd34d';
    var t = 'HOME OF ' + myName().toUpperCase(), sz = 96;
    do { x.font = '800 ' + sz + 'px "Barlow Condensed","Arial Narrow",sans-serif'; sz -= 4; } while (x.measureText(t).width > 940 && sz > 30);
    x.fillText(t, 512, 130); x.font = '700 52px "Barlow Condensed","Arial Narrow",sans-serif'; x.fillStyle = '#ffffff'; x.fillText(d.short, 512, 236);
    var tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    var g = new T.Group(); g.userData.nm = 1; g.userData.noHit = 1; g.name = 'online-home-sign';
    var board = new T.Mesh(new T.PlaneGeometry(3.2, 1), new T.MeshBasicMaterial({map: tex, side: T.DoubleSide, transparent: true}));
    board.position.y = 2.4; g.add(board);
    var postM = new T.MeshBasicMaterial({color: 0x2a2c30, transparent: true});
    [-1.5, 1.5].forEach(function (px) { var p = new T.Mesh(new T.BoxGeometry(.1, 2.9, .1), postM); p.position.set(px, 1.45, 0); g.add(p); });
    var y = gy(d.sx, d.sz); if (C.hmin) { try { y = Math.max(y, C.hmin(d.sx, d.sz, 1)); } catch (e) { /* ignore */ } }
    g.position.set(d.sx, y, d.sz); g.rotation.y = d.yaw;
    R3.scene.add(g); G.sign = g;
  }

  /* ------------------------------------------------------------------ places */
  function bld() { return ON && ON.bld ? ON.bld() : {B: {}, list: []}; }
  function okType(t) { return !ON.ms(t) || ON.isOpen(t); }
  var PC = {t: 0, v: []};
  function places() {
    if (!ready()) return [];
    var now = Date.now(); if (now - PC.t < 1000) return PC.v;
    PC.t = now; PC.v = mkPlaces(); return PC.v;
  }
  function mkPlaces() {
    var out = [], b = bld(), seen = {};
    var d = door(); if (d) out.push({k: 'home', label: 'My home', sub: d.label, ic: ICON.home, x: d.x, z: d.z, r: 4});
    var wk = work(); if (wk) out.push(wk);
    b.list.forEach(function (q) {
      if (seen[q.type] || !q.name || !okType(q.type)) return; seen[q.type] = 1;
      var p = q.door || {x: q.cx, y: q.cy};
      out.push({k: q.type, label: q.name, ic: ICON[q.type] || '📍', x: p.x / 10, z: p.y / 10, lot: q, r: 9, int: ON.has(q.type)});
    });
    var F = C.F || {};
    [['hosp', 'w_hosp', 'Hospital'], ['fire', 'w_fire', 'Fire station'], ['mayor', 'cityhall', 'City Hall'], ['train', 'w_train', 'Train station'],
      ['mall', 'w_mall', 'Shopping mall'], ['stadium', 'w_stad', 'Football stadium'], ['arena', 'w_arena', 'Arena'], ['port', 'w_port', 'Port'], ['air', 'w_air', 'Airport']].forEach(function (f) {
      var p = F[f[1]]; if (!p) return;
      if (f[1].indexOf('w_') === 0 && ON.ms(f[1]) && !ON.isOpen(f[1])) return;
      out.push({k: f[0], label: f[2], ic: ICON[f[0]], x: p[0], z: p[1], r: 30});
    });
    return out;
  }
  function work() {
    var s = S(), c = core(); if (!s.job || !c) return null;
    var j = c.jobByCode(s.job.job_code); if (!j) return null;
    var q = bld().B[j.business]; if (!q) return null;
    var p = q.door || {x: q.cx, y: q.cy};
    return {k: 'work', label: 'Work', sub: j.title + ' · ' + (q.name || ''), ic: ICON.work, x: p.x / 10, z: p.y / 10, r: 9};
  }
  function placeBy(k) { var l = places(); for (var i = 0; i < l.length; i++) if (l[i].k === k) return l[i]; return null; }

  /* ------------------------------------------------------------------ routing: A* on the road graph (CITY.G, px = metres x 10) */
  var EL = null;
  function edges() {
    if (EL) return EL;
    EL = [];
    C.G.E.forEach(function (e, key) { var a = Math.floor(key / 65536), b = key % 65536; if (a < b && e && e.P && e.P.length > 1) EL.push({a: a, b: b, e: e}); });
    return EL;
  }
  function edgeOf(a, b) { return C.G.E.get(a * 65536 + b); }
  /* the closest point of the network to (x, z) metres: {E: {a, b, e}, s (px along a->b), x, z, d} */
  function snap(x, z) {
    var px = x * 10, py = z * 10, best = null, bd = 1e18;
    edges().forEach(function (E) {
      var P = E.e.P, L = E.e.L;
      for (var i = 1; i < P.length; i++) {
        var p = P[i - 1], q = P[i], dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - p[0]) * dx + (py - p[1]) * dy) / l2));
        var cx = p[0] + dx * t, cy = p[1] + dy * t, d = (cx - px) * (cx - px) + (cy - py) * (cy - py);
        if (d < bd) { bd = d; best = {E: E, s: (L ? L[i - 1] : 0) + t * Math.sqrt(l2), x: cx / 10, z: cy / 10, d: Math.sqrt(d) / 10}; }
      }
    });
    return best;
  }
  /* the polyline of edge a->b between arc lengths s0 and s1 (px), in metres, in travel order */
  function part(e, s0, s1) {
    var P = e.P, L = e.L, out = [], fw = s1 >= s0, lo = Math.min(s0, s1), hi = Math.max(s0, s1), pts = [];
    var at = function (s) {
      for (var i = 1; i < P.length; i++) if (L[i] >= s || i === P.length - 1) { var l = (L[i] - L[i - 1]) || 1, t = Math.max(0, Math.min(1, (s - L[i - 1]) / l)); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]; }
      return P[P.length - 1];
    };
    pts.push(at(lo)); for (var i = 0; i < P.length; i++) if (L[i] > lo && L[i] < hi) pts.push(P[i]); pts.push(at(hi));
    if (!fw) pts.reverse();
    pts.forEach(function (p) { out.push([p[0] / 10, p[1] / 10]); });
    return out;
  }
  function route(x0, z0, x1, z1) {
    var A = snap(x0, z0), B = snap(x1, z1), N = C.G.nodes;
    if (!A || !B) return null;
    var pts = [[x0, z0]];
    if (A.E === B.E) {   /* same road: straight along it */
      pts = pts.concat(part(A.E.e, A.s, B.s)); pts.push([x1, z1]); return finish(pts);
    }
    /* Dijkstra / A* from the two ends of A's edge to the two ends of B's edge */
    var n = N.length, g = new Float64Array(n).fill(1e18), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n), open = [];
    var tx = B.x * 10, ty = B.z * 10, hh = function (i) { return Math.hypot(N[i].x - tx, N[i].y - ty); };
    var lenA = A.E.e.len, lenB = B.E.e.len;
    g[A.E.a] = A.s; g[A.E.b] = lenA - A.s; prev[A.E.a] = -2; prev[A.E.b] = -3; open.push(A.E.a, A.E.b);
    var goal = {}; goal[B.E.a] = B.s; goal[B.E.b] = lenB - B.s;
    var bestEnd = -1, bestCost = 1e18;
    while (open.length) {
      var bi = 0, bf = 1e18;
      for (var k = 0; k < open.length; k++) { var f = g[open[k]] + hh(open[k]); if (f < bf) { bf = f; bi = k; } }
      var u = open.splice(bi, 1)[0]; if (done[u]) continue; done[u] = 1;
      if (bf >= bestCost) break;
      if (goal[u] != null && g[u] + goal[u] < bestCost) { bestCost = g[u] + goal[u]; bestEnd = u; }
      var nb = N[u].nb || [];
      for (var m = 0; m < nb.length; m++) {
        var v = nb[m], e = edgeOf(u, v); if (!e) continue;
        var c2 = g[u] + e.len; if (c2 < g[v]) { g[v] = c2; prev[v] = u; open.push(v); }
      }
    }
    if (bestEnd < 0) return null;
    var chain = []; for (var w = bestEnd; w >= 0; w = prev[w]) chain.unshift(w);
    var first = chain[0];
    pts = pts.concat(part(A.E.e, A.s, first === A.E.a ? 0 : lenA));
    for (var i = 1; i < chain.length; i++) { var ee = edgeOf(chain[i - 1], chain[i]); pts = pts.concat(part(ee, 0, ee.len)); }
    pts = pts.concat(part(B.E.e, bestEnd === B.E.a ? 0 : lenB, B.s));
    pts.push([x1, z1]);
    return finish(pts);
  }
  function finish(pts) {
    var o = [pts[0]];
    for (var i = 1; i < pts.length; i++) { var p = o[o.length - 1]; if (Math.hypot(pts[i][0] - p[0], pts[i][1] - p[1]) > .3) o.push(pts[i]); }
    var cum = [0]; for (var k = 1; k < o.length; k++) cum.push(cum[k - 1] + Math.hypot(o[k][0] - o[k - 1][0], o[k][1] - o[k - 1][1]));
    return {pts: o, cum: cum, len: cum[cum.length - 1]};
  }
  /* where the player is along the route: {s metres, d metres off the line} */
  function project(R, x, z) {
    var best = 1e18, bs = 0, P = R.pts;
    for (var i = 1; i < P.length; i++) {
      var p = P[i - 1], q = P[i], dx = q[0] - p[0], dz = q[1] - p[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / l2));
      var d = Math.hypot(p[0] + dx * t - x, p[1] + dz * t - z); if (d < best) { best = d; bs = R.cum[i - 1] + t * Math.sqrt(l2); }
    }
    return {s: bs, d: best};
  }
  function pointAt(R, s) {
    var P = R.pts, c = R.cum; s = Math.max(0, Math.min(R.len, s));
    for (var i = 1; i < P.length; i++) if (c[i] >= s) { var l = (c[i] - c[i - 1]) || 1, t = (s - c[i - 1]) / l; return {x: P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, z: P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t, dx: (P[i][0] - P[i - 1][0]) / l, dz: (P[i][1] - P[i - 1][1]) / l}; }
    var a = P[P.length - 2] || P[0], b = P[P.length - 1]; var ll = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return {x: b[0], z: b[1], dx: (b[0] - a[0]) / ll, dz: (b[1] - a[1]) / ll};
  }
  function me() { var w = walk(); return w && w.pos ? w.pos() : null; }
  function setDest(p) {
    PC.t = 0;
    if (!ready() || !p) return;
    G.dest = {k: p.k, label: p.label, ic: p.ic || ICON.pin, x: p.x, z: p.z, r: p.r || 8};
    G.arrived = false; G.route = null; G.guideAt = -1e9; reroute(true);
    paintChip(); if (G.mapOn) drawMap();
  }
  function clearDest() { G.dest = null; G.route = null; G.arrived = false; guideClear(); paintChip(); if (G.mapOn) { drawMap(); paintList(); } }
  function reroute(force) {
    var p = me(); if (!G.dest || !p) return;
    var o = p.inside && p.door ? p.door : p;
    if (!force && G.route) { var pr = project(G.route, o.x, o.z); if (pr.d < 18) return; }
    G.route = route(o.x, o.z, G.dest.x, G.dest.z); G.guideAt = -1e9;
  }
  function goTo(k) { var p = placeBy(k); if (p) setDest(p); }
  function canRoute() { return walking() && ready(); }

  /* ------------------------------------------------------------------ ground guide: a ribbon and chevrons on the next 150 m */
  function guideClear() { if (G.guide && R3) { R3.scene.remove(G.guide.g); G.guide.g.visible = false; } }
  function guideTick(p) {
    if (!G.route || !p || p.inside || G.arrived) { if (G.guide) G.guide.g.visible = false; return; }
    if (!G.guide) {
      var g = new T.Group(); g.userData.nm = 1; g.userData.noHit = 1; g.name = 'online-gps-guide';
      var sh = new T.Shape(); sh.moveTo(0, .7); sh.lineTo(.8, -.5); sh.lineTo(0, -.15); sh.lineTo(-.8, -.5); sh.closePath();
      var cg = new T.ShapeGeometry(sh); cg.rotateX(-Math.PI / 2);
      var mat = new T.MeshBasicMaterial({color: 0xffd34d, transparent: true, opacity: .92, depthWrite: false, side: T.DoubleSide});
      var inst = new T.InstancedMesh(cg, mat, 40); inst.frustumCulled = false; inst.renderOrder = 3;
      var rm = new T.MeshBasicMaterial({color: 0x2f9bff, transparent: true, opacity: .55, depthWrite: false, side: T.DoubleSide});
      var rib = new T.Mesh(new T.BufferGeometry(), rm); rib.frustumCulled = false; rib.renderOrder = 2;
      var beam = new T.Mesh(new T.CylinderGeometry(.6, .6, 40, 12, 1, true), new T.MeshBasicMaterial({color: 0xffd34d, transparent: true, opacity: .35, depthWrite: false, side: T.DoubleSide}));
      g.add(rib, inst, beam); G.guide = {g: g, inst: inst, rib: rib, beam: beam, m: new T.Matrix4(), q: new T.Quaternion(), v: new T.Vector3(), s: new T.Vector3(1, 1, 1), up: new T.Vector3(0, 1, 0)};
    }
    var GD = G.guide; if (GD.g.parent !== R3.scene) R3.scene.add(GD.g);
    GD.g.visible = true;
    var s0 = G.along; if (Math.abs(s0 - G.guideAt) < 1.5) return; G.guideAt = s0;
    var LEN = 150, s1 = Math.min(G.route.len, s0 + LEN), pos = [], idx = [], k = 0;
    for (var s = s0; s <= s1 + .01; s += 2) {
      var q = pointAt(G.route, s), nx = -q.dz * .35, nz = q.dx * .35, y = gy(q.x, q.z) + .06;
      pos.push(q.x + nx, y, q.z + nz, q.x - nx, y, q.z - nz);
      if (k) { var b = (k - 1) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } k++;
    }
    var geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    GD.rib.geometry.dispose(); GD.rib.geometry = geo;
    var n = 0;
    for (var s2 = s0 + 4; s2 < s1 && n < 40; s2 += 6, n++) {
      var a = pointAt(G.route, s2);
      GD.q.setFromAxisAngle(GD.up, Math.atan2(-a.dx, -a.dz));
      GD.v.set(a.x, gy(a.x, a.z) + .1, a.z); GD.m.compose(GD.v, GD.q, GD.s); GD.inst.setMatrixAt(n, GD.m);
    }
    GD.inst.count = n; GD.inst.instanceMatrix.needsUpdate = true;
    GD.beam.position.set(G.dest.x, gy(G.dest.x, G.dest.z) + 20, G.dest.z);
  }

  /* ------------------------------------------------------------------ HUD: GPS chip, Map / Go home buttons, minimap zoom */
  var H = {};
  function hudBuild() {
    var L = document.getElementById('fpLayer'); if (!L || H.chip) return !!H.chip;
    H.chip = el('div', 'gp-chip'); H.chip.hidden = true; H.chip.setAttribute('role', 'status');
    H.bar = el('div', 'gp-bar');
    H.map = btn('gp-b', 'Map', function () { openMap(); }, 'Open the city map (M)'); H.map.prepend(el('kbd', null, 'M'));
    H.home = btn('gp-b', 'Go home', function () { goHome(); }, 'Set the GPS to my home');
    H.bar.append(H.map, H.home);
    H.zoom = el('div', 'gp-zoom');
    H.zoom.append(btn('gp-z', '+', function () { G.miniR = Math.max(60, G.miniR / 1.5); }, 'Zoom the minimap in'), btn('gp-z', '−', function () { G.miniR = Math.min(540, G.miniR * 1.5); }, 'Zoom the minimap out'));
    L.append(H.chip, H.bar, H.zoom);
    [H.map, H.home].concat([].slice.call(H.zoom.children)).forEach(function (b) { b.addEventListener('pointerdown', function (e) { e.stopPropagation(); }); });
    H.chip.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    return true;
  }
  function btn(cls, text, fn, label) { var b = el('button', cls, text); b.type = 'button'; if (label) b.setAttribute('aria-label', label); b.addEventListener('click', function (e) { e.stopPropagation(); fn(); }); return b; }
  function goHome() {
    if (!ready()) return;
    var p = placeBy('home'); if (!p) { var w = walk(); if (w) w.toast('Your home is not ready yet: sign in and try again.'); return; }
    setDest(p);
  }
  function paintChip() {
    if (!H.chip) return;
    if (!G.dest || !walking()) { H.chip.hidden = true; return; }
    H.chip.hidden = false;
    var left = G.route ? Math.max(0, G.route.len - G.along) : null, p = me();
    var line = G.arrived ? 'You have arrived' : left != null ? dist(left) + ' to go' : 'No road route: head ' + compass(p);
    if (!H.ct) { H.ct = el('span', 'gp-ct'); H.cb = el('b'); H.cs = el('small'); H.ct.append(H.cb, H.cs); H.chip.append(H.ct, btn('gp-cx', '✕', clearDest, 'Clear the route')); }
    var top = G.dest.ic + ' ' + G.dest.label; if (H.cb.textContent !== top) H.cb.textContent = top; if (H.cs.textContent !== line) H.cs.textContent = line;
  }
  function compass(p) {
    if (!p || !G.dest) return '';
    var a = Math.atan2(G.dest.x - p.x, -(G.dest.z - p.z)) * 180 / Math.PI; a = (a + 360) % 360;
    return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(a / 45) % 8];
  }
  /* minimap layer (walk.js drawMap calls this after its roads): route, icons, home. ctx untransformed, W px, S px/m */
  function mini(x, W, Sc, P) {
    if (!ready()) return;
    var c = Math.cos(P.yaw), s = Math.sin(P.yaw), h = W / 2;
    var sp = function (wx, wz) { var dx = (wx - P.x) * Sc, dz = (wz - P.z) * Sc; return [h + dx * c - dz * s, h + dx * s + dz * c]; };
    x.save(); x.beginPath(); x.arc(h, h, h - 2, 0, 6.2832); x.clip();
    if (G.route) {
      x.lineCap = 'round'; x.lineJoin = 'round';
      x.beginPath(); G.route.pts.forEach(function (p, i) { var q = sp(p[0], p[1]); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); });
      x.strokeStyle = 'rgba(10,20,40,.85)'; x.lineWidth = 9; x.stroke(); x.strokeStyle = '#ffd34d'; x.lineWidth = 5; x.stroke();
    }
    x.font = '22px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    var R = G.miniR * 1.2;
    places().forEach(function (p) {
      if (Math.abs(p.x - P.x) > R || Math.abs(p.z - P.z) > R) return;
      var q = sp(p.x, p.z); x.fillStyle = p.k === 'home' ? 'rgba(255,211,77,.95)' : 'rgba(255,255,255,.85)';
      x.beginPath(); x.arc(q[0], q[1], 15, 0, 6.2832); x.fill(); x.fillStyle = '#000'; x.fillText(p.ic, q[0], q[1] + 1);
    });
    if (G.dest) { var dq = sp(G.dest.x, G.dest.z), dd = Math.hypot(dq[0] - h, dq[1] - h);
      if (dd > h - 16) { dq = [h + (dq[0] - h) / dd * (h - 16), h + (dq[1] - h) / dd * (h - 16)]; }
      x.fillStyle = '#e8322a'; x.beginPath(); x.arc(dq[0], dq[1], 9, 0, 6.2832); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 3; x.stroke(); }
    x.restore();
  }

  /* ------------------------------------------------------------------ the full-screen map */
  var MP = {};
  function mapBuild() {
    if (MP.root) return;
    MP.root = el('div', 'gp-map'); MP.root.hidden = true; MP.root.setAttribute('role', 'dialog'); MP.root.setAttribute('aria-modal', 'true'); MP.root.setAttribute('aria-label', 'City map');
    MP.cv = el('canvas', 'gp-cv'); MP.cv.setAttribute('aria-label', 'Map of Motoropolis. Click a place to set the GPS.');
    var head = el('div', 'gp-head'); MP.title = el('h2', null, 'City map'); MP.sub = el('p', 'gp-sub', '');
    var tx = el('div', 'gp-ht'); tx.append(MP.title, MP.sub);
    MP.x = btn('gp-x', '✕', closeMap, 'Close the map');
    head.append(tx, MP.x);
    var side = el('div', 'gp-side'); MP.list = el('ul', 'gp-list'); MP.acts = el('div', 'gp-acts'); side.append(el('h3', null, 'Go to'), MP.list, MP.acts);
    var z = el('div', 'gp-mz'); z.append(btn('gp-z', '+', function () { zoom(1.4); }, 'Zoom in'), btn('gp-z', '−', function () { zoom(1 / 1.4); }, 'Zoom out'), btn('gp-z gp-zc', '◎', function () { center(); }, 'Centre on me'));
    MP.root.append(MP.cv, head, side, z);
    document.body.append(MP.root);
    MP.root.addEventListener('keydown', function (e) { if (e.key === 'Escape' || e.code === 'KeyM') { e.preventDefault(); e.stopPropagation(); closeMap(); } });
    var drag = null;
    MP.cv.addEventListener('pointerdown', function (e) { drag = {x: e.clientX, y: e.clientY, cx: MP.v.cx, cz: MP.v.cz, moved: false, id: e.pointerId}; try { MP.cv.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } });
    MP.cv.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 6) drag.moved = true;
      if (drag.moved) { MP.v.cx = drag.cx - dx / MP.v.s; MP.v.cz = drag.cz - dy / MP.v.s; drawMap(); }
    });
    MP.cv.addEventListener('pointerup', function (e) { if (!drag) return; var d = drag; drag = null; if (!d.moved) pick(e.clientX, e.clientY); });
    MP.cv.addEventListener('pointercancel', function () { drag = null; });
    MP.cv.addEventListener('wheel', function (e) { e.preventDefault(); var r = MP.cv.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top); }, {passive: false});
    window.addEventListener('resize', function () { if (G.mapOn) { size(); drawMap(); } });
  }
  function size() { var r = MP.root.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1); MP.cv.width = Math.round(r.width * d); MP.cv.height = Math.round(r.height * d); MP.d = d; MP.W = r.width; MP.H = r.height; }
  function fitS() { var b = C.bounds; return Math.min(MP.W / (b.x1 - b.x0), MP.H / (b.z1 - b.z0)) * .95; }
  function zoom(k, sx, sy) {
    var v = MP.v; if (sx == null) { sx = MP.W / 2; sy = MP.H / 2; }
    var wx = v.cx + (sx - MP.W / 2) / v.s, wz = v.cz + (sy - MP.H / 2) / v.s;
    v.s = Math.max(fitS() * .8, Math.min(8, v.s * k));
    v.cx = wx - (sx - MP.W / 2) / v.s; v.cz = wz - (sy - MP.H / 2) / v.s; drawMap();
  }
  function center() { var p = me(); if (p) { var o = p.inside && p.door ? p.door : p; MP.v.cx = o.x; MP.v.cz = o.z; } drawMap(); }
  function openMap() {
    if (!ready()) return;
    mapBuild(); var w = walk(); if (w && w.hold) w.hold(true);
    MP.root.hidden = false; G.mapOn = true; size();
    if (!MP.v) MP.v = {cx: 0, cz: 0, s: 1};
    MP.v.s = Math.max(fitS() * 2.2, 0.9); center();
    paintList(); MP.x.focus({preventScroll: true});
  }
  function closeMap() { if (!G.mapOn) return; G.mapOn = false; MP.root.hidden = true; var w = walk(); if (w && w.hold) w.hold(false); }
  function w2s(x, z) { var v = MP.v; return [(x - v.cx) * v.s + MP.W / 2, (z - v.cz) * v.s + MP.H / 2]; }
  function pick(cx, cy) {
    var r = MP.cv.getBoundingClientRect(), sx = cx - r.left, sy = cy - r.top, best = null, bd = 22;
    places().forEach(function (p) { var q = w2s(p.x, p.z), d = Math.hypot(q[0] - sx, q[1] - sy); if (d < bd) { bd = d; best = p; } });
    if (!best) {   /* a building lot under the click, else a pin on the nearest road */
      var wx = MP.v.cx + (sx - MP.W / 2) / MP.v.s, wz = MP.v.cz + (sy - MP.H / 2) / MP.v.s;
      var pl = places().filter(function (p) { return p.lot && ON.doorAt(wx * 10, wz * 10, 0) === p.k; })[0];
      if (pl) best = pl;
      else { var sn = snap(wx, wz); if (!sn) return; best = {k: 'pin', label: 'Map pin', ic: ICON.pin, x: sn.d < 25 ? wx : sn.x, z: sn.d < 25 ? wz : sn.z, r: 8}; }
    }
    setDest(best); paintList();
  }
  function paintList() {
    if (!MP.list) return;
    var p = me(), o = p && (p.inside && p.door ? p.door : p), all = places(), order = [];
    QUICK.forEach(function (k) { var q = all.filter(function (x) { return x.k === k; })[0]; if (q) order.push(q); });
    all.forEach(function (q) { if (QUICK.indexOf(q.k) < 0) order.push(q); });
    MP.list.textContent = '';
    order.forEach(function (q) {
      var li = el('li'), b = el('button', 'gp-row' + (G.dest && G.dest.k === q.k ? ' on' : '')); b.type = 'button';
      var t = el('span', 'gp-rt'); t.append(el('b', null, q.label), el('small', null, (q.sub ? q.sub + ' · ' : '') + (o ? dist(Math.hypot(q.x - o.x, q.z - o.z)) + ' away' : '')));
      b.append(el('span', 'gp-ic', q.ic), t); b.addEventListener('click', function () { setDest(q); paintList(); var v = MP.v; v.cx = q.x; v.cz = q.z; drawMap(); });
      li.append(b); MP.list.append(li);
    });
    MP.acts.textContent = '';
    if (G.dest) MP.acts.append(btn('gp-a', 'Clear route', clearDest));
    var h = placeBy('home');
    if (h && o) {
      var R = route(o.x, o.z, h.x, h.z), m = R ? R.len : Math.hypot(h.x - o.x, h.z - o.z), fare = taxiFare(m);
      MP.acts.append(btn('gp-a gp-taxi', 'Taxi home · ' + fare + ' TC', function () { taxi(m, h, fare); }, 'Take a taxi home for ' + fare + ' TC'));
      MP.acts.append(el('small', 'gp-note', 'Taxi: 5 TC + 0.5 TC per 100 m (328 ft) of road. Route home: ' + dist(m) + '.'));
    }
    MP.sub.textContent = G.dest ? G.dest.ic + ' ' + G.dest.label + (G.route ? ' · ' + dist(Math.max(0, G.route.len - G.along)) : '') : 'Click a place, or anywhere, to set the GPS.';
  }
  function taxiFare(m) { return Math.round(5 + .5 * Math.ceil(Math.min(3000, Math.max(0, m || 0)) / 100)); }   /* = public.taxi_fare() */
  function taxi(m, h, fare) {
    var c = core(), w = walk(); if (!c || !w) return;
    var bal = Number(S().balance) || 0;
    if (bal < fare) { MP.sub.textContent = 'Not enough TC for the taxi (' + fare + ' TC).'; return; }
    var go = function () {
      closeMap(); var d = door() || h; w.teleport(d.x, d.z, d.yaw || 0);
      clearDest(); w.toast('Taxi: you are home. -' + fare + ' TC');
    };
    if (c.mock) { window.MTPOnline.mockSpend(fare, 'taxi:home'); var l = S().ledger; if (l && l[0]) l[0].kind = 'taxi'; go(); return; }
    MP.sub.textContent = 'Calling a taxi…';
    c.sb().rpc('taxi_home', {p_metres: Math.round(m), p_x: h.x, p_z: h.z}).then(function (r) {
      if (r.error) throw r.error; go(); c.refresh();
    }).catch(function (e) { MP.sub.textContent = (e && e.message) || 'The taxi could not come.'; });
  }
  function drawMap() {
    if (!G.mapOn || !ready()) return;
    var x = MP.cv.getContext('2d'), d = MP.d, v = MP.v;
    x.setTransform(d, 0, 0, d, 0, 0); x.fillStyle = '#0b1f3d'; x.fillRect(0, 0, MP.W, MP.H);
    x.save(); x.translate(MP.W / 2, MP.H / 2); x.scale(v.s, v.s); x.translate(-v.cx, -v.cz);
    var b = C.bounds; x.fillStyle = '#12305a'; x.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0);
    x.lineCap = 'round'; x.lineJoin = 'round';
    (C.roads || []).forEach(function (r) { x.strokeStyle = r.k === 'hwy' ? '#e8b15a' : '#c9d6ea'; x.lineWidth = Math.max(2 / v.s, r.w || 8); x.beginPath(); r.P.forEach(function (p, i) { if (i) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); }); x.stroke(); });
    if (C.rail && ON.open('w_train')) { x.strokeStyle = '#8a7a62'; x.lineWidth = 3 / v.s; x.setLineDash([8 / v.s, 6 / v.s]); x.beginPath(); C.rail.forEach(function (p, i) { if (i) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); }); x.stroke(); x.setLineDash([]); }
    /* building lots */
    bld().list.forEach(function (q) {
      if (!q.name) return;
      x.save(); x.translate(q.cx / 10, q.cy / 10); x.rotate(q.rot || 0);
      x.fillStyle = okType(q.type) ? 'rgba(255,122,26,.35)' : 'rgba(160,170,190,.18)'; x.strokeStyle = 'rgba(255,211,77,.6)'; x.lineWidth = 1.5 / v.s;
      x.fillRect(-q.w / 20, -q.h / 20, q.w / 10, q.h / 10); x.strokeRect(-q.w / 20, -q.h / 20, q.w / 10, q.h / 10); x.restore();
    });
    /* apartment blocks and the player's house plot */
    var SA = C.slots.apart || [], nb = built(); x.fillStyle = 'rgba(200,210,230,.35)';
    for (var i = 0; i < Math.min(SA.length, nb.apart); i++) x.fillRect(SA[i][0] - 5.5, SA[i][1] - 5.5, 11, 11);
    if (G.route) {
      x.beginPath(); G.route.pts.forEach(function (p, k) { if (k) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); });
      x.strokeStyle = '#0a1428'; x.lineWidth = Math.max(9 / v.s, 7); x.stroke(); x.strokeStyle = '#ffd34d'; x.lineWidth = Math.max(5 / v.s, 4); x.stroke();
    }
    x.restore();
    /* icons and names (screen space) */
    x.textAlign = 'center'; x.textBaseline = 'middle';
    places().forEach(function (p) {
      var q = w2s(p.x, p.z); if (q[0] < -40 || q[1] < -40 || q[0] > MP.W + 40 || q[1] > MP.H + 40) return;
      var hot = p.k === 'home' || p.k === 'work';
      x.fillStyle = hot ? '#ffd34d' : '#ffffff'; x.beginPath(); x.arc(q[0], q[1], hot ? 15 : 13, 0, 6.2832); x.fill();
      x.strokeStyle = '#0a1428'; x.lineWidth = 2; x.stroke();
      x.font = (hot ? 17 : 15) + 'px sans-serif'; x.fillStyle = '#000'; x.fillText(p.ic, q[0], q[1] + 1);
      if (v.s > fitS() * 1.6 || hot) {
        x.font = '700 13px "Barlow Condensed","Arial Narrow",sans-serif'; var t = p.label, tw = x.measureText(t).width;
        x.fillStyle = 'rgba(10,20,40,.82)'; x.fillRect(q[0] - tw / 2 - 5, q[1] + 16, tw + 10, 18); x.fillStyle = hot ? '#ffd34d' : '#e6eefa'; x.fillText(t, q[0], q[1] + 25);
      }
    });
    if (G.dest) { var dq = w2s(G.dest.x, G.dest.z); x.fillStyle = '#e8322a'; x.beginPath(); x.moveTo(dq[0], dq[1]); x.arc(dq[0], dq[1] - 22, 10, Math.PI * .8, Math.PI * 2.2); x.closePath(); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(dq[0], dq[1] - 22, 4, 0, 6.2832); x.fill(); }
    var p = me();
    if (p) {
      var o = p.inside && p.door ? p.door : p, pq = w2s(o.x, o.z);
      x.save(); x.translate(pq[0], pq[1]); x.rotate(-p.yaw);
      x.fillStyle = '#2f9bff'; x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, -16); x.lineTo(11, 12); x.lineTo(0, 6); x.lineTo(-11, 12); x.closePath(); x.stroke(); x.fill(); x.restore();
    }
    /* scale bar */
    var m = 100; while (m * v.s < 60) m *= 2; while (m * v.s > 160) m /= 2;
    var bw = Math.max(m * v.s, 110), bx0 = MP.W - 80 - bw - 16, by = MP.W <= 700 ? 12 + 84 : MP.H - 44;
    x.fillStyle = 'rgba(10,20,40,.8)'; x.fillRect(bx0, by, bw + 16, 32); x.fillStyle = '#fff'; x.fillRect(bx0 + 8, by + 22, m * v.s, 4);
    x.font = '700 12px sans-serif'; x.textAlign = 'left'; x.fillText(n0(m) + ' m / ' + n0(m * M2FT) + ' ft', bx0 + 8, by + 11);
  }

  /* ------------------------------------------------------------------ the Go to menu: My home at the top */
  window.__ONGOTO = function (body, tab) {
    if (!ready() || !body) return;
    var d = door(); if (!d) return;
    var sec = el('div', 'gp-gt'), ul = el('ul', 'gt-list'), li = el('li', 'gt-row'), go = el('button', 'gt-go'); go.type = 'button';
    var tx = el('span', 'gt-tx'); tx.append(el('b', null, 'My home'), el('small', null, d.label + ' · Home of ' + myName()));
    go.append(el('span', 'gt-ic', ICON.home), tx); go.setAttribute('aria-label', 'My home, ' + d.label);
    go.addEventListener('click', function () { if (walking()) { closeGoto(); goHome(); } else fly(d); });
    li.append(go);
    var inB = el('button', 'gt-in', walking() ? 'GPS ▶' : 'Inside ▶'); inB.type = 'button';
    inB.addEventListener('click', function () { closeGoto(); if (walking()) goHome(); else enterOwn(); });
    li.append(inB); ul.append(li);
    sec.append(el('h3', 'gt-h', 'My home'), ul);
    body.insertBefore(sec, body.firstChild);
  };
  function closeGoto() { var p = document.getElementById('goto'); if (p) p.hidden = true; }
  function fly(d) { closeGoto(); if (R3.mode() === 'in') R3.exitIn(); var c = R3.cam; c.tx = d.x; c.tz = d.z; c.dist = 60; c.pitch = .55; c.yaw = d.yaw + Math.PI; }
  function enterOwn() {
    var go = function (n) { if (!window.__ONHM) return; if (R3.mode() === 'in') { if (wantOwn()) return; R3.exitIn(); if (n < 40) setTimeout(function () { go(n + 1); }, 150); return; } window.__ONHM.want('@me'); R3.enterIn('home'); };
    go(0);
  }

  /* ------------------------------------------------------------------ loop */
  function tick() {
    if (!ready()) return;
    signTick();
    if (!walking()) { if (H.chip) H.chip.hidden = true; return; }
    hudBuild();
    var p = me();
    if (G.dest && p) {
      var o = p.inside && p.door ? p.door : p;
      reroute(false);
      if (G.route) { var pr = project(G.route, o.x, o.z); G.along = pr.s; }
      if (!G.arrived && Math.hypot(o.x - G.dest.x, o.z - G.dest.z) < (G.dest.r || 8)) {
        G.arrived = true; var w = walk(); if (w) w.toast('You have arrived: ' + G.dest.label);
        setTimeout(function () { if (G.arrived) clearDest(); }, 8000);
      }
      guideTick(p);
    } else if (G.guide) G.guide.g.visible = false;
    paintChip();
    if (G.mapOn) { drawMap(); }
  }
  function boot() {
    setInterval(tick, 250);
    window.addEventListener('keydown', function (e) {
      if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      var t = e.target; if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      if (!walking() || (G.mapOn)) return;
      var w = walk(); if (w && w.paused && w.paused() && !G.mapOn && document.querySelector('.iv-ov:not([hidden]),.ec-dlg:not([hidden])')) return;
      e.preventDefault(); openMap();
    });
    var css = el('style'); css.id = 'gps-css'; css.textContent = CSS; document.head.appendChild(css);
  }
  var CSS = [
    '.gp-chip{position:absolute;left:50%;top:calc(max(12px,env(safe-area-inset-top)) + 136px);transform:translateX(-50%);display:flex;align-items:center;gap:8px;max-width:calc(100vw - 32px);box-sizing:border-box;padding:6px 6px 6px 14px;border-radius:12px;background:rgba(10,26,52,.9);border:1px solid rgba(255,211,77,.7);pointer-events:auto}',
    '.gp-chip[hidden],.gp-map[hidden]{display:none}',
    '.gp-ct{display:flex;flex-direction:column;min-width:0}.gp-ct b{font:800 16px/1.15 var(--display,"Barlow Condensed",sans-serif);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.gp-ct small{font-size:13px;color:#ffd34d}',
    '.gp-cx{min-width:36px;min-height:36px;border:0;border-radius:9px;background:#2b4b7c;color:#fff;font-size:16px;cursor:pointer}',
    '.gp-bar{position:absolute;right:max(16px,env(safe-area-inset-right));top:calc(max(12px,env(safe-area-inset-top)) + 184px);display:flex;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:auto}',
    '.gp-b{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border:0;border-radius:12px;background:rgba(10,26,52,.86);color:#fff;font:800 15px/1 var(--display,"Barlow Condensed",sans-serif);letter-spacing:.06em;text-transform:uppercase;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.3)}',
    '.gp-b kbd{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:6px;background:#ffd34d;color:#1b1d22;font:800 14px/1 var(--mono,monospace)}',
    '.gp-zoom{position:absolute;right:calc(max(16px,env(safe-area-inset-right)) + 128px);top:calc(max(12px,env(safe-area-inset-top)) + 56px);display:flex;flex-direction:column;gap:6px;pointer-events:auto}',
    'html:not(.onfp) .gp-zoom{display:none}',
    '.gp-z{min-width:44px;min-height:44px;border:0;border-radius:10px;background:rgba(10,26,52,.86);color:#fff;font:800 22px/1 sans-serif;cursor:pointer}',
    '.gp-b:focus-visible,.gp-z:focus-visible,.gp-cx:focus-visible,.gp-row:focus-visible,.gp-a:focus-visible,.gp-x:focus-visible{outline:2px solid #fff;outline-offset:2px}',
    '.gp-map{position:fixed;inset:0;z-index:150;background:#0b1f3d;color:#fff;font:15px/1.35 var(--body,"Barlow",sans-serif)}',
    '.gp-cv{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair}',
    '.gp-head{position:absolute;left:16px;right:16px;top:max(12px,env(safe-area-inset-top));display:flex;align-items:flex-start;justify-content:space-between;gap:12px;pointer-events:none}',
    '.gp-ht{padding:10px 14px;border-radius:12px;background:rgba(10,26,52,.9);min-width:0}.gp-ht h2{margin:0;font:800 22px/1.1 var(--display,"Barlow Condensed",sans-serif);letter-spacing:.04em;text-transform:uppercase}',
    '.gp-sub{margin:2px 0 0;font-size:14px;color:#ffd34d}',
    '.gp-x{pointer-events:auto;min-width:48px;min-height:48px;border:0;border-radius:12px;background:#e8322a;color:#fff;font-size:20px;cursor:pointer}',
    '.gp-side{position:absolute;left:16px;top:96px;bottom:16px;width:300px;display:flex;flex-direction:column;gap:8px;padding:12px;box-sizing:border-box;border-radius:14px;background:rgba(10,26,52,.92);overflow:hidden}',
    '.gp-side h3{margin:0;font:800 14px/1 var(--display,sans-serif);letter-spacing:.12em;text-transform:uppercase;color:#9fb6d8}',
    '.gp-list{list-style:none;margin:0;padding:0;overflow:auto;flex:1;display:flex;flex-direction:column;gap:4px}',
    '.gp-row{width:100%;display:flex;align-items:center;gap:10px;min-height:44px;padding:4px 8px;border:0;border-radius:10px;background:transparent;color:#fff;text-align:left;cursor:pointer;font:inherit}',
    '.gp-row:hover{background:rgba(255,255,255,.08)}.gp-row.on{background:rgba(255,211,77,.2)}',
    '.gp-ic{display:inline-grid;place-items:center;width:32px;height:32px;flex:0 0 32px;border-radius:50%;background:#fff;color:#000;font-size:17px}',
    '.gp-rt{display:flex;flex-direction:column;min-width:0}.gp-rt b{font-weight:700}.gp-rt small{font-size:12.5px;color:#b8cdea;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.gp-acts{display:flex;flex-direction:column;gap:6px}',
    '.gp-a{min-height:44px;border:0;border-radius:10px;background:#2b4b7c;color:#fff;font:800 15px/1 var(--display,"Barlow Condensed",sans-serif);letter-spacing:.05em;text-transform:uppercase;cursor:pointer}',
    '.gp-taxi{background:#ffd34d;color:#1b1d22}.gp-note{font-size:12.5px;color:#b8cdea}',
    '.gp-mz{position:absolute;right:16px;bottom:max(16px,env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:6px}',
    '@media (max-width:700px){.gp-side{left:0;right:0;top:auto;bottom:0;width:auto;max-height:40vh;border-radius:14px 14px 0 0;padding-bottom:max(12px,env(safe-area-inset-bottom))}.gp-mz{bottom:calc(40vh + 12px)}',
    ' .gp-bar{top:calc(max(12px,env(safe-area-inset-top)) + 160px)}.gp-zoom{right:calc(max(16px,env(safe-area-inset-right)) + 104px)}.gp-chip{top:calc(max(12px,env(safe-area-inset-top)) + 150px)}}'
  ].join('\n');
  window.MTPGps = {goTo: goTo, goHome: goHome, setDest: setDest, clear: clearDest, openMap: openMap, closeMap: closeMap, canRoute: canRoute,
    atMyDoor: atMyDoor, door: door, inOwnHome: inOwnHome, wantOwn: wantOwn, enterOwn: enterOwn, mini: mini, miniR: function () { return G.miniR; },
    places: places, route: function (a, b, c, d) { return ready() ? route(a, b, c, d) : null; }, state: function () { return G; }};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
