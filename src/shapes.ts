// Bryły przedmiotów, których nie ma w paczkach modeli (albo są tam mylące). Wybór tylko po nazwie znanej graczowi.
import * as THREE from 'three';
import { PAL, mat } from './models.js';

type V2 = [number, number];
type V3 = [number, number, number];
type Opts = Parameters<typeof mat>[1];
const STEEL = 0xaab3c0,
  DARK = 0x565c66,
  SILVER = 0xe4ebf5,
  GOLD = 0xe9ba45,
  WOOD = 0x8f5f36,
  BROWN = 0x7a4b2a,
  BONE = 0xece2c9,
  BLACK = 0x2b2d36,
  RED = 0xc8403a,
  GREEN = 0x4c9a45;
const M = { metalness: 0.7, roughness: 0.34 },
  GLASS = { opacity: 0.6, roughness: 0.08 };
const shade = (c: number, f: number) => new THREE.Color(c).multiplyScalar(f).getHex();
const v = (p: V3) => new THREE.Vector3(...p);

/** Konstruktor: części w płaszczyźnie XY; lay() kładzie gotową rzecz na podłodze. */
class Shape {
  g = new THREE.Group();
  add(geo: THREE.BufferGeometry, c: number, p: V3 = [0, 0, 0], r?: V3 | null, o?: Opts) {
    const m = new THREE.Mesh(geo, mat(c, o));
    m.position.set(...p);
    if (r) m.rotation.set(...r);
    m.castShadow = !o?.opacity;
    m.receiveShadow = true;
    this.g.add(m);
    return this;
  }
  box(c: number, s: V3, p?: V3, r?: V3 | null, o?: Opts) {
    return this.add(new THREE.BoxGeometry(...s), c, p, r, o);
  }
  /** walec albo stożek ścięty: promień górny, dolny, wysokość */
  cyl(c: number, a: number, b: number, h: number, p?: V3, r?: V3 | null, o?: Opts, n = 18) {
    return this.add(new THREE.CylinderGeometry(a, b, h, n), c, p, r, o);
  }
  ball(c: number, r: number | V3, p?: V3, o?: Opts) {
    const g = new THREE.SphereGeometry(1, 20, 14);
    Array.isArray(r) ? g.scale(...r) : g.scale(r, r, r);
    return this.add(g, c, p, null, o);
  }
  ring(c: number, R: number, r: number, p?: V3, rot?: V3 | null, o?: Opts, arc = Math.PI * 2) {
    return this.add(new THREE.TorusGeometry(R, r, 10, 32, arc), c, p, rot, o);
  }
  /** bryła obrotowa z profilu [promień, wysokość] */
  turn(c: number, pts: V2[], p?: V3, r?: V3 | null, o?: Opts) {
    const g = new THREE.LatheGeometry(
      pts.map(q => new THREE.Vector2(...q)),
      24,
    );
    return this.add(g, c, p, r, { side: THREE.DoubleSide, ...o });
  }
  /** rura wzdłuż krzywej, od promienia a do b */
  tube(c: number, pts: V3[], a: number, b = a, o?: Opts) {
    const curve = new THREE.CatmullRomCurve3(pts.map(v)),
      n = Math.max(16, pts.length * 8),
      g = new THREE.TubeGeometry(curve, n, a, 10, false),
      q = g.attributes.position,
      t = new THREE.Vector3(),
      mid = new THREE.Vector3();
    if (a !== b)
      for (let i = 0; i <= n; i++) {
        curve.getPointAt(i / n, mid);
        for (let j = 0; j <= 10; j++) {
          t.fromBufferAttribute(q, i * 11 + j)
            .sub(mid)
            .multiplyScalar(1 + ((b / a - 1) * i) / n)
            .add(mid);
          q.setXYZ(i * 11 + j, t.x, t.y, t.z);
        }
      }
    return this.add(g, c, undefined, null, { side: THREE.DoubleSide, ...o });
  }
  /** płaski kształt o grubości d; smooth = obły obrys */
  cut(c: number, pts: V2[], d = 0.05, o?: Opts, smooth = false, p: V3 = [0, 0, 0], r?: V3 | null) {
    const q = pts.map(k => new THREE.Vector2(...k));
    const s = new THREE.Shape(
      smooth
        ? new THREE.CatmullRomCurve3(
            q.map(k => new THREE.Vector3(k.x, k.y, 0)),
            true,
          )
            .getPoints(pts.length * 6)
            .slice(0, -1)
            .map(k => new THREE.Vector2(k.x, k.y))
        : q,
    );
    const g = new THREE.ExtrudeGeometry(s, {
      depth: d,
      bevelEnabled: true,
      bevelSize: 0.01,
      bevelThickness: 0.01,
      bevelSegments: 1,
    });
    g.translate(0, 0, -d / 2);
    return this.add(g, c, p, r, o);
  }
  lay(tilt = -0.6) {
    const a = new THREE.Group(),
      b = new THREE.Group();
    this.g.rotation.z = tilt;
    a.add(this.g);
    a.rotation.x = -Math.PI / 2;
    b.add(a);
    this.g = b;
    return this;
  }
  /** Obrócenie stojącej rzeczy, żeby kamera widziała ją z dobrej strony. */
  lean(x: number, y = 0, z = 0) {
    const w = new THREE.Group();
    this.g.rotation.set(x, y, z);
    w.add(this.g);
    this.g = w;
    return this;
  }
}
type Built = [Shape, number] | null;
type Rule = [RegExp, (s: Shape, c: number, n: string) => [Shape, number]];
const flip = (l: V2[]) => l.map(([x, y]): V2 => [-x, y]);

/* ---- broń ---- */
const metal = (n: string) =>
  /elven|runed/.test(n) ? 0xa9d8b4 : /orcish|crude/.test(n) ? DARK : /silver/.test(n) ? SILVER : STEEL;
interface Blade {
  len: number;
  w: number;
  bend?: number;
  guard?: number;
  grip?: number;
  hilt?: number;
  c?: number;
  gc?: number;
  round?: 1;
  one?: 1;
}
function blade(s: Shape, n: string, b: Blade) {
  const c = b.c ?? metal(n),
    k = b.bend ?? 0,
    L: V2[] = [],
    R: V2[] = [],
    h = b.hilt ?? 0.2;
  for (let i = 0; i <= 8; i++) {
    const t = i / 8,
      x = k * t * t,
      w = (b.w / 2) * (t < 0.8 ? 1 : 1 - (t - 0.8) / 0.22);
    L.push([x - (b.one ? b.w / 2 : w), t * b.len]);
    R.push([b.one ? x - b.w / 2 + w * 2 : x + w, t * b.len]);
  }
  s.cut(c, [...L, ...R.reverse()], 0.035, M);
  if (!b.one && !k) s.box(shade(c, 0.72), [b.w * 0.18, b.len * 0.75, 0.06], [0, b.len * 0.4, 0], null, M);
  const gc = b.gc ?? GOLD;
  if (b.round) s.cyl(gc, b.guard! / 2, b.guard! / 2, 0.035, [0, 0, 0], null, M);
  else if (b.guard) s.box(gc, [b.guard, 0.055, 0.09], [0, 0, 0], null, M);
  s.cyl(b.grip ?? BROWN, 0.035, 0.035, h, [0, -h / 2, 0]);
  if (b.guard && !b.round) s.ball(gc, 0.05, [0, -h - 0.02, 0], M);
  return s;
}
const shaft = (s: Shape, c = WOOD, a = -0.55, b = 0.4, r = 0.028) => s.cyl(c, r, r, b - a, [0, (a + b) / 2, 0]);
/** Drzewce z grotem; obrysy grotów są przesadnie duże, inaczej na małej ikonie widać tylko kij. */
function pole(s: Shape, n: string, ...heads: V2[][]) {
  shaft(s);
  for (const h of heads) s.cut(metal(n), h, 0.035, M);
  s.cyl(GOLD, 0.042, 0.042, 0.05, [0, 0.2, 0], null, M);
  return s;
}
// prettier-ignore
const LEAF: V2[] = [[0, .72], [.09, .5], [.035, .34], [-.035, .34], [-.09, .5]],
  SPIKE: V2[] = [[0, .72], [.035, .36], [-.035, .36]],
  PRONG: V2[] = [[.03, .36], [.19, .42], [.2, .66], [.15, .5], [.03, .44]];
