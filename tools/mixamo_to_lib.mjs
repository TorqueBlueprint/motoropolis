// tools/mixamo_to_lib.mjs - convert Mixamo FBX animations (Y Bot, "Without Skin") into ONE compact
// animation-only GLB library: assets/people/anims/mixamo_lib.glb (+ .gz).
//
// The raw FBX files are NOT part of the repo (Mixamo terms forbid redistributing them); only the
// converted, merged clip library is committed. The GLB contains the bare 65-joint mixamorig
// skeleton (rest pose, metres, no mesh) plus the clips. Runtime retargeting: src/js/people/anims.js
//
// Usage (needs three@0.169 with examples/jsm; no network):
//   THREE_DIR=/path/to/node_modules/three node tools/mixamo_to_lib.mjs <fbx_dir> [out.glb]
//
// What it does per clip:
//  - names normalised (idle, walk, run, ... *_f for the female variants), see NAMES below
//  - locomotion clips must be in place: any horizontal Hips drift is removed (vertical bob and
//    sideways sway are kept), and the natural ground speed (m/s for the 0.998 m Y Bot hips) is
//    measured from the planted foot and stored in extras
//  - tracks equal to the rest pose are dropped, constant tracks keep one key, the rest are
//    key-reduced (rotation error <= ~0.25 deg body / 0.6 deg fingers, position <= 2 mm)
//  - rotations are stored as normalized SHORT (glTF core allows this for animation outputs)
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import {pathToFileURL} from 'url';

const THREE_DIR = process.env.THREE_DIR;
if (!THREE_DIR) { console.error('set THREE_DIR to a three@0.169 package dir'); process.exit(1); }
const THREE = await import(pathToFileURL(path.join(THREE_DIR, 'build/three.module.js')).href);
const {FBXLoader} = await import(pathToFileURL(path.join(THREE_DIR, 'examples/jsm/loaders/FBXLoader.js')).href);

const SRC = process.argv[2];
const OUT = process.argv[3] || path.join(path.dirname(new URL(import.meta.url).pathname), '../assets/people/anims/mixamo_lib.glb');

// Mixamo file name -> library clip name. loop: cycles; loco: must be in place (drift removed, speed measured)
const NAMES = {
  'Idle': ['idle', {loop: 1}],
  'Walking': ['walk', {loop: 1, loco: 'z'}], 'Walking woman': ['walk_f', {loop: 1, loco: 'z'}],
  'Running': ['run', {loop: 1, loco: 'z'}], 'Running woman': ['run_f', {loop: 1, loco: 'z'}],
  'Walking Backwards': ['walk_back', {loop: 1, loco: 'z'}], 'Walking Backwards woman': ['walk_back_f', {loop: 1, loco: 'z'}],
  'Left Strafe Walking': ['strafe_l', {loop: 1, loco: 'x'}], 'Left Strafe Walk woman': ['strafe_l_f', {loop: 1, loco: 'x'}],
  'Right Strafe Walking': ['strafe_r', {loop: 1, loco: 'x'}], 'Right Strafe Walk woman': ['strafe_r_f', {loop: 1, loco: 'x'}],
  'Jump': ['jump', {}], 'Jump woman': ['jump_f', {}],
  'Left Turn': ['turn_l', {inplace: 1}], 'Left Turn woman': ['turn_l_f', {inplace: 1}],
  'Right Turn': ['turn_r', {inplace: 1}], 'Right Turn woman': ['turn_r_f', {inplace: 1}],
  'Entering Car': ['car_enter', {root: 1}], 'Exiting Car': ['car_exit', {root: 1}],
  'Sitting Idle': ['sit_idle', {loop: 1}], 'Sitting Idle woman': ['sit_idle_f', {loop: 1}],
  'Open Door Outwards': ['open_door', {root: 1}],
  'Waving': ['wave', {loop: 1}], 'Talking': ['talk', {loop: 1}], 'Talking 2': ['talk2', {loop: 1}],
  'Clapping': ['clap', {loop: 1}], 'Standing Thumbs Up': ['thumbs_up', {}], 'Cheering': ['cheer', {loop: 1}],
  'Silly Dancing': ['dance1', {loop: 1}], 'Silly Dancing 2': ['dance2', {loop: 1}],
  'Dancing Maraschino Step woman': ['dance3_f', {loop: 1}], 'Jazz Dancing woman': ['dance4_f', {loop: 1}],
  'Kneeling Down': ['kneel', {}], 'Working On Device': ['work_device', {loop: 1, seated: 1}], 'Typing': ['typing', {loop: 1, seated: 1}],
  'Picking Up': ['pick_up', {}], 'carrying Walking': ['carry_walk', {loop: 1, loco: 'z'}], 'Carrying Turn': ['carry_turn', {inplace: 1}],
  'Pointing': ['point', {}], 'Pointing 2': ['point2', {}],
};

