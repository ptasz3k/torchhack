// Gotowe modele CC0 (KayKit, Quaternius): wczytywanie na żądanie i dobór do nazw z NetHacka.
import { shape } from './shapes.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { PAL } from './models.js';
import { isMesh, type InvItem } from './types.js';

type Std = THREE.MeshStandardMaterial;
type Clips = Record<string, THREE.AnimationClip>;
/** Wczytany plik: scena, klipy i wymiary w pozycji spoczynkowej. */
interface Template {
  s: THREE.Object3D;
  clips: Clips;
  box: THREE.Box3;
}
interface Paint {
  /** kolor stroju i jak mocno go nałożyć */
  t?: number;
  ta?: number;
  skin?: number;
  /** krycie, metaliczność, świecenie */
  op?: number;
  metal?: boolean;
  glow?: number;
  /** barw wszystko, także szarości */
  all?: boolean;
}
/** Przepis na postać: plik, rozmiar, barwy i to, co trzyma. */
export interface Spec extends Paint {
  m: string;
  /** wysokość albo długość w polach */
  h?: number;
  len?: number;
  wide?: number;
  /** części modelu do ukrycia */
  off?: RegExp | null;
  /** prawa i lewa ręka */
  r?: string | null;
  l?: string;
  /** wysokość lotu */
  fly?: number;
  extra?: (g: THREE.Group) => void;
  /** centaur: tułów tej postaci zamiast szyi konia */
  rider?: Spec;
  /** wierzchowiec: jeździec siedzi w siodle, a szyja zostaje */
  saddle?: boolean;
  key?: string;
}
/** Odtwarzane klipy postaci. */
export interface Rig {
  mixer: THREE.AnimationMixer;
  act: Record<string, THREE.AnimationAction>;
  cur: string;
  one?: THREE.AnimationAction | null;
  /** nazwa ostatniego klipu jednorazowego */
  move?: string;
  until?: number;
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), // modele pakuje models/pack.mjs
  temps = new Map<string, Template | null>();
const listeners = new Set<(n: string) => void>();
/** Woła f, gdy wczyta się model n. */
export const onLoad = (f: (n: string) => void) => listeners.add(f);
const load = (n: string) => loader.loadAsync(`./models/${n}.glb`);
type Parts = Map<string, THREE.Object3D>;
let items: Parts | null = null,
  kit: Parts | null = null;
const index = (g: { scene: THREE.Object3D }) => {
  const m: Parts = new Map();
  g.scene.updateMatrixWorld(true);
  for (const c of g.scene.children) m.set(c.name, c);
  return m;
};
export const ready = Promise.allSettled([
  load('items').then(g => {
    items = index(g);
  }),
  load('dungeon').then(g => {
    kit = index(g);
  }),
]).then(r => {
  for (const x of r) if (x.status === 'rejected') console.warn('Modele:', x.reason.message);
});
/** Ciosy wspólne dla postaci o szkielecie KayKit; każdy zależy od broni. */
const moves: Clips = {};
load('moves')
  .then(g => {
    for (const c of g.animations) moves[c.name] = c;
  })
  .catch(e => console.warn('Ciosy:', e.message));
/** Cios bronią w ręce modelu (nazwa klipu z moves.glb); kick = kopniak. */
export function moveFor(g: THREE.Object3D | undefined, kick = false) {
  const w: string = (g?.userData.rider ?? g)?.userData.arm ?? '';
  if (kick) return 'kick';
  if (!w) return 'punch';
  const two = /2handed|staff|scythe/.test(w) ? '2' : '';
  return (/spear|dagger/.test(w) ? 'thrust' : /sword|scythe/.test(w) ? 'slash' : 'smash') + two;
}
export const kitPart = (n: string) => kit?.get(n);
export const itemNames = () => (items ? [...items.keys()] : []);

/** Skleja kawałki jednej siatki o tym samym materiale; smok ma ich 107, a każdy to osobne rysowanie. */
function join(s: THREE.Object3D) {
  const groups = new Map<string, THREE.SkinnedMesh[]>();
  s.traverse(o => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh || Array.isArray(m.material) || Object.keys(m.geometry.morphAttributes).length || m.children.length) return;
    const a = m.geometry.attributes,
      kind = Object.keys(a)
        .sort()
        .map(n => n + a[n].itemSize + a[n].normalized + a[n].array.constructor.name),
      k = [m.parent!.uuid, m.material.uuid, m.skeleton.uuid, !!m.geometry.index, m.bindMatrix.elements, m.matrix.elements, kind].join();
    groups.set(k, [...(groups.get(k) ?? []), m]);
  });
  for (const [first, ...rest] of groups.values()) {
    if (!rest.length) continue;
    const g = mergeGeometries([first, ...rest].map(m => m.geometry));
    if (!g) continue;
    first.geometry = g;
    for (const m of rest) m.removeFromParent();
  }
}
const box = new THREE.Box3(),
  v = new THREE.Vector3();
export function template(n: string) {
  // null, dopóki się wczytuje
  const t = temps.get(n);
  if (t !== undefined) return t;
  temps.set(n, null);
  load(n)
    .then(g => {
      const s = g.scene,
        rm: THREE.Object3D[] = [];
      s.traverse(o => {
        if ((o as THREE.Light).isLight || (o as THREE.Camera).isCamera) rm.push(o);
        if (isMesh(o)) {
          o.castShadow = o.receiveShadow = true;
          o.frustumCulled = false;
          for (const m of [o.material].flat() as Std[]) {
            m.metalness = Math.min(m.metalness, 0.2);
            m.roughness = Math.max(0.55, m.roughness);
            m.side = THREE.FrontSide;
          }
        }
      });
      rm.forEach(o => o.removeFromParent());
      join(s);
      const clips: Clips = {};
      for (const c of g.animations) clips[c.name.replace(/_\d+$/, '')] ??= c;
      if (clips.idle) {
        const mx = new THREE.AnimationMixer(s);
        mx.clipAction(clips.idle).play();
        mx.update(0.01);
      }
      s.traverse(o => {
        if (GEAR.test(o.name)) o.visible = false;
      });
      s.updateMatrixWorld(true);
      box.makeEmpty();
      s.traverseVisible(o => {
        if (isMesh(o)) box.expandByObject(o, true);
      });
      temps.set(n, { s, clips, box: box.clone() });
      for (const f of listeners) f(n);
    })
    .catch(e => {
      console.warn('Model', n, e.message);
    });
  return null;
}
// broń wbudowana w postaci KayKit: chowamy, w ręce trafia to, co trzeba
const GEAR =
  /^(1H_|2H_|Knife|Throwable|Mug|Spellbook|Badge_Shield|Rectangle_Shield|Round_Shield|Spike_Shield|Barbarian_Round)/;

