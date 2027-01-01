import * as A from './assets.js';
import * as THREE from 'three';
import { mat, feature } from './models.js';
import { G, H, W, cells, dirty, ents, feats, isEff, isWall, key, rocks, seen, tAt, torches } from './state.js';
import { C, O, background, fog, glowers, world } from './scene.js';
import { isMesh, type Cell, type Glyph } from './types.js';
import { B } from './textures.js';
import { CEIL, over } from './camera.js';
import { drawMini } from './minimap.js';
import { restain } from './stains.js';

interface Theme {
  wall: number;
  floor: number;
  bg: number;
  /** rodzaj podłogi: f kamień, d ziemia, w drewno */
  tiles: 'f' | 'd' | 'w';
  rock?: 1;
  ember?: 1;
  moss?: 1;
}
const THEMES: Record<string, Theme> = {
  main: { wall: 0xb8bccc, floor: 0xb4ada4, bg: 0x0b0d13, tiles: 'f' },
  mines: { wall: 0x96734f, floor: 0xb09070, bg: 0x100c08, rock: 1, tiles: 'd' },
  sokoban: { wall: 0x7ea2dc, floor: 0xc0a890, bg: 0x090d16, tiles: 'w' },
  hell: { wall: 0xb0503c, floor: 0x8a4a3c, bg: 0x160706, tiles: 'd', ember: 1 },
  knox: { wall: 0xe0b860, floor: 0xd0b070, bg: 0x120e06, tiles: 'f' },
  quest: { wall: 0x8cc09c, floor: 0xa0b49a, bg: 0x08100c, tiles: 'f', moss: 1 },
  astral: { wall: 0xe4e0ff, floor: 0xc8c8ec, bg: 0x12121f, tiles: 'f' },
  rogue: { wall: 0x9cb878, floor: 0x90a078, bg: 0x090c07, tiles: 'f' },
};
export function setCell(o: Glyph) {
  const k = key(o.x, o.y),
    prev = cells.get(k),
    old = prev?.t ?? -1;
  const c: Cell = Object.assign(prev ?? { t: -1 }, {
    x: o.x,
    y: o.y,
    k: o.k,
    i: o.i,
    ch: o.ch,
    c: o.c,
    f: o.f,
    n: o.n,
    eff: null,
  });
  if (o.k === 'c') {
    if (isEff(o.i)) {
      c.eff = o;
    } else {
      c.t = o.i;
      c.tn = o.n;
    }
  } else if (o.k === 'n' || o.k === 'z') c.t = -1;
  else if (o.u > 0) {
    if (c.t !== o.u) c.tn = '';
    c.t = o.u;
  } else if (c.t < 0) c.t = 20;
  if (old !== c.t) G.terrDirty = true;
  cells.set(k, c);
  dirty.add(k);
}
/* Pola, przy których bohater stał, osobno dla każdego poziomu. Sąsiedni korytarz widać zawsze, więc puste pole
   z tego zbioru to skała; o pozostałych nic nie wiadomo i zostają ciemne. */