const FOOT_EPS = +(process.env.FOOT_EPS || 0.012);
const CM = 0.01; // Mixamo FBX is in centimetres
const TOL_ROT = 0.0045, TOL_ROT_FINGER = 0.011, TOL_POS = 0.002;
const isFinger = n => /Hand(Thumb|Index|Middle|Ring|Pinky)/.test(n);
const canon = n => n.replace(/^mixamorig:?/, '');

function loadFBX(f) {
  const b = fs.readFileSync(f);
  const w = console.warn; console.warn = () => {};
  try { return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); } finally { console.warn = w; }
}

// ---------- read everything ----------
const files = fs.readdirSync(SRC).filter(f => /\.fbx$/i.test(f)).sort();
let rig = null; // [{name,parent,t,r}]
const clips = [];
for (const f of files) {
  const key = f.replace(/\.fbx$/i, '').trim();
  const nm = NAMES[key];
  if (!nm) { console.error('!! no name mapping for', f); process.exit(1); }
  const g = loadFBX(path.join(SRC, f));
  const bones = []; g.traverse(o => { if (o.isBone) bones.push(o); });
  const r = bones.map(o => ({name: canon(o.name), parent: o.parent && o.parent.isBone ? canon(o.parent.name) : null,
    t: o.position.toArray().map(v => v * CM), r: o.quaternion.toArray()}));
  if (!rig) rig = r;
  else {
    let bad = 0;
    const byName = Object.fromEntries(r.map(x => [x.name, x]));
    for (let i = 0; i < rig.length; i++) {
      const a = rig[i], b2 = byName[a.name];
      if (!b2 || a.parent !== b2.parent || Math.abs(a.r[0] * b2.r[0] + a.r[1] * b2.r[1] + a.r[2] * b2.r[2] + a.r[3] * b2.r[3]) < 0.9999 ||
        a.t.some((v, k) => Math.abs(v - b2.t[k]) > 1e-4)) bad++;
    }
    if (bad || r.length !== rig.length) { console.error('!! rest pose differs in', f, bad); process.exit(1); }
  }
  const c = g.animations[0];
  clips.push({file: f, name: nm[0], opt: nm[1], clip: c});
}
const boneIdx = Object.fromEntries(rig.map((b, i) => [b.name, i]));

// ---------- helpers ----------
const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion();
function fixSigns(v) { for (let i = 4; i < v.length; i += 4) if (v[i] * v[i - 4] + v[i + 1] * v[i - 3] + v[i + 2] * v[i - 2] + v[i + 3] * v[i - 1] < 0) for (let k = 0; k < 4; k++) v[i + k] = -v[i + k]; }
const qAng = (a, ai, b, bi) => 2 * Math.acos(Math.min(1, Math.abs(a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3])));
// greedy key reduction; returns kept indices
function reduce(times, vals, stride, tol, isQ) {
  const n = times.length; if (n <= 2) return [...Array(n).keys()];
  const keep = [0]; let a = 0;
  const tmp = new Float64Array(stride), A = new Float64Array(stride), B = new Float64Array(stride);
  const err = (i, j, k) => { // error at k interpolating between i and j
    const s = (times[k] - times[i]) / (times[j] - times[i]);
    if (isQ) {
      q.fromArray(vals, i * 4); q2.fromArray(vals, j * 4); q3.slerpQuaternions(q, q2, s);
      return qAng([q3.x, q3.y, q3.z, q3.w], 0, vals, k * 4);
    }
    let e = 0; for (let c = 0; c < stride; c++) { const v = vals[i * stride + c] * (1 - s) + vals[j * stride + c] * s - vals[k * stride + c]; e += v * v; } return Math.sqrt(e);
  };
  for (let j = 2; j < n; j++) {
    let ok = true; for (let k = a + 1; k < j; k++) if (err(a, j, k) > tol) { ok = false; break; }
    if (!ok) { keep.push(j - 1); a = j - 1; }
  }
  keep.push(n - 1); return keep;
}

