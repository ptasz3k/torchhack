# 3D models (all CC0 1.0)

- **KayKit, Kay Lousberg** (www.kaylousberg.com): Adventurers, Skeletons, Dungeon Remastered.
  Source: github.com/KayKit-Game-Assets. Licences: `LICENSE-KayKit-*.txt`.
  `moves.glb` holds only the attack animations of the Adventurers (made with `models/moves.mjs`).
- **Quaternius** (quaternius.com): Animated Monster Pack and Cute Animated Monsters (OpenGameArt, files `o_*` and `c_*`),
  Ultimate Animated Animals, Easy Enemies, Animated Dinosaurs, Cute Fish, Modular Weapons, Ultimate RPG
  (GLB copies from github.com/trebeljahr/quaternius-showcase, licences in its LICENSES.md).
- **Quaternius**, files `q_*`: Ultimate Monsters, a zombie and a sea worm, from [Poly Pizza](https://poly.pizza/u/Quaternius).
  The page of each model is listed in `models/import.mjs`.

Changes: unused animations removed, common clip names, FBX converted to GLB,
items and dungeon pieces merged into `items.glb` and `dungeon.glb`,
redundant animation keys and unused pieces removed, files packed with `models/pack.mjs`. Recolouring happens in `src/assets.ts`.
