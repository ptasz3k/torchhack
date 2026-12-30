// Pobiera stwory Quaterniusa (CC0) z Poly Pizza i zostawia te animacje, których używa gra, pod jej nazwami.
// Potem trzeba je jeszcze spakować (models/pack.mjs, tam też opis instalacji bibliotek).
//   node models/import.mjs KATALOG_WY
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';

/** nazwa w grze: [plik, strona modelu] */
const LIST = {
  q_chicken: ['a0001762-9352-48c3-9abd-be91e42db114', 'https://poly.pizza/m/ineV9pU5VL'],
  q_alien: ['b048d82a-7fc2-4631-b859-4bde0ed19b59', 'https://poly.pizza/m/RRliSQBP7r'],
  q_monkey: ['54ca5c4d-aa20-40ff-a510-25c1c6a48ee9', 'https://poly.pizza/m/j4rVPvxyLg'],
  q_yeti: ['40a831b3-686a-4af8-b189-a13b38a3c26a', 'https://poly.pizza/m/ceRHrn8HHE'],
  q_gargoyle: ['d6308fbf-fa2e-4cfe-b235-def7ede1ab90', 'https://poly.pizza/m/iHEuXiH6Aj'],
  q_demon: ['46b52ba4-5d2a-4fc8-85cc-3e980f199141', 'https://poly.pizza/m/LnfIziKv4o'],
  q_demon_fly: ['c2e39eb4-4b8e-4d31-b014-d637bf4e15c6', 'https://poly.pizza/m/Mo2ky6vkf8'],
  q_imp: ['6fbb8914-bd11-45e1-a906-51ace2ca5d2d', 'https://poly.pizza/m/S7jYW6Amye'],
  q_worm: ['0d4fc83b-f3e5-42c9-a69d-90ebfef458f4', 'https://poly.pizza/m/KiNAaBa4cK'],
  q_zombie: ['c4002f69-6979-42e8-ad6e-2f4e14fc3a9d', 'https://poly.pizza/m/VlXjG0N8Eg'],
  q_orc: ['52a479b3-a635-4a23-92cb-6697eaa5eed5', 'https://poly.pizza/m/5vO2YJsPEf'],
  q_dino: ['1c1ae302-b948-4de4-961a-44f762b722cf', 'https://poly.pizza/m/wuerCFCWNR'],
};
const CLIPS = {
  idle: ['Idle', 'Flying_Idle'],
  walk: ['Walk', 'Fast_Flying'],
  attack: ['Bite_Front', 'Punch', 'Headbutt', 'Attack'],
  hit: ['HitReact', 'HitRecieve'],
  death: ['Death'],
};
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const [name, [file]] of Object.entries(LIST)) {
  const r = await fetch(`https://static.poly.pizza/${file}.glb`);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  const doc = await io.readBinary(new Uint8Array(await r.arrayBuffer())),
    all = doc.getRoot().listAnimations(),
    keep = new Set();
  for (const [to, from] of Object.entries(CLIPS)) {
    const a = from.map(f => all.find(a => a.getName().split('|').pop() === f)).find(Boolean);
    if (a) keep.add(a.setName(to));
  }
  for (const a of all)
    if (!keep.has(a)) {
      for (const c of a.listChannels()) c.dispose();
      for (const s of a.listSamplers()) s.dispose();
      a.dispose();
    }
  await doc.transform(prune({ keepLeaves: true, keepSolidTextures: true }));
  await io.write(`${process.argv[2]}/${name}.glb`, doc);
  console.log(name, [...keep].map(a => a.getName()).join());
}
