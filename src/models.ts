// Proceduralne modele low-poly: potwory (wg litery klasy), przedmioty i elementy lochu.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { isMesh } from './types.js';

export const PAL = [
  0x3c4663, 0xd0403a, 0x3fa34d, 0x9a6a3c, 0x3f6fe0, 0xb04fc8, 0x35b5b5, 0xb4b8c0, 0x9aa0aa, 0xf08a2c, 0x6be36b,
  0xf5d94a, 0x6fa8ff, 0xff7fe0, 0x7ff0f0, 0xf4f4f8,
];
const G = {
  box: new RoundedBoxGeometry(1, 1, 1, 2, 0.12),
  sph: new THREE.SphereGeometry(0.5, 24, 16),
  ico: new THREE.IcosahedronGeometry(0.5, 0),
  oct: new THREE.OctahedronGeometry(0.5),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 24),
  tap: new THREE.CylinderGeometry(0.3, 0.5, 1, 20),
  cone: new THREE.ConeGeometry(0.5, 1, 10),
  pyr: new THREE.ConeGeometry(0.5, 1, 4),
  tor: new THREE.TorusGeometry(0.4, 0.1, 8, 20),
  cap: new THREE.CapsuleGeometry(0.5, 1, 8, 18),
};
export type V3 = [number, number, number];
interface MatOpts extends THREE.MeshStandardMaterialParameters {
  /** świecenie */
  glow?: number;
}
const mats = new Map<string, THREE.MeshStandardMaterial>();
export function mat(c: number, o: MatOpts = {}) {
  const k = c + JSON.stringify(o);
  let m = mats.get(k);
  if (!m) {
    const { glow, ...r } = o;
    mats.set(
      k,
      (m = new THREE.MeshStandardMaterial({
        color: c,
        roughness: 0.7,
        metalness: 0.05,
        ...(glow ? { emissive: c, emissiveIntensity: glow } : {}),
        ...(r.opacity ? { transparent: true, depthWrite: false } : {}),
        ...r,
      })),
    );
  }
  return m;
}
const M = { metalness: 0.75, roughness: 0.32 };
class B {
  // mały konstruktor brył
  g = new THREE.Group();
  a(geo: keyof typeof G, c: number, p: V3, s: V3 | number, r?: V3 | null, o?: MatOpts) {
    const m = new THREE.Mesh(G[geo], mat(c, o));
    m.position.set(...p);
    Array.isArray(s) ? m.scale.set(...s) : m.scale.setScalar(s);
    if (r) m.rotation.set(...r);
    m.castShadow = !(o && (o.opacity || o.glow));
    m.receiveShadow = true;
    this.g.add(m);
    return this;
  }
  /** Bryła i jej lustrzane odbicie. */
  pair(geo: keyof typeof G, c: number, p: V3, s: V3 | number, r?: V3 | null, o?: MatOpts) {
    this.a(geo, c, p, s, r, o);
    return this.a(geo, c, [-p[0], p[1], p[2]], s, r && [r[0], -r[1], -r[2]], o);
  }
  eyes(y: number, z: number, d = 0.07, c = 0xffffff, s = 0.05) {
    return this.pair('sph', c, [d, y, z], s, null, { glow: 0.9 });
  }
}
const dark = (c: number, f = 0.6) => new THREE.Color(c).multiplyScalar(f).getHex();
const mix = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
const SKIN = 0xe0ac86;