const felt = new Map<string, Set<string>>();
const feelAt = (s: Set<string>, x: number, y: number) => {
  for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) s.add(key(x + dx, y + dy));
};
function feel() {
  const id = G.born + ':' + G.lvl;
  let s = felt.get(id);
  if (!s) felt.set(id, (s = new Set()));
  for (const [x, y] of steps.splice(0)) feelAt(s, x, y);
  // w długim marszu i po wczytaniu gry nie znamy każdego kroku: korytarz, który ma ciąg dalszy z dwóch stron, uznajemy za przebyty
  for (const c of cells.values()) {
    if (c.t < 22 || c.t > 24 || Math.max(Math.abs(c.x - G.hx), Math.abs(c.y - G.hy)) < 2) continue;
    let ways = 0;
    for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) if ((dx || dy) && tAt(c.x + dx, c.y + dy) > 11) ways++;
    if (ways > 1) feelAt(s, c.x, c.y);
  }
  return s;
}
/** Pola, na których bohater stanął od ostatniego rysowania terenu. */
export const steps: [number, number][] = [];
export function clearMap() {
  steps.length = 0;
  cells.clear();
  for (const k of ents.keys()) dirty.add(k);
  G.terrDirty = true;
  G.vis = '';
}
const PIECE: Record<number, [string, number]> = {
  1: ['wall', 1],
  2: ['wall', 0],
  3: ['corner', 1],
  4: ['corner', 0],
  5: ['corner', 2],
  6: ['corner', 3],
  7: ['cross', 0],
  8: ['tee', 2],
  9: ['tee', 0],
  10: ['tee', 3],
  11: ['tee', 1],
}; // kafelek zestawu i ćwierćobroty
function cutaway(x: number, y: number) {
  // ściana między kamerą a bohaterem
  if (G.view === 'fpp' || G.view === 'top' || !G.playing) return false;
  const dx = x - G.hx,
    dy = y - G.hy,
    sx = Math.sin(G.yawT),
    sz = Math.cos(G.yawT),
    a = dx * sx + dy * sz,
    l = Math.abs(dx * sz - dy * sx);
  return a > 0.4 && a < (G.view === 'tpp' ? 4.5 : 2.3) && l < (G.view === 'tpp' ? 1.3 : 2.2);
}
function doorSide(c: Cell) {
  // 0 = przejście w ścianie poziomej, 1 = w pionowej, -1 = nie wiadomo
  if (c.t === 14 || c.t === 16) return 0;
  if (c.t === 13 || c.t === 15) return 1;
  const w = (x: number, y: number) => {
      const t = tAt(x, y);
      return +(isWall(t) || (t >= 12 && t <= 16));
    },
    h = w(c.x - 1, c.y) + w(c.x + 1, c.y),
    v = w(c.x, c.y - 1) + w(c.x, c.y + 1);
  return h || v ? (h >= v ? 0 : 1) : -1;
}
export function buildTerrain() {
  G.terrDirty = false;
  const th = THEMES[G.theme] || THEMES.main;
  background.setHex(th.bg);
  fog.color.setHex(th.bg);
  torches.length = 0;
  const n: Record<string, number> = {};
  for (const b in B) n[b] = 0;
  /** Część b w miejscu x, y, z: skala, kolor, jasność f, obrót. */
  const put = (
    b: string,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    col: number,
    f: number,
    rot = 0,
  ) => {
    if (n[b] >= W * H) return;
    O.position.set(x, y, z);
    O.scale.set(sx, sy, sz);
    O.rotation.y = rot;
    O.updateMatrix();
    B[b].setMatrixAt(n[b], O.matrix);
    B[b].setColorAt(n[b]++, C.setHex(col).multiplyScalar(f));
  };
  // w FPP ściany są wyższe i jest sufit; w FPP i TPP korytarze biegną w skale
  const fpp = G.view === 'fpp',
    top = fpp ? CEIL : 1,
    open = G.theme === 'astral';
  rocks.clear();
  const floor = (x: number, y: number, f: number, t?: 'd') => {
    const h = (x * 7919 + y * 104729) % 97,
      q = h % 4;
    if (!G.kitOK) return put('floor', x, -0.05, y, 1, 0.1, 1, th.floor, f);
    const k =
      th.tiles === 'd' || t === 'd'
        ? 'd' + q
        : th.tiles === 'w'
          ? 'w0'
          : th.moss && h < 34
            ? 'f' + (3 + (h % 2))
            : h < 5
              ? 'f1'
              : h < 10
                ? 'f2'
                : h < 14
                  ? 'f' + (3 + (h % 2))
                  : G.theme === 'knox' && h < 40
                    ? 'f5'
                    : 'f0';
    put(
      k,
      x,
      k === 'f5' ? -0.14 : -0.05,
      y,
      1,
      1,
      1,
      t === 'd' && th.tiles !== 'd' ? 0xa08a70 : th.floor,
      f,
      (q * Math.PI) / 2,
    );
  };
  /* na pierwszych poziomach zielono, głębiej roślin coraz mniej, a pęknięć i grzybów więcej */
  const deep = Math.max(0, G.depth - 1),
    lush = G.theme === 'quest' ? 0.8 : G.theme === 'main' ? Math.max(0, 1 - deep / 9) : G.theme === 'mines' ? 0.3 : 0,
    damp = /main|mines|quest/.test(G.theme) ? Math.min(1, deep / 5) : 0,
    worn = G.theme === 'main' ? Math.min(1, deep / 24) : 0;
  const grow = (x: number, y: number, f: number) => {
    // tylko tuż pod ścianą, żeby nie udawały przedmiotów
    const sides = [
      [0, -1],
      [-1, 0],
      [1, 0],
      [0, 1],
    ].filter(([a, b]) => isWall(tAt(x + a, y + b)));
    if (!sides.length) return;
    const h = (x * 2654435 + y * 7046029 + G.lvl * 104729) >>> 0,
      r = (n: number) => ((h >>> n) % 101) / 101,
      [a, b] = sides[h % sides.length],
      along = (r(3) - 0.5) * 0.7,
      px = x + a * 0.37 + (a ? 0 : along),
      py = y + b * 0.37 + (b ? 0 : along),
      s = 0.8 + r(5) * 0.6,
      q = r(7);
    if (q < 0.2 * lush) put('tuft', px, 0, py, s, s, s, 0xffffff, f, r(2) * 6.3);
    else if (q < 0.33 * lush) put('fern', px, 0, py, s, s, s, 0xffffff, f, r(2) * 6.3);
    else if (q > 1 - 0.05 * damp) put('shroom', px, 0, py, s, s, s, 0xffffff, f, r(2) * 6.3);
  };
  const near = feel();
  if (!over())
    for (const c of cells.values())
      if (c.t >= 22 && c.t <= 24)
        for (let dy = -1; dy < 2; dy++)
          for (let dx = -1; dx < 2; dx++) {
            const x = c.x + dx,
              y = c.y + dy,
              k = key(x, y);
            if (x < 0 || x >= W || y < 0 || y >= H || rocks.has(k) || tAt(x, y) > 0 || !near.has(k)) continue;
            rocks.add(k);
            put(
              'rock',
              x,
              top / 2 - 0.05,
              y,
              1.08,
              (cutaway(x, y) ? 0.35 : top) + 0.1 + ((x * 3 + y * 7) % 5) * 0.004,
              1.08,
              0x7a6e60,
              fpp ? 0.95 : 0.6,
            );
          }
  for (const c of cells.values()) {
    const { x, y, t } = c;
    if (t <= 0) continue;
    const j = (0.94 + ((x * 73 + y * 151) % 13) / 100) * (1 - worn * 0.16),
      f = (seen(x, y) ? 1.12 : fpp ? 0.85 : 0.42) * j;
    if (isWall(t)) {
      const low = cutaway(x, y);
      if (th.rock || !G.kitOK) {
        const h = (fpp ? CEIL : 0.85 + ((x * 31 + y * 57) % 9) / 24) * (low ? 0.35 : 1);
        put('rock', x, h / 2 - 0.05, y, 1.04, h + 0.1, 1.04, th.wall, f, (((x * 5 + y * 3) % 4) * Math.PI) / 2);
      } else {
        const [p, q] = PIECE[t],
          h = (x * 31 + y * 17) % 11,
          pc = p === 'wall' && (h === 3 || (h === 7 && worn > 0.25) || (h === 5 && worn > 0.6)) ? 'crack' : p;
        put(pc, x, 0, y, 1, low ? 0.3 : top, 1, th.wall, f, (q * Math.PI) / 2);
        floor(x, y, f * 0.8);
        const s = tAt(x, y + 1);
        if (t === 2 && !low && s >= 19 && s <= 21 && (x * 3 + y * 5) % 7 === 0) {
          put('torch', x, 0.56, y + 0.12, 1, 1, 1, 0xffffff, f);
          put('flame', x, 0.78, y + 0.32, 0.11, 0.17, 0.11, 0xffffff, 1);
          torches.push({ x, y: y + 0.45, t: -1 });
        } else if (t === 2 && !low && s >= 19 && s <= 21 && ((x * 7 + y * 11 + G.lvl) % 10) / 10 < 0.2 * lush)
          put('vine', x, 0, y + 0.13, 1, top, 1, 0xffffff, f);
      }
      put('ao', x, 0.012, y, 1.9, 1, 1.9, 0xffffff, 1);
    } else if (t === 38 || t === 48) put('water', x, -0.16, y, 1, 0.1, 1, 0x4f9cf0, f);
    else if (t === 40) put('lava', x, -0.14, y, 1, 0.1, 1, 0xff8a40, f);
    else if (t === 41) put('lava', x, 0.45, y, 1, 1, 1, 0xff8a40, f);
    else if (t === 39) put('ice', x, -0.05, y, 1, 0.1, 1, 0xa8e0f4, f);
    else if (t === 22 || t === 23 || t === 24)
      G.kitOK
        ? floor(x, y, (t === 23 ? 1.35 : 1.05) * f, 'd')
        : put('path', x, -0.05, y, 0.96, 0.1, 0.96, 0x8d8272, (t === 23 ? 1.35 : 1) * f);
    else if (t === 46) put('ice', x, -0.4, y, 0.98, 0.04, 0.98, 0x5a7fae, f);
    else {
      floor(x, y, (t === 20 ? 0.72 : 1) * f);
      if (t >= 19 && t <= 21) grow(x, y, f);
      if (th.ember && (x * 13 + y * 29) % 8 === 0)
        put('ember', x, 0.02, y, 1, 1, 1, 0xffffff, seen(x, y) ? 0.75 : 0.3, x + y);
    }
    if (fpp && !isWall(t) && t !== 41 && !open) put('ceil', x, CEIL + 0.05, y, 1, 0.1, 1, th.wall, 0.5 * f);
  }
  for (const b in B) {
    B[b].count = n[b];
    B[b].boundingSphere = null; // policzona dla poprzedniej mapy, a pyta o nią mysz
    B[b].instanceMatrix.needsUpdate = true;
    B[b].instanceColor!.needsUpdate = true;
  }
  restain();
  // elementy lochu
  const fkey = (c: Cell) => c.t + G.theme + (c.t >= 12 && c.t <= 16 ? doorSide(c) : '');
  for (const [k, f] of feats) {
    const c = cells.get(k);
    if (!c || f.k !== fkey(c)) {
      if (f.g) world.remove(f.g);
      feats.delete(k);
    }
  }
  for (const [k, c] of cells)
    if (c.t > 11) {
      let e = feats.get(k);
      if (!e) {
        const g = makeFeature(c);
        if (g) {
          g.position.set(c.x, 0, c.y);
          world.add(g);
        }
        feats.set(k, (e = { t: c.t, k: fkey(c), g, x: c.x, y: c.y }));
      }
      if (e.g && c.t <= 16) {
        e.g.scale.y = cutaway(c.x, c.y) ? 0.3 : top;
        e.g.traverse(o => {
          if (isMesh(o)) o.material = shade((o.userData.base ??= o.material), th.wall, seen(c.x, c.y));
        });
      }
    }
  drawMini();
}
const shades = new Map<string, THREE.MeshStandardMaterial>(); // przyciemnienie drzwi poza polem widzenia, wspólne materiały
function shade(m: THREE.MeshStandardMaterial, col: number, lit: boolean) {
  const k = m.uuid + col + lit;
  let q = shades.get(k);
  if (!q) {
    q = m.clone();
    q.color.multiply(C.setHex(col)).multiplyScalar(lit ? 1.1 : 0.42);
    shades.set(k, q);
  }
  return q;
}
function makeFeature(c: Cell) {
  const t = c.t,
    src = G.kitOK ? A.kitPart(t <= 16 ? 'wall_doorway' : 'stairs') : undefined;
  if (t <= 16 && src) {
    const side = doorSide(c);
    if (side < 0 || (THEMES[G.theme]?.rock && t === 12)) return null;
    const g = new THREE.Group(),
      s = src.clone();
    s.scale.setScalar(0.25);
    g.add(s);
    const doors: THREE.Mesh[] = [];
    s.traverse(o => {
      if (isMesh(o)) {
        o.castShadow = o.receiveShadow = true;
        if (/door$/.test(o.name) && o.name !== 'wall_doorway') doors.push(o);
      }
    });
    const door = doors.at(-1);
    if (door) {
      if (t === 12) door.visible = false;
      else if (t < 15) {
        door.geometry.computeBoundingBox();
        const { min, max } = door.geometry.boundingBox!,
          w = ((max.x - min.x) * door.scale.x) / 2;
        door.position.x -= w;
        door.position.z += w;
        door.rotation.y = Math.PI / 2;
      }
    }
    if (side) s.rotation.y = Math.PI / 2;
    return g;
  }
  if ((t === 25 || t === 29) && src) {
    const g = new THREE.Group(),
      s = src.clone();
    s.scale.setScalar(0.18);
    s.position.z = -0.36;
    s.traverse(o => {
      if (isMesh(o)) o.castShadow = o.receiveShadow = true;
    });
    g.add(s, new THREE.Mesh(coneG, mat(t === 29 ? 0xffd860 : 0x7fe0ff, { glow: 1.6 })));
    return g;
  }
  return feature(t, G.theme);
}
const coneG = new THREE.ConeGeometry(0.08, 0.22, 10).translate(0, 1.25, 0);
const GLOW: Record<number, number> = {
  40: 0xff6a20,
  41: 0xff6a20,
  37: 0x60b8ff,
  33: 0xffc870,
  25: 0x7fe0ff,
  26: 0xffa050,
  29: 0x7fe0ff,
  30: 0xffa050,
  63: 0xb060ff,
  65: 0xff70e0,
};
export function placeGlow() {
  type Spot = { x: number; y: number; t: number };
  const l: [number, Spot][] = [];
  for (const c of cells.values()) if (GLOW[c.t]) l.push([Math.hypot(c.x - G.hx, c.y - G.hy), c]);
  for (const c of torches) l.push([Math.hypot(c.x - G.hx, c.y - G.hy) + 1, c]);
  l.sort((a, b) => a[0] - b[0]);
  const used: Spot[] = [];
  for (const [, c] of l) {
    if (used.length === glowers.length) break;
    if (c.x === G.hx && c.y === G.hy) continue;
    if (!used.some(u => Math.hypot(u.x - c.x, u.y - c.y) < 2.5)) used.push(c);
  }
  glowers.forEach((g, i) => {
    const c = used[i];
    g.intensity = c ? 2.6 : 0;
    if (c) {
      g.color.setHex(GLOW[c.t] || 0xffa050);
      g.position.set(c.x, c.t < 0 ? 0.85 : 1.1, c.y);
    }
  });
}