/* ---- barwienie ---- */
const mapCache = new Map<string, THREE.Texture>(),
  matCache = new Map<string, Std>();
function recolor(map: THREE.Texture, skin?: number, cloth?: number, amt = 1, all?: boolean) {
  // skóra i strój przebarwiane osobno; oczy, zęby i metal zostają
  const k = ['rc', map.uuid, skin, cloth, amt, all].join();
  const old = mapCache.get(k);
  if (old) return old;
  const im = map.image as ImageBitmap,
    c = document.createElement('canvas');
  c.width = Math.min(512, im.width);
  c.height = Math.min(512, im.height);
  const x = c.getContext('2d')!;
  x.drawImage(im, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height),
    p = d.data,
    lin = (h: number) => {
      const q = new THREE.Color(h);
      return [q.r, q.g, q.b].map(u => Math.sqrt(u) * 255);
    };
  const sk = skin === undefined ? null : lin(skin),
    cl = cloth === undefined ? null : lin(cloth);
  for (let i = 0; i < p.length; i += 4) {
    const R = p[i],
      G = p[i + 1],
      B = p[i + 2],
      mx = Math.max(R, G, B),
      mn = Math.min(R, G, B),
      l = (mx + mn) / 510,
      sat = mx ? (mx - mn) / mx : 0;
    const isSkin = R > 170 && R > G && G > B && G / R > 0.6 && G / R < 0.88 && B / R > 0.4 && B / R < 0.8;
    const to = isSkin ? sk : cl && l > 0.09 && (all || sat > 0.22) ? cl : null;
    if (!to) continue;
    const a = isSkin ? 1 : amt,
      f = isSkin ? l / 0.74 : 0.35 + l * 1.25;
    for (let q = 0; q < 3; q++) p[i + q] = Math.min(255, p[i + q] * (1 - a) + to[q] * f * a);
  }
  x.putImageData(d, 0, 0);
  const nt = new THREE.CanvasTexture(c);
  nt.colorSpace = map.colorSpace;
  nt.flipY = map.flipY;
  nt.wrapS = map.wrapS;
  nt.wrapT = map.wrapT;
  nt.channel = map.channel;
  mapCache.set(k, nt);
  return nt;
}
function dye(m: Std, o: Paint) {
  const k = m.uuid + [o.t, o.ta, o.skin, o.op, o.metal, o.glow, o.all].join(),
    old = matCache.get(k);
  if (old) return old;
  const n = m.clone(),
    a = o.ta ?? 0.75;
  if (o.t !== undefined) {
    const t = new THREE.Color(o.t);
    if (!n.map) {
      const l = 0.2126 * n.color.r + 0.7152 * n.color.g + 0.0722 * n.color.b;
      n.color.lerp(t.multiplyScalar(0.35 + l * 1.7), a);
    }
  }
  if (n.map && (o.skin !== undefined || o.t !== undefined)) n.map = recolor(n.map, o.skin, o.t, a, o.all);
  if (o.metal) {
    n.metalness = 0.6;
    n.roughness = 0.38;
  }
  if (o.op) {
    n.transparent = true;
    n.opacity = o.op;
  }
  if (o.glow) {
    n.emissive = new THREE.Color(o.t ?? 0xffffff);
    n.emissiveIntensity = o.glow;
  }
  matCache.set(k, n);
  return n;
}
const paint = (g: THREE.Object3D, o: Paint) => {
  if (o.t !== undefined || o.skin !== undefined || o.op || o.metal || o.glow)
    g.traverse(x => {
      if (isMesh(x))
        x.material = Array.isArray(x.material) ? x.material.map(m => dye(m as Std, o)) : dye(x.material as Std, o);
    });
};

/* ---- postacie ---- */
/** Model, na który czeka przepis. */
export const missing = (o: Spec) => (o.rider && template(o.m) ? o.rider.m : o.m);
/** Postać według przepisu; null, dopóki model się wczytuje. */
export function creature(o: Spec) {
  const T = template(o.m);
  const rider = o.rider && creature(o.rider);
  if (!T || rider === null) return null;
  const s = skClone(T.s),
    g = new THREE.Group(),
    sz = T.box.getSize(v).clone(),
    k = o.len ? o.len / Math.max(sz.x, sz.z) : (o.h ?? 1) / sz.y;
  s.traverse(x => {
    if (o.off?.test(x.name)) x.visible = false;
  });
  paint(s, o);
  s.scale.multiply(new THREE.Vector3(o.wide || 1, 1, o.wide || 1));
  const hold = new THREE.Group();
  hold.scale.setScalar(k);
  hold.position.y = -T.box.min.y * k + (o.fly || 0);
  hold.add(s);
  g.add(hold);
  for (const [side, it] of [
    ['handslotr', o.r],
    ['handslotl', o.l],
  ] as const) {
    const b = s.getObjectByName(side),
      w = b && it && held(it);
    if (b && w) b.add(w);
    if (b) g.userData.hands = true;
    if (b && side === 'handslotr') {
      g.userData.arm = it ?? '';
      g.userData.blade = w;
    }
  }
  const mixer = new THREE.AnimationMixer(s),
    act: Rig['act'] = {};
  for (const c in T.clips) act[c] = mixer.clipAction(T.clips[c]);
  if (act.idle) {
    act.idle.play();
    act.idle.time = Math.random() * 2;
  }
  for (const c of ['attack', 'hit', 'death', 'cast', 'shoot'])
    if (act[c]) {
      act[c].setLoop(THREE.LoopOnce, 1);
      act[c].clampWhenFinished = c === 'death';
    }
  mixer.update(0.01);
  g.userData.rig = { mixer, act, cur: 'idle' } satisfies Rig;
  g.userData.top = sz.y * k + (o.fly || 0);
  o.extra?.(g);
  if (rider) {
    if (o.saddle) rider.position.set(0, sz.y * k * 0.34 + (o.fly || 0), -0.04);
    else {
      s.getObjectByName('Neck1')?.scale.setScalar(0.001);
      rider.position.set(0, 0.2, 0.26);
    }
    g.add(rider);
    g.userData.rider = rider;
    g.userData.top = rider.userData.top + rider.position.y;
  }
  return g;
}
export function play(g: THREE.Object3D, name: string, len?: number) {
  // klip jednorazowy, potem powrót do bezczynności
  if (g.userData.rider) {
    if (name === 'death') return false; // obie części mają upaść razem
    play(g.userData.rider, name, len);
  }
  const r: Rig | undefined = g.userData.rig;
  if (r && !r.act[name] && moves[name] && g.userData.hands) {
    const a = (r.act[name] = r.mixer.clipAction(moves[name]));
    a.setLoop(THREE.LoopOnce, 1);
  }
  const a = r?.act[name];
  if (!r || !a) return false;
  a.reset();
  a.timeScale = len ? a.getClip().duration / len : 1;
  a.setEffectiveWeight(1).fadeIn(0.06).play();
  if (r.one && r.one !== a) r.one.fadeOut(0.06);
  r.one = a;
  r.move = name;
  r.until = performance.now() + (len || a.getClip().duration) * 1000;
  return true;
}
export function animate(g: THREE.Object3D, dt: number, moving: boolean, now: number) {
  const r: Rig | undefined = g.userData.rig;
  if (!r) return;
  if (g.userData.rider) animate(g.userData.rider, dt, false, now);
  if (r.one && now > (r.until ?? 0) && r.one !== r.act.death) {
    r.one.fadeOut(0.12);
    r.one = null;
  }
  const want = moving && r.act.walk ? 'walk' : 'idle';
  if (want !== r.cur && r.act[want]) {
    r.act[want].reset().fadeIn(0.1).play();
    r.act[r.cur]?.fadeOut(0.14);
    r.cur = want;
  }
  r.mixer.update(dt);
}

