import * as THREE from 'three';
import { G, isWall, key, rocks, tAt } from './state.js';
import { $, calm, phone, remember } from './dom.js';
import type { ViewMode } from './types.js';
import { camera } from './scene.js';
import { buildTerrain } from './terrain.js';
import { prefs } from './prefs.js';

export const CEIL = 1.4;
const EYE = 0.8;
export const Q = Math.PI / 4;
export const HOMES: Record<ViewMode, { pitch: number; zoom: number }> = {
  iso: { pitch: 0.82, zoom: 11.5 },
  top: { pitch: 1.55, zoom: 17 },
  tpp: { pitch: 0.5, zoom: 3.6 },
  fpp: { pitch: -0.16, zoom: 72 },
};
export const LIM: Record<ViewMode, number[]> = {
  iso: [0.35, 1.5, 5, 34],
  top: [1.55, 1.55, 6, 75],
  tpp: [0.12, 1.3, 2, 8],
  fpp: [-1.2, 1.1, 45, 95],
}; // zakres pochylenia i zbliżenia (w FPP: kąt widzenia)
export const cams = structuredClone(HOMES);
export const yaws = { iso: 0, walk: 0 };
export const over = () => G.view === 'iso' || G.view === 'top'; // kamera nad lochem, a nie przy bohaterze
let standY = 0;
/** Kąt a przesunięty o pełne obroty tak, by był najbliżej ref. */
export const near = (a: number, ref: number) => a + Math.round((ref - a) / (2 * Math.PI)) * 2 * Math.PI;
const slot = (v: ViewMode) => (v === 'iso' || v === 'top' ? 'iso' : 'walk');
export const tgt = new THREE.Vector3(40, 0, 10);
const look = new THREE.Vector3();
/* W którą stronę patrzeć przy bohaterze: tam, gdzie szedł, a gdy tam ściana, to gdzie najdalej widać. */
let heading = -1,
  /** gdzie stał, gdy ostatnio patrzyło się jego oczami */
  stood = '';
const here = () => `${G.born}:${G.lvl}:${G.hx},${G.hy}`;
/** Bohater przeszedł o (dx, dy); inny poziom albo skok: kierunek nieznany. */
export function walked(dx: number, dy: number) {
  heading = Math.max(Math.abs(dx), Math.abs(dy)) === 1 ? (Math.round(Math.atan2(dx, -dy) / Q) + 8) % 8 : -1;
}
function outlook() {
  const room = (d: number) => {
    const dx = Math.round(Math.sin(d * Q)),
      dy = -Math.round(Math.cos(d * Q));
    let n = 0;
    while (n < 9 && tAt(G.hx + dx * (n + 1), G.hy + dy * (n + 1)) >= 0 && !solid(G.hx + dx * (n + 1), G.hy + dy * (n + 1))) n++;
    return n;
  };
  if (heading >= 0 && room(heading)) return -heading * Q;
  let best = 0,
    most = 0;
  for (const d of [0, 2, 4, 6, 1, 3, 5, 7])
    if (room(d) > most) {
      best = d;
      most = room(d);
    }
  return -best * Q;
}
/** Po wejściu na poziom, gdy mapa wokół już jest znana. */
export function faceOpen() {
  if (over()) return;
  G.yaw = G.yawT = outlook();
  G.terrDirty = true;
}
export function setView(v: ViewMode) {
  // faktyczny widok; wybieranie pola na mapie chwilowo wraca do izometrii
  yaws[slot(G.view)] = G.yawT;
  if (!over()) stood = here();
  G.view = v;
  if (!over() && stood !== here()) yaws.walk = outlook();
  G.yaw = G.yawT = yaws[slot(v)];
  G.trans = departure();
  G.terrDirty = true;
  buildTerrain();
}
const departure = () =>
  calm || !G.playing
    ? null
    : { t0: performance.now(), p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov };
/** Domyślne ustawienie kamery w bieżącym widoku: przodem na północ (przy bohaterze: tam, gdzie jest przejście), zwykłe pochylenie i zbliżenie. */
export function resetView() {
  const from = departure();
  G.trans = from && { ...from, same: true };
  G.yawT = near(over() ? 0 : outlook(), G.yaw);
  Object.assign(cams[G.view], HOMES[G.view]);
  G.terrDirty = true;
  buildTerrain();
}
export function setMode(m: ViewMode) {
  G.mode = m;
  remember('nh3d-view', m);
  for (const b of $('views').querySelectorAll<HTMLElement>('button[data-v]')) {
    const on = b.dataset.v === m,
      name = (b.dataset.t ??= b.title);
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? `${name && name + '. '}Click again to reset the camera` : name;
  }
  document.documentElement.classList.toggle('walk', m === 'tpp' || m === 'fpp');
}
/** Postęp przejścia między widokami, od 0 do 1. */
export const glide = (t: { t0: number }, now: number) => 1 - (1 - Math.min(1, (now - t.t0) / 550)) ** 3;
/* Panele po prawej zasłaniają kawałek mapy, więc bohater stoi pośrodku tego, co zostaje. */
let shift = 0,
  framed = '';
