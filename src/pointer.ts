import { beast } from './beasts.js';
import * as THREE from 'three';
import { O, camera, scene } from './scene.js';
import { G, H, W, cells, counting, ents, feats, isWall, itemName, key, tAt } from './state.js';
import { LIM, cams, over } from './camera.js';
import { B } from './textures.js';
import { $, el, phone } from './dom.js';
import { about } from './info.js';
import { aimAt } from './aim.js';
import { asksDirection } from './dialogs.js';
import { hideTip, showTip } from './tip.js';
import { push } from './protocol.js';
import { prefs } from './prefs.js';
import { pick } from './loop.js';
import { height, sync } from './entities.js';
import { read } from './hud.js';
import type { Point } from './types.js';

const ray = new THREE.Raycaster();
ray.far = 60;
const v2 = new THREE.Vector2();
const m4 = new THREE.Matrix4();
const WALLS = ['wall', 'crack', 'corner', 'tee', 'cross', 'rock'];
const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent));
/** Pole, na którym widać to, co leży pod wskaźnikiem: ściana i drzwi po narysowanym kształcie, postać lub podłoga. */
function cellAt(e: MouseEvent): Point | null {
  v2.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  ray.setFromCamera(v2, camera);
  const { origin: o, direction: d } = ray.ray;
  if (d.y > -0.02 && over()) return null;
  let far = d.y < 0 ? o.y / -d.y : ray.far,
    x = Math.round(o.x + d.x * far),
    y = Math.round(o.z + d.z * far),
    hit = d.y < 0 && far < ray.far;
  const parts: THREE.Object3D[] = WALLS.filter(k => B[k]).map(k => B[k]);
  for (const f of feats.values()) if (f.g) parts.push(f.g);
  const w = ray.intersectObjects(parts).find(i => shown(i.object));
  if (w && w.distance < far) {
    far = w.distance;
    hit = true;
    if (w.instanceId !== undefined) {
      (w.object as THREE.InstancedMesh).getMatrixAt(w.instanceId, m4);
      x = Math.round(m4.elements[12]);
      y = Math.round(m4.elements[14]);
    } else
      for (const f of feats.values())
        if (f.g?.getObjectById(w.object.id)) {
          x = f.x;
          y = f.y;
        }
  }
  else if (hit && isWall(tAt(x, y))) {
    // podłoga widoczna obok cienkiej ściany należy dla oka do pola obok
    const fx = o.x + d.x * far - x,
      fy = o.z + d.z * far - y,
      sx = Math.sign(fx),
      sy = Math.sign(fy),
      side = Math.abs(fx) > Math.abs(fy) ? [sx, 0, 0, sy] : [0, sy, sx, 0];
    for (const [a, b] of [side.slice(0, 2), side.slice(2), [sx, sy]])
      if (tAt(x + a, y + b) > 11) {
        x += a;
        y += b;
        break;
      }
  }
  // postać lub rzecz: walec o jej wysokości
  const a = d.x * d.x + d.z * d.z;
  for (const n of ents.values()) {
    if (n.x === G.hx && n.y === G.hy) continue;
    const dx = o.x - n.x,
      dz = o.z - n.y,
      b = dx * d.x + dz * d.z,
      q = b * b - a * (dx * dx + dz * dz - 0.09);
    if (q < 0) continue;
    const r = Math.sqrt(q),
      low = n.g.position.y,
      high = low + height(n);
    let near = a > 1e-6 ? (-b - r) / a : 0,
      end = a > 1e-6 ? (-b + r) / a : far;
    if (Math.abs(d.y) > 1e-6) {
      const s = (high - o.y) / d.y,
        t = (low - o.y) / d.y;
      near = Math.max(near, Math.min(s, t));
      end = Math.min(end, Math.max(s, t));
    } else if (o.y > high || o.y < low) continue;
    if (near > end || end < 0 || near >= far) continue;
    far = near;
    hit = true;
    x = n.x;
    y = n.y;
  }
  return hit && x > 0 && x < W && y >= 0 && y < H ? { x, y } : null;
}
/* wskazana ściana świeci cała, bo ramka na podłodze by się pod nią schowała */
const glow = new THREE.Mesh(
  new THREE.BufferGeometry(),
  new THREE.MeshBasicMaterial({
    color: 0xff7a4a,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  }),
);
glow.matrixAutoUpdate = false;
glow.frustumCulled = false;
glow.visible = false;
scene.add(glow);
function mark(c: Point | null) {
  glow.visible = pick.visible = false;
  if (!c) return;
  for (const k of WALLS)
    for (let i = B[k]?.count ?? 0; i--; ) {
      B[k].getMatrixAt(i, m4);
      if (Math.round(m4.elements[12]) !== c.x || Math.round(m4.elements[14]) !== c.y) continue;
      glow.geometry = B[k].geometry;
      glow.matrix.copy(m4);
      glow.visible = G.view !== 'fpp'; // z bliska zalałoby cały ekran
      return;
    }
  pick.visible = true;
  pick.position.x = c.x;
  pick.position.z = c.y;
}
/* podgląd trasy po znanych polach (przybliżenie tego, co zrobi komenda podróży) */
export const dots = new THREE.InstancedMesh(
  new THREE.CircleGeometry(0.09, 12).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({
    color: 0xffe9a8,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    depthTest: false,
  }),
  200,
);
dots.count = 0;
dots.frustumCulled = false;
dots.renderOrder = 3;
scene.add(dots);
export let pathKey = '';
export const pass = (x: number, y: number) => {
  const c = cells.get(key(x, y));
  return (
    !!c &&
    c.k !== 'm' &&
    c.t >= 12 &&
    ![15, 16, 17, 18, 38, 40, 41, 44, 45, 48].includes(c.t) &&
    !(c.k === 'o' && /boulder/.test(c.n))
  );
};
const isDoor = (x: number, y: number) => {
  const t = tAt(x, y);
  return t === 13 || t === 14;
};
function showPath(c: Point | null) {
  const k = c && G.req?.kind === 'key' && G.req.cmd ? [c.x, c.y, G.hx, G.hy].join() : '';
  if (k === pathKey) return;
  pathKey = k;
  dots.count = 0;
  if (!c || !k || !pass(c.x, c.y)) return;
  type XY = [number, number];
  const from = new Map<string, XY | null>([[key(G.hx, G.hy), null]]),
    q: XY[] = [[G.hx, G.hy]];
  for (let i = 0; i < q.length && !from.has(key(c.x, c.y)); i++) {
    const [x, y] = q[i];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      const nx = x + dx,
        ny = y + dy,
        nk = key(nx, ny);
      if (from.has(nk) || !pass(nx, ny) || (dx && dy && (isDoor(x, y) || isDoor(nx, ny)))) continue;
      from.set(nk, [x, y]);
      q.push([nx, ny]);
    }
  }
  let p = from.get(key(c.x, c.y));
  while (p && (p[0] !== G.hx || p[1] !== G.hy) && dots.count < 200) {
    O.position.set(p[0], 0.05, p[1]);
    O.scale.setScalar(1);
    O.rotation.y = 0;
    O.updateMatrix();
    dots.setMatrixAt(dots.count++, O.matrix);
    p = from.get(key(...p));
  }
  dots.instanceMatrix.needsUpdate = true;
}
/* wskazane pole traci sens, gdy bohater ruszy się lub obraz obróci bez udziału myszy */
let aimed = '',
  mx = -1,
  my = -1;
