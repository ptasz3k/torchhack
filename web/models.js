// Proceduralne modele low-poly: potwory (wg litery klasy), przedmioty i elementy lochu.
import * as THREE from 'three';
import { RoundedBoxGeometry } from './vendor/addons/utils/RoundedBoxGeometry.js';

export const PAL = [0x3c4663, 0xd0403a, 0x3fa34d, 0x9a6a3c, 0x3f6fe0, 0xb04fc8, 0x35b5b5, 0xb4b8c0,
  0x9aa0aa, 0xf08a2c, 0x6be36b, 0xf5d94a, 0x6fa8ff, 0xff7fe0, 0x7ff0f0, 0xf4f4f8];
const G = {
  box: new RoundedBoxGeometry(1, 1, 1, 2, .12),
  sph: new THREE.SphereGeometry(.5, 24, 16),
  ico: new THREE.IcosahedronGeometry(.5, 0),
  oct: new THREE.OctahedronGeometry(.5),
  cyl: new THREE.CylinderGeometry(.5, .5, 1, 24),
  tap: new THREE.CylinderGeometry(.3, .5, 1, 20),
  cone: new THREE.ConeGeometry(.5, 1, 10),
  pyr: new THREE.ConeGeometry(.5, 1, 4),
  tor: new THREE.TorusGeometry(.4, .1, 8, 20),
  cap: new THREE.CapsuleGeometry(.5, 1, 8, 18),
};
const mats = new Map();
export function mat(c, o = {}) {
  const k = c + JSON.stringify(o);
  if (!mats.has(k)) {
    const { glow, ...r } = o;
    mats.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: .7, metalness: .05,
      ...(glow ? { emissive: c, emissiveIntensity: glow } : {}), ...(r.opacity ? { transparent: true, depthWrite: false } : {}), ...r }));
  }
  return mats.get(k);
}
const M = { metalness: .75, roughness: .32 };
class B { // mały konstruktor brył
  constructor() { this.g = new THREE.Group(); }
  a(geo, c, p, s, r, o) {
    const m = new THREE.Mesh(G[geo], mat(c, o));
    m.position.set(...p); Array.isArray(s) ? m.scale.set(...s) : m.scale.setScalar(s);
    if (r) m.rotation.set(...r);
    m.castShadow = !(o && (o.opacity || o.glow)); m.receiveShadow = true;
    this.g.add(m); return this;
  }
  pair(geo, c, p, s, r, o) { this.a(geo, c, p, s, r, o); return this.a(geo, c, [-p[0], p[1], p[2]], s, r && [r[0], -r[1], -r[2]], o); }
  eyes(y, z, d = .07, c = 0xffffff, s = .05) { return this.pair('sph', c, [d, y, z], s, null, { glow: .9 }); }
}
const dark = (c, f = .6) => new THREE.Color(c).multiplyScalar(f).getHex();
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
const SKIN = 0xe0ac86;

