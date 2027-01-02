import * as THREE from 'three';
import * as A from './assets.js';
import { camera, composer, eco, flash, fog, renderer, scene, torch, tune, world } from './scene.js';
import { G, ents, feats, fx, key, picking, queue, tAt } from './state.js';
import { $, calm, el, lite } from './dom.js';
import { CEIL, STAND, cams, glide, placeCamera, setView, tgt } from './camera.js';
import { drawCompass } from './minimap.js';
import { B, T } from './textures.js';
import { pollPad } from './gamepad.js';
import { drawHand } from './hand.js';
import { drawStains } from './stains.js';
import { drawMotes } from './motes.js';
import { drawGlint } from './glint.js';
import { drawPick } from './pick.js';
import { drawAim } from './aim.js';
import { drawGrid } from './grid.js';
import { drawBig } from './bigmap.js';
import { checkAim } from './pointer.js';

const HEAD = 0.75; // wysokość głowy bohatera
let tick = 0;
/* znacznik kursora */
const mark = new THREE.Mesh(
  new THREE.RingGeometry(0.61, 0.68, 4, 1, Math.PI / 4),
  new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.75, depthWrite: false }),
);
mark.rotation.x = -Math.PI / 2;
mark.position.y = 0.03;
mark.visible = false;
scene.add(mark);
export const pick = mark.clone();
pick.material = mark.material.clone();
pick.material.color.setHex(0xff7a4a);
scene.add(pick);
/* mgła i pochodnia widoku: [bliżej, dalej, moc, x, y, z]; przy zmianie widoku przechodzą płynnie razem z kamerą,
   bo krótka mgła widoku z oczu zaciemniłaby kamerę, która jest jeszcze wysoko */
let mood: number[] = [],
  moodFrom: number[] = [],
  moodOf: typeof G.trans = null;