// uniform-stride decimation (keeps the number of distinct time accessors tiny); last frame always kept
function strideReduce(times, vals, tol, isQ) {
  const n = times.length, st = isQ ? 4 : 3;
  for (const s of [15, 12, 10, 8, 6, 5, 4, 3, 2]) {
    if (s * 2 >= n) continue;
    const idx = []; for (let i = 0; i < n; i += s) idx.push(i); if (idx[idx.length - 1] !== n - 1) idx.push(n - 1);
    let ok = true;
    for (let j = 0; j < idx.length - 1 && ok; j++) {
      const a = idx[j], b = idx[j + 1];
      for (let k = a + 1; k < b; k++) {
        const u = (times[k] - times[a]) / (times[b] - times[a]); let e;
        if (isQ) { q.fromArray(vals, a * 4); q2.fromArray(vals, b * 4); q3.slerpQuaternions(q, q2, u); e = qAng([q3.x, q3.y, q3.z, q3.w], 0, vals, k * 4); }
        else { e = 0; for (let c = 0; c < 3; c++) { const v = vals[a * 3 + c] * (1 - u) + vals[b * 3 + c] * u - vals[k * 3 + c]; e += v * v; } e = Math.sqrt(e); }
        if (e > tol) { ok = false; break; }
      }
    }
    if (ok) return idx;
  }
  return [...Array(n).keys()];
}

// world positions of the source rig for one frame (positions in metres), sampling a clip
const restObjs = rig.map(b => { const o = new THREE.Object3D(); o.name = b.name; o.position.fromArray(b.t); o.quaternion.fromArray(b.r); return o; });
const rigRoot = new THREE.Object3D();
rig.forEach((b, i) => (b.parent ? restObjs[boneIdx[b.parent]] : rigRoot).add(restObjs[i]));
function poseAt(tracks, t) {
  rig.forEach((b, i) => { restObjs[i].position.fromArray(b.t); restObjs[i].quaternion.fromArray(b.r); });
  for (const tr of tracks) {
    const o = restObjs[boneIdx[tr.bone]]; const res = tr.interp.evaluate(t);
    if (tr.prop === 'quaternion') o.quaternion.fromArray(res).normalize(); else o.position.fromArray(res);
  }
  rigRoot.updateMatrixWorld(true);
  return n => new THREE.Vector3().setFromMatrixPosition(restObjs[boneIdx[n]].matrixWorld);
}