// prettier-ignore
const POLES: [RegExp, (n: string) => V2[][]][] = [
  [/trident/, () => [[[0, .74], [.03, .36], [-.03, .36]], [[.02, .36], [.2, .4], [.2, .7], [.15, .46], [.02, .42]], flip([[.02, .36], [.2, .4], [.2, .7], [.15, .46], [.02, .42]])]],
  [/partisan|vulgar/, () => [[[0, .76], [.1, .48], [.22, .5], [.12, .36], [.03, .32], [-.03, .32], [-.12, .36], [-.22, .5], [-.1, .48]]]],
  [/ranseur|hilted/, () => [SPIKE, [[.02, .36], [.2, .34], [.24, .5], [.16, .42], [.02, .42]], flip([[.02, .36], [.2, .34], [.24, .5], [.16, .42], [.02, .42]])]],
  [/spetum|forked/, () => [SPIKE, PRONG, flip(PRONG)]],
  [/bill-guisarme|hooked/, () => [[[0, .76], [.07, .5], [.05, .3], [-.03, .3], [-.04, .6]], [[.04, .44], [.24, .46], [.25, .32], [.19, .38], [.04, .36]], [[-.03, .5], [-.17, .44], [-.03, .42]]]],
  [/guisarme|pruning/, () => [[[-.03, .3], [.04, .3], [.05, .56], [.14, .64], [.22, .56], [.22, .46], [.28, .58], [.18, .74], [.04, .72], [-.03, .58]]]],
  [/glaive|single-edged|naginata/, () => [[[-.03, .28], [.05, .28], [.13, .46], [.1, .64], [-.02, .78], [.0, .5]]]],
  [/halberd|angled/, () => [SPIKE, [[.02, .3], [.2, .24], [.25, .38], [.2, .52], [.02, .44]], [[-.02, .44], [-.18, .34], [-.02, .34]]]],
  [/bardiche|long poleaxe/, () => [[[.0, .22], [.13, .16], [.22, .4], [.17, .64], [-.02, .78], [.06, .56], [.02, .44], [.07, .32]]]],
  [/voulge|cleaver/, () => [[[-.03, .26], [.17, .28], [.19, .64], [.06, .74], [-.03, .7]]]],
  [/fauchard|sickle/, () => [[[-.03, .3], [.04, .3], [.05, .5], [.0, .62], [-.16, .68], [-.3, .56], [-.2, .76], [.02, .76], [.13, .6], [.12, .42]]]],
  [/lucern|pronged/, () => [SPIKE, [[.02, .34], [.22, .3], [.12, .37], [.24, .4], [.12, .42], [.22, .49], [.02, .46]], [[-.02, .45], [-.2, .39], [-.02, .35]]]],
  [/bec de corbin|beaked/, () => [SPIKE, [[-.02, .46], [-.16, .45], [-.27, .3], [-.12, .36], [-.02, .35]], [[.02, .34], [.15, .34], [.15, .47], [.02, .47]]]],
  [/spear|javelin|polearm/, () => [LEAF]],
];
function pickHead(s: Shape, broad: boolean) {
  shaft(s, WOOD, -0.45, 0.42, 0.035);
  // prettier-ignore
  s.cut(STEEL, [[-.42, .16], [-.2, .36], [0, .42], ...(broad ? [[.24, .4], [.3, .5], [.36, .2], [.26, .28]] as V2[] : [[.2, .36], [.42, .16], [.22, .27]] as V2[]), [0, .3], [-.22, .27]], .07, M);
  return s;
}
function spiky(s: Shape, p: V3, r: number, c = STEEL) {
  s.ball(c, r, p, M);
  const l = new THREE.IcosahedronGeometry(1).attributes.position.array,
    dirs = new Map<string, V3>();
  for (let i = 0; i < l.length; i += 3) dirs.set([l[i], l[i + 1], l[i + 2]].map(q => q.toFixed(1)).join(), [l[i], l[i + 1], l[i + 2]]);
  for (const d of dirs.values()) {
    const g = new THREE.ConeGeometry(r * 0.24, r * 0.7, 8);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v(d).normalize()));
    s.add(g, SILVER, [p[0] + d[0] * r * 1.2, p[1] + d[1] * r * 1.2, p[2] + d[2] * r * 1.2], null, M);
  }
  return s;
}
function arrows(s: Shape, n: string) {
  const bolt = /bolt/.test(n),
    l = bolt ? 0.42 : 0.7,
    f = /elven|runed/.test(n) ? GREEN : /orcish|crude/.test(n) ? 0x5b3a2a : /ya$|bamboo/.test(n) ? 0xf4f0e6 : RED,
    w = /ya$|bamboo/.test(n) ? 0xc9b063 : WOOD;
  for (const i of [-1, 0, 1]) {
    const q = new Shape();
    q.cyl(w, 0.018, 0.018, l);
    // prettier-ignore
    q.cut(metal(n), [[0, l / 2 + .14], [.06, l / 2 - .02], [0, l / 2 + .02], [-.06, l / 2 - .02]], .02, M);
    // prettier-ignore
    q.cut(f, [[.0, -l / 2 + .16], [.065, -l / 2 + .1], [.065, -l / 2 - .05], [0, -l / 2], [-.065, -l / 2 - .05], [-.065, -l / 2 + .1]], .015);
    q.g.position.set(i * 0.13, i ? -0.04 : 0.04, 0);
    q.g.rotation.z = -i * 0.12;
    s.g.add(q.g);
  }
  return s;
}
const spiral = (turns: number, a: number, b: number, out: V3[] = []): V3[] => {
  const l: V3[] = [];
  for (let i = 0; i <= turns * 10; i++) {
    const t = (i / 10) * Math.PI * 2,
      r = a + ((b - a) * i) / (turns * 10);
    l.push([Math.cos(t) * r, Math.sin(t) * r, 0.015 * (i % 2)]);
  }
  return [...l, ...out];
};
const WEAPONS: Rule[] = [
  [/arrow|\bya$|bolt/, (s, _, n) => [arrows(s, n).lay(), 0.6]],
  [
    /^dart/,
    s => {
      s.cyl(WOOD, 0.03, 0.03, 0.3).cyl(STEEL, 0, 0.06, 0.24, [0, 0.27, 0], null, M);
      // prettier-ignore
      s.cut(RED, [[0, -.05], [.13, -.16], [.13, -.3], [0, -.2], [-.13, -.3], [-.13, -.16]], .02);
      return [s.lay(), 0.42];
    },
  ],
  [
    /shuriken|throwing star/,
    s => {
      const p: V2[] = [];
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4,
          r = i % 2 ? 0.13 : 0.42;
        p.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      return [s.cut(STEEL, p, 0.04, M).cyl(BLACK, 0.06, 0.06, 0.075, [0, 0, 0], [Math.PI / 2, 0, 0]).lay(0.25), 0.4];
    },
  ],
  [
    /boomerang/,
    // prettier-ignore
    s => [s.cut(0xb07a42, [[-.42, -.2], [-.36, -.3], [-.02, .1], [.34, -.28], [.42, -.2], [.08, .3], [-.06, .3]], .05, {}, true).lay(0.3), 0.5],
  ],
  [
    /^lance/,
    s => [
      s
        .cyl(0xd8d2c4, 0.012, 0.075, 0.85, [0, 0.32, 0])
        .cyl(STEEL, 0.05, 0.17, 0.1, [0, -0.12, 0], null, M)
        .cyl(BROWN, 0.045, 0.045, 0.3, [0, -0.3, 0])
        .cyl(RED, 0.045, 0.057, 0.12, [0, 0.12, 0])
        .lay(),
      0.95,
    ],
  ],
  [
    /poleaxe|polearm|partisan|ranseur|spetum|glaive|halberd|bardiche|voulge|fauchard|guisarme|lucern|corbin|spear|javelin|trident|pole (sickle|cleaver)|pruning/,
    (s, _, n) => [pole(s, n, ...(POLES.find(([r]) => r.test(n))?.[1](n) ?? [LEAF])).lay(), 0.95],
  ],
  [/stiletto/, (s, _, n) => [blade(s, n, { len: 0.5, w: 0.05, guard: 0.18, gc: DARK, grip: BLACK }).lay(), 0.46]],
  [/scalpel/, (s, _, n) => [blade(s, n, { len: 0.18, w: 0.08, one: 1, hilt: 0.34, grip: SILVER }).lay(), 0.36]],
  [/^knife/, (s, _, n) => [blade(s, n, { len: 0.34, w: 0.1, one: 1, hilt: 0.22 }).lay(), 0.42]],
  [
    /crysknife|worm tooth/,
    (s, _, n) => [
      /tooth/.test(n)
        ? s.tube(BONE, [[0, -0.25, 0], [0.02, 0, 0], [0.1, 0.22, 0], [0.24, 0.4, 0]], 0.1, 0.008).lay()
        : blade(s, n, { len: 0.44, w: 0.12, bend: 0.14, c: BONE, guard: 0.18, gc: BROWN }).lay(),
      0.46,
    ],
  ],
  [/athame/, (s, _, n) => [blade(s, n, { len: 0.36, w: 0.11, guard: 0.22, gc: SILVER, grip: BLACK }).lay(), 0.46]],
  [
    /dagger/,
    (s, _, n) => [
      blade(s, n, { len: 0.36, w: 0.12, guard: 0.22, gc: /orc|crude/.test(n) ? BROWN : GOLD }).lay(),
      0.48,
    ],
  ],
  [
    /katana|samurai|tsurugi|wakizashi|shito/,
    (s, _, n) => {
      const big = /tsurugi|^long/.test(n);
      blade(s, n, { len: big ? 0.95 : 0.75, w: 0.075, bend: 0.1, guard: 0.14, round: 1, hilt: 0.28, grip: BLACK });
      return [s.lay(), big ? 0.9 : 0.72];
    },
  ],
  [
    /scimitar|curved sword|saber/,
    (s, _, n) => [blade(s, n, { len: 0.68, w: 0.13, bend: 0.26, guard: 0.22 }).lay(), 0.7],
  ],
  [/two-handed/, (s, _, n) => [blade(s, n, { len: 0.95, w: 0.15, guard: 0.42, hilt: 0.32 }).lay(), 0.95]],
  [
    /runesword|runed broadsword/,
    (s, _, n) => {
      const orc = /runesword/.test(n);
      blade(s, orc ? 'crude' : n, { len: 0.72, w: 0.17, guard: 0.32, gc: orc ? DARK : GOLD });
      for (let i = 0; i < 4; i++)
        s.box(0x7fe8ff, [0.06, 0.03, 0.075], [0, 0.14 + i * 0.13, 0], [0, 0, i % 2 ? 0.7 : -0.7], { glow: 1.2 });
      return [s.lay(), 0.74];
    },
  ],
  [/broadsword/, (s, _, n) => [blade(s, n, { len: 0.72, w: 0.18, guard: 0.32 }).lay(), 0.74]],
  [/short sword/, (s, _, n) => [blade(s, n, { len: 0.48, w: 0.15, guard: 0.26 }).lay(), 0.58]],
  [/sword|blade|Excalibur|Stormbringer|brand/, (s, _, n) => [blade(s, n, { len: 0.8, w: 0.12, guard: 0.32 }).lay(), 0.78]],
  [/mattock|broad pick/, s => [pickHead(s, true).lay(), 0.85]],
  [
    /mace/,
    (s, _, n) => {
      shaft(s, BROWN, -0.45, 0.2, 0.035).ball(metal(n), 0.13, [0, 0.32, 0], M);
      for (let i = 0; i < 6; i++)
        s.box(metal(n), [0.36, 0.2, 0.035], [0, 0.32, 0], [0, (i * Math.PI) / 6, 0], M);
      return [s.cyl(GOLD, 0.05, 0.05, 0.05, [0, 0.16, 0], null, M).lay(), 0.68];
    },
  ],
  [/morning star/, s => [spiky(shaft(s, BROWN, -0.45, 0.2, 0.035), [0, 0.32, 0], 0.16).lay(), 0.7]],
  [
    /flail/,
    s => {
      shaft(s, BROWN, -0.5, 0.1, 0.035).cyl(STEEL, 0.045, 0.045, 0.06, [0, 0.12, 0], null, M);
      for (let i = 0; i < 3; i++)
        s.ring(STEEL, 0.045, 0.014, [0.05 + i * 0.075, 0.19 - i * 0.015, 0], [i % 2 ? 1.3 : 0, 0, 0], M);
      return [spiky(s, [0.33, 0.06, 0], 0.12).lay(0), 0.66];
    },
  ],
  [
    /club|aklys/,
    (s, _, n) => {
      // prettier-ignore
      s.turn(WOOD, [[0, -.42], [.045, -.42], [.04, -.2], [.1, .2], [.12, .36], [.07, .45], [0, .46]]);
      for (const [x, y] of [[0.09, 0.3], [-0.09, 0.2], [0.02, 0.4]]) s.ball(shade(WOOD, 0.7), 0.035, [x, y, 0.05]);
      if (/aklys|thonged/.test(n))
        s.tube(0xd8c08a, [[0, -0.4, 0], [0.16, -0.5, 0], [0.3, -0.36, 0], [0.2, -0.24, 0], [0.02, -0.34, 0]], 0.016);
      return [s.lay(), 0.66];
    },
  ],
  [/rubber hose/, s => [s.tube(0x3f7a4c, spiral(1.8, 0.2, 0.3, [[0.1, 0.44, 0], [-0.2, 0.5, 0]]), 0.05).lay(0), 0.6]],
  [
    /bullwhip/,
    s => [
      s
        .tube(BROWN, spiral(2.2, 0.32, 0.12), 0.035, 0.012)
        .cyl(shade(BROWN, 0.6), 0.045, 0.045, 0.34, [0.33, -0.18, 0])
        .lay(0),
      0.58,
    ],
  ],
  [
    /staff/,
    s => {
      shaft(s, WOOD, -0.55, 0.55, 0.04);
      for (const y of [-0.53, -0.1, 0.1, 0.53]) s.cyl(Math.abs(y) > 0.2 ? STEEL : BROWN, 0.052, 0.052, 0.08, [0, y, 0]);
      return [s.lay(), 0.9];
    },
  ],
  [
    /^(?!.*cross).*bow|yumi/,
    (s, _, n) => {
      const y = /yumi|long bow/.test(n),
        c = /elven|runed/.test(n) ? 0x7fb56a : /orc|crude/.test(n) ? 0x4c3a30 : y ? 0xa8382c : 0xa06a38,
        h = y ? 0.58 : 0.48;
      // prettier-ignore
      s.tube(c, [[-.1, h, 0], [-.02, h * .8, 0], [.16, h * .35, 0], [.2, 0, 0], [.16, -h * .35, 0], [-.02, -h * .8, 0], [-.1, -h, 0]], .034);
      s.cyl(0xf0ece0, 0.01, 0.01, 2 * h * 0.94, [-0.07, 0, 0]).cyl(BROWN, 0.05, 0.05, 0.16, [0.2, 0, 0]);
      return [s.lay(-0.3), y ? 0.92 : 0.8];
    },
  ],
  [
    /sling/,
    s => [
      s
        .tube(0xcaa977, [[-0.1, 0.45, 0], [-0.14, 0.1, 0], [-0.12, -0.22, 0]], 0.018)
        .tube(0xcaa977, [[0.22, 0.42, 0], [0.16, 0.1, 0], [0.12, -0.22, 0]], 0.018)
        .ball(BROWN, [0.18, 0.1, 0.05], [0, -0.26, 0])
        .ball(0x9a9a9c, 0.075, [0, -0.25, 0.06])
        .lay(-0.3),
      0.56,
    ],
  ],
];

