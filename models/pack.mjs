// Zmniejsza modele GLB bez widocznej zmiany: usuwa zbędne klatki animacji i nieużywane przedmioty,
// a resztę pakuje (EXT_meshopt_compression). Pliki w web/models są już po tym zabiegu; uruchom przy dodawaniu nowych.
//   npm i --no-save @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 meshoptimizer
//   node models/pack.mjs KATALOG_WE KATALOG_WY
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, reorder, resample, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [from, to] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const SRC = path.join(import.meta.dirname, '../src');
const code = readdirSync(SRC)
  .filter(f => f.endsWith('.ts'))
  .map(f => readFileSync(path.join(SRC, f), 'utf8'))
  .join('\n');
/** Zestawy: zostają tylko części, o które pyta kod (mikstury wybiera po numerze). */
function dropUnused(doc) {
  for (const n of doc.getRoot().getDefaultScene().listChildren()) {
    const name = n.getName();
    if (!code.includes(`'${name}'`) && !/^i_potion\d+_filled$/.test(name)) n.dispose();
  }
}
/** Kanał, który przez cały klip trzyma pozę spoczynkową, nic nie wnosi. */
function dropResting(doc) {
  for (const a of doc.getRoot().listAnimations()) {
    const len = Math.max(...a.listSamplers().map(s => s.getInput().getMax([])[0]));
    let kept = 0;
    const idle = [];
    for (const c of a.listChannels()) {
      const n = c.getTargetNode(),
        rest = { translation: n?.getTranslation(), rotation: n?.getRotation(), scale: n?.getScale() }[c.getTargetPath()],
        out = c.getSampler().getOutput(),
        v = [];
      let same = !!rest;
      for (let i = 0; same && i < out.getCount(); i++) {
        out.getElement(i, v);
        const flip = c.getTargetPath() === 'rotation' && v.reduce((s, x, k) => s + x * rest[k], 0) < 0 ? -1 : 1;
        same = v.every((x, k) => Math.abs(x * flip - rest[k]) < 1e-4);
      }
      const ends = Math.abs(c.getSampler().getInput().getMax([])[0] - len) < 1e-3;
      if (same) idle.push([c, ends]);
      else if (ends) kept++;
    }
    // długość klipu wynika z ostatniej klatki, więc jeden kanał musi do niej sięgać
    if (!kept) idle.splice(idle.findIndex(([, e]) => e), 1);
    for (const [c] of idle) {
      const s = c.getSampler();
      c.dispose();
      if (s.listParents().length < 2) s.dispose();
    }
  }
}
/** Obroty kości w 16 bitach: błąd poniżej 0,01 stopnia. */
function shortRotations(doc) {
  const done = new Set();
  for (const a of doc.getRoot().listAnimations())
    for (const c of a.listChannels()) {
      const o = c.getSampler().getOutput();
      if (c.getTargetPath() !== 'rotation' || done.has(o) || !(o.getArray() instanceof Float32Array)) continue;
      done.add(o);
      o.setArray(Int16Array.from(o.getArray(), x => Math.round(Math.max(-1, Math.min(1, x)) * 32767))).setNormalized(true);
    }
}
for (const f of readdirSync(from).filter(f => f.endsWith('.glb'))) {
  const doc = await io.read(`${from}/${f}`);
  doc.setLogger({ debug() {}, info() {}, warn: console.warn, error: console.error });
  if (/^(items|dungeon)/.test(f)) dropUnused(doc);
  await doc.transform(resample({ tolerance: 1e-4 }));
  dropResting(doc);
  shortRotations(doc);
  await doc.transform(dedup(), weld(), prune({ keepLeaves: true, keepAttributes: true, keepExtras: true, keepSolidTextures: true }), reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(`${to}/${f}`, doc);
  console.log(f, statSync(`${from}/${f}`).size >> 10, '->', statSync(`${to}/${f}`).size >> 10);
}
