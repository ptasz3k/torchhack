import * as THREE from 'three';
import * as A from './assets.js';
import * as S from './sound.js';
import { mat, hero as heroModel, monster, statue, corpse, item, unknown } from './models.js';
import { G, cells, dirty, ents, fx, heard, key, seen } from './state.js';
import { boxG } from './textures.js';
import { world } from './scene.js';
import { buildTerrain } from './terrain.js';
import { alertRing, burst, fight } from './combat.js';
import { wound } from './gore.js';
import { near, over } from './camera.js';
import { calm } from './dom.js';
import { isMesh, type Cell, type Entity } from './types.js';

/* obrys: powiększona, odwrócona bryła o stałej grubości na ekranie */
const outMats = new Map<number, THREE.MeshBasicMaterial>();
function outMat(col: number) {
  const old = outMats.get(col);
  if (old) return old;
  const m = new THREE.MeshBasicMaterial({ color: col, side: THREE.BackSide });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
#ifndef USE_SKINNING
  vec3 transformedNormal = normalMatrix * normal;
#endif
  vec4 oc = projectionMatrix * vec4(normalize(transformedNormal), 0.); gl_Position.xy += normalize(oc.xy + 1e-5) * min(gl_Position.w, 14.) * .0042 * vec2(projectionMatrix[0][0] / projectionMatrix[1][1], 1.);`,
    );
  };
  outMats.set(col, m);
  return m;
}
const isSkinned = (o: THREE.Mesh): o is THREE.SkinnedMesh => (o as THREE.SkinnedMesh).isSkinnedMesh;
function outline(g: THREE.Object3D, col: number) {
  const l: THREE.Mesh[] = [];
  g.traverseVisible(o => {
    if (!isMesh(o)) return;
    const ms = [o.material].flat() as THREE.MeshStandardMaterial[];
    if (!ms.some(m => m.transparent || m.emissiveIntensity > 1.5)) l.push(o);
  });
  for (const o of l) {
    let q: THREE.Mesh;
    if (isSkinned(o)) {
      const k = new THREE.SkinnedMesh(o.geometry, outMat(col));
      k.bind(o.skeleton, o.bindMatrix);
      q = k;
    } else q = new THREE.Mesh(o.geometry, outMat(col));
    q.position.copy(o.position);
    q.quaternion.copy(o.quaternion);
    q.scale.copy(o.scale);
    q.frustumCulled = false;
    q.userData.shell = 1;
    o.parent!.add(q);
  }
}
/** Ostatnio widziany bohater: jego pole i rola. Silnik nie rysuje go, gdy sam siebie nie widzi. */
let self: Cell | null = null;
let ridden = '';
const GHOST = 'ghost';
const faint = new WeakMap<THREE.Material, THREE.Material>();
/** Przezroczysta kopia materiałów niewidzialnego bohatera. */
function fade(g: THREE.Object3D) {
  const f = (m: THREE.Material) => {
    let q = faint.get(m);
    if (!q) {
      q = m.clone();
      q.transparent = true;
      q.opacity = 0.32;
      faint.set(m, q);
    }
    return q;
  };
  g.traverse(o => {
    if (isMesh(o)) o.material = Array.isArray(o.material) ? o.material.map(f) : f(o.material);
  });
}
const stone = mat(0x8d9299, { roughness: 0.95 });
function model3d(c: Cell, w: THREE.Group) {
  // model z paczki; zanim się wczyta, stoi zastępczy
  let spec =
    (c.f & 1 && String.fromCharCode(c.ch) === '@' && A.heroSpec(c.n, G.playing ? G.inv : null)) ||
    (c.ch === 64 && A.heroSpec(c.n)) ||
    A.monsterSpec(c.ch, c.c, c.n);
  if (!spec) return null;
  const up = c.f & 1 && c.f & RIDDEN && ridden && A.heroSpec(ridden, G.inv);
  if (up) spec = A.mounted(spec, up);
  const g = A.creature(spec);
  if (!g) {
    w.userData.wait = A.missing(spec);
    return null;
  }
  const rig: A.Rig = g.userData.rig;
  if (c.k === 's') {
    g.traverse(o => {
      if (isMesh(o)) o.material = stone;
    });
    delete g.userData.rig;
  }
  if (c.k === 'b') {
    const d = rig.act.death;
    if (d && !spec.rider) {
      rig.mixer.stopAllAction();
      d.play();
      d.time = d.getClip().duration - 0.02;
      rig.mixer.update(0);
      g.scale.setScalar(0.85);
    } else {
      g.rotation.z = Math.PI / 2;
      g.position.set(0.3, 0.14, 0);
      g.scale.setScalar(0.72);
    }
    delete g.userData.rig;
    const h = new THREE.Group();
    h.add(g);
    return h;
  }
  return g;
}
/** bohater siedzi na tym potworze */
const RIDDEN = 0x20;
function build(c: Cell, unseen = false) {
  const w = new THREE.Group();
  let g: THREE.Object3D | null = 'mpsb'.includes(c.k) ? model3d(c, w) : c.k === 'o' ? A.itemModel(c.i, c.n, c.c) : null;
  if (g) {
    // gotowy model z paczki
  } else if (c.k === 'm' || c.k === 'p')
    g = (String.fromCharCode(c.ch) === '@' && heroModel(c.n)) || monster(c.ch, c.c, c.n);
  else if (c.k === 's') g = statue(c.ch, c.n);
  else if (c.k === 'b') g = corpse(c.ch, c.c, c.n);
  else if (c.k === 'o') g = item(c.i, c.c, c.n);
  else if (c.k === 'i' || c.k === 'w') g = unknown(c.k, c.i);
  else if (c.k === 'z') {
    g = new THREE.Group();
    const m = new THREE.Mesh(boxG, mat(0xa04858, { roughness: 0.3 }));
    m.position.y = 0.5;
    m.scale.set(1.05, 1.2, 1.05);
    g.add(m);
  } else return w;
  w.add(g);
  if (unseen) fade(g);
  if (c.k === 'm' || c.k === 'p') outline(g, c.f & 1 ? 0xffd070 : c.k === 'p' ? 0x2f9a58 : 0x5a1010);
  const ring = (col: number, r: number, op: number) => {
    const m = new THREE.Mesh(ringG, mat(col, { glow: 1.1, opacity: op }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.02;
    m.scale.setScalar(r);
    w.add(m);
  };
  if (c.f & 1) ring(0xffc860, 1, 0.8);
  else if (c.k === 'p') ring(0x58e08a, 0.9, 0.6);
  if (c.k === 'o' && c.f & 0x80) {
    const e = item(6, 3, 'sack');
    e.scale.setScalar(0.55);
    e.position.set(0.3, 0, -0.25);
    w.add(e);
  }
  return w;
}
export const ringG = new THREE.RingGeometry(0.4, 0.46, 32);
/** Opis wyglądu pola: póki się nie zmieni, model zostaje. */
const sig = (c?: Cell) =>
  c && c.f & 1 && 'mp'.includes(c.k)
    ? 'H' + c.n + c.c + (c.f & RIDDEN) + G.heroKey
    : c && 'mposbiwz'.includes(c.k)
      ? c.k + c.i + '|' + c.n + '|' + c.c + (c.f & 0x80 ? '+' : '')
      : '';
A.onLoad(n => {
  for (const [k, e] of ents)
    if (e.g.userData.wait === n) {
      const c = k === GHOST ? self : cells.get(k);
      if (!c) continue;
      const g = build(c, k === GHOST);
      g.position.copy(e.g.position);
      g.rotation.copy(e.g.rotation);
      world.remove(e.g);
      world.add((e.g = g));
    }
});
/** Pilnuje, żeby niewidzialny bohater też stał na mapie, tylko przezroczysty. */
function haunt(step: boolean, gone: Entity[]) {
  let shown = !G.playing;
  for (const c of cells.values())
    if (c.f & 1 && (c.k === 'm' || c.k === 'p')) {
      shown = true;
      if (!G.playing) break;
      if (c.ch === 64) ridden = c.n;
      self = { ...c };
    } else if (c.k === 'z') shown = true;
  let e = ents.get(GHOST);
  if (shown || step) {
    // w trakcie tury pole bohatera bywa jeszcze nieprzerysowane
    if (e && shown) {
      ents.delete(GHOST);
      world.remove(e.g);
    }
    return;
  }
  const c: Cell = { ...(self ?? { ch: 64, c: 7, i: 0, t: 19, k: 'm', f: 1, n: 'human', eff: null }), x: G.hx, y: G.hy },
    s = sig(c);
  self = c;
  const was = gone.findIndex(q => q.s[0] === 'H'),
    old = was < 0 ? e : gone.splice(was, 1)[0];
  if (!e || e.s !== s) {
    const g = build(c, true);
    g.position.set(c.x, 0, c.y);
    if (old) {
      g.position.copy(old.g.position);
      g.rotation.copy(old.g.rotation);
      world.remove(old.g);
    }
    world.add(g);
    e = { s, x: c.x, y: c.y, n: c.n, k: c.k, ch: c.ch, c: c.c, g, rot: old?.rot ?? 0.3, born: 0 };
    if (old) Object.assign(e, { x: old.x, y: old.y });
    ents.set(GHOST, e);
  }
  if (e.x === c.x && e.y === c.y) return;
  const far = Math.hypot(e.x - c.x, e.y - c.y) > 3;
  if (far) e.g.position.set(c.x, 0, c.y);
  else {
    e.rot = Math.atan2(c.x - e.x, c.y - e.y);
    if (G.autoTurn && !over()) G.yawT = near(Math.atan2(e.x - c.x, e.y - c.y), G.yawT);
  }
  e.x = c.x;
  e.y = c.y;
}
/** Zapomina bohatera poprzedniej gry. */
export function forgetHero() {
  self = null;
  ridden = '';
}
/** Dopasowuje postacie i przedmioty do mapy; step = w trakcie tury (pokaż lot przedmiotów). */
export function sync(step = false) {
  if (G.terrDirty) buildTerrain();
  const gone: Entity[] = [],
    added: [string, Cell, string][] = [];
  for (const k of dirty) {
    const c = cells.get(k),
      e = ents.get(k),
      s = sig(c);
    if (c?.eff) burst(c.eff);
    if (c?.eff && e) continue;
    if ((e?.s || '') === s) continue;
    if (e) {
      ents.delete(k);
      gone.push(e);
    }
    if (c && s) added.push([k, c, s]);
  }
  dirty.clear();
  for (const [k, c, s] of added) {
    let bi = -1,
      bd = 9;
    gone.forEach((e, i) => {
      if (e.s !== s && !(s[0] === 'H' && e.s[0] === 'H')) return;
      if (!'Hmp'.includes(s[0]) && !(step && s[0] === 'o')) return;
      const d = Math.hypot(e.x - c.x, e.y - c.y);
      if (d < bd && (d < 3 || s[0] === 'H')) {
        bd = d;
        bi = i;
      }
    });
    let e: Entity;
    if (bi >= 0) {
      e = gone.splice(bi, 1)[0];
      if (e.s !== s) {
        world.remove(e.g);
        const p = e.g.position.clone();
        e.g = build(c);
        e.g.position.copy(p);
        world.add(e.g);
      }
      if (bd > 3) e.g.position.set(c.x, 0, c.y);
      else e.rot = Math.atan2(c.x - e.x, c.y - e.y);
      if (s[0] === 'H' && bd <= 3 && G.autoTurn && !over()) G.yawT = near(Math.atan2(e.x - c.x, e.y - c.y), G.yawT);
      Object.assign(e, { s, x: c.x, y: c.y, n: c.n, k: c.k, ch: c.ch, c: c.c });
      if (s[0] === 'o') {
        e.air = performance.now() + 160;
        e.rot = Math.atan2(e.x - e.g.position.x, e.y - e.g.position.z);
      }
    } else {
      e = {
        s,
        x: c.x,
        y: c.y,
        n: c.n,
        k: c.k,
        ch: c.ch,
        c: c.c,
        g: build(c),
        rot:
          s[0] === 'm'
            ? Math.atan2(G.hx - c.x, G.hy - c.y)
            : 'pH'.includes(s[0])
              ? 0.3
              : ((c.x * 7 + c.y * 13) % 12) / 2,
        born: calm ? 0 : performance.now(),
      };
      e.g.position.set(c.x, 0, c.y);
      e.g.rotation.y = e.rot;
      world.add(e.g);
      if (step && s[0] === 'o') {
        e.born = 0;
        e.air = performance.now() + 160;
      }
      if (s[0] === 'm' && G.playing && seen(c.x, c.y)) alertRing(c.x, c.y);
    }
    ents.set(k, e);
  }
  haunt(step, gone);
  const killed = heard.filter(m => /kill|destroy|dies|slay|slain|dissolve|shatter/.test(m));
  for (const e of gone) {
    if (!'mp'.includes(e.s[0])) {
      world.remove(e.g);
      continue;
    }
    const dead = killed.some(m => m.includes(e.n)) || (killed.length && gone.length === 1);
    if (dead) {
      const h = heroEnt();
      wound(h && Math.hypot(h.x - e.x, h.y - e.y) < 2 ? h : undefined, e, true);
    }
    if (calm) {
      world.remove(e.g);
      continue;
    }
    if (dead) {
      const m = e.g.children[0],
        d = A.play(m, 'death', 0.8);
      strip(e.g);
      fx.push({ g: e.g, m, t0: performance.now(), d: d ? 1500 : 600, fall: d ? 1 : 2 });
      e.g.position.set(e.x, 0, e.y);
    } else fx.push({ g: e.g, t0: performance.now(), d: 220, die: 1 });
  }
  // trup czeka, aż zabity upadnie, i leży dokładnie tak jak on
  for (const f of fx) {
    if (!f.fall || f.body) continue;
    const e = ents.get(key(f.g.position.x, f.g.position.z));
    if (!e || e.k !== 'b') continue;
    f.body = e;
    f.d = f.fall === 1 ? 900 : 450;
    e.born = 0;
    e.rot = e.g.rotation.y = f.g.rotation.y;
    e.g.visible = false;
  }
  S.listen(G.hx, G.hy, G.yawT);
  S.flush(nearest);
  if (heard.length) fight();
}
/** Najbliższy potwór wspomniany w komunikacie. */
function nearest(t: string) {
  if (!t) return undefined;
  t = t.toLowerCase();
  let r: Entity | undefined,
    d = 1e9;
  for (const e of ents.values())
    if ('mp'.includes(e.s[0]) && e.n && t.includes(e.n.toLowerCase())) {
      const q = Math.hypot(e.x - G.hx, e.y - G.hy);
      if (q < d) {
        d = q;
        r = e;
      }
    }
  return r;
}
const strip = (g: THREE.Object3D) => {
  for (const o of [...g.children].slice(1)) g.remove(o);
};
/** Przepis na wygląd bohatera z tym, co ma na sobie; null, gdy jest zmieniony w potwora. */
export const heroNow = () => {
  const e = heroEnt();
  return e ? (A.heroSpec(e.n, G.inv) ?? A.heroSpec(ridden, G.inv)) : null;
};
/** Strój zmienia wygląd bohatera, także w siodle. */
export const heroLook = () => heroNow()?.key || '';
const WAYS = 'ykuh.lbjn';
/** Obraca bohatera w stronę klawisza kierunku, także gdy nie da się tam wejść. W TPP i FPP kierunek wyznacza kamera. */
export function faceKey(code: number) {
  const k = String.fromCharCode(code < 32 ? code | 96 : code).toLowerCase(),
    i = WAYS.indexOf(k),
    e = heroEnt();
  if (i < 0 || k === '.' || !e || !over()) return;
  e.rot = Math.atan2((i % 3) - 1, Math.floor(i / 3) - 1);
}
export const heroEnt = () => [...ents.values()].find(e => e.s[0] === 'H');
const box = new THREE.Box3();
/** Wysokość modelu nad podłogą. */
export function height(e: Entity) {
  if (e.tallOf !== e.g) {
    e.tallOf = e.g;
    const m = e.g.children[0];
    e.tall = m
      ? Math.max(0.05, Math.min(1.5, m.userData.top || (box.setFromObject(m).max.y - e.g.position.y) / e.g.scale.y))
      : 0;
  }
  return e.tall ?? 0;
}