/* ---- zbroje ---- */
// prettier-ignore
const DOME: V2[] = [[.27, 0], [.27, .1], [.24, .22], [.16, .32], [.06, .37], [0, .38]];
const dome = (s: Shape, c: number, o: Opts = M) =>
  s.turn(c, DOME, undefined, null, o).ring(shade(c, 0.75), 0.27, 0.025, [0, 0.01, 0], [Math.PI / 2, 0, 0], o);
function boots(s: Shape, c: number, n: string): [Shape, number] {
  const low = /shoe|low boots/.test(n),
    iron = /iron|hard/.test(n),
    k = iron
      ? STEEL
      : /combat|jackboot/.test(n)
        ? 0x33343c
        : /snow/.test(n)
          ? 0xdfe6ec
          : /jungle/.test(n)
            ? 0x5d7a3c
            : /mud/.test(n)
              ? 0x5a4128
              : c,
    h = low ? 0.1 : /riding|jackboot/.test(n) ? 0.42 : 0.3,
    o = iron ? M : {};
  for (const x of [-0.15, 0.15]) {
    s.box(shade(k, 0.45), [0.17, 0.035, 0.42], [x, 0.018, 0.04])
      .ball(k, [0.09, 0.09, 0.15], [x, 0.08, 0.12], o)
      .box(k, [0.15, 0.13, 0.22], [x, 0.1, -0.03], null, o)
      .cyl(k, 0.095, 0.082, h, [x, 0.14 + h / 2, -0.07], null, o)
      .ring(/snow/.test(n) ? 0xffffff : shade(k, 0.7), 0.09, 0.02 + (/snow/.test(n) ? 0.025 : 0), [x, 0.14 + h, -0.07], [
        Math.PI / 2,
        0,
        0,
      ]);
    if (/buckled/.test(n)) s.box(GOLD, [0.1, 0.07, 0.04], [x, 0.2, 0.03], null, M);
    if (/hiking|combat/.test(n))
      for (let i = 0; i < 3; i++) s.box(/hiking/.test(n) ? RED : 0xb8b8c0, [0.09, 0.015, 0.02], [x, 0.2 + i * 0.07, 0.025]);
  }
  return [s.lean(0, 0.7), low ? 0.44 : 0.5];
}
// prettier-ignore
const SHIRT: V2[] = [[-.09, .34], [-.2, .32], [-.44, .12], [-.34, 0], [-.22, .1], [-.22, -.34], [.22, -.34], [.22, .1], [.34, 0], [.44, .12], [.2, .32], [.09, .34], [0, .27]],
  // prettier-ignore
  ROBE: V2[] = [[-.09, .46], [-.18, .43], [-.44, .02], [-.32, -.06], [-.17, .16], [-.3, -.46], [.3, -.46], [.17, .16], [.32, -.06], [.44, .02], [.18, .43], [.09, .46], [0, .38]],
  // prettier-ignore
  CLOAK: V2[] = [[-.1, .42], [-.24, .3], [-.4, -.36], [-.27, -.42], [-.13, -.36], [0, -.43], [.13, -.36], [.27, -.42], [.4, -.36], [.24, .3], [.1, .42]];
function cloak(s: Shape, c: number, n: string): [Shape, number] {
  if (/tattered|cloth/.test(n))
    // prettier-ignore
    s.cut(c, /cloth/.test(n) ? [[-.36, .3], [.3, .34], [.38, -.28], [-.3, -.34]] : [[-.1, .42], [-.24, .3], [-.38, -.3], [-.28, -.18], [-.22, -.42], [-.12, -.22], [-.02, -.4], [.08, -.2], [.18, -.42], [.24, -.16], [.38, -.34], [.24, .3], [.1, .42]], .05);
  else s.cut(c, CLOAK, 0.06);
  if (/cloth/.test(n)) return [s.box(shade(c, 0.7), [0.03, 0.55, 0.075], [0.05, 0, 0], [0, 0, 0.1]).lay(0.2), 0.5];
  for (const x of [-0.17, 0, 0.17])
    s.box(shade(c, 0.68), [0.022, 0.56, 0.085], [x * 1.2, -0.06, 0], [0, 0, x * 0.75]);
  if (/hooded|dwarvish/.test(n)) s.ring(shade(c, 0.8), 0.13, 0.06, [0, 0.4, 0.02]);
  else s.ring(shade(c, 0.6), 0.1, 0.035, [0, 0.38, 0.03], null, {}, Math.PI * 2);
  if (/ornamental|magic res/.test(n)) s.box(GOLD, [0.62, 0.05, 0.085], [0, -0.3, 0], null, M);
  return [s.ball(GOLD, 0.045, [0, 0.29, 0.05], M).lay(0), 0.62];
}
function disc(s: Shape, c: number, rim = STEEL, o: Opts = {}) {
  return s
    .cyl(c, 0.4, 0.4, 0.05, [0, 0, 0], [Math.PI / 2, 0, 0], o, 28)
    .ring(rim, 0.4, 0.035, [0, 0, 0], null, M);
}
const ARMOR: Rule[] = [
  [
    /fedora/,
    (s, c) => [
      s
        .cyl(c, 0.42, 0.42, 0.025, [0, 0.02, 0])
        .turn(c, [[0.24, 0.02], [0.23, 0.2], [0.17, 0.28], [0, 0.24]])
        .cyl(BLACK, 0.243, 0.245, 0.06, [0, 0.07, 0]),
      0.5,
    ],
  ],
  [
    /cornuthaum|conical|dunce/,
    (s, c, n) => {
      s.cyl(c, 0, 0.24, 0.62, [0, 0.31, 0]).ring(shade(c, 0.7), 0.24, 0.025, [0, 0.02, 0], [Math.PI / 2, 0, 0]);
      if (!/dunce/.test(n))
        for (const [a, y] of [[0.2, 0.14], [1.3, 0.2], [0.8, 0.36], [-0.5, 0.3]])
          s.ball(GOLD, 0.03, [Math.sin(a) * 0.24 * (1 - y / 0.62), y, Math.cos(a) * 0.24 * (1 - y / 0.62)], { glow: 0.6 });
      return [s, 0.55];
    },
  ],
  [
    /dented pot/,
    s => [
      s
        .turn(DARK, [[0, 0.3], [0.24, 0.3], [0.26, 0.26], [0.26, 0.02], [0.29, 0]], undefined, null, M)
        .cyl(BLACK, 0.025, 0.025, 0.34, [0.42, 0.2, 0], [0, 0, Math.PI / 2])
        .ball(BLACK, [0.07, 0.05, 0.03], [0.05, 0.16, 0.25])
        .lean(0, -0.5),
      0.5,
    ],
  ],
  [
    /leather h/,
    s => [
      s
        .turn(BROWN, DOME)
        .ring(shade(BROWN, 0.7), 0.27, 0.035, [0, 0.03, 0], [Math.PI / 2, 0, 0])
        .box(shade(BROWN, 0.7), [0.03, 0.03, 0.5], [0, 0.32, 0])
        .cut(GREEN, [[0, 0], [0.09, 0.16], [0.02, 0.36], [-0.05, 0.16]], 0.015, {}, true, [0.25, 0.1, 0.05], [0, 0, -0.35]),
      0.44,
    ],
  ],
  [/skull cap|orcish helm/, s => [dome(s, DARK).box(shade(DARK, 0.6), [0.05, 0.03, 0.56], [0, 0.2, 0], null, M), 0.42]],
  [
    /hard hat|dwarvish iron helm/,
    s => [
      dome(s, STEEL)
        .cyl(STEEL, 0.36, 0.38, 0.03, [0, 0.02, 0], null, M)
        .box(shade(STEEL, 0.7), [0.07, 0.06, 0.42], [0, 0.32, 0], null, M),
      0.46,
    ],
  ],
  [
    /helm/,
    (s, c, n) => {
      const crystal = /crystal|brilliance/.test(n);
      dome(s, c, crystal ? { ...GLASS, opacity: 0.75 } : M);
      if (/plumed/.test(n))
        s.tube(RED, [[0, 0.36, 0], [0, 0.52, -0.04], [0, 0.5, -0.24], [0, 0.3, -0.38]], 0.08, 0.02);
      else if (/crested/.test(n))
        for (let i = 0; i < 7; i++) {
          const a = -0.9 + i * 0.3;
          s.box(RED, [0.05, 0.17, 0.09], [0, Math.cos(a) * 0.4, Math.sin(a) * 0.32], [a, 0, 0]);
        }
      else if (/visored/.test(n)) {
        s.box(shade(c, 0.8), [0.42, 0.2, 0.1], [0, 0.1, 0.25], null, M);
        for (const y of [0.07, 0.13]) s.box(BLACK, [0.32, 0.022, 0.03], [0, y, 0.3]);
      } else if (/etched/.test(n))
        for (const a of [0, 1.05, 2.1]) s.ring(GOLD, 0.275, 0.012, [0, 0.05, 0], [0, a, 0], M, Math.PI);
      else s.box(shade(c, 0.75), [0.06, 0.26, 0.04], [0, 0.02, 0.27], null, M);
      return [s.lean(0, 0.45), 0.46];
    },
  ],
  [
    /dragon scales/,
    (s, c) => {
      for (let y = 0; y < 5; y++)
        for (let x = 0; x < 5 - (y % 2); x++)
          s.ball(y % 2 ? c : shade(c, 0.8), [0.11, 0.13, 0.03], [(x - 2 + (y % 2) / 2) * 0.17, y * 0.14 - 0.28, y * -0.012], {
            roughness: 0.3,
            metalness: 0.25,
          });
      return [s.lay(0.2), 0.62];
    },
  ],
  [
    /shirt/,
    (s, c, n) => {
      s.cut(c, SHIRT, 0.06);
      if (/Hawaiian/.test(n))
        for (const [x, y, k] of [[-0.12, 0.15, 0], [0.1, 0.02, 1], [-0.08, -0.2, 1], [0.13, 0.24, 0], [0.12, -0.24, 0]]) {
          s.cyl([0xffe36a, 0xff8fb0][k], 0.055, 0.055, 0.09, [x, y, 0], [Math.PI / 2, 0, 0], {}, 5);
        }
      return [s.lay(0), 0.56];
    },
  ],
  [
    /smock|apron/,
    (s, c) => [
      s
        // prettier-ignore
        .cut(c, [[-.13, .34], [-.14, .12], [-.3, .02], [-.32, -.4], [.32, -.4], [.3, .02], [.14, .12], [.13, .34]], .05)
        .ring(shade(c, 0.7), 0.13, 0.018, [0, 0.36, 0], null, {}, Math.PI)
        .box(shade(c, 0.75), [0.3, 0.14, 0.07], [0, -0.16, 0])
        .tube(shade(c, 0.7), [[0.3, 0.02, 0], [0.42, 0.04, 0], [0.46, -0.1, 0]], 0.016)
        .tube(shade(c, 0.7), [[-0.3, 0.02, 0], [-0.42, 0.04, 0], [-0.46, -0.1, 0]], 0.016)
        .lay(0),
      0.56,
    ],
  ],
  [
    /mummy/,
    s => {
      s.cyl(0xd9cfae, 0.2, 0.2, 0.26, [0, 0.2, 0], [0, 0, Math.PI / 2]).cyl(0x9b8f6c, 0.08, 0.08, 0.28, [0, 0.2, 0], [
        0,
        0,
        Math.PI / 2,
      ]);
      return [s.box(0xcabf9b, [0.25, 0.025, 0.5], [0, 0.012, 0.22]).lean(0, 0.6), 0.46];
    },
  ],
  [/^robe/, (s, c) => [s.cut(c, ROBE, 0.06).box(GOLD, [0.36, 0.05, 0.09], [0, 0.03, 0]).box(shade(c, 0.65), [0.025, 0.42, 0.085], [0, -0.22, 0]).lay(0), 0.64]],
  [/cloak|cape|pall|mantelet|cope|piece of cloth/, cloak],
  [
    /elven shield|blue and green/,
    s => {
      disc(s, 0x3f6fe0, GOLD);
      for (const r of [0, Math.PI])
        s.add(new THREE.CylinderGeometry(0.38, 0.38, 0.065, 16, 1, false, r, Math.PI / 2), GREEN, [0, 0, 0], [
          Math.PI / 2,
          0,
          0,
        ]);
      return [s.ball(GOLD, [0.09, 0.09, 0.06], [0, 0, 0.03], M).lay(0.3), 0.56];
    },
  ],
  [
    /Uruk|white-handed/,
    s => {
      disc(s, BLACK).ball(0xffffff, [0.11, 0.12, 0.03], [0, -0.08, 0.03]);
      for (let i = 0; i < 4; i++)
        s.box(0xffffff, [0.045, 0.2, 0.05], [-0.09 + i * 0.06, 0.1, 0.02], [0, 0, 0.18 - i * 0.12]);
      return [s.box(0xffffff, [0.045, 0.15, 0.05], [0.15, -0.02, 0.02], [0, 0, -0.8]).lay(0), 0.58];
    },
  ],
  [
    /orcish shield|red-eyed/,
    s => [
      disc(s, 0x4a4038, DARK)
        .ball(0xe03028, [0.22, 0.12, 0.04], [0, 0, 0.02], { glow: 0.5 })
        .ball(BLACK, [0.045, 0.11, 0.05], [0, 0, 0.03])
        .lay(0),
      0.56,
    ],
  ],
  [/reflection|polished/, s => [disc(s, 0xf2f7ff, SILVER, { metalness: 0.35, roughness: 0.12 }).ring(0xb9c8dc, 0.24, 0.015, [0, 0, 0.03], null, M).ball(0xffffff, [0.1, 0.1, 0.06], [0, 0, 0.02], { glow: 0.3 }).lay(0), 0.6]],
  [/boot|shoe/, boots],
];