const stance = () => [G.hx, G.hy, G.lvl, G.yawT, G.view].join();
function dropAim() {
  aimed = '';
  showPath(null);
  mark(null);
  $('tip').hidden = true;
}
/** Co klatkę: zgaś podświetlenie i trasę do czasu następnego ruchu myszy. */
export const checkAim = () => {
  if (aimed && aimed !== stance()) dropAim();
};
/** Przeciąganie: przycisk, ostatnie miejsce, przebyta droga i próg, od którego to już nie kliknięcie. */
interface Drag extends Point {
  b: number;
  m: number;
  touch: boolean;
  tol: number;
  hold?: number;
}
let drag: Drag | null = null;
/** Kliknięcie w podłogę, przedmiot lub trupa znaczy "idź tam"; przy potworze pyta gra. */
const walkable = (x: number, y: number) => 'cob'.includes(cells.get(key(x, y))?.k ?? '-');
const cv = $('gl');
cv.tabIndex = -1;
cv.addEventListener('contextmenu', e => e.preventDefault());
const fingers = new Map<number, Point>();
let pinch: { d: number; a: number; zoom: number; yaw: number } | null = null;
const spread = () => {
  const [a, b] = [...fingers.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x) };
};
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  const touch = e.pointerType === 'touch';
  if (touch) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (fingers.size > 1) {
    clearTimeout(drag?.hold);
    drag = null;
    pinch = { ...spread(), zoom: cams[G.view].zoom, yaw: G.yawT };
    return;
  }
  $('side').classList.remove('big');
  $('log').classList.contains('open') && phone() && $('log').classList.remove('open');
  drag = { b: e.button, x: e.clientX, y: e.clientY, m: 0, touch, tol: touch ? 12 : 5 };
  if (touch && G.playing) {
    const d: Drag = drag;
    d.hold = setTimeout(() => {
      if (drag !== d || d.m > d.tol) return;
      drag = null;
      const c = cellAt(e);
      if (c && G.req?.kind === 'key' && !counting()) {
        navigator.vibrate?.(12);
        if (G.req.cmd) push(59, `c${c.x} ${c.y} 1`);
        else push(`c${c.x} ${c.y} 1`);
      }
    }, 480);
  } // przytrzymanie = co to jest?
});
cv.addEventListener('pointermove', e => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch) {
    if (fingers.size < 2) return;
    const s = spread(),
      L = LIM[G.view];
    cams[G.view].zoom = Math.max(L[2], Math.min(L[3], (pinch.zoom * pinch.d) / Math.max(20, s.d)));
    if (over()) G.yaw = G.yawT = pinch.yaw + Math.atan2(Math.sin(s.a - pinch.a), Math.cos(s.a - pinch.a));
    return;
  }
  if (drag) {
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    drag.m += Math.abs(dx) + Math.abs(dy);
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (drag.m > drag.tol) {
      const c = cams[G.view],
        L = LIM[G.view];
      G.yawT -= dx * 0.006 * prefs.cam;
      G.yaw = G.yawT;
      c.pitch = Math.max(L[0], Math.min(L[1], c.pitch + dy * prefs.cam * (G.view === 'fpp' ? -0.004 : 0.005)));
    }
  }
  if (e.pointerType === 'touch') {
    $('tip').hidden = true;
    mark(null);
    return;
  }
  // przeglądarka potrafi zgłosić ruch, choć mysz stoi
  if (!aimed && e.clientX === mx && e.clientY === my) return;
  mx = e.clientX;
  my = e.clientY;
  aimed = stance();
  const c = G.playing ? cellAt(e) : null,
    q = c && cells.get(key(c.x, c.y)),
    n =
      q &&
      (q.k === 'c'
        ? q.n
        : q.k === 'b'
          ? q.n + ' (corpse)'
          : q.k === 's'
            ? q.n + ' (statue)'
            : q.k === 'p'
              ? q.n + ' (tame)'
              : q.k === 'i'
                ? 'unseen monster'
                : q.k === 'o'
                  ? itemName(q)
                  : q.k === 'm' && G.peace.has(key(q.x, q.y))
                    ? q.n + ' (peaceful)'
                    : q.n);
  showPath(c);
  mark(q ? c : null);
  if (!q || !n) return hideTip();
  if (q.k !== 'o') return showTip(e.clientX, e.clientY, n, q.k === 'm' || q.k === 'p' ? beast(q.i) : '');
  const here = q.x === G.hx && q.y === G.hy;
  showTip(
    e.clientX,
    e.clientY,
    n + (q.f & 0x80 ? ' and more' : ''),
    about(q.i, q.n),
    q.i === 14 ? [] : [here ? '' : 'Click to go there. ', el('kbd', { textContent: ',' }), ' picks it up'],
  );
});
cv.addEventListener('pointerleave', () => {
  dropAim();
  mx = my = -1;
});
const lift = (e: PointerEvent) => {
  fingers.delete(e.pointerId);
  clearTimeout(drag?.hold);
  if (pinch && !fingers.size) {
    pinch = null;
    G.terrDirty = true;
    sync();
  }
};
cv.addEventListener('pointercancel', e => {
  lift(e);
  drag = null;
});
cv.addEventListener('pointerup', e => {
  const wasPinch = pinch;
  lift(e);
  if (wasPinch) return;
  const d = drag;
  drag = null;
  if (d && d.m > d.tol && G.playing) {
    G.terrDirty = true;
    sync();
  }
  if (d && d.b === 0 && d.m <= d.tol && G.playing && !G.helpOpen && asksDirection()) {
    const c = cellAt(e);
    if (c) aimAt(c.x, c.y);
    return;
  }
  if (!d || !G.playing || G.req?.kind !== 'key' || counting()) return;
  const c = cellAt(e);
  if (!c) return;
  G.autoTurn = true;
  if (d.touch) read();
  if (d.b === 0 && d.m <= d.tol) G.tapGo = G.req.cmd === 1 && walkable(c.x, c.y);
  if (d.b === 0 && d.m <= d.tol) push(`c${c.x} ${c.y} 1`);
  else if (d.b === 2 && d.m <= d.tol) {
    if (G.req.cmd) push(59, `c${c.x} ${c.y} 1`);
    else push(`c${c.x} ${c.y} 1`);
  }
});
cv.addEventListener(
  'wheel',
  e => {
    e.preventDefault();
    const c = cams[G.view],
      L = LIM[G.view];
    c.zoom = Math.max(L[2], Math.min(L[3], c.zoom * (1 + Math.sign(e.deltaY) * 0.1 * prefs.cam)));
  },
  { passive: false },
);
/** Kliknięcie pola na mapce: idź tam albo wskaż je, gdy gra o to pyta. */
export function travel(x: number, y: number) {
  if (G.req?.kind !== 'key' || counting() || x <= 0) return;
  G.autoTurn = true;
  read();
  G.tapGo = G.req.cmd === 1 && walkable(x, y);
  push(`c${x} ${y} 1`);
}
$('mini').onclick = e => {
  if (phone() && !$('side').classList.contains('big')) {
    $('side').classList.add('big');
    return;
  }
  $('side').classList.remove('big');
  const r = $('mini').getBoundingClientRect(),
    x = Math.floor(((e.clientX - r.left) / r.width) * W),
    y = Math.floor(((e.clientY - r.top) / r.height) * H);
  travel(x, y);
};
