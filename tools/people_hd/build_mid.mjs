// needs (npm): @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer draco3dgltf sharp
// LOD médio de um boneco: HD (Draco+WebP) -> simplificação de qualidade (meshoptimizer, com atributos) -> Draco+WebP
// usage: node people_mid.mjs in.glb out.glb [targetTris=10000] [tex=1024]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { compactPrimitive, textureCompress, draco, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import fs from 'fs';

const [, , inp, outp, tgtS = '10000', texS = '1024'] = process.argv;
const TARGET = +tgtS, TEX = +texS;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'draco3d.encoder': await draco3d.createEncoderModule(),
});
const doc = await io.read(inp);
await MeshoptSimplifier.ready;
const report = { in: inp, prims: [] };
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const idx = prim.getIndices().getArray();
  const pos = prim.getAttribute('POSITION').getArray();
  const nrm = prim.getAttribute('NORMAL')?.getArray();
  const uv = prim.getAttribute('TEXCOORD_0')?.getArray();
  const nv = pos.length / 3;
  // atributos: normal (3) + uv (2); pesos: normais moderadas, UV forte (evita esticar a textura na cara/mãos)
  const A = new Float32Array(nv * 5);
  for (let i = 0; i < nv; i++) {
    if (nrm) { A[i * 5] = nrm[i * 3]; A[i * 5 + 1] = nrm[i * 3 + 1]; A[i * 5 + 2] = nrm[i * 3 + 2]; }
    if (uv) { A[i * 5 + 3] = uv[i * 2]; A[i * 5 + 4] = uv[i * 2 + 1]; }
  }
  const W = [0.5, 0.5, 0.5, 1.5, 1.5];
  const srcTris = idx.length / 3;
  const target = Math.min(idx.length, Math.floor(TARGET * 3 / 3) * 3);
  const I32 = new Uint32Array(idx);
  const [out, err] = MeshoptSimplifier.simplifyWithAttributes(I32, pos, 3, A, 5, W, null, target, 0.05, []);
  const newIdx = nv < 65536 ? new Uint16Array(out) : new Uint32Array(out);
  prim.getIndices().setArray(newIdx);
  compactPrimitive(prim);
  report.prims.push({ srcTris, tris: newIdx.length / 3, verts: prim.getAttribute('POSITION').getCount(), err: +err.toFixed(5), scaleErr: +(err * MeshoptSimplifier.getScale(pos, 3)).toFixed(5) });
}
await doc.transform(
  prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [TEX, TEX], quality: 88 }),
  draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizeGeneric: 12 }),
);
doc.getRoot().getAsset().generator = 'motoropolis people_mid (HD -> meshoptimizer simplifyWithAttributes -> Draco/WebP)';
await io.write(outp, doc);
report.bytes = fs.statSync(outp).size;
console.log(JSON.stringify(report));