// ---------- process clips ----------
const out = []; const report = [];
for (const C of clips) {
  const c = C.clip; const dur = c.duration;
  const tracks = [];
  for (const tr of c.tracks) {
    const m = tr.name.match(/^(.*)\.(quaternion|position)$/); if (!m) continue;
    const bone = canon(m[1]); if (!(bone in boneIdx)) continue;
    if (m[2] === 'position' && bone !== 'Hips') continue; // only the root carries translation
    const vals = Float64Array.from(tr.values); const times = Float64Array.from(tr.times);
    if (m[2] === 'position') for (let i = 0; i < vals.length; i++) vals[i] *= CM; else fixSigns(vals);
    tracks.push({bone, prop: m[2], times, vals});
  }
  // in-place: remove linear horizontal Hips drift (keeps bob and sway, makes the loop seamless)
  let drift = 0;
  const hp = tracks.find(t => t.bone === 'Hips' && t.prop === 'position');
  if (hp && (C.opt.loco || C.opt.inplace)) {
    const n = hp.times.length, v = hp.vals;
    const dx = v[3 * n - 3] - v[0], dz = v[3 * n - 1] - v[2]; drift = Math.hypot(dx, dz);
    if (drift > 0.005) for (let i = 0; i < n; i++) { const s = (hp.times[i] - hp.times[0]) / (hp.times[n - 1] - hp.times[0] || 1); v[3 * i] -= dx * s; v[3 * i + 2] -= dz * s; }
  }
  // natural ground speed from the planted foot (locomotion only)
  let speed = 0;
  if (C.opt.loco) {
    for (const tr of tracks) tr.interp = new (tr.prop === 'quaternion' ? THREE.QuaternionLinearInterpolant : THREE.LinearInterpolant)(tr.times, tr.vals, tr.prop === 'quaternion' ? 4 : 3, new Float64Array(tr.prop === 'quaternion' ? 4 : 3));
    const N = Math.round(dur * 60), samp = [];
    for (let i = 0; i <= N; i++) { const P = poseAt(tracks, dur * i / N); samp.push([P('LeftToeBase'), P('RightToeBase')]); }
    const ax = C.opt.loco; const vs = [];
    for (let s = 0; s < 2; s++) {
      const ys = samp.map(p => p[s].y), ymin = Math.min(...ys);
      for (let i = 1; i <= N; i++) if (ys[i] < ymin + FOOT_EPS && ys[i - 1] < ymin + FOOT_EPS) vs.push(Math.abs(samp[i][s][ax] - samp[i - 1][s][ax]) / (dur / N));
    }
    vs.sort((a, b) => a - b); speed = vs.length ? vs[vs.length >> 1] : 0;
  }
  // drop rest/static tracks, reduce the rest
  const kept = []; let keys0 = 0, keys1 = 0, dropped = 0;
  for (const tr of tracks) {
    const isQ = tr.prop === 'quaternion', st = isQ ? 4 : 3, n = tr.times.length; keys0 += n;
    const tol = isQ ? (isFinger(tr.bone) ? TOL_ROT_FINGER : TOL_ROT) : TOL_POS;
    const rest = isQ ? rig[boneIdx[tr.bone]].r : rig[boneIdx[tr.bone]].t;
    const dev = i => isQ ? qAng(tr.vals, i * 4, rest, 0) : Math.hypot(tr.vals[i * 3] - rest[0], tr.vals[i * 3 + 1] - rest[1], tr.vals[i * 3 + 2] - rest[2]);
    const devF = i => isQ ? qAng(tr.vals, i * 4, tr.vals, 0) : Math.hypot(tr.vals[i * 3] - tr.vals[0], tr.vals[i * 3 + 1] - tr.vals[1], tr.vals[i * 3 + 2] - tr.vals[2]);
    let atRest = true, constant = true;
    for (let i = 0; i < n; i++) { if (dev(i) > tol) atRest = false; if (devF(i) > tol) constant = false; }
    if (atRest && tr.bone !== 'Hips') { dropped++; continue; }
    let idx = constant ? [0] : (process.env.STRIDE ? strideReduce(tr.times, tr.vals, tol, isQ) : reduce(tr.times, tr.vals, st, tol, isQ));
    if (tr.bone === 'Hips' && tr.prop === 'position' && idx[idx.length - 1] !== n - 1) idx.push(n - 1);
    keys1 += idx.length;
    kept.push({bone: tr.bone, prop: tr.prop, times: Float32Array.from(idx.map(i => tr.times[i] - tr.times[0])), vals: idx.flatMap(i => Array.from(tr.vals.slice(i * st, i * st + st)))});
  }
  const meta = {dur: +dur.toFixed(4), loop: !!C.opt.loop};
  if (C.opt.loco) { meta.speed = +speed.toFixed(3); meta.axis = C.opt.loco; }
  if (C.opt.root) meta.rootMotion = true;
  if (C.opt.seated) meta.seated = true;
  if (/_f$/.test(C.name)) meta.female = true;
  out.push({name: C.name, meta, tracks: kept});
  report.push(`${C.name.padEnd(12)} <- ${C.file.padEnd(36)} ${dur.toFixed(2)}s keys ${keys0}->${keys1} dropped ${dropped}${drift > 0.005 ? ' DRIFT ' + (drift * 100).toFixed(1) + 'cm removed' : ''}${speed ? ' speed ' + speed.toFixed(2) + 'm/s' : ''}`);
}
out.sort((a, b) => a.name.localeCompare(b.name));