const FORE: Record<string, number> = { w_spear: 0.45, w_scythe: 0.45, w_bow_wooden: 0.5, w_bow_golden: 0.5 };
export function held(n: string) {
  const src = items?.get(n);
  if (!src) return null;
  const g = src.clone();
  if (n.startsWith('k_')) return g;
  box.setFromObject(src);
  const s = box.getSize(new THREE.Vector3()),
    L = Math.max(s.x, s.y, s.z),
    w = new THREE.Group(),
    want = /spear|scythe/.test(n) ? 2.1 : /bow/.test(n) ? 1.5 : /shield/.test(n) ? 0.95 : 1.15;
  if (s.y < L) {
    if (s.x === L) g.rotation.z = Math.PI / 2;
    else g.rotation.x = -Math.PI / 2;
  }
  w.add(g);
  w.updateMatrixWorld(true);
  box.setFromObject(w);
  const c = box.getCenter(new THREE.Vector3());
  g.position.set(-c.x, -box.min.y - L * (FORE[n] ?? (/shield/.test(n) ? 0.5 : 0.16)), -c.z);
  w.scale.setScalar(want / L);
  return w;
}

const CAPE = /_(Cape|Cloak)$/,
  BARE = /_(Hat|Helmet|Cape)$/;
/** Skręcony róg; początek układu jest u nasady. */
const HORN = (() => {
  const g = new THREE.ConeGeometry(0.021, 0.27, 5, 14).translate(0, 0.135, 0),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = p.getY(i) * 26,
      x = p.getX(i),
      z = p.getZ(i);
    p.setX(i, x * Math.cos(a) - z * Math.sin(a));
    p.setZ(i, x * Math.sin(a) + z * Math.cos(a));
  }
  g.computeVertexNormals();
  return g;
})();
/** Róg jednorożca na czole; należy do kości głowy, więc rusza się razem z nią. */
const horn = (c: number) => (g: THREE.Object3D) => {
  const bone = g.getObjectByName('Head'),
    { mixer, act }: Rig = g.userData.rig;
  if (!bone) return;
  const m = new THREE.Mesh(HORN, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.3, roughness: 0.4, flatShading: true }));
  m.castShadow = true;
  // miejsce na czole zmierzone na początku ruchu, a zwierzę stoi w losowej jego chwili
  const t = act.idle?.time ?? 0;
  if (act.idle) act.idle.time = 0;
  mixer.update(0);
  m.position.set(0.004, 0.86, 0.525);
  m.rotation.x = 0.65;
  g.add(m);
  g.updateMatrixWorld(true);
  bone.attach(m);
  if (act.idle) act.idle.time = t;
  mixer.update(0);
};
const HAIR = new THREE.MeshStandardMaterial({ color: 0xd98f22, roughness: 0.85, flatShading: true }),
  GOLD = new THREE.MeshStandardMaterial({ color: 0xf0c050, metalness: 0.5, roughness: 0.35 }),
  FEATHER = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.7, side: THREE.DoubleSide }),
  BALL = new THREE.IcosahedronGeometry(1, 1),
  CAP = new THREE.SphereGeometry(1, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.52),
  RING = new THREE.TorusGeometry(1, 0.045, 8, 32);