function frameMap(dt: number) {
  const side = $('side'),
    open = ['near', 'inv'].some(id => !$(id).classList.contains('min')),
    want = G.playing && over() && !phone() && open ? (innerWidth - side.offsetLeft) / 2 : 0;
  shift += (want - shift) * (calm || G.snapCam ? 1 : 1 - Math.exp(-dt * 6));
  if (Math.abs(want - shift) < 0.5) shift = want;
  const now = [innerWidth, innerHeight, Math.round(shift)].join();
  if (now === framed) return;
  framed = now;
  if (Math.round(shift)) camera.setViewOffset(innerWidth, innerHeight, Math.round(shift), 0, innerWidth, innerHeight);
  else camera.clearViewOffset();
}
let quake = 0;
/** Szarpnięcie kamery po mocnym ciosie albo wybuchu; k od 0 do 1. */
export function jolt(k: number) {
  if (prefs.shake && !calm) quake = Math.max(quake, Math.min(1, k));
}
const nudge = new THREE.Vector3();
let lift = 0;
/** Jak daleko za bohatera może odejść kamera, zanim wejdzie w ścianę. */
function blocked(d: number, pitch: number, sx: number, sz: number) {
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  for (let q = 0.5; q < d; q += 0.1)
    if (0.75 + standY + sp * q < 1.12 && solid(Math.round(tgt.x + sx * cp * q), Math.round(tgt.z + sz * cp * q))) return q;
  return d;
}
export function placeCamera(gx: number, gz: number, dt: number, now: number) {
  frameMap(dt);
  const c = cams[G.view],
    sx = Math.sin(G.yaw),
    sz = Math.cos(G.yaw);
  // ściana za plecami: kamera unosi się ponad nią, zamiast wjeżdżać w głowę bohatera
  let up = c.pitch;
  if (G.view === 'tpp') while (up < 1.3 && blocked(c.zoom, up, sx, sz) < c.zoom) up += 0.05;
  lift += (up - c.pitch - lift) * (G.snapCam ? 1 : Math.min(1, dt * 7));
  const pitch = c.pitch + (G.view === 'tpp' ? lift : 0),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  if (G.snapCam) {
    tgt.set(gx, 0, gz);
    G.snapCam = false;
  } else {
    const q = 1 - Math.exp(-dt * (over() ? 5 : 14));
    tgt.x += (gx - tgt.x) * q;
    tgt.z += (gz - tgt.z) * q;
  }
  standY += (Math.min(0.2, STAND[tAt(G.hx, G.hy)] || 0) - standY) * Math.min(1, dt * 8);
  let fov = 42;
  const tall = Math.max(1, Math.min(1.9, 0.95 / camera.aspect)); // ekran w pionie: szerszy kadr
  if (G.view === 'fpp') {
    const y = EYE + standY;
    fov = Math.min(100, c.zoom * Math.min(1.25, tall));
    camera.position.set(tgt.x, y, tgt.z);
    look.set(tgt.x - sx * cp, y + sp, tgt.z - sz * cp);
  } else {
    const d = c.zoom * (G.view === 'tpp' ? 1 : tall);
    const base = G.view === 'tpp' ? 0.75 + standY : 0.3;
    if (G.view === 'tpp') fov = 55 * Math.min(1.4, tall);
    camera.position.set(tgt.x + sx * cp * d, (G.view === 'tpp' ? base : 0) + sp * d, tgt.z + sz * cp * d);
    look.set(tgt.x, base, tgt.z);
    if (G.view === 'tpp') look.set(tgt.x - sx * 0.8, base, tgt.z - sz * 0.8);
  }
  camera.lookAt(look);
  if (G.trans) {
    const q = glide(G.trans, now);
    if (q >= 1) G.trans = null;
    else {
      // wysoko kamera patrzy w dół, a podnosi wzrok dopiero przy ziemi; inaczej widać by było pustkę nad ścianami
      const turn = G.trans.same ? q : camera.position.y < G.trans.p.y ? q ** 4 : 1 - (1 - q) ** 4;
      camera.position.lerpVectors(G.trans.p, camera.position.clone(), q);
      camera.quaternion.slerpQuaternions(G.trans.q, camera.quaternion.clone(), turn);
      fov = G.trans.fov + (fov - G.trans.fov) * q;
    }
  }
  if (quake > 0.02) {
    // w płaszczyźnie ekranu; z daleka większe, żeby było je widać tak samo
    const k = quake * (G.view === 'fpp' ? 0.02 : G.view === 'tpp' ? 0.045 : 0.011 * cams[G.view].zoom);
    camera.position.add(nudge.set(Math.sin(now * 0.09), Math.sin(now * 0.073 + 1), 0).multiplyScalar(k).applyQuaternion(camera.quaternion));
    quake *= Math.exp(-dt * 9);
  } else quake = 0;
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}
export const solid = (x: number, y: number) => {
  const t = tAt(x, y);
  return rocks.has(key(x, y)) || isWall(t) || t === 15 || t === 16;
};
export const STAND: Record<number, number> = { 25: 0.5, 29: 0.5, 33: 0.5, 35: 0.32, 42: 0.11, 43: 0.11 }; // na czym się stoi