/* ---- biżuteria ---- */
const STONE: Record<string, number> = {
  opal: 0xe8f0ff, 'black onyx': 0x22222c, moonstone: 0xcfdcf5, 'tiger eye': 0xc08a30, jade: 0x3fa870, agate: 0xd0603a,
  topaz: 0xffc040, sapphire: 0x2f5fe8, ruby: 0xe02840, diamond: 0xf4fbff, pearl: 0xfaf4ea, emerald: 0x28c060, coral: 0xff7a5a,
}; // prettier-ignore
const BAND: Record<string, number> = {
  wooden: 0x8f5f36, granite: 0x8c8c90, clay: 0xb0623f, bronze: 0xb8803a, iron: 0x7c838e, brass: 0xd9b24a, copper: 0xd07a48,
  steel: STEEL, silver: SILVER, gold: 0xffc93a, ivory: BONE, wire: STEEL, twisted: STEEL, engagement: 0xffc93a, shiny: 0xffffff,
}; // prettier-ignore
function jewelRing(s: Shape, c: number, n: string): [Shape, number] {
  const stone = STONE[n],
    band = BAND[n],
    o = /wooden|granite|clay|ivory/.test(n) ? {} : M;
  if (n === 'twisted' || n === 'wire') {
    const p = (k: number): V3[] =>
      Array.from({ length: 33 }, (_, i) => {
        const t = (i / 32) * Math.PI * 2,
          r = 0.3 + 0.035 * Math.cos(t * 6 + k);
        return [Math.cos(t) * r, Math.sin(t) * r, 0.035 * Math.sin(t * 6 + k)];
      });
    s.tube(STEEL, p(0), n === 'wire' ? 0.018 : 0.035, undefined, M).tube(shade(STEEL, 0.7), p(Math.PI), n === 'wire' ? 0.018 : 0.035, undefined, M);
  } else s.ring(band ?? (stone === undefined ? c : GOLD), 0.3, 0.06, [0, 0, 0], null, o);
  const gem = stone ?? (n === 'engagement' ? 0xf4fbff : band === undefined ? c : null);
  if (gem !== null) {
    s.cyl(GOLD, 0.11, 0.07, 0.07, [0, 0.36, 0], null, M);
    if (n === 'pearl') s.ball(gem, 0.12, [0, 0.46, 0], { roughness: 0.2 });
    else s.add(new THREE.OctahedronGeometry(0.15), gem, [0, 0.45, 0], [0, 0.4, 0], { roughness: 0.1, glow: 0.25 });
  } else if (n === 'shiny') s.ball(0xffffff, 0.05, [0.2, 0.24, 0.05], { glow: 2 });
  return [s.lean(-0.5, 0.45), 0.36];
}
function amulet(s: Shape, _: number, n: string): [Shape, number] {
  s.tube(GOLD, [[0, -0.1, 0], [-0.24, 0.12, 0], [-0.27, 0.36, 0], [0, 0.5, 0], [0.27, 0.36, 0], [0.24, 0.12, 0], [0, -0.1, 0]], 0.022, undefined, M);
  const p: V3 = [0, -0.24, 0],
    lie: V3 = [Math.PI / 2, 0, 0],
    k = 0x59b8d8,
    o = { roughness: 0.2, glow: 0.15 },
    flat = (sides: number) =>
      s.cyl(GOLD, 0.2, 0.2, 0.06, p, lie, M, sides).cyl(k, 0.14, 0.14, 0.1, p, lie, o, sides);
  if (/Yendor/.test(n))
    s.ring(GOLD, 0.2, 0.05, p, null, M).add(new THREE.OctahedronGeometry(0.16), 0xff5a3c, p, null, { glow: 0.9 });
  else if (n === 'spherical') s.ball(k, 0.17, p, o);
  else if (n === 'triangular') flat(3);
  else if (n === 'pyramidal') s.add(new THREE.ConeGeometry(0.2, 0.3, 4), k, p, [0, 0.6, 0], o);
  else if (n === 'square') flat(4);
  else if (n === 'cubical') s.box(k, [0.25, 0.25, 0.25], p, [0.4, 0.5, 0], o);
  else if (n === 'hexagonal') flat(6);
  else if (n === 'octagonal') flat(8);
  else if (n === 'perforated') s.ring(GOLD, 0.15, 0.06, p, null, M);
  else if (n === 'concave') s.ring(GOLD, 0.17, 0.05, p, null, M, Math.PI * 1.4);
  else if (n === 'oval') s.ball(GOLD, [0.15, 0.21, 0.05], p, M).ball(k, [0.1, 0.15, 0.08], p, o);
  else flat(24);
  return [s.lay(0), 0.52];
}

/* ---- narzędzia ---- */
const horn = (s: Shape, c: number, o?: Opts) =>
  s.tube(c, [[0.36, 0.3, 0], [0.24, 0.02, 0], [0, -0.14, 0], [-0.3, -0.12, 0], [-0.42, 0.0, 0]], 0.17, 0.03, o);
const stand = (s: Shape, c: number, y = 0) => s.cyl(c, 0.1, 0.17, 0.06, [0, y + 0.03, 0], null, M);
const flame = (s: Shape, p: V3, k = 1) =>
  s.ball(0xffb040, [0.035 * k, 0.075 * k, 0.035 * k], [p[0], p[1] + 0.06 * k, p[2]], { glow: 2.4 });
