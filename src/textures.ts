import * as THREE from 'three';
import { fernG, shroomG, tuftG, vineG } from './plants.js';
import * as A from './assets.js';
import { G, H, W, dirty, ents, feats } from './state.js';
import { scene, world } from './scene.js';
import { sync } from './entities.js';
import { isMesh } from './types.js';

/* tekstury rysowane w kodzie */
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
type Draw = (g: CanvasRenderingContext2D) => void;
function tex(draw: Draw, srgb = false) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const noise = (g: CanvasRenderingContext2D, n: number, a: number) => {
  for (let i = 0; i < n; i++) {
    const v = (rnd() * 255) | 0;
    g.fillStyle = `rgba(${v},${v},${v},${a})`;
    const s = 1 + rnd() * 5;
    g.fillRect(rnd() * 256, rnd() * 256, s, s);
  }
};
const blocks =
  (rows: number, cols: number, shift: number): Draw =>
  g => {
    g.fillStyle = '#2c2c2c';
    g.fillRect(0, 0, 256, 256);
    const h = 256 / rows,
      w = 256 / cols;
    for (let r = 0; r < rows; r++)
      for (let c = -1; c <= cols; c++) {
        const v = (165 + rnd() * 70) | 0;
        g.fillStyle = `rgb(${v},${v},${v - 4})`;
        g.beginPath();
        g.roundRect(c * w + (r % 2 ? shift * w : 0) + 3, r * h + 3, w - 6, h - 6, 7);
        g.fill();
      }
    noise(g, 1800, 0.09);
  };