/** Części postaci: kolory, a przy róg, uszy, szata i miecz po prostu "ma". */
interface Look {
  skin?: number;
  sleeve?: number;
  eye?: number;
  hat?: number;
  helm?: number;
  hair?: number;
  beard?: number;
  wings?: number;
  shield?: number;
  staff?: number;
  cape?: number;
  robe?: 1;
  horn?: 1;
  ears?: 1;
  sword?: 1;
  /** szerokość */
  w?: number;
}
function humanoid(c: number, o: Look = {}) {
  const b = new B(),
    sk = o.skin ?? SKIN,
    w = o.w ?? 1;
  b.pair('box', dark(c, 0.55), [0.09 * w, 0.15, 0], [0.12 * w, 0.3, 0.14]);
  b.a('tap', c, [0, 0.46, 0], [0.42 * w, 0.4, 0.3 * w]);
  b.pair('cap', o.sleeve ?? c, [0.23 * w, 0.46, 0.02], [0.1, 0.17, 0.1], [0, 0, 0.25]);
  b.pair('sph', sk, [0.28 * w, 0.32, 0.04], 0.1);
  b.a('sph', sk, [0, 0.8, 0], 0.27).eyes(0.82, 0.12, 0.055, o.eye ?? 0x20242c, 0.04);
  if (o.robe) b.a('cone', c, [0, 0.3, 0], [0.55 * w, 0.62, 0.48 * w]);
  if (o.hat) b.a('cone', o.hat, [0, 1.02, 0], [0.3, 0.34, 0.3]);
  if (o.helm) b.a('sph', o.helm, [0, 0.85, -0.01], [0.31, 0.25, 0.31], null, M);
  if (o.hair) b.a('sph', o.hair, [0, 0.85, -0.04], [0.3, 0.26, 0.29]);
  if (o.beard) b.a('cone', o.beard, [0, 0.66, 0.1], [0.2, 0.26, 0.12], [Math.PI, 0, 0]);
  if (o.horn) b.pair('cone', 0xe8dfc8, [0.1, 0.97, 0], [0.07, 0.2, 0.07], [0, 0, -0.35]);
  if (o.ears) b.pair('cone', sk, [0.16, 0.84, 0], [0.07, 0.16, 0.06], [0, 0, -1.2]);
  if (o.wings) b.pair('pyr', o.wings, [0.36, 0.66, -0.14], [0.5, 0.62, 0.05], [0, 0.3, -0.8]);
  if (o.sword)
    b.a('box', 0xdfe6f0, [0.32, 0.52, 0.18], [0.04, 0.5, 0.02], [0.5, 0, 0], M).a(
      'box',
      0xc79a3a,
      [0.32, 0.33, 0.08],
      [0.14, 0.03, 0.05],
    );
  if (o.shield) b.a('cyl', o.shield, [-0.33, 0.44, 0.1], [0.3, 0.05, 0.3], [Math.PI / 2, 0, 0.3], M);
  if (o.staff)
    b.a('cyl', 0x7a5430, [0.33, 0.5, 0.08], [0.035, 0.95, 0.035]).a('ico', o.staff, [0.33, 1, 0.08], 0.12, null, {
      glow: 1.6,
    });
  if (o.cape) b.a('box', o.cape, [0, 0.45, -0.17], [0.38, 0.52, 0.04], [0.15, 0, 0]);
  return b;
}
function quad(c: number, o: { h?: number; eye?: number; ears?: 0; mane?: number } = {}) {
  const b = new B(),
    d = dark(c, 0.75),
    h = o.h ?? 0.3;
  b.a('cap', c, [0, h + 0.08, 0], [0.26, 0.25, 0.28], [Math.PI / 2, 0, 0]);
  for (const z of [0.19, -0.19]) b.pair('box', d, [0.1, h / 2, z], [0.08, h, 0.08]);
  b.a('sph', c, [0, h + 0.25, 0.34], [0.25, 0.24, 0.26])
    .a('box', d, [0, h + 0.2, 0.48], [0.12, 0.1, 0.14])
    .eyes(h + 0.29, 0.45, 0.07, o.eye ?? 0x15181e, 0.045);
  if (o.ears !== 0) b.pair('box', d, [0.13, h + 0.25, 0.31], [0.05, 0.16, 0.1], [0, 0, 0.2]);
  b.a('cap', c, [0, h + 0.2, -0.36], [0.06, 0.16, 0.06], [-0.8, 0, 0]);
  if (o.mane) b.a('box', o.mane, [0, h + 0.32, 0.18], [0.07, 0.24, 0.3]);
  return b;
}
function cat(c: number, n: string) {
  // gładka sylwetka kota: łuk grzbietu, uszy, długi ogon
  const b = new B(),
    d = dark(c, 0.7),
    w = 0xf4ead8,
    big = /panther|tiger|jaguar|lynx/.test(n) ? 1.35 : 1;
  b.a('sph', c, [0, 0.3, 0.1], [0.27, 0.28, 0.36])
    .a('sph', c, [0, 0.29, -0.14], [0.29, 0.3, 0.36])
    .a('sph', w, [0, 0.24, 0.16], [0.2, 0.2, 0.26]);
  for (const z of [0.18, -0.2])
    b.pair('cap', c, [0.09, 0.12, z], [0.085, 0.11, 0.085]).pair('sph', w, [0.09, 0.035, z + 0.02], [0.1, 0.07, 0.13]);
  b.a('sph', c, [0, 0.5, 0.3], [0.3, 0.27, 0.27])
    .pair('cone', c, [0.09, 0.66, 0.28], [0.11, 0.15, 0.07], [0, 0, -0.2])
    .pair('cone', 0xe8a0a0, [0.09, 0.65, 0.3], [0.06, 0.1, 0.04], [0, 0, -0.2]);
  b.a('sph', w, [0, 0.45, 0.42], [0.14, 0.1, 0.08])
    .a('sph', 0xd07070, [0, 0.48, 0.455], 0.035)
    .pair('sph', 0x9fe06a, [0.07, 0.53, 0.415], 0.06, null, { glow: 0.35 })
    .pair('sph', 0x101010, [0.07, 0.53, 0.44], [0.02, 0.045, 0.02]);
  for (let i = 0; i < 16; i++)
    b.a(
      'sph',
      i > 13 ? w : c,
      [Math.sin(i * 0.2) * 0.05, 0.32 + i * 0.022, -0.3 - Math.sin(i * 0.19) * 0.16],
      0.075 - i * 0.0012,
    );
  if (/tiger|lynx|jaguar/.test(n))
    for (let i = 0; i < 4; i++) b.a('tor', d, [0, 0.3, 0.16 - i * 0.11], [0.34, 0.35, 0.25]);
  b.g.scale.setScalar(big);
  return b;
}
function snake(c: number) {
  const b = new B();
  for (let i = 0; i < 9; i++) {
    const a = i * 0.75,
      r = 0.3 - i * 0.018;
    b.a('sph', i % 2 ? c : dark(c, 0.75), [Math.cos(a) * r, 0.1 + i * 0.035, Math.sin(a) * r], 0.2);
  }
  return b.a('sph', c, [0, 0.52, 0.14], [0.24, 0.18, 0.3]).eyes(0.56, 0.26, 0.07, 0xffe060);
}
function bug(c: number, legs: number) {
  const b = new B()
    .a('sph', c, [0, 0.24, -0.16], [0.4, 0.32, 0.46])
    .a('sph', dark(c, 0.75), [0, 0.22, 0.17], [0.27, 0.23, 0.28])
    .eyes(0.27, 0.3, 0.06, 0xff5040, 0.05);
  for (let i = 0; i < legs; i++)
    b.pair(
      'box',
      dark(c, 0.5),
      [0.27, 0.17, -0.2 + (i * 0.42) / (legs - 1)],
      [0.32, 0.03, 0.03],
      [0, (i - (legs - 1) / 2) * -0.3, -0.5],
    );
  return b;
}
/** Trzy pary zgiętych nóg: udo w górę na bok, goleń w dół. */
function crawl(b: B, c: number, y: number, out: number, zs: number[]) {
  zs.forEach((z, i) => {
    const turn = (1 - i) * 0.45;
    b.pair('box', c, [out + 0.07, y + 0.05, z], [0.2, 0.035, 0.035], [0, turn, 0.55]);
    b.pair('box', c, [out + 0.2, y / 2 + 0.03, z + (1 - i) * 0.07], [0.03, y + 0.14, 0.03], [0, turn, 0.3]);
  });
}
/** Mrówka: trzy człony, cienka talia, kolankowate czułki, bez skrzydeł. */
function ant(c: number) {
  const b = new B(),
    d = dark(c, 0.6);
  b.a('sph', c, [0, 0.27, -0.3], [0.32, 0.28, 0.4])
    .a('sph', d, [0, 0.24, -0.08], [0.09, 0.09, 0.1])
    .a('sph', c, [0, 0.24, 0.07], [0.19, 0.18, 0.26])
    .a('sph', c, [0, 0.27, 0.31], [0.25, 0.22, 0.24])
    .eyes(0.31, 0.38, 0.09, 0x15181e, 0.05)
    .pair('cone', d, [0.05, 0.2, 0.45], [0.05, 0.14, 0.05], [1.5, 0, 0.45])
    .pair('box', d, [0.08, 0.41, 0.4], [0.02, 0.16, 0.02], [0.5, 0, -0.35])
    .pair('box', d, [0.12, 0.47, 0.5], [0.02, 0.02, 0.16], [0.2, 0.25, 0]);
  crawl(b, d, 0.2, 0.08, [0.16, 0.06, -0.04]);
  return b;
}
/** Chrząszcz: wypukły, lśniący pancerz z rowkiem na środku, tarczka, żuwaczki. */
function beetle() {
  const b = new B(),
    shell = 0x24403c,
    d = 0x14181a,
    shine = { roughness: 0.25, metalness: 0.35 };
  b.a('sph', d, [0, 0.17, -0.1], [0.52, 0.2, 0.66])
    .pair('sph', shell, [0.115, 0.23, -0.12], [0.34, 0.36, 0.68], [0, 0, -0.12], shine)
    .a('sph', 0x1b2f30, [0, 0.22, 0.22], [0.42, 0.27, 0.24], null, shine)
    .a('sph', d, [0, 0.19, 0.37], [0.24, 0.17, 0.2])
    .eyes(0.23, 0.42, 0.09, 0xd8a040, 0.045)
    .pair('cone', 0x4a3420, [0.07, 0.17, 0.52], [0.06, 0.2, 0.05], [1.57, 0, 0.35])
    .pair('box', d, [0.13, 0.28, 0.47], [0.02, 0.02, 0.18], [-0.5, 0.5, 0]);
  crawl(b, d, 0.15, 0.2, [0.2, -0.06, -0.3]);
  return b;
}
function blob(c: number) {
  return new B()
    .a('sph', c, [0, 0.2, 0], [0.75, 0.42, 0.7], null, { opacity: 0.8, roughness: 0.12 })
    .a('sph', dark(c, 0.5), [0.08, 0.2, 0.04], 0.2)
    .a('sph', c, [0.2, 0.13, 0.2], 0.24, null, { opacity: 0.8, roughness: 0.12 });
}
function vortex(c: number, glow = 1) {
  const b = new B();
  for (let i = 0; i < 5; i++)
    b.a(
      'tor',
      c,
      [Math.sin(i) * 0.04, 0.15 + i * 0.17, Math.cos(i) * 0.04],
      [0.35 + i * 0.13, 0.35 + i * 0.13, 0.5],
      [Math.PI / 2, 0, 0],
      { glow, opacity: 0.75 },
    );
  b.g.userData.spin = 4;
  return b;
}
function dragon(c: number) {
  const b = quad(c, { h: 0.32, ears: 0, eye: 0xffd040 });
  b.pair('pyr', dark(c, 0.8), [0.42, 0.68, -0.05], [0.75, 0.6, 0.04], [0, 0.2, -0.9]).pair(
    'cone',
    0xe8dfc8,
    [0.08, 0.76, 0.26],
    [0.06, 0.2, 0.06],
    [-0.6, 0, 0],
  );
  b.g.scale.setScalar(1.3);
  return b;
}
const M_: Record<string, (c: number, n: string) => B> = {
  // litera klasy potwora -> model
  '@': (c, n) =>
    /elf/.test(n)
      ? humanoid(0x3a8a58, { ears: 1, hair: 0xe9d9a0, sword: 1, cape: 0x23603c })
      : /wizard|shopkeeper/.test(n)
        ? humanoid(0x5548b8, { robe: 1, hat: 0x3b3192, beard: 0xe8e8ee, staff: 0x7fd0ff })
        : /priest|cleric|monk|healer/.test(n)
          ? humanoid(0xd8d0ba, { robe: 1, hair: 0x5a4028, staff: 0xffe08a })
          : /watch|soldier|knight/.test(n)
            ? humanoid(0x57708f, { helm: 0xb9c4d2, sword: 1, shield: 0x8d3a35 })
            : humanoid(mix(c, 0x9b5a3a, 0.5), { hair: 0x6b4526, sword: 1, cape: 0x7c2f33 }),
  a: (c, n) => (/beetle/.test(n) ? beetle() : ant(c)),
  b: c => blob(c),
  c: c => quad(c, { h: 0.18, ears: 0 }).a('pyr', c, [0, 0.55, 0.3], [0.07, 0.16, 0.14]),
  d: c => quad(c, { h: 0.3 }),
  e: c => {
    const b = new B()
      .a('sph', 0xf2f0ea, [0, 0.6, 0], 0.55)
      .a('sph', c, [0, 0.6, 0.17], 0.32, null, { glow: 0.5 })
      .a('sph', 0x08080c, [0, 0.6, 0.28], 0.16);
    b.g.userData.bob = 1;
    return b;
  },
  f: (c, n) => cat(c, n),
  g: c => humanoid(c, { skin: c, wings: dark(c), horn: 1, eye: 0xffa030 }),
  h: c => {
    const b = humanoid(c, { beard: mix(c, 0xffffff, 0.4), helm: 0x9aa4b0, w: 1.15, sword: 1 });
    b.g.scale.set(0.85, 0.72, 0.85);
    return b;
  },
  i: c => {
    const b = humanoid(c, { skin: c, horn: 1, wings: dark(c), eye: 0xffe060 });
    b.g.scale.setScalar(0.62);
    return b;
  },
  j: c => blob(c),
  k: c => {
    const b = humanoid(0x7a5a3a, { skin: c, ears: 1, eye: 0xffd040, sword: 1 });
    b.g.scale.setScalar(0.7);
    return b;
  },
  l: () => {
    const b = humanoid(0x2f9a4a, { hat: 0x1f7a38, beard: 0xe07a30 });
    b.g.scale.setScalar(0.62);
    return b;
  },
  m: () =>
    new B()
      .a('box', 0x7a5230, [0, 0.22, 0], [0.62, 0.4, 0.44])
      .a('box', 0x8d6238, [0, 0.52, -0.1], [0.62, 0.14, 0.44], [-0.5, 0, 0])
      .a('box', 0xf4f0e0, [0, 0.43, 0.18], [0.5, 0.07, 0.04])
      .eyes(0.5, 0.16, 0.14, 0xff4030, 0.08),
  n: c => humanoid(c, { hair: 0x3a7a4a, robe: 1 }),
  o: c => humanoid(0x5b4630, { skin: mix(c, 0x5f8f4a, 0.5), eye: 0xff5030, sword: 1, w: 1.12 }),
  p: c => new B().a('cone', c, [0, 0.45, 0], [0.5, 0.9, 0.5]).eyes(0.3, 0.2),
  q: c => quad(c, { h: 0.36, ears: 0 }).pair('cone', 0xe8dfc8, [0.1, 0.75, 0.4], [0.07, 0.26, 0.07], [0.5, 0, 0]),
  r: c => {
    const b = quad(c, { h: 0.16 });
    b.g.scale.setScalar(0.75);
    return b;
  },
  s: c => bug(c, 4),
  t: c => blob(c),
  u: c => quad(c, { h: 0.44, mane: dark(c, 0.4) }),
  v: c => vortex(c),
  w: c => snake(c),
  x: c => bug(c, 5),
  y: c => {
    const b = new B()
      .a('sph', c, [0, 0.55, 0], 0.36, null, { glow: 3 })
      .a('sph', c, [0, 0.55, 0], 0.6, null, { opacity: 0.25, glow: 1 });
    b.g.userData.bob = 1;
    return b;
  },
  z: c => quad(c, { h: 0.36 }),
  A: () =>
    humanoid(0xf4f0e2, { hair: 0xf0d060, wings: 0xffffff, robe: 1, sword: 1 }).a(
      'tor',
      0xffe070,
      [0, 1.06, 0],
      [0.35, 0.35, 0.35],
      [Math.PI / 2, 0, 0],
      { glow: 2 },
    ),
  B: c => {
    const b = new B()
      .a('sph', c, [0, 0.6, 0], [0.24, 0.26, 0.34])
      .pair('pyr', dark(c, 0.8), [0.3, 0.64, 0], [0.5, 0.34, 0.03], [0, 0.1, -1.1])
      .eyes(0.65, 0.16, 0.06, 0xff5040, 0.05);
    b.g.userData.bob = 1;
    return b;
  },
  C: c =>
    quad(c, { h: 0.42, ears: 0 })
      .a('tap', SKIN, [0, 0.85, 0.24], [0.32, 0.4, 0.24])
      .a('sph', SKIN, [0, 1.14, 0.24], 0.24),
  D: c => dragon(c),
  E: (c, n) => {
    if (!/earth/.test(n)) return vortex(c, 1.4).a('sph', c, [0, 0.8, 0], 0.34, null, { glow: 1 }).eyes(0.84, 0.16);
    // sterta głazów z rękami
    const k = 0x8a7460,
      d = 0x64503f;
    return new B()
      .pair('ico', d, [0.19, 0.17, 0], [0.32, 0.36, 0.34], [0.4, 0.7, 0.2])
      .a('ico', k, [0, 0.62, 0], [0.82, 0.76, 0.62], [0.3, 0.5, 0.1])
      .pair('ico', d, [0.46, 0.8, 0], [0.36, 0.34, 0.36], [0.2, 0.9, 0.4])
      .pair('ico', k, [0.56, 0.46, 0.1], [0.28, 0.36, 0.3], [0.7, 0.2, 0.5])
      .a('ico', d, [0, 1.08, 0.08], [0.38, 0.32, 0.36], [0.2, 0.3, 0.6])
      .eyes(1.1, 0.25, 0.08, 0xffb040, 0.055);
  },
  F: c =>
    new B()
      .a('cyl', 0xe6dcc2, [0, 0.2, 0], [0.2, 0.4, 0.2])
      .a('sph', c, [0, 0.46, 0], [0.62, 0.36, 0.62])
      .a('sph', c, [0.24, 0.18, 0.16], [0.24, 0.18, 0.24])
      .a('sph', 0xffffff, [0.12, 0.6, 0.1], 0.08),
  G: c => {
    const b = humanoid(c, { hat: c, beard: 0xf0f0f0 });
    b.g.scale.setScalar(0.62);
    return b;
  },
  H: c => {
    const b = humanoid(c, { hair: 0x503020, beard: 0x503020, w: 1.2 });
    b.g.scale.setScalar(1.5);
    return b;
  },
  J: c => dragon(c),
  K: () => humanoid(0x3a56a8, { hat: 0x26397a, staff: 0x6fa8ff }),
  L: () => humanoid(0x4a2f70, { skin: 0xd8d8c0, robe: 1, eye: 0xff3030, staff: 0xc060ff }),
  M: () => humanoid(0xd8ccaa, { skin: 0xd8ccaa, eye: 0xffa030 }),
  N: c => snake(c),
  O: c => {
    const b = humanoid(0x6a4a30, { skin: mix(c, SKIN, 0.5), w: 1.25, sword: 1 });
    b.g.scale.setScalar(1.25);
    return b;
  },
  P: c => blob(c),
  Q: c => humanoid(c, { skin: c, eye: 0xffffff }),
  R: c => quad(c, { h: 0.24, ears: 0, eye: 0xff7030 }).pair('box', c, [0.03, 0.62, 0.4], [0.02, 0.22, 0.02]),
  S: c => snake(c),
  T: c => {
    const b = humanoid(dark(c, 0.7), { skin: c, w: 1.3, eye: 0xffe040, ears: 1 });
    b.g.scale.setScalar(1.3);
    return b;
  },
  U: c => bug(c, 3).eyes(0.4, 0.2, 0.1, 0xffe040, 0.1),
  V: () => humanoid(0x1d1a26, { skin: 0xe4dede, hair: 0x101014, cape: 0x9a1a24, eye: 0xff2020, robe: 1 }),
  W: () => {
    const b = humanoid(0x23233a, { skin: 0x101018, robe: 1, eye: 0xff4040, hat: 0x23233a, sword: 1 });
    b.g.userData.bob = 1;
    return b;
  },
  X: c => humanoid(c, { skin: c, eye: 0xffffff, w: 0.9 }),
  Y: c => {
    const b = humanoid(c, { skin: mix(c, 0x604030, 0.3), w: 1.3 });
    b.g.scale.setScalar(1.12);
    return b;
  },
  Z: c => humanoid(0x5a5240, { skin: mix(c, 0x7fa070, 0.5), eye: 0xe0ff60 }),
  "'": c => {
    const b = humanoid(c, { skin: c, w: 1.35, eye: 0x60e0ff });
    b.g.scale.setScalar(1.2);
    return b;
  },
  '&': c => {
    const b = humanoid(c, { skin: c, horn: 1, wings: dark(c, 0.5), eye: 0xffe040, w: 1.15 });
    b.g.scale.setScalar(1.22);
    return b;
  },
  ';': c => {
    const b = new B()
      .a('sph', c, [0, 0.22, 0], [0.32, 0.34, 0.66])
      .a('pyr', dark(c), [0, 0.24, -0.42], [0.06, 0.34, 0.34], [Math.PI / 2, 0, 0])
      .a('pyr', dark(c), [0, 0.44, 0], [0.05, 0.2, 0.2])
      .eyes(0.28, 0.24, 0.1);
    return b;
  },
  ':': c => {
    const b = quad(c, { h: 0.12, ears: 0, eye: 0xffe040 });
    b.g.scale.set(1, 0.85, 1);
    return b;
  },
  ' ': c => {
    const b = new B()
      .a('sph', c, [0, 0.6, 0], [0.5, 0.6, 0.4], null, { opacity: 0.5, glow: 0.5 })
      .a('cone', c, [0, 0.28, 0], [0.5, 0.5, 0.4], [Math.PI, 0, 0], { opacity: 0.5, glow: 0.5 })
      .eyes(0.66, 0.2, 0.09, 0x101018, 0.09);
    b.g.userData.bob = 1;
    return b;
  },
  '~': c => snake(c),
  ']': (c, n) => M_.m(c, n),
};
export function hero(role: string) {
  const r = role.toLowerCase();
  const T: Record<string, [number, Look]> = {
    valkyrie: [0x5f7fa8, { helm: 0xd9b24a, hair: 0xf0d070, sword: 1, shield: 0x8b3a34, cape: 0x9c2b30 }],
    wizard: [0x3f4fc0, { robe: 1, hat: 0x2f3a96, beard: 0xe6e6ee, staff: 0x7fd8ff }],
    samurai: [0xa83232, { helm: 0x2a2a34, sword: 1 }],
    knight: [0x9aa8b8, { helm: 0xcfd8e4, sword: 1, shield: 0x3f5fae, cape: 0x3f5fae }],
    barbarian: [0x7a4a2c, { hair: 0x8a3a1c, sword: 1, w: 1.15, sleeve: SKIN }],
    archeologist: [0x9a7a4c, { hat: 0x6a4a2a, hair: 0x5a3a20 }],
    caveman: [0x8a6a44, { hair: 0x4a3020, beard: 0x4a3020, sleeve: SKIN }],
    cavewoman: [0x8a6a44, { hair: 0x4a3020, sleeve: SKIN }],
    healer: [0xe8ece8, { robe: 1, hair: 0x6a4a30, staff: 0x70ffa0 }],
    monk: [0xd8782c, { robe: 1 }],
    priest: [0xf0e8d0, { robe: 1, hair: 0x9a7a50, staff: 0xffe08a }],
    priestess: [0xf0e8d0, { robe: 1, hair: 0x9a7a50, staff: 0xffe08a }],
    rogue: [0x3a3a48, { hair: 0x2a2020, sword: 1, cape: 0x28283a }],
    ranger: [0x3a7a42, { hat: 0x2a5a30, cape: 0x2a5a30, sword: 1 }],
    tourist: [0xff8a3c, { hair: 0xc09040, sleeve: 0x40c0d0 }],
  };
  return T[r] ? humanoid(...T[r]).g : null;
}
export function monster(ch: number, colorIdx: number, name = '') {
  const f = M_[String.fromCharCode(ch)] || M_['@'];
  let c = PAL[colorIdx & 15];
  if (ch === 102 && /kitten|housecat|large cat/.test(name)) c = 0xe0a060;
  const b = f(c, name);
  if (/cube/.test(name)) {
    const q = new B()
      .a('box', 0x7fe8e0, [0, 0.45, 0], 0.88, null, { opacity: 0.5, roughness: 0.08 })
      .a('sph', 0xe8e0c8, [0.15, 0.3, 0.1], 0.16)
      .a('box', 0xc8a050, [-0.15, 0.5, -0.1], [0.12, 0.12, 0.3], [0.4, 0.5, 0]);
    return q.g;
  }
  if (/^(baby|little|small)/.test(name) || /kitten|pony|newt/.test(name)) b.g.scale.multiplyScalar(0.78);
  if (/unicorn/.test(name)) b.a('cone', 0xfff2c0, [0, 1, 0.42], [0.06, 0.34, 0.06], [0.5, 0, 0], { glow: 0.8 });
  if (/large|giant|king|queen|ruler|tyrant|lord|lady|leader|noble|captain/.test(name)) b.g.scale.multiplyScalar(1.12);
  return b.g;
}
export function statue(ch: number, name: string) {
  const g = monster(ch, 7, name),
    m = mat(0x8d9299, { roughness: 0.95 });
  g.traverse(o => {
    if (isMesh(o)) {
      o.material = m;
      o.castShadow = true;
    }
  });
  g.userData = {};
  return g;
}
export function corpse(ch: number, colorIdx: number, name: string) {
  const g = new THREE.Group(),
    m = monster(ch, colorIdx, name);
  m.userData = {};
  m.rotation.z = Math.PI / 2;
  m.position.set(0.3, 0.14, 0);
  m.scale.multiplyScalar(0.72);
  g.add(m);
  return g;
}
// klasy przedmiotów wg objclass.h
export function item(cls: number, colorIdx: number, name = '') {
  const c = PAL[colorIdx & 15],
    b = new B();
  switch (cls) {
    case 2: // broń
      if (/arrow|dart|shuriken|bolt|ya$/.test(name))
        for (const i of [-1, 0, 1])
          b.a('cyl', 0xa8804c, [i * 0.09, 0.06, 0], [0.025, 0.55, 0.025], [Math.PI / 2, 0, i * 0.15]).a(
            'cone',
            0xd8e0ea,
            [i * 0.1, 0.06, 0.3],
            [0.07, 0.12, 0.07],
            [Math.PI / 2, 0, 0],
            M,
          );
      else if (/bow/.test(name)) b.a('tor', 0x9a6a3c, [0, 0.08, 0], [0.7, 0.9, 0.4], [Math.PI / 2, 0, 0]);
      else if (/axe|mattock|hammer|mace|pick/.test(name))
        b.a('cyl', 0x8a5c34, [0, 0.08, 0], [0.05, 0.7, 0.05], [Math.PI / 2, 0, 0.5]).a(
          'box',
          0xcdd6e2,
          [-0.13, 0.1, 0.25],
          [0.28, 0.08, 0.16],
          [0, 0.5, 0],
          M,
        );
      else if (/spear|lance|pole|halberd|trident|staff|club|partisan|glaive/.test(name))
        b.a('cyl', 0x8a5c34, [0, 0.07, 0], [0.045, 0.85, 0.045], [Math.PI / 2, 0, 0.5]).a(
          'cone',
          0xdce4ee,
          [-0.24, 0.07, 0.43],
          [0.1, 0.22, 0.04],
          [Math.PI / 2, 0, 0.5],
          M,
        );
      else
        b.a('box', 0xdfe7f2, [0, 0.07, 0.1], [0.08, 0.03, 0.55], [0, 0.5, 0], M)
          .a('box', 0xd0a040, [-0.1, 0.07, -0.15], [0.24, 0.05, 0.05], [0, 0.5, 0], M)
          .a('cyl', 0x6a4428, [-0.15, 0.07, -0.25], [0.05, 0.18, 0.05], [Math.PI / 2, 0, -0.5]);
      break;
    case 3: // zbroja
      if (/shield/.test(name))
        b.a('cyl', c, [0, 0.1, 0], [0.6, 0.07, 0.6], [0.15, 0, 0], M).a(
          'sph',
          0xe0c060,
          [0, 0.15, 0],
          [0.18, 0.1, 0.18],
          null,
          M,
        );
      else if (/helm|hat|cap|pot/.test(name))
        b.a('sph', c, [0, 0.14, 0], [0.42, 0.36, 0.42], null, M).a('cyl', c, [0, 0.06, 0], [0.5, 0.04, 0.5], null, M);
      else if (/boot|shoe/.test(name))
        b.pair('box', c, [0.12, 0.08, 0.04], [0.14, 0.14, 0.32]).pair('box', c, [0.12, 0.2, -0.07], [0.13, 0.22, 0.12]);
      else if (/glove|gaunt/.test(name)) b.pair('sph', c, [0.13, 0.09, 0], [0.17, 0.15, 0.28]);
      else if (/cloak|robe/.test(name)) b.a('cone', c, [0, 0.24, 0], [0.6, 0.5, 0.4]);
      else b.a('tap', c, [0, 0.24, 0], [0.5, 0.46, 0.32], null, M).pair('sph', c, [0.24, 0.38, 0], 0.2, null, M);
      break;
    case 4:
      b.a('tor', c, [0, 0.16, 0], 0.42, [0.5, 0, 0], M).a('oct', 0x7fe0ff, [0, 0.33, -0.08], 0.13, null, { glow: 1.4 });
      break;
    case 5:
      b.a('tor', 0xf0c850, [0, 0.12, 0], [0.6, 0.6, 0.35], [Math.PI / 2 - 0.2, 0, 0], M).a(
        'oct',
        c,
        [0, 0.16, 0.26],
        0.2,
        null,
        { glow: 1.2 },
      );
      break;
    case 6: // narzędzia
      if (/chest|box|safe/.test(name))
        b.a('box', 0x7d5330, [0, 0.17, 0], [0.6, 0.3, 0.4])
          .a('cyl', 0x91643a, [0, 0.32, 0], [0.4, 0.6, 0.3], [0, 0, Math.PI / 2])
          .a('box', 0xe0b84a, [0, 0.27, 0.21], [0.1, 0.13, 0.03], null, M);
      else if (/bag|sack/.test(name))
        b.a('sph', c, [0, 0.18, 0], [0.42, 0.38, 0.4]).a('cone', c, [0, 0.4, 0], [0.18, 0.16, 0.18], [Math.PI, 0, 0]);
      else if (/candle|lamp|lantern/.test(name))
        b.a('cyl', 0xd9b24a, [0, 0.12, 0], [0.22, 0.22, 0.22], null, M).a('sph', 0xffc860, [0, 0.32, 0], 0.16, null, {
          glow: 2.5,
        });
      else if (/pick|key|hook/.test(name))
        b.a('cyl', 0x8a5c34, [0, 0.08, 0], [0.05, 0.65, 0.05], [Math.PI / 2, 0, 0.4]).a(
          'box',
          0xcdd6e2,
          [-0.12, 0.1, 0.25],
          [0.4, 0.06, 0.06],
          [0, 0.4, 0],
          M,
        );
      else b.a('box', c, [0, 0.12, 0], [0.32, 0.22, 0.24]).a('cyl', 0xc8a050, [0, 0.27, 0], [0.12, 0.1, 0.12], null, M);
      break;
    case 7:
      /ration|tin|bar/.test(name)
        ? b.a('box', c, [0, 0.1, 0], [0.4, 0.18, 0.26]).a('box', 0xe8dcc0, [0, 0.1, 0], [0.1, 0.19, 0.27])
        : b.a('sph', c, [0, 0.16, 0], 0.32).a('cyl', 0x5a8a3a, [0, 0.34, 0], [0.03, 0.1, 0.03]);
      break;
    case 8:
      b.a('sph', c, [0, 0.17, 0], 0.32, null, { glow: 0.45, roughness: 0.1 })
        .a('cyl', 0xcfe4f0, [0, 0.36, 0], [0.1, 0.14, 0.1], null, { opacity: 0.7 })
        .a('cyl', 0x9a6a3c, [0, 0.45, 0], [0.11, 0.06, 0.11]);
      break;
    case 9:
      b.a('cyl', 0xf0e2b8, [0, 0.1, 0], [0.15, 0.5, 0.15], [0, 0.4, Math.PI / 2])
        .pair('cyl', 0xa87838, [0.25, 0.1, 0], [0.18, 0.05, 0.18], [0, 0, Math.PI / 2])
        .a('cyl', 0xc03a3a, [0, 0.1, 0], [0.165, 0.07, 0.165], [0, 0, Math.PI / 2]);
      break;
    case 10:
      b.a('box', c, [0, 0.1, 0], [0.4, 0.14, 0.5], [0, 0.4, 0])
        .a('box', 0xf4ecd6, [0.02, 0.1, 0.01], [0.39, 0.1, 0.47], [0, 0.4, 0])
        .a('oct', 0xffd860, [0, 0.18, 0], [0.14, 0.04, 0.14], null, { glow: 1 });
      break;
    case 11:
      b.a('cyl', c, [0, 0.1, 0], [0.05, 0.6, 0.05], [Math.PI / 2, 0, 0.6]).a(
        'oct',
        mix(c, 0xffffff, 0.5),
        [-0.17, 0.1, 0.26],
        0.14,
        null,
        { glow: 2 },
      );
      break;
    case 12:
      for (let i = 0; i < 9; i++)
        b.a(
          'cyl',
          0xffcf4a,
          [Math.sin(i * 2.4) * 0.04 * i ** 0.8, 0.03 + (i % 4) * 0.035, Math.cos(i * 2.4) * 0.04 * i ** 0.8],
          [0.17, 0.035, 0.17],
          [0.2 * Math.sin(i), 0, 0.2],
          { ...M, glow: 0.22 },
        );
      break;
    case 13:
      b.a('oct', c, [0, 0.16, 0], [0.26, 0.3, 0.26], [0, 0.4, 0.2], { glow: 0.7, roughness: 0.08 });
      break;
    case 14:
      /boulder/.test(name)
        ? b.a('ico', 0x84807a, [0, 0.42, 0], 0.95, [0.3, 0.5, 0.2], { roughness: 1 })
        : b.a('ico', 0x84807a, [0, 0.4, 0], [0.6, 0.8, 0.6]);
      break;
    case 15:
      b.a('sph', 0x50545e, [0, 0.2, 0], 0.4, null, M);
      break;
    case 16:
      for (let i = 0; i < 4; i++)
        b.a('tor', 0x7a808c, [-0.2 + i * 0.13, 0.08, 0], 0.26, [i % 2 ? Math.PI / 2 : 0.4, 0.5, 0], M);
      break;
    default:
      b.a('ico', c, [0, 0.15, 0], 0.28);
  }
  return b.g;
}
/** Ostrzeżenia od najsłabszego (0) do najgroźniejszego (5). */
export const WARN = [0xf0f0f0, 0x60e070, 0xf0e040, 0xff9020, 0xff3020, 0xe040ff];
export function unknown(kind: string, idx: number) {
  const b = new B(),
    c = kind === 'i' ? 0x9fc4ff : WARN[idx % 6];
  b.a('sph', c, [0, 0.5, 0], 0.5, null, { opacity: 0.3, glow: 0.7 }).a('oct', c, [0, 0.5, 0], 0.24, null, {
    glow: 1.6,
  });
  b.g.userData.bob = 1;
  b.g.userData.spin = 1.5;
  return b.g;
}
// elementy terenu wg enum cmap_symbols (defsym.h)
export function feature(id: number, theme: string) {
  const b = new B(),
    wood = 0x7d5230,
    st = theme === 'hell' ? 0x6a3a34 : 0x8a8f9a;
  switch (id) {
    case 12:
      break;
    case 13:
    case 14:
    case 15:
    case 16: {
      const horiz = id === 14 || id === 16,
        open = id < 15,
        inner = new B();
      inner.pair('box', st, [0.45, 0.5, 0], [0.1, 1, 0.3]).a('box', st, [0, 0.96, 0], [1, 0.1, 0.3]);
      const p: V3 = open ? [-0.36, 0.45, 0.34] : [0, 0.45, 0],
        r: V3 | null = open ? [0, 1.45, 0] : null;
      inner.a('box', wood, p, [0.8, 0.9, 0.08], r);
      if (!open)
        inner
          .a('box', 0x4a4e58, [0, 0.7, 0], [0.8, 0.06, 0.1], null, M)
          .a('box', 0x4a4e58, [0, 0.25, 0], [0.8, 0.06, 0.1], null, M)
          .a('sph', 0xe0b84a, [0.28, 0.46, 0.06], 0.09, null, M);
      if (!horiz) inner.g.rotation.y = Math.PI / 2;
      return inner.g;
    }
    case 17:
      for (let i = -2; i <= 2; i++)
        b.a('cyl', 0x767d8a, [i * 0.2, 0.5, 0], [0.06, 1, 0.06], null, M).a(
          'cyl',
          0x767d8a,
          [0, 0.5, i * 0.2],
          [0.06, 1, 0.06],
          null,
          M,
        );
      break;
    case 18:
      b.a('cyl', 0x6a4628, [0, 0.3, 0], [0.18, 0.6, 0.18])
        .a('ico', 0x2f7a3a, [0, 0.85, 0], 0.8)
        .a('ico', 0x3d9148, [0.16, 1.15, 0.08], 0.5);
      break;
    case 21:
    case 24:
      b.a('box', 0x7fb0ff, [0, 0.02, 0], [0.5, 0.015, 0.05], [0, 0.3, 0], { glow: 1 }).a(
        'box',
        0x7fb0ff,
        [0.05, 0.02, 0.14],
        [0.4, 0.015, 0.05],
        [0, 0.3, 0],
        { glow: 1 },
      );
      break;
    case 25:
    case 29:
      for (let i = 0; i < 5; i++)
        b.a(
          'box',
          id === 29 ? 0xcfb060 : 0xa9b0bc,
          [0, 0.09 + i * 0.09, 0.36 - i * 0.18],
          [0.8, 0.18 + i * 0.18, 0.18],
        );
      b.a('cone', 0x7fe0ff, [0, 1.25, 0], [0.16, 0.24, 0.16], null, { glow: 1.6 });
      break;
    case 26:
    case 30:
      for (let i = 0; i < 5; i++)
        b.a('box', id === 30 ? 0xcfb060 : 0x8b92a0, [0, 0.1 - i * 0.05, 0.36 - i * 0.18], [0.8, 0.06, 0.17]);
      b.pair('box', 0x6b7280, [0.45, 0.1, 0], [0.08, 0.2, 0.95]).a(
        'cone',
        0xffa050,
        [0, 0.75, 0],
        [0.16, 0.24, 0.16],
        [Math.PI, 0, 0],
        { glow: 1.6 },
      );
      break;
    case 27:
    case 31:
    case 28:
    case 32:
      b.pair('box', wood, [0.17, 0.55, 0], [0.06, 1.1, 0.06], [-0.15, 0, 0]);
      for (let i = 0; i < 5; i++) b.a('box', wood, [0, 0.15 + i * 0.2, 0.06 - i * 0.03], [0.34, 0.05, 0.05]);
      break;
    case 33:
      b.a('box', 0xd6d8e0, [0, 0.22, 0], [0.72, 0.44, 0.5])
        .a('box', 0xf2f2f6, [0, 0.47, 0], [0.86, 0.08, 0.62])
        .pair('cyl', 0xf4ecd0, [0.32, 0.58, 0], [0.07, 0.16, 0.07])
        .pair('sph', 0xffc060, [0.32, 0.7, 0], 0.08, null, { glow: 3 });
      break;
    case 34:
      b.a('box', 0x9a9fa8, [0, 0.32, -0.2], [0.5, 0.62, 0.12])
        .a('sph', 0x9a9fa8, [0, 0.62, -0.2], [0.5, 0.3, 0.12])
        .a('box', 0x5a4632, [0, 0.06, 0.15], [0.55, 0.12, 0.65]);
      break;
    case 35:
      b.a('box', 0xe0b040, [0, 0.25, 0.05], [0.56, 0.14, 0.5], null, M)
        .a('box', 0xe0b040, [0, 0.62, -0.22], [0.56, 0.95, 0.1], null, M)
        .a('box', 0xa02838, [0, 0.34, 0.06], [0.46, 0.06, 0.42])
        .a('oct', 0xff5070, [0, 1.12, -0.2], 0.16, null, { glow: 1.5 });
      break;
    case 36:
      b.a('cyl', 0xdfe4ea, [0, 0.2, 0], [0.2, 0.4, 0.2])
        .a('cyl', 0xf0f4f8, [0, 0.46, 0], [0.6, 0.16, 0.5])
        .a('cyl', 0x7fc0e0, [0, 0.545, 0], [0.46, 0.01, 0.38]);
      break;
    case 37:
      b.a('cyl', 0x9aa2ae, [0, 0.14, 0], [0.86, 0.28, 0.86])
        .a('cyl', 0x58b8ff, [0, 0.285, 0], [0.72, 0.02, 0.72], null, { glow: 0.7 })
        .a('cyl', 0x9aa2ae, [0, 0.4, 0], [0.14, 0.5, 0.14])
        .a('sph', 0x9ad8ff, [0, 0.7, 0], [0.24, 0.3, 0.24], null, { glow: 1, opacity: 0.7 });
      break;
    case 42:
    case 43:
      b.a('box', wood, [0, 0.06, 0], [0.98, 0.1, 0.98]).pair('box', dark(wood), [0.3, 0.12, 0], [0.08, 0.03, 0.98]);
      break;
    case 44:
    case 45:
      b.a('box', wood, [0, 0.6, 0], id === 45 ? [0.98, 1.2, 0.14] : [0.14, 1.2, 0.98]);
      break;
    case 47:
      b.a('sph', 0xc8d0dc, [0, 0.4, 0], 0.9, null, { opacity: 0.35 });
      break;
    case 66:
      for (let i = 0; i < 4; i++)
        b.a('box', 0xe8ecf2, [0, 0.3, 0], [0.95, 0.012, 0.012], [0, 0, (i * Math.PI) / 4], { opacity: 0.7 });
      b.a('tor', 0xe8ecf2, [0, 0.3, 0], [0.7, 0.7, 0.1], null, { opacity: 0.6 }).a(
        'tor',
        0xe8ecf2,
        [0, 0.3, 0],
        [0.4, 0.4, 0.1],
        null,
        { opacity: 0.6 },
      );
      break;
    case 59:
    case 60:
    case 61:
    case 62:
      b.a('cyl', 0x05060a, [0, 0.012, 0], [0.76, 0.02, 0.76]).a(
        'tor',
        0x5a5048,
        [0, 0.02, 0],
        [0.95, 0.95, 0.4],
        [Math.PI / 2, 0, 0],
      );
      if (id === 60)
        for (let i = 0; i < 5; i++)
          b.a('cone', 0xc0c8d4, [Math.sin(i * 1.26) * 0.2, 0.1, Math.cos(i * 1.26) * 0.2], [0.07, 0.2, 0.07], null, M);
      break;
    case 63:
    case 64:
    case 65:
    case 68:
    case 69:
    case 70:
    case 71: {
      const c = [0xc060ff, 0x5fd0ff, 0xff70e0, 0x60a0ff][id % 4];
      b.a('tor', c, [0, 0.04, 0], [0.9, 0.9, 0.3], [Math.PI / 2, 0, 0], { glow: 1.6 }).a(
        'tor',
        c,
        [0, 0.07, 0],
        [0.5, 0.5, 0.3],
        [Math.PI / 2, 0, 0],
        { glow: 1.6 },
      );
      b.g.userData.spin = 0.6;
      break;
    }
    default:
      if (id >= 49 && id <= 73)
        b.a('cyl', 0x5c6068, [0, 0.03, 0], [0.7, 0.05, 0.7], null, M).a(
          'pyr',
          id === 58 ? 0xff7030 : 0xe04038,
          [0, 0.14, 0],
          0.24,
          null,
          { glow: 0.6 },
        );
  }
  return b.g.children.length ? b.g : null;
}
