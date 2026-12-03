/* Motoropolis Online: on-foot first-person play mode ("Enter the city").
   Injected by tools/build_online.py as the third classic <script>, after the city script and online.js. Talks to the
   city through three hooks that build_online.py adds to this page only: window.__ONR3 (the 3D view), R3.__on (three,
   CITY, door tests, the interior in use) and window.__ONFP.place() (placeCam hands the camera over while walking).
   Desktop: click to look (pointer lock), WASD / arrows to walk, Shift to run, Space to jump, E to enter a building,
   Esc pauses (then Exit). Phones: left thumb joystick, drag anywhere else to look, on-screen buttons.
   Collision: rays against the meshes near the player (buildings, walls, props, platforms), ground = CITY.gy() terrain
   plus any floor/step under the feet. Position: saved per player on the server (save_position RPC) every 15 s while
   walking, on exit and when the tab is hidden; first visit spawns at the train station (or the central plaza).
   ?mock=1 keeps the position in localStorage. No subscriber numbers here.
   Scale: the body (eye 1.66 m, radius, step, knee/chest rays), speeds, gravity and jump are kept in metres and converted
   to each scene's units on entering it (setScale / measureScale: the standing people in the room are the ruler, with
   SCALE_OVR for the city and the house). */
(function () {
  'use strict';
  var SB_URL = 'https://bxjitnmvmjbampgyrsxf.supabase.co';
  var qs = new URLSearchParams(location.search);
  var MOCK = qs.get('mock') === '1';
  var LSKEY = 'mtp-online-pos-mock';
  /* TEST ONLY (?tp=1): anyone can walk without signing in (guest position kept in this browser, no money or jobs until
     they sign in), and the view starts in third person behind the player's own avatar. V switches first / third person. */
  var FREE = qs.get('tp') === '1';
  var GKEY = 'mtp-online-pos-guest';
  var TP = {on: FREE, o: null, loading: false, d: 0, h: 0, lx: 1e9, lz: 1e9, far: 3.6, piv: 1.5, hide: false};
  // Body and movement in real metres. Each scene is built at its own scale (the city in metres; the interiors at about
  // 1.5x, the house's furniture at about 2.5x), so every value below is multiplied by SC.k = scene units per metre.
  var REAL = {eye: 1.66, rad: .32, step: .5, knee: .55, chest: 1.35, walk: 4.2, run: 8.5, inWalk: .72, grav: 18, jump: 5, near: .1};
  var EYE, RAD, STEP, KNEE, CHEST, WALK, RUN, GRAV, JUMP, NEAR;
  var SC = {k: 1, src: 'city', auto: null, ppl: 0};
  // Per-scene override of the automatic measurement, in scene units per metre, from the room's own furniture and doors
  // (measured in the source: door / counter / desk heights against real ones). Used where the people in the room are not
  // a good ruler. city: the map, roads, kerbs and platforms are authored in metres (people are 1.8-1.94 m there).
  // home: furniture is built at ~2.4-2.7x (door 5.4, desk 2.06, kitchen top 2.48, fridge 6.2) while the people are 1.5x
  // and the car 2x the city's; 1.9 splits the difference so the desk and counter land near waist height and the
  // residents are still a believable adult height.
  var SCALE_OVR = {city: 1, home: 1.9};
  var PERSON_M = 1.75;   // a standing adult model in any scene stands for 1.75 m
  function setScale(k, src) {
    if (!(k > .2 && k < 6)) k = 1;
    SC.k = k; SC.src = src || SC.src;
    EYE = REAL.eye * k; RAD = REAL.rad * k; STEP = REAL.step * k; KNEE = REAL.knee * k; CHEST = REAL.chest * k;
    WALK = REAL.walk * k; RUN = REAL.run * k; GRAV = REAL.grav * k; JUMP = REAL.jump * k; NEAR = REAL.near * Math.min(k, 1.5);
  }
  setScale(1, 'city');
  var NAMES = {oficina: 'the repair shop', lavagem: 'the car wash', reboques: 'the tow company', bomba: 'the gas station shop',
    pneus: 'the tire shop', inspecao: 'the inspection center', parque: 'the parking garage', pecas: 'the auto parts store',
    stand: 'the dealership', sucata: 'the junkyard', fabrica: 'the factory', pista: 'the pit garage', market: 'the supermarket',
    news: 'the newsstand', police: 'the police station', court: 'the courthouse', stadium: 'the stadium', mayor: 'City Hall',
    hosp: 'the hospital', fire: 'the fire station', home: 'the house', santa: "Santa's house"};

  var R3 = null, ON = null, T = null;
  var P = {x: 0, z: 0, y: 0, yaw: 0, pitch: 0, vy: 0, ground: true}; // feet position (metres), heading
  var FP = {on: false, place: placeCam, paused: false};
  window.__ONFP = FP;
  var inside = null, door = null, roomReady = false, lastIn = null;   // interior type while inside; door = {x, z, yaw} where we went in
  var own = false, nearOwn = false; /* inside / near the player's own home (gps.js: the address door), not a resident's */
  var keys = {}, joy = {x: 0, y: 0, id: null}, look = {id: null, x: 0, y: 0}, runT = false;
  var candT = 0, candAt = {x: 1e9, z: 1e9, root: null};
  var near = null, nearT = 0, saveT = 0, lastSaved = '', lastSaveAt = 0, raf = 0, last = 0;
  var ui = {};
  var coarse = false; try { coarse = matchMedia('(hover:none) and (pointer:coarse)').matches; } catch (e) { /* ignore */ }

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function online() { return window.MTPOnline || null; }
  function canPlay() { var o = online(); return !!(o && (o.get().mock || o.get().user || FREE)); }
  function guest(st) { return !!(FREE && st && !st.mock && !st.token); }

  // ------------------------------------------------------------------ camera (called from the city's placeCam)
  function placeCam(camera, mode) {
    if (!FP.on || !T) return false;
    /* entering: the city keeps the player's view until the room is shown, and the first room frame already has the
       player in it (no city overview camera, no empty room). Leaving: the last room view holds until the city is back */
    var inMode = mode === 'in';
    if (inside && inMode && !roomReady) placeInRoom();
    if (!inside && inMode) {
      if (!lastIn) return false;
      camera.position.copy(lastIn.p); camera.quaternion.copy(lastIn.q); camera.updateMatrixWorld();
      if (TP.o) TP.o.visible = false;
      return true;
    }
    if (camera.fov !== 70 || camera.near !== NEAR) { camera.fov = 70; camera.near = NEAR; camera.updateProjectionMatrix(); }
    camera.rotation.order = 'YXZ'; camera.rotation.set(P.pitch, P.yaw, 0);
    if (TP.on) tpCam(camera); else camera.position.set(P.x, P.y + EYE, P.z);
    camera.updateMatrixWorld();
    if (inside && inMode) { if (!lastIn) lastIn = {p: camera.position.clone(), q: camera.quaternion.clone()}; else { lastIn.p.copy(camera.position); lastIn.q.copy(camera.quaternion); } }
    tpAvatar(inMode);
    return true;
  }
  /* third person: the camera sits behind and above the head along the view direction, pulled in when a wall is between */
  function tpCam(camera) {
    var k = SC.k, piv = P.y + TP.piv * k, want = TP.far * k, cp = Math.cos(P.pitch), sp = Math.sin(P.pitch);
    var nx = Math.sin(P.yaw), nz = Math.cos(P.yaw), d = want;
    while (d > .7 * k && rayWalls(P.x, piv, P.z, nx, nz, d * cp + .3 * k)) d -= .45 * k;
    TP.d = d < TP.d || !TP.d ? d : TP.d + (d - TP.d) * .12;
    var y = piv - sp * TP.d + .25 * k;
    camera.position.set(P.x + nx * cp * TP.d, Math.max(P.y + .35 * k, y), P.z + nz * cp * TP.d);
  }
  /* the player's own body: the city's civil man (current model), built like the city's people, so people_anim.js
     gives it the idle / walk / run blend from its ground speed; it turns toward where it moves */
  function tpAvatar(inMode) {
    if (!TP.on || TP.hide) { if (TP.o) TP.o.visible = false; return; }
    if (!TP.o) {
      var pl = R3 && R3.__pl;
      if (TP.loading || !pl || !pl.job || !pl.person || !pl.ok()) return;
      TP.loading = true;
      pl.job('p_young_man_civil').then(function (src) {
        TP.loading = false; if (TP.o) return;
        var o = new T.Group(); o.name = 'me'; o.userData.noHit = true; o.add(pl.person(src, 'p_young_man_civil')); TP.o = o;
      }).catch(function () { TP.loading = false; });
      return;
    }
    var sc = inMode ? (ON.cur() && ON.cur().scene) : R3.scene; if (!sc) return;
    if (TP.o.parent !== sc) { if (TP.o.parent) TP.o.parent.remove(TP.o); sc.add(TP.o); TP.lx = 1e9; }
    var dx = P.x - TP.lx, dz = P.z - TP.lz;
    if (Math.abs(dx) < 2 * SC.k && Math.abs(dz) < 2 * SC.k && dx * dx + dz * dz > 1e-6 * SC.k) {
      var want = Math.atan2(-dx, -dz), a = want - TP.h;
      a = Math.atan2(Math.sin(a), Math.cos(a)); TP.h += a * .2;
    } else if (Math.abs(dx) >= 2 * SC.k || Math.abs(dz) >= 2 * SC.k) TP.h = P.yaw;
    TP.lx = P.x; TP.lz = P.z;
    TP.o.visible = true; TP.o.position.set(P.x, P.y, P.z); TP.o.rotation.y = TP.h + Math.PI;
    if (TP.o.scale.x !== SC.k) TP.o.scale.setScalar(SC.k);
  }
  function syncCityCam() { // keeps the city's own camera state near the player: fog, shadows, labels and level of detail follow
    var c = R3 && R3.cam; if (!c || inside) return;
    c.tx = P.x; c.tz = P.z; c.dist = 40; c.pitch = .5; c.ty = P.y;
  }

  // ------------------------------------------------------------------ collision
  // A local triangle cache: every ~8 m (or 3 s) the triangles of the static meshes within CR metres of the player, in
  // world space, split into walls (steep) and floors (flat). Rays then test only these few hundred/thousand triangles
  // (three's Raycaster on the merged 120 m city chunks was ~30 ms per frame). Moving things (cars, people) are skipped.
  var V = {}, WT = new Float32Array(0), FT = new Float32Array(0), nW = 0, nF = 0, CR = 18;
  function initT() { T = ON.T; V.r = new T.Ray(); V.r2 = new T.Ray(); V.b = new T.Box3(); }
  function rootScene() { return inside ? (ON.cur() && ON.cur().scene) : R3.scene; }
  function movingAncestor(o, root) {
    for (var q = o; q && q !== root; q = q.parent) { var u = q.userData; if (u && (u.tl !== undefined || u.rig || u.noHit)) return true; }
    return false;
  }
  function refreshCand(force) {
    var root = rootScene(); if (!root) { nW = nF = 0; return; }
    if (!force && root === candAt.root && Math.abs(P.x - candAt.x) < 8 && Math.abs(P.z - candAt.z) < 8 && candT > 0) return;
    candT = 10; candAt.x = P.x; candAt.z = P.z; candAt.root = root;
    var R = inside ? 80 : CR, x0 = P.x - R, x1 = P.x + R, z0 = P.z - R, z1 = P.z + R, y0 = P.y - 2.5 * SC.k, y1 = P.y + 4 * SC.k;
    var w = [], f = [], n = 0;
    root.updateMatrixWorld();
    var push = function (ax, ay, az, bx, by, bz, cx, cy, cz) {
      if (Math.max(ax, bx, cx) < x0 || Math.min(ax, bx, cx) > x1 || Math.max(az, bz, cz) < z0 || Math.min(az, bz, cz) > z1) return;
      if (Math.max(ay, by, cy) < y0 || Math.min(ay, by, cy) > y1) return;
      var ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l < 1e-9) return;
      (Math.abs(ny / l) > .7 ? f : w).push(ax, ay, az, bx, by, bz, cx, cy, cz);
    };
    var tri = function (pos, idx, e, k0, k1, k2) {
      var a = [], i, j, k;
      for (j = 0; j < 3; j++) {
        k = j === 0 ? k0 : j === 1 ? k1 : k2; i = idx ? idx.getX(k) : k;
        var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        a.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      }
      push(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8]);
    };
    var M = new T.Matrix4(), IM = new T.Matrix4();
    root.traverseVisible(function (o) {
      if (!o.isMesh || o.isSkinnedMesh || o.isPoints || o.isLine) return;
      var g = o.geometry; if (!g || !g.attributes || !g.attributes.position) return;
      if (!g.boundingBox) g.computeBoundingBox();
      if (movingAncestor(o, root)) return;
      var pos = g.attributes.position, idx = g.index, cnt = idx ? idx.count : pos.count;
      if (cnt > 600000) return;
      if (o.isInstancedMesh) {
        for (var m = 0; m < o.count; m++) {
          o.getMatrixAt(m, IM); M.multiplyMatrices(o.matrixWorld, IM);
          V.b.copy(g.boundingBox).applyMatrix4(M);
          if (V.b.max.x < x0 || V.b.min.x > x1 || V.b.max.z < z0 || V.b.min.z > z1 || V.b.max.y < y0 || V.b.min.y > y1) continue;
          if (V.b.max.x - V.b.min.x < .05 && V.b.max.z - V.b.min.z < .05) continue; // hidden instances (scaled to 0)
          for (var t = 0; t + 2 < cnt; t += 3) tri(pos, idx, M.elements, t, t + 1, t + 2);
        }
        return;
      }
      V.b.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
      if (V.b.max.x < x0 || V.b.min.x > x1 || V.b.max.z < z0 || V.b.min.z > z1 || V.b.max.y < y0 || V.b.min.y > y1) return;
      if (!inside && (V.b.max.x - V.b.min.x) > 500 && (V.b.max.z - V.b.min.z) > 500) return; // terrain / sea: ground comes from CITY.gy
      var e = o.matrixWorld.elements;
      for (var t2 = 0; t2 + 2 < cnt; t2 += 3) tri(pos, idx, e, t2, t2 + 1, t2 + 2);
    });
    WT = new Float32Array(w); FT = new Float32Array(f); nW = w.length / 9; nF = f.length / 9;
  }
  // ray (o + t d, horizontal, 0 < t < far) against the wall triangles, both faces (Moller-Trumbore)
  function rayWalls(ox, oy, oz, dx, dz, far) {
    for (var i = 0, a = WT; i < nW; i++) {
      var k = i * 9, ax = a[k], ay = a[k + 1], az = a[k + 2];
      var e1x = a[k + 3] - ax, e1y = a[k + 4] - ay, e1z = a[k + 5] - az, e2x = a[k + 6] - ax, e2y = a[k + 7] - ay, e2z = a[k + 8] - az;
      if (Math.min(ay, a[k + 4], a[k + 7]) > oy || Math.max(ay, a[k + 4], a[k + 7]) < oy) continue;
      var px = -dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y;          // d x e2 with d = (dx, 0, dz)
      var det = e1x * px + e1y * py + e1z * pz; if (det > -1e-9 && det < 1e-9) continue;
      var inv = 1 / det, tx = ox - ax, ty = oy - ay, tz = oz - az;
      var u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
      var qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
      var v = (dx * qx + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
      var t = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (t > 0 && t < far) return true;
    }
    return false;
  }
  function wallHit(ox, oz, dx, dz, far) { // a wall at knee or chest height within reach
    return rayWalls(ox, P.y + Math.max(STEP, KNEE) + .05 * SC.k, oz, dx, dz, far) || rayWalls(ox, P.y + CHEST, oz, dx, dz, far);
  }
  function baseGround(x, z) { return inside ? 0 : (ON.WORLD && ON.CITY.gy ? ON.CITY.gy(x, z) : 0); }
  function groundAt(x, z, fromY, maxUp) { // highest floor under (x, z) that is at most maxUp above fromY
    var g = baseGround(x, z), top = fromY + maxUp;
    for (var i = 0, a = FT; i < nF; i++) {
      var k = i * 9, ax = a[k], az = a[k + 2], bx = a[k + 3], bz = a[k + 5], cx = a[k + 6], cz = a[k + 8];
      if ((x < ax && x < bx && x < cx) || (x > ax && x > bx && x > cx) || (z < az && z < bz && z < cz) || (z > az && z > bz && z > cz)) continue;
      var d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (d > -1e-9 && d < 1e-9) continue;
      var l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
      if (l1 < 0 || l2 < 0 || l3 < 0) continue;
      var y = l1 * a[k + 1] + l2 * a[k + 4] + l3 * a[k + 7];
      if (y > g && y <= top) g = y;
    }
    return g;
  }
  function tryMove(dx, dz) {
    var len = Math.hypot(dx, dz); if (len < 1e-5) return;
    var ok = function (mx, mz) { var l = Math.hypot(mx, mz); return l < 1e-5 || !wallHit(P.x, P.z, mx / l, mz / l, l + RAD); };
    if (ok(dx, dz)) { P.x += dx; P.z += dz; }
    else if (Math.abs(dx) > 1e-4 && ok(dx, 0)) P.x += dx;
    else if (Math.abs(dz) > 1e-4 && ok(0, dz)) P.z += dz;
    if (!inside) { var b = ON.CITY.bounds; P.x = Math.max(b.x0, Math.min(b.x1, P.x)); P.z = Math.max(b.z0, Math.min(b.z1, P.z)); }
    else { P.x = Math.max(-40, Math.min(40, P.x)); P.z = Math.max(-30, Math.min(30, P.z)); }
  }

  // ------------------------------------------------------------------ scene scale
  // Automatic: the standing people in the scene are the ruler (their 80th-percentile height = PERSON_M), so the player's
  // eye ends up at an NPC's eye level whatever scale the room was built at. Seated people, children and props fall below
  // the percentile; at least two people are needed. SCALE_OVR wins where a scene's furniture says otherwise.
  function personHeights(root) {
    var hs = [], b = new T.Box3(), bb = new T.Box3();
    root.updateMatrixWorld(true);
    var visit = function (o) {
      if (!o.visible) return;
      var u = o.userData;
      if (u && (u.legs || u.rig)) {
        b.makeEmpty();
        o.traverseVisible(function (c) {
          if (!c.isMesh || !c.geometry || !c.geometry.attributes || !c.geometry.attributes.position) return;
          if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
          bb.copy(c.geometry.boundingBox).applyMatrix4(c.matrixWorld); b.union(bb);
        });
        if (!b.isEmpty()) hs.push(b.max.y - b.min.y);
        return;                                   // one person per rig root
      }
      for (var i = 0; i < o.children.length; i++) visit(o.children[i]);
    };
    visit(root);
    return hs;
  }
  function autoScale(root) {
    var hs = personHeights(root).filter(function (h) { return h > .6 && h < 9; }).sort(function (a, b) { return a - b; });
    SC.ppl = hs.length;
    if (hs.length < 2) return null;
    var h = hs[Math.min(hs.length - 1, Math.floor(hs.length * .8))];
    return h / PERSON_M;
  }
  // key: 'city' or the interior type. Re-run a few times after entering: the people's models load on demand.
  function measureScale(key) {
    var root = key === 'city' ? R3.scene : (ON.cur() && ON.cur().scene), a = null;
    if (root) { try { a = autoScale(root); } catch (e) { a = null; } }
    SC.auto = a;
    var k = SCALE_OVR[key] != null ? SCALE_OVR[key] : a != null ? a : 1.5;   // 1.5: the interiors' usual build scale
    var src = SCALE_OVR[key] != null ? 'table' : a != null ? 'people' : 'default';
    if (Math.abs(k - SC.k) > .02 * SC.k || SC.src !== src) setScale(k, src);
    return k;
  }

  // ------------------------------------------------------------------ loop
  function step(dt) {
    candT -= dt; refreshCand(false);
    var f = 0, s = 0;
    if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1;
    if (keys.KeyD) s += 1; if (keys.KeyA) s -= 1;
    if (keys.ArrowLeft) P.yaw += dt * 2.2; if (keys.ArrowRight) P.yaw -= dt * 2.2;
    if (joy.id != null) { f += -joy.y; s += joy.x; }
    var m = Math.hypot(f, s); if (m > 1) { f /= m; s /= m; }
    var run = keys.ShiftLeft || keys.ShiftRight || runT || (joy.id != null && Math.hypot(joy.x, joy.y) > .95);
    var sp = (run ? RUN : WALK) * (inside ? REAL.inWalk : 1) * speedMul();
    var fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
    var dx = (fx * f + rx * s) * sp * dt, dz = (fz * f + rz * s) * sp * dt;
    // sub-steps so a fast run cannot skip through a thin wall
    var n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (.3 * SC.k)));
    for (var i = 0; i < n; i++) tryMove(dx / n, dz / n);
    // vertical: steps up to STEP, gravity down, jump
    var g = groundAt(P.x, P.z, P.y, STEP);
    if (P.ground && (keys.Space || FP.jumpQ)) { P.vy = JUMP; P.ground = false; }
    FP.jumpQ = false;
    if (P.ground && g >= P.y - .4 * SC.k) P.y = g;
    else { P.vy -= GRAV * dt; P.y += P.vy * dt; if (P.y <= g) { P.y = g; P.vy = 0; P.ground = true; } else P.ground = false; }
    syncCityCam();
    nearT -= dt; if (nearT <= 0) { nearT = .25; findDoor(); }
    saveT -= dt; if (saveT <= 0) { saveT = 15; save(false); }
    hud(dt);
  }
  function tick(ts) {
    raf = requestAnimationFrame(tick);
    var dt = Math.min(.05, Math.max(0, (ts - (last || ts)) / 1000)); last = ts;
    if (!FP.on || FP.paused || FP.held) return;
    var mode = R3.mode();
    if ((mode === 'in') !== !!inside) return;  // fading
    step(dt);
  }

  // ------------------------------------------------------------------ doors / interiors
  function findDoor() {
    near = null;
    nearOwn = false;
    if (inside) { setPrompt('Leave ' + (inside === 'home' && own ? 'my home' : NAMES[inside] || 'the building'), 'Leave'); return; }
    if (window.MTPGps && window.MTPGps.atMyDoor(P.x, P.z) && ON.has('home')) { near = 'home'; nearOwn = true; setPrompt('Enter my home', 'Enter'); return; }
    var t = ON.doorAt(P.x * 10, P.z * 10, 30);
    if (!t) { // the city-wide buildings with their own hit boxes (City Hall, hospital, fire station, homes): a 6 m reach ahead
      for (var a = -1; a <= 1 && !t; a++) {
        var yy = P.yaw + a * .6, dx = -Math.sin(yy), dz = -Math.cos(yy);
        V.r.origin.set(P.x, P.y + 1.2, P.z); V.r.direction.set(dx, 0, dz);
        V.r2.origin.set(P.x + dx * 6, P.y + 1.2, P.z + dz * 6); V.r2.direction.set(dx, 0, dz);
        var t1 = ON.rayDoor(V.r); if (t1 && !ON.rayDoor(V.r2)) t = t1;
      }
    }
    if (t && ON.has(t)) { near = t; setPrompt('Enter ' + (NAMES[t] || t), 'Enter'); }
    else setPrompt(null);
  }
  function useDoor() {
    if (!FP.on) return;
    if (inside) { leave(); return; }
    if (near) enter(near, nearOwn);
  }
  function enter(t, mine) {
    if (!ON.has(t) || R3.mode() === 'in') return;
    own = t === 'home' && !!mine;
    if (own && window.__ONHM) window.__ONHM.want('@me');
    door = {x: P.x, z: P.z, yaw: P.yaw, y: P.y};
    inside = t; roomReady = false; R3.enterIn(t); candT = 0; nW = nF = 0;
    var wait = function () {
      if (!FP.on || inside !== t || roomReady) return;
      if (R3.mode() !== 'in') { R3.enterIn(t); setTimeout(wait, 60); return; }   /* enterIn is ignored while the last fade is still running: ask again */
      placeInRoom();
    };
    setTimeout(wait, 60);
  }
  /* once the room is shown: stand in it near the city camera's usual spot, facing in (from the first room frame) */
  function placeInRoom() {
      var t = inside; roomReady = true;
      var cur = ON.cur(), h = cur && cur.home || {tx: 0, tz: 0, yaw: 0};
      measureScale(t);
      [1500, 4000, 8000].forEach(function (ms) { setTimeout(function () { if (FP.on && inside === t) measureScale(t); }, ms); });
      var fx = -Math.sin(h.yaw || 0), fz = -Math.cos(h.yaw || 0);
      P.yaw = h.yaw || 0; P.pitch = -.05; P.vy = 0; P.ground = true;
      P.x = (h.tx || 0) - fx * 6; P.z = (h.tz || 0) - fz * 6; P.y = 0;
      refreshCand(true); freeSpot();
      findDoor(); save(true);
  }
  // the room's standing spot can fall inside a shelf, a car or a desk: the nearest point (rings of 0.5 m, up to 8 m)
  // on the floor with nothing within reach
  function freeSpot() {
    var x0 = P.x, z0 = P.z, st = .5 * SC.k;
    for (var r = 0; r <= 16; r++) {
      var n = r ? Math.round(r * 6.3) : 1;
      for (var i = 0; i < n; i++) {
        var a = i / n * 6.2832 + P.yaw, x = x0 + Math.cos(a) * r * st, z = z0 + Math.sin(a) * r * st;
        if (groundAt(x, z, 0, STEP * .5) > STEP * .5) continue;
        var clear = true;
        for (var k = 0; k < 8 && clear; k++) { var b = k * .7854; if (wallHit(x, z, Math.cos(b), Math.sin(b), RAD * 1.6)) clear = false; }
        if (!clear) continue;
        P.x = x; P.z = z; P.y = groundAt(x, z, 0, STEP * .5); return true;
      }
    }
    P.y = groundAt(x0, z0, 0, STEP); return false;
  }
  function leave(noFade) {
    if (!inside) return;
    inside = null; own = false; nW = nF = 0; candT = 0; roomReady = false;
    measureScale('city');
    exitRoom(0);
    if (door) { P.x = door.x; P.z = door.z; P.yaw = door.yaw + Math.PI; P.y = door.y; P.vy = 0; P.ground = true; door = null; }
    // step back out of the lot a little so the prompt does not ask straight away
    tryMove(-Math.sin(P.yaw) * 2, -Math.cos(P.yaw) * 2);
    if (!noFade) setTimeout(function () { refreshCand(true); findDoor(); save(true); }, 450);
  }

  /* exitIn is ignored while the entry fade is still finishing (about 0.7 s after the room appears): keep asking until the
     view is back in the city, or the walk would wait for a room that never leaves (and the room stays the "current" one) */
  function exitRoom(n) {
    if (inside || R3.mode() !== 'in') return;
    R3.exitIn();
    if (n < 600) setTimeout(function () { exitRoom(n + 1); }, 100);
  }

  // ------------------------------------------------------------------ spawn
  function stationSpawn() {
    var C = ON.CITY, F = C.F || {};
    if (ON.WORLD && F.w_train && C.rail && C.rail.length && ON.open('w_train')) {
      var sx = F.w_train[0], bd = 1e9, rz = F.w_train[1];
      for (var i = 1; i < C.rail.length; i++) { // the rail point with the station's x (same rule as world3d.js)
        var a = C.rail[i - 1], b = C.rail[i];
        for (var k = 0; k <= 8; k++) { var x = a[0] + (b[0] - a[0]) * k / 8, z = a[1] + (b[1] - a[1]) * k / 8; if (Math.abs(x - sx) < bd) { bd = Math.abs(x - sx); rz = z; } }
      }
      var sz = rz - 13;
      return {x: sx + 8, z: sz + 8.5, yaw: Math.PI / 2, train: true};   // on the platform, looking along it
    }
    var p = C.P0 || {x: 0, z: 0, rb: 10};
    var r = (p.rb || 10) + 6;
    return {x: p.x, z: p.z + r, yaw: 0, train: false};                       // the plaza, facing the roundabout
  }
  function loadPos() {
    var o = online(), st = o && o.get();
    if (!st) return Promise.resolve(null);
    if (st.mock || guest(st)) { try { var j = JSON.parse(localStorage.getItem(st.mock ? LSKEY : GKEY) || 'null'); return Promise.resolve(j && isFinite(j.x) && isFinite(j.z) ? j : null); } catch (e) { return Promise.resolve(null); } }
    if (!st.token) return Promise.resolve(null);
    return fetch(SB_URL + '/rest/v1/rpc/get_position', {method: 'POST', headers: {apikey: o.key, Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json'}, body: '{}'})
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) { var j = Array.isArray(rows) ? rows[0] : rows; return j && isFinite(j.x) && isFinite(j.z) ? j : null; })
      .catch(function () { return null; });
  }
  function save(force) {
    if (!FP.on && !force) return;
    var o = online(), st = o && o.get(); if (!st) return;
    var pos = inside && door ? door : P;  // inside a building: the door we came in by (+ which building)
    var d = {p_x: +pos.x.toFixed(2), p_z: +pos.z.toFixed(2), p_yaw: +(((P.yaw % 6.2832) + 6.2832) % 6.2832).toFixed(3), p_place: place()};
    var sig = JSON.stringify(d); if (sig === lastSaved) return;
    if (st.mock || guest(st)) { try { localStorage.setItem(st.mock ? LSKEY : GKEY, JSON.stringify({x: d.p_x, z: d.p_z, yaw: d.p_yaw, place: d.p_place})); lastSaved = sig; } catch (e) { /* ignore */ } return; }
    if (!st.token) return;
    var now = Date.now(); if (now - lastSaveAt < 5200 && !force) return; // the server ignores writes within 5 s anyway
    lastSaveAt = now; lastSaved = sig;
    try {
      fetch(SB_URL + '/rest/v1/rpc/save_position', {method: 'POST', keepalive: true,
        headers: {apikey: o.key, Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json'}, body: sig}).catch(function () {});
    } catch (e) { /* ignore */ }
  }

  // ------------------------------------------------------------------ start / stop
  function getR3() {
    R3 = window.__ONR3 || null; ON = R3 && R3.__on || null;
    if (ON && !T) initT();
    return !!ON;
  }
  function start() {
    if (FP.on || FP.starting) return;
    if (!canPlay()) { var o = online(); if (o) o.openPanel(); return; }
    FP.starting = true;
    var v3 = $('v3d'); if (!window.__ONR3 && v3) v3.click();   // make sure the 3D city is on
    var tries = 0;
    (function wait() {
      if (!getR3()) { if (++tries < 300) return setTimeout(wait, 100); FP.starting = false; toast('The 3D city could not load in this browser.'); return; }
      loadPos().then(function (pos) { FP.starting = false; begin(pos); });
    })();
  }
  function begin(pos) {
    if (R3.mode() === 'in') R3.exitIn();
    var first = !pos, sp = pos || stationSpawn();
    P.x = sp.x; P.z = sp.z; P.yaw = +sp.yaw || 0; P.pitch = 0; P.vy = 0; P.ground = true;
    inside = null; door = null;
    measureScale('city');
    document.documentElement.classList.add('onfp');
    showUI(true);
    FP.on = true; FP.paused = false;
    candT = 0; refreshCand(true);
    P.y = groundAt(P.x, P.z, baseGround(P.x, P.z), 3);
    syncCityCam();
    try { R3.resize(); } catch (e) { /* ignore */ }
    var place = pos && typeof pos.place === 'string' && pos.place ? pos.place : null;
    if (place && ON.has(place)) setTimeout(function () { if (FP.on) enter(place, place === 'home'); }, 500);
    if (first) toast(sp.train ? 'Welcome to Motoropolis — you arrived by train' : 'Welcome to Motoropolis — you arrived at the central plaza');
    else toast(place ? 'Welcome back — you were inside ' + (NAMES[place] || 'a building') : 'Welcome back — right where you left off');
    lastSaved = ''; saveT = first ? 1 : 15; findDoor(); hud(1);
    if (!coarse) ui.pause.hidden = false, ui.pauseT.textContent = 'Click to look around', ui.resume.textContent = 'Start walking', FP.paused = true;
  }
  function stop() {
    if (!FP.on) return;
    save(true);
    if (inside) leave(true);
    FP.on = false; FP.paused = false; FP.held = false;
    if (TP.o) { TP.o.visible = false; if (TP.o.parent) TP.o.parent.remove(TP.o); }
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ }
    document.documentElement.classList.remove('onfp');
    showUI(false);
    keys = {}; joy.id = null; look.id = null;
    if (R3) {
      var cam = R3.camera; cam.near = 1; cam.fov = R3.mode() === 'in' ? 40 : 34; cam.updateProjectionMatrix();
      cam.rotation.order = 'XYZ';
      R3.cam.dist = 160; R3.cam.pitch = .8; R3.cam.tx = P.x; R3.cam.tz = P.z; R3.cam.ty = 0;
      try { R3.resize(); } catch (e) { /* ignore */ }
    }
  }

  // ------------------------------------------------------------------ UI
  function build() {
    var css = el('style'); css.id = 'onfp-css'; css.textContent = CSS; document.head.appendChild(css);
    var L = el('div', 'fp-layer'); L.id = 'fpLayer'; L.hidden = true; L.setAttribute('aria-label', 'First-person view. Click to look around.');
    ui.layer = L;
    var top = el('div', 'fp-top');
    ui.chip = el('div', 'fp-chip'); ui.bal = el('b', null, '0 TC'); ui.job = el('span', null, ''); ui.chip.append(ui.bal, ui.job);
    ui.comp = el('div', 'fp-comp'); ui.compS = el('div', 'fp-comp-s'); ui.comp.append(ui.compS, el('i'));
    ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'N'].forEach(function (t) { ui.compS.append(el('span', t.length === 1 ? 'm' : '', t)); });
    ui.exit = el('button', 'fp-btn fp-exit', 'Exit'); ui.exit.type = 'button'; ui.exit.setAttribute('aria-label', 'Exit to the city overview');
    ui.exit.addEventListener('click', function (e) { e.stopPropagation(); stop(); });
    top.append(ui.chip, ui.comp, ui.exit);
    ui.map = el('canvas', 'fp-map'); ui.map.width = 240; ui.map.height = 240; ui.map.setAttribute('aria-hidden', 'true');
    ui.cross = el('div', 'fp-cross'); ui.cross.setAttribute('aria-hidden', 'true');
    ui.prompt = el('button', 'fp-prompt'); ui.prompt.type = 'button'; ui.prompt.hidden = true;
    ui.prompt.addEventListener('click', function (e) { e.stopPropagation(); useDoor(); });
    ui.toast = el('div', 'fp-toast'); ui.toast.setAttribute('role', 'status'); ui.toast.hidden = true;
    ui.help = el('div', 'fp-help', coarse ? 'Left thumb: walk · drag: look' : 'WASD walk · Shift run · Space jump · E enter · Esc pause');
    ui.pause = el('div', 'fp-pause'); ui.pause.hidden = true;
    var pc = el('div', 'fp-pcard'); ui.pauseT = el('h2', null, 'Paused');
    ui.resume = el('button', 'fp-btn fp-go', 'Resume'); ui.resume.type = 'button';
    var ex = el('button', 'fp-btn', 'Exit to overview'); ex.type = 'button';
    ui.resume.addEventListener('click', function (e) { e.stopPropagation(); resume(); });
    ex.addEventListener('click', function (e) { e.stopPropagation(); stop(); });
    pc.append(ui.pauseT, el('p', null, coarse ? '' : 'Mouse: look · WASD / arrows: walk · Shift: run · Space: jump · E: enter or leave a building'), ui.resume, ex);
    ui.pause.append(pc);
    // phone controls
    ui.joy = el('div', 'fp-joy'); ui.knob = el('div', 'fp-knob'); ui.joy.append(ui.knob); ui.joy.hidden = !coarse;
    ui.run = el('button', 'fp-btn fp-run', 'Run'); ui.run.type = 'button'; ui.run.hidden = !coarse; ui.run.setAttribute('aria-pressed', 'false');
    ui.run.addEventListener('click', function (e) { e.stopPropagation(); runT = !runT; ui.run.setAttribute('aria-pressed', String(runT)); });
    ui.jump = el('button', 'fp-btn fp-jump', 'Jump'); ui.jump.type = 'button'; ui.jump.hidden = !coarse;
    ui.jump.addEventListener('click', function (e) { e.stopPropagation(); FP.jumpQ = true; });
    L.append(top, ui.map, ui.cross, ui.prompt, ui.toast, ui.help, ui.joy, ui.run, ui.jump, ui.pause);
    document.body.appendChild(L);
    [ui.run, ui.jump, ui.prompt, ui.exit, ui.resume, ex].forEach(function (b) { b.addEventListener('pointerdown', function (e) { e.stopPropagation(); }); });

    // input
    L.addEventListener('pointerdown', onDown);
    L.addEventListener('pointermove', onMove);
    L.addEventListener('pointerup', onUp); L.addEventListener('pointercancel', onUp);
    L.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    L.addEventListener('wheel', function (e) { e.preventDefault(); }, {passive: false});
    document.addEventListener('mousemove', function (e) {
      if (!FP.on || document.pointerLockElement !== L) return;
      P.yaw -= e.movementX * .0024; P.pitch = Math.max(-1.35, Math.min(1.35, P.pitch - e.movementY * .0024));
    });
    document.addEventListener('pointerlockchange', function () {
      if (!FP.on) return;
      if (document.pointerLockElement === L) { FP.paused = false; ui.pause.hidden = true; }
      else if (!coarse && !FP.held) { FP.paused = true; keys = {}; ui.pauseT.textContent = 'Paused'; ui.resume.textContent = 'Resume'; ui.pause.hidden = false; save(true); }
    });
    window.addEventListener('keydown', function (e) {
      if (!FP.on || FP.held) return;
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); if (FP.paused) stop(); else pauseNow(); return; }
      if (FREE && e.code === 'KeyV') { e.preventDefault(); TP.on = !TP.on; TP.d = 0; toast(TP.on ? 'Third-person view' : 'First-person view'); return; }
      if (e.code === 'KeyE' || e.code === 'Enter') { e.preventDefault(); if (!FP.paused) useDoor(); return; }
      if (/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right))$/.test(e.code)) { keys[e.code] = true; e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    window.addEventListener('keyup', function (e) { if (FP.on) keys[e.code] = false; }, true);
    window.addEventListener('blur', function () { keys = {}; });
    window.addEventListener('pagehide', function () { if (FP.on) save(true); });
    document.addEventListener('visibilitychange', function () { if (FP.on && document.visibilityState === 'hidden') save(true); });
    raf = requestAnimationFrame(tick);
  }
  /* a menu (inventory, shop) is open over the walk: stop moving and free the mouse; on close, take the mouse back */
  /* the place saved with the position and seen by items.js: 'home' only in the player's own home ('home_visit' in a
     resident's), so the fridge, the garage shelves and DIY parts work only at home */
  function place() { return inside === 'home' && !own ? 'home_visit' : inside || null; }
  function hold(on) {
    if (!FP.on) return;
    FP.held = !!on; keys = {}; joy.id = null; look.id = null;
    if (on) { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ } }
    else if (!coarse && !FP.paused) resume();
  }
  /* Food or Drink below 25: 20% slower (needs.js) */
  function speedMul() { try { return window.MTPNeeds ? window.MTPNeeds.walkMul() : 1; } catch (e) { return 1; } }
  function pauseNow() { FP.paused = true; keys = {}; ui.pauseT.textContent = 'Paused'; ui.resume.textContent = 'Resume'; ui.pause.hidden = false; save(true); }
  function resume() {
    ui.pause.hidden = true; FP.paused = false;
    if (!coarse) { try { var r = ui.layer.requestPointerLock(); if (r && r.catch) r.catch(function () {}); } catch (e) { /* ignore */ } }
  }
  function onDown(e) {
    if (!FP.on || FP.held) return;
    if (!coarse && e.pointerType === 'mouse') { if (document.pointerLockElement !== ui.layer) resume(); return; }
    var r = ui.layer.getBoundingClientRect();
    if (joy.id == null && e.clientX < r.width * .45 && e.clientY > r.height * .45) {
      joy.id = e.pointerId; joy.cx = e.clientX; joy.cy = e.clientY; joy.x = 0; joy.y = 0;
      ui.joy.style.left = (e.clientX - 60) + 'px'; ui.joy.style.top = (e.clientY - 60) + 'px'; ui.joy.classList.add('on');
    } else if (look.id == null) { look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; }
    try { ui.layer.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
    e.preventDefault();
  }
  function onMove(e) {
    if (!FP.on) return;
    if (e.pointerId === joy.id) {
      var dx = e.clientX - joy.cx, dy = e.clientY - joy.cy, l = Math.hypot(dx, dy), k = l > 50 ? 50 / l : 1;
      joy.x = dx * k / 50; joy.y = dy * k / 50; ui.knob.style.transform = 'translate(' + (dx * k) + 'px,' + (dy * k) + 'px)';
    } else if (e.pointerId === look.id) {
      P.yaw -= (e.clientX - look.x) * .006; P.pitch = Math.max(-1.3, Math.min(1.3, P.pitch - (e.clientY - look.y) * .005));
      look.x = e.clientX; look.y = e.clientY;
    }
  }
  function onUp(e) {
    if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; ui.knob.style.transform = ''; ui.joy.classList.remove('on'); ui.joy.style.left = ''; ui.joy.style.top = ''; }
    if (e.pointerId === look.id) look.id = null;
  }
  function showUI(on) { ui.layer.hidden = !on; if (!on) { ui.pause.hidden = true; setPrompt(null); } }
  function setPrompt(text, verb) {
    if (!ui.prompt) return;
    if (!text) { ui.prompt.hidden = true; return; }
    ui.prompt.hidden = false;
    ui.prompt.textContent = '';
    if (!coarse) ui.prompt.append(el('kbd', null, 'E'));
    ui.prompt.append(document.createTextNode(text));
    ui.prompt.setAttribute('aria-label', (verb || '') + ' ' + text);
  }
  var toastT = 0;
  function toast(t) { ui.toast.textContent = t; ui.toast.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { ui.toast.hidden = true; }, 5000); }
  var hudT = 0, roadsCache = null;
  function hud(dt) {
    var deg = ((-P.yaw * 180 / Math.PI) % 360 + 360) % 360;   // 0 = facing -z (north on the map), clockwise
    ui.compS.style.transform = 'translateX(' + (-(deg / 45) * 40 - 20) + 'px)';
    hudT -= dt; if (hudT > 0) return; hudT = .12;
    var o = online(), st = o && o.get();
    if (st) { ui.bal.textContent = st.balanceText; ui.job.textContent = st.job || 'Unemployed'; }
    ui.map.hidden = !!inside; ui.comp.style.visibility = inside ? 'hidden' : '';  // rooms have their own title at the top
    if (!inside) drawMap();
  }
  function drawMap() {
    var c = ui.map, x = c.getContext('2d'), W = c.width, S = W / 2 / (window.MTPGps ? window.MTPGps.miniR() : 160), C = ON.CITY; /* 160 m radius (gps.js: zoom) */
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, W);
    x.save(); x.beginPath(); x.arc(W / 2, W / 2, W / 2 - 2, 0, 6.2832); x.clip();
    x.fillStyle = 'rgba(14,32,60,.82)'; x.fillRect(0, 0, W, W);
    x.translate(W / 2, W / 2); x.rotate(P.yaw); x.scale(S, S); x.translate(-P.x, -P.z);
    if (!roadsCache) roadsCache = (C.roads || []).map(function (r) { var xs = r.P.map(function (p) { return p[0]; }), zs = r.P.map(function (p) { return p[1]; });
      return {P: r.P, w: r.w || 8, x0: Math.min.apply(null, xs), x1: Math.max.apply(null, xs), z0: Math.min.apply(null, zs), z1: Math.max.apply(null, zs)}; });
    x.strokeStyle = '#c9d6ea'; x.lineCap = 'round'; x.lineJoin = 'round';
    roadsCache.forEach(function (r) {
      if (r.x1 < P.x - 240 || r.x0 > P.x + 240 || r.z1 < P.z - 240 || r.z0 > P.z + 240) return;
      x.lineWidth = Math.max(4, r.w); x.beginPath(); r.P.forEach(function (p, i) { if (i) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); }); x.stroke();
    });
    if (C.rail && ON.open('w_train')) { x.strokeStyle = '#8a7a62'; x.lineWidth = 3; x.setLineDash([6, 4]); x.beginPath(); C.rail.forEach(function (p, i) { if (i) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); }); x.stroke(); x.setLineDash([]); }
    x.restore();
    if (window.MTPGps) window.MTPGps.mini(x, W, S, P);   /* route, places, destination (gps.js) */
    x.fillStyle = '#ffd34d'; x.strokeStyle = '#1b1d22'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(W / 2, W / 2 - 16); x.lineTo(W / 2 + 11, W / 2 + 12); x.lineTo(W / 2, W / 2 + 6); x.lineTo(W / 2 - 11, W / 2 + 12); x.closePath(); x.stroke(); x.fill();
    // north marker on the rim
    var na = P.yaw, nx = W / 2 + Math.sin(-na) * (W / 2 - 18) * -1, ny = W / 2 - Math.cos(na) * (W / 2 - 18);
    x.fillStyle = '#ff6b5e'; x.font = '800 22px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('N', nx, ny);
    x.beginPath(); x.arc(W / 2, W / 2, W / 2 - 2, 0, 6.2832); x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 3; x.stroke();
  }

  var CSS = [
    'html.onfp,html.onfp body{overflow:hidden!important;overscroll-behavior:none}',
    'html.onfp .screen{position:fixed!important;inset:0!important;z-index:60!important;width:100vw!important;height:100vh!important;height:100dvh!important;max-width:none!important;aspect-ratio:auto!important;border:0!important;border-radius:0!important;margin:0!important;order:0!important}',
    'html.onfp .screen>*:not(canvas){display:none!important}',
    'html.onfp .on-panel{z-index:80}',
    '.fp-layer{position:fixed;inset:0;z-index:70;touch-action:none;user-select:none;-webkit-user-select:none;cursor:crosshair;font:600 15px/1.3 var(--body,"Barlow",sans-serif);color:#fff}',
    '.fp-layer[hidden]{display:none}',
    '.fp-top{position:absolute;left:0;right:0;top:0;display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:max(12px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) 0 max(16px,env(safe-area-inset-left));pointer-events:none}',
    '.fp-chip{display:flex;flex-direction:column;gap:2px;padding:8px 12px;border-radius:12px;background:rgba(10,26,52,.82);box-shadow:0 6px 18px rgba(0,0,0,.3);min-width:0}',
    '.fp-chip b{font:800 22px/1 var(--mono,"JetBrains Mono",monospace);color:#ffd34d}',
    '.fp-chip span{font-size:13px;color:#c9d9f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:42vw}',
    '.fp-comp{position:relative;width:200px;height:34px;overflow:hidden;border-radius:10px;background:rgba(10,26,52,.72);flex:0 1 200px;-webkit-mask-image:linear-gradient(90deg,transparent,#000 22%,#000 78%,transparent);mask-image:linear-gradient(90deg,transparent,#000 22%,#000 78%,transparent)}',
    '.fp-comp-s{position:absolute;left:100px;top:0;display:flex;height:34px;align-items:center;will-change:transform}',
    '.fp-comp-s span{flex:0 0 40px;text-align:center;font:700 12px/1 var(--display,sans-serif);color:#9fb6d8}',
    '.fp-comp-s span.m{font-size:16px;color:#fff}',
    '.fp-comp i{position:absolute;left:50%;top:0;width:2px;height:8px;margin-left:-1px;background:#ffd34d}',
    '.fp-btn{pointer-events:auto;min-height:44px;min-width:44px;border:0;border-radius:12px;padding:0 16px;background:rgba(10,26,52,.86);color:#fff;font:800 15px/1 var(--display,"Barlow Condensed",sans-serif);letter-spacing:.06em;text-transform:uppercase;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.3)}',
    '.fp-btn:focus-visible,.fp-prompt:focus-visible{outline:2px solid #fff;outline-offset:2px}',
    '.fp-exit{background:#e8322a}',
    '.fp-map{position:absolute;right:max(16px,env(safe-area-inset-right));top:calc(max(12px,env(safe-area-inset-top)) + 56px);width:120px;height:120px;border-radius:50%;pointer-events:none}',
    '.fp-cross{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:rgba(255,255,255,.85);box-shadow:0 0 0 2px rgba(0,0,0,.35);pointer-events:none}',
    '.fp-prompt{position:absolute;left:50%;bottom:calc(max(18px,env(safe-area-inset-bottom)) + 70px);transform:translateX(-50%);display:flex;align-items:center;gap:10px;min-height:48px;max-width:calc(100vw - 32px);padding:0 18px;border:2px solid #ffd34d;border-radius:14px;background:rgba(10,26,52,.9);color:#fff;font:800 17px/1.1 var(--display,"Barlow Condensed",sans-serif);letter-spacing:.04em;text-transform:uppercase;cursor:pointer;pointer-events:auto}',
    '.fp-prompt kbd{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:7px;background:#ffd34d;color:#1b1d22;font:800 16px/1 var(--mono,monospace)}',
    '.fp-prompt[hidden],.fp-toast[hidden],.fp-pause[hidden],.fp-map[hidden],.fp-joy[hidden],.fp-btn[hidden]{display:none}',
    '.fp-toast{position:absolute;left:50%;top:calc(max(12px,env(safe-area-inset-top)) + 70px);transform:translateX(-50%);max-width:calc(100vw - 32px);box-sizing:border-box;padding:12px 18px;border-radius:14px;background:rgba(10,26,52,.92);border:1px solid rgba(255,211,77,.6);font:800 18px/1.2 var(--display,"Barlow Condensed",sans-serif);letter-spacing:.03em;text-align:center;pointer-events:none}',
    '.fp-help{position:absolute;left:50%;bottom:max(12px,env(safe-area-inset-bottom));transform:translateX(-50%);padding:6px 12px;border-radius:10px;background:rgba(10,26,52,.6);font-size:13px;color:#d6e4f6;white-space:nowrap;pointer-events:none}',
    '.fp-pause{position:absolute;inset:0;display:grid;place-items:center;background:rgba(5,12,26,.45);padding:16px}',
    '.fp-pcard{display:flex;flex-direction:column;gap:10px;width:min(360px,100%);box-sizing:border-box;padding:20px;border-radius:16px;background:#0d2650;box-shadow:0 18px 50px rgba(0,0,0,.5);text-align:center}',
    '.fp-pcard h2{margin:0;font:800 26px/1.1 var(--display,"Barlow Condensed",sans-serif);letter-spacing:.03em;text-transform:uppercase}',
    '.fp-pcard p{margin:0 0 4px;color:#c9d9f0;font-size:14px}',
    '.fp-pcard p:empty{display:none}',
    '.fp-go{background:#ffd34d;color:#1b1d22}',
    '.fp-joy{position:absolute;left:max(24px,env(safe-area-inset-left));bottom:calc(max(24px,env(safe-area-inset-bottom)) + 30px);width:120px;height:120px;border-radius:50%;background:rgba(10,26,52,.4);border:2px solid rgba(255,255,255,.4);pointer-events:none}',
    '.fp-joy.on{bottom:auto}',
    '.fp-knob{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;background:rgba(255,255,255,.75)}',
    '.fp-run{position:absolute;right:max(16px,env(safe-area-inset-right));bottom:calc(max(24px,env(safe-area-inset-bottom)) + 96px)}',
    '.fp-run[aria-pressed="true"]{background:#ffd34d;color:#1b1d22}',
    '.fp-jump{position:absolute;right:max(16px,env(safe-area-inset-right));bottom:calc(max(24px,env(safe-area-inset-bottom)) + 36px)}',
    '@media (max-width:560px){.fp-comp{flex-basis:120px;width:120px}.fp-chip b{font-size:18px}.fp-map{width:96px;height:96px}.fp-prompt{bottom:calc(max(18px,env(safe-area-inset-bottom)) + 170px)}}',
    '@media (prefers-reduced-motion:reduce){.fp-comp-s{transition:none}}'
  ].join('\n');

  // ------------------------------------------------------------------ boot
  window.MTPWalk = {start: start, stop: stop, active: function () { return FP.on; },
    /* for items.js / needs.js: where the player is (interior type or null), a pause without the pause card while a menu
       is open (hold), the toast, and whether input is paused */
    where: function () { return FP.on ? place() : null; }, hold: hold, toast: function (t) { if (ui.toast) toast(t); },
    /* gps.js: where the player stands (inside: the door they came in by), and the taxi ride home */
    pos: function () { return FP.on ? {x: P.x, z: P.z, yaw: P.yaw, inside: inside, own: own, door: door && {x: door.x, z: door.z}} : null; },
    teleport: function (x, z, yaw) {
      if (!FP.on) return false;
      if (inside) leave(true);
      P.x = x; P.z = z; if (yaw != null) P.yaw = yaw; P.vy = 0; P.ground = true;
      candT = 0; refreshCand(true); P.y = groundAt(x, z, baseGround(x, z), 3); syncCityCam(); lastSaved = ''; findDoor();
      return true;
    },
    paused: function () { return !!(FP.paused || FP.held); },
    /* the server checks the saved place for shop / home actions: save the current place as soon as the server's 5 s
       rate limit allows; resolves with true once sent */
    syncPlace: function () {
      return new Promise(function (res) {
        var wait = Math.max(0, 5300 - (Date.now() - lastSaveAt));
        setTimeout(function () { if (!FP.on) { res(false); return; } lastSaved = ''; save(true); setTimeout(function () { res(true); }, 700); }, wait);
      });
    },
    /* read-only pose for players.js (multiplayer): feet position in scene units, the interior (or null), its scale */
    pose: function () { return FP.on ? {x: P.x, y: P.y, z: P.z, yaw: P.yaw, place: inside, door: door ? {x: door.x, z: door.z} : null, k: SC.k, paused: !!FP.paused} : null; },
    // test hooks (?mock=1 on localhost): teleport, enter, state
    _dbg: /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? {P: P, TP: TP, rayWalls: function (x, y, z, dx, dz, far) { return rayWalls(x, y, z, dx, dz, far); }, at: function (x, z, yaw) { P.x = x; P.z = z; if (yaw != null) P.yaw = yaw; candT = 0; refreshCand(true); P.y = groundAt(x, z, baseGround(x, z), 3); findDoor(); },
      enter: enter, leave: leave, near: function () { return near; }, inside: function () { return inside; }, spawn: function () { return stationSpawn(); }, scale: function () { return {k: +SC.k.toFixed(3), src: SC.src, auto: SC.auto == null ? null : +SC.auto.toFixed(3), ppl: SC.ppl, eye: +EYE.toFixed(2)}; }, setScale: setScale, keys: keys, resume: function () { ui.pause.hidden = true; FP.paused = false; },
      press: function (c, v) { keys[c] = v; }, cand: function () { return [nW, nF]; }, wall: function (dx, dz, far) { return wallHit(P.x, P.z, dx, dz, far); }, wallFrom: function (ox, oz, dx, dz, far) { return wallHit(ox, oz, dx, dz, far); }, step: step} : null};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
