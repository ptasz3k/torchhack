import * as THREE from 'three';
import * as A from './assets.js';
import { calm } from './dom.js';
import { camera, scene } from './scene.js';
import { G } from './state.js';
import { isMesh } from './types.js';
import { heroEnt, heroNow } from './entities.js';

/*
 * Ręce bohatera w widoku z jego oczu: broń po prawej, tarcza po lewej.
 * Wszystko jest pomniejszone i tuż przy kamerze; wygląda tak samo, a nie wchodzi w ściany.
 */
const NEAR = 0.24;
const root = new THREE.Group(),
  right = new THREE.Group(),
  left = new THREE.Group();
root.scale.setScalar(NEAR);
root.add(right, left);
root.visible = false;
scene.add(camera);
camera.add(root);
let shown = '?',
  ready = -1,
  walk = 0,
  bob = 0;
/** Długość w oczach gracza; łuk i kostur trzyma się w połowie. */
const LONG: [RegExp, number, number][] = [
  [/dagger|wand/, 0.42, 0],
  [/2handed|spear|staff/, 1.15, 0.3],
  [/bow/, 0.8, 0.5],
  [/./, 0.72, 0],
];
/** Pochodnia jest tuż obok, więc zwykłe materiały byłyby prześwietlone. */
const dims = new Map<string, THREE.MeshStandardMaterial>();
function dim(m: THREE.MeshStandardMaterial) {
  let q = dims.get(m.uuid);
  if (!q) {
    q = m.clone();
    q.color.multiplyScalar(0.3);
    dims.set(m.uuid, q);
  }
  return q;
}
function put(to: THREE.Group, n: string | null | undefined, shield: boolean) {
  to.clear();
  const m = n && A.held(n);
  if (!n || !m) return;
  const box = new THREE.Box3().setFromObject(m),
    s = box.getSize(new THREE.Vector3()),
    [, size, grip] = shield ? [0, 0.46, 0.5] : LONG.find(([re]) => re.test(n))!,
    k = size / Math.max(s.x, s.y, s.z),
    hold = new THREE.Group();
  hold.add(m);
  hold.scale.setScalar(k);
  // chwyt w początku układu, ostrze w górę
  hold.position.set((-(box.min.x + box.max.x) / 2) * k, shield ? (-(box.min.y + box.max.y) / 2) * k : -box.min.y * k - size * grip, (-(box.min.z + box.max.z) / 2) * k);
  m.traverse(o => {
    o.castShadow = o.receiveShadow = false;
    o.frustumCulled = false;
    if (isMesh(o) && !Array.isArray(o.material)) o.material = dim(o.material as THREE.MeshStandardMaterial);
  });
  to.add(hold);
}
export function drawHand(now: number, dt: number, moving: boolean) {
  root.visible = G.playing && G.view === 'fpp' && !G.trans;
  if (!root.visible) return;
  const o = heroNow(),
    want = `${o?.r ?? ''}|${o?.l ?? ''}`,
    n = A.itemNames().length;
  if (want !== shown || n !== ready) {
    shown = want;
    ready = n;
    put(right, o?.r, false);
    put(left, o?.l, true);
  }
  // przy szerokim ekranie ręce dalej od środka, przy wąskim bliżej; kąt widzenia nie zmienia ich wielkości
  const tan = Math.tan((camera.fov * Math.PI) / 360),
    half = tan * camera.aspect,
    x = Math.min(0.62 * tan, 0.72 * half);
  walk += ((moving ? 1 : 0) - walk) * Math.min(1, dt * 8);
  if (moving) bob += dt * 9;
  const sway = calm ? 0 : Math.sin(bob) * 0.02 * walk + Math.sin(now / 900) * 0.004,
    q = calm ? 0 : swing(now),
    hit = Math.sin(Math.min(1, q * 1.15) * Math.PI);
  right.position.set(x - hit * 0.25 * tan, -0.78 * tan + sway + hit * 0.12, -0.8 - hit * 0.25);
  right.rotation.set(-0.5 - hit * 1.15, 0.15, 0.22 + hit * 0.5);
  left.position.set(-Math.min(1.0 * tan, 0.8 * half), -0.82 * tan - sway, -0.85);
  left.rotation.set(-0.1, 0.35, 0);
  root.scale.setScalar(NEAR);
}
/** Postęp ciosu, 0–1; ten sam, który w innych widokach robi postać. */
function swing(now: number) {
  const r = heroEnt()?.g.children[0]?.userData.rig as { one?: unknown; until?: number; act: Record<string, unknown> } | undefined;
  if (!r?.one || r.one === r.act.hit || r.one === r.act.death) return 0;
  return Math.max(0, Math.min(1, 1 - ((r.until ?? 0) - now) / 500));
}
