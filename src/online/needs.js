/* Motoropolis Online: Food and Drink bars (docs/ONLINE_ITEMS.md section 4). Injected after items.js.
   The server owns the numbers (player_needs): they drop only while the player is in the city on foot, credited by the
   server from its own clock (tick_needs heartbeats about once a minute, plus every accepted position save), never from
   client numbers, and never while offline. Between heartbeats this file only extrapolates for display.
   Below 25 in either bar the walk is 20% slower (walk.js asks MTPNeeds.walkMul()); below 10 the server refuses a shift.
   The walking HUD gets two small bars and the Bag (I) / place (F) buttons. */
(function () {
  'use strict';
  var qs = new URLSearchParams(location.search);
  var MOCK = qs.get('mock') === '1';
  var FOOD_S = 360, DRINK_S = 240, BEAT = 60;
  var pending = 0, beatT = BEAT, lastLow = 0, hud = null, bars = null, ctxBtn = null, lastTs = 0;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function items() { return window.MTPItems || null; }
  function walk() { return window.MTPWalk || null; }
  function server() { var i = items(); return i && i.state().needs; }
  function walking() { var w = walk(); return !!(w && w.active && w.active()); }

  /* what the bars show now: the server's last numbers minus the online time not reported yet */
  function view() {
    var n = server(); if (!n) return null;
    var f = Math.max(0, n.food - pending / FOOD_S), d = Math.max(0, n.drink - pending / DRINK_S);
    var b = +n.boost || 0;
    return {food: f, drink: d, boost: b, energy: Math.min(100, Math.min(f, d) + b)};
  }
  function walkMul() { var v = view(); return v && Math.min(v.food, v.drink) < 25 ? 0.8 : 1; }

  function beat() {
    var i = items(); if (!i || !server()) return;
    var sent = pending;
    i.rpc('tick_needs', MOCK ? {_s: sent} : {}).then(function (n) {
      if (!n) return;
      var D = i.state(); D.needs = n; D.at = Date.now();
      pending = Math.max(0, pending - sent);
      draw();
    }).catch(function () { /* try again next beat */ });
  }

  function warn() {
    var v = view(); if (!v) return;
    var lo = Math.min(v.food, v.drink), lvl = lo < 10 ? 2 : lo < 25 ? 1 : 0, w = walk();
    if (lvl > lastLow && w && w.toast) {
      var what = v.food <= v.drink ? 'hungry' : 'thirsty';
      w.toast(lvl === 2 ? 'You are very ' + what + ': no shifts until you ' + (what === 'hungry' ? 'eat' : 'drink') + ' (press I)'
        : 'You are getting ' + what + ': walking 20% slower (press I)');
    }
    lastLow = lvl;
  }

  function buildHud() {
    var L = document.getElementById('fpLayer'); if (!L || hud) return;
    var css = el('style'); css.id = 'iv-hud-css'; css.textContent = CSS; document.head.appendChild(css);
    hud = el('div', 'iv-hud');
    bars = el('div', 'iv-hbars');
    var row = el('div', 'iv-hbtns');
    var bag = el('button', 'fp-btn iv-hbtn', 'Bag'); bag.type = 'button'; bag.setAttribute('aria-label', 'Open inventory (I)');
    bag.addEventListener('click', function (e) { e.stopPropagation(); var i = items(); if (i) i.open('pocket'); });
    ctxBtn = el('button', 'fp-btn iv-hbtn iv-hctx', ''); ctxBtn.type = 'button'; ctxBtn.hidden = true;
    ctxBtn.addEventListener('click', function (e) { e.stopPropagation(); var i = items(); if (i && i.placeTab()) i.open(i.placeTab()); });
    [bag, ctxBtn].forEach(function (b) { b.addEventListener('pointerdown', function (e) { e.stopPropagation(); }); });
    var coarse = false; try { coarse = matchMedia('(hover:none) and (pointer:coarse)').matches; } catch (e) { /* ignore */ }
    if (!coarse) bag.append(el('kbd', null, 'I'));
    row.append(bag, ctxBtn);
    hud.append(bars, row);
    L.append(hud);
  }
  var CTX = {shop: 'Shop', fridge: 'Fridge & garage', repair: 'Repair parts'};
  function draw() {
    if (!hud) buildHud();
    if (!hud) return;
    var i = items(); if (!i) return;
    hud.hidden = !server();
    i.drawNeeds(bars, false);
    var t = i.placeTab();
    ctxBtn.hidden = !t;
    if (t) {
      ctxBtn.textContent = CTX[t] || 'Open';
      var coarse = false; try { coarse = matchMedia('(hover:none) and (pointer:coarse)').matches; } catch (e) { /* ignore */ }
      if (!coarse) ctxBtn.append(el('kbd', null, 'F'));
    }
  }

  function loop(ts) {
    requestAnimationFrame(loop);
    var dt = Math.min(1, Math.max(0, ((ts || 0) - (lastTs || ts || 0)) / 1000)); lastTs = ts;
    if (!walking()) return;
    pending += dt;
    beatT -= dt;
    if (beatT <= 0) { beatT = BEAT; beat(); }
  }
  function slow() { if (walking()) { draw(); warn(); } }

  var CSS = [
    '.iv-hud{position:absolute;left:max(16px,env(safe-area-inset-left));top:calc(max(12px,env(safe-area-inset-top)) + 70px);width:210px;display:flex;flex-direction:column;gap:8px;pointer-events:none}',
    '.iv-hud[hidden]{display:none}',
    '.iv-hbars{display:flex;flex-direction:column;gap:5px;padding:8px 10px;border-radius:12px;background:rgba(10,26,52,.82);box-shadow:0 6px 18px rgba(0,0,0,.3)}',
    '.iv-hbars .iv-need{display:grid;grid-template-columns:48px 1fr 26px;align-items:center;gap:7px}',
    '.iv-hbars .iv-need-energy{display:none}',
    '.iv-hbars .iv-nlab{font:700 11px/1 var(--display,sans-serif);letter-spacing:.1em;text-transform:uppercase;color:#c9d9f0}',
    '.iv-hbars .iv-nbar{height:9px;border-radius:5px;background:rgba(255,255,255,.14);overflow:hidden}',
    '.iv-hbars .iv-nbar i{display:block;height:100%;background:#5cc98a}',
    '.iv-hbars .iv-need-drink .iv-nbar i{background:#4db3ff}',
    '.iv-hbars .iv-need.low .iv-nbar i{background:#ff9a3d}',
    '.iv-hbars .iv-need.crit .iv-nbar i{background:#ff5b4f}',
    '.iv-hbars .iv-need b{font:700 13px/1 var(--mono,monospace);text-align:right;color:#fff}',
    '.iv-hbtns{display:flex;gap:6px;flex-wrap:wrap}',
    '.iv-hbtn{display:inline-flex;align-items:center;gap:8px;pointer-events:auto}',
    '.iv-hbtn[hidden]{display:none}',
    '.iv-hbtn kbd{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:6px;background:#ffd34d;color:#1b1d22;font:800 13px/1 var(--mono,monospace)}',
    '.iv-hctx{background:#ff7a1a;color:#1a1205}',
    /* phones: above the joystick, clear of the toast at the top */
    '@media (max-width:560px){.iv-hud{width:170px;top:auto;bottom:calc(max(24px,env(safe-area-inset-bottom)) + 250px)}.iv-hud .iv-hbtns{order:-1}}'
  ].join('\n');

  window.MTPNeeds = {view: view, walkMul: walkMul, beat: beat, pending: function () { return pending; }};
  function boot() {
    requestAnimationFrame(loop);
    setInterval(slow, 500);
    var i = items(); if (i) i.on(function () { if (walking()) draw(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