function setMood(want: number[], now: number) {
  if (G.trans && G.trans !== moodOf) moodFrom = mood;
  moodOf = G.trans;
  const q = G.trans && moodFrom.length ? glide(G.trans, now) : 1;
  mood = want.map((v, i) => (q < 1 ? moodFrom[i] + (v - moodFrom[i]) * q : v));
}
let last = performance.now();
export function frame(now: number) {
  requestAnimationFrame(frame);
  pollPad(now);
  checkAim();
  // cisza i bateria: pełna szybkość tylko w ruchu, potem 30 i 20 kl./s, a gdy okno nie jest aktywne, ok. 8
  const rest = now - G.active,
    idle = !document.hasFocus() || !G.playing || (rest > 2500 && !G.trans && !fx.length);
  const wait = !document.hasFocus() ? 115 : !idle ? (lite ? 15 : 11) : lite || rest > 15000 ? 45 : 30;
  if (now - last < (eco ? Math.max(30, wait * 2) : wait)) return;
  if (++tick % (idle || lite ? 3 : 1) === 0) renderer.shadowMap.needsUpdate = true;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const t = now / 1000,
    k = 1 - Math.exp(-dt * 13);
  let hp: THREE.Vector3 | null = null;
  for (const e of ents.values()) {
    const g = e.g,
      m0 = g.children[0],
      p = g.position,
      dx = e.x - p.x,
      dz = e.y - p.z,
      d = Math.hypot(dx, dz);
    if (d > 0.002) {
      p.x += dx * k;
      p.z += dz * k;
      p.y = calm || m0.userData.rig ? 0 : Math.abs(Math.sin(d * Math.PI)) * 0.1;
    } else p.set(e.x, STAND[tAt(e.x, e.y)] || 0, e.y);
    let r = (e.rot - g.rotation.y) % (2 * Math.PI);
    if (r > Math.PI) r -= 2 * Math.PI;
    if (r < -Math.PI) r += 2 * Math.PI;
    g.rotation.y += r * k;
    if (e.air && e.air > now) p.y = 0.5;
    const m = m0,
      u = m.userData;
    if (u.rig && Math.hypot(e.x - tgt.x, e.y - tgt.z) < 24) A.animate(m, calm && !u.rig.one ? 0 : dt, d > 0.06, now);
    if (e.lunge) {
      const q = (now - e.lunge) / 260;
      m.position.z = q < 1 ? Math.sin(q * Math.PI) * 0.32 : 0;
      if (q >= 1) e.lunge = 0;
    }
    if (e.shake) {
      const q = (now - e.shake) / 260;
      m.position.x = q < 1 ? Math.sin(q * 25) * 0.06 * (1 - q) : 0;
      if (q >= 1) e.shake = 0;
    }
    if (e.push) {
      // szybko w tył, wolniej z powrotem; model jest obrócony, więc kierunek trzeba przeliczyć
      const q = (now - e.push.t0) / 300,
        f = q < 0.2 ? q / 0.2 : q < 1 ? ((1 - q) / 0.8) ** 2 : 0,
        c = Math.cos(g.rotation.y),
        s = Math.sin(g.rotation.y);
      if (!e.lunge) m.position.z = 0;
      if (!e.shake) m.position.x = 0;
      m.position.x += (e.push.x * c - e.push.z * s) * f;
      m.position.z += (e.push.x * s + e.push.z * c) * f;
      if (q >= 1) e.push = undefined;
    }
    if (!calm) {
      if (u.bob) m.position.y = Math.sin(t * 2.4 + e.x) * 0.07;
      if (u.spin) m.rotation.y += dt * u.spin;
    }
    if (e.born) {
      const q = Math.min(1, (now - e.born) / 200);
      g.scale.setScalar(0.3 + 0.7 * q);
      if (q === 1) e.born = 0;
    }
    if (e.s[0] === 'H') {
      hp = p;
      // przy zmianie widoku kamera nie może przelecieć przez głowę bohatera
      g.visible = G.trans
        ? Math.hypot(camera.position.x - p.x, camera.position.y - HEAD, camera.position.z - p.z) > 1
        : G.view !== 'fpp';
      if (G.view === 'tpp') e.rot = G.yawT + Math.PI;
    }
  }
  if (!calm) for (const f of feats.values()) if (f.g?.userData.spin) f.g.rotation.y += dt * f.g.userData.spin;
  for (let i = fx.length; i--;) {
    const f = fx[i],
      q = (now - f.t0) / f.d;
    if (f.body) f.body.g.visible = q >= 1;
    if (q >= 1) {
      world.remove(f.g);
      fx.splice(i, 1);
    } else if (f.die) f.g.scale.setScalar(1 - q);
    else if (f.body && f.m) {
      // upadek kończy się dokładnie w pozie trupa
      const to = f.body.g.children[0]?.children[0],
        s = 1 - Math.exp(-dt * 14);
      if (f.fall === 1) A.animate(f.m, dt, false, now);
      if (to) {
        f.m.position.lerp(to.position, s);
        f.m.scale.lerp(to.scale, s);
        if (f.fall !== 1) f.m.rotation.z += (to.rotation.z - f.m.rotation.z) * s;
      }
    } else if (f.fall) {
      if (f.fall === 1 && f.m) {
        A.animate(f.m, dt, false, now);
        f.g.position.y = q > 0.65 ? -(q - 0.65) : 0;
      } else {
        if (f.m) f.m.rotation.z = (Math.min(1, q * 2) * Math.PI) / 2;
        f.g.position.y = -Math.max(0, q - 0.6);
      }
    } else if (f.v) {
      f.g.position.x += f.v[0] * dt;
      f.g.position.y += (f.v[1] - q * 5) * dt;
      f.g.position.z += f.v[2] * dt;
    } else if (f.ring) {
      f.g.scale.setScalar(1 + (1 - (1 - q) ** 2) * 1.3);
      ((f.g as THREE.Mesh).material as THREE.Material).opacity = 1 - q;
    } else f.g.scale.multiplyScalar(1 + dt * (f.grow ? f.grow : -2.2));
  }
  flash.intensity *= Math.exp(-dt * 9);
  const far = picking() && !queue.length ? G.cur : null; // wybieranie pola na mapie
  const want = !G.playing
    ? 'iso'
    : far
      ? G.mode === 'top'
        ? 'top'
        : 'iso'
      : G.req || G.view === G.mode
        ? G.mode
        : G.view;
  if (want !== G.view) setView(want);
  const gx = far ? far.x : hp ? hp.x : G.hx,
    gz = far ? far.y : hp ? hp.z : G.hy,
    fpp = G.view === 'fpp';
  if (!G.playing) G.yaw = G.yawT = calm ? 0 : Math.sin(t * 0.1) * 0.5;
  else G.yaw += (G.yawT - G.yaw) * (calm ? 1 : 1 - Math.exp(-dt * 16));
  placeCamera(gx, gz, dt, now);
  B.ceil.visible = camera.position.y < CEIL; // przy zmianie widoku kamera zlatuje do środka z góry
  const here = feats.get(key(G.hx, G.hy)),
    inside = fpp || (!!G.trans && camera.position.distanceTo(lv.set(gx, HEAD, gz)) < 1);
  for (const f of feats.values()) if (f.g) f.g.visible = !(inside && f === here && !(f.t >= 12 && f.t <= 16)); // nie zasłaniaj oczu tym, na czym stoisz
  const bx = hp ? hp.x : G.hx,
    bz = hp ? hp.z : G.hy;
  setMood(
    fpp
      ? [6, 26, 5.5, Math.cos(G.yaw) * 0.22, 1.12, -Math.sin(G.yaw) * 0.22]
      : [...(G.view === 'tpp' ? [9, 30] : G.view === 'top' ? [90, 140] : [18, 46]), 9, 0.25, 2.5, 0.45],
    now,
  );
  const [near, far2, power, tx, ty, tz] = mood;
  fog.near = near;
  fog.far = far2;
  torch.position.set(bx + tx, ty, bz + tz);
  torch.intensity = power * (calm ? 1 : 1 + Math.sin(t * 9) * 0.04 + Math.sin(t * 23) * 0.03);
  drawHand(now, dt, !!hp && Math.hypot(hp.x - G.hx, hp.z - G.hy) > 0.06);
  drawStains(dt);
  drawMotes(now, dt);
  drawCompass();
  if (!calm) {
    T.liquid.offset.set(t * 0.03, Math.sin(t * 0.4) * 0.1);
  }
  mark.visible = !!far;
  if (G.cur) {
    mark.position.x = G.cur.x;
    mark.position.z = G.cur.y;
  }
  B.flame.material.color.setRGB(2.6, 1.5 + (calm ? 0 : Math.sin(t * 17) * 0.15), 0.45);
  drawLabels();
  drawAim();
  drawGrid(dt);
  drawPick();
  drawBig(now);
  tune(idle ? 0 : now);
  drawGlint(now);
  composer.render(dt);
}
const pool = Array.from({ length: 10 }, () => {
  const b = el('b', { hidden: true });
  $('labels').append(b);
  return b;
});
const lv = new THREE.Vector3();
function drawLabels() {
  const top = G.view === 'top',
    l =
      G.labels && G.playing && !(top && cams.top.zoom > 30) && $('modal').className !== 'x'
        ? [...ents.values()]
            .filter(e => (e.s[0] === 'm' || e.s[0] === 'w') && e.g.visible && Math.hypot(e.x - G.hx, e.y - G.hy) < 13)
            .sort((a, b) => Math.hypot(a.x - G.hx, a.y - G.hy) - Math.hypot(b.x - G.hx, b.y - G.hy))
            .slice(0, pool.length)
        : [];
  pool.forEach((b, i) => {
    const e = l[i];
    if (!e) {
      b.hidden = true;
      return;
    }
    const p = e.g.position;
    if (e.topOf !== e.g) {
      e.topOf = e.g;
      e.top =
        (e.g.children[0].userData.top ||
          Math.min(1.5, Math.max(0.4, new THREE.Box3().setFromObject(e.g.children[0]).max.y - p.y))) + 0.1;
    }
    (top
      ? lv.set(p.x - Math.sin(G.yaw) * 0.5, 0.3, p.z - Math.cos(G.yaw) * 0.5)
      : lv.set(p.x, p.y + (e.top ?? 1), p.z)
    ).project(camera);
    b.hidden = lv.z > 1 || Math.abs(lv.x) > 1 || Math.abs(lv.y) > 1;
    if (b.hidden) return;
    const level = e.k === 'w' ? /\d/.exec(e.n)![0] : '',
      name = level ? 'danger ' + level : e.n;
    if (b.textContent !== name) {
      b.textContent = name;
      b.className = level && 'w' + level;
    }
    b.style.transform = `translate(${(((lv.x + 1) / 2) * innerWidth).toFixed(1)}px,${(((1 - lv.y) / 2) * innerHeight).toFixed(1)}px) translate(-50%,-100%)`;
  });
}