/** Walkiria: jasne włosy z warkoczami i skrzydlata opaska; pod hełmem widać same warkocze. */
const braids = (g: THREE.Group) => {
  const bone = g.getObjectByName('head'),
    head = g.getObjectByName('Knight_Head');
  if (!bone || !head) return;
  g.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(head, true).applyMatrix4(bone.matrixWorld.clone().invert()),
    c = b.getCenter(new THREE.Vector3()),
    s = b.getSize(new THREE.Vector3()).multiplyScalar(0.5),
    put = (geo: THREE.BufferGeometry, m: THREE.Material, p: number[], size: number[], rot: number[] = [0, 0, 0]) => {
      const e = new THREE.Mesh(geo, m);
      e.position.set(c.x + p[0] * s.x, c.y + p[1] * s.y, c.z + p[2] * s.z);
      e.scale.set(size[0] * s.x, size[1] * s.y, size[2] * s.z);
      e.rotation.set(rot[0], rot[1], rot[2]);
      e.castShadow = true;
      bone.add(e);
    };
  for (const x of [-1, 1])
    for (let i = 0; i < 6; i++) put(BALL, i === 5 ? GOLD : HAIR, [x * (0.86 - i * 0.03), -0.35 - i * 0.27, 0.12 + i * 0.09], [0.2 - i * 0.014, 0.19, 0.2 - i * 0.014]);
  if (g.getObjectByName('Knight_Helmet')?.visible) return;
  put(CAP, HAIR, [0, 0.1, -0.04], [1.16, 1.12, 1.18], [-0.42, 0, 0]); // czubek, z czołem na wierzchu
  // tył głowy: pasma, a z nich warkocz na plecach
  for (const x of [-2, -1, 0, 1, 2]) put(BALL, HAIR, [x * 0.36, -0.24, -0.78 + Math.abs(x) * 0.2], [0.34, 0.78, 0.34], [0.15, 0, x * -0.1]);
  for (let i = 0; i < 6; i++) put(BALL, i === 5 ? GOLD : HAIR, [0, -0.95 - i * 0.27, -1 - i * 0.02], [0.27 - i * 0.02, 0.21, 0.24 - i * 0.02]);
  put(RING, GOLD, [0, 0.36, 0.02], [1.13, 1.15, 1.1], [Math.PI / 2 - 0.12, 0, 0]);
  const w = new THREE.Shape();
  w.moveTo(0, 0);
  w.quadraticCurveTo(-0.15, 0.7, -0.75, 1.0);
  w.quadraticCurveTo(-0.5, 0.7, -0.62, 0.58);
  w.quadraticCurveTo(-0.36, 0.46, -0.45, 0.26);
  w.quadraticCurveTo(-0.2, 0.2, 0, 0);
  const wing = new THREE.ShapeGeometry(w);
  for (const x of [-1, 1]) put(wing, FEATHER, [x * 1.14, 0.3, 0.1], [0.95, 0.95, 0.95], [0, -Math.PI / 2 - x * 0.35, 0]);
};
const wings = (g: THREE.Group) => {
  const mt = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff2c0,
    emissiveIntensity: 0.35,
    side: THREE.DoubleSide,
  });
  for (const sx of [1, -1]) {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.quadraticCurveTo(0.35, 0.45, 0.62, 0.38);
    sh.quadraticCurveTo(0.5, 0.05, 0.42, -0.1);
    sh.quadraticCurveTo(0.2, -0.02, 0, -0.16);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), mt);
    m.scale.x = sx;
    m.position.set(0.04 * sx, 0.62, -0.16);
    m.rotation.y = 0.35 * sx;
    m.castShadow = true;
    g.add(m);
  }
  const h = new THREE.Mesh(
    new THREE.TorusGeometry(0.13, 0.018, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0xffe070, emissive: 0xffd040, emissiveIntensity: 2 }),
  );
  h.rotation.x = Math.PI / 2;
  h.position.y = 1.2;
  g.add(h);
};

