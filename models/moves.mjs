// Wspólne ciosy postaci KayKit (jeden szkielet): z Knight.glb zostają same animacje ataków, bez siatek.
// Potem trzeba plik jeszcze spakować (models/pack.mjs, tam też opis instalacji bibliotek).
//   node models/moves.mjs KATALOG_WY
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';

const FROM =
  'https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/HEAD/addons/kaykit_character_pack_adventures/Characters/gltf/Knight.glb';
const CLIPS = {
  '1H_Melee_Attack_Slice_Diagonal': 'slash',
  '1H_Melee_Attack_Stab': 'thrust',
  '1H_Melee_Attack_Chop': 'smash',
  '2H_Melee_Attack_Slice': 'slash2',
  '2H_Melee_Attack_Stab': 'thrust2',
  '2H_Melee_Attack_Chop': 'smash2',
  Unarmed_Melee_Attack_Punch_A: 'punch',
  Unarmed_Melee_Attack_Kick: 'kick',
};
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS),
  r = await fetch(FROM);
if (!r.ok) throw new Error(String(r.status));
const doc = await io.readBinary(new Uint8Array(await r.arrayBuffer())),
  root = doc.getRoot();
for (const a of root.listAnimations()) {
  const to = CLIPS[a.getName()];
  // kości pomocnicze (IK, control) nie poruszają siatką
  for (const c of a.listChannels())
    if (!to || /IK|control/.test(c.getTargetNode()?.getName() ?? '') || c.getTargetPath() === 'scale') {
      const s = c.getSampler();
      c.dispose();
      if (s.listParents().length < 2) s.dispose();
    }
  if (to) a.setName(to);
  else a.dispose();
}
for (const n of root.listNodes()) n.setMesh(null).setSkin(null);
for (const l of [root.listMeshes(), root.listSkins(), root.listMaterials(), root.listTextures()]) for (const x of l) x.dispose();
await doc.transform(prune({ keepLeaves: true }));
await io.write(`${process.argv[2]}/moves.glb`, doc);