const rough: Draw = g => {
  g.fillStyle = '#aaa';
  g.fillRect(0, 0, 256, 256);
  noise(g, 2600, 0.16);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},.09)`;
    g.beginPath();
    g.ellipse(rnd() * 256, rnd() * 256, 10 + rnd() * 30, 6 + rnd() * 20, rnd() * 3, 0, 7);
    g.fill();
  }
};
const waves: Draw = g => {
  g.fillStyle = '#777';
  g.fillRect(0, 0, 256, 256);
  g.lineWidth = 5;
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(255,255,255,${0.1 + rnd() * 0.35})`;
    const x = rnd() * 256,
      y = rnd() * 256;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x + 20, y - 18, x + 40, y + 18, x + 66, y);
    g.stroke();
  }
};
export const T = {
  wall: tex(blocks(4, 2, 0.5), true),
  floor: tex(blocks(2, 2, 0), true),
  rough: tex(rough, true),
  liquid: tex(waves, true),
};
const std = (map: THREE.Texture, o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 2, roughness: 0.88, ...o });
export const boxG = new THREE.BoxGeometry(1, 1, 1);
type Batch = THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial | THREE.MeshBasicMaterial>;
/** Jeden rodzaj części rysowany naraz we wszystkich miejscach. */
function batch(m: Batch['material'], cast = false, g: THREE.BufferGeometry = boxG): Batch {
  const i = new THREE.InstancedMesh(g, m, W * H);
  i.count = 0;
  i.frustumCulled = false;
  i.castShadow = cast;
  i.receiveShadow = true;
  i.setColorAt(0, new THREE.Color());
  scene.add(i);
  return i;
}
const rockG = (() => {
  // nieregularna bryła skały
  const g = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      q = Math.sin(x * 13 + y * 7) * Math.cos(z * 11 + y * 5) * 0.055;
    p.setXYZ(i, x * (1 + q), y + (y > 0.4 ? q * 0.5 : 0), z * (1 - q));
  }
  g.computeVertexNormals();
  return g;
})();
export const B: Record<string, Batch> = {
  wall: batch(std(T.wall), true),
  rock: batch(std(T.rough), true, rockG),
  floor: batch(std(T.floor)),
  path: batch(std(T.rough)),
  water: batch(std(T.liquid, { roughness: 0.12, metalness: 0.25, emissive: 0x0c2c60, emissiveIntensity: 0.7 })),
  lava: batch(std(T.liquid, { emissive: 0xff4a08, emissiveMap: T.liquid, emissiveIntensity: 2.4 })),
  ice: batch(std(T.rough, { roughness: 0.08, metalness: 0.15 })),
  ceil: batch(std(T.rough)),
};
// miękkie zaciemnienie przy ścianach i żarzące się szczeliny Gehennomu
const soft = tex(g => {
  const q = g.createRadialGradient(128, 128, 40, 128, 128, 128);
  q.addColorStop(0, 'rgba(0,0,0,.62)');
  q.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = q;
  g.fillRect(0, 0, 256, 256);
});
const veins = tex(g => {
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#fff';
  for (let i = 0; i < 4; i++) {
    let x = 40 + rnd() * 170,
      y = 20 + rnd() * 40;
    g.lineWidth = 2 + rnd() * 3;
    g.beginPath();
    g.moveTo(x, y);
    while (y < 230) {
      x += (rnd() - 0.5) * 60;
      y += 14 + rnd() * 24;
      g.lineTo(x, y);
    }
    g.stroke();
  }
});
const flatG = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
B.ao = batch(new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false }), false, flatG);
B.ao.receiveShadow = false;
B.ao.renderOrder = 1;
B.ember = batch(
  new THREE.MeshBasicMaterial({
    color: 0xff5a18,
    map: veins,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
  false,
  flatG,
);
B.ember.renderOrder = 2;
B.flame = batch(new THREE.MeshBasicMaterial({ color: 0xffb040 }), false, new THREE.SphereGeometry(0.5, 8, 6));
B.flame.material.color.multiplyScalar(2.6);
const leafy = (o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, ...o });
B.tuft = batch(leafy(), false, tuftG());
B.fern = batch(leafy(), false, fernG());
B.vine = batch(leafy(), false, vineG());
B.shroom = batch(leafy({ emissive: 0x1c6a90, emissiveIntensity: 0.55 }), false, shroomG());
const KIT = {
  wall: 'wall',
  crack: 'wall_cracked',
  corner: 'wall_corner',
  tee: 'wall_tsplit',
  cross: 'wall_crossing',
  torch: 'torch_mounted',
  f0: 'floor_tile_small',
  f1: 'floor_tile_small_broken_a',
  f2: 'floor_tile_small_broken_b',
  f3: 'floor_tile_small_weeds_a',
  f4: 'floor_tile_small_weeds_b',
  f5: 'floor_tile_small_decorated',
  d0: 'floor_dirt_small_a',
  d1: 'floor_dirt_small_b',
  d2: 'floor_dirt_small_c',
  d3: 'floor_dirt_small_d',
  w0: 'floor_wood_small',
  w1: 'floor_wood_small_dark',
};
A.ready.then(() => {
  // zamiana części zestawu na instancje w skali pól
  for (const [k, n] of Object.entries(KIT)) {
    const part: THREE.Mesh[] = [];
    A.kitPart(n)?.traverse(o => {
      if (isMesh(o)) part.push(o);
    });
    const m = part[0];
    if (!m) return;
    const g = m.geometry.clone();
    for (const a of Object.keys(g.attributes))
      if (a !== 'uv' && a !== 'normal' && a !== 'position') g.deleteAttribute(a); // kwantyzacja: rozpakuj przed skalowaniem
    for (const a of ['position', 'normal']) {
      const q = g.attributes[a],
        f = new Float32Array(q.count * 3);
      for (let i = 0; i < q.count; i++) {
        f[i * 3] = q.getX(i);
        f[i * 3 + 1] = q.getY(i);
        f[i * 3 + 2] = q.getZ(i);
      }
      g.setAttribute(a, new THREE.BufferAttribute(f, 3));
    }
    const z = 'fdw'.includes(k[0]) && k.length === 2 ? 0.5 : k === 'torch' ? 0.42 : 0.25;
    g.applyMatrix4(m.matrixWorld).scale(z, z, z);
    const mt = (m.material as THREE.MeshStandardMaterial).clone();
    mt.roughness = 0.85;
    mt.metalness = 0;
    B[k] = batch(mt, k.length > 2, g);
  }
  G.kitOK = true;
  G.terrDirty = true;
  for (const [k, f] of feats) {
    if (f.g) world.remove(f.g);
    feats.delete(k);
  }
  for (const [k, e] of ents)
    if (e.s[0] === 'o') {
      e.s = '?';
      dirty.add(k);
    }
  sync();
});
