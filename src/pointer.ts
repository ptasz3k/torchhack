import * as THREE from 'three';
import { O, camera, scene } from './scene.js';
import { G, H, W, cells, ents, itemName, key, tAt } from './state.js';
import { CEIL, LIM, cams, over, solid } from './camera.js';
import { $, el, phone } from './dom.js';
import { about } from './info.js';
import { hideTip, showTip } from './tip.js';
import { push } from './protocol.js';
import { prefs } from './prefs.js';
import { pick } from './loop.js';
import { sync } from './entities.js';
import { read } from './hud.js';
import type { Point } from './types.js';

const ray = new THREE.Raycaster();
const v2 = new THREE.Vector2();
function cellAt(e: MouseEvent): Point | null {
  // pierwsza ściana, postać lub podłoga na drodze promienia
  v2.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  ray.setFromCamera(v2, camera);
  const { origin: o, direction: d } = ray.ray,
    ok = (x: number, y: number) => (x > 0 && x < W && y >= 0 && y < H ? { x, y } : null),
    wallH = G.view === 'fpp' ? CEIL : 1;
  if (d.y > -0.02 && over()) return null;
  for (let q = o.y > wallH ? (o.y - wallH) / -d.y : 0; q >= 0 && q < 60; q += 0.05) {
    const px = o.x + d.x * q,
      py = o.y + d.y * q,
      pz = o.z + d.z * q,
      x = Math.round(px),
      y = Math.round(pz);
    if (py <= 0) return ok(x, y);
    if (py > wallH) {
      if (d.y >= 0) return null;
      continue;
    }
    if (solid(x, y)) return ok(x, y);
    if ((x !== G.hx || y !== G.hy) && py < 0.85 && Math.hypot(px - x, pz - y) < 0.3 && ents.has(key(x, y)))
      return ok(x, y);
  }
  return null;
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
  pick.visible = false;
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
      if (c && G.req?.kind === 'key') {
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
    pick.visible = false;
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
  pick.visible = !!q;
  if (c) {
    pick.position.x = c.x;
    pick.position.z = c.y;
  }
  if (!q || !n) return hideTip();
  if (q.k !== 'o') return showTip(e.clientX, e.clientY, n);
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
  if (!d || !G.playing || G.req?.kind !== 'key') return;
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
$('mini').onclick = e => {
  if (phone() && !$('side').classList.contains('big')) {
    $('side').classList.add('big');
    return;
  }
  $('side').classList.remove('big');
  const r = $('mini').getBoundingClientRect(),
    x = Math.floor(((e.clientX - r.left) / r.width) * W),
    y = Math.floor(((e.clientY - r.top) / r.height) * H);
  G.autoTurn = true;
  if (G.req?.kind === 'key' && x > 0) {
    G.tapGo = G.req.cmd === 1 && walkable(x, y);
    push(`c${x} ${y} 1`);
  }
};