const bell = (s: Shape, c: number): [Shape, number] => [
  s
    .turn(c, [[0.3, 0], [0.27, 0.05], [0.2, 0.16], [0.17, 0.32], [0.1, 0.4], [0, 0.42]], undefined, null, M)
    .cyl(BROWN, 0.035, 0.045, 0.2, [0, 0.52, 0])
    .ball(shade(c, 0.6), 0.07, [0, 0.0, 0], M),
  0.5,
];
const TOOLS: Rule[] = [
  [
    /ice box/,
    s => [
      s
        .box(0xdfeef6, [0.7, 0.42, 0.46], [0, 0.21, 0])
        .box(0xb8d8ea, [0.74, 0.1, 0.5], [0, 0.45, 0])
        .box(STEEL, [0.12, 0.12, 0.04], [0, 0.38, 0.25], null, M)
        .box(0x9fd0ea, [0.04, 0.4, 0.47], [-0.25, 0.21, 0])
        .box(0x9fd0ea, [0.04, 0.4, 0.47], [0.25, 0.21, 0])
        .lean(0, 0.4),
      0.72,
    ],
  ],
  [
    /large box/,
    s => {
      s.box(0xa87344, [0.7, 0.44, 0.5], [0, 0.22, 0]).box(0x8a5a34, [0.75, 0.07, 0.55], [0, 0.47, 0]);
      for (const x of [-0.24, 0.24]) s.box(0x8a5a34, [0.07, 0.44, 0.53], [x, 0.22, 0]);
      return [s.lean(0, 0.4), 0.74];
    },
  ],
  [
    /lock pick/,
    s => {
      s.tube(STEEL, [[0, -0.4, 0], [0, 0.2, 0], [0.02, 0.36, 0], [0.11, 0.4, 0]], 0.022, undefined, M);
      s.tube(STEEL, [[0.2, -0.38, 0], [0.2, 0.1, 0], [0.24, 0.3, 0], [0.34, 0.24, 0]], 0.022, undefined, M);
      return [s.box(BLACK, [0.07, 0.24, 0.05], [0, -0.32, 0]).box(BLACK, [0.07, 0.24, 0.05], [0.2, -0.32, 0]).lay(), 0.48];
    },
  ],
  [
    /credit card/,
    s => [
      s
        .box(0x3f6fe0, [0.62, 0.4, 0.025])
        .box(BLACK, [0.62, 0.07, 0.03], [0, 0.11, 0])
        .box(GOLD, [0.12, 0.09, 0.035], [-0.18, -0.03, 0], null, M)
        .box(0xffffff, [0.4, 0.03, 0.03], [0.02, -0.13, 0])
        .lay(0.3),
      0.46,
    ],
  ],
  [
    /lantern/,
    s => {
      s.cyl(GOLD, 0.2, 0.23, 0.08, [0, 0.04, 0], null, M).cyl(0xffd88a, 0.15, 0.15, 0.3, [0, 0.23, 0], null, { opacity: 0.45, glow: 0.5 });
      for (let i = 0; i < 4; i++)
        s.cyl(GOLD, 0.018, 0.018, 0.32, [Math.cos(i * 1.57 + 0.78) * 0.17, 0.23, Math.sin(i * 1.57 + 0.78) * 0.17], null, M);
      flame(s, [0, 0.16, 0], 1.4).cyl(GOLD, 0.07, 0.21, 0.13, [0, 0.45, 0], null, M);
      return [s.ring(GOLD, 0.12, 0.018, [0, 0.52, 0], null, M, Math.PI), 0.56];
    },
  ],
  [
    /lamp/,
    s => [
      flame(
        s
          .turn(GOLD, [[0.13, 0], [0.13, 0.03], [0.06, 0.07], [0.22, 0.15], [0.24, 0.22], [0.15, 0.3], [0.05, 0.32], [0.04, 0.37], [0, 0.39]], undefined, null, M)
          .tube(GOLD, [[0.18, 0.18, 0], [0.33, 0.21, 0], [0.42, 0.32, 0]], 0.06, 0.03, M)
          .ring(GOLD, 0.1, 0.024, [-0.28, 0.21, 0], null, M),
        [0.43, 0.33, 0],
      ).lean(0, 0.35),
      0.56,
    ],
  ],
  [
    /camera/,
    s => [
      s
        .box(BLACK, [0.5, 0.32, 0.2], [0, 0.16, 0])
        .box(0xb8bcc6, [0.5, 0.07, 0.21], [0, 0.3, 0], null, M)
        .cyl(0x50545e, 0.13, 0.13, 0.14, [0, 0.15, 0.16], [Math.PI / 2, 0, 0], M)
        .cyl(0x6fc0ff, 0.09, 0.09, 0.02, [0, 0.15, 0.235], [Math.PI / 2, 0, 0], { glow: 0.4 })
        .box(0xf4f6ff, [0.13, 0.08, 0.05], [0.15, 0.39, 0.04], null, { glow: 0.6 })
        .cyl(RED, 0.035, 0.035, 0.04, [-0.17, 0.355, 0])
        .lean(-0.25, 0.3),
      0.46,
    ],
  ],
  [
    /mirror|looking glass/,
    s => [
      s
        .ring(GOLD, 0.24, 0.045, [0, 0.16, 0], null, M)
        .cyl(0xcfe8f8, 0.23, 0.23, 0.03, [0, 0.16, 0], [Math.PI / 2, 0, 0], { roughness: 0.08, metalness: 0.3, glow: 0.15 })
        .box(0xffffff, [0.03, 0.24, 0.045], [-0.05, 0.17, 0], [0, 0, -0.6], { glow: 0.5 })
        .cyl(GOLD, 0.035, 0.045, 0.34, [0, -0.27, 0], null, M)
        .lay(),
      0.54,
    ],
  ],
  [
    /crystal ball|glass orb/,
    s => [
      stand(s, GOLD)
        .ring(GOLD, 0.12, 0.03, [0, 0.08, 0], [Math.PI / 2, 0, 0], M)
        .ball(0x8fd8ff, 0.25, [0, 0.31, 0], { opacity: 0.6, roughness: 0.05, glow: 0.2 })
        .ball(0xe0a0ff, 0.1, [0, 0.31, 0], { glow: 1 })
        .ball(0xffffff, 0.035, [-0.08, 0.43, 0.14], { glow: 1.5 }),
      0.46,
    ],
  ],
  [
    /lenses/,
    s => {
      for (const x of [-0.2, 0.2])
        s.ring(BLACK, 0.15, 0.028, [x, 0, 0]).cyl(0xa8e4ff, 0.15, 0.15, 0.02, [x, 0, 0], [Math.PI / 2, 0, 0], { opacity: 0.6 });
      s.ring(BLACK, 0.06, 0.02, [0, 0.03, 0], null, {}, Math.PI);
      for (const x of [-0.35, 0.35]) s.tube(BLACK, [[x, 0.02, 0], [x * 1.05, 0.2, 0.02], [x * 0.9, 0.36, 0]], 0.02);
      return [s.lay(0), 0.5];
    },
  ],
  [
    /blindfold/,
    s => [
      s
        // prettier-ignore
        .cut(0x2f3350, [[-.36, .06], [-.2, .13], [0, .1], [.2, .13], [.36, .06], [.34, -.06], [.2, -.14], [.05, -.06], [-.05, -.06], [-.2, -.14], [-.34, -.06]], .05, {}, true)
        .tube(0x454b70, [[0.35, 0, 0], [0.48, 0.12, 0], [0.42, 0.3, 0]], 0.028, 0.015)
        .tube(0x454b70, [[-0.35, 0, 0], [-0.48, 0.12, 0], [-0.4, 0.32, 0]], 0.028, 0.015)
        .lay(0.15),
      0.52,
    ],
  ],
  [
    /towel/,
    (s, c) => [
      s
        .box(c, [0.6, 0.09, 0.42], [0, 0.045, 0])
        .box(shade(c, 0.85), [0.58, 0.09, 0.4], [0, 0.135, 0])
        .box(c, [0.56, 0.08, 0.38], [0, 0.22, 0])
        .box(0xffffff, [0.05, 0.27, 0.43], [0.2, 0.13, 0])
        .box(0xffffff, [0.05, 0.27, 0.43], [-0.2, 0.13, 0])
        .lean(0, 0.4),
      0.52,
    ],
  ],
  [
    /saddle/,
    s => [
      s
        .add(new THREE.CylinderGeometry(0.3, 0.3, 0.5, 20, 1, false, -Math.PI / 2, Math.PI), BROWN, [0, 0.12, 0], [-Math.PI / 2, 0, 0])
        .ball(shade(BROWN, 1.3), [0.2, 0.06, 0.2], [0, 0.42, 0])
        .ball(shade(BROWN, 0.7), [0.18, 0.12, 0.05], [0, 0.46, -0.23])
        .cyl(shade(BROWN, 0.7), 0.04, 0.05, 0.16, [0, 0.47, 0.22])
        .cyl(shade(BROWN, 0.6), 0.015, 0.015, 0.2, [0.31, 0.06, 0.05])
        .ring(STEEL, 0.07, 0.02, [0.31, -0.08, 0.05], [0, Math.PI / 2, 0], M)
        .lean(0, 0.7),
      0.6,
    ],
  ],
  [/leash/, s => [s.tube(RED, spiral(1.6, 0.16, 0.28, [[0.42, 0.3, 0]]), 0.03).ring(STEEL, 0.07, 0.022, [0.47, 0.38, 0], null, M).lay(0), 0.5]],
  [
    /stethoscope/,
    s => [
      s
        .tube(BLACK, [[-0.17, 0.42, 0], [-0.17, 0.2, 0], [0, 0.02, 0], [0.17, 0.2, 0], [0.17, 0.42, 0]], 0.028)
        .tube(BLACK, [[0, 0.02, 0], [0.02, -0.18, 0], [0.18, -0.3, 0], [0.32, -0.2, 0]], 0.028)
        .cyl(SILVER, 0.12, 0.12, 0.07, [0.34, -0.1, 0], [Math.PI / 2, 0, 0], M)
        .cyl(0x6f7886, 0.08, 0.08, 0.08, [0.34, -0.1, 0], [Math.PI / 2, 0, 0], M)
        .ball(SILVER, 0.045, [-0.15, 0.45, 0], M)
        .ball(SILVER, 0.045, [0.15, 0.45, 0], M)
        .lay(0),
      0.52,
    ],
  ],
  [
    /tinning kit/,
    s => [
      s
        .cyl(STEEL, 0.15, 0.15, 0.3, [-0.17, 0.15, 0], null, M)
        .cyl(0x4f7fd0, 0.153, 0.153, 0.16, [-0.17, 0.15, 0])
        .cyl(STEEL, 0.15, 0.15, 0.18, [0.18, 0.09, 0.08], null, M)
        .cyl(SILVER, 0.16, 0.16, 0.025, [0.2, 0.21, 0.06], [0.25, 0, -0.2], M)
        .cyl(BLACK, 0.02, 0.02, 0.2, [-0.17, 0.36, 0])
        .ball(RED, 0.045, [-0.17, 0.46, 0]),
      0.5,
    ],
  ],
  [
    /tin opener/,
    s => [
      s
        .cyl(RED, 0.045, 0.045, 0.5, [0, -0.14, 0])
        // prettier-ignore
        .cut(STEEL, [[-.05, .1], [.05, .1], [.07, .26], [.24, .3], [.28, .2], [.33, .34], [.2, .42], [-.03, .36]], .035, M)
        .ring(STEEL, 0.05, 0.02, [0, -0.43, 0], null, M)
        .lay(),
      0.46,
    ],
  ],
  [
    /can of grease/,
    s => [
      s
        .cyl(0xd9a93a, 0.2, 0.2, 0.32, [0, 0.16, 0], null, { metalness: 0.4, roughness: 0.4 })
        .cyl(BLACK, 0.203, 0.203, 0.12, [0, 0.16, 0])
        .cyl(STEEL, 0.03, 0.19, 0.12, [0, 0.38, 0], null, M)
        .tube(STEEL, [[0, 0.42, 0], [0.06, 0.54, 0], [0.24, 0.62, 0]], 0.03, 0.014, M),
      0.46,
    ],
  ],
  [
    /figurine/,
    s => [
      s
        .cyl(0x6f6a62, 0.17, 0.19, 0.07, [0, 0.035, 0])
        .cyl(0xd6cbb4, 0.07, 0.13, 0.26, [0, 0.2, 0])
        .ball(0xd6cbb4, 0.09, [0, 0.41, 0])
        .cyl(0xd6cbb4, 0.028, 0.028, 0.22, [0.12, 0.31, 0], [0, 0, 0.9])
        .cyl(0xd6cbb4, 0.028, 0.028, 0.22, [-0.12, 0.27, 0], [0, 0, 0.6])
        .cyl(0xd6cbb4, 0, 0.03, 0.09, [0.05, 0.51, 0], [0, 0, -0.3])
        .cyl(0xd6cbb4, 0, 0.03, 0.09, [-0.05, 0.51, 0], [0, 0, 0.3]),
      0.46,
    ],
  ],
  [
    /magic marker/,
    s => [
      s
        .cyl(RED, 0.07, 0.07, 0.5, [0, -0.06, 0])
        .cyl(0xffffff, 0.072, 0.072, 0.16, [0, -0.08, 0])
        .cyl(BLACK, 0.035, 0.07, 0.08, [0, 0.23, 0])
        .cyl(RED, 0.012, 0.03, 0.08, [0, 0.31, 0])
        .cyl(shade(RED, 0.6), 0.075, 0.075, 0.05, [0, -0.32, 0])
        .lay(),
      0.44,
    ],
  ],
  [
    /land mine/,
    s => [
      s
        .cyl(0x59633f, 0.33, 0.36, 0.13, [0, 0.065, 0])
        .cyl(0x454d32, 0.2, 0.22, 0.06, [0, 0.16, 0])
        .cyl(RED, 0.08, 0.08, 0.06, [0, 0.21, 0], null, { glow: 0.7 }),
      0.52,
    ],
  ],
  [
    /beartrap/,
    s => {
      s.ring(DARK, 0.32, 0.03, [0, 0.05, 0], [Math.PI / 2, 0, 0], M).cyl(STEEL, 0.1, 0.1, 0.03, [0, 0.06, 0], null, M);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        s.cyl(SILVER, 0, 0.045, 0.17, [Math.cos(a) * 0.31, 0.14, Math.sin(a) * 0.31], [Math.sin(a) * -0.3, 0, Math.cos(a) * 0.3], M, 6);
      }
      return [s.box(DARK, [0.86, 0.035, 0.07], [0, 0.03, 0], null, M).lean(0, 0.4), 0.6];
    },
  ],
  [
    /whistle/,
    // korpus z "groszkiem", ustnik i kółko
    s => [
      s
        .cyl(STEEL, 0.2, 0.2, 0.2, [-0.12, 0, 0], [Math.PI / 2, 0, 0], M, 28)
        .box(STEEL, [0.44, 0.15, 0.2], [0.17, 0.125, 0], null, M)
        .box(BLACK, [0.1, 0.06, 0.15], [0.06, 0.185, 0])
        .ball(RED, 0.05, [0.06, 0.17, 0])
        .cyl(shade(STEEL, 0.7), 0.13, 0.13, 0.215, [-0.12, 0, 0], [Math.PI / 2, 0, 0], M)
        .ring(GOLD, 0.075, 0.02, [-0.37, 0.03, 0], null, M)
        .lean(-0.45, 0.25, 0.1),
      0.42,
    ],
  ],
  [
    /flute/,
    s => {
      s.cyl(0xb98248, 0.05, 0.05, 0.9);
      for (const y of [-0.44, 0.16, 0.44]) s.cyl(GOLD, 0.058, 0.058, 0.04, [0, y, 0], null, M);
      for (let i = 0; i < 5; i++) s.ball(BLACK, [0.022, 0.026, 0.02], [0, -0.32 + i * 0.1, 0.045]);
      return [s.ball(BLACK, [0.03, 0.022, 0.02], [0, 0.3, 0.045]).lay(), 0.68];
    },
  ],
  [
    /bugle/,
    s => [
      s
        .tube(GOLD, [[-0.42, 0.06, 0], [-0.1, 0.06, 0], [0.18, 0.06, 0], [0.4, 0.06, 0]], 0.03, 0.05, M)
        .tube(GOLD, [[0.1, 0.06, 0.02], [0.2, -0.06, 0.02], [0, -0.14, 0.02], [-0.2, -0.06, 0.02], [-0.1, 0.05, 0.02]], 0.03, undefined, M)
        .turn(GOLD, [[0.05, 0], [0.08, 0.1], [0.19, 0.2]], [0.36, 0.06, 0], [0, 0, -Math.PI / 2], M)
        .cyl(SILVER, 0.055, 0.03, 0.07, [-0.45, 0.06, 0], [0, 0, Math.PI / 2], M)
        .lay(0.25),
      0.6,
    ],
  ],
  [
    /unicorn horn/,
    s => {
      s.cyl(0xf6f0e4, 0.008, 0.1, 0.9);
      const p: V3[] = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40,
          r = 0.1 * (1 - t) + 0.008;
        p.push([Math.cos(t * 26) * r, -0.45 + t * 0.88, Math.sin(t * 26) * r]);
      }
      return [s.tube(0xd8b8e8, p, 0.02, 0.006).lay(), 0.66];
    },
  ],
  [
    /horn/,
    s => [
      horn(s, BONE)
        .ring(GOLD, 0.17, 0.03, [0.36, 0.3, 0], [Math.PI / 2 + 0.4, 0.4, 0], M)
        .ball(GOLD, 0.045, [-0.43, 0.01, 0], M)
        .tube(BROWN, [[0.3, 0.12, 0.05], [0.0, 0.3, 0.02], [-0.32, -0.02, 0.05]], 0.014)
        .lay(0),
      0.58,
    ],
  ],
  [
    /harp/,
    s => {
      s.tube(0xb98248, [[-0.26, -0.4, 0], [0.12, -0.3, 0], [0.34, 0.1, 0]], 0.06, 0.045)
        .tube(GOLD, [[0.34, 0.1, 0], [0.2, 0.32, 0], [0, 0.3, 0], [-0.26, 0.46, 0]], 0.045, 0.045, M)
        .cyl(GOLD, 0.04, 0.05, 0.88, [-0.27, 0.03, 0], null, M);
      for (let i = 0; i < 5; i++) {
        const x = -0.16 + i * 0.09,
          a = -0.38 + i * i * 0.026,
          h = 0.36 - i * 0.015;
        s.cyl(0xffffff, 0.009, 0.009, h - a, [x, (a + h) / 2, 0], null, { glow: 0.3 });
      }
      return [s.lay(-0.1), 0.66];
    },
  ],
  [/silver bell|Bell of/, s => bell(s, SILVER)],
  [/bell/, s => bell(s, GOLD)],
  [
    /drum/,
    s => {
      s.cyl(0xa03a30, 0.28, 0.28, 0.36, [0, 0.18, 0]).cyl(BONE, 0.27, 0.27, 0.02, [0, 0.37, 0]);
      for (const y of [0.02, 0.35]) s.ring(GOLD, 0.285, 0.022, [0, y, 0], [Math.PI / 2, 0, 0], M);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        s.cyl(BONE, 0.01, 0.01, 0.36, [Math.cos(a) * 0.29, 0.18, Math.sin(a) * 0.29], [0, -a, i % 2 ? 0.0 : 0.0]);
      }
      for (const x of [-0.06, 0.08])
        s.cyl(WOOD, 0.018, 0.018, 0.5, [x, 0.42, 0.02], [Math.PI / 2, 0, x * 6]).ball(WOOD, 0.04, [x * 0.2 - x * 1.2, 0.42, -0.2]);
      return [s, 0.56];
    },
  ],
  [/pick-axe/, s => [pickHead(s, false).lay(), 0.72]],
  [
    /grappling hook/,
    s => {
      s.cyl(STEEL, 0.03, 0.03, 0.42, [0, 0.05, 0], null, M);
      for (const x of [-1, 1])
        s.tube(STEEL, [[0, 0.26, 0], [x * 0.16, 0.3, 0], [x * 0.27, 0.16, 0], [x * 0.24, 0.02, 0]], 0.036, 0.01, M);
      s.tube(STEEL, [[0, 0.26, 0], [0, 0.3, 0.14], [0, 0.16, 0.22], [0, 0.06, 0.2]], 0.036, 0.01, M);
      s.ring(STEEL, 0.05, 0.018, [0, -0.2, 0], null, M);
      return [s.tube(0xcaa977, [[0, -0.22, 0], [0.12, -0.34, 0], [-0.08, -0.42, 0], [0.1, -0.52, 0]], 0.025).lay(), 0.62];
    },
  ],
  [
    /andelabrum/,
    s => {
      stand(s, GOLD).cyl(GOLD, 0.03, 0.04, 0.4, [0, 0.24, 0], null, M);
      for (const x of [-0.26, 0, 0.26]) {
        if (x) s.tube(GOLD, [[0, 0.2, 0], [x * 0.7, 0.2, 0], [x, 0.3, 0], [x, 0.4, 0]], 0.026, undefined, M);
        s.cyl(GOLD, 0.06, 0.035, 0.05, [x, 0.42, 0], null, M).cyl(0xf6eedc, 0.035, 0.035, 0.16, [x, 0.52, 0]);
        flame(s, [x, 0.6, 0]);
      }
      return [s.lean(0, 0.35), 0.62];
    },
  ],
];