// ---------- write GLB ----------
// three pools (times f32, rotations i16, translations f32) -> three bufferViews; accessors index into them
const pools = {t: [], r: [], p: []}, poolLen = {t: 0, r: 0, p: 0};
const accessors = [];
function pushPool(k, typed) { const off = poolLen[k]; pools[k].push(Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength)); poolLen[k] += typed.byteLength; return off; }
const BV = {t: 0, r: 1, p: 2};
const timeCache = new Map();
const f9 = x => Number(Math.fround(x).toPrecision(9));
function timeAccessor(times) {
  const k = Array.from(times).join(',');
  if (timeCache.has(k)) return timeCache.get(k);
  accessors.push({bufferView: BV.t, byteOffset: pushPool('t', times), componentType: 5126, count: times.length, type: 'SCALAR', min: [f9(times[0])], max: [f9(times[times.length - 1])]});
  timeCache.set(k, accessors.length - 1); return accessors.length - 1;
}
function rotAccessor(vals) {
  const a = new Int16Array(vals.length);
  for (let i = 0; i < vals.length; i += 4) {
    const l = Math.hypot(vals[i], vals[i + 1], vals[i + 2], vals[i + 3]) || 1;
    for (let k = 0; k < 4; k++) a[i + k] = Math.round(Math.max(-1, Math.min(1, vals[i + k] / l)) * 32767);
  }
  accessors.push({bufferView: BV.r, byteOffset: pushPool('r', a), componentType: 5122, normalized: true, count: vals.length / 4, type: 'VEC4'}); return accessors.length - 1;
}
function posAccessor(vals) {
  accessors.push({bufferView: BV.p, byteOffset: pushPool('p', Float32Array.from(vals)), componentType: 5126, count: vals.length / 3, type: 'VEC3'}); return accessors.length - 1;
}
const r6 = v => +v.toFixed(6);
const nodes = rig.map(b => ({name: 'mixamorig:' + b.name, translation: b.t.map(r6), rotation: b.r.map(r6)}));
rig.forEach((b, i) => { if (b.parent) { const p = nodes[boneIdx[b.parent]]; (p.children || (p.children = [])).push(i); } });
nodes.push({name: 'mixamo_lib', children: rig.map((b, i) => b.parent ? -1 : i).filter(i => i >= 0)});
const animations = out.map(A => {
  const samplers = [], channels = [];
  for (const tr of A.tracks) {
    samplers.push({input: timeAccessor(tr.times), output: tr.prop === 'quaternion' ? rotAccessor(tr.vals) : posAccessor(tr.vals), interpolation: 'LINEAR'});
    channels.push({sampler: samplers.length - 1, target: {node: boneIdx[tr.bone], path: tr.prop === 'quaternion' ? 'rotation' : 'translation'}});
  }
  return {name: A.name, samplers, channels, extras: A.meta};
});
const gltf = {
  asset: {version: '2.0', generator: 'motoropolis tools/mixamo_to_lib.mjs',
    extras: {note: 'Animation clips only (no mesh). Source: Mixamo (Y Bot, without skin, 30 fps). Retarget at runtime with src/js/people/anims.js', hipsHeight: r6(rig[0].t[1])}},
  scene: 0, scenes: [{nodes: [nodes.length - 1]}], nodes, animations, accessors, bufferViews: [],
  buffers: [{byteLength: 0}],
  extras: {clips: Object.fromEntries(out.map(A => [A.name, A.meta]))},
};
const parts = []; let binLen = 0;
for (const k of ['t', 'r', 'p']) { const buf = Buffer.concat(pools[k]); gltf.bufferViews.push({buffer: 0, byteOffset: binLen, byteLength: buf.length}); parts.push(buf); binLen += buf.length; const pad = (4 - binLen % 4) % 4; if (pad) { parts.push(Buffer.alloc(pad)); binLen += pad; } }
gltf.buffers[0].byteLength = binLen;
const json = Buffer.from(JSON.stringify(gltf));
const jpad = Buffer.alloc((4 - json.length % 4) % 4, 0x20);
const binBuf = Buffer.concat(parts);
const total = 12 + 8 + json.length + jpad.length + 8 + binBuf.length;
const hdr = Buffer.alloc(12); hdr.writeUInt32LE(0x46546C67, 0); hdr.writeUInt32LE(2, 4); hdr.writeUInt32LE(total, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(json.length + jpad.length, 0); jh.writeUInt32LE(0x4E4F534A, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(binBuf.length, 0); bh.writeUInt32LE(0x004E4942, 4);
const glb = Buffer.concat([hdr, jh, json, jpad, bh, binBuf]);
fs.mkdirSync(path.dirname(OUT), {recursive: true});
fs.writeFileSync(OUT, glb);
const gz = zlib.gzipSync(glb, {level: 9}); fs.writeFileSync(OUT + '.gz', gz);
console.log(report.join('\n'));
console.log(`\n${out.length} clips, ${rig.length} joints -> ${OUT}\n  glb ${(glb.length / 1024).toFixed(1)} KB (json ${(json.length / 1024).toFixed(1)} KB, bin ${(binBuf.length / 1024).toFixed(1)} KB), gz ${(gz.length / 1024).toFixed(1)} KB`);