function humanoid(c, o = {}) {
  const b = new B(), sk = o.skin ?? SKIN, w = o.w ?? 1;
  b.pair('box', dark(c, .55), [.09 * w, .15, 0], [.12 * w, .3, .14]);
  b.a('tap', c, [0, .46, 0], [.42 * w, .4, .3 * w]);
  b.pair('cap', o.sleeve ?? c, [.23 * w, .46, .02], [.1, .17, .1], [0, 0, .25]);
  b.pair('sph', sk, [.28 * w, .32, .04], .1);
  b.a('sph', sk, [0, .8, 0], .27).eyes(.82, .12, .055, o.eye ?? 0x20242c, .04);
  if (o.robe) b.a('cone', c, [0, .3, 0], [.55 * w, .62, .48 * w]);
  if (o.hat) b.a('cone', o.hat, [0, 1.02, 0], [.3, .34, .3]);
  if (o.helm) b.a('sph', o.helm, [0, .85, -.01], [.31, .25, .31], null, M);
  if (o.hair) b.a('sph', o.hair, [0, .85, -.04], [.3, .26, .29]);
  if (o.beard) b.a('cone', o.beard, [0, .66, .1], [.2, .26, .12], [Math.PI, 0, 0]);
  if (o.horn) b.pair('cone', 0xe8dfc8, [.1, .97, 0], [.07, .2, .07], [0, 0, -.35]);
  if (o.ears) b.pair('cone', sk, [.16, .84, 0], [.07, .16, .06], [0, 0, -1.2]);
  if (o.wings) b.pair('pyr', o.wings, [.36, .66, -.14], [.5, .62, .05], [0, .3, -.8]);
  if (o.sword) b.a('box', 0xdfe6f0, [.32, .52, .18], [.04, .5, .02], [.5, 0, 0], M).a('box', 0xc79a3a, [.32, .33, .08], [.14, .03, .05]);
  if (o.shield) b.a('cyl', o.shield, [-.33, .44, .1], [.3, .05, .3], [Math.PI / 2, 0, .3], M);
  if (o.staff) b.a('cyl', 0x7a5430, [.33, .5, .08], [.035, .95, .035]).a('ico', o.staff, [.33, 1, .08], .12, null, { glow: 1.6 });
  if (o.cape) b.a('box', o.cape, [0, .45, -.17], [.38, .52, .04], [.15, 0, 0]);
  return b;
}
function quad(c, o = {}) {
  const b = new B(), d = dark(c, .75), h = o.h ?? .3;
  b.a('cap', c, [0, h + .08, 0], [.26, .25, .28], [Math.PI / 2, 0, 0]);
  for (const z of [.19, -.19]) b.pair('box', d, [.1, h / 2, z], [.08, h, .08]);
  b.a('sph', c, [0, h + .25, .34], [.25, .24, .26]).a('box', d, [0, h + .2, .48], [.12, .1, .14]).eyes(h + .29, .45, .07, o.eye ?? 0x15181e, .045);
  if (o.ears === 'cat') b.pair('pyr', c, [.08, h + .4, .32], [.09, .14, .06]);
  else if (o.ears !== 0) b.pair('box', d, [.13, h + .25, .31], [.05, .16, .1], [0, 0, .2]);
  b.a('cap', c, [0, h + .2, -.36], [.06, .16, .06], [-.8, 0, 0]);
  if (o.horn) b.a('cone', 0xfff2c0, [0, h + .5, .4], [.06, .32, .06], [.5, 0, 0], { glow: .5 });
  if (o.mane) b.a('box', o.mane, [0, h + .32, .18], [.07, .24, .3]);
  return b;
}
function cat(c, n) { // gładka sylwetka kota: łuk grzbietu, uszy, długi ogon
  const b = new B(), d = dark(c, .7), w = 0xf4ead8, big = /panther|tiger|jaguar|lynx/.test(n) ? 1.35 : 1;
  b.a('sph', c, [0, .3, .1], [.27, .28, .36]).a('sph', c, [0, .29, -.14], [.29, .3, .36]).a('sph', w, [0, .24, .16], [.2, .2, .26]);
  for (const z of [.18, -.2]) b.pair('cap', c, [.09, .12, z], [.085, .11, .085]).pair('sph', w, [.09, .035, z + .02], [.1, .07, .13]);
  b.a('sph', c, [0, .5, .3], [.3, .27, .27]).pair('cone', c, [.09, .66, .28], [.11, .15, .07], [0, 0, -.2]).pair('cone', 0xe8a0a0, [.09, .65, .3], [.06, .1, .04], [0, 0, -.2]);
  b.a('sph', w, [0, .45, .42], [.14, .1, .08]).a('sph', 0xd07070, [0, .48, .455], .035).pair('sph', 0x9fe06a, [.07, .53, .415], .06, null, { glow: .35 }).pair('sph', 0x101010, [.07, .53, .44], [.02, .045, .02]);
  for (let i = 0; i < 16; i++) b.a('sph', i > 13 ? w : c, [Math.sin(i * .2) * .05, .32 + i * .022, -.3 - Math.sin(i * .19) * .16], .075 - i * .0012);
  if (/tiger|lynx|jaguar/.test(n)) for (let i = 0; i < 4; i++) b.a('tor', d, [0, .3, .16 - i * .11], [.34, .35, .25]);
  b.g.scale.setScalar(big); return b;
}
function snake(c, o = {}) {
  const b = new B();
  for (let i = 0; i < 9; i++) { const a = i * .75, r = .3 - i * .018; b.a('sph', i % 2 ? c : dark(c, .75), [Math.cos(a) * r, .1 + i * .035, Math.sin(a) * r], .2); }
  return b.a('sph', c, [0, .52, .14], [.24, .18, .3]).eyes(.56, .26, .07, 0xffe060);
}
function bug(c, legs) {
  const b = new B().a('sph', c, [0, .24, -.16], [.4, .32, .46]).a('sph', dark(c, .75), [0, .22, .17], [.27, .23, .28]).eyes(.27, .3, .06, 0xff5040, .05);
  for (let i = 0; i < legs; i++) b.pair('box', dark(c, .5), [.27, .17, -.2 + i * .42 / (legs - 1)], [.32, .03, .03], [0, (i - (legs - 1) / 2) * -.3, -.5]);
  return b;
}
function blob(c, o = {}) {
  return new B().a('sph', c, [0, .2, 0], [.75, .42, .7], null, { opacity: .8, roughness: .12 }).a('sph', dark(c, .5), [.08, .2, .04], .2)
    .a('sph', c, [.2, .13, .2], .24, null, { opacity: .8, roughness: .12 });
}
function vortex(c, glow = 1) {
  const b = new B();
  for (let i = 0; i < 5; i++) b.a('tor', c, [Math.sin(i) * .04, .15 + i * .17, Math.cos(i) * .04], [.35 + i * .13, .35 + i * .13, .5], [Math.PI / 2, 0, 0], { glow, opacity: .75 });
  b.g.userData.spin = 4; return b;
}
function dragon(c) {
  const b = quad(c, { h: .32, ears: 0, eye: 0xffd040 });
  b.pair('pyr', dark(c, .8), [.42, .68, -.05], [.75, .6, .04], [0, .2, -.9]).pair('cone', 0xe8dfc8, [.08, .76, .26], [.06, .2, .06], [-.6, 0, 0]);
  b.g.scale.setScalar(1.3); return b;
}
const M_ = { // litera klasy potwora -> model
  '@': (c, n) => /elf/.test(n) ? humanoid(0x3a8a58, { ears: 1, hair: 0xe9d9a0, sword: 1, cape: 0x23603c })
    : /wizard|shopkeeper/.test(n) ? humanoid(0x5548b8, { robe: 1, hat: 0x3b3192, beard: 0xe8e8ee, staff: 0x7fd0ff })
    : /priest|monk|healer/.test(n) ? humanoid(0xd8d0ba, { robe: 1, hair: 0x5a4028, staff: 0xffe08a })
    : /watch|soldier|knight/.test(n) ? humanoid(0x57708f, { helm: 0xb9c4d2, sword: 1, shield: 0x8d3a35 })
    : humanoid(mix(c, 0x9b5a3a, .5), { hair: 0x6b4526, sword: 1, cape: 0x7c2f33 }),
  a: c => bug(c, 3).pair('box', 0xe8f4ff, [.2, .45, -.12], [.34, .02, .2], [0, .3, .4], { opacity: .45 }),
  b: c => blob(c), c: c => quad(c, { h: .18, ears: 0 }).a('pyr', c, [0, .55, .3], [.07, .16, .14]),
  d: c => quad(c, { h: .3 }), e: c => { const b = new B().a('sph', 0xf2f0ea, [0, .6, 0], .55).a('sph', c, [0, .6, .17], .32, null, { glow: .5 }).a('sph', 0x08080c, [0, .6, .28], .16); b.g.userData.bob = 1; return b; },
  f: (c, n) => cat(c, n), g: c => humanoid(c, { skin: c, wings: dark(c), horn: 1, eye: 0xffa030 }),
  h: c => { const b = humanoid(c, { beard: mix(c, 0xffffff, .4), helm: 0x9aa4b0, w: 1.15, sword: 1 }); b.g.scale.set(.85, .72, .85); return b; },
  i: c => { const b = humanoid(c, { skin: c, horn: 1, wings: dark(c), eye: 0xffe060 }); b.g.scale.setScalar(.62); return b; },
  j: c => blob(c), k: c => { const b = humanoid(0x7a5a3a, { skin: c, ears: 1, eye: 0xffd040, sword: 1 }); b.g.scale.setScalar(.7); return b; },
  l: () => { const b = humanoid(0x2f9a4a, { hat: 0x1f7a38, beard: 0xe07a30 }); b.g.scale.setScalar(.62); return b; },
  m: c => new B().a('box', 0x7a5230, [0, .22, 0], [.62, .4, .44]).a('box', 0x8d6238, [0, .52, -.1], [.62, .14, .44], [-.5, 0, 0]).a('box', 0xf4f0e0, [0, .43, .18], [.5, .07, .04]).eyes(.5, .16, .14, 0xff4030, .08),
  n: c => humanoid(c, { hair: 0x3a7a4a, robe: 1 }), o: c => humanoid(0x5b4630, { skin: mix(c, 0x5f8f4a, .5), eye: 0xff5030, sword: 1, w: 1.12 }),
  p: c => new B().a('cone', c, [0, .45, 0], [.5, .9, .5]).eyes(.3, .2), q: c => quad(c, { h: .36, ears: 0 }).pair('cone', 0xe8dfc8, [.1, .75, .4], [.07, .26, .07], [.5, 0, 0]),
  r: c => { const b = quad(c, { h: .16 }); b.g.scale.setScalar(.75); return b; }, s: c => bug(c, 4), t: c => blob(c), u: c => quad(c, { h: .44, mane: dark(c, .4), horn: 0 }),
  v: c => vortex(c), w: c => snake(c), x: c => bug(c, 5), y: c => { const b = new B().a('sph', c, [0, .55, 0], .36, null, { glow: 3 }).a('sph', c, [0, .55, 0], .6, null, { opacity: .25, glow: 1 }); b.g.userData.bob = 1; return b; },
  z: c => quad(c, { h: .36 }), A: c => humanoid(0xf4f0e2, { hair: 0xf0d060, wings: 0xffffff, robe: 1, sword: 1 }).a('tor', 0xffe070, [0, 1.06, 0], [.35, .35, .35], [Math.PI / 2, 0, 0], { glow: 2 }),
  B: c => { const b = new B().a('sph', c, [0, .6, 0], [.24, .26, .34]).pair('pyr', dark(c, .8), [.3, .64, 0], [.5, .34, .03], [0, .1, -1.1]).eyes(.65, .16, .06, 0xff5040, .05); b.g.userData.bob = 1; return b; },
  C: c => quad(c, { h: .42, ears: 0 }).a('tap', SKIN, [0, .85, .24], [.32, .4, .24]).a('sph', SKIN, [0, 1.14, .24], .24),
  D: c => dragon(c), E: c => vortex(c, 1.4).a('sph', c, [0, .8, 0], .34, null, { glow: 1 }).eyes(.84, .16),
  F: c => new B().a('cyl', 0xe6dcc2, [0, .2, 0], [.2, .4, .2]).a('sph', c, [0, .46, 0], [.62, .36, .62]).a('sph', c, [.24, .18, .16], [.24, .18, .24]).a('sph', 0xffffff, [.12, .6, .1], .08),
  G: c => { const b = humanoid(c, { hat: c, beard: 0xf0f0f0 }); b.g.scale.setScalar(.62); return b; },
  H: c => { const b = humanoid(c, { hair: 0x503020, beard: 0x503020, w: 1.2 }); b.g.scale.setScalar(1.5); return b; },
  J: c => dragon(c), K: c => humanoid(0x3a56a8, { hat: 0x26397a, staff: 0x6fa8ff }), L: c => humanoid(0x4a2f70, { skin: 0xd8d8c0, robe: 1, eye: 0xff3030, staff: 0xc060ff }),
  M: c => humanoid(0xd8ccaa, { skin: 0xd8ccaa, eye: 0xffa030 }), N: c => snake(c), O: c => { const b = humanoid(0x6a4a30, { skin: mix(c, SKIN, .5), w: 1.25, sword: 1 }); b.g.scale.setScalar(1.25); return b; },
  P: c => blob(c), Q: c => humanoid(c, { skin: c, eye: 0xffffff }), R: c => quad(c, { h: .24, ears: 0, eye: 0xff7030 }).pair('box', c, [.03, .62, .4], [.02, .22, .02]),
  S: c => snake(c), T: c => { const b = humanoid(dark(c, .7), { skin: c, w: 1.3, eye: 0xffe040, ears: 1 }); b.g.scale.setScalar(1.3); return b; },
  U: c => bug(c, 3).eyes(.4, .2, .1, 0xffe040, .1), V: c => humanoid(0x1d1a26, { skin: 0xe4dede, hair: 0x101014, cape: 0x9a1a24, eye: 0xff2020, robe: 1 }),
  W: c => { const b = humanoid(0x23233a, { skin: 0x101018, robe: 1, eye: 0xff4040, hat: 0x23233a, sword: 1 }); b.g.userData.bob = 1; return b; },
  X: c => humanoid(c, { skin: c, eye: 0xffffff, w: .9 }), Y: c => { const b = humanoid(c, { skin: mix(c, 0x604030, .3), w: 1.3 }); b.g.scale.setScalar(1.12); return b; },
  Z: c => humanoid(0x5a5240, { skin: mix(c, 0x7fa070, .5), eye: 0xe0ff60 }), "'": c => { const b = humanoid(c, { skin: c, w: 1.35, eye: 0x60e0ff }); b.g.scale.setScalar(1.2); return b; },
  '&': c => { const b = humanoid(c, { skin: c, horn: 1, wings: dark(c, .5), eye: 0xffe040, w: 1.15 }); b.g.scale.setScalar(1.22); return b; },
  ';': c => { const b = new B().a('sph', c, [0, .22, 0], [.32, .34, .66]).a('pyr', dark(c), [0, .24, -.42], [.06, .34, .34], [Math.PI / 2, 0, 0]).a('pyr', dark(c), [0, .44, 0], [.05, .2, .2]).eyes(.28, .24, .1); return b; },
  ':': c => { const b = quad(c, { h: .12, ears: 0, eye: 0xffe040 }); b.g.scale.set(1, .85, 1); return b; },
  ' ': c => { const b = new B().a('sph', c, [0, .6, 0], [.5, .6, .4], null, { opacity: .5, glow: .5 }).a('cone', c, [0, .28, 0], [.5, .5, .4], [Math.PI, 0, 0], { opacity: .5, glow: .5 }).eyes(.66, .2, .09, 0x101018, .09); b.g.userData.bob = 1; return b; },
  '~': c => snake(c), ']': c => M_.m(c),
};
export function hero(role) {
  const r = role.toLowerCase();
  const T = {
    valkyrie: [0x5f7fa8, { helm: 0xd9b24a, hair: 0xf0d070, sword: 1, shield: 0x8b3a34, cape: 0x9c2b30 }], wizard: [0x3f4fc0, { robe: 1, hat: 0x2f3a96, beard: 0xe6e6ee, staff: 0x7fd8ff }],
    samurai: [0xa83232, { helm: 0x2a2a34, sword: 1 }], knight: [0x9aa8b8, { helm: 0xcfd8e4, sword: 1, shield: 0x3f5fae, cape: 0x3f5fae }], barbarian: [0x7a4a2c, { hair: 0x8a3a1c, sword: 1, w: 1.15, sleeve: SKIN }],
    archeologist: [0x9a7a4c, { hat: 0x6a4a2a, hair: 0x5a3a20 }], caveman: [0x8a6a44, { hair: 0x4a3020, beard: 0x4a3020, sleeve: SKIN }], cavewoman: [0x8a6a44, { hair: 0x4a3020, sleeve: SKIN }], healer: [0xe8ece8, { robe: 1, hair: 0x6a4a30, staff: 0x70ffa0 }],
    monk: [0xd8782c, { robe: 1 }], priest: [0xf0e8d0, { robe: 1, hair: 0x9a7a50, staff: 0xffe08a }], priestess: [0xf0e8d0, { robe: 1, hair: 0x9a7a50, staff: 0xffe08a }], rogue: [0x3a3a48, { hair: 0x2a2020, sword: 1, cape: 0x28283a }],
    ranger: [0x3a7a42, { hat: 0x2a5a30, cape: 0x2a5a30, sword: 1 }], tourist: [0xff8a3c, { hair: 0xc09040, sleeve: 0x40c0d0 }],
  };
  return T[r] ? humanoid(...T[r]).g : null;
}
export function monster(ch, colorIdx, name = '') {
  const f = M_[String.fromCharCode(ch)] || M_['@'];
  let c = PAL[colorIdx & 15];
  if (ch === 102 && /kitten|housecat|large cat/.test(name)) c = 0xe0a060;
  const b = f(c, name);
  if (/cube/.test(name)) { const q = new B().a('box', 0x7fe8e0, [0, .45, 0], .88, null, { opacity: .5, roughness: .08 }).a('sph', 0xe8e0c8, [.15, .3, .1], .16).a('box', 0xc8a050, [-.15, .5, -.1], [.12, .12, .3], [.4, .5, 0]); return q.g; }
  if (/^(baby|little|small)/.test(name) || /kitten|pony|newt/.test(name)) b.g.scale.multiplyScalar(.78);
  if (/unicorn/.test(name)) b.a('cone', 0xfff2c0, [0, 1, .42], [.06, .34, .06], [.5, 0, 0], { glow: .8 });
  if (/large|giant|king|lord|captain/.test(name)) b.g.scale.multiplyScalar(1.12);
  return b.g;
}
export function statue(ch, name) {
  const g = monster(ch, 7, name), m = mat(0x8d9299, { roughness: .95 });
  g.traverse(o => { if (o.isMesh) { o.material = m; o.castShadow = true; } });
  g.userData = {}; return g;
}
export function corpse(ch, colorIdx, name) {
  const g = new THREE.Group(), m = monster(ch, colorIdx, name);
  m.userData = {}; m.rotation.z = Math.PI / 2; m.position.set(.3, .14, 0); m.scale.multiplyScalar(.72); g.add(m); return g;
}
// klasy przedmiotów wg objclass.h
export function item(cls, ch, colorIdx, name = '') {
  const c = PAL[colorIdx & 15], b = new B();
  switch (cls) {
    case 2: // broń
      if (/arrow|dart|shuriken|bolt|ya$/.test(name)) for (const i of [-1, 0, 1]) b.a('cyl', 0xa8804c, [i * .09, .06, 0], [.025, .55, .025], [Math.PI / 2, 0, i * .15]).a('cone', 0xd8e0ea, [i * .1, .06, .3], [.07, .12, .07], [Math.PI / 2, 0, 0], M);
      else if (/bow/.test(name)) b.a('tor', 0x9a6a3c, [0, .08, 0], [.7, .9, .4], [Math.PI / 2, 0, 0]);
      else if (/axe|mattock|hammer|mace|pick/.test(name)) b.a('cyl', 0x8a5c34, [0, .08, 0], [.05, .7, .05], [Math.PI / 2, 0, .5]).a('box', 0xcdd6e2, [-.13, .1, .25], [.28, .08, .16], [0, .5, 0], M);
      else if (/spear|lance|pole|halberd|trident|staff|club|partisan|glaive/.test(name)) b.a('cyl', 0x8a5c34, [0, .07, 0], [.045, .85, .045], [Math.PI / 2, 0, .5]).a('cone', 0xdce4ee, [-.24, .07, .43], [.1, .22, .04], [Math.PI / 2, 0, .5], M);
      else b.a('box', 0xdfe7f2, [0, .07, .1], [.08, .03, .55], [0, .5, 0], M).a('box', 0xd0a040, [-.1, .07, -.15], [.24, .05, .05], [0, .5, 0], M).a('cyl', 0x6a4428, [-.15, .07, -.25], [.05, .18, .05], [Math.PI / 2, 0, -.5]);
      break;
    case 3: // zbroja
      if (/shield/.test(name)) b.a('cyl', c, [0, .1, 0], [.6, .07, .6], [.15, 0, 0], M).a('sph', 0xe0c060, [0, .15, 0], [.18, .1, .18], null, M);
      else if (/helm|hat|cap|pot/.test(name)) b.a('sph', c, [0, .14, 0], [.42, .36, .42], null, M).a('cyl', c, [0, .06, 0], [.5, .04, .5], null, M);
      else if (/boot|shoe/.test(name)) b.pair('box', c, [.12, .08, .04], [.14, .14, .32]).pair('box', c, [.12, .2, -.07], [.13, .22, .12]);
      else if (/glove|gaunt/.test(name)) b.pair('sph', c, [.13, .09, 0], [.17, .15, .28]);
      else if (/cloak|robe/.test(name)) b.a('cone', c, [0, .24, 0], [.6, .5, .4]);
      else b.a('tap', c, [0, .24, 0], [.5, .46, .32], null, M).pair('sph', c, [.24, .38, 0], .2, null, M);
      break;
    case 4: b.a('tor', c, [0, .16, 0], .42, [.5, 0, 0], M).a('oct', 0x7fe0ff, [0, .33, -.08], .13, null, { glow: 1.4 }); break;
    case 5: b.a('tor', 0xf0c850, [0, .12, 0], [.6, .6, .35], [Math.PI / 2 - .2, 0, 0], M).a('oct', c, [0, .16, .26], .2, null, { glow: 1.2 }); break;
    case 6: // narzędzia
      if (/chest|box|safe/.test(name)) b.a('box', 0x7d5330, [0, .17, 0], [.6, .3, .4]).a('cyl', 0x91643a, [0, .32, 0], [.4, .6, .3], [0, 0, Math.PI / 2]).a('box', 0xe0b84a, [0, .27, .21], [.1, .13, .03], null, M);
      else if (/bag|sack/.test(name)) b.a('sph', c, [0, .18, 0], [.42, .38, .4]).a('cone', c, [0, .4, 0], [.18, .16, .18], [Math.PI, 0, 0]);
      else if (/candle|lamp|lantern/.test(name)) b.a('cyl', 0xd9b24a, [0, .12, 0], [.22, .22, .22], null, M).a('sph', 0xffc860, [0, .32, 0], .16, null, { glow: 2.5 });
      else if (/pick|key|hook/.test(name)) b.a('cyl', 0x8a5c34, [0, .08, 0], [.05, .65, .05], [Math.PI / 2, 0, .4]).a('box', 0xcdd6e2, [-.12, .1, .25], [.4, .06, .06], [0, .4, 0], M);
      else b.a('box', c, [0, .12, 0], [.32, .22, .24]).a('cyl', 0xc8a050, [0, .27, 0], [.12, .1, .12], null, M);
      break;
    case 7: /ration|tin|bar/.test(name) ? b.a('box', c, [0, .1, 0], [.4, .18, .26]).a('box', 0xe8dcc0, [0, .1, 0], [.1, .19, .27]) : b.a('sph', c, [0, .16, 0], .32).a('cyl', 0x5a8a3a, [0, .34, 0], [.03, .1, .03]); break;
    case 8: b.a('sph', c, [0, .17, 0], .32, null, { glow: .45, roughness: .1 }).a('cyl', 0xcfe4f0, [0, .36, 0], [.1, .14, .1], null, { opacity: .7 }).a('cyl', 0x9a6a3c, [0, .45, 0], [.11, .06, .11]); break;
    case 9: b.a('cyl', 0xf0e2b8, [0, .1, 0], [.15, .5, .15], [0, .4, Math.PI / 2]).pair('cyl', 0xa87838, [.25, .1, 0], [.18, .05, .18], [0, 0, Math.PI / 2]).a('cyl', 0xc03a3a, [0, .1, 0], [.165, .07, .165], [0, 0, Math.PI / 2]); break;
    case 10: b.a('box', c, [0, .1, 0], [.4, .14, .5], [0, .4, 0]).a('box', 0xf4ecd6, [.02, .1, .01], [.39, .1, .47], [0, .4, 0]).a('oct', 0xffd860, [0, .18, 0], [.14, .04, .14], null, { glow: 1 }); break;
    case 11: b.a('cyl', c, [0, .1, 0], [.05, .6, .05], [Math.PI / 2, 0, .6]).a('oct', mix(c, 0xffffff, .5), [-.17, .1, .26], .14, null, { glow: 2 }); break;
    case 12: for (let i = 0; i < 9; i++) b.a('cyl', 0xffcf4a, [Math.sin(i * 2.4) * .04 * i ** .8, .03 + (i % 4) * .035, Math.cos(i * 2.4) * .04 * i ** .8], [.17, .035, .17], [.2 * Math.sin(i), 0, .2], { ...M, glow: .22 }); break;
    case 13: b.a('oct', c, [0, .16, 0], [.26, .3, .26], [0, .4, .2], { glow: .7, roughness: .08 }); break;
    case 14: /boulder/.test(name) ? b.a('ico', 0x84807a, [0, .42, 0], .95, [.3, .5, .2], { roughness: 1 }) : b.a('ico', 0x84807a, [0, .4, 0], [.6, .8, .6]); break;
    case 15: b.a('sph', 0x50545e, [0, .2, 0], .4, null, M); break;
    case 16: for (let i = 0; i < 4; i++) b.a('tor', 0x7a808c, [-.2 + i * .13, .08, 0], .26, [i % 2 ? Math.PI / 2 : .4, .5, 0], M); break;
    default: b.a('ico', c, [0, .15, 0], .28);
  }
  return b.g;
}
export function unknown(kind, idx) {
  const b = new B(), c = kind === 'i' ? 0x9fc4ff : [0xffffff, 0xff6060, 0xff4040, 0xffa030, 0xff50ff, 0xff2020][idx % 6];
  b.a('sph', c, [0, .5, 0], .5, null, { opacity: .3, glow: .7 }).a('oct', c, [0, .5, 0], .24, null, { glow: 1.6 });
  b.g.userData.bob = 1; b.g.userData.spin = 1.5; return b.g;
}
// elementy terenu wg enum cmap_symbols (defsym.h)
export function feature(id, theme) {
  const b = new B(), wood = 0x7d5230, st = theme === 'hell' ? 0x6a3a34 : 0x8a8f9a;
  switch (id) {
    case 12: break;
    case 13: case 14: case 15: case 16: {
      const horiz = id === 14 || id === 16, open = id < 15, inner = new B();
      inner.pair('box', st, [.45, .5, 0], [.1, 1, .3]).a('box', st, [0, .96, 0], [1, .1, .3]);
      const p = open ? [-.36, .45, .34] : [0, .45, 0], r = open ? [0, 1.45, 0] : null;
      inner.a('box', wood, p, [.8, .9, .08], r);
      if (!open) inner.a('box', 0x4a4e58, [0, .7, 0], [.8, .06, .1], null, M).a('box', 0x4a4e58, [0, .25, 0], [.8, .06, .1], null, M).a('sph', 0xe0b84a, [.28, .46, .06], .09, null, M);
      if (!horiz) inner.g.rotation.y = Math.PI / 2;
      return inner.g;
    }
    case 17: for (let i = -2; i <= 2; i++) b.a('cyl', 0x767d8a, [i * .2, .5, 0], [.06, 1, .06], null, M).a('cyl', 0x767d8a, [0, .5, i * .2], [.06, 1, .06], null, M); break;
    case 18: b.a('cyl', 0x6a4628, [0, .3, 0], [.18, .6, .18]).a('ico', 0x2f7a3a, [0, .85, 0], .8).a('ico', 0x3d9148, [.16, 1.15, .08], .5); break;
    case 21: case 24: b.a('box', 0x7fb0ff, [0, .02, 0], [.5, .015, .05], [0, .3, 0], { glow: 1 }).a('box', 0x7fb0ff, [.05, .02, .14], [.4, .015, .05], [0, .3, 0], { glow: 1 }); break;
    case 25: case 29: for (let i = 0; i < 5; i++) b.a('box', id === 29 ? 0xcfb060 : 0xa9b0bc, [0, .09 + i * .09, .36 - i * .18], [.8, .18 + i * .18, .18]); b.a('cone', 0x7fe0ff, [0, 1.25, 0], [.16, .24, .16], null, { glow: 1.6 }); break;
    case 26: case 30: for (let i = 0; i < 5; i++) b.a('box', id === 30 ? 0xcfb060 : 0x8b92a0, [0, .1 - i * .05, .36 - i * .18], [.8, .06, .17]); b.pair('box', 0x6b7280, [.45, .1, 0], [.08, .2, .95]).a('cone', 0xffa050, [0, .75, 0], [.16, .24, .16], [Math.PI, 0, 0], { glow: 1.6 }); break;
    case 27: case 31: case 28: case 32: b.pair('box', wood, [.17, .55, 0], [.06, 1.1, .06], [-.15, 0, 0]); for (let i = 0; i < 5; i++) b.a('box', wood, [0, .15 + i * .2, .06 - i * .03], [.34, .05, .05]); break;
    case 33: b.a('box', 0xd6d8e0, [0, .22, 0], [.72, .44, .5]).a('box', 0xf2f2f6, [0, .47, 0], [.86, .08, .62]).pair('cyl', 0xf4ecd0, [.32, .58, 0], [.07, .16, .07]).pair('sph', 0xffc060, [.32, .7, 0], .08, null, { glow: 3 }); break;
    case 34: b.a('box', 0x9a9fa8, [0, .32, -.2], [.5, .62, .12]).a('sph', 0x9a9fa8, [0, .62, -.2], [.5, .3, .12]).a('box', 0x5a4632, [0, .06, .15], [.55, .12, .65]); break;
    case 35: b.a('box', 0xe0b040, [0, .25, .05], [.56, .14, .5], null, M).a('box', 0xe0b040, [0, .62, -.22], [.56, .95, .1], null, M).a('box', 0xa02838, [0, .34, .06], [.46, .06, .42]).a('oct', 0xff5070, [0, 1.12, -.2], .16, null, { glow: 1.5 }); break;
    case 36: b.a('cyl', 0xdfe4ea, [0, .2, 0], [.2, .4, .2]).a('cyl', 0xf0f4f8, [0, .46, 0], [.6, .16, .5]).a('cyl', 0x7fc0e0, [0, .545, 0], [.46, .01, .38]); break;
    case 37: b.a('cyl', 0x9aa2ae, [0, .14, 0], [.86, .28, .86]).a('cyl', 0x58b8ff, [0, .285, 0], [.72, .02, .72], null, { glow: .7 }).a('cyl', 0x9aa2ae, [0, .4, 0], [.14, .5, .14]).a('sph', 0x9ad8ff, [0, .7, 0], [.24, .3, .24], null, { glow: 1, opacity: .7 }); break;
    case 42: case 43: b.a('box', wood, [0, .06, 0], [.98, .1, .98]).pair('box', dark(wood), [.3, .12, 0], [.08, .03, .98]); break;
    case 44: case 45: b.a('box', wood, [0, .6, 0], id === 45 ? [.98, 1.2, .14] : [.14, 1.2, .98]); break;
    case 47: b.a('sph', 0xc8d0dc, [0, .4, 0], .9, null, { opacity: .35 }); break;
    case 66: for (let i = 0; i < 4; i++) b.a('box', 0xe8ecf2, [0, .3, 0], [.95, .012, .012], [0, 0, i * Math.PI / 4], { opacity: .7 }); b.a('tor', 0xe8ecf2, [0, .3, 0], [.7, .7, .1], null, { opacity: .6 }).a('tor', 0xe8ecf2, [0, .3, 0], [.4, .4, .1], null, { opacity: .6 }); break;
    case 59: case 60: case 61: case 62: b.a('cyl', 0x05060a, [0, .012, 0], [.76, .02, .76]).a('tor', 0x5a5048, [0, .02, 0], [.95, .95, .4], [Math.PI / 2, 0, 0]); if (id === 60) for (let i = 0; i < 5; i++) b.a('cone', 0xc0c8d4, [Math.sin(i * 1.26) * .2, .1, Math.cos(i * 1.26) * .2], [.07, .2, .07], null, M); break;
    case 63: case 64: case 65: case 68: case 69: case 70: case 71: { const c = [0xc060ff, 0x5fd0ff, 0xff70e0, 0x60a0ff][id % 4]; b.a('tor', c, [0, .04, 0], [.9, .9, .3], [Math.PI / 2, 0, 0], { glow: 1.6 }).a('tor', c, [0, .07, 0], [.5, .5, .3], [Math.PI / 2, 0, 0], { glow: 1.6 }); b.g.userData.spin = .6; break; }
    default: if (id >= 49 && id <= 73) b.a('cyl', 0x5c6068, [0, .03, 0], [.7, .05, .7], null, M).a('pyr', id === 58 ? 0xff7030 : 0xe04038, [0, .14, 0], .24, null, { glow: .6 });
  }
  return b.g.children.length ? b.g : null;
}
