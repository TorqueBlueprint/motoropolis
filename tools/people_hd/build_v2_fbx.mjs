// FBX (Tripo + Mixamo auto-rig) -> HD person GLB for motoropolis: input = three FBXLoader->GLTFExporter export (geometry+skin, no texture)
// + the FBX's base-colour jpg (taken from an FBX2glTF export). Flips V (FBX -> glTF), renames bones to mixamorig:*, welds, Draco + WebP.
// usage: node build_v2.mjs three.glb fbx2gltf.glb out.glb [tex=2048] [q=90]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, textureCompress, draco, prune, dedup } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import fs from 'fs';
const [, , inp, rawp, outp, texS = '2048', qS = '90'] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() });
const doc = await io.read(inp), raw = await io.read(rawp);
const root = doc.getRoot();
for (const n of root.listNodes()) { n.setExtras({}); const nm = n.getName(); if (/^mixamorig[A-Z]/.test(nm)) n.setName('mixamorig:' + nm.slice(9)); }
for (const s of root.listScenes()) s.setName('Scene');
const img = raw.getRoot().listTextures()[0];
const tex = doc.createTexture('tex_hd').setImage(img.getImage()).setMimeType(img.getMimeType());
for (const m of root.listMaterials()) m.setBaseColorTexture(tex).setRoughnessFactor(0.9).setMetallicFactor(0).setDoubleSided(true);
for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
  const uv = p.getAttribute('TEXCOORD_0'), a = uv.getArray().slice(); for (let i = 1; i < a.length; i += 2) a[i] = 1 - a[i]; uv.setArray(a);
  const w = p.getAttribute('WEIGHTS_0'), j = p.getAttribute('JOINTS_0');
  if (j.getComponentType() !== 5121 && j.getArray().every(v => v < 256)) j.setArray(new Uint8Array(j.getArray()));
}
await doc.transform(weld(), dedup(), prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [+texS, +texS], quality: +qS }),
  draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizeGeneric: 12 }));
root.getAsset().generator = 'motoropolis build_v2 (Tripo/Mixamo FBX -> Draco/WebP, own mixamorig skeleton)';
await io.write(outp, doc);
const p0 = root.listMeshes()[0].listPrimitives()[0];
console.log(JSON.stringify({ out: outp, verts: p0.getAttribute('POSITION').getCount(), tris: p0.getIndices().getCount() / 3, bytes: fs.statSync(outp).size, joints: root.listSkins()[0].listJoints().length }));