// [wzorzec nazwy, przepis]; c = kolor potwora z NetHacka. Pierwsze trafienie wygrywa, brak = model proceduralny
type Rule = [RegExp, (c: { c: number; n: string }) => Spec | null];
const R: Record<string, Rule[]> = {
  d: [
    [/jackal/, () => ({ m: 'fox', h: 0.42, t: 0xb08a50, ta: 0.5 })],
    [/fox/, () => ({ m: 'fox', h: 0.46 })],
    [/coyote/, () => ({ m: 'wolf', h: 0.48, t: 0xa88a60, ta: 0.6 })],
    [/little dog|dingo/, () => ({ m: 'shibainu', h: 0.46 })],
    [/large dog/, () => ({ m: 'husky', h: 0.72 })],
    [/dog$/, () => ({ m: 'husky', h: 0.58 })],
    [/winter wolf/, c => ({ m: 'wolf', h: /cub/.test(c.n) ? 0.45 : 0.72, t: 0xd8f0ff, ta: 0.8 })],
    [/warg/, () => ({ m: 'wolf', h: 0.82, t: 0x4a3a30, ta: 0.6 })],
    [/hell/, () => ({ m: 'wolf', h: 0.75, t: 0xd83018, ta: 0.75 })],
    [/./, () => ({ m: 'wolf', h: 0.6 })],
  ],
  u: [
    [
      /unicorn/,
      c => ({
        m: 'horse_white',
        h: 0.95,
        t: /black/.test(c.n) ? 0x25252e : /gray/.test(c.n) ? 0x8a8f9a : 0xffffff,
        ta: 0.75,
        extra: horn(0xffe9a8),
      }),
    ],
    [/pony/, () => ({ m: 'donkey', h: 0.68, t: 0x9a6a3c, ta: 0.5 })],
    [/warhorse/, () => ({ m: 'horse', h: 1.08, t: 0x3c3036, ta: 0.5 })],
    [/./, () => ({ m: 'horse', h: 0.95 })],
  ],
  q: [
    [/mumak|titanothere|baluchi|mastodon/, c => ({ m: 'triceratops', len: 1.35, t: c.c, ta: 0.7 })],
    [/leocrotta|gnu/, c => ({ m: 'stag', h: 0.95, t: c.c, ta: 0.5 })],
    [/./, c => ({ m: 'bull', len: 1.1, t: c.c, ta: 0.5 })],
  ],
  r: [
    [/giant|were|wood/, c => ({ m: 'rat', len: 0.95, t: c.c, ta: 0.45 })],
    [/./, c => ({ m: 'rat', len: 0.72, t: c.c, ta: 0.4 })],
  ],
  s: [
    [/scorpion/, () => ({ m: 'c_crab', h: 0.5, t: 0xb03028, ta: 0.6 })],
    [/cave/, () => ({ m: 'spider', len: 0.5 })],
    [/giant/, () => ({ m: 'spider', len: 1.1, t: 0x8a3a9a, ta: 0.5 })],
    [/./, c => ({ m: 'spider', len: 0.72, t: c.c, ta: 0.5 })],
  ],
  c: [
    [/pyrolisk/, () => ({ m: 'q_chicken', h: 0.66, t: 0xe05028, ta: 0.6 })],
    [/./, c => ({ m: 'q_chicken', h: /chick/.test(c.n) ? 0.42 : 0.68, t: c.c, ta: 0.3 })],
  ],
  C: [
    [
      /centaur/,
      c => ({
        m: 'horse',
        h: 1.05,
        t: c.c,
        ta: 0.45,
        rider: { m: 'barbarian', h: 0.95, off: /_(Hat|Cape|LegLeft|LegRight)$/, r: 'w_bow_wooden' },
      }),
    ],
  ],
  U: [[/./, () => ({ m: 'q_alien', h: 1.25, t: 0x8a5a38, ta: 0.55 })]],
  R: [[/./, c => ({ m: 'q_dino', h: 0.85, t: c.c, ta: 0.6 })]],
  w: [[/./, c => ({ m: 'q_worm', h: /baby/.test(c.n) ? 0.6 : 1.1, t: c.c, ta: 0.8 })]],
  a: [[/bee$/, c => ({ m: 'wasp', h: /queen/.test(c.n) ? 0.7 : 0.48, fly: 0.22 })]],
  S: [
    [/cobra/, () => ({ m: 'snake_angry', h: 0.72, t: 0x3a6ac0, ta: 0.5 })],
    [/python|pit/, c => ({ m: 'snake', h: 0.75, t: c.c, ta: 0.6 })],
    [/./, c => ({ m: 'snake', h: 0.5, t: c.c, ta: 0.6 })],
  ],
  N: [[/./, c => ({ m: 'snake_angry', h: /hatch/.test(c.n) ? 0.6 : 1.1, t: c.c, ta: 0.75 })]],
  F: [[/./, c => ({ m: 'c_mushroom', h: 0.72, t: c.c, ta: 0.8 })]],
  b: [
    [/cube/, () => null],
    [/./, c => ({ m: 'o_slime', h: 0.42, t: c.c, ta: 0.9, op: 0.85 })],
  ],
  j: [[/./, c => ({ m: 'o_slime', h: 0.62, t: c.c, ta: 0.9, op: 0.8 })]],
  P: [[/./, c => ({ m: 'o_slime', h: 0.75, t: c.c, ta: 0.9 })]],
  B: [[/./, c => ({ m: 'c_bat', h: /giant|vampire/.test(c.n) ? 0.72 : 0.52, t: c.c, ta: 0.5, fly: 0.3 })]],
  D: [[/./, c => ({ m: 'o_dragon', h: /baby/.test(c.n) ? 0.75 : 1.45, t: c.c, ta: 0.85 })]],
  J: [[/./, c => ({ m: 'trex', h: 1.35, t: c.c, ta: 0.6 })]],
  Y: [
    [/owlbear/, () => ({ m: 'c_yeti', h: 1.2, t: 0x9a6a3c, ta: 0.7 })],
    [/yeti/, () => ({ m: 'q_yeti', h: 1.25 })],
    [/sasquatch/, () => ({ m: 'q_yeti', h: 1.35, t: 0x7a5038, ta: 0.75 })],
    [/./, c => ({ m: 'q_monkey', h: /monkey/.test(c.n) ? 0.65 : 1, t: c.c, ta: 0.6 })],
  ],
  z: [[/./, () => ({ m: 'q_yeti', h: 1.45, t: 0x9a6a4a, ta: 0.8 })]],
  ' ': [[/./, () => ({ m: 'c_ghost', h: 0.85, op: 0.6, fly: 0.12 })]],
  i: [
    [/^imp|tengu|quasit/, c => ({ m: 'q_imp', h: 0.66, t: c.c, ta: 0.7 })],
    [/./, c => ({ m: 'c_greendemon', h: 0.6, t: c.c, ta: 0.75 })],
  ],
  g: [
    [/gremlin/, () => ({ m: 'c_greendemon', h: 0.62 })],
    [/winged/, () => ({ m: 'q_gargoyle', h: 1.05, t: 0x9a7ab0, ta: 0.85 })],
    [/./, () => ({ m: 'q_gargoyle', h: 0.95, t: 0x8a8c94, ta: 0.9 })],
  ],
  '&': [
    [/djinn/, () => ({ m: 'mage', h: 1.15, off: BARE, skin: 0xe0b030, t: 0xf0c050, ta: 0.4 })],
    [/succubus|incubus|amorous|erinys/, () => ({ m: 'c_demon', h: 1, t: 0xc04a70, ta: 0.6 })],
    [
      /./,
      c => ({
        m: /balrog|vrock|pit fiend|Asmodeus|Baal|Geryon/.test(c.n) ? 'q_demon_fly' : 'q_demon',
        h: /balrog|pit fiend|Orcus|Demogorgon|Asmodeus|Baal|Juiblex|Yeen|Geryon|Dispater/.test(c.n) ? 1.45 : 1.15,
        t: c.c,
        ta: 0.7,
      }),
    ],
  ],
  H: [
    [/minotaur/, () => ({ m: 'barbarian', h: 1.4, wide: 1.1, skin: 0x8a5a38, off: CAPE, r: 'k_axe_2handed' })],
    [/yclops/, c => ({ m: 'c_cyclops', h: 1.45, t: c.c, ta: 0.55 })],
    [
      /./,
      c => ({ m: 'barbarian', h: 1.55, wide: 1.15, off: BARE, t: c.c, ta: 0.6, all: true, r: 'w_hammer_double' }),
    ],
  ],
  h: [
    [/flayer/, () => ({ m: 'c_cthulhu', h: 1.05, t: 0xa050c0, ta: 0.5 })],
    [
      /dwarf/,
      c => ({
        m: 'barbarian',
        h: 0.78,
        wide: 1.2,
        t: c.c,
        ta: 0.4,
        r: /king|queen|ruler/.test(c.n) ? 'k_axe_2handed' : 'k_axe_1handed',
        l: 'k_shield_round',
      }),
    ],
    [/hobbit|homunc/, () => ({ m: 'rogue', h: 0.62, off: CAPE, t: 0x8ac070, ta: 0.3, r: 'k_dagger' })],
    [/bugbear/, () => ({ m: 'c_yeti', h: 0.85, t: 0x9a6a3c, ta: 0.8 })],
    [/./, c => ({ m: 'barbarian', h: 0.75, t: c.c, ta: 0.4, off: BARE })],
  ],
  k: [
    [
      /./,
      c => ({
        m: 'rogue_hooded',
        h: /large|lord|lady|leader/.test(c.n) ? 0.74 : 0.62,
        skin: mixc(c.c, 0xc06030, 0.4),
        t: c.c,
        ta: 0.35,
        off: CAPE,
        r: 'k_dagger',
      }),
    ],
  ],
  l: [[/./, () => ({ m: 'mage', h: 0.62, t: 0x40c060, ta: 0.65, off: CAPE })]],
  n: [[/./, c => ({ m: 'mage', h: 0.9, t: mixc(c.c, 0xffffff, 0.3), ta: 0.75, off: BARE })]],
  o: [
    [/shaman/, () => ({ m: 'mage', h: 0.88, skin: 0x6fae4a, off: /_Hat$/, t: 0x7a6a9a, ta: 0.5, r: 'k_staff' })],
    [
      /captain|Uruk/,
      () => ({ m: 'barbarian', h: 1, wide: 1.08, skin: 0x4a6a3a, r: 'k_axe_2handed', t: 0x8a8a9a, ta: 0.3 }),
    ],
    [
      /Mordor/,
      () => ({ m: 'barbarian', h: 0.92, skin: 0x5a78a8, off: BARE, r: 'k_sword_1handed', l: 'k_shield_spikes' }),
    ],
    [/hill/, () => ({ m: 'barbarian', h: 0.92, skin: 0xa8a840, off: BARE, r: 'k_axe_1handed' })],
    [/./, () => ({ m: 'barbarian', h: 0.86, skin: 0x6fae4a, off: BARE, r: 'k_axe_1handed' })],
  ],
  O: [[/./, c => ({ m: 'q_orc', h: 1.3, t: c.c, ta: 0.65 })]],
  T: [
    [
      /./,
      c => ({
        m: 'barbarian',
        h: 1.4,
        wide: 1.1,
        skin: mixc(c.c, 0x6a8a5a, 0.35),
        off: BARE,
        t: c.c,
        ta: 0.3,
        r: 'k_axe_2handed',
      }),
    ],
  ],
  G: [
    [
      /./,
      c => ({
        m: 'mage',
        h: /king|queen|ruler|lord|lady|leader/.test(c.n) ? 0.72 : 0.64,
        t: c.c,
        ta: 0.6,
        off: CAPE,
        r: /wizard/.test(c.n) ? 'k_wand' : 'k_dagger',
      }),
    ],
  ],
  K: [[/./, () => ({ m: 'knight', h: 0.85, t: 0x4a70e0, ta: 0.7, off: BARE, r: 'w_hammer_small' })]],
  L: [[/./, c => ({ m: 'skel_mage', h: 1.05, t: mixc(c.c, 0xffffff, 0.35), ta: 0.6, r: 'k_staff' })]],
  M: [
    [
      /./,
      c => ({
        m: 'skel_minion',
        h: /giant|ettin/.test(c.n) ? 1.3 : /kobold|gnome|dwarf/.test(c.n) ? 0.68 : 0.92,
        t: 0xe8d8a8,
        ta: 0.85,
        all: true,
        off: CAPE,
      }),
    ],
  ],
  Z: [
    [/ghoul/, () => ({ m: 'skel_minion', h: 0.88, t: 0x707060, ta: 0.6 })],
    [/skeleton/, () => ({ m: 'skel_warrior', h: 1, r: 'k_sword_1handed', l: 'k_shield_round' })],
    [
      /./,
      c => ({
        m: 'q_zombie',
        h: /giant|ettin/.test(c.n) ? 1.35 : /kobold|gnome/.test(c.n) ? 0.65 : /dwarf/.test(c.n) ? 0.78 : 0.95,
      }),
    ],
  ],
  V: [[/./, () => ({ m: 'rogue', h: 1, skin: 0xe6dfe2, t: 0x8a2030, ta: 0.55 })]],
  W: [
    [/Nazg/, () => ({ m: 'skel_rogue', h: 1.1, t: 0x2a2438, ta: 0.8, all: true, r: 'k_sword_2handed' })],
    [/./, () => ({ m: 'rogue_hooded', h: 0.98, t: 0x34344e, ta: 0.85, op: 0.8, fly: 0.12, skin: 0x303048 })],
  ],
  Q: [[/./, () => ({ m: 'mage', h: 0.92, t: 0x50d8e0, ta: 0.7, off: BARE })]],
  E: [[/stalker/, () => ({ m: 'barbarian', h: 1, t: 0xffffff, op: 0.4, off: BARE })]],
  A: [
    [
      /./,
      () => ({ m: 'knight', h: 1.1, t: 0xfff6dc, ta: 0.6, all: true, off: BARE, r: 'k_sword_2handed', extra: wings }),
    ],
  ],
  "'": [
    [
      /./,
      c => ({
        m: 'barbarian',
        h: /straw|paper|rope/.test(c.n) ? 0.9 : 1.2,
        wide: 1.15,
        skin: c.c,
        t: c.c,
        ta: 0.85,
        all: true,
        metal: /iron|gold|glass|steel/.test(c.n),
        off: BARE,
      }),
    ],
  ],
  ';': [
    [/shark/, () => ({ m: 'shark', len: 1.1, fly: 0.1 })],
    [/piranha/, () => ({ m: 'piranha', len: 0.6, fly: 0.2 })],
    [/kraken/, () => ({ m: 'c_cthulhu', h: 1.3, t: 0xb03a30, ta: 0.6 })],
    [/eel/, c => ({ m: 'snake', h: 0.7, t: c.c, ta: 0.7 })],
    [/jelly/, () => ({ m: 'o_slime', h: 0.5, t: 0x5a8aff, op: 0.7 })],
    [/./, () => ({ m: 'piranha', len: 0.8, t: 0x60a060, ta: 0.5 })],
  ],
  ':': [
    [/crocodile/, () => ({ m: 'velociraptor', len: 1.2, t: 0x5a7a3a, ta: 0.7 })],
    [/lizard$|chameleon/, c => ({ m: 'velociraptor', len: 0.72, t: c.c, ta: 0.7 })],
  ],
  '@': [
    [
      /elf|elven|Elv|Grey|Woodland|Green-/,
      () => ({ m: 'rogue_hooded', h: 0.98, t: 0x68c078, ta: 0.45, r: 'k_sword_1handed', l: 'w_bow_wooden' }),
    ],
    [
      /watch|soldier|sergeant|lieutenant|captain/,
      c => ({
        m: 'knight',
        h: /captain/.test(c.n) ? 1.02 : 0.94,
        t: /watch/.test(c.n) ? 0x70b878 : 0x9a9aac,
        ta: 0.5,
        off: CAPE,
        r: 'k_sword_1handed',
        l: 'k_shield_badge_color',
      }),
    ],
    [/shopkeeper/, () => ({ m: 'mage', h: 0.95, off: BARE, t: 0xc89858, ta: 0.45 })],
    [/Wizard of Yendor/, () => ({ m: 'mage', h: 1.08, t: 0x7038c0, ta: 0.7, r: 'k_staff' })],
    [
      /priest|cleric|Oracle|nurse|guide|abbot|acolyte|student|apprentice|attendant/,
      () => ({ m: 'mage', h: 0.95, off: /_Hat$/, t: 0xf4ecd8, ta: 0.5 }),
    ],
    [/guard/, () => ({ m: 'knight', h: 0.98, t: 0x6080d0, ta: 0.5, r: 'k_sword_1handed' })],
    [/were/, () => ({ m: 'rogue', h: 0.92, off: CAPE, t: 0xb07040, ta: 0.4 })],
  ],
};
const mixc = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
export function monsterSpec(ch: number, color: number, name: string) {
  const rules = R[String.fromCharCode(ch)],
    c = { c: PAL[color & 15], n: name };
  if (rules) for (const [re, f] of rules) if (re.test(name)) return f(c);
  return null;
}

