// Plamy na podłodze i lecące krople. Plama to płaski kwadrat ze wzorem z jednej wspólnej tekstury;
// wszystkie plamy poziomu rysują się jednym wywołaniem i nie zmieniają żadnej tekstury w trakcie gry.
import * as THREE from 'three';
import { calm, lite } from './dom.js';
import { prefs } from './prefs.js';
import { C, O, eco, scene } from './scene.js';
import { G, seen, tAt } from './state.js';

export type StainKind = 'blood' | 'fire' | 'frost' | 'bolt' | 'acid';
interface Stain {
  kind: StainKind;
  x: number;
  z: number;
  /** długość i szerokość */
  l: number;
  w: number;
  rot: number;
  /** numer wzoru */
  tile: number;
  color: number;
  /** tura powstania */
  born: number;
}
const MAX = lite ? 250 : 450,
  CELL = 128,
  SIDE = 4;
/* wzory: 0–3 rozbryzg, 4–5 kropla w locie, 6–7 osmalenie, 8–9 szron, 10–11 piorun, 12 żar, 13 kałuża */
const BLOT = [0, 1, 2, 3],
  DROP = [4, 5],
  SOOT = [6, 7],
  RIME = [8, 9],
  FORK = [10, 11],
  EMBER = 12,
  WET = 13;

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function atlas() {
  const c = document.createElement('canvas');
  c.width = c.height = CELL * SIDE;
  const g = c.getContext('2d')!;
  const at = (n: number, draw: () => void) => {
    g.save();
    g.beginPath();
    g.rect((n % SIDE) * CELL + 2, Math.floor(n / SIDE) * CELL + 2, CELL - 4, CELL - 4);
    g.clip();
    g.translate(((n % SIDE) + 0.5) * CELL, (Math.floor(n / SIDE) + 0.5) * CELL);
    draw();
    g.restore();
  };
  const dot = (x: number, y: number, r: number, a = 1) => {
    g.fillStyle = `rgba(255,255,255,${a})`;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  /** nierówna plama o promieniu r */
  const blob = (r: number, rough: number, a = 1) => {
    const n = 22,
      p = Array.from({ length: n }, () => r * (1 - rough / 2 + rnd() * rough));
    g.fillStyle = `rgba(255,255,255,${a})`;
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const q = (k: number): [number, number] => {
        const t = (k / n) * Math.PI * 2;
        return [Math.cos(t) * p[k % n], Math.sin(t) * p[k % n]];
      };
      const [ax, ay] = q(i),
        [bx, by] = q(i + 1);
      if (!i) g.moveTo((ax + bx) / 2, (ay + by) / 2);
      else g.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
    }
    g.fill();
  };
  for (const n of BLOT)
    at(n, () => {
      blob(26, 0.5, 0.95);
      for (let i = 0; i < 20; i++) {
        const t = rnd() * 7,
          d = 26 + rnd() ** 1.5 * 32;
        dot(Math.cos(t) * d, Math.sin(t) * d, 1 + rnd() * 4.5 * (1.3 - d / 62), 0.9);
      }
    });
  for (const n of DROP)
    at(n, () => {
      // głowa z przodu, zwężający się ślad za nią
      g.fillStyle = '#fff';
      g.beginPath();
      g.moveTo(-54, 0);
      g.quadraticCurveTo(0, -15 - rnd() * 6, 30, -17);
      g.arc(30, 0, 17, -Math.PI / 2, Math.PI / 2);
      g.quadraticCurveTo(0, 15, -54, 0);
      g.fill();
      dot(56, rnd() * 8 - 4, 4);
    });
  for (const n of SOOT)
    at(n, () => {
      for (let i = 0; i < 90; i++) {
        const t = rnd() * 7,
          d = rnd() * 40,
          r = 8 + rnd() * 14,
          x = Math.cos(t) * d,
          y = Math.sin(t) * d,
          q = g.createRadialGradient(x, y, 0, x, y, r);
        q.addColorStop(0, 'rgba(255,255,255,.26)');
        q.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = q;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    });
  const line = (x: number, y: number, t: number, len: number, w: number, a: number) => {
    const u = x + Math.cos(t) * len,
      v = y + Math.sin(t) * len;
    g.strokeStyle = `rgba(255,255,255,${a})`;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(u, v);
    g.stroke();
    return [u, v];
  };
  for (const n of RIME)
    at(n, () => {
      blob(40, 0.35, 0.22);
      for (let i = 0; i < 9; i++) {
        // pióro szronu: łodyga i coraz krótsze odgałęzienia pod kątem 60 stopni
        const t = (i / 9) * Math.PI * 2 + rnd() * 0.5,
          len = 34 + rnd() * 24;
        line(0, 0, t, len, 2, 0.8);
        for (let d = 10; d < len; d += 6)
          for (const s of [-1, 1]) line(Math.cos(t) * d, Math.sin(t) * d, t + (s * Math.PI) / 3, (len - d) * 0.42, 1.3, 0.7);
      }
      for (let i = 0; i < 40; i++) dot((rnd() - 0.5) * 100, (rnd() - 0.5) * 100, 0.6 + rnd(), 0.7);
    });
  for (const n of FORK)
    at(n, () => {
      const grow = (x: number, y: number, t: number, w: number, left: number) => {
        while (left > 0 && Math.abs(x) < 62 && Math.abs(y) < 60) {
          const step = 5 + rnd() * 7;
          [x, y] = line(x, y, t + (rnd() - 0.5) * 1.1, step, w, 0.95);
          left -= step;
          if (w > 1.2 && rnd() < 0.42) grow(x, y, t + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), w * 0.55, left * 0.45);
        }
      };
      g.lineCap = 'round';
      grow(-62, 0, 0, 4, 135);
    });
  at(EMBER, () => {
    for (let i = 0; i < 46; i++) {
      const t = rnd() * 7,
        d = rnd() ** 0.7 * 46;
      dot(Math.cos(t) * d, Math.sin(t) * d, 0.6 + rnd() * 1.5, 0.3 + rnd() * 0.7);
    }
  });
  at(WET, () => blob(42, 0.4, 0.75));
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

function decals(m: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial, order: number) {
  m.onBeforeCompile = sh => {
    // wzór i krycie osobno dla każdej plamy; z tekstury liczy się tylko przezroczystość
    sh.vertexShader = ('attribute vec2 tile; varying float vFade;\n' + sh.vertexShader).replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
  vMapUv = (uv + vec2(mod(tile.x, ${SIDE}.), ${SIDE - 1}. - floor(tile.x / ${SIDE}.))) / ${SIDE}.; vFade = tile.y;`,
    );
    sh.fragmentShader = ('varying float vFade;\n' + sh.fragmentShader).replace(
      '#include <map_fragment>',
      'diffuseColor.a *= texture2D(map, vMapUv).a * vFade;',
    );
  };
  const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    tile = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
  g.setAttribute('tile', tile);
  const i = new THREE.InstancedMesh(g, m, MAX);
  i.setColorAt(0, new THREE.Color());
  i.count = 0;
  i.frustumCulled = false;
  i.receiveShadow = true;
  i.renderOrder = order;
  scene.add(i);
  return { i, tile };
}
const map = atlas(),
  common = { map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 },
  flat = decals(new THREE.MeshStandardMaterial({ ...common, roughness: 0.42 }), 1.5),
  glow = decals(new THREE.MeshBasicMaterial({ ...common, blending: THREE.AdditiveBlending }), 2);

/* plamy pamiętamy osobno dla każdego poziomu, do zamknięcia strony */
const floors = new Map<string, Stain[]>();
let game = 0,
  stale = true,
  drawnAt = -1;
const here = () => {
  if (game !== G.born) {
    floors.clear();
    game = G.born;
  }
  const k = String(G.lvl);
  let l = floors.get(k);
  if (!l) floors.set(k, (l = []));
  return l;
};
/** Zmieniło się to, co widać, więc plamy trzeba ułożyć od nowa. */
export const restain = () => {
  stale = true;
};
/** Plama może leżeć na zwykłej podłodze, w korytarzu i w otwartych drzwiach. */
const bare = (x: number, z: number) => {
  const t = tAt(Math.round(x), Math.round(z));
  return (t >= 12 && t <= 14) || (t >= 19 && t <= 24);
};
const any = (l: number[]) => l[(Math.random() * l.length) | 0];
function add(l: Stain[], s: Stain) {
  if (!bare(s.x, s.z)) return;
  l.push(s);
  if (l.length > MAX) l.shift();
  stale = true;
}

/* ---- krew ---- */
/** Jak lecą krople: cięcie w bok, pchnięcie wąsko za cel, obuch na wszystkie strony. */
export type Spray = 'slash' | 'thrust' | 'smash' | 'bite';
const SPREAD: Record<Spray, [fan: number, speed: number, up: number, turn: number]> = {
  slash: [0.7, 2.6, 0.9, 0.9],
  thrust: [0.35, 3, 0.8, 0],
  smash: [6.28, 1.7, 1.8, 0],
  bite: [1.6, 1.3, 1, 0],
};
interface Drop {
  p: THREE.Vector3;
  v: THREE.Vector3;
  size: number;
  color: number;
  on: Stain[];
}
const drops: Drop[] = [],
  LIMIT = 90,
  rain = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), new THREE.MeshStandardMaterial({ roughness: 0.3 }), LIMIT);
rain.setColorAt(0, new THREE.Color());
rain.count = 0;
rain.frustumCulled = false;
scene.add(rain);
/** Krew z pola (x, z) uderzonego z kierunku (dx, dz); much: 1 = zwykły cios, 2–3 = śmiertelny. */
export function bleed(x: number, z: number, dx: number, dz: number, how: Spray, color: number, much = 1) {
  if (!prefs.blood) return;
  const l = here(),
    far = Math.hypot(dx, dz) || 1,
    [fan, speed, up, turn] = SPREAD[how],
    side = Math.random() < 0.5 ? -1 : 1,
    dir = Math.atan2(dz, dx) + turn * side,
    r = (0.2 + Math.random() * 0.14) * (much > 1 ? 1.9 : 1);
  add(l, {
    kind: 'blood',
    x: x + (Math.random() - 0.5) * 0.3 + (dx / far) * 0.12,
    z: z + (Math.random() - 0.5) * 0.3 + (dz / far) * 0.12,
    l: r * 1.9,
    w: r * 1.9,
    rot: Math.random() * 6.3,
    tile: any(BLOT),
    color,
    born: G.turn,
  });
  if (calm || document.hidden) return;
  const n = Math.round((eco || lite ? 3 : 6) * much);
  for (let i = 0; i < n && drops.length < LIMIT; i++) {
    const t = dir + (Math.random() - 0.5) * fan,
      s = speed * (0.4 + Math.random() * 0.8);
    drops.push({
      p: new THREE.Vector3(x + (Math.random() - 0.5) * 0.15, 0.35 + Math.random() * 0.25, z + (Math.random() - 0.5) * 0.15),
      v: new THREE.Vector3(Math.cos(t) * s, up * (0.4 + Math.random()), Math.sin(t) * s),
      size: 0.014 + Math.random() ** 2 * 0.026,
      color,
      on: l,
    });
  }
}
function fall(dt: number) {
  let n = 0;
  for (let i = drops.length; i--; ) {
    const d = drops[i];
    d.v.y -= 9 * dt;
    d.p.addScaledVector(d.v, dt);
    if (d.p.y < 0.03 || !bare(d.p.x, d.p.z)) {
      drops.splice(i, 1);
      if (d.on !== here() || d.p.y > 0.3) continue;
      // im niżej i szybciej leciała, tym dłuższy ślad
      const run = Math.hypot(d.v.x, d.v.z),
        long = Math.min(3.2, 1 + run / Math.max(1, -d.v.y)),
        w = d.size * 5;
      add(d.on, {
        kind: 'blood',
        x: d.p.x,
        z: d.p.z,
        l: w * long,
        w,
        rot: Math.atan2(-d.v.z, d.v.x),
        tile: long > 1.5 ? any(DROP) : any(BLOT),
        color: d.color,
        born: G.turn,
      });
      continue;
    }
    O.position.copy(d.p);
    O.rotation.set(0, 0, 0);
    O.scale.setScalar(d.size);
    O.updateMatrix();
    rain.setMatrixAt(n, O.matrix);
    rain.setColorAt(n++, C.setHex(d.color));
  }
  rain.count = n;
  if (n) {
    rain.instanceMatrix.needsUpdate = true;
    rain.instanceColor!.needsUpdate = true;
  }
}

/* ---- ślady magii ---- */
const MARK: Record<Exclude<StainKind, 'blood'>, [tiles: number[], color: number]> = {
  fire: [SOOT, 0x0b0806],
  frost: [RIME, 0xdcefff],
  bolt: [FORK, 0x0e0c10],
  acid: [BLOT, 0x4a5210],
};
const THAW = 8,
  DRIED = 20;
/** Ślad na polu; rot = kierunek promienia, null = wybuch. */
export function scorch(kind: Exclude<StainKind, 'blood'>, x: number, z: number, rot: number | null) {
  const l = here(),
    old = l.findIndex(s => s.kind !== 'blood' && Math.round(s.x) === x && Math.round(s.z) === z && (s.kind === kind || s.kind === 'frost' || kind === 'frost'));
  if (old >= 0) l.splice(old, 1);
  const [tiles, color] = MARK[kind],
    // promień na ukos ma do przejścia dłuższą drogę
    k = rot === null ? 1.35 : Math.abs(Math.sin(2 * rot)) > 0.5 ? 1.42 : 1.12,
    j = () => (Math.random() - 0.5) * 0.08;
  add(l, {
    kind,
    x: x + j(),
    z: z + j(),
    l: kind === 'bolt' ? k : 1.25,
    w: kind === 'bolt' ? 0.8 : 1.25,
    rot: kind === 'bolt' ? (rot ?? Math.random() * 6.3) + (Math.random() < 0.5 ? Math.PI : 0) : Math.random() * 6.3,
    tile: any(tiles),
    color,
    born: G.turn,
  });
}

/* ---- rysowanie ---- */
const dark = new THREE.Color();
/** Barwa, krycie i ewentualny żar plamy po tylu turach; null = już jej nie ma. */
function look(s: Stain, age: number): { a: number; hot?: number; tile?: number } | null {
  C.setHex(s.color);
  if (s.kind === 'blood') {
    // świeża błyszczy czerwienią, po kilkudziesięciu turach brunatnieje
    const q = Math.min(1, age / 60);
    C.lerp(dark.setHex(0x1c0d08), q * 0.72);
    return { a: 0.92 - q * 0.27 };
  }
  if (s.kind === 'frost') {
    // topnieje, zostawia mokrą plamę, a ta wysycha
    if (age < THAW) return { a: 0.8 * (1 - (age / THAW) ** 2 * 0.6) };
    if (age >= DRIED) return null;
    C.setHex(0x0a1018);
    return { a: 0.55 * (1 - (age - THAW) / (DRIED - THAW)), tile: WET };
  }
  if (s.kind === 'fire') return { a: 0.95, hot: Math.max(0, 1 - age / 6) };
  if (s.kind === 'bolt') return { a: 0.85, hot: Math.max(0, 1 - age / 2) };
  return { a: 0.6 };
}
function lay() {
  stale = false;
  drawnAt = G.turn;
  const l = here();
  let n = 0,
    h = 0;
  for (const s of l) {
    if (n >= MAX) break;
    if ((s.kind === 'blood' && !prefs.blood) || !bare(s.x, s.z)) continue;
    const q = look(s, Math.max(0, G.turn - s.born));
    if (!q) continue;
    const lit = seen(Math.round(s.x), Math.round(s.z));
    O.position.set(s.x, 0.016, s.z);
    O.rotation.set(0, s.rot, 0);
    O.scale.set(s.l, 1, s.w);
    O.updateMatrix();
    flat.i.setMatrixAt(n, O.matrix);
    flat.i.setColorAt(n, lit ? C : C.multiplyScalar(0.45));
    flat.tile.setXY(n++, q.tile ?? s.tile, q.a);
    if (q.hot && lit) {
      glow.i.setMatrixAt(h, O.matrix);
      glow.i.setColorAt(h, C.setHex(s.kind === 'bolt' ? 0x90b8ff : 0xff5a18).multiplyScalar(2));
      glow.tile.setXY(h++, s.kind === 'bolt' ? s.tile : EMBER, q.hot);
    }
  }
  for (const [d, k] of [
    [flat, n],
    [glow, h],
  ] as const) {
    d.i.count = k;
    d.i.instanceMatrix.needsUpdate = true;
    d.i.instanceColor!.needsUpdate = true;
    d.tile.needsUpdate = true;
  }
}
export function drawStains(dt: number) {
  if (drops.length || rain.count) fall(dt);
  if (stale || drawnAt !== G.turn) lay();
}
/** Liczba plam na tym poziomie i kropel w powietrzu (do testów). */
export const stainCount = () => ({ floor: here().map(s => s.kind), drawn: flat.i.count, hot: glow.i.count, air: drops.length });