/* ---- jedzenie ---- */
const bottom = (s: Shape, c: number) => s.cyl(c, 0.34, 0.3, 0.04, [0, 0.02, 0]);
const tin = (s: Shape, c: number, h = 0.26) =>
  s
    .cyl(STEEL, 0.19, 0.19, h, [0, h / 2, 0], null, M)
    .cyl(c, 0.194, 0.194, h * 0.66, [0, h / 2, 0])
    .cyl(shade(STEEL, 0.8), 0.15, 0.15, 0.012, [0, h + 0.004, 0], null, M);
function sprig(s: Shape, c: number, flower?: number) {
  s.tube(shade(c, 0.7), [[0, -0.42, 0], [0.03, -0.1, 0], [0, 0.34, 0]], 0.022, 0.012);
  for (let i = 0; i < 5; i++) {
    const x = i % 2 ? 1 : -1;
    // prettier-ignore
    s.cut(c, [[0, 0], [x * .1, .1], [x * .28, .12], [x * .14, .0]], .02, {}, true, [0.01, -0.26 + i * 0.13, 0]);
  }
  if (flower) for (const [x, y] of [[0, 0.38], [0.07, 0.3], [-0.07, 0.28], [0.03, 0.2]]) s.ball(flower, 0.055, [x, y, 0.02]);
  return s;
}
const FOOD: Rule[] = [
  [
    /tripe/,
    s => [
      s
        .cut(0xd9a08c, [[-0.36, 0.1], [-0.16, 0.24], [0.1, 0.18], [0.34, 0.24], [0.36, -0.06], [0.14, -0.22], [-0.12, -0.14], [-0.34, -0.2]], 0.08, {}, true)
        .tube(0xb87462, [[-0.26, 0.06, 0.05], [-0.1, 0.1, 0.06], [0.06, 0, 0.06], [0.26, 0.1, 0.05]], 0.022)
        .tube(0xb87462, [[-0.24, -0.08, 0.05], [-0.04, -0.04, 0.06], [0.12, -0.12, 0.05]], 0.022)
        .lay(0.1),
      0.5,
    ],
  ],
  [/^egg/, s => [s.ball(0xf7efe0, [0.19, 0.25, 0.19], [0, 0.2, 0]).lean(0, 0, -0.5), 0.34]],
  [/meatball/, (s, _, n) => {
    s.ball(0x8a4a2c, 0.24, [0, 0.24, 0], { roughness: 0.9 });
    for (let i = 0; i < 7; i++) s.ball(0x6a3420, 0.05, [Math.sin(i * 2.4) * 0.2, 0.26 + 0.12 * Math.cos(i * 1.7), Math.cos(i * 2.4) * 0.19]);
    return [s, /enormous/.test(n) ? 0.8 : 0.3];
  }],
  [/meat stick/, s => [s.cyl(0x9a4a30, 0.07, 0.07, 0.5, [0, 0.1, 0]).ball(0x9a4a30, 0.07, [0, 0.35, 0]).ball(0x9a4a30, 0.07, [0, -0.15, 0]).cyl(0xd8b888, 0.02, 0.02, 0.3, [0, -0.32, 0]).lay(), 0.44]],
  [/meat ring/, s => [s.ring(0x9a4a30, 0.22, 0.08, [0, 0.08, 0], [Math.PI / 2, 0, 0], { roughness: 0.8 }), 0.4]],
  [
    /^glob/,
    (s, c) => [
      s
        .ball(c, [0.3, 0.17, 0.27], [0, 0.13, 0], { roughness: 0.15 })
        .ball(c, [0.16, 0.12, 0.16], [0.2, 0.08, 0.14], { roughness: 0.15 })
        .ball(c, [0.12, 0.08, 0.12], [-0.26, 0.06, 0.12], { roughness: 0.15 })
        .ball(0xffffff, 0.035, [-0.1, 0.27, 0.1], { glow: 0.8 }),
      0.46,
    ],
  ],
  [/kelp/, (s, c) => [s.tube(shade(c, 0.6), [[0, -0.45, 0], [0.08, -0.15, 0], [-0.06, 0.15, 0], [0.05, 0.46, 0]], 0.03, 0.015).cut(shade(c, 0.85), [[0.02, -0.4], [0.2, -0.2], [0.1, -0.02], [0.16, 0.14], [0.05, 0.28], [0.06, 0.46], [-0.06, 0.34], [-0.2, 0.2], [-0.08, 0.04], [-0.14, -0.16], [-0.04, -0.26]], 0.02, {}, true).lay(), 0.56]],
  [/eucalyptus/, (s, c) => [s.cut(c, [[0, -0.36], [0.13, -0.12], [0.1, 0.16], [-0.04, 0.42], [-0.12, 0.12], [-0.1, -0.16]], 0.025, {}, true).tube(0xc8e0a0, [[0, -0.48, 0.02], [0.02, 0, 0.025], [-0.03, 0.34, 0.02]], 0.014).lay(), 0.46]],
  [/apple/, s => [s.turn(0xd23a34, [[0, 0.05], [0.12, 0.0], [0.24, 0.12], [0.26, 0.26], [0.17, 0.38], [0.05, 0.37], [0, 0.32]], undefined, null, { roughness: 0.3 }).cyl(BROWN, 0.015, 0.02, 0.14, [0, 0.41, 0], [0, 0, -0.25]).cut(GREEN, [[0, 0], [0.1, 0.07], [0.2, 0.03], [0.1, -0.04]], 0.015, {}, true, [0.02, 0.44, 0]), 0.36]],
  [/orange/, s => [s.ball(0xf59a2c, 0.24, [0, 0.24, 0], { roughness: 0.8 }).cyl(GREEN, 0.05, 0.05, 0.02, [0, 0.475, 0], null, {}, 5).cut(GREEN, [[0, 0], [0.1, 0.07], [0.22, 0.02], [0.1, -0.05]], 0.015, {}, true, [0.02, 0.49, 0], [-0.6, 0, 0]), 0.36]],
  [/pear/, s => [s.turn(0xb8cf4a, [[0, 0], [0.16, 0.02], [0.23, 0.14], [0.2, 0.28], [0.11, 0.4], [0.08, 0.5], [0, 0.53]], undefined, null, { roughness: 0.4 }).cyl(BROWN, 0.014, 0.018, 0.13, [0.01, 0.58, 0], [0, 0, -0.3]), 0.42]],
  [/melon/, s => {
    s.ball(0x5cae4c, [0.34, 0.27, 0.27], [0, 0.27, 0]);
    for (let i = 0; i < 6; i++) s.ring(0x2f7a38, 0.272, 0.014, [0, 0.27, 0], [0, 0, 0]).g.children.at(-1)!.rotation.set((i * Math.PI) / 6, 0, 0);
    for (const m of s.g.children.slice(1)) m.scale.x = 1.25;
    return [s.lean(0, 0.4), 0.5];
  }],
  [/banana/, s => [s.tube(0xf6d43c, [[-0.3, 0.2, 0], [-0.2, -0.04, 0], [0.04, -0.14, 0], [0.28, -0.04, 0]], 0.09, 0.05).ball(0x6a4a22, 0.05, [0.3, -0.03, 0]).cyl(0x9a8a2a, 0.03, 0.06, 0.13, [-0.33, 0.27, 0], [0, 0, 0.35]).ball(0xf6d43c, 0.085, [-0.3, 0.2, 0]).lay(0), 0.46]],
  [/carrot/, s => { s.cyl(0xf08a2c, 0.11, 0.012, 0.6, [0, -0.08, 0]); for (const y of [0.1, 0, -0.12]) s.ring(0xc86a1c, 0.09 + y * 0.18, 0.008, [0, y, 0], [Math.PI / 2, 0, 0]); for (const r of [-0.4, 0, 0.4]) s.cyl(GREEN, 0.045, 0.015, 0.26, [-r * 0.28, 0.34, 0], [0, 0, r]); return [s.lay(), 0.5]; }],
  [/wolfsbane/, (s, c) => [sprig(s, c, 0x7a50c8).lay(-0.4), 0.52]],
  [/garlic/, s => { s.turn(0xf4eee0, [[0, 0], [0.14, 0.01], [0.22, 0.12], [0.18, 0.24], [0.06, 0.33], [0.035, 0.46], [0, 0.47]]); for (let i = 0; i < 6; i++) s.ball(0xe6d8d8, [0.06, 0.12, 0.06], [Math.cos(i * 1.05) * 0.16, 0.13, Math.sin(i * 1.05) * 0.16]); return [s, 0.36]; }],
  [/royal jelly/, s => [s.cyl(0xf6c23a, 0.17, 0.17, 0.28, [0, 0.15, 0], null, { opacity: 0.85, roughness: 0.1 }).cyl(0xe09a20, 0.15, 0.15, 0.2, [0, 0.13, 0]).cyl(BONE, 0.185, 0.185, 0.07, [0, 0.32, 0]).box(0xfff2c8, [0.2, 0.12, 0.02], [0, 0.14, 0.17]), 0.4]],
  [/cream pie/, s => { bottom(s, 0xc08a4a).cyl(0xd9a45c, 0.36, 0.3, 0.12, [0, 0.08, 0]).ball(0xfffaf0, [0.32, 0.13, 0.32], [0, 0.14, 0]); for (let i = 0; i < 7; i++) s.ball(0xffffff, 0.07, [Math.cos(i * 0.9) * 0.24, 0.2, Math.sin(i * 0.9) * 0.24]); return [s.ball(RED, 0.06, [0, 0.31, 0]), 0.52]; }],
  [/candy bar/, (s, c) => [s.box(0x5a3422, [0.32, 0.2, 0.07], [0.2, 0, 0]).box(c, [0.42, 0.23, 0.09], [-0.1, 0, 0]).box(0xffffff, [0.24, 0.07, 0.1], [-0.1, 0, 0]).box(0x44281a, [0.015, 0.21, 0.08], [0.22, 0, 0]).box(0xd8dce6, [0.06, 0.24, 0.05], [-0.33, 0, 0], null, M).lay(0.35), 0.46]],
  [/fortune cookie/, s => [s.ring(0xe8b45c, 0.18, 0.13, [0, 0.1, 0], [0, 0, 0], {}, Math.PI).box(0xffffff, [0.4, 0.015, 0.09], [0.22, 0.05, 0.12], [0, 0.3, 0.05]).lean(-0.3, 0.3), 0.42]],
  [/pancake/, s => { for (let i = 0; i < 4; i++) s.cyl(i % 2 ? 0xe2ab5c : 0xcf9040, 0.3, 0.3, 0.06, [0.02 * (i % 2), 0.04 + i * 0.068, 0]); return [s.box(0xffe27a, [0.11, 0.05, 0.11], [0, 0.31, 0], [0, 0.4, 0]).ball(0xa85a1c, [0.17, 0.02, 0.15], [0.04, 0.285, 0.05], { roughness: 0.1 }), 0.48]; }],
  [/lembas/, s => [s.cut(0x4f9a52, [[-0.36, -0.1], [-0.05, 0.34], [0.38, 0.12], [0.1, -0.34]], 0.03, {}, true).box(0xf4e2b0, [0.36, 0.36, 0.09], [0.02, 0.01, 0.05], [0, 0, 0.3]).box(0xd8bf80, [0.02, 0.34, 0.1], [0.02, 0.01, 0.05], [0, 0, 0.3]).box(0xd8bf80, [0.34, 0.02, 0.1], [0.02, 0.01, 0.05], [0, 0, 0.3]).lay(0), 0.48]],
  [/cram/, s => [s.box(0xb98a54, [0.4, 0.28, 0.1], [0, 0, 0]).box(0xa87844, [0.4, 0.28, 0.1], [0.06, 0.06, 0.11], [0, 0, 0.2]).ball(0x7a5228, 0.02, [-0.05, 0.1, 0.17]).ball(0x7a5228, 0.02, [0.12, 0.1, 0.17]).ball(0x7a5228, 0.02, [0.05, 0, 0.17]).lay(0.2), 0.46]],
  [/[KC]-ration/, (s, _, n) => [n[0] === 'K' ? s.box(0x8a7a4e, [0.46, 0.2, 0.3], [0, 0.1, 0]).box(0x5a5f38, [0.1, 0.21, 0.31], [0.1, 0.1, 0]).box(BONE, [0.16, 0.01, 0.12], [-0.1, 0.205, 0]).lean(0, 0.4) : tin(s, 0x5f6a3c, 0.32), 0.42]],
  [/^tin$/, s => [tin(s, 0xc8563c), 0.38]],
  [/slime mold/, s => { s.ball(0xc6d24a, [0.28, 0.12, 0.26], [0, 0.09, 0], { roughness: 0.25 }); for (let i = 0; i < 6; i++) s.cyl(0xa8b040, 0.018, 0.018, 0.16, [Math.cos(i) * 0.15, 0.24, Math.sin(i) * 0.15]).ball(0xe8a03a, 0.05, [Math.cos(i) * 0.15, 0.33, Math.sin(i) * 0.15]); return [s, 0.42]; }],
];