/* ---- bohaterowie i ekwipunek ---- */
const ROLE: Record<string, Spec> = {
  archeologist: { m: 'rogue', t: 0xe0b070, ta: 0.45, off: CAPE },
  barbarian: { m: 'barbarian' },
  caveman: { m: 'barbarian', t: 0xc09060, ta: 0.5, off: BARE },
  cavewoman: { m: 'barbarian', t: 0xc09060, ta: 0.5, off: BARE },
  healer: { m: 'mage', t: 0xf6fff4, ta: 0.55, off: BARE },
  knight: { m: 'knight' },
  monk: { m: 'mage', t: 0xf09040, ta: 0.65, off: BARE },
  priest: { m: 'mage', t: 0xfff2d0, ta: 0.55, off: /_Hat$/ },
  priestess: { m: 'mage', t: 0xfff2d0, ta: 0.55, off: /_Hat$/ },
  // nazwy bez płci, np. przy zwłokach i posągach
  cleric: { m: 'mage', t: 0xfff2d0, ta: 0.55, off: /_Hat$/ },
  'cave dweller': { m: 'barbarian', t: 0xc09060, ta: 0.5, off: BARE },
  rogue: { m: 'rogue_hooded' },
  ranger: { m: 'rogue_hooded', t: 0x70c070, ta: 0.5 },
  samurai: { m: 'knight', t: 0xd86050, ta: 0.55, all: true, off: BARE },
  tourist: { m: 'rogue', t: 0xffb070, ta: 0.5, off: CAPE },
  valkyrie: { m: 'knight', t: 0xb8c4d8, ta: 0.25, off: /_Helmet$/, extra: braids },
  wizard: { m: 'mage' },
};
const WEAPON: [RegExp, string | ((n: string) => string)][] = [
  [/bow|yumi/, x => (/cross/.test(x) ? 'k_crossbow_1handed' : 'w_bow_wooden')],
  [/two-handed|tsurugi|claymore/, 'k_sword_2handed'],
  [/battle-axe|double-headed|dwarvish mattock|broad pick/, 'k_axe_2handed'],
  [/poleaxe|pole /, 'w_spear'],
  [/axe|pick/, 'k_axe_1handed'],
  [/hammer|mace|morning|flail|club|aklys|Mjollnir|horn$/, 'w_hammer_small'],
  [
    /spear|lance|javelin|trident|halberd|partisan|glaive|pike|naginata|ranseur|spetum|voulge|fauchard|guisarme|bardiche|hook|corbin|angled poleaxe|polearm/,
    'w_spear',
  ],
  [/staff|quarterstaff/, 'k_staff'],
  [/wand/, 'k_wand'],
  [/dagger|knife|athame|scalpel|stiletto|shito|dart|shuriken|crysknife/, 'k_dagger'],
  [/sword|katana|scimitar|saber|blade|Excalibur|Stormbringer|wakizashi|brand/, 'k_sword_1handed'],
];
export const weaponFor = (n: string) => {
  for (const [re, w] of WEAPON) if (re.test(n)) return typeof w === 'function' ? w(n) : w;
  return null;
};
/** Bohater na wierzchowcu; nogi modelu stoją prosto, więc w siodle ich nie widać. */
export function mounted(steed: Spec, hero: Spec): Spec {
  const off = hero.off ? hero.off.source + '|' : '';
  return { ...steed, saddle: true, rider: { ...hero, h: 0.8, off: new RegExp(off + '_(LegLeft|LegRight|Cape)$') } };
}
export function heroSpec(role: string, inv?: InvItem[] | null) {
  const b = ROLE[role.toLowerCase()];
  if (!b) return null;
  const o: Spec = { ...b, h: 0.98 };
  if (!inv) return o;
  const has = (re: RegExp) => inv.find(i => i.w && re.test(i.n)),
    wielded = has(/\((weapon|wielded)|(weapon|wielded) in|weapon in hand/),
    worn = (re: RegExp) => inv.find(i => /being worn/.test(i.n) && re.test(i.n));
  if (wielded && !/alternate weapon/.test(wielded.n)) o.r = weaponFor(wielded.n);
  const sh = worn(/shield/);
  if (sh)
    o.l = /small|elven|orcish/.test(sh.n)
      ? 'k_shield_round'
      : /large|dwarvish|reflect|silver/.test(sh.n)
        ? 'k_shield_badge_color'
        : 'k_shield_square';
  const helm = worn(/helm|hat|cap|cornuthaum|pot\b|fedora|coif/),
    cloak = worn(/cloak|robe|cape|smock|apron/); // to, co widać na postaci = to, co naprawdę nosi
  const hide: string[] = [];
  if (!helm) hide.push('Hat', 'Helmet');
  if (!cloak && o.m !== 'rogue_hooded') hide.push('Cape', 'Cloak');
  if (o.m === 'mage' && role === 'wizard') hide.splice(0, 9);
  o.off = hide.length ? new RegExp(`_(${hide.join('|')})$`) : null;
  const ar = worn(/mail|armor|jacket|dragon scale/); // kolor pancerza
  if (ar) {
    const n = ar.n,
      k = Object.entries({
        gray: 0x9a9aa8,
        silver: 0xe8f0ff,
        red: 0xe04030,
        white: 0xffffff,
        orange: 0xff9030,
        black: 0x40404c,
        blue: 0x4070f0,
        green: 0x40b050,
        yellow: 0xf0d840,
      }).find(([q]) => n.includes(q + ' dragon'));
    if (k) {
      o.t = k[1];
      o.ta = 0.65;
      o.all = true;
    } else if (/crystal|mithril/.test(n)) {
      o.t = 0xbfe8ff;
      o.ta = 0.5;
      o.all = true;
      o.metal = true;
    } else if (/plate|splint|banded/.test(n)) o.metal = true;
  }
  o.key = [o.m, o.t, o.r, o.l, o.off, o.metal].join('|');
  return o;
}

/* ---- przedmioty ---- */
const pick = (n: string, k: number) => {
  let h = 7;
  for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (h % k) + 1;
};
type ItemOpts = Paint & { flat?: 1; liquid?: 1 };
/** [część zestawu, rozmiar, opcje] albo nic, wtedy zostaje bryła z models.ts */
function itemSpec(cls: number, n: string, c: number): [string, number, ItemOpts] | null {
  switch (cls) {
    case 2:
      {
        const w = weaponFor(n);
        if (!w) return null;
        return [w, /2handed|spear|staff|bow/.test(w) ? 0.9 : 0.68, { flat: 1 }];
      }
    case 3:
      if (/round/.test(n)) return ['k_shield_round', 0.6, { flat: 1 }];
      if (/large shield/.test(n)) return ['w_shield_heater', 0.66, { flat: 1 }];
      if (/shield/.test(n)) return ['w_shield_round', 0.54, { flat: 1 }];
      if (/of power/.test(n)) return ['i_glove', 0.42, { t: 0xc8d0dc, ta: 0.9, metal: true }];
      if (/glove|gaunt/.test(n)) return ['i_glove', 0.4, /padded|fumbling/.test(n) ? { t: 0xc8b088, ta: 0.7 } : {}];
      if (/jacket/.test(n)) return ['i_armor_leather', 0.6, { t: 0x30303a, ta: 0.85 }];
      if (/leather|studded/.test(n)) return ['i_armor_leather', 0.6, {}];
      if (/mail|armor|dragon scale|mithril/.test(n))
        return [
          /plate/.test(n) ? 'i_armor_metal2' : 'i_armor_metal',
          0.62,
          /dragon|crystal/.test(n)
            ? { t: c }
            : /bronze/.test(n)
              ? { t: 0xc08038, ta: 0.8 }
              : /orcish|crude/.test(n)
                ? { t: 0x3c4038, ta: 0.7 }
                : /mithril/.test(n)
                  ? { t: 0xc4e4ff, ta: 0.8 }
                  : {},
        ];
      return null;
    case 6:
      if (/chest|safe/.test(n)) return ['d_chest', 0.72, {}];
      if (/bag|sack/.test(n)) return ['i_pouch', 0.5, { t: 0xb08a58, ta: 0.6 }];
      if (/candle/.test(n)) return ['d_candle_lit', 0.5, {}];
      if (/key/.test(n)) return ['d_key', 0.5, { flat: 1 }];
      return null;
    case 7:
      return /ration/.test(n)
        ? ['d_plate_food_a', 0.6, {}]
        : /corpse/.test(n)
          ? ['i_chickenleg', 0.5, { flat: 1 }]
          : null;
    case 8:
      // kształt zależy od koloru, a nie nazwy, żeby butelka nie zmieniała się po rozpoznaniu
      return [
        `i_potion${pick(String(c), 11)}_filled`,
        0.5,
        { t: /clear|water/.test(n) ? 0xd8f4ff : c, ta: 0.8, liquid: 1 },
      ];
    case 9:
      return [/unlabeled|blank/.test(n) ? 'i_parchment' : 'i_scroll', 0.52, {}];
    case 12:
      return ['d_coin_stack_medium', 0.6, {}];
  }
  return null;
}
const ready3d = new Map<string, THREE.Object3D>();
/** Gotowy przedmiot: własna bryła z shapes.ts albo model z paczki. */
export function itemModel(cls: number, name: string, color: number) {
  const k = [cls, name, color].join('|'),
    old = ready3d.get(k);
  if (old) return old.clone();
  const own = shape(cls, name, color),
    g = own ? fit(own[0], own[1]) : kitItem(cls, name, color);
  if (g) ready3d.set(k, g);
  return g && g.clone();
}
function kitItem(cls: number, name: string, color: number) {
  const sp = items && itemSpec(cls, name, PAL[color & 15]),
    src = sp && items?.get(sp[0]);
  if (!sp || !src) return null;
  const g = new THREE.Group(),
    s = src.clone(),
    [, size, o] = sp;
  s.traverse(x => {
    if (isMesh(x)) {
      const m = x.material as Std;
      x.castShadow = x.receiveShadow = true;
      if (o.t !== undefined && !(o.liquid && /wood|brown/i.test(m.name))) x.material = dye(m, o);
    }
  });
  if (o.flat) {
    box.setFromObject(s);
    const z = box.getSize(new THREE.Vector3());
    const t = new THREE.Group();
    if (z.y >= Math.max(z.x, z.z) || z.z < z.y * 0.5) t.rotation.x = -Math.PI / 2;
    t.add(s);
    g.add(t);
  } else g.add(s);
  return fit(g, size);
}
/** Skaluje do zadanego rozmiaru, środek na środku pola, spód na podłodze. */
function fit(o: THREE.Object3D, size: number) {
  const g = new THREE.Group();
  g.add(o);
  g.updateMatrixWorld(true);
  box.setFromObject(g);
  const z = box.getSize(new THREE.Vector3()),
    k = size / Math.max(z.x, z.y, z.z),
    q = box.getCenter(new THREE.Vector3());
  for (const c of g.children) {
    c.position.x -= q.x;
    c.position.z -= q.z;
    c.position.y -= box.min.y;
  }
  const w = new THREE.Group();
  g.scale.setScalar(k);
  g.position.y = 0.015;
  w.add(g);
  return w;
}
