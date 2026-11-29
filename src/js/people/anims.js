//@ people/anims.js - Mixamo animation library + runtime retargeting for mixamorig characters.
//@ In src/manifest.txt (inside the make3D(T,X) closure; used by people/people_anim.js). Plain script, no imports: makeAnims(T, opts)
//@ also works standalone (tools/anim_demo.html).
//@
//@   const ANIMS = makeAnims(THREE, {url: 'assets/people/anims/mixamo_lib.glb', loader: X.ld}); // loader: anything with loadAsync(url) -> gltf
//@   await ANIMS.load();                       // once; the library is ~470 KB gzipped, 40 clips
//@   const c = ANIMS.attach(person, {female: true});  // bones named mixamorig:* / mixamorig* (or the man.glb humanoid names; {boneMap} for others)
//@   c.play('wave', {fade: .3});               // one-shots return to the previous loop unless {then: null|'name'}
//@   c.loco(speed);                            // idle / walk / run blend by ground speed (world units per second)
//@   c.update(dt);                             // every frame
//@
//@ Retarget: per bone the WORLD rotation delta from the Y Bot rest is applied to the character's rest
//@ (after its rest pose is swung onto the Y Bot T-pose bone directions, so A-pose / lowered arms work),
//@ rotations only; the Hips translation is scaled by leg length. Clips are baked lazily per rig and
//@ cached, so clones of one model share the baked clips.
function makeAnims(T, opts) {
  opts = opts || {};
  const URL0 = opts.url || 'assets/people/anims/mixamo_lib.glb';
  const FPS = opts.fps || 30;
  const canon = n => n.replace(/^mixamorig\d*:?/, '');
  // other humanoid namings -> mixamo (e.g. assets/people/man.glb: "UpperArm.L_00", loaded as "UpperArmL_00")
  const ALIAS = {Chest: 'Spine1', UpperChest: 'Spine2'};
  for (const [s, S] of [['L', 'Left'], ['R', 'Right']]) {
    Object.assign(ALIAS, {['Shoulder' + s]: S + 'Shoulder', ['UpperArm' + s]: S + 'Arm', ['LowerArm' + s]: S + 'ForeArm', ['Hand' + s]: S + 'Hand',
      ['UpperLeg' + s]: S + 'UpLeg', ['LowerLeg' + s]: S + 'Leg', ['Foot' + s]: S + 'Foot', ['Toes' + s]: S + 'ToeBase'});
    for (const [f, F] of [['Thumb', 'Thumb'], ['Index', 'Index'], ['Middle', 'Middle'], ['Ring', 'Ring'], ['Little', 'Pinky']])
      ['', '01', '02'].forEach((k, i) => { ALIAS['Finger' + f + k + s] = S + 'Hand' + F + (i + 1); });
  }
  const canonT = (n, map) => { if (map && map[n]) return map[n]; if (/^mixamorig/.test(n)) return canon(n); const b = n.replace(/_\d+$/, '').replace(/\./g, ''); return ALIAS[b] || b; };
  const LIB = {ready: false, src: null, clips: {}, meta: {}, names: []};
  let loading = null;

  // ---------- library ----------
  function load(url) {
    if (loading) return loading;
    const ld = opts.loader; if (!ld) throw new Error('makeAnims: pass {loader} (GLTFLoader-like, loadAsync)');
    loading = ld.loadAsync(url || URL0).then(g => {
      const root = g.scene; root.updateMatrixWorld(true);
      const bones = {}; root.traverse(o => { if (o !== root && o.name) bones[canon(o.name)] = o; });
      const hips = bones.Hips; const base = hips.parent; const bi = new T.Matrix4().copy(base.matrixWorld).invert();
      const src = {bones, order: [], parent: {}, Lq: {}, Lp: {}, Wq0: {}, Wp0: {}};
      const wq = new T.Quaternion(), m = new T.Matrix4();
      hips.traverse(o => { const n = canon(o.name); src.order.push(n); src.parent[n] = o === hips ? null : canon(o.parent.name);
        src.Lq[n] = o.quaternion.clone(); src.Lp[n] = o.position.clone();
        m.multiplyMatrices(bi, o.matrixWorld); src.Wp0[n] = new T.Vector3().setFromMatrixPosition(m); src.Wq0[n] = new T.Quaternion().setFromRotationMatrix(m); });
      LIB.src = src; LIB.scene = root; LIB.raw = {};
      const ex = (g.parser && g.parser.json && g.parser.json.animations) || [];
      for (const c of g.animations) {
        const e = (ex.find(a => a.name === c.name) || {}).extras || (g.userData && g.userData.clips && g.userData.clips[c.name]) || {};
        const tr = {};
        for (const t of c.tracks) { const [b, p] = t.name.split('.'); const n = canon(b); (tr[n] || (tr[n] = {}))[p] = t; }
        LIB.raw[c.name] = c;
        LIB.clips[c.name] = {name: c.name, dur: e.dur || c.duration, tracks: tr};
        LIB.meta[c.name] = Object.assign({dur: c.duration, loop: false}, e);
      }
      LIB.names = Object.keys(LIB.clips).sort();
      LIB.ready = true; return LIB;
    });
    return loading;
  }

  // ---------- target rig analysis ----------
  const PRIMARY = {Spine2: 'Neck', LeftHand: 'LeftHandMiddle1', RightHand: 'RightHandMiddle1'};
  function analyse(obj, map) {
    const canon = n => canonT(n, map);
    const src = LIB.src; const B = {};
    let sk = null;
    obj.traverse(o => { if (o.isBone) { const n = canon(o.name); if (!B[n]) B[n] = o; } if (o.isSkinnedMesh && !sk) sk = o.skeleton; });
    const hips = B.Hips; if (!hips) return null;
    // rest locals: from the skeleton's inverse bind matrices (the bind pose), current transform otherwise
    const Lq = {}, Lp = {}, idx = new Map(); if (sk) sk.bones.forEach((b, i) => idx.set(b, i));
    const W = b => new T.Matrix4().copy(sk.boneInverses[idx.get(b)]).invert();
    const m = new T.Matrix4(), tq = new T.Quaternion(), tp = new T.Vector3(), ts = new T.Vector3();
    const order = []; hips.traverse(o => { if (o.isBone) order.push(o); });
    for (const b of order) {
      const n = canon(b.name);
      if (b !== hips && sk && idx.has(b) && idx.has(b.parent)) { m.copy(W(b.parent)).invert().multiply(W(b)); m.decompose(tp, tq, ts); Lq[n] = tq.clone(); Lp[n] = tp.clone(); }
      else { Lq[n] = b.quaternion.clone(); Lp[n] = b.position.clone(); }
    }
    // rest world in the hips-parent frame
    const Wq = {}, Wp = {};
    for (const b of order) { const n = canon(b.name), p = b === hips ? null : canon(b.parent.name);
      if (!p) { Wq[n] = Lq[n].clone(); Wp[n] = Lp[n].clone(); }
      else { Wq[n] = Wq[p].clone().multiply(Lq[n]); Wp[n] = Lp[n].clone().applyQuaternion(Wq[p]).add(Wp[p]); } }
    // body frame alignment C: source frame -> target frame (up = hips->head, side = left->right upleg)
    const basis = (P, s) => { const up = (P.Head || P.Neck || P.Spine2).clone().sub(P.Hips).normalize();
      const side = P.RightUpLeg.clone().sub(P.LeftUpLeg); side.addScaledVector(up, -side.dot(up)).normalize();
      const fw = new T.Vector3().crossVectors(side, up).normalize(); return new T.Matrix4().makeBasis(side, up, fw); };
    const Ms = basis(src.Wp0), Mt = basis(Wp);
    const C = new T.Quaternion().setFromRotationMatrix(Mt.clone().multiply(Ms.clone().transpose()));
    const Ci = C.clone().invert();
    const upT = new T.Vector3(0, 1, 0).applyMatrix4(new T.Matrix4().extractRotation(Mt));
    // leg-length scale for the hips translation
    const leg = (P, up) => P.Hips.clone().sub(P.LeftFoot.clone().add(P.RightFoot).multiplyScalar(.5)).dot(up);
    const k = leg(Wp, upT) / leg(src.Wp0, new T.Vector3(0, 1, 0));
    // swing the target rest onto the source T-pose bone directions (top-down)
    const Wq1 = {}, Wp1 = {}, dt = new T.Vector3(), ds = new T.Vector3(), S = new T.Quaternion();
    const kids = {}; for (const b of order) if (b !== hips) (kids[canon(b.parent.name)] || (kids[canon(b.parent.name)] = [])).push(canon(b.name));
    for (const b of order) {
      const n = canon(b.name), p = b === hips ? null : canon(b.parent.name);
      if (!p) { Wq1[n] = Wq[n].clone(); Wp1[n] = Wp[n].clone(); continue; }
      Wp1[n] = Lp[n].clone().applyQuaternion(Wq1[p]).add(Wp1[p]);
      Wq1[n] = Wq1[p].clone().multiply(Lq[n]);
      const ch = PRIMARY[n] || (kids[n] && kids[n].length === 1 ? kids[n][0] : null);
      if (ch && Lp[ch] && src.Wp0[n] && src.Wp0[ch]) {
        dt.copy(Lp[ch]).applyQuaternion(Wq1[n]);
        ds.copy(src.Wp0[ch]).sub(src.Wp0[n]).applyQuaternion(C);
        if (dt.lengthSq() > 1e-12 && ds.lengthSq() > 1e-12) { S.setFromUnitVectors(dt.normalize(), ds.normalize()); Wq1[n].premultiply(S); }
      }
    }
    // grounding: straightening the legs onto the T-pose directions changes the foot height; compensate on the hips
    const ft = P => ['LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot'].filter(n => P[n]).reduce((a, n) => a.add(P[n]), new T.Vector3()).multiplyScalar(.25);
    const gOff = upT.clone().multiplyScalar(ft(Wp).sub(ft(Wp1)).dot(upT));
    // target bone -> binding name (sanitised names bind by name and are shared by clones; others by uuid)
    const bind = {};
    for (const b of order) { const n = canon(b.name); bind[n] = T.PropertyBinding.sanitizeNodeName(b.name) === b.name ? b.name : b.uuid; }
    const sig = order.map(b => canon(b.name) + Lq[canon(b.name)].toArray().map(v => v.toFixed(4)).join(',')).join('|') + '|' + Lp.Hips.toArray().map(v => v.toFixed(4)) + '|' + k.toFixed(4) + '|' + ft(Wp).toArray().map(v => v.toFixed(4));
    return {B, hips, order: order.map(b => canon(b.name)), parent: Object.fromEntries(order.map(b => [canon(b.name), b === hips ? null : canon(b.parent.name)])),
      Lq, Lp, Wq1, C, Ci, k, bind, sig, upT, gOff, hip0: Lp.Hips.clone().add(gOff)};
  }

  // ---------- bake one clip for one rig ----------
  const CACHE = new Map(); let sigN = 0; const SIGS = new Map();
  function bake(rig, name, o) {
    const sid = SIGS.get(rig.sig) || (SIGS.set(rig.sig, ++sigN), sigN);
    const key = sid + '/' + name + (o.inPlace ? '/ip' : '');
    if (CACHE.has(key)) return CACHE.get(key);
    const src = LIB.src, L = LIB.clips[name]; const dur = L.dur;
    const N = Math.max(1, Math.round(dur * FPS)), times = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) times[i] = Math.min(dur, i / FPS);
    // interpolants for the source tracks
    const ev = {};
    for (const n in L.tracks) for (const p in L.tracks[n]) { const t = L.tracks[n][p]; (ev[n] || (ev[n] = {}))[p] = t.createInterpolant(); }
    const mapped = rig.order.filter(n => src.Wq0[n]);
    const out = {}; for (const n of rig.order) out[n] = new Float32Array((N + 1) * 4);
    const hp = new Float32Array((N + 1) * 3);
    const Ws = {}, Rt = {}; for (const n of src.order) Ws[n] = new T.Quaternion(); for (const n of rig.order) Rt[n] = new T.Quaternion();
    const lq = new T.Quaternion(), tmp = new T.Quaternion(), D = new T.Quaternion(), v = new T.Vector3();
    const inv0 = {}; for (const n of mapped) inv0[n] = src.Wq0[n].clone().invert();
    let p0 = null, p1 = null;
    for (let i = 0; i <= N; i++) {
      const t = times[i];
      for (const n of src.order) { const e = ev[n]; if (e && e.quaternion) lq.fromArray(e.quaternion.evaluate(t)).normalize(); else lq.copy(src.Lq[n]);
        const p = src.parent[n]; if (p) Ws[n].multiplyQuaternions(Ws[p], lq); else Ws[n].copy(lq); }
      for (const n of rig.order) {
        const p = rig.parent[n];
        if (src.Wq0[n]) { // Rt = C * Ws * Ws0^-1 * C^-1 * Wt0'
          D.multiplyQuaternions(Ws[n], inv0[n]); Rt[n].copy(rig.C).multiply(D).multiply(rig.Ci).multiply(rig.Wq1[n]);
        } else Rt[n].multiplyQuaternions(p ? Rt[p] : tmp.identity(), rig.Lq[n]);
        if (p) lq.copy(Rt[p]).invert().multiply(Rt[n]); else lq.copy(Rt[n]);
        if (i && lq.x * out[n][i * 4 - 4] + lq.y * out[n][i * 4 - 3] + lq.z * out[n][i * 4 - 2] + lq.w * out[n][i * 4 - 1] < 0) lq.set(-lq.x, -lq.y, -lq.z, -lq.w);
        lq.toArray(out[n], i * 4);
      }
      // hips translation: rest + C * (src - src rest) * k
      const e = ev.Hips && ev.Hips.position;
      if (e) v.fromArray(e.evaluate(t)).sub(src.Lp.Hips); else v.set(0, 0, 0);
      if (i === 0) p0 = v.clone(); if (i === N) p1 = v.clone();
      v.applyQuaternion(rig.C).multiplyScalar(rig.k).add(rig.hip0); v.toArray(hp, i * 3);
    }
    if (o.inPlace && p0) { // strip horizontal root motion, keep height
      const up = rig.upT;
      for (let i = 0; i <= N; i++) { v.fromArray(hp, i * 3).sub(rig.hip0); v.copy(up).multiplyScalar(v.dot(up)); v.add(rig.hip0).toArray(hp, i * 3); }
    }
    const tracks = [];
    for (const n of rig.order) {
      const a = out[n]; let cst = true;
      for (let i = 4; i < a.length && cst; i += 4) if (Math.abs(a[i] * a[0] + a[i + 1] * a[1] + a[i + 2] * a[2] + a[i + 3] * a[3]) < 0.999999) cst = false;
      tracks.push(cst ? new T.QuaternionKeyframeTrack(rig.bind[n] + '.quaternion', [0], Array.from(a.subarray(0, 4))) : new T.QuaternionKeyframeTrack(rig.bind[n] + '.quaternion', times, a));
    }
    tracks.push(new T.VectorKeyframeTrack(rig.bind.Hips + '.position', times, hp));
    const clip = new T.AnimationClip(name, dur, tracks);
    CACHE.set(key, clip); return clip;
  }

  // ---------- controller ----------
  function attach(obj, ao) {
    ao = ao || {};
    if (!LIB.ready) throw new Error('ANIMS.attach before load()');
    const rig = analyse(obj, ao.boneMap); if (!rig) return null;
    const mixer = new T.AnimationMixer(obj);
    const acts = {};
    const resolve = n => (ao.female && LIB.clips[n + '_f']) ? n + '_f' : (LIB.clips[n] ? n : (LIB.clips[n.replace(/_f$/, '')] ? n.replace(/_f$/, '') : null));
    const action = (n, o) => { const k = n + (o && o.inPlace ? '/ip' : ''); return acts[k] || (acts[k] = mixer.clipAction(bake(rig, n, o || {}))); };
    const worldScale = () => { const s = new T.Vector3(); rig.hips.parent.getWorldScale(s); return s.y; };
    const C = {
      mixer, rig, obj, current: null, mode: null,
      has: n => !!resolve(n),
      clip: n => { const r = resolve(n); return r ? action(r).getClip() : null; },
      // ground speed of a locomotion clip at timeScale 1, in world units/s for this character
      naturalSpeed(n) { const r = resolve(n); return r ? (LIB.meta[r].speed || 0) * rig.k * worldScale() : 0; },
      play(n, o) {
        o = o || {}; const r = resolve(n); if (!r) return null;
        const meta = LIB.meta[r], fade = o.fade == null ? .25 : o.fade;
        const a = action(r, {inPlace: o.inPlace});
        const loop = o.loop == null ? meta.loop : o.loop;
        if (C.mode === 'loco') { for (const k of ['idle', 'walk', 'run']) { const x = C._loco[k]; if (x) x.fadeOut(fade); } C.mode = null; }
        const prev = C.current;
        if (prev === a && a.isRunning()) return a;
        a.reset(); a.enabled = true; a.setEffectiveTimeScale(o.timeScale || 1); a.setEffectiveWeight(1);
        a.setLoop(loop ? T.LoopRepeat : T.LoopOnce, Infinity); a.clampWhenFinished = !loop;
        if (prev && prev !== a) { a.crossFadeFrom(prev, fade, false); } else if (fade) a.fadeIn(fade);
        a.play();
        if (!loop) { C._then = o.then !== undefined ? o.then : (C._last || 'idle'); C._once = a; } else { C._last = n; C._once = null; }
        C.current = a; return a;
      },
      // locomotion: v in world units/s. idle -> walk -> run, phase-synced; timeScale matches ground speed
      loco(v, o) {
        o = o || {};
        const L = C._loco || (C._loco = {idle: action(resolve('idle')), walk: action(resolve(o.walk || 'walk')), run: action(resolve(o.run || 'run'))});
        const fade = o.fade == null ? .3 : o.fade;
        if (C.mode !== 'loco') {
          for (const k in L) { const a = L[k]; a.reset(); a.setLoop(T.LoopRepeat, Infinity); a.setEffectiveWeight(0); a.play(); }
          if (C.current && !Object.values(L).includes(C.current)) C.current.fadeOut(fade);
          C.mode = 'loco'; C._lf = 0; C._fade = fade; C.current = null; C._once = null;
        }
        C._v = v; return C;
      },
      _locoUpdate(dt) {
        const L = C._loco, v = Math.max(0, C._v || 0);
        const vw = C.naturalSpeed('walk') || 1, vr = C.naturalSpeed('run') || 3;
        const Tw = L.walk.getClip().duration, Tr = L.run.getClip().duration;
        let wi = 0, ww = 0, wr = 0, tsw = 1, tsr = 1;
        if (v < vw * .5) { const b = v / (vw * .5); wi = 1 - b; ww = b; tsw = Math.max(.5, v / vw); }
        else if (v <= vw) { ww = 1; tsw = v / vw; }
        else if (v < vr) { const b = (v - vw) / (vr - vw); ww = 1 - b; wr = b; const cyc = Tw + (Tr - Tw) * b; tsw = Tw / cyc; tsr = Tr / cyc;
          // keep run phase locked to walk phase
          L.run.time = (L.walk.time / Tw) * Tr; }
        else { wr = 1; tsr = v / vr; }
        C._lf = Math.min(1, C._lf + dt / (C._fade || .3)); const f = C._lf;
        L.idle.setEffectiveWeight(wi * f); L.walk.setEffectiveWeight(ww * f); L.run.setEffectiveWeight(wr * f);
        L.walk.setEffectiveTimeScale(tsw); L.run.setEffectiveTimeScale(tsr);
        if (wr > 0 && ww === 0) L.walk.time = (L.run.time / Tr) * Tw; // re-sync walk when running only
      },
      update(dt) {
        if (C.mode === 'loco') C._locoUpdate(dt);
        mixer.update(dt);
        if (C._once && !C._once.isRunning() && C._once.time >= C._once.getClip().duration - 1e-3) {
          const nx = C._then; C._once = null; if (nx) C.play(nx, {fade: .3});
        }
      },
      stop() { mixer.stopAllAction(); C.current = null; C.mode = null; },
      dispose() { mixer.stopAllAction(); mixer.uncacheRoot(obj); },
    };
    return C;
  }

  LIB.load = load; LIB.attach = attach; LIB.bake = bake; LIB.analyse = analyse; LIB.cache = CACHE;
  return LIB;
}
if (typeof window !== 'undefined') window.makeAnims = makeAnims;