/* ---- różdżki, księgi, klejnoty, reszta ---- */
function wand(s: Shape, c: number, n: string): [Shape, number] {
  const wood = /balsa|maple|pine|redwood|oak|ebony/.test(n),
    k = n === 'ebony' ? 0x35302f : n === 'balsa' ? 0xdcc090 : n === 'pine' ? 0xc79a5c : n === 'copper' ? 0xd07a48 : c,
    o: Opts = wood ? {} : /glass|crystal/.test(n) ? GLASS : M,
    h = n === 'short' ? 0.55 : n === 'long' ? 1.05 : 0.8,
    t = h / 2;
  if (n === 'curved') s.tube(k, [[-0.08, -t, 0], [0.08, -0.1, 0], [-0.06, 0.15, 0], [0.1, t, 0]], 0.05, 0.03, o);
  else s.cyl(k, 0.032, 0.05, h, [0, 0, 0], null, o, n === 'hexagonal' ? 6 : 14);
  if (n === 'forked')
    s.cyl(k, 0.018, 0.03, 0.24, [0.07, t + 0.09, 0], [0, 0, -0.6], o).cyl(k, 0.018, 0.03, 0.24, [-0.07, t + 0.09, 0], [0, 0, 0.6], o);
  if (n === 'spiked') for (let i = 0; i < 6; i++) s.cyl(k, 0, 0.025, 0.12, [i % 2 ? 0.08 : -0.08, -0.1 + i * 0.08, 0], [0, 0, i % 2 ? -1.4 : 1.4], o);
  if (n === 'runed') for (let i = 0; i < 4; i++) s.box(0x7fe8ff, [0.05, 0.025, 0.1], [0, -0.02 + i * 0.1, 0], [0, 0, i % 2 ? 0.7 : -0.7], { glow: 1.2 });
  if (n === 'jeweled') for (let i = 0; i < 4; i++) s.ball([RED, 0x3f6fe0, GREEN, GOLD][i], 0.035, [0, i * 0.1, 0.04], { glow: 0.5 });
  s.cyl(BROWN, 0.06, 0.06, 0.2, [n === 'curved' ? -0.06 : 0, -t + 0.12, 0]).cyl(GOLD, 0.065, 0.065, 0.035, [n === 'curved' ? -0.03 : 0, -t + 0.23, 0], null, M);
  if (n !== 'forked') s.ball(new THREE.Color(k).lerp(new THREE.Color(0xffffff), 0.25).getHex(), 0.065, [n === 'curved' ? 0.1 : 0, t + 0.03, 0], { glow: 0.35 });
  return [s.lay(), n === 'short' ? 0.5 : 0.64];
}
function book(s: Shape, c: number, n: string): [Shape, number] {
  const thin = /thin|paperback|novel/.test(n),
    h = thin ? 0.07 : /thick/.test(n) ? 0.24 : 0.14,
    dead = /papyrus|Dead/.test(n),
    k = dead ? 0x4a3a2c : c;
  s.box(k, [0.46, 0.025, 0.62], [0, 0.0125, 0]).box(k, [0.46, 0.025, 0.62], [0, h + 0.025, 0]).box(shade(k, 0.75), [0.035, h + 0.05, 0.62], [-0.23, h / 2 + 0.02, 0]);
  s.box(0xf2e8cf, [0.41, h, 0.57], [0, h / 2 + 0.018, 0]);
  const y = h + 0.04;
  if (dead) s.ball(BONE, [0.09, 0.02, 0.1], [0, y, -0.03]).ball(BLACK, 0.025, [-0.035, y + 0.012, -0.02]).ball(BLACK, 0.025, [0.035, y + 0.012, -0.02]).box(BONE, [0.09, 0.02, 0.06], [0, y, 0.08]);
  else if (/paperback|novel/.test(n)) s.box(0xffffff, [0.3, 0.012, 0.1], [0, y, -0.16]).box(0xffd860, [0.22, 0.012, 0.22], [0, y, 0.08]);
  else {
    s.add(new THREE.OctahedronGeometry(0.1).scale(1, 0.25, 1.3), GOLD, [0, y, 0], null, { glow: 0.3 });
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.box(GOLD, [0.08, 0.035, 0.08], [x * 0.19, h + 0.026, z * 0.27], null, M);
    if (!thin) s.box(GOLD, [0.05, h * 0.8, 0.12], [0.235, h / 2 + 0.02, 0], null, M);
  }
  return [s.lean(0, 0.5), 0.52];
}
function gem(s: Shape, c: number, n: string): [Shape, number] {
  if (/^gray|luck|load|touch|flint|rock/.test(n)) {
    const k = n === 'flint' ? 0x4c4e58 : /rock/.test(n) ? 0x847e74 : 0x9ea2aa;
    s.add(new THREE.IcosahedronGeometry(0.26, 0).scale(1.2, 0.75, 1), k, [0, 0.18, 0], [0.3, 0.5, 0], { roughness: 0.9, flatShading: true });
    if (/rock/.test(n)) s.add(new THREE.IcosahedronGeometry(0.14, 0), shade(k, 0.85), [0.28, 0.1, 0.12], null, { flatShading: true });
    return [s, 0.36];
  }
  const o: Opts = { roughness: 0.08, metalness: 0.1, glow: c === PAL[15] ? 0 : 0.18, flatShading: true };
  if (/worthless/.test(n)) return [s.cut(c, [[-0.2, -0.24], [0.16, -0.2], [0.24, 0.12], [-0.04, 0.3]], 0.07, { ...o, opacity: 0.8 }).lay(0), 0.32];
  const k = c === PAL[0] ? 0x2c2c38 : c === PAL[15] ? 0xc4d4e8 : c;
  s.cyl(k, 0.17, 0.28, 0.12, [0, 0.36, 0], null, o, 8).cyl(k, 0.28, 0, 0.3, [0, 0.15, 0], null, o, 8);
  return [s.ball(0xffffff, 0.022, [-0.1, 0.42, 0.1], { glow: 1.5 }).lean(0.35, 0.2), 0.36];
}
const MAIL: Rule[] = [
  [
    /^(mail|stamped)$/,
    s => [s.box(0xf6efdc, [0.62, 0.42, 0.03]).cut(0xe0d4b8, [[-0.3, 0.2], [0.3, 0.2], [0, -0.04]], 0.035).ball(RED, [0.06, 0.06, 0.035], [0, -0.03, 0.02]).lay(0.25), 0.48],
  ],
];
const OTHER: Record<number, (s: Shape, c: number, n: string) => Built> = {
  14: (s, _, n) => {
    if (!/statue/.test(n)) return null;
    const k = 0x9a9c9f;
    return [
      s
        .box(0x7c7e82, [0.5, 0.14, 0.5], [0, 0.07, 0])
        .cyl(k, 0.12, 0.2, 0.42, [0, 0.35, 0])
        .cyl(k, 0.19, 0.13, 0.16, [0, 0.6, 0])
        .ball(k, 0.12, [0, 0.8, 0])
        .cyl(k, 0.04, 0.04, 0.36, [0.21, 0.5, 0.02], [0, 0, 0.2])
        .cyl(k, 0.04, 0.04, 0.36, [-0.21, 0.5, 0.02], [0, 0, -0.2]),
      0.85,
    ];
  },
  15: s => [
    s
      .ball(0x474b55, 0.28, [0, 0.28, 0], M)
      .ring(STEEL, 0.08, 0.025, [0, 0.6, 0], null, M)
      .ring(STEEL, 0.08, 0.025, [0.12, 0.62, 0], [Math.PI / 2, 0, 0], M),
    0.6,
  ],
  17: (s, _, n) => {
    const c = /blind/.test(n) ? 0x7a58c8 : 0x7fd23a,
      o = { glow: 0.35, roughness: 0.1 };
    s.ball(c, [0.26, 0.05, 0.22], [0, 0.04, 0], o);
    for (const [x, z, r] of [[0.3, 0.1, 0.08], [-0.28, 0.16, 0.07], [0.1, -0.3, 0.07], [-0.2, -0.22, 0.05], [0.05, 0.3, 0.06]]) s.ball(c, [r, 0.04, r], [x, 0.035, z], o);
    return [s, 0.5];
  },
};

/** Kolor klasy "metal" jest w silniku turkusowy (CLR_CYAN), więc żelazo dostaje tu stal. */
export function shape(cls: number, n: string, ci: number): [THREE.Object3D, number] | null {
  let c = PAL[ci & 15];
  if ((ci & 15) === 6 && cls < 14 && cls !== 8 && cls !== 10) c = STEEL;
  const by = (l: Rule[]): Built => l.find(([r]) => r.test(n))?.[1](new Shape(), c, n) ?? null;
  const r =
    cls === 2 ? by(WEAPONS)
    : cls === 3 ? by(ARMOR)
    : cls === 4 ? jewelRing(new Shape(), c, n)
    : cls === 5 ? amulet(new Shape(), c, n)
    : cls === 6 ? by(TOOLS)
    : cls === 7 ? by(FOOD)
    : cls === 9 ? by(MAIL)
    : cls === 10 ? book(new Shape(), c, n)
    : cls === 11 ? wand(new Shape(), c, n)
    : cls === 13 ? gem(new Shape(), c, n)
    : (OTHER[cls]?.(new Shape(), c, n) ?? null); // prettier-ignore
  return r && [r[0].g, r[1]];
}
